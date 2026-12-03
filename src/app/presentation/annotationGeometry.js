export function drawingArea(width, height) {
    const w = Math.min(width, height * 4 / 3);
    const h = w * 3 / 4;
    return { x: (width - w) / 2, y: (height - h) / 2, w, h };
}

export function penPoint(x, y, area) {
    const quantize = value => Math.round(Math.max(0, Math.min(1, value)) * 1000);
    return [quantize((x - area.x) / area.w), quantize((y - area.y) / area.h)];
}

export function wordRects(stage, bounds) {
    const range = document.createRange();
    return Array.from(stage.querySelectorAll('[data-presentation-verse-line]')).flatMap(line => {
        const node = line.firstChild;
        if (node?.nodeType !== Node.TEXT_NODE) return [];
        return Array.from(node.data.matchAll(/\S+/gu), token => {
            range.setStart(node, token.index);
            range.setEnd(node, token.index + token[0].length);
            return Array.from(range.getClientRects(), rect => ({
                x: rect.left - bounds.left, y: rect.top - bounds.top, w: rect.width, h: rect.height,
            }));
        });
    });
}

export function nearestWord(words, x, y, tolerance = Infinity) {
    let nearest = -1;
    let distance = tolerance;
    words.forEach((rects, index) => {
        for (const rect of rects) {
            const dx = Math.max(rect.x - x, x - (rect.x + rect.w), 0);
            const dy = Math.max(rect.y - y, y - (rect.y + rect.h), 0);
            const next = Math.hypot(dx, dy);
            if (next < distance) { nearest = index; distance = next; }
        }
    });
    return nearest;
}

export function simplifyStroke(points) {
    if (points.length <= 512) return points;
    const stride = (points.length / 2 - 1) / 255;
    return Array.from({ length: 256 }, (_, index) => {
        const point = Math.round(index * stride) * 2;
        return points.slice(point, point + 2);
    }).flat();
}

export function drawMark(ctx, mark, words, area) {
    if (mark.kind === 'highlight') {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.24)';
        for (let index = mark.start; index <= mark.end; index++) {
            for (const { x, y, w, h } of words[index] ?? []) ctx.fillRect(x, y + h * .12, w, h * .76);
        }
        return;
    }
    const points = mark.points;
    if (!points?.length) return;
    const x = index => area.x + points[index] * area.w / 1000;
    const y = index => area.y + points[index + 1] * area.h / 1000;
    ctx.strokeStyle = '#67e8f9';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = Math.max(2, area.w * .006);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    if (points.length === 2) {
        ctx.arc(x(0), y(0), ctx.lineWidth / 2, 0, 2 * Math.PI);
        ctx.fill();
        return;
    }
    ctx.moveTo(x(0), y(0));
    for (let index = 2; index < points.length; index += 2) ctx.lineTo(x(index), y(index));
    ctx.stroke();
}

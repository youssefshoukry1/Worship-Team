export const PEN_MARGIN = 1000;

// Preserve the verse's 0–1000 coordinates and map each margin to the available space.
function encodeAxis(value, start, size, extent) {
    const end = start + size;
    if (value < start) return -Math.round(Math.min(1, (start - value) / start) * PEN_MARGIN);
    if (value > end) return 1000 + Math.round(Math.min(1, (value - end) / (extent - end)) * PEN_MARGIN);
    return Math.round((value - start) / size * 1000);
}

function decodeAxis(value, start, size, extent) {
    if (value < 0) return start * (1 + value / PEN_MARGIN);
    if (value > 1000) return start + size + (extent - start - size) * ((value - 1000) / PEN_MARGIN);
    return start + size * value / 1000;
}

export function penPoint(x, y, { slide, width, height }) {
    return [encodeAxis(x, slide.x, slide.w, width), encodeAxis(y, slide.y, slide.h, height)];
}

export function clipPenPoint(x, y, points, layout, clip) {
    const boundaryX = x < clip.left ? clip.left : x > clip.right ? clip.right : null;
    const boundaryY = y < clip.top ? clip.top : y > clip.bottom ? clip.bottom : null;
    if (boundaryX === null && boundaryY === null) return null;
    const { slide, width, height } = layout;
    const fromX = decodeAxis(points.at(-2), slide.x, slide.w, width);
    const fromY = decodeAxis(points.at(-1), slide.y, slide.h, height);
    const dx = x - fromX;
    const dy = y - fromY;
    const fraction = Math.min(boundaryX === null || !dx ? 1 : (boundaryX - fromX) / dx,
        boundaryY === null || !dy ? 1 : (boundaryY - fromY) / dy);
    const length = Math.max(0, Math.min(1, fraction));
    return [fromX + dx * length, fromY + dy * length];
}

function isRightToLeft(token, defaultDirection) {
    const firstLetter = token.match(/[\p{L}\p{N}]/u)?.[0];
    return firstLetter ? /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(firstLetter) : defaultDirection === 'rtl';
}

export function wordRects(stage, bounds, scaleX, scaleY) {
    const range = document.createRange();
    function measure(node, start, end) {
        range.setStart(node, start);
        range.setEnd(node, end);
        return Array.from(range.getClientRects(), rect => ({
            x: (rect.left - bounds.left) / scaleX, y: (rect.top - bounds.top) / scaleY,
            w: rect.width / scaleX, h: rect.height / scaleY,
        })).filter(rect => rect.w > 0 && rect.h > 0);
    }
    return Array.from(stage.querySelectorAll('[data-presentation-verse-line]')).flatMap(line => {
        const node = line.firstChild;
        if (node?.nodeType !== Node.TEXT_NODE) return [];
        const direction = getComputedStyle(line).direction;
        const tokens = Array.from(node.data.matchAll(/\S+/gu));
        const words = tokens.map(token => {
            const end = token.index + token[0].length;
            return {
                rects: measure(node, token.index, end),
                gap: [],
                rtl: isRightToLeft(token[0], direction),
            };
        });
        for (let i = 1; i < tokens.length; i++) {
            const previous = tokens[i - 1];
            words[i - 1].gap = measure(node, previous.index + previous[0].length, tokens[i].index)
                .filter(gap => words[i - 1].rects.some(rect => sameLine(rect, gap)) &&
                    words[i].rects.some(rect => sameLine(rect, gap)));
        }
        return words;
    });
}

export function measureSlideLayout(stage) {
    const bounds = stage.getBoundingClientRect();
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!bounds.width || !bounds.height || !width || !height) return [];
    const words = wordRects(stage, bounds, bounds.width / width, bounds.height / height);
    function encode(rects) {
        const unit = (value, length) => Math.round(Math.max(0, Math.min(1, value / length)) * 1000);
        const left = unit(Math.min(...rects.map(rect => rect.x)), width);
        const top = unit(Math.min(...rects.map(rect => rect.y)), height);
        const right = unit(Math.max(...rects.map(rect => rect.x + rect.w)), width);
        const bottom = unit(Math.max(...rects.map(rect => rect.y + rect.h)), height);
        return right > left && bottom > top ? [left, top, right - left, bottom - top] : [];
    }
    if (words.some(word => !word.rects.length)) return [];
    const layout = words.map(({ rects, gap }) => {
        const word = encode(rects);
        return word.length && gap.length ? [...word, ...encode(gap)] : word;
    });
    return layout.every(box => box.length) ? layout : [];
}

export function sharedWordRects(text, layout, width, height) {
    const tokens = text.match(/\S+/gu) ?? [];
    if (tokens.length !== layout.length) return [];
    function decode(box, offset = 0) {
        const [x, y, w, h] = box.slice(offset, offset + 4);
        return { x: x * width / 1000, y: y * height / 1000, w: w * width / 1000, h: h * height / 1000 };
    }
    return layout.map((box, index) => ({
        text: tokens[index], rtl: isRightToLeft(tokens[index], 'rtl'),
        rects: [decode(box)], gap: box.length === 8 ? [decode(box, 4)] : [],
    }));
}

export function nearestWord(words, x, y, tolerance = Infinity) {
    let nearest = null;
    let distance = tolerance;
    words.forEach(({ rects, rtl }, index) => {
        for (const rect of rects) {
            const dx = Math.max(rect.x - x, x - (rect.x + rect.w), 0);
            const dy = Math.max(rect.y - y, y - (rect.y + rect.h), 0);
            const next = Math.hypot(dx, dy);
            if (next < distance) {
                nearest = { index, rect, rtl, x };
                distance = next;
            }
        }
    });
    return nearest;
}

function sameLine(a, b) {
    return Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < Math.min(a.h, b.h) / 2;
}

function highlightBands(words, start, end, from, to) {
    const rects = [];
    if (from) rects.push(...(words[start - 1]?.gap.filter(gap => sameLine(gap, from.rect)) ?? []));
    for (let index = start; index <= end; index++) {
        const word = words[index];
        if (!word) continue;
        rects.push(...word.rects);
        if (index < end) rects.push(...word.gap);
        else if (to) rects.push(...word.gap.filter(gap => sameLine(gap, to.rect)));
    }
    const lines = [];
    for (const rect of rects) {
        const line = lines.find(line => sameLine(line[0], rect));
        if (line) line.push(rect);
        else lines.push([rect]);
    }
    return lines.flatMap(line => {
        const bands = [];
        for (const rect of line.sort((a, b) => a.x - b.x)) {
            const previous = bands.at(-1);
            if (previous && rect.x <= previous.x + previous.w + 1) {
                const top = Math.min(rect.y, previous.y);
                previous.h = Math.max(rect.y + rect.h, previous.y + previous.h) - top;
                previous.y = top;
                previous.w = Math.max(previous.x + previous.w, rect.x + rect.w) - previous.x;
            } else {
                bands.push({ ...rect });
            }
        }
        return bands;
    });
}

function containsWord(band, rect) {
    const center = rect.x + rect.w / 2;
    return sameLine(band, rect) && center >= band.x && center <= band.x + band.w;
}

function drawHighlight(ctx, mark, words, accent) {
    const { start, end, anchor, head } = mark;
    if (anchor && !head) return;
    const backwards = head && (head.index < anchor.index ||
        (head.index === anchor.index && (sameLine(head.rect, anchor.rect)
            ? (head.x - anchor.x) * (anchor.rtl ? -1 : 1) < 0
            : head.rect.y < anchor.rect.y)));
    const from = backwards ? head : anchor;
    const to = backwards ? anchor : head;

    ctx.save();
    ctx.fillStyle = accent;
    ctx.globalAlpha = .15;
    for (const band of highlightBands(words, start, end, from, to)) {
        const startsHere = from && containsWord(band, from.rect);
        const endsHere = to && containsWord(band, to.rect);
        let left = band.x;
        let right = band.x + band.w;
        if (from && startsHere && endsHere) {
            left = Math.max(left, Math.min(from.x, to.x));
            right = Math.min(right, Math.max(from.x, to.x));
        } else {
            if (from && startsHere) {
                if (from.rtl) right = Math.min(right, from.x);
                else left = Math.max(left, from.x);
            }
            if (endsHere) {
                if (to.rtl) left = Math.max(left, to.x);
                else right = Math.min(right, to.x);
            }
        }
        if (right <= left) continue;

        const width = right - left;
        const y = band.y - 2;
        const height = band.h + 4;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(left, y, width, height, 5);
        else ctx.rect(left, y, width, height);
        ctx.fill();
    }
    ctx.restore();
}

export function simplifyStroke(points) {
    if (points.length <= 512) return points;
    const stride = (points.length / 2 - 1) / 255;
    return Array.from({ length: 256 }, (_, index) => {
        const point = Math.round(index * stride) * 2;
        return points.slice(point, point + 2);
    }).flat();
}

export function drawMark(ctx, mark, { words, width, height, slide, scaleX, scaleY, accent }) {
    if (mark.kind === 'highlight') {
        ctx.save();
        ctx.translate(slide.x, slide.y);
        ctx.scale(scaleX, scaleY);
        drawHighlight(ctx, mark, words, accent);
        ctx.restore();
        return;
    }
    const points = mark.points;
    if (!points?.length) return;
    const x = index => decodeAxis(points[index], slide.x, slide.w, width);
    const y = index => decodeAxis(points[index + 1], slide.y, slide.h, height);
    ctx.strokeStyle = '#67e8f9';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = slide.w * .006;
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

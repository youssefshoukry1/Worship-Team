'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { drawMark, MAX_INK_MARGIN, nearestWord, penPoint, simplifyStroke, wordRects } from './annotationGeometry';

const CANVAS = 'pointer-events-none absolute inset-0 size-full';
const PREVIEW_MS = 90;
const PREVIEW_TTL = 1500;

export default function PresentationAnnotationLayer({ mode, marks, target, subscribe, onCommit, onPreview, onInkMargin, slide, viewport, layoutKey, sharedWords }) {
    const root = useRef(null);
    const committedCanvas = useRef(null);
    const previewCanvas = useRef(null);
    const geometry = useRef(null);
    const gesture = useRef(null);
    const remote = useRef(null);
    const canceledPreview = useRef(null);
    const frame = useRef(0);
    const remoteTimer = useRef(0);
    const pending = useRef(null);
    const pendingTimer = useRef(0);
    const marksRef = useRef(marks);
    const publishedMargin = useRef(null);
    const highlightInput = useRef(null);

    function clear(ctx) {
        ctx.save();
        ctx.resetTransform();
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.restore();
    }

    const paintPreview = () => {
        if (frame.current) return;
        frame.current = requestAnimationFrame(() => {
            frame.current = 0;
            const layout = geometry.current;
            const ctx = previewCanvas.current?.getContext('2d');
            if (!layout || !ctx) return;
            clear(ctx);
            if (pending.current) drawMark(ctx, pending.current, layout);
            if (gesture.current) drawMark(ctx, gesture.current, layout);
            for (const points of remote.current?.chunks ?? []) {
                drawMark(ctx, { kind: 'pen', points }, layout);
            }
        });
    };

    function paintCommitted() {
        const layout = geometry.current;
        const ctx = committedCanvas.current?.getContext('2d');
        if (!layout || !ctx) return;
        clear(ctx);
        for (const mark of marksRef.current) drawMark(ctx, mark, layout);
    }

    function measure() {
        const stage = slide.current;
        const { clientWidth: width, clientHeight: height } = stage;
        const { clientWidth: surfaceWidth, clientHeight: surfaceHeight } = root.current;
        const bounds = root.current.getBoundingClientRect();
        const stageBounds = stage.getBoundingClientRect();
        if (!width || !height || !surfaceWidth || !surfaceHeight || !stageBounds.width || !stageBounds.height) return;
        const scaleX = stageBounds.width / width;
        const scaleY = stageBounds.height / height;
        const left = stageBounds.left - bounds.left;
        const top = stageBounds.top - bounds.top;
        if (gesture.current && geometry.current &&
            (geometry.current.scaleX !== scaleX || geometry.current.scaleY !== scaleY ||
                geometry.current.surfaceWidth !== surfaceWidth || geometry.current.surfaceHeight !== surfaceHeight)) cancel();
        const pixelScale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1300000 / (surfaceWidth * surfaceHeight)));
        const marginX = Math.max(left, surfaceWidth - left - stageBounds.width);
        const marginY = Math.max(top, surfaceHeight - top - stageBounds.height);
        geometry.current = {
            width, height, surfaceWidth, surfaceHeight, scaleX, scaleY,
            inkMargin: [marginX / stageBounds.width, marginY / stageBounds.height]
                .map(margin => Math.min(MAX_INK_MARGIN, Math.ceil(Math.max(0, margin) * 1000))),
            words: sharedWords ?? wordRects(stage, stageBounds, scaleX, scaleY),
            accent: getComputedStyle(root.current).color,
        };
        if (highlightInput.current) {
            Object.assign(highlightInput.current.style, {
                left: `${left}px`, top: `${top}px`, width: `${stageBounds.width}px`, height: `${stageBounds.height}px`,
            });
        }
        for (const canvas of [committedCanvas.current, previewCanvas.current]) {
            const canvasWidth = Math.max(1, Math.round(surfaceWidth * pixelScale));
            const canvasHeight = Math.max(1, Math.round(surfaceHeight * pixelScale));
            if (canvas.width !== canvasWidth || canvas.height !== canvasHeight) {
                canvas.width = canvasWidth;
                canvas.height = canvasHeight;
            }
            const rasterX = canvasWidth / surfaceWidth;
            const rasterY = canvasHeight / surfaceHeight;
            canvas.getContext('2d')?.setTransform(scaleX * rasterX, 0, 0, scaleY * rasterY, left * rasterX, top * rasterY);
        }
        paintCommitted();
        paintPreview();
    }

    function cancel(event) {
        if (event?.pointerId != null && gesture.current?.pointer !== event.pointerId) return;
        const current = gesture.current;
        if (current?.kind === 'pen' && current.sent) current.sendPreview?.({ id: current.id, sequence: current.sequence, cancel: true });
        gesture.current = null;
        paintPreview();
    }

    useEffect(() => {
        let mounted = true;
        let measureFrame = 0;
        const stage = slide.current;
        const schedule = () => {
            if (!mounted || measureFrame) return;
            measureFrame = requestAnimationFrame(() => { measureFrame = 0; measure(); });
        };
        const sizeObserver = new ResizeObserver(schedule);
        sizeObserver.observe(stage);
        sizeObserver.observe(root.current);
        const contentObserver = new MutationObserver(schedule);
        contentObserver.observe(stage, { childList: true, characterData: true, subtree: true });
        document.fonts?.ready.then(schedule);
        window.addEventListener('resize', schedule);
        window.addEventListener('blur', cancel);
        measure();
        return () => {
            mounted = false;
            const current = gesture.current;
            if (current?.kind === 'pen' && current.sent) current.sendPreview?.({ id: current.id, sequence: current.sequence, cancel: true });
            gesture.current = null;
            sizeObserver.disconnect();
            contentObserver.disconnect();
            window.removeEventListener('resize', schedule);
            window.removeEventListener('blur', cancel);
            cancelAnimationFrame(measureFrame);
            cancelAnimationFrame(frame.current);
            frame.current = 0;
            clearTimeout(remoteTimer.current);
            clearTimeout(pendingTimer.current);
        };
    }, []);

    useEffect(() => {
        marksRef.current = marks;
        remote.current = null;
        canceledPreview.current = null;
        pending.current = null;
        paintCommitted();
        paintPreview();
    }, [marks, target?.deck, target?.slide]);

    useLayoutEffect(() => { measure(); }, [layoutKey, sharedWords, mode]);
    useEffect(() => { cancel(); }, [mode, target?.deck, target?.slide, target?.revision]);

    useEffect(() => {
        if (!target || !subscribe) return;
        return subscribe(packet => {
            if (packet.deck !== target.deck || packet.slide !== target.slide || packet.revision !== target.revision ||
                marks.some(mark => mark.id === packet.id)) return;
            if (packet.cancel) {
                canceledPreview.current = packet.id;
                if (remote.current?.id === packet.id) remote.current = null;
                paintPreview();
                return;
            }
            if (canceledPreview.current === packet.id) return;
            if (remote.current?.id !== packet.id) remote.current = { id: packet.id, sequence: -1, chunks: [] };
            const path = remote.current;
            if (packet.sequence <= path.sequence || path.chunks.length >= 256) return;
            path.sequence = packet.sequence;
            path.chunks.push(packet.points);
            paintPreview();
            clearTimeout(remoteTimer.current);
            remoteTimer.current = setTimeout(() => { remote.current = null; paintPreview(); }, PREVIEW_TTL);
        });
    }, [subscribe, target, marks]);

    function shareMargin([x, y], layout) {
        if (!onInkMargin || (x >= 0 && x <= 1000 && y >= 0 && y <= 1000)) return;
        const targetMargin = target?.inkMargin ?? [0, 0];
        const pendingMargin = publishedMargin.current?.target === target ? publishedMargin.current?.margin : null;
        const current = targetMargin.map((margin, index) => Math.max(margin, pendingMargin?.[index] ?? 0));
        const needed = [x, y].map(point => Math.max(-point, point - 1000, 0));
        if (needed.every((margin, index) => margin <= current[index])) return;
        const margin = current.map((value, index) => Math.max(value, needed[index], layout.inkMargin[index]));
        if (onInkMargin(margin)) publishedMargin.current = { target, margin };
    }

    function start(event) {
        if (!mode || event.button !== 0 || !event.isPrimary || gesture.current) return;
        if (!geometry.current) measure();
        const layout = geometry.current;
        if (!layout) return;
        const bounds = slide.current.getBoundingClientRect();
        const scaleX = bounds.width / layout.width;
        const scaleY = bounds.height / layout.height;
        if (!scaleX || !scaleY) return;
        const x = (event.clientX - bounds.left) / scaleX;
        const y = (event.clientY - bounds.top) / scaleY;
        const id = globalThis.crypto?.randomUUID?.() ?? `mark-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const next = { id, kind: mode, pointer: event.pointerId, left: bounds.left, top: bounds.top, scaleX, scaleY };
        if (mode === 'highlight') {
            const anchor = nearestWord(layout.words, x, y, 14 / scaleX);
            if (!anchor) return;
            Object.assign(next, { anchor, start: anchor.index, end: anchor.index });
        } else {
            const points = penPoint(x, y, layout);
            shareMargin(points, layout);
            Object.assign(next, { points, clip: viewport.current.getBoundingClientRect(),
                sent: 0, sequence: 0, lastPreview: performance.now(), sendPreview: onPreview });
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = next;
        paintPreview();
    }

    function move(event) {
        const current = gesture.current;
        const layout = geometry.current;
        if (!current || current.pointer !== event.pointerId || !layout) return;
        const x = (event.clientX - current.left) / current.scaleX;
        const y = (event.clientY - current.top) / current.scaleY;
        if (current.kind === 'highlight') {
            const head = nearestWord(layout.words, x, y);
            if (!head) return;
            const { anchor } = current;
            current.head = head.rect === anchor.rect && Math.abs(x - anchor.x) * current.scaleX < 2 ? null : head;
            current.start = Math.min(anchor.index, head.index);
            current.end = Math.max(anchor.index, head.index);
        } else if (current.points.length < 4096) {
            const { clip } = current;
            const penX = (Math.max(clip.left, Math.min(clip.right, event.clientX)) - current.left) / current.scaleX;
            const penY = (Math.max(clip.top, Math.min(clip.bottom, event.clientY)) - current.top) / current.scaleY;
            const [px, py] = penPoint(penX, penY, layout);
            const end = current.points.length;
            if (Math.abs(current.points[end - 2] - px) + Math.abs(current.points[end - 1] - py) >= 2) {
                shareMargin([px, py], layout);
                current.points.push(px, py);
            }
            const now = performance.now();
            if (current.sendPreview && now - current.lastPreview >= PREVIEW_MS && current.points.length > current.sent) {
                const from = Math.max(0, current.sent - 2, current.points.length - 64);
                current.sendPreview({ id: current.id, sequence: current.sequence++, points: current.points.slice(from) });
                current.sent = current.points.length;
                current.lastPreview = now;
            }
        }
        paintPreview();
    }

    function finish(event) {
        const current = gesture.current;
        if (!current || current.pointer !== event.pointerId) return;
        move(event);
        gesture.current = null;
        const { id, kind, points, start, end } = current;
        const mark = kind === 'pen' ? { id, kind, points: simplifyStroke(points) } : { id, kind, start, end };
        pending.current = mark;
        clearTimeout(pendingTimer.current);
        pendingTimer.current = setTimeout(() => { pending.current = null; paintPreview(); }, PREVIEW_TTL);
        onCommit?.(mark);
        paintPreview();
    }

    return (
        <div ref={root} data-presentation-ink className="pointer-events-none absolute inset-0 z-10 text-sky-500" aria-hidden="true">
            <canvas ref={committedCanvas} className={CANVAS} />
            <canvas ref={previewCanvas} className={CANVAS} />
            {mode && <div key={mode} ref={mode === 'highlight' ? highlightInput : null} data-annotation-input
                className={`pointer-events-auto absolute touch-none select-none ${mode === 'pen' ? 'inset-0 cursor-crosshair' : 'cursor-text'}`}
                onPointerDown={start} onPointerMove={move} onPointerUp={finish}
                onPointerCancel={cancel} onLostPointerCapture={cancel} />}
        </div>
    );
}

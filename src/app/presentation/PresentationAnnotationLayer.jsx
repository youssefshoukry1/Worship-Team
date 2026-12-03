'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { clipPenPoint, drawMark, nearestWord, PEN_MARGIN, penPoint, simplifyStroke, wordRects } from './annotationGeometry';

const CANVAS = 'pointer-events-none absolute inset-0 size-full';
const PREVIEW_MS = 90;
const PREVIEW_TTL = 1500;

export default function PresentationAnnotationLayer({ mode, marks, target, subscribe, onCommit, onPreview, onLayout, viewport, slideRef, layoutKey, sharedWords, bottomBoundary }) {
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
    const wordsRef = useRef(sharedWords);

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
        const element = root.current;
        if (!element) return;
        const { clientWidth: width, clientHeight: height } = element;
        const bounds = element.getBoundingClientRect();
        const stage = slideRef.current;
        const stageBounds = stage.getBoundingClientRect();
        if (!width || !height || !stageBounds.width || !stageBounds.height) return;
        const scaleX = stageBounds.width / stage.clientWidth;
        const scaleY = stageBounds.height / stage.clientHeight;
        const slide = { x: stageBounds.left - bounds.left, y: stageBounds.top - bounds.top, w: stageBounds.width, h: stageBounds.height };
        const previous = geometry.current;
        if (gesture.current && previous && (previous.width !== width || previous.height !== height ||
            previous.scaleX !== scaleX || previous.scaleY !== scaleY)) cancel();
        const pixelScale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1300000 / (width * height)));
        geometry.current = {
            width, height, slide, scaleX, scaleY,
            words: wordsRef.current ?? wordRects(stage, stageBounds, scaleX, scaleY),
            accent: getComputedStyle(element).color,
        };
        for (const canvas of [committedCanvas.current, previewCanvas.current]) {
            const canvasWidth = Math.max(1, Math.round(width * pixelScale));
            const canvasHeight = Math.max(1, Math.round(height * pixelScale));
            if (canvas.width !== canvasWidth || canvas.height !== canvasHeight) {
                canvas.width = canvasWidth;
                canvas.height = canvasHeight;
            }
            canvas.getContext('2d')?.setTransform(canvasWidth / width, 0, 0, canvasHeight / height, 0, 0);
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
        const stage = slideRef.current;
        const schedule = () => {
            if (!mounted || measureFrame) return;
            measureFrame = requestAnimationFrame(() => { measureFrame = 0; measure(); });
        };
        const sizeObserver = new ResizeObserver(schedule);
        sizeObserver.observe(stage);
        const contentObserver = new MutationObserver(schedule);
        contentObserver.observe(stage, { childList: true, characterData: true, subtree: true });
        document.fonts?.ready.then(schedule);
        window.addEventListener('resize', schedule);
        window.addEventListener('blur', cancel);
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

    useLayoutEffect(() => {
        wordsRef.current = sharedWords;
        measure();
    }, [layoutKey, sharedWords]);
    useLayoutEffect(() => {
        const layer = root.current;
        const frame = viewport.current;
        const controls = bottomBoundary?.current;
        if (!controls) return;
        function clipToControls() {
            const bounds = layer.getBoundingClientRect();
            const inset = Math.min(bounds.height, Math.max(0, bounds.bottom - controls.getBoundingClientRect().top));
            if (layer.style.getPropertyValue('--ink-bottom-inset') !== `${inset}px` && gesture.current) cancel();
            layer.style.setProperty('--ink-bottom-inset', `${inset}px`);
        }
        clipToControls();
        const observer = new ResizeObserver(clipToControls);
        for (const element of [layer, frame, controls]) observer.observe(element);
        frame.addEventListener('scroll', clipToControls, { passive: true });
        return () => {
            observer.disconnect();
            frame.removeEventListener('scroll', clipToControls);
            layer.style.removeProperty('--ink-bottom-inset');
        };
    }, [bottomBoundary, layoutKey, viewport]);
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

    function start(event) {
        if (!mode || event.button !== 0 || !event.isPrimary || gesture.current) return;
        if (!geometry.current) measure();
        const layout = geometry.current;
        if (!layout) return;
        const bounds = root.current.getBoundingClientRect();
        const x = event.clientX - bounds.left;
        const y = event.clientY - bounds.top;
        const id = globalThis.crypto?.randomUUID?.() ?? `mark-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const next = { id, kind: mode, pointer: event.pointerId, left: bounds.left, top: bounds.top };
        if (mode === 'highlight') {
            const anchor = wordAt(layout, x, y, 14);
            if (!anchor) return;
            Object.assign(next, { anchor, start: anchor.index, end: anchor.index });
        } else {
            const visible = viewport.current.getBoundingClientRect();
            const clip = {
                left: Math.max(0, visible.left - bounds.left),
                top: Math.max(0, visible.top - bounds.top),
                right: Math.min(layout.width, visible.right - bounds.left),
                bottom: Math.min(layout.height, visible.bottom - bounds.top,
                    (bottomBoundary?.current?.getBoundingClientRect().top ?? visible.bottom) - bounds.top),
            };
            Object.assign(next, { points: penPoint(x, y, layout), clip,
                sent: 0, sequence: 0, lastPreview: performance.now(), sendPreview: onPreview });
            shareMargin(next, next.points);
        }
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = next;
        paintPreview();
    }

    function move(event) {
        const current = gesture.current;
        const layout = geometry.current;
        if (!current || current.pointer !== event.pointerId || !layout) return;
        const x = event.clientX - current.left;
        const y = event.clientY - current.top;
        if (current.kind === 'highlight') {
            const head = wordAt(layout, x, y);
            if (!head) return;
            const { anchor } = current;
            current.head = head.rect === anchor.rect && Math.abs(head.x - anchor.x) * layout.scaleX < 2 ? null : head;
            current.start = Math.min(anchor.index, head.index);
            current.end = Math.max(anchor.index, head.index);
        } else {
            const edge = clipPenPoint(x, y, current.points, layout, current.clip);
            const [px, py] = penPoint(edge?.[0] ?? x, edge?.[1] ?? y, layout);
            const end = current.points.length;
            const distance = Math.abs(current.points[end - 2] - px) + Math.abs(current.points[end - 1] - py);
            if ((distance >= 2 && end < 4096) || (edge && distance > 0)) {
                shareMargin(current, [px, py]);
                current.points.push(px, py);
            }
            if (edge) {
                commitGesture(current);
                if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                    event.currentTarget.releasePointerCapture(event.pointerId);
                }
                return;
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

    function wordAt({ words, slide, scaleX, scaleY }, x, y, tolerance = Infinity) {
        return nearestWord(words, (x - slide.x) / scaleX, (y - slide.y) / scaleY, tolerance / scaleX);
    }

    function shareMargin(stroke, [x, y]) {
        if (!target || !onLayout || stroke.marginSent || target.inkMargin?.every(value => value >= PEN_MARGIN)) return;
        if (x >= 0 && x <= 1000 && y >= 0 && y <= 1000) return;
        stroke.marginSent = onLayout(target, { inkMargin: [PEN_MARGIN, PEN_MARGIN] });
    }

    function finish(event) {
        const current = gesture.current;
        if (!current || current.pointer !== event.pointerId) return;
        move(event);
        if (gesture.current === current) commitGesture(current);
    }

    function commitGesture(current) {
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
        <div ref={root} data-presentation-ink className="pointer-events-none absolute inset-0 z-10 overflow-hidden text-sky-500"
            style={bottomBoundary ? { clipPath: 'inset(0 0 var(--ink-bottom-inset, 0px))' } : undefined} aria-hidden="true">
            <canvas ref={committedCanvas} className={CANVAS} />
            <canvas ref={previewCanvas} className={CANVAS} />
            {mode && <div key={mode} data-annotation-input
                className={`pointer-events-auto absolute inset-0 touch-none select-none ${mode === 'pen'
                    ? 'cursor-crosshair after:pointer-events-none after:absolute after:inset-x-0 after:top-0 after:bottom-[var(--ink-bottom-inset,0px)] after:ring-1 after:ring-inset after:ring-sky-400/25'
                    : 'cursor-text'}`}
                onPointerDown={start} onPointerMove={move} onPointerUp={finish}
                onPointerCancel={cancel} onLostPointerCapture={cancel} />}
        </div>
    );
}

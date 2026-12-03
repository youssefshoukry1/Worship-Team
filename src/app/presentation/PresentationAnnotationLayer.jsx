'use client';

import { useEffect, useRef } from 'react';
import { drawingArea, drawMark, nearestWord, penPoint, simplifyStroke, wordRects } from './annotationGeometry';

const CANVAS = 'pointer-events-none absolute inset-0 size-full';
const PREVIEW_MS = 90;
const PREVIEW_TTL = 1500;

export default function PresentationAnnotationLayer({ mode, marks, target, subscribe, onCommit, onPreview, layoutKey }) {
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

    const paintPreview = () => {
        if (frame.current) return;
        frame.current = requestAnimationFrame(() => {
            frame.current = 0;
            const layout = geometry.current;
            const ctx = previewCanvas.current?.getContext('2d');
            if (!layout || !ctx) return;
            ctx.clearRect(0, 0, layout.width, layout.height);
            if (pending.current) drawMark(ctx, pending.current, layout.words, layout.area);
            if (gesture.current) drawMark(ctx, gesture.current, layout.words, layout.area);
            for (const points of remote.current?.chunks ?? []) {
                drawMark(ctx, { kind: 'pen', points }, layout.words, layout.area);
            }
        });
    };

    function paintCommitted() {
        const layout = geometry.current;
        const ctx = committedCanvas.current?.getContext('2d');
        if (!layout || !ctx) return;
        ctx.clearRect(0, 0, layout.width, layout.height);
        for (const mark of marksRef.current) drawMark(ctx, mark, layout.words, layout.area);
    }

    function measure() {
        const bounds = root.current?.getBoundingClientRect();
        if (!bounds?.width || !bounds.height) return;
        const { width, height } = bounds;
        if (gesture.current && geometry.current &&
            (geometry.current.width !== width || geometry.current.height !== height)) cancel();
        const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1300000 / (width * height)));
        const stage = root.current.parentElement;
        geometry.current = { width, height, area: drawingArea(width, height), words: wordRects(stage, bounds) };
        for (const canvas of [committedCanvas.current, previewCanvas.current]) {
            const canvasWidth = Math.max(1, Math.round(width * dpr));
            const canvasHeight = Math.max(1, Math.round(height * dpr));
            if (canvas.width !== canvasWidth || canvas.height !== canvasHeight) {
                canvas.width = canvasWidth;
                canvas.height = canvasHeight;
            }
            canvas.getContext('2d')?.setTransform(dpr, 0, 0, dpr, 0, 0);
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
        const stage = root.current.parentElement;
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

    useEffect(() => { measure(); }, [layoutKey]);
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
        measure();
        const layout = geometry.current;
        if (!layout) return;
        const bounds = root.current.getBoundingClientRect();
        const x = event.clientX - bounds.left;
        const y = event.clientY - bounds.top;
        const id = globalThis.crypto?.randomUUID?.() ?? `mark-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const next = { id, kind: mode, pointer: event.pointerId, left: bounds.left, top: bounds.top };
        if (mode === 'highlight') {
            const word = nearestWord(layout.words, x, y, 14);
            if (word < 0) return;
            Object.assign(next, { anchor: word, start: word, end: word });
        } else {
            const { area } = layout;
            if (!area.w || x < area.x || x > area.x + area.w || y < area.y || y > area.y + area.h) return;
            Object.assign(next, { points: penPoint(x, y, area), sent: 0, sequence: 0, lastPreview: performance.now(), sendPreview: onPreview });
        }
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
            const word = nearestWord(layout.words, x, y);
            if (word < 0) return;
            current.start = Math.min(current.anchor, word);
            current.end = Math.max(current.anchor, word);
        } else if (current.points.length < 4096) {
            const [px, py] = penPoint(x, y, layout.area);
            const end = current.points.length;
            if (Math.abs(current.points[end - 2] - px) + Math.abs(current.points[end - 1] - py) >= 2) {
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
        <div ref={root} className="pointer-events-none absolute inset-0 z-10" aria-hidden="true">
            <canvas ref={committedCanvas} className={CANVAS} />
            <canvas ref={previewCanvas} className={CANVAS} />
            {mode && <div data-annotation-input className={`pointer-events-auto absolute inset-0 touch-none select-none ${mode === 'pen' ? 'cursor-crosshair' : 'cursor-text'}`}
                onPointerDown={start} onPointerMove={move} onPointerUp={finish}
                onPointerCancel={cancel} onLostPointerCapture={cancel} />}
        </div>
    );
}

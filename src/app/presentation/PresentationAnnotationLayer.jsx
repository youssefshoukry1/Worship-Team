'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { drawPen, eraseHighlightWords, highlightPath, nearestWord, paintHighlight, PEN_MARGIN, penPoint, simplifyStroke, wordRects } from './annotationGeometry';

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
    const savedHighlight = useRef(null);
    const baseHighlight = useRef(null);
    const previewedErase = useRef(null);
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
            const erase = gesture.current?.erase ?? pending.current?.erase ?? null;
            if (previewedErase.current !== erase) paintCommitted();
            const drafts = [pending.current, gesture.current].filter(Boolean);
            const highlights = drafts.filter(mark => mark.kind === 'highlight' && !mark.erasing);
            if (highlights.length) {
                paintHighlight(ctx, highlightPath(highlights, layout.words), layout);
                if (savedHighlight.current) paintHighlight(ctx, savedHighlight.current, layout, true);
            }
            for (const mark of drafts) if (mark.kind === 'pen') drawPen(ctx, mark, layout);
            for (const points of remote.current?.chunks ?? []) {
                drawPen(ctx, { points }, layout);
            }
        });
    };

    function paintCommitted() {
        const layout = geometry.current;
        const ctx = committedCanvas.current?.getContext('2d');
        if (!layout || !ctx) return;
        clear(ctx);
        const erase = gesture.current?.erase ?? pending.current?.erase ?? null;
        previewedErase.current = erase;
        const marks = marksRef.current;
        const { words } = layout;
        if (baseHighlight.current?.marks !== marks || baseHighlight.current.words !== words) {
            const highlights = marks.filter(mark => mark.kind === 'highlight');
            baseHighlight.current = { marks, words, path: highlights.length ? highlightPath(highlights, words) : null };
        }
        savedHighlight.current = erase && !erase.head
            ? highlightPath(eraseHighlightWords(marks, erase.start, erase.end).filter(mark => mark.kind === 'highlight'), words)
            : baseHighlight.current.path;
        if (savedHighlight.current) paintHighlight(ctx, savedHighlight.current, layout);
        if (erase?.head) paintHighlight(ctx, highlightPath([erase], layout.words), layout, true);
        for (const mark of marksRef.current) if (mark.kind === 'pen') drawPen(ctx, mark, layout);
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
            const original = marksRef.current.findLast(mark => mark.kind === 'highlight' && mark.start <= anchor.index && mark.end >= anchor.index);
            Object.assign(next, { anchor, pointerWord: anchor, original, start: anchor.index, end: anchor.index });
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
            const { anchor, pointerWord } = current;
            const offset = head.index - anchor.index;
            const previousOffset = pointerWord.index - anchor.index;
            const withinWord = (head.x - anchor.x) * (anchor.rtl ? -1 : 1) * layout.scaleX;
            const direction = offset || (head.rect === anchor.rect && Math.abs(withinWord) >= 2 ? Math.sign(withinWord) : 0);
            if (current.erasing === undefined && direction) {
                current.erasing = !!current.original && (current.original.backwards ? direction > 0 : direction < 0);
            }
            if (current.erasing) {
                const reverse = current.original.backwards ? direction > 0 : direction < 0;
                current.erase = reverse ? { start: Math.min(anchor.index, head.index), end: Math.max(anchor.index, head.index), anchor, head } : null;
                paintPreview();
                return;
            }
            const movesBackInsideWord = offset && offset === previousOffset && head.rect === pointerWord.rect &&
                (head.x - pointerWord.x) * (head.rtl ? -1 : 1) * offset < 0;
            if (offset !== previousOffset) {
                current.retracting = offset * previousOffset >= 0 && Math.abs(offset) < Math.abs(previousOffset);
            }
            current.pointerWord = head;
            current.start = Math.min(anchor.index, head.index);
            current.end = Math.max(anchor.index, head.index);
            if (current.retracting) {
                const farEdgeIsRight = (offset > 0) !== head.rtl;
                current.head = offset === 0 ? null : { ...head, x: head.rect.x + (farEdgeIsRight ? head.rect.w : 0) };
            } else if (!movesBackInsideWord) {
                current.head = head.rect === anchor.rect && Math.abs(head.x - anchor.x) * layout.scaleX < 2 ? null : head;
            }
        } else {
            const { left, top, right, bottom } = current.clip;
            // Keep pointer capture until release and keep the ink within the drawable area.
            const [px, py] = penPoint(Math.max(left, Math.min(x, right)), Math.max(top, Math.min(y, bottom)), layout);
            const end = current.points.length;
            const distance = Math.abs(current.points[end - 2] - px) + Math.abs(current.points[end - 1] - py);
            if (distance >= 2 && end < 4096) {
                shareMargin(current, [px, py]);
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
        if (current.erasing && !current.erase) {
            paintPreview();
            return;
        }
        if (kind === 'highlight' && !current.erasing) {
            if (current.retracting && start === end) {
                paintPreview();
                return;
            }
            const highlights = marksRef.current.filter(mark => mark.kind === 'highlight').sort((a, b) => a.start - b.start);
            let coveredThrough = start - 1;
            for (const mark of highlights) {
                if (mark.start <= Math.max(start, coveredThrough)) coveredThrough = Math.max(coveredThrough, mark.end);
            }
            if (coveredThrough >= end) {
                paintPreview();
                return;
            }
        }
        const mark = current.erase ? { action: 'erase-highlight', start: current.erase.start, end: current.erase.end } : kind === 'pen'
            ? { id, kind, points: simplifyStroke(points) }
            : { id, kind, start, end, ...(current.pointerWord.index < current.anchor.index && { backwards: true }) };
        pending.current = current.erase ? { erase: mark } : mark;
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

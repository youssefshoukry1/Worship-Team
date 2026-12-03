'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import PresentationAnnotationLayer from './PresentationAnnotationLayer';
import { measureSlideLayout, sharedWordRects } from './annotationGeometry';

const SLIDE_WIDTH = 480;
const SLIDE_HEIGHT = 360;
const TEXT_INSET = 16;
const VERSE_TEXT = 'font-arabic text-[32px] font-normal leading-[1.9] tracking-normal text-slate-100';

function SharedVerseWords({ words }) {
    const root = useRef(null);
    useLayoutEffect(() => {
        let mounted = true;
        const fit = () => {
            if (!mounted) return;
            const stage = root.current;
            const scale = stage.getBoundingClientRect().width / stage.clientWidth;
            if (!scale) return;
            const boxes = Array.from(stage.children);
            for (const box of boxes) box.firstChild.style.transform = '';
            const range = document.createRange();
            const sizes = boxes.map(box => {
                const word = box.firstChild;
                range.selectNodeContents(word);
                const rect = range.getBoundingClientRect();
                const bounds = box.getBoundingClientRect();
                const xScale = bounds.width / rect.width;
                const yScale = bounds.height / rect.height;
                return { word, xScale, yScale, x: (bounds.left - rect.left) / scale, y: (bounds.top - rect.top) / scale };
            });
            for (const { word, xScale, yScale, x, y } of sizes) {
                if (Number.isFinite(xScale) && Number.isFinite(yScale)) {
                    word.style.transform = `translate(${x * xScale}px, ${y * yScale}px) scale(${xScale}, ${yScale})`;
                }
            }
        };
        fit();
        void document.fonts?.ready.then(fit);
        return () => { mounted = false; };
    }, [words]);

    return (
        <div ref={root} className="pointer-events-none absolute inset-0 [-webkit-text-size-adjust:none] [text-size-adjust:none]" aria-hidden="true">
            {words.map(({ text, rtl, rects: [{ x, y, w, h }] }, index) => (
                <span key={index} data-presentation-word className="absolute" style={{ left: x, top: y, width: w, height: h }}>
                    <span dir={rtl ? 'rtl' : 'ltr'} className={`absolute left-0 top-0 w-max origin-top-left whitespace-pre ${VERSE_TEXT}`}>{text}</span>
                </span>
            ))}
        </div>
    );
}

export default function BiblePresentationVerse({ text, zoom = 1, insetX = 0, insetY = 0, annotations, target, onLayout }) {
    const viewport = useRef(null);
    const content = useRef(null);
    const slide = useRef(null);
    const published = useRef(null);
    const [size, setSize] = useState(null);
    const layout = target?.layout;
    const words = useMemo(() => layout && text ? sharedWordRects(text, layout, SLIDE_WIDTH, SLIDE_HEIGHT) : null, [text, layout]);
    const sharedWords = words?.length ? words : null;

    useLayoutEffect(() => {
        const frame = viewport.current;
        const verse = content.current;
        if (!frame || !verse) return;
        const measure = () => {
            const { clientWidth: width, clientHeight: height } = frame;
            const textHeight = verse.offsetHeight;
            setSize(current => current?.width === width && current.height === height && current.textHeight === textHeight
                ? current : { width, height, textHeight });
        };
        const observer = new ResizeObserver(measure);
        observer.observe(frame);
        observer.observe(verse);
        measure();
        return () => observer.disconnect();
    }, [text]);

    const width = size?.width ?? 0;
    const height = size?.height ?? 0;
    const scale = Math.min(Math.max(0, width - 2 * insetX) / SLIDE_WIDTH,
        Math.max(0, height - 2 * insetY) / SLIDE_HEIGHT) * zoom;
    const frameWidth = Math.max(width, Math.ceil(SLIDE_WIDTH * scale));
    const frameHeight = Math.max(height, Math.ceil(SLIDE_HEIGHT * scale));
    const textScale = Math.min(1, (SLIDE_HEIGHT - 2 * TEXT_INSET) / (size?.textHeight || 1));

    useLayoutEffect(() => {
        const frame = viewport.current;
        if (!frame || !width || !height) return;
        frame.scrollLeft = (frameWidth - width) / 2;
        frame.scrollTop = (frameHeight - height) / 2;
    }, [width, height, scale, frameWidth, frameHeight]);

    useEffect(() => {
        if (!onLayout || !target || layout || annotations?.mode !== 'pen' || !scale) return;
        let active = true;
        function publish() {
            if (!active || published.current === target) return;
            const boxes = measureSlideLayout(slide.current);
            if (!boxes.length || !onLayout(target, { layout: boxes })) return;
            published.current = target;
        }
        if (document.fonts?.status === 'loading') void document.fonts.ready.then(publish);
        else publish();
        return () => { active = false; };
    }, [annotations?.mode, layout, onLayout, scale, target, textScale]);

    if (!text) return null;

    return (
        <div className={`relative min-h-0 w-full flex-1 ${annotations?.mode ? 'select-none' : ''}`}>
            <div ref={viewport} dir="ltr" data-presentation-viewport data-lenis-prevent
                tabIndex={!onLayout && (frameWidth > width || frameHeight > height) ? 0 : undefined}
                className="absolute inset-0 overflow-auto overscroll-contain [overflow-anchor:none] [scrollbar-width:none]">
                <div className="relative overflow-hidden" style={{
                    width: frameWidth,
                    height: frameHeight,
                }}>
                    {/* The verse keeps its shared layout inside the larger drawing area. */}
                    <div ref={slide} data-bible-presentation-slide className="absolute left-1/2 top-1/2" style={{
                        width: SLIDE_WIDTH, height: SLIDE_HEIGHT,
                        transform: `translate(-50%, -50%) scale(${scale})`,
                        visibility: scale ? 'visible' : 'hidden',
                    }}>
                        <div ref={content} dir="rtl" className="absolute top-1/2 text-center [-webkit-text-size-adjust:none] [text-size-adjust:none]" style={{
                            left: TEXT_INSET, right: TEXT_INSET,
                            transform: `translateY(-50%) scale(${textScale})`,
                        }}>
                            {sharedWords ? <p className="sr-only">{text}</p> : text.split('\n').map((line, index) => line.trim() && (
                                <p key={index} data-presentation-verse-line className={`my-[0.1em] wrap-break-word whitespace-pre-wrap ${VERSE_TEXT}`}>
                                    {line}
                                </p>
                            ))}
                        </div>
                        {sharedWords && scale > 0 && <SharedVerseWords words={sharedWords} />}
                    </div>
                    {annotations && scale > 0 && <PresentationAnnotationLayer {...annotations} sharedWords={sharedWords}
                        viewport={viewport} slideRef={slide} onLayout={onLayout}
                        layoutKey={`${frameWidth}:${frameHeight}:${scale}:${textScale}`} />}
                </div>
            </div>
        </div>
    );
}

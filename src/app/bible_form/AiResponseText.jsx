'use client';

import React, { useState, useEffect, useRef } from 'react';
import { CircleHelp, Lightbulb, Link2 } from 'lucide-react';
import WaslaWaveLogo from '../components/WaslaWaveLogo';
import { aiStudyTextSegments } from '../utils/aiWordStudies';
import AiJourneyMap from './AiJourneyMap';
import AiPracticalFlow from './AiPracticalFlow';
import { useLanguage } from '../context/LanguageContext';

export default function AiResponseText({ text, analysisType, wordStudies, journey, practicalFlow, historicalNote }) {
  const { t, language } = useLanguage();
  const scrollRef = useRef(null);
  const [thumb, setThumb] = useState({ height: 0, top: 0 });
  const [scrollbarVisible, setScrollbarVisible] = useState(true);

  useEffect(() => {
    const scroller = scrollRef.current;
    let hideTimer;

    const updateThumb = () => {
      const { clientHeight, scrollHeight, scrollTop } = scroller;
      const height = scrollHeight > clientHeight ? Math.max(12, clientHeight * clientHeight / scrollHeight * 0.65) : 0;
      const progress = scrollHeight > clientHeight ? Math.min(1, Math.max(0, scrollTop / (scrollHeight - clientHeight))) : 0;
      setThumb({ height, top: (clientHeight - height) * progress });
    };

    const handleScroll = () => {
      updateThumb();
      setScrollbarVisible(true);
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => setScrollbarVisible(false), 800);
    };

    const observer = new ResizeObserver(updateThumb);
    observer.observe(scroller);
    scroller.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener('scroll', handleScroll);
      clearTimeout(hideTimer);
    };
  }, []);

  return (<>
    <div data-ai-response-heading className="pointer-events-none absolute start-4 top-3 flex items-center gap-1.5">
      <WaslaWaveLogo className="w-10 h-auto shrink-0" />
      {analysisType === 'explain' && <CircleHelp className="size-4 shrink-0 text-sky-400" aria-hidden="true" />}
      {analysisType === 'cross_reference' && <Link2 className="size-4 shrink-0 text-sky-400" aria-hidden="true" />}
      {analysisType === 'practical' && <Lightbulb className="size-4 shrink-0 text-sky-400" aria-hidden="true" />}
    </div>
    <div className="relative mt-3 mx-auto max-w-[65ch] font-arabic text-[13px] font-normal leading-[2] tracking-normal text-right text-slate-100 whitespace-pre-line break-words antialiased">
      <div
        ref={scrollRef}
        lang="ar"
        dir="rtl"
        data-ai-response-scroll
        data-lenis-prevent-wheel
        className={`${journey || practicalFlow || historicalNote ? 'max-h-[min(44dvh,360px)] touch-auto' : 'max-h-[10em] touch-pan-y'} overflow-y-auto overscroll-y-contain hide-scrollbar`}
      >
        <p className={analysisType === 'explain' ? 'whitespace-normal' : 'whitespace-pre-line'}>
        {aiStudyTextSegments(text, wordStudies).map((segment, index) => segment.kind === 'word'
          ? <span key={index} data-ai-study-word className="font-semibold text-sky-400">{segment.text}</span>
          : segment.kind === 'original'
            ? <bdi key={index} lang={segment.language === 'hebrew' ? 'he' : 'el'} dir={segment.language === 'hebrew' ? 'rtl' : 'ltr'}>{segment.text}</bdi>
            : <React.Fragment key={index}>{segment.text}</React.Fragment>)}
        </p>
        {historicalNote && (
          <aside className="mt-2 border-s border-slate-600/60 ps-2.5">
            <p data-ai-history-note className="whitespace-normal text-slate-200">{historicalNote}</p>
            <p className="text-[11px] leading-relaxed text-slate-400" lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'} data-ai-history-source>
              {t('aiHistorySource')}{' '}
              <a className="underline underline-offset-2" href="https://github.com/BibleAquifer/BiblicaStudyNotes/releases/tag/v2026-11-02"
                target="_blank" rel="noreferrer"><bdi>Biblica Study Notes © 2023 Biblica Inc.</bdi></a>
              {' · '}
              <a className="underline underline-offset-2" href="https://creativecommons.org/licenses/by-sa/4.0/"
                target="_blank" rel="noreferrer"><bdi>CC BY-SA 4.0</bdi></a>
            </p>
          </aside>
        )}
        {journey && <AiJourneyMap journey={journey} />}
        {practicalFlow && <AiPracticalFlow flow={practicalFlow} />}
      </div>
      {thumb.height > 0 && (
        <span
          aria-hidden="true"
          data-ai-response-scrollbar
          className="pointer-events-none absolute left-0 top-0 w-[2px] rounded-full bg-white/30 transition-opacity duration-300"
          style={{ height: thumb.height, transform: `translateY(${thumb.top}px)`, opacity: scrollbarVisible ? 1 : 0 }}
        />
      )}
    </div>
  </>);
}

'use client';

import React, { useState, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { motion, AnimatePresence, animate, useMotionValue } from 'framer-motion';
import Portal from '../Portal/Portal';
import { displayBookName, ENGLISH_TRANSLATIONS } from './translationLanguages';
import { UserContext } from '../context/User_Context';
import { useLanguage } from '../context/LanguageContext';
import { showToast } from '../components/ToastContainer';
import { X, Check, Search, Bookmark, ChevronLeft, ChevronRight, Loader2, Copy, Lightbulb, Monitor, PlusCircle, Link2, Download, CircleHelp, Plus, Trash2 } from 'lucide-react';
import WaslaWaveLogo from '../components/WaslaWaveLogo';
import PageSkeleton from '../components/PageSkeleton';
import { useRouter, usePathname } from 'next/navigation';
import { HIGHLIGHT_COLORS, BIBLE_LAST_POS_KEY } from './bibleShared';
import { useTabPageActive, useTabViewMemory } from '../components/TabPageActivity';
import BibleSettings from './BibleSettings';
import { LiveSessionButton, LiveSessionPanel } from '../components/LiveSession';
import { aiStudyTextSegments } from '../utils/aiWordStudies';
import AiJourneyMap from './AiJourneyMap';
import AiPracticalFlow from './AiPracticalFlow';

function AiResponseText({ text, analysisType, wordStudies, journey, practicalFlow }) {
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

  return (
    <div className="relative mx-auto max-w-[65ch] font-arabic text-[13px] font-normal leading-[2] tracking-normal text-right text-slate-100 whitespace-pre-line break-words antialiased">
      <div
        ref={scrollRef}
        lang="ar"
        dir="rtl"
        data-ai-response-scroll
        data-lenis-prevent-wheel
        className={`${journey || practicalFlow ? 'max-h-[min(44dvh,360px)] touch-auto' : 'max-h-[10em] touch-pan-y'} overflow-y-auto overscroll-y-contain hide-scrollbar`}
      >
        <p className={analysisType === 'explain' ? 'whitespace-normal' : 'whitespace-pre-line'}>
        {aiStudyTextSegments(text, wordStudies).map((segment, index) => segment.kind === 'word'
          ? <span key={index} data-ai-study-word className="font-semibold text-sky-400">{segment.text}</span>
          : segment.kind === 'original'
            ? <bdi key={index} lang={segment.language === 'hebrew' ? 'he' : 'el'} dir={segment.language === 'hebrew' ? 'rtl' : 'ltr'}>{segment.text}</bdi>
            : <React.Fragment key={index}>{segment.text}</React.Fragment>)}
        </p>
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
  );
}

const LEGACY_COLOR_MAP = {
  cyan: '#2fc4c9',
  lavender: '#DAB6FC',
  yellow: '#EDEDED',
  green: '#8BB388',
  red: '#FF2158',
  orange: '#F85E3B',
  blue: '#2fc4c9',
  pink: '#DAB6FC',
};

function getHighlightStyles(colorId, colorsList) {
  if (!colorId) return null;
  const color = colorsList?.find(c => c.id === colorId);
  let hex = color ? (color.hex.startsWith('#') ? color.hex : `#${color.hex}`) : null;
  if (!hex) {
    if (colorId.startsWith('#')) hex = colorId;
    else if (colorId.startsWith('custom-')) {
      const raw = colorId.replace('custom-', '');
      if (/^[0-9a-fA-F]{3,8}$/.test(raw)) hex = '#' + raw;
    } else if (LEGACY_COLOR_MAP[colorId]) {
      hex = LEGACY_COLOR_MAP[colorId];
    }
  }
  if (!hex) return null;
  return {
    backgroundColor: `${hex}1a`,
    borderRightColor: hex,
    borderRightWidth: '4px',
    borderRightStyle: 'solid'
  };
}

const VerseItem = React.memo(({
  verse,
  isSelected,
  fontSize,
  spacing,
  highlightColor,
  highlightColorsList,
  hasNote,
  onClick,
  onNoteClick
}) => {
  const highlightStyle = getHighlightStyles(highlightColor, highlightColorsList);
  return (
    <div
      data-bible-verse={verse._id}
      dir={verse.lang === 'english' || ENGLISH_TRANSLATIONS.has(verse.translation) ? 'ltr' : 'rtl'}
      data-selected={isSelected}
      data-highlighted={Boolean(highlightStyle)}
      onClick={() => onClick(verse._id)}
      style={{
        marginBottom: `${spacing}px`,
        ...highlightStyle
      }}
      className={`bible-verse group relative cursor-pointer p-4 rounded-xl transition-colors duration-200 ${!highlightStyle && isSelected
        ? 'bg-white/5 border border-white/10'
        : !highlightStyle
          ? 'hover:bg-white/5 border border-white/0 hover:border-white/10'
          : ''
        }`}
    >
      <div className="flex items-start gap-4 sm:gap-8">
        <div className="shrink-0 flex flex-col items-center gap-1 min-w-[25px] sm:min-w-[30px] mt-1">
          <span className={`text-xs sm:text-sm font-black transition-colors text-center ${isSelected ? 'text-sky-500/70' : 'text-white/30 group-hover:text-sky-500/70'}`}>
            {verse.verseNumber}
          </span>
          {hasNote && (
            <div className="w-1.5 h-1.5 rounded-full bg-[#6366f1] animate-pulse" title="Has note" />
          )}
        </div>
        <div className="flex-1 flex flex-col gap-2 min-w-0">
          <p
            className={`leading-relaxed sm:leading-normal font-arabic transition-colors break-words ${isSelected || highlightStyle ? 'text-white' : 'text-white/80 group-hover:text-white'}`}
            style={{ fontSize: `${fontSize}px` }}
          >
            {verse.text}
          </p>

          {/* Inline Note Preview */}
          {hasNote && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onNoteClick(verse, hasNote);
              }}
              className="flex items-start gap-2 mt-1 text-left w-full group/note"
            >
              <div className="w-0.5 bg-[#6366f1]/50 self-stretch rounded-full shrink-0 group-hover/note:bg-[#6366f1] transition-colors" />
              <p className="text-[11px] text-indigo-300/70 group-hover/note:text-indigo-300 transition-colors line-clamp-2 leading-relaxed" dir="rtl">
                {hasNote}
              </p>
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

VerseItem.displayName = 'VerseItem';

// ─── Compare Version Card ───
const TRANSLATION_LABELS = {
  BSB: 'Berean Standard Bible',
  WEBP: 'World English Bible',
  ASV: 'American Standard Version (1901)',
  KJV: 'King James Version',
  ONAV: 'كتاب الحياة المجاني',
  ARBWBTC: 'الترجمة العربية المبسطة',
  AVD: 'الكتاب المقدس',
  KEH: 'كتاب الحياة',
  ERV_AR: 'الكتاب المقدس: الترجمة العربية المبسطة',
  'ERV-AR': 'الكتاب المقدس: الترجمة العربية المبسطة',
};

function CompareVersionCard({
  translationCode,
  verses = [],
  bookName,
  chapter,
  verseNumbers = [],
  onDelete,
  canDelete = true,
}) {
  const [copied, setCopied] = useState(false);
  const translationLabel = TRANSLATION_LABELS[translationCode] || translationCode;

  const copyAll = () => {
    if (!verses || verses.length === 0) return;
    const text = verses.map(v => `[${v.verseNumber}] ${v.text}`).join('\n');
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  const formattedRef = `${bookName || ''} ${chapter ? `${chapter}:` : ''}${
    verseNumbers.length > 1
      ? `${Math.min(...verseNumbers)}–${Math.max(...verseNumbers)}`
      : (verseNumbers[0] || '')
  }`;

  return (
    <div className="w-full py-5 border-b border-white/[0.08] last:border-b-0">
      <div className="flex items-center justify-between gap-3 mb-3">
        <span className="text-base sm:text-lg font-bold text-white tracking-wider font-mono">
          {translationCode}
        </span>

        <div className="flex items-center gap-2">
          <span className="text-xs sm:text-sm font-medium text-white/70 font-arabic" dir="rtl">
            {translationLabel}
          </span>
          <div className="flex items-center gap-1 mr-1">
            <button
              onClick={copyAll}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white/40 hover:text-white transition-colors active:scale-95"
              title="نسخ الآيات"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-sky-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
            {canDelete && (
              <button
                onClick={onDelete}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-red-500/20 text-white/40 hover:text-red-400 transition-colors active:scale-95"
                title="حذف من المقارنة"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="border-l-2 sm:border-l-[3px] border-white/80 pl-4 py-1 space-y-2">
        {verses.length > 0 ? (
          <div className="text-white/95 text-base sm:text-lg leading-relaxed font-arabic" dir={ENGLISH_TRANSLATIONS.has(translationCode) ? 'ltr' : 'rtl'}>
            {verses.map((v, idx) => (
              <span key={v._id || v.verseNumber || idx} className="inline">
                <sup className="text-xs text-sky-300 font-bold ml-1.5 select-none opacity-85">
                  {v.verseNumber}
                </sup>
                <span>{v.text} </span>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs sm:text-sm text-white/30 italic font-arabic" dir="rtl">
            لا توجد آيات متوفرة لهذه الترجمة
          </p>
        )}

        <div className="pt-2 text-right" dir="rtl">
          <span className="text-xs sm:text-sm font-medium text-white/45 font-arabic">
            {formattedRef}
          </span>
        </div>
      </div>
    </div>
  );
}

function hsvToHex(h, s, v) {
  const sNorm = Math.max(0, Math.min(100, s)) / 100;
  const vNorm = Math.max(0, Math.min(100, v)) / 100;
  const f = (n, k = (n + h / 60) % 6) => vNorm - vNorm * sNorm * Math.max(0, Math.min(k, 4 - k, 1));
  const r = Math.round(f(5) * 255);
  const g = Math.round(f(3) * 255);
  const b = Math.round(f(1) * 255);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

function hexToHsv(hex) {
  if (!hex) return { h: 195, s: 52, v: 100 };
  let c = hex.replace('#', '');
  if (c.length === 3) c = c.split('').map(x => x + x).join('');
  if (c.length !== 6) return { h: 195, s: 52, v: 100 };
  const num = parseInt(c, 16);
  if (isNaN(num)) return { h: 195, s: 52, v: 100 };
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;
  const v = max;
  if (max !== min) {
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), v: Math.round(v * 100) };
}

function ColorCustomizer({
  initialHex,
  onSave,
  onClose,
  t
}) {
  const [hsv, setHsv] = useState(() => hexToHsv(initialHex));
  const [hexInput, setHexInput] = useState(() => initialHex.toUpperCase());
  const satValRef = useRef(null);
  const hueBarRef = useRef(null);

  const currentHex = hsvToHex(hsv.h, hsv.s, hsv.v);

  const updateSatVal = (e) => {
    const rect = satValRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const s = Math.round(x * 100);
    const v = Math.round((1 - y) * 100);
    setHsv(prev => {
      const next = { ...prev, s, v };
      const newHex = hsvToHex(next.h, next.s, next.v);
      setHexInput(newHex.toUpperCase());
      return next;
    });
  };

  const updateHue = (e) => {
    const rect = hueBarRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const h = Math.round(x * 360) % 360;
    setHsv(prev => {
      const next = { ...prev, h };
      const newHex = hsvToHex(next.h, next.s, next.v);
      setHexInput(newHex.toUpperCase());
      return next;
    });
  };

  const applyPreset = (presetHex) => {
    const newHsv = hexToHsv(presetHex);
    setHsv(newHsv);
    setHexInput(presetHex.toUpperCase());
  };

  const handleHexInputChange = (e) => {
    const val = e.target.value;
    setHexInput(val);
    if (/^#?[0-9a-fA-F]{6}$/.test(val)) {
      const formatted = val.startsWith('#') ? val : `#${val}`;
      setHsv(hexToHsv(formatted));
    }
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className={`flex flex-col sm:flex-row gap-4 backdrop-blur-2xl text-white rounded-2xl p-4 border w-full max-w-[500px] select-none transition-colors bg-app-panel/95 border-white/10 shadow-[0_15px_50px_rgba(0,0,0,0.7)]`}
      dir="rtl"
    >
      {/* 2D Saturation / Value Box & Hue Slider */}
      <div className="flex flex-col gap-3 shrink-0" dir="ltr">
        {/* Sat/Val 2D Box */}
        <div
          ref={satValRef}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            updateSatVal(e);
          }}
          onPointerMove={(e) => {
            if (e.buttons > 0) updateSatVal(e);
          }}
          className="relative w-full sm:w-[230px] h-32 sm:h-[145px] rounded-xl overflow-hidden cursor-crosshair border border-white/15 touch-none shadow-inner"
          style={{ backgroundColor: `hsl(${hsv.h}, 100%, 50%)` }}
        >
          <div className="absolute inset-0" style={{ background: 'linear-gradient(to right, #fff, transparent)' }} />
          <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, #000, transparent)' }} />

          {/* Draggable Circle Cursor Thumb */}
          <div
            className="absolute w-5 h-5 rounded-full border-2 border-white shadow-[0_0_6px_rgba(0,0,0,0.8)] -translate-x-1/2 -translate-y-1/2 pointer-events-none transition-transform duration-75"
            style={{
              left: `${hsv.s}%`,
              top: `${100 - hsv.v}%`,
              backgroundColor: currentHex,
            }}
          />
        </div>

        {/* Hue Bar Slider */}
        <div
          ref={hueBarRef}
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            updateHue(e);
          }}
          onPointerMove={(e) => {
            if (e.buttons > 0) updateHue(e);
          }}
          className="relative w-full sm:w-[230px] h-5 rounded-full cursor-pointer border border-white/15 touch-none shadow-inner"
          style={{
            background: 'linear-gradient(to right, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)',
          }}
        >
          {/* Hue Slider Thumb */}
          <div
            className="absolute top-1/2 w-5 h-5 rounded-full bg-white border-2 border-slate-900 shadow-md -translate-x-1/2 -translate-y-1/2 pointer-events-none transition-transform duration-75"
            style={{ left: `${(hsv.h / 360) * 100}%` }}
          />
        </div>
      </div>

      {/* Right Column: Preview, Hex info, Presets & Actions */}
      <div className="flex flex-col flex-1 gap-3 justify-between">
        {/* Color preview swatch + Hex Input */}
        <div className="flex items-center gap-2.5">
          <div
            className="w-11 h-11 rounded-xl shadow-inner border border-white/20 shrink-0 transition-colors"
            style={{ backgroundColor: currentHex }}
          />
          <div className="flex-1 flex flex-col gap-1 bg-black/30 rounded-xl px-2.5 py-1.5 border border-white/5 shadow-inner">
            <div className="flex justify-between items-center text-[10px] text-white/50 font-bold">
              <span>HEX</span>
              <span className="font-mono text-white/80">
                RGB({parseInt(currentHex.slice(1, 3) || '0', 16)}, {parseInt(currentHex.slice(3, 5) || '0', 16)}, {parseInt(currentHex.slice(5, 7) || '0', 16)})
              </span>
            </div>
            <input
              type="text"
              value={hexInput}
              onChange={handleHexInputChange}
              maxLength={7}
              className="w-full bg-transparent font-mono text-xs text-white font-bold tracking-wider outline-none uppercase"
            />
          </div>
        </div>

        {/* Quick Presets */}
        <div className="flex flex-wrap gap-1.5 py-0.5">
          {['#f43f5e', '#ec4899', '#a855f7', '#6366f1', '#3b82f6', '#0ea5e9', '#10b981', '#f59e0b'].map(hex => (
            <button
              key={hex}
              onClick={(e) => { e.preventDefault(); applyPreset(hex); }}
              className={`w-5 h-5 rounded-full border transition-transform hover:scale-125 shrink-0 shadow-sm ${currentHex.toLowerCase() === hex.toLowerCase() ? 'border-white scale-110 shadow-md' : 'border-white/20'
                }`}
              style={{ backgroundColor: hex }}
              title={hex}
            />
          ))}
        </div>

        {/* Buttons */}
        <div className="flex gap-2 pt-1">
          <button
            onClick={onClose}
            className="flex-1 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 text-xs font-bold transition-all active:scale-95"
          >
            {t("close")}
          </button>
          <button
            onClick={() => onSave(currentHex)}
            className="flex-[1.4] py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-black transition-all active:scale-95 shadow-[0_0_15px_rgba(56,189,248,0.3)]"
          >
            {t('setthecolor')}
          </button>
        </div>
      </div>
    </div>
  );
}

function BibleReaderWrapper({ isPage, onClose, children }) {
  if (isPage) {
    return (
      <div data-feature="bible-reader" className="app-page w-full flex items-center justify-center p-0 sm:px-6 sm:pt-6 h-[calc(100dvh-5rem)] overflow-hidden">
        {children}
      </div>
    );
  }
  return (
    <Portal>
      <div data-feature="bible-reader" className="fixed inset-0 z-[100] flex items-center justify-center p-0 sm:p-6 overflow-hidden app-page-transition">
        <div data-feature="bible-reader"
          className={`app-overlay absolute inset-0 backdrop-blur-xl transition-colors duration-200 bg-[#050505]/80`}
          onClick={onClose}
        />
        {children}
      </div>
    </Portal>
  );
}

function attachVerseIndicator(thumb) {
  if (!thumb) return;
  const reader = thumb.previousElementSibling;
  let timer;
  const update = () => {
    const height = reader.clientHeight;
    const range = reader.scrollHeight - height;
    if (range <= 0) { thumb.style.opacity = '0'; return; }
    const size = Math.min(height, Math.max(20, height * height / reader.scrollHeight));
    thumb.style.height = size + 'px';
    const progress = Math.max(0, Math.min(1, reader.scrollTop / range));
    thumb.style.transform = 'translateY(' + progress * (height - size) + 'px)';
    thumb.style.opacity = '1';
    clearTimeout(timer);
    timer = setTimeout(() => { thumb.style.opacity = '0'; }, 500);
  };
  reader.addEventListener('scroll', update, { passive: true });
  return () => {
    clearTimeout(timer);
    reader.removeEventListener('scroll', update);
  };
}

export function BibleForm({ controller, presenter, isPage = false }) {
  const router = useRouter();
  const pageActive = useTabPageActive();
  const view = useTabViewMemory();
  const pathname = usePathname();
  const isStandalonePage = isPage || pathname?.startsWith('/bible_form');
  const [addVersionMenuOpen, setAddVersionMenuOpen] = useState(false);
  const settingsRef = useRef(null);
  const matthewButton = useRef(null);
  const bookGesture = useRef(null);
  const suppressBookClick = useRef(false);
  const bookScrollFrame = useRef(0);
  const cancelBookGlide = () => cancelAnimationFrame(bookScrollFrame.current);
  useEffect(() => () => cancelAnimationFrame(bookScrollFrame.current), []);
  const startBookSwipe = event => {
    cancelBookGlide();
    suppressBookClick.current = false;
    if (event.pointerType === 'mouse') return;
    const pane = event.currentTarget;
    const row = matthewButton.current;
    const boundary = row ? pane.scrollTop + row.getBoundingClientRect().top
      - pane.getBoundingClientRect().top - 8 : Infinity;
    bookGesture.current = {
      id: event.pointerId, y: event.clientY, top: pane.scrollTop, lastY: event.clientY,
      began: event.timeStamp, time: event.timeStamp, speed: 0, limit: pane.scrollTop < boundary - 2 ? boundary : Infinity,
    };
  };
  const moveBookSwipe = event => {
    const g = bookGesture.current;
    if (!g || g.id !== event.pointerId) return;
    const distance = g.y - event.clientY;
    if (!suppressBookClick.current && Math.abs(distance) < 5) return;
    const pane = event.currentTarget;
    suppressBookClick.current = true;
    pane.setPointerCapture(event.pointerId);
    g.speed = (g.lastY - event.clientY) / Math.max(1, event.timeStamp - g.time);
    g.time = event.timeStamp;
    g.lastY = event.clientY;
    pane.scrollTop = Math.min(g.limit, g.top + distance);
  };
  const finishBookSwipe = event => {
    const g = bookGesture.current;
    if (!g || g.id !== event.pointerId) return;
    bookGesture.current = null;
    if (!suppressBookClick.current) return;
    const pane = event.currentTarget;
    const start = pane.scrollTop;
    const speed = event.timeStamp - g.time > 100 ? 0 : g.speed;
    const projected = start + speed * 440;
    const averageSpeed = (g.y - event.clientY) / Math.max(1, event.timeStamp - g.began);
    const strongFlick = averageSpeed >= 0.8 && g.y - event.clientY >= pane.clientHeight / 2;
    const approaching = speed > 0 && (strongFlick || projected >= g.limit - pane.clientHeight / 2) && Number.isFinite(g.limit);
    const target = Math.max(0, Math.min(approaching ? g.limit : projected, g.limit, pane.scrollHeight - pane.clientHeight));
    glideBooksTo(pane, start, target);
  };
  const glideBooksTo = (pane, start, target) => {
    cancelBookGlide();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      pane.scrollTop = target;
      return;
    }
    const began = performance.now();
    const duration = Math.min(800, Math.max(220, Math.abs(target - start) * 1.4));
    const glide = now => {
      const progress = Math.min(1, (now - began) / duration);
      pane.scrollTop = target + (start - target) * (1 - progress) ** 3;
      if (progress < 1) bookScrollFrame.current = requestAnimationFrame(glide);
    };
    bookScrollFrame.current = requestAnimationFrame(glide);
  };
  const wheelStopUntil = useRef(0);
  const handleBookWheel = event => {
    const pane = event.currentTarget;
    const row = matthewButton.current;
    const now = performance.now();
    if (event.deltaY > 0 && now < wheelStopUntil.current) {
      wheelStopUntil.current = now + 180;
      return;
    }
    wheelStopUntil.current = 0;
    cancelBookGlide();
    const start = pane.scrollTop;
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? pane.clientHeight : 1);
    const distance = row && row.getBoundingClientRect().top - pane.getBoundingClientRect().top - 8;
    if (delta > 0 && distance > 2 && delta >= distance - 16) {
      wheelStopUntil.current = now + 180;
      glideBooksTo(pane, start, start + distance);
    } else {
      pane.scrollTop += delta;
    }
  };
  const bookWheelHandler = useRef(null);
  useLayoutEffect(() => { bookWheelHandler.current = handleBookWheel; });
  const attachBookPane = React.useCallback(node => {
    if (!node) return;
    const wheel = event => {
      if (event.ctrlKey || !event.deltaY) return;
      if ((event.deltaY < 0 && node.scrollTop <= 0) ||
          (event.deltaY > 0 && node.scrollTop + node.clientHeight >= node.scrollHeight - 1)) return;
      event.preventDefault();
      bookWheelHandler.current?.(event);
    };
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  }, []);
  const readerSurfaceRef = useRef(null);

  const compareY = useMotionValue(0);
  const compareScrollRef = useRef(null);
  const compareTouchStartY = useRef(0);
  const comparePullDistance = useRef(0);
  const compareStartedAtTop = useRef(false);

  const handleCompareTouchStart = (e) => {
    compareTouchStartY.current = e.touches[0].clientY;
    comparePullDistance.current = 0;
    compareStartedAtTop.current = (compareScrollRef.current?.scrollTop ?? 0) <= 0;
    compareY.stop();
  };

  const handleCompareTouchMove = (e) => {
    const currentY = e.touches[0].clientY;
    if ((compareScrollRef.current?.scrollTop ?? 0) > 0) {
      compareStartedAtTop.current = false;
    } else if (!compareStartedAtTop.current) {
      compareStartedAtTop.current = true;
      compareTouchStartY.current = currentY;
    }
    comparePullDistance.current = compareStartedAtTop.current
      ? Math.max(0, currentY - compareTouchStartY.current)
      : 0;
    compareY.set(comparePullDistance.current);
  };

  const handleCompareTouchEnd = (e) => {
    if (e.type !== 'touchcancel' && comparePullDistance.current > 80) {
      setCompareModal(false);
    } else {
      animate(compareY, 0, { duration: 0.22, ease: [0.32, 0.72, 0, 1] });
    }
    comparePullDistance.current = 0;
    compareStartedAtTop.current = false;
  };

  const { isLogin, user_id } = useContext(UserContext);
  const { t, language } = useLanguage();
  const {
    isOpen,
    bibleSearchQuery, setBibleSearchQuery, bibleSearchResults, setBibleSearchResults, bibleSearchUnavailable, retryBibleSearch, isSearchingBible,
    showBibleSearchBar, setShowBibleSearchBar,
    bibleModalBooks, setBibleModalBooks, bibleModalBook, setBibleModalBook,
    bibleModalChapters, setBibleModalChapters, bibleModalChapter, setBibleModalChapter,
    bibleModalVerses, bibleSelectedVerseIds, setBibleSelectedVerseIds,
    aiAnalysis, clearAiAnalysis, showAiOptions, setShowAiOptions, bibleVerseFontSize,
    bibleModalBrowseLoading, biblePickerOpen, setBiblePickerOpen,
    bibleBookPickerRef, bibleChapterPickerRef, bibleVerseSpacing,
    bibleViewMode, bibleHighlights, imageCardConfig, setImageCardConfig,
    bibleVerseGap,
    prayModeActive, setPrayModeActive, highlightColorsList, setHighlightColorsList,
    showColorCustomizer, setShowColorCustomizer, customColorHex, setCustomColorHex,
    colorInputRef, handleTriggerColorPicker, handleColorPickerChange, handleApplyHighlight,
    handleVerseClick, handleVerseNoteClick, bibleTranslation,
    availableTranslations, downloadedTranslations, isDownloadingTranslation, isCheckingOffline,
    toggleDownloadTranslation, compareModal, setCompareModal, compareData, isLoadingCompare, compareVerseNums,
    compareSelectedTranslations, setCompareSelectedTranslations, compareMobileTab,
    setCompareMobileTab, compareDesktopPage, setCompareDesktopPage, allColumns,
    totalPages, dpSafe, desktopColumns, mtSafe, mobileActiveCode, fetchCompareData,
    openCompare, verseNotes, noteModalConfig, setNoteModalConfig, noteText, setNoteText,
    isSubmittingNote, handleSaveNote, closeBibleModal,
    getSelectedVersesRef, handleCopySelectedVerses, handleOpenImageCard, handleAiAnalysis,
    openBiblePresentation, presentBibleFromSearchHit,
    goToChapterFromSearch, goToNextChapter, goToPrevChapter, hasNextChapter, hasPrevChapter,
    bibleScrollContainerRef
  } = controller;

  const [savedChapter, setSavedChapter] = useState(null);
  const savedChapterKey = 'taspe7_bible_saved_chapter';

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(savedChapterKey));
      if (typeof saved?.bookName === 'string' && Number.isInteger(saved.chapter) && saved.chapter > 0) {
        setSavedChapter(saved);
      }
    } catch {
      // The reader can still save a new bookmark if the old entry is invalid.
    }
  }, [savedChapterKey]);

  const savedBook = savedChapter && (bibleModalBook?.bookName === savedChapter.bookName
    ? bibleModalBook
    : bibleModalBooks.find(book => book.bookName === savedChapter.bookName));
  const currentBookName = displayBookName(bibleModalBook, bibleTranslation);
  const bookmarkLabel = savedChapter
    ? `${t('returnToSavedChapter')} ${displayBookName(savedBook || savedChapter, bibleTranslation)} ${savedChapter.chapter}`
    : t('saveReadingPlace');
  const toggleSavedChapter = () => {
    if (savedChapter) {
      if (!savedBook) return;
      navigateChapter(() => {
        setBibleModalBook(savedBook);
        setBibleModalChapter(savedChapter.chapter);
        setBiblePickerOpen(null);
        setBibleSelectedVerseIds(new Set());
        localStorage.setItem(BIBLE_LAST_POS_KEY, JSON.stringify(savedChapter));
        localStorage.removeItem(savedChapterKey);
        setSavedChapter(null);
      });
      return;
    }
    if (!bibleModalBook?.bookName || bibleModalChapter == null) return;
    const current = { bookName: bibleModalBook.bookName, chapter: Number(bibleModalChapter) };
    localStorage.setItem(savedChapterKey, JSON.stringify(current));
    setSavedChapter(current);
  };

  const chapterKey = JSON.stringify([bibleModalBook?.bookName, bibleModalChapter, bibleTranslation]);
  useLayoutEffect(() => {
    const element = bibleScrollContainerRef.current;
    if (element && isOpen) element.scrollTo({ top: view?.get('chapter')?.key === chapterKey ? view.get('chapter').offset : 0, behavior: 'instant' });
  }, [view, chapterKey, isOpen, bibleScrollContainerRef]);
  const pendingSearchVerse = useRef(null);
  useLayoutEffect(() => {
    const hit = pendingSearchVerse.current;
    if (!hit) return;
    if (!isOpen || bibleSearchQuery || bibleModalBook?.bookName !== hit.bookName ||
        Number(bibleModalChapter) !== Number(hit.chapter)) {
      pendingSearchVerse.current = null;
      return;
    }
    const verse = bibleModalVerses.find(v => Number(v.verseNumber) === Number(hit.verseNumber));
    if (!verse || isSearchingBible) return;
    const element = bibleScrollContainerRef.current?.querySelector(`[data-bible-verse="${CSS.escape(String(verse._id))}"]`);
    if (!element) return;
    pendingSearchVerse.current = null;
    element.scrollIntoView({ block: 'center', behavior: 'instant' });
    const backgroundColor = getComputedStyle(element).backgroundColor;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.animate([
      { backgroundColor: 'rgba(14, 165, 233, 0.32)' },
      { backgroundColor },
    ], { duration: 600, iterations: reduced ? 1 : 2, easing: 'ease-out' });
  }, [isOpen, bibleSearchQuery, bibleModalBook, bibleModalChapter, bibleModalVerses, isSearchingBible, bibleScrollContainerRef]);

  const actionCardRef = useRef(null);
  useEffect(() => {
    if (!isOpen || !pageActive) return;
    return () => window.dispatchEvent(new CustomEvent('hideBottomNavUntilScrollUp', { detail: { hidden: false } }));
  }, [isOpen, pageActive]);

  const navigateChapter = navigate => {
    window.dispatchEvent(new CustomEvent('hideBottomNavUntilScrollUp', { detail: { scroller: bibleScrollContainerRef.current } }));
    navigate();
  };
  const actionTouchStartX = useRef(0);
  const actionTouchStartY = useRef(0);
  const actionLastY = useRef(0);
  const actionLastTime = useRef(0);
  const actionVelocity = useRef(0);
  const actionPullDistance = useRef(0);
  const actionDragEnabled = useRef(false);
  const actionResponseScroller = useRef(null);

  const isClosingActionPanel = useRef(false);
  const hasAiResponse = Boolean(aiAnalysis.loading || aiAnalysis.text || aiAnalysis.error);
  const showHighlightPalette = !showAiOptions && !hasAiResponse && !noteModalConfig?.inline;
  const selectionPanelOpen = isOpen && bibleSelectedVerseIds.size > 0;

  useEffect(() => {
    const panel = actionCardRef.current;
    if (!selectionPanelOpen || !panel) return;
    let previousY = 0;
    const rememberTouch = event => { previousY = event.touches[0]?.clientY ?? 0; };
    // React's delegated touchmove is passive. Cancel at the panel itself so
    // its gestures cannot pan the document, while real response/palette
    // scrollers retain native scrolling in the direction they can consume.
    const containTouch = event => {
      if (event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = touch.clientX - actionTouchStartX.current;
      const dy = touch.clientY - actionTouchStartY.current;
      const stepY = touch.clientY - previousY;
      previousY = touch.clientY;
      const response = event.target.closest('[data-ai-response-scroll]');
      if (response && Math.abs(dy) >= Math.abs(dx) && (
        (stepY < 0 && response.scrollTop + response.clientHeight < response.scrollHeight - 1)
        || (stepY > 0 && response.scrollTop > 0)
      )) return;
      const palette = event.target.closest('[data-bible-highlight-palette]');
      if (palette && Math.abs(dx) > Math.abs(dy) && palette.scrollWidth > palette.clientWidth) return;
      const journey = event.target.closest('[data-ai-journey-scroll]');
      if (journey && Math.abs(dx) > Math.abs(dy) && journey.scrollWidth > journey.clientWidth) return;
      if (event.cancelable) event.preventDefault();
    };
    panel.addEventListener('touchstart', rememberTouch, { passive: true });
    panel.addEventListener('touchmove', containTouch, { passive: false });
    return () => {
      panel.removeEventListener('touchstart', rememberTouch);
      panel.removeEventListener('touchmove', containTouch);
    };
  }, [selectionPanelOpen]);

  const closeSelectionPanel = () => {
    if (isClosingActionPanel.current) return;
    if (actionCardRef.current) {
      isClosingActionPanel.current = true;
      actionCardRef.current.style.animation = 'none';
      actionCardRef.current.style.transition = 'transform 0.18s cubic-bezier(0.2, 0.9, 0.3, 1)';
      actionCardRef.current.style.transform = 'translate3d(0, 100%, 0)';
      setTimeout(() => {
        setBibleSelectedVerseIds(new Set());
        setShowAiOptions(false);
        clearAiAnalysis();
        setShowColorCustomizer(false);
        isClosingActionPanel.current = false;
      }, 180);
    } else {
      setBibleSelectedVerseIds(new Set());
      setShowAiOptions(false);
      clearAiAnalysis();
      setShowColorCustomizer(false);
    }
  };

  const handleActionTouchStart = (e) => {
    actionTouchStartX.current = e.touches[0].clientX;
    actionTouchStartY.current = e.touches[0].clientY;
    const response = e.target.closest('[data-ai-response]');
    const scroller = response?.querySelector('[data-ai-response-scroll]') || null;
    actionResponseScroller.current = scroller;
    // A response gesture may dismiss only if it starts at the top.
    actionDragEnabled.current = !e.target.closest("[data-verse-note-editor]") && !showColorCustomizer && (!scroller || scroller.scrollTop <= 0);
    actionVelocity.current = 0;
    actionPullDistance.current = 0;
    if (!actionDragEnabled.current) return;
    const y = e.touches[0].clientY;
    actionTouchStartY.current = y;
    actionLastY.current = y;
    actionLastTime.current = Date.now();
    actionVelocity.current = 0;
    actionPullDistance.current = 0;
    if (actionCardRef.current) {
      actionCardRef.current.style.animation = 'none';
      actionCardRef.current.style.transition = 'none';
    }
  };

  const handleActionTouchMove = (e) => {
    if (showColorCustomizer || !actionDragEnabled.current) return;
    if (e.touches.length !== 1) { actionDragEnabled.current = false; return; }
    const currentY = e.touches[0].clientY;
    const deltaY = currentY - actionTouchStartY.current;
    const deltaX = Math.abs(e.touches[0].clientX - actionTouchStartX.current);
    if (deltaX > 8 && deltaX > Math.abs(deltaY) * 1.2) {
      actionDragEnabled.current = false;
      return;
    }
    const scroller = actionResponseScroller.current;
    if (scroller && (scroller.scrollTop > 0 || deltaY < -5)) {
      // Once the user scrolls, reaching the top cannot turn this gesture into a drag.
      actionDragEnabled.current = false;
      actionPullDistance.current = 0;
      actionVelocity.current = 0;
      if (actionCardRef.current) {
        actionCardRef.current.style.transform = 'translate3d(0, 0, 0)';
      }
      return;
    }
    const now = Date.now();
    const dt = now - actionLastTime.current || 1;
    actionVelocity.current = (currentY - actionLastY.current) / dt;
    actionLastY.current = currentY;
    actionLastTime.current = now;

    if (deltaY > 0) {
      actionPullDistance.current = deltaY;
      if (actionCardRef.current) {
        actionCardRef.current.style.transform = `translate3d(0, ${deltaY}px, 0)`;
      }
    } else {
      actionPullDistance.current = 0;
      if (actionCardRef.current) {
        actionCardRef.current.style.transform = 'translate3d(0, 0, 0)';
      }
    }
  };

  const handleActionTouchEnd = (e) => {
    if (showColorCustomizer) return;
    const pullDist = actionPullDistance.current;
    const vel = actionVelocity.current;

    // Require a deliberate pull on the response; a short flick must not dismiss it.
    const shouldDismiss = actionDragEnabled.current && e.type !== 'touchcancel' && (
      actionResponseScroller.current
        ? pullDist > 80
        : pullDist > 25 || vel > 0.18 || (pullDist > 12 && vel > 0.1)
    );
    actionDragEnabled.current = false;
    actionResponseScroller.current = null;

    if (shouldDismiss) {
      closeSelectionPanel();
    } else if (actionCardRef.current) {
      actionCardRef.current.style.transition = 'transform 0.18s cubic-bezier(0.2, 0.9, 0.3, 1)';
      actionCardRef.current.style.transform = 'translate3d(0, 0, 0)';
    }
    actionPullDistance.current = 0;
    actionVelocity.current = 0;
  };

  const onVerseClick = (verseId) => {
    if (settingsRef.current?.dismissForVerseTap()) return;
    if (bibleSelectedVerseIds.has(verseId) && bibleSelectedVerseIds.size === 1) {
      closeSelectionPanel();
    } else {
      handleVerseClick(verseId);
    }
  };

  return (
    <>
      {/* This is the Bible search and reader */}
      {isOpen && (
        <BibleReaderWrapper isPage={isStandalonePage} onClose={closeBibleModal}>
          <div
            ref={readerSurfaceRef}
            className={`app-reading-surface relative w-full h-full ${isStandalonePage ? '' : 'sm:h-[85vh]'} max-w-4xl border sm:rounded-[2.5rem] flex flex-col overflow-hidden transition-colors duration-200`}
          >
            {/* --- MAIN SCROLL AREA - FIXED HEIGHT --- */}
            {/* Added 'overscroll-contain' to stop the website from scrolling when this reaches the end */}
            <div
              data-verse-scroll={isStandalonePage || undefined}
              ref={bibleScrollContainerRef}
              className="flex-1 overflow-y-auto min-h-0 overscroll-contain custom-scrollbar-thin"
              dir="rtl"
              data-lenis-prevent-wheel
              onScroll={(e) => {
                if (!pageActive) return;
                if (view && isPage) {
                  view.set('chapter', { key: chapterKey, offset: e.currentTarget.scrollTop });
                }
                window.dispatchEvent(new CustomEvent('internalScroll', { detail: { scrollY: e.currentTarget.scrollTop } }));
              }}
            >


              <div className="p-4 sm:p-12 max-w-3xl mx-auto space-y-6 pb-20 sm:pb-6">
                {/* Smart Navigation Hub */}
                <div className="space-y-3 pb-2" dir="rtl">
                  <div className="flex items-center justify-between gap-2 sm:gap-3 w-full">
                    {/* Search Toggle & Input */}
                    <div className="flex items-center gap-2 sm:gap-3 relative z-20 h-10 flex-1 min-w-0">
                      {/* Search Toggle (Icon Only) */}
                      <button
                        onClick={() => {
                          setShowBibleSearchBar(!showBibleSearchBar);
                          if (!showBibleSearchBar) setBiblePickerOpen(null);
                          if (showBibleSearchBar) {
                            setBibleSearchQuery('');
                          }
                        }}
                        className={`w-10 h-10 shrink-0 flex items-center justify-center rounded-full transition-all duration-300 border backdrop-blur-xl relative overflow-hidden group shadow-lg z-30
                           ${showBibleSearchBar
                            ? 'bg-red-500/10 border-red-500/20 text-red-400 rotate-90 scale-90'
                            : 'bg-white/5 border-white/20 text-sky-200 hover:bg-white/10 hover:text-white hover:border-sky-400/30 hover:shadow-[0_0_15px_rgba(56,189,248,0.3)]'
                          }`}
                        title={showBibleSearchBar ? (language === 'ar' ? "إغلاق البحث" : "Close Search") : (language === 'ar' ? "البحث في الكتاب المقدس" : "Search Bible")}
                      >
                        {showBibleSearchBar ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
                      </button>

                      {/* Search Input Bar */}
                      {showBibleSearchBar && (
                        <div className="relative h-10 flex-1 min-w-0 max-w-[260px] flex items-center search-fade-in">
                          <div className="absolute inset-0 bg-white/5 border border-white/10 rounded-full backdrop-blur-md shadow-inner" />

                          <input
                            autoFocus
                            type="text"
                            maxLength={512}
                            value={bibleSearchQuery}
                            onChange={(e) => setBibleSearchQuery(e.target.value)}
                            placeholder="ابحث بعمق..."
                            className="w-full h-full pl-4 pr-8 py-2 bg-transparent text-sm text-white placeholder-gray-400/70 
                                 outline-none relative z-10 font-light tracking-wide"
                          />
                          {bibleSearchQuery && (
                            <button
                              onClick={() => setBibleSearchQuery('')}
                              className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 rounded-full hover:bg-white/20 text-gray-400 hover:text-white transition-all z-20"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Compact Selectors */}
                    {!showBibleSearchBar && (
                    <div className="flex gap-2 shrink-0">
                      <button
                        onClick={() => setBiblePickerOpen(o => o === 'book' ? null : 'book')}
                        className={`flex-1 sm:flex-none px-4 py-2.5 rounded-2xl bg-white/[0.03] border border-white/5 text-white text-xs font-bold transition-all flex items-center gap-2 ${biblePickerOpen === 'book' ? 'bg-sky-500/20 border-sky-500/50' : ''}`}
                      >
                        <span className="opacity-50 tracking-tighter">{t("book")}:</span>
                        <span className="truncate max-w-[80px]">{currentBookName || '...'}</span>
                      </button>

                      <button
                        onClick={() => setBiblePickerOpen(o => o === 'chapter' ? null : 'chapter')}
                        disabled={!bibleModalBook}
                        className={`px-4 py-2.5 rounded-2xl bg-white/[0.03] border border-white/5 text-white text-xs font-bold transition-all flex items-center gap-2 ${biblePickerOpen === 'chapter' ? 'bg-sky-500/20 border-sky-500/50' : ''}`}
                      >
                        <span className="opacity-50">{t("chapter")}:</span>
                        <span>{bibleModalChapter || '0'}</span>
                      </button>
                    </div>
                    )}
                  </div>

                  {/* Smart Floating Pickers Area - Facebook-style CSS Accordion & Sliding Navigation */}
                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out overflow-hidden ${biblePickerOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                      }`}
                  >
                    <div
                      className={`min-h-0 rounded-3xl overflow-hidden shadow-2xl relative border transition-colors bg-white/[0.02] border-white/5`}
                    >
                      <div
                        className="flex transition-transform duration-300 ease-out w-[200%]"
                        style={{
                          transform: biblePickerOpen === 'chapter' ? 'translateX(50%)' : 'translateX(0%)',
                        }}
                      >
                        {/* Books Pane */}
                        <div
                          className="w-1/2 p-4 max-h-[30vh] overflow-y-auto custom-scrollbar"
                          style={{ touchAction: 'pinch-zoom' }}
                          onPointerDown={startBookSwipe}
                          onPointerMove={moveBookSwipe}
                          onPointerUp={finishBookSwipe}
                          onPointerCancel={() => { bookGesture.current = null; }}
                          onClickCapture={event => {
                            if (suppressBookClick.current && event.detail) event.stopPropagation();
                          }}
                          ref={attachBookPane}
                          onKeyDown={cancelBookGlide}
                          data-lenis-prevent-wheel
                        >
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            {bibleModalBooks.map((book) => (
                              <button
                                key={book.bookNumber}
                                ref={book.bookNumber === 40 ? matthewButton : undefined}
                                className={`px-3 py-2 rounded-xl text-right text-[11px] font-medium transition-colors ${bibleModalBook?.bookName === book.bookName ? 'bg-slate-700/80 text-slate-100 border border-slate-500/30 shadow-lg shadow-black/30' : 'bg-white/5 text-white/50 border border-white/10 hover:bg-white/10 hover:text-white'}`}
                                onClick={() => { setBibleModalBook(book); setBibleModalChapter(null); setBiblePickerOpen('chapter'); if (typeof window !== 'undefined') localStorage.setItem(BIBLE_LAST_POS_KEY, JSON.stringify({ bookName: book.bookName, chapter: null })); }}
                              >
                                {displayBookName(book, bibleTranslation)}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Chapters Pane */}
                        <div
                          className="w-1/2 p-4 max-h-[30vh] overflow-y-auto custom-scrollbar"
                          data-lenis-prevent-wheel
                        >
                          <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                            {bibleModalChapters.map((ch) => (
                              <button
                                key={ch}
                                className={`h-10 rounded-xl flex items-center justify-center text-xs font-black transition-colors ${bibleModalChapter === ch ? 'bg-sky-500 text-white shadow-lg shadow-sky-500/20' : 'bg-white/5 text-white/40 hover:text-white'}`}
                                onClick={() => { setBibleModalChapter(ch); setBiblePickerOpen(null); if (typeof window !== 'undefined' && bibleModalBook) localStorage.setItem(BIBLE_LAST_POS_KEY, JSON.stringify({ bookName: bibleModalBook.bookName, chapter: ch })); }}
                              >
                                {ch}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {isSearchingBible ? (
                  <PageSkeleton variant="bible" compact />
                ) : bibleSearchQuery.trim() ? (
                  <div className="space-y-6 pb-20">
                    {bibleSearchResults.length > 0 ? (
                      <>
                        <div className="flex items-center gap-3 border-b border-white/5 pb-4 mb-6">
                          <div className="w-1 h-6 bg-sky-500 rounded-full" />
                          <h2 className="text-xl font-bold text-white">نتائج البحث ({bibleSearchResults.length})</h2>
                        </div>
                        <div className="grid gap-4">
                          {bibleSearchResults.map((hit, idx) => (
                            <button
                              key={idx}
                              onClick={() => {
                                pendingSearchVerse.current = hit;
                                goToChapterFromSearch(hit);
                              }}
                              className="group p-4 rounded-2xl bg-white/[0.03] border border-white/0 hover:border-sky-500/30 hover:bg-sky-500/5 transition-all cursor-pointer"
                            >
                              <div className="flex justify-between items-start gap-4 mb-2">
                                <span className="text-sky-400 font-bold text-sm">
                                  {displayBookName(hit, bibleTranslation)} {hit.chapter}:{hit.verseNumber}
                                </span>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    presentBibleFromSearchHit(hit);
                                  }}
                                  className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white border border-white/5 transition-colors active:scale-90"
                                  title="Data Show"
                                >
                                  <Monitor className="w-4 h-4" />
                                </button>
                              </div>
                              <p
                                className="text-white/80 group-hover:text-white text-base leading-relaxed font-arabic transition-all [&_b]:text-sky-400 [&_b]:font-black"
                                dangerouslySetInnerHTML={{ __html: hit.text }}
                              />
                            </button>
                          ))}
                        </div>
                      </>
                    ) : bibleSearchUnavailable ? (
                      <div className="py-12 text-center text-sm text-white/60">
                        <p role="status">
                        {bibleSearchUnavailable === 'busy'
                          ? (language === 'ar' ? 'خدمة البحث مشغولة مؤقتًا. حاول مجددًا بعد قليل.' : language === 'de' ? 'Die Suche ist vorübergehend ausgelastet. Versuche es gleich erneut.' : 'Search is temporarily busy. Please try again shortly.')
                          : language === 'ar'
                          ? 'البحث غير متاح الآن. اتصل بالإنترنت أو حمّل هذه الترجمة للبحث بدون اتصال.'
                          : language === 'de'
                            ? 'Die Suche ist gerade nicht verfügbar. Stelle eine Internetverbindung her oder lade diese Übersetzung für die Offline-Suche herunter.'
                            : 'Search is unavailable right now. Connect to the internet or download this translation to search offline.'}
                        </p>
                        {bibleSearchUnavailable === 'busy' && (
                          <button type="button" onClick={retryBibleSearch} className="mt-3 rounded-lg border border-white/10 px-4 py-2 text-sky-400">
                            {language === 'ar' ? 'حاول مجددًا' : language === 'de' ? 'Erneut versuchen' : 'Try again'}
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="py-20 text-center opacity-30">
                        <Search className="w-12 h-12 mx-auto mb-4" />
                        <p className="text-sm font-bold uppercase tracking-widest">
                          {language === 'ar' ? 'لم يتم العثور على نتائج' : 'No results found'}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (bibleModalVerses.length > 0 || bibleModalBook) ? (
                  <div className="space-y-10">
                    <div className="flex items-end justify-between border-b border-white/5 pb-6">
                      <div>
                        <h1 className="text-3xl sm:text-5xl font-black text-white leading-none">
                          {currentBookName}
                        </h1>
                        <div className="mt-2 flex items-center gap-2">
                          <span className="h-[2px] w-8 bg-sky-500" />
                          <span className="text-xs font-bold text-sky-400 uppercase tracking-tighter">{t("chapter")} {bibleModalChapter}</span>
                          <button
                            type="button"
                            onClick={toggleSavedChapter}
                            aria-label={bookmarkLabel}
                            title={bookmarkLabel}
                            disabled={savedChapter ? !savedBook : bibleModalChapter == null}
                            className="inline-flex size-4 shrink-0 items-center justify-center text-white transition-colors hover:text-sky-300 focus-visible:outline focus-visible:outline-sky-400 disabled:opacity-40"
                          >
                            <Bookmark className={`size-full ${savedChapter ? 'text-sky-400' : ''}`} fill={savedChapter ? 'currentColor' : 'none'} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <BibleSettings ref={settingsRef} controller={controller} containerRef={readerSurfaceRef} onDeselectAll={closeSelectionPanel} userId={user_id}>
                          {presenter && <div className="flex items-center"><LiveSessionButton presenter={presenter} /></div>}
                          {presenter && <LiveSessionPanel presenter={presenter} compact />}
                        </BibleSettings>
                        <button
                          onClick={() => openBiblePresentation({ bookName: bibleModalBook.bookName, chapter: bibleModalChapter, verses: bibleModalVerses, startIndex: 0 })}
                          className="p-3 bg-white/5 hover:bg-sky-500 text-white rounded-2xl transition-all active:scale-90 group"
                          title="Data Show"
                        >
                          <Monitor className="w-5 h-5 group-hover:scale-110 transition-transform" />
                        </button>
                      </div>
                    </div>

                    {/* The Reading Experience - Optimized for performance */}
                    <div data-preview-content={bibleModalVerses.length || (!isCheckingOffline && !bibleModalBrowseLoading) ? 'bible' : undefined} className="space-y-6 pb-20">
                      {/* Verses Display */}
                      {isCheckingOffline && bibleModalVerses.length === 0 ? (
                        <PageSkeleton variant="bible" compact />
                      ) : !downloadedTranslations.has(bibleTranslation) && bibleModalVerses.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
                          <div className="w-14 h-14 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center mb-4 shadow-[0_0_20px_rgba(14,165,233,0.15)]">
                            {isDownloadingTranslation === bibleTranslation ? (
                              <Loader2 className="w-7 h-7 text-sky-400 animate-spin" />
                            ) : (
                              <Download className="w-7 h-7 text-sky-400" />
                            )}
                          </div>
                          <h3 className="text-base sm:text-lg font-bold text-white mb-2 font-arabic" dir="rtl">
                            {isDownloadingTranslation === bibleTranslation
                              ? (language === 'ar' ? `جاري تحميل ترجمة ${bibleTranslation}...` : `Downloading ${bibleTranslation}...`)
                              : (language === 'ar' ? `ترجمة ${bibleTranslation} غير محملة` : `${bibleTranslation} translation is not downloaded`)}
                          </h3>
                          <p className="text-xs sm:text-sm text-white/50 max-w-sm mb-5 leading-relaxed font-arabic" dir="rtl">
                            {isDownloadingTranslation === bibleTranslation
                              ? (language === 'ar' ? 'يرجى الانتظار حتى يكتمل التحميل للتشغيل بدون إنترنت.' : 'Please wait while the translation is being downloaded for offline use.')
                              : (language === 'ar' ? 'يجب تحميل هذه الترجمة أولاً للتمكن من قراءتها بدون إنترنت.' : 'You must download this translation to read it offline.')}
                          </p>
                          {isDownloadingTranslation !== bibleTranslation && (
                            <button
                              type="button"
                              onClick={() => {
                                showToast(
                                  language === 'ar'
                                    ? `جاري تحميل ترجمة ${bibleTranslation}...`
                                    : `Downloading ${bibleTranslation} translation...`
                                );
                                toggleDownloadTranslation(bibleTranslation, true);
                              }}
                              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold transition-all shadow-[0_0_20px_rgba(14,165,233,0.3)] active:scale-95 cursor-pointer"
                            >
                              <Download className="w-4 h-4" />
                              <span>{language === 'ar' ? 'تحميل الترجمة الآن' : 'Download Translation Now'}</span>
                            </button>
                          )}
                        </div>
                      ) : bibleModalVerses.length === 0 && bibleModalBrowseLoading ? (
                        <PageSkeleton variant="bible" compact />
                      ) : bibleViewMode === 'paragraph' ? (
                        <div
                          className="font-arabic text-start"
                          dir={ENGLISH_TRANSLATIONS.has(bibleTranslation) ? 'ltr' : 'rtl'}
                          style={{
                            fontSize: `${bibleVerseFontSize}px`,
                            lineHeight: `${1.8 + (bibleVerseSpacing / 30)}`,
                          }}
                        >
                          {bibleModalVerses.map((verse, idx) => {
                            const getVerseInlineState = (v) => {
                              if (!v) return { bg: 'transparent', hex: null, isSelected: false };
                              const isSel = bibleSelectedVerseIds.has(v._id);
                              const hl = bibleHighlights[v._id];
                              let h = null;
                              if (hl) {
                                const colorObj = highlightColorsList?.find(c => c.id === hl);
                                h = colorObj ? (colorObj.hex.startsWith('#') ? colorObj.hex : `#${colorObj.hex}`) : null;
                                if (!h) {
                                  if (hl.startsWith('#')) h = hl;
                                  else if (hl.startsWith('custom-')) {
                                    const raw = hl.replace('custom-', '');
                                    if (/^[0-9a-fA-F]{3,8}$/.test(raw)) h = '#' + raw;
                                  } else if (LEGACY_COLOR_MAP[hl]) {
                                    h = LEGACY_COLOR_MAP[hl];
                                  }
                                }
                              }
                              let b = 'transparent';
                              if (h) {
                                b = `${h}26`;
                              } else if (isSel) {
                                b = 'var(--app-selected-bg)';
                              }
                              return { bg: b, hex: h, isSelected: isSel };
                            };

                            const curr = getVerseInlineState(verse);
                            const prev = idx > 0 ? getVerseInlineState(bibleModalVerses[idx - 1]) : null;
                            const next = idx < bibleModalVerses.length - 1 ? getVerseInlineState(bibleModalVerses[idx + 1]) : null;

                            const isConnectedRight = prev && prev.bg !== 'transparent' && prev.bg === curr.bg;
                            const isConnectedLeft = next && next.bg !== 'transparent' && next.bg === curr.bg;
                            const startsHighlight = Boolean(curr.hex && !isConnectedRight);
                            // Selection and highlighting must not change the inline text layout.
                            const verseNumberGap = idx === 0 ? 0 : bibleVerseGap;
                            const trimEnd = curr.bg !== 'transparent' && next && next.bg !== 'transparent'
                              ? Math.max(0, -bibleVerseGap - 2)
                              : 0;

                            let borderRadius = '5px';

                            if (curr.bg !== 'transparent') {
                              if (isConnectedRight && isConnectedLeft) {
                                borderRadius = '0px';
                              } else if (isConnectedRight && !isConnectedLeft) {
                                borderRadius = '5px 0 0 5px';
                              } else if (!isConnectedRight && isConnectedLeft) {
                                borderRadius = '0 5px 5px 0';
                              }
                            }

                            const existingNote = verseNotes[verse._id];

                            const text = verse.text?.trim() || '';
                            const firstWord = text.match(/^\S+/)?.[0] || '';

                            return (
                              <span
                                key={verse._id}
                                data-bible-verse={verse._id}
                                data-selected={curr.isSelected}
                                onClick={() => onVerseClick(verse._id)}
                                style={{
                                  backgroundColor: trimEnd ? 'transparent' : curr.bg,
                                  backgroundImage: trimEnd
                                    ? `linear-gradient(to ${ENGLISH_TRANSLATIONS.has(bibleTranslation) ? 'left' : 'right'}, transparent ${trimEnd}px, ${curr.bg} ${trimEnd}px)`
                                    : undefined,
                                  backgroundOrigin: 'border-box',
                                  backgroundRepeat: 'no-repeat',
                                  backgroundClip: 'border-box',
                                  borderInlineEnd: '2px solid transparent',
                                  borderInlineStart: `4px solid ${startsHighlight ? curr.hex : 'transparent'}`,
                                  paddingBlock: '2px',
                                  paddingInline: '1px',
                                  WebkitTapHighlightColor: 'transparent',
                                  margin: '0',
                                  marginInlineStart: verseNumberGap,
                                  marginInlineEnd: 2,
                                  borderRadius,
                                  ...(trimEnd && { borderStartEndRadius: 0, borderEndEndRadius: 0 }),
                                  ...(startsHighlight && {
                                    borderStartStartRadius: '5px',
                                    borderEndStartRadius: '5px',
                                  }),
                                  boxDecorationBreak: 'slice',
                                  WebkitBoxDecorationBreak: 'slice',
                                }}
                                className={`inline cursor-pointer ${!curr.hex && !curr.isSelected ? 'hover:bg-white/5' : ''} ${curr.bg !== 'transparent' ? 'text-white' : 'text-white/80 hover:text-white'}`}
                              >
                                <span className="inline-block whitespace-nowrap">
                                  <span
                                    dir={ENGLISH_TRANSLATIONS.has(bibleTranslation) ? 'ltr' : 'rtl'}
                                    className={`inline-flex items-center justify-center text-[10px] sm:text-xs font-black ps-1.5 pe-0.5 py-0.5 ml-1 mr-0 select-none transition-colors leading-none ${curr.isSelected
                                      ? 'text-sky-500/70'
                                      : 'text-white/30'
                                      }`}
                                    style={{ verticalAlign: 'middle', transform: 'translateY(-1px)' }}
                                  >
                                    {verse.verseNumber}
                                    {existingNote && (
                                      <span
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleVerseNoteClick(verse, existingNote);
                                        }}
                                        className="inline-block w-1.5 h-1.5 rounded-full bg-[#6366f1] mr-1 animate-pulse"
                                        title="Has note"
                                      />
                                    )}
                                  </span>
                                  {firstWord}
                                </span>
                                {text.slice(firstWord.length)}{' '}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        bibleModalVerses.map((verse) => {
                          const isSelectedIndividual = bibleSelectedVerseIds.has(verse._id);
                          const existingNote = verseNotes[verse._id];
                          const highlightColor = bibleHighlights[verse._id];
                          return (
                            <VerseItem
                              key={verse._id}
                              verse={verse}
                              isSelected={isSelectedIndividual}
                              fontSize={bibleVerseFontSize}
                              spacing={bibleVerseSpacing}
                              highlightColor={highlightColor}
                              highlightColorsList={highlightColorsList}
                              hasNote={existingNote}
                              onClick={onVerseClick}
                              onNoteClick={handleVerseNoteClick}
                            />
                          );
                        })
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            {isStandalonePage && <span aria-hidden="true" ref={attachVerseIndicator} className="bible-scroll-indicator verse-scroll-indicator" />}

            {/* Chapter Navigation Buttons */}
            {bibleSelectedVerseIds.size === 0 && !bibleSearchQuery.trim() && bibleModalVerses.length > 0 && (
              <div data-bible-chapter-navigation className={`absolute bottom-4 ${isStandalonePage ? 'sm:bottom-20' : ''} inset-x-4 sm:inset-x-6 flex items-center justify-between pointer-events-none z-30`} dir="ltr">
                <button
                  onClick={() => navigateChapter(goToPrevChapter)}
                  disabled={!hasPrevChapter}
                  className={`pointer-events-auto w-9 h-9 rounded-full backdrop-blur-md border flex items-center justify-center text-white shadow-lg transition-all duration-150 active:scale-90 bg-black/90 hover:bg-black/80 border-white/10 ${!hasPrevChapter ? 'opacity-20 pointer-events-none' : 'cursor-pointer'}`}
                  title="الأصحاح السابق"
                >
                  <ChevronLeft className="w-4 h-4 text-white" />
                </button>
                <button
                  onClick={() => navigateChapter(goToNextChapter)}
                  disabled={!hasNextChapter}
                  className={`pointer-events-auto w-9 h-9 rounded-full backdrop-blur-md border flex items-center justify-center text-white shadow-lg transition-all duration-150 active:scale-90 bg-black/90 hover:bg-black/80 border-white/10 ${!hasNextChapter ? 'opacity-20 pointer-events-none' : 'cursor-pointer'}`}
                  title="الأصحاح التالي"
                >
                  <ChevronRight className="w-4 h-4 text-white" />
                </button>
              </div>
            )}

            {bibleSelectedVerseIds.size > 0 && (
              <div
                ref={actionCardRef}
                data-bible-selection-panel
                data-page-swipe="off"
                onTouchStart={handleActionTouchStart}
                onTouchMove={handleActionTouchMove}
                onTouchEnd={handleActionTouchEnd}
                onTouchCancel={handleActionTouchEnd}
                onAnimationEnd={() => {
                  if (actionCardRef.current) {
                    actionCardRef.current.style.animation = 'none';
                  }
                }}
                style={{ willChange: 'transform' }}
                className={`animate-sheet-slide-up absolute -bottom-[2px] pb-[2px] left-0 right-0 z-50 border-t rounded-t-[1.5rem] flex flex-col text-white overflow-hidden transition-colors bg-app-panel border-white/10 shadow-[0_-15px_35px_rgba(0,0,0,0.6)]`}
                dir="rtl"
              >
                {/* Pull bar */}
                <div
                  onClick={closeSelectionPanel}
                  className={`w-10 h-1 bg-white/20 hover:bg-white/40 rounded-full mx-auto mt-3 mb-1 shrink-0 transition-colors cursor-pointer ${showColorCustomizer ? 'hidden' : ''}`}
                />

                <div className="flex flex-col gap-3 px-4 pb-4 pt-1">

                  {/* Row: ref + close */}
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-sky-400" dir="ltr">{getSelectedVersesRef()}</span>
                    </div>

                    <button
                      onClick={closeSelectionPanel}
                      className="w-7 h-7 flex items-center justify-center rounded-full bg-white/5 hover:bg-white/10 text-white/50 hover:text-white transition-all active:scale-90"
                      title="Close"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex gap-1.5 hide-scrollbar" dir="ltr">
                    <button
                      onClick={handleCopySelectedVerses}
                      className="flex-1 min-w-[78px] py-2.5 px-3 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-white text-[11px] font-black tracking-wider transition-all flex items-center justify-center active:scale-95"
                    >
                      {t('copy')}
                    </button>

                    <button
                      onClick={() => {
                        const nums = bibleModalVerses
                          .filter(v => bibleSelectedVerseIds.has(v._id))
                          .map(v => v.verseNumber);
                        openCompare(nums);
                      }}
                      className="flex-1 min-w-[90px] py-2.5 px-3 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-white text-[11px] font-black tracking-wider transition-all flex items-center justify-center active:scale-95"
                    >
                      {t('compare')}
                    </button>

                    <button
                      aria-expanded={!!noteModalConfig?.inline}
                      disabled={isSubmittingNote}
                      onClick={() => {
                        if (noteModalConfig?.inline) { setNoteModalConfig(null); return; }
                        setShowColorCustomizer(false);
                        setShowAiOptions(false);
                        clearAiAnalysis();
                        const selectedVerses = bibleModalVerses
                          .filter(v => bibleSelectedVerseIds.has(v._id))
                          .sort((a, b) => a.verseNumber - b.verseNumber);
                        if (selectedVerses.length === 0) return;
                        const existing = selectedVerses.map(v => verseNotes[v._id]).find(Boolean) || '';
                        setNoteText(existing);
                        setNoteModalConfig({ type: 'bible', data: selectedVerses, existingNote: existing, inline: true });
                      }}
                      className="flex-1 min-w-[78px] py-2.5 px-3 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-white text-[11px] font-black tracking-wider transition-all flex items-center justify-center active:scale-95"
                    >
                      {t('Note')}
                    </button>

                    <button
                      onClick={() => {
                        setNoteModalConfig(null);
                        setShowColorCustomizer(false);
                        setShowAiOptions(p => !p);
                        clearAiAnalysis();
                      }}
                      disabled={aiAnalysis.loading}
                      className="flex-1 min-w-[78px] py-2.5 px-3 rounded-full border text-[11px] font-black tracking-wider transition-all flex items-center justify-center active:scale-95 bg-white/5 hover:bg-white/10 border-white/10 text-white disabled:opacity-40"
                    >
                      {t('Ai')}
                    </button>
                  </div>

                  {noteModalConfig?.inline && (
                    <div data-verse-note-editor className="rounded-2xl bg-app-page p-3" dir={language === 'ar' ? 'rtl' : 'ltr'}>
                      <textarea
                        autoFocus
                        aria-label={t('Note')}
                        placeholder={t('typeHerePlaceholder')}
                        value={noteText}
                        onChange={e => setNoteText(e.target.value)}
                        rows={3}
                        dir={noteText ? 'auto' : language === 'ar' ? 'rtl' : 'ltr'}
                        className="block w-full resize-none rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-white/25"
                      />
                      <div className="mt-2 flex justify-end gap-2">
                        <button disabled={isSubmittingNote} onClick={() => setNoteModalConfig(null)} className="rounded-full px-4 py-2 text-xs text-white/70">{t('cancel')}</button>
                        <button disabled={isSubmittingNote || !noteText.trim()} onClick={handleSaveNote} className="rounded-full bg-sky-400 px-4 py-2 text-xs font-bold text-black disabled:opacity-40">{t('saveNote')}</button>
                      </div>
                    </div>
                  )}

                  {/* AI Options */}
                  {showAiOptions && (
                    <div className="flex gap-2 shrink-0 animate-in fade-in slide-in-from-bottom-1 duration-150" dir="rtl">
                      {[
                        { type: 'explain', label: t('verseExplanation'), icon: CircleHelp, color: 'text-sky-400' },
                        { type: 'cross_reference', label: t('verseReferences'), icon: Link2, color: 'text-sky-400' },
                        { type: 'practical', label: t('verseApplication'), icon: Lightbulb, color: 'text-sky-400' },
                      ].map(({ type, label, icon: IconComponent, color }) => (
                        <button
                          key={type}
                          onClick={() => handleAiAnalysis(type)}
                          disabled={aiAnalysis.loading}
                          className={`flex-1 py-3 px-4 rounded-2xl bg-app-panel/50 hover:bg-black/20 transition-all duration-300 flex flex-col items-center justify-center gap-1.5 active:scale-95 disabled:opacity-40 group`}
                        >
                          <IconComponent className={`w-5 h-5 ${color} group-hover:scale-110 group-active:scale-95 transition-transform duration-300`} />
                          <span className="text-[11px] font-black text-slate-300 group-hover:text-white transition-colors duration-300">{label}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* AI Response — no header bar, floating dismiss pill */}
                  {hasAiResponse && (
                    <div
                      className={`relative rounded-2xl overflow-hidden bg-app-page`}
                      data-ai-response
                    >

                      <div className="flex items-center justify-between px-4 pt-3 pb-1">
                        <div className="flex items-center gap-1.5">
                          {!aiAnalysis.loading && (
                            <>
                              <WaslaWaveLogo className="w-10 h-auto shrink-0 animate-in fade-in duration-200" />
                              {aiAnalysis.type === 'explain' ? (
                                <CircleHelp className="w-4 h-4 text-sky-400 shrink-0" title="تفسير روحي" />
                              ) : aiAnalysis.type === 'cross_reference' ? (
                                <Link2 className="w-4 h-4 text-sky-400 shrink-0" title="مراجع كتابية" />
                              ) : aiAnalysis.type === 'practical' ? (
                                <Lightbulb className="w-4 h-4 text-sky-400 shrink-0" title="تطبيق عملي" />
                              ) : null}
                            </>
                          )}
                        </div>
                        <button
                          aria-label={language === 'ar' ? 'إغلاق إجابة الذكاء الاصطناعي' : 'Close AI response'}
                          onClick={clearAiAnalysis}
                          className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 hover:bg-red-500/15 text-white/25 hover:text-red-400 border border-white/8 hover:border-red-500/20 transition-all duration-150 text-[10px] font-bold"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </div>

                      <div className="px-4 pb-4" dir="rtl">
                        {aiAnalysis.loading ? (
                          <div className="flex items-center justify-center py-6">
                            <WaslaWaveLogo className="w-14 h-auto" fast={true} />
                          </div>
                        ) : aiAnalysis.error ? (
                          <>
                            <p role="alert" className="text-xs text-red-400 text-center py-3 whitespace-pre-line">{aiAnalysis.error}</p>
                            {aiAnalysis.isLimit && !isLogin && (
                              <div className="mt-2 flex justify-center">
                                <button
                                  onClick={() => router.push('/regester')}
                                  className="inline-flex items-center justify-center rounded-full bg-sky-500 px-4 py-2 text-xs font-black text-white transition hover:bg-sky-400"
                                >
                                  {t('register')}
                                </button>
                              </div>
                            )}
                            {aiAnalysis.isLimit && isLogin && <div className="mt-2 flex justify-center"><button type="button" onClick={() => router.push('/plans')} className="inline-flex min-h-11 items-center justify-center rounded-full bg-sky-500 px-5 py-2 text-xs font-bold text-white hover:bg-sky-400">{language === 'ar' ? 'عرض الخطط' : 'View plans'}</button></div>}
                          </>
                        ) : (
                          <AiResponseText key={aiAnalysis.text} text={aiAnalysis.text} analysisType={aiAnalysis.type} wordStudies={aiAnalysis.studyMode === 'old_man' ? aiAnalysis.wordStudies : []}
                            journey={aiAnalysis.studyMode === 'old_man' && aiAnalysis.type === 'explain' ? aiAnalysis.journey : null}
                            practicalFlow={aiAnalysis.studyMode === 'old_man' && aiAnalysis.type === 'practical' ? aiAnalysis.practicalFlow : null} />
                        )}
                      </div>
                    </div>
                  )}

                  {/* Highlights */}
                  {showHighlightPalette && (
                    <div data-bible-highlight-palette className="flex items-center gap-2.5 overflow-x-auto py-1 hide-scrollbar">
                      {highlightColorsList.map(c => {
                        const isColorActive = Array.from(bibleSelectedVerseIds).every(id => bibleHighlights[id] === c.id);
                        const isCustom = c.id.startsWith('custom-') || !HIGHLIGHT_COLORS.some(h => h.id === c.id);
                        return (
                          <div key={c.id} className="relative group shrink-0">
                            <button
                              onClick={() => handleApplyHighlight(c.id)}
                              className={`w-7 h-7 rounded-full transition-all active:scale-90 flex items-center justify-center border-2
                      ${isColorActive ? 'border-white scale-110 shadow-lg' : 'border-transparent hover:scale-105'}`}
                              style={{ backgroundColor: c.hex }}
                            >
                              {isColorActive && <Check className="w-4 h-4 text-slate-900 stroke-[3]" />}
                            </button>

                            {isCustom && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setHighlightColorsList(prev => prev.filter(item => item.id !== c.id));
                                }}
                                className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-app-panel border border-white/20 text-white/70 hover:text-red-400 hover:bg-red-500/20 hover:border-red-400/50 flex items-center justify-center transition-all shadow-sm z-10"
                                title="حذف اللون"
                              >
                                <X className="w-2.5 h-2.5 stroke-[3]" />
                              </button>
                            )}
                          </div>
                        );
                      })}

                      <button
                        onClick={() => setShowColorCustomizer(prev => !prev)}
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-all active:scale-90 border border-white/20 shrink-0
                ${showColorCustomizer ? 'bg-sky-500/20 text-sky-400 border-sky-500/50' : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'}`}
                      >
                        <PlusCircle className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Color Customizer */}
                  {showColorCustomizer && (
                    <ColorCustomizer
                      initialHex={customColorHex}
                      t={t}
                      onClose={() => setShowColorCustomizer(false)}
                      onSave={(selectedHex) => {
                        const cleanHex = selectedHex.replace('#', '').toLowerCase();
                        const newId = `custom-${cleanHex}`;
                        const existing = highlightColorsList?.find(c => c.hex.toLowerCase() === selectedHex.toLowerCase());
                        const idToApply = existing ? existing.id : newId;
                        if (!existing) {
                          setHighlightColorsList(prev => [...prev, { id: newId, hex: selectedHex }]);
                        }
                        setCustomColorHex(selectedHex);
                        handleApplyHighlight(idToApply);
                        setShowColorCustomizer(false);
                      }}
                    />
                  )}

                </div>
              </div>
            )}


          </div>
        </BibleReaderWrapper>
      )}

      {/* ══════════════════════════════════════════════
                  COMPARE MODAL — slides in over the Bible modal
                  ══════════════════════════════════════════════ */}
      <AnimatePresence>
        {compareModal && (
          <Portal>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3, ease: 'easeInOut' }}
              className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center p-0 sm:p-6"
            >
              {/* ── Modern Backdrop with Blur ── */}
              <div
                className={`app-overlay absolute inset-0 backdrop-blur-sm transition-opacity bg-[#020205]/80`}
                onClick={() => setCompareModal(false)}
              />

              <motion.div
                onTouchStart={handleCompareTouchStart}
                onTouchMove={handleCompareTouchMove}
                onTouchEnd={handleCompareTouchEnd}
                onTouchCancel={handleCompareTouchEnd}
                initial={{ y: 50, opacity: 0, scale: 0.98 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: typeof window === "undefined" ? 1000 : window.innerHeight, opacity: 0, transition: { duration: 0.22 } }}
                transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
                style={{ y: compareY, willChange: 'transform, opacity' }}
                className={`relative w-full sm:max-w-2xl h-[90vh] sm:h-[85vh] rounded-t-[2rem] sm:rounded-[2rem] backdrop-blur-2xl border-t sm:border shadow-2xl flex flex-col overflow-hidden ring-1 transition-colors bg-app-panel/95 border-white/[0.08] ring-white/5 sm:shadow-[0_0_60px_-15px_rgba(14,165,233,0.15)]`}
              >
                {/* ── Compare Modal Header (Hymns Lyrics Style with Drag Bar) ── */}
                <div className="shrink-0 pt-3 pb-3 px-6 border-b border-white/[0.06] bg-gradient-to-b from-white/[0.03] to-transparent flex flex-col items-center">
                  <div className="w-12 bg-white/20 hover:bg-white/30 rounded-full shrink-0 h-1.5 mb-2.5 transition-colors cursor-grab active:cursor-grabbing" />
                  <p className="text-base sm:text-lg font-bold text-white/95 tracking-wide text-center" dir="rtl">
                    {currentBookName} {bibleModalChapter}
                  </p>
                </div>

                {/* ── Compare Body: Vertical Stacked Translations ── */}
                <div
                  ref={compareScrollRef}
                  className={`flex-1 overflow-y-auto px-5 sm:px-7 py-3 custom-scrollbar bg-app-panel/50`}
                >
                  {isLoadingCompare ? (
                    <div className="py-6 space-y-6">
                      {[...Array(2)].map((_, i) => (
                        <div key={i} className="space-y-3 pb-6 border-b border-white/[0.04]">
                          <div className="flex justify-between">
                            <div className="h-5 w-16 bg-white/5 rounded animate-pulse" />
                            <div className="h-5 w-24 bg-white/5 rounded animate-pulse" />
                          </div>
                          <div className="border-l-2 border-white/10 pl-4 space-y-2">
                            <div className="h-4 bg-white/5 rounded w-full animate-pulse" />
                            <div className="h-4 bg-white/5 rounded w-5/6 animate-pulse" />
                            <div className="h-4 bg-white/5 rounded w-2/3 animate-pulse" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (compareSelectedTranslations.length > 0 ? compareSelectedTranslations : availableTranslations).length > 0 ? (
                    <div className="flex flex-col">
                      {(compareSelectedTranslations.length > 0 ? compareSelectedTranslations : availableTranslations).map((tr) => (
                        <CompareVersionCard
                          key={tr}
                          translationCode={tr}
                          verses={compareData?.[tr] || []}
                          bookName={currentBookName}
                          chapter={bibleModalChapter}
                          verseNumbers={compareVerseNums}
                          canDelete={(compareSelectedTranslations.length > 0 ? compareSelectedTranslations : availableTranslations).length > 1}
                          onDelete={async () => {
                            const currentList = compareSelectedTranslations.length > 0 ? compareSelectedTranslations : availableTranslations;
                            const next = currentList.filter(t => t !== tr);
                            setCompareSelectedTranslations(next);
                            await fetchCompareData(compareVerseNums, next);
                          }}
                        />
                      ))}

                      {/* ── Add Version Button ── */}
                      <div className="pt-6 pb-8 flex flex-col items-center">
                        <div className="w-full h-px bg-white/[0.08] mb-6" />

                        {availableTranslations.filter(t => !(compareSelectedTranslations.length > 0 ? compareSelectedTranslations : availableTranslations).includes(t)).length > 0 ? (
                          <div className="relative">
                            <button
                              onClick={() => setAddVersionMenuOpen(prev => !prev)}
                              className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 text-white/80 hover:text-white text-xs sm:text-sm font-bold tracking-wider uppercase transition-colors active:scale-95"
                            >
                              <Plus className="w-4 h-4 text-sky-400" />
                              <span>{language === 'ar' ? 'إضافة ترجمة' : 'ADD VERSION'}</span>
                            </button>

                            {addVersionMenuOpen && (
                              <>
                                <div
                                  className="fixed inset-0 z-10"
                                  onClick={() => setAddVersionMenuOpen(false)}
                                />
                                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-2 rounded-2xl bg-app-panel border border-white/10 shadow-2xl z-20 space-y-1">
                                  <div className="px-3 py-1.5 text-[11px] font-bold text-white/40 border-b border-white/[0.06]" dir="rtl">
                                    اختر ترجمة لإضافتها:
                                  </div>
                                  {availableTranslations
                                    .filter(t => !(compareSelectedTranslations.length > 0 ? compareSelectedTranslations : availableTranslations).includes(t))
                                    .map(tr => (
                                      <button
                                        key={tr}
                                        onClick={async () => {
                                          setAddVersionMenuOpen(false);
                                          const currentList = compareSelectedTranslations.length > 0 ? compareSelectedTranslations : availableTranslations;
                                          const next = [...currentList, tr];
                                          setCompareSelectedTranslations(next);
                                          await fetchCompareData(compareVerseNums, next);
                                        }}
                                        className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs hover:bg-white/10 transition-colors text-white/90"
                                      >
                                        <span className="font-mono font-bold text-sky-400">{tr}</span>
                                        <span className="font-arabic text-white/70" dir="rtl">{TRANSLATION_LABELS[tr] || tr}</span>
                                      </button>
                                    ))}
                                </div>
                              </>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-white/30 font-medium">
                            {language === 'ar' ? 'جميع الترجمات المتوفرة معروضة' : 'All available versions are displayed'}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex-1 py-16 flex flex-col items-center justify-center text-center">
                      <div className="text-4xl mb-3 opacity-40">⚖️</div>
                      <p className="text-sm font-bold text-white/60 mb-4">لا توجد ترجمات محددة للمقارنة</p>
                      {availableTranslations.length > 0 && (
                        <button
                          onClick={async () => {
                            setCompareSelectedTranslations(availableTranslations);
                            await fetchCompareData(compareVerseNums, availableTranslations);
                          }}
                          className="px-4 py-2 rounded-full bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 text-xs font-bold transition-colors"
                        >
                          عرض كل الترجمات
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-3/4 h-[1px] bg-gradient-to-r from-transparent via-sky-500/40 to-transparent blur-[0.5px]" />
              </motion.div>
            </motion.div>
          </Portal>
        )}
      </AnimatePresence>
      {/* This is the Add/Edit Note form */}
      {noteModalConfig && !noteModalConfig.inline && (
        <Portal>
          <div
            className="fixed inset-0 z-[500] flex items-end sm:items-center justify-center p-0 sm:p-6"
            style={{ isolation: 'isolate' }}
          >
            {/* Backdrop - stopPropagation prevents bible modal from reacting */}
            <div
              className={`app-overlay absolute inset-0 backdrop-blur-md bg-black/70`}
              onClick={(e) => { e.stopPropagation(); setNoteModalConfig(null); setNoteText(''); }}
            />
            <div
              className={`relative w-full sm:max-w-lg border rounded-t-3xl sm:rounded-3xl shadow-xl max-h-[90dvh] overflow-y-auto flex flex-col app-popover border-white/10`}
              role="dialog"
              aria-modal="true"
              aria-label={t("Note")}
              dir={language === "ar" ? "rtl" : "ltr"}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Decorative top bar mobile */}
              <div className="sm:hidden w-10 h-1 bg-white/20 rounded-full mx-auto mt-3 mb-1" />

              <div className="px-4 py-4 flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      {noteModalConfig.existingNote ? (language === 'ar' ? 'تعديل الملاحظة' : 'Edit Note') : (language === 'ar' ? 'إضافة ملاحظة' : 'Add Note')}
                    </h3>
                    <p className="text-xs text-white/60 mt-0.5">
                      {noteModalConfig.type === 'bible'
                        ? Array.isArray(noteModalConfig.data)
                          ? noteModalConfig.data.length > 1
                            ? `Verses ${noteModalConfig.data.map(v => v.verseNumber).join(', ')}`
                            : `Verse ${noteModalConfig.data[0]?.verseNumber}`
                          : `Verse ${noteModalConfig.data?.verseNumber}`
                        : 'Hymn'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => { setNoteModalConfig(null); setNoteText(''); }}
                  aria-label={t("close")}
                  className="p-2 text-white/60 hover:text-white/80 rounded-lg hover:bg-white/10 transition-all shrink-0 mt-0.5"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Verse preview */}
              <div className="mx-4 mb-3 px-3 border-s-2 border-sky-400/40 max-h-36 overflow-y-auto">
                {noteModalConfig.type === 'bible' ? (
                  Array.isArray(noteModalConfig.data) ? (
                    <div className="space-y-1.5" dir="rtl">
                      {noteModalConfig.data.map((v) => (
                        <p key={v._id || v.verseNumber} className="text-sm text-white/50 leading-relaxed">
                          <span className="text-sky-400 font-bold ml-1">[{v.verseNumber}]</span>
                          {v.text}
                        </p>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-white/50 leading-relaxed line-clamp-3" dir="rtl">
                      {noteModalConfig.data.text}
                    </p>
                  )
                ) : (
                  <p className="text-sm text-white/50 leading-relaxed line-clamp-3" dir="rtl">
                    {noteModalConfig.data?.title}
                  </p>
                )}
              </div>

              <div className="px-4">
                <textarea
                  autoFocus
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder={language === 'ar' ? 'اكتب ملاحظتك هنا...' : 'Write your note here...'}
                  rows={3}
                  className="w-full bg-white/[0.04] border border-white/10 focus:border-white/25 rounded-xl px-4 py-3 text-white placeholder-white/50 focus:outline-none resize-none text-sm leading-relaxed transition-all"
                  dir={noteText ? "auto" : language === "ar" ? "rtl" : "ltr"}
                  aria-label={t("Note")}
                />
              </div>

              <div className="flex items-center gap-3 px-4 py-4">
                <button
                  onClick={() => { setNoteModalConfig(null); setNoteText(''); }}
                  className="flex-1 py-2.5 rounded-full text-sm font-semibold text-white/40 hover:text-white/70 hover:bg-white/5 transition-all border border-white/10"
                >
                  {language === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  onClick={handleSaveNote}
                  disabled={isSubmittingNote || !noteText.trim()}
                  className="flex-1 py-2.5 rounded-full text-sm font-bold bg-sky-400 hover:bg-sky-300 text-black transition-all disabled:opacity-40 flex items-center justify-center gap-2 disabled:bg-white/10 disabled:text-white/60"
                >
                  {isSubmittingNote ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {language === 'ar' ? 'حفظ الملاحظة' : 'Save Note'}
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}

    </>
  );
}

export default BibleForm;

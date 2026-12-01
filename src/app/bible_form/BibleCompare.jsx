'use client';

import { useState, useRef } from 'react';
import { motion, AnimatePresence, animate, useMotionValue } from 'framer-motion';
import { Check, Copy, Plus, Trash2 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import Portal from '../Portal/Portal';
import { ENGLISH_TRANSLATIONS } from './translationLanguages';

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

export default function BibleCompare({ controller, currentBookName }) {
  const { language } = useLanguage();
  const {
    compareModal, setCompareModal, compareData, isLoadingCompare, compareVerseNums,
    compareSelectedTranslations, setCompareSelectedTranslations, availableTranslations,
    fetchCompareData, bibleModalChapter,
  } = controller;
  const [addVersionMenuOpen, setAddVersionMenuOpen] = useState(false);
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

  return (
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
  );
}

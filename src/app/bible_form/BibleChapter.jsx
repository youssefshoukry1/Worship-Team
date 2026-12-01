'use client';

import React from 'react';
import { ENGLISH_TRANSLATIONS } from './translationLanguages';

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

function getHighlightHex(colorId, color) {
  if (!colorId) return null;
  if (color) return color.startsWith('#') ? color : `#${color}`;
  if (colorId.startsWith('#')) return colorId;
  if (colorId.startsWith('custom-')) {
    const hex = colorId.slice(7);
    if (/^[0-9a-fA-F]{3,8}$/.test(hex)) return `#${hex}`;
  }
  return LEGACY_COLOR_MAP[colorId] || null;
}

function preventDoubleClickTextSelection(event) {
  if (event.detail > 1 && !event.target.closest('button, [title="Has note"]')) event.preventDefault();
}

const VerseItem = React.memo(({
  verse,
  isSelected,
  fontSize,
  spacing,
  highlightHex,
  hasNote,
  onClick,
  onNoteClick
}) => {
  const highlightStyle = highlightHex && {
    backgroundColor: `${highlightHex}1a`,
    borderRightColor: highlightHex,
    borderRightWidth: '4px',
    borderRightStyle: 'solid',
  };
  return (
    <div
      data-bible-verse={verse._id}
      dir={verse.lang === 'english' || ENGLISH_TRANSLATIONS.has(verse.translation) ? 'ltr' : 'rtl'}
      data-selected={isSelected}
      data-highlighted={Boolean(highlightStyle)}
      onClick={event => onClick(verse._id, event)}
      onMouseDown={preventDoubleClickTextSelection}
      style={{
        marginBottom: `${spacing}px`,
        ...highlightStyle
      }}
      className={`bible-verse touch-manipulation group relative cursor-pointer p-4 rounded-xl transition-colors duration-200 ${!highlightStyle && isSelected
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

export default React.memo(function BibleChapter({
  verses: bibleModalVerses, mode: bibleViewMode, translation: bibleTranslation,
  fontSize: bibleVerseFontSize, spacing: bibleVerseSpacing, gap: bibleVerseGap,
  selected: bibleSelectedVerseIds, highlights: bibleHighlights, colors: highlightColorsList,
  notes: verseNotes, onVerseClick, onNoteClick: handleVerseNoteClick,
}) {
  const colorsById = React.useMemo(() => new Map(highlightColorsList?.map(color => [color.id, color.hex])), [highlightColorsList]);
  const inlineStates = [];
  if (bibleViewMode === 'paragraph') {
    for (const verse of bibleModalVerses) {
      const isSelected = bibleSelectedVerseIds.has(verse._id);
      const highlight = bibleHighlights[verse._id];
      const hex = getHighlightHex(highlight, colorsById.get(highlight));
      const bg = hex ? `${hex}26` : isSelected ? 'var(--app-selected-bg)' : 'transparent';
      inlineStates.push({ isSelected, hex, bg });
    }
  }
  return bibleViewMode === 'paragraph' ? (
    <div
      className="font-arabic text-start touch-manipulation"
      dir={ENGLISH_TRANSLATIONS.has(bibleTranslation) ? 'ltr' : 'rtl'}
      style={{
        fontSize: `${bibleVerseFontSize}px`,
        lineHeight: `${1.8 + (bibleVerseSpacing / 30)}`,
      }}
    >
      {bibleModalVerses.map((verse, idx) => {
        const curr = inlineStates[idx];
        const prev = inlineStates[idx - 1];
        const next = inlineStates[idx + 1];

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
            onClick={event => onVerseClick(verse._id, event)}
            onMouseDown={preventDoubleClickTextSelection}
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
      const highlight = bibleHighlights[verse._id];
      return (
        <VerseItem
          key={verse._id}
          verse={verse}
          isSelected={isSelectedIndividual}
          fontSize={bibleVerseFontSize}
          spacing={bibleVerseSpacing}
          highlightHex={getHighlightHex(highlight, colorsById.get(highlight))}
          hasNote={existingNote}
          onClick={onVerseClick}
          onNoteClick={handleVerseNoteClick}
        />
      );
    })
  );
});

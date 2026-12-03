import { displayBookName, ENGLISH_TRANSLATIONS } from '../bible_form/translationLanguages';

export function buildBiblePresentation({ bookName, chapter, verses, translation }) {
  const firstVerse = verses[0];
  const code = translation || firstVerse.translation;
  const english = code ? ENGLISH_TRANSLATIONS.has(code) : firstVerse.lang === 'english';
  const name = displayBookName({ bookName, bookNumber: firstVerse.bookNumber }, code);
  return {
    _id: `bible-${bookName}-${chapter}`,
    title: `${name} · ${english ? 'Chapter' : 'الأصحاح'} ${chapter}`,
    lyrics: verses.map(verse => ({
      type: 'verse',
      title: `${english ? 'Verse' : 'آية'} ${verse.verseNumber}`,
      bibleReference: `${name} ${chapter}:${verse.verseNumber}`,
      text: verse.text,
    })),
    transposeStep: 0,
    isBible: true,
  };
}

export function readBiblePresentationReference(title, slide) {
  if (typeof slide.bibleReference === 'string' && slide.bibleReference) return slide.bibleReference;
  if (typeof title !== 'string') return null;
  const [book, chapterLabel] = title.split(' · ');
  const chapter = chapterLabel?.match(/\p{Decimal_Number}+$/u)?.[0];
  const verse = typeof slide.title === 'string' ? slide.title.match(/\p{Decimal_Number}+$/u)?.[0] : null;
  return chapter && verse ? `${book} ${chapter}:${verse}` : title;
}

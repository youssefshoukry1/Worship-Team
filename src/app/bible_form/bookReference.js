import { displayBookName } from './translationLanguages';

const aliases = {
  19: ['مزمور', 'مزامير داود', 'مز', 'Psalms', 'Ps', 'Psa'],
  20: ['Prov'], 22: ['نشيد سليمان', 'Song of Songs', 'Canticles'],
  25: ['مراثي'], 40: ['مت', 'Matt'], 41: ['مر', 'Mk'],
  42: ['لو', 'Lk'], 43: ['يو', 'Jn'], 44: ['أعمال', 'Acts of the Apostles'],
  45: ['روما', 'Rom'], 66: ['رؤيا يوحنا', 'رؤيا يوحنا اللاهوتي', 'Revelations', 'Apocalypse', 'Rev'],
};

function normalize(value) {
  return value.toLowerCase().normalize('NFKD').replace(/\p{M}|ـ/gu, '')
    .replace(/ى/g, 'ي').replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15))
    .trim().replace(/\s+/g, ' ');
}

function normalizeTitle(value) {
  return normalize(value)
    .replace(/^(?:سفر|انجيل|رسالة)\s+/, '')
    .replace(/^(?:the )?(?:book of |gospel (?:of |according to ))/, '')
    .replace(/^first\s+/, '1 ').replace(/^second\s+/, '2 ').replace(/^third\s+/, '3 ')
    .replace(/^ال/, '').replace(/\.$/, '').replace(/^(\d)\s*/, '$1');
}

export function parseBookReference(query, books) {
  const match = normalize(query).match(/^(.+?)(?:\s*(\d+)(?:\s*[:：]\s*(\d+))?)?$/u);
  if (!match) return null;
  const name = normalizeTitle(match[1]);
  const book = books.find(book => {
    const english = displayBookName(book, 'KJV');
    const titles = [book.bookName, english, ...(aliases[book.bookNumber] || [])];
    const number = english?.match(/^([123]) /)?.[1];
    if (number) titles.push(number + book.bookName.replace(/\s+\S+$/, ''));
    return titles.some(label => label && normalizeTitle(label) === name);
  });
  return book ? { book, chapter: Number(match[2] ?? 1), verse: match[3] ? Number(match[3]) : null } : null;
}

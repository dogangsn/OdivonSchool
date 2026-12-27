/**
 * Türkçe metin normalizasyonu, takma ad temizleme ve uygunsuz kelime filtresi.
 */

export function trLower(s: string): string {
  return s.replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase();
}

export function trUpper(s: string): string {
  return s.replace(/i/g, 'İ').replace(/ı/g, 'I').toUpperCase();
}

/** Karşılaştırma için boşlukları ve noktalama işaretlerini temizler. */
export function normalizeTrWord(raw: string): string {
  return trLower(raw)
    .normalize('NFC')
    .replace(/[^a-zçğıöşü0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Küçük/büyük harf ve Türkçe diakritik farklarını tolere eden esnek normalizasyon. */
export function looseTr(raw: string): string {
  return normalizeTrWord(raw)
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u');
}

const BANNED_FRAGMENTS = [
  'amk', 'aq', 'orospu', 'piç', 'pic', 'siktir', 'sikik', 'siker', 'yarrak', 'yarak',
  'göt', 'gotveren', 'ibne', 'pezevenk', 'kahpe', 'gerizekali', 'salak', 'aptal',
  'mal ', 'oç', 'oc ', 'mk ', 'sg ', 'serefsiz', 'şerefsiz', 'puşt', 'pust',
];

export function hasProfanity(raw: string): boolean {
  const padded = ` ${looseTr(raw)} `;
  const strict = ` ${normalizeTrWord(raw)} `;
  for (const bad of BANNED_FRAGMENTS) {
    if (bad.endsWith(' ')) {
      if (padded.includes(` ${bad}`) || strict.includes(` ${bad}`)) return true;
    } else if (padded.includes(bad) || strict.includes(bad)) {
      return true;
    }
  }
  return false;
}

const ADJECTIVES = [
  'Hızlı', 'Cesur', 'Parlak', 'Neşeli', 'Zeki', 'Şanslı', 'Çevik', 'Bilge',
  'Sakin', 'Yıldız', 'Mavi', 'Altın', 'Süper', 'Atak', 'Kıvrak',
];

const ANIMALS = [
  'Tilki', 'Kartal', 'Yunus', 'Panda', 'Aslan', 'Baykuş', 'Sincap', 'Kırlangıç',
  'Kaplan', 'Penguen', 'Koala', 'Geyik', 'Ceylan', 'Kedi', 'Kirpi',
];

export function randomGuestName(): string {
  const a = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const b = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
  const n = Math.floor(10 + Math.random() * 90);
  return `${a} ${b} ${n}`;
}

export function cleanNickname(raw: unknown): string {
  if (typeof raw !== 'string') return randomGuestName();
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 20);
  if (cleaned.length < 2 || hasProfanity(cleaned)) return randomGuestName();
  return cleaned;
}

export function firstTrLetter(word: string): string {
  const n = normalizeTrWord(word);
  return n ? trUpper(n[0]) : '';
}

export function lastTrLetter(word: string): string {
  const n = normalizeTrWord(word).replace(/\s+/g, '');
  return n ? trUpper(n[n.length - 1]) : '';
}

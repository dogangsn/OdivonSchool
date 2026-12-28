/**
 * Türkçe metin normalizasyonu, takma ad temizleme ve gelişmiş küfür/argo/gizleme filtresi.
 * - Türkçe büyük/küçük harf dönüşümü (İ/i, I/ı)
 * - Gizleme (obfuscation) tespiti: noktalama ayırma (a.m.k), rakam koyma (s1k, 0r0spu), harf tekrarı (saaalak)
 * - Yanlış pozitif (false-positive) koruması: kısa argo kelimeler yalnızca tam kelime olarak eşleştirilir.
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

/** Leetspeak, ayraç ve harf tekrarlarını temizleyerek gizlenmiş argo/küfürleri ortaya çıkarır. */
function deobfuscate(raw: string): string {
  const mapped = trLower(raw)
    .normalize('NFC')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u');
  // 2+ ardışık aynı harfi teke indir (saaalak -> salak)
  return mapped.replace(/(.)\1+/g, '$1');
}

/** Tam kelime olarak engellenen kısa argo / küfür / hakaretler (false-positive korumalı). */
const EXACT_BANNED = new Set<string>([
  'amk', 'aq', 'oc', 'mk', 'sg', 'sk', 'amq', 'mq', 'amc',
  'mal', 'salak', 'aptal', 'gerizekali', 'embesil', 'dangalak', 'ahmak', 'beyinsiz',
  'got', 'pic', 'sik', 'yarak', 'yarrak', 'amcik', 'tasak', 'tassak', 'dalyarak',
  'ibne', 'pust', 'kahpe', 'kaltak', 'orospu', 'pezevenk', 'gavat', 'yavsak',
  'serefsiz', 'namussuz', 'alcak', 'kopek', 'it', 'okuz', 'esek', 'haysiyetsiz',
  'bok', 'boka', 'boktan', 'sictim', 'sicmak', 'sicarim', 'hassiktir', 'siktir',
  'sikik', 'sikerim', 'sikeyim', 'sokuk', 'sokarım', 'gotten', 'gotveren',
  'keriz', 'enayi', 'zibidi', 'hirsiz', 'hayvan', 'lan', 'ulan',
]);

/** Herhangi bir kelime içinde kök olarak geçtiğinde kesinlikle engellenen ağır ifadeler. */
const ROOT_BANNED: readonly string[] = [
  'orospu', 'siktir', 'sikik', 'sikerim', 'sikeyim', 'hassiktir',
  'yarrak', 'yarak', 'amcik', 'gotveren', 'pezevenk', 'dalyarak',
  'gerizekali', 'serefsiz', 'namussuz', 'yavsak', 'kahpe', 'kaltak',
  'ibne', 'tassak', 'tasak',
];

export function hasProfanity(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const deob = deobfuscate(raw);
  // 1. Boşluk/noktalama ile ayrılmış kelimeleri kontrol et
  const words = deob.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  for (const w of words) {
    if (EXACT_BANNED.has(w)) return true;
    for (const root of ROOT_BANNED) {
      if (w.includes(root)) return true;
    }
  }
  // 2. Noktalama/boşlukla parçalanmış gizlemeleri yakala (ör. "a.m.k", "s.i.k.t.i.r", "o ç")
  const compact = deob.replace(/[^a-z]/g, '');
  if (EXACT_BANNED.has(compact)) return true;
  for (const root of ROOT_BANNED) {
    if (compact.includes(root)) return true;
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

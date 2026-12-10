/**
 * Canlı destek: saf doğrulama kuralları (Worker ve testler paylaşır).
 * Firestore yolu: supportChats/{chatId}/messages/{messageId}.
 */

export const SUPPORT_TOPICS = ['uyelik', 'teknik', 'okul', 'diger'] as const;
export type SupportTopic = (typeof SUPPORT_TOPICS)[number];

export const MAX_TEXT = 1000;
export const MAX_NAME = 80;
export const MAX_EMAIL = 120;
/** Cevapsız art arda kullanıcı mesajı sınırı (yönetici yazınca sıfırlanır). */
export const MAX_STREAK = 10;

/** 32 karakterlik rastgele sohbet anahtarı (~190 bit); misafir için erişim anahtarıdır. */
export function newChatId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export function isChatId(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9]{32}$/.test(v);
}

/** Tek satır metin: boşlukları sadeleştirir, kırpar. */
export function cleanLine(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** Mesaj metni: satır sonları korunur, kontrol karakterleri atılır, en çok 3 boş satır. */
export function cleanMessage(v: unknown): string {
  if (typeof v !== 'string') return '';
  return v
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

export function isEmail(v: string): boolean {
  return v.length <= MAX_EMAIL && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
}

export function hasLink(text: string): boolean {
  return /(https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(com|net|org|xyz|ru|info|link|click)\b/i.test(text);
}

/** Yalnızca sitenin kendi yolları saklanır (sorgu dizesi ve parça atılır). */
export function cleanPage(v: unknown): string {
  const s = typeof v === 'string' ? v : '';
  const path = s.split(/[?#]/)[0];
  return /^\/[\w\-/.%]*$/.test(path) ? path.slice(0, 200) : '/';
}

export function isTopic(v: unknown): v is SupportTopic {
  return typeof v === 'string' && (SUPPORT_TOPICS as readonly string[]).includes(v);
}

export const TOPIC_LABEL: Record<SupportTopic, string> = {
  uyelik: 'Üyelik ve ödeme',
  teknik: 'Teknik sorun',
  okul: 'Öğretmen / okul lisansı',
  diger: 'Diğer',
};

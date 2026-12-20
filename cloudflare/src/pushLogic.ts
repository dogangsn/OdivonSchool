/**
 * Bildirim hedefleme ve metinleri (saf; test/push.test.ts).
 *
 * İki kaynak:
 *  - announcements/{id}: yöneticinin panelden yayınladığı duyuru
 *  - poolUpdates/{id}:   "Havuza yeni soru geldi" (panelde onay / banka seed'i)
 * Her tarayıcının FCM anahtarı users/{uid}/fcmTokens/{id} belgesinde; belge
 * kullanıcının rolünü, kademesini ve sınıfını da taşır (PushService yazar),
 * böylece hedefleme için kullanıcı belgelerini okumaya gerek kalmaz.
 */

export type Audience = 'all' | 'student' | 'teacher' | 'parent';

export interface TokenLite {
  /** users/{uid}/fcmTokens/{id} */
  path: string;
  token: string;
  role?: string;
  gradeLevel?: string;
  grade?: number | null;
  /** Mobil uygulama "OdivonMobile android" yazar; tarayıcılar navigator.userAgent. */
  userAgent?: string;
}

export interface AnnouncementLite {
  title: string;
  body: string;
  link?: string | null;
  audience?: Audience;
  level?: string | null;
  grade?: number | null;
}

export interface PoolUpdateLite {
  level: string;
  grades?: number[];
  categoryId?: string;
  subject: string;
  topic: string;
  count: number;
}

export interface PushMessage {
  title: string;
  body: string;
  link: string;
  tag: string;
}

/** 'user' eski öğrenci rolü. */
export function isStudentRole(role: string | undefined): boolean {
  return role === 'student' || role === 'user';
}

export function uidOf(tokenPath: string): string {
  return tokenPath.split('/')[1] ?? '';
}

export function announcementMatches(a: AnnouncementLite, t: TokenLite): boolean {
  const audience = a.audience ?? 'all';
  if (audience === 'student' && !isStudentRole(t.role)) return false;
  if (audience === 'teacher' && t.role !== 'teacher') return false;
  if (audience === 'parent' && t.role !== 'parent') return false;
  if (a.level && t.gradeLevel !== a.level) return false;
  if (a.grade !== null && a.grade !== undefined && t.grade !== a.grade) return false;
  return true;
}

/** Same rule as the bell (src/app/core/services/notifications.ts → updatesForUser). */
export function poolUpdateMatches(u: PoolUpdateLite, t: TokenLite): boolean {
  if (!isStudentRole(t.role) || !t.gradeLevel || t.gradeLevel !== u.level) return false;
  const grade = t.grade;
  return grade === null || grade === undefined || !u.grades?.length || u.grades.includes(grade);
}

/** Only links inside the site ("/kpss"); anything else opens the home page. */
export function safeLink(link: unknown): string {
  if (typeof link !== 'string') return '/';
  const l = link.trim();
  return l.startsWith('/') && !l.startsWith('//') && l.length <= 300 ? l : '/';
}

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

export function announcementMessage(id: string, a: AnnouncementLite): PushMessage {
  return {
    title: clip(a.title || 'Odivon School', 80),
    body: clip(a.body || '', 240),
    link: safeLink(a.link),
    tag: `duyuru-${id}`,
  };
}

/**
 * Tek öğrenciye, onu ilgilendiren yeni soru kayıtlarının hepsi için TEK
 * bildirim (50 konuluk toplu onay 50 bildirim olmasın).
 */
export function poolMessage(updates: PoolUpdateLite[]): PushMessage | null {
  if (!updates.length) return null;
  const total = updates.reduce((s, u) => s + (u.count || 0), 0);
  const topics = new Map<string, PoolUpdateLite>();
  for (const u of updates) if (!topics.has(u.categoryId ?? u.topic)) topics.set(u.categoryId ?? u.topic, u);
  const list = [...topics.values()];
  const first = list[0];
  const rest = list.length - 1;
  const where = `${first.subject} · ${first.topic}${rest > 0 ? ` ve ${rest} konu daha` : ''}`;
  return {
    title: `${total} yeni soru eklendi 🆕`,
    body: clip(`${where}. Hemen çözmeye başla!`, 240),
    link: list.length === 1 && first.categoryId ? `/test/${first.categoryId}` : '/kategoriler',
    tag: 'yeni-soru',
  };
}

/** FCM hatası bu anahtarın artık geçersiz olduğunu mu söylüyor? (silinir) */
export function isDeadToken(status: number, body: string): boolean {
  if (status === 404) return true;
  return /UNREGISTERED|registration-token-not-registered|INVALID_ARGUMENT.*token|SENDER_ID_MISMATCH/i.test(body);
}

/** Anahtar mobil uygulamaya mı ait? (React Native uygulaması userAgent'ı "OdivonMobile ..." yazar.) */
export function isMobileToken(t: Pick<TokenLite, 'userAgent'>): boolean {
  return typeof t.userAgent === 'string' && t.userAgent.startsWith('OdivonMobile');
}

/**
 * FCM HTTP v1 mesaj gövdesi. Tarayıcıya yalnız data gider (firebase-messaging-sw.js
 * bildirimi kendisi gösterir). Mobil uygulama kapalıyken data-only mesajı göstermez;
 * ona notification bloğu da eklenir, Android sistem bildirimi olarak gösterir.
 */
export function fcmMessage(t: Pick<TokenLite, 'token' | 'userAgent'>, msg: PushMessage): Record<string, unknown> {
  const data = { title: msg.title, body: msg.body, link: msg.link, tag: msg.tag };
  if (isMobileToken(t)) {
    return {
      token: t.token,
      data,
      notification: { title: msg.title, body: msg.body },
      android: { priority: 'high', ttl: '172800s', notification: { channel_id: 'default', tag: msg.tag } },
      apns: { payload: { aps: { sound: 'default' } } },
    };
  }
  return { token: t.token, data, webpush: { headers: { TTL: '172800', Urgency: 'high' } } };
}

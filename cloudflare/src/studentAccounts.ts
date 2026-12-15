/**
 * Öğretmenin açtığı öğrenci hesapları için sunucu işleri (istemci bunları
 * güvenlik kuralları gereği yapamaz):
 *  - ogrenciSifre: öğretmen, kendi sınıfında kendi açtığı bir öğrenci
 *    hesabının şifresini sıfırlar; yeni kolay şifre yalnızca cevapta döner.
 *  - veliBilgi: öğrencinin giriş bilgilerini veliye info@odivon.com'dan
 *    e-postayla yollar; istenirse veli için Odivon veli hesabı açar ve
 *    öğrenciye bağlar (veli şifresini e-postadaki bağlantıyla kendisi belirler).
 * Yetki: classes/{classId}.teacherId == çağıran ve
 * classes/{classId}/accounts/{studentUid} var (öğretmenin açtığı hesap).
 */
import type { Env } from './env';
import { HttpsError, type CallableRequest } from './callable';
import { Firestore, type Write } from './firestore';
import { googleAccessToken } from './google';
import { parentInfoMail } from './mailTemplates';
import { sendMail, type Sender } from './mailer';
import { mailConfig } from './verifyEmail';

export const STUDENT_EMAIL_DOMAIN = 'ogrenci.odivonschool.firebaseapp.com';
const PASSWORD_WORDS = [
  'elma', 'armut', 'kedi', 'kopek', 'balik', 'kumru', 'aslan', 'kaplan', 'zebra', 'panda',
  'bulut', 'gunes', 'deniz', 'nehir', 'orman', 'cicek', 'yildiz', 'roket', 'kalem', 'kitap',
  'balon', 'ucurtma', 'limon', 'kiraz', 'cilek', 'portakal', 'tavsan', 'sincap', 'kartal', 'yunus',
];
const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

function randInt(n: number): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] % n;
}

/** Çocuğun kâğıttan yazabileceği şifre: "kedi47". */
export function easyPassword(): string {
  return `${PASSWORD_WORDS[randInt(PASSWORD_WORDS.length)]}${10 + randInt(90)}`;
}

/** Veli hesabının ilk şifresi: kimse bilmez, veli bağlantıyla yenisini belirler. */
function strongPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/[^A-Za-z0-9]/g, '') + 'Aa1!';
}

const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const safeId = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v) ? v : '');

interface Ctx {
  db: Firestore;
  classId: string;
  studentUid: string;
  classroom: Record<string, any>;
  account: Record<string, any>;
}

/** Çağıran bu sınıfın öğretmeni mi, öğrenci hesabını o mu açtı? */
async function teacherContext(req: CallableRequest, env: Env): Promise<Ctx> {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Önce giriş yapmalısınız.');
  const classId = safeId(req.data?.classId);
  const studentUid = safeId(req.data?.studentUid);
  if (!classId || !studentUid) throw new HttpsError('invalid-argument', 'Sınıf ya da öğrenci eksik.');
  const db = new Firestore(env);
  const [cls, acc] = await Promise.all([db.get(`classes/${classId}`), db.get(`classes/${classId}/accounts/${studentUid}`)]);
  if (!cls.exists || cls.data.teacherId !== req.auth.uid) throw new HttpsError('permission-denied', 'Bu sınıfın öğretmeni değilsiniz.');
  if (!acc.exists) throw new HttpsError('failed-precondition', 'Bu öğrenci hesabını siz açmamışsınız; şifresini öğrenci kendisi değiştirebilir.');
  return { db, classId, studentUid, classroom: cls.data, account: acc.data };
}

async function limit(env: Env, key: string) {
  if (!env.TEACHER_LIMITER) return;
  const { success } = await env.TEACHER_LIMITER.limit({ key });
  if (!success) throw new HttpsError('resource-exhausted', 'Çok sık işlem yapıldı. Bir dakika sonra tekrar deneyin.');
}

async function identity(env: Env, path: string, body: unknown): Promise<any> {
  const token = await googleAccessToken(env);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const out = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    const msg = out?.error?.message ?? String(res.status);
    if (/EMAIL_EXISTS/.test(msg)) throw new HttpsError('failed-precondition', 'EMAIL_EXISTS');
    if (/QUOTA|TOO_MANY/i.test(msg)) throw new HttpsError('resource-exhausted', 'Çok fazla istek. Biraz sonra tekrar deneyin.');
    throw new Error(`identitytoolkit ${path}: ${msg}`);
  }
  return out;
}

// ---------------------------------------------------------------- ogrenciSifre

export async function ogrenciSifre(req: CallableRequest, env: Env): Promise<{ password: string; username: string }> {
  const ctx = await teacherContext(req, env);
  await limit(env, req.auth!.uid);
  const lookup = await identity(env, 'accounts:lookup', { localId: [ctx.studentUid] });
  const email: string = lookup?.users?.[0]?.email ?? '';
  if (!email.toLowerCase().endsWith(`@${STUDENT_EMAIL_DOMAIN}`)) {
    throw new HttpsError('failed-precondition', 'Bu öğrenci kendi e-postasıyla kayıtlı; şifresini giriş ekranındaki "Şifremi unuttum" ile yenileyebilir.');
  }
  const password = easyPassword();
  // Şifre değişince öğrencinin açık oturumları da kapanır (validSince güncellenir).
  await identity(env, 'accounts:update', { localId: ctx.studentUid, password });
  return { password, username: String(ctx.account.username ?? email.split('@')[0]) };
}

// ------------------------------------------------------------------ veliBilgi

let senderOverride: Sender | undefined;
export function setParentMailSender(s: Sender | undefined): void {
  senderOverride = s;
}

export interface VeliBilgiResult {
  mailed: boolean;
  /** 'created' | 'linked' (zaten veli hesabı vardı) | 'other-role' (e-posta veli olmayan bir hesapta) | 'skipped' */
  parentAccount: 'created' | 'linked' | 'other-role' | 'skipped';
  mailError?: 'mail-not-configured' | 'mail-failed';
}

async function resetLink(env: Env, email: string): Promise<string> {
  const out = await identity(env, 'accounts:sendOobCode', { requestType: 'PASSWORD_RESET', email, returnOobLink: true });
  const code = new URL(out.oobLink).searchParams.get('oobCode');
  if (!code) throw new Error('oobCode yok');
  const u = new URL('/hesap-islem', env.APP_URL);
  u.searchParams.set('mode', 'resetPassword');
  u.searchParams.set('oobCode', code);
  return u.toString();
}

/** Veli hesabını bulur ya da açar ve öğrenciye bağlar. */
async function ensureParent(
  env: Env,
  ctx: Ctx,
  email: string,
  parentName: string,
): Promise<{ status: 'created' | 'linked' | 'other-role'; uid?: string }> {
  let parentUid = '';
  let created = false;
  const found = await identity(env, 'accounts:lookup', { email: [email] });
  if (found?.users?.[0]?.localId) {
    parentUid = found.users[0].localId;
    const u = await ctx.db.get(`users/${parentUid}`);
    if (u.exists && u.data.role !== 'parent') return { status: 'other-role' };
  } else {
    const out = await identity(env, 'accounts', {
      email,
      password: strongPassword(),
      displayName: parentName || 'Veli',
      // Şifreyi yalnızca bu adrese giden bağlantıyla belirleyebilir: adres böylece kanıtlanmış olur.
      emailVerified: true,
    });
    parentUid = out.localId;
    created = true;
  }
  const now = Date.now();
  const studentName = clip(ctx.account.name, 80) || 'Öğrenci';
  const grade = typeof ctx.classroom.grade === 'number' && ctx.classroom.grade > 0 ? ctx.classroom.grade : null;
  const writes: Write[] = [];
  const existing = created ? null : await ctx.db.get(`users/${parentUid}`);
  if (!existing?.exists) {
    writes.push({
      set: `users/${parentUid}`,
      data: {
        uid: parentUid,
        email,
        displayName: parentName || 'Veli',
        role: 'parent',
        gradeLevel: 'ilkokul',
        createdAt: now,
        subscriptionStatus: 'none',
        lastNotifSeenAt: now,
        xp: 0,
        streakDays: 0,
        badges: [],
        createdByTeacher: ctx.classroom.teacherId,
      },
      ifUpdateTime: null,
    });
  }
  writes.push(
    { set: `users/${ctx.studentUid}/parents/${parentUid}`, data: { parentUid, parentName: (parentName || 'Veli').slice(0, 80), code: 'OGRETMEN', createdAt: now } },
    { set: `users/${parentUid}/children/${ctx.studentUid}`, data: { childUid: ctx.studentUid, name: studentName, grade, linkedAt: now } },
  );
  await ctx.db.commit(writes);
  return { status: created || !existing?.exists ? 'created' : 'linked', uid: parentUid };
}

export async function veliBilgi(req: CallableRequest, env: Env): Promise<VeliBilgiResult> {
  const ctx = await teacherContext(req, env);
  await limit(env, req.auth!.uid);
  const email = clip(req.data?.parentEmail, 120).toLowerCase();
  if (!EMAIL_RE.test(email)) throw new HttpsError('invalid-argument', 'Geçerli bir veli e-postası girin.');
  if (email.endsWith(`@${STUDENT_EMAIL_DOMAIN}`)) throw new HttpsError('invalid-argument', 'Bu bir öğrenci kullanıcı adı, veli e-postası değil.');
  const parentName = clip(req.data?.parentName, 60);
  const password = clip(req.data?.password, 40);
  const createAccount = req.data?.createAccount === true;

  let parentAccount: VeliBilgiResult['parentAccount'] = 'skipped';
  let setLink: string | undefined;
  if (createAccount) {
    const r = await ensureParent(env, ctx, email, parentName);
    parentAccount = r.status;
    if (r.status === 'created') setLink = await resetLink(env, email);
  }

  // Öğretmenin sınıf kaydına veli e-postasını da not et (yalnız öğretmen görür).
  const details = { ...(ctx.account.details ?? {}), parentEmail: email, ...(parentName ? { parentName } : {}) };
  await ctx.db.commit([{ merge: `classes/${ctx.classId}/accounts/${ctx.studentUid}`, data: { details }, mustExist: true }]).catch(() => false);

  const cfg = mailConfig(env);
  if (!cfg) return { mailed: false, parentAccount, mailError: 'mail-not-configured' };
  const teacher = await ctx.db.get(`users/${ctx.classroom.teacherId}`).catch(() => null);
  const mail = parentInfoMail({
    appUrl: env.APP_URL,
    parentName,
    studentName: clip(ctx.account.name, 80) || 'Öğrenciniz',
    className: clip(ctx.classroom.name, 60),
    teacherName: clip(teacher?.data?.displayName, 60),
    username: String(ctx.account.username ?? ''),
    password: password || undefined,
    parentEmail: email,
    parentAccount,
    setPasswordLink: setLink,
  });
  try {
    await sendMail(cfg, { ...mail, to: email }, senderOverride);
    return { mailed: true, parentAccount };
  } catch (err) {
    console.error('veliBilgi gönderim', String((err as Error)?.message ?? err));
    return { mailed: false, parentAccount, mailError: 'mail-failed' };
  }
}

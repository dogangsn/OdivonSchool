/**
 * Odivon markalı doğrulama e-postası: Firebase'in sade İngilizce şablonu
 * yerine. Bağlantıyı servis hesabıyla Identity Toolkit'ten üretir
 * (Admin SDK generateEmailVerificationLink ile aynı çağrı), kodu kendi
 * sayfamıza (/hesap-islem) yönlendirir ve info@odivon.com'dan Hostinger Mail API ile yollar.
 *
 * Mail secret'ları girilmemişse 'failed-precondition' döner; istemci o zaman
 * Firebase'in kendi e-postasına (Türkçe) geri düşer.
 */
import type { Env } from './env';
import { HttpsError, type CallableRequest } from './callable';
import { googleAccessToken } from './google';
import { verificationMail } from './mailTemplates';
import { sendMail, type MailConfig, type Sender } from './mailer';

export function mailConfig(env: Env): MailConfig | null {
  const token = env.HOSTINGER_MAIL_API_TOKEN?.trim();
  if (!token) return null;
  return {
    token,
    mailboxId: env.HOSTINGER_MAILBOX_RESOURCE_ID?.trim() ?? '',
    fromAddress: env.MAIL_FROM_ADDRESS || 'info@odivon.com',
    displayName: env.MAIL_FROM_NAME || 'Odivon',
  };
}

/** Firebase'in ürettiği bağlantıdan oobCode'u alıp kendi sayfamıza bağlar. */
export function actionLink(appUrl: string, firebaseLink: string): string {
  const code = new URL(firebaseLink).searchParams.get('oobCode');
  if (!code) throw new Error('oobCode yok');
  const u = new URL('/hesap-islem', appUrl);
  u.searchParams.set('mode', 'verifyEmail');
  u.searchParams.set('oobCode', code);
  return u.toString();
}

async function generateVerifyLink(env: Env, email: string): Promise<string> {
  const token = await googleAccessToken(env);
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/accounts:sendOobCode`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestType: 'VERIFY_EMAIL', email, returnOobLink: true }),
    },
  );
  const out = (await res.json().catch(() => ({}))) as { oobLink?: string; error?: { message?: string } };
  if (!res.ok || !out.oobLink) {
    const msg = out.error?.message ?? String(res.status);
    if (/QUOTA|TOO_MANY/i.test(msg)) throw new HttpsError('resource-exhausted', 'Çok fazla istek. Biraz sonra tekrar dene.');
    throw new Error(`sendOobCode: ${msg}`);
  }
  return out.oobLink;
}

/** Testler e-posta gönderimini taklit edebilsin diye. */
let senderOverride: Sender | undefined;
export function setSmtpSender(s: Sender | undefined): void {
  senderOverride = s;
}

export async function dogrulamaMaili({ auth }: CallableRequest, env: Env): Promise<{ sent: boolean; alreadyVerified?: boolean }> {
  if (!auth) throw new HttpsError('unauthenticated', 'Önce giriş yapmalısın.');
  if (!auth.email) console.warn('dogrulamaMaili: token e-postasız', auth.uid);
  if (!auth.email) throw new HttpsError('failed-precondition', 'Hesapta e-posta adresi yok.');
  if (auth.email_verified) return { sent: false, alreadyVerified: true };
  const cfg = mailConfig(env);
  if (!cfg) {
    const missing = (['HOSTINGER_MAIL_API_TOKEN'] as const).filter((k) => !env[k]);
    console.warn('dogrulamaMaili mail-not-configured, eksik:', missing.join(','));
    throw new HttpsError('failed-precondition', 'mail-not-configured');
  }

  if (env.EMAIL_LIMITER) {
    const { success } = await env.EMAIL_LIMITER.limit({ key: auth.uid });
    if (!success) throw new HttpsError('resource-exhausted', 'Çok sık istedin. Bir dakika sonra tekrar dene.');
  }

  const link = actionLink(env.APP_URL, await generateVerifyLink(env, auth.email));
  const mail = verificationMail({ name: auth.name, email: auth.email, link, appUrl: env.APP_URL });
  try {
    await sendMail(cfg, { ...mail, to: auth.email }, senderOverride);
  } catch (err) {
    console.error('dogrulamaMaili gönderim', String((err as Error)?.message ?? err));
    throw new HttpsError('unavailable', 'mail-failed');
  }
  return { sent: true };
}

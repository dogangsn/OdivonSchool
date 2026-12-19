/**
 * Mobil uygulama (OdivonSchoolMobile) oturum aktarımı: uygulamada giriş yapmış
 * kullanıcı, uygulama içinde açılan web sayfalarında tekrar giriş yapmasın diye
 * kısa ömürlü bir Firebase custom token alır. Web'deki /mobil-giris sayfası
 * bununla signInWithCustomToken yapar.
 *
 * Token servis hesabının anahtarıyla imzalanır (ek IAM izni gerekmez); yalnızca
 * geçerli bir ID token ile, o kullanıcının kendi uid'i için üretilir.
 */
import type { Env } from './env';
import { HttpsError, type CallableHandler } from './callable';
import { serviceAccount } from './google';
import { bytesToB64url, strToB64url } from './base64';

const AUDIENCE = 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';
/** Firebase en çok 1 saat kabul eder; sayfa hemen kullandığı için kısa tutulur. */
export const CUSTOM_TOKEN_TTL_S = 300;

export function customTokenClaims(email: string, uid: string, nowS: number) {
  return { iss: email, sub: email, aud: AUDIENCE, iat: nowS, exp: nowS + CUSTOM_TOKEN_TTL_S, uid };
}

function pemToPkcs8(pem: string): ArrayBuffer {
  const b64 = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export async function createCustomToken(env: Env, uid: string, now = Date.now()): Promise<string> {
  const sa = serviceAccount(env);
  const header = strToB64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = strToB64url(JSON.stringify(customTokenClaims(sa.client_email, uid, Math.floor(now / 1000))));
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToPkcs8(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`));
  return `${header}.${claims}.${bytesToB64url(sig)}`;
}

/** POST /api/mobilOturum (callable, Authorization: Bearer <ID token>) -> { token }. */
export const mobilOturum: CallableHandler = async ({ auth }, env) => {
  if (!auth?.uid) throw new HttpsError('unauthenticated', 'Önce uygulamada giriş yapın.');
  return { token: await createCustomToken(env, auth.uid) };
};

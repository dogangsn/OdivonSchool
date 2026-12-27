/**
 * Teneffüs Oyunları hibrit kimlik doğrulaması.
 * - Üye kullanıcılar: Firebase ID Token doğrulanır.
 * - Misafir kullanıcılar: env.TENEFFUS_REQUIRE_AUTH !== 'true' iken HMAC-SHA256 imzalı
 *   kısa ömürlü (12 saat) guest token ile katılabilir.
 * - İleride wrangler.jsonc içinde TENEFFUS_REQUIRE_AUTH = "true" yapıldığında
 *   misafir girişi tek noktadan kapanır.
 */
import type { Env } from '../env';
import { verifyIdToken } from '../auth';
import { Firestore } from '../firestore';
import { cleanNickname } from './wordFilter';

export interface TeneffusIdentity {
  uid: string;
  name: string;
  isGuest: boolean;
  role: 'student' | 'teacher' | 'admin' | 'guest';
}

const GUEST_TTL_MS = 12 * 3600 * 1000;

export function isAuthRequired(env: Env): boolean {
  return env.TENEFFUS_REQUIRE_AUTH === 'true';
}

function guestSecret(env: Env): string {
  return env.MAINAPI_SCHOOL_KEY || `teneffus-dev-secret-${env.FIREBASE_PROJECT_ID || 'local'}`;
}

async function hmacSign(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function b64urlEncode(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(b64: string): string {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** Yeni bir imzalı misafir token'ı üretir. */
export async function issueGuestToken(env: Env, rawName?: unknown): Promise<{ guestToken: string; uid: string; name: string }> {
  const name = cleanNickname(rawName);
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const uid = `guest_${rand}`;
  const exp = Date.now() + GUEST_TTL_MS;
  const body = b64urlEncode(JSON.stringify({ uid, name, exp }));
  const sig = await hmacSign(body, guestSecret(env));
  return { guestToken: `${body}.${sig}`, uid, name };
}

/** İmzalı misafir token'ını doğrular. */
export async function verifyGuestToken(token: string, env: Env, now = Date.now()): Promise<TeneffusIdentity | null> {
  if (isAuthRequired(env)) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = await hmacSign(body, guestSecret(env));
  if (sig !== expected) return null;
  try {
    const parsed = JSON.parse(b64urlDecode(body)) as { uid?: string; name?: string; exp?: number };
    if (!parsed.uid || !parsed.uid.startsWith('guest_') || typeof parsed.exp !== 'number' || parsed.exp < now) {
      return null;
    }
    return {
      uid: parsed.uid,
      name: cleanNickname(parsed.name),
      isGuest: true,
      role: 'guest',
    };
  } catch {
    return null;
  }
}

/**
 * WebSocket veya HTTP isteğinden kullanıcı kimliğini çözer.
 * Önce Firebase ID token denenir; yoksa ve misafire izin varsa guestToken doğrulanır.
 */
export async function resolveTeneffusIdentity(
  env: Env,
  opts: { token?: string; guestToken?: string; fallbackName?: string },
): Promise<TeneffusIdentity | null> {
  if (opts.token) {
    const claims = await verifyIdToken(opts.token, env.FIREBASE_PROJECT_ID);
    if (claims) {
      let role: TeneffusIdentity['role'] = 'student';
      let displayName = cleanNickname(claims.name || opts.fallbackName || 'Oyuncu');
      try {
        const doc = await new Firestore(env).get(`users/${claims.uid}`);
        if (doc.exists) {
          if (doc.data.role === 'teacher' || doc.data.role === 'admin') role = doc.data.role;
          if (typeof doc.data.displayName === 'string' && doc.data.displayName.trim()) {
            displayName = doc.data.displayName.trim().slice(0, 24);
          } else if (typeof doc.data.name === 'string' && doc.data.name.trim()) {
            displayName = doc.data.name.trim().slice(0, 24);
          }
        }
      } catch {
        // Firestore erişimi lokal testte yoksa token bilgisiyle devam et.
      }
      return { uid: claims.uid, name: displayName, isGuest: false, role };
    }
  }
  if (opts.guestToken) {
    const guest = await verifyGuestToken(opts.guestToken, env);
    if (guest) {
      if (opts.fallbackName) guest.name = cleanNickname(opts.fallbackName);
      return guest;
    }
  }
  return null;
}

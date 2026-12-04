/**
 * Verifies Firebase Auth ID tokens without firebase-admin:
 * RS256 signature against Google's securetoken JWKS, plus iss/aud/exp/sub.
 * https://firebase.google.com/docs/auth/admin/verify-id-tokens#verify_id_tokens_using_a_third-party_jwt_library
 */
import { b64urlToBytes, decodeJsonPart } from './base64';

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

export interface IdToken {
  uid: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  [claim: string]: unknown;
}

let keyCache: { keys: Map<string, CryptoKey>; expires: number } | null = null;

async function signingKeys(): Promise<Map<string, CryptoKey>> {
  if (keyCache && keyCache.expires > Date.now()) return keyCache.keys;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error(`JWKS ${res.status}`);
  const { keys } = (await res.json()) as { keys: (JsonWebKey & { kid: string })[] };
  const map = new Map<string, CryptoKey>();
  for (const jwk of keys) {
    map.set(
      jwk.kid,
      await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']),
    );
  }
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '')?.[1] ?? 3600);
  keyCache = { keys: map, expires: Date.now() + Math.min(maxAge, 6 * 3600) * 1000 };
  return map;
}

/** Returns the token's claims (uid = sub) or null when it is not a valid token for this project. */
export async function verifyIdToken(token: string, projectId: string, now = Date.now()): Promise<IdToken | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = decodeJsonPart<{ alg?: string; kid?: string }>(parts[0]);
    const claims = decodeJsonPart<Record<string, any>>(parts[1]);
    if (header.alg !== 'RS256' || !header.kid) return null;
    const sec = Math.floor(now / 1000);
    if (claims.aud !== projectId || claims.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) return null;
    if (!(claims.exp > sec - 60) || !(claims.iat <= sec + 300) || !(claims.auth_time <= sec + 300)) return null;
    let key = (await signingKeys()).get(header.kid);
    if (!key) {
      keyCache = null; // keys rotated
      key = (await signingKeys()).get(header.kid);
    }
    if (!key) return null;
    const ok = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      b64urlToBytes(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    return ok ? ({ ...claims, uid: claims.sub } as IdToken) : null;
  } catch {
    return null;
  }
}

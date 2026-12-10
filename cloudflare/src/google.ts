/**
 * OAuth access token for a Google service account (JWT bearer grant),
 * signed with WebCrypto. Used for Firestore REST calls that must bypass
 * security rules (payments, subscription fields).
 */
import type { Env } from './env';
import { bytesToB64url, strToB64url } from './base64';

interface ServiceAccount {
  client_email: string;
  private_key: string;
}

let cached: { token: string; expires: number; email: string } | null = null;

function pemToPkcs8(pem: string): ArrayBuffer {
  const b64 = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export function serviceAccount(env: Env): ServiceAccount {
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw new Error('FIREBASE_SERVICE_ACCOUNT secret is missing');
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT) as ServiceAccount;
  if (!sa.client_email || !sa.private_key) throw new Error('FIREBASE_SERVICE_ACCOUNT is not a service account key');
  return sa;
}

export async function googleAccessToken(env: Env): Promise<string> {
  const sa = serviceAccount(env);
  if (cached && cached.email === sa.client_email && cached.expires > Date.now() + 60_000) return cached.token;

  const now = Math.floor(Date.now() / 1000);
  const header = strToB64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = strToB64url(
    JSON.stringify({
      iss: sa.client_email,
      // datastore: Firestore REST; cloud-platform: Identity Toolkit (doğrulama bağlantısı üretimi).
      scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/cloud-platform',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToPkcs8(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${bytesToB64url(sig)}`,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !json.access_token) throw new Error(`Google token failed: ${res.status} ${json.error ?? ''}`);
  cached = { token: json.access_token, expires: Date.now() + (json.expires_in ?? 3600) * 1000, email: sa.client_email };
  return json.access_token;
}

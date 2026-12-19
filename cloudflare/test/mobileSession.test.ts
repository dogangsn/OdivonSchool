// Mobil oturum aktarımı: custom token biçimi ve imzası, kimliksiz istek reddi.
import { createCustomToken, customTokenClaims, mobilOturum, CUSTOM_TOKEN_TTL_S } from '../src/mobileSession';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import assert from 'node:assert';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const env: any = { FIREBASE_PROJECT_ID: 'p', FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'sa@p.iam', private_key: privateKey }) };
const b64 = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

const c = customTokenClaims('sa@p.iam', 'U1', 1000);
assert.equal(c.iss, 'sa@p.iam');
assert.equal(c.sub, 'sa@p.iam');
assert.equal(c.uid, 'U1');
assert.equal(c.exp - c.iat, CUSTOM_TOKEN_TTL_S);
assert.ok(c.aud.includes('identitytoolkit'));

const token = await createCustomToken(env, 'U1', 2_000_000);
const [h, p, sig] = token.split('.');
assert.deepEqual(b64(h), { alg: 'RS256', typ: 'JWT' });
assert.equal(b64(p).uid, 'U1');
assert.equal(b64(p).iat, 2000);
const v = createVerify('RSA-SHA256');
v.update(`${h}.${p}`);
assert.ok(v.verify(publicKey, Buffer.from(sig, 'base64url')), 'imza servis hesabı anahtarıyla doğrulanmalı');

await assert.rejects(() => mobilOturum({ data: null, auth: null, request: new Request('https://x') }, env, {} as any), /giriş/);
const r = (await mobilOturum({ data: null, auth: { uid: 'U2' }, request: new Request('https://x') }, env, {} as any)) as { token: string };
assert.equal(b64(r.token.split('.')[1]).uid, 'U2');
console.log('mobileSession ok');

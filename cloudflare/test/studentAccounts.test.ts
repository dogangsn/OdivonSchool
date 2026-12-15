// Öğretmen: öğrenci şifresi sıfırlama ve veliye bilgi / veli hesabı (sahte Google API'leri).
import { ogrenciSifre, veliBilgi, setParentMailSender } from '../src/studentAccounts';
import { parentInfoMail } from '../src/mailTemplates';
import { toFields } from '../src/firestore';
import { generateKeyPairSync } from 'node:crypto';
import assert from 'node:assert';

const { privateKey: saPem } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const env: any = {
  FIREBASE_PROJECT_ID: 'p', APP_URL: 'https://school.odivon.com',
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'sa@x', private_key: saPem }),
  HOSTINGER_MAIL_API_TOKEN: 't', HOSTINGER_MAILBOX_RESOURCE_ID: 'AC1',
};
const docs: Record<string, any> = {
  'classes/c1': { teacherId: 'T', name: '3-B', grade: 3 },
  'classes/c1/accounts/s1': { uid: 's1', name: 'Ayşe Yılmaz', username: 'ayse.k7m2', details: { studentNo: '12' } },
  'users/T': { displayName: 'Elif Hoca', role: 'teacher' },
};
const authUsers: Record<string, any> = { s1: { localId: 's1', email: 'ayse.k7m2@ogrenci.odivonschool.firebaseapp.com' } };
const calls: { path: string; body: any }[] = [];
let commits: any[] = [];

(globalThis as any).fetch = async (url: string, init: any = {}) => {
  url = String(url);
  let body: any = null; try { body = init.body ? JSON.parse(init.body) : null; } catch { body = init.body; }
  if (url.includes('oauth2')) return Response.json({ access_token: 'AT', expires_in: 3600 });
  if (url.includes('identitytoolkit')) {
    const path = url.split('/projects/p/')[1];
    calls.push({ path, body });
    if (path === 'accounts:lookup') {
      const u = body.localId ? authUsers[body.localId[0]] : Object.values(authUsers).find((x: any) => x.email === body.email[0]);
      return Response.json(u ? { users: [u] } : {});
    }
    if (path === 'accounts:update') return Response.json({ localId: body.localId });
    if (path === 'accounts') { authUsers['P1'] = { localId: 'P1', email: body.email }; return Response.json({ localId: 'P1' }); }
    if (path === 'accounts:sendOobCode') return Response.json({ oobLink: 'https://p.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=RC&apiKey=k' });
  }
  if (url.includes('firestore.googleapis.com')) {
    if (url.endsWith(':commit')) { commits.push(body.writes); return Response.json({}); }
    const path = url.split('/documents/')[1];
    const d = docs[path];
    return d ? Response.json({ fields: toFields(d), updateTime: '2026-01-01T00:00:00Z' }) : new Response('', { status: 404 });
  }
  return new Response('', { status: 404 });
};
const code = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e: any) { return e.code ?? e.message; } };
const req = (data: any, uid: string | null) => ({ data, auth: uid ? { uid } : null, request: new Request('https://x') }) as any;

// --- yetki
assert.equal(await code(ogrenciSifre(req({ classId: 'c1', studentUid: 's1' }, null), env)), 'unauthenticated');
assert.equal(await code(ogrenciSifre(req({ classId: 'c1', studentUid: 's1' }, 'X'), env)), 'permission-denied');
assert.equal(await code(ogrenciSifre(req({ classId: 'c1', studentUid: 's9' }, 'T'), env)), 'failed-precondition');
assert.equal(await code(ogrenciSifre(req({ classId: '../x', studentUid: 's1' }, 'T'), env)), 'invalid-argument');

// --- şifre sıfırlama
const r = await ogrenciSifre(req({ classId: 'c1', studentUid: 's1' }, 'T'), env);
assert.match(r.password, /^[a-z]+\d{2}$/);
assert.equal(r.username, 'ayse.k7m2');
assert.deepEqual(calls.find((c) => c.path === 'accounts:update')!.body, { localId: 's1', password: r.password });

// e-postalı (öğretmenin açmadığı türden) hesap sıfırlanmaz
authUsers.s1.email = 'ayse@gmail.com';
assert.equal(await code(ogrenciSifre(req({ classId: 'c1', studentUid: 's1' }, 'T'), env)), 'failed-precondition');
authUsers.s1.email = 'ayse.k7m2@ogrenci.odivonschool.firebaseapp.com';

// --- veliye bilgi + veli hesabı
const sent: any[] = [];
setParentMailSender(async (_cfg, msg) => { sent.push(msg); });
assert.equal(await code(veliBilgi(req({ classId: 'c1', studentUid: 's1', parentEmail: 'bozuk' }, 'T'), env)), 'invalid-argument');

commits = [];
const v = await veliBilgi(req({ classId: 'c1', studentUid: 's1', parentEmail: 'Veli@Ornek.com', parentName: 'Fatma Yılmaz', password: 'kedi47', createAccount: true }, 'T'), env);
assert.deepEqual(v, { mailed: true, parentAccount: 'created' });
assert.equal(calls.find((c) => c.path === 'accounts')!.body.email, 'veli@ornek.com');
const names = commits.flat().map((w: any) => w.update.name.split('/documents/')[1]);
assert.ok(names.includes('users/P1') && names.includes('users/s1/parents/P1') && names.includes('users/P1/children/s1'), names.join());
const parentDoc = commits.flat().find((w: any) => w.update.name.endsWith('users/P1'));
assert.equal(parentDoc.update.fields.role.stringValue, 'parent');
assert.equal(sent[0].to, 'veli@ornek.com');
assert.ok(sent[0].html.includes('kedi47') && sent[0].html.includes('ayse.k7m2'));
assert.ok(sent[0].html.includes('mode=resetPassword&amp;oobCode=RC'), 'şifre belirleme bağlantısı');

// yalnız bilgi (hesap yok), mail yapılandırılmamış
const v2 = await veliBilgi(req({ classId: 'c1', studentUid: 's1', parentEmail: 'a@b.com' }, 'T'), { ...env, HOSTINGER_MAIL_API_TOKEN: '' });
assert.deepEqual(v2, { mailed: false, parentAccount: 'skipped', mailError: 'mail-not-configured' });

// başka rolde e-posta: bağlanmaz
docs['users/P1'] = { role: 'teacher' };
const v3 = await veliBilgi(req({ classId: 'c1', studentUid: 's1', parentEmail: 'veli@ornek.com', createAccount: true }, 'T'), env);
assert.equal(v3.parentAccount, 'other-role');

// şablon kaçışlama
assert.ok(parentInfoMail({ appUrl: 'https://s', studentName: '<b>', username: 'u', parentEmail: 'a@b.c', parentAccount: 'skipped' }).html.includes('&lt;b&gt;'));
setParentMailSender(undefined);
console.log('studentAccounts tests ok');

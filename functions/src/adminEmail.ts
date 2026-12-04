import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { MAIL_COLLECTION } from './teacherWeekly';
import { defaultAppUrl } from './notifyLogic';

/**
 * Admin-only e-mail verification tools for the admin panel
 * (OdivonSchoolAdmin › Kullanıcılar). `emailVerified` lives on the Firebase
 * Auth account, which the panel cannot reach with Firestore rules, so these
 * callables use the Admin SDK on its behalf.
 */

async function assertIsAdmin(uid: string | undefined) {
  if (!uid) throw new HttpsError('unauthenticated', 'Giriş yapmanız gerekiyor.');
  const callerDoc = await admin.firestore().doc(`users/${uid}`).get();
  if (callerDoc.data()?.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Bu işlem için yönetici yetkisi gerekiyor.');
  }
}

async function forEachAuthUser(fn: (u: admin.auth.UserRecord) => void | Promise<void>) {
  let pageToken: string | undefined;
  do {
    const page = await admin.auth().listUsers(1000, pageToken);
    for (const u of page.users) await fn(u);
    pageToken = page.pageToken;
  } while (pageToken);
}

function authError(err: unknown): never {
  const code = (err as { code?: string }).code;
  if (code === 'auth/user-not-found') throw new HttpsError('not-found', 'Bu kullanıcının giriş hesabı bulunamadı.');
  throw new HttpsError('internal', (err as Error)?.message || 'İşlem başarısız.');
}

/** Returns `{ [uid]: emailVerified }` for every Auth account. */
export const adminEmailStatus = onCall(async (request) => {
  await assertIsAdmin(request.auth?.uid);
  const verified: Record<string, boolean> = {};
  await forEachAuthUser((u) => {
    verified[u.uid] = u.emailVerified;
  });
  return { verified };
});

/** Marks one account's e-mail as verified (or not). */
export const adminSetEmailVerified = onCall(async (request) => {
  await assertIsAdmin(request.auth?.uid);
  const { uid, verified } = (request.data ?? {}) as { uid?: string; verified?: boolean };
  if (!uid || typeof uid !== 'string' || typeof verified !== 'boolean') {
    throw new HttpsError('invalid-argument', 'uid ve verified (true/false) gerekli.');
  }
  try {
    await admin.auth().updateUser(uid, { emailVerified: verified });
  } catch (err) {
    authError(err);
  }
  return { ok: true };
});

/** Marks every not-yet-verified account as verified. Returns how many changed. */
export const adminVerifyAllEmails = onCall({ timeoutSeconds: 540 }, async (request) => {
  await assertIsAdmin(request.auth?.uid);
  const pending: string[] = [];
  await forEachAuthUser((u) => {
    if (!u.emailVerified) pending.push(u.uid);
  });
  let updated = 0;
  let failed = 0;
  const BATCH = 10; // stay well under Auth's per-second write quota
  for (let i = 0; i < pending.length; i += BATCH) {
    const results = await Promise.allSettled(
      pending.slice(i, i + BATCH).map((uid) => admin.auth().updateUser(uid, { emailVerified: true })),
    );
    for (const r of results) r.status === 'fulfilled' ? updated++ : failed++;
  }
  return { updated, failed, uids: pending };
});

/**
 * Sends a fresh verification link to the user's address through the
 * "Trigger Email from Firestore" extension (same `mail` collection as the
 * weekly teacher report).
 */
export const adminSendVerificationEmail = onCall(async (request) => {
  await assertIsAdmin(request.auth?.uid);
  const { uid } = (request.data ?? {}) as { uid?: string };
  if (!uid || typeof uid !== 'string') throw new HttpsError('invalid-argument', 'uid gerekli.');
  let user: admin.auth.UserRecord;
  try {
    user = await admin.auth().getUser(uid);
  } catch (err) {
    authError(err);
  }
  if (!user.email) throw new HttpsError('failed-precondition', 'Bu hesabın e-posta adresi yok.');
  if (user.emailVerified) throw new HttpsError('failed-precondition', 'Bu e-posta zaten doğrulanmış.');
  const appUrl = defaultAppUrl();
  const link = await admin.auth().generateEmailVerificationLink(user.email, { url: `${appUrl}/eposta-dogrula` });
  const name = user.displayName || '';
  await admin.firestore().collection(MAIL_COLLECTION).add({
    to: user.email,
    message: {
      subject: 'Odivon School: e-posta adresinizi doğrulayın',
      text: `Merhaba ${name},\n\nHesabınızı kullanmaya devam etmek için e-posta adresinizi doğrulayın:\n${link}\n\nOdivon School`,
      html: `<p>Merhaba ${name.replace(/[<>&]/g, '')},</p><p>Hesabınızı kullanmaya devam etmek için e-posta adresinizi doğrulayın:</p><p><a href="${link}">E-postamı doğrula</a></p><p>Odivon School</p>`,
    },
    kind: 'emailVerification',
    uid,
    createdAt: Date.now(),
  });
  return { ok: true, email: user.email };
});

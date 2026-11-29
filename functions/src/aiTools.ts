import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import * as admin from 'firebase-admin';
import { callGemini, geminiApiKey } from './aiProvider';
import {
  AiFeature,
  MAX_TEACHER_COUNT,
  buildTeacherPrompt,
  extractJson,
  limitFor,
  parseAiQuestions,
  quotaDay,
  tierOf,
} from './aiLogic';

/**
 * Yapay zekâ özellikleri (Gemini, sunucuda; anahtar istemciye gitmez).
 * Her özellik için kullanıcı başına günlük kota: aiUsage/{uid}.
 * Blaze planı + GEMINI_API_KEY secret gerekir (functions/README.md).
 */

const OPTS = { secrets: [geminiApiKey], maxInstances: 10, timeoutSeconds: 120, memory: '512MiB' as const };

async function caller(uid: string) {
  const snap = await admin.firestore().doc(`users/${uid}`).get();
  return snap.data();
}

/** Counts one use; throws resource-exhausted when today's limit is used up. */
export async function consumeQuota(uid: string, user: Record<string, any> | undefined, feature: AiFeature, amount = 1): Promise<{ used: number; limit: number }> {
  const now = Date.now();
  const limit = limitFor(feature, tierOf(user, now));
  if (limit <= 0) throw new HttpsError('permission-denied', 'Bu özellik paketinizde yok.');
  const day = quotaDay(now);
  const ref = admin.firestore().doc(`aiUsage/${uid}`);
  return admin.firestore().runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() ?? {};
    const counts: Record<string, number> = d.day === day ? { ...(d.counts ?? {}) } : {};
    const used = (counts[feature] ?? 0) + amount;
    if (used > limit) {
      throw new HttpsError('resource-exhausted', `Bugünkü hakkın doldu (${limit}). Yarın yenilenir.`);
    }
    counts[feature] = used;
    tx.set(ref, { day, counts, updatedAt: now });
    return { used, limit };
  });
}

interface TeacherAiRequest {
  categoryId: string;
  grade: number;
  outcomeCode?: string | null;
  count?: number;
  difficulty?: number | null;
  sourceText?: string | null;
  questionStyle?: 'standard' | 'yeni-nesil';
}

/** Öğretmen: konu/kazanım ya da yapıştırılan metinden soru taslakları. Kaydetmez; öğretmen seçip bankasına ekler. */
export const teacherAiQuestions = onCall(OPTS, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Giriş yapmanız gerekiyor.');
  const uid = request.auth.uid;
  const user = await caller(uid);
  if (user?.role !== 'teacher' && user?.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Bu özellik öğretmenler içindir.');
  }
  const data = (request.data ?? {}) as TeacherAiRequest;
  if (!data.categoryId || typeof data.categoryId !== 'string') throw new HttpsError('invalid-argument', 'Konu seçin.');
  const count = Math.max(1, Math.min(MAX_TEACHER_COUNT, Math.round(Number(data.count) || 5)));

  const catSnap = await admin.firestore().doc(`categories/${data.categoryId}`).get();
  if (!catSnap.exists) throw new HttpsError('not-found', 'Konu bulunamadı.');
  const cat = catSnap.data() as { level: string; subject: string; topic: string; outcomes?: { code: string; text: string }[] };
  const outcome = data.outcomeCode ? cat.outcomes?.find((o) => o.code === data.outcomeCode) ?? null : null;

  const quota = await consumeQuota(uid, user, 'teacherQuestions', count);
  const prompt = buildTeacherPrompt({
    grade: Number(data.grade) || 0,
    level: cat.level,
    subject: cat.subject,
    topic: cat.topic,
    outcome,
    count,
    difficulty: data.difficulty ?? null,
    sourceText: typeof data.sourceText === 'string' ? data.sourceText : null,
    questionStyle: data.questionStyle === 'yeni-nesil' ? 'yeni-nesil' : 'standard',
  });

  let questions = [] as ReturnType<typeof parseAiQuestions>;
  for (let attempt = 0; attempt < 2 && !questions.length; attempt++) {
    try {
      questions = parseAiQuestions(extractJson(await callGemini([{ text: prompt }], { json: true, temperature: 0.8 })), count);
    } catch (err) {
      logger.warn('teacherAiQuestions: bad reply', { attempt, err: String(err) });
    }
  }
  if (!questions.length) throw new HttpsError('unavailable', 'Yapay zekâ şu an soru üretemedi. Biraz sonra tekrar deneyin.');
  return { questions, used: quota.used, limit: quota.limit };
});

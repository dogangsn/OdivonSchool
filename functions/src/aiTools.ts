import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import * as admin from 'firebase-admin';
import { callGemini, geminiApiKey } from './aiProvider';
import {
  AiFeature,
  OdiContext,
  OdiTurn,
  buildOdiPrompt,
  buildPhotoPrompt,
  cleanOdiReply,
  parsePhotoSolution,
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
  const [snap, seat] = await Promise.all([
    admin.firestore().doc(`users/${uid}`).get(),
    admin.firestore().doc(`schoolSeats/${uid}`).get(),
  ]);
  const user = snap.data();
  // Okul lisansı counts like a personal Pro subscription.
  return user && seat.exists ? { ...user, schoolLicense: seat.data() } : user;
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

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

/** Client context → bounded OdiContext (never trust sizes from the browser). */
function odiContext(raw: any, user: Record<string, any> | undefined): OdiContext {
  const q = raw?.question;
  const options = Array.isArray(q?.options) ? q.options.slice(0, 4).map((o: unknown) => str(o, 300)) : [];
  const ci = Number(q?.correctIndex);
  const pi = Number(raw?.pickedIndex);
  return {
    grade: typeof user?.grade === 'number' ? user.grade : null,
    subject: str(raw?.subject, 60) || undefined,
    topic: str(raw?.topic, 120) || undefined,
    question:
      q && str(q.prompt, 1500) && options.length >= 2
        ? {
            prompt: str(q.prompt, 1500),
            options,
            correctIndex: Number.isInteger(ci) && ci >= 0 && ci < options.length ? ci : null,
            explanation: str(q.explanation, 1000) || null,
          }
        : null,
    pickedIndex: Number.isInteger(pi) && pi >= 0 && pi < 4 ? pi : null,
    notes: str(raw?.notes, 2500) || null,
  };
}

/** "Odi": Sokratik yapay zekâ öğretmen. Konuşmalar saklanmaz. */
export const askOdi = onCall(OPTS, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Giriş yapmanız gerekiyor.');
  const uid = request.auth.uid;
  const user = await caller(uid);
  if (user?.role === 'parent') throw new HttpsError('permission-denied', 'Odi öğrenciler ve öğretmenler içindir.');
  const message = str(request.data?.message, 1000).trim();
  if (!message) throw new HttpsError('invalid-argument', 'Bir soru yaz.');
  const history: OdiTurn[] = (Array.isArray(request.data?.history) ? request.data.history : [])
    .slice(-12)
    .map((t: any) => ({ role: t?.role === 'odi' ? 'odi' : 'student', text: str(t?.text, 800) }))
    .filter((t: OdiTurn) => t.text);

  const quota = await consumeQuota(uid, user, 'odi');
  const prompt = buildOdiPrompt(odiContext(request.data?.context, user), history, message);
  try {
    const reply = cleanOdiReply(await callGemini([{ text: prompt }], { temperature: 0.6, maxTokens: 700 }));
    return { reply, used: quota.used, limit: quota.limit };
  } catch (err) {
    logger.warn('askOdi failed', { err: String(err) });
    throw new HttpsError('unavailable', 'Odi şu an cevap veremiyor. Biraz sonra tekrar dene.');
  }
});

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BASE64 = 1_400_000; // ~1 MB image after client-side resize

/** Fotoğrafını çek, soruyu çözsün: ipucu + adım adım çözüm. Fotoğraf saklanmaz. */
export const solvePhoto = onCall(OPTS, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Giriş yapmanız gerekiyor.');
  const uid = request.auth.uid;
  const user = await caller(uid);
  const mimeType = str(request.data?.mimeType, 40);
  const data = str(request.data?.image, MAX_PHOTO_BASE64 + 1);
  if (!PHOTO_TYPES.includes(mimeType) || !data || data.length > MAX_PHOTO_BASE64 || !/^[A-Za-z0-9+/=]+$/.test(data.slice(0, 200))) {
    throw new HttpsError('invalid-argument', 'Fotoğraf okunamadı. Daha küçük bir JPG/PNG dene.');
  }
  const quota = await consumeQuota(uid, user, 'photo');
  const prompt = buildPhotoPrompt(typeof user?.grade === 'number' ? user.grade : null, request.data?.hintOnly === true);
  try {
    const raw = await callGemini([{ inlineData: { mimeType, data } }, { text: prompt }], { json: true, temperature: 0.2, maxTokens: 2500 });
    return { solution: parsePhotoSolution(extractJson(raw)), used: quota.used, limit: quota.limit };
  } catch (err) {
    logger.warn('solvePhoto failed', { err: String(err) });
    throw new HttpsError('unavailable', 'Soru şu an çözülemedi. Biraz sonra tekrar dene.');
  }
});

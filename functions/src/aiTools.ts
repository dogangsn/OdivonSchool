import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import * as admin from 'firebase-admin';
import { callGemini, geminiApiKey } from './aiProvider';
import {
  AiFeature,
  OdiContext,
  OdiTurn,
  buildOdiPrompt,
  buildPageSummaryPrompt,
  buildPhotoPrompt,
  cleanOdiReply,
  cleanPageSummary,
  parsePhotoSolution,
  MAX_TEACHER_COUNT,
  buildTeacherPrompt,
  extractJson,
  limitFor,
  parseAiQuestions,
  quotaDay,
  tierOf,
  ASSISTANT_TASKS,
  AssistantTask,
  buildAssistantPrompt,
  cleanAssistantText,
  parseDeckDraft,
  parseWrittenDraft,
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

/** Our own copy of the MEB books as page images (see scripts/kutuphane-sayfalar.py). */
const LIBRARY_PAGES_URL = 'https://odivon-kitap.web.app';
const PAGE_IMAGE_TYPES: Record<string, string> = { webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
let pageIndex: { at: number; data: Record<string, { pages: number; ext: string }> } | null = null;

async function libraryPageIndex(): Promise<Record<string, { pages: number; ext: string }>> {
  if (pageIndex && Date.now() - pageIndex.at < 10 * 60 * 1000) return pageIndex.data;
  const res = await fetch(`${LIBRARY_PAGES_URL}/index.json`);
  if (!res.ok) throw new Error(`index.json ${res.status}`);
  pageIndex = { at: Date.now(), data: (await res.json()) as Record<string, { pages: number; ext: string }> };
  return pageIndex.data;
}

/** The page image from our kitap site, as base64 for Gemini (null when this book/page is not there). */
async function libraryPageImage(bookId: number, page: number): Promise<{ mimeType: string; data: string } | null> {
  const info = (await libraryPageIndex())[String(bookId)];
  if (!info?.pages || page > info.pages) return null;
  const mimeType = PAGE_IMAGE_TYPES[String(info.ext).toLowerCase()];
  if (!mimeType) return null;
  const res = await fetch(`${LIBRARY_PAGES_URL}/${bookId}/${page}.${info.ext}`);
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length || buf.length > 6_000_000) return null;
  return { mimeType, data: buf.toString('base64') };
}

/**
 * Kütüphane: ders kitabının bir sayfasını yapay zekâyla özetler.
 * Sayfa görseli sunucuda kendi kitap sitemizden alınır; kitap yalnızca PDF
 * olarak açılabiliyorsa istemci pdf.js ile çıkardığı metni gönderir.
 * Özet kaydedilmez; öğrenci düzenleyip kendi özetlerine kaydeder.
 */
export const summarizeBookPage = onCall(OPTS, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Giriş yapmanız gerekiyor.');
  const uid = request.auth.uid;
  const bookId = Number(request.data?.bookId);
  const page = Number(request.data?.page);
  if (!Number.isInteger(bookId) || bookId <= 0 || !Number.isInteger(page) || page < 1 || page > 2000) {
    throw new HttpsError('invalid-argument', 'Sayfa bulunamadı.');
  }
  const pageText = str(request.data?.text, 20000).replace(/\s+/g, ' ').trim();
  const user = await caller(uid);

  let image: { mimeType: string; data: string } | null = null;
  if (pageText.length < 40) {
    try {
      image = await libraryPageImage(bookId, page);
    } catch (err) {
      logger.warn('summarizeBookPage: page image failed', { bookId, page, err: String(err) });
    }
    if (!image) throw new HttpsError('failed-precondition', 'Bu sayfa okunamadı. Başka bir sayfada dene.');
  }

  const quota = await consumeQuota(uid, user, 'pageSummary');
  const prompt = buildPageSummaryPrompt({
    grade: Number(request.data?.grade) || (typeof user?.grade === 'number' ? user.grade : null),
    subject: str(request.data?.subject, 60),
    title: str(request.data?.title, 120),
    page,
    pageText: image ? null : pageText,
  });
  try {
    const parts = image ? [{ inlineData: image }, { text: prompt }] : [{ text: prompt }];
    const summary = cleanPageSummary(await callGemini(parts, { temperature: 0.3, maxTokens: 900 }));
    return { summary, used: quota.used, limit: quota.limit };
  } catch (err) {
    logger.warn('summarizeBookPage failed', { bookId, page, err: String(err) });
    throw new HttpsError('unavailable', 'Özet şu an çıkarılamadı. Biraz sonra tekrar dene.');
  }
});

/** Öğretmen asistanı: ders planı, yazılı soruları, sunum taslağı, veli mesajı, rubrik, etkinlik, serbest soru. Kaydetmez. */
export const teacherAssistant = onCall(OPTS, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Giriş yapmanız gerekiyor.');
  const uid = request.auth.uid;
  const user = await caller(uid);
  if (user?.role !== 'teacher' && user?.role !== 'admin') throw new HttpsError('permission-denied', 'Asistan öğretmenler içindir.');
  const d = request.data ?? {};
  const task = (ASSISTANT_TASKS as string[]).includes(d.task) ? (d.task as AssistantTask) : 'chat';
  const grade = Number.isInteger(d.grade) && d.grade >= 1 && d.grade <= 12 ? d.grade : null;
  const input = {
    task,
    grade,
    subject: str(d.subject, 60),
    topic: str(d.topic, 200),
    details: str(d.details, 2000),
    minutes: Number(d.minutes) || null,
    count: Number(d.count) || null,
  };
  if (task === 'chat' && !input.details.trim()) throw new HttpsError('invalid-argument', 'Bir soru yazın.');
  const quota = await consumeQuota(uid, user, 'teacherAssistant');
  const prompt = buildAssistantPrompt(input);
  try {
    if (task === 'written' || task === 'deck') {
      const raw = await callGemini([{ text: prompt }], { temperature: 0.6, maxTokens: 3000, json: true });
      const json = extractJson(raw);
      const out = task === 'written' ? { written: parseWrittenDraft(json) } : { deck: parseDeckDraft(json) };
      return { task, ...out, used: quota.used, limit: quota.limit };
    }
    const text = cleanAssistantText(await callGemini([{ text: prompt }], { temperature: 0.7, maxTokens: 2000 }));
    return { task, text, used: quota.used, limit: quota.limit };
  } catch (err) {
    logger.warn('teacherAssistant failed', { task, err: String(err) });
    throw new HttpsError('unavailable', 'Asistan şu an cevap veremiyor. Biraz sonra tekrar deneyin.');
  }
});

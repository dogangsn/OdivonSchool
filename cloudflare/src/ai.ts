/**
 * Yapay zekâ callable uçları (Cloudflare Workers üzerinde, Blaze gerektirmez):
 * - /api/askOdi
 * - /api/solvePhoto
 * - /api/teacherAiQuestions
 * - /api/summarizeBookPage
 * - /api/teacherAssistant
 *
 * Günlük kota Firestore `aiUsage/{uid}` belgesinde optimistic concurrency
 * (`ifUpdateTime`) ile tutulur. Gemini API anahtarı `env.GEMINI_API_KEY`
 * secret'ından okunur.
 */
import type { Env } from './env';
import { HttpsError, type CallableHandler } from './callable';
import { Firestore } from './firestore';
import { bytesToBase64 } from './base64';
import {
  ASSISTANT_TASKS,
  MAX_TEACHER_COUNT,
  buildAssistantPrompt,
  buildOdiPrompt,
  buildPageSummaryPrompt,
  buildPhotoPrompt,
  buildTeacherPrompt,
  cleanAssistantText,
  cleanOdiReply,
  cleanPageSummary,
  extractJson,
  limitFor,
  parseAiQuestions,
  parseDeckDraft,
  parsePhotoSolution,
  parseWrittenDraft,
  quotaDay,
  tierOf,
  type AiFeature,
  type AssistantTask,
  type OdiContext,
  type OdiTurn,
} from './aiLogic';

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const LIBRARY_PAGES_URL = 'https://odivon-kitap.web.app';
const PAGE_IMAGE_TYPES: Record<string, string> = { webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BASE64 = 1_400_000;

type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

let pageIndexCache: { at: number; data: Record<string, { pages: number; ext: string }> } | null = null;

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : '';
}

function requireGeminiKey(env: Env): string {
  const key = env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new HttpsError('failed-precondition', 'Yapay zekâ servisi henüz yapılandırılmamış.');
  }
  return key;
}

async function checkRateLimit(uid: string, env: Env): Promise<void> {
  if (!env.AI_LIMITER) return;
  const { success } = await env.AI_LIMITER.limit({ key: `ai:${uid}` });
  if (!success) {
    throw new HttpsError('resource-exhausted', 'Çok hızlı istek gönderdin. Birkaç saniye sonra tekrar dene.');
  }
}

async function callGemini(
  env: Env,
  parts: GeminiPart[],
  opts: { json?: boolean; temperature?: number; maxTokens?: number } = {},
): Promise<string> {
  const apiKey = requireGeminiKey(env);
  const model = env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: opts.temperature ?? 0.7,
        maxOutputTokens: opts.maxTokens ?? 4096,
        ...(opts.json ? { responseMimeType: 'application/json' } : {}),
      },
      safetySettings: [
        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
      ],
    }),
  });
  if (!response.ok) {
    throw new Error(`Gemini API error (${response.status}): ${(await response.text()).slice(0, 300)}`);
  }
  const data = (await response.json()) as any;
  const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p: any) => p?.text ?? '').join('');
  if (!text) throw new Error('Gemini API returned no text content');
  return text;
}

async function loadCaller(db: Firestore, uid: string): Promise<Record<string, any> | undefined> {
  const [userSnap, seatSnap] = await Promise.all([db.get(`users/${uid}`), db.get(`schoolSeats/${uid}`)]);
  if (!userSnap.exists) return undefined;
  return seatSnap.exists ? { ...userSnap.data, schoolLicense: seatSnap.data } : userSnap.data;
}

export async function consumeAiQuota(
  db: Firestore,
  uid: string,
  user: Record<string, any> | undefined,
  feature: AiFeature,
  amount = 1,
): Promise<{ used: number; limit: number }> {
  const now = Date.now();
  const limit = limitFor(feature, tierOf(user, now));
  if (limit <= 0) throw new HttpsError('permission-denied', 'Bu özellik paketinizde yok.');
  const day = quotaDay(now);
  const path = `aiUsage/${uid}`;

  for (let attempt = 0; attempt < 4; attempt++) {
    const snap = await db.get(path);
    const d = snap.exists ? snap.data : {};
    const counts: Record<string, number> = d.day === day ? { ...(d.counts ?? {}) } : {};
    const used = (counts[feature] ?? 0) + amount;
    if (used > limit) {
      throw new HttpsError('resource-exhausted', `Bugünkü hakkın doldu (${limit}). Yarın yenilenir.`);
    }
    counts[feature] = used;
    const ok = await db.commit([
      { set: path, data: { day, counts, updatedAt: now }, ifUpdateTime: snap.updateTime },
    ]);
    if (ok) return { used, limit };
  }
  throw new HttpsError('unavailable', 'Kota güncellenemedi. Lütfen tekrar dene.');
}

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
export const askOdi: CallableHandler = async (req, env) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Giriş yapmanız gerekiyor.');
  requireGeminiKey(env);
  await checkRateLimit(req.auth.uid, env);

  const db = new Firestore(env);
  const user = await loadCaller(db, req.auth.uid);
  if (user?.role === 'parent') throw new HttpsError('permission-denied', 'Odi öğrenciler ve öğretmenler içindir.');

  const message = str(req.data?.message, 1000).trim();
  if (!message) throw new HttpsError('invalid-argument', 'Bir soru yaz.');
  const history: OdiTurn[] = (Array.isArray(req.data?.history) ? req.data.history : [])
    .slice(-12)
    .map((t: any) => ({ role: t?.role === 'odi' ? 'odi' : 'student', text: str(t?.text, 800) }))
    .filter((t: OdiTurn) => t.text);

  const quota = await consumeAiQuota(db, req.auth.uid, user, 'odi');
  const prompt = buildOdiPrompt(odiContext(req.data?.context, user), history, message);
  try {
    const reply = cleanOdiReply(await callGemini(env, [{ text: prompt }], { temperature: 0.6, maxTokens: 700 }));
    return { reply, used: quota.used, limit: quota.limit };
  } catch (err) {
    console.warn('askOdi failed', String(err));
    throw new HttpsError('unavailable', 'Odi şu an cevap veremiyor. Biraz sonra tekrar dene.');
  }
};

/** Fotoğraftan soru çözme: ipucu + adım adım çözüm. Fotoğraf saklanmaz. */
export const solvePhoto: CallableHandler = async (req, env) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Giriş yapmanız gerekiyor.');
  requireGeminiKey(env);
  await checkRateLimit(req.auth.uid, env);

  const mimeType = str(req.data?.mimeType, 40);
  const data = str(req.data?.image, MAX_PHOTO_BASE64 + 1);
  if (!PHOTO_TYPES.includes(mimeType) || !data || data.length > MAX_PHOTO_BASE64 || !/^[A-Za-z0-9+/=]+$/.test(data.slice(0, 200))) {
    throw new HttpsError('invalid-argument', 'Fotoğraf okunamadı. Daha küçük bir JPG/PNG dene.');
  }

  const db = new Firestore(env);
  const user = await loadCaller(db, req.auth.uid);
  const quota = await consumeAiQuota(db, req.auth.uid, user, 'photo');
  const prompt = buildPhotoPrompt(typeof user?.grade === 'number' ? user.grade : null, req.data?.hintOnly === true);
  try {
    const raw = await callGemini(env, [{ inlineData: { mimeType, data } }, { text: prompt }], {
      json: true,
      temperature: 0.2,
      maxTokens: 2500,
    });
    return { solution: parsePhotoSolution(extractJson(raw)), used: quota.used, limit: quota.limit };
  } catch (err) {
    console.warn('solvePhoto failed', String(err));
    throw new HttpsError('unavailable', 'Soru şu an çözülemedi. Biraz sonra tekrar dene.');
  }
};

/** Öğretmen: konu/kazanım ya da yapıştırılan metinden soru taslakları. */
export const teacherAiQuestions: CallableHandler = async (req, env) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Giriş yapmanız gerekiyor.');
  requireGeminiKey(env);
  await checkRateLimit(req.auth.uid, env);

  const db = new Firestore(env);
  const user = await loadCaller(db, req.auth.uid);
  if (user?.role !== 'teacher' && user?.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Bu özellik öğretmenler içindir.');
  }
  const d = req.data ?? {};
  if (!d.categoryId || typeof d.categoryId !== 'string') throw new HttpsError('invalid-argument', 'Konu seçin.');
  const count = Math.max(1, Math.min(MAX_TEACHER_COUNT, Math.round(Number(d.count) || 5)));

  const catSnap = await db.get(`categories/${d.categoryId}`);
  if (!catSnap.exists) throw new HttpsError('not-found', 'Konu bulunamadı.');
  const cat = catSnap.data as { level: string; subject: string; topic: string; outcomes?: { code: string; text: string }[] };
  const outcome = d.outcomeCode ? cat.outcomes?.find((o) => o.code === d.outcomeCode) ?? null : null;

  const quota = await consumeAiQuota(db, req.auth.uid, user, 'teacherQuestions', count);
  const prompt = buildTeacherPrompt({
    grade: Number(d.grade) || 0,
    level: cat.level,
    subject: cat.subject,
    topic: cat.topic,
    outcome,
    count,
    difficulty: d.difficulty ?? null,
    sourceText: typeof d.sourceText === 'string' ? d.sourceText : null,
    questionStyle: d.questionStyle === 'yeni-nesil' ? 'yeni-nesil' : 'standard',
  });

  let questions = [] as ReturnType<typeof parseAiQuestions>;
  for (let attempt = 0; attempt < 2 && !questions.length; attempt++) {
    try {
      const raw = await callGemini(env, [{ text: prompt }], { json: true, temperature: 0.8 });
      questions = parseAiQuestions(extractJson(raw), count);
    } catch (err) {
      console.warn('teacherAiQuestions: bad reply', { attempt, err: String(err) });
    }
  }
  if (!questions.length) {
    throw new HttpsError('unavailable', 'Yapay zekâ şu an soru üretemedi. Biraz sonra tekrar deneyin.');
  }
  return { questions, used: quota.used, limit: quota.limit };
};

async function libraryPageIndex(): Promise<Record<string, { pages: number; ext: string }>> {
  if (pageIndexCache && Date.now() - pageIndexCache.at < 10 * 60 * 1000) return pageIndexCache.data;
  const res = await fetch(`${LIBRARY_PAGES_URL}/index.json`);
  if (!res.ok) throw new Error(`index.json ${res.status}`);
  pageIndexCache = { at: Date.now(), data: (await res.json()) as Record<string, { pages: number; ext: string }> };
  return pageIndexCache.data;
}

async function libraryPageImage(bookId: number, page: number): Promise<{ mimeType: string; data: string } | null> {
  const info = (await libraryPageIndex())[String(bookId)];
  if (!info?.pages || page > info.pages) return null;
  const mimeType = PAGE_IMAGE_TYPES[String(info.ext).toLowerCase()];
  if (!mimeType) return null;
  const res = await fetch(`${LIBRARY_PAGES_URL}/${bookId}/${page}.${info.ext}`);
  if (!res.ok) return null;
  const buf = await res.arrayBuffer();
  if (!buf.byteLength || buf.byteLength > 6_000_000) return null;
  return { mimeType, data: bytesToBase64(buf) };
}

/** Kütüphane: ders kitabının bir sayfasını yapay zekâyla özetler. */
export const summarizeBookPage: CallableHandler = async (req, env) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Giriş yapmanız gerekiyor.');
  requireGeminiKey(env);
  await checkRateLimit(req.auth.uid, env);

  const bookId = Number(req.data?.bookId);
  const page = Number(req.data?.page);
  if (!Number.isInteger(bookId) || bookId <= 0 || !Number.isInteger(page) || page < 1 || page > 2000) {
    throw new HttpsError('invalid-argument', 'Sayfa bulunamadı.');
  }
  const pageText = str(req.data?.text, 20000).replace(/\s+/g, ' ').trim();

  const db = new Firestore(env);
  const user = await loadCaller(db, req.auth.uid);

  let image: { mimeType: string; data: string } | null = null;
  if (pageText.length < 40) {
    try {
      image = await libraryPageImage(bookId, page);
    } catch (err) {
      console.warn('summarizeBookPage: page image failed', { bookId, page, err: String(err) });
    }
    if (!image) throw new HttpsError('failed-precondition', 'Bu sayfa okunamadı. Başka bir sayfada dene.');
  }

  const quota = await consumeAiQuota(db, req.auth.uid, user, 'pageSummary');
  const prompt = buildPageSummaryPrompt({
    grade: Number(req.data?.grade) || (typeof user?.grade === 'number' ? user.grade : null),
    subject: str(req.data?.subject, 60),
    title: str(req.data?.title, 120),
    page,
    pageText: image ? null : pageText,
  });
  try {
    const parts: GeminiPart[] = image ? [{ inlineData: image }, { text: prompt }] : [{ text: prompt }];
    const summary = cleanPageSummary(await callGemini(env, parts, { temperature: 0.3, maxTokens: 900 }));
    return { summary, used: quota.used, limit: quota.limit };
  } catch (err) {
    console.warn('summarizeBookPage failed', { bookId, page, err: String(err) });
    throw new HttpsError('unavailable', 'Özet şu an çıkarılamadı. Biraz sonra tekrar dene.');
  }
};

/** Öğretmen asistanı: ders planı, yazılı soruları, sunum taslağı, veli mesajı, rubrik, etkinlik, sohbet. */
export const teacherAssistant: CallableHandler = async (req, env) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Giriş yapmanız gerekiyor.');
  requireGeminiKey(env);
  await checkRateLimit(req.auth.uid, env);

  const db = new Firestore(env);
  const user = await loadCaller(db, req.auth.uid);
  if (user?.role !== 'teacher' && user?.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Asistan öğretmenler içindir.');
  }
  const d = req.data ?? {};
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

  const quota = await consumeAiQuota(db, req.auth.uid, user, 'teacherAssistant');
  const prompt = buildAssistantPrompt(input);
  try {
    if (task === 'written' || task === 'deck') {
      const raw = await callGemini(env, [{ text: prompt }], { temperature: 0.6, maxTokens: 3000, json: true });
      const json = extractJson(raw);
      const out = task === 'written' ? { written: parseWrittenDraft(json) } : { deck: parseDeckDraft(json) };
      return { task, ...out, used: quota.used, limit: quota.limit };
    }
    const text = cleanAssistantText(await callGemini(env, [{ text: prompt }], { temperature: 0.7, maxTokens: 2000 }));
    return { task, text, used: quota.used, limit: quota.limit };
  } catch (err) {
    console.warn('teacherAssistant failed', { task, err: String(err) });
    throw new HttpsError('unavailable', 'Asistan şu an cevap veremiyor. Biraz sonra tekrar deneyin.');
  }
};

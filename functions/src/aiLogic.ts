/**
 * Pure helpers for the AI features (no Firebase imports, unit-tested):
 * - öğretmene soru üretme (teacherAiQuestions)
 * - yapay zekâ öğretmen "Odi" (askOdi)
 * - fotoğraftan soru çözme (solvePhoto)
 */

export interface AiQuestion {
  prompt: string;
  options: string[]; // exactly 4
  correctIndex: number; // 0-3
  explanation: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
}

export interface TeacherPromptInput {
  grade: number;
  level: string;
  subject: string;
  topic: string;
  outcome?: { code: string; text: string } | null;
  count: number;
  difficulty?: number | null;
  /** Teacher-pasted text (okuma parçası, ders notu) to base the questions on. */
  sourceText?: string | null;
  questionStyle?: 'standard' | 'yeni-nesil';
}

export const MAX_SOURCE_CHARS = 6000;
export const MAX_TEACHER_COUNT = 10;

/** Daily limits per feature: free students / premium students / teachers. */
export const AI_LIMITS = {
  teacherQuestions: { teacher: 60 },
  odi: { free: 5, premium: 60, teacher: 60 },
  photo: { free: 2, premium: 30, teacher: 30 },
  pageSummary: { free: 3, premium: 40, teacher: 40 },
  teacherAssistant: { teacher: 40 },
} as const;

const DIFF_LABEL: Record<number, string> = { 1: 'çok kolay', 2: 'kolay', 3: 'orta', 4: 'zor', 5: 'çok zor' };

function clip(text: string, max: number): string {
  const t = String(text ?? '').trim();
  return t.length > max ? t.slice(0, max) : t;
}

export function buildTeacherPrompt(input: TeacherPromptInput): string {
  const count = Math.max(1, Math.min(MAX_TEACHER_COUNT, Math.round(input.count)));
  const diff = input.difficulty ? `Zorluk: ${DIFF_LABEL[input.difficulty] ?? 'orta'} (${input.difficulty}/5).` : 'Zorluk: kolaydan zora karışık.';
  const outcome = input.outcome ? `Kazanım: ${input.outcome.code} — ${clip(input.outcome.text, 400)}` : '';
  const source = input.sourceText?.trim()
    ? `\nSoruları YALNIZCA aşağıdaki metne dayandır; metinde olmayan bilgi sorma.\n<<<METİN\n${clip(input.sourceText, MAX_SOURCE_CHARS)}\nMETİN>>>\n`
    : '';
  const style =
    input.questionStyle === 'yeni-nesil'
      ? '- Soruların çoğu "yeni nesil" (beceri temelli) olsun: kısa bir durum/tablo/grafik açıklaması verip yorumlatsın.'
      : '- Soru kökleri açık ve kısa olsun.';
  return `
Sen Türkiye Yüzyılı Maarif Modeli'ne (MEB) uygun soru yazan deneyimli bir öğretmensin.
${input.grade}. sınıf (${input.level}) "${input.subject}" dersi, "${input.topic}" konusu için ${count} adet çoktan seçmeli soru yaz.
${outcome}
${diff}
${source}
Kurallar:
- Her soruda tam 4 seçenek olsun; tek bir doğru cevap olsun ve doğru cevabın yeri sorudan soruya değişsin.
- Seçeneklerin başına "A)" gibi harf yazma.
- Çeldiriciler öğrencilerin sık yaptığı hatalara dayansın, saçma seçenek olmasın.
- Dil ${input.grade}. sınıf seviyesinde, Türkçe yazım kurallarına uygun olsun.
${style}
- "explanation": doğru cevabın neden doğru olduğunu 1-3 cümleyle öğretici biçimde anlat.
- "difficulty": 1-5 arası tam sayı.
Sadece şu JSON dizisini döndür, başka metin ekleme:
[{"prompt":"...","options":["...","...","...","..."],"correctIndex":0,"explanation":"...","difficulty":2}]
`.trim();
}

/** Extracts the JSON array from a model reply, tolerating ```json fences. */
export function extractJson(raw: string): unknown {
  const text = String(raw ?? '').trim();
  try {
    return JSON.parse(text);
  } catch {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenced) return JSON.parse(fenced[1]);
    const start = text.search(/[[{]/);
    const end = Math.max(text.lastIndexOf(']'), text.lastIndexOf('}'));
    if (start >= 0 && end > start) return JSON.parse(text.slice(start, end + 1));
    throw new Error('AI yanıtı JSON değil');
  }
}

const LETTER = /^\s*[A-Da-d][).:-]\s+/;

/** Validates and normalises generated questions; drops broken ones. */
export function parseAiQuestions(raw: unknown, max = MAX_TEACHER_COUNT): AiQuestion[] {
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as any)?.questions) ? (raw as any).questions : [];
  const out: AiQuestion[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const prompt = clip(item.prompt, 1200);
    let options: string[] = Array.isArray(item.options)
      ? item.options.map((o: any) => clip(typeof o === 'string' ? o : o?.text ?? '', 300).replace(LETTER, ''))
      : [];
    let correctIndex = Number(item.correctIndex);
    if (!Number.isInteger(correctIndex) && typeof item.correctOptionId === 'string') {
      correctIndex = 'abcd'.indexOf(item.correctOptionId.toLowerCase());
    }
    options = options.slice(0, 4);
    if (prompt.length < 8 || options.length !== 4 || options.some((o) => !o)) continue;
    if (new Set(options.map((o) => o.toLocaleLowerCase('tr'))).size !== 4) continue;
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) continue;
    const explanation = clip(item.explanation, 1200);
    if (explanation.length < 10) continue;
    const d = Math.round(Number(item.difficulty));
    out.push({
      prompt,
      options,
      correctIndex,
      explanation,
      difficulty: (d >= 1 && d <= 5 ? d : 3) as AiQuestion['difficulty'],
    });
    if (out.length >= max) break;
  }
  return out;
}

/** "YYYY-MM-DD" in Istanbul, the quota day. */
export function quotaDay(now: number): string {
  return new Date(now + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export type AiFeature = keyof typeof AI_LIMITS;
export type AiTier = 'free' | 'premium' | 'teacher';

export function limitFor(feature: AiFeature, tier: AiTier): number {
  const l = AI_LIMITS[feature] as Partial<Record<AiTier, number>>;
  return l[tier] ?? 0;
}

/** Plan tier from a users/{uid} doc (mirrors src/app/core/entitlements.ts). */
export function tierOf(user: Record<string, any> | undefined, now: number): AiTier {
  if (!user) return 'free';
  if (user.role === 'teacher' || user.role === 'admin') return 'teacher';
  const status = user.subscriptionStatus;
  const active = (status === 'active' || status === 'trial') && !(user.subscriptionExpiresAt && user.subscriptionExpiresAt < now);
  if (!active) return user.schoolLicense && user.schoolLicense.expiresAt > now ? 'premium' : 'free';
  return user.subscriptionPlan === 'free' ? 'free' : 'premium';
}

// ---------------------------------------------------------------- Odi

export interface OdiTurn {
  role: 'student' | 'odi';
  text: string;
}

export interface OdiContext {
  grade: number | null;
  subject?: string;
  topic?: string;
  question?: { prompt: string; options: string[]; correctIndex?: number | null; explanation?: string | null } | null;
  /** What the student picked, when asking about a wrong answer. */
  pickedIndex?: number | null;
  /** Short note text (Defter Notları) for the konu, when available. */
  notes?: string | null;
}

export const MAX_ODI_TURNS = 12;

export function buildOdiPrompt(ctx: OdiContext, history: OdiTurn[], message: string): string {
  const letters = ['A', 'B', 'C', 'D'];
  const q = ctx.question
    ? `\nÖğrencinin üzerinde çalıştığı soru:\n${clip(ctx.question.prompt, 1200)}\n${ctx.question.options
        .map((o, i) => `${letters[i]}) ${clip(o, 300)}`)
        .join('\n')}\n${
        ctx.question.correctIndex != null ? `(Doğru cevap ${letters[ctx.question.correctIndex]}; öğrenci sormadan söyleme.)` : ''
      }${ctx.pickedIndex != null ? `\nÖğrencinin seçtiği: ${letters[ctx.pickedIndex]}` : ''}${
        ctx.question.explanation ? `\nÖğretmen açıklaması: ${clip(ctx.question.explanation, 800)}` : ''
      }`
    : '';
  const notes = ctx.notes ? `\nKonu notu (kaynak olarak kullan):\n${clip(ctx.notes, 2500)}` : '';
  const turns = history
    .slice(-MAX_ODI_TURNS)
    .map((t) => `${t.role === 'student' ? 'Öğrenci' : 'Odi'}: ${clip(t.text, 800)}`)
    .join('\n');
  return `
Sen "Odi"sin: OdivonSchool'un sabırlı, neşeli yapay zekâ öğretmeni. ${ctx.grade ? `${ctx.grade}. sınıf` : 'Bir'} öğrencisiyle konuşuyorsun.
${ctx.subject ? `Ders: ${ctx.subject}.` : ''} ${ctx.topic ? `Konu: ${ctx.topic}.` : ''}
Kurallar:
- Sokratik ol: cevabı hemen verme. Önce öğrencinin ne düşündüğünü sor, küçük bir ipucu ver, adım adım ilerlet.
- Öğrenci iki kez denedikten sonra ya da açıkça "cevabı söyle" derse çözümü adım adım açıkla.
- Kısa yaz: en fazla 4-5 cümle. Yaşına uygun, sıcak ve cesaretlendirici bir dil kullan. Emoji en fazla 1.
- Ders dışı, uygunsuz ya da kişisel bilgi isteyen konuları nazikçe derse geri getir. Kişisel bilgi (adres, telefon, şifre) isteme.
- Emin olmadığın bilgiyi uydurma; "öğretmenine de sorabilirsin" de.
- Ödevi baştan sona yapma; öğrenciye düşünmeyi öğret.
${q}${notes}

Konuşma:
${turns}
Öğrenci: ${clip(message, 1000)}
Odi:`.trim();
}

/** Model reply → safe chat text. */
export function cleanOdiReply(raw: string): string {
  let t = String(raw ?? '').trim();
  t = t.replace(/^odi\s*:\s*/i, '');
  return clip(t, 1500) || 'Bunu tam anlayamadım. Biraz daha açar mısın? 🙂';
}

// ---------------------------------------------------------------- photo

export function buildPhotoPrompt(grade: number | null, hintOnly: boolean): string {
  return `
Fotoğraftaki soruyu ${grade ? `${grade}. sınıf` : 'bir'} öğrencisi için çöz. Türkçe yaz.
${hintOnly ? 'Önce sadece ipucu ver; tam çözümü "steps" alanına koy.' : ''}
Soru okunamıyorsa veya bir ders sorusu değilse "readable": false döndür.
Sadece şu JSON'u döndür:
{"readable":true,"subject":"Matematik","question":"sorunun metni","hint":"tek cümlelik ipucu","steps":["1. adım","2. adım"],"answer":"kısa sonuç","topic":"ilgili konu"}
`.trim();
}

export interface PhotoSolution {
  readable: boolean;
  subject: string;
  question: string;
  hint: string;
  steps: string[];
  answer: string;
  topic: string;
}

export function parsePhotoSolution(raw: unknown): PhotoSolution {
  const r = (raw ?? {}) as Record<string, any>;
  const steps = Array.isArray(r.steps) ? r.steps.map((s: any) => clip(String(s ?? ''), 600)).filter(Boolean).slice(0, 12) : [];
  const readable = r.readable !== false && steps.length > 0;
  return {
    readable,
    subject: clip(r.subject ?? '', 60),
    question: clip(r.question ?? '', 1500),
    hint: clip(r.hint ?? '', 400),
    steps,
    answer: clip(r.answer ?? '', 400),
    topic: clip(r.topic ?? '', 120),
  };
}

// ---------------------------------------------------------------- book page summary

export const MAX_PAGE_TEXT = 8000;

export interface PageSummaryInput {
  grade: number | null;
  subject: string;
  title: string;
  page: number;
  /** Text taken from the PDF; when empty the page image is sent instead. */
  pageText?: string | null;
}

/** Ders kitabı sayfası → öğrencinin anlayacağı kısa özet (düz metin, not biçiminde). */
export function buildPageSummaryPrompt(input: PageSummaryInput): string {
  const who = input.grade ? `${input.grade}. sınıf öğrencisi` : 'bir öğrenci';
  const book = [input.title && `"${clip(input.title, 120)}"`, input.subject && clip(input.subject, 60)].filter(Boolean).join(', ');
  const source = input.pageText?.trim()
    ? `Sayfanın metni:\n<<<SAYFA\n${clip(input.pageText, MAX_PAGE_TEXT)}\nSAYFA>>>`
    : 'Sayfa ekteki görseldir; görseldeki yazıları, başlıkları, tabloları ve şekilleri oku.';
  return `
Sen MEB ders kitaplarını öğrencilere sade bir dille anlatan bir öğretmensin.
Aşağıdaki ders kitabı sayfasını (${book ? `${book}, ` : ''}${input.page}. sayfa) ${who} için Türkçe özetle.
${source}

Kurallar:
- YALNIZCA sayfada yazanlara dayan; sayfada olmayan bilgi ekleme, uydurma.
- İlk satır "# " ile başlayan kısa bir başlık olsun (sayfanın konusu).
- Ardından 3-6 madde: her satır "- " ile başlasın, kısa ve anlaşılır cümleler.
- Önemli bir tanım ya da kural varsa en sona tek satır "! " ile başlayan "Akılda Kalsın" cümlesi yaz.
- Sayfada etkinlik/soru varsa ne istendiğini bir maddede söyle, cevabını verme.
- Sayfa boşsa, kapak/içindekiler gibi özetlenecek içerik yoksa ya da okunamıyorsa yalnızca "OZET_YOK" yaz.
- Markdown kalın/italik, emoji, tablo kullanma. Toplam 120 kelimeyi geçme.
`.trim();
}

/** Model reply → note text ("# " heading, "- " list, "! " Akılda Kalsın); null when nothing to summarise. */
export function cleanPageSummary(raw: string): string | null {
  let t = String(raw ?? '').trim();
  t = t.replace(/^```[a-z]*\s*/i, '').replace(/```$/, '').trim();
  if (!t || /OZET_YOK/.test(t)) return null;
  const lines = t
    .split(/\r?\n/)
    .map((l) => l.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*[*•]\s+/, '- ').replace(/^#{2,}\s*/, '# ').trimEnd())
    .filter((l, i, all) => l.trim() || (i > 0 && all[i - 1].trim()));
  const text = clip(lines.join('\n'), 2000);
  return text || null;
}

// ---------------------------------------------------------------- teacher assistant

export type AssistantTask = 'plan' | 'written' | 'deck' | 'parent' | 'rubric' | 'activity' | 'chat';
export const ASSISTANT_TASKS: AssistantTask[] = ['plan', 'written', 'deck', 'parent', 'rubric', 'activity', 'chat'];

export interface AssistantInput {
  task: AssistantTask;
  grade: number | null;
  subject: string;
  topic: string;
  /** Free text: extra wishes, the parent situation, or the chat question. */
  details: string;
  minutes?: number | null;
  count?: number | null;
}

const ASSISTANT_ROLE = `Sen Türkiye'de çalışan deneyimli, Türkiye Yüzyılı Maarif Modeli'ni (MEB) bilen bir öğretmen asistanısın. Türkçe, açık ve uygulanabilir yaz. Öğrenci adı ya da kişisel bilgi uydurma.`;

export function buildAssistantPrompt(i: AssistantInput): string {
  const who = `${i.grade ? `${i.grade}. sınıf` : 'Sınıf belirtilmedi'}${i.subject ? `, ${clip(i.subject, 60)} dersi` : ''}${i.topic ? `, konu: "${clip(i.topic, 200)}"` : ''}.`;
  const extra = i.details?.trim() ? `\nÖğretmenin notu:\n${clip(i.details, 2000)}` : '';
  const n = Math.max(1, Math.min(10, Math.round(i.count ?? 5)));
  switch (i.task) {
    case 'plan':
      return `${ASSISTANT_ROLE}
${who} ${Math.max(10, Math.min(240, Math.round(i.minutes ?? 40)))} dakikalık bir ders planı hazırla.
Başlıklar: Kazanım/amaç, Gerekli materyal, Giriş (dikkat çekme), Geliştirme (adım adım, süreleriyle), Ölçme-değerlendirme (2-3 kısa soru), Kapanış ve ödev. Madde işaretleri kullan, en fazla 450 kelime.${extra}`;
    case 'written':
      return `${ASSISTANT_ROLE}
${who} ${n} adet açık uçlu yazılı sınav sorusu yaz. Puanların toplamı 100 olsun. Her soru tek başına anlaşılır olsun, cevap anahtarı kısa olsun.${extra}
Sadece şu JSON'u döndür:
[{"prompt":"soru metni","points":20,"answer":"beklenen cevabın kısa özeti"}]`;
    case 'deck':
      return `${ASSISTANT_ROLE}
${who} sınıfta yansıtılacak etkileşimli bir ders sunumu hazırla: 6-10 slayt. Anlatım slaytlarının arasına 2-3 çoktan seçmeli soru, 1 anket ve 1 açık cevap slaytı koy. Metinler kısa olsun (slayt başına en fazla 60 kelime).${extra}
Sadece şu JSON'u döndür:
{"title":"sunum adı","slides":[{"type":"text","title":"…","body":"…"},{"type":"quiz","title":"soru","options":["…","…","…","…"],"correctIndex":0},{"type":"poll","title":"…","options":["…","…"]},{"type":"open","title":"…"}]}`;
    case 'parent':
      return `${ASSISTANT_ROLE}
Bir veliye gönderilecek kısa, saygılı ve yapıcı bir mesaj taslağı yaz. ${who}
Önce olumlu bir gözlem, sonra durum, sonra evde yapılabilecek 1-2 somut öneri, en sonda iş birliği daveti. "Sayın Veli" diye başla, en fazla 140 kelime. Öğrencinin adı yerine [Öğrenci adı] yaz.${extra}`;
    case 'rubric':
      return `${ASSISTANT_ROLE}
${who} bir performans görevi / proje için dereceli puanlama anahtarı (rubrik) hazırla. 4-5 ölçüt, her ölçüt için 4 düzey (Çok iyi / İyi / Geliştirilmeli / Yetersiz) ve puanları; toplam 100. Önce görevin kısa tanımını yaz, sonra rubriği madde madde ver.${extra}`;
    case 'activity':
      return `${ASSISTANT_ROLE}
${who} sınıf içinde yapılabilecek ${Math.min(n, 5)} etkinlik fikri öner. Her biri için: ad, süre, malzeme, nasıl oynanır (3-4 adım), hangi beceriyi geliştirir. Az malzemeli ve kalabalık sınıfa uygun olsun.${extra}`;
    default:
      return `${ASSISTANT_ROLE}
${who}
Öğretmenin sorusu:
${clip(i.details || 'Bu konuyu öğrencilere nasıl anlatabilirim?', 2000)}
Kısa ve uygulanabilir cevap ver (en fazla 300 kelime).`;
  }
}

export interface WrittenDraft {
  prompt: string;
  points: number;
  answer: string;
}

/** Model JSON → up to 10 open questions whose points add up to 100. */
export function parseWrittenDraft(raw: unknown): WrittenDraft[] {
  const list = (Array.isArray(raw) ? raw : []).slice(0, 10);
  const items = list
    .map((r: any) => ({ prompt: clip(String(r?.prompt ?? ''), 1000), points: Math.round(Number(r?.points) || 0), answer: clip(String(r?.answer ?? ''), 600) }))
    .filter((q) => q.prompt.length >= 5);
  if (!items.length) return [];
  const sum = items.reduce((a, q) => a + Math.max(0, q.points), 0);
  if (sum !== 100) {
    const base = Math.floor(100 / items.length);
    items.forEach((q, i) => (q.points = base + (i < 100 - base * items.length ? 1 : 0)));
  }
  return items;
}

export interface DeckDraftSlide {
  type: 'text' | 'quiz' | 'poll' | 'open';
  title: string;
  body: string;
  imageUrl: string;
  options: string[];
  correctIndex: number;
}

export function parseDeckDraft(raw: unknown): { title: string; slides: DeckDraftSlide[] } {
  const r = (raw ?? {}) as Record<string, any>;
  const slides: DeckDraftSlide[] = (Array.isArray(r.slides) ? r.slides : [])
    .slice(0, 20)
    .map((s: any): DeckDraftSlide | null => {
      const type = ['text', 'quiz', 'poll', 'open'].includes(s?.type) ? s.type : 'text';
      const options = Array.isArray(s?.options) ? s.options.map((o: any) => clip(String(o ?? ''), 120)).filter(Boolean).slice(0, 6) : [];
      const title = clip(String(s?.title ?? ''), 120);
      const body = clip(String(s?.body ?? ''), 1500);
      if (!title && !body) return null;
      if ((type === 'quiz' || type === 'poll') && options.length < 2) return { type: 'text', title, body, imageUrl: '', options: [], correctIndex: -1 };
      const ci = Number.isInteger(s?.correctIndex) && s.correctIndex >= 0 && s.correctIndex < options.length ? s.correctIndex : 0;
      return {
        type,
        title,
        body,
        imageUrl: '',
        options: type === 'quiz' || type === 'poll' ? options : [],
        correctIndex: type === 'quiz' ? ci : -1,
      };
    })
    .filter((s: DeckDraftSlide | null): s is DeckDraftSlide => !!s);
  return { title: clip(String(r.title ?? ''), 120) || 'Yeni sunum', slides };
}

export function cleanAssistantText(raw: string): string {
  return clip(String(raw ?? '').replace(/^```[a-z]*\n?|```$/g, '').trim(), 6000);
}

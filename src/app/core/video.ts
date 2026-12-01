import type { QuizItem } from '../models/classroom';

export interface VideoRef {
  id: string;
  start: number;
}

const ID = /^[A-Za-z0-9_-]{11}$/;

/** "1m30s", "90", "1h2m3s" → seconds. */
export function parseTime(t: string | null | undefined): number {
  if (!t) return 0;
  if (/^\d+$/.test(t)) return Number(t);
  const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!m) return 0;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

/** Reads a YouTube link (watch, youtu.be, shorts, embed, or a bare id). */
export function parseYouTube(raw: string): VideoRef | null {
  const s = raw.trim();
  if (ID.test(s)) return { id: s, start: 0 };
  let u: URL;
  try {
    u = new URL(s.startsWith('http') ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else {
      const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
      id = m?.[1] ?? null;
    }
  }
  if (!id || !ID.test(id)) return null;
  return { id, start: parseTime(u.searchParams.get('t') ?? u.searchParams.get('start')) };
}

export function embedUrl(v: VideoRef): string {
  if (!ID.test(v.id)) return '';
  const start = Math.max(0, Math.floor(v.start || 0));
  return `https://www.youtube-nocookie.com/embed/${v.id}?rel=0&modestbranding=1${start ? `&start=${start}` : ''}`;
}

export const VIDEO_MAX_QUESTIONS = 15;

export function validateVideoQuiz(video: VideoRef | null, items: QuizItem[]): string[] {
  const errors: string[] = [];
  if (!video) errors.push('Geçerli bir YouTube bağlantısı yapıştırın.');
  if (!items.length) errors.push('Videoyla ilgili en az bir soru ekleyin.');
  if (items.length > VIDEO_MAX_QUESTIONS) errors.push(`En fazla ${VIDEO_MAX_QUESTIONS} soru olabilir.`);
  items.forEach((q, i) => {
    const n = i + 1;
    if (q.prompt.trim().length < 3) errors.push(`${n}. soru boş.`);
    if (q.options.filter((o) => o.trim()).length < 2) errors.push(`${n}. soruda en az iki seçenek olmalı.`);
    if (!q.options[q.correctIndex]?.trim()) errors.push(`${n}. soruda doğru cevabı işaretleyin.`);
  });
  return errors;
}

/** Drops empty options, keeping the right answer. */
export function cleanQuizItem(q: QuizItem): QuizItem {
  const keep = q.options.map((o, i) => ({ o: o.trim(), i })).filter((x) => x.o);
  return {
    prompt: q.prompt.trim().slice(0, 500),
    options: keep.map((x) => x.o.slice(0, 200)),
    correctIndex: Math.max(0, keep.findIndex((x) => x.i === q.correctIndex)),
    explanation: q.explanation.trim().slice(0, 500),
  };
}

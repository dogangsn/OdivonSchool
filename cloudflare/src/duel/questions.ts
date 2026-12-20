/**
 * Düello soruları: onaylı havuzdan (kategori başına en çok POOL_FETCH soru,
 * 6 saat Cache API'de) ya da Hız Turu üreticisinden. Doğru cevap yalnızca
 * sunucuda kalır.
 */
import type { Env } from '../env';
import { Firestore, autoId } from '../firestore';
import type { RoomQuestion } from './logic';
import type { DuelRoomConfig } from '../../../src/app/models/duel-live';
import { presetById } from '../../../src/app/games/math-generator';
import { isDuelSized, speedDuelQuestions } from '../../../src/app/core/duel';

const POOL_FETCH = 80;
const CACHE_SECONDS = 6 * 3600;
/** Karışıkta en çok bu kadar konudan soru çekilir. */
export const MAX_MIX_CATEGORIES = 12;

export class NotEnoughQuestions extends Error {
  constructor(readonly available: number) {
    super(`Bu seçimde yeterli soru yok (${available} soru var).`);
  }
}

export function shuffle<T>(list: T[], rand: () => number = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function poolDocToQuestion(id: string, d: Record<string, any>): RoomQuestion | null {
  const opts = Array.isArray(d.options) ? (d.options as { id?: string; text?: string }[]) : [];
  if (opts.length < 2 || typeof d.prompt !== 'string') return null;
  const correctIndex = opts.findIndex((o) => o?.id === d.correctOptionId);
  if (correctIndex < 0) return null;
  return {
    id,
    categoryId: typeof d.categoryId === 'string' ? d.categoryId : null,
    outcomeCode: typeof d.outcomeCode === 'string' ? d.outcomeCode : null,
    prompt: d.prompt,
    options: opts.map((o) => String(o?.text ?? '')),
    optionIds: opts.map((o) => String(o?.id ?? '')),
    correctIndex,
    explanation: typeof d.explanation === 'string' ? d.explanation : '',
  };
}

/** Bir konunun onaylı soruları (önbellekten ya da Firestore'dan). */
export async function categoryPool(env: Env, categoryId: string): Promise<RoomQuestion[]> {
  const cacheKey = new Request(`https://duel-cache.internal/pool/${encodeURIComponent(categoryId)}`);
  const cache = (globalThis as any).caches?.default as Cache | undefined;
  if (cache) {
    const hit = await cache.match(cacheKey).catch(() => undefined);
    if (hit) return (await hit.json()) as RoomQuestion[];
  }
  const db = new Firestore(env);
  const where = [
    { field: 'categoryId', op: 'EQUAL' as const, value: categoryId },
    { field: 'reviewStatus', op: 'EQUAL' as const, value: 'approved' },
  ];
  // Rastgele bir noktadan başla ki büyük konularda hep aynı 80 soru gelmesin.
  let docs = await db.find({ collection: 'questions', where, startAtId: autoId(), limit: POOL_FETCH });
  if (docs.length < POOL_FETCH) {
    const head = await db.find({ collection: 'questions', where, startAtId: '', limit: POOL_FETCH - docs.length });
    const seen = new Set(docs.map((d) => d.id));
    docs = docs.concat(head.filter((d) => !seen.has(d.id)));
  }
  const list = docs.map((d) => poolDocToQuestion(d.id, d.data)).filter((q): q is RoomQuestion => !!q);
  if (cache && list.length) {
    await cache
      .put(cacheKey, new Response(JSON.stringify(list), { headers: { 'Cache-Control': `max-age=${CACHE_SECONDS}` } }))
      .catch(() => undefined);
  }
  return list;
}

/**
 * Konulara eşit dağıtarak soru seçer. avoid: oyuncuların son 7 günde
 * gördüğü sorular (yetmezse yine de kullanılır).
 */
export function pickBalanced(
  pools: RoomQuestion[][],
  need: number,
  avoid: Set<string> = new Set(),
  rand: () => number = Math.random,
): RoomQuestion[] {
  const queues = pools
    .map((p) => {
      const fresh = shuffle(p.filter((q) => !q.id || !avoid.has(q.id)), rand);
      const seen = shuffle(p.filter((q) => q.id && avoid.has(q.id)), rand);
      return [...fresh, ...seen];
    })
    .filter((q) => q.length > 0);
  const out: RoomQuestion[] = [];
  const used = new Set<string>();
  let progress = true;
  while (out.length < need && progress) {
    progress = false;
    for (const q of shuffle(queues, rand)) {
      if (out.length >= need) break;
      while (q.length) {
        const item = q.shift()!;
        const key = item.id ?? item.prompt;
        if (used.has(key)) continue;
        used.add(key);
        out.push(item);
        progress = true;
        break;
      }
    }
  }
  return out;
}

/** Oda için soru seti: count + 1 (altın soru). */
export async function buildQuestions(
  env: Env,
  config: DuelRoomConfig,
  avoid: Set<string> = new Set(),
): Promise<RoomQuestion[]> {
  const need = config.count + 1;
  if (config.source === 'speed') {
    const preset = presetById(config.refs[0] ?? '');
    if (!preset) throw new NotEnoughQuestions(0);
    return speedDuelQuestions(preset, need).map((q) => ({
      id: null,
      categoryId: null,
      outcomeCode: preset.outcomeCode ?? null,
      prompt: q.prompt,
      options: q.options,
      optionIds: null,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
    }));
  }
  const refs = shuffle(config.refs).slice(0, MAX_MIX_CATEGORIES);
  const pools = await Promise.all(refs.map((id) => categoryPool(env, id).catch(() => [] as RoomQuestion[])));
  // 15 saniyede okunamayacak uzun sorular elenir; kısa soru yetmezse oda
  // açılabilsin diye uzunlar en sona eklenir.
  const shortPools = pools.map((p) => p.filter(isDuelSized));
  let picked = pickBalanced(shortPools, need, avoid);
  if (picked.length < need) {
    const used = new Set(picked.map((q) => q.id ?? q.prompt));
    const size = (q: RoomQuestion) => q.prompt.length + q.options.join('').length;
    const rest = pools
      .flat()
      .filter((q) => !isDuelSized(q) && !used.has(q.id ?? q.prompt))
      .sort((a, b) => size(a) - size(b));
    picked = picked.concat(rest.slice(0, need - picked.length));
  }
  // Altın soru olmadan da oynanabilir; asıl sorular eksikse oda kurulmaz.
  if (picked.length < config.count) throw new NotEnoughQuestions(picked.length);
  return picked;
}

/** Oyuncuların bu konularda son 7 günde gördüğü sorular. */
export async function recentlySeen(env: Env, uids: string[], categoryIds: string[], now: number): Promise<Set<string>> {
  const out = new Set<string>();
  if (categoryIds.length === 0 || categoryIds.length > 6) return out;
  const db = new Firestore(env);
  const since = now - 7 * 86400_000;
  const reads = uids.flatMap((uid) => categoryIds.map((c) => db.get(`users/${uid}/seenQuestions/${c}`).catch(() => null)));
  for (const snap of await Promise.all(reads)) {
    const q = snap?.exists ? (snap.data.q as Record<string, { t?: number }> | undefined) : undefined;
    if (!q) continue;
    for (const [qid, v] of Object.entries(q)) if ((v?.t ?? 0) >= since) out.add(qid);
  }
  return out;
}

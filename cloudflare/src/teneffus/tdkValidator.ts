/**
 * 3 Katmanlı, Senkron Korumalı TDK Sözlük & Argo/Kaba Doğrulayıcısı:
 *  L1 (0 ms)     : Yerel güvenli çekirdek sözlük + izolat içi bellek önbelleği (LRU)
 *  L2 (5–15 ms)  : Cloudflare Edge Cache (caches.default)
 *  L3 (Canlı TDK): https://sozluk.gov.tr/gts?ara=<kelime> (1200 ms sert timeout)
 *                  TDK yanıtında 'argo', 'kaba', 'hakaret', 'küfür', 'müstehcen'
 *                  özellik etiketi varsa kelime otomatik reddedilir.
 */
import type { TeneffusGameId } from '../../../src/app/models/teneffus/catalog';
import { DRAW_WORDS, HANGMAN_WORDS, TABU_CARDS } from './wordBanks';
import { CODENAMES_WORDS, WORDLE_5_WORDS } from './wordBanks2';
import { hasProfanity, normalizeTrWord, trLower } from './wordFilter';

export interface TdkCheckResult {
  valid: boolean;
  reason: 'ok' | 'profanity' | 'tdk_argo' | 'not_in_tdk' | 'tdk_unavailable';
  message?: string;
  source: 'local' | 'memory' | 'edge_cache' | 'tdk' | 'fallback';
}

const TDK_TIMEOUT_MS = 1200;
const MEMORY_CACHE_MAX = 2000;
const MEMORY_TTL_MS = 6 * 3600 * 1000;

/** TDK anlam özelliklerinde okul ortamı için yasaklı etiketler. */
const BLOCKED_TDK_LABELS = ['argo', 'kaba', 'hakaret', 'küfür', 'müstehcen', 'sövgü'];

/** L1 yerleşik güvenli Türkçe çekirdek sözlüğü (sıfır gecikme). */
const CORE_SAFE_WORDS = new Set<string>(
  [
    ...WORDLE_5_WORDS,
    ...CODENAMES_WORDS,
    ...HANGMAN_WORDS.map((h) => h.word),
    ...DRAW_WORDS.map((d) => d.word),
    ...TABU_CARDS.map((t) => t.word),
    ...TABU_CARDS.flatMap((t) => t.forbidden),
    // Sık kullanılan temel Türkçe kelimeler
    'elma', 'armut', 'masa', 'sandalye', 'defter', 'silgi', 'tahta', 'okul', 'sınıf', 'ders',
    'kalem', 'kitap', 'çanta', 'araba', 'uçak', 'gemi', 'tren', 'ev', 'kapı', 'pencere',
    'su', 'ekmek', 'peynir', 'zeytin', 'çay', 'süt', 'bal', 'yumurta', 'çorba', 'pilav',
    'anne', 'baba', 'kardeş', 'arkadaş', 'öğretmen', 'öğrenci', 'doktor', 'mühendis',
    'kedi', 'köpek', 'kuş', 'balık', 'at', 'inek', 'koyun', 'tavşan', 'aslan', 'kaplan',
    'ayı', 'kurt', 'tilki', 'kartal', 'şahin', 'martı', 'ördek', 'tavuk', 'horoz', 'arı',
    'ağaç', 'çiçek', 'gül', 'lale', 'papatya', 'orman', 'dağ', 'deniz', 'göl', 'nehir',
    'güneş', 'ay', 'yıldız', 'bulut', 'yağmur', 'kar', 'rüzgar', 'şimşek', 'toprak', 'taş',
    'kırmızı', 'mavi', 'yeşil', 'sarı', 'mor', 'turuncu', 'siyah', 'beyaz', 'gri', 'pembe',
    'sabah', 'öğle', 'akşam', 'gece', 'gün', 'hafta', 'ay', 'yıl', 'saat', 'dakika',
    'akademi', 'bilim', 'tarih', 'sanat', 'müzik', 'spor', 'oyun', 'zaman', 'dünya', 'uzay',
    'insan', 'hayat', 'sevgi', 'saygı', 'barış', 'umut', 'hayal', 'bilgi', 'soru', 'cevap',
  ]
    .map((w) => normalizeTrWord(w))
    .filter((w) => w.length >= 2 && !w.includes(' ')),
);

const memoryCache = new Map<string, { result: TdkCheckResult; expiresAt: number }>();

function getMemory(word: string, now: number): TdkCheckResult | null {
  const hit = memoryCache.get(word);
  if (!hit) return null;
  if (hit.expiresAt < now) {
    memoryCache.delete(word);
    return null;
  }
  return { ...hit.result, source: 'memory' };
}

function setMemory(word: string, result: TdkCheckResult, now: number): void {
  if (memoryCache.size >= MEMORY_CACHE_MAX) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(word, { result, expiresAt: now + MEMORY_TTL_MS });
}

function getEdgeCache(): Cache | null {
  try {
    const c = (globalThis as any).caches?.default as Cache | undefined;
    return c ?? null;
  } catch {
    return null;
  }
}

/** TDK GTS JSON yanıtında argo/kaba/küfür etiketi var mı? */
export function hasBlockedTdkLabel(entries: unknown): boolean {
  if (!Array.isArray(entries)) return false;
  for (const entry of entries) {
    const meanings = (entry as any)?.anlamlarListe;
    if (!Array.isArray(meanings)) continue;
    for (const m of meanings) {
      const props = m?.ozelliklerListe;
      if (Array.isArray(props)) {
        for (const p of props) {
          const name = trLower(String(p?.tam_adi || p?.kisa_adi || ''));
          if (BLOCKED_TDK_LABELS.some((lbl) => name.includes(lbl))) return true;
        }
      }
      const anlam = trLower(String(m?.anlam || ''));
      if (anlam.includes('sövgü sözü') || anlam.includes('küfür')) return true;
    }
  }
  return false;
}

/**
 * Tek bir Türkçe kelimeyi 3 katmanda (L1 yerel/bellek -> L2 Edge Cache -> L3 TDK GTS) doğrular.
 * `fetcher` yalnızca birim testlerinde mock enjekte etmek için opsiyoneldir.
 */
export async function checkTdkWord(
  rawWord: string,
  fetcher: typeof fetch = fetch,
  now = Date.now(),
): Promise<TdkCheckResult> {
  const norm = normalizeTrWord(rawWord);
  if (!norm || norm.length < 2 || norm.includes(' ')) {
    return { valid: false, reason: 'not_in_tdk', message: 'Geçerli tek bir Türkçe kelime yaz.', source: 'local' };
  }

  // 0. Önce yerel argo/küfür/gizleme filtresi (0 ms)
  if (hasProfanity(rawWord)) {
    return { valid: false, reason: 'profanity', message: 'Argo veya uygunsuz kelimeler kullanılamaz!', source: 'local' };
  }

  // 1. L1: Yerel güvenli çekirdek sözlük (0 ms)
  if (CORE_SAFE_WORDS.has(norm)) {
    return { valid: true, reason: 'ok', source: 'local' };
  }

  // 2. L1: Bellek önbelleği (0 ms)
  const mem = getMemory(norm, now);
  if (mem) return mem;

  // 3. L2: Cloudflare Edge Cache (~5-15 ms)
  const edge = getEdgeCache();
  const cacheUrl = `https://teneffus-tdk-cache.internal/v1/${encodeURIComponent(norm)}`;
  if (edge) {
    try {
      const cached = await edge.match(cacheUrl);
      if (cached) {
        const parsed = (await cached.json()) as TdkCheckResult;
        setMemory(norm, parsed, now);
        return { ...parsed, source: 'edge_cache' };
      }
    } catch {}
  }

  // 4. L3: Canlı TDK GTS API (1200 ms sert timeout — senkronu asla kilitlemez)
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TDK_TIMEOUT_MS);
  try {
    const res = await fetcher(`https://sozluk.gov.tr/gts?ara=${encodeURIComponent(norm)}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'OdivonSchool/1.0' },
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { valid: true, reason: 'tdk_unavailable', source: 'fallback' };
    }
    const data = (await res.json()) as unknown;
    let result: TdkCheckResult;
    if (!Array.isArray(data) || data.length === 0) {
      result = {
        valid: false,
        reason: 'not_in_tdk',
        message: `"${rawWord.trim()}" TDK sözlüğünde bulunamadı.`,
        source: 'tdk',
      };
    } else if (hasBlockedTdkLabel(data)) {
      result = {
        valid: false,
        reason: 'tdk_argo',
        message: 'Argo veya kaba ifadeler Teneffüs Oyunları’nda kullanılamaz!',
        source: 'tdk',
      };
    } else {
      result = { valid: true, reason: 'ok', source: 'tdk' };
    }

    setMemory(norm, result, now);
    if (edge) {
      try {
        await edge.put(
          cacheUrl,
          new Response(JSON.stringify(result), {
            headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=604800' },
          }),
        );
      } catch {}
    }
    return result;
  } catch {
    clearTimeout(timer);
    // TDK geçici olarak yavaşsa veya kapalıysa oyun senkronu kilitlenmez (yerel argo filtresi zaten geçti)
    return { valid: true, reason: 'tdk_unavailable', source: 'fallback' };
  }
}

/** Testlerde bellek önbelleğini sıfırlamak için. */
export function clearTdkMemoryCache(): void {
  memoryCache.clear();
}

/**
 * Oyun aksiyonundan önce kelimeleri TDK + Argo filtresinden geçirir.
 * Hata varsa kullanıcıya gösterilecek net mesaj döner; uygunsa null döner.
 */
export async function validateTeneffusActionWords(
  gameId: TeneffusGameId,
  payload: unknown,
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Record<string, any>;

  // 1. Sıkı TDK sözlük doğrulaması gerektiren kelime oyunları
  if (
    (gameId === 'word_chain' && p['kind'] === 'word') ||
    (gameId === 'boggle' && p['kind'] === 'word') ||
    (gameId === 'anagram' && p['kind'] === 'word')
  ) {
    if (typeof p['text'] === 'string' && p['text'].trim().length >= 2) {
      const r = await checkTdkWord(p['text'], fetcher);
      if (!r.valid) return r.message || 'Geçersiz kelime.';
    }
    return null;
  }

  if (gameId === 'wordle_vs' && p['kind'] === 'guess') {
    if (typeof p['word'] === 'string' && [...p['word'].trim()].length === 5) {
      const r = await checkTdkWord(p['word'], fetcher);
      if (!r.valid) return r.message || 'Bu 5 harfli kelime TDK sözlüğünde yok.';
    }
    return null;
  }

  if (gameId === 'codenames' && p['kind'] === 'clue') {
    if (typeof p['word'] === 'string' && p['word'].trim().length >= 2) {
      const first = p['word'].trim().split(/\s+/)[0];
      const r = await checkTdkWord(first, fetcher);
      if (!r.valid) return r.message || 'İpucu geçerli bir Türkçe kelime olmalıdır.';
    }
    return null;
  }

  // 2. Serbest metin / tahmin girişi olan oyunlarda gelişmiş argo/küfür koruması
  if ((gameId === 'tabu' && (p['kind'] === 'clue' || p['kind'] === 'guess')) || (gameId === 'draw_guess' && p['kind'] === 'guess')) {
    if (typeof p['text'] === 'string' && hasProfanity(p['text'])) {
      return 'Argo veya uygunsuz ifadeler kullanılamaz!';
    }
    return null;
  }

  if (gameId === 'hangman' && p['kind'] === 'solve') {
    if (typeof p['word'] === 'string' && hasProfanity(p['word'])) {
      return 'Argo veya uygunsuz ifadeler kullanılamaz!';
    }
    return null;
  }

  if (gameId === 'isim_sehir' && (p['kind'] === 'update' || p['kind'] === 'finish') && p['answers'] && typeof p['answers'] === 'object') {
    for (const val of Object.values(p['answers'] as Record<string, unknown>)) {
      if (typeof val === 'string' && hasProfanity(val)) {
        return 'Argo veya uygunsuz kelimeler yazılamaz!';
      }
    }
    // Bitti dendiğinde özel isim olmayan kategorileri (Hayvan/Bitki/Eşya) paralel TDK kontrolünden geçir
    if (p['kind'] === 'finish') {
      const nonProper = ['Hayvan', 'Bitki', 'Eşya'];
      const checks = nonProper
        .map((cat) => ({ cat, val: String((p['answers'] as Record<string, unknown>)[cat] || '').trim() }))
        .filter((x) => x.val.length >= 2 && !x.val.includes(' '));
      const results = await Promise.all(checks.map((x) => checkTdkWord(x.val, fetcher)));
      const badIdx = results.findIndex((r) => !r.valid);
      if (badIdx !== -1) {
        return `${checks[badIdx].cat}: ${results[badIdx].message || 'TDK sözlüğünde bulunamadı.'}`;
      }
    }
  }

  return null;
}

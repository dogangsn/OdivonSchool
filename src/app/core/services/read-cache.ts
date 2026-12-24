import { DocumentData, Query, getDocs, getDocsFromCache } from '@angular/fire/firestore';

/**
 * Firestore okuma kotası (Spark: günde 50k) için tarayıcı önbelleği.
 *
 * Firestore'un IndexedDB önbelleği (app.config persistentLocalCache) sorgu sonuçlarını saklar,
 * ama `getDocs` her seferinde sunucuya gider ve her belge bir okuma sayılır. Burada bir sorgunun
 * sunucudan tam olarak ne zaman alındığı localStorage'a yazılır; süre dolmadıysa sonuç
 * `getDocsFromCache` ile ücretsiz okunur. Aynı sekmede aynı sorgu bir kez çalışır.
 */
export const READ_CACHE_PREFIX = 'odivon_fsq_v1:';

export const HOUR = 3600_000;

const inflight = new Map<string, { at: number; promise: Promise<unknown> }>();

export function isFresh(key: string, ttlMs: number): boolean {
  try {
    const at = Number(localStorage.getItem(READ_CACHE_PREFIX + key));
    return at > 0 && Date.now() - at < ttlMs;
  } catch {
    return false;
  }
}

export function markFresh(key: string): void {
  try {
    localStorage.setItem(READ_CACHE_PREFIX + key, String(Date.now()));
  } catch {
    /* depolama dolu / gizli mod */
  }
}

/** Keeps one promise per key for `ttlMs` inside this tab (no duplicate reads while it is open). */
export function memo<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = inflight.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.promise as Promise<T>;
  const promise = load().catch((err) => {
    inflight.delete(key);
    throw err;
  });
  inflight.set(key, { at: Date.now(), promise });
  return promise;
}

/** Forgets cached results whose key starts with `prefix` (e.g. after an admin edit). */
export function invalidate(prefix: string): void {
  for (const k of [...inflight.keys()]) if (k.startsWith(prefix)) inflight.delete(k);
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(READ_CACHE_PREFIX + prefix)) localStorage.removeItem(k);
    }
  } catch {
    /* ignore */
  }
}

/**
 * Runs `q` from the local Firestore cache while the last full server read is younger than
 * `ttlMs`; otherwise from the server (and marks it fresh). Returns `{ id, ...data }` rows.
 */
export function cachedDocs<T extends { id?: string }>(key: string, ttlMs: number, q: Query<DocumentData>): Promise<T[]> {
  return memo(key, ttlMs, async () => {
    if (isFresh(key, ttlMs)) {
      try {
        const snap = await getDocsFromCache(q);
        if (!snap.empty) return snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }));
      } catch {
        /* önbellek yok (IndexedDB kapalı) → sunucu */
      }
    }
    const snap = await getDocs(q);
    markFresh(key);
    return snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }));
  });
}

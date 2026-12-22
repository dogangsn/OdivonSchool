import { Injectable, signal } from '@angular/core';

const CACHE_NAME = 'odivon-offline-v1';

/**
 * Çevrimdışı (offline) durum takibi ve JSON içerik önbelleği.
 * Defter Notları gibi statik JSON içeriklerini ağdan okudukça CacheStorage'a
 * kaydeder; bağlantı kesildiğinde önbellekten sunar.
 */
@Injectable({ providedIn: 'root' })
export class OfflineCacheService {
  readonly online = signal<boolean>(typeof navigator === 'undefined' ? true : navigator.onLine);

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.online.set(true));
      window.addEventListener('offline', () => this.online.set(false));
    }
  }

  /** Ağ öncelikli JSON okuma; ağ başarısız olursa CacheStorage önbelleğine döner. */
  async fetchJson<T>(url: string, fetcher: typeof fetch = fetch): Promise<T> {
    try {
      const res = await fetcher(url);
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      const clone = res.clone();
      void this.putCache(url, clone);
      return (await res.json()) as T;
    } catch (err) {
      const cached = await this.getCache<T>(url);
      if (cached !== null) return cached;
      throw err;
    }
  }

  private async putCache(url: string, res: Response): Promise<void> {
    try {
      if (typeof caches === 'undefined') return;
      const cache = await caches.open(CACHE_NAME);
      await cache.put(url, res);
    } catch {
      // Gizli sekme veya kota doluysa sessizce atla.
    }
  }

  private async getCache<T>(url: string): Promise<T | null> {
    try {
      if (typeof caches === 'undefined') return null;
      const cache = await caches.open(CACHE_NAME);
      const hit = await cache.match(url);
      return hit ? ((await hit.json()) as T) : null;
    } catch {
      return null;
    }
  }
}

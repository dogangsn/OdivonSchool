import { Injectable, signal, computed } from '@angular/core';
import { TestAttempt } from '../../models/test-attempt';
import { MAX_GUEST_TESTS } from '../guest-limit';
import { apiUrl } from '../utils/api-url';

export { MAX_GUEST_TESTS };

const GUEST_QUOTA_STORAGE_KEY = 'odivon_guest_tests_v1';

interface ServerQuota {
  used: number;
  limit: number;
  remaining: number;
}

/**
 * Misafir test hakkı. Yerel liste (localStorage) sonuç ekranı ve hızlı
 * gösterim içindir; asıl sınır sunucudadır (/api/misafirHak, IP başına günlük
 * sayaç), böylece çerez / site verisi silmek hakkı 5/5'e döndürmez.
 * Kullanılan hak = yerel sayı ile sunucu sayısının büyüğü.
 */
@Injectable({ providedIn: 'root' })
export class GuestQuotaService {
  private _attempts = signal<TestAttempt[]>(this.loadFromStorage());
  /** Sunucunun bu IP için bugün saydığı test (bilinmiyorsa 0). */
  private serverUsed = signal(0);
  private syncing: Promise<void> | null = null;

  readonly attempts = computed(() => this._attempts());
  readonly solvedCount = computed(() => Math.max(this._attempts().length, this.serverUsed()));
  readonly remainingCount = computed(() => Math.max(0, MAX_GUEST_TESTS - this.solvedCount()));
  readonly canSolve = computed(() => this.solvedCount() < MAX_GUEST_TESTS);
  readonly isQuotaExceeded = computed(() => this.solvedCount() >= MAX_GUEST_TESTS);

  private loadFromStorage(): TestAttempt[] {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return [];
      const raw = localStorage.getItem(GUEST_QUOTA_STORAGE_KEY);
      if (!raw) return [];
      return JSON.parse(raw) as TestAttempt[];
    } catch (e) {
      console.warn('LocalStorage error while reading guest quota:', e);
      return [];
    }
  }

  private saveToStorage(attempts: TestAttempt[]): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(GUEST_QUOTA_STORAGE_KEY, JSON.stringify(attempts));
      }
    } catch (e) {
      console.warn('LocalStorage error while saving guest quota:', e);
    }
  }

  /** Sunucudaki sayacı okur (kullan=true ise bir hak düşer). Hata olursa yerel sayı geçerli kalır. */
  private async callServer(kullan: boolean): Promise<void> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
    try {
      const res = await fetch(apiUrl('misafirHak'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: kullan ? { kullan: true } : {} }),
      });
      if (!res.ok) return;
      const body = (await res.json()) as { result?: ServerQuota };
      const used = Number(body.result?.used);
      if (Number.isFinite(used)) this.serverUsed.set(used);
    } catch (e) {
      console.warn('[GuestQuota] server quota unavailable:', e);
    }
  }

  /** Sunucudaki hakkı tazeler (aynı anda tek istek). Test başlamadan önce beklenir. */
  sync(): Promise<void> {
    this.syncing ??= this.callServer(false).finally(() => (this.syncing = null));
    return this.syncing;
  }

  recordGuestAttempt(attempt: Omit<TestAttempt, 'id'>): TestAttempt {
    void this.callServer(true);
    const fullAttempt: TestAttempt = {
      ...attempt,
      id: 'guest_' + Date.now(),
    };
    const updated = [fullAttempt, ...this._attempts()];
    this._attempts.set(updated);
    this.saveToStorage(updated);
    return fullAttempt;
  }

  getLatestAttempt(categoryId?: string): TestAttempt | null {
    const list = this._attempts();
    if (!list.length) return null;
    if (categoryId) {
      return list.find((a) => a.categoryId === categoryId) ?? list[0] ?? null;
    }
    return list[0] ?? null;
  }

  clearGuestData(): void {
    this._attempts.set([]);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.removeItem(GUEST_QUOTA_STORAGE_KEY);
      }
    } catch (e) {
      console.warn('LocalStorage error while clearing guest quota:', e);
    }
  }
}

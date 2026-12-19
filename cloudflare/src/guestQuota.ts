/**
 * Misafir (giriş yapmamış) test hakkı, sunucuda.
 *
 * Eskiden sayaç yalnız tarayıcının localStorage'ındaydı: çerez / site verisi
 * silinince 5/5'e dönüyor, sınırsız test çözülebiliyordu. Artık sayaç IP
 * başına bir Durable Object'te tutulur (İstanbul günü başına MAX_GUEST_TESTS).
 * Firestore'a hiç dokunmaz, okuma kotasını tüketmez.
 *
 * IPv6'da adres /64 önekine indirgenir (bir ev/telefon genelde koca bir /64
 * alır, son 64 biti değiştirerek sayaç sıfırlanmasın). IP düz saklanmaz,
 * SHA-256 özetinden türetilen DO adıyla anahtarlanır.
 *
 * Callable: POST /api/misafirHak {data: {kullan?: boolean}} → {used, limit, remaining}
 */
import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';
import { HttpsError, type CallableRequest } from './callable';
import { MAX_GUEST_TESTS } from '../../src/app/core/guest-limit';
import { istanbulDay } from '../../src/app/models/duel-live';

interface Stored {
  day: string;
  used: number;
}

/** IPv4 olduğu gibi; IPv6 ilk 4 grup (/64). */
export function ipKey(ip: string): string {
  const clean = ip.trim().replace(/^::ffff:/i, '').toLowerCase();
  if (!clean.includes(':')) return clean;
  const parts = clean.split('::');
  const head = parts[0] ? parts[0].split(':') : [];
  const tail = parts.length > 1 && parts[1] ? parts[1].split(':') : [];
  const fill = parts.length > 1 ? Array(Math.max(0, 8 - head.length - tail.length)).fill('0') : [];
  const groups = [...head, ...fill, ...tail].slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16));
  return `${groups.join(':')}::/64`;
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** IP (önek) başına bir örnek; tek iş parçacıklı olduğu için sayaç yarışsız artar. */
export class GuestQuota extends DurableObject<Env> {
  async hit(day: string, consume: boolean, limit: number): Promise<number> {
    const cur = (await this.ctx.storage.get<Stored>('q')) as Stored | undefined;
    let used = cur && cur.day === day ? cur.used : 0;
    if (consume && used < limit) {
      used += 1;
      await this.ctx.storage.put('q', { day, used } satisfies Stored);
      // Ertesi gün kaydı sil (depoda eski IP'ler birikmesin).
      if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + 2 * 86400_000);
    }
    return used;
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

export async function misafirHak(req: CallableRequest, env: Env): Promise<{ used: number; limit: number; remaining: number }> {
  const ip = req.request.headers.get('CF-Connecting-IP') ?? '';
  if (!ip) throw new HttpsError('failed-precondition', 'İstemci adresi bulunamadı.');
  const consume = !!(req.data && typeof req.data === 'object' && (req.data as { kullan?: unknown }).kullan === true);
  const name = await sha256Hex(`guest-quota:${ipKey(ip)}`);
  const stub = env.GUEST_QUOTA.get(env.GUEST_QUOTA.idFromName(name)) as unknown as GuestQuota;
  const used = await stub.hit(istanbulDay(Date.now()), consume, MAX_GUEST_TESTS);
  return { used, limit: MAX_GUEST_TESTS, remaining: Math.max(0, MAX_GUEST_TESTS - used) };
}

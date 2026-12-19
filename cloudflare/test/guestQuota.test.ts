// Misafir test hakkı: IP başına günlük sayaç, IPv6 /64 birleştirme, sınırda durma.
import { GuestQuota, ipKey, misafirHak } from '../src/guestQuota';
import assert from 'node:assert';

assert.equal(ipKey('1.2.3.4'), '1.2.3.4');
assert.equal(ipKey('::ffff:1.2.3.4'), '1.2.3.4');
assert.equal(ipKey('2a02:4780:0001:00ab:1111:2222:3333:4444'), '2a02:4780:1:ab::/64');
assert.equal(ipKey('2a02:4780:1:ab::9'), '2a02:4780:1:ab::/64');
assert.equal(ipKey('2a02::1'), '2a02:0:0:0::/64');

// Sahte Durable Object deposu.
function fakeStorage() {
  const m = new Map<string, unknown>();
  let alarm: number | null = null;
  return {
    get: async (k: string) => m.get(k),
    put: async (k: string, v: unknown) => void m.set(k, v),
    deleteAll: async () => m.clear(),
    getAlarm: async () => alarm,
    setAlarm: async (t: number) => void (alarm = t),
  };
}
const objects = new Map<string, GuestQuota>();
const env: any = {
  GUEST_QUOTA: {
    idFromName: (n: string) => n,
    get: (id: string) => {
      if (!objects.has(id)) objects.set(id, new GuestQuota({ storage: fakeStorage() } as any, {} as any));
      return objects.get(id);
    },
  },
};
const call = (ip: string, kullan = false) =>
  misafirHak({ data: kullan ? { kullan: true } : {}, auth: null, request: new Request('https://x', { headers: { 'CF-Connecting-IP': ip } }) }, env);

assert.deepEqual(await call('9.9.9.9'), { used: 0, limit: 5, remaining: 5 });
for (let i = 1; i <= 7; i++) await call('9.9.9.9', true);
assert.deepEqual(await call('9.9.9.9'), { used: 5, limit: 5, remaining: 0 });
// Aynı /64 içindeki başka adres de aynı sayacı görür.
await call('2a02:1:2:3::1', true);
assert.equal((await call('2a02:1:2:3:ffff::5')).used, 1);
// Başka IP etkilenmez.
assert.equal((await call('8.8.8.8')).remaining, 5);
// Gün değişince sıfırlanır.
const obj = [...objects.values()][0];
assert.equal(await obj.hit('2099-01-01', false, 5), 0);
await assert.rejects(misafirHak({ data: {}, auth: null, request: new Request('https://x') }, env));
console.log('guestQuota tests ok');

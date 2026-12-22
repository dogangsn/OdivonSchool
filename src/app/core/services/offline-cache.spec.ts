import { OfflineCacheService } from './offline-cache';

describe('OfflineCacheService', () => {
  it('returns parsed JSON from network fetcher', async () => {
    const svc = new OfflineCacheService();
    const fakeFetch = async () =>
      new Response(JSON.stringify({ ok: true, count: 3 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    const data = await svc.fetchJson<{ ok: boolean; count: number }>('/defter/test-unit.json', fakeFetch as any);
    expect(data).toEqual({ ok: true, count: 3 });
  });

  it('rethrows when network fails and cache has no entry', async () => {
    const svc = new OfflineCacheService();
    const failingFetch = async () => {
      throw new Error('offline');
    };
    await expectAsync(
      svc.fetchJson('/defter/non-existent-offline-check.json', failingFetch as any),
    ).toBeRejectedWithError('offline');
  });
});

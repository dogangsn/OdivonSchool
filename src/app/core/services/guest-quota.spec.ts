import { TestBed } from '@angular/core/testing';
import { GuestQuotaService, MAX_GUEST_TESTS } from './guest-quota';

describe('GuestQuotaService', () => {
  beforeEach(() => {
    localStorage.removeItem('odivon_guest_tests_v1');
    TestBed.configureTestingModule({});
  });

  it('blocks after the free guest quota is used', () => {
    const quota = TestBed.inject(GuestQuotaService);
    expect(quota.canSolve()).toBeTrue();
    for (let i = 0; i < MAX_GUEST_TESTS; i++) {
      quota.recordGuestAttempt({
        userId: 'guest',
        categoryId: `cat-${i}`,
        level: 'ilkokul',
        subject: 'Matematik',
        startedAt: 0,
        answers: [],
        correctCount: 0,
        totalCount: 0,
        successRate: 0,
      });
    }
    expect(quota.canSolve()).toBeFalse();
    expect(quota.remainingCount()).toBe(0);
  });

  it('uses the server count so clearing site data does not reset the quota', async () => {
    spyOn(window, 'fetch').and.resolveTo(
      new Response(JSON.stringify({ result: { used: MAX_GUEST_TESTS, limit: MAX_GUEST_TESTS, remaining: 0 } }))
    );
    const quota = TestBed.inject(GuestQuotaService);
    expect(quota.canSolve()).toBeTrue();
    await quota.sync();
    expect(quota.canSolve()).toBeFalse();
    expect(quota.remainingCount()).toBe(0);
  });

  it('falls back to the local count when the server is unreachable', async () => {
    spyOn(window, 'fetch').and.rejectWith(new TypeError('offline'));
    const quota = TestBed.inject(GuestQuotaService);
    await quota.sync();
    expect(quota.remainingCount()).toBe(MAX_GUEST_TESTS);
  });
});

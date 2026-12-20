// Düello 2.0 durum makinesi, soru seçimi ve sonuç hesapları (saf fonksiyonlar).
import assert from 'node:assert';
import * as L from '../src/duel/logic';
import { pickBalanced, poolDocToQuestion } from '../src/duel/questions';
import { earnedBadges, nextStats, outcomes } from '../src/duel/results';
import { normalizeFriendCode } from '../src/duel/friends';
import { cleanConfig, isAllowedOrigin } from '../src/duel/api';
import { istanbulDay, istanbulWeek, normalizeRoomCode, type DuelRoomConfig } from '../../src/app/models/duel-live';

const cfg = (over: Partial<DuelRoomConfig> = {}): DuelRoomConfig => ({
  source: 'pool', refs: ['c1'], title: 'Kesirler', subject: 'Matematik', levelLabel: '5. Sınıf', grade: 5,
  mode: 'kapis', count: 3, secPerQ: 20, maxPlayers: 2, hostPlays: true, classId: null, ...over,
});
const q = (i: number): L.RoomQuestion => ({
  id: `q${i}`, categoryId: 'c1', outcomeCode: null, prompt: `Soru ${i}`, options: ['a', 'b', 'c', 'd'],
  optionIds: ['a', 'b', 'c', 'd'], correctIndex: 1, explanation: 'çünkü',
});
const pl = (uid: string) => ({ uid, name: uid.toUpperCase(), avatar: null, grade: 5, classIds: [], unlimited: false, dayPlayed: 0 });

function room(over: Partial<DuelRoomConfig> = {}, n = 4) {
  const s = L.newRoom('K7M4PX', 'm1', 'a', cfg(over), Array.from({ length: n }, (_, i) => q(i)), 0);
  assert.deepEqual(L.join(s, pl('a'), 0), { ok: true });
  assert.deepEqual(L.join(s, pl('b'), 0), { ok: true });
  return s;
}

// Katılma: oda dolu, başlamış.
{
  const s = room();
  assert.deepEqual(L.join(s, pl('c'), 0), { ok: false, code: 'full' });
  assert.equal(L.canStart(s, 'b').ok, false, 'sadece kuran başlatır');
  assert.equal(L.canStart(s, 'a').ok, true);
  L.start(s, 1000);
  assert.equal(s.phase, 'question');
  assert.equal(s.showAt, 1000 + L.FIRST_LEAD_MS);
  assert.deepEqual(L.join(s, pl('c'), 2000), { ok: false, code: 'started' });
}

// Kapış: gösterimden önce cevap yok; yanlış kilitler; ilk doğru alır.
{
  const s = room();
  L.start(s, 0);
  const t0 = s.showAt;
  assert.equal(L.answer(s, 'a', 0, 1, t0 - 10), 'ignored', 'erken cevap');
  assert.equal(L.answer(s, 'a', 0, 2, t0 + 1000), 'ok');
  let v = L.view(s);
  assert.equal(v.players.find((p) => p.uid === 'a')!.locked, true);
  assert.equal(v.question!.options.length, 4);
  assert.equal((v as any).question.correctIndex, undefined, 'cevap gitmez');
  assert.equal(v.reveal, null);
  assert.equal(L.answer(s, 'a', 0, 1, t0 + 1100), 'ignored', 'ikinci cevap yok');
  assert.equal(L.answer(s, 'b', 0, 1, t0 + 2000), 'ok');
  // Herkes cevapladı: hemen kapanır.
  assert.equal(s.closingAt, t0 + 2000);
  assert.equal(L.tick(s, t0 + 2000), true);
  assert.equal(s.phase, 'reveal');
  v = L.view(s);
  assert.equal(v.reveal!.winnerUid, 'b');
  assert.equal(v.reveal!.correctIndex, 1);
  const b = s.players.find((p) => p.uid === 'b')!;
  assert.equal(b.score, L.pointsFor(2000, 20));
  assert.equal(s.players.find((p) => p.uid === 'a')!.score, 0);
}

// Kapış: gecikme telafisi + bekleme payı ile adil sıra.
{
  const s = room();
  L.start(s, 0);
  const t0 = s.showAt;
  s.players.find((p) => p.uid === 'a')!.rtt = 40; // 20 ms telafi
  s.players.find((p) => p.uid === 'b')!.rtt = 280; // 140 ms telafi
  assert.equal(L.answer(s, 'a', 0, 1, t0 + 1000), 'ok'); // 980
  assert.equal(s.closingAt, t0 + 1000 + L.GRACE_MS);
  assert.equal(L.answer(s, 'b', 0, 1, t0 + 1100), 'ok'); // 960 -> önde
  L.tick(s, t0 + 1000 + L.GRACE_MS);
  assert.equal(L.view(s).reveal!.winnerUid, 'b');
  assert.equal(s.players.find((p) => p.uid === 'a')!.score, 0, 'kapışta tek kişi alır');
  assert.equal(s.players.find((p) => p.uid === 'a')!.correct, 1, 'doğru sayısı yine sayılır');
}

// Süre biter, kimse bilemez; açıklamadan sonra sıradaki soru.
{
  const s = room();
  L.start(s, 0);
  L.tick(s, s.endsAt + L.MAX_COMP_MS);
  assert.equal(s.phase, 'reveal');
  assert.equal(L.view(s).reveal!.winnerUid, null);
  L.tick(s, s.revealUntil);
  assert.equal(s.phase, 'question');
  assert.equal(s.qIndex, 1);
}

// Beraberlikte altın soru, sonra bitiş.
{
  const s = room({ count: 1 }, 2);
  L.start(s, 0);
  L.tick(s, s.endsAt + L.MAX_COMP_MS); // kimse bilmedi 0-0
  L.tick(s, s.revealUntil);
  assert.equal(s.golden, true);
  assert.equal(s.qIndex, 1);
  assert.equal(L.view(s).question!.golden, true);
  L.answer(s, 'a', 1, 1, s.showAt + 500);
  L.tick(s, s.showAt + 500 + L.GRACE_MS);
  L.tick(s, s.revealUntil);
  assert.equal(s.phase, 'finished');
  const r = L.ranking(s);
  assert.equal(r[0].uid, 'a');
  assert.equal(r[0].place, 1);
  assert.equal(r[1].place, 2);
  assert.equal(outcomes(s).get('a'), 'win');
  assert.equal(outcomes(s).get('b'), 'loss');
}

// Herkes Cevaplar: doğru bilen herkes puan alır.
{
  const s = room({ mode: 'herkes', maxPlayers: 3 });
  L.join(s, pl('c'), 0);
  L.start(s, 0);
  const t0 = s.showAt;
  L.answer(s, 'a', 0, 1, t0 + 1000);
  assert.equal(s.closingAt, null, 'herkes modunda ilk doğru kapatmaz');
  L.answer(s, 'b', 0, 1, t0 + 3000);
  L.answer(s, 'c', 0, 0, t0 + 4000);
  L.tick(s, t0 + 4000);
  assert.equal(s.players.find((p) => p.uid === 'a')!.score, L.pointsFor(1000, 20));
  assert.equal(s.players.find((p) => p.uid === 'b')!.score, L.pointsFor(3000, 20));
  assert.equal(s.players.find((p) => p.uid === 'c')!.score, 0);
  assert.equal(L.view(s).players.find((p) => p.uid === 'c')!.locked, false);
}

// Kopan oyuncu 30 sn'de düşer, oyun hükmen biter.
{
  const s = room();
  L.start(s, 0);
  L.disconnect(s, 'b', s.showAt);
  assert.equal(L.nextDeadline(s), Math.min(s.endsAt + L.MAX_COMP_MS, s.showAt + L.DROP_AFTER_MS));
  L.tick(s, s.endsAt + L.MAX_COMP_MS);
  L.tick(s, s.revealUntil);
  assert.equal(s.phase, 'question');
  L.tick(s, s.showAt + L.DROP_AFTER_MS);
  assert.equal(s.phase, 'finished');
  assert.equal(s.forfeit, true);
  assert.equal(L.ranking(s)[0].uid, 'a');
  assert.equal(outcomes(s).get('b'), 'loss');
}

// Geri bağlanan oyuncu kaldığı yerden döner.
{
  const s = room();
  L.start(s, 0);
  L.disconnect(s, 'b', 100);
  assert.deepEqual(L.join(s, pl('b'), 5000), { ok: true });
  assert.equal(s.players.find((p) => p.uid === 'b')!.connected, true);
}

// Lobi süresi dolunca kapanır; lobide kopan yer tutmaz.
{
  const s = room();
  L.disconnect(s, 'b', 10);
  assert.equal(s.players.length, 1);
  L.tick(s, L.LOBBY_TTL_MS);
  assert.equal(s.phase, 'closed');
}

// Günlük hakkı biten oyuncu varken başlamaz.
{
  const s = room();
  s.players[1].dayPlayed = -1;
  const r = L.canStart(s, 'a');
  assert.equal(r.ok, false);
  assert.match((r as any).message, /hakkını/);
  assert.equal(L.view(s).players[1].limitReached, true);
}

// Rövanş: aynı oyuncular sıfırdan.
{
  const s = room({ count: 1 }, 2);
  L.start(s, 0);
  L.answer(s, 'a', 0, 1, s.showAt + 10);
  L.tick(s, s.showAt + 10 + L.GRACE_MS);
  L.tick(s, s.revealUntil);
  assert.equal(s.phase, 'finished');
  L.rematch(s, 'm2', [q(9), q(8)], 99_000);
  assert.equal(s.phase, 'lobby');
  assert.equal(s.matchId, 'm2');
  assert.equal(s.players.every((p) => p.score === 0), true);
}

// Soru seçimi: konulara eşit, görülmüşler sona.
{
  const pools = [
    [q(1), q(2), q(3)].map((x) => ({ ...x, categoryId: 'A' })),
    [q(4), q(5), q(6)].map((x) => ({ ...x, categoryId: 'B' })),
  ];
  const picked = pickBalanced(pools, 4, new Set(['q1', 'q2']));
  assert.equal(picked.length, 4);
  assert.equal(picked.filter((x) => x.categoryId === 'A').length, 2);
  assert.ok(picked.some((x) => x.id === 'q3'));
  assert.equal(pickBalanced(pools, 10).length, 6);
  const pq = poolDocToQuestion('x', { prompt: 'P', categoryId: 'c', options: [{ id: 'a', text: '1' }, { id: 'b', text: '2' }], correctOptionId: 'b' });
  assert.equal(pq!.correctIndex, 1);
  assert.equal(poolDocToQuestion('x', { prompt: 'P', options: [{ id: 'a', text: '1' }], correctOptionId: 'a' }), null);
}

// İstatistik, seri ve rozetler.
{
  const p = { ...pl('a'), joinedAt: 0, connected: true, disconnectedAt: null, left: false, score: 500, correct: 9, answeredMs: 1, answeredCount: 10, wonQuestions: 8, rtt: 0, tabAway: 0 };
  const now = Date.parse('2026-12-18T10:00:00Z');
  const s1 = nextStats({}, p, 'win', 500, now);
  assert.equal(s1.played, 1);
  assert.equal(s1.streak, 1);
  assert.equal(s1.week, '2026-W51');
  assert.deepEqual(earnedBadges({}, s1, p, 'kapis', []).sort(), ['duello-ilk', 'duello-kapis-ustasi']);
  const s5 = nextStats({ ...s1, streak: 4, played: 4 }, p, 'win', 10, now);
  assert.ok(earnedBadges({ played: 4 }, s5, p, 'kapis', ['duello-kapis-ustasi']).includes('duello-seri-5'));
  assert.equal(nextStats(s5, p, 'loss', 0, now).streak, 0);
  assert.equal(nextStats(s5, p, 'draw', 0, now).streak, 5);
}

// Kodlar ve tarih yardımcıları.
assert.equal(normalizeRoomCode(' k7m 4px '), 'K7M4PX');
assert.equal(normalizeRoomCode('K7M4P0'), null, '0 alfabede yok');
assert.equal(normalizeRoomCode('ABC'), null);
assert.equal(L.randomCode(() => 0), '222222');
assert.equal(normalizeFriendCode('odi 7k3p'), 'ODI-7K3P');
assert.equal(normalizeFriendCode('7K3P'), 'ODI-7K3P');
assert.equal(normalizeFriendCode('ODI-7K3'), null);
assert.equal(istanbulDay(Date.parse('2026-12-17T22:30:00Z')), '2026-12-18');
assert.equal(istanbulWeek(Date.parse('2026-01-01T12:00:00Z')), '2026-W01');

// Oda ayarı temizliği.
{
  const c = cleanConfig({ refs: ['a', 'a', 'bad id'], count: 99, secPerQ: 7, maxPlayers: 50, hostPlays: false, classId: 'x' }, false);
  assert.deepEqual(c.refs, ['a']);
  assert.equal(c.count, 10);
  assert.equal(c.secPerQ, 20);
  assert.equal(c.maxPlayers, 8);
  assert.equal(c.hostPlays, true, 'öğrenci oynamadan oda kuramaz');
  assert.equal(c.classId, null);
  const t = cleanConfig({ refs: ['a'], maxPlayers: 50, hostPlays: false, classId: 'cls1', mode: 'herkes' }, true);
  assert.equal(t.maxPlayers, 40);
  assert.equal(t.hostPlays, false);
  assert.equal(t.mode, 'herkes');
  assert.throws(() => cleanConfig({ refs: [] }, false));
  const env = { APP_URL: 'https://school.odivon.com' } as any;
  assert.equal(isAllowedOrigin('https://school.odivon.com', env), true);
  assert.equal(isAllowedOrigin('https://evil.example', env), false);
}

console.log('duel tests ok');

// Uzun sorular düelloya gelmez; kısa soru yetmezse en kısa uzunlarla tamamlanır.
{
  const { isDuelSized, preferDuelSized, DUEL_MAX_PROMPT_CHARS } = await import('../../src/app/core/duel');
  const short = { prompt: '3 + 4 kaçtır?', options: ['5', '6', '7', '8'] };
  const longPrompt = { prompt: 'a'.repeat(DUEL_MAX_PROMPT_CHARS + 1), options: ['1', '2'] };
  const longOptions = { prompt: 'Hangisi doğrudur?', options: ['x'.repeat(80), 'y'.repeat(80), 'z'.repeat(80)] };
  assert.equal(isDuelSized(short), true);
  assert.equal(isDuelSized(longPrompt), false, 'uzun soru kökü');
  assert.equal(isDuelSized(longOptions), false, 'uzun şıklar');
  assert.deepEqual(preferDuelSized([longPrompt, short, longOptions], 1), [short]);
  assert.deepEqual(preferDuelSized([longPrompt, short, longOptions], 2), [short, longPrompt], 'en kısa uzunla tamamlar');
}

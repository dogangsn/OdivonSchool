import { ClockSync } from './services/duel-live';
import { rankLeague } from './services/friends';
import { groupBySubject } from '../features/duel-live/duel-hub/duel-hub';
import { DuelStats, istanbulDay, istanbulWeek, normalizeRoomCode } from '../models/duel-live';
import { TestCategory } from '../models/test-category';

describe('Düello 2.0 yardımcıları', () => {
  it('oda kodunu sadeleştirir, karışan harfleri reddeder', () => {
    expect(normalizeRoomCode('k7m-4px')).toBe('K7M4PX');
    expect(normalizeRoomCode('K7M4PO')).toBeNull();
    expect(normalizeRoomCode('K7M4P')).toBeNull();
    expect(normalizeRoomCode(null)).toBeNull();
  });

  it('İstanbul gününü ve haftasını hesaplar', () => {
    expect(istanbulDay(Date.parse('2026-12-17T21:30:00Z'))).toBe('2026-12-18');
    expect(istanbulWeek(Date.parse('2026-12-18T09:00:00Z'))).toBe('2026-W51');
  });

  it('saat farkını en düşük gecikmeli ölçümden alır', () => {
    const c = new ClockSync();
    c.add(1000, 6100, 1200); // rtt 200, offset 5000
    c.add(2000, 7010, 2020); // rtt 20, offset 5000
    c.add(3000, 9000, 3600); // rtt 600, offset 5700 (gürültü)
    expect(c.offset).toBe(5000);
    expect(c.rtt).toBe(600);
    expect(c.quality).toBe('bad');
  });

  it('arkadaş ligini bu haftanın galibiyetine göre sıralar', () => {
    const week = istanbulWeek(Date.now());
    const s = (uid: string, weekWins: number, weekPoints: number, w = week) =>
      ({ uid, name: uid, avatar: null, week: w, weekWins, weekPoints } as DuelStats);
    const rows = rankLeague([s('a', 2, 500), s('b', 3, 100), s('c', 9, 900, '2000-W01'), s('me', 2, 500)], 'me', week);
    expect(rows.map((r) => r.uid)).toEqual(['b', 'a', 'me', 'c']);
    expect(rows[2].place).toBe(2);
    expect(rows[2].me).toBeTrue();
    expect(rows[3].weekWins).toBe(0);
  });

  it('konuları derslere göre gruplar', () => {
    const cat = (id: string, subject: string, order: number) => ({ id, subject, topic: id, order, level: 'ortaokul' } as TestCategory);
    const g = groupBySubject([cat('b', 'Matematik', 2), cat('t', 'Türkçe', 1), cat('a', 'Matematik', 1)]);
    expect(g.map((x) => x.subject)).toEqual(['Matematik', 'Türkçe']);
    expect(g[0].topics.map((t) => t.id)).toEqual(['a', 'b']);
  });
});

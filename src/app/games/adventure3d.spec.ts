import {
  ADVENTURES,
  HEROES,
  adventurePoints,
  adventureSet,
  adventureSetsFor,
  adventureStars,
  heroById,
  islandRounds,
  roundsFor,
  runnerRounds,
  towerRounds,
} from './adventure3d';
import { ALL_BADGES } from './scoring';

function seeded(seed = 7): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

describe('3B Macera', () => {
  it('has three adventures and four heroes', () => {
    expect(ADVENTURES.map((a) => a.id)).toEqual(['kosu', 'kule', 'ada']);
    expect(HEROES.length).toBe(4);
    expect(heroById('yok').id).toBe('odi');
    expect(heroById('kurbi').name).toBe('Kurbi');
  });

  it('offers sets for every adventure in every sınıf 1-4', () => {
    for (let g = 1; g <= 4; g++) {
      for (const a of ADVENTURES) expect(adventureSetsFor(a.id, g).length).withContext(`${a.id} ${g}`).toBeGreaterThan(0);
    }
  });

  it('finds a set by id', () => {
    expect(adventureSet('kosu', 'g3-carpim-tablosu')?.grade).toBe(3);
    expect(adventureSet('kosu', 'yok')).toBeUndefined();
  });

  it('builds valid rounds for every set', () => {
    for (let g = 1; g <= 4; g++) {
      for (const a of ADVENTURES) {
        for (const s of adventureSetsFor(a.id, g)) {
          const rounds = roundsFor(a.id, s.setId, seeded(g * 31 + s.setId.length));
          expect(rounds.length).withContext(`${a.id}/${s.setId}`).toBeGreaterThanOrEqual(3);
          for (const r of rounds) {
            expect(r.options.length).toBe(a.id === 'kule' ? 2 : 3);
            expect(new Set(r.options).size).withContext(`${a.id}/${s.setId}: ${r.options}`).toBe(r.options.length);
            expect(r.correct).toBeGreaterThanOrEqual(0);
            expect(r.correct).toBeLessThan(r.options.length);
            expect(r.prompt.length).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('runner rounds do not repeat a question', () => {
    const r = runnerRounds('g3-carpim-tablosu', 10, seeded(3));
    expect(r.length).toBe(10);
    expect(new Set(r.map((x) => x.prompt)).size).toBe(10);
  });

  it('tower rounds are Doğru / Yanlış with both answers present', () => {
    const r = towerRounds('saglikli-yasam', 10, seeded(5));
    expect(r.every((x) => x.options[0] === 'Doğru' && x.options[1] === 'Yanlış')).toBeTrue();
    expect(r.some((x) => x.correct === 0)).toBeTrue();
    expect(r.some((x) => x.correct === 1)).toBeTrue();
  });

  it('island rounds put the real pair among the choices', () => {
    const r = islandRounds('es-anlamli', 8, seeded(9));
    const siyah = r.find((x) => x.prompt === 'siyah');
    if (siyah) expect(siyah.options[siyah.correct]).toBe('kara');
    expect(r.length).toBe(8);
  });

  it('scores and stars', () => {
    expect(adventurePoints(0)).toBe(100);
    expect(adventurePoints(10)).toBe(150);
    expect(adventureStars(10, 10)).toBe(3);
    expect(adventureStars(7, 10)).toBe(2);
    expect(adventureStars(2, 10)).toBe(1);
    expect(adventureStars(0, 10)).toBe(0);
  });

  it('has a badge for a flawless adventure', () => {
    expect(ALL_BADGES.some((b) => b.id === 'macera-kahramani')).toBeTrue();
  });
});

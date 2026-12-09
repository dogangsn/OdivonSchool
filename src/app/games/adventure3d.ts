import { SPEED_PRESETS, generateProblem, presetById, shuffled, Difficulty } from './math-generator';
import { MATCH_SETS, matchSetById } from './match-sets';
import { TRUEFALSE_SETS, statementsForGame, trueFalseSetById, answerLabel } from './truefalse-sets';

/**
 * 3B Macera oyunları: the same learning content as Hız Turu, Doğru/Yanlış and
 * Eşleştir, played by an animated 3D hero (see features/games/adventure3d).
 * Everything here is plain logic so it can be unit-tested without WebGL.
 */

export type AdventureId = 'kosu' | 'kule' | 'ada';

export interface AdventureDef {
  id: AdventureId;
  title: string;
  emoji: string;
  /** One line for the hub tile and the intro screen. */
  pitch: string;
  /** How to play, shown on the intro screen. */
  howTo: string;
  rounds: number;
}

export const ADVENTURES: AdventureDef[] = [
  {
    id: 'kosu',
    title: 'Sayı Koşusu',
    emoji: '🏃',
    pitch: 'Kahramanın koşuyor, doğru cevabın kapısından geç!',
    howTo: 'Yolda üç kapı belirir. Doğru cevabın yazdığı kapıyı seç, kahramanın o şeride geçip kapıdan koşsun.',
    rounds: 10,
  },
  {
    id: 'kule',
    title: 'Kule Ustası',
    emoji: '🏗️',
    pitch: 'Her doğru cevap kuleye bir kat ekler. En yükseğe çık!',
    howTo: 'Cümleyi oku: doğru mu, yanlış mı? Bilirsen blok kuleye oturur ve kahramanın bir kat yükselir.',
    rounds: 10,
  },
  {
    id: 'ada',
    title: 'Ada Atlama',
    emoji: '🏝️',
    pitch: 'Doğru eşi taşıyan adaya zıpla, karşı kıyıya ulaş!',
    howTo: 'Önündeki üç adadan doğru eşi taşıyana zıpla. Yanlış ada suya batar, dikkat et!',
    rounds: 8,
  },
];

export function adventureById(id: string): AdventureDef | undefined {
  return ADVENTURES.find((a) => a.id === id);
}

// ------------------------------------------------------------------ heroes

export type HeroId = 'odi' | 'fistik' | 'pamuk' | 'kurbi';

export interface HeroDef {
  id: HeroId;
  name: string;
  emoji: string;
  /** Short personality line shown under the name. */
  tagline: string;
  /** What the hero says when it cheers (spoken + shown). */
  cheers: string[];
}

export const HEROES: HeroDef[] = [
  { id: 'odi', name: 'Odi', emoji: '🤖', tagline: 'Meraklı robot, her şeyi hesaplar', cheers: ['Hesap tamam!', 'Bip bop, harika!', 'Süper işlem!'] },
  { id: 'fistik', name: 'Fıstık', emoji: '🐿️', tagline: 'Çevik sincap, hiç durmaz', cheers: ['Hop, buldum!', 'Çok hızlısın!', 'Yaşasın!'] },
  { id: 'pamuk', name: 'Pamuk', emoji: '🐑', tagline: 'Yumuşacık kuzu, cesur kalpli', cheers: ['Mee, aferin!', 'Pamuk gibi oldu!', 'Bravo!'] },
  { id: 'kurbi', name: 'Kurbi', emoji: '🐸', tagline: 'Zıpzıp kurbağa, en uzağa atlar', cheers: ['Vrak, doğru!', 'Zıp diye bildin!', 'Harikasın!'] },
];

export const HERO_STORAGE_KEY = 'odivon.hero';

export function heroById(id: string | null | undefined): HeroDef {
  return HEROES.find((h) => h.id === id) ?? HEROES[0];
}

// ------------------------------------------------------------------ rounds

/** One question of an adventure, whatever the content source. */
export interface AdventureRound {
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
}

/** What the hub needs to list a playable set. */
export interface AdventureSet {
  adventure: AdventureId;
  setId: string;
  title: string;
  description: string;
  emoji: string;
  subject: string;
  /** Single grade when the set has one, otherwise null. */
  grade: number | null;
}

/** All sets an adventure can be played with for a sınıf (1-4). */
export function adventureSetsFor(adventure: AdventureId, grade: number): AdventureSet[] {
  switch (adventure) {
    case 'kosu':
      return SPEED_PRESETS.filter((p) => p.grade === grade).map((p) => ({
        adventure,
        setId: p.id,
        title: p.title,
        description: p.description,
        emoji: p.emoji,
        subject: 'Matematik',
        grade: p.grade,
      }));
    case 'kule':
      return TRUEFALSE_SETS.filter((s) => s.grades.includes(grade)).map((s) => ({
        adventure,
        setId: s.id,
        title: s.title,
        description: s.description,
        emoji: s.emoji,
        subject: s.subject,
        grade: s.grades.length === 1 ? s.grades[0] : null,
      }));
    case 'ada':
      return MATCH_SETS.filter((s) => s.grades.includes(grade) && ((s.pairs?.length ?? 0) >= 3 || !!s.mathPresetId)).map((s) => ({
        adventure,
        setId: s.id,
        title: s.title,
        description: s.description,
        emoji: s.emoji,
        subject: s.subject,
        grade: s.grades.length === 1 ? s.grades[0] : null,
      }));
  }
}

export function adventureSet(adventure: AdventureId, setId: string): AdventureSet | undefined {
  for (let g = 1; g <= 4; g++) {
    const hit = adventureSetsFor(adventure, g).find((s) => s.setId === setId);
    if (hit) return hit;
  }
  return undefined;
}

/** Three choices from Hız Turu's four: the answer and two distractors, shuffled. */
function threeOf(rng: () => number, answer: string, options: string[]): { options: string[]; correct: number } {
  const others = shuffled(rng, options.filter((o) => o !== answer)).slice(0, 2);
  const opts = shuffled(rng, [answer, ...others]);
  return { options: opts, correct: opts.indexOf(answer) };
}

/** Sayı Koşusu: generated arithmetic, getting a bit harder in the second half. */
export function runnerRounds(presetId: string, count: number, rng: () => number = Math.random): AdventureRound[] {
  const preset = presetById(presetId);
  if (!preset) return [];
  const out: AdventureRound[] = [];
  const seen = new Set<string>();
  for (let guard = 0; out.length < count && guard < count * 20; guard++) {
    const d = (out.length < count / 2 ? 1 : 2) as Difficulty;
    const p = generateProblem(preset, d, rng);
    if (seen.has(p.text)) continue;
    seen.add(p.text);
    const { options, correct } = threeOf(rng, p.answer, p.options);
    out.push({ prompt: p.text, options, correct, explanation: p.explanation });
  }
  return out;
}

/** Kule Ustası: Doğru / Yanlış statements (balanced, see statementsForGame). */
export function towerRounds(setId: string, count: number, rng: () => number = Math.random): AdventureRound[] {
  const set = trueFalseSetById(setId);
  if (!set) return [];
  return statementsForGame(set, rng, count).map((s) => ({
    prompt: s.text,
    options: [answerLabel(true), answerLabel(false)],
    correct: s.answer ? 0 : 1,
    explanation: s.explanation,
  }));
}

/** Ada Atlama: left term → pick its pair among three islands. */
export function islandRounds(setId: string, count: number, rng: () => number = Math.random): AdventureRound[] {
  const set = matchSetById(setId);
  if (!set) return [];
  let pairs: [string, string][];
  if (set.mathPresetId) {
    const preset = presetById(set.mathPresetId);
    if (!preset) return [];
    // Generated pairs with unique answers, so distractors are never also right.
    pairs = [];
    const answers = new Set<string>();
    for (let guard = 0; pairs.length < count + 4 && guard < 600; guard++) {
      const p = generateProblem(preset, 2, rng);
      if (answers.has(p.answer) || p.text.includes('?') || p.text.includes('☐')) continue;
      answers.add(p.answer);
      pairs.push([p.text, p.answer]);
    }
  } else {
    pairs = shuffled(rng, set.pairs ?? []);
  }
  const all = pairs.map((p) => p[1]);
  return pairs.slice(0, count).map(([left, right]) => {
    const wrong = shuffled(rng, Array.from(new Set(all.filter((r) => r !== right)))).slice(0, 2);
    const options = shuffled(rng, [right, ...wrong]);
    return {
      prompt: left,
      options,
      correct: options.indexOf(right),
      explanation: `${left} → ${right}`,
    };
  });
}

export function roundsFor(adventure: AdventureId, setId: string, rng: () => number = Math.random): AdventureRound[] {
  const n = adventureById(adventure)?.rounds ?? 10;
  switch (adventure) {
    case 'kosu':
      return runnerRounds(setId, n, rng);
    case 'kule':
      return towerRounds(setId, n, rng);
    case 'ada':
      return islandRounds(setId, n, rng);
  }
}

// ------------------------------------------------------------------ scoring

/** 100 per correct answer plus up to +50 for a streak. */
export function adventurePoints(streakBefore: number): number {
  return 100 + Math.min(50, 10 * Math.max(0, streakBefore));
}

export function adventureStars(correct: number, total: number): 0 | 1 | 2 | 3 {
  if (!total || !correct) return 0;
  const r = correct / total;
  if (r >= 0.9) return 3;
  if (r >= 0.7) return 2;
  return 1;
}

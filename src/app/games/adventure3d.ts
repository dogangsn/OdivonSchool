import { SPEED_PRESETS, generateProblem, presetById, shuffled, Difficulty } from './math-generator';
import { MATCH_SETS, matchSetById } from './match-sets';
import { TRUEFALSE_SETS, statementsForGame, trueFalseSetById, answerLabel } from './truefalse-sets';

/**
 * 3B Macera oyunları: the same learning content as Hız Turu, Doğru/Yanlış and
 * Eşleştir, played by an animated 3D hero (see features/games/adventure3d).
 * Everything here is plain logic so it can be unit-tested without WebGL.
 */

export type AdventureId = 'kosu' | 'kule' | 'ada' | 'labirent';

/** Adventures whose rounds come from the Firestore question pool (setId = category id). */
export const POOL_ADVENTURES: AdventureId[] = ['labirent'];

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
  {
    id: 'labirent',
    title: 'Labirent Kaçışı',
    emoji: '🌀',
    pitch: 'Doğru kapıyı aç, labirentten çıkıp hazineyi bul!',
    howTo: 'Her odada üç kapı var. Doğru cevabın kapısı açılır, yanlış kapı kilitli kalır. Sonda hazine sandığı seni bekliyor.',
    rounds: 8,
  },
];

export function adventureById(id: string): AdventureDef | undefined {
  return ADVENTURES.find((a) => a.id === id);
}

// ------------------------------------------------------------------ heroes

export type HeroId = 'odi' | 'fistik' | 'pamuk' | 'kurbi' | 'tospi' | 'ponpon' | 'bilge' | 'alev';

export interface HeroDef {
  id: HeroId;
  name: string;
  emoji: string;
  /** Short personality line shown under the name. */
  tagline: string;
  /** What the hero says when it cheers (spoken + shown). */
  cheers: string[];
  /** Player level that unlocks the hero (see games/scoring levelForXp). */
  level: number;
  premium?: boolean;
}

export const HEROES: HeroDef[] = [
  { id: 'odi', name: 'Odi', emoji: '🤖', tagline: 'Meraklı robot, her şeyi hesaplar', cheers: ['Hesap tamam!', 'Bip bop, harika!', 'Süper işlem!'], level: 1 },
  { id: 'fistik', name: 'Fıstık', emoji: '🐿️', tagline: 'Çevik sincap, hiç durmaz', cheers: ['Hop, buldum!', 'Çok hızlısın!', 'Yaşasın!'], level: 1 },
  { id: 'pamuk', name: 'Pamuk', emoji: '🐑', tagline: 'Yumuşacık kuzu, cesur kalpli', cheers: ['Mee, aferin!', 'Pamuk gibi oldu!', 'Bravo!'], level: 1 },
  { id: 'kurbi', name: 'Kurbi', emoji: '🐸', tagline: 'Zıpzıp kurbağa, en uzağa atlar', cheers: ['Vrak, doğru!', 'Zıp diye bildin!', 'Harikasın!'], level: 1 },
  { id: 'tospi', name: 'Tospi', emoji: '🐢', tagline: 'Sakin kaplumbağa, hiç pes etmez', cheers: ['Yavaş ama emin!', 'Aferin sana!', 'Tam isabet!'], level: 3 },
  { id: 'ponpon', name: 'Ponpon', emoji: '🐧', tagline: 'Neşeli penguen, buzda kayar', cheers: ['Vıy, süper!', 'Buz gibi doğru!', 'Kaydık gidiyoruz!'], level: 5 },
  { id: 'bilge', name: 'Bilge', emoji: '🦉', tagline: 'Akıllı baykuş, her kitabı okur', cheers: ['Huu, çok doğru!', 'Bilgin parlıyor!', 'Mükemmel!'], level: 7 },
  { id: 'alev', name: 'Alev', emoji: '🐲', tagline: 'Minik ejderha, cesaretin ateşi', cheers: ['Ateş gibi!', 'Rooar, doğru!', 'Efsanesin!'], level: 9 },
];

/** Kostümler: every 3D hero can wear them; they open with the player's level. */
export type CostumeId = 'yok' | 'sapka' | 'gozluk' | 'pelerin' | 'kep' | 'canta' | 'tac' | 'astronot';

export interface CostumeDef {
  id: CostumeId;
  label: string;
  emoji: string;
  level: number;
  premium?: boolean;
}

export const COSTUMES: CostumeDef[] = [
  { id: 'yok', label: 'Kostümsüz', emoji: '🙂', level: 1 },
  { id: 'sapka', label: 'Parti şapkası', emoji: '🥳', level: 2 },
  { id: 'gozluk', label: 'Kaşif gözlüğü', emoji: '👓', level: 3 },
  { id: 'pelerin', label: 'Kahraman pelerini', emoji: '🦸', level: 4 },
  { id: 'kep', label: 'Mezuniyet kepi', emoji: '🎓', level: 6 },
  { id: 'canta', label: 'Kaşif çantası', emoji: '🎒', level: 8 },
  { id: 'tac', label: 'Altın taç', emoji: '👑', level: 10 },
  { id: 'astronot', label: 'Astronot kaskı', emoji: '🧑‍🚀', level: 1, premium: true },
];

export const COSTUME_STORAGE_KEY = 'odivon.costume';

export function costumeById(id: string | null | undefined): CostumeDef {
  return COSTUMES.find((c) => c.id === id) ?? COSTUMES[0];
}

/** Hero and costume names that open exactly at `level` (for the level-up message). */
export function heroUnlocksAt(level: number): string[] {
  return [
    ...HEROES.filter((h) => !h.premium && h.level === level && level > 1).map((h) => `${h.name} (3B kahraman)`),
    ...COSTUMES.filter((c) => !c.premium && c.level === level && level > 1).map((c) => `${c.label} (kostüm)`),
  ];
}

export const HERO_STORAGE_KEY = 'odivon.hero';

export function heroById(id: string | null | undefined): HeroDef {
  return HEROES.find((h) => h.id === id) ?? HEROES[0];
}

// ------------------------------------------------------------------ rounds

/** One question of an adventure, whatever the content source. */
export interface AdventureRound {
  /** Pool question id (Labirent), for soru rotasyonu. */
  questionId?: string;
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
  /** Filled in while playing. */
  answeredRight?: boolean;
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
    case 'labirent':
      return []; // pool categories, listed from Firestore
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
    case 'labirent':
      return []; // async, see poolRounds
  }
}

/** Minimal pool question shape (models/question Question). */
export interface PoolQuestionLike {
  id: string;
  prompt: string;
  options: { id: string; text: string }[];
  correctOptionId: string;
  explanation?: string;
}

/** Labirent rounds from pool questions: the right option plus two others, shuffled. */
export function poolRounds(questions: PoolQuestionLike[], rng: () => number = Math.random): AdventureRound[] {
  const out: AdventureRound[] = [];
  for (const q of questions) {
    const right = q.options.find((o) => o.id === q.correctOptionId);
    if (!right || !q.prompt.trim()) continue;
    const others = shuffled(rng, q.options.filter((o) => o.id !== right.id && o.text.trim() && o.text !== right.text)).slice(0, 2);
    if (!others.length) continue;
    const options = shuffled(rng, [right.text, ...others.map((o) => o.text)]);
    out.push({ questionId: q.id, prompt: q.prompt, options, correct: options.indexOf(right.text), explanation: q.explanation ?? '' });
  }
  return out;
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

/**
 * Kahramanla Ders: a topic told by the student's 3B hero in six phases
 * (merak, keşfet, kavram, birlikte çöz, sen dene, hatırla). A lesson is pure
 * data — a list of beats the page plays one after another — so a new topic
 * is content, not code. `{ad}` in any text becomes the hero's name.
 */

export type LessonPhase = 'merak' | 'kesfet' | 'kavram' | 'birlikte' | 'dene' | 'hatirla';

export const LESSON_PHASES: { id: LessonPhase; label: string; emoji: string }[] = [
  { id: 'merak', label: 'Merak', emoji: '❓' },
  { id: 'kesfet', label: 'Keşfet', emoji: '🔍' },
  { id: 'kavram', label: 'Kavram', emoji: '💡' },
  { id: 'birlikte', label: 'Birlikte', emoji: '🤝' },
  { id: 'dene', label: 'Sen dene', emoji: '✏️' },
  { id: 'hatirla', label: 'Hatırla', emoji: '⭐' },
];

/** What the 3B scene shows. `shares` are slice sizes of one cake (sum 1); `filled` slices get strawberries. */
export type LessonScene =
  | { kind: 'empty' }
  | { kind: 'cake'; shares: number[]; filled?: number }
  | { kind: 'compare'; left: { shares: number[]; filled: number; label: string }; right: { shares: number[]; filled: number; label: string } };

/** The hero's body language while a beat plays. */
export type LessonPose = 'idle' | 'talk' | 'point' | 'think' | 'cheer' | 'sad';

export type LessonBeat =
  /** The hero says a line; the scene and an optional concept card change with it. */
  | { kind: 'say'; phase: LessonPhase; text: string; pose?: LessonPose; scene?: LessonScene; card?: { title: string; text: string } }
  /** The child cuts the cake on the table into `parts` equal slices (button or a tap on the cake). */
  | { kind: 'cut'; phase: LessonPhase; prompt: string; parts: number; filled?: number; after: string }
  /**
   * A question. First wrong answer → the hero gives `hint` and the child tries again;
   * second wrong → `explain` is shown. `pickScene`: options map to the scene's objects (tap a cake).
   */
  | {
      kind: 'ask';
      phase: LessonPhase;
      prompt: string;
      options: string[];
      correct: number;
      hint: string;
      explain: string;
      praise: string;
      scene?: LessonScene;
      pickScene?: boolean;
      /** The hero made this mistake on purpose; the child corrects it. */
      heroMistake?: boolean;
    }
  /** A few practice rounds from an existing 3B Macera generator. */
  | { kind: 'practice'; phase: LessonPhase; presetId: string; count: number; intro: string }
  /** The take-away card. */
  | { kind: 'remember'; phase: LessonPhase; text: string; items: string[] };

export interface HeroLesson {
  slug: string;
  title: string;
  emoji: string;
  subject: string;
  grades: number[];
  /** MEB kazanım kodu(ları). */
  outcomes: string[];
  summary: string;
  /** Which 3B world the lesson happens in. */
  world: 'pasta';
  minutes: number;
  beats: LessonBeat[];
}

const HALF = [0.5, 0.5];
const QUARTER = [0.25, 0.25, 0.25, 0.25];

export const HERO_LESSONS: HeroLesson[] = [
  {
    slug: 'kesir-yarim-ceyrek',
    title: 'Bütün, Yarım ve Çeyrek',
    emoji: '🎂',
    subject: 'Matematik',
    grades: [2, 3],
    outcomes: ['MAT.2.1.6', 'MAT.3.1.6'],
    summary: 'Kahramanınla pastanede pastayı eş parçalara böl; yarım ile çeyreği keşfet.',
    world: 'pasta',
    minutes: 6,
    beats: [
      // 1. Merak
      { kind: 'say', phase: 'merak', pose: 'talk', scene: { kind: 'cake', shares: [1] }, text: 'Merhaba, ben {ad}! Odivon Pastanesi’ne hoş geldin.' },
      { kind: 'say', phase: 'merak', pose: 'think', text: 'Bir sorunum var: tek bir pastam var ama arkadaşlarım geldi. Herkese eşit pay vermeliyim.' },
      { kind: 'say', phase: 'merak', pose: 'point', text: 'Bu pasta şu an bir BÜTÜN. Hiç kesilmedi. Bana yardım eder misin?' },
      // 2. Keşfet
      { kind: 'say', phase: 'kesfet', pose: 'talk', text: 'Önce iki arkadaşım için keselim. Pastayı tam ortadan ikiye böl.' },
      { kind: 'cut', phase: 'kesfet', prompt: 'Pastayı 2 eş parçaya kes', parts: 2, filled: 1, after: 'İki parça da aynı büyüklükte! Her birine YARIM denir.' },
      { kind: 'say', phase: 'kesfet', pose: 'point', text: 'Çilekli parça pastanın yarısı. Öbür parça da yarısı. İki yarım bir bütün eder.' },
      { kind: 'say', phase: 'kesfet', pose: 'talk', text: 'Şimdi iki arkadaşım daha geldi, dört kişi olduk. Her yarımı da ikiye bölelim.' },
      { kind: 'cut', phase: 'kesfet', prompt: 'Pastayı 4 eş parçaya kes', parts: 4, filled: 1, after: 'Dört eş parça oldu. Her birine ÇEYREK denir.' },
      {
        kind: 'ask',
        phase: 'kesfet',
        scene: { kind: 'cake', shares: [0.62, 0.38], filled: 1 },
        prompt: 'Ben de böyle kestim. Bu iki parça eş mi?',
        options: ['Evet, eş', 'Hayır, eş değil'],
        correct: 1,
        hint: 'Çilekli parçaya bak. Öbür parçayla aynı büyüklükte mi?',
        explain: 'Parçalardan biri büyük, biri küçük. Eş olmayan parçalara yarım diyemeyiz.',
        praise: 'Doğru! Biri büyük kaldı. Yarım olması için parçalar EŞ olmalı.',
      },
      // 3. Kavram
      {
        kind: 'say',
        phase: 'kavram',
        pose: 'point',
        scene: { kind: 'cake', shares: HALF, filled: 1 },
        card: { title: 'Yarım', text: 'Bir bütünü 2 eş parçaya bölersek her parça YARIM olur.' },
        text: 'Bir bütünü iki eş parçaya bölersek her parça yarım olur.',
      },
      {
        kind: 'say',
        phase: 'kavram',
        pose: 'point',
        scene: { kind: 'cake', shares: QUARTER, filled: 1 },
        card: { title: 'Çeyrek', text: 'Bir bütünü 4 eş parçaya bölersek her parça ÇEYREK olur.' },
        text: 'Dört eş parçaya bölersek her parça çeyrek olur. Unutma: parçalar mutlaka eş olmalı!',
      },
      // 4. Birlikte çöz (the hero's deliberate mistake)
      {
        kind: 'say',
        phase: 'birlikte',
        pose: 'think',
        scene: { kind: 'compare', left: { shares: HALF, filled: 1, label: 'Yarım' }, right: { shares: QUARTER, filled: 1, label: 'Çeyrek' } },
        text: 'Hmm, hangisi daha büyük dilim: yarım mı, çeyrek mi? Bence çeyrek! Çünkü 4, 2’den büyük.',
      },
      {
        kind: 'ask',
        phase: 'birlikte',
        heroMistake: true,
        pickScene: true,
        prompt: '{ad} haklı mı? Daha büyük olan çilekli dilime dokun.',
        options: ['Yarım', 'Çeyrek'],
        correct: 0,
        hint: 'İki çilekli dilimi karşılaştır. Hangisi tabakta daha çok yer kaplıyor?',
        explain: 'Yarım dilim, çeyrek dilimin iki katı. Pastayı ne kadar çok parçaya bölersek dilimler o kadar küçülür.',
        praise: 'Haklısın, ben yanıldım! Ne kadar çok parçaya bölersek dilimler o kadar küçülür. Yarım, çeyrekten büyük.',
      },
      {
        kind: 'ask',
        phase: 'birlikte',
        scene: { kind: 'cake', shares: QUARTER, filled: 2 },
        prompt: 'Peki iki çeyrek yan yana gelince ne olur?',
        options: ['Bir bütün', 'Bir yarım', 'Bir çeyrek'],
        correct: 1,
        hint: 'Çilekli iki dilim pastanın ne kadarını kaplıyor? Pastayı ortadan ikiye ayıran çizgiyi düşün.',
        explain: 'İki çeyrek yan yana gelince pastanın yarısını kaplar: iki çeyrek bir yarım eder.',
        praise: 'Süper! İki çeyrek bir yarım eder. Dört çeyrek de bir bütün.',
      },
      // 5. Sen dene
      { kind: 'practice', phase: 'dene', presetId: 'kesir-yarim-ceyrek', count: 3, intro: 'Şimdi sıra sende! Pastanede üç sipariş var.' },
      // 6. Hatırla
      {
        kind: 'remember',
        phase: 'hatirla',
        text: 'Bugün pastanede çok şey öğrendik!',
        items: ['Kesilmemiş pasta bir BÜTÜN.', '2 eş parçanın her biri YARIM, 4 eş parçanın her biri ÇEYREK.', 'Parçalar mutlaka eş olmalı.', 'Çok parça, küçük dilim: yarım çeyrekten büyük.'],
      },
    ],
  },
];

export function heroLessonBySlug(slug: string): HeroLesson | undefined {
  return HERO_LESSONS.find((l) => l.slug === slug);
}

export function heroLessonsForGrade(grade: number): HeroLesson[] {
  return HERO_LESSONS.filter((l) => l.grades.includes(grade));
}

/** Puts the hero's name into a line. */
export function lessonText(text: string, heroName: string): string {
  return text.replace(/\{ad\}/g, heroName);
}

/** Index of each phase's first beat, for the phase strip. */
export function phaseOf(lesson: HeroLesson, index: number): LessonPhase {
  const b = lesson.beats[Math.max(0, Math.min(index, lesson.beats.length - 1))];
  return b.phase;
}

/** Graded items in a lesson: every question plus every practice round. */
export function gradedCount(lesson: HeroLesson): number {
  return lesson.beats.reduce((n, b) => n + (b.kind === 'ask' ? 1 : b.kind === 'practice' ? b.count : 0), 0);
}

/** The scene in force at a beat: the last scene set at or before it. */
export function sceneAt(lesson: HeroLesson, index: number): LessonScene {
  for (let i = Math.min(index, lesson.beats.length - 1); i >= 0; i--) {
    const b = lesson.beats[i];
    if ((b.kind === 'say' || b.kind === 'ask') && b.scene) return b.scene;
    if (b.kind === 'cut') return { kind: 'cake', shares: Array(b.parts).fill(1 / b.parts), filled: b.filled };
  }
  return { kind: 'empty' };
}

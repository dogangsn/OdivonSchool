import { Component, ElementRef, HostListener, OnDestroy, computed, effect, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { GameResult } from '../games/game-result/game-result';
import { GameProgressService } from '../../core/services/game-progress';
import { AuthService } from '../../core/services/auth';
import { isUnlocked } from '../../core/avatar';
import { GameMistake, GameOutcome, GameReward } from '../../games/game-models';
import { AdventureRound, COSTUME_STORAGE_KEY, HERO_STORAGE_KEY, HEROES, HeroDef, HeroId, adventureStars, costumeById, heroById, roundsFor } from '../../games/adventure3d';
import { setSoundEnabled, sfx, soundEnabled, speakLine, speechSupported, stopSpeaking } from '../../games/sound';
import { webglAvailable } from '../animations3d/stage';
import { HeroLesson, LESSON_PHASES, LessonBeat, LessonScene, heroLessonBySlug, lessonText } from '../../core/hero-lessons';
import type { LessonStage } from './lesson-world3d';

type Stage = 'intro' | 'lesson' | 'done';
/** What the current beat waits for. */
type Wait = 'none' | 'next' | 'do' | 'answer' | 'reveal' | 'practice' | 'practice-learn' | 'finish';

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Optional.
  }
}

const VOICE_KEY = 'odivon.lessonVoice';

/** /konu/:slug — Kahramanla Ders: the student's 3B hero tells a topic in six phases. */
@Component({
  selector: 'app-hero-lesson-page',
  imports: [RouterLink, GameResult],
  templateUrl: './hero-lesson-page.html',
  styleUrls: ['../games/adventure3d/adventure-game.scss', './hero-lesson-page.scss'],
})
export class HeroLessonPage implements OnDestroy {
  private route = inject(ActivatedRoute);
  private auth = inject(AuthService);
  private progress = inject(GameProgressService);
  private canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private hostRef = viewChild<ElementRef<HTMLElement>>('host');

  readonly lesson: HeroLesson | undefined = heroLessonBySlug(this.route.snapshot.paramMap.get('slug') ?? '');
  readonly phases = LESSON_PHASES;
  readonly heroes = HEROES;
  readonly webgl = webglAvailable();
  readonly canSpeak = speechSupported();

  private user = toSignal(this.auth.appUser$, { initialValue: null });
  hero = signal<HeroId>(heroById(stored(HERO_STORAGE_KEY)).id);
  heroDef = computed(() => heroById(this.hero()));
  private allOpen = computed(() => {
    const r = this.user()?.role;
    return r === 'teacher' || r === 'admin';
  });
  unlocked = (h: HeroDef | { level: number; premium?: boolean }) => this.allOpen() || isUnlocked({ id: '', label: '', ...h }, this.user());

  stage = signal<Stage>('intro');
  loading = signal(true);
  /** Narration: on by default where the device can speak. */
  voice = signal(this.canSpeak && stored(VOICE_KEY) !== 'off');
  sound = signal(soundEnabled());

  index = signal(0);
  wait = signal<Wait>('none');
  line = signal<string>('');
  /** The bubble types the line out, a few letters at a time. */
  shown = signal<string>('');
  private typer: ReturnType<typeof setInterval> | null = null;
  private typing = effect(() => {
    const l = this.line();
    if (this.typer) clearInterval(this.typer);
    this.typer = null;
    if (!l) {
      this.shown.set('');
      return;
    }
    let n = 0;
    this.shown.set('');
    this.world?.nudge();
    this.typer = setInterval(() => {
      n = Math.min(l.length, n + 2);
      this.shown.set(l.slice(0, n));
      if (n >= l.length && this.typer) {
        clearInterval(this.typer);
        this.typer = null;
      }
    }, 28);
  });
  card = signal<{ title: string; text: string } | null>(null);
  remember = signal<string[] | null>(null);
  tries = signal(0);
  disabled = signal<number[]>([]);
  picked = signal<number | null>(null);
  explain = signal<string | null>(null);

  practice = signal<(AdventureRound & { scene?: LessonScene })[]>([]);
  pIndex = signal(0);
  pRound = computed(() => (this.wait() === 'practice' || this.wait() === 'practice-learn' ? this.practice()[this.pIndex()] ?? null : null));

  outcome = signal<GameOutcome | null>(null);
  reward = signal<GameReward | null>(null);

  beat = computed<LessonBeat | null>(() => this.lesson?.beats[this.index()] ?? null);
  phase = computed(() => this.beat()?.phase ?? 'merak');
  phaseIdx = computed(() => this.phases.findIndex((p) => p.id === this.phase()));
  progressPct = computed(() => (this.lesson ? (this.index() / this.lesson.beats.length) * 100 : 0));
  /** Options of the current question or practice round. */
  options = computed<string[]>(() => {
    const b = this.beat();
    if (this.pRound()) return this.pRound()!.options;
    return b?.kind === 'ask' && (this.wait() === 'answer' || this.wait() === 'reveal' || this.picked() !== null) ? b.options : [];
  });
  correctIdx = computed(() => {
    const b = this.beat();
    if (this.pRound()) return this.pRound()!.correct;
    return b?.kind === 'ask' ? b.correct : -1;
  });

  private world: LessonStage | null = null;
  private creating = false;
  private destroyed = false;
  /** Bumped whenever the lesson moves on, so a narration that ends late doesn't advance twice. */
  private token = 0;
  private correct = 0;
  private total = 0;
  private score = 0;
  private mistakes: GameMistake[] = [];
  private startedAt = 0;

  constructor() {
    effect(() => {
      const c = this.canvasRef()?.nativeElement;
      const h = this.hostRef()?.nativeElement;
      if (c && h && !this.world && !this.creating && this.lesson && this.webgl) void this.createWorld(c, h);
    });
    effect(() => {
      if (!this.unlocked(this.heroDef())) this.hero.set(HEROES[0].id);
    });
  }

  private async createWorld(canvas: HTMLCanvasElement, host: HTMLElement) {
    this.creating = true;
    this.loading.set(true);
    try {
      const { createLessonWorld } = await import('./lesson-world3d');
      if (this.destroyed || !this.lesson) return;
      const costume = costumeById(stored(COSTUME_STORAGE_KEY));
      this.world = createLessonWorld(this.lesson.world, canvas, host, this.hero(), this.unlocked(costume) ? costume.id : 'yok');
      // The intro shows the lesson's opening scene.
      const first = this.lesson.beats.find((b) => (b.kind === 'say' || b.kind === 'ask') && b.scene);
      if (first && (first.kind === 'say' || first.kind === 'ask') && first.scene) this.world.showScene(first.scene);
    } finally {
      this.creating = false;
      this.loading.set(false);
    }
  }

  chooseHero(h: HeroDef) {
    if (!this.unlocked(h)) {
      this.line.set(`${h.name} ${h.level}. seviyede açılır`);
      return;
    }
    this.hero.set(h.id);
    store(HERO_STORAGE_KEY, h.id);
    this.world?.setHero(h.id);
    this.line.set(h.cheers[0]);
  }

  start() {
    if (!this.lesson) return;
    this.correct = 0;
    this.total = 0;
    this.score = 0;
    this.mistakes = [];
    this.startedAt = Date.now();
    this.outcome.set(null);
    this.reward.set(null);
    this.stage.set('lesson');
    void this.enter(0);
  }

  private t(text: string): string {
    return lessonText(text, this.heroDef().name);
  }

  /** Shows a line in the bubble and reads it when narration is on. Resolves when it is said. */
  private async say(text: string): Promise<void> {
    const line = this.t(text);
    this.line.set(line);
    if (this.voice()) await speakLine(line);
  }

  /** After a line: narration on → move on by itself; off → wait for "Devam". */
  private async afterLine(token: number) {
    this.wait.set('next');
    if (!this.voice()) return;
    await new Promise((r) => setTimeout(r, 700));
    if (token === this.token && this.wait() === 'next') this.next();
  }

  private async enter(i: number) {
    const lesson = this.lesson!;
    const token = ++this.token;
    this.index.set(i);
    this.tries.set(0);
    this.disabled.set([]);
    this.picked.set(null);
    this.explain.set(null);
    this.wait.set('none');
    const b = lesson.beats[i];
    if (!b) return;
    if (b.kind !== 'say') this.card.set(null);
    const w = this.world;
    switch (b.kind) {
      case 'say':
        this.card.set(b.card ?? null);
        if (b.scene) w?.showScene(b.scene);
        w?.pose(b.pose ?? 'talk');
        await this.say(b.text);
        if (token !== this.token) return;
        w?.pose('idle');
        await this.afterLine(token);
        return;
      case 'do':
        w?.pose('point');
        this.wait.set('do');
        await this.say(b.prompt);
        return;
      case 'ask':
        if (b.scene) w?.showScene(b.scene);
        w?.pose(b.heroMistake ? 'think' : 'talk');
        this.wait.set('answer');
        await this.say(b.prompt);
        if (token === this.token) w?.pose('idle');
        return;
      case 'practice':
        this.practice.set(b.rounds ? b.rounds.slice(0, b.count) : b.adventure && b.setId ? roundsFor(b.adventure, b.setId).slice(0, b.count) : []);
        this.pIndex.set(0);
        w?.pose('talk');
        await this.say(b.intro);
        if (token !== this.token) return;
        this.showPractice();
        return;
      case 'remember':
        this.remember.set(b.items);
        void w?.celebrate();
        this.wait.set('finish');
        await this.say(b.text);
        for (const item of b.items) {
          if (token !== this.token || !this.voice()) break;
          await speakLine(this.t(item));
        }
        return;
    }
  }

  next() {
    if (!this.lesson || this.stage() !== 'lesson') return;
    stopSpeaking();
    if (this.wait() === 'practice-learn') {
      this.nextPractice();
      return;
    }
    const i = this.index() + 1;
    if (i >= this.lesson.beats.length) void this.finish();
    else void this.enter(i);
  }

  async doNow() {
    const b = this.beat();
    if (b?.kind !== 'do' || this.wait() !== 'do') return;
    const token = ++this.token;
    this.wait.set('none');
    stopSpeaking();
    sfx.flip();
    await this.world?.act(b.action);
    if (token !== this.token) return;
    sfx.correct();
    await this.say(b.after);
    if (token !== this.token) return;
    await this.afterLine(token);
  }

  async choose(i: number) {
    if (this.pRound()) return this.choosePractice(i);
    const b = this.beat();
    if (b?.kind !== 'ask' || this.wait() !== 'answer' || this.disabled().includes(i) || i < 0 || i >= b.options.length) return;
    const token = ++this.token;
    stopSpeaking();
    this.picked.set(i);
    const w = this.world;
    if (i === b.correct) {
      if (this.tries() === 0) {
        this.correct++;
        this.score += 10;
      }
      this.total++;
      this.wait.set('none');
      sfx.correct();
      void w?.react(true);
      await this.say(b.praise);
      if (token !== this.token) return;
      await this.afterLine(token);
      return;
    }
    sfx.wrong();
    if (this.tries() === 0) {
      this.mistakes.push({ prompt: this.t(b.prompt), correctAnswer: b.options[b.correct], given: b.options[i] });
    }
    this.tries.update((n) => n + 1);
    this.disabled.update((d) => [...d, i]);
    if (this.tries() === 1 && b.options.length > 2) {
      void w?.react(false);
      await this.say(b.hint);
      return;
    }
    if (this.tries() === 1) {
      // Two options: a hint, then one more try would be a give-away; show the answer instead.
      void w?.react(false);
    }
    this.total++;
    this.wait.set('reveal');
    this.picked.set(b.correct);
    this.explain.set(this.t(b.explain));
    if (b.pickScene) void w?.highlight(b.correct);
    await this.say(b.explain);
  }

  private showPractice() {
    const r = this.practice()[this.pIndex()];
    if (!r) {
      this.next();
      return;
    }
    this.picked.set(null);
    this.explain.set(null);
    if (r.scene) this.world?.showScene(r.scene);
    this.world?.showRound(r);
    this.wait.set('practice');
    this.line.set(r.prompt);
    if (this.voice()) void speakLine(`${r.prompt} ${r.options.join(', ')}`);
  }

  private async choosePractice(i: number) {
    const r = this.pRound();
    if (!r || this.wait() !== 'practice' || i < 0 || i >= r.options.length) return;
    const token = ++this.token;
    stopSpeaking();
    this.picked.set(i);
    this.total++;
    const ok = i === r.correct;
    this.wait.set('none');
    if (ok) {
      this.correct++;
      this.score += 10;
      sfx.correct();
      this.line.set(this.heroDef().cheers[this.pIndex() % this.heroDef().cheers.length]);
      await this.world?.playAnswer(i, true, r.correct);
      if (token === this.token) this.nextPractice();
      return;
    }
    sfx.wrong();
    this.mistakes.push({ prompt: r.prompt, correctAnswer: r.options[r.correct], given: r.options[i] });
    await this.world?.playAnswer(i, false, r.correct);
    if (token !== this.token) return;
    this.wait.set('practice-learn');
    this.explain.set(r.explanation);
    if (this.voice()) void speakLine(r.explanation);
  }

  private nextPractice() {
    if (this.pIndex() + 1 >= this.practice().length) {
      this.wait.set('none');
      this.practice.set([]);
      const i = this.index() + 1;
      if (i >= this.lesson!.beats.length) void this.finish();
      else void this.enter(i);
      return;
    }
    this.pIndex.update((n) => n + 1);
    this.showPractice();
  }

  async finish() {
    const lesson = this.lesson;
    if (!lesson || this.stage() !== 'lesson') return;
    ++this.token;
    stopSpeaking();
    sfx.finish();
    const outcome: GameOutcome = {
      gameType: 'adventure',
      gameKey: `konu-${lesson.slug}`,
      title: `Kahramanla Ders · ${lesson.title}`,
      subject: lesson.subject,
      grade: lesson.grades.length === 1 ? lesson.grades[0] : null,
      score: this.score,
      stars: adventureStars(this.correct, Math.max(1, this.total)),
      correct: this.correct,
      total: this.total,
      durationMs: Date.now() - this.startedAt,
      mistakes: this.mistakes,
    };
    this.disposeWorld();
    this.remember.set(null);
    this.card.set(null);
    this.outcome.set(outcome);
    this.stage.set('done');
    this.reward.set(await this.progress.complete(outcome, null, false));
  }

  replay() {
    this.outcome.set(null);
    this.reward.set(null);
    this.index.set(0);
    this.wait.set('none');
    this.line.set('');
    this.stage.set('intro');
  }

  canvasClick(ev: MouseEvent) {
    const w = this.world;
    if (!w) return;
    if (this.wait() === 'do' && w.hitsTarget(ev)) {
      void this.doNow();
      return;
    }
    const b = this.beat();
    if (this.wait() === 'answer' && b?.kind === 'ask' && b.pickScene) {
      const i = w.pickOption(ev);
      if (i !== null) void this.choose(i);
    }
  }

  replayLine() {
    const l = this.line();
    if (l) void speakLine(l);
  }

  toggleVoice() {
    const on = !this.voice();
    this.voice.set(on);
    store(VOICE_KEY, on ? 'on' : 'off');
    if (!on) stopSpeaking();
  }

  toggleSound() {
    const on = !this.sound();
    this.sound.set(on);
    setSoundEnabled(on);
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent) {
    if (this.stage() !== 'lesson') return;
    const w = this.wait();
    if ((e.key === 'Enter' || e.key === ' ') && (w === 'next' || w === 'reveal' || w === 'practice-learn' || w === 'do' || w === 'finish')) {
      e.preventDefault();
      if (w === 'do') void this.doNow();
      else if (w === 'finish') void this.finish();
      else this.next();
      return;
    }
    const idx = Number(e.key) - 1;
    if (idx >= 0 && (w === 'answer' || w === 'practice')) void this.choose(idx);
  }

  private disposeWorld() {
    this.world?.dispose();
    this.world = null;
  }

  ngOnDestroy() {
    this.destroyed = true;
    ++this.token;
    if (this.typer) clearInterval(this.typer);
    stopSpeaking();
    this.disposeWorld();
  }
}

import { Component, ElementRef, HostListener, OnDestroy, computed, effect, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { GameResult } from '../game-result/game-result';
import { GameProgressService } from '../../../core/services/game-progress';
import { GameMistake, GameOutcome, GameReward } from '../../../games/game-models';
import {
  ADVENTURES,
  AdventureId,
  AdventureRound,
  HERO_STORAGE_KEY,
  HEROES,
  HeroId,
  adventureById,
  adventurePoints,
  adventureSet,
  adventureStars,
  heroById,
  roundsFor,
} from '../../../games/adventure3d';
import { setSoundEnabled, sfx, soundEnabled, speak, speechSupported } from '../../../games/sound';
import { webglAvailable } from '../../animations3d/stage';
import type { AdventureWorld } from './worlds3d';

type Phase = 'intro' | 'playing' | 'busy' | 'learn' | 'finishing' | 'done';

function storedHero(): HeroId {
  try {
    return heroById(localStorage.getItem(HERO_STORAGE_KEY)).id;
  } catch {
    return HEROES[0].id;
  }
}

/** /oyun/macera/:game/:setId — Sayı Koşusu, Kule Ustası, Ada Atlama with a 3D hero. */
@Component({
  selector: 'app-adventure-game',
  imports: [RouterLink, GameResult],
  templateUrl: './adventure-game.html',
  styleUrl: './adventure-game.scss',
})
export class AdventureGame implements OnDestroy {
  private route = inject(ActivatedRoute);
  private progress = inject(GameProgressService);
  private canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private hostRef = viewChild<ElementRef<HTMLElement>>('host');

  readonly adv = adventureById(this.route.snapshot.paramMap.get('game') ?? '');
  readonly set = this.adv ? adventureSet(this.adv.id, this.route.snapshot.paramMap.get('setId') ?? '') : undefined;
  readonly others = ADVENTURES.filter((a) => a.id !== this.adv?.id);
  readonly heroes = HEROES;
  readonly webgl = webglAvailable();
  readonly canSpeak = speechSupported();
  readonly backLink = '/oyunlar';

  hero = signal<HeroId>(storedHero());
  heroDef = computed(() => heroById(this.hero()));
  phase = signal<Phase>('intro');
  loading = signal(true);
  rounds = signal<AdventureRound[]>([]);
  index = signal(0);
  correct = signal(0);
  streak = signal(0);
  score = signal(0);
  picked = signal<number | null>(null);
  bubble = signal<string | null>(null);
  sound = signal(soundEnabled());
  outcome = signal<GameOutcome | null>(null);
  reward = signal<GameReward | null>(null);

  round = computed(() => this.rounds()[this.index()] ?? null);
  total = computed(() => this.rounds().length);
  progressPct = computed(() => (this.total() ? (this.index() / this.total()) * 100 : 0));
  /** Kule Ustası: floors built so far. */
  floors = computed(() => this.correct());

  private world: AdventureWorld | null = null;
  private creating = false;
  private mistakes: GameMistake[] = [];
  private maxCombo = 0;
  private startedAt = 0;
  private bubbleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    // (Re)create the 3D world whenever the canvas appears.
    effect(() => {
      const c = this.canvasRef()?.nativeElement;
      const h = this.hostRef()?.nativeElement;
      if (c && h && !this.world && !this.creating && this.adv && this.webgl) void this.createWorld(c, h);
    });
  }

  private async createWorld(canvas: HTMLCanvasElement, host: HTMLElement) {
    this.creating = true;
    this.loading.set(true);
    try {
      const { createWorld } = await import('./worlds3d');
      this.world = createWorld(this.adv!.id as AdventureId, canvas, host, this.hero());
    } finally {
      this.creating = false;
      this.loading.set(false);
    }
  }

  chooseHero(id: HeroId) {
    this.hero.set(id);
    try {
      localStorage.setItem(HERO_STORAGE_KEY, id);
    } catch {
      // Remembering the hero is optional.
    }
    this.world?.setHero(id);
    this.say(heroById(id).cheers[0]);
  }

  start() {
    if (!this.adv || !this.set) return;
    this.rounds.set(roundsFor(this.adv.id, this.set.setId));
    this.index.set(0);
    this.correct.set(0);
    this.streak.set(0);
    this.score.set(0);
    this.mistakes = [];
    this.maxCombo = 0;
    this.outcome.set(null);
    this.reward.set(null);
    this.startedAt = Date.now();
    this.showRound();
  }

  private showRound() {
    const r = this.round();
    if (!r) return;
    this.picked.set(null);
    this.world?.showRound(r, this.index());
    this.phase.set('playing');
  }

  async choose(i: number) {
    const r = this.round();
    if (!r || this.phase() !== 'playing' || i < 0 || i >= r.options.length) return;
    this.phase.set('busy');
    this.picked.set(i);
    const ok = i === r.correct;
    if (ok) {
      this.score.update((s) => s + adventurePoints(this.streak()));
      this.correct.update((n) => n + 1);
      this.streak.update((n) => n + 1);
      this.maxCombo = Math.max(this.maxCombo, this.streak());
      this.streak() >= 3 ? sfx.combo() : sfx.correct();
      const cheers = this.heroDef().cheers;
      this.say(this.streak() >= 3 ? `${this.streak()} doğru üst üste!` : cheers[this.index() % cheers.length]);
    } else {
      sfx.wrong();
      this.streak.set(0);
      this.mistakes.push({ prompt: r.prompt, correctAnswer: r.options[r.correct], given: r.options[i] });
    }
    await this.world?.playAnswer(i, ok, r.correct);
    if (this.phase() !== 'busy') return; // left the page meanwhile
    if (ok) this.next();
    else this.phase.set('learn');
  }

  continueAfterLearn() {
    if (this.phase() === 'learn') this.next();
  }

  private next() {
    if (this.index() + 1 >= this.total()) {
      void this.finish();
      return;
    }
    this.index.update((n) => n + 1);
    this.showRound();
  }

  private async finish() {
    if (!this.adv || !this.set) return;
    this.phase.set('finishing');
    this.index.set(this.total());
    sfx.finish();
    const stars = adventureStars(this.correct(), this.total());
    this.say(stars === 3 ? 'Muhteşem, hepsini bildin!' : stars === 2 ? 'Çok iyi gidiyorsun!' : 'Bitirdin, tekrar dene!');
    await this.world?.celebrate();
    await new Promise((r) => setTimeout(r, 600));
    const outcome: GameOutcome = {
      gameType: 'adventure',
      gameKey: `${this.adv.id}-${this.set.setId}`,
      title: `${this.adv.title} · ${this.set.title}`,
      subject: this.set.subject,
      grade: this.set.grade,
      score: this.score(),
      stars,
      correct: this.correct(),
      total: this.total(),
      durationMs: Date.now() - this.startedAt,
      mistakes: this.mistakes,
      meta: { maxCombo: this.maxCombo },
    };
    this.disposeWorld();
    this.outcome.set(outcome);
    this.phase.set('done');
    this.reward.set(await this.progress.complete(outcome));
  }

  replay() {
    this.outcome.set(null);
    this.reward.set(null);
    this.rounds.set([]);
    this.index.set(0);
    this.phase.set('intro');
  }

  canvasClick(ev: MouseEvent) {
    if (this.phase() !== 'playing') return;
    const i = this.world?.pickOption(ev);
    if (i !== null && i !== undefined) void this.choose(i);
  }

  readAloud() {
    const r = this.round();
    if (!r) return;
    const opts = this.adv?.id === 'kule' ? '' : ` Seçenekler: ${r.options.join(', ')}.`;
    speak(`${r.prompt}.${opts}`);
  }

  toggleSound() {
    const on = !this.sound();
    this.sound.set(on);
    setSoundEnabled(on);
  }

  private say(text: string) {
    this.bubble.set(text);
    if (this.bubbleTimer) clearTimeout(this.bubbleTimer);
    this.bubbleTimer = setTimeout(() => this.bubble.set(null), 1600);
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent) {
    if (this.phase() === 'playing') {
      const idx = Number(e.key) - 1;
      if (idx >= 0) void this.choose(idx);
      if (this.adv?.id === 'kule') {
        if (e.key === 'd' || e.key === 'D') void this.choose(0);
        if (e.key === 'y' || e.key === 'Y') void this.choose(1);
      }
    } else if (this.phase() === 'learn' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      this.continueAfterLearn();
    }
  }

  private disposeWorld() {
    this.world?.dispose();
    this.world = null;
  }

  ngOnDestroy() {
    this.phase.set('done');
    if (this.bubbleTimer) clearTimeout(this.bubbleTimer);
    this.disposeWorld();
  }
}

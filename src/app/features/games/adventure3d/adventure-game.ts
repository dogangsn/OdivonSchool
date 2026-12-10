import { Component, ElementRef, HostListener, OnDestroy, OnInit, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, take } from 'rxjs';
import { GameResult } from '../game-result/game-result';
import { GameProgressService } from '../../../core/services/game-progress';
import { AuthService } from '../../../core/services/auth';
import { FirestoreService } from '../../../core/services/firestore';
import { SeenQuestionsService } from '../../../core/services/seen-questions';
import { isUnlocked } from '../../../core/avatar';
import { GameMistake, GameOutcome, GameReward } from '../../../games/game-models';
import { AssignmentRef } from '../../../models/classroom';
import {
  AdventureDef,
  AdventureRound,
  AdventureSet,
  COSTUMES,
  COSTUME_STORAGE_KEY,
  CostumeId,
  BEST_STARS_KEY,
  HERO_STORAGE_KEY,
  HEROES,
  HeroDef,
  HeroId,
  POOL_ADVENTURES,
  adventureById,
  adventurePoints,
  adventureSet,
  adventureStars,
  costumeById,
  heroById,
  parseBestStars,
  poolRounds,
  withBestStars,
  roundsFor,
} from '../../../games/adventure3d';
import { setSoundEnabled, sfx, soundEnabled, speak, speechSupported } from '../../../games/sound';
import { webglAvailable } from '../../animations3d/stage';
import type { AdventureWorld } from './worlds3d';

type Phase = 'intro' | 'playing' | 'busy' | 'learn' | 'finishing' | 'done' | 'empty';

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
    // Remembering the choice is optional.
  }
}

/** /oyun/macera/:game/:setId — the 3B Macera games, also played as an ödev. */
@Component({
  selector: 'app-adventure-game',
  imports: [RouterLink, GameResult],
  templateUrl: './adventure-game.html',
  styleUrl: './adventure-game.scss',
})
export class AdventureGame implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private progress = inject(GameProgressService);
  private auth = inject(AuthService);
  private firestoreSvc = inject(FirestoreService);
  private seen = inject(SeenQuestionsService);
  private canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private hostRef = viewChild<ElementRef<HTMLElement>>('host');

  /** Set when embedded (ödev); otherwise taken from the route. */
  adventureId = input('');
  setId = input('');
  assignment = input<AssignmentRef | null>(null);
  backLink = input('/oyunlar');
  preview = input(false);

  readonly heroes = HEROES;
  readonly costumes = COSTUMES;
  readonly webgl = webglAvailable();
  readonly canSpeak = speechSupported();

  private user = toSignal(this.auth.appUser$, { initialValue: null });
  private advSig = computed<AdventureDef | undefined>(() => adventureById(this.adventureId() || (this.route.snapshot.paramMap.get('game') ?? '')));
  private setIdSig = computed(() => this.setId() || (this.route.snapshot.paramMap.get('setId') ?? ''));
  private setInfo = signal<AdventureSet | null | undefined>(undefined);

  get adv(): AdventureDef | undefined {
    return this.advSig();
  }
  get set(): AdventureSet | null | undefined {
    return this.setInfo();
  }

  hero = signal<HeroId>(heroById(stored(HERO_STORAGE_KEY)).id);
  costume = signal<CostumeId>(costumeById(stored(COSTUME_STORAGE_KEY)).id);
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
  readonly hudIcon: Partial<Record<string, string>> = { uzay: '📦', pasta: '🎂', saat: '🔔', ada: '🏝️', lgs: '🏁', koordinat: '💰', molekul: '⚗️', kopru: '🌉', harita: '🚩', gezegen: '🪐' };

  /** Teachers and admins can try every hero and costume. */
  private allOpen = computed(() => {
    const r = this.user()?.role;
    return r === 'teacher' || r === 'admin';
  });
  unlocked = (item: HeroDef | { level: number; premium?: boolean }) => this.allOpen() || isUnlocked({ id: '', label: '', ...item }, this.user());

  private world: AdventureWorld | null = null;
  private creating = false;
  private mistakes: GameMistake[] = [];
  private maxCombo = 0;
  private startedAt = 0;
  private bubbleTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  constructor() {
    // (Re)create the 3D world whenever the canvas appears.
    effect(() => {
      const c = this.canvasRef()?.nativeElement;
      const h = this.hostRef()?.nativeElement;
      if (c && h && !this.world && !this.creating && this.adv && this.webgl) void this.createWorld(c, h);
    });
    // A locked hero or costume (e.g. after signing out) falls back to a free one.
    effect(() => {
      if (!this.unlocked(this.heroDef())) this.hero.set(HEROES[0].id);
      if (!this.unlocked(costumeById(this.costume()))) this.costume.set('yok');
    });
  }

  async ngOnInit() {
    const adv = this.adv;
    if (!adv) {
      this.setInfo.set(null);
      return;
    }
    if (!POOL_ADVENTURES.includes(adv.id)) {
      this.setInfo.set(adventureSet(adv.id, this.setIdSig()) ?? null);
      return;
    }
    const cat = await firstValueFrom(this.firestoreSvc.categoryById(this.setIdSig()).pipe(take(1))).catch(() => undefined);
    this.setInfo.set(
      cat
        ? {
            adventure: adv.id,
            setId: cat.id,
            title: cat.topic,
            description: cat.subject,
            emoji: '📚',
            subject: cat.subject,
            grade: cat.grades?.length === 1 ? cat.grades[0] : null,
          }
        : null
    );
  }

  private async createWorld(canvas: HTMLCanvasElement, host: HTMLElement) {
    this.creating = true;
    this.loading.set(true);
    try {
      const { createWorld } = await import('./worlds3d');
      if (this.destroyed) return;
      this.world = createWorld(this.adv!.id, canvas, host, this.hero(), this.costume());
    } finally {
      this.creating = false;
      this.loading.set(false);
    }
  }

  chooseHero(h: HeroDef) {
    if (!this.unlocked(h)) {
      this.say(`${h.name} ${h.level}. seviyede açılır`);
      return;
    }
    this.hero.set(h.id);
    store(HERO_STORAGE_KEY, h.id);
    this.world?.setHero(h.id);
    this.say(h.cheers[0]);
  }

  chooseCostume(id: CostumeId) {
    const c = costumeById(id);
    if (!this.unlocked(c)) {
      this.say(c.premium ? `${c.label} Pro üyelere özel` : `${c.label} ${c.level}. seviyede açılır`);
      return;
    }
    this.costume.set(id);
    store(COSTUME_STORAGE_KEY, id);
    this.world?.setCostume(id);
  }

  async start() {
    const adv = this.adv;
    const set = this.set;
    if (!adv || !set) return;
    this.loading.set(true);
    let rounds: AdventureRound[];
    if (POOL_ADVENTURES.includes(adv.id)) {
      const uid = (await firstValueFrom(this.auth.authState$.pipe(take(1))))?.uid ?? null;
      const pick = await this.seen.pick(uid, set.setId, adv.rounds).catch(() => null);
      rounds = poolRounds(pick?.questions ?? []);
    } else {
      rounds = roundsFor(adv.id, set.setId);
    }
    this.loading.set(false);
    if (rounds.length < 3) {
      this.phase.set('empty');
      return;
    }
    this.rounds.set(rounds);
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
    r.answeredRight = ok;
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
    const adv = this.adv;
    const set = this.set;
    if (!adv || !set) return;
    this.phase.set('finishing');
    this.index.set(this.total());
    sfx.finish();
    const stars = adventureStars(this.correct(), this.total());
    this.say(stars === 3 ? 'Muhteşem, hepsini bildin!' : stars === 2 ? 'Çok iyi gidiyorsun!' : 'Bitirdin, tekrar dene!');
    await this.world?.celebrate();
    await new Promise((r) => setTimeout(r, 600));
    if (this.destroyed) return;
    const outcome: GameOutcome = {
      gameType: 'adventure',
      gameKey: `${adv.id}-${set.setId}`,
      title: `${adv.title} · ${set.title}`,
      subject: set.subject,
      grade: set.grade,
      categoryId: POOL_ADVENTURES.includes(adv.id) ? set.setId : undefined,
      score: this.score(),
      stars,
      correct: this.correct(),
      total: this.total(),
      durationMs: Date.now() - this.startedAt,
      mistakes: this.mistakes,
      meta: { maxCombo: this.maxCombo },
    };
    if (!this.preview() && !POOL_ADVENTURES.includes(adv.id)) {
      store(BEST_STARS_KEY, JSON.stringify(withBestStars(parseBestStars(stored(BEST_STARS_KEY)), adv.id, stars)));
    }
    this.disposeWorld();
    this.outcome.set(outcome);
    this.phase.set('done');
    this.reward.set(await this.progress.complete(outcome, this.assignment(), this.preview()));
    if (POOL_ADVENTURES.includes(adv.id) && !this.preview()) {
      const uid = (await firstValueFrom(this.auth.authState$.pipe(take(1))))?.uid ?? null;
      void this.seen.record(
        uid,
        this.rounds()
          .filter((r) => r.questionId)
          .map((r) => ({ questionId: r.questionId!, categoryId: set.setId, correct: !!r.answeredRight }))
      );
    }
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
    this.destroyed = true;
    this.phase.set('done');
    if (this.bubbleTimer) clearTimeout(this.bubbleTimer);
    this.disposeWorld();
  }
}

import { Component, ElementRef, OnDestroy, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  MinikActivity,
  MinikAge,
  MinikRound,
  Pt,
  TracePath,
  buildRounds,
  checkpoints,
  minikActivity,
  starsFor,
  traceDone,
  traceScore,
  tracePathsFor,
} from '../../core/minik';
import { MinikService } from '../../core/services/minik';
import { MinikShape } from './minik-shape';

const TICK_SECONDS = 5;
const TRACE_ROUNDS = 4;

/** /minik/:id — bir Minik etkinliği: 5 tur soru ya da çizgi takibi. */
@Component({
  selector: 'app-minik-play',
  imports: [RouterLink, MinikShape],
  templateUrl: './minik-play.html',
  styleUrl: './minik-play.scss',
})
export class MinikPlay implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  minik = inject(MinikService);
  private traceCanvas = viewChild<ElementRef<HTMLCanvasElement>>('trace');

  readonly act: MinikActivity | undefined = minikActivity(this.route.snapshot.paramMap.get('id') ?? '');
  age = signal<MinikAge>(5);
  rounds = signal<MinikRound[]>([]);
  index = signal(0);
  firstTry = signal(0);
  missedThis = signal(false);
  feedback = signal<{ ok: boolean; text: string } | null>(null);
  wrongPick = signal<number | null>(null);
  finished = signal(false);
  stars = signal<1 | 2 | 3>(1);
  timeUp = signal(false);
  locked = signal(false);

  // Çizgi takibi
  paths = signal<TracePath[]>([]);
  tracing = computed(() => this.act?.id === 'cizgi');
  round = computed(() => this.rounds()[this.index()] ?? null);
  total = computed(() => (this.tracing() ? this.paths().length : this.rounds().length));
  progressPct = computed(() => (this.total() ? (this.index() / this.total()) * 100 : 0));

  private timer: ReturnType<typeof setInterval> | null = null;
  private stroke: Pt[] = [];
  private drawing = false;

  async ngOnInit() {
    if (!this.act) return;
    await this.minik.load();
    this.age.set((await this.minik.age()) ?? 5);
    if (this.minik.remaining() <= 0) {
      this.timeUp.set(true);
      return;
    }
    this.start();
    this.timer = setInterval(() => {
      if (document.visibilityState !== 'visible' || this.finished()) return;
      this.minik.tick(TICK_SECONDS);
      if (this.minik.remaining() <= 0) {
        this.timeUp.set(true);
        this.minik.speak('Bugünlük oyun süresi bitti. Çok güzel oynadın!');
        void this.minik.flush();
      }
    }, TICK_SECONDS * 1000);
  }

  ngOnDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.minik.stopSpeaking();
    void this.minik.flush();
  }

  start() {
    this.index.set(0);
    this.firstTry.set(0);
    this.finished.set(false);
    this.feedback.set(null);
    this.missedThis.set(false);
    if (this.tracing()) {
      const all = tracePathsFor(this.age());
      this.paths.set(all.slice(0, TRACE_ROUNDS));
      setTimeout(() => this.drawTrace(), 0);
      this.minik.speak('Parmağınla yıldızdan başla, yolu takip ederek bayrağa ulaş.');
    } else {
      this.rounds.set(buildRounds(this.act!.id, this.age()));
      this.sayPrompt();
    }
  }

  sayPrompt() {
    const r = this.round();
    if (r) this.minik.speak(r.speech);
    else if (this.tracing()) this.minik.speak('Yıldızdan başla, yolu takip ederek bayrağa ulaş.');
  }

  choose(i: number) {
    const r = this.round();
    if (!r || this.locked()) return;
    if (i === r.correct) {
      if (!this.missedThis()) this.firstTry.update((n) => n + 1);
      this.locked.set(true);
      this.wrongPick.set(null);
      this.feedback.set({ ok: true, text: r.praise ?? 'Aferin!' });
      this.minik.chime('ok');
      this.minik.speak(r.praise ?? 'Aferin!');
      setTimeout(() => this.next(), 1500);
    } else {
      this.missedThis.set(true);
      this.wrongPick.set(i);
      this.feedback.set({ ok: false, text: 'Bir daha dene!' });
      this.minik.chime('no');
      this.minik.speak('Bir daha dene!');
      setTimeout(() => this.wrongPick.set(null), 700);
    }
  }

  private next() {
    this.locked.set(false);
    this.feedback.set(null);
    this.missedThis.set(false);
    if (this.index() + 1 >= this.total()) {
      void this.finish();
      return;
    }
    this.index.update((n) => n + 1);
    if (this.tracing()) setTimeout(() => this.drawTrace(), 0);
    else this.sayPrompt();
  }

  private async finish() {
    const s = starsFor(this.firstTry(), this.total());
    this.stars.set(s);
    this.finished.set(true);
    this.minik.chime('win');
    this.minik.speak(s === 3 ? 'Muhteşem! Üç yıldız kazandın!' : s === 2 ? 'Çok güzel! İki yıldız kazandın!' : 'Bitirdin! Bir yıldız kazandın!');
    await this.minik.finishGame(this.act!.id, s);
  }

  home() {
    this.router.navigateByUrl('/minik');
  }

  // ---------------------------------------------------------------- tracing
  private get canvas(): HTMLCanvasElement | null {
    return this.traceCanvas()?.nativeElement ?? null;
  }

  private toBox(ev: PointerEvent): Pt {
    const c = this.canvas!;
    const r = c.getBoundingClientRect();
    return { x: ((ev.clientX - r.left) / r.width) * 100, y: ((ev.clientY - r.top) / r.height) * 100 };
  }

  drawTrace(done = false) {
    const c = this.canvas;
    const path = this.paths()[this.index()];
    if (!c || !path) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const X = (p: Pt) => (p.x / 100) * w;
    const Y = (p: Pt) => (p.y / 100) * h;
    const unit = Math.min(w, h) / 100;
    // Road
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = done ? '#bbf7d0' : '#e0e7ff';
    ctx.lineWidth = 14 * unit;
    ctx.beginPath();
    path.points.forEach((p, i) => (i ? ctx.lineTo(X(p), Y(p)) : ctx.moveTo(X(p), Y(p))));
    ctx.stroke();
    // Dashed guide
    ctx.setLineDash([3 * unit, 3 * unit]);
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 1.2 * unit;
    ctx.stroke();
    ctx.setLineDash([]);
    // Start and finish
    const a = path.points[0];
    const b = path.points[path.points.length - 1];
    ctx.font = `${10 * unit}px system-ui`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⭐', X(a), Y(a));
    // On the closed circle the finish sits next to the start.
    const off = path.id === 'daire' ? 9 * unit : 0;
    ctx.fillText('🏁', X(b) + off, Y(b));
    // Child's stroke
    if (this.stroke.length) {
      ctx.strokeStyle = done ? '#16a34a' : '#f97316';
      ctx.lineWidth = 3.5 * unit;
      ctx.beginPath();
      this.stroke.forEach((p, i) => (i ? ctx.lineTo(X(p), Y(p)) : ctx.moveTo(X(p), Y(p))));
      ctx.stroke();
    }
  }

  traceDown(ev: PointerEvent) {
    if (this.locked() || !this.canvas) return;
    this.canvas.setPointerCapture?.(ev.pointerId);
    this.drawing = true;
    this.stroke = [this.toBox(ev)];
    this.drawTrace();
  }

  traceMove(ev: PointerEvent) {
    if (!this.drawing) return;
    this.stroke.push(this.toBox(ev));
    this.drawTrace();
  }

  traceUp() {
    if (!this.drawing) return;
    this.drawing = false;
    const path = this.paths()[this.index()];
    const score = traceScore(path.points, this.stroke);
    if (traceDone(score)) {
      if (!this.missedThis()) this.firstTry.update((n) => n + 1);
      this.locked.set(true);
      this.drawTrace(true);
      this.feedback.set({ ok: true, text: 'Yolu buldun!' });
      this.minik.chime('ok');
      this.minik.speak('Harika! Yolu takip ettin.');
      setTimeout(() => {
        this.stroke = [];
        this.next();
      }, 1400);
    } else {
      this.missedThis.set(true);
      const text = score.coverage < 0.85 ? 'Yolun sonuna kadar git!' : 'Yolun içinde kalmaya çalış!';
      this.feedback.set({ ok: false, text });
      this.minik.chime('no');
      this.minik.speak(text);
      setTimeout(() => {
        this.stroke = [];
        this.drawTrace();
        this.feedback.set(null);
      }, 1200);
    }
  }

  dots(n: number): number[] {
    return Array.from({ length: n }, (_, i) => i);
  }

  /** Helper for the template: checkpoints count is not shown, kept for a11y text. */
  traceLabel(): string {
    const p = this.paths()[this.index()];
    return p ? `${p.name}: yıldızdan bayrağa kadar yolu izle (${checkpoints(p.points).length} adım)` : '';
  }
}

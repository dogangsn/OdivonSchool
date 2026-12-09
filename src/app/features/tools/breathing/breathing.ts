import { Component, ElementRef, OnDestroy, computed, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toggleFullscreen } from '../tool-fullscreen';
import { sfx } from '../../../games/sound';

interface Phase {
  label: string;
  seconds: number;
  /** Circle size at the end of the phase (0 small, 1 big). */
  size: 0 | 1;
}

interface Pattern {
  id: string;
  title: string;
  note: string;
  phases: Phase[];
}

const PATTERNS: Pattern[] = [
  {
    id: 'kutu',
    title: 'Kutu nefesi (4-4-4-4)',
    note: 'Sınav ve etkinlik öncesi odaklanmak için.',
    phases: [
      { label: 'Nefes al', seconds: 4, size: 1 },
      { label: 'Tut', seconds: 4, size: 1 },
      { label: 'Nefes ver', seconds: 4, size: 0 },
      { label: 'Bekle', seconds: 4, size: 0 },
    ],
  },
  {
    id: 'sakin',
    title: 'Sakinleş (4-7-8)',
    note: 'Teneffüs sonrası sınıfı yatıştırmak için.',
    phases: [
      { label: 'Nefes al', seconds: 4, size: 1 },
      { label: 'Tut', seconds: 7, size: 1 },
      { label: 'Yavaşça ver', seconds: 8, size: 0 },
    ],
  },
  {
    id: 'balon',
    title: 'Balon nefesi (küçükler)',
    note: 'Burnundan al, balonu şişir; ağzından yavaşça söndür.',
    phases: [
      { label: 'Balonu şişir', seconds: 3, size: 1 },
      { label: 'Söndür', seconds: 5, size: 0 },
    ],
  },
];

/** Nefes molası: büyüyüp küçülen daireyle birlikte nefes al ver. */
@Component({
  selector: 'app-breathing',
  imports: [RouterLink],
  template: `
    <div class="tool-page container wide animate-fade-in">
      <div class="tool-topbar">
        <a routerLink="/araclar" class="tool-back">← Araçlar</a>
        <h1>🌬️ Nefes Molası</h1>
        <button type="button" class="btn sm outline" (click)="fullscreen()">⛶ Tam ekran</button>
      </div>

      <div class="tool-tabs">
        @for (p of patterns; track p.id) {
          <button type="button" [class.active]="pattern().id === p.id" (click)="choose(p)">{{ p.title }}</button>
        }
      </div>

      <div class="tool-stage br-stage" #stage>
        <div class="br-ring">
          <div class="br-circle" [class.big]="size() === 1" [style.transition-duration.s]="running() ? phase().seconds : 0.6">
            <strong>{{ done() ? '🌟' : running() ? phase().label : 'Hazır mısın?' }}</strong>
            @if (running()) { <span class="br-count">{{ countdown() }}</span> }
          </div>
        </div>
        <div class="br-info">
          @if (done()) {
            <b>Harika! {{ cycles() }} tur tamamlandı.</b>
          } @else {
            <span class="tool-muted">{{ pattern().note }}</span>
            @if (running()) { <b>Tur {{ cycle() + 1 }} / {{ cycles() }}</b> }
          }
        </div>
        <div class="br-controls">
          @if (running()) {
            <button type="button" class="btn outline lg" (click)="stop()">⏹ Durdur</button>
          } @else {
            <button type="button" class="btn primary lg" (click)="start()">▶ Başla</button>
          }
          <span class="tool-muted">Tur:</span>
          @for (n of [3, 5, 8]; track n) {
            <button type="button" class="chip" [class.active]="cycles() === n" (click)="cycles.set(n)" [disabled]="running()">{{ n }}</button>
          }
          <label class="tool-check"><input type="checkbox" [checked]="sound()" (change)="sound.set(!sound())" /> Geçişlerde ses</label>
        </div>
      </div>
    </div>
  `,
  styles: `
    .br-stage { gap: 22px; background: linear-gradient(180deg, #f0f9ff, #ecfeff); }
    .br-ring { width: min(70vw, 420px); aspect-ratio: 1; border-radius: 50%; border: 3px dashed #7dd3fc; display: grid; place-items: center; }
    .br-circle { width: 40%; aspect-ratio: 1; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #a5f3fc, #0ea5e9); box-shadow: 0 0 60px rgba(14, 165, 233, 0.45); display: flex; flex-direction: column; align-items: center; justify-content: center; color: #fff; text-align: center; transition-property: width; transition-timing-function: ease-in-out; }
    .br-circle.big { width: 96%; }
    .br-circle strong { font-size: clamp(1rem, 2.6vw, 2rem); font-weight: 800; padding: 0 8px; }
    .br-count { font-size: clamp(1.6rem, 4vw, 3rem); font-weight: 900; }
    .br-info { min-height: 28px; display: flex; gap: 12px; align-items: center; font-size: 1.1rem; }
    .br-controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: center; }
    .tool-stage:fullscreen .br-ring { width: min(70vh, 80vw); }
  `,
})
export class Breathing implements OnDestroy {
  stage = viewChild<ElementRef<HTMLElement>>('stage');
  readonly patterns = PATTERNS;

  pattern = signal<Pattern>(PATTERNS[0]);
  cycles = signal(5);
  sound = signal(true);
  running = signal(false);
  done = signal(false);
  cycle = signal(0);
  phaseIndex = signal(0);
  remaining = signal(0);
  size = signal<0 | 1>(0);

  phase = computed(() => this.pattern().phases[this.phaseIndex()]);
  countdown = computed(() => this.remaining());

  private timer: ReturnType<typeof setInterval> | null = null;

  choose(p: Pattern) {
    this.stop();
    this.pattern.set(p);
  }

  start() {
    this.stop();
    this.done.set(false);
    this.cycle.set(0);
    this.running.set(true);
    this.enter(0);
    this.timer = setInterval(() => this.tick(), 1000);
  }

  private enter(i: number) {
    const ph = this.pattern().phases[i];
    this.phaseIndex.set(i);
    this.remaining.set(ph.seconds);
    // Let the browser paint the current size before changing it, so the transition runs.
    requestAnimationFrame(() => this.size.set(ph.size));
    if (this.sound()) sfx.flip();
  }

  private tick() {
    const left = this.remaining() - 1;
    if (left > 0) {
      this.remaining.set(left);
      return;
    }
    const phases = this.pattern().phases;
    const next = this.phaseIndex() + 1;
    if (next < phases.length) {
      this.enter(next);
      return;
    }
    if (this.cycle() + 1 < this.cycles()) {
      this.cycle.update((c) => c + 1);
      this.enter(0);
      return;
    }
    this.stop();
    this.done.set(true);
    if (this.sound()) sfx.finish();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.running.set(false);
    this.size.set(0);
  }

  fullscreen() {
    toggleFullscreen(this.stage()?.nativeElement);
  }

  ngOnDestroy() {
    this.stop();
  }
}

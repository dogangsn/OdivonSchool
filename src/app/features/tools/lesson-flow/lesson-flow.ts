import { Component, ElementRef, OnDestroy, computed, effect, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toggleFullscreen } from '../tool-fullscreen';
import { sfx } from '../../../games/sound';

const KEY = 'odivon_lesson_flow';

interface Step {
  text: string;
  minutes: number;
  done: boolean;
}

interface Flow {
  title: string;
  steps: Step[];
  current: number;
}

const SAMPLE: Flow = {
  title: 'Bugünkü dersimiz',
  current: 0,
  steps: [
    { text: 'Selamlaşma ve yoklama', minutes: 3, done: false },
    { text: 'Geçen dersin kısa tekrarı', minutes: 7, done: false },
    { text: 'Yeni konu anlatımı', minutes: 15, done: false },
    { text: 'Grup etkinliği', minutes: 10, done: false },
    { text: 'Değerlendirme ve ödev', minutes: 5, done: false },
  ],
};

/** Ders akışı: dersin adımlarını tahtada göster, sıradaki adıma geç, süreyi takip et. */
@Component({
  selector: 'app-lesson-flow',
  imports: [RouterLink],
  template: `
    <div class="tool-page container wide animate-fade-in">
      <div class="tool-topbar">
        <a routerLink="/araclar" class="tool-back">← Araçlar</a>
        <h1>🗒️ Ders Akışı</h1>
        <button type="button" class="btn sm outline" (click)="editing.set(!editing())">✏️ {{ editing() ? 'Bitti' : 'Adımları düzenle' }}</button>
        <button type="button" class="btn sm outline" (click)="fullscreen()">⛶ Tam ekran</button>
      </div>

      @if (editing()) {
        <div class="card tool-box lf-edit">
          <label>Başlık <input [value]="flow().title" maxlength="60" (input)="setTitle($any($event.target).value)" /></label>
          @for (s of flow().steps; track $index; let i = $index) {
            <div class="lf-edit-row">
              <span class="lf-num">{{ i + 1 }}</span>
              <input class="lf-text" [value]="s.text" maxlength="80" (input)="editStep(i, { text: $any($event.target).value })" placeholder="Adım" />
              <input class="lf-min" type="number" min="0" max="120" [value]="s.minutes" (change)="editStep(i, { minutes: +$any($event.target).value || 0 })" aria-label="Dakika" />
              <span class="tool-muted">dk</span>
              <button type="button" class="btn sm ghost" (click)="move(i, -1)" [disabled]="i === 0" aria-label="Yukarı">↑</button>
              <button type="button" class="btn sm ghost" (click)="remove(i)" aria-label="Sil">✕</button>
            </div>
          }
          <div class="lf-edit-row">
            <button type="button" class="btn sm outline" (click)="addStep()" [disabled]="flow().steps.length >= 12">+ Adım ekle</button>
            <button type="button" class="btn sm ghost" (click)="loadSample()">Örnek akış</button>
          </div>
        </div>
      }

      <div class="tool-stage lf-stage" #stage>
        <div class="lf-head">
          <h2>{{ flow().title }}</h2>
          <div class="lf-clock">{{ clock() }}</div>
        </div>
        @if (!flow().steps.length) {
          <div class="tool-empty"><span>🗒️</span><p>"Adımları düzenle" ile dersin akışını yazın.</p></div>
        }
        <ol class="lf-steps">
          @for (s of flow().steps; track $index; let i = $index) {
            <li [class.now]="i === flow().current && !allDone()" [class.done]="s.done" (click)="goTo(i)">
              <span class="lf-mark">{{ s.done ? '✓' : i + 1 }}</span>
              <span class="lf-step-text">{{ s.text }}</span>
              @if (s.minutes) {
                <span class="lf-mins">
                  @if (i === flow().current && remainingSec() > 0) { {{ left() }} } @else { {{ s.minutes }} dk }
                </span>
              }
            </li>
          }
        </ol>
        @if (flow().steps.length) {
          <div class="lf-controls">
            <button type="button" class="btn outline" (click)="prev()" [disabled]="flow().current === 0">‹ Önceki</button>
            @if (currentStep()?.minutes) {
              <button type="button" class="btn outline" (click)="toggleTimer()">{{ running() ? '⏸ Süreyi durdur' : '⏱ Süreyi başlat' }}</button>
            }
            <button type="button" class="btn primary" (click)="next()">{{ allDone() ? '↺ Baştan' : 'Tamamlandı, sonraki ›' }}</button>
          </div>
          <small class="tool-muted">Toplam {{ totalMinutes() }} dakika · Klavyede → sonraki, ← önceki adım.</small>
        }
      </div>
    </div>
  `,
  styles: `
    .lf-stage { justify-content: flex-start; align-items: stretch; }
    .lf-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
    .lf-head h2 { font-size: clamp(1.4rem, 3vw, 2.4rem); font-weight: 900; }
    .lf-clock { font-size: clamp(1.4rem, 3vw, 2.4rem); font-weight: 800; color: var(--primary); font-variant-numeric: tabular-nums; }
    .lf-steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
    .lf-steps li { display: flex; align-items: center; gap: 14px; padding: 14px 18px; border-radius: 16px; border: 2px solid var(--border); cursor: pointer; font-size: clamp(1rem, 2vw, 1.6rem); font-weight: 700; transition: all 0.2s; }
    .lf-steps li.now { border-color: var(--primary); background: var(--primary-light); transform: scale(1.015); box-shadow: 0 8px 24px var(--primary-glow); }
    .lf-steps li.done { color: var(--text-subtle); }
    .lf-steps li.done .lf-step-text { text-decoration: line-through; }
    .lf-mark { width: 1.9em; height: 1.9em; border-radius: 50%; display: grid; place-items: center; background: var(--border); flex-shrink: 0; font-size: 0.85em; }
    .now .lf-mark { background: var(--primary); color: #fff; }
    .done .lf-mark { background: var(--success); color: #fff; }
    .lf-step-text { flex: 1; }
    .lf-mins { font-variant-numeric: tabular-nums; color: var(--text-muted); font-size: 0.8em; }
    .now .lf-mins { color: var(--primary); }
    .lf-controls { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
    .lf-edit { margin-bottom: 14px; }
    .lf-edit label { display: flex; flex-direction: column; gap: 4px; font-weight: 600; }
    .lf-edit-row { display: flex; align-items: center; gap: 6px; }
    .lf-num { width: 22px; text-align: center; font-weight: 800; color: var(--text-muted); }
    .lf-text { flex: 1; min-width: 0; }
    .lf-min { width: 70px; }
  `,
  host: { '(window:keydown)': 'key($event)' },
})
export class LessonFlow implements OnDestroy {
  stage = viewChild<ElementRef<HTMLElement>>('stage');
  flow = signal<Flow>(this.load());
  editing = signal(false);
  running = signal(false);
  remainingSec = signal(0);
  now = signal(new Date());

  currentStep = computed<Step | undefined>(() => this.flow().steps[this.flow().current]);
  allDone = computed(() => this.flow().steps.length > 0 && this.flow().steps.every((s) => s.done));
  totalMinutes = computed(() => this.flow().steps.reduce((a, s) => a + (s.minutes || 0), 0));
  clock = computed(() => this.now().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }));
  left = computed(() => {
    const s = this.remainingSec();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });

  private tick = setInterval(() => {
    this.now.set(new Date());
    if (!this.running()) return;
    const s = this.remainingSec() - 1;
    this.remainingSec.set(Math.max(0, s));
    if (s <= 0) {
      this.running.set(false);
      this.remainingSec.set(0);
      sfx.finish();
    }
  }, 1000);

  constructor() {
    effect(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.flow()));
      } catch {
        /* private mode */
      }
    });
  }

  private load(): Flow {
    try {
      const f = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (f && Array.isArray(f.steps)) {
        const steps: Step[] = f.steps.slice(0, 12).map((s: Partial<Step>) => ({
          text: String(s?.text ?? '').slice(0, 80),
          minutes: Math.max(0, Math.min(120, Number(s?.minutes) || 0)),
          done: !!s?.done,
        }));
        return { title: String(f.title ?? SAMPLE.title).slice(0, 60), steps, current: Math.min(Math.max(0, Number(f.current) || 0), Math.max(0, steps.length - 1)) };
      }
    } catch {
      /* ignore */
    }
    return structuredClone(SAMPLE);
  }

  /** Changing step drops the running countdown; pausing keeps it. */
  private stopTimer() {
    this.running.set(false);
    this.remainingSec.set(0);
  }

  setTitle(title: string) {
    this.flow.update((f) => ({ ...f, title }));
  }

  editStep(i: number, patch: Partial<Step>) {
    this.flow.update((f) => ({ ...f, steps: f.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
  }

  addStep() {
    this.flow.update((f) => ({ ...f, steps: [...f.steps, { text: '', minutes: 5, done: false }] }));
  }

  remove(i: number) {
    this.stopTimer();
    this.flow.update((f) => {
      const steps = f.steps.filter((_, j) => j !== i);
      return { ...f, steps, current: Math.min(f.current, Math.max(0, steps.length - 1)) };
    });
  }

  move(i: number, d: number) {
    this.flow.update((f) => {
      const steps = [...f.steps];
      const j = i + d;
      if (j < 0 || j >= steps.length) return f;
      [steps[i], steps[j]] = [steps[j], steps[i]];
      return { ...f, steps };
    });
  }

  loadSample() {
    this.stopTimer();
    this.flow.set(structuredClone(SAMPLE));
  }

  goTo(i: number) {
    this.stopTimer();
    this.flow.update((f) => ({ ...f, current: i, steps: f.steps.map((s, j) => (j === i ? { ...s, done: false } : s)) }));
  }

  next() {
    this.stopTimer();
    if (this.allDone()) {
      this.flow.update((f) => ({ ...f, current: 0, steps: f.steps.map((s) => ({ ...s, done: false })) }));
      return;
    }
    sfx.correct();
    this.flow.update((f) => {
      const steps = f.steps.map((s, j) => (j === f.current ? { ...s, done: true } : s));
      const nextOpen = steps.findIndex((s, j) => j > f.current && !s.done);
      return { ...f, steps, current: nextOpen >= 0 ? nextOpen : f.current };
    });
  }

  prev() {
    const c = this.flow().current;
    if (c > 0) this.goTo(c - 1);
  }

  toggleTimer() {
    if (this.running()) {
      this.running.set(false);
      return;
    }
    const step = this.currentStep();
    if (!step) return;
    if (this.remainingSec() <= 0) this.remainingSec.set(step.minutes * 60);
    this.running.set(true);
  }

  key(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || this.editing()) return;
    if (e.key === 'ArrowRight') this.next();
    if (e.key === 'ArrowLeft') this.prev();
  }

  fullscreen() {
    toggleFullscreen(this.stage()?.nativeElement);
  }

  ngOnDestroy() {
    clearInterval(this.tick);
  }
}

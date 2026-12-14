import { Component, OnDestroy, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

type Phase = 'work' | 'break';
type AmbientMode = 'off' | 'rain' | 'brown';

interface PomodoroPreset {
  id: string;
  label: string;
  workMin: number;
  breakMin: number;
}

const PRESETS: readonly PomodoroPreset[] = [
  { id: 'classic', label: '25 + 5 Klasik', workMin: 25, breakMin: 5 },
  { id: 'exam', label: '40 + 10 Ders', workMin: 40, breakMin: 10 },
  { id: 'deep', label: '50 + 10 Derin Odak', workMin: 50, breakMin: 10 },
];

@Component({
  selector: 'app-pomodoro-tool',
  imports: [RouterLink],
  template: `
    <div class="pm-page">
      <a routerLink="/araclar" class="back">← Tüm Araçlar</a>
      <header class="pm-head">
        <h1>🍅 Pomodoro &amp; Odaklanma Sayacı</h1>
        <p>Çalışma–mola döngüsü ve isteğe bağlı sakinleştirici ortam sesiyle dikkatini topla.</p>
      </header>

      <div class="presets">
        @for (p of presets; track p.id) {
          <button type="button" [class.active]="preset().id === p.id" (click)="selectPreset(p)">{{ p.label }}</button>
        }
      </div>

      <section class="timer-card" [class.break]="phase() === 'break'">
        <span class="phase-pill">
          {{ phase() === 'work' ? '📚 Odaklanma Zamanı' : '☕ Kısa Mola' }}
        </span>
        <div class="clock">{{ formattedTime() }}</div>
        <div class="progress-bar"><div class="fill" [style.width.%]="progressPercent()"></div></div>

        <div class="btn-row">
          <button type="button" class="btn-main" (click)="toggleRun()">
            {{ running() ? '⏸ Duraklat' : '▶ Başlat' }}
          </button>
          <button type="button" class="btn-sec" (click)="resetPhase()">↺ Sıfırla</button>
          <button type="button" class="btn-sec" (click)="switchPhase()">⏭ {{ phase() === 'work' ? 'Molaya Geç' : 'Çalışmaya Geç' }}</button>
        </div>

        <div class="ambient-row">
          <span>Ortam Sesi:</span>
          <button type="button" [class.active]="ambient() === 'off'" (click)="setAmbient('off')">🔇 Kapalı</button>
          <button type="button" [class.active]="ambient() === 'rain'" (click)="setAmbient('rain')">🌧️ Hafif Yağmur</button>
          <button type="button" [class.active]="ambient() === 'brown'" (click)="setAmbient('brown')">🌊 Sakin Uğultu</button>
        </div>

        <div class="rounds">
          Tamamlanan Pomodoro Turu: <strong>{{ completedRounds() }}</strong> 🍅
        </div>
      </section>
    </div>
  `,
  styles: [`
    .pm-page { max-width: 720px; margin: 0 auto; padding: 24px 16px 56px; text-align: center; }
    .back { display: inline-block; float: left; color: #4f46e5; text-decoration: none; font-weight: 600; font-size: 14px; }
    .pm-head { clear: both; padding-top: 8px; margin-bottom: 18px; }
    .pm-head h1 { margin: 0 0 6px; font-size: clamp(22px, 3.5vw, 30px); }
    .pm-head p { margin: 0; color: #64748b; }
    .presets { display: flex; justify-content: center; gap: 8px; flex-wrap: wrap; margin-bottom: 18px; }
    .presets button { border: 1px solid #cbd5e1; background: #fff; padding: 8px 14px; border-radius: 10px; font-weight: 700; font-size: 13px; cursor: pointer; color: #334155; }
    .presets button.active { background: #4f46e5; border-color: #4f46e5; color: #fff; }
    .timer-card { background: linear-gradient(180deg, #fafaff 0%, #fff 100%); border: 2px solid #c7d2fe; border-radius: 24px; padding: 32px 20px; box-shadow: 0 6px 24px rgba(79,70,229,0.08); }
    .timer-card.break { background: linear-gradient(180deg, #ecfdf5 0%, #fff 100%); border-color: #6ee7b7; }
    .phase-pill { display: inline-block; padding: 5px 14px; border-radius: 999px; background: #eef2ff; color: #4338ca; font-weight: 700; font-size: 14px; }
    .timer-card.break .phase-pill { background: #d1fae5; color: #065f46; }
    .clock { font-size: clamp(64px, 14vw, 108px); font-weight: 800; color: #0f172a; margin: 12px 0; font-variant-numeric: tabular-nums; line-height: 1; }
    .progress-bar { height: 10px; background: #e2e8f0; border-radius: 999px; overflow: hidden; max-width: 440px; margin: 0 auto 24px; }
    .fill { height: 100%; background: #4f46e5; transition: width 0.5s linear; }
    .timer-card.break .fill { background: #10b981; }
    .btn-row { display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; margin-bottom: 22px; }
    .btn-main { border: 0; background: #4f46e5; color: #fff; padding: 12px 28px; border-radius: 14px; font-size: 16px; font-weight: 700; cursor: pointer; }
    .btn-sec { border: 1px solid #cbd5e1; background: #fff; color: #334155; padding: 12px 16px; border-radius: 14px; font-size: 14px; font-weight: 600; cursor: pointer; }
    .ambient-row { display: flex; justify-content: center; align-items: center; gap: 8px; flex-wrap: wrap; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 13px; color: #475569; }
    .ambient-row button { border: 1px solid #cbd5e1; background: #fff; padding: 6px 12px; border-radius: 999px; font-size: 12.5px; font-weight: 600; cursor: pointer; }
    .ambient-row button.active { background: #1e1b4b; border-color: #1e1b4b; color: #fff; }
    .rounds { margin-top: 16px; font-size: 14px; color: #334155; }
  `],
})
export class PomodoroTool implements OnDestroy {
  readonly presets = PRESETS;
  preset = signal<PomodoroPreset>(PRESETS[0]);
  phase = signal<Phase>('work');
  secondsLeft = signal(PRESETS[0].workMin * 60);
  running = signal(false);
  completedRounds = signal(0);
  ambient = signal<AmbientMode>('off');

  private intervalId: ReturnType<typeof setInterval> | null = null;
  private audioCtx: AudioContext | null = null;
  private noiseNode: AudioNode | null = null;

  totalSeconds = computed(() =>
    (this.phase() === 'work' ? this.preset().workMin : this.preset().breakMin) * 60
  );

  progressPercent = computed(() => {
    const total = this.totalSeconds();
    return total > 0 ? Math.round(((total - this.secondsLeft()) / total) * 100) : 0;
  });

  formattedTime = computed(() => {
    const s = Math.max(0, this.secondsLeft());
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  });

  selectPreset(p: PomodoroPreset) {
    this.stopTimer();
    this.preset.set(p);
    this.phase.set('work');
    this.secondsLeft.set(p.workMin * 60);
  }

  toggleRun() {
    if (this.running()) {
      this.stopTimer();
    } else {
      this.running.set(true);
      this.intervalId = setInterval(() => {
        const next = this.secondsLeft() - 1;
        if (next <= 0) {
          this.beep();
          if (this.phase() === 'work') {
            this.completedRounds.update((n) => n + 1);
            this.phase.set('break');
            this.secondsLeft.set(this.preset().breakMin * 60);
          } else {
            this.phase.set('work');
            this.secondsLeft.set(this.preset().workMin * 60);
          }
        } else {
          this.secondsLeft.set(next);
        }
      }, 1000);
    }
  }

  resetPhase() {
    this.stopTimer();
    this.secondsLeft.set(this.totalSeconds());
  }

  switchPhase() {
    this.stopTimer();
    const next: Phase = this.phase() === 'work' ? 'break' : 'work';
    this.phase.set(next);
    this.secondsLeft.set((next === 'work' ? this.preset().workMin : this.preset().breakMin) * 60);
  }

  setAmbient(mode: AmbientMode) {
    this.ambient.set(mode);
    this.stopNoise();
    if (mode === 'off') return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!this.audioCtx) this.audioCtx = new Ctx();
      if (this.audioCtx.state === 'suspended') void this.audioCtx.resume();
      const sr = this.audioCtx.sampleRate;
      const buf = this.audioCtx.createBuffer(1, sr * 2, sr);
      const ch = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < ch.length; i++) {
        const white = Math.random() * 2 - 1;
        if (mode === 'brown') {
          last = (last + 0.02 * white) / 1.02;
          ch[i] = last * 3.0;
        } else {
          ch[i] = white * 0.25;
        }
      }
      const src = this.audioCtx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = this.audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = mode === 'rain' ? 1200 : 380;
      const gain = this.audioCtx.createGain();
      gain.gain.value = 0.08;
      src.connect(filter).connect(gain).connect(this.audioCtx.destination);
      src.start();
      this.noiseNode = src;
    } catch {
      // Tarayıcı ses izni engellerse sessiz devam et.
    }
  }

  private beep() {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = this.audioCtx ?? new Ctx();
      this.audioCtx = ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 660;
      gain.gain.value = 0.15;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch {
      // ignore
    }
  }

  private stopTimer() {
    this.running.set(false);
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private stopNoise() {
    if (this.noiseNode) {
      try {
        (this.noiseNode as AudioBufferSourceNode).stop();
      } catch {
        // ignore
      }
      this.noiseNode.disconnect();
      this.noiseNode = null;
    }
  }

  ngOnDestroy() {
    this.stopTimer();
    this.stopNoise();
    void this.audioCtx?.close().catch(() => undefined);
  }
}

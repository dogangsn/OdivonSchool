import { Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toggleFullscreen } from '../tool-fullscreen';
import { loudness, noiseZone, smooth } from '../../../tools/classroom';
import { sfx } from '../../../games/sound';

const KEY = 'odivon_noise_limit';

/** Ses ölçer: mikrofondan sınıfın ses düzeyi, sınır aşılınca uyarı, sessiz kalınan süreye yıldız. */
@Component({
  selector: 'app-noise-meter',
  imports: [RouterLink],
  templateUrl: './noise-meter.html',
  styleUrl: './noise-meter.scss',
})
export class NoiseMeter {
  stage = viewChild<ElementRef<HTMLElement>>('stage');

  running = signal(false);
  error = signal<string | null>(null);
  level = signal(0);
  peak = signal(0);
  limit = signal(this.loadLimit());
  sensitivity = signal(1.5);
  beep = signal(true);
  quietSec = signal(0);
  stars = signal(0);
  overCount = signal(0);
  readonly starEvery = 60; // seconds of quiet per star

  zone = computed(() => noiseZone(this.level(), this.limit()));
  face = computed(() => ({ sessiz: '😊', normal: '😐', yuksek: '😱' })[this.zone()]);
  label = computed(() => ({ sessiz: 'Harika, sessiz çalışıyoruz', normal: 'Biraz sesimizi kısalım', yuksek: 'Çok gürültülü!' })[this.zone()]);

  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private raf = 0;
  private lastTick = 0;
  private overSince = 0;
  private lastBeep = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  private loadLimit(): number {
    try {
      const v = Number(localStorage.getItem(KEY));
      return v >= 20 && v <= 95 ? v : 65;
    } catch {
      return 65;
    }
  }

  setLimit(v: number) {
    this.limit.set(v);
    try {
      localStorage.setItem(KEY, String(v));
    } catch {
      /* private mode */
    }
  }

  async start() {
    this.error.set(null);
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch {
      this.error.set('Mikrofona erişilemedi. Tarayıcının adres çubuğundan mikrofon izni verin.');
      return;
    }
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.stream);
    const an = this.ctx.createAnalyser();
    an.fftSize = 2048;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    this.running.set(true);
    this.lastTick = performance.now();
    const loop = (t: number) => {
      an.getByteTimeDomainData(buf);
      const l = smooth(this.level(), loudness(buf, this.sensitivity()));
      this.level.set(Math.round(l));
      if (l > this.peak()) this.peak.set(Math.round(l));
      const dt = (t - this.lastTick) / 1000;
      this.lastTick = t;
      if (l >= this.limit()) {
        this.quietSec.set(0);
        if (!this.overSince) this.overSince = t;
        if (t - this.overSince > 1500) {
          if (this.beep() && t - this.lastBeep > 4000) {
            sfx.wrong();
            this.lastBeep = t;
            this.overCount.update((n) => n + 1);
          }
        }
      } else {
        this.overSince = 0;
        const q = this.quietSec() + dt;
        if (Math.floor(q / this.starEvery) > Math.floor(this.quietSec() / this.starEvery)) {
          this.stars.update((s) => s + 1);
          sfx.correct();
        }
        this.quietSec.set(q);
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close();
    this.ctx = null;
    this.running.set(false);
    this.level.set(0);
  }

  resetStats() {
    this.stars.set(0);
    this.quietSec.set(0);
    this.peak.set(0);
    this.overCount.set(0);
  }

  quietText = computed(() => {
    const s = Math.floor(this.quietSec());
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });
  nextStarPct = computed(() => ((this.quietSec() % this.starEvery) / this.starEvery) * 100);

  fullscreen() {
    toggleFullscreen(this.stage()?.nativeElement);
  }
}

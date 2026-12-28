/**
 * Amiral Battı için harici ses dosyasına ihtiyaç duymayan Web Audio API ses sentezleyicisi:
 * - Patlama sesi (isabet)
 * - Ağır patlama (gemi battı)
 * - Su sıçrama sesi (karavana / boşa düşme)
 * - Metalik yerleştirme sesi (gemi bırakma / döndürme)
 */
export class BattleshipAudio {
  private ctx: AudioContext | null = null;
  muted = false;

  private ensureCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private noiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * durationSec);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  /** İsabet patlama sesi (derin bas + ateş gürültüsü). */
  playExplosion(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Sub-bass darbe
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.42);
    oscGain.gain.setValueAtTime(0.45, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(oscGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);

    // 2. Filtreli patlama gürültüsü
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, 0.55);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.52);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.55, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.54);
    src.connect(filter).connect(nGain).connect(ctx.destination);
    src.start(now);
  }

  /** Gemi batma sesi (çift ağır patlama + derin su altı gürlemesi). */
  playSunk(): void {
    this.playExplosion();
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t2 = ctx.currentTime + 0.22;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(95, t2);
    osc.frequency.exponentialRampToValueAtTime(24, t2 + 0.7);
    gain.gain.setValueAtTime(0.5, t2);
    gain.gain.exponentialRampToValueAtTime(0.001, t2 + 0.72);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t2);
    osc.stop(t2 + 0.75);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, 0.8);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, t2);
    filter.frequency.exponentialRampToValueAtTime(110, t2 + 0.78);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.5, t2);
    nGain.gain.exponentialRampToValueAtTime(0.001, t2 + 0.8);
    src.connect(filter).connect(nGain).connect(ctx.destination);
    src.start(t2);
  }

  /** Boşa düşen atış için su sıçrama (splash + plop) sesi. */
  playSplash(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Su damlası "plop" tonu
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.16);
    oGain.gain.setValueAtTime(0.22, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(oGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);

    // 2. Band-pass su köpüğü sıçraması
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, 0.42);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.6, now);
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(650, now + 0.4);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.01, now);
    nGain.gain.linearRampToValueAtTime(0.32, now + 0.04);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.41);
    src.connect(filter).connect(nGain).connect(ctx.destination);
    src.start(now);
  }

  /** Gemi yerleştirme / döndürme metalik tık sesi. */
  playPlace(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.07);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }
}

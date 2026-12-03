import { Injectable, inject, signal } from '@angular/core';
import { Firestore, doc, getDoc, setDoc } from '@angular/fire/firestore';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth';
import { localDay } from '../../games/scoring';
import {
  DEFAULT_DAILY_MINUTES,
  MinikActivityId,
  MinikAge,
  MinikProgress,
  addTime,
  emptyProgress,
  recordGame,
  remainingSeconds,
} from '../minik';

const SETTINGS_KEY = 'odivon.minik.settings';
const PROGRESS_KEY = 'odivon.minik.progress';

export interface MinikSettings {
  /** Used for guests; signed-in Minik users use their profile's preschoolAge. */
  age: MinikAge | null;
  dailyMinutes: number; // 0 = sınırsız
  sound: boolean;
  /** Extra minutes the veli granted today (YYYY-MM-DD). */
  bonusDay?: string;
  bonusMinutes?: number;
}

/**
 * Minik: settings (on this device), progress (users/{uid}/minik/progress for a
 * signed-in child, this device for guests), today's play time and speech.
 */
@Injectable({ providedIn: 'root' })
export class MinikService {
  private firestore = inject(Firestore);
  private auth = inject(AuthService);

  settings = signal<MinikSettings>(readJson(SETTINGS_KEY, { age: null, dailyMinutes: DEFAULT_DAILY_MINUTES, sound: true }));
  progress = signal<MinikProgress>(emptyProgress());
  private uid: string | null = null;
  private loaded = false;

  saveSettings(patch: Partial<MinikSettings>) {
    const next = { ...this.settings(), ...patch };
    this.settings.set(next);
    writeJson(SETTINGS_KEY, next);
  }

  /** Age group: the child's profile, else the device setting. */
  async age(): Promise<MinikAge | null> {
    const u = await firstValueFrom(this.auth.appUser$).catch(() => null);
    if (u?.gradeLevel === 'okuloncesi' && u.preschoolAge) return u.preschoolAge;
    return this.settings().age;
  }

  async load(): Promise<MinikProgress> {
    const u = await firstValueFrom(this.auth.appUser$).catch(() => null);
    const uid = u && (u.role === 'student' || u.role === 'user') ? u.uid : null;
    if (this.loaded && uid === this.uid) return this.progress();
    this.uid = uid;
    let p = readJson<MinikProgress>(PROGRESS_KEY, emptyProgress());
    if (uid) {
      try {
        const snap = await getDoc(doc(this.firestore, `users/${uid}/minik/progress`));
        if (snap.exists()) p = snap.data() as MinikProgress;
        else p = emptyProgress();
      } catch {
        /* offline: keep local copy */
      }
    }
    this.progress.set(p);
    this.loaded = true;
    return p;
  }

  todaySeconds(): number {
    return this.progress().days[localDay(new Date())] ?? 0;
  }

  /** Seconds left today (Infinity when there is no limit). */
  remaining(): number {
    const s = this.settings();
    const today = localDay(new Date());
    const bonus = s.bonusDay === today ? s.bonusMinutes ?? 0 : 0;
    if (!s.dailyMinutes) return Infinity;
    return remainingSeconds(s.dailyMinutes + bonus, this.todaySeconds());
  }

  grantBonus(minutes: number) {
    const today = localDay(new Date());
    const s = this.settings();
    const prev = s.bonusDay === today ? s.bonusMinutes ?? 0 : 0;
    this.saveSettings({ bonusDay: today, bonusMinutes: prev + minutes });
  }

  /** Adds play time locally (cheap, called every few seconds). */
  tick(seconds: number) {
    this.progress.update((p) => addTime(p, localDay(new Date()), seconds));
    if (!this.uid) writeJson(PROGRESS_KEY, this.progress());
  }

  /** Records a finished game and saves (Firestore for a signed-in child). */
  async finishGame(id: MinikActivityId, stars: number) {
    this.progress.update((p) => recordGame(p, id, stars, Date.now()));
    await this.flush();
  }

  async flush() {
    const p = this.progress();
    if (!this.uid) {
      writeJson(PROGRESS_KEY, p);
      return;
    }
    try {
      await setDoc(doc(this.firestore, `users/${this.uid}/minik/progress`), { ...p, updatedAt: Date.now() });
    } catch (err) {
      console.warn('[Minik] save failed:', err);
    }
  }

  // ------------------------------------------------------------ sound
  speak(text: string) {
    if (!this.settings().sound || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'tr-TR';
    u.rate = 0.88;
    u.pitch = 1.1;
    const tr = synth.getVoices().find((v) => v.lang?.toLowerCase().startsWith('tr'));
    if (tr) u.voice = tr;
    synth.speak(u);
  }

  stopSpeaking() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  private audio: AudioContext | null = null;
  /** Short happy / gentle tones (no audio files). */
  chime(kind: 'ok' | 'no' | 'win') {
    if (!this.settings().sound) return;
    try {
      this.audio ??= new AudioContext();
      const ctx = this.audio;
      const notes = kind === 'ok' ? [660, 880] : kind === 'win' ? [523, 659, 784, 1047] : [300];
      notes.forEach((f, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = kind === 'no' ? 'triangle' : 'sine';
        o.frequency.value = f;
        const t = ctx.currentTime + i * 0.12;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
        o.connect(g).connect(ctx.destination);
        o.start(t);
        o.stop(t + 0.3);
      });
    } catch {
      /* audio blocked */
    }
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked */
  }
}

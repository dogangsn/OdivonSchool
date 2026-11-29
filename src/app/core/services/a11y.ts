import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject, signal } from '@angular/core';

export interface A11yPrefs {
  readFont: boolean; // okuma dostu yazı tipi (Lexend), disleksi için
  size: 0 | 1 | 2;
  spacing: boolean;
  contrast: boolean;
  reduceMotion: boolean;
  tts: boolean; // sorularda "sesli oku" düğmesi
}

export const A11Y_DEFAULTS: A11yPrefs = { readFont: false, size: 0, spacing: false, contrast: false, reduceMotion: false, tts: true };
const KEY = 'odivon_a11y_v1';
const FONT_URL = 'https://fonts.googleapis.com/css2?family=Lexend:wght@400;500;600;700&display=swap';

export function parsePrefs(raw: string | null): A11yPrefs {
  try {
    const p = raw ? JSON.parse(raw) : {};
    return {
      readFont: !!p.readFont,
      size: p.size === 1 || p.size === 2 ? p.size : 0,
      spacing: !!p.spacing,
      contrast: !!p.contrast,
      reduceMotion: !!p.reduceMotion,
      tts: p.tts !== false,
    };
  } catch {
    return { ...A11Y_DEFAULTS };
  }
}

/** Turkish-friendly text for speech: symbols read as words. */
export function speechText(text: string): string {
  return text
    .replace(/×/g, ' çarpı ')
    .replace(/÷/g, ' bölü ')
    .replace(/[−–](?=\s*\d)/g, ' eksi ')
    .replace(/\+/g, ' artı ')
    .replace(/=/g, ' eşittir ')
    .replace(/%\s*(\d+)/g, 'yüzde $1')
    .replace(/_{2,}|…{1,}|\.{3,}/g, ' boşluk ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Erişilebilirlik ayarları: per device (localStorage), applied as classes on <html>. */
@Injectable({ providedIn: 'root' })
export class A11yService {
  private doc = inject(DOCUMENT);
  prefs = signal<A11yPrefs>(parsePrefs(this.read()));
  speaking = signal<string | null>(null);
  readonly ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  constructor() {
    effect(() => {
      const p = this.prefs();
      const cl = this.doc.documentElement.classList;
      cl.toggle('a11y-read-font', p.readFont);
      cl.toggle('a11y-size-1', p.size === 1);
      cl.toggle('a11y-size-2', p.size === 2);
      cl.toggle('a11y-spacing', p.spacing);
      cl.toggle('a11y-contrast', p.contrast);
      cl.toggle('a11y-reduce-motion', p.reduceMotion);
      if (p.readFont) this.loadFont();
      try {
        localStorage.setItem(KEY, JSON.stringify(p));
      } catch {}
    });
  }

  set<K extends keyof A11yPrefs>(key: K, value: A11yPrefs[K]) {
    this.prefs.update((p) => ({ ...p, [key]: value }));
  }
  reset() {
    this.prefs.set({ ...A11Y_DEFAULTS });
  }

  /** Reads text aloud in Turkish; calling again with the same id stops it. */
  speak(text: string, id = text) {
    if (!this.ttsSupported) return;
    const synth = window.speechSynthesis;
    if (this.speaking() === id) {
      synth.cancel();
      this.speaking.set(null);
      return;
    }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(speechText(text));
    u.lang = 'tr-TR';
    u.rate = 0.92;
    const tr = synth.getVoices().find((v) => v.lang?.toLowerCase().startsWith('tr'));
    if (tr) u.voice = tr;
    u.onend = u.onerror = () => this.speaking.set(null);
    this.speaking.set(id);
    synth.speak(u);
  }

  private read(): string | null {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  }

  private loadFont() {
    if (this.doc.getElementById('a11y-font')) return;
    const l = this.doc.createElement('link');
    l.id = 'a11y-font';
    l.rel = 'stylesheet';
    l.href = FONT_URL;
    this.doc.head.appendChild(l);
  }
}

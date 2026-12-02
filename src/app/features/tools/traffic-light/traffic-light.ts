import { Component, ElementRef, HostListener, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toggleFullscreen } from '../tool-fullscreen';

const KEY = 'odivon_traffic_labels';
type Light = 0 | 1 | 2; // kırmızı, sarı, yeşil
const DEFAULTS = ['Sessiz çalışma', 'Fısıldayarak konuşabilirsin', 'Grup çalışması, konuşabilirsin'];

/** Trafik ışığı: sınıfın o anki çalışma kuralı (klavyede 1, 2, 3). */
@Component({
  selector: 'app-traffic-light',
  imports: [RouterLink],
  templateUrl: './traffic-light.html',
  styleUrl: './traffic-light.scss',
})
export class TrafficLight {
  stage = viewChild<ElementRef<HTMLElement>>('stage');
  readonly colors = ['kirmizi', 'sari', 'yesil'];
  readonly emoji = ['🤫', '🗣️', '👥'];
  on = signal<Light>(0);
  labels = signal<string[]>(this.load());
  editing = signal(false);

  private load(): string[] {
    try {
      const l = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (Array.isArray(l) && l.length === 3) return l.map((x) => String(x).slice(0, 60));
    } catch {
      /* ignore */
    }
    return [...DEFAULTS];
  }

  setLabel(i: number, v: string) {
    const l = [...this.labels()];
    l[i] = v.slice(0, 60);
    this.labels.set(l);
    try {
      localStorage.setItem(KEY, JSON.stringify(l));
    } catch {
      /* private mode */
    }
  }

  resetLabels() {
    DEFAULTS.forEach((d, i) => this.setLabel(i, d));
  }

  @HostListener('window:keydown', ['$event'])
  key(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (e.key === '1' || e.key === '2' || e.key === '3') this.on.set((Number(e.key) - 1) as Light);
  }

  fullscreen() {
    toggleFullscreen(this.stage()?.nativeElement);
  }
}

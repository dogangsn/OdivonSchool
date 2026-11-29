import { Component, computed, inject, input } from '@angular/core';
import { A11yService } from '../../../core/services/a11y';

/** 🔊 Sesli oku: reads a question (and its options) aloud. Hidden when turned off or unsupported. */
@Component({
  selector: 'app-speak',
  template: `
    @if (show()) {
      <button type="button" class="speak" [class.on]="on()" (click)="$event.stopPropagation(); a11y.speak(full(), key())"
        [attr.aria-label]="on() ? 'Okumayı durdur' : 'Sesli oku'" [title]="on() ? 'Durdur' : 'Sesli oku'">{{ on() ? '⏹' : '🔊' }}</button>
    }
  `,
  styles: `
    .speak { border: 1px solid var(--border, #cbd5e1); background: var(--surface, #fff); color: inherit; border-radius: 999px; width: 34px; height: 34px; cursor: pointer; font-size: 15px; display: inline-grid; place-items: center; flex-shrink: 0; vertical-align: middle; }
    .speak.on { background: #4f46e5; color: #fff; border-color: #4f46e5; }
  `,
})
export class SpeakButton {
  a11y = inject(A11yService);
  text = input.required<string>();
  /** Şıklar: read after the question as "A: …". */
  options = input<{ id: string; text: string }[] | null>(null);
  full = computed(() => {
    const opts = this.options();
    if (!opts?.length) return this.text();
    return `${this.text()}. ${opts.map((o) => `${o.id.toUpperCase()} şıkkı: ${o.text}`).join('. ')}`;
  });
  key = computed(() => this.text().slice(0, 80));
  show = computed(() => this.a11y.ttsSupported && this.a11y.prefs().tts && !!this.text());
  on = computed(() => this.a11y.speaking() === this.key());
}

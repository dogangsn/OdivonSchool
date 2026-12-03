import { Component, input } from '@angular/core';
import { ShapeId } from '../../core/minik';

/** One colored shape for the Minik renk/şekil games (viewBox 100×100). */
@Component({
  selector: 'app-minik-shape',
  template: `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      @switch (shape()) {
        @case ('daire') { <circle cx="50" cy="50" r="40" [attr.fill]="color()" /> }
        @case ('kare') { <rect x="14" y="14" width="72" height="72" rx="4" [attr.fill]="color()" /> }
        @case ('ucgen') { <polygon points="50,10 92,86 8,86" [attr.fill]="color()" stroke-linejoin="round" /> }
        @case ('dikdortgen') { <rect x="6" y="28" width="88" height="44" rx="4" [attr.fill]="color()" /> }
        @case ('yildiz') { <polygon points="50,6 61,38 95,38 67,58 78,92 50,71 22,92 33,58 5,38 39,38" [attr.fill]="color()" /> }
        @case ('kalp') { <path d="M50 88 C10 60 4 34 22 20 C36 9 48 18 50 28 C52 18 64 9 78 20 C96 34 90 60 50 88 Z" [attr.fill]="color()" /> }
      }
    </svg>
  `,
  styles: `
    :host { display: block; width: 100%; height: 100%; }
    svg { width: 100%; height: 100%; filter: drop-shadow(0 3px 0 rgba(0, 0, 0, 0.12)); }
  `,
})
export class MinikShape {
  shape = input.required<ShapeId>();
  color = input.required<string>();
}

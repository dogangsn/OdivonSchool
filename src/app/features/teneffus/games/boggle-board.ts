import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { BoggleView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-boggle-board',
  imports: [FormsModule],
  template: `
    <div class="bg-wrap">
      <div class="bg-grid">
        @for (ch of view().grid; track $index) {
          <button type="button" class="cube" (click)="append(ch)">{{ ch }}</button>
        }
      </div>

      @if (!isBoard() && view().phase === 'playing') {
        <div class="bg-input">
          <input
            type="text"
            maxlength="16"
            placeholder="Bitişik harflerden kelime yaz..."
            [ngModel]="word()"
            (ngModelChange)="word.set($event)"
            (keyup.enter)="submit()"
          />
          <button type="button" (click)="submit()">Ekle</button>
        </div>

        <div class="found-list">
          @for (w of view().myWords; track w.word) {
            <span class="chip">{{ w.word }} <strong>+{{ w.points }}</strong></span>
          }
        </div>
      }

      <div class="scores-bar">
        @for (p of players(); track p.uid) {
          @if (!p.left) {
            <span class="sc">{{ p.name }}: {{ view().counts[p.uid] || 0 }} kelime ({{ view().scores[p.uid] || 0 }}p)</span>
          }
        }
      </div>
    </div>
  `,
  styles: `
    .bg-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.1rem; width: 100%; }
    .bg-grid { display: grid; grid-template-columns: repeat(4, 72px); gap: 0.6rem; background: linear-gradient(145deg, #083344, #0e7490); padding: 1rem; border-radius: 24px; box-shadow: 0 20px 44px rgba(8, 51, 68, 0.35); }
    .cube { width: 72px; height: 72px; border-radius: 16px; border: none; background: linear-gradient(180deg, #ffffff, #e0f2fe); font-size: 1.85rem; font-weight: 900; color: #083344; cursor: pointer; box-shadow: 0 5px 0 #7dd3fc, 0 8px 16px rgba(0,0,0,0.2); transition: transform 0.12s; }
    .cube:hover { transform: translateY(-2px); }
    .cube:active { transform: translateY(3px); box-shadow: 0 2px 0 #7dd3fc; }
    .bg-input { display: flex; gap: 0.5rem; width: min(400px, 100%); }
    .bg-input input { flex: 1; padding: 0.65rem 0.9rem; border-radius: 12px; border: 2.5px solid #0891b2; font-weight: 900; text-transform: uppercase; letter-spacing: 0.08em; }
    .bg-input button { padding: 0.65rem 1.2rem; border-radius: 12px; border: none; background: #0891b2; color: #fff; font-weight: 900; cursor: pointer; box-shadow: 0 4px 0 #155e75; }
    .found-list { display: flex; flex-wrap: wrap; gap: 0.45rem; justify-content: center; max-width: 580px; }
    .chip { background: #ecfeff; border: 1.5px solid #67e8f9; color: #155e75; padding: 0.3rem 0.75rem; border-radius: 999px; font-weight: 800; font-size: 0.86rem; }
    .scores-bar { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: center; }
    .sc { background: #0f172a; color: #fff; padding: 0.4rem 0.85rem; border-radius: 999px; font-weight: 800; font-size: 0.85rem; }
  `,
})
export class BoggleBoard {
  readonly view = input.required<BoggleView>();
  readonly isBoard = input(false);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly word = signal('');

  append(ch: string): void {
    this.word.update((w) => (w + ch).slice(0, 16));
  }

  submit(): void {
    const t = this.word().trim();
    if (!t) return;
    this.act.emit({ kind: 'word', text: t });
    this.word.set('');
  }
}

import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { AnagramView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-anagram-board',
  imports: [FormsModule],
  template: `
    <div class="an-wrap">
      <div class="tiles">
        @for (ch of view().letters; track $index) {
          <button type="button" class="tile" (click)="append(ch)">{{ ch }}</button>
        }
      </div>

      @if (!isBoard() && view().phase === 'playing') {
        <div class="an-input">
          <input
            type="text"
            maxlength="8"
            placeholder="Bu harflerden kelime türet..."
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
    .an-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.15rem; width: 100%; }
    .tiles { display: flex; flex-wrap: wrap; gap: 0.6rem; justify-content: center; background: linear-gradient(145deg, #451a03, #78350f); padding: 1.1rem 1.35rem; border-radius: 22px; box-shadow: 0 18px 36px rgba(69, 26, 3, 0.32); }
    .tile { width: 60px; height: 60px; border-radius: 15px; border: none; background: linear-gradient(180deg, #fef9c3, #fde047); font-size: 1.75rem; font-weight: 900; color: #78350f; cursor: pointer; box-shadow: 0 5px 0 #ca8a04; transition: transform 0.12s; }
    .tile:hover { transform: translateY(-3px) rotate(-3deg); }
    .tile:active { transform: translateY(2px); }
    .an-input { display: flex; gap: 0.5rem; width: min(400px, 100%); }
    .an-input input { flex: 1; padding: 0.65rem 0.9rem; border-radius: 12px; border: 2.5px solid #d97706; font-weight: 900; text-transform: uppercase; letter-spacing: 0.08em; }
    .an-input button { padding: 0.65rem 1.2rem; border-radius: 12px; border: none; background: #d97706; color: #fff; font-weight: 900; cursor: pointer; box-shadow: 0 4px 0 #92400e; }
    .found-list { display: flex; flex-wrap: wrap; gap: 0.45rem; justify-content: center; max-width: 580px; }
    .chip { background: #fef3c7; color: #92400e; padding: 0.3rem 0.75rem; border-radius: 999px; font-weight: 800; font-size: 0.86rem; }
    .scores-bar { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: center; }
    .sc { background: #0f172a; color: #fff; padding: 0.4rem 0.85rem; border-radius: 999px; font-weight: 800; font-size: 0.85rem; }
  `,
})
export class AnagramBoard {
  readonly view = input.required<AnagramView>();
  readonly isBoard = input(false);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly word = signal('');

  append(ch: string): void {
    this.word.update((w) => (w + ch).slice(0, 8));
  }

  submit(): void {
    const t = this.word().trim();
    if (!t) return;
    this.act.emit({ kind: 'word', text: t });
    this.word.set('');
  }
}

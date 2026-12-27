import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { WordleVsView } from '../../../models/teneffus/games';

@Component({
  selector: 'app-wordle-vs-board',
  imports: [FormsModule],
  template: `
    <div class="wl-wrap">
      <div class="wl-head">
        <span>🟩 Tur {{ view().round }} / {{ view().maxRounds }} · 5 Harfli Türkçe Kelime Yarışı</span>
        @if (view().revealedWord) {
          <span class="rev">Kelime: <strong>{{ view().revealedWord }}</strong></span>
        }
      </div>

      <div class="wl-grid-layout">
        @if (!isBoard()) {
          <div class="my-panel">
            @for (row of [0,1,2,3,4,5]; track row) {
              <div class="wl-row">
                @for (col of [0,1,2,3,4]; track col) {
                  <span
                    class="tile"
                    [class.filled]="!!letterAt(row, col)"
                    [class.g]="view().myGuesses[row]?.tiles?.[col] === 'G'"
                    [class.y]="view().myGuesses[row]?.tiles?.[col] === 'Y'"
                    [class.x]="view().myGuesses[row]?.tiles?.[col] === 'X'"
                  >
                    {{ letterAt(row, col) }}
                  </span>
                }
              </div>
            }

            @if (!view().revealedWord && view().myGuesses.length < 6) {
              <div class="wl-input">
                <input type="text" maxlength="5" placeholder="5 HARFLİ..." [ngModel]="guess()" (ngModelChange)="guess.set($event)" (keyup.enter)="submit()" />
                <button type="button" (click)="submit()">Dene →</button>
              </div>
            }
          </div>
        }

        <div class="others-panel">
          <h4>🏁 Canlı Yarış (Harfler Gizli)</h4>
          @for (p of view().progress; track p.uid) {
            <div class="p-prog" [class.solved]="p.solved">
              <div class="p-top">
                <strong>{{ p.name }}</strong>
                <span>{{ p.solved ? '🏆 Buldu!' : p.attempts + '/6' }} · {{ p.score }}p</span>
              </div>
              <div class="mini-rows">
                @for (r of p.rows; track $index) {
                  <div class="mini-row">
                    @for (t of r; track $index) {
                      <span class="mt" [class.g]="t === 'G'" [class.y]="t === 'Y'"></span>
                    }
                  </div>
                }
              </div>
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: `
    .wl-wrap { display: flex; flex-direction: column; gap: 1.1rem; width: 100%; }
    .wl-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; font-weight: 800; background: #0f172a; color: #fff; padding: 0.75rem 1.15rem; border-radius: 14px; }
    .rev { background: #22c55e; color: #052e16; padding: 0.25rem 0.75rem; border-radius: 999px; font-weight: 900; }
    .wl-grid-layout { display: grid; grid-template-columns: repeat(auto-fit, minmax(275px, 1fr)); gap: 1.35rem; }
    .my-panel { display: flex; flex-direction: column; align-items: center; gap: 0.45rem; background: #0f172a; padding: 1.25rem; border-radius: 22px; box-shadow: 0 18px 40px rgba(15, 23, 42, 0.28); }
    .wl-row { display: grid; grid-template-columns: repeat(5, 52px); gap: 0.4rem; }
    .tile { width: 52px; height: 52px; border-radius: 11px; border: 2px solid #334155; display: grid; place-items: center; font-size: 1.5rem; font-weight: 900; background: #1e293b; color: #fff; }
    .tile.filled { animation: wl-flip 0.38s cubic-bezier(0.34, 1.56, 0.64, 1); }
    .tile.g { background: linear-gradient(135deg, #22c55e, #16a34a); border-color: #4ade80; box-shadow: 0 0 14px rgba(34, 197, 94, 0.45); }
    .tile.y { background: linear-gradient(135deg, #facc15, #ca8a04); border-color: #fde047; color: #0f172a; }
    .tile.x { background: #475569; border-color: #64748b; }
    @keyframes wl-flip { from { transform: rotateX(90deg); } to { transform: rotateX(0); } }
    .wl-input { display: flex; gap: 0.5rem; margin-top: 0.65rem; }
    .wl-input input { padding: 0.65rem 0.9rem; border-radius: 11px; border: 2px solid #22c55e; background: #020617; color: #fff; font-weight: 900; text-transform: uppercase; letter-spacing: 0.14em; width: 175px; text-align: center; }
    .wl-input button { padding: 0.65rem 1.1rem; border-radius: 11px; border: none; background: #22c55e; color: #052e16; font-weight: 900; cursor: pointer; box-shadow: 0 4px 0 #15803d; }
    .others-panel { background: #f8fafc; border: 1.5px solid #e2e8f0; border-radius: 20px; padding: 1rem; display: flex; flex-direction: column; gap: 0.6rem; }
    .others-panel h4 { margin: 0; font-weight: 900; }
    .p-prog { background: #fff; border: 1.5px solid #e2e8f0; border-radius: 12px; padding: 0.6rem 0.85rem; }
    .p-prog.solved { border-color: #22c55e; background: #f0fdf4; }
    .p-top { display: flex; justify-content: space-between; font-size: 0.88rem; margin-bottom: 0.35rem; }
    .mini-rows { display: flex; flex-direction: column; gap: 3px; }
    .mini-row { display: flex; gap: 4px; }
    .mt { width: 16px; height: 16px; border-radius: 4px; background: #94a3b8; }
    .mt.g { background: #22c55e; }
    .mt.y { background: #eab308; }
  `,
})
export class WordleVsBoard {
  readonly view = input.required<WordleVsView>();
  readonly isBoard = input(false);
  readonly act = output<unknown>();

  readonly guess = signal('');

  letterAt(row: number, col: number): string {
    const w = this.view().myGuesses[row]?.word;
    return w ? [...w][col] ?? '' : '';
  }

  submit(): void {
    const w = this.guess().trim();
    if (!w) return;
    this.act.emit({ kind: 'guess', word: w });
    this.guess.set('');
  }
}

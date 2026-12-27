import { Component, computed, input, output } from '@angular/core';
import type { XoxView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-xox-board',
  template: `
    <div class="board-wrap">
      <div class="score-strip">
        <div class="p-pill" [class.active]="view().turnIdx === 0">
          <span class="mark x">X</span>
          <span>{{ nameOf(view().players[0]) }}</span>
          <strong>{{ view().scores[0] }}</strong>
        </div>
        <div class="round-tag">Tur {{ view().round }} / {{ view().maxRounds }}</div>
        <div class="p-pill" [class.active]="view().turnIdx === 1">
          <span class="mark o">O</span>
          <span>{{ nameOf(view().players[1]) }}</span>
          <strong>{{ view().scores[1] }}</strong>
        </div>
      </div>

      <div class="xox-grid" [style.grid-template-columns]="'repeat(' + view().size + ', 1fr)'">
        @for (cell of view().board; track $index) {
          <button
            type="button"
            class="xox-cell"
            [class.x]="cell === 0"
            [class.o]="cell === 1"
            [class.win]="isWin($index)"
            [disabled]="!canPlay() || cell !== null"
            (click)="play($index)"
          >
            {{ cell === 0 ? 'X' : cell === 1 ? 'O' : '' }}
          </button>
        }
      </div>

      <p class="hint">
        @if (view().roundWinner !== null) {
          {{ view().roundWinner === 'draw' ? 'Berabere!' : nameOf(view().players[view().roundWinner === 0 ? 0 : 1]) + ' turu kazandı!' }}
        } @else if (canPlay()) {
          Sıra sende! Bir kare seç.
        } @else {
          Sıra: {{ nameOf(view().players[view().turnIdx]) }}
        }
      </p>
    </div>
  `,
  styles: `
    .board-wrap { display: flex; flex-direction: column; align-items: center; gap: 1rem; }
    .score-strip { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; justify-content: center; }
    .p-pill { display: flex; align-items: center; gap: 0.5rem; padding: 0.5rem 0.9rem; border-radius: 12px; background: #f1f5f9; border: 2px solid transparent; font-weight: 700; }
    .p-pill.active { border-color: #4f46e5; background: #eef2ff; }
    .mark { font-weight: 900; font-size: 1.1rem; }
    .mark.x { color: #ef4444; }
    .mark.o { color: #2563eb; }
    .round-tag { font-size: 0.85rem; font-weight: 700; color: #64748b; }
    .xox-grid { display: grid; gap: 0.6rem; width: min(360px, 90vw); }
    .xox-cell { aspect-ratio: 1; border-radius: 16px; border: 2px solid #cbd5e1; background: #fff; font-size: 2.5rem; font-weight: 900; cursor: pointer; transition: transform 0.12s, background 0.15s; }
    .xox-cell:hover:not(:disabled) { background: #f8fafc; transform: scale(1.03); }
    .xox-cell.x { color: #ef4444; }
    .xox-cell.o { color: #2563eb; }
    .xox-cell.win { background: #dcfce7; border-color: #16a34a; }
    .hint { font-weight: 700; color: #334155; margin: 0; }
  `,
})
export class XoxBoard {
  readonly view = input.required<XoxView>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly canPlay = computed(() => {
    const v = this.view();
    return v.roundWinner === null && v.players[v.turnIdx] === this.myUid();
  });

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  isWin(idx: number): boolean {
    return this.view().winLine?.includes(idx) ?? false;
  }

  play(cell: number): void {
    if (!this.canPlay()) return;
    this.act.emit({ kind: 'place', cell });
  }
}

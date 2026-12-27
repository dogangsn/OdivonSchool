import { Component, computed, input, output } from '@angular/core';
import type { ReversiView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-reversi-board',
  template: `
    <div class="rv-wrap">
      <div class="rv-scores">
        <span [class.active]="view().turnIdx === 0">⚫ {{ nameOf(view().players[0]) }}: <strong>{{ view().counts[0] }}</strong></span>
        <span [class.active]="view().turnIdx === 1">⚪ {{ nameOf(view().players[1]) }}: <strong>{{ view().counts[1] }}</strong></span>
      </div>

      <div class="rv-frame">
        <div class="rv-grid">
          @for (cell of view().board; track $index) {
            <button
              type="button"
              class="rv-cell"
              [class.valid]="myTurn() && isValid($index)"
              [class.last]="view().lastCell === $index"
              [disabled]="!myTurn() || !isValid($index)"
              (click)="place($index)"
            >
              @if (cell === 0) {
                <span class="disc d0"></span>
              } @else if (cell === 1) {
                <span class="disc d1"></span>
              } @else if (myTurn() && isValid($index)) {
                <span class="hint-dot"></span>
              }
            </button>
          }
        </div>
      </div>

      <p class="hint" [class.my-turn]="myTurn()">
        {{ myTurn() ? '⚡ Sıra SENDE! Parlayan karelerden birine taş koy.' : '⏳ Sıra: ' + nameOf(view().players[view().turnIdx]) }}
      </p>
    </div>
  `,
  styles: `
    .rv-wrap { display: flex; flex-direction: column; align-items: center; gap: 1rem; }
    .rv-scores { display: flex; gap: 1rem; font-weight: 800; }
    .rv-scores span { padding: 0.5rem 1rem; border-radius: 14px; background: #0f172a; color: #cbd5e1; border: 2px solid transparent; transition: all 0.2s; }
    .rv-scores span.active { border-color: #4ade80; color: #fff; box-shadow: 0 0 20px rgba(74, 222, 128, 0.45); transform: scale(1.05); }
    .rv-frame { background: linear-gradient(145deg, #064e3b, #022c22); padding: 10px; border-radius: 22px; box-shadow: 0 20px 44px rgba(6, 78, 59, 0.4); }
    .rv-grid { display: grid; grid-template-columns: repeat(8, 1fr); gap: 3px; width: min(400px, 90vw); }
    .rv-cell { aspect-ratio: 1; background: radial-gradient(circle, #15803d, #166534); border: none; border-radius: 6px; display: grid; place-items: center; cursor: default; padding: 0; transition: background 0.15s; }
    .rv-cell.valid { cursor: pointer; background: #16a34a; }
    .rv-cell.valid:hover { background: #22c55e; }
    .rv-cell.last { outline: 2.5px solid #facc15; z-index: 2; }
    .disc { width: 80%; height: 80%; border-radius: 50%; display: block; animation: rv-flip 0.34s cubic-bezier(0.34, 1.56, 0.64, 1); }
    .disc.d0 { background: radial-gradient(circle at 30% 30%, #475569, #0f172a 60%, #020617); box-shadow: 0 3px 6px rgba(0,0,0,0.55); }
    .disc.d1 { background: radial-gradient(circle at 30% 30%, #ffffff, #e2e8f0 65%, #94a3b8); box-shadow: 0 3px 6px rgba(0,0,0,0.4); }
    @keyframes rv-flip { from { transform: scaleX(0.1); } to { transform: scaleX(1); } }
    .hint-dot { width: 13px; height: 13px; border-radius: 50%; background: rgba(254, 240, 138, 0.75); box-shadow: 0 0 10px #fde047; animation: rv-pulse 1.2s infinite alternate; }
    @keyframes rv-pulse { from { transform: scale(0.8); } to { transform: scale(1.2); } }
    .hint { margin: 0; font-weight: 800; color: #334155; padding: 0.45rem 1rem; border-radius: 999px; background: #f1f5f9; }
    .hint.my-turn { background: #dcfce7; color: #166534; }
  `,
})
export class ReversiBoard {
  readonly view = input.required<ReversiView>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly myTurn = computed(() => this.view().players[this.view().turnIdx] === this.myUid());

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  isValid(idx: number): boolean {
    return this.view().validMoves.includes(idx);
  }

  place(cell: number): void {
    if (!this.myTurn()) return;
    this.act.emit({ kind: 'place', cell });
  }
}

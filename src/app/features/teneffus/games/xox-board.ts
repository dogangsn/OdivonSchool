import { Component, computed, input, output } from '@angular/core';
import type { XoxView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-xox-board',
  template: `
    <div class="board-wrap">
      <div class="score-strip">
        <div class="p-pill p-x" [class.active]="view().turnIdx === 0">
          <span class="mark x">X</span>
          <span>{{ nameOf(view().players[0]) }}</span>
          <strong>{{ view().scores[0] }}</strong>
        </div>
        <div class="round-tag">TUR {{ view().round }} / {{ view().maxRounds }}</div>
        <div class="p-pill p-o" [class.active]="view().turnIdx === 1">
          <span class="mark o">O</span>
          <span>{{ nameOf(view().players[1]) }}</span>
          <strong>{{ view().scores[1] }}</strong>
        </div>
      </div>

      <div class="xox-frame">
        <div class="xox-grid" [style.grid-template-columns]="'repeat(' + view().size + ', 1fr)'">
          @for (cell of view().board; track $index) {
            <button
              type="button"
              class="xox-cell"
              [class.x]="cell === 0"
              [class.o]="cell === 1"
              [class.filled]="cell !== null"
              [class.win]="isWin($index)"
              [disabled]="!canPlay() || cell !== null"
              (click)="play($index)"
            >
              @if (cell === 0) {
                <span class="glyph">X</span>
              } @else if (cell === 1) {
                <span class="glyph">O</span>
              }
            </button>
          }
        </div>
      </div>

      <p class="hint" [class.my-turn]="canPlay()">
        @if (view().roundWinner !== null) {
          {{ view().roundWinner === 'draw' ? '🤝 Tur Berabere!' : '🏆 ' + nameOf(view().players[view().roundWinner === 0 ? 0 : 1]) + ' turu kazandı!' }}
        } @else if (canPlay()) {
          ⚡ Sıra SENDE! Bir kare seç.
        } @else {
          ⏳ Sıra: {{ nameOf(view().players[view().turnIdx]) }}
        }
      </p>
    </div>
  `,
  styles: `
    .board-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.15rem; width: 100%; }
    .score-strip { display: flex; align-items: center; gap: 0.85rem; flex-wrap: wrap; justify-content: center; }
    .p-pill { display: flex; align-items: center; gap: 0.55rem; padding: 0.55rem 1.05rem; border-radius: 14px; background: #0f172a; color: #cbd5e1; border: 2px solid #1e293b; font-weight: 800; transition: all 0.25s; }
    .p-pill strong { font-size: 1.15rem; color: #fff; background: rgba(255,255,255,0.1); padding: 0.1rem 0.5rem; border-radius: 8px; }
    .p-pill.p-x.active { border-color: #f43f5e; box-shadow: 0 0 22px rgba(244, 63, 94, 0.45); transform: scale(1.05); color: #fff; }
    .p-pill.p-o.active { border-color: #38bdf8; box-shadow: 0 0 22px rgba(56, 189, 248, 0.45); transform: scale(1.05); color: #fff; }
    .mark { font-weight: 900; font-size: 1.2rem; }
    .mark.x { color: #fb7185; text-shadow: 0 0 10px #f43f5e; }
    .mark.o { color: #38bdf8; text-shadow: 0 0 10px #0ea5e9; }
    .round-tag { font-size: 0.78rem; font-weight: 900; letter-spacing: 0.08em; color: #4f46e5; background: #eef2ff; padding: 0.35rem 0.8rem; border-radius: 999px; }
    .xox-frame { background: linear-gradient(145deg, #0f172a, #1e1b4b); padding: 1rem; border-radius: 26px; box-shadow: 0 20px 44px rgba(15, 23, 42, 0.3), inset 0 1px 0 rgba(255,255,255,0.12); }
    .xox-grid { display: grid; gap: 0.65rem; width: min(350px, 84vw); }
    .xox-cell { aspect-ratio: 1; border-radius: 18px; border: 2px solid rgba(148,163,184,0.2); background: rgba(30,41,59,0.75); font-size: clamp(2.1rem, 6vw, 2.9rem); font-weight: 900; cursor: pointer; display: grid; place-items: center; transition: transform 0.16s, background 0.16s, border-color 0.2s; }
    .xox-cell:hover:not(:disabled) { background: rgba(99,102,241,0.22); border-color: #818cf8; transform: translateY(-2px); }
    .xox-cell.x .glyph { color: #fb7185; text-shadow: 0 0 18px rgba(244, 63, 94, 0.8); }
    .xox-cell.o .glyph { color: #38bdf8; text-shadow: 0 0 18px rgba(56, 189, 248, 0.8); }
    .glyph { animation: xox-pop 0.32s cubic-bezier(0.34, 1.56, 0.64, 1); }
    @keyframes xox-pop { from { transform: scale(0.2) rotate(-20deg); opacity: 0; } to { transform: scale(1) rotate(0); opacity: 1; } }
    .xox-cell.win { background: rgba(34, 197, 94, 0.28); border-color: #4ade80; box-shadow: 0 0 26px rgba(74, 222, 128, 0.6); animation: xox-win 0.9s ease-in-out infinite alternate; }
    @keyframes xox-win { from { transform: scale(1); } to { transform: scale(1.06); } }
    .hint { font-weight: 800; color: #334155; margin: 0; padding: 0.45rem 1rem; border-radius: 999px; background: #f1f5f9; }
    .hint.my-turn { background: #dcfce7; color: #166534; }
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

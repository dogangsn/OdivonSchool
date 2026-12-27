import { Component, computed, input, output } from '@angular/core';
import type { Connect4View } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-connect4-board',
  template: `
    <div class="c4-wrap">
      <div class="c4-header">
        <span class="badge red" [class.active]="view().turnIdx === 0">🔴 {{ nameOf(view().players[0]) }}</span>
        <span class="badge yellow" [class.active]="view().turnIdx === 1">🟡 {{ nameOf(view().players[1]) }}</span>
      </div>

      <div class="c4-cols">
        @for (col of colIndices; track col) {
          <button type="button" class="drop-btn" [disabled]="!canPlay()" (click)="drop(col)">⬇</button>
        }
      </div>

      <div class="c4-cabinet">
        <div class="c4-grid">
          @for (cell of view().board; track $index) {
            <button
              type="button"
              class="c4-slot"
              [class.p0]="cell === 0"
              [class.p1]="cell === 1"
              [class.last]="view().lastCell === $index"
              [class.win]="isWin($index)"
              [disabled]="!canPlay()"
              (click)="drop($index % 7)"
            ></button>
          }
        </div>
      </div>

      <p class="hint" [class.my-turn]="canPlay()">
        {{ canPlay() ? '⚡ Sıra SENDE! Bir sütuna pul bırak.' : '⏳ Sıra: ' + nameOf(view().players[view().turnIdx]) }}
      </p>
    </div>
  `,
  styles: `
    .c4-wrap { display: flex; flex-direction: column; align-items: center; gap: 0.85rem; width: 100%; }
    .c4-header { display: flex; gap: 1rem; font-weight: 800; }
    .badge { padding: 0.5rem 1rem; border-radius: 14px; background: #0f172a; color: #cbd5e1; border: 2px solid transparent; transition: all 0.2s; }
    .badge.red.active { border-color: #ef4444; color: #fff; box-shadow: 0 0 20px rgba(239, 68, 68, 0.45); transform: scale(1.05); }
    .badge.yellow.active { border-color: #facc15; color: #fff; box-shadow: 0 0 20px rgba(250, 204, 21, 0.45); transform: scale(1.05); }
    .c4-cols { display: grid; grid-template-columns: repeat(7, 1fr); gap: 0.45rem; width: min(440px, 92vw); }
    .drop-btn { padding: 0.4rem; border-radius: 10px; border: none; background: linear-gradient(180deg, #e0e7ff, #c7d2fe); color: #312e81; font-weight: 900; cursor: pointer; box-shadow: 0 3px 0 #818cf8; transition: transform 0.12s; }
    .drop-btn:hover:not(:disabled) { transform: translateY(-2px); background: #818cf8; color: #fff; }
    .c4-cabinet { background: linear-gradient(160deg, #1d4ed8, #1e3a8a); padding: 0.85rem; border-radius: 22px; box-shadow: 0 20px 44px rgba(30, 58, 138, 0.42), inset 0 2px 0 rgba(255,255,255,0.22); }
    .c4-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 0.5rem; width: min(420px, 88vw); }
    .c4-slot { aspect-ratio: 1; border-radius: 50%; border: none; background: radial-gradient(circle at 35% 35%, #dbeafe, #93c5fd); box-shadow: inset 0 4px 8px rgba(15, 23, 42, 0.35); cursor: pointer; }
    .c4-slot.p0 { background: radial-gradient(circle at 30% 30%, #fca5a5, #ef4444 45%, #b91c1c 100%); box-shadow: inset 0 -4px 6px rgba(0,0,0,0.3), 0 0 12px rgba(239, 68, 68, 0.5); }
    .c4-slot.p1 { background: radial-gradient(circle at 30% 30%, #fef08a, #facc15 45%, #ca8a04 100%); box-shadow: inset 0 -4px 6px rgba(0,0,0,0.25), 0 0 12px rgba(250, 204, 21, 0.5); }
    .c4-slot.last { animation: c4-drop 0.42s cubic-bezier(0.22, 1.35, 0.36, 1); }
    @keyframes c4-drop { 0% { transform: translateY(-160px); opacity: 0.7; } 75% { transform: translateY(4px); } 100% { transform: translateY(0); opacity: 1; } }
    .c4-slot.win { outline: 4px solid #4ade80; box-shadow: 0 0 24px #4ade80; }
    .hint { font-weight: 800; color: #334155; margin: 0; padding: 0.45rem 1rem; border-radius: 999px; background: #f1f5f9; }
    .hint.my-turn { background: #dcfce7; color: #166534; }
  `,
})
export class Connect4Board {
  readonly view = input.required<Connect4View>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly colIndices = [0, 1, 2, 3, 4, 5, 6];
  readonly canPlay = computed(() => !this.view().winLine && this.view().players[this.view().turnIdx] === this.myUid());

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  isWin(idx: number): boolean {
    return this.view().winLine?.includes(idx) ?? false;
  }

  drop(col: number): void {
    if (!this.canPlay()) return;
    this.act.emit({ kind: 'drop', col });
  }
}

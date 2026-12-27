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

      <div class="c4-grid">
        @for (cell of view().board; track $index) {
          <button
            type="button"
            class="c4-slot"
            [class.p0]="cell === 0"
            [class.p1]="cell === 1"
            [class.win]="isWin($index)"
            [disabled]="!canPlay()"
            (click)="drop($index % 7)"
          ></button>
        }
      </div>

      <p class="hint">{{ canPlay() ? 'Sıra sende! Bir sütuna pul bırak.' : 'Sıra: ' + nameOf(view().players[view().turnIdx]) }}</p>
    </div>
  `,
  styles: `
    .c4-wrap { display: flex; flex-direction: column; align-items: center; gap: 0.75rem; }
    .c4-header { display: flex; gap: 1rem; font-weight: 700; }
    .badge { padding: 0.45rem 0.9rem; border-radius: 12px; background: #f1f5f9; border: 2px solid transparent; }
    .badge.active { border-color: #4f46e5; background: #eef2ff; }
    .c4-cols { display: grid; grid-template-columns: repeat(7, 1fr); gap: 0.4rem; width: min(420px, 94vw); }
    .drop-btn { padding: 0.35rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-weight: 900; cursor: pointer; }
    .drop-btn:hover:not(:disabled) { background: #e0e7ff; }
    .c4-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 0.45rem; background: #1d4ed8; padding: 0.65rem; border-radius: 16px; width: min(420px, 94vw); }
    .c4-slot { aspect-ratio: 1; border-radius: 50%; border: none; background: #eff6ff; cursor: pointer; }
    .c4-slot.p0 { background: #ef4444; box-shadow: inset 0 -3px 0 #b91c1c; }
    .c4-slot.p1 { background: #facc15; box-shadow: inset 0 -3px 0 #ca8a04; }
    .c4-slot.win { outline: 4px solid #22c55e; }
    .hint { font-weight: 700; color: #334155; margin: 0; }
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

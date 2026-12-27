import { Component, computed, input, output, signal } from '@angular/core';
import type { SosView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-sos-board',
  template: `
    <div class="board-wrap">
      <div class="score-strip">
        <div class="p-pill p0" [class.active]="view().turnIdx === 0">
          <span>🟠 {{ nameOf(view().players[0]) }}</span>
          <strong>{{ view().scores[0] }}</strong>
        </div>

        <div class="letter-picker">
          <button type="button" [class.sel]="letter() === 'S'" (click)="letter.set('S')">S</button>
          <button type="button" [class.sel]="letter() === 'O'" (click)="letter.set('O')">O</button>
        </div>

        <div class="p-pill p1" [class.active]="view().turnIdx === 1">
          <span>🔵 {{ nameOf(view().players[1]) }}</span>
          <strong>{{ view().scores[1] }}</strong>
        </div>
      </div>

      <div class="sos-paper">
        <div class="sos-grid" [style.grid-template-columns]="'repeat(' + view().size + ', 1fr)'">
          @for (cell of view().board; track $index) {
            <button
              type="button"
              class="sos-cell"
              [class.hit0]="lineOwner($index) === 0"
              [class.hit1]="lineOwner($index) === 1"
              [disabled]="!canPlay() || cell !== null"
              (click)="play($index)"
            >
              @if (cell) {
                <span class="stamp">{{ cell }}</span>
              }
            </button>
          }
        </div>
      </div>

      <p class="hint" [class.my-turn]="canPlay()">
        @if (canPlay()) {
          ⚡ Sıra SENDE! Seçili harf: <strong>{{ letter() }}</strong> · SOS yapınca ekstra hamle kazanırsın!
        } @else {
          ⏳ Sıra: {{ nameOf(view().players[view().turnIdx]) }}
        }
      </p>
    </div>
  `,
  styles: `
    .board-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.1rem; width: 100%; }
    .score-strip { display: flex; align-items: center; gap: 0.85rem; flex-wrap: wrap; justify-content: center; }
    .p-pill { display: flex; align-items: center; gap: 0.55rem; padding: 0.55rem 1rem; border-radius: 14px; background: #f8fafc; border: 2px solid #e2e8f0; font-weight: 800; transition: all 0.2s; }
    .p-pill strong { background: #0f172a; color: #fff; padding: 0.1rem 0.5rem; border-radius: 8px; }
    .p-pill.p0.active { border-color: #f59e0b; background: #fffbeb; box-shadow: 0 0 20px rgba(245, 158, 11, 0.35); transform: scale(1.05); }
    .p-pill.p1.active { border-color: #2563eb; background: #eff6ff; box-shadow: 0 0 20px rgba(37, 99, 235, 0.35); transform: scale(1.05); }
    .letter-picker { display: flex; gap: 0.4rem; background: #0f172a; padding: 0.3rem; border-radius: 14px; box-shadow: 0 6px 16px rgba(15, 23, 42, 0.2); }
    .letter-picker button { width: 48px; height: 42px; border: none; border-radius: 10px; font-weight: 900; font-size: 1.25rem; cursor: pointer; background: transparent; color: #94a3b8; transition: all 0.18s; }
    .letter-picker button.sel { background: linear-gradient(135deg, #f59e0b, #ef4444); color: #fff; transform: scale(1.06); box-shadow: 0 4px 12px rgba(245, 158, 11, 0.45); }
    .sos-paper { background: linear-gradient(180deg, #fffdf5 0%, #fef9c3 100%); border: 2px solid #fde047; padding: 1rem; border-radius: 24px; box-shadow: 0 16px 36px rgba(180, 83, 9, 0.14); }
    .sos-grid { display: grid; gap: 0.45rem; width: min(390px, 86vw); }
    .sos-cell { aspect-ratio: 1; border-radius: 12px; border: 2px solid #cbd5e1; background: #fff; font-size: 1.55rem; font-weight: 900; cursor: pointer; color: #0f172a; box-shadow: 0 3px 0 #e2e8f0; transition: transform 0.12s, border-color 0.15s; }
    .sos-cell:hover:not(:disabled) { border-color: #f59e0b; transform: translateY(-2px); }
    .sos-cell.hit0 { background: linear-gradient(135deg, #fef08a, #fde047); border-color: #d97706; color: #92400e; box-shadow: 0 0 14px rgba(245, 158, 11, 0.5); }
    .sos-cell.hit1 { background: linear-gradient(135deg, #bfdbfe, #93c5fd); border-color: #2563eb; color: #1e3a8a; box-shadow: 0 0 14px rgba(37, 99, 235, 0.5); }
    .stamp { display: inline-block; animation: sos-pop 0.28s cubic-bezier(0.34, 1.56, 0.64, 1); }
    @keyframes sos-pop { from { transform: scale(1.8); opacity: 0; } to { transform: scale(1); opacity: 1; } }
    .hint { font-weight: 800; color: #334155; margin: 0; padding: 0.45rem 1rem; border-radius: 999px; background: #f1f5f9; }
    .hint.my-turn { background: #fef3c7; color: #92400e; }
  `,
})
export class SosBoard {
  readonly view = input.required<SosView>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly letter = signal<'S' | 'O'>('S');
  readonly canPlay = computed(() => this.view().players[this.view().turnIdx] === this.myUid());

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  lineOwner(idx: number): 0 | 1 | null {
    const found = this.view().lines.find((l) => l.cells.includes(idx));
    return found ? found.by : null;
  }

  play(cell: number): void {
    if (!this.canPlay()) return;
    this.act.emit({ kind: 'place', cell, letter: this.letter() });
  }
}

import { Component, computed, input, output } from '@angular/core';
import type { BattleshipView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-battleship-board',
  template: `
    <div class="bs-wrap">
      <div class="bs-status">
        <span>🚢 {{ nameOf(view().players[0]) }}: {{ view().shipsLeft[0] }} gemi</span>
        <span class="phase-pill">
          @if (view().phase === 'placement') {
            ⚓ Filo Yerleştirme
          } @else {
            🎯 {{ canFire() ? 'Sıra Sende — Ateş Et!' : 'Sıra: ' + nameOf(view().players[view().turnIdx]) }}
          }
        </span>
        <span>🚢 {{ nameOf(view().players[1]) }}: {{ view().shipsLeft[1] }} gemi</span>
      </div>

      @if (view().phase === 'placement' && myIndex() !== -1) {
        <div class="placement-bar">
          <p>Filon otomatik yerleşti. İstersen yeniden karıştır veya hazır olduğunu onayla!</p>
          <div class="placement-btns">
            <button type="button" class="btn-rand" (click)="autoPlace()">🎲 Rastgele Yerleştir &amp; Hazırım</button>
          </div>
          @if (view().ready[myIndex()]) {
            <span class="ready-ok">✅ Filon hazır, rakip bekleniyor...</span>
          }
        </div>
      }

      <div class="bs-grids">
        <div class="grid-box">
          <h4>🛡️ Senin Filon</h4>
          <div class="sea-grid" [style.grid-template-columns]="'repeat(' + view().size + ', 1fr)'">
            @for (idx of cells(); track idx) {
              <div
                class="sea-cell"
                [class.ship]="hasMyShip(idx)"
                [class.hit]="view().incomingShots[idx] === 'hit'"
                [class.miss]="view().incomingShots[idx] === 'miss'"
              >
                @if (view().incomingShots[idx] === 'hit') { 💥 }
                @else if (view().incomingShots[idx] === 'miss') { • }
                @else if (hasMyShip(idx)) { 🚢 }
              </div>
            }
          </div>
        </div>

        <div class="grid-box">
          <h4>🎯 Rakip Radarı</h4>
          <div class="sea-grid" [style.grid-template-columns]="'repeat(' + view().size + ', 1fr)'">
            @for (idx of cells(); track idx) {
              <button
                type="button"
                class="sea-cell target"
                [class.hit]="view().outgoingShots[idx] === 'hit'"
                [class.miss]="view().outgoingShots[idx] === 'miss'"
                [class.sunk]="isEnemySunk(idx)"
                [disabled]="!canFire() || !!view().outgoingShots[idx]"
                (click)="fire(idx)"
              >
                @if (isEnemySunk(idx)) { ☠️ }
                @else if (view().outgoingShots[idx] === 'hit') { 🔥 }
                @else if (view().outgoingShots[idx] === 'miss') { 🌊 }
              </button>
            }
          </div>
        </div>
      </div>
    </div>
  `,
  styles: `
    .bs-wrap { display: flex; flex-direction: column; gap: 1rem; align-items: center; }
    .bs-status { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; justify-content: center; font-weight: 700; }
    .phase-pill { background: #0284c7; color: #fff; padding: 0.4rem 0.9rem; border-radius: 999px; font-size: 0.9rem; }
    .placement-bar { background: #f0f9ff; border: 1px solid #bae6fd; padding: 0.9rem 1.2rem; border-radius: 14px; text-align: center; }
    .placement-bar p { margin: 0 0 0.6rem; font-weight: 600; color: #0c4a6e; }
    .btn-rand { background: #0284c7; color: #fff; border: none; border-radius: 10px; padding: 0.6rem 1.2rem; font-weight: 700; cursor: pointer; }
    .ready-ok { display: block; margin-top: 0.5rem; color: #15803d; font-weight: 700; }
    .bs-grids { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1.25rem; width: 100%; max-width: 720px; }
    .grid-box h4 { margin: 0 0 0.5rem; text-align: center; color: #0f172a; }
    .sea-grid { display: grid; gap: 3px; background: #0369a1; padding: 5px; border-radius: 12px; }
    .sea-cell { aspect-ratio: 1; border-radius: 5px; border: none; background: #e0f2fe; display: grid; place-items: center; font-size: 0.9rem; }
    .sea-cell.target { cursor: pointer; }
    .sea-cell.target:hover:not(:disabled) { background: #bae6fd; }
    .sea-cell.ship { background: #475569; color: #fff; }
    .sea-cell.hit { background: #fca5a5; }
    .sea-cell.sunk { background: #dc2626; color: #fff; }
    .sea-cell.miss { background: #cbd5e1; color: #475569; }
  `,
})
export class BattleshipBoard {
  readonly view = input.required<BattleshipView>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly cells = computed(() => Array.from({ length: this.view().size * this.view().size }, (_, i) => i));
  readonly myIndex = computed(() => this.view().players.indexOf(this.myUid() ?? ''));
  readonly canFire = computed(() => {
    const v = this.view();
    return v.phase === 'battle' && v.players[v.turnIdx] === this.myUid();
  });

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  hasMyShip(idx: number): boolean {
    return this.view().myShips.some((s) => s.cells.includes(idx));
  }

  isEnemySunk(idx: number): boolean {
    return this.view().enemySunkShips.some((s) => s.cells.includes(idx));
  }

  autoPlace(): void {
    this.act.emit({ kind: 'auto_place' });
  }

  fire(cell: number): void {
    if (!this.canFire()) return;
    this.act.emit({ kind: 'fire', cell });
  }
}

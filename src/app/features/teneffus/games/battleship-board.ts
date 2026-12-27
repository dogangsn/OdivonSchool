import { Component, computed, input, output } from '@angular/core';
import type { BattleshipView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-battleship-board',
  template: `
    <div class="bs-wrap">
      <div class="bs-status">
        <span class="fleet-pill">🚢 {{ nameOf(view().players[0]) }}: <strong>{{ view().shipsLeft[0] }}</strong></span>
        <span class="phase-pill" [class.fire]="canFire()">
          @if (view().phase === 'placement') {
            ⚓ Filo Yerleştirme
          } @else {
            🎯 {{ canFire() ? 'SIRA SENDE — ATEŞ ET!' : 'Sıra: ' + nameOf(view().players[view().turnIdx]) }}
          }
        </span>
        <span class="fleet-pill">🚢 {{ nameOf(view().players[1]) }}: <strong>{{ view().shipsLeft[1] }}</strong></span>
      </div>

      @if (view().phase === 'placement' && myIndex() !== -1) {
        <div class="placement-bar">
          <p>Filon otomatik yerleşti. İstersen yeniden karıştırıp savaşı başlat!</p>
          <button type="button" class="btn-rand" (click)="autoPlace()">🎲 Filonu Karıştır &amp; Hazırım</button>
          @if (view().ready[myIndex()]) {
            <span class="ready-ok">✅ Filon hazır, rakip bekleniyor...</span>
          }
        </div>
      }

      <div class="bs-grids">
        <div class="grid-box">
          <h4>🛡️ Senin Filon</h4>
          <div class="sea-grid own" [style.grid-template-columns]="'repeat(' + view().size + ', 1fr)'">
            @for (idx of cells(); track idx) {
              <div
                class="sea-cell"
                [class.ship]="hasMyShip(idx)"
                [class.hit]="view().incomingShots[idx] === 'hit'"
                [class.miss]="view().incomingShots[idx] === 'miss'"
              >
                @if (view().incomingShots[idx] === 'hit') { <span class="boom">💥</span> }
                @else if (view().incomingShots[idx] === 'miss') { <span class="splash">○</span> }
                @else if (hasMyShip(idx)) { <span class="hull"></span> }
              </div>
            }
          </div>
        </div>

        <div class="grid-box">
          <h4>📡 Rakip Radarı</h4>
          <div class="sea-grid radar" [class.active-radar]="canFire()" [style.grid-template-columns]="'repeat(' + view().size + ', 1fr)'">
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
                @if (isEnemySunk(idx)) { <span class="boom">☠️</span> }
                @else if (view().outgoingShots[idx] === 'hit') { <span class="boom">🔥</span> }
                @else if (view().outgoingShots[idx] === 'miss') { <span class="splash">🌊</span> }
              </button>
            }
          </div>
        </div>
      </div>
    </div>
  `,
  styles: `
    .bs-wrap { display: flex; flex-direction: column; gap: 1.1rem; align-items: center; width: 100%; }
    .bs-status { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; justify-content: center; font-weight: 800; }
    .fleet-pill { background: #0f172a; color: #e2e8f0; padding: 0.45rem 0.9rem; border-radius: 12px; }
    .fleet-pill strong { color: #38bdf8; }
    .phase-pill { background: linear-gradient(135deg, #0284c7, #2563eb); color: #fff; padding: 0.45rem 1rem; border-radius: 999px; font-size: 0.9rem; }
    .phase-pill.fire { background: linear-gradient(135deg, #ef4444, #f97316); box-shadow: 0 0 20px rgba(239, 68, 68, 0.5); animation: bs-pulse 1.2s infinite alternate; }
    @keyframes bs-pulse { from { transform: scale(1); } to { transform: scale(1.05); } }
    .placement-bar { background: linear-gradient(135deg, #0c4a6e, #0369a1); color: #fff; padding: 1rem 1.35rem; border-radius: 16px; text-align: center; box-shadow: 0 10px 24px rgba(3, 105, 161, 0.25); }
    .placement-bar p { margin: 0 0 0.7rem; font-weight: 600; color: #e0f2fe; }
    .btn-rand { background: #38bdf8; color: #082f49; border: none; border-radius: 11px; padding: 0.65rem 1.3rem; font-weight: 900; cursor: pointer; box-shadow: 0 4px 0 #0284c7; }
    .ready-ok { display: block; margin-top: 0.6rem; color: #bbf7d0; font-weight: 800; }
    .bs-grids { display: grid; grid-template-columns: repeat(auto-fit, minmax(275px, 1fr)); gap: 1.35rem; width: 100%; max-width: 760px; }
    .grid-box h4 { margin: 0 0 0.55rem; text-align: center; color: #0f172a; font-weight: 900; }
    .sea-grid { display: grid; gap: 3px; background: linear-gradient(145deg, #082f49, #0c4a6e); padding: 8px; border-radius: 16px; box-shadow: 0 14px 30px rgba(8, 47, 73, 0.28); }
    .sea-grid.active-radar { box-shadow: 0 0 0 3px #38bdf8, 0 14px 30px rgba(14, 165, 233, 0.35); }
    .sea-cell { aspect-ratio: 1; border-radius: 6px; border: 1px solid rgba(56, 189, 248, 0.18); background: rgba(14, 165, 233, 0.22); display: grid; place-items: center; font-size: 0.95rem; transition: background 0.15s, transform 0.12s; }
    .sea-cell.target { cursor: crosshair; }
    .sea-cell.target:hover:not(:disabled) { background: rgba(56, 189, 248, 0.55); transform: scale(1.08); }
    .sea-cell.ship { background: linear-gradient(135deg, #475569, #334155); border-color: #94a3b8; }
    .hull { width: 60%; height: 60%; border-radius: 4px; background: #cbd5e1; }
    .sea-cell.hit { background: rgba(239, 68, 68, 0.45); border-color: #f87171; }
    .sea-cell.sunk { background: linear-gradient(135deg, #dc2626, #991b1b); border-color: #fca5a5; }
    .sea-cell.miss { background: rgba(15, 23, 42, 0.55); color: #7dd3fc; }
    .boom { display: inline-block; animation: bs-boom 0.35s cubic-bezier(0.34, 1.56, 0.64, 1); }
    @keyframes bs-boom { from { transform: scale(0.2); } to { transform: scale(1.1); } }
    .splash { opacity: 0.75; font-size: 0.85rem; }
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

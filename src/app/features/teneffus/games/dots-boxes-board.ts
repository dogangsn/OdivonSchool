import { Component, computed, input, output } from '@angular/core';
import type { DotsBoxesView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-dots-boxes-board',
  template: `
    <div class="db-wrap">
      <div class="db-scores">
        <span class="p0" [class.active]="view().turnIdx === 0">🟦 {{ nameOf(view().players[0]) }}: <strong>{{ view().scores[0] }}</strong></span>
        <span class="p1" [class.active]="view().turnIdx === 1">🟥 {{ nameOf(view().players[1]) }}: <strong>{{ view().scores[1] }}</strong></span>
      </div>

      <div class="db-grid">
        @for (r of rows(); track r) {
          <div class="db-row">
            @for (c of cols(); track c) {
              <span class="dot"></span>
              @if (c < view().size) {
                <button
                  type="button"
                  class="edge-h"
                  [class.p0]="view().hEdges[r * view().size + c] === 0"
                  [class.p1]="view().hEdges[r * view().size + c] === 1"
                  [disabled]="!canPlay() || view().hEdges[r * view().size + c] !== null"
                  (click)="pick('h', r * view().size + c)"
                ></button>
              }
            }
          </div>
          @if (r < view().size) {
            <div class="db-row mid">
              @for (c of cols(); track c) {
                <button
                  type="button"
                  class="edge-v"
                  [class.p0]="view().vEdges[r * (view().size + 1) + c] === 0"
                  [class.p1]="view().vEdges[r * (view().size + 1) + c] === 1"
                  [disabled]="!canPlay() || view().vEdges[r * (view().size + 1) + c] !== null"
                  (click)="pick('v', r * (view().size + 1) + c)"
                ></button>
                @if (c < view().size) {
                  <div
                    class="box"
                    [class.p0]="view().boxes[r * view().size + c] === 0"
                    [class.p1]="view().boxes[r * view().size + c] === 1"
                  >
                    {{ view().boxes[r * view().size + c] === 0 ? '★' : view().boxes[r * view().size + c] === 1 ? '◆' : '' }}
                  </div>
                }
              }
            </div>
          }
        }
      </div>

      <p class="hint" [class.my-turn]="canPlay()">
        {{ canPlay() ? '⚡ Sıra SENDE! Bir çizgi seç (kutu kapatan tekrar oynar).' : '⏳ Sıra: ' + nameOf(view().players[view().turnIdx]) }}
      </p>
    </div>
  `,
  styles: `
    .db-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.1rem; }
    .db-scores { display: flex; gap: 1rem; font-weight: 800; }
    .db-scores span { padding: 0.5rem 1rem; border-radius: 14px; background: #0f172a; color: #cbd5e1; border: 2px solid transparent; transition: all 0.2s; }
    .db-scores .p0.active { border-color: #38bdf8; color: #fff; box-shadow: 0 0 20px rgba(56, 189, 248, 0.45); transform: scale(1.05); }
    .db-scores .p1.active { border-color: #f43f5e; color: #fff; box-shadow: 0 0 20px rgba(244, 63, 94, 0.45); transform: scale(1.05); }
    .db-grid { display: flex; flex-direction: column; gap: 3px; background: linear-gradient(145deg, #0f172a, #1e293b); padding: 1.3rem; border-radius: 24px; box-shadow: 0 20px 44px rgba(15, 23, 42, 0.35); }
    .db-row { display: flex; align-items: center; gap: 3px; }
    .dot { width: 14px; height: 14px; border-radius: 50%; background: #e2e8f0; box-shadow: 0 0 8px rgba(226, 232, 240, 0.6); flex-shrink: 0; }
    .edge-h { width: 52px; height: 12px; border: none; border-radius: 6px; background: rgba(148, 163, 184, 0.22); cursor: pointer; transition: all 0.15s; }
    .edge-v { width: 12px; height: 52px; border: none; border-radius: 6px; background: rgba(148, 163, 184, 0.22); cursor: pointer; transition: all 0.15s; }
    .edge-h:hover:not(:disabled), .edge-v:hover:not(:disabled) { background: #a5b4fc; box-shadow: 0 0 12px #818cf8; }
    .edge-h.p0, .edge-v.p0 { background: #38bdf8; box-shadow: 0 0 14px rgba(56, 189, 248, 0.8); }
    .edge-h.p1, .edge-v.p1 { background: #fb7185; box-shadow: 0 0 14px rgba(251, 113, 133, 0.8); }
    .box { width: 52px; height: 52px; border-radius: 10px; display: grid; place-items: center; font-weight: 900; font-size: 1.25rem; }
    .box.p0 { background: rgba(56, 189, 248, 0.35); color: #bae6fd; animation: db-pop 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); }
    .box.p1 { background: rgba(251, 113, 133, 0.35); color: #fecdd3; animation: db-pop 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); }
    @keyframes db-pop { from { transform: scale(0.3); opacity: 0; } to { transform: scale(1); opacity: 1; } }
    .hint { margin: 0; font-weight: 800; color: #334155; padding: 0.45rem 1rem; border-radius: 999px; background: #f1f5f9; }
    .hint.my-turn { background: #dbeafe; color: #1e40af; }
  `,
})
export class DotsBoxesBoard {
  readonly view = input.required<DotsBoxesView>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly rows = computed(() => Array.from({ length: this.view().size + 1 }, (_, i) => i));
  readonly cols = computed(() => Array.from({ length: this.view().size + 1 }, (_, i) => i));
  readonly canPlay = computed(() => this.view().players[this.view().turnIdx] === this.myUid());

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  pick(orient: 'h' | 'v', index: number): void {
    if (!this.canPlay()) return;
    this.act.emit({ kind: 'edge', orient, index });
  }
}

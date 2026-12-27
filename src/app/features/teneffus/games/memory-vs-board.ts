import { Component, computed, input, output } from '@angular/core';
import type { MemoryVsView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-memory-vs-board',
  template: `
    <div class="mem-wrap">
      <div class="mem-scores">
        <span [class.active]="view().turnIdx === 0">{{ nameOf(view().players[0]) }}: <strong>{{ view().scores[0] }}</strong></span>
        <span [class.active]="view().turnIdx === 1">{{ nameOf(view().players[1]) }}: <strong>{{ view().scores[1] }}</strong></span>
      </div>

      <div class="mem-grid" [style.grid-template-columns]="'repeat(' + view().cols + ', 1fr)'">
        @for (card of view().cards; track card.index) {
          <button
            type="button"
            class="mem-card"
            [class.open]="card.revealed"
            [class.matched]="card.matched"
            [disabled]="!canFlip() || card.revealed"
            (click)="flip(card.index)"
          >
            {{ card.revealed ? card.emoji : '❓' }}
          </button>
        }
      </div>

      <p class="hint">{{ canFlip() ? 'Sıra sende! 2 kart aç.' : 'Sıra: ' + nameOf(view().players[view().turnIdx]) }}</p>
    </div>
  `,
  styles: `
    .mem-wrap { display: flex; flex-direction: column; align-items: center; gap: 1rem; }
    .mem-scores { display: flex; gap: 1rem; font-weight: 700; }
    .mem-scores span { padding: 0.45rem 0.9rem; border-radius: 12px; background: #f1f5f9; border: 2px solid transparent; }
    .mem-scores span.active { border-color: #ec4899; background: #fdf2f8; }
    .mem-grid { display: grid; gap: 0.55rem; width: min(420px, 94vw); }
    .mem-card { aspect-ratio: 1; border-radius: 14px; border: 2px solid #cbd5e1; background: linear-gradient(135deg, #ec4899, #8b5cf6); color: #fff; font-size: 1.8rem; cursor: pointer; transition: transform 0.15s; }
    .mem-card.open { background: #fff; color: #0f172a; border-color: #ec4899; }
    .mem-card.matched { background: #dcfce7; border-color: #16a34a; opacity: 0.85; }
    .hint { font-weight: 700; color: #334155; margin: 0; }
  `,
})
export class MemoryVsBoard {
  readonly view = input.required<MemoryVsView>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly canFlip = computed(() => this.view().players[this.view().turnIdx] === this.myUid());

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  flip(index: number): void {
    if (!this.canFlip()) return;
    this.act.emit({ kind: 'flip', index });
  }
}

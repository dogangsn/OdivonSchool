import { Component, computed, input, output } from '@angular/core';
import type { MemoryVsView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-memory-vs-board',
  template: `
    <div class="mem-wrap">
      <div class="mem-scores">
        <span [class.active]="view().turnIdx === 0">🃏 {{ nameOf(view().players[0]) }}: <strong>{{ view().scores[0] }}</strong></span>
        <span [class.active]="view().turnIdx === 1">🃏 {{ nameOf(view().players[1]) }}: <strong>{{ view().scores[1] }}</strong></span>
      </div>

      <div class="mem-grid" [style.grid-template-columns]="'repeat(' + view().cols + ', 1fr)'">
        @for (card of view().cards; track card.index) {
          <button
            type="button"
            class="mem-card-3d"
            [class.flipped]="card.revealed"
            [class.matched]="card.matched"
            [disabled]="!canFlip() || card.revealed"
            (click)="flip(card.index)"
          >
            <div class="card-inner">
              <div class="card-front">✦</div>
              <div class="card-back">{{ card.emoji }}</div>
            </div>
          </button>
        }
      </div>

      <p class="hint" [class.my-turn]="canFlip()">
        {{ canFlip() ? '⚡ Sıra SENDE! 2 kart çevir (çift bulan tekrar oynar).' : '⏳ Sıra: ' + nameOf(view().players[view().turnIdx]) }}
      </p>
    </div>
  `,
  styles: `
    .mem-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.1rem; }
    .mem-scores { display: flex; gap: 1rem; font-weight: 800; }
    .mem-scores span { padding: 0.5rem 1rem; border-radius: 14px; background: #0f172a; color: #cbd5e1; border: 2px solid transparent; transition: all 0.2s; }
    .mem-scores span.active { border-color: #ec4899; color: #fff; box-shadow: 0 0 20px rgba(236, 72, 153, 0.45); transform: scale(1.05); }
    .mem-grid { display: grid; gap: 0.65rem; width: min(440px, 92vw); perspective: 900px; }
    .mem-card-3d { aspect-ratio: 1; background: none; border: none; padding: 0; cursor: pointer; perspective: 700px; }
    .card-inner { position: relative; width: 100%; height: 100%; transform-style: preserve-3d; transition: transform 0.45s cubic-bezier(0.34, 1.56, 0.64, 1); }
    .mem-card-3d.flipped .card-inner { transform: rotateY(180deg); }
    .card-front, .card-back { position: absolute; inset: 0; border-radius: 16px; backface-visibility: hidden; display: grid; place-items: center; }
    .card-front { background: linear-gradient(135deg, #ec4899, #8b5cf6); color: rgba(255,255,255,0.75); font-size: 1.9rem; box-shadow: 0 6px 0 #6d28d9, 0 10px 20px rgba(139, 92, 246, 0.25); border: 2px solid rgba(255,255,255,0.22); }
    .mem-card-3d:hover:not(:disabled) .card-front { filter: brightness(1.1); transform: translateY(-2px); }
    .card-back { transform: rotateY(180deg); background: #fff; border: 2.5px solid #ec4899; font-size: 2.1rem; box-shadow: 0 8px 18px rgba(236, 72, 153, 0.2); }
    .mem-card-3d.matched .card-back { background: linear-gradient(135deg, #dcfce7, #bbf7d0); border-color: #22c55e; box-shadow: 0 0 16px rgba(34, 197, 94, 0.45); }
    .hint { margin: 0; font-weight: 800; color: #334155; padding: 0.45rem 1rem; border-radius: 999px; background: #f1f5f9; }
    .hint.my-turn { background: #fdf2f8; color: #be185d; }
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

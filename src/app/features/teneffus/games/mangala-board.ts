import { Component, computed, input, output } from '@angular/core';
import type { MangalaView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-mangala-board',
  template: `
    <div class="mg-wrap">
      <div class="mg-scores">
        <span [class.active]="view().turnIdx === 0">🪨 {{ nameOf(view().players[0]) }}: <strong>{{ view().pits[6] }}</strong></span>
        <span [class.active]="view().turnIdx === 1">🪨 {{ nameOf(view().players[1]) }}: <strong>{{ view().pits[13] }}</strong></span>
      </div>

      <div class="mg-board">
        <div class="store p1">
          <small>{{ nameOf(view().players[1]) }}</small>
          <strong>{{ view().pits[13] }}</strong>
          <span class="store-lbl">HAZİNE</span>
        </div>

        <div class="pits-col">
          <div class="pit-row">
            @for (pit of topPits; track pit) {
              <button
                type="button"
                class="pit"
                [class.playable]="canSow(pit)"
                [class.last]="view().lastPit === pit"
                [disabled]="!canSow(pit)"
                (click)="sow(pit)"
              >
                <div class="pebbles">
                  @for (dot of dots(view().pits[pit]); track $index) {
                    <span class="pebble"></span>
                  }
                </div>
                <span class="cnt">{{ view().pits[pit] }}</span>
              </button>
            }
          </div>
          <div class="pit-row">
            @for (pit of bottomPits; track pit) {
              <button
                type="button"
                class="pit"
                [class.playable]="canSow(pit)"
                [class.last]="view().lastPit === pit"
                [disabled]="!canSow(pit)"
                (click)="sow(pit)"
              >
                <div class="pebbles">
                  @for (dot of dots(view().pits[pit]); track $index) {
                    <span class="pebble"></span>
                  }
                </div>
                <span class="cnt">{{ view().pits[pit] }}</span>
              </button>
            }
          </div>
        </div>

        <div class="store p0">
          <small>{{ nameOf(view().players[0]) }}</small>
          <strong>{{ view().pits[6] }}</strong>
          <span class="store-lbl">HAZİNE</span>
        </div>
      </div>

      <p class="hint" [class.my-turn]="myTurn()">
        {{ myTurn() ? '⚡ Sıra SENDE! Parlayan kuyularından birini seç.' : '⏳ Sıra: ' + nameOf(view().players[view().turnIdx]) }}
      </p>
    </div>
  `,
  styles: `
    .mg-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.1rem; width: 100%; }
    .mg-scores { display: flex; gap: 1rem; flex-wrap: wrap; justify-content: center; font-weight: 800; }
    .mg-scores span { padding: 0.5rem 1rem; border-radius: 14px; background: #fef3c7; color: #78350f; border: 2px solid transparent; transition: all 0.2s; }
    .mg-scores span.active { border-color: #d97706; box-shadow: 0 0 20px rgba(217, 119, 6, 0.4); transform: scale(1.05); }
    .mg-board { display: grid; grid-template-columns: 86px 1fr 86px; gap: 0.75rem; background: linear-gradient(145deg, #78350f, #451a03); border: 4px solid #b45309; padding: 1.15rem; border-radius: 30px; width: min(670px, 96vw); color: #fef3c7; box-shadow: 0 22px 48px rgba(69, 26, 3, 0.45), inset 0 2px 6px rgba(255,255,255,0.18); }
    .store { background: radial-gradient(circle at 50% 35%, #291002, #1c0a00); border: 2px solid rgba(251, 191, 36, 0.35); border-radius: 22px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.25rem; padding: 0.5rem; text-align: center; box-shadow: inset 0 6px 16px rgba(0,0,0,0.65); }
    .store small { font-size: 0.7rem; color: #fde68a; word-break: break-word; }
    .store strong { font-size: 2.1rem; color: #fbbf24; text-shadow: 0 0 14px rgba(251, 191, 36, 0.6); }
    .store-lbl { font-size: 0.62rem; letter-spacing: 0.1em; opacity: 0.7; }
    .pits-col { display: flex; flex-direction: column; gap: 0.8rem; }
    .pit-row { display: grid; grid-template-columns: repeat(6, 1fr); gap: 0.5rem; }
    .pit { position: relative; aspect-ratio: 1; border-radius: 50%; border: 2.5px solid rgba(251, 191, 36, 0.22); background: radial-gradient(circle at 35% 35%, #451a03, #1c0a00); color: #fff; cursor: default; display: flex; flex-direction: column; align-items: center; justify-content: center; box-shadow: inset 0 6px 14px rgba(0,0,0,0.65); transition: transform 0.16s, border-color 0.2s, box-shadow 0.2s; }
    .pit.playable { cursor: pointer; border-color: #fbbf24; box-shadow: inset 0 6px 14px rgba(0,0,0,0.6), 0 0 14px rgba(251, 191, 36, 0.35); }
    .pit.playable:hover { transform: scale(1.09); border-color: #fef08a; box-shadow: 0 0 22px rgba(251, 191, 36, 0.7); }
    .pit.last { box-shadow: 0 0 0 3px #4ade80, inset 0 6px 14px rgba(0,0,0,0.6); }
    .pebbles { display: flex; flex-wrap: wrap; justify-content: center; gap: 2px; max-width: 72%; }
    .pebble { width: 8px; height: 8px; border-radius: 50%; background: radial-gradient(circle at 30% 30%, #fef9c3, #f59e0b); box-shadow: 0 1px 2px rgba(0,0,0,0.6); }
    .cnt { position: absolute; bottom: -8px; background: #fbbf24; color: #451a03; font-size: 0.78rem; font-weight: 900; padding: 0.05rem 0.45rem; border-radius: 999px; box-shadow: 0 2px 6px rgba(0,0,0,0.4); }
    .hint { margin: 0; font-weight: 800; color: #334155; padding: 0.45rem 1rem; border-radius: 999px; background: #f1f5f9; }
    .hint.my-turn { background: #fef3c7; color: #92400e; }
  `,
})
export class MangalaBoard {
  readonly view = input.required<MangalaView>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly topPits = [12, 11, 10, 9, 8, 7];
  readonly bottomPits = [0, 1, 2, 3, 4, 5];

  readonly myIdx = computed(() => this.view().players.indexOf(this.myUid() ?? ''));
  readonly myTurn = computed(() => this.myIdx() !== -1 && this.myIdx() === this.view().turnIdx);

  dots(count: number): number[] {
    return Array.from({ length: Math.min(12, count) }, (_, i) => i);
  }

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  canSow(pit: number): boolean {
    if (!this.myTurn()) return false;
    const idx = this.myIdx();
    const okRange = idx === 0 ? pit >= 0 && pit <= 5 : pit >= 7 && pit <= 12;
    return okRange && this.view().pits[pit] > 0;
  }

  sow(pit: number): void {
    if (!this.canSow(pit)) return;
    this.act.emit({ kind: 'sow', pit });
  }
}

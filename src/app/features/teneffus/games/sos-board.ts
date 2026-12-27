import { Component, computed, input, output, signal } from '@angular/core';
import type { SosView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-sos-board',
  template: `
    <div class="board-wrap">
      <div class="score-strip">
        <div class="p-pill p0" [class.active]="view().turnIdx === 0">
          <span>{{ nameOf(view().players[0]) }}</span>
          <strong>{{ view().scores[0] }}</strong>
        </div>
        <div class="letter-picker">
          <button type="button" [class.sel]="letter() === 'S'" (click)="letter.set('S')">S</button>
          <button type="button" [class.sel]="letter() === 'O'" (click)="letter.set('O')">O</button>
        </div>
        <div class="p-pill p1" [class.active]="view().turnIdx === 1">
          <span>{{ nameOf(view().players[1]) }}</span>
          <strong>{{ view().scores[1] }}</strong>
        </div>
      </div>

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
            {{ cell ?? '' }}
          </button>
        }
      </div>

      <p class="hint">
        @if (canPlay()) {
          Sıra sende! Seçili harf: <strong>{{ letter() }}</strong> (SOS yapınca tekrar oynarsın)
        } @else {
          Sıra: {{ nameOf(view().players[view().turnIdx]) }}
        }
      </p>
    </div>
  `,
  styles: `
    .board-wrap { display: flex; flex-direction: column; align-items: center; gap: 1rem; }
    .score-strip { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; justify-content: center; }
    .p-pill { display: flex; align-items: center; gap: 0.5rem; padding: 0.5rem 0.9rem; border-radius: 12px; background: #f1f5f9; border: 2px solid transparent; font-weight: 700; }
    .p-pill.p0.active { border-color: #f59e0b; background: #fffbeb; }
    .p-pill.p1.active { border-color: #2563eb; background: #eff6ff; }
    .letter-picker { display: flex; gap: 0.35rem; background: #e2e8f0; padding: 0.25rem; border-radius: 12px; }
    .letter-picker button { width: 44px; height: 38px; border: none; border-radius: 9px; font-weight: 900; font-size: 1.15rem; cursor: pointer; background: transparent; color: #334155; }
    .letter-picker button.sel { background: #0f172a; color: #fff; }
    .sos-grid { display: grid; gap: 0.4rem; width: min(400px, 92vw); }
    .sos-cell { aspect-ratio: 1; border-radius: 10px; border: 2px solid #cbd5e1; background: #fff; font-size: 1.45rem; font-weight: 900; cursor: pointer; color: #0f172a; }
    .sos-cell.hit0 { background: #fef3c7; border-color: #f59e0b; color: #b45309; }
    .sos-cell.hit1 { background: #dbeafe; border-color: #2563eb; color: #1d4ed8; }
    .hint { font-weight: 600; color: #334155; margin: 0; }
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

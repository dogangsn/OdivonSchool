import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { MastermindView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-mastermind-board',
  imports: [FormsModule],
  template: `
    <div class="mm-wrap">
      @if (view().mySecret) {
        <div class="secret-pill">🔒 Senin gizli sayın: <strong>{{ view().mySecret }}</strong></div>
      }

      @if (myTurn()) {
        <div class="mm-input">
          <input
            type="text"
            maxlength="4"
            inputmode="numeric"
            placeholder="4 farklı rakam (ör: 4829)"
            [ngModel]="code()"
            (ngModelChange)="code.set($event)"
            (keyup.enter)="submit()"
          />
          <button type="button" (click)="submit()">Tahmin Et</button>
        </div>
      } @else {
        <p class="hint">Sıra: <strong>{{ nameOf(view().players[view().turnIdx]) }}</strong></p>
      }

      <div class="mm-cols">
        @for (idx of [0, 1]; track idx) {
          <div class="mm-col" [class.active]="view().turnIdx === idx">
            <h4>{{ nameOf(view().players[idx]) }} ({{ view().guesses[idx].length }}/{{ view().maxTries }})</h4>
            <ul>
              @for (g of view().guesses[idx]; track $index) {
                <li>
                  <span class="g-code">{{ g.guess }}</span>
                  <span class="g-plus">+{{ g.plus }}</span>
                  <span class="g-minus">-{{ g.minus }}</span>
                </li>
              } @empty {
                <li class="empty">Henüz tahmin yok</li>
              }
            </ul>
          </div>
        }
      </div>
      <small class="legend"><strong>+</strong>: rakam ve yeri doğru · <strong>-</strong>: rakam var ama yeri yanlış</small>
    </div>
  `,
  styles: `
    .mm-wrap { display: flex; flex-direction: column; align-items: center; gap: 1rem; width: 100%; }
    .secret-pill { background: linear-gradient(135deg, #4c1d95, #7c3aed); color: #fff; padding: 0.5rem 1.2rem; border-radius: 999px; font-weight: 800; box-shadow: 0 8px 20px rgba(124, 58, 237, 0.3); }
    .mm-input { display: flex; gap: 0.55rem; }
    .mm-input input { padding: 0.65rem 0.95rem; border-radius: 12px; border: 2.5px solid #7c3aed; font-size: 1.25rem; font-weight: 900; letter-spacing: 0.16em; width: 190px; text-align: center; }
    .mm-input button { padding: 0.65rem 1.25rem; border-radius: 12px; border: none; background: #7c3aed; color: #fff; font-weight: 900; cursor: pointer; box-shadow: 0 4px 0 #5b21b6; }
    .mm-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 1.1rem; width: min(640px, 100%); }
    .mm-col { background: #0f172a; color: #e2e8f0; border: 2px solid #1e293b; border-radius: 18px; padding: 1rem; }
    .mm-col.active { border-color: #a78bfa; box-shadow: 0 0 24px rgba(167, 139, 250, 0.35); }
    .mm-col h4 { margin: 0 0 0.7rem; color: #fff; }
    .mm-col ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.4rem; }
    .mm-col li { display: flex; align-items: center; gap: 0.5rem; background: #1e293b; padding: 0.45rem 0.75rem; border-radius: 10px; font-weight: 800; }
    .mm-col li.empty { color: #64748b; font-weight: 600; justify-content: center; }
    .g-code { font-family: monospace; font-size: 1.15rem; flex: 1; letter-spacing: 0.14em; color: #fff; }
    .g-plus { background: #22c55e; color: #052e16; padding: 0.15rem 0.5rem; border-radius: 7px; }
    .g-minus { background: #facc15; color: #451a03; padding: 0.15rem 0.5rem; border-radius: 7px; }
    .hint { margin: 0; font-weight: 800; }
    .legend { color: #64748b; font-weight: 600; }
  `,
})
export class MastermindBoard {
  readonly view = input.required<MastermindView>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly code = signal('');
  readonly myTurn = computed(() => this.view().players[this.view().turnIdx] === this.myUid());

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  submit(): void {
    const c = this.code().trim();
    if (!c) return;
    this.act.emit({ kind: 'guess', code: c });
    this.code.set('');
  }
}

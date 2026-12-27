import { Component, input, output } from '@angular/core';
import type { TriviaTfView } from '../../../models/teneffus/games';

@Component({
  selector: 'app-trivia-tf-board',
  template: `
    <div class="tf-wrap">
      <span class="round">💡 Soru {{ view().round }} / {{ view().maxRounds }}</span>
      <div class="q-card">{{ view().statement }}</div>

      @if (view().phase === 'question' && !isBoard()) {
        <div class="ans-btns">
          <button type="button" class="btn-t" [class.sel]="view().myChoice === true" [disabled]="view().myChoice !== null" (click)="pick(true)">
            ✅ DOĞRU
          </button>
          <button type="button" class="btn-f" [class.sel]="view().myChoice === false" [disabled]="view().myChoice !== null" (click)="pick(false)">
            ❌ UYDURMA
          </button>
        </div>
        <p class="hint">{{ view().myChoice !== null ? 'Seçimin alındı, diğerleri bekleniyor...' : 'Hızlı doğru bilen ekstra puan alır!' }}</p>
      } @else if (view().phase === 'reveal') {
        <div class="fact-box" [class.ok]="view().correct === true">
          <strong>Cevap: {{ view().correct ? '✅ DOĞRU!' : '❌ UYDURMA!' }}</strong>
          <p>{{ view().fact }}</p>
        </div>
      }
    </div>
  `,
  styles: `
    .tf-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.2rem; width: 100%; text-align: center; }
    .round { background: linear-gradient(135deg, #0284c7, #2563eb); color: #fff; padding: 0.35rem 0.95rem; border-radius: 999px; font-weight: 900; }
    .q-card { background: linear-gradient(145deg, #0f172a, #1e293b); color: #fff; border-radius: 24px; padding: 1.8rem 2rem; font-size: 1.32rem; font-weight: 800; line-height: 1.5; max-width: 640px; width: 100%; box-shadow: 0 20px 44px rgba(15, 23, 42, 0.3); }
    .ans-btns { display: flex; gap: 1.1rem; flex-wrap: wrap; justify-content: center; }
    .ans-btns button { min-width: 175px; padding: 1.05rem 1.6rem; border-radius: 18px; border: 3px solid transparent; font-size: 1.18rem; font-weight: 900; color: #fff; cursor: pointer; transition: transform 0.15s; }
    .ans-btns button:hover:not(:disabled) { transform: translateY(-4px); }
    .btn-t { background: linear-gradient(135deg, #22c55e, #16a34a); box-shadow: 0 6px 0 #15803d; }
    .btn-f { background: linear-gradient(135deg, #ef4444, #dc2626); box-shadow: 0 6px 0 #991b1b; }
    .ans-btns button.sel { border-color: #facc15; transform: scale(1.06); }
    .fact-box { background: linear-gradient(135deg, #eef2ff, #e0e7ff); border: 2px solid #818cf8; border-radius: 18px; padding: 1.2rem 1.6rem; max-width: 600px; }
    .fact-box p { margin: 0.45rem 0 0; font-weight: 700; color: #1e293b; }
    .hint { margin: 0; font-weight: 800; color: #475569; }
  `,
})
export class TriviaTfBoard {
  readonly view = input.required<TriviaTfView>();
  readonly isBoard = input(false);
  readonly act = output<unknown>();

  pick(value: boolean): void {
    this.act.emit({ kind: 'answer', value });
  }
}

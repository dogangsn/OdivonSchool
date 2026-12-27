import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { TargetNumView } from '../../../models/teneffus/games';

@Component({
  selector: 'app-target-num-board',
  imports: [FormsModule],
  template: `
    <div class="tn-wrap">
      <div class="tn-head">
        <span>🧮 Tur {{ view().round }} / {{ view().maxRounds }}</span>
        <div class="target-box">HEDEF: <strong>{{ view().target }}</strong></div>
      </div>

      <div class="num-chips">
        @for (n of view().numbers; track $index) {
          <button type="button" class="n-chip" (click)="append(n + '')">{{ n }}</button>
        }
      </div>

      @if (view().phase === 'solving' && !isBoard()) {
        <div class="ops-row">
          @for (op of ['+', '-', '*', '/', '(', ')']; track op) {
            <button type="button" (click)="append(op)">{{ op }}</button>
          }
          <button type="button" class="clr" (click)="expr.set('')">Temizle</button>
        </div>

        <div class="tn-input">
          <input
            type="text"
            maxlength="60"
            placeholder="Ör: (50 + 4) * 6 - 3"
            [ngModel]="expr()"
            (ngModelChange)="expr.set($event)"
            (keyup.enter)="submit()"
          />
          <button type="button" (click)="submit()">Gönder</button>
        </div>

        @if (view().myBest; as mb) {
          <p class="mine">✅ Son gönderimin: <strong>{{ mb.expr }} = {{ mb.value }}</strong> (Fark: {{ mb.diff }})</p>
        }
      }

      @if (view().phase === 'reveal') {
        <div class="rev-list">
          @for (s of view().submissions; track s.uid) {
            <div class="rev-row">
              <strong>{{ s.name }}</strong>
              <code>{{ s.expr }} = {{ s.value }}</code>
              <span>Fark: {{ s.diff }} · <strong>+{{ s.points }}p</strong></span>
            </div>
          } @empty {
            <p>Bu turda geçerli işlem gönderilmedi.</p>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .tn-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.1rem; width: 100%; }
    .tn-head { display: flex; flex-direction: column; align-items: center; gap: 0.45rem; font-weight: 800; }
    .target-box { background: linear-gradient(135deg, #0f172a, #0f766e); color: #fff; padding: 0.75rem 2rem; border-radius: 20px; font-size: 1.35rem; box-shadow: 0 14px 32px rgba(15, 118, 110, 0.32); }
    .target-box strong { font-size: 2.2rem; margin-left: 0.45rem; color: #5eead4; }
    .num-chips { display: flex; gap: 0.6rem; flex-wrap: wrap; justify-content: center; }
    .n-chip { min-width: 64px; height: 58px; border-radius: 16px; border: 2px solid #14b8a6; background: linear-gradient(180deg, #f0fdfa, #ccfbf1); color: #115e59; font-size: 1.45rem; font-weight: 900; cursor: pointer; box-shadow: 0 5px 0 #5eead4; transition: transform 0.12s; }
    .n-chip:hover { transform: translateY(-3px); }
    .n-chip:active { transform: translateY(2px); }
    .ops-row { display: flex; gap: 0.45rem; flex-wrap: wrap; justify-content: center; }
    .ops-row button { padding: 0.48rem 0.9rem; border-radius: 11px; border: 1.5px solid #cbd5e1; background: #fff; font-weight: 900; font-size: 1.05rem; cursor: pointer; box-shadow: 0 3px 0 #e2e8f0; }
    .ops-row button.clr { background: #fee2e2; color: #991b1b; border-color: #fecaca; }
    .tn-input { display: flex; gap: 0.55rem; width: min(480px, 100%); }
    .tn-input input { flex: 1; padding: 0.7rem 0.95rem; border-radius: 12px; border: 2.5px solid #0f766e; font-family: monospace; font-size: 1.1rem; font-weight: 800; }
    .tn-input button { padding: 0.7rem 1.25rem; border-radius: 12px; border: none; background: #0f766e; color: #fff; font-weight: 900; cursor: pointer; box-shadow: 0 4px 0 #115e59; }
    .mine { margin: 0; color: #115e59; font-weight: 800; }
    .rev-list { display: flex; flex-direction: column; gap: 0.5rem; width: min(580px, 100%); }
    .rev-row { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; background: #f8fafc; border: 1.5px solid #e2e8f0; padding: 0.65rem 1rem; border-radius: 12px; flex-wrap: wrap; }
  `,
})
export class TargetNumBoard {
  readonly view = input.required<TargetNumView>();
  readonly isBoard = input(false);
  readonly act = output<unknown>();

  readonly expr = signal('');

  append(s: string): void {
    this.expr.update((cur) => (cur + s).slice(0, 60));
  }

  submit(): void {
    const e = this.expr().trim();
    if (!e) return;
    this.act.emit({ kind: 'submit', expr: e });
  }
}

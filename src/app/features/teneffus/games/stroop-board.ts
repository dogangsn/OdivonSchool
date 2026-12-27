import { Component, input, output } from '@angular/core';
import type { StroopView } from '../../../models/teneffus/games';

@Component({
  selector: 'app-stroop-board',
  template: `
    <div class="st-wrap">
      <span class="round">🌈 Tur {{ view().round }} / {{ view().maxRounds }} · Kelimeye kanma, YAZININ RENGİNİ seç!</span>
      <div class="word-stage">
        <span class="big-word" [style.color]="view().inkHex">{{ view().wordText }}</span>
      </div>

      @if (!isBoard()) {
        <div class="opts">
          @for (o of view().options; track o.id) {
            <button
              type="button"
              [class.sel]="view().myAnswer === o.id"
              [class.ok]="view().correctId === o.id"
              [disabled]="view().phase !== 'question' || view().myAnswer !== null"
              (click)="pick(o.id)"
            >
              <span class="swatch" [style.background]="o.hex"></span>
              {{ o.label }}
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .st-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.35rem; width: 100%; text-align: center; }
    .round { background: linear-gradient(135deg, #fdf4ff, #f5d0fe); color: #86198f; padding: 0.45rem 1.05rem; border-radius: 999px; font-weight: 900; }
    .word-stage { background: #0f172a; border: 3px solid #334155; border-radius: 26px; padding: 1.8rem 3rem; box-shadow: 0 20px 44px rgba(15, 23, 42, 0.32); }
    .big-word { display: inline-block; font-size: clamp(2.8rem, 8vw, 4.6rem); font-weight: 900; letter-spacing: 0.08em; animation: st-pop 0.28s cubic-bezier(0.34, 1.56, 0.64, 1); }
    @keyframes st-pop { from { transform: scale(0.6); opacity: 0; } to { transform: scale(1); opacity: 1; } }
    .opts { display: flex; flex-wrap: wrap; gap: 0.7rem; justify-content: center; }
    .opts button { display: flex; align-items: center; gap: 0.5rem; padding: 0.85rem 1.3rem; border-radius: 15px; border: 2px solid #cbd5e1; background: #fff; font-weight: 900; font-size: 1.02rem; cursor: pointer; box-shadow: 0 4px 0 #cbd5e1; transition: transform 0.14s; }
    .opts button:hover:not(:disabled) { transform: translateY(-3px); }
    .opts button.sel { border-color: #0f172a; background: #e2e8f0; }
    .opts button.ok { border-color: #16a34a; background: #dcfce7; box-shadow: 0 0 18px rgba(34, 197, 94, 0.5); }
    .swatch { width: 20px; height: 20px; border-radius: 50%; display: inline-block; box-shadow: inset 0 -2px 0 rgba(0,0,0,0.2); }
  `,
})
export class StroopBoard {
  readonly view = input.required<StroopView>();
  readonly isBoard = input(false);
  readonly act = output<unknown>();

  pick(colorId: string): void {
    this.act.emit({ kind: 'pick', colorId });
  }
}

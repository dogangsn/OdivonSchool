import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { HangmanView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

const TR_KEYS = 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ'.split('');

@Component({
  selector: 'app-hangman-board',
  imports: [FormsModule],
  template: `
    <div class="hm-wrap">
      <div class="hm-top">
        <span class="cat">📂 Kategori: {{ view().category }}</span>
        <span>Tur {{ view().round }} / {{ view().maxRounds }}</span>
        <span class="err">❌ Hata: {{ view().wrongLetters.length }} / {{ view().maxWrong }}</span>
      </div>

      <div class="hm-stage">
        <svg viewBox="0 0 140 150" class="gallows">
          <line x1="15" y1="140" x2="95" y2="140" stroke="#334155" stroke-width="4" />
          <line x1="35" y1="140" x2="35" y2="15" stroke="#334155" stroke-width="4" />
          <line x1="35" y1="15" x2="95" y2="15" stroke="#334155" stroke-width="4" />
          <line x1="95" y1="15" x2="95" y2="34" stroke="#334155" stroke-width="3" />
          @if (view().wrongLetters.length >= 1) { <circle cx="95" cy="46" r="12" fill="none" stroke="#ea580c" stroke-width="3" /> }
          @if (view().wrongLetters.length >= 2) { <line x1="95" y1="58" x2="95" y2="96" stroke="#ea580c" stroke-width="3" /> }
          @if (view().wrongLetters.length >= 3) { <line x1="95" y1="68" x2="77" y2="84" stroke="#ea580c" stroke-width="3" /> }
          @if (view().wrongLetters.length >= 4) { <line x1="95" y1="68" x2="113" y2="84" stroke="#ea580c" stroke-width="3" /> }
          @if (view().wrongLetters.length >= 5) { <line x1="95" y1="96" x2="80" y2="122" stroke="#ea580c" stroke-width="3" /> }
          @if (view().wrongLetters.length >= 6) { <line x1="95" y1="96" x2="110" y2="122" stroke="#ea580c" stroke-width="3" /> }
        </svg>

        <div class="word-slots">
          @for (ch of view().masked; track $index) {
            <span class="slot">{{ ch === '_' ? '' : ch }}</span>
          }
        </div>
      </div>

      @if (view().lastResult; as lr) {
        <div class="res-banner">
          Kelime: <strong>{{ lr.word }}</strong>
          {{ lr.solvedBy ? '— ' + lr.solvedBy + ' bildi! 🎉' : '— Kimse bilemedi!' }}
        </div>
      } @else {
        <p class="turn">{{ myTurn() ? 'Sıra sende! Harf seç veya kelimeyi tahmin et.' : 'Sıra: ' + nameOf(view().turnUid) }}</p>
      }

      <div class="kbd">
        @for (k of keys; track k) {
          <button
            type="button"
            [class.ok]="view().guessed.includes(k)"
            [class.bad]="view().wrongLetters.includes(k)"
            [disabled]="!myTurn() || view().guessed.includes(k) || view().wrongLetters.includes(k)"
            (click)="pick(k)"
          >
            {{ k }}
          </button>
        }
      </div>

      @if (myTurn()) {
        <div class="solve-row">
          <input
            type="text"
            maxlength="24"
            placeholder="Tüm kelimeyi biliyorsan yaz (+25 puan)..."
            [ngModel]="solveText()"
            (ngModelChange)="solveText.set($event)"
            (keyup.enter)="solve()"
          />
          <button type="button" (click)="solve()">Kelimeyi Çöz</button>
        </div>
      }
    </div>
  `,
  styles: `
    .hm-wrap { display: flex; flex-direction: column; align-items: center; gap: 1rem; width: 100%; }
    .hm-top { display: flex; gap: 1rem; flex-wrap: wrap; justify-content: center; font-weight: 700; }
    .cat { background: #fff7ed; color: #c2410c; padding: 0.3rem 0.75rem; border-radius: 999px; }
    .err { color: #dc2626; }
    .hm-stage { display: flex; flex-direction: column; align-items: center; gap: 0.75rem; }
    .gallows { width: 140px; height: 150px; }
    .word-slots { display: flex; flex-wrap: wrap; gap: 0.45rem; justify-content: center; }
    .slot { width: 38px; height: 46px; border-bottom: 4px solid #0f172a; display: grid; place-items: center; font-size: 1.65rem; font-weight: 900; color: #0f172a; }
    .res-banner { background: #dcfce7; color: #166534; padding: 0.65rem 1.2rem; border-radius: 12px; font-weight: 700; }
    .turn { margin: 0; font-weight: 700; color: #334155; }
    .kbd { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.35rem; max-width: 560px; }
    .kbd button { width: 40px; height: 40px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; font-weight: 800; cursor: pointer; }
    .kbd button.ok { background: #dcfce7; border-color: #16a34a; color: #166534; }
    .kbd button.bad { background: #fee2e2; border-color: #ef4444; color: #991b1b; }
    .solve-row { display: flex; gap: 0.5rem; width: min(420px, 100%); }
    .solve-row input { flex: 1; padding: 0.6rem 0.8rem; border-radius: 10px; border: 2px solid #cbd5e1; }
    .solve-row button { padding: 0.6rem 1rem; border-radius: 10px; border: none; background: #ea580c; color: #fff; font-weight: 700; cursor: pointer; }
  `,
})
export class HangmanBoard {
  readonly view = input.required<HangmanView>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly keys = TR_KEYS;
  readonly solveText = signal('');
  readonly myTurn = computed(() => this.view().turnUid === this.myUid());

  nameOf(uid: string | null): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  pick(ch: string): void {
    this.act.emit({ kind: 'letter', ch });
  }

  solve(): void {
    const w = this.solveText().trim();
    if (!w) return;
    this.act.emit({ kind: 'solve', word: w });
    this.solveText.set('');
  }
}

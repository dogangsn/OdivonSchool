import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { WordChainView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-word-chain-board',
  imports: [FormsModule],
  template: `
    <div class="wc-wrap">
      <div class="wc-hero">
        <div class="req-letter">{{ view().requiredLetter }}</div>
        <div>
          <h3>"{{ view().requiredLetter }}" harfiyle başlayan kelime!</h3>
          <p>{{ myTurn() ? '⚡ Sıra SENDE! Hemen yaz!' : 'Sıra: ' + nameOf(view().turnUid) }}</p>
        </div>
      </div>

      <div class="chain-list">
        @for (item of view().history; track $index) {
          <span class="chain-chip">
            <small>{{ item.name }}</small>
            <strong>{{ item.word }}</strong>
          </span>
        }
      </div>

      @if (myTurn()) {
        <div class="wc-input">
          <input
            type="text"
            maxlength="24"
            [placeholder]="view().requiredLetter + ' ile başlayan Türkçe kelime...'"
            [ngModel]="word()"
            (ngModelChange)="word.set($event)"
            (keyup.enter)="submit()"
          />
          <button type="button" (click)="submit()">Gönder 🔗</button>
        </div>
      }

      <div class="wc-players">
        @for (uid of view().activeOrder; track uid) {
          <span class="p-tag" [class.turn]="uid === view().turnUid">
            {{ nameOf(uid) }} ({{ view().scores[uid] || 0 }})
          </span>
        }
        @for (uid of view().eliminated; track uid) {
          <span class="p-tag out">❌ {{ nameOf(uid) }}</span>
        }
      </div>
    </div>
  `,
  styles: `
    .wc-wrap { display: flex; flex-direction: column; align-items: center; gap: 1rem; width: 100%; }
    .wc-hero { display: flex; align-items: center; gap: 1rem; background: #f0fdfa; border: 2px solid #5eead4; border-radius: 16px; padding: 1rem 1.3rem; width: min(560px, 100%); }
    .req-letter { width: 64px; height: 64px; border-radius: 16px; background: #0d9488; color: #fff; font-size: 2.2rem; font-weight: 900; display: grid; place-items: center; flex-shrink: 0; }
    .wc-hero h3 { margin: 0 0 0.2rem; }
    .wc-hero p { margin: 0; color: #115e59; font-weight: 700; }
    .chain-list { display: flex; flex-wrap: wrap; gap: 0.45rem; justify-content: center; max-width: 680px; }
    .chain-chip { background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 0.35rem 0.7rem; display: flex; flex-direction: column; align-items: center; }
    .chain-chip small { font-size: 0.68rem; color: #64748b; }
    .chain-chip strong { font-size: 0.98rem; color: #0f172a; }
    .wc-input { display: flex; gap: 0.5rem; width: min(440px, 100%); }
    .wc-input input { flex: 1; padding: 0.7rem 0.9rem; border-radius: 12px; border: 2px solid #0d9488; font-size: 1.05rem; font-weight: 700; }
    .wc-input button { padding: 0.7rem 1.1rem; border-radius: 12px; border: none; background: #0d9488; color: #fff; font-weight: 800; cursor: pointer; }
    .wc-players { display: flex; flex-wrap: wrap; gap: 0.45rem; justify-content: center; }
    .p-tag { padding: 0.35rem 0.75rem; border-radius: 999px; background: #f1f5f9; font-weight: 700; font-size: 0.84rem; }
    .p-tag.turn { background: #ccfbf1; border: 2px solid #0d9488; }
    .p-tag.out { background: #fee2e2; color: #991b1b; text-decoration: line-through; }
  `,
})
export class WordChainBoard {
  readonly view = input.required<WordChainView>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly word = signal('');
  readonly myTurn = computed(() => this.view().turnUid === this.myUid());

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  submit(): void {
    const t = this.word().trim();
    if (!t) return;
    this.act.emit({ kind: 'word', text: t });
    this.word.set('');
  }
}

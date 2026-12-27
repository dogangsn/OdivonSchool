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
    .wc-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.1rem; width: 100%; }
    .wc-hero { display: flex; align-items: center; gap: 1.1rem; background: linear-gradient(135deg, #042f2e, #115e59); color: #fff; border-radius: 20px; padding: 1.1rem 1.45rem; width: min(580px, 100%); box-shadow: 0 16px 36px rgba(17, 94, 89, 0.3); }
    .req-letter { width: 68px; height: 68px; border-radius: 18px; background: linear-gradient(135deg, #2dd4bf, #0d9488); color: #042f2e; font-size: 2.4rem; font-weight: 900; display: grid; place-items: center; flex-shrink: 0; box-shadow: 0 0 24px rgba(45, 212, 191, 0.55); animation: wc-pop 0.32s cubic-bezier(0.34, 1.56, 0.64, 1); }
    @keyframes wc-pop { from { transform: scale(0.5); } to { transform: scale(1); } }
    .wc-hero h3 { margin: 0 0 0.2rem; }
    .wc-hero p { margin: 0; color: #99f6e4; font-weight: 700; }
    .chain-list { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: center; max-width: 700px; }
    .chain-chip { background: #fff; border: 2px solid #99f6e4; border-radius: 14px; padding: 0.4rem 0.85rem; display: flex; flex-direction: column; align-items: center; box-shadow: 0 4px 10px rgba(13, 148, 136, 0.1); animation: wc-pop 0.25s ease; }
    .chain-chip small { font-size: 0.68rem; color: #64748b; font-weight: 700; }
    .chain-chip strong { font-size: 1.02rem; color: #0f172a; }
    .wc-input { display: flex; gap: 0.55rem; width: min(460px, 100%); }
    .wc-input input { flex: 1; padding: 0.75rem 1rem; border-radius: 13px; border: 2.5px solid #0d9488; font-size: 1.08rem; font-weight: 800; }
    .wc-input button { padding: 0.75rem 1.25rem; border-radius: 13px; border: none; background: #0d9488; color: #fff; font-weight: 900; cursor: pointer; box-shadow: 0 4px 0 #115e59; }
    .wc-players { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: center; }
    .p-tag { padding: 0.4rem 0.85rem; border-radius: 999px; background: #f1f5f9; font-weight: 800; font-size: 0.86rem; }
    .p-tag.turn { background: #ccfbf1; border: 2px solid #0d9488; color: #115e59; transform: scale(1.06); }
    .p-tag.out { background: #fee2e2; color: #991b1b; text-decoration: line-through; opacity: 0.75; }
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

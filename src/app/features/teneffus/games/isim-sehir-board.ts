import { Component, effect, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { IsimSehirView } from '../../../models/teneffus/games';

@Component({
  selector: 'app-isim-sehir-board',
  imports: [FormsModule],
  template: `
    <div class="is-wrap">
      <div class="is-banner">
        <div class="letter-circle">{{ view().letter }}</div>
        <div>
          <h3>Tur {{ view().round }} / {{ view().maxRounds }}</h3>
          <p>
            @if (view().phase === 'writing') {
              "{{ view().letter }}" harfi ile tüm kutuları doldur! ({{ view().submittedUids.length }} kişi bitirdi)
            } @else {
              Cevaplar açıldı! Tartışmalı kelimelere itiraz edebilirsin.
            }
          </p>
        </div>
      </div>

      @if (view().phase === 'writing' && !isBoard()) {
        <div class="is-form">
          @for (cat of view().categories; track cat) {
            <div class="field">
              <label>{{ cat }}</label>
              <input
                type="text"
                maxlength="28"
                [placeholder]="view().letter + ' ile başlayan ' + cat.toLowerCase() + '...'"
                [ngModel]="draft[cat] || ''"
                (ngModelChange)="onEdit(cat, $event)"
                [disabled]="isSubmitted()"
              />
            </div>
          }
          <button type="button" class="btn-finish" [disabled]="isSubmitted()" (click)="finish()">
            {{ isSubmitted() ? '✅ Gönderildi, diğerleri bekleniyor...' : '⚡ BİTTİ! (Süreyi 10 sn\'ye indir)' }}
          </button>
        </div>
      } @else if (view().phase === 'writing' && isBoard()) {
        <div class="board-wait">
          <p>🏫 Öğrenciler "{{ view().letter }}" harfi için cevaplarını yazıyor...</p>
          <strong>{{ view().submittedUids.length }} öğrenci bitirdi</strong>
        </div>
      }

      @if (view().phase !== 'writing') {
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Oyuncu</th>
                @for (cat of view().categories; track cat) {
                  <th>{{ cat }}</th>
                }
                <th>Tur</th>
                <th>Toplam</th>
              </tr>
            </thead>
            <tbody>
              @for (row of view().rows; track row.uid) {
                <tr>
                  <td class="pname">{{ row.name }}</td>
                  @for (cat of view().categories; track cat) {
                    <td [class.rej]="row.rejected[cat]">
                      <div class="cell-word">{{ row.answers[cat] || '—' }}</div>
                      <div class="cell-meta">
                        <span class="pts">+{{ row.points[cat] || 0 }}</span>
                        @if (isHost() && row.answers[cat]) {
                          <button type="button" class="mini-btn" (click)="judge(row.uid, cat, row.rejected[cat])">
                            {{ row.rejected[cat] ? 'Onayla' : 'Reddet' }}
                          </button>
                        } @else if (!isBoard() && row.uid !== myUid() && row.answers[cat]) {
                          <button type="button" class="mini-btn" (click)="voteReject(row.uid, cat)">İtiraz</button>
                        }
                      </div>
                    </td>
                  }
                  <td><strong>{{ row.roundTotal }}</strong></td>
                  <td><strong>{{ view().totals[row.uid] || 0 }}</strong></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>
  `,
  styles: `
    .is-wrap { display: flex; flex-direction: column; gap: 1.1rem; width: 100%; }
    .is-banner { display: flex; align-items: center; gap: 1.1rem; background: linear-gradient(135deg, #052e16, #14532d); color: #fff; border-radius: 20px; padding: 1.15rem 1.35rem; box-shadow: 0 14px 32px rgba(20, 83, 45, 0.28); }
    .letter-circle { width: 68px; height: 68px; border-radius: 20px; background: linear-gradient(135deg, #22c55e, #16a34a); color: #fff; font-size: 2.4rem; font-weight: 900; display: grid; place-items: center; flex-shrink: 0; box-shadow: 0 0 24px rgba(34, 197, 94, 0.55); animation: is-pop 0.38s cubic-bezier(0.34, 1.56, 0.64, 1); }
    @keyframes is-pop { from { transform: scale(0.4) rotate(-15deg); } to { transform: scale(1) rotate(0); } }
    .is-banner h3 { margin: 0 0 0.2rem; }
    .is-banner p { margin: 0; color: #bbf7d0; font-weight: 600; }
    .is-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 0.85rem; }
    .field { display: flex; flex-direction: column; gap: 0.35rem; }
    .field label { font-weight: 800; font-size: 0.88rem; color: #1e293b; }
    .field input { padding: 0.7rem 0.9rem; border-radius: 12px; border: 2px solid #cbd5e1; font-size: 1.02rem; font-weight: 700; transition: border-color 0.15s, box-shadow 0.15s; }
    .field input:focus { outline: none; border-color: #16a34a; box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.18); }
    .btn-finish { grid-column: 1 / -1; padding: 0.9rem 1.3rem; border-radius: 14px; border: none; background: linear-gradient(135deg, #22c55e, #16a34a); color: #fff; font-weight: 900; font-size: 1.05rem; cursor: pointer; box-shadow: 0 5px 0 #15803d; }
    .btn-finish:active:not(:disabled) { transform: translateY(2px); }
    .btn-finish:disabled { opacity: 0.6; cursor: not-allowed; }
    .board-wait { text-align: center; padding: 2.2rem; background: #f8fafc; border-radius: 18px; font-size: 1.15rem; font-weight: 700; }
    .table-wrap { overflow-x: auto; border-radius: 16px; box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08); }
    table { width: 100%; border-collapse: collapse; background: #fff; }
    th, td { border: 1px solid #e2e8f0; padding: 0.65rem 0.75rem; text-align: left; }
    th { background: #0f172a; color: #fff; font-size: 0.86rem; }
    td.rej { background: #fef2f2; color: #991b1b; }
    .pname { font-weight: 800; white-space: nowrap; }
    .cell-word { font-weight: 700; }
    .cell-meta { display: flex; align-items: center; gap: 0.4rem; margin-top: 0.25rem; }
    .pts { font-size: 0.76rem; font-weight: 900; color: #15803d; }
    .mini-btn { font-size: 0.72rem; padding: 0.18rem 0.48rem; border-radius: 7px; border: 1px solid #cbd5e1; background: #fff; font-weight: 700; cursor: pointer; }
  `,
})
export class IsimSehirBoard {
  readonly view = input.required<IsimSehirView>();
  readonly myUid = input<string | null>(null);
  readonly isHost = input(false);
  readonly isBoard = input(false);
  readonly act = output<unknown>();

  draft: Record<string, string> = {};
  private lastRound = 0;

  constructor() {
    effect(() => {
      const v = this.view();
      if (v.round !== this.lastRound) {
        this.lastRound = v.round;
        this.draft = { ...v.myAnswers };
      }
    });
  }

  isSubmitted(): boolean {
    return this.view().submittedUids.includes(this.myUid() ?? '');
  }

  onEdit(cat: string, val: string): void {
    this.draft[cat] = val;
    this.act.emit({ kind: 'update', answers: { ...this.draft } });
  }

  finish(): void {
    this.act.emit({ kind: 'finish', answers: { ...this.draft } });
  }

  voteReject(targetUid: string, category: string): void {
    this.act.emit({ kind: 'vote_reject', targetUid, category });
  }

  judge(targetUid: string, category: string, valid: boolean): void {
    this.act.emit({ kind: 'host_judge', targetUid, category, valid });
  }
}

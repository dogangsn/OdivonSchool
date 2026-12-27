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
    .is-wrap { display: flex; flex-direction: column; gap: 1rem; width: 100%; }
    .is-banner { display: flex; align-items: center; gap: 1rem; background: #f0fdf4; border: 2px solid #86efac; border-radius: 16px; padding: 1rem; }
    .letter-circle { width: 64px; height: 64px; border-radius: 18px; background: #16a34a; color: #fff; font-size: 2.2rem; font-weight: 900; display: grid; place-items: center; flex-shrink: 0; }
    .is-banner h3 { margin: 0 0 0.2rem; }
    .is-banner p { margin: 0; color: #166534; font-weight: 600; }
    .is-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 0.75rem; }
    .field { display: flex; flex-direction: column; gap: 0.3rem; }
    .field label { font-weight: 700; font-size: 0.88rem; color: #334155; }
    .field input { padding: 0.65rem 0.8rem; border-radius: 10px; border: 2px solid #cbd5e1; font-size: 1rem; font-weight: 600; }
    .btn-finish { grid-column: 1 / -1; padding: 0.8rem 1.2rem; border-radius: 12px; border: none; background: #16a34a; color: #fff; font-weight: 800; font-size: 1rem; cursor: pointer; }
    .btn-finish:disabled { opacity: 0.6; cursor: not-allowed; }
    .board-wait { text-align: center; padding: 2rem; background: #f8fafc; border-radius: 16px; font-size: 1.15rem; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 12px; overflow: hidden; }
    th, td { border: 1px solid #e2e8f0; padding: 0.55rem 0.65rem; text-align: left; }
    th { background: #f1f5f9; font-size: 0.85rem; }
    td.rej { background: #fef2f2; color: #991b1b; }
    .pname { font-weight: 700; white-space: nowrap; }
    .cell-word { font-weight: 600; }
    .cell-meta { display: flex; align-items: center; gap: 0.4rem; margin-top: 0.25rem; }
    .pts { font-size: 0.75rem; font-weight: 800; color: #15803d; }
    .mini-btn { font-size: 0.7rem; padding: 0.15rem 0.4rem; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; }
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

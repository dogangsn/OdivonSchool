import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { TabuView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-tabu-board',
  imports: [FormsModule],
  template: `
    <div class="tb-wrap">
      <div class="tb-scores">
        <div class="team a" [class.active]="view().activeTeam === 'A'">🟣 Takım A: <strong>{{ view().scores.A }}</strong></div>
        <div class="target">Hedef: {{ view().targetScore }}</div>
        <div class="team b" [class.active]="view().activeTeam === 'B'">🟠 Takım B: <strong>{{ view().scores.B }}</strong></div>
      </div>

      <div class="role-strip">
        Anlatıcı: <strong>{{ nameOf(view().narratorUid) }}</strong>
        @if (view().controllerUid) {
          · Kontrolör: <strong>{{ nameOf(view().controllerUid!) }}</strong>
        }
      </div>

      @if (view().phase === 'ready_turn') {
        <div class="ready-box">
          <h3>Sıra Takım {{ view().activeTeam }} — {{ nameOf(view().narratorUid) }} anlatacak!</h3>
          @if (view().myRole === 'narrator' || isHost()) {
            <button type="button" class="btn-go" (click)="emit({ kind: 'begin_turn' })">🎙️ Turu Başlat</button>
          } @else {
            <p>Anlatıcının turu başlatması bekleniyor...</p>
          }
        </div>
      } @else if (view().phase === 'describing') {
        <div class="tb-play-grid">
          @if (view().card; as card) {
            <div class="tabu-card">
              <div class="card-top">{{ card.word }}</div>
              <div class="card-sub">YASAKLI KELİMELER</div>
              <ul>
                @for (w of card.forbidden; track w) {
                  <li>🚫 {{ w }}</li>
                }
              </ul>
              <div class="card-btns">
                @if (view().myRole === 'narrator' || isHost()) {
                  <button type="button" class="btn-ok" (click)="emit({ kind: 'correct' })">✅ Doğru (+1)</button>
                  <button type="button" class="btn-pass" [disabled]="view().passLeft <= 0" (click)="emit({ kind: 'pass' })">
                    ⏭️ Pas ({{ view().passLeft }})
                  </button>
                }
                @if (view().myRole === 'controller' || isHost()) {
                  <button type="button" class="btn-tabu" (click)="emit({ kind: 'tabu' })">🚨 TABU! (-1)</button>
                }
              </div>
            </div>
          } @else {
            <div class="hidden-card">
              <div class="big-ico">🗣️</div>
              <p>
                {{ view().myRole === 'guesser' ? 'Anlatıcının ipuçlarından kelimeyi tahmin et!' : 'Takım ' + view().activeTeam + ' anlatıyor...' }}
              </p>
            </div>
          }

          <div class="clues-panel">
            <h4>💬 İpuçları</h4>
            <div class="clues-list">
              @for (c of view().clues; track c.id) {
                <div class="clue-bubble">{{ c.text }}</div>
              } @empty {
                <p class="empty">Henüz yazılı ipucu yok (sınıf modunda sesli anlatabilirsiniz).</p>
              }
            </div>

            @if (view().lastGuess; as lg) {
              <div class="last-guess" [class.ok]="lg.correct">
                {{ lg.name }}: "{{ lg.text }}" {{ lg.correct ? '✅' : '' }}
              </div>
            }

            @if (view().myRole === 'narrator') {
              <div class="input-row">
                <input
                  type="text"
                  maxlength="80"
                  placeholder="Yasaklı kelimeleri kullanmadan ipucu yaz..."
                  [ngModel]="clueText()"
                  (ngModelChange)="clueText.set($event)"
                  (keyup.enter)="sendClue()"
                />
                <button type="button" (click)="sendClue()">Gönder</button>
              </div>
            } @else if (view().myRole === 'guesser') {
              <div class="input-row">
                <input
                  type="text"
                  maxlength="40"
                  placeholder="Tahminini yaz..."
                  [ngModel]="guessText()"
                  (ngModelChange)="guessText.set($event)"
                  (keyup.enter)="sendGuess()"
                />
                <button type="button" (click)="sendGuess()">Tahmin Et</button>
              </div>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .tb-wrap { display: flex; flex-direction: column; gap: 1rem; width: 100%; }
    .tb-scores { display: flex; justify-content: center; align-items: center; gap: 1rem; flex-wrap: wrap; }
    .team { padding: 0.55rem 1.1rem; border-radius: 12px; background: #f1f5f9; border: 2px solid transparent; font-weight: 700; }
    .team.a.active { border-color: #9333ea; background: #faf5ff; }
    .team.b.active { border-color: #ea580c; background: #fff7ed; }
    .target { font-weight: 700; color: #64748b; font-size: 0.88rem; }
    .role-strip { text-align: center; font-size: 0.92rem; color: #334155; }
    .ready-box { text-align: center; padding: 2rem; background: #faf5ff; border: 2px dashed #c084fc; border-radius: 18px; }
    .btn-go { background: #9333ea; color: #fff; border: none; border-radius: 12px; padding: 0.8rem 1.6rem; font-size: 1.05rem; font-weight: 800; cursor: pointer; }
    .tb-play-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1rem; }
    .tabu-card { background: #fff; border: 3px solid #9333ea; border-radius: 18px; overflow: hidden; display: flex; flex-direction: column; }
    .card-top { background: #9333ea; color: #fff; text-align: center; padding: 1rem; font-size: 1.5rem; font-weight: 900; letter-spacing: 0.04em; }
    .card-sub { text-align: center; font-size: 0.72rem; font-weight: 800; color: #dc2626; padding: 0.45rem; background: #fef2f2; }
    .tabu-card ul { list-style: none; margin: 0; padding: 0.75rem 1.2rem; display: flex; flex-direction: column; gap: 0.45rem; font-weight: 700; color: #1e293b; }
    .card-btns { display: flex; flex-wrap: wrap; gap: 0.45rem; padding: 0.75rem; margin-top: auto; border-top: 1px solid #e2e8f0; }
    .card-btns button { flex: 1; padding: 0.6rem; border: none; border-radius: 10px; font-weight: 800; cursor: pointer; color: #fff; }
    .btn-ok { background: #16a34a; }
    .btn-pass { background: #64748b; }
    .btn-tabu { background: #dc2626; }
    .hidden-card { background: #f8fafc; border: 2px dashed #cbd5e1; border-radius: 18px; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 2rem; text-align: center; font-weight: 700; color: #475569; }
    .big-ico { font-size: 3rem; margin-bottom: 0.5rem; }
    .clues-panel { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 1rem; display: flex; flex-direction: column; gap: 0.6rem; }
    .clues-panel h4 { margin: 0; }
    .clues-list { flex: 1; min-height: 120px; max-height: 220px; overflow-y: auto; display: flex; flex-direction: column; gap: 0.4rem; }
    .clue-bubble { background: #eef2ff; color: #1e1b4b; padding: 0.45rem 0.75rem; border-radius: 10px; font-weight: 600; }
    .empty { color: #94a3b8; font-size: 0.86rem; }
    .last-guess { font-size: 0.88rem; padding: 0.4rem 0.7rem; border-radius: 8px; background: #f1f5f9; font-weight: 600; }
    .last-guess.ok { background: #dcfce7; color: #166534; }
    .input-row { display: flex; gap: 0.45rem; }
    .input-row input { flex: 1; padding: 0.55rem 0.75rem; border-radius: 10px; border: 2px solid #cbd5e1; }
    .input-row button { padding: 0.55rem 0.9rem; border-radius: 10px; border: none; background: #4f46e5; color: #fff; font-weight: 700; cursor: pointer; }
  `,
})
export class TabuBoard {
  readonly view = input.required<TabuView>();
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly isHost = input(false);
  readonly act = output<unknown>();

  readonly clueText = signal('');
  readonly guessText = signal('');

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  emit(payload: unknown): void {
    this.act.emit(payload);
  }

  sendClue(): void {
    const t = this.clueText().trim();
    if (!t) return;
    this.act.emit({ kind: 'clue', text: t });
    this.clueText.set('');
  }

  sendGuess(): void {
    const t = this.guessText().trim();
    if (!t) return;
    this.act.emit({ kind: 'guess', text: t });
    this.guessText.set('');
  }
}

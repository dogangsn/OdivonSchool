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
        <div class="team a" [class.active]="view().activeTeam === 'A'">🟣 Takım A <strong>{{ view().scores.A }}</strong></div>
        <div class="target">🎯 Hedef: {{ view().targetScore }}</div>
        <div class="team b" [class.active]="view().activeTeam === 'B'">🟠 Takım B <strong>{{ view().scores.B }}</strong></div>
      </div>

      <div class="role-strip">
        🎙️ Anlatıcı: <strong>{{ nameOf(view().narratorUid) }}</strong>
        @if (view().controllerUid) {
          · 🚨 Kontrolör: <strong>{{ nameOf(view().controllerUid!) }}</strong>
        }
      </div>

      @if (view().phase === 'ready_turn') {
        <div class="ready-box">
          <div class="mic-bounce">🎙️</div>
          <h3>Sıra Takım {{ view().activeTeam }} — {{ nameOf(view().narratorUid) }} anlatacak!</h3>
          @if (view().myRole === 'narrator' || isHost()) {
            <button type="button" class="btn-go" (click)="emit({ kind: 'begin_turn' })">🚀 Turu Başlat</button>
          } @else {
            <p>Anlatıcının turu başlatması bekleniyor...</p>
          }
        </div>
      } @else if (view().phase === 'describing') {
        <div class="tb-play-grid">
          @if (view().card; as card) {
            <div class="tabu-card">
              <div class="card-top">{{ card.word }}</div>
              <div class="card-sub">🚫 YASAKLI KELİMELER</div>
              <ul>
                @for (w of card.forbidden; track w) {
                  <li><span>✕</span> {{ w }}</li>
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
                {{ view().myRole === 'guesser' ? 'İpuçlarından gizli kelimeyi tahmin et!' : 'Takım ' + view().activeTeam + ' anlatıyor...' }}
              </p>
            </div>
          }

          <div class="clues-panel">
            <h4>💬 Canlı İpuçları</h4>
            <div class="clues-list">
              @for (c of view().clues; track c.id) {
                <div class="clue-bubble">{{ c.text }}</div>
              } @empty {
                <p class="empty">Sınıf modunda sesli anlatabilir veya buradan ipucu yazabilirsiniz.</p>
              }
            </div>

            @if (view().lastGuess; as lg) {
              <div class="last-guess" [class.ok]="lg.correct">
                {{ lg.name }}: "{{ lg.text }}" {{ lg.correct ? '✅' : '' }}
              </div>
            }

            @if (view().myRole === 'narrator') {
              <div class="input-row">
                <input type="text" maxlength="80" placeholder="Yasaklı kelimesiz ipucu yaz..." [ngModel]="clueText()" (ngModelChange)="clueText.set($event)" (keyup.enter)="sendClue()" />
                <button type="button" (click)="sendClue()">Gönder</button>
              </div>
            } @else if (view().myRole === 'guesser') {
              <div class="input-row">
                <input type="text" maxlength="40" placeholder="Tahminini yaz..." [ngModel]="guessText()" (ngModelChange)="guessText.set($event)" (keyup.enter)="sendGuess()" />
                <button type="button" (click)="sendGuess()">Tahmin</button>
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
    .team { display: flex; align-items: center; gap: 0.5rem; padding: 0.55rem 1.15rem; border-radius: 14px; background: #0f172a; color: #cbd5e1; border: 2px solid transparent; font-weight: 800; transition: all 0.2s; }
    .team strong { background: rgba(255,255,255,0.12); color: #fff; padding: 0.1rem 0.55rem; border-radius: 8px; }
    .team.a.active { border-color: #a855f7; color: #fff; box-shadow: 0 0 22px rgba(168, 85, 247, 0.45); transform: scale(1.05); }
    .team.b.active { border-color: #f97316; color: #fff; box-shadow: 0 0 22px rgba(249, 115, 22, 0.45); transform: scale(1.05); }
    .target { font-weight: 800; color: #64748b; font-size: 0.88rem; }
    .role-strip { text-align: center; font-size: 0.94rem; color: #334155; }
    .ready-box { text-align: center; padding: 2.2rem; background: linear-gradient(135deg, #faf5ff, #f3e8ff); border: 2px dashed #a855f7; border-radius: 22px; }
    .mic-bounce { font-size: 3rem; animation: tb-bounce 1.2s ease-in-out infinite alternate; }
    @keyframes tb-bounce { from { transform: translateY(0); } to { transform: translateY(-8px); } }
    .btn-go { background: linear-gradient(135deg, #9333ea, #7c3aed); color: #fff; border: none; border-radius: 14px; padding: 0.85rem 1.8rem; font-size: 1.08rem; font-weight: 900; cursor: pointer; box-shadow: 0 5px 0 #581c87; }
    .tb-play-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(270px, 1fr)); gap: 1.2rem; }
    .tabu-card { background: #fff; border-radius: 22px; overflow: hidden; display: flex; flex-direction: column; box-shadow: 0 18px 36px rgba(147, 51, 234, 0.22); border: 2.5px solid #9333ea; animation: tb-card 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); }
    @keyframes tb-card { from { transform: scale(0.92) rotate(-2deg); opacity: 0; } to { transform: scale(1) rotate(0); opacity: 1; } }
    .card-top { background: linear-gradient(135deg, #9333ea, #6d28d9); color: #fff; text-align: center; padding: 1.15rem; font-size: 1.6rem; font-weight: 900; letter-spacing: 0.05em; }
    .card-sub { text-align: center; font-size: 0.74rem; font-weight: 900; color: #dc2626; padding: 0.5rem; background: #fef2f2; letter-spacing: 0.08em; }
    .tabu-card ul { list-style: none; margin: 0; padding: 0.9rem 1.3rem; display: flex; flex-direction: column; gap: 0.55rem; font-weight: 800; color: #1e293b; font-size: 1.02rem; }
    .tabu-card li span { color: #ef4444; margin-right: 0.4rem; }
    .card-btns { display: flex; flex-wrap: wrap; gap: 0.5rem; padding: 0.85rem; margin-top: auto; border-top: 1px solid #e2e8f0; background: #f8fafc; }
    .card-btns button { flex: 1; padding: 0.68rem; border: none; border-radius: 12px; font-weight: 900; cursor: pointer; color: #fff; transition: transform 0.1s; &:active { transform: translateY(2px); } }
    .btn-ok { background: #16a34a; box-shadow: 0 4px 0 #15803d; }
    .btn-pass { background: #64748b; box-shadow: 0 4px 0 #475569; }
    .btn-tabu { background: #dc2626; box-shadow: 0 4px 0 #991b1b; }
    .hidden-card { background: linear-gradient(145deg, #1e1b4b, #312e81); color: #e0e7ff; border-radius: 22px; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 2.2rem; text-align: center; font-weight: 800; }
    .big-ico { font-size: 3.4rem; margin-bottom: 0.6rem; animation: tb-bounce 1.4s infinite alternate; }
    .clues-panel { background: #fff; border: 1.5px solid #e2e8f0; border-radius: 20px; padding: 1.1rem; display: flex; flex-direction: column; gap: 0.65rem; }
    .clues-panel h4 { margin: 0; font-weight: 900; }
    .clues-list { flex: 1; min-height: 130px; max-height: 230px; overflow-y: auto; display: flex; flex-direction: column; gap: 0.45rem; }
    .clue-bubble { background: linear-gradient(135deg, #eef2ff, #e0e7ff); color: #1e1b4b; padding: 0.55rem 0.85rem; border-radius: 12px; font-weight: 700; animation: tb-card 0.22s ease; }
    .empty { color: #94a3b8; font-size: 0.86rem; }
    .last-guess { font-size: 0.9rem; padding: 0.5rem 0.8rem; border-radius: 10px; background: #f1f5f9; font-weight: 700; }
    .last-guess.ok { background: #dcfce7; color: #166534; }
    .input-row { display: flex; gap: 0.5rem; }
    .input-row input { flex: 1; padding: 0.6rem 0.85rem; border-radius: 11px; border: 2px solid #cbd5e1; font-weight: 700; }
    .input-row button { padding: 0.6rem 1rem; border-radius: 11px; border: none; background: #4f46e5; color: #fff; font-weight: 800; cursor: pointer; }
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

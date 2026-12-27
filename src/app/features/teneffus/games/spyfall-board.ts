import { Component, input, output } from '@angular/core';
import type { SpyfallView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-spyfall-board',
  template: `
    <div class="sf-wrap">
      <div class="role-card" [class.spy]="view().isSpy">
        @if (view().isSpy) {
          <div class="badge-top">GİZLİ DOSYA</div>
          <h3>🕵️ SEN CASUSSUN!</h3>
          <p>Mekânı bilmiyorsun. Sorulardan ipucu topla, kendini ele verme!</p>
        } @else if (view().myLocation) {
          <div class="badge-top">GİZLİ GÖREV</div>
          <h3>📍 {{ view().myLocation }}</h3>
          <p>Aralarınızda 1 casus gizleniyor — sorularla onu yakala!</p>
        } @else {
          <div class="badge-top">AKILLI TAHTA</div>
          <h3>🔎 Casus Kim?</h3>
          <p>Öğrenciler kendi ekranlarından gizli rollerini görüyor.</p>
        }
      </div>

      <div class="prompt-box">
        <small>💬 Örnek Tartışma Sorusu</small>
        <strong>"{{ view().promptQuestion }}"</strong>
        @if (view().phase === 'discuss') {
          <div class="sf-btns">
            <button type="button" (click)="emit({ kind: 'next_prompt' })">🔄 Başka Soru</button>
            <button type="button" class="primary" (click)="emit({ kind: 'start_vote' })">🗳️ Oylamaya Geç</button>
          </div>
        }
      </div>

      @if (view().phase === 'vote') {
        <div class="vote-box">
          <h4>🗳️ Casus olduğunu düşündüğün kişiye oy ver:</h4>
          <div class="vote-grid">
            @for (p of players(); track p.uid) {
              @if (!p.left) {
                <button type="button" [class.sel]="view().votes[myUid() || ''] === p.uid" (click)="emit({ kind: 'vote', suspectUid: p.uid })">
                  {{ p.name }} <span class="v-cnt">{{ voteCount(p.uid) }}</span>
                </button>
              }
            }
          </div>
        </div>
      }

      @if (view().isSpy && view().phase !== 'done') {
        <div class="loc-box">
          <h4>🎯 Casus Mekân Tahmini (Doğru bilirsen anında kazanırsın!):</h4>
          <div class="loc-grid">
            @for (loc of view().locations; track loc) {
              <button type="button" (click)="emit({ kind: 'spy_guess', location: loc })">{{ loc }}</button>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .sf-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.1rem; width: 100%; }
    .role-card { text-align: center; padding: 1.5rem 1.8rem; border-radius: 22px; background: linear-gradient(135deg, #1e1b4b, #312e81); color: #fff; width: min(560px, 100%); box-shadow: 0 18px 40px rgba(30, 27, 75, 0.3); }
    .role-card.spy { background: linear-gradient(135deg, #7f1d1d, #dc2626); box-shadow: 0 0 30px rgba(220, 38, 38, 0.45); animation: sf-alert 1.5s infinite alternate; }
    @keyframes sf-alert { from { transform: scale(1); } to { transform: scale(1.02); } }
    .badge-top { display: inline-block; font-size: 0.7rem; font-weight: 900; letter-spacing: 0.14em; background: rgba(255,255,255,0.16); padding: 0.25rem 0.7rem; border-radius: 999px; margin-bottom: 0.5rem; }
    .role-card h3 { margin: 0 0 0.35rem; font-size: 1.55rem; }
    .role-card p { margin: 0; opacity: 0.9; font-weight: 600; }
    .prompt-box { text-align: center; background: #fff; border: 2px solid #e2e8f0; border-radius: 18px; padding: 1.15rem 1.5rem; width: min(560px, 100%); display: flex; flex-direction: column; gap: 0.6rem; box-shadow: 0 8px 20px rgba(15, 23, 42, 0.06); }
    .prompt-box small { color: #6366f1; font-weight: 800; }
    .prompt-box strong { font-size: 1.15rem; color: #0f172a; }
    .sf-btns { display: flex; gap: 0.6rem; justify-content: center; flex-wrap: wrap; }
    .sf-btns button { padding: 0.55rem 1.1rem; border-radius: 11px; border: 1.5px solid #cbd5e1; background: #f8fafc; font-weight: 800; cursor: pointer; }
    .sf-btns button.primary { background: #4338ca; color: #fff; border-color: #4338ca; box-shadow: 0 4px 0 #312e81; }
    .vote-box, .loc-box { width: min(620px, 100%); text-align: center; }
    .vote-grid, .loc-grid { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: center; }
    .vote-grid button, .loc-grid button { padding: 0.55rem 1rem; border-radius: 12px; border: 2px solid #cbd5e1; background: #fff; font-weight: 800; cursor: pointer; transition: transform 0.12s; }
    .vote-grid button:hover, .loc-grid button:hover { transform: translateY(-2px); border-color: #6366f1; }
    .vote-grid button.sel { border-color: #4338ca; background: #eef2ff; color: #312e81; }
    .v-cnt { background: #0f172a; color: #fff; padding: 0.1rem 0.45rem; border-radius: 999px; font-size: 0.78rem; margin-left: 0.3rem; }
  `,
})
export class SpyfallBoard {
  readonly view = input.required<SpyfallView>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  emit(payload: unknown): void {
    this.act.emit(payload);
  }

  voteCount(uid: string): number {
    return Object.values(this.view().votes).filter((v) => v === uid).length;
  }
}

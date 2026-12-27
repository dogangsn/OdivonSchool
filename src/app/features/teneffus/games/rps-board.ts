import { Component, computed, input, output } from '@angular/core';
import type { RpsChoice, RpsView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

const EMOJI: Record<RpsChoice, string> = { rock: '✊', paper: '✋', scissors: '✌️' };
const LABEL: Record<RpsChoice, string> = { rock: 'Taş', paper: 'Kağıt', scissors: 'Makas' };

@Component({
  selector: 'app-rps-board',
  template: `
    <div class="rps-wrap">
      <div class="rps-scores">
        <span class="p-chip">{{ nameOf(view().players[0]) }}: <strong>{{ view().scores[0] }}</strong> {{ view().picked[0] ? '✅' : '⏳' }}</span>
        <span class="round">TUR {{ view().round }} / {{ view().maxRounds }}</span>
        <span class="p-chip">{{ nameOf(view().players[1]) }}: <strong>{{ view().scores[1] }}</strong> {{ view().picked[1] ? '✅' : '⏳' }}</span>
      </div>

      @if (view().phase === 'choosing') {
        <div class="rps-choices">
          <button type="button" class="ch-btn" [class.picked]="view().myChoice === 'rock'" [disabled]="!canChoose()" (click)="choose('rock')">
            <span class="big">✊</span><span>Taş</span>
          </button>
          <button type="button" class="ch-btn" [class.picked]="view().myChoice === 'paper'" [disabled]="!canChoose()" (click)="choose('paper')">
            <span class="big">✋</span><span>Kağıt</span>
          </button>
          <button type="button" class="ch-btn" [class.picked]="view().myChoice === 'scissors'" [disabled]="!canChoose()" (click)="choose('scissors')">
            <span class="big">✌️</span><span>Makas</span>
          </button>
        </div>
        <p class="hint">{{ view().myChoice ? '🔒 Seçimin kilitlendi, rakip bekleniyor...' : '⚡ Gizli seçimini yap!' }}</p>
      } @else if (view().lastRound; as lr) {
        <div class="reveal-arena">
          <div class="fighter" [class.win]="lr.winner === 0">
            <div class="hand">{{ emoji(lr.choices[0]) }}</div>
            <strong>{{ nameOf(view().players[0]) }}</strong>
            <small>{{ label(lr.choices[0]) }}</small>
          </div>
          <div class="vs">VS</div>
          <div class="fighter" [class.win]="lr.winner === 1">
            <div class="hand">{{ emoji(lr.choices[1]) }}</div>
            <strong>{{ nameOf(view().players[1]) }}</strong>
            <small>{{ label(lr.choices[1]) }}</small>
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    .rps-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.4rem; width: 100%; }
    .rps-scores { display: flex; gap: 0.9rem; align-items: center; flex-wrap: wrap; justify-content: center; font-weight: 800; }
    .p-chip { background: #0f172a; color: #fff; padding: 0.5rem 1rem; border-radius: 14px; }
    .round { background: linear-gradient(135deg, #facc15, #f59e0b); color: #451a03; padding: 0.35rem 0.9rem; border-radius: 999px; font-weight: 900; }
    .rps-choices { display: flex; gap: 1.1rem; flex-wrap: wrap; justify-content: center; }
    .ch-btn { width: 126px; height: 132px; border-radius: 24px; border: 2.5px solid #e2e8f0; background: linear-gradient(180deg, #fff, #f8fafc); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.4rem; cursor: pointer; box-shadow: 0 7px 0 #cbd5e1, 0 14px 28px rgba(15, 23, 42, 0.08); transition: transform 0.16s cubic-bezier(0.34, 1.56, 0.64, 1), border-color 0.2s; }
    .ch-btn:hover:not(:disabled) { transform: translateY(-6px) scale(1.04); border-color: #eab308; }
    .ch-btn:active:not(:disabled) { transform: translateY(2px); }
    .ch-btn .big { font-size: 3rem; }
    .ch-btn span:last-child { font-size: 0.95rem; font-weight: 900; color: #0f172a; }
    .ch-btn.picked { border-color: #eab308; background: linear-gradient(135deg, #fef9c3, #fde047); box-shadow: 0 0 26px rgba(234, 179, 8, 0.55); transform: scale(1.08); }
    .reveal-arena { display: flex; gap: 1.8rem; align-items: center; background: linear-gradient(135deg, #0f172a, #1e1b4b); color: #fff; border-radius: 24px; padding: 1.6rem 2.2rem; box-shadow: 0 20px 44px rgba(15, 23, 42, 0.35); }
    .fighter { display: flex; flex-direction: column; align-items: center; gap: 0.25rem; padding: 0.8rem 1.2rem; border-radius: 18px; }
    .fighter.win { background: rgba(34, 197, 94, 0.22); box-shadow: 0 0 24px rgba(74, 222, 128, 0.5); }
    .hand { font-size: 3.4rem; animation: rps-slam 0.35s cubic-bezier(0.34, 1.56, 0.64, 1); }
    @keyframes rps-slam { from { transform: scale(0.3) rotate(-25deg); } to { transform: scale(1) rotate(0); } }
    .vs { font-weight: 900; font-size: 1.5rem; color: #facc15; }
    .hint { font-weight: 800; color: #334155; margin: 0; padding: 0.45rem 1rem; border-radius: 999px; background: #f1f5f9; }
  `,
})
export class RpsBoard {
  readonly view = input.required<RpsView>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly canChoose = computed(() => this.view().phase === 'choosing' && this.view().players.includes(this.myUid() ?? '') && !this.view().myChoice);

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  emoji(c: RpsChoice | null): string {
    return c ? EMOJI[c] : '❓';
  }

  label(c: RpsChoice | null): string {
    return c ? LABEL[c] : 'Seçmedi';
  }

  choose(choice: RpsChoice): void {
    if (!this.canChoose()) return;
    this.act.emit({ kind: 'choose', choice });
  }
}

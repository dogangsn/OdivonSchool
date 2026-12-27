import { Component, computed, input, output } from '@angular/core';
import type { RpsChoice, RpsView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

const EMOJI: Record<RpsChoice, string> = { rock: '✊ Taş', paper: '✋ Kağıt', scissors: '✌️ Makas' };

@Component({
  selector: 'app-rps-board',
  template: `
    <div class="rps-wrap">
      <div class="rps-scores">
        <span>{{ nameOf(view().players[0]) }}: <strong>{{ view().scores[0] }}</strong> {{ view().picked[0] ? '✅' : '⏳' }}</span>
        <span class="round">Tur {{ view().round }} / {{ view().maxRounds }}</span>
        <span>{{ nameOf(view().players[1]) }}: <strong>{{ view().scores[1] }}</strong> {{ view().picked[1] ? '✅' : '⏳' }}</span>
      </div>

      @if (view().phase === 'choosing') {
        <div class="rps-choices">
          <button type="button" [class.picked]="view().myChoice === 'rock'" [disabled]="!canChoose()" (click)="choose('rock')">✊<span>Taş</span></button>
          <button type="button" [class.picked]="view().myChoice === 'paper'" [disabled]="!canChoose()" (click)="choose('paper')">✋<span>Kağıt</span></button>
          <button type="button" [class.picked]="view().myChoice === 'scissors'" [disabled]="!canChoose()" (click)="choose('scissors')">✌️<span>Makas</span></button>
        </div>
        <p class="hint">{{ view().myChoice ? 'Seçimin kilitlendi, rakip bekleniyor...' : 'Gizli seçimini yap!' }}</p>
      } @else if (view().lastRound; as lr) {
        <div class="reveal-card">
          <div>{{ nameOf(view().players[0]) }}: <strong>{{ label(lr.choices[0]) }}</strong></div>
          <div class="vs">VS</div>
          <div>{{ nameOf(view().players[1]) }}: <strong>{{ label(lr.choices[1]) }}</strong></div>
        </div>
      }
    </div>
  `,
  styles: `
    .rps-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.25rem; }
    .rps-scores { display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; justify-content: center; font-weight: 700; }
    .round { background: #fef9c3; color: #854d0e; padding: 0.3rem 0.75rem; border-radius: 999px; }
    .rps-choices { display: flex; gap: 1rem; flex-wrap: wrap; justify-content: center; }
    .rps-choices button { width: 112px; height: 112px; border-radius: 20px; border: 2px solid #cbd5e1; background: #fff; font-size: 2.4rem; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.25rem; cursor: pointer; }
    .rps-choices button span { font-size: 0.9rem; font-weight: 800; color: #0f172a; }
    .rps-choices button.picked { border-color: #eab308; background: #fefce8; transform: scale(1.05); }
    .reveal-card { display: flex; gap: 1.5rem; align-items: center; background: #f8fafc; border: 2px solid #e2e8f0; border-radius: 16px; padding: 1.25rem 1.75rem; font-size: 1.15rem; }
    .vs { font-weight: 900; color: #6366f1; }
    .hint { font-weight: 700; color: #334155; margin: 0; }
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

  label(c: RpsChoice | null): string {
    return c ? EMOJI[c] : '—';
  }

  choose(choice: RpsChoice): void {
    if (!this.canChoose()) return;
    this.act.emit({ kind: 'choose', choice });
  }
}

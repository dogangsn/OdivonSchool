import { Component, computed, input, output } from '@angular/core';
import type { ReactionView } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';

@Component({
  selector: 'app-reaction-board',
  template: `
    <div class="rx-wrap">
      <div class="rx-scores">
        <span class="p-chip">{{ nameOf(view().players[0]) }}: <strong>{{ view().scores[0] }}</strong></span>
        <span class="round">TUR {{ view().round }} / {{ view().maxRounds }}</span>
        <span class="p-chip">{{ nameOf(view().players[1]) }}: <strong>{{ view().scores[1] }}</strong></span>
      </div>

      <button
        type="button"
        class="rx-pad"
        [class.wait]="view().phase === 'wait'"
        [class.go]="view().phase === 'go'"
        [class.rev]="view().phase === 'reveal'"
        [disabled]="!canTap()"
        (click)="tap()"
      >
        @if (view().phase === 'wait') {
          <span class="rx-ico">🔴</span>
          <span>BEKLE... (Erken basma!)</span>
        } @else if (view().phase === 'go') {
          <span class="rx-ico">⚡</span>
          <span>ŞİMDİ BAS!!</span>
        } @else {
          <span>{{ view().lastSummary || 'Sonraki tur hazırlanıyor...' }}</span>
        }
      </button>
    </div>
  `,
  styles: `
    .rx-wrap { display: flex; flex-direction: column; align-items: center; gap: 1.35rem; width: 100%; }
    .rx-scores { display: flex; gap: 0.9rem; font-weight: 800; align-items: center; flex-wrap: wrap; justify-content: center; }
    .p-chip { background: #0f172a; color: #fff; padding: 0.5rem 1rem; border-radius: 14px; }
    .round { background: #f1f5f9; padding: 0.35rem 0.9rem; border-radius: 999px; font-weight: 900; }
    .rx-pad { width: min(500px, 94vw); height: 240px; border-radius: 30px; border: 4px solid rgba(255,255,255,0.2); color: #fff; font-size: 1.7rem; font-weight: 900; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.5rem; transition: transform 0.08s; }
    .rx-ico { font-size: 3.4rem; }
    .rx-pad.wait { background: linear-gradient(135deg, #991b1b, #dc2626); box-shadow: 0 18px 40px rgba(220, 38, 38, 0.35); }
    .rx-pad.go { background: linear-gradient(135deg, #16a34a, #22c55e); box-shadow: 0 0 60px rgba(34, 197, 94, 0.8); animation: rx-boom 0.35s cubic-bezier(0.34, 1.56, 0.64, 1); }
    @keyframes rx-boom { from { transform: scale(0.92); } to { transform: scale(1.03); } }
    .rx-pad.rev { background: linear-gradient(135deg, #1e293b, #334155); font-size: 1.2rem; padding: 1.2rem; }
    .rx-pad:active:not(:disabled) { transform: scale(0.96); }
  `,
})
export class ReactionBoard {
  readonly view = input.required<ReactionView>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  readonly canTap = computed(() => {
    const v = this.view();
    return (v.phase === 'wait' || v.phase === 'go') && v.players.includes(this.myUid() ?? '');
  });

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  tap(): void {
    if (!this.canTap()) return;
    this.act.emit({ kind: 'tap' });
  }
}

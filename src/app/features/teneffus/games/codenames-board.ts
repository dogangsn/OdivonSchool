import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { CodenamesView } from '../../../models/teneffus/games';

@Component({
  selector: 'app-codenames-board',
  imports: [FormsModule],
  template: `
    <div class="cn-wrap">
      <div class="cn-top">
        <span class="team a" [class.active]="view().activeTeam === 'A'">🔵 Mavi (A): <strong>{{ view().remaining.A }}</strong></span>
        <span class="role-chip">
          {{ view().myRole === 'spymaster' ? '🕵️ Kaptan (Gizli Harita)' : view().myRole === 'board' ? '🖥️ Akıllı Tahta' : '🔎 Ajan Tahminci' }}
        </span>
        <span class="team b" [class.active]="view().activeTeam === 'B'">🔴 Kırmızı (B): <strong>{{ view().remaining.B }}</strong></span>
      </div>

      @if (view().clue; as cl) {
        <div class="clue-bar">
          🎯 İpucu: <strong>{{ cl.word }} — {{ cl.count }}</strong> (Kalan hak: {{ view().guessesLeft }})
          @if (canPick()) {
            <button type="button" class="end-btn" (click)="endTurn()">Turu Bitir</button>
          }
        </div>
      } @else if (canGiveClue()) {
        <div class="clue-form">
          <input type="text" maxlength="20" placeholder="Tek kelime ipucu..." [ngModel]="clueWord()" (ngModelChange)="clueWord.set($event)" />
          <input type="number" min="1" max="9" [ngModel]="clueCount()" (ngModelChange)="clueCount.set(+$event)" />
          <button type="button" (click)="sendClue()">İpucu Ver</button>
        </div>
      } @else {
        <p class="wait">🕵️ Takım {{ view().activeTeam }} kaptanı şifreli ipucu hazırlıyor...</p>
      }

      <div class="cn-stage">
        <div class="cn-grid">
          @for (c of view().cards; track $index) {
            <button
              type="button"
              class="cn-card"
              [class.rev]="c.revealed"
              [class.col-a]="c.color === 'A'"
              [class.col-b]="c.color === 'B'"
              [class.col-n]="c.color === 'N'"
              [class.col-x]="c.color === 'X'"
              [disabled]="!canPick() || c.revealed"
              (click)="pick($index)"
            >
              {{ c.word }}
              @if (c.color === 'X' && (c.revealed || view().myRole === 'spymaster')) { 💣 }
            </button>
          }
        </div>
      </div>
    </div>
  `,
  styles: `
    .cn-wrap { display: flex; flex-direction: column; align-items: center; gap: 1rem; width: 100%; }
    .cn-top { display: flex; gap: 0.75rem; flex-wrap: wrap; justify-content: center; align-items: center; font-weight: 800; }
    .team { padding: 0.5rem 1rem; border-radius: 14px; background: #0f172a; color: #cbd5e1; border: 2px solid transparent; transition: all 0.2s; }
    .team.a.active { border-color: #38bdf8; color: #fff; box-shadow: 0 0 20px rgba(56, 189, 248, 0.45); transform: scale(1.05); }
    .team.b.active { border-color: #f43f5e; color: #fff; box-shadow: 0 0 20px rgba(244, 63, 94, 0.45); transform: scale(1.05); }
    .role-chip { background: #1e293b; color: #e2e8f0; padding: 0.4rem 0.85rem; border-radius: 999px; font-size: 0.84rem; }
    .clue-bar { display: flex; align-items: center; gap: 0.8rem; background: linear-gradient(135deg, #fef08a, #fde047); color: #713f12; padding: 0.65rem 1.2rem; border-radius: 14px; font-weight: 900; box-shadow: 0 8px 20px rgba(234, 179, 8, 0.25); }
    .end-btn { padding: 0.35rem 0.8rem; border-radius: 9px; border: none; background: #0f172a; color: #fff; font-weight: 800; cursor: pointer; }
    .clue-form { display: flex; gap: 0.5rem; flex-wrap: wrap; justify-content: center; }
    .clue-form input[type="text"] { padding: 0.55rem 0.85rem; border-radius: 11px; border: 2px solid #4f46e5; font-weight: 800; }
    .clue-form input[type="number"] { width: 64px; padding: 0.55rem; border-radius: 11px; border: 2px solid #4f46e5; text-align: center; font-weight: 900; }
    .clue-form button { padding: 0.55rem 1.15rem; border-radius: 11px; border: none; background: #4f46e5; color: #fff; font-weight: 900; cursor: pointer; box-shadow: 0 4px 0 #3730a3; }
    .wait { margin: 0; font-weight: 800; color: #475569; }
    .cn-stage { background: linear-gradient(145deg, #0f172a, #1e293b); padding: 1rem; border-radius: 24px; width: min(720px, 100%); box-shadow: 0 20px 44px rgba(15, 23, 42, 0.32); }
    .cn-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 0.55rem; }
    .cn-card { padding: 0.95rem 0.35rem; border-radius: 13px; border: 2px solid #475569; background: #f8fafc; color: #0f172a; font-weight: 900; font-size: clamp(0.72rem, 1.8vw, 0.94rem); cursor: pointer; word-break: break-word; box-shadow: 0 4px 0 #94a3b8; transition: transform 0.16s, box-shadow 0.16s; }
    .cn-card:hover:not(:disabled) { transform: translateY(-3px); box-shadow: 0 7px 0 #64748b; }
    .cn-card.col-a { border-color: #38bdf8; background: #dbeafe; color: #1e3a8a; }
    .cn-card.col-b { border-color: #fb7185; background: #fee2e2; color: #991b1b; }
    .cn-card.col-n { border-color: #cbd5e1; background: #e2e8f0; color: #475569; }
    .cn-card.col-x { border-color: #f43f5e; background: #1e293b; color: #fff; }
    .cn-card.rev { animation: cn-flip 0.35s cubic-bezier(0.34, 1.56, 0.64, 1); box-shadow: none; }
    .cn-card.rev.col-a { background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #fff; }
    .cn-card.rev.col-b { background: linear-gradient(135deg, #dc2626, #b91c1c); color: #fff; }
    .cn-card.rev.col-n { background: #64748b; color: #f8fafc; }
    @keyframes cn-flip { from { transform: rotateX(80deg); opacity: 0.5; } to { transform: rotateX(0); opacity: 1; } }
    .cn-card:disabled { cursor: default; }
  `,
})
export class CodenamesBoard {
  readonly view = input.required<CodenamesView>();
  readonly myUid = input<string | null>(null);
  readonly act = output<unknown>();

  readonly clueWord = signal('');
  readonly clueCount = signal(2);

  readonly canGiveClue = computed(() => {
    const v = this.view();
    return v.phase === 'clue' && v.spymasters[v.activeTeam] === this.myUid();
  });

  readonly canPick = computed(() => {
    const v = this.view();
    if (v.phase !== 'guess') return false;
    return v.myRole === 'operative' && v.myTeam === v.activeTeam;
  });

  sendClue(): void {
    const w = this.clueWord().trim();
    if (!w) return;
    this.act.emit({ kind: 'clue', word: w, count: this.clueCount() });
    this.clueWord.set('');
  }

  pick(index: number): void {
    this.act.emit({ kind: 'pick', index });
  }

  endTurn(): void {
    this.act.emit({ kind: 'end_turn' });
  }
}

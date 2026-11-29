import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Firestore, doc, updateDoc } from '@angular/fire/firestore';
import { AppUser } from '../../../models/user';
import { DAILY_GOAL_CHOICES, currentStreak, goalOf, goalProgress, streakAtRisk } from '../../../core/daily-goal';
import { maxFreezesFor } from '../../../core/services/game-progress';
import { isUnlimited } from '../../../core/entitlements';

/** Günlük hedef halkası + seri + seri koruma hakları. */
@Component({
  selector: 'app-daily-progress',
  imports: [RouterLink],
  template: `
    @if (user(); as u) {
      <div class="daily card" [class.done]="progress().pct >= 100">
        <div class="ring" [style.--p]="progress().pct" [attr.aria-label]="'Günlük hedef yüzde ' + progress().pct">
          <div class="ring-inner">
            <strong>{{ progress().done }}</strong>
            <small>/ {{ progress().goal }}</small>
          </div>
        </div>
        <div class="body">
          <h3>
            @if (progress().pct >= 100) { 🎉 Günlük hedef tamam! } @else { 🎯 Günlük hedef: {{ progress().goal }} soru }
          </h3>
          <p class="line">
            <span class="streak" [class.risk]="atRisk()">🔥 {{ streak() }} gün seri</span>
            <span class="freeze" [title]="'Seri koruma: bir gün çalışmayı unutursan serin bozulmaz. Her 7 günlük seride 1 hak kazanırsın.'">
              🧊 {{ u.streakFreezes ?? 0 }}/{{ maxFreezes() }} koruma
            </span>
          </p>
          @if (atRisk()) {
            <p class="hint risk">Serin bugün bitmesin: 1 test ya da 1 tekrar yeter.</p>
          } @else if (progress().pct < 100) {
            <p class="hint">{{ progress().goal - progress().done }} soru daha çöz, hedefini tamamla.</p>
          }
          @if (!unlimited() && (u.streakFreezes ?? 0) >= maxFreezes()) {
            <p class="hint"><a routerLink="/fiyatlandirma">Pro</a> ile 3 seri koruma hakkı biriktirebilirsin.</p>
          }
          @if (editable()) {
            <div class="choices" role="group" aria-label="Günlük hedefi seç">
              @for (g of choices; track g) {
                <button type="button" class="chip" [class.on]="goal() === g" [disabled]="saving()" (click)="setGoal(g)">{{ g }}</button>
              }
            </div>
          }
        </div>
      </div>
    }
  `,
  styles: `
    .daily { display: flex; gap: 18px; align-items: center; padding: 18px 20px; }
    .daily.done { border: 2px solid #22c55e33; }
    .ring {
      --p: 0; width: 92px; height: 92px; border-radius: 50%; flex-shrink: 0;
      background: conic-gradient(#22c55e calc(var(--p) * 1%), var(--border, #e2e8f0) 0);
      display: grid; place-items: center;
    }
    .ring-inner { width: 72px; height: 72px; border-radius: 50%; background: var(--surface, #fff); display: grid; place-items: center; align-content: center; }
    .ring-inner strong { font-size: 1.5rem; line-height: 1; }
    .ring-inner small { color: var(--text-secondary, #64748b); }
    .body { flex: 1; min-width: 0; }
    h3 { margin: 0 0 6px; font-size: 1.05rem; }
    .line { display: flex; gap: 12px; flex-wrap: wrap; margin: 0 0 6px; font-weight: 600; }
    .streak.risk { color: #ea580c; }
    .freeze { color: #0284c7; cursor: help; }
    .hint { margin: 4px 0 0; font-size: 0.88rem; color: var(--text-secondary, #64748b); }
    .hint.risk { color: #ea580c; font-weight: 600; }
    .choices { display: flex; gap: 6px; margin-top: 10px; flex-wrap: wrap; }
    .chip { border: 1px solid var(--border, #e2e8f0); background: var(--bg-alt, #f8fafc); color: inherit; border-radius: 999px; padding: 4px 12px; cursor: pointer; font-weight: 600; }
    .chip.on { background: var(--primary); border-color: var(--primary); color: #fff; }
    @media (max-width: 480px) { .daily { flex-direction: column; text-align: center; } .line, .choices { justify-content: center; } }
  `,
})
export class DailyProgress {
  private firestore = inject(Firestore);
  user = input<AppUser | null>(null);
  editable = input(false);

  readonly choices = DAILY_GOAL_CHOICES;
  saving = signal(false);
  progress = computed(() => goalProgress(this.user() ?? {}));
  goal = computed(() => goalOf(this.user() ?? {}));
  streak = computed(() => currentStreak(this.user() ?? {}));
  atRisk = computed(() => streakAtRisk(this.user() ?? {}));
  unlimited = computed(() => isUnlimited(this.user()));
  maxFreezes = computed(() => maxFreezesFor(this.user()));

  async setGoal(g: number) {
    const u = this.user();
    if (!u || g === this.goal()) return;
    this.saving.set(true);
    try {
      await updateDoc(doc(this.firestore, `users/${u.uid}`), { dailyGoal: g });
    } finally {
      this.saving.set(false);
    }
  }
}

import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppUser } from '../../../models/user';
import { TestAttempt } from '../../../models/test-attempt';
import { buildDailyQuests } from '../../../core/daily-quests';

/** Öğrenci paneli için 3 maddelik Günlük Görevler kartı. */
@Component({
  selector: 'app-daily-quests',
  imports: [RouterLink],
  template: `
    <section class="quests card" [class.all-done]="summary().allDone">
      <div class="q-head">
        <div>
          <h3>⚡ Günlük Görevler</h3>
          <p class="q-sub">
            @if (summary().allDone) {
              Tebrikler! Bugünkü tüm görevleri tamamladın 🎉
            } @else {
              {{ summary().completedCount }} / {{ summary().totalCount }} görev tamamlandı
            }
          </p>
        </div>
        <span class="q-pill">{{ summary().completedCount }}/{{ summary().totalCount }}</span>
      </div>
      <div class="q-list">
        @for (q of summary().quests; track q.id) {
          <a [routerLink]="q.link" class="q-item" [class.done]="q.done">
            <span class="q-ico">{{ q.done ? '✅' : q.icon }}</span>
            <span class="q-meta">
              <strong>{{ q.title }}</strong>
              <small>{{ q.subtitle }}</small>
            </span>
            <span class="q-xp">+{{ q.xpReward }} XP</span>
          </a>
        }
      </div>
    </section>
  `,
  styles: `
    .quests { padding: 16px 18px; display: grid; gap: 12px; }
    .quests.all-done { border: 2px solid #22c55e44; }
    .q-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
    h3 { margin: 0; font-size: 1.02rem; }
    .q-sub { margin: 2px 0 0; font-size: 0.85rem; color: var(--text-secondary, #64748b); }
    .q-pill { font-weight: 700; font-size: 0.82rem; padding: 4px 10px; border-radius: 999px; background: var(--bg-alt, #f1f5f9); }
    .q-list { display: grid; gap: 8px; }
    .q-item {
      display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 12px;
      border: 1px solid var(--border, #e2e8f0); text-decoration: none; color: inherit;
      transition: transform 0.12s ease, border-color 0.12s ease;
    }
    .q-item:hover { transform: translateY(-1px); border-color: var(--primary); }
    .q-item.done { background: #22c55e10; border-color: #22c55e44; }
    .q-ico { font-size: 1.25rem; flex-shrink: 0; }
    .q-meta { flex: 1; min-width: 0; display: grid; gap: 2px; }
    .q-meta strong { font-size: 0.92rem; }
    .q-meta small { font-size: 0.8rem; color: var(--text-secondary, #64748b); }
    .q-xp { font-size: 0.78rem; font-weight: 700; color: var(--primary); white-space: nowrap; }
  `,
})
export class DailyQuests {
  user = input<AppUser | null>(null);
  attempts = input<readonly TestAttempt[]>([]);
  dueReviews = input(0);

  summary = computed(() => buildDailyQuests(this.user(), this.attempts(), this.dueReviews()));
}

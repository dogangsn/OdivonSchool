import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom, take } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { SavedPlan, StudyPlanService } from '../../core/services/study-plan';
import { PlanDay, PlanTask, planMinutes } from '../../core/study-plan';
import { hasVip } from '../../core/entitlements';
import { localDay } from '../../games/scoring';

const ICONS: Record<PlanTask['type'], string> = {
  review: '🧠',
  weak: '🎯',
  new: '📝',
  note: '📒',
  mock: '🏆',
  reading: '📖',
};

/**
 * /program — kişisel çalışma programı. With [compact]="true" it is the
 * "Bugünkü programın" card on the student dashboard.
 */
@Component({
  selector: 'app-study-plan',
  imports: [RouterLink],
  templateUrl: './study-plan-page.html',
  styleUrl: './study-plan-page.scss',
})
export class StudyPlanPage {
  private auth = inject(AuthService);
  private plans = inject(StudyPlanService);
  compact = input(false);

  user = toSignal(this.auth.appUser$, { initialValue: null });
  vip = computed(() => hasVip(this.user()));
  plan = signal<SavedPlan | null>(null);
  tested = signal<Map<string, Set<string>>>(new Map());
  loading = signal(true);
  busy = signal(false);
  error = signal<string | null>(null);
  readonly icons = ICONS;
  readonly today = localDay(new Date());

  days = computed(() => (this.plan()?.days ?? []).filter((d) => d.date >= this.today));
  todayPlan = computed(() => this.days().find((d) => d.date === this.today) ?? this.days()[0] ?? null);
  todayDone = computed(() => {
    const d = this.todayPlan();
    return d ? d.tasks.filter((t) => this.isDone(d, t)).length : 0;
  });

  constructor() {
    void this.load();
  }

  private async load() {
    const user = await firstValueFrom(this.auth.appUser$.pipe(filter((u) => u !== undefined), take(1)));
    if (!user) return;
    try {
      const plan = await this.plans.current(user);
      this.plan.set(plan);
      if (plan) {
        const first = new Date(`${plan.days[0]?.date ?? this.today}T00:00:00`).getTime();
        this.tested.set(await this.plans.testedByDay(user.uid, first).catch(() => new Map()));
      }
    } catch (err) {
      console.error('[StudyPlan] load failed:', err);
      this.error.set('Program yüklenemedi.');
    } finally {
      this.loading.set(false);
    }
  }

  isDone(day: PlanDay, t: PlanTask): boolean {
    if (this.plan()?.done.includes(t.id)) return true;
    return !!t.categoryId && !!this.tested().get(day.date)?.has(t.categoryId);
  }

  async toggle(t: PlanTask) {
    const u = this.user();
    const p = this.plan();
    if (!u || !p) return;
    const done = p.done.includes(t.id) ? p.done.filter((x) => x !== t.id) : [...p.done, t.id];
    this.plan.set({ ...p, done });
    await this.plans.setDone(u.uid, done).catch(() => this.plan.set(p));
  }

  async regenerate() {
    const u = this.user();
    if (!u) return;
    this.busy.set(true);
    try {
      this.plan.set(await this.plans.generate(u));
      this.tested.set(new Map());
    } finally {
      this.busy.set(false);
    }
  }

  minutes(d: PlanDay) {
    return planMinutes(d);
  }

  dayLabel(date: string): string {
    if (date === this.today) return 'Bugün';
    return new Date(`${date}T12:00:00`).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'short' });
  }
}

import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, of, switchMap } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { WeeklyLeagueService } from '../../core/services/weekly-league';
import {
  LEAGUE_TIERS,
  LeagueTier,
  WeeklyLeagueEntry,
  isoWeekId,
  nextTierMeta,
  tierForTotalXp,
  tierMeta,
} from '../../core/weekly-league';

@Component({
  selector: 'app-league-page',
  imports: [RouterLink],
  template: `
    <div class="lg-page">
      <header class="lg-hero">
        <span class="pill">Haftalık Bireysel Lig · {{ weekId }}</span>
        <h1>🏆 Haftalık XP Ligleri</h1>
        <p>Test çözerek ve oyun oynayarak XP topla; Bronz'dan Elmas'a yüksel, haftalık ilk 10'a gir!</p>
      </header>

      @if (appUser(); as u) {
        <section class="my-tier card">
          <div class="my-left">
            <span class="tier-emoji">{{ myTierInfo().emoji }}</span>
            <div>
              <strong>{{ myTierInfo().label }}</strong>
              <p>Toplam XP: <b>{{ u.xp ?? 0 }}</b></p>
            </div>
          </div>
          @if (myNextTier(); as nxt) {
            <div class="my-progress">
              <span>{{ nxt.label }} için kalan: <b>{{ Math.max(0, nxt.minTotalXp - (u.xp ?? 0)) }} XP</b></span>
              <div class="bar"><div class="fill" [style.width.%]="tierProgress()"></div></div>
            </div>
          } @else {
            <span class="max-badge">💎 Zirvedesin: Elmas Ligi!</span>
          }
          <a routerLink="/panel/kategoriler" class="btn-go">XP Kazan →</a>
        </section>
      }

      <nav class="tier-tabs" role="tablist">
        @for (t of tiers; track t.id) {
          <button type="button" [class.active]="selectedTier() === t.id" (click)="selectedTier.set(t.id)">
            <span>{{ t.emoji }}</span> {{ t.label }}
          </button>
        }
      </nav>

      <section class="card board">
        @if (entries().length === 0) {
          <div class="empty">
            <p>Bu hafta <strong>{{ activeTierInfo().label }}</strong> sıralamasında henüz kayıt yok. İlk testi çözerek liderliği kap!</p>
            <a routerLink="/panel/kategoriler" class="btn-go">İlk Testi Çöz</a>
          </div>
        } @else {
          <ol class="rank-list">
            @for (e of entries(); track e.uid; let i = $index) {
              <li [class.me]="e.uid === appUser()?.uid" [class.top3]="i < 3">
                <span class="rank">{{ i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1 }}</span>
                <div class="who">
                  <strong>{{ e.name }}</strong>
                  @if (e.grade) { <small>{{ e.grade }}. Sınıf</small> }
                </div>
                <span class="xp">{{ e.weeklyXp }} XP</span>
              </li>
            }
          </ol>
        }
      </section>
    </div>
  `,
  styles: [`
    .lg-page { max-width: 820px; margin: 0 auto; padding: 24px 16px 56px; }
    .lg-hero { text-align: center; margin-bottom: 20px; }
    .pill { display: inline-block; padding: 4px 12px; border-radius: 999px; background: #eef2ff; color: #4338ca; font-size: 13px; font-weight: 700; }
    .lg-hero h1 { margin: 8px 0 6px; font-size: 30px; }
    .lg-hero p { color: #64748b; margin: 0; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 18px; padding: 18px; box-shadow: 0 2px 10px rgba(15,23,42,0.04); }
    .my-tier { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 18px; background: linear-gradient(135deg, #fafaff 0%, #fff 100%); border-color: #c7d2fe; }
    .my-left { display: flex; align-items: center; gap: 12px; }
    .tier-emoji { font-size: 34px; }
    .my-left p { margin: 2px 0 0; font-size: 13px; color: #475569; }
    .my-progress { flex: 1; min-width: 180px; font-size: 13px; color: #334155; }
    .bar { height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden; margin-top: 6px; }
    .fill { height: 100%; background: #4f46e5; border-radius: 999px; }
    .max-badge { font-weight: 700; color: #2563eb; font-size: 14px; }
    .btn-go { background: #4f46e5; color: #fff; padding: 9px 16px; border-radius: 10px; text-decoration: none; font-weight: 700; font-size: 14px; }
    .tier-tabs { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; margin-bottom: 16px; }
    .tier-tabs button { border: 1px solid #cbd5e1; background: #fff; padding: 8px 14px; border-radius: 12px; cursor: pointer; font-weight: 700; font-size: 13px; color: #334155; display: inline-flex; align-items: center; gap: 6px; }
    .tier-tabs button.active { background: #4f46e5; border-color: #4f46e5; color: #fff; }
    .empty { text-align: center; padding: 32px 16px; color: #475569; display: flex; flex-direction: column; align-items: center; gap: 12px; }
    .rank-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
    .rank-list li { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-radius: 12px; border: 1px solid #f1f5f9; }
    .rank-list li.top3 { background: #fefce8; border-color: #fde68a; }
    .rank-list li.me { background: #eef2ff; border-color: #818cf8; }
    .rank { width: 32px; text-align: center; font-weight: 800; font-size: 16px; color: #475569; }
    .who { flex: 1; display: flex; flex-direction: column; }
    .who small { color: #64748b; font-size: 12px; }
    .xp { font-weight: 800; color: #4338ca; font-variant-numeric: tabular-nums; }
  `],
})
export class LeaguePage {
  private auth = inject(AuthService);
  private leagueSvc = inject(WeeklyLeagueService);

  readonly tiers = LEAGUE_TIERS;
  readonly weekId = isoWeekId();
  readonly Math = Math;

  appUser = toSignal(this.auth.appUser$, { initialValue: null });
  selectedTier = signal<LeagueTier>('bronze');
  private syncedInitialTier = false;

  myTierInfo = computed(() => tierMeta(tierForTotalXp(this.appUser()?.xp ?? 0)));
  myNextTier = computed(() => nextTierMeta(this.myTierInfo().id));
  activeTierInfo = computed(() => tierMeta(this.selectedTier()));

  tierProgress = computed(() => {
    const cur = this.myTierInfo();
    const nxt = this.myNextTier();
    if (!nxt) return 100;
    const xp = this.appUser()?.xp ?? 0;
    return Math.min(100, Math.max(0, Math.round(((xp - cur.minTotalXp) / (nxt.minTotalXp - cur.minTotalXp)) * 100)));
  });

  entries = toSignal(
    toObservable(this.selectedTier).pipe(
      switchMap((tier) => this.leagueSvc.leaderboard$(tier, this.weekId).pipe(catchError(() => of([] as WeeklyLeagueEntry[]))))
    ),
    { initialValue: [] as WeeklyLeagueEntry[] }
  );

  constructor() {
    effect(() => {
      const u = this.appUser();
      if (u && !this.syncedInitialTier) {
        this.syncedInitialTier = true;
        this.selectedTier.set(tierForTotalXp(u.xp ?? 0));
      }
    });
  }
}

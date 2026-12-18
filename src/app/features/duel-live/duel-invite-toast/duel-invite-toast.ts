import { Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { FriendsService } from '../../../core/services/friends';
import { isStudent } from '../../../models/user';
import { sfx } from '../../../games/sound';

/** Sitenin her yerinde: "Ali seni düelloya çağırıyor — Kabul / Reddet". */
@Component({
  selector: 'app-duel-invite-toast',
  template: `
    @if (current(); as i) {
      <div class="dit" role="alertdialog" aria-live="assertive" aria-label="Düello daveti">
        <span class="dit-emoji">⚔️</span>
        <div class="dit-text">
          <b>{{ i.fromName }}</b> seni düelloya çağırıyor
          <small>{{ i.title }}</small>
        </div>
        <div class="dit-actions">
          <button type="button" class="btn primary sm" (click)="accept(i.id, i.code)">Kabul</button>
          <button type="button" class="btn outline sm" (click)="dismiss(i.id)">Reddet</button>
        </div>
      </div>
    }
  `,
  styles: `
    .dit {
      position: fixed;
      left: 1rem;
      bottom: 1rem;
      z-index: 1000;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      max-width: min(440px, calc(100vw - 2rem));
      padding: 0.8rem 1rem;
      border-radius: 16px;
      background: #1e1b4b;
      color: #fff;
      box-shadow: 0 12px 30px rgba(30, 27, 75, 0.35);
      animation: dit-in 0.35s ease-out;
    }
    .dit-emoji { font-size: 1.8rem; }
    .dit-text { flex: 1; display: grid; line-height: 1.25; }
    .dit-text small { opacity: 0.75; }
    .dit-actions { display: flex; gap: 0.4rem; }
    .dit .btn.outline { color: #fff; border-color: rgba(255, 255, 255, 0.5); }
    @keyframes dit-in { from { transform: translateY(20px); opacity: 0; } }
  `,
})
export class DuelInviteToast {
  private auth = inject(AuthService);
  private friends = inject(FriendsService);
  private router = inject(Router);

  private user = toSignal(this.auth.appUser$, { initialValue: null });
  private url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects)
    ),
    { initialValue: this.router.url }
  );
  private invites = toSignal(
    this.auth.appUser$.pipe(switchMap((u) => (u && isStudent(u) ? this.friends.invites(u.uid) : of([])))),
    { initialValue: [] }
  );
  private hidden = signal<Set<string>>(new Set());
  private announced = new Set<string>();
  private tick = signal(Date.now());

  current = computed(() => {
    this.tick();
    const url = this.url() ?? '';
    const now = Date.now();
    const list = this.invites()
      .filter((i) => i.expiresAt > now && !this.hidden().has(i.id) && !url.startsWith(`/duello/${i.code}`))
      .sort((a, b) => b.createdAt - a.createdAt);
    const top = list[0] ?? null;
    if (top && !this.announced.has(top.id)) {
      this.announced.add(top.id);
      queueMicrotask(() => sfx.combo());
    }
    return top;
  });

  constructor() {
    setInterval(() => this.tick.set(Date.now()), 5000);
  }

  accept(id: string, code: string) {
    this.dismiss(id);
    void this.router.navigate(['/duello', code]);
  }

  dismiss(id: string) {
    this.hidden.update((s) => new Set(s).add(id));
    const u = this.user();
    if (u) void this.friends.dismissInvite(u.uid, id);
  }
}

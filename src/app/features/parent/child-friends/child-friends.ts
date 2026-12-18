import { Component, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { from, of, switchMap } from 'rxjs';
import { FriendsService } from '../../../core/services/friends';

/** Veli paneli → çocuğun arkadaşları ve son düelloları (yalnız görüntüleme). */
@Component({
  selector: 'app-child-friends',
  imports: [DatePipe],
  template: `
    @if (friends().length || history().length) {
      <h3>⚔️ Arkadaşlar ve düellolar</h3>
      @if (stats(); as s) {
        <p class="muted">
          {{ s.played }} düello · {{ s.wins }} galibiyet · {{ s.losses }} mağlubiyet
          @if (s.answered) { · %{{ pct(s.correct, s.answered) }} doğru }
        </p>
      }
      @if (friends().length) {
        <p class="friends">
          @for (f of friends(); track f.uid) {
            <span class="chip" [title]="'Arkadaş: ' + (f.since | date: 'd MMM y')">
              {{ f.name }}
              @if (f.wins || f.losses || f.draws) { <small> {{ f.wins }}-{{ f.losses }}</small> }
            </span>
          }
        </p>
      } @else {
        <p class="muted">{{ childName() }} henüz arkadaş eklemedi.</p>
      }
      @if (history().length) {
        <ul class="duels">
          @for (h of history(); track h.matchId) {
            <li>
              <span class="res" [class.win]="h.outcome === 'win'" [class.loss]="h.outcome === 'loss'">
                {{ h.outcome === 'win' ? 'Kazandı' : h.outcome === 'loss' ? 'Kaybetti' : 'Berabere' }}
              </span>
              <span>{{ h.title }}</span>
              <small class="muted">
                {{ h.myCorrect }}/{{ h.total }} doğru
                @if (others(h); as o) { · {{ o }} }
                · {{ h.at | date: 'd MMM HH:mm' }}
              </small>
            </li>
          }
        </ul>
      }
      <p class="muted small">Arkadaşlık yalnız arkadaş koduyla ve iki tarafın onayıyla kurulur; düellolarda mesajlaşma yoktur.</p>
    }
  `,
  styles: `
    .friends { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
    .chip { padding: 3px 10px; border-radius: 999px; background: var(--surface-2, #f1f3f8); font-size: 13px; }
    .duels { list-style: none; padding: 0; margin: 8px 0; display: grid; gap: 6px; }
    .duels li { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: baseline; }
    .res { font-size: 12px; font-weight: 700; padding: 1px 8px; border-radius: 6px; background: #eef0f4; }
    .res.win { background: #dcfce7; color: #166534; }
    .res.loss { background: #fee2e2; color: #991b1b; }
    .small { font-size: 12px; }
  `,
})
export class ChildFriends {
  private friendsSvc = inject(FriendsService);
  childUid = input.required<string>();
  childName = input('');

  private uid$ = toObservable(this.childUid);
  friends = toSignal(this.uid$.pipe(switchMap((u) => (u ? this.friendsSvc.friends(u) : of([])))), { initialValue: [] });
  history = toSignal(this.uid$.pipe(switchMap((u) => (u ? this.friendsSvc.history(u, 5) : of([])))), { initialValue: [] });
  stats = toSignal(
    this.uid$.pipe(switchMap((u) => (u ? from(this.friendsSvc.stats([u]).then((s) => s[0] ?? null)) : of(null)))),
    { initialValue: null },
  );

  pct(a: number, b: number): number {
    return b ? Math.round((a / b) * 100) : 0;
  }

  others(h: { players: { uid: string; name: string }[] }): string {
    const names = h.players.filter((p) => p.uid !== this.childUid()).map((p) => p.name);
    if (!names.length) return '';
    return names.length === 1 ? `rakip: ${names[0]}` : `${names.length} rakip`;
  }
}

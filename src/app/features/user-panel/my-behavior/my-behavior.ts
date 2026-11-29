import { Component, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { combineLatest, map, of, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { ClassroomService } from '../../../core/services/classroom';
import { FamilyService } from '../../../core/services/family';
import { behaviorTotals, startOfWeek } from '../../../core/behavior';
import { BehaviorEvent } from '../../../models/family';

/** Öğrenci paneli: öğretmenimden gelen davranış puanları (sadece sınıfı olanlarda). */
@Component({
  selector: 'app-my-behavior',
  imports: [DatePipe],
  template: `
    @if (events().length) {
      <section class="card mb">
        <div class="mb-head">
          <h2>⭐ Öğretmenimden puanlar</h2>
          <span class="net" [class.neg]="week().net < 0">Bu hafta {{ week().net > 0 ? '+' : '' }}{{ week().net }}</span>
        </div>
        <ul>
          @for (e of events().slice(0, 6); track e.id) {
            <li [class.neg]="e.points < 0">
              <span class="emo">{{ e.emoji }}</span>
              <span class="lbl">{{ e.label }} @if (e.note) { <small>· {{ e.note }}</small> }</span>
              <b>{{ e.points > 0 ? '+' : '' }}{{ e.points }}</b>
              <small class="d">{{ e.createdAt | date: 'd MMM' }}</small>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    .mb { padding: 16px; }
    .mb-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .mb-head h2 { margin: 0; font-size: 1.05rem; }
    .net { font-weight: 800; color: #16a34a; }
    .net.neg { color: #dc2626; }
    ul { list-style: none; padding: 0; margin: 10px 0 0; display: flex; flex-direction: column; gap: 6px; }
    li { display: flex; align-items: center; gap: 8px; }
    .lbl { flex: 1; }
    .lbl small, .d { color: var(--text-muted, #64748b); }
    li b { color: #16a34a; }
    li.neg b { color: #dc2626; }
    .emo { font-size: 1.2rem; }
  `,
})
export class MyBehavior {
  private auth = inject(AuthService);
  private classroom = inject(ClassroomService);
  private family = inject(FamilyService);

  events = toSignal(
    this.auth.appUser$.pipe(
      switchMap((u) => (u ? this.classroom.studentClasses(u).pipe(map((cs) => ({ u, cs }))) : of(null))),
      tap((x) => x?.cs.forEach((c) => this.family.ensureClassInfo(c))),
      switchMap((x) =>
        x && x.cs.length
          ? combineLatest(x.cs.map((c) => this.family.studentBehavior(c.id, x.u.uid))).pipe(
              map((groups) => groups.flat().sort((a, b) => b.createdAt - a.createdAt))
            )
          : of([] as BehaviorEvent[])
      )
    ),
    { initialValue: [] as BehaviorEvent[] }
  );
  private weekStart = startOfWeek();
  week = computed(() => behaviorTotals(this.events().filter((e) => e.createdAt >= this.weekStart)));
}

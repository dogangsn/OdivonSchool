import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { combineLatest, map, of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { FamilyService } from '../../../core/services/family';
import { FAMILY_MESSAGE_MAX, behaviorTotals, isUnread, startOfWeek, topSkills } from '../../../core/behavior';
import { BehaviorEvent, ClassInfo, FamilyMessage, FamilyThread } from '../../../models/family';
import { CalendarService } from '../../../core/services/calendar';
import { CalItem, KIND_EMOJI, calItems, localDay, upcoming } from '../../../core/calendar';

interface ClassView {
  id: string;
  info: ClassInfo | null;
  events: BehaviorEvent[];
  thread: FamilyThread | null;
  upcoming: CalItem[];
}

/** Veli paneli → çocuğun okul kartı: davranış puanları ve öğretmenle mesajlaşma. */
@Component({
  selector: 'app-child-school',
  imports: [DatePipe, FormsModule],
  template: `
    @if (views().length) {
      <h3>🏫 Okul ve öğretmen</h3>
      @for (v of views(); track v.id) {
        <div class="school">
          <div class="s-head">
            <div>
              <b>{{ v.info?.name || 'Sınıf' }}</b>
              @if (v.info?.teacherName) { <small> · {{ v.info?.teacherName }}</small> }
            </div>
            <button type="button" class="btn sm outline" (click)="toggleChat(v.id)">
              💬 Öğretmene yaz
              @if (unread(v)) { <span class="dot" aria-label="Yeni mesaj"></span> }
            </button>
          </div>
          @if (v.upcoming.length) {
            <div class="up">
              <b>📅 Yaklaşanlar</b>
              @for (i of v.upcoming.slice(0, 5); track i.id) {
                <span class="up-i">{{ emoji[i.kind] }} <small>{{ dayLabel(i.date) }}{{ i.time ? ' ' + i.time : '' }}</small> {{ i.title }}</span>
              }
            </div>
          }
          @let w = week(v);
          <div class="b-row">
            <span class="b-kpi plus">+{{ w.plus }}</span>
            <span class="b-kpi minus">−{{ w.minus }}</span>
            <span class="muted">bu hafta davranış puanı</span>
          </div>
          @if (top(v).length) {
            <p class="top">
              @for (t of top(v); track t.label) {
                <span class="chip" [class.neg]="!t.positive">{{ t.emoji }} {{ t.label }} ×{{ t.count }}</span>
              }
            </p>
          }
          @for (e of v.events.slice(0, 4); track e.id) {
            @if (e.note) { <p class="note">{{ e.emoji }} „{{ e.note }}" <small class="muted">{{ e.createdAt | date: 'd MMM' }}</small></p> }
          }

          @if (openChat() === v.id) {
            <div class="chat">
              @if (!messages().length) { <p class="muted">Öğretmene ilk mesajı siz yazabilirsiniz.</p> }
              @for (m of messages(); track m.id) {
                <div class="msg" [class.mine]="m.from === 'parent'">
                  <p>{{ m.text }}</p>
                  <small>{{ m.senderName }} · {{ m.createdAt | date: 'd MMM HH:mm' }}</small>
                </div>
              }
              <form class="compose" (submit)="$event.preventDefault(); send(v)">
                <textarea name="d" [(ngModel)]="draft" [maxlength]="max" rows="2" placeholder="Mesajınız…"></textarea>
                <button type="submit" class="btn primary sm" [disabled]="sending() || !draft.trim()">Gönder</button>
              </form>
              @if (error()) { <div class="t-alert danger">{{ error() }}</div> }
            </div>
          }
        </div>
      }
    }
  `,
  styles: `
    .up { display: flex; flex-direction: column; gap: 2px; margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--primary-light, #eef2ff); font-size: 0.88rem; }
    .up small { color: var(--text-muted, #64748b); }
    .school { border: 1px solid var(--border, #e2e8f0); border-radius: 12px; padding: 12px; margin-bottom: 10px; }
    .s-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .b-row { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
    .b-kpi { font-weight: 800; padding: 2px 8px; border-radius: 999px; }
    .b-kpi.plus { color: #15803d; background: rgba(34, 197, 94, 0.12); }
    .b-kpi.minus { color: #b91c1c; background: rgba(239, 68, 68, 0.1); }
    .muted { color: var(--text-muted, #64748b); font-size: 0.85rem; }
    .top { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 0; }
    .chip { font-size: 0.8rem; padding: 2px 8px; border-radius: 999px; background: rgba(34, 197, 94, 0.12); }
    .chip.neg { background: rgba(239, 68, 68, 0.1); }
    .note { margin: 6px 0 0; font-size: 0.9rem; }
    .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #ef4444; margin-left: 4px; }
    .chat { margin-top: 10px; display: flex; flex-direction: column; gap: 8px; max-height: 420px; overflow-y: auto; }
    .msg { max-width: 85%; align-self: flex-start; background: var(--surface-2, #f1f5f9); padding: 8px 10px; border-radius: 12px; }
    .msg.mine { align-self: flex-end; background: rgba(99, 102, 241, 0.12); }
    .msg p { margin: 0 0 2px; white-space: pre-wrap; }
    .msg small { color: var(--text-muted, #64748b); font-size: 0.7rem; }
    .compose { display: flex; gap: 8px; align-items: flex-end; }
    .compose textarea { flex: 1; padding: 8px; border-radius: 8px; border: 1px solid var(--border, #e2e8f0); background: transparent; color: inherit; font: inherit; }
  `,
})
export class ChildSchool {
  private auth = inject(AuthService);
  private family = inject(FamilyService);
  private calendar = inject(CalendarService);
  readonly emoji = KIND_EMOJI;

  childUid = input.required<string>();
  childName = input('');
  classIds = input<string[]>([]);

  readonly max = FAMILY_MESSAGE_MAX;
  private weekStart = startOfWeek();
  user = toSignal(this.auth.appUser$, { initialValue: null });

  views = toSignal(
    toObservable(computed(() => ({ uid: this.childUid(), ids: this.classIds() }))).pipe(
      switchMap(({ uid, ids }) =>
        ids.length
          ? combineLatest(
              ids.slice(0, 10).map((id) =>
                combineLatest([this.family.classInfo(id), this.family.studentBehavior(id, uid), this.family.thread(id, uid), this.calendar.events(id)]).pipe(
                  map(([info, events, thread, cal]): ClassView => ({ id, info, events, thread, upcoming: upcoming(calItems(cal, [], id), localDay(new Date()), 30) }))
                )
              )
            )
          : of([] as ClassView[])
      )
    ),
    { initialValue: [] as ClassView[] }
  );

  dayLabel(date: string) {
    return new Date(date + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', weekday: 'short' });
  }

  openChat = signal<string | null>(null);
  messages = toSignal(
    toObservable(this.openChat).pipe(switchMap((id) => (id ? this.family.messages(id, this.childUid()) : of([])))),
    { initialValue: [] as FamilyMessage[] }
  );
  draft = '';
  sending = signal(false);
  error = signal<string | null>(null);

  constructor() {
    effect(() => {
      const id = this.openChat();
      const v = this.views().find((x) => x.id === id);
      if (v?.thread) untracked(() => this.family.markSeen(v.id, v.thread!, 'parent'));
    });
  }

  week(v: ClassView) {
    return behaviorTotals(v.events.filter((e) => e.createdAt >= this.weekStart));
  }
  top(v: ClassView) {
    return topSkills(v.events.filter((e) => e.createdAt >= this.weekStart));
  }
  unread(v: ClassView) {
    return isUnread(v.thread, 'parent');
  }
  toggleChat(id: string) {
    this.error.set(null);
    this.openChat.update((cur) => (cur === id ? null : id));
  }
  async send(v: ClassView) {
    const u = this.user();
    if (!u || !this.draft.trim()) return;
    this.sending.set(true);
    this.error.set(null);
    try {
      await this.family.send(v.id, { uid: this.childUid(), name: this.childName() }, u, 'parent', this.draft, v.thread);
      this.draft = '';
    } catch {
      this.error.set('Mesaj gönderilemedi. Çocuğunuz bu sınıftan ayrılmış olabilir.');
    } finally {
      this.sending.set(false);
    }
  }
}

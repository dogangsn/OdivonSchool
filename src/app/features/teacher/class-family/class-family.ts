import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { FamilyService } from '../../../core/services/family';
import { BEHAVIOR_SKILLS, BehaviorSkill, FAMILY_MESSAGE_MAX, isUnread, startOfWeek, totalsByStudent } from '../../../core/behavior';
import { ClassMember, Classroom } from '../../../models/classroom';
import { BehaviorEvent, FamilyMessage, FamilyThread } from '../../../models/family';

/** Öğretmen → sınıf detayı → "Davranış & Veli" sekmesi. */
@Component({
  selector: 'app-class-family',
  imports: [DatePipe, FormsModule],
  templateUrl: './class-family.html',
  styleUrl: './class-family.scss',
})
export class ClassFamily {
  private auth = inject(AuthService);
  private family = inject(FamilyService);

  classroom = input.required<Classroom>();
  members = input<ClassMember[]>([]);

  readonly skills = BEHAVIOR_SKILLS;
  readonly positive = BEHAVIOR_SKILLS.filter((s) => s.points > 0);
  readonly negative = BEHAVIOR_SKILLS.filter((s) => s.points < 0);
  readonly messageMax = FAMILY_MESSAGE_MAX;

  user = toSignal(this.auth.appUser$, { initialValue: null });
  private cid$ = toObservable(computed(() => this.classroom().id));
  events = toSignal(this.cid$.pipe(switchMap((id) => this.family.classBehavior(id))), { initialValue: [] as BehaviorEvent[] });
  threads = toSignal(this.cid$.pipe(switchMap((id) => this.family.threads(id))), { initialValue: [] as FamilyThread[] });

  weekStart = startOfWeek();
  weekTotals = computed(() => totalsByStudent(this.events(), this.weekStart));
  allTotals = computed(() => totalsByStudent(this.events()));
  threadBy = computed(() => new Map(this.threads().map((t) => [t.studentUid, t])));
  unreadCount = computed(() => this.threads().filter((t) => isUnread(t, 'teacher')).length);
  sortedMembers = computed(() => [...this.members()].sort((a, b) => (a.displayName || '').localeCompare(b.displayName || '', 'tr')));

  selected = signal<Set<string>>(new Set());
  note = '';
  busy = signal(false);
  notice = signal<string | null>(null);
  error = signal<string | null>(null);

  chatWith = signal<ClassMember | null>(null);
  draft = '';
  sending = signal(false);
  chatMessages = toSignal(
    toObservable(this.chatWith).pipe(switchMap((m) => (m ? this.family.messages(this.classroom().id, m.uid) : of([])))),
    { initialValue: [] as FamilyMessage[] }
  );
  chatThread = computed(() => {
    const m = this.chatWith();
    return m ? this.threadBy().get(m.uid) ?? null : null;
  });

  constructor() {
    effect(() => {
      const c = this.classroom();
      untracked(() => this.family.ensureClassInfo(c));
    });
    effect(() => {
      const t = this.chatThread();
      if (t) untracked(() => this.family.markSeen(this.classroom().id, t, 'teacher'));
    });
  }

  isSel(uid: string) {
    return this.selected().has(uid);
  }
  toggle(uid: string) {
    this.selected.update((s) => {
      const n = new Set(s);
      n.has(uid) ? n.delete(uid) : n.add(uid);
      return n;
    });
  }
  selectAll() {
    const all = this.members().length === this.selected().size;
    this.selected.set(all ? new Set() : new Set(this.members().map((m) => m.uid)));
  }
  unread(uid: string) {
    return isUnread(this.threadBy().get(uid), 'teacher');
  }
  recentFor(uid: string): BehaviorEvent[] {
    return this.events().filter((e) => e.studentUid === uid).slice(0, 5);
  }

  async give(skill: BehaviorSkill) {
    const u = this.user();
    const picked = this.members().filter((m) => this.selected().has(m.uid));
    if (!u || !picked.length) {
      this.error.set('Önce bir veya daha fazla öğrenci seçin.');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.family.give(this.classroom(), u, picked, skill, this.note);
      this.notice.set(`${skill.emoji} ${skill.label} (${skill.points > 0 ? '+' : ''}${skill.points}) → ${picked.length} öğrenci`);
      this.note = '';
      this.selected.set(new Set());
      setTimeout(() => this.notice.set(null), 3000);
    } catch {
      this.error.set('Puan verilemedi. Bağlantınızı kontrol edin.');
    } finally {
      this.busy.set(false);
    }
  }

  async undo(e: BehaviorEvent) {
    try {
      await this.family.removeBehavior(this.classroom().id, e.id);
    } catch {
      this.error.set('Silinemedi.');
    }
  }

  openChat(m: ClassMember) {
    this.draft = '';
    this.chatWith.set(m);
  }

  async send() {
    const u = this.user();
    const m = this.chatWith();
    if (!u || !m || !this.draft.trim()) return;
    this.sending.set(true);
    try {
      await this.family.send(this.classroom().id, { uid: m.uid, name: m.displayName }, u, 'teacher', this.draft, this.chatThread());
      this.draft = '';
    } catch {
      this.error.set('Mesaj gönderilemedi.');
    } finally {
      this.sending.set(false);
    }
  }
}

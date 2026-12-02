import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { ClassroomService } from '../../../core/services/classroom';
import { TimetableService } from '../../../core/services/timetable';
import {
  Bell, DAY_NAMES, Lesson, MAX_SLOTS, Timetable, isoDay, makeBells, nowInfo, planKey, validBells, weeklyCounts,
} from '../../../core/timetable';

type View = 'hafta' | 'zil' | 'plan';

export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** /ogretmen/ders-programi: zil saatleri, haftalık çizelge, şu anki ders ve günlük plan notları. */
@Component({
  selector: 'app-teacher-timetable',
  imports: [FormsModule, RouterLink],
  templateUrl: './teacher-timetable.html',
  styleUrl: './teacher-timetable.scss',
})
export class TeacherTimetable {
  private auth = inject(AuthService);
  private classroom = inject(ClassroomService);
  private service = inject(TimetableService);

  readonly dayNames = DAY_NAMES;
  readonly maxSlots = MAX_SLOTS;

  user = toSignal(this.auth.appUser$, { initialValue: null });
  classes = toSignal(
    this.auth.appUser$.pipe(switchMap((u) => (u ? this.classroom.myClasses(u.uid) : of([])))),
    { initialValue: [] }
  );
  private remote = toSignal(
    this.auth.appUser$.pipe(switchMap((u) => (u ? this.service.get(u.uid) : of(null))))
  );

  t = signal<Timetable | null>(null);
  dirty = signal(false);
  busy = signal(false);
  error = signal<string | null>(null);
  notice = signal<string | null>(null);
  view = signal<View>('hafta');
  saturday = signal(false);

  // Bell generator
  genCount = 8;
  genStart = '08:30';
  genLesson = 40;
  genRest = 10;
  genLunchAfter = 0;
  genLunch = 40;

  // Cell editor
  cell = signal<{ day: number; slot: number } | null>(null);
  edClass = '';
  edLabel = '';
  edSubject = '';

  // Daily plan
  planDate = signal(localDate());

  private tick = signal(Date.now());

  days = computed(() => (this.saturday() || this.hasDay(6) ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5]));
  slots = computed(() => (this.t()?.bells ?? []).map((_, i) => i));
  bellErrors = computed(() => validBells(this.t()?.bells ?? []));
  counts = computed(() => (this.t() ? weeklyCounts(this.t()!) : []));
  total = computed(() => this.counts().reduce((s, c) => s + c.count, 0));
  now = computed(() => {
    this.tick();
    const t = this.t();
    return t ? nowInfo(t, new Date()) : null;
  });
  planDay = computed(() => {
    const d = new Date(this.planDate() + 'T12:00:00');
    return Number.isNaN(d.getTime()) ? 1 : isoDay(d);
  });
  planRows = computed(() => {
    const t = this.t();
    if (!t) return [];
    const day = t.week[String(this.planDay())] ?? {};
    return t.bells
      .map((b, i) => ({ slot: i, bell: b, lesson: day[String(i)] ?? null, note: t.plans[planKey(this.planDate(), i)] ?? '' }))
      .filter((r) => r.lesson);
  });

  constructor() {
    effect(() => {
      const r = this.remote();
      if (r && !this.dirty()) this.t.set(structuredClone(r));
    });
    const id = setInterval(() => this.tick.set(Date.now()), 30000);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }

  private hasDay(d: number) {
    return Object.keys(this.t()?.week[String(d)] ?? {}).length > 0;
  }

  private change(fn: (t: Timetable) => void) {
    const t = structuredClone(this.t()!);
    fn(t);
    this.t.set(t);
    this.dirty.set(true);
    this.notice.set(null);
  }

  lessonAt(day: number, slot: number): Lesson | null {
    return this.t()?.week[String(day)]?.[String(slot)] ?? null;
  }

  isNow(day: number, slot: number) {
    const n = this.now();
    return !!n && n.state === 'ders' && n.slot === slot && isoDay(new Date()) === day;
  }

  openCell(day: number, slot: number) {
    const l = this.lessonAt(day, slot);
    this.edClass = l?.classId ?? '';
    this.edLabel = l?.label ?? '';
    this.edSubject = l?.subject ?? '';
    this.cell.set({ day, slot });
  }

  pickClass(id: string) {
    this.edClass = id;
    const c = this.classes().find((x) => x.id === id);
    if (c) this.edLabel = c.name;
  }

  saveCell() {
    const c = this.cell();
    if (!c) return;
    const label = this.edLabel.trim().slice(0, 40);
    this.change((t) => {
      const day = { ...(t.week[String(c.day)] ?? {}) };
      if (!label && !this.edSubject.trim()) delete day[String(c.slot)];
      else day[String(c.slot)] = { classId: this.edClass, label: label || 'Ders', subject: this.edSubject.trim().slice(0, 40) };
      if (Object.keys(day).length) t.week[String(c.day)] = day;
      else delete t.week[String(c.day)];
    });
    this.cell.set(null);
  }

  clearCell() {
    this.edLabel = '';
    this.edSubject = '';
    this.edClass = '';
    this.saveCell();
  }

  /** Copies the open cell's lesson to the same slot on every weekday. */
  fillRow() {
    const c = this.cell();
    if (!c) return;
    this.saveCell();
    const l = this.lessonAt(c.day, c.slot);
    if (!l) return;
    this.change((t) => {
      for (const d of [1, 2, 3, 4, 5]) t.week[String(d)] = { ...(t.week[String(d)] ?? {}), [String(c.slot)]: { ...l } };
    });
  }

  generateBells() {
    const bells = makeBells(this.genCount, this.genStart, +this.genLesson, +this.genRest, +this.genLunchAfter, +this.genLunch);
    this.change((t) => {
      t.bells = bells;
      for (const k of Object.keys(t.week)) {
        t.week[k] = Object.fromEntries(Object.entries(t.week[k]).filter(([s]) => +s < bells.length));
        if (!Object.keys(t.week[k]).length) delete t.week[k];
      }
    });
  }

  setBell(i: number, key: keyof Bell, v: string) {
    this.change((t) => (t.bells[i] = { ...t.bells[i], [key]: v }));
  }

  addBell() {
    const b = this.t()!.bells;
    if (b.length >= MAX_SLOTS) return;
    const last = b[b.length - 1];
    let start = '08:30';
    if (last) {
      const [h, m] = last.end.split(':').map(Number);
      const st = h * 60 + m + 10;
      start = `${String(Math.floor(st / 60) % 24).padStart(2, '0')}:${String(st % 60).padStart(2, '0')}`;
    }
    const next = makeBells(1, start, 40)[0];
    this.change((t) => t.bells.push(next));
  }

  removeBell() {
    this.change((t) => {
      const last = t.bells.length - 1;
      t.bells.pop();
      for (const k of Object.keys(t.week)) delete t.week[k][String(last)];
    });
  }

  setNote(slot: number, v: string) {
    this.change((t) => {
      const k = planKey(this.planDate(), slot);
      if (v.trim()) t.plans[k] = v.slice(0, 1000);
      else delete t.plans[k];
    });
  }

  shiftDate(days: number) {
    const d = new Date(this.planDate() + 'T12:00:00');
    d.setDate(d.getDate() + days);
    this.planDate.set(localDate(d));
  }

  async save() {
    const u = this.user();
    const t = this.t();
    if (!u || !t) return;
    if (this.bellErrors().length) {
      this.error.set('Zil saatlerini düzeltin: ' + this.bellErrors()[0]);
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.service.save(u.uid, t);
      this.dirty.set(false);
      this.notice.set('Ders programı kaydedildi.');
    } catch (e: any) {
      console.error('[TeacherTimetable] save failed', e);
      this.error.set(e?.code === 'permission-denied' ? 'Kaydetme yetkiniz yok.' : 'Kaydedilemedi, tekrar deneyin.');
    } finally {
      this.busy.set(false);
    }
  }

  print() {
    window.print();
  }
}

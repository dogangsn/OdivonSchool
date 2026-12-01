import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { switchMap } from 'rxjs';
import { AttendanceService } from '../../../core/services/attendance';
import {
  AttendanceDay,
  MARKS,
  Mark,
  SEAT_MAX,
  attendanceCsv,
  attendanceSummary,
  dateKey,
  fillSeats,
  normalizeSeats,
  seatKey,
  shuffled,
} from '../../../core/attendance';
import { ClassMember, Classroom } from '../../../models/classroom';

/** Öğretmen → sınıf detayı → "Yoklama & Oturma" sekmesi. */
@Component({
  selector: 'app-class-attendance',
  imports: [FormsModule],
  templateUrl: './class-attendance.html',
  styleUrl: './class-attendance.scss',
})
export class ClassAttendance {
  private svc = inject(AttendanceService);

  classroom = input.required<Classroom>();
  members = input<ClassMember[]>([]);

  readonly marks = MARKS;
  readonly seatMax = Array.from({ length: SEAT_MAX }, (_, i) => i + 1);
  view = signal<'yoklama' | 'oturma' | 'ozet'>('yoklama');

  private cid$ = toObservable(computed(() => this.classroom().id));
  days = toSignal(this.cid$.pipe(switchMap((id) => this.svc.days(id))), { initialValue: [] as AttendanceDay[] });
  plan = toSignal(this.cid$.pipe(switchMap((id) => this.svc.seating(id))), { initialValue: null });

  sorted = computed(() => [...this.members()].sort((a, b) => (a.displayName || '').localeCompare(b.displayName || '', 'tr')));
  nameOf = computed(() => new Map(this.members().map((m) => [m.uid, m.displayName || 'Öğrenci'])));

  // ---------------------------------------------------------------- yoklama
  date = signal(dateKey());
  draft = signal<Record<string, Mark>>({});
  dirty = signal(false);
  busy = signal(false);
  notice = signal<string | null>(null);
  error = signal<string | null>(null);
  savedDay = computed(() => this.days().find((d) => d.date === this.date()) ?? null);
  counts = computed(() => {
    const c: Record<Mark, number> = { var: 0, yok: 0, gec: 0, izinli: 0 };
    for (const v of Object.values(this.draft())) c[v]++;
    return c;
  });
  absentNames = computed(() =>
    this.sorted()
      .filter((m) => this.draft()[m.uid] === 'yok')
      .map((m) => m.displayName)
      .join(', ')
  );

  constructor() {
    // Load the saved day when the date or the saved docs change (unless the teacher is mid-edit).
    effect(() => {
      const saved = this.savedDay();
      this.date();
      untracked(() => {
        if (this.dirty()) return;
        this.draft.set({ ...(saved?.marks ?? {}) });
      });
    });
  }

  pickDate(v: string) {
    if (this.dirty() && !confirm('Kaydedilmemiş yoklama var. Yine de tarihi değiştirelim mi?')) return;
    this.dirty.set(false);
    this.date.set(v || dateKey());
  }

  set(uid: string, mark: Mark) {
    this.draft.update((d) => ({ ...d, [uid]: mark }));
    this.dirty.set(true);
    this.notice.set(null);
  }

  allPresent() {
    const d: Record<string, Mark> = { ...this.draft() };
    for (const m of this.members()) if (!d[m.uid]) d[m.uid] = 'var';
    this.draft.set(d);
    this.dirty.set(true);
  }

  async saveDay() {
    this.busy.set(true);
    this.error.set(null);
    try {
      const ids = new Set(this.members().map((m) => m.uid));
      const marks = Object.fromEntries(Object.entries(this.draft()).filter(([uid]) => ids.has(uid)));
      await this.svc.saveDay(this.classroom().id, this.date(), marks);
      this.dirty.set(false);
      this.notice.set(`${this.date().split('-').reverse().join('.')} yoklaması kaydedildi.`);
    } catch (err: any) {
      this.error.set(`Kaydedilemedi: ${err?.message ?? err}`);
    } finally {
      this.busy.set(false);
    }
  }

  // ------------------------------------------------------------------ özet
  summary = computed(() => attendanceSummary(this.members(), this.days()));

  downloadCsv() {
    const blob = new Blob([attendanceCsv(this.members(), this.days())], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const name = this.classroom().name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'sinif';
    a.href = url;
    a.download = `${name}-yoklama-${dateKey()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------------------------------------------------------------- oturma
  rows = signal(5);
  cols = signal(6);
  seats = signal<Record<string, string>>({});
  picked = signal<string | null>(null); // uid or seat key "s:<r-c>"
  seatDirty = signal(false);

  private seatSync = effect(() => {
    const p = this.plan();
    const ids = new Set(this.members().map((m) => m.uid));
    untracked(() => {
      if (this.seatDirty()) return;
      if (p) {
        this.rows.set(p.rows);
        this.cols.set(p.cols);
        this.seats.set(normalizeSeats(p, ids));
      }
    });
  });

  grid = computed(() =>
    Array.from({ length: this.rows() }, (_, r) => Array.from({ length: this.cols() }, (_, c) => seatKey(r, c)))
  );
  seatedIds = computed(() => new Set(Object.values(this.seats())));
  unseated = computed(() => this.sorted().filter((m) => !this.seatedIds().has(m.uid)));
  capacityShort = computed(() => this.members().length > this.rows() * this.cols());

  setSize(rows: number, cols: number) {
    this.rows.set(rows);
    this.cols.set(cols);
    const ids = new Set(this.members().map((m) => m.uid));
    this.seats.set(normalizeSeats({ rows, cols, seats: this.seats() }, ids));
    this.seatDirty.set(true);
  }

  pickStudent(uid: string) {
    this.picked.set(this.picked() === uid ? null : uid);
  }

  clickSeat(key: string) {
    const p = this.picked();
    const seats = { ...this.seats() };
    const here = seats[key];
    if (!p) {
      if (here) this.picked.set(`s:${key}`);
      return;
    }
    if (p.startsWith('s:')) {
      // move/swap between seats
      const from = p.slice(2);
      const mover = seats[from];
      if (from !== key) {
        if (here) seats[from] = here;
        else delete seats[from];
        seats[key] = mover;
      }
    } else {
      for (const [k, v] of Object.entries(seats)) if (v === p) delete seats[k];
      seats[key] = p;
    }
    this.seats.set(seats);
    this.picked.set(null);
    this.seatDirty.set(true);
  }

  unseat() {
    const p = this.picked();
    if (!p?.startsWith('s:')) return;
    const seats = { ...this.seats() };
    delete seats[p.slice(2)];
    this.seats.set(seats);
    this.picked.set(null);
    this.seatDirty.set(true);
  }

  arrange(how: 'abc' | 'random' | 'clear') {
    const uids = this.sorted().map((m) => m.uid);
    this.seats.set(how === 'clear' ? {} : fillSeats(how === 'random' ? shuffled(uids) : uids, this.rows(), this.cols()));
    this.picked.set(null);
    this.seatDirty.set(true);
  }

  async saveSeating() {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.svc.saveSeating(this.classroom().id, { rows: this.rows(), cols: this.cols(), seats: this.seats() });
      this.seatDirty.set(false);
      this.notice.set('Oturma planı kaydedildi.');
    } catch (err: any) {
      this.error.set(`Kaydedilemedi: ${err?.message ?? err}`);
    } finally {
      this.busy.set(false);
    }
  }

  /** In the seating view, a tap on a seat while taking yoklama marks the student absent/present. */
  markFromSeat(key: string) {
    const uid = this.seats()[key];
    if (!uid) return;
    this.set(uid, this.draft()[uid] === 'yok' ? 'var' : 'yok');
  }

  print() {
    window.print();
  }
}

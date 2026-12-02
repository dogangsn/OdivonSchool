import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { Announcement, CalendarService } from '../../../core/services/calendar';
import {
  ANNOUNCE_MAX, CalItem, ClassEvent, EVENT_KINDS, EventKind, KIND_EMOJI, byDay, calItems, localDay, monthGrid, toIcs, upcoming, validEvent,
} from '../../../core/calendar';
import { Assignment, ClassMember, Classroom } from '../../../models/classroom';

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

/** Öğretmen → sınıf → "Takvim": sınav/etkinlik takvimi ve tüm velilere toplu duyuru. */
@Component({
  selector: 'app-class-calendar',
  imports: [FormsModule],
  templateUrl: './class-calendar.html',
  styleUrl: './class-calendar.scss',
})
export class ClassCalendar {
  private svc = inject(CalendarService);
  private user = toSignal(inject(AuthService).appUser$, { initialValue: null });

  classroom = input.required<Classroom>();
  members = input<ClassMember[]>([]);
  assignments = input<Assignment[]>([]);

  readonly kinds = EVENT_KINDS;
  readonly emoji = KIND_EMOJI;
  readonly weekdays = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
  readonly months = MONTHS;
  readonly announceMax = ANNOUNCE_MAX;
  readonly today = localDay(new Date());

  private cid$ = toObservable(computed(() => this.classroom().id));
  events = toSignal(this.cid$.pipe(switchMap((id) => this.svc.events(id))), { initialValue: [] as ClassEvent[] });
  log = toSignal(this.cid$.pipe(switchMap((id) => this.svc.announcements(id))), { initialValue: [] as Announcement[] });

  ym = signal({ y: new Date().getFullYear(), m: new Date().getMonth() });
  weeks = computed(() => monthGrid(this.ym().y, this.ym().m));
  items = computed(() => calItems(this.events(), this.assignments(), this.classroom().id));
  days = computed(() => byDay(this.items()));
  next = computed(() => upcoming(this.items(), this.today, 45));

  // event form
  editing = signal<string | null>(null); // event id, '' = new
  fTitle = '';
  fDate = this.today;
  fTime = '';
  fKind: EventKind = 'sinav';
  fNote = '';
  fNotify = true;

  // announcement
  aText = '';
  aParents = true;
  aStudents = true;

  busy = signal(false);
  error = signal<string | null>(null);
  notice = signal<string | null>(null);

  shift(d: number) {
    const { y, m } = this.ym();
    const t = new Date(y, m + d, 1);
    this.ym.set({ y: t.getFullYear(), m: t.getMonth() });
  }

  goToday() {
    const t = new Date();
    this.ym.set({ y: t.getFullYear(), m: t.getMonth() });
  }

  newOn(date: string) {
    this.editing.set('');
    this.fTitle = '';
    this.fDate = date;
    this.fTime = '';
    this.fKind = 'sinav';
    this.fNote = '';
    this.fNotify = true;
    this.error.set(null);
  }

  edit(i: CalItem) {
    if (i.kind === 'odev') return;
    const e = this.events().find((x) => x.id === i.id);
    if (!e) return;
    this.editing.set(e.id);
    this.fTitle = e.title;
    this.fDate = e.date;
    this.fTime = e.time;
    this.fKind = e.kind;
    this.fNote = e.note;
    this.fNotify = false;
    this.error.set(null);
  }

  private when(date: string, time: string) {
    const d = new Date(date + 'T12:00:00');
    const s = d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
    return time ? `${s} saat ${time}` : s;
  }

  async saveEvent() {
    const err = validEvent({ title: this.fTitle, date: this.fDate, time: this.fTime });
    if (err) return this.error.set(err);
    const u = this.user();
    if (!u) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const id = this.editing() || undefined;
      await this.svc.save(this.classroom().id, { title: this.fTitle, date: this.fDate, time: this.fTime, kind: this.fKind, note: this.fNote }, id);
      let msg = 'Takvime eklendi.';
      if (this.fNotify) {
        const label = EVENT_KINDS.find((k) => k.id === this.fKind)?.label ?? '';
        const text = `${this.when(this.fDate, this.fTime)}: ${this.fTitle.trim()}${label && !this.fTitle.toLocaleLowerCase('tr').includes(label.toLocaleLowerCase('tr')) ? ` (${label})` : ''}.${this.fNote.trim() ? ' ' + this.fNote.trim() : ''}`;
        const n = await this.svc.announce(this.classroom().id, u, this.members(), text, true, true);
        msg = `Takvime eklendi ve ${n} veliye, sınıfa duyuruldu.`;
      }
      this.notice.set(msg);
      this.editing.set(null);
    } catch {
      this.error.set('Kaydedilemedi. Bağlantınızı kontrol edin.');
    } finally {
      this.busy.set(false);
    }
  }

  async removeEvent() {
    const id = this.editing();
    if (!id || !confirm('Bu etkinlik takvimden silinsin mi?')) return;
    await this.svc.remove(this.classroom().id, id).catch(() => this.error.set('Silinemedi.'));
    this.editing.set(null);
  }

  async sendAnnouncement() {
    const u = this.user();
    if (!u || !this.aText.trim()) return;
    if (!this.aParents && !this.aStudents) return this.error.set('Duyuru kime gidecek? Velileri ya da öğrencileri seçin.');
    this.busy.set(true);
    this.error.set(null);
    try {
      const n = await this.svc.announce(this.classroom().id, u, this.members(), this.aText, this.aParents, this.aStudents);
      this.notice.set(`Duyuru gönderildi${this.aParents ? ` (${n} öğrencinin velisine)` : ''}${this.aStudents ? ', sınıf panosunda da görünüyor' : ''}.`);
      this.aText = '';
    } catch {
      this.error.set('Duyuru gönderilemedi. Bağlantınızı kontrol edin.');
    } finally {
      this.busy.set(false);
    }
  }

  downloadIcs() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([toIcs(this.items(), `${this.classroom().name} takvimi`)], { type: 'text/calendar;charset=utf-8' }));
    a.download = `${this.classroom().name.replace(/[^\p{L}\p{N}]+/gu, '-')}-takvim.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  dayItems(date: string): CalItem[] {
    return (this.days() as Record<string, CalItem[] | undefined>)[date] ?? [];
  }

  localDayOf(ms: number) {
    return localDay(new Date(ms));
  }

  dayLabel(date: string) {
    return new Date(date + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', weekday: 'short' });
  }
}

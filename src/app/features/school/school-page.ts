import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, of, switchMap, take } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { ClassroomService } from '../../core/services/classroom';
import { SchoolApplication, SchoolService } from '../../core/services/school';
import { StudentAccountService } from '../../core/services/student-accounts';
import { readSpreadsheet } from '../../core/xlsx-reader';
import { Roster, parseRoster } from '../../core/school-roster';
import { SCHOOL_STATUS_LABEL, School, SchoolInvoice, SchoolSeat, SchoolStaff, proformaTotals, schoolActive } from '../../models/school';
import { Classroom } from '../../models/classroom';

type Tab = 'genel' | 'yukle' | 'siniflar' | 'fatura';

interface UploadResult {
  className: string;
  classId: string;
  created: number;
  failed: number;
  seated: number;
}

const emptyApp = (): SchoolApplication => ({
  name: '',
  city: '',
  district: '',
  studentCount: 0,
  contactName: '',
  contactPhone: '',
  billing: { title: '', taxOffice: '', taxNo: '', address: '', email: '' },
});

/** /okul — okul lisansı: başvuru, okul yöneticisi paneli, toplu öğrenci yükleme, kurum faturası. */
@Component({
  selector: 'app-school-page',
  imports: [FormsModule, RouterLink, DatePipe, DecimalPipe],
  templateUrl: './school-page.html',
  styleUrl: './school-page.scss',
})
export class SchoolPage {
  private auth = inject(AuthService);
  private schools = inject(SchoolService);
  private classroom = inject(ClassroomService);
  private accounts = inject(StudentAccountService);

  readonly statusLabel = SCHOOL_STATUS_LABEL;
  user = toSignal(this.auth.appUser$, { initialValue: null });
  private schoolId$ = toObservable(computed(() => this.user()?.schoolId || ''));
  school = toSignal(this.schoolId$.pipe(switchMap((id) => (id ? this.schools.school(id) : of(null)))), {
    initialValue: null as School | null,
  });
  isAdmin = computed(() => !!this.user() && !!this.school()?.adminUids.includes(this.user()!.uid));
  active = computed(() => schoolActive(this.school()));
  staff = toSignal(this.schoolId$.pipe(switchMap((id) => (id ? this.schools.staff(id) : of([])))), { initialValue: [] as SchoolStaff[] });
  seats = toSignal(this.schoolId$.pipe(switchMap((id) => (id ? this.schools.seats(id) : of([])))), {
    initialValue: [] as (SchoolSeat & { uid: string })[],
  });
  invoices = toSignal(
    toObservable(computed(() => (this.isAdmin() ? this.school()?.id ?? '' : ''))).pipe(
      switchMap((id) => (id ? this.schools.invoices(id) : of([])))
    ),
    { initialValue: [] as SchoolInvoice[] }
  );
  myClasses = toSignal(this.auth.appUser$.pipe(switchMap((u) => (u ? this.classroom.myClasses(u.uid) : of([])))), {
    initialValue: [] as Classroom[],
  });
  seatSet = computed(() => new Set(this.seats().map((s) => s.uid)));
  freeSeats = computed(() => Math.max(0, (this.school()?.seats ?? 0) - this.seats().length));
  seatPct = computed(() => {
    const s = this.school();
    return s?.seats ? Math.min(100, Math.round((this.seats().length / s.seats) * 100)) : 0;
  });
  daysLeft = computed(() => {
    const s = this.school();
    return s?.expiresAt ? Math.ceil((s.expiresAt - Date.now()) / 864e5) : null;
  });
  proforma = computed(() => {
    const s = this.school();
    const seats = s?.seats || s?.studentCount || 0;
    return { seats, unit: s?.unitPrice ?? 0, ...proformaTotals(seats, s?.unitPrice ?? 0) };
  });

  readonly today = Date.now();
  tab = signal<Tab>('genel');
  form: SchoolApplication = emptyApp();
  joinCode = '';
  busy = signal(false);
  error = signal<string | null>(null);
  notice = signal<string | null>(null);
  teacherCode = signal<string | null>(null);
  editing = signal(false);

  // --- Toplu yükleme ---
  fileName = signal('');
  roster = signal<Roster | null>(null);
  fallbackClass = '';
  progress = signal<{ done: number; total: number; label: string } | null>(null);
  results = signal<UploadResult[]>([]);
  private rows: string[][] = [];

  // ------------------------------------------------------------ başvuru / katılma
  async apply() {
    const u = this.user();
    if (!u) return;
    const f = this.form;
    if (f.name.trim().length < 2 || !f.city.trim() || !f.contactName.trim() || !f.contactPhone.trim()) {
      this.error.set('Okul adı, il, yetkili adı ve telefon gerekli.');
      return;
    }
    await this.run(async () => {
      await this.schools.apply(u, f);
      this.notice.set('Başvurunuz alındı. Lisansınız onaylanınca bu sayfada aktif görünür; size telefonla da dönüş yapacağız.');
    });
  }

  async join() {
    const u = this.user();
    if (!u || !this.joinCode.trim()) return;
    await this.run(async () => {
      const name = await this.schools.join(u, this.joinCode);
      this.notice.set(`${name} okuluna katıldınız.`);
      this.joinCode = '';
    }, 'Kod geçersiz ya da süresi dolmuş.');
  }

  async leave() {
    const u = this.user();
    const s = this.school();
    if (!u || !s || this.isAdmin()) return;
    await this.run(() => this.schools.leave(u, s.id));
  }

  startEdit() {
    const s = this.school();
    if (!s) return;
    this.form = {
      name: s.name,
      city: s.city,
      district: s.district,
      studentCount: s.studentCount,
      contactName: s.contactName,
      contactPhone: s.contactPhone,
      billing: { ...s.billing },
    };
    this.editing.set(true);
  }

  async saveProfile() {
    const s = this.school();
    if (!s) return;
    await this.run(async () => {
      await this.schools.updateProfile(s.id, this.form);
      this.editing.set(false);
      this.notice.set('Okul ve fatura bilgileri kaydedildi.');
    });
  }

  // ------------------------------------------------------------ öğretmenler
  async makeCode() {
    const u = this.user();
    const s = this.school();
    if (!u || !s) return;
    await this.run(async () => this.teacherCode.set(await this.schools.createTeacherCode(s.id, u)));
  }

  async removeStaff(t: SchoolStaff) {
    const s = this.school();
    if (!s) return;
    await this.run(() => this.schools.removeStaff(s.id, t.uid));
  }

  // ------------------------------------------------------------ lisans dağıtma
  async seatClass(c: Classroom) {
    const s = this.school();
    const u = this.user();
    if (!s || !u || !this.active()) return;
    await this.run(async () => {
      const members = await firstValueFrom(this.classroom.members(c.id).pipe(take(1)));
      const n = await this.schools.seatClass(s, c, members, u.uid, this.seatSet(), this.freeSeats());
      const left = members.filter((m) => !this.seatSet().has(m.uid)).length - n;
      this.notice.set(
        `${c.name}: ${n} öğrenciye lisans tanımlandı.` + (left > 0 ? ` ${left} öğrenci için koltuk kalmadı.` : '')
      );
    });
  }

  async removeSeat(uid: string) {
    await this.run(() => this.schools.removeSeat(uid));
  }

  // ------------------------------------------------------------ toplu yükleme
  async onFile(ev: Event) {
    const file = (ev.target as HTMLInputElement).files?.[0];
    this.results.set([]);
    this.error.set(null);
    if (!file) return;
    this.fileName.set(file.name);
    try {
      this.rows = await readSpreadsheet(file);
      this.reparse();
    } catch (e: any) {
      this.roster.set(null);
      this.error.set(e?.message || 'Dosya okunamadı.');
    }
  }

  reparse() {
    const r = parseRoster(this.rows, this.fallbackClass);
    this.roster.set(r);
    if (!r.students.length) this.error.set('Dosyada öğrenci adı bulunamadı. İlk satırda "Adı", "Soyadı" (veya "Adı Soyadı") ve "Sınıfı/Şubesi" sütunları olmalı.');
    else this.error.set(null);
  }

  needsFallback = computed(() => {
    const r = this.roster();
    return !!r && !r.columns.className;
  });

  async upload() {
    const r = this.roster();
    const s = this.school();
    const u = this.user();
    if (!r || !u || !r.students.length) return;
    if (r.classes.some((c) => !c.className)) {
      this.error.set('Sınıf sütunu yok. Tüm öğrenciler için bir sınıf adı yazın (ör. 3-A).');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    const out: UploadResult[] = [];
    try {
      let done = 0;
      const total = r.students.length;
      for (const rc of r.classes) {
        this.progress.set({ done, total, label: `${rc.className} sınıfı hazırlanıyor…` });
        let cls = this.myClasses().find((c) => c.name.trim().toLocaleLowerCase('tr') === rc.className.toLocaleLowerCase('tr'));
        if (!cls) {
          const id = await this.classroom.createClass(rc.className, rc.grade ?? 0);
          cls = await firstValueFrom(this.classroom.classById(id).pipe(take(1)));
        }
        if (!cls) throw new Error(`${rc.className} oluşturulamadı.`);
        const names = rc.students.map((x) => x.name);
        const res = await this.accounts.createMany(cls, names, (d) =>
          this.progress.set({ done: done + d, total, label: `${rc.className}: ${d}/${names.length} hesap` })
        );
        done += names.length;
        let seated = 0;
        const createdUids = res.filter((x) => x.account).map((x) => ({ uid: x.account!.uid }));
        if (s && this.active() && createdUids.length) {
          seated = await this.schools.seatClass(s, cls, createdUids, u.uid, this.seatSet(), this.freeSeats());
        }
        out.push({ className: rc.className, classId: cls.id, created: createdUids.length, failed: res.length - createdUids.length, seated });
        this.results.set([...out]);
      }
      this.notice.set(`${out.reduce((a, x) => a + x.created, 0)} öğrenci hesabı açıldı. Giriş kartlarını sınıf sınıf yazdırın: şifreler sadece bu oturumda görünür.`);
    } catch (e: any) {
      this.error.set(e?.message || 'Yükleme yarıda kaldı. Açılan hesaplar sınıflarda duruyor; kalanları tekrar yükleyebilirsiniz.');
    } finally {
      this.progress.set(null);
      this.busy.set(false);
    }
  }

  preview(c: { students: { name: string }[] }) {
    return c.students
      .slice(0, 4)
      .map((x) => x.name)
      .join(', ');
  }

  printProforma() {
    window.print();
  }

  private async run(fn: () => Promise<unknown>, fallback = 'İşlem yapılamadı. Bağlantınızı kontrol edip tekrar deneyin.') {
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      await fn();
    } catch (e: any) {
      this.error.set(e?.message && !String(e.message).includes('permission') ? e.message : fallback);
    } finally {
      this.busy.set(false);
    }
  }
}

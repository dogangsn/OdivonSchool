import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, filter, firstValueFrom, of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { ClassroomService } from '../../../core/services/classroom';
import { FirestoreService } from '../../../core/services/firestore';
import {
  Assignment,
  AssignmentKind,
  Classroom,
  KIND_LABELS,
  Submission,
  TeacherContent,
} from '../../../models/classroom';
import { TestCategory, levelForGrade } from '../../../models/test-category';
import { SPEED_PRESETS } from '../../../games/math-generator';
import { ADVENTURES, AdventureSet, adventureSetsFor } from '../../../games/adventure3d';
import { ClassTrackingComponent } from '../class-tracking/class-tracking';
import { ClassFamily } from '../class-family/class-family';
import { isForStudent } from '../../../core/remedial';
import { promotedClassName } from '../../../core/grade-promotion';
import { ClassGrades } from '../class-grades/class-grades';
import { ClassAttendance } from '../class-attendance/class-attendance';
import { ClassCalendar } from '../class-calendar/class-calendar';
import { FamilyService } from '../../../core/services/family';
import { LiveService } from '../../../core/services/live';
import { poolToLive, quizItemToLive } from '../../../core/live-scoring';
import { LiveQuestion } from '../../../models/live';
import { AccountResult, StudentAccountService } from '../../../core/services/student-accounts';
import { ParentSendComponent } from './parent-send/parent-send';
import {
  MAX_ACCOUNTS_PER_BATCH,
  StudentGender,
  StudentInput,
  formatPhone,
  parseStudentTable,
  titleCaseTr,
  usernameBase,
} from '../../../core/student-accounts';

/** One editable row in the "Öğrenci hesabı aç" form. */
interface StudentRow {
  id: number;
  firstName: string;
  lastName: string;
  studentNo: string;
  gender: StudentGender;
  birthDate: string;
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  open: boolean; // veli bilgileri açık mı
}
import { DuelService } from '../../../core/services/duel';
import { DuelQuestionService, DuelSource } from '../../../core/services/duel-questions';
import { ClassMessageService, MESSAGE_MAX_LENGTH } from '../../../core/services/class-messages';
import { DUEL_MAX_INVITED, DUEL_SECONDS_PER_QUESTION, duelPath } from '../../../core/duel';
import { AUDIENCE_ALL, ClassMessage, Duel } from '../../../models/duel';

type Tab = 'takip' | 'notlar' | 'yoklama' | 'takvim' | 'odevler' | 'ogrenciler' | 'mesajlar' | 'veli';

interface KindChoice {
  kind: AssignmentKind;
  title: string;
  hint: string;
}

/** /ogretmen/sinif/:classId — join code, tracking, students, assignments and results. */
@Component({
  selector: 'app-class-detail',
  imports: [FormsModule, RouterLink, DatePipe, ParentSendComponent, ClassTrackingComponent, ClassFamily, ClassGrades, ClassAttendance, ClassCalendar],
  templateUrl: './class-detail.html',
  styleUrl: './class-detail.scss',
})
export class ClassDetail {
  private route = inject(ActivatedRoute);
  private auth = inject(AuthService);
  private classroomSvc = inject(ClassroomService);
  private firestoreSvc = inject(FirestoreService);
  private liveSvc = inject(LiveService);
  private accountSvc = inject(StudentAccountService);
  private router = inject(Router);
  private duelSvc = inject(DuelService);
  private duelQuestions = inject(DuelQuestionService);
  private messageSvc = inject(ClassMessageService);
  private familySvc = inject(FamilyService);

  readonly classId = this.route.snapshot.paramMap.get('classId') ?? '';
  readonly kindLabels = KIND_LABELS;
  readonly liveDurations = [10, 20, 30];
  readonly liveCounts = [5, 10, 15];
  readonly speedPresets = SPEED_PRESETS;
  readonly messageMax = MESSAGE_MAX_LENGTH;
  readonly audienceAll = AUDIENCE_ALL;
  readonly kindChoices: KindChoice[] = [
    { kind: 'custom-quiz', title: '✍️ Kendi testim', hint: 'İçeriklerimdeki testlerden' },
    { kind: 'custom-match', title: '🧠 Eşleştirme setim', hint: 'Kendi kartlarınla Eşleştir' },
    { kind: 'pool-quiz', title: '🏆 Havuzdan konu', hint: 'MEB konusundan 10 soru' },
    { kind: 'speed', title: '⚡ Hız Turu', hint: 'Matematik, otomatik soru' },
    { kind: 'adventure', title: '🦸 3B Macera', hint: 'Kahramanlı 3B oyun' },
    { kind: 'exam', title: '📝 Sınav', hint: 'Soru bankam + havuzdan, tek seferlik' },
    { kind: 'written', title: '✍️ Yazılı cevap', hint: 'Açık uçlu sorular, siz puanlarsınız' },
    { kind: 'video', title: '🎬 Video ödevi', hint: 'YouTube videosu + sorular' },
  ];

  classroom = toSignal(
    this.classroomSvc.classById(this.classId).pipe(catchError(() => of(undefined))),
    { initialValue: undefined }
  );
  members = toSignal(this.classroomSvc.members(this.classId).pipe(catchError(() => of([]))), {
    initialValue: [],
  });
  assignments = toSignal(this.classroomSvc.assignments(this.classId).pipe(catchError(() => of([]))), {
    initialValue: [] as Assignment[],
  });
  private myContent = toSignal(
    this.auth.appUser$.pipe(switchMap((u) => (u ? this.classroomSvc.myContent(u.uid) : of([])))),
    { initialValue: [] as TeacherContent[] }
  );
  private levelCategories = toSignal(
    toObservable(this.classroom).pipe(
      filter((c) => !!c),
      switchMap((c) => this.firestoreSvc.categoriesByLevel(levelForGrade(c!.grade || 4)))
    ),
    { initialValue: [] as TestCategory[] }
  );

  tab = signal<Tab>(
    (['takip', 'notlar', 'yoklama', 'takvim', 'odevler', 'ogrenciler', 'mesajlar', 'veli'] as Tab[]).find(
      (t) => t === this.route.snapshot.queryParamMap.get('sekme')
    ) ?? 'takip'
  );
  copied = signal(false);
  notice = signal<{ type: 'success' | 'danger'; text: string } | null>(null);

  // --- Results ---
  counts = signal<Record<string, number | undefined>>({});
  expandedId = signal<string | null>(null);
  submissions = toSignal(
    toObservable(this.expandedId).pipe(
      switchMap((id) => (id ? this.classroomSvc.submissions(this.classId, id) : of([])))
    ),
    { initialValue: [] as Submission[] }
  );
  sortedSubmissions = computed(() =>
    [...this.submissions()].sort((a, b) => b.bestScore - a.bestScore)
  );
  notSubmitted = computed(() => {
    const done = new Set(this.submissions().map((s) => s.uid));
    const a = this.assignments().find((x) => x.id === this.expandedId());
    return this.members().filter((m) => !done.has(m.uid) && (!a || isForStudent(a, m.uid)));
  });

  // --- Assign drawer ---
  drawerOpen = signal(false);
  kind = signal<AssignmentKind>('custom-quiz');
  selectedRef = signal<string | null>(null); // content id / category id / preset id
  title = '';
  dueDate = '';
  saving = signal(false);
  drawerError = signal<string | null>(null);

  quizContent = computed(() => this.myContent().filter((c) => c.type === 'quiz'));
  matchContent = computed(() => this.myContent().filter((c) => c.type === 'match'));
  gradeCategories = computed(() => {
    const g = this.classroom()?.grade;
    return this.levelCategories().filter((c) => !g || !c.grades?.length || c.grades.includes(g));
  });
  /** 3B Macera sets: the class's own sınıf first. */
  adventureChoices = computed(() => {
    const g = Math.min(4, Math.max(1, this.classroom()?.grade || 3));
    const seen = new Set<string>();
    const out: (AdventureSet & { label: string; gameTitle: string; key: string })[] = [];
    for (const grade of [g, 1, 2, 3, 4]) {
      for (const a of ADVENTURES) {
        for (const s of adventureSetsFor(a.id, grade)) {
          const key = `${a.id}/${s.setId}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({ ...s, key, gameTitle: `${a.emoji} ${a.title}`, label: `${a.title}: ${s.title}` });
        }
      }
    }
    return out;
  });

  presetsForClass = computed(() => {
    const g = this.classroom()?.grade ?? 0;
    const sameGrade = SPEED_PRESETS.filter((p) => p.grade === Math.min(4, Math.max(1, g)));
    return [...sameGrade, ...SPEED_PRESETS.filter((p) => !sameGrade.includes(p))];
  });

  // --- Live competition drawer ---
  liveOpen = signal(false);
  liveSource = signal<'content' | 'pool'>('pool');
  liveRef = signal<string | null>(null);
  liveTitle = '';
  liveDuration = signal(20);
  liveCount = signal(10);
  liveStarting = signal(false);
  liveError = signal<string | null>(null);
  activeLive = toSignal(this.liveSvc.activeSessions(this.classId), { initialValue: [] });

  // --- Teacher-created student accounts ---
  readonly maxAccounts = MAX_ACCOUNTS_PER_BATCH;
  accounts = toSignal(this.accountSvc.accounts(this.classId), { initialValue: [] });
  usernameByUid = computed(() => new Map(this.accounts().map((a) => [a.uid, a.username])));
  accountsOpen = signal(false);
  accountMode = signal<'form' | 'paste'>('form');
  rows = signal<StudentRow[]>([]);
  pasteText = '';
  pastePreview = signal<StudentInput[]>([]);
  accountProgress = signal<{ done: number; total: number } | null>(null);
  accountResults = signal<AccountResult[] | null>(null);
  accountError = signal<string | null>(null);
  accCopied = signal<string | null>(null);
  detailsByUid = computed(() => new Map(this.accounts().map((a) => [a.uid, a.details])));
  /** Students the current mode would create. */
  pendingStudents = computed<StudentInput[]>(() =>
    this.accountMode() === 'paste' ? this.pastePreview() : this.rows().filter((r) => r.firstName.trim()).map(rowToInput)
  );
  /** After opening: e-mail the login info to parents with an e-posta (and optionally open veli hesabı). */
  notifyParents = signal(true);
  createParentAccounts = signal(false);
  parentStatus = signal<Record<string, string>>({});
  parentEmailCount = computed(() => this.pendingStudents().filter((p) => /@/.test(p.details?.parentEmail ?? '')).length);
  accountStep = computed(() => (this.accountResults() ? 3 : this.accountProgress() ? 2 : 1));
  private rowSeq = 0;
  okResults = computed(() => (this.accountResults() ?? []).filter((r) => r.account));
  failedResults = computed(() => (this.accountResults() ?? []).filter((r) => r.error));

  constructor() {
    // Keep the parent-readable class card (name, teacher) in step.
    effect(() => {
      const c = this.classroom();
      if (c) untracked(() => this.familySvc.ensureClassInfo(c));
    });
    effect(() => {
      const list = this.assignments();
      untracked(() => void this.loadCounts(list));
    });
  }

  // --- Header actions ---
  async copyCode() {
    const code = this.classroom()?.joinCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1800);
    } catch {
      // Clipboard may be blocked; the code is visible anyway.
    }
  }

  async regenerateCode() {
    const c = this.classroom();
    if (!c) return;
    if (!confirm('Yeni kod oluşturulsun mu? Eski kod artık çalışmaz; sınıftaki öğrenciler yerinde kalır.')) return;
    try {
      const code = await this.classroomSvc.regenerateCode(c);
      this.notice.set({ type: 'success', text: `Yeni sınıf kodu: ${code}` });
    } catch (err: any) {
      this.notice.set({ type: 'danger', text: `Kod yenilenemedi: ${err?.message ?? err}` });
    }
  }

  /** Yıl sonu: sınıfı bir üst sınıf düzeyine taşır (ad "5-A" → "6-A"). */
  async promoteClass() {
    const c = this.classroom();
    if (!c || c.grade >= 12) return;
    const to = c.grade + 1;
    const name = promotedClassName(c.name, c.grade, to);
    const msg =
      `"${c.name}" sınıfı ${to}. sınıf düzeyine taşınsın mı?` +
      (name !== c.name ? ` Sınıfın adı "${name}" olur.` : '') +
      ' Öğrenciler, ödev geçmişi ve notlar yerinde kalır; yeni ödevler ve havuz soruları ' + to + '. sınıfa göre gelir. ' +
      'Öğrencilere de 1 Temmuz’dan sonra uygulamayı ilk açtıklarında yeni sınıfları sorulur.';
    if (!confirm(msg)) return;
    try {
      await this.classroomSvc.renameClass(c, name, to);
      this.notice.set({ type: 'success', text: `Sınıf ${to}. sınıf düzeyine taşındı.` });
    } catch (err: any) {
      this.notice.set({ type: 'danger', text: `Taşınamadı: ${err?.message ?? err}` });
    }
  }

  async toggleArchive() {
    const c = this.classroom();
    if (!c) return;
    await this.classroomSvc.archiveClass(c, !c.archived);
  }

  async removeMember(uid: string, name: string) {
    if (!confirm(`${name} sınıftan çıkarılsın mı?`)) return;
    try {
      await this.classroomSvc.removeMember(this.classId, uid);
    } catch (err: any) {
      this.notice.set({ type: 'danger', text: `Öğrenci çıkarılamadı: ${err?.message ?? err}` });
    }
  }

  // --- Assignments ---
  toggleExpanded(id: string) {
    this.expandedId.set(this.expandedId() === id ? null : id);
  }

  async deleteAssignment(a: Assignment) {
    if (!confirm(`"${a.title}" ödevi silinsin mi? Öğrencilerin sonuçları da görünmez olur.`)) return;
    await this.classroomSvc.deleteAssignment(this.classId, a.id);
    if (this.expandedId() === a.id) this.expandedId.set(null);
  }

  openDrawer() {
    this.kind.set(this.quizContent().length ? 'custom-quiz' : 'pool-quiz');
    this.selectedRef.set(null);
    this.title = '';
    this.dueDate = '';
    this.drawerError.set(null);
    this.drawerOpen.set(true);
  }

  chooseKind(kind: AssignmentKind) {
    if (kind === 'exam') {
      this.router.navigate(['/ogretmen/sinav/yeni'], { queryParams: { sinif: this.classId } });
      return;
    }
    if (kind === 'written' || kind === 'video') {
      this.router.navigate(['/ogretmen/odev/yeni'], { queryParams: { sinif: this.classId, tur: kind === 'video' ? 'video' : 'yazili' } });
      return;
    }
    this.kind.set(kind);
    this.selectedRef.set(null);
    this.title = '';
  }

  chooseRef(id: string, title: string) {
    this.selectedRef.set(id);
    this.title = title;
  }

  async saveAssignment() {
    const ref = this.selectedRef();
    if (!ref) {
      this.drawerError.set('Ödev olarak verilecek içeriği seçin.');
      return;
    }
    const title = this.title.trim();
    if (!title) {
      this.drawerError.set('Ödeve bir başlık verin.');
      return;
    }
    const dueAt = this.dueDate ? new Date(`${this.dueDate}T23:59:00`).getTime() : null;
    const base = { kind: this.kind(), title, dueAt };

    let data: Omit<Assignment, 'id' | 'classId' | 'teacherId' | 'createdAt'>;
    switch (this.kind()) {
      case 'custom-quiz':
      case 'custom-match': {
        const content = this.myContent().find((c) => c.id === ref);
        if (!content) return;
        data = {
          ...base,
          subject: content.subject,
          contentId: content.id,
          quizItems: content.type === 'quiz' ? content.quizItems : undefined,
          pairs: content.type === 'match' ? content.pairs : undefined,
        };
        break;
      }
      case 'pool-quiz': {
        const cat = this.gradeCategories().find((c) => c.id === ref);
        data = { ...base, subject: cat?.subject ?? '', categoryId: ref };
        break;
      }
      case 'speed':
        data = { ...base, subject: 'Matematik', presetId: ref };
        break;
      case 'adventure': {
        const [game, setId] = ref.split('/');
        const set = this.adventureChoices().find((s) => s.key === ref);
        data = { ...base, subject: set?.subject ?? '', adventureId: game as Assignment['adventureId'], presetId: setId };
        break;
      }
      case 'exam':
      case 'written':
      case 'video':
        return; // built on its own page
    }

    this.saving.set(true);
    this.drawerError.set(null);
    try {
      await this.classroomSvc.createAssignment(this.classId, data);
      this.drawerOpen.set(false);
      this.tab.set('odevler');
      this.notice.set({ type: 'success', text: `"${title}" ödevi verildi. Öğrenciler panellerinde görecek.` });
    } catch (err: any) {
      this.drawerError.set(`Ödev kaydedilemedi: ${err?.message ?? err}`);
    } finally {
      this.saving.set(false);
    }
  }

  openLive() {
    this.liveSource.set(this.quizContent().length ? 'content' : 'pool');
    this.liveRef.set(null);
    this.liveTitle = '';
    this.liveError.set(null);
    this.liveOpen.set(true);
  }

  chooseLiveSource(source: 'content' | 'pool') {
    this.liveSource.set(source);
    this.liveRef.set(null);
    this.liveTitle = '';
  }

  chooseLiveRef(id: string, title: string) {
    this.liveRef.set(id);
    this.liveTitle = title;
  }

  async startLive() {
    const ref = this.liveRef();
    const teacherId = this.classroom()?.teacherId;
    if (!ref || !teacherId) {
      this.liveError.set('Yarışmanın sorularını seçin.');
      return;
    }
    this.liveStarting.set(true);
    this.liveError.set(null);
    try {
      let questions: LiveQuestion[];
      let subject = '';
      let categoryId: string | null = null;
      if (this.liveSource() === 'content') {
        const content = this.quizContent().find((c) => c.id === ref);
        questions = (content?.quizItems ?? []).slice(0, 20).map(quizItemToLive);
        subject = content?.subject ?? '';
      } else {
        const cat = this.gradeCategories().find((c) => c.id === ref);
        const pool = await firstValueFrom(this.firestoreSvc.questionsForCategory(ref, this.liveCount()));
        questions = pool.map(poolToLive);
        subject = cat?.subject ?? '';
        categoryId = ref;
      }
      if (questions.length === 0) {
        this.liveError.set('Bu konuda henüz onaylı soru yok. Başka bir konu ya da kendi testinizi seçin.');
        return;
      }
      const id = await this.liveSvc.create(this.classId, teacherId, {
        title: this.liveTitle.trim() || 'Canlı yarışma',
        subject,
        categoryId,
        durationSec: this.liveDuration(),
        questions,
      });
      await this.router.navigate(['/ogretmen/canli', this.classId, id]);
    } catch (err: any) {
      this.liveError.set(`Yarışma başlatılamadı: ${err?.message ?? err}`);
    } finally {
      this.liveStarting.set(false);
    }
  }

  openAccounts() {
    this.rows.set([this.newRow(), this.newRow(), this.newRow()]);
    this.pasteText = '';
    this.pastePreview.set([]);
    this.accountMode.set('form');
    this.accountResults.set(null);
    this.accountError.set(null);
    this.accountProgress.set(null);
    this.accCopied.set(null);
    this.parentStatus.set({});
    this.accountsOpen.set(true);
  }

  private newRow(): StudentRow {
    return { id: ++this.rowSeq, firstName: '', lastName: '', studentNo: '', gender: '', birthDate: '', parentName: '', parentPhone: '', parentEmail: '', open: false };
  }

  addRow() {
    if (this.rows().length >= MAX_ACCOUNTS_PER_BATCH) return;
    this.rows.update((list) => [...list, this.newRow()]);
    setTimeout(() => (document.querySelector('.sa-row:last-child input') as HTMLInputElement | null)?.focus());
  }

  removeRow(id: number) {
    this.rows.update((list) => (list.length > 1 ? list.filter((r) => r.id !== id) : [this.newRow()]));
  }

  patchRow(id: number, patch: Partial<StudentRow>) {
    this.rows.update((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  tidyRow(r: StudentRow) {
    this.patchRow(r.id, {
      firstName: titleCaseTr(r.firstName),
      lastName: titleCaseTr(r.lastName),
      parentName: titleCaseTr(r.parentName),
      parentPhone: formatPhone(r.parentPhone),
      parentEmail: r.parentEmail.trim().toLowerCase(),
    });
  }

  /** Enter on the last row's name adds a new row (fast typing from a class list). */
  onRowEnter(event: Event, r: StudentRow) {
    event.preventDefault();
    const list = this.rows();
    if (list[list.length - 1]?.id === r.id && r.firstName.trim()) this.addRow();
  }

  usernamePreview(r: StudentRow): string {
    return r.firstName.trim() ? `${usernameBase(r.firstName)}.····` : '';
  }

  initials(first: string, last = ''): string {
    const a = first.trim().charAt(0);
    const b = last.trim().charAt(0);
    return (a + b).toLocaleUpperCase('tr') || '?';
  }

  onPasteChange(text: string) {
    this.pasteText = text;
    this.pastePreview.set(parseStudentTable(text));
  }

  /** Moves pasted rows into the editable form so the teacher can complete them. */
  pasteToForm() {
    const rows = this.pastePreview().slice(0, MAX_ACCOUNTS_PER_BATCH).map((p) => ({
      ...this.newRow(),
      firstName: p.details?.firstName ?? p.name,
      lastName: p.details?.lastName ?? '',
      studentNo: p.details?.studentNo ?? '',
      gender: p.details?.gender ?? '',
      birthDate: p.details?.birthDate ?? '',
      parentName: p.details?.parentName ?? '',
      parentPhone: p.details?.parentPhone ?? '',
      parentEmail: p.details?.parentEmail ?? '',
    }));
    if (rows.length) this.rows.set(rows);
    this.accountMode.set('form');
  }

  async copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      this.accCopied.set(key);
      setTimeout(() => this.accCopied() === key && this.accCopied.set(null), 1600);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  }

  copyAll() {
    const site = location.origin.replace(/^https?:\/\//, '');
    const lines = this.okResults().map((r) => `${r.name}\tKullanıcı adı: ${r.account!.username}\tŞifre: ${r.password}`);
    this.copyText(`Giriş: ${site}\n` + lines.join('\n'), 'all');
  }

  downloadCsv() {
    const esc = (v: string) => `"${(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Ad Soyad', 'Okul No', 'Kullanıcı adı', 'Şifre', 'Veli', 'Veli telefonu'];
    const lines = this.okResults().map((r) =>
      [r.name, r.account!.details?.studentNo ?? '', r.account!.username, r.password ?? '', r.account!.details?.parentName ?? '', r.account!.details?.parentPhone ?? '']
        .map(esc)
        .join(';')
    );
    const blob = new Blob(['\ufeff' + [head.map(esc).join(';'), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${this.classroom()?.name ?? 'sinif'}-ogrenci-hesaplari.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async createAccounts() {
    const c = this.classroom();
    const names = this.pendingStudents();
    if (!c || names.length === 0 || this.accountProgress()) return;
    if (names.length > MAX_ACCOUNTS_PER_BATCH) {
      this.accountError.set(`Bir seferde en fazla ${MAX_ACCOUNTS_PER_BATCH} hesap açılabilir.`);
      return;
    }
    this.accountError.set(null);
    this.accountProgress.set({ done: 0, total: names.length });
    try {
      const results = await this.accountSvc.createAccounts(c, names, (done, total) =>
        this.accountProgress.set({ done, total })
      );
      this.accountResults.set(results);
      if (this.notifyParents()) void this.mailParents(results);
    } catch (err: any) {
      this.accountError.set(`Hesaplar açılamadı: ${err?.message ?? err}`);
    } finally {
      this.accountProgress.set(null);
    }
  }

  /** E-posta to every parent with an address, one by one (rate limit friendly). */
  private async mailParents(results: AccountResult[]) {
    const c = this.classroom();
    if (!c) return;
    for (const r of results) {
      const email = r.account?.details?.parentEmail;
      if (!r.account || !email) continue;
      const set = (text: string) => this.parentStatus.update((m) => ({ ...m, [r.account!.uid]: text }));
      set('Veliye gönderiliyor…');
      try {
        const res = await this.accountSvc.sendToParent({
          classId: c.id,
          studentUid: r.account.uid,
          parentEmail: email,
          parentName: r.account.details?.parentName,
          password: r.password,
          createAccount: this.createParentAccounts(),
        });
        const acc = res.parentAccount === 'created' ? ' · veli hesabı açıldı' : res.parentAccount === 'linked' ? ' · veli hesabına bağlandı' : '';
        set(res.mailed ? `✓ Veliye e-posta gitti${acc}` : `E-posta gitmedi (WhatsApp/E-posta düğmesini kullanın)${acc}`);
      } catch (err: any) {
        set(`Veliye gönderilemedi: ${err?.message ?? err}`);
      }
    }
  }

  // --- Şifre sıfırla & veliye gönder (existing teacher-made account) ---
  cred = signal<{ uid: string; name: string; username: string; password: string | null } | null>(null);
  credBusy = signal(false);
  credError = signal<string | null>(null);

  openCred(uid: string, name: string) {
    const username = this.usernameByUid().get(uid);
    if (!username) return;
    this.credError.set(null);
    this.cred.set({ uid, name, username, password: null });
  }

  async resetPassword() {
    const c = this.cred();
    if (!c || this.credBusy()) return;
    this.credBusy.set(true);
    this.credError.set(null);
    try {
      const res = await this.accountSvc.resetPassword(this.classId, c.uid);
      this.cred.set({ ...c, username: res.username || c.username, password: res.password });
    } catch (err: any) {
      this.credError.set(err?.message || 'Şifre sıfırlanamadı.');
    } finally {
      this.credBusy.set(false);
    }
  }

  // --- Karşılaşma (teacher-set duel) drawer ---
  duelOpen = signal(false);
  duelPicked = signal<Set<string>>(new Set());
  duelSource = signal<DuelSource>('content');
  duelRef = signal<string | null>(null);
  duelTitle = '';
  duelNote = '';
  duelCount = signal(10);
  duelBusy = signal(false);
  duelError = signal<string | null>(null);
  myDuels = toSignal(
    this.auth.appUser$.pipe(switchMap((u) => (u ? this.duelSvc.byTeacher(this.classId, u.uid) : of([])))),
    { initialValue: [] as Duel[] }
  );
  openDuels = computed(() => this.myDuels().filter((d) => d.status !== 'finished').slice(0, 5));

  async setFriendsClassOnly(c: Classroom, on: boolean) {
    try {
      await this.classroomSvc.setFriendsClassOnly(c, on);
      this.notice.set({ type: 'success', text: on ? 'Öğrenciler artık yalnız sınıf arkadaşlarıyla arkadaş olabilir.' : 'Sınıf dışından arkadaşlık açıldı.' });
    } catch (err: any) {
      this.notice.set({ type: 'danger', text: `Kaydedilemedi: ${err?.message ?? err}` });
    }
  }

  openDuel(preselect: string[] = []) {
    this.duelPicked.set(new Set(preselect));
    this.duelSource.set(this.quizContent().length ? 'content' : 'pool');
    this.duelRef.set(null);
    this.duelTitle = '';
    this.duelNote = '';
    this.duelError.set(null);
    this.duelOpen.set(true);
  }

  toggleDuelStudent(uid: string) {
    this.duelPicked.update((set) => {
      const next = new Set(set);
      next.has(uid) ? next.delete(uid) : next.add(uid);
      return next;
    });
  }

  pickAllForDuel(all: boolean) {
    this.duelPicked.set(new Set(all ? this.members().map((m) => m.uid).slice(0, DUEL_MAX_INVITED) : []));
  }

  chooseDuelSource(source: DuelSource) {
    this.duelSource.set(source);
    this.duelRef.set(null);
    this.duelTitle = '';
  }

  chooseDuelRef(id: string, title: string) {
    this.duelRef.set(id);
    this.duelTitle = title;
  }

  async createDuel() {
    const user = await firstValueFrom(this.auth.appUser$);
    const ref = this.duelRef();
    const invited = [...this.duelPicked()];
    if (!user) return;
    if (invited.length === 0) return this.duelError.set('Karşılaşacak öğrencileri seçin.');
    if (invited.length > DUEL_MAX_INVITED) return this.duelError.set(`En fazla ${DUEL_MAX_INVITED} öğrenci seçebilirsiniz.`);
    if (!ref) return this.duelError.set('Soruları seçin.');
    this.duelBusy.set(true);
    this.duelError.set(null);
    try {
      const cat = this.gradeCategories().find((c) => c.id === ref);
      const set = await this.duelQuestions.build(this.duelSource(), ref, this.duelCount(), {
        content: this.quizContent().find((c) => c.id === ref),
        topic: cat?.topic,
        subject: cat?.subject,
      });
      if (set.questions.length === 0) {
        this.duelError.set('Bu seçimde soru yok. Başka bir konu ya da test seçin.');
        return;
      }
      const title = this.duelTitle.trim() || set.title || 'Karşılaşma';
      const id = await this.duelSvc.createTeacherDuel(this.classId, user, {
        title,
        subject: set.subject,
        questions: set.questions,
        timeLimitSec: Math.max(30, set.questions.length * DUEL_SECONDS_PER_QUESTION),
        invited,
      });
      const note = this.duelNote.trim() || `"${title}" karşılaşmasına davetlisin! Linke tıkla ve Katıl'a bas, başlatınca sorular gelecek.`;
      await this.messageSvc.send(this.classId, user, note, invited, { path: duelPath(this.classId, id), label: '⚔️ Karşılaşmaya katıl' });
      await this.router.navigate(['/duello', this.classId, id]);
    } catch (err: any) {
      this.duelError.set(`Karşılaşma kurulamadı: ${err?.message ?? err}`);
    } finally {
      this.duelBusy.set(false);
    }
  }

  // --- Mesajlar ---
  messages = toSignal(this.messageSvc.sent(this.classId), { initialValue: [] as ClassMessage[] });
  messageText = '';
  messageToAll = signal(true);
  messagePicked = signal<Set<string>>(new Set());
  messageBusy = signal(false);
  messageInfo = signal<{ type: 'success' | 'danger'; text: string } | null>(null);
  memberName = computed(() => new Map(this.members().map((m) => [m.uid, m.displayName])));

  toggleMessageStudent(uid: string) {
    this.messagePicked.update((set) => {
      const next = new Set(set);
      next.has(uid) ? next.delete(uid) : next.add(uid);
      return next;
    });
  }

  /** Opens the Mesajlar tab addressed to one student. */
  messageStudent(uid: string) {
    this.messageToAll.set(false);
    this.messagePicked.set(new Set([uid]));
    this.messageInfo.set(null);
    this.tab.set('mesajlar');
  }

  async sendMessage() {
    const user = await firstValueFrom(this.auth.appUser$);
    const text = this.messageText.trim();
    const audience = this.messageToAll() ? [AUDIENCE_ALL] : [...this.messagePicked()];
    if (!user || !text || this.messageBusy()) return;
    if (audience.length === 0) {
      this.messageInfo.set({ type: 'danger', text: 'Mesajın gideceği öğrencileri seçin.' });
      return;
    }
    this.messageBusy.set(true);
    this.messageInfo.set(null);
    try {
      await this.messageSvc.send(this.classId, user, text, audience.slice(0, 60));
      this.messageText = '';
      this.messageInfo.set({
        type: 'success',
        text: this.messageToAll() ? 'Mesaj tüm sınıfa gönderildi.' : `Mesaj ${audience.length} öğrenciye gönderildi.`,
      });
    } catch (err: any) {
      this.messageInfo.set({ type: 'danger', text: `Gönderilemedi: ${err?.message ?? err}` });
    } finally {
      this.messageBusy.set(false);
    }
  }

  async deleteMessage(m: ClassMessage) {
    if (!confirm('Bu mesaj öğrencilerin ekranından da silinsin mi?')) return;
    await this.messageSvc.remove(this.classId, m.id);
  }

  audienceLabel(m: ClassMessage): string {
    if (m.audience.includes(AUDIENCE_ALL)) return 'Tüm sınıf';
    const names = m.audience.map((uid) => this.memberName().get(uid) ?? 'Ayrılan öğrenci');
    return names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} +${names.length - 3}`;
  }

  stars(n: number): string {
    return '★'.repeat(n) + '☆'.repeat(3 - n);
  }

  minutes(ms: number): string {
    const s = Math.round(ms / 1000);
    return s < 60 ? `${s} sn` : `${Math.floor(s / 60)} dk ${s % 60} sn`;
  }

  private async loadCounts(list: Assignment[]) {
    const entries = await Promise.all(
      list.map(async (a) => [a.id, await this.classroomSvc.submissionCount(this.classId, a.id).catch(() => 0)] as const)
    );
    this.counts.set(Object.fromEntries(entries));
  }
}

function rowToInput(r: StudentRow): StudentInput {
  const name = [titleCaseTr(r.firstName), titleCaseTr(r.lastName)].filter(Boolean).join(' ');
  return {
    name,
    details: {
      firstName: titleCaseTr(r.firstName),
      lastName: titleCaseTr(r.lastName),
      studentNo: r.studentNo,
      gender: r.gender,
      birthDate: r.birthDate,
      parentName: r.parentName,
      parentPhone: r.parentPhone,
      parentEmail: r.parentEmail,
    },
  };
}

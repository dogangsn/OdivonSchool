import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { ClassroomService } from '../../../core/services/classroom';
import { Classroom } from '../../../models/classroom';
import { TimetableService } from '../../../core/services/timetable';
import { nowInfo } from '../../../core/timetable';

/** /ogretmen — the teacher's classes and a quick "new class" drawer. */
@Component({
  selector: 'app-teacher-home',
  imports: [FormsModule, RouterLink],
  templateUrl: './teacher-home.html',
  styleUrl: './teacher-home.scss',
})
export class TeacherHome {
  private auth = inject(AuthService);
  private classroom = inject(ClassroomService);
  private router = inject(Router);

  /** -1 = okul öncesi (anaokulu / ana sınıfı), saved as grade 0 + preschool. */
  readonly gradeChoices = [-1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  appUser = toSignal(this.auth.appUser$, { initialValue: null });
  classes = toSignal(
    this.auth.appUser$.pipe(switchMap((u) => (u ? this.classroom.myClasses(u.uid) : of([]))))
  );

  private tts = inject(TimetableService);
  private timetable = toSignal(
    this.auth.appUser$.pipe(switchMap((u) => (u ? this.tts.get(u.uid) : of(null))))
  );
  private tick = signal(Date.now());
  /** "Şu an / sıradaki ders" card; hidden until the teacher fills a timetable. */
  now = computed(() => {
    this.tick();
    const t = this.timetable();
    if (!t || !Object.keys(t.week).length) return null;
    return nowInfo(t, new Date());
  });

  activeClasses = computed(() => (this.classes() ?? []).filter((c) => !c.archived));
  archivedClasses = computed(() => (this.classes() ?? []).filter((c) => c.archived));
  showArchived = signal(false);
  visibleClasses = computed(() => (this.showArchived() ? this.classes() ?? [] : this.activeClasses()));
  gradeCount = computed(() => new Set(this.activeClasses().map((c) => (c.preschool ? -1 : c.grade))).size);

  readonly today = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
  greeting = computed(() => {
    const h = new Date(this.tick()).getHours();
    return h < 5 ? 'İyi geceler' : h < 12 ? 'Günaydın' : h < 18 ? 'İyi günler' : 'İyi akşamlar';
  });
  firstName = computed(() => {
    const n = (this.appUser()?.displayName || '').trim();
    return n ? `${n.split(/\s+/)[0]} Öğretmenim` : 'Öğretmenim';
  });

  copied = signal<string | null>(null);
  async copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      this.copied.set(code);
      setTimeout(() => this.copied() === code && this.copied.set(null), 1800);
    } catch {
      /* clipboard may be blocked; the code is visible anyway */
    }
  }

  /** Stable accent colour per class, by grade band. */
  tone(c: Classroom): string {
    if (c.preschool) return '#ec4899';
    if (!c.grade) return '#64748b';
    if (c.grade <= 4) return '#f59e0b';
    if (c.grade <= 8) return '#4f46e5';
    return '#0ea5e9';
  }

  readonly toolGroups: { title: string; tools: { icon: string; title: string; desc: string; link: string; bg: string }[] }[] = [
    {
      title: 'Ölçme ve değerlendirme',
      tools: [
        { icon: '📝', title: 'Sınav / yazılı oluştur', desc: 'Test veya klasik kağıt', link: '/ogretmen/sinav/yeni', bg: '#eef2ff' },
        { icon: '🗂️', title: 'Soru bankam', desc: 'Kendi sorularınız', link: '/ogretmen/sorular', bg: '#fef3c7' },
        { icon: '📷', title: 'Optik form', desc: 'Telefonla okut', link: '/ogretmen/optik', bg: '#e0f2fe' },
        { icon: '📐', title: 'Dereceli puanlama', desc: 'Rubrik ve ölçekler', link: '/ogretmen/rubrikler', bg: '#fce7f3' },
      ],
    },
    {
      title: 'Ders ve içerik',
      tools: [
        { icon: '🖥️', title: 'Ders sunumları', desc: 'Tahtaya yansıt', link: '/ogretmen/sunumlar', bg: '#e0f2fe' },
        { icon: '✍️', title: 'İçeriklerim', desc: 'Test ve eşleştirme', link: '/ogretmen/icerik', bg: '#fef3c7' },
        { icon: '📚', title: 'Öğretmen kütüphanesi', desc: 'Paylaşılan materyal', link: '/ogretmen/kutuphane', bg: '#dcfce7' },
        { icon: '🤖', title: 'Öğretmen asistanı', desc: 'Plan ve etkinlik fikri', link: '/ogretmen/asistan', bg: '#f3e8ff' },
      ],
    },
    {
      title: 'Planlama ve evrak',
      tools: [
        { icon: '📅', title: 'Ders programım', desc: 'Haftalık çizelge', link: '/ogretmen/ders-programi', bg: '#dcfce7' },
        { icon: '📁', title: 'Evrak paketi', desc: 'Resmî belgeler', link: '/ogretmen/evrak-paketi', bg: '#fee2e2' },
        { icon: '🧩', title: 'Analiz şablonları', desc: 'Bireysel analiz formu', link: '/ogretmen/analiz-sablonlari', bg: '#eef2ff' },
        { icon: '🏫', title: 'Okulum', desc: 'Okul ve zümre', link: '/okul', bg: '#fef3c7' },
      ],
    },
  ];

  drawerOpen = signal(false);
  newName = '';
  newGrade = signal(3);
  saving = signal(false);
  error = signal<string | null>(null);

  constructor() {
    const id = setInterval(() => this.tick.set(Date.now()), 30000);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }

  openDrawer() {
    this.newName = '';
    this.error.set(null);
    this.drawerOpen.set(true);
  }

  async createClass() {
    if (!this.newName.trim()) {
      this.error.set('Sınıfa bir ad verin (ör. 3-B Matematik).');
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      const g = this.newGrade();
      const id = await this.classroom.createClass(this.newName, Math.max(0, g), g < 0);
      this.drawerOpen.set(false);
      this.router.navigate(['/ogretmen/sinif', id]);
    } catch (err: any) {
      console.error('[TeacherHome] createClass failed:', err);
      this.error.set(
        err?.code === 'permission-denied'
          ? 'Sınıf oluşturma yetkiniz yok. Hesabınızın öğretmen hesabı olduğundan emin olun.'
          : (err?.message ?? 'Sınıf oluşturulamadı.')
      );
    } finally {
      this.saving.set(false);
    }
  }
}

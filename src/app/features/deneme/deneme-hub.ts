import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom, take } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { RankPlacePicker } from './rank-place';
import { DenemeService } from '../../core/services/deneme';
import { DenemeDoc, DenemeTemplate, MIN_FILL, SectionSpec, questionTotal, templatesFor } from '../../core/deneme';

type Row = DenemeDoc & { id: string };

/** /deneme — Deneme Merkezi: haftalık ortak deneme, kişisel denemeler ve geçmiş. */
@Component({
  selector: 'app-deneme-hub',
  imports: [RouterLink, RankPlacePicker],
  templateUrl: './deneme-hub.html',
  styleUrl: './deneme-hub.scss',
})
export class DenemeHub {
  private auth = inject(AuthService);
  private svc = inject(DenemeService);
  private router = inject(Router);

  user = toSignal(this.auth.appUser$, { initialValue: null });
  readonly gradeChoices = [
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((g) => ({ value: g, label: `${g}. sınıf` })),
    { value: 0, label: 'KPSS' },
  ];
  /** null until the user's grade is known; -1 = needs a choice. */
  grade = signal<number | null>(null);
  history = signal<Row[]>([]);
  historyLoaded = signal(false);
  building = signal<string | null>(null);
  error = signal<string | null>(null);

  templates = computed(() => {
    const g = this.grade();
    return g == null || g < 0 ? [] : templatesFor(g);
  });
  main = computed(() => this.templates().filter((t) => t.kind === 'tam' || t.kind === 'yarim' || t.kind === 'mini'));
  brans = computed(() => this.templates().filter((t) => t.kind === 'brans'));
  active = computed(() => this.history().filter((h) => h.status !== 'done'));
  done = computed(() => this.history().filter((h) => h.status === 'done'));
  /** Net trend of the finished full denemeler, oldest first. */
  trend = computed(() =>
    this.done()
      .filter((h) => h.kind === 'tam' && h.result)
      .slice(0, 8)
      .reverse()
  );
  trendMax = computed(() => Math.max(1, ...this.trend().map((h) => h.result!.total)));

  constructor() {
    void this.load();
  }

  private async load() {
    const user = await firstValueFrom(this.auth.appUser$.pipe(filter((u) => u !== undefined), take(1)));
    if (!user) return;
    const g = user.gradeLevel === 'kpss' ? 0 : user.grade ?? -1;
    this.grade.set(g >= 0 && g <= 12 ? g : -1);
    try {
      this.history.set(await this.svc.history(user.uid));
    } catch (err) {
      console.warn('[Deneme] history failed:', err);
    } finally {
      this.historyLoaded.set(true);
    }
  }

  chooseGrade(value: string) {
    this.grade.set(Number(value));
    this.error.set(null);
  }

  count(t: DenemeTemplate): number {
    return questionTotal(t.sessions);
  }

  sectionCount(x: SectionSpec): number {
    return x.parts.reduce((n, p) => n + p.count, 0);
  }

  async start(t: DenemeTemplate) {
    const user = this.user();
    if (!user || this.building()) return;
    this.building.set(t.id);
    this.error.set(null);
    try {
      const a = await this.svc.build(t, user.uid);
      if (a.total < Math.max(5, Math.ceil(a.expected * MIN_FILL))) {
        this.error.set(
          `“${t.title}” için havuzda henüz yeterli soru yok (${a.total}/${a.expected}). Başka bir deneme seç; havuz büyüdükçe bu deneme de açılacak.`
        );
        return;
      }
      const id = await this.svc.create(user.uid, t, a);
      await this.router.navigate(['/deneme', id]);
    } catch (err) {
      console.error('[Deneme] build failed:', err);
      this.error.set('Deneme hazırlanamadı. İnternet bağlantını kontrol edip tekrar dene.');
    } finally {
      this.building.set(null);
    }
  }

  async remove(row: Row) {
    const user = this.user();
    if (!user || !confirm(`“${row.title}” silinsin mi?`)) return;
    await this.svc.remove(user.uid, row.id).catch(() => undefined);
    this.history.update((list) => list.filter((h) => h.id !== row.id));
  }

  questionsOf(row: Row): number {
    return row.sessions.reduce((n, s) => n + s.sections.reduce((m, x) => m + x.questionIds.length, 0), 0);
  }

  date(ms: number): string {
    return new Date(ms).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  statusText(row: Row): string {
    if (row.status === 'ready') return 'Başlanmadı';
    if (row.status === 'break') return `Ara · ${row.current + 1}. oturum bekliyor`;
    return 'Devam ediyor';
  }
}

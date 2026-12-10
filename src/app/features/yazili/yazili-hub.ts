import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom, take } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { YaziliService } from '../../core/services/yazili';
import { TestCategory } from '../../models/test-category';
import { YAZILI_MAX_ITEMS, YaziliDoc, YaziliDraft, gradeBand, yaziliDefaults, yaziliTerms } from '../../core/yazili';
import { schoolYear } from '../../core/paper-exam';

type Row = YaziliDoc & { id: string };
const SCHOOL_KEY = 'odv-yazili-school';

/** /yazili — Okul Yazılısı: ders + ünite seç, taslağı gör, kağıt görünümünde sınava gir. */
@Component({
  selector: 'app-yazili-hub',
  imports: [FormsModule, RouterLink],
  templateUrl: './yazili-hub.html',
  styleUrl: './yazili-hub.scss',
})
export class YaziliHub {
  private auth = inject(AuthService);
  private svc = inject(YaziliService);
  private router = inject(Router);

  user = toSignal(this.auth.appUser$, { initialValue: null });
  readonly gradeChoices = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  readonly terms = yaziliTerms(schoolYear());
  readonly maxItems = YAZILI_MAX_ITEMS;

  /** null until known; -1 = needs a choice. */
  grade = signal<number | null>(null);
  cats = signal<TestCategory[]>([]);
  catsLoading = signal(false);
  subject = signal<string | null>(null);
  selected = signal<ReadonlySet<string>>(new Set());
  testCount = signal(10);
  klasikCount = signal(5);
  minutes = signal(40);
  term = signal(this.terms[0]);
  school = signal(localStorage.getItem(SCHOOL_KEY) ?? '');

  draft = signal<YaziliDraft | null>(null);
  building = signal(false);
  starting = signal(false);
  error = signal<string | null>(null);
  history = signal<Row[]>([]);

  subjects = computed(() => [...new Set(this.cats().map((c) => c.subject))]);
  units = computed(() => this.cats().filter((c) => c.subject === this.subject()));
  selectedUnits = computed(() => this.units().filter((c) => this.selected().has(c.id)));
  total = computed(() => this.testCount() + this.klasikCount());
  active = computed(() => this.history().filter((h) => h.status !== 'graded'));
  done = computed(() => this.history().filter((h) => h.status === 'graded'));
  draftTest = computed(() => this.draft()?.items.filter((i) => i.type === 'test') ?? []);
  draftKlasik = computed(() => this.draft()?.items.filter((i) => i.type === 'klasik') ?? []);

  constructor() {
    void this.load();
  }

  private async load() {
    const user = await firstValueFrom(this.auth.appUser$.pipe(filter((u) => u !== undefined), take(1)));
    if (!user) return;
    if (!this.school() && user.school) this.school.set(user.school);
    const g = user.grade ?? -1;
    void this.setGrade(g >= 1 && g <= 12 ? g : -1);
    try {
      this.history.set(await this.svc.history(user.uid));
    } catch (err) {
      console.warn('[Yazılı] history failed:', err);
    }
  }

  async setGrade(g: number) {
    this.grade.set(g);
    this.subject.set(null);
    this.selected.set(new Set());
    this.draft.set(null);
    this.cats.set([]);
    if (g < 1) return;
    const d = yaziliDefaults(g);
    this.testCount.set(d.test);
    this.klasikCount.set(d.klasik);
    this.minutes.set(d.minutes);
    this.catsLoading.set(true);
    try {
      this.cats.set(await this.svc.categories(g));
    } catch (err) {
      console.error('[Yazılı] categories failed:', err);
      this.error.set('Üniteler yüklenemedi. İnternet bağlantını kontrol et.');
    } finally {
      this.catsLoading.set(false);
    }
  }

  pickSubject(s: string) {
    this.subject.set(s);
    // Okulda 1. yazılı genelde ilk üniteleri kapsar: ilk ikisi hazır seçili gelsin.
    this.selected.set(new Set(this.cats().filter((c) => c.subject === s).slice(0, 2).map((c) => c.id)));
    this.draft.set(null);
    this.error.set(null);
  }

  toggleUnit(id: string) {
    const next = new Set(this.selected());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.selected.set(next);
    this.draft.set(null);
  }

  selectAll(on: boolean) {
    this.selected.set(new Set(on ? this.units().map((c) => c.id) : []));
    this.draft.set(null);
  }

  setCount(kind: 'test' | 'klasik', v: number) {
    const n = Math.max(0, Math.min(kind === 'test' ? 25 : 10, Math.round(+v || 0)));
    (kind === 'test' ? this.testCount : this.klasikCount).set(n);
    this.draft.set(null);
  }

  async makeDraft() {
    const user = this.user();
    const units = this.selectedUnits();
    if (!user || !units.length || this.building() || this.total() < 1) return;
    this.building.set(true);
    this.error.set(null);
    try {
      const d = await this.svc.build(units, user.uid, this.testCount(), this.klasikCount());
      if (d.items.length < Math.min(5, this.total())) {
        this.error.set(
          `Seçtiğin ünitelerde henüz yeterli soru yok (${d.items.length}/${this.total()}). Başka ünite ekle ya da soru sayısını azalt.`
        );
        this.draft.set(null);
        return;
      }
      this.draft.set(d);
    } catch (err) {
      console.error('[Yazılı] build failed:', err);
      this.error.set('Sınav taslağı hazırlanamadı. Tekrar dene.');
    } finally {
      this.building.set(false);
    }
  }

  async start() {
    const user = this.user();
    const d = this.draft();
    const g = this.grade();
    if (!user || !d || g == null || g < 1 || this.starting()) return;
    this.starting.set(true);
    localStorage.setItem(SCHOOL_KEY, this.school().trim());
    try {
      const id = await this.svc.create(
        user.uid,
        {
          title: `${this.subject()} Yazılısı`.slice(0, 80),
          term: this.term(),
          school: this.school().trim().slice(0, 80),
          grade: g,
          subject: this.subject() ?? '',
          minutes: this.minutes(),
        },
        d
      );
      await this.router.navigate(['/yazili', id]);
    } catch (err) {
      console.error('[Yazılı] create failed:', err);
      this.error.set('Sınav kağıdı kaydedilemedi. Tekrar dene.');
    } finally {
      this.starting.set(false);
    }
  }

  async remove(row: Row) {
    const user = this.user();
    if (!user || !confirm(`“${row.title}” silinsin mi?`)) return;
    await this.svc.remove(user.uid, row.id).catch(() => undefined);
    this.history.update((list) => list.filter((h) => h.id !== row.id));
  }

  pointsOf(items: { points: number }[]): number {
    return items.reduce((n, i) => n + i.points, 0);
  }

  /** "5 puan" or "5-6 puan" when the remainder made some questions a point heavier. */
  eachPoints(items: { points: number }[]): string {
    if (!items.length) return '';
    const lo = Math.min(...items.map((i) => i.points));
    const hi = Math.max(...items.map((i) => i.points));
    return lo === hi ? `${lo} puan` : `${lo}-${hi} puan`;
  }

  band(row: Row) {
    return row.result ? gradeBand(row.result.score, row.grade) : null;
  }

  unitNames(units: { name: string }[]): string {
    return units.map((u) => u.name).join(' · ');
  }

  date(ms: number): string {
    return new Date(ms).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  statusText(row: Row): string {
    if (row.status === 'ready') return 'Başlanmadı';
    if (row.status === 'done') return 'Klasik sorular değerlendirme bekliyor';
    return 'Sınav sürüyor';
  }
}

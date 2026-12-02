import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { RubricService } from '../../../core/services/rubric';
import {
  PRINT_RUBRIC_KEY, RUBRIC_MAX_CRITERIA, RUBRIC_MAX_LEVELS, RUBRIC_PRESETS, Rubric, RubricPrint, SavedRubric,
  blankRubric, cleanRubric, rubricMax, validateRubric,
} from '../../../core/rubric';

/** /ogretmen/rubrikler: dereceli puanlama anahtarları (hazır şablonlar + kendi ölçeklerim). */
@Component({
  selector: 'app-rubric-library',
  imports: [FormsModule, RouterLink],
  templateUrl: './rubric-library.html',
  styleUrl: './rubric-library.scss',
})
export class RubricLibrary {
  private auth = inject(AuthService);
  private svc = inject(RubricService);
  private router = inject(Router);

  readonly presets = RUBRIC_PRESETS;
  readonly maxCriteria = RUBRIC_MAX_CRITERIA;
  readonly maxLevels = RUBRIC_MAX_LEVELS;

  user = toSignal(this.auth.appUser$, { initialValue: null });
  mine = toSignal(this.auth.appUser$.pipe(switchMap((u) => (u ? this.svc.mine(u.uid) : of([])))), { initialValue: [] as SavedRubric[] });

  editingId = signal<string | null>(null);
  draft = signal<Rubric | null>(null);
  showCells = signal(false);
  errors = signal<string[]>([]);
  notice = signal<string | null>(null);
  busy = signal(false);
  max = computed(() => (this.draft() ? rubricMax(this.draft()!) : 0));

  open(r: Rubric, id: string | null) {
    const copy = structuredClone(cleanRubric(r));
    if (!id) copy.title = copy.title || '';
    this.draft.set(copy);
    this.editingId.set(id);
    this.showCells.set(copy.criteria.some((c) => c.cells?.some((t) => t)));
    this.errors.set([]);
    this.notice.set(null);
  }

  fromPreset(p: Rubric) {
    this.open(p, null);
  }

  newBlank() {
    this.open(blankRubric(), null);
  }

  private edit(fn: (r: Rubric) => void) {
    const r = structuredClone(this.draft()!);
    fn(r);
    this.draft.set(r);
  }

  setTitle(v: string) { this.edit((r) => (r.title = v)); }
  setLevel(i: number, key: 'label' | 'points', v: string) {
    this.edit((r) => {
      if (key === 'points') r.levels[i].points = Number(v);
      else r.levels[i].label = v;
    });
  }
  addLevel() {
    this.edit((r) => {
      if (r.levels.length >= RUBRIC_MAX_LEVELS) return;
      const last = r.levels[r.levels.length - 1];
      r.levels.push({ label: 'Yetersiz', points: Math.max(0, (last?.points ?? 1) - 1) });
    });
  }
  removeLevel(i: number) {
    this.edit((r) => {
      if (r.levels.length <= 2) return;
      r.levels.splice(i, 1);
      r.criteria.forEach((c) => c.cells?.splice(i, 1));
    });
  }
  setCriterion(i: number, v: string) { this.edit((r) => (r.criteria[i].name = v)); }
  setCell(i: number, l: number, v: string) {
    this.edit((r) => {
      const cells = r.criteria[i].cells ?? new Array(r.levels.length).fill('');
      cells[l] = v;
      r.criteria[i].cells = cells;
    });
  }
  addCriterion() { this.edit((r) => r.criteria.length < RUBRIC_MAX_CRITERIA && r.criteria.push({ name: '' })); }
  removeCriterion(i: number) { this.edit((r) => r.criteria.splice(i, 1)); }
  moveCriterion(i: number, d: -1 | 1) {
    this.edit((r) => {
      const j = i + d;
      if (j < 0 || j >= r.criteria.length) return;
      [r.criteria[i], r.criteria[j]] = [r.criteria[j], r.criteria[i]];
    });
  }

  async save() {
    const u = this.user();
    const r = this.draft();
    if (!u || !r) return;
    const errs = validateRubric(r);
    this.errors.set(errs);
    if (errs.length) return;
    this.busy.set(true);
    try {
      const id = await this.svc.save(u.uid, r, this.editingId() ?? undefined);
      this.editingId.set(id);
      this.notice.set('Ölçek kaydedildi. Not defterinde sütun eklerken seçebilirsiniz.');
    } catch {
      this.errors.set(['Kaydedilemedi, tekrar deneyin.']);
    } finally {
      this.busy.set(false);
    }
  }

  async remove(r: SavedRubric) {
    if (!confirm(`"${r.title}" silinsin mi? Bu ölçekle verilmiş notlar not defterinde kalır.`)) return;
    await this.svc.remove(r.id).catch(() => this.errors.set(['Silinemedi.']));
    if (this.editingId() === r.id) {
      this.draft.set(null);
      this.editingId.set(null);
    }
  }

  printBlank() {
    const r = this.draft();
    if (!r) return;
    const data: RubricPrint = { rubric: cleanRubric(r), className: '', columnTitle: '', students: [] };
    sessionStorage.setItem(PRINT_RUBRIC_KEY, JSON.stringify(data));
    this.router.navigate(['/ogretmen/olcek-yazdir']);
  }
}

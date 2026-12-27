import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  ALL_SCIENTIST_WORKS,
  compareScientists,
  filterScientists,
  filterWorks,
  getContemporaries,
  getEraById,
  getFieldById,
  getScientistBySlug,
  SCIENCE_ERAS,
  SCIENCE_FIELDS,
  ScienceEra,
  ScienceEraId,
  ScienceField,
  ScienceFieldId,
  Scientist,
  scientistInitials,
  scientistLifespanYears,
  SCIENTISTS,
  WORK_TYPE_LABELS,
  WorkType,
} from '../../core/scientists';

type ScientistsMode = 'catalog' | 'roadmap' | 'works' | 'compare';
type TourSpeed = 'slow' | 'normal' | 'fast';

interface EraGroup {
  era: ScienceEra;
  scientists: Scientist[];
}

interface ComparePreset {
  label: string;
  left: string;
  right: string;
}

const COMPARE_PRESETS: readonly ComparePreset[] = [
  { label: 'Newton vs Einstein', left: 'isaac-newton', right: 'albert-einstein' },
  { label: 'Tesla vs Edison', left: 'nikola-tesla', right: 'thomas-edison' },
  { label: 'İbn-i Sina vs Hipokrat', left: 'ibni-sina', right: 'hipokrat' },
  { label: 'İbnü’n-Nefis vs Harvey', left: 'ibnun-nefis', right: 'william-harvey' },
  { label: 'Mendeleyev vs Moseley', left: 'dmitri-mendeleyev', right: 'henry-moseley' },
  { label: 'Dalton vs Rutherford', left: 'john-dalton', right: 'ernest-rutherford' },
  { label: 'El-Harezmi vs Alan Turing', left: 'el-harezmi', right: 'alan-turing' },
  { label: 'Marie Curie vs Aziz Sancar', left: 'marie-curie', right: 'aziz-sancar' },
  { label: 'El-Cezeri vs Da Vinci', left: 'el-cezeri', right: 'leonardo-da-vinci' },
  { label: 'Ohm vs Faraday', left: 'georg-simon-ohm', right: 'michael-faraday' },
];

const TOUR_SPEED_MS: Record<TourSpeed, number> = {
  slow: 3600,
  normal: 2200,
  fast: 1200,
};

@Component({
  selector: 'app-scientists',
  imports: [FormsModule],
  templateUrl: './scientists.html',
  styleUrl: './scientists.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScientistsPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly hostRef = inject(ElementRef<HTMLElement>);

  readonly eras = SCIENCE_ERAS;
  readonly fields = SCIENCE_FIELDS;
  readonly allScientists = SCIENTISTS;
  readonly totalWorksCount = ALL_SCIENTIST_WORKS.length;
  readonly comparePresets = COMPARE_PRESETS;
  readonly workTypeLabels = WORK_TYPE_LABELS;
  readonly workTypeList: readonly { id: WorkType | 'all'; label: string }[] = [
    { id: 'all', label: 'Tümü' },
    { id: 'bulus', label: '💡 Buluş / İcat' },
    { id: 'kesif', label: '🔬 Keşif' },
    { id: 'teori', label: '📐 Teori / Yasa' },
    { id: 'eser', label: '📘 Eser / Kitap' },
  ];

  readonly mode = signal<ScientistsMode>('catalog');
  readonly activeEra = signal<ScienceEraId | 'all'>('all');
  readonly activeField = signal<ScienceFieldId | 'all'>('all');
  readonly onlyTurkish = signal(false);
  readonly search = signal('');
  readonly activeWorkType = signal<WorkType | 'all'>('all');
  readonly selectedScientist = signal<Scientist | null>(null);

  // Compare state
  readonly compareLeftSlug = signal('isaac-newton');
  readonly compareRightSlug = signal('albert-einstein');

  // Animated Chronological Roadmap Tour state
  readonly tourPlaying = signal(false);
  readonly tourIndex = signal(0);
  readonly tourSpeed = signal<TourSpeed>('normal');
  private tourTimer: ReturnType<typeof setInterval> | null = null;

  readonly turkishCount = SCIENTISTS.filter((s) => s.isTurkishIslamic).length;

  readonly filteredScientists = computed(() =>
    filterScientists(this.activeEra(), this.activeField(), this.onlyTurkish(), this.search()),
  );

  readonly groupedScientists = computed<EraGroup[]>(() => {
    const list = this.filteredScientists();
    const groups: EraGroup[] = [];
    for (const era of this.eras) {
      const items = list.filter((s) => s.eraId === era.id);
      if (items.length > 0) groups.push({ era, scientists: items });
    }
    return groups;
  });

  /** Kronolojik yol haritası listesi (her zaman kronolojik sırada, dönem/alan/arama filtreli). */
  readonly roadmapScientists = computed(() => this.filteredScientists());

  readonly activeTourScientist = computed<Scientist | null>(() => {
    const list = this.roadmapScientists();
    if (list.length === 0) return null;
    const idx = Math.min(this.tourIndex(), list.length - 1);
    return list[idx] ?? null;
  });

  readonly tourProgressPercent = computed(() => {
    const total = this.roadmapScientists().length;
    if (total <= 1) return total === 1 ? 100 : 0;
    const idx = Math.min(this.tourIndex(), total - 1);
    return Math.round(((idx + 1) / total) * 100);
  });

  readonly filteredWorks = computed(() =>
    filterWorks(this.activeWorkType(), this.activeField(), this.onlyTurkish(), this.search()),
  );

  readonly activeEraInfo = computed<ScienceEra | null>(() => {
    const id = this.activeEra();
    return id === 'all' ? null : getEraById(id);
  });

  readonly compareLeft = computed<Scientist>(
    () => getScientistBySlug(this.compareLeftSlug()) ?? this.allScientists[37],
  );

  readonly compareRight = computed<Scientist>(
    () => getScientistBySlug(this.compareRightSlug()) ?? this.allScientists[63],
  );

  readonly compareInsights = computed(() =>
    compareScientists(this.compareLeft(), this.compareRight()),
  );

  readonly prevScientist = computed<Scientist | null>(() => {
    const cur = this.selectedScientist();
    if (!cur || cur.order <= 1) return null;
    return this.allScientists[cur.order - 2] ?? null;
  });

  readonly nextScientist = computed<Scientist | null>(() => {
    const cur = this.selectedScientist();
    if (!cur || cur.order >= this.allScientists.length) return null;
    return this.allScientists[cur.order] ?? null;
  });

  readonly selectedContemporaries = computed<Scientist[]>(() => {
    const cur = this.selectedScientist();
    return cur ? getContemporaries(cur, 6) : [];
  });

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const slug = params.get('slug');
      this.selectedScientist.set(slug ? getScientistBySlug(slug) : null);
    });

    this.destroyRef.onDestroy(() => this.stopTour());
  }

  eraOf(s: Scientist): ScienceEra {
    return getEraById(s.eraId);
  }

  eraById(id: ScienceEraId): ScienceEra {
    return getEraById(id);
  }

  fieldOf(id: ScienceFieldId): ScienceField {
    return getFieldById(id);
  }

  initials(name: string): string {
    return scientistInitials(name);
  }

  lifespanYears(s: Scientist): number {
    return scientistLifespanYears(s);
  }

  lifespanPercent(s: Scientist): number {
    return Math.max(12, Math.min(100, Math.round((scientistLifespanYears(s) / 105) * 100)));
  }

  eraCount(id: ScienceEraId): number {
    return this.allScientists.filter((s) => s.eraId === id).length;
  }

  switchMode(next: ScientistsMode): void {
    if (next !== 'roadmap') this.stopTour();
    this.mode.set(next);
  }

  selectEra(id: ScienceEraId | 'all'): void {
    this.activeEra.set(id);
    this.tourIndex.set(0);
  }

  selectField(id: ScienceFieldId | 'all'): void {
    this.activeField.set(id);
    this.tourIndex.set(0);
  }

  toggleTurkish(): void {
    this.onlyTurkish.update((v) => !v);
    this.tourIndex.set(0);
  }

  clearSearch(): void {
    this.search.set('');
    this.tourIndex.set(0);
  }

  resetAllFilters(): void {
    this.search.set('');
    this.activeEra.set('all');
    this.activeField.set('all');
    this.onlyTurkish.set(false);
    this.activeWorkType.set('all');
    this.tourIndex.set(0);
  }

  openScientist(s: Scientist): void {
    this.stopTour();
    this.selectedScientist.set(s);
    void this.router.navigate(['/bilim-insanlari', s.slug]);
  }

  openScientistBySlug(slug: string): void {
    const found = getScientistBySlug(slug);
    if (found) this.openScientist(found);
  }

  closeScientist(): void {
    this.selectedScientist.set(null);
    void this.router.navigate(['/bilim-insanlari']);
  }

  goPrevScientist(): void {
    const prev = this.prevScientist();
    if (prev) this.openScientist(prev);
  }

  goNextScientist(): void {
    const next = this.nextScientist();
    if (next) this.openScientist(next);
  }

  sendToCompare(s: Scientist, ev?: Event): void {
    ev?.stopPropagation();
    if (this.compareLeftSlug() !== s.slug) {
      this.compareRightSlug.set(this.compareLeftSlug());
      this.compareLeftSlug.set(s.slug);
    }
    this.selectedScientist.set(null);
    this.switchMode('compare');
    void this.router.navigate(['/bilim-insanlari']);
  }

  comparePair(left: Scientist, right: Scientist, ev?: Event): void {
    ev?.stopPropagation();
    this.compareLeftSlug.set(left.slug);
    this.compareRightSlug.set(right.slug);
    this.selectedScientist.set(null);
    this.switchMode('compare');
    void this.router.navigate(['/bilim-insanlari']);
  }

  applyComparePreset(preset: ComparePreset): void {
    this.compareLeftSlug.set(preset.left);
    this.compareRightSlug.set(preset.right);
  }

  swapCompared(): void {
    const left = this.compareLeftSlug();
    this.compareLeftSlug.set(this.compareRightSlug());
    this.compareRightSlug.set(left);
  }

  // ---- Animated Chronological Roadmap Tour ----
  toggleTour(): void {
    if (this.tourPlaying()) {
      this.stopTour();
    } else {
      this.startTour();
    }
  }

  startTour(): void {
    const list = this.roadmapScientists();
    if (list.length === 0) return;
    if (this.tourIndex() >= list.length - 1) {
      this.tourIndex.set(0);
    }
    this.tourPlaying.set(true);
    this.scrollToRoadmapNode(this.tourIndex());
    this.restartTourInterval();
  }

  stopTour(): void {
    this.tourPlaying.set(false);
    if (this.tourTimer) {
      clearInterval(this.tourTimer);
      this.tourTimer = null;
    }
  }

  restartTour(): void {
    this.stopTour();
    this.tourIndex.set(0);
    this.scrollToRoadmapNode(0);
  }

  setTourSpeed(speed: TourSpeed): void {
    this.tourSpeed.set(speed);
    if (this.tourPlaying()) {
      this.restartTourInterval();
    }
  }

  stepTour(delta: number): void {
    const list = this.roadmapScientists();
    if (list.length === 0) return;
    const next = Math.max(0, Math.min(list.length - 1, this.tourIndex() + delta));
    this.tourIndex.set(next);
    this.scrollToRoadmapNode(next);
  }

  focusRoadmapIndex(index: number): void {
    this.tourIndex.set(index);
  }

  jumpToRoadmapEra(eraId: ScienceEraId): void {
    const list = this.roadmapScientists();
    const idx = list.findIndex((s) => s.eraId === eraId);
    if (idx !== -1) {
      this.tourIndex.set(idx);
      this.scrollToRoadmapNode(idx);
    }
  }

  isFirstOfEraInRoadmap(index: number): boolean {
    const list = this.roadmapScientists();
    if (index === 0) return true;
    return list[index]?.eraId !== list[index - 1]?.eraId;
  }

  private restartTourInterval(): void {
    if (this.tourTimer) clearInterval(this.tourTimer);
    this.tourTimer = setInterval(() => {
      const list = this.roadmapScientists();
      if (list.length === 0) {
        this.stopTour();
        return;
      }
      const next = this.tourIndex() + 1;
      if (next >= list.length) {
        this.stopTour();
        return;
      }
      this.tourIndex.set(next);
      this.scrollToRoadmapNode(next);
    }, TOUR_SPEED_MS[this.tourSpeed()]);
  }

  private scrollToRoadmapNode(index: number): void {
    const s = this.roadmapScientists()[index];
    if (!s) return;
    const el = this.hostRef.nativeElement.querySelector(
      `[data-roadmap-slug="${s.slug}"]`,
    ) as HTMLElement | null;
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.selectedScientist()) return;
    if (event.key === 'Escape') {
      this.closeScientist();
    } else if (event.key === 'ArrowLeft') {
      this.goPrevScientist();
    } else if (event.key === 'ArrowRight') {
      this.goNextScientist();
    }
  }
}

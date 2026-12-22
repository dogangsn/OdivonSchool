import { ChangeDetectionStrategy, Component, computed, DestroyRef, HostListener, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  CULTURE_CATEGORIES,
  CultureCategory,
  filterSultans,
  getEraById,
  getSultanBySlug,
  MILESTONE_CATEGORIES,
  MilestoneCategory,
  OTTOMAN_CULTURE_TOPICS,
  OTTOMAN_ERAS,
  OTTOMAN_MILESTONES,
  OTTOMAN_SULTANS,
  OttomanEra,
  OttomanEraId,
  OttomanSultan,
} from '../../core/ottoman-history';
import {
  QUIZ_LENGTHS,
  QUIZ_TOPICS,
  QuizTopicId,
  TaggedOttomanQuestion,
} from '../../core/ottoman-quiz';
import { OttomanQuizService } from '../../core/services/ottoman-quiz.service';

type HistoryMode = 'timeline' | 'milestones' | 'culture' | 'compare' | 'quiz';

interface EraGroup {
  era: OttomanEra;
  sultans: OttomanSultan[];
}

interface ComparePreset {
  label: string;
  left: string;
  right: string;
}

const COMPARE_PRESETS: readonly ComparePreset[] = [
  { label: 'Fatih vs Kanuni', left: 'fatih-sultan-mehmed', right: 'kanuni-sultan-suleyman' },
  { label: 'Osman Gazi vs Orhan Gazi', left: 'osman-gazi', right: 'orhan-gazi' },
  { label: 'Yavuz vs IV. Murad', left: 'yavuz-sultan-selim', right: 'dorduncu-murad' },
  { label: 'II. Mahmud vs II. Abdülhamid', left: 'ikinci-mahmud', right: 'ikinci-abdulhamid' },
  { label: 'III. Selim vs Abdülmecid', left: 'ucuncu-selim', right: 'abdulmecid' },
];

@Component({
  selector: 'app-ottoman-history',
  imports: [FormsModule],
  templateUrl: './ottoman-history.html',
  styleUrl: './ottoman-history.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OttomanHistoryPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly quizService = inject(OttomanQuizService);

  readonly eras = OTTOMAN_ERAS;
  readonly allSultans = OTTOMAN_SULTANS;
  readonly milestoneCategories = MILESTONE_CATEGORIES;
  readonly cultureCategories = CULTURE_CATEGORIES;
  readonly quizTopics = QUIZ_TOPICS;
  readonly quizLengths = QUIZ_LENGTHS;
  readonly comparePresets = COMPARE_PRESETS;
  readonly maxReignYears = 46;

  readonly mode = signal<HistoryMode>('timeline');
  readonly activeEra = signal<OttomanEraId | 'all'>('all');
  readonly search = signal('');
  readonly selectedSultan = signal<OttomanSultan | null>(null);

  readonly activeMilestoneCat = signal<MilestoneCategory | 'all'>('all');
  readonly activeCultureCat = signal<CultureCategory | 'all'>('all');

  readonly compareLeftSlug = signal('fatih-sultan-mehmed');
  readonly compareRightSlug = signal('kanuni-sultan-suleyman');

  // Quiz state (Firestore-backed)
  readonly quizTopic = signal<QuizTopicId>('all');
  readonly quizLength = signal<number>(10);
  readonly quizLoading = signal(false);
  readonly quizDbCount = signal(0);
  readonly totalQuizPoolSize = signal(0);
  readonly quizQuestions = signal<TaggedOttomanQuestion[]>([]);
  readonly quizIndex = signal(0);
  readonly quizChosen = signal<number | null>(null);
  readonly quizScore = signal(0);
  readonly quizStreak = signal(0);
  readonly quizBestStreak = signal(0);
  readonly quizFinished = signal(false);

  readonly filteredSultans = computed(() => filterSultans(this.activeEra(), this.search()));

  readonly groupedSultans = computed<EraGroup[]>(() => {
    const list = this.filteredSultans();
    const groups: EraGroup[] = [];
    for (const era of this.eras) {
      const items = list.filter((s) => s.eraId === era.id);
      if (items.length > 0) groups.push({ era, sultans: items });
    }
    return groups;
  });

  readonly filteredMilestones = computed(() => {
    const cat = this.activeMilestoneCat();
    const q = this.search().trim().toLocaleLowerCase('tr');
    return OTTOMAN_MILESTONES.filter((m) => {
      if (cat !== 'all' && m.category !== cat) return false;
      if (!q) return true;
      return `${m.year} ${m.title} ${m.sultanName} ${m.summary} ${m.significance}`
        .toLocaleLowerCase('tr')
        .includes(q);
    });
  });

  readonly filteredCultureTopics = computed(() => {
    const cat = this.activeCultureCat();
    return cat === 'all'
      ? OTTOMAN_CULTURE_TOPICS
      : OTTOMAN_CULTURE_TOPICS.filter((t) => t.category === cat);
  });

  readonly compareLeft = computed<OttomanSultan>(
    () => getSultanBySlug(this.compareLeftSlug()) ?? this.allSultans[6],
  );

  readonly compareRight = computed<OttomanSultan>(
    () => getSultanBySlug(this.compareRightSlug()) ?? this.allSultans[9],
  );

  readonly compareInsights = computed(() => {
    const a = this.compareLeft();
    const b = this.compareRight();
    const reignDiff = Math.abs(a.reignYears - b.reignYears);
    const longer =
      a.reignYears === b.reignYears
        ? 'Eşit saltanat süresi'
        : a.reignYears > b.reignYears
          ? `${a.name} (+${reignDiff} yıl daha uzun)`
          : `${b.name} (+${reignDiff} yıl daha uzun)`;

    const orderDiff = Math.abs(a.order - b.order);
    const yearGap = Math.abs(a.reignStart - b.reignStart);
    const sameEra = a.eraId === b.eraId;

    return {
      longer,
      sameEra,
      eraNote: sameEra
        ? `İkisi de ${getEraById(a.eraId).name} padişahıdır`
        : `${getEraById(a.eraId).shortName} ↔ ${getEraById(b.eraId).shortName} dönemleri`,
      gapNote:
        orderDiff === 0
          ? 'Aynı padişah seçili'
          : `Aralarında ${orderDiff} sıra ve ${yearGap} yıl var`,
      leftAccessionAge: this.accessionAge(a),
      rightAccessionAge: this.accessionAge(b),
      leftLifespan: this.lifespan(a),
      rightLifespan: this.lifespan(b),
    };
  });

  readonly activeEraInfo = computed<OttomanEra | null>(() => {
    const id = this.activeEra();
    return id === 'all' ? null : getEraById(id);
  });

  readonly prevSultan = computed<OttomanSultan | null>(() => {
    const current = this.selectedSultan();
    if (!current || current.order <= 1) return null;
    return this.allSultans[current.order - 2] ?? null;
  });

  readonly nextSultan = computed<OttomanSultan | null>(() => {
    const current = this.selectedSultan();
    if (!current || current.order >= this.allSultans.length) return null;
    return this.allSultans[current.order] ?? null;
  });

  readonly currentQuestion = computed<TaggedOttomanQuestion | null>(() => {
    const list = this.quizQuestions();
    const idx = this.quizIndex();
    return list[idx] ?? null;
  });

  readonly quizRank = computed(() => {
    const score = this.quizScore();
    const total = this.quizQuestions().length || 1;
    const pct = (score / total) * 100;
    if (pct >= 90) return { title: 'Baş Vakanüvis', badge: '👑', note: 'Osmanlı tarihine tam hâkimiyet!' };
    if (pct >= 70) return { title: 'Usta Müverrih', badge: '📜', note: 'Dönemler ve padişahlar konusunda çok iyisin.' };
    if (pct >= 50) return { title: 'Tarih Kâşifi', badge: '🧭', note: 'Güzel bir başlangıç, detayları inceleyerek zirveye çıkabilirsin.' };
    return { title: 'Genç Talebe', badge: '📚', note: 'Zaman çizelgesinden padişahların hayatlarını okuyup tekrar dene!' };
  });

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const slug = params.get('slug');
      this.selectedSultan.set(slug ? getSultanBySlug(slug) : null);
    });
  }

  portraitUrl(slug: string): string {
    return `osmanli/${slug}.jpg`;
  }

  accessionAge(s: OttomanSultan): string {
    const birth = Number.parseInt(s.birthYear, 10);
    if (Number.isNaN(birth)) return '—';
    const firstYear = Number.parseInt(s.reignLabel.slice(0, 4), 10) || s.reignStart;
    return `${Math.max(1, firstYear - birth)} yaş`;
  }

  lifespan(s: OttomanSultan): string {
    const birth = Number.parseInt(s.birthYear, 10);
    const death = Number.parseInt(s.deathYear, 10);
    if (Number.isNaN(birth) || Number.isNaN(death)) return '—';
    return `${death - birth} yıl`;
  }

  eraCount(id: OttomanEraId): number {
    return this.allSultans.filter((s) => s.eraId === id).length;
  }

  eraOf(sultan: OttomanSultan): OttomanEra {
    return getEraById(sultan.eraId);
  }

  eraById(id: OttomanEraId): OttomanEra {
    return getEraById(id);
  }

  outcomeLabel(outcome: 'zafer' | 'donum' | 'anlasma' | 'reform'): string {
    switch (outcome) {
      case 'zafer':
        return 'Zafer';
      case 'donum':
        return 'Dönüm Noktası';
      case 'anlasma':
        return 'Antlaşma';
      case 'reform':
        return 'Islahat / Ferman';
    }
  }

  reignPercent(sultan: OttomanSultan): number {
    if (sultan.reignYears <= 0) return 4;
    return Math.max(6, Math.min(100, Math.round((sultan.reignYears / this.maxReignYears) * 100)));
  }

  selectEra(id: OttomanEraId | 'all'): void {
    this.activeEra.set(id);
  }

  clearSearch(): void {
    this.search.set('');
  }

  openSultan(sultan: OttomanSultan): void {
    this.selectedSultan.set(sultan);
    void this.router.navigate(['/osmanli-tarihi', sultan.slug]);
  }

  openSultanBySlug(slug: string): void {
    const found = getSultanBySlug(slug);
    if (found) this.openSultan(found);
  }

  closeSultan(): void {
    this.selectedSultan.set(null);
    void this.router.navigate(['/osmanli-tarihi']);
  }

  goPrevSultan(): void {
    const prev = this.prevSultan();
    if (prev) this.openSultan(prev);
  }

  goNextSultan(): void {
    const next = this.nextSultan();
    if (next) this.openSultan(next);
  }

  applyComparePreset(preset: ComparePreset): void {
    this.compareLeftSlug.set(preset.left);
    this.compareRightSlug.set(preset.right);
  }

  swapComparedSultans(): void {
    const left = this.compareLeftSlug();
    this.compareLeftSlug.set(this.compareRightSlug());
    this.compareRightSlug.set(left);
  }

  switchMode(next: HistoryMode): void {
    this.mode.set(next);
    if (next === 'quiz' && this.quizQuestions().length === 0) {
      void this.startQuiz();
    }
  }

  selectQuizTopic(topic: QuizTopicId): void {
    this.quizTopic.set(topic);
    void this.startQuiz();
  }

  selectQuizLength(len: number): void {
    this.quizLength.set(len);
    void this.startQuiz();
  }

  async startQuiz(forceRefresh = false): Promise<void> {
    this.quizLoading.set(true);
    this.quizIndex.set(0);
    this.quizChosen.set(null);
    this.quizScore.set(0);
    this.quizStreak.set(0);
    this.quizBestStreak.set(0);
    this.quizFinished.set(false);
    try {
      const res = await this.quizService.getQuiz(this.quizLength(), this.quizTopic(), forceRefresh);
      this.quizQuestions.set(res.questions);
      this.quizDbCount.set(res.dbCount);
      this.totalQuizPoolSize.set(res.totalPoolCount);
    } finally {
      this.quizLoading.set(false);
    }
  }

  answerQuiz(optionIndex: number): void {
    if (this.quizChosen() !== null) return;
    const q = this.currentQuestion();
    if (!q) return;
    this.quizChosen.set(optionIndex);
    if (optionIndex === q.correctIndex) {
      this.quizScore.update((v) => v + 1);
      this.quizStreak.update((v) => v + 1);
      if (this.quizStreak() > this.quizBestStreak()) {
        this.quizBestStreak.set(this.quizStreak());
      }
    } else {
      this.quizStreak.set(0);
    }
  }

  nextQuizQuestion(): void {
    const nextIdx = this.quizIndex() + 1;
    if (nextIdx >= this.quizQuestions().length) {
      this.quizFinished.set(true);
    } else {
      this.quizIndex.set(nextIdx);
      this.quizChosen.set(null);
    }
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.selectedSultan()) return;
    if (event.key === 'Escape') {
      this.closeSultan();
    } else if (event.key === 'ArrowLeft') {
      this.goPrevSultan();
    } else if (event.key === 'ArrowRight') {
      this.goNextSultan();
    }
  }
}

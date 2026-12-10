import { Component, HostListener, OnDestroy, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom, take } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { YaziliService } from '../../core/services/yazili';
import { LearningService, answeredPool } from '../../core/services/learning';
import { GameProgressService } from '../../core/services/game-progress';
import {
  KLASIK_MAX_CHARS,
  YaziliDoc,
  YaziliItem,
  YaziliMark,
  autoMarks,
  correctText,
  gradeBand,
  markPoints,
  pendingMarks,
  remainingSec,
  scoreYazili,
} from '../../core/yazili';
import { Question } from '../../models/question';

type Mode = 'loading' | 'missing' | 'intro' | 'play' | 'saving' | 'grade' | 'result';

const SAVE_DELAY_MS = 1200;

/** /yazili/:id — kağıt görünümünde yazılı, klasiklerin öz değerlendirmesi ve not. */
@Component({
  selector: 'app-yazili-play',
  imports: [RouterLink],
  templateUrl: './yazili-play.html',
  styleUrl: './yazili-play.scss',
})
export class YaziliPlay implements OnDestroy {
  private route = inject(ActivatedRoute);
  private auth = inject(AuthService);
  private svc = inject(YaziliService);
  private learning = inject(LearningService);
  private progress = inject(GameProgressService);

  user = toSignal(this.auth.appUser$, { initialValue: null });
  id = this.route.snapshot.paramMap.get('id') ?? '';
  mode = signal<Mode>('loading');
  error = signal<string | null>(null);
  info = signal<string | null>(null);
  doc = signal<YaziliDoc | null>(null);
  questions = signal<Map<string, Question>>(new Map());
  answers = signal<Record<string, string>>({});
  marks = signal<Record<string, YaziliMark>>({});
  /** Marks set automatically (exact match / empty), shown as such. */
  autoSet = signal<ReadonlySet<string>>(new Set());
  remaining = signal(0);

  readonly letters = ['A', 'B', 'C', 'D', 'E'];
  readonly maxChars = KLASIK_MAX_CHARS;
  private timer: ReturnType<typeof setInterval> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;

  testItems = computed(() => this.doc()?.items.filter((i) => i.type === 'test') ?? []);
  klasikItems = computed(() => this.doc()?.items.filter((i) => i.type === 'klasik') ?? []);
  answered = computed(() => (this.doc()?.items ?? []).filter((i) => (this.answers()[i.id] ?? '').trim()).length);
  pending = computed(() => pendingMarks(this.doc()?.items ?? [], this.marks()));
  result = computed(() => this.doc()?.result ?? null);
  band = computed(() => {
    const d = this.doc();
    return d?.result ? gradeBand(d.result.score, d.grade) : null;
  });
  studentName = computed(() => this.user()?.displayName ?? '');
  clock = computed(() => {
    const s = this.remaining();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });
  lowTime = computed(() => this.mode() === 'play' && this.remaining() <= 300);
  /** Running total while grading. */
  liveScore = computed(() => {
    const d = this.doc();
    if (!d) return 0;
    return scoreYazili(d, this.answers(), this.marks(), this.questions(), 0).score;
  });

  constructor() {
    void this.load();
  }

  ngOnDestroy() {
    this.stopTimer();
    void this.flush();
  }

  @HostListener('window:beforeunload')
  onUnload() {
    void this.flush();
  }

  private async load() {
    const user = await firstValueFrom(this.auth.appUser$.pipe(filter((u) => u !== undefined), take(1)));
    if (!user) return;
    try {
      const d = await this.svc.get(user.uid, this.id);
      if (!d) {
        this.mode.set('missing');
        return;
      }
      this.doc.set(d);
      this.answers.set({ ...(d.answers ?? {}) });
      this.marks.set({ ...(d.marks ?? {}) });
      if (d.status === 'ready') {
        this.mode.set('intro');
        return;
      }
      await this.loadQuestions();
      if (d.status === 'graded') this.mode.set('result');
      else if (d.status === 'done') this.enterGrade();
      else if (remainingSec(d, Date.now()) <= 0) await this.submit(true);
      else this.enterPlay();
    } catch (err) {
      console.error('[Yazılı] load failed:', err);
      this.error.set('Yazılı yüklenemedi. İnternet bağlantını kontrol et.');
      this.mode.set('missing');
    }
  }

  private async loadQuestions() {
    const d = this.doc();
    if (!d || this.questions().size) return;
    const list = await this.svc.questions(d.items.map((i) => i.id));
    for (const q of list) q.options = [...q.options].sort((a, b) => a.id.localeCompare(b.id));
    this.questions.set(new Map(list.map((q) => [q.id, q])));
  }

  async begin() {
    const user = this.user();
    const d = this.doc();
    if (!user || !d) return;
    this.mode.set('loading');
    try {
      await this.loadQuestions();
      const patch: Partial<YaziliDoc> = { status: 'active', startedAt: Date.now() };
      await this.svc.update(user.uid, this.id, patch);
      this.doc.set({ ...d, ...patch });
      this.enterPlay();
    } catch (err) {
      console.error('[Yazılı] start failed:', err);
      this.error.set('Sınav başlatılamadı. Tekrar dene.');
      this.mode.set('intro');
    }
  }

  private enterPlay() {
    this.tick();
    this.stopTimer();
    this.timer = setInterval(() => this.tick(), 1000);
    this.mode.set('play');
    window.scrollTo({ top: 0 });
  }

  private tick() {
    const d = this.doc();
    if (!d) return;
    const left = remainingSec(d, Date.now());
    this.remaining.set(left);
    if (left <= 0 && this.mode() === 'play') void this.submit(true);
  }

  // --- answering ---
  pick(id: string, optionId: string) {
    if (this.mode() !== 'play') return;
    this.answers.update((a) => {
      const next = { ...a };
      if (next[id] === optionId) delete next[id];
      else next[id] = optionId;
      return next;
    });
    this.scheduleSave();
  }

  write(id: string, text: string) {
    if (this.mode() !== 'play') return;
    this.answers.update((a) => ({ ...a, [id]: text.slice(0, KLASIK_MAX_CHARS) }));
    this.scheduleSave();
  }

  private scheduleSave() {
    this.dirty = true;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
  }

  private async flush() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const user = this.user();
    if (!this.dirty || !user || this.doc()?.status !== 'active') return;
    this.dirty = false;
    try {
      await this.svc.update(user.uid, this.id, { answers: this.cleanAnswers() });
    } catch (err) {
      this.dirty = true;
      console.warn('[Yazılı] autosave failed:', err);
    }
  }

  private cleanAnswers(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(this.answers())) if (v && v.trim()) out[k] = v;
    return out;
  }

  // --- teslim ---
  async finish() {
    const total = this.doc()?.items.length ?? 0;
    const left = total - this.answered();
    if (!confirm(left ? `${left} soru boş. Kağıdı teslim etmek istiyor musun?` : 'Kağıdı teslim etmek istiyor musun?')) return;
    await this.submit(false);
  }

  private async submit(timeUp: boolean) {
    const user = this.user();
    const d = this.doc();
    if (!user || !d || this.mode() === 'saving') return;
    this.stopTimer();
    this.mode.set('saving');
    if (timeUp) this.info.set('Süre doldu, kağıdın toplandı.');
    await this.loadQuestions();
    const answers = this.cleanAnswers();
    const auto = autoMarks(d.items, answers, this.questions());
    const patch: Partial<YaziliDoc> = { status: 'done', answers, marks: auto, finishedAt: Date.now() };
    try {
      await this.svc.update(user.uid, this.id, patch);
      this.dirty = false;
    } catch (err) {
      console.error('[Yazılı] submit failed:', err);
      this.error.set('Kağıt kaydedilemedi ama değerlendirmeye devam edebilirsin.');
    }
    this.doc.set({ ...d, ...patch });
    this.answers.set(answers);
    this.marks.set(auto);
    this.autoSet.set(new Set(Object.keys(auto)));
    this.enterGrade();
  }

  private enterGrade() {
    const d = this.doc();
    if (!d) return;
    if (!this.autoSet().size) {
      this.autoSet.set(new Set(Object.keys(autoMarks(d.items, this.answers(), this.questions()))));
    }
    if (!this.pending().length) {
      void this.finalize();
      return;
    }
    this.mode.set('grade');
    window.scrollTo({ top: 0 });
  }

  setMark(id: string, m: YaziliMark) {
    if (this.mode() !== 'grade') return;
    this.marks.update((x) => ({ ...x, [id]: m }));
  }

  async finalize() {
    const user = this.user();
    const d = this.doc();
    if (!user || !d || this.pending().length) return;
    this.mode.set('saving');
    const qs = this.questions();
    const usedSec = d.startedAt && d.finishedAt ? Math.min(d.minutes * 60, Math.round((d.finishedAt - d.startedAt) / 1000)) : 0;
    const result = scoreYazili(d, this.answers(), this.marks(), qs, usedSec);
    const patch: Partial<YaziliDoc> = { status: 'graded', marks: this.marks(), result };
    try {
      await this.svc.update(user.uid, this.id, patch);
    } catch (err) {
      console.error('[Yazılı] result save failed:', err);
      this.error.set('Not kaydedilemedi ama aşağıda görebilirsin.');
    }
    this.doc.set({ ...d, ...patch });
    // Yanlışlar Akıllı Tekrar'a gider, çözülen sorular rotasyonda işaretlenir, günlük hedef ilerler.
    const done = d.items.filter((i) => (this.answers()[i.id] ?? '').trim() && qs.get(i.id));
    const ok = (i: YaziliItem) => (i.type === 'test' ? this.answers()[i.id] === qs.get(i.id)!.correctOptionId : this.marks()[i.id] === 'tam');
    void this.learning.record(user, done.map((i) => answeredPool(qs.get(i.id)!, ok(i))));
    void this.progress.recordStudy(user, done.length, done.filter(ok).length);
    this.mode.set('result');
    window.scrollTo({ top: 0 });
  }

  // --- template helpers ---
  q(id: string): Question | undefined {
    return this.questions().get(id);
  }

  keyText(id: string): string {
    const q = this.q(id);
    return q ? correctText(q) : '';
  }

  letterOf(q: Question | undefined, optionId: string | undefined): string {
    if (!q || !optionId) return '—';
    return this.letters[q.options.findIndex((o) => o.id === optionId)] ?? '?';
  }

  earned(item: YaziliItem): number {
    if (item.type === 'test') return this.answers()[item.id] && this.answers()[item.id] === this.q(item.id)?.correctOptionId ? item.points : 0;
    return markPoints(item.points, this.marks()[item.id]);
  }

  earnedHalf(points: number): number {
    return markPoints(points, 'yarim');
  }

  pct(earned: number, max: number): number {
    return max ? Math.round((earned / max) * 100) : 0;
  }

  duration(sec: number): string {
    const m = Math.floor(sec / 60);
    return m ? `${m} dk ${sec % 60} sn` : `${sec} sn`;
  }

  unitNames(units: { name: string }[]): string {
    return units.map((u) => u.name).join(' · ');
  }

  print() {
    window.print();
  }

  private stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

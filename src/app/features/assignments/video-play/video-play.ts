import { Component, DestroyRef, ElementRef, computed, inject, input, signal, viewChild, effect } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Quiz } from '../../games/quiz/quiz';
import { Assignment, AssignmentRef, QuizItem } from '../../../models/classroom';
import { clockText, dueStop, embedUrl, videoPlan } from '../../../core/video';
import { YT_ENDED, YtPlayer, createPlayer } from '../../../core/youtube-player';
import { quizItemsToQuestions } from '../../../games/teacher-games';
import { GameProgressService } from '../../../core/services/game-progress';
import { GameMistake, GameReward } from '../../../games/game-models';
import { quizStars } from '../../../games/scoring';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

/**
 * Öğrenci: videoyu izler. Öğretmen soruya zaman verdiyse video o anda durur,
 * soru cevaplanmadan ilerlemez; kalan sorular video bitince sorulur.
 */
@Component({
  selector: 'app-video-play',
  imports: [RouterLink, Quiz, NgTemplateOutlet],
  templateUrl: './video-play.html',
  styleUrl: './video-play.scss',
})
export class VideoPlay {
  private sanitizer = inject(DomSanitizer);
  private progress = inject(GameProgressService);

  assignment = input.required<Assignment>();
  ref = input.required<AssignmentRef>();

  readonly letters = LETTERS;
  readonly clock = clockText;

  phase = signal<'watch' | 'quiz' | 'after' | 'done'>('watch');
  embed = computed<SafeResourceUrl | null>(() => {
    const v = this.assignment().video;
    const url = v ? embedUrl(v) : '';
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });
  questions = computed(() => {
    const a = this.assignment();
    return quizItemsToQuestions(a.quizItems ?? [], a.subject, a.id);
  });
  plan = computed(() => {
    const a = this.assignment();
    return videoPlan(a.quizItems?.length ?? 0, a.videoStops, a.video?.start ?? 0);
  });
  interactive = computed(() => this.plan().stops.length > 0);

  // interactive mode
  private host = viewChild<ElementRef<HTMLElement>>('host');
  private player: YtPlayer | null = null;
  private poll: ReturnType<typeof setInterval> | null = null;
  private startedAt = Date.now();
  playerError = signal(false);
  answered = signal<Map<number, number>>(new Map()); // question index → chosen option
  current = signal<number | null>(null); // question on screen
  chosen = signal<number | null>(null);
  ended = signal(false);
  afterQueue = signal<number[]>([]);
  reward = signal<GameReward | null>(null);

  item = computed<QuizItem | null>(() => {
    const i = this.current();
    return i === null ? null : (this.assignment().quizItems?.[i] ?? null);
  });
  stopsLeft = computed(() => this.plan().stops.filter((s) => !this.answered().has(s.index)).length);
  correctCount = computed(() => {
    const items = this.assignment().quizItems ?? [];
    let c = 0;
    this.answered().forEach((o, i) => (c += items[i]?.correctIndex === o ? 1 : 0));
    return c;
  });
  total = computed(() => this.assignment().quizItems?.length ?? 0);
  mistakes = computed(() => {
    const items = this.assignment().quizItems ?? [];
    const out: { n: number; prompt: string; given: string; right: string; explanation: string }[] = [];
    this.answered().forEach((o, i) => {
      const q = items[i];
      if (q && q.correctIndex !== o)
        out.push({ n: i + 1, prompt: q.prompt, given: q.options[o] ?? '', right: q.options[q.correctIndex], explanation: q.explanation });
    });
    return out.sort((a, b) => a.n - b.n);
  });

  constructor() {
    effect(() => {
      const h = this.host();
      const v = this.assignment().video;
      if (!h || !v || this.player || !this.interactive()) return;
      createPlayer(h.nativeElement, v.id, v.start, (s) => {
        if (s === YT_ENDED) this.ended.set(true);
      })
        .then((p) => {
          this.player = p;
          this.poll = setInterval(() => this.check(), 400);
        })
        .catch(() => this.playerError.set(true));
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.poll) clearInterval(this.poll);
      this.player?.destroy();
    });
  }

  /** Pauses on the first unanswered stop; jumping past it rewinds to it. */
  private check() {
    const p = this.player;
    if (!p || this.current() !== null || this.phase() !== 'watch') return;
    const t = p.getCurrentTime();
    const s = dueStop(this.plan(), t, new Set(this.answered().keys()));
    if (!s) return;
    p.pauseVideo();
    if (t > s.at + 1.5) p.seekTo(s.at, true);
    this.chosen.set(null);
    this.current.set(s.index);
  }

  choose(k: number) {
    if (this.chosen() !== null) return;
    this.chosen.set(k);
  }

  next() {
    const i = this.current();
    const k = this.chosen();
    if (i === null || k === null) return;
    this.answered.update((m) => new Map(m).set(i, k));
    this.chosen.set(null);
    if (this.phase() === 'after') {
      const q = this.afterQueue().slice(1);
      this.afterQueue.set(q);
      if (q.length) this.current.set(q[0]);
      else void this.finish();
      return;
    }
    this.current.set(null);
    this.player?.playVideo();
  }

  /** Video done (or skipped): ask the after-video questions and any skipped stops. */
  toQuestions() {
    this.player?.pauseVideo();
    const done = this.answered();
    const queue = [...this.plan().after, ...this.plan().stops.map((s) => s.index)].filter((i) => !done.has(i));
    if (!queue.length) {
      void this.finish();
      return;
    }
    this.phase.set('after');
    this.afterQueue.set(queue);
    this.chosen.set(null);
    this.current.set(queue[0]);
  }

  private async finish() {
    this.phase.set('done');
    this.current.set(null);
    const a = this.assignment();
    const correct = this.correctCount();
    const total = this.total();
    const mistakes: GameMistake[] = this.mistakes().map((m) => ({ prompt: m.prompt, correctAnswer: m.right, given: m.given }));
    this.reward.set(
      await this.progress.complete(
        {
          gameType: 'quiz',
          gameKey: `ogretmen-${this.ref().assignmentId}`,
          title: `Video · ${a.title}`,
          subject: a.subject,
          grade: null,
          score: correct * 20,
          stars: quizStars(correct, total),
          correct,
          total,
          durationMs: Date.now() - this.startedAt,
          mistakes,
        },
        this.ref()
      )
    );
  }
}

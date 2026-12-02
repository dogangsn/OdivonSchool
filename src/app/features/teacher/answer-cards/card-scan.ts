import { Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { ClassroomService } from '../../../core/services/classroom';
import { AnswerCardService, CardRound } from '../../../core/services/answer-cards';
import { CARD_SIDES, CardAnswer, CardRead, detectCards, roundsCsv, tally } from '../../../core/answer-cards';
import { toGray } from '../../../core/omr';
import { ClassMember } from '../../../models/classroom';

const SCAN_EVERY_MS = 180;
const MAX_W = 1280;

/** /ogretmen/sinif/:classId/kart-tara: telefon kamerasıyla cevap kartlarını tarar. */
@Component({
  selector: 'app-card-scan',
  imports: [FormsModule, RouterLink, DatePipe],
  templateUrl: './card-scan.html',
  styleUrl: './card-scan.scss',
})
export class CardScan {
  private route = inject(ActivatedRoute);
  private classroom = inject(ClassroomService);
  private cardsSvc = inject(AnswerCardService);

  readonly classId = this.route.snapshot.paramMap.get('classId') ?? '';
  readonly sides = CARD_SIDES;

  cls = toSignal(this.classroom.classById(this.classId).pipe(catchError(() => of(undefined))));
  members = toSignal(this.classroom.members(this.classId).pipe(catchError(() => of([] as ClassMember[]))), { initialValue: [] });
  cardMap = toSignal(this.cardsSvc.cardMap(this.classId), { initialValue: {} as Record<string, number> });
  rounds = toSignal(this.cardsSvc.rounds(this.classId), { initialValue: [] as CardRound[] });

  question = '';
  correct = signal<CardAnswer | ''>('');
  answers = signal<Record<string, CardAnswer>>({});
  unknown = signal<number[]>([]);
  reveal = signal(false);
  running = signal(false);
  camError = signal<string | null>(null);
  busy = signal(false);
  notice = signal<string | null>(null);
  lastSeen = signal(0);

  private video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private overlay = viewChild<ElementRef<HTMLCanvasElement>>('overlay');
  private stream: MediaStream | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private work = document.createElement('canvas');
  /** card → last answer seen and how many frames in a row */
  private pending = new Map<number, { a: CardAnswer; n: number }>();

  byCard = computed(() => {
    const m = new Map<number, ClassMember>();
    const byUid = new Map(this.members().map((x) => [x.uid, x]));
    for (const [uid, n] of Object.entries(this.cardMap())) {
      const mem = byUid.get(uid);
      if (mem) m.set(n, mem);
    }
    return m;
  });
  roster = computed(() =>
    [...this.members()]
      .map((m) => ({ m, card: (this.cardMap()[m.uid] as number | undefined) ?? null }))
      .sort((a, b) => (a.card ?? 999) - (b.card ?? 999) || a.m.displayName.localeCompare(b.m.displayName, 'tr'))
  );
  withCards = computed(() => this.roster().filter((r) => r.card).length);
  count = computed(() => Object.keys(this.answers()).length);
  counts = computed(() => tally(this.answers()));
  maxCount = computed(() => Math.max(1, ...Object.values(this.counts())));
  rightCount = computed(() => (this.correct() ? this.counts()[this.correct() as CardAnswer] : 0));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  async start() {
    this.camError.set(null);
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
    } catch {
      this.camError.set('Kameraya erişilemedi. Tarayıcıdan kamera izni verin ya da aşağıdan fotoğraf yükleyin.');
      return;
    }
    this.running.set(true);
    // wait a tick for the <video> to render
    setTimeout(async () => {
      const v = this.video()?.nativeElement;
      if (!v || !this.stream) return;
      v.srcObject = this.stream;
      await v.play().catch(() => {});
      this.loop();
    });
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.running.set(false);
  }

  private loop() {
    const v = this.video()?.nativeElement;
    if (!v || !this.running()) return;
    if (v.videoWidth) {
      const reads = this.read(v, v.videoWidth, v.videoHeight);
      this.accept(reads, 2);
      this.draw(reads, v.videoWidth, v.videoHeight);
    }
    this.timer = setTimeout(() => this.loop(), SCAN_EVERY_MS);
  }

  private read(src: CanvasImageSource, w0: number, h0: number): CardRead[] {
    const s = Math.min(1, MAX_W / w0);
    const w = Math.round(w0 * s), h = Math.round(h0 * s);
    this.work.width = w;
    this.work.height = h;
    const ctx = this.work.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(src, 0, 0, w, h);
    const reads = detectCards(toGray(ctx.getImageData(0, 0, w, h).data, w, h));
    return s === 1 ? reads : reads.map((r) => ({ ...r, center: { x: r.center.x / s, y: r.center.y / s }, corners: r.corners.map((p) => ({ x: p.x / s, y: p.y / s })) }));
  }

  /** A card counts once it reads the same in `need` frames in a row (one for a still photo). */
  private accept(reads: CardRead[], need: number) {
    const map = this.byCard();
    const add: Record<string, CardAnswer> = {};
    const unknown = new Set(this.unknown());
    for (const r of reads) {
      const p = this.pending.get(r.card);
      const n = p && p.a === r.answer ? p.n + 1 : 1;
      this.pending.set(r.card, { a: r.answer, n });
      if (n < need) continue;
      const m = map.get(r.card);
      if (m) {
        if (this.answers()[m.uid] !== r.answer) add[m.uid] = r.answer;
      } else unknown.add(r.card);
    }
    if (Object.keys(add).length) {
      this.answers.update((a) => ({ ...a, ...add }));
      this.lastSeen.set(Date.now());
      navigator.vibrate?.(30);
    }
    if (unknown.size !== this.unknown().length) this.unknown.set([...unknown].sort((a, b) => a - b));
  }

  private draw(reads: CardRead[], w: number, h: number) {
    const c = this.overlay()?.nativeElement;
    if (!c) return;
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, w, h);
    const map = this.byCard();
    for (const r of reads) {
      const known = map.has(r.card);
      ctx.strokeStyle = known ? '#22c55e' : '#f59e0b';
      ctx.lineWidth = Math.max(3, w / 300);
      ctx.beginPath();
      r.corners.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.stroke();
      const label = this.reveal() ? `${r.card} · ${r.answer}` : String(r.card);
      ctx.font = `bold ${Math.max(16, w / 50)}px system-ui`;
      ctx.fillStyle = known ? '#22c55e' : '#f59e0b';
      ctx.textAlign = 'center';
      ctx.fillText(label, r.center.x, r.center.y);
    }
  }

  onPhoto(ev: Event) {
    const f = (ev.target as HTMLInputElement).files?.[0];
    (ev.target as HTMLInputElement).value = '';
    if (!f) return;
    const img = new Image();
    img.onload = () => {
      const reads = this.read(img, img.naturalWidth, img.naturalHeight);
      this.accept(reads, 1);
      this.notice.set(`Fotoğrafta ${reads.length} kart okundu.`);
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(f);
  }

  answerOf(uid: string): CardAnswer | null {
    return this.answers()[uid] ?? null;
  }

  clearOne(uid: string) {
    this.answers.update((a) => {
      const { [uid]: _, ...rest } = a;
      return rest;
    });
  }

  reset() {
    this.answers.set({});
    this.unknown.set([]);
    this.pending.clear();
    this.notice.set(null);
  }

  async saveRound() {
    if (!this.count()) return;
    this.busy.set(true);
    try {
      await this.cardsSvc.saveRound(this.classId, { question: this.question.trim(), correct: this.correct(), answers: this.answers() });
      this.notice.set(`Soru kaydedildi (${this.count()} cevap). Sıradaki soruya geçebilirsiniz.`);
      this.question = '';
      this.correct.set('');
      this.reveal.set(false);
      this.answers.set({});
      this.pending.clear();
    } catch {
      this.notice.set('Kaydedilemedi, tekrar deneyin.');
    } finally {
      this.busy.set(false);
    }
  }

  roundScore(r: CardRound) {
    const n = Object.keys(r.answers).length;
    const ok = r.correct ? Object.values(r.answers).filter((a) => a === r.correct).length : null;
    return { n, ok, pct: ok !== null && n ? Math.round((ok / n) * 100) : null };
  }

  downloadCsv() {
    const blob = new Blob([roundsCsv(this.members(), this.rounds())], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const name = (this.cls()?.name ?? 'sinif').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'sinif';
    a.href = url;
    a.download = `${name}-kartla-cevap.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

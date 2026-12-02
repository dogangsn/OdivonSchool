import { SketchView } from '../../sketch/sketch-view';
import { Component, ElementRef, HostListener, OnDestroy, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, filter, firstValueFrom, of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { ClassroomService } from '../../../core/services/classroom';
import { PresentationService } from '../../../core/services/presentation';
import { DeckResponse, DeckSession, Presentation } from '../../../models/presentation';
import { SLIDE_TYPES, tallySlide } from '../../../core/presentation';

/** /ogretmen/sunum/:id/sun?sinif=<classId> — the board view; students follow on their devices. */
@Component({
  selector: 'app-deck-present',
  imports: [RouterLink, SketchView],
  templateUrl: './deck-present.html',
  styleUrl: './deck-present.scss',
})
export class DeckPresent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private auth = inject(AuthService);
  private svc = inject(PresentationService);
  private classroomSvc = inject(ClassroomService);
  private stage = viewChild<ElementRef<HTMLElement>>('stage');

  readonly deckId = this.route.snapshot.paramMap.get('id') ?? '';
  readonly classId = this.route.snapshot.queryParamMap.get('sinif') ?? '';
  readonly letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  readonly typeOf = Object.fromEntries(SLIDE_TYPES.map((t) => [t.type, t]));

  deck = signal<Presentation | null>(null);
  sessionId = signal<string | null>(this.route.snapshot.queryParamMap.get('oturum'));
  error = signal<string | null>(null);
  showResults = signal(true);
  busy = signal(false);

  classroom = toSignal(this.classroomSvc.classById(this.classId).pipe(catchError(() => of(undefined))));
  members = toSignal(this.classroomSvc.members(this.classId).pipe(catchError(() => of([]))), { initialValue: [] });
  session = toSignal(
    toObservable(this.sessionId).pipe(
      filter((id): id is string => !!id),
      switchMap((id) => this.svc.session(this.classId, id))
    ),
    { initialValue: null as DeckSession | null }
  );
  responses = toSignal(
    toObservable(this.sessionId).pipe(
      filter((id): id is string => !!id),
      switchMap((id) => this.svc.responses(this.classId, id))
    ),
    { initialValue: [] as DeckResponse[] }
  );

  index = computed(() => this.session()?.slideIndex ?? 0);
  slide = computed(() => this.deck()?.slides[this.index()] ?? null);
  showNames = signal(false);
  zoom = signal<{ uid: string; name: string; drawing: string } | null>(null);

  tally = computed(() => {
    const s = this.slide();
    return s ? tallySlide(s, this.responses(), this.index()) : null;
  });
  maxCount = computed(() => Math.max(1, ...(this.tally()?.counts ?? [0])));
  interactive = computed(() => !!this.slide() && this.slide()!.type !== 'text');

  async ngOnInit() {
    try {
      const d = await this.svc.deck(this.deckId);
      if (!d || !d.slides.length) throw new Error('Sunum bulunamadı ya da boş.');
      if (!this.classId) throw new Error('Sınıf seçilmedi.');
      this.deck.set(d);
      if (!this.sessionId()) {
        const u = await firstValueFrom(this.auth.appUser$.pipe(filter((x) => !!x)));
        const id = await this.svc.start(this.classId, u!.uid, d);
        this.sessionId.set(id);
        this.router.navigate([], { queryParams: { sinif: this.classId, oturum: id }, replaceUrl: true });
      }
    } catch (err: any) {
      this.error.set(err?.message ?? String(err));
    }
  }

  ngOnDestroy() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
      e.preventDefault();
      this.go(1);
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      this.go(-1);
    }
  }

  async go(d: -1 | 1) {
    const deck = this.deck();
    const id = this.sessionId();
    if (!deck || !id || this.busy()) return;
    const next = this.index() + d;
    if (next < 0 || next >= deck.slides.length) return;
    this.busy.set(true);
    try {
      await this.svc.goTo(this.classId, id, next, deck.slides[next]);
    } catch (err: any) {
      this.error.set(`Slayt değişmedi: ${err?.message ?? err}`);
    } finally {
      this.busy.set(false);
    }
  }

  async reveal() {
    const s = this.slide();
    const id = this.sessionId();
    if (!s || !id) return;
    const on = this.session()?.revealIndex === null || this.session()?.revealIndex === undefined;
    await this.svc.reveal(this.classId, id, on ? s.correctIndex : null);
  }

  async toggleLock() {
    const id = this.sessionId();
    if (id) await this.svc.setLocked(this.classId, id, !this.session()?.locked);
  }

  async end() {
    const id = this.sessionId();
    if (!id || !confirm('Sunum bitirilsin mi? Öğrencilerin ekranı kapanır.')) return;
    await this.svc.end(this.classId, id);
    this.router.navigate(['/ogretmen/sinif', this.classId]);
  }

  fullscreen() {
    const el = this.stage()?.nativeElement;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    else el.requestFullscreen?.().catch(() => undefined);
  }

  pct(n: number) {
    const total = this.tally()?.answered || 0;
    return total ? Math.round((n / total) * 100) : 0;
  }
}

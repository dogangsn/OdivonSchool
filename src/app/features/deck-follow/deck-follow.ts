import { SketchPad } from '../sketch/sketch-pad';
import { SketchView } from '../sketch/sketch-view';
import { SKETCH_MAX } from '../../core/sketch';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Observable, combineLatest, map, of, switchMap } from 'rxjs';
import { AuthService } from '../../core/services/auth';
import { PresentationService } from '../../core/services/presentation';
import { DeckResponse, DeckSession } from '../../models/presentation';
import { OPEN_ANSWER_MAX } from '../../core/presentation';

/** /sunum/:classId/:sessionId — the student's screen during a lesson deck. */
@Component({
  selector: 'app-deck-follow',
  imports: [RouterLink, FormsModule, SketchPad, SketchView],
  templateUrl: './deck-follow.html',
  styleUrl: './deck-follow.scss',
})
export class DeckFollow {
  private route = inject(ActivatedRoute);
  private auth = inject(AuthService);
  private svc = inject(PresentationService);

  readonly classId = this.route.snapshot.paramMap.get('classId') ?? '';
  readonly sessionId = this.route.snapshot.paramMap.get('sessionId') ?? '';
  readonly letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  readonly openMax = OPEN_ANSWER_MAX;

  user = toSignal(this.auth.appUser$, { initialValue: null });
  session = toSignal(this.svc.session(this.classId, this.sessionId) as Observable<DeckSession | null | undefined>, { initialValue: undefined });
  index = computed(() => this.session()?.slideIndex ?? -1);
  mine = toSignal(
    combineLatest([toObservable(this.index), this.auth.appUser$]).pipe(
      switchMap(([i, u]) => (u && i >= 0 ? this.svc.myResponse(this.classId, this.sessionId, i, u.uid) : of(null))),
      map((x) => x as DeckResponse | null)
    ),
    { initialValue: null as DeckResponse | null }
  );

  text = '';
  busy = signal(false);
  error = signal<string | null>(null);

  canAnswer = computed(() => {
    const s = this.session();
    return !!s && s.status === 'live' && !s.locked && s.slide.type !== 'text' && !this.mine();
  });
  result = computed<'right' | 'wrong' | null>(() => {
    const s = this.session();
    const m = this.mine();
    if (!s || s.slide.type !== 'quiz' || s.revealIndex === null || s.revealIndex === undefined || !m) return null;
    return m.choice === s.revealIndex ? 'right' : 'wrong';
  });

  async choose(i: number) {
    await this.send(i, null);
  }

  drawing = '';

  async sendDrawing() {
    if (!this.drawing) return;
    if (this.drawing.length > SKETCH_MAX) {
      this.error.set('Çizim çok ayrıntılı; birkaç çizgiyi geri alıp tekrar gönder.');
      return;
    }
    await this.send(null, null, this.drawing);
    this.drawing = '';
  }

  async sendText() {
    const t = this.text.trim();
    if (!t) return;
    await this.send(null, t);
    this.text = '';
  }

  private async send(choice: number | null, text: string | null, drawing: string | null = null) {
    const u = this.user();
    if (!u || !this.canAnswer() || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.svc.answer(this.classId, this.sessionId, this.index(), u, choice, text, drawing);
    } catch {
      this.error.set('Cevap gönderilemedi. Öğretmen cevapları kapatmış olabilir.');
    } finally {
      this.busy.set(false);
    }
  }
}

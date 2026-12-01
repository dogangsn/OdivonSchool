import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, filter, of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { ClassroomService } from '../../../core/services/classroom';
import { PresentationService } from '../../../core/services/presentation';
import { SharedLibraryService } from '../../../core/services/shared-library';
import { SUBJECTS } from '../../../models/classroom';
import { Presentation, Slide, SlideType } from '../../../models/presentation';
import { DECK_MAX_SLIDES, SLIDE_TYPES, blankSlide, safeImageUrl, validateDeck } from '../../../core/presentation';

/** /ogretmen/sunumlar — list; /ogretmen/sunum/:id — editor ('yeni' = new). */
@Component({
  selector: 'app-deck-editor',
  imports: [FormsModule, RouterLink],
  templateUrl: './deck-editor.html',
  styleUrl: './decks.scss',
})
export class DeckEditor implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private auth = inject(AuthService);
  private svc = inject(PresentationService);
  private classroomSvc = inject(ClassroomService);
  private library = inject(SharedLibraryService);

  readonly types = SLIDE_TYPES;
  readonly typeOf = Object.fromEntries(SLIDE_TYPES.map((t) => [t.type, t]));
  readonly subjects = SUBJECTS;
  readonly grades = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  readonly letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  readonly maxSlides = DECK_MAX_SLIDES;

  readonly listMode = !this.route.snapshot.paramMap.has('id');
  id = this.route.snapshot.paramMap.get('id') === 'yeni' ? null : this.route.snapshot.paramMap.get('id');

  decks = toSignal(this.auth.appUser$.pipe(switchMap((u) => (u ? this.svc.myDecks(u.uid) : of([])))), {
    initialValue: [] as Presentation[],
  });
  classes = toSignal(this.auth.appUser$.pipe(switchMap((u) => (u ? this.classroomSvc.myClasses(u.uid) : of([])))), {
    initialValue: [],
  });
  activeClasses = computed(() => this.classes().filter((c) => !c.archived));

  title = '';
  subject = 'Matematik';
  grade = 4;
  slides = signal<Slide[]>([{ ...blankSlide('text'), title: '' }]);
  current = signal(0);
  slide = computed(() => this.slides()[this.current()]);
  loading = signal(!this.listMode && !!this.id);
  saving = signal(false);
  errors = signal<string[]>([]);
  savedAt = signal<number | null>(null);
  presentClass = '';

  async ngOnInit() {
    if (this.listMode || !this.id) return;
    const d = await this.svc.deck(this.id).catch(() => null);
    this.loading.set(false);
    if (!d) {
      this.errors.set(['Sunum bulunamadı.']);
      return;
    }
    this.title = d.title;
    this.subject = d.subject;
    this.grade = d.grade;
    this.slides.set(d.slides.length ? d.slides : [blankSlide('text')]);
  }

  patch(p: Partial<Slide>) {
    const i = this.current();
    this.slides.update((list) => list.map((s, j) => (j === i ? { ...s, ...p } : s)));
  }

  setType(type: SlideType) {
    const s = this.slide();
    const base = blankSlide(type);
    this.patch({
      type,
      options: base.options.length ? (s.options.length >= 2 ? s.options : base.options) : [],
      correctIndex: base.correctIndex === -1 ? -1 : Math.max(0, s.correctIndex),
    });
  }

  setOption(i: number, v: string) {
    this.patch({ options: this.slide().options.map((o, j) => (j === i ? v : o)) });
  }

  addOption() {
    if (this.slide().options.length < 6) this.patch({ options: [...this.slide().options, ''] });
  }

  removeOption(i: number) {
    const s = this.slide();
    if (s.options.length <= 2) return;
    const correctIndex = s.correctIndex === i ? 0 : s.correctIndex > i ? s.correctIndex - 1 : s.correctIndex;
    this.patch({ options: s.options.filter((_, j) => j !== i), correctIndex: s.type === 'quiz' ? correctIndex : -1 });
  }

  addSlide(type: SlideType) {
    if (this.slides().length >= DECK_MAX_SLIDES) return;
    const at = this.current() + 1;
    this.slides.update((list) => [...list.slice(0, at), blankSlide(type), ...list.slice(at)]);
    this.current.set(at);
  }

  duplicate() {
    if (this.slides().length >= DECK_MAX_SLIDES) return;
    const at = this.current() + 1;
    const copy = { ...this.slide(), options: [...this.slide().options] };
    this.slides.update((list) => [...list.slice(0, at), copy, ...list.slice(at)]);
    this.current.set(at);
  }

  removeSlide() {
    if (this.slides().length <= 1) return;
    const i = this.current();
    this.slides.update((list) => list.filter((_, j) => j !== i));
    this.current.set(Math.max(0, i - 1));
  }

  move(d: -1 | 1) {
    const i = this.current();
    const j = i + d;
    const list = [...this.slides()];
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    this.slides.set(list);
    this.current.set(j);
  }

  imageOk(url: string) {
    return !!safeImageUrl(url);
  }

  async save(): Promise<string | null> {
    const errs = validateDeck(this.title, this.slides());
    this.errors.set(errs);
    if (errs.length) return null;
    const u = await firstValueFrom(this.auth.appUser$.pipe(filter((x) => !!x)));
    this.saving.set(true);
    try {
      const id = await this.svc.saveDeck(u!.uid, { title: this.title, subject: this.subject, grade: this.grade, slides: this.slides() }, this.id ?? undefined);
      if (!this.id) {
        this.id = id;
        this.router.navigate(['/ogretmen/sunum', id], { replaceUrl: true });
      }
      this.savedAt.set(Date.now());
      return id;
    } catch (err: any) {
      this.errors.set([`Kaydedilemedi: ${err?.message ?? err}`]);
      return null;
    } finally {
      this.saving.set(false);
    }
  }

  async present() {
    if (!this.presentClass) {
      this.errors.set(['Sunmak için bir sınıf seçin.']);
      return;
    }
    const id = await this.save();
    if (id) this.router.navigate(['/ogretmen/sunum', id, 'sun'], { queryParams: { sinif: this.presentClass } });
  }

  shareNote = signal<string | null>(null);

  async share(d: Presentation) {
    const desc = prompt(`"${d.title}" öğretmen kütüphanesinde paylaşılsın mı? Diğer öğretmenler kopyalayabilir.\n\nKısa bir açıklama (isteğe bağlı):`, '');
    if (desc === null) return;
    const u = await firstValueFrom(this.auth.appUser$.pipe(filter((x) => !!x)));
    try {
      await this.library.share(u!, { kind: 'deck', deck: d }, desc);
      this.shareNote.set(`"${d.title}" kütüphanede paylaşıldı.`);
    } catch (err: any) {
      this.shareNote.set(`Paylaşılamadı: ${err?.message ?? err}`);
    }
  }

  async remove(d: Presentation) {
    if (!confirm(`"${d.title}" sunumu silinsin mi?`)) return;
    await this.svc.deleteDeck(d.id);
  }
}

import {
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { AuthService } from '../../../core/services/auth';
import { BookNote, LibraryBook, LibraryService, PageSummary, SUMMARY_MAX } from '../../../core/services/library';
import { aiErrorMessage } from '../../../core/ai-errors';
import { environment } from '../../../../environments/environment';
import { coverStyle } from '../library-list/library-list';
import { SUBJECT_ICONS } from '../../notebook/notebook-list/notebook-list';
import { DrawLayer, DrawTool } from '../draw-layer/draw-layer';

type FlipDir = 'next' | 'prev';

/** What the stage shows while a page turns (see flip()). */
interface FlipState {
  dir: FlipDir;
  /** Face of the turning leaf before / after it turns. */
  front: number | null;
  back: number | null;
  /** Pages lying under the leaf. */
  under: number | null;
  /** The page that stays put on the other side. */
  still: number | null;
}

const PDFJS = '/pdfjs/';
const FLIP_MS = 850;
const NOTE_MAX = 300;
const DOUBLE_MIN_WIDTH = 860;

/**
 * /kutuphane/:bookId — a MEB ders kitabı as a page-turning book.
 * pdf.js renders each page to an image; on wide screens two pages face each
 * other and the right one turns over its spine.
 */
@Component({
  selector: 'app-book-reader',
  imports: [RouterLink, NgTemplateOutlet, DrawLayer],
  templateUrl: './book-reader.html',
  styleUrl: './book-reader.scss',
})
export class BookReader implements OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private library = inject(LibraryService);
  private auth = inject(AuthService);
  private appUser = toSignal(this.auth.appUser$, { initialValue: null });
  private stageRef = viewChild<ElementRef<HTMLElement>>('stage');
  private shellRef = viewChild<ElementRef<HTMLElement>>('shell');
  private leafRef = viewChild<ElementRef<HTMLElement>>('leaf');

  book = signal<LibraryBook | null>(null);
  status = signal<'loading' | 'ready' | 'blocked' | 'missing' | 'error'>('loading');
  loadNote = signal('Kitap açılıyor...');
  pageCount = signal(0);
  /** 1-based page the reader is on (left page of a spread counts as its pair). */
  page = signal(1);
  double = signal(true);
  zoom = signal(false);
  flipping = signal<FlipState | null>(null);
  resumedFrom = signal<number | null>(null);
  images = signal<Record<number, string>>({});
  /** Kalem modu: the stage stops turning pages and takes strokes instead. */
  drawMode = signal(false);
  drawTool = signal<DrawTool>('pen');
  drawColor = signal('#e11d48');
  clearTick = signal(0);
  readonly penColors = ['#e11d48', '#2563eb', '#16a34a', '#0f172a'];
  /** Not modu: a tap on a page sticks a note there. */
  noteMode = signal(false);
  notes = signal<BookNote[]>([]);
  editingId = signal<string | null>(null);
  notesListOpen = signal(false);
  sortedNotes = computed(() => [...this.notes()].sort((a, b) => a.page - b.page || a.y - b.y));
  /** Özet editörü: one summary per page, drafted by AI and editable. */
  readonly aiEnabled = environment.aiEnabled;
  readonly summaryMax = SUMMARY_MAX;
  summaryOpen = signal(false);
  summaries = signal<Record<string, PageSummary>>({});
  summaryPage = signal(1);
  summaryBusy = signal(false);
  summaryError = signal<string | null>(null);
  summaryInfo = signal<string | null>(null);
  summaryUsage = signal<{ used: number; limit: number } | null>(null);
  summarySave = signal<'idle' | 'saving' | 'saved' | 'error'>('idle');
  /** Text before the last AI draft replaced it ("Geri al"). */
  summaryUndo = signal<{ page: number; summary: PageSummary | null } | null>(null);
  signedIn = computed(() => !!this.appUser()?.uid);
  visiblePages = computed(() => this.spread().filter((p): p is number => !!p));
  currentSummary = computed<PageSummary | null>(() => this.summaries()[String(this.summaryPage())] ?? null);
  hasSummary = (page: number) => !!this.summaries()[String(page)]?.text.trim();
  summarizedPages = computed(() =>
    Object.keys(this.summaries())
      .map(Number)
      .filter((p) => this.summaries()[String(p)]?.text.trim())
      .sort((a, b) => a - b),
  );
  pageW = signal(420);
  pageH = signal(594);

  private pdf: PDFDocumentProxy | null = null;
  /** Set when the book is on our server as page images (no pdf.js needed). */
  private pageUrl: ((page: number) => string) | null = null;
  private aspect = 0.707;
  private rendering = new Set<number>();
  private queue: number[] = [];
  private pumping = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private resizeObs: ResizeObserver | null = null;
  private destroyed = false;
  private drag: { x: number; t: number; dir: FlipDir | null; anims: Animation[] | null; starting: boolean } | null = null;
  private suppressClick = false;
  private flipTarget = 1;
  private notesTimer: ReturnType<typeof setTimeout> | null = null;
  private renderWidth = 0;
  private summaryTimer: ReturnType<typeof setTimeout> | null = null;

  readonly icon = (s: string) => SUBJECT_ICONS[s] ?? '📘';
  readonly cover = coverStyle;

  /** Pages visible when no page is turning: [left, right] or [single]. */
  spread = computed<[number | null, number | null]>(() => {
    const p = this.page();
    const n = this.pageCount();
    if (!this.double()) return [null, p];
    const left = p % 2 === 0 ? p : p - 1; // spreads: [-,1] [2,3] [4,5] ...
    return [left >= 1 ? left : null, left + 1 <= n ? left + 1 : null];
  });

  pageLabel = computed(() => {
    const [l, r] = this.spread();
    if (l && r) return `${l}-${r}`;
    return `${l ?? r ?? 1}`;
  });

  canPrev = computed(() => (this.double() ? !!this.spread()[0] : this.page() > 1));
  canNext = computed(() => {
    const [, r] = this.spread();
    return this.double() ? !!r && r < this.pageCount() : this.page() < this.pageCount();
  });

  constructor() {
    const id = Number(this.route.snapshot.paramMap.get('bookId'));
    this.open(id);
    // The editor follows the reader: when the page turns, it shows a visible page.
    effect(() => {
      const visible = this.visiblePages();
      const current = this.summaryPage();
      if (visible.length && !visible.includes(current)) {
        this.summaryPage.set(visible[0]);
        this.summaryError.set(null);
        this.summaryInfo.set(null);
      }
    });
  }

  // ---- Loading ----

  private async open(id: number) {
    let book: LibraryBook | null = null;
    try {
      book = await this.library.book(id);
    } catch {
      this.status.set('error');
      return;
    }
    if (!book) {
      this.status.set('missing');
      return;
    }
    this.book.set(book);
    this.library.notes(this.appUser()?.uid ?? null, book.id).then((n) => this.notes.set(n));
    this.library.summaries(this.appUser()?.uid ?? null, book.id).then((s) => this.summaries.set(s));
    document.title = `${book.title} | Akıllı Kütüphane`;

    if (await this.loadPages(book)) return;
    if (this.destroyed) return;

    const sources = this.library.pdfSources(book);
    for (const [i, url] of sources.entries()) {
      if (i > 0) this.loadNote.set('Bağlantı yanıt vermedi, yedek yoldan deneniyor...');
      if (await this.loadPdf({ url })) return;
      if (this.destroyed) return;
    }
    // Not on our shelf yet: go back to the library instead of an empty page.
    this.router.navigate(['/kutuphane'], { replaceUrl: true });
  }

  /** Our own copy: every page is a ready image, so pages open instantly. */
  private async loadPages(book: LibraryBook): Promise<boolean> {
    const pages = await this.library.pages(book.id);
    if (!pages || this.destroyed) return false;
    const first = await this.preload(pages.url(1));
    if (!first || this.destroyed) return false;
    this.resetPdf();
    this.pageUrl = pages.url;
    this.aspect = pages.info.width / pages.info.height;
    this.pageCount.set(pages.info.pages);
    this.images.set({ 1: pages.url(1) });
    await this.restoreProgress();
    this.status.set('ready');
    setTimeout(() => {
      if (window.innerWidth <= 640) this.shellRef()?.nativeElement.scrollIntoView({ block: 'start' });
      this.observeSize();
    });
    return true;
  }

  /** Loads and decodes an image so a turning leaf never shows a blank face. */
  private preload(url: string): Promise<boolean> {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        (img.decode?.() ?? Promise.resolve()).then(
          () => resolve(true),
          () => resolve(true),
        );
      };
      img.onerror = () => resolve(false);
      img.src = url;
    });
  }

  private async loadPdf(src: { url?: string; data?: Uint8Array }): Promise<boolean> {
    try {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}pdf.worker.min.mjs`;
      const task = pdfjs.getDocument({
        ...src,
        cMapUrl: `${PDFJS}cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${PDFJS}standard_fonts/`,
        wasmUrl: `${PDFJS}wasm/`,
        disableAutoFetch: true,
      });
      const pdf = await task.promise;
      if (this.destroyed) {
        pdf.destroy();
        return true;
      }
      this.resetPdf();
      this.pdf = pdf;
      const first = await pdf.getPage(1);
      const vp = first.getViewport({ scale: 1 });
      this.aspect = vp.width / vp.height;
      this.pageCount.set(pdf.numPages);
      await this.restoreProgress();
      this.status.set('ready');
      setTimeout(() => {
        // On phones the site header is tall; bring the whole reader into view.
        if (window.innerWidth <= 640) this.shellRef()?.nativeElement.scrollIntoView({ block: 'start' });
        this.observeSize();
      });
      return true;
    } catch (err) {
      console.warn('[Kütüphane] PDF açılamadı:', err);
      return false;
    }
  }

  private async restoreProgress() {
    const book = this.book();
    if (!book) return;
    const saved = await this.library.progress(this.appUser()?.uid ?? null, book.id);
    if (saved && saved.page > 1 && saved.page <= this.pageCount()) {
      this.page.set(saved.page);
      this.resumedFrom.set(saved.page);
    }
  }

  private resetPdf() {
    for (const url of Object.values(this.images())) if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    this.images.set({});
    this.queue = [];
    this.rendering.clear();
    this.pdf?.destroy();
    this.pdf = null;
  }

  // ---- Layout ----

  private observeSize() {
    const stage = this.stageRef()?.nativeElement;
    if (!stage || this.resizeObs) return;
    this.resizeObs = new ResizeObserver(() => this.layout());
    this.resizeObs.observe(stage);
    this.layout();
  }

  private layout() {
    const stage = this.stageRef()?.nativeElement;
    if (!stage) return;
    const availW = stage.clientWidth - 24;
    const availH = Math.max(320, stage.clientHeight - 24);
    const double = availW >= DOUBLE_MIN_WIDTH && this.aspect < 1.1;
    this.double.set(double);
    const cols = double ? 2 : 1;
    let w = Math.min(availW / cols, availH * this.aspect);
    w = Math.max(200, Math.floor(w));
    this.pageW.set(w);
    this.pageH.set(Math.floor(w / this.aspect));

    // Render sharp enough for the zoom view; re-render only if pages grow a lot.
    if (this.pageUrl) {
      this.prefetch();
      return;
    }
    const want = Math.min(2000, Math.ceil(w * Math.min(window.devicePixelRatio || 1, 2) * 1.5));
    if (want > this.renderWidth * 1.25) {
      this.renderWidth = want;
      for (const url of Object.values(this.images())) URL.revokeObjectURL(url);
      this.images.set({});
    }
    this.prefetch();
  }

  // ---- Rendering ----

  private prefetch() {
    const p = this.page();
    const n = this.pageCount();
    const wanted: number[] = [];
    for (const d of [0, 1, -1, 2, 3, -2, 4, 5, -3]) {
      const q = p + d;
      if (q >= 1 && q <= n) wanted.push(q);
    }
    this.queue = [...wanted.filter((q) => !this.images()[q] && !this.rendering.has(q))];
    this.trimCache(wanted);
    this.pump();
  }

  /** Keep ~24 pages around the reader; drop the rest to save memory. */
  private trimCache(keep: number[]) {
    const imgs = this.images();
    const keys = Object.keys(imgs).map(Number);
    if (keys.length <= 24) return;
    const p = this.page();
    const next = { ...imgs };
    keys
      .filter((k) => !keep.includes(k))
      .sort((a, b) => Math.abs(b - p) - Math.abs(a - p))
      .slice(0, keys.length - 24)
      .forEach((k) => {
        if (next[k].startsWith('blob:')) URL.revokeObjectURL(next[k]);
        delete next[k];
      });
    this.images.set(next);
  }

  private async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.queue.length && (this.pdf || this.pageUrl) && !this.destroyed) {
        const num = this.queue.shift()!;
        if (this.images()[num] || this.rendering.has(num)) continue;
        this.rendering.add(num);
        try {
          const url = await this.renderPage(num);
          if (url) this.images.update((m) => ({ ...m, [num]: url }));
        } catch (err) {
          console.warn(`[Kütüphane] sayfa ${num} çizilemedi:`, err);
        } finally {
          this.rendering.delete(num);
        }
      }
    } finally {
      this.pumping = false;
    }
  }

  private async renderPage(num: number): Promise<string | null> {
    const pageUrl = this.pageUrl;
    if (pageUrl) {
      const url = pageUrl(num);
      return (await this.preload(url)) && pageUrl === this.pageUrl ? url : null;
    }
    const pdf = this.pdf;
    if (!pdf) return null;
    const page = await pdf.getPage(num);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: (this.renderWidth || 1200) / base.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    await page.render({ canvas, viewport }).promise;
    page.cleanup();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.88));
    canvas.width = canvas.height = 0;
    return blob && pdf === this.pdf ? URL.createObjectURL(blob) : null;
  }

  img(num: number | null): string | null {
    return num ? this.images()[num] ?? null : null;
  }

  // ---- Turning pages ----

  next() {
    this.flip('next');
  }

  prev() {
    this.flip('prev');
  }

  private async flip(dir: FlipDir) {
    const anims = await this.beginFlip(dir);
    if (!anims) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) anims.forEach((a) => a.finish());
    await this.endFlip(anims, true);
  }

  /**
   * Mounts the turning leaf and returns its (paused) animations: the page
   * itself plus the light and shadow that make it read as paper. A click plays
   * them; a drag scrubs them under the finger.
   */
  private async beginFlip(dir: FlipDir): Promise<Animation[] | null> {
    if (this.flipping() || this.status() !== 'ready') return null;
    if (dir === 'next' ? !this.canNext() : !this.canPrev()) return null;
    const n = this.pageCount();
    const [l, r] = this.spread();
    const page = (x: number) => (x >= 1 && x <= n ? x : null);
    let target: number;
    let state: FlipState;

    if (this.double()) {
      if (dir === 'next') {
        const nl = (r ?? 0) + 1;
        target = nl;
        state = { dir, front: r, back: page(nl), under: page(nl + 1), still: l };
      } else {
        const pl = (l ?? 1) - 2;
        target = Math.max(1, pl);
        state = { dir, front: l, back: page(pl + 1), under: page(pl), still: r };
      }
    } else {
      target = this.page() + (dir === 'next' ? 1 : -1);
      state =
        dir === 'next'
          ? { dir, front: this.page(), back: null, under: target, still: null }
          : { dir, front: target, back: null, under: this.page(), still: null };
    }

    // Make sure the faces are drawn before the leaf starts moving.
    this.queue.unshift(...[state.front, state.back, state.under].filter((x): x is number => !!x && !this.images()[x]));
    this.pump();

    this.editingId.set(null);
    this.flipTarget = target;
    this.flipping.set(state);
    await new Promise((res) => setTimeout(res)); // let the leaf mount
    const leaf = this.leafRef()?.nativeElement;
    if (!leaf || this.destroyed) {
      this.flipping.set(null);
      return null;
    }
    const anims = this.paperAnimations(leaf, dir);
    anims.forEach((a) => a.pause());
    return anims;
  }

  private paperAnimations(leaf: HTMLElement, dir: FlipDir): Animation[] {
    const single = !this.double();
    const [from, to] = dir === 'next' ? [0, -180] : single ? [-180, 0] : [0, 180];
    const rot = (t: number) => from + (to - from) * t;
    // The sheet lifts off the page and bends a little, like real paper.
    const bend = dir === 'next' ? 1 : -1;
    const opts: KeyframeAnimationOptions = {
      duration: FLIP_MS,
      easing: 'cubic-bezier(0.4, 0.1, 0.3, 1)',
      fill: 'both',
    };
    const anims = [
      leaf.animate(
        [
          { transform: `rotateY(${rot(0)}deg)`, offset: 0 },
          { transform: `translateZ(10px) rotateY(${rot(0.3)}deg) skewY(${-3 * bend}deg) scaleX(0.97)`, offset: 0.3 },
          { transform: `translateZ(16px) rotateY(${rot(0.62)}deg) skewY(${2 * bend}deg) scaleX(0.97)`, offset: 0.62 },
          { transform: `rotateY(${rot(1)}deg)`, offset: 1 },
        ],
        opts,
      ),
    ];
    const frontFirst = !(single && dir === 'prev');
    const darken = [{ opacity: 0 }, { opacity: 0.5, offset: 0.5 }, { opacity: 0.5 }];
    const lighten = [{ opacity: 0.5 }, { opacity: 0.5, offset: 0.5 }, { opacity: 0 }];
    const front = leaf.querySelector<HTMLElement>('.br-face.front .br-shade');
    const back = leaf.querySelector<HTMLElement>('.br-face.back .br-shade');
    if (front) anims.push(front.animate(frontFirst ? darken : lighten, opts));
    if (back) anims.push(back.animate(frontFirst ? lighten : darken, opts));
    const cast = leaf.parentElement?.querySelector<HTMLElement>('.br-cast');
    if (cast) anims.push(cast.animate([{ opacity: 0 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], opts));
    return anims;
  }

  private async endFlip(anims: Animation[], complete: boolean) {
    anims.forEach((a) => (complete ? a.play() : a.reverse()));
    try {
      await Promise.all(anims.map((a) => a.finished));
    } catch {
      // Cancelled (navigated away); just settle.
    }
    if (complete) this.goTo(this.flipTarget);
    this.flipping.set(null);
  }

  goTo(num: number) {
    const n = this.pageCount();
    const p = Math.min(Math.max(1, Math.round(num)), Math.max(1, n));
    this.page.set(p);
    this.prefetch();
    this.scheduleSave();
  }

  onSlider(event: Event) {
    this.goTo(Number((event.target as HTMLInputElement).value));
  }

  restart() {
    this.resumedFrom.set(null);
    this.goTo(1);
  }

  /** Click on the right half turns forward, on the left half back. */
  toggleDraw() {
    this.drawMode.update((v) => !v);
    if (this.drawMode()) this.noteMode.set(false);
  }

  // ---- Notes on pages ----

  toggleNoteMode() {
    this.noteMode.update((v) => !v);
    if (this.noteMode()) {
      this.drawMode.set(false);
      this.zoom.set(false);
    } else {
      this.editingId.set(null);
      this.notesListOpen.set(false);
    }
  }

  notesFor(num: number | null): BookNote[] {
    return num ? this.notes().filter((n) => n.page === num) : [];
  }

  private addNoteAt(event: MouseEvent) {
    const face = (event.target as HTMLElement).closest<HTMLElement>('.br-page-face[data-page]');
    if (!face) return;
    if (this.notes().length >= NOTE_MAX) return;
    const rect = face.getBoundingClientRect();
    const clamp = (v: number, max: number) => Math.min(Math.max(v, 0.02), max);
    const note: BookNote = {
      id: Math.random().toString(36).slice(2, 10),
      page: Number(face.dataset['page']),
      x: clamp((event.clientX - rect.left) / rect.width, 0.7),
      y: clamp((event.clientY - rect.top) / rect.height, 0.85),
      text: '',
      updatedAt: Date.now(),
    };
    this.notes.update((list) => [...list, note]);
    this.editingId.set(note.id);
    this.focusNote();
  }

  openNote(id: string) {
    this.editingId.set(id);
    this.focusNote();
  }

  private focusNote() {
    setTimeout(() => document.querySelector<HTMLTextAreaElement>('.br-note.open textarea')?.focus());
  }

  closeNote() {
    const id = this.editingId();
    this.editingId.set(null);
    // An empty note that was never written in is just removed.
    if (id && !this.notes().find((n) => n.id === id)?.text.trim()) this.deleteNote(id);
  }

  setNoteText(id: string, event: Event) {
    const text = (event.target as HTMLTextAreaElement).value.slice(0, 500);
    this.notes.update((list) => list.map((n) => (n.id === id ? { ...n, text, updatedAt: Date.now() } : n)));
    this.scheduleNotesSave();
  }

  deleteNote(id: string) {
    this.notes.update((list) => list.filter((n) => n.id !== id));
    if (this.editingId() === id) this.editingId.set(null);
    this.scheduleNotesSave();
  }

  jumpToNote(note: BookNote) {
    this.notesListOpen.set(false);
    this.goTo(note.page);
  }

  private scheduleNotesSave(delay = 800) {
    const book = this.book();
    if (!book) return;
    if (this.notesTimer) clearTimeout(this.notesTimer);
    this.notesTimer = setTimeout(() => {
      this.notesTimer = null;
      this.library.saveNotes(this.appUser()?.uid ?? null, book.id, this.notes());
    }, delay);
  }

  // ---- Page summary editor ----

  toggleSummary() {
    this.summaryOpen.update((v) => !v);
    if (this.summaryOpen()) {
      const visible = this.visiblePages();
      if (!visible.includes(this.summaryPage())) this.summaryPage.set(visible[0] ?? this.page());
      this.zoom.set(false);
    }
  }

  pickSummaryPage(page: number) {
    this.summaryPage.set(page);
    this.summaryError.set(null);
    this.summaryInfo.set(null);
  }

  setSummaryText(event: Event) {
    const text = (event.target as HTMLTextAreaElement).value.slice(0, SUMMARY_MAX);
    const key = String(this.summaryPage());
    const prev = this.summaries()[key];
    this.summaries.update((all) => ({ ...all, [key]: { text, ai: prev?.ai ?? false, updatedAt: Date.now() } }));
    this.summaryUndo.set(null);
    this.scheduleSummarySave();
  }

  deleteSummary() {
    const page = this.summaryPage();
    const key = String(page);
    const prev = this.summaries()[key] ?? null;
    if (!prev) return;
    this.summaryUndo.set({ page, summary: prev });
    this.summaries.update((all) => {
      const next = { ...all };
      delete next[key];
      return next;
    });
    this.scheduleSummarySave(0);
  }

  undoSummary() {
    const undo = this.summaryUndo();
    if (!undo) return;
    const key = String(undo.page);
    this.summaries.update((all) => {
      const next = { ...all };
      if (undo.summary) next[key] = { ...undo.summary, updatedAt: Date.now() };
      else delete next[key];
      return next;
    });
    this.summaryUndo.set(null);
    this.summaryPage.set(undo.page);
    this.scheduleSummarySave(0);
  }

  async generateSummary() {
    const book = this.book();
    const page = this.summaryPage();
    if (!book || this.summaryBusy() || !this.aiEnabled || !this.signedIn()) return;
    this.summaryBusy.set(true);
    this.summaryError.set(null);
    this.summaryInfo.set(null);
    try {
      const text = this.pageUrl ? null : await this.pageText(page);
      const res = await this.library.aiSummary(book, page, text);
      this.summaryUsage.set({ used: res.used, limit: res.limit });
      if (!res.summary) {
        this.summaryInfo.set('Bu sayfada özetlenecek bir içerik bulunamadı.');
        return;
      }
      const key = String(page);
      this.summaryUndo.set({ page, summary: this.summaries()[key] ?? null });
      this.summaries.update((all) => ({ ...all, [key]: { text: res.summary!.slice(0, SUMMARY_MAX), ai: true, updatedAt: Date.now() } }));
      this.scheduleSummarySave(0);
    } catch (err) {
      this.summaryError.set(aiErrorMessage(err));
    } finally {
      this.summaryBusy.set(false);
    }
  }

  /** Text layer of a PDF page (only for books we read straight from the PDF). */
  private async pageText(num: number): Promise<string | null> {
    const pdf = this.pdf;
    if (!pdf) return null;
    try {
      const page = await pdf.getPage(num);
      const content = await page.getTextContent();
      const text = content.items
        .map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : ''))
        .join('')
        .replace(/[ \t]+/g, ' ')
        .trim();
      return text || null;
    } catch {
      return null;
    }
  }

  private scheduleSummarySave(delay = 800) {
    const book = this.book();
    if (!book) return;
    if (this.summaryTimer) clearTimeout(this.summaryTimer);
    this.summarySave.set('saving');
    this.summaryTimer = setTimeout(async () => {
      this.summaryTimer = null;
      const ok = await this.library.saveSummaries(this.appUser()?.uid ?? null, book.id, this.summaries());
      if (!this.summaryTimer) this.summarySave.set(ok ? 'saved' : 'error');
    }, delay);
  }

  // ---- Go to a page number ----

  goToInput(event: Event, input: HTMLInputElement) {
    event.preventDefault();
    const num = Number(input.value);
    if (num >= 1) this.goTo(num);
    input.value = String(this.page());
    input.blur();
  }

  pickPen(color: string) {
    this.drawTool.set('pen');
    this.drawColor.set(color);
  }

  clearDrawing() {
    this.clearTick.update((n) => n + 1);
  }

  onStageClick(event: MouseEvent) {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    if (this.noteMode()) {
      if (this.editingId()) this.closeNote();
      else this.addNoteAt(event);
      return;
    }
    if (this.zoom() || this.drawMode()) return;
    const stage = this.stageRef()?.nativeElement;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (event.clientX - rect.left > rect.width / 2) this.next();
    else this.prev();
  }

  /** Dragging a page turns it under the finger, like paper. */
  onPointerDown(event: PointerEvent) {
    if (this.zoom() || this.drawMode() || this.noteMode() || this.flipping()) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    this.drag = { x: event.clientX, t: performance.now(), dir: null, anims: null, starting: false };
  }

  async onPointerMove(event: PointerEvent) {
    const d = this.drag;
    if (!d) return;
    const dx = event.clientX - d.x;
    if (!d.dir) {
      if (Math.abs(dx) < 12 || d.starting) return;
      d.dir = dx < 0 ? 'next' : 'prev';
      d.starting = true;
      try {
        (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId);
      } catch {
        // Pointer already gone.
      }
      d.anims = await this.beginFlip(d.dir);
      d.starting = false;
      if (!d.anims) {
        if (this.drag === d) this.drag = null;
        return;
      }
      if (this.drag !== d) {
        // Finger lifted while the leaf was mounting: finish the turn.
        this.endFlip(d.anims, true);
        return;
      }
    }
    if (!d.anims) return;
    const progress = this.dragProgress(d, event.clientX);
    d.anims.forEach((a) => (a.currentTime = progress * FLIP_MS));
  }

  onPointerUp(event: PointerEvent) {
    const d = this.drag;
    this.drag = null;
    if (!d || !d.dir) return;
    this.suppressClick = true;
    setTimeout(() => (this.suppressClick = false), 400);
    if (!d.anims) return; // still mounting; onPointerMove finishes it
    const progress = this.dragProgress(d, event.clientX);
    const fast = Math.abs(event.clientX - d.x) / Math.max(1, performance.now() - d.t) > 0.5;
    this.endFlip(d.anims, progress > 0.3 || fast);
  }

  private dragProgress(d: { x: number; dir: FlipDir | null }, clientX: number): number {
    const dx = (clientX - d.x) * (d.dir === 'next' ? -1 : 1);
    const span = this.pageW() * (this.double() ? 1.6 : 1);
    return Math.min(0.98, Math.max(0, dx / span));
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent) {
    if (this.status() !== 'ready') return;
    const tag = (event.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (event.key === 'ArrowRight' || event.key === 'PageDown') this.next();
    else if (event.key === 'ArrowLeft' || event.key === 'PageUp') this.prev();
    else if (event.key === 'Home') this.goTo(1);
    else if (event.key === 'End') this.goTo(this.pageCount());
    else return;
    event.preventDefault();
  }

  toggleZoom() {
    this.zoom.update((z) => !z);
  }

  async toggleFullscreen() {
    const el = this.shellRef()?.nativeElement;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await el?.requestFullscreen();
    } catch {
      // Not supported (e.g. iPhone Safari); the reader still works.
    }
  }

  // ---- Progress ----

  private scheduleSave() {
    const book = this.book();
    if (!book || !this.pageCount()) return;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.library.saveProgress(this.appUser()?.uid ?? null, {
        bookId: book.id,
        page: this.page(),
        pageCount: this.pageCount(),
        updatedAt: Date.now(),
      });
    }, 1200);
  }

  ngOnDestroy() {
    this.destroyed = true;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      const book = this.book();
      if (book && this.pageCount()) {
        this.library.saveProgress(this.appUser()?.uid ?? null, {
          bookId: book.id,
          page: this.page(),
          pageCount: this.pageCount(),
          updatedAt: Date.now(),
        });
      }
    }
    if (this.notesTimer) {
      clearTimeout(this.notesTimer);
      const book = this.book();
      if (book) this.library.saveNotes(this.appUser()?.uid ?? null, book.id, this.notes());
    }
    if (this.summaryTimer) {
      clearTimeout(this.summaryTimer);
      const book = this.book();
      if (book) this.library.saveSummaries(this.appUser()?.uid ?? null, book.id, this.summaries());
    }
    this.resizeObs?.disconnect();
    this.resetPdf();
  }
}

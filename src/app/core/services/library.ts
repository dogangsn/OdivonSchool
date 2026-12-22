import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
} from '@angular/fire/firestore';
import { Functions, httpsCallableFromURL } from '@angular/fire/functions';
import { EducationLevel } from '../../models/test-category';
import { apiUrl } from '../utils/api-url';
import { environment } from '../../../environments/environment';

/** One MEB ders kitabı from /kutuphane/kitaplar.json. */
export interface LibraryBook {
  /** MEB's own book id on tymm.meb.gov.tr (also our route id). */
  id: number;
  title: string;
  level: EducationLevel;
  grade: number;
  subject: string;
  volume: number | null;
  /** Official MEB book page. */
  pageUrl: string;
  /** Official MEB PDF. */
  pdfUrl: string | null;
  interactiveUrl: string | null;
}

/** users/{uid}/library/{bookId}: where the reader left off. */
export interface BookProgress {
  bookId: number;
  page: number;
  pageCount: number;
  updatedAt: number;
}

/** One book in <libraryPagesUrl>/index.json: its pages as images on our server. */
export interface BookPages {
  pages: number;
  width: number;
  height: number;
  ext: string;
}

/** A sticky note the reader put on a page (x/y are 0..1 of the page). */
export interface BookNote {
  id: string;
  page: number;
  x: number;
  y: number;
  text: string;
  updatedAt: number;
}

/** A summary of one page, written by the student or drafted by AI and edited. */
export interface PageSummary {
  text: string;
  /** True while the text is the AI draft or an edit of it. */
  ai: boolean;
  updatedAt: number;
}

interface StoredSummaries {
  bookId: number;
  pages: Record<string, PageSummary>;
  updatedAt: number;
}

interface StoredNotes {
  bookId: number;
  notes: BookNote[];
  updatedAt: number;
}

const NOTES_KEY = 'odivon.library.notes';
const SUMMARIES_KEY = 'odivon.library.summaries';
export const SUMMARY_MAX = 2000;
const LOCAL_KEY = 'odivon.library.progress';

/**
 * Akıllı Kütüphane. MEB's PDFs are turned into page images on our own
 * Hosting site (libraryPagesUrl) so the reader never sends students to MEB;
 * MEB's PDF is only a fallback for books not mirrored yet. Progress is saved per user in Firestore so "kaldığın
 * sayfadan devam" works across devices, and in localStorage for guests.
 */
@Injectable({ providedIn: 'root' })
export class LibraryService {
  private firestore = inject(Firestore);
  private functions = inject(Functions);
  private catalogPromise: Promise<LibraryBook[]> | null = null;
  private pagesPromise: Promise<Record<string, BookPages>> | null = null;

  catalog(): Promise<LibraryBook[]> {
    this.catalogPromise ??= fetch('/kutuphane/kitaplar.json')
      .then((res) => {
        if (!res.ok) throw new Error(`kitaplar.json: ${res.status}`);
        return res.json() as Promise<LibraryBook[]>;
      })
      .catch((err) => {
        this.catalogPromise = null;
        throw err;
      });
    return this.catalogPromise;
  }

  /**
   * Books whose pages are already on our server. Until the page index loads
   * (or if it cannot), the whole catalog is returned so the shelf is never empty.
   */
  async readyCatalog(): Promise<LibraryBook[]> {
    const [books, ready] = await Promise.all([this.catalog(), this.pageIndex()]);
    const ids = new Set(Object.keys(ready));
    return ids.size ? books.filter((b) => ids.has(String(b.id))) : books;
  }

  async book(id: number): Promise<LibraryBook | null> {
    return (await this.catalog()).find((b) => b.id === id) ?? null;
  }

  /**
   * The book's pages on our own server (WebP images made from MEB's PDF by
   * scripts/kutuphane-sayfalar.py), or null when this book is not there yet.
   */
  async pages(bookId: number): Promise<{ info: BookPages; url: (page: number) => string } | null> {
    const base = environment.libraryPagesUrl;
    if (!base) return null;
    const info = (await this.pageIndex())[String(bookId)];
    if (!info?.pages) return null;
    return { info, url: (page) => `${base}/${bookId}/${page}.${info.ext}` };
  }

  private pageIndex(): Promise<Record<string, BookPages>> {
    const base = environment.libraryPagesUrl;
    if (!base) return Promise.resolve({});
    this.pagesPromise ??= fetch(`${base}/index.json`, { cache: 'no-cache' })
      .then((res) => (res.ok ? (res.json() as Promise<Record<string, BookPages>>) : {}))
      .catch(() => {
        this.pagesPromise = null;
        return {};
      });
    return this.pagesPromise;
  }

  /**
   * PDF sources to try, in order: MEB's own link, then the optional
   * kitapPdf proxy (functions/src/bookProxy.ts) for browsers that MEB's
   * server refuses cross-site.
   */
  pdfSources(book: LibraryBook): string[] {
    if (!book.pdfUrl) return [];
    const sources = [book.pdfUrl];
    const proxy = environment.libraryProxyUrl;
    if (proxy) sources.push(`${proxy}?url=${encodeURIComponent(book.pdfUrl)}`);
    return sources;
  }

  // ---- Progress ----

  async progress(uid: string | null, bookId: number): Promise<BookProgress | null> {
    const local = this.localAll()[bookId] ?? null;
    if (!uid) return local;
    try {
      const snap = await getDoc(doc(this.firestore, `users/${uid}/library/${bookId}`));
      const remote = snap.exists() ? (snap.data() as BookProgress) : null;
      if (!remote) return local;
      return local && local.updatedAt > remote.updatedAt ? local : remote;
    } catch {
      return local;
    }
  }

  async recent(uid: string | null, max = 6): Promise<BookProgress[]> {
    const local = Object.values(this.localAll());
    let remote: BookProgress[] = [];
    if (uid) {
      try {
        const q = query(collection(this.firestore, `users/${uid}/library`), orderBy('updatedAt', 'desc'), limit(max));
        remote = (await getDocs(q)).docs.map((d) => d.data() as BookProgress);
      } catch {
        remote = [];
      }
    }
    const merged = new Map<number, BookProgress>();
    for (const p of [...remote, ...local]) {
      const prev = merged.get(p.bookId);
      if (!prev || p.updatedAt > prev.updatedAt) merged.set(p.bookId, p);
    }
    return [...merged.values()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, max);
  }

  async saveProgress(uid: string | null, progress: BookProgress): Promise<void> {
    const all = this.localAll();
    all[progress.bookId] = progress;
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(all));
    } catch {
      // Private mode or full storage: Firestore (if signed in) still has it.
    }
    if (!uid) return;
    try {
      await setDoc(doc(this.firestore, `users/${uid}/library/${progress.bookId}`), progress);
    } catch (err) {
      console.warn('[Library] progress not saved:', err);
    }
  }

  // ---- Notes on pages (users/{uid}/bookNotes/{bookId}, localStorage for guests) ----

  async notes(uid: string | null, bookId: number): Promise<BookNote[]> {
    const local = this.localNotes()[bookId] ?? null;
    if (!uid) return local?.notes ?? [];
    try {
      const snap = await getDoc(doc(this.firestore, `users/${uid}/bookNotes/${bookId}`));
      const remote = snap.exists() ? (snap.data() as StoredNotes) : null;
      const best = !remote || (local && local.updatedAt > remote.updatedAt) ? local : remote;
      return best?.notes ?? [];
    } catch {
      return local?.notes ?? [];
    }
  }

  async saveNotes(uid: string | null, bookId: number, notes: BookNote[]): Promise<void> {
    const stored: StoredNotes = {
      bookId,
      notes: notes.filter((n) => n.text.trim()).slice(0, 300),
      updatedAt: Date.now(),
    };
    const all = this.localNotes();
    all[bookId] = stored;
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(all));
    } catch {
      // Private mode or full storage.
    }
    if (!uid) return;
    try {
      await setDoc(doc(this.firestore, `users/${uid}/bookNotes/${bookId}`), stored);
    } catch (err) {
      console.warn('[Library] notes not saved:', err);
    }
  }

  // ---- Page summaries (users/{uid}/bookSummaries/{bookId}, localStorage for guests) ----

  async summaries(uid: string | null, bookId: number): Promise<Record<string, PageSummary>> {
    const local = this.localSummaries()[bookId] ?? null;
    if (!uid) return local?.pages ?? {};
    try {
      const snap = await getDoc(doc(this.firestore, `users/${uid}/bookSummaries/${bookId}`));
      const remote = snap.exists() ? (snap.data() as StoredSummaries) : null;
      const best = !remote || (local && local.updatedAt > remote.updatedAt) ? local : remote;
      return best?.pages ?? {};
    } catch {
      return local?.pages ?? {};
    }
  }

  async saveSummaries(uid: string | null, bookId: number, pages: Record<string, PageSummary>): Promise<boolean> {
    const clean: Record<string, PageSummary> = {};
    for (const [page, s] of Object.entries(pages)) {
      const text = s.text.trim().slice(0, SUMMARY_MAX);
      if (text) clean[page] = { text, ai: !!s.ai, updatedAt: s.updatedAt };
    }
    const stored: StoredSummaries = { bookId, pages: clean, updatedAt: Date.now() };
    const all = this.localSummaries();
    all[bookId] = stored;
    try {
      localStorage.setItem(SUMMARIES_KEY, JSON.stringify(all));
    } catch {
      // Private mode or full storage.
    }
    if (!uid) return true;
    try {
      await setDoc(doc(this.firestore, `users/${uid}/bookSummaries/${bookId}`), stored);
      return true;
    } catch (err) {
      console.warn('[Library] summaries not saved:', err);
      return false;
    }
  }

  /**
   * AI summary of one page (functions/src/aiTools.ts summarizeBookPage).
   * `text` is only sent for PDF-only books; otherwise the server reads the
   * page image from our kitap site. Returns null for pages with nothing to summarise.
   */
  async aiSummary(
    book: LibraryBook,
    page: number,
    text: string | null,
  ): Promise<{ summary: string | null; used: number; limit: number }> {
    const call = httpsCallableFromURL<unknown, { summary: string | null; used: number; limit: number }>(
      this.functions,
      apiUrl('summarizeBookPage'),
      { timeout: 90_000 },
    );
    const res = await call({
      bookId: book.id,
      page,
      grade: book.grade,
      subject: book.subject,
      title: book.title,
      ...(text ? { text: text.slice(0, 20000) } : {}),
    });
    return res.data;
  }

  private localSummaries(): Record<number, StoredSummaries> {
    try {
      return JSON.parse(localStorage.getItem(SUMMARIES_KEY) || '{}');
    } catch {
      return {};
    }
  }

  private localNotes(): Record<number, StoredNotes> {
    try {
      return JSON.parse(localStorage.getItem(NOTES_KEY) || '{}');
    } catch {
      return {};
    }
  }

  private localAll(): Record<number, BookProgress> {
    try {
      return JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}');
    } catch {
      return {};
    }
  }
}

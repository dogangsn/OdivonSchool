import type { EducationLevel } from '../../models/test-category';
import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  collection,
  collectionData,
  doc,
  docData,
  query,
  where,
  orderBy,
  limit as fbLimit,
  addDoc,
  updateDoc,
  serverTimestamp,
  getCountFromServer,
  getDoc,
  getDocs,
  documentId,
  startAfter,
} from '@angular/fire/firestore';
import { Observable, defer, from, map } from 'rxjs';
import { HOUR, cachedDocs, isFresh, markFresh, memo } from './read-cache';
import { TestCategory } from '../../models/test-category';
import { Question } from '../../models/question';
import { TestAttempt } from '../../models/test-attempt';
import { AppUser, UserRole } from '../../models/user';

/**
 * Thin wrapper around Firestore collections used across the app.
 * Keeping all collection paths here avoids typos/duplication elsewhere.
 */
@Injectable({ providedIn: 'root' })
export class FirestoreService {
  private firestore = inject(Firestore);

  // ---- Categories ----
  //
  // Reads are the scarce resource (Spark: 50k/day). The whole catalog (~450 konular) is kept
  // as one JSON snapshot in `catalog/categories` (written by scripts/soru-bankasi.js --seed),
  // so a visitor pays 1 read instead of one per konu, and the result is kept for 12 hours.

  private categoriesOnce(): Promise<TestCategory[]> {
    return memo('categories', CATEGORY_TTL, async () => {
      const stored = readCatalog();
      if (stored) return stored;
      let list: TestCategory[] | null = null;
      try {
        const snap = await getDoc(doc(this.firestore, 'catalog/categories'));
        const json = snap.exists() ? (snap.data()['json'] as string | undefined) : undefined;
        if (json) list = JSON.parse(json) as TestCategory[];
      } catch {
        /* snapshot yok → koleksiyon */
      }
      if (!list) {
        const snap = await getDocs(collection(this.firestore, 'categories'));
        list = snap.docs.map((d) => ({ ...(d.data() as TestCategory), id: d.id }));
      }
      writeCatalog(list);
      return list;
    });
  }

  allCategories(): Observable<TestCategory[]> {
    return defer(() => from(this.categoriesOnce())).pipe(
      map((list) => list.slice().sort((a, b) => {
        if (a.level !== b.level) return a.level.localeCompare(b.level);
        return (a.order ?? 0) - (b.order ?? 0);
      }))
    );
  }

  categoriesByLevel(level: string): Observable<TestCategory[]> {
    return defer(() => from(this.categoriesOnce())).pipe(
      map((list) => list.filter((c) => c.level === level).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)))
    );
  }

  categoryById(id: string): Observable<TestCategory | undefined> {
    return defer(() => from(this.categoriesOnce())).pipe(map((list) => list.find((c) => c.id === id)));
  }

  // ---- Questions ----
  private approvedQuery(categoryId: string) {
    return query(
      collection(this.firestore, 'questions'),
      where('categoryId', '==', categoryId),
      where('reviewStatus', '==', 'approved')
    );
  }

  /** Every approved question of a konu, from the browser cache when it was read in the last hours. */
  approvedQuestions(categoryId: string): Promise<Question[]> {
    return cachedDocs<Question>(`q:${categoryId}`, QUESTION_TTL, this.approvedQuery(categoryId));
  }

  /**
   * Picks `count` random approved questions for a category. Reads once (no live
   * listener) so an admin approving a question mid-test can't reset the session.
   */
  questionsForCategory(categoryId: string, count: number): Observable<Question[]> {
    return defer(() => from(this.approvedQuestions(categoryId))).pipe(map((list) => shuffle(list).slice(0, count)));
  }

  /**
   * About `count` approved questions of a konu for pickers that only need a few per konu
   * (deneme, yazılı): the whole cached pool when it is fresh, otherwise a random window of
   * `count` documents (ids are hashes, so a random start is a random sample). Costs `count`
   * reads instead of the whole konu.
   */
  async sampleQuestions(categoryId: string, count: number): Promise<Question[]> {
    const key = `q:${categoryId}`;
    if (isFresh(key, QUESTION_TTL)) return this.approvedQuestions(categoryId);
    return memo(`s:${categoryId}:${count}`, QUESTION_TTL, async () => {
      const base = this.approvedQuery(categoryId);
      const start = randomCursor(categoryId);
      const toRows = (docs: { id: string; data: () => unknown }[]) => docs.map((d) => ({ ...(d.data() as Question), id: d.id }));
      const first = toRows((await getDocs(query(base, orderBy(documentId()), startAfter(start), fbLimit(count)))).docs);
      if (first.length >= count) return first;
      // Pencere sona taştı: baştan devam et.
      const rest = toRows((await getDocs(query(base, orderBy(documentId()), fbLimit(count - first.length)))).docs);
      const seen = new Set(first.map((q) => q.id));
      const all = [...first, ...rest.filter((q) => !seen.has(q.id))];
      // Konunun tamamı geldiyse tam havuz olarak işaretle.
      if (all.length < count) markFresh(key);
      return all;
    });
  }

  /** Number of approved questions in a category (one aggregation read). */
  async approvedCount(categoryId: string): Promise<number> {
    const q = query(
      collection(this.firestore, 'questions'),
      where('categoryId', '==', categoryId),
      where('reviewStatus', '==', 'approved')
    );
    const snap = await getCountFromServer(q);
    return snap.data().count;
  }

  // ---- Test attempts (history + success rates) ----
  saveAttempt(attempt: Omit<TestAttempt, 'id'>) {
    const ref = collection(this.firestore, 'testAttempts');
    return addDoc(ref, attempt);
  }

  /** Tests the user started since `since` (ms) — used for the free daily limit. */
  async attemptsCountSince(userId: string, since: number): Promise<number> {
    const q = query(
      collection(this.firestore, 'testAttempts'),
      where('userId', '==', userId),
      where('startedAt', '>=', since),
      orderBy('startedAt', 'desc')
    );
    const snap = await getCountFromServer(q);
    return snap.data().count;
  }

  attemptsForUser(userId: string): Observable<TestAttempt[]> {
    const ref = collection(this.firestore, 'testAttempts');
    const q = query(ref, where('userId', '==', userId), orderBy('startedAt', 'desc'));
    return collectionData(q, { idField: 'id' }) as Observable<TestAttempt[]>;
  }

  // ---- Admin: all subscribers / all attempts ----
  allUsers(): Observable<AppUser[]> {
    const ref = collection(this.firestore, 'users');
    return collectionData(ref, { idField: 'uid' }) as Observable<AppUser[]>;
  }

  allAttempts(): Observable<TestAttempt[]> {
    const ref = collection(this.firestore, 'testAttempts');
    const q = query(ref, orderBy('startedAt', 'desc'), fbLimit(500));
    return collectionData(q, { idField: 'id' }) as Observable<TestAttempt[]>;
  }

  userById(uid: string): Observable<AppUser> {
    return docData(doc(this.firestore, `users/${uid}`), { idField: 'uid' }) as Observable<AppUser>;
  }

  async updateUserRole(uid: string, role: UserRole): Promise<void> {
    const ref = doc(this.firestore, `users/${uid}`);
    await updateDoc(ref, { role });
  }

  async updateUserSubscription(
    uid: string,
    subscriptionStatus: 'active' | 'none' | 'trial' | 'expired'
  ): Promise<void> {
    const ref = doc(this.firestore, `users/${uid}`);
    await updateDoc(ref, { subscriptionStatus });
  }

  async updateUserProfile(
    uid: string,
    updates: {
      displayName?: string;
      gradeLevel?: EducationLevel;
      grade?: number | null;
      gradeYear?: number;
      preschoolAge?: 4 | 5 | null;
    }
  ): Promise<void> {
    const ref = doc(this.firestore, `users/${uid}`);
    await updateDoc(ref, updates);
  }
}

const CATEGORY_TTL = 12 * HOUR;
const QUESTION_TTL = 6 * HOUR;
const CATALOG_KEY = 'odivon_fsq_v1:catalog';

function readCatalog(): TestCategory[] | null {
  try {
    const raw = localStorage.getItem(CATALOG_KEY);
    if (!raw) return null;
    const { at, list } = JSON.parse(raw) as { at: number; list: TestCategory[] };
    return Date.now() - at < CATEGORY_TTL && Array.isArray(list) && list.length ? list : null;
  } catch {
    return null;
  }
}

function writeCatalog(list: TestCategory[]) {
  try {
    localStorage.setItem(CATALOG_KEY, JSON.stringify({ at: Date.now(), list }));
  } catch {
    /* depolama dolu */
  }
}

/** A random document id inside the konu's id range (bank ids are `<categoryId>_ob_<sha1>`). */
function randomCursor(categoryId: string): string {
  const hex = Array.from({ length: 10 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return Math.random() < 0.85 ? `${categoryId}_ob_${hex}` : hex;
}

/** Fisher-Yates shuffle on a copy. */
function shuffle<T>(list: T[]): T[] {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

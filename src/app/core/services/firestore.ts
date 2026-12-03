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
} from '@angular/fire/firestore';
import { Observable, map, take } from 'rxjs';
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
  allCategories(): Observable<TestCategory[]> {
    const ref = collection(this.firestore, 'categories');
    return (collectionData(ref, { idField: 'id' }) as Observable<TestCategory[]>).pipe(
      map((list) => list.slice().sort((a, b) => {
        if (a.level !== b.level) return a.level.localeCompare(b.level);
        return (a.order ?? 0) - (b.order ?? 0);
      }))
    );
  }

  categoriesByLevel(level: string): Observable<TestCategory[]> {
    const ref = collection(this.firestore, 'categories');
    const q = query(ref, where('level', '==', level));
    return (collectionData(q, { idField: 'id' }) as Observable<TestCategory[]>).pipe(
      map((list) => list.slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0)))
    );
  }

  categoryById(id: string): Observable<TestCategory | undefined> {
    const ref = doc(this.firestore, `categories/${id}`);
    return docData(ref, { idField: 'id' }) as Observable<TestCategory | undefined>;
  }

  // ---- Questions ----
  /**
   * Picks `count` random approved questions for a category. Reads once (no live
   * listener) so an admin approving a question mid-test can't reset the session.
   */
  questionsForCategory(categoryId: string, count: number): Observable<Question[]> {
    const ref = collection(this.firestore, 'questions');
    const q = query(
      ref,
      where('categoryId', '==', categoryId),
      where('reviewStatus', '==', 'approved')
    );
    return (collectionData(q, { idField: 'id' }) as Observable<Question[]>).pipe(
      take(1),
      map((list) => shuffle(list).slice(0, count))
    );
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

/** Fisher-Yates shuffle on a copy. */
function shuffle<T>(list: T[]): T[] {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

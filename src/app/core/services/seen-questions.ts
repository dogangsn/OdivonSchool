import { Injectable, inject } from '@angular/core';
import { Firestore, doc, getDoc, setDoc } from '@angular/fire/firestore';
import { firstValueFrom } from 'rxjs';
import { Question } from '../../models/question';
import { FirestoreService } from './firestore';
import { RotationPick, SeenAnswer, SeenMap, pickRotating, seenUpdates } from '../question-rotation';

const GUEST_KEY = 'odivon_seen_questions_v1';

/**
 * Çözülen soruları hatırlar (üye: users/{uid}/seenQuestions/{categoryId},
 * misafir: localStorage) ve yeni testte önce görülmemiş soruları seçer.
 */
@Injectable({ providedIn: 'root' })
export class SeenQuestionsService {
  private firestore = inject(Firestore);
  private questionsSvc = inject(FirestoreService);

  async load(uid: string | null, categoryId: string): Promise<SeenMap> {
    if (!uid) return this.guestAll()[categoryId] ?? {};
    try {
      const snap = await getDoc(doc(this.firestore, `users/${uid}/seenQuestions/${categoryId}`));
      return ((snap.data()?.['q'] as SeenMap | undefined) ?? {});
    } catch (err) {
      console.warn('[SeenQuestions] read failed:', err);
      return {};
    }
  }

  /** Konunun tüm onaylı sorularından `count` tanesini rotasyonla seçer. */
  async pick(uid: string | null, categoryId: string, count: number): Promise<RotationPick<Question>> {
    const [pool, seen] = await Promise.all([
      firstValueFrom(this.questionsSvc.questionsForCategory(categoryId, Number.MAX_SAFE_INTEGER)),
      this.load(uid, categoryId),
    ]);
    return pickRotating(pool, seen, count);
  }

  /** Çözülen soruları işaretler. Hata fırlatmaz. */
  async record(uid: string | null, answers: SeenAnswer[]): Promise<void> {
    const now = Date.now();
    const updates = seenUpdates(answers, now);
    if (!updates.size) return;
    if (!uid) {
      const all = this.guestAll();
      for (const [cat, m] of updates) all[cat] = { ...(all[cat] ?? {}), ...m };
      try {
        localStorage.setItem(GUEST_KEY, JSON.stringify(all));
      } catch {
        /* private mode etc. */
      }
      return;
    }
    await Promise.all(
      [...updates].map(([cat, q]) =>
        setDoc(doc(this.firestore, `users/${uid}/seenQuestions/${cat}`), { q, updatedAt: now }, { merge: true }).catch((err) =>
          console.warn('[SeenQuestions] write failed:', err)
        )
      )
    );
  }

  private guestAll(): Record<string, SeenMap> {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return {};
      return JSON.parse(localStorage.getItem(GUEST_KEY) ?? '{}') ?? {};
    } catch {
      return {};
    }
  }
}

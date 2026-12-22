import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  addDoc,
  collection,
  collectionData,
  deleteDoc,
  doc,
  orderBy,
  query,
  setDoc,
} from '@angular/fire/firestore';
import { Observable, of } from 'rxjs';
import type { Question } from '../../models/question';

export type QuestionReportReason = 'wrong_answer' | 'typo' | 'unclear' | 'other';

export const REPORT_REASONS: readonly { id: QuestionReportReason; label: string }[] = [
  { id: 'wrong_answer', label: 'Doğru cevap hatalı' },
  { id: 'typo', label: 'Yazım / bilgi hatası var' },
  { id: 'unclear', label: 'Soru veya şıklar anlaşılmıyor' },
  { id: 'other', label: 'Diğer' },
];

export interface BookmarkedQuestion {
  questionId: string;
  categoryId: string;
  subject: string;
  prompt: string;
  options: { id: string; text: string }[];
  correctOptionId: string;
  explanation: string;
  savedAt: number;
}

@Injectable({ providedIn: 'root' })
export class QuestionFeedbackService {
  private firestore = inject(Firestore);

  bookmarks$(uid: string | null | undefined): Observable<BookmarkedQuestion[]> {
    if (!uid) return of([]);
    const q = query(
      collection(this.firestore, `users/${uid}/bookmarks`),
      orderBy('savedAt', 'desc')
    );
    return collectionData(q) as Observable<BookmarkedQuestion[]>;
  }

  async saveBookmark(uid: string, question: Question): Promise<void> {
    const data: BookmarkedQuestion = {
      questionId: question.id,
      categoryId: question.categoryId,
      subject: question.subject ?? '',
      prompt: question.prompt.slice(0, 1000),
      options: (question.options ?? []).slice(0, 5).map((o) => ({ id: o.id, text: o.text.slice(0, 300) })),
      correctOptionId: question.correctOptionId,
      explanation: (question.explanation ?? '').slice(0, 1000),
      savedAt: Date.now(),
    };
    await setDoc(doc(this.firestore, `users/${uid}/bookmarks/${question.id}`), data);
  }

  async removeBookmark(uid: string, questionId: string): Promise<void> {
    await deleteDoc(doc(this.firestore, `users/${uid}/bookmarks/${questionId}`));
  }

  private reportedThisSession = new Set<string>();

  hasReported(questionId: string): boolean {
    return this.reportedThisSession.has(questionId);
  }

  async reportQuestion(
    uid: string,
    question: Question,
    reason: QuestionReportReason,
    note: string
  ): Promise<void> {
    if (this.reportedThisSession.has(question.id)) return;
    await addDoc(collection(this.firestore, 'questionReports'), {
      uid,
      questionId: question.id,
      categoryId: question.categoryId,
      subject: question.subject ?? '',
      outcomeCode: question.outcomeCode ?? null,
      prompt: question.prompt.slice(0, 300),
      reason,
      note: note.trim().slice(0, 400),
      status: 'open',
      createdAt: Date.now(),
    });
    this.reportedThisSession.add(question.id);
  }
}

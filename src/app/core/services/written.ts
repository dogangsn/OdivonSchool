import { Injectable, inject } from '@angular/core';
import { Firestore, collection, collectionData, doc, docData, getDoc, setDoc, updateDoc, writeBatch } from '@angular/fire/firestore';
import { Observable, catchError, map, of } from 'rxjs';
import { Assignment, AssignmentRef, Submission, WrittenAnswer } from '../../models/classroom';
import { WRITTEN_FEEDBACK_MAX, WRITTEN_MAX_ANSWER, clampMarks, gradedSubmission } from '../written';

/** Yazılı cevaplı ödev: öğrenci yazar, öğretmen puanlar ya da düzeltmeye geri gönderir. */
@Injectable({ providedIn: 'root' })
export class WrittenService {
  private fs = inject(Firestore);

  private path(classId: string, assignmentId: string, uid: string) {
    return `classes/${classId}/assignments/${assignmentId}/written/${uid}`;
  }

  myAnswer(ref: AssignmentRef, uid: string): Observable<WrittenAnswer | null> {
    return (docData(doc(this.fs, this.path(ref.classId, ref.assignmentId, uid))) as Observable<WrittenAnswer | undefined>).pipe(
      map((x) => x ?? null),
      catchError(() => of(null))
    );
  }

  async submit(ref: AssignmentRef, user: { uid: string; displayName: string }, answers: string[], existing: WrittenAnswer | null) {
    const now = Date.now();
    const clean = answers.map((a) => a.slice(0, WRITTEN_MAX_ANSWER));
    const d = doc(this.fs, this.path(ref.classId, ref.assignmentId, user.uid));
    if (existing) {
      await updateDoc(d, { answers: clean, status: 'submitted', updatedAt: now, displayName: user.displayName.slice(0, 80) });
    } else {
      const a: WrittenAnswer = {
        uid: user.uid,
        displayName: user.displayName.slice(0, 80),
        answers: clean,
        status: 'submitted',
        submittedAt: now,
        updatedAt: now,
      };
      await setDoc(d, a);
    }
  }

  answers(classId: string, assignmentId: string): Observable<WrittenAnswer[]> {
    return (collectionData(collection(this.fs, `classes/${classId}/assignments/${assignmentId}/written`)) as Observable<
      WrittenAnswer[]
    >).pipe(catchError(() => of([] as WrittenAnswer[])));
  }

  /** Saves the marks and writes the matching class submission in one batch. */
  async grade(classId: string, assignment: Assignment, answer: WrittenAnswer, scores: number[], feedback: string) {
    const prompts = assignment.writtenPrompts ?? [];
    const marks = clampMarks(prompts, scores);
    const subRef = doc(this.fs, `classes/${classId}/assignments/${assignment.id}/submissions/${answer.uid}`);
    const prevSnap = await getDoc(subRef).catch(() => null);
    const prev = prevSnap?.exists() ? (prevSnap.data() as Submission) : null;
    const now = Date.now();
    const batch = writeBatch(this.fs);
    batch.update(doc(this.fs, this.path(classId, assignment.id, answer.uid)), {
      scores: marks,
      feedback: feedback.trim().slice(0, WRITTEN_FEEDBACK_MAX),
      gradedAt: now,
      status: 'graded',
    });
    batch.set(subRef, gradedSubmission(prompts, answer, marks, prev, now));
    await batch.commit();
  }

  async sendBack(classId: string, assignmentId: string, uid: string, feedback: string) {
    await updateDoc(doc(this.fs, this.path(classId, assignmentId, uid)), {
      status: 'returned',
      feedback: feedback.trim().slice(0, WRITTEN_FEEDBACK_MAX),
    });
  }
}

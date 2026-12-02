import { Injectable, inject } from '@angular/core';
import { Firestore, collection, collectionData, doc, docData, setDoc } from '@angular/fire/firestore';
import { Observable, catchError, map, of } from 'rxjs';
import { CardAnswer } from '../answer-cards';

/** classes/{c}/cardRounds/{id} */
export interface CardRound {
  id: string;
  question: string;
  correct: CardAnswer | '';
  answers: Record<string, CardAnswer>; // uid → answer
  createdAt: number;
}

@Injectable({ providedIn: 'root' })
export class AnswerCardService {
  private fs = inject(Firestore);

  cardMap(classId: string): Observable<Record<string, number>> {
    return (docData(doc(this.fs, `classes/${classId}/cards/map`)) as Observable<{ assign?: Record<string, number> } | undefined>).pipe(
      map((d) => d?.assign ?? {}),
      catchError(() => of({}))
    );
  }

  async saveMap(classId: string, assign: Record<string, number>) {
    await setDoc(doc(this.fs, `classes/${classId}/cards/map`), { assign, updatedAt: Date.now() });
  }

  rounds(classId: string): Observable<CardRound[]> {
    return (collectionData(collection(this.fs, `classes/${classId}/cardRounds`)) as Observable<CardRound[]>).pipe(
      map((l) => [...l].sort((a, b) => b.createdAt - a.createdAt)),
      catchError(() => of([] as CardRound[]))
    );
  }

  async saveRound(classId: string, r: Omit<CardRound, 'id' | 'createdAt'>) {
    const id = doc(collection(this.fs, `classes/${classId}/cardRounds`)).id;
    const round: CardRound = { ...r, id, question: r.question.slice(0, 300), createdAt: Date.now() };
    await setDoc(doc(this.fs, `classes/${classId}/cardRounds/${id}`), round);
    return round;
  }
}

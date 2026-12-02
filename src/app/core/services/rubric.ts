import { Injectable, inject } from '@angular/core';
import { Firestore, collection, collectionData, deleteDoc, doc, query, setDoc, where } from '@angular/fire/firestore';
import { Observable, catchError, map, of } from 'rxjs';
import { Rubric, SavedRubric, cleanRubric } from '../rubric';

@Injectable({ providedIn: 'root' })
export class RubricService {
  private fs = inject(Firestore);

  mine(uid: string): Observable<SavedRubric[]> {
    return (collectionData(query(collection(this.fs, 'teacherRubrics'), where('ownerId', '==', uid))) as Observable<SavedRubric[]>).pipe(
      map((l) => [...l].sort((a, b) => b.updatedAt - a.updatedAt)),
      catchError(() => of([] as SavedRubric[]))
    );
  }

  async save(uid: string, r: Rubric, id?: string): Promise<string> {
    const ref = id ? doc(this.fs, `teacherRubrics/${id}`) : doc(collection(this.fs, 'teacherRubrics'));
    const d: SavedRubric = { ...cleanRubric(r), id: ref.id, ownerId: uid, updatedAt: Date.now() };
    await setDoc(ref, d);
    return ref.id;
  }

  async remove(id: string) {
    await deleteDoc(doc(this.fs, `teacherRubrics/${id}`));
  }
}

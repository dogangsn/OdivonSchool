import { Injectable, inject } from '@angular/core';
import { Firestore, collection, collectionData, deleteDoc, doc, setDoc, updateDoc } from '@angular/fire/firestore';
import { Observable, catchError, map, of } from 'rxjs';
import { ManualColumn, ManualKind } from '../gradebook';

/** Elle girilen not sütunları: classes/{classId}/grades/{columnId} (yalnız öğretmen). */
@Injectable({ providedIn: 'root' })
export class GradebookService {
  private fs = inject(Firestore);

  columns(classId: string): Observable<ManualColumn[]> {
    return (collectionData(collection(this.fs, `classes/${classId}/grades`)) as Observable<ManualColumn[]>).pipe(
      map((list) => [...list].sort((a, b) => a.createdAt - b.createdAt)),
      catchError(() => of([] as ManualColumn[]))
    );
  }

  async addColumn(classId: string, title: string, kind: ManualKind): Promise<string> {
    const ref = doc(collection(this.fs, `classes/${classId}/grades`));
    const col: ManualColumn = { id: ref.id, title: title.trim().slice(0, 60), kind, scores: {}, createdAt: Date.now() };
    await setDoc(ref, col);
    return ref.id;
  }

  async renameColumn(classId: string, columnId: string, title: string): Promise<void> {
    await updateDoc(doc(this.fs, `classes/${classId}/grades/${columnId}`), { title: title.trim().slice(0, 60) });
  }

  /** Replaces the whole score map (a deleted score drops out). */
  async saveScores(classId: string, columnId: string, scores: Record<string, number>): Promise<void> {
    await updateDoc(doc(this.fs, `classes/${classId}/grades/${columnId}`), { scores });
  }

  async deleteColumn(classId: string, columnId: string): Promise<void> {
    await deleteDoc(doc(this.fs, `classes/${classId}/grades/${columnId}`));
  }
}

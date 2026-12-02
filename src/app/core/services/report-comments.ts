import { Injectable, inject } from '@angular/core';
import { Firestore, doc, docData, setDoc } from '@angular/fire/firestore';
import { Observable, catchError, map, of } from 'rxjs';
import { COMMENT_MAX, ReportComments } from '../report-comment';

@Injectable({ providedIn: 'root' })
export class ReportCommentService {
  private fs = inject(Firestore);

  get(classId: string, term: string): Observable<Record<string, string>> {
    return (docData(doc(this.fs, `classes/${classId}/reportComments/${term}`)) as Observable<ReportComments | undefined>).pipe(
      map((d) => d?.comments ?? {}),
      catchError(() => of({}))
    );
  }

  async save(classId: string, term: string, comments: Record<string, string>) {
    const clean = Object.fromEntries(
      Object.entries(comments)
        .map(([k, v]) => [k, v.trim().slice(0, COMMENT_MAX)])
        .filter(([, v]) => v)
    );
    await setDoc(doc(this.fs, `classes/${classId}/reportComments/${term}`), { term, comments: clean, updatedAt: Date.now() });
  }
}

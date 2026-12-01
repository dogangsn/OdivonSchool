import { Injectable, inject } from '@angular/core';
import { Firestore, collection, collectionData, doc, docData, setDoc } from '@angular/fire/firestore';
import { Observable, catchError, map, of } from 'rxjs';
import { AttendanceDay, Mark, SeatingPlan } from '../attendance';

@Injectable({ providedIn: 'root' })
export class AttendanceService {
  private fs = inject(Firestore);

  days(classId: string): Observable<AttendanceDay[]> {
    return (collectionData(collection(this.fs, `classes/${classId}/attendance`)) as Observable<AttendanceDay[]>).pipe(
      map((l) => [...l].sort((a, b) => b.date.localeCompare(a.date))),
      catchError(() => of([] as AttendanceDay[]))
    );
  }

  async saveDay(classId: string, date: string, marks: Record<string, Mark>) {
    const d: AttendanceDay = { date, marks, updatedAt: Date.now() };
    await setDoc(doc(this.fs, `classes/${classId}/attendance/${date}`), d);
  }

  seating(classId: string): Observable<SeatingPlan | null> {
    return (docData(doc(this.fs, `classes/${classId}/seating/plan`)) as Observable<SeatingPlan | undefined>).pipe(
      map((x) => x ?? null),
      catchError(() => of(null))
    );
  }

  async saveSeating(classId: string, plan: Omit<SeatingPlan, 'updatedAt'>) {
    await setDoc(doc(this.fs, `classes/${classId}/seating/plan`), { ...plan, updatedAt: Date.now() });
  }
}

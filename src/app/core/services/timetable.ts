import { Injectable, inject } from '@angular/core';
import { Firestore, doc, docData, setDoc } from '@angular/fire/firestore';
import { Observable, catchError, map, of } from 'rxjs';
import { Timetable, emptyTimetable, prunePlans } from '../timetable';

@Injectable({ providedIn: 'root' })
export class TimetableService {
  private fs = inject(Firestore);

  get(uid: string): Observable<Timetable> {
    return (docData(doc(this.fs, `teacherTimetable/${uid}`)) as Observable<Timetable | undefined>).pipe(
      map((t) => (t ? { ...emptyTimetable(), ...t } : emptyTimetable())),
      catchError(() => of(emptyTimetable()))
    );
  }

  async save(uid: string, t: Timetable) {
    const today = new Date().toISOString().slice(0, 10);
    const d: Timetable = { bells: t.bells, week: t.week, plans: prunePlans(t.plans, today), updatedAt: Date.now() };
    await setDoc(doc(this.fs, `teacherTimetable/${uid}`), d);
  }
}

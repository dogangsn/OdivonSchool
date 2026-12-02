import { Injectable, inject } from '@angular/core';
import { Firestore, collection, collectionData, deleteDoc, doc, setDoc, writeBatch } from '@angular/fire/firestore';
import { Observable, catchError, firstValueFrom, map, of } from 'rxjs';
import { ANNOUNCE_MAX, ClassEvent } from '../calendar';
import { FamilyService } from './family';
import { AppUser } from '../../models/user';
import { ClassMember } from '../../models/classroom';
import { FamilyThread } from '../../models/family';

export interface Announcement {
  id: string;
  text: string;
  toParents: boolean;
  toStudents: boolean;
  count: number;
  createdAt: number;
}

@Injectable({ providedIn: 'root' })
export class CalendarService {
  private fs = inject(Firestore);
  private family = inject(FamilyService);

  events(classId: string): Observable<ClassEvent[]> {
    return (collectionData(collection(this.fs, `classes/${classId}/events`)) as Observable<ClassEvent[]>).pipe(
      map((l) => [...l].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))),
      catchError(() => of([] as ClassEvent[]))
    );
  }

  async save(classId: string, e: Omit<ClassEvent, 'id' | 'createdAt'>, id?: string): Promise<string> {
    const ref = id ? doc(this.fs, `classes/${classId}/events/${id}`) : doc(collection(this.fs, `classes/${classId}/events`));
    const ev: ClassEvent = {
      id: ref.id,
      title: e.title.trim().slice(0, 100),
      date: e.date,
      time: e.time || '',
      kind: e.kind,
      note: e.note.trim().slice(0, 500),
      createdAt: Date.now(),
    };
    await setDoc(ref, ev);
    return ref.id;
  }

  async remove(classId: string, id: string) {
    await deleteDoc(doc(this.fs, `classes/${classId}/events/${id}`));
  }

  announcements(classId: string): Observable<Announcement[]> {
    return (collectionData(collection(this.fs, `classes/${classId}/announcements`)) as Observable<Announcement[]>).pipe(
      map((l) => [...l].sort((a, b) => b.createdAt - a.createdAt)),
      catchError(() => of([] as Announcement[]))
    );
  }

  /**
   * One message to every family: it lands in each student's teacher–parent
   * thread (parents see it in the Veli Paneli), and optionally on the
   * students' class board. Batches stay under Firestore's 500-write limit.
   */
  async announce(classId: string, teacher: AppUser, members: ClassMember[], text: string, toParents: boolean, toStudents: boolean) {
    const clean = text.trim().slice(0, ANNOUNCE_MAX);
    if (!clean || (!toParents && !toStudents)) return 0;
    const now = Date.now();
    const sender = (teacher.displayName || 'Öğretmen').slice(0, 80);
    let count = 0;
    if (toParents && members.length) {
      const threads = new Map((await firstValueFrom(this.family.threads(classId))).map((t) => [t.studentUid, t]));
      const body = `📢 Duyuru: ${clean}`.slice(0, 1000);
      for (let i = 0; i < members.length; i += 200) {
        const batch = writeBatch(this.fs);
        for (const m of members.slice(i, i + 200)) {
          const prev = threads.get(m.uid);
          batch.set(doc(collection(this.fs, `classes/${classId}/families/${m.uid}/messages`)), {
            from: 'teacher', senderUid: teacher.uid, senderName: sender, text: body, createdAt: now,
          });
          const t: FamilyThread = {
            studentUid: m.uid,
            studentName: (prev?.studentName || m.displayName || 'Öğrenci').slice(0, 80),
            lastAt: now,
            lastText: body.slice(0, 120),
            lastFrom: 'teacher',
            teacherSeenAt: now,
            parentSeenAt: prev?.parentSeenAt ?? 0,
          };
          batch.set(doc(this.fs, `classes/${classId}/families/${m.uid}`), t);
          count++;
        }
        await batch.commit();
      }
    }
    if (toStudents) {
      await setDoc(doc(collection(this.fs, `classes/${classId}/messages`)), {
        classId, teacherId: teacher.uid, teacherName: sender, text: `📢 ${clean}`.slice(0, 1000), audience: ['all'], link: null, linkLabel: null, createdAt: now,
      });
    }
    const ref = doc(collection(this.fs, `classes/${classId}/announcements`));
    const log: Announcement = { id: ref.id, text: clean, toParents, toStudents, count, createdAt: now };
    await setDoc(ref, log);
    return count;
  }
}

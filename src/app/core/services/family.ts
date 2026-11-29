import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  collection,
  collectionData,
  deleteDoc,
  doc,
  docData,
  limit,
  orderBy,
  query,
  setDoc,
  where,
  writeBatch,
} from '@angular/fire/firestore';
import { Observable, catchError, map, of } from 'rxjs';
import { AppUser } from '../../models/user';
import { Classroom, ClassMember } from '../../models/classroom';
import { BehaviorEvent, ClassInfo, FamilyMessage, FamilyThread } from '../../models/family';
import { BEHAVIOR_NOTE_MAX, BehaviorSkill, FAMILY_MESSAGE_MAX } from '../behavior';

/** Davranış puanı + öğretmen–veli mesajlaşma (ClassDojo tarzı). */
@Injectable({ providedIn: 'root' })
export class FamilyService {
  private fs = inject(Firestore);

  // --- Class info (readable by parents; no join code) ---
  classInfo(classId: string): Observable<ClassInfo | null> {
    return (docData(doc(this.fs, `classes/${classId}/public/info`)) as Observable<ClassInfo | undefined>).pipe(
      map((x) => x ?? null),
      catchError(() => of(null))
    );
  }

  /** Teacher or a member keeps the public card in step with the class (rules check it matches). */
  async ensureClassInfo(c: Classroom): Promise<void> {
    const key = `odivon_ci_${c.id}_${c.name}_${c.teacherName}_${c.grade}`;
    try {
      if (sessionStorage.getItem(key)) return;
    } catch {}
    try {
      await setDoc(doc(this.fs, `classes/${c.id}/public/info`), {
        name: c.name,
        teacherName: c.teacherName ?? '',
        grade: c.grade,
      } satisfies ClassInfo);
      try {
        sessionStorage.setItem(key, '1');
      } catch {}
    } catch {
      /* not critical */
    }
  }

  // --- Behaviour points ---
  classBehavior(classId: string): Observable<BehaviorEvent[]> {
    return (
      collectionData(query(collection(this.fs, `classes/${classId}/behavior`), orderBy('createdAt', 'desc'), limit(500)), {
        idField: 'id',
      }) as Observable<BehaviorEvent[]>
    ).pipe(catchError(() => of([])));
  }

  studentBehavior(classId: string, studentUid: string): Observable<BehaviorEvent[]> {
    return (
      collectionData(
        query(
          collection(this.fs, `classes/${classId}/behavior`),
          where('studentUid', '==', studentUid),
          orderBy('createdAt', 'desc'),
          limit(100)
        ),
        { idField: 'id' }
      ) as Observable<BehaviorEvent[]>
    ).pipe(catchError(() => of([])));
  }

  async give(c: Classroom, teacher: AppUser, students: Pick<ClassMember, 'uid' | 'displayName'>[], skill: BehaviorSkill, note = '') {
    const batch = writeBatch(this.fs);
    const now = Date.now();
    for (const s of students.slice(0, 60)) {
      const ref = doc(collection(this.fs, `classes/${c.id}/behavior`));
      const e: Omit<BehaviorEvent, 'id'> = {
        classId: c.id,
        studentUid: s.uid,
        studentName: (s.displayName || 'Öğrenci').slice(0, 80),
        skillId: skill.id,
        label: skill.label,
        emoji: skill.emoji,
        points: skill.points,
        note: note.trim().slice(0, BEHAVIOR_NOTE_MAX),
        teacherId: teacher.uid,
        createdAt: now,
      };
      batch.set(ref, e);
    }
    await batch.commit();
  }

  removeBehavior(classId: string, id: string) {
    return deleteDoc(doc(this.fs, `classes/${classId}/behavior/${id}`));
  }

  // --- Teacher ↔ parent threads ---
  threads(classId: string): Observable<FamilyThread[]> {
    return (collectionData(collection(this.fs, `classes/${classId}/families`)) as Observable<FamilyThread[]>).pipe(
      catchError(() => of([]))
    );
  }

  thread(classId: string, studentUid: string): Observable<FamilyThread | null> {
    return (docData(doc(this.fs, `classes/${classId}/families/${studentUid}`)) as Observable<FamilyThread | undefined>).pipe(
      map((t) => t ?? null),
      catchError(() => of(null))
    );
  }

  messages(classId: string, studentUid: string): Observable<FamilyMessage[]> {
    return (
      collectionData(
        query(collection(this.fs, `classes/${classId}/families/${studentUid}/messages`), orderBy('createdAt', 'asc'), limit(200)),
        { idField: 'id' }
      ) as Observable<FamilyMessage[]>
    ).pipe(catchError(() => of([])));
  }

  async send(classId: string, student: { uid: string; name: string }, sender: AppUser, from: 'teacher' | 'parent', text: string, prev: FamilyThread | null) {
    const clean = text.trim().slice(0, FAMILY_MESSAGE_MAX);
    if (!clean) return;
    const now = Date.now();
    const batch = writeBatch(this.fs);
    const msg: Omit<FamilyMessage, 'id'> = {
      from,
      senderUid: sender.uid,
      senderName: (sender.displayName || (from === 'teacher' ? 'Öğretmen' : 'Veli')).slice(0, 80),
      text: clean,
      createdAt: now,
    };
    batch.set(doc(collection(this.fs, `classes/${classId}/families/${student.uid}/messages`)), msg);
    const t: FamilyThread = {
      studentUid: student.uid,
      studentName: (prev?.studentName || student.name || 'Öğrenci').slice(0, 80),
      lastAt: now,
      lastText: clean.slice(0, 120),
      lastFrom: from,
      teacherSeenAt: from === 'teacher' ? now : prev?.teacherSeenAt ?? 0,
      parentSeenAt: from === 'parent' ? now : prev?.parentSeenAt ?? 0,
    };
    batch.set(doc(this.fs, `classes/${classId}/families/${student.uid}`), t);
    await batch.commit();
  }

  async markSeen(classId: string, t: FamilyThread, me: 'teacher' | 'parent') {
    const field = me === 'teacher' ? 'teacherSeenAt' : 'parentSeenAt';
    if (t[field] >= t.lastAt) return;
    try {
      await setDoc(doc(this.fs, `classes/${classId}/families/${t.studentUid}`), { ...t, [field]: Date.now() });
    } catch {}
  }

  deleteMessage(classId: string, studentUid: string, id: string) {
    return deleteDoc(doc(this.fs, `classes/${classId}/families/${studentUid}/messages/${id}`));
  }
}

import type { MinikProgress } from '../minik';
import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  collection,
  collectionData,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  where,
  writeBatch,
} from '@angular/fire/firestore';
import { Observable, catchError, of } from 'rxjs';
import { AppUser } from '../../models/user';
import { ChildLink, ParentInvite, ParentLink } from '../../models/parent';
import { TestAttempt } from '../../models/test-attempt';
import { OutcomeStatsDoc, ReviewCard } from '../../models/learning';
import type { DenemeDoc } from '../deneme';
import type { MockResult } from '../mock-exam';
import { GameLite, PARENT_INVITE_TTL_MS, makeParentCode, normalizeParentCode } from '../parent-summary';

const DAY = 24 * 60 * 60 * 1000;

export interface ChildData {
  user: AppUser | null;
  attempts: TestAttempt[];
  games: GameLite[];
  outcomes: OutcomeStatsDoc | null;
  cards: ReviewCard[];
  /** Kişisel denemeler (Deneme Merkezi), newest first. */
  denemeler: (DenemeDoc & { id: string })[];
  /** Haftalık ortak deneme sonuçları. */
  weekly: MockResult[];
}

/** Veli hesabı: linking codes (student side) and read-only child data (parent side). */
@Injectable({ providedIn: 'root' })
export class ParentService {
  private firestore = inject(Firestore);

  // ---- Student side ----
  async createInvite(student: AppUser): Promise<ParentInvite & { code: string }> {
    const now = Date.now();
    const invite: ParentInvite = {
      studentUid: student.uid,
      studentName: (student.displayName || 'Öğrenci').slice(0, 80),
      grade: student.grade ?? null,
      createdAt: now,
      expiresAt: now + PARENT_INVITE_TTL_MS,
    };
    // A clash with someone else's code fails the rule check: try another.
    for (let i = 0; i < 4; i++) {
      const code = makeParentCode();
      try {
        await setDoc(doc(this.firestore, `parentInvites/${code}`), invite);
        return { ...invite, code };
      } catch (err) {
        if (i === 3) throw err;
      }
    }
    throw new Error('unreachable');
  }

  parentsOf(studentUid: string): Observable<ParentLink[]> {
    return (collectionData(collection(this.firestore, `users/${studentUid}/parents`)) as Observable<ParentLink[]>).pipe(
      catchError(() => of([]))
    );
  }

  removeParent(studentUid: string, parentUid: string) {
    return deleteDoc(doc(this.firestore, `users/${studentUid}/parents/${parentUid}`));
  }

  // ---- Parent side ----
  children(parentUid: string): Observable<ChildLink[]> {
    return (collectionData(collection(this.firestore, `users/${parentUid}/children`)) as Observable<ChildLink[]>).pipe(
      catchError(() => of([]))
    );
  }

  /** Redeem a student's code. Returns the child's name. */
  async redeem(parent: AppUser, rawCode: string): Promise<string> {
    const code = normalizeParentCode(rawCode);
    if (code.length !== 6) throw new Error('Kod 6 karakter olmalı.');
    const snap = await getDoc(doc(this.firestore, `parentInvites/${code}`));
    if (!snap.exists()) throw new Error('Bu kod bulunamadı. Çocuğunuzun ekranındaki kodu kontrol edin.');
    const invite = snap.data() as ParentInvite;
    if (invite.expiresAt < Date.now()) throw new Error('Bu kodun süresi dolmuş. Çocuğunuz yeni bir kod oluşturabilir.');
    if (invite.studentUid === parent.uid) throw new Error('Kendi hesabınızı bağlayamazsınız.');

    const batch = writeBatch(this.firestore);
    const now = Date.now();
    batch.set(doc(this.firestore, `users/${invite.studentUid}/parents/${parent.uid}`), {
      parentUid: parent.uid,
      parentName: (parent.displayName || 'Veli').slice(0, 80),
      code,
      createdAt: now,
    } satisfies ParentLink);
    batch.set(doc(this.firestore, `users/${parent.uid}/children/${invite.studentUid}`), {
      childUid: invite.studentUid,
      name: invite.studentName,
      grade: invite.grade ?? null,
      linkedAt: now,
    } satisfies ChildLink);
    await batch.commit();
    return invite.studentName;
  }

  async unlinkChild(parentUid: string, childUid: string) {
    await deleteDoc(doc(this.firestore, `users/${childUid}/parents/${parentUid}`)).catch(() => {});
    await deleteDoc(doc(this.firestore, `users/${parentUid}/children/${childUid}`));
  }

  /** Minik (okul öncesi) progress of a linked child, or null. */
  async childMinik(childUid: string): Promise<MinikProgress | null> {
    try {
      const s = await getDoc(doc(this.firestore, `users/${childUid}/minik/progress`));
      return s.exists() ? (s.data() as MinikProgress) : null;
    } catch {
      return null;
    }
  }

  /** Everything the veli paneli shows for one child (last 14 days of activity). */
  async childData(childUid: string): Promise<ChildData> {
    const since = Date.now() - 14 * DAY;
    const safe = async <T>(p: Promise<T>, fallback: T): Promise<T> => {
      try {
        return await p;
      } catch (err) {
        console.warn('[Parent] read failed:', err);
        return fallback;
      }
    };
    const [userDoc, attempts, games, outcomes, cards, seat, denemeler, weekly] = await Promise.all([
      safe(
        getDoc(doc(this.firestore, `users/${childUid}`)).then((s) =>
          s.exists() ? ({ ...(s.data() as AppUser), uid: childUid }) : null
        ),
        null
      ),
      safe(
        getDocs(
          query(
            collection(this.firestore, 'testAttempts'),
            where('userId', '==', childUid),
            where('startedAt', '>=', since),
            orderBy('startedAt', 'desc'),
            limit(200)
          )
        ).then((s) => s.docs.map((d) => ({ ...(d.data() as TestAttempt), id: d.id }))),
        [] as TestAttempt[]
      ),
      safe(
        getDocs(
          query(
            collection(this.firestore, 'gameResults'),
            where('userId', '==', childUid),
            where('createdAt', '>=', since),
            orderBy('createdAt', 'desc'),
            limit(200)
          )
        ).then((s) => s.docs.map((d) => d.data() as GameLite)),
        [] as GameLite[]
      ),
      safe(
        getDoc(doc(this.firestore, `users/${childUid}/learning/outcomes`)).then((s) =>
          s.exists() ? (s.data() as OutcomeStatsDoc) : null
        ),
        null
      ),
      safe(
        getDocs(collection(this.firestore, `users/${childUid}/reviewCards`)).then((s) =>
          s.docs.map((d) => d.data() as ReviewCard)
        ),
        [] as ReviewCard[]
      ),
      safe(
        getDoc(doc(this.firestore, `schoolSeats/${childUid}`)).then((s) =>
          s.exists() ? (s.data() as { schoolId: string; schoolName: string; expiresAt: number }) : null
        ),
        null
      ),
      safe(
        getDocs(query(collection(this.firestore, `users/${childUid}/denemeler`), orderBy('createdAt', 'desc'), limit(20))).then((s) =>
          s.docs.map((d) => ({ ...(d.data() as DenemeDoc), id: d.id }))
        ),
        [] as (DenemeDoc & { id: string })[]
      ),
      safe(
        getDocs(query(collection(this.firestore, 'mockResults'), where('uid', '==', childUid), orderBy('createdAt', 'desc'), limit(5))).then((s) =>
          s.docs.map((d) => d.data() as MockResult)
        ),
        [] as MockResult[]
      ),
    ]);
    const user = userDoc && seat ? { ...userDoc, schoolLicense: { schoolId: seat.schoolId, schoolName: seat.schoolName, expiresAt: seat.expiresAt } } : userDoc;
    return { user, attempts, games, outcomes, cards, denemeler, weekly };
  }
}

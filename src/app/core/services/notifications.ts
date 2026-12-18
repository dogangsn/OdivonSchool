import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  Firestore,
  collection,
  collectionData,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
  where,
  writeBatch,
} from '@angular/fire/firestore';
import { Observable, catchError, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { AuthService } from './auth';
import { AppUser, isStudent } from '../../models/user';
import { PoolUpdate } from '../../models/pool-update';
import { Question } from '../../models/question';
import { TestCategory } from '../../models/test-category';
import { ClassMessage } from '../../models/duel';
import { ClassroomService } from './classroom';
import { ClassMessageService } from './class-messages';
import { Announcement, announcementForUser } from '../../models/announcement';

const ANNOUNCEMENT_LIMIT = 10;

const FEED_LIMIT = 30;
/** Firestore `in` queries accept at most 30 values. */
const IN_CHUNK = 30;

/** Pool updates that concern this student's sınıf. */
export function updatesForUser(updates: PoolUpdate[], user: Pick<AppUser, 'grade'>): PoolUpdate[] {
  const grade = user.grade;
  return updates.filter((u) => !grade || !u.grades?.length || u.grades.includes(grade));
}

/**
 * In-app notifications ("Havuza yeni soru geldi"). Admin approvals write one
 * `poolUpdates` document per category; each student's bell shows the ones for
 * their level + sınıf that are newer than `lastNotifSeenAt`.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private firestore = inject(Firestore);
  private auth = inject(AuthService);
  private classroom = inject(ClassroomService);
  private classMessages = inject(ClassMessageService);

  private readonly feed$: Observable<PoolUpdate[]> = this.auth.appUser$.pipe(
    switchMap((user) => {
      if (!user || !isStudent(user) || !user.gradeLevel) return of([]);
      const q = query(
        collection(this.firestore, 'poolUpdates'),
        where('level', '==', user.gradeLevel),
        orderBy('createdAt', 'desc'),
        limit(FEED_LIMIT)
      );
      return (collectionData(q, { idField: 'id' }) as Observable<PoolUpdate[]>).pipe(
        map((list) => updatesForUser(list, user))
      );
    })
  );

  /** Notes from the student's teachers, newest first. */
  private readonly messages$: Observable<ClassMessage[]> = this.auth.appUser$.pipe(
    switchMap((user) => {
      if (!user || !isStudent(user) || !user.classIds?.length) return of([]);
      return this.classroom
        .studentClasses(user)
        .pipe(switchMap((classes) => this.classMessages.forStudentClasses(classes, user.uid)));
    }),
    map((list) => list.slice(0, FEED_LIMIT))
  );

  /** Yönetici duyuruları: her rol görür, hedefe göre süzülür. */
  private readonly announcements$: Observable<Announcement[]> = this.auth.appUser$.pipe(
    // Kullanıcı belgesi her XP değişiminde yayar; yalnız hedeflemeyi etkileyen alanlar değişince yeniden dinle.
    distinctUntilChanged(
      (a, b) => a?.uid === b?.uid && a?.role === b?.role && a?.gradeLevel === b?.gradeLevel && a?.grade === b?.grade
    ),
    switchMap((user) => {
      if (!user) return of([]);
      const q = query(collection(this.firestore, 'announcements'), orderBy('createdAt', 'desc'), limit(ANNOUNCEMENT_LIMIT));
      return (collectionData(q, { idField: 'id' }) as Observable<Announcement[]>).pipe(
        map((list) => list.filter((a) => announcementForUser(a, user))),
        catchError(() => of([] as Announcement[]))
      );
    })
  );

  private readonly user = toSignal(this.auth.appUser$, { initialValue: null });
  readonly items = toSignal(this.feed$, { initialValue: [] as PoolUpdate[] });
  readonly announcements = toSignal(this.announcements$, { initialValue: [] as Announcement[] });
  readonly messages = toSignal(this.messages$, { initialValue: [] as ClassMessage[] });
  readonly unreadCount = computed(() => {
    const seen = this.user()?.lastNotifSeenAt ?? 0;
    return (
      this.announcements().filter((a) => a.createdAt > seen).length +
      this.items().filter((u) => u.createdAt > seen).length +
      this.messages().filter((m) => m.createdAt > seen).length
    );
  });

  isUnread(item: { createdAt: number }): boolean {
    return item.createdAt > (this.user()?.lastNotifSeenAt ?? 0);
  }

  async markAllSeen(): Promise<void> {
    const user = this.user();
    if (!user || this.unreadCount() === 0) return;
    await updateDoc(doc(this.firestore, `users/${user.uid}`), { lastNotifSeenAt: Date.now() });
  }

  /**
   * Called by the admin screen after questions are approved: groups them by
   * category and writes one notice per category (so a bulk approval of 50
   * questions doesn't produce 50 notifications).
   */
  async recordApprovals(questionIds: string[]): Promise<void> {
    if (questionIds.length === 0) return;
    const counts = new Map<string, number>();
    for (let i = 0; i < questionIds.length; i += IN_CHUNK) {
      const chunk = questionIds.slice(i, i + IN_CHUNK);
      const snap = await getDocs(
        query(collection(this.firestore, 'questions'), where(documentId(), 'in', chunk))
      );
      for (const d of snap.docs) {
        const categoryId = (d.data() as Question).categoryId;
        if (categoryId) counts.set(categoryId, (counts.get(categoryId) ?? 0) + 1);
      }
    }

    const batch = writeBatch(this.firestore);
    const now = Date.now();
    for (const [categoryId, count] of counts) {
      const catSnap = await getDoc(doc(this.firestore, `categories/${categoryId}`));
      if (!catSnap.exists()) continue;
      const cat = catSnap.data() as TestCategory;
      const update: Omit<PoolUpdate, 'id'> = {
        level: cat.level,
        grades: cat.grades ?? [],
        categoryId,
        subject: cat.subject,
        topic: cat.topic,
        count,
        createdAt: now,
        // Worker (cloudflare/src/push.ts) tarayıcı bildirimi gönderir.
        pushStatus: 'pending',
      };
      batch.set(doc(collection(this.firestore, 'poolUpdates')), update);
    }
    await batch.commit();
    kickPush();
  }
}

/** Bekleyen bildirimleri hemen göndert (yoksa Worker cron'u 15 dk içinde alır). */
export function kickPush(base = ''): void {
  fetch(`${base}/api/bildirimTetikle`, { method: 'POST' }).catch(() => undefined);
}

import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  collection,
  collectionData,
  doc,
  getDoc,
  limit,
  orderBy,
  query,
  setDoc,
  where,
} from '@angular/fire/firestore';
import { Observable, map } from 'rxjs';
import type { AppUser } from '../../models/user';
import {
  LeagueTier,
  WeeklyLeagueEntry,
  isoWeekId,
  rankLeagueEntries,
  tierForTotalXp,
} from '../weekly-league';

@Injectable({ providedIn: 'root' })
export class WeeklyLeagueService {
  private firestore = inject(Firestore);

  /** Belirli bir haftadaki belirli bir ligin ilk 30 öğrencisini getirir. */
  leaderboard$(tier: LeagueTier, weekId = isoWeekId()): Observable<WeeklyLeagueEntry[]> {
    const q = query(
      collection(this.firestore, `weeklyLeagues/${weekId}/entries`),
      where('tier', '==', tier),
      orderBy('weeklyXp', 'desc'),
      limit(30)
    );
    return (collectionData(q) as Observable<WeeklyLeagueEntry[]>).pipe(
      map((list) => rankLeagueEntries(list))
    );
  }

  /** Öğrenci XP kazandığında haftalık lig kaydını günceller. */
  async recordXp(user: AppUser, deltaXp: number, newTotalXp: number): Promise<void> {
    if (!user?.uid || deltaXp <= 0) return;
    const weekId = isoWeekId();
    const ref = doc(this.firestore, `weeklyLeagues/${weekId}/entries/${user.uid}`);
    const snap = await getDoc(ref);
    const prev = snap.exists() ? (snap.data() as Partial<WeeklyLeagueEntry>) : null;
    const weeklyXp = Math.min(50_000, (prev?.weeklyXp ?? 0) + Math.min(600, Math.round(deltaXp)));
    const entry: WeeklyLeagueEntry = {
      uid: user.uid,
      name: (user.displayName || 'Öğrenci').slice(0, 40),
      grade: user.grade ?? null,
      tier: tierForTotalXp(newTotalXp),
      weeklyXp,
      totalXp: Math.max(0, Math.round(newTotalXp)),
      updatedAt: Date.now(),
    };
    await setDoc(ref, entry);
  }
}

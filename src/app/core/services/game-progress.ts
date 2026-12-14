import { Injectable, inject } from '@angular/core';
import { Firestore, addDoc, collection, doc, updateDoc } from '@angular/fire/firestore';
import { firstValueFrom, take } from 'rxjs';
import { AuthService } from './auth';
import { ClassroomService } from './classroom';
import { WeeklyLeagueService } from './weekly-league';
import { AssignmentRef } from '../../models/classroom';
import { GameOutcome, GameResultDoc, GameReward } from '../../games/game-models';
import { entryFromOutcome } from '../tracking';
import {
  levelForXp,
  levelProgress,
  newBadges,
  xpForOutcome,
} from '../../games/scoring';
import { AppUser } from '../../models/user';
import { DailyResult, FREE_MAX_FREEZES, PREMIUM_MAX_FREEZES, applyStudy } from '../daily-goal';
import { isUnlimited } from '../entitlements';

/** Freeze cap for this user's plan. */
export function maxFreezesFor(user: AppUser | null | undefined): number {
  return isUnlimited(user) ? PREMIUM_MAX_FREEZES : FREE_MAX_FREEZES;
}

/** XP for a finished konu testi: 3 per correct answer (bounded by the rules' per-write cap). */
export function xpForTest(correct: number): number {
  return Math.max(2, Math.min(150, correct * 3));
}

const MAX_SAVED_MISTAKES = 20;

/**
 * Applies a finished game: stores the result, then adds XP, updates the daily
 * streak and awards badges on the user document. Guests get the same reward
 * preview without anything being saved.
 */
@Injectable({ providedIn: 'root' })
export class GameProgressService {
  private firestore = inject(Firestore);
  private auth = inject(AuthService);
  private classroom = inject(ClassroomService);
  private weeklyLeague = inject(WeeklyLeagueService);

  /** `assignment` is set when the game was played as a teacher's ödev. */
  async complete(
    outcome: GameOutcome,
    assignment?: AssignmentRef | null,
    preview = false
  ): Promise<GameReward> {
    const user = await firstValueFrom(this.auth.appUser$.pipe(take(1)));
    const xpGained = xpForOutcome(outcome);
    const now = new Date();

    const prevXp = user?.xp ?? 0;
    const xpTotal = prevXp + xpGained;
    const daily = applyStudy(user ?? {}, outcome.total, now, maxFreezesFor(user));
    const streakDays = daily.update.streakDays;
    const owned = user?.badges ?? [];
    const earned = newBadges({ outcome, xpTotal, streakDays }, owned);

    const reward: GameReward = {
      xpGained,
      xpTotal,
      level: levelForXp(xpTotal),
      levelProgress: levelProgress(xpTotal),
      streakDays,
      newBadges: earned,
      saved: false,
      daily,
    };
    if (preview) return { ...reward, preview: true };
    if (!user) return reward;

    const { meta, ...rest } = outcome;
    const result: GameResultDoc = {
      ...rest,
      mistakes: outcome.mistakes.slice(0, MAX_SAVED_MISTAKES),
      userId: user.uid,
      createdAt: now.getTime(),
    };
    if (result.categoryId === undefined) delete result.categoryId;
    if (assignment) {
      result.classId = assignment.classId;
      result.assignmentId = assignment.assignmentId;
    }

    try {
      await addDoc(collection(this.firestore, 'gameResults'), result);
      await updateDoc(doc(this.firestore, `users/${user.uid}`), {
        xp: xpTotal,
        ...daily.update,
        badges: [...owned, ...earned.map((b) => b.id)],
      });
      reward.saved = true;
    } catch (err) {
      console.error('[GameProgress] saving result failed:', err);
    }
    await Promise.all([
      this.classroom.recordProgress(user, entryFromOutcome(outcome), streakDays),
      reward.saved ? this.classroom.recordLeague(user, xpGained) : Promise.resolve(),
      reward.saved ? this.weeklyLeague.recordXp(user, xpGained, xpTotal).catch(() => undefined) : Promise.resolve(),
    ]);
    if (assignment) {
      try {
        await this.classroom.submit(assignment, outcome);
        reward.submitted = true;
      } catch (err) {
        console.error('[GameProgress] saving assignment submission failed:', err);
        reward.submitted = false;
      }
    }
    return reward;
  }

  /**
   * A finished konu testi (not a game): XP, streak and the daily goal on the
   * user document. Returns null for guests or when saving fails.
   */
  async recordStudy(user: AppUser, answered: number, correct: number): Promise<{ daily: DailyResult; xpGained: number } | null> {
    const daily = applyStudy(user, answered, new Date(), maxFreezesFor(user));
    const xpGained = xpForTest(correct);
    try {
      const nextXp = (user.xp ?? 0) + xpGained;
      await updateDoc(doc(this.firestore, `users/${user.uid}`), { xp: nextXp, ...daily.update });
      void this.classroom.recordLeague(user, xpGained).catch(() => undefined);
      void this.weeklyLeague.recordXp(user, xpGained, nextXp).catch(() => undefined);
      return { daily, xpGained };
    } catch (err) {
      console.error('[GameProgress] saving study failed:', err);
      return null;
    }
  }
}

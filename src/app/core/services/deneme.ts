import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getCountFromServer,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  QueryConstraint,
} from '@angular/fire/firestore';
import { firstValueFrom } from 'rxjs';
import { FirestoreService } from './firestore';
import { SeenQuestionsService } from './seen-questions';
import { LearningService } from './learning';
import { Question } from '../../models/question';
import { TestCategory } from '../../models/test-category';
import { categoriesForGrade } from '../question-criteria';
import { AppUser } from '../../models/user';
import { StudyPlanService } from './study-plan';
import { localDay } from '../../games/scoring';
import {
  Assembled,
  DenemeDoc,
  DenemeTemplate,
  PoolCategory,
  SessionSpec,
  DenemeScore,
  RankPlace,
  RankRow,
  addTasksToPlan,
  assemble,
  denemePlanTasks,
  matchesSubjects,
  newDenemeDoc,
  rankScopes,
} from '../deneme';

/** Categories a deneme for this grade draws from (lise: 9. sınıftan bu sınıfa kadar, TYT gibi). */
export function denemeCategories(all: TestCategory[], grade: number): TestCategory[] {
  if (grade === 0) return all.filter((c) => c.level === 'kpss');
  if (grade >= 9) return all.filter((c) => c.level === 'lise' && (!c.grades?.length || c.grades.some((g) => g <= grade)));
  return categoriesForGrade(all, grade);
}

/** Kişisel deneme sınavları: havuzdan kurma, kaydetme, geçmiş. */
/** En az bu kadar soru okunur; rotasyon görülmemiş soruyu bu pencereden seçer. */
const SAMPLE_MIN = 6;

/**
 * How many questions each konu may have to supply: its share of every part it belongs to,
 * times 3 so the rotation can still prefer unseen questions and shortages can be borrowed.
 */
export function sampleDemand(sessions: SessionSpec[], cats: { id: string; subject: string }[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of sessions)
    for (const x of s.sections)
      for (const p of x.parts) {
        const inPart = cats.filter((c) => (p.categoryIds ? p.categoryIds.includes(c.id) : matchesSubjects(c.subject, p.subjects)));
        if (!inPart.length) continue;
        const share = Math.ceil(p.count / inPart.length);
        for (const c of inPart) out.set(c.id, (out.get(c.id) ?? 0) + share);
      }
  for (const [id, n] of out) out.set(id, Math.max(SAMPLE_MIN, n * 3));
  return out;
}

@Injectable({ providedIn: 'root' })
export class DenemeService {
  private firestore = inject(Firestore);
  private firestoreSvc = inject(FirestoreService);
  private seenSvc = inject(SeenQuestionsService);
  private learning = inject(LearningService);
  private plans = inject(StudyPlanService);

  /** Loads the konular a template needs with their approved questions (and the student's seen map). */
  async pool(sessions: SessionSpec[], grade: number, uid: string | null): Promise<{ pool: PoolCategory[]; questions: Map<string, Question> }> {
    const all = await firstValueFrom(this.firestoreSvc.allCategories());
    const subjects = sessions.flatMap((s) => s.sections.flatMap((x) => x.parts.flatMap((p) => p.subjects)));
    const ids = new Set(sessions.flatMap((s) => s.sections.flatMap((x) => x.parts.flatMap((p) => p.categoryIds ?? []))));
    const cats = denemeCategories(all, grade).filter((c) => ids.has(c.id) || matchesSubjects(c.subject, subjects));
    const questions = new Map<string, Question>();
    const demand = sampleDemand(sessions, cats);
    const pool = await Promise.all(
      cats.map(async (c): Promise<PoolCategory> => {
        const [qs, seen] = await Promise.all([
          // Konu başına gerekenin birkaç katı okunur (tam havuz değil): TYT denemesi ~115 konu.
          this.firestoreSvc.sampleQuestions(c.id, demand.get(c.id) ?? SAMPLE_MIN).catch(() => [] as Question[]),
          uid ? this.seenSvc.load(uid, c.id) : Promise.resolve({}),
        ]);
        for (const q of qs) questions.set(q.id, q);
        return { id: c.id, subject: c.subject, topic: c.topic, order: c.order ?? 0, questions: qs.map((q) => ({ id: q.id })), seen };
      })
    );
    return { pool: pool.filter((c) => c.questions.length > 0), questions };
  }

  /** Builds a deneme from the pool without saving it. */
  async build(t: DenemeTemplate, uid: string): Promise<Assembled> {
    const { pool } = await this.pool(t.sessions, t.grade, uid);
    return assemble(t.sessions, pool);
  }

  async create(uid: string, t: DenemeTemplate, a: Assembled): Promise<string> {
    const ref = await addDoc(collection(this.firestore, `users/${uid}/denemeler`), newDenemeDoc(t, a, Date.now()));
    return ref.id;
  }

  async get(uid: string, id: string): Promise<DenemeDoc | null> {
    const snap = await getDoc(doc(this.firestore, `users/${uid}/denemeler/${id}`));
    return snap.exists() ? (snap.data() as DenemeDoc) : null;
  }

  async update(uid: string, id: string, patch: Partial<DenemeDoc>): Promise<void> {
    await updateDoc(doc(this.firestore, `users/${uid}/denemeler/${id}`), patch as Record<string, unknown>);
  }

  async remove(uid: string, id: string): Promise<void> {
    await deleteDoc(doc(this.firestore, `users/${uid}/denemeler/${id}`));
  }

  async history(uid: string, n = 30): Promise<(DenemeDoc & { id: string })[]> {
    const q = query(collection(this.firestore, `users/${uid}/denemeler`), orderBy('createdAt', 'desc'), limit(n));
    return (await getDocs(q)).docs.map((d) => ({ ...(d.data() as DenemeDoc), id: d.id }));
  }

  questions(ids: string[]): Promise<Question[]> {
    return this.learning.questions(ids);
  }

  /** Zayıf konuların konu testlerini çalışma programına ekler. Returns how many were added. */
  async addToPlan(user: AppUser, denemeId: string, d: DenemeDoc): Promise<number> {
    if (!d.result) return 0;
    const plan = await this.plans.current(user);
    if (!plan) return 0;
    const added = addTasksToPlan(plan.days, denemePlanTasks(denemeId, d, d.result), localDay(new Date()));
    if (added) await this.plans.save(user.uid, plan);
    return added;
  }

  /** Writes the student's latest result for this deneme türü (tam denemeler) for the rankings. */
  async publishScore(score: DenemeScore): Promise<void> {
    await setDoc(doc(this.firestore, `denemeScores/${score.templateId}_${score.uid}`), score);
  }

  /** Rank among the latest results of the same deneme türü, per scope. */
  async ranks(templateId: string, net: number, place: RankPlace): Promise<RankRow[]> {
    return rankCounts(this.firestore, 'denemeScores', 'templateId', templateId, net, place);
  }
}

/** Shared by Deneme Merkezi (denemeScores) and Haftalık Deneme (mockResults). */
export async function rankCounts(
  firestore: Firestore,
  path: string,
  keyField: string,
  key: string,
  net: number,
  place: RankPlace
): Promise<RankRow[]> {
  const col = collection(firestore, path);
  const rows = await Promise.all(
    rankScopes(place).map(async (scope) => {
      const base: QueryConstraint[] = [where(keyField, '==', key)];
      if (scope.field && scope.value) base.push(where(scope.field, '==', scope.value));
      try {
        const [above, all] = await Promise.all([
          getCountFromServer(query(col, ...base, where('net', '>', net))),
          getCountFromServer(query(col, ...base)),
        ]);
        return { scope, rank: above.data().count + 1, of: Math.max(1, all.data().count) } as RankRow;
      } catch (err) {
        console.warn('[Rank] count failed:', scope.id, err);
        return null;
      }
    })
  );
  return rows.filter((r): r is RankRow => !!r);
}

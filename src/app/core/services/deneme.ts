import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
} from '@angular/fire/firestore';
import { firstValueFrom } from 'rxjs';
import { FirestoreService } from './firestore';
import { SeenQuestionsService } from './seen-questions';
import { LearningService } from './learning';
import { Question } from '../../models/question';
import { TestCategory } from '../../models/test-category';
import { categoriesForGrade } from '../question-criteria';
import {
  Assembled,
  DenemeDoc,
  DenemeTemplate,
  PoolCategory,
  SessionSpec,
  assemble,
  matchesSubjects,
  newDenemeDoc,
} from '../deneme';

/** Categories a deneme for this grade draws from (lise: 9. sınıftan bu sınıfa kadar, TYT gibi). */
export function denemeCategories(all: TestCategory[], grade: number): TestCategory[] {
  if (grade === 0) return all.filter((c) => c.level === 'kpss');
  if (grade >= 9) return all.filter((c) => c.level === 'lise' && (!c.grades?.length || c.grades.some((g) => g <= grade)));
  return categoriesForGrade(all, grade);
}

/** Kişisel deneme sınavları: havuzdan kurma, kaydetme, geçmiş. */
@Injectable({ providedIn: 'root' })
export class DenemeService {
  private firestore = inject(Firestore);
  private firestoreSvc = inject(FirestoreService);
  private seenSvc = inject(SeenQuestionsService);
  private learning = inject(LearningService);

  /** Loads the konular a template needs with their approved questions (and the student's seen map). */
  async pool(sessions: SessionSpec[], grade: number, uid: string | null): Promise<{ pool: PoolCategory[]; questions: Map<string, Question> }> {
    const all = await firstValueFrom(this.firestoreSvc.allCategories());
    const subjects = sessions.flatMap((s) => s.sections.flatMap((x) => x.parts.flatMap((p) => p.subjects)));
    const cats = denemeCategories(all, grade).filter((c) => matchesSubjects(c.subject, subjects));
    const questions = new Map<string, Question>();
    const pool = await Promise.all(
      cats.map(async (c): Promise<PoolCategory> => {
        const [qs, seen] = await Promise.all([
          firstValueFrom(this.firestoreSvc.questionsForCategory(c.id, Number.MAX_SAFE_INTEGER)).catch(() => [] as Question[]),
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
}

import { Injectable, inject } from '@angular/core';
import { Firestore, collection, doc, getDoc, getDocs, limit, orderBy, query, setDoc, updateDoc, where } from '@angular/fire/firestore';
import { firstValueFrom } from 'rxjs';
import { FirestoreService } from './firestore';
import { NotebookService } from './notebook';
import { AppUser } from '../../models/user';
import { OutcomeStatsDoc, ReviewCard } from '../../models/learning';
import { TestAttempt } from '../../models/test-attempt';
import { categoriesForGrade } from '../question-criteria';
import { dueCards } from '../learning';
import { StudyPlan, buildStudyPlan } from '../study-plan';
import { weekOf } from '../mock-exam';
import { localDay } from '../../games/scoring';

export interface SavedPlan extends StudyPlan {
  done: string[];
}

/** Kişisel çalışma programı: users/{uid}/plan/current */
@Injectable({ providedIn: 'root' })
export class StudyPlanService {
  private firestore = inject(Firestore);
  private firestoreSvc = inject(FirestoreService);
  private notebook = inject(NotebookService);

  private ref(uid: string) {
    return doc(this.firestore, `users/${uid}/plan/current`);
  }

  async load(uid: string): Promise<SavedPlan | null> {
    const snap = await getDoc(this.ref(uid));
    return snap.exists() ? (snap.data() as SavedPlan) : null;
  }

  /** Current plan, or a fresh one when there is none or the last one ran out. */
  async current(user: AppUser): Promise<SavedPlan | null> {
    const existing = await this.load(user.uid).catch(() => null);
    const today = localDay(new Date());
    if (existing && existing.days.some((d) => d.date >= today)) return existing;
    return this.generate(user);
  }

  async generate(user: AppUser): Promise<SavedPlan | null> {
    const grade = user.grade ?? 0;
    if (!grade) return null;
    const [all, outcomes, cards, attempts, index] = await Promise.all([
      firstValueFrom(this.firestoreSvc.allCategories()),
      getDoc(doc(this.firestore, `users/${user.uid}/learning/outcomes`)).then((s) => (s.data() as OutcomeStatsDoc | undefined) ?? null).catch(() => null),
      getDocs(collection(this.firestore, `users/${user.uid}/reviewCards`)).then((s) => s.docs.map((d) => d.data() as ReviewCard)).catch(() => []),
      getDocs(query(collection(this.firestore, 'testAttempts'), where('userId', '==', user.uid), orderBy('startedAt', 'desc'), limit(300)))
        .then((s) => s.docs.map((d) => d.data() as TestAttempt))
        .catch(() => [] as TestAttempt[]),
      this.notebook.index().catch(() => []),
    ]);
    const categories = categoriesForGrade(all, grade).filter((c) => c.level !== 'kpss');
    const norm = (s: string) => s.toLocaleLowerCase('tr').trim();
    const noteSlugs = new Map<string, string>();
    for (const c of categories) {
      const n = index.find((x) => x.grade === grade && norm(x.subject) === norm(c.subject) && norm(x.title) === norm(c.topic));
      if (n) noteSlugs.set(c.id, n.slug);
    }
    const plan = buildStudyPlan(
      {
        grade,
        categories,
        stats: Object.values(outcomes?.outcomes ?? {}),
        dueReview: dueCards(cards, Date.now(), 999).length,
        attempted: new Set(attempts.map((a) => a.categoryId)),
        noteSlugs,
        start: new Date(),
      },
      weekOf()
    );
    const saved: SavedPlan = { ...plan, done: [] };
    await setDoc(this.ref(user.uid), saved);
    return saved;
  }

  async save(uid: string, plan: SavedPlan) {
    await setDoc(this.ref(uid), plan);
  }

  async setDone(uid: string, done: string[]) {
    await updateDoc(this.ref(uid), { done: done.slice(-200) });
  }

  /** Categories with a finished test on each day since `since` (auto-ticks test tasks). */
  async testedByDay(uid: string, since: number): Promise<Map<string, Set<string>>> {
    const snap = await getDocs(
      query(collection(this.firestore, 'testAttempts'), where('userId', '==', uid), where('startedAt', '>=', since), orderBy('startedAt', 'desc'), limit(200))
    );
    const out = new Map<string, Set<string>>();
    for (const d of snap.docs) {
      const a = d.data() as TestAttempt;
      const day = localDay(new Date(a.startedAt));
      out.set(day, (out.get(day) ?? new Set()).add(a.categoryId));
    }
    return out;
  }
}

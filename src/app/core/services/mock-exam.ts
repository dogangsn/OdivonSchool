import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  where,
} from '@angular/fire/firestore';
import { firstValueFrom } from 'rxjs';
import { FirestoreService } from './firestore';
import { LearningService } from './learning';
import { AppUser } from '../../models/user';
import { Question } from '../../models/question';
import { RankPlace, RankRow } from '../deneme';
import { rankCounts } from './deneme';
import { categoriesForGrade, subjectsOf } from '../question-criteria';
import {
  MockExam,
  MockResult,
  durationFor,
  examIdFor,
  pickSection,
  planFor,
  seededShuffle,
  weekOf,
} from '../mock-exam';

const CATS_PER_SECTION = 6;

/** Haftalık deneme: the shared exam doc, results and the leaderboard. */
@Injectable({ providedIn: 'root' })
export class MockExamService {
  private firestore = inject(Firestore);
  private firestoreSvc = inject(FirestoreService);
  private learning = inject(LearningService);

  /** This week's exam for the grade; the first student of the week builds it. */
  async thisWeek(user: AppUser, grade: number): Promise<{ id: string; exam: MockExam } | null> {
    const week = weekOf();
    const id = examIdFor(grade, week);
    const ref = doc(this.firestore, `mockExams/${id}`);
    const snap = await getDoc(ref);
    if (snap.exists()) return { id, exam: snap.data() as MockExam };

    const exam = await this.build(user, grade, week);
    if (!exam) return null;
    // Two students starting at the same moment: the first write wins.
    const saved = await runTransaction(this.firestore, async (tx) => {
      const again = await tx.get(ref);
      if (again.exists()) return again.data() as MockExam;
      tx.set(ref, exam);
      return exam;
    });
    return { id, exam: saved };
  }

  private async build(user: AppUser, grade: number, week: string): Promise<MockExam | null> {
    const all = await firstValueFrom(this.firestoreSvc.allCategories());
    const cats = categoriesForGrade(all, grade);
    const subjects = subjectsOf(cats);
    const plan = planFor(grade, subjects);
    const sections = [];
    for (const p of plan) {
      const seed = `${grade}:${week}:${p.subject}`;
      const chosen = seededShuffle(
        cats.filter((c) => c.subject === p.subject).map((c) => c.id).sort(),
        seed
      ).slice(0, CATS_PER_SECTION);
      const byCategory = new Map<string, string[]>();
      for (const cid of chosen) {
        const qs = await firstValueFrom(this.firestoreSvc.questionsForCategory(cid, 200));
        if (qs.length) byCategory.set(cid, qs.map((q) => q.id));
      }
      const ids = pickSection(byCategory, p.count, seed);
      if (ids.length >= Math.min(3, p.count)) sections.push({ subject: p.subject, questionIds: ids });
    }
    const total = sections.reduce((n, s) => n + s.questionIds.length, 0);
    if (total < 5) return null;
    return {
      grade,
      week,
      title: grade === 8 ? 'LGS Haftalık Deneme' : grade >= 9 ? 'TYT Haftalık Deneme' : `${grade}. Sınıf Haftalık Deneme`,
      durationMin: durationFor(total),
      sections,
      createdAt: Date.now(),
      createdBy: user.uid,
    };
  }

  async questions(exam: MockExam): Promise<Map<string, Question>> {
    const ids = exam.sections.flatMap((s) => s.questionIds);
    const list = await this.learning.questions(ids);
    return new Map(list.map((q) => [q.id, q]));
  }

  async myResult(examId: string, uid: string): Promise<MockResult | null> {
    const snap = await getDoc(doc(this.firestore, `mockResults/${examId}_${uid}`));
    return snap.exists() ? (snap.data() as MockResult) : null;
  }

  async save(result: MockResult): Promise<void> {
    await setDoc(doc(this.firestore, `mockResults/${result.examId}_${result.uid}`), result);
  }

  async leaderboard(examId: string, n = 20): Promise<MockResult[]> {
    const q = query(collection(this.firestore, 'mockResults'), where('examId', '==', examId), orderBy('net', 'desc'), limit(n));
    return (await getDocs(q)).docs.map((d) => d.data() as MockResult);
  }

  /** Rank per scope (sınıf, okul, ilçe, il, Odivon geneli). */
  ranks(examId: string, net: number, place: RankPlace): Promise<RankRow[]> {
    return rankCounts(this.firestore, 'mockResults', 'examId', examId, net, place);
  }

  /** Rank and participant count. */
  async rank(examId: string, net: number): Promise<{ rank: number; of: number }> {
    const col = collection(this.firestore, 'mockResults');
    const [above, all] = await Promise.all([
      getCountFromServer(query(col, where('examId', '==', examId), where('net', '>', net))),
      getCountFromServer(query(col, where('examId', '==', examId))),
    ]);
    return { rank: above.data().count + 1, of: all.data().count };
  }

  async history(uid: string): Promise<MockResult[]> {
    const q = query(collection(this.firestore, 'mockResults'), where('uid', '==', uid), orderBy('createdAt', 'desc'), limit(20));
    return (await getDocs(q)).docs.map((d) => d.data() as MockResult);
  }
}

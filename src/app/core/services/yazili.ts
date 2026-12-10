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
import { YaziliDoc, YaziliDraft, YaziliPoolCategory, buildYazili, newYaziliDoc } from '../yazili';

/** Üniteler of the student's own sınıf (a school yazılı covers that year only). */
export function yaziliCategories(all: TestCategory[], grade: number): TestCategory[] {
  if (grade >= 9) {
    return all
      .filter((c) => c.level === 'lise' && (!c.grades?.length || c.grades.includes(grade)))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }
  return categoriesForGrade(all, grade)
    .filter((c) => c.level !== 'okuloncesi')
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/** Okul Yazılısı: üniteden kağıt kurma, kaydetme, geçmiş. */
@Injectable({ providedIn: 'root' })
export class YaziliService {
  private firestore = inject(Firestore);
  private firestoreSvc = inject(FirestoreService);
  private seenSvc = inject(SeenQuestionsService);
  private learning = inject(LearningService);

  async categories(grade: number): Promise<TestCategory[]> {
    const all = await firstValueFrom(this.firestoreSvc.allCategories());
    return yaziliCategories(all, grade);
  }

  /** Loads the chosen üniteler with their approved questions and builds a paper (not saved). */
  async build(cats: TestCategory[], uid: string, testCount: number, klasikCount: number): Promise<YaziliDraft> {
    const pool = await Promise.all(
      cats.map(async (c): Promise<YaziliPoolCategory> => {
        const [qs, seen] = await Promise.all([
          firstValueFrom(this.firestoreSvc.questionsForCategory(c.id, Number.MAX_SAFE_INTEGER)).catch(() => [] as Question[]),
          this.seenSvc.load(uid, c.id),
        ]);
        return { id: c.id, name: c.topic, order: c.order ?? 0, questions: qs, seen };
      })
    );
    return buildYazili(pool, testCount, klasikCount);
  }

  async create(
    uid: string,
    meta: { title: string; term: string; school: string; grade: number; subject: string; minutes: number },
    draft: YaziliDraft
  ): Promise<string> {
    const ref = await addDoc(collection(this.firestore, `users/${uid}/yazililar`), newYaziliDoc(meta, draft, Date.now()));
    return ref.id;
  }

  async get(uid: string, id: string): Promise<YaziliDoc | null> {
    const snap = await getDoc(doc(this.firestore, `users/${uid}/yazililar/${id}`));
    return snap.exists() ? (snap.data() as YaziliDoc) : null;
  }

  async update(uid: string, id: string, patch: Partial<YaziliDoc>): Promise<void> {
    await updateDoc(doc(this.firestore, `users/${uid}/yazililar/${id}`), patch as Record<string, unknown>);
  }

  async remove(uid: string, id: string): Promise<void> {
    await deleteDoc(doc(this.firestore, `users/${uid}/yazililar/${id}`));
  }

  async history(uid: string, n = 30): Promise<(YaziliDoc & { id: string })[]> {
    const q = query(collection(this.firestore, `users/${uid}/yazililar`), orderBy('createdAt', 'desc'), limit(n));
    return (await getDocs(q)).docs.map((d) => ({ ...(d.data() as YaziliDoc), id: d.id }));
  }

  questions(ids: string[]): Promise<Question[]> {
    return this.learning.questions(ids);
  }
}

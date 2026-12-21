import { Injectable, inject } from '@angular/core';
import { Firestore, collection, getDocs, query, where } from '@angular/fire/firestore';
import {
  buildDynamicOttomanQuestions,
  mapDbDocToQuestion,
  OttomanQuizDbDoc,
  QuizTopicId,
  selectQuizQuestions,
  TaggedOttomanQuestion,
} from '../ottoman-quiz';

export interface OttomanQuizPoolResult {
  questions: TaggedOttomanQuestion[];
  dbCount: number;
  totalPoolCount: number;
}

/**
 * Osmanlı Tarihi Bilgi Yarışması sorularını Firestore (`ottomanQuizQuestions`)
 * koleksiyonundan okur. Günlük eklenen yeni sorular uygulama yeniden derlenmeden
 * anında yarışmaya yansır.
 */
@Injectable({ providedIn: 'root' })
export class OttomanQuizService {
  private readonly firestore = inject(Firestore);
  private cachedDocs: OttomanQuizDbDoc[] | null = null;
  private inflight: Promise<OttomanQuizDbDoc[]> | null = null;

  async loadDbDocs(forceRefresh = false): Promise<OttomanQuizDbDoc[]> {
    if (!forceRefresh && this.cachedDocs) return this.cachedDocs;
    if (!forceRefresh && this.inflight) return this.inflight;

    this.inflight = (async () => {
      try {
        const ref = collection(this.firestore, 'ottomanQuizQuestions');
        const q = query(ref, where('active', '==', true));
        const snap = await getDocs(q);
        const docs: OttomanQuizDbDoc[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OttomanQuizDbDoc, 'id'>),
        }));
        this.cachedDocs = docs;
        return docs;
      } catch {
        // Çevrimdışı veya ağ hatası durumunda dinamik yedek havuza düşülür.
        return this.cachedDocs ?? [];
      } finally {
        this.inflight = null;
      }
    })();

    return this.inflight;
  }

  async getQuiz(count: number, topic: QuizTopicId, forceRefresh = false): Promise<OttomanQuizPoolResult> {
    const docs = await this.loadDbDocs(forceRefresh);
    const dbQuestions = docs
      .map(mapDbDocToQuestion)
      .filter((q): q is TaggedOttomanQuestion => q !== null);

    const dynamicCount = buildDynamicOttomanQuestions().length;
    return {
      questions: selectQuizQuestions(dbQuestions, count, topic),
      dbCount: dbQuestions.length,
      totalPoolCount: dbQuestions.length + dynamicCount,
    };
  }
}

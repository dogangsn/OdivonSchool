import { Injectable, inject } from '@angular/core';
import { Firestore, doc, getDoc, setDoc } from '@angular/fire/firestore';
import { ExamAnswers, ExamId, ExamKey } from '../central-exam';

/** Bir denemenin bu cihazdaki durumu (sayfa yenilense de süre ve işaretler korunur). */
export interface AttemptState {
  answers: ExamAnswers;
  /** "test:index" → sonra bak işareti. */
  flags: Record<string, true>;
  /** "test:index" → elenen şık harfleri. */
  struck: Record<string, string>;
  /** Oturum id → başlama zamanı (ms). */
  startedAt: Record<string, number>;
  /** Oturum id → bitiş zamanı (ms). */
  endedAt: Record<string, number>;
  /** Ara başlangıcı (oturumlar arası). */
  breakStartedAt?: number;
  finished?: number;
}

export interface HistoryEntry {
  exam: ExamId;
  paper: string;
  title: string;
  at: number;
  totalNet: number;
  score?: number;
  scoreLabel?: string;
  /** Test id → net (AYT/YDT puanı için son TYT netleri buradan alınır). */
  nets?: Record<string, number>;
}

const STATE = (exam: ExamId, paper: string) => `odivon.sinav.${exam}.${paper}`;
const HISTORY = 'odivon.sinav.gecmis';

export function emptyAttempt(): AttemptState {
  return { answers: {}, flags: {}, struck: {}, startedAt: {}, endedAt: {} };
}

/**
 * Çıkmış sınavların cevap anahtarları (Firestore, yalnız yönetici yazar) ve
 * öğrencinin deneme durumu ile geçmişi (yalnızca bu cihazda).
 */
@Injectable({ providedIn: 'root' })
export class CentralExamService {
  private firestore = inject(Firestore);

  private keyPath(exam: ExamId, year: number): string {
    // LGS anahtarları önceden lgsKeys/{year} altında giriliyordu.
    return exam === 'lgs' ? `lgsKeys/${year}` : `examKeys/${exam}_${year}`;
  }

  async key(exam: ExamId, year: number): Promise<ExamKey | null> {
    const snap = await getDoc(doc(this.firestore, this.keyPath(exam, year)));
    if (!snap.exists()) return null;
    const { updatedAt, updatedBy, ...rest } = snap.data() as Record<string, unknown>;
    return Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v === 'string')) as ExamKey;
  }

  /** Yalnızca yönetici (kurallar). */
  async saveKey(exam: ExamId, year: number, key: ExamKey, uid: string): Promise<void> {
    await setDoc(doc(this.firestore, this.keyPath(exam, year)), { ...key, updatedAt: Date.now(), updatedBy: uid });
  }

  load(exam: ExamId, paper: string): AttemptState {
    try {
      const raw = localStorage.getItem(STATE(exam, paper));
      return raw ? { ...emptyAttempt(), ...(JSON.parse(raw) as AttemptState) } : emptyAttempt();
    } catch {
      return emptyAttempt();
    }
  }

  save(exam: ExamId, paper: string, state: AttemptState): void {
    try {
      localStorage.setItem(STATE(exam, paper), JSON.stringify(state));
    } catch {
      /* depolama dolu ya da kapalı */
    }
  }

  clear(exam: ExamId, paper: string): void {
    try {
      localStorage.removeItem(STATE(exam, paper));
    } catch {
      /* yok say */
    }
  }

  history(exam?: ExamId): HistoryEntry[] {
    try {
      const all = JSON.parse(localStorage.getItem(HISTORY) ?? '[]') as HistoryEntry[];
      return (exam ? all.filter((h) => h.exam === exam) : all).sort((a, b) => b.at - a.at);
    } catch {
      return [];
    }
  }

  addHistory(entry: HistoryEntry): void {
    try {
      const all = this.history().filter((h) => !(h.exam === entry.exam && h.paper === entry.paper && h.at === entry.at));
      all.unshift(entry);
      localStorage.setItem(HISTORY, JSON.stringify(all.slice(0, 50)));
    } catch {
      /* yok say */
    }
  }
}

import { Injectable, inject } from '@angular/core';
import { Firestore, doc, getDoc, setDoc } from '@angular/fire/firestore';
import { LgsAnswers, LgsKey } from '../lgs';

const ANSWERS_KEY = (year: number) => `odivon.lgs.${year}`;

/** LGS cevap anahtarları (lgsKeys/{year}) ve öğrencinin optik formu (yalnızca bu cihazda). */
@Injectable({ providedIn: 'root' })
export class LgsService {
  private firestore = inject(Firestore);

  async key(year: number): Promise<LgsKey | null> {
    const snap = await getDoc(doc(this.firestore, `lgsKeys/${year}`));
    return snap.exists() ? (snap.data() as LgsKey) : null;
  }

  /** Admin only (rules). */
  async saveKey(year: number, key: LgsKey, uid: string): Promise<void> {
    await setDoc(doc(this.firestore, `lgsKeys/${year}`), { ...key, updatedAt: Date.now(), updatedBy: uid });
  }

  loadAnswers(year: number): LgsAnswers {
    try {
      return JSON.parse(localStorage.getItem(ANSWERS_KEY(year)) ?? '{}') as LgsAnswers;
    } catch {
      return {};
    }
  }

  saveAnswers(year: number, answers: LgsAnswers): void {
    try {
      localStorage.setItem(ANSWERS_KEY(year), JSON.stringify(answers));
    } catch {
      /* storage full or blocked */
    }
  }

  clearAnswers(year: number): void {
    try {
      localStorage.removeItem(ANSWERS_KEY(year));
    } catch {
      /* ignore */
    }
  }
}

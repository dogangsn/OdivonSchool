import { Injectable, signal } from '@angular/core';
import { PaperItem } from '../paper-exam';

export interface PaperDraft {
  title: string;
  subject: string;
  grade: number | null;
  items: PaperItem[];
  /** Fixes group B's order so the optik form can rebuild its key later. */
  seed?: string;
}

/** Hands the exam builder's questions to the print page (memory + sessionStorage for reloads). */
@Injectable({ providedIn: 'root' })
export class PaperExamStore {
  private key = 'odivon_paper_exam_v1';
  draft = signal<PaperDraft | null>(this.load());

  set(d: PaperDraft) {
    d = { ...d, seed: d.seed ?? String(Date.now()) };
    this.draft.set(d);
    try {
      sessionStorage.setItem(this.key, JSON.stringify(d));
    } catch {}
  }

  private load() {
    try {
      const raw = sessionStorage.getItem(this.key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
}

import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  LGS_SESSIONS,
  LGS_SUBJECTS,
  LgsAnswers,
  LgsKey,
  LgsResult,
  LgsSession,
  LgsSubjectId,
  keyedSubjects,
  lgsYear,
  parseKey,
  scoreLgs,
} from '../../core/lgs';
import { LgsService } from '../../core/services/lgs';
import { AuthService } from '../../core/services/auth';

/** /lgs/:year — çıkmış LGS kitapçığı için optik form ve sonuç. */
@Component({
  selector: 'app-lgs-sheet',
  imports: [RouterLink, FormsModule],
  templateUrl: './lgs-sheet.html',
  styleUrl: './lgs-sheet.scss',
})
export class LgsSheet implements OnInit {
  private route = inject(ActivatedRoute);
  private lgs = inject(LgsService);
  private auth = inject(AuthService);

  readonly letters = ['A', 'B', 'C', 'D'];
  readonly sessions = LGS_SESSIONS;
  readonly allSubjects = LGS_SUBJECTS;
  readonly yearNo = Number(this.route.snapshot.paramMap.get('year'));
  readonly year = lgsYear(this.yearNo);

  user = toSignal(this.auth.appUser$, { initialValue: null });
  isAdmin = computed(() => this.user()?.role === 'admin');

  session = signal<LgsSession>('sozel');
  answers = signal<LgsAnswers>({});
  key = signal<LgsKey | null>(null);
  loading = signal(true);
  result = signal<LgsResult | null>(null);

  subjects = computed(() => LGS_SUBJECTS.filter((s) => s.session === this.session()));
  keyed = computed(() => keyedSubjects(this.key()));
  sessionKeyed = computed(() => this.subjects().some((s) => this.keyed().includes(s.id)));
  filled = computed(() => {
    const a = this.answers();
    return this.subjects().reduce((n, s) => n + (a[s.id] ?? []).filter((x) => !!x).length, 0);
  });
  total = computed(() => this.subjects().reduce((n, s) => n + s.count, 0));

  // Admin: cevap anahtarı girişi
  editKey = signal(false);
  keyDraft = signal<Record<string, string>>({});
  keyMsg = signal<string | null>(null);

  async ngOnInit() {
    if (!this.year) {
      this.loading.set(false);
      return;
    }
    this.answers.set(this.lgs.loadAnswers(this.yearNo));
    try {
      this.key.set(await this.lgs.key(this.yearNo));
    } finally {
      this.loading.set(false);
    }
  }

  range(n: number): number[] {
    return Array.from({ length: n }, (_, i) => i);
  }

  mark(subject: LgsSubjectId, i: number, letter: string) {
    if (this.result()) return;
    this.answers.update((a) => {
      const list = [...(a[subject] ?? [])];
      list[i] = list[i] === letter ? '' : letter; // tap again to clear
      const next = { ...a, [subject]: list };
      this.lgs.saveAnswers(this.yearNo, next);
      return next;
    });
  }

  marked(subject: LgsSubjectId, i: number): string {
    return this.answers()[subject]?.[i] ?? '';
  }

  finish() {
    const key = this.key();
    if (!key) return;
    this.result.set(scoreLgs(key, this.answers(), this.session()));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  review() {
    this.result.set(null);
  }

  reset() {
    if (!confirm('Bu bölümdeki işaretlerin silinsin mi?')) return;
    this.answers.update((a) => {
      const next = { ...a };
      for (const s of this.subjects()) delete next[s.id];
      this.lgs.saveAnswers(this.yearNo, next);
      return next;
    });
    this.result.set(null);
  }

  switchSession(s: LgsSession) {
    this.session.set(s);
    this.result.set(null);
  }

  /** Correct letter for a question once the result is shown. */
  right(subject: LgsSubjectId, i: number): string {
    if (!this.result()) return '';
    const raw = this.key()?.[subject];
    const s = LGS_SUBJECTS.find((x) => x.id === subject)!;
    return raw ? parseKey(raw, s.count)?.[i] ?? '' : '';
  }

  // --- admin key editor ---
  openKeyEditor() {
    const k = this.key() ?? {};
    this.keyDraft.set(Object.fromEntries(LGS_SUBJECTS.map((s) => [s.id, k[s.id] ?? ''])));
    this.keyMsg.set(null);
    this.editKey.set(true);
  }

  setDraft(id: string, v: string) {
    this.keyDraft.update((d) => ({ ...d, [id]: v }));
  }

  draftOk(id: LgsSubjectId): boolean | null {
    const v = this.keyDraft()[id] ?? '';
    if (!v.trim()) return null;
    return parseKey(v, LGS_SUBJECTS.find((s) => s.id === id)!.count) !== null;
  }

  async saveKey() {
    const u = this.user();
    if (!u) return;
    const out: LgsKey = {};
    for (const s of LGS_SUBJECTS) {
      const raw = this.keyDraft()[s.id] ?? '';
      if (!raw.trim()) continue;
      const k = parseKey(raw, s.count);
      if (!k) {
        this.keyMsg.set(`${s.name}: ${s.count} harf (A-D) olmalı.`);
        return;
      }
      out[s.id] = k;
    }
    try {
      await this.lgs.saveKey(this.yearNo, out, u.uid);
      this.key.set(out);
      this.editKey.set(false);
    } catch (err: any) {
      this.keyMsg.set(`Kaydedilemedi: ${err?.message ?? err}`);
    }
  }
}

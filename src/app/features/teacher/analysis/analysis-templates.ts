import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap } from 'rxjs';
import { AuthService } from '../../../core/services/auth';
import { AnalysisService } from '../../../core/services/analysis';
import {
  AnalysisColor,
  AnalysisKind,
  AnalysisTemplate,
  COLORS,
  COLOR_LABEL,
  KIND_ICON,
  KIND_LABEL,
  MAX_ITEMS,
  MAX_SUBJECTS,
  NET_RULE_LABEL,
  NetRule,
  presetTemplates,
  subjectKey,
  templateErrors,
  templateSummary,
} from '../../../core/analysis-report';

/** /ogretmen/analiz-sablonlari: öğretmenin değerlendirme şablonları (ders/soru sayıları, kitap listesi, renk). */
@Component({
  selector: 'app-analysis-templates',
  imports: [FormsModule, RouterLink],
  templateUrl: './analysis-templates.html',
  styleUrls: ['./analysis-shared.scss', './analysis-templates.scss'],
})
export class AnalysisTemplates {
  private auth = inject(AuthService);
  private svc = inject(AnalysisService);
  /** ?sinif=… ile gelindiyse geri dönüş bağlantısı o sınıfın analiz sayfasıdır. */
  readonly backClass = inject(ActivatedRoute).snapshot.queryParamMap.get('sinif') ?? '';

  readonly kinds: AnalysisKind[] = ['dy', 'deneme', 'puan'];
  readonly kindLabel = KIND_LABEL;
  readonly kindIcon = KIND_ICON;
  readonly colors = COLORS;
  readonly colorLabel = COLOR_LABEL;
  readonly netRules = Object.keys(NET_RULE_LABEL) as NetRule[];
  readonly netRuleLabel = NET_RULE_LABEL;
  readonly maxSubjects = MAX_SUBJECTS;
  readonly maxItems = MAX_ITEMS;
  readonly summary = templateSummary;
  readonly presets = presetTemplates();

  private user = toSignal(this.auth.appUser$, { initialValue: null });
  templates = toSignal(toObservable(this.user).pipe(switchMap((u) => (u ? this.svc.templates(u.uid) : of([])))), { initialValue: [] });

  edit = signal<AnalysisTemplate | null>(null);
  busy = signal(false);
  notice = signal<{ type: 'success' | 'danger'; text: string } | null>(null);
  errors = computed(() => {
    const t = this.edit();
    return t ? templateErrors(t) : [];
  });
  totalQuestions = computed(() => (this.edit()?.subjects ?? []).reduce((a, s) => a + (+s.questions || 0), 0));

  /** Yeni boş şablon ya da hazır/var olan bir şablonun kopyası. */
  start(from?: AnalysisTemplate, copy = true) {
    const uid = this.user()?.uid ?? '';
    const now = Date.now();
    const base: AnalysisTemplate = from
      ? JSON.parse(JSON.stringify(from))
      : {
          id: '',
          ownerId: uid,
          name: '',
          kind: 'dy',
          subjects: [{ key: 'turkce', name: 'Türkçe', questions: 10 }],
          netRule: 'none',
          score: true,
          ranks: true,
          items: [],
          maxScore: 100,
          scoringNote: '',
          color: 'yesil',
          createdAt: now,
          updatedAt: now,
        };
    if (copy) {
      base.id = this.svc.newTemplateId();
      base.ownerId = uid;
      base.createdAt = now;
      if (from && from.ownerId) base.name = `${from.name} (kopya)`.slice(0, 100);
    }
    this.edit.set(base);
    this.notice.set(null);
    setTimeout(() => document.getElementById('af-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  patch(p: Partial<AnalysisTemplate>) {
    this.edit.update((t) => (t ? { ...t, ...p } : t));
  }

  setKind(kind: AnalysisKind) {
    const t = this.edit();
    if (!t) return;
    const p: Partial<AnalysisTemplate> = { kind };
    if (kind === 'puan' && !t.items.length) p.items = Array.from({ length: 10 }, (_, i) => `${i + 1}. kitap`);
    if (kind !== 'puan' && !t.subjects.length) p.subjects = [{ key: 'turkce', name: 'Türkçe', questions: 10 }];
    this.patch(p);
  }

  setSubjectName(i: number, name: string) {
    const t = this.edit()!;
    const subjects = t.subjects.map((s, j) => (j === i ? { ...s, name } : s));
    // Anahtar addan üretilir; kayıtlar şablonun kopyasını tuttuğu için değişmesi sorun değil.
    subjects[i].key = subjectKey(name, subjects.filter((_, j) => j !== i).map((s) => s.key));
    this.patch({ subjects });
  }

  setSubjectQ(i: number, q: number) {
    this.patch({ subjects: this.edit()!.subjects.map((s, j) => (j === i ? { ...s, questions: Math.round(+q || 0) } : s)) });
  }

  addSubject() {
    const t = this.edit()!;
    if (t.subjects.length >= MAX_SUBJECTS) return;
    const name = `Ders ${t.subjects.length + 1}`;
    this.patch({ subjects: [...t.subjects, { key: subjectKey(name, t.subjects.map((s) => s.key)), name, questions: 10 }] });
  }

  moveSubject(i: number, d: -1 | 1) {
    const s = [...this.edit()!.subjects];
    const j = i + d;
    if (j < 0 || j >= s.length) return;
    [s[i], s[j]] = [s[j], s[i]];
    this.patch({ subjects: s });
  }

  removeSubject(i: number) {
    this.patch({ subjects: this.edit()!.subjects.filter((_, j) => j !== i) });
  }

  setItem(i: number, v: string) {
    this.patch({ items: this.edit()!.items.map((x, j) => (j === i ? v.slice(0, 80) : x)) });
  }

  addItem() {
    const t = this.edit()!;
    if (t.items.length >= MAX_ITEMS) return;
    this.patch({ items: [...t.items, `${t.items.length + 1}. kitap`] });
  }

  removeItem(i: number) {
    this.patch({ items: this.edit()!.items.filter((_, j) => j !== i) });
  }

  /** "Kitap adlarını yapıştır": her satır bir madde. */
  pasteItems(text: string) {
    const items = text
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, MAX_ITEMS)
      .map((s) => s.slice(0, 80));
    if (items.length) this.patch({ items });
  }

  async save() {
    const t = this.edit();
    if (!t || this.errors().length) return;
    this.busy.set(true);
    try {
      const clean: AnalysisTemplate = {
        ...t,
        name: t.name.trim().slice(0, 100),
        subjects: t.kind === 'puan' ? [] : t.subjects.map((s) => ({ ...s, name: s.name.trim().slice(0, 40) })),
        items: t.kind === 'puan' ? t.items.map((x) => x.trim()) : [],
        score: t.kind === 'deneme' && t.score,
        ranks: t.kind === 'deneme' && t.ranks,
        netRule: t.kind === 'deneme' ? t.netRule : 'none',
        scoringNote: t.scoringNote.trim().slice(0, 200),
        maxScore: Math.round(+t.maxScore || 100),
      };
      await this.svc.saveTemplate(clean);
      this.edit.set(null);
      this.notice.set({ type: 'success', text: `“${clean.name}” şablonu kaydedildi.` });
    } catch {
      this.notice.set({ type: 'danger', text: 'Şablon kaydedilemedi, tekrar deneyin.' });
    } finally {
      this.busy.set(false);
    }
  }

  async remove(t: AnalysisTemplate) {
    if (!confirm(`“${t.name}” şablonu silinsin mi? Bu şablonla girilmiş sonuçlar silinmez.`)) return;
    try {
      await this.svc.deleteTemplate(t.id);
      if (this.edit()?.id === t.id) this.edit.set(null);
    } catch {
      this.notice.set({ type: 'danger', text: 'Şablon silinemedi.' });
    }
  }

  setColor(c: AnalysisColor) {
    this.patch({ color: c });
  }

  isOwn(t: AnalysisTemplate) {
    return this.templates().some((x) => x.id === t.id);
  }
}

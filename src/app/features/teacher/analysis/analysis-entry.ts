import { Component, HostListener, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { ClassroomService } from '../../../core/services/classroom';
import { AnalysisService } from '../../../core/services/analysis';
import {
  AnalysisEntry,
  AnalysisRecord,
  COLORS,
  COLOR_LABEL,
  GridColumn,
  KIND_ICON,
  KIND_LABEL,
  NET_RULE_LABEL,
  RANK_KEYS,
  RANK_LABEL,
  RankKey,
  byName,
  cellError,
  cellsFromEntry,
  dyTotal,
  entryComplete,
  entryFromCells,
  gridColumns,
  level,
  parsePasteBlock,
  puanSummary,
} from '../../../core/analysis-report';
import { ClassMember } from '../../../models/classroom';

type RowState = 'bos' | 'girmedi' | 'eksik' | 'tam' | 'hata';

interface Row {
  uid: string;
  name: string;
  absent: boolean;
  cells: Record<string, string>;
  errors: Record<string, string>;
  state: RowState;
  total: string; // "28D / 4Y" ya da kitap ortalaması
  pct: number | null;
  net: number | null;
}

/** /ogretmen/sinif/:classId/analiz/kayit/:recordId: bir değerlendirmenin sonuçlarını öğrenci öğrenci elle girme ızgarası. */
@Component({
  selector: 'app-analysis-entry',
  imports: [FormsModule, RouterLink],
  templateUrl: './analysis-entry.html',
  styleUrls: ['./analysis-shared.scss', './analysis-entry.scss'],
})
export class AnalysisEntryPage {
  private classroom = inject(ClassroomService);
  private svc = inject(AnalysisService);
  private route = inject(ActivatedRoute);

  readonly classId = this.route.snapshot.paramMap.get('classId') ?? '';
  readonly recordId = this.route.snapshot.paramMap.get('recordId') ?? '';
  readonly kindLabel = KIND_LABEL;
  readonly kindIcon = KIND_ICON;
  readonly rankKeys = RANK_KEYS;
  readonly rankLabel = RANK_LABEL;
  readonly netRuleLabel = NET_RULE_LABEL;
  readonly colors = COLORS;
  readonly colorLabel = COLOR_LABEL;

  cls = toSignal(this.classroom.classById(this.classId).pipe(catchError(() => of(undefined))));
  private memberList = toSignal(this.classroom.members(this.classId).pipe(catchError(() => of([] as ClassMember[]))), { initialValue: [] });
  members = computed(() => byName(this.memberList()));
  private saved = toSignal(this.svc.record(this.classId, this.recordId), { initialValue: undefined });

  /** Düzenlenen kopya (başlık, hafta, katılım, soru sayıları …). */
  rec = signal<AnalysisRecord | null>(null);
  cells = signal<Record<string, Record<string, string>>>({});
  absent = signal<Record<string, boolean>>({});
  dirty = signal(false);
  busy = signal(false);
  loaded = signal(false);
  notice = signal<{ type: 'success' | 'danger' | 'warn'; text: string } | null>(null);
  showSettings = signal(false);

  cols = computed<GridColumn[]>(() => {
    const r = this.rec();
    return r ? gridColumns(r) : [];
  });
  /** Üst başlık grupları: [{ group, span }]. */
  groups = computed(() => {
    const out: { group: string; span: number; key: string }[] = [];
    for (const c of this.cols()) {
      const last = out[out.length - 1];
      const g = this.rec()?.kind === 'puan' ? c.key : c.group;
      if (last && last.key === g) last.span++;
      else out.push({ group: c.group, span: 1, key: g });
    }
    return out;
  });

  rows = computed<Row[]>(() => {
    const r = this.rec();
    if (!r) return [];
    const cols = this.cols();
    return this.members().map((m) => {
      const cells = this.cells()[m.uid] ?? {};
      const absent = !!this.absent()[m.uid];
      const errors: Record<string, string> = {};
      if (!absent)
        for (const c of cols) {
          const e = cellError(r, c, cells);
          if (e) errors[c.key] = e;
        }
      const entry = absent ? null : entryFromCells(r, cells);
      let state: RowState = absent ? 'girmedi' : entry === undefined ? 'bos' : entryComplete(r, entry) ? 'tam' : 'eksik';
      if (Object.keys(errors).length) state = 'hata';
      let total = '';
      let pct: number | null = null;
      let net: number | null = null;
      if (state !== 'hata' && entry) {
        if (r.kind === 'puan') {
          const s = puanSummary(r, entry);
          pct = s.average;
          total = s.read ? `${s.read} kitap` : '';
        } else {
          const t = dyTotal(r, entry);
          if (t) {
            total = `${t.d}D / ${t.y}Y`;
            pct = t.pct;
            net = t.net;
          }
        }
      }
      return { uid: m.uid, name: m.displayName, absent, cells, errors, state, total, pct, net };
    });
  });

  counts = computed(() => {
    const c = { tam: 0, eksik: 0, girmedi: 0, bos: 0, hata: 0 };
    for (const r of this.rows()) c[r.state]++;
    return c;
  });
  classAverage = computed(() => {
    const l = this.rows().filter((r) => r.pct !== null && r.state === 'tam');
    return l.length ? Math.round(l.reduce((a, r) => a + (r.pct ?? 0), 0) / l.length) : null;
  });
  totalQuestions = computed(() => (this.rec()?.subjects ?? []).reduce((a, s) => a + s.questions, 0));

  readonly level = level;

  constructor() {
    effect(() => {
      const s = this.saved();
      if (!s || this.dirty()) return;
      this.rec.set(JSON.parse(JSON.stringify(s)));
      const cells: Record<string, Record<string, string>> = {};
      const absent: Record<string, boolean> = {};
      for (const [uid, e] of Object.entries(s.results ?? {})) {
        if (e === null) absent[uid] = true;
        else cells[uid] = cellsFromEntry(s, e);
      }
      this.cells.set(cells);
      this.absent.set(absent);
      this.loaded.set(true);
    });
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(e: BeforeUnloadEvent) {
    if (this.dirty()) e.preventDefault();
  }

  // --- Kayıt ayarları -----------------------------------------------------
  patch(p: Partial<AnalysisRecord>) {
    this.rec.update((r) => (r ? { ...r, ...p } : r));
    this.dirty.set(true);
  }

  setQuestions(key: string, q: number) {
    const r = this.rec()!;
    this.patch({ subjects: r.subjects.map((s) => (s.key === key ? { ...s, questions: Math.max(1, Math.min(100, Math.round(+q || 1))) } : s)) });
  }

  setParticipation(k: RankKey, v: number | null) {
    const p = { ...this.rec()!.participation };
    if (v && v > 0) p[k] = Math.round(v);
    else delete p[k];
    this.patch({ participation: p });
  }

  toggleItem(i: number) {
    const r = this.rec()!;
    this.patch({ items: r.items.map((it, j) => (j === i ? { ...it, status: it.status === 'okundu' ? 'sirada' : 'okundu' } : it)) });
  }

  setItemTitle(i: number, title: string) {
    const r = this.rec()!;
    this.patch({ items: r.items.map((it, j) => (j === i ? { ...it, title: title.slice(0, 80) } : it)) });
  }

  // --- Hücreler -------------------------------------------------------------
  setCell(uid: string, key: string, v: string) {
    this.cells.update((all) => ({ ...all, [uid]: { ...(all[uid] ?? {}), [key]: v } }));
    this.dirty.set(true);
    this.notice.set(null);
  }

  toggleAbsent(uid: string) {
    this.absent.update((a) => ({ ...a, [uid]: !a[uid] }));
    this.dirty.set(true);
  }

  clearRow(uid: string) {
    this.cells.update((all) => ({ ...all, [uid]: {} }));
    this.absent.update((a) => ({ ...a, [uid]: false }));
    this.dirty.set(true);
  }

  private focus(r: number, c: number) {
    const el = document.querySelector<HTMLInputElement>(`input[data-r="${r}"][data-c="${c}"]`);
    if (el) {
      el.focus();
      el.select();
      return true;
    }
    return false;
  }

  /** Enter / ↓ aşağı, Shift+Enter / ↑ yukarı; sağ/sol imleç sondayken yandaki hücreye. */
  onKey(e: KeyboardEvent, r: number, c: number) {
    const el = e.target as HTMLInputElement;
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      this.focus(e.shiftKey && e.key === 'Enter' ? r - 1 : r + 1, c);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.focus(r - 1, c);
    } else if (e.key === 'ArrowRight' && el.selectionStart === el.value.length) {
      if (this.focusNext(r, c)) e.preventDefault();
    } else if (e.key === 'ArrowLeft' && el.selectionStart === 0) {
      for (let k = c - 1; k >= 0; k--) if (this.focus(r, k)) return e.preventDefault();
    }
  }

  private focusNext(r: number, c: number) {
    for (let k = c + 1; k < this.cols().length; k++) if (this.focus(r, k)) return true;
    return this.focus(r + 1, 0);
  }

  /** Bir rakam daha yazılamayacaksa (değer × 10 > üst sınır) sonraki hücreye geç: "8" yazınca Y'ye. */
  onInput(uid: string, col: GridColumn, r: number, c: number, v: string) {
    this.setCell(uid, col.key, v);
    if (col.type === 'int' && col.group !== 'Derece' && /^\d+$/.test(v) && +v * 10 > col.max) this.focusNext(r, c);
    else if (col.type === 'item' && /^\d+$/.test(v) && +v * 10 > col.max) this.focusNext(r, c);
    else if (col.type === 'item' && /^[x\-–→]$/i.test(v)) this.focusNext(r, c);
  }

  /** Excel'den blok yapıştırma: imlecin olduğu hücreden sağa ve aşağı doldurur. */
  onPaste(e: ClipboardEvent, r: number, c: number) {
    const text = e.clipboardData?.getData('text/plain') ?? '';
    if (!/[\t\n]/.test(text.replace(/\n+$/, ''))) return;
    e.preventDefault();
    const block = parsePasteBlock(text);
    const cols = this.cols();
    const rows = this.rows();
    const next = { ...this.cells() };
    let filled = 0;
    block.forEach((line, i) => {
      const row = rows[r + i];
      if (!row) return;
      const cur = { ...(next[row.uid] ?? {}) };
      let k = c;
      for (const v of line) {
        while (k < cols.length && cols[k].disabled) k++;
        if (k >= cols.length) break;
        cur[cols[k].key] = v;
        k++;
        filled++;
      }
      next[row.uid] = cur;
    });
    this.cells.set(next);
    this.dirty.set(true);
    this.notice.set({ type: 'success', text: `${filled} hücre yapıştırıldı. Kontrol edip kaydedin.` });
  }

  // --- Kaydet -----------------------------------------------------------------
  async save() {
    const r = this.rec();
    if (!r) return;
    if (this.counts().hata) {
      this.notice.set({ type: 'danger', text: 'Kırmızı hücreleri düzeltmeden kaydedilemez.' });
      return;
    }
    if (!r.title.trim()) {
      this.notice.set({ type: 'danger', text: 'Değerlendirmeye bir başlık verin.' });
      return;
    }
    const results: Record<string, AnalysisEntry | null> = {};
    // Sınıftan ayrılmış öğrencilerin eski sonuçları korunur.
    const memberIds = new Set(this.members().map((m) => m.uid));
    for (const [uid, e] of Object.entries(this.saved()?.results ?? {})) if (!memberIds.has(uid)) results[uid] = e;
    for (const row of this.rows()) {
      if (row.absent) results[row.uid] = null;
      else {
        const e = entryFromCells(r, row.cells);
        if (e) results[row.uid] = e;
      }
    }
    this.busy.set(true);
    try {
      await this.svc.saveRecord(this.classId, {
        ...r,
        title: r.title.trim().slice(0, 80),
        notes: (r.notes ?? '').slice(0, 500),
        week: r.week && r.week > 0 ? Math.round(r.week) : null,
        results,
      });
      this.dirty.set(false);
      const c = this.counts();
      this.notice.set({
        type: c.eksik ? 'warn' : 'success',
        text: `Kaydedildi. ${c.tam} öğrenci tam${c.eksik ? `, ${c.eksik} öğrencide eksik ders var (rapora “sonuç girilmedi” olarak yansır)` : ''}${c.girmedi ? `, ${c.girmedi} öğrenci katılmadı` : ''}.`,
      });
    } catch {
      this.notice.set({ type: 'danger', text: 'Kaydedilemedi. İnternet bağlantınızı kontrol edip tekrar deneyin.' });
    } finally {
      this.busy.set(false);
    }
  }

  stateLabel(s: RowState) {
    return { bos: 'Boş', girmedi: 'Katılmadı', eksik: 'Eksik', tam: 'Tam', hata: 'Hatalı' }[s];
  }

  partOf(c: GridColumn): number | null {
    return this.rec()?.participation[c.key.slice(2) as RankKey] ?? null;
  }

  firstError(row: Row) {
    return Object.values(row.errors)[0] ?? '';
  }
}

import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  CourseRow,
  GRADE_PRESETS,
  GradePresetId,
  calculateGradeAverage,
} from '../../../tools/grade-average';

@Component({
  selector: 'app-grade-average-tool',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="ga-page">
      <div class="ga-top">
        <a routerLink="/araclar" class="back">← Tüm Araçlar</a>
        <h1>🏅 Takdir – Teşekkür &amp; Ortalama Hesaplayıcı</h1>
        <p>Kademeni seç, ders notlarını gir; ağırlıklı yıl sonu ortalamanı ve belge durumunu anında gör.</p>
      </div>

      <div class="preset-bar">
        @for (p of presetList; track p.id) {
          <button type="button" [class.active]="preset() === p.id" (click)="loadPreset(p.id)">{{ p.label }}</button>
        }
      </div>

      <div class="ga-grid">
        <section class="card">
          <div class="row head">
            <span>Ders Adı</span><span>Saat</span><span>Not (0–100)</span><span></span>
          </div>
          @for (c of courses(); track c.id) {
            <div class="row">
              <input type="text" [ngModel]="c.name" (ngModelChange)="updateRow(c.id, { name: $event })" placeholder="Ders adı" />
              <input type="number" min="1" max="20" [ngModel]="c.hours" (ngModelChange)="updateRow(c.id, { hours: +$event || 1 })" />
              <input type="number" min="0" max="100" step="0.5" [ngModel]="c.score" (ngModelChange)="updateRow(c.id, { score: $event === '' || $event === null ? null : +$event })" placeholder="Not" />
              <button type="button" class="del" (click)="removeRow(c.id)" title="Dersi kaldır">✕</button>
            </div>
          }
          <div class="actions">
            <button type="button" class="btn-outline" (click)="addRow()">+ Ders Ekle</button>
            <button type="button" class="btn-outline" (click)="clearScores()">Notları Temizle</button>
          </div>
        </section>

        <aside class="card summary" [class]="result().certificate">
          <span class="badge">Ağırlıklı Ortalama</span>
          <div class="big">{{ result().average.toFixed(2) }}</div>
          <div class="cert-box">
            @switch (result().certificate) {
              @case ('takdir') {
                <strong>🏆 Tebrikler! Takdir Belgesi</strong>
                <p>85,00 ve üzeri ortalama ile Takdir Belgesi almaya hak kazanıyorsun.</p>
              }
              @case ('tesekkur') {
                <strong>🌟 Tebrikler! Teşekkür Belgesi</strong>
                <p>Takdir Belgesi için ortalamanı <b>{{ result().pointsToTakdir.toFixed(2) }} puan</b> daha yükseltmen yeterli.</p>
              }
              @case ('blocked_fail') {
                <strong>⚠️ Zayıf Ders Engeli</strong>
                <p>Ortalaman 70 üzerinde ancak 50 altı ders(ler) belge almanı engelliyor: <b>{{ result().failedCourses.join(', ') }}</b></p>
              }
              @default {
                <strong>📘 Belge Durumu</strong>
                @if (result().filledCount === 0) {
                  <p>Hesaplama için en az bir ders notu gir.</p>
                } @else {
                  <p>Teşekkür için <b>{{ result().pointsToTesekkur.toFixed(2) }}</b>, Takdir için <b>{{ result().pointsToTakdir.toFixed(2) }}</b> puan daha gerekiyor.</p>
                }
              }
            }
          </div>
          <div class="meta">
            <span>Girilen Ders: <b>{{ result().filledCount }}</b></span>
            <span>Toplam Saat: <b>{{ result().totalHours }}</b></span>
          </div>
        </aside>
      </div>

      <section class="seo-faq card">
        <h2>Takdir – Teşekkür ve Ortalama Nasıl Hesaplanır?</h2>
        <p>
          MEB yönetmeliğine göre ağırlıklı dönem sonu ortalaması, her dersin notunun haftalık ders saatiyle
          çarpılıp toplam ders saatine bölünmesiyle bulunur. Ortalaması <strong>70,00 – 84,99</strong> arasında olan
          öğrenciler <strong>Teşekkür Belgesi</strong>, <strong>85,00 ve üzeri</strong> olan öğrenciler
          <strong>Takdir Belgesi</strong> almaya hak kazanır.
        </p>
        <div class="faq-list">
          <details open>
            <summary>Takdir belgesi almak için ortalama kaç olmalı?</summary>
            <p>Dönem sonu ağırlıklı not ortalaması 85,00 ve üzeri olan, hiçbir dersten 50 puanın altında notu bulunmayan öğrenciler Takdir Belgesi alır.</p>
          </details>
          <details>
            <summary>Teşekkür belgesi almak için ortalama kaç olmalı?</summary>
            <p>Ağırlıklı not ortalaması 70,00 ile 84,99 arasında olan ve zayıf dersi (50 altı) bulunmayan öğrenciler Teşekkür Belgesi alır.</p>
          </details>
          <details>
            <summary>Bir dersten 50 altı not alırsam takdir veya teşekkür alabilir miyim?</summary>
            <p>Hayır. Ortalamanız 70 veya 85 üzerinde olsa bile herhangi bir dersten 50 puanın altında notunuz varsa belge alamazsınız.</p>
          </details>
          <details>
            <summary>Ağırlıklı yıl sonu ortalaması nasıl hesaplanır?</summary>
            <p>Her dersin notu haftalık ders saatiyle çarpılır, tüm derslerin çarpımları toplanır ve toplam haftalık ders saatine bölünür.</p>
          </details>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .ga-page { max-width: 1040px; margin: 0 auto; padding: 24px 16px 56px; }
    .back { color: #4f46e5; text-decoration: none; font-weight: 600; font-size: 14px; }
    .ga-top h1 { margin: 8px 0 6px; font-size: clamp(22px, 3.5vw, 30px); }
    .ga-top p { color: #64748b; margin: 0 0 16px; }
    .preset-bar { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 18px; }
    .preset-bar button { border: 1px solid #cbd5e1; background: #fff; padding: 8px 14px; border-radius: 10px; cursor: pointer; font-weight: 600; font-size: 13px; color: #334155; }
    .preset-bar button.active { background: #4f46e5; border-color: #4f46e5; color: #fff; }
    .ga-grid { display: grid; grid-template-columns: 1.5fr 1fr; gap: 20px; align-items: start; }
    @media (max-width: 820px) { .ga-grid { grid-template-columns: 1fr; } }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 18px; padding: 18px; box-shadow: 0 2px 10px rgba(15,23,42,0.04); }
    .row { display: grid; grid-template-columns: 1fr 72px 96px 32px; gap: 8px; align-items: center; margin-bottom: 8px; }
    .row.head { font-size: 12px; font-weight: 700; color: #64748b; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
    .row input { padding: 7px 9px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; width: 100%; }
    .del { border: 0; background: #fee2e2; color: #b91c1c; width: 28px; height: 28px; border-radius: 8px; cursor: pointer; font-weight: 700; }
    .actions { display: flex; gap: 10px; margin-top: 12px; padding-top: 12px; border-top: 1px solid #f1f5f9; }
    .btn-outline { border: 1px solid #cbd5e1; background: #fff; padding: 8px 14px; border-radius: 10px; cursor: pointer; font-weight: 600; font-size: 13px; }
    .summary { position: sticky; top: 84px; text-align: center; }
    .summary.takdir { border-color: #10b981; background: linear-gradient(180deg, #ecfdf5 0%, #fff 100%); }
    .summary.tesekkur { border-color: #6366f1; background: linear-gradient(180deg, #eef2ff 0%, #fff 100%); }
    .summary.blocked_fail { border-color: #f59e0b; background: linear-gradient(180deg, #fffbeb 0%, #fff 100%); }
    .badge { font-size: 12px; font-weight: 700; text-transform: uppercase; color: #4338ca; }
    .big { font-size: 52px; font-weight: 800; color: #0f172a; margin: 4px 0 12px; font-variant-numeric: tabular-nums; }
    .cert-box { background: rgba(255,255,255,0.85); border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px; margin-bottom: 14px; }
    .cert-box strong { display: block; margin-bottom: 6px; font-size: 16px; }
    .cert-box p { margin: 0; font-size: 13.5px; color: #334155; line-height: 1.5; }
    .meta { display: flex; justify-content: space-around; font-size: 13px; color: #475569; }
    .seo-faq { margin-top: 28px; }
    .seo-faq h2 { margin: 0 0 10px; font-size: 18px; color: #0f172a; }
    .seo-faq > p { margin: 0 0 14px; font-size: 14px; color: #475569; line-height: 1.6; }
    .faq-list { display: flex; flex-direction: column; gap: 8px; }
    .faq-list details { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 14px; background: #f8fafc; }
    .faq-list summary { font-weight: 600; font-size: 14px; color: #1e293b; cursor: pointer; }
    .faq-list details p { margin: 8px 0 0; font-size: 13.5px; color: #475569; line-height: 1.55; }
  `],
})
export class GradeAverageTool {
  readonly presetList = (Object.keys(GRADE_PRESETS) as GradePresetId[]).map((id) => ({
    id,
    label: GRADE_PRESETS[id].label,
  }));

  preset = signal<GradePresetId>('ortaokul');
  private seq = 1;
  courses = signal<CourseRow[]>(this.makeRows('ortaokul'));
  result = computed(() => calculateGradeAverage(this.courses()));

  private makeRows(id: GradePresetId): CourseRow[] {
    return GRADE_PRESETS[id].courses.map((c) => ({
      id: String(this.seq++),
      name: c.name,
      hours: c.hours,
      score: null,
    }));
  }

  loadPreset(id: GradePresetId) {
    this.preset.set(id);
    this.courses.set(this.makeRows(id));
  }

  updateRow(id: string, patch: Partial<CourseRow>) {
    this.courses.update((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  addRow() {
    this.courses.update((list) => [...list, { id: String(this.seq++), name: '', hours: 2, score: null }]);
  }

  removeRow(id: string) {
    this.courses.update((list) => list.filter((c) => c.id !== id));
  }

  clearScores() {
    this.courses.update((list) => list.map((c) => ({ ...c, score: null })));
  }
}

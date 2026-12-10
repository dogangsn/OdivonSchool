import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { EXAMS, ExamId, ORIGINAL_PAPERS, allTests, pastPapers, questionCount } from '../../core/central-exam';
import { CentralExamService } from '../../core/services/central-exam';

/** /yks — TYT, AYT, YDT: biçim, Odivon denemeleri, çıkmış sınavlar (ÖSYM bağlantısı) ve sınav simülasyonu. */
@Component({
  selector: 'app-yks-page',
  imports: [RouterLink, DatePipe],
  template: `
    <div class="container yks">
      <header class="hero">
        <span class="badge">🎓 Lise · Üniversiteye giriş</span>
        <h1>YKS sınav simülasyonu</h1>
        <p>
          TYT, AYT ve YDT’yi gerçek sınavdaki gibi yaşa: aynı süre, aynı test sırası, kitapçık görünümü, cevap kâğıdı, 4 yanlışın 1 doğruyu
          götürdüğü net hesabı, tahmini puan ve başarı sırası.
        </p>
        <div class="cta">
          <a class="btn primary" routerLink="/sinav/tyt/odivon-1">TYT denemesine başla</a>
          <a class="btn outline" [routerLink]="['/sinav', 'tyt', tytYears[0].year]">{{ tytYears[0].year }} TYT’yi optik formla çöz</a>
        </div>
        <p class="member">🔒 Sınavlara girmek ücretsiz üyelik ister. <a routerLink="/kayit">Ücretsiz üye ol</a> · <a routerLink="/giris">Giriş yap</a></p>
      </header>

      <section class="card">
        <h2>Oturumlar</h2>
        <div class="grid3">
          @for (e of exams; track e.id) {
            <div class="sess">
              <h3>{{ e.name }} <small>{{ e.sessions[0].minutes }} dk · {{ count(e.id) }} soru</small></h3>
              <p class="muted">{{ e.long }}</p>
              <ul>
                @for (t of tests(e.id); track t.id) {
                  <li>
                    <span>{{ t.name }}</span><b>{{ t.count }}</b>
                    @if (t.parts) { <em>{{ partsText(t.parts) }}</em> }
                  </li>
                }
              </ul>
            </div>
          }
        </div>
        <p class="muted">
          Her sorunun 5 seçeneği vardır, 4 yanlış 1 doğruyu götürür. TYT puanı 150’nin altında kalırsa SAY, EA, SÖZ ve DİL puanları
          hesaplanmaz. Yerleştirme puanına diploma notunun 0,6 katı (en çok 60) OBP olarak eklenir.
        </p>
      </section>

      <section class="card">
        <h2>Odivon kitapçıklı denemeler</h2>
        <p class="muted">Soruları Odivon yazdı; ÖSYM biçiminde dizildi. Kitapçık ekranda açılır, şıkka dokununca cevap kâğıdına işlenir, sınav bitince her sorunun çözümünü görürsün.</p>
        <div class="papers">
          @for (p of originals; track p.exam + p.id) {
            <a class="paper" [routerLink]="['/sinav', p.exam, p.id]">
              <span class="tag">{{ p.exam.toUpperCase() }}</span>
              <strong>{{ p.title }}</strong>
              <small>{{ p.note }}</small>
            </a>
          }
          <div class="paper soon">
            <span class="tag">AYT · YDT</span>
            <strong>Yeni denemeler hazırlanıyor</strong>
            <small>Şimdilik çıkmış sınavları optik formla çözebilirsin.</small>
          </div>
        </div>
      </section>

      <section class="card">
        <h2>Çıkmış sınavlar</h2>
        <p class="muted">
          ÖSYM soruların telif hakkı ÖSYM’dedir ve izinsiz çoğaltılamaz; bu yüzden soruları sitemize koymuyoruz. Kitapçığı ÖSYM’nin resmî
          sayfasından açarsın, gerçek süreyle çözer, cevaplarını Odivon cevap kâğıdına işaretlersin; netin, puanın ve sıralama tahminin hesaplanır.
        </p>
        <div class="past">
          @for (e of exams; track e.id) {
            <div>
              <h3>{{ e.name }}</h3>
              <div class="years">
                @for (p of past(e.id); track p.year) {
                  <a class="year" [routerLink]="['/sinav', e.id, p.year]">{{ p.year }}</a>
                }
              </div>
            </div>
          }
        </div>
      </section>

      @if (history().length) {
        <section class="card">
          <h2>Son denemelerin</h2>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Deneme</th><th>Tarih</th><th>Net</th><th>Tahmini puan</th></tr></thead>
              <tbody>
                @for (h of history(); track h.at) {
                  <tr>
                    <td><a [routerLink]="['/sinav', h.exam, h.paper]">{{ h.title }}</a></td>
                    <td>{{ h.at | date: 'd MMM y HH:mm' }}</td>
                    <td><strong>{{ h.totalNet }}</strong></td>
                    <td>{{ h.score ?? '—' }} @if (h.scoreLabel) { <small>{{ h.scoreLabel }}</small> }</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      <section class="card tips">
        <h2>Konu konu çalış</h2>
        <div class="tip-grid">
          <a routerLink="/kategoriler" [queryParams]="{ sinif: 12 }">📝 Lise konu testleri</a>
          <a routerLink="/defter-notlari">📒 Defter notları</a>
          <a routerLink="/tekrar">🔁 Akıllı tekrar</a>
          <a routerLink="/simulasyonlar">🧪 Simülasyonlar</a>
          <a routerLink="/kutuphane">📚 MEB ders kitapları</a>
          <a routerLink="/program">🗓️ Çalışma programım</a>
        </div>
      </section>
    </div>
  `,
  styles: `
    .yks { padding: 24px 16px 56px; display: grid; gap: 16px; }
    .hero h1 { margin: 6px 0; }
    .hero p { color: var(--text-muted, #64748b); max-width: 760px; margin: 0 0 14px; line-height: 1.55; }
    .badge { font-size: 0.8rem; font-weight: 700; color: #9f1239; }
    .member { font-size: 0.85rem; color: #64748b; margin: 10px 0 0; }
    .cta { display: flex; gap: 8px; flex-wrap: wrap; }
    .card { padding: 18px; }
    .card h2 { margin: 0 0 10px; font-size: 1.15rem; }
    .muted { color: var(--text-muted, #64748b); font-size: 0.88rem; line-height: 1.5; margin: 0 0 10px; }
    .grid3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 12px; margin-bottom: 10px; }
    .sess { border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; }
    .sess h3 { margin: 0 0 4px; font-size: 1.05rem; }
    .sess h3 small { color: #64748b; font-weight: 600; font-size: 0.78rem; }
    .sess ul { list-style: none; padding: 0; margin: 0; }
    .sess li { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; padding: 5px 0; border-bottom: 1px dashed #e2e8f0; font-size: 0.86rem; }
    .sess li em { grid-column: 1 / -1; font-style: normal; color: #64748b; font-size: 0.75rem; }
    .papers { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; }
    .paper { display: grid; gap: 4px; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; text-decoration: none; color: inherit; border-top: 4px solid #9f1239; }
    .paper:hover { border-color: #9f1239; }
    .paper.soon { border-top-color: #cbd5e1; color: #64748b; }
    .paper small { color: #64748b; }
    .tag { font-size: 0.7rem; font-weight: 800; color: #9f1239; letter-spacing: 0.05em; }
    .past { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
    .past h3 { margin: 0 0 6px; font-size: 1rem; }
    .years { display: flex; flex-wrap: wrap; gap: 6px; }
    .year { padding: 6px 12px; border: 1px solid #e2e8f0; border-radius: 999px; text-decoration: none; font-weight: 700; color: inherit; }
    .year:hover { border-color: #9f1239; color: #9f1239; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    th, td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: left; }
    td small { color: #64748b; display: block; font-size: 0.72rem; }
    .tip-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
    .tip-grid a { padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 10px; text-decoration: none; color: inherit; font-weight: 600; font-size: 0.9rem; }
    .tip-grid a:hover { border-color: #9f1239; }
  `,
})
export class YksPage {
  private svc = inject(CentralExamService);
  readonly exams = [EXAMS.tyt, EXAMS.ayt, EXAMS.ydt];
  readonly originals = ORIGINAL_PAPERS.filter((p) => p.exam !== 'lgs' && p.exam !== 'kpss');
  readonly tytYears = pastPapers('tyt');
  history = signal(this.svc.history().filter((h) => h.exam !== 'lgs' && h.exam !== 'kpss').slice(0, 10));

  tests(id: ExamId) {
    return allTests(EXAMS[id]);
  }

  count(id: ExamId) {
    return questionCount(EXAMS[id]);
  }

  past(id: ExamId) {
    return pastPapers(id);
  }

  partsText(parts: { name: string; count: number }[]) {
    return parts.map((p) => `${p.name} ${p.count}`).join(' · ');
  }
}

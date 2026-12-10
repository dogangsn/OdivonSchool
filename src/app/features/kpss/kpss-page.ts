import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { EXAMS, KPSS_SCORE_LABELS, KpssScoreType, allTests, kpssScores, netOf, pastPapers } from '../../core/central-exam';
import { KPSS_AREAS, KPSS_HIDDEN, KPSS_TOPIC_NAMES, KpssArea } from '../../core/kpss';
import { CentralExamService } from '../../core/services/central-exam';

interface CalcRow {
  id: 'gy' | 'gk';
  name: string;
  correct: number | null;
  wrong: number | null;
}

/** /kpss — KPSS GY-GK: sınav biçimi, konu testleri, deneme, çıkmış sınavlar (ÖSYM bağlantısı + optik form) ve puan hesaplama. */
@Component({
  selector: 'app-kpss-page',
  imports: [RouterLink, DatePipe, FormsModule],
  template: `
    <div class="container kpss">
      <header class="hero">
        <span class="badge">🏛️ KPSS · Genel Yetenek - Genel Kültür</span>
        <h1>KPSS hazırlık</h1>
        <p>
          Konu konu çözümlü testler, havuzdan her seferinde yeni kurulan 120 soruluk KPSS denemesi, ÖSYM çıkmış sınavları için gerçek süreli optik
          form ve P3 / P93 / P94 puan tahmini tek yerde.
        </p>
        <div class="cta">
          <a class="btn primary" routerLink="/deneme">KPSS denemesine başla</a>
          <a class="btn outline" [routerLink]="['/sinav', 'kpss', years[0].year]">{{ years[0].year }} KPSS’yi optik formla çöz</a>
        </div>
        <p class="member">🔒 Deneme ve testler ücretsiz üyelik ister; kayıtta sınıf olarak “KPSS” seç. <a routerLink="/kayit">Ücretsiz üye ol</a> · <a routerLink="/giris">Giriş yap</a></p>
      </header>

      <section class="card">
        <h2>Sınav biçimi</h2>
        <div class="grid2">
          @for (t of tests; track t.id) {
            <div class="sess">
              <h3>{{ t.name }} <small>{{ t.count }} soru</small></h3>
              <ul>
                @for (p of t.parts ?? []; track p.name) {
                  <li><span>{{ p.name }}</span><b>{{ p.count }}</b></li>
                }
              </ul>
            </div>
          }
        </div>
        <ul class="rules">
          @for (r of def.rules; track r) { <li>{{ r }}</li> }
        </ul>
      </section>

      <section class="card">
        <h2>Konu testleri</h2>
        <p class="muted">Her konuda ÖSYM tarzında, çözümlü sorular. Çözdüğün sorular bir sonraki testte önce yenileriyle değişir.</p>
        <div class="areas">
          @for (a of areas; track a.label) {
            <div class="area">
              <h3>{{ a.label }} <small>sınavda {{ a.count }} soru</small></h3>
              @for (id of visible(a); track id) {
                <a [routerLink]="['/test', id]">{{ names[id] }}</a>
              }
            </div>
          }
        </div>
      </section>

      <section class="card">
        <h2>Çıkmış sınavlar</h2>
        <p class="muted">
          ÖSYM soruların telif hakkı ÖSYM’dedir; soruları sitemize koymuyoruz. Kitapçığı ÖSYM’nin resmî sayfasından açarsın, 130 dakikalık gerçek
          süreyle çözer, cevaplarını Odivon cevap kâğıdına işaretlersin; netin ve tahmini P3 / P93 / P94 puanın hesaplanır.
        </p>
        <div class="years">
          @for (p of years; track p.year) {
            <div class="year">
              <strong>{{ p.year }} KPSS Lisans</strong>
              <a class="btn sm primary" [routerLink]="['/sinav', 'kpss', p.year]">Optik formla çöz</a>
              @for (l of p.links; track l.url) {
                <a class="src" [href]="l.url" target="_blank" rel="noopener">ÖSYM kitapçığı ↗</a>
              }
            </div>
          }
        </div>
      </section>

      <section class="card" id="puan">
        <h2>KPSS puan hesaplama</h2>
        <p class="muted">Doğru ve yanlış sayılarını gir; 4 yanlış 1 doğruyu götürür.</p>
        <div class="calc">
          @for (r of calc(); track r.id) {
            <div class="row">
              <span>{{ r.name }}</span>
              <label>Doğru <input type="number" min="0" max="60" [ngModel]="r.correct" (ngModelChange)="set(r.id, 'correct', $event)" /></label>
              <label>Yanlış <input type="number" min="0" max="60" [ngModel]="r.wrong" (ngModelChange)="set(r.id, 'wrong', $event)" /></label>
              <b>{{ net(r) }} net</b>
            </div>
          }
        </div>
        @if (calcError(); as err) {
          <p class="err">{{ err }}</p>
        } @else {
          <div class="score">
            @for (s of scores(); track s.type) {
              <div><small>{{ s.label }}</small><strong>{{ s.score }}</strong></div>
            }
          </div>
        }
        <p class="muted small">
          Tahmindir: ÖSYM puanı o yılki adayların ortalaması ve standart sapmasıyla hesaplar ve formülü yayımlamaz. Ön lisans ve ortaöğretim
          adaylarının ortalaması daha düşük olduğu için aynı net P93 ve P94’te daha yüksek puan getirir.
        </p>
      </section>

      @if (history.length) {
        <section class="card">
          <h2>Son KPSS sınavların</h2>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Sınav</th><th>Tarih</th><th>Net</th><th>Tahmini P3</th></tr></thead>
              <tbody>
                @for (h of history; track h.at) {
                  <tr>
                    <td><a [routerLink]="['/sinav', 'kpss', h.paper]">{{ h.title }}</a></td>
                    <td>{{ h.at | date: 'd MMM y HH:mm' }}</td>
                    <td><strong>{{ h.totalNet }}</strong></td>
                    <td>{{ h.score ?? '—' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      <section class="card tips">
        <h2>Çalışma araçları</h2>
        <div class="tip-grid">
          <a routerLink="/deneme">🏁 KPSS denemesi ve konu analizi</a>
          <a routerLink="/tekrar">🔁 Akıllı tekrar</a>
          <a routerLink="/kategoriler">📝 Tüm KPSS testleri</a>
          <a routerLink="/fiyatlandirma">⭐ Paketler</a>
        </div>
      </section>
    </div>
  `,
  styles: `
    .kpss { padding: 24px 16px 56px; display: grid; gap: 16px; }
    .hero h1 { margin: 6px 0; }
    .hero p { color: var(--text-muted, #64748b); max-width: 760px; margin: 0 0 14px; line-height: 1.55; }
    .badge { font-size: 0.8rem; font-weight: 700; color: #1e40af; }
    .member { font-size: 0.85rem; color: #64748b; margin: 10px 0 0; }
    .cta { display: flex; gap: 8px; flex-wrap: wrap; }
    .card { padding: 18px; }
    .card h2 { margin: 0 0 10px; font-size: 1.15rem; }
    .muted { color: var(--text-muted, #64748b); font-size: 0.88rem; line-height: 1.5; margin: 0 0 10px; }
    .small { font-size: 0.78rem; }
    .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 12px; margin-bottom: 10px; }
    .sess { border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; }
    .sess h3, .area h3 { margin: 0 0 6px; font-size: 1.02rem; }
    .sess h3 small, .area h3 small { color: #64748b; font-weight: 600; font-size: 0.76rem; }
    .sess ul { list-style: none; padding: 0; margin: 0; }
    .sess li { display: flex; justify-content: space-between; padding: 5px 0; border-bottom: 1px dashed #e2e8f0; font-size: 0.88rem; }
    .rules { margin: 0; padding-left: 18px; color: #475569; font-size: 0.86rem; line-height: 1.6; }
    .areas { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }
    .area { display: grid; gap: 6px; align-content: start; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; border-top: 4px solid #1e40af; }
    .area a { text-decoration: none; color: inherit; font-size: 0.9rem; padding: 6px 8px; border-radius: 8px; background: #f8fafc; }
    .area a:hover { background: #eff6ff; color: #1e40af; }
    .years { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; }
    .year { display: grid; gap: 6px; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; }
    .src { font-size: 0.8rem; color: #1e40af; }
    .calc { display: grid; gap: 8px; margin-bottom: 10px; }
    .row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .row > span { min-width: 120px; font-weight: 700; }
    .row label { display: flex; align-items: center; gap: 6px; font-size: 0.86rem; }
    .row input { width: 70px; padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 8px; }
    .score { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 8px; }
    .score div { border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px; display: grid; }
    .score small { color: #64748b; }
    .score strong { font-size: 1.5rem; color: #1e40af; }
    .err { color: #b91c1c; font-size: 0.88rem; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    th, td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; text-align: left; }
    .tip-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
    .tip-grid a { padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 10px; text-decoration: none; color: inherit; font-weight: 600; font-size: 0.9rem; }
    .tip-grid a:hover { border-color: #1e40af; }
  `,
})
export class KpssPage {
  private exams = inject(CentralExamService);
  readonly def = EXAMS.kpss;
  readonly tests = allTests(EXAMS.kpss);
  readonly years = pastPapers('kpss');
  readonly areas: KpssArea[] = Object.values(KPSS_AREAS);
  readonly names = KPSS_TOPIC_NAMES;
  readonly history = this.exams.history('kpss').slice(0, 5);

  calc = signal<CalcRow[]>([
    { id: 'gy', name: 'Genel Yetenek', correct: null, wrong: null },
    { id: 'gk', name: 'Genel Kültür', correct: null, wrong: null },
  ]);

  calcError = computed(() => {
    for (const r of this.calc()) {
      const c = r.correct ?? 0;
      const w = r.wrong ?? 0;
      if (c < 0 || w < 0) return 'Doğru ve yanlış sayısı negatif olamaz.';
      if (c + w > 60) return `${r.name} testinde doğru ile yanlışın toplamı 60’ı geçemez.`;
    }
    return null;
  });

  scores = computed(() => {
    const [gy, gk] = this.calc();
    const s = kpssScores(this.net(gy), this.net(gk));
    return (Object.keys(s) as KpssScoreType[]).map((t) => ({ type: t, label: KPSS_SCORE_LABELS[t], score: s[t] }));
  });

  visible(a: KpssArea): string[] {
    return a.categoryIds.filter((id) => !KPSS_HIDDEN.has(id));
  }

  net(r: CalcRow): number {
    return netOf(Math.max(0, r.correct ?? 0), Math.max(0, r.wrong ?? 0), 4);
  }

  set(id: CalcRow['id'], field: 'correct' | 'wrong', value: number | null) {
    const v = value === null || value === undefined || (value as unknown) === '' ? null : Math.floor(Number(value));
    this.calc.update((rows) => rows.map((r) => (r.id === id ? { ...r, [field]: Number.isFinite(v as number) ? v : null } : r)));
  }
}

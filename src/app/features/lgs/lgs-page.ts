import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LGS_SESSIONS, LGS_SUBJECTS, LGS_YEARS, MAX_WEIGHTED_NET, NEXT_LGS_DATE, WRONG_PER_CORRECT, daysUntil, keyedSubjects } from '../../core/lgs';
import { LgsService } from '../../core/services/lgs';

/** /lgs — LGS hazırlık: sınav biçimi, çıkmış soru kitapçıkları, optik formla çözme. */
@Component({
  selector: 'app-lgs-page',
  imports: [RouterLink],
  template: `
    <div class="container lgs">
      <header class="hero">
        <span class="badge">🎯 8. sınıf · LGS</span>
        <h1>LGS hazırlık</h1>
        <p>
          MEB’in yayımladığı çıkmış soru kitapçıklarını aç, cevaplarını optik forma işaretle; netini, ağırlıklı netini ve
          yanlış yaptığın soruları hemen gör. Sonra eksik konularını haftalık deneme ve çalışma programıyla kapat.
        </p>
        @if (daysLeft !== null) {
          <div class="countdown"><strong>{{ daysLeft }}</strong> gün kaldı</div>
        }
        <div class="cta">
          <a class="btn primary" [routerLink]="['/lgs', years[0].year]">{{ years[0].year }} sorularını çöz</a>
          <a class="btn outline" routerLink="/deneme">Haftalık deneme</a>
          <a class="btn outline" routerLink="/program">Çalışma programım</a>
        </div>
      </header>

      <section class="card">
        <h2>Sınav nasıl?</h2>
        <div class="sessions">
          @for (s of sessions; track s.id) {
            <div class="session">
              <h3>{{ s.name }} <small>{{ s.minutes }} dk</small></h3>
              <ul>
                @for (sub of subjectsOf(s.id); track sub.id) {
                  <li>{{ sub.name }} <span>{{ sub.count }} soru · katsayı {{ sub.weight }}</span></li>
                }
              </ul>
            </div>
          }
        </div>
        <p class="muted">
          Toplam 90 soru. {{ wrongPer }} yanlış 1 doğruyu götürür. Türkçe, Matematik ve Fen Bilimlerinin katsayısı 4, diğer
          derslerin 1’dir; en yüksek ağırlıklı net {{ maxWeighted }}. LGS puanı (100-500) bu netlerden MEB’in standart puan
          hesabıyla bulunur; burada gösterdiğimiz net ve ağırlıklı nettir.
        </p>
      </section>

      <section class="card">
        <h2>Çıkmış sorular</h2>
        <p class="muted">Kitapçıklar MEB’in resmî PDF dosyalarıdır ve yeni sekmede açılır. Optik formu telefonda, kitapçığı bilgisayarda ya da kâğıtta açabilirsin.</p>
        <div class="years">
          @for (y of years; track y.year) {
            <div class="year">
              <div class="y-head">
                <strong>{{ y.year }} LGS</strong>
                @if (keyed()[y.year]; as n) {
                  @if (n === 6) { <span class="ok">Cevap anahtarı hazır</span> } @else { <span class="part">{{ n }}/6 ders anahtarı</span> }
                } @else {
                  <span class="wait">Anahtar yakında</span>
                }
              </div>
              <div class="y-links">
                <a [href]="y.sozelPdf" target="_blank" rel="noopener">📄 Sözel kitapçık</a>
                <a [href]="y.sayisalPdf" target="_blank" rel="noopener">📄 Sayısal kitapçık</a>
                @if (y.announcement) { <a [href]="y.announcement" target="_blank" rel="noopener">MEB duyurusu</a> }
              </div>
              <a class="btn sm primary" [routerLink]="['/lgs', y.year]">Optik formla çöz</a>
            </div>
          }
        </div>
      </section>

      <section class="card tips">
        <h2>Konu konu çalış</h2>
        <div class="tip-grid">
          <a routerLink="/kategoriler" [queryParams]="{ sinif: 8 }">📝 8. sınıf konu testleri</a>
          <a routerLink="/defter-notlari">📒 Defter notları ve mini dersler</a>
          <a routerLink="/tekrar">🔁 Akıllı tekrar</a>
          <a routerLink="/simulasyonlar">🧪 Simülasyonlar</a>
          <a routerLink="/canlandirmalar">🧊 3B canlandırmalar</a>
          <a routerLink="/kutuphane">📚 MEB ders kitapları</a>
        </div>
      </section>
    </div>
  `,
  styles: `
    .lgs { padding: 24px 16px 56px; display: grid; gap: 16px; }
    .hero h1 { margin: 6px 0; }
    .hero p { color: var(--text-muted, #64748b); max-width: 720px; margin: 0 0 14px; line-height: 1.55; }
    .badge { font-size: 0.8rem; font-weight: 700; color: #4f46e5; }
    .countdown { display: inline-block; padding: 8px 14px; border-radius: 12px; background: #eef2ff; color: #3730a3; margin-bottom: 12px; }
    .countdown strong { font-size: 1.4rem; }
    .cta { display: flex; gap: 8px; flex-wrap: wrap; }
    .card { padding: 18px; }
    .card h2 { margin: 0 0 10px; font-size: 1.15rem; }
    .sessions { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
    .session h3 { margin: 0 0 6px; font-size: 1rem; }
    .session h3 small { color: #64748b; font-weight: 600; }
    .session ul { list-style: none; padding: 0; margin: 0; }
    .session li { display: flex; justify-content: space-between; gap: 8px; padding: 5px 0; border-bottom: 1px dashed #e2e8f0; font-size: 0.9rem; }
    .session li span { color: #64748b; white-space: nowrap; }
    .muted { color: var(--text-muted, #64748b); font-size: 0.88rem; line-height: 1.5; }
    .years { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 10px; }
    .year { border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; display: grid; gap: 8px; }
    .y-head { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
    .y-head span { font-size: 0.72rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; }
    .ok { background: #dcfce7; color: #166534; }
    .part { background: #fef9c3; color: #854d0e; }
    .wait { background: #f1f5f9; color: #64748b; }
    .y-links { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 0.85rem; }
    .tip-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
    .tip-grid a { padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 10px; text-decoration: none; color: inherit; font-weight: 600; font-size: 0.9rem; }
    .tip-grid a:hover { border-color: #6366f1; }
  `,
})
export class LgsPage implements OnInit {
  private lgs = inject(LgsService);
  readonly years = LGS_YEARS;
  readonly sessions = LGS_SESSIONS;
  readonly maxWeighted = MAX_WEIGHTED_NET;
  readonly wrongPer = WRONG_PER_CORRECT;
  readonly daysLeft = NEXT_LGS_DATE ? daysUntil(NEXT_LGS_DATE) : null;
  keyed = signal<Record<number, number>>({});

  subjectsOf(session: string) {
    return LGS_SUBJECTS.filter((s) => s.session === session);
  }

  async ngOnInit() {
    const entries = await Promise.all(
      this.years.map(async (y) => [y.year, keyedSubjects(await this.lgs.key(y.year).catch(() => null)).length] as const)
    );
    this.keyed.set(Object.fromEntries(entries));
  }
}

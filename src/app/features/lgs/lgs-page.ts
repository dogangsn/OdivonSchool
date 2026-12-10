import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { LGS_SESSIONS, LGS_SUBJECTS, MAX_WEIGHTED_NET, NEXT_LGS_DATE, WRONG_PER_CORRECT, daysUntil } from '../../core/lgs';
import { EXAMS, ORIGINAL_PAPERS, keyedTests, pastPapers } from '../../core/central-exam';
import { CentralExamService } from '../../core/services/central-exam';

/** /lgs — LGS hazırlık: sınav biçimi, çıkmış soru kitapçıkları, optik formla çözme. */
@Component({
  selector: 'app-lgs-page',
  imports: [RouterLink, DatePipe],
  template: `
    <div class="container lgs">
      <header class="hero">
        <span class="badge">🎯 8. sınıf · LGS</span>
        <h1>LGS hazırlık</h1>
        <p>
          LGS’yi gerçek sınav gibi yaşa: iki oturum, gerçek süre, aradaki 45 dakikalık mola, kitapçık ve optik form. Sınav bitince
          netini, tahmini LGS puanını ve yüzdelik dilimini gör. Çıkmış sınavları MEB’in resmî kitapçığıyla aynı koşullarda çöz.
        </p>
        @if (daysLeft !== null) {
          <div class="countdown"><strong>{{ daysLeft }}</strong> gün kaldı</div>
        }
        <div class="cta">
          <a class="btn primary" routerLink="/sinav/lgs/odivon-1">Kitapçıklı denemeye başla</a>
          <a class="btn outline" [routerLink]="['/sinav', 'lgs', years[0].year]">{{ years[0].year }} LGS’yi gerçek sürede çöz</a>
          <a class="btn outline" routerLink="/deneme/haftalik">Haftalık deneme</a>
          <a class="btn outline" routerLink="/program">Çalışma programım</a>
        </div>
        <p class="member">🔒 Sınavlara girmek ücretsiz üyelik ister. <a routerLink="/kayit">Ücretsiz üye ol</a> · <a routerLink="/giris">Giriş yap</a></p>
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
        <h2>Kitapçıklı deneme</h2>
        <p class="muted">
          Odivon’un LGS biçiminde yazdığı özgün sorular. Kitapçık ekranda açılır; şıkka dokununca optik forma işlenir, şık eleyebilir,
          soruyu sonraya bırakabilirsin. Sınav bitince her sorunun çözümü açılır.
        </p>
        <div class="papers">
          @for (p of originals; track p.id) {
            <a class="paper" [routerLink]="['/sinav', 'lgs', p.id]"><strong>{{ p.title }}</strong><small>{{ p.note }}</small></a>
          }
        </div>
        @if (history.length) {
          <h3 class="hist-h">Son denemelerin</h3>
          <ul class="hist">
            @for (h of history; track h.at) {
              <li>
                <a [routerLink]="['/sinav', 'lgs', h.paper]">{{ h.title }}</a>
                <span>{{ h.at | date: 'd MMM HH:mm' }}</span>
                <span>net <b>{{ h.totalNet }}</b></span>
                @if (h.score) { <span>puan ≈ <b>{{ h.score }}</b></span> }
              </li>
            }
          </ul>
        }
      </section>

      <section class="card">
        <h2>Çıkmış sorular</h2>
        <p class="muted">
          Kitapçıklar MEB’in resmî PDF dosyalarıdır; soruların telif hakkı MEB’dedir, biz soruları kopyalamıyoruz. Simülasyonda kitapçık
          bilgisayarda yan panelde açılır (telefonda yeni sekmede), cevaplarını optik forma işaretlersin, süre gerçek sınavdaki gibi işler.
        </p>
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
                @for (l of y.links; track l.url) { <a [href]="l.url" target="_blank" rel="noopener">📄 {{ l.label }}</a> }
              </div>
              <a class="btn sm primary" [routerLink]="['/sinav', 'lgs', y.year]">Sınav modunda çöz</a>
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
    .member { font-size: 0.85rem; color: #64748b; margin: 10px 0 0; }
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
    .papers { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; }
    .paper { display: grid; gap: 4px; border: 1px solid #e2e8f0; border-top: 4px solid #4f46e5; border-radius: 12px; padding: 12px; text-decoration: none; color: inherit; }
    .paper:hover { border-color: #4f46e5; }
    .paper small { color: #64748b; }
    .hist-h { font-size: 0.95rem; margin: 14px 0 6px; }
    .hist { list-style: none; padding: 0; margin: 0; display: grid; gap: 4px; }
    .hist li { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 0.86rem; padding: 6px 0; border-bottom: 1px dashed #e2e8f0; }
    .hist li span { color: #64748b; }
    .tip-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
    .tip-grid a { padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 10px; text-decoration: none; color: inherit; font-weight: 600; font-size: 0.9rem; }
    .tip-grid a:hover { border-color: #6366f1; }
  `,
})
export class LgsPage implements OnInit {
  private exams = inject(CentralExamService);
  readonly years = pastPapers('lgs');
  readonly originals = ORIGINAL_PAPERS.filter((p) => p.exam === 'lgs');
  readonly history = this.exams.history('lgs').slice(0, 5);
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
      this.years.map(async (y) => [y.year, keyedTests(EXAMS.lgs, await this.exams.key('lgs', y.year).catch(() => null)).length] as const)
    );
    this.keyed.set(Object.fromEntries(entries));
  }
}

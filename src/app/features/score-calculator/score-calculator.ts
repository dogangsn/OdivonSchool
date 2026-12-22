import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  AYT_SUBJECTS,
  KPSS_SUBJECTS,
  LGS_SUBJECTS,
  SubjectInput,
  TYT_SUBJECTS,
  calculateKpss,
  calculateLgs,
  calculateYks,
} from '../../core/score-calculator';

type ExamTab = 'lgs' | 'yks' | 'kpss';

@Component({
  selector: 'app-score-calculator',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="calc-page">
      <header class="calc-hero">
        <span class="pill">Sınav Puan &amp; Sıralama Hesaplayıcı</span>
        <h1>LGS · YKS · KPSS Puan Hesaplama</h1>
        <p>Doğru ve yanlış sayılarını gir; netlerini, ham/yerleştirme puanını ve tahmini yüzdelik dilim veya sıralamanı anında gör.</p>
        <div class="tabs" role="tablist">
          <button type="button" [class.active]="tab() === 'lgs'" (click)="tab.set('lgs')">LGS (8. Sınıf)</button>
          <button type="button" [class.active]="tab() === 'yks'" (click)="tab.set('yks')">YKS (TYT + AYT)</button>
          <button type="button" [class.active]="tab() === 'kpss'" (click)="tab.set('kpss')">KPSS (P3 / P93 / P94)</button>
        </div>
      </header>

      @if (tab() === 'lgs') {
        <section class="calc-grid">
          <div class="card">
            <div class="card-head">
              <h2>LGS Ders Netleri</h2>
              <span class="hint">3 yanlış 1 doğruyu götürür · Toplam 90 soru</span>
            </div>
            <div class="subject-list">
              <div class="subject-row head">
                <span>Ders</span><span>Doğru</span><span>Yanlış</span><span>Net</span>
              </div>
              @for (s of lgsSubjects; track s.id) {
                <div class="subject-row">
                  <label [for]="'c-' + s.id">{{ s.label }} <small>({{ s.max }})</small></label>
                  <input [id]="'c-' + s.id" type="number" min="0" [max]="s.max" [ngModel]="val(s.id, 'correct')" (ngModelChange)="set(s.id, 'correct', $event)" />
                  <input type="number" min="0" [max]="s.max" [ngModel]="val(s.id, 'wrong')" (ngModelChange)="set(s.id, 'wrong', $event)" />
                  <strong class="net">{{ lgs().nets[s.id] }}</strong>
                </div>
              }
            </div>
            <div class="actions">
              <button type="button" class="btn-ghost" (click)="reset()">Temizle</button>
              <a routerLink="/lgs" class="btn-link">LGS Çıkmış Soruları Çöz →</a>
            </div>
          </div>

          <aside class="card result-card">
            <span class="res-label">Tahmini LGS Puanı</span>
            <div class="big-score">{{ lgs().score.toFixed(3) }}</div>
            <div class="res-meta">
              <div><span>Toplam Net</span><strong>{{ lgs().totalNet }} / 90</strong></div>
              <div><span>Tahmini Yüzdelik</span><strong>{{ lgs().percentile }}</strong></div>
            </div>
            <div class="coach-box">
              <div class="coach-head">
                <label for="tLgs">🎯 Hedef LGS Puanım:</label>
                <input id="tLgs" type="number" min="200" max="500" step="5" [ngModel]="targetLgs()" (ngModelChange)="targetLgs.set(+$event || 450)" />
              </div>
              <div class="coach-bar"><div class="coach-fill" [style.width.%]="lgsTargetPct()"></div></div>
              @if (lgs().score >= targetLgs()) {
                <small class="coach-ok">🎉 Hedef puanına ulaştın!</small>
              } @else {
                <small>Hedefe <b>{{ (targetLgs() - lgs().score).toFixed(1) }} puan</b> kaldı (~{{ lgsNeededNets() }} ana ders neti).</small>
              }
            </div>
            <p class="disclaimer">Standart sapmaya göre gerçek MEB sonucunda ±3–6 puan farklılık olabilir.</p>
          </aside>
        </section>
      }

      @if (tab() === 'yks') {
        <section class="calc-grid">
          <div class="card">
            <div class="card-head">
              <h2>TYT &amp; OBP</h2>
              <span class="hint">4 yanlış 1 doğruyu götürür</span>
            </div>
            <div class="obp-bar">
              <label>
                Diploma Notu (50–100)
                <input type="number" min="50" max="100" step="0.5" [ngModel]="diploma()" (ngModelChange)="diploma.set(+$event || 50)" />
              </label>
              <label class="chk">
                <input type="checkbox" [ngModel]="brokenObp()" (ngModelChange)="brokenObp.set(!!$event)" />
                Kırık OBP (geçen yıl yerleştim)
              </label>
              <span class="obp-tag">OBP Katkısı: +{{ yks().obpBonus.toFixed(2) }}</span>
            </div>

            <div class="subject-list">
              <div class="subject-row head"><span>TYT Dersleri</span><span>Doğru</span><span>Yanlış</span><span>Net</span></div>
              @for (s of tytSubjects; track s.id) {
                <div class="subject-row">
                  <label [for]="'c-' + s.id">{{ s.label }} <small>({{ s.max }})</small></label>
                  <input [id]="'c-' + s.id" type="number" min="0" [max]="s.max" [ngModel]="val(s.id, 'correct')" (ngModelChange)="set(s.id, 'correct', $event)" />
                  <input type="number" min="0" [max]="s.max" [ngModel]="val(s.id, 'wrong')" (ngModelChange)="set(s.id, 'wrong', $event)" />
                  <strong class="net">{{ yks().nets[s.id] }}</strong>
                </div>
              }
            </div>

            <h3 class="subhead">AYT Dersleri (isteğe bağlı)</h3>
            <div class="subject-list">
              <div class="subject-row head"><span>AYT Dersleri</span><span>Doğru</span><span>Yanlış</span><span>Net</span></div>
              @for (s of aytSubjects; track s.id) {
                <div class="subject-row">
                  <label [for]="'c-' + s.id">{{ s.label }} <small>({{ s.max }})</small></label>
                  <input [id]="'c-' + s.id" type="number" min="0" [max]="s.max" [ngModel]="val(s.id, 'correct')" (ngModelChange)="set(s.id, 'correct', $event)" />
                  <input type="number" min="0" [max]="s.max" [ngModel]="val(s.id, 'wrong')" (ngModelChange)="set(s.id, 'wrong', $event)" />
                  <strong class="net">{{ yks().nets[s.id] }}</strong>
                </div>
              }
            </div>

            <div class="actions">
              <button type="button" class="btn-ghost" (click)="reset()">Temizle</button>
              <a routerLink="/yks" class="btn-link">YKS Simülasyonuna Git →</a>
            </div>
          </div>

          <aside class="card result-card">
            <span class="res-label">YKS Puan Özeti</span>
            <div class="yks-bands">
              <div class="band">
                <div class="band-head"><strong>TYT</strong><span>Net: {{ yks().tytTotalNet }}</span></div>
                <div class="band-vals">
                  <span>Ham: <b>{{ yks().tyt.ham.toFixed(2) }}</b></span>
                  <span>Yerleştirme: <b>{{ yks().tyt.yerlestirme.toFixed(2) }}</b></span>
                </div>
                <small>Tahmini Sıralama: {{ yks().tyt.rankEstimate }}</small>
              </div>
              <div class="band">
                <div class="band-head"><strong>SAY (Sayısal)</strong><span>AYT Net: {{ yks().aytSayNet }}</span></div>
                <div class="band-vals">
                  <span>Ham: <b>{{ yks().say.ham.toFixed(2) }}</b></span>
                  <span>Yerleştirme: <b>{{ yks().say.yerlestirme.toFixed(2) }}</b></span>
                </div>
                <small>Tahmini Sıralama: {{ yks().say.rankEstimate }}</small>
              </div>
              <div class="band">
                <div class="band-head"><strong>EA (Eşit Ağırlık)</strong><span>AYT Net: {{ yks().aytEaNet }}</span></div>
                <div class="band-vals">
                  <span>Ham: <b>{{ yks().ea.ham.toFixed(2) }}</b></span>
                  <span>Yerleştirme: <b>{{ yks().ea.yerlestirme.toFixed(2) }}</b></span>
                </div>
                <small>Tahmini Sıralama: {{ yks().ea.rankEstimate }}</small>
              </div>
              <div class="band">
                <div class="band-head"><strong>SÖZ (Sözel)</strong><span>AYT Net: {{ yks().aytSozNet }}</span></div>
                <div class="band-vals">
                  <span>Ham: <b>{{ yks().soz.ham.toFixed(2) }}</b></span>
                  <span>Yerleştirme: <b>{{ yks().soz.yerlestirme.toFixed(2) }}</b></span>
                </div>
                <small>Tahmini Sıralama: {{ yks().soz.rankEstimate }}</small>
              </div>
            </div>
            <p class="disclaimer">ÖSYM yıllık standart sapma ve aday sayısına göre sıralamalar yaklaşık aralıktır.</p>
          </aside>
        </section>
      }

      @if (tab() === 'kpss') {
        <section class="calc-grid">
          <div class="card">
            <div class="card-head">
              <h2>KPSS Genel Yetenek &amp; Genel Kültür</h2>
              <span class="hint">4 yanlış 1 doğruyu götürür · Toplam 120 soru</span>
            </div>
            <div class="subject-list">
              <div class="subject-row head"><span>Test</span><span>Doğru</span><span>Yanlış</span><span>Net</span></div>
              @for (s of kpssSubjects; track s.id) {
                <div class="subject-row">
                  <label [for]="'c-' + s.id">{{ s.label }} <small>({{ s.max }})</small></label>
                  <input [id]="'c-' + s.id" type="number" min="0" [max]="s.max" [ngModel]="val(s.id, 'correct')" (ngModelChange)="set(s.id, 'correct', $event)" />
                  <input type="number" min="0" [max]="s.max" [ngModel]="val(s.id, 'wrong')" (ngModelChange)="set(s.id, 'wrong', $event)" />
                  <strong class="net">{{ s.id === 'kpss_gy' ? kpss().gyNet : kpss().gkNet }}</strong>
                </div>
              }
            </div>
            <div class="actions">
              <button type="button" class="btn-ghost" (click)="reset()">Temizle</button>
              <a routerLink="/kpss" class="btn-link">KPSS Hazırlık Sayfasına Git →</a>
            </div>
          </div>

          <aside class="card result-card">
            <span class="res-label">KPSS Puanları (Toplam Net: {{ kpss().totalNet }})</span>
            <div class="yks-bands">
              <div class="band">
                <div class="band-head"><strong>KPSS P3 (Lisans)</strong><b>{{ kpss().p3.toFixed(3) }}</b></div>
              </div>
              <div class="band">
                <div class="band-head"><strong>KPSS P93 (Ön Lisans)</strong><b>{{ kpss().p93.toFixed(3) }}</b></div>
              </div>
              <div class="band">
                <div class="band-head"><strong>KPSS P94 (Ortaöğretim)</strong><b>{{ kpss().p94.toFixed(3) }}</b></div>
              </div>
            </div>
            <p class="disclaimer">KPSS standart sapmasına bağlı olarak gerçek ÖSYM puanında ±1–2 puan fark oluşabilir.</p>
          </aside>
        </section>
      }

      <section class="seo-faq card">
        <h2>LGS, YKS ve KPSS Puan Hesaplama Rehberi</h2>
        <p>
          Bu araçla LGS (8. sınıf), YKS (TYT–AYT ve OBP) ile KPSS (P3, P93, P94) netlerinizi ve tahmini
          puanlarınızı güncel sınav katsayılarına göre ücretsiz hesaplayabilirsiniz.
        </p>
        <div class="faq-list">
          <details open>
            <summary>LGS puanı nasıl hesaplanır? Kaç yanlış bir doğruyu götürür?</summary>
            <p>LGS’de 3 yanlış 1 doğruyu götürür. Türkçe, Matematik ve Fen Bilimleri katsayısı 4; T.C. İnkılap Tarihi, Din Kültürü ve Yabancı Dil katsayısı 1’dir. Toplam 90 soru üzerinden 100 ile 500 arasında puan hesaplanır.</p>
          </details>
          <details>
            <summary>YKS (TYT–AYT) puanında OBP nasıl eklenir?</summary>
            <p>Lise diploma notu 5 ile çarpılarak OBP (250–500) bulunur ve 0,12 katsayısıyla çarpılıp ham puana (en fazla +60 puan) eklenir. Önceki yıl bir programa yerleşen adaylarda kırık OBP nedeniyle katsayı 0,06 olarak uygulanır.</p>
          </details>
          <details>
            <summary>KPSS P3, P93 ve P94 puan türleri kimler içindir?</summary>
            <p>KPSS P3 lisans (4 yıllık üniversite), KPSS P93 ön lisans (2 yıllık MYO) ve KPSS P94 ortaöğretim (lise) mezunları için Genel Yetenek ve Genel Kültür testlerinden hesaplanan puan türleridir.</p>
          </details>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .calc-page { max-width: 1120px; margin: 0 auto; padding: 24px 16px 56px; }
    .calc-hero { text-align: center; margin-bottom: 24px; }
    .pill { display: inline-block; padding: 4px 12px; border-radius: 999px; background: #eef2ff; color: #4338ca; font-size: 13px; font-weight: 600; }
    .calc-hero h1 { margin: 10px 0 8px; font-size: clamp(24px, 4vw, 34px); }
    .calc-hero p { color: #475569; max-width: 640px; margin: 0 auto 18px; }
    .tabs { display: inline-flex; gap: 8px; flex-wrap: wrap; justify-content: center; background: #f1f5f9; padding: 6px; border-radius: 14px; }
    .tabs button { border: 0; background: transparent; padding: 10px 18px; border-radius: 10px; font-weight: 600; color: #475569; cursor: pointer; }
    .tabs button.active { background: #4f46e5; color: #fff; box-shadow: 0 2px 8px rgba(79,70,229,0.25); }
    .calc-grid { display: grid; grid-template-columns: 1.45fr 1fr; gap: 20px; align-items: start; }
    @media (max-width: 860px) { .calc-grid { grid-template-columns: 1fr; } }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 18px; padding: 20px; box-shadow: 0 2px 10px rgba(15,23,42,0.04); }
    .card-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
    .card-head h2 { margin: 0; font-size: 18px; }
    .hint { font-size: 12px; color: #64748b; }
    .subhead { margin: 20px 0 10px; font-size: 15px; color: #334155; }
    .obp-bar { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; background: #f8fafc; padding: 12px; border-radius: 12px; margin-bottom: 14px; font-size: 13px; }
    .obp-bar input[type=number] { width: 78px; margin-left: 6px; padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 8px; }
    .obp-bar .chk { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
    .obp-tag { margin-left: auto; font-weight: 700; color: #4f46e5; }
    .subject-list { display: flex; flex-direction: column; gap: 8px; }
    .subject-row { display: grid; grid-template-columns: 1fr 78px 78px 64px; gap: 8px; align-items: center; }
    .subject-row.head { font-size: 12px; font-weight: 700; color: #64748b; padding-bottom: 4px; border-bottom: 1px solid #e2e8f0; }
    .subject-row label { font-size: 14px; color: #1e293b; }
    .subject-row label small { color: #64748b; }
    .subject-row input { width: 100%; padding: 7px 8px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; text-align: center; }
    .subject-row .net { text-align: right; color: #4338ca; font-variant-numeric: tabular-nums; }
    .actions { display: flex; justify-content: space-between; align-items: center; margin-top: 16px; padding-top: 12px; border-top: 1px solid #f1f5f9; }
    .btn-ghost { border: 1px solid #cbd5e1; background: #fff; padding: 8px 14px; border-radius: 10px; cursor: pointer; font-weight: 600; color: #334155; }
    .btn-link { color: #4f46e5; font-weight: 700; text-decoration: none; font-size: 14px; }
    .result-card { position: sticky; top: 84px; background: linear-gradient(180deg, #fafaff 0%, #fff 100%); border-color: #c7d2fe; }
    .res-label { font-size: 13px; font-weight: 700; color: #4338ca; text-transform: uppercase; letter-spacing: 0.04em; }
    .big-score { font-size: 46px; font-weight: 800; color: #1e1b4b; margin: 6px 0 14px; font-variant-numeric: tabular-nums; }
    .res-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px; }
    .res-meta > div { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px; }
    .res-meta span { display: block; font-size: 12px; color: #64748b; }
    .res-meta strong { font-size: 16px; color: #0f172a; }
    .yks-bands { display: flex; flex-direction: column; gap: 10px; margin: 12px 0; }
    .band { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; }
    .band-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
    .band-vals { display: flex; justify-content: space-between; font-size: 13px; color: #334155; }
    .band small { display: block; margin-top: 4px; color: #4338ca; font-weight: 600; }
    .coach-box { background: #fff; border: 1px solid #c7d2fe; border-radius: 12px; padding: 12px; margin-bottom: 10px; }
    .coach-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; color: #1e1b4b; }
    .coach-head input { width: 76px; padding: 4px 8px; border: 1px solid #cbd5e1; border-radius: 8px; font-weight: 700; text-align: center; }
    .coach-bar { height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden; margin: 8px 0 6px; }
    .coach-fill { height: 100%; background: linear-gradient(90deg, #4f46e5, #10b981); border-radius: 999px; transition: width 0.25s; }
    .coach-box small { font-size: 12px; color: #475569; }
    .coach-ok { color: #059669 !important; font-weight: 700; }
    .disclaimer { font-size: 12px; color: #64748b; margin: 10px 0 0; line-height: 1.45; }
    .seo-faq { margin-top: 28px; }
    .seo-faq h2 { margin: 0 0 10px; font-size: 18px; color: #0f172a; }
    .seo-faq > p { margin: 0 0 14px; font-size: 14px; color: #475569; line-height: 1.6; }
    .faq-list { display: flex; flex-direction: column; gap: 8px; }
    .faq-list details { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 14px; background: #f8fafc; }
    .faq-list summary { font-weight: 600; font-size: 14px; color: #1e293b; cursor: pointer; }
    .faq-list details p { margin: 8px 0 0; font-size: 13.5px; color: #475569; line-height: 1.55; }
  `],
})
export class ScoreCalculatorPage {
  readonly lgsSubjects = LGS_SUBJECTS;
  readonly tytSubjects = TYT_SUBJECTS;
  readonly aytSubjects = AYT_SUBJECTS;
  readonly kpssSubjects = KPSS_SUBJECTS;

  tab = signal<ExamTab>('lgs');
  inputs = signal<Record<string, SubjectInput>>({});
  diploma = signal(85);
  brokenObp = signal(false);
  targetLgs = signal(450);

  lgs = computed(() => calculateLgs(this.inputs()));
  lgsTargetPct = computed(() => Math.min(100, Math.max(0, Math.round((this.lgs().score / Math.max(200, this.targetLgs())) * 100))));
  lgsNeededNets = computed(() => Math.max(1, Math.ceil((this.targetLgs() - this.lgs().score) / 4.2)));
  yks = computed(() => calculateYks(this.inputs(), this.diploma(), this.brokenObp()));
  kpss = computed(() => calculateKpss(this.inputs()));

  val(id: string, field: 'correct' | 'wrong'): number {
    return this.inputs()[id]?.[field] ?? 0;
  }

  set(id: string, field: 'correct' | 'wrong', raw: unknown) {
    const num = Math.max(0, Math.floor(Number(raw) || 0));
    this.inputs.update((cur) => ({
      ...cur,
      [id]: { correct: cur[id]?.correct ?? 0, wrong: cur[id]?.wrong ?? 0, [field]: num },
    }));
  }

  reset() {
    this.inputs.set({});
  }
}

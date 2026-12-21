import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { AnalyticsService } from './analytics';
import { NotebookService } from './notebook';
import { LibraryService } from './library';

export const SITE_URL = 'https://school.odivon.com';
const SITE_NAME = 'OdivonSchool';
const DEFAULT_TITLE = 'OdivonSchool — İlkokul, Ortaokul, Lise ve KPSS Test Platformu';
const DEFAULT_DESCRIPTION =
  'İlkokul, ortaokul, lise ve KPSS düzeyinde MEB müfredatına uygun testler, eğitici oyunlar, defter notları, sınıf araçları ve öğretmen paneli.';

interface PageSeo {
  title: string;
  description?: string;
}

/** Static pages worth showing in search results (exact path → title/description). */
const PAGES: Record<string, PageSeo> = {
  '/': { title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION },
  '/fiyatlandirma': {
    title: 'Paketler ve Fiyatlar',
    description: 'OdivonSchool öğrenci, veli ve öğretmen paketleri: ücretsiz deneme, aylık ve yıllık abonelik seçenekleri.',
  },
  '/kategoriler': {
    title: 'Müfredat ve Testler',
    description: 'İlkokul, ortaokul, lise ve KPSS için sınıf ve derse göre ayrılmış, MEB kazanımlarına uygun online testler.',
  },
  '/oyunlar': {
    title: 'Eğitici Oyunlar',
    description: 'Hız turu, eşleştirme, doğru-yanlış, saat, kesir, sayı doğrusu ve dikkat oyunlarıyla eğlenerek öğren.',
  },
  '/defter-notlari': {
    title: 'Defter Notları',
    description: 'Sınıf ve derse göre MEB temalarının özet defter notları, anahtar kavramlar ve kazanımlar.',
  },
  '/kutuphane': {
    title: 'Akıllı Kütüphane — MEB Ders Kitapları',
    description: 'MEB ders kitaplarını sınıf ve derse göre bul, tarayıcıda oku, kaldığın yerden devam et.',
  },
  '/araclar': {
    title: 'Sınıf Araçları',
    description: 'Öğretmenler için ücretsiz sınıf araçları: şans çarkı, geri sayım, grup oluşturucu, kelime avı, göz jimnastiği.',
  },
  '/araclar/sans-carki': { title: 'Şans Çarkı', description: 'Sınıfta rastgele öğrenci ya da soru seçmek için ücretsiz online şans çarkı.' },
  '/araclar/geri-sayim': { title: 'Sınıf Geri Sayım Sayacı', description: 'Etkinlik ve sınav süresi için tam ekran ücretsiz geri sayım sayacı.' },
  '/araclar/kac-ders-kaldi': { title: 'Kaç Ders Kaldı?', description: 'Dönem sonuna, tatile ya da karne gününe kaç ders ve gün kaldığını hesapla.' },
  '/araclar/rastgele-ogrenci': { title: 'Rastgele Öğrenci Seçici', description: 'Sınıfta söz hakkını adil dağıtan, tekrar etmeyen ücretsiz rastgele öğrenci seçici.' },
  '/araclar/ses-olcer': { title: 'Sınıf Ses Ölçer', description: 'Sınıfın gürültü düzeyini canlı gösteren, sessiz dakikalara yıldız veren ücretsiz ses ölçer.' },
  '/araclar/trafik-isigi': { title: 'Sınıf Trafik Işığı', description: 'Sessiz çalışma, fısıltı ve grup çalışması kurallarını tahtada gösteren trafik ışığı.' },
  '/araclar/beyaz-tahta': { title: 'Online Beyaz Tahta', description: 'Kareli, çizgili zeminli, çok sayfalı ücretsiz online beyaz tahta; resim olarak indir.' },
  '/araclar/grup': { title: 'Grup Oluşturucu', description: 'Sınıf listesinden saniyeler içinde rastgele, dengeli gruplar oluştur.' },
  '/araclar/kelime-avi': { title: 'Kelime Avı Oluşturucu', description: 'Kendi kelimelerinle yazdırılabilir kelime avı (bulmaca) hazırla.' },
  '/araclar/goz-jimnastigi': { title: 'Göz Jimnastiği', description: 'Hızlı okuma ve odaklanma için ekranda göz jimnastiği egzersizleri.' },
  '/araclar/oturma-plani': { title: 'Oturma Planı', description: 'Sınıf oturma planı hazırla: sıraları karıştır, yer değiştir, yazdır.' },
  '/araclar/puan-tablosu': { title: 'Puan Tablosu', description: 'Sınıf içi takım yarışmaları için akıllı tahtada skor tablosu.' },
  '/araclar/zar': { title: 'Zar, Yazı-Tura ve Rastgele Sayı', description: 'Akıllı tahta için sanal zar, yazı-tura ve tekrarsız rastgele sayı çekme.' },
  '/araclar/ders-akisi': { title: 'Ders Akışı', description: 'Dersin adımlarını tahtada göster, süreleriyle adım adım ilerle.' },
  '/araclar/nefes-molasi': { title: 'Nefes Molası', description: 'Öğrenciler için kutu nefesi ve 4-7-8 nefes egzersizi; sınav öncesi sakinleşme.' },
  '/araclar/grafik-hesap-makinesi': {
    title: 'Grafik Hesap Makinesi',
    description: 'Ücretsiz online grafik hesap makinesi: fonksiyon grafiği çiz, kaydırıcılarla parametre değiştir, kök, tepe ve kesişim noktalarını bul.',
  },
  '/araclar/islem-kagidi': { title: 'İşlem Kağıdı Hazırla', description: 'Toplama, çıkarma, çarpma ve bölme alıştırma kağıdı üret, cevap anahtarıyla yazdır.' },
  '/okuma-kurdu': { title: 'Okuma Kurdu', description: 'Okunan kitapları kaydet, okuma alışkanlığı kazan, rozetler topla.' },
  '/evraklar': { title: 'Öğretmen Evrakları', description: 'Yıllık planlar ve öğretmenlerin ihtiyaç duyduğu evraklar tek yerde.' },
  '/okuma': { title: 'Sesli Okuma', description: 'Sınıf düzeyine uygun metinlerle sesli okuma, okuma hızı ve anlama çalışması.' },
  '/okuma/gunun-okumasi': { title: 'Günün Okuması', description: 'Her gün yeni, kısa bir okuma metni ve anlama soruları.' },
  '/minik': {
    title: 'Minik — Okul Öncesi Eğitici Oyunlar (4-6 Yaş)',
    description: 'Okul öncesi çocuklar için sesli, reklamsız eğitici oyunlar: sayma, renkler, şekiller, örüntü, sesler ve çizgi takibi. Günlük süre sınırı ve veli köşesi.',
  },
  '/canlandirmalar': {
    title: '3B Canlandırmalar',
    description: 'Güneş Sistemi, mevsimler, hücre, geometrik cisimler ve atom modelini üç boyutlu, etkileşimli incele.',
  },
  '/osmanli-tarihi': {
    title: 'Osmanlı Tarihi ve Padişahları (1299–1922)',
    description: 'Kuruluş’tan Dağılma’ya Osmanlı İmparatorluğu’nun 5 dönemi, 36 padişahın hayatı, önemli olayları, eserleri, sınav ipuçları ve bilgi yarışması.',
  },
  '/lgs': {
    title: 'LGS Hazırlık ve Çıkmış Sorular',
    description: 'LGS sınav simülasyonu: gerçek süre ve oturumlarla kitapçıklı deneme, çıkmış sorular (2018-2026), optik form, net ve tahmini LGS puanı.',
  },
  '/yks': {
    title: 'YKS Sınav Simülasyonu (TYT, AYT, YDT)',
    description: 'TYT, AYT ve YDT’yi gerçek süre, kitapçık ve cevap kâğıdıyla çöz; net, tahmini puan ve başarı sırası. Çıkmış YKS sınavları için optik form.',
  },
  '/kpss': {
    title: 'KPSS Hazırlık: Konu Testleri, Deneme ve Çıkmış Sorular',
    description: 'KPSS Genel Yetenek ve Genel Kültür konu testleri, 120 soruluk KPSS denemesi, ÖSYM çıkmış sınavları için optik form ve P3, P93, P94 puan hesaplama.',
  },
  '/kvkk': { title: 'KVKK Aydınlatma Metni', description: 'OdivonSchool kişisel verilerin korunması aydınlatma metni: işlenen veriler, amaçlar, aktarım ve haklarınız.' },
  '/gizlilik': { title: 'Gizlilik Politikası', description: 'OdivonSchool web ve mobil uygulama gizlilik politikası: toplanan bilgiler, izinler, çocukların gizliliği.' },
  '/cerez-politikasi': { title: 'Çerez Politikası', description: 'OdivonSchool’da kullanılan çerezler ve analitik çerez tercihinizi değiştirme.' },
  '/hesap-silme': { title: 'Hesap ve Veri Silme', description: 'OdivonSchool hesabınızı ve kişisel verilerinizi silme talebi nasıl yapılır.' },
  '/giris': { title: 'Giriş Yap', description: 'OdivonSchool hesabına giriş yap.' },
  '/kayit': { title: 'Ücretsiz Kayıt Ol', description: 'OdivonSchool’a ücretsiz kayıt ol: öğrenci, veli ve öğretmen hesapları.' },
};

/** Personal, per-session or admin pages: kept out of search results. */
const NOINDEX_PREFIXES = [
  '/panel', '/sinav/', '/ogretmen', '/okul', '/veli', '/deneme', '/program', '/soru-coz', '/test/', '/oyun/', '/canli/', '/duello', '/odev/',
  '/odeme', '/tekrar', '/radar', '/eposta-dogrula', '/hesap-islem', '/defter-notlari/notlarim',
];

/**
 * Per-route <title>, meta description, canonical, Open Graph and robots for
 * the SPA, then the GA page_view (so GA sees the right title).
 */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private doc = inject(DOCUMENT);
  private title = inject(Title);
  private meta = inject(Meta);
  private router = inject(Router);
  private analytics = inject(AnalyticsService);
  private notebook = inject(NotebookService);
  private library = inject(LibraryService);
  private seq = 0;

  init() {
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => void this.update(e.urlAfterRedirects));
  }

  private async update(url: string) {
    const run = ++this.seq;
    const path = normalize(url);
    const noindex = NOINDEX_PREFIXES.some(
      (p) => path === p.replace(/\/$/, '') || path.startsWith(p.endsWith('/') ? p : p + '/'),
    );
    let page: PageSeo | null = PAGES[path] ?? null;
    let notFound = false;

    if (!page && !noindex) {
      page = await this.dynamicPage(path);
      if (run !== this.seq) return; // a newer navigation won
      notFound = !page;
    }

    const title = notFound ? `Sayfa bulunamadı | ${SITE_NAME}` : !page ? DEFAULT_TITLE : page.title === DEFAULT_TITLE ? DEFAULT_TITLE : `${page.title} | ${SITE_NAME}`;
    const description = page?.description ?? DEFAULT_DESCRIPTION;
    const canonical = SITE_URL + (path === '/' ? '/' : path);

    this.title.setTitle(title);
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ name: 'robots', content: noindex || notFound ? 'noindex, nofollow' : 'index, follow' });
    this.meta.updateTag({ property: 'og:title', content: title });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ property: 'og:url', content: canonical });
    this.meta.updateTag({ name: 'twitter:title', content: title });
    this.meta.updateTag({ name: 'twitter:description', content: description });
    this.setCanonical(canonical);

    this.analytics.pageView(title);
  }

  /** Defter notu / kütüphane kitabı pages take their title from the static JSON. */
  private async dynamicPage(path: string): Promise<PageSeo | null> {
    try {
      let m = path.match(/^\/defter-notlari\/([^/]+)$/);
      if (m) {
        const slug = decodeURIComponent(m[1]);
        const n = (await this.notebook.index()).find((x) => x.slug === slug);
        if (!n) return null;
        return {
          title: `${n.title} — ${n.grade}. Sınıf ${n.subject} Defter Notu`,
          description: clip(n.intro || `${n.grade}. sınıf ${n.subject} "${n.title}" teması özet defter notu.`),
        };
      }
      m = path.match(/^\/kutuphane\/(\d+)$/);
      if (m) {
        const b = await this.library.book(Number(m[1]));
        if (!b) return null;
        return { title: b.title, description: `${b.title}: MEB ders kitabını OdivonSchool Akıllı Kütüphane’de oku.` };
      }
      m = path.match(/^\/okuma\/[^/]+$/);
      if (m) return { title: 'Sesli Okuma Metni', description: PAGES['/okuma'].description };
      m = path.match(/^\/osmanli-tarihi\/([^/]+)$/);
      if (m) {
        const slug = decodeURIComponent(m[1]);
        const { getSultanBySlug, getEraById } = await import('../ottoman-history');
        const sultan = getSultanBySlug(slug);
        if (!sultan) return null;
        const era = getEraById(sultan.eraId);
        return {
          title: `${sultan.name} (${sultan.reignLabel}) — ${era.name} · Osmanlı Tarihi`,
          description: clip(`${sultan.order}. Osmanlı padişahı ${sultan.name} (${sultan.epithet}) hayatı, önemli olayları, eserleri ve sınav ipuçları. ${sultan.summary}`),
        };
      }
    } catch {}
    return null;
  }

  private setCanonical(href: string) {
    let link = this.doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = this.doc.createElement('link');
      link.rel = 'canonical';
      this.doc.head.appendChild(link);
    }
    link.href = href;
  }
}

function normalize(url: string): string {
  const p = url.split(/[?#]/)[0] || '/';
  return p.length > 1 ? p.replace(/\/+$/, '') : '/';
}

function clip(s: string, max = 160): string {
  return s.length <= max ? s : s.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
}

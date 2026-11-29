#!/usr/bin/env python3
"""Akıllı Kütüphane: MEB ders kitaplarını kendi sunucumuza alır.

Her kitabın PDF'i MEB'den (tymm.meb.gov.tr / meb.ai) indirilir, sayfaları
WebP resimlerine çevrilir ve <çıktı>/<kitapId>/<sayfa>.webp olarak yazılır.
Okuyucu (/kutuphane/:bookId) bu resimleri sayfa çevirme animasyonuyla
gösterir; öğrenci MEB'e yönlendirilmez, PDF indirmesi gerekmez.

  python3 scripts/kutuphane-sayfalar.py <çıktı-klasörü> [--only 21,22] [--jobs 4]

Daha önce çevrilmiş kitaplar (manifest.json'u olanlar) atlanır, böylece
GitHub Actions önbelleğiyle yalnızca yeni kitaplar işlenir.
Gerekenler: poppler-utils (pdftoppm, pdfinfo), Pillow.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / 'public' / 'kutuphane' / 'kitaplar.json'
# meb.ai kısa bağlantıları kitabı cdn.eba.gov.tr'den verir.
ALLOWED_SUFFIXES = ('.meb.gov.tr', '.eba.gov.tr')
ALLOWED_HOSTS = {'meb.ai'}


def host_ok(host: str | None) -> bool:
    return bool(host) and (host in ALLOWED_HOSTS or host.endswith(ALLOWED_SUFFIXES))
# Sayfa genişliği (piksel). Ekranda ve yakınlaştırmada net, sayfa başına ~100-200 KB.
WIDTH = 1400
QUALITY = 74
UA = 'Mozilla/5.0 (X11; Linux x86_64) OdivonSchool-Kutuphane/1.0'


def download(url: str, dest: Path) -> None:
    # MEB sunucuları ara sıra 500 / SSL kopması veriyor: birkaç kez dene.
    for attempt in range(4):
        try:
            return download_once(url, dest)
        except ValueError:
            raise
        except Exception as err:
            if attempt == 3:
                raise
            print(f'  indirme hatası ({err}), {5 * (attempt + 1)} sn sonra yeniden deneniyor', flush=True)
            time.sleep(5 * (attempt + 1))


def download_once(url: str, dest: Path) -> None:
    host = urllib.parse.urlparse(url).hostname
    if not host_ok(host):
        raise ValueError(f'izin verilmeyen adres: {url}')
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/pdf,*/*'})
    with urllib.request.urlopen(req, timeout=180) as res, open(dest, 'wb') as out:
        final = urllib.parse.urlparse(res.geturl()).hostname
        if not host_ok(final):
            raise ValueError(f'MEB bağlantısı başka bir adrese yönlendirdi: {res.geturl()}')
        shutil.copyfileobj(res, out, 1 << 20)
    with open(dest, 'rb') as f:
        if f.read(5) != b'%PDF-':
            raise ValueError('indirilen dosya PDF değil')


def page_count(pdf: Path) -> int:
    info = subprocess.run(['pdfinfo', str(pdf)], capture_output=True, text=True, check=True).stdout
    for line in info.splitlines():
        if line.startswith('Pages:'):
            return int(line.split()[1])
    raise ValueError('sayfa sayısı okunamadı')


def to_webp(png: Path, dest: Path) -> tuple[int, int]:
    with Image.open(png) as im:
        im = im.convert('RGB')
        im.save(dest, 'WEBP', quality=QUALITY, method=4)
        size = im.size
    png.unlink()
    return size


def render_book(book: dict, out: Path, jobs: int) -> dict:
    book_dir = out / str(book['id'])
    tmp = Path(tempfile.mkdtemp(prefix=f"kitap{book['id']}-"))
    try:
        pdf = tmp / 'kitap.pdf'
        download(book['pdfUrl'], pdf)
        pages = page_count(pdf)
        work = book_dir.with_name(book_dir.name + '.tmp')
        shutil.rmtree(work, ignore_errors=True)
        work.mkdir(parents=True)

        # pdftoppm sayfaları paralel parçalar halinde PNG'ye çizer.
        chunk = max(1, -(-pages // jobs))
        ranges = [(s, min(pages, s + chunk - 1)) for s in range(1, pages + 1, chunk)]

        def draw(r):
            subprocess.run(
                ['pdftoppm', '-png', '-f', str(r[0]), '-l', str(r[1]), '-scale-to-x', str(WIDTH),
                 '-scale-to-y', '-1', str(pdf), str(tmp / 'p')],
                check=True, capture_output=True,
            )

        with ThreadPoolExecutor(jobs) as pool:
            list(pool.map(draw, ranges))

        pngs = {}
        for f in tmp.glob('p-*.png'):
            pngs[int(f.stem.split('-')[-1])] = f
        if len(pngs) != pages:
            raise ValueError(f'{pages} sayfanın {len(pngs)} tanesi çizilebildi')

        with ThreadPoolExecutor(jobs) as pool:
            sizes = list(pool.map(lambda n: to_webp(pngs[n], work / f'{n}.webp'), range(1, pages + 1)))

        w, h = sizes[0]
        manifest = {
            'id': book['id'],
            'title': book['title'],
            'pages': pages,
            'width': w,
            'height': h,
            'ext': 'webp',
            'source': book['pdfUrl'],
        }
        (work / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False))
        shutil.rmtree(book_dir, ignore_errors=True)
        work.rename(book_dir)
        return manifest
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('out')
    ap.add_argument('--only', default='')
    ap.add_argument('--jobs', type=int, default=os.cpu_count() or 2)
    args = ap.parse_args()

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    books = json.loads(CATALOG.read_text())
    only = {int(x) for x in args.only.split(',') if x.strip()}
    if only:
        books = [b for b in books if b['id'] in only]

    done, failed = [], []
    for i, book in enumerate(books, 1):
        tag = f"[{i}/{len(books)}] #{book['id']} {book['title']}"
        if not book.get('pdfUrl'):
            print(f'{tag}: PDF bağlantısı yok, atlandı')
            continue
        if (out / str(book['id']) / 'manifest.json').exists():
            print(f'{tag}: zaten hazır')
            done.append(book['id'])
            continue
        try:
            m = render_book(book, out, args.jobs)
            print(f"{tag}: {m['pages']} sayfa hazır", flush=True)
            done.append(book['id'])
        except Exception as err:  # bir kitap bozuksa diğerleri yine işlensin
            print(f'{tag}: HATA {err}', file=sys.stderr, flush=True)
            failed.append(book['id'])

    # Okuyucu hangi kitapların hazır olduğunu buradan öğrenir.
    index = {}
    for d in out.iterdir():
        mf = d / 'manifest.json'
        if d.is_dir() and mf.exists():
            m = json.loads(mf.read_text())
            index[str(m['id'])] = {'pages': m['pages'], 'width': m['width'], 'height': m['height'], 'ext': m['ext']}
    (out / 'index.json').write_text(json.dumps(index, sort_keys=True))
    print(f'Hazır: {len(index)} kitap. Bu çalıştırmada hata: {failed or "yok"}')
    # Hiç kitap hazırlanamadıysa (MEB erişilemedi vb.) iş başarısız sayılsın.
    return 1 if not index else 0


if __name__ == '__main__':
    sys.exit(main())

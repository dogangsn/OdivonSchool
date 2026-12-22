#!/usr/bin/env node
/**
 * 36 Osmanlı padişahının kamu malı (public domain) tarihî portrelerini
 * Türkçe Vikipedi REST API'sinden indirip `public/osmanli/<slug>.jpg` olarak kaydeder.
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const OUT_DIR = path.join(__dirname, '..', 'public', 'osmanli');
fs.mkdirSync(OUT_DIR, { recursive: true });

const SULTAN_WIKI = [
  ['osman-gazi', 'I._Osman'],
  ['orhan-gazi', 'Orhan_Gazi'],
  ['birinci-murad', 'I._Murad'],
  ['yildirim-bayezid', 'I._Bayezid'],
  ['celebi-mehmed', 'I._Mehmed'],
  ['ikinci-murad', 'II._Murad'],
  ['fatih-sultan-mehmed', 'II._Mehmed'],
  ['ikinci-bayezid', 'II._Bayezid'],
  ['yavuz-sultan-selim', 'I._Selim'],
  ['kanuni-sultan-suleyman', 'I._Süleyman'],
  ['ikinci-selim', 'II._Selim'],
  ['ucuncu-murad', 'III._Murad'],
  ['ucuncu-mehmed', 'III._Mehmed'],
  ['birinci-ahmed', 'I._Ahmed'],
  ['birinci-mustafa', 'I._Mustafa'],
  ['genc-osman', 'II._Osman'],
  ['dorduncu-murad', 'IV._Murad'],
  ['sultan-ibrahim', 'İbrahim_(Osmanlı_padişahı)'],
  ['dorduncu-mehmed', 'IV._Mehmed'],
  ['ikinci-suleyman', 'II._Süleyman'],
  ['ikinci-ahmed', 'II._Ahmed'],
  ['ikinci-mustafa', 'II._Mustafa'],
  ['ucuncu-ahmed', 'III._Ahmed'],
  ['birinci-mahmud', 'I._Mahmud'],
  ['ucuncu-osman', 'III._Osman'],
  ['ucuncu-mustafa', 'III._Mustafa'],
  ['birinci-abdulhamid', 'I._Abdülhamid'],
  ['ucuncu-selim', 'III._Selim'],
  ['dorduncu-mustafa', 'IV._Mustafa'],
  ['ikinci-mahmud', 'II._Mahmud'],
  ['abdulmecid', 'Abdülmecid'],
  ['abdulaziz', 'Abdülaziz'],
  ['besinci-murad', 'V._Murad'],
  ['ikinci-abdulhamid', 'II._Abdülhamid'],
  ['besinci-mehmed-resad', 'V._Mehmed'],
  ['altinci-mehmed-vahdeddin', 'VI._Mehmed'],
];

const UA = 'OdivonSchoolEducationalApp/1.0 (https://school.odivon.com; info@odivon.com)';

function fetchUrl(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('Too many redirects'));
    https
      .get(url, { headers: { 'User-Agent': UA, Accept: '*/*' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          const next = res.headers.location.startsWith('http')
            ? res.headers.location
            : new URL(res.headers.location, url).href;
          res.resume();
          return resolve(fetchUrl(next, redirects + 1));
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          if (res.statusCode >= 200 && res.statusCode < 300) resolve({ buf, contentType: res.headers['content-type'] || '' });
          else reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        });
      })
      .on('error', reject);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  let ok = 0;
  const failed = [];
  for (const [slug, title] of SULTAN_WIKI) {
    const dest = path.join(OUT_DIR, `${slug}.jpg`);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 2000) {
      ok++;
      continue;
    }
    try {
      const apiUrl = `https://tr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
      const { buf } = await fetchUrl(apiUrl);
      const data = JSON.parse(buf.toString('utf8'));
      const thumb = data.thumbnail?.source || data.originalimage?.source;
      if (!thumb) throw new Error('No thumbnail');
      const img = await fetchUrl(thumb);
      if (img.buf.length < 1500) throw new Error('Image too small');
      fs.writeFileSync(dest, img.buf);
      ok++;
      console.log(`[ok] ${slug} (${Math.round(img.buf.length / 1024)} KB)`);
      await sleep(250);
    } catch (err) {
      failed.push([slug, title, err.message]);
      console.error(`[fail] ${slug}: ${err.message}`);
    }
  }
  console.log(`\nSonuç: ${ok}/${SULTAN_WIKI.length} portre indirildi.`);
  if (failed.length) {
    console.error('Başarısız:', failed);
    process.exit(1);
  }
}

main();

import { supportHiddenOn } from './support-chat';

describe('supportHiddenOn', () => {
  it('shows the bubble on ordinary pages', () => {
    for (const url of ['/', '/fiyatlandirma', '/kategoriler', '/ogretmen', '/okul', '/kvkk?x=1', '/okuma']) {
      expect(supportHiddenOn(url)).withContext(url).toBeFalse();
    }
  });
  it('hides it during tests, games, exams, live lessons and full-screen tools', () => {
    for (const url of ['/test/abc', '/oyun/hiz/1', '/oyunlar/macera-adasi', '/minik', '/minik/renk', '/sinav/lgs/2024',
      '/canli/c/s', '/ogretmen/sunum/x/sun', '/araclar/beyaz-tahta', '/duello/c/d', '/konu/kesir']) {
      expect(supportHiddenOn(url)).withContext(url).toBeTrue();
    }
  });
});

import assert from 'node:assert/strict';
import { TENEFFUS_GAMES } from '../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer } from '../../src/app/models/teneffus/engine';
import type { BattleshipView, DrawGuessView, IsimSehirView, MemoryVsView, RpsView, TabuView } from '../../src/app/models/teneffus/games';
import { getEngine } from '../src/teneffus/registry';
import { issueGuestToken, verifyGuestToken } from '../src/teneffus/auth';
import { hasProfanity } from '../src/teneffus/wordFilter';
import { checkTdkWord, clearTdkMemoryCache, validateTeneffusActionWords } from '../src/teneffus/tdkValidator';
import type { Env } from '../src/env';

const p1: EnginePlayer = { uid: 'u1', name: 'Ali', isBot: false, team: 'A' };
const p2: EnginePlayer = { uid: 'u2', name: 'Ayşe', isBot: false, team: 'B' };
const ctx: EngineContext = { gradeBand: 'ortaokul', classroomMode: false, hostUid: 'u1', hostPlays: true };

async function run() {
  const now = 1_700_000_000_000;

  // 1. Katalogdaki 25 oyunun hepsi registry'de kayıtlı olmalı
  assert.equal(TENEFFUS_GAMES.length, 25);
  for (const g of TENEFFUS_GAMES) {
    assert.ok(getEngine(g.id), `Engine missing for ${g.id}`);
  }

  // 2. Hibrit misafir token + TENEFFUS_REQUIRE_AUTH bayrağı
  const envOpen = { FIREBASE_PROJECT_ID: 'test', TENEFFUS_REQUIRE_AUTH: 'false' } as Env;
  const envClosed = { FIREBASE_PROJECT_ID: 'test', TENEFFUS_REQUIRE_AUTH: 'true' } as Env;
  const issued = await issueGuestToken(envOpen, 'Zeki Kartal');
  assert.ok(issued.uid.startsWith('guest_'));
  const verified = await verifyGuestToken(issued.guestToken, envOpen);
  assert.equal(verified?.uid, issued.uid);
  assert.equal(verified?.name, 'Zeki Kartal');
  const blocked = await verifyGuestToken(issued.guestToken, envClosed);
  assert.equal(blocked, null, 'TENEFFUS_REQUIRE_AUTH=true iken misafir reddedilmeli');

  // 3. XOX: kazanma kontrolü
  {
    const eng = getEngine('xox');
    let st = eng.createInitialState([p1, p2], { size: 3, maxRounds: 1, turnSec: 15 }, now, ctx);
    for (const [uid, cell] of [
      ['u1', 0],
      ['u2', 3],
      ['u1', 1],
      ['u2', 4],
      ['u1', 2],
    ] as const) {
      const r = eng.applyAction(st, uid, { kind: 'place', cell }, now, ctx);
      assert.equal(r.ok, true);
      st = r.state;
    }
    const res = eng.getResult(st);
    assert.deepEqual(res?.winnerUids, ['u1']);
  }

  // 4. SOS: SOS yapan ekstra hamle hakkı alır
  {
    const eng = getEngine('sos');
    let st = eng.createInitialState([p1, p2], eng.defaultConfig(), now, ctx);
    st = eng.applyAction(st, 'u1', { kind: 'place', cell: 0, letter: 'S' }, now, ctx).state;
    st = eng.applyAction(st, 'u2', { kind: 'place', cell: 1, letter: 'O' }, now, ctx).state;
    const r3 = eng.applyAction(st, 'u1', { kind: 'place', cell: 2, letter: 'S' }, now, ctx);
    assert.equal(r3.ok, true);
    const v = eng.projectState(r3.state, 'u1', 'player') as { scores: [number, number]; turnIdx: 0 | 1 };
    assert.equal(v.scores[0], 1);
    assert.equal(v.turnIdx, 0, 'SOS yapan oyuncu tekrar oynamalı');
  }

  // 5. Amiral Battı: gizli bilgi koruması (rakibin batmamış gemileri sızmaz)
  {
    const eng = getEngine('battleship');
    let st = eng.createInitialState([p1, p2], eng.defaultConfig(), now, ctx);
    st = eng.applyAction(st, 'u1', { kind: 'auto_place' }, now, ctx).state;
    st = eng.applyAction(st, 'u2', { kind: 'auto_place' }, now, ctx).state;
    const v1 = eng.projectState(st, 'u1', 'player') as BattleshipView;
    assert.equal(v1.phase, 'battle');
    assert.equal(v1.myShips.length, 4);
    assert.equal(v1.enemySunkShips.length, 0, 'Rakibin batmamış gemileri görünmemeli');
  }

  // 6. İsim/Şehir/Hayvan: yazma fazında cevap gizli, oylamada Türkçe normalize puanlama
  {
    const eng = getEngine('isim_sehir');
    let st = eng.createInitialState([p1, p2], { maxRounds: 1, writeSec: 60, voteSec: 15, categories: ['İsim', 'Şehir', 'Hayvan'] }, now, ctx);
    const vStart = eng.projectState(st, 'u1', 'player') as IsimSehirView;
    const L = vStart.letter;
    st = eng.applyAction(st, 'u1', { kind: 'finish', answers: { İsim: `${L}li`, Şehir: `${L}nkara`, Hayvan: `${L}slan` } }, now, ctx).state;
    const vDuring = eng.projectState(st, 'u2', 'player') as IsimSehirView;
    assert.equal(vDuring.rows.length, 0, 'Yazma fazında rakip cevapları gizli olmalı');
    st = eng.applyAction(st, 'u2', { kind: 'finish', answers: { İsim: `${L}li`, Şehir: `${L}ntalya`, Hayvan: `${L}yvan` } }, now, ctx).state;
    const vVote = eng.projectState(st, 'u1', 'player') as IsimSehirView;
    assert.equal(vVote.phase, 'voting');
    assert.equal(vVote.rows[0].points['İsim'], 5, 'Aynı cevap 5 puan');
    assert.equal(vVote.rows[0].points['Şehir'], 10, 'Benzersiz cevap 10 puan');
  }

  // 7. Tabu: kart sadece anlatıcı ve kontrolöre görünür
  {
    const eng = getEngine('tabu');
    let st = eng.createInitialState([p1, p2], eng.defaultConfig(), now, ctx);
    st = eng.applyAction(st, 'u1', { kind: 'begin_turn' }, now, ctx).state;
    const vNarr = eng.projectState(st, 'u1', 'player') as TabuView;
    const vBoard = eng.projectState(st, 'host_board', 'board') as TabuView;
    assert.ok(vNarr.card, 'Anlatıcı kartı görmeli');
    assert.equal(vBoard.card, null, 'Akıllı tahta / tahminci yasaklı kartı görmemeli');
  }

  // 8. Connect4, Hangman, WordChain, RPS, MemoryVs, DrawGuess smoke & privacy checks
  {
    const c4 = getEngine('connect4');
    let st = c4.createInitialState([p1, p2], c4.defaultConfig(), now, ctx);
    assert.equal(c4.applyAction(st, 'u1', { kind: 'drop', col: 3 }, now, ctx).ok, true);

    const hm = getEngine('hangman');
    const hst = hm.createInitialState([p1, p2], hm.defaultConfig(), now, ctx);
    assert.equal(hm.applyAction(hst, 'u1', { kind: 'letter', ch: 'A' }, now, ctx).ok, true);

    const wc = getEngine('word_chain');
    const wst = wc.createInitialState([p1, p2], wc.defaultConfig(), now, ctx);
    const wv = wc.projectState(wst, 'u1', 'player') as { requiredLetter: string };
    assert.equal(wc.applyAction(wst, 'u1', { kind: 'word', text: `${wv.requiredLetter}kademi` }, now, ctx).ok, true);

    const rps = getEngine('rps');
    let rst = rps.createInitialState([p1, p2], rps.defaultConfig(), now, ctx);
    rst = rps.applyAction(rst, 'u1', { kind: 'choose', choice: 'rock' }, now, ctx).state;
    const rv2 = rps.projectState(rst, 'u2', 'player') as RpsView;
    assert.equal(rv2.myChoice, null, 'u2, u1 seçimini görememeli');

    const mem = getEngine('memory_vs');
    const mst = mem.createInitialState([p1, p2], mem.defaultConfig(), now, ctx);
    const mv = mem.projectState(mst, 'u1', 'player') as MemoryVsView;
    assert.ok(mv.cards.every((c) => c.emoji === null), 'Kapalı kartların emojisi gizli olmalı');

    const dg = getEngine('draw_guess');
    let dst = dg.createInitialState([p1, p2], dg.defaultConfig(), now, ctx);
    dst = dg.applyAction(dst, 'u1', { kind: 'pick_word', index: 0 }, now, ctx).state;
    const dv1 = dg.projectState(dst, 'u1', 'player') as DrawGuessView;
    const dv2 = dg.projectState(dst, 'u2', 'player') as DrawGuessView;
    assert.ok(dv1.word, 'Çizer kelimeyi görmeli');
    assert.equal(dv2.word, null, 'Tahminci kelimeyi görmemeli');
  }

  // 9. Yeni 14 oyun: Mangala, Dots&Boxes, Mastermind, Reversi, Wordle, Boggle, Anagram, Codenames, Spyfall, TurkeyMap, Trivia, Reaction, Stroop, TargetNum
  {
    const p3: EnginePlayer = { uid: 'u3', name: 'Mehmet', isBot: false, team: 'A' };

    const mg = getEngine('mangala');
    const mst = mg.createInitialState([p1, p2], mg.defaultConfig(), now, ctx);
    assert.equal(mg.applyAction(mst, 'u1', { kind: 'sow', pit: 2 }, now, ctx).ok, true);

    const db = getEngine('dots_boxes');
    const dbst = db.createInitialState([p1, p2], db.defaultConfig(), now, ctx);
    assert.equal(db.applyAction(dbst, 'u1', { kind: 'edge', orient: 'h', index: 0 }, now, ctx).ok, true);

    const mm = getEngine('mastermind');
    const mmst = mm.createInitialState([p1, p2], mm.defaultConfig(), now, ctx);
    assert.equal(mm.applyAction(mmst, 'u1', { kind: 'guess', code: '1234' }, now, ctx).ok, true);

    const rv = getEngine('reversi');
    const rvst = rv.createInitialState([p1, p2], rv.defaultConfig(), now, ctx);
    const rvView = rv.projectState(rvst, 'u1', 'player') as { validMoves: number[] };
    assert.ok(rvView.validMoves.length > 0);
    assert.equal(rv.applyAction(rvst, 'u1', { kind: 'place', cell: rvView.validMoves[0] }, now, ctx).ok, true);

    const wl = getEngine('wordle_vs');
    const wlst = wl.createInitialState([p1, p2], wl.defaultConfig(), now, ctx);
    assert.equal(wl.applyAction(wlst, 'u1', { kind: 'guess', word: 'KALEM' }, now, ctx).ok, true);

    const bg = getEngine('boggle');
    const bgst = bg.createInitialState([p1, p2], bg.defaultConfig(), now, ctx);
    assert.ok(bg.projectState(bgst, 'u1', 'player'));

    const an = getEngine('anagram');
    const anst = an.createInitialState([p1, p2], an.defaultConfig(), now, ctx);
    assert.ok(an.projectState(anst, 'u1', 'player'));

    const cn = getEngine('codenames');
    const cnst = cn.createInitialState([p1, p2, p3], cn.defaultConfig(), now, ctx);
    const cnSpy = cn.projectState(cnst, 'u1', 'player') as { cards: { color: string | null }[] };
    const cnOp = cn.projectState(cnst, 'u3', 'player') as { cards: { color: string | null }[] };
    assert.ok(cnSpy.cards.every((c) => c.color !== null), 'Kaptan renkleri görmeli');
    assert.ok(cnOp.cards.every((c) => c.color === null), 'Tahminci kapalı kart renklerini görmemeli');

    const sf = getEngine('spyfall');
    const sfst = sf.createInitialState([p1, p2, p3], sf.defaultConfig(), now, ctx);
    const sfViews = [p1, p2, p3].map((p) => sf.projectState(sfst, p.uid, 'player') as { isSpy: boolean; myLocation: string | null });
    assert.equal(sfViews.filter((v) => v.isSpy).length, 1, 'Tam 1 casus olmalı');
    assert.equal(sfViews.find((v) => v.isSpy)?.myLocation, null, 'Casus mekânı görmemeli');

    const tm = getEngine('turkey_map');
    const tmst = tm.createInitialState([p1, p2], tm.defaultConfig(), now, ctx);
    assert.equal(tm.applyAction(tmst, 'u1', { kind: 'pin', x: 0.39, y: 0.38 }, now, ctx).ok, true);

    const tr = getEngine('trivia_tf');
    const trst = tr.createInitialState([p1, p2], tr.defaultConfig(), now, ctx);
    assert.equal(tr.applyAction(trst, 'u1', { kind: 'answer', value: true }, now, ctx).ok, true);

    const rx = getEngine('reaction');
    const rxst = rx.createInitialState([p1, p2], rx.defaultConfig(), now, ctx);
    assert.equal(rx.applyAction(rxst, 'u1', { kind: 'tap' }, now, ctx).ok, true);

    const st = getEngine('stroop');
    const stst = st.createInitialState([p1, p2], st.defaultConfig(), now, ctx);
    assert.equal(st.applyAction(stst, 'u1', { kind: 'pick', colorId: 'red' }, now, ctx).ok, true);

    const tn = getEngine('target_num');
    const tnst = tn.createInitialState([p1, p2], tn.defaultConfig(), now, ctx);
    const tnView = tn.projectState(tnst, 'u1', 'player') as { numbers: number[] };
    assert.equal(tn.applyAction(tnst, 'u1', { kind: 'submit', expr: `${tnView.numbers[0]} + ${tnView.numbers[1]}` }, now, ctx).ok, true);
  }

  // 10. Gelişmiş argo/küfür gizleme filtresi + 3 katmanlı TDK doğrulama & argo etiketi engeli
  {
    assert.equal(hasProfanity('a.m.k'), true, 'Noktalama ile gizlenmiş küfür engellenmeli');
    assert.equal(hasProfanity('s1kt1r'), true, 'Rakamla gizlenmiş küfür engellenmeli');
    assert.equal(hasProfanity('saaalaaak'), true, 'Harf tekrarlı hakaret engellenmeli');
    assert.equal(hasProfanity('Malatya'), false, 'Malatya yanlış pozitif olmamalı');
    assert.equal(hasProfanity('kalem'), false, 'Normal kelime geçmeli');

    clearTdkMemoryCache();
    let fetchCalls = 0;
    const mockFetch: typeof fetch = (async (input: RequestInfo | URL) => {
      fetchCalls += 1;
      const u = String(input);
      if (u.includes('papatyalar')) {
        return new Response(JSON.stringify([{ anlamlarListe: [{ anlam: 'Bir çiçek türü', ozelliklerListe: [{ tam_adi: 'isim' }] }] }]), { status: 200 });
      }
      if (u.includes('argotesti')) {
        return new Response(JSON.stringify([{ anlamlarListe: [{ anlam: 'Argo söz', ozelliklerListe: [{ tam_adi: 'argo' }] }] }]), { status: 200 });
      }
      if (u.includes('zamanasimi')) {
        throw new Error('AbortError');
      }
      return new Response(JSON.stringify({ error: 'Sonuç bulunamadı' }), { status: 200 });
    }) as typeof fetch;

    // Yerel çekirdek sözlük: 0 ağ çağrısı
    const rLocal = await checkTdkWord('kalem', mockFetch);
    assert.equal(rLocal.valid, true);
    assert.equal(rLocal.source, 'local');
    assert.equal(fetchCalls, 0);

    // Canlı TDK geçerli kelime + L1 bellek önbelleği (2. çağrıda fetch artmaz)
    const rTdk1 = await checkTdkWord('papatyalar', mockFetch);
    assert.equal(rTdk1.valid, true);
    assert.equal(rTdk1.source, 'tdk');
    const rTdk2 = await checkTdkWord('papatyalar', mockFetch);
    assert.equal(rTdk2.valid, true);
    assert.equal(rTdk2.source, 'memory');
    assert.equal(fetchCalls, 1);

    // TDK'da 'argo' etiketli kelime engellenir
    const rArgo = await checkTdkWord('argotesti', mockFetch);
    assert.equal(rArgo.valid, false);
    assert.equal(rArgo.reason, 'tdk_argo');

    // TDK'da olmayan uydurma kelime engellenir
    const rFake = await checkTdkWord('akxzm', mockFetch);
    assert.equal(rFake.valid, false);
    assert.equal(rFake.reason, 'not_in_tdk');

    // TDK zaman aşımı olursa senkronu kilitlemeden güvenli fallback döner
    const rFallback = await checkTdkWord('zamanasimi', mockFetch);
    assert.equal(rFallback.valid, true);
    assert.equal(rFallback.reason, 'tdk_unavailable');

    // Oyun aksiyonu entegrasyonu (Kelime Zinciri uydurma kelime reddi)
    const errMsg = await validateTeneffusActionWords('word_chain', { kind: 'word', text: 'akxzm' }, mockFetch);
    assert.ok(errMsg && errMsg.includes('TDK'), 'Kelime Zinciri uydurma kelimeyi TDK ile reddetmeli');
  }

  console.log('✓ teneffus.test.ts: 25 oyun motoru + TDK/argo doğrulama + gizli bilgi + hibrit kimlik testleri geçti');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

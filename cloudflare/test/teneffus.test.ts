import assert from 'node:assert/strict';
import { TENEFFUS_GAMES } from '../../src/app/models/teneffus/catalog';
import type { EngineContext, EnginePlayer } from '../../src/app/models/teneffus/engine';
import type { BattleshipView, DrawGuessView, IsimSehirView, MemoryVsView, RpsView, TabuView } from '../../src/app/models/teneffus/games';
import { getEngine } from '../src/teneffus/registry';
import { issueGuestToken, verifyGuestToken } from '../src/teneffus/auth';
import type { Env } from '../src/env';

const p1: EnginePlayer = { uid: 'u1', name: 'Ali', isBot: false, team: 'A' };
const p2: EnginePlayer = { uid: 'u2', name: 'Ayşe', isBot: false, team: 'B' };
const ctx: EngineContext = { gradeBand: 'ortaokul', classroomMode: false, hostUid: 'u1', hostPlays: true };

async function run() {
  const now = 1_700_000_000_000;

  // 1. Katalogdaki 11 oyunun hepsi registry'de kayıtlı olmalı
  assert.equal(TENEFFUS_GAMES.length, 11);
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

  console.log('✓ teneffus.test.ts: 11 oyun motoru + gizli bilgi + hibrit kimlik testleri geçti');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

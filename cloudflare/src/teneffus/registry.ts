import type { TeneffusGameId } from '../../../src/app/models/teneffus/catalog';
import type { TeneffusGameEngine } from '../../../src/app/models/teneffus/engine';
import { xoxEngine } from './engines/xox';
import { sosEngine } from './engines/sos';
import { battleshipEngine } from './engines/battleship';
import { isimSehirEngine } from './engines/isimSehir';
import { tabuEngine } from './engines/tabu';
import { connect4Engine } from './engines/connect4';
import { hangmanEngine } from './engines/hangman';
import { wordChainEngine } from './engines/wordChain';
import { rpsEngine } from './engines/rps';
import { memoryVsEngine } from './engines/memoryVs';
import { drawGuessEngine } from './engines/drawGuess';
import { mangalaEngine } from './engines/mangala';
import { dotsBoxesEngine } from './engines/dotsBoxes';
import { mastermindEngine } from './engines/mastermind';
import { reversiEngine } from './engines/reversi';
import { wordleVsEngine } from './engines/wordleVs';
import { boggleEngine } from './engines/boggle';
import { anagramEngine } from './engines/anagram';
import { codenamesEngine } from './engines/codenames';
import { spyfallEngine } from './engines/spyfall';
import { turkeyMapEngine } from './engines/turkeyMap';
import { triviaTfEngine } from './engines/triviaTf';
import { reactionEngine } from './engines/reaction';
import { stroopEngine } from './engines/stroop';
import { targetNumEngine } from './engines/targetNum';

export const TENEFFUS_ENGINES: Record<TeneffusGameId, TeneffusGameEngine<any, any, any>> = {
  xox: xoxEngine,
  sos: sosEngine,
  battleship: battleshipEngine,
  isim_sehir: isimSehirEngine,
  tabu: tabuEngine,
  connect4: connect4Engine,
  hangman: hangmanEngine,
  word_chain: wordChainEngine,
  rps: rpsEngine,
  memory_vs: memoryVsEngine,
  draw_guess: drawGuessEngine,
  mangala: mangalaEngine,
  dots_boxes: dotsBoxesEngine,
  mastermind: mastermindEngine,
  reversi: reversiEngine,
  wordle_vs: wordleVsEngine,
  boggle: boggleEngine,
  anagram: anagramEngine,
  codenames: codenamesEngine,
  spyfall: spyfallEngine,
  turkey_map: turkeyMapEngine,
  trivia_tf: triviaTfEngine,
  reaction: reactionEngine,
  stroop: stroopEngine,
  target_num: targetNumEngine,
};

export function getEngine(gameId: TeneffusGameId): TeneffusGameEngine<any, any, any> {
  return TENEFFUS_ENGINES[gameId];
}

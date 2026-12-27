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
};

export function getEngine(gameId: TeneffusGameId): TeneffusGameEngine<any, any, any> {
  return TENEFFUS_ENGINES[gameId];
}

// node tests/econ-wire/creative.mjs : creative-mode money never reaches a normal save.
//  1. coins pass between two co-op games only when both are sandboxes or neither is (coophome-rules.js coinsMayPass, used by home.js giveCoins and the host's hFund)
//  2. a creative game saves only under the sandbox's own key, and the purse's free coins are never in the normal save
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const R = await import('../../coophome-rules.js');
const M = await import('../../modes.js');
const { createCreative } = await import('../../creative.js');
const { createGameState } = await import('../../state.js');
const fs = await import('node:fs');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };

ok('coins pass only between like games', R.coinsMayPass(false, false) && R.coinsMayPass(true, true) && !R.coinsMayPass(true, false) && !R.coinsMayPass(false, true) && R.coinsMayPass(0, undefined));
const home = fs.readFileSync(new URL('../../home.js', import.meta.url), 'utf8');
ok('home.js giveCoins and the host\'s hFund both check the rule before any coin moves',
  /function giveCoins[\s\S]{0,400}sameKind\(null\)[\s\S]{0,400}state\.addMoney\(-n\)/.test(home) && /req\.k === 'hFund'\) \{\s*if \(!sameKind\(peer\)\) return;/.test(home));

// a sandbox saves under its own key
const MAIN = M.MAIN_SAVE_KEY ?? 'tidewright.save.v1';
const state = createGameState();
state.saveKey = MAIN;                                   // the state's key is the normal game's
state.newGame(); M.newGameMode(state, 'creative');
ok('a new Creative game switches the save key to the sandbox key', state.saveKey === M.CREATIVE_SAVE_KEY);
const fake = { isCreative: true };
const cr = createCreative({ state, modes: fake });
state.saveKey = MAIN;                                   // something put the main key back (a bad load order)
state.emit('load', state.g);
ok('creative.js puts the sandbox key back whenever a Creative game loads or starts', state.saveKey === M.CREATIVE_SAVE_KEY);
state.g.money = 5; state.emit('money', 5);
ok('the purse fills itself', state.g.money >= M.CREATIVE.floor);
state.save();
ok('the free coins are saved under the sandbox key only', store.has(M.CREATIVE_SAVE_KEY) && !store.has(MAIN) && JSON.parse(store.get(M.CREATIVE_SAVE_KEY)).money >= M.CREATIVE.floor);
// a normal game saved afterwards has its own money
const normal = createGameState(); normal.newGame(); normal.g.money = 77; normal.saveKey = MAIN; normal.save();
ok('a normal game\'s save keeps its own money and is not touched by the sandbox', JSON.parse(store.get(MAIN)).money === 77 && JSON.parse(store.get(M.CREATIVE_SAVE_KEY)).mode.id === 'creative');
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);

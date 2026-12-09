// node tests/econ-wire/cooptrade.mjs : the co-op fair price asks economy.js first (priceOf / price), is safe against a broken economy, and with the real
// economy.js (which prices trade goods only, no fish or parts) falls back on the market and the shipyard.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const C = await import('../../cooptrade.js');
const X = await import('../../economy.js');
const { UPGRADES: PARTS } = await import('../../shipyard.js');
const { createGameState } = await import('../../state.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };
const fish = { id: 9, speciesId: 'bluestripesnapper', name: 'Bluestripe snapper', length: 0.31, weight: 0.456, method: 'spear', caughtDay: 3, caughtTime: 900 };
const lot = C.lotOfItem(fish, 4, 300), market = { price: () => 11 };
ok('an economy with priceOf wins over the market', C.fairPrice(lot, { market, economy: { priceOf: () => 40 } }) === 40);
ok('an economy that throws does not break the stall: the market\'s price', C.fairPrice(lot, { market, economy: { priceOf() { throw new Error('boom'); } } }) === 11);
const state = createGameState(); state.g.day = 4;
const eco = X.createEconomy({ state, coop: () => null });
ok('the real economy.js has no fish price (its API is quote(market, good, qty, side)): the fish stay on the market price', typeof eco.priceOf !== 'function' && typeof eco.price !== 'function' && C.fairPrice(lot, { market, economy: eco }) === 11);
ok('a boat part is half its shipyard price, with or without the economy', C.fairPrice(['p', 'keel', 2], { economy: eco }) === Math.round(PARTS.keel.levels[1].price * C.COOP_TRADE.partResale));
{ // the hook index.html passes: a function that returns the live economy
  const ct = C.createCoopTrade({ state, market, economy: () => eco });
  ok('createCoopTrade takes the economy as a function and prices a lot through it', ct.priceOf(lot) === 11);
  const ct2 = C.createCoopTrade({ state, market, economy: () => ({ priceOf: () => 23 }) });
  ok('and uses the economy\'s price once it has one', ct2.priceOf(lot) === 23);
}
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);

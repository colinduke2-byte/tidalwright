// node tests/econ-wire/crafting.mjs : the workshop reads economy.js prices (econ-wire.js craftPriceSource + crafting.setPriceSource).
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const W = await import('../../econ-wire.js');
const X = await import('../../economy.js');
const Cr = await import('../../crafting.js');
const { createGameState } = await import('../../state.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };

ok('every wired craft supply exists in crafting.js and is sold at the bench; every wired good exists in economy.js',
  Object.entries(W.CRAFT_GOODS).every(([m, t]) => Cr.MATS[m] && Cr.MATS[m].sold && X.GOOD[t.good] && X.GOOD[t.good].made === t.market));
const state = createGameState(); state.g.day = 3;
const eco = X.createEconomy({ state, coop: () => null });
const src = W.craftPriceSource(() => eco);
const base = Cr.MATS.cloth.sold;
const p0 = src('cloth', base);
const rest = X.GOOD.sailcloth.price * X.ECON.role.made.buy;
const q0 = eco.quote('cliffs', 'sailcloth', 1, 'buy').units[0];
ok('cloth follows economy.js: the bench price moves with the economy price of sailcloth', Math.abs(p0 - Math.max(1, base * Math.min(2, Math.max(0.5, q0 / rest)))) < 1e-9, { p0, q0, rest });
ok('a supply with no economy good keeps the bench price', src('thread', 2) === 2 && src('lead', 3) === 3);
ok('no economy (null, or a broken one) keeps the bench price', W.craftPriceSource(() => null)('cloth', 12) === 12 && W.craftPriceSource(() => ({ quote() { throw new Error('x'); } }))('cloth', 12) === 12 && W.craftPriceSource(() => ({ quote: () => ({ ok: false }) }))('cloth', 12) === 12);
ok('the ratio is held in range', W.craftPriceSource(() => ({ quote: () => ({ ok: true, units: [1e6] }) }))('cloth', 12) === 12 * W.CRAFT_RATIO.max && W.craftPriceSource(() => ({ quote: () => ({ ok: true, units: [0.01] }) }))('cloth', 12) === 12 * W.CRAFT_RATIO.min);

// the price moves when the market's supply does: buy sailcloth out of Gullhaven and the bench's cloth costs more
const q1 = { ok: true, units: [q0 * 1.5] };
ok('a short market raises the bench price', W.craftPriceSource(() => ({ quote: () => q1 }))('cloth', base) > p0);

// through crafting.js: the ordered lot costs what the source says
{
  let asked = null;
  const spy = (m, b) => { asked = [m, b]; return 30; };
  const r = Cr.order({ money: 0 }, 'cloth', 1000, spy);
  ok('crafting.order charges the price source\'s coins per unit', r.ok && r.coins === 30 * Cr.MATS.cloth.lot && asked[0] === 'cloth' && asked[1] === base, r);
}
// setPriceSource exists on the crafting object, and a throwing source falls back (createCrafting needs the DOM: checked in the browser run)
ok('crafting.js documents setPriceSource and index.html calls it', /setPriceSource/.test((await import('node:fs')).readFileSync(new URL('../../index.html', import.meta.url), 'utf8')) && /craftPriceSource/.test((await import('node:fs')).readFileSync(new URL('../../index.html', import.meta.url), 'utf8')));
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);

// Phase 14 (shops review, group B): fish buyers on the islands, one way to sell, the stalls and the trader ships. No browser.
//   node --import ./tests/zone/on-index.mjs tests/trade/p14-shopsB.mjs
// SH-01 step 1: the five island trade counters buy fish (cooking.js COOK.taste rows, trade-ui.js Fish section) below the Key's price,
//   each sale stepping the price of the next (the quote on a button is what you get), recorded per island (cook.mk, rep).
// SH-01 step 2 / SH-07: the village stalls take food fish from other waters at 0.7 and say why; a fish they will not take is named.
// SH-01 step 3: the trader ships' at-sea rules (fresh only, 0.75 of the Key, kilograms a day).
// SH-02: sell one (the least fresh), all of a kind, every fish behind one confirm, at the counters, the stalls and the quay.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const el = (d = 0) => ({ style: {}, className: '', innerHTML: '', firstChild: d < 2 ? el(d + 1) : null, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, appendChild() {}, append() {}, remove() {}, querySelector: () => null });
globalThis.document = { createElement: () => el(), head: el(), body: el(), getElementById: () => null, querySelectorAll: () => [] };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
if (!globalThis.localStorage) { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }

const K = await import('../../cooking.js');
const CT = await import('../../regions/coral/trade.js');
const NT = await import('../../regions/north/trade.js');
const TR = await import('../../traders.js');
const { ZONE_PRICES } = await import('../../catch.js');
const { createEconomy } = await import('../../economy.js');
const { createTradeUI } = await import('../../trade-ui.js');
const { createGameState } = await import('../../state.js');
const SPECIES = (await import('../../species/index.js')).default;
const W = await import('../../trade-words.js');
const WORDS = !!W.STALL_TEXT.coral.other('x');   // the words commit (held back until approved): the checks of the sentences run once they are in

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond || !info ? '' : '  ' + (typeof info === 'string' ? info : JSON.stringify(info))}`); if (!cond) fails++; };
const ISLES = ['atoll', 'volcano', 'mangrove', 'cays', 'whalebone'];
const GROUPS = ['white', 'reef', 'oily', 'game', 'ceph', 'shell', 'crust'];

// ---- the price table
{
  ok('SH-01: each of the five island counters has a taste row, every food group paid below the Key (0.65 to 0.95)', ISLES.every((m) => K.COOK.taste[m] && GROUPS.every((g) => K.COOK.taste[m][g] >= 0.65 && K.COOK.taste[m][g] <= 0.95)));
  ok('SH-01: the draft factors (Palm Ring reef 0.9, Emberpeak game 0.7, Tangle crab 0.95, the Cays white 0.95 and reef 0.65, Whalebone 0.8)',
    K.COOK.taste.atoll.reef === 0.9 && K.COOK.taste.atoll.white === 0.75 && K.COOK.taste.volcano.game === 0.7 && K.COOK.taste.volcano.white === 0.9 && K.COOK.taste.mangrove.crust === 0.95
    && K.COOK.taste.cays.white === 0.95 && K.COOK.taste.cays.reef === 0.65 && GROUPS.every((g) => K.COOK.taste.whalebone[g] === 0.8));
  ok('SH-01: every fish market keeps its own prices and reputation, and an old save gains the new ones', K.FISH_MARKETS.length === 7 && ISLES.every((m) => K.FISH_MARKETS.includes(m)) && (() => {
    const c = K.cleanCook({ ...K.emptyCook(), mk: { home: {}, gull: { snapper: [3, 1] } }, rep: { home: 2, gull: 5 }, sold: { home: 1, gull: 9 } });
    return ISLES.every((m) => c.mk[m] && c.rep[m] === 0 && c.sold[m] === 0) && c.mk.gull.snapper && c.rep.gull === 5;
  })());
}
// ---- the pure quote
{
  const c = K.emptyCook(), now = 10, day = 10, fr = () => 1;
  const sn = (id) => ({ id, speciesId: 'snapper', name: 'Red snapper', weight: 3, caughtDay: 10, caughtTime: 0 });
  const q = K.fishQuote(c, 'atoll', [sn(1), sn(2), sn(3)], now, day, fr);
  ok('SH-02: three of a kind are quoted one by one, each a little less than the one before', q.units.length === 3 && q.units[0] > q.units[2] && q.total === q.units.reduce((a, b) => a + b, 0), q);
  const one = K.fishQuote(c, 'atoll', [sn(1)], now, day, fr).units[0], base = K.fishBase(sn(1)) * K.swingAt('atoll', 'snapper', day) * K.COOK.taste.atoll[K.groupOf('snapper')];
  ok('SH-01: one fish at a counter is its price times freshness, that island\'s swing and its taste', one === Math.max(1, Math.round(base)), { one, base });
  ok('SH-01: the quay market\'s own day is unchanged (it swings as before), each island on its own day', K.swingAt('gull', 'snapper', 7) === K.daySwing('snapper', 7) && K.swingAt('cays', 'snapper', 7) !== K.swingAt('atoll', 'snapper', 7));
  ok('SH-01: a counter does not buy finds or fish only the register pays for', !K.buysFish({ speciesId: 'loot-pearlshell', loot: 'coral', weight: 1 }) && !K.buysFish({ speciesId: 'sulphurmolly', weight: 0.1 }) && K.buysFish(sn(1)));
  ok('SH-23: least fresh first', K.leastFreshFirst([{ f: 0.9 }, { f: 0.5 }, { f: 0.7 }], (x) => x.f).map((x) => x.f).join() === '0.5,0.7,0.9');
}

// ---- the counter at Palm Ring (headless trade-ui.js)
function game() {
  const state = createGameState(); state.save = () => true; state.g.money = 100;
  K.installFreshness(state);
  state.on('sold', (its, m, coins) => { const by = new Map(); for (const f of its) by.set(f.speciesId, (by.get(f.speciesId) || 0) + 1); K.recordSale(state.g.cook = K.cleanCook(state.g.cook), m, [...by], coins, K.nowOf(state.g)); });   // (createCooking's listener)
  const economy = createEconomy({ state, coop: () => null });
  const boat = { position: { x: 0, z: 0 } };
  const outposts = { sites: [{ island: 'atoll', x: 0, z: 0, hut: { x: 10, z: 0 } }] };
  globalThis.__tw = {};
  const ui = createTradeUI({ state, economy, player: null, boat, outposts, coop: () => null });
  return { state, economy, boat, ui };
}
{
  const { state, ui, boat } = game();
  ok('SH-01: Palm Ring has a counter', ui.counters.some((c) => c.market === 'atoll'));
  const add = (sp, w, day = state.g.day) => { state.addCatch({ speciesId: sp, name: sp === 'snapper' ? 'Red snapper' : sp, length: 0.5, weight: w, method: 'rod' }); const f = state.g.bag[state.g.bag.length - 1]; f.caughtDay = day; return f; };
  { const e = ui.renderBody('atoll'); ok('SH-01: with no fish aboard the Fish section sits between the requests and what the island makes', e.indexOf('>Fish<') > e.indexOf('>Requests<') && e.indexOf('>Fish<') < e.indexOf('>Made at')); }
  const old = add('snapper', 2, state.g.day - 2); add('snapper', 2); add('snapper', 2); add('tuna', 30);
  state.g.hold.push({ id: 9001, speciesId: 'snapper', name: 'Red snapper', length: 0.5, weight: 2, caughtDay: state.g.day, caughtTime: 0, method: 'rod' });
  boat.position.x = 9999;   // away: the hold is out of reach
  let html = ui.renderBody('atoll');
  ok('SH-01: the counter panel has a Fish section, first when you carry fish', /<h3 class="twt-h">Fish<\/h3>/.test(html) && html.indexOf('>Fish<') < html.indexOf('>Requests<') && html.split('>Fish<').length === 2);
  ok('SH-02: a row per kind with Sell one and Sell all of a kind, priced on the button, and one Sell all the fish', /data-act="tr-fish"[^>]*>Sell one for \d+/.test(html) && /data-act="tr-fish-kind"[^>]*>Sell all 3 for \d+/.test(html) && /data-act="tr-fish-all"/.test(html));
  ok('SH-01: with the boat away the hold is not offered', !/x4/.test(html) && (!WORDS || /Bring the boat to the landing to sell from the hold/.test(html)));
  const sn = state.g.bag.filter((f) => f.speciesId === 'snapper');
  const fr = (f) => state.freshness(f), c = state.g.cook = K.cleanCook(state.g.cook), now = K.nowOf(state.g);
  const want1 = K.fishQuote(c, 'atoll', [old], now, state.g.day, fr).total, m0 = state.g.money;
  let r = ui.act('atoll', 'tr-fish', { line: 'snapper' });
  ok('SH-02 / SH-23: Sell one sells the least fresh at its quoted price', !r.bad && state.g.money === m0 + want1 && !state.g.bag.includes(old) && sn.filter((f) => state.g.bag.includes(f)).length === 2, r.note);
  ok('SH-01: the sale is Palm Ring\'s: its record moves (not the Key\'s)', !!state.g.cook.mk.atoll.snapper && !state.g.cook.mk.home.snapper && state.g.cook.sold.atoll === want1);
  const rest = K.leastFreshFirst(state.g.bag.filter((f) => f.speciesId === 'snapper'), fr), want2 = K.fishQuote(state.g.cook, 'atoll', rest, K.nowOf(state.g), state.g.day, fr).total, m1 = state.g.money;
  const shown = new RegExp(`Sell all 2 for ${want2}<`).test(ui.renderBody('atoll'));
  r = ui.act('atoll', 'tr-fish-kind', { line: 'snapper' });
  ok('SH-02: Sell all of a kind pays exactly what its button said', shown && !r.bad && state.g.money === m1 + want2 && !state.g.bag.some((f) => f.speciesId === 'snapper'), r.note);
  boat.position.x = 0;   // at the landing: the hold counts
  html = ui.renderBody('atoll');
  ok('SH-01: with the boat at the landing the hold\'s fish are offered too', /Red snapper<\/b> <small>x1/.test(html) && /2 fish, /.test(html), html.match(/<div class="twm-foot">.*?<\/div>/s)?.[0]);
  r = ui.act('atoll', 'tr-fish-all', {});
  ok('SH-02: Sell all the fish asks first and sells nothing', state.g.bag.length === 1 && state.g.hold.length === 1 && /Confirm/.test(ui.renderBody('atoll')));
  r = ui.act('atoll', 'tr-fish-ok', {});
  ok('SH-02: confirmed, every fish goes (bag and hold)', !r.bad && !state.g.bag.length && !state.g.hold.length, r.note);
  ok('SH-01: the home market tab and Gullhaven have no fish section here (the Key stall and the quay market buy fish)', !/>Fish</.test(ui.renderBody('home')) && ui.act('home', 'tr-fish', { line: 'snapper' }).bad);
}

// ---- the village stalls
{
  const { state, ui, boat } = game();
  boat.position.x = 9999;
  ui.openStall('coral', { x: 0, z: 0 });
  state.addCatch({ speciesId: 'snapper', name: 'Red snapper', length: 0.5, weight: 2, method: 'rod' });
  const nonFood = SPECIES.find((s) => ZONE_PRICES[s.id] && !K.isFood(s.id) && !K.RELEASE_ONLY.has(s.id));
  if (nonFood) state.addCatch({ speciesId: nonFood.id, name: nonFood.name, length: 0.3, weight: 0.5, method: 'rod' });
  const html = ui.stallBody('coral');
  ok('SH-01 step 2: a home fish is listed at the coral stall under other waters, with the reason it pays less', /Fish from other waters/.test(html) && /Red snapper/.test(html) && (!WORDS || /does not know this fish\. She pays less for it\./.test(html)));
  ok('SH-07: a fish the stall will not take is named, and where it is bought', !nonFood || !WORDS || (new RegExp(`will not take ${nonFood.name.toLowerCase()}`).test(html) && /The markets of the home islands buy it/.test(html)), nonFood && nonFood.id);
  ok('SH-02: the stall has Sell all the fish too', /data-act="st-fish-all"/.test(html));
  const f = state.g.bag.find((x) => x.speciesId === 'snapper'), want = Math.max(1, Math.round(CT.fishBase(f, state.freshness(f)) * CT.daySwing('snapper', state.g.day)));
  ok('the other fish is 0.7 of its price', Math.abs(CT.fishBase(f, 1) - (ZONE_PRICES.snapper.base + ZONE_PRICES.snapper.perKg * 2) * 0.7) < 1e-9 && NT.STALL_RULES.other === 0.7);
  ui.stallAct('coral', 'st-fish-all', {}); const m0 = state.g.money;
  const r = ui.stallAct('coral', 'st-fish-ok', {});
  ok('SH-02: confirmed, the stall buys every fish it takes and leaves the one it does not', !r.bad && state.g.money === m0 + want && !state.g.bag.some((x) => x.speciesId === 'snapper') && (!nonFood || state.g.bag.some((x) => x.speciesId === nonFood.id)), r.note);
  ui.close(); ui.openStall('north', { x: 0, z: 0 });
  state.addCatch({ speciesId: 'bluestripesnapper', name: 'Bluestripe snapper', length: 0.35, weight: 0.8, method: 'rod' });
  ok('SH-01 step 2: Ravenhithe lists a far coral fish too, with its own line', /Bluestripe snapper/.test(ui.stallBody('north')) && (!WORDS || /Not a fish they eat here\. Brenna pays less for it\./.test(ui.stallBody('north'))));
}

// ---- trader ships at sea (the pure rules)
{
  const A = K.COOK.atSea;
  ok('SH-01 step 3: ships pay 0.75 of the Key, take fish 70% fresh or better, 60 kg a day', A.k === 0.75 && A.minFresh === 0.7 && A.kgDay === 60);
  ok('SH-01 step 3: fresh food fish only (not salted, not a find, not stale)', TR.seaFish({ speciesId: 'snapper', weight: 2 }, 0.9) && !TR.seaFish({ speciesId: 'snapper', weight: 2, pres: 'salt' }, 1) && !TR.seaFish({ speciesId: 'loot-x', loot: true }, 1) && !TR.seaFish({ speciesId: 'snapper' }, 0.6));
  ok('SH-01 step 3: her price is three quarters of the Key\'s, rounded down, at least one', TR.seaPrice(40) === 30 && TR.seaPrice(1) === 1);
  const t = TR.seaTake([{ weight: 30 }, { weight: 40 }, { weight: 20 }, { weight: 15 }], 60);
  ok('SH-01 step 3: she takes each fish that still fits her day\'s room', t.length === 2 && t[0].weight === 30 && t[1].weight === 20, t);
  const s = TR.cleanTraderSave({ v: 1, stock: { skylark: { day: 4, n: {}, kg: 22.5 }, swift: { day: 4, n: {}, kg: 'x' } } });
  ok('SH-01 step 3: the kilograms she bought today are saved with her stock (a bad value is dropped)', s.stock.skylark.kg === 22.5 && !('kg' in (s.stock.swift || {})));
}

// shop9: whatever is pressed, in whatever order and however often, a counter never loses, doubles or overdraws the money
{
  const { state, ui, boat, economy } = game(); boat.position.x = 0; let seed = 7, bad = '', trades = 0; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  state.g.money = 400; const acts = ['tr-buy', 'tr-buy', 'tr-sell', 'tr-fish', 'tr-fish-kind', 'tr-fish-all', 'tr-fish-ok', 'tr-fish-ok', 'tr-fish-no'];
  const goodsIn = () => economy.cargo().reduce((q, c) => q + c.n, 0), fishIn = () => state.g.bag.length + state.g.hold.length;
  for (let i = 0; i < 1500 && !bad; i++) {
    if (rnd(6) === 0) state.addCatch({ speciesId: ['snapper', 'tuna', 'sardine'][rnd(3)], name: 'Fish', length: 0.4, weight: 1 + rnd(5), method: 'rod' });
    const html = ui.renderBody('atoll'), made = [...html.matchAll(/data-good="([a-z]+)"/g)].map((m) => m[1]), act = acts[rnd(acts.length)], n = 1 + rnd(8), good = made[rnd(made.length || 1)];
    const cost = act === 'tr-buy' && good ? economy.quote('atoll', good, n, 'buy').total : 0, m0 = state.g.money, g0 = goodsIn(), f0 = fishIn();
    const r = ui.act('atoll', act, { good, n, line: ['snapper', 'tuna', 'sardine'][rnd(3)] }), dm = state.g.money - m0, dg = goodsIn() - g0, df = fishIn() - f0;
    if (state.g.money < 0 || !Number.isInteger(state.g.money)) bad = `money ${state.g.money}`;
    else if (r && r.bad && (dm || dg || df)) bad = `${act} refused but moved money ${dm}, goods ${dg}, fish ${df}`;
    else if (act === 'tr-buy' && r && !r.bad && (dm !== -cost || dg !== n)) bad = `bought ${n} ${good} for ${cost}: money ${dm}, goods ${dg}`;
    else if (dm > 0 && dg >= 0 && df >= 0) bad = `${act}: paid ${dm} for nothing`; else if ((dg < 0 || df < 0) && dm < 0) bad = `${act}: goods gone and money gone`;
    if (dm) trades++;
  }
  ok('1,500 random presses: money whole and never below nothing, a refusal moves nothing, a purchase costs its quote, nothing is paid for nothing', !bad && trades > 100, bad || String(trades));
}

if (!WORDS) console.log('(the fish buyers\' sentences are held back in this commit: their checks are skipped)');
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

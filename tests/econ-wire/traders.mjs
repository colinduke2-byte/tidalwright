// node tests/econ-wire/traders.mjs : the traders use economy.js's real API through economyForTraders (traders.js), and still work without it.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const T = await import('../../traders.js');
const X = await import('../../economy.js');
const { createGameState } = await import('../../state.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };

ok('every mapped trader good is a trader good, and maps to a real economy good', Object.entries(T.TRADER_GOODS).every(([g, e]) => T.GOODS[g] && X.GOOD[e]));
ok('a good that is a Key building material is not routed to the hold (it keeps going to the Key\'s store)', Object.keys(T.TRADER_GOODS).every((g) => !T.GOODS[g].mat));
ok('no economy, or something that is not one: no adapter (the fallback prices and materials run)', T.economyForTraders(null) === null && T.economyForTraders(undefined) === null && T.economyForTraders({}) === null && T.economyForTraders({ quote() {} }) === null);
{ const legacy = { quote: () => 5, has: () => true, give: () => true, take: () => true, count: () => 0 };
  ok('an economy that already speaks quote/has/give/take is passed through', T.economyForTraders(legacy) === legacy); }

const state = createGameState(); state.g.day = 4; state.holdKgUsed = () => 0; state.stat = (k) => (k === 'holdKg' ? 1000 : 0);
const eco = X.createEconomy({ state, coop: () => null });
const A = T.economyForTraders(eco);
ok('the adapter is made from the real economy', !!A && typeof A.quote === 'function' && typeof A.give === 'function');

// quotes
const q = A.quote('cliffs', 'sailcloth'), real = eco.quote('cliffs', 'sailcloth', 1, 'buy').units[0], realSell = eco.quote('cliffs', 'sailcloth', 1, 'sell').units[0];
ok('quote(island, good) is economy.js\'s one-parcel price: buy where it is made, sell what the market pays', q.buy === real && q.sell === realSell && q.buy > 0, [q, real, realSell]);
const q2 = A.quote('home', 'sailcloth');
ok('where the good is not made the player cannot buy it at the table price, and the sell price is used for both sides', q2.sell === eco.quote('home', 'sailcloth', 1, 'sell').units[0] && q2.buy === q2.sell, q2);
ok('a good with no economy good, or an island nobody trades at, has no quote (so the fallback price is used)', A.quote('cliffs', 'hooks') === null && A.quote('kelprock', 'sailcloth') === null && !A.has('hooks') && A.count('hooks') === 0);

// cargo
ok('a mapped good can be held, an unmapped one cannot', A.has('sailcloth') && A.has('smokedmullet') && !A.has('lampoil'));
ok('give puts parcels in the hold, count and take read and move them', A.give('sailcloth', 3) === true && A.count('sailcloth') === 3 && eco.cargoCount('sailcloth') === 3 && A.take('sailcloth', 2) === true && A.count('sailcloth') === 1);
ok('take more than you hold does nothing', A.take('sailcloth', 5) === false && A.count('sailcloth') === 1);
state.stat = (k) => (k === 'holdKg' ? eco.cargoKg() + 10 : 0);   // room for one more medium parcel only (8 kg)
ok('give is all or nothing: a hold with room for some gives back what it took', A.give('sailcloth', 3) === false && A.count('sailcloth') === 1 && eco.cargoKg() === 8);
ok('bad counts are refused', A.give('sailcloth', 0) === false && A.give('hooks', 1) === false && A.take('hooks', 1) === false);

// the shop in traders.js: priceAt through the adapter reaches the real price (checked via the fallback difference)
const fb = T.fallbackPrice('cliffs', 'sailcloth');
ok('the economy price differs from the fallback table (the trader really uses economy.js when it is there)', q.buy !== Math.round(fb));
// Phase 8 (contests): a unit is a whole economy parcel, so the daily stock of an economy good is a value, not 20 units.
{
  const D = T.dailyStock;
  ok('economy goods: daily stock is TRADE.stockValue of parcels, between the minimum and TRADE.stock', Object.keys(T.TRADER_GOODS).every((g) => { const n = D(g, true); return n >= T.TRADE.stockMin && n <= T.TRADE.stock && n * X.GOOD[T.TRADER_GOODS[g]].price <= T.TRADE.stockValue * 1.5 + X.GOOD[T.TRADER_GOODS[g]].price; }), Object.keys(T.TRADER_GOODS).map((g) => g + ':' + D(g, true)).join(' '));
  ok('sailcloth: 4 parcels a day (about 150 coins), a cheap good like coarse salt more', D('sailcloth', true) === 4 && D('coarsesalt', true) > D('sailcloth', true));
  ok('without economy.js the old 20 units stay (the fallback prices are per unit)', D('sailcloth', false) === T.TRADE.stock && D('hooks', true) === T.TRADE.stock);
  const worst = Math.max(...Object.keys(T.TRADER_GOODS).map((g) => D(g, true) * X.GOOD[T.TRADER_GOODS[g]].price));
  ok('no good trades more than about 1.5 x TRADE.stockValue of parcels in a day with one ship', worst <= T.TRADE.stockValue * 1.5, worst);
}
// Phase 9: a deal with a trading ship moves her home island's supply (economy.js traded), as the player's own sale would
{
  const st = createGameState(); st.g.day = 6; st.holdKgUsed = () => 0; st.stat = (k) => (k === 'holdKg' ? 1000 : 0);
  const e2 = X.createEconomy({ state: st, coop: () => null }), B = T.economyForTraders(e2);
  const pay = () => e2.quote('cliffs', 'sailcloth', 1, 'sell').units[0], ask = () => e2.quote('cliffs', 'sailcloth', 1, 'buy').units[0];
  const p0 = pay(), a0 = ask();
  ok('the adapter passes a deal on to economy.js', typeof e2.traded === 'function' && typeof B.traded === 'function');
  const sold = B.traded('cliffs', 'sailcloth', 12);
  ok('selling parcels to a ship homed at an island lowers what that island pays for them', sold === true && pay() < p0, [p0, pay()]);
  const st3 = createGameState(); st3.g.day = 6; const e3 = X.createEconomy({ state: st3, coop: () => null }), B3 = T.economyForTraders(e3);
  const a3 = e3.quote('cliffs', 'sailcloth', 30, 'buy').total;
  B3.traded('cliffs', 'sailcloth', -40);
  ok('buying parcels from her raises what her home island asks for more of them', e3.quote('cliffs', 'sailcloth', 30, 'buy').total > a3, [a3, e3.quote('cliffs', 'sailcloth', 30, 'buy').total]);
  ok('an island with no market, a good economy.js does not price, or a zero count changes nothing', B.traded('kelprock', 'sailcloth', 5) === false && B.traded('cliffs', 'hooks', 5) === false && e2.traded('cliffs', 'sailcloth', 0) === false && e2.traded('cliffs', 'nosuch', 3) === false);
  const before = JSON.stringify(e2.record.mk); e2.traded('cliffs', 'sailcloth', 1e9);
  const k = e2.record.mk['cliffs.sailcloth'];
  ok('one deal moves supply by at most ECON.tradedMax parcels', k && k[0] - JSON.parse(before)['cliffs.sailcloth'][0] <= X.ECON.tradedMax + 1e-9, [JSON.parse(before)['cliffs.sailcloth'], k]);
  // a guest's deal goes to the host, who owns the prices
  const sent = []; const sg = createGameState(); sg.g.day = 6;
  const eg = X.createEconomy({ state: sg, coop: () => ({ mode: 'guest', send: (kind, a) => sent.push([kind, a]) }) });
  eg.traded('cliffs', 'sailcloth', 4);
  ok('a guest\'s deal is sent to the host as an econ message, not written to the guest\'s own record', sent.length === 1 && sent[0][0] === 'econ' && sent[0][1].m === 'cliffs' && sent[0][1].g === 'sailcloth' && sent[0][1].n === 4 && !eg.record.mk['cliffs.sailcloth'], sent);
}
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);

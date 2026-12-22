// node --import ./tests/zone/on-index.mjs tests/econ/trade-test.mjs   (plain `node tests/econ/trade-test.mjs` works too)
// The trade economy (economy.js): the draft's worked examples, property checks that prices stay in bounds, fall with
// supply and recover over the days, cargo in the hold, requests, the save, and the co-op supply wire. No browser.
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const X = await import('../../economy.js');
const { coopHub } = await import('../../coophome.js');
const { createGameState, DAY_SECONDS } = await import('../../state.js');
const { ECON, GOODS, GOOD, REQUESTS, MARKET_NAMES, ISLAND_MARKETS, basePrice, unitPrices, stepsOf, stepsText, pressureAt, applySupply, daySwing,
  freshAt, postedRequest, requestPay, cleanEconomy, encodeSupply, decodeSupply, roleOf, wantOf, stockOf, createEconomy } = X;

let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };
let seed = 12345;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (a) => a[Math.floor(rnd() * a.length)];
const sum = (a) => a.reduce((x, y) => x + y, 0);

// ───────── the data ─────────
ok('every good is made on a trading island and wanted on others, never where it is made',
  GOODS.every((g) => MARKET_NAMES[g.made] && g.wanted.length && g.wanted.every((w) => MARKET_NAMES[w] && w !== g.made)));
ok('every good has a price, a parcel, a weight class and a keeping class',
  GOODS.every((g) => g.price > 0 && g.parcel && ECON.kg[g.w] && ['hours', 'days', 'weeks', 'never'].includes(g.spoils)));
ok('every island market makes something and wants something', ISLAND_MARKETS.every((m) => GOODS.some((g) => g.made === m) && GOODS.some((g) => g.wanted.includes(m))));
ok('every request names a good, a quantity, a market and an extra; plain sentences',
  REQUESTS.every((r) => GOOD[r.good] && r.qty >= 1 && MARKET_NAMES[r.market] && r.extra && r.extra.text && /\.$/.test(r.text) && !/!/.test(r.text) && (!r.extra.cargo || GOOD[r.extra.cargo[0]])));
ok('every request but Delphine\'s (Palm Ring\'s own coir to the inner landing) asks for a good its island does not make', REQUESTS.every((r) => GOOD[r.good].made !== r.market || r.id === 'delphine'));
ok('no alcohol or tobacco among the goods', !GOODS.some((g) => /rum|wine|beer|ale|tobacco|cigar/i.test(g.name)));

// ───────── the draft's worked examples (no daily swing) ─────────
{
  const buy = basePrice('cays', 'salt', 'buy', 1, { swing: false }), sell = basePrice('home', 'salt', 'sell', 1, { swing: false });
  ok('salt costs 10 at the Lantern Cays and fetches 16 at Driftwood Key', Math.round(buy) === 10 && Math.round(sell) === 16, { buy, sell });
  const fair = unitPrices(sell, 'salt', 'sell', 0, 6), cost = sum(unitPrices(buy, 'salt', 'buy', 0, 6));
  ok('the fair run: six sacks bring 96, cost 60; with 12 of provisions, 24 profit', sum(fair) === 96 && cost === 60 && sum(fair) - cost - 12 === 24, { fair, cost });
  const flood = unitPrices(sell, 'salt', 'sell', 0, 24), cost24 = sum(unitPrices(buy, 'salt', 'buy', 0, 24));
  ok('the filling market: 12 at 16, 12 at 14 make 360', sum(flood) === 360 && JSON.stringify(stepsOf(flood)) === '[[12,16],[12,14]]', stepsOf(flood));
  ok('24 sacks cost 240 at the cays: with provisions a 108 profit (a bigger hold is worth filling)', cost24 === 240 && sum(flood) - cost24 - 12 === 108, cost24);
  ok('the steps read as a sentence', stepsText(stepsOf(flood)) === '12 at 16 and 12 at 14 coins', stepsText(stepsOf(flood)));
}

// ───────── property: prices stay in bounds and step the right way ─────────
{
  let bad = null;
  for (let i = 0; i < 3000 && !bad; i++) {
    const m = pick(ISLAND_MARKETS), G = pick(GOODS), day = ri(1, 400), p = ri(-300, 600) + rnd(), q = ri(1, 80);
    const role = roleOf(m, G.id);
    const sb = basePrice(m, G.id, 'sell', day), su = unitPrices(sb, G.id, 'sell', p, q);
    const hi = Math.round(G.price * ECON.role[role].sell * (1 + ECON.swing)), lo = Math.max(1, Math.round(G.price * ECON.role[role].sell * (1 - ECON.swing) * ECON.sellSteps[ECON.sellSteps.length - 1]));
    if (su.length !== q || su.some((u) => !Number.isInteger(u) || u < lo || u > hi)) bad = { side: 'sell', m, g: G.id, p, q, su, lo, hi };
    for (let k = 1; k < su.length && !bad; k++) if (su[k] > su[k - 1]) bad = { why: 'a later parcel sold for more', m, g: G.id, su };
    const bb = basePrice(m, G.id, 'buy', day);
    if (role === 'made') {
      const bu = unitPrices(bb, G.id, 'buy', p, q), bhi = Math.round(G.price * (1 + ECON.swing) * ECON.buySteps[ECON.buySteps.length - 1]);
      if (bu.some((u) => u < Math.round(G.price * (1 - ECON.swing)) || u > bhi)) bad = { side: 'buy', m, g: G.id, p, bu };
      for (let k = 1; k < bu.length && !bad; k++) if (bu[k] < bu[k - 1]) bad = { why: 'a later parcel bought for less', bu };
      // no free money: what the maker pays back is under what it asks, parcel for parcel
      if (!bad && sum(unitPrices(sb, G.id, 'sell', 0, q)) >= sum(unitPrices(bb, G.id, 'buy', 0, q))) bad = { why: 'buy and sell back at the maker profits', m, g: G.id };
    } else if (bb !== null) bad = { why: 'sold where it is not made', m, g: G.id };
  }
  ok('3000 random markets, goods, loads and days: every parcel price is a whole coin within its bounds, later parcels never dearer to sell or cheaper to buy', !bad, bad || '');
  let sw = [1, 1];
  for (let d = 1; d < 300; d++) for (const g of GOODS) { const s = daySwing('cliffs', g.id, d); sw = [Math.min(sw[0], s), Math.max(sw[1], s)]; }
  ok('the daily swing stays within its band and is used', sw[0] >= 1 - ECON.swing && sw[1] <= 1 + ECON.swing && sw[1] - sw[0] > ECON.swing, sw);
  ok('the daily swing is the same for everyone on the same day', daySwing('home', 'salt', 9) === daySwing('home', 'salt', 9) && daySwing('home', 'salt', 9) !== daySwing('home', 'salt', 10));
}

// ───────── property: supply recovers over the days ─────────
{
  let bad = null;
  for (let i = 0; i < 2000 && !bad; i++) {
    const G = pick(GOODS), p = (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 400), t0 = ri(1, 100), rec = [p, t0];
    let last = Math.abs(p);
    for (let d = 0; d <= 60; d += 0.5) {
      const v = pressureAt(rec, G.id, t0 + d);
      if (Math.sign(v) === -Math.sign(p) || Math.abs(v) > last + 1e-9) { bad = { g: G.id, p, d, v }; break; }
      last = Math.abs(v);
    }
    const rate = p > 0 ? wantOf(G.id) * ECON.use : stockOf(G.id) * ECON.make, gone = Math.abs(p) / rate;
    if (!bad && (pressureAt(rec, G.id, t0 + gone + 1e-6) !== 0 || (gone > 0.01 && pressureAt(rec, G.id, t0 + gone * 0.5) === 0))) bad = { why: 'not back on time', g: G.id, p, gone };
    if (!bad && pressureAt(rec, G.id, t0 - 5) !== p) bad = { why: 'time running backwards moved it', g: G.id };
  }
  ok('2000 random gluts and shortages: the pressure shrinks every day, never overshoots, and is gone after |p| / rate days', !bad, bad || '');
  const mk = {}; applySupply(mk, 'home', 'salt', 24, 10);
  const price = (t) => sum(unitPrices(basePrice('home', 'salt', 'sell', 1, { swing: false }), 'salt', 'sell', pressureAt(mk['home.salt'], 'salt', t), 6));
  const most = unitPrices(16, 'salt', 'sell', 0, 48);
  ok('48 sacks still lose on the last ones: a market can be filled', most[47] === 8 && most[47] < 10, [most[47]]);
  const days = []; for (let t = 10; t <= 19; t += 0.5) days.push(price(t));
  ok('after 24 sacks the Key pays half for the next six; never less as the days pass, more after 5 days and the full 96 again after 8',
    price(10) === 48 && days.every((v, i) => !i || v >= days[i - 1]) && price(15) > price(10) && price(18) === 96, days);
  applySupply(mk, 'home', 'salt', 6, 30);
  ok('a recovered line is forgotten when a new sale is recorded', Object.keys(mk).length === 1 && mk['home.salt'][0] === 6, mk);
}

// ───────── spoiling ─────────
{
  let bad = null;
  for (const G of GOODS) { let last = 1; for (let d = 0; d < 80; d += 0.25) { const f = freshAt(G.id, 3, 3 + d); if (f > last || f < ECON.spoil.floor || f > 1) { bad = { g: G.id, d, f }; break; } last = f; } if (bad) break; }
  ok('freshness only falls, and stays between the floor and 1', !bad, bad || '');
  ok('coconut water is past its best after a day; coffee and salt never spoil; limes keep a week',
    freshAt('cocowater', 0, 1) < 0.5 && freshAt('coffee', 0, 500) === 1 && freshAt('salt', 0, 500) === 1 && freshAt('limes', 0, 7) === 1);
}

// ───────── requests ─────────
{
  let bad = null; const seenIds = new Map();
  for (const m of ISLAND_MARKETS) {
    let gap = 0, maxGap = 0;
    for (let d = 1; d <= 240; d++) {
      const P = postedRequest(m, d);
      if (!P) { gap++; maxGap = Math.max(maxGap, gap); continue; } gap = 0;
      if (P.R.market !== m || P.due < d || P.postDay > d || P.due - P.postDay !== ECON.request.days - 1) { bad = { m, d, P }; break; }
      if (JSON.stringify(postedRequest(m, d)) !== JSON.stringify(P)) { bad = { why: 'not deterministic', m, d }; break; }
      if (!seenIds.has(m)) seenIds.set(m, new Set()); seenIds.get(m).add(P.R.id);
    }
    if (maxGap > ECON.request.every - ECON.request.days) bad = bad || { why: 'too long without a request', m, maxGap };
  }
  ok('each island posts one request at a time, deterministic by the day, with a short gap between', !bad, bad || '');
  ok('over 240 days every request in the draft is posted', REQUESTS.every((r) => seenIds.get(r.market)?.has(r.id)));
  ok('requests pay more than selling the goods there, and more than they cost at the maker', REQUESTS.every((r) => { const role = roleOf(r.market, r.good);
  return requestPay(r) > r.qty * GOOD[r.good].price * (role === 'made' ? 1 : ECON.role[role].sell) && requestPay(r) > r.qty * GOOD[r.good].price * (1 + ECON.swing); }));
ok('a request for a good made on its own island pays modestly (under twice its cost)', requestPay(REQUESTS.find((r) => r.id === 'delphine')) < 2 * 2 * GOOD.coir.price);
}

// ───────── the running economy: a solo game ─────────
function game() {
  const state = createGameState(); state.g.money = 1000;
  let boat = 'sloop'; const eco = createEconomy({ state, boatId: () => boat });
  return { state, eco, setBoat: (b) => { boat = b; } };
}
const setDay = (state, d, h = 8) => { state.g.day = d; state.g.time = h / 24 * DAY_SECONDS; };
{
  const { state, eco, setBoat } = game(); setDay(state, 5);
  const q = eco.quote('cays', 'salt', 6, 'buy');
  const r = eco.buy('cays', 'salt', 6);
  ok('buy six sacks of salt at the cays: the quote is what you pay', r.ok && r.coins === q.total && state.g.money === 1000 - q.total && eco.cargoCount('salt') === 6, r);
  ok('the hold counts the cargo: 120 of 120 kg', Math.round(state.holdKgUsed()) === 120 && eco.freeKg() === 0, state.holdKgUsed());
  const r2 = eco.buy('cays', 'salt', 1);
  ok('a full hold refuses more, and says why', !r2.ok && /room/.test(r2.reason), r2);
  ok('a fish no longer fits a hold full of salt', state.addCatch({ speciesId: 'snapper', name: 'Snapper', length: 0.5, weight: 3 }, { nearBoat: true }) === 'bag' || state.g.hold.length === 0);
  ok('goods are only sold where they are made', !eco.buy('home', 'salt', 1).ok && /comes from Lantern Cays/.test(eco.buy('home', 'salt', 1).reason));
  setBoat('cutter');
  ok('the cargo stays in the boat it was loaded into', eco.cargoCount('salt') === 0 && Math.round(state.holdKgUsed()) === 0);
  setBoat('sloop');
  setDay(state, 6);
  const before = state.g.money, qs = eco.quoteCargo('home', 'salt', 6), s = eco.sell('home', 'salt', 6);
  ok('sell the six at Driftwood Key: paid the quote, the hold is empty, a trade run counted', s.ok && state.g.money === before + qs.total && s.coins === qs.total && eco.cargoCount('salt') === 0 && eco.record.stats.runs === 1, { s, money: state.g.money });
  ok('the run made a profit near the draft\'s (36 coins before provisions, give or take the swing)', s.profit > 15 && s.profit < 60, s.profit);
  ok('the Key now pays less for salt', eco.quote('home', 'salt', 1).units[0] < basePrice('home', 'salt', 'sell', 6), eco.quote('home', 'salt', 1));
  ok('the trade is remembered as a price seen there today', eco.seen('home') && eco.seen('home').day === 6 && eco.seen('home').prices.salt > 0, eco.seen('home'));
  setDay(state, 9);
  ok('three days on, the Key pays its full price again', eco.quote('home', 'salt', 1).units[0] === Math.round(basePrice('home', 'salt', 'sell', 9)));
  ok('an empty hold has nothing to sell', !eco.sell('home', 'salt', 1).ok);
  // batches draw on the same demand
  const a = game(); const b = game();
  for (const G of [a, b]) { setDay(G.state, 20); G.state.g.upgrades.hold = 3; G.eco.addCargo('coffee', 30, { at: 'volcano', cost: 40 }); }
  const one = a.eco.sell('cliffs', 'coffee', 30).coins;
  const parts = [7, 5, 11, 7].reduce((t, n) => t + b.eco.sell('cliffs', 'coffee', n).coins, 0);
  ok('selling 30 sacks of coffee in four batches pays the same as one sale', one === parts && one > 0, { one, parts });
  ok('cargo from addCargo stops at the hold\'s room', (() => { const G = game(); setDay(G.state, 2); return G.eco.addCargo('planks', 50) === 6; })());
  ok('takeCargo hands over what is there (the workshop takes materials)', (() => { const G = game(); G.eco.addCargo('coir', 3); return G.eco.takeCargo('coir', 5) === 3 && G.eco.cargoCount('coir') === 0; })());
  ok('another module can add a market (a trader ship) that buys and sells', (() => { const G = game(); G.eco.addMarket('trader-test', { name: 'A trader', makes: ['nutmeg'], wants: ['salt'] }); return G.eco.quote('trader-test', 'nutmeg', 1, 'buy').ok && G.eco.quote('trader-test', 'salt', 1).units[0] > 10; })());
}
{ // requests in play
  const { state, eco } = game();
  const day = (() => { for (let d = 1; d < 50; d++) { const P = postedRequest('home', d); if (P && P.R.id === 'tilda') return d; } return 0; })();
  setDay(state, day);
  const list = eco.requests('home'), r = list.find((x) => x.id === 'tilda');
  ok('Tilda\'s salt order is posted at Driftwood Key on its day', !!r && r.qty === 6 && r.pay === requestPay(REQUESTS.find((x) => x.id === 'tilda')), list);
  ok('a request cannot be delivered without the goods', !eco.deliver(r.key).ok);
  ok('booking holds it', eco.book(r.key).ok && eco.requests('home')[0].booked && !eco.book(r.key).ok);
  eco.addCargo('salt', 6, { at: 'cays', cost: 10 });
  setDay(state, r.due + 0, 20);
  const m0 = state.g.money, d = eco.deliver(r.key);
  ok('delivering pays the request and gives the keepsake', d.ok && state.g.money === m0 + r.pay && eco.record.keeps.includes('recipe-mullet-breadfruit') && eco.cargoCount('salt') === 0, d);
  ok('a delivered request is done and cannot be paid twice', !eco.deliver(r.key).ok && !eco.requests('home').some((x) => x.key === r.key));
  // an extra that is cargo; and a late booking drops off the list
  const G2 = game(); const d2 = (() => { for (let x = 1; x < 60; x++) { const P = postedRequest('mangrove', x); if (P && P.R.id === 'rafael') return x; } return 0; })();
  setDay(G2.state, d2); const rr = G2.eco.requests('mangrove')[0];
  G2.eco.addCargo('pins', 1, { at: 'whalebone', cost: 30 }); const out = G2.eco.deliver(rr.key);
  ok('Rafael pays with a nested pair of reed baskets in the hold', out.ok && G2.eco.cargoCount('baskets') === 1, out);
  const G3 = game(); setDay(G3.state, day); const r3 = G3.eco.requests('home')[0]; G3.eco.book(r3.key);
  let msg = ''; G3.state.on('message', (t) => { msg = t; });
  setDay(G3.state, r3.due + 1); G3.eco.update(10);
  ok('a booked request past its day drops off the list with a message', G3.eco.booked().length === 0 && /passed its day/.test(msg), msg);
}

// ───────── the save ─────────
{
  ok('a save without an economy starts empty', JSON.stringify(cleanEconomy(undefined)) === JSON.stringify(X.emptyEconomy()));
  const junk = cleanEconomy({ mk: { 'home.salt': [5, 3], 'home.gold': [1, 1], x: 'y', 'cays.salt': ['a', 1] }, cargo: { sloop: [{ g: 'salt', n: 2.7, t: 1, c: 10, at: 'cays' }, { g: 'nope', n: 1 }, null], bad: 'x' },
    booked: [{ key: 'tilda:3', id: 'tilda', due: 12 }, { id: 'ghost', key: 'g', due: 1 }], done: ['a', 3], keeps: ['x', 'x'], seen: { home: { day: 3, prices: { salt: 15, gold: 9 } }, z: 4 }, stats: { runs: 2, profit: 'lots' } });
  ok('a damaged record is repaired: unknown goods, broken numbers and lots dropped',
    Object.keys(junk.mk).join() === 'home.salt' && junk.cargo.sloop.length === 1 && junk.cargo.sloop[0].n === 2 && junk.booked.length === 1 && junk.done.join() === 'a' && junk.keeps.length === 1
    && Object.keys(junk.seen.home.prices).join() === 'salt' && junk.stats.runs === 2 && junk.stats.profit === 0, junk);
  store.clear();
  const { state, eco } = game(); setDay(state, 4); eco.buy('atoll', 'coir', 3); state.save();
  const t = createGameState(); const e2 = createEconomy({ state: t, boatId: () => 'sloop' }); t.load();
  ok('cargo, supply and stats come back after a save and load', e2.cargoCount('coir') === 3 && t.g.economy.stats.bought === 3 && Object.keys(t.g.economy.mk).length === 1 && Math.round(t.holdKgUsed()) === 24, t.g.economy);
  const raw = JSON.parse(store.get('tidewright.save.v1')); delete raw.economy; store.set('tidewright.save.v1', JSON.stringify(raw));
  const u = createGameState(); const e3 = createEconomy({ state: u }); u.load();
  ok('a save from before the trade economy loads with an empty hold of cargo', e3.cargo().length === 0 && u.g.economy && u.g.economy.v === 1);
}

// ───────── co-op: the host owns the prices ─────────
{
  const mk = {}; applySupply(mk, 'home', 'salt', 12.34, 5); applySupply(mk, 'cays', 'salt', -30, 5); applySupply(mk, 'cliffs', 'coffee', 7, 5);
  const s = encodeSupply(mk, 5.5), back = decodeSupply(s, 5.5);
  ok('the supply wire is short and round-trips within a tenth of a parcel', s.length < 80 && Object.keys(back).length === 3
    && Math.abs(back['home.salt'][0] - pressureAt(mk['home.salt'], 'salt', 5.5)) < 0.06 && Math.abs(back['cays.salt'][0] - pressureAt(mk['cays.salt'], 'salt', 5.5)) < 0.06, s);
  ok('a broken wire string decodes to nothing harmful', Object.keys(decodeSupply('x;home.gold:5;home.salt:abc;:3', 1)).length === 0 && Object.keys(decodeSupply(42, 1)).length === 0);
  let big = {}; for (const g of GOODS) for (const m of ISLAND_MARKETS) applySupply(big, m, g.id, 1 + rnd() * 50, 1);
  ok('the host publishes at most coopMax records', encodeSupply(big, 1).split(';').length <= ECON.coopMax);
  // a guest prices from the host's records and sends its sales to the host
  const host = game(); setDay(host.state, 7); for (let i = 0; i < 2; i++) { host.eco.addCargo('salt', 6, { at: 'cays', cost: 10 }); host.eco.sell('home', 'salt', 6); }   // (twelve sacks fill the market's best price)
  const wire = encodeSupply(host.state.g.economy.mk, host.eco.now());
  const sent = [];
  const gState = createGameState(); setDay(gState, 7);
  const gHub = { mode: 'guest', hostW: (k) => (k === 'econ' ? wire : null), send: (k, a) => sent.push([k, a]), publish: () => {} };
  const guest = { state: gState, eco: createEconomy({ state: gState, coop: () => gHub }) };
  guest.eco.update(10);
  ok('a guest sees the host\'s prices: salt is cheap at the Key after the host\'s sale', guest.eco.quote('home', 'salt', 1).units[0] === host.eco.quote('home', 'salt', 1).units[0]
    && guest.eco.quote('home', 'salt', 1).units[0] < Math.round(basePrice('home', 'salt', 'sell', 7)));
  guest.eco.addCargo('limes', 2, { at: 'volcano', cost: 16 }); const gs = guest.eco.sell('home', 'limes', 2);
  ok('a guest\'s sale is paid to the guest and sent to the host, not kept in the guest\'s own records',
    gs.ok && sent.length === 1 && sent[0][0] === 'econ' && sent[0][1].m === 'home' && sent[0][1].g === 'limes' && sent[0][1].n === 2 && !Object.keys(guest.state.g.economy.mk).length, sent);
  // the host applies a guest's request
  let handler = null; const net = { onRequest: (fn) => { handler = fn; } };
  const H = createGameState(); setDay(H, 7);
  const hHub = { mode: 'host', hostW: () => null, send: () => {}, publish: (k, v) => { H.__pub = [k, v]; } };
  const he = createEconomy({ state: H, net, coop: () => hHub });
  handler('peer1', { id: 1, k: 'econ', m: 'home', g: 'limes', n: 2 });
  handler('peer1', { id: 2, k: 'econ', m: 'nowhere', g: 'limes', n: 2 });
  handler('peer1', { id: 3, k: 'econ', m: 'home', g: 'limes', n: 1e5 });
  ok('the host records a guest\'s sale and ignores bad ones', Object.keys(H.g.economy.mk).join() === 'home.limes' && Math.abs(H.g.economy.mk['home.limes'][0] - 2) < 1e-9, H.g.economy.mk);
  he.update(10);
  ok('the host publishes its records as econ', H.__pub && H.__pub[0] === 'econ' && /home\.limes:2/.test(H.__pub[1]), H.__pub);
  ok('outside a session (no co-op hub) the economy is solo', game().eco.mode === 'solo' && coopHub.inst === null);
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);

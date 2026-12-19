// The far coral chain's trade (Phase 12, task 2.4). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-trade.mjs
// 1. The stall's lists: it wants salt, rope, iron and dried fish (trade goods of economy.js), sells coconut, taro, pandanus (cooking.js
//    pantry), pandanus mats and pearl shell (finds the home market prices); it buys far coral fish at catch.js prices and no others.
// 2. Prices move as at home: the daily swing is market.js's (checked against market.js todayMultOf), selling lowers the next price,
//    buying raises it and empties the stock, and both recover over the days; the bounds hold.
// 3. The stall at work (trade-ui.js openStall's buttons, headless): buy into the pantry and the bag, sell cargo only at the jetty, sell
//    far coral fish; money moves by the quoted coins and the stall's record (the save's) moves.
// 4. Co-op: the host's record is the truth: a guest prices from what the host publishes and its trade reaches the host's record; the
//    guest's money, pantry and cargo are its own.
// 5. The keeper and the shed (trade.js installTrade): talking to her opens the stall while she is at it, else says her hours; the shed's
//    E opens the shipyard as the coral yard; the shed lists the tiers marked regionYard 'coral' (a stand-in tier), home lists none.
// 6. Home unchanged: the home market's prices for every existing id, and the home yard's list, are as before.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const el = (d = 0) => ({ style: {}, className: '', innerHTML: '', firstChild: d < 2 ? el(d + 1) : null, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, appendChild() {}, append() {}, remove() {}, querySelector: () => null });
globalThis.document = { createElement: () => el(), head: el(), body: el(), getElementById: () => null, querySelectorAll: () => [] };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
if (!globalThis.localStorage) { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }

const T = await import('../../regions/coral/trade.js');
const { KEEPER, PEOPLE } = await import('../../regions/coral/people.js');
const { GOOD, createEconomy } = await import('../../economy.js');
const { PANTRY_BY } = await import('../../cooking.js');
const { ZONE_PRICES, LOOT_PRICES } = await import('../../catch.js');
const { FAR_CORAL, default: HOME_SPECIES } = await import('../../species/index.js');
const M = await import('../../market.js');
const Y = await import('../../shipyard.js');
const { createTradeUI } = await import('../../trade-ui.js');
const { createGameState } = await import('../../state.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const S = T.TRADE.stall, lines = T.LINES;

// ---- 1. the lists
{
  const wants = lines.filter((l) => l.side === 'buy'), sells = lines.filter((l) => l.side === 'sell');
  ok('it wants salt, rope, iron and dried fish', wants.map((l) => l.id).join() === 'salt,rope,iron,driedfish', wants.map((l) => l.id).join());
  ok('each want is an economy.js trade good carried as cargo', wants.every((l) => l.kind === 'cargo' && GOOD[l.good]), wants.map((l) => l.good).join());
  ok('it sells coconut, taro, pandanus, pandanus mats and pearl shell', sells.map((l) => l.id).join() === 'coconut,taro,pandanus,mat,pearlshell,live-shrimp,live-crab,live-sardine,popper');   // (Phase 14, C-03: and the bait and tackle line)
  ok('coconut, taro and pandanus go to the cooking pantry (task 2.5 goods)', ['coconut', 'taro', 'pandanus'].every((id) => T.LINE[id].kind === 'pantry' && PANTRY_BY[T.LINE[id].pantry]));
  ok('mats and pearl shell are finds the home market prices', ['mat', 'pearlshell'].every((id) => T.LINE[id].kind === 'find' && M.PRICES[T.LINE[id].item] && T.FIND_PRICES[T.LINE[id].item]));
  ok('every line has a price, a stock where it sells, and plain words', lines.every((l) => l.base > 0 && (l.side === 'buy' || l.stock > 0) && /^[A-Z][^!]*\.$/.test(l.text)));
  ok('the keeper is people.js KEEPER, with a name', S.keeper === KEEPER && KEEPER === 'akesin' && S.keeperName === PEOPLE.find((P) => P.id === KEEPER).name);
  const priced = FAR_CORAL.filter((s) => ZONE_PRICES[s.id]);
  ok('it buys every priced far coral fish', priced.length >= 5 &&   /* Phase 14 (B-02): was >= 10; the released and aquarium fish no longer carry a market price */ priced.every((s) => T.isStallFish(s.id) && T.lineOf('fish:' + s.id)), priced.length);
  ok('and no home fish, and nothing protected or unknown', !T.isStallFish('snapper') && !T.isStallFish('tuna') && HOME_SPECIES.every((s) => !T.isStallFish(s.id)) && !T.lineOf('fish:nothing') && !T.lineOf('gold'));
  const fish = { speciesId: 'bluestripesnapper', weight: 1.5 }, P = ZONE_PRICES.bluestripesnapper;
  ok('a far coral fish is priced at its own catch.js price', Math.abs(T.fishBase(fish, 1) - (P.base + P.perKg * 1.5)) < 1e-9 && Math.abs(T.fishBase(fish, 0.5) - (P.base + P.perKg * 1.5) / 2) < 1e-9);
}

// ---- 2. prices move as at home
{
  let same = 0, n = 0;
  for (const id of ['salt', 'taro', 'pearlshell', 'bluestripesnapper', 'dogtoothtuna', 'coconut']) for (let d = 1; d < 400; d += 7) { n++; if (Math.abs(T.daySwing(id, d) - M.todayMultOf(id, d)) < 1e-12) same++; }
  ok('the daily swing is the Driftwood Key stall\'s rule (market.js todayMultOf)', same === n, `${same}/${n}`);
  ok('a fish line swings as that fish does at home', T.daySwing('fish:dogtoothtuna', 9) === M.todayMultOf('dogtoothtuna', 9));
  let lo = 9, hi = 0; for (let d = 1; d < 2000; d++) { const s = T.daySwing('taro', d); lo = Math.min(lo, s); hi = Math.max(hi, s); }
  ok('the swing stays within 15 % and uses most of it', lo >= 0.85 && hi <= 1.15 && lo < 0.87 && hi > 1.13, `${lo.toFixed(3)} .. ${hi.toFixed(3)}`);

  const rec = T.cleanStall(null), day = 5, now = 5.25;
  const first = T.stallQuote(rec, 'salt', 1, day, now).total;
  T.applyStall(rec, 'salt', 6, now);
  const after = T.stallQuote(rec, 'salt', 1, day, now).total;
  ok('selling salt lowers what the stall pays for the next sack', after < first, `${first} -> ${after}`);
  const q6 = T.stallQuote(T.cleanStall(null), 'salt', 6, day, now);
  ok('a load is priced sack by sack, each lower than the last', q6.units.every((u, i) => i === 0 || u <= q6.units[i - 1]) && q6.units[5] < q6.units[0], q6.units.join(' '));
  const later = T.stallQuote(rec, 'salt', 1, day, now + 4).total;
  ok('and it recovers over the next days', later > after && later <= first + 1, `${after} -> ${later} (fresh ${first})`);
  T.applyStall(rec, 'salt', 500, now);
  ok('however much is sold, it still pays at least 55 %', T.stallQuote(rec, 'salt', 1, day, now).total >= Math.floor(T.LINE.salt.base * T.daySwing('salt', day) * 0.55));

  const r2 = T.cleanStall(null), stock = T.LINE.pearlshell.stock, ask0 = T.stallQuote(r2, 'pearlshell', 1, day, now).total;
  ok('a line it sells starts full', T.stockLeft(r2, 'pearlshell', now) === stock && T.stockLeft(r2, 'salt', now) === 0);
  T.applyStall(r2, 'pearlshell', -stock, now);
  ok('buying it out empties the stock and raises the price', T.stockLeft(r2, 'pearlshell', now) === 0 && T.stallQuote(r2, 'pearlshell', 1, day, now).total > ask0);
  ok('the village makes more over the days', T.stockLeft(r2, 'pearlshell', now + 1) >= 1 && T.stockLeft(r2, 'pearlshell', now + 12) === stock);
  T.applyStall(r2, 'coconut', -500, now);
  ok('the price asked never passes 135 %', T.stallQuote(r2, 'coconut', 1, day, now).total <= Math.ceil(T.LINE.coconut.base * T.daySwing('coconut', day) * 1.35));
  ok('two records with the same trades give the same prices', JSON.stringify(T.stallQuote(rec, 'salt', 3, day, now + 1)) === JSON.stringify(T.stallQuote(JSON.parse(JSON.stringify(rec)), 'salt', 3, day, now + 1)));
  ok('a bad record cleans to an empty one', JSON.stringify(T.cleanStall({ v: 1, mk: { salt: [1, 2], gold: [3, 4], taro: 'x' } })) === '{"v":1,"mk":{"salt":[1,2]}}' && T.cleanStall(7).v === 1);
  const enc = T.encodeStall(rec, now + 1), dec = T.decodeStall(enc);
  ok('the host\'s record survives its co-op string', JSON.stringify(T.stallQuote(dec, 'salt', 4, day, now + 2)) === JSON.stringify(T.stallQuote(rec, 'salt', 4, day, now + 2)), enc);
  ok('a bad co-op string reads as a fresh stall', Object.keys(T.decodeStall('nonsense').mk).length === 0 && Object.keys(T.decodeStall(null).mk).length === 0);
}

// ---- 3. the stall at work (headless trade-ui.js)
const STALL_AT = { x: 100, z: -40 };
function game({ coop = null, net = null } = {}) {
  const state = createGameState();
  state.save = () => true;
  state.g.money = 1000;
  const pantry = {};
  const cooking = { addIngredient: (id, n = 1) => { if (!PANTRY_BY[id]) return false; pantry[id] = (pantry[id] || 0) + n; return true; } };
  const economy = createEconomy({ state, coop: () => coop });
  const boat = { position: { x: STALL_AT.x + 30, z: STALL_AT.z } };
  globalThis.__tw = { cooking };
  const ui = createTradeUI({ state, economy, player: null, boat, coop: () => coop, net });
  return { state, economy, boat, ui, pantry, cooking };
}
{
  const G = game(), { state, ui, economy, boat, pantry } = G;
  ui.openStall('coral', STALL_AT);   // (no panel without a page; the buttons work the same)
  const r0 = ui.stallRecord('coral');
  const q = T.stallQuote(r0, 'taro', 3, state.g.day, state.g.day + state.g.time / 1200);
  let res = ui.stallAct('coral', 'st-buy', { line: 'taro', n: '3' });
  ok('buying three taro puts them in the pantry and pays the quote', !res.bad && pantry.taro === 3 && state.g.money === 1000 - q.total, res.note);
  ok('the stock goes down by three, in the save\'s record', T.stockLeft(state.g.regionTrade.coral, 'taro', state.g.day + state.g.time / 1200) === T.LINE.taro.stock - 3);
  res = ui.stallAct('coral', 'st-buy', { line: 'pearlshell', n: '1' });
  const shell = state.g.bag.find((f) => f.speciesId === 'loot-pearlshell');
  ok('a pearl shell goes in the bag as a find the home market buys', !res.bad && shell && shell.loot && M.PRICES['loot-pearlshell'].base > T.LINE.pearlshell.base, res.note);
  state.g.money = 1;
  res = ui.stallAct('coral', 'st-buy', { line: 'mat', n: '1' });
  ok('not enough money says so, with the price and the purse', res.bad && /Not enough money: 1 pandanus mat cost \d+ coins and you have 1\./.test(res.note), res.note);
  state.g.money = 1000;

  economy.addCargo('salt', 4, { at: 'cays', cost: 10 });
  boat.position.x = STALL_AT.x + 400;
  res = ui.stallAct('coral', 'st-sell', { line: 'salt', n: '4' });
  ok('cargo is not unloaded with the boat away from the jetty', res.bad && /not at the jetty/.test(res.note) && economy.cargoCount('salt') === 4, res.note);
  boat.position.x = STALL_AT.x + 30;
  const now = state.g.day + state.g.time / 1200, qs = T.stallQuote(ui.stallRecord('coral'), 'salt', 4, state.g.day, now), m0 = state.g.money;
  res = ui.stallAct('coral', 'st-sell', { line: 'salt', n: '4' });
  ok('at the jetty four sacks of salt sell for the quote', !res.bad && economy.cargoCount('salt') === 0 && state.g.money === m0 + qs.total, res.note);
  ok('and the stall pays less for the next one', T.stallQuote(ui.stallRecord('coral'), 'salt', 1, state.g.day, now).total < qs.units[0]);
  res = ui.stallAct('coral', 'st-sell', { line: 'rope', n: '1' });
  ok('selling cargo you do not have names the good', res.bad && /no coir rope in the hold/.test(res.note), res.note);

  state.addCatch({ speciesId: 'bluestripesnapper', name: 'Bluestripe snapper', length: 0.35, weight: 0.8, method: 'rod' });
  state.addCatch({ speciesId: 'snapper', name: 'Red snapper', length: 0.5, weight: 2, method: 'rod' });
  const m1 = state.g.money, f = state.g.bag.find((x) => x.speciesId === 'bluestripesnapper');
  const expect = Math.max(1, Math.round(T.fishBase(f, state.freshness(f)) * T.daySwing('bluestripesnapper', state.g.day)));
  res = ui.stallAct('coral', 'st-fish', { sp: 'bluestripesnapper', n: '1' });
  ok('a far coral fish sells at its own price and today\'s swing', !res.bad && state.g.money === m1 + expect && !state.g.bag.some((x) => x.speciesId === 'bluestripesnapper'), `${res.note} expect ${expect}`);
  // Phase 14 (SH-01 step 2): changed on purpose. The stall used to refuse a home fish; it now buys any food fish from other waters at
  // STALL_RULES.other (0.7) of its catch.js price, so the old check 'a home fish is not bought here' became this one.
  { const sn = state.g.bag.find((x) => x.speciesId === 'snapper'), m2 = state.g.money, P2 = ZONE_PRICES.snapper;
    const want = Math.max(1, Math.round((P2.base + P2.perKg * sn.weight) * state.freshness(sn) * T.STALL_RULES.other * T.daySwing('snapper', state.g.day)));
    res = ui.stallAct('coral', 'st-fish', { sp: 'snapper', n: '1' });
    ok('a home fish is bought here at 0.7 of its price, and today\'s swing', T.STALL_RULES.other === 0.7 && !res.bad && state.g.money === m2 + want && !state.g.bag.some((x) => x.speciesId === 'snapper'), `${res.note} expect ${want}`);
    ok('the stall\'s record keeps the home fish\'s line', !!ui.stallRecord('coral').mk['fish:snapper'] && T.lineOf('fish:snapper').other === true); }
  ok('an unknown region has no stall', ui.openStall('nowhere') === false);
  ui.close();
}

// ---- 4. co-op: the host's stall
{
  const W = {}, reqs = [];
  const hostNet = { onRequest: (fn) => reqs.push(fn) };
  const hub = (mode) => ({ mode, publish: (k, v) => { if (mode === 'host') { if (v === null) delete W[k]; else W[k] = v; } }, hostW: (k) => (mode === 'guest' ? W[k] ?? null : null),
    send: (kind, args) => { for (const fn of reqs) fn('guest-1', { k: kind, ...args }); } });
  const H = game({ coop: hub('host'), net: hostNet });
  H.ui.regionTick(0, 'coral');   // hooks the host's net
  H.ui.stallAct('coral', 'st-buy', { line: 'coconut', n: '5' });
  ok('the host publishes its stall', typeof W['rstall_coral'] === 'string' && W['rstall_coral'].includes('coconut='), W['rstall_coral']);
  const Gst = game({ coop: hub('guest') });
  const tNow = (s) => s.g.day + s.g.time / 1200;
  ok('a guest sees the host\'s stock, not its own', T.stockLeft(Gst.ui.stallRecord('coral'), 'coconut', tNow(Gst.state)) === T.LINE.coconut.stock - 5);
  const gm = Gst.state.g.money;
  const res = Gst.ui.stallAct('coral', 'st-buy', { line: 'coconut', n: '2' });
  ok('a guest\'s purchase is the guest\'s: its pantry and its money', !res.bad && Gst.pantry.coconut === 2 && Gst.state.g.money < gm && H.pantry.coconut === 5, res.note);
  ok('and it reaches the host\'s record', T.stockLeft(H.state.g.regionTrade.coral, 'coconut', tNow(H.state)) === T.LINE.coconut.stock - 7);
  ok('the guest\'s own save keeps no stall record', !Gst.state.g.regionTrade);
  ok('the host republishes, so every guest sees the same stock', T.stockLeft(T.decodeStall(W['rstall_coral']), 'coconut', tNow(H.state)) === T.LINE.coconut.stock - 7);
  let bad = 0; for (const fn of reqs) { fn('g', { k: 'rstall', r: 'coral', l: 'gold', n: 3 }); fn('g', { k: 'rstall', r: 'coral', l: 'salt', n: 1e6 }); fn('g', { k: 'rstall', r: 'mars', l: 'salt', n: 1 }); }
  bad = Object.keys(H.state.g.regionTrade.coral.mk).filter((k) => k !== 'coconut').length;
  ok('the host ignores a request it cannot trust', bad === 0, JSON.stringify(H.state.g.regionTrade.coral.mk));
}

// ---- 5. the keeper and the shed
{
  const ev = new Map(), inter = [], toasts = [], opened = [], yards = [];
  let h = 10;
  const state = { hour: () => h, on: (k, fn) => { ev.set(k, fn); return () => ev.delete(k); }, addInteractable: (it) => { inter.push(it); return () => inter.splice(inter.indexOf(it), 1); } };
  const sys = T.installTrade({ state, journal: { toast: (t) => toasts.push(t) }, trade: { openStall: (r, at) => { opened.push([r, at]); return true; } }, yard: { open: (w) => { yards.push(w); return true; } } },
    { stall: { x: 3, z: 4 }, shed: { x: 10, z: 10, door: { x: 12, z: 9 }, slip: { x: 14, z: 2 } } });
  ev.get('villagerTalk')({ region: 'coral', who: KEEPER, n: 1 });
  ok('talking to the keeper by day opens her stall where it stands', opened.length === 1 && opened[0][0] === 'coral' && opened[0][1].x === 3);
  ev.get('villagerTalk')({ region: 'coral', who: 'okelan', n: 1 });
  ok('talking to anyone else does not', opened.length === 1);
  h = 20; ev.get('villagerTalk')({ region: 'coral', who: KEEPER, n: 2 });
  ok('after dusk she says her hours instead', opened.length === 1 && /^The stall is closed\. Akesin keeps the stall from 6:30 in the morning until 6:30 in the evening\.$/.test(toasts[0] || ''), toasts[0]);
  ok('she is at the stall from 6:30 to 18:30 only', T.keeperAtStall(6.6) && T.keeperAtStall(18.4) && !T.keeperAtStall(6.4) && !T.keeperAtStall(19) && !T.keeperAtStall(2));
  const it = inter.find((x) => x.id === 'brightwater-shed');
  ok('the shed has an E at its door that answers only in the chain', it && it.region === 'coral' && it.x === 12 && /canoe shed/.test(it.label));
  it.use();
  ok('E at the shed opens the shipyard as the coral yard, at its slip', yards.length === 1 && yards[0].yard === 'coral' && yards[0].x === 14 && yards[0].r > 0 && /canoe shed/.test(yards[0].name), JSON.stringify(yards[0]));
  sys.dispose();
  ok('disposed, it leaves no E and no listener behind', !inter.length && !ev.has('villagerTalk'));

  const standIn = { id: 'standin', name: 'Stand-in canoe', price: 900, regionYard: 'coral' };
  const tiers = [...Y.TIERS, standIn], at = tiers.length - 1;
  ok('the shed lists the tiers marked for the coral yard (a stand-in for the outrigger)', JSON.stringify(T.yardTiers(tiers, 'coral')) === JSON.stringify([...(Y.tierOf('outrigger') >= 0 ? [Y.tierOf('outrigger')] : []), at]) && Y.listedAt(standIn, 'coral'));
  ok('the home yard does not list it', !Y.listedAt(standIn, null) && !Y.listedAt(standIn, undefined));
  ok('the shed does not sell the home boats', Y.TIERS.filter((Tt) => !Tt.regionYard).every((Tt) => !Y.listedAt(Tt, 'coral')) && Y.TIERS.every((Tt) => !Tt.regionYard || Tt.id === 'outrigger' || !Y.listedAt(Tt, 'coral')));   // (another region's boat, the fjord boat of the north (Phase 13 task 1.5), is not sold here either)
  const real = T.yardTiers(Y.TIERS, 'coral');
  ok('with or without the outrigger on this branch, the shed finds what is marked', real.every((i) => Y.TIERS[i].regionYard === 'coral'), real.join());
  ok('the place handed to the yard names it and the region', T.shedWhere({ slip: { x: 1, z: 2 } }).yard === 'coral' && T.shedWhere(null) === null);
}

// ---- 6. home unchanged
{
  ok('the home yard lists every boat it listed before', Y.TIERS.filter((Tt) => !Tt.regionYard).every((Tt) => Y.listedAt(Tt, null)));
  const before = { ...ZONE_PRICES, ...LOOT_PRICES };
  const extra = Object.keys(M.PRICES).filter((k) => !(k in before) && !['sardine', 'clownfish', 'snapper', 'tuna'].includes(k));
  const NF = (await import('../../regions/north/trade.js')).FIND_PRICES;   // (Phase 13 task 2.5: Ravenhithe's three finds join the two of Brightwater)
  ok('the home market only gains the two Brightwater finds (and Ravenhithe\'s three)', extra.sort().join() === [...Object.keys(T.FIND_PRICES), ...Object.keys(NF)].sort().join(), extra.join());
  ok('and every other price is as it was', Object.keys(before).every((k) => M.PRICES[k] === before[k] || JSON.stringify(M.PRICES[k]) === JSON.stringify(before[k])));
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);

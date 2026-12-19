// The cold north's trade (Phase 13, task 2.5): the Ravenhithe fish quay stall and the boat shed. Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/region/north-trade.mjs
// 1. The stall's lists: it buys cod, halibut and herring (by weight, at the home market's prices) and the coral chain's pearl shell; it
//    sells stockfish, wool, tar and the drysuit, and the pantry goods of the north's dishes; the keeper and the places are people.js's
//    and town.js's; the words are plain.
// 2. Prices move as at home: the daily swing is market.js's, selling lowers the next price, buying raises it and empties the stock,
//    both recover over the days, the bounds hold; the drysuit has one fixed price and no stock.
// 3. The stall at work (trade-ui.js openStall's buttons, headless): pantry goods, finds, the drysuit (state.g.upgrades.drysuit, read by
//    coldwater.js), selling cod, halibut, herring and pearl shell; money moves by the quoted coins; its record is state.g.regionTrade.north.
// 4. Co-op: the host's record is the truth: a guest prices from it and its trade reaches the host; each player's money, pantry, bag and
//    suit are its own.
// 5. The keeper (her two spells at the stall, her hours said otherwise) and the shed (E at its door opens the yard 'north'; it lists the
//    fjord boat and no other; the home and coral yards do not list her).
// 6. Home and the coral chain unchanged: the home market gains only the three new finds, the coral stall's prices and yard list are as
//    they were, and the recipes' pantry and teachers line up with people.js.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const el = (d = 0) => ({ style: {}, className: '', innerHTML: '', firstChild: d < 2 ? el(d + 1) : null, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, appendChild() {}, append() {}, remove() {}, querySelector: () => null });
globalThis.document = { createElement: () => el(), head: el(), body: el(), getElementById: () => null, querySelectorAll: () => [] };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
if (!globalThis.localStorage) { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }


const T = await import('../../regions/north/trade.js');
const CT = await import('../../regions/coral/trade.js');
const { KEEPER, BOATWRIGHT, PEOPLE, TEACHERS } = await import('../../regions/north/people.js');
const { TOWN } = await import('../../regions/north/town.js');
const { default: PKG } = await import('../../regions/north/region.js');
const NR = await import('../../regions/north/recipes.js');
const { GOOD, createEconomy } = await import('../../economy.js');
const K = await import('../../cooking.js');
const { PANTRY_BY } = K;
const { ZONE_PRICES, LOOT_PRICES } = await import('../../catch.js');
const { default: HOME_SPECIES, FAR_CORAL } = await import('../../species/index.js');
const M = await import('../../market.js');
const Y = await import('../../shipyard.js');
const CW = await import('../../coldwater.js');
const { createTradeUI } = await import('../../trade-ui.js');
const { createGameState } = await import('../../state.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const S = T.TRADE.stall, lines = T.LINES;

// ---- 1. the lists
{
  const wants = lines.filter((l) => l.side === 'buy'), sells = lines.filter((l) => l.side === 'sell');
  ok('it sells stockfish, wool, tar and the drysuit, then the pantry goods', sells.map((l) => l.id).join() === 'stockfish,wool,tar,drysuit,potato,milk,honey,butter,crowberry,sand-eel,chum-strip,fish-head,spoon', sells.map((l) => l.id).join());
  ok('it wants the coral chain\'s pearl shell (the same item the Brightwater stall sells) and fish', wants.map((l) => l.id).join() === 'pearlshell' && T.LINE.pearlshell.item === CT.LINE.pearlshell.item && T.LINE.pearlshell.kind === 'find');
  ok('its pantry goods are in the cooking pantry, at the north', sells.filter((l) => l.kind === 'pantry').every((l) => PANTRY_BY[l.pantry] && PANTRY_BY[l.pantry].at === 'north' && K.COOK.pantry[l.pantry] > 0));
  ok('stockfish, wool and tar are finds the home market prices, above the stall\'s price', ['stockfish', 'wool', 'tar'].every((id) => T.LINE[id].kind === 'find' && M.PRICES[T.LINE[id].item] && M.PRICES[T.LINE[id].item].base > T.LINE[id].base && T.FIND_PRICES[T.LINE[id].item]));
  ok('the pearl shell pays more here than the Brightwater price and the home market\'s', T.LINE.pearlshell.base > CT.LINE.pearlshell.base && T.LINE.pearlshell.base > M.PRICES['loot-pearlshell'].base);
  ok('the drysuit is an upgrade named drysuit, one fixed price, no swing', T.LINE.drysuit.kind === 'upgrade' && T.LINE.drysuit.upgrade === 'drysuit' && T.LINE.drysuit.fixed && T.LINE.drysuit.base > 0);
  ok('every line has a price, a stock where it sells, and plain words', lines.every((l) => l.base > 0 && (l.side === 'buy' || l.stock > 0) && /^[A-Z][^!]*\.$/.test(l.text) && !/\b\w+'(t|s|re|ll|d|ve)\b/.test(l.text)));
  ok('the keeper is people.js KEEPER, with a name, and the boatwright is the shed\'s', S.keeper === KEEPER && KEEPER === 'brenna' && S.keeperName === PEOPLE.find((P) => P.id === KEEPER).name && T.TRADE.yard.boatwright === BOATWRIGHT && PEOPLE.some((P) => P.id === BOATWRIGHT));
  ok('the package carries the trade', PKG.trade === T.TRADE && S.region === 'north' && T.TRADE.yard.region === 'north' && T.TRADE.yard.id === TOWN.shed.id && TOWN.shed.id === 'ravenhithe');
  // Phase 14 (B-03): the stall buys the north's other food fish too (it was cod, halibut and herring only; changed on purpose, so this check names the wider list)
  const NF = ['atlanticcod', 'halibut', 'herring', 'haddock', 'saithe', 'pollack', 'wolffish', 'lumpfish', 'arcticchar', 'greenlandhalibut', 'kingcrab'];
  ok('it buys the north\'s food fish (cod, halibut, herring, haddock, saithe, pollack, wolffish, lumpfish, char, Greenland halibut, king crab), and no other fish, home or far', JSON.stringify(S.fish) === JSON.stringify(NF) && NF.every((id) => T.isStallFish(id) && T.lineOf('fish:' + id) && T.fishBase({ speciesId: id, weight: 2 }, 1) > 0)
    && !T.isStallFish('snapper') && !T.isStallFish('bluestripesnapper') && !T.lineOf('fish:nothing') && !T.lineOf('gold') && FAR_CORAL.every((s) => !T.isStallFish(s.id)));
  const cod = { speciesId: 'atlanticcod', weight: 3 }, P = ZONE_PRICES.atlanticcod;
  ok('a cod is priced at its catch.js price by weight, and by freshness', P && Math.abs(T.fishBase(cod, 1) - (P.base + P.perKg * 3)) < 1e-9 && Math.abs(T.fishBase(cod, 0.5) - (P.base + P.perKg * 3) / 2) < 1e-9);
  ok('a halibut and a herring have a price (the catalogue\'s, or the stall\'s own until the northern species land)', T.fishBase({ speciesId: 'halibut', weight: 10 }, 1) > 100 && T.fishBase({ speciesId: 'herring', weight: 0.2 }, 1) > 1);
}

// ---- 2. prices move as at home
{
  let same = 0, n = 0;
  for (const id of ['stockfish', 'wool', 'pearlshell', 'atlanticcod', 'halibut', 'butter']) for (let d = 1; d < 400; d += 7) { n++; if (Math.abs(T.daySwing(id, d) - M.todayMultOf(id, d)) < 1e-12) same++; }
  ok('the daily swing is the Driftwood Key stall\'s rule (market.js todayMultOf)', same === n, `${same}/${n}`);
  ok('a fish line swings as that fish does at home', T.daySwing('fish:atlanticcod', 9) === M.todayMultOf('atlanticcod', 9) && T.daySwing('fish:halibut', 9) === M.todayMultOf('halibut', 9));
  ok('and it is the Brightwater stall\'s swing for the same line', T.daySwing('pearlshell', 12) === CT.daySwing('pearlshell', 12));
  let lo = 9, hi = 0; for (let d = 1; d < 2000; d++) { const s = T.daySwing('wool', d); lo = Math.min(lo, s); hi = Math.max(hi, s); }
  ok('the swing stays within 15 % and uses most of it', lo >= 0.85 && hi <= 1.15 && lo < 0.87 && hi > 1.13, `${lo.toFixed(3)} .. ${hi.toFixed(3)}`);

  const rec = T.cleanStall(null), day = 5, now = 5.25;
  const first = T.stallQuote(rec, 'pearlshell', 1, day, now).total;
  T.applyStall(rec, 'pearlshell', 6, now);
  const after = T.stallQuote(rec, 'pearlshell', 1, day, now).total;
  ok('selling pearl shell lowers what the stall pays for the next one', after < first, `${first} -> ${after}`);
  const q6 = T.stallQuote(T.cleanStall(null), 'pearlshell', 6, day, now);
  ok('a load is priced shell by shell, each lower than the last', q6.units.every((u, i) => i === 0 || u <= q6.units[i - 1]) && q6.units[5] < q6.units[0], q6.units.join(' '));
  ok('and it recovers over the next days', T.stallQuote(rec, 'pearlshell', 1, day, now + 4).total > after);
  T.applyStall(rec, 'pearlshell', 500, now);
  ok('however much is sold, it still pays at least 55 %', T.stallQuote(rec, 'pearlshell', 1, day, now).total >= Math.floor(T.LINE.pearlshell.base * T.daySwing('pearlshell', day) * 0.55));

  const r2 = T.cleanStall(null), stock = T.LINE.stockfish.stock, ask0 = T.stallQuote(r2, 'stockfish', 1, day, now).total;
  ok('a line it sells starts full; a line it buys has no stock', T.stockLeft(r2, 'stockfish', now) === stock && T.stockLeft(r2, 'pearlshell', now) === 0);
  T.applyStall(r2, 'stockfish', -stock, now);
  ok('buying it out empties the stock and raises the price', T.stockLeft(r2, 'stockfish', now) === 0 && T.stallQuote(r2, 'stockfish', 1, day, now).total > ask0);
  ok('the town makes more over the days', T.stockLeft(r2, 'stockfish', now + 1) >= 1 && T.stockLeft(r2, 'stockfish', now + 14) === stock);
  T.applyStall(r2, 'butter', -500, now);
  ok('the price asked never passes 135 %', T.stallQuote(r2, 'butter', 1, day, now).total <= Math.ceil(T.LINE.butter.base * T.daySwing('butter', day) * 1.35));
  const rd = T.cleanStall(null);
  ok('the drysuit costs its one price on any day, with any trades, and is always in stock', T.applyStall(rd, 'drysuit', -5, now) === false && Object.keys(rd.mk).length === 0
    && [1, 2, 99, 400].every((d) => T.stallQuote(rd, 'drysuit', 1, d, now).total === T.LINE.drysuit.base) && T.stockLeft(rd, 'drysuit', now) === 1);
  ok('two records with the same trades give the same prices', JSON.stringify(T.stallQuote(rec, 'pearlshell', 3, day, now + 1)) === JSON.stringify(T.stallQuote(JSON.parse(JSON.stringify(rec)), 'pearlshell', 3, day, now + 1)));
  // Phase 14 (SH-01 step 2): changed on purpose: 'fish:snapper' is now a line (other waters' fish at 0.7), so the record keeps it; an unpriced fish is still dropped
  ok('a bad record cleans to an empty one (it keeps its own lines and fish it buys, drops the coral\'s lines and fish it does not buy)', JSON.stringify(T.cleanStall({ v: 1, mk: { pearlshell: [1, 2], salt: [3, 4], 'fish:snapper': [1, 1], 'fish:nothing': [1, 1], 'fish:halibut': [2, 2], tar: 'x' } })) === '{"v":1,"mk":{"pearlshell":[1,2],"fish:snapper":[1,1],"fish:halibut":[2,2]}}' && T.cleanStall(7).v === 1);
  const enc = T.encodeStall(rec, now + 1), dec = T.decodeStall(enc);
  ok('the host\'s record survives its co-op string', JSON.stringify(T.stallQuote(dec, 'pearlshell', 4, day, now + 2)) === JSON.stringify(T.stallQuote(rec, 'pearlshell', 4, day, now + 2)), enc);
  ok('a bad co-op string reads as a fresh stall', Object.keys(T.decodeStall('nonsense').mk).length === 0 && Object.keys(T.decodeStall(null).mk).length === 0);
}

// ---- 3. the stall at work (headless trade-ui.js)
const STALL_AT = { x: TOWN.stall.x, z: TOWN.stall.z };
function game({ coop = null, net = null } = {}) {
  const state = createGameState();
  state.save = () => true;
  state.g.money = 3000;
  const pantry = {};
  const cooking = { addIngredient: (id, n = 1) => { if (!PANTRY_BY[id]) return false; pantry[id] = (pantry[id] || 0) + n; return true; } };
  const economy = createEconomy({ state, coop: () => coop });
  const boat = { position: { x: STALL_AT.x + 30, z: STALL_AT.z } };
  globalThis.__tw = { cooking };
  const ui = createTradeUI({ state, economy, player: null, boat, coop: () => coop, net });
  return { state, economy, boat, ui, pantry, cooking };
}
const tNow = (s) => s.g.day + s.g.time / 1200;
{
  const G = game(), { state, ui, pantry } = G;
  ok('the stall opens as the north\'s (and the coral\'s too); an unknown region has none', ui.openStall('north', STALL_AT) === true && ui.stall === 'north' && ui.openStall('nowhere') === false);
  ui.openStall('north', STALL_AT);
  const body = ui.stallBody('north');
  ok('its panel reads in plain words: the quay, the keeper, the drysuit, the pearl shell', /at the quay|to the quay/.test(body) && body.includes(S.keeperName) && body.includes('Drysuit') && body.includes('Pearl shell') && !/jetty/.test(body), body.slice(0, 200));
  const r0 = ui.stallRecord('north');
  const q = T.stallQuote(r0, 'potato', 3, state.g.day, tNow(state));
  let res = ui.stallAct('north', 'st-buy', { line: 'potato', n: '3' });
  ok('buying three potatoes puts them in the pantry and pays the quote', !res.bad && pantry.potato === 3 && state.g.money === 3000 - q.total, res.note);
  ok('the stock goes down by three, in the save\'s record for the north (not the coral\'s)', T.stockLeft(state.g.regionTrade.north, 'potato', tNow(state)) === T.LINE.potato.stock - 3 && !(state.g.regionTrade.coral && Object.keys(state.g.regionTrade.coral.mk).length));
  res = ui.stallAct('north', 'st-buy', { line: 'stockfish', n: '2' });
  const sf = state.g.bag.filter((f) => f.speciesId === 'loot-stockfish');
  ok('stockfish goes in the bag as a find (tagged north) the home market buys', !res.bad && sf.length === 2 && sf[0].loot === 'north' && M.PRICES['loot-stockfish'].base > T.LINE.stockfish.base, res.note);
  res = ui.stallAct('north', 'st-buy', { line: 'wool', n: '1' }); const tar = ui.stallAct('north', 'st-buy', { line: 'tar', n: '1' });
  ok('wool and tar likewise', !res.bad && !tar.bad && state.g.bag.some((f) => f.speciesId === 'loot-wool') && state.g.bag.some((f) => f.speciesId === 'loot-tar'));
  state.g.money = 1;
  res = ui.stallAct('north', 'st-buy', { line: 'butter', n: '1' });
  ok('not enough money says so, with the price and the purse', res.bad && /Not enough money: 1 crock of butter cost \d+ coins and you have 1\./.test(res.note), res.note);
  res = ui.stallAct('north', 'st-buy', { line: 'drysuit', n: '1' });
  ok('and the drysuit, too, says its price', res.bad && /the drysuit costs 1800 coins and you have 1/.test(res.note) && !state.g.upgrades.drysuit, res.note);
  state.g.money = 3000;

  ok('no drysuit before: coldwater.js sees none', CW.hasDrysuit(state.g) === false);
  res = ui.stallAct('north', 'st-buy', { line: 'drysuit', n: '1' });
  ok('buying the drysuit costs 1800, sets state.g.upgrades.drysuit and coldwater.js reads it', !res.bad && state.g.money === 3000 - 1800 && state.g.upgrades.drysuit === 1 && CW.hasDrysuit(state.g) === true, res.note);
  ok('it moves nothing in the stall\'s record', !('drysuit' in state.g.regionTrade.north.mk));
  res = ui.stallAct('north', 'st-buy', { line: 'drysuit', n: '1' });
  ok('a second one is refused and costs nothing', res.bad && /already/.test(res.note) && state.g.money === 3000 - 1800, res.note);
  ok('the panel then says you have it', /You have it/.test(ui.stallBody('north')));

  res = ui.stallAct('north', 'st-find', { line: 'pearlshell', n: '1' });
  ok('pearl shell you do not have is not sold', res.bad && /no pearl shells/.test(res.note), res.note);
  state.g.bag.length = 0;   // (a small bag: room for the shells and the fish below)
  for (let i = 0; i < 3; i++) state.addLoot({ speciesId: 'loot-pearlshell', name: 'Pearl shell', length: 0.2, weight: 0.4, loot: 'coral' });
  const now = tNow(state), qs = T.stallQuote(ui.stallRecord('north'), 'pearlshell', 3, state.g.day, now), m0 = state.g.money;
  res = ui.stallAct('north', 'st-find', { line: 'pearlshell', n: '3' });
  ok('three pearl shells sell for the quote and leave the bag', !res.bad && state.g.money === m0 + qs.total && !state.g.bag.some((f) => f.speciesId === 'loot-pearlshell'), res.note);
  ok('and the stall pays less for the next', T.stallQuote(ui.stallRecord('north'), 'pearlshell', 1, state.g.day, now).total < qs.units[0]);
  res = ui.stallAct('north', 'st-find', { line: 'stockfish', n: '1' });
  ok('it does not buy back what it sells, nor cargo it does not want', res.bad && ui.stallAct('north', 'st-sell', { line: 'salt', n: '1' }).bad);

  state.g.bag.length = 0;
  state.addCatch({ speciesId: 'atlanticcod', name: 'Atlantic cod', length: 0.7, weight: 4, method: 'rod' });
  state.addCatch({ speciesId: 'herring', name: 'Atlantic herring', length: 0.27, weight: 0.2, method: 'rod' });
  state.addCatch({ speciesId: 'halibut', name: 'Atlantic halibut', length: 1.3, weight: 25, method: 'rod' });
  state.addCatch({ speciesId: 'snapper', name: 'Red snapper', length: 0.5, weight: 2, method: 'rod' });
  state.addCatch({ speciesId: 'bluestripesnapper', name: 'Bluestripe snapper', length: 0.35, weight: 0.8, method: 'rod' });
  for (const sp of ['atlanticcod', 'herring', 'halibut']) {
    const m1 = state.g.money, f = state.g.bag.find((x) => x.speciesId === sp);
    const expect = Math.max(1, Math.round(T.fishBase(f, state.freshness(f)) * T.daySwing(sp, state.g.day)));
    res = ui.stallAct('north', 'st-fish', { sp, n: '1' });
    ok(`a ${sp} sells at its own price and today\'s swing`, !res.bad && state.g.money === m1 + expect && !state.g.bag.some((x) => x.speciesId === sp), `${res.note} expect ${expect}`);
  }
  // Phase 14 (SH-01 step 2): changed on purpose. The stall used to refuse fish from other waters; it now buys any food fish at
  // STALL_RULES.other (0.7) of its catch.js price, so 'a home fish and a far coral fish are not bought here' became this check.
  for (const sp of ['snapper', 'bluestripesnapper']) {
    const f = state.g.bag.find((x) => x.speciesId === sp), m2 = state.g.money, P2 = ZONE_PRICES[sp];
    const want = Math.max(1, Math.round((P2.base + P2.perKg * f.weight) * state.freshness(f) * T.STALL_RULES.other * T.daySwing(sp, state.g.day)));
    res = ui.stallAct('north', 'st-fish', { sp, n: '1' });
    ok(`a ${sp} from other waters is bought at 0.7 of its price`, T.STALL_RULES.other === 0.7 && !res.bad && state.g.money === m2 + want && !state.g.bag.some((x) => x.speciesId === sp), `${res.note} expect ${want}`);
  }
  ok('the stall\'s record only holds its own lines', Object.keys(state.g.regionTrade.north.mk).every((k) => T.lineOf(k)));
  ui.close();
}

// ---- 4. co-op: the host's stall
{
  const W = {}, reqs = [];
  const hostNet = { onRequest: (fn) => reqs.push(fn) };
  const hub = (mode) => ({ mode, publish: (k, v) => { if (mode === 'host') { if (v === null) delete W[k]; else W[k] = v; } }, hostW: (k) => (mode === 'guest' ? W[k] ?? null : null),
    send: (kind, args) => { for (const fn of reqs) fn('guest-1', { k: kind, ...args }); } });
  const H = game({ coop: hub('host'), net: hostNet });
  H.ui.regionTick(0, 'north');   // hooks the host's net
  H.ui.stallAct('north', 'st-buy', { line: 'milk', n: '5' });
  ok('the host publishes its stall', typeof W['rstall_north'] === 'string' && W['rstall_north'].includes('milk='), W['rstall_north']);
  const Gst = game({ coop: hub('guest') });
  ok('a guest sees the host\'s stock, not its own', T.stockLeft(Gst.ui.stallRecord('north'), 'milk', tNow(Gst.state)) === T.LINE.milk.stock - 5);
  const gm = Gst.state.g.money;
  const res = Gst.ui.stallAct('north', 'st-buy', { line: 'milk', n: '2' });
  ok('a guest\'s purchase is the guest\'s: its pantry and its money', !res.bad && Gst.pantry.milk === 2 && Gst.state.g.money < gm && H.pantry.milk === 5, res.note);
  ok('and it reaches the host\'s record', T.stockLeft(H.state.g.regionTrade.north, 'milk', tNow(H.state)) === T.LINE.milk.stock - 7);
  ok('the guest\'s own save keeps no stall record', !Gst.state.g.regionTrade);
  ok('the host republishes, so every guest sees the same stock', T.stockLeft(T.decodeStall(W['rstall_north']), 'milk', tNow(H.state)) === T.LINE.milk.stock - 7);
  const gs = Gst.ui.stallAct('north', 'st-buy', { line: 'drysuit', n: '1' });
  ok('a guest buys its own drysuit: its suit and its money, the host\'s stay as they were', !gs.bad && Gst.state.g.upgrades.drysuit === 1 && !H.state.g.upgrades.drysuit && CW.hasDrysuit(Gst.state.g) && !CW.hasDrysuit(H.state.g) && !('drysuit' in H.state.g.regionTrade.north.mk));
  for (let i = 0; i < 2; i++) Gst.state.addLoot({ speciesId: 'loot-pearlshell', name: 'Pearl shell', length: 0.2, weight: 0.4, loot: 'coral' });
  const sold = Gst.ui.stallAct('north', 'st-find', { line: 'pearlshell', n: '2' });
  ok('a guest\'s pearl shells sold reach the host\'s record', !sold.bad && H.state.g.regionTrade.north.mk.pearlshell && H.state.g.regionTrade.north.mk.pearlshell[0] > 1.9);
  for (const fn of reqs) { fn('g', { k: 'rstall', r: 'north', l: 'gold', n: 3 }); fn('g', { k: 'rstall', r: 'north', l: 'salt', n: 1 }); fn('g', { k: 'rstall', r: 'north', l: 'tar', n: 1e6 }); fn('g', { k: 'rstall', r: 'north', l: 'drysuit', n: 1 }); fn('g', { k: 'rstall', r: 'mars', l: 'tar', n: 1 }); }
  ok('the host ignores a request it cannot trust (another stall\'s line, too much, nothing it trades)', Object.keys(H.state.g.regionTrade.north.mk).every((k) => ['milk', 'pearlshell'].includes(k)), JSON.stringify(H.state.g.regionTrade.north.mk));
  ok('the coral stall keeps its own record apart from the north\'s', !H.state.g.regionTrade.coral || Object.keys(H.state.g.regionTrade.coral.mk).length === 0);
}

// ---- 5. the keeper and the shed
{
  const ev = new Map(), inter = [], toasts = [], opened = [], yards = [];
  let h = 10;
  const state = { hour: () => h, on: (k, fn) => { ev.set(k, fn); return () => ev.delete(k); }, addInteractable: (it) => { inter.push(it); return () => inter.splice(inter.indexOf(it), 1); } };
  const sys = T.installTrade({ state, journal: { toast: (t) => toasts.push(t) }, trade: { openStall: (r, at) => { opened.push([r, at]); return true; } }, yard: { open: (w) => { yards.push(w); return true; } } },
    { stall: TOWN.stall, shed: TOWN.shed });
  ev.get('villagerTalk')({ region: 'north', who: KEEPER, n: 1 });
  ok('talking to the keeper in the morning opens her stall where it stands', opened.length === 1 && opened[0][0] === 'north' && opened[0][1].x === TOWN.stall.x && opened[0][1].z === TOWN.stall.z);
  ev.get('villagerTalk')({ region: 'north', who: 'ragna', n: 1 });
  ev.get('villagerTalk')({ region: 'coral', who: KEEPER, n: 1 });
  ok('talking to anyone else, or to someone of that name in the coral chain, does not', opened.length === 1);
  h = 14; ev.get('villagerTalk')({ region: 'north', who: KEEPER, n: 2 });
  ok('she keeps the stall in the afternoon too', opened.length === 2);
  h = 12.5; ev.get('villagerTalk')({ region: 'north', who: KEEPER, n: 3 });
  ok('at midday, at the smokehouse, she says her hours instead', opened.length === 2 && toasts[0] === 'The stall is closed. Brenna keeps the stall from 6:30 in the morning until noon, and again from 1:00 in the afternoon until 6:30 in the evening.', toasts[0]);
  h = 20; ev.get('villagerTalk')({ region: 'north', who: KEEPER, n: 4 });
  ok('after dusk likewise', opened.length === 2 && toasts.length === 2);
  const d = PEOPLE.find((P) => P.id === KEEPER).day;
  ok('her hours are people.js\'s day, to the minute: 6:30 to 12, and 13 to 18:30', JSON.stringify(T.stallSpans()) === '[[6.5,12],[13,18.5]]' && d.filter((p) => p.at === 'stall').length === 2
    && T.keeperAtStall(6.5) && T.keeperAtStall(11.9) && !T.keeperAtStall(12) && !T.keeperAtStall(12.9) && T.keeperAtStall(13) && T.keeperAtStall(18.4) && !T.keeperAtStall(18.5) && !T.keeperAtStall(3));
  const it = inter.find((x) => x.id === 'ravenhithe-shed');
  ok('the shed has an E at its door that answers only in the north', it && it.region === 'north' && it.x === TOWN.shed.door.x && it.z === TOWN.shed.door.z && /boat shed/.test(it.label));
  it.use();
  ok('E at the shed opens the shipyard as the north yard, at its slip', yards.length === 1 && yards[0].yard === 'north' && yards[0].x === TOWN.shed.slip.x && yards[0].z === TOWN.shed.slip.z && yards[0].r > 0 && /boat shed/.test(yards[0].name), JSON.stringify(yards[0]));
  const cooked = []; const sysK = T.installTrade({ state: { addInteractable: state.addInteractable }, cooking: { open: (k, st) => { cooked.push(st); return true; } } }, { hall: TOWN.hall, smokehouse: TOWN.smokehouse, racks: TOWN.racks });
  const kit = ['ravenhithe-hearth', 'ravenhithe-smokehouse', 'ravenhithe-racks'].map((id) => inter.find((x) => x.id === id));
  kit.forEach((k) => k && k.use());
  ok('the hall hearth, the smokehouse and the racks are E places of the north that open the cooking panel as hearth, smoker and racks', kit.every((k) => k && k.region === 'north') && cooked.join() === 'hearth,smoker,racks' && kit[0].x === TOWN.hall.x, cooked.join());
  sysK.dispose();
  sys.hide(true); it.use(); ev.get('villagerTalk')({ region: 'north', who: KEEPER, n: 5 });
  ok('hidden (the player is elsewhere), neither the shed nor the stall opens', yards.length === 1 && opened.length === 2 && it.enabled() === false);
  sys.dispose();
  ok('disposed, it leaves no E and no listener behind', !inter.length && !ev.has('villagerTalk'));

  const fj = Y.tierOf('fjordboat'), real = T.yardTiers(Y.TIERS, 'north');
  ok('the shed lists the fjord boat and no other', fj >= 0 && JSON.stringify(real) === JSON.stringify([fj]) && Y.TIERS[fj].regionYard === 'north' && Y.listedAt(Y.TIERS[fj], 'north'), real.join());
  ok('the home yard and the coral yard do not list her', !Y.listedAt(Y.TIERS[fj], null) && !Y.listedAt(Y.TIERS[fj], 'coral') && !Y.listedAt(Y.TIERS[fj], undefined));
  ok('the shed does not sell the home boats nor the reef outrigger', Y.TIERS.every((Tt, i) => i === fj || !Y.listedAt(Tt, 'north')));
  ok('the place handed to the yard names it and the region', T.shedWhere({ slip: { x: 1, z: 2 } }).yard === 'north' && T.shedWhere(null) === null && /Ravenhithe boat shed/.test(T.TRADE.yard.name));
}

// ---- 6. home and the coral chain unchanged; the recipes line up
{
  ok('the home yard lists every boat it listed before', Y.TIERS.filter((Tt) => !Tt.regionYard).every((Tt) => Y.listedAt(Tt, null)));
  const before = { ...ZONE_PRICES, ...LOOT_PRICES };
  const extra = Object.keys(M.PRICES).filter((k) => !(k in before) && !['sardine', 'clownfish', 'snapper', 'tuna'].includes(k));
  ok('the home market gains only the three Ravenhithe finds (with the two of Brightwater)', extra.sort().join() === [...Object.keys(CT.FIND_PRICES), ...Object.keys(T.FIND_PRICES)].sort().join(), extra.join());
  ok('and every other price is as it was', Object.keys(before).every((k) => M.PRICES[k] === before[k] || JSON.stringify(M.PRICES[k]) === JSON.stringify(before[k])));
  ok('the coral stall\'s lists and its keeper\'s hours are as they were', CT.LINES.map((l) => l.id).join() === 'salt,rope,iron,driedfish,coconut,taro,pandanus,mat,pearlshell,live-shrimp,live-crab,live-sardine,popper' && CT.hoursText() === 'Akesin keeps the stall from 6:30 in the morning until 6:30 in the evening.');
  ok('the home market sells the same cooking pantry at home and Gullhaven', ['lime', 'onion', 'salt', 'taro'].every((id) => PANTRY_BY[id]) && !PANTRY_BY.potato.at.match(/home|gull|both/));
  const here = PKG.recipes;
  ok('the five recipes: the package\'s list, each dish in the cookbook, each teacher a person who teaches it', here === NR.RECIPES && here.length === 5 && here.every((t) => K.RECIPE_BY[t.id] && K.RECIPE_BY[t.id].region === 'north' && PEOPLE.find((P) => P.id === t.teach && P.teach === t.id) && TEACHERS[t.id] === t.teach));
  ok('they are fish soup, stockfish, smoked herring, the hot drink and buttered halibut, taught by Ragna, Eskil, Tove, Margit and Jorund', here.map((t) => `${t.id}:${t.teach}`).join() === 'fishsoup:ragna,stockfish:eskil,smokedherring:tove,crowberrydrink:margit,butteredhalibut:jorund');
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);

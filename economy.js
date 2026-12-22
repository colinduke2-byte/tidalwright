// Tidewright trade economy (Phase 7, agent market): island prices that move with supply and demand, island requests,
// trade runs and cargo in the boat's hold. Source: docs/drafts/phase7-trade-economy.md, docs/COOKING-TRADE.md section 6.
//
// THE API (the one place the traders, the workshop and the co-op stall call; everything else here serves it)
//
//   const economy = createEconomy({ state, net = null, boatId = () => 'sloop' });   (window.__tw.economy)
//     (coop: () => coopHub.inst by default, the co-op hub of coophome.js; tests pass their own)
//
//   economy.quote(market, good, qty = 1, side = 'sell')
//       -> { ok, reason?, units: [coins per parcel...], total, steps: [[n, coins each], ...] }
//       What `market` pays for qty fresh parcels (side 'sell': you sell to it) or asks for them (side 'buy'). Every parcel
//       of a big load is priced on its own, so the whole load is quoted before you agree. Nothing changes.
//   economy.quoteCargo(market, good, qty)   the same for the parcels you carry: oldest first, freshness included.
//   economy.sell(market, good, qty)  -> { ok, coins, sold, profit, text } | { ok: false, reason }
//       Takes qty parcels of good from the cargo of the boat you sail, pays the coins (state.addMoney), records the
//       supply. The caller decides whether the player is at that market (trade-ui.js checks the boat is at the landing).
//   economy.buy(market, good, qty)   -> { ok, coins, text } | { ok: false, reason }   pays and loads the hold (if it fits).
//   economy.requests(market)         -> [{ key, id, by, market, good, qty, text, due, pay, extra, booked, done, open }]
//       the request posted at that market now, plus the ones you booked there. book(key) holds one until its deadline;
//       deliver(key) hands the cargo over and pays (coins, and the extra: a parcel or a keepsake).
//   economy.cargo()                  -> [{ good, name, n, kg, fresh, at }]  the hold's cargo, grouped by good
//   economy.cargoKg() / cargoCount(good)
//   economy.addCargo(good, n, { at, cost }) -> parcels that fit     economy.takeCargo(good, n) -> parcels taken
//       for other modules: the workshop takes coir rope, sailcloth and pins as materials, a trader ship hands over goods.
//   economy.addMarket(id, { name, makes: [good], wants: [good] })   another place that trades (a trader ship, a stall).
//   economy.priceTable(market)       -> [{ good, name, sell, buy }]  one-parcel prices now (for boards and the map)
//   economy.seen(market)             -> { day, prices: { good: sell } } | null   the last prices the player saw there
//   economy.onChange(fn)             -> unsubscribe;  economy.update(dt) once per frame (co-op publishing, deadlines)
//
// Markets are the atlas island ids: home (Driftwood Key), atoll (Palm Ring), volcano (Emberpeak), mangrove (Tangle Isles),
// cliffs (Gullhaven), cays (Lantern Cays), whalebone (Whalebone). Stillwater Rock (kelprock) has nobody to trade with.
//
// THE RULES (every number in ECON below)
//  - Each good is made on one island and wanted on others. The maker sells it at its table price and buys it back for less
//    (ECON.role.made.sell); an island that wants it pays ECON.role.wanted.sell times the table price; anywhere else pays a
//    little over the table price. Goods are bought only where they are made.
//  - Supply: a market wants `want` parcels of a good at its best price. Each further lot of `want` parcels sells one step
//    lower (ECON.sellSteps; the last step holds). A maker has `stock` parcels at its price; each further lot costs more
//    (ECON.buySteps). Selling in small batches draws on the same demand as one big sale.
//  - Recovery: the island works through what you sold at `use` parcels a day, and makes `make` parcels a day of what you
//    bought, until its price is back where it was.
//  - A small daily swing (ECON.swing) per market and good, the same for every player on the same day.
//  - Spoiling: perishable cargo loses value after a while (ECON.spoil); preserved and dry goods never do.
//  - Requests: each market posts one request at a time from the draft's list; it stays up for ECON.request.days days and
//    pays ECON.request.mult times what the market would pay, plus an extra. Book one and it is held for you until it is due.
//
// Save: state.g.economy (see cleanEconomy): { v, mk: { 'market.good': [pressure, day] }, cargo: { boatId: [lots] },
//   booked: [...], done: [keys], keeps: [ids], seen: {}, stats }. A save without it is a game with no trade yet.
//   Cargo is kept per boat (by its shipyard id), so it stays aboard the boat it was loaded into.
// Co-op: the host owns the prices. The host publishes the supply records as w.econ; a guest prices from them, and a guest's
//   sale or purchase is sent to the host (net.request 'econ') so the host's records move. Money, cargo and requests stay in
//   each player's own save. Requests are posted by the day number, so everyone sees the same ones.
//
// Pure rules (no DOM, no three.js) are exported for the node tests: tests/econ/trade-test.mjs.

import { coopHub } from './coophome.js';

const DAY_S = 20 * 60;   // state.js DAY_SECONDS (kept here so this file needs nothing from state.js)

// ═════════════════════════════ THE TABLE (every number of the trade economy) ═════════════════════════════
export const ECON = {
  kg: { light: 3, medium: 8, heavy: 20 },          // one parcel with its container, kg
  want: { light: 16, medium: 12, heavy: 12 },       // (twice what it was: a bigger hold must be worth filling) parcels a market takes at its best price, by weight class
  stockK: 4,                                        // a maker holds want x stockK parcels at its price
  role: {
    made: { sell: 0.7, buy: 1 },                    // the maker: buys back for 0.7, sells at the table price
    wanted: { sell: 1.6 },                          // an island that needs it (the draft's salt: 10 at the cays, 16 at the Key)
    other: { sell: 1.15 },                          // anywhere else
  },
  sellSteps: [1, 0.85, 0.5],                         // each further lot of `want` parcels (the draft's flooded market: 16, 11, 6)
  trusted: [1.5, 2],                                // times `want` for a captain with 35 and with 80 reputation in Gullhaven
  buySteps: [1, 1.2, 1.5],                          // each further lot of `stock` parcels bought from the maker
  use: 0.5,                                         // a market works through want x use parcels a day of what you sold it
  make: 0.25,                                       // a maker makes stock x make parcels a day of what you bought
  swing: 0.08,                                      // +/- daily swing per market and good
  spoil: {                                          // freshness of perishable cargo: full for `keep` days, then down by `rate` a day
    hours: { keep: 0.25, rate: 1.2 }, days: { keep: 1.5, rate: 0.25 }, weeks: { keep: 10, rate: 0.05 }, floor: 0.3,
  },
  request: { every: 4, days: 3, mult: 1.3, maxBooked: 3, fresh: 0.5 },   // fresh: the least freshness a request accepts
  reach: 120,                                       // m: the boat must lie this close to a landing to load or unload
  coopEvery: 2,                                     // s between the host's publishes and a guest's reads
  coopMax: 24,                                      // supply records the host publishes (the busiest first)
  tradedMax: 20,                                    // parcels one trading-ship deal can move an island's supply by (traders.js deals in lots of a few)
  keepDone: 60,                                     // finished request keys kept in the save
  partResale: 0.5,                                  // a boat part's fair price between players: this share of its shipyard price
};

export const MARKET_NAMES = {
  home: 'Driftwood Key', atoll: 'Palm Ring', volcano: 'Emberpeak', mangrove: 'Tangle Isles', cliffs: 'Gullhaven',
  cays: 'Lantern Cays', whalebone: 'Whalebone',
};
export const ISLAND_MARKETS = Object.keys(MARKET_NAMES);

// The trade goods (the draft's table; prices are the maker's price per parcel). The draft's fresh reef fish is left out:
// fish are sold at the fish stalls (market.js, cooking.js), which have their own supply rule.
// spoils: hours | days | weeks | never. w: light | medium | heavy.
export const GOODS = [
  { id: 'mullet', name: 'Smoked mullet', parcel: 'wrapped portion', price: 30, spoils: 'days', w: 'light', made: 'home', wanted: ['cliffs', 'cays', 'whalebone'] },
  { id: 'saltfish', name: 'Salt fish', parcel: 'dry bundle', price: 28, spoils: 'weeks', w: 'medium', made: 'cays', wanted: ['volcano', 'mangrove', 'cliffs'] },
  { id: 'breadfruit', name: 'Breadfruit', parcel: 'small basket', price: 16, spoils: 'days', w: 'medium', made: 'home', wanted: ['cliffs', 'cays', 'whalebone'] },
  { id: 'mangoes', name: 'Mangoes', parcel: 'small basket', price: 18, spoils: 'days', w: 'medium', made: 'home', wanted: ['cliffs', 'cays'] },
  { id: 'limes', name: 'Limes', parcel: 'small basket', price: 16, spoils: 'weeks', w: 'medium', made: 'volcano', wanted: ['cliffs', 'home', 'whalebone'] },
  { id: 'ginger', name: 'Fresh ginger', parcel: 'wrapped bundle', price: 17, spoils: 'days', w: 'light', made: 'volcano', wanted: ['cliffs', 'home'] },
  { id: 'coffee', name: 'Dried coffee beans', parcel: 'small sack', price: 42, spoils: 'never', w: 'medium', made: 'volcano', wanted: ['cliffs', 'whalebone'] },
  { id: 'nutmeg', name: 'Whole nutmeg', parcel: 'cloth pouch', price: 38, spoils: 'never', w: 'light', made: 'volcano', wanted: ['cliffs', 'home'] },
  { id: 'cacao', name: 'Dried cacao beans', parcel: 'small sack', price: 36, spoils: 'never', w: 'medium', made: 'volcano', wanted: ['cliffs', 'home'] },
  { id: 'coconuts', name: 'Whole coconuts', parcel: 'tied bundle', price: 15, spoils: 'weeks', w: 'medium', made: 'atoll', wanted: ['cliffs', 'whalebone', 'cays'] },
  { id: 'cocowater', name: 'Fresh coconut water', parcel: 'stoppered jug', price: 14, spoils: 'hours', w: 'medium', made: 'atoll', wanted: ['cliffs', 'home'] },
  { id: 'cocoatea', name: 'Cocoa tea', parcel: 'lidded jug', price: 18, spoils: 'hours', w: 'medium', made: 'cliffs', wanted: ['home', 'cays'] },
  { id: 'salt', name: 'Coarse sea salt', parcel: 'small sack', price: 10, spoils: 'never', w: 'heavy', made: 'cays', wanted: ['home', 'volcano', 'mangrove'] },
  { id: 'coir', name: 'Coir rope', parcel: 'coil', price: 27, spoils: 'never', w: 'medium', made: 'atoll', wanted: ['cliffs', 'mangrove', 'home'] },
  { id: 'baskets', name: 'Woven reed baskets', parcel: 'nested pair', price: 21, spoils: 'never', w: 'light', made: 'mangrove', wanted: ['atoll', 'volcano', 'cliffs'] },
  { id: 'planks', name: 'Seasoned planks', parcel: 'strapped bundle', price: 44, spoils: 'never', w: 'heavy', made: 'whalebone', wanted: ['home', 'cliffs', 'mangrove'] },
  { id: 'sailcloth', name: 'Sailcloth', parcel: 'cut length', price: 38, spoils: 'never', w: 'medium', made: 'cliffs', wanted: ['whalebone', 'home', 'volcano'] },
  { id: 'pins', name: 'Salvaged bronze pins', parcel: 'sorted pouch', price: 32, spoils: 'never', w: 'medium', made: 'whalebone', wanted: ['cliffs', 'home'],
    note: 'From working wrecks the harbour office has cleared.' },
  { id: 'adze', name: 'Handled adze', parcel: 'one tool', price: 54, spoils: 'never', w: 'medium', made: 'cliffs', wanted: ['home', 'whalebone', 'mangrove'] },
  { id: 'pot', name: 'Earthenware cooking pot', parcel: 'straw-wrapped', price: 32, spoils: 'never', w: 'medium', made: 'cliffs', wanted: ['atoll', 'home', 'cays'] },
  { id: 'fevergrass', name: 'Dried fever grass', parcel: 'apothecary bundle', price: 16, spoils: 'weeks', w: 'light', made: 'home', wanted: ['cliffs', 'whalebone'] },
  { id: 'sheepskin', name: 'Tanned sheepskin', parcel: 'rolled hide', price: 34, spoils: 'never', w: 'medium', made: 'whalebone', wanted: ['cliffs', 'home'] },
  { id: 'copper', name: 'Salvaged copper sheathing', parcel: 'flat bundle', price: 60, spoils: 'never', w: 'heavy', made: 'whalebone', wanted: ['cliffs', 'home'],
    note: 'From working wrecks the harbour office has cleared.' },
];
export const GOOD = Object.fromEntries(GOODS.map((g) => [g.id, g]));

// Island requests (the draft's section 3). keep: a keepsake (recorded, and announced with state.emit('econ-keepsake', id, text)
// for modules that give it a use); cargo: [good, n] loaded into the hold instead.
export const REQUESTS = [
  { id: 'morwenna', by: 'Morwenna', market: 'cliffs', good: 'planks', qty: 2, text: 'Two bundles of seasoned planks for the loose quay boards.',
    extra: { text: 'Use of the inner unloading berth while the work lasts', keep: 'inner-berth' } },
  { id: 'endellion', by: 'Endellion', market: 'cliffs', good: 'limes', qty: 1, text: 'A basket of limes for the market supper.',
    extra: { text: 'A lidded earthenware pot', cargo: ['pot', 1] } },
  { id: 'tilda', by: 'Tilda', market: 'home', good: 'salt', qty: 6, text: 'Six sacks of coarse salt before the dawn mullet landing.',
    extra: { text: 'Her recipe for smoked mullet and breadfruit', keep: 'recipe-mullet-breadfruit' } },
  { id: 'maud', by: 'Maud', market: 'home', good: 'cacao', qty: 1, text: 'A sack of cacao beans for the garden supper.',
    extra: { text: 'Her cocoa tea recipe', keep: 'recipe-cocoa-tea' } },
  { id: 'lucia', by: 'Lucía Vidal', market: 'atoll', good: 'pot', qty: 2, text: 'Two straw-wrapped cooking pots by the market morning.',
    extra: { text: 'A bundle of coconuts packed for sea', cargo: ['coconuts', 1] } },
  { id: 'delphine', by: 'Delphine James', market: 'atoll', good: 'coir', qty: 2, text: 'Two coils of coir rope at the inner landing.',
    extra: { text: 'Palm mats for lining the hold', keep: 'palm-mats' } },
  { id: 'ada', by: 'Ada Marrow', market: 'cays', good: 'sailcloth', qty: 1, text: 'A dry length of sailcloth for the keeper\'s rain awning.',
    extra: { text: 'A hooded oil lantern', keep: 'hooded-lantern' } },
  { id: 'awa', by: 'Awa Diop', market: 'cays', good: 'breadfruit', qty: 2, text: 'Two baskets of breadfruit before the salt crews finish.',
    extra: { text: 'A sack of salt kept dry for the return run', cargo: ['salt', 1] } },
  { id: 'rafael', by: 'Rafael Soto', market: 'mangrove', good: 'pins', qty: 1, text: 'A pouch of sorted bronze pins for the boardwalk.',
    extra: { text: 'A nested pair of reed baskets', cargo: ['baskets', 1] } },
  { id: 'osei', by: 'Osei Grant', market: 'mangrove', good: 'adze', qty: 1, text: 'A handled adze for a new landing post.',
    extra: { text: 'A short mooring line with a spliced eye', keep: 'mooring-line' } },
  { id: 'femi', by: 'Femi Adebayo', market: 'whalebone', good: 'sailcloth', qty: 1, text: 'A length of sailcloth to patch the lugger\'s sail.',
    extra: { text: 'A white cedar oar blank', keep: 'oar-blank' } },
  { id: 'salome', by: 'Salome King', market: 'volcano', good: 'pot', qty: 2, text: 'Two cooking pots for the first-rain supper.',
    extra: { text: 'A tray of chilli seedlings for Driftwood Key', keep: 'chilli-seedlings' } },
];
export const REQUEST = Object.fromEntries(REQUESTS.map((r) => [r.id, r]));

// The draft's trade routes (section 4), shown on the trade panel as suggestions.
export const ROUTES = [
  { name: 'Salt for fish', text: 'Salt from the Lantern Cays to Driftwood Key, back with smoked mullet. The cays\' shallow approach is awkward in a swell.' },
  { name: 'Coffee and canvas', text: 'Coffee and nutmeg from Emberpeak to Gullhaven, back with sailcloth and tools. Keep the beans out of the rain.' },
  { name: 'Pots for palms', text: 'Pots from Gullhaven to Palm Ring, back with coconuts and coir rope. Mind the swell on the outer bar.' },
  { name: 'Pins for baskets', text: 'Pins and planks from Whalebone to the Tangle Isles, back with baskets that ride light.' },
  { name: 'Timber and copper', text: 'Planks and cleared salvage from Whalebone to Gullhaven, back with sailcloth and pots. A loaded boat needs a settled window.' },
];

// ═════════════════════════════ pure rules ═════════════════════════════
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

/** Markets: the islands (from the goods table) and any added with addMarket. { id: { name, makes: Set, wants: Set } } */
export function islandMarkets() {
  const M = {};
  for (const id of ISLAND_MARKETS) M[id] = { id, name: MARKET_NAMES[id], makes: new Set(), wants: new Set() };
  for (const g of GOODS) { M[g.made].makes.add(g.id); for (const w of g.wanted) M[w].wants.add(g.id); }
  return M;
}
export const MARKETS = islandMarkets();

/** 'made' | 'wanted' | 'other' | null (no such market or good). */
export function roleOf(market, good, markets = MARKETS) {
  const M = markets[market]; if (!M || !GOOD[good]) return null;
  return M.makes.has(good) ? 'made' : M.wants.has(good) ? 'wanted' : 'other';
}
export const wantOf = (good) => ECON.want[GOOD[good].w];
export const stockOf = (good) => wantOf(good) * ECON.stockK;
export const kgOf = (good) => ECON.kg[GOOD[good].w];

/** The daily swing of a market and good on a day: 1 +/- ECON.swing. The same for every player. */
export function daySwing(market, good, day) {
  let s = (Math.imul((day | 0) + 31, 374761393) + Math.imul(hashStr(market + '.' + good), 668265263)) >>> 0;
  s = Math.imul(s ^ (s >>> 13), 1274126177) >>> 0; s = (s ^ (s >>> 16)) >>> 0;
  return 1 - ECON.swing + 2 * ECON.swing * (s / 4294967296);
}

/** The supply pressure of a record [p, t] at time `now` (days): sold parcels (p > 0) are used up, bought ones (p < 0) made again. */
export function pressureAt(rec, good, now) {
  if (!rec) return 0;
  const p = +rec[0] || 0, dt = Math.max(0, now - (+rec[1] || 0));
  if (p > 0) return Math.max(0, p - wantOf(good) * ECON.use * dt);
  if (p < 0) return Math.min(0, p + stockOf(good) * ECON.make * dt);
  return 0;
}
const stepAt = (steps, i) => steps[Math.min(steps.length - 1, Math.max(0, i))];

/** Base one-parcel price (before supply) at a market on a day. side 'sell': what it pays; 'buy': what it asks (null if it does not sell it). */
export function basePrice(market, good, side, day, { swing = true, markets = MARKETS } = {}) {
  const role = roleOf(market, good, markets); if (!role) return null;
  const G = GOOD[good];
  let k;
  if (side === 'buy') { if (role !== 'made') return null; k = ECON.role.made.buy; }
  else k = ECON.role[role].sell;
  return G.price * k * (swing ? daySwing(market, good, day) : 1);
}

/**
 * The price of each of qty parcels at pressure p. side 'sell' (you sell): the k-th parcel is priced at step
 * floor((p + k) / want); side 'buy': at step floor((-p + k) / stock). Rounded to whole coins, never under 1.
 * fresh: optional array of freshness per parcel (sell side).
 */
export function unitPrices(base, good, side, p, qty, fresh = null, more = 1) {
  const out = [];
  if (base == null || !(qty > 0)) return out;
  for (let k = 0; k < qty; k++) {
    let m;
    if (side === 'buy') m = stepAt(ECON.buySteps, Math.floor((Math.max(0, -p) + k) / stockOf(good)));
    else m = stepAt(ECON.sellSteps, Math.floor((Math.max(0, p) + k) / (wantOf(good) * more)));
    const f = fresh ? (fresh[k] ?? 1) : 1;
    out.push(Math.max(1, Math.round(base * m * f)));
  }
  return out;
}
/** Group equal neighbouring unit prices: [[n, each], ...] (for "6 at 16, 6 at 11, 12 at 6"). */
export function stepsOf(units) {
  const out = [];
  for (const u of units) { const l = out[out.length - 1]; if (l && l[1] === u) l[0]++; else out.push([1, u]); }
  return out;
}
/** The words for a quote's steps: "6 at 16, 6 at 11 and 12 at 6 coins". */
export function stepsText(steps) {
  const parts = steps.map(([n, c]) => `${n} at ${c}`);
  return (parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0] || '') + (parts.length ? ' coins' : '');
}

/** Freshness 1..floor of cargo bought at day t, at now. */
export function freshAt(good, t, now) {
  const S = ECON.spoil[GOOD[good] ? GOOD[good].spoils : 'never'];
  if (!S) return 1;
  const age = Math.max(0, now - t);
  return clamp(1 - Math.max(0, age - S.keep) * S.rate, ECON.spoil.floor, 1);
}
/** Days until cargo starts to lose value (Infinity for goods that keep). */
export function keepsFor(good, t, now) {
  const S = ECON.spoil[GOOD[good] ? GOOD[good].spoils : 'never'];
  return S ? Math.max(0, S.keep - Math.max(0, now - t)) : Infinity;
}

/** The request posted at a market on a day (or null): one at a time, every ECON.request.every days, up for ECON.request.days. */
export function postedRequest(market, day) {
  const list = REQUESTS.filter((r) => r.market === market); if (!list.length) return null;
  const off = ISLAND_MARKETS.indexOf(market) % ECON.request.every;
  const c = Math.floor((day - 1 + off) / ECON.request.every);
  const postDay = c * ECON.request.every - off + 1;
  const due = postDay + ECON.request.days - 1;
  if (day > due) return null;
  const R = list[((c % list.length) + list.length) % list.length];
  return { R, key: `${R.id}:${c}`, postDay, due };
}
/** What a request pays in coins: qty x what its island pays for the good (no swing, no supply) x ECON.request.mult.
 *  (Delphine James asks Palm Ring's own coir rope to the inner landing: that pays on Palm Ring's own price.) */
export function requestPay(R) {
  const role = roleOf(R.market, R.good), k = role === 'made' ? ECON.role.made.buy : ECON.role[role].sell;
  return Math.round(R.qty * GOOD[R.good].price * k * ECON.request.mult);
}

// ═════════════════════════════ save ═════════════════════════════
export function emptyEconomy() {
  return { v: 1, mk: {}, cargo: {}, booked: [], done: [], keeps: [], seen: {}, stats: { bought: 0, sold: 0, profit: 0, runs: 0, best: 0, delivered: 0 } };
}
const cleanLot = (l) => (l && GOOD[l.g] && Number.isFinite(l.n) && l.n >= 1
  ? { g: l.g, n: Math.floor(l.n), t: Number.isFinite(l.t) ? l.t : 0, c: Number.isFinite(l.c) ? Math.max(0, l.c) : 0, at: typeof l.at === 'string' ? l.at.slice(0, 24) : '' } : null);
/** Repair a saved record (or start one): unknown goods, broken numbers and lots are dropped. */
export function cleanEconomy(e) {
  const out = emptyEconomy();
  if (!e || typeof e !== 'object') return out;
  if (e.mk && typeof e.mk === 'object') for (const k of Object.keys(e.mk)) {
    const r = e.mk[k], good = k.split('.')[1];
    if (GOOD[good] && Array.isArray(r) && Number.isFinite(r[0]) && Number.isFinite(r[1])) out.mk[k] = [clamp(r[0], -1000, 1000), r[1]];
  }
  if (e.cargo && typeof e.cargo === 'object') for (const b of Object.keys(e.cargo)) {
    if (!Array.isArray(e.cargo[b])) continue;
    const lots = e.cargo[b].map(cleanLot).filter(Boolean); if (lots.length) out.cargo[b.slice(0, 24)] = lots;
  }
  if (Array.isArray(e.booked)) out.booked = e.booked.filter((b) => b && REQUEST[b.id] && typeof b.key === 'string' && Number.isFinite(b.due)).slice(0, ECON.request.maxBooked)
    .map((b) => ({ key: b.key, id: b.id, due: b.due }));
  if (Array.isArray(e.done)) out.done = e.done.filter((k) => typeof k === 'string').slice(-ECON.keepDone);
  if (Array.isArray(e.keeps)) out.keeps = [...new Set(e.keeps.filter((k) => typeof k === 'string'))];
  if (e.seen && typeof e.seen === 'object') for (const m of Object.keys(e.seen)) {
    const s = e.seen[m]; if (!s || typeof s !== 'object' || !Number.isFinite(s.day) || !s.prices || typeof s.prices !== 'object') continue;
    const prices = {}; for (const g of Object.keys(s.prices)) if (GOOD[g] && Number.isFinite(s.prices[g])) prices[g] = s.prices[g];
    out.seen[m.slice(0, 24)] = { day: s.day, prices };
  }
  if (e.stats && typeof e.stats === 'object') for (const k of Object.keys(out.stats)) if (Number.isFinite(e.stats[k])) out.stats[k] = e.stats[k];
  return out;
}

// ═════════════════════════════ co-op wire ═════════════════════════════
// The host's supply records as one short string: "market.good:p;..." with p (parcels, one decimal) at the time of publishing.
export function encodeSupply(mk, now, max = ECON.coopMax) {
  const rows = [];
  for (const k of Object.keys(mk)) { const good = k.split('.')[1]; const p = pressureAt(mk[k], good, now); if (Math.abs(p) >= 0.05) rows.push([k, p]); }
  rows.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  return rows.slice(0, max).map(([k, p]) => `${k}:${Math.round(p * 10) / 10}`).join(';');
}
export function decodeSupply(s, now) {
  const mk = {};
  if (typeof s !== 'string' || !s) return mk;
  for (const part of s.split(';').slice(0, 200)) {
    const i = part.lastIndexOf(':'); if (i < 0) continue;
    const k = part.slice(0, i), p = Number(part.slice(i + 1)), good = k.split('.')[1];
    if (GOOD[good] && Number.isFinite(p)) mk[k] = [clamp(p, -1000, 1000), now];
  }
  return mk;
}

// ═════════════════════════════ the running economy ═════════════════════════════
export function createEconomy({ state, net = null, boatId = () => 'sloop', coop = () => coopHub.inst, fishPrice = null, partPrice = null } = {}) {
  let E = cleanEconomy(state.g.economy); state.g.economy = E;
  const markets = { ...MARKETS };
  const listeners = new Set();
  let hostMk = null;            // a guest: the host's supply records (decoded), or null
  let hostSig = '', pubSig = '', coopT = 0;
  const changed = () => { for (const fn of listeners) { try { fn(); } catch (e) { console.error(e); } } state.emit('change'); };

  state.on('load', () => { E = cleanEconomy(state.g.economy); state.g.economy = E; changed(); });
  const now = () => state.g.day + state.g.time / DAY_S;
  const today = () => state.g.day;
  const mode = () => { const C = coop(); return C ? C.mode : (net && (net.mode === 'host' || net.mode === 'guest') ? net.mode : 'solo'); };
  const supply = () => (mode() === 'guest' && hostMk ? hostMk : E.mk);
  const pAt = (market, good) => pressureAt(supply()[market + '.' + good], good, now());

  function record(market, good, dp) {
    // a guest's sale moves the host's prices: the host owns them. The guest's own view updates at the next publish.
    if (mode() === 'guest') {
      const C = coop(); if (C) C.send('econ', { m: market, g: good, n: dp });
      if (hostMk) { const k = market + '.' + good; hostMk[k] = [pressureAt(hostMk[k], good, now()) + dp, now()]; }
      return;
    }
    applySupply(E.mk, market, good, dp, now());
  }

  // ---- cargo ----
  const lots = () => { const id = boatId() || 'sloop'; return E.cargo[id] || (E.cargo[id] = []); };
  /** Weight of the trade goods left aboard one of my boats (by her id), sailed or not: shipyard.js asks before it sells her. */
  const cargoKgOf = (id) => (E.cargo[id] || []).reduce((a, l) => a + l.n * kgOf(l.g), 0);
  const cargoKg = () => lots().reduce((a, l) => a + l.n * kgOf(l.g), 0);
  const cargoCount = (good) => lots().reduce((a, l) => a + (l.g === good ? l.n : 0), 0);
  function freeKg() { const cap = state.stat ? state.stat('holdKg') : 0; return Math.max(0, cap - state.holdKgUsed()); }
  function addCargo(good, n, { at = '', cost = 0 } = {}) {
    if (!GOOD[good]) return 0;
    const fit = Math.min(Math.floor(n), Math.floor(freeKg() / kgOf(good) + 1e-9)); if (fit <= 0) return 0;
    const L = lots(), t = now(), last = L[L.length - 1];
    if (last && last.g === good && last.at === at && Math.abs(last.t - t) < 0.02 && Math.abs(last.c - cost) < 1e-6) last.n += fit;
    else L.push({ g: good, n: fit, t, c: cost, at });
    changed(); return fit;
  }
  /** Take n parcels of good, oldest first. Returns the lots taken ([{ g, n, t, c, at }]). */
  function takeLots(good, n) {
    const L = lots(), out = [];
    let left = Math.floor(n);
    for (let i = 0; i < L.length && left > 0; i++) {
      const l = L[i]; if (l.g !== good) continue;
      const k = Math.min(left, l.n); out.push({ ...l, n: k }); l.n -= k; left -= k;
    }
    for (let i = L.length - 1; i >= 0; i--) if (L[i].n <= 0) L.splice(i, 1);
    return out;
  }
  const takeCargo = (good, n) => { const t = takeLots(good, n).reduce((a, l) => a + l.n, 0); if (t) changed(); return t; };
  function cargo() {
    const by = new Map(), t = now();
    for (const l of lots()) {
      let c = by.get(l.g); if (!c) { c = { good: l.g, name: GOOD[l.g].name, n: 0, kg: 0, fresh: 1, keeps: Infinity, at: l.at }; by.set(l.g, c); }
      c.n += l.n; c.kg += l.n * kgOf(l.g); c.fresh = Math.min(c.fresh, freshAt(l.g, l.t, t)); c.keeps = Math.min(c.keeps, keepsFor(l.g, l.t, t));
    }
    return [...by.values()];
  }
  // The hold counts the cargo: every module that asks how full the hold is (the HUD, the catch, moving fish) sees it.
  const baseUsed = state.holdKgUsed.bind(state);
  state.holdKgUsed = () => baseUsed() + cargoKg();

  // ---- prices ----
  function quote(market, good, qty = 1, side = 'sell') {
    if (!markets[market]) return { ok: false, reason: 'Nobody trades there.', units: [], total: 0, steps: [] };
    if (!GOOD[good]) return { ok: false, reason: 'There is no such trade good.', units: [], total: 0, steps: [] };
    const base = basePrice(market, good, side, today(), { markets });
    if (base == null) return { ok: false, reason: `${GOOD[good].name} is not sold at ${markets[market].name}. It comes from ${MARKET_NAMES[GOOD[good].made]}.`, units: [], total: 0, steps: [] };
    const units = unitPrices(base, good, side, pAt(market, good), Math.max(0, Math.floor(qty)), null, more());
    return { ok: true, units, total: units.reduce((a, b) => a + b, 0), steps: stepsOf(units) };
  }
  /** A captain Gullhaven trusts sells larger consignments at the best price: half as much again from 35 reputation, twice from 80 (missions.js REP_TIERS). */
  function more() { const r = state.g.town?.m?.rep | 0; return r >= 80 ? ECON.trusted[1] : r >= 35 ? ECON.trusted[0] : 1; }
  function quoteCargo(market, good, qty) {
    const have = cargoCount(good), n = Math.min(have, Math.max(0, Math.floor(qty ?? have)));
    const base = basePrice(market, good, 'sell', today(), { markets });
    if (!markets[market] || base == null) return { ok: false, reason: 'Nobody trades that there.', units: [], total: 0, steps: [] };
    const fresh = [], t = now(); let left = n;
    for (const l of lots()) { if (l.g !== good) continue; for (let i = 0; i < l.n && left > 0; i++, left--) fresh.push(freshAt(l.g, l.t, t)); if (!left) break; }
    const units = unitPrices(base, good, 'sell', pAt(market, good), n, fresh, more());
    return { ok: n > 0, reason: n > 0 ? undefined : `You carry no ${GOOD[good].name.toLowerCase()}.`, units, total: units.reduce((a, b) => a + b, 0), steps: stepsOf(units) };
  }
  function priceTable(market) {
    const out = [];
    for (const g of GOODS) {
      const s = quote(market, g.id, 1, 'sell'), b = quote(market, g.id, 1, 'buy');
      out.push({ good: g.id, name: g.name, role: roleOf(market, g.id, markets), sell: s.ok ? s.units[0] : null, buy: b.ok ? b.units[0] : null });
    }
    return out;
  }
  function noteSeen(market) {
    if (!MARKET_NAMES[market]) return;
    const prices = {}; for (const r of priceTable(market)) if (r.role !== 'other') prices[r.good] = r.sell;
    E.seen[market] = { day: today(), prices };
  }
  const seen = (market) => E.seen[market] || null;

  // ---- trading ----
  function sell(market, good, qty) {
    const n = Math.min(cargoCount(good), Math.max(0, Math.floor(qty)));
    if (!GOOD[good]) return { ok: false, reason: 'There is no such trade good.' };
    if (n <= 0) return { ok: false, reason: `You have no ${GOOD[good].name.toLowerCase()} in the hold.` };
    const q = quoteCargo(market, good, n); if (!q.ok) return { ok: false, reason: q.reason };
    const taken = takeLots(good, n);
    const cost = taken.reduce((a, l) => a + l.n * l.c, 0), profit = q.total - cost;
    record(market, good, n);
    state.addMoney(q.total);
    const S = E.stats; S.sold += n; S.profit += profit;
    if (taken.some((l) => l.at && l.at !== market)) { S.runs++; S.best = Math.max(S.best, profit); }
    state.emit('cargo-sold', { market, good, n, coins: q.total, cost, profit, from: taken.map((l) => l.at || '') });   // achievements.js
    noteSeen(market); changed(); if (state.save) state.save();
    const name = GOOD[good].name.toLowerCase();
    return { ok: true, coins: q.total, sold: n, profit, text: `Sold ${n} ${n === 1 ? GOOD[good].parcel : GOOD[good].parcel + 's'} of ${name} for ${q.total} coins (${stepsText(q.steps)}).` };
  }
  function buy(market, good, qty) {
    const n = Math.max(0, Math.floor(qty));
    if (!GOOD[good]) return { ok: false, reason: 'There is no such trade good.' };
    if (!n) return { ok: false, reason: 'Choose how many to buy.' };
    const q = quote(market, good, n, 'buy'); if (!q.ok) return { ok: false, reason: q.reason };
    const fit = Math.floor(freeKg() / kgOf(good) + 1e-9);
    if (fit < n) return { ok: false, reason: `The hold has room for ${fit} more of these (${Math.round(freeKg())} kg free, ${kgOf(good)} kg each).` };
    if (state.g.money < q.total) return { ok: false, reason: `Not enough money: ${n} cost ${q.total} coins and you have ${state.g.money}.` };
    state.addMoney(-q.total);
    // one lot per price step, so the cost of each parcel is kept for the profit of the run
    for (const [k, each] of q.steps) addCargo(good, k, { at: market, cost: each });
    record(market, good, -n);
    E.stats.bought += n;
    noteSeen(market); changed(); if (state.save) state.save();
    return { ok: true, coins: q.total, text: `Loaded ${n} of ${GOOD[good].name.toLowerCase()} for ${q.total} coins (${stepsText(q.steps)}).` };
  }

  // ---- requests ----
  function view(R, key, due, booked) {
    return { key, id: R.id, by: R.by, market: R.market, good: R.good, qty: R.qty, text: R.text, due, pay: requestPay(R), extra: R.extra.text,
      booked, done: E.done.includes(key), have: cargoCount(R.good) };
  }
  function requests(market) {
    const out = [], P = postedRequest(market, today());
    if (P && !E.done.includes(P.key)) out.push({ ...view(P.R, P.key, P.due, E.booked.some((b) => b.key === P.key)), open: true });
    for (const b of E.booked) if (REQUEST[b.id].market === market && !out.some((o) => o.key === b.key)) out.push({ ...view(REQUEST[b.id], b.key, b.due, true), open: false });
    return out;
  }
  const booked = () => E.booked.map((b) => view(REQUEST[b.id], b.key, b.due, true));
  function findOpen(key) {
    const b = E.booked.find((x) => x.key === key); if (b) return { R: REQUEST[b.id], key, due: b.due };
    const id = String(key).split(':')[0], R = REQUEST[id]; if (!R) return null;
    const P = postedRequest(R.market, today()); return P && P.key === key ? { R, key, due: P.due } : null;
  }
  function book(key) {
    const o = findOpen(key); if (!o || E.done.includes(key)) return { ok: false, reason: 'That request is no longer posted.' };
    if (E.booked.some((b) => b.key === key)) return { ok: false, reason: 'You have already booked it.' };
    if (E.booked.length >= ECON.request.maxBooked) return { ok: false, reason: `You can hold ${ECON.request.maxBooked} requests at once. Deliver one first.` };
    E.booked.push({ key, id: o.R.id, due: o.due }); changed(); if (state.save) state.save();
    return { ok: true, text: `Booked: ${o.R.by} holds the order for you until the end of day ${o.due}.` };
  }
  function deliver(key) {
    const o = findOpen(key); if (!o || E.done.includes(key)) return { ok: false, reason: 'That request is no longer posted.' };
    const R = o.R, t = now();
    const good = lots().filter((l) => l.g === R.good && freshAt(l.g, l.t, t) >= ECON.request.fresh).reduce((a, l) => a + l.n, 0);
    if (good < R.qty) return { ok: false, reason: `${R.by} needs ${R.qty} of ${GOOD[R.good].name.toLowerCase()} in good order; you have ${good} aboard.` };
    // the freshest parcels go to the order
    let left = R.qty; const L = lots().filter((l) => l.g === R.good).sort((a, b) => b.t - a.t);
    for (const l of L) { const k = Math.min(left, l.n); l.n -= k; left -= k; if (!left) break; }
    const all = lots(); for (let i = all.length - 1; i >= 0; i--) if (all[i].n <= 0) all.splice(i, 1);
    const pay = requestPay(R);
    state.addMoney(pay);
    E.done.push(key); if (E.done.length > ECON.keepDone) E.done.splice(0, E.done.length - ECON.keepDone);
    E.booked = E.booked.filter((b) => b.key !== key);
    E.stats.delivered++;
    let extra = R.extra.text;
    if (R.extra.cargo) { const [g, n] = R.extra.cargo; const got = addCargo(g, n, { at: R.market, cost: 0 }); if (!got) extra += ' (no room in the hold, so it waits for you on the next order)'; }
    if (R.extra.keep && !E.keeps.includes(R.extra.keep)) { E.keeps.push(R.extra.keep); state.emit('econ-keepsake', R.extra.keep, R.extra.text); }
    changed(); if (state.save) state.save();
    return { ok: true, coins: pay, text: `${R.by} takes the ${GOOD[R.good].name.toLowerCase()} and pays ${pay} coins. ${extra}.` };
  }
  function dropLate() {
    const d = today(), late = E.booked.filter((b) => b.due < d);
    if (!late.length) return;
    E.booked = E.booked.filter((b) => b.due >= d);
    for (const b of late) state.emit('message', `${REQUEST[b.id].by}'s order at ${MARKET_NAMES[REQUEST[b.id].market]} has passed its day. It is off your list.`);
    changed();
  }

  /** The fair price of a thing that is not a trade good: a fish or find (the item of a save: speciesId, weight, caught day) or a boat
   *  part ({ part: { k, lv } }). Fish are the market's stall price (fishPrice, from market.js: today's mood, freshness, size);
   *  a part is partResale of its shipyard price (partPrice(k, lv)). Co-op trade asks this (cooptrade.js fairPrice). 0 for what it
   *  cannot price, never negative, never NaN. */
  function priceOf(thing) {
    if (!thing || typeof thing !== 'object') return 0;
    try {
      if (thing.part) { const p = partPrice ? partPrice(thing.part.k, thing.part.lv | 0) : NaN; return Number.isFinite(p) && p > 0 ? Math.round(p * ECON.partResale) : 0; }
      const p = fishPrice ? fishPrice(thing) : NaN; return Number.isFinite(p) && p > 0 ? Math.round(p) : 0;
    } catch (e) { return 0; }
  }

  function addMarket(id, { name = id, makes = [], wants = [] } = {}) {
    if (typeof id !== 'string' || !id || MARKET_NAMES[id]) return false;
    markets[id] = { id, name, makes: new Set(makes.filter((g) => GOOD[g])), wants: new Set(wants.filter((g) => GOOD[g])) };
    return true;
  }

  // ---- co-op ----
  if (net && net.onRequest) net.onRequest((peer, req) => {
    if (mode() !== 'host' || !req || req.k !== 'econ') return;
    const m = req.m, g = req.g, n = Number(req.n);   // net.js flattens the args into the request
    if (!markets[m] || !GOOD[g] || !Number.isFinite(n) || Math.abs(n) > 500) return;
    applySupply(E.mk, m, g, n, now()); changed();
  });
  function update(dt) {
    if ((coopT -= dt) > 0) return; coopT = ECON.coopEvery;
    dropLate();
    const C = coop(), m = mode();
    if (m === 'host' && C) { const s = encodeSupply(E.mk, now()); if (s !== pubSig) { pubSig = s; C.publish('econ', s || null); } }
    else if (m === 'guest' && C) { const s = C.hostW('econ'); const sig = typeof s === 'string' ? s : ''; if (sig !== hostSig || !hostMk) { hostSig = sig; hostMk = decodeSupply(sig, now()); changed(); } }
    else if (hostMk) { hostMk = null; hostSig = ''; pubSig = ''; changed(); }
  }

  /** A trading ship's deal moves the island's supply as the player's own would (traders.js tell): n > 0 parcels were sold to the
   *  island's trader (her home market has more of it), n < 0 bought from her. An island with no market, or a good economy.js does not
   *  price, is left alone. In co-op a guest's deal goes to the host, who owns the prices (record). */
  function traded(market, good, n) {
    const k = Number(n);
    if (!markets[market] || !GOOD[good] || !Number.isFinite(k) || k === 0) return false;
    record(market, good, clamp(k, -ECON.tradedMax, ECON.tradedMax)); changed();
    return true;
  }

  return {
    quote, quoteCargo, sell, buy, requests, booked, book, deliver, cargo, cargoKg, cargoKgOf, cargoCount, addCargo, takeCargo, addMarket, traded,
    priceTable, seen, noteSeen, update, freeKg, priceOf,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    marketName: (id) => (markets[id] ? markets[id].name : ''),
    get mode() { return mode(); },
    get record() { return E; },
    now,
  };
}

/** Move a supply record by dp parcels (positive: sold to the market, negative: bought from it) at now. */
export function applySupply(mk, market, good, dp, now) {
  const k = market + '.' + good;
  const p = pressureAt(mk[k], good, now) + dp;
  if (Math.abs(p) < 1e-6) delete mk[k]; else mk[k] = [clamp(p, -1000, 1000), now];
  for (const key of Object.keys(mk)) if (key !== k && pressureAt(mk[key], key.split('.')[1], now) === 0) delete mk[key];   // forget recovered lines
}

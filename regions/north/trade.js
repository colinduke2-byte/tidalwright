// Tidewright: Ravenhithe's trade (Phase 13; docs/PHASE13.md section 7, task 2.5): the fish quay stall and the boat shed. No home-bound
// import (tests/region/north-region.mjs checks): data, the stall's pure price rules, and the region system that opens them. The panels
// themselves are the game's: trade-ui.js draws the stall (createTradeUI openStall, its region split) and shipyard.js the boat shed
// (openShipyard with `yard: 'north'`).
//
// Shape (the package's `trade`; the same as regions/coral/trade.js, so trade-ui.js treats both stalls alike):
//   TRADE.stall  { id, region, name, keeper (people.js KEEPER), keeperName, reach, lines: [line], fish: [species id] }
//     line       { id, name, kind, side, base, unit, ... }
//                  side 'buy':  the stall buys it from you. kind 'find': an item in your bag (item: its speciesId; the coral chain's pearl
//                               shell). Fish are bought as lines 'fish:<species id>' for the species in TRADE.stall.fish (the north's food fish: FISH below), at the price the home market pays for them, by weight.
//                  side 'sell': the stall sells it to you, from `stock`. kind 'pantry': a cooking.js PANTRY ingredient into your pantry;
//                               kind 'find': an item in your bag (priced at home too: FIND_PRICES, market.js); kind 'upgrade': the drysuit,
//                               set in state.g.upgrades (coldwater.js reads it), one to a player, never out of stock, at a fixed price.
//   TRADE.yard   { id: 'ravenhithe', region: 'north', name, repairs: true }: the boat shed, a region yard. It lists the shipyard.js TIERS
//                whose `regionYard` is 'north' (yardTiers: the fjord boat). Where it stands is town.js TOWN.shed (the boat is worked on
//                at its slip). Where the stall stands is TOWN.stall.
//
// Prices move as they do at home and at the Brightwater stall: the same daily swing (market.js todayMult, +/- 15 % per line and day), and
// supply (each unit sold to the stall takes 3 % off what it pays for the next, each unit bought puts 3 % on what it asks; the pressure
// fades by 45 % a day; a line it sells has `stock` units that come back as the pressure fades). The stall's record is the host's in
// co-op (state.g.regionTrade.north in the host's save): the host publishes it, a guest prices from it and sends its trades to the host.
// The rules are the coral stall's, over this stall's own lines (regions/coral/trade.js is not imported: a region does not read another).
import { KEEPER, BOATWRIGHT, PEOPLE } from './people.js';
import { ZONE_PRICES } from '../../catch.js';

export const STALL_RULES = {
  swing: 0.15,       // market.js SWING: the daily swing per line
  perItem: 0.03,     // cooking.js COOK.supply.perItem: price change per unit traded
  recover: 0.45,     // cooking.js COOK.supply.recover: share of the pressure gone per day
  min: 0.55,         // the least share of its price the stall still pays for a line it has had plenty of
  max: 1.35,         // the most over its price it asks for a line running short
  reach: 150,        // m from the stall: the boat lies at the quay (fish are sold from the hold only then)
  maxPerTrade: 50,
  other: 0.7,        // Phase 14 (SH-01 step 2): a food fish from other waters sells here at this share of its home price (the keeper does not know it)   // units in one co-op request (a guest's trade the host takes)
};

const L = (id, name, kind, side, base, more) => ({ id, name, kind, side, base, ...more });
export const LINES = [
  // what the town sells (Brenna's talk: "I sell stockfish, wool, tar and the drysuit.")
  L('stockfish', 'Stockfish', 'find', 'sell', 24, { item: 'loot-stockfish', unit: 'bundle', one: 'bundle of stockfish', many: 'bundles of stockfish', stock: 8, weight: 1.5, length: 0.9,
    text: 'Cod split and dried on the racks until it is hard as a board. The Driftwood Key market pays well for it.' }),
  L('wool', 'Wool', 'find', 'sell', 18, { item: 'loot-wool', unit: 'bale', one: 'bale of wool', many: 'bales of wool', stock: 8, weight: 2, length: 0.6,
    text: 'Undyed grey fleece from the hill farms behind the town. It is worth more back home than here.' }),
  L('tar', 'Tar', 'find', 'sell', 14, { item: 'loot-tar', unit: 'barrel', one: 'barrel of tar', many: 'barrels of tar', stock: 8, weight: 3, length: 0.5,
    text: 'Pine tar from the pot by the nets. It keeps rope and planking sound.' }),
  L('drysuit', 'Drysuit', 'upgrade', 'sell', 1800, { upgrade: 'drysuit', fixed: true, unit: 'suit', one: 'drysuit', many: 'drysuits', stock: 1,
    text: 'Oiled and sewn at the quay. With it you can stay in this water for most of a morning, not a few minutes. It goes on over everything and you wear it from then on.' }),
  // what the town grows and gathers for the pot (the north's cooking goods: cooking.js PANTRY, at 'north')
  L('potato', 'Potato', 'pantry', 'sell', 2, { pantry: 'potato', unit: 'potato', one: 'potato', many: 'potatoes', stock: 24, text: 'Small and waxy, lifted from the strips behind the houses.' }),
  L('milk', 'Milk', 'pantry', 'sell', 2, { pantry: 'milk', unit: 'jug', one: 'jug of milk', many: 'jugs of milk', stock: 12, text: 'From the farm cows, still warm in the morning.' }),
  L('honey', 'Honey', 'pantry', 'sell', 5, { pantry: 'honey', unit: 'spoonful', one: 'pot of honey', many: 'pots of honey', stock: 8, text: 'Heather honey, brought down from the hill farms.' }),
  L('butter', 'Butter', 'pantry', 'sell', 4, { pantry: 'butter', unit: 'crock', one: 'crock of butter', many: 'crocks of butter', stock: 12, text: 'Salted, from the farm cows. It melts over a hot fish.' }),
  L('crowberry', 'Crowberries', 'pantry', 'sell', 3, { pantry: 'crowberry', unit: 'handful', one: 'handful of crowberries', many: 'handfuls of crowberries', stock: 24, text: 'Black and sour, picked on the heath. They make a hot drink.' }),
  // Phase 14 (C-03): bait and tackle, at the home price (tackle.js: the same items and prices as the Driftwood Key shop), so a long trip can restock
  L('sand-eel', 'Sand eel', 'tackle', 'sell', 12, { tackle: 'sand-eel', pack: 6, unit: 'pack', one: 'pack of sand eels', many: 'packs of sand eels', stock: 6, text: 'A thin silver eel drifted in mid water. Bass in the kelp and barracuda love it.' }),
  L('chum-strip', 'Cut bait strips', 'tackle', 'sell', 8, { tackle: 'chum-strip', pack: 10, unit: 'pack', one: 'pack of bait strips', many: 'packs of bait strips', stock: 6, text: 'Oily strips of fish. The scent brings fish in faster, and most of them eat it.' }),
  L('fish-head', 'Fish head', 'tackle', 'sell', 9, { tackle: 'fish-head', pack: 3, unit: 'pack', one: 'pack of fish heads', many: 'packs of fish heads', stock: 6, text: 'A big bait for big fish on the bottom. Small fish pick at it; only the giants swallow it. By a wreck at dusk with chum out, it is the tiger shark bait.' }),
  L('spoon', 'Spoon', 'tackle', 'sell', 45, { tackle: 'spoon', pack: null, unit: 'pack', one: 'spoon', many: 'spoons', stock: 2, text: 'A flashing metal spoon for mid water. Snappers, bass and jacks chase it, best in bright sun.' }),
  // what the town wants beyond fish: the chain's pearl shell, which nobody here can find (Brenna: "pearl shell if you have sailed that far south")
  L('pearlshell', 'Pearl shell', 'find', 'buy', 56, { item: 'loot-pearlshell', unit: 'shell', one: 'pearl shell', many: 'pearl shells',
    text: 'From the far southern lagoons. The shell button makers here pay more for it than anyone.' }),
];
export const LINE = Object.fromEntries(LINES.map((l) => [l.id, l]));

/** What the home fish market pays for the finds this stall sells (market.js merges them into PRICES, like catch.js LOOT_PRICES). */
export const FIND_PRICES = {
  'loot-stockfish': { base: 48, perKg: 0 },
  'loot-wool': { base: 38, perKg: 0 },
  'loot-tar': { base: 30, perKg: 0 },
};

/** The fish the stall buys, with the price the market pays when the catalogue has none for them yet (species/north.js, task 1.4). */
export const FISH = {
  atlanticcod: { base: 12, perKg: 9 }, halibut: { base: 34, perKg: 10 }, herring: { base: 1, perKg: 10 },
  // Phase 14 (B-03): the rest of the north's food fish and its pot animal, at the home market's price (ZONE_PRICES has them all; these are the fallback)
  haddock: { base: 6, perKg: 9 }, saithe: { base: 4, perKg: 7 }, pollack: { base: 6, perKg: 8 }, wolffish: { base: 14, perKg: 12 },
  lumpfish: { base: 3, perKg: 5 }, arcticchar: { base: 12, perKg: 16 }, greenlandhalibut: { base: 22, perKg: 12 }, kingcrab: { base: 30, perKg: 26 },
};
const fishPrice = (id) => (FISH[id] ? ZONE_PRICES[id] || FISH[id] : ZONE_PRICES[id] || null);
/** A fish the stall buys: the north's food fish (cod, halibut, herring, haddock, saithe, pollack, wolffish, lumpfish, char, Greenland halibut) and the king crab. */
export const isStallFish = (speciesId) => !!FISH[speciesId];
/** Phase 14 (SH-01 step 2): a fish from other waters (home or far coral) the stall still takes, for less: any other species with a market price.
 *  (trade-ui.js lists only food fish; protected, released and aquarium species carry no price.) */
export const isOtherFish = (speciesId) => !isStallFish(speciesId) && !!ZONE_PRICES[speciesId];
/** The stall's line for an id: its own lines, or 'fish:<species id>' for a fish it buys (its own, or another at STALL_RULES.other). null if it does not trade it. */
export function lineOf(id) {
  if (LINE[id]) return LINE[id];
  const m = /^fish:(.+)$/.exec(String(id || '')); if (!m || !(isStallFish(m[1]) || isOtherFish(m[1]))) return null;
  return { id, name: m[1], kind: 'fish', side: 'buy', speciesId: m[1], other: !isStallFish(m[1]) };
}

const keeper = PEOPLE.find((P) => P.id === KEEPER);
export const TRADE = {
  stall: { id: 'ravenhithe', region: 'north', name: 'the Ravenhithe fish quay stall', keeper: KEEPER, keeperName: keeper ? keeper.name : 'The keeper', reach: STALL_RULES.reach,
    landing: 'quay', lines: LINES, fish: Object.keys(FISH) },
  yard: { id: 'ravenhithe', region: 'north', name: 'the Ravenhithe boat shed', repairs: true, boatwright: BOATWRIGHT },
};

// ---- pure rules (the same functions, over this stall's lines, as regions/coral/trade.js) -------------------------------------------
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
/** The daily swing of line id on a day: market.js todayMult's rule, 1 +/- 15 %. A fish line swings as that fish does at home. */
export function daySwing(id, day) {
  const key = String(id).startsWith('fish:') ? String(id).slice(5) : String(id);
  let s = (Math.imul((day | 0) + 17, 374761393) + Math.imul(hashStr(key), 668265263)) >>> 0;
  s = Math.imul(s ^ (s >>> 13), 1274126177) >>> 0; s = (s ^ (s >>> 16)) >>> 0;
  return 1 - STALL_RULES.swing + 2 * STALL_RULES.swing * (s / 4294967296);
}

/** A stall record (the save's, or the host's in co-op): { v: 1, mk: { lineId: [pressure, day] } }. Pressure > 0: sold to the stall. */
export function cleanStall(r) {
  if (!r || typeof r !== 'object' || r.v !== 1 || !r.mk || typeof r.mk !== 'object' || Array.isArray(r.mk)) return { v: 1, mk: {} };
  for (const k of Object.keys(r.mk)) { const e = r.mk[k]; if (!lineOf(k) || !Array.isArray(e) || !Number.isFinite(e[0]) || !Number.isFinite(e[1])) delete r.mk[k]; }
  return r;
}
/** The pressure of a line at `now` (days, game time): it fades by STALL_RULES.recover of itself a day. */
export function pressureAt(rec, id, now) {
  const e = rec && rec.mk && rec.mk[id]; if (!e) return 0;
  return e[0] * Math.exp(-STALL_RULES.recover * Math.max(0, now - e[1]));
}
/** n units of a line traded at `now`: n > 0 sold to the stall, n < 0 bought from it. The drysuit has no supply: it moves nothing. */
export function applyStall(rec, id, n, now) {
  const l = lineOf(id);
  if (!rec || !rec.mk || !l || l.fixed || !Number.isFinite(n) || !n) return false;
  const p = pressureAt(rec, id, now) + n, cap = (1 - STALL_RULES.min) / STALL_RULES.perItem + 10;
  if (Math.abs(p) < 0.05) delete rec.mk[id]; else rec.mk[id] = [clamp(p, -cap - 200, cap), now];
  return true;
}
/** The supply factor at pressure p: what the stall pays falls as it is sold more; what it asks rises as it is bought out. */
export function supplyFactor(side, p) {
  return side === 'sell' ? clamp(1 + STALL_RULES.perItem * Math.max(0, -p), 1, STALL_RULES.max) : clamp(1 - STALL_RULES.perItem * Math.max(0, p), STALL_RULES.min, 1);
}
/** Units of a 'sell' line the stall still has at `now` (the drysuit: always one, whoever bought one before; the page takes it off for an owner). */
export function stockLeft(rec, id, now) {
  const l = lineOf(id); if (!l || l.side !== 'sell') return 0;
  if (l.fixed) return l.stock;
  return clamp(Math.round(l.stock + Math.min(0, pressureAt(rec, id, now))), 0, l.stock);   // (a unit is back once it is more than half made)
}
/** The base price of one unit of a fish (before the swing and supply): the market's price, by weight, times freshness. */
export function fishBase(item, fresh = 1) {
  const P = item && fishPrice(item.speciesId); if (!P) return 0;
  return (P.base + P.perKg * (item.weight || 0)) * clamp(fresh, 0, 1) * (isStallFish(item.speciesId) ? 1 : STALL_RULES.other);
}
/**
 * The coins for n units of a line on `day` at `now`, each unit priced on its own (the next one at the pressure the last left).
 * For a fish line pass `bases`: the base of each fish (fishBase). The drysuit is one fixed price. -> { ok, units, total, reason? }
 */
export function stallQuote(rec, id, n, day, now, bases = null) {
  const l = lineOf(id); if (!l) return { ok: false, units: [], total: 0, reason: 'The stall does not trade that.' };
  const k = Math.max(0, Math.floor(n)), units = [], sw = daySwing(id, day), dir = l.side === 'sell' ? -1 : 1;
  if (l.fixed) { for (let i = 0; i < k; i++) units.push(l.base); return { ok: k > 0, units, total: units.reduce((a, b) => a + b, 0) }; }
  let p = pressureAt(rec, id, now);
  for (let i = 0; i < k; i++) {
    const base = l.kind === 'fish' ? (bases ? bases[i] || 0 : 0) : l.base;
    units.push(Math.max(1, Math.round(base * sw * supplyFactor(l.side, p)))); p += dir;
  }
  return { ok: k > 0, units, total: units.reduce((a, b) => a + b, 0) };
}

/** Co-op: the host's record as a short string, and back (a guest prices from it). Pressures under 0.05 are left out. */
export function encodeStall(rec, now) {
  const out = [];
  for (const [k] of Object.entries((rec && rec.mk) || {})) { const p = pressureAt(rec, k, now); if (Math.abs(p) >= 0.05) out.push(`${k}=${p.toFixed(2)}`); }
  return out.length ? `${now.toFixed(3)};${out.sort().join(',')}` : '';
}
export function decodeStall(s) {
  const rec = { v: 1, mk: {} };
  if (typeof s !== 'string' || !s) return rec;
  const [t, list] = s.split(';'), now = Number(t); if (!Number.isFinite(now) || !list) return rec;
  for (const kv of list.split(',')) { const [k, v] = kv.split('='), p = Number(v); if (lineOf(k) && Number.isFinite(p)) rec.mk[k] = [p, now]; }
  return rec;
}
/** The rules as one object: trade-ui.js picks a region's by its id (the coral stall's are regions/coral/trade.js). */
export const RULES = { stallQuote, stockLeft, applyStall, cleanStall, encodeStall, decodeStall, isStallFish, isOtherFish, fishBase };

// ---- the keeper's hours (people.js: her day puts her at the stall) -----------------------------------------------------------
const day = keeper ? keeper.day : [];
/** Is the keeper at her stall at hour h (0..24)? */
export function keeperAtStall(h) {
  if (!day.length) return true;
  let cur = day[day.length - 1];   // wraps past midnight
  for (const p of day) if (p.from <= h) cur = p;
  return cur.at === 'stall';
}
const clock = (h) => {
  const hh = Math.floor(h) % 24, mm = Math.round((h - Math.floor(h)) * 60);
  if (hh === 12 && !mm) return 'noon';
  return `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'in the morning' : hh < 18 ? 'in the afternoon' : 'in the evening'}`;
};
/** The hours she keeps the stall as [from, to] pairs (from her day). */
export function stallSpans() {
  const out = [];
  day.forEach((p, i) => { if (p.at === 'stall') out.push([p.from, day[(i + 1) % day.length].from]); });
  return out;
}
/** "Brenna keeps the stall from 6:30 in the morning until noon, and again from 1:00 in the afternoon until 6:30 in the evening." */
export function hoursText() {
  const s = stallSpans(); if (!s.length) return '';
  const who = TRADE.stall.keeperName;
  return `${who} keeps the stall from ${clock(s[0][0])} until ${clock(s[0][1])}${s.slice(1).map(([a, b]) => `, and again from ${clock(a)} until ${clock(b)}`).join('')}.`;
}

// ---- the boat shed -----------------------------------------------------------------------------------------------------------
/** The indices of the shipyard tiers built at region `region`'s yard (shipyard.js TIERS entries with regionYard === region). */
export const yardTiers = (tiers, region = 'north') => (Array.isArray(tiers) ? tiers.map((T, i) => (T && T.regionYard === region ? i : -1)).filter((i) => i >= 0) : []);
/** Where the boat shed's yard works on a boat: openShipyard's `where` (the slip, the boat within r metres of it). */
export const shedWhere = (shed) => {
  const s = shed && (shed.slip || shed);
  return s && Number.isFinite(s.x) ? { x: s.x, z: s.z, r: 120, name: TRADE.yard.name, yard: TRADE.yard.region } : null;
};

// ---- the region system (systems.js installs it with the loader's ctx and town.js TOWN.stall and TOWN.shed) ------------------------
/**
 * installTrade(ctx, { stall, shed }) -> { update, hide, dispose, openStall, openShed, stats }
 *   Talking to the keeper (town.js talk emits 'villagerTalk') opens the stall while she is at it (trade-ui.js openStall), or says her
 *   hours. E at the boat shed's door opens the shipyard panel as the shed (shipyard.js, through the game's yard: ctx.yard or
 *   window.__tw.yard). update(dt) lets trade-ui.js publish the host's stall in co-op (regionTick).
 */
export function installTrade(ctx = {}, { stall = null, shed = null, hall = null, smokehouse = null, racks = null } = {}) {
  const { state = null, player = null, journal = null } = ctx;
  const tw = () => (typeof window !== 'undefined' && window.__tw) || {};
  const ui = () => ctx.trade || tw().trade || null;
  const yard = () => ctx.yard || tw().yard || null;
  const hour = () => (state && typeof state.hour === 'function' ? state.hour() : 12);
  const stats = { opened: 0, refused: 0, shed: 0, kitchen: 0 };
  let hidden = false, disposed = false;
  const say = (text) => { if (journal && journal.toast) journal.toast(text, 5); else if (player && player.say) player.say(text, player._t); };
  function openStall() {
    if (hidden || disposed) return false;
    if (!keeperAtStall(hour())) { stats.refused++; say(`The stall is closed. ${hoursText()}`); return false; }
    const T = ui(); if (!T || typeof T.openStall !== 'function') return false;
    const ok = T.openStall('north', stall && Number.isFinite(stall.x) ? { x: stall.x, z: stall.z } : null);
    if (ok) stats.opened++;
    return ok;
  }
  function openShed() {
    if (hidden || disposed) return false;
    const Y = yard(), w = shedWhere(shed); if (!Y || !w || typeof Y.open !== 'function') return false;
    const ok = Y.open(w); if (ok) stats.shed++;
    return ok;
  }
  const off = state && typeof state.on === 'function'
    ? state.on('villagerTalk', (e) => { if (e && e.region === 'north' && e.who === KEEPER) openStall(); }) : null;
  let rmShed = null;
  const door = shed && (shed.door || shed);
  if (state && state.addInteractable && door && Number.isFinite(door.x)) {
    rmShed = state.addInteractable({ id: 'ravenhithe-shed', region: 'north', x: door.x, z: door.z, r: 3, label: 'E see the boat shed',
      enabled: () => !hidden, use: () => openShed() });
  }
  // the kitchens (cooking.js stations): the hall's hearth cooks anything, the smokehouse smokes fish, the racks dry them
  const rmKitchen = [];
  const kitchen = (id, at, label, station) => {
    if (!(state && state.addInteractable && at && Number.isFinite(at.x))) return;
    rmKitchen.push(state.addInteractable({ id, region: 'north', x: at.x, z: at.z, r: 3, label, enabled: () => !hidden,
      use: () => { const C = ctx.cooking || tw().cooking; if (!C || typeof C.open !== 'function') return false; stats.kitchen++; return C.open('station', station); } }));
  };
  kitchen('ravenhithe-hearth', hall && (hall.hearth || hall), 'E cook at the hall hearth', 'hearth');
  kitchen('ravenhithe-smokehouse', smokehouse && (smokehouse.door || smokehouse), 'E smoke fish in the smokehouse', 'smoker');
  kitchen('ravenhithe-racks', racks && racks[0], 'E dry fish on the racks', 'racks');
  return {
    stats, openStall, openShed,
    update(dt = 0) { if (disposed || hidden) return; const T = ui(); if (T && typeof T.regionTick === 'function') T.regionTick(dt, 'north'); },
    hide(on = true) { hidden = !!on; },
    dispose() { if (disposed) return; disposed = true; if (typeof off === 'function') off(); if (rmShed) rmShed(); for (const f of rmKitchen) f(); },
  };
}

// Tidewright: the far coral chain's trade (Phase 12; docs/PHASE12.md section 4, task 2.4): Brightwater's village stall and its canoe
// shed. No home-bound import (tests/region/coral-region.mjs checks): data, the stall's pure price rules, and the region system that
// opens them. The panels themselves are the game's: trade-ui.js draws the stall (createTradeUI openStall, its region split) and
// shipyard.js the canoe shed (openShipyard with `yard: 'coral'`).
//
// Shape (the package's `trade`):
//   TRADE.stall  { id, region, name, keeper (people.js KEEPER), reach, lines: [line], fish: true }
//     line       { id, name, kind, side, base, unit, ... }
//                  side 'buy':  the stall buys it from you (its wants: salt, rope, iron, dried fish). kind 'cargo': an economy.js
//                               trade good carried in the hold (good: its id), unloaded only while the boat lies at the jetty.
//                  side 'sell': the stall sells it to you, from `stock`. kind 'pantry': a cooking.js PANTRY ingredient (coconut, and
//                               task 2.5's taro and pandanus), into your pantry; kind 'find': an item in your bag (item: its speciesId),
//                               priced at home too (FIND_PRICES, market.js).
//                  Far coral fish (species/farcoral.js, priced by catch.js ZONE_PRICES) are bought as lines 'fish:<species id>'.
//     Where it stands is village.js STALL (the clear spot by the green); systems.js hands it to installTrade.
//   TRADE.yard   { id: 'brightwater', region: 'coral', name, repairs: true }: the canoe shed, a region yard. It lists the shipyard.js
//                TIERS whose `regionYard` is 'coral' (yardTiers), so it works before and after the reef outrigger (task 1.6) lands.
//                Where it stands is village.js CANOE_SHED (the boat is worked on at its slip).
//
// Prices move as they do at home:
//   - the same daily swing as the Driftwood Key stall (market.js todayMult: +/- 15 % per line and day, the same for every player);
//   - supply, as the Gullhaven quay market moves (cooking.js COOK.supply): each parcel or fish sold to the stall takes 3 % off what it
//     pays for the next, each one bought from it puts 3 % on what it asks; the pressure fades by 45 % a day. A line it sells has
//     `stock` units: what you buy is gone until the village makes more (the same fading).
// Co-op: the stall's record is the host's (state.g.regionTrade.coral in the host's save). The host publishes it; a guest prices from
// it and its trades are sent to the host (trade-ui.js). Money, cargo, pantry and bag stay each player's own.
import { KEEPER, PEOPLE } from './people.js';
import { ZONE_PRICES } from '../../catch.js';
import { FAR_CORAL } from '../../species/index.js';

export const STALL_RULES = {
  swing: 0.15,       // market.js SWING: the daily swing per line
  perItem: 0.03,     // cooking.js COOK.supply.perItem: price change per unit traded
  recover: 0.45,     // cooking.js COOK.supply.recover: share of the pressure gone per day
  min: 0.55,         // the least share of its price the stall still pays for a line it has had plenty of
  max: 1.35,         // the most over its price it asks for a line running short
  reach: 150,        // m from the stall: the boat lies at the jetty (cargo loads and unloads only then)
  maxPerTrade: 50,
  other: 0.7,        // Phase 14 (SH-01 step 2): a food fish from other waters sells here at this share of its home price (the keeper does not know it)   // units in one co-op request (a guest's trade the host takes)
};

const L = (id, name, kind, side, base, more) => ({ id, name, kind, side, base, ...more });
export const LINES = [
  // what the village is short of (the keeper's barks: "Salt, rope, iron, dried fish. That is what we are short of.")
  L('salt', 'Salt', 'cargo', 'buy', 34, { good: 'salt', unit: 'sack', text: 'For the fish racks. The lagoon makes none worth the name.' }),
  L('rope', 'Rope', 'cargo', 'buy', 58, { good: 'coir', unit: 'coil', text: 'Coir from the home islands. Their own is made from husk and wears through in a season.' }),
  L('iron', 'Iron', 'cargo', 'buy', 120, { good: 'adze', unit: 'tool', text: 'Iron tools. A handled adze from Gullhaven is worth a canoe hull to the shed.' }),
  L('driedfish', 'Dried fish', 'cargo', 'buy', 52, { good: 'saltfish', unit: 'bundle', text: 'For the long passages between the atolls, when nobody fishes.' }),
  // what it makes
  L('coconut', 'Coconut', 'pantry', 'sell', 2, { pantry: 'coconut', unit: 'nut', one: 'coconut', many: 'coconuts', stock: 30, text: 'Husked, from the palms behind the village.' }),
  L('taro', 'Taro', 'pantry', 'sell', 3, { pantry: 'taro', unit: 'root', one: 'taro root', many: 'taro roots', stock: 24, text: 'From the taro patch behind the meeting house.' }),
  L('pandanus', 'Pandanus', 'pantry', 'sell', 2, { pantry: 'pandanus', unit: 'bundle', one: 'bundle of pandanus', many: 'bundles of pandanus', stock: 24, text: 'Leaf and fruit, for wrapping and baking.' }),
  L('mat', 'Pandanus mat', 'find', 'sell', 12, { item: 'loot-pandanusmat', unit: 'mat', one: 'pandanus mat', many: 'pandanus mats', stock: 6, weight: 1.2, length: 1.8, text: 'Woven on the green. The Driftwood Key market pays well for them.' }),
  L('pearlshell', 'Pearl shell', 'find', 'sell', 20, { item: 'loot-pearlshell', unit: 'shell', one: 'pearl shell', many: 'pearl shells', stock: 4, weight: 0.4, length: 0.2, text: 'Cleaned lip shell from the lagoon. Worth twice as much back home.' }),
  // Phase 14 (C-03): bait and tackle, at the home price (tackle.js: the same items and prices as the Driftwood Key shop), so a long trip can restock
  L('live-shrimp', 'Live shrimp', 'tackle', 'sell', 10, { tackle: 'live-shrimp', pack: 8, unit: 'pack', one: 'pack of live shrimp', many: 'packs of live shrimp', stock: 6, text: 'A kicking shrimp under a small float. Bonefish, snappers and almost anything on the flats.' }),
  L('live-crab', 'Live crab', 'tackle', 'sell', 16, { tackle: 'live-crab', pack: 4, unit: 'pack', one: 'pack of live crabs', many: 'packs of live crabs', stock: 6, text: 'A small crab on a sinker. Permit cannot resist one, and the big bottom fish crunch them.' }),
  L('live-sardine', 'Live sardine', 'tackle', 'sell', 14, { tackle: 'live-sardine', pack: 6, unit: 'pack', one: 'pack of live sardines', many: 'packs of live sardines', stock: 6, text: 'A lively sardine swimming under a float. Every big predator wants it; small fish cannot swallow it.' }),
  L('popper', 'Popper', 'tackle', 'sell', 70, { tackle: 'popper', pack: null, unit: 'pack', one: 'popper', many: 'poppers', stock: 2, text: 'Pops and splashes on the surface. Tuna, mahi-mahi and tarpon smash it at dawn and dusk; small fish ignore it.' }),
];
export const LINE = Object.fromEntries(LINES.map((l) => [l.id, l]));

/** What the home fish market pays for the stall's finds (market.js merges them into PRICES, like catch.js LOOT_PRICES). */
export const FIND_PRICES = {
  'loot-pandanusmat': { base: 30, perKg: 0 },
  'loot-pearlshell': { base: 48, perKg: 0 },
};

const FAR = new Map(FAR_CORAL.map((s) => [s.id, s]));
/** A far coral fish the stall buys: one of species/farcoral.js with a price (protected species have none). */
export const isStallFish = (speciesId) => FAR.has(speciesId) && !!ZONE_PRICES[speciesId];
/** Phase 14 (SH-01 step 2): a fish from other waters (home or north) the stall still takes, for less: any other species with a market price.
 *  (trade-ui.js lists only food fish; protected, released and aquarium species carry no price.) */
export const isOtherFish = (speciesId) => !isStallFish(speciesId) && !!ZONE_PRICES[speciesId];
/** The stall's line for an id: its own lines, or 'fish:<species id>' for a fish it buys (a far coral fish, or another at STALL_RULES.other). null if it does not trade it. */
export function lineOf(id) {
  if (LINE[id]) return LINE[id];
  const m = /^fish:(.+)$/.exec(String(id || '')); if (!m || !(isStallFish(m[1]) || isOtherFish(m[1]))) return null;
  return { id, name: FAR.has(m[1]) ? FAR.get(m[1]).name : m[1], kind: 'fish', side: 'buy', speciesId: m[1], other: !isStallFish(m[1]) };
}

const keeper = PEOPLE.find((P) => P.id === KEEPER);
export const TRADE = {
  stall: { id: 'brightwater', region: 'coral', name: 'the Brightwater stall', keeper: KEEPER, keeperName: keeper ? keeper.name : 'The keeper', reach: STALL_RULES.reach, lines: LINES, fish: true },
  yard: { id: 'brightwater', region: 'coral', name: 'the Brightwater canoe shed', repairs: true },
};

// ---- pure rules ------------------------------------------------------------------------------------------------------------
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
/** n units of a line traded at `now`: n > 0 sold to the stall, n < 0 bought from it. */
export function applyStall(rec, id, n, now) {
  if (!rec || !rec.mk || !lineOf(id) || !Number.isFinite(n) || !n) return false;
  const p = pressureAt(rec, id, now) + n, cap = (1 - STALL_RULES.min) / STALL_RULES.perItem + 10;
  if (Math.abs(p) < 0.05) delete rec.mk[id]; else rec.mk[id] = [clamp(p, -cap - 200, cap), now];
  return true;
}
/** The supply factor at pressure p: what the stall pays falls as it is sold more; what it asks rises as it is bought out. */
export function supplyFactor(side, p) {
  return side === 'sell' ? clamp(1 + STALL_RULES.perItem * Math.max(0, -p), 1, STALL_RULES.max) : clamp(1 - STALL_RULES.perItem * Math.max(0, p), STALL_RULES.min, 1);
}
/** Units of a 'sell' line the stall still has at `now`. */
export function stockLeft(rec, id, now) {
  const l = lineOf(id); if (!l || l.side !== 'sell') return 0;
  return clamp(Math.round(l.stock + Math.min(0, pressureAt(rec, id, now))), 0, l.stock);   // (a unit is back once it is more than half made)
}
/** The base price of one unit of a fish (before the swing and supply): catch.js price, by weight, times freshness. */
export function fishBase(item, fresh = 1) {
  const P = item && ZONE_PRICES[item.speciesId]; if (!P) return 0;
  return (P.base + P.perKg * (item.weight || 0)) * clamp(fresh, 0, 1) * (isStallFish(item.speciesId) ? 1 : STALL_RULES.other);
}
/**
 * The coins for n units of a line on `day` at `now`, each unit priced on its own (the next one at the pressure the last left).
 * For a fish line pass `bases`: the base of each fish (fishBase). -> { ok, units, total, reason? }
 */
export function stallQuote(rec, id, n, day, now, bases = null) {
  const l = lineOf(id); if (!l) return { ok: false, units: [], total: 0, reason: 'The stall does not trade that.' };
  const k = Math.max(0, Math.floor(n)), units = [], sw = daySwing(id, day), dir = l.side === 'sell' ? -1 : 1;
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
  for (const [k, e] of Object.entries((rec && rec.mk) || {})) { const p = pressureAt(rec, k, now); if (Math.abs(p) >= 0.05) out.push(`${k}=${p.toFixed(2)}`); }
  return out.length ? `${now.toFixed(3)};${out.sort().join(',')}` : '';
}
export function decodeStall(s) {
  const rec = { v: 1, mk: {} };
  if (typeof s !== 'string' || !s) return rec;
  const [t, list] = s.split(';'), now = Number(t); if (!Number.isFinite(now) || !list) return rec;
  for (const kv of list.split(',')) { const [k, v] = kv.split('='), p = Number(v); if (lineOf(k) && Number.isFinite(p)) rec.mk[k] = [p, now]; }
  return rec;
}

// ---- the keeper's hours (people.js: her day puts her at the stall) -----------------------------------------------------------
const day = keeper ? keeper.day : [];
/** Is the keeper at her stall at hour h (0..24)? */
export function keeperAtStall(h) {
  if (!day.length) return true;
  let cur = day[day.length - 1];   // wraps past midnight
  for (const p of day) if (p.from <= h) cur = p;
  return cur.at === 'stall';
}
const clock = (h) => { const hh = Math.floor(h) % 24, mm = Math.round((h - Math.floor(h)) * 60); return `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'in the morning' : hh < 18 ? 'in the afternoon' : 'in the evening'}`; };
/** "Akesin keeps the stall from 6:30 in the morning until 6:30 in the evening." */
export function hoursText() {
  const i = day.findIndex((p) => p.at === 'stall'); if (i < 0) return '';
  const end = day[(i + 1) % day.length].from;
  return `${TRADE.stall.keeperName} keeps the stall from ${clock(day[i].from)} until ${clock(end)}.`;
}

// ---- the canoe shed ----------------------------------------------------------------------------------------------------------
/** The indices of the shipyard tiers built at region `region`'s yard (shipyard.js TIERS entries with regionYard === region). */
export const yardTiers = (tiers, region = 'coral') => (Array.isArray(tiers) ? tiers.map((T, i) => (T && T.regionYard === region ? i : -1)).filter((i) => i >= 0) : []);
/** Where the canoe shed's yard works on a boat: openShipyard's `where` (the slip, the boat within r metres of it). */
export const shedWhere = (shed) => {
  const s = shed && (shed.slip || shed);
  return s && Number.isFinite(s.x) ? { x: s.x, z: s.z, r: 120, name: TRADE.yard.name, yard: TRADE.yard.region } : null;
};

// ---- the region system (systems.js installs it with the loader's ctx and village.js STALL and CANOE_SHED) --------------------
/**
 * installTrade(ctx, { stall, shed }) -> { update, hide, dispose, openStall, openShed, stats }
 *   Talking to the keeper (village.js talk emits 'villagerTalk') opens the stall while she is at it (trade-ui.js openStall), or says her
 *   hours. E at the canoe shed's door opens the shipyard panel as the shed (shipyard.js, through the game's yard: ctx.yard or
 *   window.__tw.yard). update(dt) lets trade-ui.js publish the host's stall in co-op (regionTick).
 */
export function installTrade(ctx = {}, { stall = null, shed = null } = {}) {
  const { state = null, player = null, journal = null } = ctx;
  const tw = () => (typeof window !== 'undefined' && window.__tw) || {};
  const ui = () => ctx.trade || tw().trade || null;
  const yard = () => ctx.yard || tw().yard || null;
  const hour = () => (state && typeof state.hour === 'function' ? state.hour() : 12);
  const stats = { opened: 0, refused: 0, shed: 0 };
  let hidden = false, disposed = false;
  const say = (text) => { if (journal && journal.toast) journal.toast(text, 5); else if (player && player.say) player.say(text, player._t); };
  function openStall() {
    if (hidden || disposed) return false;
    if (!keeperAtStall(hour())) { stats.refused++; say(`The stall is closed. ${hoursText()}`); return false; }
    const T = ui(); if (!T || typeof T.openStall !== 'function') return false;
    const ok = T.openStall('coral', stall && Number.isFinite(stall.x) ? { x: stall.x, z: stall.z } : null);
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
    ? state.on('villagerTalk', (e) => { if (e && e.region === 'coral' && e.who === KEEPER) openStall(); }) : null;
  let rmShed = null;
  const door = shed && (shed.door || shed);
  if (state && state.addInteractable && door && Number.isFinite(door.x)) {
    rmShed = state.addInteractable({ id: 'brightwater-shed', region: 'coral', x: door.x, z: door.z, r: 3, label: 'E see the canoe shed',
      enabled: () => !hidden, use: () => openShed() });
  }
  return {
    stats, openStall, openShed,
    update(dt = 0) { if (disposed || hidden) return; const T = ui(); if (T && typeof T.regionTick === 'function') T.regionTick(dt, 'coral'); },
    hide(on = true) { hidden = !!on; },
    dispose() { if (disposed) return; disposed = true; if (typeof off === 'function') off(); if (rmShed) rmShed(); },
  };
}

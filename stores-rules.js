// Tidewright: the voyage's stores and its reckoning, the pure rules (Phase 11 task 3.3; docs/PHASE11.md section 4, "Supplies" and
// "Gear ladder"). No DOM, no three.js: voyage.js createStores runs them in the game, tests/voyage/stores.mjs runs them in node.
//
//   g.voyage.stores = { water, food, full? }   crew-days of each aboard; full: the capacity when she was provisioned (unset: not yet)
//   g.voyage.morale = 0..100                   Normal only: falls while water or food is out, comes back when it is not
//   g.voyage.dr = { ex, ez, km, th, fixes }    dead reckoning: the estimate's error east (ex) and south (ez) in metres, the log's km
//
// Capacity (capacity()): water is the boat's cask in litres (modes.js litresFor, plus modes.caskExtra: a story reward and parts2.js
// casks) at STORES.litresPerDay a crew-day; food is what her lockers stow (STORES.food by boat). The long-voyage hold (parts2.js
// VOYAGE_PARTS.hold) multiplies both. Food is the catch: the cook takes fish from the hold when the food runs low, fresh fish first
// (they spoil), then salted, smoked and dried (cooking.js preserving), so fishing on the way tops it up.
// voyageStores() and addStores() are the one way other modules read and add to the stores (encounters.js re-exports them: the
// becalmed trader sells water).
import { litresFor, SURVIVAL } from './modes.js';
import { isFood } from './cooking.js';

export const STORES = {
  litresPerDay: 4,                     // fresh water a crew-day, litres (the sloop's 20 litre cask: 5 crew-days)
  // crew-days of food each boat's lockers stow
  food: { sloop: 6, dinghy: 1, skiff: 2, cutter: 10, smack: 16, lugger: 12, catamaran: 18, schooner: 18, classic: 24, junk: 36, ketch: 50, yacht: 6, brig: 70, barque: 160 },
  hold: [1, 1.5, 2.25, 3.5],           // the long-voyage hold, by level: both capacities times this
  kgPerDay: { fresh: 1.2, salt: 0.8, smoke: 0.8, dry: 0.6 },   // kg of fish a crew-day of food
  startDays: 2,                        // Normal: ship's biscuit for this many days for the crew when a voyage is provisioned
  lowDays: 1,                          // under this many days for the crew aboard the stores are low (a watch ends on it)
  cookTo: 2,                           // the cook takes fish until there is food for this many days (never past capacity)
  morale: { max: 100, short: 80, recover: 40, low: 50 },   // Normal: points a game day lost while short, regained while not; low below this
  slow: { swim: 0.92, breath: 0.85 },  // Normal, morale low: swim speed and breath times these (never the boat)
  ration: { below: 40, days: 1 },      // Survival: a ration (one crew-day) when the food meter is under 40
};
export const DAY = 20 * 60;           // state.js DAY_SECONDS

const fin = (v, d = 0) => (Number.isFinite(v) ? v : d);
const r2 = (v) => Math.round(v * 100) / 100;

/** The stores of g.voyage, filled in where missing (0); null when no voyage is under way. */
export function voyageStores(g) {
  const v = g && g.voyage; if (!v || typeof v !== 'object') return null;
  if (!v.stores || typeof v.stores !== 'object') v.stores = { water: 0, food: 0 };
  for (const k of ['water', 'food']) if (!Number.isFinite(v.stores[k])) v.stores[k] = 0;
  return v.stores;
}
/** Add n crew-days of 'water' or 'food' (never below nothing). False, and nothing changes, with no voyage. */
export function addStores(g, kind, n) {
  const st = voyageStores(g); if (!st || (kind !== 'water' && kind !== 'food') || !Number.isFinite(n)) return false;
  st[kind] = Math.max(0, r2(st[kind] + n)); return true;
}
/** A saved stores record, cleaned (null stays null: not provisioned). */
export function cleanStores(s) {
  if (!s || typeof s !== 'object') return null;
  const out = { water: Math.max(0, fin(s.water)), food: Math.max(0, fin(s.food)) };
  if (s.full && typeof s.full === 'object') out.full = { water: Math.max(0, fin(s.full.water)), food: Math.max(0, fin(s.full.food)) };
  return out;
}

/** Crew-days of water and food she can carry. litres: her cask (modes.capacity); else litresFor(boatId) + extra. */
export function capacity({ boatId = 'sloop', litres = null, extra = 0, holdLv = 0 } = {}) {
  const k = STORES.hold[holdLv | 0] ?? 1, L = Number.isFinite(litres) ? litres : litresFor(boatId) + Math.max(0, extra | 0);
  return { water: r2(L / STORES.litresPerDay * k), food: r2((STORES.food[boatId] ?? STORES.food.sloop) * k) };
}
/** Fill her up when a voyage is provisioned. Normal: the cask full and ship's biscuit for STORES.startDays. Survival: the water in
 *  the cask (caskLitres) and no food but the catch. What is aboard already (a trader's water) is kept. */
export function provision(st, cap, { crew = 1, survival = false, caskLitres = 0 } = {}) {
  st.water = r2(Math.max(st.water || 0, survival ? Math.min(cap.water, caskLitres / STORES.litresPerDay) : cap.water));
  st.food = r2(Math.max(st.food || 0, survival ? 0 : Math.min(cap.food, crew * STORES.startDays)));
  st.full = { water: cap.water, food: cap.food };
  return st;
}
/** days game days pass with `eaters` aboard eating and drinking: returns { water, food } true for each that ran out now. */
export function consume(st, days, eaters) {
  const n = Math.max(0, days) * Math.max(0, eaters), out = { water: false, food: false };
  if (!(n > 0)) return out;
  for (const k of ['water', 'food']) { const before = st[k]; st[k] = Math.max(0, before - n); if (before > 0 && st[k] <= 0) out[k] = true; }
  return out;
}
/** Co-op, on the host: the friends aboard her, who eat from her stores (crew.js gives each a place aboard and they publish it as
 *  presence cr.s; a friend in another region, net.js's away, is not aboard). peers: net.peers(). */
export function guestsAboard(peers) {
  let n = 0;
  if (Array.isArray(peers)) for (const pe of peers) { const c = pe && !pe.away && pe.p && pe.p.cr; if (c && typeof c.s === 'string' && c.s) n++; }
  return n;
}
export const daysLeft = (st, crew) => Math.min(st.water, st.food) / Math.max(1, crew);
/** 0: enough; 1: low (under STORES.lowDays for the crew); 2: water or food is out. */
export const storesLevel = (st, crew) => (!st ? 0 : st.water <= 0 || st.food <= 0 ? 2 : daysLeft(st, crew) < STORES.lowDays ? 1 : 0);

/** Crew-days of food in one fish (0 for loot and fish that are not food). */
export function foodDaysOf(f) {
  if (!f || f.loot || !f.speciesId || !isFood(f.speciesId)) return 0;
  const kg = STORES.kgPerDay[f.pres] || STORES.kgPerDay.fresh;
  return Math.max(0, fin(f.weight)) / kg;
}
/** The cook takes fish from the hold while the food is under STORES.lowDays for the crew: fresh fish first, then the preserved, until
 *  there is food for STORES.cookTo days (never past cap). Returns { ids, days } of what was taken (the caller removes the fish). */
export function stowCatch(st, hold, { crew = 1, cap = Infinity } = {}) {
  const out = { ids: [], days: 0 };
  if (!Array.isArray(hold) || st.food >= Math.max(1, crew) * STORES.lowDays || st.food >= cap) return out;
  const want = Math.min(cap, Math.max(1, crew) * STORES.cookTo);
  const rank = (f) => (f.pres ? 1 + (f.pres === 'salt' ? 0 : f.pres === 'smoke' ? 1 : 2) : 0);   // fresh, salted, smoked, dried
  const food = hold.filter((f) => foodDaysOf(f) > 0).sort((a, b) => rank(a) - rank(b) || (a.id || 0) - (b.id || 0));
  for (const f of food) {
    if (st.food >= want) break;
    const d = foodDaysOf(f); st.food = r2(Math.min(cap, st.food + d)); out.ids.push(f.id); out.days = r2(out.days + d);
  }
  return out;
}
/** Normal: morale over `days` game days, short of water or food or not. Returns the new value. */
export function stepMorale(m, days, short) {
  const M = STORES.morale, v = Number.isFinite(m) ? m : M.max;
  return Math.max(0, Math.min(M.max, v + (short ? -M.short : M.recover) * Math.max(0, days)));
}
/** Survival: a ration from the stores when the food meter is low. Returns the meter points to eat (0: none taken). */
export function rationFrom(st, foodMeter) {
  if (!(foodMeter < STORES.ration.below) || st.food < STORES.ration.days) return 0;
  st.food = r2(st.food - STORES.ration.days);
  return STORES.ration.days * SURVIVAL.drainPerDay.food;
}

// ───────────────────────────── dead reckoning: the log line and the chronometer ─────────────────────────────
// Without a log line the speed is a guess; the line streamed astern reads the distance run. The estimate drifts off the truth at
// rate[log level] of the distance run, in a direction that holds until the next fix (a steady error of the compass and the log). A
// star sight in the sextant's ring (starnav.js) fixes the latitude (north and south) to within latFix; with the chronometer it
// fixes the longitude too, to within chrono[level]. -z is north (starnav.js), so latitude is z.
export const DR = { rate: [0.12, 0.06, 0.03, 0.015], latFix: 800, chrono: [Infinity, 1500, 600, 200], every: 600 };   // every: game s between fixes
/** The seeded direction of the error after n fixes (radians). */
export const drAngle = (seed, n) => { let h = ((seed >>> 0) ^ Math.imul((n | 0) + 1, 0x9e3779b1)) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0; h ^= h >>> 13; return ((h >>> 0) / 4294967296) * Math.PI * 2; };
export function cleanDr(d, seed = 0) {
  if (!d || typeof d !== 'object') return { ex: 0, ez: 0, km: 0, th: drAngle(seed, 0), fixes: 0, fixT: -Infinity };
  return { ex: fin(d.ex), ez: fin(d.ez), km: Math.max(0, fin(d.km)), th: fin(d.th, drAngle(seed, 0)), fixes: Math.max(0, fin(d.fixes) | 0), fixT: fin(d.fixT, -Infinity) };
}
/** She ran `m` metres with log line level L: the log counts it, and the error grows. */
export function drStep(d, m, L = 0) {
  if (!(m > 0)) return d;
  const r = DR.rate[L | 0] ?? DR.rate[0];
  d.km = Math.round((d.km + m / 1000) * 1000) / 1000; d.ex += Math.cos(d.th) * m * r; d.ez += Math.sin(d.th) * m * r;
  return d;
}
export const drError = (d) => Math.hypot(d.ex, d.ez);
const cut = (v, lim) => Math.sign(v) * Math.min(Math.abs(v), lim);
/** A star sight: latitude fixed; with the chronometer at level C the longitude as well. A new error direction from here on. */
export function drFix(d, C = 0, seed = 0) {
  d.ez = cut(d.ez, DR.latFix);
  if (C > 0) { const lim = DR.chrono[C] ?? DR.chrono[1]; d.ex = cut(d.ex, lim); d.ez = cut(d.ez, Math.min(DR.latFix, lim)); }
  d.fixes++; d.th = drAngle(seed, d.fixes);
  return d;
}

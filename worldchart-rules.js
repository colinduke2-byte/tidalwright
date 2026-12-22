// Tidewright: the world chart's rules (Phase 11 task 3.5; docs/PHASE11.md section 5). Pure functions, no page, so a node test can run them.
// Everything written here lands in state.g.chart = { regions, log } and nowhere else.
//
//   chart.regions[id] = { name, at: {x, z}, half, state: 'heard' | 'charted' }   regions the player knows of (home is always charted;
//                       a region with a saved fog string `explored` counts as charted too)
//   chart.log         = legs, oldest first: { id, from, to, day0, day1, km, hrs, stores, enc, open?, pts, vid? }
//                       vid: the voyage the leg belongs to (voyage.js); the watches of one voyage carry on one leg (reopenLeg), so
//                       hrs and stores add up over its watches
//                       pts is flat integers in 64 m units: the first point absolute (x, z), then one delta (dx, dz) per point. A point is
//                       added every 500 m under way; the log keeps at most 4000 points in all, dropping the oldest first.
//   Positions are global metres: the region's origin (ix, iz in 4096 m steps) plus the local position.
import { DAY_SECONDS } from './state.js';

export const STEP = 4096;                 // regions sit at multiples of this (global metres)
export const UNIT = 64;                   // log points are stored in units of this many metres
export const LOG_EVERY = 500;             // a point every this many metres at sea
export const LOG_CAP = 4000;              // points kept in the whole log
export const LEG_CAP = 1000;              // points kept in one finished leg: a longer one is thinned (every other point) when it ends
export const KNOT = 1852 / 3600;          // m/s
export const CRUISE_MS = 6 * KNOT;        // HOOK 3.1: the planner's boat speed until passage-mode polars exist (the plan's "6 kn")
export const PASSAGE_FACTOR = 30;         // a stand-a-watch passage runs the boat 30 times faster; the game clock runs at its normal speed (PHASE11 section 4)
export const MARGIN = 1.25;               // stores carried over the estimate, for a headwind

const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const q = (m) => Math.round(m / UNIT);
const lastRaw = new WeakMap();   // the exact last position of an open leg (not saved: after a load the 64 m rounded one stands in)

// ---- the shape of g.chart ----
export function ensureChart(g) {
  if (!isObj(g.chart)) g.chart = { regions: {}, log: [] };
  if (!isObj(g.chart.regions)) g.chart.regions = {};
  if (!Array.isArray(g.chart.log)) g.chart.log = [];
  return g.chart;
}

// ---- the route log ----
/** Metres -> flat delta-coded integers. */
export function encodePts(points) {
  const out = []; let px = 0, pz = 0;
  for (let i = 0; i < points.length; i++) {
    const x = q(points[i][0]), z = q(points[i][1]);
    out.push(i === 0 ? x : x - px, i === 0 ? z : z - pz); px = x; pz = z;
  }
  return out;
}
/** Flat integers -> [[x, z]] in metres (64 m steps). */
export function decodePts(flat) {
  const out = []; let x = 0, z = 0;
  for (let i = 0; i + 1 < (flat ? flat.length : 0); i += 2) { x += flat[i]; z += flat[i + 1]; out.push([x * UNIT, z * UNIT]); }
  return out;
}
export const pointCount = (log) => log.reduce((n, L) => n + (L.pts ? L.pts.length >> 1 : 0), 0);

/** Keep at most `cap` points: the oldest points go first. A leg that loses its first point has its next one made absolute. */
export function trimLog(log, cap = LOG_CAP) {
  let over = pointCount(log) - cap;
  while (over > 0 && log.length) {
    const L = log[0], n = L.pts.length >> 1;
    if (n <= over) { over -= n; if (log.length === 1 && L.open) { L.pts = []; break; } log.shift(); continue; }
    const pts = decodePts(L.pts).slice(over);
    L.pts = encodePts(pts); over = 0;
  }
  return log;
}

/** Thin a leg to at most `cap` points by dropping every other point, again if need be. The first and the last point stay. */
export function thinLeg(L, cap = LEG_CAP) {
  let pts = decodePts(L.pts);
  while (pts.length > cap && pts.length > 2) { const last = pts[pts.length - 1]; pts = pts.filter((_, i) => i % 2 === 0); if (pts[pts.length - 1] !== last) pts.push(last); }
  L.pts = encodePts(pts); return L;
}

/** The leg being sailed, if any: the last entry while it has `open`. */
export const openLeg = (chart) => { const L = chart.log[chart.log.length - 1]; return L && L.open ? L : null; };

/** Start a leg. `t0` is the absolute game second (day * DAY_SECONDS + time). */
export function beginLeg(chart, { from, to, day0 = 0, id = null, vid = null }) {
  const old = openLeg(chart); if (old) endLeg(chart, { day1: old.day0 });
  const L = { id: id ?? `leg${chart.log.length + 1}-${day0}`, from: String(from), to: String(to), day0: num(day0), day1: null, km: 0, hrs: 0, stores: null, enc: [], open: true, pts: [] };
  if (vid != null) L.vid = String(vid);
  chart.log.push(L); return L;
}
/** Open the last leg again (the next watch of the same voyage carries on it). Only the last leg, and only a closed one. */
export function reopenLeg(chart, L) {
  if (!L || L.open || chart.log[chart.log.length - 1] !== L) return false;
  L.open = true; return true;
}
/** Add a global position to the open leg if it is 500 m or more from the last point. Returns true when a point was added. */
export function addPoint(chart, x, z) {
  const L = openLeg(chart); if (!L || !Number.isFinite(x) || !Number.isFinite(z)) return false;
  const pts = decodePts(L.pts), last = lastRaw.get(L) || pts[pts.length - 1];
  if (last) {
    const d = Math.hypot(x - last[0], z - last[1]);
    if (d < LOG_EVERY) return false;
    L.km = Math.round((L.km + d / 1000) * 100) / 100;
  }
  const prev = pts[pts.length - 1];
  L.pts.push(prev ? q(x) - q(prev[0]) : q(x), prev ? q(z) - q(prev[1]) : q(z)); lastRaw.set(L, [x, z]);
  trimLog(chart.log); return true;
}
/** Close the open leg. `hrs` is the time under way in hours, `stores` { food, water } used in crew-days, `enc` the encounter ids met. */
export function endLeg(chart, { day1, hrs, stores = null, enc = null } = {}) {
  const L = openLeg(chart); if (!L) return null;
  thinLeg(L); delete L.open; L.day1 = num(day1, L.day0); L.hrs = Math.round((num(L.hrs) + num(hrs)) * 10) / 10;   // (adds: a reopened leg)
  if (stores) { const p = L.stores, add = (a, b) => Math.round((num(a) + num(b)) * 10) / 10; L.stores = p ? { food: add(p.food, stores.food), water: add(p.water, stores.water) } : { food: num(stores.food), water: num(stores.water) }; }
  if (Array.isArray(enc)) L.enc = enc.slice(0, 40).map(String);
  return L;
}

/** Note an encounter id on the open leg (at most 40 a leg). Returns true when it was written. */
export function noteEncounter(chart, id) {
  const L = openLeg(chart); if (!L || typeof id !== 'string' || L.enc.length >= 40) return false;
  L.enc.push(id); return true;
}

// ---- regions ----
export const validAt = (at) => !!at && Number.isFinite(at.x) && Number.isFinite(at.z) && at.x % STEP === 0 && at.z % STEP === 0;
/** Put a region package (or any { id, name, at, half }) on the chart as heard of, unless it is already known better. */
export function noteRegion(chart, pkg, state = 'heard') {
  if (!pkg || typeof pkg.id !== 'string' || !validAt(pkg.at)) return false;
  const r = chart.regions[pkg.id] || (chart.regions[pkg.id] = {});
  r.name = pkg.name || pkg.id; r.at = { x: pkg.at.x, z: pkg.at.z }; r.half = num(pkg.half, 8000);
  if (Array.isArray(pkg.approaches)) r.approaches = pkg.approaches.filter((a) => a && Number.isFinite(a.x) && Number.isFinite(a.z)).slice(0, 8).map((a) => ({ id: String(a.id), x: a.x, z: a.z, name: String(a.name || a.id) }));
  if (state === 'charted' || r.state !== 'charted') r.state = state;
  return true;
}
/** 'charted', 'heard' or 'unknown'. Home is always charted. */
export function regionState(chart, id) {
  if (id === 'home') return 'charted';
  const r = chart && chart.regions && chart.regions[id];
  if (!r) return 'unknown';
  if (r.state === 'charted' || (typeof r.explored === 'string' && r.explored)) return 'charted';
  return r.state === 'heard' ? 'heard' : 'unknown';
}
/** Every region to draw: the home package, packages the host knows of, and regions saved on the chart. Each with its state. */
export function listRegions(chart, packages = []) {
  const by = new Map();
  for (const p of packages) if (p && typeof p.id === 'string' && validAt(p.at)) by.set(p.id, { id: p.id, name: p.name || p.id, at: p.at, half: num(p.half, 8000), approaches: p.approaches || [] });
  for (const [id, r] of Object.entries(chart.regions)) if (!by.has(id) && validAt(r.at)) by.set(id, { id, name: r.name || id, at: r.at, half: num(r.half, 8000), approaches: r.approaches || [] });
  const out = [];
  for (const r of by.values()) { const s = regionState(chart, r.id); out.push({ ...r, state: s }); }
  return out.sort((a, b) => (a.id === 'home' ? -1 : b.id === 'home' ? 1 : a.at.x - b.at.x || a.at.z - b.at.z));
}
/** Where the player is, in global metres: the origin shift plus the local position. */
export const globalPos = (world, x, z) => ({ x: num(world && world.origin && world.origin.ix) * STEP + x, z: num(world && world.origin && world.origin.iz) * STEP + z });
/** Harbours a voyage can aim for, from the regions you have heard of or charted. Each is { key, region, name, x, z } in global metres. */
export function destinations(regions) {
  const out = [];
  for (const r of regions) {
    if (r.state === 'unknown') continue;
    if (!r.approaches.length) out.push({ key: `${r.id}:`, region: r.id, name: r.name, x: r.at.x, z: r.at.z, local: { x: 0, z: 0 } });
    for (const a of r.approaches) out.push({ key: `${r.id}:${a.id}`, region: r.id, name: `${a.name}, ${r.name}`, x: r.at.x + a.x, z: r.at.z + a.z, local: { x: a.x, z: a.z } });
  }
  return out;
}

// ---- the waypoint's origin mark (Phase 12 task 3.1) ----
// A waypoint is saved in the local metres of where it was set. At home that is { x, z } as before (the home origin never moves).
// Anywhere else it carries its region, the origin it was set under in 4096 m steps (ox, oz) and its global place (gx, gz), so one
// set on the open sea, where the origin follows the boat, still marks the same water after a shift. The world chart's planner
// writes { x, z, region, gx, gz } for a harbour of another region (worldchart.js); voyage.js reads gx, gz as the destination.
/** The waypoint to save for local (x, z) set in region `rg` while the origin stands at `origin` ({ x, z } metres). */
export function markWaypoint(x, z, rg, origin) {
  if (!rg || rg === 'home') return { x, z };
  const ox = Math.round(num(origin && origin.x) / STEP), oz = Math.round(num(origin && origin.z) / STEP);
  return { x, z, region: rg, ox, oz, gx: Math.round(ox * STEP + x), gz: Math.round(oz * STEP + z) };
}
/** Where a saved waypoint lies now, in local metres, for region `rg` with the origin at `origin`; null when it is not on this chart.
 *  Its own region's: x, z, moved by the origin's shift since it was set (a waypoint with no mark: as saved, the region's origin is
 *  its own `at`). Another region's place with a global place (gx, gz), or a home one: that place, so the map and its edge marker point
 *  at it from wherever you are. */
export function waypointHere(w, rg, origin) {
  if (!w || !Number.isFinite(w.x) || !Number.isFinite(w.z)) return null;
  const ox = num(origin && origin.x), oz = num(origin && origin.z);
  if ((w.region || 'home') === (rg || 'home')) {
    if (!Number.isFinite(w.ox) || !Number.isFinite(w.oz)) return { x: w.x, z: w.z };
    return { x: w.x + w.ox * STEP - ox, z: w.z + w.oz * STEP - oz };
  }
  if (Number.isFinite(w.gx) && Number.isFinite(w.gz)) return { x: w.gx - ox, z: w.gz - oz };
  if ((w.region || 'home') === 'home') return { x: w.x - ox, z: w.z - oz };   // a home waypoint: the home sea stands at (0, 0)
  return null;
}

// ---- the planner ----
export const distance = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
/** Compass bearing in degrees, 0 = north (north is -z, as on the map). */
export const bearing = (a, b) => (Math.atan2(b.x - a.x, -(b.z - a.z)) * 180 / Math.PI + 360) % 360;
/** Rough time for `metres` at `speed` m/s on watch: the real minutes of the passage (the boat sails `factor` times faster), and the
 *  game time it takes, in game hours and sea days of DAY_SECONDS (the game clock runs at its normal speed on watch, so 100 km at
 *  6 kn is about 0.9 of a game day). The stores are reckoned on those days. */
export function eta(metres, speed = CRUISE_MS, factor = PASSAGE_FACTOR) {
  const s = Number.isFinite(speed) && speed > 0 ? speed : CRUISE_MS, real = Math.max(0, metres) / s / factor;   // real seconds = game seconds
  return { hours: real / (DAY_SECONDS / 24), days: real / DAY_SECONDS, passageMin: real / 60 };
}
/** Stores for a passage of `days` sea days with a margin, whole crew-days of food and of water for `crew` people. */
export function storesNeeded(days, crew = 1) {
  const d = Math.max(1, Math.ceil(Math.max(0, days) * MARGIN)); return { days: d, food: d * crew, water: d * crew };
}
/** The planner's whole answer for a destination. `aboard` is { food, water } in crew-days, or null when stores are not tracked yet (HOOK 3.3). */
export function plan(from, dest, { speed = CRUISE_MS, aboard = null, crew = 1 } = {}) {
  const m = distance(from, dest), e = eta(m, speed), need = storesNeeded(e.days, crew);
  const short = aboard ? { food: Math.max(0, need.food - num(aboard.food)), water: Math.max(0, need.water - num(aboard.water)) } : null;
  return { metres: m, km: m / 1000, bearing: bearing(from, dest), ...e, need, aboard, short, enough: short ? short.food === 0 && short.water === 0 : null };
}

/** A new voyage's seed (voyage.js, when a watch or the open sea makes one): the day and the 10-minute slot of its clock, so the
 *  planner's forecast, worked out in the same slot, is the weather the voyage gets, and a co-op guest (whose clock follows the
 *  host's to within seconds) gets the host's forecast. It was the clock's second, so two players, or one player a second apart,
 *  got different fronts. */
export const SEED_SLOT = 600;
export const slotTime = (time) => Math.floor(num(time) / SEED_SLOT) * SEED_SLOT;
export const voyageSeed = (day, time) => (num(day) * 7919 + slotTime(time)) >>> 0;
/** The voyage the weather forecasts for a planned passage: from here to the harbour, as a watch begun now would set it (voyage.js).
 *  seed: a voyage's seed to use when this save has none under way (a co-op guest: the host's voyage, w.vs), else null. */
export function forecastVoyage(g, from, dest, seed = null) {
  const v = g.voyage, s = v && Number.isFinite(v.seed) ? v.seed : Number.isFinite(seed) ? seed >>> 0 : voyageSeed(g.day, g.time);
  return { seed: s, from: { x: Math.round(from.x), z: Math.round(from.z) }, to: { x: Math.round(dest.x), z: Math.round(dest.z) }, day: num(g.day), time: slotTime(g.time) };
}
/** The planner's forecast row text from weather.forecast()'s answer, or null when there is no forecast to give. */
export function forecastLine(fc) {
  if (!fc || typeof fc !== 'object') return null;
  return typeof fc.text === 'string' && fc.text ? fc.text : 'No fronts expected on the way.';
}

// ---- words ----
export const fmtKm = (m) => (m >= 100000 ? `${Math.round(m / 1000)} km` : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 5) * 5} m`);
export const fmtHours = (h) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${h.toFixed(h < 10 ? 1 : 0)} h` : `${(h / 24).toFixed(1)} days`);
export const fmtMin = (m) => (m < 1 ? 'under a minute' : m < 90 ? `about ${Math.round(m)} min` : `about ${(m / 60).toFixed(1)} h`);
export const gameSecond = (g) => num(g.day) * DAY_SECONDS + num(g.time);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** The journal's Voyages page: one line per leg, newest first. */
export function logHTML(chart, names = {}) {
  const legs = chart.log.filter((L) => !L.open);
  const open = openLeg(chart);
  if (!legs.length && !open) return '<p class="twj-empty">No voyages yet. When you sail between the home islands and the far shores, each passage is written here.</p>';
  const row = (L) => `<li><b>${esc(L.from)} to ${esc(L.to)}</b> · day ${L.day0}${L.day1 != null && L.day1 !== L.day0 ? ` to ${L.day1}` : ''} · ${L.km.toFixed(L.km >= 10 ? 0 : 1)} km${L.hrs ? ` · ${fmtHours(L.hrs)} under way` : ''}${L.stores ? ` · ${L.stores.food} food, ${L.stores.water} water crew-days used` : ''}${L.enc && L.enc.length ? ` · ${[...new Set(L.enc)].map((id) => esc(names[id] || id)).join(', ')}` : ''}</li>`;
  return `<ul>${open ? `<li><b>${esc(open.from)} to ${esc(open.to)}</b> · under way since day ${open.day0} · ${open.km.toFixed(1)} km</li>` : ''}${legs.slice().reverse().map(row).join('')}</ul>`;
}

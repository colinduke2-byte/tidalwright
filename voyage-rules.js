// Tidewright: the rules of a passage under a standing watch (Phase 11 task 3.1; docs/PHASE11.md section 4). Pure functions, no page,
// so node tests can run them. voyage.js puts them on the boat; voyage-polars.json holds the measured table they read.
//
// The polar table (voyage-polars.json, written by tests/voyage/make-polars.mjs from the real boat, ocean.js + shipyard.js, headless):
//   twa[]  true wind angles, degrees off the bow;   tws[]  true wind speeds, m/s;   vk[]  speed fractions (see drive below)
//   drag   { lin, quad, wall, hull }: ocean.js's hull drag (DRAG_LIN, DRAG_QUAD, DRAG_WALL, HULL_SPEED), copied by the generator;
//          tests/voyage/polars.mjs fails if the physics no longer agrees with them
//   tiers[id] = {
//     hull, lee                stock boat.tune.hull and boat.tune.lee of the tier (applyTune with no upgrades)
//     speed[i][j]              her steady speed (m/s) at twa[i], tws[j]: stock, full sail, sails trimmed, holding the angle
//     drive[i][j][k]           the sails' drive per unit of drive multiplier at speed speed[i][j] * vk[k], measured with her speed held
//     leeK[i][j]               leeway (m/s, to leeward) per m/s of speed at that cell
//     reef[r - 1][i]           how much of the full-sail drive is left with r reefs tied in (r = 1..3), at twa[i] and 7 m/s of wind
//     sea: { wave[], twa[], k[w][a] }   mean speed in a seaway (ocean wave factor wave[w]) over her flat-sea speed, at twa[a], 7 m/s
//   }
// Why the drive curve: in her steady state the drive of her sails (driveMult x reef area x f(v), f falling or rising with the apparent
// wind) equals her hull drag, which has a wall at HULL_SPEED x tune.hull x driveMult. A better sail (driveMult, up to 1.22), a reef,
// copper or wear (tune.hull) and water in the bilge (damage.js scales tune.hull) move one side or the other, so the speed is solved
// from the measured f(v) rather than read off a stock-only table.
export const PASSAGE = {
  factor: 30,           // the boat and the game clock run 30 times faster under a standing watch (worldchart-rules.js PASSAGE_FACTOR)
  landKm: 3,            // land closer than this ends a watch, and a watch needs more than this to start
  shoalM: 3000,         // shallow water this far ahead along her heading ends a watch
  shoalStep: 60,        // m between the depth checks along that line
  spoutKm: 3,           // a waterspout this close ends a watch
  storm: 0.55,          // weather sigma of a storm: no watch in one (travel.js TRAVEL.sleep.storm)
  squall: 0.27,         // weather sigma of a squall
  sigmaRise: 0.12,      // the weather worsening by this much since the watch began ends it
  maxWind: 13,          // m/s of true wind: above it (the edge of ocean.js's gale) a watch ends, or will not start
  minSpeed: 0.6,        // m/s: under this the wind has died or headed her, and the watch ends
  water: 40,            // bilge water (damage.js points) that ends a watch, or stops one starting
  ease: 20,             // game seconds for her speed to follow a change of wind under a watch
  check: 0.25,          // real seconds between the watch's checks
};
export const KNOT = 1852 / 3600;
const D2R = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

// ---- the table ----
/** Index and fraction of x in the ascending grid g, clamped to its ends. */
export function gridAt(g, x) {
  if (!(x > g[0])) return [0, 0];
  const n = g.length - 1;
  if (x >= g[n]) return [n - 1, 1];
  let i = 0; while (i < n - 1 && x >= g[i + 1]) i++;
  return [i, (x - g[i]) / (g[i + 1] - g[i])];
}
/** ocean.js's hull drag at speed v (m/s) with the wall at W x HULL_SPEED (W = tune.hull x driveMult), sailing straight. */
export function hullDrag(P, v, W) {
  const d = P.drag, over = Math.max(0, Math.abs(v) - d.hull * W);
  return v * (d.lin + d.quad * Math.abs(v) + d.wall * over * over);
}
/** The steady speed of one table cell for a drive multiplier D and a hull factor W (both relative to that cell's measurement). */
export function cellSpeed(P, T, i, j, D, W) {
  const v0 = T.speed[i][j]; if (!(v0 > 0.02) || !(D > 0)) return 0;
  const f = T.drive[i][j], vk = P.vk, vs = (k) => v0 * vk[k];
  const fAt = (v) => { if (v <= vs(0)) return f[0]; const [k, u] = gridAt(vk, v / v0); return f[k] + u * (f[k + 1] - f[k]); };   // flat past either end
  let lo = 0, hi = v0 * vk[vk.length - 1] * 1.25;
  if (D * fAt(hi) > hullDrag(P, hi, W)) return hi;
  for (let n = 0; n < 40; n++) { const m = (lo + hi) / 2; if (D * fAt(m) > hullDrag(P, m, W)) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
/** Monotone cubic interpolation (Fritsch and Carlson) on the grid xs between nodes i and i + 1 at fraction u; f(k) is the value at node k. */
export function pchip(xs, f, i, u) {
  const n = xs.length, y0 = f(i); if (u === 0) return y0;
  const y1 = f(i + 1); if (u === 1) return y1;
  const sec = (k) => (f(k + 1) - f(k)) / (xs[k + 1] - xs[k]);
  const slope = (k) => {
    if (k <= 0) return sec(0); if (k >= n - 1) return sec(n - 2);
    const a = sec(k - 1), b = sec(k); if (a * b <= 0) return 0;
    const ha = xs[k] - xs[k - 1], hb = xs[k + 1] - xs[k], w1 = 2 * hb + ha, w2 = hb + 2 * ha;
    return (w1 + w2) / (w1 / a + w2 / b);
  };
  const h = xs[i + 1] - xs[i], t2 = u * u, t3 = t2 * u;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + u) * h * slope(i) + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * slope(i + 1);
}
/** Ratio of the reefed drive to full sail for tier T, reef r (0..3), at grid angle index i. */
export const reefK = (T, r, i) => (r > 0 && T.reef && T.reef[r - 1] ? T.reef[r - 1][i] : 1);
/** The seaway's effect on her speed: wave is ocean.weather.wave (1 = the fair-weather swell, where the seaway is off). */
export function seaK(T, twaDeg, wave) {
  const S = T.sea; if (!S || !(wave > 1)) return 1;
  const [a, u] = gridAt(S.twa, twaDeg), [w, x] = gridAt([1, ...S.wave], wave);
  const row = (wi) => (wi === 0 ? 1 : S.k[wi - 1][a] + u * (S.k[wi - 1][a + 1] - S.k[wi - 1][a]));
  return row(w) + x * (row(w + 1) - row(w));
}

/**
 * The passage speed of a boat: { speed (m/s through the water), lee (m/s to leeward), twa (deg) }.
 *   tier      the tier's id ('sloop' ...); twa: true wind angle (rad, either side); tws: true wind speed (m/s)
 *   o.drive   boat.driveMult (sails upgrade, 1 stock);  o.reef: boat.reef (0..3);  o.hull: boat.tune.hull as it is now, times damage.js's
 *             bilge-water factor (default: the stock hull);  o.lee: boat.tune.lee now (default stock);  o.wave: ocean.weather.wave (default 1)
 */
export function polar(P, tier, twa, tws, o = {}) {
  const T = P && P.tiers && (P.tiers[tier] || P.tiers.sloop);
  const out = { speed: 0, lee: 0, twa: Math.abs(wrapPi(twa)) / D2R };
  if (!T || !(tws > 0)) return out;
  const dm = Number.isFinite(o.drive) && o.drive > 0 ? o.drive : 1, reef = clamp(Math.round(o.reef || 0), 0, 3);
  const hull = Number.isFinite(o.hull) && o.hull > 0 ? o.hull : T.hull, W = hull * dm;
  const A = out.twa, [i, u] = gridAt(P.twa, A);
  // below the lightest wind of the table, the speed falls to nothing in proportion
  const light = tws < P.tws[0] ? tws / P.tws[0] : 1, [j, w] = gridAt(P.tws, tws);
  // the speed: a monotone cubic (PCHIP) through the cells, along the wind speed and then the angle (the polar is curved, most near
  // the no-go zone, where straight lines between the grid points ran 5% low); the leeway ratio: straight lines
  const memo = new Map(), cell = (ii, jj) => { const k = ii * 64 + jj; if (!memo.has(k)) memo.set(k, cellSpeed(P, T, ii, jj, dm * reefK(T, reef, ii), W)); return memo.get(k); };
  const v = Math.max(0, pchip(P.twa, (ii) => pchip(P.tws, (jj) => cell(ii, jj), j, w), i, u));
  let lk = 0;
  for (const [ii, a] of [[i, 1 - u], [i + 1, u]]) for (const [jj, b] of [[j, 1 - w], [j + 1, w]]) if (a * b) lk += a * b * T.leeK[ii][jj];
  out.speed = v * light * seaK(T, A, o.wave);
  const reefA = [1, 0.8, 0.6, 0.38][reef], leeScale = Number.isFinite(o.lee) && T.lee > 0 ? o.lee / T.lee : 1;
  out.lee = out.speed * lk * reefA * leeScale;
  return out;
}

/** A planner's cruising speed (m/s): the polar averaged over the reaching angles 60 to 150 degrees, never under 1 kn. */
export function cruise(P, tier, tws, o = {}) {
  let s = 0, n = 0;
  for (let a = 60; a <= 150; a += 15) { s += polar(P, tier, a * D2R, tws, o).speed; n++; }
  return Math.max(KNOT, s / n);
}

// ---- the watch ----
/** The heading a watch holds: the course keeper's compass course, or the wind vane's angle to the true wind. */
export const watchHeading = (W, windDir) => (W.compass ? W.hdg : windDir + Math.PI - W.twa);

/** One passage step: moves p = { x, z, v } along heading h for dt real seconds at the polar target, sped up by factor. Returns metres. */
export function advance(p, h, target, lee, dt, factor = PASSAGE.factor, ease = PASSAGE.ease) {
  const g = dt * factor;
  p.v += (target - p.v) * Math.min(1, g / ease);
  const fx = Math.sin(h), fz = Math.cos(h), lx = fz, lz = -fx, l = p.v > 0 && target > 0 ? lee * p.v / target : 0;
  const dx = (fx * p.v + lx * l) * g, dz = (fz * p.v + lz * l) * g;
  p.x += dx; p.z += dz;
  return Math.hypot(dx, dz);
}

/** Distance (m) from (x, z) to the nearest island's edge, over island records { x, z, r }. */
export function landDistance(islands, x, z) {
  let d = Infinity;
  for (const I of islands || []) { const e = Math.hypot(x - I.x, z - I.z) - (I.r || 0); if (e < d) d = e; }
  return d;
}
/** Distance (m) along the heading to the first water shallower than need, within range; -1 if none. */
export function shoalAlong(groundAt, x, z, h, range, need, step = PASSAGE.shoalStep) {
  const dx = Math.sin(h), dz = Math.cos(h);
  for (let d = step; d <= range; d += step) if (-groundAt(x + dx * d, z + dz * d) < need) return d;
  return -1;
}

/**
 * What stops a watch, in order of urgency. ctx holds plain numbers and flags (voyage.js gathers them each check):
 *   { key, aboard, vane, anchored, guestJoined, land (m to land), shoal (m, -1 none), rogue, spout (m, Infinity none), encounter,
 *     sigma, sigma0, wind (m/s), speed, damage (new damage since the watch began), water, storesLow }
 * Returns null, or { why, text }: why is one of the INTERRUPTS ids. start: true checks the rules for starting one (the texts say why not).
 */
export const INTERRUPTS = ['key', 'left', 'vane', 'guest', 'land', 'shoal', 'hazard', 'weather', 'damage', 'stores', 'wind'];
export function interrupt(c, { start = false } = {}) {
  if (!start && c.key) return { why: 'key', text: 'You take the helm. The watch is over.' };
  if (!c.aboard) return { why: 'left', text: start ? 'Be aboard your own boat to stand a watch.' : 'You have left the boat. The watch is over.' };
  if (c.guestJoined) return { why: 'guest', text: start ? 'Only the host stands a watch, and only with nobody new arriving.' : 'A friend has come aboard. The watch ends so you can greet them.' };
  if (!c.vane || c.anchored) return { why: 'vane', text: start ? (c.anchored ? 'Raise the anchor first. A watch is kept under sail.' : 'Set the wind vane or the course keeper first (V). The watch needs it to hold her course.') : 'The vane has let go. The watch is over.' };
  if (c.land < PASSAGE.landKm * 1000) return { why: 'land', text: start ? `Land is ${(c.land / 1000).toFixed(1)} km off. Stand a watch on the open sea, more than ${PASSAGE.landKm} km from land.` : 'Land in sight, under 3 km off. The watch calls you up on deck.' };
  if (c.shoal >= 0) return { why: 'shoal', text: start ? `Shallow water ${(c.shoal / 1000).toFixed(1)} km ahead. Stand a watch with deep water ahead.` : `Shallow water ${(c.shoal / 1000).toFixed(1)} km ahead. The watch calls you up on deck.` };
  if (c.rogue) return { why: 'hazard', text: start ? 'A big sea is running. Not now.' : 'A big sea is building. The watch calls you up on deck.' };
  if (c.spout < PASSAGE.spoutKm * 1000) return { why: 'hazard', text: start ? 'A waterspout is near. Not now.' : 'A waterspout is forming nearby. The watch calls you up on deck.' };
  if (c.encounter) return { why: 'hazard', text: start ? 'Something is happening around the boat. Watch it first.' : 'Something in the water. The watch calls you up on deck.' };
  if (c.sigma >= PASSAGE.storm) return { why: 'weather', text: start ? 'Not in a storm. Ride it out at the helm.' : 'The weather is turning to a storm. The watch calls you up on deck.' };
  if (!start && c.sigma - c.sigma0 >= PASSAGE.sigmaRise) return { why: 'weather', text: 'The weather is changing. The watch calls you up on deck.' };
  if (c.wind > PASSAGE.maxWind) return { why: 'weather', text: start ? 'Too much wind for a watch. Reef and keep the helm.' : 'The wind is rising to a gale. The watch calls you up on deck.' };
  if (c.damage) return { why: 'damage', text: 'She has taken damage. The watch calls you up on deck.' };
  if (c.water >= PASSAGE.water) return { why: 'damage', text: start ? 'Pump the bilge first (Q).' : 'Water is rising in the bilge. The watch calls you up on deck.' };
  if (c.storesLow) return { why: 'stores', text: start ? 'Stores are too low for a watch.' : 'Stores are running low. The watch calls you up on deck.' };
  if (c.speed < PASSAGE.minSpeed) return { why: 'wind', text: start ? 'Too little wind on this course for a watch.' : 'The wind has died or headed her. The watch calls you up on deck.' };
  return null;
}

/** The saved form of a watch inside g.voyage, cleaned (a bad value turns the watch off). */
export function cleanWatch(w) {
  if (!w || typeof w !== 'object' || !w.on || !Number.isFinite(w.twa) || !Number.isFinite(w.hdg)) return null;   // no course to hold: no watch
  const n = (v, d = 0) => (Number.isFinite(v) ? v : d);
  return { on: true, compass: !!w.compass, twa: wrapPi(n(w.twa)), hdg: wrapPi(n(w.hdg)), v: clamp(n(w.v), 0, 30), km: Math.max(0, n(w.km)), t0: n(w.t0), leg: !!w.leg, made: !!w.made };
}

/** Landfall (it closes a voyage between regions, voyage.js): a voyage that has been out on the open sea (`v.sea`) makes landfall
 *  in a content region (inside its ring: the region loader has arrived, so the region is not the open sea) once the boat is
 *  anchored, moored or beached (stopped where the water is shallower than her draught) within LANDFALL.near metres of the
 *  edge of one of its islands. */
export const LANDFALL = { near: 2000, beachedSpeed: 0.5 };
/** c: { sea, region, anchored, moored, depth, draught, speed, land } (land: metres to the nearest island edge). */
export function isLandfall(c) {
  if (!c || !c.sea || !c.region || c.region === 'open') return false;
  const beached = Number.isFinite(c.depth) && c.depth < c.draught && Math.abs(c.speed || 0) < LANDFALL.beachedSpeed;
  return (!!c.anchored || !!c.moored || beached) && c.land < LANDFALL.near;
}

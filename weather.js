// Tidewright: weather. Fronts drift across the world with the prevailing wind and bring breeze, squalls, storms and fog.
// const weather = createWeather({ scene, camera, ocean, sky, state, boat, player, net });
//   weather.update(dt, t, focus)   once per frame, BEFORE the boat is stepped (it sets the wind and the sea)
//   weather.snapshot() / apply(s)  co-op: the host publishes snapshot() as presence w.wx, guests apply() it (under 200 bytes;
//                                  it carries the clock, a forced kind, a rogue wave and the latest lightning strike)
//   weather.state                  { wind: { dir (rad, blowing TOWARD, as ocean.wind), speed (m/s) }, rain, fog, storm, lightning, cloud, wave, chop, kind }
//   weather.onWave(fn)             fn({ phase: 'warn' | 'hit', x, z, dx, dz, strength, eta }) for rogue waves
//   weather.force(kind, opts)      tests and debugging: 'calm' | 'breezy' | 'overcast' | 'squall' | 'storm' | 'fog' | null (back to the
//                                  drifting fronts). opts: { instant: true } skips the build-up; { veer: rad } turns the wind.
//   weather.shelter                0 close in to an island (big seas lie down) .. 1 open sea
//   weather.rogue(opts)            throw a rogue wave at the boat now (tests): { amp, lead, offset, kind: 'sea' | 'wall' }
//   weather.rogues, weather.spouts the storm dangers themselves (rogue.js, waterspouts.js); weather.glassNote(x, z) for the barometer
//   weather.at(x, z, T)            the weather a place has at weather time T: { sigma, fog, veer, kind, storminess, gust, wind,
//                                  air, snow, smoke } (Phase 13 task 3.2: gust 0..1 is the fall wind down a fjord at night, which
//                                  also turns veer toward its run; wind m/s before the eased gusts; air (degrees C, or null where the
//                                  climate sets none), snow (0..1, the share of rain falling as snow) and smoke (0..1, sea smoke))
//   weather.setVoyage(v) / .voyage the open-sea voyage (Phase 11 task 3.2): v = { seed, from: {x, z}, to: {x, z} (global metres),
import { HAZE } from './horizon.js';
//                                  day, time?, prevailingDir? } or null. While set, routeFronts(v) crosses the route and the swell
//                                  holds state.wave at 1.1..1.4; with none set nothing here changes. weather.forecast() for the planner.
//   routeFronts(v), routeForecast(v)   pure: the voyage's fronts (global metres, weather time) and the planner's forecast of them
//
// How it works. The pattern is a pure function of the game clock (day and time of day), so a save resumes in the same
// weather and co-op guests only need the host's clock: a handful of cells cross the map downwind, each a patch of wet
// weather (its severity "sigma" 0..1 reads as breezy, squall or storm) or a fog bank. How hard a cell bites depends on the
// place (atlas CLIMATE): mild around home, fierce near Whalebone, which also brews its own storms. The local values are
// then eased over tens of seconds, the sea building slowest, and handed to ocean.setWeather and sky.setWeather.
// With no cell overhead every output is exactly the fair-weather default, so a calm day is untouched.
// Cold climates (Phase 13 task 3.2; docs/PHASE13.md section 5), all from the climate's own rows, so a climate without them (home,
// the open sea, the coral chain) runs exactly as before: `air` (the air temperature by hour and place) turns rain to snow showers
// (the rain mesh, slower and white) and, over water warmer than the air in still air, raises sea smoke (low wisps, and some fog);
// `falls` are the cold winds that fall down a fjord from its ice at night, in surges (weather.at: veer and strength by place).
// Everything is a pure function of the weather clock and the place, so co-op guests get it through the existing snapshot's clock.
// The moving origin (origin.js, Phase 11): the cells run in the region's own frame (region-local, as atlas CLIMATE is), so
// this module reads a local place as local + ORIGIN - REGION_FRAME, and hands cells to waterspouts.js in local metres. At
// home both are 0 and every + 0 is exact. Only the voyage's route fronts (task 3.2) will be global.
import { SEA } from './sealevel.js';   // the tide: SEA.y, the level of the sea now
import * as THREE from 'three';
import { ORIGIN, REGION_FRAME, onShift } from './origin.js';
import { audio as sharedAudio } from './audio.js';
import { SHARED } from './shared.js';
import { climate as regionClimate, worldHalf, islandNear, onWorldChange, islands as islandsNow } from './region.js';   // Phase 11 (2.5): the current region's climate (the atlas itself at home)
import { PLACE } from './places.js';
import { breezeAt, withBreeze, tripAt, withTrip, TRIP } from './windfield.js';
import { ONE, climateAt, currentFog, turnAt, TURN, BASE_STORMY } from './oneworld.js';
import { atHome } from './regiongate.js';
import { createRogue } from './rogue.js';
import { softFlash } from './comfort.js';
import { createWaterspouts } from './waterspouts.js';
import { createSqualls, SQUALL } from './squalls.js';
import { WET, stepWet, SNOW, stepSnow, snowRime } from './wet.js';
import { HULL } from './ocean.js';
import { cutAir } from './hullcut.js';   // nothing of the sea inside a hull
import { createWisps } from './foamtex.js';
import { seamless, playLoop, playTake, fadeOff } from './noise.js';

const TAU = Math.PI * 2;
const { clamp, lerp } = THREE.MathUtils;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapPi = (a) => a - TAU * Math.round(a / TAU);
const DAY_SECONDS = 20 * 60;   // state.js DAY_SECONDS (not imported: weather must also run without a game state)

// ───────────────────────── The drifting pattern ─────────────────────────
const KINDS = ['calm', 'breezy', 'squall', 'storm', 'fog'];
const FORCE = { calm: [0, 0], breezy: [0.18, 0], squall: [0.42, 0], storm: [0.85, 0], fog: [0, 1], overcast: [0.265, 0] };   // [sigma, fog] (overcast: as grey as it gets without rain)
const WET_CELLS = 9, FOG_CELLS = 2, CELLS = WET_CELLS + FOG_CELLS;
// The current region's climate (2.5): read at load (the home atlas's) and again on a region change. The open sea has no square
// of its own (half 0): its cells keep the home sea's size of run.
const HOME_HALF = worldHalf();
let CLIMATE = regionClimate(), WORLD_HALF = HOME_HALF;
let TRACK = 2 * (WORLD_HALF + 3000);          // a cell's run across the map, m
// Wind directions. ocean.js is the truth: wind.dir is the direction the wind blows TOWARD (its vector is sin, cos of dir, and
// the waves run along it). atlas CLIMATE.prevailingDir is documented as FROM, so it is turned by PI here.
let PREVAILING_TOWARD = CLIMATE.prevailingDir + Math.PI;
let DRIFT_X = Math.sin(PREVAILING_TOWARD), DRIFT_Z = Math.cos(PREVAILING_TOWARD);   // the fronts drift downwind
onWorldChange(() => {
  CLIMATE = regionClimate(); WORLD_HALF = worldHalf() || HOME_HALF; TRACK = 2 * (WORLD_HALF + 3000);
  PREVAILING_TOWARD = CLIMATE.prevailingDir + Math.PI; DRIFT_X = Math.sin(PREVAILING_TOWARD); DRIFT_Z = Math.cos(PREVAILING_TOWARD);
});
const hash = (a, b, c) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

/** Storminess of a place, 0 calm .. 1 often stormy (atlas CLIMATE). */
export function storminessAt(x, z) {
  let k = CLIMATE.baseStorminess;
  if (ONE && atHome()) { climateAt(x, z, _cw); k = lerp(lerp(k, BASE_STORMY.coral, _cw.coral), BASE_STORMY.north, _cw.north); }
  for (const S of CLIMATE.storminess) k = lerp(k, S.k, 1 - sstep(0.45 * S.r, S.r, Math.hypot(x - S.x, z - S.z)));
  return k;
}

const _cw = { home: 1, coral: 0, north: 0 };
// In the one connected sea the pattern of cells repeats beyond the square it was made for (every TRACK along the drift, every ACROSS
// across it), so the far islands have weather of the same kind; at a place the nearest image of each cell counts. Over the home islands
// that is always the cell itself, so their weather is what it was.
const ACROSS = 2 * (HOME_HALF + 3000), _dc = { dx: 0, dz: 0 };
function fromCell(c, x, z) {
  let dx = x - c.x, dz = z - c.z;
  if (ONE && atHome()) {
    let a = dx * DRIFT_X + dz * DRIFT_Z, b = dx * DRIFT_Z - dz * DRIFT_X;
    const i = Math.round(a / TRACK), j = Math.round(b / ACROSS);
    if (i || j) { a -= i * TRACK; b -= j * ACROSS; dx = DRIFT_X * a + DRIFT_Z * b; dz = DRIFT_Z * a - DRIFT_X * b; }
  }
  _dc.dx = dx; _dc.dz = dz; return _dc;
}
// The run of the cells is made for the home square, and they grow in and die out at its ends. So each far shore has a square of its own laid
// over it, as when it was a sea of its own: past mid-channel the place is read in that square, and the cells of either fade out toward
// the change-over. dx, dz: what to take off a place to be in its square; k: how strong its cells are there. Over the home islands 0, 0, 1.
const VIEWS = { coral: PLACE['coral-ringwater'], north: PLACE['north-longfjord'] }, _vw = { dx: 0, dz: 0, k: 1 }, _vc = { home: 1, coral: 0, north: 0 };
function viewAt(x, z) {
  _vw.dx = _vw.dz = 0; _vw.k = 1; if (!ONE || !atHome()) return _vw;
  climateAt(x, z, _vc); const id = _vc.north > 0.5 ? 'north' : _vc.coral > 0.5 ? 'coral' : null, w = id ? _vc[id] : Math.max(_vc.north, _vc.coral);
  if (id) { _vw.dx = VIEWS[id].x; _vw.dz = VIEWS[id].z; }
  _vw.k = sstep(0, 0.5, Math.abs(2 * w - 1)); return _vw;
}
const _cell = { x: 0, z: 0, r: 0, e: 0, veer: 0, fog: false, env: 0 };
export { WET_CELLS, cellAt, sample as weatherSample };   // waterspouts.js grows its spouts under these cells (and tests read them)
function cellAt(i, T) {
  const speed = 7 + 4 * hash(i, 1, 0), period = TRACK / speed;
  const u = T / period + hash(i, 2, 0), n = Math.floor(u), tau = u - n;
  const along = (tau - 0.5) * TRACK, across = (hash(i, n, 3) * 2 - 1) * WORLD_HALF;
  _cell.x = DRIFT_X * along + DRIFT_Z * across; _cell.z = DRIFT_Z * along - DRIFT_X * across;
  _cell.fog = i >= WET_CELLS;
  _cell.r = _cell.fog ? 1100 + 1300 * hash(i, n, 4) : 1600 + 1500 * hash(i, n, 4);
  _cell.e = 0.15 + 0.85 * hash(i, n, 5);
  _cell.veer = (hash(i, n, 6) * 2 - 1) * 0.7;
  _cell.env = Math.sqrt(Math.sin(Math.PI * tau));     // cells grow in and die out at the ends of their run
  return _cell;
}

// Local metres to the region's frame (origin.js): the offset to add.
const regionDX = () => ORIGIN.x - REGION_FRAME.x, regionDZ = () => ORIGIN.z - REGION_FRAME.z;
/** Weather of a (local) place: as sample() with the place moved into the region's frame. */
function sampleLocal(x, z, T, out) { return sample(x + regionDX(), z + regionDZ(), T, out); }
/** A cell (as cellAt) in local metres. */
const FOCUS = { x: 0, z: 0 };   // where the boat or the swimmer is (weather.update): of a cell's images, the one nearest it
function cellLocal(i, T) { const c = cellAt(i, T); if (ONE && atHome()) { const V = viewAt(FOCUS.x, FOCUS.z), d = fromCell(c, FOCUS.x - V.dx, FOCUS.z - V.dz); c.x = FOCUS.x - d.dx; c.z = FOCUS.z - d.dz; c.env *= V.k; } const dx = regionDX(), dz = regionDZ(); c.x -= dx; c.z -= dz; return c; }
/** Weather of a place at weather time T, before any easing: sigma (wet severity 0..1), fog 0..1, veer (rad). Region-local metres. */
function sample(x, z, T, out, fronts = null, gx = x, gz = z) {
  const k = storminessAt(x, z), bite = lerp(0.42, 1.5, k);
  let sigma = 0, fog = 0, veer = 0; const V = viewAt(x, z), vx = x - V.dx, vz = z - V.dz, vk = V.k;
  for (let i = 0; i < CELLS; i++) {
    const c = cellAt(i, T), { dx, dz } = fromCell(c, vx, vz), d = Math.hypot(dx, dz);
    if (d >= c.r) continue;
    const w = (1 - sstep(0.35 * c.r, c.r, d)) * c.env * vk;
    if (c.fog) { fog = Math.max(fog, w * Math.min(1, c.e * 1.6)); continue; }
    sigma = Math.max(sigma, w * c.e * bite);
    // The wind backs or veers under a cell, and swings as its front passes over.
    veer += w * (c.veer + 0.4 * clamp((dx * DRIFT_X + dz * DRIFT_Z) / c.r, -1, 1));
  }
  // A voyage's fronts (task 3.2): held in global metres, so they are read at the place's global (gx, gz). Only while a voyage is set.
  if (fronts && fronts.length) { frontField(gx, gz, T, fronts, _ff); sigma = Math.max(sigma, _ff.sigma); veer += _ff.veer; }
  // Places with a stormy climate brew their own weather, in long pulses.
  const own = Math.pow(sstep(0.4, 0.85, k), 0.7);
  if (own > 0) {
    sigma = Math.max(sigma, own * (0.5 + 0.34 * Math.sin(T * TAU / 900 + 1) + 0.16 * Math.sin(T * TAU / 337)));
    veer += own * 0.45 * Math.sin(T * TAU / 620);
  }
  if (WEATHER_HOOKS.adjust) { _adj.sigma = sigma; _adj.fog = fog; _adj.veer = veer; WEATHER_HOOKS.adjust(x, z, T, _adj); sigma = _adj.sigma; fog = _adj.fog; veer = _adj.veer; }
  if (ONE && atHome()) fog = Math.max(fog, 0.45 * currentFog(x, z) * (0.5 + 0.5 * Math.sin(T / 170)));   // the fog bank where the warm and the cold water meet, coming and going
  // A cold climate (task 3.2): the fall wind down a fjord at night, and sea smoke in still cold air. Neither row: nothing here runs.
  out.fall = 0; out.smoke = 0;
  if (CLIMATE.falls) { fallAt(x, z, T, Math.min(1, sigma), _fl); out.fall = _fl.k; out.fallDir = _fl.dir; }
  const ta = CLIMATE.air && CLIMATE.smoke ? airAt(x, z, T) : null;
  if (ta !== null) {
    const S = CLIMATE.smoke, diff = S.water - ta;
    out.smoke = sstep(S.from, S.full, diff) * (1 - sstep(0.08, 0.3, sigma)) * (1 - 0.5 * Math.min(1, out.fall));
    if (out.smoke > 0) fog = Math.max(fog, out.smoke * S.fog);
  }
  out.sigma = Math.min(1, sigma); out.fog = fog * (1 - 0.8 * sstep(0.2, 0.6, sigma)); out.veer = clamp(veer, -1.1, 1.1);
  return out;
}

// ───────────────────────── Cold climates: the air, snow, sea smoke and the fall winds (Phase 13 task 3.2) ─────────────────────────
// The climate's rows (regions/north/layout.js is the first to set them):
//   air:   { mean, swing (degrees C), warmest (hour), rain, snow (degrees C: all rain at or above `rain`, all snow at or below `snow`),
//            cold: [{ x, z, r, k }] (degrees C added near a place, e.g. by the ice) }
//   smoke: { water (degrees C), from, full (how much warmer the water is than the air: none at `from`, thickest at `full`), fog (the
//            fog it adds at its thickest) }
//   falls: [{ a, b (region-local {x, z}: where the fall starts, by the ice, and where it leaves the fjord), width (m either side),
//            reach (m it carries on past b), k (strength: the wind is 1 + k times as strong in a full surge), period (s of weather time
//            between surges), hours: [from, to] (it blows between these hours, over midnight) }]
const hourOf = (T) => (((T % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS) / DAY_SECONDS * 24;
/** The air temperature (degrees C) at a region-local place at weather time T, or null where the climate sets none. */
export function airAt(x, z, T) {
  const A = CLIMATE.air;
  if (!A) return null;
  const w = ONE && atHome() ? climateAt(x, z, _cw).north : 1; if (w < 0.02) return null;   // (the one connected sea: only the north has an air of its own)
  let t = A.mean + A.swing * Math.cos(TAU * (hourOf(T) - A.warmest) / 24);
  if (A.cold) for (const C of A.cold) t += C.k * (1 - sstep(0.4 * C.r, C.r, Math.hypot(x - C.x, z - C.z)));
  return w < 1 ? lerp(WARM_AIR, t, w) : t;   // colder and colder on the way in
}
const WARM_AIR = 22;   // degrees C: the home sea's air, where the north's begins
/** The share of rain falling as snow (0..1) at air temperature t (degrees C); 0 where the climate sets no air. */
export function snowShare(t) { const A = CLIMATE.air; return A && t !== null ? sstep(A.rain, A.snow, t) : 0; }
const _fl = { k: 0, dir: 0 };
/** The fall wind at a region-local place: out.k (0..about 1.3, its strength now) and out.dir (rad, the way it blows TOWARD). */
function fallAt(x, z, T, sigma, out) {
  out.k = 0; out.dir = 0;
  const h = hourOf(T), night = Math.floor(T / DAY_SECONDS + 0.5);   // a night keeps one number from noon to noon
  for (let i = 0; i < CLIMATE.falls.length; i++) {
    const F = CLIMATE.falls[i], ux = F.b.x - F.a.x, uz = F.b.z - F.a.z, len = Math.hypot(ux, uz) || 1;
    const px = x - F.a.x, pz = z - F.a.z, s = (px * ux + pz * uz) / (len * len), across = Math.abs(px * uz - pz * ux) / len;
    const place = sstep(-0.05, 0.08, s) * (1 - sstep(1, 1 + F.reach / len, s)) * (0.6 + 0.4 * clamp(s, 0, 1)) * (1 - sstep(0.6 * F.width, F.width, across));
    if (place <= 0) continue;
    const [h0, h1] = F.hours, dark = h >= 12 ? sstep(h0 - 1, h0 + 1, h) : 1 - sstep(h1 - 1, h1 + 1, h);
    if (dark <= 0) continue;
    const ph = hash(i, night, 91) * TAU, P = F.period;
    const surge = sstep(0.12, 0.85, 0.5 + 0.38 * Math.sin(T * TAU / P + ph) + 0.22 * Math.sin(T * TAU / (P * 0.37) + 2 * ph));
    const tonight = 0.55 + 0.45 * hash(i, night, 92);   // some nights harder than others
    const k = F.k * place * dark * tonight * (0.25 + 0.75 * surge) * (1 - 0.6 * sstep(0.3, 0.7, sigma));   // a gale over it drowns it
    if (k > out.k) { out.k = k; out.dir = Math.atan2(ux, uz); }
  }
  return out;
}
// seasons.js (Phase 8): the season's fronts and the storm season. adjust(x, z, T, o) changes o = { sigma, fog, veer } in place
// (a calm sample stays calm unless a season storm is over it). Null: the weather is exactly as before.
export const WEATHER_HOOKS = { adjust: null };
const _adj = { sigma: 0, fog: 0, veer: 0 };
const kindOf = (sigma, fog) => (sigma > 0.55 ? 'storm' : sigma > 0.27 ? 'squall' : fog > 0.45 ? 'fog' : sigma > 0.06 ? 'breezy' : 'calm');

// Piecewise-linear curves over sigma.
const curve = (pts) => (s) => {
  let i = 0;
  while (i < pts.length - 2 && pts[i + 1][0] <= s) i++;
  const a = pts[i], b = pts[i + 1];
  return lerp(a[1], b[1], clamp((s - a[0]) / (b[0] - a[0]), 0, 1));
};
const WIND_K = curve([[0, 1], [0.2, 1.36], [0.45, 1.8], [0.8, 2.3], [1, 2.6]]);   // times the fair-weather 7 m/s
// How much of a storm's sea comes home to the shore it blows on: most is the least share of its growth there (1: all of it, as far out); up are the
// places upwind that must be open water with this much of the swell (wavefield.js) for it. A lee shore, a harbour, a lagoon behind its reef: none.
const STORM_SHORE = { most: 0.72, up: [60, 110], open: [0.6, 0.92] };   // (round your own boat, made fast or at anchor there, the sea stays as low as it was: leeOf)
const WAVE_K = curve([[0, 1], [0.2, 1.4], [0.45, 2.0], [0.8, 3.1], [1, 3.7]]);

// ───────────────────────── Voyage fronts and the ocean swell (Phase 11 task 3.2; docs/PHASE11.md section 4) ─────────────────────────
// A voyage { seed, from, to, day } gets one to three fronts per 100 km leg, seeded by the voyage and its day. Each front is a long
// band of weather (an ellipse much longer across its drift than along it) that crosses the route at about the time the boat is due
// there on watch, drifting downwind with the region's climate.prevailingDir (FROM, so it is turned by PI as for the cells). It brings
// what a cell brings, through the same outputs: a wet severity (so wind, rain and sea state), and a veer that swings as it passes.
// Fronts are held in GLOBAL metres (origin.js): a local place reads them at local + ORIGIN, so an origin shift moves nothing of
// theirs (no shift subscriber needed). The cells stay region-local, as task 1.1 made them.
export const FRONTS = {
  leg: 100000,                     // m: a leg of the route; each leg gets 1..3 fronts
  pace: 30 * 6 * 1852 / 3600,      // m per weather second: where the boat is expected along the route: on watch she sails 30 times faster
                                   // (voyage-rules.js PASSAGE.factor) at the planner's 6 kn (worldchart-rules.js CRUISE_MS), and the clock runs at its normal speed
  late: 0.35 * DAY_SECONDS,        // weather s: a front meets the route up to this much after the boat is due there on watch
  drift: [4, 8],                   // m per weather second, downwind
  depth: [1800, 3200],             // m: half-depth of the band along its drift
  stretch: 4,                      // its half-length across the drift, in depths
  life: 1.6 * DAY_SECONDS,         // weather s: from first stir to gone (it grows in and dies out like a cell)
  e: [0.15, 0.75],                 // peak severity, skewed low (0.27 brings rain and squalls, 0.55 storms): about 3 in 10 are storms
  veer: 0.65,                      // rad: the most a front backs or veers the wind
  swell: [1.1, 1.4],               // state.wave on a voyage between fronts: the long ocean swell
  glass: { ahead: 6 * DAY_SECONDS / 24, step: DAY_SECONDS / 48, sigma: 0.15 },   // the barometer looks 6 game hours ahead
};
const ZERO_ORIGIN = Object.freeze({ x: 0, z: 0 });
let ORIGIN_REF = ZERO_ORIGIN;
/** The origin the fronts are read against: global = local + ORIGIN (origin.js). null puts it at 0 (tests). */
export function useOrigin(O) { ORIGIN_REF = O && Number.isFinite(O.x) && Number.isFinite(O.z) ? O : ZERO_ORIGIN; }
useOrigin(ORIGIN);   // origin.js: the live object, so a shift moves local places and the fronts stay put in global metres
export const toGlobalX = (x) => x + ORIGIN_REF.x, toGlobalZ = (z) => z + ORIGIN_REF.z;
export const toLocalX = (x) => x - ORIGIN_REF.x, toLocalZ = (z) => z - ORIGIN_REF.z;

const seedOf = (s) => {
  if (Number.isFinite(s)) return Math.abs(Math.floor(s)) % 1000000;
  let h = 2166136261; for (const ch of String(s ?? '')) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return h % 1000000;
};
const isPt = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.z);
/** A voyage in one shape: { seed (integer under 1e6), from, to (global m), T0 (weather time of departure), day, dir (FROM, rad) }, or null. */
export function normVoyage(v) {
  if (!v || !isPt(v.from) || !isPt(v.to)) return null;
  const T0 = Number.isFinite(v.T0) ? v.T0 : (Math.max(1, Math.floor(v.day) || 1) - 1) * DAY_SECONDS + (Number.isFinite(v.time) ? v.time : 0);
  const dir = Number.isFinite(v.prevailingDir) ? v.prevailingDir : Number.isFinite(v.dir) ? v.dir : (regionClimate()?.prevailingDir ?? CLIMATE.prevailingDir);
  return { seed: seedOf(v.seed ?? v.id), from: { x: v.from.x, z: v.from.z }, to: { x: v.to.x, z: v.to.z }, T0, day: Math.floor(T0 / DAY_SECONDS) + 1, dir };
}

/** The voyage's fronts, a pure function of the voyage and its day. Positions are global metres, times are weather time:
 *  { id, leg, along (m from the start), x, z (where it crosses the route), Tc (when), Ta, Tb (its life), dx, dz (drift, toward),
 *  speed, r (half-depth), len (half-length), e (peak severity), veer (rad) }. */
export function routeFronts(voyage) {
  const v = normVoyage(voyage);
  if (!v) return [];
  const F = FRONTS, ex = v.to.x - v.from.x, ez = v.to.z - v.from.z, dist = Math.hypot(ex, ez);
  const legs = Math.max(1, Math.ceil(dist / F.leg - 1e-9)), toward = v.dir + Math.PI, dx = Math.sin(toward), dz = Math.cos(toward);
  const h = (a, b) => hash(v.seed * 0.001 + 0.37, v.day * 1.3 + a * 7.1, b * 3.3 + 0.5);   // seeded by voyage and day
  const out = [];
  for (let L = 0; L < legs; L++) {
    const legLen = Math.min(F.leg, dist - L * F.leg), n = 1 + Math.min(2, Math.floor(h(L, 1) * 3));
    for (let k = 0; k < n; k++) {
      const q = 10 * L + k, along = L * F.leg + legLen * (k + 0.15 + 0.7 * h(q, 2)) / n, u = dist > 0 ? along / dist : 0;
      const Tc = v.T0 + along / F.pace + h(q, 3) * F.late, r = lerp(F.depth[0], F.depth[1], h(q, 4));
      out.push({ id: out.length + 1, leg: L, along, x: v.from.x + ex * u, z: v.from.z + ez * u, Tc, Ta: Tc - F.life / 2, Tb: Tc + F.life / 2,
        dx, dz, speed: lerp(F.drift[0], F.drift[1], h(q, 5)), r, len: r * F.stretch, e: lerp(F.e[0], F.e[1], Math.pow(h(q, 6), 1.3)), veer: (h(q, 7) * 2 - 1) * F.veer });
    }
  }
  return out;
}
/** Where a front's middle is at weather time T (global metres). */
export function frontCentre(f, T, out = { x: 0, z: 0 }) { const s = f.speed * (T - f.Tc); out.x = f.x + f.dx * s; out.z = f.z + f.dz * s; return out; }
const _ff = { sigma: 0, veer: 0 };
/** The fronts' own weather at a GLOBAL place: out.sigma (0..1), out.veer (rad). */
export function frontField(gx, gz, T, fronts, out = { sigma: 0, veer: 0 }) {
  let sigma = 0, veer = 0;
  for (const f of fronts) {
    if (T <= f.Ta || T >= f.Tb) continue;
    const s = f.speed * (T - f.Tc), ox = gx - (f.x + f.dx * s), oz = gz - (f.z + f.dz * s);
    const a = ox * f.dx + oz * f.dz, c = ox * f.dz - oz * f.dx, d = Math.hypot(a / f.r, c / f.len);
    if (d >= 1) continue;
    const w = (1 - sstep(0.35, 1, d)) * Math.sqrt(Math.sin(Math.PI * (T - f.Ta) / (f.Tb - f.Ta)));
    sigma = Math.max(sigma, w * f.e);
    veer += w * (f.veer + 0.4 * clamp(a / f.r, -1, 1));   // ahead of the front (a < 0) the wind backs, behind it veers
  }
  out.sigma = Math.min(1, sigma); out.veer = clamp(veer, -1.1, 1.1);
  return out;
}
/** The swell on a voyage at weather time T: 1.1..1.4, changing slowly from day to day (seeded by the voyage). */
export function swellAt(v, T) {
  const d = T / DAY_SECONDS, n = Math.floor(d), u = d - n, s = u * u * (3 - 2 * u);
  const a = hash(v.seed * 0.001, n, 11), b = hash(v.seed * 0.001, n + 1, 11);
  return clamp(lerp(FRONTS.swell[0], FRONTS.swell[1], lerp(a, b, s)), FRONTS.swell[0], FRONTS.swell[1]);
}
const frontKind = (e) => kindOf(e, 0);
const KIND_WORDS = { breezy: 'a freshening breeze', squall: 'squalls and rain', storm: 'a storm' };
const NUM_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
/** The planner's forecast of a voyage: { fronts: [{ km, day, kind, veerDeg }], text } (text is one plain sentence). */
export function routeForecast(voyage) {
  const fr = routeFronts(voyage), list = fr.map((f) => ({ km: Math.round(f.along / 1000), day: Math.floor(f.Tc / DAY_SECONDS) + 1, kind: frontKind(f.e), veerDeg: Math.round(f.veer * 180 / Math.PI) }));
  if (!list.length) return { fronts: list, text: '' };
  const n = list.length, head = `${NUM_WORDS[n] || n} front${n === 1 ? '' : 's'} on the way`;
  const parts = list.map((f) => `${KIND_WORDS[f.kind] || 'a front'} about ${f.km} km out on day ${f.day}`);
  return { fronts: list, text: `${head}: ${parts.join(', ')}.` };
}

// ───────────────────────── Rain: streaks wrapped around the camera, all on the GPU ─────────────────────────
const RAIN_N = 5200, RAIN_BOX = new THREE.Vector3(46, 28, 46);
function createRain(look) {
  const seed = new Float32Array(RAIN_N * 4 * 3), info = new Float32Array(RAIN_N * 4 * 3), idx = new Uint16Array(RAIN_N * 6);
  let s = 12345;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < RAIN_N; i++) {
    const x = rnd(), y = rnd(), z = rnd(), r = rnd();
    for (let v = 0; v < 4; v++) {
      const o = (i * 4 + v) * 3;
      seed[o] = x; seed[o + 1] = y; seed[o + 2] = z;
      info[o] = v >> 1; info[o + 1] = (v & 1) * 2 - 1; info[o + 2] = r;   // end 0 or 1, side -1 or 1, random
    }
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
  geo.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const uniforms = {
    uBox: { value: RAIN_BOX }, uCentre: { value: new THREE.Vector3() }, uOff: { value: new THREE.Vector3() },
    uStreak: { value: new THREE.Vector3(0, 1, 0) }, uAmount: { value: 0 }, uRes: { value: new THREE.Vector2(1280, 720) },
    uCol: { value: new THREE.Color('#dfeaf2') }, uAlpha: { value: 0.4 },
    // Snow (Phase 13 task 3.2): the share of drops drawn as flakes, their own fall offset, a clock for their flutter, their colour.
    // uSnow 0 (any climate without air) draws every drop exactly as before.
    uFwd: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uSnow: { value: 0 }, uSea: SEA.u, uOffS: { value: new THREE.Vector3() }, uTime: { value: 0 }, uColS: { value: new THREE.Color('#f4f8fb') }, uAlphaS: { value: 0.85 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      uniform vec3 uBox, uCentre, uOff, uStreak, uOffS;
      uniform float uAmount, uSnow, uTime, uSea; uniform vec3 uFwd, uCam;
      uniform vec2 uRes;
      attribute vec3 aInfo;
      varying float vA;
      varying float vSide;
      varying float vEnd;
      varying float vFlake, vClump, vSeed;
      void main() {
        vClump = 0.0; vSeed = aInfo.z; float k = 1.0 + 0.25 * floor(aInfo.z * 2.999);                 // three fall speeds (uOff wraps at 4 boxes)
        vFlake = uSnow > 0.0 ? step(fract(aInfo.z * 3.77), uSnow) : 0.0;
        vEnd = aInfo.x * 2.0 - 1.0;
        if (vFlake > 0.5) {
          // A snowflake: a soft round dot falling slowly with its own offset, fluttering as it goes.
          // Two in five fall close about the lens, thick as a shower is; the others are cards of six flakes each in a wider box
          // beyond, out to 80 m, and make its depth. (Both boxes go into uOffS's wrap a whole number of times.)
          float ffar = step(fract(aInfo.z * 23.17), 0.6); vec3 fbox = uBox * mix(0.5, 2.0, ffar), fc = uCam + uFwd * mix(9.0, 38.0, ffar);
          vec3 q = position * fbox + uOffS * mix(k, 1.0, ffar);
          float fl = aInfo.z * 61.0 + uTime * (0.9 + aInfo.z); q.x += 0.4 * sin(fl) + 0.12 * sin(fl * 2.7); q.z += 0.4 * cos(fl * 0.8 + 1.0);
          q = mod(q - fc + fbox * 0.5, fbox) + fc - fbox * 0.5;
          vec4 fa = projectionMatrix * viewMatrix * vec4(q, 1.0);
          float fshow = step(fract(aInfo.z * 7.31), uAmount * (1.7 - 0.7 * uAmount)) * step(0.6, fa.w) * step(uSea, q.y), fh = uRes.y / 1080.0;
          float fm = uRes.y * projectionMatrix[1][1] * 0.5 / max(fa.w, 0.6), fpx = clamp(0.05 * (0.5 + 0.9 * fract(aInfo.z * 5.3)) * fm, max(0.9, 1.1 * fh), 10.0 * fh);
          vClump = 0.0; if (ffar > 0.5) { float fc6 = clamp(1.7 * fm, 9.0 * fh, 110.0 * fh); vClump = clamp(fpx * 1.25 / fc6, 0.02, 0.4); fpx = fc6; }   // (a flake's share of its card)
          fa.xy += vec2(aInfo.y, vEnd * (0.8 + 0.2 * sin(fl * 1.7))) * fpx / uRes * fa.w;
          vSide = aInfo.y;
          vA = fshow * (0.65 + 0.35 * fract(aInfo.z * 13.7)) * mix(smoothstep(0.6, 1.8, fa.w) * (1.0 - smoothstep(13.0, 20.0, fa.w)), smoothstep(8.0, 15.0, fa.w) * (1.0 - smoothstep(58.0, 82.0, fa.w)), ffar);
          gl_Position = fshow > 0.0 ? fa : vec4(2.0, 2.0, 2.0, 0.0);
          return;
        }
        vec3 p = position * uBox + uOff * k;
        p = mod(p - uCentre + uBox * 0.5, uBox) + uCentre - uBox * 0.5;   // the box follows the camera, drops stay put
        vec3 tail = p + uStreak * k;
        vec4 a = projectionMatrix * viewMatrix * vec4(p, 1.0), b = projectionMatrix * viewMatrix * vec4(tail, 1.0);
        float show = step(fract(aInfo.z * 7.31), uAmount) * step(0.6, min(a.w, b.w)) * step(0.0, p.y);
        vec4 c = mix(a, b, aInfo.x);
        vec2 d = (b.xy / max(b.w, 0.001) - a.xy / max(a.w, 0.001)) * uRes;
        d = d / max(length(d), 0.0001);
        float px = clamp(0.016 * uRes.y * projectionMatrix[1][1] * 0.5 / c.w, 0.75, 2.5) * (uRes.y / 1080.0 > 1.5 ? 1.5 : 1.0);
        c.xy += vec2(-d.y, d.x) * aInfo.y * px / uRes * c.w * 2.0 * 0.5;
        vSide = aInfo.y;
        vA = show * (0.45 + 0.55 * fract(aInfo.z * 13.7)) * smoothstep(0.6, 3.0, c.w) * (1.0 - smoothstep(26.0, 44.0, c.w));
        gl_Position = show > 0.0 ? c : vec4(2.0, 2.0, 2.0, 0.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uCol, uColS; uniform float uAlpha, uAlphaS;
      varying float vA; varying float vSide; varying float vEnd; varying float vFlake, vClump, vSeed;
      void main() {
        gl_FragColor = vec4(uCol, vA * uAlpha * (1.0 - vSide * vSide * 0.6));
        if (vFlake > 0.5) gl_FragColor = vec4(uColS, vA * uAlphaS * max(0.0, 1.0 - 0.5 * (vSide * vSide + vEnd * vEnd)));
        if (vFlake > 0.5 && vClump > 0.0) {   // six flakes on one card, each with its own place and size
          float s = 0.0, a = vSeed * 40.0; vec2 q = vec2(vSide, vEnd);
          for (int i = 0; i < 6; i++) { float f = float(i); vec2 c = 0.9 * sin(vec2(a, a * 1.7 + 2.0) + f * vec2(2.4, 3.7)); s = max(s, 1.0 - smoothstep(0.4, 1.0, length(q - c) / (vClump * (0.7 + 0.6 * fract(a * 0.37 + f * 0.618))))); }
          gl_FragColor.a = vA * uAlphaS * s;
        }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.visible = false; mesh.name = 'tw-rain';
  const size = new THREE.Vector2();
  mesh.onBeforeRender = (renderer) => { renderer.getDrawingBufferSize(size); uniforms.uRes.value.copy(size); };
  const fwd = new THREE.Vector3(), wrap = new THREE.Vector3(RAIN_BOX.x * 4, RAIN_BOX.y * 4, RAIN_BOX.z * 4);
  return {
    mesh,
    update(dt, camera, amount, windDir, windSpeed, snow = 0) {
      const on = amount > 0.01 && camera.position.y > SEA.y + 0.1;
      mesh.visible = on;
      if (!on) return;
      if (snow > 0 || uniforms.uSnow.value > 0) {
        // Snow (task 3.2): flakes fall at about 1.1 m/s and ride the wind more than rain does.
        const sx = Math.sin(windDir) * windSpeed * 0.8, sz = Math.cos(windDir) * windSpeed * 0.8, o = uniforms.uOffS.value;
        o.x = (o.x + sx * dt) % wrap.x; o.y = (o.y - 1.1 * dt) % wrap.y; o.z = (o.z + sz * dt) % wrap.z;
        uniforms.uTime.value = (uniforms.uTime.value + dt) % 1000;
        uniforms.uSnow.value = snow;
        if (look) uniforms.uColS.value.copy(look.foam.value).lerp(look.fogCol.value, 0.15).multiplyScalar(1.15);
      }
      // Rain falls at about 13 m/s and is carried downwind; the streak is the path of about 1/14 s.
      const vx = Math.sin(windDir) * windSpeed * 0.55, vz = Math.cos(windDir) * windSpeed * 0.55, vy = -13;   // windDir: blowing toward
      const off = uniforms.uOff.value;
      off.x = (off.x + vx * dt) % wrap.x; off.y = (off.y + vy * dt) % wrap.y; off.z = (off.z + vz * dt) % wrap.z;
      uniforms.uStreak.value.set(-vx * 0.07, -vy * 0.07, -vz * 0.07);
      camera.getWorldDirection(fwd);
      uniforms.uFwd.value.copy(fwd); uniforms.uCam.value.copy(camera.position); uniforms.uCentre.value.copy(camera.position).addScaledVector(fwd, RAIN_BOX.x * 0.42);
      uniforms.uAmount.value = amount;
      if (look) uniforms.uCol.value.copy(look.foam.value).lerp(look.fogCol.value, 0.35);
    },
  };
}

// ───────────────────────── Sea smoke: low wisps over cold water in still air (Phase 13 task 3.2) ─────────────────────────
// Soft flat billboards wrapped round the camera, as the rain is, a few metres over the sea: they drift with the wind, rise a little
// and breathe in and out. Hidden (and never drawn) where the climate makes no smoke.
const SMOKE_N = 220, SMOKE_BOX = new THREE.Vector3(150, 5, 150);
function createSmoke(look) {
  const seed = new Float32Array(SMOKE_N * 4 * 3), info = new Float32Array(SMOKE_N * 4 * 3), idx = new Uint16Array(SMOKE_N * 6);
  let s = 7331;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < SMOKE_N; i++) {
    const x = rnd(), y = rnd(), z = rnd(), r = rnd();
    for (let v = 0; v < 4; v++) {
      const o = (i * 4 + v) * 3;
      seed[o] = x; seed[o + 1] = y; seed[o + 2] = z;
      info[o] = (v & 1) * 2 - 1; info[o + 1] = (v >> 1) * 2 - 1; info[o + 2] = r;   // corner x, corner y, random
    }
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
  geo.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const uniforms = { uBox: { value: SMOKE_BOX }, uCentre: { value: new THREE.Vector3() }, uOff: { value: new THREE.Vector3() }, uAmount: { value: 0 },
    uTime: { value: 0 }, uCol: { value: new THREE.Color('#dfe6ea') } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      uniform vec3 uBox, uCentre, uOff; uniform float uAmount, uTime;
      attribute vec3 aInfo;
      varying vec2 vUv; varying float vA; varying float vR;
      void main() {
        vec3 p = position * uBox + uOff * (0.8 + 0.4 * aInfo.z);
        p.xz = mod(p.xz - uCentre.xz + uBox.xz * 0.5, uBox.xz) + uCentre.xz - uBox.xz * 0.5;
        float life = fract(uTime / (40.0 + 30.0 * aInfo.z) + aInfo.z * 9.1);     // each wisp rises and thins over its life
        p.y = 0.4 + 0.8 * position.y + 3.2 * life;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float w = 7.0 + 9.0 * fract(aInfo.z * 3.3), h = 1.6 + 1.8 * fract(aInfo.z * 5.7);
        mv.xy += vec2(aInfo.x * w, aInfo.y * h) * 0.5;
        gl_Position = projectionMatrix * mv;
        vUv = aInfo.xy; vR = aInfo.z;
        float d = length(mv.xyz);
        vA = step(fract(aInfo.z * 7.31), uAmount) * sin(3.1416 * life) * smoothstep(5.0, 16.0, d) * (1.0 - smoothstep(55.0, 74.0, d));
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uCol; uniform float uTime, uAmount;
      varying vec2 vUv; varying float vA; varying float vR;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main() {
        float r = dot(vUv, vUv);
        if (r > 1.0 || vA <= 0.0) discard;
        vec2 q = vUv * vec2(2.2, 1.3) + vec2(vR * 17.0 + uTime * 0.05, vR * 5.0);
        float wisp = n2(q) * 0.65 + n2(q * 2.3 + 3.1) * 0.35;
        float a = (1.0 - r) * (1.0 - r) * smoothstep(0.3, 0.75, wisp) * smoothstep(-1.0, -0.4, vUv.y) * vA;
        gl_FragColor = vec4(uCol, a * (0.16 + 0.12 * uAmount));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false; mesh.name = 'tw-seasmoke';
  const wrap = SMOKE_BOX.x * 8;
  return {
    mesh,
    update(dt, camera, amount, windDir, windSpeed) {
      const on = amount > 0.01 && camera.position.y > SEA.y + 0.1 && camera.position.y < 60;
      mesh.visible = on;
      if (!on) return;
      const o = uniforms.uOff.value, k = 0.12 * windSpeed;   // the smoke creeps with the light air
      o.x = (o.x + Math.sin(windDir) * k * dt) % wrap; o.z = (o.z + Math.cos(windDir) * k * dt) % wrap;
      uniforms.uTime.value = (uniforms.uTime.value + dt) % 100000;
      uniforms.uCentre.value.copy(camera.position);
      uniforms.uAmount.value = amount;
      if (look) uniforms.uCol.value.copy(look.fogCol.value).lerp(look.foam.value, 0.35);
    },
  };
}

// ───────────────────────── Spindrift: spray torn off the crests in a hard wind ─────────────────────────
const SPRAY_N = 140;
function createSpindrift(look, ocean) {
  const W = createWisps(SPRAY_N, { name: 'tw-spindrift', night: SHARED.night }), { pos, vel, life, uniforms } = W; cutAir(W.mesh.material, 'aP');   // (foamtex.js)
  let next = 0, debt = 0, alive = 0, seed = 4242;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  return {
    mesh: W.mesh,
    shift(dx, dz) { for (let i = 0; i < SPRAY_N; i++) if (life[i] > 0) { pos[i * 3] -= dx; pos[i * 3 + 2] -= dz; } W.touch(alive); },
    update(dt, t, focus, windDir, windSpeed, wave) {
      const k = sstep(10.5, 16, windSpeed);
      if (k > 0 && focus) {
        debt = Math.min(6, debt + dt * 60 * k);
        const dx = Math.sin(windDir), dz = Math.cos(windDir), crest = 0.3 * wave;   // downwind
        for (let tries = 0; tries < 6 && debt >= 1; tries++) {
          const a = rnd() * TAU, r = 6 + rnd() * 52, x = focus.x + Math.cos(a) * r, z = focus.z + Math.sin(a) * r;
          const h = ocean.heightAt(x, z, t);
          if (h < crest || h < ocean.heightAt(x + dx * 5, z + dz * 5, t) || h < ocean.heightAt(x - dx * 5, z - dz * 5, t)) continue;   // (off the top of a crest only)
          debt -= 1;
          const i = next; next = (next + 1) % SPRAY_N;
          pos[i * 3] = x; pos[i * 3 + 1] = h + 0.04; pos[i * 3 + 2] = z;
          const sp = windSpeed * (0.40 + 0.25 * rnd());
          vel[i * 3] = dx * sp; vel[i * 3 + 1] = 0.15 + rnd() * 0.45; vel[i * 3 + 2] = dz * sp;
          life[i] = 1;
        }
      } else debt = 0;
      alive = 0;
      for (let i = 0; i < SPRAY_N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt * 0.9;
        if (life[i] <= 0) { life[i] = 0; pos[i * 3 + 1] = -999; continue; }
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        vel[i * 3 + 1] -= 0.9 * dt;
        alive++;
      }
      W.touch(alive); uniforms.uDir.value.set(Math.sin(windDir), Math.cos(windDir));
      if (look) uniforms.uCol.value.copy(look.foam.value);
    },
  };
}

// ───────────────────────── Lightning bolt: a jagged ribbon far off, drawn through the murk ─────────────────────────
const BOLT_SEG = 16, BOLT_BRANCH = 6;
function createBolt() {
  const nv = (BOLT_SEG + 1 + BOLT_BRANCH + 1) * 2, pos = new Float32Array(nv * 3), idx = [];
  for (let k = 0; k < BOLT_SEG; k++) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  const b0 = (BOLT_SEG + 1) * 2;
  for (let k = 0; k < BOLT_BRANCH; k++) idx.push(b0 + k * 2, b0 + k * 2 + 1, b0 + k * 2 + 2, b0 + k * 2 + 1, b0 + k * 2 + 3, b0 + k * 2 + 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ color: '#eef3ff', transparent: true, opacity: 0, fog: false, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.visible = false; mesh.name = 'tw-bolt';
  return {
    mesh,
    /** Shape a new bolt from the cloud base down to the sea at (x, z); (sx, sz) is the sideways unit vector as seen. */
    strike(x, z, sx, sz, dist, rnd) {
      const top = 345, w = dist * 0.0032;
      let ox = (rnd() - 0.5) * 60, branchAt = 4 + Math.floor(rnd() * 6), bx = 0, by = 0;
      for (let k = 0, o = 0; k <= BOLT_SEG; k++, o += 6) {
        const u = k / BOLT_SEG, y = top * (1 - u);
        if (k > 0 && k < BOLT_SEG) ox += (rnd() - 0.5) * 26;
        const cx = ox * (1 - u * 0.5), ww = w * (1 - 0.6 * u);
        pos[o] = x + sx * (cx - ww); pos[o + 1] = y; pos[o + 2] = z + sz * (cx - ww);
        pos[o + 3] = x + sx * (cx + ww); pos[o + 4] = y; pos[o + 5] = z + sz * (cx + ww);
        if (k === branchAt) { bx = cx; by = y; }
      }
      const dir = rnd() < 0.5 ? -1 : 1;
      for (let k = 0, o = (BOLT_SEG + 1) * 6; k <= BOLT_BRANCH; k++, o += 6) {
        const u = k / BOLT_BRANCH, cx = bx + dir * u * (30 + rnd() * 14) + (k > 0 ? (rnd() - 0.5) * 10 : 0), y = by - u * 70, ww = w * 0.5 * (1 - u);
        pos[o] = x + sx * (cx - ww); pos[o + 1] = y; pos[o + 2] = z + sz * (cx - ww);
        pos[o + 3] = x + sx * (cx + ww); pos[o + 4] = y; pos[o + 5] = z + sz * (cx + ww);
      }
      geo.attributes.position.needsUpdate = true;
    },
    show(k) { mat.opacity = k; mesh.visible = k > 0.01; },
    shift(dx, dz) { for (let i = 0; i < pos.length; i += 3) { pos[i] -= dx; pos[i + 2] -= dz; } geo.attributes.position.needsUpdate = true; },
  };
}

// ───────────────────────── Sound: thunder, and a quiet bed of rain and wind (procedural WebAudio) ─────────────────────────
export function createAudio() {
  let ctx = null, master = null, noise = null, rainGain = null, windGain = null, windFilter = null, seaGain = null, seaFilter = null, failed = false;
  const A = { volume: 0.6, ready: false };
  const beds = {}, R = {};   // beds: the noise under each of rain, wind and sea; R: the recordings that took their place (recordings.js)
  function start() {
    if (ctx || failed) return;
    try {
      ctx = sharedAudio.ctx; if (!ctx) { failed = true; return; }   // the shared context (audio.js)
      master = ctx.createGain(); master.gain.value = A.volume; master.connect(sharedAudio.outside || sharedAudio.out);
      // Four seconds of brown noise, shared by everything.
      const len = ctx.sampleRate * 4, data = new Float32Array(len);
      let b = 0, s = 99991;
      for (let i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; b = (b + 0.04 * (s / 2147483648 - 1)) / 1.04; data[i] = b * 3.2; }
      { const d = seamless(data); noise = ctx.createBuffer(1, d.length, ctx.sampleRate); noise.copyToChannel(d, 0); }
      const bed = (k, type, freq, q) => {
        const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
        const g = ctx.createGain(); g.gain.value = 0;
        src.connect(f); f.connect(g); g.connect(master); src.start(0, Math.random() * 3);
        beds[k] = { src, end: f, g }; return [g, f];
      };
      // Rain is its own buffer: a soft hiss with drops pattering on top (brown noise through a highpass was a thin, even hiss).
      // Drops wrap round the end of the buffer, so it loops without a seam.
      const rl = ctx.sampleRate * 3, rd = new Float32Array(rl); let lastW = 0, rs = 4242;
      const rr = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 2147483648 - 1; };
      for (let i = 0; i < rl; i++) { lastW = lastW * 0.6 + rr() * 0.4; rd[i] = lastW * 0.3; }
      for (let k = 0, nd = 3 * 190; k < nd; k++) {
        const at = Math.floor(((rr() + 1) / 2) * rl), amp = 0.25 + 0.75 * ((rr() + 1) / 2) ** 2, len2 = Math.floor(ctx.sampleRate * 0.006);
        for (let j = 0; j < len2; j++) rd[(at + j) % rl] += rr() * amp * 0.5 * Math.exp(-j / (ctx.sampleRate * 0.0013));
      }
      const rainBuf = ctx.createBuffer(1, rl, ctx.sampleRate); rainBuf.copyToChannel(rd, 0);
      {
        const src = ctx.createBufferSource(); src.buffer = rainBuf; src.loop = true;
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700; hp.Q.value = 0.5;
        const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 7500; lp2.Q.value = 0.5;
        rainGain = ctx.createGain(); rainGain.gain.value = 0; src.connect(hp); hp.connect(lp2); lp2.connect(rainGain); rainGain.connect(master); src.start(0, Math.random() * 2); beds.rain = { src, end: lp2, g: rainGain };
      }
      [windGain, windFilter] = bed('wind', 'bandpass', 260, 0.7);
      // The sea itself: a low wash that swells and falls with a slow swell (about nine seconds), louder when the waves are big.
      [seaGain, seaFilter] = bed('sea', 'lowpass', 520, 0.5);
      A.ready = true;
    } catch (e) { failed = true; ctx = null; }
  }
  sharedAudio.onReady(start);
  A.update = (rain, windSpeed, t, muffled, sea = 1) => {
    if (!A.ready) return;
    const now = ctx.currentTime, m = muffled ? 0.25 : 1;
    master.gain.setTargetAtTime(A.volume, now, 0.2);
    rainGain.gain.setTargetAtTime(rain * 0.3 * m, now, 0.4);
    const w = sstep(9, 19, windSpeed), air = sstep(1.5, 9, windSpeed) * (1 - w), k = sharedAudio.seaK ?? 1;   // air: a fair breeze is heard too, softly; k: the sea fades as you walk inland (soundwire.js)
    seaGain.gain.setTargetAtTime(muffled ? 0 : (0.05 + 0.035 * Math.min(2, sea) + 0.05 * w) * (1 + 0.4 * Math.sin(t * 0.69)) * k, now, 0.5);   // (under water dive.js has its own bed)
    seaFilter.frequency.setTargetAtTime(380 + 260 * Math.min(2, sea) + 300 * w, now, 0.8);
    windGain.gain.setTargetAtTime((w * (0.5 + 0.2 * Math.sin(t * 0.9) + 0.12 * Math.sin(t * 2.3)) * 0.5 + air * (0.040 + 0.018 * Math.sin(t * 0.37) + 0.012 * Math.sin(t * 0.91 + 2))) * m, now, 0.3);
    windFilter.frequency.setTargetAtTime(220 + 260 * w + 90 * air + 60 * Math.sin(t * 0.6), now, 0.3);
    if (R.sea) R.sea.f.frequency.setTargetAtTime(520 + 420 * Math.min(2, sea) + 900 * w, now, 0.8);   // a recording has its own colour: it only opens up as the sea and the wind get up
    if (R.wind) R.wind.f.frequency.setTargetAtTime(420 + 200 * air + 900 * w + 60 * Math.sin(t * 0.6), now, 0.3);
  };
  /** A thunderclap `delay` seconds from now; near 0..1 (1 = overhead: a sharper crack before the rumble); far 0..1 scales one
   *  from a squall miles off down to a mutter. */
  A.thunder = (delay, near, far = 1) => {
    if (!A.ready || ctx.state !== 'running') return false;
    const clap = near > 0.4 ? R.near || R.far : R.far || R.near;
    if (clap) {   // a real one: its own crack and roll, darker and lower the farther off it is
      const at = ctx.currentTime + Math.max(0, delay), lp = ctx.createBiquadFilter(), g = ctx.createGain(); lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = 260 + 7000 * near * near + 500 * near; g.gain.value = (0.3 + 0.35 * near) * far;
      lp.connect(g); g.connect(master); playTake(ctx, clap, lp, at, { rate: 0.9 + 0.16 * Math.random() }); return true;
    }
    const t0 = ctx.currentTime + Math.max(0, delay), dur = 3.2 + 2.2 * Math.random();
    const src = ctx.createBufferSource(); src.buffer = noise; src.playbackRate.value = 0.55 + 0.25 * Math.random();
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5;
    lp.frequency.setValueAtTime(260 + 900 * near, t0); lp.frequency.exponentialRampToValueAtTime(70, t0 + dur * 0.8);
    const g = ctx.createGain(), peak = (0.3 + 0.35 * near) * far;
    g.gain.value = 0; g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(peak, t0 + 0.06);
    for (let k = 1; k <= 3; k++) g.gain.linearRampToValueAtTime(peak * (0.25 + 0.5 * Math.random()) * (1 - k / 4.5), t0 + dur * k / 4.5);   // rolling
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(lp); lp.connect(g); g.connect(master);
    src.start(t0, Math.random() * 0.5); src.stop(t0 + dur + 0.1);
    return true;
  };
  /** A recording for 'rain', 'wind', 'sea' (loops: they follow the same levels as the noise they fade in over), 'thunder-near' or
   *  'thunder-far' (claps). rec: noise.js playLoop and playTake. */
  A.useRecording = (kind, rec) => {
    if (!A.ready || !rec?.buffer) return false;
    if (kind.startsWith('thunder-')) { R[kind.slice(8)] = rec; return true; }
    const B = beds[kind]; if (!B || R[kind]) return false;
    let to = B.g, f = null; if (kind !== 'rain') { f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.value = 900; f.connect(B.g); to = f; }
    fadeOff(ctx, B.src, B.end, B.g); playLoop(ctx, rec, to); R[kind] = { f }; return true;
  };
  A.beds = beds;   // (tests)
  return A;
}

// ───────────────────────── The weather system ─────────────────────────
export function createWeather({ scene, camera, ocean, sky = null, state = null, boat = null, player = null, net = null }) {
  const BASE_DIR = ocean.weather ? ocean.weather.windDir : 0.8, BASE_SPEED = ocean.weather ? ocean.weather.windSpeed : 7;
  const look = ocean.look || null;
  const rain = createRain(look), spindrift = createSpindrift(look, ocean), bolt = createBolt(), audio = createAudio(), smoke = createSmoke(look);
  const group = new THREE.Group(); group.name = 'tw-weather';
  group.add(rain.mesh, spindrift.mesh, bolt.mesh, smoke.mesh); scene.add(group);

  // Eased local values. They start at fair weather and stay bit-exact there until a cell arrives.
  const fogOff = new THREE.Vector3();
  const cur = { sigma: 0, fog: 0, veer: 0, speedK: 1, wave: 1, chop: 1, cloud: 0, rain: 0, cap: 0, fall: 0, snow: 0, smoke: 0 };
  const tgt = { sigma: 0, fog: 0, veer: 0, fall: 0, fallDir: 0, smoke: 0 };
  let fallDir = 0, air = null;
  /** The fall wind's turn of the wind (rad, added to the veer): toward its run as it strengthens. */
  const fallTurn = (fall, dir, veer) => (fall > 0 ? wrapPi(dir - (BASE_DIR + veer)) * sstep(0, 0.45, fall) : 0);
  const W = {
    wind: { dir: BASE_DIR, speed: BASE_SPEED }, rain: 0, fog: 0, storm: 0, lightning: 0, cloud: 0, wave: 1, chop: 1, kind: 'calm',
    snow: 0, smoke: 0, gust: 0, air: null,   // task 3.2: snow share, sea smoke, the fall wind (0..1) and the air (degrees C, or null)
  };
  let forced = null, forcedVeer = 0, T = 0, first = true, simT = 0, shelter = 1, hostForced = false;
  let guest = null;                    // co-op guest: { t: host weather time, at: local sim time it was read }
  const snap = { t: 0, f: 0, r: 0, p: 0 };   // reused snapshot object
  let seed = 20261203, wet = 0, wetT = 0, lain = 0, lainNew = true, seaY = 0;
  // The squalls and storms about, seen from afar (squalls.js): the same cells and fronts, and how hard each blows at its middle.
  const squalls = look?.cloud ? createSqualls(look.cloud) : null, _sq = { x: 0, z: 0 }, _sqs = {};
  const wetAbout = (out) => {
    if (forced) return 0;
    let n = 0; const dx = regionDX(), dz = regionDZ(); sqTick = (sqTick + 1) % WET_CELLS;   // (one cell's middle is read again each frame: it changes over minutes)
    const one = ONE && atHome(), V = viewAt(sqX + dx, sqZ + dz), vx = V.dx, vz = V.dz;
    for (let i = 0; i < WET_CELLS; i++) {
      const c = cellAt(i, T); if (c.e * c.env < 0.1) continue;
      // the cell itself and its images (fromCell, viewAt: the weather repeats beyond the square it was made for, and each far shore reads it in a square of its own)
      const cx = c.x + vx - dx, cz = c.z + vz - dz, r = c.r;
      for (let a = one ? -1 : 0; a <= (one ? 1 : 0); a++) for (let b = one ? -1 : 0; b <= (one ? 1 : 0) && n < out.length; b++) {
        const x = cx + a * TRACK * DRIFT_X + b * ACROSS * DRIFT_Z, z = cz + a * TRACK * DRIFT_Z - b * ACROSS * DRIFT_X, q = i * 9 + (a + 1) * 3 + b + 1; if (Math.hypot(x - sqX, z - sqZ) > SQUALL.far[1]) { sqSig[q] = -1; continue; }
        const o = out[n++]; o.id = q; o.x = x; o.z = z; o.r = r; o.long = 1; if (sqJump || sqSig[q] < 0 || i === sqTick) sqSig[q] = sampleHere(x, z, T, _sqs).sigma; o.sigma = sqSig[q]; o.snow = snowShare(airAt(x + dx, z + dz, T));
      }
    }
    if (voy) for (const f of voy.fronts) {   // a front is a long line: its nearest part to you, three depths across
      if (T <= f.Ta || T >= f.Tb || n >= out.length) continue;
      frontCentre(f, T, _sq); const gx = toGlobalX(sqX) - _sq.x, gz = toGlobalZ(sqZ) - _sq.z, c = clamp(gx * f.dz - gz * f.dx, -0.6 * f.len, 0.6 * f.len), o = out[n];
      o.id = 100 + f.id; o.x = toLocalX(_sq.x + f.dz * c); o.z = toLocalZ(_sq.z - f.dx * c); o.r = f.r; o.long = 2.4; o.sigma = sampleHere(o.x, o.z, T, _sqs).sigma; o.snow = 0; n++;
    }
    return n;
  };
  let sqX = 0, sqZ = 0, sqJump = true, sqTick = 0; const sqSig = new Float32Array(WET_CELLS * 9).fill(-1);
  // The voyage (task 3.2): { v (normVoyage), fronts (routeFronts), remote (set by the host's snapshot) } or null for no voyage.
  let voy = null;
  // a local place: the cells read it region-local (task 1.1), the fronts globally
  const sampleHere = (x, z, T, out) => fair(sample(x + regionDX(), z + regionDZ(), T, out, voy ? voy.fronts : null, toGlobalX(x), toGlobalZ(z)), tripK(x + regionDX(), z + regionDZ(), T));
  // A new player's first trip has a fair wind and no squalls (windfield.js TRIP; firsthour.js says from when to when, in the save). A guest has the host's, never her own.
  let hostTrip = null;
  const tripNow = () => (isGuest() ? hostTrip : state && state.g && state.g.firstHour ? state.g.firstHour.wind : null);
  const tripK = (x, z, when) => { const w = tripNow(); return w && !forced && atHome() ? tripAt(w, x, z, when) : 0; };
  const fair = (o, k) => { if (k > 0) { o.sigma *= 1 - k; o.fog *= 1 - k; } return o; };
  const _fg = { sigma: 0, veer: 0 };
  /** The barometer's word about a voyage front coming to (x, z) within FRONTS.glass.ahead, or ''. Quiet once it is overhead. */
  function frontNote(x, z) {
    if (!voy || forced) return '';
    const G = FRONTS.glass, gx = toGlobalX(x), gz = toGlobalZ(z);
    if (frontField(gx, gz, T, voy.fronts, _fg).sigma >= G.sigma) return '';
    for (let k = G.step; k <= G.ahead + 1e-9; k += G.step) {
      const s = frontField(gx, gz, T + k, voy.fronts, _fg).sigma;
      if (s < G.sigma) continue;
      let peak = s;
      for (let j = k; j <= k + 3 * DAY_SECONDS / 24; j += G.step) peak = Math.max(peak, frontField(gx, gz, T + j, voy.fronts, _fg).sigma);
      const what = KIND_WORDS[kindOf(peak, 0)] || 'a freshening breeze', hrs = Math.round(k / (DAY_SECONDS / 24));
      return hrs <= 1 ? `The glass is falling fast. A front is close: ${what} within the hour, and the wind will shift.`
        : `The glass is falling. A front is due in about ${hrs} hours: ${what}, and the wind will shift.`;
    }
    return '';
  }
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const isGuest = () => !!net && net.mode === 'guest';
  const weatherTime = () => (state && state.g ? ((state.g.day || 1) - 1) * DAY_SECONDS + (state.g.time || 0) : T);
  const aboard = () => !!player && (player.mode === 'helm' || player.mode === 'crew');
  const ease = (k, to, dt, tau) => { cur[k] += (to - cur[k]) * (1 - Math.exp(-dt / tau)); if (Math.abs(to - cur[k]) < 1e-5) cur[k] = to; };

  // ---- lightning. Co-op: the host's strikes go out in snapshot() (place, weather time, bolt seed); guests draw the same
  // strikes at the same place and time instead of their own. The bolt's jag comes from its own seed, so it matches too.
  const L = { next: 8, at: -99, flash: 0, id: 0, x: 0, z: 0, T0: -99, seed: 0, seen: -1 };
  const _fwd = new THREE.Vector3();
  let bseed = 0;
  const boltRnd = () => { bseed = (bseed + 0x6D2B79F5) >>> 0; let r = bseed; r = Math.imul(r ^ (r >>> 15), r | 1); r ^= r + Math.imul(r ^ (r >>> 7), r | 61); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  /** A strike at (x, z), drawn and heard from where this player's camera is. */
  function boltAt(x, z, seed, t) {
    L.at = t; L.x = x; L.z = z; L.seed = seed >>> 0;
    const ex = x - camera.position.x, ez = z - camera.position.z, d = Math.hypot(ex, ez) || 1, dx = ex / d, dz = ez / d, dist = clamp(d, 120, 3000);
    bseed = L.seed; bolt.strike(x, z, dz, -dx, dist, boltRnd);
    audio.thunder(0.35 + dist / 230, clamp(1 - (dist - 260) / 520, 0, 1));
  }
  function strike(t) {
    camera.getWorldDirection(_fwd);
    const ahead = rnd() < 0.7, a = Math.atan2(_fwd.x, _fwd.z) + (ahead ? (rnd() - 0.5) * 1.1 : rnd() * TAU), dist = 260 + rnd() * 520;
    L.id = (L.id % 99999) + 1; L.T0 = T;
    boltAt(camera.position.x + Math.sin(a) * dist, camera.position.z + Math.cos(a) * dist, Math.floor(rnd() * 1e6), t);   // seed under 1e6: presence carries it
  }
  /** 0 .. 1: how open the shore at (or near) the focus lies to the sea that runs now (wavefield.js). */
  function exposed(f) {
    const F = ocean.force, W = ocean.field; if (!f || !F || !F.shelterAt) return 0; const d = ocean.wind ? ocean.wind.dir : 0, sx = Math.sin(d), sz = Math.cos(d), O = STORM_SHORE; let k = 1;
    for (const r of O.up) { const x = f.x - sx * r, z = f.z - sz * r; k = Math.min(k, sstep(O.open[0], O.open[1], F.shelterAt(x, z) / (W && W.leeAt ? W.leeAt(x, z) : 1))); if (k === 0) return 0; }
    return k;
  }
  /** Your own boat at anchor or made fast: a storm's sea is let in to the shore, not to her. k: how much lower it was there before. (The rule is
   *  the sea's own, wavefield.js setLee, so what is drawn round her and what she rides are the same water.) */
  let lee = 0;
  function leeOf(k, dt) {
    const W = ocean.field; if (!W || !W.setLee) return;
    const to = boat && (boat.anchored || (boat.moor && boat.moor.on)) ? k : 0; lee = first || sqJump ? to : lee + (to - lee) * (1 - Math.exp(-dt / (to > lee ? 15 : 80))); if (lee < 0.002 && to === 0) lee = 0;
    W.setLee(boat ? boat.position.x : 0, boat ? boat.position.z : 0, lee);
  }
  function lightning(dt, t) {
    const rate = sstep(0.5, 0.8, cur.sigma);
    if (rate > 0 && !(isGuest() && guest)) { L.next -= dt * rate; if (L.next <= 0) { L.next = 7 + rnd() * 22; strike(t); } }   // a guest sees the host's
    const u = t - L.at;
    let f = 0;
    if (u >= 0 && u < 1.2) {
      f = Math.exp(-u * 16);
      if (u > 0.11) f = Math.max(f, 0.75 * Math.exp(-(u - 0.11) * 20));
      if (u > 0.27) f = Math.max(f, 0.5 * Math.exp(-(u - 0.27) * 9));
    }
    if (f > 0 && softFlash()) f = 0.22 * Math.sin(Math.PI * Math.min(1, u / 1.2));   // comfort.js: one slow, faint brightening
    L.flash = f < 0.01 ? 0 : f;
    bolt.show(u < 0.45 ? L.flash : 0);
  }

  // ---- rogue waves (rogue.js) and waterspouts (waterspouts.js): made here, stepped in update, shared in snapshot
  const rogue = createRogue({ scene, ocean, boat, player, net, rnd,
    sea: { sigma: () => cur.sigma, wave: () => cur.wave, shelter: () => shelter, windDir: () => W.wind.dir, time: () => T } });
  const spouts = createWaterspouts({ scene, camera, ocean, boat, player, net, time: () => T, weatherAt: sampleHere, cellAt: cellLocal, cells: WET_CELLS, drift: () => PREVAILING_TOWARD,
    quiet: () => forced != null && forced !== 'storm' && forced !== 'squall' });   // forced fair weather (Creative, tests): no spouts of its own
  function rogues(dt, t) {
    if (!isGuest() && hostForced) { hostForced = false; forced = null; forcedVeer = 0; }   // the host left: back to the drifting fronts
    rogue.update(dt, t);
  }

  // The origin moved (origin.js): the latest strike, the bolt drawn for it and the spindrift in the air move by (-dx, -dz).
  // (rogue.js and waterspouts.js move their own places: their own subscribers.)
  const offShift = onShift((dx, dz) => { L.x -= dx; L.z -= dz; bolt.shift(dx, dz); spindrift.shift(dx, dz); }, 'weather');
  group.userData.twOrigin = true;

  /** Co-op, guest: the host's voyage (snapshot v), or none. Rebuilt only when it changes. */
  function applyVoyage(a) {
    if (!Array.isArray(a) || a.length < 7 || !a.every(Number.isFinite)) { if (voy && voy.remote) voy = null; return; }
    const V = voy && voy.v;
    if (V && V.seed === a[0] && Math.round(V.from.x) === a[1] && Math.round(V.from.z) === a[2] && Math.round(V.to.x) === a[3] && Math.round(V.to.z) === a[4]
      && Math.round(V.T0 * 10) === a[5] && Math.round(V.dir * 1000) === a[6]) return;
    const n = normVoyage({ seed: a[0], from: { x: a[1], z: a[2] }, to: { x: a[3], z: a[4] }, T0: a[5] / 10, prevailingDir: a[6] / 1000 });
    voy = n ? { v: n, fronts: routeFronts(n), remote: true } : null;
  }

  // The sea breeze by day and the land breeze by night near the larger islands (windfield.js), in fair weather and out of a fall wind.
  const _bz = { x: 0, z: 0 }, _bw = { dir: 0, speed: 0 };
  const breezy = (x, z, when, speed, dir, sigma, fog, fall) => { _bw.dir = dir; _bw.speed = speed; breezeAt(islandsNow(), x, z, when / (DAY_SECONDS / 24), _bz); if (fall > 0) { const k = Math.max(0, 1 - 2 * fall); _bz.x *= k; _bz.z *= k; } return withBreeze(_bw, _bz, sigma, fog); };

  const weather = {
    state: W, group, audio, kinds: KINDS, offShift,
    rogues: rogue, spouts,             // rogue.js and waterspouts.js: the storm's two dangers
    get autoRogues() { return rogue.auto; }, set autoRogues(v) { rogue.auto = v; },   // tests may switch the storm's own rogue waves off
    /** What a barometer adds to its forecast about the storm dangers near (x, z), or '' (parts2.js: the glass). */
    glassNote(x, z) { return spouts.glassNote(x, z) || rogue.glassNote() || frontNote(x, z); },
    /** The open-sea voyage (task 3.2): set it on leaving a region, null on landfall. Returns the fronts. */
    setVoyage(v) { const n = normVoyage(v); voy = n ? { v: n, fronts: routeFronts(n), remote: false } : null; return voy ? voy.fronts : []; },
    get voyage() { return voy ? voy.v : null; },
    get fronts() { return voy ? voy.fronts : []; },
    /** The planner's forecast for a voyage (default: the one under way). */
    forecast(v) { return routeForecast(v || (voy && voy.v)); },
    get forced() { return forced; },
    get time() { return T; },
    get rogueActive() { return rogue.active; },
    get shelter() { return shelter; },
    at(x, z, when = T) {
      const o = sampleHere(x, z, when, { sigma: 0, fog: 0, veer: 0 }); o.kind = kindOf(o.sigma, o.fog); o.storminess = storminessAt(x + regionDX(), z + regionDZ());
      // Task 3.2: the fall wind turns the veer toward its run and strengthens the wind; the air, the snow share and the sea smoke.
      const turn = ONE && atHome() ? turnAt(x + regionDX(), z + regionDZ()) : 0; o.veer += turn;   // (the one connected sea: the north's own steady wind)
      o.gust = o.fall; if (o.fall > 0) o.veer += fallTurn(o.fall, o.fallDir, o.veer);
      o.wind = BASE_SPEED * WIND_K(o.sigma) * (1 - 0.5 * o.fog) * (1 + o.fall);
      o.air = airAt(x + regionDX(), z + regionDZ(), when); o.snow = snowShare(o.air);
      delete o.fall; delete o.fallDir;
      if (atHome()) { const w = breezy(x + regionDX(), z + regionDZ(), when, o.wind, BASE_DIR + o.veer, o.sigma, o.fog, o.gust); withTrip(w, tripK(x + regionDX(), z + regionDZ(), when)); o.veer += w.dir - (BASE_DIR + o.veer); o.wind = w.speed; }
      return o;
    },
    onWave(fn) { return rogue.onWave(fn); },
    force(kind, opts = {}) {
      forced = kind && FORCE[kind] ? kind : null;
      forcedVeer = forced && Number.isFinite(opts.veer) ? opts.veer : 0; hostForced = false;
      if (opts.instant) first = true;
      return forced;
    },
    rogue(opts = {}) { return rogue.spawn(simT, { force: true, ...opts }); },
    strike() { strike(simT); },
    squalls,   // what is seen of the squalls about (squalls.js), or null
    /** The latest strike, here: { id, x, z, at (local sim time), T0 (weather time), seed } (tests). */
    get lastStrike() { return { id: L.id, x: L.x, z: L.z, at: L.at, T0: L.T0, seed: L.seed }; },

    update(dt, t, focus) {
      simT = t;
      // Weather clock: the game clock (the host's, for a guest), so the pattern survives saves and matches across players.
      if (isGuest() && guest) T = guest.t + (t - guest.at);
      else { guest = null; T = state && state.g ? weatherTime() : T + dt; }

      // Where the weather is read: the boat or the player, whichever the game is following.
      // (region-local: origin.js; at home exactly the focus)
      const fx = (focus ? focus.x : 0) + regionDX(), fz = (focus ? focus.z : 0) + regionDZ();
      FOCUS.x = fx; FOCUS.z = fz;
      if (forced) { tgt.sigma = FORCE[forced][0]; tgt.fog = FORCE[forced][1]; tgt.veer = forcedVeer; tgt.fall = 0; tgt.smoke = 0; }
      else sample(fx, fz, T, tgt, voy ? voy.fronts : null, toGlobalX(focus ? focus.x : 0), toGlobalZ(focus ? focus.z : 0));
      const trip = tripK(fx, fz, T); fair(tgt, trip);
      if (tgt.fall > 0) fallDir = tgt.fallDir;
      air = airAt(fx, fz, T);

      const s = tgt.sigma, f = tgt.fog;
      // Shelter: close in to an island the big seas lie down (docks and beaches are not swamped), the wind does not.
      shelter = s > 0 ? sstep(0, 350, islandNear(fx, fz).dist) : 1;
      const home = s > 0.3 && shelter < STORM_SHORE.most ? Math.max(shelter, STORM_SHORE.most * exposed(focus) * sstep(0.3, 0.7, s)) : shelter;   // (but the shore the storm blows on gets much of it; rogue waves go by shelter as ever)
      const open = WAVE_K(s);
      const speedK = WIND_K(s) * (1 - 0.5 * f), chop = 1 + 1.6 * s - 0.4 * f;
      let wave = (1 + (open - 1) * (0.18 + 0.82 * home)) * (1 - 0.3 * f);
      leeOf(home > shelter ? 1 - (1 + (open - 1) * (0.18 + 0.82 * shelter)) * (1 - 0.3 * f) / wave : 0, dt);
      if (voy && !forced) wave = Math.max(wave, swellAt(voy.v, T));   // the ocean swell under way: at least 1.1..1.4 (no voyage: untouched)
      const line = squalls?.guest?.over || 0;   // a squall line met at sea goes over (encounters.js): its cloud and rain, not its wind or sea
      const cloud = Math.max(sstep(0.04, 0.7, s), 0.6 * sstep(0.2, 0.262, s), 0.55 * f, 0.7 * line), rainT = Math.max(sstep(0.27, 0.6, s), 0.65 * line), cap = 0.03 * sstep(0.1, 0.4, s) - 0.05 * sstep(0.5, 0.9, s);   // early whitecaps in a breeze; storm seas foam plenty on their own. (The second term of cloud: the deck closes, grey and dry, before the first rain at 0.27; a squall and a storm are past it)
      const snowT = snowShare(air);
      if (first) {
        first = false; sqJump = true; lainNew = true;
        Object.assign(cur, { sigma: s, fog: f, veer: tgt.veer, speedK, wave, chop, cloud, rain: rainT, cap, fall: tgt.fall, snow: snowT, smoke: tgt.smoke });
      } else {
        if (tgt.fall > 0 || cur.fall > 0) ease('fall', tgt.fall, dt, tgt.fall > cur.fall ? 5 : 12);   // a surge comes down fast and dies more slowly
        if (snowT > 0 || cur.snow > 0) ease('snow', snowT, dt, 20);
        if (tgt.smoke > 0 || cur.smoke > 0) ease('smoke', tgt.smoke, dt, 30);
        ease('sigma', s, dt, 25); ease('fog', f, dt, 40); ease('veer', tgt.veer, dt, 28); ease('speedK', speedK, dt, 20);
        ease('wave', wave, dt, wave > cur.wave ? 55 : 80);     // the sea builds slowly and lies down more slowly still
        ease('chop', chop, dt, 15); ease('cloud', cloud, dt, 30); ease('rain', rainT, dt, 12); ease('cap', cap, dt, 20);
      }

      // Squalls and storms are gusty on top of the ocean's own gusts; fair weather adds nothing.
      const gust = cur.sigma > 0 ? 1 + cur.sigma * (0.11 * Math.sin(t * TAU / 9.3 + 1) + 0.05 * Math.sin(t * TAU / 5.1) + 0.06 * Math.sin(t * TAU / 23)) : 1;
      let dir = cur.veer === 0 ? BASE_DIR : BASE_DIR + cur.veer;
      const turn = ONE && atHome() ? turnAt(fx, fz) : 0; dir += turn;   // the steady wind of the place (oneworld.js)
      let speed = BASE_SPEED * cur.speedK * gust, chopNow = cur.chop, capNow = cur.cap;
      if (cur.fall > 0) {   // task 3.2: the fall wind off the walls (never at home: cur.fall stays exactly 0)
        const pulse = 1 + 0.12 * cur.fall * Math.sin(t * TAU / 4.3) + 0.08 * cur.fall * Math.sin(t * TAU / 1.7 + 2);
        dir += fallTurn(cur.fall, fallDir, cur.veer + turn); speed *= (1 + cur.fall) * pulse; chopNow += 0.9 * cur.fall; capNow += 0.03 * cur.fall;
      }
      if (!forced && atHome()) { const w = breezy(fx, fz, T, speed, dir, cur.sigma, cur.fog, cur.fall); withTrip(w, trip); dir = w.dir; speed = w.speed; }
      ocean.setWeather?.({ turned: Math.max(turn / TURN, trip), windDir: dir, windSpeed: speed, wave: cur.wave, chop: chopNow, rain: cur.rain * (1 - 0.9 * cur.snow), cap: capNow,
        murk: 0.8 * cur.cloud * cur.cloud });

      lightning(dt, t);
      rogues(dt, t);
      spouts.update(dt, t, focus);
      if (squalls) { sqX = focus ? focus.x : 0; sqZ = focus ? focus.z : 0; squalls.update(sqJump ? 1e9 : dt, sqX, sqZ, T, wetAbout, Math.max(cur.cloud, cur.fog), PREVAILING_TOWARD, cur.cloud); sqJump = false;
        // The lightning in a squall some way off: its thunder comes after it, low and faint, when it is near enough to hear at all.
        for (const s of squalls.slots) { const f = s.k > 0.3 && s.id >= 0 ? s.flash : 0; if (f > 0.35 && !s.lit && s.d < 6500) audio.thunder(s.d / 340, 0, 0.45 * (1 - s.d / 7500) * s.k); s.lit = f > 0.05; } }
      // The banks a fog lies in (horizon.js twSky) drift with the wind across the line of sight and change slowly; a squall's dark is gone by then.
      { const H = HAZE.storm.value, f = cur.fog * (1 - cur.rain), o = fogOff, k = 0.0035 * (0.6 + 0.25 * speed) * dt; o.x = (o.x + Math.cos(dir) * k) % 1000; o.y = (o.y - Math.sin(dir) * k) % 1000; o.z = (o.z + 0.02 * dt) % (2 * Math.PI);
        if (f > 0.3) H.set(o.x, o.y, o.z, -sstep(0.3, 0.9, f)); else H.w = H.w > 0 ? H.w * (1 - f / 0.3) : 0; }
      // A snow shower shuts the view in as fog does, white, and more than rain of the same strength.
      const thick = cur.snow > 0 && cur.rain > 0 ? Math.max(cur.fog, 0.86 * cur.snow * sstep(0, 0.7, cur.rain)) : cur.fog;
      sky?.setWeather?.({ cloud: cur.cloud, rain: cur.rain, fog: thick, flash: L.flash });

      const wind = ocean.wind || W.wind;
      W.wind.dir = wind.dir; W.wind.speed = wind.speed;
      W.rain = cur.rain; W.fog = Math.min(1, cur.fog + 0.3 * cur.rain); W.storm = cur.sigma; W.lightning = L.flash;
      W.cloud = cur.cloud; W.wave = cur.wave; W.chop = cur.chop; W.kind = kindOf(cur.sigma, cur.fog);
      W.snow = cur.snow; W.smoke = cur.smoke; W.gust = cur.fall; W.air = air;   // task 3.2 (0, 0, 0 and null where the climate has no air)

      const under = camera.position.y < SEA.y + 0.1 || SHARED.diveMix.value > 0.5 || SHARED.indoors.value > 0.5;   // (below deck: no rain in the cabin)
      rain.update(dt, camera, under ? 0 : cur.rain, wind.dir, wind.speed, cur.snow);
      smoke.update(dt, camera, under ? 0 : Math.max(cur.smoke, 0.7 * sstep(0.45, 0.95, cur.fog) * (1 - cur.rain)), wind.dir, wind.speed);
      // Rain on things (wet.js). By the weather clock, so a night slept through dries the deck; not in the cabin; snow does not soak.
      { const step = clamp(T - wetT, 0, DAY_SECONDS), wetRain = cur.rain * (1 - cur.snow); wetT = T; wet = stepWet(wet, step, wetRain, 1 - SHARED.night.value - 0.6 * cur.cloud, wind.speed);
        // Snow lies where it falls and thaws after (wet.js stepSnow); the thaw leaves things damp. A load finds it as the weather would have left it.
        const falling = cur.rain * cur.snow, was = lain, sunK = 1 - SHARED.night.value - 0.6 * cur.cloud;
        lain = lainNew ? (falling > 0.02 ? 0.55 + 0.45 * Math.min(1, falling * 2) : snowRime(air)) : stepSnow(lain, step, falling, air, Math.max(0, sunK)); lainNew = false;
        if (lain < was && lain > 0.05 && air > 0) wet = Math.max(wet, Math.min(0.5, 1.2 * (1 - lain) * lain * 2));
        if (lain > 0.004) { const h = ocean.heightAt ? ocean.heightAt(camera.position.x, camera.position.z, t) : 0; if (Number.isFinite(h)) seaY += (h - seaY) * (step > 60 ? 1 : 1 - Math.exp(-dt / 25)); }
        SNOW.value.set(SHARED.indoors.value > 0.5 ? 0 : lain, seaY, 0, 0);
        WET.k.value.set(SHARED.indoors.value > 0.5 ? 0 : wet, wetRain, t % 3600, WET.k.value.w);
{ const sp = ocean.sprayFx && ocean.sprayFx.drops && ocean.sprayFx.drops.material.uniforms.uCol; if (sp) WET.foam.value = sp.value; }
WET.inv.value = HULL.uHullInv.value; const z = HULL.uHullZ.value, L = z.y - z.x; WET.hull.value.set(z.z > 0.5 ? Math.max(1.2, L * 0.24) : 0, z.x - 1.5, z.y + 2, 0.6 + L * 0.06); }   // (w: how high the foam of a sea on deck stands: her deck, not her roofs)
      spindrift.update(dt, t, focus, wind.dir, wind.speed, cur.wave);
      audio.update(cur.snow > 0 ? cur.rain * (1 - 0.85 * cur.snow) : cur.rain, wind.speed, t, camera.position.y < SEA.y + 0.1, cur.wave);   // snow falls quietly
    },

    /** Co-op, host: a small object for the presence field w.wx (reused; about 60 bytes as JSON). */
    snapshot() {
      snap.t = Math.round(T * 10) / 10;
      snap.f = forced ? KINDS.indexOf(forced) + 1 : 0;
      snap.r = rogue.snapshot();   // [id, x, z, direction, height, weather time, lead, kind] or 0
      snap.p = spouts.snapshot();  // a waterspout made by hand (tests): the weather's own follow from the clock
      // The latest lightning strike for 2 s after it: [id, x, z, weather time x10, bolt seed].
      if (L.id && T - L.T0 >= 0 && T - L.T0 < 2) {
        if (!Array.isArray(snap.l)) snap.l = [0, 0, 0, 0, 0];
        const l = snap.l; l[0] = L.id; l[1] = Math.round(L.x); l[2] = Math.round(L.z); l[3] = Math.round(L.T0 * 10); l[4] = L.seed;
      } else snap.l = 0;
      // The voyage, so guests run the same fronts: [seed, from x, from z, to x, to z, departure weather time x10, prevailing x1000].
      // Only while one is set (the home snapshot is byte for byte as before).
      if (voy) {
        const V = voy.v; if (!Array.isArray(snap.v)) snap.v = [0, 0, 0, 0, 0, 0, 0];
        const a = snap.v; a[0] = V.seed; a[1] = Math.round(V.from.x); a[2] = Math.round(V.from.z); a[3] = Math.round(V.to.x); a[4] = Math.round(V.to.z); a[5] = Math.round(V.T0 * 10); a[6] = Math.round(V.dir * 1000);
      } else if (snap.v !== undefined) delete snap.v;
      // The fair wind of the host's first trip: [since, over since or 0], weather time. Only while there is one.
      const w = tripNow(); if (w && Number.isFinite(w.a) && !(Number.isFinite(w.b) && T > w.b + TRIP.ease)) snap.w = [Math.round(w.a * 10) / 10, Number.isFinite(w.b) ? Math.round(w.b * 10) / 10 : 0]; else if (snap.w !== undefined) delete snap.w;
      return snap;
    },
    /** Co-op, guest: follow the host's weather. Safe with anything (bad data is ignored). */
    apply(s) {
      if (!s || typeof s !== 'object' || !Number.isFinite(s.t)) return;
      if (!guest) guest = { t: s.t, at: simT, raw: s.t };
      else if (s.t !== guest.raw) {
        // Only re-anchor on a real jump (sleep, a new day): small network jitter must not shake the clock.
        const est = guest.t + (simT - guest.at);
        if (Math.abs(s.t - est) > 1.5) { guest.t = s.t; guest.at = simT; }
        guest.raw = s.t;
      }
      const k = Number.isInteger(s.f) && s.f > 0 ? KINDS[s.f - 1] : null;
      if (k !== forced) { forced = k && FORCE[k] ? k : null; forcedVeer = 0; }
      hostForced = !!forced;
      const est = guest.t + (simT - guest.at);
      rogue.apply(s.r, est, simT); spouts.apply(s.p);
      applyVoyage(s.v);
      hostTrip = Array.isArray(s.w) && Number.isFinite(s.w[0]) ? { a: s.w[0], b: s.w[1] > 0 ? s.w[1] : null } : null;
      const l = s.l;
      if (Array.isArray(l) && l.length >= 5 && l.every(Number.isFinite) && l[0] !== L.seen) {
        L.seen = l[0];
        const age = guest.t + (simT - guest.at) - l[3] / 10;
        if (age > -1 && age < 1.2 && Math.abs(l[1]) < 1e6 && Math.abs(l[2]) < 1e6) { L.id = l[0]; L.T0 = l[3] / 10; boltAt(l[1], l[2], l[4], simT - clamp(age, 0, 1.2)); }
      }
    },
  };
  return weather;
}

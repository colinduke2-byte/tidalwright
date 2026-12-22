// Save format versions and the steps between them (docs/DESKTOP.md "Saves you can trust", docs/PHASE10.md wave 1).
//
// Every save carries `version`. A save from an older build is brought up one step at a time: STEPS[n] turns a version-n save
// into a version n+1 one, so a save of any age takes the same road a newer one takes and each step stays small. A save from
// a NEWER build is refused (null) rather than corrupted: with Steam Cloud, a save written by an updated game can reach a PC
// that still has the old one.
//
// History (reconstructed from git; the fixtures in tests/saves/fixtures/history/ are real saves of each era):
//   0   no `version` at all (the very first builds; tests/saves/fixtures/old-version.json)
//   1   Demo 1 to Phase 9: money, bag, hold, stats, world. The map (explored, waypoint), found places and the boat's
//       anchor and reef state in `world` were added over time WITHOUT a new number, and Phase 8 moved species ids.
//   2   Phase 10: every container the game reads is checked once, here, so the modules can trust their shape.
//   3   Phase 11: regions (docs/PHASE11.md section 7). `world` gains `region` ('home' = region 0) and `origin` ({ ix, iz } in
//       4096 m steps; positions stay local, so for the home sea they are unchanged), `voyage` (null: not at sea) and `chart`
//       ({ regions, log }) are new, and the other saved world metres (waypoint, shipsBoat, trails.pos) are marked `region`.
//   4   One connected sea: the coral chain and the north lie in the home sea (places.js), so every place saved in them, or on the open
//       sea between, is moved to where it is now (one-save.js); their charts join the home map (`explored` is an e3 string), a voyage
//       between them is over, and `port` says which part she last made landfall in.
//
// To change the save format: add a step at the end of STEPS (and bump SAVE_VERSION by the same one), add a fixture of the old
// shape under tests/saves/fixtures/history/, and a check in tests/saves/migrate-node.mjs.
import { migrateSpeciesIds } from './species/legacy.js';
import { ONE } from './places.js';
import { toOneWorld } from './one-save.js';

export const SAVE_VERSION = ONE ? 4 : 3;

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);

export const STEPS = [
  // 0 -> 1: a save with no version. Anything the first builds did not write takes the new game's value.
  (g, base) => ({
    ...base, ...g,
    upgrades: { ...base.upgrades, ...(isObj(g.upgrades) ? g.upgrades : {}) },
    stats: { ...base.stats, ...(isObj(g.stats) ? g.stats : {}) },
    bag: Array.isArray(g.bag) ? g.bag : [], hold: Array.isArray(g.hold) ? g.hold : [],
  }),
  // 1 -> 2: the loose parts of an older save are made the shape the modules expect (they were added one at a time).
  (g, base) => {
    const out = { ...base, ...g };
    out.money = num(g.money, base.money); out.time = num(g.time, base.time); out.day = num(g.day, base.day);
    out.upgrades = { ...base.upgrades, ...(isObj(g.upgrades) ? g.upgrades : {}) };
    out.stats = { ...base.stats, ...(isObj(g.stats) ? g.stats : {}) };
    if (!isObj(out.stats.best)) out.stats.best = {};
    out.bag = Array.isArray(g.bag) ? g.bag : []; out.hold = Array.isArray(g.hold) ? g.hold : [];
    out.explored = typeof g.explored === 'string' ? g.explored : '';
    out.waypoint = isObj(g.waypoint) && Number.isFinite(g.waypoint.x) && Number.isFinite(g.waypoint.z) ? { x: g.waypoint.x, z: g.waypoint.z } : null;
    out.found = isObj(g.found) ? g.found : {};
    out.world = isObj(g.world) ? g.world : null;
    if ('achievements' in g && !isObj(g.achievements)) out.achievements = {};
    if ('achProg' in g && !isObj(g.achProg)) out.achProg = {};
    return out;
  },
  // 2 -> 3: the home sea becomes region 0. Nothing moves: the marks say which region a saved position is in ('home'), and a
  // save with no mark is read as home by every module, so a hand-edited or half-written save still works.
  (g, base) => {
    const out = { ...g };
    if (isObj(g.world)) out.world = { ...g.world, region: typeof g.world.region === 'string' ? g.world.region : 'home', origin: isObj(g.world.origin) && Number.isInteger(g.world.origin.ix) && Number.isInteger(g.world.origin.iz) ? { ix: g.world.origin.ix, iz: g.world.origin.iz } : { ix: 0, iz: 0 } };
    out.voyage = isObj(g.voyage) ? g.voyage : null;
    out.chart = isObj(g.chart) ? { regions: isObj(g.chart.regions) ? g.chart.regions : {}, log: Array.isArray(g.chart.log) ? g.chart.log : [] } : { regions: {}, log: [] };
    if (isObj(g.waypoint)) out.waypoint = { ...g.waypoint, region: typeof g.waypoint.region === 'string' ? g.waypoint.region : 'home' };
    if (isObj(g.shipsBoat)) out.shipsBoat = { ...g.shipsBoat, region: typeof g.shipsBoat.region === 'string' ? g.shipsBoat.region : 'home' };
    if (isObj(g.trails)) out.trails = { ...g.trails, region: typeof g.trails.region === 'string' ? g.trails.region : 'home' };   // (the region of every position in trails.pos)
    return out;
  },
  // 3 -> 4: the far regions lie in the home sea (one-save.js): every place saved in them or on the open sea is put where it is now.
  (g) => toOneWorld(g),
];

/** The save's format number: 0 for a save with no version at all (or a zero or negative one). */
export const versionOf = (g) => (Number.isSafeInteger(g && g.version) && g.version > 0 ? g.version : 0);

/** True for a save that must not be loaded: a version that is there but not a whole number (a damaged or foreign file), or one
 *  newer than this build knows. Refusing is safer than guessing: Steam Cloud can bring a newer game's save to an older build. */
export function refusedVersion(g) {
  const v = g && g.version;
  if (v === undefined || v === null) return false;
  return !Number.isInteger(v) || v > SAVE_VERSION;
}

/** Brings a parsed save up to SAVE_VERSION. base: a new game's data (state.js emptyGame()). Returns the migrated save, or null
 *  when it is not a save, or its version is refused (refusedVersion). */
export function migrateSave(g, base) {
  if (!isObj(g) || refusedVersion(g)) return null;
  let v = versionOf(g);
  let cur = g;
  for (; v < SAVE_VERSION; v++) cur = { ...STEPS[v](cur, base), version: v + 1 };
  // Phase 8's species moves run on saves older than version 3 only: every version 3 save was written by a build that had already
  // moved them, and since Phase 12 (task 1.4) those ids are the far coral chain's own species again, so a far coral fish caught
  // there must keep its id through a save and a load.
  const out = { ...cur, version: SAVE_VERSION };
  return repairSave(versionOf(g) < 3 ? migrateSpeciesIds(out) : out, base);
}

/** A damaged part is put right on its own, so one bad value never costs the whole game: numbers that are not numbers take the
 *  new game's, a list that is not there is empty, an entry that is not a fish is dropped, a fish without a number gets one, and
 *  a boat with no position starts at the home dock (world null). A sound save comes back unchanged, part by part. */
export function repairSave(g, base) {
  for (const k of ['money', 'time', 'day']) if (!Number.isFinite(g[k])) g[k] = base[k];
  for (const k of ['upgrades', 'stats']) if (!isObj(g[k])) g[k] = { ...base[k] };
  if (!isObj(g.stats.best)) g.stats = { ...g.stats, best: {} };
  if (!isObj(g.found)) g.found = {};
  const bad = (f) => !Number.isFinite(f.id) || !Number.isFinite(f.weight);
  const list = (a) => (!Array.isArray(a) ? [] : a.every((f) => isObj(f) && typeof f.speciesId === 'string') ? a : a.filter((f) => isObj(f) && typeof f.speciesId === 'string'));
  g.bag = list(g.bag); g.hold = list(g.hold);
  if (g.bag.some(bad) || g.hold.some(bad)) {
    let next = 1 + Math.max(0, ...[...g.bag, ...g.hold].map((f) => (Number.isFinite(f.id) ? f.id : 0)));
    next = Math.max(next, 1e6);   // (clear of the fish kept in other boats and in outpost storage)
    const fix = (f) => (bad(f) ? { ...f, id: Number.isFinite(f.id) ? f.id : next++, weight: Number.isFinite(f.weight) ? f.weight : 0 } : f);
    g.bag = g.bag.map(fix); g.hold = g.hold.map(fix);
  }
  const b = isObj(g.world) ? g.world.boat : null;
  if (g.world != null && (!isObj(g.world) || (b != null && !(Number.isFinite(b.x) && Number.isFinite(b.z))))) g.world = null;
  else if (b && !Number.isFinite(b.heading)) g.world = { ...g.world, boat: { ...b, heading: 0 } };
  return g;
}

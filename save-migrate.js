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
//
// To change the save format: add a step at the end of STEPS (and bump SAVE_VERSION by the same one), add a fixture of the old
// shape under tests/saves/fixtures/history/, and a check in tests/saves/migrate-node.mjs.
import { migrateSpeciesIds } from './species/legacy.js';

export const SAVE_VERSION = 2;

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
  return migrateSpeciesIds({ ...cur, version: SAVE_VERSION });   // (Phase 8's species moves run on every load: they are idempotent)
}

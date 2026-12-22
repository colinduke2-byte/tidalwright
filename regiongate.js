// Tidewright: the region gate (Phase 11, task 2.2; docs/PHASE11.md section 2, "The hidden home").
//
// Driftwood Key and the rest of the home sea stay built while the boat is in another region, so away from home nothing of
// theirs may act or answer. One rule covers every list and every module:
//
//   an entry belongs to the region named by its `region` field; no field means the home sea; '*' (EVERYWHERE) means any region.
//
// What reads the rule:
//   here(entry)                    true when the entry answers in the current region: state.nearestInteractable (E), map.js
//                                  (world.mapPlaces), world.js (island streaming, obstaclesNear, boxesNear, walkHeight)
//   homeBound(file, api, methods)  the main loop's home-bound modules (regions/modules.js, class 'home-bound'): away from home
//                                  their per-frame methods do nothing (the loop calls them as before, the gate skips them) and
//                                  their drawn groups are hidden; back home both come back
//   gateWorld(world, away)         world.js: the Key's anchors (dock, dockDeck, hut, fire, palms) read null away from home, its
//                                  collision lists (obstacles, boxes) read empty, groundAt answers the region's floor and the
//                                  walking queries skip the chain the home modules wrapped round them
//   homeLayer(mine, under)         a home module's E or prompt layer (player.onInteract / onNear): away from home it steps aside
//                                  and the layer under it answers; homeHooks({ interact, near }) the same for hookInteract users
//   atHome()                       true in the world the home islands stand in, kept as a flag so the hot paths (groundAt) pay a read
//
// gateStats() counts what the gate did (for tests/region/gate.mjs): calls each module made and had skipped, anchor reads away.
import { REGION, onRegionChange } from './region.js';
import { worldOf } from './oneworld.js';

export const EVERYWHERE = '*';
let home = worldOf(REGION.id) === 'home';
/** True in the world the home islands stand in (the one connected sea, far islands and all). isHome() of region.js is narrower: true
 *  where the home sea's own look and life rule. */
export const atHome = () => home;
/** Does this entry answer in the current region? Untagged entries are the home sea's. */
export const here = (e) => { const r = e && e.region; return r === EVERYWHERE || worldOf(r || 'home') === worldOf(REGION.id); };

const stats = { modules: {}, anchorReadsAway: 0, layersSteppedAside: 0 };
export const gateStats = () => stats;
// stats.who = {} (tests): which file read which anchor away from home, from the call stack (slow; tests only)
function noteReader(k) {
  const line = (new Error().stack || '').split('\n').slice(3).find((l) => !/regiongate\.js/.test(l)) || '';
  const f = (line.match(/\/([\w.-]+\.(?:js|html))/) || [])[1] || '?', key = `${f} ${k}`;
  stats.who[key] = (stats.who[key] || 0) + 1;
}

// ---- home-bound modules ------------------------------------------------------------------------------------------------
const bound = [];   // { file, api, hidden: [[object3d, wasVisible]] }
const isObj3D = (o) => !!o && o.isObject3D === true;
/**
 * Gate a home-bound module: each named method (default update) runs only at home, and away returns `fallback[name]`
 * (undefined when not given). Its own Object3D handles (api.group, api.root) are hidden away from home; a module with a
 * hide() / show() pair has those called instead. Returns api.
 */
export function homeBound(file, api, methods = ['update'], fallback = {}) {
  if (!api) return api;
  const s = stats.modules[file] || (stats.modules[file] = { ran: 0, skipped: 0, methods: [] });
  for (const m of methods) {
    const f = api[m]; if (typeof f !== 'function' || f.__regionGate) continue;
    const g = function (...a) { if (home) { s.ran++; return f.apply(this, a); } s.skipped++; return fallback[m]; };
    g.__regionGate = file; api[m] = g; s.methods.push(m);
  }
  const B = { file, api, hidden: [] }; bound.push(B);
  if (!home) hideOne(B);
  return api;
}
function hideOne(B) {
  const a = B.api;
  if (typeof a.hide === 'function' && typeof a.show === 'function') { a.hide(); B.hidden.push(null); return; }
  for (const k of ['group', 'root']) { const o = a[k]; if (isObj3D(o)) { B.hidden.push([o, o.visible]); o.visible = false; } }
}
function showOne(B) {
  const a = B.api;
  for (const h of B.hidden) { if (h === null) a.show(); else h[0].visible = h[1]; }
  B.hidden.length = 0;
}
/** The registered home-bound modules: [{ file, methods, visual }] (visual: what hides it, or '' when nothing does). */
export const homeBoundList = () => bound.map((B) => ({ file: B.file, methods: stats.modules[B.file].methods.slice(),
  visual: typeof B.api.hide === 'function' && typeof B.api.show === 'function' ? 'hide()' : ['group', 'root'].filter((k) => isObj3D(B.api[k])).join(',') }));

// ---- E and prompt layers --------------------------------------------------------------------------------------------------
/** mine: this module's layer; under: () => the layer below (or null). Away from home the layer below answers alone. */
export const homeLayer = (mine, under) => (...a) => {
  if (home) return mine(...a);
  stats.layersSteppedAside++; const u = under(); return u ? u(...a) : false;
};

/** For the shared hookInteract helpers (critters.js, nightfish.js): { interact, near } that do nothing away from home. */
export const homeHooks = (h) => ({ ...h,
  interact: h.interact && ((...a) => { if (home) return h.interact(...a); stats.layersSteppedAside++; return false; }),
  near: h.near && ((...a) => { if (home) return h.near(...a); stats.layersSteppedAside++; return undefined; }) });

// ---- the world's home parts ---------------------------------------------------------------------------------------------
const ANCHORS = ['dock', 'dockDeck', 'hut', 'fire', 'palms', 'reef'];   // 'reef': the Key's reef (Phase 13 task 1.7)
const LISTS = ['obstacles', 'boxes'];
const CHAINS = ['walkHeight', 'obstaclesNear', 'boxesNear'];
const OPEN_FLOOR = -120;   // a region with no seabed of its own (and no field yet, task 2.1): deep open sea
/**
 * world: the object createWorld returns. away: { walkHeight, obstaclesNear, boxesNear } answered away from home in place of
 * the home chain (the home modules wrap those three when they install; their wrappers keep being set and read at home);
 * away.groundAt, when given, answers groundAt away from home (world.js: the current region's field, task 2.1).
 * groundAt stays one function, so the copies modules took at load follow the region too.
 */
export function gateWorld(world, away) {
  for (const k of ANCHORS) {
    let v = world[k];
    Object.defineProperty(world, k, { configurable: true, enumerable: true,
      get() { if (home) return v; stats.anchorReadsAway++; if (stats.who) noteReader(k); return null; }, set(x) { v = x; } });
  }
  for (const k of LISTS) {
    let v = world[k];
    Object.defineProperty(world, k, { configurable: true, enumerable: true,
      get() { return home ? v : []; }, set(x) { v = x; } });   // away: a fresh empty list, so a stray push lands nowhere
  }
  for (const k of CHAINS) {
    let chain = world[k]; const base = away[k];
    Object.defineProperty(world, k, { configurable: true, enumerable: true, get() { return home ? chain : base; }, set(f) { chain = f; } });
  }
  const homeGround = world.groundAt;
  let awayGround = () => OPEN_FLOOR;
  const setAway = (pkg) => { const sb = pkg && typeof pkg.seabed === 'function' ? pkg.seabed : null; awayGround = sb ? (x, z) => sb(x, z) : () => OPEN_FLOOR; };
  if (typeof away.groundAt === 'function') awayGround = away.groundAt;   // world.js (2.1): the current region's own field
  world.groundAt = (x, z) => (home ? homeGround(x, z) : awayGround(x, z));
  if (typeof away.groundAt !== 'function') onRegionChange((pkg) => { if (worldOf(pkg.id) !== 'home') setAway(pkg); });
  return world;
}

// ---- the switch ------------------------------------------------------------------------------------------------------------
onRegionChange((pkg) => {
  const was = home; home = worldOf(pkg.id) === 'home';
  if (was === home) return;
  for (const B of bound) { if (home) showOne(B); else hideOne(B); }
});

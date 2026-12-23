// Where the player is in a save, and putting them back there on Continue (Phase 14: saves put you back where and how you saved).
//
//   writePlace({ player, boat, crew, cabins, world })            -> state.g.world.player (index.html writeWorld)
//   resumePlace(rec, { player, boat, crew, cabins, world, dx, dz }) -> 'helm' | 'walk' | 'deck' | 'below' | 'swim' | 'dive'
//                                                                    (index.html placeWorld, after the boat is placed)
//   cleanPlace(rec)                                              -> the record checked, or null
//
// The record (state.g.world.player). `mode`, `x` and `z` are as every build has written them (x, z: where the player is, local to
// the saved region); the rest is new in Phase 14 and only added, so the save keeps version 3 and needs no migration step:
//   helm   { mode: 'helm', x, z }
//   walk   { mode: 'walk', x, z, y, facing, on? }    on: 1 when standing on a walk surface above the ground (a pier, jetty, quay,
//                                                     the dock or a platform), so a load builds that surface before judging it
//   deck   { mode: 'deck', x, z, y, facing, lx, lz, lf, below? }   on her own boat's deck (player mode 'crew'): lx, lz where on her
//                                                     (boat space: +x port, +z bow), lf the facing from her bow; below: 1 in her
//                                                     cabin, hold or half deck (lx, lz on the cabin sole, cabins.js)
//   swim   { mode: 'swim', x, z, y, facing, breath }
//   dive   { mode: 'dive', x, z, y, facing, breath }  y: the depth (m, the sea's mean level is 0)
// An older build reads 'deck', 'swim' and 'dive' as it read a save in the water before: at the helm. A save from an older build
// (mode 'walk' or 'helm', no y) loads by the old rule: on foot where there is something to stand on, else at the helm.
//
// The rules on loading:
//   walk   on foot where the ground is above -0.75 m or a walk surface stands over it (as before). A save made on a surface over
//          water (on: 1; an older save over shallow water, ground above -12 m) first has the island under it built at once
//          (world.ensureWalkAt: world.js builds the island's jetty or quay, town.js lays out Gullhaven's quay), so a fresh page
//          finds it before its meshes would have streamed in. Nothing to stand on: the helm.
//   deck   standing on her deck at the same spot (crew.js standAt), facing the same way; below in the cabin at the same spot when
//          the save was made there (cabins.js restoreBelow). A boat with no cabin now (another boat): on deck by her hatch.
//   swim   in the water at the same place, at the surface.
//   dive   under water at the same place and depth (kept at least 0.4 m off the bottom and 0.5 m under the surface).
//          Breath as it was saved: the game never hurts a diver who runs out (player.js turns them for the surface), so no
//          safer rule is needed. The cold meter is in state.g.cold and comes back with it (coldwater.js).
//          Water too shallow to swim in now (the ground moved): the walk rule.
import { SEA } from './sealevel.js';   // the tide
export const LAND = -0.75;          // an on-foot save resumes on foot where the ground is above this (index.html, since Phase 4)
export const WADE = -0.95;          // player.js SWIM_TO_WADE: ground above this is wading depth, not swimming
export const SHALLOW_PIER = -12;    // an older walk save (no `on` mark) over water deeper than this is a diver's, not a pier's
const OFF_BED = 0.4, UNDER = 0.5;

const fin = (v) => Number.isFinite(v);
const r3 = (v) => Math.round(v * 1000) / 1000;
const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** Something to stand on at (x, z): ground above -0.75 m, or a walk surface (world.walkHeight) over it. */
export function canStandAt(world, x, z) {
  const g = world.groundAt(x, z); if (g > LAND) return true;
  const s = world.walkHeight ? world.walkHeight(x, z) : g;
  return s > g + 0.02 && s > LAND;
}

/** The player's place for the save (index.html writeWorld). */
export function writePlace({ player, boat, crew = null, cabins = null, world = null }) {
  const p = player.position, m = player.mode;
  const out = { mode: m === 'helm' ? 'helm' : 'walk', x: p.x, z: p.z };
  if (m === 'helm') return out;
  out.y = r3(p.y); out.facing = r3(wrap(player.facing || 0));
  if (m === 'crew') {
    const below = !!(cabins && cabins.below), L = below ? cabins.local : crew && crew.local;
    if (L && fin(L.x) && fin(L.z)) {
      out.mode = 'deck'; out.lx = r3(L.x); out.lz = r3(L.z); out.lf = r3(wrap((player.facing || 0) - (boat ? boat.heading : 0)));
      if (below) out.below = 1;
    }
    return out;
  }
  if (m === 'swim' || m === 'dive') { out.mode = m; out.breath = r3(clamp(fin(player.breath) ? player.breath : 1, 0, 1)); return out; }
  if (world) {   // on foot: on a walk surface above the ground (a pier, a jetty, a quay)?
    const g = world.groundAt(p.x, p.z), s = world.walkHeight ? world.walkHeight(p.x, p.z) : g;
    if (s > g + 0.02 && Math.abs(p.y - s) < 0.5) out.on = 1;
  }
  return out;
}

/** The saved record checked: null when it is not one (no place, or not numbers). Unknown modes read as 'walk'. */
export function cleanPlace(w) {
  if (!w || typeof w !== 'object' || !fin(w.x) || !fin(w.z)) return null;
  const mode = ['helm', 'walk', 'deck', 'swim', 'dive'].includes(w.mode) ? w.mode : 'walk';
  const out = { mode, x: w.x, z: w.z };
  if (fin(w.y)) out.y = w.y;
  if (fin(w.facing)) out.facing = wrap(w.facing);
  if (w.on) out.on = 1;
  if (mode === 'deck') {
    if (!fin(w.lx) || !fin(w.lz)) { out.mode = 'walk'; return out; }   // (a deck record without its spot: as an older save)
    out.lx = w.lx; out.lz = w.lz; out.lf = fin(w.lf) ? wrap(w.lf) : 0; if (w.below) out.below = 1;
  }
  if (mode === 'swim' || mode === 'dive') out.breath = fin(w.breath) ? clamp(w.breath, 0, 1) : 1;
  return out;
}

/** A boat saved where a later version of the sea has dry land (a shore that grew a headland): she is set in the nearest water that floats
 *  her, before anyone is put aboard. Only from ground
 *  no hull can have been left on: above 0.2 m under the water, or, where the sea has a tide (sealevel.js), above what the highest of it floats the shallowest boat over (0.35 m). A boat
 *  saved at anchor is anchored again where she now lies (her anchor was let go at the old place), in water an anchor reaches when there is some.
 *  hull { bow, stern, draught, ground } (m, shipyard.js TIERS; ground: the water that stops her): given for a save brought from the old far seas (one-save.js `moved`), whose shores have
 *  grown rock since: then she is moved too when any of her would lie on the bottom, and is set where all of her floats. */
const touches = (hull, h, x, z, world, spare) => { const fx = Math.sin(h || 0), fz = Math.cos(h || 0); for (let o = -hull.stern; o < hull.bow + 0.5; o += 0.5) if (world.groundAt(x + fx * o, z + fz * o) > -spare) return true; return false; };
export function floatFree(boat, world, deep = -4, reach = 260, hull = null) {
  if (!boat?.position || !world?.groundAt) return false;
  const x = boat.position.x, z = boat.position.z; if (!(world.groundAt(x, z) > (SEA.live ? 0.35 : -0.2)) && !(hull && touches(hull, boat.heading, x, z, world, hull.ground))) return false;
  if (hull) deep = Math.min(deep, -hull.draught - 1);
  const held = !!(boat.anchored && boat.restoreRig);
  for (const floor of held ? [-32, -Infinity] : [-Infinity]) for (let r = 6; r <= reach; r += 6) for (let k = 0, n = Math.max(8, Math.round(r / 3)); k < n; k++) {
    const a = k / n * Math.PI * 2, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r, g = world.groundAt(px, pz); if (!(g < deep) || g < floor) continue;
    let ok = true; for (let q = 0; q < 8 && ok; q++) { const e = world.groundAt(px + Math.sin(q * 0.785) * 12, pz + Math.cos(q * 0.785) * 12); ok = e < deep + 1 && e > floor - 6; }   // room for her all round, and her bow over ground an anchor reaches
    if (!ok || hull && (touches(hull, boat.heading, px, pz, world, hull.draught + 0.5) || Array.from({ length: 16 }, (_, q) => world.groundAt(px + Math.sin(q * 0.3927) * 12, pz + Math.cos(q * 0.3927) * 12)).some((e) => e > deep + 1))) continue;
    boat.position.x = px; boat.position.z = pz;
    if (held) { boat.restoreRig({ anchor: 0 }); boat.restoreRig({ anchor: 1 }); }
    return true;
  }
  return false;
}

/** Put the player where the save says (after the region is entered and the boat is placed; index.html placeWorld). dx, dz: the
 *  saved frame to this one. Returns where they are now. Anything it cannot place puts them at the helm, as the load already has. */
export function resumePlace(w, { player, boat, crew = null, cabins = null, world, dx = 0, dz = 0, hull = null }) {
  floatFree(boat, world, -4, hull ? 400 : 260, hull);
  const P = cleanPlace(w);
  if (!P || P.mode === 'helm') return 'helm';
  const x = P.x + dx, z = P.z + dz;
  if (P.mode === 'deck' && crew && crew.standAt) {
    const face = (boat ? boat.heading : 0) + P.lf;
    if (P.below && cabins && cabins.restoreBelow && cabins.restoreBelow(P.lx, P.lz, face)) return 'below';
    crew.standAt(P.lx, P.lz);
    if (player.mode !== 'crew') return player.mode;
    const q = player.position;
    player.setMode('crew', { x: q.x, y: q.y, z: q.z, facing: face });
    return 'deck';
  }
  if (P.mode === 'deck') return 'helm';   // (no crew.js: nowhere to stand on her)
  if (P.mode === 'swim' || P.mode === 'dive') {
    const g = world.groundAt(x, z);
    if (g < WADE) {
      const mode = P.mode, y = clamp(fin(P.y) ? P.y : g + OFF_BED, g + OFF_BED, -UNDER);   // (g < WADE, so there is room)
      player.setMode(mode, mode === 'dive' ? { x, y, z, facing: P.facing } : { x, z, facing: P.facing });
      player.velocity.set(0, 0, 0);
      player.breath = P.breath;
      return mode;
    }
  }
  // on foot (and a swimmer whose water is gone)
  if (!canStandAt(world, x, z) && world.ensureWalkAt && (P.on || (P.y === undefined && world.groundAt(x, z) > SHALLOW_PIER))) world.ensureWalkAt(x, z);
  if (!canStandAt(world, x, z)) return 'helm';
  player.setMode('walk', P.facing === undefined ? { x, z } : { x, z, facing: P.facing });
  return 'walk';
}

/** The world a save writes (index.html writeWorld). own(): this player's boat and place as they are now. A co-op guest stands on the
 *  host's boat in the host's sea, so its save keeps its own world as it was before it joined (`saved`: the last world written or
 *  loaded), never the host's boat; a guest with none yet (a new game) writes none and loads at the new game's start. */
export function worldForSave({ guest = false, saved = null, own }) {
  if (!guest) return own();
  return saved && typeof saved === 'object' && saved.boat ? JSON.parse(JSON.stringify(saved)) : null;
}

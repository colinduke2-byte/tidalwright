// Tidewright: light damage and repair kits (docs/BOATS.md section 5). The rules are in damage-rules.js; this file puts them on the boat,
// the screen and the save. Light and never punishing: a gentle bump does nothing, nothing sinks, the player can always get home.
//
// const damage = createDamage({ world, state, boat, yard, player, net, market, town, sharedW, camera, uiOpen });
//   damage.update(dt, t)       once per frame, after crew.update and yard.update (also fine while paused: it does nothing then)
//   damage.view()              what is drawn and shown: { tier, hull, sail, water, fray, holes } (the host's while I crew for a friend)
//   damage.kits                { patch, sail, rope } carried; damage.buyKit(id, n) -> { ok, text | reason }
//   damage.hit(hit, place, other)   apply a hit (damage-rules.js groundHit / stormHit / boatHit); returns the text said
//   damage.mend(id?)           start the short repair action at sea (Shift+Q); damage.pump(on) holds the bilge pump (Q)
//   damage.chandleryHtml() / damage.chandleryAct(a, d)    the stock list for a shop panel (town.js chandlery, market tab "Boat stores")
//   damage.addBoatSource(fn)   fn() -> [{ id, name, x, z, r }] other boats a hull can scrape with no hull in the sea's list (ocean.hulls); those with one are solid by themselves
//   quayAt(x, z)               (given) true where a quay, jetty or shed stands: a knock there says the jetty and not the ground
//   damage.addSolidSource(fn)  fn() -> [{ id, name, x, z, h, z0, z1, half(z) }] solid boats that are not in that list (the town's moored boats)
//   addObstacleSource(fn)      (exported, Phase 13 task 2.2) fn() -> [{ id, name, x, z, r, vx, vz, text(hit) }]: solid things that move
//                              (an iceberg, a floe), each a circle of r m moving at (vx, vz) m/s. A boat that meets one stops against it
//                              and is put back outside it; at BUMP_MIN or more (closing speed) she takes a hit like a reef's (wear and a
//                              sentence, never a sinking), the sentence text(hit) when the source gives one. Returns a remover. The
//                              registry is the module's, so a region system with no handle on this object (ice.js) can add to it.
// Where the damage comes from: a touch on rock, reef or the quay at speed (seen as the one-frame bounce in ocean.js, which this file
// recognises without editing it), a breaking wave that knocks her down (boat.knock is wrapped), another boat alongside.
// What it does: hull and sail wear (shipyard.js owns them and their gentle effect on speed), a slow leak that fills a bilge (a little
// slower, a pump key empties it), a frayed sheet (trims slower). What it looks like: scuffs and scratches on the hull, chafe and a tear
// in the sail cloth, both found on whatever boat is drawn, so a new hull needs no change here.
// Save: state.g.dmg = { boats: { tier: { water, holes, fray } }, kits: { patch, sail, rope } }. Co-op: the host publishes w.dmg
// (hull, sail, water, fray, holes, tier); a guest sees that and may pump or fit a kit to the host's boat by net.request('dmg', ...).
import * as THREE from 'three';
import { zoneAt } from './region.js';   // Phase 11 (2.5): the current region's layout (region.js; the atlas itself at home)
import { sfx } from './sfx.js';
import { oncePerStep } from './hour-flag.js';   // the guided first hour holds random events (firsthour.js)
import { TIERS, repairHooks } from './shipyard.js';
import { setHullWear } from './patina.js';
import { hullMaskProfile, HULL_MASK_N } from './ship.js';
import { SEA } from './sealevel.js';   // the tide
import { SMALL } from './grounding.js';   // the boats that may be run up a beach
import { touch as WATER } from './watertouch.js';   // the water squeezed out between them
import { touch, answer, halfOf, TOUCH } from './hullcontact.js';   // hulls against hulls
import { chandRow } from './chandlery-ui.js';   // the chandlery's one table row (Buy button, price, what is missing)
import { isAction } from './controls-settings.js';   // the player's chosen keys
import { toolPic } from './shop-pics.js';   // a small picture for each thing on sale
import { KITS, KIT_IDS, KIT_CAP, MEND_SECONDS, BOAT_COOLDOWN, PUMP_RATE, BUMP_MIN,
  groundHit, stormHit, draftOf, squat, SAND_GIVE, shallowWarning, boatHit, jettyTouch, waterSpeedK, frayTrimK, cleanSave, cleanBoatDmg, applyHit, bilgeStep, useKit, pickKit, hitText } from './damage-rules.js';

/** Moving obstacles (Phase 13 task 2.2): sources added by region systems, read by every createDamage. Empty at home and on the open sea. */
export const OBSTACLE_SOURCES = new Set();
export function addObstacleSource(fn) { if (typeof fn !== 'function') return () => {}; OBSTACLE_SOURCES.add(fn); return () => OBSTACLE_SOURCES.delete(fn); }

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const seeded = (n) => { let s = (n * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };

/**
 * What a ray straight across the boat hits first: cast(ray, y, z) gives the first of ray.intersectObjects(meshes, false), or null, for
 * a ray along her x axis at (y, z) in her own space (inv: the world to that space). Every ray used to be tried against every triangle of her, up to
 * sixteen times in one frame (26 ms). Where each corner lies across the ray is worked out once; three's own test then sees only the
 * triangles whose outline is over (y, z), in the same order, and a part with bones (each corner is worked out anew for every ray) only
 * when it reaches out further than what was hit already (tests/perf2/marks-node.mjs).
 */
export function acrossCaster(meshes, inv) {
  const E = new THREE.Matrix4(), PAD = 0.01, W = new THREE.Sphere(), V = new THREE.Vector3();
  const parts = meshes.map((m) => {
    const G = m.geometry, P = G && G.attributes && G.attributes.position;
    if (!P || m.raycast !== THREE.Mesh.prototype.raycast || m.isSkinnedMesh || Array.isArray(m.material) || (G.morphAttributes && G.morphAttributes.position)) return { m, whole: true };
    const e = E.multiplyMatrices(inv, m.matrixWorld).elements, n = P.count, Y = new Float32Array(n), Z = new Float32Array(n), A = P.isInterleavedBufferAttribute || P.normalized ? null : P.array, S = P.itemSize;
    for (let i = 0; i < n; i++) {
      const x = A ? A[i * S] : P.getX(i), y = A ? A[i * S + 1] : P.getY(i), z = A ? A[i * S + 2] : P.getZ(i);
      Y[i] = e[1] * x + e[5] * y + e[9] * z + e[13]; Z[i] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    return { m, whole: false, Y, Z, I: G.index ? G.index.array : null, a: Math.max(0, G.drawRange.start), b: Math.min(G.index ? G.index.count : n, G.drawRange.start + G.drawRange.count) };
  });
  return (ray, y, z) => {
    const see = [], late = [], y0 = y - PAD, y1 = y + PAD, z0 = z - PAD, z1 = z + PAD;
    for (const q of parts) {
      if (q.m.isSkinnedMesh) { late.push(q.m); continue; }
      if (q.whole) { see.push(q.m); continue; }
      const { Y, Z, I } = q, tri = [];
      for (let k = q.a; k + 2 < q.b; k += 3) {
        const a = I ? I[k] : k, b = I ? I[k + 1] : k + 1, c = I ? I[k + 2] : k + 2;
        if (Y[a] < y0 && Y[b] < y0 && Y[c] < y0) continue; if (Y[a] > y1 && Y[b] > y1 && Y[c] > y1) continue;
        if (Z[a] < z0 && Z[b] < z0 && Z[c] < z0) continue; if (Z[a] > z1 && Z[b] > z1 && Z[c] > z1) continue;
        tri.push(a, b, c);
      }
      if (!tri.length) continue;
      const G = new THREE.BufferGeometry(); G.setAttribute('position', q.m.geometry.attributes.position); G.setIndex(tri);
      if (!q.m.geometry.boundingSphere) q.m.geometry.computeBoundingSphere(); G.boundingSphere = q.m.geometry.boundingSphere; G.boundingBox = q.m.geometry.boundingBox;
      const o = new THREE.Mesh(G, q.m.material); o.layers.mask = q.m.layers.mask; o.matrixWorld.copy(q.m.matrixWorld); see.push(o);
    }
    let h = ray.intersectObjects(see, false)[0] || null;
    for (const m of late) {
      if (!m.boundingSphere) m.computeBoundingSphere();
      W.copy(m.boundingSphere).applyMatrix4(m.matrixWorld);
      if (h && !W.containsPoint(ray.ray.origin) && (!ray.ray.intersectSphere(W, V) || V.distanceTo(ray.ray.origin) > h.distance + PAD)) continue;
      const k = ray.intersectObject(m, false)[0]; if (k && (!h || k.distance < h.distance || (k.distance === h.distance && meshes.indexOf(m) < meshes.indexOf(h.object)))) h = k;
    }
    return h;
  };
}

export function createDamage({ world, state, boat, yard, player, net = null, market = null, town = null, sharedW = null, camera = null, ocean = null, quayAt = null, uiOpen = () => false } = {}) {
  const mode = () => (net && (net.mode === 'host' || net.mode === 'guest') ? net.mode : 'solo');
  const aboard = () => player.mode === 'helm' || player.mode === 'crew';
  const say = (text, t) => { if (player.say) player.say(text, t); else state.emit('message', text); };
  const group = boat.group;

  // ───────── the record: mine (saved) ─────────
  let mine = null;
  const save = () => { if (state.g.dmg !== mine) { mine = cleanSave(state.g.dmg); state.g.dmg = mine; } return mine; };
  const recOf = (tier) => { const m = save(); return m.boats[tier] || (m.boats[tier] = cleanBoatDmg()); };
  const myTier = () => yard.record.tier;
  const kits = { get patch() { return save().kits.patch; }, get sail() { return save().kits.sail; }, get rope() { return save().kits.rope; } };

  // the host's damage as a guest sees it: [hull, sail, water, fray, holes, tier]
  let hostArr = null;
  /** What is drawn and shown. */
  function view() {
    if (mode() === 'guest') {
      const a = net.hostPresence()?.w?.dmg;
      if (Array.isArray(a) && a.length >= 6) return { tier: a[5] | 0, hull: clamp(+a[0] || 0, 0, 100), sail: clamp(+a[1] || 0, 0, 100), water: clamp(+a[2] || 0, 0, 100), fray: clamp(+a[3] || 0, 0, 100), holes: clamp(a[4] | 0, 0, 3), host: true };
      return { tier: yard.shown ? yard.shown.tier : 0, hull: 0, sail: 0, water: 0, fray: 0, holes: 0, host: true };
    }
    const t = myTier(), w = yard.wear(t), r = recOf(t);
    return { tier: t, hull: w.hull, sail: w.sail, water: r.water, fray: r.fray, holes: r.holes, host: false };
  }

  // ───────── hits ─────────
  /** Apply a hit to the boat I sail. Returns the sentence said. */
  function hit(h, place = 'aground', other = 'another boat', said = '') {
    if (!h || mode() === 'guest') return '';
    const t = myTier(), r = recOf(t), was = { hull: yard.wear(t).hull, sail: yard.wear(t).sail };
    const a = applyHit(r, h);
    Object.assign(r, a.rec);
    if (a.hull > 0) yard.addWear('hull', a.hull);
    if (a.sail > 0) yard.addWear('sail', a.sail);
    const text = said || hitText(h, place, other);
    say(text, clock);
    try { if (h.cause === 'storm') { sfx.hit(0.5); if (a.sail >= 4) sfx.rip(); } else sfx.hit(clamp(h.knots / 12, 0.15, 1)); } catch (e) { /* sound is a nicety */ }
    touchCool = 6;
    state.emit('change'); lastHit = { cause: h.cause, knots: h.knots, place, hull: a.hull, sail: a.sail, holes: h.holes, fray: h.fray, text, was, t: clock };
    return text;
  }
  let lastHit = null, clock = 0;

  // ───────── the boat's handling: a leak makes her heavy, a frayed sheet trims slowly (only while there is damage) ─────────
  const baseUpdate = boat.update, baseKnock = boat.knock;
  function placeOf() {
    // the jetty only when her side is against it; a touch beside it is the sand of the landing (soft, see bottomTick)
    const D = world.dock, T = TIERS[myTier()] || TIERS[0], h = boat.heading, p = boat.position, pts = [];
    if (D) for (const o of [T.bow * 0.85, T.mid, -T.stern * 0.7]) pts.push({ x: p.x + Math.sin(h) * o, z: p.z + Math.cos(h) * o });
    if (D && jettyTouch(D, pts, T.beam * 0.5 + 0.3)) return 'dock';
    const z = zoneAt(boat.position.x, boat.position.z);   // the reef zones of the atlas (the home reef is the beach of Driftwood Key: that is plain grounding)
    if (z.kind === 'reef' && z.id !== 'reef-home') return 'reef';
    return 'aground';
  }
  // ───────── the keel on the bottom: each boat draws her own draught, wherever the seabed is ─────────
  let touchCool = 0, warnCool = 0, lastClear = 99;
  /** Least water under the hull in metres (bow, middle, stern), and the draft of the boat I sail. */
  function clearance() {
    const t = myTier(), T = TIERS[t] || TIERS[0], draft = draftOf(T, (yard.record.up.keel | 0) > 0), h = boat.heading, fx = Math.sin(h), fz = Math.cos(h), p = boat.position;
    let depth = 99;
    for (const o of [T.bow * 0.85, T.mid, -T.stern * 0.7]) depth = Math.min(depth, SEA.y - world.groundAt(p.x + fx * o, p.z + fz * o));
    const sq = squat(boat.speed);
    return { depth, draft: draft + sq, clear: depth - draft - sq };
  }
  function bottomTick(dt, speed) {
    touchCool = Math.max(0, touchCool - dt); warnCool = Math.max(0, warnCool - dt);
    if (!world.groundAt || !aboard()) return;
    const c = clearance(); lastClear = c.clear;
    const w = shallowWarning(c.clear, boat.speed);
    if (w && warnCool <= 0 && oncePerStep('shallow' + w.level)) { say(w.text, clock); warnCool = w.level === 2 ? 8 : 20; }
    const pl = c.clear < 0 ? placeOf() : '', give = pl === 'aground' ? SAND_GIVE : 0;   // soft sand forgives a light touch; reef and dock do not
    if (c.clear < -give && touchCool <= 0 && !(boat.debug && boat.debug.st.aground && boat.debug.st.bed.beach && boat.tune.ground <= SMALL) && Math.abs(boat.speed) >= BUMP_MIN) {
      const kind = pl === 'reef' ? 'reef' : 'bottom', h = groundHit(boat.speed, kind);   // on a reef zone's shallows it is the reef
      if (h) { hit(h, kind === 'reef' ? 'reef' : pl === 'dock' ? 'dock' : 'bottom'); if (kind === 'bottom' && pl !== 'dock') say(`${hitText(h, 'bottom')} She was drawing ${c.draft.toFixed(1)} m at that speed and there was ${c.depth.toFixed(1)} m.`, clock); }
    }
  }
  boat.update = (dt, t, input) => {
    const T = boat.tune, solo = !boat.puppet && mode() !== 'guest';
    if (!solo) return baseUpdate(dt, t, input);
    const r = recOf(myTier()), k = waterSpeedK(r.water), f = frayTrimK(r.fray), s0 = boat.speed;
    const h0 = T.hull, sr0 = T.sheetRate;
    if (k !== 1) T.hull = h0 * k;
    if (f !== 1) T.sheetRate = sr0 * f;
    baseUpdate(dt, t, input);
    if (k !== 1) T.hull = h0;
    if (f !== 1) T.sheetRate = sr0;
    // ocean.js bounces her off rock with speed *= -0.35 in one step: a sign flip at that ratio is a hard touch, whatever the cause
    const s1 = boat.speed;
    if (Math.abs(s0) >= BUMP_MIN && s1 * s0 < 0 && Math.abs(s1 / s0 + 0.35) < 0.1) { const h = groundHit(s0, placeOf()); if (h) hit(h, placeOf()); }
    const gh = boat.debug ? boat.debug.st.groundHit : 0; if (gh > 0) { boat.debug.st.groundHit = 0; if (gh >= BUMP_MIN && touchCool <= 0) { const h = groundHit(gh, placeOf()); if (h) hit(h, placeOf()); } }   // (grounding.js: the ground stops her without a bounce)
    const wall = boat.debug ? boat.debug.st.wallHit : 0;   // (a quay or a standing rock: ocean.js meetWall, the speed she met it with)
    if (wall > 0) { const w = boat.debug.st; w.wallHit = 0; WATER.squeeze('wall', w.wallX, w.wallZ, w.wallNX, w.wallNZ, wall); if (wall >= BUMP_MIN) { const pl = quayAt && quayAt(boat.debug.st.wallX, boat.debug.st.wallZ) ? 'dock' : placeOf() === 'aground' ? 'rocks' : placeOf(), h = groundHit(wall, pl); if (h) hit(h, pl); } }
    bottomTick(dt, s1 * s0 < 0 ? s0 : s1);
  };
  boat.knock = function (dx, dz, strength = 1, from = 'wave') {
    const r = baseKnock.call(this, dx, dz, strength);
    if (!boat.puppet && mode() !== 'guest') { const h = stormHit(strength, from); if (h) hit(h, 'storm'); }
    return r;
  };

  // ───────── other boats ─────────
  const sources = [];
  const cool = new Map();
  function addBoatSource(fn) { if (typeof fn === 'function') sources.push(fn); }
  function boatTick(dt) {   // boats known only by a place and a size (addBoatSource): a scrape when she is close, no push
    for (const [k, v] of cool) { if (v - dt <= 0) cool.delete(k); else cool.set(k, v - dt); }
    if (!sources.length || boat.puppet || mode() === 'guest') return;
    const sp = Math.abs(boat.speed); if (sp < BUMP_MIN) return;
    const T = TIERS[myTier()] || TIERS[0];
    for (const src of sources) for (const o of src() || []) {
      if (cool.has(o.id)) continue;
      if (Math.hypot(boat.position.x - o.x, boat.position.z - o.z) < (o.r || 6) + T.beam * 0.5 + 1) { cool.set(o.id, BOAT_COOLDOWN); const h = boatHit(sp); if (h) hit(h, 'boat', o.name || 'another boat'); }
    }
  }

  // ───────── hulls against hulls (hullcontact.js): every boat the sea knows (ocean.hulls) and the moored ones (addSolidSource) ─────────
  // A hull entry may carry name (for the words), push(dx, dz) (she can be pushed; by how much goes by their weights), and solid: false (she sees to
  // it herself, or lets you alongside). A guest's copy of the boat, and a boat made fast, are left alone.
  const solids = [], me = { x: 0, z: 0, h: 0, z0: 0, z1: 1, half: null, cz: 0, ama: 0 }, mv = { v: 0, lee: 0, yaw: 0 }, ov = { x: 0, z: 0 }, shape = { x: 0, z: 0, h: 0, z0: 0, z1: 0, half: null, r: 0 };
  const seen = new WeakMap();   // hull -> { x, z, vx, vz, half, P }: where she was, for how fast she goes
  const noSt = { lee: 0, yawRate: 0 };   // (a boat without the inside of ocean.js's, as in the tests)
  let meTier = -1, thudCd = 0, lastTouch = null;
  function addSolidSource(fn) { if (typeof fn === 'function') solids.push(fn); }   // fn() -> [{ id, name, x, z, h, z0, z1, half(z) }]
  function readMe() {
    const k = boat.debug && boat.debug.model && boat.debug.model.geom ? boat.debug.model.geom.tier | 0 : myTier();
    if (k !== meTier) { meTier = k; const data = new Float32Array(HULL_MASK_N * 4), z = hullMaskProfile(k, data); me.half = halfOf({ z0: z.z0, z1: z.z1, data }, HULL_MASK_N); me.z0 = z.z0; me.z1 = z.z1; me.cz = k ? (z.z0 + z.z1) / 2 : 0; }
    me.ama = boat.tune ? boat.tune.ama || 0 : 0; me.x = boat.position.x; me.z = boat.position.z; me.h = boat.heading;
  }
  /** Meet one shape (it must be in `shape` or be a circle o): returns the closing speed, or -1 when they do not touch. */
  function meet(o, give, push, dt) {
    const T = touch(me, o); if (!T) return -1;
    const st = boat.debug ? boat.debug.st : noSt; mv.v = boat.speed; mv.lee = st.lee; mv.yaw = st.yawRate;
    if (boat.debug) st.fend = TOUCH.fend;
    const A = answer(me, mv, T, ov, give, dt, st.helm || 0);
    if (A.closing > 0.3) WATER.squeeze(o, T.px, T.pz, T.nx, T.nz, A.closing);
    boat.speed = mv.v; st.lee = mv.lee; st.yawRate = mv.yaw;
    const p = boat.position, fx = Math.sin(me.h), fz = Math.cos(me.h);   // never pushed onto the ground
    let clear = true;
    if (world && world.groundAt) for (const u of [me.z0 * 0.8, me.z1 * 0.8]) { const x = p.x + fx * u, z = p.z + fz * u, g = world.groundAt(x + A.dx, z + A.dz); if (g > -0.7 && g > world.groundAt(x, z)) clear = false; }
    if (clear) { p.x += A.dx; p.z += A.dz; me.x = p.x; me.z = p.z; }
    if (push && give > 0) push(A.ox, A.oz);
    if (A.closing > 0.25 && A.closing < BUMP_MIN && thudCd <= 0) { thudCd = 0.8; try { sfx.hit(clamp(A.closing * 0.07, 0.03, 0.12)); } catch (e) { /* sound is a nicety */ } }   // a soft knock of planks
    return A.closing;
  }
  function boatTouch(dt, id, name, give, push) {
    const sp = Math.abs(boat.speed), closing = meet(shape, give, push, dt); if (closing < 0) return;
    lastTouch = { id, closing, t: clock };
    // light damage, by how hard they met: only when she was the one under way, and never twice for one touch
    if (closing >= BUMP_MIN && sp >= BUMP_MIN && !cool.has(id)) { cool.set(id, BOAT_COOLDOWN); const h = boatHit(closing); if (h) hit(h, 'boat', name || 'another boat'); }
  }
  function hullTick(dt) {
    if (thudCd > 0) thudCd -= dt;
    const list = ocean && ocean.hulls ? ocean.hulls.list : null;
    const pup = boat.puppet; if (!(dt > 0) || state.paused || (pup && !pup.towed) || mode() === 'guest' || (boat.moor && boat.moor.on)) return;
    readMe(); const st = boat.debug ? boat.debug.st : noSt, was = pup ? { x: boat.position.x, z: boat.position.z, v: boat.speed, yaw: st.yawRate } : null;
    if (list) for (let i = 0; i < list.length; i++) {
      const h = list[i], ob = h.object;
      if (!h.on || h.noBow || h.solid === false || !ob || ob === boat.group || (pup && pup.towed === h)) continue;
      const e = ob.matrixWorld.elements, x = ob.parent && ob.parent.type !== 'Scene' ? e[12] : ob.position.x, z = ob.parent && ob.parent.type !== 'Scene' ? e[14] : ob.position.z;
      let q = seen.get(h); if (!q) seen.set(h, q = { x, z, vx: 0, vz: 0, half: null, P: null, id: 'hull-' + (++hullN) });
      const vx = (x - q.x) / dt, vz = (z - q.z) / dt, ok = Math.hypot(vx, vz) < 15;   // (a jump: she was placed, or the origin moved)
      q.vx = ok ? q.vx + (vx - q.vx) * 0.3 : 0; q.vz = ok ? q.vz + (vz - q.vz) * 0.3 : 0; q.x = x; q.z = z;
      if (Math.abs(x - me.x) > 90 || Math.abs(z - me.z) > 90) continue;
      const Q = h.profile || h._p || profileOf(h.tier); if (q.P !== Q) { q.P = Q; q.half = halfOf(Q, HULL_MASK_N); }
      shape.x = x; shape.z = z; shape.h = Math.atan2(e[8], e[10]); shape.z0 = Q.z0; shape.z1 = Q.z1; shape.half = q.half;
      ov.x = q.vx; ov.z = q.vz;
      boatTouch(dt, q.id, h.name, h.push ? weight(me) / (weight(me) + weight(Q)) : 0, h.push);
    }
    ov.x = ov.z = 0;
    for (const src of solids) for (const o of src() || []) {
      if (Math.abs(o.x - me.x) > 90 || Math.abs(o.z - me.z) > 90) continue;
      shape.x = o.x; shape.z = o.z; shape.h = o.h; shape.z0 = o.z0; shape.z1 = o.z1; shape.half = o.half;
      boatTouch(dt, o.id, o.name, 0, null);
    }
    if (was) { pup.x += boat.position.x - was.x; pup.z += boat.position.z - was.z; pup.h += (st.yawRate - was.yaw) * dt; pup.spd += boat.speed - was.v; }   // on the harbour tow (tow.js) she is moved by her puppet: what a touch did to her goes into it
  }
  const weight = (S) => (S.z1 - S.z0) ** 3;   // a boat's weight goes as her length cubed
  const tierShapes = new Map(), circle = { x: 0, z: 0, r: 0, half: null }; let hullN = 0;
  const profileOf = (k) => { let Q = tierShapes.get(k); if (!Q) { const data = new Float32Array(HULL_MASK_N * 4), z = hullMaskProfile(k, data); tierShapes.set(k, Q = { z0: z.z0, z1: z.z1, data }); } return Q; };

  // ───────── moving obstacles (Phase 13 task 2.2): icebergs and floes ─────────
  const obsCool = new Map();
  let lastObstacle = null;
  function obstacleTick(dt) {
    for (const [k, v] of obsCool) { if (v - dt <= 0) obsCool.delete(k); else obsCool.set(k, v - dt); }
    if (!OBSTACLE_SOURCES.size || boat.puppet || !(dt > 0) || state.paused) return;
    readMe();
    for (const src of OBSTACLE_SOURCES) for (const o of src() || []) {
      ov.x = o.vx || 0; ov.z = o.vz || 0; circle.x = o.x; circle.z = o.z; circle.r = o.r || 5;
      const closing = meet(circle, 0, null, dt); if (closing < 0) continue;   // she stops against it, turned by where it took her, and slides along
      lastObstacle = { id: o.id, closing, t: clock };
      if (closing >= BUMP_MIN && mode() !== 'guest' && !obsCool.has(o.id)) {
        obsCool.set(o.id, BOAT_COOLDOWN);
        const g = groundHit(closing, 'reef');
        if (g) hit(g, 'reef', o.name || 'the ice', typeof o.text === 'function' ? o.text(g) : `You hit ${o.name || 'the ice'} at ${g.knots} ${g.knots === 1 ? 'knot' : 'knots'}. ${g.holes ? 'The hull is scraped and taking a little water.' : 'The hull is scuffed.'}`);
      }
    }
  }

  // ───────── kits and shops ─────────
  function buyKit(id, n = 1) {
    const K = KITS[id]; if (!K) return { ok: false, reason: 'The chandlery has no such thing.' };
    if (!Number.isInteger(n) || n < 1) return { ok: false, reason: 'Choose a whole number of kits, one or more.' };
    const have = save().kits[id];
    if (have + n > KIT_CAP) return { ok: false, reason: have >= KIT_CAP ? `You already carry ${KIT_CAP} of those, the most the locker holds.` : `The locker holds ${KIT_CAP} of each kind and you have ${have}. There is room for ${KIT_CAP - have} more.` };
    const cost = K.price * n;
    if (state.g.money < cost) return { ok: false, reason: `Not enough money: ${n > 1 ? `${n} of those cost` : 'it costs'} ${cost} coins and you have ${state.g.money}.` };
    state.g.money -= cost; state.emit('money', state.g.money);
    save().kits[id] = have + n; state.emit('change'); state.save && state.save();
    return { ok: true, text: `Bought ${n > 1 ? n + ' ' : 'a '}${K.short}${n > 1 ? ' kits' : ' kit'}. You have ${save().kits[id]}.` };
  }
  function chandleryHtml(kind = 'town', ui = {}) {
    if (kind === 'market') {   // the market's own row classes, so it lays out like the Charts tab
      return `<p class="twm-hint top">The chandler's shelf: kits for the knocks a boat takes at sea. Press Shift+Q on deck to fit one (about ${Math.round(MEND_SECONDS)} seconds) and hold Q to work the bilge pump. The shipwright does a full repair for coins, and the shipyard's own wear kits take wear off the hull and sails.</p><div class="twm-rows">`
        + KIT_IDS.map((id) => { const K = KITS[id], can = state.g.money >= K.price;
          return `<div class="twm-row">${toolPic('kit')}<div class="twm-name"><b>${esc(K.name)}</b><span>${esc(K.text)} You have ${save().kits[id]}.</span></div><div class="twm-val${can ? '' : ' dim'}">${K.price}<small> coins</small></div><button class="${can ? 'go' : ''}" data-act="dmgkit" data-kit="${id}" data-key="dk-${id}">Buy</button></div>`; }).join('') + '</div>';
    }
    const rows = KIT_IDS.map((id) => { const K = KITS[id], have = save().kits[id];
      return chandRow({ name: K.name, text: K.text, have: `You have ${have}`, price: K.price, money: state.g.money, key: `dk-${id}`, data: { act: 'dmgkit', kit: id }, off: have >= KIT_CAP }, ui); }).join('');
    return `<section class="twd-shop"><h3>Repair kits</h3><p class="q">For knocks at sea. Press Shift+Q on deck to fit one (about ${Math.round(MEND_SECONDS)} seconds), and hold Q to work the bilge pump. The shipwright does a full repair for coins, and the shipyard's own wear kits take wear off the hull and sails.</p><table>${rows}</table></section>`;
  }
  function chandleryAct(a, d) {
    if (a !== 'dmgkit') return undefined;
    const r = buyKit(d.kit, 1); return r.ok ? { note: r.text } : { note: r.reason, bad: true };
  }
  if (market && market.addTab) market.addTab({ id: 'boatstores', label: 'Kits', render: () => chandleryHtml('market'), act: chandleryAct });

  // ───────── the short action at sea ─────────
  let mendT = 0, mendId = null, pumping = false, pumpReq = 0;
  function whyNot(v, id) {
    if (!v.hull && !v.sail && !v.fray && !v.holes) return 'Nothing to mend: the hull, sails and sheets are sound.';
    if (!id) return `You have no kit for that. ${v.hull || v.holes ? 'A hull patch kit' : v.sail ? 'Sail palm and twine' : 'Rope and twine'} from the chandlery would do it.`;
    return '';
  }
  /** Start fitting a kit (id, or the one for the worst thing she has). Returns { ok, text | reason }. */
  function mend(id = null) {
    if (mendT > 0) return { ok: false, reason: 'You are already working on her.' };
    const v = view(), pick = pickKit(kits, { holes: v.holes, fray: v.fray }, { hull: v.hull, sail: v.sail });
    id = id || pick.id;
    const why = whyNot(v, id); if (why) { say(why, clock); return { ok: false, reason: why }; }
    if ((kits[id] | 0) <= 0) { const r = `You have no ${KITS[id].short} kit.`; say(r, clock); return { ok: false, reason: r }; }
    if (!aboard()) { const r = 'Get aboard to work on her.'; return { ok: false, reason: r }; }
    mendT = MEND_SECONDS; mendId = id; say(`Fitting the ${KITS[id].short}.`, clock);
    return { ok: true, text: `Fitting the ${KITS[id].short}.` };
  }
  function finishMend() {
    const id = mendId; mendId = null; if (!id || (kits[id] | 0) <= 0) return;
    if (mode() === 'guest') {   // the host's boat: spend my kit, ask the host to fit it
      const v = view(); if (!useKit(id, { holes: v.holes, fray: v.fray }, { hull: v.hull, sail: v.sail })) { say(whyNot(v, null) || 'That needs no mending now.', clock); return; }
      if (!net.request('dmg', { a: 'kit', kit: id })) return;   // refused (net.js says why): the kit stays in your bag
      save().kits[id]--; say(`You fitted the ${KITS[id].short} to the host's boat.`, clock); return;
    }
    const t = myTier(), w = yard.wear(t), r = recOf(t), res = useKit(id, r, { hull: w.hull, sail: w.sail });
    if (!res) { say('That needs no mending now.', clock); return; }
    save().kits[id]--;
    applyKit(t, id, res);
    state.save && state.save();
  }
  function applyKit(t, id, res) {   // set the shipyard's wear to the new values (wear only grows through addWear, so write the record)
    const w = yard.record.fleet[t].wear; w.hull = res.hull; w.sail = res.sail;
    Object.assign(recOf(t), res.rec);
    const K = KITS[id];
    say(K.part === 'hull' ? 'Hull patched. The leak has stopped.' : K.part === 'sail' ? 'Sails mended with palm and twine.' : 'Sheets whipped and sound again.', clock);
    state.emit('change');
  }
  const pump = (on) => { pumping = !!on; };

  // host side of a guest's help
  const lastAsk = new Map();
  if (net && net.onRequest) net.onRequest((peer, req) => {
    if (mode() !== 'host' || !req || req.k !== 'dmg') return;
    const now = clock, who = (net.peers().find((p) => p.peer === peer) || {}).name || 'A friend';
    if (req.a === 'pump') { if ((lastAsk.get(peer + 'p') ?? -9) > now - 0.2) return; lastAsk.set(peer + 'p', now); const r = recOf(myTier()); r.water = clamp(r.water - PUMP_RATE * 0.3, 0, 100); return; }
    if (req.a === 'kit' && KITS[req.kit]) {
      if ((lastAsk.get(peer + 'k') ?? -9) > now - 1) return; lastAsk.set(peer + 'k', now);
      const t = myTier(), w = yard.wear(t), r = recOf(t), res = useKit(req.kit, r, { hull: w.hull, sail: w.sail }); if (!res) return;
      applyKit(t, req.kit, res); say(`${String(who).slice(0, 16)} fitted the ${KITS[req.kit].short}.`, clock);
    }
  });

  // the shipwright's full repair clears the leak, the water and the sheet
  repairHooks.push((tier, parts) => {
    const r = recOf(tier);
    if (parts.includes('hull')) { r.holes = 0; r.water = 0; }
    if (parts.includes('sail')) r.fray = 0;
    state.emit('change');
  });

  // ───────── keys ─────────
  const typing = (e) => { const el = e.target; return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable); };
  window.addEventListener('keydown', (e) => {
    if (!isAction(e, 'pump') || e.ctrlKey || e.metaKey || e.altKey || typing(e) || uiOpen() || state.paused || !aboard()) return;
    if (e.shiftKey) { if (!e.repeat) mend(); } else pumping = true;
  });
  window.addEventListener('keyup', (e) => { if (isAction(e, 'pump')) pumping = false; });
  window.addEventListener('blur', () => { pumping = false; });

  // ───────── the readout: only while there is something wrong ─────────
  const css = document.createElement('style');
  css.textContent = `.twm-tabs{flex-wrap:wrap;row-gap:4px}.twm-tabs button{white-space:nowrap}   /* a dozen market tabs no longer push the panel sideways */
    .twd-hud{position:fixed;left:16px;top:164px;z-index:20;max-width:340px;padding:.55em .8em;border-radius:.6em;background:rgba(12,30,46,.78);color:#e6f2fb;
    font:13px/1.35 system-ui,sans-serif;pointer-events:none;box-shadow:0 2px 10px rgba(0,0,0,.3)}.twd-hud[hidden]{display:none}.twd-hud b{color:#ffd9a0;font-weight:600}
    .twd-hud .twd-k{opacity:.75;font-size:12px;margin-top:.25em}.twd-hud .bar{display:block;height:6px;border-radius:3px;background:rgba(255,255,255,.18);margin-top:.35em;overflow:hidden}
    .twd-hud .bar i{display:block;height:100%;background:#7fd0ff}.twd-hud .bar.mend i{background:#9cf0b4}`;
  document.head.appendChild(css);
  const hud = document.createElement('div'); hud.className = 'twd-hud'; hud.hidden = true; hud.setAttribute('role', 'status'); document.body.appendChild(hud);
  let hudKey = '';
  const level = (n) => (n >= 70 ? 'badly worn' : n >= 45 ? 'worn' : n >= 20 ? 'scraped' : 'scuffed');
  function updateHud(v) {
    const bits = [];
    if (v.hull >= 5) bits.push(`Hull ${level(v.hull)}${v.holes ? ', leaking' : ''}`); else if (v.holes) bits.push('Hull leaking');
    if (v.sail >= 5) bits.push(`Sails ${v.sail >= 45 ? 'torn' : v.sail >= 20 ? 'chafed' : 'frayed at the edges'}`);
    if (v.fray >= 10) bits.push('Sheet frayed');
    if (v.water >= 3) bits.push(`Bilge ${Math.round(v.water)}%`);
    const key = JSON.stringify([bits, mendT > 0 ? Math.round(mendT * 10) : 0, pumping, KIT_IDS.map((k) => kits[k]), mendId]);
    if (key === hudKey) return; hudKey = key;
    if (!bits.length && mendT <= 0) { hud.hidden = true; return; }
    const have = KIT_IDS.map((k) => `${KITS[k].short} ${kits[k]}`).join(', ');
    hud.innerHTML = `<b>${esc(v.host ? 'Host boat' : 'Boat')}:</b> ${esc(bits.join(' · '))}
      ${mendT > 0 ? `<span class="bar mend"><i style="width:${Math.round(100 * (1 - mendT / MEND_SECONDS))}%"></i></span>` : v.water >= 3 ? `<span class="bar"><i style="width:${Math.round(v.water)}%"></i></span>` : ''}
      <div class="twd-k">Hold Q to pump · Shift+Q to mend · Kits: ${esc(have)}</div>`;
    hud.hidden = false;
  }

  // ───────── how it looks: scuffs on the hull, chafe and a tear in the sails ─────────
  const decals = new THREE.Group(); decals.name = 'damage-decals'; decals.userData.twDmg = true; group.add(decals);
  const ray = new THREE.Raycaster(), inv = new THREE.Matrix4(), o = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3(), p = new THREE.Vector3();
  const texCache = new Map();
  function scuffTexture(seed) {
    if (texCache.has(seed)) return texCache.get(seed);
    const R = seeded(seed * 7 + 3), c = document.createElement('canvas'); c.width = 256; c.height = 112; const g = c.getContext('2d');
    g.lineCap = 'round';
    // a bruised patch of bare wood where the paint came off, then long pale scratches and a few dark ones
    const blob = g.createRadialGradient(128, 56, 4, 128, 56, 70); blob.addColorStop(0, 'rgba(176,138,92,.7)'); blob.addColorStop(0.55, 'rgba(150,118,80,.32)'); blob.addColorStop(1, 'rgba(120,92,62,0)');
    g.fillStyle = blob; g.beginPath(); g.ellipse(128, 56, 118, 40 + R() * 8, (R() - 0.5) * 0.2, 0, 7); g.fill();
    for (let i = 0; i < 16; i++) {
      const x = 20 + R() * 216, y = 22 + R() * 68, L = 30 + R() * 90, a = (R() - 0.5) * 0.35, light = i % 3 !== 0;
      g.strokeStyle = light ? `rgba(244,236,214,${0.5 + R() * 0.4})` : `rgba(48,36,26,${0.35 + R() * 0.3})`; g.lineWidth = 1 + R() * 2.4;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; texCache.set(seed, t); return t;
  }
  const decalCount = (hull) => (hull < 3 ? 0 : hull < 18 ? 1 : hull < 35 ? 2 : hull < 55 ? 3 : 4);
  let decalKey = '', marking = null;
  // the marks are found one a frame (a step), and take the old ones' place together when the last is found
  function* buildDecals(v) {
    const found = [], show = () => { while (decals.children.length) { const m = decals.children.pop(); m.geometry.dispose(); m.material.dispose(); } for (const m of found) decals.add(m); };
    const cnt = decalCount(v.hull); if (!cnt) return show();
    const T = TIERS[v.tier] || TIERS[0], R = seeded(v.tier * 31 + 11), meshes = [];
    group.updateMatrixWorld(true); inv.copy(group.matrixWorld).invert();
    group.traverse((m) => { if (m.isMesh && m.visible && !m.userData.twDmg && !(m.isSkinnedMesh && m.name === 'character') && !(m.geometry.attributes && m.geometry.attributes.aSail) && m.parent !== decals) meshes.push(m); });
    // (not the people aboard: a scuff is on her side, and the captain alone was half of what the rays were tried against)
    const cast = acrossCaster(meshes, inv);
    const side0 = R() < 0.5 ? 1 : -1, small = !!(T.tune && T.tune.ground), K = clamp((T.loa || 9) / 9, 0.55, 1.8);   // the small boats sit low: marks go nearer the waterline
    for (let i = 0; i < cnt; i++) {
      yield; group.updateMatrixWorld(true); inv.copy(group.matrixWorld).invert();   // (the first ray in a step of its own too: finding what it can meet took 7 ms)
      const side = i % 2 ? -side0 : side0;
      let h = null;
      for (let tryN = 0; tryN < 4 && !h; tryN++) {   // a ray can miss at one spot (a cabin step, the bow tuck): move a little
        const z = (i === 0 ? T.bow * (0.45 + 0.2 * R()) : (T.bow * 0.7 - (T.bow + T.stern) * (0.2 + 0.7 * R()))) * (1 - 0.1 * tryN), y = (small ? 0.14 + 0.1 * R() : 0.42 + 0.2 * R()) * (K > 1 ? 1 + (K - 1) * 0.35 : 1) * (1 - 0.12 * tryN);
        o.set(side * 12, y, z).applyMatrix4(group.matrixWorld); d.set(-side, 0, 0).transformDirection(group.matrixWorld);
        ray.set(o, d); ray.far = 24;
        const q = cast(ray, y, z); if (q && q.face) h = q;
      }
      if (!h) continue;
      p.copy(h.point).applyMatrix4(inv); n.copy(h.face.normal).transformDirection(h.object.matrixWorld).transformDirection(inv);
      if (n.dot(d.set(-side, 0, 0)) > 0) n.negate();
      const sz = (1.1 + 0.6 * R()) * K * (small ? 0.75 : 1), mat = new THREE.MeshLambertMaterial({ map: scuffTexture(1 + ((i + v.tier) % 5)), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: clamp(0.55 + v.hull / 160, 0.6, 1) });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz * 0.44), mat); mesh.userData.twDmg = true; mesh.renderOrder = 3;
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); mesh.rotateZ((R() - 0.5) * 0.5);
      mesh.position.copy(p).addScaledVector(n, 0.018); found.push(mesh);
    }
    show();
  }
  // sails: chafe and a tear painted in the cloth's own shader (the cloth is re-shaped every frame, so a painted mark moves with it)
  const DMG_GLSL = `
    uniform vec4 uTwDmg;
    float twDmgH(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
    float twDmgN(vec2 q) { vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(twDmgH(i), twDmgH(i + vec2(1.0, 0.0)), f.x), mix(twDmgH(i + vec2(0.0, 1.0)), twDmgH(i + vec2(1.0, 1.0)), f.x), f.y); }`;
  const DMG_FRAG = `
    if (uTwDmg.x > 0.0) {   // chafe: grubby, browned cloth along the foot and the leech, with a grey bloom of mildew in the belly
      float cn = twDmgN(vSail * vec2(11.0, 7.0)) * 0.6 + twDmgN(vSail * vec2(38.0, 24.0)) * 0.4;
      float ch = uTwDmg.x * (smoothstep(0.38, 0.0, vSail.x) * 0.9 + smoothstep(0.62, 1.0, vSail.y) * 0.75 + 0.2);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.42, 0.31), clamp(ch * (0.35 + cn * 0.9), 0.0, 0.62));
    }
    if (uTwDmg.y > 0.0) {   // a tear: a ragged slit that opens from the leech, with a frayed, darkened edge
      vec2 a = vec2(0.30, 0.98), b = vec2(0.46, 0.62 - 0.16 * uTwDmg.y), pa = (vSail - a) * vec2(2.4, 1.0), ba = (b - a) * vec2(2.4, 1.0);
      float th = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0), td = length(pa - ba * th) + (twDmgN(vSail * 60.0) - 0.5) * 0.012;
      float w = (0.006 + 0.016 * uTwDmg.y) * (1.0 - 0.7 * th);
      if (td < w) discard;
      diffuseColor.rgb *= 1.0 - 0.55 * smoothstep(w * 3.2, w, td);
    }
    diffuseColor.rgb *= 0.55;`;
  // Weathering (z: the sail wear, 0..1), the cloth's own age as the hull has its patina: the cloth yellows and greys a little
  // in blotches, the seams take the dirt and show from further off, and at high wear patches of newer cloth are sewn on.
  const WEATHER_FRAG = `
    if (uTwDmg.z > 0.0) {
      float wz = uTwDmg.z, wn = twDmgN(vSail * vec2(5.0, 3.0)) * 0.65 + twDmgN(vSail * vec2(17.0, 13.0)) * 0.35;
      vec3 wOld = diffuseColor.rgb * vec3(0.93, 0.89, 0.78);
      diffuseColor.rgb = mix(diffuseColor.rgb, wOld, clamp(wz * (0.45 + 0.7 * wn), 0.0, 0.8));
      float wsw = 0.012 + 0.03 * wz, wsd = abs(fract(vSail.x * uSeamN + 0.5) - 0.5) / uSeamN;   // the seams, wider and dirtier with wear
      diffuseColor.rgb *= 1.0 - 0.16 * wz * (1.0 - smoothstep(wsw * 0.25, wsw * 0.25 + twAa, wsd)) * (0.6 + 0.4 * wn);
      if (wz > 0.4) {   // patches: one cell in a few of the panels, a cleaner cloth inside a stitched border
        vec2 wc = vec2(floor(vSail.x * uSeamN), floor(vSail.y * 4.0)), wf = vec2(fract(vSail.x * uSeamN), fract(vSail.y * 4.0));
        float wh = twDmgH(wc + 17.0), wq = step(wh, (wz - 0.4) * 0.8) * step(0.5, wc.x) * step(wc.x, uSeamN - 1.5);
        vec2 wl = vec2(0.18 + 0.2 * twDmgH(wc + 3.0), 0.15 + 0.2 * twDmgH(wc + 5.0)), wu = wl + vec2(0.45, 0.4);
        vec2 wa = vec2(fwidth(wf.x), fwidth(wf.y));
        float win = smoothstep(wl.x - wa.x, wl.x, wf.x) * smoothstep(wu.x + wa.x, wu.x, wf.x) * smoothstep(wl.y - wa.y, wl.y, wf.y) * smoothstep(wu.y + wa.y, wu.y, wf.y);
        float wedge = win * (1.0 - smoothstep(0.035, 0.035 + 2.0 * max(wa.x, wa.y), min(min(wf.x - wl.x, wu.x - wf.x), min(wf.y - wl.y, wu.y - wf.y))));
        diffuseColor.rgb = mix(diffuseColor.rgb, twCloth * vec3(1.06, 1.06, 1.03) * 0.55, wq * win);
        diffuseColor.rgb *= 1.0 - 0.4 * wq * wedge;
      }
    }`;
  const sailMats = new Set();
  function patchSail(mesh) {
    const m = mesh.material; if (!m || m.userData.twDmgPatched) return;
    const old = m.onBeforeCompile, U = { value: new THREE.Vector4(0, 0, 0, 0) };
    const ck = m.customProgramCacheKey; m.customProgramCacheKey = function () { return (ck ? ck.call(this) : this.type) + '|dmg'; };   // the cloth shader was cached under one key: ours must not reuse it
    m.userData.twDmgPatched = true; m.userData.twDmgU = U; sailMats.add(m);
    m.onBeforeCompile = function (sh, r) {
      old.call(this, sh, r);
      if (!sh.fragmentShader.includes('diffuseColor.rgb *= 0.55;')) return;   // not the cloth shader this file knows: leave it alone
      sh.uniforms.uTwDmg = U;
      const glow = sh.fragmentShader.includes('uSailGlow') ? '\n    totalEmissiveRadiance = diffuseColor.rgb * uSailGlow / 0.55;' : '';   // (the self-light follows the worn cloth)
      const weather = sh.fragmentShader.includes('uSeamN') && sh.fragmentShader.includes('twCloth') ? WEATHER_FRAG : '';
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${DMG_GLSL}`).replace('diffuseColor.rgb *= 0.55;', DMG_FRAG + weather + glow);
    };
    m.needsUpdate = true;
  }
  let scanT = 0, sailKey = '';
  function scanSails() {
    const live = new Set();
    group.traverse((m) => { if (m.isMesh && m.geometry && m.geometry.attributes && m.geometry.attributes.aSail) { patchSail(m); live.add(m.material); } });
    for (const m of [...sailMats]) if (!live.has(m)) sailMats.delete(m);   // the cloth of boats no longer drawn
  }
  function setSailLook(v) {
    // chafe from 5 wear, a tear from 30, opening to 70; the sails of a boat with no sail damage have both at 0 and draw as built
    const chafe = clamp((v.sail - 4) / 60, 0, 1), tear = v.sail >= 30 ? clamp((v.sail - 24) / 46, 0.15, 1) : 0, age = clamp(v.sail / 100, 0, 1), key = `${chafe.toFixed(2)}|${tear.toFixed(2)}|${age.toFixed(2)}`;
    if (key === sailKey && !sailMats.size) return;
    sailKey = key;
    for (const m of sailMats) m.userData.twDmgU.value.set(chafe, tear, age, 0);
  }

  // ───────── per frame ─────────
  let pubKey = '', pumpSnd = 0;
  function update(dt, t) {
    clock = t ?? clock + dt;
    save();
    const m = mode(), v = view();
    setHullWear(group, v.hull / 100);   // the hull's paint wears with her (patina.js)
    if (state.paused || uiOpen()) pumping = false;
    if (m !== 'guest' && !boat.puppet) {
      const r = recOf(v.tier), was = r.water;
      const pumped = pumping && aboard() && !state.paused;
      if (pumped && r.water > 0) { pumpSnd -= dt; if (pumpSnd <= 0) { pumpSnd = 0.5; try { sfx.pump(); } catch (e) { /* sound is a nicety */ } } } else pumpSnd = 0;
      const nr = bilgeStep(r, dt, v.hull, pumped);
      r.water = nr.water; r.holes = nr.holes;
      for (const [lim, text] of [[75, 'The bilge is nearly full and she sails heavy. Hold Q to pump, or patch the hull.'], [40, 'The bilge is filling. Hold Q to pump.']]) if (was < lim && r.water >= lim) { say(text, clock); break; }
      if (was >= 3 && r.water < 3 && pumped) say('The bilge is dry.', clock);
    } else if (m === 'guest' && pumping && aboard() && !state.paused) {
      pumpReq -= dt; if (pumpReq <= 0) { pumpReq = 0.3; net.request('dmg', { a: 'pump' }); try { sfx.pump(); } catch (e) { /* sound is a nicety */ } }
    }
    if (mendT > 0) {
      if (!aboard() || state.paused) { mendT = 0; mendId = null; } else { mendT -= dt; if (mendT <= 0) { mendT = 0; finishMend(); } }
    }
    boatTick(dt);
    hullTick(dt);
    obstacleTick(dt);
    // the host tells guests what the boat looks like
    if (m === 'host' && sharedW) {
      const vv = view(), a = [Math.round(vv.hull), Math.round(vv.sail), Math.round(vv.water), Math.round(vv.fray), vv.holes, vv.tier], key = a.join(',');
      if (key !== pubKey) { pubKey = key; sharedW.dmg = a; }
    } else if (sharedW && sharedW.dmg && m !== 'host') { delete sharedW.dmg; pubKey = ''; }
    // looks
    scanT -= dt; if (scanT <= 0) { scanT = 0.8; scanSails(); sailKey = ''; }
    const key = `${v.tier}|${decalCount(v.hull)}|${group.children.length}`;
    if (key !== decalKey) { decalKey = key; marking = buildDecals(v); }
    if (marking && marking.next().done) marking = null;
    setSailLook(v);
    updateHud(v);
  }
  const api = {
    update, view, hit, mend, pump, buyKit, chandleryHtml, chandleryAct, addBoatSource, addSolidSource, addObstacleSource, get lastTouch() { return lastTouch; },
    /** The prewarm (performance package E): fit the worn-cloth shader to her sails now, as the first update would, and return her
     *  group, so the loading card can link the sails' program (key '|dmg') instead of the first frame of play. */
    warm() { scanSails(); return group; },
    get kits() { return kits; }, get mending() { return mendT > 0; }, get lastHit() { return lastHit; }, get lastObstacle() { return lastObstacle; },
    debug: { get clearance() { return lastClear; }, get decals() { return decals.children.length; }, get sailMats() { return sailMats.size; }, hud, rebuild() { decalKey = ''; sailKey = ''; scanT = 0; }, reset() { touchCool = 0; warnCool = 0; }, get pumping() { return pumping; } },
  };
  return api;
}

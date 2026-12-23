// Tidewright guides (Phase 4, agent N): animals that remember you, and animals that lead you to secret places.
//
//   createGuides({ scene, world, state, player, boat, camera, discoveries? }) -> guides
//     guides.memory            { trust(id), seen(id, dist, dt), list(), onFollow } -> pass to createCritters({ memory })
//     guides.attach(critters)  after createCritters: puts the named friends at their homes and lets Pip lead
//     guides.update(dt, t, focus, mode)   once per frame (focus: the boat at the helm, else the player)
//     guides.collide(p, r)     pushes a diver out of the secret places' rock (chain into world.reefCollide)
//     guides.solidAt(x, y, z)  for the camera boom (chain into cam.solidAt)
//     guides.places            [{ id, name, x, z, kind, note, found }] (also pushed into discoveries.places for the journal)
//     guides.force(trailId)    tests: start a trail here and now; guides.trails: status of every trail; guides.stats
//
// Memory: named animals with a home (Bruno the grouper and Inka the octopus on the home reef, Pip the batfish at the
// wreck field). Every in-game day you visit, they trust you more: they come further to meet you, follow longer, let
// you closer (Inka stops inking and reaches out an arm). Saved compactly in state.g.friends: id -> [visits, trust x1000,
// last day, today's bonus x1000].
//
// Trails: five secret places, each reached only by following one animal that turns up under its own conditions:
//   turtle   by day on the home reef       -> the turtle grotto, a hollow under a rock dome where turtles sleep
//   dolphin  by day near Tangle Isles      -> the dolphin lagoon, a sheltered pool between the islands
//   seabird  afternoons near Gullhaven     -> the hidden beach, a cove under the cliffs with a castaway's chest
//   squid    at night by Lantern Cays      -> the glow pool, a sand bowl that sparkles with living light
//   Pip      once Pip trusts you (wrecks)  -> Pip's hideaway, a cave under a slab with a captain's chest
// The guide meets you, leads at your pace, waits (and says so) when you fall behind, gives up if you leave it, and
// circles the place when you get there: a discovery toast, a map landmark and a journal place.
// Places are sited from the live seabed (world.groundAt), a step at a time, when you first come near their island.
import { SEA as TIDE } from './sealevel.js';   // the tide: TIDE.y, the level of the sea now
import * as THREE from 'three';
import { SHARED } from './shared.js';
import { ISLANDS } from './atlas.js';
import { WRECKS } from './zones.js';
import { frameBudget } from './lod.js';
import { meshSDF, pushOut, fbm3, sdEllipsoid, sdCapsule, sdBox, smin, ssub, rockMaterial } from './poi-sdf.js';
import * as P from './poi-props.js';
import { followPose, POSE, poseGroup } from './swimpose.js';   // drawn pose under per-species turn and pitch rate caps
import { Body, FishBody, GeoBuilder, critMat, matrixOf as M, colourOf as C, mulberry, specById, hookInteract } from './critters.js';
import { homeHooks } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerpK = (rate, dt) => 1 - Math.exp(-rate * dt);
const wrapA = (a) => a - TAU * Math.round(a / TAU);
const turnTo = (a, target, maxStep) => a + clamp(wrapA(target - a), -maxStep, maxStep);
const ISL = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));

// ---------------------------------------------------------------------------------------------
// 1. Memory: named friends
// ---------------------------------------------------------------------------------------------
export const FRIENDS = [
  { id: 'bruno', kind: 'grouper', name: 'Bruno', what: 'grouper',
    first: 'A big grouper looks you over from beside its rock. It seems curious about you.',
    again: 'The grouper is back by its rock. It comes a little closer than last time.',
    named: 'You start calling the grouper Bruno. It seems to know you now.',
    friend: 'Bruno swims out to meet you. He trusts you more each day.' },
  { id: 'inka', kind: 'octopus', name: 'Inka', what: 'octopus',
    first: 'An octopus watches you from its den, its skin the colour of the rock.',
    again: 'The octopus is home. It does not hide as fast as last time.',
    named: 'You start calling the octopus Inka. She stays out when you come close now.',
    friend: 'Inka turns pale and curious when she sees you. Hover close and she may reach out.' },
  { id: 'pip', kind: 'batfish', name: 'Pip', what: 'batfish',
    first: 'A batfish drifts out from the wreck to have a look at you.',
    again: 'The batfish from the wreck is back, and tags along a little longer.',
    named: 'You start calling the batfish Pip. It knows you now.',
    friend: 'Pip comes to meet you. Pip seems to want to show you something.' },
];
const FR = Object.fromEntries(FRIENDS.map((f) => [f.id, f]));

export function createMemory(state, say) {
  const now = { t: 0 };
  const store = () => { if (!state) return {}; if (!state.g.friends || typeof state.g.friends !== 'object') state.g.friends = {}; return state.g.friends; };
  const rec = (id) => { const s = store(); let r = s[id]; if (!Array.isArray(r) || r.length < 4) r = s[id] = [0, 0, 0, 0]; return r; };
  const day = () => (state && state.g.day) || 1;
  const saidAt = {}, acc = {};
  const mem = {
    trust(id) { const s = store()[id]; return Array.isArray(s) ? clamp(s[1] / 1000, 0, 1) : 0; },
    visits(id) { const s = store()[id]; return Array.isArray(s) ? s[0] : 0; },
    /** The diver is near a friend: a new day counts as a visit (trust rises); time spent together adds a little more. */
    seen(id, dist, dt) {
      if (dist > 8) return;
      const r = rec(id), d = day();
      if (r[2] !== d) {
        let tr = r[1] / 1000;
        const gap = r[2] ? d - r[2] : 0;
        if (gap > 5) tr *= Math.pow(0.93, gap - 5);   // a long absence: it is a little warier again
        r[0]++; tr += (1 - tr) * 0.22; r[1] = Math.round(tr * 1000); r[2] = d; r[3] = 0;
        const f = FR[id];
        if (f) say(r[0] === 1 ? f.first : r[0] === 3 ? f.named : r[0] >= 4 ? f.friend : f.again);
        if (state && state.emit) state.emit('friend', id, r[0]);
      } else if (r[3] < 60) {   // time together: +0.001 for every quarter second, up to +0.06 a day
        acc[id] = (acc[id] || 0) + 4 * dt;
        if (acc[id] >= 1) { const n = Math.min(60 - r[3], Math.floor(acc[id])); acc[id] -= n; r[3] += n; r[1] = Math.min(1000, r[1] + n); }
      }
    },
    onFollow(id, kind, o) {
      const f = FR[id]; if (!f) return;
      if (now.t - (saidAt[id + kind] ?? -1e9) < 60) return; saidAt[id + kind] = now.t;
      const nm = mem.visits(id) >= 3 ? f.name : `The ${f.what}`;
      if (kind === 'follow') say(`${nm} swims over and tags along beside you.`);
      else say(o.why === 'fast' ? `${nm} cannot keep up and turns back home.` : o.why === 'lost' ? `${nm} lost you and goes home. Come back tomorrow.` : `${nm} has had enough for now and drifts home.`);
    },
    list() { return FRIENDS.map((f) => ({ id: f.id, name: mem.visits(f.id) >= 3 ? f.name : null, what: f.what, visits: mem.visits(f.id), trust: mem.trust(f.id), lastDay: (store()[f.id] || [])[2] || 0 })); },
    _now: now,
  };
  return mem;
}

// ---------------------------------------------------------------------------------------------
// 2. Siting the secret places from the seabed (generators: a little work per frame)
// ---------------------------------------------------------------------------------------------
function* siteGrotto(world) {
  const H = ISL.home;
  for (let ri = 0; ri < 8; ri++) {
    const r = H.r + 70 + ri * 30;
    for (let k = 0; k < 36; k++) {
      const a = 2.4 + k * TAU / 36, x = H.x + Math.sin(a) * r, z = H.z + Math.cos(a) * r, g = world.groundAt(x, z);
      if (g < -14 || g > -9.5) continue;
      if (Math.abs(world.groundAt(x + 5, z) - g) + Math.abs(world.groundAt(x, z + 5) - g) > 2.2) continue;
      if (world.reef && Math.hypot(x - world.reef.x, z - world.reef.z) < 80) continue;
      return { x, z, y: g, a };   // the door faces out to sea (bearing a from the island)
    }
    yield;
  }
  return { x: H.x + 330, z: H.z + 120, y: world.groundAt(H.x + 330, H.z + 120), a: 1.2 };
}
function* siteLagoon(world) {
  const I = ISL.mangrove, R = I.r * 1.25, step = 40;
  let best = null;
  for (let x = I.x - R; x <= I.x + R; x += step) {
    for (let z = I.z - R; z <= I.z + R; z += step) {
      const g = world.groundAt(x, z); if (g > -1.0 || g < -3.6) continue;
      let blocked = 0;
      for (let k = 0; k < 12; k++) {
        const a = k * TAU / 12;
        for (const r of [35, 70, 110]) if (world.groundAt(x + Math.sin(a) * r, z + Math.cos(a) * r) > 0.3) { blocked++; break; }
      }
      const score = blocked - Math.abs(g + 2) * 0.2;
      if (blocked >= 7 && (!best || score > best.score)) best = { x, z, y: g, score, a: 0 };
    }
    yield;
  }
  return best ?? { x: I.x + I.r * 0.9, z: I.z, y: world.groundAt(I.x + I.r * 0.9, I.z), a: 0 };
}
function* siteBeach(world) {
  const I = ISL.cliffs; let best = null;
  for (let k = 0; k < 64; k++) {
    if (k) yield;   // (a bearing a step: up to 150 heights each)
    const b = k * TAU / 64, sx = Math.sin(b), sz = Math.cos(b);
    let shore = -1;
    for (let r = I.r * 0.3; r < I.r * 1.4; r += 8) { if (world.groundAt(I.x + sx * r, I.z + sz * r) < 0) { shore = r; break; } }
    if (shore < 0) continue;
    const ix = I.x + sx * (shore - 12), iz = I.z + sz * (shore - 12), hin = world.groundAt(ix, iz);
    if (hin < 0.2 || hin > 3) continue;   // a low beach, not a cliff foot
    const off = world.groundAt(I.x + sx * (shore + 30), I.z + sz * (shore + 30)); if (off > -1.5) continue;   // a boat can come in
    const tx = sz, tz = -sx;
    let hl = -99, hr = -99;
    for (const d of [30, 45, 60]) { hl = Math.max(hl, world.groundAt(ix + tx * d, iz + tz * d)); hr = Math.max(hr, world.groundAt(ix - tx * d, iz - tz * d)); }
    const score = Math.min(hl, hr);   // cliffs on both sides: a hidden cove
    if (!best || score > best.score) best = { x: I.x + sx * (shore - 7), z: I.z + sz * (shore - 7), score, a: b };
  }
  if (!best) best = { x: I.x + I.r * 0.9, z: I.z, score: 0, a: Math.PI / 2 };
  best.y = world.groundAt(best.x, best.z);
  return best;
}
function* siteGlowpool(world) {
  const I = ISL.cays;
  for (let ri = 0; ri < 8; ri++) {
    const r = I.r * 1.2 + ri * 45;
    for (let k = 0; k < 30; k++) {
      const a = 3.6 + k * TAU / 30, x = I.x + Math.sin(a) * r, z = I.z + Math.cos(a) * r, g = world.groundAt(x, z);
      if (g < -16 || g > -8.5) continue;
      if (Math.abs(world.groundAt(x + 4, z) - g) + Math.abs(world.groundAt(x, z + 4) - g) > 1.6) continue;
      return { x, z, y: g, a };
    }
    yield;
  }
  return { x: I.x + I.r * 1.6, z: I.z, y: world.groundAt(I.x + I.r * 1.6, I.z), a: 0 };
}
function* siteHideaway(world) {
  const W = WRECKS[0];
  for (let ri = 0; ri < 6; ri++) {
    const r = 75 + ri * 15;
    for (let k = 0; k < 28; k++) {
      const a = 0.8 + k * TAU / 28, x = W.x + Math.sin(a) * r, z = W.z + Math.cos(a) * r, g = world.groundAt(x, z);
      if (g < -27 || g > -12) continue;
      if (WRECKS.some((w) => Math.hypot(w.x - x, w.z - z) < w.r + 45)) continue;
      if (Math.abs(world.groundAt(x + 4, z) - g) + Math.abs(world.groundAt(x, z + 4) - g) > 1.6) continue;
      return { x, z, y: g, a };
    }
    yield;
  }
  return { x: W.x + 90, z: W.z, y: world.groundAt(W.x + 90, W.z), a: 0 };
}

// ---------------------------------------------------------------------------------------------
// 3. Building the places (rock by signed distance: the same function is the collider)
// ---------------------------------------------------------------------------------------------
function grottoSDF(S) {
  const ax = Math.sin(S.a), az = Math.cos(S.a), g = S.y;
  return (x, y, z) => {
    const n = fbm3(x * 0.35, y * 0.35, z * 0.35) * 0.7;
    const dome = sdEllipsoid(x, y, z, S.x, g + 0.4, S.z, 7.2, 4.4, 6.6) + n;
    const hollow = sdEllipsoid(x, y, z, S.x, g + 1.3, S.z, 4.9, 2.7, 4.5) + n * 0.4;
    const door = sdCapsule(x, y, z, S.x, g + 1.5, S.z, S.x + ax * 10, g + 1.9, S.z + az * 10, 1.9);
    const sky = sdCapsule(x, y, z, S.x - ax * 1.2, g + 2, S.z - az * 1.2, S.x - ax * 1.6, g + 8, S.z - az * 1.6, 0.65);   // a hole in the roof
    return ssub(ssub(ssub(dome, hollow, 0.6), door, 0.5), sky, 0.3);
  };
}
function hideawaySDF(S) {
  const ax = Math.sin(S.a), az = Math.cos(S.a), tx = az, tz = -ax, g = S.y;
  return (x, y, z) => {
    const n = fbm3(x * 0.4, y * 0.4, z * 0.4) * 0.45;
    const l = sdEllipsoid(x, y, z, S.x + tx * 2.4, g + 0.6, S.z + tz * 2.4, 1.5, 2.2, 2.6) + n;
    const r = sdEllipsoid(x, y, z, S.x - tx * 2.4, g + 0.6, S.z - tz * 2.4, 1.5, 2.2, 2.6) + n;
    const back = sdEllipsoid(x, y, z, S.x - ax * 2.6, g + 0.8, S.z - az * 2.6, 2.6, 2.0, 1.2) + n;
    const slab = sdBox(x, y, z, S.x - ax * 0.2, g + 2.55, S.z - az * 0.2, 3.6, 0.45, 3.0, S.a) + n * 0.5;
    return smin(smin(smin(l, r, 0.7), back, 0.7), slab, 0.6);
  };
}
export const clockFor = (budget) => { const c = { t0: 0, budget, over: () => performance.now() - c.t0 > c.budget }; return c; };   // budget: set per step (lod.js ledger)

/** Each place: siting generator, the build (a generator returning { group, sdf?, box?, pickups, tick? }) and texts. */
export const PLACES = [
  { id: 'grotto', name: 'Turtle grotto', island: 'home', near: 700, findR: 9, site: siteGrotto,
    note: 'A hollow under a rock dome off Driftwood Key, where green turtles sleep.',
    toast: 'Turtles sleep here, out of the current. A pearl clam sits in the dim light.',
    *build(S, clock) {
      const sdf = grottoSDF(S), g = S.y;
      const m = yield* meshSDF({ sdf, x0: S.x - 8, y0: g - 1.2, z0: S.z - 8, x1: S.x + 8, y1: g + 5.6, z1: S.z + 8, h: 0.45, clock,
        color: (x, y, z, nx, ny, nz, light, out) => { const k = 0.75 + 0.25 * ny; out[0] = 0.52 * k; out[1] = 0.48 * k; out[2] = 0.42 * k; if (ny > 0.6 && light > 0.6) { out[0] = 0.45; out[1] = 0.55; out[2] = 0.35; } } });
      const group = new THREE.Group(); const rock = new THREE.Mesh(m.geometry, rockMaterial()); rock.name = 'guides-grotto-rock'; rock.receiveShadow = true; group.add(rock);
      const b = new P.Batch(), rng = mulberry(91), ax = Math.sin(S.a), az = Math.cos(S.a);
      const cx = S.x - ax * 2.2, cz = S.z - az * 2.2;
      P.clam(b, cx, g, cz, S.a, 0.7, rng, 0.45);
      P.pearlShell(b, cx + az * 0.6, g + 0.02, cz - ax * 0.6, 0.5, '#f3eee6', 0.8);
      for (let i = 0; i < 5; i++) P.rocks(b, S.x + (rng() - 0.5) * 7, g, S.z + (rng() - 0.5) * 7, 0.8, rng);
      group.add(yield* b.meshGen(m.lightAt, clock));
      const shaft = P.lightShaft(S.x - ax * 1.4, g + 5.5, S.z - az * 1.4, g + 0.2, 0.5, 1.4, '#dff6ff', 0.4); group.add(shaft);
      return { group, sdf, tick: (t) => shaft.userData.tick(t), box: [S.x - 8, g - 1.2, S.z - 8, S.x + 8, g + 5.6, S.z + 8], rest: { x: S.x + ax * 0.5, y: g + 0.8, z: S.z + az * 0.5 },
        pickups: [{ id: 'guide-grotto-pearl', x: cx + az * 0.6, y: g + 0.1, z: cz - ax * 0.6, label: 'E take the pearl', loot: 'pearl', name: 'Pearl', weight: 0.01, length: 0.01 }] };
    } },
  { id: 'lagoon', name: 'Dolphin lagoon', island: 'mangrove', near: 1400, findR: 45, site: siteLagoon,
    note: 'A calm pool walled in by the Tangle Isles, where the dolphins rest at midday.',
    toast: 'A calm pool walled in by islands. Black-lip oysters grow on the bottom.',
    *build(S, clock) {
      const b = new P.Batch(), rng = mulberry(17), group = new THREE.Group();
      for (let i = 0; i < 9; i++) { const a = rng() * TAU, r = 1 + rng() * 4; P.oyster(b, S.x + Math.sin(a) * r, world_ground(S, a, r), S.z + Math.cos(a) * r, rng() * TAU, 1 + rng() * 0.6); }
      P.pearlShell(b, S.x + 0.6, S.y + 0.02, S.z - 0.4, 1.2, '#3a3c4a', 1);
      for (let i = 0; i < 4; i++) P.coral(b, S.x + (rng() - 0.5) * 9, S.y, S.z + (rng() - 0.5) * 9, 0.6, rng);
      if (clock.over()) yield;
      group.add(b.mesh());
      return { group, pickups: [{ id: 'guide-lagoon-pearl', x: S.x + 0.6, y: S.y + 0.1, z: S.z - 0.4, label: 'E take the black pearl', loot: 'blackpearl', name: 'Black pearl', weight: 0.01, length: 0.012 }] };
    } },
  { id: 'beach', name: 'Hidden beach', island: 'cliffs', near: 1500, findR: 55, site: siteBeach,
    note: 'A cove under the cliffs of Gullhaven that you only see from right in front of it.',
    toast: 'Driftwood, a bottle and an old sea chest. Somebody hid here once.',
    *build(S, clock) {
      const b = new P.Batch(), rng = mulberry(23), group = new THREE.Group();
      const ax = Math.sin(S.a), az = Math.cos(S.a), tx = az, tz = -ax;
      const cx = S.x - ax * 4, cz = S.z - az * 4, cy = S.y;
      P.chest(b, cx, cy - 0.15, cz, S.a + Math.PI, 0.9, false);
      for (let i = 0; i < 5; i++) {   // driftwood
        const u = (rng() - 0.5) * 16, w = (rng() - 0.3) * 6, x = S.x + tx * u - ax * w, z = S.z + tz * u - az * w;
        b.add(P.cylG(), x, world_ground(S, 0, 0, x, z) + 0.12, z, { ry: rng() * TAU, rz: Math.PI / 2, order: 'YZX', sx: 0.22, sy: 1.6 + rng() * 1.8, sz: 0.22, color: '#b8a48a' });
      }
      P.bottle(b, S.x + tx * 2, S.y, S.z + tz * 2, 0.7);
      for (let i = 0; i < 12; i++) { const u = (rng() - 0.5) * 18, x = S.x + tx * u + ax * (1 + rng() * 2), z = S.z + tz * u + az * (1 + rng() * 2); b.add(P.sphG(), x, world_ground(S, 0, 0, x, z), z, { sx: 0.12, sy: 0.05, sz: 0.1, color: ['#f0e4d0', '#e8c0a8', '#d8b890'][i % 3] }); }
      if (clock.over()) yield;
      group.add(b.mesh());
      return { group, pickups: [{ id: 'guide-beach-chest', x: cx, y: cy, z: cz, reach: 2.4, onLand: true, label: 'E open the sea chest', loot: 'compass', name: 'Brass compass', weight: 0.5, length: 0.12, money: 120 }] };
    } },
  { id: 'glowpool', name: 'Glow pool', island: 'cays', near: 1000, findR: 12, site: siteGlowpool,
    note: 'A sand bowl off Lantern Cays that sparkles with living light at night.',
    toast: 'The sand glows where you touch it. Something shines in a clam at the middle.',
    *build(S, clock) {
      const b = new P.Batch(), rng = mulberry(29), group = new THREE.Group();
      for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + rng() * 0.2, r = 5.5 + rng() * 1.5; P.rocks(b, S.x + Math.sin(a) * r, world_ground(S, a, r), S.z + Math.cos(a) * r, 1.4, rng, '#6e6a62'); }
      for (let i = 0; i < 6; i++) { const a = rng() * TAU, r = 2 + rng() * 3; P.coral(b, S.x + Math.sin(a) * r, world_ground(S, a, r), S.z + Math.cos(a) * r, 0.7, rng, ['#6fb59c', '#9b72c4', '#62d6ee']); }
      P.clam(b, S.x, S.y, S.z, 0.3, 0.9, rng, 0.6);
      if (clock.over()) yield;
      group.add(b.mesh());
      const pts = [];
      for (let i = 0; i < 260; i++) { const a = rng() * TAU, r = Math.sqrt(rng()) * 6, x = S.x + Math.sin(a) * r, z = S.z + Math.cos(a) * r; pts.push(x, world_ground(S, 0, 0, x, z) + 0.05 + rng() * 0.6 * (rng() < 0.2 ? 3 : 0.2), z); }
      const glow = P.glowPoints(pts, '#7dffe0', 0.18, 1); glow.name = 'guides-glowpool'; group.add(glow);
      return { group, tick: (t) => { glow.userData.tick(t); glow.material.uniforms.uCol.value.setRGB(0.49, 1, 0.88).multiplyScalar(0.25 + 0.75 * SHARED.night.value); },
        pickups: [{ id: 'guide-glowpool-pearl', x: S.x, y: S.y + 0.6, z: S.z, label: 'E take the glowing pearl', loot: 'giantpearl', name: 'Giant pearl', weight: 0.08, length: 0.04 }] };
    } },
  { id: 'hideaway', name: 'Pip’s hideaway', island: null, near: 700, findR: 9, site: siteHideaway,
    note: 'A cave under a rock slab near the wreck field, where Pip the batfish hides.',
    toast: 'A cave under the slab, and a captain’s chest someone carried here from the wreck.',
    *build(S, clock) {
      const sdf = hideawaySDF(S), g = S.y;
      const m = yield* meshSDF({ sdf, x0: S.x - 6, y0: g - 1, z0: S.z - 6, x1: S.x + 6, y1: g + 3.8, z1: S.z + 6, h: 0.4, clock,
        color: (x, y, z, nx, ny, nz, light, out) => { const k = 0.7 + 0.3 * ny; out[0] = 0.5 * k; out[1] = 0.47 * k; out[2] = 0.44 * k; } });
      const group = new THREE.Group(); const rock = new THREE.Mesh(m.geometry, rockMaterial()); rock.name = 'guides-hideaway-rock'; group.add(rock);
      const b = new P.Batch(), rng = mulberry(37), ax = Math.sin(S.a), az = Math.cos(S.a);
      P.chest(b, S.x - ax * 0.8, g, S.z - az * 0.8, S.a, 0.85, true);
      P.coins(b, S.x + ax * 0.3, g, S.z + az * 0.3, 8, 0.4, rng);
      P.goblet(b, S.x - az * 0.7, g, S.z + ax * 0.7);
      group.add(yield* b.meshGen(m.lightAt, clock));
      return { group, sdf, box: [S.x - 6, g - 1, S.z - 6, S.x + 6, g + 3.8, S.z + 6],
        pickups: [{ id: 'guide-hideaway-chest', x: S.x - ax * 0.8, y: g + 0.4, z: S.z - az * 0.8, label: 'E open the captain’s chest', loot: 'goblet', name: 'Silver goblet', weight: 0.4, length: 0.18, money: 150 }] };
    } },
];
// seabed height for props (set per build; the props need the world)
let _world = null;
function world_ground(S, a, r, x = S.x + Math.sin(a) * r, z = S.z + Math.cos(a) * r) { return _world ? _world.groundAt(x, z) : S.y; }

// ---------------------------------------------------------------------------------------------
// 4. The guide animals' bodies
// ---------------------------------------------------------------------------------------------
function gullGeo() {   // a gull, wings out along x; aP.x = distance out along the wing (flapping)
  const b = new GeoBuilder(), white = C('#f6f4ee'), grey = C('#a9b0b8'), black = C('#202428'), yel = C('#f0c040');
  b.add(new THREE.SphereGeometry(0.12, 8, 6), M(0, 0, 0, 0, 0, 0, 0.9, 0.85, 2.2), white);
  b.add(new THREE.SphereGeometry(0.08, 7, 5), M(0, 0.06, 0.27), white);
  b.add(new THREE.ConeGeometry(0.025, 0.1, 5), M(0, 0.05, 0.37, Math.PI / 2, 0, 0), yel);
  b.add(new THREE.ConeGeometry(0.08, 0.2, 4), M(0, 0.01, -0.3, -Math.PI / 2, 0, 0, 1, 1, 0.3), white);
  for (const s of [1, -1]) {
    const w = new THREE.PlaneGeometry(0.75, 0.24, 4, 1); w.rotateX(-Math.PI / 2); w.translate(s * 0.42, 0.02, 0.02);
    b.add(w, null, (v, c) => c.copy(Math.abs(v.x) > 0.62 ? black : grey), (v) => [Math.abs(v.x), 0, 0, 0]);
  }
  return b.build(1);
}
/** One guide's body: a species mesh (turtle, dolphin, squid), the gull, or a borrowed critter (Pip). */
function makeBody(scene, kind, critters) {
  const root = new THREE.Group(); root.name = 'guide-' + kind; scene.add(root);
  if (kind === 'pip') {
    const h = critters ? critters.borrow('pip') : null;
    if (!h) { scene.remove(root); return null; }
    return { kind, h, root, put(x, y, z, yaw, pitch, roll, v) { h.set(x, y, z, yaw, pitch, v); }, extra() {}, end() {}, dispose() { h.release(); scene.remove(root); } };
  }
  if (kind === 'seabird') {
    const mat = critMat('gull', { side: THREE.DoubleSide, vert: 'if (aP.x > 0.05) transformed.y += sin(uTime * 7.5 + aA.y) * aP.x * 0.55 * aA.x + aP.x * aP.x * 0.2 * (1.0 - aA.x);' });
    const body = new Body(root, gullGeo(), mat, 1, 'gull');
    let i = -1;
    return { kind, root, put(x, y, z, yaw, pitch, roll, v, flap = 1) { body.begin(); i = body.put(x, y, z, yaw, pitch, roll, 1.3); body.a(i, flap, 0, 0, 0); body.end(); }, extra() {}, end() {}, dispose() { scene.remove(root); body.mesh.geometry.dispose(); mat.dispose(); } };
  }
  const id = kind === 'squid' ? 'giantsquid' : kind;
  const sp = specById(id);
  const n = kind === 'dolphin' ? 3 : 1, fish = new FishBody(root, sp, n, kind);
  const s = kind === 'squid' ? 0.75 / (fish.len || 2.6) : 1;
  let glow = null;
  if (kind === 'squid') {   // it glows: a soft light round it, so you can follow it in the dark
    glow = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshBasicMaterial({ color: '#5fe8ff', transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    glow.name = 'guide-squid-glow'; root.add(glow);
  }
  let ph = 0; const who = {}, extras = [];   // turn-bend state of the lead animal and of the others (extra())
  // render only: the drawn heading, pitch and roll follow the trail's under the species' rate caps (swimpose.js)
  const capsP = POSE[poseGroup(sp)] ?? POSE.squid, lead = {}, extrasP = [];
  return { kind, root,
    put(x, y, z, yaw, pitch, roll, v, flap = 1, dt = 0) {
      ph += dt * (2 + v * 2.5);
      if (dt > 0) { FishBody.dt = dt; FishBody.now += dt; }
      followPose(lead, dt, yaw, pitch, roll, capsP); yaw = lead.dYaw; pitch = lead.dPitch; roll = lead.dRoll;
      fish.begin(); fish.put(x, y, z, yaw, pitch, roll, s, ph, 0.5 + 0.5 * flap, who);
      if (glow) { glow.position.set(x, y, z); glow.material.opacity = 0.06 + 0.12 * SHARED.night.value + 0.03 * Math.sin(ph * 0.5); }
    },
    extra(x, y, z, yaw, pitch) {
      const q = extrasP[fish.n] ?? (extrasP[fish.n] = {}); followPose(q, FishBody.dt, yaw, pitch, 0, capsP);
      fish.put(x, y, z, q.dYaw, q.dPitch, q.dRoll, s, ph + 1.7, 1, extras[fish.n] ?? (extras[fish.n] = {}));
    },
    end() { fish.end(); },
    dispose() { scene.remove(root); fish.mesh.geometry.dispose(); if (glow) { glow.geometry.dispose(); glow.material.dispose(); } } };
}

// ---------------------------------------------------------------------------------------------
// 5. Trails
// ---------------------------------------------------------------------------------------------
export const TRAILS = [
  { id: 'turtle', place: 'grotto', body: 'turtle', medium: 'water', vmax: 2.2, chance: 0.35,
    when: (c) => c.inWater && c.hour >= 7 && c.hour <= 17.5 && c.dIsland.home < 650 && c.depth > 2.5,
    hello: 'A green turtle swims up, looks at you, and turns slowly away. It seems to want you to follow.',
    wait: 'The turtle stops and waits for you.', giveup: 'The turtle gives up on you and glides off into the blue.',
    arrive: 'The turtle slips in under a rock dome.' },
  { id: 'dolphin', place: 'lagoon', body: 'dolphin', medium: 'surface', vmax: 7, chance: 0.35,
    when: (c) => (c.mode === 'helm' || c.mode === 'swim' || c.mode === 'crew') && c.hour >= 8 && c.hour <= 18 && c.dIsland.mangrove < 1300,
    hello: 'A dolphin rolls up beside you, clicks, and races ahead. It keeps looking back.',
    wait: 'The dolphin circles back for you.', giveup: 'The dolphin loses patience and heads out to sea.',
    arrive: 'The dolphin leads you in between the islands to a calm pool where others are resting.' },
  { id: 'seabird', place: 'beach', body: 'seabird', medium: 'air', vmax: 9, chance: 0.35,
    when: (c) => (c.mode === 'helm' || c.mode === 'swim' || c.mode === 'walk' || c.mode === 'crew') && c.hour >= 14 && c.hour <= 19.5 && c.dIsland.cliffs < 1400,
    hello: 'A gull swoops low over you, calling, and flies off along the cliffs. It circles back as if to say come on.',
    wait: 'The gull circles overhead, waiting.', giveup: 'The gull gives up and wheels away over the cliffs.',
    arrive: 'The gull drops down onto a beach tucked in under the cliffs.' },
  { id: 'squid', place: 'glowpool', body: 'squid', medium: 'water', vmax: 1.6, chance: 0.4,
    when: (c) => c.inWater && (c.hour >= 20 || c.hour < 5) && c.dIsland.cays < 1000,
    hello: 'A small squid glowing a soft blue hangs in front of your mask, then drifts away, still glowing.',
    wait: 'The squid flickers, waiting for you.', giveup: 'The squid’s glow fades away into the dark.',
    arrive: 'The squid sinks into a bowl of sand that lights up around it.' },
  { id: 'pip', place: 'hideaway', body: 'pip', medium: 'water', vmax: 1.9, chance: 0.5, friend: 'pip',
    when: (c) => c.inWater && c.trust('pip') >= 0.5 && c.pipNear,
    hello: 'Pip swims a tight circle round you and darts off, looking back. Pip wants to show you something.',
    wait: 'Pip waits for you, fins fluttering.', giveup: 'Pip gives up and swims back to the wreck.',
    arrive: 'Pip ducks in under a slab of rock.' },
];

// ---------------------------------------------------------------------------------------------
// 6. Toast (the same look as the discovery toast)
// ---------------------------------------------------------------------------------------------
const CSS = `.gd-toast { position: fixed; left: 50%; top: calc(64px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -10px); background: rgba(8, 30, 46, 0.88);
  color: #eaf6ff; font: 14px/1.35 system-ui, sans-serif; padding: 9px 16px; border-radius: 10px; opacity: 0; transition: opacity .35s, transform .35s; pointer-events: none;
  z-index: 30; max-width: min(520px, calc(100vw - 32px)); text-align: center; box-shadow: 0 4px 18px rgba(0,0,0,.3); }
.gd-toast.show { opacity: 1; transform: translate(-50%, 0); }
.gd-toast b { color: #ffd27a; font-weight: 600; } .gd-toast span { display: block; color: #a9cbe0; font-size: 12.5px; margin-top: 2px; }`;
function makeToast() {
  if (typeof document === 'undefined') return () => {};
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = document.createElement('div'); el.className = 'gd-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let tt = 0;
  return (title, sub = '') => { el.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`; el.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('show'), 4200); };
}

// ---------------------------------------------------------------------------------------------
// 7. createGuides
// ---------------------------------------------------------------------------------------------
export function createGuides({ scene, world, state = null, player = null, boat = null, camera = null, discoveries = null } = {}) {
  _world = world;
  const T = { t: 0 };
  const say = (text) => { if (text && player && player.say) player.say(text, T.t); };
  const memory = createMemory(state, say);
  const toast = makeToast();
  const stats = { started: 0, waits: 0, giveups: 0, arrivals: 0, found: 0, built: 0, buildMs: 0 };
  const day = () => (state && state.g.day) || 1;
  const found = (key) => !!(state && state.g.found && state.g.found[key]);
  const mark = (key) => { if (!state) return; state.g.found = state.g.found || {}; if (!state.g.found[key]) state.g.found[key] = day(); };
  let critters = null;

  // ---- places (journal: discoveries.places; map: world.mapPlaces)
  const P_ = PLACES.map((d) => ({ d, S: null, gen: null, built: null, building: null, sitedMs: 0 }));
  const places = P_.map((p) => ({ id: 'guide-' + p.d.id, name: p.d.name, kind: 'secret', note: p.d.note, get x() { return p.S ? p.S.x : NaN; }, get z() { return p.S ? p.S.z : NaN; }, get found() { return found('place:guide-' + p.d.id); } }));
  if (discoveries && Array.isArray(discoveries.places)) for (const pl of places) discoveries.places.push(pl);
  if (!Array.isArray(world.mapPlaces)) world.mapPlaces = [];
  function mapMark(p) {
    if (!p.S || !found('place:guide-' + p.d.id)) return;
    if (!world.mapPlaces.some((m) => m.id === 'guide-' + p.d.id)) world.mapPlaces.push({ id: 'guide-' + p.d.id, kind: 'landmark', name: p.d.name, x: p.S.x, z: p.S.z });
  }
  const anchorOf = (p) => (p.d.island ? ISL[p.d.island] : WRECKS[0]);
  /** Run a place's siting a little at a time; force = finish now (tests and a starting trail). lz: this frame's slice of
   *  the build ledger (lod.js), shared by every place sited in the frame; without one, 1.5 ms. */
  function site(p, force = false, lz = null) {
    if (p.S) return true;
    const ms = force ? Infinity : lz ? lz.left() : 1.5;
    if (!(ms > 0)) return false;
    if (!p.gen) p.gen = p.d.site(world);
    const t0 = performance.now();
    for (;;) { const r = p.gen.next(); if (r.done) { p.S = r.value; p.gen = null; p.sitedMs += performance.now() - t0; mapMark(p); return true; } if (!force && performance.now() - t0 > ms) { p.sitedMs += performance.now() - t0; return false; } }
  }

  // ---- building near places, disposing far ones
  const buildClock = clockFor(2.5);
  function stream(fx, fz, lz) {
    for (const p of P_) {
      const A = anchorOf(p); if (!p.S && Math.hypot(fx - A.x, fz - A.z) < p.d.near + (A.r || 0)) site(p, false, lz);
      if (!p.S) continue;
      const d = Math.hypot(fx - p.S.x, fz - p.S.z);
      if (!p.built && !p.building && d < 320) { p.building = p.d.build(p.S, buildClock); }
      if (p.building) {
        buildClock.budget = frameBudget.take('guides', 2.5, { d });   // lod.js: the frame's one build ledger (none: wait a frame)
        if (buildClock.budget > 0) {
          buildClock.t0 = performance.now();
          const r = p.building.next(); stats.buildMs = Math.max(stats.buildMs, performance.now() - buildClock.t0);
          if (r.done) { p.built = r.value; p.building = null; p.built.group.name = 'guides-' + p.d.id; scene.add(p.built.group); stats.built++; }
        }
        frameBudget.spend('guides');
        break;   // one build step a frame
      }
      if (p.built && d > 520) { scene.remove(p.built.group); p.built.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== rockMaterial()) o.material.dispose(); }); p.built = null; }
    }
  }

  // ---- pickups at the places (E)
  let near = null;
  function nearestPickup(pos, mode) {
    for (const p of P_) {
      if (!p.built) continue;
      for (const k of p.built.pickups) {
        if (found(k.id)) continue;
        if (k.onLand ? mode !== 'walk' : mode !== 'dive' && mode !== 'swim') continue;
        if (Math.hypot(pos.x - k.x, (pos.y - k.y) * 0.8, pos.z - k.z) < (k.reach || 1.8)) return k;
      }
    }
    return null;
  }
  hookInteract(player, homeHooks({
    near: () => { near = player ? nearestPickup(player.position, player.mode) : null; if (near) player.prompt = near.label; },
    interact: () => {
      if (!player) return false;
      const k = nearestPickup(player.position, player.mode); if (!k) return false;
      if (state && state.bagFull && state.bagFull()) { toast('Your bag is full', `Make room for the ${k.name.toLowerCase()}.`); return true; }
      if (state && state.addLoot) state.addLoot({ speciesId: 'loot-' + k.loot, name: k.name, length: k.length, weight: k.weight, loot: k.loot });
      if (k.money && state && state.addMoney) state.addMoney(k.money);
      mark(k.id); if (state && state.emit) state.emit('change');
      toast(k.money ? `The chest held ${k.money} coins and a ${k.name.toLowerCase()}` : `Found: ${k.name}`, k.money ? 'The coins are in your purse; the rest is in your bag.' : 'It is in your bag. The market buys treasure.');
      return true;
    },
  }));

  // ---- discovery
  function discover(p) {
    const key = 'place:guide-' + p.d.id;
    if (found(key)) return false;
    mark(key); stats.found++; mapMark(p);
    toast(`You found the ${p.d.name.replace(/^The /, '')}`, p.d.toast);
    if (state && state.emit) { state.emit('change'); state.emit('discovery', 'guide-' + p.d.id); }
    return true;
  }

  // ---- the running trail
  const run = { trail: null, p: null, body: null, phase: '', pt: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, v: 0, lost: 0, waitSaid: false, circ: 0, arrivedT: 0, foundNow: false, porp: 0 };
  const cool = {}; let checkT = 0;
  const focus = { x: 0, y: 0, z: 0 }; let mode = 'helm', fSpeed = 0, fLastX = NaN, fLastZ = NaN;   // how fast you are going (from your track)
  const fwd = new THREE.Vector3();
  function ctx() {
    const hour = state && state.hour ? state.hour() : 12, g = world.groundAt(focus.x, focus.z);
    const dIsland = {}; for (const I of ISLANDS) dIsland[I.id] = Math.hypot(focus.x - I.x, focus.z - I.z) - I.r;
    const pip = critters ? critters.systems.followers.byFriend('pip') : null;
    return { hour, mode, inWater: mode === 'dive' || mode === 'swim', depth: -g, dIsland, trust: (id) => memory.trust(id),
      pipNear: !!(pip && Math.hypot(pip.x - focus.x, pip.z - focus.z) < 14 && (pip.mode === 'follow' || pip.mode === 'approach')) };
  }
  function start(trail, forced = false) {
    const p = P_.find((q) => q.d.id === trail.place);
    if (!site(p, true)) return false;
    const body = makeBody(scene, trail.body, critters); if (!body) return false;
    Object.assign(run, { trail, p, body, phase: 'meet', pt: 0, v: 0, lost: 0, waitSaid: false, arrivedT: 0, foundNow: false, pitch: 0, roll: 0 });
    if (trail.body === 'pip') { const o = body.h.o; run.x = o.x; run.y = o.y; run.z = o.z; run.yaw = o.yaw; }
    else {
      if (camera) { camera.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, 1); fwd.normalize(); } else fwd.set(0, 0, 1);
      const d = trail.medium === 'water' ? 14 : 26;
      run.x = focus.x + fwd.x * d + fwd.z * 4; run.z = focus.z + fwd.z * d - fwd.x * 4;
      run.y = trail.medium === 'air' ? 10 : trail.medium === 'surface' ? TIDE.y - 0.6 : clamp(focus.y, world.groundAt(run.x, run.z) + 1.5, -1.2);
      run.yaw = Math.atan2(focus.x - run.x, focus.z - run.z);
    }
    stats.started++; say(trail.hello);
    void forced; return true;
  }
  function end(cooldown = 300) {
    if (!run.trail) return;
    cool[run.trail.id] = T.t + cooldown;
    run.body.dispose(); run.trail = null; run.body = null; run.p = null; run.phase = '';
  }
  function steer(dt) {
    const tr = run.trail, p = run.p, S = p.S, med = tr.medium;
    const pd = Math.hypot(focus.x - run.x, focus.z - run.z);
    const ps = fSpeed;
    let tyaw = run.yaw, v = 1, ty = run.y, flap = 1;
    const g = world.groundAt(run.x, run.z);
    const waterY = () => clamp(mode === 'dive' ? focus.y : -2.5, g + 1.4, -1.0);
    if (run.phase === 'meet') {   // come close, look you over, circle once
      const a = T.t * 0.5; tyaw = Math.atan2(focus.x + Math.sin(a) * 6 - run.x, focus.z + Math.cos(a) * 6 - run.z);
      v = med === 'air' ? 6 : med === 'surface' ? 3 : 1.2;
      ty = med === 'air' ? 9 : med === 'surface' ? -0.5 : waterY();
      if (run.pt > 8 && pd < 30) { run.phase = 'lead'; run.pt = 0; }
      if (run.pt > 25) { run.phase = 'leave'; run.pt = 0; say(tr.giveup); stats.giveups++; }
    } else if (run.phase === 'lead' || run.phase === 'wait') {
      const ex = S.x - run.x, ez = S.z - run.z, dS = Math.hypot(ex, ez);
      const near = med === 'water' ? 10 : med === 'surface' ? 40 : 55, far = med === 'water' ? 18 : med === 'surface' ? 110 : 140;
      if (pd < near) { tyaw = Math.atan2(ex, ez); v = clamp(ps + 0.4, tr.vmax * 0.6, tr.vmax); run.lost = 0; if (run.phase === 'wait') run.phase = 'lead'; run.waitSaid = false; }
      else if (pd < far) { tyaw = Math.atan2(ex, ez); v = tr.vmax * 0.3; run.lost = Math.max(0, run.lost - dt); }
      else {   // waiting: turns back toward you and circles
        run.phase = 'wait'; run.lost += dt;
        const a = T.t * (med === 'water' ? 0.4 : 0.6), r = med === 'water' ? 4 : 18;
        tyaw = Math.atan2(focus.x + Math.sin(a) * r * 0.2 - run.x, focus.z + Math.cos(a) * r * 0.2 - run.z) + (pd < far + 30 ? 1.2 : 0);
        v = med === 'water' ? 0.6 : med === 'surface' ? 2.5 : 5;
        if (!run.waitSaid && run.lost > 3) { run.waitSaid = true; say(tr.wait); stats.waits++; }
        if (run.lost > 75 || pd > far * 4) { run.phase = 'leave'; run.pt = 0; say(tr.giveup); stats.giveups++; }
      }
      ty = med === 'air' ? 8 + 2 * Math.sin(T.t * 0.7) : med === 'surface' ? -0.5 : waterY();
      if (dS < (med === 'water' ? 7 : med === 'surface' ? 20 : 25)) { run.phase = 'arrive'; run.pt = 0; run.circ = Math.atan2(run.x - S.x, run.z - S.z); say(tr.arrive); stats.arrivals++; }
    } else if (run.phase === 'arrive') {   // circle the place until you get there
      const r = med === 'water' ? 3.5 : med === 'surface' ? 12 : 14;
      run.circ += dt * (med === 'water' ? 0.35 : 0.3);
      const tx = S.x + Math.sin(run.circ) * r, tz = S.z + Math.cos(run.circ) * r; tyaw = Math.atan2(tx - run.x, tz - run.z);
      v = med === 'water' ? 0.9 : med === 'surface' ? 3 : 6;
      ty = med === 'air' ? Math.max(3.5, (S.y || 0) + 4) : med === 'surface' ? -0.5 : Math.max(g + 1.6, (S.y ?? g) + 2.2);
      if (run.foundNow) run.arrivedT += dt;
      if (run.arrivedT > 12 || (run.pt > 90 && pd > 80)) {
        if (tr.id === 'turtle' && run.p.built && run.p.built.rest) { run.phase = 'rest'; run.pt = 0; }
        else { run.phase = 'leave'; run.pt = 0; }
      }
    } else if (run.phase === 'rest') {   // the turtle settles in the grotto and sleeps until you leave
      const R = run.p.built.rest; tyaw = run.yaw + 0.05 * dt; v = 0; flap = 0.1;
      run.x += (R.x - run.x) * lerpK(0.5, dt); run.z += (R.z - run.z) * lerpK(0.5, dt); ty = R.y;
      if (pd > 70 || run.pt > 600) { end(600); return; }
    } else if (run.phase === 'leave') {
      v = med === 'water' ? 1.5 : med === 'surface' ? 5 : 8; ty = med === 'air' ? 25 : med === 'surface' ? -1.5 : run.y;
      if (tr.body === 'pip') { end(400); return; }
      if (run.pt > 14) { end(run.foundNow || found('place:guide-' + run.p.d.id) ? 900 : 300); return; }
    }
    // move
    run.yaw = turnTo(run.yaw, tyaw, dt * (med === 'air' ? 1.2 : med === 'surface' ? 1.0 : 0.8));
    run.v += (v - run.v) * lerpK(1.2, dt);
    run.x += Math.sin(run.yaw) * run.v * dt; run.z += Math.cos(run.yaw) * run.v * dt;
    const g2 = world.groundAt(run.x, run.z);
    if (med === 'surface') {   // porpoising: arcs out of the water when going fast
      run.porp += dt * (1.2 + run.v * 0.25);
      const arc = run.v > 2.5 ? Math.max(0, Math.sin(run.porp)) * 1.1 - 0.4 : -0.5;
      ty = Math.max(arc, g2 + 0.6) + (run.phase === 'leave' ? -1 : 0);
      run.pitch = run.v > 2.5 ? -Math.cos(run.porp) * 0.5 : 0;
      run.y = ty;
    } else {
      const dy = ty - run.y; run.y += dy * lerpK(med === 'air' ? 0.8 : 0.6, dt);
      if (med === 'water') { run.y = Math.max(run.y, g2 + 0.5); run.y = Math.min(run.y, TIDE.y - 0.4); }
      else run.y = Math.max(run.y, Math.max(g2, 0) + 2.5);
      run.pitch += (clamp(-dy * 0.25, -0.4, 0.4) - run.pitch) * lerpK(1.5, dt);
      if (med === 'air') flap = run.v > 7 || dy > 0.5 ? 1 : 0.15 + 0.85 * Math.max(0, Math.sin(T.t * 0.4));
    }
    run.roll += (clamp(wrapA(tyaw - run.yaw) * 0.6, -0.5, 0.5) * (med === 'air' ? 1.4 : 1) - run.roll) * lerpK(1.5, dt);
    run.body.put(run.x, run.y, run.z, run.yaw, run.pitch, run.roll, run.v, flap, dt);
    if (tr.body === 'dolphin' && (run.phase === 'arrive')) for (let k = 1; k < 3; k++) { const a = run.circ + k * 2.1, r = 9 + k * 2; run.body.extra(S.x + Math.sin(a) * r, -0.8 - k * 0.3, S.z + Math.cos(a) * r, a + Math.PI / 2, 0); }
    run.body.end();
    // found it?
    if (!run.foundNow && (run.phase === 'arrive' || run.phase === 'lead' || run.phase === 'wait')) {
      const fd = Math.hypot(focus.x - S.x, focus.z - S.z);
      if (fd < p.d.findR) { run.foundNow = true; if (run.phase !== 'arrive') { run.phase = 'arrive'; run.pt = 0; } discover(p); }
    }
  }

  const api = {
    memory, stats, places, TRAILS, FRIENDS,
    get active() { return run.trail ? { id: run.trail.id, phase: run.phase, x: run.x, y: run.y, z: run.z, place: run.p.d.id, sx: run.p.S.x, sz: run.p.S.z, lost: run.lost } : null; },
    get trails() { return TRAILS.map((tr) => { const p = P_.find((q) => q.d.id === tr.place); return { id: tr.id, place: tr.place, sited: !!p.S, x: p.S?.x, z: p.S?.z, y: p.S?.y, a: p.S?.a, found: found('place:guide-' + tr.place), built: !!p.built, cooldown: Math.max(0, (cool[tr.id] ?? 0) - T.t) }; }); },
    /** After createCritters: the friends move in at their homes. */
    attach(c) {
      critters = c;
      const reef = world.reef || { x: 60, z: -84 };
      const spot = (cx, cz, r0, r1, dmin, dmax, a0) => {
        for (let r = r0; r <= r1; r += 4) for (let k = 0; k < 24; k++) {
          const a = a0 + k * TAU / 24, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r, g = world.groundAt(x, z);
          if (-g >= dmin && -g <= dmax) return { x, z };
        }
        return { x: cx + r0, z: cz };
      };
      const W = WRECKS[0];
      const bruno = spot(reef.x, reef.z, 14, 40, 4, 10, 0.6), inka = spot(reef.x, reef.z, 8, 36, 3, 9, 3.4), pip = spot(W.x, W.z, W.r + 6, W.r + 30, 10, 28, 1.9);
      c.spawner.add('grouper', [{ ...bruno, friend: 'bruno' }], 'friends');
      c.spawner.add('octopus', [{ ...inka, friend: 'inka', hab: 'reef' }], 'friends');
      c.spawner.add('batfish', [{ ...pip, friend: 'pip' }], 'friends');
      api.homes = { bruno, inka, pip };
    },
    /** Tests: start a trail now near the focus, whatever the conditions. */
    force(id) { const tr = TRAILS.find((q) => q.id === id); if (!tr) return false; if (run.trail) end(0); return start(tr, true); },
    stop() { end(0); },
    /** Site every place now (tests). */
    siteAll() { for (const p of P_) site(p, true); return P_.map((p) => ({ id: p.d.id, ...p.S })); },
    update(dt, t, f, m) {
      dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
      T.t = Number.isFinite(t) ? t : T.t + dt; memory._now.t = T.t;
      if (!f) return;
      focus.x = f.x; focus.y = f.y ?? 0; focus.z = f.z; mode = m;
      if (mode === 'dive' || mode === 'swim') { focus.x = player.position.x; focus.y = player.position.y; focus.z = player.position.z; }
      if (dt > 0) { const sp = Number.isFinite(fLastX) ? Math.hypot(focus.x - fLastX, focus.z - fLastZ) / dt : 0; fSpeed += ((sp > 40 ? fSpeed : sp) - fSpeed) * lerpK(2, dt); }
      fLastX = focus.x; fLastZ = focus.z;
      const siteLz = frameBudget.lazy('guides-site', 1.5);   // lod.js: places sited this frame share one slice
      stream(focus.x, focus.z, siteLz);
      for (const p of P_) if (p.built && p.built.tick) p.built.tick(T.t);
      if (run.trail) { run.pt += dt; steer(dt); }
      else if ((checkT -= dt) <= 0) {
        checkT = 3;
        const c = ctx();
        for (const tr of TRAILS) {
          if ((cool[tr.id] ?? 0) > T.t || found('place:guide-' + tr.place)) continue;
          if (!tr.when(c)) continue;
          const p = P_.find((q) => q.d.id === tr.place); if (!site(p, false, siteLz)) continue;
          if (Math.random() < tr.chance) { start(tr); break; } else cool[tr.id] = T.t + 20;
        }
      }
      siteLz.done();
      // a place found without a guide still counts when you swim right into it
      for (const p of P_) if (p.built && !found('place:guide-' + p.d.id) && Math.hypot(focus.x - p.S.x, focus.z - p.S.z) < p.d.findR * 0.6 && (p.d.id === 'beach' || mode === 'dive' || mode === 'swim')) discover(p);
    },
    collide(pos, r = 0.45) {
      let hit = false;
      for (const p of P_) { const b = p.built; if (!b || !b.sdf) continue; const B = b.box; if (pos.x < B[0] - r || pos.x > B[3] + r || pos.y < B[1] - r || pos.y > B[4] + r || pos.z < B[2] - r || pos.z > B[5] + r) continue; if (pushOut(b.sdf, pos, r)) hit = true; }
      return hit;
    },
    solidAt(x, y, z) {
      for (const p of P_) { const b = p.built; if (!b || !b.sdf) continue; const B = b.box; if (x < B[0] || x > B[3] || y < B[1] || y > B[4] || z < B[2] || z > B[5]) continue; if (b.sdf(x, y, z) < 0) return true; }
      return false;
    },
    dispose() { end(0); for (const p of P_) if (p.built) { scene.remove(p.built.group); p.built = null; } },
  };
  return api;
}

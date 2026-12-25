// Tidewright: Brightwater, the lagoon village of the far coral chain (Phase 12 task 2.3; docs/PHASE12.md sections 1 and 4).
// It stands on the lagoon shore of Ringwater's largest motu (islands/plan.js ringPlan motu[0], layout.js SITES.brightwater):
// shore houses on short stilts facing the lagoon, three stilt houses out over the reef flat on walkways, an open-sided meeting
// house behind the village green, a canoe shed on the beach, an earth oven, fish racks, a taro patch, and a jetty across the flat
// to water a boat can lie in. Twelve people (people.js) live there, each with a day of their own, barks and talk.
//
// Built only from global kits (shore.js, character.js, folk-acts.js, bark-rules.js, islands/common.js): nothing home-bound.
//
// Three parts, each a pure function of the island record (layout.js) and its height function, so every player sees the same:
//   villagePlan(I, H) -> plan     where everything is: houses, meeting, shed, oven, racks, taro, stall, jetty, walk rectangles,
//                                 colliders, PLACES (the spots people go to) and routes between them. Pure; no three.js scene.
//   prepareVillage(I, H, pace)    the island build's first hook: measures the waterline in the build's paced steps, then plans
//   dressVillage(K, I)            the island build's hook (ringatoll.js build, before finishIsland): the buildings go into the
//                                 island's own merged props mesh (K.builder, shore.js mats().solid: no new material, no new call),
//                                 the walkways and the jetty into K.walk, the walls into K.boxes, the posts into K.obstacles, the jetty
//                                 into K.docks (docking.js moors at it). A generator that yields through the island's pace.
//                                 The grounds between the houses (the green, paths, yards, canoes, nets, path lanterns) are village-green.js.
//   villageFar(I, H)              a cheap far model (a few hundred triangles, mats().solid) for ringatoll.js buildFar.
//   villageClear(I, H)            (x, z) -> true where the motu's palms and scrub must leave room for the village.
//   whereAt(person, hour, plan)   where a person is at a game hour: { x, z, moving, doing, inside, yaw, place }. Pure: a person's
//                                 place is a function of the time of day alone (co-op guests follow the host's clock, so everyone
//                                 sees the same person in the same place).
//   installVillage(ctx)           the region system (systems.js): draws the people near the camera (built one at a time, as the
//                                 camera comes within TUNE.buildR, each a taker of the frame-build ledger), poses them with folk-acts.js, lets you talk to them (E), and shows
//                                 their barks over their heads (bark-rules.js). ctx is the loader's (regions/loader.js header).
//
// Exports for task 2.4 (the stall and the canoe shed as a region yard): STALL { x, z, ry, r } is a clear spot by the green kept
// empty for the stall (ry faces the lagoon, r its clear radius); CANOE_SHED { x, z, ry, w, d, door: { x, z }, slip: { x, z, ry } }
// is the shed (open front toward the lagoon) and the beach in front of it where a canoe is launched. Both are Brightwater's, in
// region-local metres, worked out on first read.
import { UNDER } from './grove.js';
import { GARDEN } from './garden.js';   // (told when the player is in a room)
import * as THREE from 'three';
import * as S from '../../shore.js';
import { mulberry } from '../../islands/common.js';
import { shiftOf } from '../../places.js';
import { ringPlan } from './islands/plan.js';
import { ISLANDS } from './layout.js';
import { PEOPLE } from './people.js';
import { planSteps, dressGrounds, ribbonClear, pathsOver, canoeSteps as hullOf, paced, meetingRoof, meetingShape, almond, groundTop, lampHead, lump, stone, PLAMP } from './village-green.js';
import { buildCharacterSteps, createAnimator } from '../../character.js';
import { folkActs, ACTS } from '../../folk-acts.js';
import { createBarker, TUNE as BARK } from '../../bark-rules.js';
import { frameBudget } from '../../lod.js';
import { SHARED } from '../../shared.js';
import { shedWorkSteps, shedSolid, shedLamp } from '../../shedworks.js';   // the work going on in the canoe shed
import * as SK from './surfaces.js';   // the walls' mats, boards and coral stone, the thatch, windows: what the houses look like close up
import { ROOMED, FOLK as INDOORS, roomList, openings } from './rooms.js';   // three houses you can walk into
import { roomsSteps } from '../../town-rooms.js';
import { hallPlace } from '../../open-rooms.js';                               // the meeting hall's floor, posts and roof from within
import { createIndoors } from '../../town-indoors.js';
import { stepRound, roomAt } from '../../folk-way.js';   // round you and round each other
import { createDays, createNotice, withMeal, ringSpot, severity, newLife, live, actOf, pose, watchFor, LIFE } from './folk-life.js';

export const TUNE = {
  walk: 1.2,        // m/s, a villager's walking pace (an old person: 0.8 of it)
  secPerHour: 50,   // state.js DAY_SECONDS / 24: real seconds in a game hour
  drawR: 220,       // m from the camera: people are drawn within this
  poseR: 90,        // m: posed (animated) within this
  buildR: 900,      // m from the village: people are built (one at a time) once the camera is this close
  buildGap: 0.1,    // s between two people
  talkS: 4,         // s a person stops and faces you after you talk to them
  deckY: 1.25,      // walkways and the stilt houses' verandas
  stiltFloor: 1.45, // the stilt houses' floors
};
const HOUR = TUNE.secPerHour;
// The shore houses' three builds (P14 S-04): veranda depth, wall height, roof (hip or gable), its rise and overhang, wall make.
const HOUSE_LOOK = {
  woven: { ver: 1.7, wallH: 2.0, roof: 'hip', rh: 2.3, over: 0.8, walls: 'woven' },
  plank: { ver: 1.5, wallH: 2.15, roof: 'gable', rh: 2.0, over: 0.7, walls: 'plank' },
  tall: { ver: 1.9, wallH: 1.75, roof: 'hip', rh: 3.1, over: 1.1, walls: 'woven', eavePosts: true },
};
const KERB = { w: 0.5, d: 0.24 };   // m: the step round the meeting house's floor: how wide, how far under it (it shows where the ground falls away)
const STAIR = { run: 0.3, rise: 0.3, w: 1.1, walkW: 1.6 };   // m: a tread's depth, the highest riser, the stair's width (and the width walked)
// The stall in its own frame (u across, v toward the lagoon from STALL's middle): its posts' v, the counter's v span, half its width.
const STALL_K = { posts: [-2.0, -0.05], counter: [-0.6, -0.12], hw: 1.55 };
/**
 * Walk cells for rotated rectangles: the walk list holds axis-aligned rectangles only (world.js walkAt), so a veranda or a stair
 * turned with its house is laid as 0.3 m cells, each at the height of the part its middle falls in, merged along x where they
 * meet at the same height. regions: [{ u0, u1, v0, v1, y }] in the frame of (cx, cz) turned by ry (u across, v to the front).
 */
function cellsOf(cx, cz, ry, regions) {
  const C2 = 0.3, ox = shiftOf('coral-ringwater').x % C2, oz = shiftOf('coral-ringwater').z % C2, rx = Math.cos(ry), rz = -Math.sin(ry), fx = Math.sin(ry), fz = Math.cos(ry);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const r of regions) for (const u of [r.u0, r.u1]) for (const v of [r.v0, r.v1]) { const x = cx + rx * u + fx * v, z = cz + rz * u + fz * v; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const out = [];
  for (let j = Math.floor((z0 - oz) / C2); j * C2 + oz < z1; j++) {   // (ox, oz: the squares lie on the village as they were made, wherever it stands)
    let run = null; const z = j * C2 + oz;
    for (let i = Math.floor((x0 - ox) / C2); i * C2 + ox < x1 + C2; i++) {
      const x = i * C2 + ox;
      const mx = x + C2 / 2 - cx, mz = z + C2 / 2 - cz, u = mx * rx + mz * rz, v = mx * fx + mz * fz;
      const r = regions.find((q) => u >= q.u0 && u <= q.u1 && v >= q.v0 && v <= q.v1), y = r ? r.y : null;
      if (run && (y === null || y !== run.y)) { out.push(run); run = null; }
      if (y !== null) { if (run) run.x1 = x + C2; else run = { x0: x, x1: x + C2, z0: z, z1: z + C2, y }; }
    }
    if (run) out.push(run);
  }
  return out;
}

/** A house's walls to bump into: one block, or for a house with a room (rooms.js) its four walls, open at the door. m: how far out they stand. */
function wallBoxes(h, m) {
  const W = h.w / 2 + m, D = h.dp / 2 + m; if (!ROOMED[h.id]) return [{ x: h.x, z: h.z, hw: W, hd: D, rot: h.kind === 'stilt' ? 0 : h.ry }];
  const P = loc(h.x, h.z, h.ry), t = 0.24 + m, at = (u0, u1, v0, v1) => { const [x, z] = P((u0 + u1) / 2, (v0 + v1) / 2); return { x, z, hw: (u1 - u0) / 2, hd: (v1 - v0) / 2, rot: h.ry }; };
  return [at(-W, W, -D, -D + t), at(-W, -W + t, -D, D), at(W - t, W, -D, D), at(-W, h.du - 0.62, D - t, D), at(h.du + 0.62, W, D - t, D)];
}
/** The floor of a house's room and its doorway, for cellsOf. */
const roomFloor = (h) => (ROOMED[h.id] ? [{ u0: -h.w / 2 + 0.1, u1: h.w / 2 - 0.1, v0: -h.dp / 2 + 0.1, v1: h.dp / 2 - 0.02, y: h.floor + 0.06 }] : []);

// ---------------------------------------------------------------------------------------------------------------------------------
// the plan
// ---------------------------------------------------------------------------------------------------------------------------------
/** The motu's frame: s along the rim (tangent), c across it (> 0 toward the ocean). */
function frameOf(m) {
  return {
    at: (s, c) => ({ x: m.x + m.tx * s + m.nx * c, z: m.z + m.tz * s + m.nz * c }),
    loc: (x, z) => { const dx = x - m.x, dz = z - m.z; return { s: dx * m.tx + dz * m.tz, c: dx * m.nx + dz * m.nz }; },
  };
}
/** The axis (n, s, e, w as shore.js addDock names them) closest to the way (x, z) points. */
function axisOf(x, z) { return Math.abs(x) > Math.abs(z) ? (x > 0 ? 'e' : 'w') : (z > 0 ? 's' : 'n'); }
const AX = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const rect = (x0, z0, x1, z1, y) => ({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y });

// Where along the shore (s, m) each thing stands, and how far inland (d, m from the lagoon's waterline).
const LAYOUT = {
  shore: [   // shore houses: s, d, width along the shore, depth; look (HOUSE_LOOK), du (the door across the front), seed (the dressing)
    { id: 'h1', s: 84, d: 20, w: 6.2, dp: 4.6, look: 'woven', du: 0.6, seed: 11 }, { id: 'h2', s: 70, d: 22, w: 5.6, dp: 4.4, look: 'plank', du: -0.9, seed: 12 },
    { id: 'h3', s: 56, d: 19, w: 6.0, dp: 4.4, look: 'tall', du: 0.2, seed: 13 },
    { id: 'h4', s: -46, d: 20, w: 6.4, dp: 4.8, look: 'plank', du: 1.0, seed: 14 }, { id: 'h5', s: -76, d: 21, w: 5.8, dp: 4.4, look: 'woven', du: -0.5, seed: 15 },
  ],
  stilt: [   // stilt houses over the reef flat: s, how far out (m, along the walkway's axis)
    { id: 'h6', s: -34, out: 20 }, { id: 'h7', s: -19, out: 22 }, { id: 'h8', s: 38, out: 21 },
  ],
  green: { s: 0, d: 13 }, meeting: { s: 0, d: 33, w: 15, dp: 9.5 },
  shed: { s: -62, d: 6, w: 11, dp: 5.5 }, oven: { s: -22, d: 21 }, racks: { s: 46, d: 30 }, nets: { s: 28, d: 26 },
  stall: { s: 20, d: 11, r: 3.5 }, fire: { s: 6, d: 19 }, jetty: { s: 8 }, taro: { s: -30, d: 52 }, palms: { s: 36, d: 56 }, lookout: { s: -6, c: 46, ps: -11.4, way: [[-11.6, 20], [-12.5, 25.5], [-12.5, 29], [-10.4, 33.5], [-10.2, 42]] }, beach: { s: -10 },
};

/**
 * Brightwater's plan on island record I (a ringatoll whose first motu is Brightwater's) with ground height H(x, z).
 * Returns null for any other record. Every position is in region-local metres.
 */
const SHORES = new WeakMap();   // island record -> { H, fn }: the lagoon waterline across the motu, every 2 m along it
function shoreOf(I, H, m, F) {
  const hit = SHORES.get(I); if (hit && hit.H === H) return hit.fn;
  const tab = new Map();
  const fn = (s) => {
    const k = Math.round(s / 2) * 2; if (tab.has(k)) return tab.get(k);
    const wet = (c) => { const p = F.at(k, c); return H(p.x, p.z) < 0.3; };
    let c = 0; while (c > -m.w * 2.5 && !wet(c - 4)) c -= 4;   // 4 m steps to the first water, then halve the step to 0.25 m
    for (let st = 2; st >= 0.25; st /= 2) if (!wet(c - st)) c -= st;
    tab.set(k, c); return c;
  };
  SHORES.set(I, { H, fn }); return fn;
}
/** The island build's first village step: measures the waterline in slices (pace: shore.js makePace), then works out the plan. */
export function* prepareVillage(I, H, pace) {
  if (!I || !Array.isArray(I.motu) || I.motu[0]?.id !== 'brightwater') return null;
  const m = ringPlan(I).motu[0], shoreC = shoreOf(I, H, m, frameOf(m));
  for (let s = -140; s <= 140; s += 2) { shoreC(s); if (pace && pace.due()) { yield 'village plan'; pace.resume(); } }
  const plan = villagePlan(I, H);
  if (pace) { yield 'village plan'; pace.resume(); }
  while (!plan.stepGrounds()) if (pace && pace.due()) { yield 'village grounds'; pace.resume(); }
  return plan;
}
const PLANS = new WeakMap();   // island record -> { H, plan }: the build, its clear test and the far model share one plan
export function villagePlan(I, H) {
  if (!I || !Array.isArray(I.motu) || I.motu[0]?.id !== 'brightwater') return null;
  const hit = PLANS.get(I); if (hit && hit.H === H) return hit.plan;
  const plan = makePlan(I, H); PLANS.set(I, { H, plan }); return plan;
}
function makePlan(I, H) {
  const P = ringPlan(I), m = P.motu[0], F = frameOf(m);
  // the lagoon shore: for each s, the last c (from the motu's crown toward the lagoon) where the ground is above 0.3 m
  const shoreC = shoreOf(I, H, m, F);
  const pt = (s, d) => F.at(s, shoreC(s) + d);
  const L = { x: -m.nx, z: -m.nz }, faceL = Math.atan2(L.x, L.z), faceSea = faceL + Math.PI;
  const dir = axisOf(L.x, L.z), A = AX[dir], across = { x: -A[1], z: A[0] };
  const plan = { motu: m, frame: F, shoreC, faceL, dir, houses: [], walk: [], boxes: [], obstacles: [], places: {}, routeCache: new Map(), pt };
  const place = (id, p, face, more = {}) => { plan.places[id] = { id, x: p.x, z: p.z, face, ...more }; return plan.places[id]; };
  const groundMax = (x, z, r) => { let h = -1e9; for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r * 0.7, r * 0.7], [-r * 0.7, r * 0.7], [r * 0.7, -r * 0.7], [-r * 0.7, -r * 0.7]]) h = Math.max(h, H(x + dx, z + dz)); return h; };

  // the green and the village path: a line of points 12 m in from the waterline, every 10 m along the shore
  const g = pt(LAYOUT.green.s, LAYOUT.green.d);
  place('green', g, faceSea, { spread: 3.2, ps: LAYOUT.green.s, spur: [g] });
  // (22 Dec: it bends inland behind the stall; it ran straight through the counter)
  const pathAt = (s) => pt(s, 12 + 3.8 * Math.max(0, 1 - Math.abs(s - LAYOUT.stall.s) / 10));
  // the path between two places along it: their own points and every 10 m step between
  plan.pathAt = pathAt;
  plan.pathBetween = (a, b) => { const out = [pathAt(a)], dn = Math.sign(b - a); for (let k = (dn > 0 ? Math.floor(a / 10) + 1 : Math.ceil(a / 10) - 1) * 10; dn > 0 ? k < b : k > b; k += dn * 10) out.push(pathAt(k)); if (b !== a) out.push(pathAt(b)); return out; };

  // shore houses: raised on posts, a veranda across the front and a stair down from it, their doors toward the lagoon (P14 S-04).
  // Each is one of three builds (HOUSE_LOOK): woven walls under a hipped thatch, plank walls under a gabled thatch, or a low house
  // under a tall roof whose eaves stand on posts of their own. The veranda and the stair treads are walkable (axis-aligned cells, as
  // every walk rectangle is); the walls are a box, the veranda posts obstacles. A person at home stands on the veranda by the door.
  for (const h of LAYOUT.shore) {
    const c = pt(h.s, h.d), ry = faceL + 0.06 * Math.sin(h.s * 1.7), fx = Math.sin(ry), fz = Math.cos(ry), lk = HOUSE_LOOK[h.look], P = loc(c.x, c.z, ry);
    const ver = lk.ver, du = h.du;   // veranda depth; the door's (and the stair's) offset across the front
    const vm = P(0, h.dp / 2 + ver / 2);
    const floor = Math.max(groundMax(c.x, c.z, Math.hypot(h.w, h.dp) / 2), groundMax(vm[0], vm[1], h.w / 2)) + 0.7;
    // the stair: down from the veranda's front edge toward the lagoon, treads 0.3 m apart, risers at most 0.3 m
    const v0 = h.dp / 2 + ver, footAt = (n) => { const [x, z] = P(du, v0 + n * STAIR.run + 0.15); return H(x, z); };
    let n = 2; while (n < 6 && (floor - footAt(n - 1)) / n > STAIR.rise) n++;
    const rise = (floor - footAt(n - 1)) / n;
    const treads = []; for (let k = 1; k < n; k++) treads.push({ v0: v0 + (k - 1) * STAIR.run, v1: v0 + k * STAIR.run, y: floor - k * rise });
    const [sx, sz] = P(du, v0 + (n - 1) * STAIR.run + 0.7), [dx, dz] = P(du, h.dp / 2 + 0.75);
    const foot = { x: sx, z: sz }, door = { x: dx, z: dz };
    const house = { id: h.id, kind: 'shore', look: h.look, x: c.x, z: c.z, ry, w: h.w, dp: h.dp, floor, door, foot, du, ver, treads, rise, s: h.s, seed: h.seed };
    plan.houses.push(house);
    plan.boxes.push(...wallBoxes(house, 0.1));
    // the veranda and the treads as walk cells; the veranda's posts (not where the stair comes up)
    house.walk = cellsOf(c.x, c.z, ry, [{ u0: -h.w / 2 - 0.05, u1: h.w / 2 + 0.05, v0: h.dp / 2, v1: v0, y: floor }, ...treads.map((t) => ({ u0: du - STAIR.walkW / 2, u1: du + STAIR.walkW / 2, v0: t.v0, v1: t.v1, y: t.y })), ...roomFloor(house)]);
    plan.walk.push(...house.walk);
    house.posts = [];
    for (const u of [-1, -0.33, 0.33, 1]) { const uu = u * (h.w / 2 - 0.15); if (Math.abs(uu - du) < STAIR.w / 2 + 0.15) continue; const [x, z] = P(uu, v0 - 0.12); house.posts.push({ x, z, u: uu }); plan.obstacles.push({ x, z, r: 0.13 }); }
    place(`home:${h.id}`, door, ry + Math.PI, { ps: h.s, spur: [foot, door] });
  }
  // stilt houses out over the reef flat, square to the axes, each on its own walkway from the shore
  for (const h of LAYOUT.stilt) {
    const sp = pt(h.s, 0), cx = sp.x + A[0] * h.out, cz = sp.z + A[1] * h.out, w = 5.2, dp = 4.2, ver = 1.7;
    // the walkway's root: back along the axis from the house until the ground is within a step of the deck
    let rx = cx, rz = cz, k = 0; while (k < 120 && H(rx, rz) < TUNE.deckY - 0.4) { rx -= A[0]; rz -= A[1]; k++; }
    const near = { x: cx - A[0] * (dp / 2), z: cz - A[1] * (dp / 2) }, verMid = { x: near.x - A[0] * ver / 2, z: near.z - A[1] * ver / 2 };
    const ry = Math.atan2(-A[0], -A[1]);   // the door faces back along the walkway
    plan.houses.push({ id: h.id, kind: 'stilt', x: cx, z: cz, ry, w, dp, floor: TUNE.stiltFloor, door: verMid, root: { x: rx, z: rz }, ver, du: -0.6, s: h.s, A });
    // walk: the walkway (1.6 m wide) from 1.5 m inland of the root to the veranda, and the veranda (the house's width)
    const wx0 = rx - A[0] * 1.5, wz0 = rz - A[1] * 1.5, wx1 = near.x - A[0] * ver, wz1 = near.z - A[1] * ver;
    const way = rect(wx0 - across.x * 0.8, wz0 - across.z * 0.8, wx1 + across.x * 0.8, wz1 + across.z * 0.8, TUNE.deckY);
    plan.walk.push(way, rect(wx1 - across.x * w / 2, wz1 - across.z * w / 2, near.x + across.x * w / 2, near.z + across.z * w / 2, TUNE.deckY));
    { const house = plan.houses[plan.houses.length - 1]; house.walkway = way; plan.boxes.push(...wallBoxes(house, 0)); if (ROOMED[h.id]) plan.walk.push(...cellsOf(cx, cz, ry, roomFloor(house))); }
    const rootOn = { x: rx - A[0] * 1.0, z: rz - A[1] * 1.0 };
    place(`home:${h.id}`, verMid, ry, { ps: h.s, spur: [{ x: rootOn.x, z: rootOn.z }, verMid], deck: true });
  }
  // the meeting house: open sides, a deep hipped thatch roof on posts, mats on a raised floor of coral gravel
  {
    const M = LAYOUT.meeting, c = pt(M.s, M.d), ry = faceL;
    plan.meeting = { x: c.x, z: c.z, ry, w: M.w, dp: M.dp, floor: groundMax(c.x, c.z, 6) + 0.25 };
    const fx = Math.sin(ry), fz = Math.cos(ry), rx = Math.cos(ry), rz = -Math.sin(ry);
    const posts = [];
    for (const u of [-1, -0.62, -0.2, 0.2, 0.62, 1]) for (const v of [-1, 1]) if (!(v === 1 && Math.abs(u) < 0.3)) posts.push([u * (M.w / 2 - 0.3), v * (M.dp / 2 - 0.3)]);
    for (const v of [-0.33, 0.33]) for (const u of [-1, 1]) posts.push([u * (M.w / 2 - 0.3), v * (M.dp / 2 - 0.3)]);
    plan.meeting.posts = posts.map(([u, v]) => ({ x: c.x + rx * u + fx * v, z: c.z + rz * u + fz * v }));
    for (const p of plan.meeting.posts) plan.obstacles.push({ x: p.x, z: p.z, r: 0.25 });
    // the woven panels at the back are walls; the floor, a coral gravel step above the ground, is walked on (it had no surface: you stood in it)
    for (const u of [-0.81, -0.41, 0.41, 0.81]) { const a = u * (M.w / 2 - 0.3), v = -(M.dp / 2 - 0.3); plan.boxes.push({ x: c.x + rx * a + fx * v, z: c.z + rz * a + fz * v, hw: M.w * 0.09, hd: 0.08, rot: ry }); }
    { const U = M.w / 2 + 0.6, V = M.dp / 2 + 0.6, y = plan.meeting.floor; plan.meeting.walk = cellsOf(c.x, c.z, ry, [{ u0: -U, u1: U, v0: -V, v1: V, y }, ...[-0.3, 0, 0.3].map((u) => ({ u0: u * M.w - 1.2, u1: u * M.w + 1.2, v0: V, v1: V + 0.25, y })), { u0: -U - KERB.w, u1: U + KERB.w, v0: -V - KERB.w, v1: V + KERB.w, y: y - KERB.d }]); plan.walk.push(...plan.meeting.walk); }
    place('meeting', c, ry + Math.PI, { spread: 3.6, ps: 0, spur: [g, c] });
  }
  // the canoe shed on the beach: open toward the lagoon, a back wall, two canoes on chocks
  {
    const D = LAYOUT.shed, c = pt(D.s, D.d), ry = faceL, fx = Math.sin(ry), fz = Math.cos(ry);
    const door = { x: c.x + fx * (D.dp / 2 + 0.2), z: c.z + fz * (D.dp / 2 + 0.2) }, slip = pt(D.s, 1.5);
    plan.shed = { x: c.x, z: c.z, ry, w: D.w, dp: D.dp, door, slip: { x: slip.x, z: slip.z, ry }, floor: groundMax(c.x, c.z, 5) };
    plan.boxes.push({ x: c.x - fx * (D.dp / 2), z: c.z - fz * (D.dp / 2), hw: D.w / 2, hd: 0.2, rot: ry });   // the back wall
    for (const u of [-1, 1]) for (const v of [-1, 1]) plan.obstacles.push({ x: c.x + Math.cos(ry) * u * (D.w / 2 - 0.2) + fx * v * (D.dp / 2 - 0.2), z: c.z - Math.sin(ry) * u * (D.w / 2 - 0.2) + fz * v * (D.dp / 2 - 0.2), r: 0.22 });
    // the canoes: two in the shed on chocks, one drawn up by the slip (canoeShed and dressVillage draw these), solid along the hull and the float
    { const S0 = loc(c.x, c.z, ry), S1 = loc(slip.x, slip.z, ry), len = Math.min(D.dp + 1.2, 6.5);
      plan.shed.canoes = [...[-2.2, 2.4].map((u) => { const [x, z] = S0(u, 0.1); return { x, z, ry, len, u }; }), (() => { const [x, z] = S1(3.5, 0.5); return { x, z, ry: ry + 0.15, len: 6.2 }; })()];
      for (const q of plan.shed.canoes) { const [x, z] = loc(q.x, q.z, q.ry)(-1.75, 0.08); plan.boxes.push({ x: q.x, z: q.z, hw: 0.36, hd: q.len / 2 - 0.1, rot: q.ry }, { x, z, hw: 0.14, hd: 1.7, rot: q.ry }); } }
    plan.boxes.push(...shedSolid('brightwater', plan.shed)); plan.shedGround = shedGround(plan.shed);
    const [wx, wz] = loc(c.x, c.z, ry)(-0.3, D.dp / 2 + 0.95), work = { x: wx, z: wz }, side = [pt(D.s + 6.7, 10), pt(D.s + 6.7, 1.9), pt(D.s + 1.2, 1.7)];   // round the end of the shed (22 Dec: the way in went through its back wall)
    place('shed', work, ry + Math.PI, { spread: 1.2, ps: D.s + 6.7, spur: [...side, work] });   // people work before the bows, between the two hulls
    place('slip', slip, ry, { spread: 1.2, ps: D.s + 6.7, spur: [...side, slip] });
  }
  // the earth oven and its shelter, the fish racks, the net-mending shade, the taro patch, the palm grove, the lookout
  { const c = pt(LAYOUT.oven.s, LAYOUT.oven.d); plan.oven = { x: c.x, z: c.z, ry: faceL }; plan.obstacles.push({ x: c.x, z: c.z, r: 1.3 });
    const o = { x: c.x + Math.sin(faceL) * 3.0, z: c.z + Math.cos(faceL) * 3.0 }; place('oven', o, faceL + Math.PI, { spread: 2.6, ps: LAYOUT.oven.s, spur: [o] }); }
  { const c = pt(LAYOUT.racks.s, LAYOUT.racks.d); plan.racks = { x: c.x, z: c.z, ry: faceL + Math.PI / 2, len: 9 };
    const rx = Math.cos(faceL), rz = -Math.sin(faceL);   // along the shore, as racks() draws them (they were a quarter turn off: you walked through the poles)
    for (const u of [-4.5, -1.5, 1.5, 4.5]) plan.obstacles.push({ x: c.x + rx * u, z: c.z + rz * u, r: 0.2 });
    const o = { x: c.x + Math.sin(faceL) * 1.6, z: c.z + Math.cos(faceL) * 1.6 }; place('racks', o, faceL + Math.PI, { spread: 2.5, ps: LAYOUT.racks.s, spur: [o] }); }
  { const c = pt(LAYOUT.nets.s, LAYOUT.nets.d); plan.nets = { x: c.x, z: c.z }; place('nets', c, faceL, { spread: 2.2, ps: LAYOUT.nets.s, spur: [c] }); }
  { const c = pt(LAYOUT.taro.s, LAYOUT.taro.d); plan.taro = { x: c.x, z: c.z, r: 7 }; place('taro', c, faceL, { spread: 3, ps: LAYOUT.taro.s, spur: [pt(LAYOUT.taro.s, 32), c] }); }
  { const c = pt(LAYOUT.palms.s, LAYOUT.palms.d); plan.palms = { x: c.x, z: c.z, r: 14 }; place('palms', c, faceL, { spread: 4, ps: LAYOUT.palms.s, spur: [pt(LAYOUT.palms.s, 32), c] }); }
  { const L2 = LAYOUT.lookout, c = F.at(L2.s, L2.c); // (22 Dec: round the end of the meeting house, not under it, then the trodden track over the ridge: ringatoll.js trail() paints the very same line, plan.lane)
    const way = L2.way.map(([s, d]) => pt(s, d)), last = F.loc(way[way.length - 1].x, way[way.length - 1].z), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    plan.lane = { from: last.c, s: (q) => last.s + (L2.s - last.s) * sm(last.c, last.c + 18, q) + 5 * Math.sin(q * 0.07 + L2.s) * sm(last.c, last.c + 15, q) * sm(44, 32, q) };
    for (let q = last.c + 4; q < L2.c - 2; q += 4) way.push(F.at(plan.lane.s(q), q));
    place('lookout', c, faceSea, { spread: 3, ps: L2.ps, spur: [...way, c] }); }
  { const c = pt(LAYOUT.beach.s, 3); place('beach', c, faceL, { spread: 3.5, ps: LAYOUT.beach.s, spur: [c] }); }
  // the stall by the green, facing the lagoon (P14 S-07): a thatched market stall, its counter between the keeper (1.2 m behind the
  // middle) and the customer. Its own colliders go apart from the plan's (plan.stallBuild; the plan's boxes keep clear of STALL).
  { const c = pt(LAYOUT.stall.s, LAYOUT.stall.d); plan.stall = { x: c.x, z: c.z, ry: faceL, r: LAYOUT.stall.r };
    const o = { x: c.x - Math.sin(faceL) * 1.2, z: c.z - Math.cos(faceL) * 1.2 }; const by = pt(LAYOUT.stall.s + 2.7, LAYOUT.stall.d + 1.2); place('stall', o, faceL, { ps: LAYOUT.stall.s + 3, spur: [by, o] });   // in at the side, between the posts
    const P = loc(c.x, c.z, faceL), [kx, kz] = P(0, STALL_K.counter[0] / 2 + STALL_K.counter[1] / 2);
    plan.stallBuild = { boxes: [{ x: kx, z: kz, hw: STALL_K.hw - 0.1, hd: (STALL_K.counter[1] - STALL_K.counter[0]) / 2, rot: faceL }], obstacles: [] };
    for (const u of [-1, 1]) for (const v of STALL_K.posts) { const [x, z] = P(u * STALL_K.hw, v); plan.stallBuild.obstacles.push({ x, z, r: 0.12 }); } }
  // the fire pit off the green, toward the meeting house and clear of every route: lit of an evening (village-lights.js)
  { const c = pt(LAYOUT.fire.s, LAYOUT.fire.d); plan.fire = { x: c.x, z: c.z }; plan.obstacles.push({ x: c.x, z: c.z, r: 0.85 }); }
  // the jetty: from the shore straight out along the axis until a boat lies in 3.1 m at the lowest spring tide alongside its head
  // (as the home atoll's dock, islands/atoll.js DOCK_LAT). Across the reef flat it is a causeway of coral rubble; the last part,
  // over the drop to the lagoon floor, is a timber jetty (shore.js addDock: its walk, posts and berth for docking.js).
  {
    const sp = pt(LAYOUT.jetty.s, 4);
    let rx = sp.x, rz = sp.z; for (let i = 0; i < 120 && H(rx, rz) > 0.55; i++) { rx += A[0]; rz += A[1]; }
    const deepAt = (len) => { const a = len + 2 - 1.5, px = -A[1], pz = A[0]; return Math.max(H(rx + A[0] * a + px * 4.3, rz + A[1] * a + pz * 4.3), H(rx + A[0] * a - px * 4.3, rz + A[1] * a - pz * 4.3)); };
    let len = 6; while (len < 170 && (H(rx + A[0] * len, rz + A[1] * len) > -2.4 || deepAt(len) > -1.15 - 3.1)) len += 1;
    let cl = 0; while (cl < len && H(rx + A[0] * cl, rz + A[1] * cl) > -1.6) cl += 1;   // the causeway: across the flat
    cl = Math.max(0, Math.min(cl - 4, len + 3 - 16));                                    // the timber part is 16 m or more
    const dx0 = rx + A[0] * (cl - 1), dz0 = rz + A[1] * (cl - 1), dLen = len + 3 - cl, top = 1.1 + 0.06;   // addDock's deck top (y 1.1 + 0.06)
    plan.jetty = { root: { x: rx - A[0] * 3, z: rz - A[1] * 3 }, cause: cl, x0: dx0, z0: dz0, dir, len: dLen, y: top,
      end: { x: dx0 + A[0] * (dLen - 1.7), z: dz0 + A[1] * (dLen - 1.7) } };
    const P2 = (x, z, a, c) => [x + A[0] * a - A[1] * c, z + A[1] * a + A[0] * c];
    const [cx0, cz0] = P2(rx, rz, -3, -1.3), [cx1, cz1] = P2(rx, rz, cl - 0.5, 1.3);
    // the head (the wide part a boat lies against, docking.js berths) runs the jetty's length but for an 8 m neck off the causeway
    // (P14 S-08: it was the last 3.4 m of a 24 m jetty, so only the tip took a boat)
    const head = Math.max(3.4, dLen - 8); plan.jetty.head = head;
    const [wx0, wz0] = P2(dx0, dz0, 0, -1.1), [ex, ez] = P2(dx0, dz0, dLen - head, 1.1), [hx0, hz0] = P2(dx0, dz0, dLen - head, -2.1), [hx1, hz1] = P2(dx0, dz0, dLen, 2.1);
    plan.jettyWalk = [rect(wx0, wz0, ex, ez, top), rect(hx0, hz0, hx1, hz1, top)];   // as shore.js addDock makes them
    plan.causeway = rect(cx0, cz0, cx1, cz1, top);
    plan.walk.push(plan.causeway);
    // coral-block steps down both sides of the causeway where it leaves the shore (P14 S-11: from the green it stood 0.7 m proud with
    // no way up but its root): three treads a side, each 0.5 m wide, 0.28 m apart; where the beach is higher the ground is the tread
    plan.causeSteps = [];
    for (const c of [-1, 1]) for (const [k, c0] of [[1, 1.3], [2, 1.8], [3, 2.3]]) {
      let se = 2; while (se < 16 && H(...P2(rx, rz, se, c * (c0 + 0.5))) > -0.6) se += 1;   // each side out into the shallows (you wade up 0.7 m)
      const [ax, az] = P2(rx, rz, -3, c * c0), [bx, bz] = P2(rx, rz, se, c * (c0 + 0.5)), r = rect(ax, az, bx, bz, top - k * 0.28);
      plan.causeSteps.push({ ...r, side: c, k }); plan.walk.push(r);
    }
    // lanterns on posts (P14 S-02): at the jetty's head, where the timber begins, half way along the causeway and at its shore end
    plan.jettyLamps = [[dx0, dz0, dLen - 0.45, -1.45, top], [dx0, dz0, 0.6, -0.95, top], [rx, rz, cl / 2, -1.05, top], [rx, rz, -3.6, 1.95, null]]
      .map(([x, z, a, c, y]) => { const [px, pz] = P2(x, z, a, c), s = c > 0 ? 1 : -1; return { x: px, z: pz, y: y ?? H(px, pz), ry: Math.atan2(s * A[1], -s * A[0]) }; });   // the bracket toward the middle
    for (const l of plan.jettyLamps) plan.obstacles.push({ x: l.x, z: l.z, r: 0.14 });
    const root = { x: rx - A[0] * 4, z: rz - A[1] * 4 }, on = { x: rx + A[0] * 2, z: rz + A[1] * 2 };
    place('jetty', on, Math.atan2(A[0], A[1]), { deck: true, ps: LAYOUT.jetty.s, spur: [root, on] });
    place('jettyEnd', plan.jetty.end, Math.atan2(A[0], A[1]), { deck: true, spread: 1.4, ps: LAYOUT.jetty.s, spur: [root, on, plan.jetty.end] });
  }
  // two more places on the green (22 Dec): the seat round the sea almond and the drum corner by the fire (village-green.js)
  { const c = pt(-8.6, 17.4); place('tree', c, faceL, { ps: -8.6, spur: [c], grounds: true }); }
  { const c = pt(10.6, 19.0); place('drums', c, Math.atan2(plan.fire.x - c.x, plan.fire.z - c.z), { ps: 11.4, spur: [c], grounds: true }); }
  plan.centre = g; plan.H = H;
  Object.assign(plan, planting(plan, I, H));
  // plan.grounds (the green, the paths, the yards, the canoes, the nets, the path lanterns, and their colliders) and plan.lights are
  // worked out when first asked for: the ground's colour needs only the rest, and the island build does the grounds in slices first
  let grounds = null, lights = null, job = null;   // job: the grounds' steps, shared by the island build and the lights (village-lights.js), whichever gets there first
  Object.defineProperty(plan, 'grounds', { enumerable: true, get: () => { while (!plan.stepGrounds()); return grounds; } });
  plan.stepGrounds = () => { if (grounds) return true; const s = (job || (job = planSteps(plan, H))).next(); if (s.done) { grounds = s.value; job = null; } return !!grounds; };
  Object.defineProperty(plan, 'lights', { enumerable: true, get: () => lights || (lights = lightsOf(plan)) });
  plan.hasGrounds = () => !!grounds;
  for (const p of Object.values(plan.places)) p.route = routeBetween(plan, 'green', p.id);   // from the green (the tests walk these)
  return plan;
}

/** The taro patch's leaves and the ten palms along the village (pure: the same random sequence, and so the same palms, as ever). */
function planting(plan, I, H) {
  const rng = mulberry((I.seed || 1) * 977 + 23), taroLeaves = [], palmTrees = [];
  for (let i = 0; i < 30; i++) { const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * plan.taro.r, x = plan.taro.x + Math.sin(a) * r, z = plan.taro.z + Math.cos(a) * r, h = H(x, z); if (h > 0.6) taroLeaves.push({ x, y: h - 0.05, z, ry: rng() * 6.3, s: 1.1 + rng() * 0.5 }); }
  const busy = (x, z, r) => plan.houses.some((h) => Math.hypot(h.x - x, h.z - z) < (h.kind === 'shore' ? Math.hypot(h.w / 2 + 1.3, h.dp / 2 + h.ver + 1.5) : Math.max(h.w, h.dp) / 2) + r) ||
    Math.hypot(plan.fire.x - x, plan.fire.z - z) < 3.4 + r || Math.hypot(plan.meeting.x - x, plan.meeting.z - z) < plan.meeting.w / 2 + r ||
    Math.hypot(plan.shed.x - x, plan.shed.z - z) < plan.shed.w / 2 + r || Math.hypot(plan.stall.x - x, plan.stall.z - z) < plan.stall.r + r ||
    Object.values(plan.places).some((p) => !p.grounds && Math.hypot(p.x - x, p.z - z) < 3.5 + r) || [plan.oven, plan.racks, plan.nets].some((q) => Math.hypot(q.x - x, q.z - z) < 5 + r);
  for (let i = 0; i < 120 && palmTrees.length < 10; i++) {
    const s = -120 + rng() * 240, d = 4 + rng() * 38, p = plan.pt(s, d), h = H(p.x, p.z);
    if (h < 0.8 || busy(p.x, p.z, 2.5) || Math.abs(d - 12) < 2.5) continue;
    palmTrees.push({ key: 'palm' + ((rng() * 4) | 0), x: p.x, y: h - 0.1, z: p.z, ry: rng() * 6.3, s: 0.85 + rng() * 0.35, r: 0.45 });
  }
  return { taroLeaves, palmTrees };
}

/**
 * The village's lights (P14 S-02), pure from the plan: [{ x, y, z, kind, r, owner }]. kind 'lantern' (a hanging or post lantern; y
 * its flame), 'fire' (the fire pit; y the ground), 'ember' (the earth oven). owner: the house whose evening it follows, or null for
 * the lanterns lit from dusk to dawn; fy: the floor, deck or ground its light falls on. And each house's lit openings: house.glow = [{ x, y, z, ry, w, h }] (a pane of light just
 * inside a door or window, facing out).
 */
function lightsOf(plan) {
  const out = [], H = plan.H, M = plan.meeting, T = plan.stall;
  for (const l of plan.jettyLamps) out.push({ x: l.x + Math.sin(l.ry) * LAMP.arm, y: l.y + LAMP.post - 0.18, z: l.z + Math.cos(l.ry) * LAMP.arm, kind: 'lantern', r: 9, owner: null, fy: l.y });
  { const P = loc(M.x, M.z, M.ry); for (const u of [-0.28, 0.28]) { const [x, z] = P(u * M.w, M.dp / 2 - 0.3); out.push({ x, y: M.floor + 2.25, z, kind: 'lantern', r: 10, owner: null, fy: M.floor }); } }
  { const P = loc(T.x, T.z, T.ry), [x, z] = P(1.05, STALL_K.posts[1] + 0.05); out.push({ x, y: H(T.x, T.z) + 1.95, z, kind: 'lantern', r: 8, owner: null, fy: H(T.x, T.z) }); }
  // the lanterns along the shore path, at the slip and on the far beach (22 Dec): a light every 18 m or less from end to end, all night
  for (const l of plan.grounds.lamps) out.push({ x: l.x + Math.sin(l.ry) * PLAMP.arm, y: l.y + PLAMP.glass, z: l.z + Math.cos(l.ry) * PLAMP.arm, kind: 'lamp', r: 8, owner: null, fy: l.y });
  out.push({ x: M.x, y: M.floor + 2.35, z: M.z, kind: 'lamp', r: 10, owner: null, fy: M.floor });   // one hung in the middle of the meeting house: the hall glows across the lagoon
  { const l = shedLamp('brightwater', plan.shed), g = H(l.x, l.z); out.push({ x: l.x, y: g + l.h, z: l.z, kind: 'lamp', r: 8, owner: null, fy: g, pull: 0.3, reach: 11, k: 0.3 }); }   // in the canoe shed
  out.push({ x: plan.fire.x, y: H(plan.fire.x, plan.fire.z), z: plan.fire.z, kind: 'fire', r: 11, owner: null, fy: H(plan.fire.x, plan.fire.z) });
  out.push({ x: plan.oven.x, y: H(plan.oven.x, plan.oven.z), z: plan.oven.z, kind: 'ember', r: 4, owner: null, fy: H(plan.oven.x, plan.oven.z) });
  { const P = loc(M.x, M.z, M.ry); M.glow = [-0.81, -0.41, 0.41, 0.81].map((u) => { const [x, z] = P(u * (M.w / 2 - 0.3), -(M.dp / 2 - 0.3) + 0.05); return { x, y: M.floor + 0.55, z, ry: M.ry, w: M.w * 0.18, h: 1.8 }; }); }
  for (const h of plan.houses) {
    const P = loc(h.x, h.z, h.ry), y = h.floor;
    if (h.kind === 'shore') {
      const lk = HOUSE_LOOK[h.look], v0 = h.dp / 2 + h.ver, wu = h.du > 0 ? -h.w / 2 + 1.25 : h.w / 2 - 1.25;
      { const [x, z] = P(h.du + (h.du > 0 ? -0.9 : 0.9), v0 - 0.25); out.push({ x, y: y + lk.wallH - 0.4, z, kind: 'lantern', r: 7, owner: h.id, fy: y }); }
      const [dx, dz] = P(h.du, doorGlow(h)), [wx, wz] = P(wu, h.dp / 2 + 0.03);
      h.glow = [{ x: dx, y: y + 0.05, z: dz, ry: h.ry, w: 0.86, h: 1.72 }, { x: wx, y: y + 0.85, z: wz, ry: h.ry, w: 0.8, h: 0.55 }];
    } else {
      { const [x, z] = P(h.w / 2 - 0.35, h.dp / 2 + h.ver - 0.2); out.push({ x, y: TUNE.deckY + 1.85, z, kind: 'lantern', r: 7, owner: h.id, fy: TUNE.deckY }); }
      const [dx, dz] = P(-0.6, doorGlow(h)), [wx, wz] = P(1.2, h.dp / 2 + 0.03);
      h.glow = [{ x: dx, y: y + 0.05, z: dz, ry: h.ry, w: 0.86, h: 1.7 }, { x: wx, y: y + 0.85, z: wz, ry: h.ry, w: 0.75, h: 0.5 }];
      { const open = ROOMED[h.id], [sx, sz] = open ? P(1.05, h.dp / 2 - 0.17) : P(0, -h.dp / 2 - 0.03); h.glowSea = [{ x: sx, y: y + (open ? 0.5 : 0.8), z: sz, ry: h.ry + Math.PI, w: open ? 2.2 : 1.3, h: open ? 1.2 : 0.62 }]; }   // the window on the lagoon (22 Dec: from the water the stilt houses showed no light)
    }
  }
  return out;
}
const doorGlow = (h) => (ROOMED[h.id] ? -h.dp / 2 + 0.17 : h.dp / 2 - 0.1);   // the pane of light in a doorway: just inside it, or on a room's back wall behind the room's own lining
const LAMP = { post: 2.35, arm: 0.35 };   // m: a lantern post's height to its bracket, and how far out the lantern hangs

/** Points along a route list, every `step` metres (for the tests). */
export function routePoints(route, step = 1) {
  const out = [];
  for (let i = 1; i < route.length; i++) { const a = route[i - 1], b = route[i], d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(d / step)); for (let k = 0; k <= n; k++) out.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }); }
  return out;
}

/** (x, z) -> true inside the village's footprint: the motu's own palms and scrub leave room for it. */
export function villageClear(I, H) {
  const plan = villagePlan(I, H); if (!plan) return Object.assign(() => false, { on: false });
  const F = plan.frame, keep = [plan.palms, plan.taro];
  return Object.assign((x, z) => {
    const q = F.loc(x, z); if (q.s < -128 || q.s > 128) return false;
    const d = q.c - plan.shoreC(q.s);
    if (d > 44) return false;
    for (const k of keep) if (k && Math.hypot(x - k.x, z - k.z) < k.r) return false;
    return true;
  }, { on: true });
}

/** The canoe shed's floor and the working ground beside it, trodden bare: circles [x, z, r]. */
const shedGround = (D) => [[-3.4, 0, 3.4], [0, -0.4, 3.4], [3.4, 0, 3.4], [7.6, 3.0, 3.4], [7.6, -2.6, 2.6]].map(([u, v, r]) => [...loc(D.x, D.z, D.ry)(u, v), r]);
/**
 * The trodden ground of the village (P14 S-04): (x, z) -> 0..1, how worn to bare sand the grass is there, for the island's ground
 * colour (ringatoll.js shape().color; no triangles). The village path along the shore, a track from it to every door, the meeting
 * house, the oven, the racks, the stall and the causeway; swept patches on the green, round the fire, the oven and the stall.
 * Null for a record with no village. Pure: the same plan, the same ground.
 */
export function villageGround(I, H) {
  const plan = villagePlan(I, H); if (!plan) return null;
  const segs = [], discs = [], seg = (a, b, w) => segs.push([a.x, a.z, b.x, b.z, w]);
  for (let s = -90; s < 92; s += 6) seg(plan.pathAt(s), plan.pathAt(s + 6), 1.35);
  for (const p of Object.values(plan.places)) {
    if (p.id === 'lookout' || p.id === 'palms' || p.id === 'taro') continue;
    let a = plan.pathAt(p.ps); for (const b of p.spur) { if (p.deck && b === p.spur[p.spur.length - 1] && p.spur.length > 1) break; seg(a, b, 1.1); a = b; }
  }
  for (const h of plan.houses) if (h.kind === 'shore') discs.push([h.foot.x, h.foot.z, 1.6]);
  discs.push([plan.centre.x, plan.centre.z, 6.5], [plan.fire.x, plan.fire.z, 3.6], [plan.oven.x, plan.oven.z, 3.4], [plan.stall.x, plan.stall.z, 3.8],
    [plan.racks.x, plan.racks.z, 3], [plan.shed.door.x, plan.shed.door.z, 3.5], ...shedGround(plan.shed), [plan.jetty.root.x, plan.jetty.root.z, 2.6]);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const grow = (x, z, r) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); };
  for (const q of segs) { grow(q[0], q[1], q[4] + 1); grow(q[2], q[3], q[4] + 1); }
  for (const q of discs) grow(q[0], q[1], q[2] + 1);
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return (x, z) => {
    if (x < x0 || x > x1 || z < z0 || z > z1) return 0;
    let k = 0;
    for (const [ax, az, bx, bz, w] of segs) {
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz, t = L2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)) : 0;
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < w) k = Math.max(k, 1 - sm(w * 0.45, w, d));
    }
    for (const [cx, cz, r] of discs) { const d = Math.hypot(x - cx, z - cz); if (d < r) k = Math.max(k, 0.85 * (1 - sm(r * 0.55, r, d))); }
    return k;
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// the models (all into the island's merged props mesh, vertex colours)
// ---------------------------------------------------------------------------------------------------------------------------------
const C = S.C;
const COL = {
  weave: C('#d9bd85'), weaveD: C('#b3925c'), board: C('#b89c74'), boardD: C('#8a6c4c'), washA: C('#a9cfd0'), washB: C('#e2b9a2'),
  tapa: C('#c9a77a'), tapaD: C('#8e4f34'), cloth: C('#d9d2bf'), dark: C('#2b231c'), iron: C('#3a3532'), glass: C('#f2dca0'),
  jar: C('#a0583a'), jarD: C('#7a3f2a'), wood: C('#8a6a4a'), awnA: C('#e8e0c8'), awnB: C('#c2593c'), fishB: C('#8fb0c4'),
  coco: C('#7a5636'), taro: C('#9a7a8a'), floatA: C('#e86f3d'), floatB: C('#f2e9d8'), lure: C('#e0c040'), basketD: C('#a7834a'),
  coralStone: C('#e8dcc4'), ash: C('#4a4440'),
  post: C('#6e4a30'), postL: C('#8a6040'), floor: C('#a07a52'), plank: C('#b08a5e'), wall: C('#d8c296'), wallD: C('#c4ab7c'), door: C('#4a3424'),
  thatch: C('#c7a467'), thatchD: C('#a8874e'), ridge: C('#8e6e3e'), mat: C('#d9bf7a'), matD: C('#c49a52'), gravel: C('#e8e0cc'),
  stone: C('#8c8478'), stoneD: C('#6e665c'), ember: C('#5a4030'), hull: C('#5e4430'), hullL: C('#7c5a3c'), float: C('#8a6a48'),
  fish: C('#c8c2b0'), rope: C('#cdb88a'), leaf: C('#5e9a4a'), leafD: C('#3f7a3a'), basket: C('#c9a25e'),
};
// a hipped roof: a unit box base (-0.5..0.5 in x and z) rising to a ridge along x at y = 1; `ridge` the ridge's half length
function hipGeo(ridge) {
  const r = ridge, v = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5], [-r, 1, 0], [r, 1, 0]];
  const f = [[0, 4, 5], [0, 5, 1], [2, 5, 4], [2, 4, 3], [3, 4, 0], [1, 5, 2]];
  const pos = []; for (const t of f) for (const i of t) pos.push(...v[i]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g;
}
const HIP = hipGeo(0.32), GABLE = hipGeo(0.5);
// a post without the ends nobody sees (P14's were closed cylinders, 20 triangles): open under a roof or a deck (10), capped where its top shows (13)
const POST_OPEN = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).translate(0, 0.5, 0);
const POST_CAP = (() => { const g = new THREE.BufferGeometry(), q = POST_OPEN.toNonIndexed().attributes.position.array, v = (k) => [Math.sin(k / 5 * Math.PI * 2), 1, Math.cos(k / 5 * Math.PI * 2)];
  g.setAttribute('position', new THREE.Float32BufferAttribute([...q, ...[1, 2, 3].flatMap((k) => [...v(0), ...v(k), ...v(k + 1)])], 3)); return g; })();
const { box, cyl, mat: M4 } = S;
const post = (b, x, y0, z, y1, r = 0.11, col = COL.post, cap = false) => b.add(cap ? POST_CAP : POST_OPEN, M4(x, y0, z, 0, 0, 0, r, y1 - y0, r), col);
const roof = (b, geo, x, y, z, ry, w, h, d, col = COL.thatch) => b.add(geo, M4(x, y, z, 0, ry, 0, w, h, d), (v) => (v.y > y + h * 0.85 ? COL.ridge : col), { double: true, jitter: 0.08 });
/** local (u along the house's width, v toward its front) -> world */
const loc = (x, z, ry) => { const fx = Math.sin(ry), fz = Math.cos(ry), rx = Math.cos(ry), rz = -Math.sin(ry); return (u, v) => [x + rx * u + fx * v, z + rz * u + fz * v]; };

/** A local frame on builder b at (x, z) turned by ry: u across, v to the front, y absolute. */
function frame(b, x, z, ry) {
  const P = loc(x, z, ry);
  return {
    P,
    box: (u, y, v, su, sy, sv, col, rx = 0, rz = 0, o) => { const [px, pz] = P(u, v); box(b, px, y, pz, su, sy, sv, col, ry, rx, rz, o); },
    wall: (u, y, v, su, sy, sv, col, o) => { const [px, pz] = P(u, v); b.add(SIDES, M4(px, y, pz, 0, ry, 0, su, sy, sv), col, o); },
    rail: (u, y, v, su, sy, sv, col) => { const [px, pz] = P(u, v); b.add(RAILZ, M4(px, y, pz, 0, ry, 0, su, sy, sv), col); },
    turned: (u, y, v, su, sy, sv, col, dry) => { const [px, pz] = P(u, v); box(b, px, y, pz, su, sy, sv, col, ry + dry); },
    post: (u, v, y0, y1, r = 0.1, col = COL.post, cap = false) => { const [px, pz] = P(u, v); post(b, px, y0, pz, y1, r, col, cap); },
    ico: (u, y, v, sx, sy, sz, col, a = 0) => { const [px, pz] = P(u, v); lump(b, px, y, pz, sx * 1.02, sy * 1.02, sz * 1.02, col.clone().multiplyScalar(0.9), col, mulberry(((px * 31 + pz * 17 + a * 7) * 10) | 0)); },
    cylY: (u, y, v, r, h, col) => { const [px, pz] = P(u, v); b.add(POST_CAP, M4(px, y, pz, 0, 0, 0, r, h, r), col); },
  };
}
// a wall's paint: darker at its foot, lighter under the eaves (woven pandanus or weathered boards)
const wallPaint = (y0, lo, hi) => (v) => (v.y < y0 + 0.35 ? lo : hi);
/** A thatched roof over a box of w x d at height y (ridge along u): the thatch, a darker underlayer at the eave, a ridge cap. */
function thatch(F, cx, cz, ry, geo, y, w, d, rh, ridgeL) {
  roof(F.b, geo, cx, y, cz, ry, w, rh, d);
  F.b.add(geo, M4(cx, y - 0.14, cz, 0, ry, 0, w + 0.12, rh * 0.96, d + 0.12), COL.thatchD, { double: true });   // the thatch's thickness at the eave
  const [px, pz] = [cx, cz]; box(F.b, px, y + rh + 0.06, pz, w * ridgeL + 0.3, 0.16, 0.26, COL.ridge, ry);   // the ridge cap
}
/** A lantern hung (or on a bracket) with its flame at (x, y, z): a cap, a frame of four bars round a pale glass, a hook. */
const lantern = (b, x, y, z, ry = 0) => lampHead(b, x, y, z, ry, 0.12);
/** A lantern post on the ground or a deck at (x, gy, z): a pole, a bracket and the lantern under it. */
function lampPost(b, x, gy, z, ry) {
  post(b, x, gy - 0.3, z, gy + LAMP.post + 0.1, 0.07, COL.postL, true);
  const fx = Math.sin(ry), fz = Math.cos(ry);
  box(b, x + fx * 0.2, gy + LAMP.post + 0.05, z + fz * 0.2, 0.06, 0.06, 0.5, COL.post, ry);
  lantern(b, x + fx * LAMP.arm, gy + LAMP.post - 0.18, z + fz * LAMP.arm, ry);
}

// a rail between two posts: a box with no ends (8 of 12)
const RAILZ = (() => { const g = new THREE.BufferGeometry(), p = S.unitBox.toNonIndexed().attributes.position.array, out = []; for (let t = 0; t < p.length; t += 9) if (!(p[t + 2] === p[t + 5] && p[t + 2] === p[t + 8])) out.push(...p.slice(t, t + 9)); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); return g; })();
// a wall or an upright whose top and bottom are inside something: a box's four sides (8 triangles of 12)
const SIDES = (() => { const g = new THREE.BufferGeometry(), p = S.unitBox.toNonIndexed().attributes.position.array, out = []; for (let t = 0; t < p.length; t += 9) if (!(p[t + 1] === p[t + 4] && p[t + 1] === p[t + 7])) out.push(...p.slice(t, t + 9)); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); return g; })();
function shoreHouse(b, h, H) {
  const F = frame(b, h.x, h.z, h.ry), y = h.floor, lk = HOUSE_LOOK[h.look], wH = lk.wallH, w = h.w, dp = h.dp, ver = h.ver, v0 = dp / 2 + ver, rng = mulberry(h.seed * 101 + 7);
  F.b = b;
  const woven = lk.walls === 'woven', lo = woven ? COL.weaveD : COL.boardD, hi = woven ? COL.weave : ((h.seed >> 1) % 2 ? COL.washB : COL.washA);
  // piles under the house (to the floor) and the veranda's posts (to the eaves)
  for (const u of [-1, 0, 1]) for (const v of [-1, 1]) { const uu = u * (w / 2 - 0.2), vv = v * (dp / 2 - 0.2); const [x, z] = F.P(uu, vv); post(b, x, H(x, z) - 0.3, z, y - 0.1, 0.12); }
  for (const p of h.posts) post(b, p.x, H(p.x, p.z) - 0.3, p.z, y + wH + 0.05, 0.1, COL.postL);
  // the floor and the veranda's deck, a bearer under its front edge
  F.box(0, y - 0.08, ver / 2, w + 0.24, 0.16, dp + ver + 0.04, COL.plank, 0, 0, { jitter: 0.08 });
  F.box(0, y - 0.24, v0 - 0.12, w + 0.1, 0.16, 0.16, COL.post);
  // walls: back, sides, and the front in three pieces round a real doorway; corner posts; two battens across the woven front
  const wall = wallPaint(y, lo, hi), wy = y + wH / 2, d0 = h.du - 0.48, d1 = h.du + 0.48, dTop = 1.86;
  F.wall(0, wy, -dp / 2 + 0.06, w, wH, 0.12, wall, { jitter: 0.05 });
  for (const s of [-1, 1]) F.wall(s * (w / 2 - 0.06), wy, 0, 0.12, wH, dp - 0.1, wall, { jitter: 0.05 });
  F.wall((-w / 2 + d0) / 2, wy, dp / 2 - 0.06, d0 + w / 2, wH, 0.12, wall, { jitter: 0.05 });
  F.wall((w / 2 + d1) / 2, wy, dp / 2 - 0.06, w / 2 - d1, wH, 0.12, wall, { jitter: 0.05 });
  F.box(h.du, y + (dTop + wH) / 2, dp / 2 - 0.06, 0.96, wH - dTop, 0.12, hi);
  for (const s of [-1, 1]) for (const t of [-1, 1]) F.wall(s * (w / 2 - 0.04), wy, t * (dp / 2 - 0.04), 0.16, wH + 0.02, 0.16, COL.post);
  if (woven) for (const by of h.look === 'tall' ? [] : [0.55, 1.45]) F.box(0, y + by, dp / 2 + 0.01, w + 0.04, 0.07, 0.05, COL.postL);
  else for (let i = 0; i < 4; i++) { const u = -w / 2 + 0.45 + i * (w - 0.9) / 3; if (u > d0 - 0.15 && u < d1 + 0.15) continue; F.wall(u, wy, dp / 2 + 0.01, 0.06, wH, 0.04, COL.boardD); }
  // the doorway: jambs and a lintel, the door leaf swung in, a bark-cloth curtain inside
  for (const s of [d0 - 0.05, d1 + 0.05]) F.wall(s, y + dTop / 2, dp / 2 - 0.02, 0.1, dTop, 0.18, COL.post);
  F.box(h.du, y + dTop + 0.05, dp / 2 - 0.02, 1.16, 0.1, 0.2, COL.post);
  if (!ROOMED[h.id]) { const a = 1.15, hx = d1, hz = dp / 2 - 0.1, cu = hx - Math.cos(a) * 0.44, cv = hz - Math.sin(a) * 0.44; F.turned(cu, y + 0.9, cv, 0.88, 1.76, 0.05, COL.door, -a); }
  if (!ROOMED[h.id]) F.box(h.du, y + 0.95, dp / 2 - 1.0, 1.1, 1.6, 0.03, h.seed % 2 ? COL.tapa : COL.tapaD);
  // the window: a dark pane in a frame, its shutter hinged at the top and propped open on a stick
  { const wu = h.du > 0 ? -w / 2 + 1.25 : w / 2 - 1.25, wy0 = y + 1.12;
    F.box(wu, wy0, dp / 2 + 0.005, 0.8, 0.55, 0.03, COL.dark);
    for (const s of [-1, 1]) { F.wall(wu + s * 0.44, wy0, dp / 2 + 0.02, 0.08, 0.66, 0.06, COL.post); F.box(wu, wy0 + s * 0.31, dp / 2 + 0.02, 0.96, 0.07, 0.07, COL.post); }
    const sa = 0.95, sl = 0.62; F.box(wu, wy0 + 0.33 - Math.cos(sa) * sl / 2, dp / 2 + 0.05 + Math.sin(sa) * sl / 2, 0.86, sl, 0.04, woven ? COL.weaveD : COL.board, -sa);
    F.box(wu + 0.3, wy0 - 0.05, dp / 2 + 0.25, 0.03, 0.62, 0.03, COL.postL, 0.6); }
  // the veranda's rail: top and mid rails each side of the stair, and along both ends; a bench against the wall
  { const s0 = h.du - STALL_GAP, s1 = h.du + STALL_GAP;
    for (const [a, c] of [[-w / 2, s0], [s1, w / 2]]) if (c - a > 0.3) for (const ry2 of [0.9, 0.5]) F.box((a + c) / 2, y + ry2, v0 - 0.08, c - a, 0.06, 0.06, COL.postL);
    for (const s of [-1, 1]) for (const ry2 of [0.9, 0.5]) F.rail(s * (w / 2 + 0.06), y + ry2, dp / 2 + ver / 2, 0.06, 0.06, ver, COL.postL);
    const bu = h.du > 0 ? h.du - 1.7 : h.du + 1.7; F.box(bu, y + 0.42, dp / 2 + 0.3, 1.3, 0.07, 0.36, COL.plank); for (const s of [-1, 1]) F.box(bu + s * 0.55, y + 0.2, dp / 2 + 0.3, 0.08, 0.4, 0.3, COL.post); }
  // the stair: two strings from the veranda's edge to the ground, a tread for each step, a flat coral stone at its foot
  { const n = h.treads.length + 1, run = (n - 1) * STAIR.run + 0.15, [fx, fz] = F.P(h.du, v0 + run), gy = H(fx, fz), drop = y - gy, len = Math.hypot(run, drop), pitch = Math.atan2(drop, run);
    for (const s of [-1, 1]) F.box(h.du + s * (STAIR.w / 2 + 0.03), y - drop / 2 - 0.12, v0 + run / 2, 0.07, 0.22, len, COL.post, pitch);
    for (const t of h.treads) F.box(h.du, t.y - 0.04, (t.v0 + t.v1) / 2, STAIR.w, 0.07, STAIR.run + 0.04, COL.plank);
    F.box(h.du, gy - 0.02, v0 + run + 0.25, STAIR.w + 0.3, 0.16, 0.6, COL.gravel, 0, 0, { jitter: 0.06 }); }
  // the roof over house and veranda: a hipped or gabled thatch; the tall house's eaves on posts down each side
  { const [cx, cz] = F.P(0, ver / 2), rw = w + 2 * lk.over, rd = dp + ver + 2 * lk.over * 0.7;
    thatch(F, cx, cz, h.ry, lk.roof === 'gable' ? GABLE : HIP, y + wH, rw, rd, lk.rh, lk.roof === 'gable' ? 1 : 0.64);
    if (lk.roof === 'gable') for (const s of [-1, 1]) { const [gx, gz] = F.P(s * (rw / 2 - 0.05), ver / 2); for (const t of [-1, 1]) box(b, gx, y + wH + lk.rh + 0.25, gz, 0.07, 0.9, 0.07, COL.post, h.ry, t * 0.55, 0); }
    if (lk.eavePosts) for (const s of [-1, 1]) for (const v of [-dp / 2 + 0.3, dp / 2 - 0.4]) F.post(s * (w / 2 + lk.over - 0.3), v, H(...F.P(s * (w / 2 + lk.over - 0.3), v)) - 0.3, y + wH - 0.05, 0.08, COL.postL); }
  // the veranda lantern (village-lights.js lights it), hung from the eave beam
  { const u = h.du + (h.du > 0 ? -0.9 : 0.9), [x, z] = F.P(u, v0 - 0.25); lantern(b, x, y + wH - 0.05 - 0.35, z, h.ry); F.box(u, y + wH - 0.05, v0 - 0.12, 0.08, 0.08, 0.5, COL.post); }
  yard(F, h, H, rng);
}
const STALL_GAP = STAIR.w / 2 + 0.1;
/** A house's yard by its seed: a water jar, a woodpile, a fish trap, a washing line, a mat drying, a pot of herbs. */
function yard(F, h, H, rng) {
  const side = h.du > 0 ? -1 : 1, w = h.w, dp = h.dp, g = (u, v) => H(...F.P(u, v));
  const picks = [0, 1, 2, 3, 4, 5].sort((a, c) => ((a * 7 + h.seed * 3) % 6) - ((c * 7 + h.seed * 3) % 6)).slice(0, 3);
  for (const k of picks) {
    if (k === 0) { const u = side * (w / 2 + 0.8), v = -0.3 * dp; F.ico(u, g(u, v) + 0.3, v, 0.32, 0.38, 0.32, COL.jar); F.box(u, g(u, v) + 0.66, v, 0.22, 0.05, 0.22, COL.jarD); }
    else if (k === 1) { const u = -side * (w / 2 + 0.6), v = -dp / 2 + 0.9, y0 = g(u, v); for (let i = 0; i < 3; i++) F.box(u, y0 + 0.1 + i * 0.17, v + (i % 2) * 0.05, 0.6 - i * 0.1, 0.16, 1.3, COL.wood, 0, 0, { jitter: 0.2 }); }
    else if (k === 2) { const u = side * (w / 2 + 0.8), v = -dp / 2 + 0.4; F.cylY(u, g(u, v), v, 0.3, 0.75, COL.basket); F.cylY(u, g(u, v) + 0.75, v, 0.12, 0.12, COL.basket); }
    else if (k === 3) { const u0 = -side * (w / 2 + 1.2), y0 = g(u0, -dp / 2), y1 = g(u0, dp / 2 - 0.5);
      F.post(u0, -dp / 2 - 0.5, y0 - 0.2, y0 + 1.9, 0.05, COL.postL, true); F.post(u0, dp / 2 - 0.5, y1 - 0.2, y1 + 1.9, 0.05, COL.postL, true);
      F.box(u0, (y0 + y1) / 2 + 1.82, -0.5, 0.02, 0.02, dp, COL.rope);
      for (let i = 0; i < 3; i++) F.box(u0, (y0 + y1) / 2 + 1.55, -dp / 2 + 0.3 + i * 1.2, 0.03, 0.5, 0.6 + rng() * 0.3, [COL.tapa, COL.cloth, COL.tapaD][(i + h.seed) % 3]); }
    else if (k === 4) { const u = side * 0.4, v = -dp / 2 - 1.4; F.box(u, g(u, v) + 0.02, v, 2.0, 0.03, 1.2, COL.mat, 0, 0, { jitter: 0.1 }); }
    else { const u = side * (w / 2 - 0.5), v = h.dp / 2 + h.ver - 0.4; F.cylY(u, h.floor, v, 0.2, 0.32, COL.jar); F.ico(u, h.floor + 0.48, v, 0.3, 0.25, 0.3, COL.leaf); }
  }
}
function stiltHouse(b, h, H) {
  const F = frame(b, h.x, h.z, h.ry), y = h.floor, w = h.w, dp = h.dp, wH = 1.95, rng = mulberry(h.s * 17 + 3);
  F.b = b;
  // piles under the house and the veranda (the house's local v points back toward the shore, the veranda's side)
  for (const u of [-1, 0, 1]) for (const v of [-1, 1, 1 + h.ver / (h.dp / 2)]) { if (v > 1 && u === 0) continue; const [x, z] = F.P(u * (w / 2 - 0.2), v * (dp / 2 - 0.2)); post(b, x, Math.min(H(x, z), 0) - 0.4, z, v > 1 ? y + wH : y, 0.12); }
  F.box(0, y - 0.08, 0, w + 0.2, 0.16, dp + 0.2, COL.floor);
  F.box(0, TUNE.deckY - 0.08, dp / 2 + h.ver / 2, w, 0.14, h.ver, COL.plank, 0, 0, { jitter: 0.08 });
  F.box(0, (TUNE.deckY + y) / 2 - 0.04, dp / 2 + 0.12, 1.2, y - TUNE.deckY, 0.24, COL.plank);   // a step up from the veranda to the door
  const wall = wallPaint(y, COL.weaveD, COL.weave), wy = y + wH / 2, du = -0.6, d0 = du - 0.48, d1 = du + 0.48;
  if (ROOMED[h.id]) { const v = -dp / 2 + 0.06, a = 0.65, b0 = 0.8, b1 = 1.42; for (const s of [-1, 1]) F.wall(s * (w / 2 + a) / 2, wy, v, w / 2 - a, wH, 0.12, wall); F.box(0, y + b0 / 2, v, 2 * a, b0, 0.12, COL.weave); F.box(0, y + (b1 + wH) / 2, v, 2 * a, wH - b1, 0.12, COL.weave); }   // (its long window stands open)
  else F.wall(0, wy, -dp / 2 + 0.06, w, wH, 0.12, wall, { jitter: 0.05 });
  for (const s of [-1, 1]) F.wall(s * (w / 2 - 0.06), wy, 0, 0.12, wH, dp - 0.1, wall, { jitter: 0.05 });
  F.wall((-w / 2 + d0) / 2, wy, dp / 2 - 0.06, d0 + w / 2, wH, 0.12, wall);
  F.wall((w / 2 + d1) / 2, wy, dp / 2 - 0.06, w / 2 - d1, wH, 0.12, wall);
  F.box(du, y + (1.82 + wH) / 2, dp / 2 - 0.06, 0.96, wH - 1.82, 0.12, COL.weave);
  for (const s of [-1, 1]) for (const t of [-1, 1]) F.wall(s * (w / 2 - 0.04), wy, t * (dp / 2 - 0.04), 0.15, wH + 0.02, 0.15, COL.post);
  for (const s of [d0 - 0.05, d1 + 0.05]) F.wall(s, y + 0.91, dp / 2 - 0.02, 0.1, 1.82, 0.18, COL.post);
  F.box(du, y + 1.87, dp / 2 - 0.02, 1.16, 0.1, 0.2, COL.post);
  if (!ROOMED[h.id]) F.box(du, y + 0.92, dp / 2 - 0.55, 0.95, 1.56, 0.03, h.s % 2 ? COL.tapa : COL.tapaD);
  { const wu = 1.2, wy0 = y + 1.1; F.box(wu, wy0, dp / 2 + 0.005, 0.75, 0.5, 0.03, COL.dark);
    for (const s of [-1, 1]) { F.wall(wu + s * 0.42, wy0, dp / 2 + 0.02, 0.08, 0.6, 0.06, COL.post); F.box(wu, wy0 + s * 0.29, dp / 2 + 0.02, 0.9, 0.07, 0.07, COL.post); }
    F.box(wu, wy0 + 0.3 - Math.cos(0.95) * 0.29, dp / 2 + 0.05 + Math.sin(0.95) * 0.29, 0.8, 0.58, 0.04, COL.weaveD, -0.95); }
  { const wy0 = y + 1.11, v = -dp / 2;   // the long window over the lagoon, its shutter propped out
    if (!ROOMED[h.id]) F.box(0, wy0, v - 0.005, 1.3, 0.62, 0.03, COL.dark); for (const s of [-1, 1]) { F.wall(s * 0.7, wy0, v - 0.02, 0.09, 0.78, 0.07, COL.post); F.box(0, wy0 + s * 0.36, v - 0.02, 1.5, 0.08, 0.08, COL.post); }
    F.box(0, wy0 + 0.38 - Math.cos(1.15) * 0.32, v - 0.05 - Math.sin(1.15) * 0.32, 1.36, 0.64, 0.04, COL.weaveD, 1.15); }
  // the veranda's rail on its two ends (the walkway comes in at the middle of its long side), a ladder down to the water
  for (const ry2 of [0.9, 0.5]) F.rail(w / 2 - 0.05, TUNE.deckY + ry2, dp / 2 + h.ver / 2, 0.06, 0.06, h.ver, COL.postL);
  for (const s of [-1, 1]) for (const ry2 of [0.9, 0.5]) F.box(s * (w / 2 + 0.9) / 2, TUNE.deckY + ry2, dp / 2 + h.ver - 0.05, w / 2 - 0.9, 0.06, 0.06, COL.postL);
  { const lu = -w / 2 - 0.05, lv = dp / 2 + h.ver * 0.5, [lx, lz] = F.P(lu, lv), lo = Math.min(H(lx, lz), 0) - 0.3;
    for (const t of [-1, 1]) F.box(lu, (TUNE.deckY + lo) / 2 + 0.3, lv + t * 0.22, 0.06, TUNE.deckY - lo + 0.6, 0.06, COL.post);
    for (let yy = TUNE.deckY - 0.3; yy > lo + 0.1; yy -= 0.32) F.box(lu, yy, lv, 0.05, 0.05, 0.48, COL.postL); }
  // the roof: hipped thatch over house and veranda; a lantern at the veranda corner; a fish trap and a paddle on the veranda
  { const [cx, cz] = F.P(0, h.ver / 2); thatch(F, cx, cz, h.ry, HIP, y + wH, w + 1.4, dp + 1.4 + h.ver, 2.0, 0.64); }
  { const [x, z] = F.P(w / 2 - 0.35, dp / 2 + h.ver - 0.2); lantern(b, x, TUNE.deckY + 1.85, z, h.ry); }
  F.cylY(-w / 2 + 0.6, TUNE.deckY, dp / 2 + 0.5, 0.28, 0.7, COL.basket);
  F.box(w / 2 - 0.4, TUNE.deckY + 0.9, dp / 2 + 0.15, 0.12, 1.8, 0.05, COL.postL, 0.12 + rng() * 0.1);
}
// ---- close up (surfaces.js): the same buildings' mats, boards, stone and thatch, into the skin's own mesh ----
const WASH = [C('#e39c80'), C('#79b6bb')];
const STILT_LOOK = { wallH: 1.95, over: 0.7, roof: 'hip', rh: 2.0 }, lookOf = (h) => (h.kind === 'stilt' ? STILT_LOOK : HOUSE_LOOK[h.look]);
/** One house's skin. */
function* houseSkin(b, h, H, tick) {
  const Q = new SK.Skin(b), { w, dp, ver, du } = h, y = h.floor, lk = lookOf(h), wH = lk.wallH, F = SK.sides(h.x, h.z, h.ry, w, dp), stilt = h.kind === 'stilt', seed = h.seed ?? h.s + 70, d0 = du - 0.53, d1 = du + 0.53, dTop = stilt ? 1.82 : 1.86, plank = lk.walls === 'plank', stone = h.look === 'tall';
  const paint = WASH[(seed >> 1) % 2], P = loc(h.x, h.z, h.ry);
  for (let i = 0; i < 4; i++) { const f = F[i], pieces = i ? [[f, y]] : SK.round(f, y, d0, d1, y + dTop + 0.1); for (const [q, y0] of pieces) if (y0 < y + wH - 0.05) {
    if (plank) SK.boards(Q, q, y0, y + wH, paint, seed * 5 + i); else if (stone) SK.coralStone(Q, q, y0, y + wH, seed * 5 + i, { h: 0.27 });
    else if (stilt && i === 1 && ROOMED[h.id]) { for (const [a0, a1, v0, v1] of [[-w / 2, -0.72, 0, wH], [0.72, w / 2, 0, wH], [-0.72, 0.72, 0, 0.74], [-0.72, 0.72, 1.46, wH]]) SK.weave(Q, SK.part(q, a0, a1), y0 + v0, y0 + v1, seed + i); }
    else SK.weave(Q, q, y0, y + wH, seed * 5 + i); } yield* tick(); }
  // the windows: a lattice over the front one, and one more in the back and an end wall of each shore house
  { const wu = stilt ? 1.2 : du > 0 ? -w / 2 + 1.25 : w / 2 - 1.25; SK.window(Q, F[0], wu, y + (stilt ? 1.1 : 1.12), stilt ? 0.75 : 0.8, stilt ? 0.5 : 0.55, seed, { trim: true, paint: plank ? TRIM[seed % 2] : undefined }); }
  for (const o of openings(h)) if (!o.was) SK.window(Q, F['fbrl'.indexOf(o.side)], o.a, y + o.y, o.w, o.h, seed + 5, { shutter: plank ? TRIM[seed % 2] : COL.weaveD, paint: plank ? COL.awnA : undefined });
  SK.painted(Q, F[0], du - 0.62, du + 0.62, y + dTop - 0.02, y + dTop + 0.2, 0.09, seed);
  if (ROOMED[h.id]) SK.cloth(Q, F[0], d0 + 0.03, d0 + 0.2, y + 0.16, y + dTop - 0.02, -0.07, seed + 1, 4);   // the door cloth, drawn aside
  yield* tick();
  { const rw = w + 2 * lk.over, rd = dp + ver + 2 * lk.over * (stilt ? 1 : 0.7), [cx, cz] = P(0, ver / 2); yield* paced(SK.thatchRoofSteps(Q, cx, cz, h.ry, y + wH, rw, rd, lk.rh, lk.roof === 'gable' ? 0.5 : 0.32, seed), tick); }
  yield* tick();
  for (const p of h.posts || []) SK.lashing(Q, p.x, y + wH - 0.3, p.z, 0.125);
  if (!stilt) { for (const u of [-1, 0, 1]) { const [x, z] = P(u * (w / 2 - 0.2), dp / 2 - 0.2), g = H(x, z); if (y - 0.16 - g > 0.25) for (const f of SK.sides(x, z, h.ry, 0.42, 0.42)) SK.coralStone(Q, f, g - 0.1, Math.min(y - 0.16, g + 0.36), seed + u * 3, { h: 0.23 }); }   // the piles stand in coral stone
    const s = du > 0 ? -1 : 1, a = s * (w / 2 - 0.75), q = { ...F[0], at: (u, yy, o) => F[0].at(u, yy, ver - 0.03 + o) }; SK.cloth(Q, q, a - 0.3, a + 0.34, y + 0.46, y + 0.945, 0, seed, 5); }   // a cloth over the rail
}
const TRIM = [C('#2f7f94'), C('#b5432f')];
/** The meeting house's and the canoe shed's. */
function* hallSkin(b, plan, tick) {
  const Q = new SK.Skin(b), M = plan.meeting, R = meetingShape(M), y = M.floor;
  yield* paced(SK.thatchCurveSteps(Q, R.at, [[R.mid - 0.02, 1, 0, 0], [0.02, R.mid + 0.05, 0, 0.3]], R.half, 40), tick);
  yield* tick();
  SK.sides(M.x, M.z, M.ry, M.w + 1.2, M.dp + 1.2).forEach((f, i) => SK.coralStone(Q, f, y - KERB.d, y, 300 + i, { h: 0.24 }));
  SK.sides(M.x, M.z, M.ry, M.w + 1.2 + 2 * KERB.w, M.dp + 1.2 + 2 * KERB.w).forEach((f, i) => SK.coralStone(Q, f, y - KERB.d - 0.5, y - KERB.d, 310 + i, { h: 0.25 }));
  for (const p of M.posts) SK.lashing(Q, p.x, y + 1.95, p.z, 0.165);
  yield* tick();
  yield* paced(SK.underCurveSteps(Q, R.at, R.half, 60), tick); for (const e of [-1, 1]) yield* paced(SK.underGableSteps(Q, R.at, R.mid, e, 90 + e), tick);
  yield* tick();
  const P = loc(M.x, M.z, M.ry), v = -(M.dp / 2 - 0.3);   // (the mats and what else is in the hall: open-rooms.js hallPlace)
  yield* tick();
  { // the floor under them: coral flags, no two alike
    const U = M.w / 2 + 0.55, V = M.dp / 2 + 0.55, nu = 17, nv = 11, g = 0.03; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const s = (j % 2) * 0.4, a0 = Math.max(-U, -U + (2 * U * (i - s)) / nu), a1 = -U + (2 * U * (i + 1 - s)) / nu, b0 = -V + 2 * V * j / nv, b1 = -V + 2 * V * (j + 1) / nv, c = [SK.TONE.coral, SK.TONE.coralB, SK.TONE.coral, SK.TONE.coralC][Math.floor(SK.rnd(i, j, 3) * 4)].clone().multiplyScalar(0.84 + 0.22 * SK.rnd(i, j)), q = (u, w) => { const [x, z] = P(u, w); return [x, y + 0.012, z]; }; Q.quad(q(a0 + g, b0 + g), q(a1 - g, b0 + g), q(a1 - g, b1 - g), q(a0 + g, b1 - g), [0, 1, 0], c); } } [-0.81, -0.41, 0.41, 0.81].forEach((u, i) => { const [x, z] = P(u * (M.w / 2 - 0.3), v); for (const f of SK.sides(x, z, M.ry, M.w * 0.18, 0.04).slice(0, 2)) { SK.weave(Q, f, y + 0.55, y + 1.85, 330 + i, u > 0 ? {} : { a: COL.tapaD, b: C('#6e3d28') }); SK.painted(Q, f, -f.half, f.half, y + 1.85, y + 2.33, 0.014, i); } });
}
function* shedSkin(b, plan, tick) {
  const Q = new SK.Skin(b), D = plan.shed, y = D.floor, [x, z] = loc(D.x, D.z, D.ry)(0, -D.dp / 2);
  yield* paced(SK.thatchRoofSteps(Q, D.x, D.z, D.ry, y + 2.9, D.w + 1.4, D.dp + 1.6, 1.9, 0.5, 9), tick); yield* paced(SK.underRoofSteps(Q, D.x, D.z, D.ry, y + 2.9, D.w + 1.4, D.dp + 1.6, 1.9, 11), tick);
  for (const f of SK.sides(x, z, D.ry, D.w, 0.18).slice(0, 2)) SK.weave(Q, f, y, y + 2.4, 350); yield* tick();
  // the stall's lean-to in thatch, its counter front in boards
  { const T = plan.stall, g = plan.H(T.x, T.z), hw = STALL_K.hw, [pb, pf] = STALL_K.posts, P = loc(T.x, T.z, T.ry), W = hw + 0.42, m = (pb + pf) / 2, R = (pf - pb) / 2 + 0.45, pitch = Math.atan2(0.4, pf - pb), p = (u, t) => { const [a, b] = P(u, m + t * R * Math.cos(pitch)); return [a, g + 2.57 - t * R * Math.sin(pitch), b]; }, n = P(0, 1);
    SK.thatchSlope(Q, p(-W, 1), p(W, 1), p(-W, -1), p(W, -1), [(n[0] - T.x) * 0.2, 1, (n[1] - T.z) * 0.2], 77);
    const F = SK.sides(...P(0, (STALL_K.counter[0] + STALL_K.counter[1]) / 2), T.ry, 2 * hw - 0.2, STALL_K.counter[1] - STALL_K.counter[0])[0]; SK.boards(Q, F, g + 0.02, g + 0.74, WASH[1], 78, { out: 0.03, bare: true }); SK.painted(Q, F, -F.half, F.half, g + 0.72, g + 0.9, 0.05, 4); }
}
/** The stall (STALL_K): four posts, a thatch over the keeper and a striped cloth awning out over the customer, a counter of fish on
 *  leaves, coconuts and taro, tackle hung from the front beam (lines, lures, floats), baskets and a fish trap behind, a lantern. */
function stall(b, T, H) {
  const F = frame(b, T.x, T.z, T.ry), g = H(T.x, T.z), hw = STALL_K.hw, [pb, pf] = STALL_K.posts, [c0, c1] = STALL_K.counter;
  F.b = b;
  for (const u of [-1, 1]) for (const v of [pb, pf]) { const [x, z] = F.P(u * hw, v); post(b, x, H(x, z) - 0.3, z, g + (v === pf ? 2.25 : 2.6), 0.08, COL.postL); }
  for (const v of [pb, pf]) F.box(0, g + (v === pf ? 2.25 : 2.6), v, 2 * hw + 0.3, 0.1, 0.1, COL.post);
  // the thatch: a lean-to from the back beam down over the front one
  { const pitch = Math.atan2(0.4, pf - pb); F.box(0, g + 2.5, (pb + pf) / 2, 2 * hw + 0.8, 0.14, pf - pb + 0.9, COL.thatch, -pitch, 0, { jitter: 0.08 }); F.box(0, g + 2.4, (pb + pf) / 2, 2 * hw + 0.86, 0.06, pf - pb + 0.96, COL.thatchD, -pitch); }
  // the awning: six stripes of cloth sloping out from the front beam over the customer
  for (let i = 0; i < 6; i++) { const u = -hw - 0.1 + (i + 0.5) * (2 * hw + 0.2) / 6; F.box(u, g + 2.08, pf + 0.55, (2 * hw + 0.2) / 6 + 0.01, 0.03, 1.15, i % 2 ? COL.awnA : COL.awnB, 0.32); }
  // the counter, its front of split bamboo, palm leaves on top under the day's fish, coconuts and taro
  { const cv = (c0 + c1) / 2, cd = c1 - c0; F.box(0, g + 0.45, cv, 2 * hw - 0.2, 0.9, cd, COL.boardD); F.box(0, g + 0.93, cv + 0.02, 2 * hw - 0.1, 0.06, cd + 0.14, COL.plank);
    for (let i = 0; i < 5; i++) F.box(-hw + 0.45 + i * 0.6, g + 0.45, c1 + 0.01, 0.08, 0.86, 0.03, COL.postL);
    F.box(-0.55, g + 0.97, cv, 1.3, 0.02, cd, COL.leaf);
    for (let i = 0; i < 5; i++) F.turned(-1.05 + i * 0.24, g + 1.0, cv + (i % 2 ? 0.08 : -0.06), 0.13, 0.05, 0.44, i % 3 ? COL.fishB : COL.fish, 0.15 * (i - 2));
    for (let i = 0; i < 4; i++) F.ico(0.55 + (i % 2) * 0.22, g + 1.07 + (i > 1 ? 0.12 : 0), cv - 0.06 + (i > 1 ? 0.06 : (i % 2) * 0.12 - 0.06), 0.12, 0.12, 0.12, COL.coco, i);
    F.cylY(1.15, g + 0.96, cv, 0.18, 0.22, COL.basket); for (let i = 0; i < 3; i++) F.ico(1.1 + i * 0.06, g + 1.2, cv - 0.05 + i * 0.05, 0.08, 0.07, 0.08, COL.taro, i); }
  // tackle from the front beam: two coiled hand lines, a string of floats, three lures; rods stood against the side post
  for (let i = 0; i < 2; i++) F.cylY(-1.15 + i * 0.35, g + 1.75, pf, 0.12, 0.06, COL.rope);
  for (let i = 0; i < 4; i++) F.ico(0.1 + i * 0.22, g + 1.85 - (i % 2) * 0.05, pf, 0.08, 0.08, 0.08, i % 2 ? COL.floatA : COL.floatB, i);
  for (let i = 0; i < 3; i++) F.box(-0.4 + i * 0.16, g + 1.95, pf, 0.03, 0.22, 0.03, COL.lure);
  for (let i = 0; i < 3; i++) F.box(hw + 0.12, g + 1.3, pf - 0.2 - i * 0.12, 0.03, 2.5, 0.03, COL.postL, 0, 0.1 + i * 0.06);
  // behind the keeper: a shelf of baskets and a fish trap
  F.box(0, g + 0.7, pb + 0.25, 2 * hw - 0.3, 0.06, 0.45, COL.plank);
  for (let i = 0; i < 3; i++) F.cylY(-1.0 + i * 0.9, g + 0.73, pb + 0.25, 0.17, 0.26, COL.basket);
  F.cylY(-hw - 0.55, g, pb + 0.5, 0.3, 0.7, COL.basketD);
  { const [x, z] = F.P(1.05, pf + 0.05); lantern(b, x, g + 1.95, z, T.ry); }
}
/** The fire pit: a ring of coral stones round the ash, logs laid in it, three log seats round. */
function firePit(b, Fp, H) {
  const y = H(Fp.x, Fp.z);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, x = Fp.x + Math.sin(a) * 0.75, z = Fp.z + Math.cos(a) * 0.75; lump(b, x, y + 0.06, z, 0.23, 0.18, 0.21, COL.stone, i % 2 ? COL.stone : COL.coralStone, mulberry(i + 60)); }
  box(b, Fp.x, y + 0.02, Fp.z, 1.1, 0.06, 1.1, COL.ash, 0.4);
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.3; box(b, Fp.x + Math.sin(a) * 0.18, y + 0.14, Fp.z + Math.cos(a) * 0.18, 0.11, 0.11, 0.8, COL.wood, a, 0.45); }
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.9, x = Fp.x + Math.sin(a) * 2.4, z = Fp.z + Math.cos(a) * 2.4; b.add(S.unitCyl5, M4(x, H(x, z) + 0.2, z, 0, a, Math.PI / 2, 0.2, 1.6, 0.2).multiply(M4(0, -0.5, 0)), COL.wood); }
}
function walkway(b, r, A, H) {
  const along = A[0] !== 0, len = along ? r.x1 - r.x0 : r.z1 - r.z0, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, ry = along ? Math.PI / 2 : 0;
  for (const c of [-0.5, 0, 0.5]) { const x = along ? cx : cx + c, z = along ? cz + c : cz; box(b, x, r.y - 0.06, z, 0.5, 0.1, len, COL.plank, ry, 0, 0, { jitter: 0.1 }); }
  for (let a = 1.2; a < len; a += 3.0) for (const c of [-0.75, 0.75]) {
    const x = along ? r.x0 + a : cx + c, z = along ? cz + c : r.z0 + a; post(b, x, Math.min(H(x, z), 0.2) - 0.3, z, r.y - 0.1, 0.09);
  }
}
function meetingHouse(b, M, H) {
  const P = loc(M.x, M.z, M.ry), y = M.floor;
  box(b, M.x, y - 0.35, M.z, M.w + 1.2, 0.7, M.dp + 1.2, COL.gravel, M.ry, 0, 0, { jitter: 0.05 });   // the raised coral gravel floor
  box(b, M.x, y - KERB.d - 0.25, M.z, M.w + 1.2 + 2 * KERB.w, 0.5, M.dp + 1.2 + 2 * KERB.w, COL.coralStone, M.ry, 0, 0, { jitter: 0.05 });
  for (const p of M.posts) post(b, p.x, y - 0.3, p.z, y + 2.7, 0.15, COL.postL);
  for (const v of [-1, 1]) { const [x, z] = P(0, v * (M.dp / 2 - 0.3)); box(b, x, y + 2.75, z, M.w, 0.2, 0.2, COL.post, M.ry); }   // the plates on the posts
  meetingRoof(b, M);   // the tall saddle roof (village-green.js): the shape the village is known by from the lagoon
  // P14 S-04, a hall in use: log benches down the long sides, a slit drum on its stand, a coral step at each open side, woven
  // panels hung between the back posts, the posts bound with sennit near the top, lanterns on the front plate (village-lights.js)
  const F = frame(b, M.x, M.z, M.ry);
  for (const v of [-1, 1]) for (const u of [-0.5, 0.5]) F.box(u * M.w * 0.62, y + 0.22, v * (M.dp / 2 - 1.1), M.w * 0.34, 0.2, 0.36, COL.wood, 0, 0, { jitter: 0.1 });
  { const du = -M.w / 2 + 1.6; F.box(du, y + 0.42, 0.3, 0.5, 0.5, 1.6, COL.hull, 0, 0, { jitter: 0.08 }); F.box(du, y + 0.69, 0.3, 0.12, 0.04, 1.2, COL.dark); for (const t of [-0.5, 0.5]) F.box(du, y + 0.08, 0.3 + t * 1.2, 0.6, 0.16, 0.2, COL.post); }
  for (const u of [-0.3, 0, 0.3]) F.box(u * M.w, y - 0.12, M.dp / 2 + 0.55, 2.4, 0.24, 0.6, COL.coralStone, 0, 0, { jitter: 0.06 });
  for (const u of [-0.81, -0.41, 0.41, 0.81]) F.box(u * (M.w / 2 - 0.3), y + 1.45, -(M.dp / 2 - 0.3), M.w * 0.18, 1.8, 0.04, u > 0 ? COL.weave : COL.tapaD);
  for (const p of M.posts) post(b, p.x, y + 2.2, p.z, y + 2.45, 0.17, COL.rope);
  for (const u of [-0.28, 0.28]) { const [x, z] = F.P(u * M.w, M.dp / 2 - 0.3); lantern(b, x, y + 2.25, z, M.ry); }
  lampHead(b, M.x, y + 2.35, M.z, M.ry, 3.4);   // hung from the ridge over the middle of the floor
}
function* canoeShed(b, D, H, tick) {
  const P = loc(D.x, D.z, D.ry), y = D.floor;
  for (const u of [-1, 1]) for (const v of [-1, 1]) { const [x, z] = P(u * (D.w / 2 - 0.2), v * (D.dp / 2 - 0.2)); post(b, x, H(x, z) - 0.3, z, y + 3.0, 0.14, COL.postL); }
  { const [x, z] = P(0, -D.dp / 2); box(b, x, y + 1.2, z, D.w, 2.4, 0.18, COL.wallD, D.ry, 0, 0, { jitter: 0.06 }); }
  roof(b, GABLE, D.x, y + 2.9, D.z, D.ry, D.w + 1.4, 1.9, D.dp + 1.6);
  // two canoes inside on chocks, bows to the lagoon; a paddle against the wall
  for (const u of [-2.2, 2.4]) { const [x, z] = P(u, 0.1); const len = Math.min(D.dp + 1.2, 6.5), g0 = H(...P(u, 0.1 - len / 2)) + 0.45, g1 = H(...P(u, 0.1 + len / 2)) + 0.45;   // lying to the slope of the beach
    if (u < 0) yield* paced(hullOf(b, { x, z, ry: D.ry, len, side: -1, y0: g0, y1: g1, k: 0 }), tick);   // (the other is being built: shedworks.js)
    for (const v of [-0.3, 0.3]) { const [cx, cz] = P(u, 0.1 + v * len), g = H(cx, cz) - 0.1, top = g0 + (g1 - g0) * (v + 0.5) + 0.12; box(b, cx, (top + g) / 2, cz, 0.7, top - g, 0.25, COL.post, D.ry); } }   // chocks
  { const [x, z] = P(-4.6, -D.dp / 2 + 0.3); box(b, x, y + 0.9, z, 0.12, 1.8, 0.05, COL.postL, D.ry, 0.15); }
  { const l = shedLamp('brightwater', D), h = H(l.x, l.z) + l.h; lampHead(b, l.x, h, l.z, D.ry, y + 3.9 - h); }
}
function oven(b, O, H) {
  const y = H(O.x, O.z);
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, x = O.x + Math.sin(a) * 0.95, z = O.z + Math.cos(a) * 0.95; lump(b, x, y + 0.05, z, 0.33, 0.24, 0.31, COL.stoneD, i % 2 ? COL.stone : COL.stoneD, mulberry(i + 80)); }
  box(b, O.x, y + 0.08, O.z, 1.3, 0.16, 1.3, COL.ember, 0.3);
  box(b, O.x + 0.2, y + 0.25, O.z - 0.1, 1.0, 0.18, 0.8, COL.leafD, 0.7);   // leaves over the food
  const P = loc(O.x, O.z, O.ry);   // a lean-to shelter behind it
  for (const u of [-1, 1]) for (const v of [-1.6, 0.4]) { const [x, z] = P(u * 1.8, v - 1.2); post(b, x, H(x, z) - 0.2, z, y + (v > 0 ? 2.1 : 1.5), 0.08); }
  { const [x, z] = P(0, -1.8); b.add(S.unitBox, M4(x, y + 1.85, z, -0.3, O.ry, 0, 4.2, 0.12, 2.6), COL.thatchD); }
}
const FISH = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.5, 0, -0.5, 0.05, 0, 0.5, 0.05, 0, -0.5, 0.05, 0, 0, -0.35, 0, 0.5, 0.05, 0, 0, -0.35, 0, -0.45, -0.55, 0, 0.45, -0.55, 0], 3)); return g; })();   // a split fish hung by its head
function racks(b, R, H) {
  const P = loc(R.x, R.z, R.ry - Math.PI / 2), y = H(R.x, R.z);
  for (const u of [-4.5, -1.5, 1.5, 4.5]) { const [x, z] = P(u, 0); post(b, x, H(x, z) - 0.2, z, y + 1.6, 0.06, COL.post, true); }
  for (const hgt of [1.05, 1.5]) { box(b, R.x, y + hgt, R.z, 9.4, 0.06, 0.06, COL.postL, R.ry - Math.PI / 2); }
  for (let i = 0; i < 16; i++) { const u = -4.2 + i * 0.56, [x, z] = P(u, 0); b.add(FISH, M4(x, y + (i % 2 ? 1.27 : 0.82), z, 0, R.ry - Math.PI / 2 + (i % 3 - 1) * 0.25, 0, 0.17, 0.46, 1), i % 4 ? COL.fish : COL.fishB, { double: true, jitter: 0.15 }); }
}
function netShade(b, N, H) {   // a net spread to dry over a low frame, a stool, a basket of floats
  const y = H(N.x, N.z);
  for (const [dx, dz] of [[-1.6, -1], [1.6, -1], [-1.6, 1], [1.6, 1]]) post(b, N.x + dx + 2.6, H(N.x + dx + 2.6, N.z + dz) - 0.1, N.z + dz, y + 0.8, 0.05);
  box(b, N.x + 2.6, y + 0.82, N.z, 3.4, 0.03, 2.2, C('#8a8470'), 0.1, 0, 0, { jitter: 0.2 });
  box(b, N.x - 1.6, y + 0.22, N.z + 0.8, 0.6, 0.44, 0.5, COL.basket, 0.4);
}
function causeway(b, plan, H) {   // coral rubble across the reef flat, a gravel top, rough stones along both sides
  const r = plan.causeway, A = AX[plan.dir], along = A[0] !== 0, len = along ? r.x1 - r.x0 : r.z1 - r.z0, wd = along ? r.z1 - r.z0 : r.x1 - r.x0;
  const rng = mulberry(4511), at = (a, c) => (along ? [r.x0 + a, (r.z0 + r.z1) / 2 + c] : [(r.x0 + r.x1) / 2 + c, r.z0 + a]);
  for (let a = 0; a < len; a += 6) {
    const L = Math.min(6.4, len - a + 0.2), [x, z] = at(a + L / 2, 0), g = Math.min(H(x, z), 0.6) - 0.5;
    box(b, x, (g + r.y - 0.12) / 2, z, along ? L : wd + 1.0, r.y - 0.12 - g, along ? wd + 1.0 : L, COL.stone, 0, 0, 0, { jitter: 0.12 });
    box(b, x, r.y - 0.08, z, along ? L : wd, 0.16, along ? wd : L, COL.gravel, 0, 0, 0, { jitter: 0.05 });
  }
  for (let a = 0.8; a < len; a += 2.6) for (const c of [-1, 1]) {
    const [x, z] = at(a + (rng() - 0.5), c * (wd / 2 + 0.45)), s = 0.35 + rng() * 0.25;
    const q = rng() < 0.5 ? COL.stone : COL.stoneD; stone(b, x, r.y - 0.75, z, s * 1.35, 0.4 + rng() * 0.35, q, rng);
  }
}
/** Coral-block steps down each side of the causeway near the shore (plan.causeSteps): a block under each tread, down to the sand. */
function causeSteps(b, plan, H) {
  for (const r of plan.causeSteps) {
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, g = Math.min(H(r.x0, r.z0), H(r.x1, r.z1), H(cx, cz)) - 0.3;
    if (r.y < g + 0.35) continue;
    box(b, cx, (r.y - 0.08 + g) / 2, cz, r.x1 - r.x0, r.y - 0.08 - g, r.z1 - r.z0, r.k === 1 ? COL.stone : COL.stoneD, 0, 0, 0, { jitter: 0.12 });
    box(b, cx, r.y - 0.05, cz, r.x1 - r.x0 + 0.02, 0.1, r.z1 - r.z0 + 0.02, COL.coralStone, 0, 0, 0, { jitter: 0.06 });
  }
}

const SKIN_AT = 150, BUILT = { rooms: null, hall: null };   // m from a piece of the skin within which it is drawn; the rooms of the village as it stands now
/** The island build's hook (ringatoll.js build): Brightwater into K (a shore.js beginIsland record). */
export function* dressVillage(K, I) {
  const H = K.H, plan = villagePlan(I, H); if (!plan) return null;
  const b = K.builder, pace = K.pace;
  const tick = function* () { if (pace.due()) { yield 'village'; pace.resume(); } };
  const skins = [new S.Builder(29), new S.Builder(30), new S.Builder(31)], skinOf = (h) => skins[plan.frame.loc(h.x, h.z).s < 0 ? 1 : 2];   // in three pieces, so that what is behind you is not drawn: the hall, shed and stall; the houses to either side
  for (const h of plan.houses) { (h.kind === 'shore' ? shoreHouse : stiltHouse)(b, h, H); yield* tick(); yield* houseSkin(skinOf(h), h, H, tick); yield* tick(); }
  yield* hallSkin(skins[0], plan, tick); yield* tick(); yield* shedSkin(skins[0], plan, tick); yield* tick(); { const g = shedWorkSteps(skins[0], 'brightwater', plan.shed, H); while (!g.next().done) yield* tick(); } yield* tick();
  for (const h of plan.houses) if (h.kind === 'stilt') walkway(b, h.walkway, h.A, H);
  causeway(b, plan, H);
  yield* tick();
  meetingHouse(b, plan.meeting, H); yield* tick();
  yield* canoeShed(b, plan.shed, H, tick); yield* tick();
  oven(b, plan.oven, H); racks(b, plan.racks, H); netShade(b, plan.nets, H); yield* tick();
  stall(b, plan.stall, H); firePit(b, plan.fire, H); causeSteps(b, plan, H);
  for (const l of plan.jettyLamps) lampPost(b, l.x, l.y, l.z, l.ry);
  yield* tick();
  // a canoe drawn up on the beach by the shed, another at the slip
  { const s2 = plan.shed.canoes[2]; const { x, z, ry } = s2, g = groundTop(H), Q = loc(x, z, ry); yield* paced(hullOf(b, { x, z, ry, len: 6.2, side: -1, y0: g(...Q(0, -3)) + 0.1, y1: Math.max(0, g(...Q(0, 3))) + 0.1, k: 1 }), tick); }
  const dk = yield* paced(S.addDockSteps(b, mulberry((I.seed || 1) * 131 + 7), H, plan.jetty.x0, plan.jetty.z0, plan.jetty.dir, plan.jetty.len, { head: plan.jetty.head, crates: false }), tick);   // (no crate: it stood in the middle of the 2.2 m neck)
  { const A = AX[plan.jetty.dir], a = plan.jetty.len - 1.7; dk.dock.x = dk.end.x = plan.jetty.x0 + A[0] * a; dk.dock.z = dk.end.z = plan.jetty.z0 + A[1] * a; }   // the dock's point stays at the head's far end (its berth is the whole head)
  K.walk.push(...dk.walk, ...plan.walk); (K.anchors.paves ||= []).push(pathsOver(plan)); K.docks.push(dk.dock); K.obstacles.push(...dk.obstacles, ...plan.obstacles, ...plan.stallBuild.obstacles); K.boxes.push(...plan.boxes, ...plan.stallBuild.boxes);
  yield* tick();
  // the taro patch (broad leaves in rows), palms along the village; the grove behind is kept by villageClear
  const sc = K.sc;
  for (const t of plan.taroLeaves) sc.add('fern', t.x, t.y, t.z, { ry: t.ry, s: t.s });
  for (const p of plan.palmTrees) { sc.add(p.key, p.x, p.y, p.z, { ry: p.ry, s: p.s }); K.obstacles.push({ x: p.x, z: p.z, r: p.r }); }
  yield* tick();
  // the grounds: the green, the paths, the yards, canoes, nets and path lanterns (village-green.js); the motu's grass comes off the paths
  yield* dressGrounds(b, plan, tick, K);
  K.obstacles.push(...plan.grounds.obstacles); K.boxes.push(...plan.grounds.boxes);
  { const l = sc.items.get('weedRing'); if (l) { const keep = []; let n = 0;   // the village rakes its beach: three in four heaps of stranded weed are gone
      for (let i = 0; i < l.length; i += 13) { const q = plan.frame.loc(l[i], l[i + 2]), d = Math.abs(q.s) < 95 ? q.c - plan.shoreC(q.s) : 99; if (d < 12 && d > -8 && n++ % 4) continue; for (let k = 0; k < 13; k++) keep.push(l[i + k]); }
      sc.items.set('weedRing', keep); } }
  { const on = ribbonClear(plan), R = plan.motu.w + 70;
    for (const key of ['grass', 'dunegrass', 'flowers', 'fern', 'shrubA', 'shrubB']) { const l = sc.items.get(key); if (!l) continue; const keep = [];
      for (let i = 0; i < l.length; i += 13) if (Math.hypot(l[i] - plan.centre.x, l[i + 2] - plan.centre.z) > R + 60 || !on(l[i], l[i + 2])) for (let k = 0; k < 13; k++) keep.push(l[i + k]);
      sc.items.set(key, keep); yield* tick(); } }
  if (K.group) {
    // the rooms (rooms.js), their light baked in slices; the furniture stands in the way as the walls do
    const it = roomsSteps(roomList(plan.houses, lookOf), () => pace.due()); let r; while (!(r = it.next()).done) { yield 'village rooms'; pace.resume(); }
    const rooms = r.value; for (const q of rooms.rooms) { K.boxes.push(...q.solid.slice(q.walls)); K.obstacles.push(...q.round.map((o) => ({ ...o, room: q.key }))); }
    K.group.add(rooms.group); BUILT.rooms = rooms; UNDER.indoors = GARDEN.indoors = () => !!BUILT.rooms?.inside; K.disposers.push(() => { if (BUILT.rooms === rooms) BUILT.rooms = null; rooms.dispose(); }); yield* tick();
    { const h = hallPlace(plan.meeting, meetingShape(plan.meeting)); K.group.add(h.group); BUILT.hall = h; K.disposers.push(() => { if (BUILT.hall === h) BUILT.hall = null; h.dispose(); }); }
    const M = []; for (const b of skins) { if (!b.pos.length) continue; const m = new THREE.Mesh(yield* SK.skinGeo(b, tick), S.mats().solid); m.name = 'brightwater-skin'; m.receiveShadow = true; m.updateMatrix(); m.matrixAutoUpdate = false; m.visible = false; K.group.add(m); M.push(m); yield 'village'; }
    K.updaters.push((dt, t, f) => { for (const m of M) { const c = m.geometry.boundingSphere; m.visible = Math.hypot(f.x - c.center.x, f.z - c.center.z) < SKIN_AT; } });
  }
  K.anchors.brightwater = { green: plan.centre, stall: plan.stall, shed: plan.shed, meeting: { x: plan.meeting.x, z: plan.meeting.z }, jetty: plan.jetty.end };
  K.landmarks.push({ name: 'Brightwater', x: plan.centre.x, y: H(plan.centre.x, plan.centre.z), z: plan.centre.z });
  yield 'village';
  return plan;
}

/** A cheap far model of the village: house blocks and roofs, a few hundred triangles in mats().solid. */
export function villageFar(I, H) {
  const plan = villagePlan(I, H); if (!plan) return null;
  const b = new S.Builder(7);
  for (const h of plan.houses) {   // the walls, and the roof as the near one has it (over the veranda too)
    if (h.kind === 'shore') {
      const lk = HOUSE_LOOK[h.look], [cx, cz] = loc(h.x, h.z, h.ry)(0, h.ver / 2);
      box(b, h.x, h.floor + lk.wallH / 2, h.z, h.w, lk.wallH, h.dp, lk.walls === 'plank' ? ((h.seed >> 1) % 2 ? COL.washB : COL.washA) : COL.weave, h.ry);
      b.add(lk.roof === 'gable' ? GABLE : HIP, M4(cx, h.floor + lk.wallH, cz, 0, h.ry, 0, h.w + 2 * lk.over, lk.rh, h.dp + h.ver + 2 * lk.over * 0.7), COL.thatch);
    } else {
      const [cx, cz] = loc(h.x, h.z, h.ry)(0, h.ver / 2);
      box(b, h.x, h.floor + 1.0, h.z, h.w, 1.95, h.dp, COL.weave, h.ry); b.add(HIP, M4(cx, h.floor + 1.95, cz, 0, h.ry, 0, h.w + 1.4, 2.0, h.dp + 1.4 + h.ver), COL.thatch);
    }
  }
  const M = plan.meeting; meetingRoof(b, M, true); almond(b, plan.grounds.tree, true);
  { const P = loc(M.x, M.z, M.ry), [x, z] = P(0, -(M.dp / 2 - 0.3)); box(b, x, M.floor + 1.4, z, M.w - 0.6, 2.6, 0.1, COL.tapaD, M.ry); box(b, M.x, M.floor - 0.3, M.z, M.w + 1.2, 0.6, M.dp + 1.2, COL.gravel, M.ry); }   // its back panels and its floor, so the roof does not hang in the air
  const D = plan.shed; b.add(GABLE, M4(D.x, D.floor + 2.9, D.z, 0, D.ry, 0, D.w + 1.4, 1.9, D.dp + 1.6), COL.thatch);
  for (const r of [plan.causeway, ...plan.jettyWalk]) box(b, (r.x0 + r.x1) / 2, r.y - 0.4, (r.z0 + r.z1) / 2, r.x1 - r.x0, 0.8, r.z1 - r.z0, COL.gravel);
  const mesh = new THREE.Mesh(b.geometry(), S.twinMaterial(S.mats().solid, 'far')); mesh.name = 'far-brightwater'; mesh.castShadow = false; mesh.receiveShadow = false;
  return mesh;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// the people's days (pure)
// ---------------------------------------------------------------------------------------------------------------------------------
const wrapH = (h) => ((h % 24) + 24) % 24;
/** The spot a person takes at a place: places several people share are spread round a ring, by the person's index. */
function spotOf(plan, P, at, idx) {
  const id = at === 'home' ? `home:${P.home}` : at, pl = plan.places[id]; if (!pl) return null;
  if (!pl.spread) return { x: pl.x, z: pl.z, pl };
  const a = idx * 2.399 + 0.6, r = pl.spread * (0.55 + 0.45 * ((idx * 7) % 3) / 2);
  if (pl.deck) { const A = AX[plan.dir], px = -A[1], pz = A[0], u = Math.sin(a) * Math.min(1.3, r * 0.5); return { x: pl.x + px * u - A[0] * Math.abs(Math.cos(a)) * 1.2, z: pl.z + pz * u - A[1] * Math.abs(Math.cos(a)) * 1.2, pl }; }
  return { x: pl.x + Math.sin(a) * r, z: pl.z + Math.cos(a) * r, pl };
}
/** The route between two places: out of the first along its spur to the village path, along the path, in along the second's spur. */
export function routeBetween(plan, a, b) {
  const key = a + '>' + b, hit = plan.routeCache.get(key); if (hit) return hit;
  const A = plan.places[a], B = plan.places[b]; if (!A || !B) return [];
  const r = [...A.spur.slice().reverse(), ...plan.pathBetween(A.ps, B.ps), ...B.spur]; plan.routeCache.set(key, r); return r;
}
const pathLen = (pts) => { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); return L; };
function along(pts, d, out) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.z - a.z);
    if (d <= L || i === pts.length - 1) { const k = L > 1e-6 ? Math.min(1, d / L) : 1; out.x = a.x + (b.x - a.x) * k; out.z = a.z + (b.z - a.z) * k; out.yaw = Math.atan2(b.x - a.x, b.z - a.z); return out; }
    d -= L;
  }
  out.x = pts[0].x; out.z = pts[0].z; out.yaw = 0; return out;
}
/** Which part of the day is on at hour h: { cur, prev, since } (since: game hours since it began). */
export function partAt(day, h) {
  h = wrapH(h);
  let i = day.length - 1; for (let k = 0; k < day.length; k++) if (day[k].from <= h) i = k;
  const cur = day[i], prev = day[(i - 1 + day.length) % day.length];
  return { cur, prev, since: wrapH(h - cur.from), i };
}
/**
 * Where person P (people.js) is at game hour h: { x, z, yaw, moving, doing, inside, place }. idx: the person's index (their spot at
 * shared places). Pure; the same for every player at the same hour.
 */
export function whereAt(P, h, plan, idx = 0, out = {}) {
  const { cur, prev, since } = partAt(P.day, h);
  const pace = TUNE.walk * (P.age === 'old' ? 0.8 : 1);
  const from = spotOf(plan, P, prev.at, idx), to = spotOf(plan, P, cur.at, idx);
  if (!to) { out.x = plan.centre.x; out.z = plan.centre.z; out.yaw = 0; out.moving = false; out.doing = null; out.inside = false; out.place = null; return out; }
  const ida = prev.at === 'home' ? `home:${P.home}` : prev.at, idb = cur.at === 'home' ? `home:${P.home}` : cur.at;
  const pts = ida === idb ? [from, to] : [from, ...routeBetween(plan, ida, idb), to];
  const L = pathLen(pts), walked = since * HOUR * pace;
  if (walked < L) { along(pts, walked, out); out.moving = true; out.doing = null; out.inside = false; out.place = null; return out; }
  out.x = to.x; out.z = to.z; out.yaw = to.pl.face; out.moving = false; out.doing = cur.doing; out.inside = cur.doing === 'inside'; out.place = idb;
  return out;
}

// The days as they are lived (22 December 2026; folk-life.js): whereAt's walks and hours, with a spot of one's own at each place, the
// noon meal at the oven, and the way in out of a storm. whereAt itself stays the plain day.
const TREE_SEATS = ['boruan', 'fetuen', 'nauren', 'kesol'], FIRE_RING = ['okelan', 'sinaret', 'akesin', 'paivan', 'lomeret', 'ilomet'], OVEN_RING = ['nauren', 'kesol', 'halisen', 'tuvan', 'boruan', 'lomeret', 'paivan'];
const JETTY = { sinaret: [2.4, 0.75], lomeret: [3.6, -0.7], tuvan: [4.6, 0.75], okelan: [6.0, -0.7], paivan: [7.2, 0.75] };   // m out along the causeway, and to which side
const MEAL = { boruan: [11.75, 13.5, 'oven'], lomeret: [12, 13.5, 'oven'], tuvan: [12.9, 13.5, 'oven'], kesol: [12.4, 13.5, 'oven'], halisen: [12, 13.5, 'oven'] };   // (those near enough to walk there and back)
const SEASIDE = new Set(['jetty', 'jettyEnd', 'slip', 'beach', 'lookout']), BY_WATER = new Set(['jetty', 'jettyEnd', 'slip', 'beach']);
export function villageDays(plan) {
  if (plan.days) return plan.days;
  const at = (x, z, ry) => { const P = loc(x, z, ry); return (u, v) => { const [a, b] = P(u, v); return { x: a, z: b }; }; };
  const T = plan.stall, TP = at(T.x, T.z, T.ry), M = plan.meeting, MP = at(M.x, M.z, M.ry), D = plan.shed, DP = at(D.x, D.z, D.ry), A = AX[plan.dir], J = plan.jetty.root;
  const tree = plan.pt(-8.6, 20.2), treeTop = plan.H(tree.x, tree.z) + 0.44, lived = Object.create(plan);   // (village-green.js: the seat round the sea almond)
  lived.routeCache = new Map(); lived.places = { ...plan.places, stallFront: { ps: LAYOUT.stall.s + 3, spur: [TP(-2.7, -1.2), TP(-2.6, 1.0), TP(0, 1.0)] } };
  if (Math.hypot(TP(-2.7, -1.2).x - plan.places.stall.spur[0].x, TP(-2.7, -1.2).z - plan.places.stall.spur[0].z) > 1.5) lived.places.stallFront.spur = [TP(2.7, -1.2), TP(2.6, 1.0), TP(0, 1.0)];   // the side the path comes in on
  const onTree = (a) => { const s = Math.sin(a), c = Math.cos(a); return { x: tree.x + s * 1.78, z: tree.z + c * 1.78, face: a, seat: { x: tree.x + s * 1.2, z: tree.z + c * 1.2, yaw: a, top: treeTop } }; };
  function spot(P, i, id, doing) {
    const pl = plan.places[id];
    if (id === 'green' && doing === 'listen') {
      const k = TREE_SEATS.indexOf(P.id), g = plan.places.green; if (k >= 0) return onTree(Math.atan2(g.x - tree.x, g.z - tree.z) + (k - 1.5) * 0.6);
      return ringSpot(plan.fire, 2.0, Math.atan2(g.x - plan.fire.x, g.z - plan.fire.z), Math.max(0, FIRE_RING.indexOf(P.id)), 0.6);
    }
    if (id === 'tree') return onTree(Math.atan2(pl.x - tree.x, pl.z - tree.z));
    if (id === 'oven' && OVEN_RING.includes(P.id)) return ringSpot(plan.oven, 2.4, Math.atan2(pl.x - plan.oven.x, pl.z - plan.oven.z), OVEN_RING.indexOf(P.id), 0.44);
    if (id === 'meeting') { const a = (i + 0.5) / PEOPLE.length * Math.PI * 2, q = MP(4.6 * Math.sin(a), 2.7 * Math.cos(a)); return { ...q, face: Math.atan2(M.x - q.x, M.z - q.z) }; }
    if (id === 'shed' && doing === 'listen') return { ...DP(P.id === 'tuvan' ? -0.15 : -1.25, D.dp / 2 - 1.2), face: D.ry };   // under the roof, between the hulls, looking out
    if (id === 'jetty' && JETTY[P.id]) { const [a, c] = JETTY[P.id], s = Math.sign(c); return { x: J.x + A[0] * (a + 3) - A[1] * c, z: J.z + A[1] * (a + 3) + A[0] * c, face: Math.atan2(-A[1] * s + A[0] * 0.5, A[0] * s + A[1] * 0.5) }; }
    if (id === 'stall' && P.id !== 'akesin') { const q = TP(P.id === 'nauren' ? 0.5 : -0.5, 0.75); return { ...q, face: T.ry + Math.PI, place: 'stallFront' }; }
    if (id.startsWith('home:') && doing !== 'inside') {   // on their own veranda of a morning, looking out; two of a house side by side
      const h = plan.houses.find((q) => q.id === P.home), second = PEOPLE.findIndex((q) => q.home === P.home) !== i;
      if (h.kind !== 'shore') return { x: pl.x, z: pl.z, face: h.ry };
      return { ...at(h.x, h.z, h.ry)(h.du + (second ? (h.du > 0 ? -1 : 1) : 0), h.dp / 2 + 0.75), face: h.ry };
    }
    const q = spotOf(plan, P, id === `home:${P.home}` ? 'home' : id, i); return { x: q.x, z: q.z, face: q.pl.face };
  }
  const shelters = (P) => P.id === 'akesin' ? [['stall', 'mend', 1]] : [['home', 'inside', 1], ['meeting', 'listen', LIFE.bench], ...(P.id === 'boruan' || P.id === 'tuvan' ? [['shed', 'listen', LIFE.bench]] : [])];   // (the stall keeper waits under the stall's own thatch: trade-ui.js shuts the panel 14 m from the stall, so trading goes on)
  const days = createDays({ people: PEOPLE, days: PEOPLE.map((P) => withMeal(P.day, MEAL[P.id])), spot, route: (a, b) => routeBetween(lived, a, b), shelters, seaside: SEASIDE });
  Object.defineProperty(plan, 'days', { value: days, enumerable: false, configurable: true }); return days;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// the region system: the people
// ---------------------------------------------------------------------------------------------------------------------------------
// what each act is called on the folk-acts.js villager job list (JOB_ACT): a job whose act is the one we want
const ACT_JOB = { mend: 'netmender', coil: 'ropemaker', saw: 'boatwright', hoe: 'gardener', haul: 'landingkeeper', gut: 'smokehousekeeper',
  knead: 'cook', watch: 'lookout', carry: 'waterkeeper', hammer: 'cooper' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BUBBLE_CSS = `.twvb{position:fixed;left:0;top:0;z-index:21;pointer-events:none;max-width:230px;padding:6px 10px;border-radius:10px;background:rgba(8,30,46,.82);color:#eaf7ff;
  font:12.5px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;opacity:0;transition:opacity .35s;will-change:transform;visibility:hidden}
.twvb.on{opacity:1;visibility:visible}.twvb b{display:block;color:#ffd27a;font-size:11px;font-weight:600;margin-bottom:1px}`;

/** The plan of Brightwater for the package's own Ringwater (layout.js), with its own ground: worked out once, on first use. */
let _plan = null, _shape = null;
export function setShape(fn) { _shape = fn; }   // ringatoll.js hands its shape() over at import (no import cycle)
export function brightwater() {
  if (_plan) return _plan;
  const I = ISLANDS.find((q) => q.motu && q.motu[0]?.id === 'brightwater');
  if (!I || !_shape) return null;
  _plan = villagePlan(I, _shape(I).height); return _plan;
}
const lazy = (pick) => new Proxy({}, { get: (_, k) => { const p = brightwater(); const o = p ? pick(p) : null; return o ? o[k] : undefined; },
  ownKeys: () => { const p = brightwater(); return p ? Reflect.ownKeys(pick(p)) : []; }, getOwnPropertyDescriptor: (_, k) => { const p = brightwater(), o = p ? pick(p) : null; return o && k in o ? { value: o[k], enumerable: true, configurable: true } : undefined; } });
/** The stall's spot (task 2.4): { x, z, ry, r }. */
export const STALL = lazy((p) => p.stall);
/** The canoe shed (task 2.4): { x, z, ry, w, d, door, slip }. */
export const CANOE_SHED = lazy((p) => ({ x: p.shed.x, z: p.shed.z, ry: p.shed.ry, w: p.shed.w, d: p.shed.dp, door: p.shed.door, slip: p.shed.slip }));

/**
 * The village system (systems.js installs it with the loader's ctx). Everything in ctx is optional: with none (a test, a page
 * without a scene) it only answers where people are.
 *   update(dt)  hide(on)  dispose()
 *   people      [{ id, name, x, z, built, visible, inside, doing }]   (tests)
 *   talk(id)    talk to a person now (what E does near them); returns the line said; a teacher (people.js teach) also calls cooking.teach(id)
 *   bark(id)    tests: make a person bark now (the cooldown still holds); returns { sit, line } or null
 */
export function installVillage(ctx = {}) {
  const { scene = null, state = null, player = null, camera = null, world = null, journal = null, weather = null } = ctx;
  const plan = brightwater();
  const clockT = () => (ctx.clock && Number.isFinite(ctx.clock.t) ? ctx.clock.t : tNow);
  let tNow = 0, hidden = false, disposed = false, buildWait = 0;
  const hour = () => (state && typeof state.hour === 'function' ? state.hour() : 12);
  const cooking = () => ctx.cooking || (typeof window !== 'undefined' && window.__tw && window.__tw.cooking) || null;
  const FA = scene ? folkActs(scene) : null;
  const barker = createBarker({ rng: mulberry(20230), data: Object.fromEntries(PEOPLE.map((P) => [P.id, P.barks])) });
  const people = PEOPLE.map((P, i) => ({ P, i, x: 0, z: 0, yaw: 0, built: false, visible: false, inside: false, doing: null, moving: false,
    rig: null, anim: null, S: null, fa: null, pr: null, it: null, rm: null, talkT: 0, talks: 0, hold: null, bubble: null, w: {}, ...newLife(i, P) }));
  const days = plan ? villageDays(plan) : null, notice = createNotice({ seed: 20230 }), seen = watchFor(ctx);   // folk-life.js: the day as it is lived, storms, noticing you
  if (days) days.reset();   // (another region's weather may have been read since)
  const sev = weather && weather.at && plan ? severity(weather, plan.centre.x, plan.centre.z) : null, standsAt = (a) => !!(ACTS[a] && ACTS[a].ground);
  const room = roomAt(world);   // where one of them may step
  const groundY = (x, z) => (world && world.walkHeight ? world.walkHeight(x, z) : world && world.groundAt ? world.groundAt(x, z) : 0);

  // ---- bubbles: one element each, made the first time a person speaks
  let root = null;
  function bubbleOf(V) {
    if (typeof document === 'undefined') return null;
    if (!root) {
      if (!document.getElementById('twvb-css')) { const st = document.createElement('style'); st.id = 'twvb-css'; st.textContent = BUBBLE_CSS; document.head.appendChild(st); }
      root = document.createElement('div'); root.className = 'twvb-root'; root.setAttribute('aria-hidden', 'true'); document.body.appendChild(root);
    }
    if (!V.bubble) { const el = document.createElement('div'); el.className = 'twvb'; const n = document.createElement('b'), t = document.createElement('span'); el.append(n, t); root.appendChild(el); V.bubble = { el, n, t, at: -1e9, shown: false, text: '' }; }
    return V.bubble;
  }
  const said = [];   // the lines said lately (tests): { who, sit, line, t }
  function speak(V, r) {
    said.push({ who: V.P.id, sit: r.sit, line: r.line, t: tNow }); if (said.length > 40) said.shift();
    const B = bubbleOf(V); if (!B) return;
    B.n.textContent = V.P.name; B.t.textContent = r.line; B.text = r.line; B.at = tNow;
  }
  const barkCtx = { hour: 12, kind: 'calm', rain: 0, storm: 0, events: {} };
  function refreshBarkCtx() { const W = weather && weather.state; barkCtx.hour = hour(); barkCtx.kind = W ? W.kind : 'calm'; barkCtx.rain = W ? W.rain : 0; barkCtx.storm = W ? W.storm : 0; }
  const _v = new THREE.Vector3();
  function placeBubbles() {
    if (!root || !camera) return;
    const w = globalThis.innerWidth || 1, h = globalThis.innerHeight || 1;
    for (const V of people) {
      const B = V.bubble; if (!B) continue;
      const live = !hidden && V.visible && !V.inside && tNow - B.at < BARK.show;
      let vis = false;
      if (live) { _v.set(V.x, groundY(V.x, V.z) + 2.15, V.z).project(camera); vis = _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05; if (vis) B.el.style.transform = `translate(${Math.round((_v.x * 0.5 + 0.5) * w)}px,${Math.round((-_v.y * 0.5 + 0.5) * h)}px) translate(-50%,-100%)`; }
      if (vis !== B.shown) { B.shown = vis; B.el.classList.toggle('on', vis); }
    }
  }

  // ---- talking
  function sayToast(V, line) {
    const role = V.P.role.charAt(0).toLowerCase() + V.P.role.slice(1);
    const html = `<b>${esc(V.P.name)}</b>, ${esc(role)}<br><span>“${esc(line)}”</span>`;
    if (journal && journal.toast) journal.toast(html, 6); else if (player && player.say) player.say(`${V.P.name}: ${line}`, player._t);
  }
  function talk(id) {
    const V = people.find((q) => q.P.id === id); if (!V) return null;
    const line = V.P.talk[V.talks % V.P.talk.length]; V.talks++;
    V.talkT = TUNE.talkS; V.hold = { x: V.x, z: V.z };
    sayToast(V, line);
    if (state && state.emit) state.emit('villagerTalk', { region: 'coral', who: id, n: V.talks });
    // task 2.5: a teacher gives their dish (cooking.js api.teach: free, once; it says the dish itself). The region ctx has no cooking
    // key, so the game's handle (window.__tw.cooking) answers unless a ctx passes one.
    if (V.P.teach) { const cook = cooking(); if (cook && typeof cook.teach === 'function') try { cook.teach(id); } catch (e) { console.warn('[coral] teach', id, e); } }
    return line;
  }

  // ---- building one person (character.js rig, animator, folk-acts record, the E interactable)
  // (in slices of the ledger's grant, character.js buildCharacterSteps: start() begins the rig, build() puts it together once its models are made)
  const lookFor = (V) => ({ ...V.P.look, age: V.P.age, kit: false });
  function start(V) { V.job = buildCharacterSteps(lookFor(V)); }
  function build(V) {
    const look = lookFor(V);
    const rig = V.job.finish(); V.job = null;
    rig.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    rig.root.name = 'brightwater-' + V.P.id; rig.root.visible = false;
    V.rig = rig; V.anim = createAnimator(rig); V.S = { mode: 'walk', speed: 0, grounded: true, vy: 0, yawRate: 0 };
    scene.add(rig.root);
    V.fa = FA.add(rig, V.anim, { look, kind: 'village', id: V.P.id, seed: V.i, kit: false, S: V.S });
    V.pr = { rig, anim: V.anim, S: V.S, fa: V.fa };
    if (state && state.addInteractable) {
      V.it = { id: 'brightwater-' + V.P.id, region: 'coral', x: V.x, z: V.z, r: 2.2, label: `E talk to ${V.P.name}`, enabled: () => !hidden && V.visible && !V.inside, use: () => talk(V.P.id) };
      V.rm = state.addInteractable(V.it);
    }
    V.built = true;
  }
  function unbuild(V) {
    if (V.rm) V.rm(); V.rm = null; V.it = null;
    if (V.fa && FA) FA.remove(V.fa); V.fa = null;
    if (V.rig) { V.rig.root.removeFromParent(); V.rig.root.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); }); }
    V.rig = null; V.job = null; V.built = false; V.visible = false;
    if (V.bubble) { V.bubble.el.remove(); V.bubble = null; }
  }

  // ---- the rooms (rooms.js; built with the village): which are drawn and in what light, and who is in
  let indoors = null, inRooms = null;
  function roomsUpdate(dt) {
    const R = BUILT.rooms;
    if (R !== inRooms) { if (indoors) indoors.dispose(); indoors = null; inRooms = R; if (R && scene && FA) indoors = createIndoors({ parent: scene, rooms: R, player, camera, FA, buildCharacterSteps, createAnimator, hour, who: INDOORS }); }
    if (!R) return;
    R.update(!hidden && player && player.position ? player.position : null, SHARED.lamp ? SHARED.lamp.value : 0); if (BUILT.hall) BUILT.hall.update(!hidden && player && player.position ? player.position : null, SHARED.lamp ? SHARED.lamp.value : 0); if (indoors) indoors.update(dt, clockT());
  }
  function update(dt = 0) {
    if (disposed || !plan) return;
    tNow += dt; roomsUpdate(dt);
    const h = hour(), cam = camera ? camera.position : (player ? player.position : null);
    const dVill = cam ? Math.hypot(cam.x - plan.centre.x, cam.z - plan.centre.z) : 1e9;
    // build one person at a time once the camera is near (each rig is a heavy build)
    buildWait -= dt;
    // (a taker of the frame-build ledger, lod.js frameBudget: a rig is built in slices of its grant)
    if (!hidden && scene && FA && dVill < TUNE.buildR && buildWait <= 0) {
      const V = people.find((q) => !q.built);
      if (V) frameBudget.run('brightwater', 2, (ms) => { if (!V.job) start(V); if (V.job.step(ms)) { build(V); buildWait = TUNE.buildGap; } }, { d: Math.max(0, dVill - 150) });
    }
    const t = clockT(), T = sev && Number.isFinite(weather.time) ? weather.time : null;
    if (T !== null) days.sense(T, sev);
    notice.step(dt, tNow, people, seen.read(tNow));
    const onFoot = player && player.position && player.mode === 'walk' ? player.position : null;
    for (const V of people) {
      const w = days.at(V.i, h, T, V.w); live(V, w, dt, player); stepRound(V, w, people, onFoot, dt, room);
      if (!V.moving) V.quay = BY_WATER.has(w.place);
      if (!V.built) continue;
      const cd = cam ? Math.hypot(cam.x - V.x, cam.z - V.z) : 0;
      V.visible = !hidden && !V.inside && cd < (BUILT.rooms?.inside ? 22 : TUNE.drawR);   // (from inside a room only those near its door)
      V.rig.root.visible = V.visible;
      if (V.it) { V.it.x = V.x; V.it.z = V.z; }
      if (!V.visible) continue;
      const y = groundY(V.x, V.z);
      V.rig.root.position.set(V.x, y, V.z); V.rig.root.rotation.y = V.yaw + V.turn;
      const sp = V.moving ? w.pace : 0;
      V.S.speed += (sp - V.S.speed) * Math.min(1, dt * 6);
      if (cd < TUNE.poseR) V.anim.update(dt, t, V.S);
      const doing = actOf(V, w, V.i, T, standsAt), plan2 = doing === 'listen' ? 'fire' : doing ? 'work' : 'home';
      FA.villager(V, ACT_JOB[doing] ?? null, dt, t, plan2, V.moving, V.talkT > 0 || V.chat, y, cd);
      if (V.sit > 0.4 && w.seat && !V.moving) V.S.seat = w.seat.top - y;
      if (cd < TUNE.poseR) pose(V, dt, t, V.yaw, standsAt);
    }
    // barks: a line as you pass (bark-rules.js: one per person per 90 s, two never at once, only within a few metres)
    if (player && !hidden && !(state && state.paused)) {
      refreshBarkCtx();
      const px = player.position.x, pz = player.position.z, r2 = BARK.range * BARK.range;
      for (const V of people) {
        if (!V.visible || V.inside || V.talkT > 0) continue;
        const dx = V.x - px, dz = V.z - pz; if (dx * dx + dz * dz > r2) continue;
        if (!barker.ready(V.P.id, tNow)) continue;
        const r = barker.tryBark(V.P.id, V.P.id, tNow, barkCtx); if (r) speak(V, r);
      }
    }
    placeBubbles();
  }
  function hide(on = true) {
    hidden = !!on;
    for (const V of people) if (V.rig) { V.rig.root.visible = false; V.visible = false; }
    placeBubbles();
  }
  function dispose() {
    if (disposed) return; disposed = true; seen.dispose();
    for (const V of people) unbuild(V); if (indoors) indoors.dispose(); indoors = inRooms = null;
    if (root) { root.remove(); root = null; }
  }
  return {
    update, hide, dispose, talk, plan,
    /** For the camera boom: the walls and the ceiling of the room the player stands in. */
    solidAt: (x, y, z) => !!inRooms && !!player && inRooms.solidAt(player.position, x, y, z), get room() { return inRooms && inRooms.inside ? inRooms.inside.kind : null; },
    bark(id) { const V = people.find((q) => q.P.id === id); if (!V) return null; refreshBarkCtx(); const r = barker.tryBark(id, id, tNow, barkCtx); if (r) speak(V, r); return r; },
    get said() { return said.slice(); },
    get people() { return people.map((V) => ({ id: V.P.id, name: V.P.name, x: V.x, z: V.z, built: V.built, visible: V.visible, inside: V.inside, doing: V.doing, moving: V.moving, sheltering: !!V.w.sheltering, noticing: V.nt.on ? V.nt.mode : null })); },
    person(id) { const V = people.find((q) => q.P.id === id); return V ? { id, x: V.x, z: V.z, visible: V.visible, inside: V.inside, doing: V.doing } : null; },
  };
}
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

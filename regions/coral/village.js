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
import * as THREE from 'three';
import * as S from '../../shore.js';
import { mulberry } from '../../islands/common.js';
import { ringPlan } from './islands/plan.js';
import { ISLANDS } from './layout.js';
import { PEOPLE } from './people.js';
import { buildCharacterSteps, createAnimator } from '../../character.js';
import { folkActs } from '../../folk-acts.js';
import { createBarker, TUNE as BARK } from '../../bark-rules.js';
import { frameBudget } from '../../lod.js';

export const TUNE = {
  walk: 1.2,        // m/s, a villager's walking pace (an old person: 0.8 of it)
  secPerHour: 50,   // state.js DAY_SECONDS / 24: real seconds in a game hour
  drawR: 220,       // m from the camera: people are drawn within this
  poseR: 90,        // m: posed (animated) within this
  buildR: 900,      // m from the village: people are built (one at a time) once the camera is this close
  buildGap: 0.35,   // s between two builds (each is one character.js rig, about 70 ms)
  talkS: 4,         // s a person stops and faces you after you talk to them
  deckY: 1.25,      // walkways and the stilt houses' verandas
  stiltFloor: 1.45, // the stilt houses' floors
};
const HOUR = TUNE.secPerHour;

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
  shore: [   // shore houses: s, d, width along the shore, depth
    { id: 'h1', s: 84, d: 20, w: 6.2, dp: 4.6 }, { id: 'h2', s: 70, d: 22, w: 5.6, dp: 4.4 }, { id: 'h3', s: 56, d: 19, w: 6.0, dp: 4.4 },
    { id: 'h4', s: -46, d: 20, w: 6.4, dp: 4.8 }, { id: 'h5', s: -76, d: 21, w: 5.8, dp: 4.4 },
  ],
  stilt: [   // stilt houses over the reef flat: s, how far out (m, along the walkway's axis)
    { id: 'h6', s: -34, out: 20 }, { id: 'h7', s: -19, out: 22 }, { id: 'h8', s: 38, out: 21 },
  ],
  green: { s: 0, d: 13 }, meeting: { s: 0, d: 33, w: 15, dp: 9.5 },
  shed: { s: -62, d: 6, w: 11, dp: 5.5 }, oven: { s: -22, d: 21 }, racks: { s: 46, d: 30 }, nets: { s: 28, d: 26 },
  stall: { s: 20, d: 11, r: 3.5 }, jetty: { s: 8 }, taro: { s: -30, d: 52 }, palms: { s: 36, d: 56 }, lookout: { s: -6, c: 46 }, beach: { s: -10 },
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
  return villagePlan(I, H);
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
  const pathAt = (s) => pt(s, 12);
  // the path between two places along it: their own points and every 10 m step between
  plan.pathAt = pathAt;
  plan.pathBetween = (a, b) => { const out = [pathAt(a)], dn = Math.sign(b - a); for (let k = (dn > 0 ? Math.floor(a / 10) + 1 : Math.ceil(a / 10) - 1) * 10; dn > 0 ? k < b : k > b; k += dn * 10) out.push(pathAt(k)); if (b !== a) out.push(pathAt(b)); return out; };

  // shore houses: on short stilts, their doors toward the lagoon
  for (const h of LAYOUT.shore) {
    const c = pt(h.s, h.d), ry = faceL + 0.06 * Math.sin(h.s * 1.7), fx = Math.sin(ry), fz = Math.cos(ry);
    const floor = groundMax(c.x, c.z, Math.hypot(h.w, h.dp) / 2) + 0.7;
    const door = { x: c.x + fx * (h.dp / 2 + 1.1), z: c.z + fz * (h.dp / 2 + 1.1) };
    plan.houses.push({ id: h.id, kind: 'shore', x: c.x, z: c.z, ry, w: h.w, dp: h.dp, floor, door, s: h.s });
    plan.boxes.push({ x: c.x, z: c.z, hw: h.w / 2 + 0.1, hd: h.dp / 2 + 0.1, rot: ry });
    place(`home:${h.id}`, door, ry + Math.PI, { ps: h.s, spur: [door] });
  }
  // stilt houses out over the reef flat, square to the axes, each on its own walkway from the shore
  for (const h of LAYOUT.stilt) {
    const sp = pt(h.s, 0), cx = sp.x + A[0] * h.out, cz = sp.z + A[1] * h.out, w = 5.2, dp = 4.2, ver = 1.7;
    // the walkway's root: back along the axis from the house until the ground is within a step of the deck
    let rx = cx, rz = cz, k = 0; while (k < 120 && H(rx, rz) < TUNE.deckY - 0.4) { rx -= A[0]; rz -= A[1]; k++; }
    const near = { x: cx - A[0] * (dp / 2), z: cz - A[1] * (dp / 2) }, verMid = { x: near.x - A[0] * ver / 2, z: near.z - A[1] * ver / 2 };
    const ry = Math.atan2(-A[0], -A[1]);   // the door faces back along the walkway
    plan.houses.push({ id: h.id, kind: 'stilt', x: cx, z: cz, ry, w, dp, floor: TUNE.stiltFloor, door: verMid, root: { x: rx, z: rz }, ver, s: h.s, A });
    // walk: the walkway (1.6 m wide) from 1.5 m inland of the root to the veranda, and the veranda (the house's width)
    const wx0 = rx - A[0] * 1.5, wz0 = rz - A[1] * 1.5, wx1 = near.x - A[0] * ver, wz1 = near.z - A[1] * ver;
    const way = rect(wx0 - across.x * 0.8, wz0 - across.z * 0.8, wx1 + across.x * 0.8, wz1 + across.z * 0.8, TUNE.deckY);
    plan.walk.push(way, rect(wx1 - across.x * w / 2, wz1 - across.z * w / 2, near.x + across.x * w / 2, near.z + across.z * w / 2, TUNE.deckY));
    plan.houses[plan.houses.length - 1].walkway = way;
    plan.boxes.push({ x: cx, z: cz, hw: w / 2, hd: dp / 2, rot: 0 });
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
    place('meeting', c, ry + Math.PI, { spread: 3.6, ps: 0, spur: [g, c] });
  }
  // the canoe shed on the beach: open toward the lagoon, a back wall, two canoes on chocks
  {
    const D = LAYOUT.shed, c = pt(D.s, D.d), ry = faceL, fx = Math.sin(ry), fz = Math.cos(ry);
    const door = { x: c.x + fx * (D.dp / 2 + 0.2), z: c.z + fz * (D.dp / 2 + 0.2) }, slip = pt(D.s, 1.5);
    plan.shed = { x: c.x, z: c.z, ry, w: D.w, dp: D.dp, door, slip: { x: slip.x, z: slip.z, ry }, floor: groundMax(c.x, c.z, 5) };
    plan.boxes.push({ x: c.x - fx * (D.dp / 2), z: c.z - fz * (D.dp / 2), hw: D.w / 2, hd: 0.2, rot: ry });   // the back wall
    for (const u of [-1, 1]) for (const v of [-1, 1]) plan.obstacles.push({ x: c.x + Math.cos(ry) * u * (D.w / 2 - 0.2) + fx * v * (D.dp / 2 - 0.2), z: c.z - Math.sin(ry) * u * (D.w / 2 - 0.2) + fz * v * (D.dp / 2 - 0.2), r: 0.22 });
    place('shed', door, ry + Math.PI, { spread: 2.4, ps: D.s, spur: [door] });
    place('slip', slip, ry, { spread: 2.2, ps: D.s, spur: [slip] });
  }
  // the earth oven and its shelter, the fish racks, the net-mending shade, the taro patch, the palm grove, the lookout
  { const c = pt(LAYOUT.oven.s, LAYOUT.oven.d); plan.oven = { x: c.x, z: c.z, ry: faceL }; plan.obstacles.push({ x: c.x, z: c.z, r: 1.3 });
    const o = { x: c.x + Math.sin(faceL) * 3.0, z: c.z + Math.cos(faceL) * 3.0 }; place('oven', o, faceL + Math.PI, { spread: 2.6, ps: LAYOUT.oven.s, spur: [o] }); }
  { const c = pt(LAYOUT.racks.s, LAYOUT.racks.d); plan.racks = { x: c.x, z: c.z, ry: faceL + Math.PI / 2, len: 9 };
    const rx = Math.cos(plan.racks.ry), rz = -Math.sin(plan.racks.ry);
    for (const u of [-4.5, -1.5, 1.5, 4.5]) plan.obstacles.push({ x: c.x + rx * u, z: c.z + rz * u, r: 0.2 });
    const o = { x: c.x + Math.sin(faceL) * 1.6, z: c.z + Math.cos(faceL) * 1.6 }; place('racks', o, faceL + Math.PI, { spread: 2.5, ps: LAYOUT.racks.s, spur: [o] }); }
  { const c = pt(LAYOUT.nets.s, LAYOUT.nets.d); plan.nets = { x: c.x, z: c.z }; place('nets', c, faceL, { spread: 2.2, ps: LAYOUT.nets.s, spur: [c] }); }
  { const c = pt(LAYOUT.taro.s, LAYOUT.taro.d); plan.taro = { x: c.x, z: c.z, r: 7 }; place('taro', c, faceL, { spread: 3, ps: LAYOUT.taro.s, spur: [pt(LAYOUT.taro.s, 32), c] }); }
  { const c = pt(LAYOUT.palms.s, LAYOUT.palms.d); plan.palms = { x: c.x, z: c.z, r: 14 }; place('palms', c, faceL, { spread: 4, ps: LAYOUT.palms.s, spur: [pt(LAYOUT.palms.s, 32), c] }); }
  { const L2 = LAYOUT.lookout, c = F.at(L2.s, L2.c); place('lookout', c, faceSea, { spread: 3, ps: L2.s, spur: [pt(L2.s, 40), pt(L2.s, 70), c] }); }
  { const c = pt(LAYOUT.beach.s, 3); place('beach', c, faceL, { spread: 3.5, ps: LAYOUT.beach.s, spur: [c] }); }
  // the stall: kept clear for task 2.4, by the green, facing the lagoon
  { const c = pt(LAYOUT.stall.s, LAYOUT.stall.d); plan.stall = { x: c.x, z: c.z, ry: faceL, r: LAYOUT.stall.r };
    const o = { x: c.x - Math.sin(faceL) * 1.2, z: c.z - Math.cos(faceL) * 1.2 }; place('stall', o, faceL, { ps: LAYOUT.stall.s, spur: [o] }); }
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
    const [wx0, wz0] = P2(dx0, dz0, 0, -1.1), [ex, ez] = P2(dx0, dz0, dLen - 3.4, 1.1), [hx0, hz0] = P2(dx0, dz0, dLen - 3.4, -2.1), [hx1, hz1] = P2(dx0, dz0, dLen, 2.1);
    plan.jettyWalk = [rect(wx0, wz0, ex, ez, top), rect(hx0, hz0, hx1, hz1, top)];   // as shore.js addDock makes them
    plan.causeway = rect(cx0, cz0, cx1, cz1, top);
    plan.walk.push(plan.causeway);
    const root = { x: rx - A[0] * 4, z: rz - A[1] * 4 }, on = { x: rx + A[0] * 2, z: rz + A[1] * 2 };
    place('jetty', on, Math.atan2(A[0], A[1]), { deck: true, ps: LAYOUT.jetty.s, spur: [root, on] });
    place('jettyEnd', plan.jetty.end, Math.atan2(A[0], A[1]), { deck: true, spread: 1.4, ps: LAYOUT.jetty.s, spur: [root, on, plan.jetty.end] });
  }
  plan.centre = g;
  for (const p of Object.values(plan.places)) p.route = routeBetween(plan, 'green', p.id);   // from the green (the tests walk these)
  return plan;
}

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

// ---------------------------------------------------------------------------------------------------------------------------------
// the models (all into the island's merged props mesh, vertex colours)
// ---------------------------------------------------------------------------------------------------------------------------------
const C = S.C;
const COL = {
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
const HIP = hipGeo(0.32), HIP_LONG = hipGeo(0.4), GABLE = hipGeo(0.5);
const { box, cyl, mat: M4 } = S;
const post = (b, x, y0, z, y1, r = 0.11, col = COL.post) => b.add(S.unitCyl5, M4(x, y0, z, 0, 0, 0, r, y1 - y0, r), col);
const roof = (b, geo, x, y, z, ry, w, h, d, col = COL.thatch) => b.add(geo, M4(x, y, z, 0, ry, 0, w, h, d), (v) => (v.y > y + h * 0.85 ? COL.ridge : col), { double: true, jitter: 0.08 });
/** local (u along the house's width, v toward its front) -> world */
const loc = (x, z, ry) => { const fx = Math.sin(ry), fz = Math.cos(ry), rx = Math.cos(ry), rz = -Math.sin(ry); return (u, v) => [x + rx * u + fx * v, z + rz * u + fz * v]; };

function shoreHouse(b, h, H) {
  const P = loc(h.x, h.z, h.ry), y = h.floor;
  for (const u of [-1, 1]) for (const v of [-1, 1]) { const [x, z] = P(u * (h.w / 2 - 0.25), v * (h.dp / 2 - 0.25)); post(b, x, H(x, z) - 0.3, z, y, 0.13); }
  box(b, h.x, y - 0.08, h.z, h.w + 0.3, 0.16, h.dp + 0.3, COL.floor, h.ry);
  box(b, h.x, y + 1.05, h.z, h.w, 2.1, h.dp, (v) => (v.y < y + 0.5 ? COL.wallD : COL.wall), h.ry, 0, 0, { jitter: 0.06 });
  { const [x, z] = P(0.4, h.dp / 2 + 0.02); box(b, x, y + 0.85, z, 1.0, 1.7, 0.08, COL.door, h.ry); }
  { const [x, z] = P(-1.6, h.dp / 2 + 0.02); box(b, x, y + 1.3, z, 0.8, 0.6, 0.08, COL.door, h.ry); }
  roof(b, HIP, h.x, y + 2.05, h.z, h.ry, h.w + 1.6, 2.2, h.dp + 1.6);
  // two steps down from the door
  for (let i = 1; i <= 2; i++) { const [x, z] = P(0.4, h.dp / 2 + 0.25 + i * 0.35); box(b, x, y - i * (y - H(x, z)) / 3, z, 1.1, 0.12, 0.36, COL.plank, h.ry); }
}
function stiltHouse(b, h, H) {
  const P = loc(h.x, h.z, h.ry), y = h.floor;
  // piles under the house and the veranda (the house's local v points back toward the shore, the veranda's side)
  for (const u of [-1, 0, 1]) for (const v of [-1, 1, 1 + h.ver / (h.dp / 2)]) { const [x, z] = P(u * (h.w / 2 - 0.2), v * (h.dp / 2 - 0.2)); post(b, x, Math.min(H(x, z), 0) - 0.4, z, y, 0.12); }
  box(b, h.x, y - 0.08, h.z, h.w + 0.2, 0.16, h.dp + 0.2, COL.floor, h.ry);
  { const [x, z] = P(0, h.dp / 2 + h.ver / 2); box(b, x, TUNE.deckY - 0.08, z, h.w, 0.14, h.ver, COL.plank, h.ry, 0, 0, { jitter: 0.08 }); }
  box(b, h.x, y + 1.0, h.z, h.w, 2.0, h.dp, (v) => (v.y < y + 0.4 ? COL.wallD : COL.wall), h.ry, 0, 0, { jitter: 0.06 });
  { const [x, z] = P(0, h.dp / 2 + 0.02); box(b, x, y + 0.85, z, 0.95, 1.7, 0.08, COL.door, h.ry); }
  roof(b, HIP, h.x, y + 1.95, h.z, h.ry, h.w + 1.4, 2.0, h.dp + 1.6 + h.ver * 0.6);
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
  for (const [u, v] of [[-0.3, -0.2], [0.35, 0.15], [0, -0.5]]) { const [x, z] = P(u * M.w * 0.6, v * M.dp * 0.6); box(b, x, y + 0.01, z, 2.6, 0.03, 1.8, COL.mat, M.ry + u, 0, 0, { jitter: 0.1 }); }
  for (const p of M.posts) post(b, p.x, y - 0.3, p.z, y + 2.7, 0.15, COL.postL);
  for (const v of [-1, 1]) { const [x, z] = P(0, v * (M.dp / 2 - 0.3)); box(b, x, y + 2.75, z, M.w, 0.2, 0.2, COL.post, M.ry); }   // the plates on the posts
  roof(b, HIP_LONG, M.x, y + 2.7, M.z, M.ry, M.w + 2.6, 4.4, M.dp + 3.0);
}
function canoe(b, x, y, z, ry, len, H) {
  const P = loc(x, z, ry);
  box(b, x, y + 0.25, z, 0.55, 0.45, len, COL.hull, ry, 0, 0, { jitter: 0.06 });
  for (const v of [-1, 1]) { const [px, pz] = P(0, v * (len / 2 + 0.25)); box(b, px, y + 0.35, pz, 0.35, 0.3, 0.6, COL.hullL, ry, v * 0.35); }   // the upturned ends
  { const [fx, fz] = P(-1.9, 0); box(b, fx, y + 0.12, fz, 0.22, 0.2, len * 0.55, COL.float, ry); }                 // the float
  for (const v of [-0.6, 0.6]) { const [bx, bz] = P(-0.95, v); box(b, bx, y + 0.5, bz, 2.1, 0.08, 0.1, COL.postL, ry); }   // the booms
  for (const v of [-0.35, 0.35]) { const [cx, cz] = P(0, v * len); box(b, cx, (y + H(cx, cz)) / 2 - 0.05, cz, 0.5, Math.max(0.1, y - H(cx, cz) + 0.1), 0.25, COL.post, ry); }   // chocks
}
function canoeShed(b, D, H) {
  const P = loc(D.x, D.z, D.ry), y = D.floor;
  for (const u of [-1, 1]) for (const v of [-1, 1]) { const [x, z] = P(u * (D.w / 2 - 0.2), v * (D.dp / 2 - 0.2)); post(b, x, H(x, z) - 0.3, z, y + 3.0, 0.14, COL.postL); }
  { const [x, z] = P(0, -D.dp / 2); box(b, x, y + 1.2, z, D.w, 2.4, 0.18, COL.wallD, D.ry, 0, 0, { jitter: 0.06 }); }
  roof(b, GABLE, D.x, y + 2.9, D.z, D.ry, D.w + 1.4, 1.9, D.dp + 1.6);
  // two canoes inside on chocks, bows to the lagoon; a paddle against the wall
  for (const u of [-2.2, 2.4]) { const [x, z] = P(u, 0.1); canoe(b, x, y + 0.35, z, D.ry, Math.min(D.dp + 1.2, 6.5), H); }
  { const [x, z] = P(4.6, -D.dp / 2 + 0.3); box(b, x, y + 0.9, z, 0.12, 1.8, 0.05, COL.postL, D.ry, 0.15); }
}
function oven(b, O, H) {
  const y = H(O.x, O.z);
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, x = O.x + Math.sin(a) * 0.95, z = O.z + Math.cos(a) * 0.95; b.add(S.unitIco, M4(x, y + 0.05, z, a, a, 0, 0.32, 0.22, 0.3), i % 2 ? COL.stone : COL.stoneD); }
  box(b, O.x, y + 0.08, O.z, 1.3, 0.16, 1.3, COL.ember, 0.3);
  box(b, O.x + 0.2, y + 0.25, O.z - 0.1, 1.0, 0.18, 0.8, COL.leafD, 0.7);   // leaves over the food
  const P = loc(O.x, O.z, O.ry);   // a lean-to shelter behind it
  for (const u of [-1, 1]) for (const v of [-1.6, 0.4]) { const [x, z] = P(u * 1.8, v - 1.2); post(b, x, H(x, z) - 0.2, z, y + (v > 0 ? 2.1 : 1.5), 0.08); }
  { const [x, z] = P(0, -1.8); b.add(S.unitBox, M4(x, y + 1.85, z, -0.3, O.ry, 0, 4.2, 0.12, 2.6), COL.thatchD); }
}
function racks(b, R, H) {
  const P = loc(R.x, R.z, R.ry - Math.PI / 2), y = H(R.x, R.z);
  for (const u of [-4.5, -1.5, 1.5, 4.5]) { const [x, z] = P(u, 0); post(b, x, H(x, z) - 0.2, z, y + 1.6, 0.06); }
  for (const hgt of [1.05, 1.5]) { box(b, R.x, y + hgt, R.z, 9.4, 0.06, 0.06, COL.postL, R.ry - Math.PI / 2); }
  for (let i = 0; i < 16; i++) { const u = -4.2 + i * 0.56, [x, z] = P(u, 0); box(b, x, y + (i % 2 ? 1.25 : 0.8), z, 0.12, 0.42, 0.05, COL.fish, R.ry - Math.PI / 2, 0, 0, { jitter: 0.15 }); }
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
    b.add(S.unitIco, M4(x, r.y - 0.35 - rng() * 0.3, z, rng() * 3, rng() * 3, 0, s * 1.3, s, s * 1.1), rng() < 0.5 ? COL.stone : COL.stoneD);
  }
}
function stallPad(b, T, H) {   // the stall's ground: swept coral gravel only (task 2.4 builds the stall itself)
  const y = H(T.x, T.z); box(b, T.x, y - 0.02, T.z, T.r * 1.6, 0.06, T.r * 1.4, COL.gravel, T.ry, 0, 0, { jitter: 0.04 });
}

/** The island build's hook (ringatoll.js build): Brightwater into K (a shore.js beginIsland record). */
export function* dressVillage(K, I) {
  const H = K.H, plan = villagePlan(I, H); if (!plan) return null;
  const b = K.builder, pace = K.pace;
  const tick = function* () { if (pace.due()) { yield 'village'; pace.resume(); } };
  for (const h of plan.houses) { (h.kind === 'shore' ? shoreHouse : stiltHouse)(b, h, H); yield* tick(); }
  for (const h of plan.houses) if (h.kind === 'stilt') walkway(b, h.walkway, h.A, H);
  causeway(b, plan, H);
  yield* tick();
  meetingHouse(b, plan.meeting, H); yield* tick();
  canoeShed(b, plan.shed, H); yield* tick();
  oven(b, plan.oven, H); racks(b, plan.racks, H); netShade(b, plan.nets, H); stallPad(b, plan.stall, H); yield* tick();
  // a canoe drawn up on the beach by the shed, another at the slip
  { const s = plan.shed.slip, P = loc(s.x, s.z, s.ry); const [x, z] = P(3.5, 0.5); canoe(b, x, H(x, z) + 0.1, z, s.ry + 0.15, 6.2, H); }
  const dk = S.addDock(b, mulberry((I.seed || 1) * 131 + 7), H, plan.jetty.x0, plan.jetty.z0, plan.jetty.dir, plan.jetty.len);
  K.walk.push(...dk.walk, ...plan.walk); K.docks.push(dk.dock); K.obstacles.push(...dk.obstacles, ...plan.obstacles); K.boxes.push(...plan.boxes);
  yield* tick();
  // the taro patch (broad leaves in rows), palms round the green and along the path, the grove behind kept by villageClear
  const sc = K.sc, rng = mulberry((I.seed || 1) * 977 + 23);
  for (let i = 0; i < 30; i++) { const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * plan.taro.r, x = plan.taro.x + Math.sin(a) * r, z = plan.taro.z + Math.cos(a) * r, h = H(x, z); if (h > 0.6) sc.add('fern', x, h - 0.05, z, { ry: rng() * 6.3, s: 1.1 + rng() * 0.5 }); }
  const busy = (x, z, r) => plan.houses.some((h) => Math.hypot(h.x - x, h.z - z) < Math.max(h.w, h.dp) / 2 + r) || Math.hypot(plan.meeting.x - x, plan.meeting.z - z) < plan.meeting.w / 2 + r ||
    Math.hypot(plan.shed.x - x, plan.shed.z - z) < plan.shed.w / 2 + r || Math.hypot(plan.stall.x - x, plan.stall.z - z) < plan.stall.r + r ||
    Object.values(plan.places).some((p) => Math.hypot(p.x - x, p.z - z) < 3.5 + r) || [plan.oven, plan.racks, plan.nets].some((q) => Math.hypot(q.x - x, q.z - z) < 5 + r);
  let palms = 0;
  for (let i = 0; i < 120 && palms < 10; i++) {
    const s = -120 + rng() * 240, d = 4 + rng() * 38, p = plan.pt(s, d), h = H(p.x, p.z);
    if (h < 0.8 || busy(p.x, p.z, 2.5) || Math.abs(d - 12) < 2.5) continue;
    sc.add('palm' + ((rng() * 4) | 0), p.x, h - 0.1, p.z, { ry: rng() * 6.3, s: 0.85 + rng() * 0.35 }); K.obstacles.push({ x: p.x, z: p.z, r: 0.45 }); palms++;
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
  for (const h of plan.houses) { box(b, h.x, h.floor + 1.0, h.z, h.w, 2.0, h.dp, COL.wall, h.ry); b.add(HIP, M4(h.x, h.floor + 2.0, h.z, 0, h.ry, 0, h.w + 1.4, 2.0, h.dp + 1.4), COL.thatch); }
  const M = plan.meeting; b.add(HIP_LONG, M4(M.x, M.floor + 2.7, M.z, 0, M.ry, 0, M.w + 2.6, 4.4, M.dp + 3.0), COL.thatch);
  const D = plan.shed; b.add(GABLE, M4(D.x, D.floor + 2.9, D.z, 0, D.ry, 0, D.w + 1.4, 1.9, D.dp + 1.6), COL.thatch);
  for (const r of [plan.causeway, ...plan.jettyWalk]) box(b, (r.x0 + r.x1) / 2, r.y - 0.4, (r.z0 + r.z1) / 2, r.x1 - r.x0, 0.8, r.z1 - r.z0, COL.gravel);
  const mesh = new THREE.Mesh(b.geometry(), S.mats().solid); mesh.name = 'far-brightwater'; mesh.castShadow = false; mesh.receiveShadow = false;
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
    rig: null, anim: null, S: null, fa: null, pr: null, it: null, rm: null, talkT: 0, talks: 0, hold: null, bubble: null, w: {} }));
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
  // (in two ledger steps, performance package E: start() makes the full model, build() the far, crowd and suit models and the rest)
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

  function update(dt = 0) {
    if (disposed || !plan) return;
    tNow += dt;
    const h = hour(), cam = camera ? camera.position : (player ? player.position : null);
    const dVill = cam ? Math.hypot(cam.x - plan.centre.x, cam.z - plan.centre.z) : 1e9;
    // build one person at a time once the camera is near (each rig is a heavy build)
    buildWait -= dt;
    // (a taker of the frame-build ledger, lod.js frameBudget: a rig is built in two steps, each booked at what it really took)
    if (!hidden && scene && FA && dVill < TUNE.buildR && buildWait <= 0) {
      const V = people.find((q) => !q.built);
      if (V) frameBudget.run('brightwater', 1, () => { if (!V.job) start(V); else { build(V); buildWait = TUNE.buildGap; } }, { d: Math.max(0, dVill - 150) });
    }
    const t = clockT();
    for (const V of people) {
      const w = whereAt(V.P, h, plan, V.i, V.w);
      if (V.talkT > 0) { V.talkT -= dt; V.x = V.hold.x; V.z = V.hold.z; V.moving = false; if (player) V.yaw += wrapPi(Math.atan2(player.position.x - V.x, player.position.z - V.z) - V.yaw) * Math.min(1, dt * 4); }
      else { V.x = w.x; V.z = w.z; V.moving = w.moving; V.yaw += wrapPi(w.yaw - V.yaw) * Math.min(1, dt * (w.moving ? 8 : 3)); }
      V.inside = w.inside && V.talkT <= 0; V.doing = w.doing;
      if (!V.built) continue;
      const cd = cam ? Math.hypot(cam.x - V.x, cam.z - V.z) : 0;
      V.visible = !hidden && !V.inside && cd < TUNE.drawR;
      V.rig.root.visible = V.visible;
      if (V.it) { V.it.x = V.x; V.it.z = V.z; }
      if (!V.visible) continue;
      const y = groundY(V.x, V.z);
      V.rig.root.position.set(V.x, y, V.z); V.rig.root.rotation.y = V.yaw;
      const sp = V.moving ? TUNE.walk * (V.P.age === 'old' ? 0.8 : 1) : 0;
      V.S.speed += (sp - V.S.speed) * Math.min(1, dt * 6);
      if (cd < TUNE.poseR) V.anim.update(dt, t, V.S);
      const doing = V.doing, plan2 = doing === 'listen' ? 'fire' : doing ? 'work' : 'home';
      FA.villager(V, ACT_JOB[doing] ?? null, dt, t, plan2, V.moving, V.talkT > 0, y, cd);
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
    if (disposed) return; disposed = true;
    for (const V of people) unbuild(V);
    if (root) { root.remove(); root = null; }
  }
  return {
    update, hide, dispose, talk, plan,
    bark(id) { const V = people.find((q) => q.P.id === id); if (!V) return null; refreshBarkCtx(); const r = barker.tryBark(id, id, tNow, barkCtx); if (r) speak(V, r); return r; },
    get said() { return said.slice(); },
    get people() { return people.map((V) => ({ id: V.P.id, name: V.P.name, x: V.x, z: V.z, built: V.built, visible: V.visible, inside: V.inside, doing: V.doing, moving: V.moving })); },
    person(id) { const V = people.find((q) => q.P.id === id); return V ? { id, x: V.x, z: V.z, visible: V.visible, inside: V.inside, doing: V.doing } : null; },
  };
}
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

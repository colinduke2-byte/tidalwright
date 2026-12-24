// Tidewright: Ravenhithe, the fishing town of the cold north (Phase 13 task 2.4; docs/PHASE13.md sections 0, 3 and 7). It stands on
// Longfjord's town shelf (islands/plan.js fjordPlan town, fjordland.js SHELF: flat ground 2 to 6 m up, about 500 m along the north-west
// shore just inside the mouth): a stone quay out to water a boat can lie in, a street along the shore, twelve houses of dark tarred
// timber and red ochre boards under turf and slate, the hall with its fire, the smokehouse, the boat shed and its slip, three fish
// racks of drying cod, a net yard, a tar pot and a lookout cairn toward the mouth. Fourteen people (people.js) live there, each with
// a day of their own, barks and talk. Original to Tidewright: no real town is copied. The street's walls, drain and lanterns, the green
// before the hall, the tall drying frame, the beach boats, the hay and the house fronts are in town-parts.js, on the same plan.
//
// Built only from global kits (shore.js, character.js, folk-acts.js, bark-rules.js, lod.js, boatkit.js, islands/common.js) and the
// package's own plan: nothing home-bound (tests/region/north-town.mjs checks).
//
//   townPlan(I)          where everything is, on the fjordland record I (null for a record with no `town`): houses, hall, smokehouse,
//                        shed and slip, quay (its walk strips and berth), racks, nets, tar, stall, lookout, boxes, obstacles, fires,
//                        PLACES (the spots people go to) and routes between them. Pure: a function of the record alone (the shelf's
//                        frame), no heights, no three.js scene. Cached per record.
//   dressTown(K, I)      the island build's hook (fjordland.js build): the buildings into the island's merged props mesh (K.builder,
//                        shore.js mats().solid: no new material, no new draw call), the quay's walk strips into K.walk, the walls into
//                        K.boxes, posts and racks into K.obstacles, the quay into K.docks (docking.js moors at it). Yields through the
//                        island's pace.
//   townFar(I, H)        a cheap far model (a few hundred triangles, mats().solid) for fjordland.js buildFar.
//   townWarm()           warm items for the package's warm list (fjordland.js warm): one townsperson's rig (boatkit.js kitWarm), so
//                        the character program is linked at sea, not on arrival.
//   whereAt(P, h, plan)  where a person is at game hour h: { x, z, yaw, moving, doing, inside, place }. Pure (co-op guests follow the
//                        host's clock, so every player sees the same person in the same place).
//   installTown(ctx)     the region system (systems.js): builds the people near the camera one step at a time (each step a taker of
//                        the frame-build ledger, lod.js frameBudget: a rig is two steps, buildCharacterSteps then finish), draws and
//                        poses them (folk-acts.js), lets you talk to them (E) and shows their barks (bark-rules.js).
//   TOWN                 the package's `town` (region.js): the buildings' places and the fires, in region-local metres.
//                        coldwater.js reads TOWN.fires: the hall's fire and the smokehouse door are warm-up places.
import * as THREE from 'three';
import * as S from '../../shore.js';
import { craftInSteps } from '../../npcboats.js';
import { mulberry, N } from '../../islands/common.js';
import { buildCharacterSteps, createAnimator } from '../../character.js';
import { folkActs, ACTS } from '../../folk-acts.js';
import { createBarker, TUNE as BARK } from '../../bark-rules.js';
import { frameBudget } from '../../lod.js';
import { stepRound, roomAt } from '../../folk-way.js';   // round you and round each other
import { createDays, createNotice, withMeal, severity, newLife, live, actOf, pose, watchFor, LIFE } from '../coral/folk-life.js';
import { kitWarm } from '../../boatkit.js';
import { fjordPlan } from './islands/plan.js';
import { ISLANDS } from './layout.js';
import { shiftOf } from '../../places.js';
const { x: OX, z: OZ } = shiftOf('north-longfjord');
import { PEOPLE, KEEPER } from './people.js';
import { lightSteps, LIGHT } from './lights.js';
import { COL, loc, P2, post, path, hungFish, cords, Quads, planStreet, dressStreet, segD } from './town-parts.js';
import { ROOMED, FOLK as INDOORS, roomList, createDoors } from './rooms.js';   // the hall and two houses, furnished, to walk into
import { roomsSteps } from '../../town-rooms.js';
import { createIndoors } from '../../town-indoors.js';
import { SHARED } from '../../shared.js';
import { shedWorkSteps, shedSolid, shedLamp } from '../../shedworks.js';   // the work going on in the boat shed
import * as TB from './timber.js';   // the boards, stones, slates and turf over the plain blocks below

export const TUNE = {
  walk: 1.2,        // m/s, a townsperson's walking pace (an old person: 0.8 of it)
  secPerHour: 50,   // state.js DAY_SECONDS / 24: real seconds in a game hour
  drawR: 220,       // m from the camera: people are drawn within this
  poseR: 90,        // m: posed (animated) within this
  buildR: 900,      // m from the town: people are built (a step at a time) once the camera is this close
  buildGap: 0.1,    // s between two people
  talkS: 4,         // s a person stops and faces you after you talk to them
  street: 30,       // m inland of the waterline: the street along the shore
  quayY: 1.9,       // the quay's top (m above mean water)
  hallRate: 1 / 30, // the hall fire's warm-up rate (coldwater.js: per second, as COLD.warmSec)
  smokeRate: 1 / 45,
};
const HOUR = TUNE.secPerHour;

// ---------------------------------------------------------------------------------------------------------------------------------
// the plan
// ---------------------------------------------------------------------------------------------------------------------------------
// Where each thing stands on the shelf: ds (m along the shore from the shelf's middle, + up the fjord), c (m inland of the waterline).
const LAYOUT = {
  houses: [   // id, ds, c, width along the shore, depth, paint, roof, kind (KIND: a cabin, a gable to the sea, a long house, two storeys over a store)
    { id: 'h1', ds: -78, c: 42, w: 10.4, dp: 5.8, paint: 'tar', roof: 'turf', kind: 'long' }, { id: 'h2', ds: -56, c: 41, w: 6.6, dp: 5.2, paint: 'ochre', roof: 'slate', kind: 'cabin' },
    { id: 'h3', ds: -36, c: 42, w: 5.6, dp: 7.4, paint: 'pale', roof: 'slate', kind: 'gable' }, { id: 'h4', ds: 18, c: 42, w: 6.8, dp: 5.6, paint: 'ochre', roof: 'slate', kind: 'two' },
    { id: 'h5', ds: 38, c: 42, w: 7.4, dp: 5.6, paint: 'tar', roof: 'turf', kind: 'cabin' }, { id: 'h6', ds: 58, c: 41, w: 5.6, dp: 7.2, paint: 'ochre', roof: 'turf', kind: 'gable' },
    { id: 'h7', ds: 80, c: 43, w: 10.6, dp: 5.8, paint: 'ochre', roof: 'turf', kind: 'long' },
    { id: 'h8', ds: -66, c: 72, w: 6.8, dp: 5.4, paint: 'tar', roof: 'slate', kind: 'two' }, { id: 'h9', ds: -46, c: 70, w: 6.6, dp: 5.0, paint: 'ochre', roof: 'turf', kind: 'cabin', lift: 2.1 },
    { id: 'h10', ds: 10, c: 71, w: 5.8, dp: 7.6, paint: 'tar', roof: 'slate', kind: 'gable', lift: 2.1 }, { id: 'h11', ds: 30, c: 72, w: 6.8, dp: 5.2, paint: 'pale', roof: 'turf', kind: 'cabin' },
    { id: 'h12', ds: 70, c: 70, w: 10.2, dp: 5.6, paint: 'ochre', roof: 'turf', kind: 'long', lift: 2.1 },
  ],
  hall: { ds: -8, c: 53, w: 18, dp: 10 }, yard: { ds: -8, c: 38 },
  quay: { ds: 0, root: 14, len: 30, w: 6 }, stall: { ds: 12, c: 20, r: 3.5 },
  smokehouse: { ds: 30, c: 18, w: 5, dp: 4 }, shed: { ds: -32, c: 14, w: 8, dp: 15 },
  racks: [{ ds: 62, c: 12 }, { ds: 62, c: 17 }, { ds: 62, c: 22 }], racksAt: { ds: 62, c: 26.5 },
  nets: { ds: 88, c: 15 }, tar: { ds: -50, c: 16 }, lookout: { ds: -78, c: 12 },
  // Phase 14 (structures review S-05): what makes it a working town and not twelve cabins on a lawn
  sheds: [   // small turf-roofed stores and byres behind the houses, doors to the water
    { id: 's1', ds: -84, c: 51, w: 3.4, dp: 2.8 }, { id: 's2', ds: -38, c: 52, w: 3.0, dp: 2.6 }, { id: 's3', ds: 24, c: 51, w: 3.6, dp: 2.8 },
    { id: 's4', ds: 63, c: 50, w: 3.2, dp: 2.6 }, { id: 's5', ds: -52, c: 79, w: 3.4, dp: 2.8 }, { id: 's6', ds: 36, c: 80, w: 3.2, dp: 2.6 },
  ],
  nausts: [{ id: 'n1', ds: -64, c: 6.5, w: 4.6, dp: 7.6 }, { id: 'n2', ds: 114, c: 6.5, w: 4.4, dp: 7.2 }],   // stone boathouses on the beach, open to the water
  gardens: [{ ds: -66, c: 89, w: 12, dp: 9 }, { ds: 10, c: 90, w: 11, dp: 8 }, { ds: 70, c: 89, w: 12, dp: 9 }],   // potato strips behind the back row, fenced
  woodpiles: [['h2', 1], ['h5', -1], ['h9', 1], ['h11', -1], ['h4', 1], ['h3', -1]],   // a woodpile against a house's side (house, which side)
  stairs: { a0: 26.75, a1: 29.25, cut: 1.3, rise: 0.24 },   // S-08: the landing stairs let into both faces of the quay's outer part, between the bollards at 26.4 and 29.6 (over 6 m of water: a boat at them lies clear of the shoaling root)
};
/** The kinds of house (S-05): wall height and where the door is along the front. */
const KIND = { cabin: { wallH: 2.5, doorU: 0.6 }, gable: { wallH: 2.6, doorU: 0 }, long: { wallH: 2.1, doorU: -2.4 }, two: { wallH: 4.6, doorU: 1.4 } };
/** The stall (S-07), in its own frame (u along the counter, v toward the water; the keeper stands at v -1.2): posts [u, v], the counter's
 *  v and length, barrels and crates behind it [u, v, r]. */
const STALL = { posts: [[-1.75, 0.35], [1.75, 0.35], [-1.75, -2.0], [1.75, -2.0]], counterV: -0.35, counterW: 3.0, barrels: [[-1.3, -2.7, 0.36], [1.35, -2.6, 0.42]] };
/** A house's wall height: its kind's, and in the back row a cellar of dressed stone under it (lift, m: the door leads into that), so the row stands over the one in front. */
const wallOf = (h) => KIND[h.kind].wallH + (h.lift || 0);
const riseOf = (h) => (h.kind === 'gable' ? 2.6 : h.kind === 'long' ? 2.3 : h.roof === 'turf' ? 1.95 : 2.3);
const FOOT = { step: 5, lift: 0.045 };   // how a thin footpath is laid (town-parts.js path)
const rect = (x0, z0, x1, z1, y) => ({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y });
/**
 * An oriented rectangle as axis-aligned walk strips (world.js walk lists hold only those): strips `step` m wide in x, each the part of
 * the rectangle that the whole strip lies under, so no strip reaches past the rectangle's edge.
 */
export function walkStrips(cx, cz, ry, hw, hd, y, step = 0.5) {
  const P = loc(cx, cz, ry), C = [P(-hw, -hd), P(hw, -hd), P(hw, hd), P(-hw, hd)];
  const span = (X) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < 4; i++) { const a = C[i], b = C[(i + 1) % 4]; if ((a[0] - X) * (b[0] - X) > 0 || a[0] === b[0]) continue; const k = (X - a[0]) / (b[0] - a[0]), z = a[1] + (b[1] - a[1]) * k; lo = Math.min(lo, z); hi = Math.max(hi, z); } return [lo, hi]; };
  const xs = C.map((c) => c[0]), out = [];
  for (let x = Math.min(...xs); x + step <= Math.max(...xs); x += step) {
    const a = span(x + 1e-6), b = span(x + step - 1e-6), z0 = Math.max(a[0], b[0]), z1 = Math.min(a[1], b[1]);
    if (z1 - z0 > 0.3) out.push(rect(x, z0, x + step, z1, y));
  }
  return out;
}

/**
 * The landing stairs (structures review S-08): the quay's top is 1.9 m, well above a small boat's deck, so each face of its outer part has
 * a flight let into it, between two bollards, down to a landing 0.94 m over the water where a boat alongside lies level with you.
 * Each riser is S.rise (0.24 m): player.js counts a walk top as ground only within 0.75 m above your feet and judges the slope 0.6 m
 * either side of a point 0.6 m ahead, so every tread within reach of the top (1.1 m) must stand within 0.75 m of it, or the slope
 * reads as a drop into the sea and you cannot climb.
 * Q.stairs[i] = { s (side, +1 to the right of the quay's way out), a0, a1 (where the cut starts and ends along the quay), cut (how far it
 * goes in from the face), steps: [{ a0, a1, y }] (three treads and the landing, each a riser of S.rise below the last), kerbs: [box] }.
 */
export function quayStairs(Q) {
  const S = LAYOUT.stairs, out = [], P = loc(Q.root.x, Q.root.z, Q.ry);
  for (const s of [-1, 1]) {
    const steps = [];
    for (let k = 0; k < 3; k++) steps.push({ a0: S.a0 + k * 0.5, a1: S.a0 + (k + 1) * 0.5, y: Q.y - (k + 1) * S.rise });
    steps.push({ a0: S.a0 + 1.5, a1: S.a1, y: Q.y - 4 * S.rise });
    const uIn = s * (Q.w / 2 - S.cut), kerbs = [];
    { const [x, z] = P(uIn - s * 0.05, (S.a0 + 0.5 + S.a1) / 2); kerbs.push({ x, z, hw: 0.06, hd: (S.a1 - S.a0 - 0.5) / 2, rot: Q.ry }); }   // along its inner side, past the top tread
    { const [x, z] = P(s * (Q.w / 2 - S.cut / 2), S.a1 + 0.05); kerbs.push({ x, z, hw: S.cut / 2, hd: 0.06, rot: Q.ry }); }                    // across its foot
    out.push({ s, a0: S.a0, a1: S.a1, cut: S.cut, uIn, steps, kerbs });
  }
  return out;
}
/**
 * The quay's walk strips with the stairs cut out of it: the top in three rectangles (root part, the middle between the stairs, head part),
 * then each tread and landing, overlapping the next by 0.2 m (world.js walkAt takes the first strip that holds a point, so the higher
 * step wins where two overlap and no seam is left to fall through).
 */
function quayWalk(Q) {
  const S = LAYOUT.stairs, out = [], P = loc(Q.root.x, Q.root.z, Q.ry);
  const rectA = (a0, a1, u0, u1, y, step) => { const [cx, cz] = P((u0 + u1) / 2, (a0 + a1) / 2); out.push(...walkStrips(cx, cz, Q.ry, Math.abs(u1 - u0) / 2, (a1 - a0) / 2, y, step)); };
  const hw = Q.w / 2, mid = hw - S.cut;
  // (walkStrips fits axis-aligned strips inside a turned rectangle, so each loses a sliver at its corners: the rectangles are padded
  // to overlap their neighbours, and the stairs and the top just before them are cut finer, so a foot never finds a hole on the way down)
  rectA(0, S.a0 + 0.35, -hw, hw, Q.y); rectA(S.a0 - 4, S.a0 + 0.35, -hw, hw, Q.y, 0.1); rectA(0, Q.len, -mid - 0.1, mid + 0.1, Q.y, 0.25); rectA(S.a1 - 0.2, Q.len, -hw, hw, Q.y);
  for (const st of Q.stairs) for (const t of st.steps) rectA(t.a0 - 0.3, Math.min(S.a1 + 0.1, t.a1 + 0.25), st.s * (mid - 0.5), st.s * hw, t.y, 0.06);
  return out;
}

const PLANS = new WeakMap();
/** Ravenhithe's plan on fjordland record I, or null when the record has no town. Pure; cached per record. */
export function townPlan(I) {
  if (!I || I.kind !== 'fjordland' || !I.town) return null;
  const hit = PLANS.get(I); if (hit) return hit;
  const plan = makePlan(I); PLANS.set(I, plan); return plan;
}
function makePlan(I) {
  const F = fjordPlan(I), tS = F.town.s, side = F.town.side;
  const pt = (ds, c) => { const p = F.at(tS + ds, side * (F.halfW(tS + ds) + c)); return { x: p.x, z: p.z }; };
  // the shore's own way at ds (the centre line bends, so the waterline is not quite along the fjord's axis): the yaw that faces the water
  const faceAt = (ds) => { const a = pt(ds - 4, 0), b = pt(ds + 4, 0), tx = b.x - a.x, tz = b.z - a.z, L = Math.hypot(tx, tz) || 1, nx = tz / L * side, nz = -tx / L * side;
    const ix = pt(ds, 10).x - pt(ds, 0).x, iz = pt(ds, 10).z - pt(ds, 0).z;   // inland; the water is the other way
    return nx * ix + nz * iz > 0 ? Math.atan2(-nx, -nz) : Math.atan2(nx, nz); };
  const plan = { I, F, tS, side, pt, faceAt, houses: [], boxes: [], obstacles: [], walk: [], places: {}, routeCache: new Map(), fires: [] };
  const place = (id, p, face, more = {}) => { plan.places[id] = { id, x: p.x, z: p.z, face, spread: 0, ...more }; return plan.places[id]; };
  const pathAt = (ds) => pt(ds, TUNE.street);
  plan.pathAt = pathAt;
  plan.pathBetween = (a, b) => { const out = [pathAt(a)], dn = Math.sign(b - a); for (let k = (dn > 0 ? Math.floor(a / 10) + 1 : Math.ceil(a / 10) - 1) * 10; dn > 0 ? k < b : k > b; k += dn * 10) out.push(pathAt(k)); if (b !== a) out.push(pathAt(b)); return out; };
  const building = (o, ry) => { const c = pt(o.ds, o.c); return { x: c.x, z: c.z, ry, w: o.w, dp: o.dp }; };

  // the houses: doors toward the water (and the street), stone underneath, a little out of line with each other
  for (const h of LAYOUT.houses) {
    const ry = faceAt(h.ds) + 0.05 * Math.sin(h.ds * 0.37), B = building(h, ry), P = loc(B.x, B.z, ry);
    const doorU = KIND[h.kind].doorU, door = P2(P(doorU, h.dp / 2 + 1.1));
    plan.houses.push({ id: h.id, ...B, door, doorU, paint: h.paint, roof: h.roof, kind: h.kind, ds: h.ds, lift: h.lift || 0 });
    if (ROOMED[h.id]) {   // a room to walk into: four walls, the doorway open
      const W = h.w / 2, D = h.dp / 2, t = 0.17, wall = (u0, u1, v0, v1) => { const [x, z] = P((u0 + u1) / 2, (v0 + v1) / 2); plan.boxes.push({ x, z, hw: (u1 - u0) / 2, hd: (v1 - v0) / 2, rot: ry }); };
      wall(-W - 0.1, W + 0.1, -D - 0.1, -D + t * 2); for (const s of [-1, 1]) wall(s < 0 ? -W - 0.1 : W - t * 2, s < 0 ? -W + t * 2 : W + 0.1, -D, D); wall(-W - 0.1, doorU - 0.62, D - t * 2, D + 0.1); wall(doorU + 0.62, W + 0.1, D - t * 2, D + 0.1);
    } else plan.boxes.push({ x: B.x, z: B.z, hw: h.w / 2 + 0.1, hd: h.dp / 2 + 0.1, rot: ry });
    place(`home:${h.id}`, door, ry + Math.PI, { ps: h.ds, spur: [door] });
  }
  // the hall: a long tarred hall under turf, its door to the water; inside, the hearth in the middle and benches along the walls.
  // Its walls are four boxes with the doorway left open, so you can walk in and stand by the fire.
  {
    const L = LAYOUT.hall, ry = faceAt(L.ds), B = building(L, ry), P = loc(B.x, B.z, ry), t = 0.4, gap = 2.4;
    plan.hall = { ...B, porch: { u: 1.65, v: L.dp / 2 + 1.75 }, door: P2(P(0, L.dp / 2 + 0.3)), hearth: { x: B.x, z: B.z }, gap, t };
    const wall = (u, v, hw, hd) => { const [x, z] = P(u, v); plan.boxes.push({ x, z, hw, hd, rot: ry }); };
    wall(0, -L.dp / 2 + t / 2, L.w / 2, t / 2);                                         // the back wall
    for (const s of [-1, 1]) wall(s * (L.w / 2 - t / 2), 0, t / 2, L.dp / 2);           // the ends
    const fw = (L.w - gap) / 4; for (const s of [-1, 1]) wall(s * (gap / 2 + fw), L.dp / 2 - t / 2, fw, t / 2);   // the front, either side of the door
    plan.obstacles.push({ x: B.x, z: B.z, r: 1.1 });                                    // the hearth
    const out = P2(P(0, L.dp / 2 + 1.6)), inn = P2(P(0, L.dp / 2 - 1.4));
    place('hall', B, ry, { spread: 3.2, ps: L.ds, spur: [out, inn, { x: B.x + (inn.x - B.x) * 0.6, z: B.z + (inn.z - B.z) * 0.6 }], indoor: true });
    plan.fires.push({ id: 'ravenhithe-hall', x: B.x, z: B.z, r: L.w / 2 - 0.5, rate: TUNE.hallRate });
    const y = pt(LAYOUT.yard.ds, LAYOUT.yard.c); place('yard', y, ry, { spread: 4, ps: LAYOUT.yard.ds, spur: [y] });
  }
  // the quay: stone, straight out from the shore to water a boat can lie in
  {
    const Q = LAYOUT.quay, ry = faceAt(Q.ds), dx = Math.sin(ry), dz = Math.cos(ry), root = pt(Q.ds, Q.root), len = Q.len;
    const end = { x: root.x + dx * len, z: root.z + dz * len }, mid = { x: root.x + dx * len / 2, z: root.z + dz * len / 2 };
    plan.quay = { root, end, mid, ry, dx, dz, len, w: Q.w, y: TUNE.quayY, head: 14 };
    plan.quay.stairs = quayStairs(plan.quay);
    plan.quay.walk = quayWalk(plan.quay);
    plan.walk.push(...plan.quay.walk);
    // the stairs' kerbs (an iron rail along the quay side of each stair, and across its foot): you go down them from the root end
    for (const st of plan.quay.stairs) for (const k of st.kerbs) plan.boxes.push(k);
    const on = { x: root.x + dx * 4, z: root.z + dz * 4 }, near = pt(Q.ds, 22);
    place('quay', on, ry, { deck: true, spread: 1.6, ps: Q.ds, spur: [near, on] });
    const head = { x: root.x + dx * (len - 3.5), z: root.z + dz * (len - 3.5) };
    place('quayEnd', head, ry, { deck: true, spread: 1.6, ps: Q.ds, spur: [near, on, head] });
  }
  // the stall by the quay, facing the water (S-07): the keeper stands behind its counter, under its awning; its own posts, counter and
  // barrels are kept in their own lists (stallBoxes, stallObstacles), so its ground stays clear of the town's walls and posts
  { const L = LAYOUT.stall, c = pt(L.ds, L.c), ry = faceAt(L.ds); plan.stall = { x: c.x, z: c.z, ry, r: L.r };
    const o = { x: c.x - Math.sin(ry) * 1.2, z: c.z - Math.cos(ry) * 1.2 }; place('stall', o, ry, { ps: L.ds, spur: [o] });
    const P = loc(c.x, c.z, ry), at = (u, v) => P2(P(u, v));
    plan.stallBoxes = [{ ...at(0, STALL.counterV), hw: STALL.counterW / 2, hd: 0.3, rot: ry }];
    plan.stallObstacles = [...STALL.posts.map(([u, v]) => ({ ...at(u, v), r: 0.12 })), ...STALL.barrels.map(([u, v, r]) => ({ ...at(u, v), r }))]; }
  // the smokehouse: small, low and black, its door to the street; its fire warms whoever stands at the door
  { const L = LAYOUT.smokehouse, ry = faceAt(L.ds) + Math.PI, B = building(L, ry), P = loc(B.x, B.z, ry);
    plan.smokehouse = { ...B, door: P2(P(0, L.dp / 2 + 1.2)) };
    plan.boxes.push({ x: B.x, z: B.z, hw: L.w / 2 + 0.1, hd: L.dp / 2 + 0.1, rot: ry });
    place('smokehouse', plan.smokehouse.door, ry + Math.PI, { spread: 1.4, ps: L.ds, spur: [plan.smokehouse.door] });
    plan.fires.push({ id: 'ravenhithe-smokehouse', x: plan.smokehouse.door.x, z: plan.smokehouse.door.z, r: 3.5, rate: TUNE.smokeRate }); }
  // the boat shed: open to the water, a fjord boat on the stocks inside, the slip in front of it down into the water
  { const L = LAYOUT.shed, ry = faceAt(L.ds), B = building(L, ry), P = loc(B.x, B.z, ry);
    const door = P2(P(0, L.dp / 2 + 0.5)), slip = pt(L.ds, -2);   // the slip's middle (its timbers run 9 m into the water)
    plan.shed = { ...B, door, slip: { ...slip, ry } };
    plan.boxes.push({ x: P(0, -L.dp / 2)[0], z: P(0, -L.dp / 2)[1], hw: L.w / 2, hd: 0.2, rot: ry });   // the back wall
    for (const s of [-1, 1]) { const [x, z] = P(s * L.w / 2, 0); plan.boxes.push({ x, z, hw: 0.2, hd: L.dp / 2, rot: ry }); }   // the sides
    plan.boxes.push(...shedSolid('ravenhithe', plan.shed));
    const sideSpot = pt(L.ds + L.w / 2 + 3, L.c);
    place('shed', sideSpot, ry + Math.PI / 2, { spread: 1.2, ps: L.ds + L.w / 2 + 3, spur: [sideSpot] });
    const s1 = pt(L.ds + L.w / 2 + 3, 6), s2 = pt(L.ds, 6);
    place('slip', s2, ry, { spread: 1.0, ps: L.ds + L.w / 2 + 3, spur: [sideSpot, s1, s2] }); }
  // the fish racks: three long racks of cod on poles, parallel to the shore
  plan.racks = LAYOUT.racks.map((R) => { const c = pt(R.ds, R.c), ry = faceAt(R.ds); return { x: c.x, z: c.z, ry, len: 12 }; });
  for (const R of plan.racks) { const P = loc(R.x, R.z, R.ry); for (let u = -6; u <= 6.01; u += 3) { const [x, z] = P(u, 0); plan.obstacles.push({ x, z, r: 0.35 }); } }
  { const c = pt(LAYOUT.racksAt.ds, LAYOUT.racksAt.c); place('racks', c, faceAt(LAYOUT.racksAt.ds), { spread: 3, ps: LAYOUT.racksAt.ds, spur: [c] }); }
  // the net yard, the tar pot, the lookout cairn toward the mouth
  { const L = LAYOUT.nets, c = pt(L.ds, L.c), ry = faceAt(L.ds); plan.nets = { x: c.x, z: c.z, ry };
    const P = loc(c.x, c.z, ry); for (const u of [-4, 0, 4]) { const [x, z] = P(u, 0); plan.obstacles.push({ x, z, r: 0.2 }); }
    const o = pt(L.ds, L.c + 5); place('nets', o, ry + Math.PI, { spread: 2.2, ps: L.ds, spur: [o] }); }
  { const L = LAYOUT.tar, c = pt(L.ds, L.c); plan.tar = { x: c.x, z: c.z, ry: faceAt(L.ds) }; plan.obstacles.push({ x: c.x, z: c.z, r: 0.8 });
    const o = pt(L.ds, L.c + 3); place('tar', o, faceAt(L.ds) + Math.PI, { spread: 0.8, ps: L.ds, spur: [o] }); }
  { const L = LAYOUT.lookout, c = pt(L.ds, L.c); plan.lookout = { x: c.x, z: c.z, ry: faceAt(L.ds) }; plan.obstacles.push({ x: c.x, z: c.z, r: 1.0 });
    const o = pt(L.ds, L.c + 3.5); place('lookout', o, faceAt(L.ds), { spread: 1.5, ps: L.ds, spur: [pt(L.ds, 22), o] }); }
  // Phase 14 (S-05): sheds behind the houses, boathouses on the beach, fenced potato strips, woodpiles, the waterfront's gear and lanterns
  plan.sheds = LAYOUT.sheds.map((o) => { const ry = faceAt(o.ds), B = building(o, ry); plan.boxes.push({ x: B.x, z: B.z, hw: o.w / 2 + 0.05, hd: o.dp / 2 + 0.05, rot: ry }); return { id: o.id, ...B, ds: o.ds }; });
  plan.nausts = LAYOUT.nausts.map((o) => {
    const ry = faceAt(o.ds), B = building(o, ry), P = loc(B.x, B.z, ry);
    for (const s of [-1, 1]) { const [x, z] = P(s * (o.w / 2 - 0.3), 0); plan.boxes.push({ x, z, hw: 0.35, hd: o.dp / 2, rot: ry }); }   // the dry-stone sides
    { const [x, z] = P(0, -o.dp / 2 + 0.3); plan.boxes.push({ x, z, hw: o.w / 2, hd: 0.3, rot: ry }); }                                  // the back
    return { id: o.id, ...B, ds: o.ds };
  });
  plan.gardens = LAYOUT.gardens.map((o) => {
    const ry = faceAt(o.ds), B = building(o, ry), P = loc(B.x, B.z, ry), gate = 1.6, t = 0.06;
    const side = (u, v, hw, hd) => { const [x, z] = P(u, v); plan.boxes.push({ x, z, hw, hd, rot: ry }); };
    side(0, -o.dp / 2, o.w / 2, t); for (const s of [-1, 1]) side(s * o.w / 2, 0, t, o.dp / 2);
    const fw = (o.w - gate) / 4; for (const s of [-1, 1]) side(s * (gate / 2 + fw), o.dp / 2, fw, t);   // the front, with a gate in the middle
    return { ...B, gate };
  });
  plan.woodpiles = LAYOUT.woodpiles.map(([id, s]) => {
    const h = plan.houses.find((q) => q.id === id), P = loc(h.x, h.z, h.ry), [x, z] = P(s * (h.w / 2 + 0.55), -h.dp / 4);
    plan.boxes.push({ x, z, hw: 0.36, hd: 0.95, rot: h.ry }); return { x, z, ry: h.ry };
  });
  { // the waterfront: a derrick on the quay's head, stacks of fish boxes and barrels at its root, a hand cart, the gutting table by the racks
    const Q = plan.quay, QP = loc(Q.root.x, Q.root.z, Q.ry);
    const [cx, cz] = QP(-Q.w / 2 + 0.75, Q.len - 7.4); plan.derrick = { x: cx, z: cz, ry: Q.ry };
    plan.gear = [[-4, 17, 'boxes'], [-5.5, 18.5, 'barrels'], [5, 16.5, 'boxes'], [6.2, 22.5, 'cart'], [54, 24.5, 'table'], [-21, 21, 'barrels'], [33.5, 23, 'boxes']].map(([ds, c, kind]) => {
      const p = pt(ds, c), r = kind === 'cart' ? 1.0 : kind === 'table' ? 0.9 : 0.8; plan.obstacles.push({ x: p.x, z: p.z, r }); return { ...p, ry: faceAt(ds), kind }; });
    // lanterns: on posts at the quay's root and head, either side of the hall's door, at the shed, the smokehouse and the stall
    const [hx, hz] = QP(1.0, Q.len - 0.4), [rx, rz] = QP(-Q.w / 2 + 0.45, 1.0);
    plan.lanterns = [{ x: hx, z: hz, on: 'quay', post: true, yaw: Q.ry - Math.PI / 2 }, { x: rx, z: rz, on: 'quay', post: true, yaw: Q.ry + Math.PI / 2 }];
    plan.obstacles.push({ x: rx, z: rz, r: 0.12 });   // the head's post and the derrick stand over deep water, off the island's obstacle list (north-islands pins it)
    { const HP = loc(plan.hall.x, plan.hall.z, plan.hall.ry); for (const s of [-1, 1]) { const [x, z] = HP(s * (plan.hall.gap / 2 + 0.12), LAYOUT.hall.dp / 2 + 0.3); plan.lanterns.push({ x, z, on: 'wall', h: 2.35 }); } }
    { const sp = pt(LAYOUT.shed.ds + LAYOUT.shed.w / 2 + 1.2, LAYOUT.shed.c - LAYOUT.shed.dp / 2 + 0.6); plan.lanterns.push({ x: sp.x, z: sp.z, post: true, yaw: faceAt(LAYOUT.shed.ds) - Math.PI / 2, k: 0.28 }); plan.obstacles.push({ x: sp.x, z: sp.z, r: 0.12 }); }
    { const SP = loc(plan.stall.x, plan.stall.z, plan.stall.ry), [x, z] = SP(STALL.posts[1][0] - 0.25, STALL.posts[1][1] + 0.05); plan.lanterns.push({ x, z, on: 'stall', h: 1.95 }); }
    plan.lanterns.push({ ...shedLamp('ravenhithe', plan.shed), on: 'shed' });   // one hung in the boat shed
  }
  // the worn paths: the street, a spur to every door, the quay to the yard and the hall, and out to the shed, the racks, the nets, the tar pot, the lookout
  plan.paths = [];
  { const P = []; for (let ds = -100; ds <= 120; ds += 5) P.push(pathAt(ds)); plan.paths.push({ pts: P, w: 3.0, look: { mid: COL.gravel, lift: 0.095, step: 5.5 } }); }
  // (each spur starts at the street's edge, not its middle, and what crosses lies a little higher or lower, so no two lie in one plane)
  const up = (ds) => pt(ds, TUNE.street + 1.2), down = (ds) => pt(ds, TUNE.street - 1.2), spur = (...pts) => plan.paths.push({ pts: pts.slice(0, -1), w: pts.at(-1) });
  for (const h of plan.houses) spur(up(h.ds + h.doorU * 0.3), h.door, 1.2);
  for (const S of plan.sheds) { const P = loc(S.x, S.z, S.ry); spur(P2(P(0, S.dp / 2 + 0.4)), P2(P(0, S.dp / 2 + 4)), 0.9); }
  spur(pt(-1, 23.6), down(-3.4), 2.4); spur(up(-5), pt(-5.6, 33.2), 2.4);                       // the quay to the green ...
  { const HP = loc(plan.hall.x, plan.hall.z, plan.hall.ry); spur(P2(HP(-0.6, 9.9)), plan.hall.door, 2.2); }   // ... and the green to the hall's door
  spur(down(-26.8), pt(-26.6, 18), pt(-25.5, 9.5), 1.6);   // (down beside the boat shed, not through its wall)
  spur(down(LAYOUT.smokehouse.ds), plan.smokehouse.door, 1.2);
  spur(down(62), pt(62, 25), pt(55, 25), 1.4);
  spur(down(88), pt(88, 20), 1.2);
  spur(down(-50), pt(-50, 19), 1.0);
  spur(down(-78), pt(-78, 22), pt(-78, 15), 1.0);
  spur(down(-64), pt(-64, 11), 1.4); spur(down(114), pt(114, 11), 1.4);
  // the way round behind the front houses, past the back row's doors and the gardens; the waterfront, from the shed by the smokehouse to
  // the nets; and thin footpaths on from both ends of the street to the ends of the shelf
  const trail = (list, w, look) => plan.paths.push({ pts: list.map(([ds, c]) => pt(ds, c)), w, look });
  trail([[-66, 62], [-46, 61], [-24, 62.5], [10, 62.5], [30, 63], [50, 62], [70, 61.5], [90, 58], [97, 44], [100, 31.2]], 1.1, FOOT);
  trail([[-54.5, 61.6], [-55.5, 71], [-56, 80], [-66, 83.5]], 0.8, FOOT); trail([[22, 62.8], [21.5, 71], [22, 79], [10, 84.5]], 0.8, FOOT);   // (up between the back row's houses, clear of their corners)
  trail([[84, 60], [80, 76], [70, 83.5]], 0.8, FOOT);
  trail([[22, 79], [23, 95], [21, 105]], 0.8, FOOT);   // up to the sheepfold and the hay
  trail([[-1.6, 41.6], [1.6, 41.5]], 0.9, FOOT);   // the green to the well
  trail([[-24, 9], [-14, 13.5], [-5, 15.5]], 1.1, FOOT); trail([[8, 14.5], [22, 11.5], [36, 7.5], [53, 7], [70, 8.5], [84, 11], [96, 20], [100, 28.8]], 1.1, FOOT);
  trail([[-100, 30], [-130, 25], [-165, 30], [-205, 24], [-245, 27]], 0.9, FOOT); trail([[120, 30], [150, 34], [185, 27], [225, 31], [255, 26]], 0.9, FOOT);
  plan.yardR = 7;
  planStreet(plan);
  plan.centre = pt(LAYOUT.yard.ds, LAYOUT.yard.c);
  plan.facing = faceAt(0);
  for (const p of Object.values(plan.places)) p.route = routeBetween(plan, 'yard', p.id);   // from the yard (the tests walk these)
  return plan;
}

/** Points along a route list, every `step` metres (for the tests). */
export function routePoints(route, step = 1) {
  const out = [];
  for (let i = 1; i < route.length; i++) { const a = route[i - 1], b = route[i], d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(d / step)); for (let k = 0; k <= n; k++) out.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }); }
  return out;
}

/** Ravenhithe's plan for the package's own Longfjord (layout.js). */
const LF = ISLANDS.find((q) => q.kind === 'fjordland' && q.town);
export function ravenhithe() { return townPlan(LF); }

/** The package's `town` (region.js): plain data, region-local metres. coldwater.js reads `fires`; task 2.5 the stall's ground and the shed. */
export const TOWN = (() => {
  const p = ravenhithe(); if (!p) return null;
  const B = (o) => ({ x: o.x, z: o.z, heading: o.ry, w: o.w, d: o.dp });
  return {
    name: 'Ravenhithe',
    quay: { x: p.quay.root.x, z: p.quay.root.z, heading: p.quay.ry, len: p.quay.len, w: p.quay.w, y: p.quay.y, end: { ...p.quay.end } },
    houses: p.houses.map((h) => ({ id: h.id, ...B(h) })),
    racks: p.racks.map((r) => ({ x: r.x, z: r.z, heading: r.ry, len: r.len })),
    smokehouse: { ...B(p.smokehouse), door: { ...p.smokehouse.door } },
    shed: { id: 'ravenhithe', ...B(p.shed), door: { ...p.shed.door }, slip: { ...p.shed.slip } },
    hall: { ...B(p.hall), door: { ...p.hall.door } },
    stall: { ...p.stall },
    centre: { ...p.centre },
    fires: p.fires.map((f) => ({ ...f })),
  };
})();

// ---------------------------------------------------------------------------------------------------------------------------------
// the models (all into the island's merged props mesh, vertex colours, shore.js mats().solid)
// ---------------------------------------------------------------------------------------------------------------------------------
const PAINT = { ochre: [COL.ochre, COL.ochreD], tar: [COL.tar, COL.tarD], pale: [COL.pale, COL.paleD] };
const ROOF = { turf: [COL.turf, COL.turfD, 0.34], slate: [COL.slate, COL.slateD, 0.12] };
const { box, mat: M4 } = S;
// a closed triangular prism: a unit gable (x -0.5..0.5, y 0..1, z -0.5..0.5, the ridge along x at the top)
const PRISM = (() => {
  const v = [[-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 1, 0], [0.5, 0, -0.5], [0.5, 0, 0.5], [0.5, 1, 0]];
  const f = [[0, 1, 2], [3, 5, 4], [0, 2, 5], [0, 5, 3], [1, 4, 5], [1, 5, 2]];
  const pos = []; for (const t of f) for (const i of t) pos.push(...v[i]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g;
})();
const TUFT = new THREE.ConeGeometry(1, 1, 4, 1).translate(0, 0.5, 0);   // a tussock of turf grass (8 triangles)
/** A pitched roof over a w by dp building whose walls top out at y: two slabs and the gable ends (wall colour), barge boards crossed at the ridge. */
function pitched(b, x, y, z, ry, w, dp, rise, roof, wallCol, o = {}) {
  const [c0, c1, th] = ROOF[roof], eave = o.eave ?? 0.45, run = dp / 2, P = loc(x, z, ry), ang = Math.atan2(rise, run), L = Math.hypot(run + eave, rise * (run + eave) / run);
  b.add(PRISM, M4(x, y, z, 0, ry, 0, w, rise, dp), wallCol);   // the gable ends (and a ceiling nobody sees)
  for (const s of [-1, 1]) {
    const cv = s * (run + eave) / 2, cy = y + rise * (1 - (run + eave) / (2 * run)) + th / 2, [sx, sz] = P(0, cv);
    box(b, sx, cy, sz, w + 0.5, th, L, (v) => (v.y > y + rise * 0.8 ? c1 : c0), ry, s * ang, 0, { jitter: roof === 'turf' ? 0.14 : 0.06 });
  }
  if (roof === 'turf') for (const u of [-1, 1]) for (const s of [-1, 1]) {   // barge boards along the gable edges, crossed above the ridge
    const [bx, bz] = P(u * (w / 2 + 0.26), s * (run + eave) / 2 - s * 0.15);
    box(b, bx, y + rise * (1 - (run + eave) / (2 * run)) + 0.2 + 0.1, bz, 0.08, 0.22, L + 0.5, COL.board, ry, s * ang);
  }
  { const seed = Math.abs(x * 3.1 + z * 1.7) % 97; for (const s of [-1, 1]) skinned(b, (Q) => { const R = TB.slope(x, z, ry, s, w, run, y, rise, eave, th * 0.95); if (roof === 'turf') TB.turf(Q, R, seed + s * 9, { flowers: w > 5 ? 5 : 2 }); else TB.slates(Q, R, c0, c1, seed + s * 9); }); }
  if (roof === 'turf') {   // S-05: the turf is held at the eaves by a log, and grows: tussocks along the ridge, dry grass at the eaves
    const ey = y - rise * eave / run + th * 0.5, rng = mulberry(Math.round(x * 31 + z * 17));
    for (const s of [-1, 1]) { const [ex, ez] = P(0, s * (run + eave - 0.05)); box(b, ex, ey + 0.05, ez, w + 0.45, 0.16, 0.16, COL.woodD, ry); }
    const n = Math.max(3, Math.round(w / 1.3));
    for (let i = 0; i < n; i++) {
      const u = -w / 2 + 0.3 + (w - 0.6) * (i + 0.5) / n + (rng() - 0.5) * 0.4, [tx, tz] = P(u, (rng() - 0.5) * 0.3);
      b.add(TUFT, M4(tx, y + rise + th * 0.3, tz, 0, rng() * 3, 0, 0.3 + rng() * 0.2, 0.3 + rng() * 0.15, 0.28 + rng() * 0.15), rng() < 0.5 ? COL.turfDry : COL.turf);
      if (rng() < 0.4) { const sd = rng() < 0.5 ? -1 : 1, [gx, gz] = P(u + 0.4, sd * (run + eave - 0.2)); b.add(TUFT, M4(gx, ey + 0.05, gz, 0, rng() * 3, 0, 0.26, 0.24, 0.22), COL.turfDry); }
    }
  }
}
function windows(b, P, ry, list, y0) {   // list: [u, v, face yaw offset, y over the floor] -> a white frame and a dark pane, a little proud of the wall
  for (const [u, v, off, wy = 1.35] of list) { const [x, z] = P(u, v); box(b, x, y0 + wy, z, 0.95, 1.05, 0.1, COL.trim, ry + off); const [gx, gz] = P(u * 1.004, v * 1.006); box(b, gx, y0 + wy, gz, 0.72, 0.82, 0.1, COL.glass, ry + off); }
}
/** A house's windows as windows() draws them: [u, v, yaw offset, y over the floor] (S-05: each kind its own; the lights light the same). */
export function houseWindows(h) {
  const W = h.w / 2, D = h.dp / 2, up = h.lift || 0;
  const F = (u, y) => [u, D + 0.05, 0, y + up], B = (u, y) => [u, -D - 0.05, Math.PI, y + up], R = (v, y) => [W + 0.05, v, Math.PI / 2, y + up], L = (v, y) => [-W - 0.05, v, -Math.PI / 2, y + up];
  if (h.kind === 'gable') return [F(-1.6, 1.35), F(1.6, 1.35), F(0, 3.4), B(0, 1.35), R(-1.6, 1.35), R(1.7, 1.35), L(-1.6, 1.35), L(1.7, 1.35)];
  if (h.kind === 'long') return [F(-4.2, 1.15), F(-0.6, 1.15), F(1.8, 1.15), F(4.1, 1.15), B(-2.6, 1.15), B(2.6, 1.15), L(0, 1.15)];
  if (h.kind === 'two') return [F(-1.6, 3.5), F(1.6, 3.5), B(-1.6, 3.5), B(1.6, 3.5), B(0.2, 1.4), R(0, 3.5), L(0, 3.5)];
  return [F(-W + 1.4, 1.35), F(W - 1.2, 1.35), B(-W / 2, 1.35), B(W / 2, 1.35), R(0, 1.35), L(0, 1.35)];   // a cabin
}
/** Where a house's chimney stands: { u, v } in its frame, and its top over the floor. */
export function chimneyOf(h) {
  const wallH = wallOf(h), rise = riseOf(h);
  const [u, v] = h.kind === 'gable' ? [0, -h.dp / 2 + 1.4] : h.kind === 'long' ? [1.6, -0.3] : h.kind === 'two' ? [-h.w / 2 + 1.2, -0.3] : [h.w / 2 - 1.3, -0.4];
  return { u, v, top: wallH + rise * 1.12 + 0.5 };
}
function house(b, h, H) {
  const P = loc(h.x, h.z, h.ry), [wc, wd] = PAINT[h.paint], floor = floorOf(h, H), wallH = wallOf(h), rise = riseOf(h), W = h.w / 2, D = h.dp / 2;
  const open = !!ROOMED[h.id], front = (y, hh, w, d, col, o) => {   // a wall block; a house with a room (rooms.js) is a shell of four walls open at the door
    if (!open) { box(b, h.x, y, h.z, w, hh, d, col, h.ry, 0, 0, o); return; }
    const t = 0.2, part = (u, v, ww, dd, yy = y, h2 = hh) => { const [x, z] = P(u, v); box(b, x, yy, z, ww, h2, dd, col, h.ry, 0, 0, o); }, V = d / 2 - t / 2, a = h.doorU - 0.52, c = h.doorU + 0.52, y1 = floor + 1.94;
    part(0, -V, w, t); for (const s of [-1, 1]) part(s * (w / 2 - t / 2), 0, t, d - 2 * t); part((-w / 2 + a) / 2, V, a + w / 2, t); part((w / 2 + c) / 2, V, w / 2 - c, t); part(h.doorU, V, c - a, t, (y1 + y + hh / 2) / 2, y + hh / 2 - y1);
  };
  // a stone footing under the sill, on the ground at each corner
  const low = Math.min(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const [x, z] = P(u * W, v * D); return H(x, z); }));
  box(b, h.x, (low - 0.3 + floor) / 2, h.z, h.w + 0.3, floor - low + 0.3, h.dp + 0.3, (v) => (v.y < floor - 0.25 ? COL.stoneD : COL.stone), h.ry, 0, 0, { jitter: 0.1 });
  if (h.kind === 'two') {   // a store of dressed stone below, the dwelling of painted boards above, a belt course between
    front(floor + 1.15, 2.3, h.w + 0.12, h.dp + 0.12, (v) => (v.y < floor + 0.5 ? COL.stoneD : COL.stone), { jitter: 0.12 });
    box(b, h.x, floor + 2.3 + 1.15, h.z, h.w, 2.3, h.dp, wc, h.ry, 0, 0, { jitter: 0.07 });
    box(b, h.x, floor + 2.33, h.z, h.w + 0.22, 0.12, h.dp + 0.22, COL.board, h.ry);
    for (const u of [-1, 1]) for (const v of [-1, 1]) { const [x, z] = P(u * (W + 0.03), v * (D + 0.03)); box(b, x, floor + 3.45, z, 0.16, 2.3, 0.16, COL.trim, h.ry); }
    // the store's double doors, planked and braced, and a loft hatch over them
    { const [x, z] = P(-1.6, D + 0.07); box(b, x, floor + 1.0, z, 1.8, 2.0, 0.1, COL.woodD, h.ry); box(b, x, floor + 2.05, z, 2.0, 0.14, 0.16, COL.board, h.ry);
      for (const s of [-1, 1]) { const [bx, bz] = P(-1.6 + s * 0.45, D + 0.13); box(b, bx, floor + 1.0, bz, 0.1, 1.9, 0.04, COL.wood, h.ry, 0, s * 0.42); } }
  } else {
    const y0 = floor + (h.lift || 0), hB = floor + wallH - y0;
    if (h.lift) { box(b, h.x, floor + h.lift / 2, h.z, h.w + 0.12, h.lift, h.dp + 0.12, (v) => (v.y < floor + 0.5 ? COL.stoneD : COL.stone), h.ry, 0, 0, { jitter: 0.12 }); box(b, h.x, y0 + 0.02, h.z, h.w + 0.22, 0.12, h.dp + 0.22, COL.board, h.ry); }   // the cellar, a belt course over it
    front(y0 + hB / 2, hB, h.w, h.dp, (v) => (v.y < y0 + 0.4 ? wd : wc), { jitter: 0.07 });   // board walls
    for (const u of [-1, 1]) for (const v of [-1, 1]) { const [x, z] = P(u * (W + 0.03), v * (D + 0.03)); box(b, x, y0 + hB / 2, z, 0.16, hB, 0.16, COL.trim, h.ry); }   // white corner boards
  }
  { const [x, z] = P(h.doorU, D + (h.lift ? 0.1 : 0.04)); if (!open) box(b, x, floor + 0.95, z, 1.0, 1.9, 0.1, COL.door, h.ry); box(b, x, floor + 1.95, z, 1.2, 0.12, 0.14, COL.trim, h.ry); }
  windows(b, P, h.ry, houseWindows(h), floor);
  if (h.kind === 'gable') pitched(b, h.x, floor + wallH, h.z, h.ry + Math.PI / 2, h.dp, h.w, rise, h.roof, wc, { eave: 0.4 });
  else pitched(b, h.x, floor + wallH, h.z, h.ry, h.w, h.dp, rise, h.roof, wc, { eave: h.kind === 'long' ? 0.6 : 0.45 });
  { const c = chimneyOf(h), [x, z] = P(c.u, c.v); { const y0 = floor + wallH + rise * 0.4, y1 = floor + c.top; box(b, x, (y0 + y1) / 2, z, 0.76, y1 - y0, 0.76, COL.stone, h.ry, 0, 0, { jitter: 0.16 }); } box(b, x, floor + c.top - 0.02, z, 0.94, 0.12, 0.94, COL.stoneL, h.ry); }
  if (h.kind === 'long') {   // a porch of boards over the door
    const [x, z] = P(h.doorU, D + 0.55); box(b, x, floor + 2.0, z, 1.7, 0.08, 1.1, COL.board, h.ry, -0.25);
    for (const s of [-1, 1]) { const [px, pz] = P(h.doorU + s * 0.75, D + 1.0); post(b, px, H(px, pz) - 0.1, pz, floor + 1.95, 0.06, COL.woodD); }
  }
  later(b, () => houseSkin(b, h, H, { floor, wallH, rise, W, D }));
  // two steps down from the door
  for (let i = 1; i <= 2; i++) { const [x, z] = P(h.doorU, D + 0.2 + i * 0.36); box(b, x, floor - i * (floor - H(x, z)) / 3, z, 1.2, 0.14, 0.38, COL.stoneL, h.ry); }
}
/** The boards, the stones, the windows' and the door's joinery over house()'s plain blocks, and the damp ground at its foot (timber.js). */
// the boards, stones and turf over a building: made at once, or (dressTown sets b.late) kept for a step of their own
const later = (b, fn) => { if (b.late) b.late.push(fn); else { const r = fn(); if (r && r.next) while (!r.next().done); } };   // (fn may be a generator: a long one, in steps)
const skinned = (b, fn) => later(b, () => { const Q = new Quads(); fn(Q); Q.flush(b.skin || b); });
function* houseSkin(b, h, H, { floor, wallH, rise }) {
  const open = !!ROOMED[h.id], round = (f, i, y0, fn) => { if (!open || i) { fn(f, y0); return; } for (const [a, c, y] of [[-f.half, h.doorU - 0.52, y0], [h.doorU + 0.52, f.half, y0], [h.doorU - 0.52, h.doorU + 0.52, Math.max(y0, floor + 1.95)]]) fn({ half: (c - a) / 2, n: f.n, at: (u, yy, o) => f.at(u + (a + c) / 2, yy, o) }, y); };   // (round the doorway of a house with a room)
  const Q = new Quads(), seed = Number(h.id.slice(1)) * 13.7, low = h.kind === 'two' ? 2.3 : h.lift || 0, [wc] = PAINT[h.paint], F = TB.sides(h.x, h.z, h.ry, h.w, h.dp), P = loc(h.x, h.z, h.ry);
  for (const [i, f] of F.entries()) {
    if (i) yield;
    const end = h.kind === 'gable' ? i < 2 : i > 1, top = end ? (a) => floor + wallH + rise * (1 - Math.abs(a) / f.half) : floor + wallH, y0 = floor + low + (low ? 0.08 : 0);
    if (low) (h.paint === 'tar' ? TB.planks : TB.laps)(Q, f, y0, top, wc, seed + i * 5); else round(f, i, y0, (g, y) => (h.paint === 'tar' ? TB.planks : TB.laps)(Q, g, y, top, wc, seed + i * 5));
  }
  yield; { let g = Infinity; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const [x, z] = P(u * h.w / 2, v * h.dp / 2); g = Math.min(g, H(x, z)); }
    const S0 = TB.sides(h.x, h.z, h.ry, h.w + (low ? 0.12 : 0.3), h.dp + (low ? 0.12 : 0.3)); for (const [i, f] of (low ? TB.sides(h.x, h.z, h.ry, h.w + 0.3, h.dp + 0.3) : S0).entries()) TB.stones(Q, f, g - 0.15, floor + 0.0, seed + i, { h: 0.3 });
    if (low) for (const [i, f] of S0.entries()) {
      const st = (g, y) => TB.stones(Q, g, y, floor + low - 0.05, seed + 20 + i); if (h.kind !== 'two' || i) { round(f, i, floor, st); continue; }
      const cut = (a, c, y) => st({ half: (c - a) / 2, n: f.n, at: (u, yy, o) => f.at(u + (a + c) / 2, yy, o) }, y), d0 = h.doorU - 0.52, d1 = h.doorU + 0.52; cut(-f.half, -2.56, floor); cut(-2.56, -0.64, floor + 2.13); cut(-0.64, d0, floor); cut(d0, d1, floor + 1.95); cut(d1, f.half, floor);   // (round the store's double doors and the house door)
    } }
  yield; for (const [k, [u, v, off, wy = 1.35]] of houseWindows(h).entries()) { const i = off === 0 ? 0 : off === Math.PI ? 1 : off > 0 ? 2 : 3; TB.windowTrim(Q, F[i], i < 2 ? u : v, floor + wy, seed + k * 3.3); }
  if (!open) TB.door(Q, F[0], h.doorU, floor + 0.04, floor + 1.9, 0.98, seed, COL.wood, h.lift || h.kind === 'two' ? 0.17 : 0.115);
  TB.foot(Q, TB.sides(h.x, h.z, h.ry, h.w + 0.3, h.dp + 0.3), H, seed, (a, i) => i === 0 && Math.abs(a - h.doorU) < 1.0);
  yield; Q.flush(b.skin || b);
}
/** The same for a plain building of tarred boards (a store, the smokehouse): walls y0 to y1, ends up to a gable of `rise`. */
function boardSkin(b, o, y0, y1, rise, H, seed, dr = null) {
  const Q = new Quads(), F = TB.sides(o.x, o.z, o.ry, o.w, o.dp); for (const [i, f] of F.entries()) TB.planks(Q, f, y0, i > 1 ? (a) => y1 + rise * (1 - Math.abs(a) / f.half) : y1, COL.tar, seed + i * 5);
  if (dr) TB.door(Q, F[0], dr[0], dr[1], dr[2], dr[3], seed); TB.foot(Q, TB.sides(o.x, o.z, o.ry, o.w + 0.3, o.dp + 0.3), H, seed, (a, i) => i === 0 && dr && Math.abs(a - dr[0]) < 0.8); Q.flush(b.skin || b);
}
/** A small store or byre behind a house: dry-stone footing, tarred planks, a turf roof, a plank door to the water. */
function outhouse(b, o, H) {
  const P = loc(o.x, o.z, o.ry), floor = floorOf(o, H) - 0.15, wallH = 1.9;
  box(b, o.x, floor - 0.2, o.z, o.w + 0.25, 0.6, o.dp + 0.25, COL.stoneD, o.ry, 0, 0, { jitter: 0.14 });
  box(b, o.x, floor + wallH / 2, o.z, o.w, wallH, o.dp, (v) => (v.y < floor + 0.3 ? COL.tarD : COL.tar), o.ry, 0, 0, { jitter: 0.12 });
  { const [x, z] = P(0.3, o.dp / 2 + 0.04); box(b, x, floor + 0.8, z, 0.85, 1.6, 0.08, COL.woodD, o.ry); }
  pitched(b, o.x, floor + wallH, o.z, o.ry, o.w, o.dp, 1.15, 'turf', COL.tar, { eave: 0.35 });
  later(b, () => boardSkin(b, o, floor + 0.1, floor + wallH, 1.15, H, o.ds ?? 5, [0.3, floor, floor + 1.6, 0.83]));
}
/** A naust: a boathouse of dry stone sides on the beach, a turf roof down nearly to the ground, open to the water, a boat inside. */
function* naust(b, N, H) {
  const P = loc(N.x, N.z, N.ry), wallH = 1.45, top = Math.max(H(...P(0, -N.dp / 2)), H(...P(0, N.dp / 2))) + wallH;
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {   // each side in four lengths, stepped down the beach
    const v = -N.dp / 2 + (k + 0.5) * N.dp / 4, [x, z] = P(s * (N.w / 2 - 0.3), v), g = H(x, z);
    box(b, x, (g - 0.3 + top) / 2, z, 0.7, top - g + 0.3, N.dp / 4 + 0.05, (q) => (q.y < g + 0.3 ? COL.stoneD : COL.stone), N.ry, 0, 0, { jitter: 0.2 });
  }
  { const [x, z] = P(0, -N.dp / 2 + 0.3), g = H(x, z); box(b, x, (g - 0.3 + top) / 2, z, N.w, top - g + 0.3, 0.6, COL.stoneD, N.ry, 0, 0, { jitter: 0.2 }); }
  pitched(b, N.x, top, N.z, N.ry + Math.PI / 2, N.dp, N.w, 1.6, 'turf', COL.tar, { eave: 0.5 });
  { const [x, z] = P(0, N.dp / 2 + 0.05); box(b, x, top + 0.12, z, N.w + 0.2, 0.22, 0.14, COL.board, N.ry); }   // the lintel over the mouth
  const [bx, bz] = P(0, 0.4); yield* hull(b, bx, H(bx, bz) + 0.55, bz, N.ry, Math.min(5.6, N.dp - 1.4), 0.62);
}
/** A woodpile against a house's side: split birch stacked on two rails under a board roof. */
function woodpile(b, Wp, H) {
  const P = loc(Wp.x, Wp.z, Wp.ry), y = H(Wp.x, Wp.z);
  for (const v of [-0.75, 0.75]) { const [x, z] = P(0, v); box(b, x, y + 0.06, z, 0.6, 0.12, 0.1, COL.woodD, Wp.ry); }
  for (let r = 0; r < 4; r++) for (let k = 0; k < 2; k++) { const [x, z] = P(k * 0.3 - 0.15, 0); box(b, x, y + 0.24 + r * 0.26, z, 0.28, 0.24, 1.8, (r + k) % 2 ? COL.woodL : COL.birch, Wp.ry, 0, 0, { jitter: 0.25 }); }
  { const [x, z] = P(0.05, 0); box(b, x, y + 1.36, z, 0.8, 0.06, 2.0, COL.board, Wp.ry, 0, 0.18); }
}
/** A potato garden: a post and rail fence with a gate, ridged rows inside with green tops. */
function garden(b, G, H) {
  const P = loc(G.x, G.z, G.ry), y = H(G.x, G.z), W = G.w / 2, D = G.dp / 2;
  const rail = (u0, v0, u1, v1) => { const [x0, z0] = P(u0, v0), [x1, z1] = P(u1, v1), L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(x1 - x0, z1 - z0); for (const hgt of [0.45, 0.95]) box(b, (x0 + x1) / 2, (H(x0, z0) + H(x1, z1)) / 2 + hgt, (z0 + z1) / 2, 0.05, 0.07, L, COL.wood, a); };
  const posts = (u0, v0, u1, v1) => { const n = Math.max(1, Math.round(Math.hypot(u1 - u0, v1 - v0) / 3)); for (let i = 0; i <= n; i++) { const [x, z] = P(u0 + (u1 - u0) * i / n, v0 + (v1 - v0) * i / n); box(b, x, H(x, z) + 0.45, z, 0.1, 1.3, 0.1, COL.woodD, G.ry); } };
  const g = G.gate / 2;
  for (const [a, c] of [[[-W, -D], [W, -D]], [[-W, -D], [-W, D]], [[W, -D], [W, D]], [[-W, D], [-g, D]], [[g, D], [W, D]]]) { rail(a[0], a[1], c[0], c[1]); posts(a[0], a[1], c[0], c[1]); }
  for (let v = -D + 0.9; v < D - 0.6; v += 0.95) { const [x, z] = P(0, v); box(b, x, y + 0.08, z, G.w - 1.4, 0.26, 0.5, (q) => (q.y > y + 0.2 ? COL.turf : COL.ash), G.ry, 0, 0, { jitter: 0.2 }); }
}
const FLAG_H = 0.085, FLAGS = (plan) => [[plan.pt(LAYOUT.yard.ds, LAYOUT.yard.c), plan.hall.ry, 6.4, 5.2], [plan.pt(6, 19), plan.faceAt(6), 12, 5]];   // the slabs' tops over the ground (over the paths', 0.07, that run in under them), and where they lie: the yard, the quay's root
/** What the town's worn ways and slabs add to the ground under a walker (world.js walkAt `over`): each way lies so high over the soil, and feet go on it, not in it.
 *  -> { x0, x1, z0, z1, over(x, z) -> m }; the ways' pieces are kept by 4 m cells, so one step looks at two or three of them. */
export function pavedOver(plan) {
  const cells = new Map(), C = 4, key = (i, j) => i * 100003 + j, B = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
  const put = (x0, x1, z0, z1, f) => { B.x0 = Math.min(B.x0, x0); B.x1 = Math.max(B.x1, x1); B.z0 = Math.min(B.z0, z0); B.z1 = Math.max(B.z1, z1); for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) { const k = key(i, j); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(f); } };
  for (const p of plan.paths) for (let i = 1; i < p.pts.length; i++) {
    const a = p.pts[i - 1], c = p.pts[i], dx = c.x - a.x, dz = c.z - a.z, L2 = dx * dx + dz * dz, h = p.w / 2, lift = p.look?.lift ?? 0.07; if (L2 < 0.0025) continue;
    const L = Math.sqrt(L2); put(Math.min(a.x, c.x) - h, Math.max(a.x, c.x) + h, Math.min(a.z, c.z) - h, Math.max(a.z, c.z) + h, (x, z) => { const u = (x - a.x) * dx + (z - a.z) * dz; return u >= 0 && u <= L2 && Math.abs((x - a.x) * dz - (z - a.z) * dx) <= h * L ? lift : 0; });
  }
  for (const [c, ry, hu, hv] of FLAGS(plan)) { const s = Math.sin(ry), k = Math.cos(ry), r = Math.hypot(hu, hv); put(c.x - r, c.x + r, c.z - r, c.z + r, (x, z) => { const dx = x - c.x, dz = z - c.z; return Math.abs(dx * k - dz * s) < hu && Math.abs(dx * s + dz * k) < hv ? FLAG_H : 0; }); }
  return { ...B, over: (x, z) => { let m = 0; const q = cells.get(key(Math.floor(x / C), Math.floor(z / C))); if (q) for (let i = 0; i < q.length; i++) m = Math.max(m, q[i](x, z)); return m; } };
}
/** A flat patch of flagstones on the ground: rows of slabs, each its own shade (the quay's root and the stall's ground). */
function flags(b, cx, cz, ry, hu, hv, H, rng) {
  const P = loc(cx, cz, ry), pos = [], cols = [], own = mulberry(Math.round(cx * 11 + cz * 17)), j = () => (own() - 0.5) * 0.16, tc = new THREE.Color();
  for (let u = -hu; u < hu - 0.1; u += 1.3) for (let v = -hv; v < hv - 0.1; v += 1.1) {
    const o = (Math.round(v / 1.1) % 2) * 0.35, c = (rng() < 0.5 ? COL.stone : COL.stoneL).clone().multiplyScalar(0.8 + rng() * 0.22);
    // worn ground, not a tiled floor: corners knocked about, turf in the joints, a stone cracked in two here and there, the edge gone ragged into the grass
    const ex = Math.min(hu - Math.abs(u + 0.6), hv - Math.abs(v + 0.5)); if (ex < 0.9 ? own() < 0.42 : own() < 0.03) continue;
    tc.copy(c).lerp(COL.moss, Math.max(0, 0.5 - ex * 0.16) * own()).lerp(COL.gravel, 0.22 * own()).multiplyScalar(1.06 + 0.16 * own()); c.copy(tc);
    const q = [[u + o + j(), v + j()], [u + o + 1.16 + j(), v + j()], [u + o + 1.16 + j(), v + 0.96 + j()], [u + o + j(), v + 0.96 + j()]].map(([a, d]) => { const [x, z] = P(a, d); return [x, H(x, z) + FLAG_H, z]; });
    const up = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) > 0;   // the normal's y of 0 1 2
    for (const i of up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { pos.push(...q[i]); cols.push(c); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  let i = 0; b.add(g, null, () => cols[i++]); g.dispose();
}
/** The hall's roofs over its 3 m walls (heights over the wall's top), stepped as the old timber halls were: turf on the lower slopes, a
 *  raised middle with a row of small windows, a steep shingled roof on that with carved horns at its ends, and over the hearth a louvred
 *  turret under a spire, where the smoke gets out. Its ridge stands 3 m over any house's, so it is what you make out first from the water. */
export const HALL = { in: 2.5, aisle: 1.5, nave: 2.85, ridge: 6.0, louvre: 7.0, spire: 9.8, high: [-6.4, -3.2, 0, 3.2, 6.4], high0: 2.2 };
const PYR = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, true).rotateY(Math.PI / 4).translate(0, 0.5, 0);   // an open four-sided spire, 1 m square and 1 m tall
const TRAP = (() => {   // a closed trapezoid prism: x -0.5..0.5, y 0..1, z -0.5..0.5 below and -0.25..0.25 above
  const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed().translate(0, 0.5, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.5) p.setZ(i, p.getZ(i) * 0.5); return g;
})();
function hallRoof(b, L, P, y) {
  const w = L.w, d = L.dp / 2, K = HALL, nw = w - 1.4;
  // open to the ridge inside: the lower gable ends, the shelf of roof past the raised middle's ends, and a lining of boards under every slope
  for (const u of [-1, 1]) { const [x, z] = P(u * (w / 2 - 0.1), 0), [sx, sz] = P(u * (w / 2 - 0.38), 0); b.add(TRAP, M4(x, y, z, 0, L.ry, 0, 0.2, K.aisle + 0.02, L.dp), COL.tar); box(b, sx, y + K.aisle + 0.05, sz, 0.8, 0.1, K.in * 2 + 0.2, COL.shingleD, L.ry); }
  { const Q = new Quads(), at = (u, v, h) => { const [x, z] = P(u, v); return [x, y + h - 0.03, z]; };
    for (const s of [-1, 1]) for (const [hw, v0, h0, v1, h1] of [[w / 2, d, 0, K.in, K.aisle], [nw / 2, K.in, K.nave, 0, K.ridge]]) Q.quad(at(-hw, s * v0, h0), at(hw, s * v0, h0), at(hw, s * v1, h1), at(-hw, s * v1, h1), [0, -1, 0], COL.woodD, COL.woodD, COL.board, COL.board);
    Q.flush(b); }
  { const run = d - K.in, eave = 0.6, ang = Math.atan2(K.aisle, run), len = Math.hypot(run + eave, K.aisle * (run + eave) / run), v = (d + eave + K.in) / 2, cy = y + K.aisle * (1 - (run + eave) / (2 * run)) + 0.17;
    for (const s of [-1, 1]) { const [x, z] = P(0, s * v); box(b, x, cy, z, w + 0.5, 0.34, len + 0.1, COL.turf, L.ry, s * ang, 0, { jitter: 0.14 });
      const [ex, ez] = P(0, s * (d + eave - 0.05)); box(b, ex, y - K.aisle * eave / run + 0.2, ez, w + 0.45, 0.16, 0.16, COL.woodD, L.ry);
      for (const u of [-1, 1]) { const [bx, bz] = P(u * (w / 2 + 0.26), s * v); box(b, bx, cy + 0.12, bz, 0.08, 0.26, len + 0.3, COL.board, L.ry, s * ang); } } }
  for (const s of [-1, 1]) { const [x, z] = P(0, s * (K.in - 0.08)), [ex, ez] = P(s * (nw / 2 - 0.08), 0), m = y + (K.aisle + K.nave) / 2, h = K.nave - K.aisle + 0.06; box(b, x, m, z, nw, h, 0.16, COL.tar, L.ry, 0, 0, { jitter: 0.08 }); box(b, ex, m, ez, 0.16, h, K.in * 2, COL.tar, L.ry); }   // the raised middle's walls
  for (const u of K.high) { const [x, z] = P(u, K.in + 0.04); box(b, x, y + K.high0, z, 0.8, 0.72, 0.1, COL.trim, L.ry); const [gx, gz] = P(u, K.in + 0.07); box(b, gx, y + K.high0, gz, 0.6, 0.52, 0.1, COL.glass, L.ry); }
  { const rise = K.ridge - K.nave, eave = 0.5, ang = Math.atan2(rise, K.in), len = Math.hypot(K.in + eave, rise * (K.in + eave) / K.in), cy = y + K.nave + rise * (1 - (K.in + eave) / (2 * K.in));
    for (const u of [-1, 1]) { const [x, z] = P(u * (nw / 2 - 0.1), 0); b.add(PRISM, M4(x, y + K.nave, z, 0, L.ry, 0, 0.2, rise, K.in * 2), COL.tar); }
    for (const s of [-1, 1]) {
      const [x, z] = P(0, s * (K.in + eave) / 2); box(b, x, cy + 0.08, z, nw + 0.6, 0.16, len, COL.shingle, L.ry, s * ang, 0, { jitter: 0.1 });
      for (let k = 1; k < 4; k++) { const t = k / 4, [cx, cz] = P(0, s * ((K.in + eave) * t + 0.1)); box(b, cx, y + K.ridge - rise * (K.in + eave) / K.in * t + 0.21, cz, nw + 0.62, 0.05, 0.12, COL.shingleD, L.ry, s * ang); }   // the courses of shingle
      for (const u of [-1, 1]) { const [bx, bz] = P(u * (nw / 2 + 0.32), s * (K.in + eave) / 2 - s * 0.1); box(b, bx, cy + 0.16, bz, 0.1, 0.3, len + 0.2, COL.woodL, L.ry, s * ang); }
    }
    for (const u of [-1, 1]) for (const [o, h, a, l] of [[0.1, 0.45, 0.25, 1.0], [0.5, 1.2, 0.75, 0.75], [1.02, 1.42, 1.65, 0.5]]) {   // the horns: carved heads that rear up off both ends of the ridge
      const [x, z] = P(u * (nw / 2 + 0.2 + o), 0); box(b, x, y + K.ridge + h, z, 0.2, l, 0.16, COL.woodL, L.ry, 0, -u * a); }
  }
  { const [x, z] = [L.x, L.z], y0 = y + K.ridge - 0.7;   // the turret: louvred on all sides, a skirt of shingle, the spire and its iron vane
    box(b, x, (y0 + y + K.louvre + 0.55) / 2, z, 1.5, y + K.louvre + 0.55 - y0, 1.5, COL.tarD, L.ry);
    for (let k = 0; k < 4; k++) box(b, x, y + K.louvre - 0.42 + k * 0.27, z, 1.72, 0.07, 1.72, COL.woodL, L.ry);
    box(b, x, y + K.louvre + 0.5, z, 2.3, 0.1, 2.3, COL.shingleD, L.ry);   // (the spire's underside)
    b.add(PYR, M4(x, y + K.louvre + 0.55, z, 0, L.ry, 0, 2.3, K.spire - K.louvre - 0.5, 2.3), COL.shingle, { jitter: 0.1 });
    box(b, x, y + K.spire + 0.35, z, 0.05, 1.0, 0.05, COL.iron, L.ry); { const [vx, vz] = P(0.24, 0); box(b, vx, y + K.spire + 0.62, vz, 0.62, 0.24, 0.03, COL.lamp, L.ry); }
  }
  { // the porch: a small gable over the way in, on two carved posts
    const o = L.porch, yb = y - 0.55, depth = o.v - 3.7;
    for (const s of [-1, 1]) { const [px, pz] = P(s * o.u, o.v); box(b, px, y - 1.85, pz, 0.2, 2.7, 0.2, COL.woodL, L.ry); const v0 = L.dp / 2 - 0.02, v1 = 3.7 + depth + 0.4, [rx, rz] = P(s * (o.u + 0.25) / 2, (v0 + v1) / 2); box(b, rx, yb + 0.82, rz, 2.3, 0.14, v1 - v0, COL.shingle, L.ry, 0, -s * 0.72, { jitter: 0.1 });
      const [tx, tz] = P(s * 0.4, (4.2 + v0) / 2); box(b, tx, yb + 1.32, tz, 0.86, 0.14, v0 - 4.2, COL.shingle, L.ry, 0, -s * 0.72, { jitter: 0.1 }); }   // (only its ridge runs on back, over the turf: the rest hung inside the hall)
    const [gx, gz] = P(0, o.v); box(b, gx, yb - 0.02, gz, o.u * 2 + 0.3, 0.2, 0.18, COL.woodD, L.ry); box(b, gx, yb + 0.72, gz, 0.16, 1.4, 0.14, COL.woodL, L.ry);
  }
}
function hall(b, L, H) {
  const P = loc(L.x, L.z, L.ry), floor = floorOf(L, H) - 0.25, wallH = 3.0, t = L.t;
  box(b, L.x, floor - 0.25, L.z, L.w + 0.4, 0.7, L.dp + 0.4, COL.stoneD, L.ry, 0, 0, { jitter: 0.08 });
  box(b, L.x, floor + 0.02, L.z, L.w - 0.6, 0.1, L.dp - 0.6, COL.woodD, L.ry, 0, 0, { jitter: 0.08 });                  // the floorboards
  const wall = (u, v, w, d) => { const [x, z] = P(u, v); box(b, x, floor + wallH / 2, z, w, wallH, d, (q) => (q.y < floor + 0.5 ? COL.tarD : COL.tar), L.ry, 0, 0, { jitter: 0.06 }); };
  wall(0, -L.dp / 2 + t / 2, L.w, t); for (const s of [-1, 1]) wall(s * (L.w / 2 - t / 2), 0, t, L.dp);
  const fw = (L.w - L.gap) / 2; for (const s of [-1, 1]) wall(s * (L.gap / 2 + fw / 2), L.dp / 2 - t / 2, fw, t);
  { const [x, z] = P(0, L.dp / 2 - t / 2); box(b, x, floor + wallH - 0.4, z, L.gap, 0.8, t, COL.tar, L.ry); }              // over the doorway
  for (const s of [-1, 1]) { const [x, z] = P(s * (L.gap / 2 + 0.12), L.dp / 2 + 0.05); box(b, x, floor + (wallH - 0.8) / 2, z, 0.22, wallH - 0.8, 0.22, COL.woodL, L.ry); }   // carved door posts
  windows(b, P, L.ry, [[-6, L.dp / 2 + 0.05, 0], [-3.4, L.dp / 2 + 0.05, 0], [3.4, L.dp / 2 + 0.05, 0], [6, L.dp / 2 + 0.05, 0]], floor);
  hallRoof(b, L, P, floor + wallH);
  { const F = TB.sides(L.x, L.z, L.ry, L.w, L.dp), K = HALL; let g = Infinity; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const [x, z] = P(u * L.w / 2, v * L.dp / 2); g = Math.min(g, H(x, z)); }
    for (const [i, f] of F.entries()) {   // broad tarred boards outside, bare ones within; the footing in courses; windows, eaves and ends
      const top = i > 1 ? (a) => floor + wallH + Math.min(K.aisle, (f.half - Math.abs(a)) * K.aisle / (f.half - K.in)) : floor + wallH, cut = i ? [{}] : [{ to: -L.gap / 2 - 0.22 }, { from: f.half + L.gap / 2 + 0.22 }];
      for (const o of cut) skinned(b, (Q) => TB.planks(Q, f, floor + 0.1, top, COL.tar, 200 + i * 7 + (o.from ? 3 : 0), o));
    }
    skinned(b, (Q) => { for (const [i, f] of TB.sides(L.x, L.z, L.ry, L.w + 0.4, L.dp + 0.4).entries()) TB.stones(Q, f, Math.min(g - 0.1, floor - 0.5), floor + 0.09, 260 + i, { h: 0.32 }); });
    skinned(b, (Q) => { for (const [k, u] of [-6, -3.4, 3.4, 6].entries()) TB.windowTrim(Q, F[0], u, floor + 1.35, 280 + k * 3);
    TB.foot(Q, TB.sides(L.x, L.z, L.ry, L.w + 0.4, L.dp + 0.4), H, 290, (a, i) => i === 0 && Math.abs(a) < 2.4); });
    const run = L.dp / 2 - K.in; for (const s of [-1, 1]) skinned(b, (Q) => TB.turf(Q, TB.slope(L.x, L.z, L.ry, s, L.w, L.dp / 2, floor + wallH, K.aisle * (L.dp / 2) / run, 0.6, 0.34), 300 + s, { to: 1 - K.in / (L.dp / 2 + 0.6), flowers: 9 }));
    for (const s of [-1, 1]) skinned(b, (Q) => TB.slates(Q, TB.slope(L.x, L.z, L.ry, s, L.w - 1.35, K.in, floor + wallH + K.nave, K.ridge - K.nave, 0.5, 0.165), COL.shingle, COL.shingleD, 310 + s, { w: 0.3, h: 0.4 })); }
  // (what is inside, the hearth, the benches and tables, is rooms.js's)
  { const [x, z] = P(0, L.dp / 2 + 0.45); box(b, x, floor - 0.42, z, L.gap + 0.7, 0.64, 0.6, COL.stone, L.ry, 0, 0, { jitter: 0.06 }); }   // the step up to the door (hallWalk: its top 0.1 under the floor beam)
}
/** The hall's floorboards and its door step as walk strips (22 December 2026: there were none, so everybody in the hall stood a foot deep in the boards). */
export function hallWalk(L, H) {
  const P = loc(L.x, L.z, L.ry), top = floorOf(L, H) - 0.14, [fx, fz] = P(0, 0.2), [sx, sz] = P(0, L.dp / 2 + 0.05);   // (hall(): the boards' top, 0.11 over its floor)
  return [...walkStrips(fx, fz, L.ry, L.w / 2 - 0.2, L.dp / 2, top, 0.3), ...walkStrips(sx, sz, L.ry, L.gap / 2 + 0.35, 0.7, top - 0.21, 0.3)];
}
/** A house's room's floor, its sill and the two steps up to the door. */
function roomWalk(h, H) {
  const P = loc(h.x, h.z, h.ry), D = h.dp / 2, floor = floorOf(h, H), at = (u, v, hu, hv, y, st) => { const [x, z] = P(u, v); return walkStrips(x, z, h.ry, hu, hv, y, st); };
  const out = [...at(0, 0, h.w / 2 - 0.15, D - 0.1, floor + 0.06, 0.25), ...at(h.doorU, D - 0.1, 0.62, 0.42, floor + 0.05, 0.12)];
  for (let i = 1; i <= 2; i++) { const [x, z] = P(h.doorU, D + 0.2 + i * 0.36); out.push(...at(h.doorU, D + 0.2 + i * 0.36, 0.62, 0.24, floor - i * (floor - H(x, z)) / 3 + 0.07, 0.12)); }
  return out;
}
/** Where the hall's lamps hang and its hearth burns (the lights draw them). */
function hallLights(L, H) { const P = loc(L.x, L.z, L.ry), floor = floorOf(L, H) - 0.25, wallH = 3.0; return { floor, lamps: [-5.4, 5.4].map((u) => { const [x, z] = P(u, 0); return { x, y: floor + wallH - 1.12, z }; }), hearthY: floor + 0.18, smokeY: floor + wallH + HALL.louvre }; }
function smokehouse(b, Sm, H) {
  const P = loc(Sm.x, Sm.z, Sm.ry), floor = floorOf(Sm, H) - 0.2, wallH = 2.1;
  box(b, Sm.x, floor - 0.15, Sm.z, Sm.w + 0.3, 0.6, Sm.dp + 0.3, COL.stoneD, Sm.ry, 0, 0, { jitter: 0.1 });
  box(b, Sm.x, floor + wallH / 2, Sm.z, Sm.w, wallH, Sm.dp, (v) => (v.y < floor + 0.4 ? COL.tarD : COL.tar), Sm.ry, 0, 0, { jitter: 0.1 });
  { const [x, z] = P(0, Sm.dp / 2 + 0.04); box(b, x, floor + 0.85, z, 0.9, 1.7, 0.1, COL.door, Sm.ry); }
  pitched(b, Sm.x, floor + wallH, Sm.z, Sm.ry, Sm.w, Sm.dp, 1.3, 'turf', COL.tar);
  later(b, () => boardSkin(b, Sm, floor + 0.15, floor + wallH, 1.3, H, 71, [0, floor + 0.05, floor + 1.7, 0.88]));
  { const [x, z] = P(0, 0); box(b, x, floor + wallH + 1.35, z, 0.8, 0.5, 0.5, COL.board, Sm.ry); }   // the smoke vent on the ridge
  { const [x, z] = P(-Sm.w / 2 - 0.8, 0.6); for (let i = 0; i < 3; i++) box(b, x, H(x, z) + 0.18 + i * 0.32, z + (i % 2) * 0.15, 1.1, 0.3, 0.6, COL.woodL, Sm.ry + i * 0.2, 0, 0, { jitter: 0.2 }); }   // split alder in a stack
}
function* hull(b, x, y, z, ry, len, k0 = 1) {   // a fjord boat on the stocks, bow to the water (npcboats.js): new wood, not yet painted (k0 scales her depth and beam)
  const P = loc(x, z, ry), k = len / 4.6, h = 2.3 * k0; yield* craftInSteps(b, 'faering', { hull: '#a87c4c', trim: '#c39a62', seed: 7, bare: true }, k0 < 1 ? 1 : 0, x, y + 0.2 * h, z, ry, 0, 0, 1.75 * k0, h, k);
  for (const a of [-0.3, 0, 0.3]) { const [cx, cz] = P(0, a * len); box(b, cx, y - 0.32 * k0, cz, 1.4 * k0, 0.6 * k0, 0.25, COL.woodD, ry); for (const s of [-1, 1]) { const [px, pz] = P(s * 0.95 * k0, a * len); box(b, px, y + 0.15 * k0, pz, 0.12, 1.5 * k0, 0.12, COL.woodL, ry, 0, s * 0.35); } }   // the stocks and the shores
}
function shed(b, D, H) {
  const P = loc(D.x, D.z, D.ry), floor = floorOf(D, H) - 0.4, wallH = 3.6;
  for (const s of [-1, 1]) { const [x, z] = P(s * D.w / 2, 0); box(b, x, floor + wallH / 2, z, 0.25, wallH, D.dp, (v) => (v.y < floor + 0.5 ? COL.tarD : COL.tar), D.ry, 0, 0, { jitter: 0.08 }); }
  { const [x, z] = P(0, -D.dp / 2); box(b, x, floor + wallH / 2, z, D.w, wallH, 0.25, COL.tar, D.ry, 0, 0, { jitter: 0.08 }); }
  for (const s of [-1, 1]) { const [x, z] = P(s * (D.w / 2 - 0.1), D.dp / 2); post(b, x, floor - 0.3, z, floor + wallH, 0.14, COL.woodD); }
  pitched(b, D.x, floor + wallH, D.z, D.ry + Math.PI / 2, D.dp, D.w, 2.6, 'slate', COL.tar, { eave: 0.4 });
  for (const s of [-1, 1]) {   // its long sides: battens over the boards, two small windows, a pair of oars on pegs
    for (const v of [-4.6, -1.5, 1.6, 4.7]) { const [x, z] = P(s * (D.w / 2 + 0.14), v); box(b, x, floor + wallH / 2, z, 0.08, wallH, 0.2, COL.woodD, D.ry); }
    windows(b, P, D.ry, [-3.1, 3.2].map((v) => [s * (D.w / 2 + 0.12), v, s * Math.PI / 2, 2.0]), floor);
    for (const k of [0, 1]) { const [x, z] = P(s * (D.w / 2 + 0.24), 0.1); box(b, x, floor + 2.45 + k * 0.22, z, 0.05, 0.08, 4.6, COL.woodL, D.ry, 0.03 - k * 0.05); }
  }
  for (const v of [-1, 1]) { const [x, z] = P(0, v * (D.dp / 2 - 0.12)); b.add(PRISM, M4(x, floor + wallH - 0.06, z, 0, D.ry + Math.PI / 2, 0, 0.26, 2.62, D.w), COL.tar); }   // the gables, closed on the inside too
  skinned(b, (Q) => { const F = TB.sides(D.x, D.z, D.ry, D.w + 0.25, D.dp + 0.25); for (const i of [1, 2, 3]) TB.planks(Q, F[i], floor + 0.05, i === 1 ? (a) => floor + wallH + 2.6 * Math.max(0, 1 - Math.abs(a) / (D.w / 2)) : floor + wallH, COL.tar, 90 + i * 5, { every: 1 });
    for (const [i, sd] of [[2, 1], [3, -1]]) for (const [k, v] of [-3.1, 3.2].entries()) TB.windowTrim(Q, { ...F[i], at: (a, y, o = 0) => F[i].at(a, y, o - 0.055) }, v, floor + 2.0, 95 + k + sd); TB.foot(Q, F.slice(1), H, 99); });
  { const [x0, z0] = P(0, -D.dp / 2 + 0.15), [x1, z1] = P(0, D.dp / 2 + 0.5); path(b, [{ x: x0, z: z0 }, { x: x1, z: z1 }], D.w - 0.3, H, { step: 1.5, lift: 0.045, edge: COL.mud }); }   // its floor: trodden earth from wall to wall (no grass comes up through it: groundlife.js)
  later(b, () => shedWorkSteps(b.skin || b, 'ravenhithe', D, (x, z) => H(x, z) + 0.03));   // the boat on the stocks, the bench, the boards, the steam box
  { const l = shedLamp('ravenhithe', D), y = H(l.x, l.z) + l.h; lanternBody(b, l.x, y, l.z); post(b, l.x, y + 0.2, l.z, floor + wallH + 1.1, 0.02, COL.iron); }
  // the slip: timbers laid across the beach from the shed's mouth down into the water
  const s = D.slip, Q = loc(s.x, s.z, s.ry);
  for (let v = -9; v <= 8; v += 1.1) { const [x, z] = Q(0, v); const g = H(x, z); box(b, x, Math.max(g, -1.2) + 0.06, z, 2.6, 0.14, 0.24, COL.woodD, s.ry, 0, 0, { jitter: 0.1 }); }
  for (const u of [-0.75, 0.75]) for (const [v0, v1] of [[-9, -0.5], [-0.5, 8]]) {   // the two greased ways the keel's cradle runs on, down over the timbers
    const [x0, z0] = Q(u, v0), [x1, z1] = Q(u, v1), y0 = Math.max(H(x0, z0), -1.2) + 0.2, y1 = Math.max(H(x1, z1), -1.2) + 0.2, L = Math.hypot(v1 - v0, y1 - y0); box(b, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0.18, 0.16, L, COL.woodL, s.ry, -Math.atan2(y1 - y0, v1 - v0)); }
  { const [x, z] = Q(1.8, 3); box(b, x, H(x, z) + 0.3, z, 0.5, 0.6, 0.5, COL.woodL, s.ry + 0.4); }   // a crate of rivets
}
function quay(b, Q, H, rng) {
  // the core: dressed stone from the seabed to the capstones, wet and weedy below the water line
  const steps = Math.ceil(Q.len / 1.6), floorAt = (a) => { const x = Q.root.x + Q.dx * a, z = Q.root.z + Q.dz * a; return Math.min(H(x, z), 0.5); };
  const col = (v) => (v.y < -0.2 ? COL.weed : v.y < 0.6 ? COL.wet : COL.stone);
  const P = loc(Q.root.x, Q.root.z, Q.ry), at = (u, a) => P(u, a), ST = Q.stairs || [], cut = ST.length ? ST[0].cut : 0, c0 = ST.length ? ST[0].a0 : -1, c1 = ST.length ? ST[0].a1 : -1;
  // the core in lengths, narrower where the stairs are let into both faces (S-08)
  const cuts = [...Array.from({ length: steps + 1 }, (_, i) => i * Q.len / steps), ...(ST.length ? [c0, c1] : [])].sort((p, q) => p - q);
  for (let i = 1; i < cuts.length; i++) {
    const p = cuts[i - 1], q = cuts[i]; if (q - p < 0.01) continue;
    const a = (p + q) / 2, [x, z] = at(0, a), lo = Math.min(floorAt(p), floorAt(q)) - 0.6, hi = Q.y - 0.3, wide = !(a > c0 && a < c1);
    box(b, x, (lo + hi) / 2, z, wide ? Q.w : Q.w - 2 * cut, hi - lo, q - p + 0.02, col, Q.ry, 0, 0, { jitter: 0.12 });
  }
  // the capstones: big slabs across the quay, each its own shade, a kerb of bigger stones along both edges
  for (let a = 0.2; a < Q.len - 0.3; a += 1.25) {
    const c = (rng() < 0.5 ? COL.stone : COL.stoneL).clone().multiplyScalar(0.9 + rng() * 0.18), lo = a, hi = a + 1.2;
    if (hi > c0 && lo < c1) {   // over the stairs: the middle only, and full width either side of the stair heads
      const [x, z] = at(0, a + 0.6); box(b, x, Q.y - 0.15, z, Q.w - 2 * cut - 0.04, 0.3, 1.2, c, Q.ry, 0, 0, { jitter: 0.05 });
      for (const [p, q] of [[lo, Math.min(hi, c0)], [Math.max(lo, c1), hi]]) if (q - p > 0.05) { const [sx, sz] = at(0, (p + q) / 2); box(b, sx, Q.y - 0.15, sz, Q.w - 0.05, 0.3, q - p, c, Q.ry, 0, 0, { jitter: 0.05 }); }
      continue;
    }
    const [x, z] = at(0, a + 0.6);
    const tilt = (rng() - 0.5) * 0.01, cut3 = 0.3 + 0.12 * Math.sin(a * 7.3), W3 = Q.w - 0.05, lay = [[0, cut3], [cut3, 0.66 + 0.1 * Math.sin(a * 4.1)], [0.66 + 0.1 * Math.sin(a * 4.1), 1]];   // three stones to a course, no two courses jointed alike
    for (const [k3, [e0, e1]] of lay.entries()) { const m = ((e0 + e1) / 2 - 0.5) * W3; box(b, x + Math.cos(Q.ry) * m, Q.y - 0.15 - 0.008 * ((k3 + Math.round(a)) % 3), z - Math.sin(Q.ry) * m, W3 * (e1 - e0) - 0.04, 0.3, 1.17, c.clone().multiplyScalar(0.94 + 0.07 * ((k3 * 7 + Math.round(a * 3)) % 4)), Q.ry, 0, tilt, { jitter: 0.05 }); }
  }
  // the landing stairs: a block of stone under each tread and the landing, its top a worn slab; an iron rail along the inner side and
  // across the foot; rope fenders hung either side of the flight
  for (const st of ST) {
    const uc = st.s * (Q.w / 2 - cut / 2);
    for (const t of st.steps) {
      const a = (t.a0 + t.a1) / 2, [x, z] = at(uc, a), lo = Math.min(floorAt(t.a0), floorAt(t.a1)) - 0.6;
      box(b, x, (lo + t.y - 0.14) / 2, z, cut, t.y - 0.14 - lo, t.a1 - t.a0 + 0.02, col, Q.ry, 0, 0, { jitter: 0.12 });
      box(b, x, t.y - 0.07, z, cut - 0.04, 0.14, t.a1 - t.a0 - 0.02, (v) => (v.y < 1.0 ? COL.wet : COL.stoneL), Q.ry, 0, 0, { jitter: 0.06 });
    }
    const ui = st.uIn - st.s * 0.05;
    for (const a of [st.a0 + 0.55, (st.a0 + st.a1) / 2 + 0.3, st.a1 - 0.05]) { const [x, z] = at(ui, a); box(b, x, Q.y + 0.45, z, 0.05, 0.9, 0.05, COL.iron, Q.ry); }
    { const [x, z] = at(ui, (st.a0 + 0.55 + st.a1) / 2); box(b, x, Q.y + 0.9, z, 0.05, 0.05, st.a1 - st.a0 - 0.5, COL.iron, Q.ry); }
    { const [x, z] = at(st.s * (Q.w / 2 - 0.05), st.a1 + 0.05); box(b, x, Q.y + 0.45, z, 0.05, 0.9, 0.05, COL.iron, Q.ry); const [rx, rz] = at(st.s * (Q.w / 2 - cut / 2), st.a1 + 0.05); box(b, rx, Q.y + 0.9, rz, cut, 0.05, 0.05, COL.iron, Q.ry); }
    for (const a of [st.a0 - 0.55, st.a1 + 0.65]) {
      const [x, z] = at(st.s * (Q.w / 2 + 0.2), a); box(b, x, Q.y - 0.95, z, 0.34, 0.8, 0.4, COL.rope, Q.ry, 0, 0, { jitter: 0.2 });
      const [rx, rz] = at(st.s * (Q.w / 2 + 0.06), a); box(b, rx, Q.y - 0.27, rz, 0.04, 0.6, 0.04, COL.rope, Q.ry, 0, st.s * 0.2);
    }
  }
  // iron bollards where docking.js looks for them (shoreDockSpec: piles every 3.2 m and the head posts), on the outer part
  for (const p of quayPosts(Q)) { const [x, z] = at(p.c, p.a); b.add(S.unitCyl, M4(x, Q.y, z, 0, 0, 0, 0.16, 0.42, 0.16), COL.iron); b.add(S.unitCyl, M4(x, Q.y + 0.38, z, 0, 0, 0, 0.22, 0.08, 0.22), COL.iron); }
  // fender timbers down the faces of the outer part, and a ladder at the head
  for (let a = Q.len - Q.head + 1; a < Q.len - 0.5; a += 3.1) for (const s of [-1, 1]) { if (a > c0 - 0.2 && a < c1 + 0.2) continue; const [x, z] = at(s * (Q.w / 2 + 0.1), a); const lo = Math.max(floorAt(a), -2.5); box(b, x, (lo + Q.y) / 2, z, 0.2, Q.y - lo, 0.26, COL.woodD, Q.ry); }
  { const [x, z] = at(Q.w * 0.18, Q.len + 0.06); for (const s of [-1, 1]) { const [lx, lz] = at(Q.w * 0.18 + s * 0.22, Q.len + 0.06); box(b, lx, (Q.y - 2.2) / 2, lz, 0.06, Q.y + 2.2, 0.06, COL.iron, Q.ry); }
    for (let y = Q.y - 0.4; y > -2; y -= 0.3) box(b, x, y, z, 0.5, 0.05, 0.06, COL.iron, Q.ry); }
  // the root: a short ramp of rubble where the quay meets the shore, a few lobster pots and a coil of rope
  { const [x, z] = at(0, -1.2); box(b, x, (H(x, z) + Q.y - 0.2) / 2, z, Q.w + 0.8, Q.y - H(x, z) + 0.1, 2.6, COL.stoneD, Q.ry, 0.05, 0, { jitter: 0.15 }); }
  for (const [u, a] of [[-2.1, 4.2], [-2.2, 5.2], [2.0, 9]]) { const [x, z] = at(u, a); box(b, x, Q.y + 0.25, z, 0.7, 0.5, 0.9, COL.woodL, Q.ry + u, 0, 0, { jitter: 0.2 }); }
  { const [x, z] = at(1.8, Q.len - 2.5); b.add(new THREE.TorusGeometry(0.36, 0.1, 4, 8).rotateX(Math.PI / 2), M4(x, Q.y + 0.1, z), COL.rope); }
}
/** The quay's posts as docking.js shoreDockSpec reads them (so a boat's lines go to what is drawn). */
function quayPosts(Q) {
  const out = [];
  for (let a = 0.8; a < Q.len; a += 3.2) if (a > Q.len - Q.head) for (const s of [-1, 1]) out.push({ a, c: s * (Q.w / 2 - 0.05) });
  for (const s of [-1, 1]) out.push({ a: Q.len - 0.2, c: s * (Q.w / 2 - 0.05) }, { a: Q.len - Q.head - 0.4, c: s * (Q.w / 2 - 0.22) }, { a: (Q.len - Q.head) * 0.5, c: s * (Q.w / 2 - 0.22) });
  return out;
}
function rack(b, R, H) {   // A-frame poles every 3 m, two rails, cod hung in pairs over them, heads down
  const P = loc(R.x, R.z, R.ry), y = H(R.x, R.z), half = R.len / 2;
  for (let u = -half; u <= half + 0.01; u += 3) for (const s of [-1, 1]) { const [x, z] = P(u + s * 0.06, s * 0.28); box(b, x, y + 1.25, z, 0.11, 2.96, 0.11, COL.woodD, R.ry, -s * 0.235); }   // each pair leans in and crosses over the upper rail
  for (const hgt of [1.55, 2.45]) { const [x, z] = P(0, 0); box(b, x, y + hgt, z, R.len + 0.6, 0.08, 0.08, COL.wood, R.ry); }
  const rng = mulberry(Math.round(R.x * 7 + R.z * 13));
  const fish = [];
  for (const hgt of [1.55, 2.45]) for (let u = -half + 0.3; u < half - 0.2; u += 0.32) {
    if (rng() < 0.12) continue;
    for (const s of [-1, 1]) { const [x, z] = P(u, s * 0.07); fish.push({ x, y: y + hgt, z, ry: R.ry, w: 0.085 + rng() * 0.03, len: 0.68, lean: s * 0.08, sway: (rng() - 0.5) * 0.1, col: rng() < 0.5 ? COL.fish : COL.fishD }); }
  }
  hungFish(b, fish);
}
function netYard(b, N, H) {   // three poles and a rail, two nets hung to dry: a see-through mesh of cords that sags between the poles (S-05)
  const P = loc(N.x, N.z, N.ry), y = H(N.x, N.z);
  for (const u of [-4, 0, 4]) { const [x, z] = P(u, 0); post(b, x, H(x, z) - 0.2, z, y + 2.4, 0.07); }
  { const [x, z] = P(0, 0); box(b, x, y + 2.35, z, 8.4, 0.06, 0.06, COL.wood, N.ry); }
  for (const u0 of [-2, 2]) {
    const sag = (u) => 0.25 * (1 - ((u - u0) / 1.9) ** 2), lo = y + 0.35;
    const list = [], at = (u, v, hgt) => { const [x, z] = P(u, v); return [x, hgt, z]; };
    for (let k = 0; k <= 16; k++) { const u = u0 - 1.85 + k * 3.7 / 16, v = 0.05 + (k % 2) * 0.03; list.push([at(u, v, lo), at(u, v, y + 2.3 - sag(u) * 0.5), 0.011]); }
    for (let r = 0; r <= 9; r++) { const h0 = y + 0.4 + r * 0.2, d = 0.25 * (r / 9) * 0.5; for (const s of [-1, 1]) list.push([at(u0 + s * 1.85, 0.06, h0), at(u0, 0.06, h0 - d), 0.011]); }   // (each row dips in the middle)
    cords(b, list, [Math.sin(N.ry), 0, Math.cos(N.ry)], COL.net);
    { const [x, z] = P(u0, 0.06); box(b, x, y + 2.28, z, 3.8, 0.06, 0.05, COL.rope, N.ry); }   // the head rope
  }
  for (let i = 0; i < 7; i++) { const [x, z] = P(-3.5 + i * 1.1, 0.12); b.add(S.unitIco, M4(x, y + 0.35 + (i % 2) * 0.1, z, i, i, 0, 0.12, 0.12, 0.12), COL.flag); }   // the floats
}
function tarPot(b, T, H) {
  const y = H(T.x, T.z), P = loc(T.x, T.z, T.ry);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; b.add(S.unitIco, M4(T.x + Math.sin(a) * 0.55, y + 0.1, T.z + Math.cos(a) * 0.55, a, a, 0, 0.22, 0.2, 0.22), COL.stoneD); }
  box(b, T.x, y + 0.08, T.z, 0.7, 0.1, 0.7, COL.ember, 0.3);
  b.add(S.unitCyl, M4(T.x, y + 0.25, T.z, 0, 0, 0, 0.42, 0.55, 0.42), COL.iron);
  for (const [u, v] of [[1.5, 0.4], [1.7, -0.6], [-1.6, 0.2]]) { const [x, z] = P(u, v); b.add(S.unitCyl, M4(x, H(x, z), z, 0, 0, 0, 0.3, 0.85, 0.3), COL.board); }   // barrels of tar
}
function cairn(b, L, H, rng) {   // the lookout cairn toward the mouth and a bench beside it
  const y = H(L.x, L.z);
  for (let i = 0; i < 14; i++) { const k = i / 14, r = 0.9 * (1 - k * 0.8); b.add(S.unitIco, M4(L.x + (rng() - 0.5) * r, y + k * 2.2 + 0.2, L.z + (rng() - 0.5) * r, rng() * 3, rng() * 3, 0, 0.5 - k * 0.25, 0.32, 0.45 - k * 0.2), rng() < 0.5 ? COL.stone : COL.stoneD); }
  const P = loc(L.x, L.z, L.ry); const [x, z] = P(1.8, -1.2); box(b, x, H(x, z) + 0.45, z, 1.8, 0.1, 0.4, COL.wood, L.ry);
  for (const u of [-0.7, 0.7]) { const [px, pz] = P(1.8 + u, -1.2); box(b, px, H(px, pz) + 0.2, pz, 0.12, 0.45, 0.35, COL.woodD, L.ry); }
}
/**
 * The fish quay stall (S-07): flagstones, four posts, a striped awning of oiled wool pitched toward the water, a plank counter with fish
 * boxes on it, a bucket of sand eels and a tray of spoons, cod hung under the awning's front, a board with a painted fish, barrels,
 * a crate and a sack behind, a lantern on the corner post. It faces the water (+v); the keeper stands behind the counter.
 */
function stall(b, T, H, rng) {
  const P = loc(T.x, T.z, T.ry), y = H(T.x, T.z), at = (u, v) => P(u, v);
  const top = (v) => 2.15 + (0.9 - v) * 0.16;   // the awning's underside: low at the front, high at the back
  for (const [u, v] of STALL.posts) { const [x, z] = at(u, v); post(b, x, y - 0.2, z, y + top(v) + 0.05, 0.07, COL.woodD); }
  for (const v of [STALL.posts[0][1], STALL.posts[2][1]]) { const [x, z] = at(0, v); box(b, x, y + top(v), z, 3.7, 0.1, 0.1, COL.wood, T.ry); }   // the beams
  // the awning, in stripes, and its valance at the front
  const v0 = -2.3, v1 = 1.0, L = Math.hypot(v1 - v0, top(v0) - top(v1)), ang = Math.atan2(top(v0) - top(v1), v1 - v0);
  for (let i = 0; i < 8; i++) {
    const u = -1.9 + (i + 0.5) * 3.8 / 8, [x, z] = at(u, (v0 + v1) / 2), c = i % 2 ? COL.canvas : COL.ochre;
    box(b, x, y + (top(v0) + top(v1)) / 2 + 0.1, z, 3.8 / 8 + 0.005, 0.04, L, c, T.ry, -ang);
    const [fx, fz] = at(u, v1); box(b, fx, y + top(v1) - 0.05, fz, 3.8 / 8 + 0.005, 0.26, 0.03, c, T.ry);
  }
  // the counter: planked front, a top with fish boxes, the bucket of sand eels, the tray of spoons
  { const [x, z] = at(0, STALL.counterV); box(b, x, y + 0.47, z, STALL.counterW, 0.86, 0.56, COL.wood, T.ry, 0, 0, { jitter: 0.08 }); box(b, x, y + 0.93, z, STALL.counterW + 0.12, 0.07, 0.66, COL.woodL, T.ry); }
  for (let i = 0; i < 4; i++) {
    const u = -1.15 + i * 0.62, [x, z] = at(u, STALL.counterV + 0.05);
    if (i === 2) {   // the bait: a wooden bucket of sand eels
      b.add(S.unitCyl, M4(x, y + 0.96, z, 0, 0, 0, 0.2, 0.3, 0.2), COL.woodD);
      for (let k = 0; k < 6; k++) box(b, x + (rng() - 0.5) * 0.2, y + 1.27, z + (rng() - 0.5) * 0.2, 0.025, 0.04, 0.22, COL.silver, T.ry + rng() * 3);
      continue;
    }
    if (i === 3) {   // the spoons on a dark cloth: bright metal, in two rows
      box(b, x, y + 0.975, z, 0.5, 0.02, 0.36, COL.board, T.ry);
      for (let k = 0; k < 6; k++) { const [sx, sz] = at(u - 0.17 + (k % 3) * 0.17, STALL.counterV + (k < 3 ? -0.04 : 0.14)); box(b, sx, y + 0.995, sz, 0.05, 0.015, 0.13, COL.silver, T.ry + 0.3); }
      continue;
    }
    box(b, x, y + 1.02, z, 0.52, 0.14, 0.44, COL.woodL, T.ry);
    for (let k = 0; k < 3; k++) box(b, x + (rng() - 0.5) * 0.25, y + 1.1, z + (rng() - 0.5) * 0.18, 0.38, 0.06, 0.1, rng() < 0.5 ? COL.fish : COL.silver, T.ry + (rng() - 0.5) * 0.5);
  }
  // under the awning's front: stockfish in pairs and two spoons on lines, catching the light
  for (let k = 0; k < 7; k++) { const u = -1.5 + k * 0.5, [x, z] = at(u, 0.55); box(b, x, y + top(0.55) - 0.45, z, 0.14, 0.62, 0.05, k % 2 ? COL.fish : COL.fishD, T.ry, 0, (rng() - 0.5) * 0.2, { jitter: 0.12 }); }
  { const [x, z] = at(0, 0.55); box(b, x, y + top(0.55) - 0.1, z, 3.4, 0.04, 0.04, COL.woodD, T.ry); }
  for (const u of [1.35, 1.55]) { const [x, z] = at(u, 0.75); box(b, x, y + top(0.75) - 0.32, z, 0.01, 0.5, 0.01, COL.rope, T.ry); box(b, x, y + top(0.75) - 0.62, z, 0.06, 0.14, 0.02, COL.silver, T.ry + 0.6); }
  // a scale hung from the back beam
  { const [x, z] = at(-0.9, -1.0); box(b, x, y + top(-1) - 0.3, z, 0.02, 0.5, 0.02, COL.iron, T.ry); box(b, x, y + top(-1) - 0.6, z, 0.36, 0.03, 0.36, COL.iron, T.ry); }
  // the board: dark, a pale fish painted on it, on a post beside the stall
  { const [px, pz] = at(-2.45, 0.6); post(b, px, y - 0.2, pz, y + 2.0, 0.06, COL.woodD); const [x, z] = at(-2.45, 0.66); box(b, x, y + 1.7, z, 0.9, 0.5, 0.05, COL.board, T.ry);
    const [fx, fz] = at(-2.45, 0.7); box(b, fx, y + 1.7, fz, 0.5, 0.16, 0.02, COL.birch, T.ry); const [tx, tz] = at(-2.15, 0.7); box(b, tx, y + 1.7, tz, 0.12, 0.2, 0.02, COL.birch, T.ry, 0, 0.5); }
  // behind: barrels of salt and tar, a crate, a sack of wool
  for (const [u, v, r] of STALL.barrels) { const [x, z] = at(u, v); b.add(S.unitCyl, M4(x, y, z, 0, 0, 0, r * 0.85, 0.9, r * 0.85), COL.wood); b.add(S.unitCyl5, M4(x, y + 0.9, z, 0, 0, 0, r * 0.86, 0.04, r * 0.86), COL.iron); }
  { const [x, z] = at(0.2, -2.75); box(b, x, y + 0.25, z, 0.6, 0.5, 0.5, COL.woodL, T.ry + 0.2, 0, 0, { jitter: 0.15 }); b.add(S.unitIco, M4(x + 0.05, y + 0.68, z, 0.4, 0.2, 0, 0.32, 0.26, 0.3), COL.pale); }
  // the lantern on the front right post (the lights draw its flame)
  { const [x, z] = at(STALL.posts[1][0] - 0.25, STALL.posts[1][1] + 0.05); lanternBody(b, x, y + 1.95, z); }
}
/** A lantern: iron cap and base, four dark frames round the glass (its flame is the lights' bulb). */
function lanternBody(b, x, y, z) {
  box(b, x, y + 0.2, z, 0.24, 0.05, 0.24, COL.iron); box(b, x, y - 0.19, z, 0.2, 0.04, 0.2, COL.iron);
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(b, x + u * 0.09, y, z + v * 0.09, 0.025, 0.36, 0.025, COL.iron);
  box(b, x, y, z, 0.15, 0.3, 0.15, COL.lamp);
  box(b, x, y + 0.3, z, 0.03, 0.18, 0.03, COL.iron);
}
/** A lantern on a post (the quay, the shed): an iron pole, a bracket, the lantern. */
function lanternPost(b, x, y, z, ry) {
  post(b, x, y - 0.2, z, y + 3.0, 0.07, COL.iron);
  const fx = Math.sin(ry) * 0.35, fz = Math.cos(ry) * 0.35; box(b, x + fx / 2, y + 2.95, z + fz / 2, 0.04, 0.04, 0.4, COL.iron, ry);
  lanternBody(b, x + fx, y + 2.5, z + fz);
}
/** The derrick on the quay's head: a mast, a jib along the quay, a rope and a basket on its hook. */
function derrick(b, D, Qy) {
  const fx = Math.sin(D.ry), fz = Math.cos(D.ry);
  post(b, D.x, Qy - 0.1, D.z, Qy + 4.65, 0.12, COL.woodD);
  box(b, D.x, Qy + 0.3, D.z, 0.7, 0.6, 0.7, COL.stoneD);
  const ex = D.x - fx * 3.2, ez = D.z - fz * 3.2, L = Math.hypot(3.2, 2.2);
  box(b, (D.x + ex) / 2, Qy + 1.2 + 1.1, (D.z + ez) / 2, 0.12, 0.12, L, COL.wood, D.ry, Math.atan2(2.2, 3.2));
  box(b, (D.x + ex) / 2, Qy + 4.0, (D.z + ez) / 2, 0.03, 0.03, Math.hypot(3.2, 1.2), COL.rope, D.ry, -Math.atan2(1.2, 3.2));   // the topping lift
  box(b, ex, Qy + 2.4, ez, 0.03, 1.6, 0.03, COL.rope);
  box(b, ex, Qy + 1.45, ez, 0.5, 0.36, 0.5, COL.woodL, D.ry + 0.3, 0, 0, { jitter: 0.15 });
  { const wx = D.x + Math.cos(D.ry) * 0.3, wz = D.z - Math.sin(D.ry) * 0.3; b.add(S.unitCyl, M4(wx, Qy + 0.9, wz, 0, 0, Math.PI / 2, 0.16, 0.4, 0.16), COL.iron); }   // the winch drum
}
/** Waterfront gear: a stack of fish boxes, a group of barrels, a hand cart, a gutting table with its tub. */
function gear(b, G, H, rng) {
  const P = loc(G.x, G.z, G.ry), y = H(G.x, G.z);
  if (G.kind === 'boxes') for (let i = 0; i < 7; i++) { const [x, z] = P((i % 3) * 0.62 - 0.6, Math.floor(i / 3) % 2 ? 0.35 : -0.2); box(b, x, y + 0.17 + Math.floor(i / 6) * 0.32 + (i > 5 ? 0 : 0), z, 0.58, 0.3, 0.42, rng() < 0.5 ? COL.woodL : COL.wood, G.ry + (rng() - 0.5) * 0.1, 0, 0, { jitter: 0.12 }); }
  else if (G.kind === 'barrels') for (const [u, v, hgt] of [[-0.4, 0, 0], [0.38, 0.15, 0], [0, -0.45, 0], [0, 0, 0.92]]) { const [x, z] = P(u, v); b.add(S.unitCyl, M4(x, y + hgt, z, 0, 0, 0, 0.32, 0.88, 0.32), COL.woodD); b.add(S.unitCyl5, M4(x, y + hgt + 0.6, z, 0, 0, 0, 0.33, 0.04, 0.33), COL.iron); }
  else if (G.kind === 'cart') {
    box(b, G.x, y + 0.62, G.z, 0.95, 0.32, 1.5, COL.wood, G.ry + 0.3, 0.08, 0, { jitter: 0.1 });
    for (const s of [-1, 1]) { const [x, z] = loc(G.x, G.z, G.ry + 0.3)(s * 0.56, 0.2); b.add(S.unitCyl, M4(x, y + 0.42, z, 0, G.ry + 0.3, Math.PI / 2, 0.42, 0.08, 0.42), COL.woodD); }
    for (const s of [-1, 1]) { const [x, z] = loc(G.x, G.z, G.ry + 0.3)(s * 0.35, -1.25); box(b, x, y + 0.5, z, 0.06, 0.06, 1.1, COL.woodD, G.ry + 0.3, -0.25); }
    for (let i = 0; i < 2; i++) box(b, G.x, y + 0.92 + i * 0.28, G.z, 0.55, 0.26, 0.4, COL.woodL, G.ry + 0.3 + i * 0.4);
  } else if (G.kind === 'table') {
    box(b, G.x, y + 0.88, G.z, 2.2, 0.08, 0.8, COL.woodL, G.ry, 0, 0, { jitter: 0.1 });
    for (const [u, v] of [[-0.95, -0.3], [0.95, -0.3], [-0.95, 0.3], [0.95, 0.3]]) { const [x, z] = P(u, v); box(b, x, y + 0.44, z, 0.08, 0.88, 0.08, COL.woodD, G.ry); }
    for (let k = 0; k < 4; k++) { const [x, z] = P(-0.7 + k * 0.42, 0.05); box(b, x, y + 0.95, z, 0.14, 0.05, 0.5, k % 2 ? COL.fish : COL.fishD, G.ry + 0.1 * k); }
    { const [x, z] = P(0, 0.85); b.add(S.unitCyl, M4(x, y, z, 0, 0, 0, 0.36, 0.5, 0.36), COL.woodD); }
  }
}
const floorOf = (o, H) => { const P = loc(o.x, o.z, o.ry); let m = -1e9; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const [x, z] = P(u * o.w / 2, v * o.dp / 2); m = Math.max(m, H(x, z)); } return m + 0.35; };
export { floorOf };

let LAST_H = null;   // { plan, H }: the ground the town was last built on (dressTown), for its lights
/** The island build's hook (fjordland.js build): Ravenhithe into K (a shore.js beginIsland record). Yields through K.pace. */
/** The rough grazing behind the town: from the last gardens and hay racks to the wall's foot, and out along the shelf past both ends of the street. */
const GRAZE = { from: 116, to: 226, ends: 124, along: 268, tufts: 250, stones: 18 };
const GRASS = [[S.C('#5f6a3c'), S.C('#b3a964')], [S.C('#6e7442'), S.C('#c6b978')], [S.C('#59683f'), S.C('#94985a')]];   // (foot and tip: the kit's tussock and two neighbours)
/** Tussocks in drifts, thicker toward the wall, and stones that have rolled down off it lying near its foot; none on a worn path or in a wall. All in the
 *  town's own mesh (no draw call), low, and nothing that stops a walker. */
function* graze(b, plan, H, seed, tick) {
  const rnd = mulberry(seed), g = GRAZE, col = new THREE.Color(), geo = new THREE.BufferGeometry(), segs = [], at = [];
  const solid = [...plan.boxes.map((q) => ({ x: q.x, z: q.z, r: Math.hypot(q.hw, q.hd) + 0.8 })), ...plan.obstacles.map((o) => ({ x: o.x, z: o.z, r: o.r + 0.8 }))];
  for (const p of plan.paths) for (let i = 1; i < p.pts.length; i++) segs.push([p.pts[i - 1], p.pts[i], p.w / 2 + 0.7]);
  let tufts = 0, stones = 0;
  for (let i = 0; i < 5000 && (tufts < g.tufts || stones < g.stones); i++) {
    if ((i & 15) === 15) yield* tick();
    const ds = (rnd() * 2 - 1) * g.along, c = Math.abs(ds) > g.ends ? 20 + rnd() * (g.to - 20) : g.from + rnd() * (g.to - g.from), { x, z } = plan.pt(ds, c), kind = rnd(), up = (c - g.from) / (g.to - g.from);
    if (rnd() > Math.max(0, Math.min(1, (N((x - OX) * 0.028 + 4.1, (z - OZ) * 0.028 - 2.3) + 0.05) * 2.2)) * (0.4 + 0.6 * Math.max(0, up))) continue;
    if (solid.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < o.r * o.r) || segs.some(([p, q, w]) => segD(x, z, p, q) < w)) continue;
    const y = H(x, z); if (y == null) continue;
    if (up > 0.62 && kind < 0.35 && stones < g.stones) {
      const r = 0.22 + rnd() * rnd() * 0.5; stones++; at.push({ x, z, stone: true });
      b.add(S.unitIco, S.mat(x, y + r * 0.15, z, rnd() * 0.6, rnd() * 6.3, rnd() * 0.6, r * 1.25, r * 0.7, r), col.set('#7b7f84').multiplyScalar(0.8 + rnd() * 0.25).clone()); continue;
    }
    if (tufts >= g.tufts) continue;
    tufts++; at.push({ x, z });
    const [c0, c1] = GRASS[(rnd() * 3) | 0], h = 0.42 + rnd() * 0.42, v = [], n = 6, a0 = rnd() * 6.3;
    for (let k = 0; k < n; k++) {   // blades that lean out all round from one foot, no two alike
      const a = a0 + (k + rnd() * 0.7) * 6.283 / n, s = Math.sin(a), q = Math.cos(a), w = 0.075 + rnd() * 0.04, o = 0.04 + rnd() * 0.08, l = h * (0.7 + rnd() * 0.5), out = o + l * (0.35 + rnd() * 0.4);
      v.push(x + s * o + q * w, y - 0.05, z + q * o - s * w, x + s * o - q * w, y - 0.05, z + q * o + s * w, x + s * out, y + l, z + q * out);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); b.add(geo, null, (p, k) => (k === 2 ? c1 : c0), { double: true });
  }
  geo.dispose(); return at;
}

const SKIN_AT = 330;   // m from the middle of the town
// a Builder's geometry (S.Builder geometry(): flat normals, no sway), made in slices
function* skinGeo(b, tick) {
  const n = b.pos.length, pos = new Float32Array(n), col = new Float32Array(n), nor = new Float32Array(n);
  for (let i = 0; i < n; i += 9) {
    if (i && i % 27000 === 0) yield* tick();
    for (let j = i; j < i + 9; j++) { pos[j] = b.pos[j]; col[j] = b.col[j]; }
    const ax = pos[i], ay = pos[i + 1], az = pos[i + 2], ux = pos[i + 3] - ax, uy = pos[i + 4] - ay, uz = pos[i + 5] - az, vx = pos[i + 6] - ax, vy = pos[i + 7] - ay, vz = pos[i + 8] - az;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
    for (let j = i; j < i + 9; j += 3) { nor[j] = x / l; nor[j + 1] = y / l; nor[j + 2] = z / l; }
  }
  const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', pos], ['color', col], ['normal', nor]]) g.setAttribute(k, new THREE.BufferAttribute(a, 3));
  yield* tick(); g.computeBoundingSphere(); return g;
}
export function* dressTown(K, I) {
  const plan = townPlan(I); if (!plan) return null;
  const H = K.H, b = K.builder, pace = K.pace, rng = mulberry((I.seed || 1) * 271 + 5);
  const late = b.late = [], one = function* () { if (pace.due()) { yield 'town'; pace.resume(); } };
  const tick = function* () { yield* one(); while (late.length) { const r = late.shift()(); if (r && r.next) while (!r.next().done) yield* one(); yield* one(); } };
  const skin = b.skin = new S.Builder(19);   // the boards, stones and turf (timber.js): a mesh of their own, drawn only within SKIN_AT of the town, so nothing is paid for them out on the fjord
  LAST_H = { plan, H };   // the lights (installTown) stand on the same ground
  // the worn ground first: the paths, the yard in front of the hall, the flagstones at the quay's root round the stall
  for (const p of plan.paths) { path(b, p.pts, p.w, H, p.look); yield* tick(); }
  for (const [c, ry, hu, hv] of FLAGS(plan)) flags(b, c.x, c.z, ry, hu, hv, H, rng);
  yield* tick();
  for (const h of plan.houses) { house(b, h, H); yield* tick(); }
  hall(b, plan.hall, H); yield* tick();
  smokehouse(b, plan.smokehouse, H); yield* tick(); shed(b, plan.shed, H); yield* tick();
  quay(b, plan.quay, H, rng); yield* tick();
  for (const R of plan.racks) { rack(b, R, H); yield* tick(); }
  netYard(b, plan.nets, H); tarPot(b, plan.tar, H); cairn(b, plan.lookout, H, rng); yield* tick(); stall(b, plan.stall, H, rng); yield* tick();
  for (const o of plan.sheds) { outhouse(b, o, H); yield* tick(); }
  for (const N of plan.nausts) { const g = naust(b, N, H); while (!g.next().done) yield* tick(); yield* tick(); }
  yield* tick();
  for (const G of plan.gardens) { garden(b, G, H); yield* tick(); }
  for (const W of plan.woodpiles) woodpile(b, W, H);
  yield* tick();
  for (const G of plan.gear) gear(b, G, H, rng);
  derrick(b, plan.derrick, plan.quay.y);
  for (const L of plan.lanterns) if (L.post) lanternPost(b, L.x, L.on === 'quay' ? plan.quay.y : H(L.x, L.z), L.z, L.yaw); else if (L.on === 'wall') lanternBody(b, L.x, floorOf(plan.hall, H) - 0.25 + L.h, L.z);
  yield* tick();
  yield* dressStreet(b, plan, H, rng, tick);   // the street's walls, drain and slabs, the green, the drying frame, the boats, what stands by the houses
  K.anchors.graze = yield* graze(b, plan, H, (I.seed || 1) * 1471 + 19, tick);
  // the walk, the walls, the posts, the quay as a dock (docking.js shoreDockSpec reads the berth)
  const Q = plan.quay;
  K.walk.push(...plan.walk, ...hallWalk(plan.hall, H), ...plan.houses.filter((h) => ROOMED[h.id]).flatMap((h) => roomWalk(h, H))); (K.anchors.paves ||= []).push(pavedOver(plan)); K.boxes.push(...plan.boxes, ...plan.stallBoxes); K.obstacles.push(...plan.obstacles, ...plan.stallObstacles);
  K.docks.push({ x: Q.end.x - Q.dx * Q.head / 2, z: Q.end.z - Q.dz * Q.head / 2, y: Q.y, heading: Q.ry, berth: { x0: Q.root.x, z0: Q.root.z, dx: Q.dx, dz: Q.dz, len: Q.len, w: Q.w, head: Q.head, headW: Q.w, y: Q.y - 0.06 } });
  K.anchors.ravenhithe = { centre: plan.centre, quay: { ...Q.end }, hall: { x: plan.hall.x, z: plan.hall.z }, shed: { ...plan.shed.door }, stall: { ...plan.stall } };
  if (K.group) {   // the rooms, their light baked in slices; the furniture stands in the way as the walls do
    const over = () => pace.due(), it = roomsSteps(roomList(plan, { floorOf, H, windowsOf: houseWindows, wallOf }), over); let r; while (!(r = it.next()).done) { yield 'town'; pace.resume(); }
    const rooms = r.value; for (const q of rooms.rooms) { K.boxes.push(...q.solid.slice(q.walls)); K.obstacles.push(...q.round.map((o) => ({ ...o, room: q.key }))); }
    K.group.add(rooms.group); const doors = createDoors(rooms, plan); LAST_H.rooms = rooms; LAST_H.doors = doors; const own = LAST_H; K.disposers.push(() => { own.rooms = own.doors = null; rooms.dispose(); }); yield* tick();
  }
  yield* tick(); b.skin = b.late = null;
  if (K.group && skin.tris) {
    const m = new THREE.Mesh(yield* skinGeo(skin, one), S.mats().solid); m.name = 'ravenhithe-boards'; m.receiveShadow = true; m.updateMatrix(); m.matrixAutoUpdate = false; m.visible = false; K.group.add(m); yield 'town';
    K.updaters.push((dt, t, f) => { m.visible = Math.hypot(f.x - plan.centre.x, f.z - plan.centre.z) < SKIN_AT; });
  }
  K.landmarks.push({ name: 'Ravenhithe', x: plan.centre.x, y: H(plan.centre.x, plan.centre.z), z: plan.centre.z });
  yield 'town';
  return plan;
}

/**
 * What glows and smokes in Ravenhithe (S-03), for lights.js createLights: every house's and the hall's window panes (as windows() draws
 * them), the lanterns (quay, hall door, shed, stall) with the ground under each, a far point per lit front, the hall's hearth and lamps,
 * and the chimneys, the hall's smoke hole and the smokehouse vent. H: the ground (the island's own height, or world.groundAt).
 */
export function lightSpec(plan, H) {
  const owners = [], windows = [], lamps = [], far = [], smoke = [];
  const seedOf = (id) => { let k = 7; for (const ch of id) k = (k * 733 + ch.charCodeAt(0) * 421) % 9973; return (k % 100) / 100; };   // (spread over 0..1: neighbours go to bed at different hours)
  const glassAt = (P, ry, [u, v, off, wy = 1.35], floor, owner) => {
    const [gx, gz] = P(u * 1.004, v * 1.006), yaw = ry + off;
    windows.push({ x: gx + Math.sin(yaw) * 0.064, y: floor + wy, z: gz + Math.cos(yaw) * 0.064, yaw, w: 0.7, h: 0.8, owner });
  };
  for (const h of plan.houses) {
    const o = owners.push({ kind: 'house', id: h.id, seed: seedOf(h.id) }) - 1, P = loc(h.x, h.z, h.ry), floor = floorOf(h, H);
    for (const w of houseWindows(h)) glassAt(P, h.ry, w, floor, o);
    const [fx, fz] = P(0, h.dp / 2 + 0.4); far.push({ x: fx, y: floor + (h.kind === 'two' ? 3.5 : 1.5 + h.lift), z: fz, size: h.kind === 'long' ? 3.6 : 2.8, owner: o, near: 0 });
    const c = chimneyOf(h), [cx, cz] = P(c.u, c.v); smoke.push({ x: cx, y: floor + c.top + 0.1, z: cz, k: seedOf(h.id + 's') < 0.7 ? 1 : 0.4 });
  }
  const L = plan.hall, HP = loc(L.x, L.z, L.ry), hl = hallLights(L, H), hallO = owners.push({ kind: 'hall', id: 'hall', seed: 0 }) - 1;
  for (const u of [-6, -3.4, 3.4, 6]) glassAt(HP, L.ry, [u, L.dp / 2 + 0.05, 0], hl.floor, hallO);
  for (const u of [-4.7, 4.7]) { const [x, z] = HP(u, L.dp / 2 + 0.4); far.push({ x, y: hl.floor + 1.4, z, size: 4.2, owner: hallO, near: 0 }); }
  { const [x, z] = HP(0, L.dp / 2 + 0.4); far.push({ x, y: hl.floor + 1.2, z, size: 2.6, owner: hallO, near: 0, col: [1.0, 0.5, 0.2] }); }   // the fire through the open door
  for (const u of HALL.high) { const [x, z] = HP(u, HALL.in + 0.125); windows.push({ x, y: hl.floor + 3 + HALL.high0, z, yaw: L.ry, w: 0.58, h: 0.5, owner: hallO }); }   // the row of small panes under its upper roof
  { const [x, z] = HP(0, HALL.in + 0.5); far.push({ x, y: hl.floor + 3 + HALL.high0, z, size: 5.2, owner: hallO, near: 0 }); }
  const lampO = owners.push({ kind: 'lamp', id: 'lamps', seed: 0 }) - 1;
  for (const Ln of plan.lanterns) {
    let x = Ln.x, y, z = Ln.z, flat = null;
    let clip = null, within = null;
    if (Ln.post) { const base = Ln.on === 'quay' ? plan.quay.y : H(Ln.x, Ln.z); x += Math.sin(Ln.yaw) * 0.35; z += Math.cos(Ln.yaw) * 0.35; y = base + 2.5; if (Ln.on === 'quay') flat = plan.quay.y; }
    else if (Ln.on === 'wall') y = hl.floor + Ln.h;
    else y = H(Ln.x, Ln.z) + Ln.h;
    if (Ln.on === 'quay') {   // its pool stays on the quay's top: the root's full width short of the stairs, the head's middle between them
      const Q = plan.quay, S = LAYOUT.stairs, QP = loc(Q.root.x, Q.root.z, Q.ry), head = Math.hypot(Ln.x - Q.root.x, Ln.z - Q.root.z) > Q.len / 2;
      const [a0, a1, hw] = head ? [S.a0, Q.len, Q.w / 2 - S.cut] : [0, S.a0, Q.w / 2], [cx, cz] = QP(0, (a0 + a1) / 2);
      clip = { x: cx, z: cz, ry: Q.ry, hw: hw - 0.05, hd: (a1 - a0) / 2 - 0.05 };
    }
    if (Ln.on === 'shed' || (Ln.post && !Ln.on)) {   // one hangs inside the boat shed, one stands by its long wall: neither one's pool goes through the boards
      const D = plan.shed, Q = loc(D.x, D.z, D.ry), inn = Ln.on === 'shed', [cx, cz] = inn ? Q(0, 2) : Q(D.w / 2 + 10.2, 0); within = { x: cx, z: cz, ry: D.ry, hw: inn ? D.w / 2 - 0.15 : 10, hd: inn ? D.dp / 2 + 1.9 : 24 };
    }
    lamps.push({ x, y, z, owner: lampO, flat, clip, within, r: Ln.on === 'wall' ? 3.6 : Ln.on === 'street' ? 5.2 : 4.2, k: Ln.k ?? (Ln.on === 'shed' ? 0.2 : 0.75), ...(Ln.on === 'shed' ? { reach: 11, pull: 0.3 } : {}) });   // (the boat shed's lamp lights the hull and the walls round it: a wider reach, a fainter pool, and it keeps the slot while somebody stands in the shed; the post outside its wall is fainter too, for its pool came through the wall)
    if (Ln.on !== 'wall') far.push({ x, y, z, size: 2.4, owner: lampO, near: 0, col: [0.95, 0.62, 0.3] });   // and from out on the water, all night: the street as a row of lights
  }
  // the boat shed (24 Dec: near black at night): its four small windows while there is work inside, and the lantern by its corner and the street's on its tarred walls
  const D = plan.shed, SP = loc(D.x, D.z, D.ry), sf = floorOf(D, H) - 0.4, shedO = owners.push({ kind: 'shed', id: 'shed', seed: 0 }) - 1, n0 = windows.length;
  for (const s of [-1, 1]) for (const v of [-3.1, 3.2]) glassAt(SP, D.ry, [s * (D.w / 2 + 0.12), v, s * Math.PI / 2, 2.0], sf, shedO);
  const panes = windows.splice(n0), by = lamps.filter((l, i) => plan.lanterns[i].post && Math.hypot(l.x - D.x, l.z - D.z) < 34).map((l, i) => ({ x: l.x, y: l.y, z: l.z, ...(Math.hypot(l.x - D.x, l.z - D.z) < 12 ? { reach: 11, k: 1 } : { reach: 21, k: 0.55 }) }));
  const side = (u0, v0, u1, v1, nu, nv) => { const [x0, z0] = SP(u0, v0), [x1, z1] = SP(u1, v1), [ox, oz] = SP(0, 0), [px, pz] = SP(nu, nv); return { x0, z0, x1, z1, y0: sf + 0.1, y1: sf + 3.5, nx: px - ox, nz: pz - oz, off: 0.2, lamps: by }; }, hw = D.w / 2, hd = D.dp / 2;
  const walls = [side(hw, -hd, hw, hd, 1, 0), side(-hw, -hd, -hw, hd, -1, 0), side(-hw, -hd, hw, -hd, 0, -1)];
  for (const p of hl.lamps) lamps.push({ x: p.x, y: p.y, z: p.z, owner: hallO, flat: hl.floor + 0.1, r: 3.4, k: 0.06 });   // the hall's own lamps
  smoke.push({ x: L.x, y: hl.smokeY, z: L.z, k: 1.3, size: 1.3 });
  { const Sm = plan.smokehouse, floor = floorOf(Sm, H) - 0.2; smoke.push({ x: Sm.x, y: floor + 2.1 + 1.65, z: Sm.z, k: 1.6, size: 1.2 }); }
  return { owners, windows, panes, walls, lamps, far, smoke, hearth: { x: L.x, y: hl.hearthY, z: L.z }, centre: { ...plan.centre }, ground: H };
}

/** A cheap far model of the town: house blocks and roofs, the hall, the shed, the quay. A few hundred triangles in mats().solid. */
export function townFar(I, H) {
  const plan = townPlan(I); if (!plan) return null;
  const b = new S.Builder(11);
  const block = (o, wallH, rise, wallCol, roof) => { const f = floorOf(o, H); box(b, o.x, f + wallH / 2 - 0.3, o.z, o.w, wallH + 0.6, o.dp, wallCol, o.ry); b.add(PRISM, M4(o.x, f + wallH, o.z, 0, o.ry, 0, o.w + 0.6, rise, o.dp + 0.8), roof); };
  for (const h of plan.houses) {   // each kind as drawn near (S-05): a gable end to the water is the same block turned under its roof
    const wallH = wallOf(h), rise = riseOf(h), wallCol = PAINT[h.paint][0], low = h.kind === 'two' ? 2.3 : h.lift;
    if (low) { const f = floorOf(h, H); box(b, h.x, f + low / 2 - 0.3, h.z, h.w + 0.24, low + 0.6, h.dp + 0.24, COL.stone, h.ry); }   // the stone storey under it
    if (h.kind === 'gable') { const f = floorOf(h, H); box(b, h.x, f + wallH / 2 - 0.3, h.z, h.w, wallH + 0.6, h.dp, wallCol, h.ry); b.add(PRISM, M4(h.x, f + wallH, h.z, 0, h.ry + Math.PI / 2, 0, h.dp + 0.6, rise, h.w + 0.8), ROOF[h.roof][0]); }
    else block(h, wallH, rise, wallCol, ROOF[h.roof][0]);
  }
  for (const o of plan.sheds) block(o, 1.75, 1.15, COL.tar, COL.turf);
  for (const N of plan.nausts) block({ ...N, ry: N.ry + Math.PI / 2, w: N.dp, dp: N.w }, 1.2, 1.6, COL.stoneD, COL.turf);
  { const L = plan.hall, y = floorOf(L, H) - 0.25 + 3, K = HALL;   // the hall in its steps, its turret and spire; the mast before it; the tall drying frame
    box(b, L.x, y - 1.7, L.z, L.w, 3.6, L.dp, COL.tar, L.ry); b.add(TRAP, M4(L.x, y, L.z, 0, L.ry, 0, L.w + 0.4, K.aisle + 0.1, L.dp + 1), COL.turf);
    box(b, L.x, y + (K.aisle + K.nave) / 2, L.z, L.w - 1.4, K.nave - K.aisle, K.in * 2, COL.tar, L.ry); b.add(PRISM, M4(L.x, y + K.nave - 0.4, L.z, 0, L.ry, 0, L.w - 0.8, K.ridge - K.nave + 0.5, K.in * 2 + 0.9), COL.shingle);
    box(b, L.x, y + K.louvre - 0.3, L.z, 1.6, 1.8, 1.6, COL.tarD, L.ry); b.add(PYR, M4(L.x, y + K.louvre + 0.5, L.z, 0, L.ry, 0, 2.3, K.spire - K.louvre - 0.5, 2.3), COL.shingle);
    const M = plan.mast, my = H(M.x, M.z); box(b, M.x, my + M.h / 2, M.z, 0.24, M.h, 0.24, COL.pale, M.ry);
    const J = plan.hjell; b.add(PRISM, M4(J.x, H(J.x, J.z) + 1.1, J.z, 0, J.ry, 0, J.len, J.h - 1.1, J.half * 1.7), S.C('#8a8670')); }
  block(plan.smokehouse, 2.1, 1.3, COL.tar, COL.turf);
  block({ ...plan.shed, ry: plan.shed.ry + Math.PI / 2, w: plan.shed.dp, dp: plan.shed.w }, 3.6, 2.6, COL.tar, COL.slate);
  const Q = plan.quay; box(b, Q.mid.x, Q.y - 2, Q.mid.z, Q.w, 4, Q.len, COL.stone, Q.ry);
  for (const R of plan.racks) box(b, R.x, H(R.x, R.z) + 1.3, R.z, R.len, 2.4, 0.5, COL.fishD, R.ry);
  const mesh = new THREE.Mesh(b.geometry(), S.mats().solid); mesh.name = 'far-ravenhithe'; mesh.castShadow = false; mesh.receiveShadow = false;
  return mesh;
}

/** Warm items for the package's warm list (fjordland.js warm): one townsperson's rig, built in the warmer's two items (boatkit.js kitWarm). */
export function townWarm() { const P = PEOPLE[0]; return kitWarm({ rigs: [{ ...P.look, age: P.age, kit: false }] }); }

// ---------------------------------------------------------------------------------------------------------------------------------
// the people's days (pure)
// ---------------------------------------------------------------------------------------------------------------------------------
const wrapH = (h) => ((h % 24) + 24) % 24;
/** The spot a person takes at a place: places several people share are spread round a ring, by the person's index. */
function spotOf(plan, P, at, idx) {
  const id = at === 'home' ? `home:${P.home}` : at, pl = plan.places[id]; if (!pl) return null;
  if (!pl.spread) return { x: pl.x, z: pl.z, pl };
  const r = pl.spread * (0.55 + 0.45 * ((idx * 7) % 3) / 2);
  if (pl.indoor) {   // round the hearth, on the doorway's side and the ends (never behind the fire from the door, so nobody walks through it)
    const a = -1.75 + ((idx * 0.618 + 0.3) % 1) * 3.5, fx = Math.sin(pl.face), fz = Math.cos(pl.face), x = pl.x + (fx * Math.cos(a) + fz * Math.sin(a)) * r, z = pl.z + (fz * Math.cos(a) - fx * Math.sin(a)) * r;
    return { x, z, pl, face: Math.atan2(pl.x - x, pl.z - z) };
  }
  const a = idx * 2.399 + 0.6;
  return { x: pl.x + Math.sin(a) * r, z: pl.z + Math.cos(a) * r, pl };
}
/** The route between two places: out of the first along its spur to the street, along the street, in along the second's spur. */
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
  out.x = to.x; out.z = to.z; out.yaw = to.face ?? to.pl.face; out.moving = false; out.doing = cur.doing; out.inside = cur.doing === 'inside'; out.place = idb;
  return out;
}

// The days as they are lived (22 December 2026; ../coral/folk-life.js): whereAt's walks and hours, with a spot of one's own at each place
// (the hall's back bench, a place round the hearth, the front of the counter), soup in the hall at noon, and the way in out of a storm.
// whereAt itself stays the plain day.
const BENCH = ['haskel', 'margit', 'sten', 'arne', 'hild', 'liv', 'jorund', 'tove'], HEARTH = ['ragna', 'brenna', 'solveig', 'eskil', 'ulva', 'kettil'];
const BENCH_U = [-0.9, 0.9, -2.1, 2.1, -3.3, 3.3, -4.5, 4.5];
const MEAL = { eskil: [12, 13.75, 'hall', 'listen'], haskel: [11.5, 13.3, 'hall', 'listen'], hild: [12, 13.25, 'hall', 'listen'], liv: [12.4, 13.5, 'hall', 'listen'] };
const SEASIDE = new Set(['quay', 'quayEnd', 'slip', 'lookout']), BY_WATER = new Set(['quay', 'quayEnd', 'slip']);
export function townDays(plan, H = null) {
  if (plan.days && plan.days.H === H) return plan.days;
  const at = (o) => { const P = loc(o.x, o.z, o.ry); return (u, v) => P2(P(u, v)); };
  const L = plan.hall, HP = at(L), TP = at(plan.stall), CP = at(plan.lookout), G = plan.green, top = (x, z, up) => (H ? H(x, z) + up : null);
  const hallTop = H ? floorOf(L, H) - 0.25 + 0.6 : null, lived = Object.create(plan);   // (hall(): the back bench's plank over the floor)
  lived.routeCache = new Map(); lived.places = { ...plan.places, stallFront: { ps: LAYOUT.stall.ds + 3, spur: [TP(2.9, -2.4), TP(2.7, 1.0), TP(0, 1.0)] } };
  { const s = plan.places.stall.ps, a = plan.pathAt(s), b = plan.pathAt(s + 3), dx = TP(1, 0).x - TP(0, 0).x, dz = TP(1, 0).z - TP(0, 0).z; if ((b.x - a.x) * dx + (b.z - a.z) * dz < 0) lived.places.stallFront.spur = [TP(-2.9, -2.4), TP(-2.7, 1.0), TP(0, 1.0)]; }   // the side the street comes in on
  function spot(P, i, id, doing) {
    const pl = plan.places[id];
    if (id === 'hall' && doing !== 'knead' && doing !== 'carry') {
      const k = BENCH.indexOf(P.id);
      if (k >= 0) { const u = BENCH_U[k], s = Math.sign(u), q = HP(u, -3.3), b = HP(u, -4.08); return { ...q, face: L.ry, via: [HP(s * 2.7, 0.2)], seat: { ...b, yaw: L.ry, top: hallTop } }; }
      const j = Math.max(0, HEARTH.indexOf(P.id)), a = (j % 2 ? -1 : 1) * (0.5 + 0.6 * (j >> 1)), q = HP(2.1 * Math.sin(a), 2.1 * Math.cos(a)); return { ...q, face: Math.atan2(L.x - q.x, L.z - q.z) };
    }
    if (id === 'yard' && P.id === 'margit' && G) {   // the old keeper of the hall sits on the green's stone bench, facing the green
      const B = G.benches[0].pts, a = B[2], c = B[3], m = { x: (a.x + c.x) / 2, z: (a.z + c.z) / 2 }, yaw = Math.atan2(G.x - m.x, G.z - m.z), s = Math.sin(yaw), z = Math.cos(yaw);
      return { x: m.x + s * 0.75, z: m.z + z * 0.75, face: yaw, seat: { ...m, yaw, top: top(m.x, m.z, 0.53) } };
    }
    if (id === 'lookout') { const b = CP(1.8, -1.15), q = CP(1.8, -0.45); return { ...q, face: plan.lookout.ry, via: [CP(3.3, -2.4), CP(3.2, -0.6)], seat: { ...b, yaw: plan.lookout.ry, top: top(b.x, b.z, 0.5) } }; }
    if (id === 'stall' && P.id !== KEEPER) return { ...TP(P.id === 'hild' ? -0.6 : 0.5, 0.95), face: plan.stall.ry + Math.PI, place: 'stallFront' };
    if (id.startsWith('home:') && doing !== 'inside') return { x: pl.x, z: pl.z, face: pl.face + Math.PI };   // at their own door of a morning, looking out
    const q = spotOf(plan, P, id === `home:${P.home}` ? 'home' : id, i), more = P.id === 'ulva' && id === 'shed' ? 1.1 : P.id === 'kettil' && id === 'quay' ? 0.9 : 0, f = plan.faceAt(0);
    return { x: q.x + Math.sin(f) * more, z: q.z + Math.cos(f) * more, face: q.face ?? q.pl.face };
  }
  const shelters = (P) => P.id === KEEPER ? [['stall', 'mend', 1]] : [['home', 'inside', 1], ['hall', 'listen', LIFE.hall]];   // (the stall keeper waits under the stall's own roof: trade-ui.js shuts the panel 14 m from the stall, so trading goes on)
  const days = createDays({ people: PEOPLE, days: PEOPLE.map((P) => withMeal(P.day, MEAL[P.id])), spot, route: (a, b) => routeBetween(lived, a, b), shelters, seaside: SEASIDE });
  days.H = H; Object.defineProperty(plan, 'days', { value: days, enumerable: false, configurable: true }); return days;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// the region system: the people
// ---------------------------------------------------------------------------------------------------------------------------------
// what each act is called on the folk-acts.js villager job list (JOB_ACT): a job whose act is the one we want
const ACT_JOB = { mend: 'netmender', coil: 'ropemaker', saw: 'boatwright', hoe: 'gardener', haul: 'landingkeeper', gut: 'smokehousekeeper',
  knead: 'cook', watch: 'lookout', carry: 'waterkeeper', hammer: 'cooper' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BUBBLE_CSS = `.twnb{position:fixed;left:0;top:0;z-index:21;pointer-events:none;max-width:230px;padding:6px 10px;border-radius:10px;background:rgba(14,24,32,.84);color:#eef4f8;
  font:12.5px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;opacity:0;transition:opacity .35s;will-change:transform;visibility:hidden}
.twnb.on{opacity:1;visibility:visible}.twnb b{display:block;color:#ffd27a;font-size:11px;font-weight:600;margin-bottom:1px}`;
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The town system (systems.js installs it with the loader's ctx). Everything in ctx is optional: with none (a test, a page without a
 * scene) it only answers where people are.
 *   update(dt)  hide(on)  dispose()
 *   people      [{ id, name, x, z, built, visible, inside, doing, moving }]   (tests)
 *   talk(id)    talk to a person now (what E does near them); returns the line said; a teacher (people.js teach) also calls cooking.teach(id)
 *   bark(id)    tests: make a person bark now (the cooldown still holds); returns { sit, line } or null
 *   steps       tests: [{ id, step: 'start' | 'finish', ms }]: every rig build step and how long it took
 */
export function installTown(ctx = {}) {
  const { scene = null, state = null, player = null, camera = null, world = null, journal = null, weather = null } = ctx;
  const plan = ravenhithe();
  const clockT = () => (ctx.clock && Number.isFinite(ctx.clock.t) ? ctx.clock.t : tNow);
  let tNow = 0, hidden = false, disposed = false, buildWait = 0;
  const hour = () => (state && typeof state.hour === 'function' ? state.hour() : 12);
  const cooking = () => ctx.cooking || (typeof window !== 'undefined' && window.__tw && window.__tw.cooking) || null;
  const FA = scene ? folkActs(scene) : null;
  const barker = createBarker({ rng: mulberry(51307), data: Object.fromEntries(PEOPLE.map((P) => [P.id, P.barks])) });
  const people = PEOPLE.map((P, i) => ({ P, i, x: 0, z: 0, yaw: 0, built: false, visible: false, inside: false, doing: null, moving: false,
    rig: null, anim: null, S: null, fa: null, it: null, rm: null, job: null, talkT: 0, talks: 0, hold: null, bubble: null, w: {}, pr: null, ...newLife(i, P) }));
  const days = plan ? townDays(plan, world && world.groundAt ? (x, z) => world.groundAt(x, z) : null) : null, notice = createNotice({ seed: 51307 }), seen = watchFor(ctx);   // folk-life.js: the day as it is lived, storms, noticing you
  if (days) days.reset();   // (another region's weather may have been read since)
  const sev = weather && weather.at && plan ? severity(weather, plan.centre.x, plan.centre.z) : null, standsAt = (a) => !!(ACTS[a] && ACTS[a].ground);
  const room = roomAt(world);   // where one of them may step
  const groundY = (x, z) => (world && world.walkHeight ? world.walkHeight(x, z) : world && world.groundAt ? world.groundAt(x, z) : 0);
  const steps = [];

  // ---- bubbles: one element each, made the first time a person speaks
  let root = null;
  function bubbleOf(V) {
    if (typeof document === 'undefined') return null;
    if (!root) {
      if (!document.getElementById('twnb-css')) { const st = document.createElement('style'); st.id = 'twnb-css'; st.textContent = BUBBLE_CSS; document.head.appendChild(st); }
      root = document.createElement('div'); root.className = 'twnb-root'; root.setAttribute('aria-hidden', 'true'); document.body.appendChild(root);
    }
    if (!V.bubble) { const el = document.createElement('div'); el.className = 'twnb'; const n = document.createElement('b'), t = document.createElement('span'); el.append(n, t); root.appendChild(el); V.bubble = { el, n, t, at: -1e9, shown: false }; }
    return V.bubble;
  }
  const said = [];
  function speak(V, r) {
    said.push({ who: V.P.id, sit: r.sit, line: r.line, t: tNow }); if (said.length > 40) said.shift();
    const B = bubbleOf(V); if (!B) return;
    B.n.textContent = V.P.name; B.t.textContent = r.line; B.at = tNow;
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
    if (state && state.emit) state.emit('villagerTalk', { region: 'north', who: id, n: V.talks });
    // task 2.5: a teacher gives their dish (cooking.js api.teach: free, once). The region ctx has no cooking key, so the game's handle
    // (window.__tw.cooking) answers unless a ctx passes one.
    if (V.P.teach) { const cook = cooking(); if (cook && typeof cook.teach === 'function') try { cook.teach(id); } catch (e) { console.warn('[north] teach', id, e); } }
    return line;
  }

  // ---- building one person, in slices of the ledger's grant (character.js buildCharacterSteps): start() begins the rig, build() puts it
  // together once its models are made and sets up its animator, folk-acts record and E interactable
  const lookFor = (V) => ({ ...V.P.look, age: V.P.age, kit: false });
  function start(V) { const t0 = performance.now(); V.job = buildCharacterSteps(lookFor(V)); steps.push({ id: V.P.id, step: 'start', ms: performance.now() - t0 }); }
  function build(V) {
    const t0 = performance.now(), look = lookFor(V);
    const rig = V.job.finish(); V.job = null;
    rig.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    rig.root.name = 'ravenhithe-' + V.P.id; rig.root.visible = false;
    V.rig = rig; V.anim = createAnimator(rig); V.S = { mode: 'walk', speed: 0, grounded: true, vy: 0, yawRate: 0 };
    scene.add(rig.root);
    V.fa = FA.add(rig, V.anim, { look, kind: 'village', id: V.P.id, seed: V.i, kit: false, S: V.S });
    V.pr = { rig, anim: V.anim, S: V.S, fa: V.fa };   // (folk-acts.js villager() reads it: without it nobody here ever worked, or had a shadow at their feet)
    if (state && state.addInteractable) {
      V.it = { id: 'ravenhithe-' + V.P.id, region: 'north', x: V.x, z: V.z, r: 2.2, label: `E talk to ${V.P.name}`, enabled: () => !hidden && V.visible && !V.inside, use: () => talk(V.P.id) };
      V.rm = state.addInteractable(V.it);
    }
    V.built = true;
    steps.push({ id: V.P.id, step: 'finish', ms: performance.now() - t0 });
  }
  function unbuild(V) {
    if (V.rm) V.rm(); V.rm = null; V.it = null;
    if (V.fa && FA) FA.remove(V.fa); V.fa = null; V.pr = null;
    if (V.rig) { V.rig.root.removeFromParent(); V.rig.root.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); }); }
    V.rig = null; V.job = null; V.built = false; V.visible = false;
    if (V.bubble) { V.bubble.el.remove(); V.bubble = null; }
  }

  // ---- the lights and smoke (S-03, lights.js): built once the camera comes within LIGHT.buildR, on the ground the town stands on
  let lights = null, lightJob = null;
  function ensureLights(d) {
    if (lights || lights === false || !scene) return;
    const H = LAST_H ? LAST_H.H : world && world.groundAt ? (x, z) => world.groundAt(x, z) : null; if (!H) return;
    // (a millisecond or two a frame from 3 km out; beside the town, after a jump, all of it at once)
    const steps = (ms) => { const t0 = performance.now(); if (!lightJob) { lightJob = lightSteps(lightSpec(plan, H)); if (ms < 1e6) return; } do { const r = lightJob.next(); if (r.done) { lightJob = null; lights = r.value; scene.add(lights.group); if (hidden) lights.hide(true); return; } } while (performance.now() - t0 < ms); };
    try { if (d < LIGHT.farTo) steps(1e9); else frameBudget.run('ravenhithe-lights', 1.5, steps, { d }); }
    catch (e) { console.warn('[north] the town lights', e); lights = false; }
  }

  // ---- the rooms (rooms.js; built with the town): which are drawn and in what light, the doors, and who is in
  let indoors = null, inRooms = null;
  function roomsUpdate(dt) {
    const R = LAST_H && LAST_H.rooms || null;
    if (R !== inRooms) { if (indoors) indoors.dispose(); indoors = null; inRooms = R; if (R && scene && FA) indoors = createIndoors({ parent: scene, rooms: R, player, camera, FA, buildCharacterSteps, createAnimator, hour, who: INDOORS }); }
    if (!R) return;
    R.update(!hidden && player && player.position ? player.position : null, SHARED.lamp ? SHARED.lamp.value : 0); LAST_H.doors.update(dt); if (indoors) indoors.update(dt, clockT());
  }

  function update(dt = 0) {
    if (disposed || !plan) return;
    tNow += dt; roomsUpdate(dt);
    const h = hour(), cam = camera ? camera.position : (player ? player.position : null);
    const dTown = cam ? Math.hypot(cam.x - plan.centre.x, cam.z - plan.centre.z) : 1e9;
    if (!hidden && cam && dTown < LIGHT.buildR) ensureLights(dTown);
    if (lights) lights.update(dt, clockT(), { cam, hour: h, wind: weather && weather.state ? weather.state.wind : null, fog: scene && scene.fog });
    // one build step a frame at most, once the camera is near, booked with the frame-build ledger at the person's own distance (the
    // ledger holds the step to a later frame while a nearer builder, a town boat say, has its own step to take)
    buildWait -= dt;
    if (!hidden && scene && FA && dTown < TUNE.buildR && buildWait <= 0) {
      const V = people.find((q) => !q.built);
      if (V) { const w = whereAt(V.P, h, plan, V.i, {}), d = cam ? Math.hypot(cam.x - w.x, cam.z - w.z) : 0;
        frameBudget.run('ravenhithe', 2, (ms) => { if (!V.job) start(V); if (V.job.step(ms)) { build(V); buildWait = TUNE.buildGap; } }, { d }); }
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
      V.visible = !hidden && !V.inside && cd < TUNE.drawR;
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
    if (lights) lights.hide(hidden);
    for (const V of people) if (V.rig) { V.rig.root.visible = false; V.visible = false; }
    placeBubbles();
  }
  function dispose() {
    if (disposed) return; disposed = true; seen.dispose(); if (indoors) indoors.dispose(); indoors = null;
    for (const V of people) unbuild(V);
    if (lights) lights.dispose(); lights = null;
    if (root) { root.remove(); root = null; }
  }
  return {
    update, hide, dispose, talk, plan,
    /** For the camera boom: the walls and the ceiling of the room the player stands in. */
    solidAt: (x, y, z) => !!inRooms && !!player && inRooms.solidAt(player.position, x, y, z), get room() { return inRooms && inRooms.inside ? inRooms.inside.kind : null; },
    bark(id) { const V = people.find((q) => q.P.id === id); if (!V) return null; refreshBarkCtx(); const r = barker.tryBark(id, id, tNow, barkCtx); if (r) speak(V, r); return r; },
    get said() { return said.slice(); },
    get steps() { return steps.slice(); },
    get lights() { return lights || null; },
    get people() { return people.map((V) => ({ id: V.P.id, name: V.P.name, x: V.x, z: V.z, built: V.built, visible: V.visible, inside: V.inside, doing: V.doing, moving: V.moving, sheltering: !!V.w.sheltering, noticing: V.nt.on ? V.nt.mode : null })); },
    person(id) { const V = people.find((q) => q.P.id === id); return V ? { id, x: V.x, z: V.z, visible: V.visible, inside: V.inside, doing: V.doing } : null; },
  };
}

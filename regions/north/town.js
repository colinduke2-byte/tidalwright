// Tidewright: Ravenhithe, the fishing town of the cold north (Phase 13 task 2.4; docs/PHASE13.md sections 0, 3 and 7). It stands on
// Longfjord's town shelf (islands/plan.js fjordPlan town, fjordland.js SHELF: flat ground 2 to 6 m up, about 500 m along the north-west
// shore just inside the mouth): a stone quay out to water a boat can lie in, a street along the shore, twelve houses of dark tarred
// timber and red ochre boards under turf and slate, the hall with its fire, the smokehouse, the boat shed and its slip, three fish
// racks of drying cod, a net yard, a tar pot and a lookout cairn toward the mouth. Fourteen people (people.js) live there, each with
// a day of their own, barks and talk. Original to Tidewright: no real town is copied.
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
import { mulberry } from '../../islands/common.js';
import { buildCharacterSteps, createAnimator } from '../../character.js';
import { folkActs } from '../../folk-acts.js';
import { createBarker, TUNE as BARK } from '../../bark-rules.js';
import { frameBudget } from '../../lod.js';
import { kitWarm } from '../../boatkit.js';
import { fjordPlan } from './islands/plan.js';
import { ISLANDS } from './layout.js';
import { PEOPLE } from './people.js';

export const TUNE = {
  walk: 1.2,        // m/s, a townsperson's walking pace (an old person: 0.8 of it)
  secPerHour: 50,   // state.js DAY_SECONDS / 24: real seconds in a game hour
  drawR: 220,       // m from the camera: people are drawn within this
  poseR: 90,        // m: posed (animated) within this
  buildR: 900,      // m from the town: people are built (a step at a time) once the camera is this close
  buildGap: 0.3,    // s between two people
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
  houses: [   // id, ds, c, width along the shore, depth, paint, roof
    { id: 'h1', ds: -78, c: 42, w: 7.2, dp: 5.4, paint: 'ochre', roof: 'turf' }, { id: 'h2', ds: -56, c: 41, w: 6.6, dp: 5.2, paint: 'tar', roof: 'slate' },
    { id: 'h3', ds: -36, c: 43, w: 7.0, dp: 5.4, paint: 'ochre', roof: 'slate' }, { id: 'h4', ds: 18, c: 42, w: 6.8, dp: 5.2, paint: 'tar', roof: 'turf' },
    { id: 'h5', ds: 38, c: 42, w: 7.4, dp: 5.6, paint: 'ochre', roof: 'turf' }, { id: 'h6', ds: 58, c: 41, w: 6.4, dp: 5.0, paint: 'pale', roof: 'slate' },
    { id: 'h7', ds: 80, c: 43, w: 7.0, dp: 5.4, paint: 'tar', roof: 'turf' },
    { id: 'h8', ds: -66, c: 72, w: 6.8, dp: 5.2, paint: 'ochre', roof: 'slate' }, { id: 'h9', ds: -46, c: 70, w: 6.6, dp: 5.0, paint: 'tar', roof: 'turf' },
    { id: 'h10', ds: 10, c: 71, w: 7.0, dp: 5.4, paint: 'ochre', roof: 'turf' }, { id: 'h11', ds: 30, c: 72, w: 6.8, dp: 5.2, paint: 'ochre', roof: 'slate' },
    { id: 'h12', ds: 70, c: 70, w: 6.6, dp: 5.0, paint: 'tar', roof: 'turf' },
  ],
  hall: { ds: -8, c: 53, w: 18, dp: 10 }, yard: { ds: -8, c: 38 },
  quay: { ds: 0, root: 14, len: 30, w: 6 }, stall: { ds: 12, c: 20, r: 3.5 },
  smokehouse: { ds: 30, c: 18, w: 5, dp: 4 }, shed: { ds: -32, c: 14, w: 8, dp: 15 },
  racks: [{ ds: 62, c: 12 }, { ds: 62, c: 17 }, { ds: 62, c: 22 }], racksAt: { ds: 62, c: 26.5 },
  nets: { ds: 88, c: 15 }, tar: { ds: -50, c: 16 }, lookout: { ds: -78, c: 12 },
};
const rect = (x0, z0, x1, z1, y) => ({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y });
/** local (u along the building's width, v toward its front) -> [x, z] */
const loc = (x, z, ry) => { const fx = Math.sin(ry), fz = Math.cos(ry), rx = Math.cos(ry), rz = -Math.sin(ry); return (u, v) => [x + rx * u + fx * v, z + rz * u + fz * v]; };
const P2 = (a) => ({ x: a[0], z: a[1] });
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
    const door = P2(P(0.6, h.dp / 2 + 1.1));
    plan.houses.push({ id: h.id, ...B, door, paint: h.paint, roof: h.roof, ds: h.ds });
    plan.boxes.push({ x: B.x, z: B.z, hw: h.w / 2 + 0.1, hd: h.dp / 2 + 0.1, rot: ry });
    place(`home:${h.id}`, door, ry + Math.PI, { ps: h.ds, spur: [door] });
  }
  // the hall: a long tarred hall under turf, its door to the water; inside, the hearth in the middle and benches along the walls.
  // Its walls are four boxes with the doorway left open, so you can walk in and stand by the fire.
  {
    const L = LAYOUT.hall, ry = faceAt(L.ds), B = building(L, ry), P = loc(B.x, B.z, ry), t = 0.4, gap = 2.4;
    plan.hall = { ...B, door: P2(P(0, L.dp / 2 + 0.3)), hearth: { x: B.x, z: B.z }, gap, t };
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
    plan.quay.walk = walkStrips(mid.x, mid.z, ry, Q.w / 2, len / 2, TUNE.quayY);
    plan.walk.push(...plan.quay.walk);
    const on = { x: root.x + dx * 4, z: root.z + dz * 4 }, near = pt(Q.ds, 22);
    place('quay', on, ry, { deck: true, spread: 1.6, ps: Q.ds, spur: [near, on] });
    const head = { x: root.x + dx * (len - 3.5), z: root.z + dz * (len - 3.5) };
    place('quayEnd', head, ry, { deck: true, spread: 1.6, ps: Q.ds, spur: [near, on, head] });
  }
  // the stall's ground by the quay: kept clear for task 2.5's stall, facing the water
  { const L = LAYOUT.stall, c = pt(L.ds, L.c), ry = faceAt(L.ds); plan.stall = { x: c.x, z: c.z, ry, r: L.r };
    const o = { x: c.x - Math.sin(ry) * 1.2, z: c.z - Math.cos(ry) * 1.2 }; place('stall', o, ry, { ps: L.ds, spur: [o] }); }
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
const C = S.C;
const COL = {
  ochre: C('#8a3a28'), ochreD: C('#6e2c1f'), tar: C('#2f2a26'), tarD: C('#241f1c'), pale: C('#c8bfa8'), paleD: C('#a89e86'),
  trim: C('#e6e0d2'), glass: C('#1e2a30'), door: C('#3b2e26'), turf: C('#56633a'), turfD: C('#46512f'), turfDry: C('#7a7046'),
  slate: C('#47505a'), slateD: C('#3a4249'), board: C('#2a2420'), stone: C('#6c6e6c'), stoneD: C('#555856'), stoneL: C('#858784'),
  wet: C('#3a3d3a'), weed: C('#3d3a25'), iron: C('#2a2c2e'), wood: C('#6a5440'), woodD: C('#4a3a2c'), woodL: C('#8a7258'),
  fish: C('#b8ae98'), fishD: C('#8e8470'), ember: C('#c4542a'), ash: C('#3a3532'), rope: C('#b8a47a'), net: C('#5a5a4e'), flag: C('#6a6458'),
};
const PAINT = { ochre: [COL.ochre, COL.ochreD], tar: [COL.tar, COL.tarD], pale: [COL.pale, COL.paleD] };
const ROOF = { turf: [COL.turf, COL.turfD, 0.34], slate: [COL.slate, COL.slateD, 0.12] };
const { box, mat: M4 } = S;
const post = (b, x, y0, z, y1, r = 0.1, col = COL.woodD) => b.add(S.unitCyl5, M4(x, y0, z, 0, 0, 0, r, y1 - y0, r), col);
// a closed triangular prism: a unit gable (x -0.5..0.5, y 0..1, z -0.5..0.5, the ridge along x at the top)
const PRISM = (() => {
  const v = [[-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 1, 0], [0.5, 0, -0.5], [0.5, 0, 0.5], [0.5, 1, 0]];
  const f = [[0, 1, 2], [3, 5, 4], [0, 2, 5], [0, 5, 3], [1, 4, 5], [1, 5, 2]];
  const pos = []; for (const t of f) for (const i of t) pos.push(...v[i]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); return g;
})();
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
}
function windows(b, P, ry, list, y0) {   // list: [u, v, face yaw offset] -> a white frame and a dark pane, a little proud of the wall
  for (const [u, v, off] of list) { const [x, z] = P(u, v); box(b, x, y0 + 1.35, z, 0.95, 1.05, 0.1, COL.trim, ry + off); const [gx, gz] = P(u * 1.004, v * 1.006); box(b, gx, y0 + 1.35, gz, 0.72, 0.82, 0.1, COL.glass, ry + off); }
}
function house(b, h, H) {
  const P = loc(h.x, h.z, h.ry), [wc, wd] = PAINT[h.paint], floor = floorOf(h, H), wallH = 2.5, rise = h.roof === 'turf' ? 1.9 : 2.3;
  // a stone footing under the sill, on the ground at each corner
  const low = Math.min(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const [x, z] = P(u * h.w / 2, v * h.dp / 2); return H(x, z); }));
  box(b, h.x, (low - 0.3 + floor) / 2, h.z, h.w + 0.3, floor - low + 0.3, h.dp + 0.3, (v) => (v.y < floor - 0.25 ? COL.stoneD : COL.stone), h.ry, 0, 0, { jitter: 0.1 });
  box(b, h.x, floor + wallH / 2, h.z, h.w, wallH, h.dp, (v) => (v.y < floor + 0.4 ? wd : wc), h.ry, 0, 0, { jitter: 0.07 });   // board walls
  for (const u of [-1, 1]) for (const v of [-1, 1]) { const [x, z] = P(u * (h.w / 2 + 0.03), v * (h.dp / 2 + 0.03)); box(b, x, floor + wallH / 2, z, 0.16, wallH, 0.16, COL.trim, h.ry); }   // white corner boards
  { const [x, z] = P(0.6, h.dp / 2 + 0.04); box(b, x, floor + 0.95, z, 1.0, 1.9, 0.1, COL.door, h.ry); box(b, x, floor + 1.95, z, 1.2, 0.12, 0.14, COL.trim, h.ry); }
  windows(b, P, h.ry, [[-h.w / 2 + 1.4, h.dp / 2 + 0.05, 0], [h.w / 2 - 1.2, h.dp / 2 + 0.05, 0], [-h.w / 4, -h.dp / 2 - 0.05, Math.PI], [h.w / 4, -h.dp / 2 - 0.05, Math.PI],
    [h.w / 2 + 0.05, 0, Math.PI / 2], [-h.w / 2 - 0.05, 0, -Math.PI / 2]], floor);
  pitched(b, h.x, floor + wallH, h.z, h.ry, h.w, h.dp, rise, h.roof, wc);
  { const [x, z] = P(h.w / 2 - 1.3, -0.4); box(b, x, floor + wallH + rise * 0.7, z, 0.7, rise * 0.9, 0.7, COL.stoneD, h.ry, 0, 0, { jitter: 0.1 }); }   // the chimney
  // two steps down from the door
  for (let i = 1; i <= 2; i++) { const [x, z] = P(0.6, h.dp / 2 + 0.2 + i * 0.36); box(b, x, floor - i * (floor - H(x, z)) / 3, z, 1.2, 0.14, 0.38, COL.stoneL, h.ry); }
}
function hall(b, L, H) {
  const P = loc(L.x, L.z, L.ry), floor = floorOf(L, H) - 0.25, wallH = 3.0, t = L.t;
  box(b, L.x, floor - 0.25, L.z, L.w + 0.4, 0.7, L.dp + 0.4, COL.stoneD, L.ry, 0, 0, { jitter: 0.08 });
  box(b, L.x, floor + 0.06, L.z, L.w - 0.6, 0.1, L.dp - 0.6, COL.woodD, L.ry, 0, 0, { jitter: 0.08 });                  // the floorboards
  const wall = (u, v, w, d) => { const [x, z] = P(u, v); box(b, x, floor + wallH / 2, z, w, wallH, d, (q) => (q.y < floor + 0.5 ? COL.tarD : COL.tar), L.ry, 0, 0, { jitter: 0.06 }); };
  wall(0, -L.dp / 2 + t / 2, L.w, t); for (const s of [-1, 1]) wall(s * (L.w / 2 - t / 2), 0, t, L.dp);
  const fw = (L.w - L.gap) / 2; for (const s of [-1, 1]) wall(s * (L.gap / 2 + fw / 2), L.dp / 2 - t / 2, fw, t);
  { const [x, z] = P(0, L.dp / 2 - t / 2); box(b, x, floor + wallH - 0.4, z, L.gap, 0.8, t, COL.tar, L.ry); }              // over the doorway
  for (const s of [-1, 1]) { const [x, z] = P(s * (L.gap / 2 + 0.12), L.dp / 2 + 0.05); box(b, x, floor + (wallH - 0.8) / 2, z, 0.22, wallH - 0.8, 0.22, COL.woodL, L.ry); }   // carved door posts
  windows(b, P, L.ry, [[-6, L.dp / 2 + 0.05, 0], [-3.4, L.dp / 2 + 0.05, 0], [3.4, L.dp / 2 + 0.05, 0], [6, L.dp / 2 + 0.05, 0]], floor);
  pitched(b, L.x, floor + wallH, L.z, L.ry, L.w, L.dp, 3.2, 'turf', COL.tar, { eave: 0.6 });
  // inside: the hearth (a ring of stones round the embers), benches along three walls, a long table
  const y = floor + 0.1;
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, [x, z] = [L.x + Math.sin(a) * 0.95, L.z + Math.cos(a) * 0.95]; b.add(S.unitIco, M4(x, y + 0.12, z, a, a, 0, 0.3, 0.24, 0.28), i % 2 ? COL.stone : COL.stoneD); }
  box(b, L.x, y + 0.08, L.z, 1.3, 0.12, 1.3, COL.ash, 0.4); box(b, L.x, y + 0.16, L.z, 0.8, 0.1, 0.7, COL.ember, 0.9);
  for (const [u, v] of [[-0.25, 0.1], [0.2, -0.15]]) { box(b, L.x + u, y + 0.25, L.z + v, 0.9, 0.14, 0.14, COL.woodD, u * 3); }   // logs on the fire
  for (const s of [-1, 1]) { const [x, z] = P(s * (L.w / 2 - 0.9), 0); box(b, x, y + 0.45, z, 0.5, 0.1, L.dp - 2, COL.woodL, L.ry); for (const v of [-2.8, 0, 2.8]) { const [px, pz] = P(s * (L.w / 2 - 0.9), v); box(b, px, y + 0.2, pz, 0.4, 0.4, 0.12, COL.woodD, L.ry); } }
  { const [x, z] = P(0, -L.dp / 2 + 0.9); box(b, x, y + 0.45, z, L.w - 3, 0.1, 0.5, COL.woodL, L.ry); }
}
function smokehouse(b, Sm, H) {
  const P = loc(Sm.x, Sm.z, Sm.ry), floor = floorOf(Sm, H) - 0.2, wallH = 2.1;
  box(b, Sm.x, floor - 0.15, Sm.z, Sm.w + 0.3, 0.6, Sm.dp + 0.3, COL.stoneD, Sm.ry, 0, 0, { jitter: 0.1 });
  box(b, Sm.x, floor + wallH / 2, Sm.z, Sm.w, wallH, Sm.dp, (v) => (v.y < floor + 0.4 ? COL.tarD : COL.tar), Sm.ry, 0, 0, { jitter: 0.1 });
  { const [x, z] = P(0, Sm.dp / 2 + 0.04); box(b, x, floor + 0.85, z, 0.9, 1.7, 0.1, COL.door, Sm.ry); }
  pitched(b, Sm.x, floor + wallH, Sm.z, Sm.ry, Sm.w, Sm.dp, 1.3, 'turf', COL.tar);
  { const [x, z] = P(0, 0); box(b, x, floor + wallH + 1.35, z, 0.8, 0.5, 0.5, COL.board, Sm.ry); }   // the smoke vent on the ridge
  { const [x, z] = P(-Sm.w / 2 - 0.8, 0.6); for (let i = 0; i < 3; i++) box(b, x, H(x, z) + 0.18 + i * 0.32, z + (i % 2) * 0.15, 1.1, 0.3, 0.6, COL.woodL, Sm.ry + i * 0.2, 0, 0, { jitter: 0.2 }); }   // split alder in a stack
}
function hull(b, x, y, z, ry, len) {   // a fjord boat on the stocks, bow to the water: keel, stems, lapped strakes sweeping up at both ends
  const P = loc(x, z, ry);
  box(b, x, y, z, 0.18, 0.22, len, COL.woodD, ry);
  for (const e of [-1, 1]) { const [sx, sz] = P(0, e * len / 2); box(b, sx, y + 0.9, sz, 0.14, 1.9, 0.18, COL.woodD, ry, -e * 0.25); }
  for (let k = 0; k < 5; k++) for (const s of [-1, 1]) {
    const lift = (k + 1) * 0.28, out = 0.25 + k * 0.24, [px, pz] = P(s * out, 0);
    box(b, px, y + lift, pz, 0.05, 0.3, len * (0.9 - k * 0.04), (v) => (Math.abs(v.y - y - lift) < 0.04 ? COL.woodL : COL.wood), ry, 0, s * (0.45 + k * 0.08), { jitter: 0.05 });
  }
  for (const a of [-0.3, 0, 0.3]) { const [cx, cz] = P(0, a * len); box(b, cx, y - 0.4, cz, 1.4, 0.6, 0.25, COL.woodD, ry); }   // the stocks
}
function shed(b, D, H) {
  const P = loc(D.x, D.z, D.ry), floor = floorOf(D, H) - 0.4, wallH = 3.6;
  for (const s of [-1, 1]) { const [x, z] = P(s * D.w / 2, 0); box(b, x, floor + wallH / 2, z, 0.25, wallH, D.dp, (v) => (v.y < floor + 0.5 ? COL.tarD : COL.tar), D.ry, 0, 0, { jitter: 0.08 }); }
  { const [x, z] = P(0, -D.dp / 2); box(b, x, floor + wallH / 2, z, D.w, wallH, 0.25, COL.tar, D.ry, 0, 0, { jitter: 0.08 }); }
  for (const s of [-1, 1]) { const [x, z] = P(s * (D.w / 2 - 0.1), D.dp / 2); post(b, x, floor - 0.3, z, floor + wallH, 0.14, COL.woodD); }
  pitched(b, D.x, floor + wallH, D.z, D.ry + Math.PI / 2, D.dp, D.w, 2.6, 'slate', COL.tar, { eave: 0.4 });
  hull(b, D.x, floor + 0.7, D.z, D.ry, 8.4);
  // the slip: timbers laid across the beach from the shed's mouth down into the water
  const s = D.slip, Q = loc(s.x, s.z, s.ry);
  for (let v = -9; v <= 8; v += 1.1) { const [x, z] = Q(0, v); const g = H(x, z); box(b, x, Math.max(g, -1.2) + 0.06, z, 2.6, 0.14, 0.24, COL.woodD, s.ry, 0, 0, { jitter: 0.1 }); }
  { const [x, z] = Q(1.8, 3); box(b, x, H(x, z) + 0.3, z, 0.5, 0.6, 0.5, COL.woodL, s.ry + 0.4); }   // a crate of rivets
}
function quay(b, Q, H, rng) {
  // the core: dressed stone from the seabed to the capstones, wet and weedy below the water line
  const steps = Math.ceil(Q.len / 1.6), floorAt = (a) => { const x = Q.root.x + Q.dx * a, z = Q.root.z + Q.dz * a; return Math.min(H(x, z), 0.5); };
  const col = (v) => (v.y < -0.2 ? COL.weed : v.y < 0.6 ? COL.wet : COL.stone);
  for (let i = 0; i < steps; i++) {
    const a = (i + 0.5) * Q.len / steps, x = Q.root.x + Q.dx * a, z = Q.root.z + Q.dz * a, lo = Math.min(floorAt(a - 0.8), floorAt(a + 0.8)) - 0.6, hi = Q.y - 0.3;
    box(b, x, (lo + hi) / 2, z, Q.w, hi - lo, Q.len / steps + 0.02, col, Q.ry, 0, 0, { jitter: 0.12 });
  }
  // the capstones: big slabs across the quay, each its own shade, a kerb of bigger stones along both edges
  for (let a = 0.2; a < Q.len - 0.3; a += 1.25) {
    const x = Q.root.x + Q.dx * (a + 0.6), z = Q.root.z + Q.dz * (a + 0.6), c = (rng() < 0.5 ? COL.stone : COL.stoneL).clone().multiplyScalar(0.9 + rng() * 0.18);
    box(b, x, Q.y - 0.15, z, Q.w - 0.05, 0.3, 1.2, c, Q.ry, 0, (rng() - 0.5) * 0.01, { jitter: 0.05 });
  }
  const P = loc(Q.root.x, Q.root.z, Q.ry), at = (u, a) => P(u, a);
  // iron bollards where docking.js looks for them (shoreDockSpec: piles every 3.2 m and the head posts), on the outer part
  for (const p of quayPosts(Q)) { const [x, z] = at(p.c, p.a); b.add(S.unitCyl, M4(x, Q.y, z, 0, 0, 0, 0.16, 0.42, 0.16), COL.iron); b.add(S.unitCyl, M4(x, Q.y + 0.38, z, 0, 0, 0, 0.22, 0.08, 0.22), COL.iron); }
  // fender timbers down the faces of the outer part, and a ladder at the head
  for (let a = Q.len - Q.head + 1; a < Q.len - 0.5; a += 3.1) for (const s of [-1, 1]) { const [x, z] = at(s * (Q.w / 2 + 0.1), a); const lo = Math.max(floorAt(a), -2.5); box(b, x, (lo + Q.y) / 2, z, 0.2, Q.y - lo, 0.26, COL.woodD, Q.ry); }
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
  for (let u = -half; u <= half + 0.01; u += 3) for (const s of [-1, 1]) { const [x, z] = P(u, s * 0.6); b.add(S.unitCyl5, M4(x, y - 0.2, z, s * 0.22, R.ry, 0, 0.07, 3.0, 0.07), COL.woodD); }
  for (const hgt of [1.55, 2.45]) { const [x, z] = P(0, 0); box(b, x, y + hgt, z, R.len + 0.6, 0.08, 0.08, COL.wood, R.ry); }
  const rng = mulberry(Math.round(R.x * 7 + R.z * 13));
  for (const hgt of [1.55, 2.45]) for (let u = -half + 0.3; u < half - 0.2; u += 0.32) {
    if (rng() < 0.12) continue;
    for (const s of [-1, 1]) { const [x, z] = P(u, s * 0.09); box(b, x, y + hgt - 0.38, z, 0.13, 0.66, 0.05, rng() < 0.5 ? COL.fish : COL.fishD, R.ry, s * 0.12, (rng() - 0.5) * 0.15, { jitter: 0.12 }); }
  }
}
function netYard(b, N, H) {
  const P = loc(N.x, N.z, N.ry), y = H(N.x, N.z);
  for (const u of [-4, 0, 4]) { const [x, z] = P(u, 0); post(b, x, H(x, z) - 0.2, z, y + 2.4, 0.07); }
  { const [x, z] = P(0, 0); box(b, x, y + 2.35, z, 8.4, 0.06, 0.06, COL.wood, N.ry); }
  for (const u of [-2, 2]) { const [x, z] = P(u, 0.04); box(b, x, y + 1.3, z, 3.8, 2.0, 0.03, COL.net, N.ry, 0, 0, { jitter: 0.25 }); }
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
function stallPad(b, T, H) {   // the stall's ground: flagstones only (task 2.5 builds the stall itself)
  const y = H(T.x, T.z); box(b, T.x, y - 0.02, T.z, T.r * 1.7, 0.08, T.r * 1.4, COL.stoneL, T.ry, 0, 0, { jitter: 0.06 });
}
function beachBoat(b, x, y, z, ry) {   // a small rowing boat drawn up on the beach, keel up
  const P = loc(x, z, ry);
  box(b, x, y + 0.35, z, 1.3, 0.5, 4.2, COL.tar, ry, 0, 0, { jitter: 0.06 });
  for (const e of [-1, 1]) { const [sx, sz] = P(0, e * 2.25); box(b, sx, y + 0.42, sz, 0.5, 0.42, 0.6, COL.tar, ry, e * 0.3); }
  box(b, x, y + 0.63, z, 0.12, 0.08, 4.4, COL.woodL, ry);
}
const floorOf = (o, H) => { const P = loc(o.x, o.z, o.ry); let m = -1e9; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const [x, z] = P(u * o.w / 2, v * o.dp / 2); m = Math.max(m, H(x, z)); } return m + 0.35; };
export { floorOf };

/** The island build's hook (fjordland.js build): Ravenhithe into K (a shore.js beginIsland record). Yields through K.pace. */
export function* dressTown(K, I) {
  const plan = townPlan(I); if (!plan) return null;
  const H = K.H, b = K.builder, pace = K.pace, rng = mulberry((I.seed || 1) * 271 + 5);
  const tick = function* () { if (pace.due()) { yield 'town'; pace.resume(); } };
  for (const h of plan.houses) { house(b, h, H); yield* tick(); }
  hall(b, plan.hall, H); yield* tick();
  smokehouse(b, plan.smokehouse, H); shed(b, plan.shed, H); yield* tick();
  quay(b, plan.quay, H, rng); yield* tick();
  for (const R of plan.racks) { rack(b, R, H); yield* tick(); }
  netYard(b, plan.nets, H); tarPot(b, plan.tar, H); cairn(b, plan.lookout, H, rng); stallPad(b, plan.stall, H);
  for (const [ds, c, a] of [[-14, 3, 0.4], [-20, 4, -0.3], [100, 4, 0.2]]) { const p = plan.pt(ds, c); beachBoat(b, p.x, H(p.x, p.z), p.z, plan.faceAt(ds) + Math.PI / 2 + a); K.obstacles.push({ x: p.x, z: p.z, r: 1.4 }); }
  yield* tick();
  // the walk, the walls, the posts, the quay as a dock (docking.js shoreDockSpec reads the berth)
  const Q = plan.quay;
  K.walk.push(...plan.walk); K.boxes.push(...plan.boxes); K.obstacles.push(...plan.obstacles);
  K.docks.push({ x: Q.end.x - Q.dx * Q.head / 2, z: Q.end.z - Q.dz * Q.head / 2, y: Q.y, heading: Q.ry, berth: { x0: Q.root.x, z0: Q.root.z, dx: Q.dx, dz: Q.dz, len: Q.len, w: Q.w, head: Q.head, headW: Q.w, y: Q.y - 0.06 } });
  K.anchors.ravenhithe = { centre: plan.centre, quay: { ...Q.end }, hall: { x: plan.hall.x, z: plan.hall.z }, shed: { ...plan.shed.door }, stall: { ...plan.stall } };
  K.landmarks.push({ name: 'Ravenhithe', x: plan.centre.x, y: H(plan.centre.x, plan.centre.z), z: plan.centre.z });
  yield 'town';
  return plan;
}

/** A cheap far model of the town: house blocks and roofs, the hall, the shed, the quay. A few hundred triangles in mats().solid. */
export function townFar(I, H) {
  const plan = townPlan(I); if (!plan) return null;
  const b = new S.Builder(11);
  const block = (o, wallH, rise, wallCol, roof) => { const f = floorOf(o, H); box(b, o.x, f + wallH / 2 - 0.3, o.z, o.w, wallH + 0.6, o.dp, wallCol, o.ry); b.add(PRISM, M4(o.x, f + wallH, o.z, 0, o.ry, 0, o.w + 0.6, rise, o.dp + 0.8), roof); };
  for (const h of plan.houses) block(h, 2.5, h.roof === 'turf' ? 1.9 : 2.3, PAINT[h.paint][0], ROOF[h.roof][0]);
  block(plan.hall, 3.0, 3.2, COL.tar, COL.turf);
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
    rig: null, anim: null, S: null, fa: null, it: null, rm: null, job: null, talkT: 0, talks: 0, hold: null, bubble: null, w: {} }));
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

  // ---- building one person, in two ledger steps (performance package E): start() makes the full model, build() finishes the rig
  // (far, crowd and suit models) and sets up its animator, folk-acts record and E interactable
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
    if (state && state.addInteractable) {
      V.it = { id: 'ravenhithe-' + V.P.id, region: 'north', x: V.x, z: V.z, r: 2.2, label: `E talk to ${V.P.name}`, enabled: () => !hidden && V.visible && !V.inside, use: () => talk(V.P.id) };
      V.rm = state.addInteractable(V.it);
    }
    V.built = true;
    steps.push({ id: V.P.id, step: 'finish', ms: performance.now() - t0 });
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
    const dTown = cam ? Math.hypot(cam.x - plan.centre.x, cam.z - plan.centre.z) : 1e9;
    // one build step a frame at most, once the camera is near, booked with the frame-build ledger at the person's own distance (the
    // ledger holds the step to a later frame while a nearer builder, a town boat say, has its own step to take)
    buildWait -= dt;
    if (!hidden && scene && FA && dTown < TUNE.buildR && buildWait <= 0) {
      const V = people.find((q) => !q.built);
      if (V) { const w = whereAt(V.P, h, plan, V.i, {}), d = cam ? Math.hypot(cam.x - w.x, cam.z - w.z) : 0;
        frameBudget.run('ravenhithe', 1, () => { if (!V.job) start(V); else { build(V); buildWait = TUNE.buildGap; } }, { d }); }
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
    get steps() { return steps.slice(); },
    get people() { return people.map((V) => ({ id: V.P.id, name: V.P.name, x: V.x, z: V.z, built: V.built, visible: V.visible, inside: V.inside, doing: V.doing, moving: V.moving })); },
    person(id) { const V = people.find((q) => q.P.id === id); return V ? { id, x: V.x, z: V.z, visible: V.visible, inside: V.inside, doing: V.doing } : null; },
  };
}

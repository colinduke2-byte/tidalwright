// Tidewright: the green that Gullhaven sits in, and the working ground along its two bare stretches of shore.
// town-yards.js fills the ground between the houses with low things (gardens, walls, terraces); this file gives the town height:
// wind-bent trees behind and between the houses and up both sides of the combe, hedgebanks climbing between the plots, gorse and
// bramble, ivy on the old walls; and by the water a boat park, a winch, net boxes, coal, a drying green, thrift, sea beet and reeds.
//
// Two halves, as in town-yards.js, so a test can check the first without drawing (tests/town/green-node.mjs):
//   planGreen(L, H, yards) -> plan      where everything stands. Pure: the layout, the ground and the yards' plan. planGreenSteps: the same as a generator.
//   buildGreenSteps(K, plan, out)       draws it into the town's merged solid mesh (no new draw calls); out.obstacles / out.boxes get what is solid
//   buildGreenFar(K, plan)              the trees and hedges as a few faces each, in the same place and colours, for the far town and the shadow proxy
//
// The rules for a tree: its trunk keeps off streets, doors, spots, lamps, walls, beds and ways as every solid thing in the yards does; its
// crown is a list of clumps, and each clump keeps 2.6 m over any way people walk, clear of roofs, lamps, the working buildings' fronts
// (their signs) and the line of sight from the lookout's telescope to the harbour. A tree that breaks a rule is moved a little or left out.
import * as Kit from './town-kit.js';
import * as TP from './town-plan.js';
import { craftAt } from './npcboats.js';   // the boats drawn up and turned over
import { makeClear, rectDist } from './town-yards.js';
import { mass } from './town-leaves.js';   // the crowns as leaves (the near town only)

const { hash, lin, vnoise, PAL, prop } = Kit;
const mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k], mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const WIND = [0.83, -0.56];   // the prevailing wind blows this way (town-yards.js: from the south-west): crowns stream with it
const GREENS = {
  sycamore: ['#4d7634', '#5b8439', '#446b30', '#6b9241'].map(lin), elm: ['#467338', '#54813e', '#3d6633', '#638d43'].map(lin), pine: ['#375f42', '#426d4b', '#305540', '#4f7852'].map(lin),
  thorn: ['#50702f', '#5f7f38', '#456329', '#6d8a42'].map(lin), tamarisk: ['#7b9a72', '#8ba881', '#6d8c66', '#a99c8c'].map(lin), hedge: ['#46692f', '#557a36', '#3c5c2b', '#648a3e'].map(lin),
};
const BARK = { sycamore: lin('#6f665a'), elm: lin('#57493b'), pine: lin('#6e4b3a'), thorn: lin('#5a4e42'), tamarisk: lin('#5f4638') };
const GORSE = lin('#efc031'), GORSEG = lin('#4c6a2c'), BRAMBLE = lin('#41592c'), THRIFT = lin('#e08aa6'), THRIFTG = lin('#6d8a55'), BEET = lin('#4f7d3a'), BEET2 = lin('#6a9148'), REED = lin('#8f9a55'), REED2 = lin('#a9a067');
const IVY = ['#3f6431', '#4b7238', '#385a2d'].map(lin), COAL = lin('#1f2123'), TARRED = lin('#35312f'), HULLS = ['#2f5f7a', '#c8513d', '#5f8a6a', '#e0c36a', '#d8d2c4'].map(lin);

// ───────────────────────── the data ─────────────────────────
// Trees with a place of their own: [kind, u, v, size] in the harbour frame (m); each may move up to 3.5 m to find room.
export const TREES = [
  // by the square, up the combe and round the school: the ones that stand on the skyline
  ['sycamore', -32, -13.5, 1.05], ['sycamore', -53, -15, 1.1], ['sycamore', -19.5, 23, 1], ['elm', -50, 25, 1], ['elm', -58.6, 17, 0.95],
  ['pine', -110, 14, 1.05], ['pine', -111.5, 5, 0.95], ['pine', -96, 21, 1.1], ['sycamore', -90, -17, 1], ['pine', -103, -15, 1.05], ['pine', -86, 17, 0.9],
  // behind the west bank row and the top of the back lane
  ['pine', 57, -80, 1.05], ['sycamore', 23.8, -78, 1.1], ['elm', 36.5, -80, 1.05], ['sycamore', 45.4, -81, 0.88], ['sycamore', 79, -69, 1], ['elm', 12.5, -54, 0.9], ['sycamore', 3.5, -58.6, 1], ['sycamore', 26, -62, 0.8],
  // among the terraces, so that the slope behind the tavern and the loft is wooded
  ['sycamore', 8, -63.6, 1.05], ['elm', 16.5, -68.2, 1.12], ['elm', 11, -58.6, 0.95], ['sycamore', 66, -74, 1.05],
  // the head of the inlet and the east bank
  ['sycamore', -9.5, -34, 0.95], ['tamarisk', -10.6, -25, 1], ['tamarisk', -4.6, 38, 1], ['sycamore', -8, 52, 1], ['thorn', 6, 60, 1.05], ['tamarisk', 14, 52, 1], ['pine', -7, 63, 0.95], ['sycamore', -8.6, 44.6, 1.05], ['sycamore', -14.5, -20.8, 1.12], ['sycamore', -25, -20.6, 1.05], ['sycamore', 4, 56, 1], ['sycamore', 2, 64, 1.05], ['elm', -5, 58, 0.95],
];
// Then the ground between is filled: a jittered grid over the built-up ground, the kind by where it is, up to `most` more.
export const FILL = { step: 4.6, apart: 5.6, most: 12 };
const kindAt = (u, v, h) => (u < -84 ? (h < 0.5 ? 'pine' : h < 0.8 ? 'sycamore' : 'thorn') : u < -10 ? (h < 0.42 ? 'sycamore' : h < 0.75 ? 'elm' : 'thorn') : v < -40 ? (h < 0.4 ? 'elm' : h < 0.7 ? 'sycamore' : h < 0.85 ? 'pine' : 'thorn') : v < 0 ? (h < 0.5 ? 'thorn' : 'tamarisk') : h < 0.25 ? 'sycamore' : h < 0.65 ? 'thorn' : 'tamarisk');
// Hedgebanks: [u, v] from and to. What does not fit is left out, as a gap in the hedge.
export const HEDGES = [
  [[-13, -22.9], [-38, -22.9]], [[-21.6, -16.8], [-21.6, -22.9]], [[-50, -22.9], [-74, -22.9]], [[-70.6, -11], [-70.8, -22.9]], [[-58, -13], [-58, -22.9]], [[-86.5, -16], [-86.5, -22.9]], [[-86.5, -22.9], [-111, -22.9]], [[-112.6, -21], [-112.6, 24]],
  [[-12, 26.8], [-20, 26.9]], [[-19.4, 17.5], [-19.6, 26.9]], [[-36, 26.9], [-50, 26.9]], [[-70.4, 13], [-70.4, 26.9]], [[-60, 26.9], [-92, 26.9]], [[-84.6, 11], [-85, 26.9]], [[-94, 25], [-111, 26]], [[-60, 17], [-60, 26.9]],
  [[1, -57], [1, -80]], [[36.4, -73], [36.4, -81.1]], [[45.4, -75], [45.4, -81.1]], [[55, -72], [55, -81.1]], [[24, -81.1], [56, -81.1]], [[24, -66], [24, -80]], [[1, -28.8], [-10, -39]],
  [[-9, 67], [14, 67]], [[14, 58], [14, 66]], [[-9.2, 46], [-9.2, 66]], [[35.6, 58], [35.6, 67]], [[45, 61.5], [45, 67]], [[36, 67], [54, 67]],
];
// The two bare stretches: [what, u, v, turn from the inlet's own line (radians), slack: how far it may move to find room (m)].
export const SHORE = [
  // west, between the net loft and the head of the inlet: the boat park
  ['crabber', -6.6, -31.5, 0.25, 2.5], ['gig', -6.4, -16.6, 1.35, 2.5], ['upturned', -9.6, -20.6, 1.2, 2.5, 1], ['winch', -10.4, -8.6, 0, 1.5], ['spars', -10.6, -29, 0.12, 2.5], ['anchors', -4.6, -25.8, 0.5, 2],
  // east, between the head and the slip
  ['netbox', -9, 29.4, -0.3, 2.5], ['netbox', -7.4, 34.2, -0.42, 2.5], ['drying', -3.4, 43.6, 0.2, 3], ['drying', -3, 47.6, 0.25, 3], ['upturned', 3.4, 38.6, 0.9, 2.5, 2], ['upturned', 5.4, 41.4, 1.0, 2.5, 4], ['spars', 6.6, 47.6, 0.55, 3], ['coal', 1.4, 34.6, -0.4, 3],
];
const SIZE = { crabber: [1.5, 3.3, 2.6], gig: [0.95, 2.75, 1.3], upturned: [0.75, 1.8, 0.7], winch: [0.95, 0.75, 1.1], spars: [0.7, 2.4, 0.8], coal: [1.5, 1.1, 1], netbox: [1.75, 0.75, 1.9], drying: [2.7, 0.12, 2], anchors: [0.8, 0.8, 0.7] };

// ───────────────────────── growing a tree ─────────────────────────
/** One tree as numbers: limbs [x0, y0, z0, x1, y1, z1, t0, t1] and clumps [x, y, z, across, up, tone], in the world. */
export function grow(kind, x, y, z, s, sd) {
  const limbs = [], clumps = [], [wx, wz] = WIND, h1 = hash(sd, 1, 201), h2 = hash(sd, 2, 201), a0 = h1 * 6.28;
  // d: downwind, c: across the wind, both in metres from the foot
  const p = (d, c, yy) => [x + wx * d - wz * c, y + yy, z + wz * d + wx * c], limb = (a, b, t0, t1) => limbs.push([...a, ...b, t0, t1]), clump = (d, c, yy, r, ry, i) => { const q = p(d, c, yy); clumps.push([q[0], q[1], q[2], r, ry, Math.floor(hash(sd, i, 202) * 4)]); };
  if (kind === 'sycamore') {   // a broad dome, shorn low on the weather side and drawn out to leeward
    const h = 9.6 * s * (0.92 + 0.16 * h2), R = 3.1 * s, fork = p(0.5 * s, 0, h * 0.34), foot = p(0, 0, -0.3); limb(foot, fork, 0.44 * s, 0.3 * s);
    for (let i = 0; i < 9; i++) { const a = a0 + i * 2.4, q = i === 0 ? 0 : Math.sqrt((i + 0.4) / 9), d = Math.cos(a) * q * R, c = Math.sin(a) * q * R * 0.95, r = s * (2.1 - 0.55 * q + 0.35 * (hash(sd, i, 203) - 0.5)); clump(1.0 * s + d * (d > 0 ? 1.2 : 0.85), c, h * (0.83 - 0.27 * q * q + 0.045 * d / s) + (hash(sd, i, 204) - 0.5) * 0.5, r, r * 0.74, i); }
    for (const i of [1, 4, 6, 8]) { const q = clumps[i]; limb(fork, [q[0], q[1] - q[4] * 0.3, q[2]], 0.2 * s, 0.08 * s); }   // each limb ends in a clump, never in the air
  } else if (kind === 'elm') {   // the Cornish elm: tall and narrow, its head nodding downwind
    const h = 11 * s * (0.9 + 0.2 * h2), m = p(0.5 * s, 0.1, h * 0.45), t = p(1.5 * s, 0, h * 0.86); limb(p(0, 0, -0.3), m, 0.38 * s, 0.26 * s); limb(m, t, 0.24 * s, 0.08 * s);
    for (let i = 0; i < 8; i++) { const k = i / 7, a = a0 + i * 2.4, w = s * (i === 7 ? 0 : 1.05 * Math.sin(0.5 + 2.2 * k)), r = s * (1.6 - 0.45 * k + 0.4 * (hash(sd, i, 203) - 0.5)); clump(s * (0.45 + 1.35 * k * k) + Math.cos(a) * w, Math.sin(a) * w, h * (0.4 + 0.54 * k), r, r * 0.92, i); }
    if (h1 > 0.4) limb(p(0.3 * s, 0, h * 0.3), p(0.4 * s + Math.cos(a0) * 1.2, Math.sin(a0) * 1.2, h * 0.44), 0.14 * s, 0.07 * s);
  } else if (kind === 'pine') {   // the Cornish pine: a long bare stem and flat dark shelves streaming to leeward
    const h = 12 * s * (0.9 + 0.2 * h2), m = p(0.9 * s, 0.2, h * 0.5), t = p(2.5 * s, 0, h * 0.92); limb(p(0, 0, -0.3), m, 0.38 * s, 0.27 * s); limb(m, t, 0.26 * s, 0.1 * s);
    for (let i = 0; i < 7; i++) { const k = i / 6, a = a0 + i * 2.2, w = s * (1.5 - 0.9 * k), r = s * (1.85 - 0.5 * k + 0.5 * (hash(sd, i, 203) - 0.5)), d = s * (1.35 + 1.35 * k) + (0.4 + Math.cos(a)) * w, c = Math.sin(a) * w; clump(d, c, h * (0.61 + 0.36 * k), r, r * 0.4, i); if (i % 2 === 0 && i < 6) limb(p(s * (1.2 + 1.1 * k), 0, h * (0.52 + 0.34 * k)), p(d, c, h * (0.59 + 0.36 * k)), 0.13 * s, 0.06 * s); }
  } else if (kind === 'thorn') {   // a hawthorn cut to a wedge by the wind
    const h = 4.4 * s * (0.85 + 0.3 * h2), m = p(0.6 * s, 0, h * 0.42); limb(p(0, 0, -0.25), m, 0.2 * s, 0.14 * s); limb(m, p(2.0 * s, 0.2, h * 0.72), 0.12 * s, 0.06 * s); limb(m, p(0.7 * s, 0.8 * s, h * 0.6), 0.09 * s, 0.05 * s);
    for (let i = 0; i < 5; i++) { const k = i / 4, r = s * (0.95 + 0.35 * Math.sin(k * 3) + 0.2 * (hash(sd, i, 203) - 0.5)); clump(s * (-0.1 + 2.7 * k), (hash(sd, i, 205) - 0.5) * 1.9 * s, h * (0.52 + 0.33 * k - (i % 2) * 0.09), r, r * 0.62, i); }
  } else {   // tamarisk: several thin stems and a grey-green plume on each
    const h = 3.5 * s * (0.85 + 0.3 * h2);
    for (let i = 0; i < 5; i++) { const a = a0 + i * 1.26, r = (0.5 + 0.35 * hash(sd, i, 206)) * s, d = 0.55 * s + Math.cos(a) * r * 1.5, c = Math.sin(a) * r * 1.5, yy = h * (0.6 + 0.24 * hash(sd, i, 207)); limb(p(Math.cos(a) * 0.12, Math.sin(a) * 0.12, -0.2), p(d * 0.8, c * 0.8, yy), 0.09 * s, 0.045 * s); clump(d, c, yy, 0.78 * s, 0.6 * s, i); if (i % 2) clump(d * 1.35 + 0.25 * s, c * 1.35, yy - 0.34 * s, 0.56 * s, 0.46 * s, i + 9); }
  }
  return { limbs, clumps };
}

// ───────────────────────── the plan ─────────────────────────
export function planGreen(L, H, yards) { const it = planGreenSteps(L, H, yards); let r; while (!(r = it.next()).done); return r.value; }
/**
 * The plan: { trees, hedges, shore, tufts, ivy, boxes, circles }.
 *  trees   { kind, x, z, y, r (trunk), size, seed, limbs, clumps }        hedges  { run, x, z, rot, hw, hd, y, top, seed }
 *  shore   { k, x, z, rot, hw, hd, h, seed, solid } the things on the two stretches      tufts  { k, x, z, y, s } plants a walker brushes through
 */
export function* planGreenSteps(L, H, yards, over = () => false) {
  const clear = makeClear(L, H, yards.plats), plats = yards.plats, trees = [], hedges = [], shore = [], tufts = [], ivy = [], circles = [], boxes = [], missed = [];
  const built = [...yards.boxes.map((b) => ({ x: b.x, z: b.z, ry: b.rot, hw: b.hw, hd: b.hd })), ...plats], beds = yards.drapes.filter((d) => d.col === 'soil'), ways = yards.drapes.filter((d) => d.col === 'slab' || (d.col === 'trod' && d.hd < 1));
  const asRect = (d) => ({ x: d.x, z: d.z, ry: d.rot, hw: d.hw, hd: d.hd }), bedR = beds.map(asRect), wayR = ways.map(asRect), HR = Math.atan2(-L.az, L.ax);   // HR: a box turned so that its local x runs out along the inlet
  const fronts = plats.filter((p) => !p.key.includes(':')).map((p) => { const b = p.b, lz = b.d / 2 + 2.1; return { x: b.x + Math.sin(b.ry) * lz, z: b.z + Math.cos(b.ry) * lz, ry: b.ry, hw: b.w / 2 + 0.6, hd: 2.1, sign: !p.key.startsWith('cottage') }; });
  const near = (R, x, z, d) => R.some((r) => Math.abs(r.x - x) + Math.abs(r.z - z) < d + 24 && rectDist(r, x, z) < d);
  const ring = (x, z, r, fn) => { if (!fn(x, z)) return false; for (let k = 0; k < 8; k++) if (!fn(x + Math.cos(k * 0.7854) * r, z + Math.sin(k * 0.7854) * r)) return false; return true; };
  const ownBox = (x, z, d) => boxes.some((b) => Math.abs(b.x - x) + Math.abs(b.z - z) < d + 8 && rectDist({ x: b.x, z: b.z, ry: b.rot, hw: b.hw, hd: b.hd }, x, z) < d);
  const others = (x, z, d) => yards.circles.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + d) || circles.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + d);
  /** May something round of radius r stand here, with a way left round it? */
  const stands = (x, z, r) => ring(x, z, r, (a, b) => clear(a, b)) && !near(built, x, z, r + 0.8) && !near(wayR, x, z, r + 0.75) && !near(bedR, x, z, r + 0.15) && !near(fronts, x, z, r) && !others(x, z, r + 0.95) && !ownBox(x, z, r + 0.95);
  // what crowns keep off: the ways under them, the lamps, the signs, the roofs, the telescope's view
  const streets = Object.values(L.streets), wayD = (x, z) => streets.reduce((m, S) => Math.min(m, TP.nearestOnLine(S.pts, x, z).d - S.hw), 1e9), sq = L.square, tel = L.look?.tel, eye = tel ? [tel.x, L.look.y + 1.5, tel.z] : null, seen = [];
  if (eye) { for (let u = 20; u <= 120; u += 10) for (const v of [-20, -8, 4, 14]) { const w = L.W(u, v); seen.push([w.x, 0.5, w.z]); } for (const k of ['quayRoot', 'quayEnd', 'slip', 'tavern', 'market']) if (L.spots[k]) seen.push([L.spots[k].x, 1.5, L.spots[k].z]); }
  const blocks = (q) => eye && seen.some((t) => { const d = [t[0] - eye[0], t[1] - eye[1], t[2] - eye[2]], k = clamp(((q[0] - eye[0]) * d[0] + (q[2] - eye[2]) * d[2]) / (d[0] * d[0] + d[2] * d[2]), 0, 1); return Math.hypot(eye[0] + d[0] * k - q[0], eye[2] + d[2] * k - q[2]) < q[3] && eye[1] + d[1] * k < q[1] + q[4] + 0.3; });
  const crownOK = (T) => T.clumps.every((q) => {
    const [x, y, z, r, ry] = q, base = y - ry - H(x, z), [u, v] = L.toUV(x, z);
    if (base < 2.6 && (wayD(x, z) < r + 0.3 || near(wayR, x, z, r * 0.6) || (Math.abs(u - sq.u) < sq.hu + r && Math.abs(v - sq.v) < sq.hv + r))) return false;
    if (near(plats, x, z, r - 0.45) || L.lamps.some((l) => Math.hypot(l.x - x, l.z - z) < r + 3) || fronts.some((f) => f.sign && rectDist(f, x, z) < r)) return false;
    for (const k in L.doors) if (Math.hypot(L.doors[k].fx - x, L.doors[k].fz - z) < r + 1.2) return false;
    if (!TP.keepClear(u, v)) return false;   // the crown's middle stays over the town's own ground
    return !blocks(q);
  });
  const seaward = (x, z) => { const [u, v] = L.toUV(x, z), q = TP.nearestOnLine(L.streets.quay.pts, x, z), [, b] = L.toUV(q.x, q.z); return u > -7.5 && Math.abs(v) < Math.abs(b) + 0.5; };   // the hard and the water side of the quay street stay open
  const fruit = yards.items.filter((q) => q.k === 'tree');   // the yards' own trees keep their crowns to themselves
  const plant = (kind, u, v, s, slack, apart) => {
    for (let k = 0; k < (slack ? 14 : 1); k++) {
      const a = k * 2.4, d = slack * Math.sqrt(k / 13), w = L.W(u + Math.cos(a) * d, v + Math.sin(a) * d), sd = Math.round(w.x * 7 + w.z * 3), size = s, r = (kind === 'thorn' ? 0.24 : kind === 'tamarisk' ? 0.42 : 0.42) * size;
      if (seaward(w.x, w.z) || !stands(w.x, w.z, r) || trees.some((t) => Math.hypot(t.x - w.x, t.z - w.z) < apart * (t.small || kind === 'thorn' || kind === 'tamarisk' ? 0.7 : 1)) || fruit.some((t) => Math.hypot(t.x - w.x, t.z - w.z) < 3.2)) continue;
      const y = Math.min(H(w.x + r, w.z), H(w.x - r, w.z), H(w.x, w.z + r), H(w.x, w.z - r)), T = grow(kind, w.x, y, w.z, size, sd); if (!crownOK(T)) continue;
      trees.push({ kind, x: w.x, z: w.z, y, r, size, seed: sd, small: kind === 'thorn' || kind === 'tamarisk', ...T }); circles.push({ x: w.x, z: w.z, r }); return true;
    }
    return false;
  };
  const spot = (u, v, rot, hw, hd) => { const w = L.W(u, v), c = Math.cos(rot), s = Math.sin(rot), n = Math.ceil(hw / 0.4), m = Math.ceil(hd / 0.4); let lo = 1e9, hi = -1e9; for (let i = -n; i <= n; i++) for (let j = -m; j <= m; j++) { if (Math.abs(i) !== n && Math.abs(j) !== m) continue; const a = hw * i / n, b = hd * j / m, x = w.x + a * c + b * s, z = w.z - a * s + b * c; if (!clear(x, z) || near(built, x, z, 1.0) || near(wayR, x, z, 0.7) || near(bedR, x, z, 0.1) || others(x, z, 0.95) || ownBox(x, z, 0.95)) return null; const h = H(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); } return { x: w.x, z: w.z, lo, hi }; };

  if (over()) yield 'green:plan';
  // 1. the two stretches of shore come first: the boats need the level ground
  for (const [k, u, v, turn, slack, style] of SHORE) {
    const [hw, hd, h] = SIZE[k], rot = HR + Math.PI / 2 + turn;
    for (let i = 0; i < 16; i++) { if (over()) yield 'green:plan'; const a = i * 2.4, d = slack * Math.sqrt(i / 15), q = spot(u + Math.cos(a) * d, v + Math.sin(a) * d, rot, hw, hd); if (!q || q.hi - q.lo > 0.9) continue; const it = { k, x: q.x, z: q.z, rot, hw, hd, y: q.lo, yh: q.hi, h, style: style ?? 0, seed: shore.length }; shore.push(it); if (k === 'drying') for (const e of [-1, 1]) circles.push({ x: q.x + Math.cos(rot) * e * hw, z: q.z - Math.sin(rot) * e * hw, r: 0.14, of: k }); else boxes.push({ x: q.x, z: q.z, rot, hw, hd, top: q.hi + h }); break; }
    if (over()) yield 'green:plan';
  }
  // 2. the trees with a place, then the hedgebanks, then trees in what is left
  for (const [k, u, v, s] of TREES) { if (!plant(k, u, v, s, 3.5, 4.5)) missed.push([k, u, v]); if (over()) yield 'green:plan'; }
  for (const [ri, [a, b]] of HEDGES.entries()) {
    const A = L.W(...a), B = L.W(...b), dx = B.x - A.x, dz = B.z - A.z, len = Math.hypot(dx, dz), n = Math.ceil(len / 1.9), rot = Math.atan2(-dz, dx), hd = 0.55, hw = len / n / 2; let run = null; const mine = [], c = Math.cos(rot), s = Math.sin(rot), nx = -dz / len, nz = dx / len;
    for (let i = 0; i < n; i++) {
      if (over()) yield 'green:plan';
      const t = (i + 0.5) / n, off = Math.sin(i * 0.55 + ri) * 0.1, x = A.x + dx * t + nx * off, z = A.z + dz * t + nz * off; let ok = true, lo = 1e9, hi = -1e9;
      for (const e of [-1, 0, 1]) for (const f of [-1, 1]) { const px = x + e * hw * c + f * hd * s, pz = z - e * hw * s + f * hd * c, h = H(px, pz); lo = Math.min(lo, h); hi = Math.max(hi, h); if (ok && (!clear(px, pz) || near(built, px, pz, 0.95) || near(wayR, px, pz, 0.7) || near(bedR, px, pz, 0.1) || others(px, pz, 0.9) || boxes.some((q) => q.hedge !== ri && Math.abs(q.x - px) + Math.abs(q.z - pz) < 10 && rectDist({ x: q.x, z: q.z, ry: q.rot, hw: q.hw, hd: q.hd }, px, pz) < 0.95))) ok = false; }
      if (!ok) { run = null; continue; } run ??= { list: [] }; if (!run.list.length) mine.push(run); run.list.push({ run: ri * 100 + mine.length, i, x, z, rot, hw: hw + 0.02, hd, y: lo, yh: hi, top: hi + 1.45 + 0.45 * vnoise(x * 0.3, z * 0.3, 31), seed: ri * 100 + i });
    }
    for (const r of mine) if (r.list.length >= 3) { r.list.forEach((q, i) => { q.cap = [i === 0, i === r.list.length - 1]; hedges.push(q); }); for (let i = 0; i < r.list.length; i += 3) { const g = r.list.slice(i, i + 3), p = g[0], q = g[g.length - 1]; boxes.push({ x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, rot, hw: hw * g.length, hd: hd + 0.12, top: Math.max(...g.map((e) => e.top)), hedge: ri }); } }
    if (over()) yield 'green:plan';
  }
  let more = 0; const cand = [];
  for (const [u0, u1, v0, v1] of TP.BUILT) for (let u = u0 + 1.5; u < u1 - 1; u += FILL.step) for (let v = v0 + 1.2; v < v1 - 1; v += FILL.step) { const h = hash(u, v, 211); cand.push([u + (hash(u, v, 212) - 0.5) * 3, v + (hash(u, v, 213) - 0.5) * 3, h, hash(u, v, 214)]); }
  cand.sort((a, b) => a[3] - b[3]);   // in no order one can see
  for (const [u, v, h, e] of cand) { if (more >= FILL.most) break; const k = kindAt(u, v, h); if (plant(k, u, v, 0.78 + 0.34 * hash(e, h, 215), 0, FILL.apart)) more++; if (over()) yield 'green:plan'; }
  // 3. gorse and bramble at the hedges' feet and on the rough ground
  for (const q of hedges) { if (over()) yield 'green:plan'; if (hash(q.seed, 221) < 0.3) { const e = hash(q.seed, 222) < 0.5 ? -1 : 1, x = q.x + Math.sin(q.rot) * e * 0.85, z = q.z + Math.cos(q.rot) * e * 0.85; if (clear(x, z) && !near(built, x, z, 0.8) && !near(wayR, x, z, 0.7) && !near(bedR, x, z, 0.3)) tufts.push({ k: hash(q.seed, 223) < 0.45 ? 'gorse' : 'bramble', x, z, y: H(x, z), s: 0.8 + 0.5 * hash(q.seed, 224) }); } }
  // 4. the shingle bank and the head of the inlet: thrift, sea beet, a few reeds where the stream comes down
  const Q = L.streets.quay.pts; let k = 0;
  for (let u = -11; u < 30; u += 1.15) for (let v = -44; v < 48; v += 1.15) {
    if (over()) yield 'green:plan';
    const a = u + (hash(u, v, 231) - 0.5), b = v + (hash(u, v, 232) - 0.5), w = L.W(a, b), g = H(w.x, w.z), d = TP.nearestOnLine(Q, w.x, w.z).d - L.streets.quay.hw, r = hash(u, v, 233); if (g < 0.35 || g > 1.9 || d < 1.0 || d > 6.5 || !TP.keepClear(a, b)) continue;
    const reed = Math.abs(b) < 26 && Math.abs(b) > 5.5 && g < 0.95 && r < 0.3; if (!reed && r > (g < 1.3 ? 0.22 : 0.1)) continue;
    if (L.hard.boats.some(([p, q]) => Math.hypot(a - p, b - q) < 2.6) || Object.values(L.spots).some((s) => Math.hypot(s.x - w.x, s.z - w.z) < 2.4) || (L.slip && TP.nearestOnLine([{ x: L.slip.x0, z: L.slip.z0 }, { x: L.slip.x1, z: L.slip.z1 }], w.x, w.z).d < 3.2) || near(plats, w.x, w.z, 0.3) || near(wayR, w.x, w.z, 0.35) || near(built, w.x, w.z, 0.5) || wayD(w.x, w.z) < 0.8 || ownBox(w.x, w.z, 0.2) || L.net.nodes.some((n) => Math.hypot(n.x - w.x, n.z - w.z) < 1.4)) continue;
    tufts.push({ k: reed ? 'reed' : k++ % 5 < 3 ? 'thrift' : 'beet', x: w.x, z: w.z, y: g, s: 0.75 + 0.5 * hash(u, v, 234) });
  }
  if (over()) yield 'green:plan';
  // 5. ivy over some of the old walls
  for (const q of yards.items) if (q.k === 'wall' && (q.style === 'dry' || q.style === 'white') && vnoise(q.x * 0.22, q.z * 0.22, 41) > 0.6 && hash(q.seed, 270) < 0.42) ivy.push(q);
  return { trees, hedges, shore, tufts, ivy, boxes, circles, missed };
}
/** The one plan of a layout, for the near and the far town. */
export function* greenOf(L, H, yards, over) { if (!L.green) { const p = yield* planGreenSteps(L, H, yards, over); L.green ??= p; } return L.green; }

// ───────────────────────── drawing it ─────────────────────────
const PHI = (1 + Math.sqrt(5)) / 2, ICO = [[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]].map((v) => v.map((c) => c / Math.hypot(1, PHI)));
const ICOF = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
/** A clump of leaves: a knobbly twenty-sided lump, no two alike, flatter underneath. */
function clump(P, x, y, z, r, ry, seed, col) {
  if (P.leaves) return mass(P, x, y, z, r, ry, r > 0.6 ? 7 : 5, col(x, y), { cells: ['bushy'], sway: 0.015, belly: 0.8 });
  const V = ICO.map((v, i) => { const k = 0.8 + 0.42 * hash(seed, i, 241), yy = v[1] < 0 ? v[1] * 0.72 : v[1]; return [x + v[0] * r * k, y + yy * ry * (0.86 + 0.3 * hash(seed, i, 242)), z + v[2] * r * k]; });
  for (const [a, b, c] of ICOF) P.tri(V[a], V[b], V[c], col);
}
/** A limb: a tapering stem of n sides between two points. */
function limb(P, q, n, col) {
  const [x0, y0, z0, x1, y1, z1, t0, t1] = q, at = (k, t, x, y, z) => { const a = k / n * Math.PI * 2; return [x + Math.cos(a) * t, y, z + Math.sin(a) * t]; };
  for (let k = 0; k < n; k++) P.quad(at(k + 1, t0, x0, y0, z0), at(k, t0, x0, y0, z0), at(k, t1, x1, y1, z1), at(k + 1, t1, x1, y1, z1), mulc(col, 0.85 + 0.3 * hash(k, t0 * 9, x0)));
}
const span = (T) => { let lo = 1e9, hi = -1e9; for (const q of T.clumps) { lo = Math.min(lo, q[1] - q[4]); hi = Math.max(hi, q[1] + q[4]); } return [lo, hi]; };
/** The leaf colour at a height: deep in the shade under the crown, bright on top. */
const leafC = (base, lo, hi, y0, ry) => (x, y) => mulc(base, 0.78 + 0.26 * clamp((y - lo) / (hi - lo), 0, 1) + 0.2 * clamp((y - y0) / ry, -1, 1));
function drawTree(P, T) {
  const G = GREENS[T.kind], [lo, hi] = span(T), n = T.small ? 3 : 5;
  T.limbs.forEach((q, i) => limb(P, q, i === 0 ? n : T.small ? 3 : 4, BARK[T.kind]));
  if (P.leaves) {   // the near town: leaf cards, as every other tree of the islands has
    for (const q of T.clumps) mass(P, q[0], q[1], q[2], q[3] * 1.04, q[4] * 1.02, T.small ? 10 : T.kind === 'pine' ? 14 : 17, mulc(G[q[5]], 0.86 + 0.2 * clamp((q[1] - lo) / (hi - lo), 0, 1)), { cells: ['bushy'], size: [q[3] * 0.62, q[3] * 0.92], sway: 0.045 });
    return;
  }
  T.clumps.forEach((q, i) => clump(P, q[0], q[1], q[2], q[3], q[4], T.seed + i * 13, leafC(G[q[5]], lo, hi, q[1], q[4])));
}
/** A length of hedgebank: an earth bank faced with turf and stone, and the hedge on top of it, uneven as a hand-laid one is. */
const BANK = [[1.05, -0.3], [0.78, 0.55], [1.05, 0.82], [0.5, 1.16], [-0.5, 1.12], [-1.05, 0.82], [-0.78, 0.55], [-1.05, -0.3]];
function drawHedge(P, q) {
  const c = Math.cos(q.rot), s = Math.sin(q.rot), h = q.top - q.y, ring = (e) => { const u = e * q.hw, X = q.x + u * c, Z = q.z - u * s, kx = Math.round(X * 4), kz = Math.round(Z * 4); return BANK.map(([a, b], i) => { const w = i > 1 && i < 6 ? 0.42 : 0.12, j = 1 + (hash(kx + i, kz, 251) - 0.5) * w, y = b <= 0 ? q.y + b : b < 0.6 ? q.yh + 0.5 + 0.12 * j : q.y + h * (0.62 + (b - 0.72) * 0.8) * (1 + (hash(kx, kz + i, 252) - 0.5) * 0.2); return [X + a * q.hd * j * s, y, Z + a * q.hd * j * c]; }); };
  if (P.leaves) for (const e of [-0.5, 0.5]) mass(P, q.x + e * q.hw * c, q.y + h * 0.72, q.z - e * q.hw * s, Math.max(q.hw * 0.66, q.hd * 1.25), h * 0.36, 9, mulc(GREENS.hedge[Math.floor(hash(q.seed, e, 258) * 4)], 0.98), { size: [0.5, 0.8], cells: ['bushy'], belly: 0.3, core: 0, sway: 0.012, small: true });   // the hand-laid top is leaves, not a shorn block
  const A = ring(-1), B = ring(1), leaf = (k) => { const g = GREENS.hedge[Math.floor(hash(q.seed, k >> 1, 253) * 4)]; return (x, y) => mulc(g, 0.62 + 0.42 * clamp((y - q.yh - 0.5) / (h - 0.4), 0, 1)); }, bank = (x, y, z) => mixc(mulc(PAL.stoneD, 0.95), GREENS.hedge[1], 0.35 + 0.5 * vnoise(x * 1.2, z * 1.2, 5));
  for (let k = 0; k + 1 < BANK.length; k++) P.quad(A[k], B[k], B[k + 1], A[k + 1], k === 0 || k === 6 ? bank : leaf(k));
  for (const [R, e] of [[A, 0], [B, 1]]) if (q.cap[e]) for (let k = 1; k + 1 < R.length; k++) { if (e) P.tri(R[0], R[k + 1], R[k], bank); else P.tri(R[0], R[k], R[k + 1], bank); }
  if (hash(q.seed, 254) < 0.17) { const x = q.x + (hash(q.seed, 255) - 0.5) * q.hw, z = q.z + (hash(q.seed, 256) - 0.5) * q.hw, y = q.top - 0.15, g = GREENS.hedge[Math.floor(hash(q.seed, 257) * 4)]; clump(P, x, y, z, 0.62, 0.55, q.seed, leafC(g, y - 1, y + 0.5, y, 0.5)); }   // a stem let grow
}
const dots = (P, x, y, z, r, n, seed, size, col) => { for (let i = 0; i < n; i++) { const a = i * 2.4 + seed, k = 0.45 + 0.5 * hash(seed, i, 261); P.lathe(x + Math.cos(a) * r * k, y - r * 0.5 * k * k, z + Math.sin(a) * r * k, [[size, 0], [0, size * 1.1]], 3, col); } };
const TUFT = {
  gorse(P, q, sd) { const r = 0.62 * q.s; clump(P, q.x, q.y + 0.4 * q.s, q.z, r, 0.62 * q.s, sd, leafC(GORSEG, q.y - 0.3, q.y + 1, q.y + 0.4, 0.6)); dots(P, q.x, q.y + 0.95 * q.s, q.z, r * 0.95, 5, sd, 0.1, GORSE); },
  bramble(P, q, sd) { clump(P, q.x, q.y + 0.18, q.z, 0.75 * q.s, 0.5 * q.s, sd, leafC(BRAMBLE, q.y - 0.2, q.y + 0.6, q.y + 0.2, 0.5)); },
  thrift(P, q, sd) { P.lathe(q.x, q.y - 0.03, q.z, [[0.27 * q.s, 0], [0, 0.17]], 5, THRIFTG); dots(P, q.x, q.y + 0.19, q.z, 0.2 * q.s, 3, sd, 0.05, THRIFT); },
  beet(P, q, sd) { for (let i = 0; i < 5; i++) { const a = i * 1.26 + sd, c = Math.cos(a), s = Math.sin(a), l = q.s * (0.3 + 0.16 * hash(sd, i, 262)), t = [q.x + c * l, q.y + 0.1 + 0.1 * hash(sd, i, 263), q.z + s * l], e = [q.x + c * l * 0.55 + s * 0.13, q.y + 0.17, q.z + s * l * 0.55 - c * 0.13], f = [q.x + c * l * 0.55 - s * 0.13, q.y + 0.17, q.z + s * l * 0.55 + c * 0.13]; P.tri([q.x, q.y, q.z], f, e, i % 2 ? BEET : BEET2); P.tri(f, t, e, i % 2 ? BEET : BEET2); } },
  reed(P, q, sd) {   // a stand of blades bent by the wind, a few with a plume
    for (let i = 0; i < 15; i++) { const a = i * 2.4 + sd, r = 0.38 * q.s * Math.sqrt(i / 15), x = q.x + Math.cos(a) * r, z = q.z + Math.sin(a) * r, h = q.s * (0.6 + 0.55 * hash(sd, i, 264)), w = 0.05, dx = Math.sin(a * 1.7) * w, dz = Math.cos(a * 1.7) * w, t = [x + WIND[0] * 0.2 * h + Math.cos(a) * 0.1, q.y + h, z + WIND[1] * 0.2 * h + Math.sin(a) * 0.1], c = mulc(i % 3 ? REED : REED2, 0.85 + 0.3 * hash(sd, i, 265)); P.tri([x - dx, q.y - 0.05, z - dz], [x + dx, q.y - 0.05, z + dz], t, c); P.tri([x + dx, q.y - 0.05, z + dz], [x - dx, q.y - 0.05, z - dz], t, c); if (i % 4 === 0) P.lathe(t[0], t[1] - 0.12, t[2], [[0.045, 0], [0, 0.24]], 3, REED2); }
  },
};
/** Ivy grown over the top of a wall piece: a low lump astride the coping, spilling down both faces. */
function drawIvy(P, q) { const u = (hash(q.seed, 271) - 0.5) * q.hw, c = Math.cos(q.rot), s = Math.sin(q.rot), y = q.top - 0.14; clump(P, q.x + u * c, y, q.z - u * s, 0.46 + 0.16 * hash(q.seed, 272), 0.36 + 0.2 * hash(q.seed, 273), q.seed + 400, leafC(IVY[Math.floor(hash(q.seed, 274) * 3)], y - 0.5, y + 0.4, y, 0.4)); }
/** A boat's chocks and the shores that hold her upright: k is the height of her keel. */
function shores(P, hd, wide, k, y) { for (const z of [-hd * 0.45, 0, hd * 0.45]) P.box(0, y + k / 2 - 0.12, z, 0.9, k + 0.2, 0.24, mulc(PAL.woodD, 1.1), { skip: '-y' }); for (const e of [-1, 1]) for (const z of [-hd * 0.36, hd * 0.3]) P.beam([e * (wide + 0.42), y - 0.1, z], [e * wide * 0.92, y + k + wide * 0.72, z], 0.09, PAL.woodL); }
const DRAW = {   // each in its own frame, y measured from the ground at its lowest corner
  crabber(P, q) { const k = 0.95 + (q.yh - q.y) * 0.5; P.push(0, k, 0); craftAt(P, 'crabber', HULLS[0], 61); P.pop(); shores(P, 3, 1.05, k - 0.45, 0); P.beam([1.35, -0.05, -1.7], [1.18, k + 0.95, -1.5], 0.06, PAL.woodL); P.beam([1.7, -0.05, -1.5], [1.42, k + 0.95, -1.3], 0.06, PAL.woodL); for (let i = 1; i < 6; i++) P.beam([1.35 - i * 0.03, i * 0.3, -1.7 + i * 0.035], [1.7 - i * 0.05, i * 0.3, -1.5 + i * 0.035], 0.04, PAL.woodL); },
  gig(P, q) { const k = 0.6 + (q.yh - q.y) * 0.5; P.push(0, k, 0, 0, 0, 0.03); craftAt(P, 'gig', HULLS[(q.seed + 2) % 5], 62 + q.seed, { bare: true }); P.pop(); shores(P, 2.4, 0.6, k - 0.15, 0); P.beam([0.25, k + 0.36, -2.0], [0.2, k + 0.42, 1.6], 0.05, PAL.woodL); P.beam([-0.2, k + 0.36, -1.8], [-0.26, k + 0.42, 1.8], 0.05, PAL.woodL); },
  upturned(P, q) { const y = q.yh - q.y; for (const z of [-0.8, 0.85]) P.box(0, y * 0.5 + 0.05, z, 1.3, 0.24 + y, 0.16, PAL.woodD, { skip: '-y' }); P.push(0, 0.78 + y, 0, 0, 0.03, Math.PI + 0.02); craftAt(P, 'punt', HULLS[q.style % 5], 70 + q.seed, { bare: true }); P.pop(); P.beam([0, 0.99 + y, -1.55], [0, 0.95 + y, 1.2], 0.07, PAL.woodD, 0.08); },
  winch(P, q) { const y = q.yh - q.y; for (const e of [-1, 1]) { P.box(e * 0.62, 0.45 + y / 2, 0, 0.16, 1.1 + y, 0.2, PAL.woodD, { skip: '-y' }); P.beam([e * 0.62, -0.05, -0.62], [e * 0.62, y + 0.72, 0], 0.12, PAL.woodD); P.beam([e * 0.62, -0.05, 0.62], [e * 0.62, y + 0.72, 0], 0.12, PAL.woodD); P.beam([e * 0.72, y + 0.8, 0], [e * 0.84, y + 0.42, 0.34], 0.05, PAL.iron); P.beam([e * 0.84, y + 0.42, 0.34], [e * 1.02, y + 0.42, 0.34], 0.05, PAL.woodL); } P.box(0, 0.08 + y / 2, 0, 1.5, 0.16 + y, 1.3, PAL.wood, { skip: '-y' }); P.push(-0.55, y + 0.8, 0, 0, 0, -Math.PI / 2); P.lathe(0, 0, 0, [[0.27, 0], [0.27, 0.08], [0.16, 0.1], [0.19, 0.55], [0.16, 1.0], [0.27, 1.02], [0.27, 1.1]], 8, (x, yy, z) => mulc(PAL.rope, 0.75 + 0.3 * hash(Math.floor(x * 14), Math.floor(z * 14)))); P.pop(); },
  spars(P, q) { const y = q.yh - q.y + 0.35; for (const z of [-1.5, 0, 1.5]) P.box(0, y / 2 - 0.1, z, 1.2, y + 0.2, 0.18, PAL.woodD, { skip: '-y' }); for (let i = 0; i < 6; i++) { const r = 0.075 + 0.03 * hash(q.seed, i, 281), low = i < 4; P.push(low ? (i - 1.5) * 0.26 : (i - 4.5) * 0.25, y + (low ? r : 0.27), (hash(q.seed, i, 282) - 0.5) * 0.4, 0, Math.PI / 2); P.lathe(0, -2.2, 0, [[0, 0], [r * 0.7, 0], [r, 0.8], [r, 3], [r * 0.6, 4.4], [0, 4.4]], 5, mulc(PAL.woodL, 0.75 + 0.4 * hash(q.seed, i, 283))); P.pop(); } },
  coal(P, q) {   // a boarded bay on three sides and the heap in it, a shovel stuck in the top
    const y = q.yh - q.y, W = q.hw - 0.06, D = q.hd - 0.06; for (let r = 0; r < 3; r++) { const yy = 0.14 + r * 0.3 + y * 0.5, c = mulc(PAL.wood, 0.75 + 0.3 * hash(r, q.seed, 284)), hh = r ? 0.27 : 0.27 + y; P.box(0, yy, -D, W * 2, hh, 0.07, c); for (const e of [-1, 1]) P.box(e * W, yy, 0, 0.07, hh, D * 2, c); } for (const e of [-1, 1]) for (const f of [-1, 1]) P.box(e * W, 0.45 + y / 2, f * D, 0.13, 1.2 + y, 0.13, PAL.woodD, { skip: '-y' });
    const n = 9, top = [0.1, y + 0.82, -0.2], R = Array.from({ length: n }, (_, i) => { const a = i / n * 6.283, k = 0.86 + 0.2 * hash(i, q.seed, 285); return [Math.cos(a) * (W - 0.08) * k, y * 0.6 - 0.02, Math.sin(a) * (D - 0.06) * k]; }), M = R.map((p, i) => [p[0] * 0.55 + 0.05, y + 0.42 + 0.2 * hash(i, q.seed, 286), p[2] * 0.55 - 0.1]);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, c = (k) => mulc(COAL, 0.8 + 1.1 * hash(i, k, 287)); P.quad(R[j], R[i], M[i], M[j], c(1)); P.tri(M[j], M[i], top, c(2)); } P.beam([0.35, y + 0.55, 0.1], [0.75, y + 1.45, 0.35], 0.045, PAL.woodL);
  },
  netbox(P, q) {   // three tall tarred boxes side by side, where the nets and lines hang out of the rain
    const y = q.yh - q.y; for (let i = 0; i < 3; i++) { const x = (i - 1) * 1.14, h = 1.72 + 0.14 * hash(i, q.seed, 288), c = mulc(i === 1 ? TARRED : mixc(TARRED, PAL.woodD, 0.35), 0.95 + 0.3 * hash(i, q.seed, 289)), D = q.hd - 0.08; P.box(x, (h + y) / 2 - 0.1, 0, 1.06, h + y + 0.2, D * 2, (a, b, z) => mulc(c, 0.85 + 0.35 * hash(Math.floor((a + z) * 5), i)), { skip: '-y' });
      P.quad([x - 0.6, y + h + 0.02, D + 0.12], [x + 0.6, y + h + 0.02, D + 0.12], [x + 0.6, y + h + 0.36, -D - 0.06], [x - 0.6, y + h + 0.36, -D - 0.06], mulc(PAL.slate, 1.1 + 0.2 * hash(i, 3))); P.quad([x + 0.6, y + h - 0.03, D + 0.12], [x - 0.6, y + h - 0.03, D + 0.12], [x - 0.6, y + h + 0.3, -D - 0.06], [x + 0.6, y + h + 0.3, -D - 0.06], PAL.woodD); P.quad([x - 0.53, y + h, -D], [x - 0.53, y + h + 0.32, -D], [x + 0.53, y + h + 0.32, -D], [x + 0.53, y + h, -D], c); for (const e of [-1, 1]) { const A = [x + e * 0.53, y + h, D], B = [x + e * 0.53, y + h, -D], C = [x + e * 0.53, y + h + 0.32, -D]; if (e > 0) P.tri(A, B, C, c); else P.tri(B, A, C, c); }
      P.box(x, y + h * 0.47, D + 0.02, 0.78, h * 0.86, 0.04, mulc(HULLS[(i + q.seed) % 5], 0.7), { skip: '-z' }); for (const k of [0.2, 0.76]) P.box(x - 0.05, y + h * k, D + 0.05, 0.66, 0.05, 0.02, PAL.iron, { skip: '-z' }); }
  },
  anchors(P, q) { const y = q.yh - q.y; for (const [e, t] of [[-0.3, 0.3], [0.35, 1.5]]) { P.push(e, y, 0, t, 0, 0.12); P.box(0, 0.1, 0, 0.09, 0.09, 1.3, PAL.iron); P.box(0, 0.12, -0.56, 0.9, 0.08, 0.08, PAL.woodD); for (const s of [-1, 1]) P.beam([0, 0.1, 0.64], [s * 0.42, 0.16, 0.34], 0.08, PAL.iron); P.pop(); } P.push(0, y, 0.5); prop.coil(P, q.seed); P.pop(); },
};
/** The near green into kit K, in steps: out.obstacles and out.boxes get what is solid. over() says a step's time is up. */
export function* buildGreenSteps(K, plan, out, over = () => false) {
  const { P } = K, props = out.obstacles.slice(); P.at(0, 0, 0, 0); P.jit = 0.09;
  for (const T of plan.trees) { P.at(0, 0, 0, 0); drawTree(P, T); if (over()) yield 'green'; }
  for (const [i, q] of plan.hedges.entries()) { P.at(0, 0, 0, 0); drawHedge(P, q); if (over()) yield 'green'; }
  for (const [i, q] of plan.tufts.entries()) { P.at(0, 0, 0, 0); if (!props.some((o) => Math.abs(o.x - q.x) < 2.5 && Math.hypot(o.x - q.x, o.z - q.z) < o.r + 0.25)) TUFT[q.k](P, q, i); if (i % 8 === 7 && over()) yield 'green'; }
  for (const q of plan.ivy) { drawIvy(P, q); } if (over()) yield 'green';
  P.jit = 0.04;
  for (const q of plan.shore) {
    if (q.k === 'drying') { const c = Math.cos(q.rot), s = Math.sin(q.rot), x0 = q.x - c * q.hw, z0 = q.z + s * q.hw, x1 = q.x + c * q.hw, z1 = q.z - s * q.hw; Kit.washing(K, x0, z0, x1, z1, q.seed); }
    else { P.at(q.x, q.y, q.z, q.rot); DRAW[q.k](P, q); }
    if (over()) yield 'green';
  }
  P.at(0, 0, 0, 0);
  for (const c of plan.circles) out.obstacles.push({ x: c.x, z: c.z, r: c.r }); for (const b of plan.boxes) out.boxes.push({ x: b.x, z: b.z, rot: b.rot, hw: b.hw, hd: b.hd, top: b.top });
}
const OCT = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]];
/** The far green: a tree is a stem and one or two eight-sided lumps the size and colour of its crown, a run of hedge three faces. */
export function buildGreenFar(K, plan) {
  const { P } = K; P.jit = 0.05; P.at(0, 0, 0, 0);
  for (const T of plan.trees) {
    const C = [...T.clumps].sort((a, b) => a[1] - b[1]), n = C.length, sets = T.small ? [C] : T.kind !== 'pine' ? [C] : [C.slice(0, Math.ceil(n * 0.55)), C.slice(Math.floor(n * 0.45))], [lo, hi] = span(T), f = T.limbs[0], G = GREENS[T.kind], g = mulc(mixc(mixc(G[0], G[1], 0.5), mixc(G[2], G[3], 0.5), 0.5), 0.92);
    if (!T.small) { const e = T.kind !== 'pine' ? f : T.limbs[1]; limb(P, [f[0], f[1], f[2], e[3], e[4], e[5], f[6], f[7] * 0.7], 3, BARK[T.kind]); }
    for (const S of sets) {
      const B = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (const q of S) { B[0] = Math.min(B[0], q[0] - q[3]); B[1] = Math.max(B[1], q[0] + q[3]); B[2] = Math.min(B[2], q[1] - q[4] * 0.7); B[3] = Math.max(B[3], q[1] + q[4]); B[4] = Math.min(B[4], q[2] - q[3]); B[5] = Math.max(B[5], q[2] + q[3]); }
      const x = (B[0] + B[1]) / 2, z = (B[4] + B[5]) / 2, rx = (B[1] - B[0]) / 2, rz = (B[5] - B[4]) / 2, big = !T.small && sets.length === 1, col = leafC(g, lo, hi, (B[2] + B[3]) / 2, (B[3] - B[2]) / 2 + 0.01);
      // two rings of four, turned an eighth: nearly round from every side for sixteen triangles (the small ones: one ring, eight)
      const r0 = OCT.map((o, i) => { const a = (i + (T.seed % 7) / 7) * Math.PI / 2; return [x + Math.cos(a) * rx * 1.06, B[2] + (B[3] - B[2]) * (big ? 0.36 : 0.45), z + Math.sin(a) * rz * 1.06]; }), top = [x, B[3], z], bot = [x, B[2], z];
      const r1 = big ? r0.map((_, i) => { const a = (i + 0.5 + (T.seed % 7) / 7) * Math.PI / 2; return [x + Math.cos(a) * rx * 0.72, B[2] + (B[3] - B[2]) * 0.8, z + Math.sin(a) * rz * 0.72]; }) : null;
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; P.tri(r0[i], r0[j], bot, col); if (!r1) P.tri(r0[j], r0[i], top, col); else { P.tri(r0[j], r0[i], r1[i], col); P.tri(r0[j], r1[i], r1[j], col); P.tri(r1[j], r1[i], top, col); } }
    }
  }
  for (let i = 0; i < plan.hedges.length;) {
    let j = i; while (j + 1 < plan.hedges.length && plan.hedges[j + 1].run === plan.hedges[i].run && plan.hedges[j + 1].i === plan.hedges[j].i + 1 && j - i < 6) j++;
    const a = plan.hedges[i], b = plan.hedges[j], c = Math.cos(a.rot), s = Math.sin(a.rot), A = [a.x - c * a.hw, a.z + s * a.hw], B = [b.x + c * b.hw, b.z - s * b.hw], p = (E, e, y) => [E[0] + s * e * a.hd, y, E[1] + c * e * a.hd], g = mulc(GREENS.hedge[(a.run + i) % 2], 0.88), t = mulc(g, 1.15);
    P.quad(p(A, 1, a.y), p(B, 1, b.y), p(B, 1, b.top), p(A, 1, a.top), g); P.quad(p(B, -1, b.y), p(A, -1, a.y), p(A, -1, a.top), p(B, -1, b.top), g); P.quad(p(A, 1, a.top), p(B, 1, b.top), p(B, -1, b.top), p(A, -1, a.top), t); i = j + 1;
  }
  for (const q of plan.shore) if (q.k === 'crabber' || q.k === 'netbox' || q.k === 'gig') { P.at(q.x, q.y, q.z, q.rot); const c = q.k === 'netbox' ? TARRED : HULLS[q.k === 'gig' ? (q.seed + 2) % 5 : 0]; P.box(0, q.h * 0.42, 0, q.hw * 1.5, q.h * (q.k === 'netbox' ? 1.05 : 0.6), q.hd * 1.8, c, { skip: '-y' }); }
  P.at(0, 0, 0, 0); P.jit = 0.04;
}

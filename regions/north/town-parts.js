// Tidewright: Ravenhithe's street, green and waterfront (the town's second file; town.js holds the buildings, the plan and the people).
// What it adds round the houses: dry-stone walls along the street and up the lanes, with a gap wherever anybody walks; the street's
// drain and its slabs; lanterns down the street; the green before the hall (paved, two stone benches, the well, the mast); the tall
// drying frame; boats drawn up on the beach; hay racks and a sheepfold on the open ground behind; and what stands against each house's front. All of it goes into the island's merged
// props mesh (shore.js Builder): no material and no draw call of its own.
//
//   planStreet(plan)      adds to town.js's plan: street { walls, drain, slabs }, lanterns, green, hjell, hay, fold, boats,
//                         clutter, and their boxes and obstacles. Called once the places, the paths and every other wall are in the
//                         plan, because a wall or a lantern keeps clear of all of them (CLEAR). Pure: no heights, no three.js scene.
//   dressStreet(b, plan, H, rng, tick)   draws it (a generator: yields through tick).
//   COL, loc, P2, post, path, hungFish, cords, Quads   shared with town.js
import * as THREE from 'three';
import * as S from '../../shore.js';

const C = S.C;
export const COL = {
  ochre: C('#8a3a28'), ochreD: C('#6e2c1f'), tar: C('#3b342e'), tarD: C('#2e2823'), pale: C('#c8bfa8'), paleD: C('#a89e86'),
  trim: C('#e6e0d2'), glass: C('#1e2a30'), door: C('#3b2e26'), turf: C('#56633a'), turfD: C('#46512f'), turfDry: C('#7a7046'),
  slate: C('#47505a'), slateD: C('#3a4249'), board: C('#382f28'), stone: C('#6c6e6c'), stoneD: C('#555856'), stoneL: C('#858784'),
  wet: C('#3a3d3a'), weed: C('#3d3a25'), iron: C('#2a2c2e'), wood: C('#6a5440'), woodD: C('#4a3a2c'), woodL: C('#8a7258'),
  fish: C('#b8ae98'), fishD: C('#8e8470'), mud: C('#5e5546'), mudEdge: C('#55603a'), birch: C('#cfc6b2'), canvas: C('#d9cfb8'), silver: C('#d6dde2'), lamp: C('#e8c27a'), ember: C('#c4542a'), ash: C('#3a3532'), rope: C('#b8a47a'), net: C('#5a5a4e'), flag: C('#6a6458'),
  gravel: C('#7b7263'), moss: C('#5c6446'), drain: C('#33362f'), shingle: C('#4a3d33'), shingleD: C('#372d26'), red: C('#a8402e'), hay: C('#8f8250'),
};
const { box, mat: M4 } = S;
export const post = (b, x, y0, z, y1, r = 0.1, col = COL.woodD) => b.add(S.unitCyl5, M4(x, y0, z, 0, 0, 0, r, y1 - y0, r), col);
/** local (u along the building's width, v toward its front) -> [x, z] */
export const loc = (x, z, ry) => { const fx = Math.sin(ry), fz = Math.cos(ry), rx = Math.cos(ry), rz = -Math.sin(ry); return (u, v) => [x + rx * u + fx * v, z + rz * u + fz * v]; };
export const P2 = (a) => ({ x: a[0], z: a[1] });

/** Quads gathered with their own colours (one per corner), then added to a Builder in one go: each is turned to face the way n points. */
export class Quads {
  constructor() { this.pos = []; this.cols = []; }
  quad(a, b, c, d, n, ca, cb = ca, cc = ca, cd = cb) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const flip = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0;
    const q = flip ? [[a, ca], [c, cc], [b, cb], [a, ca], [d, cd], [c, cc]] : [[a, ca], [b, cb], [c, cc], [a, ca], [c, cc], [d, cd]];
    for (const [p, k] of q) { this.pos.push(p[0], p[1], p[2]); this.cols.push(k); }
  }
  /** One triangle: a blade. */
  tri(a, b, c, n, ca, cc) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    if ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0) [a, b] = [b, a];
    for (const [p, k] of [[a, ca], [b, ca], [c, cc]]) { this.pos.push(p[0], p[1], p[2]); this.cols.push(k); }
  }
  flush(b) {
    if (!this.pos.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    let i = 0; b.add(g, null, () => this.cols[i++]); g.dispose(); this.pos = []; this.cols = [];
  }
}
const UP = [0, 1, 0];
const shade = (c, k) => c.clone().multiplyScalar(k);

// ---------------------------------------------------------------------------------------------------------------------------------
// the plan
// ---------------------------------------------------------------------------------------------------------------------------------
export const STREET = {
  wallC: 34.4,        // m inland of the waterline: the wall on the houses' side of the street
  wallH: 0.95, thick: 0.28,
  laneEnd: 47,        // how far up the lanes' walls run
  lanes: [-66, -46, 30, 70],   // the ways up between the front houses to the back row
  laneW: 1.9,         // half a lane's width
  drainC: 28.1,       // the drain on the water's side of the street
  lampC: 32.7, lampDs: [-94, -74, -52, -36, -18, 6, 24, 44, 64, 84, 110],
  green: { ds: -8, c: 38, bench: 6.6, arc: 0.62 },
  mast: { ds: -18, c: 36.2, h: 10.5 }, well: { ds: 3.4, c: 41.5 },
  hjell: { ds: 45, c: 13.5, len: 11, half: 3.7, h: 5.7, frames: 5 },
  hay: [[-92, 98, 0.12], [-44, 101, -0.1], [-30, 107, 0.08], [44, 101, 0.1], [57, 107, -0.06], [98, 84, 0.1]], hayLen: 9,   // the hay racks on the open ground behind: ds, c, turn
  fold: { ds: 20, c: 112, r: 4.6, gate: 1.1 },
  boats: [[-14, 3, 0.4, 0], [-20, 4, -0.3, 0], [100, 4, 0.2, 0], [23, 4.6, 1.35, 1], [75, 5, 1.7, 1], [80, 4.6, 1.45, 1]],   // ds, c, turn, right way up?
};
// how far each kind of thing stays from the line anybody walks
const CLEAR = { wall: 1.15, lamp: 0.95 };
/** What stands against each house's front: [kind, u along the front]. Clear of its door (1.3 m or more) and its path. */
const CLUTTER = {
  h1: [['bench', 3.0], ['fish', 0.6]], h2: [['pots', -2.1], ['butt', 2.85]], h3: [['bench', 1.75], ['butt', -2.4]], h4: [['kegs', -3.0]],
  h5: [['fish', -0.85], ['bench', -2.4]], h6: [['pots', -1.85], ['butt', 2.4]], h7: [['kegs', 0.7], ['bench', 3.6]], h8: [['butt', -3.05]],
  h9: [['bench', -2.0], ['butt', 2.85]], h10: [['pots', 1.9]], h11: [['fish', -0.85], ['kegs', -2.2]], h12: [['bench', 2.3], ['butt', 4.6]],
};
const CLUTTER_BOX = { bench: [0.8, 0.26], pots: [0.55, 0.36], kegs: [0.62, 0.32], butt: [0.32, 0.32] };

export const segD = (x, z, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz, t = L > 1e-9 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L)) : 0; return Math.hypot(x - a.x - dx * t, z - a.z - dz * t); };
const boxD = (x, z, b) => { const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0), dx = x - b.x, dz = z - b.z; return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - b.hw), Math.max(0, Math.abs(dx * s + dz * c) - b.hd)); };

/** Every line people walk: each place's own way off the street, and the worn paths (half a path's width further off). */
function walkLines(plan) {
  const out = [];
  for (const p of Object.values(plan.places)) { const pts = [plan.pathAt(p.ps), ...p.spur]; for (let i = 1; i < pts.length; i++) out.push([pts[i - 1], pts[i], 0]); }
  for (const p of plan.paths) for (let i = 1; i < p.pts.length; i++) out.push([p.pts[i - 1], p.pts[i], Math.max(0, p.w / 2 - 0.6)]);
  return out;
}
const lineClear = (lines, x, z, d) => lines.every(([a, b, w]) => segD(x, z, a, b) >= d + w);

export function planStreet(plan) {
  const { pt, faceAt } = plan, st = STREET;
  const lines = walkLines(plan), street = plan.street = { walls: [], drain: [], slabs: [] };
  // the green before the hall: paved, a curved stone bench either side, the well and the mast outside them. The middle stays open.
  { const c = pt(st.green.ds, st.green.c), ry = plan.hall.ry, R = st.green.bench, P = loc(c.x, c.z, ry); plan.green = { x: c.x, z: c.z, ry, R, benches: [] };
    for (const s of [-1, 1]) {
      const pts = []; for (let k = 0; k <= 4; k++) { const a = s * Math.PI / 2 + (k / 4 - 0.5) * 2 * st.green.arc; pts.push(P2(P(Math.sin(a) * R, Math.cos(a) * R))); }
      plan.green.benches.push({ pts, s });
      for (let k = 1; k < pts.length; k++) { const a = pts[k - 1], b = pts[k]; plan.boxes.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hw: 0.32, hd: Math.hypot(b.x - a.x, b.z - a.z) / 2 + 0.1, rot: Math.atan2(b.x - a.x, b.z - a.z) }); }
    } }
  { const c = pt(st.mast.ds, st.mast.c); plan.mast = { x: c.x, z: c.z, ry: plan.hall.ry, h: st.mast.h }; plan.obstacles.push({ x: c.x, z: c.z, r: 0.75 }); }
  { const c = pt(st.well.ds, st.well.c); plan.well = { x: c.x, z: c.z, ry: faceAt(st.well.ds) }; plan.obstacles.push({ x: c.x, z: c.z, r: 1.15 }); }
  // the hall's porch: two posts out on the paving, either side of the way in
  { const P = loc(plan.hall.x, plan.hall.z, plan.hall.ry); for (const s of [-1, 1]) { const [x, z] = P(s * plan.hall.porch.u, plan.hall.porch.v); plan.obstacles.push({ x, z, r: 0.14 }); } }
  // the tall drying frame by the smokehouse: its feet (you can walk through under it)
  { const L = st.hjell, c = pt(L.ds, L.c), ry = faceAt(L.ds), P = loc(c.x, c.z, ry); plan.hjell = { x: c.x, z: c.z, ry, len: L.len, half: L.half, h: L.h, frames: L.frames };
    for (let i = 0; i < L.frames; i++) for (const s of [-1, 1]) { const [x, z] = P(-L.len / 2 + i * L.len / (L.frames - 1), s * L.half); plan.obstacles.push({ x, z, r: 0.18 }); } }
  // the boats on the beach: keel up on the shingle, or drawn up with their bows inland
  plan.boats = st.boats.map(([ds, c, a, up]) => { const p = pt(ds, c), ry = faceAt(ds) + Math.PI / 2 + a; plan.boxes.push({ x: p.x, z: p.z, hw: 0.7, hd: 2.2, rot: ry }); return { x: p.x, z: p.z, ry, up: !!up }; });
  // the open ground behind the town: hay drying on its racks, a round fold for the sheep with a gate toward the water
  plan.hay = st.hay.map(([ds, c, a]) => { const p = pt(ds, c), ry = faceAt(ds) + a; plan.boxes.push({ x: p.x, z: p.z, hw: st.hayLen / 2 + 0.1, hd: 0.45, rot: ry }); return { x: p.x, z: p.z, ry, len: st.hayLen }; });
  { const L = st.fold, c = pt(L.ds, L.c), ry = faceAt(L.ds), P = loc(c.x, c.z, ry), g = L.gate / L.r, n = 60, pts = []; plan.fold = { x: c.x, z: c.z, r: L.r };
    for (let i = 0; i <= n; i++) { const a = g + (Math.PI * 2 - 2 * g) * i / n; pts.push(P2(P(Math.sin(a) * L.r, Math.cos(a) * L.r))); }
    plan.fold.pts = pts; for (let i = 0; i < n; i += 5) { const a = pts[i], b = pts[i + 5]; plan.boxes.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hw: st.thick, hd: Math.hypot(b.x - a.x, b.z - a.z) / 2 + 0.05, rot: Math.atan2(b.x - a.x, b.z - a.z) }); } }
  // what stands against the houses
  plan.clutter = [];
  for (const h of plan.houses) for (const [kind, u] of CLUTTER[h.id] || []) {
    const P = loc(h.x, h.z, h.ry), q = CLUTTER_BOX[kind], v = h.dp / 2 + (q ? 0.16 + q[1] : 0.12), [x, z] = P(u, v);
    plan.clutter.push({ x, z, ry: h.ry, kind, h: h.id }); if (!q) continue;
    const out = v + q[1], [bx, bz] = P(u, out / 2); plan.boxes.push({ x: bx, z: bz, hw: q[0], hd: out / 2, rot: h.ry });   // (its box runs on into the house, so whoever is inside it is pushed out to the front, never in between)
  }
  // the walls: the houses' side of the street, and both sides of the lanes up to the back row. Each is walked a pace at a time and stands
  // only where it is clear of every way people take, every other wall and every post; what is left in runs of 1.5 m or more is built
  const boxes = [...plan.boxes, ...plan.stallBoxes], obst = [...plan.obstacles, ...plan.stallObstacles], G = plan.green;
  const free = (p) => lineClear(lines, p.x, p.z, CLEAR.wall) && Math.hypot(p.x - G.x, p.z - G.z) > 9.5 && boxes.every((b) => boxD(p.x, p.z, b) > 0.75) && obst.every((o) => Math.hypot(p.x - o.x, p.z - o.z) > o.r + 0.75);
  const run = (at, a, b) => {
    let cur = []; const end = () => { if (cur.length >= 5) street.walls.push(cur); cur = []; };
    for (let k = a; k <= b + 1e-6; k += 0.4) { const p = at(k); if (free(p)) cur.push(p); else end(); }
    end();
  };
  run((ds) => pt(ds, st.wallC), -90, 94);
  for (const l of st.lanes) for (const s of [-1, 1]) run((c) => pt(l + s * st.laneW, c), st.wallC, st.laneEnd);
  for (const w of street.walls) for (let i = 0; i < w.length - 1; i += 8) {   // boxes of 4 m or less, so each follows the shore's bend
    const a = w[i], b = w[Math.min(w.length - 1, i + 8)], L = Math.hypot(b.x - a.x, b.z - a.z);
    plan.boxes.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hw: st.thick, hd: L / 2 + 0.05, rot: Math.atan2(b.x - a.x, b.z - a.z) });
  }
  // the drain along the street's lower edge: runs between the ways that cross it, a stone slab over it at each crossing
  { let cur = []; const cross = plan.paths.slice(1), N = 1.5, end = () => { if (cur.length >= 3) street.drain.push(cur); cur = []; };
    for (let ds = -98; ds <= 118; ds += N) {
      const p = pt(ds, st.drainC), hit = cross.some((q) => q.pts.some((b, i) => i && segD(p.x, p.z, q.pts[i - 1], b) < q.w / 2 + N / 2));
      if (!hit) { cur.push(ds); continue; }
      cur.push(ds); end(); street.slabs.push({ ...p, ry: faceAt(ds) }); cur.push(ds);   // the drain runs on under the slab
    }
    end(); }
  // the street's lanterns, on the houses' side: each slid along until it is clear of the doors' ways and the walls' ends
  for (const ds0 of st.lampDs) for (const d of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
    const p = pt(ds0 + d, st.lampC); if (!lineClear(lines.filter(([, , w]) => w < 0.75), p.x, p.z, CLEAR.lamp) || plan.boxes.some((b) => boxD(p.x, p.z, b) < 0.6) || plan.obstacles.some((o) => Math.hypot(p.x - o.x, p.z - o.z) < o.r + 0.9)) continue;
    plan.lanterns.push({ x: p.x, z: p.z, on: 'street', post: true, yaw: faceAt(ds0 + d) }); plan.obstacles.push({ x: p.x, z: p.z, r: 0.12 }); break;
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// the models
// ---------------------------------------------------------------------------------------------------------------------------------
/** A dry-stone wall along points: battered sides in two courses, their joints staggered, a top of uneven stones, each stone its own shade.
 *  pts about 0.4 m apart; a stone is `every` of them long. */
function drystone(b, pts, hgt, half, H, rng, every = 2) {
  const Q = new Quads(), n = pts.length, R = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)], L = Math.hypot(c.x - a.x, c.z - a.z) || 1, nx = -(c.z - a.z) / L, nz = (c.x - a.x) / L;
    const g = H(p.x, p.z), top = g + hgt * (0.84 + rng() * 0.32), mid = g + hgt * (0.42 + rng() * 0.16);
    const at = (o, y) => [p.x + nx * o, y, p.z + nz * o];
    R.push({ nx, nz, s: [-1, 1].map((s) => [at(s * half * (1.1 + rng() * 0.12), g - 0.2), at(s * half * (0.86 + rng() * 0.14), mid), at(s * half * (0.6 + rng() * 0.16), top), at(s * half * 0.8, mid - 0.16)]) });   // foot, joint, top, and the upper course's own foot, tucked in behind the lower (their joints are staggered)
  }
  const tone = () => shade(rng() < 0.25 ? COL.stoneL : rng() < 0.7 ? COL.stone : COL.stoneD, 0.9 + rng() * 0.16);
  const course = (off, f) => { let i = 0, j = off % every || every; for (;;) { j = Math.min(j, n - 1); f(R[i], R[j]); if (j >= n - 1) break; i = j; j += every; } };
  for (const s of [0, 1]) for (const k of [0, 1]) course(k, (A, B) => Q.quad(k ? A.s[s][3] : A.s[s][0], k ? B.s[s][3] : B.s[s][0], B.s[s][k + 1], A.s[s][k + 1], [(s ? 1 : -1) * A.nx, 0.2, (s ? 1 : -1) * A.nz], ...((t) => [shade(t, 0.55), shade(t, 0.62), t, shade(t, 0.94)])(tone())));   // darker at each course's foot, where the joint lies in shadow
  course(1, (A, B) => Q.quad(A.s[0][2], A.s[1][2], B.s[1][2], B.s[0][2], UP, rng() < 0.4 ? shade(COL.moss, 0.95 + rng() * 0.2) : shade(COL.stoneL, 0.86 + rng() * 0.16)));
  for (const [E, o] of [[R[0], pts[1]], [R[n - 1], pts[n - 2]]]) { const e = E.s, dx = e[0][0][0] - o.x, dz = e[0][0][2] - o.z; for (const k of [0, 1]) Q.quad(e[0][k], e[1][k], e[1][k + 1], e[0][k + 1], [dx, 0, dz], ...((t) => [shade(t, 0.6), shade(t, 0.6), t, t])(tone())); }
  Q.flush(b);
}
/** A worn path along points: a bare middle fading into the grass at both edges, laid on the ground. step: m between its cross lines. */
export function path(b, pts, w, H, o = {}) {
  const Q = new Quads(), step = o.step ?? 3, mid = o.mid ?? COL.mud, edge = o.edge ?? COL.mudEdge, lift = o.lift ?? 0.07;
  for (let i = 1; i < pts.length; i++) {
    const A = pts[i - 1], B = pts[i], L = Math.hypot(B.x - A.x, B.z - A.z); if (L < 0.05) continue;
    const n = Math.max(1, Math.ceil(L / step)), nx = -(B.z - A.z) / L, nz = (B.x - A.x) / L;
    const at = (t, k) => { const x = A.x + (B.x - A.x) * t + nx * k * w / 2, z = A.z + (B.z - A.z) * t + nz * k * w / 2; return [x, H(x, z) + lift, z]; };
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n, sh = 0.93 + 0.14 * Math.abs(Math.sin(A.x * 12.9 + A.z * 7.3 + k * 4.7)), m = shade(mid, sh);
      const M0 = at(t0, 0), M1 = at(t1, 0);
      for (const s of [-1, 1]) Q.quad(M0, at(t0, s), at(t1, s), M1, UP, m, edge, edge, m);
    }
  }
  Q.flush(b);
}
/** The street's drain: a kerb of set stones either side of a dark wet bed. */
function drain(b, plan, run, H, rng) {
  const Q = new Quads(), c0 = STREET.drainC;
  const row = run.map((ds) => { const at = (o, y) => { const p = plan.pt(ds, c0 + o); return [p.x, H(p.x, p.z) + y, p.z]; }; return [at(0.46, 0.02), at(0.42, 0.16), at(0.17, 0.15), at(0.17, 0.075), at(-0.17, 0.075), at(-0.17, 0.15), at(-0.4, 0.15), at(-0.5, 0.0)]; });
  for (let i = 1; i < row.length; i++) {
    const A = row[i - 1], B = row[i], out = [A[0][0] - A[7][0], 0.3, A[0][2] - A[7][2]], back = [-out[0], 0.3, -out[2]];
    const q = (k, n, c) => Q.quad(A[k], B[k], B[k + 1], A[k + 1], n, c), t = () => shade(rng() < 0.5 ? COL.stone : COL.stoneL, 0.84 + rng() * 0.24);
    q(0, out, shade(COL.stoneD, 0.95)); q(1, UP, t()); q(3, UP, COL.drain); q(5, UP, t()); q(6, back, shade(COL.stoneD, 0.95));
  }
  Q.flush(b);
}
/** One of the town's rowing boats, 4.6 m: double-ended, a light sheer strake over tarred planks. Keel up, or upright with thwarts and oars. */
function faering(b, B, H, rng) {
  const Q = new Quads(), P = loc(B.x, B.z, B.ry), N = 6, L = 4.6, rows = [], col = rng() < 0.5 ? COL.tar : shade(COL.wood, 0.85), fw = B.up ? 1 : -1;
  // (the ground under each end: a boat lies along the beach's slope)
  const g0 = H(...P(0, -L / 2)), g1 = H(...P(0, L / 2)), base = (v) => g0 + (g1 - g0) * (v / L + 0.5) + (B.up ? 0.08 : 0.78);
  for (let i = 0; i <= N; i++) {
    const t = i / N * 2 - 1, k = Math.pow(1 - t * t, 0.6), v = t * L / 2, y = base(v), sheer = 0.52 + 0.34 * t * t, keel = 0.16 * t * t * t * t;
    const at = (u, h) => { const [x, z] = P(u, v); return [x, y + fw * h, z]; };
    rows.push({ keel: at(0, keel), bl: at(-0.42 * k, keel + 0.16), br: at(0.42 * k, keel + 0.16), sl: at(-0.7 * k, sheer), sr: at(0.7 * k, sheer), ml: at(-0.66 * k, sheer - 0.14), mr: at(0.66 * k, sheer - 0.14) });
  }
  const f = [Math.cos(B.ry), 0, -Math.sin(B.ry)];
  for (let i = 1; i < rows.length; i++) { const a = rows[i - 1], c = rows[i];
    for (const [s, B1, M1, S1] of [[-1, 'bl', 'ml', 'sl'], [1, 'br', 'mr', 'sr']]) {
      const n = [f[0] * s, -0.2 * fw, f[2] * s], up = [-f[0] * s, 0.8, -f[2] * s];
      Q.quad(a.keel, c.keel, c[B1], a[B1], [f[0] * s * 0.3, -fw, f[2] * s * 0.3], shade(col, 0.9)); Q.quad(a[B1], c[B1], c[M1], a[M1], n, shade(col, 1.12)); Q.quad(a[M1], c[M1], c[S1], a[S1], n, COL.woodL);
      if (B.up) { Q.quad(a.keel, c.keel, c[B1], a[B1], up, shade(COL.wood, 0.8)); Q.quad(a[B1], c[B1], c[S1], a[S1], up, COL.wood); }
    } }
  Q.flush(b);
  const y = base(0);
  if (B.up) {
    for (const v of [-0.95, 0, 0.95]) { const [x, z] = P(0, v); box(b, x, y + 0.38, z, 1.16, 0.05, 0.22, COL.woodL, B.ry); }
    for (const s of [-1, 1]) { const [x, z] = P(s * 0.3, 0.1); box(b, x, y + 0.45, z, 0.07, 0.05, 3.4, COL.woodL, B.ry + s * 0.03); }
    for (const s of [-1, 1]) { const [x, z] = P(s * 0.62, -0.5); box(b, x, H(x, z) + 0.12, z, 0.16, 0.3, 0.5, COL.woodD, B.ry); }   // chocks
  } else { const [x, z] = P(0, 0); box(b, x, y + 0.02, z, 0.07, 0.08, 3.6, COL.woodL, B.ry); }
}
/** Split cod hung by their tails from a rail: flat, narrow above and broad at the shoulders, seen from both sides (4 triangles each).
 *  p(u): [x, z] along the rail; y the rail's height; n the way they face. */
export function hungFish(b, list) {
  const Q = new Quads();
  for (const f of list) {
    const rx = Math.cos(f.ry), rz = -Math.sin(f.ry), nx = Math.sin(f.ry), nz = Math.cos(f.ry), w = f.w ?? 0.1, L = f.len ?? 0.66, dx = f.lean ?? 0, sw = f.sway ?? 0;
    const at = (o, d, k) => [f.x + rx * (o + sw * k) + nx * dx * k, f.y - d, f.z + rz * (o + sw * k) + nz * dx * k];
    const A = at(-0.035, 0, 0), B = at(0.035, 0, 0), D = at(w, L, 1), E = at(-w, L, 1);
    Q.quad(A, B, D, E, [nx, 0, nz], shade(f.col, 0.82), shade(f.col, 0.82), f.col, f.col);
    Q.quad(A, B, D, E, [-nx, 0, -nz], shade(f.col, 0.7), shade(f.col, 0.7), shade(f.col, 0.88), shade(f.col, 0.88));
  }
  Q.flush(b);
}
/** Thin cords, seen from both sides (4 triangles each, not a box's 12): list of [a, b, half width], n the way the net faces. */
export function cords(b, list, n, col) {
  const Q = new Quads();
  for (const [a, c, w] of list) {
    const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], L = Math.hypot(dx, dy, dz) || 1, ox = (dy * n[2] - dz * n[1]) / L * w, oy = (dz * n[0] - dx * n[2]) / L * w, oz = (dx * n[1] - dy * n[0]) / L * w;
    const A = [a[0] - ox, a[1] - oy, a[2] - oz], B = [a[0] + ox, a[1] + oy, a[2] + oz], D = [c[0] + ox, c[1] + oy, c[2] + oz], E = [c[0] - ox, c[1] - oy, c[2] - oz];
    Q.quad(A, B, D, E, n, col); Q.quad(A, B, D, E, [-n[0], -n[1], -n[2]], col);
  }
  Q.flush(b);
}
/** The tall drying frame: crossed poles under a ridge, rails down both slopes, hung full of split cod. It shows from the water as a pale tent. */
function hjell(b, J, H, rng) {
  const P = loc(J.x, J.z, J.ry), y = H(J.x, J.z), rails = [1.75, 2.75, 3.75, 4.7], fish = [];
  for (let i = 0; i < J.frames; i++) {
    const u = -J.len / 2 + i * J.len / (J.frames - 1);
    for (const s of [-1, 1]) { const [fx, fz] = P(u, s * J.half), g = H(fx, fz) - 0.25, over = 1.1, vT = -s * J.half * (over - 1), yT = y + J.h * over, len = Math.hypot(J.half * over, yT - g), [mx, mz] = P(u + s * 0.07, (s * J.half + vT) / 2);
      box(b, mx, (g + yT) / 2, mz, 0.12, len, 0.12, COL.woodD, J.ry, -s * Math.atan2(J.half * over, yT - g)); }
  }
  { const [x, z] = P(0, 0); box(b, x, y + J.h - 0.12, z, J.len + 1.1, 0.12, 0.12, COL.wood, J.ry); }
  for (const s of [-1, 1]) for (const r of rails) {
    const v = s * J.half * (1 - r / J.h) + s * 0.1, [x, z] = P(0, v); box(b, x, y + r, z, J.len + 0.7, 0.08, 0.08, COL.wood, J.ry);
    for (let u = -J.len / 2 + 0.2; u < J.len / 2 - 0.1; u += 0.33) { if (rng() < 0.1) continue; const [fx, fz] = P(u, v + s * 0.06); fish.push({ x: fx, y: y + r, z: fz, ry: J.ry, w: 0.09 + rng() * 0.04, len: 0.68 + rng() * 0.12, sway: (rng() - 0.5) * 0.1, col: shade(rng() < 0.6 ? COL.fish : COL.fishD, 0.9 + rng() * 0.25) }); }
  }
  hungFish(b, fish);
}
/** A hay rack: cut grass hung thick over wires between poles, a long shaggy ridge the height of a man. */
function hayRack(b, R, H, rng) {
  const Q = new Quads(), P = loc(R.x, R.z, R.ry), n = 9, rows = [], n0 = [Math.sin(R.ry), 0.35, Math.cos(R.ry)], n1 = [-n0[0], 0.35, -n0[2]], tone = () => shade(rng() < 0.5 ? COL.turfDry : COL.hay, 0.86 + rng() * 0.26);
  for (let i = 0; i <= n; i++) {
    const u = -R.len / 2 + i * R.len / n, end = i === 0 || i === n ? 0.75 : 1, top = (1.5 + rng() * 0.22) * end, w = (0.4 + rng() * 0.1) * end, at = (v, h) => { const [x, z] = P(u, v); return [x, H(x, z) + h, z]; };
    rows.push([at(w, 0.22 + rng() * 0.16), at(w * 0.72, 1.0), at(0, top), at(-w * 0.72, 1.0), at(-w, 0.22 + rng() * 0.16)]);
  }
  for (let i = 1; i < rows.length; i++) for (let k = 0; k < 4; k++) { const A = rows[i - 1], B = rows[i], t = tone(), lo = shade(t, 0.72); Q.quad(A[k], B[k], B[k + 1], A[k + 1], k < 2 ? n0 : n1, k === 0 ? lo : t, k === 0 ? lo : t, k === 3 ? lo : t, k === 3 ? lo : t); }
  for (const [E, s] of [[rows[0], -1], [rows[n], 1]]) { const N = [Math.cos(R.ry) * s, 0, -Math.sin(R.ry) * s]; Q.quad(E[0], E[1], E[3], E[4], N, shade(COL.turfDry, 0.7)); Q.quad(E[1], E[2], E[2], E[3], N, shade(COL.turfDry, 0.85)); }
  Q.flush(b);
  for (let i = 0; i <= 3; i++) { const [x, z] = P(-R.len / 2 - 0.05 + i * (R.len + 0.1) / 3, 0); box(b, x, H(x, z) + 0.9, z, 0.09, 2.1, 0.09, COL.woodD, R.ry); }
}
/** The green: flagstones, the two curved benches (dry stone, a plank seat), the mast with its long pennant, the well under its own roof. */
function green(b, plan, H, rng) {
  const G = plan.green;
  for (const B of G.benches) {
    const fine = []; for (let k = 1; k < B.pts.length; k++) for (let j = 0; j < 2; j++) { const a = B.pts[k - 1], c = B.pts[k]; fine.push({ x: a.x + (c.x - a.x) * j / 2, z: a.z + (c.z - a.z) * j / 2 }); } fine.push(B.pts.at(-1));
    drystone(b, fine, 0.42, 0.3, H, rng, 1);
    for (let k = 1; k < B.pts.length; k++) { const a = B.pts[k - 1], c = B.pts[k], x = (a.x + c.x) / 2, z = (a.z + c.z) / 2; box(b, x, H(x, z) + 0.5, z, 0.5, 0.07, Math.hypot(c.x - a.x, c.z - a.z) - 0.06, COL.woodL, Math.atan2(c.x - a.x, c.z - a.z), 0, 0, { jitter: 0.12 }); }
  }
  { // the mast: stones round its foot, a tarred lower half, a crosstree, a gilded ball and a long red pennant
    const M = plan.mast, y = H(M.x, M.z), P = loc(M.x, M.z, M.ry);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; b.add(S.unitIco, M4(M.x + Math.sin(a) * 0.42, y + 0.14, M.z + Math.cos(a) * 0.42, a, a, 0, 0.32, 0.3, 0.3), i % 2 ? COL.stone : COL.stoneD); }
    post(b, M.x, y - 0.2, M.z, y + 4.2, 0.15, COL.tar); post(b, M.x, y + 4.0, M.z, y + M.h, 0.1, COL.pale);
    box(b, M.x, y + M.h * 0.8, M.z, 1.9, 0.09, 0.09, COL.woodD, M.ry); b.add(S.unitIco, M4(M.x, y + M.h + 0.08, M.z, 0, 0, 0, 0.17, 0.17, 0.17), COL.lamp);
    const Q = new Quads(), n = 5, at = (k, e) => { const t = k / n, [x, z] = P(0.1 + t * 3.4, Math.sin(t * 5) * 0.16 * t); return [x, y + M.h - 0.25 - 0.28 * t * t + e * 0.26 * (1 - t * 0.85), z]; };
    for (let k = 0; k < n; k++) for (const s of [-1, 1]) Q.quad(at(k, -1), at(k + 1, -1), at(k + 1, 1), at(k, 1), [Math.sin(M.ry) * s, 0, Math.cos(M.ry) * s], k % 2 ? shade(COL.red, 0.9) : COL.red);
    Q.flush(b);
  }
  { // the well: a ring of stone, a windlass between two posts, a small shingled roof, a bucket on the kerb
    const W = plan.well, y = H(W.x, W.z), P = loc(W.x, W.z, W.ry), n = 9, Q = new Quads(), ring = (r, h, i) => { const a = i / n * Math.PI * 2; return [W.x + Math.sin(a) * r, y + h, W.z + Math.cos(a) * r]; };
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n * Math.PI * 2, N = [Math.sin(a), 0, Math.cos(a)], t = () => shade(rng() < 0.5 ? COL.stone : COL.stoneD, 0.85 + rng() * 0.3);
      Q.quad(ring(0.98, -0.2, i), ring(0.98, -0.2, i + 1), ring(0.94, 0.42, i + 1), ring(0.94, 0.42, i), N, t()); Q.quad(ring(0.94, 0.42, i), ring(0.94, 0.42, i + 1), ring(0.92, 0.82, i + 1), ring(0.92, 0.82, i), N, t());
      Q.quad(ring(0.95, 0.84, i), ring(0.95, 0.84, i + 1), ring(0.62, 0.84, i + 1), ring(0.62, 0.84, i), UP, shade(COL.stoneL, 0.9 + rng() * 0.2)); Q.quad(ring(0.62, 0.84, i), ring(0.62, 0.84, i + 1), ring(0.6, 0.3, i + 1), ring(0.6, 0.3, i), [-N[0], 0, -N[2]], COL.stoneD);
    }
    for (let i = 1; i < n - 1; i++) Q.quad(ring(0.6, 0.32, 0), ring(0.6, 0.32, i), ring(0.6, 0.32, i + 1), ring(0.6, 0.32, 0), UP, COL.glass);
    Q.flush(b);
    for (const s of [-1, 1]) { const [x, z] = P(s * 0.86, 0); post(b, x, y + 0.6, z, y + 2.05, 0.07, COL.woodD); const [rx, rz] = P(0, s * 0.42); box(b, rx, y + 2.28, rz, 2.3, 0.07, 1.1, COL.shingle, W.ry, s * 0.62, 0, { jitter: 0.12 }); }
    box(b, W.x, y + 1.55, W.z, 1.8, 0.16, 0.16, COL.woodL, W.ry, 0.4); box(b, W.x, y + 1.2, W.z, 0.03, 0.7, 0.03, COL.rope);
    { const [x, z] = P(0.25, 0.8); b.add(S.unitCyl5, M4(x, y + 0.84, z, 0, 0, 0, 0.15, 0.26, 0.15), COL.wood); }
  }
}
/** What stands against a house: a bench, a stack of pots, kegs, a rain butt under the eaves, or a string of stockfish on the wall. */
function clutter(b, q, H, rng) {
  const P = loc(q.x, q.z, q.ry), y = H(q.x, q.z);
  if (q.kind === 'bench') { box(b, q.x, y + 0.46, q.z, 1.5, 0.07, 0.4, COL.woodL, q.ry); for (const s of [-1, 1]) { const [x, z] = P(s * 0.55, 0); box(b, x, y + 0.2, z, 0.26, 0.48, 0.34, COL.stone, q.ry, 0, 0, { jitter: 0.2 }); } }
  else if (q.kind === 'pots') for (const [u, v, h, a] of [[-0.26, 0, 0, 0.1], [0.28, 0.02, 0, -0.15], [0.02, 0, 0.42, 0.3]]) { const [x, z] = P(u, v); box(b, x, y + 0.21 + h, z, 0.46, 0.38, 0.6, h ? COL.rope : COL.net, q.ry + a, 0, 0, { jitter: 0.35 }); }
  else if (q.kind === 'kegs') { for (const u of [-0.32, 0.3]) { const [x, z] = P(u, 0); b.add(S.unitCyl, M4(x, y, z, 0, u, 0, 0.27, 0.72, 0.27), COL.wood); b.add(S.unitCyl5, M4(x, y + 0.7, z, 0, u, 0, 0.28, 0.05, 0.28), COL.iron); } }
  else if (q.kind === 'butt') { b.add(S.unitCyl, M4(q.x, y, q.z, 0, 0, 0, 0.3, 0.95, 0.3), COL.woodD); b.add(S.unitCyl, M4(q.x, y + 0.9, q.z, 0, 0, 0, 0.32, 0.07, 0.32), COL.iron); }
  else if (q.kind === 'fish') {
    const top = y + 2.2; { const [x, z] = P(0, 0.04); box(b, x, top, z, 1.2, 0.05, 0.05, COL.woodD, q.ry); }
    const list = []; for (let k = 0; k < 4; k++) { const [x, z] = P(-0.4 + k * 0.27, 0.07); list.push({ x, y: top, z, ry: q.ry, w: 0.085, len: 0.55 + rng() * 0.08, col: rng() < 0.5 ? COL.fish : COL.fishD }); }
    hungFish(b, list);
  }
}
export function* dressStreet(b, plan, H, rng, tick) {
  const st = plan.street;
  for (const w of st.walls) { drystone(b, w, STREET.wallH, STREET.thick, H, rng); yield* tick(); }
  for (const d of st.drain) { drain(b, plan, d, H, rng); yield* tick(); }
  for (const s of st.slabs) box(b, s.x, H(s.x, s.z) + 0.11, s.z, 1.5, 0.12, 1.15, COL.stoneL, s.ry, 0, 0, { jitter: 0.12 });
  yield* tick();
  green(b, plan, H, rng); yield* tick();
  hjell(b, plan.hjell, H, rng); yield* tick();
  for (const R of plan.hay) hayRack(b, R, H, rng);
  yield* tick();
  drystone(b, plan.fold.pts, 1.05, STREET.thick, H, rng); yield* tick();
  for (const B of plan.boats) faering(b, B, H, rng);
  yield* tick();
  for (const q of plan.clutter) clutter(b, q, H, rng);
  yield* tick();
}

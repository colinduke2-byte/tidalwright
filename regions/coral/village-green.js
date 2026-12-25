// Tidewright: Brightwater's grounds (22 December 2026): what lies between the houses of the lagoon village at your feet. The green
// (low turf, clover and grass tufts with bare trodden sand between, a ring of coral stones and clam shells, woven mats, a sea almond
// with a seat round it, a drum corner by the fire, a drying frame, planted beds before the meeting house), the paths (a ribbon of
// crushed coral edged with stones, from the village path to every place), a yard of its own kind for each shore house, outrigger
// canoes drawn up on the beach, nets on poles, the path lanterns, and the canoe and meeting house roof models village.js uses.
//
//   planGrounds(plan, H)  pure, called by village.js at the end of its plan: where everything is, worked out clear of the routes,
//                         the houses, the palms and one another -> plan.grounds { ..., obstacles, boxes } (the colliders of every
//                         piece a player can bump: 0.45 m tall or more). Everything is in the village's own frame (plan.pt).
//   dressGrounds(b, plan, tick)  a generator: the models into the island's merged props mesh ; its leaves (tufts, turf, the almond, the beds) in one mesh of the leaf material
//   ribbonClear(plan)     (x, z) -> true on a path: the motu's grass and scrub are taken off it
//   canoe(b, C), meetingRoof(b, M, far), almond(b, T, far)   models shared with village.js
// Global kits only (shore.js, islands/common.js): nothing home-bound. No text a player reads.
import * as THREE from 'three';
import * as S from '../../shore.js';
import { craftInSteps } from '../../npcboats.js';
import { cluster } from '../../foliage.js';
import { GROUND_WAYS, registerWays } from '../../ground-ways.js';
import { mulberry } from '../../islands/common.js';

const C = S.C, TAU = Math.PI * 2;
const COL = {
  path: C('#f3e6c4'), pathE: C('#e6d5a8'), coral: C('#efe6d2'), coralB: C('#dcd0b8'), coralC: C('#e6b8a4'), stone: C('#a89f90'), shell: C('#f6efe2'), shellIn: C('#e9b7a6'),
  turf: C('#7fbf62'), turfD: C('#5a9c4c'), clover: C('#4f9a55'), cloverL: C('#8fd07a'), blade: C('#4c9148'), tip: C('#b4dc7c'), dry: C('#c9b978'), bloom: C('#fff6ea'),
  bark: C('#7a6250'), barkL: C('#9c8268'), leafA: C('#3f8f46'), leafB: C('#5fae50'), leafC: C('#8ccb62'), leafR: C('#d1613a'), leafY: C('#e2ab4a'),
  ti: C('#b2305a'), tiD: C('#7c2348'), tiG: C('#4f9a4e'), croton: C('#e8b23c'), hib: C('#ef5a4a'), soil: C('#6b5138'),
  post: C('#6e4a30'), postL: C('#8a6040'), plank: C('#b08a5e'), bamboo: C('#cdb36a'), bambooD: C('#a98c48'), rope: C('#cdb88a'), iron: C('#3a3532'), glass: C('#f2dca0'),
  mat: C('#dcc27e'), matB: C('#9c4f34'), matD: C('#c49a52'), pand: C('#c2c27c'), pandD: C('#9fae66'), drum: C('#7c3f28'), skin: C('#efe2c4'), dark: C('#2b231c'),
  hull: C('#6a4630'), hullL: C('#a3683e'), inner: C('#c79a68'), white: C('#f2ead8'), red: C('#b5432f'), float: C('#94714c'), net: C('#7d8f86'), fA: C('#e86f3d'), fB: C('#f2e9d8'),
  thatch: C('#c7a467'), thatchL: C('#dabb7c'), thatchD: C('#94743f'), ridge: C('#7e5f34'), frond: C('#b08a4a'), frondG: C('#8a9a4a'),
};
const fr = (x, z, ry) => { const fx = Math.sin(ry), fz = Math.cos(ry), rx = Math.cos(ry), rz = -Math.sin(ry); return (u, v) => [x + rx * u + fx * v, z + rz * u + fz * v]; };

// ---- raw triangles into the builder -----------------------------------------------------------------------------------------------
/** One triangle, wound so that its front looks along `out` (a rough direction). Colours per corner or one. */
function tri(b, p, q, r, c, out, cq = c, cr = c) {
  const ax = q[0] - p[0], ay = q[1] - p[1], az = q[2] - p[2], bx = r[0] - p[0], by = r[1] - p[1], bz = r[2] - p[2];
  if ((ay * bz - az * by) * out[0] + (az * bx - ax * bz) * out[1] + (ax * by - ay * bx) * out[2] < 0) { const t = q; q = r; r = t; const u = cq; cq = cr; cr = u; }
  b.pos.push(p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2]); b.col.push(c.r, c.g, c.b, cq.r, cq.g, cq.b, cr.r, cr.g, cr.b); b.sway.push(0, 0, 0);
}
const quad = (b, p, q, r, s, c, out, c2 = c) => { tri(b, p, q, r, c, out, c, c2); tri(b, p, r, s, c, out, c2, c2); };   // p, q share c; r, s share c2
const tri2 = (b, p, q, r, c, cq, cr) => { if (b.leafy) return tri(b, p, q, r, c, [0.01, 1, 0.02], cq, cr); tri(b, p, q, r, c, [0.01, 1, 0.02], cq, cr); tri(b, p, q, r, c, [-0.01, -1, -0.02], cq, cr); };   // both sides
/** A pole with no hidden ends: five sides from (x, y0, z) to y1, and a cap when its top shows. */
function pole(b, x, y0, z, y1, r, col, cap = true) {
  const P = (k, y) => { const a = k / 5 * TAU; return [x + Math.sin(a) * r, y, z + Math.cos(a) * r]; };
  for (let k = 0; k < 5; k++) { const a = (k + 0.5) / 5 * TAU; quad(b, P(k, y0), P(k + 1, y0), P(k + 1, y1), P(k, y1), col, [Math.sin(a), 0, Math.cos(a)]); if (cap && k < 3) tri(b, P(0, y1), P(k + 1, y1), P(k + 2, y1), col, [0, 1, 0]); }
}
/** A slim stake: four sides and a flat top. */
function stake(b, x, y0, z, y1, r, col, a0 = 0) {
  const P = (k, y) => { const a = a0 + k / 4 * TAU; return [x + Math.sin(a) * r, y, z + Math.cos(a) * r]; };
  for (let k = 0; k < 4; k++) { const a = a0 + (k + 0.5) / 4 * TAU; quad(b, P(k, y0), P(k + 1, y0), P(k + 1, y1), P(k, y1), col, [Math.sin(a), 0, Math.cos(a)]); }
  quad(b, P(0, y1), P(1, y1), P(2, y1), P(3, y1), col, [0, 1, 0]);
}
/** A straight four-sided stick from p to q (rails, booms, spars), open at its ends. */
function stick(b, p, q, r, col, r2 = r) {
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], L = Math.hypot(...d) || 1, n = d.map((v) => v / L);
  const u = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], s = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], sl = Math.hypot(...s); for (let i = 0; i < 3; i++) s[i] /= sl;
  const t = [s[1] * n[2] - s[2] * n[1], s[2] * n[0] - s[0] * n[2], s[0] * n[1] - s[1] * n[0]];
  const at = (o, k, R) => { const a = k * Math.PI / 2 + Math.PI / 4, c = Math.cos(a) * R, e = Math.sin(a) * R; return [o[0] + s[0] * c + t[0] * e, o[1] + s[1] * c + t[1] * e, o[2] + s[2] * c + t[2] * e]; };
  for (let k = 0; k < 4; k++) { const a = (k + 0.5) * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), e = Math.sin(a); quad(b, at(p, k, r), at(p, k + 1, r), at(q, k + 1, r2), at(q, k, r2), col, [s[0] * c + t[0] * e, s[1] * c + t[1] * e, s[2] * c + t[2] * e]); }
}
/** A half-buried stone: an uneven lump on four corners, its foot 6 cm under the ground, a tilted three-cornered top; no hidden underside (8). */
function stone(b, x, y, z, r, h, col, rng) {
  const a0 = rng() * TAU, j = 0.88 + rng() * 0.2, c = col.clone().multiplyScalar(j), d = col.clone().multiplyScalar(j * 0.78), R = [], T = [];
  for (let k = 0; k < 4; k++) { const a = a0 + k / 4 * TAU, q = r * (0.85 + rng() * 0.4); R.push([x + Math.sin(a) * q, y - 0.06, z + Math.cos(a) * q]); }
  for (let k = 0; k < 3; k++) { const a = a0 + 0.4 + k / 3 * TAU, q = r * (0.5 + rng() * 0.25); T.push([x + Math.sin(a) * q, y + h * (0.7 + rng() * 0.4), z + Math.cos(a) * q]); }
  const o = (p, q, t) => [(p[0] + q[0] + t[0]) / 3 - x, 0.4 * r, (p[2] + q[2] + t[2]) / 3 - z];
  tri(b, T[0], T[1], T[2], c, [0, 1, 0]);
  for (const [p, q, t] of [[R[0], R[1], T[0]], [R[1], T[0], T[1]], [R[1], R[2], T[1]], [R[2], R[3], T[2]], [R[2], T[1], T[2]], [R[3], R[0], T[2]], [R[0], T[2], T[0]]]) tri(b, p, q, t, d, o(p, q, t), R.includes(q) ? d : c, c);
}
/** A giant clam's half shell stood open on the ground: a fluted fan, pale outside, flushed inside. */
function clam(b, x, y, z, ry, s) {
  const P = fr(x, z, ry), foot = (() => { const [px, pz] = P(0, 0.12 * s); return [px, y - 0.03, pz]; })(), pts = [];
  for (let k = 0; k <= 5; k++) { const t = k / 5 * 2 - 1, [px, pz] = P(t * 0.62 * s, -0.22 * s * (1 - 0.4 * t * t)); pts.push([px, y + s * (0.52 - 0.26 * t * t + (k % 2 ? 0.09 : 0)), pz]); }
  const f = [Math.sin(ry), 0.5, Math.cos(ry)], o = [-f[0], -0.3, -f[2]];
  for (let k = 0; k < 5; k++) { tri(b, foot, pts[k], pts[k + 1], COL.shellIn, f, COL.shell, COL.shell); tri(b, foot, pts[k], pts[k + 1], COL.coralB, o, COL.shell, COL.shell); }
}
/** A tuft of grass in the green's leaf mesh (seen from both sides, stirred by the wind): fine blades of uneven height from one root, the
 *  taller ones bent over (three triangles), the short ones straight (one), dark at the foot and light at the tip. */
function tuft(b, x, y, z, h, n, rng, c0 = COL.blade, c1 = COL.tip) {
  const a0 = rng() * TAU, m = Math.round(n * 1.5), sw = (v) => { const k = b.sway.length; b.sway[k - 3] = v[0]; b.sway[k - 2] = v[1]; b.sway[k - 1] = v[2]; };
  const face = (p, q, r, cp, cq, cr, s) => { b.pos.push(...p, ...q, ...r); b.col.push(cp.r, cp.g, cp.b, cq.r, cq.g, cq.b, cr.r, cr.g, cr.b); b.sway.push(0, 0, 0); sw(s); };
  for (let i = 0; i < m; i++) {
    const a = a0 + i * 2.4 + (rng() - 0.5) * 0.8, bent = i % 2 === 0, hh = h * (bent ? 0.8 + rng() * 0.6 : 0.45 + rng() * 0.35), lean = hh * (0.18 + rng() * 0.55), w = 0.008 + h * 0.028, dx = Math.sin(a), dz = Math.cos(a), t = a + (rng() - 0.5) * 1.6, sx = Math.cos(t) * w, sz = -Math.sin(t) * w, r0 = 0.02 + rng() * 0.05, cx = x + dx * r0, cz = z + dz * r0, k = 0.86 + rng() * 0.26;
    const f = c0.clone().multiplyScalar(k), e = c0.clone().lerp(c1, 0.6 + rng() * 0.4).multiplyScalar(k), p = [cx - sx, y - 0.03, cz - sz], q = [cx + sx, y - 0.03, cz + sz], top = [cx + dx * lean, y + hh, cz + dz * lean], s1 = hh * 0.12;
    if (!bent) { face(p, q, top, f, f, e, [0, 0, s1]); continue; }
    const mx = cx + dx * lean * 0.36, mz = cz + dz * lean * 0.36, my = y + hh * 0.62, g = f.clone().lerp(e, 0.55), u = [mx - sx * 0.8, my, mz - sz * 0.8], v = [mx + sx * 0.8, my, mz + sz * 0.8];
    face(p, q, v, f, f, g, [0, 0, s1 * 0.4]); face(p, v, u, f, g, g, [0, s1 * 0.4, s1 * 0.4]); face(u, v, top, g, g, e, [s1 * 0.4, s1 * 0.4, s1]);
  }
}
/** Broad leaves out from a stem's top (ti plants, crotons): folded diamonds, both sides. */
function leaves(b, x, y, z, n, L, w, up, cols, rng) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + rng() * 0.6, k = 1 - 0.35 * i / n, dx = Math.sin(a), dz = Math.cos(a), l = L * (0.8 + rng() * 0.35), rise = up * (1.2 - k), c = cols[i % cols.length], c1 = c.clone().multiplyScalar(1.25), y0 = y + i * 0.03;
    const m = [x + dx * l * 0.5, y0 + l * (0.42 + rise), z + dz * l * 0.5], tip = [x + dx * l, y0 + l * (0.18 + rise * 1.4), z + dz * l], s0 = [m[0] - dz * w, m[1] - 0.02, m[2] + dx * w], s1 = [m[0] + dz * w, m[1] - 0.02, m[2] - dx * w], o = [x, y0, z];
    tri2(b, o, s0, tip, c, c, c1); tri2(b, o, tip, s1, c, c1, c);
  }
}
/** A leaf lump: a small faceted mass (an octahedron pushed about), lighter on top. */
function lump(b, x, y, z, rx, ry, rz, c0, c1, rng) {
  const n = 6, a0 = rng() * TAU, ring = [], top = [x + (rng() - 0.5) * rx * 0.4, y + ry, z + (rng() - 0.5) * rz * 0.4], bot = [x, y - ry * 0.7, z];
  for (let k = 0; k < n; k++) { const a = a0 + k / n * TAU, q = 0.82 + rng() * 0.34; ring.push([x + Math.sin(a) * rx * q, y + (rng() - 0.5) * ry * 0.5, z + Math.cos(a) * rz * q]); }
  for (let k = 0; k < n; k++) { const p = ring[k], q = ring[(k + 1) % n], o = [p[0] + q[0] - 2 * x, 0, p[2] + q[2] - 2 * z]; const m = c1.clone().lerp(c0, 0.55); tri(b, p, q, top, m, [o[0], rx * 2, o[2]], m, c1); tri(b, p, q, bot, m, [o[0], -rx * 2, o[2]], m, c0); }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// the plan
// ---------------------------------------------------------------------------------------------------------------------------------
const GREEN = { s: 0, d: 16.6, a: 16.2, b: 9.0 };   // the green: a long round, its ring of coral stones along the edge (m)
const LAMPS = [[-88, 10.6], [-68, 10.6], [-53, 10.6], [-37, 10.6], [-20, 10.4], [-4.5, 8.2], [30, 10.6], [46, 10.6], [61, 10.6], [76, 10.6], [91, 10.6], [-53.6, 4.4], [-7.6, 107]];
const CANOES = [[28.6, 6.4, 0.1, 1, 0], [33.4, 6.8, -0.06, 1, 1], [68, 6.2, 0.08, -1, 2], [-24.4, 6.6, -0.1, -1, 3]];   // s, d, turn, the float's side, colours
/** The motu's ground as the finest terrain tile draws it (1 m cells) or the true height, whichever is higher: nothing laid on it sinks. */
export function groundTop(H) {
  const m = new Map(), at = (i, j) => { const k = i + ',' + j; let v = m.get(k); if (v === undefined) { v = H(i, j); m.set(k, v); } return v; };
  return (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j; return Math.max(H(x, z), (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v); };
}
const segD = (x, z, a, c) => { const dx = c.x - a.x, dz = c.z - a.z, L2 = dx * dx + dz * dz, t = L2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)) : 0; return Math.hypot(x - a.x - dx * t, z - a.z - dz * t); };
const inBox = (q, x, z, r) => { const dx = x - q.x, dz = z - q.z, c = Math.cos(q.rot || 0), s = Math.sin(q.rot || 0); return Math.abs(dx * c - dz * s) <= q.hw + r && Math.abs(dx * s + dz * c) <= q.hd + r; };

/** Every path of the village: { id, pts: [{x, z}], w } (w the full width). The routes people walk are these (plus the last steps up). */
function pathsOf(plan) {
  const out = [], main = []; for (let s = -90; s <= 92; s += 3.25) main.push(plan.pathAt(s));
  out.push({ id: 'shore', pts: main, w: 1.7 });
  const cut = (a, c, d) => { const L = Math.hypot(c.x - a.x, c.z - a.z) || 1, k = Math.max(0, L - d) / L; return { x: a.x + (c.x - a.x) * k, z: a.z + (c.z - a.z) * k }; };
  for (const p of Object.values(plan.places)) {
    if (['green', 'stall', 'slip', 'jettyEnd'].includes(p.id)) continue;
    let pts = [plan.pathAt(p.ps), ...p.spur]; if (p.deck) pts = pts.slice(0, 2); else if (p.id.startsWith('home:')) pts = pts.slice(0, 2);
    if (p.id === 'meeting') pts = [plan.centre, cut(plan.centre, plan.meeting, plan.meeting.dp / 2 + 0.75)];
    out.push({ id: p.id, pts, w: p.id === 'meeting' ? 1.9 : p.id === 'lookout' ? 1.15 : 1.25 });
  }
  return out;
}

/** The same in slices: a generator that yields at every few milliseconds' work (the island build's paced steps, village.js prepareVillage). */
export function planGrounds(plan, H) { const it = planSteps(plan, H); for (;;) { const s = it.next(); if (s.done) return s.value; } }
export function* planSteps(plan, H) {
  const g = groundTop(H), G = { obstacles: [], boxes: [], lamps: [], canoes: [], beds: [], mats: [], drums: [], turf: [], tufts: [], stones: [], clams: [], litter: [], fronds: [], yards: [], ground: g };
  const pt = plan.pt, faceL = plan.faceL, segs = []; G.paths = pathsOf(plan);
  for (const p of G.paths) for (let i = 1; i < p.pts.length; i++) segs.push([p.pts[i - 1], p.pts[i], p.w / 2]);
  for (const q of segs) q.push(Math.min(q[0].x, q[1].x) - q[2], Math.max(q[0].x, q[1].x) + q[2], Math.min(q[0].z, q[1].z) - q[2], Math.max(q[0].z, q[1].z) + q[2]);   // each one's box, for a quick no
  const solids = plan.causeSteps.concat(plan.causeway, plan.walk);
  const taken = [];   // { x, z, r } of what is laid so far
  const hard = [...plan.obstacles, ...plan.stallBuild.obstacles, ...plan.palmTrees], boxes = [...plan.boxes, ...plan.stallBuild.boxes];
  for (const h of plan.houses) if (h.kind === 'shore') { const [x, z] = fr(h.x, h.z, h.ry)(0, h.ver / 2 + 0.2); boxes.push({ x, z, hw: h.w / 2 + 0.2, hd: (h.dp + h.ver) / 2 + 0.3, rot: h.ry }); }
  const M = plan.meeting, D = plan.shed; boxes.push({ x: M.x, z: M.z, hw: M.w / 2 + 0.75, hd: M.dp / 2 + 0.95, rot: M.ry }, { x: D.x, z: D.z, hw: D.w / 2, hd: D.dp / 2, rot: D.ry });
  /** clear ground: off every path by r, off every collider, building and thing laid (soft: things may be walked over, so they only keep off buildings) */
  const open = (x, z, r, path = r) => segs.every(([a, c, w, x0, x1, z0, z1]) => x < x0 - path || x > x1 + path || z < z0 - path || z > z1 + path || segD(x, z, a, c) > w + path) && hard.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r) && boxes.every((q) => !inBox(q, x, z, r)) &&
    Math.hypot(plan.stall.x - x, plan.stall.z - z) > 3.0 + r && solids.every((w) => x < w.x0 - r || x > w.x1 + r || z < w.z0 - r || z > w.z1 + r);
  const free = (x, z, r, path = r) => { for (let i = 0; i < taken.length; i++) { const t = taken[i], dx = t.x - x, dz = t.z - z, q = t.r + r; if (dx * dx + dz * dz <= q * q) return false; } return open(x, z, r, path); };
  const take = (x, z, r) => taken.push({ x, z, r }), solid = (x, z, r) => { G.obstacles.push({ x, z, r }); hard.push({ x, z, r }); };
  const flat = (x, z) => ({ x, z, y: g(x, z) });

  yield;
  // the sea almond west of the meeting spur, a round seat about its trunk
  { const q = pt(-8.6, 20.2); G.tree = { ...flat(q.x, q.z), ry: faceL, seat: 1.35 }; solid(q.x, q.z, 1.6); take(q.x, q.z, 1.7); }
  yield;
  // the drum corner by the fire: three drums and a stool, a mat before them
  for (const [s, d, r, h, k] of [[12.0, 21.6, 0.34, 0.95, 0], [12.9, 20.6, 0.28, 0.75, 1], [11.2, 22.7, 0.4, 0.62, 2]]) { const q = pt(s, d); G.drums.push({ ...flat(q.x, q.z), r, h, k }); solid(q.x, q.z, r + 0.05); take(q.x, q.z, r + 0.2); }
  // the drying frame: pandanus leaf hung in strips to bleach
  { const c = pt(-14.6, 16.6), P = fr(c.x, c.z, faceL), posts = [-1.5, 0, 1.5].map((u) => { const [x, z] = P(u, 0); return flat(x, z); }); G.frame = { x: c.x, z: c.z, ry: faceL, posts };
    for (const p of posts) solid(p.x, p.z, 0.09); G.boxes.push({ x: c.x, z: c.z, hw: 1.5, hd: 0.08, rot: faceL }); boxes.push(G.boxes[G.boxes.length - 1]); take(c.x, c.z, 1.7); }
  yield;
  // beds before the meeting house: two at its corners, two between its steps
  { const P = fr(M.x, M.z, M.ry); for (const [u, v, w, d, k] of [[-9.7, 6.7, 2.6, 1.3, 0], [9.7, 6.7, 2.6, 1.3, 1], [-2.25, 5.75, 1.5, 0.7, 2], [2.25, 5.75, 1.5, 0.7, 3]]) { const [x, z] = P(u, v); G.beds.push({ x, z, ry: M.ry, w, d, k }); for (const t of [-0.5, 0, 0.5]) { const [tx, tz] = P(u + t * w * 0.7, v); take(tx, tz, d * 0.75); } } }
  // mats: under the tree, by the fire, before the drums
  for (const [s, d, a, w, l, k] of [[-3.3, 19.6, 0.5, 1.2, 1.9, 0], [-8.4, 23.4, -0.2, 1.3, 2.0, 1], [2.9, 22.6, 0.15, 1.2, 1.9, 1], [8.9, 16.4, -0.35, 1.1, 1.7, 0], [10.2, 20.4, 0.8, 1.2, 1.8, 2], [-14.4, 21.4, 1.1, 1.0, 1.7, 2]]) { const q = pt(s, d); G.mats.push({ x: q.x, z: q.z, ry: faceL + a, w, l, k }); take(q.x, q.z, l * 0.55); }
  yield;
  // canoes drawn up above the tide line, bows to the lagoon, on two rollers each
  for (const [s, d, a, side, k] of CANOES) { const q = pt(s, d), ry = faceL + a, len = 6.2, P = fr(q.x, q.z, ry), [fx, fz] = P(side * 1.75, 0), [bx, bz] = P(0, len / 2), [sx, sz] = P(0, -len / 2);
    G.canoes.push({ x: q.x, z: q.z, ry, len, side, k, y0: g(sx, sz) + 0.16, y1: g(bx, bz) + 0.16, rollers: true });
    const list = [{ x: q.x, z: q.z, hw: 0.36, hd: len / 2 - 0.1, rot: ry }, { x: fx, z: fz, hw: 0.14, hd: 1.75, rot: ry }]; G.boxes.push(...list); boxes.push(...list); for (const v of [-2, 0, 2]) { const [x, z] = P(side * 0.8, v); take(x, z, 1.4); } }
  yield;
  // nets on poles along the beach
  { const c = pt(60.6, 7.0), P = fr(c.x, c.z, faceL), posts = [-3, 0, 3].map((u) => { const [x, z] = P(u, 0); return flat(x, z); }); G.nets = { x: c.x, z: c.z, ry: faceL, posts }; for (const p of posts) solid(p.x, p.z, 0.09);
    const q = { x: c.x, z: c.z, hw: 3, hd: 0.1, rot: faceL }; G.boxes.push(q); boxes.push(q); take(c.x, c.z, 1.5); }
  yield;
  // lanterns along the shore path, at the slip and on the far beach
  for (const [s, d] of LAMPS) { const q = pt(s, d), up = d > 50 ? faceL + Math.PI : d < 6 ? faceL : faceL + Math.PI; G.lamps.push({ ...flat(q.x, q.z), ry: up }); solid(q.x, q.z, 0.12); take(q.x, q.z, 0.3); }

  // the yards: an edge down both sides and along the front of each shore house, open at the stair, each house its own kind
  const KIND = { h1: 'shells', h2: 'fence', h3: 'ti', h4: 'stakes', h5: 'croton' };
  for (const h of plan.houses) { if (h.kind !== 'shore') continue;
    const P = fr(h.x, h.z, h.ry), hw = h.w / 2 + 1.75, v1 = h.dp / 2 + h.ver + 0.8, v0 = -h.dp / 2 - 0.9, gap = 1.25, Y = { id: h.id, kind: KIND[h.id] || 'shells', runs: [], seed: h.seed };
    const lines = [[-hw, v0, -hw, v1], [-hw, v1, h.du - gap, v1], [h.du + gap, v1, hw, v1], [hw, v1, hw, v0]];
    for (const [ua, va, uc, vc] of lines) {   // in 1.1 m steps; a step that would stand on a path or against something is left open
      const L = Math.hypot(uc - ua, vc - va), n = Math.max(1, Math.round(L / 1.1)); let run = null;
      for (let i = 0; i <= n; i++) { const t = i / n, [x, z] = P(ua + (uc - ua) * t, va + (vc - va) * t); if (open(x, z, 0.12, 0.2)) { (run || (run = [])).push(flat(x, z)); } else { if (run && run.length > 1) Y.runs.push(run); run = null; } }
      if (run && run.length > 1) Y.runs.push(run);
    }
    if (Y.kind === 'fence') for (const r of Y.runs) for (let i = 1; i < r.length; i++) { const a = r[i - 1], c = r[i], q = { x: (a.x + c.x) / 2, z: (a.z + c.z) / 2, hw: Math.hypot(c.x - a.x, c.z - a.z) / 2, hd: 0.06, rot: Math.atan2(-(c.z - a.z), c.x - a.x) }; G.boxes.push(q); }
    for (const r of Y.runs) for (const p of r) take(p.x, p.z, 0.3);
    G.yards.push(Y); yield; }

  // the green's ring: coral stones, a clam shell every so often, open wherever a path goes through
  const rng = mulberry(40961), inGreen = (s, d) => ((s - GREEN.s) / GREEN.a) ** 2 + ((d - GREEN.d) / GREEN.b) ** 2;
  for (let i = 0; i < 72; i++) { const a = i / 72 * TAU, q = pt(GREEN.s + Math.sin(a) * GREEN.a, GREEN.d + Math.cos(a) * GREEN.b), r = 0.17 + rng() * 0.1; if (!free(q.x, q.z, 0.12, 0.25)) continue;
    if (i % 9 === 4) G.clams.push({ ...flat(q.x, q.z), ry: Math.atan2(plan.centre.x - q.x, plan.centre.z - q.z), s: 0.62 + rng() * 0.15 }); else G.stones.push({ ...flat(q.x, q.z), r, h: r * (0.75 + rng() * 0.4), c: rng() < 0.12 ? 2 : i % 2 }); take(q.x, q.z, r); }
  yield;
  // the paths' edges: a stone every three metres or so, side about
  for (const p of G.paths) { const step = p.id === 'lookout' ? 6.5 : p.id === 'taro' || p.id === 'palms' ? 3.6 : p.id === 'shore' ? 2.2 : 2.3; let k = 0, left = step * 0.6;
    for (let i = 1; i < p.pts.length; i++) { const a = p.pts[i - 1], c = p.pts[i], L = Math.hypot(c.x - a.x, c.z - a.z), nx = -(c.z - a.z) / (L || 1), nz = (c.x - a.x) / (L || 1);
      while (left < L) { const t = left / L, sd = k++ % 2 ? 1 : -1, o = sd * (p.w / 2 + 0.16 + rng() * 0.12), x = a.x + (c.x - a.x) * t + nx * o, z = a.z + (c.z - a.z) * t + nz * o; left += step * (0.8 + rng() * 0.4);
        if (H(x, z) < 0.55 || !free(x, z, 0.1, 0.05)) continue; const r = 0.12 + rng() * 0.09; G.stones.push({ ...flat(x, z), r, h: r * 0.85, c: rng() < 0.1 ? 2 : k % 3 ? 0 : 1 }); take(x, z, r); }
      left -= L; } yield; }
  for (let i = 0; i < 20; i++) { const a = (i + rng() * 0.4) / 20 * TAU, x = plan.taro.x + Math.sin(a) * 7.6, z = plan.taro.z + Math.cos(a) * 7.6, r = 0.16 + rng() * 0.08; if (free(x, z, 0.12, 0.3)) { G.stones.push({ ...flat(x, z), r, h: r * 0.8, c: i % 2 }); take(x, z, r); } }   // the taro patch's rim
  { const q = pt(-3.4, 109.5); G.bench = { x: q.x, z: q.z, ry: faceL + Math.PI + 0.2 }; }   // a log to sit on at the end of the path, facing the ocean
  // turf: low cushions of clover and grass between the trodden ways of the green, small ones where people gather
  for (let i = 0; i < 1500 && G.turf.length < 82; i++) { const a = rng() * TAU, q = Math.sqrt(rng()) * 0.96, s = GREEN.s + Math.sin(a) * GREEN.a * q, d = GREEN.d + Math.cos(a) * GREEN.b * q, p = pt(s, d), near = Math.hypot(p.x - plan.centre.x, p.z - plan.centre.z) < 3.6 || Math.hypot(p.x - plan.fire.x, p.z - plan.fire.z) < 3.3, r = near ? 0.24 + rng() * 0.16 : 0.42 + rng() * 0.6;
    if (!free(p.x, p.z, r * 0.8, r * 0.7)) continue; if (!(G.turf.length % 12)) yield; G.turf.push({ ...flat(p.x, p.z), r, k: rng() < 0.55 ? 0 : 1, a: rng() * TAU }); take(p.x, p.z, r * 0.85); }
  yield;
  // tufts: thick at the edges of the turf, the ring and the paths, by every post foot; then thinly over the rest of the village
  const put = (x, z, h, n, dry = 0) => { if (H(x, z) > 1.35 && open(x, z, 0.06, 0.04)) G.tufts.push({ ...flat(x, z), h, n, dry }); };
  for (const t of G.turf) if (t.r > 0.4) for (let k = 0; k < 2; k++) { const a = rng() * TAU; put(t.x + Math.sin(a) * t.r * 0.9, t.z + Math.cos(a) * t.r * 0.9, 0.14 + rng() * 0.11, 4); }
  yield;
  for (let i = 0; i < G.stones.length; i += 3) { const q = G.stones[i], a = rng() * TAU; put(q.x + Math.sin(a) * (q.r + 0.05), q.z + Math.cos(a) * (q.r + 0.05), 0.17 + rng() * 0.1, 4, rng() < 0.3 ? 1 : 0); }
  for (const h of plan.houses) if (h.kind === 'shore') { const P = fr(h.x, h.z, h.ry); yield; for (let k = 0; k < 7; k++) { const u = (rng() < 0.5 ? -1 : 1) * (h.w / 2 + 0.35 + rng() * 1.2), v = -h.dp / 2 + rng() * h.dp, [x, z] = P(u, v); put(x, z, 0.21 + rng() * 0.12, 4); } }
  yield;
  for (let i = 0; i < 40; i++) { const p = pt(-88 + rng() * 178, 13.5 + rng() * 17); put(p.x, p.z, 0.21 + rng() * 0.16, 4, rng() < 0.25 ? 1 : 0); }
  yield;
  // leaf litter under the almond (it drops red and yellow leaves all year), fallen fronds under the palms
  for (let i = 0; i < 46; i++) { const a = rng() * TAU, q = 1.7 + rng() * 3.4, x = G.tree.x + Math.sin(a) * q, z = G.tree.z + Math.cos(a) * q; if (open(x, z, 0.1, 0)) G.litter.push({ ...flat(x, z), a: rng() * TAU, k: (rng() * 3) | 0 }); }
  for (const p of plan.palmTrees) { const a = rng() * TAU, x = p.x + Math.sin(a) * 1.9, z = p.z + Math.cos(a) * 1.9; if (H(x, z) > 0.9 && free(x, z, 0.9, 0.7)) { G.fronds.push({ ...flat(x, z), a: rng() * TAU, L: 2.0 + rng() * 0.7 }); take(x, z, 0.9); } }
  for (const [s, d] of [[13.4, 13.9], [-13.2, 24.6], [5.6, 25.0]]) { const p = pt(s, d); if (free(p.x, p.z, 0.7, 0.4)) { G.fronds.push({ ...flat(p.x, p.z), a: s, L: 2.0 }); take(p.x, p.z, 0.9); } }
  return G;
}
/** The paths as a walk surface: { x0, x1, z0, z1, over(x, z) -> how high the path's sand lies over the ground there, 0 off it } (world.js walkAt): soles on it, not in it. */
export function pathsOver(plan) {
  const S = []; for (const p of plan.grounds.paths) for (let i = 1; i < p.pts.length; i++) { const a = p.pts[i - 1], c = p.pts[i], w = p.w / 2; S.push([a, c, w * 0.9, Math.min(a.x, c.x) - w, Math.max(a.x, c.x) + w, Math.min(a.z, c.z) - w, Math.max(a.z, c.z) + w]); }
  const lim = (k, f) => S.reduce((m, q) => f(m, q[k]), S[0][k]);
  return { x0: lim(3, Math.min), x1: lim(4, Math.max), z0: lim(5, Math.min), z1: lim(6, Math.max), over: (x, z) => { for (const q of S) if (x > q[3] && x < q[4] && z > q[5] && z < q[6] && segD(x, z, q[0], q[1]) < q[2]) return 0.036; return 0; } };
}
/** (x, z) -> true on or right beside a path (half its width and 0.45 m), or by a lantern or the far beach's seat: the motu's grass and scrub come off it. */
export function ribbonClear(plan) {
  const segs = []; for (const p of plan.grounds.paths) for (let i = 1; i < p.pts.length; i++) segs.push([p.pts[i - 1], p.pts[i], p.w / 2 + 0.45]);
  const discs = [...plan.grounds.lamps.map((l) => [l.x, l.z, 1.1]), [plan.grounds.bench.x, plan.grounds.bench.z, 2.4], [plan.places.lookout.x, plan.places.lookout.z, 2.0], ...(plan.shedGround || [])];
  return (x, z) => discs.some(([a, c, r]) => Math.hypot(x - a, z - c) < r) || segs.some(([a, c, w]) => segD(x, z, a, c) < w);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// the models
// ---------------------------------------------------------------------------------------------------------------------------------
/** A path: three vertices across, ragged at its edges, draped 3 cm over the ground. */
function ribbon(b, p, g, H, rng, lift) {
  const pts = []; for (let i = 1; i < p.pts.length; i++) { const a = p.pts[i - 1], c = p.pts[i], L = Math.hypot(c.x - a.x, c.z - a.z), n = Math.max(1, Math.round(L / (p.id === 'lookout' ? 3.4 : 2.3))); for (let k = i > 1 ? 1 : 0; k <= n; k++) pts.push([a.x + (c.x - a.x) * k / n, a.z + (c.z - a.z) * k / n]); }
  let last = null, m0 = COL.path;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)], L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = -(c[1] - a[1]) / L, nz = (c[0] - a[0]) / L, w = p.w / 2 * ((i === pts.length - 1 && p.id !== 'meeting') || (i === 0 && p.id === 'shore') ? 0.5 : 1);   // a way that ends narrows out
    const row = [-1, 0, 1].map((k) => { const o = k ? k * w * (0.86 + rng() * 0.3) : (rng() - 0.5) * 0.2, x = pts[i][0] + nx * o, z = pts[i][1] + nz * o; return [x, g(x, z) + (k ? lift - 0.015 : lift + 0.012), z]; });
    if (last && H(pts[i][0], pts[i][1]) > 0.35) for (const k of [0, 1]) { const e = k ? [last[2], row[2], row[1], last[1]] : [last[0], row[0], row[1], last[1]]; quad(b, e[0], e[1], e[2], e[3], COL.pathE, [0, 1, 0], m0); }
    m0 = COL.path.clone().multiplyScalar(0.9 + rng() * 0.12);   // trodden unevenly
    last = row;
  }
}
/** A patch of clover or turf creeping over the sand: no cushion and no edge. Its rim takes the colour the ground has there (paint), so it
 *  runs out into the sand; round in the middle, uneven outside, with blades and clover heads out to its ends. b: the ground's solid mesh, gb: the leaves'. */
function turfPatch(b, gb, t, g, paint) {
  const n = t.r > 0.4 ? 13 : 8, k = t.k, c0 = k ? COL.turfD : COL.clover, c1 = k ? COL.turf : COL.cloverL, rng = mulberry((t.a * 1e5) | 0), y1 = 0.02 + t.r * 0.012, top = [t.x, g(t.x, t.z) + y1, t.z], In = [], Out = [], ci = [], co = [];
  for (let i = 0; i < n; i++) {
    const a = t.a + (i + (rng() - 0.5) * 0.5) / n * TAU, q = t.r * (0.52 + rng() * 0.46), q1 = q + 0.05 + t.r * (0.07 + rng() * 0.12), at = (d, h) => { const x = t.x + Math.sin(a) * d, z = t.z + Math.cos(a) * d; return [x, g(x, z) + h, z]; };
    In.push(at(q, 0.017)); Out.push(at(q1, -0.004)); const o = Out[i]; co.push(paint(o[0], o[2])); ci.push(c0.clone().lerp(c1, 0.2 + 0.5 * rng()).lerp(co[i], 0.3 + 0.22 * rng()));
  }
  const mid = c0.clone().lerp(c1, 0.4 + 0.5 * rng()).lerp(paint(t.x, t.z), 0.22);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(b, In[i], In[j], top, ci[i], [0, 1, 0], ci[j], mid); tri(b, Out[i], Out[j], In[j], co[i], [0, 1, 0], co[j], ci[j]); tri(b, Out[i], In[j], In[i], co[i], [0, 1, 0], ci[j], ci[i]); }
  for (let i = 0; i < Math.round(t.r * 6); i++) {
    const a = rng() * TAU, q = Math.sqrt(rng()) * t.r * 1.0, x = t.x + Math.sin(a) * q, z = t.z + Math.cos(a) * q, y = g(x, z) + y1 * Math.max(0, 1 - q / t.r);
    tuft(gb, x, y, z, k ? 0.12 + rng() * 0.12 : 0.08 + rng() * 0.05, 4, rng, k ? COL.blade : COL.clover, k ? COL.tip : COL.cloverL);
    if (!k && i % 2) { const s = 0.024, u = x + (rng() - 0.5) * 0.25, w = z + (rng() - 0.5) * 0.25; for (const e of [0, 1.05]) { const p = (m) => [u + Math.sin(e + m * TAU / 3) * s, y + 0.085 + e * 0.004, w + Math.cos(e + m * TAU / 3) * s]; tri(gb, p(0), p(1), p(2), COL.bloom, [0, 1, 0]); } }
  }
}
function wovenMat(b, m, g) {   // a pandanus mat laid on the ground: a dark border, bands across, frayed ends
  const P = fr(m.x, m.z, m.ry), at = (u, v, e = 0) => { const [x, z] = P(u, v); return [x, g(x, z) + 0.045 + e, z]; }, w = m.w / 2, l = m.l / 2, bc = [COL.matB, COL.dark, COL.matD][m.k];
  const N = 4; for (let i = 0; i < N; i++) { const v0 = -l + i * m.l / N, v1 = v0 + m.l / N; quad(b, at(-w, v0), at(w, v0), at(w, v1), at(-w, v1), i % 2 ? COL.mat : COL.matD, [0, 1, 0]); }
  for (const s of [-1, 1]) { quad(b, at(s * w, -l, 0.012), at(s * w, l, 0.012), at(s * (w - 0.1), l, 0.012), at(s * (w - 0.1), -l, 0.012), bc, [0, 1, 0]); quad(b, at(-w, s * (l - 0.22), 0.014), at(w, s * (l - 0.22), 0.014), at(w, s * (l - 0.12), 0.014), at(-w, s * (l - 0.12), 0.014), bc, [0, 1, 0]); }
  tri(b, at(-0.16, 0, 0.016), at(0.16, 0, 0.016), at(0, 0.26, 0.016), bc, [0, 1, 0]); tri(b, at(-0.16, 0, 0.016), at(0.16, 0, 0.016), at(0, -0.26, 0.016), bc, [0, 1, 0]);
}
/** The sea almond (T { x, z, y, seat }): flat tiers of leaf round a straight trunk, buttress roots, red and gold leaves among the green. */
export function almond(b, T, far = false, gb = null) { const g = almondSteps(b, T, far, gb); let r = g.next(); while (!r.done) r = g.next(); return r.value; }
/** The same, a bough at a time. */
export function* almondSteps(b, T, far = false, gb = null) {
  const rng = mulberry(7717), { x, y, z } = T;
  if (far) { for (const [h, r, t] of [[3.6, 4.0, 0.7], [5.3, 2.9, 0.7], [6.8, 1.6, 0.8]]) lump(b, x, y + h, z, r, t, r, COL.leafA, COL.leafC, rng); return; }
  stick(b, [x, y - 0.3, z], [x + 0.12, y + 3.4, z + 0.05], 0.36, COL.bark, 0.24); stick(b, [x + 0.12, y + 3.4, z + 0.05], [x, y + 6.9, z], 0.24, COL.barkL, 0.08);
  for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.3 + rng() * 0.4, L = 0.95 + rng() * 0.3, dx = Math.sin(a), dz = Math.cos(a), p = [x + dx * 0.2, y + 0.95, z + dz * 0.2], q = [x + dx * L, y - 0.05, z + dz * L]; for (const s of [-1, 1]) tri(b, p, q, [x + dx * 0.25 - dz * 0.17 * s, y - 0.05, z + dz * 0.25 + dx * 0.17 * s], COL.bark, [-dz * s, 0.4, dx * s], COL.barkL, COL.bark); }
  // the crown: whorls of near-level boughs spreading wide, one over another with air between; at the end of each and half way along it a
  // flat spray of small broad leaves (cards of the leaf atlas in gb, the green's leaf mesh), light above, a little drooping, one here and there turned red or gold
  const warm = new THREE.Color(), leafy = (px, py, pz, r) => {
    const tone = 0.1 + rng() * 0.4, turn = rng(), hot = turn < 0.1 ? COL.leafR : turn < 0.24 ? COL.leafY : null, c = new THREE.Vector3(px, py + 0.05, pz), rx = r * 1.12, ry = r * 0.27;
    cluster(gb, { c, rx, ry, rz: rx, n: 7, size: [r * 0.8, r * 1.1], cells: ['rosette', 'spoon', 'glossy'], belly: 0.4, hole: 0.45, rng, sway: (p) => 0.01 + 0.03 * Math.hypot(p.x - px, p.z - pz) / rx,
      col: (p, t) => (hot && t < 0.17 ? warm.copy(hot) : warm.copy(COL.leafA).lerp(COL.leafC, Math.max(0, Math.min(1, tone + 0.4 * (p.y - py) / ry + 0.3 * t)))) });
  };
  for (const [h, n, R, r] of [[3.3, 7, 3.7, 1.05], [4.3, 7, 3.9, 1.05], [5.25, 6, 3.0, 1.0], [6.05, 4, 1.9, 0.95]]) for (let i = 0; i < n; i++) {
    yield;
    const a = (i + 0.35 * rng()) / n * TAU + h * 1.7, L = R * (0.84 + rng() * 0.26), dx = Math.sin(a), dz = Math.cos(a), rise = 0.3 + rng() * 0.3, Y = (t) => y + h + rise * Math.sin(t * 2.2) - 0.12, s = i % 2 ? 1 : -1;
    stick(b, [x + dx * 0.1, y + h - 0.4, z + dz * 0.1], [x + dx * L * 0.85, Y(0.85), z + dz * L * 0.85], 0.085, COL.bark, 0.03);
    leafy(x + dx * L, Y(1), z + dz * L, r * (0.85 + rng() * 0.3));
    leafy(x + dx * L * 0.62 + dz * s * r * 0.6, Y(0.62) + 0.16, z + dz * L * 0.62 - dx * s * r * 0.6, r * (0.85 + rng() * 0.25));
    if (h < 4) leafy(x + dx * L * 0.4 - dz * s * r * 0.5, Y(0.4) + 0.1, z + dz * L * 0.4 + dx * s * r * 0.5, r * 0.85);
  }
  leafy(x - 0.1, y + 6.9, z + 0.1, 1.15);
  const N = 8, r0 = T.seat - 0.42, r1 = T.seat, sy = y + 0.44;   // the seat: a ring of planks on short legs
  for (let k = 0; k < N; k++) { const a = k / N * TAU, c = (k + 1) / N * TAU, m = (a + c) / 2, P = (t, r, yy) => [x + Math.sin(t) * r, yy, z + Math.cos(t) * r], col = k % 2 ? COL.plank : COL.postL, o = [Math.sin(m), 0, Math.cos(m)];
    quad(b, P(a, r1, sy), P(c, r1, sy), P(c, r0, sy), P(a, r0, sy), col, [0, 1, 0]); quad(b, P(a, r1, sy), P(c, r1, sy), P(c, r1, sy - 0.09), P(a, r1, sy - 0.09), COL.post, o); if (k % 2) pole(b, x + Math.sin(a) * (r1 - 0.12), y - 0.35, z + Math.cos(a) * (r1 - 0.12), sy - 0.02, 0.07, COL.post, false); }
}
/** An outrigger canoe (npcboats.js): her ends swept up, a slim float on two booms. C { x, z, ry, len, side, y0 (stern), y1 (bow), k, rollers } */
export function canoe(b, K) { const g = canoeSteps(b, K); let r = g.next(); while (!r.done) r = g.next(); return r.value; }
export function* canoeSteps(b, K) {
  const { len, side = -1, k = 0 } = K, P = fr(K.x, K.z, K.ry), yAt = (v) => K.y0 + (K.y1 - K.y0) * (v / len + 0.5);
  yield* craftInSteps(b, 'canoe', { hull: ['#7a4c2c', '#c9bda0', '#8d5d38', '#6a4028'][k % 4], trim: ['#c8503a', '#c8503a', '#4a382a', '#e9dfc4'][k % 4], side, seed: k }, 1, K.x, (K.y0 + K.y1) / 2 + 0.17, K.z, K.ry, -Math.atan2(K.y1 - K.y0, len), 0, 1, 1, len / 5.4);
  if (K.rollers) for (const v of [-1.7, 1.6]) { const p = P(-0.6, v), q = P(0.6, v); stick(b, [p[0], yAt(v) - 0.09, p[1]], [q[0], yAt(v) - 0.09, q[1]], 0.13, COL.post); }
}
/** The meeting house's saddle roof as a surface: at(t, k, lift)(side): t -1..1 along the ridge, k 0 at the ridge to 1 at the eave; its upper tier ends at mid. */
export function meetingShape(M) {
  const P = fr(M.x, M.z, M.ry), y = M.floor + 2.7, E = (M.w + 2.6) / 2, V = (M.dp + 3) / 2, mid = 0.45;
  const ridgeY = (t) => y + 5.7 + 2.2 * t ** 4, ridgeU = (t) => t * (E + 1.5), eaveY = (t) => y + 0.35 * t ** 4;
  const at = (t, k, lift = 0) => { const q = Math.min(1, k), up = Math.pow(1 - q, 1.35), u = ridgeU(t) + (E * t - ridgeU(t)) * q; return (s) => { const [x, z] = P(u, s * V * q); return [x, eaveY(t) + (ridgeY(t) - eaveY(t)) * up + lift, z]; }; };
  return { at, mid, half: E };
}
/**
 * The meeting house's roof: a tall saddle of thatch in two tiers, its ridge swept up at the ends and run out past the eaves, the
 * gables closed with painted boards, so it stands over the palms' feet and is known from across the lagoon. The eaves are where they
 * were. M: plan.meeting. far: the outline only.
 */
export function meetingRoof(b, M, far = false) {
  const P = fr(M.x, M.z, M.ry), y = M.floor + 2.7, E = (M.w + 2.6) / 2, V = (M.dp + 3) / 2, N = far ? 4 : 8;
  const { at, mid } = meetingShape(M);
  const fx = Math.sin(M.ry), fz = Math.cos(M.ry), rx = Math.cos(M.ry), rz = -Math.sin(M.ry);
  for (let i = 0; i < N; i++) { const a = -1 + 2 * i / N, c = a + 2 / N;
    for (const s of [-1, 1]) { const o = [fx * s, 0.8, fz * s], n = [-o[0], -0.8, -o[2]], j = i % 2 ? COL.thatch : COL.thatch.clone().multiplyScalar(0.95);
      quad(b, at(a, 0)(s), at(c, 0)(s), at(c, mid + 0.05, 0.3)(s), at(a, mid + 0.05, 0.3)(s), COL.thatchL, o, j);
      quad(b, at(a, mid - 0.03)(s), at(c, mid - 0.03)(s), at(c, 1)(s), at(a, 1)(s), j, o, COL.thatchL);
      if (far) continue;
      quad(b, at(a, mid + 0.05, 0.3)(s), at(c, mid + 0.05, 0.3)(s), at(c, mid + 0.05, 0.02)(s), at(a, mid + 0.05, 0.02)(s), COL.thatchD, o);   // the upper tier's thick edge
      quad(b, at(a, 1)(s), at(c, 1)(s), at(c, 1, -0.2)(s), at(a, 1, -0.2)(s), COL.thatchD, o);                                                    // the eave's
      quad(b, at(a, 0, -0.25)(s), at(c, 0, -0.25)(s), at(c, mid, -0.15)(s), at(a, mid, -0.15)(s), COL.thatchD, n); quad(b, at(a, mid, -0.15)(s), at(c, mid, -0.15)(s), at(c, 1, -0.2)(s), at(a, 1, -0.2)(s), COL.thatchD, n);   // seen from inside
      quad(b, at(a, 0, 0.2)(s), at(c, 0, 0.2)(s), at(c, 0.07, 0.12)(s), at(a, 0.07, 0.12)(s), COL.ridge, o); } }
  for (const e of [-1, 1]) {   // the gables
    const o = [rx * e, 0, rz * e], under = (q, s) => { const t = 0.75 * e, k = q < mid ? q / mid : (q - mid) / (1 - mid), p = q < mid ? at(t, 0, -0.25)(s) : at(t, mid, -0.15)(s), r = q < mid ? at(t, mid, -0.15)(s) : at(t, 1, -0.2)(s); return p.map((v, i) => v + (r[i] - v) * k); }, wallAt = (h, s) => { if (s) return under(1 - Math.pow(h, 1 / 1.35), s); const p = under(1 - Math.pow(h, 1 / 1.35), 1), q = under(1 - Math.pow(h, 1 / 1.35), -1); return p.map((v, i) => (v + q[i]) / 2); };   // in the roof's own section at a station of it, so the roof lies close over the boards
    const bands = far ? [[0.04, 1, COL.matB]] : [[0.05, 0.16, COL.dark], [0.16, 0.3, COL.white], [0.3, 0.4, COL.red], [0.4, 0.58, COL.matD], [0.58, 0.68, COL.dark], [0.68, 0.98, COL.white]];
    for (const [h0, h1, c] of bands) { quad(b, wallAt(h0, -1), wallAt(h0, 1), wallAt(h1, 1), wallAt(h1, -1), c, o); if (!far) quad(b, wallAt(h0, -1), wallAt(h0, 1), wallAt(h1, 1), wallAt(h1, -1), COL.thatchD, [-o[0], 0, -o[2]]); }
    if (far) continue;
    const dot = (h, u, f) => { const p = wallAt(h, 0); return [p[0] + fx * u + rx * e * f, p[1], p[2] + fz * u + rz * e * f]; };
    for (let k = -2; k <= 2; k++) for (const h of [0.175, 0.285]) tri(b, dot(0.23, k * 1.05 - 0.34, 0.04), dot(0.23, k * 1.05 + 0.34, 0.04), dot(h, k * 1.05, 0.04), k % 2 ? COL.red : COL.dark, o);   // a row of painted diamonds
    for (const s of [-1, 1]) { stick(b, at(e, 0, -0.05)(s), at(e, mid + 0.02, 0.05)(s), 0.17, COL.post); stick(b, at(e, mid - 0.03, 0.03)(s), at(e, 1, -0.1)(s), 0.13, COL.post); }   // the barge boards
    { const p = at(e, 0, 0.1)(1), q = [p[0] + rx * e * 0.9, p[1] + 1.2, p[2] + rz * e * 0.9]; stick(b, p, q, 0.12, COL.red, 0.03); }   // the horn on the ridge's end
  }
}
/** A path lantern: a post with a bracket, a hood over a pale glass (village-lights.js lights it). L { x, y, z, ry }; the flame at LAMP. */
export const PLAMP = { h: 2.3, arm: 0.34, glass: 2.02 };
function pathLamp(b, L) {
  const P = fr(L.x, L.z, L.ry), [gx, gz] = P(0, PLAMP.arm), y = L.y, h = PLAMP.glass; pole(b, L.x, y - 0.35, L.z, y + PLAMP.h, 0.065, COL.postL);
  { const [x, z] = P(0, -0.1); stick(b, [x, y + 2.2, z], [gx, y + 2.32, gz], 0.035, COL.post); }
  lampHead(b, gx, y + h, gz, L.ry);
}
function yard(b, Y, g, gb = b) {
  const rng = mulberry(Y.seed * 331 + 5);
  for (const run of Y.runs) for (let i = 0; i < run.length; i++) { const p = run[i], q = run[i + 1];
    if (Y.kind === 'fence') { stake(b, p.x, p.y - 0.25, p.z, p.y + 0.72, 0.05, COL.bambooD); if (q) for (const h of [0.32, 0.6]) stick(b, [p.x, p.y + h, p.z], [q.x, q.y + h, q.z], 0.032, COL.bamboo); }
    else if (Y.kind === 'ti') { if (i % 2) stone(b, p.x, p.y, p.z, 0.15, 0.12, COL.coral, rng); else { stick(b, [p.x, p.y - 0.1, p.z], [p.x, p.y + 0.3, p.z], 0.025, COL.post); leaves(gb, p.x, p.y + 0.16, p.z, 6, 0.42, 0.055, 1.1, i % 4 ? [COL.ti, COL.tiD] : [COL.tiG, COL.ti], rng); } }
    else if (Y.kind === 'stakes') { for (const t of q ? [0, 0.5] : [0]) { const x = q ? p.x + (q.x - p.x) * t : p.x, z = q ? p.z + (q.z - p.z) * t : p.z, y = g(x, z); stake(b, x, y - 0.15, z, y + 0.2 + rng() * 0.16, 0.1, rng() < 0.4 ? COL.post : COL.postL, rng()); } }
    else if (Y.kind === 'croton') { if (i % 3 === 1) leaves(gb, p.x, p.y - 0.02, p.z, 6, 0.32, 0.07, 0.8, [COL.tiG, COL.croton], rng); else stone(b, p.x, p.y, p.z, 0.16 + rng() * 0.06, 0.15, COL.stone, rng); }
    else if (i % 3 === 1) clam(b, p.x, p.y, p.z, rng() * TAU, 0.42 + rng() * 0.12); else stone(b, p.x, p.y, p.z, 0.15 + rng() * 0.07, 0.15, i % 2 ? COL.coral : COL.coralC, rng); }
}
function bed(b, B, g, gb = b) {   // a raised bed: soil in a frame of coral stones, ti plants and crotons, hibiscus on the big ones
  const P = fr(B.x, B.z, B.ry), rng = mulberry(900 + B.k * 17), w = B.w / 2, d = B.d / 2, at = (u, v, e) => { const [x, z] = P(u, v); return [x, g(x, z) + e, z]; };
  quad(b, at(-w, -d, 0.1), at(w, -d, 0.1), at(w, d, 0.1), at(-w, d, 0.1), COL.soil, [0, 1, 0]);
  const per = 2 * (B.w + B.d), n = Math.round(per / 0.52); for (let i = 0; i < n; i++) { let t = i / n * per, u, v; if (t < B.w) { u = -w + t; v = d; } else if ((t -= B.w) < B.d) { u = w; v = d - t; } else if ((t -= B.d) < B.w) { u = w - t; v = -d; } else { u = -w; v = -d + t - B.w; } const p = at(u, v, 0); stone(b, p[0], p[1], p[2], 0.17 + rng() * 0.05, 0.19, i % 2 ? COL.coral : COL.coralB, rng); }
  const m = B.w > 2 ? 4 : 2; for (let i = 0; i < m; i++) { const p = at(-w + (i + 0.5) / m * B.w, (i % 2 ? 0.18 : -0.18) * B.d, 0.08);
    if (i % 2) leaves(gb, p[0], p[1], p[2], 8, 0.42, 0.08, 0.7, [COL.tiG, COL.croton, COL.leafC], rng); else { stick(b, p, [p[0], p[1] + 0.55, p[2]], 0.03, COL.post); leaves(gb, p[0], p[1] + 0.38, p[2], 9, 0.55, 0.07, 1.1, [COL.ti, COL.tiD, COL.hib], rng); } }
}
function dryingFrame(b, F) {
  const [p, m, q] = F.posts; for (const r of F.posts) pole(b, r.x, r.y - 0.3, r.z, Math.max(p.y, q.y) + 1.75, 0.055, COL.postL);
  const y = Math.max(p.y, q.y) + 1.66, y2 = y - 0.75; for (const h of [y, y2]) stick(b, [p.x, h, p.z], [q.x, h, q.z], 0.035, COL.bambooD);
  for (let i = 0; i < 13; i++) { const t = 0.05 + i / 12 * 0.9, x = p.x + (q.x - p.x) * t, z = p.z + (q.z - p.z) * t, nx = (q.x - p.x) / 3, nz = (q.z - p.z) / 3, w = 0.085, L = 0.95 + (i * 7 % 5) * 0.09, c = i % 3 ? COL.pand : COL.pandD, o = [-nz, 0, nx], n = [nz, 0, -nx], e = i % 2 ? 0.05 : -0.05;
    const a = [x - nx * w, y + 0.03, z - nz * w], d = [x + nx * w, y + 0.03, z + nz * w], g1 = [x + nx * w - nz * e, y - L, z + nz * w + nx * e], g0 = [x - nx * w - nz * e, y - L, z - nz * w + nx * e]; quad(b, a, d, g1, g0, c, o); quad(b, a, d, g1, g0, c, n); }
}
function netPoles(b, N) {   // a seine hung in two bays: a head rope with floats, the mesh as crossed strips, a lead line
  for (const p of N.posts) pole(b, p.x, p.y - 0.4, p.z, p.y + 1.95, 0.06, COL.postL);
  for (let s = 0; s < 2; s++) { const a = N.posts[s], c = N.posts[s + 1], M = 7, nx = -(c.z - a.z) / 3, nz = (c.x - a.x) / 3;
    const at = (t, h) => { const sag = 0.28 * 4 * t * (1 - t), y = a.y + (c.y - a.y) * t + 0.35 + (1.5 - sag) * h; return [a.x + (c.x - a.x) * t, y, a.z + (c.z - a.z) * t]; };
    for (let i = 0; i < 4; i++) stick(b, at(i / 4, 1), at((i + 1) / 4, 1), 0.02, COL.rope);
    for (const d of [-1, 1]) for (let i = -2; i < M; i++) { const t0 = Math.max(0, i / M), t1 = Math.min(1, (i + 2.6) / M), h0 = (t0 * M - i) / 2.6, h1 = (t1 * M - i) / 2.6; const p = at(d > 0 ? t0 : 1 - t0, h0), q = at(d > 0 ? t1 : 1 - t1, h1), w = 0.018, P2 = [p[0], p[1] + w * 2, p[2]], Q2 = [q[0], q[1] + w * 2, q[2]]; quad(b, p, q, Q2, P2, COL.net, [nx, 0, nz]); quad(b, p, q, Q2, P2, COL.net, [-nx, 0, -nz]); }
    for (let i = 0; i < 4; i++) { const p = at((i + 0.5) / 4, 1); lump(b, p[0], p[1] + 0.04, p[2], 0.08, 0.08, 0.08, i % 2 ? COL.fA : COL.fB, i % 2 ? COL.fA : COL.fB, mulberry(i + 3)); } }
}
function drum(b, D) {   // a carved drum: a waisted body, a painted band, a pale skin
  const N = 7, P = (k, r, h) => { const a = k / N * TAU; return [D.x + Math.sin(a) * r, D.y + h, D.z + Math.cos(a) * r]; }, rows = [[D.r * 0.82, -0.06, COL.drum], [D.r * 0.7, D.h * 0.3, COL.drum], [D.r, D.h * 0.72, [COL.white, COL.red, COL.matD][D.k]], [D.r, D.h, COL.drum]];
  for (let i = 1; i < rows.length; i++) for (let k = 0; k < N; k++) { const a = (k + 0.5) / N * TAU; quad(b, P(k, rows[i - 1][0], rows[i - 1][1]), P(k + 1, rows[i - 1][0], rows[i - 1][1]), P(k + 1, rows[i][0], rows[i][1]), P(k, rows[i][0], rows[i][1]), rows[i - 1][2], [Math.sin(a), 0, Math.cos(a)]); }
  for (let k = 1; k < N - 1; k++) tri(b, P(0, D.r * 1.02, D.h), P(k, D.r * 1.02, D.h), P(k + 1, D.r * 1.02, D.h), COL.skin, [0, 1, 0]);
}
function fallenFrond(b, f, g) {
  const dx = Math.sin(f.a), dz = Math.cos(f.a), at = (t, o) => { const x = f.x + dx * (t - 0.5) * f.L + dz * o, z = f.z + dz * (t - 0.5) * f.L - dx * o; return [x, g(x, z) + (o ? 0.02 : 0.07), z]; };
  for (let i = 0; i < 7; i++) { const t = i / 7, u = t + 0.13, w = 0.46 * Math.sin(Math.PI * (0.16 + 0.8 * t)), c = i % 2 ? COL.frond : COL.frondG; for (const s of [-1, 1]) tri(b, at(t, 0), at(u, 0), at(u + 0.12, s * w), COL.frond, [0, 1, 0], c, c); }
}

/** All of it into builder b, in steps (tick: village.js's pace). */
/** A lantern's head hung at (x, y, z), the flame's place: a pale glass under a woven hood. The village's lanterns are all of this make. */
export function lampHead(b, x, y, z, ry, hook = 0) {
  for (let k = 0; k < 4; k++) { const c = (k, r, yy) => { const a = ry + k * Math.PI / 2 + Math.PI / 4; return [x + Math.sin(a) * r, y + yy, z + Math.cos(a) * r]; }, a = ry + (k + 1) * Math.PI / 2, o = [Math.sin(a), 0.4, Math.cos(a)];
    quad(b, c(k, 0.1, -0.15), c(k + 1, 0.1, -0.15), c(k + 1, 0.13, 0.12), c(k, 0.13, 0.12), COL.glass, o); tri(b, c(k, 0.22, 0.11), c(k + 1, 0.22, 0.11), [x, y + 0.3, z], COL.thatchD, o, COL.thatchD, COL.thatch); }
  if (hook) stick(b, [x, y + 0.25, z], [x, y + 0.25 + hook, z], 0.018, COL.iron);
}
export { lump, stone, tuft };

/** Generator g to its end, at a caller's pace (tick, as below): what g returns. */
export function* paced(g, tick) { let r; while (!(r = g.next()).done) yield* tick(); return r.value; }
export function* dressGrounds(b, plan, tick, K = null) {
  const G = plan.grounds, g = G.ground, H = plan.H, rng = mulberry(5309), gb = new S.Builder(5310), _p = new THREE.Color(); gb.leafy = true;   // gb: the leaves, one mesh in the leaf material (seen from both sides, so each is drawn once)
  const paint = (x, z) => { const y = H(x, z), nx = H(x - 0.5, z) - H(x + 0.5, z), nz = H(x, z - 0.5) - H(x, z + 0.5); return (K ? K.shape.color(x, z, y, 1 / Math.hypot(nx, 1, nz), _p.copy(COL.path)) || _p : _p.copy(COL.pathE)).clone(); };
  // the paths: the ground's own shader draws them (ground-ways.js), with a soft uneven edge the grass grows into; the old ribbon where that is off
  if (K && GROUND_WAYS.on) K.disposers.push(registerWays(K.I.id, { ways: G.paths.map((p) => ({ pts: p.pts.map((q) => [q.x, q.z]), hw: p.w / 2 * 0.94 })), colours: ['#f7ebcb', '#c9b07c'] }));
  else for (let i = 0; i < G.paths.length; i++) { ribbon(b, G.paths[i], g, H, rng, i ? 0.03 : 0.042); yield* tick(); }
  for (const t of G.turf) { turfPatch(b, gb, t, g, paint); yield* tick(); }
  for (let i = 0; i < G.tufts.length; i++) { const t = G.tufts[i]; tuft(gb, t.x, t.y, t.z, t.h, t.n, rng, t.dry ? COL.pandD : COL.blade, t.dry ? COL.dry : COL.tip); if ((i & 63) === 63) yield* tick(); }
  for (const q of G.stones) stone(b, q.x, q.y, q.z, q.r, q.h, [COL.coral, COL.coralB, COL.coralC][q.c], rng); yield* tick();
  for (const q of G.clams) clam(b, q.x, q.y, q.z, q.ry, q.s); yield* tick(); for (const m of G.mats) { wovenMat(b, m, g); yield* tick(); } for (const B of G.beds) { bed(b, B, g, gb); yield* tick(); }
  yield* paced(almondSteps(b, G.tree, false, gb), tick); for (const D of G.drums) drum(b, D); dryingFrame(b, G.frame); netPoles(b, G.nets); yield* tick();
  for (const l of G.litter) { const s = 0.09, c = [COL.leafR, COL.leafY, COL.frond][l.k], dx = Math.sin(l.a) * s, dz = Math.cos(l.a) * s, y = l.y + 0.03; quad(b, [l.x - dx * 1.5, y, l.z - dz * 1.5], [l.x + dz * 0.8, y + 0.02, l.z - dx * 0.8], [l.x + dx * 1.5, y + 0.01, l.z + dz * 1.5], [l.x - dz * 0.8, y + 0.02, l.z + dx * 0.8], c, [0, 1, 0]); }
  yield* tick(); for (const f of G.fronds) fallenFrond(b, f, g); yield* tick(); for (const Y of G.yards) { yard(b, Y, g, gb); yield* tick(); }
  { const B = G.bench, P = fr(B.x, B.z, B.ry), [ax, az] = P(-1, 0), [cx, cz] = P(1, 0); stick(b, [ax, g(ax, az) + 0.24, az], [cx, g(cx, cz) + 0.24, cz], 0.2, COL.barkL, 0.17); for (const u of [-0.7, 0.7]) { const [x, z] = P(u, 0); stone(b, x, g(x, z), z, 0.26, 0.14, COL.coralB, rng); } }
  for (const c of G.canoes) yield* paced(canoeSteps(b, c), tick); for (const l of G.lamps) pathLamp(b, l); yield* tick();
  if (K && K.group) { const m = new THREE.Mesh(yield* gb.geometrySteps(true), S.mats().leaf); m.name = 'brightwater-leaves'; m.castShadow = m.receiveShadow = true; m.updateMatrix(); m.matrixAutoUpdate = false; K.group.add(m); yield* tick(); }
}

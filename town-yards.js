// Tidewright: Gullhaven's yards. What fills the ground between and behind the buildings: walled cottage gardens, the walls of the
// lanes, the worked terraces above the west bank, the allotments, the school yard and the museum's orchard.
//
// Two halves, so a test can check the first without drawing anything (tests/town/yards-node.mjs):
//   planYards(L, H) -> plan          where everything stands. Pure: the town's layout (town.js layoutGen) and the ground, nothing else.
//                                    planYardsSteps is the same as a generator (the town's builds run it in slices).
//   buildYardsSteps(K, plan, out)    draws the plan into a kit (town-kit.js makeKit): solid colour only, no new draw calls;
//                                    out = { obstacles, boxes } gets what walkers bump into
//   buildYardsFar(K, plan)           the same walls, hedges, trees and terraces as a few boxes each, for the far town and the shadow proxy
//
// The plan is data plus rules. The data (GARDENS, TERRACES, ALLOT below) says what each garden wants: how wide, how deep, which side the
// gate is on, what grows there. The rules (makeClear) refuse any piece that would stand on a street or its verge, the square, a door's
// approach, a spot, a lamp, a house or its plot, the trail, the hard, the quay or the slip; a garden is shrunk to fit and a wall that
// still meets something there simply stops short, as real ones do.
// Every solid is seated on the ground under its own corners: walls step down a slope in pieces of at most 1.5 m, footings 0.3 m deep.
import { hash, lin, vnoise, PAL, WASH } from './town-kit.js';
import * as TP from './town-plan.js';
import { mass, herb } from './town-leaves.js';   // leaf cards for the near town's fruit trees and garden plants
import { LAND } from './islands-extra/land-gullhaven.js';   // the hill's footpaths, which come down through the yards (plain data)

const mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k], mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const GRASS = lin('#6f8a3c'), GRASS2 = lin('#5d7a34'), EARTH = lin('#5f4c38'), EARTH2 = lin('#6d5a42'), TROD = lin('#8f7f63'), SLAB = lin('#a39c8c'), LIME = lin('#e4dfd0');
const LEAF = ['#4f7a34', '#5d8a3a', '#43692c', '#6a9440'].map(lin), CROP = ['#6f9a48', '#4f7f3a', '#8aa84e', '#5b8a6a', '#7a9a3a'].map(lin), FUCHSIA = lin('#3f6430'), PRIVET = lin('#4a6a34'), BARK = lin('#5a4a3c');
const BLOOM = ['#e86f8f', '#f2c14e', '#f4f0e6', '#a98be0', '#e8553d', '#c23a6a'].map(lin), FCH = lin('#c4304f'), FCH_SKIRT = lin('#7a4aa8'), GORSE = lin('#f0c030'), APPLE = lin('#c2402c'), PEAR = lin('#c9b84a');

// ───────────────────────── the data ─────────────────────────
// Each cottage's garden, in the cottage's own frame (+x along its front, to the right as you stand in the street facing it; -z behind).
// l, r: the width of the side yard at -x / +x beyond the house's plot (0: none); deep: how far back it goes; gate: the yard with the gate;
// wall: dry stone, lime-washed, or a hedge on a low bank; feats: what stands across the garden behind the house, one patch about 3 m wide each.
export const GARDENS = {
  cottage0: { l: 2.6, r: 0, deep: 7.5, gate: 'l', wall: 'dry', feats: ['veg', 'tree', 'beans'], back: ['bench', 'rose'] },
  cottage1: { l: 0, r: 2.4, deep: 8, gate: 'r', wall: 'white', feats: ['tree', 'veg', 'frame'], back: ['espalier', 'butt'] },
  cottage2: { l: 1.8, r: 0, deep: 6.5, gate: 'l', wall: 'white', feats: ['rhubarb', 'veg'], back: ['wood', 'rose'] },
  cottage3: { l: 2.6, r: 0, deep: 7, gate: 'l', wall: 'fuchsia', feats: ['veg', 'hens'], back: ['bench', 'butt'] },
  cottage4: { l: 1.9, r: 2.2, deep: 7, gate: 'r', wall: 'dry', feats: ['beans', 'veg', 'frame'], back: ['espalier', 'wood'] },
  cottage5: { l: 0, r: 2.0, deep: 7.5, gate: 'r', wall: 'dry', feats: ['tree', 'veg', 'currant'], back: ['rose', 'butt'] },
  cottage6: { l: 2.4, r: 0, deep: 8.5, gate: 'l', wall: 'dry', feats: ['hens', 'veg', 'tree'], back: ['bench', 'rose'] },
  cottage7: { l: 0, r: 2.2, deep: 8, gate: 'r', wall: 'privet', feats: ['veg', 'beans', 'rhubarb'], back: ['wood', 'butt'] },
  cottage8: { l: 2.4, r: 0, deep: 8, gate: 'l', wall: 'white', feats: ['currant', 'veg', 'tree'], back: ['rose', 'bench'] },
  cottage9: { l: 0, r: 2.4, deep: 7, gate: 'r', wall: 'dry', feats: ['frame', 'veg', 'beans'], back: ['wood', 'espalier'] },
  cottage10: { l: 2.8, r: 0, deep: 8, gate: 'l', wall: 'fuchsia', feats: ['tree', 'rhubarb', 'veg'], back: ['butt', 'bench'] },
  cottage11: { l: 0, r: 2.6, deep: 7, gate: 'r', wall: 'white', feats: ['veg', 'tree', 'hens'], back: ['rose', 'butt'] },
};
// The worked slope above the west bank row: strips along the hill in the harbour frame (from u0 to u1 at v, `d` m deep up the slope), each a low
// wall holding a planted bed, with room to walk between. path: the trodden way up beside them ([u, v] points).
export const TERRACES = [
  { rows: [-56, -61.2, -66, -70.4, -74.4, -78.2], u0: 1.5, u1: 20.2, d: 1.6, trees: [[0, 2], [1, 6], [2, 0], [3, 4], [4, 7], [4, 1], [5, 5]], hedge: [[0.6, -81.4], [20.2, -81.4]], path: [[22.2, -60.5], [21.7, -68], [21.6, -80.5]] },
  { rows: [-71.4, -76.6], u0: 59.6, u1: 80, d: 1.6, trees: [[0, 3], [1, 7], [1, 1], [0, 8]], hedge: [[59.6, -81.3], [81, -81.3]], path: [[55.4, -67.6], [57.6, -70.5], [58, -80.5]] },
  { rows: [59.5, 63.2], u0: 15.5, u1: 34, d: 1.4, trees: [[0, 1], [1, 5]], hedge: [[15.5, 67.2], [34, 67.2]] },
];
// Plots that belong to no one house: u0, u1, v0, v1 in the harbour frame; gate: [side, where along it]; sides are 'u0' 'u1' 'v0' 'v1'.
export const ALLOT = [
  { id: 'allotment', box: [-33, -21.5, 13, 27], wall: 'dry', gate: ['v0', -27.2], way: 11.5, fill: 'allotment' },
  { id: 'orchard', box: [-57.6, -51.2, 9.4, 27.4], wall: 'dry', gate: ['v0', -54.4], way: 9, fill: 'orchard' },
  { id: 'loftyard', box: [1, 9.6, -55, -42.6], wall: 'dry', gate: ['v1', 7], fill: 'smallorchard' },   // the drying green and fruit trees behind the west net loft
  { id: 'schoolyard', box: [-110, -98.6, -9.5, 2.6], wall: 'white', gate: ['u1', -4], fill: 'yard' },
  { id: 'loftgreen', box: [-9.6, 8, 28, 39.4], wall: 'none', gate: null, fill: 'green' },
];
const STREET_WALLS = [   // walls along the lanes, `off` m beyond the paving, on the given sides (+1: the street's own left)
  { street: 'combe', off: 1.5, sides: [1, -1], from: 14, wall: 'dry', h: 0.95 },
  { street: 'lane', off: 1.5, sides: [1, -1], from: 0, wall: 'dry', h: 1.0 },
];

// ───────────────────────── the rules ─────────────────────────
/** Distance from (x, z) to a rectangle { x, z, ry, hw, hd } (0 inside). */
export function rectDist(r, x, z) { const c = Math.cos(r.ry), s = Math.sin(r.ry), dx = x - r.x, dz = z - r.z, lx = Math.abs(dx * c - dz * s) - r.hw, lz = Math.abs(dx * s + dz * c) - r.hd; return Math.hypot(Math.max(0, lx), Math.max(0, lz)); }
/** The solid footprint of each building: its raised plot (town-kit.js plot) or the market's floor, and a lean-to beside it. */
export function platforms(L) {
  const out = [], add = (key, b) => {
    if (!b) return; const c = Math.cos(b.ry), s = Math.sin(b.ry), at = (lx, lz, hw, hd, k = key) => out.push({ key: k, x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c, ry: b.ry, hw, hd, y: b.y, b });
    if (b.noDoor) at(0, 0, b.w / 2 + 0.3, b.d / 2 + 0.3); else at(0, -0.2, b.w / 2 + 1, b.d / 2 + 0.7);
    if (key === 'cottage3' || key === 'cottage10') at(b.w / 2 + 1.05, -b.d / 2 + 1.6, 1.15, 1.6, key + ':lean');
    if (key === 'slipShed') at(b.w / 2 + 1.2, -b.d / 2 + 1.7, 1.3, 1.7, key + ':lean');
  };
  for (const k in L.B) add(k, L.B[k]); L.cottages.forEach((c, i) => add('cottage' + i, c)); return out;
}
/** The test every solid piece passes: clear(x, z, o) is false where nothing solid may stand. o.rail: a handrail may stand by the steps' kerb. */
export function makeClear(L, H, plats) {
  const pts = [], segs = [];   // [x, z, r] keep-outs, [ax, az, bx, bz, r] keep-outs along a line
  const pt = (q, r) => { if (q) pts.push([q.x, q.z, r]); };
  for (const id in L.streets) { const S = L.streets[id]; for (let i = 0; i + 1 < S.pts.length; i++) segs.push([S.pts[i].x, S.pts[i].z, S.pts[i + 1].x, S.pts[i + 1].z, S.hw + 1.3, id]); }
  const N = L.net.nodes; N.forEach((a, i) => { for (const j of L.net.adj[i]) if (j > i && N[j].s !== a.s) segs.push([a.x, a.z, N[j].x, N[j].z, 1.3, 'net']); });
  const near = (x, z) => { let b = null, bd = 1e9; for (const n of N) { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; b = n; } } return b; };
  for (const k in L.spots) { const s = L.spots[k], n = near(s.x, s.z); pt(s, k === 'office' ? 5.4 : ['tavern', 'chandlery', 'slip', 'slipShed'].includes(k) ? 3.7 : 2.0); segs.push([s.x, s.z, n.x, n.z, 1.25, 'spot']); }
  for (const k in L.doors) { const D = L.doors[k], n = near(D.fx, D.fz); segs.push([D.x, D.z, D.fx + D.nx * 1.2, D.fz + D.nz * 1.2, 1.5, 'door'], [D.fx, D.fz, n.x, n.z, 1.25, 'door']); }
  for (const l of L.lamps) pt(l, 0.55);
  if (L.trail) for (const p of L.trail.pts) pts.push([p[0], p[1], 3.7]);
  for (const P of LAND.paths) for (let i = 0; i + 1 < P.pts.length; i++) segs.push([...P.pts[i], ...P.pts[i + 1], 1.4, 'path']);   // (its band is 1.5 m wide, and a walker needs 0.4 m more to each side)
  for (const o of TP.STANDING) pts.push([o.x, o.z, o.r + 1.6]);
  for (const [u, v] of L.hard.boats) pt(L.W(u, v), 4.2); for (const [u, v] of L.hard.racks) pt(L.W(u, v), 3.4);
  pt(L.slip, 0); segs.push([L.slip.x0, L.slip.z0, L.slip.x1, L.slip.z1, 4, 'slip'], [L.slip.x0, L.slip.z0, L.slip.stand.x, L.slip.stand.z, 3.6, 'slip']);
  if (L.hull) { const h = L.hull, s = Math.sin(h.ry) * 2.9, c = Math.cos(h.ry) * 2.9; segs.push([h.x - s, h.z - c, h.x + s, h.z + c, 2.4, 'hull']); }   // the boat being built by the slip
  const Q = L.quay, sq = L.square, rects = [{ x: (Q.x0 + Q.x1) / 2, z: (Q.z0 + Q.z1) / 2, ry: 0, hw: (Q.x1 - Q.x0) / 2, hd: (Q.z1 - Q.z0) / 2, pad: 3 }];
  { const { x, z } = Q.root; pts.push([x, z, 6]); }
  // what stands beside the working buildings (racks, barrows, boxes, tables: town.js buildGen): their yards stay open
  for (const p of plats) if (!p.key.startsWith('cottage') && !p.key.includes(':')) { const b = p.b, c = Math.cos(b.ry), s = Math.sin(b.ry), lz = b.d / 2 + 2; rects.push({ x: b.x + lz * s, z: b.z + lz * c, ry: b.ry, hw: b.w / 2 + 2.4, hd: 2.4, pad: 0 }); if (p.key.startsWith('loft')) { const lx = b.w / 2 + 1.9; rects.push({ x: b.x + lx * c, z: b.z - lx * s, ry: b.ry, hw: 1.2, hd: 2.2, pad: 0.6 }); } }
  const segD = (q, x, z) => { const dx = q[2] - q[0], dz = q[3] - q[1], L2 = dx * dx + dz * dz, t = L2 ? clamp(((x - q[0]) * dx + (z - q[1]) * dz) / L2, 0, 1) : 0; return Math.hypot(x - q[0] - dx * t, z - q[1] - dz * t); };
  // the rules near each 8 m of ground, gathered the first time they are asked for (the whole list at every point took the plan 0.25 s)
  const cells = new Map(), cellAt = (x, z) => { const i = Math.floor(x / 8), j = Math.floor(z / 8), k = i * 4096 + j; let c = cells.get(k); if (!c) { const mx = i * 8 + 4, mz = j * 8 + 4, R = 5.8; c = { pts: pts.filter((q) => Math.hypot(mx - q[0], mz - q[1]) < q[2] + R), segs: segs.filter((q) => segD(q, mx, mz) < q[4] + R), rects: rects.filter((q) => rectDist(q, mx, mz) < q.pad + R) }; cells.set(k, c); } return c; };
  return (x, z, o = {}) => {
    const { pts, segs, rects } = cellAt(x, z), [u, v] = L.toUV(x, z); if (!TP.keepClear(u, v)) return false;
    if (Math.abs(u - sq.u) < sq.hu + 1 && Math.abs(v - sq.v) < sq.hv + 1) return false;
    for (const q of pts) if ((x - q[0]) ** 2 + (z - q[1]) ** 2 < q[2] * q[2]) return false;
    for (const q of segs) { let r = q[4]; if (o.rail && q[5].startsWith('steps')) r = r - 1.3 + 0.36; else if (o.flat) r = q[5] === 'door' || q[5] === 'spot' ? 0 : r - 1.0; if (r > 0 && segD(q, x, z) < r) return false; }
    for (const r of rects) if (rectDist(r, x, z) < (o.flat ? 0 : r.pad + 1e-6)) return false;
    return H(x, z) > 0.75;
  };
}

// ───────────────────────── the plan ─────────────────────────
export function planYards(L, H) { const it = planYardsSteps(L, H); let r; while (!(r = it.next()).done); return r.value; }
/**
 * The plan: { items, drapes, gardens }.
 *  items   solid and standing things: { k: what, x, z, rot, hw, hd, h, y (seat), top, solid: 'box' | 'circle' | null, r, style, seed }
 *  drapes  ground laid on the slope: { x, z, rot, hw, hd, col, lift } rectangles cut into cells that follow the ground when drawn
 *  gardens { id, gate: { x, z, nx, nz, w }, in: { x, z } } the way in and a point inside
 */
export function* planYardsSteps(L, H, over = () => false) {
  const plats = platforms(L), clear = makeClear(L, H, plats), items = [], drapes = [], gardens = [], lanes = [];   // lanes: ways kept open through the yards [ax, az, bx, bz, r]
  const inLane = (x, z, pad = 0) => lanes.some(([ax, az, bx, bz, r]) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1); return Math.hypot(x - ax - dx * t, z - az - dz * t) < r + pad; });
  const corner = (x, z, rot, hw, hd) => { const c = Math.cos(rot), s = Math.sin(rot); return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => [x + a * c + b * s, z - a * s + b * c]); };
  const ground = (Q) => { let lo = 1e9, hi = -1e9; for (const [x, z] of Q) { const h = H(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); } return { lo, hi }; };
  /** May a solid rectangle stand here? Against a house's plot is fine (within 0.25 m), or with 1.2 m to pass; never between. */
  const fits = (x, z, rot, hw, hd, o = {}) => {
    const c = Math.cos(rot), s = Math.sin(rot), n = Math.max(1, Math.ceil(hw / 0.35)), m = Math.max(1, Math.ceil(hd / 0.35)), near = plats.filter((p) => Math.abs(x - p.x) + Math.abs(z - p.z) < 16), dm = near.map(() => 1e9);
    for (let i = -n; i <= n; i++) for (let j = -m; j <= m; j++) {
      if (Math.abs(i) !== n && Math.abs(j) !== m) continue; const a = hw * i / n, b = hd * j / m, px = x + a * c + b * s, pz = z - a * s + b * c;
      if (!clear(px, pz, o)) return false; if (!o.lane && inLane(px, pz)) return false;
      for (let k = 0; k < near.length; k++) dm[k] = Math.min(dm[k], rectDist(near[k], px, pz));
    }
    return dm.every((d) => (o.touch ? d > 0 : d >= 1.25) || (d > 0 && d <= 0.25)) && !(o.apart !== false && items.some((q) => q.solid === 'box' && q.own !== o.own && Math.abs(q.x - x) + Math.abs(q.z - z) < 9 && TP.overlap(corner(x, z, rot, hw, hd), corner(q.x, q.z, q.rot, q.hw, q.hd))));
  };
  const put = (it) => { const g = ground(it.solid === 'circle' || it.r ? corner(it.x, it.z, it.rot ?? 0, it.r ?? 0.3, it.r ?? 0.3) : corner(it.x, it.z, it.rot ?? 0, it.hw, it.hd)); it.y = g.lo; it.yh = g.hi; it.top = g.hi + (it.h ?? 0); it.rot ??= 0; it.seed ??= items.length; items.push(it); return it; };
  /** A wall (or hedge) from a to b in pieces of at most 1.5 m, each on its own ground; pieces that do not fit are left out. Returns how many stand. */
  const wall = (a, b, style, h, o = {}) => {
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz); if (len < 0.5) return 0;
    const n = Math.ceil(len / 1.5), rot = Math.atan2(-dz, dx), th = style === 'dry' ? 0.2 : style === 'white' ? 0.17 : 0.34; let c = 0, run = null;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = a.x + dx * t, z = a.z + dz * t, hw = len / n / 2;
      if (!fits(x, z, rot, hw, th, o)) { run = null; continue; }
      run ??= { id: items.length }; const sd = hash(x, z, 3), it = put({ k: 'wall', style, x, z, rot, hw, hd: th, h: h * (0.94 + 0.12 * sd), solid: 'box', run: run.id, own: o.own, end: [i === 0, i === n - 1] }); it.n = n; c++;
    }
    return c;
  };
  const lay = (F, s0, s1, t0, t1, col, lift = 0.045) => { const p = F((s0 + s1) / 2, (t0 + t1) / 2); drapes.push({ x: p.x, z: p.z, rot: F.rot, hw: (s1 - s0) / 2, hd: (t1 - t0) / 2, col, lift }); };
  const path = (P, w = 0.45, col = 'slab') => { for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z); lanes.push([a.x, a.z, b.x, b.z, 0.72]); drapes.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, rot: Math.atan2(-(b.z - a.z), b.x - a.x), hw: len / 2 + w * 0.6, hd: w, col, lift: 0.075 }); } };
  // a frame: F(s, t) -> world point, s along local x, t along local z, box rotation F.rot
  const frame = (ox, oz, rot) => { const c = Math.cos(rot), s = Math.sin(rot), F = (a, b) => ({ x: ox + a * c + b * s, z: oz - a * s + b * c }); F.rot = rot; return F; };
  const W0 = L.W(0, 0), HF = frame(W0.x, W0.z, Math.atan2(-L.az, L.ax)), uv = (u, v) => HF(u, -v);   // the harbour frame: s = u, t = -v
  /** A thing standing in a garden: a box or a post, if it fits. */
  const thing = (F, k, s, t, turn, hw, hd, h, o = {}) => { const p = F(s, t), rot = F.rot + turn; if (!fits(p.x, p.z, rot, hw, hd, { touch: o.touch })) return null; return put({ k, x: p.x, z: p.z, rot, hw, hd, h, solid: 'box', style: o.style, own: o.own }); };
  const round = (F, k, s, t, r, h, o = {}) => { const p = F(s, t); if (!fits(p.x, p.z, F.rot, r, r, { touch: o.touch })) return null; return put({ k, x: p.x, z: p.z, rot: F.rot + hash(s, t, 5) * 6, r, hw: r, hd: r, h, solid: 'circle', style: o.style }); };
  const soft = (F, k, s, t, turn, hw, hd, h, o = {}) => { const p = F(s, t); if (!clear(p.x, p.z, { flat: true }) || inLane(p.x, p.z, -0.25)) return null; return put({ k, x: p.x, z: p.z, rot: F.rot + turn, hw, hd, h, solid: null, style: o.style }); };
  /** One patch of a garden: s0..s1 across, t0 (its back) .. t1 (toward the house). */
  const feature = (F, k, s0, s1, t0, t1, sd, own) => {
    const sm = (s0 + s1) / 2, tm = (t0 + t1) / 2, w = s1 - s0, d = t1 - t0; if (w < 1.4 || d < 1.0) return;
    if (k === 'veg') { lay(F, s0 + 0.15, s1 - 0.15, t0 + 0.1, t1 - 0.1, 'soil', 0.07); const n = Math.max(2, Math.floor((d - 0.3) / 0.75)); for (let i = 0; i < n; i++) soft(F, 'row', sm, t0 + 0.1 + (i + 0.5) * (d - 0.2) / n, 0, w / 2 - 0.3, 0.2, 0.3, { style: Math.floor(hash(i, sd, 11) * 5) }); }
    else if (k === 'beans') { lay(F, s0 + 0.2, s1 - 0.2, t0 + 0.2, t1 - 0.2, 'soil', 0.07); thing(F, 'beans', sm, t0 + d * 0.32, 0, w / 2 - 0.45, 0.38, 1.9, { own }); if (d > 3) soft(F, 'row', sm, t1 - 0.7, 0, w / 2 - 0.4, 0.2, 0.3, { style: 1 }); }
    else if (k === 'frame') { lay(F, s0 + 0.2, s1 - 0.2, t0 + 0.1, t1 - 0.2, 'soil', 0.07); thing(F, 'frame', sm - w * 0.12, t0 + 0.75, 0.04, 0.85, 0.5, 0.5, { own }); if (d > 2.4) soft(F, 'row', sm, t1 - 0.8, 0, w / 2 - 0.4, 0.2, 0.3, { style: 2 }); }
    else if (k === 'rhubarb') { lay(F, s0 + 0.3, s1 - 0.3, t0 + 0.2, t1 - 0.3, 'soil', 0.07); for (let i = 0; i < 4; i++) soft(F, 'rhubarb', s0 + w * (0.3 + 0.4 * (i % 2)), t0 + d * (0.3 + 0.4 * (i >> 1)), i + sd, 0.4, 0.4, 0.6); }
    else if (k === 'currant') for (let i = 0; i < 3; i++) round(F, 'bush', s0 + w * (i + 0.5) / 3, tm + (i % 2 ? 0.5 : -0.5), 0.42, 0.95, { style: 'currant' });
    else if (k === 'tree') { round(F, 'tree', sm + (hash(sd, 1) - 0.5) * 0.6, tm - 0.3, 0.24, 3, { style: 'apple' }); soft(F, 'flowers', s0 + 0.6, t0 + 0.5, 0, 0.5, 0.3, 0.4); }
    else if (k === 'hens') { thing(F, 'hens', sm - w / 2 + 0.85, t0 + 0.72, 0, 0.6, 0.5, 1.15, { own }) && thing(F, 'run', sm + 0.72, t0 + 0.72, 0, Math.min(1.1, w / 2 - 0.75), 0.6, 0.8, { own }); }
  };
  const backThing = (F, k, s, t, own) => {   // against the back wall (t is the wall's inner face)
    if (k === 'bench') thing(F, 'bench', s, t + 0.3, 0, 0.75, 0.24, 0.5, { own }); else if (k === 'butt') round(F, 'butt', s, t + 0.4, 0.33, 0.95); else if (k === 'wood') thing(F, 'wood', s, t + 0.34, 0, 0.85, 0.28, 0.95, { own });
    else if (k === 'espalier') soft(F, 'espalier', s, t + 0.1, 0, 1.2, 0.12, 1.5); else if (k === 'rose') soft(F, 'rose', s, t + 0.08, 0, 0.95, 0.2, 1.25);
  };
  /** A gate in a wall line at (s, t), the wall running along local x (or z when turned): posts both sides of a 1.5 m gap, the leaf standing open inside. */
  const gate = (F, s, t, turn, outS, outT, white, own) => {
    const G = 0.78, along = turn ? [0, 1] : [1, 0], ps = [];
    for (const sd of [-1, 1]) { const p = F(s + along[0] * sd * (G + 0.12), t + along[1] * sd * (G + 0.12)); if (fits(p.x, p.z, F.rot, 0.13, 0.13, { touch: true, lane: true, apart: false })) ps.push(put({ k: 'post', x: p.x, z: p.z, rot: F.rot, hw: 0.14, hd: 0.14, h: 1.25, solid: 'box', style: white ? 'white' : 'dry' })); }
    const a = F(s, t), b = F(s + outS, t + outT); return { x: a.x, z: a.z, nx: b.x - a.x, nz: b.z - a.z, w: 2 * G, posts: ps.length };
  };

  // 1. the cottage gardens
  for (const key in GARDENS) {
    const f = L.cottages[+key.slice(7)], g = GARDENS[key]; if (!f) continue;
    const F = frame(f.x, f.z, f.ry), sd = +key.slice(7) + 1, w2 = f.w / 2 + 1, zb = -(f.d / 2 + 0.9), zf = f.d / 2 + 0.3, h = 0.95 + 0.25 * hash(sd, 2), own = key, th = g.wall === 'dry' || g.wall === 'white' ? 0.2 : 0.34;
    // shrink it to the ground there is: the back first, then the side yards
    const lineOK = (s0, t0, s1, t1, gap = 1.3) => { let ok = 0; const n = 8; for (let i = 0; i <= n; i++) { const p = F(s0 + (s1 - s0) * i / n, t0 + (t1 - t0) * i / n); if (clear(p.x, p.z) && plats.every((q) => q.key === key || rectDist(q, p.x, p.z) > gap)) ok++; } return ok / (n + 1); };
    let deep = g.deep, l = g.l, r = g.r;
    while (deep > 2.4 && lineOK(-w2, zb - deep, w2, zb - deep) < 0.85) deep -= 0.5;
    while (l > 0 && lineOK(-w2 - l, zb, -w2 - l, zf, 0.05) < 0.7)   // (a neighbour's plot may be the yard's far side)
      l = l > 1.75 ? l - 0.2 : 0;
    while (r > 0 && lineOK(w2 + r, zb, w2 + r, zf, 0.05) < 0.7) r = r > 1.75 ? r - 0.2 : 0;
    if (deep <= 2.4) deep = 0;
    const x0 = -w2 - l, x1 = w2 + r, z0 = zb - deep; if (!deep && !l && !r) continue;
    if (over()) yield 'yards:plan';
    const gs = g.gate === 'l' && l ? -1 : g.gate === 'r' && r ? 1 : 0;   // no room for a side gate: the garden is open at the foot of its back corner
    const gx = gs ? gs * (w2 + 1.2) : -(w2 - 0.98), P = [];
    if (gs) { P.push(F(gx, zf + 1.1), F(gx, zb - (deep ? 0.75 : 0)), ...(deep > 3 ? [F(-gs * (w2 - 0.9), zb - 0.75)] : [])); }
    lay(F, x0, x1, z0, zb - 0.02, 'grass'); if (l) lay(F, x0, -w2 - 0.02, zb, zf, 'grass'); if (r) lay(F, w2 + 0.02, x1, zb, zf, 'grass');
    if (P.length) path(P, 0.4, 'slab');
    const st = g.wall, hh = st === 'fuchsia' ? 1.35 : st === 'privet' ? 1.2 : h, o = { own };
    if (gs) { const G = gate(F, gx, zf, 0, 0, 1, st === 'white', own); G.id = key; const wide = gs < 0 ? l : r; gardens.push({ id: key, gate: G, in: F(gx, zb - (deep ? 0.75 : -1)) });
      if (wide > 2.5) wall(F(gx + gs * 1.04, zf), F(gs < 0 ? x0 : x1, zf), st, hh, o);
      if (wide > 2.25) thing(F, 'leaf', gx + gs * 0.86, zf - 0.72, Math.PI / 2 - 0.08 * gs, 0.55, 0.03, 0.95, { own, touch: true });
    } else gardens.push({ id: key, gate: { x: F(x0, zb).x, z: F(x0, zb).z, nx: 0, nz: 0, w: 1.6, posts: 0 }, in: F(0, zb - 0.7), open: true });
    // the other yard is closed at the front; the walls run back from the house's plot where there is no yard
    if (l && gs !== -1) wall(F(x0, zf), F(-w2 - 0.05, zf), st, hh, o); if (r && gs !== 1) wall(F(w2 + 0.05, zf), F(x1, zf), st, hh, o);
    wall(F(x0 + (l ? th : 0), l ? zf - (gs === -1 ? 0 : th) : (gs ? zb - 0.1 : zb - 1.7)), F(x0 + (l ? th : 0), z0 + th), st, hh, o);
    wall(F(x1 - (r ? th : 0), r ? zf - (gs === 1 ? 0 : th) : (gs ? zb - 0.1 : zb - 1.7)), F(x1 - (r ? th : 0), z0 + th), st, hh, o);
    if (deep) wall(F(x0 + th, z0), F(x1 - th, z0), st, hh, o);
    if (over()) yield 'yards:plan';
    // what grows: patches across the back, and things against the back wall between them
    if (deep > 3) {
      const a = x0 + 0.5, b = x1 - 0.5, nF = g.feats.length, cw = (b - a) / nF, tz = z0 + 0.45 + 0.6;
      g.feats.forEach((k, i) => feature(F, k, a + i * cw + 0.1, a + (i + 1) * cw - 0.1, k === 'hens' ? z0 + 0.42 : tz, zb - 1.5, sd * 7 + i, own));
      if (over()) yield 'yards:plan';
      g.back.forEach((k, i) => { const cell = i ? nF - 1 : 0; if (g.feats[cell] !== 'hens' && g.feats[cell] !== 'frame') backThing(F, k, a + (cell + 0.5) * cw, z0 + th + 0.03, own); });
    }
    // flowers along the front of the house's plot, either side of the steps, and a climber's worth at the corner
    for (const e of [-1, 1]) for (let i = 0; i < 2; i++) soft(F, 'flowers', e * (1.5 + i * (f.w / 2 - 0.7) * 0.9), f.d / 2 + 0.78, 0, (f.w / 2 - 0.7) * 0.42, 0.2, 0.42, { style: (sd + i) % 6 });
    if (over()) yield 'yards:plan';
  }
  // 2. the plots that belong to no one house
  for (const A of ALLOT) {
    const [u0, u1, v0, v1] = A.box, own = A.id, side = { u0: [[u0, v0], [u0, v1]], u1: [[u1, v0], [u1, v1]], v0: [[u0, v0], [u1, v0]], v1: [[u0, v1], [u1, v1]] }, um = (u0 + u1) / 2, vm = (v0 + v1) / 2, o = { own };
    if (A.fill !== 'green') lay(HF, u0, u1, -v1, -v0, A.fill === 'yard' ? 'trod' : 'grass');
    if (A.gate) {
      const [sd0, at] = A.gate, onU = sd0[0] === 'u', gp = onU ? [side[sd0][0][0], at] : [at, side[sd0][0][1]], out = onU ? [sd0 === 'u1' ? 1 : -1, 0] : [0, sd0 === 'v0' ? -1 : 1];
      path([uv(gp[0] + out[0] * 1.4, gp[1] + out[1] * 1.4), uv(gp[0] - out[0] * (A.way ?? 3), gp[1] - out[1] * (A.way ?? 3))], 0.5, 'slab');
      const G = gate(HF, gp[0], -gp[1], onU ? 1 : 0, out[0], -out[1], A.wall === 'white', own); gardens.push({ id: A.id, gate: G, in: uv(gp[0] - out[0] * 2, gp[1] - out[1] * 2) });
      for (const k in side) { const [a, b] = side[k]; if (k !== sd0) { wall(uv(...a), uv(...b), A.wall, 1.0, o); continue; } const g0 = onU ? [a[0], at - 1.05] : [at - 1.05, a[1]], g1 = onU ? [a[0], at + 1.05] : [at + 1.05, a[1]]; wall(uv(...a), uv(...g0), A.wall, 1.0, o); wall(uv(...g1), uv(...b), A.wall, 1.0, o); }
    }
    if (over()) yield 'yards:plan';
    if (A.fill === 'allotment') {   // four strips either side of a middle path, each with its own crop
      const n = 4, d = (v1 - v0 - 2.4) / n;
      for (let i = 0; i < n; i++) for (const e of [-1, 1]) { const kinds = ['veg', 'beans', 'veg', 'currant', 'veg', 'frame', 'rhubarb', 'veg'], a = e < 0 ? u0 + 0.6 : um + 0.9, b = e < 0 ? um - 0.9 : u1 - 0.6, vb = v0 + 1.6 + i * d; feature(HF, kinds[(i * 2 + (e > 0 ? 1 : 0)) % 8], a, b, -(vb + d - 0.35), -vb, i * 3 + e, own); }
      thing(HF, 'shed', u1 - 1.3, -(v0 + 1.1), 0, 0.8, 0.6, 1.9, { own }); round(HF, 'butt', u1 - 2.6, -(v0 + 0.7), 0.33, 0.95);
    } else if (A.fill === 'orchard') for (let i = 0; i < 4; i++) for (const e of [-1, 1]) round(HF, 'tree', um + e * 1.75 + (hash(i, e, 4) - 0.5) * 0.8, -(v0 + 3 + i * 4.2 + (e > 0 ? 0.9 : 0) + (hash(e, i, 6) - 0.5) * 0.7), 0.24, 3.2, { style: i % 3 === 1 ? 'pear' : 'apple' });
    else if (A.fill === 'smallorchard') { round(HF, 'tree', u0 + 2.2, -(v0 + 2.4), 0.24, 4.4, { style: 'apple' }); round(HF, 'tree', u0 + 5.6, -(v0 + 4.6), 0.24, 3, { style: 'pear' }); feature(HF, 'veg', u0 + 0.6, u0 + 4.2, -(v1 - 0.8), -(v1 - 3.6), 77, own); }
    else if (A.fill === 'yard') { thing(HF, 'bench', u0 + 0.6, -vm, Math.PI / 2, 0.8, 0.24, 0.5, { own }); round(HF, 'tree', u0 + 2.6, -(v0 + 2.6), 0.24, 3.6, { style: 'thorn' }); for (let i = 0; i < 3; i++) soft(HF, 'flowers', u0 + 0.7, -(v1 - 1.2 - i * 1.3), Math.PI / 2, 0.55, 0.25, 0.4, { style: i }); }
    else if (A.fill === 'green') { for (let i = 0; i < 4; i++) round(HF, 'bush', u0 + 2 + i * 4.3, -(v1 - 1.2 - hash(i, 3) * 2), 0.5, 1.1, { style: 'gorse' }); }
    if (over()) yield 'yards:plan';
  }
  // 3. the terraces: a low wall along the hill, a planted bed behind it level with its top, a way to walk above each
  for (const T of TERRACES) {
    if (T.path) path(T.path.map(([u, v]) => uv(u, v)), 0.42, 'trod');
    wall(uv(...T.hedge[0]), uv(...T.hedge[1]), 'fuchsia', 1.55, { own: 'th' + T.u0 });   // the windbreak along the top
    for (const [ri, v] of T.rows.entries()) {
      const up = v < 0 ? -1 : 1, n = Math.round((T.u1 - T.u0) / 2.1), cw = (T.u1 - T.u0) / n;
      for (let i = 0; i < n; i++) {
        const vb = v + up * Math.sin(i * 0.9 + ri * 2.1) * 0.13, p = uv(T.u0 + (i + 0.5) * cw, vb), rot = HF.rot + (up < 0 ? Math.PI : 0) * 0;
        if (!fits(p.x, p.z, rot, cw / 2, T.d / 2, { own: 't' + T.u0 + ri })) continue;
        const it = put({ k: 'terrace', x: p.x, z: p.z, rot, hw: cw / 2, hd: T.d / 2, h: 0.06, solid: 'box', style: Math.floor(hash(ri, i >> 2, 43) * 6), own: 't' + T.u0 + ri, up: up < 0 ? 1 : -1, end: [i === 0, i === n - 1] });
        it.top = Math.max(it.yh + 0.06, it.y + 0.5);
        if (T.trees.some(([a, b]) => a === ri && b === i)) { it.tree = true; const t = put({ k: 'tree', x: p.x, z: p.z, rot, r: 0.24, hw: 0.24, hd: 0.24, h: ri >= T.rows.length / 2 ? 4.3 : 3, solid: null, style: hash(ri, i, 46) < 0.3 ? 'pear' : 'apple' }); t.y = it.top - 0.05; t.on = true; }
      }
      if (over()) yield 'yards:plan';
    }
  }
  // 4. the lanes: walls beyond the verge between the houses, and a handrail down one side of each flight of steps
  for (const S0 of STREET_WALLS) {
    const S = L.streets[S0.street]; if (!S) continue; let acc = 0;
    for (let i = 0; i + 1 < S.pts.length; i++) {
      const a = S.pts[i], b = S.pts[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len, off = S.hw + S0.off + 0.02;
      if (acc >= S0.from) for (const sd of S0.sides) wall({ x: a.x + nx * sd * off, z: a.z + nz * sd * off }, { x: b.x + nx * sd * off, z: b.z + nz * sd * off }, S0.wall, S0.h * (0.85 + 0.3 * hash(i, sd, 44)), { own: 'st' + S0.street + sd });
      acc += len;
    }
    if (over()) yield 'yards:plan';
  }
  for (const id of ['stepsN', 'stepsS']) {
    const S = L.streets[id]; if (!S) continue; const off = S.hw + 0.45;
    const railing = (side) => {   // the pieces that fit down one side
      const out = [];
      for (let i = 0; i + 1 < S.pts.length; i++) {
        const a = S.pts[i], b = S.pts[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(len / 1.5), nx = -(b.z - a.z) / len * side * off, nz = (b.x - a.x) / len * side * off, rot = Math.atan2(-(b.z - a.z), b.x - a.x);
        for (let k = 0; k < n; k++) {
          const p = (t) => ({ x: a.x + (b.x - a.x) * t + nx, z: a.z + (b.z - a.z) * t + nz }), q = p((k + 0.5) / n), e0 = p(k / n), e1 = p((k + 1) / n);
          if ([q, e0, e1].every((w) => clear(w.x, w.z, { rail: true }) && plats.every((r) => rectDist(r, w.x, w.z) > 0.05))) out.push({ k: 'rail', x: q.x, z: q.z, rot, hw: len / n / 2, hd: 0.05, h: 0.95, solid: 'box', ya: H(e0.x, e0.z), yb: H(e1.x, e1.z) });
        }
      }
      return out;
    };
    const A = railing(1), B = railing(-1); for (const it of A.length >= B.length ? A : B) put(it);   // one side only: the other stays open
  }
  if (over()) yield 'yards:plan';
  // a stone trough by the way up the combe, tubs along the lane
  for (const [k, u, v, hw, hd, h] of [['trough', -30.2, 6.3, 0.75, 0.32, 0.5], ['trough', -55.4, 7, 0.75, 0.32, 0.5], ['trough', 46.4, -61.9, 0.7, 0.32, 0.5]]) thing(HF, k, u, -v, 0.1, hw, hd, h, { own: 'trough' });
  { const S = L.streets.lane.pts; for (let i = 0; i + 1 < S.length; i++) for (const t of [0.3, 0.75]) { const a = S[i], b = S[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z), e = hash(i, t, 45) < 0.5 ? 1 : -1, q = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, F = frame(a.x + (b.x - a.x) * t - (b.z - a.z) / len * e * 2.7, a.z + (b.z - a.z) * t + (b.x - a.x) / len * e * 2.7, 0); round(F, 'tub', 0, 0, 0.36, 0.6) ?? round(frame(2 * q.x - F(0, 0).x, 2 * q.z - F(0, 0).z, 0), 'tub', 0, 0, 0.36, 0.6); } }
  // walls whose neighbours were refused: a lone stub in the grass goes (it reads as a mistake, not a wall)
  { const cnt = {}; for (const q of items) if (q.k === 'wall') cnt[q.run] = (cnt[q.run] ?? 0) + 1; for (let i = items.length - 1; i >= 0; i--) { const q = items[i]; if (q.k === 'wall' && (q.own.startsWith('st') ? cnt[q.run] < 3 && q.n > 2 : cnt[q.run] === 1 && q.n > 2)) items.splice(i, 1); } }
  // and the same along the lanes for a wall that turns a corner or two: fewer than three pieces standing together go
  { const W = items.filter((q) => q.k === 'wall' && q.own.startsWith('st')), seen = new Set(); for (const q of W) { if (seen.has(q)) continue; const mine = [q]; seen.add(q); for (const p of mine) for (const n of W) if (!seen.has(n) && Math.hypot(n.x - p.x, n.z - p.z) < p.hw + n.hw + 0.35) { seen.add(n); mine.push(n); } if (mine.length < 3) for (const p of mine) items.splice(items.indexOf(p), 1); } }
  { const cnt = {}; for (const q of items) if (q.k === 'terrace') cnt[q.own] = (cnt[q.own] ?? 0) + 1; for (let i = items.length - 1; i >= 0; i--) if (items[i].k === 'terrace' && cnt[items[i].own] < 4) { if (items[i].tree) items.splice(i + 1, 1); items.splice(i, 1); } }
  // where a length meets the next at about the same height nothing shows of its end: cap = [near end, far end] is drawn only where it does
  for (let i = 0; i < items.length; i++) { const q = items[i]; if (q.k !== 'wall' && q.k !== 'terrace') continue; const same = (n) => n && n.k === q.k && n.own === q.own && n.run === q.run && Math.hypot(n.x - q.x, n.z - q.z) < q.hw + n.hw + 0.1 && Math.abs(n.top - q.top) < 0.09; q.cap = [!same(items[i - 1]), !same(items[i + 1])]; }
  if (over()) yield 'yards:plan';
  // what walkers bump into: the walls joined up along each straight run (at most three pieces to a box), the rest one each
  const boxes = [], circles = []; let last = null;
  for (const q of items) {
    if (q.solid === 'circle') { circles.push({ x: q.x, z: q.z, r: q.r }); continue; } if (q.solid !== 'box') continue;
    if (q.k === 'wall' && last && last.run === q.run && last.n < 3) { const B = last.box, len = q.hw * 2, c = Math.cos(q.rot), s = Math.sin(q.rot); B.x += c * len / 2; B.z -= s * len / 2; B.hw += len / 2; B.top = Math.max(B.top, q.top); last.n++; continue; }
    const box = { x: q.x, z: q.z, hw: q.hw, hd: q.hd, rot: q.rot, top: q.top }; boxes.push(box); last = q.k === 'wall' ? { run: q.run, n: 1, box } : null;
  }
  return { items, drapes, gardens, boxes, circles, plats, open: (x, z) => clear(x, z, { flat: true }) && plats.every((r) => rectDist(r, x, z) > 0) };
}
/** The one plan of a layout, worked out once however many builds want it (the near town, the far town). */
export function* yardsOf(L, H, over) { if (!L.yards) { const p = yield* planYardsSteps(L, H, over); L.yards ??= p; } return L.yards; }

// ───────────────────────── drawing it ─────────────────────────
const mossy = (base, seed, y0) => (x, y, z) => { const n = vnoise(x * 0.9 + seed, z * 0.9, 3), k = 0.82 + 0.3 * hash(Math.floor(x * 1.9), Math.floor(y * 3.1), Math.floor(z * 1.9)), low = clamp(1 - (y - y0) / 0.9, 0, 1); return mixc(mulc(base, k * (1 - 0.18 * low)), PAL.moss, clamp((n - 0.5) * 1.6 + low * 0.15, 0, 0.55)); };
const limed = (seed, y0) => (x, y, z) => { const n = vnoise(x * 1.1 + seed, z * 1.1, 5), low = clamp(1 - (y - y0) / 0.55, 0, 1); return mixc(mulc(LIME, 0.86 + 0.14 * n - 0.2 * low), PAL.weed, low * 0.3 * n + (n > 0.72 ? 0.12 : 0)); };
/** Courses of stones on one face (the plane z = zf of the frame, facing dir): rows of two or three, no two joints alike. */
function stones(P, hw, y0, y1, zb, zt, dir, col, seed, rows = 2, whole = 0) {
  for (let r = 0; r < rows; r++) {
    const a = r / rows, b = (r + 1) / rows, ya = y0 + (y1 - y0) * a, yb = y0 + (y1 - y0) * b, za = (zb + (zt - zb) * a) * dir, zc = (zb + (zt - zb) * b) * dir, m = (hash(seed, r, 51) - 0.5) * hw * 0.8;
    for (const [u0, u1] of whole ? [[-hw, hw]] : [[-hw, m], [m, hw]]) { const c = mulc(col, 0.8 + 0.36 * hash(seed + u0, r, 52)); const cf = mossy(c, seed, y0); if (dir > 0) P.quad([u0, ya, za], [u1, ya, za], [u1, yb, zc], [u0, yb, zc], cf); else P.quad([u1, ya, za], [u0, ya, za], [u0, yb, zc], [u1, yb, zc], cf); }
  }
}
function ends(P, hw, y0, y1, zb, zt, col, cap = [1, 1]) { if (cap[1]) P.quad([hw, y0, zb], [hw, y0, -zb], [hw, y1, -zt], [hw, y1, zt], col); if (cap[0]) P.quad([-hw, y0, -zb], [-hw, y0, zb], [-hw, y1, zt], [-hw, y1, -zt], col); }
const stoneOf = (q) => mixc(PAL.stone, PAL.granite, hash(q.x, q.z, 53));
/** A small leafy or flowering plant, standing at (x, y, z) in the frame: a cone or a low dome, a handful of triangles. */
function sprig(P, x, y, z, r, h, col, sides = 4) { if (P.leaves) return herb(P, x, y, z, r * 1.15, h, mulc(col, 0.95), { cells: ['bushy'] }); P.lathe(x, y, z, [[r * 0.55, 0], [r, h * 0.45], [0, h]], sides, col); }
/** A bloom, a berry or an apple seen from far off: three triangles. */
function dot(P, x, y, z, r, col) { P.lathe(x, y, z, [[r, 0], [0, r * 1.05]], 3, col); }
const EYE = lin('#f3c545'), EYE_D = lin('#7a4a1e');
/** An open flower: five blunt petals in a shallow cup round a small eye, turned up and out (toward the angle a). Seven triangles; from far off a dot. */
function bloom(P, x, y, z, r, col, a, out = 0.55) {
  if (!P.leaves) return dot(P, x, y, z, r, col);
  const ca = Math.cos(a), sa = Math.sin(a), c = Math.cos(out), s = Math.sin(out), n = [ca * s, c, sa * s], w = [c * ca, -s, c * sa];   // the flower's own axes: t = (-sa, 0, ca), w and n
  const at = (u, v, h) => [x + (-sa * u + w[0] * v + n[0] * h) * r, y + (w[1] * v + n[1] * h) * r, z + (ca * u + w[2] * v + n[2] * h) * r], hub = at(0, 0, 0);
  for (let i = 0; i < 5; i++) { const e = i * Math.PI * 0.4 + a * 3, q = 0.56, k = 1.02 + 0.14 * hash(i, Math.round(x * 50), 88), lift = 0.26 + 0.16 * hash(i, Math.round(z * 50), 89); P.tri(hub, at(Math.cos(e - q) * k, Math.sin(e - q) * k, lift), at(Math.cos(e + q) * k, Math.sin(e + q) * k, lift * 0.8), mulc(col, 0.86 + 0.2 * hash(i, Math.round(y * 50), 90))); }
  const E = col[2] < 0.12 && col[1] > 0.3 ? EYE_D : EYE, o = 0.27, h = 0.2; P.quad(at(o, 0, h), at(0, o, h), at(-o, 0, h), at(0, -o, h), E);
}
/** An apple or a pear among the leaves: round, paler where the sun has not coloured it. From far off a dot. */
function fruit(P, x, y, z, r, col, pear = 0) {
  if (!P.leaves) return dot(P, x, y, z, r, col);
  P.lathe(x, y, z, pear ? [[0, -r], [r * 0.95, -r * 0.35], [r * 0.45, r * 0.7], [0, r * 1.15]] : [[0, -r * 0.85], [r, -r * 0.1], [r * 0.72, r * 0.68], [0, r * 0.56]], 5, (px, py) => mulc(col, 0.8 + 0.4 * hash(Math.round(px * 40), Math.round(py * 40), 91)));
}
/** A fuchsia's hanging bell: crimson above, its violet skirt flared below. */
function bell(P, x, y, z, r) { if (!P.leaves) return dot(P, x, y, z, r, FCH); P.lathe(x, y - r, z, [[r * 0.62, 0], [r * 0.3, r * 0.75], [0, r * 1.9]], 4, (px, py) => (py < P.m.elements[13] + y - r * 0.6 ? FCH_SKIRT : FCH)); }
function crown(P, x, y, z, r, h, col, sides = 6) { if (P.leaves) return mass(P, x, y + h * 0.46, z, r * 1.02, h * 0.54, r > 0.8 ? 9 : 6, mulc(col, 0.95), { cells: ['bushy', 'twig'] }); P.lathe(x, y, z, [[r * 0.45, 0], [r, h * 0.35], [r * 0.8, h * 0.72], [0, h]], sides, (px, py, pz) => mulc(col, 0.78 + 0.34 * clamp((py - P.m.elements[13] - y) / h, 0, 1) + 0.12 * (hash(Math.floor(px * 3), Math.floor(pz * 3), 9) - 0.5))); }
const DRAW = {
  wall(P, q) {
    const y0 = q.y - 0.3, y1 = q.top - 0.1, hw = q.hw + 0.01, t = q.hd;
    if (q.style === 'dry') {
      const c = stoneOf(q); stones(P, hw, y0, y1, t + 0.05, t - 0.03, 1, c, q.seed); stones(P, hw, y0, y1, t + 0.05, t - 0.03, -1, c, q.seed + 9, 2, 1); ends(P, hw, y0, y1, t + 0.05, t - 0.03, mossy(mulc(c, 0.86), 1, y0), q.cap);
      const m = (hash(q.seed, 54) - 0.5) * 0.4; for (const [a, b, k] of q.seed % 4 ? [[-hw, hw, 0]] : [[-hw, m, 0], [m, hw, 1]]) { const hh = 0.1 + 0.07 * hash(q.seed, k, 55); P.box((a + b) / 2, y1 + hh / 2, (hash(q.seed, k, 56) - 0.5) * 0.05, b - a - 0.03, hh, t * 2 + 0.04, mossy(mulc(PAL.stoneL, 0.82 + 0.2 * hash(q.seed, k, 57)), q.seed, y1 - 0.4), { skip: '-y', rz: (hash(q.seed, k, 58) - 0.5) * 0.06 }); }
    } else if (q.style === 'white') {
      const c = limed(3, q.y); for (const [a, b] of [[y0, q.yh + 0.3], [q.yh + 0.3, y1]]) { P.quad([-hw, a, t], [hw, a, t], [hw, b, t], [-hw, b, t], c); P.quad([hw, a, -t], [-hw, a, -t], [-hw, b, -t], [hw, b, -t], c); }
      ends(P, hw, y0, y1, t, t, c, q.cap); P.box(0, y1 + 0.05, 0, hw * 2 + 0.02, 0.1, t * 2 + 0.12, mossy(mulc(PAL.slate, 1.35), 5, y1), { skip: '-y' });
    } else hedge(P, q);
  },
  post(P, q) { const w = q.style === 'white', y0 = q.y - 0.3, h = q.top - y0; P.box(0, y0 + h / 2, 0, 0.3, h, 0.3, w ? limed(3, q.y) : mossy(PAL.granite, 2, q.y), { skip: '-y' }); P.lathe(0, q.top, 0, [[0.25, 0], [0.24, 0.06], [0, 0.2]], 4, mossy(PAL.stoneL, 4, q.top - 1)); },
  leaf(P, q) { const c = mulc(GATEC[Math.floor(hash(q.seed, 61) * GATEC.length)], 0.95), y = q.yh + 0.12; for (const s of [-0.5, -0.17, 0.17, 0.5]) P.box(s, y + 0.42, 0, 0.13, 0.8 + 0.08 * Math.cos(s * 3), 0.03, c, { skip: '-y-x+x' }); for (const h of [0.18, 0.66]) P.box(0, y + h, 0.03, 1.12, 0.07, 0.03, mulc(c, 0.8)); },
  rail(P, q) { const y = (t) => (q.ya + (q.yb - q.ya) * t); for (const t of [0.02, 0.98]) P.box((t - 0.5) * q.hw * 2, y(t) + 0.32, 0, 0.055, 1.25, 0.055, PAL.iron, { skip: '-y' }); for (const h of [0.92, 0.5]) P.beam([-q.hw, y(0) + h, 0], [q.hw, y(1) + h, 0], h > 0.9 ? 0.06 : 0.035, PAL.iron); },
  terrace(P, q) {
    const y0 = q.y - 0.3, y1 = q.top, f = -q.up, hd = q.hd, c = stoneOf(q), hw = q.hw + 0.09;
    stones(P, hw, y0, y1 - 0.05, hd + 0.04, hd - 0.03, f, c, q.seed); ends(P, hw, y0, y1 - 0.02, hd, hd - 0.03, mossy(mulc(c, 0.85), 1, y0), q.cap);
    const m = (hash(q.seed, 54) - 0.5) * 0.7; for (const [a, b, k] of q.seed % 3 ? [[-hw, hw, 0]] : [[-hw, m, 0], [m, hw, 1]]) P.box((a + b) / 2, y1 + 0.02, (hd - 0.14) * f, b - a - 0.01, 0.12 + 0.05 * hash(q.seed, k, 55), 0.34, mossy(mulc(PAL.stoneL, 0.8 + 0.22 * hash(q.seed, k, 57)), q.seed, y1 - 0.4), { skip: '-y' });
    const zA = (hd - 0.28) * f, zB = -hd * f, lo = Math.min(zA, zB), hi = Math.max(zA, zB), sy = y1 - 0.03; P.quad([-hw, sy, hi], [hw, sy, hi], [hw, sy, lo], [-hw, sy, lo], mulc(q.style % 2 ? EARTH : EARTH2, 0.9 + 0.2 * hash(q.seed, 59)));
    { const z = zB, a = f > 0 ? [hw, -hw] : [-hw, hw]; const o = z - 0.55 * f * (P.leaves ? 1 : 0), yo = P.leaves ? Math.min(sy, q.yh - 0.04) : y0; P.quad([a[0], yo, o], [a[1], yo, o], [a[1], sy, z], [a[0], sy, z], P.leaves ? (x, yy, zz) => lay3.grass(Math.floor(x * 1.5), Math.floor(zz * 1.5), q.seed) : EARTH); }
    const n = q.style === 4 || q.tree ? 0 : 3; for (let i = 0; i < n; i++) { const r = i % 2, z = zA + (zB - zA) * (0.3 + 0.4 * r), x = -q.hw + (i + 0.5 + (hash(i, q.seed, 60) - 0.5) * 0.4) * q.hw * 2 / n; plant(P, x, sy, z, [0, 1, 4, 5, 0, 2][q.style], q.seed + i + r * 5); }
    if (P.leaves) for (const e of [-0.52, 0.5]) if (hash(q.seed, e, 64) < 0.8) mass(P, e * hw + (hash(q.seed, e, 65) - 0.5) * 0.5, y1 - 0.02, (hd - 0.1 - 0.16 * hash(q.seed, e, 66)) * f, 0.42 + 0.2 * hash(q.seed, e, 67), 0.24 + 0.1 * hash(q.seed, e, 68), 5, mulc(LEAF[(q.seed + (e > 0 ? 1 : 0)) % 4], 0.95), { size: [0.34, 0.56], cells: ['bushy'], core: 0, sway: 0.008, belly: 0.9 });   // growth hanging over the coping, so a terrace reads as a planted bank and not as a plank
  },
  row(P, q) {
    const n = Math.max(2, Math.round(q.hw * 2 / 0.86)), y = (x) => q.y + (q.yh - q.y) * 0.5 + 0.06;
    P.quad([-q.hw, y() - 0.06, 0.2], [q.hw, y() - 0.06, 0.2], [q.hw, y() + 0.06, 0], [-q.hw, y() + 0.06, 0], EARTH); P.quad([-q.hw, y() + 0.06, 0], [q.hw, y() + 0.06, 0], [q.hw, y() - 0.06, -0.2], [-q.hw, y() - 0.06, -0.2], mulc(EARTH, 0.88));
    for (let i = 0; i < n; i++) if (hash(i, q.seed, 62) > 0.08) plant(P, -q.hw + (i + 0.5) * q.hw * 2 / n, y() + 0.04, (hash(i, q.seed, 63) - 0.5) * 0.08, q.style, q.seed + i);
  },
  beans(P, q) { const n = Math.max(3, Math.round(q.hw * 2 / 0.86)), y = q.y - 0.05; for (let i = 0; i < n; i++) { const x = -q.hw + 0.1 + i * (q.hw * 2 - 0.2) / (n - 1); for (const s of [-1, 1]) P.beam([x, y, s * 0.34], [x + 0.03, y + 1.95, -s * 0.05], 0.035, PAL.woodL); for (const s of [-1, 1]) sprig(P, x, y + 0.1, s * 0.27, 0.17, 1.2 + 0.4 * hash(i, s, q.seed), LEAF[(i + (s > 0 ? 1 : 0)) % 4]); if (i % 2) P.box(x, y + 1.0, 0.24, 0.07, 0.07, 0.07, BLOOM[4], { skip: '-y' }); } P.beam([-q.hw, y + 1.86, 0], [q.hw, y + 1.86, 0], 0.035, PAL.woodL); },
  frame(P, q) { const y = q.y - 0.15, a = q.yh + 0.28, b = q.yh + 0.5, W = q.hw, D = q.hd, c = mulc(PAL.wood, 1.1); P.quad([-W, y, D], [W, y, D], [W, a, D], [-W, a, D], c); P.quad([W, y, -D], [-W, y, -D], [-W, b, -D], [W, b, -D], mulc(c, 0.8)); P.quad([W, y, D], [W, y, -D], [W, b, -D], [W, a, D], mulc(c, 0.9)); P.quad([-W, y, -D], [-W, y, D], [-W, a, D], [-W, b, -D], mulc(c, 0.9)); P.quad([-W, a, D], [W, a, D], [W, b, -D], [-W, b, -D], [0.42, 0.55, 0.55]); for (const s of [-1, 0, 1]) P.beam([s * (W - 0.03), a + 0.02, D], [s * (W - 0.03), b + 0.02, -D], 0.06, PAL.trim, 0.04); },
  rhubarb(P, q) { for (let i = 0; i < 6; i++) { const a = i * 1.05 + q.seed, r = 0.34 + 0.1 * hash(i, q.seed), y = q.yh + 0.34 + 0.12 * hash(i, 2, q.seed), cx = Math.cos(a), sz = Math.sin(a); P.tri([0.02 * cx, q.y, 0.02 * sz], [cx * r * 0.7 - sz * 0.02, y - 0.05, sz * r * 0.7 + cx * 0.02], [cx * r * 0.7 + sz * 0.03, y - 0.05, sz * r * 0.7 - cx * 0.03], [0.55, 0.12, 0.14]); P.quad([cx * r * 0.4, y, sz * r * 0.4], [cx * r + sz * 0.24, y - 0.02, sz * r - cx * 0.24], [cx * r * 1.75, y - 0.14, sz * r * 1.75], [cx * r - sz * 0.24, y - 0.02, sz * r + cx * 0.24], mulc(LEAF[1], 0.9 + 0.3 * hash(i, 3, q.seed))); } },
  bush(P, q) { const g = q.style === 'gorse'; crown(P, 0, q.y - 0.05, 0, q.r * 1.15, q.h, g ? LEAF[2] : LEAF[0], 6); for (let i = 0; i < 6; i++) { const a = i * 2.4 + q.seed, y = q.y + q.h * (0.35 + 0.09 * i); const bx = Math.cos(a) * q.r * 0.98, bz = Math.sin(a) * q.r * 0.98; if (!g) { bell(P, bx, y, bz, 0.09); continue; } bloom(P, bx, y, bz, 0.075, GORSE, a, 0.9); if (P.leaves) bloom(P, Math.cos(a + 0.35) * q.r * 0.96, y + 0.1, Math.sin(a + 0.35) * q.r * 0.96, 0.06, GORSE, a, 0.7); } },
  tree(P, q) {   // bent away from the south-west wind: the trunk leans down the wind and the crown is drawn out that way
    const y = q.y - 0.15, h = q.h * (0.85 + 0.25 * hash(q.seed, 71)), k = q.style === 'thorn' ? 0.95 : 0.55, dx = WIND[0], dz = WIND[1]; P.push(0, 0, 0, -q.rot);
    P.beam([0, y, 0], [dx * k * 0.35, y + h * 0.36, dz * k * 0.35], 0.2, BARK); P.beam([dx * k * 0.35, y + h * 0.33, dz * k * 0.35], [dx * k * 0.95, y + h * 0.66, dz * k * 0.95], 0.14, BARK); P.beam([dx * k * 0.35, y + h * 0.34, dz * k * 0.35], [dx * k * 0.3 - dz * 0.5, y + h * 0.6, dz * k * 0.3 + dx * 0.5], 0.1, BARK);
    const c = q.style === 'thorn' ? LEAF[2] : LEAF[Math.floor(hash(q.seed, 72) * 4)], r = (q.style === 'pear' ? 0.75 : 0.98) * (q.h > 4 ? 1.4 : 1);
    for (const [a, b, yy, s] of [[1.0, 0, 0.52, 1], [0.2, 0.55, 0.45, 0.78], [0.35, -0.5, 0.48, 0.74], ...(q.on ? [] : [[1.75, 0.1, 0.58, 0.62]])]) crown(P, dx * a * k - dz * b, y + h * yy, dz * a * k + dx * b, r * s, h * (q.style === 'pear' ? 0.6 : 0.44) * (0.7 + 0.3 * s), mulc(c, 0.92 + 0.16 * hash(q.seed, a, 73)), 5);
    if (q.style !== 'thorn') for (let i = 0; i < 5; i++) { const a = i * 2.4 + q.seed; fruit(P, dx * k * 0.9 + Math.cos(a) * r * 0.92, y + h * (0.55 + 0.05 * (i % 4)), dz * k * 0.9 + Math.sin(a) * r * 0.92, 0.085, q.style === 'pear' ? PEAR : APPLE, q.style === 'pear'); }
    P.pop();
  },
  hens(P, q) { const y = q.y, W = q.hw - 0.05, D = q.hd - 0.05, yb = q.yh + 0.22, c = mulc(PAL.wood, 1.05); for (const a of [-1, 1]) for (const b of [-1, 1]) P.box(a * (W - 0.06), (y - 0.1 + yb) / 2, b * (D - 0.06), 0.08, yb - y + 0.1, 0.08, PAL.woodD, { skip: '-y+y' }); P.box(0, yb + 0.3, 0, W * 2, 0.6, D * 2, (x, yy) => mulc(c, 0.82 + 0.3 * hash(Math.floor(yy * 7), q.seed)), { skip: '-y' }); P.box(W + 0.01, yb + 0.22, 0.12, 0.02, 0.32, 0.26, PAL.soot);
    for (const s of [-1, 1]) P.box(0, yb + 0.72, s * 0.27, W * 2 + 0.16, 0.05, 0.66, mulc(PAL.tar, 1.5), { rx: s * 0.52 }); for (const s of [-1, 1]) P.tri([s * W, yb + 0.6, D * s], [s * W, yb + 0.6, -D * s], [s * W, yb + 0.86, 0], c); },
  run(P, q) { const y = q.y - 0.1, t = q.yh + 0.72, W = q.hw - 0.03, D = q.hd - 0.03; for (const a of [-1, 0, 1]) for (const b of [-1, 1]) P.box(a * W, (y + t) / 2, b * D, 0.05, t - y, 0.05, PAL.woodL, { skip: '-y' }); for (const h of [t - 0.03, (q.yh + t) / 2, q.yh + 0.1]) { for (const b of [-1, 1]) P.box(0, h, b * D, W * 2, 0.03, 0.025, PAL.rope, { skip: '-x+x' }); P.box(W, h, 0, 0.025, 0.03, D * 2, PAL.rope, { skip: '-z+z' }); } },
  wood(P, q) { const y = q.y - 0.05; for (let r = 0; r < 4; r++) for (let i = 0; i < 6 - (r >> 1); i++) { const x = -q.hw + 0.15 + i * 0.28 + (r % 2) * 0.12, c = mulc(PAL.woodL, 0.75 + 0.4 * hash(i, r, q.seed)); P.box(x, y + 0.12 + r * 0.22, 0, 0.23, 0.2, q.hd * 2 - 0.06 * hash(i, r, 5), (px, py, pz) => c, { skip: r ? '-y' : '-y', rz: (hash(i, r, 6) - 0.5) * 0.5 }); } P.box(0, y + 1.02, 0, q.hw * 2 + 0.1, 0.04, q.hd * 2 + 0.16, mulc(PAL.tar, 1.4), { rx: 0.12 }); },
  bench(P, q) { const y = q.y, c = mulc(PAL.wood, 1.15); P.box(0, q.yh + 0.44, 0, q.hw * 2, 0.07, 0.4, c); for (const s of [-1, 1]) P.box(s * (q.hw - 0.22), (y - 0.1 + q.yh + 0.42) / 2, 0, 0.26, q.yh - y + 0.52, 0.32, mossy(PAL.stone, 2, y), { skip: '-y+y' }); },
  trough(P, q) { const y = q.y - 0.2, t = q.yh + 0.5, c = mossy(PAL.granite, 6, q.y); P.box(0, (y + t) / 2, 0, q.hw * 2, t - y, q.hd * 2, c, { skip: '-y' }); P.box(0, t + 0.004, 0, q.hw * 2 - 0.2, 0.01, q.hd * 2 - 0.2, [0.16, 0.26, 0.28], { skip: '-y-x+x-z+z' }); },
  butt(P, q) { const y = q.y - 0.1, h = q.yh - y + 0.9; P.lathe(0, y, 0, [[0.28, 0], [0.34, h * 0.5], [0.29, h], [0.25, h], [0.25, h - 0.07], [0, h - 0.07]], 6, (x, yy) => (yy > y + h - 0.075 && yy < y + h - 0.065 ? [0.2, 0.3, 0.32] : mulc(PAL.wood, 0.85 + 0.25 * hash(Math.floor(x * 9), q.seed)))); for (const f of [0.22, 0.75]) P.lathe(0, y + h * f, 0, [[0.345, 0], [0.345, 0.05]], 6, PAL.iron); },
  tub(P, q) { P.lathe(0, q.y - 0.1, 0, [[0.27, 0], [0.35, 0.5], [0, 0.5]], 7, mulc(PAL.wood, 1.05)); for (let i = 0; i < 5; i++) { const a = i * 1.26 + q.seed; sprig(P, Math.cos(a) * 0.17, q.y + 0.38, Math.sin(a) * 0.17, 0.12, 0.3, LEAF[i % 4]); }
    for (let i = 0; i < (P.leaves ? 9 : 5); i++) { const a = i * 2.4 + q.seed, d = i ? 0.13 + 0.15 * hash(i, q.seed, 87) : 0.03; bloom(P, Math.cos(a) * d, q.y + 0.71 - d * 0.6 + 0.07 * hash(i, q.seed, 86), Math.sin(a) * d, 0.062 + 0.02 * hash(i, q.seed, 85), BLOOM[(q.seed + (i % 3 ? 0 : 1)) % 6], a, 0.25 + d * 2.6); } },
  flowers(P, q) {   // low clumps, each with three blooms standing over the leaves
    const n = Math.max(1, Math.round(q.hw * 2 / 1.05)); for (let i = 0; i < n; i++) {
      const x = -q.hw + (i + 0.5) * q.hw * 2 / n, z = (hash(i, q.seed, 81) - 0.5) * q.hd * 0.8, h = 0.2 + 0.14 * hash(i, q.seed, 82), y = q.y, r = 0.27 + 0.08 * hash(i, q.seed, 86); if (P.leaves) herb(P, x, y - 0.03, z, r * 1.1, h * 1.15, LEAF[(i + q.seed) % 4], { cells: ['bushy'], n: 4 }); else P.lathe(x, y, z, [[r, 0], [r * 0.72, h * 0.75], [0, h]], 5, LEAF[(i + q.seed) % 4]);
      for (let k = 0; k < 3; k++) { const a = k * 2.1 + i + q.seed; bloom(P, x + Math.cos(a) * r * 0.62, y + h * (0.86 + 0.3 * hash(k, i, 87)), z + Math.sin(a) * r * 0.62, 0.07, BLOOM[((q.style ?? q.seed) + (k === 2 ? 1 : 0)) % 6], a, 0.5);
        if (P.leaves) bloom(P, x + Math.cos(a + 1) * r * 0.36, y + h * (1.02 + 0.2 * hash(k, i, 88)), z + Math.sin(a + 1) * r * 0.36, 0.055, BLOOM[(q.style ?? q.seed) % 6], a + 1, 0.3); }
    }
  },
  rose(P, q) { const y = q.y; P.beam([0, y, 0.05], [0.1, y + 0.8, 0.02], 0.05, BARK); for (let i = 0; i < 6; i++) { const x = -q.hw + (i + 0.5) * q.hw / 3, h = y + 0.5 + 0.55 * hash(i, q.seed, 83); if (P.leaves) herb(P, x, h - 0.24, 0.04, 0.27, 0.46, LEAF[i % 4], { cells: ['bushy', 'glossy'] }); else P.lathe(x, h - 0.22, 0.02, [[0.12, 0], [0.28, 0.2], [0, 0.45]], 5, LEAF[i % 4], { sz: 0.6 }); for (const e of [0, 1]) bloom(P, x + (hash(i, e, 84) - 0.5) * 0.4, h + (hash(i, e, 85) - 0.4) * 0.35, 0.2, 0.085, BLOOM[q.seed % 2 ? 0 : 5], Math.PI / 2, 1.1); } },
  espalier(P, q) { const y = q.y; P.box(0, y + 0.75, 0.03, 0.09, 1.6, 0.07, BARK, { skip: '-y' }); for (const [r, h] of [0.55, 0.95, 1.35].entries()) { P.box(0, y + h, 0.04, q.hw * 2, 0.05, 0.05, BARK); for (let i = 0; i < 5; i++) { const x = -q.hw + (i + 0.5) * q.hw * 0.4; if (P.leaves) herb(P, x, y + h - 0.12, 0.08, 0.22, 0.32, LEAF[(i + r) % 4], { cells: ['glossy'], n: 2 }); else P.lathe(x, y + h - 0.1, 0.06, [[0.1, 0], [0.21, 0.12], [0, 0.3]], 4, LEAF[(i + r) % 4], { sz: 0.6 }); if ((i + r) % 3 === 0) fruit(P, x + 0.1, y + h, 0.18, 0.07, APPLE); } } },
  shed(P, q) { const y = q.y - 0.2, t = q.yh + 1.7, W = q.hw, D = q.hd, c = (x, yy, z) => mulc(PAL.wood, 0.8 + 0.35 * hash(Math.floor((x + z) * 6), q.seed)); P.box(0, (y + t) / 2, 0, W * 2, t - y, D * 2, c, { skip: '-y' }); P.box(0, t + 0.12, 0, W * 2 + 0.24, 0.06, D * 2 + 0.3, mulc(PAL.tar, 1.4), { rx: 0.16 }); P.box(-0.1, q.yh + 0.78, D + 0.015, 0.66, 1.5, 0.03, mulc(PAL.woodD, 1.3), { skip: '-z' }); },
};
const GATEC = ['#5f8a86', '#7a8f6a', '#c9c2b0', '#8a5a44', '#4d6f8c'].map(lin), WIND = [0.83, -0.56];   // the prevailing wind is from the south-west: everything leans north-east
function plant(P, x, y, z, kind, seed) {
  const c = mulc(CROP[kind % 5], 0.88 + 0.26 * hash(seed, 91));
  if (P.leaves && kind < 5) { const [r, h, cell] = [[0.27, 0.24, 'rosette'], [0.16, 0.5, 'spoon'], [0.2, 0.22, 'bushy'], [0.21, 0.34, 'spoon'], [0.3, 0.42, 'bushy']][kind]; return herb(P, x, y - 0.03, z, r, h, c, { cells: [cell] }); }
  if (kind === 0) P.lathe(x, y - 0.02, z, [[0.15, 0], [0.24, 0.12], [0, 0.27]], 4, c); else if (kind === 1) { P.lathe(x, y - 0.02, z, [[0.07, 0], [0.15, 0.42]], 3, c); P.lathe(x + 0.05, y - 0.02, z, [[0.1, 0.0], [0, 0.5]], 3, mulc(c, 1.12)); }
  else if (kind === 2) sprig(P, x, y - 0.02, z, 0.17, 0.2, c); else if (kind === 3) P.lathe(x, y - 0.02, z, [[0.05, 0], [0.18, 0.26], [0, 0.32]], 4, c); else if (kind === 4) P.lathe(x, y - 0.03, z, [[0.18, 0], [0.27, 0.2], [0, 0.4]], 4, c);
  else { sprig(P, x, y - 0.02, z, 0.15, 0.34, LEAF[0]); for (let k = 0; k < (P.leaves ? 3 : 1); k++) { const a = k * 2.1 + seed; bloom(P, x + Math.cos(a) * 0.07 * k, y + 0.33 - 0.03 * k, z + Math.sin(a) * 0.07 * k, 0.07, BLOOM[seed % 3 ? 1 : 2], a, 0.4); } }
}
/** A length of hedge on a low bank: a rounded, uneven body whose ends meet the next length's (the wobble is taken from where the joint stands). */
function hedge(P, q) {
  const f = q.style === 'fuchsia', col = f ? FUCHSIA : PRIVET, h = q.top - q.y, hd = q.hd, ns = 2, prof = [[1, -0.25], [1.12, 0.38], [0.86, 0.82], [0, 1.02], [-0.86, 0.82], [-1.12, 0.38], [-1, -0.25]];
  const c = Math.cos(q.rot), s = Math.sin(q.rot), ring = (u) => { const x = Math.round((q.x + u * c) * 5), z = Math.round((q.z - u * s) * 5); return prof.map(([a, b], i) => { const w = f ? 0.36 : 0.14, k = 1 + (hash(x + i, z, 92) - 0.5) * w; return [u, q.y + b * h * (b > 0.6 ? 1 + (hash(x, z + i, 93) - 0.5) * w * 0.7 : 1), a * hd * k]; }); };
  const cf = (x, y, z) => mulc(col, 0.72 + 0.42 * clamp((y - q.y) / h, 0, 1) + 0.22 * (hash(Math.floor(x * 2.5), Math.floor(y * 3), Math.floor(z * 2.5)) - 0.5));
  let A = ring(-q.hw); const first = A; for (let i = 1; i <= ns; i++) { const B = ring(-q.hw + 2 * q.hw * i / ns); for (let k = 0; k + 1 < A.length; k++) P.quad(A[k], B[k], B[k + 1], A[k + 1], cf); A = B; }
  for (const [R, e] of [[first, q.cap[0]], [A, q.cap[1]]]) if (e) for (let k = 1; k + 1 < R.length; k++) (R === A ? P.tri(R[0], R[k + 1], R[k], cf) : P.tri(R[0], R[k], R[k + 1], cf), 0);
  if (f) for (let i = 0; i < 6; i++) { const e = i % 2 ? 1 : -1, u = -q.hw + (i + 0.5) * q.hw / 3; bell(P, u, q.y + h * (0.35 + 0.42 * hash(i, q.seed, 94)), e * hd * 1.06, 0.09); }
}
const lay3 = { grass: (x, z, s) => mulc(mixc(GRASS, GRASS2, vnoise(x * 0.7, z * 0.7, 12)), 0.86 + 0.26 * hash(x, z, s)), soil: (x, z, s) => mulc(EARTH, 0.86 + 0.24 * hash(x, z, s)), trod: (x, z, s) => mixc(mulc(TROD, 0.86 + 0.2 * hash(x, z, s)), GRASS2, 0.35 * vnoise(x * 1.1, z * 1.1, 13)) };
/** Ground laid on the slope: cells that follow it at their corners, left out where a house, a street or its verge already covers it. */
function drape(K, d, plan) {
  const { P, H } = K, c = Math.cos(d.rot), s = Math.sin(d.rot), worn = d.col === 'trod' && d.hd < 1, at = (a, b) => { const k = worn ? (hash(Math.round((d.x + a) * 3), d.z + Math.sign(b), 100) - 0.5) * 0.34 : 0; return [d.x + a * c + (b + k) * s, d.z - a * s + (b + k) * c]; }, v = (q) => [q[0], H(q[0], q[1]) + d.lift, q[1]];
  if (d.col === 'slab') {   // stepping slabs, no two alike
    const n = Math.max(1, Math.round(d.hw * 2 / 0.78)); for (let i = 0; i < n; i++) { const u = -d.hw + (i + 0.5) * d.hw * 2 / n, m = at(u, (hash(i, d.x, 95) - 0.5) * 0.16); if (!plan.open(m[0], m[1])) continue; const a = 0.31 + 0.05 * hash(i, d.z, 96), b = d.hd * (0.72 + 0.25 * hash(i, d.x, 97)), t = (hash(i, d.z, 98) - 0.5) * 0.3, k = (e, f) => v(at(u + e * a - f * b * t, f * b + e * a * t)); P.quad(k(-1, 1), k(1, 1), k(1, -1), k(-1, -1), mossy(mulc(SLAB, 0.82 + 0.3 * hash(i, d.x, 99)), 3, -9)); } return;
  }
  const cell = d.col === 'grass' ? 2.4 : 1.5, n = Math.max(1, Math.ceil(d.hw * 2 / cell)), m = Math.max(1, Math.ceil(d.hd * 2 / cell)), col = lay3[d.col];
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a0 = -d.hw + d.hw * 2 * i / n, a1 = -d.hw + d.hw * 2 * (i + 1) / n, b0 = -d.hd + d.hd * 2 * j / m, b1 = -d.hd + d.hd * 2 * (j + 1) / m, q = at((a0 + a1) / 2, (b0 + b1) / 2); if (!plan.open(q[0], q[1])) continue;
    P.quad(v(at(a0, b1)), v(at(a1, b1)), v(at(a1, b0)), v(at(a0, b0)), col(q[0], q[1], i + j * 7));
  }
}
/** The near yards into kit K, in steps: out.obstacles and out.boxes get what is solid. over() says a step's time is up. */
export function* buildYardsSteps(K, plan, out, over = () => false) {
  const { P } = K; P.at(0, 0, 0, 0); P.jit = 0.06;
  for (const d of plan.drapes) { P.at(0, 0, 0, 0); drape(K, d, plan); if (over()) yield 'yards'; }
  let n = 0; for (const q of plan.items) { P.at(q.x, 0, q.z, q.rot); DRAW[q.k](P, q); if (++n % 6 === 0 && over()) yield 'yards'; }
  P.jit = 0.04;
  for (const o of plan.circles) out.obstacles.push({ ...o }); for (const b of plan.boxes) out.boxes.push({ ...b });
}
/** The far yards: each run of wall, hedge or terrace two or three faces, each tree a cone. About a thousand triangles. */
export function buildYardsFar(K, plan) {
  const { P } = K; P.jit = 0.04; let run = null;
  const flush = () => { if (!run) return; const q = run, a = q.a, b = q.b; P.at(0, 0, 0, 0); const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l * q.w, nz = dx / l * q.w, p = (e, s, y) => [e.x + nx * s, y, e.z + nz * s];
    P.quad(p(a, 1, q.ya), p(b, 1, q.yb), p(b, 1, q.tb), p(a, 1, q.ta), q.c); P.quad(p(b, -1, q.yb), p(a, -1, q.ya), p(a, -1, q.ta), p(b, -1, q.tb), q.c); P.quad(p(a, 1, q.ta), p(b, 1, q.tb), p(b, -1, q.tb), p(a, -1, q.ta), q.c2); run = null; };
  for (const q of plan.items) {
    if (q.k === 'wall' || q.k === 'terrace') {
      const c = Math.cos(q.rot), s = Math.sin(q.rot), a = { x: q.x - c * q.hw, z: q.z + s * q.hw }, b = { x: q.x + c * q.hw, z: q.z - s * q.hw }, id = q.k === 'wall' ? 'w' + q.run : q.own, lim = q.k === 'wall' ? 7 : 11;
      const col = q.k === 'terrace' ? mulc(PAL.stone, 0.92) : q.style === 'dry' ? mulc(PAL.stone, 0.95) : q.style === 'white' ? mulc(LIME, 0.94) : q.style === 'fuchsia' ? FUCHSIA : PRIVET;
      if (run && run.id === id && Math.hypot(run.b.x - a.x, run.b.z - a.z) < 0.5 && Math.hypot(run.a.x - b.x, run.a.z - b.z) < lim) { run.b = b; run.yb = q.y; run.tb = q.top; continue; }
      flush(); run = { id, a, b, ya: q.y, yb: q.y, ta: q.top, tb: q.top, w: q.hd, c: col, c2: q.k === 'terrace' ? mixc(CROP[q.style % 5], EARTH, 0.35) : mulc(col, 1.08) }; continue;
    }
    flush();
    if (q.k === 'tree') { P.at(q.x + WIND[0] * 0.5, q.y, q.z + WIND[1] * 0.5, 0); const k = q.h / 3; P.lathe(0, 1.1 * k, 0, [[0.5 * k, 0], [1.25 * k, 0.8 * k], [0, 2.1 * k]], 4, LEAF[Math.floor(hash(q.seed, 72) * 4)]); }
    else if (q.k === 'hens' || q.k === 'shed') { P.at(q.x, q.y, q.z, q.rot); P.box(0, q.h / 2, 0, q.hw * 2, q.h, q.hd * 2, PAL.wood, { skip: '-y' }); }
  }
  flush(); P.at(0, 0, 0, 0);
}

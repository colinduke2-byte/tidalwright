// Tidewright: what grows on the coral chain's great walls (the Blue Edge, Ringwater's windward side), in crowds: sea fans and whips out along the edges
// of the ledges, plate coral in tiers under an overhang, barrel and tube sponges, crusts with a raised rim that lap over one another, sun corals in the dark
// of the caves. Dense by the ledges and thin between; plates and lettuce in the light, fans and barrels below, whips and tubes in the deep. Neighbours are of
// a kind (a place has its community), and everything stands on the cut face itself (ledges.js faceCell). Dressing only, like garden.js; drawn under water only.
//   installWallGrowth(ctx) -> { update, hide, dispose, stats }   a region system (systems.js)
//   wallPlan(ground, ix, iz, clear) -> the things of one cell (pure: the same on every visit and for everyone)
import * as THREE from 'three';
import { mulberry, N, sm, TAU } from '../../islands/common.js';
import * as S from '../../shore.js';
import { PAT } from '../../coral-look.js';
import { Form, P, SHAPES as GROWN, materialOf } from './growth.js';
import { GARDEN, nearField } from './garden.js';
import { LEDGES, ledgesAt, onLedge, faceCell } from './ledges.js';

export const WALL = { cell: 12, reach: 66, fade: 12, vy: 0.8, cap: { fan: 900, whip: 170, tier: 200, leaf: 130, barrel: 80, tube: 110, crust: 520, cups: 110, head: 240 },
  lod: { tier: [18, 14], leaf: [8, 10], barrel: [12, 16], tube: [9, 12], crust: [40, 12], cups: [10, 7], head: [20, 9] } };
const C = S.C, V = THREE.Vector3;

// ---- the shapes (one unit, foot at the origin, y up; a tier's +z is out from the wall) ----
/** Plate coral in tiers: three to five half plates one over another, no two alike, wavy pale rims, dark under each. */
function tier(n, inner) {
  const s = new Form(); s.pat = PAT.plate;
  for (const [cx, y, R, a0, lift] of [[0.05, 0, 0.78, 0.1, 0.1], [-0.3, 0.24, 0.62, -0.35, 0.05], [0.34, 0.4, 0.55, 0.4, 0.12], [-0.02, 0.6, 0.5, -0.1, 0.07], [-0.36, 0.72, 0.3, -0.6, 0.1]]) {
    const p = (i, k, h, sh) => { const t = i / n * 2 - 1, a = a0 + t * 1.75, r = R * (0.86 + 0.1 * Math.sin(a * 3.1 + R * 9) + 0.06 * Math.sin(a * 6.3 + y * 7)) * k * (1 - 0.12 * t * t), x = Math.sin(a) * r, z = Math.cos(a) * r; return P([cx + x, y + h + lift * r + 0.018 * Math.sin(a * 5 + R * 4) * k * k, z - 0.12], sh, x, z); }, mid = (h, sh) => P([cx, y + h, -0.12], sh);   // (their undersides keep some light, thrown back by the sand below)
    s.part++; for (let i = 0; i < n; i++) { if (inner) { s.tri(mid(0, 0.55), p(i, 0.62, 0, 0.84), p(i + 1, 0.62, 0, 0.84)); s.quad(p(i, 0.62, 0, 0.84), p(i, 1, 0.03, 1.18), p(i + 1, 1, 0.03, 1.18), p(i + 1, 0.62, 0, 0.84)); } else s.tri(mid(0, 0.62), p(i, 1, 0.03, 1.12), p(i + 1, 1, 0.03, 1.12)); }
    s.part++; for (let i = 0; i < n; i++) s.tri(mid(-0.16, 0.24), p(i + 1, 1, -0.02, 0.62), p(i, 1, -0.02, 0.62));
  }
  return s.done();
}
/** A tube with a dark mouth: rings from foot to rim and back down inside. rows: [height, radius, shade]. rib: how deep its upright ribs are. */
function vase(s, rows, n, rib, at, u0 = 0) {
  const R = rows.map(([h, r, k]) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU, w = r * (1 + (i & 1 ? rib : -rib)); return P(at(Math.sin(a) * w, h, Math.cos(a) * w), k * (1 - (i & 1 ? 0 : 2.2 * rib)), u0 + i / n, h); }));
  s.part++; const cut = rows.length - 2; s.rings(R.slice(0, cut + 1)); s.part++; s.rings(R.slice(cut), P(at(0, rows[rows.length - 1][0] - 0.03, 0), 0.03));
}
/** A barrel sponge: a ribbed tub as high as it is wide, its hollow black. */
function barrel(n, rows) { const s = new Form(); s.pat = PAT.sponge; vase(s, rows, n, 0.055, (x, y, z) => [x + 0.06 * y * y, y, z + 0.03 * Math.sin(y * 4)]); return s.done(); }
/** Tube sponges: six from one foot, leaning apart, each with an open mouth. */
function tube(n, m, plain) {
  const s = new Form(); s.pat = PAT.sponge;
  for (let i = 0; i < m; i++) { const a = i * 2.39996 + 0.4, o = i ? 0.13 + 0.05 * (i % 3) : 0, h = 0.98 - 0.13 * i + 0.1 * (i % 2), l = 0.1 + 0.32 * (i ? 1 : 0.2), sa = Math.sin(a), ca = Math.cos(a), r = 0.105 - 0.008 * i, at = (x, y, z) => { const b = o + l * y * y * 0.8; return [x + sa * b, y, z + ca * b]; };
    vase(s, plain ? [[-0.06, r * 0.75, 0.4], [h, r * 1.1, 1.12], [h - 0.12, r * 0.6, 0.05]] : [[-0.06, r * 0.72, 0.36], [h * 0.45, r * 1.06, 0.8], [h * 0.93, r * 0.98, 1.02], [h, r * 1.12, 1.18], [h - 0.12, r * 0.62, 0.05]], n, 0.02, at, i * 0.17); }
  return s.done();
}
/** A crust: coral that has crept over the rock and taken its shape, a low swelling with a rounded rim and its own thin shadow. */
function crust(n, far) {
  const s = new Form(); s.pat = PAT.brain; const p = (i, k, y, sh) => { const a = (i % n) / n * TAU, r = k * (0.84 + 0.12 * Math.sin(a * 2 + 0.7) + 0.08 * Math.sin(a * 3 + 1.9) + 0.035 * Math.sin(a * 7)); return P([Math.sin(a) * r, y + 0.025 * Math.sin(a * 3 + k * 4) * k, Math.cos(a) * r * 0.9], sh); };
  const rows = far ? [[0.8, 0.085, 0.95], [1, -0.07, 0.5]] : [[0.5, 0.1, 0.84], [0.84, 0.095, 1.05], [0.96, 0.045, 0.98], [1, -0.07, 0.34]];
  s.part++; for (let i = 0; i < n; i++) { s.tri(P([0, 0.1, 0], 0.78), p(i, ...rows[0]), p(i + 1, ...rows[0])); for (let h = 0; h + 1 < rows.length; h++) s.quad(p(i, ...rows[h]), p(i, ...rows[h + 1]), p(i + 1, ...rows[h + 1]), p(i + 1, ...rows[h])); } return s.done();
}
/** Sun corals: a handful of small cups, open, close together. */
function cups(m, n) { const s = new Form(); s.pat = PAT.soft; for (let i = 0; i < m; i++) { const a = i * 2.39996, o = 0.85 * Math.sqrt((i + 0.3) / m), x0 = Math.sin(a) * o, z0 = Math.cos(a) * o, h = 0.34 + 0.2 * Math.sin(i * 4.1), r = 0.17; vase(s, [[-0.05, r * 0.7, 0.45], [h, r * 1.2, 1.2], [h - 0.09, r * 0.5, 0.5]], n, 0, (x, y, z) => [x0 + x + x0 * y * 0.5, y, z0 + z + z0 * y * 0.5]); } const g = s.done(), k = g.attributes.aK; for (let i = 0; i < k.count; i++) k.setXYZ(i, PAT.crust, 0, 0); return g; }
const SHAPES = { fan: GROWN.fan, whip: GROWN.whip, leaf: GROWN.leaf, leafFar: GROWN.leafFar, head: GROWN.head, headFar: GROWN.headFar, tier: () => tier(9, true), tierFar: () => tier(7, false),
  barrel: () => barrel(18, [[-0.08, 0.2, 0.34], [0.16, 0.36, 0.62], [0.44, 0.49, 0.86], [0.74, 0.47, 1.0], [0.96, 0.36, 1.2], [0.5, 0.2, 0.04]]), barrelFar: () => barrel(10, [[-0.08, 0.2, 0.4], [0.45, 0.5, 0.86], [0.95, 0.36, 1.15], [0.6, 0.18, 0.04]]),
  tube: () => tube(7, 6, false), tubeFar: () => tube(5, 5, true), crust: () => crust(18, false), crustFar: () => crust(10, true), cups: () => cups(11, 6), cupsFar: () => cups(7, 4) };
let GEO = null; const geos = () => (GEO ??= Object.fromEntries(Object.entries(SHAPES).map(([k, f]) => [k, f()])));

const TINTS = Object.fromEntries(Object.entries({
  fan: ['#a8482f', '#c2852f', '#8a4f8c', '#c9a04a', '#b0566a', '#6f5fa8'], whip: ['#c0703a', '#cfa24a', '#9a4650', '#c9b87c'], tier: ['#8f9a58', '#a8843e', '#6d8fae', '#8f7ab0', '#b07a5a', '#5f9484'], leaf: ['#a08848', '#78985e', '#a8708a', '#6f8ca0'], head: ['#b8923e', '#8f6ea6', '#7f9440', '#bd7446', '#6f86a8', '#a8527c'],
  barrel: ['#96604c', '#a2715a', '#7f5468', '#8c6a50'], tube: ['#cfa63a', '#8f74b8', '#c4694a', '#6f94b0', '#b8b05a'], crust: ['#96506a', '#a86c40', '#7a6296', '#8a8a48', '#54807c', '#a07880', '#5f6e9c'], cups: ['#e8892a', '#eeb03a', '#e0673a'] }).map(([k, l]) => [k, l.map(C)]));
const UP = new V(0, 1, 0), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new V(), _p = new V(), _n = new V();
/** What makes up a place, from the light down to the deep: [kind, share] by depth. */
const LIGHT = [['tier', 0.24], ['leaf', 0.18], ['crust', 0.2], ['fan', 0.16], ['head', 0.12], ['barrel', 0.1]], MID = [['fan', 0.3], ['tier', 0.18], ['crust', 0.18], ['barrel', 0.13], ['tube', 0.13], ['whip', 0.08]], DEEP = [['fan', 0.3], ['whip', 0.24], ['tube', 0.17], ['crust', 0.19], ['barrel', 0.06], ['tier', 0.04]];
const pick = (T, q) => { for (const [k, w] of T) { if ((q -= w) < 0) return k; } return T[T.length - 1][0]; };

export function wallPlan(ground, ix, iz, clear = null) {
  const out = [], L = WALL.cell, F = faceCell(ground, Math.floor(ix * L / LEDGES.cell), Math.floor(iz * L / LEDGES.cell), clear); if (!F) return out;
  const r = mulberry((Math.imul(ix, 40503751) ^ Math.imul(iz, 93563477) ^ 0x3a11) >>> 0), a = {}, b = {}, x0 = ix * L, z0 = iz * L; F.base(x0 + L / 2, z0 + L / 2, a); const kMid = sm(0.45, 0.7, a.sl); if (kMid <= 0) return out;
  const put = (k, x, y, z, up, s, tone, ry, sink = 0.05, sy = 1) => {
    if (!(y < LEDGES.top + 1)) return; _q.setFromUnitVectors(UP, up).multiply(_r.setFromAxisAngle(UP, ry)); const T = TINTS[k], c = T[((tone % T.length) + T.length) % T.length].clone().multiplyScalar(0.86 + 0.28 * r()), w = sm(16, 46, -y); c.r *= 1 + 1.9 * w; c.g *= 1 + 0.5 * w;
    out.push({ k, x, y, z, s, m: new THREE.Matrix4().compose(_p.set(x - up.x * s * sink, y - up.y * s * sink, z - up.z * s * sink), _q, _s.set(s, s * sy, s)), c }); };
  const face = (o) => Math.atan2(o.nx, o.nz), lean = (o, k) => _n.set(o.nx, o.ny, o.nz).lerp(UP, k).normalize();
  const c1 = {}, c2 = {}; /** How the rock itself leans there, not the plain face: what lies close on it lies with it. */
  const on = (o) => { const e = 0.3; F.spot(o.x0 + e, o.z0, c1); F.spot(o.x0, o.z0 + e, c2); const ax = c1.x - o.x, ay = c1.y - o.y, az = c1.z - o.z, bx = c2.x - o.x, by = c2.y - o.y, bz = c2.z - o.z; _n.set(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx); if (_n.x * o.nx + _n.y * o.ny + _n.z * o.nz < 0) _n.negate(); _n.normalize(); _n.x += o.nx * 0.5; _n.y += o.ny * 0.5; _n.z += o.nz * 0.5; return _n.normalize(); };
  /** One crowd of a kind round a place on the face. */
  const crowd = (kind, X, Z, big, tone) => {
    const m = kind === 'fan' ? 3 + ((r() * 4) | 0) : kind === 'crust' ? 2 + ((r() * 2) | 0) : kind === 'tier' ? 2 + ((r() * 3) | 0) : kind === 'whip' ? 3 + ((r() * 3) | 0) : 1 + ((r() * 3) | 0), turn = (r() - 0.5) * 1.5, wide = kind === 'tier' ? 1.5 : kind === 'crust' ? 1.1 : 1.0;
    for (let j = 0; j < m; j++) {
      const t = r() * TAU, d = j ? wide * (0.35 + 0.65 * Math.sqrt(r())) : 0, x = X + Math.sin(t) * d, z = Z + Math.cos(t) * d; F.spot(x, z, b); if (b.k < 0.3) continue; const lead = j ? 0.5 + 0.4 * r() : 1, tn = tone + (r() < 0.22 ? 1 : 0);
      if (kind === 'fan') put('fan', b.x, b.y, b.z, lean(b, 0.42 + 0.2 * r()), (0.8 + 1.3 * big + 0.55 * sm(38, 66, -b.y0)) * lead, tn, face(b) + turn + (r() - 0.5) * 0.5, 0.05, 0.8 + 0.5 * r());
      else if (kind === 'whip') put('whip', b.x, b.y, b.z, lean(b, 0.3 + 0.25 * r()), (1.0 + 1.1 * big) * lead, tn, r() * TAU);
      else if (kind === 'tier') { const s = (0.75 + 1.0 * big) * lead; put('tier', b.x - b.nx * 0.22 * s, b.y, b.z - b.nz * 0.22 * s, lean(b, 0.93), s, tn, face(b) + (r() - 0.5) * 0.9, 0.1, 0.8 + 0.4 * r()); }
      else if (kind === 'barrel') { put('barrel', b.x, b.y, b.z, lean(b, 0.62), (0.7 + 0.9 * big) * (j ? 0.45 + 0.2 * r() : 1), tn, r() * TAU, 0.06, 0.85 + 0.35 * r()); if (r() < 0.6) { F.spot(x + 0.8 * (r() - 0.5), z + 0.8 * (r() - 0.5), b); put('crust', b.x, b.y, b.z, on(b), 0.4 + 0.35 * r(), tone + j, r() * TAU, 0.03); } }
      else if (kind === 'tube') put('tube', b.x, b.y, b.z, lean(b, 0.5), (0.75 + 0.8 * big) * lead, tn, r() * TAU, 0.03);
      else if (kind === 'crust') put('crust', b.x, b.y, b.z, on(b), (0.5 + 0.8 * big) * (j ? 0.45 + 0.5 * r() : 1), tone + j * 2, r() * TAU, 0.03);
      else if (kind === 'leaf') put('leaf', b.x, b.y, b.z, lean(b, 0.75), (0.45 + 0.5 * big) * lead, tn, r() * TAU);
      else put('head', b.x, b.y, b.z, lean(b, 0.25), (0.35 + 0.5 * big) * lead, tone + j, r() * TAU, 0.16, 0.8);
    }
  };
  // the face: crowds on its edges. Each looks a little up and down the fall for the best foothold, and is kept as that is good and the place is well settled
  for (let i = 0; i < 64; i++) {
    let x = x0 + r() * L, z = z0 + r() * L; F.spot(x, z, a); if (a.k < 0.35) { r(); continue; } let best = a.grow, bx = x, bz = z, d = -a.y0; for (let h = 1; h <= 3; h++) { const e = 0.55 * h * (h & 1 ? 1 : -1), px = x + a.nx * e, pz = z + a.nz * e; F.spot(px, pz, b); if (b.grow > best) { best = b.grow; bx = px; bz = pz; } }
    const settled = sm(-0.45, 0.35, N(x * 0.055 + 2, z * 0.055 - 6)), keep = sm(0.38, 0.8, best) * (0.5 + 0.5 * settled) * (1 - 0.25 * sm(75, 100, d)); if (r() > keep) continue;
    const T = d + 7 * N(x * 0.05, z * 0.05 + 9) < 32 ? LIGHT : d + 7 * N(x * 0.05 - 5, z * 0.05) < 60 ? MID : DEEP, c = 0.5 + 0.62 * N(bx * 0.1 + 17, bz * 0.1 - 3) + 0.5 * (r() - 0.5), kind = pick(T, c - Math.floor(c)), big = r() * r(), tone = Math.floor(3 + 3 * N(bx * 0.13 - 7, bz * 0.13 + 21) + r());
    crowd(kind, bx, bz, big, tone); if (r() < 0.5) crowd(r() < 0.6 ? 'crust' : pick(T, r()), bx + (r() - 0.5) * 2, bz + (r() - 0.5) * 2, big * 0.5, tone + 2);
  }
  // and between them the small beginnings: knobs, thin crusts, a cup coral or two, a young fan. They are seen from close by only
  for (let i = 0; i < 64; i++) { F.spot(x0 + r() * L, z0 + r() * L, b); const q = r(), t = Math.floor(3 + 3 * N(b.x0 * 0.2, b.z0 * 0.2 + 5) + 2 * r()); if (b.k < 0.35 || b.grow < 0.2 + 0.25 * r()) continue; const k = q < 0.4 ? 'head' : q < 0.72 ? 'crust' : q < 0.86 ? (b.y0 > -45 ? 'leaf' : 'tube') : q < 0.95 ? 'fan' : 'cups'; put(k, b.x, b.y, b.z, k === 'fan' || k === 'tube' ? lean(b, 0.45) : on(b), (k === 'fan' ? 0.4 : k === 'crust' ? 0.24 : k === 'tube' ? 0.32 : 0.15) + 0.17 * r(), t, k === 'fan' ? face(b) + (r() - 0.5) * 1.6 : r() * TAU, k === 'head' ? 0.2 : 0.04); }
  // the ledges: fans and whips out along the lip, sponges and plates on the top, tiers and crusts below the ends, sun corals in the dark under it
  for (const l of ledgesAt(ground, F.ix, F.iz, clear)) {
    if (Math.floor(l.x / L) !== ix || Math.floor(l.z / L) !== iz) continue; const q = mulberry(l.seed ^ 0x51c3), d = -l.y, T = d < 32 ? LIGHT : d < 60 ? MID : DEEP, tone = (q() * 6) | 0, yaw = Math.atan2(l.ox, l.oz), up = (o, y) => _n.set(l.ox * o, y, l.oz * o).normalize(), side = q() < 0.5 ? -1 : 1;
    for (let i = 0, n = Math.round(l.w * 2.3); i < n; i++) {   // the lip
      const u = -0.88 + 1.76 * q(), v = 0.86 + 0.16 * q(), p = onLedge(l, u, v), dense = 0.5 + 0.5 * Math.sin(u * 4.4 + l.seed); if (q() > 0.35 + 0.75 * dense) continue; const w = q(), big = q() * q();
      if (w < 0.55) put('fan', p[0], p[1] - 0.05 * l.H, p[2], up(0.5 + 1.1 * q(), 1), 0.7 + 1.2 * big, tone + (u > 0.2 ? 1 : 0), yaw + (q() - 0.5) * 1.6); else if (w < 0.72) put('whip', p[0], p[1] - 0.05 * l.H, p[2], up(0.7, 1), 0.9 + big, tone, q() * TAU); else if (w < 0.9) put('crust', p[0], p[1] - 0.02 * l.H, p[2], up(0.6, 1), 0.4 + 0.5 * big, tone + i, q() * TAU, 0.02); else put('tube', p[0], p[1], p[2], up(0.35, 1), 0.5 + 0.6 * big, tone, q() * TAU);
    }
    for (let i = 0, n = Math.round(1 + l.w * 0.8); i < n; i++) { const p = onLedge(l, -0.8 + 1.6 * q(), 0.2 + 0.55 * q()), k = pick(T, q()); if (k === 'tier') continue; put(k, p[0], p[1], p[2], up(k === 'fan' || k === 'whip' ? 0.35 : 0.12, 1), (k === 'crust' ? 0.5 : k === 'head' ? 0.35 : 0.65) + 0.6 * q() * q(), tone + (i % 3), k === 'fan' ? yaw + (q() - 0.5) * 1.4 : q() * TAU, 0.05); }   // the top
    for (let i = 0, n = (d < 32 ? 7 : d < 60 ? 5 : 2) + ((q() * 4) | 0); i < n; i++) {   // plates under one end, scattered as they took hold: small at the outside, never in a row
      const g = Math.sqrt(q()), t = q() * TAU, u = side * (0.62 + 0.25 * q()) * l.w + Math.cos(t) * g * 2.1, o = l.D * 0.35 + 1.1 + Math.sin(t) * g * 1.5, x = l.x + l.tx * u + l.ox * o, z = l.z + l.tz * u + l.oz * o; F.spot(x, z, b); if (b.k < 0.3) continue; const s = (1.5 - 0.85 * g) * (0.7 + 0.5 * q()); put('tier', b.x - b.nx * 0.22 * s, b.y, b.z - b.nz * 0.22 * s, lean(b, 0.94), s, tone + 2 + (q() < 0.3 ? 1 : 0), face(b) + (q() - 0.5) * 1.1, 0.1, 0.75 + 0.5 * q()); }
    for (let i = 0, n = Math.round(l.w * (l.cave ? 1.7 : 0.8)); i < n; i++) {   // under it: cups and crusts on the roof, a fan or two hung head down
      const u = -0.7 + 1.4 * q(), v = 0.3 + 0.5 * q(), p = onLedge(l, u, v), y = l.y - (0.15 + (l.cave ? 0.2 * u * u : 0.02)) * l.H, w = q(); if (w < 0.72) put('cups', p[0], y, p[2], up(0.3, -1), 0.28 + 0.24 * q(), tone + (i & 1), q() * TAU, 0.02); else if (l.cave && w < 0.86) put('fan', p[0], y, p[2], up(0.9, -0.8), 0.6 + 0.5 * q(), tone, yaw + (q() - 0.5)); else put('crust', p[0], y, p[2], up(0.2, -1), 0.4 + 0.3 * q(), tone + i, q() * TAU); }
  }
  return out;
}

export function installWallGrowth(ctx = {}) {
  const { scene = null, camera = null, world = null, clear = null } = ctx; if (!scene || !camera || !world || typeof world.groundAt !== 'function') return { update() {}, hide() {}, dispose() {}, stats: {} };
  const ground = (x, z) => world.groundAt(x, z), under = { reach: WALL.reach, k: 1 };
  return nearField(ctx, { ...WALL, name: 'coral-wall', geos, matOf: materialOf, plan: (ix, iz) => wallPlan(ground, ix, iz, clear), state: (p) => (p.y < 0.2 && !GARDEN.indoors() && ground(p.x, p.z) < -14 ? under : null) });
}

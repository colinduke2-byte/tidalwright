// Shearwater Isle (the far coral chain, regions/coral/; Phase 12 task 1.2, its land reshaped 22 Dec 2026): a small high island, an old
// volcano worn to its bones, about 0.5 km across, its summit at the record's `top`. A horseshoe of ridges stands round one deep valley that opens
// to the lee: the main peak to windward, a horn on one arm, a shoulder on the other, and spurs that run down to cliffed headlands with bays
// between them. Basalt sea cliffs on the windward side, where the seabird colony nests on the cliff top (anchors.colony); a sand bay
// with a fringing reef flat in the lee, black boulder coves, wave-cut benches with tide pools. The freshwater spring is a still pool
// on a level terrace in the valley (anchors.spring); its stream comes out of a cleft in the head wall and runs to the sand bay, and a
// path climbs from that bay past the spring to the summit, with a branch to the bird cliff. places() dresses where it goes: basalt columns as a
// gate at the landing, a wall behind the spring with its falls, a crown on the summit and seats at the bird cliff.
//
// The islands/ contract: shape(I), build(I, ctx) (a generator), buildFar(I, ctx). Global kits only (shore.js, islands/common.js,
// ground-paint.js): no home-bound module.
//
// The island record: { id, name, kind: 'highisle', x, z, r, seed, wind?, top?, spring?, colony?, floor? }. wind is the bearing the
// prevailing wind blows FROM (atlas CLIMATE.prevailingDir; default WIND in plan.js); top the summit height (default 0.26 r); spring
// and colony the bearings to them (plan.js highPlan); floor the sea floor the slopes level out on (default -70; layout.js gives
// the shelf, -34). The shape is null past 1.6 r.
import * as THREE from 'three';
import { TAU, N, sm, mix, ridged, profile, edgeBlend, angDiff } from '../../../islands/common.js';
import * as S from '../../../shore.js';
import { makeGroundPainter } from '../../../ground-paint.js';
import { cliffFaces } from '../../../cliff-kit.js';
import { highPlan } from './plan.js';
import { shiftOf } from '../../../places.js';
const { x: OX, z: OZ } = shiftOf('coral-shearwater');   // the ground's noise is read in the metres the island was made in

export { highPlan as plan } from './plan.js';

const slopeLee = profile([[0, -1.4], [10, -5], [40, -14], [100, -30], [220, -52]]);
const slopeWind = profile([[0, -1.4], [6, -9], [30, -24], [90, -42], [220, -62]]);

// The land's plan, in the island's own frame: u toward the wind, v at a right angle to it (bearing wind + 90 degrees), both in units of the
// mean coast radius. An old volcano worn down to its bones: a horseshoe of ridges round one deep valley that opens to the lee, the
// main peak on its windward side, a horn on the south arm and a shoulder on the north one, and spurs of different lengths running down
// to headlands. Crest heights c are shares of the summit's height.
const NODES = {
  peak: [0.15, 0.1, 1], col: [0.0, 0.3, 0.7], horn: [-0.22, 0.43, 0.84], hornSpur: [-0.52, 0.58, 0.4], hornHead: [-0.74, 0.84, 0.15],
  saddle: [0.0, -0.2, 0.76], shoulder: [-0.1, -0.47, 0.68], shoulderSpur: [-0.2, -0.68, 0.36], shoulderHead: [-0.34, -0.95, 0.13],
  windSpur: [0.6, 0.02, 0.4], windHead: [0.86, 0.0, 0.26], eastSpur: [0.44, 0.5, 0.3], eastHead: [0.66, 0.74, 0.17], northSpur: [0.4, -0.5, 0.33], northHead: [0.62, -0.8, 0.17],
};
const RIDGES = [['peak', 'col'], ['col', 'horn'], ['horn', 'hornSpur'], ['hornSpur', 'hornHead'], ['peak', 'saddle'], ['saddle', 'shoulder'], ['shoulder', 'shoulderSpur'],
  ['shoulderSpur', 'shoulderHead'], ['peak', 'windSpur'], ['windSpur', 'windHead'], ['col', 'eastSpur'], ['eastSpur', 'eastHead'], ['saddle', 'northSpur'], ['northSpur', 'northHead']];
// The coast by bearing from the wind (rad): dr moves the shore out (a headland) or in (a bay) by a share of its radius; cliff (m) raises
// it there; notch breaks the windward cliffs; sand and cobble lay a beach of pale sand or of black boulders at a bay's head; bench (m)
// cuts a rock platform, dry at mid tide, along a cliff's foot. The rest is low dark rock.
const COAST = [
  { a: 2.3, w: 0.2, dr: 0.2, cliff: 11 }, { a: -1.91, w: 0.17, dr: 0.17, cliff: 14 }, { a: 0.84, w: 0.18, dr: 0.12, cliff: 9 }, { a: -0.91, w: 0.15, dr: 0.13, cliff: 8 },
  { a: 'mouth', w: 0.25, dr: -0.2, sand: 1 }, { a: 1.55, w: 0.25, dr: -0.2, cliff: -16, sand: 0.75 }, { a: -1.42, w: 0.2, dr: -0.21, cliff: -18, cobble: 1 },
  { a: 0.42, w: 0.09, dr: -0.07, notch: 1, cobble: 1 }, { a: 1.12, w: 0.13, dr: 0, bench: 18 }, { a: -0.55, w: 0.12, dr: 0, bench: 14 },
];
const NT = 720, TAUN = NT / TAU;
const SEA = { sand: '#e8d6ac', basalt: '#4c4844', basalt2: '#625c55', cobble: '#3c3a39', moss: '#5c7a3c', wetRock: '#3a3d38', path: '#9a7f58', path2: '#b89c70', lush: '#3f8a44' };

export function shape(I) {
  const PL = highPlan(I), Rmax = I.r * 1.6, { P, sd, Rc0 } = PL, floor = I.floor ?? -70, W = PL.W, cW = Math.cos(W), sW = Math.sin(W);
  const uv = (u, v) => [I.x + (u * sW + v * cW) * Rc0, I.z + (u * cW - v * sW) * Rc0];   // the plan's frame -> the world
  const SP = PL.spring, mouth = SP.th + 0.06;
  // ---- the coast, once, in a table by bearing: [radius, cliff height, flat width, sand, cobble, bench, the radius without its small teeth] ----
  const TB = new Float32Array((NT + 1) * 7);
  for (let i = 0; i <= NT; i++) {
    const th = i / TAUN, c = Math.cos(th), s = Math.sin(th), ww = PL.windward(th), pin = 1 - Math.exp(-((angDiff(th, PL.colony.th) / 0.17) ** 2));   // the colony's cliff keeps its place
    const teeth = 0.026 * N(c * 13 - 4, s * 13 + sd) + 0.012 * N(c * 31, s * 31 + sd);
    let dr = 0.028 * N(c * 6 + sd, s * 6 + 3), cl = ww * ww * (24 + 15 * N(c * 5 + 7, s * 5 - sd)), sand = 0, cob = 0, bench = 0, notch = 0;
    for (const K of COAST) {
      const e = angDiff(th, K.a === 'mouth' ? mouth : W + K.a) / K.w, g = Math.exp(-e * e);
      dr += K.dr * g; if (K.cliff) cl += K.cliff * g; if (K.sand) sand = Math.max(sand, K.sand * sm(0.25, 0.7, g)); if (K.cobble) cob = Math.max(cob, K.cobble * sm(0.3, 0.7, g));
      if (K.bench) bench = Math.max(bench, K.bench * sm(0.2, 0.65, g)); if (K.notch) notch = Math.max(notch, g);
    }
    cl = Math.max(0, cl * (1 - 0.8 * notch) - 2);
    TB[i * 7] = PL.coastR(th) * (1 + (dr + teeth) * pin); TB[i * 7 + 6] = PL.coastR(th) * (1 + dr * pin); TB[i * 7 + 1] = cl; TB[i * 7 + 2] = mix(0.22 * I.r, 8, Math.pow(ww, 1.2)); TB[i * 7 + 3] = sand; TB[i * 7 + 4] = cob; TB[i * 7 + 5] = bench * pin;
  }
  const tb = (th, k) => { let q = th * TAUN; if (q < 0) q += NT; const i = q | 0, f = q - i, o = i * 7 + k; return TB[o] + (TB[o + 7 < TB.length ? o + 7 : o] - TB[o]) * f; };
  const coastR = (th) => tb(((th % TAU) + TAU) % TAU, 0);
  // ---- the ridges, flat numbers for the inner loop ----
  const SG = RIDGES.map(([a, b]) => { const A = NODES[a], B = NODES[b], dx = B[0] - A[0], dz = B[1] - A[1]; return [A[0], A[1], dx, dz, 1 / (dx * dx + dz * dz), A[2], B[2] - A[2]]; });
  const nS = SG.length, SA = Float64Array.from(SG.flat());
  function ridgeAt(u, v) {   // 0..1: the highest ridge's flank here (sharp crests, hollow flanks, a stream line where two flanks meet)
    let best = 0, second = 0;
    for (let i = 0, o = 0; i < nS; i++, o += 7) {
      const px = u - SA[o], pz = v - SA[o + 1], dx = SA[o + 2], dz = SA[o + 3]; let t = (px * dx + pz * dz) * SA[o + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - dx * t, ez = pz - dz * t, c = SA[o + 5] + SA[o + 6] * t, d = Math.sqrt(ex * ex + ez * ez) / (0.13 + 0.2 * c), q = c / (1 + 1.15 * d * d / (d + 0.22));
      if (q > best) { second = best; best = q; } else if (q > second) second = q;
    }
    const k = 0.05, h = k - (best - second); return h > 0 ? best + h * h / (4 * k) : best;
  }
  // ---- the stream: from a cleft in the head wall down through the spring's terrace to the bay; the path: from the bay up past the spring
  // and along the north arm to the summit, and from under the summit down the windward spur to the bird cliff ----
  const [spu, spv] = [Math.cos(angDiff(SP.th, W)), Math.sin(angDiff(SP.th, W))], spr = Math.hypot(SP.x - I.x, SP.z - I.z) / Rc0, su = spu * spr, sv = spv * spr;
  const mR = coastR(mouth) / Rc0, mu = Math.cos(mouth - W), mv = Math.sin(mouth - W);
  const nx = -mv, nz = mu, cr = Math.cos(PL.colony.th - W), cs = Math.sin(PL.colony.th - W);   // across the valley, toward the shoulder's side
  const side = nx * (NODES.shoulder[0] - su) + nz * (NODES.shoulder[1] - sv) > 0 ? 1 : -1, off = (u, v, d) => [u + nx * side * d, v + nz * side * d];
  const bend = (t, d) => off(mix(su, mu * mR, t), mix(sv, mv * mR, t), d);   // a point down the valley, d to the path's side of its middle
  const stream = spline([[-0.05, 0.03], [-0.16, -0.02], [-0.27, -0.08], [su + 0.1, sv + 0.05], [su, sv], bend(0.2, -0.035), bend(0.42, -0.075), bend(0.68, -0.025), bend(0.98, -0.045)].map(([u, v]) => uv(u, v)), 4);
  const way = [off(mu * (mR - 0.035), mv * (mR - 0.035), 0.075), off(mix(su, mu * mR, 0.7), mix(sv, mv * mR, 0.7), 0.1), off(mix(su, mu * mR, 0.35), mix(sv, mv * mR, 0.35), 0.06), off(su - 0.015, sv, 0.036),
    [-0.35, -0.38], [-0.27, -0.5], [-0.19, -0.5], [-0.1, -0.46], [-0.05, -0.33], [0.01, -0.19], [0.05, -0.09], [0.11, -0.03], [0.2, 0.0], [0.15, 0.1]];
  const wayC = [[0.05, -0.09], [0.13, -0.14], [0.22, -0.13], [0.3, -0.07], [0.35, 0.03], [0.42, 0.1], [0.5, 0.09], [0.6, 0.03], [0.72, 0.01], [cr * 0.84, cs * 0.84]];
  const VS = { k: 1 }, shelf = (h) => (h < floor + 6 ? floor + 6 * Math.exp((h - floor) / 6 - 1) : h);   // the slopes level out on the floor
  // which 8 m squares the stream or the path runs near: everywhere else height() skips both
  const GC = 8, gn = Math.ceil(Rc0 * 2.9 / GC), g0x = I.x - gn * GC / 2, g0z = I.z - gn * GC / 2, near = new Uint8Array(gn * gn), span = [0, 1, 2].map(() => new Int16Array(gn * gn * 2));   // span: the part of the line that comes by the square
  const flag = (pts, k) => pts.forEach(([x, z], n) => { const i = ((x - g0x) / GC) | 0, j = ((z - g0z) / GC) | 0, bit = 1 << k, sp = span[k]; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const c = (j + b) * gn + i + a; if (!(near[c] & bit)) { near[c] |= bit; sp[c * 2] = n; } sp[c * 2 + 1] = n; } });
  const cellAt = (x, z) => Math.floor((z - g0z) / GC) * gn + Math.floor((x - g0x) / GC);
  const nearAt = (x, z) => { const i = Math.floor((x - g0x) / GC), j = Math.floor((z - g0z) / GC); return i < 0 || j < 0 || i >= gn || j >= gn ? 0 : near[j * gn + i]; };
  const hit = [0, 0];   // distance to a line and how far along it (in points)
  const lineAt = (L, x, z, k) => { const c = cellAt(x, z) * 2; let bd = 1e9, bk = 0; for (let i = Math.max(0, span[k][c] - 1), e = Math.min(L.length - 1, span[k][c + 1] + 1); i < e; i++) { const ax = L[i][0], az = L[i][1], dx = L[i + 1][0] - ax, dz = L[i + 1][1] - az, px = x - ax, pz = z - az; let t = (px * dx + pz * dz) / (dx * dx + dz * dz); t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = px - dx * t, ez = pz - dz * t, d = ex * ex + ez * ez; if (d < bd) { bd = d; bk = i + t; } } hit[0] = Math.sqrt(bd); hit[1] = bk; return hit; };
  const bed = [];   // the stream's bed, point by point, falling all the way (filled once the ridges are scaled)
  function raw(x, z) {
    const dx = x - I.x, dz = z - I.z, d = Math.sqrt(dx * dx + dz * dz) + 1e-6; let th = Math.atan2(dx, dz); if (th < 0) th += TAU;
    let q = th * TAUN, i = q | 0; if (i >= NT) i = NT - 1; q -= i; const o = i * 7, Rc = TB[o] + (TB[o + 7] - TB[o]) * q, s = Rc - d;
    if (s > 0) {
      const cl = TB[o + 1] + (TB[o + 8] - TB[o + 1]) * q, bn = TB[o + 5] + (TB[o + 12] - TB[o + 5]) * q, si = s - bn;   // si: metres in from the cliff's foot
      const bench = bn > 0.5 ? mix(-0.5, 0.55 + 0.18 * N((x - OX) * 0.16, (z - OZ) * 0.16), sm(0, 4, s)) : -0.5;
      if (si <= 0) return bench;
      const w1 = N(dx * 0.011 + sd, dz * 0.011 - 1), w2 = N(dx * 0.011 - 6, dz * 0.011 + sd), u = (dx * sW + dz * cW) / Rc0 + 0.055 * w1, v = (dx * cW - dz * sW) / Rc0 + 0.055 * w2;
      const sand = TB[o + 3] + (TB[o + 10] - TB[o + 3]) * q, sg = Math.min(si * 2, TB[o + 6] + (TB[o + 13] - TB[o + 6]) * q - d - bn - 12 * sand);   // a sand bay's strand lies nearly level before the ground rises
      const R = ridgeAt(u, v), e = sm(-0.02, 0.3, sg / Rc), e2 = sm(0.04, 0.22, si / Rc);
      let h = -0.5 + VS.k * P * (R - 0.05) * e + 2.5 * sm(-4 * sand, 17 + 9 * sand, si) * (1 - e) + cl * sm(0, 9, si) * (1 - sm(0.1, 0.5, sg / Rc));
      h += (10 * (ridged((x - OX) * 0.021 + sd, (z - OZ) * 0.021 - 2) - 0.45) * R * 1.6 + 2.2 * N((x - OX) * 0.055, (z - OZ) * 0.055)) * e2;   // gullies down the flanks, broken ground
      if (nearAt(x, z) & 1) {   // the stream's bed: a deep cleft in the head wall, a shallow bed below the spring
        const L = lineAt(stream, x, z, 0), up = 1 - sm(0.3, 0.52, L[1] / stream.length), w = 3 + 4 * up;
        if (L[0] < w * 2.4) { const k = Math.min(bed.length - 2, L[1] | 0), y = mix(bed[k], bed[k + 1], L[1] - k); if (h > y) h = mix(h, y, sm(w * 2.4, w * 0.3, L[0])); }
      }
      return h > bench ? h : bench;
    }
    const out = -s, flat = TB[o + 2] + (TB[o + 9] - TB[o + 2]) * q;   // metres out from the coast; the fringing flat
    if (out < flat) return mix(-0.5, -1.4, sm(0, 12, out)) + 0.2 * N((x - OX) * 0.08, (z - OZ) * 0.08);
    const e = out - flat;
    return shelf(mix(slopeLee(e), slopeWind(e), PL.windward(th)) + 0.8 * N((x - OX) * 0.03, (z - OZ) * 0.03) * sm(4, 30, e));
  }
  const top = { x: I.x, z: I.z, y: -1e9 };
  for (let pass = 0; pass < 2; pass++) { // the summit at the record's top (the layout's word, and the charts'): scale the ridges to it
    const st = Rc0 / 24; top.y = -1e9;
    const n = pass ? 3 : 14, cx = pass ? top.x : I.x, cz = pass ? top.z : I.z;   // the ridges' crests are all within 0.6 of the radius
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const x = cx + i * st, z = cz + j * st, h = raw(x, z); if (h > top.y) { top.y = h; top.x = x; top.z = z; } }
    for (let r = st / 2; r > 0.8; r /= 2) for (let a = 0; a < 8; a++) { const x = top.x + Math.sin(a * TAU / 8) * r, z = top.z + Math.cos(a * TAU / 8) * r, h = raw(x, z); if (h > top.y) { top.y = h; top.x = x; top.z = z; } }
    if (!pass) VS.k *= (P - 0.5) / (top.y + 0.5);
  }
  { let lo = 1e9; const y0 = stream.map(([x, z], i) => { const up = 1 - sm(0.3, 0.52, i / stream.length); return raw(x, z) - 1.1 - 7 * up; });
    for (const y of y0) { lo = Math.min(lo, Math.max(y, -0.6)); bed.push(lo); }
    for (let it = 0; it < 6; it++) for (let i = 1; i + 1 < bed.length; i++) bed[i] = (bed[i - 1] + 2 * bed[i] + bed[i + 1]) / 4;
    flag(stream, 0); }
  // the spring: a level terrace in the valley with a shallow dip for the pool
  const hs = raw(SP.x, SP.z);
  // the path: a bench trodden and cut into the ground, its own height an even grade over the bumps
  const paths = [way, wayC].map((c, k) => { const L = c.map(([u, v]) => uv(u, v)); if (k === 0) L[L.length - 1] = [top.x, top.z]; return spline(L, 3); });
  const yOf = paths.map((L) => { let y = L.map(([x, z]) => raw(x, z)); for (let it = 0; it < 50; it++) y = y.map((h, i) => (i === 0 || i === y.length - 1 ? h : (y[i - 1] + 2 * h + y[i + 1]) / 4)); return y; });
  { const L = (flag(paths[0], 1), lineAt(paths[0], ...paths[1][0], 1)), i = L[1] | 0, y = yOf[0][i], Y = yOf[1]; for (let k = 0; k < 14 && k < Y.length; k++) Y[k] = mix(y, Y[k], sm(0, 14, k)); }   // the way to the bird cliff leaves the first path under the summit
  flag(paths[1], 2);
  const onPath = (x, z) => { const f = nearAt(x, z); let d = 1e9; if (f & 2) d = lineAt(paths[0], x, z, 1)[0]; if (f & 4) d = Math.min(d, lineAt(paths[1], x, z, 2)[0]); return d; };
  const onStream = (x, z) => (nearAt(x, z) & 1 ? lineAt(stream, x, z, 0)[0] : 1e9);
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z, d2 = dx * dx + dz * dz; if (d2 > Rmax * Rmax) return null;
    let h = raw(x, z);
    const f = nearAt(x, z);
    if (f > 1) for (let k = 0; k < 2; k++) if (f & (2 << k)) { const L = lineAt(paths[k], x, z, k + 1); if (L[0] < 5) { const i = Math.min(yOf[k].length - 2, L[1] | 0), y = mix(yOf[k][i], yOf[k][i + 1], L[1] - i); h = mix(h, y, sm(5, 1.5, L[0])); } }
    const ds = Math.hypot(x - SP.x, z - SP.z);
    if (ds < 10) { h = mix(h, hs, 1 - sm(5, 10, ds)); h -= 0.5 * (1 - sm(1.5, 3.4, ds)); }
    return d2 > I.r * I.r * 1.5 ? edgeBlend(h, Math.sqrt(d2), I.r, floor) : h;
  }
  const base = makeGroundPainter({ at: { x: OX, z: OZ }, sand: SEA.sand, sandHi: '#f2e4c2', wet: '#bfa57c', shallow: '#e0cfa6', reef: '#cdb88f', deep: '#8f8c7a',
    rock: '#6f6a62', rockDark: '#57534d', beach: 10, beachMax: 2.4, grass: '#6fae5a', grassDark: '#4a8c48', grassLight: '#93c56e', rockSlope: 0.7 });
  const Q = Object.fromEntries(Object.entries(SEA).map(([k, c]) => [k, S.C(c)])), tc = S.C('#000');
  function color(x, z, h, ny, out) {
    base(x, z, h, ny, out);
    if (h < -4) return out;
    const dx = x - I.x, dz = z - I.z; let th = Math.atan2(dx, dz); if (th < 0) th += TAU;
    const n1 = N((x - OX) * 0.4, (z - OZ) * 0.4);
    if (h < 4.5) {   // the shore: sand only at the heads of the lee bays, black boulders in the others, dark rock along the rest
      const sand = tb(th, 3), cob = tb(th, 4), k = (1 - sand) * sm(4.2, 2.2, h + 0.7 * n1) * sm(-1.1, -0.3, h + 0.2 * n1);
      if (k > 0) { tc.copy(Q.basalt).lerp(Q.basalt2, 0.5 + 0.5 * N((x - OX) * 0.16 + 3, (z - OZ) * 0.16)).lerp(Q.cobble, cob * 0.8); if (h > 0.5) tc.multiplyScalar(1 + 0.12 * n1); out.lerp(tc, k * (h < 0 ? 0.88 : 0.94)); }
    }
    if (h > 1) {
      const f = nearAt(x, z);
      if (f & 1) {   // the stream: a wet dark bed between mossy banks, the valley floor greener round it
        const d = lineAt(stream, x, z, 0)[0];
        if (ny > 0.75) out.lerp(Q.lush, 0.35 * sm(14, 4, d));
        out.lerp(Q.moss, 0.7 * sm(4.6, 2.6, d + 0.6 * n1)); out.lerp(Q.wetRock, 0.85 * sm(2.1, 1.0, d + 0.4 * n1));
      }
      if (f > 1) { const d = onPath(x, z); if (d < 2.4) out.lerp(tc.copy(Q.path).lerp(Q.path2, 0.5 + 0.5 * n1), 0.88 * sm(1.7, 0.9, d + 0.25 * n1)); }
    }
    return out;
  }
  return { height, color, plan: { ...PL, coastR }, spring: { x: SP.x, y: hs, z: SP.z }, summit: { x: top.x, z: top.z }, stream, paths, onPath, onStream,
    shore: (x, z) => { const th = Math.atan2(x - I.x, z - I.z), t = th < 0 ? th + TAU : th; return { cliff: tb(t, 1), sand: tb(t, 3), cobble: tb(t, 4), bench: tb(t, 5) }; },
    fur: { kind: 'jungle', count: Math.round(I.r * 0.8) } };
}
/** A smooth line through the points (Catmull-Rom), a point about every `step` m. */
function spline(P, step) {
  const out = [];
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)], n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3); out.push([f(0), f(1)]); }
  }
  out.push(P[P.length - 1].slice()); return out;
}

const BASALT = ['#6a645d', '#5b5650', '#777068', '#4f4b46'];   // the cliffs' lava flows, bed by bed
/**
 * The sea cliffs' rock: cliff-kit.js faces along the cliffs' foot, in short pieces (each merges and smooths in one step), joined into one mesh.
 * The flows are painted into the vertices and the mesh is drawn in the shore kit's plain material, so the island brings no program of its own.
 */
function* basaltCliffs(K, shp) {
  const { H, pace, I } = K, co = shp.plan.colony, { lines } = yield* S.traceLines(H, I, shp.plan.Rc0 * 1.4, 3, pace, 1.5), pieces = [];
  for (const L of lines) {   // cut where no cliff stands, and every 380 m or so (the next piece starts a little back, so the tapered ends overlap)
    const P = L.pts, n = P.length / 2; let run = [];
    const end = () => { if (run.length > 10) pieces.push({ pts: Float32Array.from(run), closed: false }); run = []; };
    let len = 0; for (let i = 0; i < n; i++) { const x = P[i * 2], z = P[i * 2 + 1]; if (shp.shore(x, z).cliff < 4.5) { end(); len = 0; continue; } run.push(x, z); if (i) len += Math.hypot(x - P[i * 2 - 2], z - P[i * 2 - 1]); if (len > 380) { const tail = run.slice(-14); end(); run.push(...tail); len = 0; } }
    end();
  }
  const pos = [], nor = [], col = [], tc = new THREE.Color(), B = BASALT.map(S.C), foot = S.C('#383532'), white = S.C('#e6e3d8'), turf = S.C('#6f9a52');
  for (const piece of pieces) {
    const m = yield* cliffFaces([piece], H, { pace, minTop: 5, steep: 0.55, maxRun: 17, maxTop: 40, ds: 3.2, rows: 9, jag: 1.3, ledge: 0.7, minRun: 5, gap: 2, taper: 4, apron: 1.2, seed: 31, soft: 0.45 });
    if (!m) continue;
    const p = m.geometry.attributes.position.array, q = m.geometry.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) {
      if (p[i + 1] < 6) {   // on a bench the wall stands at its back: the foot does not lean out over the platform
        const bn = shp.shore(p[i], p[i + 2]).bench; if (bn > 1) { const ex = I.x - p[i], ez = I.z - p[i + 2], k = Math.min(1, bn / 8) * 2.4 * (1 - sm(1, 6, p[i + 1])) / Math.hypot(ex, ez); p[i] += ex * k; p[i + 2] += ez * k; }
      }
      const x = p[i], z = p[i + 2], dx = I.x - x, dz = I.z - z, l = Math.hypot(dx, dz), back = H(x + dx / l * 4, z + dz / l * 4) ?? 99;
      if (p[i + 1] > 5 && p[i + 1] > back + 0.3) p[i + 1] = Math.max(4, back + 0.15);   // no tooth of the lip stands up over the turf behind it
      const y = p[i + 1], bed = (y + 1.6 * N((x - OX) * 0.02, (z - OZ) * 0.02) + 40) / 3.6, k = Math.floor(bed), f = bed - k;
      tc.copy(B[((k * 7) % 4 + 4) % 4]).lerp(B[(((k + 1) * 7) % 4 + 4) % 4], sm(0.75, 1, f)).multiplyScalar(0.95 + 0.14 * N((x - OX) * 0.13, (z - OZ) * 0.13 + y * 0.08));
      tc.lerp(foot, sm(2.4, 0.4, y));
      const near = sm(60, 25, Math.hypot(x - co.x, z - co.z)); if (near > 0) tc.lerp(white, near * 0.8 * sm(5, 12, y) * sm(0.1, 0.45, N((x - OX) * 0.3 + (z - OZ) * 0.3, y * 0.05)));   // the birds' streaks under the colony
      tc.lerp(turf, 0.92 * sm(-1.7, -0.5, y - back + 0.5 * N((x - OX) * 0.2, (z - OZ) * 0.2)) * sm(6, 8, y));   // the turf hangs over the lip
      col.push(tc.r, tc.g, tc.b);
      if (!(i % 600) && pace.due()) { yield; pace.resume(); }
    }
    for (const v of p) pos.push(v); for (const v of q) nor.push(v);
    m.geometry.dispose(); yield 'cliffs';
  }
  if (!pos.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, S.mats().solid2); m.name = 'shearwater-cliffs'; m.castShadow = m.receiveShadow = true; m.updateMatrix(); m.matrixAutoUpdate = false; K.group.add(m);
  return lines;
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height, PL = shp.plan;
  yield 'shape';
  const K = yield* S.beginIsland(I, shp, ctx, { extent: PL.Rc0 * 1.4, cell: 2.5 });
  const { sc, rng, obstacles } = K, rockCols = ['#5f5a53', '#6d675f', '#4f4b46', '#7a7369'].map(S.C);
  const rockC = () => rockCols[(rng() * 4) | 0].clone().multiplyScalar(0.9 + rng() * 0.2);
  const offWay = (x, z, r = 0) => shp.onPath(x, z) > 1.7 + r && shp.onStream(x, z) > 2.2 + r;   // the path and the stream's bed keep clear
  K.floraClear = (x, z, r) => !offWay(x, z, r * 0.8) || Math.hypot(x - shp.summit.x, z - shp.summit.z) < 17 + r || near(x, z, 5.2 + r * 0.5);   // nor do the plants stand on the summit's crown or over the spring
  const sw = yield* S.swashMesh(K.lines, H, { pace: K.pace }); if (sw) K.group.add(sw);
  yield 'swash';
  const foot = (yield* basaltCliffs(K, shp)) || [];
  // the shore: black rock and boulders along the coast, none on the path's landing; pools on the wave-cut benches only (below)
  yield* S.dressShore(sc, K.lines, { at: [OX, OZ], pace: K.pace, rng, H, obstacles, anchors: K.anchors, rocks: 0.8, rockK: 0.3, rockBias: 0.2, rockSize: 1.1, coconuts: true, wrack: 0.7, pools: 0,
    rockCols: ['#5f5a53', '#6d675f', '#4f4b46', '#7a7369'], seed: 29, skip: (x, z) => shp.onPath(x, z) < 9 || (shp.shore(x, z).sand > 0.6 && rng() < 0.75) });
  yield 'shore';
  // boulders: fallen blocks at the cliffs' feet (big ones low, smaller against the wall) and the black boulder beaches in the coves
  for (const L of foot) for (let i = 0; i < L.pts.length; i += 2) {
    if (K.pace.due()) { yield; K.pace.resume(); }
    const x = L.pts[i], z = L.pts[i + 1], q = shp.shore(x, z), d = Math.hypot(x - I.x, z - I.z), ux = (x - I.x) / d, uz = (z - I.z) / d;
    const put = (out, s, key) => { const px = x + ux * out + (rng() - 0.5) * 3, pz = z + uz * out + (rng() - 0.5) * 3, y = H(px, pz); if (y < -1.3 || !offWay(px, pz, s)) return; sc.addOn(H, key, px, pz, { ry: rng() * TAU, s, sx: 0.9 + rng() * 0.5, sy: 0.7 + rng() * 0.4, c: rockC(), sink: 0.28 }); if (s > 0.65) obstacles.push({ x: px, z: pz, r: s * 0.95 }); };
    if (q.cliff > 7 && N((x - OX) * 0.035 + 5, (z - OZ) * 0.035) > 0.02 && rng() < 0.34) { put(1.5 + rng() * 3.5, 1.1 + Math.pow(rng(), 2) * 2.2, rng() < 0.6 ? 'rockC' : 'rockA'); if (rng() < 0.6) put(0.5 + rng() * 2, 0.5 + rng() * 0.5, 'rockB'); }
    else if (q.cobble > 0.35 && rng() < 0.6) for (let k = 0; k < 4; k++) put(-3.5 + rng() * 7.5, 0.4 + Math.pow(rng(), 2) * 1.2, rng() < 0.75 ? 'rockB' : 'rockA');
  }
  yield 'boulders';
  { // the wave-cut benches: a few tide pools where the rock lies level, slabs along the lip
    let made = 0;
    for (const L of K.lines) for (let i = 0; i + 1 < L.pts.length && made < 6; i += 2) {
      const x = L.pts[i], z = L.pts[i + 1], q = shp.shore(x, z); if (q.bench < 8) continue;
      const d = Math.hypot(x - I.x, z - I.z), px = x - (x - I.x) / d * q.bench * 0.45, pz = z - (z - I.z) / d * q.bench * 0.45;
      if (K.anchors.tidePools.some((p) => Math.hypot(p.x - px, p.z - pz) < 13)) continue;
      const r = 0.9 + rng() * 0.8, st = S.flattestSite(H, px, pz, r); if (st.range > 0.4) continue;
      S.tidePool(sc, rng, st.x, st.y, st.z, r, rockCols, H); K.anchors.tidePools.push({ x: st.x, y: st.y, z: st.z, r: 1.2 }); made++;
    }
  }
  yield 'benches';
  const ext = PL.Rc0 * 1.3, box = { x0: I.x - ext, x1: I.x + ext, z0: I.z - ext, z1: I.z + ext };
  const lee = (x, z) => 1 - PL.windward(Math.atan2(x - I.x, z - I.z));
  const near = (x, z, r) => Math.hypot(x - shp.spring.x, z - shp.spring.z) < r;
  // the stream's valley: how far (0..1) a place lies in the wet floor round the stream and the spring
  const mid = shp.stream[Math.floor(shp.stream.length * 0.6)], wet = (x, z) => sm(150, 40, Math.min(Math.hypot(x - shp.spring.x, z - shp.spring.z), Math.hypot(x - mid[0], z - mid[1])));
  // palms behind the bays, windswept trees up the slopes, a green tangle in the valley, tussock on the bare tops
  yield* S.scatterLand(sc, rng, box, 60, 5000, H, (x, z, h) => {
    if (h < 0.9 || h > 18 || S.slopeAt(H, x, z) > 0.5 || !offWay(x, z, 0.8)) return null;
    obstacles.push({ x, z, r: 0.45 }); return { key: 'palm' + ((rng() * 4) | 0), ry: rng() * TAU, s: 0.8 + rng() * 0.4, dy: -0.1 };
  }, undefined, { bias: (x, z) => 0.03 + 0.12 * lee(x, z) + 0.85 * shp.shore(x, z).sand, clump: 0.4, clumpR: 26 });
  yield 'palms';
  yield* S.scatterLand(sc, rng, box, 150, 9000, H, (x, z, h) => {
    if (h < 5 || S.slopeAt(H, x, z) > 0.75 || near(x, z, 9) || !offWay(x, z, 1)) return null;
    obstacles.push({ x, z, r: 0.6 }); return { key: 'windtree', ry: PL.W + Math.PI + (rng() - 0.5) * 0.6, s: 0.8 + rng() * 0.5 };
  }, undefined, { bias: (x, z) => 0.3 + 0.7 * wet(x, z), clump: 0.5, clumpR: 30, under: false });   // (the ferns and shrubs below are their undergrowth)
  yield* S.scatterLand(sc, rng, box, 76, 6000, H, (x, z, h) => (h < 3 || S.slopeAt(H, x, z) > 0.8 || near(x, z, 6) || !offWay(x, z, 0.7) ? null : { key: rng() < 0.5 ? 'shrubA' : 'shrubB', ry: rng() * TAU, s: 0.7 + rng() * 0.6 }), undefined, { bias: (x, z) => 0.3 + 0.7 * wet(x, z) });
  yield* S.scatterLand(sc, rng, box, 190, 7000, H, (x, z, h) => (h < 4 || S.slopeAt(H, x, z) > 0.9 || !offWay(x, z, 0.2) ? null : { key: 'fern', ry: rng() * TAU, s: 0.8 + rng() * 0.6 }), undefined, { bias: (x, z) => 0.12 + 0.88 * wet(x, z) });
  yield* S.scatterLand(sc, rng, box, 80, 4000, H, (x, z, h) => (h < PL.P * 0.5 || !offWay(x, z) ? null : { key: 'tussock', ry: rng() * TAU, s: 0.6 + rng() * 0.5 }));
  // the steep ground's rock: crags bedded in the head wall and along the crests, in broken lines, and scree below them
  // (placed by hand: Scatter.addOn leaves a rock off ground this steep). Each is a bed of old lava breaking out along the slope: a run of
  // long blocks end to end on the contour, bedded in deep, with a shorter run above some of them
  const beds = [];
  for (let i = 0, n = 0; i < 4000 && n < 78; i++) {
    if (!(i & 15) && K.pace.due()) { yield; K.pace.resume(); }
    const a = rng() * TAU, d = Math.sqrt(rng()) * PL.Rc0 * 1.1, x0 = I.x + Math.sin(a) * d, z0 = I.z + Math.cos(a) * d, h0 = H(x0, z0);
    if (h0 < 14 || S.slopeAt(H, x0, z0, 2.5) < 0.95 || (shp.shore(x0, z0).cliff > 6 && h0 < 38) || beds.some((b) => Math.hypot(b[0] - x0, b[1] - z0) < 24)) continue;
    beds.push([x0, z0]);
    for (let t = 0, tiers = rng() < 0.5 ? 2 : 1; t < tiers; t++) {
      let x = x0, z = z0; const big = 1.5 + rng() * 1.3, m = 3 + ((rng() * 4) | 0) - t;
      for (let k = 0; k < m; k++) {
        const gx = (H(x + 3, z) - H(x - 3, z)) / 6, gz = (H(x, z + 3) - H(x, z - 3)) / 6, g = Math.hypot(gx, gz) || 1, tx = -gz / g, tz = gx / g, s = big * (0.7 + rng() * 0.5), px = x + gx / g * t * big * 2.2, pz = z + gz / g * t * big * 2.2;
        x += tx * s * 2.3; z += tz * s * 2.3;
        if (g < 0.75 || near(px, pz, 14) || !offWay(px, pz, s * 1.6 + 1)) continue;
        sc.add(rng() < 0.6 ? 'rockC' : 'rockA', px, H(px, pz) - s * 0.42, pz, { ry: Math.atan2(-tz, tx) + (rng() - 0.5) * 0.3, s, sx: 1.4 + rng() * 0.6, sz: 1.05, sy: 0.75 + rng() * 0.35, tz: (rng() - 0.5) * 0.2, c: S.C('#7d766c').multiplyScalar(0.92 + rng() * 0.2) });
        obstacles.push({ x: px, z: pz, r: s * 1.1 }); n++;
      }
    }
  }
  yield* S.scatterLand(sc, rng, box, 70, 5000, H, (x, z, h) => {
    const sl = S.slopeAt(H, x, z, 2); if (h < PL.P * 0.15 || sl < 0.35 || sl > 0.95 || near(x, z, 9) || !offWay(x, z, 0.8)) return null;
    const s = 0.4 + rng() * 0.9; if (s > 0.65) obstacles.push({ x, z, r: s * 0.8 }); return { key: 'rockB', ry: rng() * TAU, s, sy: 0.75, c: rockC() };
  }, undefined, { clump: 0.7, clumpR: 10 });
  yield 'slopes';
  // the path: flat stones set as steps where it climbs, and here and there a stone at its edge
  for (const L of shp.paths) { let rise = 0; for (let i = 1; i + 1 < L.length; i++) {
    const [x, z] = L[i], y0 = H(L[i - 1][0], L[i - 1][1]), y1 = H(L[i + 1][0], L[i + 1][1]), dx = L[i + 1][0] - L[i - 1][0], dz = L[i + 1][1] - L[i - 1][1], l = Math.hypot(dx, dz) || 1, ry = Math.atan2(dx, dz);
    rise += Math.abs(y1 - y0) / 2;
    if (rise > 0.75 && Math.abs(y1 - y0) / l > 0.2) { rise = 0; S.box(K.builder, x, H(x, z) - 0.05, z, 1.5 + rng() * 0.3, 0.14, 0.42, rockC().multiplyScalar(1.35), ry + (rng() - 0.5) * 0.15); }
    if (rng() < 0.16) { const sd = rng() < 0.5 ? -1 : 1, px = x - dz / l * sd * 1.75, pz = z + dx / l * sd * 1.75; sc.addOn(H, 'rockB', px, pz, { ry: rng() * TAU, s: 0.22 + rng() * 0.2, sy: 0.7, c: rockC() }); }
    if (K.pace.due()) { yield; K.pace.resume(); }
  } }
  // the stream: boulders shouldering its bed, a chain of still pools down it, reeds at the lower ones
  { const L = shp.stream; let last = null, pools = 0;
    for (let i = 3; i < L.length - 1; i++) {
      const [x, z] = L[i], dx = L[i + 1][0] - L[i - 1][0], dz = L[i + 1][1] - L[i - 1][1], l = Math.hypot(dx, dz) || 1, h = H(x, z); if (near(x, z, 6) || h < 1.5) continue;
      for (const sd of [-1, 1]) if (rng() < 0.42) { const o = 1.7 + rng() * 1.3, px = x - dz / l * sd * o, pz = z + dx / l * sd * o, s = 0.35 + Math.pow(rng(), 2) * 0.9; if (shp.onPath(px, pz) < 1.5 + s) continue; sc.addOn(H, rng() < 0.7 ? 'rockB' : 'slab', px, pz, { ry: rng() * TAU, s, sy: 0.75, c: S.C(rng() < 0.5 ? '#59614a' : '#565550') }); if (s > 0.65) obstacles.push({ x: px, z: pz, r: s * 0.9 }); }
      if (pools < 9 && (!last || Math.hypot(last[0] - x, last[1] - z) > 15)) {
        const r = 0.9 + rng() * 0.5; let lo = 1e9, hi = -1e9; for (let a = 0; a < 6; a++) { const q = H(x + Math.sin(a * 1.05) * r, z + Math.cos(a * 1.05) * r); lo = Math.min(lo, q); hi = Math.max(hi, q); }
        if (hi - lo > 1.1) continue;   // too steep here for water to stand
        last = [x, z]; pools++; const y = mix(lo, hi, 0.55); sc.add('pool', x, y, z, { s: r, ry: rng() * TAU });
        for (let a = 0; a < 3; a++) { const t = Math.atan2(dx, dz) + (a - 1) * 0.8, px = x + Math.sin(t) * r * 1.05, pz = z + Math.cos(t) * r * 1.05; sc.addOn(H, 'slab', px, pz, { ry: rng() * TAU, s: 0.5 + rng() * 0.25, sy: 1.1, c: S.C('#4f5648') }); }   // the sill that holds it, on the downhill side
        if (h < 34) for (let a = 0; a < 2; a++) { const t = rng() * TAU, px = x + Math.sin(t) * (r + 1), pz = z + Math.cos(t) * (r + 1); if (shp.onPath(px, pz) > 1.6) sc.addOn(H, 'reeds', px, pz, { ry: rng() * TAU, s: 0.55 + rng() * 0.35 }); }
      }
    }
  }
  yield 'stream';
  // the spring: a pool on its terrace, a ring of mossy stones, reeds and fern round it
  const sp = shp.spring;
  sc.add('pool', sp.x, sp.y - 0.12, sp.z, { s: 2.6, ry: rng() * TAU });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rng() * 0.4, d = 3.2 + rng() * 0.8, x = sp.x + Math.sin(a) * d, z = sp.z + Math.cos(a) * d;
    sc.addOn(H, rng() < 0.5 ? 'slab' : 'rockB', x, z, { ry: rng() * TAU, s: 0.35 + rng() * 0.3, sy: 0.6, c: S.C(rng() < 0.5 ? '#6f7a5a' : '#7d776e') });
  }
  for (let i = 0; i < 14; i++) {
    const a = rng() * TAU, d = 4 + rng() * 4, x = sp.x + Math.sin(a) * d, z = sp.z + Math.cos(a) * d;
    sc.addOn(H, rng() < 0.55 ? 'reeds' : 'fern', x, z, { ry: rng() * TAU, s: 0.7 + rng() * 0.5 });
  }
  yield 'spring';
  // the colony: the windward cliff top streaked white, tussock and nest stones, and birds wheeling over it
  const co = PL.colony, cy = H(co.x, co.z);
  yield* S.scatterLand(sc, rng, { x0: co.x - 45, x1: co.x + 45, z0: co.z - 45, z1: co.z + 45 }, 70, 2000, H, (x, z, h) => {
    if (h < 8 || Math.hypot(x - co.x, z - co.z) > 45) return null;
    return rng() < 0.55 ? { key: 'rockB', ry: rng() * TAU, s: 0.3 + rng() * 0.4, sy: 0.6, c: S.C(rng() < 0.6 ? '#ecebe4' : '#d9d6cc') } : { key: 'tussock', ry: rng() * TAU, s: 0.6 + rng() * 0.4 };
  }, undefined, { clump: 0.3 });
  K.updaters.push(S.birds(K.group, 24, { x: co.x, z: co.z, y: cy + 22, r: 45, spread: 18 }, rng));
  yield 'colony';
  yield* places(K, shp, { rng, offWay });
  const top = { ...shp.summit, y: H(shp.summit.x, shp.summit.z) };
  K.anchors.summit = top;
  K.anchors.spring = { x: sp.x, y: sp.y, z: sp.z, r: 2.6 };
  K.anchors.colony = { x: co.x, y: cy, z: co.z, r: 45 };
  K.landmarks.push({ name: I.name || 'The high island', x: top.x, y: top.y + 2, z: top.z }, { name: 'The spring', x: sp.x, y: sp.y + 1, z: sp.z });
  return yield* S.finishIsland(K, null);
}

/** A six-sided basalt column, foot at 0, top (a little broken) at 1, radius 1: 16 triangles, no underside. */
const COLUMN = (() => {
  const p = [], at = (i, y, r) => [Math.sin(i * TAU / 6) * r, y, Math.cos(i * TAU / 6) * r], put = (...v) => { for (const q of v) p.push(...q); };
  for (let i = 0; i < 6; i++) put(at(i, 0, 1.04), at(i + 1, 0, 1.04), at(i + 1, 1 - 0.02 * (i % 3), 0.97), at(i, 0, 1.04), at(i + 1, 1 - 0.02 * (i % 3), 0.97), at(i, 1 - 0.02 * ((i + 5) % 3), 0.97));
  for (let i = 1; i < 5; i++) put(at(0, 1 - 0.02 * 2, 0.97), at(i, 1 - 0.02 * ((i + 5) % 3), 0.97), at(i + 1, 1 - 0.02 * (i % 3), 0.97));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g;
})();
/**
 * The places the path goes to (22 Dec 2026), in the merged props mesh: basalt columns, the old volcano's plug, stand as a crown behind the summit and on
 * the horn (the two tops as they show from the sea), in a low wall behind the spring with its water falling over the lip, as a gate at the
 * landing and as seats at the bird cliff. All of it clear of the path and solid.
 */
function* places(K, shp, { rng, offWay }) {
  const { H, sc, obstacles, pace } = K, b = K.builder, B = BASALT.map(S.C), moss = S.C('#5f7a42'), white = S.C('#dedbd0'), tc = new THREE.Color();
  const taken = (x, z, r) => obstacles.some((o) => !o.bush && Math.hypot(o.x - x, o.z - z) < (o.r || 0) + r);
  /** One column at (x, z), its top `up` over the ground there; cap: the colour its top is stained with. */
  const column = (x, z, r, up, cap, k = 0.4) => {
    const y = H(x, z), gx = H(x + r, z) - H(x - r, z), gz = H(x, z + r) - H(x, z - r), low = y - Math.hypot(gx, gz) * 0.6 - 0.25, h = y + up - low, base = B[(rng() * 4) | 0], j = 0.94 + rng() * 0.22;
    b.add(COLUMN, S.mat(x, low, z, (rng() - 0.5) * 0.07, rng() * TAU, (rng() - 0.5) * 0.07, r * (0.94 + rng() * 0.1), h, r), (v) => { tc.copy(base).multiplyScalar(j * (v.y > low + h * 0.9 ? 1.18 : v.y < low + 0.6 ? 0.8 : 1)); return v.y > low + h * 0.9 && cap ? tc.lerp(cap, k) : tc; });
    obstacles.push({ x, z, r: r * 0.98 });
  };
  /** Columns packed side by side round (cx, cz), tallest at the middle, standing in broken steps. */
  const cluster = (cx, cz, R, r, tall, cap, keep = () => true, ref = null) => {   // ref: tops measured from this height, not from the falling ground
    const st = r * 1.76, n = Math.ceil(R / st) + 1, a0 = rng() * TAU, c = Math.cos(a0), s = Math.sin(a0);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const u = (i + (j & 1) * 0.5) * st, v = j * st * 0.87, d = Math.hypot(u, v) / R + 0.3 * N(cx - OX + u * 0.5, cz - OZ + v * 0.5); if (d > 1) continue;
      const x = cx + u * c + v * s, z = cz - u * s + v * c, rise = tall * (1 - Math.pow(Math.max(0, d), 1.4)) * (0.72 + 0.45 * rng()) + 0.12, up = ref === null ? rise : Math.max(0.2, Math.min(6, ref - 2.2 * Math.max(0, d) + rise - H(x, z)));
      if (!offWay(x, z, r + 0.2) || !keep(x, z)) continue; column(x, z, r, up, cap);
    }
  };
  // a low worn stone, sides and a flat top (a six-sided column laid wide)
  const flag = (x, z, r, h, c) => b.add(COLUMN, S.mat(x, H(x, z) - 0.12, z, 0, rng() * TAU, 0, r, h + 0.12, r * (0.7 + rng() * 0.25)), c, { jitter: 0.06 });
  const near = (x, z) => Math.hypot(x - shp.spring.x, z - shp.spring.z) < 6, T = shp.summit, way = shp.paths[0], from = way[Math.max(0, way.length - 5)];
  // ---- the summit: the crown stands behind the end of the path, higher to windward, worn flags where people stand to look out
  { const a = Math.atan2(T.x - from[0], T.z - from[1]), T0 = H(T.x, T.z) - 0.4, at = (t, d) => [T.x + Math.sin(a + t) * d, T.z + Math.cos(a + t) * d], keep = (x, z) => Math.hypot(x - T.x, z - T.z) > 2.6;
    cluster(...at(0.3, 6.4), 5.2, 0.66, 3.4, moss, keep, T0); cluster(...at(1.45, 5.2), 2.7, 0.52, 1.5, moss, keep, T0); cluster(...at(-1.0, 5.4), 2.3, 0.5, 1.1, moss, keep, T0);
    for (let i = 0; i < 6; i++) { const [x, z] = at(i * 1.05, i ? 1.25 : 0); flag(x, z, 0.62 + rng() * 0.12, 0.05, S.C('#8d867b')); }
    for (let i = 0; i < 12; i++) { const [x, z] = at(rng() * TAU, 3 + rng() * 6); if (offWay(x, z, 0.4) && !taken(x, z, 0.3)) sc.addOn(H, 'tussock', x, z, { ry: rng() * TAU, s: 0.5 + rng() * 0.4 }); } }
  yield 'summit';
  { // the horn: its own top, found by walking up from where the plan has it
    const PL = shp.plan, W = PL.W, Rc0 = PL.Rc0; let x = K.I.x + (NODES.horn[0] * Math.sin(W) + NODES.horn[1] * Math.cos(W)) * Rc0, z = K.I.z + (NODES.horn[0] * Math.cos(W) - NODES.horn[1] * Math.sin(W)) * Rc0;
    for (let k = 0, st = 8; k < 60 && st > 0.5; k++) { let bx = x, bz = z, h = H(x, z); for (let q = 0; q < 8; q++) { const px = x + Math.sin(q * TAU / 8) * st, pz = z + Math.cos(q * TAU / 8) * st, y = H(px, pz); if (y > h) { h = y; bx = px; bz = pz; } } if (bx === x && bz === z) st /= 2; x = bx; z = bz; }
    cluster(x, z, 7.5, 0.8, 2.6, moss); cluster(x + 5, z - 4, 4, 0.7, 1.8, moss); if (pace.due()) { yield; pace.resume(); } }
  // ---- the spring: a wall of columns on its uphill side, the water coming over its lip in three thin falls, mossy stones round the pool
  { const sp = shp.spring, L = shp.stream; let up = L[0]; for (const p of L) { const d = Math.hypot(p[0] - sp.x, p[1] - sp.z); if (d < 9) { up = p; break; } }
    const a = Math.atan2(up[0] - sp.x, up[1] - sp.z), at = (t, d) => [sp.x + Math.sin(a + t) * d, sp.z + Math.cos(a + t) * d], W3 = S.C('#d4ecec'), W4 = S.C('#8fc4c8');
    for (let row = 0; row < 2; row++) for (let i = -4; i <= 4; i++) { const t = (i + row * 0.5) * (row ? 0.215 : 0.26), [x, z] = at(t, 3.25 + row * 0.86), e = Math.abs(t); if (!offWay(x, z, 0.5) && shp.onPath(x, z) < 2.4) continue; column(x, z, 0.5, sp.y - H(x, z) + (row ? 0.35 : 0) + (e < 0.3 ? 1.15 : 1.75 - Math.abs(e - 0.5) * 1.1 + (rng() - 0.5) * 0.4), moss, 0.7); }
    for (const [t, w, dy, k] of [[-0.2, 0.2, 0.05, 0.75], [-0.1, 0.24, 0.0, 1], [0.0, 0.3, 0.04, 0.86], [0.11, 0.26, -0.03, 1], [0.21, 0.18, 0.02, 0.7]]) {   // the falls: five strands down the columns' face, white where they leave the lip and where they meet the pool
      const [x, z] = at(t, 2.7 - 0.05 * k), y0 = sp.y - 0.12, y1 = sp.y + 1.1 + dy, ry = a + Math.PI, tint = W4.clone().multiplyScalar(k);
      b.add(new THREE.PlaneGeometry(w, y1 - y0, 1, 3), S.mat(x, (y0 + y1) / 2, z, -0.05, ry + (k - 0.85) * 0.8, 0), (v) => (v.y > y1 - 0.1 || v.y < y0 + 0.2 ? W3 : tint));
      const [tx, tz] = at(t, 2.98), [fx, fz] = at(t * 1.5, 2.4 + 0.12 * k); b.add(new THREE.PlaneGeometry(w * 1.05, 0.62), S.mat(tx, y1 + 0.01, tz, -Math.PI / 2, a, 0), W4);
      b.add(COLUMN, S.mat(fx, sp.y - 0.12, fz, 0, t * 9, 0, 0.13 + 0.09 * k, 0.07, 0.16), W3);   // foam
    }
    for (let i = 0; i < 16; i++) { const t = 0.95 + i / 15 * (TAU - 1.9), [x, z] = at(t, 2.75 + rng() * 0.25), q = 0.2 + rng() * 0.2; b.add(COLUMN, S.mat(x, H(x, z) - 0.15, z, (rng() - 0.5) * 0.3, rng() * TAU, (rng() - 0.5) * 0.3, q * 1.2, q * 0.9 + 0.35, q), tc.copy(B[(rng() * 4) | 0]).lerp(moss, 0.3 + rng() * 0.5).clone(), { jitter: 0.1 }); }
    for (let i = 0; i < 9; i++) { const [x, z] = at((i < 6 ? 0.75 + rng() * 0.6 : 1.4 + rng()) * (i % 2 ? 1 : -1), 4 + rng() * 1.6); if (offWay(x, z, 0.6) && !taken(x, z, 0.2)) sc.addOn(H, i % 3 ? 'fern' : 'reeds', x, z, { ry: rng() * TAU, s: 0.8 + rng() * 0.5 }); } }
  yield 'spring wall';
  // ---- the landing: two stands of columns the path goes up between, drift logs on the strand, flat stones down to the water
  { let k = 0; while (k < way.length - 3 && H(...way[k]) < 1.7) k++; const [x, z] = way[k], q = way[k + 2], l = Math.hypot(q[0] - x, q[1] - z), dx = (q[0] - x) / l, dz = (q[1] - z) / l;
    cluster(x - dz * 4.4, z + dx * 4.4, 1.9, 0.48, 2.3, null); cluster(x + dz * 4.2 + dx * 1.2, z - dx * 4.2 + dz * 1.2, 1.5, 0.48, 1.5, null);
    for (let i = 0; i < k * 2; i++) { const p = way[Math.min(k, i >> 1)], o = (i & 1 ? 0.75 : -0.7) + (rng() - 0.5) * 0.3; if (H(p[0], p[1]) > -0.2) flag(p[0] - dz * o, p[1] + dx * o, 0.5 + rng() * 0.18, 0.05, S.C('#6b655d')); }
    for (const [o, u, r0, len] of [[8.2, -1.6, 0.2, 4.6], [-9, -1.2, 0.15, 3.4], [10.4, -0.6, 0.11, 2.4]]) { const cx = x - dz * o + dx * u, cz = z + dx * o + dz * u, P = [-1, -0.2, 0.5, 1].map((t, i) => { const px = cx - dz * t * len / 2 + dx * (i === 1 ? 0.18 : 0), pz = cz + dx * t * len / 2 + dz * (i === 1 ? 0.18 : 0); return new THREE.Vector3(px, H(px, pz) + r0 * 0.6 + (i === 3 ? 0.18 : 0), pz); }); b.add(S.tubeGeo(P, [r0, r0 * 1.05, r0 * 0.8, r0 * 0.4], 5), null, S.C('#a89a86'), { jitter: 0.12 }); for (const p of P) obstacles.push({ x: p.x, z: p.z, r: r0 + 0.1 }); } }
  // ferns in twos and threes along the way up to the spring and past it
  for (let i = 9, n = 0; i < 74 && n < 24; i += 3 + ((rng() * 4) | 0)) { const [x, z] = way[i], q = way[i + 1], l = Math.hypot(q[0] - x, q[1] - z) || 1, sd = rng() < 0.5 ? -1 : 1; for (let k = 0, m = 2 + (rng() < 0.4); k < m; k++) { const o = sd * (2.3 + rng() * 1.3), u = (k - 0.5) * 1.3, px = x - (q[1] - z) / l * o + (q[0] - x) / l * u, pz = z + (q[0] - x) / l * o + (q[1] - z) / l * u; if (H(px, pz) > 4 && S.slopeAt(H, px, pz) < 0.9 && offWay(px, pz, 0.3) && !near(px, pz) && !taken(px, pz, 0.3)) { sc.addOn(H, 'fern', px, pz, { ry: rng() * TAU, s: 0.75 + rng() * 0.6 }); n++; } } }
  yield 'landing';
  // ---- the bird cliff: the path ends among low column tops at the edge, white where the birds sit
  { const P = shp.paths[1], e = P[P.length - 1], q = P[P.length - 4], l = Math.hypot(e[0] - q[0], e[1] - q[1]), dx = (e[0] - q[0]) / l, dz = (e[1] - q[1]) / l;
    cluster(e[0] - dz * 4 + dx * 2.4, e[1] + dx * 4 + dz * 2.4, 2.5, 0.5, 1.5, white); cluster(e[0] + dz * 3.8 + dx * 3, e[1] - dx * 3.8 + dz * 3, 1.9, 0.46, 0.9, white); }
  yield 'bird cliff';
}

/** Far version: the surf ring and the trees on its green slopes (the streamed tiles draw the land). */
export function buildFar(I, ctx) {
  const shp = shape(I), { lines } = S.runToEnd(S.traceLines(shp.height, I, shp.plan.Rc0 * 1.35, 6));
  return S.runToEnd(S.farIsland(I, shp, { lines, surfDs: 10 }));
}

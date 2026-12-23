// Tidewright: what the crabbers and honey-gatherers of the Tangle Isles have left lying about their clearings (land-tangle.js): a hearth with
// logs to sit on, a dugout turned over on two poles, a net hung up to dry; and the green that closes in round the trodden ground and
// along the ways. The things go into the island's one props mesh and the plants into the sets that are there already, so no draw call is
// added. Its own random numbers, after everything else is placed: nothing that stood here before moves.
import * as THREE from 'three';
import * as S from '../shore.js';
import { TAU, mulberry, segDist } from '../islands/common.js';
import { LAND } from './land-tangle.js';

const V3 = THREE.Vector3, C = S.C;
// world metres. fire: [x, z]; boat: [x, z, heading]; net: [x, z, x, z] its two outer poles
const CAMPS = [
  { yard: [2314, 2457, 9], fire: [2317.6, 2458.3], boat: [2303.6, 2461.6, 1.15], net: [2303, 2450.6, 2308.2, 2448.2] },
  { yard: [2091, 2438, 8], fire: [2092.4, 2440.8] },
  { yard: [2226, 2582, 8], fire: [2225.6, 2585.2], boat: [2238.4, 2588.6, 0.35] },
  { yard: [2355, 2590, 7], fire: [2360.2, 2588.6], net: [2347.2, 2597.6, 2352, 2598.6] },
  { yard: [2142, 2643, 7], fire: [2145.8, 2641.4], boat: [2145.2, 2653, 0.2] },
];
const WOOD = ['#7b6143', '#8d7250', '#6a533a'].map((c) => C(c)), CHAR = C('#2c2825'), ASH = C('#8f8a80'), STONE = ['#7c7564', '#8d8674', '#6a6455'].map((c) => C(c)), NET = C('#5d6b5a'), CORK = C('#c98b4e'), HULL = C('#6f4f33'), HULLD = C('#46331f');
const log = (b, x0, y0, z0, x1, y1, z1, r0, r1, c, sides = 6) => b.add(S.tubeGeo([new V3(x0, y0, z0), new V3((x0 + x1) / 2, (y0 + y1) / 2 + 0.02, (z0 + z1) / 2), new V3(x1, y1, z1)], [r0, (r0 + r1) / 2, r1], sides, true), null, c, { jitter: 0.1 });

function hearth(b, H, x, z, rng, solid) {
  const y = H(x, z);
  b.add(S.blobGeo(1, 0.1, 5), S.mat(x, y - 0.03, z, 0, 0, 0, 0.62, 0.09, 0.62), (v) => S.lerpC(CHAR, ASH, (Math.hypot(v.x - x, v.z - z) - 0.15) * 2.2, new THREE.Color()));
  for (let k = 0; k < 9; k++) { const a = k / 9 * TAU + rng() * 0.2, r = 0.13 + rng() * 0.06, px = x + Math.sin(a) * 0.68, pz = z + Math.cos(a) * 0.68; b.add(S.blobGeo(0, 0.2, k + 3), S.mat(px, H(px, pz) + r * 0.35, pz, 0, rng() * 6, 0, r * 1.25, r, r), STONE[k % 3], { jitter: 0.12 }); }
  for (let k = 0; k < 4; k++) { const a = k * 1.7 + rng() * 0.4; log(b, x + Math.sin(a) * 0.5, y + 0.06, z + Math.cos(a) * 0.5, x - Math.sin(a) * 0.08, y + 0.24, z - Math.cos(a) * 0.08, 0.055, 0.04, k & 1 ? CHAR : WOOD[2], 5); }
  solid(x, z, 0.7);
  const a0 = rng() * TAU;
  for (const d of [0, 2.3]) {   // two logs to sit on
    const a = a0 + d, cx = x + Math.sin(a) * 1.75, cz = z + Math.cos(a) * 1.75, ux = Math.cos(a) * 0.85, uz = -Math.sin(a) * 0.85; if (inWay(cx, cz, 1.2)) continue;
    log(b, cx - ux, H(cx - ux, cz - uz) + 0.15, cz - uz, cx + ux, H(cx + ux, cz + uz) + 0.15, cz + uz, 0.19, 0.17, WOOD[d ? 1 : 0], 7); solid(cx - ux * 0.5, cz - uz * 0.5, 0.35); solid(cx + ux * 0.5, cz + uz * 0.5, 0.35);
  }
}
/** A dugout, bottom up on two poles: rings of a half round, narrowing to both ends. */
function dugout(b, H, x, z, ry, solid) {
  const g = new THREE.BufferGeometry(), P = [], ix = [], n = 9, m = 7, L = 4.6, y = Math.max(H(x, z), H(x + Math.sin(ry) * 1.6, z + Math.cos(ry) * 1.6), H(x - Math.sin(ry) * 1.6, z - Math.cos(ry) * 1.6)) + 0.16;
  for (let i = 0; i < n; i++) { const t = i / (n - 1) * 2 - 1, w = 0.42 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.6)), 0.6) + 0.03, h = 0.46 - 0.12 * t * t, k = 0.1 * t * t; for (let j = 0; j < m; j++) { const a = j / (m - 1) * Math.PI; P.push(Math.cos(a) * w, Math.pow(Math.sin(a), 0.7) * h - k * 0, t * L / 2); } }
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j + 1 < m; j++) { const a = i * m + j, c = a + 1, d = a + m, e = d + 1; ix.push(a, c, d, c, e, d); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(ix);
  b.add(g, S.mat(x, y, z, 0, ry, 0.03), (v) => S.lerpC(HULLD, HULL, (v.y - y) * 2.4, new THREE.Color()), { jitter: 0.12, double: true });
  const s = Math.sin(ry), c = Math.cos(ry); for (const t of [-1.2, 1.2]) { const cx = x + s * t, cz = z + c * t; log(b, cx - c * 0.75, y - 0.08, cz + s * 0.75, cx + c * 0.75, y - 0.08, cz - s * 0.75, 0.075, 0.07, WOOD[2], 5); }
  for (const t of [-1.5, -0.5, 0.5, 1.5]) solid(x + s * t, z + c * t, 0.5);
  log(b, x + c * 0.62 - s * 0.9, y + 0.0, z - s * 0.62 - c * 0.9, x + c * 0.58 + s * 1.1, y + 0.03, z - s * 0.58 + c * 1.1, 0.025, 0.025, WOOD[1], 4);   // the paddle beside it
}
/** A net over a rope between two poles, its cork line at the foot. */
function dryNet(b, H, x0, z0, x1, z1, solid) {
  const n = 9, top = (t) => 1.72 - 0.34 * Math.sin(t * Math.PI), at = (t) => [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t], nx = (z1 - z0) / 5.4, nz = -(x1 - x0) / 5.4;
  for (const [x, z] of [[x0, z0], [x1, z1]]) { const h = H(x, z); log(b, x, h - 0.3, z, x + 0.05, h + 2, z, 0.06, 0.045, WOOD[0], 5); solid(x, z, 0.2); }
  const strip = (p, q, w, c) => { const g = new THREE.BufferGeometry(), dx = q[0] - p[0], dz = q[2] - p[2], dy = q[1] - p[1], l = Math.hypot(dx, dy, dz) || 1, ox = Math.abs(dy) / l > 0.7 ? (x1 - x0) / 5.4 * w : 0, oz = Math.abs(dy) / l > 0.7 ? (z1 - z0) / 5.4 * w : 0, oy = Math.abs(dy) / l > 0.7 ? 0 : w;
    g.setAttribute('position', new THREE.Float32BufferAttribute([p[0] - ox, p[1] - oy, p[2] - oz, p[0] + ox, p[1] + oy, p[2] + oz, q[0] + ox, q[1] + oy, q[2] + oz, p[0] - ox, p[1] - oy, p[2] - oz, q[0] + ox, q[1] + oy, q[2] + oz, q[0] - ox, q[1] - oy, q[2] - oz], 3)); b.add(g, null, c, { double: true }); };
  const pt = (i, r) => { const t = (i / n), [x, z] = at(t), h = H(x, z), T = h + top(t), B = h + 0.28 + 0.1 * Math.sin(i * 2.1), f = r / 4, o = 0.13 * Math.sin(i * 1.7 + r) * f; return [x + nx * o, T + (B - T) * f, z + nz * o]; };
  for (let i = 0; i < n; i++) for (let r = 0; r < 4; r++) { strip(pt(i, r), pt(i + 1, r + 1), 0.014, NET); strip(pt(i + 1, r), pt(i, r + 1), 0.014, NET); }
  for (let i = 0; i < n; i++) { strip(pt(i, 0), pt(i + 1, 0), 0.02, WOOD[1]); const p = pt(i, 4); b.add(S.unitIco, S.mat(p[0], p[1], p[2], 0, 0, 0, 0.07, 0.05, 0.05), CORK); }
}
const _s = [0, 0];
const inWay = (x, z, r) => LAND.paths.some((P) => P.pts.some((p, i) => i && segDist(x, z, P.pts[i - 1][0], P.pts[i - 1][1], p[0], p[1], _s) < r));

/** Dress the clearings: call it last, before the island is finished. */
export function* tangleCamps(K, shp) {
  const { sc, builder: b } = K, H = (x, z) => shp.height(x, z) ?? -9, rng = mulberry(K.I.seed * 3301 + 17), mine = [], solid = (x, z, r) => { K.obstacles.push({ x, z, r }); mine.push([x, z, r]); };
  for (const Q of CAMPS) {
    hearth(b, H, ...Q.fire, rng, solid); if (Q.boat) dugout(b, H, ...Q.boat, solid); if (Q.net) dryNet(b, H, ...Q.net, solid);
    yield 'camp';
  }
  const props = [...LAND.props, ...LAND.buildings.map((q) => ({ ...q, r: 2.6 }))];
  const clear = (x, z, r) => !inWay(x, z, r + 0.7) && !props.some((p) => Math.hypot(p.x - x, p.z - z) < (p.r || 0.8) + r) && !mine.some((p) => Math.hypot(p[0] - x, p[1] - z) < p[2] + r) && !LAND.fields.some((f) => { let i = f.pts.length - 1, inn = false; for (let k = 0; k < f.pts.length; i = k++) { const [ax, az] = f.pts[k], [bx, bz] = f.pts[i]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inn = !inn; } return inn || f.pts.some((p, k) => segDist(x, z, ...p, ...f.pts[(k + 1) % f.pts.length], _s) < r + 0.3); });
  const grow = (x, z, big) => {
    const h = H(x, z); if (h < 0.35 || shp.canalGap(x, z) < 1 || shp.chanDist(x, z) < 9 || (K.floraClear && K.floraClear(x, z, 1)) || !clear(x, z, big ? 0.8 : 0.3)) return;
    const r = rng(), key = big ? (r < 0.5 ? 'undergrowthA' : r < 0.75 ? 'shrubA' : 'fern') : r < 0.5 ? 'fern' : r < 0.85 ? 'grass' : 'reeds';
    sc.addOn(H, key, x, z, { ry: rng() * TAU, s: (big ? 0.75 : 0.8) + rng() * 0.5 });
  };
  for (const { yard: [x, z, r] } of CAMPS) for (let k = 0; k < 26; k++) { const a = k / 26 * TAU + rng() * 0.2, d = r + 0.4 + rng() * rng() * 4; grow(x + Math.sin(a) * d, z + Math.cos(a) * d, k % 3 === 0); }
  yield 'camp green';
  for (const P of LAND.paths) for (let i = 1; i < P.pts.length; i++) {
    const [ax, az] = P.pts[i - 1], [bx, bz] = P.pts[i], L = Math.hypot(bx - ax, bz - az) || 1;
    for (let d = 0; d < L; d += 1.5) for (const s of [-1, 1]) { if (rng() < 0.3) continue; const o = s * (1.15 + rng() * rng() * 3.2), f = d / L; grow(ax + (bx - ax) * f - (bz - az) / L * o, az + (bz - az) * f + (bx - ax) / L * o, Math.abs(o) > 2.2 && rng() < 0.45); }
    yield 'way green';
  }
}

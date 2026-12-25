// Palm Ring (atoll): a ring of palm-covered sandy islets on a shallow reef flat around a turquoise lagoon, with one
// deep boat passage facing home. Calm lagoon inside (5 to 8 m, a few coral heads), reef wall dropping away outside.
// A small dock on the big islet next to the passage, on the lagoon side.
import { TAU, N, fbm, sm, mix, profile, edgeBlend, mulberry } from './common.js';
import * as S from '../shore.js';
import { dropOverCuts } from './landform.js';   // Phase 9 (isles): no prop left in the air over a cut
import { makeGroundPainter } from '../ground-paint.js';
import { landPaint } from '../farmland.js';
import { addFarLand } from '../farmland-far.js';
import { LAND } from '../islands-extra/land-palmring.js';
import { onMarkedWay } from '../trails.js';
import * as THREE from 'three';

export const DOCK_LAT = 3.1;   // m of water alongside the dock head at the lowest spring tide (Phase 9: was 1.5)
const outer = profile([[0, -0.55], [6, -2.6], [20, -9], [55, -19], [120, -30], [230, -44]]);
const inner = profile([[0, -0.55], [7, -2.2], [26, -5.6], [70, -7.4], [200, -8]]);

// ring radius and reef-flat half-width from the direction (cx, sx) = (cos, sin) of the bearing; no trig per sample
const ringR = (c, s) => 262 + 22 * N(c * 1.3 + 2, s * 1.3 - 1.4) + 8 * N(c * 3.1 + 5, s * 3.1 - 3.5);
// Phase 9 (isles): the atoll is lopsided, as real ones are. The windward rim (toward atlas CLIMATE.prevailingDir, east-south-east)
// has the broad reef flat and the big, high motus; the lee rim is a narrow flat, broken by shallow gaps the surf does not fill,
// with only small, low motus. windward(c, s): 1 facing the wind, 0 in the lee.
const WIND = 1.2, WC = Math.cos(WIND), WS = Math.sin(WIND);
const windward = (c, s) => 0.5 + 0.5 * (c * WC + s * WS);
const flatW = (c, s) => mix(27, 58, windward(c, s)) + 9 * N(c * 2.2 + 8, s * 2.2 - 5.6);
// The lee rim (December 2026): from above the ring still read as compass work, eight motus evenly spaced round an even lagoon edge. In the lee,
// from past the reef edge hut round to short of the pass, the flat now runs in to the lagoon in lobes of sand, and the three small motus there
// are drawn together, two in a pair, with a long bare reach of reef between them and the pass. lee(c, s) is 0 at every place anything stands
// on (the hut, the pass, the dock and all the windward side); the outer edge and its slope are as they were all the way round.
// (Those three motus stand toward the lagoon side of the flat on purpose: nearer the outer edge, outposts.js findSite would choose one of
// them for the Reef edge hut, whose place is saved.)
const LEE_TH = -2.05, LC = Math.cos(LEE_TH), LS = Math.sin(LEE_TH);
const lee = (c, s) => sm(0.6, 0.88, c * LC + s * LS);
const apron = (c, s) => lee(c, s) * (14 + 42 * sm(-0.55, 0.75, N(c * 2.1 + 11, s * 2.1 - 3)) + 7 * N(c * 5 + 2, s * 5));
const flatW0 = (c, s) => 40 + 9 * N(c * 2.2 + 8, s * 2.2 - 5.6);   // the even ring as it was before Phase 9
// Sand bowl (glowbays.js, local 150, 172, its steps up to 202, 153) keeps the lagoon corner, the islet and the sand steps it was
// placed on: inside this circle the ring is the old even one, fading into the lopsided one over `fade` m (tests/glow/rules.mjs)
export const KEEP_SAND = { x: 168, z: 163, r: 62, fade: 45 };

function plan(I, even = false) {
  const thHome = Math.atan2(-I.x, -I.z), thP = thHome + 0.25;
  const frame = (th, off) => { const sx = Math.sin(th), cx = Math.cos(th), R = ringR(cx, sx) + off; return { th, R, cx: I.x + sx * R, cz: I.z + cx * R, nx: sx, nz: cx, tx: cx, tz: -sx }; };
  const islets = [ // angle offset from the passage (rad), half-length along the ring (m), half-width, height, across offset
    { a: 0.42, len: 95, w: 27, hmax: 3.6, off: -16 }, { a: 1.12, len: 70, w: 22, hmax: 2.6, off: 4 }, { a: 1.85, len: 120, w: 26, hmax: 3.4, off: -3 },
    { a: 2.65, len: 55, w: 18, hmax: 2.2, off: 6 }, { a: 3.35, len: 110, w: 25, hmax: 3.2, off: 0 }, { a: 4.12, len: 92, w: 22, hmax: 2.8, off: -14, rough: 0.34, hook: -1.5 },
    { a: 4.82, len: 66, w: 19, hmax: 2.4, off: -8, rough: 0.4, hook: 1.4 }, { a: 5.13, len: 36, w: 15, hmax: 1.9, off: -9, rough: 0.35 },   // rough: how ragged its shore is; hook: its end (- the near one, + the far one round the ring) curls in to the lagoon
  ].map((o) => {   // windward motus longer, wider and higher, lee ones small and low (the dock motu by the passage is about as it was)
    const th = thP + o.a, k = mix(0.66, 1.28, windward(Math.cos(th), Math.sin(th)));
    const q = even ? o : { ...o, len: o.len * k, w: o.w * mix(0.85, 1.15, (k - 0.66) / 0.62), hmax: o.hmax * mix(0.8, 1.2, (k - 0.66) / 0.62) };
    return { ...q, ...frame(th, o.off), wind: windward(Math.cos(th), Math.sin(th)), reach2: (q.len * 1.35) ** 2 };
  });
  return { thP, islets, pass: frame(thP, 0) };
}

// ───────────────────────── the coral shore kit (December 2026; Lantern Cays uses it too) ─────────────────────────
// What a reef islet's shore is made of: beachrock (sand cemented between the tides) lying in broken plates that dip toward the sea, limestone
// pavement with an undercut lip and pools in its hollows, ramparts of coral rubble thrown up on the weather side, blocks torn off the reef edge,
// drift logs, and palms with their roots washed bare. All of it goes into the island's one merged mesh (no draw of its own), after every hook
// has run (onFinishIsland), so nothing the island, its trails or its plants draw at random moves. Only a block that stands in the water gets a
// collider: the plates are knee high at most and are stepped over, and dry sand stays as it was for the birds that nest on it.
const V3 = THREE.Vector3, C = S.C;
const ROCKS = { dry: C('#c9bb9a'), pale: C('#e2d8bf'), wet: C('#8d8268'), weed: C('#5f6340'), under: C('#6a5f49'), lime: C('#f4f2ea') };
const OCT = new THREE.OctahedronGeometry(1, 0), TRI = [];
const _c = new THREE.Color(), _d = new THREE.Color();
/** The colour of shore rock at height y: weed and wet stone near the water, bleached above it. */
export const rockAt = (y, tone, out) => out.copy(ROCKS.weed).lerp(ROCKS.wet, sm(-0.25, 0.25, y)).lerp(ROCKS.dry, sm(0.15, 0.7, y)).lerp(ROCKS.pale, sm(0.6, 1.7, y) * 0.8).multiplyScalar(tone);
const soup = (b, col, jitter = 0) => { const g = new THREE.BufferGeometry().setFromPoints(TRI); b.add(g, null, col, { jitter }); g.dispose(); TRI.length = 0; };
/**
 * One plate of beachrock at (x, z): (ax, az) the way to the sea, L m along the shore, W m across. Its landward edge stands `back` over the sand
 * and its seaward edge `lip`, so it dips with the beach or hangs over it; under a short square edge the rock is cut away. level: laid flat, for a
 * pool to lie in its hollow. 25 triangles. Returns the height of its middle.
 */
export function plate(b, H, r, x, z, ax, az, L, W, back, lip, lime = 0, level = false) {
  const n = 5 + (r() < 0.35 ? 1 : 0), roll = (r() - 0.5) * 0.12, tw = (r() - 0.5) * 0.5, c = Math.cos(tw), s = Math.sin(tw), ux = ax * c - az * s, uz = az * c + ax * s, P = [], tone = 0.88 + r() * 0.2, th = 0.13 + r() * 0.09, a0 = r() * TAU, k1 = level ? 0 : 1;
  let yS = Math.max(H(x + ux * W / 2, z + uz * W / 2), H(x, z) - W * 0.4) + lip, yL = H(x - ux * W / 2, z - uz * W / 2) + back, low = Math.min(yS - lip, yL - back) - 0.25; if (level) yS = yL = Math.max(yS, yL) - 0.05;
  const foot = mix(0.92, 0.66, sm(0, 0.35, low + 0.25));   // how far in the rock is cut away: hardly at all on a plate the tide covers, or at low water it lies in the air
  for (let i = 0; i < n; i++) {
    const a = a0 + (i + (r() - 0.5) * 0.55) / n * TAU, k = 0.86 + r() * 0.24, sq = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), f = k * mix(1, sq, 0.6), u = Math.cos(a) * f * W / 2, v = Math.sin(a) * f * L / 2;
    P.push([u, v, mix(yL, yS, u / W + 0.5) + (roll * v + (r() - 0.5) * 0.05) * k1]);
  }
  const at = (u, v, y) => new V3(x + ux * u - uz * v, y, z + uz * u + ux * v), mid = at(0, 0, (yS + yL) / 2 + (level ? -0.02 : 0.03));
  for (let i = 0; i < n; i++) {
    const p = P[i], q = P[(i + 1) % n], p0 = at(p[0], p[1], p[2]), q0 = at(q[0], q[1], q[2]);
    TRI.push(mid, q0, p0);
  }
  soup(b, (v) => { rockAt(v.y, tone * (0.94 + 0.1 * N(v.x * 1.7, v.z * 1.7)), _c); return lime ? _c.lerp(ROCKS.lime, lime * sm(-0.3, 0.5, N(v.x * 0.9 + 4, v.z * 0.9))) : _c; });
  for (let i = 0; i < n; i++) {
    const p = P[i], q = P[(i + 1) % n], p0 = at(p[0], p[1], p[2]), q0 = at(q[0], q[1], q[2]), p1 = at(p[0] * 0.98, p[1] * 0.98, p[2] - th), q1 = at(q[0] * 0.98, q[1] * 0.98, q[2] - th);
    TRI.push(p0, q0, p1, q0, q1, p1);
  }
  soup(b, (v) => rockAt(v.y, tone * 0.84, _c));
  for (let i = 0; i < n; i++) {
    const p = P[i], q = P[(i + 1) % n], y0 = Math.min(low, p[2] - th - 0.05), p1 = at(p[0] * 0.98, p[1] * 0.98, p[2] - th), q1 = at(q[0] * 0.98, q[1] * 0.98, q[2] - th), p2 = at(p[0] * foot, p[1] * foot, y0), q2 = at(q[0] * foot, q[1] * foot, y0);
    TRI.push(p1, q1, p2, q1, q2, p2);
  }
  soup(b, (v) => _c.copy(ROCKS.under).multiplyScalar(mix(0.6, 1.05, sm(low, low + 0.7, v.y))));
  return (yS + yL) / 2;
}
/** A block the storms tore off the reef edge, s m across: a waist cut by the tides, weed below, bleached (or, lime, whitened by birds) above. 80 triangles, or 20 under about 0.7 m. */
export function block(b, H, r, x, z, s, lime = 0) {
  const g = S.blobGeo(s > 0.7 ? 1 : 0, 0.3, r() * 40), p = g.attributes.position, sx = 1 + r() * 0.35, sy = 0.62 + r() * 0.3, y0 = H(x, z), tone = 0.86 + r() * 0.16;
  if (s > 0.7) for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 - 0.34 * Math.exp(-(((y + 0.3) / 0.24) ** 2)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  b.add(g, S.mat(x, y0 + s * sy * 0.42, z, (r() - 0.5) * 0.35, r() * TAU, (r() - 0.5) * 0.35, s * sx, s * sy, s), (v) => {
    rockAt(v.y, tone * (0.92 + 0.14 * N(v.x * 2.1 / s, v.z * 2.1 / s + v.y)), _c); return lime ? _c.lerp(ROCKS.lime, lime * sm(0.35, 0.85, (v.y - y0) / s / sy + 0.3 * N(v.x * 1.6, v.z * 1.6))) : _c; }, { jitter: 0.1 });
  g.dispose(); return s * sx;
}
const CORAL = ['#e9dfca', '#d8ccb4', '#f1ebdd', '#c4b7a2', '#dcb6a6', '#b9b3a4'].map(C);
/** A stone of coral rubble: a lump, or (one in three) a broken finger of staghorn. 8 triangles. */
export function stone(b, r, x, y, z, s) {
  const f = r() < 0.36, a = f ? s * 1.5 : s, w = f ? s * 0.34 : s * (0.55 + r() * 0.35);
  b.add(OCT, S.mat(x, y, z, (r() - 0.5) * 0.9, r() * TAU, (r() - 0.5) * 0.9, a, w, f ? w : s * (0.7 + r() * 0.3)), _d.copy(CORAL[(r() * CORAL.length) | 0]).multiplyScalar(mix(0.62, 1, sm(-0.35, 0.35, y))).clone(), { jitter: 0.12 });
}
/** A rubble rampart along pts [[x, z, nx, nz (inland)], ...]: a low bank, steep on its landward side, with loose stones on it. top: height of its crest over the ground (m). */
export function rampart(b, H, r, pts, top, half = 1.9, per = 5) {
  const prof = [[-1.25, 0], [-0.35, 0.72], [0.3, 1], [0.85, 0]], rows = pts.map(([x, z, nx, nz], i) => {
    const e = sm(0, 2.5, i) * sm(0, 2.5, pts.length - 1 - i), h = top * e * (0.8 + 0.4 * N(i * 0.7 + x, z * 0.3)), w = half * (0.55 + 0.45 * e) * (0.9 + 0.3 * N(i * 0.5, x * 0.2));
    return prof.map(([o, k]) => { const px = x + nx * o * w, pz = z + nz * o * w; return new V3(px, H(px, pz) + (k ? h * k + 0.11 * N(px * 1.3, pz * 1.3) : -0.12), pz); });
  });
  for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < 3; k++) { const p = rows[i][k], q = rows[i][k + 1], u = rows[i + 1][k], v = rows[i + 1][k + 1]; TRI.push(p, u, q, q, u, v); }
  const a = TRI[0].clone().sub(TRI[1]).cross(TRI[2].clone().sub(TRI[1])); if (a.y > 0) for (let i = 0; i < TRI.length; i += 3) { const t = TRI[i + 1]; TRI[i + 1] = TRI[i + 2]; TRI[i + 2] = t; }   // face up whichever way the line runs
  soup(b, (v) => _c.copy(CORAL[3]).lerp(CORAL[0], 0.5 + 0.5 * N(v.x * 1.9, v.z * 1.9)).multiplyScalar(mix(0.6, 1, sm(-0.4, 0.35, v.y))), 0.24);
  for (const row of rows) for (let k = 0; k < per; k++) { const o = 1 + r() * 1.6, i = o | 0, f = o - i, p = row[i], q = row[Math.min(3, i + 1)], t = (r() - 0.5) * 1.6; stone(b, r, mix(p.x, q.x, f) + (row[0].z - row[3].z) / 4 * t * 0.6, mix(p.y, q.y, f) + 0.03, mix(p.z, q.z, f) - (row[0].x - row[3].x) / 4 * t * 0.6, 0.11 + 0.2 * r() * r()); }
}
const WOOD = C('#b7a991'), WOODD = C('#8f7f68'), ROOT = C('#7a5c42'), ROOTD = C('#5a4634');
/** A palm the sea has taken: its trunk from a torn root ball at (x, z), lying along (dx, dz), L m long. About 90 triangles. */
export function fallenPalm(b, H, r, x, z, dx, dz, L) {
  const pts = [], rad = []; for (let i = 0; i <= 4; i++) { const f = i / 4, q = 0.5 * Math.sin(f * 2.6), px = x + dx * L * f - dz * q, pz = z + dz * L * f + dx * q; pts.push(new V3(px, Math.max(H(px, pz) + 0.1, -0.45) + 0.12 * (1 - f), pz)); rad.push(0.24 - 0.11 * f); }
  b.add(S.tubeGeo(pts, rad, 6, true), null, (v) => _c.copy(WOODD).lerp(WOOD, 0.5 + 0.5 * Math.sin((v.x * dx + v.z * dz) * 9)));
  const p = pts[0]; b.add(S.unitIco, S.mat(p.x, p.y + 0.05, p.z, 0, r() * 6, 0, 0.42, 0.4, 0.42), ROOTD, { jitter: 0.3 });
  for (let k = 0; k < 8; k++) { const a = r() * TAU, e = 0.45 + r() * 0.5; b.add(S.tubeGeo([p, new V3(p.x - dx * (0.4 + e * 0.6) + dz * Math.sin(a) * e, p.y + Math.cos(a) * e, p.z - dz * (0.4 + e * 0.6) - dx * Math.sin(a) * e)], [0.05, 0.015], 3, false), null, ROOT); }
}
/** The roots of a palm at the beach edge, washed bare on the side of the sea (ax, az). About 110 triangles. */
export function bareRoots(b, H, r, x, z, ax, az, s = 1) {
  const y = H(x, z), a0 = Math.atan2(az, ax);
  for (let k = 0; k < 9; k++) {
    const a = a0 + (k - 4) * 0.42 + (r() - 0.5) * 0.3, L = s * (0.95 + r() * 0.8) * (1 - 0.09 * Math.abs(k - 4)), c = Math.cos(a), q = Math.sin(a), ex = x + c * L, ez = z + q * L;
    b.add(S.tubeGeo([new V3(x + c * 0.16 * s, y + 0.36 * s, z + q * 0.16 * s), new V3(x + c * L * 0.5, Math.max(y + 0.08, H(x + c * L * 0.5, z + q * L * 0.5) + 0.13), z + q * L * 0.5), new V3(ex, H(ex, ez) - 0.06, ez)], [0.075 * s, 0.05 * s, 0.02], 3, false), null, r() < 0.5 ? ROOT : ROOTD, { jitter: 0.2 });
  }
}
/** Drift along the storm line at (x, z), the shore running along (tx, tz): a few sticks and splinters. 6 triangles each. */
export function sticks(b, H, r, x, z, tx, tz, n) {
  for (let k = 0; k < n; k++) { const u = (r() - 0.5) * 2.2, w = (r() - 0.5) * 0.7, a = (r() - 0.5) * 1.1, L = 0.25 + r() * 0.65, c = Math.cos(a), s = Math.sin(a), px = x + tx * u - tz * w, pz = z + tz * u + tx * w, ex = (tx * c - tz * s) * L, ez = (tz * c + tx * s) * L; b.add(S.tubeGeo([new V3(px, H(px, pz) + 0.03, pz), new V3(px + ex, H(px + ex, pz + ez) + 0.04, pz + ez)], [0.035, 0.022], 3, false), null, r() < 0.6 ? WOOD : WOODD, { jitter: 0.25 }); }
}
const DEAD = new THREE.Color().setRGB(1.95, 0.62, 0.9), DEAD2 = new THREE.Color().setRGB(1.35, 0.46, 0.62);   // over the fern's greens: the brown of a dry frond
/** Dry fronds lying under the palms, n of them, thickest where the palms stand close (the library's fern, laid flat and browned). */
export function* deadFronds(K, r, n, room) {
  const P = []; for (const key of ['palm0', 'palm1', 'palm2', 'palm3']) { const l = K.sc.items.get(key) || []; for (let i = 0; i < l.length; i += 13) P.push([l[i], l[i + 2]]); }
  for (let t = 0, k = 0; t < n * 6 && k < n && P.length; t++) {
    if (K.pace.due()) { yield 'shore'; K.pace.resume(); }
    const p = P[(r() * P.length) | 0], near = P.reduce((a, q) => a + ((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 < 64), 0), a = r() * TAU, d = 0.9 + r() * 3, x = p[0] + Math.sin(a) * d, z = p[1] + Math.cos(a) * d; if (r() * 5 > near || K.H(x, z) < 1.2 || !room.free(x, z, 0.25)) continue;
    K.sc.addOn(K.H, 'fern', x, z, { ry: r() * TAU, s: 0.8 + r() * 0.6, sy: 0.22, c: r() < 0.6 ? DEAD : DEAD2 }); k++;
  }
}
/** What an island's shore work may stand on: free(x, z, r) false by anything built, planted, trodden or kept (spots: [[x, z, r], ...]); clearFlat drops the shells and weed that a plate would bury. */
export function shoreRoom(K, spots) {
  const G = new Map(), key = (x, z) => Math.floor(x / 4) * 65536 + Math.floor(z / 4), low = new Set(['seaweed', 'shell', 'pebbles', 'coconut']);
  for (const [k, l] of K.sc.items) if (!low.has(k)) for (let i = 0; i < l.length; i += 13) { const q = key(l[i], l[i + 2]); let c = G.get(q); if (!c) G.set(q, c = []); c.push(l[i], l[i + 2], /^palm/.test(k) ? 0.5 : S.footOf(k).r * l[i + 4]); }
  const obs = K.obstacles.slice();
  const free = (x, z, r) => {
    for (const q of spots) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < (q[2] + r) ** 2) return false;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = G.get(key(x + i * 4, z + j * 4)); if (c) for (let k = 0; k < c.length; k += 3) if ((c[k] - x) ** 2 + (c[k + 1] - z) ** 2 < (c[k + 2] + r) ** 2) return false; }
    for (const o of obs) if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + r + 0.3) ** 2) return false;
    for (const q of K.boxes) if (Math.hypot(q.x - x, q.z - z) < Math.hypot(q.hw, q.hd) + r + 0.6) return false;
    for (const w of K.walk) if (x > w.x0 - r - 1.5 && x < w.x1 + r + 1.5 && z > w.z0 - r - 1.5 && z < w.z1 + r + 1.5) return false;
    for (const d of K.docks) if (Math.hypot(d.x - x, d.z - z) < 16 + r) return false;
    return !onMarkedWay(x, z, r + 0.6);
  };
  const clearFlat = (x, z, r) => { for (const k of low) { const l = K.sc.items.get(k); if (l) for (let i = l.length - 13; i >= 0; i -= 13) if ((l[i] - x) ** 2 + (l[i + 2] - z) ** 2 < r * r) l.splice(i, 13); } };
  return { free, clearFlat };
}
/** The coast points of an island within `half` m of (x, z), in the order they run: [[x, z, nx, nz (inland)], ...], ds apart. */
export function stretch(pts, x, z, half) { const out = []; for (let i = 0; i < pts.length; i += 4) if (Math.hypot(pts[i] - x, pts[i + 1] - z) < half) out.push([pts[i], pts[i + 1], pts[i + 2], pts[i + 3]]); return out; }
/** A bed of beachrock along coast points c: rows of plates from the wash to the top of the wet sand, broken and gappy toward the ends. rock: pavement instead (bigger, flatter, with a lip over the beach). Returns the pools in its hollows: [[x, y, z, r], ...]. */
export function* beachrock(b, H, r, c, room, rock, pace) {
  const n = c.length, rows = rock ? [[-2.4, 0.1, 0.34], [0.2, 0.12, 0.42], [2.7, 0.16, 0.34]] : [[-2.3, 0.05, 0.18], [-0.6, 0.18, 0.14], [1.0, 0.24, 0.12], [2.5, 0.26, 0.08]], pools = [];   // [m inland of the waterline, back, lip]
  for (let k = 0; k < rows.length; k++) for (let i = k % 2; i < n; i += rock ? 1.5 : 1.2) {
    if (pace.due()) { yield 'shore'; pace.resume(); }
    const q = c[Math.min(n - 1, Math.round(i))], end = sm(0, 0.28, i / n) * sm(1, 0.72, i / n), L = (rock ? 3.2 : 2.3) * (0.75 + r() * 0.5), W = (rock ? 2.9 : 1.75) * (0.85 + r() * 0.35), o = rows[k][0] + (r() - 0.5) * 0.7, gap = r(), x = q[0] + q[2] * o, z = q[1] + q[3] * o;
    if (gap > 0.35 + 0.6 * end || N(q[0] * 0.16 + k, q[1] * 0.16) < -0.42 || !room.free(x, z, W * 0.5)) continue;
    room.clearFlat(x, z, W * 0.55);
    const up = r() < (rock ? 0.04 : 0.1) ? 0.35 + r() * 0.25 : 0;   // here and there one has been lifted and dropped on its neighbour
    const pool = rock && k === 1 && i > 2 && i < n - 3 && r() < 0.36 && H(x + q[2] * W / 2, z + q[3] * W / 2) < 0.75, y = plate(b, H, r, x, z, -q[2], -q[3], pool ? L + 0.5 : L, pool ? W + 0.4 : W, rows[k][1] + r() * 0.08 + up, rows[k][2] + r() * 0.08 + up * 0.3, 0, pool);
    if (pool) pools.push([x, y + 0.015, z, W * (0.24 + 0.06 * r())]);
  }
  return pools;
}

/** > 0 in a palm grove, < 0 in a clearing: groves 25 to 40 m through with open ground between them, near and far version alike. */
export const groveAt = (x, z) => N(x * 0.028 + 7, z * 0.028 - 2) + 0.35 * N(x * 0.09, z * 0.09);
export function shape(I) {
  const P = plan(I), P0 = plan(I, true), R = I.r * 1.6, ps = P.pass;
  function geo(x, z, out, fw = flatW) {
    const u = x - I.x, v = z - I.z, d = Math.hypot(u / 1.06, v) + 1e-6, sx = u / d / 1.06, cx = v / d, Rr = ringR(cx, sx);
    out.d = d; out.Rr = Rr; out.q = d - Rr; out.hw = fw(cx, sx); out.cx = cx; out.sx = sx; out.ap = fw === flatW && out.q < 0 ? apron(cx, sx) : 0; return out;
  }
  const _g = {}, KS = KEEP_SAND;
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z; if (dx * dx + dz * dz > R * R) return null;
    const ks = Math.hypot(dx - KS.x, dz - KS.z), w = 1 - sm(KS.r, KS.r + KS.fade, ks);
    if (w <= 0) return raw(x, z, P, flatW, true);
    const h0 = raw(x, z, P0, flatW0, false);
    return w >= 1 ? h0 : mix(raw(x, z, P, flatW, true), h0, w);
  }
  function raw(x, z, P, fw, gaps) {
    const g = geo(x, z, _g, fw), e = Math.abs(g.q) - g.hw - g.ap;
    let h = -0.55 + 0.22 * N(x * 0.05, z * 0.05);
    if (e > 0) h = g.q > 0 ? outer(e) + 0.8 * N(x * 0.03, z * 0.03) * sm(4, 30, e) : inner(e) + 0.4 * N(x * 0.04 + 3, z * 0.04);
    else {
      h += 0.15 * sm(-6, 0, e);
      if (g.ap > 0) h -= 0.75 * sm(-4, g.ap, -g.q - g.hw);   // the sand lobes shelve toward the lagoon
      // the lee flat is broken: shallow gaps across it (a dinghy at half tide, never a keel boat: the passage stays the one way in)
      const lee = gaps ? 1 - sm(0.25, 0.55, windward(g.cx, g.sx)) : 0;
      if (lee > 0) { const gap = sm(0.15, 0.5, N(g.cx * 6.5 + 3, g.sx * 6.5 + 1.7) + 0.3 * N(x * 0.05, z * 0.05)) * lee; if (gap > 0) h = mix(h, -1.7 + 0.25 * N(x * 0.1, z * 0.1), gap); }
    }
    if (g.q < -g.hw - g.ap - 20) { // coral heads in the lagoon (stay deep enough to sail over)
      const k = sm(0.62, 0.9, N(x * 0.045 + 5, z * 0.045 - 2));
      if (k > 0) h = Math.max(h, mix(h, -2.5 + 0.4 * N(x * 0.2, z * 0.2), k));
    }
    // islets: local frame along the ring, bent to follow its curve
    if (Math.abs(g.q) < 60) for (let i = 0; i < P.islets.length; i++) {
      const s = P.islets[i], ex = x - s.cx, ez = z - s.cz; if (ex * ex + ez * ez > s.reach2) continue;
      const da = ex * s.tx + ez * s.tz; let ac = ex * s.nx + ez * s.nz + (da * da) / (2 * s.R);
      if (s.hook) ac += Math.abs(s.hook) * s.w * Math.max(0, Math.sign(s.hook) * da / s.len - 0.3) ** 2 * 1.6;
      const m = 1 - (da / s.len) ** 2 - (ac / s.w) ** 2 + (s.rough || 0.12) * N(x * 0.035 + s.a, z * 0.035);
      if (m > -0.25) {
        const land = -0.55 + (s.hmax + 0.6) * Math.pow(sm(-0.05, 0.7, m), 0.85) + 0.35 * fbm(x * 0.06, z * 0.06, 2) * sm(0.3, 0.7, m);
        if (land > h) h = land;
      }
    }
    // the passage: a deep, clean cut through the ring
    if (Math.abs(g.q) < 140) {
      const ex = x - ps.cx, ez = z - ps.cz, dp = Math.abs(ex * ps.tx + ez * ps.tz);
      if (dp < 70 && ex * ps.nx + ez * ps.nz > -150) { const w = 1 - sm(15, 34, dp + 4 * N(x * 0.05, z * 0.05)); h = mix(h, Math.min(h, -5.6 + 0.4 * N(x * 0.1, z * 0.1)), w); }
    }
    return edgeBlend(h, g.d, I.r);
  }
  const paint = makeGroundPainter({ sand: '#f5e3b6', sandHi: '#fbf0d2', wet: '#cfb383', shallow: '#f0e1b8', reef: '#d9c49a', deep: '#9a9886', soil: '#c2aa80', beach: 14, beachMax: 2.4, grass: '#86c46a', grassDark: '#5aa458' });
  // a coral islet has no lawn: over the painter's green (which says where the beach ends) go blown sand, brown litter under the palms and thin dry turf in the clearings
  const DRY = S.C('#f0dfb4'), LIT = S.C('#b39a6e'), LITD = S.C('#8d7450'), TURF = S.C('#a3ad68'), TURFD = S.C('#7f9a54'), DRIFT = S.C('#7d6a4e'), PALE = S.C('#f2e5c3'), SCOUR = S.C('#9c9079'), CREST = S.C('#c58f82'), tl = new THREE.Color(), tq = new THREE.Color();
  const rubble = S.C('#b89a78'), coral = S.C('#d89a8a'), algae = S.C('#8a9a5a'), land = landPaint(LAND);   // land: the copra yard, the garden pit and the paths (land-palmring.js)
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h > 0.7) {
      const k = sm(-0.1, 0.12, out.g - out.r), f = N(x * 0.5 + 2, z * 0.5), n = N(x * 0.12, z * 0.12 + 7);
      if (k > 0) {
        const g = groveAt(x, z), turf = sm(0.02, 0.5, 0.6 * n - 0.55 * g + 0.22 * (h - 2.2) + 0.28 * f);
        tl.copy(DRY).lerp(tq.copy(LIT).lerp(LITD, 0.5 + 0.6 * f), sm(-0.25, 0.4, g + 0.35 * n + 0.3 * f) * 0.85).lerp(tq.copy(TURF).lerp(TURFD, sm(-0.3, 0.5, n - 0.4 * f)), turf * 0.8);
        out.lerp(tl, k);
      }
      if (k < 0.6 && h > 1.3 && h < 1.8) { const w = Math.max(0, 1 - Math.abs(h - 1.55 - 0.15 * n) / 0.13) * sm(-0.1, 0.5, f + 0.5 * n) * 0.5; if (w > 0) out.lerp(DRIFT, w * (1 - k)); }   // the winter storms' line of drift, above the tide's own
    }
    if (h < -0.2 && h > -3.5) { // reef flat and coral heads: rubble, pink coral and algae patches
      const g = geo(x, z, _g);
      if (Math.abs(g.q) < g.hw + 6 || (h > -3 && g.q < -g.hw - g.ap - 20)) {
        const n = N(x * 0.09, z * 0.09), n2 = N(x * 0.3 + 4, z * 0.3);
        const k = g.ap > 0 ? sm(g.hw + 6, g.hw - 14, Math.abs(g.q) + 9 * n) : 1;   // the lee's coral thins out into the sand lobes
        out.lerp(rubble, (0.45 + 0.2 * n) * k).lerp(coral, sm(0.2, 0.6, n2) * 0.45 * k).lerp(algae, sm(0.3, 0.7, -n) * 0.4 * k);
        if (g.q > 0 && Math.abs(g.q - g.hw + 7) < 7) out.lerp(CREST, sm(7, 2, Math.abs(g.q - g.hw + 7) + 3 * n2) * 0.38 * windward(g.cx, g.sx));   // the hard pink rim the swell breaks on
        if (h > -1.1) for (const s of P.islets) {   // sand carried round each motu's ends into a tail that bends toward the lagoon, the flat scoured down to its rubble beside it
          const ex = x - s.cx, ez = z - s.cz; if (ex * ex + ez * ez > s.reach2 * 1.35) continue;
          const da = Math.abs(ex * s.tx + ez * s.tz), e = (da - s.len * 0.8) / (s.len * 0.2 + 34); if (e < 0 || e > 1) continue;
          const ac = ex * s.nx + ez * s.nz + da * da / (2 * s.R) + 30 * e * e + 3 * n, w = s.w * 0.62 * (1 - e) + 2.5, d = Math.abs(ac) / w;
          if (d < 1.7) out.lerp(PALE, sm(1.05, 0.55, d + 0.15 * n2) * (1 - e * e) * 0.85).lerp(SCOUR, sm(1.0, 1.25, d) * sm(1.7, 1.35, d) * (1 - e) * 0.4);
        }
      }
    }
    return land(x, z, h, ny, out);
  }
  return { height, color, plan: P };
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height, P = shp.plan;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 340 });
  const { sc, rng, obstacles } = K;
  // dock on the passage islet, lagoon side: axis chosen closest to "toward the centre"
  const s0 = P.islets[0], cx = s0.cx, cz = s0.cz;
  const tx = I.x - cx, tz = I.z - cz, dir = Math.abs(tx) > Math.abs(tz) ? (tx > 0 ? 'e' : 'w') : (tz > 0 ? 's' : 'n');
  const dv = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[dir];
  let rx = cx, rz = cz; for (let i = 0; i < 120 && H(rx, rz) > 0.55; i++) { rx += dv[0]; rz += dv[1]; }
  // Phase 9 (isles): long enough that the water alongside the head is 3 m deep at the lowest spring tide (LAT, 1.15 m under the
  // mean level), so every boat but the racing yacht (2.65 m) lies there at any tide (tests/dock/depths-node.mjs)
  const deepAt = (L) => { const a = L + 2 - 1.5, px = -dv[1], pz = dv[0]; return Math.max(H(rx + dv[0] * a + px * 4.3, rz + dv[1] * a + pz * 4.3), H(rx + dv[0] * a - px * 4.3, rz + dv[1] * a - pz * 4.3)); };
  let len = 6; while (len < 70 && (H(rx + dv[0] * len, rz + dv[1] * len) > -2.4 || deepAt(len) > -1.15 - DOCK_LAT)) len += 1;
  const dk = yield* S.addDockSteps(K.builder, rng, H, rx - dv[0] * 2, rz - dv[1] * 2, dir, len + 4);
  K.walk.push(...dk.walk); K.docks.push(dk.dock); obstacles.push(...dk.obstacles);
  const nearDock = (x, z) => { const a = Math.max(-4, Math.min(len + 4, (x - rx) * dv[0] + (z - rz) * dv[1])); return Math.hypot(x - rx - dv[0] * a, z - rz - dv[1] * a) < 7; };
  yield 'dock';

  const sw = yield* S.swashMesh(K.lines, H, { skip: nearDock, pace: K.pace }); if (sw) K.group.add(sw);
  yield 'swash';
  yield* S.dressShore(sc, K.lines, { pace: K.pace, rng, H, obstacles, anchors: K.anchors, skip: nearDock, rocks: 0.35, rockBias: -0.3, coconuts: true, grass: 'dunegrass', grassH: 1.2, grassK: 0.35,
    rockCols: ['#d8cbb0', '#c9bca0', '#bfb59f', '#e0d6c0'], seed: 3 });
  yield 'shore';

  // islet vegetation in zones (Phase 9): palm groves on the crown and the lagoon side with clearings between them, a hedge of salt
  // scrub on the ocean side facing the surf, grass and flowers in the clearings; the windward motus are thick with palms, the lee
  // ones thin. grove(x, z): > 0 in a grove, < 0 in a clearing
  const palms = [], grove = groveAt;
  for (const s of P.islets) {
    const scx = s.cx, scz = s.cz, ext = s.len + 10;
    const box = { x0: scx - ext, x1: scx + ext, z0: scz - ext, z1: scz + ext };
    const area = s.len * s.w, sea = (x, z) => ((x - scx) * s.nx + (z - scz) * s.nz) / s.w;   // across the motu: > 0 toward the ocean
    const palmBias = (x, z) => (0.03 + 0.97 * sm(-0.12, 0.3, grove(x, z))) * sm(0.8, 0.25, sea(x, z)) * mix(0.55, 1, s.wind);   // (0.03: a few palms stand alone)
    const scrubBias = (x, z) => Math.max(sm(0.0, 0.6, sea(x, z)), 0.35 * sm(0.1, -0.4, grove(x, z)));
    const clearBias = (x, z) => 0.25 + 0.75 * sm(0.1, -0.35, grove(x, z));
    yield* S.scatterLand(sc, rng, box, Math.round(area / 95 * mix(0.6, 1.15, s.wind)), 5000, H, (x, z, h) => {
      if (h < 0.8 || nearDock(x, z) || palms.some((p) => { const q = grove(x, z) > 0.25 ? 3.2 : 4.6; return Math.abs(p.x - x) < q && Math.abs(p.z - z) < q; })) return null;
      const gx = H(x + 1.5, z) - H(x - 1.5, z), gz = H(x, z + 1.5) - H(x, z - 1.5);
      const p = { key: 'palm' + ((rng() * 4) | 0), ry: Math.atan2(-gz, gx) + (rng() - 0.5) * 1.4, s: 0.78 + rng() * 0.36 + 0.3 * sm(0.1, 0.6, grove(x, z)), dy: -0.1 };   // the tall old palms in the heart of a grove, young ones round it
      palms.push({ x, z, y: h, s: p.s }); obstacles.push({ x, z, r: 0.45 }); return p;
    }, undefined, { bias: palmBias });
    yield* S.scatterLand(sc, rng, box, Math.round(area / 140), 4000, H, (x, z, h) => (h < 1.4 || nearDock(x, z) ? null : { key: rng() < 0.6 ? 'shrubA' : 'shrubB', ry: rng() * TAU, s: 0.7 + rng() * 0.7 }), undefined, { bias: scrubBias });
    yield* S.scatterLand(sc, rng, box, Math.round(area / 120), 3000, H, (x, z, h) => (h < 1.6 ? null : { key: 'fern', ry: rng() * TAU, s: 0.8 + rng() * 0.6 }), undefined, { bias: palmBias });
    yield* S.scatterLand(sc, rng, box, Math.round(area / 45), 5000, H, (x, z, h) => (h < 1.1 || nearDock(x, z) ? null : { key: rng() < 0.75 ? 'grass' : 'flowers', ry: rng() * TAU, s: 0.8 + rng() * 0.6 }), undefined, { bias: clearBias });
    yield 'islet';
  }
  // the landmark you steer for from outside the reef: a stand of old, very tall palms on the crown of the windward motu, leaning
  // away from the trade wind, over the canopy of the rest
  { const s = P.islets.reduce((a, b) => (b.wind * b.len > a.wind * a.len ? b : a)), lean = Math.atan2(-WS, -WC);
    for (let k = 0, n = 0; k < 60 && n < 9; k++) {
      const da = (rng() - 0.5) * s.len * 0.5, ac = (rng() - 0.6) * s.w * 0.5, x = s.cx + s.tx * da + s.nx * ac, z = s.cz + s.tz * da + s.nz * ac, h = H(x, z);
      if (h < 1.6 || palms.some((p) => Math.hypot(p.x - x, p.z - z) < 3.2)) continue;
      const sz = 1.45 + rng() * 0.35; sc.add('palm' + ((rng() * 4) | 0), x, h - 0.15, z, { ry: lean + (rng() - 0.5) * 0.5, s: sz, tilt: 0.1, c: S.C('#ffffff') });
      palms.push({ x, z, y: h, s: sz }); obstacles.push({ x, z, r: 0.5 }); n++;
    }
    K.anchors.tallPalms = { x: s.cx, z: s.cz };
  }
  // litter under the palms: fallen coconuts in twos and threes, a few split open, and a dry frond or two (their own random sequence, so nothing else moves)
  const lit = mulberry(6113);
  for (const p of palms) {
    const n = 1 + ((lit() * 4) | 0);
    for (let i = 0; i < n; i++) {
      const a = lit() * TAU, d = 0.7 + lit() * 2.6, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, h = H(x, z);
      if (h < 0.7 || nearDock(x, z)) continue;
      sc.add('coconut', x, h - 0.03, z, { ry: lit() * 6, s: 0.9 + lit() * 0.35, c: S.C(lit() < 0.3 ? '#e6d6a8' : '#ffffff') });
      if (lit() < 0.35) sc.add('coconut', x + 0.22, H(x + 0.22, z + 0.1) - 0.03, z + 0.1, { ry: lit() * 6, s: 0.8 + lit() * 0.3 });
    }
    if (lit() < 0.5) { const a = lit() * TAU, x = p.x + Math.cos(a) * (1.6 + lit() * 1.5), z = p.z + Math.sin(a) * 2, h = H(x, z); if (h > 0.7 && !nearDock(x, z)) sc.add('fern', x, h, z, { ry: lit() * TAU, s: 0.5 + lit() * 0.3 }); }
  }
  yield 'litter';
  K.anchors.lagoon = { x: I.x, z: I.z, r: 200 };
  K.anchors.passage = { x: P.pass.cx, z: P.pass.cz, heading: P.thP + Math.PI };
  K.landmarks.push({ name: 'Palm Ring lagoon', x: I.x, y: 0, z: I.z }, { name: 'Palm Ring passage', x: K.anchors.passage.x, y: 0, z: K.anchors.passage.z },
    { name: 'Palm Ring dock', x: dk.dock.x, y: dk.dock.y, z: dk.dock.z });

  yield 'veg';
  yield* dropOverCuts(K);          // islands/landform.js: nothing left standing in the air over a cliff-dive pool or a carve
  S.onFinishIsland(shoreWork);   // (added here, not when the module loads, so it runs after the trails, the worked land and the plants)
  return yield* S.finishIsland(K, null);   // the far version comes from buildFar
}

// Where the shore work lies, by motu (plan() islets), f along it (-1..1), side (1 ocean, -1 lagoon) and half its length (m). The dock, the pass and
// the Blue Bowl, the Cross stone, the reef edge hut and the frigatebirds' trees keep their ground (SPOTS, and shoreRoom for all that is built).
const SHORE = {
  beds: [{ m: 0, f: -0.4, side: 1, half: 17 }, { m: 1, f: 0.3, side: 1, half: 19 }, { m: 2, f: -0.1, side: 1, half: 24 }, { m: 3, f: -0.35, side: -1, half: 14 }, { m: 4, f: -0.1, side: 1, half: 18 }, { m: 5, f: 0.1, side: 1, half: 13 }],
  rock: [{ m: 1, f: 0.86, side: 1, half: 13 }, { m: 2, f: 0.3, side: 1, half: 14 }, { m: 3, f: 0.55, side: 1, half: 14 }],
  banks: [{ m: 0, f: 0.05, half: 24, off: 7 }, { m: 1, f: -0.05, half: 24, off: 8 }, { m: 2, f: -0.5, half: 27, off: 8 }, { m: 2, f: 0.12, half: 22, off: 10 }, { m: 3, f: 0.05, half: 26, off: 8 }, { m: 4, f: 0.12, half: 18, off: 7 }],
};
const SPOTS = [[1957, -1033, 8], [1756, -1093, 24], [1978.5, -1574, 18], [1975, -1562, 13], [2182, -1255, 17], [2168, -1228, 7]];
function* shoreWork(K) {
  if (K.I.id !== 'atoll') return;
  const { H, sc, builder: b, pace } = K, P = K.shape.plan, r = mulberry(90121), room = shoreRoom(K, SPOTS), due = () => pace.due(); yield 'shore'; pace.resume();
  const pts = yield* S.coastPointsG(K.lines, H, 1.9, 20, K.pace); yield 'shore'; pace.resume();
  const edge = ({ m, f, side }) => { const s = P.islets[m], da = f * s.len; let x, z; for (let d = 0; d < 70; d += 0.5) { const o = side * d - da * da / (2 * s.R); x = s.cx + s.tx * da + s.nx * o; z = s.cz + s.tz * da + s.nz * o; if (H(x, z) < 0) break; } return [x, z]; };
  for (const rock of [false, true]) for (const q of rock ? SHORE.rock : SHORE.beds) {
    const pools = yield* beachrock(b, H, r, stretch(pts, ...edge(q), q.half), room, rock, pace);
    for (const [x, y, z, s] of pools) sc.add('pool', x, y, z, { s, ry: r() * TAU });
  }
  for (const q of SHORE.banks) {   // the ramparts stand off the ocean beach with a strip of quiet water behind them
    const c = stretch(pts, ...edge({ ...q, side: 1 }), q.half).map(([x, z, nx, nz]) => { const o = q.off + 1.6 * N(x * 0.06, z * 0.06); return [x - nx * o, z - nz * o, nx, nz]; });
    let run = []; const lay = () => { if (run.length > 5) rampart(b, H, r, run, 0.95, 2.1, 7); run = []; };
    for (const p of c) { if (due()) { yield 'shore'; pace.resume(); } const y = H(p[0], p[1]); if (y > -1 && y < 0.1 && room.free(p[0], p[1], 2) && N(p[0] * 0.09 + 3, p[1] * 0.09) > -0.5 && (!run.length || Math.hypot(p[0] - run[run.length - 1][0], p[1] - run[run.length - 1][1]) < 4)) run.push(p); else lay(); }
    lay(); if (due()) { yield 'shore'; pace.resume(); }
  }
  // storm blocks on the weather flat, most of them back from the edge that they came from, a big one here and there with its own litter of stones
  for (let k = 0, n = 0; k < 900 && n < 46; k++) {
    if (due()) { yield 'shore'; pace.resume(); }
    const a = r() * TAU, cx = Math.cos(a), sx = Math.sin(a), w = windward(cx, sx), u = r(), s = 0.45 + 1.5 * u * u * u, keep = r(), o = 8 + r() * r() * 40; if (keep > w * w) continue;
    const R = ringR(cx, sx) + flatW(cx, sx) - o, x = K.I.x + sx * R * 1.06, z = K.I.z + cx * R, y = H(x, z);
    if (!(y > -1 && y < -0.2) || N(x * 0.02 + 5, z * 0.02) < -0.25 || !room.free(x, z, s + 1)) continue;
    const R2 = block(b, H, r, x, z, s, s > 1 ? 0.5 : 0); if (s > 0.7) { K.obstacles.push({ x, z, r: R2 * 0.95 }); (K.stones ||= []).push([x, H(x, z) + s * 0.3, z, 0, R2 * 0.9, s * 0.75, R2 * 0.9]); }
    for (let i = 0; i < (s > 1 ? 7 : 2); i++) { const q = r() * TAU, d = s * (1.2 + r() * 1.2), px = x + Math.sin(q) * d, pz = z + Math.cos(q) * d; stone(b, r, px, H(px, pz) + 0.06, pz, 0.16 + 0.2 * r()); }
    n++;
  }
  // the drift: sticks along the storm line, thickest on the weather side, a few drowned palms, and roots bare where the beach has gone back
  let logs = 0;
  for (let i = 0; i < pts.length; i += 4) {
    if (due()) { yield 'shore'; pace.resume(); }
    const x = pts[i], z = pts[i + 1], nx = pts[i + 2], nz = pts[i + 3], q = r(), q2 = r(), dl = Math.hypot(x - K.I.x, z - K.I.z) || 1, out = -(nx * (x - K.I.x) + nz * (z - K.I.z)) / dl; if (N(x * 0.05 + 9, z * 0.05) < 0.05 || q > (out > 0 ? 0.6 : 0.22)) continue;
    let d = 0; for (let s = 1.5; s < 12; s += 0.5) if (H(x + nx * s, z + nz * s) > 1.45) { d = s; break; } if (!d) continue;
    const px = x + nx * d, pz = z + nz * d; if (!room.free(px, pz, 0.5)) continue;
    sticks(b, H, r, px, pz, -nz, nx, 2 + ((r() * 3) | 0));
    if (q2 < 0.07 && logs < 9 && room.free(px, pz, 1.2)) { const lx = px - nx * 0.9, lz = pz - nz * 0.9; sc.addOn(H, 'driftwood', lx, lz, { dy: -0.05, ry: Math.atan2(nx, nz) + (r() - 0.5) * 0.4, s: 1.1 + r() * 0.6 }); logs++; }
  }
  let down = 0;
  for (const key of ['palm0', 'palm1', 'palm2', 'palm3']) { const l = sc.items.get(key) || []; for (let i = 0; i < l.length; i += 13) {
    if (due()) { yield 'shore'; pace.resume(); }
    const x = l[i], z = l[i + 2], y = H(x, z); if (y > 1.75) continue;
    const n = [0, 0]; S.inland(H, x, z, n, 1.6); if (H(x - n[0] * 7, z - n[1] * 7) > 0.5 || onMarkedWay(x, z, 1)) continue;
    bareRoots(b, H, r, x, z, -n[0], -n[1], 0.85 + 0.3 * l[i + 4]);
    const fx = x - n[0] * 2 + n[1] * 5, fz = z - n[1] * 2 - n[0] * 5; if (down < 5 && r() < 0.3 && room.free(fx - n[0] * 2.5, fz - n[1] * 2.5, 2.6)) { const a = (r() - 0.5) * 0.9, c = Math.cos(a), s = Math.sin(a); fallenPalm(b, H, r, fx, fz, -n[0] * c + n[1] * s, -n[1] * c - n[0] * s, 5 + r() * 2.5); down++; }
  } }
  yield* deadFronds(K, r, 45, room);
}

/** Far version (A builds it once when the island comes into view; the terrain tiles draw the land): surf and palms. */
export function buildFar(I, ctx) { return S.runToEnd(farOnly(I)); }
function* farOnly(I) {
  const shp = shape(I), H = shp.height, P = shp.plan;
  const { lines } = yield* S.traceLines(H, I, 340, 10);
  // far palms where the near groves stand and as many (they were five to a motu, evenly spaced, with 200 more of the default far fur along the rims), thinned toward the lee as the near ones are
  const palms = [], r = mulberry(4177);
  for (const s of P.islets) for (let k = 0, n = 0, want = Math.round(s.len * s.w / 98 * mix(0.6, 1.15, s.wind)); k < 900 && n < want; k++) {
    const th = s.th + (r() - 0.5) * 1.8 * s.len / s.R, R = s.R + (r() - 0.6) * 1.2 * s.w, x = I.x + Math.sin(th) * R, z = I.z + Math.cos(th) * R, y = H(x, z), g = groveAt(x, z);
    if (!(y > 1.1) || g < 0.05 || palms.some((p) => Math.hypot(p.x - x, p.z - z) < 3.6)) continue;
    palms.push({ x, z, y, s: 1.4 + 0.45 * r() + 0.55 * sm(0.1, 0.6, g) }); n++;
  }
  const fp = S.farProps(palms, 'palm'); fp.userData.trees = palms.length;
  return addFarLand(yield* S.farIsland(I, shp, { lines, fur: false, extra: [fp] }), I, H, LAND);
}

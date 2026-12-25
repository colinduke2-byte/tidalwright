// Tidewright: the little boatyards of the home islands, drawn. shoreyards.js puts them in the game; island-yards.js says what each one sells.
//   Palm Ring (atoll)        an outrigger hull on palm-log cradles by a palm-thatched canoe house, her float and booms being lashed
//   Emberpeak (volcano)      a heavy smack in frame on the bench of lava rock, a tarred lean-to on dry stone, sheerlegs over the bluff
//   Tangle Isles (mangrove)  a skiff bottom up being caulked, a reed roof on stilts, mangrove poles, a tar pot
//   Lantern Cays (cays)      a launch on her cradle at the head of the slip, half painted, a limewashed shed with blue doors
//   Whalebone (whalebone)    a hull planked and half coppered, lying broadside to the shore, a shed of whale ribs and sailcloth
// A yard's own frame: +z to the water, +x as town-kit's Poly turns it (on the right hand of somebody looking in from the sea). Every
// piece stands on the ground under it (gl), so nothing floats on a slope and no ground is changed.
// Pure: YARD_SITES, yardFrame(site, H), drawYard(K, id, S), yardColliders(id, S), yardSpots(id, S).
import * as THREE from 'three';
import { lin, hash, PAL, prop } from './town-kit.js';
import { FORMS, KIT } from './npcboats.js';

const { skin } = KIT, V3 = THREE.Vector3;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const C = { fresh: lin('#cf9f66'), frame: lin('#b07c48'), oak: lin('#8f633c'), palm: lin('#8d7a5e'), thatch: lin('#b3a06f'), reed: lin('#a3975f'), reedD: lin('#7a7040'), lava: lin('#4a4442'), lavaL: lin('#6a5a52'), tar: lin('#37312e'), lime: lin('#efe9da'), blue: lin('#3f77a8'),
  bone: lin('#e9e2cf'), sail: lin('#e6dcc2'), copper: lin('#5f9a86'), copperL: lin('#cf7d48'), red: lin('#b8483a'), white: lin('#f0ebdd'), yellow: lin('#ffd27a'), ember: lin('#ff8a3a'), shaving: lin('#e6c48e'), brick: lin('#8a5a48'), coir: lin('#c9a86a'), steel: lin('#aab3b8'), bark: lin('#6a5040'), mang: lin('#8a5f48') };

/** Where each yard stands: x, z its middle, ry its way to the water. path: the trodden way from the landing, in the island's LAND.paths. */
export const YARD_SITES = {
  atoll: { x: 2001, z: -1563.3, ry: 2.92 },
  volcano: { x: -2914.5, z: 1688, ry: -0.907 },
  mangrove: { x: 2281, z: 2396, ry: -1.27 },
  cays: { x: 4295.6, z: -280.5, ry: -0.15 },
  whalebone: { x: 438, z: 5767, ry: 5.2 },
};
/** The yard's frame on the ground H(x, z): S.y the ground at its middle, gl(lx, lz) the ground in the frame. */
export function yardFrame(site, H) {
  const { x, z, ry } = site, cs = Math.cos(ry), sn = Math.sin(ry), y = H(x, z);
  return { x, z, ry, y, gl: (lx, lz) => H(x + lx * cs + lz * sn, z - lx * sn + lz * cs) - y, at: (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs] };
}

// ═════════════════════════════ the boat being built ═════════════════════════════
/** A hull of npcboats.js FORMS, as far as she has got. o: form, s (size), x, z, ry, y (under her keel), pitch, over (bottom up); frames; ext: how far
 *  the ribs stand above the planking line; plank(j, n, u) -> her planking's colour there, or null where she is still open; rib(i): there is a rib. */
function hull(Y, o) { const g = hullSteps(Y, o); let r = g.next(); while (!r.done) r = g.next(); return r.value; }
function* hullSteps(Y, o) {   // (a few strakes or ribs at a time)
  const { P } = Y, F = FORMS[o.form], s = o.s ?? 1, n = o.rows ?? 9, kd = (o.keel ?? 0.16);
  const kMid = F.keel(0.5), base = o.over ? F.sheer(0.5) : -kMid + kd / s;
  const M = new THREE.Matrix4().compose(new V3(o.x, o.y + base * s, o.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.pitch || 0, o.ry || 0, o.over ? Math.PI : 0, 'YXZ')), new V3(s, s, s));
  const Q = (v) => { const p = v.clone().applyMatrix4(M); return [p.x, p.y, p.z]; }, kj = (j) => (j / n) ** 1.7;
  const S = (u, k, sx, off = 0) => skin(F, u, lerp(F.keel(u), F.sheer(u), Math.min(1, k)), sx, off);
  const face = (a, b, c, d, out, colO, colI) => { const u = new V3().subVectors(b, a), v = new V3().subVectors(c, a), nn = u.cross(v), A = [a, b, c, d].map(Q); let flip = nn.dot(out) < 0; if (!flip) { P.quad(A[0], A[1], A[2], A[3], colO); P.quad(A[3], A[2], A[1], A[0], colI); } else { P.quad(A[3], A[2], A[1], A[0], colO); P.quad(A[0], A[1], A[2], A[3], colI); } };
  // planking: strakes laid from the keel up, each lapped a little over the one below
  const U = o.U ?? 14, us = Array.from({ length: U + 1 }, (_, i) => { const t = i / U; return F.sharp ? t : t < 0.55 ? t : 0.55 + 0.45 * (1 - (1 - (t - 0.55) / 0.45) ** 1.35); });
  if (o.plank) for (let j = 0; j < n; j++) for (let i = 0; i < U; i++) {
    if (!i && j) yield;
    const c = o.plank(j, n, (us[i] + us[i + 1]) / 2); if (!c) continue;
    for (const sx of [1, -1]) { const lap = 0.02 / s, k0 = kj(j), k1 = kj(j + 1), a = S(us[i], k0, sx, j ? lap * Math.min(1, F.half(us[i]) * 6) : 0), b = S(us[i + 1], k0, sx, j ? lap * Math.min(1, F.half(us[i + 1]) * 6) : 0), cc = S(us[i + 1], k1, sx), d = S(us[i], k1, sx);
      const v = 0.93 + 0.12 * hash(j, sx + 2, o.seed ?? 1); face(a, b, cc, d, new V3(sx, -0.6 * (1 - k0), 0), mul(c, v), mul(o.inner ?? C.frame, 0.72));
      if (j && o.plank(j - 1, n, (us[i] + us[i + 1]) / 2)) face(S(us[i], k0, sx), S(us[i + 1], k0, sx), b, a, new V3(0, -1, 0), mul(c, 0.55), mul(c, 0.55)); }   // the lap closed underneath
  }
  // ribs, with their floors across the keel
  const N = o.frames ?? 11, ks = [0.0, 0.02, 0.08, 0.22, 0.45, 0.72, 1];
  for (let i = 0; i < N; i++) { if (i % 3 === 0) yield; const u = lerp(0.05, 0.93, i / (N - 1)); if (o.rib && !o.rib(i)) continue; const t = (o.ribT ?? 0.085), c = mul(C.frame, 0.86 + 0.3 * hash(i, 3, o.seed ?? 1));
    for (const sx of [1, -1]) { let p = null; for (const k of ks) { const v = S(u, k, sx, -0.045 / s); if (v.x * sx < 0.03) v.x = sx * 0.03; const q = Q(v); if (p) P.beam(p, q, t, c, t * 0.8); p = q; } if (o.ext) { const v = S(u, 1, sx, -0.045 / s), w = v.clone(); w.y += (o.ext * (0.7 + 0.6 * hash(i, sx + 4))) / s; w.x += sx * 0.02; P.beam(Q(v), Q(w), t, c, t * 0.8); } }
    { const a = S(u, 0.07, 1, -0.05 / s), b = S(u, 0.07, -1, -0.05 / s); if (a.x > 0.12) P.beam(Q(a), Q(b), t, mul(c, 0.9), t * 1.3); } }
  // keel, stem and sternpost, transom
  yield;
  const kc = o.keelCol ?? C.oak; { let p = null; for (let i = 0; i <= 8; i++) { const u = lerp(F.sharp ? 0.02 : 0, 0.985, i / 8), v = S(u, 0, 1); v.x = 0; v.y -= kd / 2 / s; const q = Q(v); if (p) P.beam(p, q, 0.13, kc, kd + 0.04); p = q; } }
  for (const u of F.sharp ? [0, 1] : [1]) { let p = null; for (let i = 0; i <= 5; i++) { const v = S(u, i / 5, 1); v.x = 0; v.z += (u ? 1 : -1) * 0.03 / s; if (i === 5) v.y += (o.stem ?? 0.14) / s; const q = Q(v); if (p) P.beam(p, q, 0.12, mul(kc, 1.08), 0.16); p = q; } }
  if (!F.sharp) { const R = 5; for (let j = 0; j < R; j++) { const c = o.transom ?? C.fresh, a = S(0, kj(n * j / R), 1), b = S(0, kj(n * (j + 1) / R), 1), a2 = a.clone(), b2 = b.clone(); a2.x *= -1; b2.x *= -1; face(a, b, b2, a2, new V3(0, 0, -1), mul(c, 0.92 + 0.1 * (j % 2)), mul(C.frame, 0.75)); } P.beam(Q(new V3(0, F.keel(0), S(0, 0, 1).z - 0.05)), Q(new V3(0, F.sheer(0) + 0.05, S(0, 1, 1).z - 0.05)), 0.12, kc, 0.14); }
  yield;
  // battens (ribbands) bent round her where the planks are still to come, or the finished rail
  for (const k of o.battens ?? []) for (const sx of [1, -1]) { let p = null; for (let i = 0; i <= 10; i++) { const v = S(lerp(F.sharp ? 0.03 : 0, 0.985, i / 10), k, sx, 0.03 / s), q = Q(v); if (p) P.beam(p, q, 0.04, C.fresh, 0.07); p = q; } }
  if (o.rail) for (const sx of [1, -1]) { let p = null; for (let i = 0; i <= 12; i++) { const v = S(lerp(F.sharp ? 0.01 : 0, 0.99, i / 12), 1, sx, 0.015); v.y += 0.02; const q = Q(v); if (p) P.beam(p, q, 0.11, o.rail, 0.07); p = q; } }
  return { F, s, Q, S, len: F.len * s, beam: F.beam * s };
}
/** Keel blocks: timbers laid crosswise from the ground up to her keel at u; and shores, from the ground out beside her to her side. */
function blocks(Y, h, us, w = 0.75) {
  const { P, gl } = Y;
  for (const [i, u] of us.entries()) { const v = h.S(u, 0, 1); v.x = 0; const p = h.Q(v), top = p[1] - 0.2, g0 = Math.min(gl(p[0], p[2]), gl(p[0] + 0.3, p[2]), gl(p[0] - 0.3, p[2])) - 0.08; let y = g0, k = 0; while (y < top - 0.02) { const t = Math.min(0.22, top - y); P.box(p[0], y + t / 2, p[2], (k % 2 ? 0.26 : w) , t * 0.98, (k % 2 ? w : 0.26), mul(C.oak, 0.75 + 0.35 * hash(i, k)), { ry: 0.04 * (hash(i, k, 2) - 0.5) + (Y.hry || 0) }); y += t; k++; } }
}
function shores(Y, h, us, k = 0.72, out = 0.85, sides = [1, -1]) {
  const { P, gl } = Y;
  for (const u of us) for (const sx of sides) { const a = h.Q(h.S(u, k, sx, 0.05)), c = h.Q(new V3(0, h.F.keel(u), h.S(u, k, 1).z)), dx = a[0] - c[0], dz = a[2] - c[2], L = Math.hypot(dx, dz) || 1, f = [a[0] + dx / L * out, 0, a[2] + dz / L * out]; f[1] = gl(f[0], f[2]) - 0.05;
    P.beam(f, a, 0.1, mul(C.oak, 0.9 + 0.3 * hash(u * 9, sx))); P.box(f[0], f[1] + 0.04, f[2], 0.42, 0.09, 0.3, PAL.woodD, { ry: Math.atan2(dx, dz) }); P.box(a[0], a[1], a[2], 0.2, 0.2, 0.08, C.fresh, { ry: Math.atan2(dx, dz) }); }
}

/** Laid thatch: courses of narrow leaves with ragged tips from the eave (z0, y0) up to the ridge (z1, y1), x0..x1, a plain dark underside. */
function thatch(P, x0, x1, z0, y0, z1, y1, courses, col, seed) {
  const n = Math.round((x1 - x0) / 0.2), sgn = z1 > z0 ? -1 : 1, at = (x, t, up) => [x, lerp(y0, y1, t) + up, lerp(z0, z1, t)], dark = mul(col, 0.5), old = mix(col, [0.3, 0.25, 0.17], 0.45);
  for (let c = 0; c < courses; c++) for (let i = 0; i < n; i++) {
    const r = hash(i, c, seed), a = x0 + (x1 - x0) * i / n - 0.012, b = x0 + (x1 - x0) * (i + 1) / n + 0.012, t0 = c / courses - 0.02 - 0.035 * r, t1 = Math.min(1, (c + 1.3) / courses), tip = 0.05 + 0.05 * hash(c, i, seed), k = mul(mix(col, old, 0.55 * hash(i, c, seed + 1) + 0.25 * (c % 2)), 0.86 + 0.24 * hash(c, i, seed + 2));
    const A = at(a, t0, 0.09), B = at(b, t0, 0.09), CC = at(b, t1, 0.02), D = at(a, t1, 0.02), T = at((a + b) / 2 + 0.05 * (r - 0.5), t0 - tip, 0.07);
    if (sgn > 0) { P.quad(A, B, CC, D, k); P.tri(T, B, A, mul(k, 0.9)); } else { P.quad(B, A, D, CC, k); P.tri(T, A, B, mul(k, 0.9)); } if (!c) { if (sgn > 0) P.tri(A, B, T, dark); else P.tri(B, A, T, dark); }
  }
  const m = 4; for (let i = 0; i < m; i++) { const a = x0 + (x1 - x0) * i / m, b = x0 + (x1 - x0) * (i + 1) / m, q = [at(a, -0.03, 0.03), at(b, -0.03, 0.03), at(b, 1, -0.01), at(a, 1, -0.01)]; if (sgn > 0) P.quad(q[3], q[2], q[1], q[0], dark); else P.quad(q[2], q[3], q[0], q[1], dark); }
}

// ═════════════════════════════ what a yard keeps about it ═════════════════════════════
/** Slipway: two rails on sleepers from z0 down the shore until they are under water; x the middle, w the gauge. Returns where it ends. */
function ways(Y, x, z0, w = 1.5, o = {}) {
  const { P, gl, S } = Y, deep = o.deep ?? -0.75, c = o.col ?? PAL.woodD; let z = z0, y = Math.max(gl(x - w / 2, z), gl(x + w / 2, z)) + 0.12;
  for (let i = 0; i < 22; i++) { const z1 = z + 1.1, y1 = Math.max(gl(x - w / 2, z1), gl(x + w / 2, z1), gl(x, z1)) + 0.12;
    for (const s of [-1, 1]) P.beam([x + s * w / 2, y, z - 0.02], [x + s * w / 2, y1, z1 + 0.02], 0.17, mul(c, i % 2 ? 1.05 : 0.92), 0.17);
    const zm = z + 0.3, ys = lerp(y, y1, 0.3) - 0.13; P.box(x, ys, zm, w + 0.75, 0.15, 0.2, mul(c, 0.7 + 0.4 * hash(i, 5)), { rx: -Math.atan2(y1 - y, 1.1) });
    z = z1; y = y1; if (y1 + S.y < deep) break; }
  return z;
}
/** Sawn boards, stacked with laths between; they lie level along z (or x: turn it with push), bearers down to the ground each end. */
function stack(Y, x, z, len, ry = 0, o = {}) {
  const { P, gl } = Y, cs = Math.cos(ry), sn = Math.sin(ry), G = (lx, lz) => gl(x + lx * cs + lz * sn, z - lx * sn + lz * cs), rows = o.rows ?? 5, w = o.w ?? 1.0, ends = [-len * 0.38, 0, len * 0.38], top = Math.max(...ends.flatMap((e) => [G(-w / 2, e), G(w / 2, e)])) + 0.16;
  P.push(x, 0, z, ry); for (const e of ends) { const lo = Math.min(G(-w / 2, e), G(w / 2, e)) - 0.08; P.box(0, (lo + top) / 2, e, w + 0.1, top - lo, 0.16, PAL.woodD); }
  for (let r = 0; r < rows; r++) { const y = top + 0.05 + r * 0.13, m = 4; for (let i = 0; i < m; i++) { if (r === rows - 1 && i > 1) continue; const l = len * (1 - 0.14 * hash(r, i, 7)); P.box((i - (m - 1) / 2) * w / m, y, (hash(i, r, 5) - 0.5) * 0.22, w / m - 0.025, 0.085, l, mul(o.col ?? C.fresh, 0.74 + 0.4 * hash(r, i, o.seed ?? 3))); } if (r < rows - 1) for (const e of ends) P.box(0, y + 0.065, e, w, 0.045, 0.06, PAL.wood); }
  P.pop(); return { x, z, hw: w / 2 + 0.08, hd: len / 2, ry, top: top + rows * 0.13 };
}
/** Round timber in the bark, piled three on two. */
function logs(Y, x, z, len, ry = 0, r = 0.17, col = C.bark, n = 3) {
  const { P, gl } = Y, cs = Math.cos(ry), sn = Math.sin(ry), G = (lx, lz) => gl(x + lx * cs + lz * sn, z - lx * sn + lz * cs);
  for (let row = 0; row < n - 1; row++) for (let i = 0; i < n - row; i++) { const lx = (i - (n - row - 1) / 2) * r * 2.05, L = len * (0.86 + 0.14 * hash(i, row, 4)), y0 = Math.max(G(lx, -L / 2), G(0, -L / 2), G(lx, 0) ) - 0.03 + r + row * r * 1.75, y1 = Math.max(G(lx, L / 2), G(0, L / 2), G(lx, 0)) - 0.03 + r + row * r * 1.75, a = Math.atan2(y1 - y0, L), ym = (y0 + y1) / 2;
    P.push(x, 0, z, ry); P.push(lx, ym, 0, 0, Math.PI / 2 - a, 0); const c = mul(col, 0.8 + 0.35 * hash(i, row, 6)); P.lathe(0, -L / 2, 0, [[r, 0], [r * 0.97, L * 0.5], [r * 0.9, L]], 7, c); P.lathe(0, -L / 2, 0, [[r * 0.9, L], [0, L]], 7, C.shaving); P.lathe(0, -L / 2, 0, [[0, 0], [r, 0]], 7, C.shaving); P.pop(); P.pop(); }
}
/** The steam box: a long plank box on trestles with iron bands, a door at one end, steam pipe down to a kettle on a stone hearth. Along z. */
function steamer(Y, x, z, len = 3.2, ry = 0, o = {}) {
  const { P, gl } = Y, cs = Math.cos(ry), sn = Math.sin(ry), G = (lx, lz) => gl(x + lx * cs + lz * sn, z - lx * sn + lz * cs), hz = -len / 2 - 0.55, y = Math.max(G(0, -len / 2), G(0, len / 2), G(0, hz) + 0.12) + 0.95, wood = o.col ?? PAL.wood;
  P.push(x, 0, z, ry); for (const e of [-len / 2 + 0.35, len / 2 - 0.35]) { for (const s of [-1, 1]) { const g = G(s * 0.3, e) - 0.05; P.beam([s * 0.36, g, e], [s * 0.14, y - 0.2, e], 0.08, PAL.woodD); } P.box(0, y - 0.24, e, 0.52, 0.09, 0.1, PAL.woodD); P.box(0, (G(0, e) + y) / 2 - 0.2, e, 0.5, 0.06, 0.05, PAL.woodD); }
  for (const [dx, dy, w, h] of [[0, 0.17, 0.42, 0.04], [0, -0.17, 0.42, 0.04], [0.2, 0, 0.04, 0.34], [-0.2, 0, 0.04, 0.34]]) P.box(dx, y + dy, 0, w, h, len, mul(wood, 0.95 + dy + dx)); for (let i = 0; i < 4; i++) P.box(0, y, -len / 2 + 0.3 + i * (len - 0.6) / 3, 0.47, 0.43, 0.05, PAL.iron);
  P.box(0, y, len / 2 + 0.01, 0.4, 0.36, 0.05, mul(wood, 1.2)); P.box(0, y, len / 2 + 0.05, 0.3, 0.05, 0.04, PAL.woodD); P.beam([0.08, y - 0.06, len / 2 - 0.2], [0.02, y - 0.12, len / 2 + 0.75], 0.09, C.fresh, 0.03);   // a plank's end sticking out: she is cooking
  const g = Math.min(G(-0.3, hz), G(0.3, hz)) - 0.08; for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + r * 0.5; if (r < 2 && i === (r ? 1 : 1)) continue; P.box(Math.cos(a) * 0.38, g + 0.12 + r * 0.17, hz + Math.sin(a) * 0.38, 0.3, 0.17, 0.2, mul(o.stone ?? PAL.stone, 0.72 + 0.4 * hash(i, r)), { ry: -a + Math.PI / 2 }); }
  P.box(0, g + 0.17, hz, 0.4, 0.1, 0.4, C.ember); P.lathe(0, g + 0.5, hz, [[0.2, 0], [0.33, 0.12], [0.34, 0.3], [0.22, 0.42], [0.08, 0.46], [0, 0.46]], 9, PAL.iron); P.beam([0, g + 0.92, hz], [0, y + 0.02, hz + 0.08], 0.09, C.copperL); P.beam([0, y, hz + 0.05], [0, y, -len / 2 + 0.05], 0.09, C.copperL);
  Y.fires.push(P.W([0, g + 0.28, hz])); P.pop();
}
/** A pot of pitch over a small fire. */
function tarPot(Y, x, z, s = 1) {
  const { P, gl } = Y, g = gl(x, z) - 0.02; for (let i = 0; i < 6; i++) { const a = i * 1.047; P.box(x + Math.cos(a) * 0.32 * s, g + 0.06, z + Math.sin(a) * 0.32 * s, 0.2 * s, 0.16 * s, 0.16 * s, mul(PAL.stoneD, 0.8 + 0.4 * hash(i, 2)), { ry: a }); }
  P.box(x, g + 0.07, z, 0.3 * s, 0.09, 0.3 * s, C.ember); for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; P.beam([x + Math.cos(a) * 0.42 * s, g, z + Math.sin(a) * 0.42 * s], [x, g + 1.05 * s, z], 0.035, PAL.iron); } P.beam([x, g + 1.03 * s, z], [x, g + 0.6 * s, z], 0.02, PAL.iron);
  P.lathe(x, g + 0.24 * s, z, [[0.12 * s, 0], [0.25 * s, 0.1 * s], [0.27 * s, 0.28 * s], [0.29 * s, 0.32 * s], [0.24 * s, 0.32 * s], [0.22 * s, 0.26 * s], [0, 0.26 * s]], 9, (px, py) => PAL.tar); P.beam([x + 0.05, g + 0.5 * s, z], [x + 0.32 * s, g + 0.98 * s, z + 0.1], 0.03, PAL.woodL);
  Y.fires.push(P.W([x, g + 0.15, z]));
}
/** Two sawing horses with a plank across, half cut, and the saw standing in it. */
function horses(Y, x, z, ry = 0) {
  const { P, gl } = Y, cs = Math.cos(ry), sn = Math.sin(ry), G = (lx, lz) => gl(x + lx * cs + lz * sn, z - lx * sn + lz * cs), y = Math.max(G(0, -0.8), G(0, 0.8)) + 0.66;
  P.push(x, 0, z, ry); for (const e of [-0.8, 0.8]) { P.box(0, y, e, 0.8, 0.09, 0.1, PAL.wood); for (const a of [-1, 1]) for (const b of [-1, 1]) P.beam([a * 0.36, G(a * 0.36, e + b * 0.2) - 0.03, e + b * 0.2], [a * 0.28, y, e], 0.06, PAL.woodD); }
  P.box(0.04, y + 0.085, 0.15, 0.34, 0.07, 2.9, C.fresh); P.box(-0.26, y + 0.07, -0.1, 0.16, 0.05, 2.3, mul(C.fresh, 0.86)); P.box(0.05, y + 0.26, 1.05, 0.5, 0.13, 0.012, C.steel, { rz: 0.42 }); P.box(-0.2, y + 0.13, 1.05, 0.13, 0.16, 0.04, PAL.wood, { rz: 0.42 }); P.pop();
}
/** The bench along a wall that stands at z = z0 (facing +z), from x0 to x1: a thick top on legs, a vice, a plank in hand, planes, a jar of pegs; tools on the wall over it. */
function bench(Y, x0, x1, z0, o = {}) {
  Y.walls.push([x0, x1, z0]);
  const { P, gl } = Y, w = x1 - x0, xm = (x0 + x1) / 2, z = z0 + 0.42, y = Math.max(gl(x0, z), gl(x1, z), gl(xm, z0 + 1)) + 0.88, b = o.back ?? 0;
  P.box(xm, y, z, w, 0.1, 0.62, PAL.woodL); for (const x of [x0 + 0.15, xm, x1 - 0.15]) for (const dz of [-0.22, 0.22]) { const g = gl(x, z + dz) - 0.05; P.box(x, (g + y) / 2, z + dz, 0.11, y - g, 0.11, PAL.woodD); } P.box(xm, y - 0.55, z, w - 0.2, 0.06, 0.5, PAL.wood);
  P.box(x0 + 0.35, y - 0.12, z + 0.36, 0.34, 0.24, 0.07, PAL.wood); P.beam([x0 + 0.35, y - 0.14, z + 0.38], [x0 + 0.35, y - 0.14, z + 0.56], 0.04, PAL.iron); P.beam([x0 + 0.2, y - 0.14, z + 0.55], [x0 + 0.5, y - 0.14, z + 0.55], 0.03, PAL.woodL);
  P.box(xm + 0.1, y + 0.08, z + 0.12, w * 0.62, 0.06, 0.18, C.fresh, { ry: 0.03 }); P.box(xm + 0.3, y + 0.155, z + 0.12, 0.3, 0.09, 0.09, PAL.wood); P.box(xm + 0.36, y + 0.23, z + 0.12, 0.05, 0.08, 0.05, PAL.woodD); P.lathe(x1 - 0.3, y + 0.05, z - 0.12, [[0.09, 0], [0.1, 0.16], [0.08, 0.16], [0, 0.12]], 7, lin('#5a7f8a')); P.lathe(x1 - 0.55, y + 0.05, z - 0.15, [[0.08, 0], [0.08, 0.12], [0, 0.12]], 7, C.red);
  for (let i = 0; i < 6; i++) P.box(xm - 0.1 + (hash(i, 1) - 0.5) * w * 0.7, y + 0.065, z + (hash(i, 2) - 0.5) * 0.45, 0.1, 0.03, 0.07, C.shaving, { ry: i });
  P.box(xm, y - 0.47, z, 0.5, 0.1, 0.34, C.fresh); P.box(x0 + 0.55, y - 0.42, z, 0.4, 0.2, 0.36, PAL.wood);   // under it: offcuts and a tool box
  const zt = z0 + 0.09 + b, yt = y + 0.72; if (o.tools !== false) { P.box(xm, yt + 0.24, zt - 0.02, w * 0.9, 0.06, 0.03, PAL.woodD);   // on the wall: two saws, an adze, a mallet, a brace, a caulking iron or two
    const T = [(x) => { P.quad([x - 0.05, yt + 0.16, zt], [x + 0.06, yt + 0.16, zt], [x + 0.03, yt - 0.42, zt], [x - 0.02, yt - 0.42, zt], C.steel); P.box(x, yt + 0.2, zt, 0.14, 0.12, 0.04, PAL.wood); }, (x) => { P.beam([x, yt + 0.22, zt], [x, yt - 0.4, zt + 0.02], 0.035, PAL.woodL); P.box(x + 0.05, yt - 0.4, zt + 0.02, 0.2, 0.06, 0.05, PAL.iron); }, (x) => { P.beam([x, yt + 0.2, zt], [x, yt - 0.12, zt], 0.03, PAL.woodL); P.box(x, yt - 0.16, zt + 0.02, 0.2, 0.12, 0.1, PAL.wood); },
      (x) => { P.beam([x, yt + 0.2, zt], [x, yt - 0.05, zt], 0.03, PAL.iron); P.beam([x, yt - 0.05, zt], [x + 0.1, yt - 0.12, zt], 0.03, PAL.iron); P.beam([x + 0.1, yt - 0.12, zt], [x, yt - 0.2, zt], 0.03, PAL.iron); P.beam([x, yt - 0.2, zt], [x, yt - 0.4, zt], 0.025, PAL.iron); }, (x) => { P.box(x, yt, zt, 0.03, 0.36, 0.03, PAL.iron); P.box(x + 0.08, yt + 0.02, zt, 0.04, 0.3, 0.03, PAL.iron); }];
    const m = Math.max(4, Math.round(w / 0.36)); for (let i = 0; i < m; i++) T[(i * 2 + (o.seed ?? 0)) % T.length](x0 + 0.25 + (w - 0.5) * i / (m - 1)); }
  return y;
}
/** Shavings and chips trodden into the ground. */
function chips(Y, x, z, r, n, seed) { const { P, gl } = Y; for (let i = 0; i < n; i++) { const a = i * 2.4 + seed, q = r * Math.sqrt((i + 0.5) / n), px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; P.box(px, gl(px, pz) + 0.015, pz, 0.1 + 0.12 * hash(i, seed), 0.03, 0.06, mul(C.shaving, 0.8 + 0.3 * hash(i, 3, seed)), { ry: a * 3, skip: '-y' }); } }
const post = (Y, x, z, top, r, col, lean = 0) => { const b = Y.gl(x, z) - 0.35, n = 4; for (let i = 0; i < n; i++) { const t = i / n, u = (i + 1) / n, w = (q) => x + lean * q + Math.sin(q * 3.1) * r * 0.5; Y.P.beam([w(t), lerp(b, top, t), z], [w(u), lerp(b, top, u), z], r * 2 * (1 - 0.2 * t), mul(col, i % 2 ? 1 : 0.88)); } };
const hang = (Y, x, y, z, s = 1) => { const { P } = Y; P.beam([x, y + 0.42 * s, z], [x, y + 0.17 * s, z], 0.02, PAL.iron); P.lathe(x, y + 0.12 * s, z, [[0.13 * s, 0], [0.03 * s, 0.09 * s], [0, 0.09 * s]], 6, PAL.iron); P.box(x, y + 0.01 * s, z, 0.13 * s, 0.22 * s, 0.13 * s, C.yellow); P.box(x, y - 0.12 * s, z, 0.18 * s, 0.03 * s, 0.18 * s, PAL.iron); Y.lamps.push(P.W([x, y + 0.02 * s, z])); };
const ladder = (Y, x, z, dx, dz, top) => { const { P, gl } = Y, L = Math.hypot(dx, dz), nx = -dz / L * 0.2, nz = dx / L * 0.2, g = gl(x, z) - 0.03, H = top - g; for (const s of [-1, 1]) P.beam([x + s * nx, g, z + s * nz], [x + dx + s * nx, top, z + dz + s * nz], 0.055, PAL.woodL); for (let i = 1; i < H / 0.3; i++) { const t = i * 0.3 / H; P.beam([x + dx * t - nx, g + H * t, z + dz * t - nz], [x + dx * t + nx, g + H * t, z + dz * t + nz], 0.04, PAL.wood); } };
const capstan = (Y, x, z) => { const { P, gl } = Y, g = gl(x, z) - 0.1; P.box(x, g + 0.12, z, 1.1, 0.2, 0.9, PAL.woodD); P.lathe(x, g + 0.2, z, [[0.24, 0], [0.17, 0.18], [0.17, 0.5], [0.26, 0.66], [0.26, 0.8], [0, 0.82]], 8, PAL.wood); P.lathe(x, g + 0.36, z, [[0.2, 0], [0.22, 0.05], [0.22, 0.2], [0.2, 0.24]], 8, PAL.rope); for (const a of [0.3, 1.87]) P.beam([x - Math.cos(a) * 0.95, g + 0.93, z - Math.sin(a) * 0.95], [x + Math.cos(a) * 0.95, g + 0.93, z + Math.sin(a) * 0.95], 0.07, PAL.woodL); return g + 0.48; };
/** A log to sit on, along z, its top where a man sits down (folk-acts.js seatH). */
const seat = (Y, x, z, col, ry = 0) => { const { P, gl } = Y, sn = Math.sin(ry), cs = Math.cos(ry), a = gl(x - 0.7 * sn, z - 0.7 * cs), b = gl(x + 0.7 * sn, z + 0.7 * cs); P.push(x, gl(x, z) + 0.225, z, ry, Math.PI / 2 - Math.atan2(b - a, 1.4), 0); P.lathe(0, -0.8, 0, [[0, 0], [0.25, 0], [0.24, 0.8], [0.25, 1.6], [0, 1.6]], 9, (u, v, w) => mul(col, 0.88 + 0.24 * hash(Math.floor(u * 6), Math.floor(w * 6)))); P.pop(); };
const put = (Y, x, z, f, ry = 0) => { const { gl } = Y; Y.P.push(x, Math.min(gl(x - 0.25, z), gl(x + 0.25, z), gl(x, z - 0.25), gl(x, z + 0.25)) - 0.03, z, ry); f(Y.P); Y.P.pop(); };

/** The parts, for the region towns' boat sheds (shedworks.js). */
export const PARTS = { C, mul, hull, hullSteps, blocks, shores, stack, logs, steamer, tarPot, horses, bench, chips, put, prop };

// ═════════════════════════════ each island's yard ═════════════════════════════
const DRAW = {
  atoll(Y) {
    const { P, gl } = Y;
    // the canoe house: leaning palm posts, a high thatch open to the sea, woven mat on the weather side
    const x0 = -5.7, x1 = -1.5, z0 = -4.3, z1 = -0.6, e = Math.max(gl(x0, z1), gl(x1, z1), gl(x0, z0), gl(x1, z0)) + 2.25, zm = (z0 + z1) / 2, rh = e + 1.75;
    for (const x of [x0, x1]) for (const z of [z0, z1]) post(Y, x, z, e + 0.05, 0.1, C.palm, x < -3 ? 0.12 : -0.12); for (const x of [x0 + 0.12, x1 - 0.12]) post(Y, x, z0 + 0.02, e, 0.08, C.palm);
    for (const z of [z0, z1]) P.beam([x0 - 0.5, e, z], [x1 + 0.5, e, z], 0.13, C.palm); P.beam([x0 - 0.65, rh - 0.12, zm], [x1 + 0.65, rh - 0.12, zm], 0.13, C.palm); for (const x of [x0 + 0.1, (x0 + x1) / 2, x1 - 0.1]) { P.beam([x, e, z0], [x, rh - 0.1, zm], 0.09, C.palm); P.beam([x, e, z1], [x, rh - 0.1, zm], 0.09, C.palm); P.beam([x, e + 0.02, z0], [x, e + 0.02, z1], 0.09, C.palm); }
    thatch(P, x0 - 0.7, x1 + 0.7, z1 + 0.75, e - 0.48, zm, rh, 7, C.thatch, 2); thatch(P, x0 - 0.7, x1 + 0.7, z0 - 0.75, e - 0.48, zm, rh, 7, C.thatch, 9); P.box((x0 + x1) / 2, rh + 0.03, zm, x1 - x0 + 1.4, 0.16, 0.34, mul(C.thatch, 0.75));
    { const g = Math.min(gl(x0, z0), gl(x1, z0)) + 0.1, n = 14, m = 6, hh = e - g - 0.35; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = lerp(x0 + 0.1, x1 - 0.1, i / n), b = lerp(x0 + 0.1, x1 - 0.1, (i + 1) / n), y = g + hh * j / m, y2 = g + hh * (j + 1) / m, k = mul(mix(C.thatch, C.reed, 0.5), (i + j) % 2 ? 0.98 : 0.8); P.quad([a, y, z0], [b, y, z0], [b, y2, z0], [a, y2, z0], k); P.quad([b, y, z0], [a, y, z0], [a, y2, z0], [b, y2, z0], mul(k, 0.8)); } }
    bench(Y, x0 + 0.35, x1 - 0.5, z0 + 0.05, { seed: 1 }); P.beam([x1 - 0.35, e - 0.4, z1 + 0.05], [x1 - 0.35, e - 0.02, z1 + 0.05], 0.02, PAL.iron); hang(Y, x1 - 0.35, e - 0.86, z1 + 0.05, 1.15);
    // the canoe: an outrigger hull, planked, her washstrake still going on
    const s = 1.22, hx = 1.7, hz = -0.5, gA = gl(hx, hz - 2.2), gB = gl(hx, hz + 2.2), pitch = Math.atan2(gA - gB, 4.4), y = (gA + gB) / 2 + 0.72;
    const h = hull(Y, { form: 'canoe', s, x: hx, z: hz, y, pitch, frames: 9, rows: 7, keel: 0.1, ribT: 0.055, seed: 4, stem: 0.2, inner: C.frame, plank: (j, n, u) => (j >= n - 1 ? (u < 0.56 ? C.fresh : null) : j < 3 ? mul(C.oak, 1.05) : mul(C.oak, 1.22)), battens: [] });
    for (const u of [0.24, 0.76]) { const v = h.S(u, 0, 1), p = h.Q(new V3(0, v.y, v.z)), t = p[1] - 0.06;   // crossed palm logs under her
      for (const a of [-1, 1]) { const gx = p[0] + a * 0.75, g = gl(gx, p[2]) - 0.12; P.beam([gx, g, p[2]], [p[0] - a * 0.48, t + 0.42, p[2]], 0.15, C.palm); } P.box(p[0], t - 0.03, p[2], 0.3, 0.1, 0.3, C.coir); P.beam([p[0] - 0.62, gl(p[0] - 0.62, p[2]) + 0.12, p[2] + 0.12], [p[0] + 0.62, gl(p[0] + 0.62, p[2]) + 0.12, p[2] + 0.12], 0.1, C.palm); }
    { const top = h.Q(h.S(0.5, 1, 1))[1] + 0.07, fx = hx + 2.35;   // her booms laid across and the float beside her on short posts
      const bz = [hz - 1.05, hz + 1.05]; for (const z of bz) { const yb = h.Q(h.S((z - hz) / h.len + 0.5, 1, 1))[1] + 0.06; P.beam([hx - 0.75, yb, z], [hx + 1.5, yb + 0.12, z], 0.085, C.palm); P.beam([hx + 1.5, yb + 0.12, z], [fx, top - 0.42, z], 0.075, C.palm); for (const q of [-0.4, 0.4]) P.box(hx + q, yb + 0.01, z, 0.09, 0.13, 0.15, C.coir); }
      P.push(fx, top - 0.52, hz + 0.1, 0, Math.PI / 2 + pitch, 0); P.lathe(0, -2.0, 0, [[0, 0], [0.1, 0.25], [0.14, 1.2], [0.14, 2.8], [0.1, 3.7], [0, 4.0]], 7, C.shaving); P.pop(); for (const z of [hz - 1.3, hz + 1.5]) { const g = gl(fx, z) - 0.1, t = top - 0.66 + (hz - z) * Math.tan(pitch); P.beam([fx - 0.3, g, z], [fx + 0.14, t + 0.12, z], 0.08, C.palm); P.beam([fx + 0.3, g, z], [fx - 0.14, t + 0.12, z], 0.08, C.palm); } }
    // rollers down to the lagoon in place of a slip
    for (let i = 0; i < 6; i++) { const z = 3.4 + i * 1.05, yy = Math.max(gl(0.75, z), gl(hx, z), gl(2.65, z)) + 0.07; if (yy + Y.S.y < -0.45) break; P.push(hx, yy, z, 0.06 * (hash(i, 2) - 0.5), 0, Math.PI / 2); P.lathe(0, -1.15, 0, [[0, 0], [0.12, 0], [0.115, 2.3], [0, 2.3]], 7, mul(C.palm, 0.85 + 0.3 * hash(i, 7))); P.pop(); }
    steamer(Y, 5.6, -0.6, 2.9, 0, { col: C.palm, stone: C.lime }); logs(Y, 2.1, -5.2, 4.4, Math.PI / 2, 0.18, C.palm); horses(Y, -3.7, 2.8, 1.35); chips(Y, 0.2, 0.2, 1.4, 16, 2); chips(Y, -3.2, 2.7, 1.4, 14, 5);
    put(Y, -1.2, -5.0, (p) => { prop.coil(p, 1); p.push(0.05, 0.15, 0.02); prop.coil(p, 4); p.pop(); }); seat(Y, -6.1, 1.4, C.palm); put(Y, -5.2, -1.2, (p) => prop.barrel(p, 2, 0.8)); put(Y, -5.05, 3.7, (p) => { for (let i = 0; i < 7; i++) p.beam([i * 0.07 - 0.2, 0.04 + 0.07 * (i % 2), -1.4], [i * 0.07 - 0.2, 0.04 + 0.07 * (i % 2), 1.3 + 0.2 * hash(i)], 0.06, mul(C.palm, 0.9 + 0.3 * hash(i, 3))); }, 1.3);
  },
  volcano(Y) {
    const { P, gl } = Y;
    // the lean-to: walls of lava rock laid dry on three sides, squared posts in front, a low tarred roof weighed down with stones
    const x0 = 1.7, x1 = 6.1, z0 = -4.0, z1 = -0.9, hb = Math.max(gl(x0, z0), gl(x1, z0), gl(3.9, z0)) + 2.15, hf = Math.max(gl(x0, z1), gl(x1, z1)) + 2.75, w = x1 - x0;
    const wall = (ax, az, bx, bz, top0, top1, seed) => { const L = Math.hypot(bx - ax, bz - az), ry = Math.atan2(bx - ax, bz - az), n = Math.round(L / 0.55); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = lerp(ax, bx, t), z = lerp(az, bz, t), g = gl(x, z) - 0.15, top = lerp(top0, top1, t), m = Math.max(1, Math.round((top - g) / 0.32)); for (let j = 0; j < m; j++) { const h = (top - g) / m, o = (j % 2 - 0.5) * 0.24, tt = clamp((i + 0.5) / n + o / L, 0.03, 0.97); P.box(lerp(ax, bx, tt), g + h * (j + 0.5), lerp(az, bz, tt), 0.42 + 0.08 * hash(i, j, seed), h * 0.99, L / n * 1.02, mul(mix(C.lava, C.lavaL, hash(i, j, seed + 1)), 0.75 + 0.55 * hash(j, i, seed)), { ry }); } } };
    wall(x0, z0, x1, z0, hb - 0.05, hb - 0.05, 1); wall(x1, z0, x1, z1 - 0.3, hb - 0.05, hf - 0.3, 2); wall(x0, z0, x0, z0 + 1.1, hb - 0.05, hb + 0.1, 3);
    for (const x of [x0 + 0.05, (x0 + x1) / 2, x1 - 0.05]) { const g = gl(x, z1) - 0.3; P.box(x, (g + hf) / 2, z1, 0.17, hf - g, 0.17, PAL.woodD); P.beam([x, hf - 0.6, z1], [x + (x > 4 ? -0.55 : 0.55), hf - 0.04, z1], 0.09, PAL.woodD); P.beam([x, hf - 0.02, z1 + 0.35], [x, hb + 0.02, z0 - 0.25], 0.12, PAL.woodD); } P.beam([x0 - 0.3, hf, z1], [x1 + 0.3, hf, z1], 0.15, PAL.woodD);
    { const n = 13, m = 5, ya = hf + 0.2, yb = hb + 0.1, za = z1 + 0.75, zb = z0 - 0.4; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = x0 - 0.45 + (w + 0.9) * i / n, b = a + (w + 0.9) / n, u = j / m, v = (j + 1.08) / m, k = mul(C.tar, 0.95 + 0.75 * hash(i, j, 3)), ly = 0.035 * (1 - j / m), P0 = (x, q) => [x, lerp(ya, yb, q) + ly, lerp(za, zb, q)]; P.quad(P0(a, u), P0(b, u), P0(b, v), P0(a, v), k); if (!j) P.quad([a, ya - 0.09, za], [b, ya - 0.09, za], P0(b, 0), P0(a, 0), mul(k, 0.8)); }
      P.quad([x0 - 0.45, yb - 0.09, zb], [x1 + 0.45, yb - 0.09, zb], [x1 + 0.45, ya - 0.09, za], [x0 - 0.45, ya - 0.09, za], mul(PAL.woodD, 0.8)); for (const x of [x0 - 0.45, x1 + 0.45]) P.beam([x, ya - 0.02, za], [x, yb - 0.02, zb], 0.05, PAL.woodD, 0.2); P.box((x0 + x1) / 2, yb - 0.02, zb, w + 0.9, 0.16, 0.05, PAL.woodD);
      for (let i = 0; i < 7; i++) { const u = 0.2 + 0.6 * hash(i, 8), x = x0 + w * (i + 0.5) / 7; P.box(x, lerp(ya, yb, u) + 0.1, lerp(za, zb, u), 0.3, 0.2, 0.26, mul(C.lavaL, 0.8 + 0.4 * hash(i, 9)), { ry: i }); } }
    bench(Y, x0 + 0.5, x1 - 0.7, z0 + 0.18, { seed: 2, back: 0.06 }); hang(Y, x0 + 0.55, hf - 0.55, z1 + 0.18, 1.15);
    // the smack: in frame along the bench of rock, planked to the turn of the bilge, ribbands round her
    const hx = -2.0, hz = 1.55, y = Math.max(gl(hx - 2.4, hz), gl(hx, hz), gl(hx + 2.4, hz)) + 0.36; Y.hry = Math.PI / 2;
    const h = hull(Y, { form: 'crabber', s: 1.0, x: hx, z: hz, y, ry: -Math.PI / 2, frames: 12, ext: 0.16, seed: 2, plank: (j, n, u) => (j < 4 || (j === 4 && u < 0.62) || j === n - 1 && u < 0.3 ? C.fresh : null), battens: [0.62, 0.84, 1.0], keel: 0.2 });
    blocks(Y, h, [0.12, 0.38, 0.64, 0.88]); shores(Y, h, [0.25, 0.55, 0.8], 0.8, 0.7);
    // the sheerlegs that lower a finished boat over the bluff: two spars, a tackle, a back guy to the capstan
    { const ax = hx, az = 5.9, at = 5.1; for (const s of [-1, 1]) { const fx = ax + s * 2.0, fz = 3.55, g = gl(fx, fz) - 0.2; let p = [fx, g, fz]; for (let i = 1; i <= 4; i++) { const t = i / 4, q = [lerp(fx, ax - s * 0.12, t), lerp(g, at + 0.25, t), lerp(fz, az, t)]; P.beam(p, q, 0.2 - 0.05 * t, mul(PAL.wood, i % 2 ? 1 : 1.12)); p = q; } P.box(fx, g + 0.24, fz, 0.6, 0.16, 0.6, C.oak); }
      P.box(ax, at - 0.02, az - 0.06, 0.42, 0.24, 0.16, PAL.rope); P.beam([ax, at - 0.1, az], [ax, at - 0.55, az], 0.035, PAL.rope); P.box(ax, at - 0.68, az, 0.16, 0.3, 0.2, PAL.woodL); for (const s of [-0.05, 0.05]) P.beam([ax + s, at - 0.8, az], [ax + s, at - 2.1, az], 0.022, PAL.rope); P.box(ax, at - 2.2, az, 0.15, 0.26, 0.18, PAL.woodL); P.beam([ax, at - 2.32, az], [ax, at - 2.55, az], 0.05, PAL.iron); P.box(ax, at - 2.56, az + 0.06, 0.05, 0.05, 0.16, PAL.iron);
      const cx = -3.6, cz = -1.75, cy = capstan(Y, cx, cz); let p = [ax, at, az - 0.1]; for (let i = 1; i <= 6; i++) { const t = i / 6, q = [lerp(ax, cx, t), lerp(at, cy, t) - 0.35 * 4 * t * (1 - t) * 0.5, lerp(az - 0.1, cz + 0.2, t)]; P.beam(p, q, 0.035, PAL.rope); p = q; } }
    steamer(Y, 5.45, 1.75, 2.7, 0, { stone: C.lavaL, col: PAL.wood }); stack(Y, 2.75, 2.1, 3.0, 0, { rows: 5, seed: 8 }); chips(Y, -1.6, -0.5, 1.6, 18, 3); chips(Y, 0.9, 0.2, 0.9, 10, 6);
    put(Y, 5.3, 3.6, (p) => prop.barrel(p, 4, 0.85)); put(Y, 4.6, 3.75, (p) => prop.barrel(p, 6, 0.75)); logs(Y, -5.9, -0.2, 2.6, 0, 0.16); ladder(Y, 0.95, 0.35, -0.55, 0.65, y + 1.75);
    put(Y, 0.75, -3.0, (p) => { p.lathe(0, 0, 0, [[0.27, 0], [0.24, 0.5], [0, 0.5]], 8, PAL.wood); p.box(0, 0.58, 0, 0.2, 0.16, 0.3, PAL.iron); p.box(0, 0.68, 0.06, 0.2, 0.08, 0.5, PAL.iron); });   // the anvil: bolts and straps are made here
  },
  mangrove(Y) {
    const { P, gl } = Y;
    // the shed: reed roof on mangrove poles, a boarded floor a step up on stubby piles, split-reed screens
    const x0 = -5.9, x1 = -1.9, z0 = -4.4, z1 = -1.0, e = 2.35, rh = 4.0, zm = (z0 + z1) / 2;
    for (const x of [x0, (x0 + x1) / 2, x1]) for (const z of [z0, z1]) post(Y, x, z, e + 0.05, 0.075, C.mang, hash(x, z) * 0.12 - 0.06); for (const z of [z0, z1]) P.beam([x0 - 0.4, e, z], [x1 + 0.4, e, z], 0.11, C.mang); P.beam([x0 - 0.5, rh - 0.1, zm], [x1 + 0.5, rh - 0.1, zm], 0.11, C.mang);
    for (const x of [x0, (x0 + x1) / 2, x1]) { P.beam([x, e, z0], [x, rh - 0.1, zm], 0.08, C.mang); P.beam([x, e, z1], [x, rh - 0.1, zm], 0.08, C.mang); P.beam([x, e, z0], [x, e, z1], 0.08, C.mang); }
    thatch(P, x0 - 0.6, x1 + 0.6, z1 + 0.65, e - 0.42, zm, rh, 7, C.reed, 3); thatch(P, x0 - 0.6, x1 + 0.6, z0 - 0.65, e - 0.42, zm, rh, 7, C.reed, 11); P.box((x0 + x1) / 2, rh + 0.03, zm, x1 - x0 + 1.2, 0.15, 0.32, mul(C.reedD, 1.05));
    const reeds = (ax, az, bx, bz, y0, y1) => { const L = Math.hypot(bx - ax, bz - az), n = Math.round(L / 0.13), ry = Math.atan2(bx - ax, bz - az); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = lerp(ax, bx, t), z = lerp(az, bz, t), b = gl(x, z) + y0; P.box(x, (b + y1) / 2 + 0.07 * (hash(i, 4) - 0.5), z, 0.035, y1 - b, L / n * 0.95, mul(mix(C.reed, C.reedD, hash(i, 5)), 0.82 + 0.34 * hash(i, 8)), { ry }); } for (const y of [0.6, 1.5]) P.beam([ax, gl(ax, az) + y, az + 0.04], [bx, gl(bx, bz) + y, bz + 0.04], 0.05, C.reedD); };
    reeds(x0, z0, x1, z0, -0.05, 2.25); reeds(x0, z0, x0, z1 - 0.7, -0.05, 1.6);
    bench(Y, x0 + 0.4, x1 - 0.4, z0 + 0.1, { seed: 3 }); P.beam([x1 - 0.25, e - 0.4, z1 + 0.12], [x1 - 0.25, e - 0.02, z1 + 0.12], 0.02, PAL.iron); hang(Y, x1 - 0.25, e - 0.84, z1 + 0.12, 1.15);
    // the skiff, bottom up on two trestles at the height of a man's hands: her seams payed with pitch as far as he has got
    const hx = 1.9, hz = -0.3, y = Math.max(gl(hx, -2), gl(hx, 1.6)) + 0.62, pitchd = C.tar;
    hull(Y, { form: 'gig', s: 1.12, x: hx, z: hz, y, over: true, frames: 10, rows: 8, keel: 0.09, ribT: 0.05, seed: 6, stem: 0.03, keelCol: C.oak, transom: C.oak, plank: (j, n, u) => (u < 0.42 && j < 6 ? mul(pitchd, 1.35) : u < 0.5 && j < 3 ? mul(pitchd, 1.35) : mix(C.fresh, C.mang, 0.35)), inner: C.frame });
    for (const z of [hz - 1.55, hz + 1.45]) { const top = y + 0.05; P.box(hx, top - 0.07, z, 1.6, 0.12, 0.14, C.mang); for (const a of [-1, 1]) for (const b of [-1, 1]) { const fx = hx + a * 0.78, fz = z + b * 0.26; P.beam([fx, gl(fx, fz) - 0.1, fz], [hx + a * 0.6, top - 0.1, z], 0.08, C.mang); } }
    tarPot(Y, 0.3, 2.6, 1.05);
    // poles laid down the bank to the channel
    for (let i = 0; i < 6; i++) { const z = 3.6 + i * 0.75, yy = Math.max(gl(1.0, z), gl(1.9, z), gl(2.8, z)) + 0.06; if (z > 7) break; P.push(1.9, yy, z, 0.08 * (hash(i, 2) - 0.5), 0, Math.PI / 2); P.lathe(0, -1.1, 0, [[0, 0], [0.1, 0], [0.09, 2.2], [0, 2.2]], 6, mul(C.mang, 0.85 + 0.3 * hash(i, 7))); P.pop(); }
    for (const s of [-1, 1]) { const g = gl(1.9 + s * 1.5, 6.6); P.beam([1.9 + s * 1.5, g - 0.9, 6.6], [1.9 + s * 1.52, g + 1.0, 6.65], 0.16, C.mang); }
    steamer(Y, 5.3, 1.3, 2.7, 0, { stone: PAL.stoneD, col: C.mang }); logs(Y, 4.9, -3.0, 3.6, 0, 0.13, C.mang, 4); stack(Y, 1.9, -4.7, 3.2, Math.PI / 2, { rows: 4, seed: 4, col: mix(C.fresh, C.mang, 0.3) }); horses(Y, -3.9, 2.9, 1.4); chips(Y, -3.4, 2.8, 1.4, 12, 7); chips(Y, 0.4, -0.2, 1.1, 10, 9);
    seat(Y, -6.0, 1.3, C.mang); put(Y, -5.2, -0.1, (p) => prop.coil(p, 3)); put(Y, 3.55, 3.6, (p) => prop.pot(p, 2)); put(Y, 4.15, 3.05, (p) => prop.pot(p, 5)); put(Y, -0.55, 3.5, (p) => { p.lathe(0, 0, 0, [[0.2, 0], [0.24, 0.3], [0.22, 0.3], [0, 0.24]], 8, PAL.wood); });
    for (let i = 0; i < 5; i++) { const x = x0 - 0.35 - 0.1 * (i % 2), z = -3.6 + i * 0.3; P.beam([x - 0.35, gl(x - 0.35, z) - 0.05, z], [x0 - 0.05, 2.3 + 0.4 * hash(i, 3), z + 0.1], 0.07, mul(C.mang, 0.85 + 0.3 * hash(i))); }
  },
  cays(Y) {
    const { P, gl } = Y;
    // the shed: limewashed walls, wide blue doors folded back, a shell-tiled roof
    const x0 = -5.0, x1 = -0.7, z0 = -4.9, z1 = -1.5, base = Math.min(gl(x0, z0), gl(x1, z0), gl(x0, z1), gl(x1, z1)) - 0.25, e = Math.max(gl(x0, z0), gl(x1, z0), gl(x0, z1), gl(x1, z1)) + 2.35, zm = (z0 + z1) / 2, xm = (x0 + x1) / 2, rh = e + 1.35, S = Y.S;
    const lw = (x, y) => mul(C.lime, 0.82 + 0.18 * clamp((y - S.y - base) / 1.6, 0, 1)); P.box(xm, (base + e) / 2, z0, x1 - x0, e - base, 0.16, lw); P.box(x0, (base + e) / 2, zm, 0.16, e - base, z1 - z0, lw); P.box(x1, (base + e) / 2, z0 + 0.55, 0.16, e - base, 1.1, lw);
    for (const x of [x0, x1]) { for (const d of [1, -1]) { const A = [x + d * 0.08, e, z0 - 0.08], B = [x + d * 0.08, e, z1 + 0.08], T = [x + d * 0.08, rh, zm]; if (d > 0) P.tri(A, T, B, lw); else P.tri(A, B, T, lw); } }
    P.box(xm, e - 0.12, z1, x1 - x0 + 0.1, 0.24, 0.2, C.blue); for (const x of [x0 + 0.02, x1 - 0.02]) { const g = gl(x, z1) - 0.25; P.box(x, (g + e) / 2, z1, 0.2, e - g, 0.2, mul(C.blue, 0.95)); } P.box(x1 - 0.02, e - 0.12, z1 - 1.2, 0.16, 0.22, 2.5, C.blue);
    { const g = gl(x0 - 0.75, z1 + 0.15) + 0.06, hh = e - 0.3 - g; P.push(x0 - 0.12, 0, z1 + 0.1, -0.22); for (let i = 0; i < 6; i++) P.box(-0.14 - i * 0.24, g + hh / 2, 0, 0.225, hh, 0.06, mul(C.blue, 0.86 + 0.2 * (i % 2))); for (const y of [0.35, hh - 0.35]) P.box(-0.75, g + y, 0.05, 1.42, 0.12, 0.05, mul(C.blue, 0.75)); P.box(-0.75, g + hh / 2, 0.05, 0.09, Math.hypot(hh - 0.7, 1.3), 0.045, mul(C.blue, 0.75), { rz: Math.atan2(1.3, hh - 0.7) }); P.box(-1.2, g - 0.12, 0, 0.12, 0.3, 0.1, C.oak); P.pop(); }
    for (const sd of [-1, 1]) for (let c = 0; c < 6; c++) for (let i = 0; i < 12; i++) { const D = (z1 - z0) / 2 + 0.45, f0 = 1 - c / 6, f1 = 1 - (c + 1.12) / 6, y0 = rh + 0.06 - (rh - e + 0.33) * f0 + 0.04, y1 = rh + 0.06 - (rh - e + 0.33) * Math.max(0, f1), a = x0 - 0.35 + (x1 - x0 + 0.7) * i / 12, b = a + (x1 - x0 + 0.7) / 12, k = mul(mix(lin('#8f8474'), lin('#b9ab93'), hash(i, c, sd + 2)), 0.85 + 0.25 * hash(c, i)), A = [a, y0, zm + sd * D * f0], B = [b, y0, zm + sd * D * f0], CC = [b, y1, zm + sd * D * Math.max(0, f1)], DD = [a, y1, zm + sd * D * Math.max(0, f1)]; if (sd > 0) { P.quad(A, B, CC, DD, k); P.quad(DD, CC, B, A, mul(k, 0.55)); } else { P.quad(B, A, DD, CC, k); P.quad(CC, DD, A, B, mul(k, 0.55)); } }
    P.box(xm, rh + 0.09, zm, x1 - x0 + 0.75, 0.12, 0.22, C.blue); bench(Y, x0 + 0.5, x1 - 0.4, z0 + 0.12, { seed: 4, back: 0.05 }); hang(Y, x1 - 0.05, e - 0.62, z1 + 0.3, 1.0); P.beam([x1 - 0.05, e - 0.18, z1], [x1 - 0.05, e - 0.18, z1 + 0.36], 0.05, PAL.iron); hang(Y, x0 + 0.35, e - 0.62, z1 + 0.3, 1.0); P.beam([x0 + 0.35, e - 0.18, z1], [x0 + 0.35, e - 0.18, z1 + 0.36], 0.05, PAL.iron);
    // the launch, hauled up the slip on her cradle: white over red, the paint half way round her
    const hx = 2.3, hz = 0.5, gA = gl(hx, hz - 2.4), gB = gl(hx, hz + 2.4), pitch = Math.atan2(gA - gB, 4.8) * 0.8, y = (gA + gB) / 2 + 0.7, bare = mix(C.fresh, C.white, 0.18);
    const h = hull(Y, { form: 'launch', s: 0.87, x: hx, z: hz, y, pitch, frames: 11, rows: 9, seed: 5, keelCol: C.red, transom: C.white, rail: C.blue, inner: C.lime, plank: (j, n, u) => (j < 4 ? (u < 0.72 ? C.red : bare) : j >= n - 1 ? (u < 0.5 ? C.blue : bare) : u < 0.62 - 0.05 * (j % 3) ? C.white : bare) });
    ways(Y, hx, hz - 2.9, 1.6); { const a = h.Q(h.S(0.2, 0, 1)), b = h.Q(h.S(0.78, 0, 1)); for (const p of [a, b]) { const top = p[1] - 0.17; const g = Math.max(gl(hx - 0.8, p[2]), gl(hx + 0.8, p[2])) + 0.2; P.box(hx, (g + 0.16), p[2], 2.3, 0.2, 0.24, C.oak); P.box(hx, (g + top) / 2 + 0.05, p[2], 0.3, Math.max(0.1, top - g), 0.24, C.oak); const v = p === a ? 0.2 : 0.78; for (const sx of [1, -1]) { const q = h.Q(h.S(v, 0.55, sx, 0.04)); P.beam([hx + sx * 1.05, g + 0.2, p[2]], [q[0], q[1], p[2]], 0.13, C.oak); P.box(q[0], q[1], p[2], 0.12, 0.3, 0.42, PAL.rope); } } for (const sx of [1, -1]) P.beam([hx + sx * 0.8, Math.max(gl(hx - 0.8, a[2]), gl(hx + 0.8, a[2])) + 0.36, a[2] - 0.2], [hx + sx * 0.8, Math.max(gl(hx - 0.8, b[2]), gl(hx + 0.8, b[2])) + 0.36, b[2] + 0.2], 0.16, C.oak); }
    { const cy = capstan(Y, hx, -4.6), q = h.Q(h.S(0.0, 0.1, 1)); P.beam([hx + 0.2, cy, -4.5], [hx + 0.02, q[1] - 0.1, q[2] - 0.1], 0.04, PAL.rope); }
    // the painter's staging along her side: a plank on two trestles, tins and a brush
    { const sx = hx - 1.75; for (const z of [-0.9, 1.5]) { const t = gl(sx, 0.3) + 0.62; for (const a of [-1, 1]) P.beam([sx + a * 0.3, gl(sx + a * 0.3, z) - 0.05, z], [sx + a * 0.16, t, z], 0.07, PAL.wood); P.box(sx, t - 0.02, z, 0.5, 0.07, 0.1, PAL.wood); } P.box(sx, gl(sx, 0.3) + 0.67, 0.3, 0.38, 0.06, 3.2, C.fresh); for (const [z, c] of [[-0.6, C.white], [1.1, C.red]]) { P.lathe(sx, gl(sx, 0.3) + 0.7, z, [[0.09, 0], [0.09, 0.17], [0.075, 0.17], [0.07, 0.14], [0, 0.14]], 8, (px, py) => PAL.iron); P.lathe(sx, gl(sx, 0.3) + 0.84, z, [[0.072, 0], [0, 0.012]], 8, c); } }
    steamer(Y, 5.7, 0.4, 2.7, 0, { stone: C.lime, col: mix(PAL.wood, C.lime, 0.25) }); stack(Y, 5.3, -4.2, 3.0, 0, { rows: 5, seed: 9 }); horses(Y, -4.0, 1.2, 1.5); chips(Y, -3.9, 1.2, 1.2, 12, 4); chips(Y, 0.0, -0.9, 0.9, 8, 5);
    put(Y, -5.6, -2.9, (p) => prop.barrel(p, 7, 0.85)); put(Y, -5.6, -3.75, (p) => prop.crate(p, 0.8, 5)); put(Y, 3.8, -3.6, (p) => prop.coil(p, 2)); seat(Y, -2.6, 4.0, lin('#9c8a70'), 1.03);
  },
  whalebone(Y) {
    const { P, gl } = Y;
    // three pairs of whale ribs standing over the hull, old sailcloth laced on the landward half of them; the hull lies broadside to the shore
    const hx = -1.6, hz = 0.5, zb = -2.2, zf = 2.75, xs = [-4.9, -2.7, -0.5, 1.7], yb = (x) => gl(x, zb), yf = (x) => gl(x, zf), top = Math.max(...xs.map(yb)) + 3.1, zt = 0.15;
    const arc = (x, side, t) => { const z0 = side < 0 ? zb : zf, y0 = (side < 0 ? yb(x) : yf(x)) - 0.4 * (1 - t), a = t * Math.PI / 2; return [x, y0 + (top - y0) * Math.sin(a), lerp(z0, zt, 1 - Math.cos(a)) ]; };
    const bulge = (x, side, t) => { const p = arc(x, side, t); p[2] += side * 0.55 * Math.sin(t * Math.PI) ; return p; };
    for (const x of xs) { for (const side of [-1, 1]) { let p = null; for (let k = 0; k <= 9; k++) { const q = bulge(x, side, k / 9); if (p) P.beam(p, q, 0.24 - 0.012 * k, mul(C.bone, 0.88 + 0.12 * (k % 2)), 0.16); p = q; } } P.box(x, top + 0.02, zt, 0.24, 0.26, 0.5, PAL.rope); }
    P.beam([xs[0] - 0.4, top + 0.1, zt], [xs[3] + 0.4, top + 0.1, zt], 0.13, C.oak);
    for (let i = 0; i < 3; i++) for (let k = 0; k < 6; k++) { const A0 = 0.3 + 0.7 * k / 6, A1 = 0.3 + 0.7 * (k + 1) / 6, xm = (xs[i] + xs[i + 1]) / 2, L = (x, t, d) => { const p = bulge(x, -1, t); p[2] -= 0.1; p[1] += 0.1 - d; return p; }, c = mul(C.sail, 0.88 + 0.13 * hash(i, k)); for (const [xa, xb, da, db] of [[xs[i] - (i ? 0 : 0.3), xm, 0, 0.09], [xm, xs[i + 1] + (i === 2 ? 0.3 : 0), 0.09, 0]]) { const a = L(xa, A0, da), b = L(xb, A0, db), cc = L(xb, A1, db), d = L(xa, A1, da); P.quad(b, a, d, cc, c); P.quad(cc, d, a, b, mul(c, 0.68)); } }
    for (const x of xs) for (let k = 0; k < 5; k++) { const q = bulge(x, -1, 0.34 + k * 0.15); P.box(q[0], q[1] + 0.05, q[2] - 0.04, 0.3, 0.1, 0.12, PAL.rope); }
    hang(Y, xs[3], top - 0.56, zt + 0.02, 1.2);
    // the hull: planked, her copper going on in sheets from the stern forward, frames standing proud of the last strake
    const y = Math.max(gl(hx - 2.2, hz), gl(hx, hz), gl(hx + 2.2, hz)) + 0.42; Y.hry = Math.PI / 2;
    const h = hull(Y, { form: 'crabber', s: 0.94, x: hx, z: hz, y, ry: Math.PI / 2, frames: 11, ext: 0.2, seed: 9, keel: 0.2, inner: C.frame, transom: C.oak, keelCol: C.oak, plank: (j, n, u) => (j < 6 && u < 0.6 - 0.07 * (j % 2) ? mul(hash(Math.floor(u * 14), j, 3) > 0.45 ? C.copperL : mix(C.copperL, C.copper, 0.55), 0.9 + 0.25 * hash(j, Math.floor(u * 14), 4)) : j < n - 1 || u < 0.55 ? mix(C.fresh, C.oak, 0.35) : null), battens: [1.0] });
    blocks(Y, h, [0.12, 0.38, 0.64, 0.88]); shores(Y, h, [0.22, 0.5, 0.8], 0.8, 0.6);
    // skids down to the water under her, greased, for when she goes in sideways
    for (const x of [hx - 1.5, hx + 1.5]) { let z = hz + 1.3, yy = gl(x, z) + 0.1; for (let i = 0; i < 9; i++) { const z1 = z + 1.0, y1 = gl(x, z1) + 0.1; P.beam([x, yy, z - 0.03], [x, y1, z1 + 0.03], 0.26, mul(C.oak, i % 2 ? 0.95 : 0.8), 0.2); z = z1; yy = y1; if (y1 + Y.S.y < -0.6) break; } }
    // the bench on the uphill side with a rack of tools behind it, the anvil stone, copper sheets, planks along the slope
    { const x0 = 2.7, x1 = 5.6, z = -2.3; for (const x of [x0 + 0.1, x1 - 0.1]) P.box(x, gl(x, z) + 0.85, z, 0.12, 2.3, 0.12, C.bone); const yb2 = Math.max(gl(x0, z), gl(x1, z)) + 1.35; for (let i = 0; i < 4; i++) P.box((x0 + x1) / 2, yb2 + i * 0.18, z, x1 - x0, 0.165, 0.05, mul(PAL.wood, 0.85 + 0.3 * hash(i, 2))); bench(Y, x0, x1, z + 0.02, { seed: 5, back: 0.0 }); }
    stack(Y, 4.2, 1.6, 2.9, Math.PI / 2, { rows: 4, seed: 11, w: 0.9 }); steamer(Y, -5.9, -1.0, 2.4, Math.PI / 2, { stone: PAL.stoneD });
    put(Y, 2.6, 0.55, (p) => { for (let i = 0; i < 6; i++) p.box(0.02 * i, 0.05 + i * 0.03, 0.015 * i, 0.75, 0.024, 0.5, i % 3 ? C.copperL : C.copper, { ry: 0.1 * hash(i) }); }); chips(Y, 0.9, -1.6, 1.0, 10, 3);
    put(Y, 2.2, -3.4, (p) => prop.barrel(p, 3, 0.85)); put(Y, 5.9, -0.2, (p) => prop.coil(p, 1));
  },
};

/** What is solid in each yard: [x, z, half width, half depth, top (m over the ground there), turn] in its own frame. */
const SOLID = {
  atoll: [[1.7, -0.5, 0.75, 3.1, 1.7], [4.05, -0.4, 0.25, 2.0, 1.2], [5.6, -0.9, 0.5, 2.0, 1.4], [2.1, -5.2, 2.2, 0.5, 0.7], [-3.6, -4.05, 1.9, 0.5, 2.2], [-3.7, 2.8, 0.5, 1.4, 1.0, 1.35], [-5.7, -0.6, 0.15, 0.15, 2.4], [-1.5, -0.6, 0.15, 0.15, 2.4], [-1.2, -5.0, 0.45, 0.45, 0.3], [-6.1, 1.4, 0.25, 0.75, 0.45], [-5.2, -1.2, 0.36, 0.36, 0.8]],
  volcano: [[-2.0, 1.55, 3.2, 1.25, 1.9], [3.9, -3.95, 2.4, 0.25, 2.2], [3.7, -3.45, 1.7, 0.4, 1.0], [6.1, -2.6, 0.25, 1.5, 2.3], [1.7, -3.5, 0.25, 0.6, 2.2], [1.75, -0.9, 0.12, 0.12, 2.7], [3.9, -0.9, 0.12, 0.12, 2.7], [6.05, -0.9, 0.12, 0.12, 2.7], [5.45, 1.45, 0.45, 1.85, 1.4], [2.75, 2.1, 0.55, 1.5, 1.0], [4.95, 3.65, 0.75, 0.42, 0.9], [-5.9, -0.2, 0.5, 1.3, 0.8], [-3.6, -1.75, 0.6, 0.6, 1.0], [0.75, -3.0, 0.3, 0.3, 0.7], [-4.0, 3.55, 0.3, 0.3, 3.0], [0.0, 3.55, 0.3, 0.3, 3.0]],
  mangrove: [[1.9, -0.3, 0.8, 2.9, 1.5], [-3.9, -4.15, 2.0, 0.55, 2.2], [-5.9, -3.0, 0.15, 1.3, 1.7], [-5.9, -1.0, 0.12, 0.12, 2.4], [-3.9, -1.0, 0.12, 0.12, 2.4], [-1.9, -1.0, 0.12, 0.12, 2.4], [0.3, 2.6, 0.42, 0.42, 1.0], [5.3, 1.0, 0.45, 1.85, 1.4], [4.9, -3.0, 0.55, 1.8, 0.8], [1.9, -4.7, 1.6, 0.55, 0.9], [-3.9, 2.9, 0.5, 1.4, 1.0, 1.4], [-6.0, 1.3, 0.25, 0.75, 0.45], [3.85, 3.35, 0.6, 0.55, 0.45]],
  cays: [[2.3, 0.5, 1.1, 3.0, 2.2], [0.55, 0.3, 0.3, 1.6, 0.8], [-2.85, -4.9, 2.25, 0.15, 2.5], [-2.8, -4.4, 1.75, 0.4, 1.0], [-5.0, -3.2, 0.15, 1.75, 2.5], [-0.7, -4.35, 0.15, 0.6, 2.5], [-0.72, -1.5, 0.13, 0.13, 2.5], [-5.8, -1.25, 0.75, 0.15, 2.0, -0.22], [2.3, -4.6, 0.6, 0.6, 1.0], [5.7, 0.1, 0.45, 1.85, 1.4], [5.3, -4.2, 0.55, 1.5, 1.0], [-4.0, 1.2, 0.5, 1.4, 1.0, 1.5], [-5.6, -3.35, 0.42, 0.82, 0.9], [-2.6, 4.0, 0.25, 0.75, 0.45, 1.03]],
  whalebone: [[-1.6, 0.5, 3.1, 1.2, 2.0], [4.15, -2.1, 1.5, 0.5, 2.0], [4.2, 1.6, 1.5, 0.5, 0.9], [-6.15, -1.0, 1.5, 0.45, 1.4], [2.2, -3.4, 0.38, 0.38, 0.85], [2.6, 0.55, 0.42, 0.32, 0.25], [1.7, -2.2, 0.15, 0.15, 2.5], [-0.5, -2.2, 0.15, 0.15, 2.5], [-2.7, -2.2, 0.15, 0.15, 2.5], [-4.9, -2.2, 0.15, 0.15, 2.5], [1.7, 2.75, 0.15, 0.15, 2.5]],
};
/** Where the shipwright works: [x, z, facing (rad, 0 to the water)]; hub: he goes from one to another by it. */
const SPOTS = {
  atoll: { hub: [-2.3, 0.7], hull: [0.35, 0.3, Math.PI / 2], saw: [-0.7, 3.0, 0.5], bench: [-3.4, -2.75, Math.PI], sit: [-6.08, 1.4, Math.PI / 2], rest: [-2.6, -0.9, 0.35] },
  volcano: { hub: [0.7, -1.0], hull: [-1.4, -0.35, 0.1], saw: [-0.6, -1.9, 2.6], bench: [3.7, -2.6, Math.PI], sit: [-5.15, -0.2, -0.3], rest: [2.7, -0.2, 0.2] },
  mangrove: { hub: [-1.6, 0.8], hull: [0.55, 0.2, Math.PI / 2], saw: [-1.4, 3.6, 0.2], bench: [-3.7, -3.0, Math.PI], sit: [-5.98, 1.3, Math.PI / 2], rest: [-2.9, -0.5, 0.3] },
  cays: { hub: [-1.5, -0.3], hull: [-0.25, 0.4, Math.PI / 2], saw: [-1.3, 1.6, 0.15], bench: [-2.8, -3.35, Math.PI], sit: [-2.6, 4.0, 2.6], rest: [-2.2, -1.0, 0.3] },
  whalebone: { hub: [1.3, -1.35], hull: [-0.6, -1.35, 0], saw: [3.5, 0.2, 0.3], bench: [4.1, -1.05, Math.PI], sit: [2.4, -1.3, 0.2], rest: [2.15, -0.5, 0.3] },
};
/** A round of light that is strongest in the middle and dies away with no rim to be seen, even on the dark (town-kit's halo and spill have three rings, whose edge shows
 *  on open ground at night): at(u, v) places a point of the unit disc. */
function light(K, at, strength, m = 7, n = 14) {
  const W = K.Wl, c0 = [0, 0, 0], k = (i) => mul(PAL.glow, strength * (1 - i / m) ** 2.7), P = (i, j) => { const a = j / n * Math.PI * 2; return at(Math.cos(a) * i / m, Math.sin(a) * i / m); }; W.tag = 1;
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) W.gquad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), c0, c0, c0, c0, k(i), k(i + 1), k(i + 1), k(i));
}
/** Draw a yard into a kit (makeKit): K.solid the yard, K.glow its lamp and fires after dusk. */
export function drawYard(K, id, S) {
  const Y = { K, P: K.P, S, gl: S.gl, lamps: [], fires: [], walls: [], hry: 0 }, W = K.Wl; K.P.tag = 0; K.P.at(S.x, S.y, S.z, S.ry); DRAW[id](Y);
  const halo = (x, y, z, r, k) => { for (const q of [0, Math.PI / 2]) { W.at(x, y, z, q); light(K, (u, v) => [u * r, v * r, 0], k, 6, 10); } }, pool = (x, z, r, k) => { W.at(0, 0, 0, 0); light(K, (u, v) => [x + u * r, K.H(x + u * r, z + v * r) + 0.05, z + v * r], k); };
  K.lampAt = Y.lamps.map(([x, y, z]) => ({ x, y, z }));   // (for the camera: boom-cover.js)
  for (const [x, y, z] of Y.lamps) { halo(x, y, z, 0.6, 0.6); pool(x, z, 4.8, 0.12); } for (const [x, y, z] of Y.fires) { halo(x, y, z, 0.4, 0.35); pool(x, z, 2, 0.26); }
  for (const [x0, x1, z0] of Y.walls) { const x = (x0 + x1) / 2, r = (x1 - x0) / 2 + 0.05, y = S.gl(x, z0 + 0.4) + 1.35; W.at(S.x, S.y, S.z, S.ry); light(K, (u, v) => [x + u * r, y + v * 1.15, z0 + 0.3], 0.12); }   // and on the wall behind the bench and its tools
  return Y;
}
export const yardColliders = (id, S) => SOLID[id].map(([lx, lz, hw, hd, h, turn = 0]) => { const [x, z] = S.at(lx, lz); return { x, z, hw, hd, rot: S.ry + turn, top: S.y + S.gl(lx, lz) + h }; });
export const yardSpots = (id, S) => { const o = {}; for (const [k, [lx, lz, f = 0]] of Object.entries(SPOTS[id])) { const [x, z] = S.at(lx, lz); o[k] = { x, z, y: S.y + S.gl(lx, lz), ry: S.ry + f }; } return o; };

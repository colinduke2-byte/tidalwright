// Gullhaven places (Phase 4, agent T): two natural sea arches off the white cliffs, big enough to sail the largest boat
// through, and the tide-gate cave: a chalk buttress at the cliff foot whose low mouth is open only around low tide, with a
// dry grotto beach and a smuggler's chest inside. Hooks (islands/cliffs.js):
//   shape(I) returns gullShape(I, base)   arch pillars in the height field (the boat, swimmers and divers collide with
//                                         them through groundAt; the spans are meshes only, high over the masts) and the
//                                         grotto's beach inside the buttress
//   build(I, ctx): yield* gullBuild(K) before finishIsland     the arch meshes (near version)
//   buildFar: extra: [m, ...gullFar(I)]                         a cheap far version of the arches
// Runtime (islands-extra/places.js): createGullhaven(env) -> the buttress and grotto (rock SDF, streamed), the tide gate,
// the chest, collide / solidAt / airAt / boatGround.
import * as THREE from 'three';
import { SHARED } from '../shared.js';
import { TAU, N, sm, mix, clamp, mulberry, angDiff } from '../islands/common.js';
import { dropOverCuts } from '../islands/landform.js';
import { ISLANDS } from '../atlas.js';
import { meshSDF, pushOut, noise3, fbm3, sdCapsule, sdEllipsoid, smin, ssub, rockMaterial } from '../poi-sdf.js';
import * as PP from '../poi-props.js';
import { tideHeight, gameHours, hoursUntilBelow } from '../tides.js';
import { SEA } from '../sealevel.js';
import { DAY_SECONDS } from '../state.js';
import { landPaint } from '../farmland.js';
import { addFarLand, farStands } from '../farmland-far.js';
import { LAND } from './land-gullhaven.js';
import { touch } from '../watertouch.js';   // splashes, rings, drips, sand: one look for all of them

export const GULL = ISLANDS.find((I) => I.id === 'cliffs');
// Arches: a = angle from the harbour axis. W = half the clear width between the pillar faces, spring = height where the
// curve starts, rise = from there to the crown, pr = pillar radius. The clear opening is the half ellipse (W, rise) on top
// of the spring line. Sized for the three-masted schooner heeled 25 degrees (tests/isle4: every tier).
export const ARCH_DEFS = [
  { id: 'gannet', name: 'Gannet Arch', a: 1.85, W: 15, spring: 8, rise: 22, pr: 7, seed: 3 },
  { id: 'keyhole', name: 'The Keyhole', a: 4.62, W: 13, spring: 9, rise: 21, pr: 6, seed: 7 },
];
export const GATE_OPEN_BELOW = -0.3;   // the cave mouth is passable while the tide is below this (m)
const CAVE_A = 3.25;

const PLANS = new Map();
export function gullPlan(I, base) {
  let P = PLANS.get(I.id);
  if (!P) { P = makePlan(I, base); PLANS.set(I.id, P); }
  return P;
}
function makePlan(I, base) {
  const bp = base.plan, H0 = (x, z) => { const h = base.height(x, z); return h == null ? -40 : h; };
  const coastAt = (th) => bp.coast(Math.cos(th), Math.sin(th), angDiff(th, bp.thB));
  const arches = [];
  for (const D of ARCH_DEFS) {
    let best = null;
    for (const da of [0, 0.04, -0.04, 0.08, -0.08, 0.12, -0.12]) {
      const th = bp.thB + D.a + da, R0 = coastAt(th), rx = Math.sin(th), rz = Math.cos(th);
      for (let off = 55; off <= 170 && !best; off += 5) {
        const cx = I.x + rx * (R0 + off), cz = I.z + rz * (R0 + off);
        const d = D.W + D.pr;
        const p1 = { x: cx - rx * d, z: cz - rz * d }, p2 = { x: cx + rx * d, z: cz + rz * d };
        if (H0(cx, cz) > -7 || H0(p1.x, p1.z) > -2 || H0(p2.x, p2.z) > -2) continue;
        // the passage runs along the coast: the water ahead and astern must be deep too
        const tx = Math.cos(th), tz = -Math.sin(th);
        if (H0(cx + tx * 40, cz + tz * 40) > -5 || H0(cx - tx * 40, cz - tz * 40) > -5) continue;
        if (bp.stacks.some((k) => Math.hypot(k.x - cx, k.z - cz) < d + k.r + 30)) continue;
        best = { ...D, th, x: cx, z: cz, rx, rz, tx, tz, p1, p2, top: D.spring + D.rise + 4.5 };
      }
      if (best) break;
    }
    if (best) arches.push(best);
  }
  // the tide-gate buttress: at the cliff foot, mouth facing out to sea
  const th = bp.thB + CAVE_A, R0 = coastAt(th), rx = Math.sin(th), rz = Math.cos(th), tx = Math.cos(th), tz = -Math.sin(th);
  const at = (s, y = 0, u = 0) => ({ x: I.x + rx * (R0 + s) + tx * u, y, z: I.z + rz * (R0 + s) + tz * u });
  const cave = {
    th, rx, rz, tx, tz, R0,
    body: at(10, 3.5), chamber: at(7.5, 1.2), beach: at(4.6, 0.55), mouthIn: at(11.5, -0.35), mouthOut: at(27, -0.35), mouthR: 1.3,
    plug: [at(17.5, -0.35), at(21.5, -0.35)], chest: at(3.9, 0), wait: at(5.4, 0),
    gy: H0(at(16).x, at(16).z),
  };
  cave.x = cave.body.x; cave.z = cave.body.z;
  let look = null, trail = null;
  try { look = findLookout(I, base); trail = look ? planTrail(I, base, look) : null; } catch (e) { console.warn(`Gullhaven lookout trail: planning failed (${e.message})`); look = look ?? null; trail = null; }
  return { I, arches, cave, look, trail };
}

// ---------------------------------------------------------------------------------------------------------------------
// The lookout and the trail up to it (the town (town.js) builds the platform, the telescope and the trail's timbers and rails;
// the carve and the path paint live here, in the height field, so the ground you walk on is the ground you see).
// ---------------------------------------------------------------------------------------------------------------------
export const TRAIL_W = 1.5;          // m: half-width of the level trail bench
const TRAIL_R = 4.4;                 // m: the bench blends into the hillside by here
const TRAIL_G = 0.21;                // the steepest the finished trail climbs (rise per metre); the hillside is about 0.4
const TRAIL_PAD = 0.6;               // m: the trail ends this far outside the platform's rim (the platform is 3.6 to 4 m round)
/** The beach at the head of the inlet and the axes, the way town.js lays out the harbour (the street's east end is where the trail starts). */
export function harbourFrame(I, base) {
  const P = base.plan, H = (x, z) => { const h = base.height(x, z); return h == null || !Number.isFinite(h) ? -40 : h; };
  let hx = I.x + P.bs * 150, hz = I.z + P.bc * 150;
  for (let i = 0; i < 300 && H(hx, hz) > 0.55; i++) { hx += P.bs; hz += P.bc; }
  const ax = P.bs, az = P.bc, px = P.bc, pz = -P.bs, W = (u, v) => ({ x: hx + ax * u + px * v, z: hz + az * u + pz * v });
  const shoreV = (u, side) => { let v = side * 4; for (let i = 0; i < 60; i++) { const w = W(u, v); if (H(w.x, w.z) > 0.45) return v; v += side * 2; } return v; };
  return { hx, hz, ax, az, px, pz, W, shoreV, H };
}
/** The clifftop lookout: high ground near the mouth of the inlet with the sea below (it was town.js's search; the result is the same). */
export function findLookout(I, base) {
  const F = harbourFrame(I, base), { hx, hz, H } = F;
  // the cheap tests first: height and slope, and a coarse look at the 8 m grid for any low ground within 44 m (the sea test below
  // needs water within 36 m; cliffs can be steep, so 'low' is under 8 m). The 72-sample sea test then runs best-bound first and stops
  // when no candidate can win: the score is at most h/4 - dh*0.06 - 1.8 (the sea is at least 18 m off). Same lookout, a fraction of the samples.
  const cand = [], gx0 = I.x - I.r - 64, gz0 = I.z - I.r - 64, NG = Math.ceil(2 * I.r / 8) + 17, hg = new Float32Array(NG * NG).fill(NaN);
  const hAt = (i, j) => { const k = j * NG + i; if (hg[k] !== hg[k]) hg[k] = H(gx0 + i * 8, gz0 + j * 8); return hg[k]; };
  for (let i = 0; i < NG; i++) for (let j = 0; j < NG; j++) {
    const x = gx0 + i * 8, z = gz0 + j * 8;
    if (x < I.x - I.r || x > I.x + I.r || z < I.z - I.r || z > I.z + I.r) continue;
    const dh = Math.hypot(x - hx, z - hz); if (dh > 420) continue;
    const h = hAt(i, j); if (h < 25 || h > 70) continue;   // at least 25 m up: a lookout over the harbour, not a bench on the bank
    const sl = Math.hypot(H(x + 2, z) - H(x - 2, z), H(x, z + 2) - H(x, z - 2)) / 4; if (sl > 0.3) continue;
    let low = false; for (let a = -5; a <= 5 && !low; a++) for (let b = -5; b <= 5; b++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < NG && jj < NG && Math.hypot(a, b) <= 5.5 && hAt(ii, jj) < 8) { low = true; break; } }
    if (!low) continue;
    cand.push({ x, z, h, dh, ub: h * 0.25 - dh * 0.06 - 1.8, n: cand.length });
  }
  cand.sort((p, q) => q.ub - p.ub || p.n - q.n);
  let look = null, ls = -Infinity, ln = Infinity;
  for (const c of cand) {
    if (c.ub < ls) break;
    const { x, z, h, dh } = c;
    let sea = null; for (let k = 0; k < 24; k++) { const a = k / 24 * TAU; for (const d of [18, 27, 36]) if (H(x + Math.sin(a) * d, z + Math.cos(a) * d) < -0.5) { if (!sea || d < sea.d) sea = { a, d }; break; } }
    if (!sea) continue;
    const fx = x + Math.sin(sea.a) * 220, fz = z + Math.cos(sea.a) * 220; if (H(fx, fz) > -4) continue;
    const score = h * 0.25 - dh * 0.06 - sea.d * 0.1;
    if (score > ls || (score === ls && c.n < ln)) { ls = score; ln = c.n; look = { x, z, y: h, ry: sea.a }; }
  }
  return look;
}
function segGrid(P, pad, C = 8) {
  const cells = new Map();
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1];
    const i0 = Math.floor((Math.min(a[0], b[0]) - pad) / C), i1 = Math.floor((Math.max(a[0], b[0]) + pad) / C);
    const j0 = Math.floor((Math.min(a[1], b[1]) - pad) / C), j1 = Math.floor((Math.max(a[1], b[1]) + pad) / C);
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) { const key = k * 65536 + j; let l = cells.get(key); if (!l) cells.set(key, l = []); l.push(i); }
  }
  return { cells, C };
}
const _sq = { d: 0, t: 0 };
function segD(px, pz, a, b, out) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
  const t = L2 > 0 ? clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / L2, 0, 1) : 0;
  out.d = Math.hypot(a[0] + dx * t - px, a[1] + dz * t - pz); out.t = t; return out;
}
/** Nearest point of the trail: { d, i, t, y } (cheap away from it). */
export function nearestTrail(T, x, z, out = { d: Infinity, i: 0, t: 0, y: 0 }) {
  out.d = Infinity;
  if (x < T.x0 || x > T.x1 || z < T.z0 || z > T.z1) return out;
  const l = T.grid.cells.get(Math.floor(x / T.grid.C) * 65536 + Math.floor(z / T.grid.C));
  if (l) for (const i of l) { segD(x, z, T.pts[i], T.pts[i + 1], _sq); if (_sq.d < out.d) { out.d = _sq.d; out.i = i; out.t = _sq.t; out.y = mix(T.ys[i], T.ys[i + 1], _sq.t); } }
  return out;
}
function planTrail(I, base, look) {
  const F = harbourFrame(I, base), H = F.H, S0 = F.W(60, F.shoreV(60, 1) + 4.5);
  const dir = [Math.sin(look.ry), Math.cos(look.ry)], goal = { x: look.x - dir[0] * (4.0 + TRAIL_PAD), z: look.z - dir[1] * (4.0 + TRAIL_PAD) };
  // A* over a 3 m grid with grade-limited edges: the limit makes the switchbacks by itself
  const C = 3, M = 70, x0 = Math.min(S0.x, goal.x) - M, z0 = Math.min(S0.z, goal.z) - M, nx = Math.ceil((Math.abs(goal.x - S0.x) + 2 * M) / C) + 1, nz = Math.ceil((Math.abs(goal.z - S0.z) + 2 * M) / C) + 1;
  const g = new Float32Array(nx * nz); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) g[j * nx + i] = H(x0 + i * C, z0 + j * C);
  const cell = (p) => [Math.round((p.x - x0) / C), Math.round((p.z - z0) / C)];
  const [si, sj] = cell(S0), [ti, tj] = cell(goal), N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const cross = (i, j) => { const a = g[j * nx + Math.min(nx - 1, i + 1)] - g[j * nx + Math.max(0, i - 1)], b = g[Math.min(nz - 1, j + 1) * nx + i] - g[Math.max(0, j - 1) * nx + i]; return Math.hypot(a, b) / (2 * C); };
  let path = null;
  for (const GR of [0.27, 0.34, 0.45, 0.7]) {
    // Float64: a Float32 store rounds a cost down, and the 'stale entry' test below then skipped about half of the cells
    const dist = new Float64Array(nx * nz).fill(1e9), prev = new Int32Array(nx * nz).fill(-1), hp = [];
    const push = (d, k) => { hp.push([d, k]); let i = hp.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (hp[p][0] <= hp[i][0]) break; [hp[p], hp[i]] = [hp[i], hp[p]]; i = p; } };
    const pop = () => { const t = hp[0], l = hp.pop(); if (hp.length) { hp[0] = l; let i = 0; for (;;) { const a = 2 * i + 1, b = a + 1; let m = i; if (a < hp.length && hp[a][0] < hp[m][0]) m = a; if (b < hp.length && hp[b][0] < hp[m][0]) m = b; if (m === i) break; [hp[m], hp[i]] = [hp[i], hp[m]]; i = m; } } return t; };
    dist[sj * nx + si] = 0; push(0, sj * nx + si);
    while (hp.length) {
      const [d, k] = pop(); if (d > dist[k]) continue; const i = k % nx, j = (k / nx) | 0; if (i === ti && j === tj) break;
      for (const [di, dj] of N8) {
        const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
        const k2 = b * nx + a, h2 = g[k2]; if (h2 < 0.9) continue;
        const len = Math.hypot(di, dj) * C, gr = Math.abs(h2 - g[k]) / len; if (gr > GR) continue;
        const cs = cross(a, b), nd = d + len * (1 + gr * 5 + Math.max(0, cs - 0.35) * 6 + (h2 < 2 ? 1.5 : 0));
        if (nd < dist[k2]) { dist[k2] = nd; prev[k2] = k; push(nd, k2); }
      }
    }
    if (dist[tj * nx + ti] < 1e8) { path = []; for (let k = tj * nx + ti; k >= 0; k = prev[k]) path.push([x0 + (k % nx) * C, z0 + ((k / nx) | 0) * C]); path.reverse(); break; }
  }
  if (!path) throw new Error('no walkable line from the harbour to the lookout');
  path[0] = [S0.x, S0.z]; path[path.length - 1] = [goal.x, goal.z];
  // resample every 2 m and smooth (hairpins get a radius, the end points stay put)
  const resample = (P, step) => { const out = [P[0]]; let acc = 0; for (let i = 1; i < P.length; i++) { let [ax, az] = P[i - 1]; const [bx, bz] = P[i]; let seg = Math.hypot(bx - ax, bz - az); while (acc + seg >= step) { const t = (step - acc) / seg; ax += (bx - ax) * t; az += (bz - az) * t; out.push([ax, az]); seg = Math.hypot(bx - ax, bz - az); acc = 0; } acc += seg; } out.push(P[P.length - 1]); return out; };
  let P = resample(path, 2);
  for (let it = 0; it < 14; it++) { const Q = P.map((p, i) => (i === 0 || i === P.length - 1) ? p : [p[0] * 0.5 + (P[i - 1][0] + P[i + 1][0]) * 0.25, p[1] * 0.5 + (P[i - 1][1] + P[i + 1][1]) * 0.25]); P = Q; }
  P = resample(P, 2);
  // the trail level: the hillside's height, smoothed along the line, then grade-limited (forward and back) and pinned at both ends
  const n = P.length, gy = P.map((p) => H(p[0], p[1])), ys = gy.slice();
  for (let it = 0; it < 6; it++) for (let i = 1; i < n - 1; i++) ys[i] = (ys[i - 1] + ys[i] * 2 + ys[i + 1]) / 4;
  ys[0] = gy[0]; ys[n - 1] = gy[n - 1];
  const sg = [0]; for (let i = 1; i < n; i++) sg.push(sg[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  for (let it = 0; it < 3; it++) {
    for (let i = 1; i < n; i++) { const d = (sg[i] - sg[i - 1]) * TRAIL_G; ys[i] = clamp(ys[i], ys[i - 1] - d, ys[i - 1] + d); }
    for (let i = n - 2; i >= 0; i--) { const d = (sg[i + 1] - sg[i]) * TRAIL_G; ys[i] = clamp(ys[i], ys[i + 1] - d, ys[i + 1] + d); }
  }
  const T = { pts: P, ys, s: sg, len: sg[n - 1], x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, start: { x: S0.x, z: S0.z }, goal };
  for (const p of P) { T.x0 = Math.min(T.x0, p[0]); T.x1 = Math.max(T.x1, p[0]); T.z0 = Math.min(T.z0, p[1]); T.z1 = Math.max(T.z1, p[1]); }
  T.x0 -= TRAIL_R + 1; T.x1 += TRAIL_R + 1; T.z0 -= TRAIL_R + 1; T.z1 += TRAIL_R + 1;
  T.grid = segGrid(P, TRAIL_R + 1);
  return T;
}
const _nt = { d: 0, i: 0, t: 0, y: 0 };
function trailCarve(T, x, z, h) {
  if (x < T.x0 || x > T.x1 || z < T.z0 || z > T.z1) return h;
  const l = T.grid.cells.get(Math.floor(x / T.grid.C) * 65536 + Math.floor(z / T.grid.C)); if (!l) return h;
  let sw = 0, sy = 0, wm = 0;
  for (const i of l) {
    segD(x, z, T.pts[i], T.pts[i + 1], _sq); if (_sq.d >= TRAIL_R) continue;
    const w = sm(TRAIL_R, TRAIL_W, _sq.d), w4 = w * w * w * w + 1e-9;
    sw += w4; sy += w4 * mix(T.ys[i], T.ys[i + 1], _sq.t); if (w > wm) wm = w;
  }
  return wm > 0 ? mix(h, sy / sw, wm) : h;
}

// ---------------------------------------------------------------------------------------------------------------------
// Shape hook: pillars and the grotto floor
// ---------------------------------------------------------------------------------------------------------------------
function modHeight(P, x, z, h) {
  for (let i = 0; i < P.arches.length; i++) {
    const A = P.arches[i];
    for (const p of [A.p1, A.p2]) {
      const ex = x - p.x, ez = z - p.z, e2 = ex * ex + ez * ez; if (e2 > (A.pr + 14) ** 2) continue;
      const e = Math.sqrt(e2); h = Math.max(h, mix(-60, A.top, sm(A.pr + 1.5, A.pr - 1.5, e)), -1.8 - 0.7 * (e - A.pr));   // a short apron of fallen chalk
    }
  }
  const C = P.cave, ex = x - C.chamber.x, ez = z - C.chamber.z;
  if (ex * ex + ez * ez < 15 * 15) {   // the grotto: a pool inside, a little beach at the back (only seen from inside)
    const s = ex * C.rx + ez * C.rz, u = ex * C.tx + ez * C.tz;
    const k = sm(1.0, 0.75, Math.hypot(s / 6.2, u / 7.8));
    const fl = mix(0.55, -2.3, sm(-3.6, 0.8, s)) + 0.12 * N(x * 0.6, z * 0.6);
    h = mix(h, Math.min(fl, mix(fl, h, sm(4, 6, s))), k);
  }
  if (P.trail) h = trailCarve(P.trail, x, z, h);
  return h;
}
const _ck = new THREE.Color(), CHALK_DARK = new THREE.Color('#bcb5a2'), SAND_G = new THREE.Color('#d9ccae'), PATH_C = new THREE.Color('#a08a6c'), PATH_EDGE = new THREE.Color('#7d6b54');
export function gullShape(I, base) {
  let plan;
  try { plan = gullPlan(I, base); } catch (e) { console.warn(`Gullhaven arches: planning failed (${e.message})`); return base; }
  const height = (x, z) => { const h = base.height(x, z); return h == null || !Number.isFinite(h) ? h : modHeight(plan, x, z, h); };
  const land = landPaint(LAND);   // the fields and paths of the worked land (land-gullhaven.js)
  const color = (x, z, h, ny, out) => {
    land(x, z, h, ny, base.color(x, z, h, ny, out));
    const C = plan.cave, e = Math.hypot(x - C.chamber.x, z - C.chamber.z);
    if (e < 9 && h > -0.4) out.lerp(SAND_G, 0.8);
    for (const A of plan.arches) for (const p of [A.p1, A.p2]) if (Math.abs(x - p.x) < A.pr + 11 && Math.abs(z - p.z) < A.pr + 11) {   // the pillar's own ground wears the skin's colours: where a coarse tile cuts the corner of the skin it is the same rock
      const e = Math.hypot(x - p.x, z - p.z); if (h > -1.1) { chalk(x, h, z, _ck); if (e < A.pr) _ck.multiplyScalar(0.8 + 0.2 * sm(0, 2, h)); out.lerp(_ck, sm(A.pr + 11, A.pr + 8, e)); } else out.lerp(CHALK_DARK, sm(A.pr + 9, A.pr, e) * 0.6);
    }
    if (plan.trail) { const q = nearestTrail(plan.trail, x, z, _nt); if (q.d < TRAIL_W + 1.8) out.lerp(q.d < TRAIL_W - 0.2 ? PATH_C : PATH_EDGE, sm(TRAIL_W + 1.8, TRAIL_W - 0.8, q.d) * 0.92); }
    return out;
  };
  // cliffs.js lays its cliff faces along every steep shore outside the bay, and the arches' pillars are steep shore: told that a pillar's edge
  // is 'bay' it leaves them alone, near and far (archSkin is their face). Only the steep edge and the water round it, where nothing grows.
  const geo = base.geo && ((x, z) => { const g = base.geo(x, z); for (const A of plan.arches) for (const p of [A.p1, A.p2]) { const e = Math.hypot(x - p.x, z - p.z); if (e > A.pr - 1 && e < A.pr + 8) g.bay = 1; } return g; });
  return Object.assign(Object.create(base), base, { height, color, gull: plan }, geo ? { geo } : {});
}

/** The clear height of arch A at lateral offset u from its centre line (m above the mean sea), or -Infinity outside. */
export function archClear(A, u) { const k = Math.abs(u) / A.W; return k >= 1 ? -Infinity : A.spring + A.rise * Math.sqrt(1 - k * k); }

// ---------------------------------------------------------------------------------------------------------------------
// The chalk skin of the arches and the buttress. The rock is drawn in the same beds as the cliffs behind: cliff-kit.js draws those at
// true heights, 4.5 m thick and wandering a little along the coast, and bedW is that same line, so a bed that leaves the cliff comes in
// again on the arch. Two finer flint seams split each bed (beds of about 1.6 m, as in islands/cliffs.js LAND.strata). Each bed is a prism
// cut by the same few joint planes, standing a little proud of or back from its neighbours: ledges, overhangs and squared corners come
// from that, near and far alike, so the far arch keeps the near one's outline.
// ---------------------------------------------------------------------------------------------------------------------
const bedW = (x, z) => 2.5 + 1.3 * Math.sin(x * 0.031 + z * 0.017) + 0.8 * Math.sin(z * 0.043 - x * 0.013);
const BED = 4.5, SEAMS = [0.36, 0.7, 1], seamW = (j) => (Math.floor(j / 3) + SEAMS[((j % 3) + 3) % 3]) * BED, SEAM_T = 0.17;
const CK = Object.fromEntries(Object.entries({ b0: '#d9d4c6', b1: '#efeadc', b2: '#c8c2b2', b3: '#f4f0e4', flint: '#4d4a49', dust: '#f3efe3', stain: '#a9a48a', turf: '#7aa85a', turf2: '#93b86a', soil: '#8b7656', weed: '#46512f', weed2: '#2f3a26', wet: '#6f6a5e', barn: '#b5b09f', deep: '#8b8c80', deep2: '#666c66' }).map(([k, h]) => [k, new THREE.Color(h)]));
const BANDS = [CK.b0, CK.b1, CK.b2, CK.b3];
const fr01 = (v) => v - Math.floor(v);
/** The bare chalk at a point, as the cliff's own material works it out: the wash, then the bed's shade. */
function chalk(x, y, z, out) {
  const h = fr01(Math.sin(Math.floor((y + bedW(x, z)) / BED) * 12.9898 + 4.1) * 43758.5453), B = BANDS[h < 0.25 ? 0 : h < 0.5 ? 1 : h < 0.75 ? 2 : 3];
  out.copy(CK.b0).lerp(CK.b1, 0.5 + 0.5 * N(x * 0.03, z * 0.03)).multiplyScalar(0.96 + 0.06 * N(x * 0.07 + 3, z * 0.07 + y * 0.05));
  out.r *= B.r / CK.b0.r; out.g *= B.g / CK.b0.g; out.b *= B.b / CK.b0.b; return out;
}
/** What the sea leaves on it: weed to the mean tide, wet rock, a barnacle line. False above the splash. */
function tideTint(x, y, z, out) {
  const n = noise3(x * 0.45, y * 0.45, z * 0.45);
  if (y < -1.1) { out.copy(CK.deep).lerp(CK.deep2, clamp(0.5 + n + sm(-2, -8, y) * 0.4, 0, 1)); return true; }
  if (y < 0.36) { out.copy(CK.weed).lerp(CK.weed2, clamp(0.5 + n, 0, 1)); return true; }
  if (y < 0.96) { out.copy(CK.wet).lerp(CK.weed, clamp(0.3 + n, 0, 1)); return true; }
  if (y < 1.62) { chalk(x, y, z, out).lerp(CK.barn, 0.75 + 0.2 * n); return true; }
  return false;
}
/** Collects triangles that share points: colours are given per corner, normals are flat eased toward the mean of the same group. */
class Skin {
  constructor() { this.pos = []; this.col = []; this.grp = []; this.ids = 0; }
  tri(a, b, c, g, ca, cb, cc) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    if ((uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2 < 1e-7) return;   // a face that has closed to a line
    for (const [p, k] of [[a, ca], [b, cb], [c, cc]]) { if (p.id == null) p.id = this.ids++; this.pos.push(p[0], p[1], p[2]); this.col.push(k.r, k.g, k.b); this.grp.push(p.id * 4096 + g); }
  }
  get tris() { return this.pos.length / 9; }
  /** Normals: flat, eased toward the mean of the same bed and face at each point, so a face is one surface and its edges stay sharp. */
  * geometry(pace, ease = 0.6) {
    const P = this.pos, G = this.grp, n = P.length / 3, nor = new Float32Array(n * 3), slot = new Int32Array(n), at = new Map(), sum = [];
    for (let i = 0; i < n; i += 3) {
      const a = i * 3, ux = P[a + 3] - P[a], uy = P[a + 4] - P[a + 1], uz = P[a + 5] - P[a + 2], vx = P[a + 6] - P[a], vy = P[a + 7] - P[a + 1], vz = P[a + 8] - P[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
      for (let j = i; j < i + 3; j++) { const o = j * 3; nor[o] = x / l; nor[o + 1] = y / l; nor[o + 2] = z / l; let q = at.get(G[j]); if (q == null) { at.set(G[j], q = sum.length); sum.push(0, 0, 0); } slot[j] = q; sum[q] += x; sum[q + 1] += y; sum[q + 2] += z; }
      if (i % 3000 === 0 && pace && pace.due()) { yield; pace.resume(); }
    }
    for (let i = 0; i < n; i++) {
      const q = slot[i], o = i * 3, e = ease / (Math.hypot(sum[q], sum[q + 1], sum[q + 2]) || 1), f = 1 - ease, x = nor[o] * f + sum[q] * e, y = nor[o + 1] * f + sum[q + 1] * e, z = nor[o + 2] * f + sum[q + 2] * e, l = Math.hypot(x, y, z) || 1;
      nor[o] = x / l; nor[o + 1] = y / l; nor[o + 2] = z / l;
    }
    if (pace && pace.due()) { yield; pace.resume(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); return g;
  }
}
const _t = new THREE.Color(), _u = new THREE.Color(), shade = (v, k = 1) => v.clone().multiplyScalar(k);
/** Chalk on a face: the bed's own shade, run-off under the turf and the ledges, bird lime near the top. dy: which bed a point on a seam belongs to, over (+) or under it (-). */
function faceTint(p, dy = 0, k = 1) {
  if (tideTint(p[0], p[1], p[2], _t)) return _t.clone();
  chalk(p[0], p[1] + dy, p[2], _t); const n = noise3(p[0] * 0.5, p[1] * 0.06, p[2] * 0.5);
  _t.lerp(CK.stain, clamp((n - 0.12) * 2.2, 0, 1) * (0.2 + 0.3 * sm(14, 33, p[1])) + 0.3 * sm(4.2, 1.6, p[1]));
  if (n < -0.2) _t.lerp(CK.dust, 0.5 * sm(12, 26, p[1]));
  return shade(_t, k);
}
/** The band between two beds: a flint seam where they stand flush, a ledge or the underside of an overhang where they do not. a, b: the rings under and over it. */
const seamTint = (a, b) => a.map((p, i) => {
  const q = b[i], d = (q.a - p.a) * Math.cos(p.an) + (q.s - p.s) * Math.sin(p.an); chalk(p[0], p[1] - 0.1, p[2], _u);
  const f = _u.clone().lerp(CK.flint, clamp(0.42 + noise3(p[0] * 1.3, p[1] * 0.4, p[2] * 1.3) * 1.1, 0.06, 0.8));
  return d < -0.3 ? f.lerp(CK.dust, sm(-0.3, -0.55, d) * 0.85) : d > 0.3 ? f.lerp(shade(_u, 0.6), sm(0.3, 0.55, d)) : f;
});
/** The wall between two rings of points; open: the last point does not join the first; skip(i): leave that face out. */
function wallOf(K, a, b, g, flip, ca, cb, open = false, skip = null) {
  const n = a.length; for (let i = 0; i < n - (open ? 1 : 0); i++) {
    if (skip && skip(i)) continue; const j = (i + 1) % n, gi = g * 8 + (a[i].i & 7);
    if (flip) { K.tri(a[j], a[i], b[i], gi, ca[j], ca[i], cb[i]); K.tri(a[j], b[i], b[j], gi, ca[j], cb[i], cb[j]); } else { K.tri(a[i], a[j], b[j], gi, ca[i], ca[j], cb[j]); K.tri(a[i], b[j], b[i], gi, ca[i], cb[j], cb[i]); }
  }
}
/** A convex section from planes [angle, distance from (cx, 0)] in order of angle: for each plane its edge's two ends (one point if it is cut off). */
function section(cx, planes) {
  let P = [[-90, -90, -1], [90, -90, -1], [90, 90, -1], [-90, 90, -1]];   // [a, s, the plane of the edge that starts here]
  planes.forEach(([a, d], i) => {
    const ca = Math.cos(a), sa = Math.sin(a), D = d + cx * ca, Q = [];
    for (let k = 0; k < P.length; k++) {
      const p = P[k], q = P[(k + 1) % P.length], dp = p[0] * ca + p[1] * sa - D, dq = q[0] * ca + q[1] * sa - D;
      if (dp <= 0) Q.push(p);
      if ((dp <= 0) !== (dq <= 0)) { const t = dp / (dp - dq), x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t; Q.push([x, y, dp <= 0 ? i : p[2]]); }
    }
    P = Q;
  });
  const E = planes.map((_, i) => { const k = P.findIndex((p) => p[2] === i); return k < 0 ? null : [P[k], P[(k + 1) % P.length]]; });
  for (let i = 0; i < E.length; i++) if (!E[i]) { let j = i; do j = (j + 1) % E.length; while (!E[j]); E[i] = [E[j][0], E[j][0]]; }
  return E;
}
const curve = (T, y) => { let i = 0; while (i < T.length - 2 && y > T[i + 1][0]) i++; return mix(T[i][1], T[i + 1][1], clamp((y - T[i][0]) / (T[i + 1][0] - T[i][0]), 0, 1)); };
/** Half the clear width at height y (archClear the other way round). */
const clearAt = (A, y) => (y <= A.spring ? A.W : y >= A.spring + A.rise ? 0 : A.W * Math.sqrt(1 - ((y - A.spring) / A.rise) ** 2));
/** How far out the ground's own pillar stands at height y (modHeight): the skin always covers it, so what is drawn is what a boat meets. */
const coreR = (A, y) => { const k = clamp((y + 60) / (A.top + 60), 0, 1); let t = k; for (let i = 0; i < 4; i++) t = clamp(t - (t * t * (3 - 2 * t) - k) / Math.max(0.3, 6 * t * (1 - t)), 0, 1); return A.pr + 1.5 - 3 * t; };
// metres out from the pillar's middle, relative to pr: a skirt under water, the notch at the tide, the lip over it, then a slow batter
const FACE = [[-3.6, 0.7], [-1.3, 0.2], [0.36, -0.12], [0.96, -0.12], [1.62, 0.05], [2.7, 0.36], [9, 0.4], [17, 0.15], [27, -0.35], [37, -0.75]];
const DEPTH = [[-3.6, 0.7], [-1.3, 0.2], [0.36, -0.12], [0.96, -0.12], [1.62, 0.05], [2.7, 0.34], [9, 0.25], [17, -0.3], [27, -0.8], [37, -1.1]];
const FOOT = [-3.6, -1.3, 0.36, 0.96, 1.62];   // rows below the first bed: the sea's own lines, level

function* archSkin(K, A, far, pace) {
  const rest = function* () { if (pace && pace.due()) { yield; pace.resume(); } };   // a few milliseconds of it a frame
  const rng = mulberry(A.seed * 97 + 11), crown = A.spring + A.rise, oc = A.W + A.pr, tc = new THREE.Color(), c1 = new THREE.Color();
  const w0 = bedW(A.x, A.z), slope = [0.022 * rng(), 0.022 * rng()];
  // where slabs have come away: [part (-1, 1 legs, 0 both and the span), plane, foot, head, how deep]
  const SCARS = []; for (let i = 0; i < 13; i++) { const y0 = 2 + rng() * 27; SCARS.push([i % 2 ? 1 : -1, [0, 1, 7, 2, 6, 2, 6][(rng() * 7) | 0], y0, y0 + 2.5 + rng() * 7, 0.35 + rng() * 0.55]); }
  const J = new Map(), jit = (part, i, k) => { const q = `${part},${i},${k}`; let v = J.get(q); if (v == null) J.set(q, v = 0.34 * N(i * 3.7 + part * 11 + A.seed, k * 0.83 + i * 5.1) + (fr01(Math.sin(k * 7.13 + i * 3.1 + part) * 917.3) < 0.16 ? 0.34 : 0)); return v; };
  const tilt = [-1, 1].map(() => Array.from({ length: 8 }, () => (rng() - 0.5) * 0.24));
  const topY = (u) => 35.35 + 0.75 * (u / oc) * (A.seed > 5 ? -1 : 1) + 0.4 * Math.min(1, (u / oc) ** 2) - 0.7 * sm(oc + 2, oc + 6.5, Math.abs(u)) + 0.8 * N(u * 0.11 + A.seed, 2.2);   // the turf: a low saddle over the crown
  const face = (part, i, y, k) => {   // the bed's stand on plane i, without the sea's part in it
    let d = y > 2 ? jit(part, i, k) : 0; if (k % 5 === 2 && y > 2) d -= 0.22;   // every fifth bed is softer
    for (const q of SCARS) if (q[0] === part && q[1] === i && y > q[2] && y < q[3]) d -= q[4]; return d;
  };
  // one ring: points in order round a leg (part -1 or 1; the first coordinate is metres out from the middle of the opening) or round the span (part 0)
  const cols = far ? { leg: [1, 1, 2, 1, 1, 1, 2, 1], span: [1, 1, 6, 1, 1, 1, 6, 1] } : { leg: [3, 2, 6, 2, 3, 2, 6, 2], span: [3, 2, 17, 2, 3, 2, 17, 2] };
  const waist = (u, y) => 1.5 * Math.max(0, 1 - (u / (oc - A.pr * 0.8)) ** 2) * sm(A.spring, crown, y);   // thinner over the opening, never at the pillars
  const ring = (part, yOf, k, o = {}) => {
    const cx = part ? oc : 0, y = yOf(A.x + A.rx * oc * part, A.z + A.rz * oc * part), core = coreR(A, y) + 0.3 + 0.25 * sm(4, 1.5, y), D = (T, i) => Math.max(core, A.pr + curve(T, y) + face(part || (i < 2 || i > 6 ? 1 : -1), i, y, k)) + (o.out || 0);
    const Tf = D(DEPTH, 2), Tb = D(DEPTH, 6), Q = Math.PI / 4; let PL;
    if (part) {
      const t = tilt[(part + 1) / 2], clr = clearAt(A, y), low = y <= A.spring, inn = clr + (low ? 0.04 + 0.1 * (0.5 + jit(part, 4, k)) : 0.12 + 0.35 * sm(A.spring, crown, y) + Math.min(0.2 + (A.W - clr) * 0.5, 0.9) * (0.5 + jit(part, 4, k))), cut = low ? 2.7 : mix(2.7, 1.0, sm(A.spring, A.spring + 9, y));
      const chamf = (T) => Math.max(low ? core : 0, -Math.SQRT1_2 * (inn + cut - oc) + Math.SQRT1_2 * T) ;
      PL = [[t[0], D(FACE, 0)], [Q + t[1], D(FACE, 1)], [Math.PI / 2, Tf], [3 * Q, chamf(Tf)], [Math.PI, oc - inn], [5 * Q, chamf(Tb)], [Math.PI * 1.5, Tb], [7 * Q + t[7], D(FACE, 7)]];
    } else {   // the span takes the legs' own outer planes at both ends
      const a = tilt[1], b = tilt[0], at = (d, ang, sg) => d + oc * Math.cos(ang) * sg;
      PL = [[a[0], at(D(FACE, 0), a[0], 1)], [Q + a[1], at(D(FACE, 1), Q + a[1], 1)], [Math.PI / 2, Tf], [3 * Q - b[1], at(D(FACE, 1), Q + b[1], 1)], [Math.PI - b[0], at(D(FACE, 0), b[0], 1)], [5 * Q - b[7], at(D(FACE, 7), 7 * Q + b[7], 1)], [Math.PI * 1.5, Tb], [7 * Q + a[7], at(D(FACE, 7), 7 * Q + a[7], 1)]];
    }
    const E = section(cx, PL), out = [], n = part ? cols.leg : cols.span;
    for (let i = 0; i < 8; i++) for (let j = 0; j < n[i]; j++) {
      const t = j / n[i], [p, q] = E[i]; let a = mix(p[0], q[0], t), s = mix(p[1], q[1], t);
      const an = j ? PL[i][0] : (i ? (PL[i][0] + PL[i - 1][0]) / 2 : (PL[0][0] + PL[7][0] - TAU) / 2), ca = Math.cos(an), sa = Math.sin(an), inner = part && ca < -0.6;
      const u0 = part ? part * a : a;
      let r = (0.25 * noise3(u0 * 0.33 + A.seed, y * 0.12, s * 0.33) + 0.5 * Math.abs(noise3(u0 * 0.8, y * 0.05, s * 0.8 + 9))) * (y < 2.2 ? 0.3 : 1);   // swells, and joints that run down through the beds
      if (Math.abs(u0) > oc - A.pr * 0.8) r = Math.max(0, r);
      if (inner) r = -Math.abs(r) * (y < A.spring + 2 ? 0 : 1);   // never into the opening
      a += ca * r; s += sa * r; s += Math.sign(s) * slope[s > 0 ? 0 : 1] * (u0 + oc) * sm(4, 20, y) - Math.sign(s) * waist(u0, y) * Math.min(1, Math.abs(s) / 4);
      let x = A.x + A.rx * (part ? part * a : a) + A.tx * s, z = A.z + A.rz * (part ? part * a : a) + A.tz * s; let yy = yOf(x, z, part ? part * a : a, s);
      if (part && y < 3) { const e = Math.hypot(a - oc, s), k = (A.pr + 1.35) / e; if (k < 1) { a = oc + (a - oc) * k; s *= k; x = A.x + A.rx * part * a + A.tx * s; z = A.z + A.rz * part * a + A.tz * s; } }   // no corner sticks out where a hull could meet it
      if (part) { const c = clearAt(A, yy) + 0.08 + 0.22 * sm(A.spring, A.spring + 8, yy) + (yy > crown ? A.W * 0.27 : 0); if (a < c) { a = c; x = A.x + A.rx * part * a + A.tx * s; z = A.z + A.rz * part * a + A.tz * s; } }
      out.push(Object.assign([x, yy, z], { a, u: part ? part * a : a, s, i, an }));
    }
    return out;
  };
  const vault = (p) => 1 - 0.27 * (p.i > 2 && p.i < 6 && Math.abs(p.u) < A.W && p[1] > A.spring + 6 ? sm(A.spring + 6, crown, p[1]) : 0);   // the vault keeps its own shade
  const rock = (p, dy) => faceTint(p, dy, vault(p)), wall = (a, b, g, flip, ca, cb) => wallOf(K, a, b, g, flip, ca, cb), seam = seamTint;
  const stepJ = far ? 3 : 1, jn = (y) => { let j = 0; while (seamW(j) - w0 < y) j++; return j; };   // the first seam over y at the arch's middle
  const lv = (j) => (x, z) => seamW(j) - bedW(x, z), dn = (f, d) => (x, z, u, s) => f(x, z, u, s) - d;
  const st = far ? 0 : SEAM_T;
  const j0 = jn(3.0), jc = jn(crown + 0.1);
  const lid = crown + 0.12;   // the span's flat ceiling, a bedding plane just over the clear opening
  for (const part of [-1, 1]) {
    let prev = null, g = part === 1 ? 0 : 200; const flip = part < 0;
    for (const y of far ? [-2.6, 0.36, 1.62] : FOOT) { const r = ring(part, () => y, 0); if (prev) { const m = (prev[0][1] + r[0][1]) / 2, col = (R) => R.map((p) => rock(Object.assign([p[0], m, p[2]], p))); wall(prev, r, g++, flip, col(prev), col(r)); } prev = r; yield* rest(); }
    let j = far ? Math.ceil(j0 / 3) * 3 + 2 : j0; if (far && seamW(j - 3) - w0 > 2.6) j -= 3;
    let bed = j; { const top = ring(part, dn(lv(j), st), bed), lip = ring(part, () => 2.7, bed); wall(prev, lip, g++, flip, prev.map((p) => shade(rock(Object.assign([p[0], 1.7, p[2]], p)), 0.72)), lip.map((p) => shade(rock(p), 0.8))); wall(lip, top, g++, flip, lip.map((p) => rock(p)), top.map((p) => rock(p))); prev = top; }
    for (; ; j += stepJ) {
      yield* rest();
      const last = seamW(j + stepJ) - w0 >= lid - 0.9;
      if (far) { const hi = ring(part, last ? () => lid : lv(j + stepJ), j + stepJ); wall(prev, hi, g++, flip, prev.map((p) => rock(p, 0.3)), hi.map((p) => rock(p, -0.3))); prev = hi; if (last) break; continue; }   // from afar a bed is its shade, not its seam
      const lo = ring(part, lv(j), j + stepJ); yield* rest();
      const hi = last ? ring(part, () => lid, j + stepJ) : ring(part, dn(lv(j + stepJ), st), j + stepJ), sc = seam(prev, lo);
      wall(prev, lo, g++, flip, sc, sc); wall(lo, hi, g++, flip, lo.map((p) => rock(p)), hi.map((p) => rock(p))); prev = hi; if (last) break;
    }
  }
  // the span: its ceiling, the beds over it, and the turf
  {
    let g = 400, j = jc; if (far) { j = Math.ceil((jc - 2) / 3) * 3 + 2; }
    while (seamW(j) - w0 < lid + 0.8) j += stepJ;
    const lo = ring(0, () => lid, j), mid = Object.assign([A.x, lid + 0.02, A.z], { a: 0, u: 0, s: 0, i: 4 }), cc = (p) => { chalk(p[0], p[1], p[2], tc); return shade(tc, 0.7); };
    for (let i = 0; i < lo.length; i++) { const q = lo[(i + 1) % lo.length]; K.tri(q, lo[i], mid, g * 8, cc(q), cc(lo[i]), cc(mid)); } g++;
    let prev = lo; const rim = (x, z, u = 0) => topY(u);
    for (; ; j += stepJ) {
      yield* rest();
      const last = seamW(j) - w0 > 34, top = ring(0, last ? rim : dn(lv(j), st), j); wall(prev, top, g++, false, prev.map((p) => rock(p, 0.15)), top.map((p) => rock(p, -0.15))); prev = top; if (last) break; if (far) continue;
      const nx = ring(0, lv(j), j + stepJ), sc = seam(top, nx); wall(top, nx, g++, false, sc, sc); prev = nx;
    }
    // the turf hangs over the edge in a ragged lip, thick here and torn away there
    const n = prev.length, drop = (i) => (far ? 0.35 : 0.2 + 1.1 * Math.max(0, N(i * 0.9 + A.seed, 7.7)) + 0.25 * fr01(Math.sin(i * 91.7) * 437.5)), outw = (p, d, dy, id) => { const ca = Math.cos(p.an), sa = Math.sin(p.an), u = p.u + ca * d, s = p.s + sa * d; return Object.assign([A.x + A.rx * u + A.tx * s, topY(u) + dy, A.z + A.rz * u + A.tz * s], { u, a: u, s, i: p.i, an: p.an }); };
    const under = prev.map((p, i) => outw(p, 0.34, -drop(i))), edge = prev.map((p, i) => outw(p, 0.2 - 0.3 * fr01(i * 0.37), 0.45)), back = prev.map((p) => outw(p, -1.9, 1.05)), turf = (p, k = 1) => shade(tc.copy(CK.turf).lerp(CK.turf2, clamp(0.5 + N(p[0] * 0.2, p[2] * 0.2), 0, 1)), k);
    const soil = prev.map(() => shade(CK.soil, 0.8));
    if (!far) wall(prev, under, g++, false, soil, soil); wall(far ? prev : under, edge, g++, false, (far ? prev : under).map((p) => turf(p, 0.72)), edge.map((p) => turf(p, 0.86))); wall(edge, back, g, false, edge.map((p) => turf(p)), back.map((p) => turf(p)));
    // the crown of the turf, in strips from the front edge to the back one
    const F = [], B = []; back.forEach((p) => (p.s > 0 ? F : B).push(p)); F.sort((p, q) => q.u - p.u); B.sort((p, q) => q.u - p.u);
    for (let i = 0, k = 0; i < F.length - 1 || k < B.length - 1;) { if (k >= B.length - 1 || (i < F.length - 1 && F[i + 1].u > B[k + 1].u)) { K.tri(F[i], F[i + 1], B[k], g * 8 + 7, turf(F[i]), turf(F[i + 1]), turf(B[k])); i++; } else { K.tri(F[i], B[k + 1], B[k], g * 8 + 7, turf(F[i]), turf(B[k + 1]), turf(B[k])); k++; } }
  }
  yield* rest();
  // fallen blocks: wedged in the foot of each leg, on the sides a boat does not pass, none standing further out than the lip above
  for (const part of [-1, 1]) for (let i = 0; i < (far ? 0 : 8); i++) {
    const sd = i % 2 ? 1 : -1, an = sd * (0.25 + rng() * 1.5), h = 0.5 + rng() * 0.75, w = 0.7 + rng() * 0.8, e = Math.min(A.pr + 0.15 + rng() * 0.8, A.pr + 1.4 - w * 1.4), o = oc + Math.cos(an) * e, s = Math.sin(an) * e;
    block(K, A.x + A.rx * part * o + A.tx * s, -1.3 + h * 0.5 + rng() * 0.9, A.z + A.rz * part * o + A.tz * s, w, h, w * (0.6 + rng() * 0.3), rng() * TAU, (rng() - 0.5) * 0.6, rng, 600 + i + (part + 1) * 8);
  }
  if (!far) for (const part of [-1, 1]) for (let i = 0; i < 9; i++) {   // and more on the sea bed, clear of any keel
    const an = (rng() - 0.5) * 3.6, w = 0.9 + rng() * 1.3, h = w * (0.45 + rng() * 0.3), e = A.pr + 3 + rng() * 6, o = oc + Math.cos(an) * e, s = Math.sin(an) * e;
    block(K, A.x + A.rx * part * o + A.tx * s, -1.8 - 0.7 * (e - A.pr) + h * 0.25, A.z + A.rz * part * o + A.tz * s, w, h, w * 0.75, rng() * TAU, (rng() - 0.5) * 0.5, rng, 640 + i + (part + 1) * 8);
  }
}
/** A squared block of chalk with knocked corners: half sizes hx, hy, hz. */
function block(K, x, y, z, hx, hy, hz, ry, tip, rng, g) {
  const c = Math.cos(ry), s = Math.sin(ry), ct = Math.cos(tip), st = Math.sin(tip), P = [], tc = new THREE.Color();
  for (let i = 0; i < 8; i++) { const a = (i & 1 ? 1 : -1) * hx * (0.78 + 0.22 * rng()), b = (i & 2 ? 1 : -1) * hy * (0.8 + 0.2 * rng()), d = (i & 4 ? 1 : -1) * hz * (0.78 + 0.22 * rng()), a2 = a * ct - b * st, b2 = a * st + b * ct; P.push([x + a2 * c + d * s, y + b2, z - a2 * s + d * c]); }
  const k = 0.88 + rng() * 0.12, col = (p, dy) => (tideTint(p[0], p[1] + dy, p[2], tc) ? tc : chalk(p[0], p[1], p[2], tc)).clone().multiplyScalar(k);
  [[4, 5, 7, 6], [1, 0, 2, 3], [5, 1, 3, 7], [0, 4, 6, 2], [6, 7, 3, 2], [0, 1, 5, 4]].forEach(([a, b, d, e], i) => { const q = [a, b, d, e].map((v) => col(P[v], i === 4 ? 0.35 : 0)); K.tri(P[a], P[b], P[d], g * 8 + i, q[0], q[1], q[2]); K.tri(P[a], P[d], P[e], g * 8 + i, q[0], q[2], q[3]); });
}

// The tide-gate buttress outside: rock(x, y, z) is the mass the runtime hollows out (createGullhaven's solid), so all that is drawn follows what is hit.
const BUTT = [-2.86, -2.45, -2.06, -1.72, -1.4, -1.02, -0.6, -0.26, 0.26, 0.56, 0.98, 1.24, 1.66, 2.1, 2.5, 2.86], STAND = [0, 0, 0.3, -0.25, 0.5, 0.1, -0.35, 0.3, 0.35, -0.45, 0.4, 0.1, 0.5, -0.2, 0, 0];   // the joints' bearings round it (0 is the seaward face, where the mouth is), and how far proud each corner stands
function buttressRock(C) {
  const B = C.body;
  return (x, y, z) => {
    const ex = x - B.x, ez = z - B.z, s = ex * C.rx + ez * C.rz, u = ex * C.tx + ez * C.tz, n = 1.3 * fbm3(x * 0.11, y * 0.09, z * 0.11);
    return Math.max(Math.hypot(s / 13, (y - 2) / 15, u / 16) * 13 - 13 + n, -(s + 11));   // flat against the cliff behind
  };
}
/** Its skin: flat faces between the joints, in the cliff's beds. low: a plain stand-in, a metre inside the real one, for when that is not built yet. */
function* buttressSkin(K, C, low, pace) {
  const B = C.body, rock = buttressRock(C), w0 = bedW(B.x, B.z), rest = function* () { if (pace && pace.due()) { yield; pace.resume(); } }, TOP = 13.7, per = low ? 1 : 2;
  const R = (f, y) => { const c = Math.cos(f), s = Math.sin(f); let lo = 2, hi = 19; for (let i = 0; i < 11; i++) { const m = (lo + hi) / 2; if (rock(B.x + (C.rx * c + C.tx * s) * m, y, B.z + (C.rz * c + C.tz * s) * m) < 0) lo = m; else hi = m; } return lo; };
  const ring = (yOf, yr, k, out) => {   // yr: the height whose outline the ring takes
    const P = [], n = BUTT.length; let j0 = null;
    for (let i = 0; i <= n; i++) {
      if (i === n) { if (per > 1) P.push([Math.PI, 11.4, n - 1]); break; }
      const q = fr01(Math.sin(k * 5.7 + i * 2.3) * 811.3), m = Math.abs(BUTT[i]) < 0.7, near = Math.abs(BUTT[i]) < 0.3, back = k ? (q - 0.5) * 0.3 - (q < 0.14 && !near ? 0.55 : 0) : 0;
      const j1 = R(BUTT[i], yr) + (near ? Math.max(out, 0.12) : out) + STAND[i] * (low || near && yr < 3 ? 0 : m && yr < 3 ? 0.5 : 1) + (low ? 0 : back + 0.12);
      if (i && per > 1) { const f = (BUTT[i - 1] + BUTT[i]) / 2, h = (BUTT[i] - BUTT[i - 1]) / 2, chord = 2 * j0 * j1 * Math.cos(h) / (j0 + j1); P.push([f, chord + 0.25 * noise3(f * 5, yr * 0.09, 4.4) + 0.05, i - 1]); }
      P.push([BUTT[i], j1, i]); j0 = j1;
    }
    P.sort((p, q) => p[0] - q[0]);
    return P.map(([f, r0, i]) => { const c = Math.cos(f), s = Math.sin(f), r = c < 0 ? Math.min(r0, -11.4 / c) : r0, x = B.x + (C.rx * c + C.tx * s) * r, z = B.z + (C.rz * c + C.tz * s) * r; return Object.assign([x, yOf(x, z), z], { a: r, s: 0, an: 0, i, u: 99, f }); });
  };
  const mouth = (P) => (i) => P[i].f > -0.27 && P[i].f < 0.25, W = (a, b, g, ca, cb, skip) => wallOf(K, a, b, g, false, ca, cb, false, skip), tint = (P, dy = 0) => P.map((p) => faceTint(p, dy)), lv = (j) => (x, z) => seamW(j) - bedW(x, z);
  let g = 900, prev = null, j = 0; while (seamW(j) - w0 < 3.1) j++;
  if (low) {   // from the sea to the turf in four steps, open under the lintel where the mouth is
    const rows = [[-1.5, -1.5], [0.4, -1.1], [2.6, -1], [8.2, -1], [TOP, -1]];
    for (const [y, o] of rows) { const r = ring(() => y, y, 0, o); if (prev) { const m = (prev[0][1] + y) / 2, c = (P) => P.map((p) => faceTint([p[0], y < 1 ? 0 : m, p[2]])); W(prev, r, g++, c(prev), c(r), y < 3 ? mouth(prev) : null); } prev = r; }
    const lip = ring(() => TOP + 1.2, TOP + 1.2, 0, -1), top = Object.assign([B.x, 16.3, B.z], {}), t1 = shade(CK.turf, 0.85); W(prev, lip, g++, prev.map(() => t1), prev.map(() => CK.turf)); for (let i = 0; i < lip.length; i++) K.tri(lip[i], lip[(i + 1) % lip.length], top, g * 8, CK.turf, CK.turf, CK.turf2); return;
  }
  for (const [y, o] of [[-3.4, 0.3], [-1.3, 0.05], [0.36, -0.3], [0.96, -0.3], [1.62, -0.12]]) { const r = ring(() => y, y, 0, o); if (prev) { const m = (prev[0][1] + y) / 2, c = (P) => P.map((p) => faceTint([p[0], m, p[2]])); W(prev, r, g++, c(prev), c(r), mouth(prev)); } prev = r; yield* rest(); }
  { const lip = ring(() => 2.75, 2.75, j, 0.25), hi = ring((x, z) => lv(j)(x, z) - SEAM_T, 3.4, j, 0.02); W(prev, lip, g++, prev.map((p) => shade(faceTint([p[0], 1.7, p[2]]), 0.74)), lip.map((p) => shade(faceTint(p), 0.82))); W(lip, hi, g++, tint(lip), tint(hi)); prev = hi; }   // the lip over the notch runs across above the mouth
  for (; ; j++) {
    yield* rest();
    const y0 = seamW(j) - w0, y1 = Math.min(TOP, seamW(j + 1) - w0), last = seamW(j + 1) - w0 > TOP - 0.6, lo = ring(lv(j), y0 + 0.25, j + 1, 0), hi = ring(last ? () => TOP : (x, z) => lv(j + 1)(x, z) - SEAM_T, mix(y0, y1, 0.45), j + 1, 0), sc = seamTint(prev, lo);
    W(prev, lo, g++, sc, sc); W(lo, hi, g++, tint(lo), tint(hi)); prev = hi; if (last) break;
  }
  // the turf's ragged lip, down over the top bed and back to the dome's own grass
  const drop = (i) => 0.25 + 0.9 * Math.max(0, N(i * 0.9 + 3, 1.7)) + 0.25 * fr01(Math.sin(i * 91.7) * 437.5), at = (p, d, y) => { const c = Math.cos(p.f), s = Math.sin(p.f), r = p.a + d; return Object.assign([B.x + (C.rx * c + C.tx * s) * r, y, B.z + (C.rz * c + C.tz * s) * r], { i: p.i, f: p.f }); };
  const under = prev.map((p, i) => at(p, 0.3, TOP - drop(i))), edge = prev.map((p, i) => at(p, 0.2 - 0.1 * fr01(i * 0.37), TOP + 0.4)), back = prev.map((p) => at(p, Math.min(-0.9, R(p.f, TOP + 1.25) - 0.35 - p.a), TOP + 1.25)), soil = prev.map(() => shade(CK.soil, 0.8)), turf = (P, k) => P.map((p) => shade(_t.copy(CK.turf).lerp(CK.turf2, clamp(0.5 + N(p[0] * 0.2, p[2] * 0.2), 0, 1)), k));
  W(prev, under, g++, soil, soil); W(under, edge, g++, turf(under, 0.72), turf(edge, 0.86)); W(edge, back, g++, turf(edge, 0.95), turf(back, 1));
}

/** Seat the island's props on the ground the world really has. The arches' pillars and the grotto raise the island's own height
 *  (K.H, what the shore dressing used) above the terrain the player walks on (the shape's base height), so pebbles and rocks
 *  set on a pillar's mound stood 2 to 8 m up. A prop more than 0.4 m over the terrain is lowered to it; one whose terrain is
 *  at or under the waterline goes (with its walk obstacle). Returns how many were moved or removed. */
const STEEP = (G, x, z, g) => Math.max(Math.abs(G(x + 1, z) - g), Math.abs(G(x - 1, z) - g), Math.abs(G(x, z + 1) - g), Math.abs(G(x, z - 1) - g)) > 1.2;   // more than 50 degrees within a metre
export function* seatProps(K) {
  const base = Object.getPrototypeOf(K.shape), G = base && base.height; if (typeof G !== 'function') return 0;
  let moved = 0; const gone = [];
  for (const [key, l] of [...K.sc.items]) {
    let w = 0;
    for (let o = 0; o < l.length; o += 13) {
      if (o % 416 === 0 && K.pace && K.pace.due()) { yield; K.pace.resume(); }
      const x = l[o], z = l[o + 2], g = G(x, z);
      if ((key === 'pebbles' || key === 'shell') && STEEP(G, x, z, g)) { moved++; gone.push(x, z); continue; }   // on a cliff lip a pebble's far side hangs in the air
      if (l[o + 1] - g > 0.4) { moved++; if (g < 0.1) { gone.push(x, z); continue; } l[o + 1] = g; }
      if (w !== o) for (let k = 0; k < 13; k++) l[w + k] = l[o + k];
      w += 13;
    }
    l.length = w; if (!w) K.sc.items.delete(key);
  }
  if (gone.length && K.obstacles) for (let i = K.obstacles.length - 1; i >= 0; i--) {
    const ob = K.obstacles[i]; for (let j = 0; j < gone.length; j += 2) if (ob.x === gone[j] && ob.z === gone[j + 1]) { K.obstacles.splice(i, 1); break; }
  }
  return moved;
}

/** cliffs.js build: `yield* gullBuild(K)` before finishIsland. */
export function* gullBuild(K) {
  const plan = K.shape.gull; if (!plan) return;
  const S = K.ctx.shore, rng = mulberry(K.I.seed * 71);
  for (const A of plan.arches) {
    const b = new Skin(); yield* archSkin(b, A, false, K.pace);
    const m = new THREE.Mesh(yield* b.geometry(K.pace), S.mats().solid2);   /* both sides: a sliver between two ledges can fold back on itself */ m.castShadow = m.receiveShadow = true; m.name = 'isx-arch-' + A.id; K.group.add(m);
    K.landmarks.push({ name: A.name, x: A.x, y: A.spring + A.rise, z: A.z });
    const g = S.birds(K.group, 7, { x: A.x, z: A.z, y: A.spring + A.rise + 10, r: 26, spread: 8 }, rng); K.updaters.push(g);
    yield 'arch';
  }
  { const b = new Skin(); yield* buttressSkin(b, plan.cave, true, K.pace); const g = yield* b.geometry(K.pace, 0.3), c = g.attributes.color; let i = 0; K.builder.add(g, null, () => _u.fromBufferAttribute(c, i++)); g.dispose(); }   // the buttress from further off than createGullhaven builds it (320 m)
  yield* dropOverCuts(K); if (K.pace.due()) { yield; K.pace.resume(); }   // islands/landform.js: what a carve (the cliff-dive pool) left in the air
  yield* seatProps(K); if (K.pace.due()) { yield; K.pace.resume(); }
  const C = plan.cave; K.landmarks.push({ name: 'Tide-gate cave', x: C.mouthOut.x, y: 1, z: C.mouthOut.z });
  K.anchors.arches = plan.arches.map((A) => ({ id: A.id, x: A.x, z: A.z, W: A.W, spring: A.spring, rise: A.rise, tx: A.tx, tz: A.tz }));
  K.anchors.tideCave = { x: C.mouthOut.x, z: C.mouthOut.z };
}
/** cliffs.js buildFar: the arches as a few hundred triangles. */
export function gullFar(I, S, shp) {
  const plan = shp && shp.gull; if (!plan) return [];
  const b = new Skin();
  for (const A of plan.arches) S.runToEnd(archSkin(b, A, true));
  S.runToEnd(buttressSkin(b, plan.cave, true));
  const m = new THREE.Mesh(S.runToEnd(b.geometry()), S.mats().solid); m.name = 'far-arches';
  // the far trees where the near ones stand, in place of the default far fur (cliffs.js asks for 100 of it; kind null on the shape turns it off)
  const stands = farStands(I, shp.height); if (stands) shp.fur = { kind: null };
  return [addFarLand(m, I, shp.height, LAND), ...(stands ? [stands] : [])];   // the farms, the walls and the orchards go in the arches' draw call
}

// ---------------------------------------------------------------------------------------------------------------------
// Runtime: the tide-gate buttress (rock SDF), streamed in near the player
// ---------------------------------------------------------------------------------------------------------------------
const setMix = (out, a, b, t) => { const A = PP.C(a), B = PP.C(b), k = clamp(t, 0, 1); out[0] = A.r + (B.r - A.r) * k; out[1] = A.g + (B.g - A.g) * k; out[2] = A.b + (B.b - A.b) * k; };

/** The sea in the shut mouth: surging, streaked with torn foam, broken off unevenly where the rock takes over and under the sea outside. (A flat disc stood before the hole.) */
function curtainWater(mat, R) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = SHARED.time; sh.uniforms.uTwSea = SEA.u;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCw = vec3(position.xy, (modelMatrix * vec4(position, 1.0)).y);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vCw; uniform float uTime, uTwSea;
      float ch(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      float cn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ch(i), ch(i + vec2(1.0, 0.0)), f.x), mix(ch(i + vec2(0.0, 1.0)), ch(i + 1.0), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 p = vCw.xy; float r = length(p), sw = 0.5 + 0.5 * sin(uTime * 1.5), y = p.y - 0.35 * sw;
        float n = cn(p * 1.7 + 9.0) * 0.6 + cn(p * 4.3 + vec2(0.0, uTime * 0.25)) * 0.4, st = cn(vec2(p.x * 2.4 + 0.8 * cn(p * 1.3), y * 5.0)) * 0.6 + cn(vec2(p.x * 6.0, y * 11.0) + 31.0) * 0.4;
        float edge = 1.0 - smoothstep(${(R - 0.35).toFixed(2)}, ${(R + 0.3).toFixed(2)}, r + (n - 0.5) * 0.7), rim = smoothstep(${(R - 1.3).toFixed(2)}, ${(R - 0.2).toFixed(2)}, r + (n - 0.5) * 1.1);
        float foam = smoothstep(0.62, 0.74, st + 0.16 * rim + 0.07 * sw) * 0.75;
        diffuseColor.rgb = mix(diffuseColor.rgb * mix(0.34, 0.62, smoothstep(-1.5, 1.6, y + n)), diffuseColor.rgb * 0.4 + vec3(0.5) * dot(diffuseColor.rgb, vec3(0.9)), foam);
        diffuseColor.a *= edge * smoothstep(-0.25, 0.1, vCw.z - uTwSea); if (diffuseColor.a < 0.01) discard; }`);
  };
}

export function createGullhaven({ world, state, player = null, ui, root, onPlace }) {
  const sh = world.field && world.field.shapes ? world.field.shapes.find((s) => s.I.id === GULL.id) : null;
  const plan = sh && sh.shape && sh.shape.gull;
  if (!plan) { console.info('Gullhaven places: cliffs.js shape hook missing; the arches and the tide-gate cave are skipped.'); return null; }
  const C = plan.cave, found = (id) => !!(state.g.found && state.g.found[id]);
  const mark = (id) => { if (!state.g.found || typeof state.g.found !== 'object') state.g.found = {}; state.g.found[id] = state.g.day || 1; state.save(); };

  // --- the rock: a chalk buttress against the cliff, hollowed into a grotto, with a low mouth and a crack in the roof
  const B = C.body, ch = C.chamber, mi = C.mouthIn, mo = C.mouthOut;
  const crack0 = { x: ch.x - C.rx * 2 + C.tx * 2.5, y: 4.4, z: ch.z - C.rz * 2 + C.tz * 2.5 }, crack1 = { x: crack0.x - C.rx * 1.5, y: 17, z: crack0.z - C.rz * 1.5 };
  const face = { x: mi.x + C.rx * 10.6, z: mi.z + C.rz * 10.6 };   // where the mouth opens in the rock face
  const local = (x, z) => { const ex = x - B.x, ez = z - B.z; return [ex * C.rx + ez * C.rz, ex * C.tx + ez * C.tz]; };
  const outer = buttressRock(C);
  function solid(x, y, z) {
    const rock = outer(x, y, z);                                                                      // the buttress
    let hollow = sdEllipsoid(x, y, z, ch.x, ch.y, ch.z, 5.5, 4.0, 7.2) + 0.5 * noise3(x * 0.35, y * 0.35, z * 0.35);
    hollow = smin(hollow, sdCapsule(x, y, z, mi.x, mi.y, mi.z, mo.x, mo.y, mo.z, C.mouthR + 0.15 * noise3(x * 0.5, y * 0.5, z * 0.5)), 1.4);
    hollow = smin(hollow, sdCapsule(x, y, z, crack0.x, crack0.y, crack0.z, crack1.x, crack1.y, crack1.z, 0.55), 0.8);
    return ssub(rock, hollow, 1.0);
  }
  const color = (x, y, z, nx, ny, nz, L, out) => {
    const n = noise3(x * 0.3, y * 0.3, z * 0.3);
    if (y > 13 && ny > 0.55) { setMix(out, '#7aa85a', '#93b86a', 0.5 + N(x * 0.2, z * 0.2)); return; }
    if (y < -1.1) setMix(out, '#8b8c80', '#666c66', n + 0.5); else { if (!tideTint(x, Math.min(y, 0.9), z, _t) || y > 0.9) { _u.copy(_t); chalk(x, y, z, _t).lerp(_u, sm(2.1, 0.8, y)); } out[0] = _t.r; out[1] = _t.g; out[2] = _t.b; }   // the arches' chalk and the arches' tide lines
    if (L < 0.6 && y > 1.4) setMix(out, '#b4ad99', '#8d8878', n + 0.5);
  };
  const box = { x0: B.x - 18, x1: B.x + 18, z0: B.z - 18, z1: B.z + 18, y0: -9, y1: 19 };
  const box2 = { x0: Math.min(box.x0, mo.x - 3), x1: Math.max(box.x1, mo.x + 3), z0: Math.min(box.z0, mo.z - 3), z1: Math.max(box.z1, mo.z + 3) };
  const inBox = (x, y, z, pad = 0) => x > box2.x0 - pad && x < box2.x1 + pad && z > box2.z0 - pad && z < box2.z1 + pad && y > box.y0 - pad && y < box.y1 + pad;

  // --- the tide gate
  const tideNow = () => tideHeight(gameHours(state));
  let force = null;   // tests: true open, false shut
  const isOpen = () => (force != null ? force : tideNow() < GATE_OPEN_BELOW);
  const A0 = C.plug[0], A1 = C.plug[1];
  const plugSdf = (x, y, z) => sdCapsule(x, y, z, A0.x, A0.y, A0.z, A1.x, A1.y, A1.z, C.mouthR + 0.9);
  const inChamber = (p) => sdEllipsoid(p.x, p.y, p.z, ch.x, ch.y, ch.z, 6.2, 4.6, 7.8) < 0;
  const alongMouth = (p) => (p.x - mi.x) * C.rx + (p.z - mi.z) * C.rz;   // 0 at the inner end, ~15.5 at the outer

  // --- streaming
  const st = { state: 'far', gen: null, res: null, group: null, water: null, chestMesh: null, glints: null };
  const clock = { t0: 0, ms: 5, over() { return performance.now() - this.t0 > this.ms; } };
  const waterMat = new THREE.MeshBasicMaterial({ color: '#5fb8c0', transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide });
  /** One mesh of the hollowed rock and its skin: the faces of the hollowed rock that the skin covers are left out. */
  function* clad(g, k) {
    const p = g.attributes.position, ix = g.index, np = p.count, hid = new Uint8Array(np), keep = [];
    for (let i = 0; i < np; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if ((i & 255) === 0 && clock.over()) yield;
      if (y < -3 || y > 13.9 || Math.abs(outer(x, y, z)) > 0.4) continue; const [s, u] = local(x, z);
      hid[i] = y > 2.7 || Math.abs(Math.atan2(u, s)) > 0.3 ? 1 : 0;   // round the mouth the hollowed rock itself shows
    }
    for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i), b = ix.getX(i + 1), c = ix.getX(i + 2); if (!(hid[a] && hid[b] && hid[c])) keep.push(a, b, c); }
    const nk = k.attributes.position.count, out = new THREE.BufferGeometry(); if (clock.over()) yield;
    for (const n of ['position', 'normal', 'color', 'aLight', 'aGlow']) { const A = g.attributes[n], q = A.itemSize, v = new Float32Array((np + nk) * q); v.set(A.array.subarray(0, np * q)); if (k.attributes[n]) v.set(k.attributes[n].array, np * q); else if (n === 'aLight') v.fill(1, np); out.setAttribute(n, new THREE.BufferAttribute(v, q)); }
    for (let i = 0; i < nk; i++) keep.push(np + i);
    out.setIndex(keep); out.computeBoundingSphere(); g.dispose(); k.dispose(); return out;
  }
  function* build() {
    const res = yield* meshSDF({ sdf: solid, x0: box2.x0, y0: box.y0, z0: box2.z0, x1: box2.x1, y1: box.y1, z1: box2.z1, h: 0.85, color, clock, decay: 0.86 });
    const pace = { due: () => clock.over(), resume() {} }, K = new Skin(); yield* buttressSkin(K, C, false, pace);
    const geometry = yield* clad(res.geometry, yield* K.geometry(pace));
    const group = new THREE.Group(); group.name = 'isx-tidegate';
    const m = new THREE.Mesh(geometry, rockMaterial()); m.matrixAutoUpdate = false; m.updateMatrix(); m.receiveShadow = true; group.add(m);
    // glow-worms in the roof, a light shaft through the crack
    const rng = mulberry(919), pts = [];
    for (let k = 0; k < 60 && pts.length < 3 * 34; k++) {
      const a = rng() * TAU, r = rng() * 0.8, x = ch.x + Math.sin(a) * 5.5 * r * 0.8, z = ch.z + Math.cos(a) * 6.5 * r * 0.8;
      let y = ch.y + 1; for (let j = 0; j < 40 && solid(x, y, z) > 0.05; j++) y += 0.12;
      if (y < ch.y + 4.6) pts.push(x, y - 0.06, z);
    }
    if (pts.length) group.add(PP.glowPoints(pts, '#8ff0ff', 0.16, 1));
    group.add(PP.lightShaft(mix(crack0.x, crack1.x, 0.5), 8, mix(crack0.z, crack1.z, 0.5), 0.4, 0.45, 1.5, '#fff4d6', 0.3));
    // the gate water: a sheet in the mouth that rises toward the roof as the tide comes in
    const wg = new THREE.PlaneGeometry(2 * C.mouthR + 1.4, 10.5).rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(wg, waterMat); water.rotation.y = Math.atan2(C.rx, C.rz);
    water.position.set(mi.x + C.rx * 5.2, 0, mi.z + C.rz * 5.2); water.renderOrder = 3; water.name = 'isx-gate-water'; group.add(water);
    // seen from outside, the flooded mouth: a sheet of sea filling the hole in the rock face (fades in as the tide rises)
    const curtain = new THREE.Mesh(new THREE.CircleGeometry(C.mouthR + 0.7, 20), new THREE.MeshBasicMaterial({ color: '#4fa6b4', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    curtainWater(curtain.material, C.mouthR); curtain.position.set(face.x + C.rx * 0.6, mo.y, face.z + C.rz * 0.6); curtain.rotation.y = Math.atan2(C.rx, C.rz); curtain.renderOrder = 3; curtain.name = 'isx-gate-curtain'; group.add(curtain);
    // the chest on the beach (until taken)
    const cy = world.groundAt(C.chest.x, C.chest.z), cb = new PP.Batch(); PP.chest(cb, C.chest.x, cy, C.chest.z, C.th + Math.PI, 0.85, false);
    const chestMesh = cb.mesh(res.lightAt); group.add(chestMesh);
    return { group, water, chestMesh, curtain, tris: geometry.index.count / 3 + cb.tris };
  }
  function dispose() {
    if (st.state === 'live') {
      root.remove(st.group);
      st.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== rockMaterial() && o.material !== waterMat) o.material.dispose(); });
    }
    st.state = 'far'; st.gen = null; st.res = null; st.group = null;
  }

  // --- interactables: the chest and waiting out the tide
  const chestId = 'isx:gull:chest';
  const nearBeach = () => player && player.mode === 'walk' && Math.hypot(player.position.x - C.beach.x, player.position.z - C.beach.z) < 6;
  state.addInteractable({ id: 'isx-gull-chest', x: C.chest.x, z: C.chest.z, r: 2.0, label: 'E open the sea chest',
    enabled: () => st.state === 'live' && !found(chestId) && nearBeach(),
    use() {
      if (state.bagFull && state.bagFull()) { ui.toast('Your bag is full', 'Sell or drop something to make room before you open the chest.', true); return; }
      const where = state.addLoot({ speciesId: 'loot-moonstone', name: 'Moonstone', length: 0.04, weight: 0.05, loot: 'moonstone' });
      if (!where) { ui.toast('Your bag is full', 'Sell or drop something to make room before you open the chest.', true); return; }
      state.addMoney(220); mark(chestId);
      if (st.chestMesh) st.chestMesh.visible = false;
      ui.toast('The chest held 220 coins and a moonstone', 'Someone who knew these tides kept it dry above the waterline.');
      state.emit('change'); state.save();
    } });
  state.addInteractable({ id: 'isx-gull-wait', x: C.wait.x, z: C.wait.z, r: 4.2, label: 'E wait for the tide to fall',
    enabled: () => st.state === 'live' && !isOpen() && nearBeach(),
    use() {
      const T = gameHours(state), h = hoursUntilBelow(T, GATE_OPEN_BELOW - 0.05);
      state.advanceTime(h / 24 * DAY_SECONDS);
      ui.toast('You wait in the dark while the sea falls', `${h < 1 ? 'Less than an hour' : `About ${Math.round(h)} hours`} later the mouth of the cave is clear again.`);
    } });

  let said = { shut: -1e9, trapped: false, open: false }, sprayT = 0, surge = 0;
  const api = {
    plan, C,
    get open() { return isOpen(); },
    /** Tests: force the gate open (true) or shut (false); null follows the tide again. */
    forceGate(v) { force = v; },
    isLive: () => st.state === 'live',
    buildNow() { if (st.state === 'live') return; const g = build(); clock.ms = 1e9; clock.t0 = performance.now(); let s; do { s = g.next(); } while (!s.done); clock.ms = 5; finish(s.value); },
    places: [{ id: 'gull-gates', name: 'The arches of Gullhaven', kind: 'arch', x: plan.arches[0]?.x ?? GULL.x, z: plan.arches[0]?.z ?? GULL.z, get found() { return found('place:gull-gates'); } },
      { id: 'tidegate', name: 'Tide-gate cave', kind: 'cave', x: mo.x, z: mo.z, get found() { return found('place:tidegate'); } }],
    collide(p, r) {
      if (st.state !== 'live' || !inBox(p.x, p.y, p.z, r + 1)) return false;
      let moved = pushOut(solid, p, r);
      if (!isOpen() && plugSdf(p.x, p.y, p.z) < r + 0.2) {   // the tide fills the mouth: push back the way you came
        const a = alongMouth(p), mid = ((A0.x - mi.x) * C.rx + (A0.z - mi.z) * C.rz + (A1.x - mi.x) * C.rx + (A1.z - mi.z) * C.rz) / 2;
        const toward = a < mid ? -1 : 1, edge = toward < 0 ? (A0.x - mi.x) * C.rx + (A0.z - mi.z) * C.rz - (r + C.mouthR * 0.2) : (A1.x - mi.x) * C.rx + (A1.z - mi.z) * C.rz + (r + C.mouthR * 0.2);
        const d = edge - a; p.x += C.rx * d; p.z += C.rz * d; moved = true;
        const t = performance.now() / 1000;
        if (t - said.shut > 9) { said.shut = t; const h = hoursUntilBelow(gameHours(state), GATE_OPEN_BELOW); ui.toast('The tide fills the cave mouth', `The sea surges through to the roof. It will be passable again in ${h < 1 ? 'under an hour' : `about ${Math.round(h)} hours`}, at low tide.`, true); }
      }
      return moved;
    },
    solidAt(x, y, z) { return st.state === 'live' && inBox(x, y, z, 0.5) && solid(x, y, z) < 0.3; },
    airAt(p) { return st.state === 'live' && inChamber(p) && p.y > SEA.y - 1.0; },
    boatGround(x, z) {   // the buttress stands in the water: the boat treats it as land
      const [s, u] = local(x, z); return Math.hypot(s / 13, u / 16) < 1.05 || Math.hypot(x - mo.x, z - mo.z) < 4 ? 2 : null;
    },
    update(dt, t, focus) {
      const d = Math.hypot(focus.x - B.x, focus.z - B.z);
      if (st.state === 'far' && d < 320) { st.state = 'building'; st.gen = build(); }
      else if (st.state !== 'far' && d > 460) dispose();
      if (st.state === 'building') {
        clock.t0 = performance.now(); let s;
        try { s = st.gen.next(); } catch (e) { console.error('Tide-gate cave: build failed:', e); st.state = 'failed'; return; }
        if (s.done) finish(s.value);
      }
      if (st.state !== 'live') return;
      // gate water: from the sea surface at low tide to the roof at high tide; spray bursts while it is shut
      const tide = force === true ? -1 : force === false ? 1 : tideNow();
      const k = sm(GATE_OPEN_BELOW - 0.15, 0.75, tide), wy = mix(SEA.y - 0.05, mo.y + C.mouthR - 0.18, k);
      st.water.position.y = wy; st.water.visible = k > 0.03;
      const lit = 1 - 0.8 * SHARED.night.value; waterMat.color.set('#5fb8c0').multiplyScalar(lit); st.curtain.material.color.set('#4fa6b4').multiplyScalar(lit);   // (unlit water: dark after dark)
      st.curtain.material.opacity = 0.88 * sm(0.35, 0.9, k); st.curtain.visible = k > 0.35;
      const shut = !isOpen();
      if (shut && (sprayT -= dt) <= 0) {   // the sea works at the shut mouth: a slap of water now here, now there
        sprayT = 0.2 + 0.35 * Math.random(); surge = (surge + 1) % 13; const big = surge < 3, a = (Math.random() * 2 - 1) * C.mouthR * 0.9, x = face.x + C.tx * a + C.rx * 0.8, z = face.z + C.tz * a + C.rz * 0.8, y = Math.random() < 0.6 ? SEA.y + 0.05 : mo.y + Math.sqrt(Math.max(0, C.mouthR * C.mouthR - a * a)) - 0.1;   // at the sea's edge or along the lip; every few seconds a swell comes home harder
        touch.drops(big ? 12 : 5, x, y, z, 0.2, (big ? 2.2 : 1) + 1.2 * Math.random(), 0.6, big ? 0.02 : 0.015, C.rx * (big ? 1.3 : 0.7), C.rz * (big ? 1.3 : 0.7)); touch.foam(big ? 3 : 1, x + C.rx * 0.7, z + C.rz * 0.7, 0.5, big ? 0.5 : 0.35, 3, 0.75, 0.6);
      }
      // places and messages
      if (player) {
        const p = player.position;
        if (inChamber(p) || Math.hypot(p.x - C.beach.x, p.z - C.beach.z) < 5) {
          if (!found('place:tidegate')) { mark('place:tidegate'); ui.toast('You found the tide-gate cave', 'A dry grotto behind a mouth the sea closes twice a day.'); onPlace && onPlace(api.places[1]); }
          if (shut && !said.trapped) { said.trapped = true; const h = hoursUntilBelow(gameHours(state), GATE_OPEN_BELOW); ui.toast('The tide has shut the way out', `There is air up here. The sea will fall again in ${h < 1 ? 'under an hour' : `about ${Math.round(h)} hours`}.`, true); }
          if (!shut) said.trapped = false;
        }
      }
    },
  };
  function finish(res) {
    st.res = res; st.group = res.group; st.water = res.water; st.chestMesh = res.chestMesh; st.curtain = res.curtain; st.state = 'live'; st.gen = null;
    st.chestMesh.visible = !found(chestId);
    root.add(res.group);
  }
  // the arches are found by sailing near them
  api.checkArches = (focus) => {
    if (found('place:gull-gates')) return;
    for (const A of plan.arches) if (Math.hypot(focus.x - A.x, focus.z - A.z) < 70) { mark('place:gull-gates'); ui.toast(`You found ${A.name.replace(/^The /, 'the ')}`, 'A chalk arch tall enough to sail a schooner through.'); onPlace && onPlace(api.places[0]); return; }
  };
  if (state.on) state.on('load', () => { if (st.chestMesh) st.chestMesh.visible = !found(chestId); });
  return api;
}

// Emberpeak places (Phase 4, agent T): the hiking trail, the crater lake, hot springs, fumaroles, crystals and the
// ash-and-glow eruption nights. Hooks (islands/volcano.js):
//   shape(I) returns emberShape(I, base)       the trail bench, the gully under the rope bridge, the hot-spring terraces and
//                                              the crater lake basin carved into the cone (so groundAt, the terrain tiles and
//                                              every prop follow them)
//   build(I, ctx): yield* emberBuild(K) before finishIsland
//                                              trail paint is in the shape; this adds the bridge, cairns, the lake and pools,
//                                              fumaroles, and clears the scattered props off the trail
// Runtime (createIslandPlaces in islands-extra/places.js): createEmberpeak(env) -> crystals and hot springs (E), hand-line
// fishing on the crater lake, the eruption nights, and warmCloudyAt(x, z) for the water and zones agents.
//
// Everything here is a pure function of the island and its seed, so every player in co-op gets the same trail.
import * as THREE from 'three';
import { TAU, N, sm, mix, clamp, mulberry } from '../islands/common.js';
import { ISLANDS } from '../atlas.js';
import * as PP from '../poi-props.js';
import { plume as makePlume } from '../shore.js';
import { SHARED } from '../shared.js';
import { SEA } from '../sealevel.js';
import { touch } from '../watertouch.js';   // splashes, rings, drips, sand: one look for all of them

const EMBER = ISLANDS.find((I) => I.id === 'volcano');
export const TRAIL_W = 1.8;            // m: half-width of the flat trail bench
const TRAIL_R = 4.6;                   // m: the bench blends back into the hillside by here (on fill and level ground)
const CUT_LAY = 0.6, CUT_MAX = 10;     // where the bench is cut into the slope or built up over a hollow, the wall or bank lays back:
const TRAIL_RMAX = TRAIL_R + CUT_LAY * CUT_MAX;   // R grows 0.6 m per metre of cut or fill (the follow camera sees out of a cutting)
const GRADE = 0.36;                    // the steepest the A* trail climbs (rise per metre); the player walks up to 2.0
const CELL = 6;                        // A* grid (m): switchback legs are at least this far apart
export const LAKE = { r: 27, y: 126.5, rim: 47 };   // crater lake radius, water level, where the crater carve ends
const POOL_R = 2.3, POOL_TERRACE = 4.4, POOL_BLEND = 7.8, POOL_DEPTH = 0.78;

// ---------------------------------------------------------------------------------------------------------------------
// The plan: computed once per island from the base cone (volcano.js height before our carving)
// ---------------------------------------------------------------------------------------------------------------------
const PLANS = new Map();
export function emberPlan(I, base) {
  let P = PLANS.get(I.id);
  if (!P) { P = makePlan(I, base); PLANS.set(I.id, P); }
  return P;
}

function makePlan(I, base) {
  const H0 = (x, z) => { const h = base.height(x, z); return h == null || !Number.isFinite(h) ? -50 : h; };
  const vp = base.plan, cx = I.x, cz = I.z, rng = mulberry(I.seed * 4241 + 17);
  const crater = (x, z, h) => craterCarve(Math.hypot(x - cx, z - cz), h);
  const Hc = (x, z) => crater(x, z, H0(x, z));

  // --- start: the top of Ember beach (the cove that faces home)
  const cove = vp.coves[0], thS = cove.th;
  let start = null;
  for (let d = 330; d > 60; d -= 1) { const x = cx + Math.sin(thS) * d, z = cz + Math.cos(thS) * d; if (H0(x, z) > 1.5) { start = { x, z }; break; } }
  if (!start) start = { x: cx + Math.sin(thS) * 240, z: cz + Math.cos(thS) * 240 };

  // --- A* over a coarse grid: grade-limited edges make the switchbacks by themselves
  const half = 300, n = Math.ceil(2 * half / CELL) + 1, x0 = cx - half, z0 = cz - half;
  // a 4 m height grid, sampled bilinearly by the search (the cone's own height function is too slow to call per edge)
  const F = 4, fn = Math.ceil(2 * half / F) + 1, fg = new Float32Array(fn * fn);
  for (let j = 0; j < fn; j++) for (let i = 0; i < fn; i++) fg[i + j * fn] = H0(x0 + i * F, z0 + j * F);
  const Hs = (x, z) => {
    const fx = clamp((x - x0) / F, 0, fn - 1.001), fz = clamp((z - z0) / F, 0, fn - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = i + j * fn;
    return (fg[k] * (1 - u) + fg[k + 1] * u) * (1 - v) + (fg[k + fn] * (1 - u) + fg[k + fn + 1] * u) * v;
  };
  const hg = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) hg[i + j * n] = Hs(x0 + i * CELL, z0 + j * CELL);
  const nodeOf = (x, z) => clamp(Math.round((x - x0) / CELL), 0, n - 1) + clamp(Math.round((z - z0) / CELL), 0, n - 1) * n;
  const nx = (k) => x0 + (k % n) * CELL, nz = (k) => z0 + Math.floor(k / n) * CELL;
  const dC = (k) => Math.hypot(nx(k) - cx, nz(k) - cz);
  const MOVES = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]];
  let s0 = nodeOf(start.x, start.z);
  for (let k = 0; k < 40 && hg[s0] < 1.2; k++) s0 = nodeOf(start.x - Math.sin(thS) * k * 2, start.z - Math.cos(thS) * k * 2);
  const g = new Float32Array(n * n).fill(Infinity), from = new Int32Array(n * n).fill(-1), closed = new Uint8Array(n * n);
  const heap = [];   // binary heap of [f, k]
  const push = (f, k) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const RIM = LAKE.rim + 6, hRim = Hc(cx + RIM, cz);
  const heur = (k) => Math.max(Math.max(0, dC(k) - RIM), Math.max(0, hRim - hg[k]) / GRADE) * 1.05;
  g[s0] = 0; push(heur(s0), s0);
  let goal = -1;
  while (heap.length) {
    const [, k] = pop(); if (closed[k]) continue; closed[k] = 1;
    if (dC(k) <= RIM) { goal = k; break; }
    const i = k % n, j = Math.floor(k / n);
    for (const [di, dj] of MOVES) {
      const i2 = i + di, j2 = j + dj; if (i2 < 0 || j2 < 0 || i2 >= n || j2 >= n) continue;
      const k2 = i2 + j2 * n; if (closed[k2]) continue;
      const h1 = hg[k], h2 = hg[k2]; if (h2 < 1.4) continue;
      const len = Math.hypot(di, dj) * CELL, grade = Math.abs(h2 - h1) / len; if (grade > GRADE) continue;
      // no hidden gully or ridge between the two nodes, and not over the crater's inner wall
      let bad = false, cross = 0;
      for (const f of [0.25, 0.5, 0.75]) {
        const x = nx(k) + (nx(k2) - nx(k)) * f, z = nz(k) + (nz(k2) - nz(k)) * f, h = Hs(x, z);
        if (Math.abs(h - mix(h1, h2, f)) > 1.6 || h < 1.2) { bad = true; break; }
        if (f === 0.5) cross = Math.hypot(Hs(x + 3, z) - Hs(x - 3, z), Hs(x, z + 3) - Hs(x, z - 3)) / 6;
      }
      if (bad) continue;
      const c = g[k] + len * (1 + 1.5 * grade + 0.6 * Math.max(0, cross - 0.55)) + 3;
      if (c < g[k2]) { g[k2] = c; from[k2] = k; push(c + heur(k2), k2); }
    }
  }
  const raw = [];
  if (goal >= 0) { for (let k = goal; k >= 0; k = from[k]) raw.push([nx(k), nz(k)]); raw.reverse(); }
  else { // no route (should not happen): a straight line, so the game still runs
    for (let f = 0; f <= 1; f += 0.05) raw.push([mix(start.x, cx, f * 0.8), mix(start.z, cz, f * 0.8)]);
  }
  raw[0] = [start.x, start.z];
  // into the crater: down to the lake shore
  const last = raw[raw.length - 1], th = Math.atan2(last[0] - cx, last[1] - cz);
  for (let d = Math.hypot(last[0] - cx, last[1] - cz) - 4; d > LAKE.r + 2.5; d -= 4) raw.push([cx + Math.sin(th) * d, cz + Math.cos(th) * d]);
  raw.push([cx + Math.sin(th) * (LAKE.r + 2.2), cz + Math.cos(th) * (LAKE.r + 2.2)]);

  // --- smooth (Chaikin), resample every 2 m, profile with a grade limit
  let pts = raw;
  for (let it = 0; it < 3; it++) {
    const q = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    q.push(pts[pts.length - 1]); pts = q;
  }
  let P = resampleXZ(pts, 2);
  for (let it = 0; it < 3; it++) { // even out the grid's small zigzags (the bench is carved to the profile anyway)
    const Q = P.map((p) => p.slice());
    for (let i = 3; i < P.length - 3; i++) { let sx = 0, sz = 0; for (let k = -3; k <= 3; k++) { sx += P[i + k][0]; sz += P[i + k][1]; } Q[i][0] = sx / 7; Q[i][1] = sz / 7; }
    P = resampleXZ(Q, 2);
  }
  const ys = P.map((p) => Hc(p[0], p[1]));
  smoothArr(ys, 3); smoothArr(ys, 3);
  const lock = new Uint8Array(P.length);
  ys[0] = Math.max(ys[0], 1.4); lock[0] = 1;
  for (let k = P.length - 3; k < P.length; k++) { ys[k] = LAKE.y + 0.45; lock[k] = 1; }   // the lake shore

  // --- the rope bridge: a level, straight stretch about halfway up, running across the fall line
  let bridge = null;
  {
    let best = -1, bs = Infinity;
    for (let i = 14; i < P.length - 14; i++) {
      const y = ys[i]; if (y < 45 || y > 95) continue;
      const a = P[i - 6], b = P[i + 6], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
      if (L < 22) continue;                                                         // straight for 24 m
      const rx = P[i][0] - cx, rz = P[i][1] - cz, rl = Math.hypot(rx, rz);
      const across = Math.abs((dx * rx + dz * rz) / (L * rl));                        // 0 = across the fall line
      const lev = Math.abs(ys[i + 6] - ys[i - 6]) / L;
      // keep it clear of the other legs of the trail
      let clear = Infinity; for (let k = 0; k < P.length; k++) if (Math.abs(k - i) > 14) clear = Math.min(clear, Math.hypot(P[k][0] - P[i][0], P[k][1] - P[i][1]));
      if (clear < 24) continue;
      const s = across * 3 + lev * 4 + Math.abs(y - 68) * 0.01;
      if (s < bs) { bs = s; best = i; }
    }
    if (best >= 0) {
      const i = best, a = P[i - 4], b = P[i + 4], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
      const y = ys[i];
      for (let k = i - 6; k <= i + 6; k++) { ys[k] = y; lock[k] = 1; }
      const fx = dx / L, fz = dz / L, rx = P[i][0] - cx, rz = P[i][1] - cz, rl = Math.hypot(rx, rz);
      bridge = { x: P[i][0], z: P[i][1], y, fx, fz, half: 7.2, gx: rx / rl, gz: rz / rl, i };
    }
  }
  gradeLimit(ys, lock, 0.44, 2);
  // switchback landings: where two stretches of the trail pass close (a hairpin), keep them nearly level with each other,
  // so the benches meet without a bank between them; the stretches either side take up the climb (grade limit)
  {
    const pairs = [];
    for (let i = 0; i < P.length; i++) for (let k = i + 3; k < P.length; k++) {
      const d = Math.hypot(P[k][0] - P[i][0], P[k][1] - P[i][1]); if (d < 2 * TRAIL_R + 0.6) pairs.push(i, k, 0.42 * Math.max(0, d - 1.0));
    }
    for (let it = 0; it < 80; it++) {
      for (let q = 0; q < pairs.length; q += 3) {
        const i = pairs[q], k = pairs[q + 1], lim = pairs[q + 2], dy = ys[k] - ys[i];
        if (Math.abs(dy) <= lim) continue;
        const ex = (Math.abs(dy) - lim) * Math.sign(dy);
        if (lock[i] && lock[k]) continue;
        if (lock[i]) ys[k] -= ex; else if (lock[k]) ys[i] += ex; else { ys[k] -= ex / 2; ys[i] += ex / 2; }
      }
      gradeLimit(ys, lock, 0.44, 2);
    }
  }

  // --- hot springs: three pools beside the trail on the lower flank
  const pools = [];
  for (let i = 20; i < P.length - 10 && pools.length < 3; i++) {
    const y = ys[i]; if (y < 28 || y > 88) continue;
    if (pools.some((p) => Math.abs(p.i - i) < 24)) continue;
    if (bridge && Math.abs(i - bridge.i) < 16) continue;
    const a = P[i - 1], b = P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, sx = dz / L, sz = -dx / L;
    let pick = null;
    for (const side of [1, -1, 1.3, -1.3]) {
      const x = P[i][0] + sx * side * 7, z = P[i][1] + sz * side * 7;
      let clear = Infinity; for (let k = 0; k < P.length; k++) if (Math.abs(k - i) > 8) clear = Math.min(clear, Math.hypot(P[k][0] - x, P[k][1] - z));
      const cut = Math.abs(H0(x, z) - y);
      if (clear < POOL_BLEND + TRAIL_R || cut > 5.5) continue;
      if (!pick || cut < pick.cut) pick = { x, z, cut };
    }
    if (pick) pools.push({ x: pick.x, z: pick.z, y, i, col: ['#46d2c4', '#5fd6a8', '#7ac6e0'][pools.length] });
  }

  const T = { pts: P, ys, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const p of P) { T.x0 = Math.min(T.x0, p[0]); T.x1 = Math.max(T.x1, p[0]); T.z0 = Math.min(T.z0, p[1]); T.z1 = Math.max(T.z1, p[1]); }
  T.x0 -= TRAIL_RMAX + 1; T.x1 += TRAIL_RMAX + 1; T.z0 -= TRAIL_RMAX + 1; T.z1 += TRAIL_RMAX + 1;
  T.grid = segGrid(P, TRAIL_RMAX + 1);

  const plan = { I, trail: T, bridge, pools, start, lake: { x: cx, z: cz, ...LAKE }, H0, fumaroles: [], sulphur: [], obsidian: [], cairns: [] };
  const Hp = (x, z) => carve(plan, x, z, H0(x, z));   // the final height (the shape below wraps exactly this)
  plan.H = Hp;

  // --- fumaroles near the top, sulphur crystals round them, obsidian on the old flows; all a short scramble off the trail
  const reach = (x, z, max = 26) => { // a walkable line from the nearest trail point
    const q = nearestTrail(plan, x, z, undefined, true); if (q.d > max) return false;
    const px = P[q.i][0], pz = P[q.i][1], L = Math.hypot(x - px, z - pz), K = Math.ceil(L / 0.8);
    let prev = Hp(px, pz);
    for (let k = 1; k <= K; k++) { const f = k / K, X = mix(px, x, f), Z = mix(pz, z, f), h = Hp(X, Z); if (Math.abs(h - prev) > 0.8 * 1.8 || h < 1) return false; prev = h; }
    return true;
  };
  const off = (x, z, m) => nearestTrail(plan, x, z, undefined, true).d > m;
  for (let t = 0; t < 4000 && plan.fumaroles.length < 5; t++) {
    const a = rng() * TAU, d = 55 + rng() * 85, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d;
    if (plan.fumaroles.some((f) => Math.hypot(f.x - x, f.z - z) < 24) || !off(x, z, 7) || !reach(x, z, 40)) continue;
    plan.fumaroles.push({ x, z, y: Hp(x, z) });
  }
  plan.fumaroles.forEach((f, k) => {
    for (let t = 0; t < 60; t++) {
      const a = rng() * TAU, d = 2 + rng() * 1.6, x = f.x + Math.sin(a) * d, z = f.z + Math.cos(a) * d;
      if (off(x, z, 3) && reach(x, z, 44)) { plan.sulphur.push({ id: 'sulphur-' + k, x, z, y: Hp(x, z) }); break; }
    }
  });
  for (let t = 0; t < 6000 && plan.obsidian.length < 3; t++) {
    const a = rng() * TAU, d = 105 + rng() * 95, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d;
    if (!off(x, z, 4) || !reach(x, z, 20) || plan.obsidian.some((o) => Math.hypot(o.x - x, o.z - z) < 40)) continue;
    plan.obsidian.push({ id: 'obsidian-' + plan.obsidian.length, x, z, y: Hp(x, z) });
  }
  // cairns every ~40 m, just off the bench
  for (let i = 10; i < P.length - 6; i += 20) {
    if (bridge && Math.abs(i - bridge.i) < 10) continue;
    const a = P[i - 1], b = P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, side = (i / 20) % 2 ? 1 : -1;
    const x = P[i][0] + dz / L * side * (TRAIL_W + 0.9), z = P[i][1] - dx / L * side * (TRAIL_W + 0.9);
    plan.cairns.push({ x, z, y: Hp(x, z) });
  }
  plan.length = (P.length - 1) * 2;
  // The gully the bridge spans. The search above can only find a level stretch that runs down the slope, and a gully down the fall line
  // then lay along the path instead of across it: the bridge stood on stilts in a ditch and neither end met the trail. Everything above
  // is planned with that old cut (so every vent, crystal and cairn stays where it was); the ground itself gets a ravine that comes in from
  // the bank, passes under the deck and turns down to the old one's lower end. [m down the slope, m across, level from the deck]
  if (bridge) {
    const s = -Math.sign(bridge.fx * bridge.gx + bridge.fz * bridge.gz) || 1, ax = -bridge.fx * s, az = -bridge.fz * s, d = ax * bridge.gz - az * bridge.gx > 0 ? 1 : -1, px = -az * d, pz = ax * d;
    plan.gully = [[-3.5, -16, 4.5], [-1, -7, -3.4], [0, 0, -5.2], [1, 6, -5.8], [5, 11, -6.8], [12, 11, -10], [20.5, 7, -15.6]].map(([u, v, y]) => [bridge.x + ax * u + px * v, bridge.z + az * u + pz * v, bridge.y + y]);
    for (const c of plan.cairns) c.y = Hp(c.x, c.z);
  }
  return plan;
}

function resampleXZ(pts, ds) {
  const out = [[pts[0][0], pts[0][1]]]; let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    let ax = pts[i - 1][0], az = pts[i - 1][1]; const bx = pts[i][0], bz = pts[i][1];
    let seg = Math.hypot(bx - ax, bz - az);
    while (carry + seg >= ds) { const t = (ds - carry) / seg; ax += (bx - ax) * t; az += (bz - az) * t; seg = Math.hypot(bx - ax, bz - az); carry = 0; out.push([ax, az]); }
    carry += seg;
  }
  const L = pts[pts.length - 1]; if (Math.hypot(L[0] - out[out.length - 1][0], L[1] - out[out.length - 1][1]) > ds * 0.3) out.push([L[0], L[1]]);
  return out;
}
function smoothArr(a, r) { const b = a.slice(); for (let i = 0; i < a.length; i++) { let s = 0, c = 0; for (let k = -r; k <= r; k++) { const j = i + k; if (j >= 0 && j < a.length) { s += b[j]; c++; } } a[i] = s / c; } }
function gradeLimit(y, lock, G, ds) {
  // the limit per sample: G, or (between two locked stretches that climb more than G allows, such as the bridge deck and
  // the lake shore) up to 1.7 times the grade that stretch needs (at most 0.95), so the climb is spread along it instead of left as a step
  const m = new Float32Array(y.length).fill(G * ds);
  for (let a = 0; a < y.length;) {
    if (!lock[a]) { a++; continue; }
    let b = a + 1; while (b < y.length && !lock[b]) b++;
    if (b < y.length && b > a + 1) { const need = Math.abs(y[b] - y[a]) / (b - a); if (need * 1.1 > G * ds) for (let i = a; i <= b; i++) m[i] = Math.min(need * 1.7, 0.95 * ds); }
    a = b;
  }
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < y.length; i++) if (!lock[i]) y[i] = clamp(y[i], y[i - 1] - m[i], y[i - 1] + m[i]);
    for (let i = y.length - 2; i >= 0; i--) if (!lock[i]) y[i] = clamp(y[i], y[i + 1] - m[i + 1], y[i + 1] + m[i + 1]);
  }
}
function segGrid(P, pad) {
  const cells = new Map(), C = 8;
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
/** Nearest trail point: { d, i (sample index), y (trail level there) }. Cheap (grid). */
export function nearestTrail(plan, x, z, out = { d: Infinity, i: 0, y: 0 }, brute = false) {
  const T = plan.trail; out.d = Infinity;
  if (!brute && (x < T.x0 || x > T.x1 || z < T.z0 || z > T.z1)) return out;
  const l = T.grid.cells.get(Math.floor(x / T.grid.C) * 65536 + Math.floor(z / T.grid.C));
  if (l) for (const i of l) { segD(x, z, T.pts[i], T.pts[i + 1], _sq); if (_sq.d < out.d) { out.d = _sq.d; out.i = _sq.t < 0.5 ? i : i + 1; out.y = mix(T.ys[i], T.ys[i + 1], _sq.t); } }
  if (out.d === Infinity && brute) { // far from the trail: brute force (planning and tests only)
    for (let i = 0; i < T.pts.length - 1; i++) { segD(x, z, T.pts[i], T.pts[i + 1], _sq); if (_sq.d < out.d) { out.d = _sq.d; out.i = _sq.t < 0.5 ? i : i + 1; out.y = mix(T.ys[i], T.ys[i + 1], _sq.t); } }
  }
  return out;
}

// crater: a lake basin inside the rim, its shore just above the water, eased back into the cone by the rim
function craterCarve(d, h) {
  const R0 = LAKE.r, R2 = LAKE.rim;
  if (d >= R2 + 8) return h;
  let c;
  if (d < R0) c = LAKE.y - 0.5 - 4.8 * (1 - (d / R0) ** 2);
  else if (d < R0 + 3) c = mix(LAKE.y - 0.5, LAKE.y + 0.35, sm(R0, R0 + 3, d));
  else c = LAKE.y + 0.35 + 0.012 * (d - R0 - 3) ** 2;
  return mix(c, h, sm(R2 - 2, R2 + 8, d));
}

// The carve: crater, trail bench, hot-spring terraces and basins, the gully under the bridge. Pure, cheap away from them.
const _nt = { d: 0, i: 0, y: 0 };
function carve(plan, x, z, h) {
  const I = plan.I, dx = x - I.x, dz = z - I.z, d2 = dx * dx + dz * dz;
  if (d2 > 340 * 340) return h;
  if (d2 < (LAKE.rim + 8) ** 2) h = craterCarve(Math.sqrt(d2), h);
  const T = plan.trail;
  if (x > T.x0 && x < T.x1 && z > T.z0 && z < T.z1) {
    const l = T.grid.cells.get(Math.floor(x / T.grid.C) * 65536 + Math.floor(z / T.grid.C));
    if (l) {
      // the bench and its blend exactly as planned (every leg within TRAIL_R, weighted); then, beyond that, the nearest leg's
      // cut wall or fill bank lays back with the depth of the cut (the bridge's gully keeps its own banks)
      let sw = 0, sy = 0, wm = 0, dn = Infinity, tn = 0;
      for (const i of l) {
        segD(x, z, T.pts[i], T.pts[i + 1], _sq); if (_sq.d >= TRAIL_RMAX) continue;
        const ty = mix(T.ys[i], T.ys[i + 1], _sq.t); if (_sq.d < dn) { dn = _sq.d; tn = ty; }
        if (_sq.d >= TRAIL_R) continue;
        const w = sm(TRAIL_R, TRAIL_W, _sq.d), w4 = w * w * w * w + 1e-9;
        sw += w4; sy += w4 * ty; if (w > wm) wm = w;
      }
      const B = plan.bridge, nearB = B && Math.abs((x - B.x) * B.gz - (z - B.z) * B.gx) < 14 && Math.abs((x - B.x) * B.gx + (z - B.z) * B.gz - 8) < 52;
      const wl = dn < TRAIL_RMAX && !nearB ? sm(TRAIL_R + CUT_LAY * Math.min(CUT_MAX, Math.abs(h - tn)), TRAIL_W, dn) : 0;
      if (wm > 0) h = mix(h, sy / sw, Math.max(wm, wl)); else if (wl > 0) h = mix(h, tn, wl);
    }
  }
  for (const p of plan.pools) {
    const e = Math.hypot(x - p.x, z - p.z); if (e > POOL_BLEND) continue;
    h = mix(h, p.y, sm(POOL_BLEND, POOL_TERRACE, e));
    if (e < POOL_R + 0.4) h = Math.min(h, p.y - POOL_DEPTH * (1 - sm(POOL_R * 0.35, POOL_R + 0.4, e)));
  }
  const B = plan.bridge;
  if (B) {
    const ex = x - B.x, ez = z - B.z, along = ex * B.gx + ez * B.gz, across = Math.abs(ex * B.gz - ez * B.gx);
    if (across < 7 && along > -30 && along < 46) {
      // the gully keeps about the same depth as it runs down the slope (under the deck it is cut to the bridge's own level);
      // where another leg of the trail crosses it higher up, it shallows out under that leg's bench (no pit in the path)
      let depth = 5.2 * (plan.gully ? sm(13, 19, along) : sm(-30, -18, along)) * (1 - sm(22, 46, along)), dTrail = Infinity;
      const T = plan.trail, l = T.grid.cells.get(Math.floor(x / T.grid.C) * 65536 + Math.floor(z / T.grid.C));
      if (l) for (const i of l) { if (Math.abs(i - B.i) <= 10) continue; segD(x, z, T.pts[i], T.pts[i + 1], _sq); dTrail = Math.min(dTrail, _sq.d); }
      depth *= sm(TRAIL_W + 0.5, TRAIL_R + 2, dTrail);
      const deck = B.y - depth - 0.06 * along, floor = mix(Math.min(deck, h - depth), h - depth, sm(6, 14, Math.abs(along)));
      if (depth > 0) h = Math.min(h, mix(floor, h, sm(1.6, 6.6, across)));
    }
    if (plan.gully && ex * ex + ez * ez < 34 * 34) {
      const Q = plan.gully; let d = Infinity, y = 0;
      for (let i = 0; i < Q.length - 1; i++) { segD(x, z, Q[i], Q[i + 1], _sq); if (_sq.d < d) { d = _sq.d; y = mix(Q[i][2], Q[i + 1][2], _sq.t); } }
      if (d < 6.6 && y < h) {
        let k = sm(6.6, 1.4 + 0.5 * N(x * 0.3, z * 0.3), d), dTrail = Infinity;
        const T = plan.trail, l = T.grid.cells.get(Math.floor(x / T.grid.C) * 65536 + Math.floor(z / T.grid.C));
        if (l) for (const i of l) { if (Math.abs(i - B.i) <= 5) continue; segD(x, z, T.pts[i], T.pts[i + 1], _sq); dTrail = Math.min(dTrail, _sq.d); }
        h = mix(h, y, k * sm(TRAIL_W + 0.5, TRAIL_R + 1, dTrail));
      }
    }
  }
  return h;
}

// ---------------------------------------------------------------------------------------------------------------------
// Shape hook
// ---------------------------------------------------------------------------------------------------------------------
const PATH_C = new THREE.Color('#8a7660'), PATH_EDGE = new THREE.Color('#6b5a4a'), SINTER = new THREE.Color('#e6dcc2'), OCHRE = new THREE.Color('#c98a3a'),
  SULPH = new THREE.Color('#d9c650'), RUST = new THREE.Color('#9a4e2e'), LAKESH = new THREE.Color('#cfc7a8'), ALGA = new THREE.Color('#6f8f4a'), _tc = new THREE.Color();
/** volcano.js shape(I) wraps its result with this: same fields, carved height and painted trail. */
export function emberShape(I, base) {
  let plan;
  try { plan = emberPlan(I, base); } catch (e) { console.warn(`Emberpeak trail: planning failed (${e.message})`); return base; }
  const height = (x, z) => { const h = base.height(x, z); return h == null || !Number.isFinite(h) ? h : carve(plan, x, z, h); };
  const color = (x, z, h, ny, out) => {
    base.color(x, z, h, ny, out);
    const dx = x - I.x, dz = z - I.z, d = Math.hypot(dx, dz);
    if (d < LAKE.rim + 6 && h > LAKE.y - 1) out.lerp(LAKESH, sm(LAKE.r + 6, LAKE.r + 1.5, d) * 0.85);   // pale sinter round the lake
    const q = nearestTrail(plan, x, z, _nt);
    if (q.d < TRAIL_W + 1.6) {   // trodden cinder with a ragged edge; not down in the gully, where the way is the bridge's deck
      const e = q.d + 0.45 * N(x * 0.7, z * 0.7), on = sm(-1.6, -0.5, h - q.y); if (on > 0) out.lerp(_tc.copy(PATH_C).lerp(PATH_EDGE, sm(TRAIL_W - 0.9, TRAIL_W + 0.1, e)), sm(TRAIL_W + 1.2, TRAIL_W - 0.5, e) * 0.85 * on);
    }
    for (const p of plan.pools) {
      const e = Math.hypot(x - p.x, z - p.z); if (e > POOL_BLEND) continue;
      // a travertine terrace: cream sinter in scalloped steps, stained by the water that spills over one side and runs off down the slope
      const a = Math.atan2(x - p.x, z - p.z), w = e + 0.5 * N(x * 0.8, z * 0.8) + 0.35 * Math.sin(a * 5 + p.x), spill = sm(0.25, 0.9, N(Math.cos(a) * 1.6 + p.z, Math.sin(a) * 1.6));
      out.lerp(SINTER, sm(POOL_BLEND - 1.2, POOL_R + 1.1, w) * 0.85);
      out.lerp(OCHRE, sm(POOL_BLEND, POOL_R + 0.4, e) * sm(POOL_R - 0.6, POOL_R + 0.3, e) * (0.12 + 0.6 * spill));       // iron in the run-off
      out.lerp(ALGA, sm(POOL_R + 1.3, POOL_R + 0.3, w) * sm(POOL_R - 0.5, POOL_R + 0.2, e) * (0.7 - 0.5 * spill));        // and green where it only laps
    }
    for (const f of plan.fumaroles) { const e = Math.hypot(x - f.x, z - f.z); if (e < 7) { const w = e + 1.1 * N(x * 0.45, z * 0.45) + 0.5 * N(x * 1.3, z * 1.3); out.lerp(_tc.copy(SULPH).lerp(RUST, sm(1.5, 3.4, w)), sm(6, 1.8, w) * 0.8); } }
    return out;
  };
  return Object.assign(Object.create(base), base, { height, color, ember: plan });
}

// ---------------------------------------------------------------------------------------------------------------------
// Build hook: props for the near island (streamed and disposed with it)
// ---------------------------------------------------------------------------------------------------------------------
let LAKE_MAT = null, POOL_MAT = null;
function waterMats(makeToon) {
  if (!LAKE_MAT) {
    LAKE_MAT = makeToon({ color: '#36c2b8', key: 'isx-lake' }); LAKE_MAT.transparent = true; LAKE_MAT.opacity = 0.84; LAKE_MAT.depthWrite = false;
    POOL_MAT = makeToon({ vertexColors: true, key: 'isx-pool' }); POOL_MAT.transparent = true; POOL_MAT.opacity = 0.82; POOL_MAT.depthWrite = false;
  }
  return { lake: LAKE_MAT, pool: POOL_MAT };
}

/** volcano.js build: `yield* emberBuild(K)` just before finishIsland(K). */
export function* emberBuild(K) {
  const plan = K.shape.ember; if (!plan) return;
  const S = K.ctx.shore, I = K.I, b = K.builder, rng = mulberry(I.seed * 313 + 5), H = K.H;
  // 1. clear scattered props and colliders off the trail, the pools, the lake shore and the bridge gully
  const keep = (x, z) => {
    if (nearestTrail(plan, x, z, _nt).d < TRAIL_W + 1.3) return false;
    for (const p of plan.pools) if (Math.hypot(x - p.x, z - p.z) < POOL_TERRACE + 0.6) return false;
    const B = plan.bridge; if (B) { const ex = x - B.x, ez = z - B.z; if (Math.abs(ex * B.gz - ez * B.gx) < 7 && Math.abs(ex * B.gx + ez * B.gz) < 9) return false; }
    if (Math.hypot(x - I.x, z - I.z) < LAKE.r + 4) return false;
    return true;
  };
  for (const [, l] of K.sc.items) { let w = 0; for (let o = 0; o < l.length; o += 13) { if (keep(l[o], l[o + 2])) { if (w !== o) for (let k = 0; k < 13; k++) l[w + k] = l[o + k]; w += 13; } } l.length = w; }
  for (const [key, l] of [...K.sc.items]) if (!l.length) K.sc.items.delete(key);
  for (let i = K.obstacles.length - 1; i >= 0; i--) { const o = K.obstacles[i]; if (!keep(o.x, o.z)) K.obstacles.splice(i, 1); }
  yield 'trail-clear';

  // 2. cairns: three or four stacked stones
  const STONE = ['#5a5250', '#6d625c', '#4a4442', '#7a6e66'].map((c) => S.C(c));
  for (const c of plan.cairns) {
    let y = c.y - 0.1; const n = 3 + ((rng() * 2) | 0);
    for (let k = 0; k < n; k++) { const s = 0.42 - k * 0.07 + rng() * 0.05; b.add(S.unitIco, S.mat(c.x + (rng() - 0.5) * 0.08, y + s * 0.45, c.z + (rng() - 0.5) * 0.08, rng(), rng() * TAU, rng(), s, s * 0.7, s), STONE[k % 4], { jitter: 0.1 }); y += s * 0.75; }
    K.obstacles.push({ x: c.x, z: c.z, r: 0.45 });
  }
  // trailhead: two posts and a lintel with a carved ember (a sign without words)
  { const p = plan.trail.pts, a = p[0], n2 = p[3], dx = n2[0] - a[0], dz = n2[1] - a[1], L = Math.hypot(dx, dz) || 1, sx = dz / L, sz = -dx / L, y = H(a[0], a[1]);
    for (const s of [-1, 1]) { S.cyl(b, a[0] + sx * s * 1.6, y - 0.2, a[1] + sz * s * 1.6, 0.12, 2.6, S.C('#6b4a32')); K.obstacles.push({ x: a[0] + sx * s * 1.6, z: a[1] + sz * s * 1.6, r: 0.2 }); }
    S.box(b, a[0], y + 2.45, a[1], 3.7, 0.22, 0.3, S.C('#7d5638'), Math.atan2(sx, sz) + Math.PI / 2);
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { const w = k * 1.26 + rng(), x = a[0] + sx * s * 1.6 + Math.sin(w) * 0.26, z = a[1] + sz * s * 1.6 + Math.cos(w) * 0.26, r = 0.17 + rng() * 0.1; b.add(S.unitIco, S.mat(x, H(x, z) + 0.05, z, rng(), rng() * TAU, 0, r, r * 0.8, r), STONE[k % 4], { jitter: 0.1 }); }   // stones packed round the posts
    S.box(b, a[0], y + 2.05, a[1], 0.5, 0.5, 0.08, S.C('#d0602e'), Math.atan2(sx, sz) + Math.PI / 2, 0, Math.PI / 4);
    K.landmarks.push({ name: 'Emberpeak trail', x: a[0], y: y + 2, z: a[1] }); }
  yield 'cairns';

  // 3. the rope bridge over the gully: planks with a little sag, posts, hand ropes; walk surface as small level squares
  const B = plan.bridge;
  if (B) {
    const n = 22, L = B.half * 2, PL = S.C('#8c6a48'), PL2 = S.C('#76563a'), ROPE = S.C('#cdb88a'), ry = Math.atan2(B.fx, B.fz);
    for (let k = 0; k < n; k++) {
      const f = (k + 0.5) / n, u = (f - 0.5) * L, sag = 0.1 * Math.sin(f * Math.PI);
      b.add(S.unitBox, S.mat(B.x + B.fx * u, B.y - 0.08 - sag, B.z + B.fz * u, 0, ry, (rng() - 0.5) * 0.04, 1.5, 0.07, L / n * 0.86), k % 2 ? PL : PL2, { jitter: 0.12 });
    }
    const sx = B.fz, sz = -B.fx;
    for (const e of [-1, 1]) for (const s of [-1, 1]) {
      const px = B.x + B.fx * e * (B.half + 0.35) + sx * s * 0.85, pz = B.z + B.fz * e * (B.half + 0.35) + sz * s * 0.85;
      S.cyl(b, px, H(px, pz) - 0.4, pz, 0.1, 1.6 + (B.y - H(px, pz)) + 0.4, S.C('#5e4230'));
      K.obstacles.push({ x: px, z: pz, r: 0.16 });
      // a collar of stones wedged round the post, the rope's lashing, and the stay that takes the pull back to a peg
      for (let k = 0; k < 4; k++) { const a = k * 1.57 + rng(), x = px + Math.sin(a) * 0.2, z = pz + Math.cos(a) * 0.2, r = 0.13 + rng() * 0.07; b.add(S.unitIco, S.mat(x, H(x, z) + 0.03, z, rng(), rng() * TAU, 0, r, r * 0.75, r), STONE[k], { jitter: 0.1 }); }
      S.cyl(b, px, B.y + 0.86, pz, 0.125, 0.16, ROPE);
      const gx = px + B.fx * e * 1.5 + sx * s * 0.35, gz = pz + B.fz * e * 1.5 + sz * s * 0.35, gy = H(gx, gz);
      b.add(S.tubeGeo([new THREE.Vector3(px, B.y + 1.3, pz), new THREE.Vector3(gx, gy + 0.1, gz)], [0.02, 0.02], 4, false), null, ROPE); S.cyl(b, gx, gy - 0.1, gz, 0.045, 0.3, S.C('#5e4230'));
    }
    for (const s of [-1, 1]) b.add(S.tubeGeo([-1, -0.5, 0, 0.5, 1].map((f) => new THREE.Vector3(B.x + B.fx * f * (B.half + 0.35) + sx * s * 0.55, B.y - 0.16 - 0.1 * (1 - f * f), B.z + B.fz * f * (B.half + 0.35) + sz * s * 0.55)), [0.045, 0.045, 0.045, 0.045, 0.045], 4, false), null, ROPE);   // the cables under the planks
    for (const s of [-1, 1]) for (const hgt of [0.95, 0.5]) {
      const pts = []; for (let k = 0; k <= 16; k++) { const f = k / 16, u = (f - 0.5) * (L + 0.7); pts.push(new THREE.Vector3(B.x + B.fx * u + sx * s * 0.82, B.y + hgt - 0.22 * Math.sin(f * Math.PI), B.z + B.fz * u + sz * s * 0.82)); }
      b.add(S.tubeGeo(pts, pts.map(() => 0.025), 4, false), null, ROPE);
    }
    for (let k = 1; k < 12; k++) { const f = k / 12, u = (f - 0.5) * L; for (const s of [-1, 1]) { const x = B.x + B.fx * u + sx * s * 0.82, z = B.z + B.fz * u + sz * s * 0.82, yb = B.y - 0.1 * Math.sin(f * Math.PI); b.add(S.unitCyl5, S.mat(x, yb, z, 0, 0, 0, 0.012, 0.95 - 0.22 * Math.sin(f * Math.PI) + 0.1 * Math.sin(f * Math.PI), 0.012), ROPE); } }
    for (let u = -B.half - 0.6; u <= B.half + 0.6; u += 0.6) { const x = B.x + B.fx * u, z = B.z + B.fz * u; K.walk.push({ x0: x - 0.75, x1: x + 0.75, z0: z - 0.75, z1: z + 0.75, y: B.y }); }
    K.landmarks.push({ name: 'Rope bridge', x: B.x, y: B.y, z: B.z });
  }
  yield 'bridge';

  // 4. the crater lake and the hot pools (water surfaces), steam over each pool
  const M = waterMats(K.ctx.makeToonMaterial);
  const lake = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r + 2.6, 48).rotateX(-Math.PI / 2), M.lake);
  lake.position.set(I.x, LAKE.y, I.z); lake.name = 'isx-crater-lake'; lake.renderOrder = 2; K.group.add(lake);
  const pb = new S.Builder(91), tc = new THREE.Color();
  for (const p of plan.pools) {
    const c0 = S.C(p.col), c1 = S.C('#2a8f9a');
    pb.add(new THREE.CircleGeometry(POOL_R + 0.25, 20).rotateX(-Math.PI / 2), S.mat(p.x, p.y - 0.12, p.z), (v) => tc.copy(c1).lerp(c0, sm(0, POOL_R, Math.hypot(v.x - p.x, v.z - p.z))));
  }
  // the pools' rims: scalloped lips of sinter with the way in left open on the trail's side, and a few dark blocks and ferns that like the steam
  const LIP = ['#efe6cf', '#ddcfb0', '#d6b98c'].map((c) => S.C(c));
  for (const p of plan.pools) {
    const t = plan.trail.pts[p.i], way = Math.atan2(t[0] - p.x, t[1] - p.z);
    for (let k = 0; k < 13; k++) {
      const a = k / 13 * TAU + rng() * 0.25, off = Math.abs(Math.atan2(Math.sin(a - way), Math.cos(a - way))); if (off < 0.6) continue;
      const R = POOL_R + 0.42 + rng() * 0.16, x = p.x + Math.sin(a) * R, z = p.z + Math.cos(a) * R, w = 0.42 + rng() * 0.24;
      b.add(S.unitIco, S.mat(x, H(x, z) + 0.01, z, 0, a, 0, w, 0.09 + rng() * 0.08, 0.26 + rng() * 0.12), LIP[(rng() * 3) | 0], { jitter: 0.06 });
    }
    for (let k = 0; k < 9; k++) {
      const a = way + 1 + k / 9 * (TAU - 2) + rng() * 0.3, R = POOL_TERRACE + 0.3 + rng() * 0.9, x = p.x + Math.sin(a) * R, z = p.z + Math.cos(a) * R;
      if (nearestTrail(plan, x, z, _nt).d < TRAIL_W + 1.4 || S.slopeAt(H, x, z) > 1.1) continue;
      if (k % 3) K.sc.addOn(H, 'fern', x, z, { ry: rng() * TAU, s: 0.7 + rng() * 0.5 }); else K.sc.addOn(H, 'rockB', x, z, { ry: rng() * TAU, s: 0.3 + rng() * 0.25, c: STONE[k % 4] });
    }
  }
  if (pb.tris) { const pm = new THREE.Mesh(pb.geometry(), M.pool); pm.name = 'isx-pools'; pm.renderOrder = 2; K.group.add(pm); }
  const plumes = [];
  for (const p of plan.pools) plumes.push(S.plume(p.x, p.y, p.z, { count: 14, rise: 6, spread: 2.4, size: 3.2, life: 5, opacity: 0.4 }));
  for (const f of plan.fumaroles) {
    plumes.push(S.plume(f.x, f.y + 0.2, f.z, { count: 16, rise: 9, spread: 1.6, size: 3.6, life: 4.5, opacity: 0.55, color: '#f3f0e2' }));
    for (let k = 0; k < 7; k++) { const a = rng() * TAU, r = 0.6 + rng() * 1.6, x = f.x + Math.sin(a) * r, z = f.z + Math.cos(a) * r; b.add(S.unitIco, S.mat(x, H(x, z) - 0.05, z, rng(), rng() * TAU, 0, 0.3 + rng() * 0.35, 0.18, 0.3 + rng() * 0.3), S.C(k % 3 ? '#d6c04a' : '#b57a3a'), { jitter: 0.15 }); }
    K.obstacles.push({ x: f.x, z: f.z, r: 0.7 });
  }
  plumes.push(S.plume(I.x - 6, LAKE.y, I.z + 5, { count: 26, rise: 14, spread: 30, size: 9, life: 9, opacity: 0.32 }));   // the lake steams
  for (const p of plumes) K.group.add(p.obj);
  K.updaters.push((dt, t) => { for (const p of plumes) p.update(dt, t); });
  K.disposers.push(() => { for (const p of plumes) p.dispose(); });
  K.landmarks.push({ name: 'Crater lake', x: I.x, y: LAKE.y, z: I.z });
  plan.pools.forEach((p, i) => K.landmarks.push({ name: i ? 'Hot spring' : 'Hot springs', x: p.x, y: p.y, z: p.z }));
  K.anchors.ember = { trail: plan.trail.pts.length, pools: plan.pools.map((p) => ({ x: p.x, y: p.y, z: p.z })), lake: { x: I.x, y: LAKE.y, z: I.z, r: LAKE.r } };
  yield 'ember';
}

// ---------------------------------------------------------------------------------------------------------------------
// Eruption nights: rare, from the day count (the same night for everyone). After one the sea round Emberpeak runs warm
// and cloudy until the next evening. seafloor.js (agent L) has its own, rarer eruptions on the sea floor; they are separate.
// ---------------------------------------------------------------------------------------------------------------------
const hash1 = (n) => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
const baseErupt = (day) => day >= 3 && hash1(day * 1.618 + 7) < 0.12;
/** True if the night that starts on the evening of `day` is an eruption night (about one night in nine, never two running). */
export function eruptsOn(day) { return baseErupt(day) && !baseErupt(day - 1); }
const ER_START = 19.8, ER_FULL = 21, ER_FADE = 3.6, ER_END = 5.2;
/** Eruption strength 0..1 on `day` at `hour` (rumbling from 19:48, full from 21:00, dying away by 05:12). */
export function eruptionAt(day, hour) {
  if (hour >= ER_START && eruptsOn(day)) return sm(ER_START, ER_FULL, hour);
  if (hour < ER_END && eruptsOn(day - 1)) return 1 - sm(ER_FADE, ER_END, hour);
  return 0;
}
/** How warm and cloudy the eruption leaves the sea, 0..1 over time: from the eruption to the next evening. */
export function warmthAt(day, hour) {
  if (eruptsOn(day) && hour >= ER_START) return sm(ER_START, 22.5, hour);
  if (eruptsOn(day - 1)) return 1 - sm(16, 20.5, hour);
  return 0;
}
const CLOCK = { day: 1, hour: 12, force: null };   // the runtime keeps this current; tests may force an eruption
/** For the water (agent Q) and zones: 0..1, how warm and cloudy the sea is at (x, z) right now (0 almost always). */
export function warmCloudyAt(x, z) {
  const kt = CLOCK.force != null ? CLOCK.force : warmthAt(CLOCK.day, CLOCK.hour); if (kt <= 0) return 0;
  const d = Math.hypot(x - EMBER.x, z - EMBER.z), lobe = 120 * N(Math.atan2(x - EMBER.x, z - EMBER.z) * 1.3, 4.2);
  return kt * (1 - sm(EMBER.r + 150, EMBER.r + 1250 + lobe, d));
}
export function warmCloudyAtTime(x, z, day, hour) { const k = CLOCK.force, d = CLOCK.day, h = CLOCK.hour; CLOCK.force = null; CLOCK.day = day; CLOCK.hour = hour; const v = warmCloudyAt(x, z); CLOCK.force = k; CLOCK.day = d; CLOCK.hour = h; return v; }

let SOFT = null;
function softTex() {
  if (SOFT) return SOFT;
  const n = 64, d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const r = Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) / (n / 2), a = Math.max(0, 1 - r) ** 1.8, k = (j * n + i) * 4; d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = Math.round(a * 255); }
  SOFT = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); SOFT.magFilter = SOFT.minFilter = THREE.LinearFilter; SOFT.needsUpdate = true; return SOFT;
}
/** A flake of ash: a ragged little chip (the soft spot above thins to nothing at a few pixels). */
function flakeTex() {
  const n = 8, d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i - 3.5, y = j - 3.5, k = (j * n + i) * 4; d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = 255 * clamp(3.3 - Math.hypot(x + 0.4 * y, y * 1.25) + 0.5 * Math.sin(Math.atan2(y, x) * 3), 0, 1); }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

export function makeEruptionFX(scene) {
  const g = new THREE.Group(); g.name = 'isx-eruption'; g.visible = false; scene.add(g);
  const top = LAKE.y + 6, cx = EMBER.x, cz = EMBER.z;
  const glowM = new THREE.SpriteMaterial({ map: softTex(), color: '#ff6a1e', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 });
  const glow = new THREE.Sprite(glowM); glow.position.set(cx, top + 18, cz); glow.scale.set(190, 150, 1); g.add(glow);
  const coreM = new THREE.SpriteMaterial({ map: softTex(), color: '#ffd27a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 });
  const core = new THREE.Sprite(coreM); core.position.set(cx, top + 4, cz); core.scale.set(70, 40, 1); g.add(core);
  // lava fountain
  const NL = 180, lp = new Float32Array(NL * 3), lseed = new Float32Array(NL * 4);
  for (let i = 0; i < NL; i++) { lseed[i * 4] = hash1(i + 1); lseed[i * 4 + 1] = hash1(i + 91) * TAU; lseed[i * 4 + 2] = 18 + 26 * hash1(i + 191); lseed[i * 4 + 3] = 2 + 9 * hash1(i + 291); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
  const lm = new THREE.PointsMaterial({ map: softTex(), color: '#ffae3a', size: 2.4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 });
  const lava = new THREE.Points(lg, lm); lava.frustumCulled = false; g.add(lava);
  // the ash: a thin dark plume that leans off downwind on any day, and grows to a column on an eruption night. One draw, moved by its shader
  const plume = makePlume(cx, top, cz, { name: 'ember-ash', count: 190, life: 64, bow: 1, sky: 0.22, dark: 0.12, color: '#544c49', lean: 6 }), U = plume.uniforms, ash = plume.obj; ash.frustumCulled = false; scene.add(ash); ash.visible = false;
  // lightning in the plume
  const NB = 14, bp = new Float32Array(NB * 2 * 3), bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bp, 3));
  const bm = new THREE.LineBasicMaterial({ color: '#e8e0ff', transparent: true, opacity: 0, fog: false, depthWrite: false, blending: THREE.AdditiveBlending });
  const bolt = new THREE.LineSegments(bg, bm); bolt.frustumCulled = false; g.add(bolt);
  // ash falling round the viewer
  const NF = 420, fp = new Float32Array(NF * 3), fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  const fm = new THREE.PointsMaterial({ map: flakeTex(), color: '#8a827c', size: 0.22, transparent: true, depthWrite: false, opacity: 0 }), FLAKE = new THREE.Color('#8b837d'), DAILY = 56;   // (DAILY: the flakes about you on an ordinary day)
  const fall = new THREE.Points(fg, fm); fall.frustumCulled = false; scene.add(fall); fall.visible = false; fall.name = 'ember-fall';
  for (let i = 0; i < NF; i++) { fp[i * 3] = (hash1(i + 3) - 0.5) * 70; fp[i * 3 + 1] = hash1(i + 33) * 40; fp[i * 3 + 2] = (hash1(i + 333) - 0.5) * 70; }
  let boltT = 0, boltNext = 2, flash = 0, seed = 1, kf = 0, inside = false, look = 0; const was = new THREE.Vector3();
  return {
    flash: () => flash,
    ash, fall,
    /** ground(x, z): the height of the land there (no ash falls in a cave). */
    update(dt, t, k, view, dist, wind, ground) {
      // the plume: how strong the wind is says how far it leans; k, how much comes out
      ash.visible = dist < 9500;
      if (ash.visible) {
        const w = Math.min(wind.speed, 16), rise = (150 - 4 * w) * (1 - k) + 480 * k, run = ((60 + 26 * w) * (1 - k) + (260 + 26 * w) * k) / rise, h = Math.hypot(wind.x, wind.z) || 1;
        plume.update(dt, t); plume.wind(wind.x / h * run, wind.z / h * run); U.uRise.value = rise; U.uSpread.value = 16 + 84 * k; U.uSize.value.set(13 + 82 * k, 74 + 216 * k); U.uA.value = 0.21 + 0.24 * k;
        const f = k * (0.85 + 0.1 * Math.sin(t * 7.3)); U.uFire.value.setRGB(0.34 * f, 0.075 * f, 0.02 * f);
      }
      // the flakes: a few on the island on any day, more to leeward; a fall of them on an eruption night
      const lee = dist < 700 ? sm(-0.5, 0.7, ((view.x - cx) * wind.x + (view.z - cz) * wind.z) / Math.max(1, Math.hypot(view.x - cx, view.z - cz) * Math.hypot(wind.x, wind.z))) : 0;
      if ((look -= dt) <= 0) { look = 0.4; inside = dist < 700 && !!ground && view.y < ground(view.x, view.z) - 0.5; }
      const want = view.y < SEA.y || SHARED.indoors.value > 0.5 || inside ? 0 : Math.max(k * (1 - sm(1200, 3200, dist)), (0.5 + 0.5 * lee) * (1 - sm(470, 640, dist)));
      kf += clamp(want - kf, -dt * 1.5, dt * 1.5); fall.visible = kf > 0.02;
      if (fall.visible) {
        const n = Math.round(mix(DAILY, NF, sm(0, 0.6, k))), sc = mix(0.22, 0.36, k), R = 35, dx = view.x - was.x, dy = view.y - was.y, dz = view.z - was.z;
        fm.size = mix(0.12, 0.17, k); fm.opacity = Math.min(0.85, 0.85 * kf); fm.color.copy(FLAKE).multiplyScalar(mix(1, 0.2, SHARED.night.value)); fg.setDrawRange(0, n);
        fall.position.copy(view); fall.scale.setScalar(sc);   // (the box goes with the viewer, the flakes in it stay where they are in the air)
        const ax = (wind.x * 1.5 * dt - dx) / sc, ay = -dy / sc, az = (wind.z * 1.5 * dt - dz) / sc, wrap = (v, lo, L) => v - L * Math.floor((v - lo) / L);
        for (let i = 0; i < n; i++) {
          fp[i * 3] = wrap(fp[i * 3] + ax + Math.sin(t + i) * 0.3 * dt, -R, 70); fp[i * 3 + 1] = wrap(fp[i * 3 + 1] + ay - dt * (0.45 + 0.4 * hash1(i)) / sc, -17, 40); fp[i * 3 + 2] = wrap(fp[i * 3 + 2] + az + Math.cos(t * 0.8 + i) * 0.3 * dt, -R, 70);
        }
        fg.attributes.position.needsUpdate = true;
      }
      was.copy(view);
      const on = k > 0.01 && dist < 9500;
      g.visible = on;
      if (!on) { flash = 0; return; }
      const fl = 0.85 + 0.1 * Math.sin(t * 7.3) + 0.05 * Math.sin(t * 17.1);
      const near = 0.2 + 0.8 * sm(90, 600, dist);   // up on the rim you are inside the glow: keep it from washing the view out
      glowM.opacity = (0.8 * k * fl + 0.4 * flash) * near; coreM.opacity = 0.9 * k * fl * (0.4 + 0.6 * near);
      lm.opacity = Math.min(1, 1.3 * k);
      for (let i = 0; i < NL; i++) {
        const per = 1.6 + 2.2 * lseed[i * 4], f = ((t / per + lseed[i * 4]) % 1), v = lseed[i * 4 + 2] * (0.6 + 0.4 * k), a = lseed[i * 4 + 1], r = lseed[i * 4 + 3];
        const tt = f * per, y = top + v * tt - 4.9 * tt * tt;
        lp[i * 3] = cx + Math.sin(a) * r * f * 2.2; lp[i * 3 + 1] = Math.max(top - 3, y); lp[i * 3 + 2] = cz + Math.cos(a) * r * f * 2.2;
      }
      lg.attributes.position.needsUpdate = true;
      // lightning: a jagged bolt inside the plume every few seconds while it is going hard
      boltT += dt; flash = Math.max(0, flash - dt * 6);
      if (k > 0.5 && boltT > boltNext) {
        boltT = 0; boltNext = 1.2 + 4 * hash1(seed++ * 1.7); flash = 1;
        let x = cx + (hash1(seed * 3.1) - 0.5) * 120 + wind.x * 180, y = top + 380 + hash1(seed * 2.3) * 200, z = cz + (hash1(seed * 4.7) - 0.5) * 120 + wind.z * 180;
        for (let s = 0; s < NB; s++) {
          const nx2 = x + (hash1(seed * 9 + s) - 0.5) * 40, ny2 = y - 18 - hash1(seed * 13 + s) * 22, nz2 = z + (hash1(seed * 17 + s) - 0.5) * 40;
          bp.set([x, y, z, nx2, ny2, nz2], s * 6); x = nx2; y = ny2; z = nz2;
        }
        bg.attributes.position.needsUpdate = true;
      }
      bm.opacity = flash > 0.5 ? 1 : flash * 1.6;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Runtime
// ---------------------------------------------------------------------------------------------------------------------
const ORANGE = new THREE.Color('#c2471c'), DEEP_RED = new THREE.Color('#4a1a10');
export const EMBER_LOOT = {
  sulphurcrystal: { name: 'Sulphur crystals', weight: 0.3, length: 0.12 },
  snowobsidian:   { name: 'Snowflake obsidian', weight: 0.7, length: 0.16 },
  obsidian:       { name: 'Ember glass', weight: 0.6, length: 0.15 },
};
const SULPHUR_REGROW = 5;   // days

export function createEmberpeak({ scene, world, state, player = null, log = null, danger = null, ocean = null, ui, root, species = [], onPlace = null }) {
  const sh = world.field && world.field.shapes ? world.field.shapes.find((s) => s.I.id === EMBER.id) : null;
  const plan = sh && sh.shape && sh.shape.ember;
  const fx = makeEruptionFX(scene);
  const found = (id) => (state.g.found && state.g.found[id]) || 0;
  const mark = (id, v = null) => { if (!state.g.found || typeof state.g.found !== 'object') state.g.found = {}; state.g.found[id] = v ?? (state.g.day || 1); state.save(); };
  const G = (x, z) => world.groundAt(x, z);
  const api = { plan, fx, places: [], warmCloudyAt, eruptionAt, eruptsOn, warm: 0, soaking: false, k: 0, lake: null };
  if (!plan) { console.info('Emberpeak places: volcano.js shape hook missing; trail, lake and springs are skipped (eruptions still run).'); }

  // --- pickups: sulphur by the fumaroles (grows back), obsidian on the old flows (once), fresh ember glass after an eruption
  const picks = [];
  if (plan) {
    for (const s of plan.sulphur) picks.push({ id: 'isx:ember:' + s.id, kind: 'sulphurcrystal', x: s.x, z: s.z, label: 'E take the sulphur crystals', regrow: SULPHUR_REGROW });
    for (const o of plan.obsidian) picks.push({ id: 'isx:ember:' + o.id, kind: 'snowobsidian', x: o.x, z: o.z, label: 'E take the obsidian' });
    // fresh glass: two spots near the rim, new ids after every eruption night
    const rim = plan.trail.pts.filter((p, i) => plan.trail.ys[i] > LAKE.y - 18 && plan.trail.ys[i] < LAKE.y + 6);
    for (let k = 0; k < 2 && rim.length; k++) {
      const p = rim[Math.floor((k + 0.3) / 2 * rim.length)], a = hash1(k + 5) * TAU;
      picks.push({ id: null, fresh: k, kind: 'obsidian', x: p[0] + Math.sin(a) * 3.2, z: p[1] + Math.cos(a) * 3.2, label: 'E take the fresh ember glass' });
    }
  }
  const lastEruption = () => { const d = state.g.day || 1; for (let k = 0; k < 30; k++) if (eruptsOn(d - 1 - k) || (k === 0 && eruptsOn(d) && state.hour() >= ER_FULL)) return k === 0 && eruptsOn(d) && state.hour() >= ER_FULL ? d : d - 1 - k; return 0; };
  const pickId = (p) => (p.fresh != null ? `isx:ember:glass-${lastEruption()}-${p.fresh}` : p.id);
  const available = (p) => {
    if (p.fresh != null) { const e = lastEruption(); return e > 0 && !found(pickId(p)); }
    const f = found(p.id); if (!f) return true;
    return p.regrow ? (state.g.day || 1) - f >= p.regrow : false;
  };
  // meshes: small crystal clusters, built when the player is near the island, with a glint on each
  const pk = { group: null, built: false, glints: null, meshes: [] };
  function buildPicks() {
    pk.group = new THREE.Group(); pk.group.name = 'isx-ember-picks'; root.add(pk.group);
    for (const p of picks) {
      const b = new PP.Batch(), y = G(p.x, p.z) - 0.05, rng = mulberry(Math.floor(p.x * 7 + p.z * 13));
      if (p.kind === 'sulphurcrystal') for (let k = 0; k < 9; k++) { const a = rng() * TAU, r = rng() * 0.36; b.add(PP.coneG(), p.x + Math.sin(a) * r, y + 0.1, p.z + Math.cos(a) * r, { rx: (rng() - 0.5) * 0.8, rz: (rng() - 0.5) * 0.8, sx: 0.1, sy: 0.26 + rng() * 0.26, sz: 0.1, color: k % 3 ? '#f2dc4a' : '#d8b830', jitter: 0.1 }); }
      else for (let k = 0; k < 4; k++) { const a = rng() * TAU, r = rng() * 0.25; b.add(PP.coneG(), p.x + Math.sin(a) * r, y + 0.08, p.z + Math.cos(a) * r, { rx: (rng() - 0.5) * 1.6, rz: (rng() - 0.5) * 1.6, sx: 0.12, sy: 0.22, sz: 0.06, color: p.kind === 'obsidian' ? '#3a2633' : (k % 2 ? '#1c1a22' : '#e8e4e0'), jitter: 0.05 }); }
      const m = b.mesh(); m.name = 'isx-crystal'; pk.group.add(m); pk.meshes.push(m); p.mesh = m; p.y = y;
    }
    pk.built = true; refreshPicks();
  }
  function refreshPicks() {
    if (!pk.built) return;
    if (pk.glints) { pk.group.remove(pk.glints); pk.glints.geometry.dispose(); pk.glints.material.dispose(); pk.glints = null; }
    const pts = [];
    for (const p of picks) { const on = available(p); p.mesh.visible = on; if (on) pts.push(p.x, p.y + 0.45, p.z); }
    if (pts.length) { pk.glints = PP.glowPoints(pts, '#fff2c4', 0.3, 1); pk.group.add(pk.glints); }
  }
  function disposePicks() {
    if (!pk.built) return;
    root.remove(pk.group); pk.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== rockMat()) o.material.dispose(); });
    pk.group = null; pk.glints = null; pk.meshes = []; pk.built = false;
  }
  const rockMat = () => pk.meshes[0]?.material;
  const onFoot = () => player && player.mode === 'walk';
  for (const p of picks) {
    state.addInteractable({ id: 'isx-pick', x: p.x, z: p.z, r: 1.7, get label() { return p.label; },
      enabled: () => pk.built && onFoot() && available(p),
      use() {
        const L = EMBER_LOOT[p.kind];
        const where = state.addLoot ? state.addLoot({ speciesId: 'loot-' + p.kind, name: L.name, length: L.length, weight: L.weight, loot: p.kind }) : null;
        if (!where) { ui.toast('Your bag is full', `Sell or drop something to make room for the ${L.name.toLowerCase()}.`, true); return; }
        mark(pickId(p));
        ui.toast(`Found: ${L.name}`, p.kind === 'sulphurcrystal' ? 'They will grow back round the vent in a few days. The market buys them.'
          : p.kind === 'obsidian' ? 'Still warm. Last night\'s eruption threw it out of the crater.' : 'Volcanic glass with pale flowers in it. The market buys it.');
        refreshPicks(); state.emit('change');
      } });
  }

  // --- hot springs: soak to get your strength back
  const pools = plan ? plan.pools : [];
  let soakSaid = -1e9;
  pools.forEach((p, i) => state.addInteractable({ id: 'isx-spring-' + i, x: p.x, z: p.z, r: POOL_TERRACE + 0.8, label: 'E soak in the hot spring',
    enabled: () => onFoot() && !api.soaking,
    use() {
      player.setMode('walk', { x: p.x + 0.3, z: p.z + 0.3, facing: Math.atan2(EMBER.x - p.x, EMBER.z - p.z) });
      api.soaking = true; api.soakPool = p;
      const t = performance.now() / 1000;
      if (t - soakSaid > 20) { soakSaid = t; ui.toast('You sink into the hot spring', 'The water smells of sulphur and takes the ache out of you. Walk out when you are ready.'); }
      if (!found('place:ember-springs')) { mark('place:ember-springs'); onPlace && onPlace(api.places[2]); }
    } }));

  // --- the crater lake: a hand line from the shore
  const lake = { state: 'idle', t: 0, wait: 0, x: 0, z: 0, sp: null };
  api.lake = lake;
  const fishList = species.length ? species : [];
  let bob = null, lap = 0;
  function lakeMeshes() {
    if (bob) return;
    bob = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff5a3c' })); bob.visible = false; root.add(bob);
  }
  const atLakeShore = () => { if (!onFoot()) return false; const d = Math.hypot(player.position.x - EMBER.x, player.position.z - EMBER.z); return d > LAKE.r - 2 && d < LAKE.r + 5 && player.position.y > LAKE.y - 1.5; };
  function pickFish() {
    const night = state.isNight ? state.isNight() : false, h = state.hour(), dusk = (h > 17.5 && h < 20.5) || (h > 5 && h < 7.5);
    const k = fx.flash() > 0 || api.k > 0.2 ? 3 : 1;   // eruption nights: the eel bites
    let W = 0; const w = fishList.map((s) => { let v = s.lakeWeight ?? 1; if (s.time === 'night') v *= night ? 2.2 * k : 0.15; if (s.time === 'day') v *= night ? 0.3 : 1; if (s.time === 'dusk') v *= dusk ? 2.5 : 0.6; W += v; return v; });
    let r = Math.random() * W; for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return fishList[i]; }
    return fishList[0];
  }
  if (plan && fishList.length) state.addInteractable({ id: 'isx-lake', x: EMBER.x, z: EMBER.z, r: LAKE.r + 5,
    get label() { return lake.state === 'bite' ? 'E strike!' : lake.state === 'wait' ? 'E pull in the line' : 'E fish the crater lake with a hand line'; },
    enabled: () => atLakeShore(),
    use() {
      lakeMeshes();
      if (lake.state === 'idle') {
        const px = player.position.x, pz = player.position.z, d = Math.hypot(px - EMBER.x, pz - EMBER.z) || 1;
        lake.x = px + (EMBER.x - px) / d * 6; lake.z = pz + (EMBER.z - pz) / d * 6;
        lake.state = 'wait'; lake.t = 0; lake.wait = 3 + Math.random() * 8; bob.visible = true; lap = 0;
        player.say('You toss the line out over the warm water.', player._t);
      } else if (lake.state === 'bite') {
        const sp = lake.sp, L = sp.size[0] + (sp.size[1] - sp.size[0]) * Math.pow(Math.random(), 1.4), kg = sp.weightK * L * L * L;
        lake.state = 'idle'; bob.visible = false;
        if (log) log.add({ speciesId: sp.id, name: sp.name, length: L, weight: kg, method: 'rod' });
        else state.addCatch({ speciesId: sp.id, name: sp.name, length: L, weight: kg, method: 'rod' });
        if (!found('isx:lakefish:' + sp.id)) { mark('isx:lakefish:' + sp.id); ui.toast(`A ${sp.name.toLowerCase()}`, sp.facts?.[0] ?? 'A fish found only in the crater lake.'); }
      } else { lake.state = 'idle'; bob.visible = false; player.say('You wind the line in.', player._t); }
    } });

  // --- places (journal and map) and discovery
  if (plan) {
    const a = plan.trail.pts[0];
    api.places.push({ id: 'ember-trail', name: 'Emberpeak trail', kind: 'trail', x: a[0], z: a[1], get found() { return !!found('place:ember-trail'); } },
      { id: 'ember-lake', name: 'Crater lake', kind: 'lake', x: EMBER.x, z: EMBER.z, get found() { return !!found('place:ember-lake'); } },
      { id: 'ember-springs', name: 'Hot springs', kind: 'spring', x: pools[0]?.x ?? EMBER.x, z: pools[0]?.z ?? EMBER.z, get found() { return !!found('place:ember-springs'); } });
  }
  function discover(focus) {
    if (!plan || !player || player.mode !== 'walk') return;
    const p = player.position, a = plan.trail.pts[0];
    if (!found('place:ember-trail') && Math.hypot(p.x - a[0], p.z - a[1]) < 8) { mark('place:ember-trail'); ui.toast('The Emberpeak trail', 'Cairns mark a path up the mountain. It is a long climb to the crater.'); onPlace && onPlace(api.places[0]); }
    if (!found('place:ember-lake') && Math.hypot(p.x - EMBER.x, p.z - EMBER.z) < LAKE.rim && p.y > LAKE.y - 2) { mark('place:ember-lake'); ui.toast('You found the crater lake', 'Warm turquoise water steams inside the rim. Something moves in it.'); onPlace && onPlace(api.places[1]); }
    void focus;
  }

  // --- per frame
  const wind = { x: 0, z: 0.6, speed: 5 }, view = new THREE.Vector3();
  let erSaid = 0, prevK = 0;
  api.update = (dt, t, focus, camera) => {
    CLOCK.day = state.g.day || 1; CLOCK.hour = state.hour();
    const k = CLOCK.force != null ? CLOCK.force : eruptionAt(CLOCK.day, CLOCK.hour); api.k = k;
    const dist = Math.hypot(focus.x - EMBER.x, focus.z - EMBER.z);
    if (ocean && ocean.wind) { wind.x = Math.sin(ocean.wind.dir) * 0.6; wind.z = Math.cos(ocean.wind.dir) * 0.6; wind.speed = ocean.wind.speed ?? 5; }   // (wind.dir is the way it blows: the ash leaned into it)
    if (camera) view.copy(camera.position); else view.set(focus.x, focus.y ?? 0, focus.z);
    fx.update(dt, t, k, view, dist, wind, G);
    if (k > 0.05 && prevK <= 0.05 && dist < 8000 && t - erSaid > 30) { erSaid = t; ui.toast('Emberpeak is erupting', 'Ash is falling and the crater glows red. The sea round the island will run warm and cloudy until tomorrow evening.', true); }
    if (prevK > 0 && k === 0 && pk.built) refreshPicks();   // fresh glass appears
    prevK = k;
    // pickups stream with the island
    if (!pk.built && dist < 700 && picks.length) buildPicks(); else if (pk.built && dist > 900) disposePicks();
    // soaking
    if (api.soaking) {
      const P = api.soakPool, d = player ? Math.hypot(player.position.x - P.x, player.position.z - P.z) : 99;
      if (!player || player.mode !== 'walk' || d > POOL_R + 0.3) api.soaking = false;
      else { api.warm = 240; if (danger && danger.health < 1) danger.health = Math.min(1, danger.health + dt / 7); else if (player.health != null && player.health < 1 && !danger) player.health = Math.min(1, player.health + dt / 7); }
    } else if (player && player.mode === 'walk') {   // standing in a pool counts too
      for (const P of pools) if (Math.hypot(player.position.x - P.x, player.position.z - P.z) < POOL_R && player.position.y < P.y) { api.soaking = true; api.soakPool = P; break; }
    }
    if (api.warm > 0) api.warm = Math.max(0, api.warm - dt);
    // lake line
    if (lake.state !== 'idle' && bob) {
      lake.t += dt;
      const bobY = LAKE.y + 0.02, dip = lake.state === 'bite' ? 0.08 * Math.sin(t * 30) - 0.06 : 0.02 * Math.sin(t * 2.3);
      bob.position.set(lake.x, bobY + dip, lake.z);
      if ((lap -= dt) <= 0) { const bite = lake.state === 'bite'; lap = bite ? 0.3 : 1.1; const first = lake.t < 0.1; if (first) touch.ring(lake.x, lake.z, 2.6, 2.4, 1, bobY); touch.ring(lake.x, lake.z, bite ? 1.7 : 1.25, bite ? 1.2 : 2.2, 1, bobY); }   // (the lake is no sea: its own level)
      if (!atLakeShore() || Math.hypot(player.position.x - lake.x, player.position.z - lake.z) > 11) { lake.state = 'idle'; bob.visible = false; }
      else if (lake.state === 'wait' && lake.t > lake.wait) { lake.state = 'bite'; lake.t = 0; lake.sp = pickFish(); player.say('Something takes the line! Press E to strike.', t); }
      else if (lake.state === 'bite' && lake.t > 1.6) { lake.state = 'wait'; lake.t = 0; lake.wait = 3 + Math.random() * 7; player.say('Too slow. It let go of the bait.', t); }
    }
    discover(focus);
  };
  /** After sky.update: tint the sky and haze toward the eruption's orange glow (stronger the closer you are). */
  api.afterSky = (scene, look, hemi, focus) => {
    const k = api.k; if (k <= 0.001) return;
    const dist = Math.hypot(focus.x - EMBER.x, focus.z - EMBER.z), a = k * 0.6 * (1 - sm(1500, 8000, dist)) * (0.85 + 0.15 * Math.sin(performance.now() / 300)) + 0.25 * fx.flash() * (1 - sm(1500, 6000, dist));
    if (a <= 0.001) return;
    if (scene.background && scene.background.isColor) scene.background.lerp(ORANGE, a * 0.55);
    if (scene.fog) scene.fog.color.lerp(ORANGE, a * 0.5);
    if (look && look.fogCol) look.fogCol.value.lerp(ORANGE, a * 0.5);
    if (hemi) { hemi.color.lerp(ORANGE, a * 0.45); hemi.groundColor.lerp(DEEP_RED, a * 0.4); }
  };
  /** Tests: force the eruption strength (0..1), or null to follow the day count. */
  api.forceEruption = (k) => { CLOCK.force = k; };
  api.picks = picks; api.available = available; api.refreshPicks = refreshPicks;
  if (state.on) state.on('load', () => { if (pk.built) refreshPicks(); lake.state = 'idle'; if (bob) bob.visible = false; api.soaking = false; });
  return api;
}

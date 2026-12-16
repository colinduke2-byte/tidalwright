// Tidewright: icebergs and the Ice Wall's calving (Phase 13 task 2.2; docs/PHASE13.md section 5). A global module: it reads only what
// it is handed, a region package's `ice` record (regions/north/ice.js has its shape) and its seabed, so any region with a fjord plan
// and a tidewater front could use it. regions/north/systems.js installs it.
//
// Where the bergs are is a pure function of the game clock (t = (day - 1) * 1200 + time, as the village boats of the coral chain),
// so every player sees each berg in the same place with no network traffic, at any frame rate. Nothing is integrated frame by frame
// and nothing is random at run time:
//   the calvings  fall j comes at j * every (plus a fixed jitter of its own) at a place along the front; every third makes a berg
//   a berg        is born off the Ice Wall where its fall came down and drifts down the fjord in a lane of its own, never nearer the
//                 walls' foot than path.margin plus its own size, closing in to the deep middle over the Sill and keeping off
//                 Ravenhithe's harbour shelf. It goes out on the ebb: the distance made is the fjord's steady outflow plus the ebb
//                 current (tides.js tidePhase: the tide falling) integrated in closed form, so the flood barely moves it. A berg
//                 deeper than the water ahead (the Sill: about 25 m) grounds there and sits for some hours while the tide washes
//                 it down, then floats off over the crest. Past the mouth its lane fans out a little and it melts away by path.to.
//   the schedule  for each berg (its spec and the times it grounds, floats off and is gone) is worked out once by marching its
//                 path in 20 s steps against the seabed, then cached: the same numbers for everyone.
//
// The look: a real berg, not a regular shape. Each is an icosphere pushed into a boxy, dome, tabular, wedge or pinnacled body
// above water and a larger, rounder, melted keel below it (several times deeper than it stands), cut by flat planes where it broke
// (fresh blue facets), grooved with crevasses that show blue in their cracks, banded with blue streaks of refrozen meltwater, with
// a notch worn at the waterline and a pale turquoise glow below it. Flat-shaded triangles in the shore kit's vertex-coloured
// materials, so no new program. Near (within nearIn, at most nearMax at once): the full berg, about 1300 to 5000 triangles, built
// over several frames through the frame-build ledger (lod.js frameBudget, taker 'north-ice'), never 30 ms in one. Far: the part
// above water at a lower detail (about 160 triangles), one draw call each.
//
// The calving show: every `every` seconds a slab topples from the Ice Wall, plunges with a splash and sends a wave running down
// the fjord (a ring of white water clipped to the water, its height falling off with distance). A boat the wave passes is knocked
// (boat.knock; damage.js turns a strong knock into its usual sentence), and a player near the front is told it calved.
//
// The bergs are solid for boats: a moving-obstacle source in damage.js (addObstacleSource) with each berg's waterline circles and
// velocity, so a boat that meets one stops against it and, at speed, takes a hit like a reef's with a sentence of its own.
//
//   installIce(ctx) -> { update(dt), hide(on), dispose(), bergs, at(k, t), calvings(t), obstacles() }   (ctx: the loader's systems
//                      ctx plus pkg; without a scene it only answers where the bergs are)
//   createIceClock(ice, ground) -> { spec(k), sched(k), at(k, t, out), alive(t), calving(j), calvingsAt(t, span) }   (pure)
//   bergMesh(spec, detail, aboveOnly) / bergGen(...)   the model (a generator that yields between its steps)
import * as THREE from 'three';
import { mulberry, N, clamp, sm, mix, TAU } from './islands/common.js';
import * as S from './shore.js';
import { frameBudget } from './lod.js';
import { tidePhase, TIDE_PERIOD } from './tides.js';

export const DAY = 1200, HOUR = 50;   // s of game time in a day and an hour (state.js DAY_SECONDS)
export const FALL = 5;                // s a calving slab takes to topple into the water
export const STEP = 20;               // s between the samples of a berg's schedule
const PER = TIDE_PERIOD * HOUR;       // s from one high water to the next

/**
 * The ebb's run integrated from the game's start: seconds of full ebb current up to clock t. The ebb runs while the tide falls
 * (tides.js phase 0.5 to 1) at a strength of -sin(2 pi phase), so over one tide it adds PER / pi. Closed form, so it is the same
 * whatever the frame rate.
 */
export function ebbRun(t) {
  const T = t / HOUR, p = tidePhase(T), n = Math.round((T - p * TIDE_PERIOD) / TIDE_PERIOD);   // (the first low water is a quarter period in)
  const F = p < 0.5 ? 0 : (1 + Math.cos(TAU * p)) / TAU;
  return (n / Math.PI + F) * PER;
}
/** 0..1: how hard the ebb runs at clock t (0 on the flood). */
export const ebbNow = (t) => Math.max(0, -Math.sin(TAU * tidePhase(t / HOUR)));

// ---- the clock: specs, schedules and places (pure) ----------------------------------------------------------------------------
const TYPES = [['blocky', 0.34], ['dome', 0.18], ['tabular', 0.14], ['wedge', 0.18], ['pinnacle', 0.16]];
const hash = (seed, k, salt = 0) => mulberry(((seed | 0) * 7919 + (k + 1000003) * 104729 + salt * 31337) >>> 0);

export function createIceClock(ice, ground) {
  const F = ice.fjord, B = ice.bergs, P = B.path, C = ice.front.calving, seed = ice.seed || 1, every = C.every, perBerg = Math.max(1, Math.round(B.calveEvery / every));
  const specs = new Map(), scheds = new Map();
  const frontHalf = F.halfW(F.len) - 40;
  /** Calving j: { j, t (its fall starts), u (across the front), berg (k or null), size (m, the slab) }. */
  function calving(j) {
    const r = hash(seed, j, 1);
    const t = j * every + (r() - 0.5) * 0.5 * every, u = (r() - 0.5) * 2 * frontHalf, size = 9 + r() * 8;
    return { j, t, u, berg: j % perBerg === 0 ? j / perBerg : null, size };
  }
  /** Calvings whose show is on at clock t (fallen within `span` s). */
  function calvingsAt(t, span = 90) {
    const out = [];
    for (let j = Math.floor((t - span) / every) - 1; j <= Math.floor(t / every) + 1; j++) { const c = calving(j); if (t >= c.t && t < c.t + span) out.push(c); }
    return out;
  }
  function spec(k) {
    let q = specs.get(k); if (q) return q;
    const r = hash(seed, k, 2), c = calving(k * perBerg);
    let w = r(), type = TYPES[0][0]; for (const [n, p] of TYPES) { if (w < p) { type = n; break; } w -= p; }
    const L = mix(B.size[0], B.size[1], Math.pow(r(), 1.7)), W = L * mix(0.55, 0.9, r());
    const H = clamp(L * (type === 'tabular' ? mix(0.22, 0.3, r()) : type === 'pinnacle' ? mix(0.55, 0.8, r()) : mix(0.4, 0.6, r())), 4, 30);
    const D = Math.min(B.draft, H * mix(2.0, 2.8, r()));
    const a = L / 2, b = W / 2;
    q = { k, seed: (seed * 131 + k * 977) >>> 0, type, L, W, H, D, a, b, born: c.t + FALL, u0: c.u,
      lane: (r() - 0.5) * 1.7, wob: r() * TAU, fan: (r() - 0.5) * 2, yaw0: r() * TAU, spin: (r() - 0.5) * 0.0008, heave: r() * TAU,
      // the waterline as circles in the berg's own frame (x along its length): one round one, or two along a long berg
      circles: a > 1.3 * b ? [{ x: a - b * 1.05, r: b * 1.08 }, { x: -(a - b * 1.05), r: b * 1.08 }] : [{ x: 0, r: (a + b) / 2 * 1.02 }] };
    specs.set(k, q);
    if (specs.size > 400) specs.delete(specs.keys().next().value);
    return q;
  }
  const hw = (s) => F.halfW(clamp(s, 0, F.len));
  /** The lane's offset across the fjord (m from the bent centre line) for berg q at s up the fjord. */
  function laneU(q, s) {
    const m0 = Math.max(0, hw(s) - P.margin - q.a);
    let maxU = m0;
    const T = F.town, near = Math.abs(s - T.s);   // keep off Ravenhithe's harbour shelf on the town's side
    if (Math.sign(q.lane) === Math.sign(T.side) && near < 700) maxU = mix(maxU, Math.min(maxU, Math.max(0, hw(s) - P.town - q.a)), sm(700, 480, near));
    const squeeze = 1 - 0.82 * sm(P.sill[0] - 260, P.sill[0], s) * sm(P.sill[1] + 260, P.sill[1], s);   // over the Sill: its deep middle
    let u = (q.lane * 0.85 * maxU + 0.06 * hw(s) * Math.sin(s / 700 + q.wob)) * squeeze;
    u = mix(clamp(q.u0, -m0, m0), u, sm(0, 420, P.from - s));   // off the Ice Wall it starts where its slab fell
    if (s < 0) u += -s * Math.tan(q.fan * P.fan);                  // past the mouth the lanes fan out
    return u;
  }
  const _p = { x: 0, z: 0 };
  /** Where berg q's middle is at s along its path (outside the mouth the frame runs on straight). */
  function placeAt(q, s, out = _p) { const p = F.at(s, laneU(q, s)); out.x = p.x; out.z = p.z; return out; }
  const dist = (t0, t1) => B.drift.base * (t1 - t0) + B.drift.ebb * (ebbRun(t1) - ebbRun(t0));
  /** The least water (m) under a berg's footprint at s (its middle and eight points round it at its size). */
  function water(q, s, m) {
    const c = placeAt(q, s, { x: 0, z: 0 }); let d = -ground(c.x, c.z);
    const R = Math.max(q.a, q.b) * m * 0.8;
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8; d = Math.min(d, -ground(c.x + Math.sin(a) * R, c.z + Math.cos(a) * R)); }
    return d;
  }
  /**
   * Berg k's schedule: { born, tG (it grounds, or null), sG, tR (floats off), mG, mR (its size then), end (it is gone) }. Its size
   * m(t) shrinks by `melt` over its life, faster while it sits on the bottom (down to what floats it over the water ahead).
   */
  function sched(k) {
    let z = scheds.get(k); if (z) return z;
    const q = spec(k), life = B.life, born = q.born, from = P.from;
    const meltAt = (t) => 1 - B.melt * clamp((t - born) / life, 0, 1);
    z = { k, born, tG: null, sG: null, tR: null, mG: 1, mR: 1, end: born + life };
    let sPrev = from;
    for (let t = born; t <= born + life; t += STEP) {
      const s = from - dist(born, t);
      if (s <= P.to) { z.end = t; break; }
      const m = meltAt(t);
      if (water(q, s, m) < q.D * m + 1) {   // touches: it grounds where it was a step ago
        z.tG = Math.max(born, t - STEP); z.sG = sPrev; z.mG = meltAt(z.tG);
        const rr = hash(seed, k, 3)(), hours = mix(P.ground.hours[0], P.ground.hours[1], rr);
        z.tR = z.tG + hours * HOUR;
        let least = 1e9; for (let s2 = z.sG; s2 > P.to; s2 -= 40) least = Math.min(least, water(q, s2, z.mG));
        z.mR = clamp(Math.min(z.mG - B.melt * hours * HOUR / life, (least - 1.5) / q.D), 0.2, z.mG);
        // after it floats off: on down the fjord, shrinking from mR at the usual rate; gone at path.to or at the end of its life
        z.end = born + life + (z.tR - z.tG);
        for (let t2 = z.tR; t2 <= z.end; t2 += STEP) if (z.sG - dist(z.tR, t2) <= P.to) { z.end = t2; break; }
        break;
      }
      sPrev = s;
    }
    scheds.set(k, z);
    if (scheds.size > 400) scheds.delete(scheds.keys().next().value);
    return z;
  }
  /** Berg k at clock t: { k, x, z, s, u, yaw, m (its size, 1 when new), y (its heave and rise), grounded, alive, vx, vz }. */
  function at(k, t, out = {}) {
    const q = spec(k), z = sched(k);
    out.k = k; out.alive = t >= z.born && t < z.end;
    const tt = clamp(t, z.born, z.end);
    let s, m, run;
    if (z.tG === null || tt < z.tG) { run = dist(z.born, tt); s = P.from - run; m = 1 - B.melt * (tt - z.born) / B.life; out.grounded = false; }
    else if (tt < z.tR) { run = P.from - z.sG; s = z.sG; m = mix(z.mG, z.mR, (tt - z.tG) / (z.tR - z.tG)); out.grounded = true; }
    else { const r2 = dist(z.tR, tt); run = P.from - z.sG + r2; s = z.sG - r2; m = z.mR - B.melt * (tt - z.tR) / B.life; out.grounded = false; }
    m *= sm(z.end, z.end - 500, tt);                              // melting away at the end
    const p = placeAt(q, s, { x: 0, z: 0 }), p2 = placeAt(q, s - 2, { x: 0, z: 0 });
    out.x = p.x; out.z = p.z; out.s = s; out.u = laneU(q, s); out.m = Math.max(0, m);
    out.yaw = q.yaw0 + q.spin * run;                              // it turns as it drifts, not while it sits
    const rise = sm(z.born, z.born + 10, tt);                     // it bobs up after the plunge
    out.y = -q.H * 0.35 * (1 - rise) + 0.14 * Math.sin(tt * 0.45 + q.heave) * (out.grounded ? 0.2 : 1);
    // velocity over the ground (m/s): the path's direction times the drift rate now
    const v = out.grounded || !out.alive ? 0 : B.drift.base + B.drift.ebb * ebbNow(tt), dl = Math.hypot(p2.x - p.x, p2.z - p.z) || 1;
    out.vx = (p2.x - p.x) / dl * v; out.vz = (p2.z - p.z) / dl * v;
    return out;
  }
  /** The bergs alive at clock t (their k). */
  function alive(t) {
    const out = [], longest = B.life + P.ground.hours[1] * HOUR;
    for (let k = Math.floor((t - longest - FALL) / (every * perBerg)) - 1; k <= Math.floor(t / (every * perBerg)) + 1; k++) { const z = sched(k); if (t >= z.born && t < z.end) out.push(k); }
    return out;
  }
  return { spec, sched, at, alive, calving, calvingsAt, laneU, placeAt, perBerg, every };
}

// ---- the model --------------------------------------------------------------------------------------------------------------------
const COL = {
  snow: S.C('#f7fbfd'), face: S.C('#e6f1f7'), shade: S.C('#b6d8ec'), fresh: S.C('#9fcfe9'), crack: S.C('#4d9ad0'), deep: S.C('#2c74ad'),
  band: S.C('#6db4dd'), wet: S.C('#8fd3e2'), glow: S.C('#9ff0e6'), under: S.C('#5fd0cc'), keel: S.C('#3aa6b3'),
};
/** An icosphere, indexed: { v: [x, y, z, ...] unit, f: [a, b, c, ...] }. */
function icosphere(detail) {
  const t = (1 + Math.sqrt(5)) / 2, v = [], f = [], cache = new Map();
  const add = (x, y, z) => { const l = Math.hypot(x, y, z); v.push(x / l, y / l, z / l); return v.length / 3 - 1; };
  for (const [x, y, z] of [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]) add(x, y, z);
  let F = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  const mid = (a, b) => { const key = a < b ? a * 65536 + b : b * 65536 + a; let i = cache.get(key); if (i === undefined) { i = add(v[a * 3] + v[b * 3], v[a * 3 + 1] + v[b * 3 + 1], v[a * 3 + 2] + v[b * 3 + 2]); cache.set(key, i); } return i; };
  for (let d = 0; d < detail; d++) {
    const G = [];
    for (let i = 0; i < F.length; i += 3) { const a = F[i], b = F[i + 1], c = F[i + 2], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); G.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca); }
    F = G;
  }
  f.push(...F);
  return { v, f };
}
const SPHERES = new Map();
const sphere = (d) => { let s = SPHERES.get(d); if (!s) { s = icosphere(d); SPHERES.set(d, s); } return s; };
/** How much brighter than lit ice the keel is drawn: the light it gathers under water (vertex colours above 1 in the same material). */
export const GLOW = 2.3;
const n3 = (x, y, z) => (N(x + z * 0.71, y - z * 0.37) + N(y + 5.1, z - x * 0.53) + N(z - 9.2, x + y * 0.29)) / 3;

/**
 * Berg q's body as a generator: yields between its steps (shape, faces, geometry) when `pace` says the slice is spent. detail:
 * the icosphere's (2 far, 3 or 4 near). aboveOnly: drop the triangles wholly under 2 m of water (the far model). Returns
 * { geometry, tris }. In the berg's own frame: x along its length, y up from the waterline, metres at its new size.
 */
export function* bergGen(q, detail = 3, aboveOnly = false, pace = null) {
  const step = function* () { if (pace && pace.due()) { yield; pace.resume(); } };
  const sp = sphere(detail), nv = sp.v.length / 3, nf = sp.f.length / 3, r = mulberry(q.seed + 17), pos = new Float32Array(nv * 3), cutA = new Float32Array(nv), cav = new Float32Array(nv);
  const { a, b, H, D, type } = q, size = Math.max(a, b), nDn = 2.3;
  // Above water the berg is broken ice: one or two convex blocks, each the meet of a dozen and more planes (flat facets with sharp
  // edges), the second a tower or shoulder standing up off the first; where they meet is a hollow that shows blue. The planes
  // reach a random share of a lopsided box (its own reach on each side), so no two are alike. Below water it is a wider keel,
  // rounder and lumpy where the sea has melted it, broken by a few planes of its own.
  const kx = [mix(0.7, 1, r()), mix(0.7, 1, r())], kz = [mix(0.7, 1, r()), mix(0.7, 1, r())]; kx[r() < 0.5 ? 0 : 1] = 1; kz[r() < 0.5 ? 0 : 1] = 1;
  const boxSup = (n, sx, sy, sz, cx = 0, cz = 0) => (n.x > 0 ? kx[0] : kx[1]) * sx * Math.abs(n.x) + Math.max(0, n.y) * sy + (n.z > 0 ? kz[0] : kz[1]) * sz * Math.abs(n.z) + cx * n.x + cz * n.z;
  const unit = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return { x: x / l, y: y / l, z: z / l }; };
  const piece = (sx, sy, sz, cx, cz, nPl, fLo, fHi) => {
    const pl = [];
    for (let i = 0; i < nPl; i++) {
      const th = r() * TAU, ny = i < 3 ? mix(0.5, 0.92, r()) : mix(-0.25, 0.65, r()), h = Math.sqrt(Math.max(0, 1 - ny * ny)), n = unit(Math.cos(th) * h, ny, Math.sin(th) * h);
      pl.push({ ...n, d: Math.max(0.12 * Math.min(sx, sz), mix(fLo, fHi, r()) * boxSup(n, sx, sy, sz, cx, cz)), fresh: r() < 0.25 });
    }
    const t0 = r() * TAU;   // walls all round, so no ray runs out far: six at about the box's reach, leaning in or out a little
    for (let i = 0; i < 6; i++) { const th = t0 + i * TAU / 6 + (r() - 0.5) * 0.5, n = unit(Math.cos(th), mix(-0.12, 0.32, r()), Math.sin(th)); pl.push({ ...n, d: Math.max(0.12 * Math.min(sx, sz), mix(0.82, 1, r()) * boxSup(n, sx, sy, sz, cx, cz)), fresh: false }); }
    pl.push({ x: 0, y: 1, z: 0, d: sy * mix(1.0, 1.12, r()), fresh: false });   // nothing stands higher than the piece
    return pl;
  };
  const pieces = [];
  if (type === 'tabular') { const pl = piece(a, H, b, 0, 0, 14, 0.78, 0.97); pl.push({ x: 0, y: 1, z: 0, d: H * 0.9, fresh: false }); pieces.push(pl.filter((P) => P.y < 0.55 || P.y > 0.99)); }
  else if (type === 'dome') pieces.push(piece(a, H, b, 0, 0, 26, 0.84, 1.0));
  else if (type === 'wedge') { const pl = piece(a, H, b, 0, 0, 16, 0.7, 0.95), th = r() * TAU; pl.push({ ...unit(Math.cos(th) * 0.9, 1, Math.sin(th) * 0.9), d: H * 0.55, fresh: true }); pieces.push(pl); }
  else pieces.push(piece(a, H * (type === 'pinnacle' ? 0.55 : 0.8), b, 0, 0, 17, 0.62, 0.95));
  if (type === 'pinnacle' || type === 'blocky') for (let i = 0, n = type === 'pinnacle' ? 1 + (r() < 0.5 ? 1 : 0) : 1 + (r() < 0.35 ? 1 : 0); i < n; i++) {   // a tower or a shoulder off the main block
    const th = r() * TAU, off = mix(0.15, 0.4, r()), cx = Math.cos(th) * a * off, cz = Math.sin(th) * b * off;
    pieces.push(piece(a * mix(0.3, 0.5, r()), H * (type === 'pinnacle' ? mix(0.85, 1.05, r()) : mix(0.9, 1.05, r())), b * mix(0.3, 0.5, r()), cx, cz, 12, 0.7, 1.0));
  }
  const reachOf = (pl, dx, dy, dz) => { let t = 1e9, f = null; for (const P of pl) { const c = dx * P.x + dy * P.y + dz * P.z; if (c > 1e-4) { const u = P.d / c; if (u < t) { t = u; f = P; } } } return [t, f]; };
  const under = [];
  for (let i = 0; i < 7; i++) { const th = r() * TAU, ny = -(0.15 + r() * 0.6), l = Math.hypot(1, ny); under.push({ x: Math.cos(th) / l, y: ny / l, z: Math.sin(th) / l, f: mix(0.72, 0.92, r()) }); }
  const bands = [0, 1].map(() => { const th = r() * TAU, tilt = mix(0.2, 0.7, r()); return { x: Math.cos(th) * tilt, y: 1, z: Math.sin(th) * tilt, o: mix(-0.1, 0.6, r()) * H, w: mix(0.25, 0.6, r()) }; });
  const notch = mix(0.6, 1.5, r()), o = r() * 50, grooveF = mix(4, 8, r()), grooveD = mix(0.8, 1.8, r());
  const lean = { x: (r() - 0.5) * 0.3, z: (r() - 0.5) * 0.3 };
  // 1. the body
  for (let i = 0; i < nv; i++) {
    const dx = sp.v[i * 3], dy = sp.v[i * 3 + 1], dz = sp.v[i * 3 + 2];
    let x, y, z;
    if (dy >= 0) {   // above: the farthest of the blocks along this ray
      let t = 0, fr = false; for (const pl of pieces) { const [u, P] = reachOf(pl, dx, dy, dz); if (u > t) { t = u; fr = !!(P && P.fresh); } }
      t = Math.min(t, 1.15 * Math.max(a, b, H));
      x = dx * t; y = dy * t; z = dz * t; if (fr) cutA[i] = 1;
      x += lean.x * a * y / H; z += lean.z * b * y / H;
    } else {         // below: the keel, wider than the waterline and lumpy
      const s0 = Math.pow(Math.pow(Math.abs(dx), nDn) + Math.pow(Math.abs(dy), nDn) + Math.pow(Math.abs(dz), nDn), 1 / nDn);
      const bulge = 1 + 0.3 * Math.sin(Math.PI * Math.min(1, -dy / s0 * 1.15)), lump = 1 + 0.16 * n3(dx * 1.7 + o, dy * 1.7, dz * 1.7) + 0.07 * n3(dx * 4.1, dy * 4.1 + o, dz * 4.1);
      x = dx / s0 * a * (dx >= 0 ? kx[0] : kx[1]) * bulge * lump; y = dy / s0 * D; z = dz / s0 * b * (dz >= 0 ? kz[0] : kz[1]) * bulge * lump;
      // the waterline: the keel meets the blocks' outline just under the surface
      if (dy > -0.12) { const [t] = pieces.map((pl) => reachOf(pl, dx, 0.001, dz)).reduce((m, v) => (v[0] > m[0] ? v : m)); const k = sm(-0.12, -0.02, dy); x = mix(x, dx * t * 1.05, k); z = mix(z, dz * t * 1.05, k); }
    }
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    if ((i & 255) === 255) yield* step();
  }
  yield* step();
  // 2. the keel's breaks: flat planes cut through the melted lumps
  for (const P of under) {
    let sup = -1e9;
    for (let i = 0; i < nv; i++) { const y = pos[i * 3 + 1]; if (y < -0.25 * D) sup = Math.max(sup, pos[i * 3] * P.x + y * P.y + pos[i * 3 + 2] * P.z); }
    const lim = P.f * sup;
    for (let i = 0; i < nv; i++) {
      const y = pos[i * 3 + 1]; if (y > -0.1 * D) continue;
      const d = pos[i * 3] * P.x + y * P.y + pos[i * 3 + 2] * P.z - lim, k = sm(-0.1 * D, -0.3 * D, y);
      if (d > 0) { pos[i * 3] -= P.x * d * k; pos[i * 3 + 1] -= P.y * d * k; pos[i * 3 + 2] -= P.z * d * k; }
    }
    yield* step();
  }
  yield* step();
  // 3. crevasses (clefts down the faces above water), the notch the waves have worn at the waterline, a little roughness
  for (let i = 0; i < nv; i++) {
    let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const hr = Math.hypot(x / a, z / b) || 1, ux = x / a / hr, uz = z / b / hr, th = Math.atan2(uz, ux), dy = sp.v[i * 3 + 1];
    let push = 0.005 * size * n3(sp.v[i * 3] * 7.3, dy * 7.3 - o, sp.v[i * 3 + 2] * 7.3);
    if (y > 0.8) { const g = 1 - Math.abs(N(th * grooveF + o, y * 0.05 + o * 0.3)); push -= grooveD * Math.pow(g, 34) * sm(0.8, 3, y) * (1 - sm(0.8, 1, Math.abs(dy))); }
    if (y > -2 && y < 1.8) push -= notch * (1 - Math.pow((y + 0.1) / 1.9, 2));
    x += ux * push; z += uz * push;
    pos[i * 3] = x; pos[i * 3 + 2] = z;
    if ((i & 511) === 511) yield* step();
  }
  yield* step();
  // 4. how hollow each corner is (the mean of its neighbours, outward of it, in metres): the cracks and hollows show blue
  { const sum = new Float32Array(nv * 3), cnt = new Float32Array(nv);
    for (let f = 0; f < nf; f++) for (let e = 0; e < 3; e++) { const i = sp.f[f * 3 + e], j = sp.f[f * 3 + (e + 1) % 3]; for (const [u, w] of [[i, j], [j, i]]) { sum[u * 3] += pos[w * 3]; sum[u * 3 + 1] += pos[w * 3 + 1]; sum[u * 3 + 2] += pos[w * 3 + 2]; cnt[u]++; } }
    for (let i = 0; i < nv; i++) { const ox = sp.v[i * 3], oy = sp.v[i * 3 + 1], oz = sp.v[i * 3 + 2]; cav[i] = (sum[i * 3] / cnt[i] - pos[i * 3]) * ox + (sum[i * 3 + 1] / cnt[i] - pos[i * 3 + 1]) * oy + (sum[i * 3 + 2] / cnt[i] - pos[i * 3 + 2]) * oz; } }
  yield* step();
  // the faces, coloured by where they are, which way they face (one tone a facet) and how hollow they lie
  const P2 = [], C2 = [], tc = new THREE.Color();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3(), cs = size / 20;
  for (let f = 0; f < nf; f++) {
    const i0 = sp.f[f * 3], i1 = sp.f[f * 3 + 1], i2 = sp.f[f * 3 + 2];
    const y0 = pos[i0 * 3 + 1], y1 = pos[i1 * 3 + 1], y2 = pos[i2 * 3 + 1], cy = (y0 + y1 + y2) / 3;
    if (aboveOnly && Math.max(y0, y1, y2) < -2) continue;
    e1.set(pos[i1 * 3] - pos[i0 * 3], y1 - y0, pos[i1 * 3 + 2] - pos[i0 * 3 + 2]); e2.set(pos[i2 * 3] - pos[i0 * 3], y2 - y0, pos[i2 * 3 + 2] - pos[i0 * 3 + 2]);
    nn.crossVectors(e1, e2).normalize(); const ny = nn.y;
    const cut = (cutA[i0] + cutA[i1] + cutA[i2]) / 3, hol = (cav[i0] + cav[i1] + cav[i2]) / 3 / cs;
    const j = 1 + 0.035 * N(Math.round(nn.x * 6) * 1.7 + Math.round(nn.z * 6) * 0.9, Math.round(ny * 6) * 1.3 + o);   // one tone a facet
    const cx = (pos[i0 * 3] + pos[i1 * 3] + pos[i2 * 3]) / 3, cz = (pos[i0 * 3 + 2] + pos[i1 * 3 + 2] + pos[i2 * 3 + 2]) / 3;
    let k = 1;
    if (cy > 1.2) {
      tc.copy(COL.face);
      if (ny > 0.55) tc.lerp(COL.snow, sm(0.55, 0.9, ny));                              // tops: snow-white
      if (ny < -0.2) tc.lerp(COL.shade, sm(-0.2, -0.7, ny) * 0.7);                       // overhangs: in their own blue shade
      tc.lerp(COL.fresh, cut * 0.6 * (1 - sm(0.6, 0.9, ny)));                            // fresh breaks: bluer
      for (const Bd of bands) { const d = Math.abs(cx * Bd.x * 0.02 + cy * Bd.y + cz * Bd.z * 0.02 - Bd.o); if (d < Bd.w && ny < 0.6) tc.lerp(COL.band, 0.55 * (1 - d / Bd.w)); }
      if (hol > 0.22) tc.lerp(hol > 0.6 ? COL.deep : COL.crack, sm(0.22, 0.6, hol) * 0.9);   // blue in the cracks and hollows
    } else if (cy > -2.2) {
      tc.copy(COL.wet).lerp(COL.shade, 0.25 * sm(1.2, -0.5, cy));                        // the worn notch at the waterline
      if (hol > 0.22) tc.lerp(COL.crack, 0.5);
    } else {
      const dd = clamp(-cy / D, 0, 1);                                                    // under water: a pale turquoise glow
      tc.copy(COL.glow).lerp(COL.under, sm(0.03, 0.4, dd)).lerp(COL.keel, sm(0.4, 1, dd));
      if (ny > 0.3) tc.lerp(COL.glow, 0.35);
      k = GLOW;
    }
    for (const i of [i0, i1, i2]) { P2.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); C2.push(tc.r * j * k, tc.g * j * k, tc.b * j * k); }
    if ((f & 511) === 511) yield* step();
  }
  yield* step();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C2, 3));
  g.computeVertexNormals();   // (not indexed: each triangle keeps its own flat normal, the facets)
  g.computeBoundingSphere();
  return { geometry: g, tris: P2.length / 9 };
}
/** bergGen run to the end, as a mesh in the kit's solid material. */
export function bergMesh(q, detail = 3, aboveOnly = false) {
  const { geometry, tris } = S.runToEnd(bergGen(q, detail, aboveOnly, null));
  const m = new THREE.Mesh(geometry, S.mats().solid); m.userData.triangles = tris; return m;
}
/** The detail of a berg's near model: finer for the big ones, so their facets' edges stay sharp. */
export const nearDetail = (q) => (q.L > 30 ? 4 : 3);

// ---- the calving show's parts: a slab, a splash, a wave ring -----------------------------------------------------------------
function splashGeometry() {
  const b = new S.Builder(5), r = mulberry(41), col = S.C('#f4fafc');
  for (let i = 0; i < 26; i++) {   // white water thrown up in a heap of chunks, thinner and higher in the middle
    const a = r() * TAU, d = Math.pow(r(), 0.7), h = (1 - d) * (0.5 + r() * 0.5);
    b.add(S.unitIco, S.mat(Math.sin(a) * d, h * 0.6, Math.cos(a) * d, r(), r(), r(), 0.18 + r() * 0.2, 0.2 + h * 0.5, 0.18 + r() * 0.2), col.clone().multiplyScalar(0.93 + r() * 0.07));
  }
  return b.geometry();
}
const RING_N = 96;
function ringGeometry() {
  const g = new THREE.BufferGeometry(), n = RING_N * 12;
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const c = new Float32Array(n * 3), foam = S.C('#eef7fa'), sea = S.C('#9fc4cf');
  for (let i = 0; i < RING_N; i++) for (let k = 0; k < 12; k++) { const C = [1, 4, 5, 6, 9, 10].includes(k) ? foam : sea; c.set([C.r, C.g, C.b], (i * 12 + k) * 3); }   // (the crest white, its feet grey-blue)
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  return g;
}

// ---- the system ---------------------------------------------------------------------------------------------------------------------
/**
 * installIce(ctx): ctx is the loader's systems ctx (scene, camera, state, clock, ocean, world, player, boat, sfx) plus pkg (the
 * region package, whose `ice` and `seabed` it reads). All optional; with no package ice it does nothing.
 *   bergs        [{ k, x, z, m, grounded, near, built, visible }]   (tests)
 *   at(k, t)     berg k's place at clock t;  calvings(t)  the falls on at t;  obstacles()  what damage.js is given
 */
export function installIce(ctx = {}) {
  const pkg = ctx.pkg || {}, ice = pkg.ice || ctx.ice;
  const none = { update() {}, hide() {}, dispose() {}, bergs: [], at: () => null, calvings: () => [], obstacles: () => [] };
  if (!ice || !ice.bergs || !ice.fjord) return none;
  const { scene = null, camera = null, state = null, ocean = null, world = null, player = null, boat = null } = ctx;
  const seabed = typeof pkg.seabed === 'function' ? pkg.seabed : () => -100;
  const clk = createIceClock(ice, seabed), B = ice.bergs, F = ice.fjord, W = ice.front.calving.wave;
  const groundAt = (x, z) => (world && typeof world.groundAt === 'function' ? world.groundAt(x, z) : seabed(x, z));
  let tNow = 0, hidden = false, disposed = false;
  const clockT = () => (state && state.g && Number.isFinite(state.g.day) && Number.isFinite(state.g.time) ? (state.g.day - 1) * DAY + state.g.time
    : ctx.clock && Number.isFinite(ctx.clock.t) ? ctx.clock.t : tNow);
  const say = (text) => { try { if (player && player.say) player.say(text); else if (state && state.emit) state.emit('message', text); } catch (e) { /* a message is a nicety */ } };
  const group = scene ? new THREE.Group() : null;
  if (group) { group.name = 'north-ice'; scene.add(group); }
  const live = new Map();   // k -> { k, q, w (its place), far, near, job, d, nearOn }
  const frontAt = (u) => F.at(F.len - 12, u);

  // the calving show's meshes, built once (one at a time, through the ledger)
  const show = { slab: null, slabQ: null, splash: null, ring: null, built: false, seen: new Set(), knocked: new Set(), ringR: 0 };
  function buildShow() {
    if (!show.slab) { show.slabQ = { seed: 991, type: 'blocky', a: 6, b: 4.5, H: 9, D: 9, L: 12, W: 9 }; show.slab = bergMesh(show.slabQ, 2, false); show.slab.name = 'north-ice-slab'; show.slab.visible = false; group.add(show.slab); return; }
    if (!show.splash) { show.splash = new THREE.Mesh(splashGeometry(), S.mats().solid); show.splash.name = 'north-ice-splash'; show.splash.visible = false; group.add(show.splash); return; }
    show.ring = new THREE.Mesh(ringGeometry(), S.mats().solid2); show.ring.name = 'north-ice-wave'; show.ring.visible = false; show.ring.frustumCulled = false; group.add(show.ring);
    show.built = true;
  }
  const pace = { t: 0, ms: 4, due() { return performance.now() - this.t > this.ms || frameBudget.over(); }, resume() { this.t = performance.now(); } };
  function stepNear(V) {   // one slice of berg V's near model
    try {
      if (!V.job) V.job = bergGen(V.q, nearDetail(V.q), false, pace);
      pace.resume();
      const r = V.job.next();
      if (!r.done) return;
      V.job = null;
      const m = new THREE.Mesh(r.value.geometry, S.mats().solid); m.name = `north-berg-${V.k}`; m.castShadow = true; m.receiveShadow = false;
      m.userData.triangles = r.value.tris; m.visible = false; group.add(m); V.near = m;
    } catch (e) { V.job = null; V.noNear = true; console.warn(`An iceberg's model could not be built (${e.message})`); }
  }
  function buildFar(V) { const m = bergMesh(V.q, 2, true); m.name = `north-berg-far-${V.k}`; m.castShadow = false; m.visible = false; group.add(m); V.far = m; }
  function drop(V) { for (const m of [V.far, V.near]) if (m) { group && group.remove(m); m.geometry.dispose(); } V.far = V.near = null; V.job = null; }

  const _w = {};
  let lastT = null;
  function update(dt = 0) {
    if (disposed) return;
    tNow += dt;
    const t = clockT(), cam = camera ? camera.position : null;
    // which bergs are alive: new ones join, gone ones are dropped
    const ks = clk.alive(t), want = new Set(ks);
    for (const [k, V] of live) if (!want.has(k)) { drop(V); live.delete(k); }
    for (const k of ks) if (!live.has(k)) live.set(k, { k, q: clk.spec(k), w: {}, far: null, near: null, job: null, d: 1e9, nearOn: false, noNear: false });
    for (const V of live.values()) { clk.at(V.k, t, V.w); V.d = cam ? Math.hypot(cam.x - V.w.x, cam.z - V.w.z) : 1e9; }
    if (group && !hidden && cam) {
      // building: the show's parts and the far models first (cheap), then a near model in slices for the nearest berg in reach
      const dFront = Math.hypot(cam.x - F.head.x, cam.z - F.head.z);
      let job = null;
      const nearFirst = [...live.values()].sort((a, b) => a.d - b.d);
      if (!show.built && dFront < 6000) job = { d: dFront, own: 2, fn: buildShow };
      else { const V = nearFirst.find((q) => !q.far && q.d < B.drawR); if (V) job = { d: V.d, own: 1, fn: () => buildFar(V) }; }
      if (!job) { const V = nearFirst.find((q) => q.job) || nearFirst.find((q) => !q.near && !q.noNear && q.d < B.buildR); if (V) job = { d: V.d, own: 4, fn: (ms) => { pace.ms = Math.min(8, Math.max(2, ms)); stepNear(V); } }; }
      if (job) frameBudget.run('north-ice', job.own, job.fn, { d: Math.max(0, job.d - 100) });
    }
    // near or far, and where each is drawn
    let nNear = 0;
    const wt = ctx.clock && Number.isFinite(ctx.clock.t) ? ctx.clock.t : t;
    for (const V of [...live.values()].sort((a, b) => a.d - b.d)) {
      const vis = !hidden && !!cam && V.d < B.drawR && V.w.m > 0.02;
      V.nearOn = vis && !!V.near && nNear < B.nearMax && V.d < (V.nearOn ? B.nearOut : B.nearIn); if (V.nearOn) nNear++;
      const obj = V.nearOn ? V.near : V.far;
      for (const m of [V.near, V.far]) if (m) m.visible = vis && m === obj;
      if (!vis || !obj) continue;
      const sea = ocean && ocean.heightAt ? ocean.heightAt(V.w.x, V.w.z, wt) * 0.6 : 0;
      obj.position.set(V.w.x, sea + V.w.y, V.w.z); obj.rotation.set(0.012 * Math.sin(t * 0.31 + V.k), V.w.yaw, 0.012 * Math.sin(t * 0.27 + V.k * 1.7), 'YXZ');
      obj.scale.setScalar(V.w.m);
    }
    calvingShow(t, wt, cam, dt);
    lastT = t;
  }

  // ---- the calving show and its wave ----
  const ringPos = () => show.ring.geometry.attributes.position;
  function calvingShow(t, wt, cam, dt) {
    const on = clk.calvingsAt(t, W.reach / W.speed + FALL + 10);
    let slabOn = false, splashOn = false, ringOn = false;
    for (const c of on) {
      const fp = frontAt(c.u), age = t - c.t, dCam = cam ? Math.hypot(cam.x - fp.x, cam.z - fp.z) : 1e9;
      if (!show.seen.has(c.j) && age < FALL + 2 && dCam < 2500) { show.seen.add(c.j); say('The Ice Wall calved. A wave is running down the fjord.'); try { ctx.sfx && ctx.sfx.splash && ctx.sfx.splash(1, false); } catch (e) { /* sound is a nicety */ } }
      // the wave on the player's boat: knocked once, when its front passes her
      const R = W.speed * Math.max(0, age - FALL), Rp = W.speed * Math.max(0, age - dt - FALL);
      if (boat && boat.position && !boat.puppet && !show.knocked.has(c.j) && player && (player.mode === 'helm' || player.mode === 'crew')) {
        const dx = boat.position.x - fp.x, dz = boat.position.z - fp.z, d = Math.hypot(dx, dz), A = W.amp * Math.exp(-d / W.decay);
        if (d <= R && d > Rp - 1 && d < W.reach && A > 0.15) {
          show.knocked.add(c.j);
          const k = Math.min(W.knock, A / W.amp * 1.05);
          if (boat.knock) boat.knock(dx, dz, k, 'wave');
          if (k < 0.5) say('The wave from the calving ice rocked her.');
        }
      }
      if (!show.built || hidden) continue;
      const dn = F.d, out = { x: -dn.x, z: -dn.z };   // out of the front, down the fjord
      if (age < FALL + 30 && !slabOn) {   // the slab topples forward off the face, plunges and sinks
        slabOn = true; const m = show.slab, f = Math.min(1, age / FALL), h = 30 + c.size * 0.4, sc = c.size / 12;
        const th = (Math.PI / 2) * f * f, push = 3 + 10 * f, sink = age > FALL ? -12 * sm(FALL, FALL + 30, age) : 0;
        m.visible = true; m.scale.setScalar(sc);
        m.position.set(fp.x + out.x * push, Math.max(-6, h * (1 - f * f) - 4 * f) + sink, fp.z + out.z * push);
        m.rotation.set(0, Math.atan2(out.x, out.z), 0, 'YXZ'); m.rotateX(th);
      }
      if (age > FALL - 0.4 && age < FALL + 8 && !splashOn) {   // the splash where it hit
        splashOn = true; const m = show.splash, f = age - FALL + 0.4, grow = sm(0, 1.4, f), fall = sm(2.5, 8, f);
        m.visible = true; m.position.set(fp.x + out.x * 14, -1.5 * fall, fp.z + out.z * 14);
        m.scale.set(16 * grow * (1 + 0.4 * fall), 26 * grow * (1 - fall * 0.95) + 0.01, 16 * grow * (1 + 0.4 * fall));
      }
      if (age > FALL && R < W.reach && !ringOn && cam && dCam < 5000) {   // the wave: a ring of white water clipped to the water
        ringOn = true; show.ringR = R;
        const A = W.amp * Math.exp(-R / W.decay), p = ringPos(), half = 4 + R * 0.015;
        let k = 0;
        const put = (x, z, lift) => { const g = groundAt(x, z), y = g > -0.6 ? -40 : (ocean && ocean.heightAt ? ocean.heightAt(x, z, wt) : 0) + lift; p.setXYZ(k++, x, y, z); };
        for (let i = 0; i < RING_N; i++) {
          const a0 = (i / RING_N) * TAU, a1 = ((i + 1) / RING_N) * TAU, pts = [];
          for (const a of [a0, a1]) for (const [dr, lift] of [[-half, -0.15], [0, 0.25 + A * 1.3], [half, -0.15]]) pts.push([fp.x + Math.sin(a) * (R + dr), fp.z + Math.cos(a) * (R + dr), lift]);
          // two quads: inner foot to crest, crest to outer foot (a0: pts 0..2, a1: pts 3..5)
          for (const [q0, q1, q2, q3] of [[0, 1, 3, 4], [1, 2, 4, 5]]) for (const v of [q0, q1, q2, q2, q1, q3]) put(pts[v][0], pts[v][1], pts[v][2]);
        }
        p.needsUpdate = true; show.ring.visible = A > 0.12;
      }
    }
    if (show.built) { show.slab.visible = show.slab.visible && slabOn; show.splash.visible = show.splash.visible && splashOn; show.ring.visible = show.ring.visible && ringOn; }
    if (show.seen.size > 64) show.seen.delete(show.seen.values().next().value);
    if (show.knocked.size > 64) show.knocked.delete(show.knocked.values().next().value);
  }

  // ---- solid for boats: damage.js's moving-obstacle hook ----
  const hitText = (h) => `You hit an iceberg at ${h.knots} ${h.knots === 1 ? 'knot' : 'knots'}. ${h.holes ? 'The ice scraped the hull and she is taking a little water.' : 'The ice scuffed the hull.'}`;
  function obstacles(near = boat && boat.position, reach = 400) {
    const out = [];
    for (const V of live.values()) {
      if (!V.w.alive || V.w.m < 0.05) continue;
      if (near && Math.hypot(near.x - V.w.x, near.z - V.w.z) > reach + V.q.a) continue;
      // the model's x runs along the berg: with rotation.y = yaw its +x is (cos yaw, -sin yaw) in the world
      const c = Math.cos(V.w.yaw), s = Math.sin(V.w.yaw);
      V.q.circles.forEach((C, i) => out.push({ id: `berg-${V.k}`, name: 'an iceberg', x: V.w.x + c * C.x * V.w.m, z: V.w.z - s * C.x * V.w.m, r: C.r * V.w.m, vx: V.w.vx, vz: V.w.vz, text: hitText, part: i }));
    }
    return out;
  }
  let removeObstacles = null;
  if (boat) import('./damage.js').then((D) => { if (!disposed && D.addObstacleSource) removeObstacles = D.addObstacleSource(() => (hidden ? [] : obstacles())); }).catch((e) => console.warn(`The icebergs could not be made solid for boats (${e.message})`));

  function hide(on = true) { hidden = !!on; if (group) group.visible = !hidden; }
  function dispose() {
    if (disposed) return; disposed = true;
    if (removeObstacles) removeObstacles();
    for (const V of live.values()) drop(V); live.clear();
    if (group) { for (const m of [show.slab, show.splash, show.ring]) if (m) m.geometry.dispose(); scene.remove(group); }   // (the materials are shore.js's, shared)
  }
  return {
    update, hide, dispose, clock: clk, obstacles,
    at: (k, t, out) => clk.at(k, t, out), calvings: (t) => clk.calvingsAt(t), alive: (t) => clk.alive(t),
    get bergs() { return [...live.values()].map((V) => ({ k: V.k, x: V.w.x, z: V.w.z, m: V.w.m, s: V.w.s, grounded: V.w.grounded, near: V.nearOn, built: !!V.near, far: !!V.far, visible: !!((V.near && V.near.visible) || (V.far && V.far.visible)) })); },
    get show() { return { built: show.built, slab: !!(show.slab && show.slab.visible), splash: !!(show.splash && show.splash.visible), ring: !!(show.ring && show.ring.visible), ringR: show.ringR }; },
    get group() { return group; },
  };
}

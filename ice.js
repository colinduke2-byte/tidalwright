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
// The look: a real berg, not a regular shape. Each is an icosphere laid over a plan and a height field: a lopsided waterline outline
// with bays bitten out of it, walls undercut by a wave-cut notch at the waterline that lean and taper to a worn, rounded rim, and a
// top that is a tabular berg's stepped plateau, a dome, a sloping wedge, a block with a shoulder or a shelf with pinnacles. Below it a
// larger, lumpy keel (several times deeper than it stands) broken by flat planes. White to pale blue by facing and height, blue in
// the shade, the undercuts and the crevasses, a wet sheen and a soft turquoise notch at the waterline, a pale turquoise glow below:
// the colour is worked out at each corner and blended across each flat-shaded facet. The shore kit's vertex-coloured materials, so
// no new program. Near (within nearIn, at most nearMax at once): the full berg, about 1300 to 5000 triangles, built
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
import { SEA } from './sealevel.js';   // the tide: SEA.y, the level of the sea now
import * as THREE from 'three';
import { mulberry, N, clamp, sm, mix, TAU } from './islands/common.js';
import * as S from './shore.js';
import { LAYER } from './shared.js';
import { frameBudget } from './lod.js';
import { tidePhase, TIDE_PERIOD } from './tides.js';
import { sharedDay } from './net.js';   // Phase 13 (3.5): a co-op guest reads the clock on the host's day

export const DAY = 1200, HOUR = 50;   // s of game time in a day and an hour (state.js DAY_SECONDS)
export const FALL = 5;                // s a calving slab takes to topple into the water
export const STEP = 20;               // s between the samples of a berg's schedule
/** The calving slab's own size (before it is scaled by its fall's size / 12), and how far its middle stands out from the face's foot
 * when it starts to fall: its half-thickness with room for its lumps (1.35), and 2.5 m more for the face's lip and flutes. */
export const SLAB = { a: 6, b: 4.5, H: 9, D: 9, L: 12, W: 9 };
export const slabOff = (size) => SLAB.b * 1.35 * size / 12 + 2.5;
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
    if (s < 0) u += -s * Math.tan(q.fan * P.fan) + (P.turn ? P.turn * s * s / (400 - s) : 0);                  // past the mouth the lanes fan out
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
  // the Ice Wall's face: s of the face at u (the record's out(u), or its front.s), and the foot of a fall there (just in front of it)
  const outAt = typeof ice.front.out === 'function' ? ice.front.out : () => F.len - (ice.front.s ?? F.len - 12);
  const face = (u) => F.len - outAt(u);
  // (the face's nearest point over a slab's whole width, so the face's bays and buttresses never stand into a slab: 14 m each way is
  // the widest slab, SLAB.a * 1.35 at the largest fall, with 2 m to spare)
  const foot = (u, gap = 1.5, half = 14) => { let s = 1e9; for (let v = u - half; v <= u + half; v += 1) s = Math.min(s, face(v)); return F.at(s - gap, u); };
  /** The schedules alive(t) will ask for, one a call: true when all are there (each reads the sea floor along its whole path). */
  function warm(t) {
    const longest = B.life + P.ground.hours[1] * HOUR;
    for (let k = Math.floor((t - longest - FALL) / (every * perBerg)) - 1; k <= Math.floor(t / (every * perBerg)) + 1; k++) if (!scheds.has(k)) { sched(k); return false; }
    return true;
  }
  return { warm, spec, sched, at, alive, calving, calvingsAt, laneU, placeAt, perBerg, every, face, foot };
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
/** How much brighter the far model's ice is drawn, so a berg 300 m to 1.5 km off reads pale against the fjord's dark walls. */
export const FAR_LIFT = 1.18;
const n3 = (x, y, z) => (N(x + z * 0.71, y - z * 0.37) + N(y + 5.1, z - x * 0.53) + N(z - 9.2, x + y * 0.29)) / 3;

/**
 * Berg q's body as a generator: yields between its steps (shape, faces, geometry) when `pace` says the slice is spent. detail:
 * the icosphere's (2 far, 3 or 4 near). aboveOnly: drop the triangles wholly under 2 m of water (the far model). Returns
 * { geometry, tris }. In the berg's own frame: x along its length, y up from the waterline, metres at its new size.
 *
 * The shape is an icosphere laid over a plan and a height field, not a box: each corner's bearing finds the waterline outline
 * there (a lopsided, squarish or rounded curve with bays bitten out of it), the band round the sphere's middle becomes the walls
 * (undercut by a wave-cut notch at the waterline, bulging a little above it, leaning and tapering to the rim) and the cap
 * becomes the top (a height field: a tabular berg's stepped top with its rim worn round, a dome, a sloping wedge, a block with
 * a shoulder, or a low shelf with one to three pinnacles). Below water a lumpy keel, wider than the waterline and broken by a few
 * flat planes. The colour is worked out at each corner and blended across each facet (flat-shaded facets, smooth colour).
 */
export function* bergGen(q, detail = 3, aboveOnly = false, pace = null) {
  const step = function* () { if (pace && pace.due()) { yield; pace.resume(); } };
  const sp = sphere(detail), nv = sp.v.length / 3, nf = sp.f.length / 3, r = mulberry(q.seed + 17), pos = new Float32Array(nv * 3), cav = new Float32Array(nv), cutA = new Float32Array(nv); yield* step();
  const { a, b, H, D, type } = q, size = Math.max(a, b), nDn = 2.3, o = r() * 50;
  const pn = (th, f, s = 0) => 1.6 * n3(Math.cos(th) * f + o + s, Math.sin(th) * f - o * 0.7, s * 0.37 + o * 0.13);   // noise round the berg
  const wrap = (x) => x - TAU * Math.floor((x + Math.PI) / TAU);
  // the plan: the waterline's outline, lopsided (its own reach on each side), squarer for a tabular berg, with bays bitten out
  const kx = [mix(0.72, 1, r()), mix(0.72, 1, r())], kz = [mix(0.72, 1, r()), mix(0.72, 1, r())]; kx[r() < 0.5 ? 0 : 1] = 1; kz[r() < 0.5 ? 0 : 1] = 1;
  const pe = type === 'tabular' ? 3 : type === 'blocky' ? 2.5 : 2.05, rough = mix(0.1, 0.18, r());
  const bays = [0, 1, 2].slice(0, 1 + Math.floor(r() * 3)).map(() => ({ th: r() * TAU, w: mix(0.25, 0.5, r()), d: mix(0.1, 0.22, r()) }));
  const plan = (th) => {
    const c = Math.cos(th), s = Math.sin(th), ax = (c >= 0 ? kx[0] : kx[1]) * a, bz = (s >= 0 ? kz[0] : kz[1]) * b;
    let R = 1 / Math.pow(Math.pow(Math.abs(c) / ax, pe) + Math.pow(Math.abs(s) / bz, pe), 1 / pe);
    R *= 1 + rough * pn(th, 1.2) + 0.05 * pn(th, 4.5, 7);
    for (const B of bays) R *= 1 - B.d * Math.pow(Math.max(0, 1 - Math.abs(wrap(th - B.th)) / B.w), 2);
    return R;
  };
  // the walls: their reach at height share u (0 the waterline, 1 the rim), as a share of the outline; the notch, a bulge, a taper
  const notchD = mix(0.1, 0.16, r()), lean = { x: (r() - 0.5) * 0.22, z: (r() - 0.5) * 0.22 };
  const prof = (u) => 1 - notchD * (1 - sm(0, 0.18, u)) + 0.04 * sm(0.1, 0.35, u) - 0.09 * sm(0.45, 1, u);
  // the top: a height field over the plan (rho 0 the middle, 1 the rim), as a share of H
  const tdir = r() * TAU, tilt = { x: (r() - 0.5) * 0.3, z: (r() - 0.5) * 0.3 }, terr = { c: mix(-0.15, 0.35, r()), h: mix(0.72, 0.86, r()) };
  const rim = type === 'dome' ? 0 : mix(0.18, 0.32, r());
  const peaks = [];
  if (type === 'pinnacle') { const n = 1 + Math.floor(r() * 3); for (let i = 0; i < n; i++) { const th = r() * TAU, d = i ? mix(0.3, 0.6, r()) : mix(0, 0.3, r()); peaks.push({ x: Math.cos(th) * d, z: Math.sin(th) * d, r: i ? mix(0.3, 0.5, r()) : mix(0.5, 0.75, r()), h: i ? mix(0.5, 0.78, r()) : mix(0.92, 1, r()), p: mix(1.1, 1.6, r()) }); } }
  if (type === 'blocky') { const th = r() * TAU, d = mix(0.15, 0.4, r()); peaks.push({ x: Math.cos(th) * d, z: Math.sin(th) * d, r: mix(0.45, 0.65, r()), h: 1, p: 0.45 }); }
  const top = (rho, th) => {
    const px = rho * Math.cos(th), pz = rho * Math.sin(th), along = px * Math.cos(tdir) + pz * Math.sin(tdir);
    const bump = 0.065 * n3(px * 2.6 + o, pz * 2.6, o * 0.5) * 1.6 + 0.03 * n3(px * 6.5 + o, pz * 6.5, 3) * 1.6;   // (a worn top, never a level line)
    let h;
    if (type === 'dome') h = Math.pow(Math.max(0, 1 - rho * rho), 0.5) * (0.92 + 0.08 * Math.cos(rho * 3)) + bump * 1.6;
    else {
      let base = type === 'wedge' ? 0.4 + 0.6 * clamp(0.5 + 0.65 * along, 0, 1) : type === 'pinnacle' ? 0.38 : type === 'blocky' ? 0.86 : 1;
      base *= 1 + tilt.x * px + tilt.z * pz;
      if (type === 'tabular' || type === 'blocky') base *= mix(1, terr.h, sm(terr.c - 0.07, terr.c + 0.07, along));   // the step down
      for (const P of peaks) { const d = Math.hypot(px - P.x, pz - P.z) / P.r; if (d < 1) base = Math.max(base, P.h * Math.pow(1 - d * d, P.p)); }
      h = base * (1 - rim * Math.pow(sm(0.6, 1, rho), 1.3)) + bump;
    }
    return Math.max(0.1, h) * H;
  };
  const under = [];
  for (let i = 0; i < 7; i++) { const th = r() * TAU, ny = -(0.15 + r() * 0.6), l = Math.hypot(1, ny); under.push({ x: Math.cos(th) / l, y: ny / l, z: Math.sin(th) / l, f: mix(0.72, 0.92, r()) }); }
  const grooveF = mix(4, 8, r()), grooveD = mix(0.6, 1.4, r()), eS = 0.62;
  // 1. the body
  for (let i = 0; i < nv; i++) {
    const dx = sp.v[i * 3], dy = sp.v[i * 3 + 1], dz = sp.v[i * 3 + 2], th = Math.atan2(dz, dx), Rp = plan(th);
    let x, y, z;
    if (dy >= 0) {
      const e = Math.asin(Math.min(1, dy));
      let R;
      if (e < eS) { const u = e / eS; y = u * top(1, th); R = Rp * prof(u); }                         // the walls
      else { const rho = 1 - (e - eS) / (Math.PI / 2 - eS); y = top(rho, th); R = rho * Rp * prof(1); }   // the top
      x = Math.cos(th) * R + lean.x * y; z = Math.sin(th) * R + lean.z * y;
    } else {         // below: the keel, wider than the waterline and lumpy, meeting the notch just under the surface
      const s0 = Math.pow(Math.pow(Math.abs(dx), nDn) + Math.pow(Math.abs(dy), nDn) + Math.pow(Math.abs(dz), nDn), 1 / nDn);
      const bulge = 1 + 0.3 * Math.sin(Math.PI * Math.min(1, -dy / s0 * 1.15)), lump = 1 + 0.16 * n3(dx * 1.7 + o, dy * 1.7, dz * 1.7) + 0.07 * n3(dx * 4.1, dy * 4.1 + o, dz * 4.1);
      x = dx / s0 * a * (dx >= 0 ? kx[0] : kx[1]) * bulge * lump; y = dy / s0 * D; z = dz / s0 * b * (dz >= 0 ? kz[0] : kz[1]) * bulge * lump;
      if (dy > -0.14) { const k = sm(-0.14, -0.02, dy), R = Rp * prof(0); x = mix(x, Math.cos(th) * R, k); z = mix(z, Math.sin(th) * R, k); }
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
  // 3. crevasses down the walls, and the walls' and top's lumps (bigger than the facets, so the facets sit at many angles)
  for (let i = 0; i < nv; i++) {
    let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const hr = Math.hypot(x, z) || 1, ux = x / hr, uz = z / hr, th = Math.atan2(uz, ux), dy = sp.v[i * 3 + 1], wall = dy >= 0 && Math.asin(Math.min(1, dy)) < eS;
    let push = 0.004 * size * n3(sp.v[i * 3] * 7.3, dy * 7.3 - o, sp.v[i * 3 + 2] * 7.3);
    if (dy >= 0) push += 0.03 * size * n3(sp.v[i * 3] * 2.6 + o, dy * 2.6, sp.v[i * 3 + 2] * 2.6 - o) * 1.6;
    if (wall && y > 0.8) { const g = 1 - Math.abs(N(th * grooveF + o, y * 0.05 + o * 0.3)); push -= grooveD * Math.pow(g, 30) * sm(0.8, 3, y); }
    x += ux * push; z += uz * push;
    if (dy >= 0 && !wall) pos[i * 3 + 1] = y + 0.012 * size * n3(x * 0.3 + o, z * 0.3, 9);
    pos[i * 3] = x; pos[i * 3 + 2] = z;
    if ((i & 511) === 511) yield* step();
  }
  yield* step();
  // 3b. fracture planes: where it broke, clean flat faces with hard edges among the worn parts. One or two near-vertical walls (a
  // fresh blue face) and one or two steeper cuts through a shoulder of the top; each shaves off what stands beyond it, above the
  // waterline only (the notch and the keel keep their shape)
  { const nCut = 5 + Math.floor(r() * 4), sup = (n) => { let m = -1e9; for (let i = 0; i < nv; i++) if (pos[i * 3 + 1] > 0.5) m = Math.max(m, pos[i * 3] * n.x + pos[i * 3 + 1] * n.y + pos[i * 3 + 2] * n.z); return m; };
    for (let c = 0; c < nCut; c++) {
      const wall = c < 3 + (r() < 0.5 ? 1 : 0), th = r() * TAU, ny = wall ? mix(-0.08, 0.12, r()) : mix(0.35, 0.6, r()), h = Math.sqrt(1 - ny * ny);
      const n = { x: Math.cos(th) * h, y: ny, z: Math.sin(th) * h }, lim = sup(n) * (wall ? mix(0.8, 0.9, r()) : mix(0.88, 0.95, r()));
      for (let i = 0; i < nv; i++) {
        const y = pos[i * 3 + 1]; if (y < 0.4 || sp.v[i * 3 + 1] < 0) continue;
        const d = pos[i * 3] * n.x + y * n.y + pos[i * 3 + 2] * n.z - lim; if (d <= 0) continue;
        const k = sm(0.4, 2.6, y);
        pos[i * 3] -= n.x * d * k; pos[i * 3 + 1] -= n.y * d * k; pos[i * 3 + 2] -= n.z * d * k; cutA[i] = Math.max(cutA[i], wall ? 1 : 0.5);
      }
      yield* step();
    } }
  // 4. how hollow each corner is (the mean of its neighbours, outward of it, in metres), and its smoothed normal
  const sn = new Float32Array(nv * 3);
  { const sum = new Float32Array(nv * 3), cnt = new Float32Array(nv);
    for (let f = 0; f < nf; f++) { for (let e = 0; e < 3; e++) { const i = sp.f[f * 3 + e], j = sp.f[f * 3 + (e + 1) % 3]; for (const [u, w] of [[i, j], [j, i]]) { sum[u * 3] += pos[w * 3]; sum[u * 3 + 1] += pos[w * 3 + 1]; sum[u * 3 + 2] += pos[w * 3 + 2]; cnt[u]++; } } if ((f & 1023) === 1023) yield* step(); }
    yield* step();
    for (let i = 0; i < nv; i++) { const ox = sp.v[i * 3], oy = sp.v[i * 3 + 1], oz = sp.v[i * 3 + 2]; cav[i] = (sum[i * 3] / cnt[i] - pos[i * 3]) * ox + (sum[i * 3 + 1] / cnt[i] - pos[i * 3 + 1]) * oy + (sum[i * 3 + 2] / cnt[i] - pos[i * 3 + 2]) * oz; }
    yield* step();
    for (let f = 0; f < nf; f++) {
      const i0 = sp.f[f * 3] * 3, i1 = sp.f[f * 3 + 1] * 3, i2 = sp.f[f * 3 + 2] * 3;
      const ax = pos[i1] - pos[i0], ay = pos[i1 + 1] - pos[i0 + 1], az = pos[i1 + 2] - pos[i0 + 2], bx = pos[i2] - pos[i0], by = pos[i2 + 1] - pos[i0 + 1], bz = pos[i2 + 2] - pos[i0 + 2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      for (const i of [i0, i1, i2]) { sn[i] += nx; sn[i + 1] += ny; sn[i + 2] += nz; }
      if ((f & 2047) === 2047) yield* step();
    }
    yield* step();
    for (let i = 0; i < nv; i++) { const l = Math.hypot(sn[i * 3], sn[i * 3 + 1], sn[i * 3 + 2]) || 1; sn[i * 3] /= l; sn[i * 3 + 1] /= l; sn[i * 3 + 2] /= l; } }
  yield* step();
  // 5. the colour at each corner: white to pale blue by facing and height, blue in the shade and the cracks, a wet sheen and a
  // soft turquoise notch at the waterline, the turquoise glow below. Every change is a smooth function, so no zigzag at a facet.
  const strat = { x: (((q.seed * 0.61803) % 1) - 0.5) * 0.7, z: (((q.seed * 0.41421) % 1) - 0.5) * 0.7, w: 3.2 + 3 * ((q.seed * 0.73205) % 1) }, vc = new Float32Array(nv * 3), ta = new THREE.Color(), tb = new THREE.Color(), cs = size / 20;
  for (let i = 0; i < nv; i++) {
    const y = pos[i * 3 + 1], ny = sn[i * 3 + 1], hol = cav[i] / cs;
    ta.copy(COL.face).lerp(COL.snow, sm(0.3, 0.85, ny));                                  // tops and ledges snow-white
    ta.lerp(COL.shade, 0.8 * sm(0.0, -0.55, ny));                                          // undercuts, facing down: blue shade
    ta.lerp(COL.shade, 0.3 * sm(H * 0.45, 0.5, y) * (1 - sm(0.3, 0.8, ny)));               // the lower walls a little bluer
    const dry = sm(0.6, 2.2, y);                                                           // (no crack blue in the wet notch)
    ta.lerp(COL.crack, 0.85 * sm(0.35, 0.8, hol) * dry).lerp(COL.deep, 0.6 * sm(0.8, 1.6, hol) * dry);   // cracks and hollows
    ta.lerp(COL.fresh, 0.75 * cutA[i] * (1 - sm(0.45, 0.85, ny)));                        // fresh breaks: a cleaner blue
    { const st = (y + pos[i * 3] * strat.x + pos[i * 3 + 2] * strat.z) / strat.w, k = Math.abs(st - Math.round(st)), n = Math.round(st); if (n % 3 !== 0) ta.lerp(n % 2 ? COL.band : COL.crack, 0.6 * sm(0.16, 0.05, k) * sm(1.5, 3.5, y) * (1 - 0.6 * sm(0.5, 0.9, ny))); }   // old layers, tilted since it rolled: clear blue ice between the white
    ta.lerp(COL.wet, 0.45 * sm(2.4, 0.4, y));                                              // the wet sheen near the water
    ta.lerp(COL.wet, 0.6 * sm(0.9, -0.2, y) * (1 - sm(-0.6, -2.4, y)));                    // the notch, soft turquoise
    const dd = clamp(-y / D, 0, 1);
    tb.copy(COL.glow).lerp(COL.under, sm(0.03, 0.4, dd)).lerp(COL.keel, sm(0.4, 1, dd)).lerp(COL.glow, 0.35 * sm(0.3, 0.7, ny));
    const w = sm(-0.6, -2.6, y), k = mix(aboveOnly ? FAR_LIFT : 1, GLOW * (1.25 + 1.9 * sm(0.1, -0.7, ny)), w);   // (the far model a shade brighter: it stays a pale shape in the haze)
    ta.lerp(tb, w);
    vc[i * 3] = ta.r * k; vc[i * 3 + 1] = ta.g * k; vc[i * 3 + 2] = ta.b * k;
    if ((i & 255) === 255) yield* step();
  }
  yield* step();
  // the faces: not indexed, so each keeps its own flat normal (the facets); a faint tone of its own by which way it faces
  const P2 = [], C2 = [], e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let f = 0; f < nf; f++) {
    const i0 = sp.f[f * 3], i1 = sp.f[f * 3 + 1], i2 = sp.f[f * 3 + 2];
    const y0 = pos[i0 * 3 + 1], y1 = pos[i1 * 3 + 1], y2 = pos[i2 * 3 + 1];
    if (aboveOnly && Math.max(y0, y1, y2) < -2) continue;
    e1.set(pos[i1 * 3] - pos[i0 * 3], y1 - y0, pos[i1 * 3 + 2] - pos[i0 * 3 + 2]); e2.set(pos[i2 * 3] - pos[i0 * 3], y2 - y0, pos[i2 * 3 + 2] - pos[i0 * 3 + 2]);
    nn.crossVectors(e1, e2).normalize();
    const j = 1 + 0.08 * N(Math.round(nn.x * 5) * 1.7 + Math.round(nn.z * 5) * 0.9, Math.round(nn.y * 5) * 1.3 + o) + 0.04 * N(f * 0.618, o);   // facet to facet
    for (const i of [i0, i1, i2]) { P2.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); C2.push(vc[i * 3] * j, vc[i * 3 + 1] * j, vc[i * 3 + 2] * j); }
    if ((f & 511) === 511) yield* step();
  }
  yield* step();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3));
  yield* step();
  g.setAttribute('color', new THREE.Float32BufferAttribute(C2, 3));
  yield* step();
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
const RING_N = 128, RING_P = [[-1, -0.2, 0], [-0.4, 0.5, 1], [-0.12, 1, 1], [0.1, 0.94, 1], [0.3, 0.45, 2], [0.62, -0.18, 2], [1, -0.05, 0]];   // the wave's cross-section, inner side first: [share of its half-width, share of its height, 0 sea, 1 foam, 2 the dark steep face and trough ahead of it]
function ringGeometry() {
  const g = new THREE.BufferGeometry(), per = (RING_P.length - 1) * 6, n = RING_N * per;
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const c = new Float32Array(n * 3), foam = S.C('#ffffff').multiplyScalar(1.3), sea = S.C('#7fa9b8'), dark = S.C('#2c5a6c'), cols = [sea, foam, dark];
  let k = 0;   // one colour a vertex, in the order the update writes them
  for (let i = 0; i < RING_N; i++) for (let s = 0; s < RING_P.length - 1; s++) for (const v of [0, 1, 2, 2, 1, 3]) { const C = cols[RING_P[s + (v === 1 || v === 3 ? 1 : 0)][2]]; c.set([C.r, C.g, C.b], k * 3); k++; }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  return g;
}

// ---- the pack ice (task 3.3): the floe field, its lead and its drag (pure) ----------------------------------------------------------
/** Floe kinds: 0 a pan, 1 a medium floe, 2 a cake. */
export const PAN = 0, MEDIUM = 1, CAKE = 2;
/**
 * The floe field of a package's `ice.pack` (regions/north/ice.js has its shape): where the field and its lead lie, how thick the
 * ice is at a place (the drag), how far the field has swayed with the tide, and the floes themselves. Everything is a function of
 * the record and its seed alone (and the game clock for the sway), so every player has the same floes in the same places.
 *   frame(x, z, t)   the field's own frame at a world place: { s, u } (the fjord's frame, less the tide's sway)
 *   iceAt(s, u)      0..1: how much loose ice (cakes and brash) slows a boat here; exactly 0 outside the field
 *   dragAt(x, z, t)  iceAt at a world place and clock t
 *   leadU(s), leadW(s), leadGap(s, u)   the lead's middle and width, and how far (s, u) is outside it (m; under 0 inside)
 *   sway(t), swayV(t)   m (and m/s) the field has moved up the fjord with the tide
 *   gen(pace)        a generator for the floes: { floes: [{ i, kind, s, u, x, z, r, e, rot, rb, fb, ... }], brash: [...] }
 */
export function createPack(ice) {
  const K = ice && ice.pack, F = ice && ice.fjord;
  if (!K || !F) return null;
  const seed = K.seed || 1, L = K.lead, FL = K.floes;
  const outAt = typeof ice.front.out === 'function' ? ice.front.out : () => F.len - (ice.front.s ?? F.len - 12);
  const faceS = (u) => F.len - outAt(u);
  const so = (seed % 997) * 0.37;
  const edgeS = (u) => K.s + K.edge[0] * (0.75 * N(u / K.edge[1] + so, 3.1) + 0.35 * N(u / (K.edge[1] * 0.28) - so, 7.7));
  const sLo = K.s - K.edge[0] * 1.2 - 40;   // nothing of the field below this
  const hw = (s) => F.halfW(clamp(s, 0, F.len)) - K.margin;
  // the lead, sampled every 2 m up the fjord: its middle winds (u0 and the sum of a few sines), its width wanders between its
  // bounds, and it is kept well off the walls
  const s1 = F.len + 20, NS = Math.ceil((s1 - sLo) / 2) + 1, LU = new Float32Array(NS), LW = new Float32Array(NS);
  for (let i = 0; i < NS; i++) {
    const s = sLo + i * 2, w = mix(L.width[0], L.width[1], 0.5 + 0.5 * clamp(N(s / 260 + so, 11.3), -1, 1));
    let u = L.u0; for (const [a, l, p] of L.wind) u += a * Math.sin(TAU * (s - K.s) / l + p);
    const lim = Math.max(0, hw(s) - w / 2 - 60); LU[i] = clamp(u, -lim, lim); LW[i] = w;
  }
  const idx = (s) => clamp((s - sLo) / 2, 0, NS - 1.001);
  const leadU = (s) => { const f = idx(s), i = Math.floor(f), k = f - i; return LU[i] + (LU[i + 1] - LU[i]) * k; };
  const leadW = (s) => { const f = idx(s), i = Math.floor(f), k = f - i; return LW[i] + (LW[i + 1] - LW[i]) * k; };
  /** m from (s, u) to the lead's nearest edge (under 0 inside it): the least over the lead's middle line within `reach` up and down. */
  function leadGap(s, u, reach = 0) {
    if (reach <= 0) return Math.abs(u - leadU(s)) - leadW(s) / 2;
    let d = 1e9; for (let q = s - reach; q <= s + reach; q += 3) d = Math.min(d, Math.hypot(s - q, u - leadU(q)) - leadW(q) / 2);
    return d;
  }
  /** 0..1: how thick the pack is at (s, u) for the floes (0 outside the field, rising from the ragged edge, gone at the face). */
  function dens(s, u) {
    if (s < sLo || s > F.len || Math.abs(u) > hw(s)) return 0;
    const e = edgeS(u); if (s < e) return 0;
    return sm(e, e + K.loose, s) * (1 - sm(faceS(u) - K.face - 40, faceS(u) - K.face, s));
  }
  /** 0..1: how much loose ice slows a boat at (s, u). Exactly 0 outside the field (below its edge, off the fjord, past the face). */
  function iceAt(s, u) {
    if (s < sLo - 40 || s > F.len + 10) return 0;
    const H = hw(s) + K.margin + 10; if (Math.abs(u) > H) return 0;
    const e = edgeS(u); if (s < e - 30) return 0;
    const m = sm(e - 30, e + 40, s), thick = 0.4 + 0.6 * sm(e, e + K.loose, s);
    const open = Math.max(1 - sm(0, 10, leadGap(s, u)), 0.75 * sm(faceS(u) - K.face - 30, faceS(u) - K.face, s));   // the lead, the face's water
    return m * thick * mix(1, L.brash, open);
  }
  const PER_T = TIDE_PERIOD * HOUR;
  const sway = (t) => (K.sway ? K.sway.amp : 0) * Math.sin(TAU * tidePhase(t / HOUR));
  const swayV = (t) => (K.sway ? K.sway.amp : 0) * Math.cos(TAU * tidePhase(t / HOUR)) * TAU / PER_T;
  const d = F.d;
  /** The field's frame at world (x, z) at clock t: the fjord's frame with the field's sway taken off. */
  const frame = (x, z, t = 0) => { const w = sway(t); return F.frame(x - d.x * w, z - d.z * w); };
  /** 0..1: how far the pack has stilled the sea at world (x, z): from its edge inward, the lead with it. (The tide's sway is left out: it is small beside this.) */
  const calmAt = (x, z) => { const f = F.frame(x, z); if (f.s < sLo - 60 || f.s > F.len + 60) return 0; const e = edgeS(f.u); return sm(e - 50, e + 240, f.s) * (1 - sm(hw(f.s) + K.margin + 20, hw(f.s) + K.margin + 120, Math.abs(f.u))); };
  const dragAt = (x, z, t = 0) => { const f = frame(x, z, t); return iceAt(f.s, f.u); };

  /**
   * The floes and the brash: the same for every player (the record's seed alone). The pans are the cells of a field of points
   * spaced by size (a Voronoi field in the fjord's frame, each cell shrunk from its neighbours by a crack of open water, clipped off
   * the walls, the lead and the Ice Wall's water, some dropped, some split in two), so they lie packed like real pack ice with
   * straight-cracked edges; then medium floes and cakes are thrown as darts into the bigger gaps, then the brash between them all.
   */
  function* gen(pace = null) {
    const step = function* () { if (pace && pace.due()) { yield; pace.resume(); } };
    const r = mulberry(seed * 7 + 1), floes = [], brash = [], sTop = F.len;
    // 1. the pans' seeds, spaced by size: big pans in the middle of the pack, smaller toward its loose edge
    const spAt = (s, u) => mix(FL.pans[0], FL.pans[1], 0.5 + 0.5 * clamp(1.6 * N(s / 330 + so, u / 240 - so), -1, 1)) * (0.55 + 0.45 * sm(edgeS(u), edgeS(u) + K.loose, s)) * mix(0.72, 1.28, r());
    const seeds = [], SC = 40, SG = new Map(), skey = (a, b) => a * 65536 + b;
    for (let n = 0; n < FL.tries[0]; n++) {
      const s = mix(sLo - 40, sTop + 40, r()), u = (r() * 2 - 1) * (F.halfW(clamp(s, 0, F.len)) + 40), sp = spAt(s, u);
      if ((n & 31) === 31) yield* step();
      let ok = true;
      for (let a = Math.floor(s / SC) - 2; a <= Math.floor(s / SC) + 2 && ok; a++) for (let b = Math.floor(u / SC) - 2; b <= Math.floor(u / SC) + 2 && ok; b++) for (const q of SG.get(skey(a, b)) || []) if (Math.hypot(q.s - s, q.u - u) < (q.sp + sp) * 0.42) { ok = false; break; }
      if (!ok) continue;
      const q = { s, u, sp }; seeds.push(q); const k = skey(Math.floor(s / SC), Math.floor(u / SC)); let l = SG.get(k); if (!l) SG.set(k, (l = [])); l.push(q);
    }
    yield* step();
    // 2. each seed in the field: its cell, cracked off its neighbours and clipped off the walls, the lead and the face's water
    const clip = (poly, ns, nu, c) => {   // keep the part where ns * s + nu * u <= c (Sutherland-Hodgman)
      const out = [];
      for (let i = 0; i < poly.length; i++) {
        const A = poly[i], B = poly[(i + 1) % poly.length], da = ns * A[0] + nu * A[1] - c, db = ns * B[0] + nu * B[1] - c;
        if (da <= 0) out.push(A);
        if ((da < 0) !== (db < 0) && da !== db) { const k = da / (da - db); out.push([A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k]); }
      }
      return out;
    };
    const areaOf = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const A = P[i], B = P[(i + 1) % P.length]; a += A[0] * B[1] - B[0] * A[1]; } return a / 2; };
    const cells = [];
    for (let i = 0; i < seeds.length; i++) {
      const q = seeds[i], D = dens(q.s, q.u);
      if ((i & 7) === 7) yield* step();
      if (D <= 0 || leadGap(q.s, q.u, 30) < 3) continue;
      const crack = mix(FL.gap[0], FL.gap[1], r()), keep = r(), split = r(), splitA = r() * Math.PI;
      let poly = []; for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; poly.push([q.s + Math.cos(a) * q.sp * 1.1, q.u + Math.sin(a) * q.sp * 1.1]); }
      for (let a = Math.floor(q.s / SC) - 3; a <= Math.floor(q.s / SC) + 3; a++) for (let b = Math.floor(q.u / SC) - 3; b <= Math.floor(q.u / SC) + 3; b++) for (const o of SG.get(skey(a, b)) || []) {
        if (o === q) continue;
        const ds = o.s - q.s, du = o.u - q.u, d = Math.hypot(ds, du); if (d > (q.sp + o.sp) * 1.3) continue;
        const ns = ds / d, nu = du / d; poly = clip(poly, ns, nu, ns * (q.s + ds / 2) + nu * (q.u + du / 2) - crack / 2);
        if (poly.length < 3) break;
      }
      if (poly.length < 3) continue;
      const H = hw(q.s); poly = clip(poly, 0, 1, H); poly = clip(poly, 0, -1, H);
      poly = clip(poly, 1, 0, faceS(q.u) - K.face);
      // the lead: a straight crack along its edge on this cell's side (the lead's nearest point and its way across there)
      let best = null; for (let s2 = q.s - 70; s2 <= q.s + 70; s2 += 2) { const d = Math.hypot(q.s - s2, q.u - leadU(s2)); if (!best || d < best.d) best = { d, s: s2 }; }
      if (best && best.d < q.sp * 2.5) {
        const ls = best.s, lu = leadU(ls), ns = (q.s - ls) / best.d, nu = (q.u - lu) / best.d, w = leadW(ls) / 2 + 1.5;
        poly = clip(poly, -ns, -nu, -(ns * ls + nu * lu + w));
      }
      if (poly.length < 3 || areaOf(poly) < 25) continue;
      if (poly.some(([s, u]) => leadGap(s, u, 12) < 0.5)) continue;
      if (keep > Math.pow(D, 1.3) * K.cover) continue;                   // the pack is loose: some water where a pan might be
      if (split < 0.3 && Math.abs(areaOf(poly)) > 500) {                 // a big one broken in two
        const cs = poly.reduce((a, p) => a + p[0], 0) / poly.length, cu = poly.reduce((a, p) => a + p[1], 0) / poly.length, ns = Math.cos(splitA), nu = Math.sin(splitA), c = ns * cs + nu * cu;
        for (const P2 of [clip(poly, ns, nu, c - crack / 2), clip(poly, -ns, -nu, -c - crack / 2)]) if (P2.length >= 3 && Math.abs(areaOf(P2)) > 25) cells.push(P2);
      } else cells.push(poly);
    }
    yield* step();
    // world outlines: the cell's corners in world metres about its middle, turning the same way as the floe models' fans
    const CELL = 16, grid = new Map(), key = (a, b) => a * 65536 + b;   // (each floe is listed in every cell its reach covers)
    const cellsOf = (x, z, R, fn) => { for (let a = Math.floor((x - R) / CELL); a <= Math.floor((x + R) / CELL); a++) for (let b = Math.floor((z - R) / CELL); b <= Math.floor((z + R) / CELL); b++) if (fn(key(a, b)) === false) return false; return true; };
    const put = (f) => { const seen = new Set(); cellsOf(f.x, f.z, f.rb, (k) => { if (seen.has(k)) return; seen.add(k); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(f); }); };
    /** How far (x, z) lies outside floe f's outline (its edges' lines: under 0 inside). */
    const outside = (f, x, z) => { const P = f.poly, n = P.length; let d = -1e9; for (let i = 0; i < n; i++) { const A = P[i], B = P[(i + 1) % n], ex = B[0] - A[0], ez = B[1] - A[1], l = Math.hypot(ex, ez) || 1; d = Math.max(d, ((x - f.x - A[0]) * ez - (z - f.z - A[1]) * ex) / l); } return d; };
    const finish = (f) => {   // its middle, reach and the circles a boat meets
      const P = f.poly; let rIn = 1e9, rOut = 0;
      for (let i = 0; i < P.length; i++) { const A = P[i], B = P[(i + 1) % P.length], ex = B[0] - A[0], ez = B[1] - A[1], l = Math.hypot(ex, ez) || 1; rIn = Math.min(rIn, Math.abs(A[0] * ez - A[1] * ex) / l); rOut = Math.max(rOut, Math.hypot(A[0], A[1])); }
      f.rIn = rIn; f.rb = rOut; f.r = Math.sqrt(Math.abs(areaOf(P)) / Math.PI);
      f.circles = [[0, 0, rIn]];
      const far = P.map((p) => [p, Math.hypot(p[0], p[1])]).filter(([, d]) => d > rIn * 1.5).sort((a, b) => b[1] - a[1]);
      for (const [p] of far) {
        if (f.circles.length >= 5) break;
        const cx = p[0] * 0.6, cz = p[1] * 0.6; let rr = 1e9;
        for (let i = 0; i < P.length; i++) { const A = P[i], B = P[(i + 1) % P.length], ex = B[0] - A[0], ez = B[1] - A[1], l = Math.hypot(ex, ez) || 1; rr = Math.min(rr, ((cx - A[0]) * ez - (cz - A[1]) * ex) / -l); }
        if (rr > 1.2 && !f.circles.some(([x, z]) => Math.hypot(x - cx, z - cz) < 2)) f.circles.push([cx, cz, rr]);
      }
      return f;
    };
    const fbOf = (tone, kind) => mix(FL.freeboard[0], FL.freeboard[1], tone) * (kind === CAKE ? 0.8 : 1) * (kind === PAN && r() < 0.12 ? 1.6 : 1);   // (some old, thick floes)
    for (let i = 0; i < cells.length; i++) {
      if ((i & 31) === 31) yield* step();
      const W = cells[i].map(([s, u]) => { const p = F.at(s, u); return [p.x, p.z]; });
      let cx = 0, cz = 0; for (const p of W) { cx += p[0]; cz += p[1]; } cx /= W.length; cz /= W.length;
      // each pan worn a little smaller than its cell and turned a little, so no two edges match like a jigsaw's
      const wear = mix(0.84, 0.97, r()), turn = (r() - 0.5) * 0.24, ct = Math.cos(turn), st = Math.sin(turn);
      let poly = W.map((p) => { const x = (p[0] - cx) * wear, z = (p[1] - cz) * wear; return [x * ct - z * st, x * st + z * ct]; }); if (areaOf(poly) < 0) poly.reverse();
      const fr = F.frame(cx, cz), tone = r();
      const f = finish({ i: floes.length, kind: PAN, s: fr.s, u: fr.u, x: cx, z: cz, poly, tone, seed: (r() * 4294967296) >>> 0, fb: fbOf(tone, PAN) });
      f.dr = f.fb * FL.draft; floes.push(f); put(f);
    }
    yield* step();
    // 3. medium floes and cakes thrown into the gaps: each a rounded, lopsided outline
    for (const kind of [MEDIUM, CAKE]) {
      const range = kind === MEDIUM ? FL.medium : FL.cakes, tries = FL.tries[kind];
      for (let n = 0; n < tries; n++) {
        const s = mix(sLo, sTop, r()), u = (r() * 2 - 1) * (hw(s) + 1), rad = mix(range[0], range[1], Math.pow(r(), 1.3));
        const e = mix(1, 1.3, r()), rot = r() * TAU, gap = mix(FL.gap[0], FL.gap[1], r()) * (kind === CAKE ? 0.6 : 1), pick = r(), tone = r(), fseed = (r() * 4294967296) >>> 0;
        const nv = kind === CAKE ? 7 : 10, raw = []; for (let k = 0; k < nv; k++) raw.push([r(), r()]);
        if ((n & 127) === 127) yield* step();
        const D = dens(s, u), rb = rad * e * 1.2;
        if (D <= 0 || pick > (kind === MEDIUM ? D : Math.sqrt(D))) continue;
        if (Math.abs(u) + rb > hw(s) || s + rb > faceS(u) - (kind === CAKE ? K.face * 0.4 : K.face)) continue;
        const lg = leadGap(s, u, rb + 20);
        if (lg < rb + 1.5 && !(kind === CAKE && rad < 2 && lg > -L.width[0] * 0.3 && pick < 0.12)) continue;   // the lead stays open (a stray cake at its edge)
        const p = F.at(s, u);
        if (!cellsOf(p.x, p.z, rb + gap, (k) => { const l = grid.get(k); if (l) for (const f of l) if (outside(f, p.x, p.z) < rb + gap) return false; })) continue;
        const a = rad * e, b = rad / e, poly = [];
        for (let k = 0; k < nv; k++) {
          const th = (k + (raw[k][0] - 0.5) * 0.5) / nv * TAU, c = Math.cos(th), sn = Math.sin(th);
          const q = 1 / Math.sqrt((c / a) * (c / a) + (sn / b) * (sn / b)) * (1 + (raw[k][1] - 0.5) * 0.3);
          poly.push([Math.cos(th + rot) * q, Math.sin(th + rot) * q]);
        }
        const f = finish({ i: floes.length, kind, s, u, x: p.x, z: p.z, poly, tone, seed: fseed, fb: fbOf(tone, kind) });
        f.dr = f.fb * FL.draft; floes.push(f); put(f);
      }
    }
    yield* step();
    // 4. the brash: small lumps in the water between the floes, thick in the pack and thin in the lead and at the face
    for (let n = 0; n < FL.brash; n++) {
      const s = mix(sLo, sTop, r()), u = (r() * 2 - 1) * (hw(s) + 2), c = iceAt(s, u), pick = r(), rad = mix(0.3, 1.3, Math.pow(r(), 1.8)), h = mix(0.06, 0.35, r()), rot = r() * TAU, tone = r();
      if ((n & 127) === 127) yield* step();
      if (c <= 0 || pick > c || s > faceS(u) - 4 || Math.abs(u) > hw(s) + 2) continue;
      const p = F.at(s, u);
      if (!cellsOf(p.x, p.z, rad, (k) => { const l = grid.get(k); if (l) for (const f of l) if (outside(f, p.x, p.z) < rad * 0.5) return false; })) continue;
      brash.push({ s, u, x: p.x, z: p.z, r: rad, h, rot, tone });
    }
    return { floes, brash };
  }
  return { calmAt, ice, K, F, seed, sLo, faceS, edgeS, hw, leadU, leadW, leadGap, dens, iceAt, dragAt, frame, sway, swayV, gen };
}

// ---- the floes' models ------------------------------------------------------------------------------------------------------------
const FC = {
  snow: S.C('#f4f8fa'), snow2: S.C('#e6eef2'), bare: S.C('#cfe0e6'), wet: S.C('#b4d0d8'), pond: S.C('#8ec6d3'), rim: S.C('#dbe9ee'), pool: S.C('#7cc3d6'), poolDeep: S.C('#3f97b8'),
  bevel: S.C('#a6d4d6'), edge: S.C('#5fb4b1'), water: S.C('#5cb9b3'), under: S.C('#5fd0cc'), keel: S.C('#3aa6b3'), ridge: S.C('#d3e8ef'),
};
const _ca = new THREE.Color(), _cb = new THREE.Color();
/**
 * One floe's triangles into P (positions) and C (colours), world metres less `ox, oz` (the tile's origin). detail 2: the near
 * model (a pan: a snow top with drifts and hollows over two rings, a rounded rim, a blue-green edge down to the waterline, a
 * turquoise underside to its draft; a ridge of rubble on some pans); 1: a medium floe or cake near (fewer rings); 0: far (its top
 * and a short side). Returns how many vertices it added.
 */
export function floeTris(f, detail, P, C, ox = 0, oz = 0) {
  const r = mulberry(f.seed), n0 = P.length;
  const pan = f.kind === PAN, cake = f.kind === CAKE, fb = f.fb, dr = f.dr || fb * 4.5;
  // tilt: pans lie almost level, small floes are knocked about (a cake may lie steeply on one edge)
  const tl = pan ? 0.008 : cake ? 0.07 : 0.03, tx = (r() - 0.5) * 2 * tl, tz = (r() - 0.5) * 2 * tl;
  const so = r() * 100, cr = 1, sr = 0;
  // the outline (f.poly, about its middle): far as it is (every other corner of a round one); near, a pan's straight cracked
  // edges are worn: each corner ground off into two and the long edges dented a little
  let O = f.poly;
  if (detail === 0 && !pan) O = O.filter((_, i) => i % 2 === 0);
  // a pan's edge is broken, not cut: its corners snapped off, and bites and spurs along the long sides (near and far alike, from
  // the pan's own seed, so nothing jumps when the near model takes over)
  if (pan) {
    const e = mulberry(f.seed ^ 0x51f3), Q = [], m = O.length;
    for (let i = 0; i < m; i++) {
      const A = O[i], B = O[(i + 1) % m], dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, k = Math.min(0.24, 4 / l) * mix(0.5, 1, e());
      const at = (t, d) => { const x = A[0] + dx * t, y = A[1] + dy * t, h = Math.hypot(x, y) || 1, q = 1 - d / h; Q.push([x * q, y * q]); };
      at(k, 0);
      if (l > 5) { const t = mix(0.32, 0.46, e()), d = Math.min(2.6, l * mix(0.05, 0.13, e())); if (e() < 0.6) { at(t, d); if (l > 14) at(t + mix(0.1, 0.22, e()), e() < 0.5 ? -d * 0.25 : d * 0.4); } else at(t + 0.1, -d * 0.35); }
      at(1 - k * mix(0.5, 1, e()), 0);
    }
    O = Q;
  }
  const n = O.length, TH = O.map((p) => Math.atan2(p[1], p[0])), R = O.map((p) => Math.hypot(p[0], p[1]));
  const tone = f.tone, bare = tone > 0.72, wetTop = tone > 0.86;
  const topCol = bare ? (wetTop ? FC.wet : FC.bare) : FC.snow;
  const pt = (th, q, y) => { const lx = Math.cos(th) * q, lz = Math.sin(th) * q; const x = lx * cr - lz * sr, z = lx * sr + lz * cr; return [x, y + tx * x + tz * z, z]; };
  const bump = (x, z) => 0.5 * N(x * 0.22 + so, z * 0.22 - so) + 0.5 * N(x * 0.6 - so, z * 0.6 + so * 0.3);
  const V = (p, col) => [f.x - ox + p[0], p[1], f.z - oz + p[2], col.r, col.g, col.b];
  const tri = (A, B, Cv, j = 1) => { for (const v of [A, B, Cv]) { P.push(v[0], v[1], v[2]); C.push(v[3] * j, v[4] * j, v[5] * j); } };
  const quad = (A, B, Cv, D, j) => { tri(A, B, Cv, j); tri(A, Cv, D, j); };
  const topAt = (x, z, k) => {   // the colour of the top at a point: snow, bare ice, a wet hollow or a melt pond; k 0 middle .. 1 rim
    const h = bump(x, z), h2 = N(x * 0.09 - so, z * 0.09 + so);   // (the drifts, and broad patches where the snow has blown off)
    _ca.copy(topCol).lerp(FC.snow2, 0.7 * sm(0.15, -0.45, h));
    if (bare && h < -0.3 && k < 0.8) _ca.lerp(FC.pond, 0.85 * sm(-0.3, -0.6, h));
    else if (!bare) _ca.lerp(FC.bare, 0.55 * sm(-0.1, -0.6, h2) + 0.25 * sm(-0.2, -0.7, h));
    if (tone < 0.25) _ca.lerp(FC.wet, 0.25);   // a grey, wet floe here and there
    _ca.lerp(FC.rim, 0.5 * sm(0.6, 1, k));
    return _ca.clone();
  };
  const drift = pan ? 0.18 + 0.12 * f.r / 20 : 0.08;   // snow drifts on the top (m)
  const yTop = (x, z, k) => fb * (1 - 0.12 * k * k) + drift * (bump(x, z) + 0.3) * (1 - k * k * 0.7);
  if (detail === 0) {   // far: the top as a fan and a short side
    const c0 = V([0, yTop(0, 0, 0), 0], topCol), rim = [], low = [];
    for (let i = 0; i < n; i++) { const p = pt(TH[i], R[i], 0); rim.push(V(pt(TH[i], R[i], fb * 0.9), topAt(p[0], p[2], 0.9))); low.push(V(pt(TH[i], R[i] * 1.01, -0.45), FC.edge)); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(c0, rim[j], rim[i]); quad(rim[i], rim[j], low[j], low[i], 1); }
    return (P.length - n0) / 3;
  }
  // near: the rings, from the middle out and down
  const pool = pan && f.r > 6 && !bare && r() < 0.55;   // a melt pool lies in the middle of about half of them
  const rings = pan ? [...(pool ? [[0.3, 'pond'], [0.345, 'bank']] : []), [0.62, 'top'], [0.93, 'heave'], [1.0, 'bevel'], [1.02, 'water'], [0.9, 'keel']] : cake ? [[0.95, 'rim'], [1.02, 'water'], [0.88, 'keel']] : [[0.86, 'rim'], [1.0, 'bevel'], [1.02, 'water'], [0.9, 'keel']];
  const ringPts = rings.map(([q0, kind]) => TH.map((th, i) => {
    let q = q0;
    if (kind === 'pond' || kind === 'bank') q *= 1 + 0.42 * N(Math.cos(th) * 1.4 + so, Math.sin(th) * 1.4 - so);
    const p0 = pt(th, R[i] * q, 0), x = p0[0], z = p0[2];
    let y, col;
    if (kind === 'top') { y = yTop(x, z, q); col = topAt(x, z, q); }
    else if (kind === 'pond') { y = fb * 0.93; col = FC.pool; }
    else if (kind === 'bank') { y = fb * 0.97 + drift * 0.45; col = topAt(x, z, q); }
    else if (kind === 'heave') { y = yTop(x, z, 0.85) + (0.05 + 0.3 * Math.max(0, N(th * 2.6 + so, so * 0.7))) * Math.min(1, f.r / 9); col = FC.snow; }   // the snow and broken ice pushed up along its edge
    else if (kind === 'rim') { y = yTop(x, z, 0.9) * (cake ? 1 : 0.96); col = topAt(x, z, 0.95); }
    else if (kind === 'bevel') { y = fb * mix(0.45, 0.65, r()); col = _cb.copy(FC.bevel).lerp(FC.rim, 0.3 * r()).clone(); }
    else if (kind === 'water') { y = -0.06; col = FC.edge; }
    else { y = -dr * mix(0.75, 1, r()); col = _cb.copy(FC.under).lerp(FC.keel, 0.6).multiplyScalar(GLOW * 0.8).clone(); }
    const p = pt(th, R[i] * q, y);
    return V(p, col);
  }));
  const cTop = pool ? V([0, fb * 0.93, 0], FC.poolDeep) : V([0, yTop(0, 0, 0), 0], topAt(0, 0, 0)), cBot = V([0, -dr * 1.04, 0], _cb.copy(FC.keel).multiplyScalar(GLOW * 0.7));
  const jit = () => 1 + (r() - 0.5) * 0.06;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(cTop, ringPts[0][j], ringPts[0][i], jit());
    for (let k = 0; k + 1 < ringPts.length; k++) quad(ringPts[k][i], ringPts[k][j], ringPts[k + 1][j], ringPts[k + 1][i], jit());
    tri(cBot, ringPts[ringPts.length - 1][i], ringPts[ringPts.length - 1][j]);
  }
  // a pressure ridge across some of the bigger pans: a line of broken blocks heaped up where two floes were pressed together
  if (pan && f.r > 9 && r() < 0.4) {
    const at = r() * TAU, off = (r() - 0.5) * f.r * 0.6, dx = Math.cos(at), dz = Math.sin(at), len = f.r * mix(0.9, 1.5, r()), k = Math.round(len / 1.4);
    for (let q = 0; q <= k; q++) {
      const w = (q / k - 0.5) * len, lx = dx * w - dz * off, lz = dz * w + dx * off;
      const rr = Math.hypot(lx, lz), th = Math.atan2(lz, lx); let lim = 1e9; for (let i = 0; i < n; i++) lim = Math.min(lim, R[i] / Math.max(0.2, Math.cos(TH[i] - th)));
      if (rr > lim * 0.8) continue;
      const p0 = pt(th, rr, 0), x = p0[0], z = p0[2], y0 = yTop(x, z, rr / lim) - 0.05, sz = mix(0.5, 1.3, r()), hgt = sz * mix(0.6, 1.4, r()) * (1 - Math.abs(q / k - 0.5));
      // a broken block lying askew: a wedge, its top edge a little off its middle (the snow on it, its broken sides blue-white)
      const ya = at + (r() - 0.5) * 1.2, base = [0, 1, 2, 3].map((m) => { const aa = ya + (m + 0.5) * TAU / 4 + (r() - 0.5) * 0.4, rq = sz * mix(0.75, 1.05, r()); return V([x + Math.cos(aa) * rq, y0, z + Math.sin(aa) * rq], FC.ridge); });
      const ox2 = (r() - 0.5) * sz * 0.4, ex = Math.cos(ya) * sz * 0.55, ez = Math.sin(ya) * sz * 0.55, yt = y0 + 0.12 + hgt * 0.6;
      const t0 = V([x + ox2 - ex, yt + (r() - 0.5) * 0.2, z - ez], FC.snow), t1 = V([x + ox2 + ex, yt + (r() - 0.5) * 0.2, z + ez], FC.snow), j = 0.9 + 0.14 * r();
      tri(t0, base[2], base[1], j); tri(t1, base[0], base[3], j);   // its two ends
      quad(t1, t0, base[1], base[0], j * 0.96); quad(t0, t1, base[3], base[2], j * 1.02);   // its two sides
    }
  }
  return (P.length - n0) / 3;
}
/** A brash lump: four faces of a low lump of broken ice. */
export function brashTris(q, P, C, ox = 0, oz = 0) {
  const n0 = P.length, x = q.x - ox, z = q.z - oz, base = [];
  for (let m = 0; m < 4; m++) { const a = q.rot + m * TAU / 4 + Math.sin(q.rot * 3 + m) * 0.4, rr = q.r * (0.7 + 0.3 * Math.abs(Math.sin(q.rot * 7 + m * 2))); base.push([x + Math.cos(a) * rr, -0.08, z + Math.sin(a) * rr]); }
  const top = [x + Math.cos(q.rot * 5) * q.r * 0.25, q.h, z + Math.sin(q.rot * 5) * q.r * 0.25];
  _ca.copy(FC.snow).lerp(FC.bare, q.tone * 0.7); const lo = _cb.copy(FC.edge).lerp(FC.bevel, 0.4);
  for (let m = 0; m < 4; m++) {
    const A = base[m], B = base[(m + 1) % 4];
    for (const [v, c] of [[top, _ca], [B, lo], [A, lo]]) { P.push(v[0], v[1], v[2]); C.push(c.r, c.g, c.b); }
  }
  return (P.length - n0) / 3;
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
  const { scene = null, camera = null, state = null, ocean = null, player = null, boat = null } = ctx;
  const seabed = typeof pkg.seabed === 'function' ? pkg.seabed : () => -100;
  const clk = createIceClock(ice, seabed), B = ice.bergs, F = ice.fjord, W = ice.front.calving.wave;
  let tNow = 0, hidden = false, disposed = false;
  const clockT = () => (state && state.g && Number.isFinite(state.g.day) && Number.isFinite(state.g.time) ? (sharedDay(ctx.net, state.g.day, state.g.time, DAY) - 1) * DAY + state.g.time
    : ctx.clock && Number.isFinite(ctx.clock.t) ? ctx.clock.t : tNow);
  const say = (text) => { try { if (player && player.say) player.say(text); else if (state && state.emit) state.emit('message', text); } catch (e) { /* a message is a nicety */ } };
  const group = scene ? new THREE.Group() : null;
  if (group) { group.name = 'north-ice'; scene.add(group); }
  const live = new Map();   // k -> { k, q, w (its place), far, near, job, d, nearOn }
  const frontAt = (u) => clk.foot(u);   // the face's foot: the new Ice Wall stands 6 to 45 m out over the water

  // the calving show's meshes, built once (one at a time, through the ledger)
  const show = { slab: null, slabQ: null, splash: null, ring: null, built: false, seen: new Set(), knocked: new Set(), ringR: 0 };
  function buildShow() {
    if (!show.slab) { show.slabQ = { seed: 991, type: 'blocky', ...SLAB }; show.slab = bergMesh(show.slabQ, 2, false); show.slab.name = 'north-ice-slab'; show.slab.visible = false; group.add(show.slab); return; }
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
      const m = new THREE.Mesh(r.value.geometry, S.mats().solid); m.name = `north-berg-${V.k}`; m.castShadow = true; m.receiveShadow = false; m.layers.enable(LAYER.reflect);   // (the water mirrors it, as it does the land)
      m.userData.triangles = r.value.tris; m.visible = false; group.add(m); V.near = m;
    } catch (e) { V.job = null; V.noNear = true; console.warn(`An iceberg's model could not be built (${e.message})`); }
  }
  function buildFar(V) { const m = bergMesh(V.q, 2, true); m.name = `north-berg-far-${V.k}`; m.castShadow = false; m.visible = false; m.layers.enable(LAYER.reflect); group.add(m); V.far = m; }
  function drop(V) { for (const m of [V.far, V.near]) if (m) { group && group.remove(m); m.geometry.dispose(); } V.far = V.near = null; V.job = null; }

  // ---- the pack ice (task 3.3): the floe field drawn in tiles, its drag on a boat, its floes solid for boats ----
  const PK = createPack(ice), KP = ice.pack;
  const pack = PK ? { plan: null, job: null, tiles: [], all: null, solid: null, push: null, pushed: new Set(), pushT: -1e9, inIce: false, toldT: -1e9, drag: 0, sway: 0 } : null;
  const ppace = { t: 0, ms: 4, due() { return performance.now() - this.t > this.ms || frameBudget.over(); }, resume() { this.t = performance.now(); } };
  if (pack && group) { pack.group = new THREE.Group(); pack.group.name = 'north-pack'; group.add(pack.group); }
  const GC = 32, gkey = (a, b) => a * 65536 + b;
  function gridOf(list, R) {
    const g = new Map();
    for (const f of list) for (let a = Math.floor((f.x - R(f)) / GC); a <= Math.floor((f.x + R(f)) / GC); a++) for (let b = Math.floor((f.z - R(f)) / GC); b <= Math.floor((f.z + R(f)) / GC); b++) { const k = gkey(a, b); let l = g.get(k); if (!l) g.set(k, (l = [])); l.push(f); }
    return g;
  }
  function near(g, x, z, r, fn) {
    const seen = new Set();
    for (let a = Math.floor((x - r) / GC); a <= Math.floor((x + r) / GC); a++) for (let b = Math.floor((z - r) / GC); b <= Math.floor((z + r) / GC); b++) { const l = g.get(gkey(a, b)); if (l) for (const f of l) if (!seen.has(f.i)) { seen.add(f.i); fn(f); } }
  }
  function setPlan(res) {
    pack.plan = res;
    const T = new Map(), tileOf = (s, u) => Math.floor((s - PK.sLo) / KP.tile) * 2 + (u < 0 ? 0 : 1);
    const tile = (s, u) => { const k = tileOf(s, u); let t = T.get(k); if (!t) T.set(k, (t = { k, floes: [], brash: [], x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, near: null, far: null, job: null, nearOn: false, d: 1e9 })); return t; };
    for (const f of res.floes) { const t = tile(f.s, f.u); t.floes.push(f); f.tile = t; t.x0 = Math.min(t.x0, f.x - f.rb); t.x1 = Math.max(t.x1, f.x + f.rb); t.z0 = Math.min(t.z0, f.z - f.rb); t.z1 = Math.max(t.z1, f.z + f.rb); }
    for (const q of res.brash) { const t = tile(q.s, q.u); t.brash.push(q); t.x0 = Math.min(t.x0, q.x - 1); t.x1 = Math.max(t.x1, q.x + 1); t.z0 = Math.min(t.z0, q.z - 1); t.z1 = Math.max(t.z1, q.z + 1); }
    pack.tiles = [...T.values()].sort((a, b) => a.k - b.k);
    for (const t of pack.tiles) { t.ox = (t.x0 + t.x1) / 2; t.oz = (t.z0 + t.z1) / 2; }
    pack.all = gridOf(res.floes, (f) => f.rb);
    pack.solid = gridOf(res.floes.filter((f) => f.r >= KP.floes.solid), (f) => f.rb);
    pack.push = new Float32Array(res.floes.length * 2); pack.look = new Float32Array(res.floes.length * 3); pack.near = new Map(); pack.given = new Set();
  }
  function stepPlan() {
    if (!pack.job) pack.job = PK.gen(ppace);
    ppace.resume();
    const r = pack.job.next();
    if (r.done) { pack.job = null; setPlan(r.value); }
  }
  const fill = (A, L, a, b) => { for (let i = a; i < b; i++) A[i] = L[i]; };
  /** A tile's model as a generator: near (every floe in full, the brash) or far (the pans' and medium floes' tops). */
  function* tileGen(t, nearM) {
    const P = [], C = [], ranges = new Int32Array(t.floes.length * 2).fill(-1);
    for (let i = 0; i < t.floes.length; i++) {
      const f = t.floes[i]; if (!nearM && f.kind === CAKE) continue;
      const v0 = P.length / 3, n = floeTris(f, nearM ? 2 : 0, P, C, t.ox, t.oz); ranges[i * 2] = v0; ranges[i * 2 + 1] = n;
      if (ppace.due()) { yield; ppace.resume(); }
    }
    if (nearM) for (let i = 0; i < t.brash.length; i++) { brashTris(t.brash[i], P, C, t.ox, t.oz); if ((i & 255) === 255 && ppace.due()) { yield; ppace.resume(); } }
    if (ppace.due()) { yield; ppace.resume(); }
    // (the arrays one by one, and the flat normals, three's own sum, in parts: together 10 to 17 ms for a near tile)
    const g = new THREE.BufferGeometry(), rest = function* () { yield; ppace.resume(); }, N = new Float32Array(P.length);
    const packed = function* (L) { const A = new Float32Array(L.length); for (let i = 0; i < L.length; i += 16384) { fill(A, L, i, Math.min(L.length, i + 16384)); if (ppace.due()) yield* rest(); } return A; };
    g.setAttribute('position', new THREE.BufferAttribute(yield* packed(P), 3)); yield* rest();
    g.setAttribute('color', new THREE.BufferAttribute(yield* packed(C), 3)); yield* rest();
    const a = g.attributes.position.array, base = a.slice();
    for (let i = 0; i < a.length; i += 9) {
      const cx = a[i + 6] - a[i + 3], cy = a[i + 7] - a[i + 4], cz = a[i + 8] - a[i + 5], ax = a[i] - a[i + 3], ay = a[i + 1] - a[i + 4], az = a[i + 2] - a[i + 5];
      const x = Math.fround(cy * az - cz * ay), y = Math.fround(cz * ax - cx * az), z = Math.fround(cx * ay - cy * ax), l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      N[i] = N[i + 3] = N[i + 6] = x * l; N[i + 1] = N[i + 4] = N[i + 7] = y * l; N[i + 2] = N[i + 5] = N[i + 8] = z * l;
      if (i % 36864 === 0 && ppace.due()) yield* rest();
    }
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); yield* rest(); g.computeBoundingSphere();
    return { g, ranges, base, tris: P.length / 9 };
  }
  function stepTile(t, nearM) {
    try {
      if (!t.job) t.job = { near: nearM, it: tileGen(t, nearM) };
      ppace.resume();
      const r = t.job.it.next(); if (!r.done) return;
      const isNear = t.job.near; t.job = null;
      const m = new THREE.Mesh(r.value.g, S.mats().solid); m.name = `north-pack-${isNear ? 'near' : 'far'}-${t.k}`; m.castShadow = false;
      m.userData.triangles = r.value.tris; m.userData.ranges = r.value.ranges; m.userData.base = r.value.base; m.visible = false;
      m.position.set(t.ox, 0, t.oz); pack.group.add(m);
      if (isNear) t.near = m; else t.far = m;
      for (const f of t.floes) if (pack.pushed.has(f.i) || pack.given.has(f.i)) writeFloe(f);   // a berg is pushing some of its floes now
    } catch (e) { t.job = null; t.broken = true; console.warn(`Part of the pack ice could not be built (${e.message})`); }
  }
  // Ice gives way to her (looks only, on this player's screen: where the floes are, what stops her and what a berg pushes stay a function of the
  // clock, the same for everybody). Small floes and cakes are shouldered aside and close in again behind her; a big one she leans on moves off a
  // hand's breadth or two and dips at the edge she touches.
  const GIVE = { reach: 6, most: 2.6, big: 0.5, out: 3.2, back: 0.12, dip: 0.09 };
  function giveWay(dt) {
    if (!pack.plan || !(dt > 0) || !boat || !boat.position || !boat.group) return;
    const L = pack.look, now = pack.near; now.clear();
    if (pack.drag > 0.005 && !boat.puppet || pack.given.size) {
      const T = boat.tune || {}, bow = Math.max(3, (T.bow || 4.5)), hw = Math.max(0.8, bow * 0.27), fx = Math.sin(boat.heading), fz = Math.cos(boat.heading), bx = boat.position.x - F.d.x * pack.sway, bz = boat.position.z - F.d.z * pack.sway;
      if (pack.drag > 0.005) near(pack.all, bx, bz, bow + GIVE.reach, (f) => {
        const x = f.x + pack.push[f.i * 2] - bx, z = f.z + pack.push[f.i * 2 + 1] - bz, a = x * fx + z * fz, b = x * fz - z * fx, c = Math.max(-bow, Math.min(bow, a)), w = hw * Math.sqrt(Math.max(0.1, 1 - 0.8 * (c / bow) * (c / bow))), solid = f.r >= KP.floes.solid;
        const da = a - c, d = Math.hypot(da, b), need = w + f.r * 0.95 + (solid ? 0.5 : 0.15); if (d >= need) return;
        const k = Math.min(solid ? GIVE.big / (1 + f.r * 0.05) : GIVE.most, need - d), sd = Math.abs(b) > 0.05 ? Math.sign(b) : f.i & 1 ? 1 : -1, ex = (da * fx + (b || sd * 0.1) * fz), ez = (da * fz - (b || sd * 0.1) * fx), el = Math.hypot(ex, ez) || 1;
        now.set(f.i, [ex / el * k, ez / el * k, -GIVE.dip * Math.min(1, k)]);
      });
    }
    for (const i of now.keys()) pack.given.add(i);
    for (const i of pack.given) {
      const q = now.get(i), e = 1 - Math.exp(-dt * (q ? GIVE.out : GIVE.back)); let m = 0;
      for (let k = 0; k < 3; k++) { const v = L[i * 3 + k], n = v + ((q ? q[k] : 0) - v) * (k === 2 && !q ? 1 - Math.exp(-dt * 1.5) : e); m = Math.max(m, Math.abs(n - v)); L[i * 3 + k] = n; }
      if (!q && Math.abs(L[i * 3]) + Math.abs(L[i * 3 + 1]) < 0.02) { L[i * 3] = L[i * 3 + 1] = L[i * 3 + 2] = 0; pack.given.delete(i); m = 1; }
      if (m > 0.0015) writeFloe(pack.plan.floes[i]);
    }
  }
  /** Write floe f's place (its berg push, and how it gives way to her) into its tile's models. */
  function writeFloe(f) {
    const t = f.tile, j = t.floes.indexOf(f), px = pack.push[f.i * 2] + pack.look[f.i * 3], pz = pack.push[f.i * 2 + 1] + pack.look[f.i * 3 + 1], py = pack.look[f.i * 3 + 2];
    for (const m of [t.near, t.far]) {
      if (!m) continue;
      const v0 = m.userData.ranges[j * 2], n = m.userData.ranges[j * 2 + 1]; if (v0 < 0) continue;
      const a = m.geometry.attributes.position, A = a.array, B = m.userData.base;
      for (let v = v0; v < v0 + n; v++) { A[v * 3] = B[v * 3] + px; A[v * 3 + 1] = B[v * 3 + 1] + py; A[v * 3 + 2] = B[v * 3 + 2] + pz; }
      a.addUpdateRange(v0 * 3, n * 3); a.needsUpdate = true;
    }
  }
  /** The bergs in the pack push the floes aside: each floe a berg overlaps is moved out to its edge (from the game clock alone). */
  function pushFloes(t) {
    if (!pack.plan) return;
    const now = new Set(), dx = F.d.x * pack.sway, dz = F.d.z * pack.sway, P = pack.push, next = new Map();
    for (const V of live.values()) {
      if (!V.w.alive || V.w.m < 0.05 || V.w.s < PK.sLo - 150) continue;
      const c = Math.cos(V.w.yaw), s = Math.sin(V.w.yaw);
      for (const Cc of V.q.circles) {
        const cx = V.w.x + c * Cc.x * V.w.m - dx, cz = V.w.z - s * Cc.x * V.w.m - dz, cr = Cc.r * V.w.m * 1.1;
        near(pack.all, cx, cz, cr + KP.floes.pans[1] * 1.6, (f) => {
          const ddx = f.x - cx, ddz = f.z - cz, d = Math.hypot(ddx, ddz) || 1e-3, need = cr + f.rb * 0.85 + 0.8;
          if (d >= need) return;
          const q = next.get(f.i) || [0, 0]; q[0] += ddx / d * (need - d); q[1] += ddz / d * (need - d); next.set(f.i, q); now.add(f.i);
        });
      }
    }
    const floes = pack.plan.floes;
    for (const i of new Set([...pack.pushed, ...now])) {
      const q = next.get(i) || [0, 0];
      if (P[i * 2] === q[0] && P[i * 2 + 1] === q[1]) continue;
      P[i * 2] = q[0]; P[i * 2 + 1] = q[1]; writeFloe(floes[i]);
    }
    pack.pushed = now;
  }
  const floeText = (h) => `You hit an ice floe at ${h.knots} ${h.knots === 1 ? 'knot' : 'knots'}. ${h.holes ? 'The ice scraped the hull and she is taking a little water.' : 'The ice scuffed the hull.'}`;
  /** The solid floes near (x, z) as damage.js obstacles: the circles that fill each (its middle, and its long corners); they sway with the tide. */
  function floeObstacles(p, reach = 60, out = []) {
    if (!pack || !pack.plan || !p) return out;
    const t = clockT(), sw = PK.sway(t), sv = PK.swayV(t), dx = F.d.x * sw, dz = F.d.z * sw;
    near(pack.solid, p.x - dx, p.z - dz, reach, (f) => {
      const x = f.x + pack.push[f.i * 2] + dx, z = f.z + pack.push[f.i * 2 + 1] + dz;
      if (Math.hypot(p.x - x, p.z - z) > reach + f.rb) return;
      const base = { id: `floe-${f.i}`, name: 'an ice floe', vx: F.d.x * sv, vz: F.d.z * sv, text: floeText };
      f.circles.forEach((c, k) => out.push({ ...base, x: x + c[0], z: z + c[1], r: c[2], part: k }));
    });
    return out;
  }
  function packUpdate(t, dt, cam, wt) {
    if (!pack) return;
    pack.sway = PK.sway(t);
    // the ice takes her way: a drag on the player's own boat where there is loose ice (exactly none outside the field)
    if (boat && boat.position && !boat.puppet) {
      const c = PK.dragAt(boat.position.x, boat.position.z, t); pack.drag = c;
      if (c > 0 && dt > 0 && Number.isFinite(boat.speed)) boat.speed *= Math.exp(-c * (KP.drag.k + KP.drag.kq * Math.abs(boat.speed)) * dt);
      const aboard = player && (player.mode === 'helm' || player.mode === 'crew');
      // told once on coming into the field from below it (not at the Ice Wall's foot, where the calvings keep the water open)
      if (c > 0.15 && !pack.inIce && aboard && t - pack.toldT > 600) {
        const fr = PK.frame(boat.position.x, boat.position.z, t);
        if (fr.s < PK.faceS(fr.u) - KP.face - 60) { pack.toldT = t; say('She is in the pack ice and goes slowly here. The open lead of dark water runs up to the Ice Wall.'); }
      }
      pack.inIce = c > 0.15 ? true : c < 0.02 ? false : pack.inIce;
    }
    if (!pack.group || hidden || !cam) return;
    const dx = F.d.x * pack.sway, dz = F.d.z * pack.sway, lx = cam.x - dx, lz = cam.z - dz;
    pack.group.position.set(dx, 0, dz);
    // building: the floes' plan, then the tiles (the nearest tile's full model first, else the far models), one job a frame
    let job = null;
    if (!pack.plan) { const m = F.at((PK.sLo + F.len) / 2, 0), d = Math.max(0, Math.hypot(lx - m.x, lz - m.z) - 1100); if (d < KP.drawR) job = { d, fn: () => stepPlan() }; }
    else {
      for (const T of pack.tiles) T.d = Math.hypot(Math.max(0, T.x0 - lx, lx - T.x1), Math.max(0, T.z0 - lz, lz - T.z1));
      const byD = [...pack.tiles].sort((a, b) => a.d - b.d);
      const nearT = byD.find((T) => !T.broken && !T.near && T.d < KP.nearIn && (T.job ? T.job.near : true));
      const busy = byD.find((T) => T.job);
      if (busy && !(nearT && nearT !== busy && !busy.job.near)) job = { d: busy.d, fn: () => stepTile(busy, busy.job.near) };
      else if (nearT) job = { d: nearT.d, fn: () => stepTile(nearT, true) };
      else { const T = byD.find((q) => !q.broken && !q.far && q.d < KP.drawR); if (T) job = { d: T.d, fn: () => stepTile(T, false) }; }
      // shown: near for the nearest tiles in reach, far beyond
      let nn = 0;
      for (const T of byD) {
        T.nearOn = !!T.near && nn < KP.nearMax && T.d < (T.nearOn ? KP.nearOut : KP.nearIn); if (T.nearOn) nn++;
        const obj = T.nearOn ? T.near : T.d < KP.drawR ? T.far : null;
        for (const m of [T.near, T.far]) if (m) m.visible = m === obj;
        if (obj) obj.position.y = ocean && ocean.heightAt ? SEA.y + (ocean.heightAt(T.ox + dx, T.oz + dz, wt) - SEA.y) * 0.6 : 0;
      }
      if (t - pack.pushT > 0.3 || t < pack.pushT) { pack.pushT = t; pushFloes(t); }
      giveWay(dt);
    }
    if (job) frameBudget.run('north-pack', 4, (ms) => { ppace.ms = Math.min(3, Math.max(1, ms)); job.fn(); }, { d: Math.max(0, job.d - 100) });
  }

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
      const sea = ocean && ocean.heightAt ? SEA.y + (ocean.heightAt(V.w.x, V.w.z, wt) - SEA.y) * 0.6 : 0;
      obj.position.set(V.w.x, sea + V.w.y, V.w.z); obj.rotation.set(0.012 * Math.sin(t * 0.31 + V.k), V.w.yaw, 0.012 * Math.sin(t * 0.27 + V.k * 1.7), 'YXZ');
      obj.scale.setScalar(V.w.m);
    }
    packUpdate(t, dt, cam, wt);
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
        const th = (Math.PI / 2) * f * f, push = slabOff(c.size) + 10 * f, sink = age > FALL ? -12 * sm(FALL, FALL + 30, age) : 0;
        m.visible = true; m.scale.setScalar(sc);
        m.position.set(fp.x + out.x * push, Math.max(-6, h * (1 - f * f) - 4 * f) + sink, fp.z + out.z * push);
        m.rotation.set(0, Math.atan2(out.x, out.z), 0, 'YXZ'); m.rotateX(th);
      }
      if (age > FALL - 0.4 && age < FALL + 8 && !splashOn) {   // the splash where it hit
        splashOn = true; const m = show.splash, f = age - FALL + 0.4, grow = sm(0, 1.4, f), fall = sm(2.5, 8, f);
        const so = slabOff(c.size) + 10 + SLAB.H * c.size / 12 * 0.6;   // (where the toppled slab's top comes down)
        m.visible = true; m.position.set(fp.x + out.x * so, -1.5 * fall, fp.z + out.z * so);
        m.scale.set(16 * grow * (1 + 0.4 * fall), 26 * grow * (1 - fall * 0.95) + 0.01, 16 * grow * (1 + 0.4 * fall));
      }
      if (age > FALL && R < W.reach && !ringOn && cam && dCam < 5000) {   // the wave: a ring of white water clipped to the water
        ringOn = true; show.ringR = R;
        // drawn as a raised, moving foam line: taller than the swell for its first few hundred metres, then fading (the knock
        // above keeps to W.amp and W.decay; this is only its look)
        const A = W.amp * Math.exp(-R / W.decay), p = ringPos(), half = 6 + R * 0.02, lift = 0.4 + 4.2 * Math.exp(-R / 380);
        let k = 0;
        // clipped to the fjord's water by its own frame: in the channel and in front of the Ice Wall's face (world.groundAt reads the
        // ice and the fallen blocks at the front as ground, which hid the wave there)
        const wet = (x, z) => { const fr = F.frame(x, z); return fr.t < 0.97 && fr.s < clk.face(fr.u) - 1; };
        const put = (x, z, l) => { const y = !wet(x, z) ? -40 : (ocean && ocean.heightAt ? ocean.heightAt(x, z, wt) : 0) + l; p.setXYZ(k++, x, y, z); };
        for (let i = 0; i < RING_N; i++) {
          const a0 = (i / RING_N) * TAU, a1 = ((i + 1) / RING_N) * TAU, s0 = Math.sin(a0), c0 = Math.cos(a0), s1 = Math.sin(a1), c1 = Math.cos(a1);
          for (let j = 0; j < RING_P.length - 1; j++) {
            const P0 = RING_P[j], P1 = RING_P[j + 1], r0 = R + P0[0] * half, r1 = R + P1[0] * half, l0 = P0[1] * lift, l1 = P1[1] * lift;
            const v = [[fp.x + s0 * r0, fp.z + c0 * r0, l0], [fp.x + s0 * r1, fp.z + c0 * r1, l1], [fp.x + s1 * r0, fp.z + c1 * r0, l0], [fp.x + s1 * r1, fp.z + c1 * r1, l1]];
            for (const q of [0, 1, 2, 2, 1, 3]) put(v[q][0], v[q][1], v[q][2]);
          }
        }
        p.needsUpdate = true; show.ring.visible = A > 0.05;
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
    return floeObstacles(near, Math.min(reach, 60), out);   // the pack's solid floes (task 3.3)
  }
  let removeObstacles = null;
  // Solid for a swimmer too: player.js hands over the swimmer's place; she is eased out of the ice at the waterline (and may dive under a floe).
  const swimIce = (p, r) => {
    if (hidden || disposed || p.y < -7) return false;
    let met = false;
    for (const o of obstacles(p, 12)) {
      const floe = o.id[0] === 'f', dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), pen = o.r + r - d;
      if (!(pen > 1e-6) || p.y < (floe ? -1.3 : -Math.min(7, o.r * 0.6))) continue;
      const k = Math.min(pen, 0.3) / (d || 1);   // (a berg may drift at 2.3 m/s against her 2: at 20 steps a second that is 0.22 m a step)
      p.x += (d ? dx : 1) * k; p.z += dz * k; met = true;
    }
    return met;
  };
  if (player) player.collideIce = swimIce;
  // and it stills the sea it lies in: the drawn sea and the one that is felt (wavefield.js)
  const field = ocean && ocean.field && PK && typeof ocean.field.setQuiet === 'function' ? ocean.field : null;
  if (field) { const m = F.at((PK.sLo + F.len) / 2, 0); field.setQuiet({ x: m.x, z: m.z, r: (F.len - PK.sLo) / 2 + 1400, at: PK.calmAt }); }
  if (boat) import('./damage.js').then((D) => { if (!disposed && D.addObstacleSource) removeObstacles = D.addObstacleSource(() => (hidden ? [] : obstacles())); }).catch((e) => console.warn(`The icebergs could not be made solid for boats (${e.message})`));

  function hide(on = true) { hidden = !!on; if (group) group.visible = !hidden; }
  function dispose() {
    if (disposed) return; disposed = true;
    if (removeObstacles) removeObstacles();
    if (player && player.collideIce === swimIce) player.collideIce = null;
    if (field) field.setQuiet(null);
    for (const V of live.values()) drop(V); live.clear();
    if (pack) for (const T of pack.tiles) for (const m of [T.near, T.far]) if (m) m.geometry.dispose();
    if (group) { for (const m of [show.slab, show.splash, show.ring]) if (m) m.geometry.dispose(); scene.remove(group); }   // (the materials are shore.js's, shared)
  }
  return {
    warm: () => clk.warm(clockT()),   // the bergs' schedules, one a call (regions/north/systems.js, as she sails in)
    update, hide, dispose, clock: clk, obstacles,
    at: (k, t, out) => clk.at(k, t, out), calvings: (t) => clk.calvingsAt(t), alive: (t) => clk.alive(t),
    get bergs() { return [...live.values()].map((V) => ({ k: V.k, x: V.w.x, z: V.w.z, m: V.w.m, s: V.w.s, grounded: V.w.grounded, near: V.nearOn, built: !!V.near, far: !!V.far, visible: !!((V.near && V.near.visible) || (V.far && V.far.visible)) })); },
    get show() { return { built: show.built, slab: !!(show.slab && show.slab.visible), splash: !!(show.splash && show.splash.visible), ring: !!(show.ring && show.ring.visible), ringR: show.ringR }; },
    get group() { return group; },
    /** The pack ice (task 3.3): its plan (createPack), the floes once thrown, the drag on her now, the tiles drawn. */
    get pack() {
      if (!pack) return null;
      return { plan: PK, floes: pack.plan ? pack.plan.floes : null, brash: pack.plan ? pack.plan.brash : null, drag: pack.drag, sway: pack.sway, pushed: pack.pushed.size, given: pack.given ? pack.given.size : 0, off: (i) => (pack.look ? Math.hypot(pack.look[i * 3], pack.look[i * 3 + 1]) : 0),
        push: pack.push, obstacles: (p, reach) => floeObstacles(p, reach, []), group: pack.group || null,
        tiles: pack.tiles.map((T) => ({ k: T.k, d: T.d, floes: T.floes.length, brash: T.brash.length, near: !!T.near, far: !!T.far, nearOn: T.nearOn, visible: !!((T.near && T.near.visible) || (T.far && T.far.visible)), tris: [T.near ? T.near.userData.triangles : 0, T.far ? T.far.userData.triangles : 0] })) };
    },
  };
}

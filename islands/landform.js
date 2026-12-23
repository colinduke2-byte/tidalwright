// Tidewright islands, Phase 8 land rework (agent landforms): pure helpers that give an island's shape more character
// without moving anything other modules have placed on it. No three.js here except the paint layer's colours.
//
//   keepWeight(list, x, z)        0 inside a kept circle (a dive mark, a carving, a nest, a town ...), 1 well clear of it
//   lobes(defs)                   (th) -> metres added to a radial coast: headlands (+) and coves or bays (-)
//   makeChannel(def, H0)          a stream bed or a dry valley cut into the ground: { carve(x, z, h), near(x, z), ... }
//   bench(def)                    a wave-cut rock platform at the foot of a rocky coast (rock pools stand on it)
//   strata(opts)                  paint layer: rock layers in steep faces, damp soil and gravel along channels
//
// Every number an island uses lives in the LAND table of that island's own file or in streams.js; the tables here are the
// places that must not move (KEEP), checked against the modules that own them by tests/land/landforms-node.mjs.
import { N, fbm, sm, mix, clamp, angDiff, segDist } from './common.js';

// ---------------------------------------------------------------------------------------------------------------------
// Places other modules fixed on the ground at set coordinates. The landform changes fade out inside r + 25 m of each, so
// the ground under them is what it was. (x, z): world metres; r: m; what: whose place it is.
// ---------------------------------------------------------------------------------------------------------------------
export const KEEP = {
  volcano: [
    { x: -2741.5, z: 1809.7, r: 30, what: 'cliffdive.js Black Step deck and its landing pool' },
    { x: -2872, z: 1667, r: 34, what: 'nestclimb.js egret nest, view, foot and feather' },
    { x: -2910.2, z: 1703.2, r: 12, what: 'nestclimb.js egret foot' },
    { x: -2546, z: 1693, r: 18, what: 'carvings.js Emberpeak star stone' },
    { x: -2930, z: 1680, r: 24, what: 'outposts.js Cinder shelter' },
    { x: -2917.3, z: 1414.6, r: 40, what: 'seacaves.js Black seam: the mouth, the passage and the daylight pool' },
    { x: -2658.0, z: 1245.4, r: 30, what: 'volcano.js lava arch (south)' },
    { x: -2542.0, z: 1696.3, r: 30, what: 'volcano.js lava arch (north-east)' },
    { x: -2521.0, z: 1433.2, r: 20, what: 'emberpeak.js foot of the trail' },
    { x: -2515.7, z: 1501.3, r: 12, what: 'emberpeak.js hot spring, lowest pool' },
    { x: -2528.4, z: 1533.9, r: 12, what: 'emberpeak.js hot spring, middle pool' },
    { x: -2593.0, z: 1523.9, r: 12, what: 'emberpeak.js hot spring, top pool' },
    { x: -2571.2, z: 1539.1, r: 14, what: 'emberpeak.js rope bridge' },
    { x: -2814.1, z: 1360.8, r: 20, what: 'volcano.js the mouth of the parasitic cone and the steam vent' },
    { x: -2700, z: 1500, r: 50, what: 'emberpeak.js crater and its lake' },
  ],
  whalebone: [
    { x: 997.6, z: 5810.6, r: 34, what: 'cliffdive.js Long Face deck and its landing pool' },
    { x: 1012, z: 5767, r: 30, what: 'nestclimb.js red-billed tropicbird nest, overlook, foot and feather' },
    { x: 443, z: 5786, r: 30, what: 'outposts.js Lee berth (searched on the ground at start: it must find the same place)' },
    { x: 540.7, z: 5890.9, r: 34, what: 'seacaves.js Deep sill: the mouth, the sill and the outer rocks' },
    { x: 714.1, z: 5405.4, r: 40, what: 'whalebone.js whale skeleton on the north beach' },
    { x: 566.8, z: 5407.4, r: 50, what: 'whalebone.js the broken old jetty and its 44 m into the bay' },
  ],
  cliffs: [
    { x: -1564.4, z: -3710.5, r: 30, what: 'cliffdive.js Chalk Lip' },
    { x: -1505, z: -3700, r: 50, what: 'nestclimb.js tropicbird nest, ledge, foot and feather' },
    { x: -1550, z: -3048, r: 18, what: 'carvings.js Gullhaven star stone' },
    { x: -1500, z: -3100, r: 95, what: 'town.js Gullhaven: the street, the buildings round the head of the inlet' },
    { x: -1543, z: -3056.5, r: 40, what: 'town.js Gullhaven quay (29 m east into the harbour)' },
    { x: -1488.4, z: -3141.9, r: 24, what: 'town.js Gullhaven slip' },
    { x: -1523.2, z: -3141.6, r: 60, what: 'gullhaven.js the harbour inlet' },
    { x: -1567, z: -3231, r: 70, what: 'the combe behind the town (room for the second street)' },
    { x: -2045.9, z: -3303.3, r: 45, what: 'seacaves.js White arch: the mouth, the passage and the chamber' },
    { x: -1228.1, z: -3633.3, r: 40, what: 'gullhaven.js Gannet Arch' },
    { x: -2077.5, z: -3120.8, r: 40, what: 'gullhaven.js the Keyhole' },
    { x: -1845.0, z: -3690.9, r: 30, what: 'gullhaven.js tide-gate cave' },
    { x: -1202, z: -3310, r: 20, what: 'gullhaven.js the lookout' },
    { x: -1412.1, z: -3142.8, r: 12, what: 'gullhaven.js lookout trail' },
    { x: -1386.7, z: -3169.4, r: 12, what: 'gullhaven.js lookout trail' },
    { x: -1382.5, z: -3216.6, r: 12, what: 'gullhaven.js lookout trail' },
    { x: -1348.9, z: -3250.9, r: 12, what: 'gullhaven.js lookout trail' },
    { x: -1315.0, z: -3284.8, r: 12, what: 'gullhaven.js lookout trail' },
    { x: -1275.9, z: -3311.9, r: 12, what: 'gullhaven.js lookout trail' },
    { x: -1233.6, z: -3327.8, r: 12, what: 'gullhaven.js lookout trail' },
  ],
  atoll: [
    { x: 1826.7, z: -1087.6, r: 45, what: 'atoll.js Palm Ring dock (to be lengthened about 20 m into the lagoon)' },
    { x: 2131.2, z: -1118.5, r: 45, what: 'seacaves.js Shell passage, through the ring into the Pale basin' },
  ],
  cays: [
    { x: 4310.4, z: -299.9, r: 30, what: 'lighthouse.js the tower and the keeper\'s cottage' },
    { x: 4280.4, z: -276.4, r: 45, what: 'lighthouse.js the keeper\'s jetty (29 m, to be lengthened across the bar)' },
  ],
  kelprock: [
    { x: -4339.3, z: -1945.4, r: 26, what: 'cliffdive.js Lee Shelf' },
    { x: -4358, z: -1893, r: 22, what: 'nestclimb.js brown booby nest, slit, foot and feather' },
    { x: -4365, z: -1868, r: 16, what: 'outposts.js Kelp steps' },
  ],
};
export const KEEP_FADE = 25;
/** Switch for the tests (tests/land/landforms-node.mjs): off, the islands are drawn as before Phase 8. Read when shape() runs. */
export const LANDFORMS = { on: true };

/** 0 inside any kept circle, rising to 1 by r + fade beyond it. */
export function keepWeight(list, x, z, fade = KEEP_FADE) {
  let w = 1;
  for (let i = 0; i < list.length; i++) {
    const k = list[i], dx = x - k.x, dz = z - k.z, R = k.r + fade;
    if (dx > R || dx < -R || dz > R || dz < -R) continue;
    const d = Math.sqrt(dx * dx + dz * dz); if (d < R) w = Math.min(w, sm(k.r, R, d));
  }
  return w;
}

// ---------------------------------------------------------------------------------------------------------------------
// Worked land: 1 on open ground, 0 on a farm's plots, buildings, yards and paths (farmland.js plan data) and within `pad` m of
// them, rising to 1 over the next `fade` m. `more` ({ x, z, r }) and `lines` ({ pts, r }) are further
// places to keep. New relief is laid only where it is 1, so walls, crops, yards and ways keep their ground.
// Kept as a grid of 6 m, each corner worked out the first time a height near it is asked for.
// ---------------------------------------------------------------------------------------------------------------------
export function openLand(I, plan, { pad = 3, fade = 22, cell = 6, more = [], lines = [] } = {}) {
  const ext = I.r * 1.15, n = Math.ceil(2 * ext / cell) + 2, x0 = I.x - ext, z0 = I.z - ext, G = new Float32Array(n * n).fill(-1), far = pad + fade, L = [], out = [0, 0];
  const add = (pts, closed, r) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, z] of pts) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); } L.push({ pts, closed, r, a: a - far - r, b: b - far - r, c: c + far + r, d: d + far + r }); };
  for (const f of plan.fields || []) add(f.pts, true, 0);
  for (const p of plan.paths || []) add(p.pts, false, 2);
  for (const b of plan.buildings || []) add([[b.x, b.z]], false, 7);
  for (const y of plan.yards || []) add([[y.x, y.z]], false, y.r);
  for (const m of more) add([[m.x, m.z]], false, m.r);
  for (const l of lines) add(l.pts, false, l.r);
  function at(x, z) {
    let e = far;
    for (const q of L) {
      if (x < q.a || x > q.c || z < q.b || z > q.d) continue;
      const P = q.pts, m = P.length; let inside = false, d = m === 1 ? Math.hypot(x - P[0][0], z - P[0][1]) : 1e9;
      for (let i = q.closed ? 0 : 1, j = q.closed ? m - 1 : 0; i < m; j = i++) {
        const A = P[j], B = P[i]; d = Math.min(d, segDist(x, z, A[0], A[1], B[0], B[1], out));
        if (q.closed && (A[1] > z) !== (B[1] > z) && x < (B[0] - A[0]) * (z - A[1]) / (B[1] - A[1]) + A[0]) inside = !inside;
      }
      e = Math.min(e, inside ? 0 : d - q.r); if (e <= pad) return 0;
    }
    return sm(pad, far, e);
  }
  const get = (i, j) => { const k = j * n + i, v = G[k]; if (v >= 0) return v; G[k] = at(x0 + i * cell, z0 + j * cell); return G[k]; };   // (read back, so the first answer is the same number as every later one)
  return (x, z) => {
    const fx = (x - x0) / cell, fz = (z - z0) / cell, i = Math.floor(fx), j = Math.floor(fz); if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return 1;
    const u = fx - i, v = fz - j, a = get(i, j), b = get(i + 1, j), c = get(i, j + 1), d = get(i + 1, j + 1);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  };
}
/**
 * Worn slopes: 0 on a spur's crest to 1 in the line of a gully, for ground that drains outward from (cx, cz). The gullies run down hill,
 * wander, and small ones join them; lines are narrow and the spurs between broad, as rain cuts them. F: about how many round the island.
 */
export function worn(dx, dz, d, F, seed = 0) {
  const c = dz / d, s = dx / d, wa = 0.55 * N(dx * 0.007 + seed, dz * 0.007 - 4), wb = 0.55 * N(dx * 0.007 - 9, dz * 0.007 + seed), f = F * 0.24;
  const a = Math.abs(N(c * f + wa + seed, s * f + wb - 3)), b = Math.abs(N(c * f * 2.3 + wb * 1.6 - 7, s * f * 2.3 + wa * 1.6 + seed + d * 0.0025));
  const u = Math.max(0, 1 - a * 3.1), v = Math.max(0, 1 - b * 3.4);
  return Math.min(1, u * Math.sqrt(u) + 0.42 * v * (0.35 + 0.65 * u));
}

// ---------------------------------------------------------------------------------------------------------------------
// Coast lobes: Gaussian bumps in bearing. defs: [{ th, w (rad), dr (m, + headland, - cove), sharp (0..1: a narrower tip) }]
// Returns (c, s) -> metres, where (c, s) = (cos, sin) of the bearing (dz / d, dx / d): no trigonometry per lookup
// (1 - cos of the angle from the lobe is half its square, near the lobe).
// ---------------------------------------------------------------------------------------------------------------------
export function lobes(defs) {
  const L = defs.map((d) => ({ c: Math.cos(d.th), s: Math.sin(d.th), k: 1 / (d.w * d.w), cut: Math.cos(Math.min(Math.PI, 3.5 * d.w)), dr: d.dr, sharp: d.sharp || 0 }));
  return (c, s) => {
    let r = 0;
    for (let i = 0; i < L.length; i++) {
      const D = L[i], dot = c * D.c + s * D.s; if (dot < D.cut) continue;
      const g = Math.exp(-(1 - dot) * D.k);
      r += D.dr * (D.sharp ? mix(g, g * g * g, D.sharp) : g);
    }
    return r;
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Channels: a stream bed or a dry valley.
// def: {
//   pts: [[x, z], ...]  control points from the source down to the mouth (world m); smoothed and resampled every `ds` m
//   w: [w0, w1]         bed half-width at the source and the mouth (m)
//   wall: [a0, a1]      the slope of the valley sides (rise over run) at the source and the mouth; steep is a ravine
//   inc: [i0, i1]       how far the bed lies below the ground at the source and from a third of the way down (m)
//   grade               the least fall of the bed per metre (water always runs downhill)
//   falls: [{ at, drop }]        at: 0..1 along the channel; the bed steps down `drop` metres there (a waterfall)
//   pools: [{ at, r, depth }]    a basin of radius r, `depth` below its water, the bed held level across it
//   water: m            water depth over the bed (0: a dry valley)
//   rough               noise on the valley sides (m)
// }
// H0 is the ground before the cut. The channel works out its bed once, from H0 along its line.
// ---------------------------------------------------------------------------------------------------------------------
function chaikin(pts, n) {
  let p = pts;
  for (let it = 0; it < n; it++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1]; q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    q.push(p[p.length - 1]); p = q;
  }
  return p;
}
function resampleXZ(pts, ds) {
  const out = [[pts[0][0], pts[0][1]]]; let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    let ax = pts[i - 1][0], az = pts[i - 1][1]; const bx = pts[i][0], bz = pts[i][1];
    let seg = Math.hypot(bx - ax, bz - az);
    while (carry + seg >= ds) { const t = (ds - carry) / seg; ax += (bx - ax) * t; az += (bz - az) * t; seg = Math.hypot(bx - ax, bz - az); carry = 0; out.push([ax, az]); }
    carry += seg;
  }
  const L = pts[pts.length - 1]; if (carry > ds * 0.3) out.push([L[0], L[1]]);
  return out;
}

export function makeChannel(def, H0) {
  const ds = def.ds ?? 2, P = resampleXZ(chaikin(def.pts, 3), ds), n = P.length;
  const s = new Float32Array(n);
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  const L = s[n - 1], f = (i) => s[i] / L;
  const w0 = def.w?.[0] ?? 1.5, w1 = def.w?.[1] ?? w0, a0 = def.wall?.[0] ?? 0.6, a1 = def.wall?.[1] ?? a0;
  const i0 = def.inc?.[0] ?? 0.4, i1 = def.inc?.[1] ?? 2, grade = def.grade ?? 0.012, water = def.water ?? 0, rough = def.rough ?? 0.6;
  const falls = (def.falls || []).map((F) => ({ ...F, s: F.at * L })), pools = (def.pools || []).map((Q) => ({ ...Q, s: Q.at * L }));
  // the bed: the ground less the incision, never rising downstream, stepping down at each fall, level across each pool
  const g = new Float32Array(n), bed = new Float32Array(n), W = new Float32Array(n), A = new Float32Array(n);
  for (let i = 0; i < n; i++) { W[i] = mix(w0, w1, f(i)); A[i] = mix(a0, a1, f(i)); }
  // g: the lowest of the ground on the line and at both edges of the bed, so on a slope that runs across the stream the bed
  // is cut below the lower bank as well and the water never stands above it
  for (let i = 0; i < n; i++) {
    const j0 = Math.max(0, i - 1), j1 = Math.min(n - 1, i + 1), dx = P[j1][0] - P[j0][0], dz = P[j1][1] - P[j0][1], l = Math.hypot(dx, dz) || 1;
    const px = -dz / l * W[i] * 1.1, pz = dx / l * W[i] * 1.1, x = P[i][0], z = P[i][1];
    g[i] = Math.min(H0(x, z), H0(x + px, z + pz), H0(x - px, z - pz));
  }
  let cur = Infinity;
  for (let i = 0; i < n; i++) {
    const inc = mix(i0, i1, sm(0, 0.33, f(i)));
    let want = g[i] - inc;
    for (const F of falls) if (s[i] >= F.s && (i === 0 || s[i - 1] < F.s)) cur -= F.drop;
    let inPool = null; for (const Q of pools) if (Math.abs(s[i] - Q.s) <= Q.r) inPool = Q;
    if (inPool && i > 0 && s[i - 1] >= inPool.s - inPool.r) want = cur;                // level across the pool
    cur = i === 0 ? want : Math.min(cur - grade * (s[i] - s[i - 1]), want);
    bed[i] = cur;
  }
  for (const Q of pools) { let lo = 0; while (lo < n - 1 && s[lo] < Q.s) lo++; Q.i = lo; Q.x = P[lo][0]; Q.z = P[lo][1]; Q.level = bed[lo] + water; }
  for (const F of falls) {
    let k = 0; while (k < n - 1 && s[k + 1] < F.s) k++;
    F.i = k; F.x = P[k][0]; F.z = P[k][1]; F.top = bed[k] + water; F.foot = bed[Math.min(n - 1, k + 1)] + water;
    const dx = P[Math.min(n - 1, k + 1)][0] - P[k][0], dz = P[Math.min(n - 1, k + 1)][1] - P[k][1], l = Math.hypot(dx, dz) || 1; F.dx = dx / l; F.dz = dz / l;
  }
  // bounding box and a coarse segment list for the lookups (every second sample)
  // RV: how far out the valley reaches from the line (its cut fades to nothing there, so a stream crossing a slope does not
  // leave a wall where the lookups stop): the valley sides would meet level ground about here, plus room to fade
  const RV = new Float32Array(n);
  for (let i = 0; i < n; i++) RV[i] = Math.min(def.maxReach ?? 46, W[i] + 4 + 1.6 * Math.max(0, g[i] - bed[i] + 2) / Math.max(0.15, A[i]));
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, reach = 0;
  for (let i = 0; i < n; i++) {
    const r = RV[i];
    reach = Math.max(reach, r);
    x0 = Math.min(x0, P[i][0] - r); x1 = Math.max(x1, P[i][0] + r); z0 = Math.min(z0, P[i][1] - r); z1 = Math.max(z1, P[i][1] + r);
  }
  for (const Q of pools) { const R = Q.r * 2.3; x0 = Math.min(x0, Q.x - R); x1 = Math.max(x1, Q.x + R); z0 = Math.min(z0, Q.z - R); z1 = Math.max(z1, Q.z + R); }
  const segs = []; for (let i = 0; i < n - 1; i += 2) segs.push(i); if (segs[segs.length - 1] !== n - 1) segs.push(n - 1);
  const SX = new Float32Array(segs.length), SZ = new Float32Array(segs.length), SS = new Float32Array(segs.length);
  segs.forEach((i, k) => { SX[k] = P[i][0]; SZ[k] = P[i][1]; SS[k] = s[i]; });
  // segment boxes (for skipping far segments cheaply)
  const SR = new Float32Array(segs.length);
  for (let k = 0; k < segs.length - 1; k++) { let r = 0; for (let i = segs[k]; i <= segs[k + 1]; i++) r = Math.max(r, RV[i]); SR[k] = r; }
  // a grid of 16 m cells over the box, each listing the segments whose reach overlaps it (a lookup visits a handful)
  const GC = 16, gnx = Math.max(1, Math.ceil((x1 - x0) / GC)), gnz = Math.max(1, Math.ceil((z1 - z0) / GC)), cellL = Array.from({ length: gnx * gnz }, () => []);
  for (let k = 0; k < SX.length - 1; k++) {
    const r = SR[k], ci0 = Math.max(0, Math.floor((Math.min(SX[k], SX[k + 1]) - r - x0) / GC)), ci1 = Math.min(gnx - 1, Math.floor((Math.max(SX[k], SX[k + 1]) + r - x0) / GC));
    const cj0 = Math.max(0, Math.floor((Math.min(SZ[k], SZ[k + 1]) - r - z0) / GC)), cj1 = Math.min(gnz - 1, Math.floor((Math.max(SZ[k], SZ[k + 1]) + r - z0) / GC));
    for (let j = cj0; j <= cj1; j++) for (let i = ci0; i <= ci1; i++) cellL[j * gnx + i].push(k);
  }
  const CELL = cellL.map((l) => Int32Array.from(l));
  const out = { d: Infinity, s: 0, i: 0 };
  /** Distance to the channel line and the arc length there: out { d, s, i } (i: the sample just before). Infinity beyond its reach. */
  function near(x, z, o = out) {
    o.d = Infinity; o.s = 0; o.i = 0;
    if (x < x0 || x > x1 || z < z0 || z > z1) return o;
    const L = CELL[Math.min(gnz - 1, Math.floor((z - z0) / GC)) * gnx + Math.min(gnx - 1, Math.floor((x - x0) / GC))];
    for (let m = 0; m < L.length; m++) {
      const k = L[m], ax = SX[k], az = SZ[k], bx = SX[k + 1], bz = SZ[k + 1], r = SR[k];
      if ((x < ax - r && x < bx - r) || (x > ax + r && x > bx + r) || (z < az - r && z < bz - r) || (z > az + r && z > bz + r)) continue;
      const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez, t = l2 > 0 ? clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1) : 0;
      const qx = ax + ex * t - x, qz = az + ez * t - z, d = Math.sqrt(qx * qx + qz * qz);
      if (d < o.d) { o.d = d; o.s = mix(SS[k], SS[k + 1], t); }
    }
    if (o.d < Infinity) { let i = Math.min(n - 2, Math.max(0, Math.floor(o.s / ds))); while (i > 0 && s[i] > o.s) i--; while (i < n - 2 && s[i + 1] < o.s) i++; o.i = i; }
    return o;
  }
  const at = (arr, i, sv) => { const t = clamp((sv - s[i]) / Math.max(1e-6, s[i + 1] - s[i]), 0, 1); return arr[i] + (arr[i + 1] - arr[i]) * t; };
  const _q = { d: 0, s: 0, i: 0 };
  /** The ground with the channel cut into it (h: the ground before). Every cut fades to nothing at its edge (no seams). */
  function carve(x, z, h) {
    if (x < x0 || x > x1 || z < z0 || z > z1) return h;
    let cut = 0;
    const q = near(x, z, _q);
    if (q.d < Infinity) {
      const i = q.i, b = at(bed, i, q.s), w = at(W, i, q.s), a = at(A, i, q.s), rv = at(RV, i, q.s), d = q.d;
      if (d < rv) {
        // the bed: nearly flat, a short steep bank, then the valley side (a little rough so it is not a perfect V)
        const side = Math.max(0, d - w), nz = rough * N(x * 0.11 + 3.3, z * 0.11 - 1.7) * sm(0, 4, side);
        let c = b + 0.55 * sm(w * 0.6, w, d) + a * side + nz;
        // the step at a fall: a steep face, not a slope 2 m long
        for (const F of falls) { const e = q.s - F.s; if (e > -2.5 && e < 0 && d < w + 6) c = Math.max(c, Math.min(h, F.top - water + 0.55 * sm(w * 0.6, w, d) + a * side + 0.4 * sm(-2.5, -0.8, e))); }
        if (c < h) cut = (h - c) * sm(rv, Math.max(w + 1, rv * 0.55), d) * sm(-5, -0.5, at(g, i, q.s));   // no trench out across the sea floor
      }
    }
    for (const Q of pools) { // the basin: deepest in the middle, a rim at the water's edge
      const ex = x - Q.x, ez = z - Q.z, e2 = ex * ex + ez * ez, R = Q.r * 2.3; if (e2 > R * R) continue;
      const e = Math.sqrt(e2), floor = Math.min(Q.level - 0.12, Q.level - Q.depth * (1 - sm(0, Q.r, e) ** 2));
      const rim = Q.level + 0.3 * sm(Q.r * 0.92, Q.r * 1.1, e) + 0.7 * Math.max(0, e - Q.r * 1.1);
      let c = e < Q.r ? floor : rim;
      if (e >= Q.r && q.d < Infinity) c = Math.max(c, at(bed, q.i, q.s) + water + 0.35 * sm(at(W, q.i, q.s) * 0.5, at(W, q.i, q.s), q.d));   // never below the banks of the stream in and out
      if (c < h) cut = Math.max(cut, (h - c) * (e < Q.r ? 1 : sm(R, Q.r * 1.3, e)));
    }
    let v = h - cut;
    for (const Q of pools) { // a rock lip round each pool where the ground falls away below its water; the outflow cuts through it
      const ex = x - Q.x, ez = z - Q.z, e2 = ex * ex + ez * ez, R = Q.r * 1.8; if (e2 > R * R || e2 < Q.r * Q.r) continue;
      const e = Math.sqrt(e2), lip = Q.level + 0.3 + 0.12 * N(x * 0.7, z * 0.7);
      if (v >= lip) continue;
      let gap = 0; if (q.d < Infinity && q.s > Q.s) { const w = at(W, q.i, q.s); gap = sm(w + 1.2, w * 0.6, q.d); }
      v = mix(v, lip, sm(Q.r * 1.8, Q.r * 1.25, e) * (1 - gap));
    }
    return v;
  }
  /** Water surface over the bed at arc length sv (m above the sea), or -Infinity where there is none. */
  const waterAt = (i, sv) => (water > 0 ? at(bed, i, sv) + water : -Infinity);
  return { P, s, L, n, bed, ground: g, W, A, RV, falls, pools, water, near, carve, waterAt, box: [x0, z0, x1, z1], reach };
}

// ---------------------------------------------------------------------------------------------------------------------
// A wave-cut platform: the rock between `lo` and `hi` metres flattened to `level` in a sector of a radial island.
// def: { th, w (rad), level, lo, hi } ; returns (x, z, h, th) -> h
// ---------------------------------------------------------------------------------------------------------------------
export function bench(defs) {
  return (x, z, h, th) => {
    if (h < -3.2 || h > 3.6) return h;
    let k = 0;
    for (const B of defs) { const a = Math.abs(angDiff(th, B.th)); if (a < B.w * 1.6) k = Math.max(k, sm(B.w * 1.6, B.w, a)); }
    if (k <= 0) return h;
    const band = sm(-3.2, -1.2, h) * sm(3.6, 2.0, h), lv = 0.42 + 0.18 * N(x * 0.13 + 1, z * 0.13 - 4) + 0.1 * N(x * 0.6, z * 0.6);
    return mix(h, lv, k * band);
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Paint: rock layers (strata) in steep faces, and the damp ground along channels. opts: {
//   bands: [colour, ...]    three.js Colors, repeated up the face; spacing (m), tilt (m of rise per 100 m along +x / +z)
//   face: [ny0, ny1]        the normal's y where layers start to show and where they are full
//   minH                    no layers below this height (the beach)
//   soil, gravel, damp: colours for along the channels; channels: [makeChannel results]
// }
// ---------------------------------------------------------------------------------------------------------------------
const _nq = { d: 0, s: 0, i: 0 };
export function strata(opts) {
  const bands = opts.bands || [], sp = opts.spacing ?? 3.2, tx = (opts.tilt?.[0] ?? 0) / 100, tz = (opts.tilt?.[1] ?? 0) / 100;
  const f0 = opts.face?.[0] ?? 0.8, f1 = opts.face?.[1] ?? 0.55, minH = opts.minH ?? 1.2, k = opts.k ?? 0.75;
  const chans = opts.channels || [];
  return (x, z, h, ny, out, keep = 1) => {
    if (bands.length && ny < f0 && h > minH) {
      const y = h + tx * x + tz * z + 1.4 * fbm(x * 0.02 + 7, z * 0.02 - 3, 2), u = y / sp, i = Math.floor(u), fr = u - i;
      const c = bands[((i % bands.length) + bands.length) % bands.length];
      const edge = sm(0.0, 0.12, fr) * sm(1.0, 0.88, fr);                               // a thin dark seam between layers
      out.lerp(c, sm(f0, f1, ny) * k * keep * sm(minH, minH + 1.5, h));
      out.multiplyScalar(1 - 0.18 * (1 - edge) * sm(f0, f1, ny) * keep);
    }
    for (let j = 0; j < chans.length; j++) {
      const C = chans[j]; const b = C.box; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
      const q = C.near(x, z, _nq); if (q.d === Infinity) continue;
      const w = C.W[q.i];
      if (C.water > 0 && opts.gravel) out.lerp(opts.gravel, sm(w * 1.25, w * 0.7, q.d) * 0.9);                  // the stony bed
      if (opts.damp) out.lerp(opts.damp, sm(w + 9, w + 1, q.d) * (C.water > 0 ? 0.55 : 0.35) * sm(0.45, 0.8, ny)); // damp soil and moss on the banks
      for (const Q of C.pools) { const e = Math.hypot(x - Q.x, z - Q.z); if (e < Q.r * 1.6 && opts.gravel) out.lerp(opts.gravel, sm(Q.r * 1.5, Q.r * 0.9, e) * 0.8); }
    }
    return out;
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// After the build: rocks that the reworked ground has buried (ground round the rock higher than its top) are taken away.
// The shore dressing (shore.js) places its rocks along the new coast, and a few land where a cove's side or a platform's edge
// is steeper than the old shore was; this runs on the near island's own scatter, after everything is placed.
// ---------------------------------------------------------------------------------------------------------------------
// tall: each rock's squash in shore.js (its height is about 1.3 times that per unit of scale, its base 0.3 under its origin); a rock
// goes when the ground at its footprint (ring: fractions of its radius) stands more than over times its height above its base
// (at least least m)
export const SETTLE = { keys: ['rockA', 'rockB', 'rockC', 'slab'], tall: { rockA: 1, rockB: 0.8, rockC: 1.25, slab: 0.42 }, ring: [0, 0.5, 1.0], over: 2, least: 0.4 };
export function* settleRocks(K, keys = SETTLE.keys) {
  const sc = K.sc, H = K.H, gone = [];
  for (const key of keys) {
    const l = sc.items.get(key); if (!l) continue;
    let w = 0;
    for (let o = 0; o < l.length; o += 13) {
      const x = l[o], y = l[o + 1], z = l[o + 2], s = l[o + 4], r = s * Math.max(l[o + 5], l[o + 7]), hgt = s * l[o + 6] * (SETTLE.tall[key] ?? 1) * 1.3, top = y - 0.3 * hgt / 1.3 + Math.max(SETTLE.least, SETTLE.over * hgt);
      let buried = false; if (K.pace.due()) { yield; K.pace.resume(); }
      for (const k of SETTLE.ring) for (let a = 0; a < 8 && !buried; a++) if (H(x + Math.sin(a * 0.785) * r * k, z + Math.cos(a * 0.785) * r * k) > top) buried = true;
      if (buried) { gone.push(x, z); continue; }
      if (w !== o) for (let k = 0; k < 13; k++) l[w + k] = l[o + k];
      w += 13;
    }
    l.length = w; if (!w) sc.items.delete(key);
  }
  // and the rocks' footprints in the walk obstacles go with them
  if (gone.length && K.obstacles) for (let i = K.obstacles.length - 1; i >= 0; i--) {
    const ob = K.obstacles[i]; for (let j = 0; j < gone.length; j += 2) if (ob.x === gone[j] && ob.z === gone[j + 1]) { K.obstacles.splice(i, 1); break; }
  }
  return gone.length / 2;
}

// ---------------------------------------------------------------------------------------------------------------------
// Phase 9 (isles): props left standing in the air where another module cut the ground after the island placed them (a cliff-dive
// landing pool, a discovery's hole: terrain.js addGroundMod). The island places its props on its own height K.H; the world's
// ground (K.ctx.groundAt) is that height with the cuts made. Where the cut took more than `cut` m away and a prop's base now
// stands more than `over` m above the ground, the prop goes (and its walk obstacle with it). Run it just before finishIsland.
// ---------------------------------------------------------------------------------------------------------------------
export const OVERCUT = { cut: 0.8, over: 0.6 };
/** A generator, paced by K.pace: it asks the ground under every plant and stone of an island. */
export function* dropOverCuts(K) {
  const pace = K.pace || { due: () => false, resume() {} };
  const G = K.ctx && K.ctx.groundAt, H = K.H; if (typeof G !== 'function') return 0;
  const sc = K.sc, gone = [];
  for (const [key, l] of [...sc.items]) {
    let w = 0;
    for (let o = 0; o < l.length; o += 13) {
      if (o % 416 === 0 && pace.due()) { yield; pace.resume(); }
      const x = l[o], y = l[o + 1], z = l[o + 2], h = H(x, z), g = G(x, z);
      if (h != null && h - g > OVERCUT.cut && y - g > OVERCUT.over) { gone.push(x, z); continue; }
      if (w !== o) for (let k = 0; k < 13; k++) l[w + k] = l[o + k];
      w += 13;
    }
    l.length = w; if (!w) sc.items.delete(key);
  }
  if (gone.length && K.obstacles) for (let i = K.obstacles.length - 1; i >= 0; i--) {
    const ob = K.obstacles[i]; for (let j = 0; j < gone.length; j += 2) if (ob.x === gone[j] && ob.z === gone[j + 1]) { K.obstacles.splice(i, 1); break; }
  }
  return gone.length / 2;
}

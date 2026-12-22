// Tidewright: the footpaths, drawn by the ground itself.
//
// The trodden ways of the home islands (Driftwood Key's footpaths, the named trails) used to be a thin band of triangles laid 35 mm
// over the ground. The ground is drawn in triangles 1 m and more across, the band in others of its own, so the two cut through each
// other in a saw-tooth all along the path, and on the Key (world.js paints it, not a shape) the band ended in a hard edge. Here the
// terrain's own shader paints the way on the ground: nothing to cut through, a soft and uneven edge, no draw call.
//
// How: the ways of an island are kept as a small map of the distance to the nearest path edge (one byte a cell, cells of half a metre:
// Whalebone's 680 m trail is the largest, 0.7 MB), one island's at a time, the nearest. The shader reads it once a pixel and mixes in the way.
//   registerWays(id, { ways: [{ pts: [[x, z]], hw }], colours: [middle, side] }) -> disposer   (trails.js, as an island is built)
//   GROUND_WAYS.pick(x, z, free)   once a frame (terrain.js update): which island's map is up; builds it in short steps
//   GROUND_WAYS.place()            after a move of the origin (terrain.js shift): the map keeps its place in the sea
//   GROUND_WAYS.release()          the terrain is gone: the map is freed, the uniform goes back to its 1 x 1 stand-in
// GROUND_WAYS.on = false before the world is built: trails.js lays the old band again and the shader has none of this.
import * as THREE from 'three';
import { ORIGIN } from './origin.js';
import { frameBudget } from './lod.js';

/** Every number of the look and the map in one table. Distances in m; e is the distance outside the path's edge (inside: below 0). */
export const WAYS_LOOK = {
  cell: 0.5, maxN: 1024,         // the map: cell size, most cells a side (a big box gets coarser cells)
  lo: -1, hi: 2.4,                // the distances one byte holds (e)
  join: 0.6,                     // two ways that meet run into each other over this far (a trodden fork has no sharp inner corner)
  reach: 1200,                   // an island's map is up while the focus is this near its box
  soft: 0.14,                    // the edge fades over this far either side
  wander: [0.55, 0.3, 0.2], freq: [0.75, 2.9, 9.5],   // the edge wanders by up to half of these, in bumps of these many a metre
  fine: [0.04, 0.12],            // the finest of them only where a pixel covers less ground than this
  fringe: 0.7, worn: 0.3,        // how far out the grass is worn, and how much
  cover: 0.94,                   // how much of the ground's own colour the way hides
  far: [8, 30],                  // it fades out where one pixel covers this much ground lengthways
};
const f = (v) => { const s = String(+v); return /[.e]/.test(s) ? s : s + '.0'; };
const NONE = (() => { const t = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat); t.needsUpdate = true; return t; })();

const uniforms = {
  uTwWayTex: { value: NONE },
  uTwWayRect: { value: new THREE.Vector4(0, 0, 0, 0) },   // the map's corner (x, z) and 1 / its size; z = 0: no map
  uTwWayMid: { value: new THREE.Color() }, uTwWaySide: { value: new THREE.Color() },
};

const HEAD = `
uniform sampler2D uTwWayTex; uniform vec4 uTwWayRect; uniform vec3 uTwWayMid, uTwWaySide;`;
// The derivatives are taken under the test of a uniform only (the same for every pixel), so they are defined; everything that costs
// comes after the second test (twDx, twDy: the world position's, terrain.js). Noise is read from the map's own corner: small numbers, and the same marks after a move of the origin.
const FRAG = () => { const L = WAYS_LOOK; return `
        if (uTwWayRect.z > 0.0) {
          vec2 twYp = vTwWorld.xz - uTwWayRect.xy;
          float twYe = texture2D(uTwWayTex, twYp * uTwWayRect.zw).r * ${f(L.hi - L.lo)} + ${f(L.lo)};              // m outside the path's edge
          float twYw = abs(dFdx(twYe)) + abs(dFdy(twYe));
          if (twYe < ${f(L.fringe + 1.4)} && vTwWorld.y > -0.05) {
            float twYl = sqrt(max(dot(twDx.xz, twDx.xz), dot(twDy.xz, twDy.xz))); twYw = max(twYw, 0.12 * twYl);   // m of ground a pixel covers: lengthways, across the edge
            float twYa = twFsNoise(twYp * ${f(L.freq[0])}), twYb = twFsNoise(twYp * ${f(L.freq[1])} + 5.0), twYn = 1.0 - smoothstep(0.35, 1.2, twYw);
            float twYf = 1.0 - smoothstep(${f(L.fine[0])}, ${f(L.fine[1])}, twYl), twYc = twYf > 0.0 ? (twFsNoise(twYp * ${f(L.freq[2])}) - 0.5) * twYf : 0.0;
            float twYd = twYe + twYn * ((twYa - 0.5) * ${f(L.wander[0])} + (twYb - 0.5) * ${f(L.wander[1])}) + twYc * ${f(L.wander[2])}, twYs = ${f(L.soft)} + 0.5 * twYw;
            float twYk = (1.0 - smoothstep(-twYs, twYs, twYd)) * min(1.0, 1.7 / max(twYw, 0.01)) * (1.0 - smoothstep(${f(L.far[0])}, ${f(L.far[1])}, twYl));
            twYk *= smoothstep(-0.05, 0.15, vTwWorld.y); twWayK = twYk;
            // beside it the turf is worn thin and dry
            float twYg = smoothstep(0.0, 0.06, diffuseColor.g - diffuseColor.r) * (1.0 - smoothstep(0.0, ${f(L.fringe)}, twYd + twYn * (twYb - 0.5) * 0.4 + twYc * 0.9));
            vec3 twYt = vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))) * vec3(1.3, 1.1, 0.58) * 0.75 + uTwWaySide * 0.25;
            diffuseColor.rgb = mix(diffuseColor.rgb, twYt, twYg * twYn * ${f(L.worn)});
            // the way: palest where most feet go, a little darker to the sides, never one flat colour
            float twYm = clamp((1.0 - smoothstep(-0.6, 0.1, twYd)) * 0.8 + (twYa - 0.5) * 0.7 + (twYb - 0.5) * 0.35 + twYc * 0.35, 0.0, 1.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(uTwWaySide, uTwWayMid, twYm), twYk * ${f(L.cover)});
          }
        }`; };

// ---------- the map ----------
// (the inner loops are plain functions, which run several times faster than the same loops inside a generator)
/** Squared distances to one leg (a to q) of a way into D, for cells i0..i1, j0..j1. */
function legInto(D, nx, x0, z0, cell, ax, az, qx, qz, i0, i1, j0, j1) {
  const bx = qx - ax, bz = qz - az, l2 = bx * bx + bz * bz || 1;
  for (let j = j0; j <= j1; j++) {
    const pz = z0 + (j + 0.5) * cell - az;
    for (let i = i0, k = j * nx + i0; i <= i1; i++, k++) {
      const px = x0 + (i + 0.5) * cell - ax; let t = (px * bx + pz * bz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - bx * t, ez = pz - bz * t, d = ex * ex + ez * ez; if (d < D[k]) D[k] = d;
    }
  }
}
/** One way's squared distances D (rows j0..j1) into the island's E: the smaller, with a soft join where two are as near. */
function joinInto(E, D, nx, hw, i0, i1, j0, j1, hi, join) {
  for (let j = j0; j <= j1; j++) for (let i = i0, k = j * nx + i0; i <= i1; i++, k++) {
    if (D[k] >= 1e9) continue;
    const e = Math.sqrt(D[k]) - hw, o = E[k], h = join - Math.abs(e - o);
    E[k] = Math.min(e, o) - (h > 0 && o < hi && e < hi ? h * h / (4 * join) : 0);
  }
}
function toBytes(E, data, k0, k1, lo, q) { for (let k = k0; k < k1; k++) { const v = (E[k] - lo) * q; data[k] = v <= 0 ? 0 : v >= 255 ? 255 : v + 0.5; } }
/** The map of a set of ways, as a generator that yields between short steps. Returns { data, nx, nz, x0, z0, cell } (cell centres at
 *  x0 + (i + 0.5) cell); a byte v stands for lo + v / 255 (hi - lo) m outside the nearest edge. */
export function* bakeWays(ways, L = WAYS_LOOK) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, hw = 0;
  for (const w of ways) { hw = Math.max(hw, w.hw); for (const [x, z] of w.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } }
  const R = hw + L.hi + 1, cell = Math.max(L.cell, (Math.max(x1 - x0, z1 - z0) + 2 * R) / (L.maxN - 1));   // the rim holds the largest distance, so what lies outside reads as no way
  x0 -= R; z0 -= R;
  const nx = Math.ceil((x1 + R - x0) / cell), nz = Math.ceil((z1 + R - z0) / cell);
  const E = new Float32Array(nx * nz).fill(L.hi); yield;
  const D = new Float32Array(nx * nz), data = new Uint8Array(nx * nz); yield;
  const cx = (x) => Math.min(nx - 1, Math.max(0, Math.round((x - x0) / cell - 0.5))), cz = (z) => Math.min(nz - 1, Math.max(0, Math.round((z - z0) / cell - 0.5)));
  let n = 0;
  for (const w of ways) {
    const P = w.pts, r = w.hw + L.hi + cell;
    let a0 = Infinity, a1 = -1, b0 = Infinity, b1 = -1;
    for (const [x, z] of P) { a0 = Math.min(a0, cx(x - r)); a1 = Math.max(a1, cx(x + r)); b0 = Math.min(b0, cz(z - r)); b1 = Math.max(b1, cz(z + r)); }
    for (let j = b0; j <= b1; j++) D.fill(1e9, j * nx + a0, j * nx + a1 + 1);
    for (let s = 0; s < Math.max(1, P.length - 1); s++) {
      const [ax, az] = P[s], [qx, qz] = P[s + 1] || P[s];
      legInto(D, nx, x0, z0, cell, ax, az, qx, qz, cx(Math.min(ax, qx) - r), cx(Math.max(ax, qx) + r), cz(Math.min(az, qz) - r), cz(Math.max(az, qz) + r));
      if ((++n & 7) === 0) yield;
    }
    for (let j = b0; j <= b1; j += 32) { joinInto(E, D, nx, w.hw, a0, a1, j, Math.min(b1, j + 31), L.hi, L.join); if (j + 32 <= b1) yield; }
  }
  for (let j = 0; j < nz; j += 64) { yield; toBytes(E, data, j * nx, Math.min(nz, j + 64) * nx, L.lo, 255 / (L.hi - L.lo)); }
  return { data, nx, nz, x0, z0, cell };
}

// ---------- which island's map is up ----------
const REG = new Map();                 // island id -> { id, ways, mid, side, ox, oz, x0, x1, z0, z1 }
let live = null, job = null;           // live: { E, tex, M }, the map the shader reads; job: { E, gen }, the one being built
const stats = { bakes: 0, maxStepMs: 0, ms: 0, textures: 0 };

/** The trodden ways of an island (its own local metres, in the frame it is built in). Replaces what the island had. Returns a disposer. */
export function registerWays(id, { ways, colours }) {
  const E = { id, ways: ways.filter((w) => w.pts.length), mid: new THREE.Color(colours[0]), side: new THREE.Color(colours[1]), ox: ORIGIN.x, oz: ORIGIN.z, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const w of E.ways) for (const [x, z] of w.pts) { E.x0 = Math.min(E.x0, x); E.x1 = Math.max(E.x1, x); E.z0 = Math.min(E.z0, z); E.z1 = Math.max(E.z1, z); }
  if (!E.ways.length) return () => {};
  drop(REG.get(id)); REG.set(id, E);
  return () => drop(E);
}
function drop(E) {
  if (!E) return;
  if (REG.get(E.id) === E) REG.delete(E.id);
  if (job && job.E === E) job = null;
  if (live && live.E === E) release();
}
function release() {
  uniforms.uTwWayRect.value.set(0, 0, 0, 0); uniforms.uTwWayTex.value = NONE;   // never left on a freed map: the next draw would upload it again (see the veil in terrain.js)
  if (live) { live.tex.dispose(); live = null; stats.textures--; }
  job = null;
}
function place() {
  if (!live) return;
  const { E, M } = live;
  uniforms.uTwWayRect.value.set(M.x0 + E.ox - ORIGIN.x, M.z0 + E.oz - ORIGIN.z, 1 / (M.nx * M.cell), 1 / (M.nz * M.cell));
}
const boxD = (E, x, z) => { const px = x + ORIGIN.x - E.ox, pz = z + ORIGIN.z - E.oz; return Math.hypot(Math.max(E.x0 - px, px - E.x1, 0), Math.max(E.z0 - pz, pz - E.z1, 0)); };
function show(E, M) {
  const tex = new THREE.DataTexture(M.data, M.nx, M.nz, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;   // (no mipmaps: a wider pixel is dealt with in the shader)
  release(); live = { E, tex, M }; stats.textures++; stats.bakes++;
  uniforms.uTwWayTex.value = tex; uniforms.uTwWayMid.value.copy(E.mid); uniforms.uTwWaySide.value.copy(E.side);
  place();
}
function step(ms) {
  const t0 = performance.now(); let t = t0;
  do {
    const r = job.gen.next(), u = performance.now(); if (u - t > stats.maxStepMs) stats.maxStepMs = u - t; t = u;
    if (r.done) { const { E } = job; job = null; show(E, r.value); break; }
  } while (t - t0 < ms);
  stats.ms += t - t0;
}
function pick(x, z, free = false) {
  let best = null, bd = WAYS_LOOK.reach;
  for (const E of REG.values()) { const d = boxD(E, x, z) - (live && live.E === E ? 50 : 0); if (d < bd) { bd = d; best = E; } }   // (the one that is up is kept until another is 50 m nearer)
  if (!best) { if (live || job) release(); return; }
  if (live && live.E === best) { job = null; return; }
  if (!job || job.E !== best) job = { E: best, gen: bakeWays(best.ways) };
  if (free) { while (job) step(1000); return; }
  frameBudget.run('ways', 0.6, step);   // lod.js: the frame's one build ledger
}

export const GROUND_WAYS = {
  on: true, uniforms, stats, pick, place, release,
  fragHead: () => (GROUND_WAYS.on ? HEAD : ''), frag: () => (GROUND_WAYS.on ? FRAG() : ''),
  /** What is up now, for tests: { id, tex, M } or null. */
  get live() { return live && { id: live.E.id, tex: live.tex, M: live.M }; }, get registered() { return REG.size; },
};

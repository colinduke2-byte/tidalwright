// Tidewright: how the sea's waves change near land. The open sea is one set of waves (ocean.js); this works out, for each
// island, what depth and shelter do to them: they slow, shorten and turn as the water shoals (so crests swing round to meet a
// beach and bend round behind an island), stand up a little, lose themselves on reefs and bars, and leave a lee behind land.
// The drawn sea (WAVEFIELD_GLSL, read once per vertex) and everything that floats (ocean.heightAt) read the same numbers.
//
// How: each island gets a patch, a grid of FIELD.cell cells fixed to the world, worked out once from the depth function, a slice a
// frame, nearest island first. For every wave the grid is swept once in the wave's own direction:
//   phase    the eikonal equation |grad phi| = k(depth), marched downwave; kept as the lead over the open sea's phase (0 in deep water)
//   energy   carried along the bent rays in three beams (straight, and FIELD.spread to each side: a real swell is not one ray),
//            spread sideways a little, nothing on land, no more than the depth lets through on a reef or a bar
// The patches round the focus are then laid into one window texture. Far from land the lead is exactly 0 and the strength exactly
// 1, and ocean.js skips the field there, so the open sea is what it always was. Positions are local metres; a patch keeps global
// ones, so a shift of the origin (origin.js) moves nothing. An island that moves, or a new one, is simply another patch.
import * as THREE from 'three';
import { ORIGIN } from './origin.js';
import { NUM } from './regs.js';   // numbers handed over without garbage
import { solveStream, psiOpen, STREAM } from './tidestream.js';
import { SEA, TIDE_SEA, TW_SEA_GLSL } from './sealevel.js';   // the tide: the field is worked out at the mean level, what breaks goes by the water that is there

export const FIELD = {
  cell: 12, n: 256,          // m a cell, cells a side of the window (3 km)
  coarse: [2500, 4],         // an island of this reach (m) or more is worked out in cells this many times as wide (Longfjord, 20 km of sea: 8 MB, not 130)
  move: 25,                  // cells the focus may drift from the window's middle before it is laid again
  reach: 5200,               // m: patches of islands nearer than this are worked out
  ahead: 1.1, side: 1.6, lee: 4.0, pad: 130,   // a patch's size: island radii upwave, to each side, down the lee, and metres more
  fade: 0.14,                // the outer share of a patch over which it eases back to the open sea
  spread: 0.42,              // rad: how far the side beams lean
  diffuse: 5.5,               // m: sideways spreading (m2 per m)
  regen: [0.30, 0.55],       // the least the 21 m and the short waves are cut to in a lee (the wind makes them anew)
  land: 1.1,                 // waves are timed across land as if they lost only this much: so the two ways round an island meet in step
  deep: [15, 28],            // m: from here down no wave feels the bottom at all (the open sea is what it always was)
  minDepth: 0.35,            // m: the shallowest water waves are timed over
  pass: 1.5,                 // m: a bar this deep lets a fair-weather swell through whole; shallower takes its share
  hill: [14, 40],            // m: the hills of a full storm (ocean.js) need this much water: none of them in less than the first, all in more than the second
  steep: 0.55,               // a wave is never higher (amplitude, m) than about this share of the depth: it has broken
  wash: 0.6,                 // m: what is left of it at the water's edge runs up the beach as if there were this much more water
  surge: [0.85, 1.2, 2.0],   // m: and a storm's swell (amplitude from .. to, m) runs up as if there were this much more yet; only in water a wader stands in
  edge: 0.12,
  berth: [22, 75],            // m: round your own boat made fast on an open shore in a storm the sea keeps what it was (weather.js setLee): whole within the first, gone at the second
  shoalMax: 1.35,
  budget: 1.1,               // ms a frame
  title: 4,                 // and while the title shows, for the saved place (expect)
  forget: 600,               // m past reach: a patch this far behind is let go
};
const G = 9.81, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Wave number (rad/m) in water h m deep of the wave whose deep-water number is k0 (Eckart's explicit form, within 5 %, eased exact). */
export function waveNumber(k0, h) {
  const a = k0 * h; if (a > 6) return k0;
  let k = k0 / Math.sqrt(Math.tanh(a));
  for (let i = 0; i < 2; i++) { const T = Math.tanh(k * h), f = k * T - k0; k -= f / (T + k * h * (1 - T * T)); }
  return k;
}
/** Group speed over the deep-water group speed. */
export function groupRatio(k0, k, h) { if (k0 * h > 6) return 1; const c = k0 / k, kh2 = 2 * k * h; return c * (1 + kh2 / Math.sinh(kh2)); }

// channels of a patch and of the window: 0..2 lead of waves 0, 1, 2; 3 strength of the long waves; 4..6 lead of the storm swells;
// 7 strength of the 21 m wave; 8 strength of the short waves; 9 depth (m, at most 60); 10, 11 the tidal stream at full flood, x and z (m/s, tidestream.js); 12 its streamline
const CH = 13, PC = 13;   // numbers a cell: the window, a patch
// ── the solver's inner loops, a row at a time. (plain functions, not in the generator: V8 leaves a generator's own loops slow) ──
const openSea = (a, i, e) => { for (; i < e; i++) { const o = i * PC; a[o + 3] = a[o + 7] = a[o + 8] = 1; a[o + 9] = 60; } };   // (a new array: the leads are 0 already)
/** The depth under row s: each cell's wave number, group speed, and the energy flux a bar lets through. */
function bed(Q, s) {
  const { D, nxC, nzC, dx, dz, px, pz, k0, hs, hn, M, cxm, czm, LK, LG, gg, kk, cap } = Q, a = s - hs, land = FIELD.land * k0, pass = FIELD.pass, ex = nxC - 1.001, ez = nzC - 1.001;
  for (let n = 0; n < M; n++) {
    const b = n - hn, gx = cxm + dx * a + px * b, gz = czm + dz * a + pz * b; let H = 60;
    if (!(gx < 0 || gz < 0 || gx > ex || gz > ez)) {
      const i = gx | 0, j = gz | 0, u = gx - i, v = gz - j, o = j * nxC + i;
      H = (D[o] * (1 - u) + D[o + 1] * u) * (1 - v) + (D[o + nxC] * (1 - u) + D[o + nxC + 1] * u) * v;
    }
    if (H <= 0.1) { kk[n] = land; gg[n] = 1; cap[n] = 0; continue; }
    const h = H * 10, u = h < 600.9 ? h : 600.9, i = u | 0, v = u - i, g = LG[i] + (LG[i + 1] - LG[i]) * v; kk[n] = LK[i] + (LK[i + 1] - LK[i]) * v; gg[n] = g;
    const t = H / pass; cap[n] = t >= 1 ? 9 : t * t * gg[n];
  }
}
/** One step of the phase downwave (phi to out), and the slope of the rays (tn). */
function march(phi, out, kk, tn, M, C, ds) {
  let p = phi[0], a = 0;
  for (let n = 0; n < M; n++) {
    const kn = kk[n], q = n < M - 1 ? phi[n + 1] : p, b = n < M - 1 ? (q - p) / C : 0, lim = 0.86 * kn, k2 = kn * kn;
    let g = a > -b ? a : -b; if (!(g > 0)) g = 0; else if (g > lim) g = lim;
    const m = (a + b) / 2, c = m < -lim ? -lim : m > lim ? lim : m;
    out[n] = p + ds * Math.sqrt(k2 - g * g); tn[n] = c / Math.sqrt(k2 - c * c);
    a = b; p = q;
  }
}
function even(tn, M) { let l = tn[0]; for (let n = 1; n < M - 1; n++) { const c = tn[n]; tn[n] = 0.25 * l + 0.5 * c + 0.25 * tn[n + 1]; l = c; } }
/** One step of a beam's energy (E to out): the flux through each cell's faces (upwind; a cell's far face is the next one's near face), a little to each side. */
function beam(E, out, tn, cap, M, O, K, mu) {
  let f0 = O, e = E[0], el = e, t0 = tn[0];
  for (let n = 0; n < M; n++) {
    let er = e, f1 = O;
    if (n < M - 1) { er = E[n + 1]; const t1 = tn[n + 1]; let v = 0.35 * (t0 + t1) + O; t0 = t1; if (v > 0.8) v = 0.8; else if (v < -0.8) v = -0.8; f1 = v > 0 ? v * e : v * er; }
    const cp = cap[n];
    if (cp === 0) out[n] = 0;
    else { const v = e + K * (f0 - f1) + mu * (el + er - 2 * e), c = cp < 1.15 ? cp : 1.15; out[n] = v < 1e-6 ? 0 : v > c ? c : v; }
    el = e; e = er; f0 = f1;
  }
}
function aside(E, cap, M) { let l = E[0]; for (let n = 1; n < M - 1; n++) { const c = E[n], v = c + 0.22 * (l + E[n + 1] - 2 * c), m = cap[n]; l = c; if (m > 0) E[n] = v < m ? v : m; } }
function keepRow(lead, amp, s, M, phi, sea, F, share, gg) {
  const r = s * M; for (let n = 0; n < M; n++) lead[r + n] = phi[n] - sea;
  if (!F) return;
  const A = F[0], B = F[1], D = F[2], a = share[0], b = share[1], c = share[2], top = FIELD.shoalMax;
  for (let n = 0; n < M; n++) { const v = Math.sqrt((A[n] * a + B[n] * b + D[n] * c) / gg[n]); amp[r + n] = v < top ? v : top; }
}
/** Row j of the patch, read from the wave's own rows: the lead into channel chP, the strength into chA (-1: none). */
function gridRow(Q, data, j, lead, amp, chP, chA) {
  const { nxC, nzC, dx, dz, px, pz, hs, hn, M, R, cxm, czm } = Q, b = j - czm, ease = FIELD.fade * Math.min(nxC, nzC), se = R - 1.001, ne = M - 1.001, least = chA > 3 ? FIELD.regen[chA - 7] : -Infinity, ej = Math.min(j, nzC - 1 - j);
  for (let i = 0; i < nxC; i++) {
    const a = i - cxm, s = clamp(a * dx + b * dz + hs - 1, 0, se), n = clamp(a * px + b * pz + hn, 0, ne), si = s | 0, ni = n | 0, u = s - si, v = n - ni, o = si * M + ni;
    const ei = i < nxC - 1 - i ? i : nxC - 1 - i, e = ei < ej ? ei : ej, k = e >= ease ? 1 : sm(0, ease, e), q = (j * nxC + i) * PC;
    if (chP >= 0) data[q + chP] = ((lead[o] * (1 - v) + lead[o + 1] * v) * (1 - u) + (lead[o + M] * (1 - v) + lead[o + M + 1] * v) * u) * k;
    if (chA >= 0) { let m = (amp[o] * (1 - v) + amp[o + 1] * v) * (1 - u) + (amp[o + M] * (1 - v) + amp[o + M + 1] * v) * u; if (m < least) m = least; data[q + chA] = 1 + (m - 1) * k; }
  }
}
/**
 * createWaveField({ waves, groundAt, islands })
 *   waves     [{ dx, dz, k }] the eight waves of ocean.js (0..4 fair weather, 5..7 storm)
 *   wavesAt   (I) => the waves as they run at that island (the same eight; the north's seas run another way)
 *   islands   () => [{ id, x, z, r }] in local metres of the current origin (region.js islands())
 */
export function createWaveField({ waves, wavesAt = () => waves, islands, onChange = null } = {}) {
  const N = FIELD.n, C = FIELD.cell, patches = new Map(), queue = [];
  const tex = [0, 1, 2].map((i) => { const t = new THREE.DataTexture(new Float32Array(N * N * 4), N, N, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.name = 'tw-wavefield-' + i; return t; });
  const texP = new THREE.DataTexture(new Float32Array(N * N), N, N, THREE.RedFormat, THREE.FloatType); texP.minFilter = texP.magFilter = THREE.LinearFilter; texP.generateMipmaps = false; texP.name = 'tw-wavefield-psi';   // the stream function: which streamline a place lies on (ocean.js draws the smooth lanes along them)
  let front = new Float32Array(N * N * CH), back = new Float32Array(N * N * CH);
  const B = 16, BN = N / B; let live = new Uint8Array(BN * BN), liveB = new Uint8Array(BN * BN);
  const uniforms = { uFldA: { value: tex[0] }, uFldB: { value: tex[1] }, uFldC: { value: tex[2] }, uFldP: { value: texP }, uFldR: { value: new THREE.Vector4(0, 0, 1 / (N * C), 0) }, uTwSea: SEA.u, uTwFlow: { value: new THREE.Vector4(0, 0, 0, 0) }, uFldLee: { value: new THREE.Vector4(0, 0, 0, 0) } };   // uTwFlow: how hard the stream runs now (-1 .. 1, + the flood), the wind's way (x, z) times its share in wind against stream
  const FLOW = uniforms.uTwFlow.value, LEE = uniforms.uFldLee.value;   // LEE: where (x, z), how much of the waves' height is taken there
  const leeAt = (x, z) => (LEE.z > 0 ? 1 - LEE.z * (1 - sm(FIELD.berth[0], FIELD.berth[1], Math.hypot(x - LEE.x, z - LEE.y))) : 1);
  let world = null, wx = 0, wz = 0, on = false, nx = 0, nz = 0, row = -1, stale = false, lastF = null, sig = '', lastIsles = null, hope = null;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const neutral = (a, o) => { a[o] = a[o + 1] = a[o + 2] = a[o + 4] = a[o + 5] = a[o + 6] = a[o + 10] = a[o + 11] = 0; a[o + 3] = a[o + 7] = a[o + 8] = 1; a[o + 9] = 60; };
  for (let i = 0; i < N * N; i++) neutral(front, i * CH);

  // ── one patch, as a generator: it yields often, so update() can stop when the frame's share is used ──
  function* solve(P) {
    const C = P.c, waves = P.waves;   // (this patch's own cell and sea)
    const { nxC, nzC, x0, z0 } = P, D = new Float32Array(nxC * nzC), data = new Float32Array(nxC * nzC * PC);
    const at = (i, j) => -world.groundAt(x0 + i * C - ORIGIN.x, z0 + j * C - ORIGIN.z);
    // depth: every fourth cell, then the ones between only where it is shallow enough to matter (nxC, nzC are 4 n + 1)
    for (let j = 0; j < nzC; j += 4) { for (let i = 0; i < nxC; i += 4) D[j * nxC + i] = at(i, j); if (!(j & 7) || nxC > 200) yield; }
    for (const q of [4, 2]) {
      const m = q / 2;
      for (let j = 0; j < nzC; j += m) {
        for (let i = 0; i < nxC; i += m) {
          if (i % q === 0 && j % q === 0) continue;
          const i0 = i - i % q, j0 = j - j % q, i1 = i % q ? i0 + q : i0, j1 = j % q ? j0 + q : j0;
          const a = D[j0 * nxC + i0], b = D[j0 * nxC + i1], c = D[j1 * nxC + i0], d = D[j1 * nxC + i1];
          D[j * nxC + i] = C === FIELD.cell && Math.min(a, b, c, d) > (q === 4 ? 36 : 30) ? (a + b + c + d) / 4 : at(i, j);
        }
        if (!(j & 1) || nxC > 200) yield;
      }
    }
    P.msD = P.ms;
    for (let i = 0; i < nxC * nzC; i += 8192) { openSea(data, i, Math.min(i + 8192, nxC * nzC)); yield; }   // (a big patch: tens of milliseconds in one go)
    const cxm = (nxC - 1) / 2, czm = (nzC - 1) / 2;
    for (let w = 0; w < waves.length; w++) {
      if (w === 4) continue;                                                          // (the 6.5 m wave takes the 12 m one's strength)
      const { dx, dz, k: k0 } = waves[w], px = dz, pz = -dx;                           // along, across
      const hs = (Math.abs(dx) * nxC + Math.abs(dz) * nzC) / 2 + 2, hn = (Math.abs(px) * nxC + Math.abs(pz) * nzC) / 2 + 2;
      const M = Math.ceil(hn * 2), SUB = 2, ds = C / SUB, R = Math.ceil(hs * 2);        // rows of cells downwave, each marched in SUB steps
      const lead = new Float32Array(R * M), amp = new Float32Array(R * M);
      let phi = new Float64Array(M), ph2 = new Float64Array(M), F = [0, 1, 2].map(() => new Float64Array(M).fill(1)), F2 = new Float64Array(M);
      const gg = new Float32Array(M), kk = new Float32Array(M), tn = new Float32Array(M), cap = new Float32Array(M), off = [0, Math.tan(FIELD.spread), -Math.tan(FIELD.spread)], share = [0.5, 0.25, 0.25];
      const mu = Math.min(0.24, FIELD.diffuse * ds / (C * C)), ampOnly = w === 1 || w > 3;   // (the long waves share the first one's strength)
      const LK = new Float32Array(602), LG = new Float32Array(602);                    // wave number and group speed by depth, 0.1 m a step
      for (let i = 0; i < 602; i++) { let H = Math.max(i / 10, FIELD.minDepth); H += 130 * sm(FIELD.deep[0], FIELD.deep[1], H); LK[i] = Math.min(waveNumber(k0, H), 4 * k0); LG[i] = Math.max(groupRatio(k0, LK[i], H), 0.25); }
      const Q = { D, nxC, nzC, dx, dz, px, pz, k0, hs, hn, M, R, ds, C, mu, ampOnly, cxm, czm, LK, LG, gg, kk, cap };
      for (let s = 0; s < R; s++) {
        bed(Q, s);
        for (let q = 0; q < SUB; q++) {
          march(phi, ph2, kk, tn, M, C, ds);
          const t = phi; phi = ph2; ph2 = t;
          if (ampOnly) continue;
          for (let r = 0; r < 3; r++) even(tn, M);                                      // (the energy follows the general run of the rays, not each kink)
          for (let f = 0; f < 3; f++) { const E = F[f]; beam(E, F2, tn, cap, M, off[f], ds / C, mu); F[f] = F2; F2 = E; }
        }
        if (!ampOnly) for (let f = 0; f < 3; f++) aside(F[f], cap, M);                  // and spread sideways once more a row (kept apart, so each step stays stable)
        keepRow(lead, amp, s, M, phi, k0 * (s + 1) * C, ampOnly ? null : F, share, gg);
        yield;
      }
      // back onto the patch's own grid. (row s holds the state at its far edge: s + 1)
      const chP = w < 3 ? w : w > 4 ? w - 1 : -1, chA = w === 0 ? 3 : w === 2 ? 7 : w === 3 ? 8 : -1;
      if (chP >= 0 || chA >= 0) for (let j = 0; j < nzC; j++) { gridRow(Q, data, j, lead, amp, chP, chA); if (!(j & 7) || nxC > 200) yield; }
    }
    for (let i = 0; i < nxC * nzC; i++) { const h = D[i]; data[i * PC + 9] = h < -2 ? -2 : h > 60 ? 60 : h; if ((i & 32767) === 32767) yield; }
    if (TIDE_SEA.on) {   // the tidal stream: at a patch's edge it is the open sea's
      const V = yield* solveStream(D, nxC, nzC, C, P.i0 * C, P.j0 * C), f = FIELD.fade * Math.min(nxC, nzC);
      for (let j = 0; j < nzC; j++) { for (let i = 0; i < nxC; i++) { const o = j * nxC + i; data[o * PC + 12] = V[o * 3 + 2]; if (V[o * 3] === 0 && V[o * 3 + 1] === 0) continue; const k = sm(0, f, Math.min(i, j, nxC - 1 - i, nzC - 1 - j)); data[o * PC + 10] = V[o * 3] * k; data[o * PC + 11] = V[o * 3 + 1] * k; } if (!(j & 7)) yield; }
    }
    // what differs from the open sea by less than a hair is the open sea: ocean.js then skips the field there
    P.data = data; P.gen = null; stale = true;
  }
  const keyOf = (I) => `${I.id}|${I.x + ORIGIN.x}|${I.z + ORIGIN.z}|${I.r}`;
  // An island left far behind: its patch goes (they are 1 to 50 MB each, 90 MB in all after a round of the sea) once the window no longer
  // lies on it. It is worked out again on the way back, from as far off as the first time.
  function forget(k) {
    const P = patches.get(k); if (!P || row >= 0) return;
    const h = (N / 2 + 2) * C; if (P.x0 < wx * C + h && P.x0 + P.nxC * P.c > wx * C - h && P.z0 < wz * C + h && P.z0 + P.nzC * P.c > wz * C - h) return;
    patches.delete(k);
  }
  function plan() {   // which islands want a patch, nearest first
    const L = islands ? islands() : []; let s = ''; for (const I of L) s += keyOf(I) + ';';
    const fresh = s !== sig || L !== lastIsles; lastIsles = L;
    if (fresh) { sig = s; const keep = new Set(L.map(keyOf)); for (const [k, P] of patches) if (!keep.has(k)) { patches.delete(k); if (P.data) stale = true; } }
    queue.length = 0;
    for (const I of L) {
      if (!(I.r > 0)) continue;
      let d = Math.hypot(I.x - lastF.x, I.z - lastF.z) - I.r; const e = hope ? Math.hypot(I.x + ORIGIN.x - hope.gx, I.z + ORIGIN.z - hope.gz) - I.r : Infinity;
      if (e < 1600) d = Math.min(d, 500 + 0.1 * Math.max(0, e));   // (what the window will show round the expected place: straight after what is close to her now)
      if (d > FIELD.reach + FIELD.forget) { forget(keyOf(I)); continue; } if (d > FIELD.reach) continue;
      const k = keyOf(I); let P = patches.get(k);
      if (!P) {
        const r = I.r, gx = I.x + ORIGIN.x, gz = I.z + ORIGIN.z, ws = wavesAt(I), ax = ws[0].dx, az = ws[0].dz, m = r >= FIELD.coarse[0] ? FIELD.coarse[1] : 1, C = FIELD.cell * m;
        // the patch is a box on the world's lattice round: upwave, both sides and the lee along the main swell
        const a0 = -(r * FIELD.ahead + FIELD.pad), a1 = r * FIELD.lee + FIELD.pad, b0 = r * FIELD.side + FIELD.pad; let X0 = 1e9, X1 = -1e9, Z0 = 1e9, Z1 = -1e9;
        for (const a of [a0, a1]) for (const b of [-b0, b0]) { const s = a === a1 ? 0.72 : 1, x = gx + ax * a + az * b * s, z = gz + az * a - ax * b * s; X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
        const i0 = Math.floor(X0 / C), j0 = Math.floor(Z0 / C);
        P = { key: k, id: I.id, c: C, m, waves: ws, i0, j0, x0: i0 * C, z0: j0 * C, nxC: Math.ceil((X1 / C - i0) / 4) * 4 + 1, nzC: Math.ceil((Z1 / C - j0) / 4) * 4 + 1, data: null, gen: null, ms: 0 };
        patches.set(k, P);
      }
      if (!P.data) { P.d = d; queue.push(P); }
    }
    queue.sort((a, b) => a.d - b.d);
  }
  function work(until, within = Infinity) {
    while (queue.length && queue[0].d < within && now() < until) {
      const P = queue[0]; if (!P.gen) P.gen = solve(P);
      const t0 = now(); let r; do r = P.gen.next(); while (!r.done && now() < until); P.ms += now() - t0;
      if (r.done) queue.shift();
    }
  }
  // the stream of two patches that lie over one another is one stream, worked out twice: the stronger answer (a patch's own fades at its edge)
  const flowOver = (o, x, z, psi) => { if (x * x + z * z > back[o + 10] * back[o + 10] + back[o + 11] * back[o + 11]) { back[o + 10] = x; back[o + 11] = z; back[o + 12] = psi; } };
  // one row of a coarse patch, read between its cells
  const _cs = new Float64Array(CH);
  function layCoarse(P, j, i0, j0, o0) {
    const v = (j0 + j) / P.m - P.j0, b = Math.floor(v), fv = v - b, D = P.data; if (!D || b < 0 || b >= P.nzC - 1) return;
    for (let i = 0; i < N; i++) {
      const u = (i0 + i) / P.m - P.i0, a = Math.floor(u), fu = u - a; if (a < 0 || a >= P.nxC - 1) continue;
      const q = (b * P.nxC + a) * PC, r = P.nxC * PC, o = o0 + i * CH;
      for (let c = 0; c < PC; c++) _cs[c] = (D[q + c] * (1 - fu) + D[q + PC + c] * fu) * (1 - fv) + (D[q + r + c] * (1 - fu) + D[q + r + PC + c] * fu) * fv;
      for (const c of [0, 1, 2, 4, 5, 6]) back[o + c] += _cs[c]; flowOver(o, _cs[10], _cs[11], _cs[12]);
      for (const c of [3, 7, 8]) back[o + c] *= _cs[c];
      if (_cs[9] < back[o + 9]) back[o + 9] = _cs[9];
    }
  }
  // ── the window: patches laid over one another (leads add, strengths multiply, the least depth) ──
  function layRows(count) {
    const i0 = nx - N / 2, j0 = nz - N / 2;
    for (const end = Math.min(N, row + count); row < end; row++) {
      const j = row, o0 = j * N * CH; for (let i = 0; i < N; i++) { neutral(back, o0 + i * CH); back[o0 + i * CH + 12] = psiOpen((i0 + i) * C, (j0 + j) * C); }
      for (const P of patches.values()) {
        if (P.m > 1) { layCoarse(P, j, i0, j0, o0); continue; }
        const pj = j0 + j - P.j0; if (!P.data || pj < 0 || pj >= P.nzC) continue;
        for (let i = Math.max(0, P.i0 - i0), e = Math.min(N, P.i0 + P.nxC - i0); i < e; i++) {
          const q = (pj * P.nxC + i0 + i - P.i0) * PC, o = o0 + i * CH, D = P.data;
          back[o] += D[q]; back[o + 1] += D[q + 1]; back[o + 2] += D[q + 2]; back[o + 4] += D[q + 4]; back[o + 5] += D[q + 5]; back[o + 6] += D[q + 6];
          back[o + 3] *= D[q + 3]; back[o + 7] *= D[q + 7]; back[o + 8] *= D[q + 8]; if (D[q + 9] < back[o + 9]) back[o + 9] = D[q + 9];
          flowOver(o, D[q + 10], D[q + 11], D[q + 12]);
        }
      }
      if (F.quiet) {   // ice on the water (ice.js): it takes the short waves first and lets some of the long swell through
        const Q = F.quiet, z = (j0 + j) * C - ORIGIN.z, x0 = i0 * C - ORIGIN.x;
        if (Math.abs(z - Q.z) < Q.r) for (let i = Math.max(0, Math.ceil((Q.x - Q.r - x0) / C)), e = Math.min(N, (Q.x + Q.r - x0) / C); i < e; i++) {
          const k = Q.at(x0 + i * C, z); if (!(k > 0)) continue;
          const o = o0 + i * CH; back[o + 3] *= 1 - 0.65 * k; back[o + 7] *= 1 - 0.85 * k; back[o + 8] *= 1 - 0.95 * k;
        }
      }
      for (let i = 0; i < N; i++) {   // ease back to the open sea at the window's own edge; mark the blocks where anything differs
        const o = o0 + i * CH, k = sm(0, 18, Math.min(i, j, N - 1 - i, N - 1 - j));
        if (k < 1) { for (const c of [0, 1, 2, 4, 5, 6, 10, 11]) back[o + c] *= k; for (const c of [3, 7, 8]) back[o + c] = 1 + (back[o + c] - 1) * k; back[o + 9] = 60 + (back[o + 9] - 60) * k; }
        const d = Math.abs(back[o]) + Math.abs(back[o + 1]) + Math.abs(back[o + 2]) + Math.abs(back[o + 4]) + Math.abs(back[o + 5]) + Math.abs(back[o + 6]);
        if (d > 0.004 || Math.abs(back[o + 3] - 1) > 0.002 || Math.abs(back[o + 7] - 1) > 0.002 || Math.abs(back[o + 8] - 1) > 0.002 || back[o + 9] < 12 || Math.abs(back[o + 10]) + Math.abs(back[o + 11]) > 0.02) mark(i, j);
        else neutral(back, o);
      }
      for (let t = 0; t < 3; t++) { const a = tex[t].image.data; for (let i = j * N * 4, o = o0 + t * 4, e = i + N * 4; i < e; i += 4, o += CH) { a[i] = back[o]; a[i + 1] = back[o + 1]; a[i + 2] = back[o + 2]; a[i + 3] = back[o + 3]; } }
      { const a = texP.image.data; for (let i = 0; i < N; i++) a[j * N + i] = back[o0 + i * CH + 12]; }   // (sent to the card only when all of it is laid)
    }
    if (row < N) return;
    [front, back] = [back, front]; [live, liveB] = [liveB, live];
    for (const t of tex) t.needsUpdate = true; texP.needsUpdate = true;
    wx = nx; wz = nz; row = -1; on = true; F.any = live.some((v) => v); place(); if (onChange) onChange();
  }
  const mark = (i, j) => { for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = (i + a) >> 4, y = (j + b) >> 4; if (x >= 0 && y >= 0 && x < BN && y < BN) liveB[y * BN + x] = 1; } };
  const startLay = () => { nx = Math.round((lastF.x + ORIGIN.x) / C); nz = Math.round((lastF.z + ORIGIN.z) / C); row = 0; stale = false; liveB.fill(0); };
  // the window's corner in local metres: texel (i, j)'s middle is the lattice point (wx - N/2 + i, ...)
  const place = () => { uniforms.uFldR.value.set((wx - 0.5) * C - ORIGIN.x, (wz - 0.5) * C - ORIGIN.z, 1 / (N * C), on && F.any && F.enabled ? 1 : 0); };
  const S = new Float64Array(CH);
  function nearIn() {
    if (!uniforms.uFldR.value.w) return false;
    const x = NUM[0], z = NUM[1]; if (LEE.z > 0 && (x - LEE.x) * (x - LEE.x) + (z - LEE.y) * (z - LEE.y) < FIELD.berth[1] * FIELD.berth[1]) return true;
    const i = Math.floor((x + ORIGIN.x) / C + 0.5) - wx + N / 2, j = Math.floor((z + ORIGIN.z) / C + 0.5) - wz + N / 2;
    return i > 0 && j > 0 && i < N - 1 && j < N - 1 && live[(j >> 4) * BN + (i >> 4)] === 1;
  }
  function atIn() {
    const x = NUM[0], z = NUM[1], u = (x + ORIGIN.x) / C - wx + N / 2, v = (z + ORIGIN.z) / C - wz + N / 2, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i > N - 2 || j > N - 2) { neutral(S, 0); return S; }
    const a = u - i, b = v - j, o = (j * N + i) * CH, r = N * CH, w00 = (1 - a) * (1 - b), w10 = a * (1 - b), w01 = (1 - a) * b, w11 = a * b;
    for (let c = 0; c < 12; c++) S[c] = front[o + c] * w00 + front[o + CH + c] * w10 + front[o + r + c] * w01 + front[o + r + CH + c] * w11;
    S[9] += SEA.y;
    if (FLOW.x !== 0 && (S[10] !== 0 || S[11] !== 0)) { const q = clamp(-(S[10] * FLOW.y + S[11] * FLOW.z) * FLOW.x, -1, 1); S[8] *= 1 + STREAM.chop * q; S[7] *= 1 + STREAM.chop21 * q; }   // (as twField has it; 10 and 11 stay the full flood's)
    if (LEE.z > 0) { const q = leeAt(x, z); S[3] *= q; S[7] *= q; S[8] *= q; }
    return S;
  }
  const nearOwn = (x, z) => { NUM[0] = x; NUM[1] = z; return nearIn(); }, atOwn = (x, z) => { NUM[0] = x; NUM[1] = z; return atIn(); };
  let nearFn = nearOwn, atFn = atOwn;
  const F = {
    quiet: null,   // { x, z, r, at(x, z) -> 0..1 } in local metres: where something on the water stills it (setQuiet)
    /** Round (x, z) (local metres) the waves are k (0..1) lower than the field has them; k 0: nothing. leeAt: what is left of them at a place. */
    setLee(x, z, k) { LEE.set(x, z, k > 0.001 ? k : 0, 0); }, leeAt,
    setQuiet(q) { F.quiet = q || null; stale = true; },
    uniforms, patches, any: false, enabled: true, busy: () => queue.length > 0 || row >= 0 || stale,
    attach(w) { if (w === world) return; world = w; patches.clear(); sig = ''; },
    /** Forget what was worked out (a changed seabed): it is all built again, the old one shown until then. */
    rebuild(id = null) { for (const [k, P] of patches) if (id == null || P.id === id) patches.delete(k); },
    shift() { place(); },
    /** Where she is about to be put down (global metres; the saved place, while the title shows), or null: the patches there are worked
     *  out in the frame's own share beforehand, and the jump finds them done. It is let go of at the next jump, wherever that leads. */
    expect(gx, gz) { hope = Number.isFinite(gx) && Number.isFinite(gz) ? { gx, gz } : null; },
    // focus: local place. all: do everything now (the first frame, or after a jump).
    update(focus, all = false) {
      if (!world || typeof world.groundAt !== 'function' || !islands || !F.enabled) { uniforms.uFldR.value.w = 0; return; }
      const gx = focus.x + ORIGIN.x, gz = focus.z + ORIGIN.z, first = !lastF || Math.hypot(gx - lastF.gx, gz - lastF.gz) > 900;
      if (first && lastF) hope = null;
      lastF = { x: focus.x, z: focus.z, gx, gz };
      if (!F._n) F._n = 0; if (all || first || F._n++ % 30 === 0 || islands() !== lastIsles) plan();
      if (all || first) {   // what lies round her now is worked out at once: there is no sea to see change yet (a load has had the rest worked out: expect)
        while (queue.length && (all || queue[0].d < 400)) work(now() + 50, all ? Infinity : 400);
        startLay(); layRows(N); place(); return;
      }
      if (row >= 0) { layRows(12); return; }
      if (stale || Math.abs(gx / C - wx) > FIELD.move || Math.abs(gz / C - wz) > FIELD.move) { startLay(); return; }
      if (queue.length) work(now() + (hope ? FIELD.title : FIELD.budget));
    },
    /** True where the sea at local (x, z) may differ from the open sea; and the raw channels there, read as the texture is (linear), the
     *  same array every call. nearIn and atIn are the two with the place in NUM (regs.js): the solver of the sea's surface asks hundreds
     *  of times a frame. Who puts another near or at in their place (the tests do) is asked by nearIn and atIn as well. */
    nearIn, atIn, get near() { return nearFn; }, get at() { return atFn; },
    set near(f) { nearFn = f; F.nearIn = f === nearOwn ? nearIn : () => f(NUM[0], NUM[1]); }, set at(f) { atFn = f; F.atIn = f === atOwn ? atIn : () => f(NUM[0], NUM[1]); },
    /** A graphics card that cannot smooth float textures: no field at all, drawn or felt (three.js renderer, asked once). */
    checkCard(renderer) { if (F.checked) return; F.checked = true; if (!renderer.extensions.has('OES_texture_float_linear')) { F.enabled = false; place(); } },
    dispose() { tex.forEach((t) => t.dispose()); },
  };
  return F;
}

/** What the depth leaves of the waves (the rest has broken): h m of water, a = the amplitude of the swell there (m). GLSL twBroke is the same. */
export function broke(h, a) { NUM[0] = h; NUM[1] = a; brokeIn(); return NUM[0]; }
export function brokeIn() {
  const h = NUM[0], a = NUM[1], V = FIELD.surge; let m = Math.max(h, 0) + FIELD.wash;
  if (a > V[1] && h < 1.6) { const u = Math.min(1, (a - V[1]) / (V[2] - V[1])), v = Math.min(1, Math.max(0, (h - 0.4) / 1.2)); m += V[0] * u * u * (3 - 2 * u) * (1 - v * v * (3 - 2 * v)); }   // (a storm's surge)
  const r = a / (FIELD.steep * m); NUM[0] = 1 / Math.sqrt(Math.sqrt(1 + r * r * r * r));
}

/** How much of the swell is breaking here, 0..1: half of it where the water is as deep as the swell is high, less a little. */
export function breaking(h, a) { let r = a / (FIELD.steep * (Math.max(h, 0) + FIELD.edge)); r *= r; r *= r; return r / (1 + r); }

/** What is left of the longest storm swells (ocean.js HILL_WAVES, the waves from number FIELD_WAVES on) h m deep, where the long waves have the strength s:
 *  all of it at sea, nothing over a shoal, in a lee or in a harbour. (They have no lead: they are gone before the bottom could turn them.) GLSL twHills is the same. */
export const FIELD_WAVES = 8;
export function hills(h, s) { return sm(FIELD.hill[0], FIELD.hill[1], h) * sm(0.35, 0.95, s); }

// The shader's side. twField(p) fills the globals: fldA (lead of waves 0..2, long strength), fldB (lead of 5..7, the 21 m
// wave's strength), fldC (short strength, depth, what is left unbroken, 0..1 how much the swell is breaking here).
// uFldS: the swell's amplitude now (m; ocean.js), waves TWA(i) and TWP(i) are wave i's strength and lead.
export const WAVEFIELD_GLSL = /* glsl */`
  ${TW_SEA_GLSL}uniform vec4 uFldR; uniform float uFldS; uniform vec4 uTwFlow, uFldLee; vec2 fldW = vec2(0.0);   // fldW: the stream now (m/s), for a vertex shader
  vec4 fldA = vec4(0.0, 0.0, 0.0, 1.0), fldB = vec4(0.0, 0.0, 0.0, 1.0), fldC = vec4(1.0, 60.0, 1.0, 0.0);
  #ifndef TW_FIELD_VARYING   // (a fragment shader takes the numbers from the vertices, and keeps its texture units)
  uniform sampler2D uFldA, uFldB, uFldC;
  void twField(vec2 p) {
    if (uFldR.w < 0.5) return;
    vec2 uv = (p - uFldR.xy) * uFldR.z + 0.5;
    if (min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)) < 0.004) return;
    fldA = texture2D(uFldA, uv); fldB = texture2D(uFldB, uv); fldC = texture2D(uFldC, uv); fldC.y += uTwSea; fldW = fldC.zw * uTwFlow.x;
    float o = clamp(-dot(fldW, uTwFlow.yz), -1.0, 1.0); fldC.x *= 1.0 + ${STREAM.chop.toFixed(2)} * o; fldB.w *= 1.0 + ${STREAM.chop21.toFixed(2)} * o;
    if (uFldLee.z > 0.0) { o = 1.0 - uFldLee.z * (1.0 - smoothstep(${FIELD.berth[0].toFixed(1)}, ${FIELD.berth[1].toFixed(1)}, distance(p, uFldLee.xy))); fldA.w *= o; fldB.w *= o; fldC.x *= o; }   // wind against stream: short and steep; with it: laid flat
    float r = uFldS * fldA.w; r /= ${FIELD.steep.toFixed(2)} * (max(fldC.y, 0.0) + ${FIELD.wash.toFixed(2)} + ${FIELD.surge[0].toFixed(2)} * smoothstep(${FIELD.surge[1].toFixed(2)}, ${FIELD.surge[2].toFixed(2)}, r) * (1.0 - smoothstep(0.4, 1.6, fldC.y))); r *= r; r *= r;
    fldC.z = 1.0 / sqrt(sqrt(1.0 + r));
    r = uFldS * fldA.w / (${FIELD.steep.toFixed(2)} * (max(fldC.y, 0.0) + ${FIELD.edge.toFixed(2)})); r *= r; r *= r; fldC.w = r / (1.0 + r);
  }
  #endif
  float twPh(int i) { return i == 0 ? fldA.x : i == 1 ? fldA.y : i == 2 ? fldA.z : i == 5 ? fldB.x : i == 6 ? fldB.y : i == 7 ? fldB.z : 0.0; }
  float twHills() { return smoothstep(${FIELD.hill[0].toFixed(1)}, ${FIELD.hill[1].toFixed(1)}, fldC.y) * smoothstep(0.35, 0.95, fldA.w); }
  float twAm(int i) { return (i == 2 ? fldB.w : (i == 3 || i == 4) ? fldC.x : i < ${FIELD_WAVES} ? fldA.w : fldA.w * twHills()) * fldC.z; }
`;

// Tidewright: gusts you can see coming. One gust field, read by the boat (ocean.gustAt, the sailing model) and drawn on
// the water (GUST_GLSL, the dark cat's-paws), so what you see on the surface is exactly what hits her.
//
// The field: the sea is cut into square cells GUST.cell wide. Each cell lives through cycles of its own length (GUST.life);
// in a cycle it holds a cat's-paw or not (GUST.fill of them do). A cat's-paw is an ellipse, longer down the wind than
// across it, that builds quickly, crosses its cell downwind at about GUST.drift times the wind speed and fades. Every
// number of a cycle comes from an integer hash of (cell, cycle), so the field is a pure function of place, time and the
// weather's wind: co-op guests see the same paws as the host. Its value is the relative increase of the wind there
// (0 = the plain wind, 0.3 = 30% more), at most GUST.peak times the strength of the weather's gusts.
//
// const G = createGusts();
//   G.update(t, windDir, windSpeed, strength, fx, fz)   once a frame: the weather's wind, the gust strength 0..1+, the focus
//   G.at(x, z, t)                                        the field at a world point (relative extra wind)
//   G.turn                                               after at(): how far the wind is turned there (rad): a paw fans out, so at its
//                                                        edge the wind blows away from its middle: sail in on one side and it lifts you, on the other it heads you
//   G.land = (x, z, dir) => k                            how the land changes the wind at a (local) place (windfield.js): few paws in a lee, strong ones in a funnel
//   G.uniforms                                           { uGustTex, uGustWin, uGustDir, uGustT } for the water shader (GUST_GLSL)
// The water draws the cells of a GUST_N x GUST_N window round the focus from a small float texture the CPU refills each
// frame from the same function (no allocation).
// The moving origin (origin.js, Phase 11): places given and returned here are local metres, but the field is hashed by
// global place (local + ORIGIN; 4096 is not a whole number of cells), so a shift of the origin moves no paw. At the home
// origin every + ORIGIN is an exact + 0: the field is what it always was.
import * as THREE from 'three';
import { NUM } from './regs.js';   // numbers handed over without garbage
import { ORIGIN, onShift, nzPeriod, nzWrap } from './origin.js';

export const GUST = {
  cell: 150,      // m: cell size (200, with fewer paws in them, met a boat once in two or three minutes: now about once a minute)
  fill: 0.75,     // share of cycles that hold a cat's-paw
  life: [20, 34], // s: cycle length (per cell)
  radius: [0.26, 0.38],   // half width across the wind, in cells
  stretch: 1.5,   // half length down the wind / half width
  jitter: 0.2,    // where in its cell a paw starts (cells)
  drift: 0.8,     // paws run downwind at this fraction of the wind speed...
  travel: 0.9,    // ...but cross at most this much of a cell (cells) in one life
  peak: 0.32,     // the strongest paw at strength 1: 32% more wind
  fan: 0.62,      // rad: how a paw's wind fans out from its middle (at most 10 degrees, half way to the edge of a strong one)
  dark: 1,        // how strongly the paws show on the water, 0..1 (look only)
  smooth: 20,     // s: the wind speed the paws drift with is eased this much (weather.js puts fast gusts on the wind itself)
};
export const GUST_N = 16;
export const GUST_STREAK = [0.07, 0.012];   // cells per metre across and down the paws' wind: the water's streaks inside a paw (ocean.js)

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Integer hash of a cell, a cycle and a channel: a number in [0, 1), left in NUM[0] (1,300 are asked for a frame). */
function hash(i, j, n, k) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(n | 0, 0x9e3779b1) ^ Math.imul(k, 0x85ebca77);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  NUM[0] = (h >>> 0) / 4294967296;
}

export function createGusts() {
  const kLand = new Float32Array(GUST_N * GUST_N).fill(1), KW = { i: NaN, j: NaN, r: 0 };   // what the land makes of each cell's paws, in the window
  const S = GUST.cell, P = { x: 0, z: 0, r: 0, a: 0, c: 0 };   // P: the paw of the last cell asked for (centre, half width, strength)
  const W = { dx: Math.sin(0.8), dz: Math.cos(0.8), speed: 7, strength: 0, lastT: -1e9 };
  const data = new Float32Array(GUST_N * GUST_N * 4);
  const tex = new THREE.DataTexture(data, GUST_N, GUST_N, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  const uniforms = {
    uGustTex: { value: tex },
    uGustWin: { value: new THREE.Vector4(0, 0, S, GUST_N) },   // window origin x, z (m), cell size, cells across
    uGustDir: { value: new THREE.Vector3(W.dx, W.dz, 0) },     // the wind (blowing toward), how strongly the paws show
    uGustT: { value: 0 },                                      // the field's clock (the t of the last update)
    uGustQ: { value: new THREE.Vector2() },                    // the origin's offset in the noise of the water's streaks inside a paw (0 at home)
  };
  // The paw of cell (i, j) at time t, into P (P.a = 0: none now).
  function paw(i, j, t) {
    hash(i, j, 0, 1); const life = GUST.life[0] + (GUST.life[1] - GUST.life[0]) * NUM[0];
    hash(i, j, 0, 2); const ph = t / life + NUM[0], n = Math.floor(ph), u = ph - n;
    hash(i, j, n, 3); if (NUM[0] >= GUST.fill) { P.a = 0; return P; }
    const env = sstep(0, 0.22, u) * (1 - sstep(0.62, 1, u));
    const travel = Math.min(GUST.travel * S, GUST.drift * W.speed * life);
    const along = (u - 0.5) * travel;
    hash(i, j, n, 6); P.x = (i + 0.5 + (NUM[0] - 0.5) * GUST.jitter) * S + W.dx * along;
    hash(i, j, n, 7); P.z = (j + 0.5 + (NUM[0] - 0.5) * GUST.jitter) * S + W.dz * along;
    hash(i, j, n, 5); P.r = S * (GUST.radius[0] + (GUST.radius[1] - GUST.radius[0]) * NUM[0]);
    hash(i, j, n, 4); P.a = (0.55 + 0.45 * NUM[0]) * env;
    if (G.land) { const a = i - KW.i, b = j - KW.j; if (a >= 0 && b >= 0 && a < GUST_N && b < GUST_N) P.a *= kLand[b * GUST_N + a]; }
    return P;
  }
  // How much of a paw reaches (x, z): 1 at its middle, 0 at its edge.
  function shape(x, z) {
    const rx = x - P.x, rz = z - P.z, al = (rx * W.dx + rz * W.dz) / (P.r * GUST.stretch), ac = (rx * W.dz - rz * W.dx) / P.r; P.c = ac;   // (+ = to the side the wind's direction grows toward)
    const q = 1 - (al * al + ac * ac);
    return q > 0 ? q * q : 0;
  }
  // The water's streaks inside a paw are a noise read across and down the paws' wind at GUST_STREAK cells per metre; uGustQ
  // is the origin in that noise, wrapped into the lattice's period (origin.js nzWrap; exactly 0 at home).
  function originQ() {
    if (ORIGIN.x === 0 && ORIGIN.z === 0) { uniforms.uGustQ.value.set(0, 0); return; }
    const ux = Math.fround(uniforms.uGustDir.value.x), uz = Math.fround(uniforms.uGustDir.value.y);   // (as the shader has uGustDir)
    const [a, b] = GUST_STREAK;
    uniforms.uGustQ.value.set(nzWrap(Math.fround(a) * (ORIGIN.x * uz - ORIGIN.z * ux), nzPeriod(a)), nzWrap(Math.fround(b) * (ORIGIN.x * ux + ORIGIN.z * uz), nzPeriod(b)));
  }
  // The origin moved (origin.js): the paws stay where they are in the world; the window the water reads moves by (-dx, -dz).
  const offShift = onShift((dx, dz) => { uniforms.uGustWin.value.x -= dx; uniforms.uGustWin.value.y -= dz; originQ(); }, 'gusts');
  const G = {
    uniforms, offShift, turn: 0, land: null,
    get strength() { return W.strength; },
    update(t, windDir, windSpeed, strength, fx, fz) {
      W.dx = Math.sin(windDir); W.dz = Math.cos(windDir);
      const el = t - W.lastT;
      W.speed = el > 0 && el < 1 ? W.speed + (windSpeed - W.speed) * Math.min(1, el / GUST.smooth) : windSpeed;
      W.lastT = t; W.strength = Math.max(0, strength);
      const gx = fx + ORIGIN.x, gz = fz + ORIGIN.z;   // (global)
      const i0 = Math.floor(gx / S) - GUST_N / 2, j0 = Math.floor(gz / S) - GUST_N / 2, ox = i0 * S, oz = j0 * S;
      if (G.land) {   // the paws near enough to be told from the water (800 m): a row of cells a frame, or all of them in a new window
        const H = GUST_N / 2, all = KW.i !== i0 || KW.j !== j0, r = KW.r = (KW.r + 1) % 7;
        if (all) kLand.fill(1); KW.i = i0; KW.j = j0;
        for (let b = H - 3; b <= H + 3; b++) if (all || b - H + 3 === r) for (let a = H - 3; a <= H + 3; a++) {
          const k = G.land((i0 + a + 0.5) * S - ORIGIN.x, (j0 + b + 0.5) * S - ORIGIN.z, windDir);
          kLand[b * GUST_N + a] = k === 1 ? 1 : sstep(0.5, 0.98, k) * Math.max(1, k);
        }
      }
      for (let b = 0, o = 0; b < GUST_N; b++) for (let a = 0; a < GUST_N; a++, o += 4) {
        paw(i0 + a, j0 + b, t);
        data[o] = P.x - ox; data[o + 1] = P.z - oz; data[o + 2] = P.r; data[o + 3] = P.a * W.strength;
      }
      tex.needsUpdate = true;
      uniforms.uGustWin.value.set(ox - ORIGIN.x, oz - ORIGIN.z, S, GUST_N);   // the window's corner, local
      uniforms.uGustDir.value.set(W.dx, W.dz, GUST.dark); uniforms.uGustT.value = t;
      originQ();
    },
    /** Relative extra wind at a (local) point (0 = none). Exactly 0 wherever no paw is, and everywhere at strength 0. */
    at(x, z, t) {
      G.turn = 0; if (W.strength <= 0) return 0;
      x += ORIGIN.x; z += ORIGIN.z;   // (global)
      const ci = Math.floor(x / S), cj = Math.floor(z / S);
      let g = 0, f = 0;
      for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
        paw(i, j, t);
        if (P.a > 0) { const s = P.a * W.strength * shape(x, z); g += s; f += s * P.c; }
      }
      if (f !== 0) G.turn = GUST.fan * f / Math.max(1, g);
      return GUST.peak * Math.min(1, g);
    },
  };
  return G;
}

// The same field on the GPU: twGust(world xz) = the CPU's at() / GUST.peak (0..1).
export const GUST_GLSL = /* glsl */`
  uniform sampler2D uGustTex;
  uniform vec4 uGustWin;
  uniform vec3 uGustDir;
  uniform float uGustT;
  uniform vec2 uGustQ;
  float twGust(vec2 w) {
    vec2 q = (w - uGustWin.xy) / uGustWin.z, c = floor(q), rel = w - uGustWin.xy;
    float g = 0.0, stretch = ${GUST.stretch.toFixed(3)};
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 cell = c + vec2(float(i), float(j));
      if (cell.x < 0.0 || cell.y < 0.0 || cell.x >= uGustWin.w || cell.y >= uGustWin.w) continue;
      vec4 P = texture2D(uGustTex, (cell + 0.5) / uGustWin.w);
      if (P.w <= 0.0) continue;
      vec2 r = rel - P.xy;
      float al = dot(r, uGustDir.xy) / (P.z * stretch), ac = (r.x * uGustDir.y - r.y * uGustDir.x) / P.z;
      float s = max(1.0 - (al * al + ac * ac), 0.0);
      g += P.w * s * s;
    }
    return min(g, 1.0);
  }`;

// Tidewright: the sea surface's fine detail (Phase 9 wave 2, the sea surface pass). The long waves (ocean.js WAVES) give the
// sea its swell and the sailing its motion; this adds what is too small to be geometry and is look only: the wind's chop
// and ripples as a slope field, the lace of old foam and a patch noise that breaks foam up. It is one texture made in code at
// load (no file to fetch), tileable, mipmapped (so it calms to its mean with distance and never shimmers), read twice per
// water pixel at two scales and two angles that never line up, so the repeat is not seen.
//   const tex = makeSeaDetailTexture()          // RGBA8: r, g the slope across and down the wind; b the foam lace; a patch noise
//   SEA_DETAIL_GLSL                              // the water shader's helpers (twSeaDetail, twChopRms)
//   seaDetailUniforms(tex)                       // { uSeaDetail, uDetailK }: uDetailK 0 switches it all off (Low quality)
//   chopRms(windK)                               // the chop's slope (rms) at a wind (1 = the fair 7 m/s breeze), as the shader has it
// Cost: 3 texture reads per water pixel (2 for the chop, 1 for the lace), 1 more where wind streaks show (from about 15 kn); no
// triangles, no draw calls. The sailing never reads any of it (heightAt and the trace are untouched).
import * as THREE from 'three';

// All the numbers in one place.
export const SEA_DETAIL = {
  size: 256,              // texels a side
  waves: 44,              // wave components summed into the slope field
  kMin: 3, kMax: 30,      // their wave numbers, cycles per tile (so with tileA 7.4 m: wavelengths from 2.5 m down to 0.25 m)
  spread: 3,              // directional spreading round the downwind direction (cos^spread): chop runs mostly with the wind
  upwind: 0.18,           // share of components running against the wind (a real chop is not all one way)
  slopeK: 3.2,            // the slope field is stored as s / (slopeK * rms), clamped: about 0.4% of texels clip
  laceCells: 16,          // foam lace: cells a side (tileA / 16: lace about 0.45 m across)
  seed: 31337,
  tileA: 7.4, tileB: 2.9, // metres per repeat of the two layers
  laceTile: 19,           // m per repeat of the foam lace (cells about 1.2 m across)
  streakTile: [26, 420],  // m per repeat across and down the wind of the storm streaks (the lace drawn out 16 to 1: lines about 1.6 m apart, 26 m long)
  rotB: 0.61,             // layer B is turned this far (rad) from the wind, so the two never repeat together
  speedA: 1.25, speedB: 0.7,   // m/s the layers drift downwind (about the speed of a 1 m and a 0.3 m wave)
  shareB: 0.55,           // how much of the fine layer is added to the coarse one
  rmsCalm: 0.012, rmsFair: 0.07, rmsGale: 0.15,   // chop slope (rms) in a flat calm, at the fair breeze (uWind 1), and at a gale (uWind 2.4 and up)
  farFade: [90, 420],     // m: the chop fades out of the shading between these distances (the mipmaps already calm it)
  bandShare: 0.45,        // how much of the chop the toon bands read (breaks up the wave set's lattice)
  glintCut: 0.9991,       // a facet glints where its normal is within acos(glintCut) (about 2.4 deg) of the half vector
  glintCutNight: 0.9972,  // under the moon the cut is wider: the moon road is broad for its height
  glintGain: 1.35,        // the glint facets see the chop this much steeper (the finest ripples the texture cannot hold)
};

// Small seeded random (the texture is the same every load).
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

/** The chop's rms slope at wind k (uWind: 1 = the fair 7 m/s breeze), exactly as the shader computes it. */
export function chopRms(k) {
  const D = SEA_DETAIL, sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return D.rmsCalm + (D.rmsFair - D.rmsCalm) * sstep(0.12, 1.0, k) + (D.rmsGale - D.rmsFair) * sstep(1.0, 2.4, k);
}

/** Build the raw fields (Float32: slope x, slope y, lace, patch), size*size each. Separate from the texture so tests can read it. */
export function seaDetailFields(D = SEA_DETAIL) {
  const N = D.size, r = rng(D.seed), n2 = N * N;
  const sx = new Float32Array(n2), sy = new Float32Array(n2), lace = new Float32Array(n2), patch = new Float32Array(n2);
  // Slope field: a sum of waves with whole-number wave vectors on the tile (so it repeats seamlessly). Amplitude falls as
  // k^-2 (a wind sea's height spectrum), so each wave's slope falls as k^-1; directions cluster round downwind (+y).
  const W = [];
  while (W.length < D.waves) {
    const k = D.kMin * Math.pow(D.kMax / D.kMin, r());
    let th = (r() - 0.5) * Math.PI;                               // -90 .. 90 deg off downwind
    const keep = Math.pow(Math.cos(th), D.spread);
    if (r() > keep) continue;
    if (r() < D.upwind) th += Math.PI;
    const m = Math.round(k * Math.sin(th)), n = Math.round(k * Math.cos(th));
    if (m === 0 && n === 0) continue;
    const kk = Math.hypot(m, n);
    W.push({ m, n, a: 1 / (kk * kk), ph: r() * Math.PI * 2 });
  }
  // cos tables per wave would be large; the direct sum is about 3 M cos at load (tens of ms), done once.
  for (const w of W) {
    const ax = w.a * 2 * Math.PI * w.m, ay = w.a * 2 * Math.PI * w.n;
    for (let j = 0; j < N; j++) {
      const v = (j + 0.5) / N, base = 2 * Math.PI * w.n * v + w.ph;
      for (let i = 0; i < N; i++) {
        const c = Math.cos(2 * Math.PI * w.m * (i + 0.5) / N + base), o = j * N + i;
        sx[o] += ax * c; sy[o] += ay * c;
      }
    }
  }
  // Foam lace: the borders of tiled cells (Worley F2 - F1), so old foam reads as a net of thin threads round open water.
  const C = D.laceCells, pts = new Float32Array(C * C * 2);
  for (let i = 0; i < C * C; i++) { pts[i * 2] = r(); pts[i * 2 + 1] = r(); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N * C, y = (j + 0.5) / N * C, xi = Math.floor(x), yi = Math.floor(y);
    let f1 = 9, f2 = 9;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx, cy = yi + dy, wx = ((cx % C) + C) % C, wy = ((cy % C) + C) % C, p = (wy * C + wx) * 2;
      const d = Math.hypot(cx + pts[p] - x, cy + pts[p + 1] - y);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    lace[j * N + i] = Math.min(1, (f2 - f1) * 1.6);   // 0 on a thread, rising into the open middle of a cell
  }
  // Patch noise: two octaves of tiled value noise (4 and 8 cells), for breaking foam and streaks into stretches.
  const val = (L, Cn, x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % Cn) + Cn) % Cn, x1 = (x0 + 1) % Cn, y0 = ((yi % Cn) + Cn) % Cn, y1 = (y0 + 1) % Cn;
    const a = L[y0 * Cn + x0] + (L[y0 * Cn + x1] - L[y0 * Cn + x0]) * fx, b = L[y1 * Cn + x0] + (L[y1 * Cn + x1] - L[y1 * Cn + x0]) * fx;
    return a + (b - a) * fy;
  };
  const L4 = Float32Array.from({ length: 16 }, r), L8 = Float32Array.from({ length: 64 }, r);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, v = (j + 0.5) / N;
    patch[j * N + i] = val(L4, 4, u * 4, v * 4) * 0.65 + val(L8, 8, u * 8, v * 8) * 0.35;
  }
  // normalise the slope to unit rms (the shader scales it by the wind)
  let s2 = 0; for (let o = 0; o < n2; o++) s2 += sx[o] * sx[o] + sy[o] * sy[o];
  const rms = Math.sqrt(s2 / (2 * n2)) || 1;
  for (let o = 0; o < n2; o++) { sx[o] /= rms; sy[o] /= rms; }
  return { N, sx, sy, lace, patch, waves: W.length };
}

/** The texture the water reads (RGBA8, repeat, mipmapped). */
export function makeSeaDetailTexture(D = SEA_DETAIL) {
  const F = seaDetailFields(D), N = F.N, data = new Uint8Array(N * N * 4), q = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
  for (let o = 0; o < N * N; o++) {
    data[o * 4] = q(0.5 + 0.5 * Math.max(-1, Math.min(1, F.sx[o] / D.slopeK)));
    data[o * 4 + 1] = q(0.5 + 0.5 * Math.max(-1, Math.min(1, F.sy[o] / D.slopeK)));
    data[o * 4 + 2] = q(F.lace[o]);
    data[o * 4 + 3] = q(F.patch[o]);
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 4; tex.name = 'tw-sea-detail'; tex.needsUpdate = true;
  return tex;
}

/** Uniforms to spread into the water material. uDetailK: 1 on, 0 off (Low quality: the water falls back to its plain look). */
export function seaDetailUniforms(tex = null) {
  return { uSeaDetail: { value: tex }, uDetailK: { value: tex ? 1 : 0 }, uSdOrg: { value: new THREE.Vector4() } };
}

const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
const D = SEA_DETAIL;
// twSeaDetail(p, wd, t): p world xz, wd the unit downwind direction, t time. Returns xy: the chop's slope in world axes at unit
// rms (scale it by twChopRms), z: lace (0 on a thread), w: patch noise 0..1. twChopRms(k): the rms for wind k (as chopRms).
export const SEA_DETAIL_GLSL = /* glsl */`
  uniform sampler2D uSeaDetail; uniform float uDetailK;
  uniform vec4 uSdOrg;   // the moving origin (origin.js) in the two layers' frames, mod their tiles (m; ocean.js works it out; 0 at home)
  float twChopRms(float k) {
    return ${f(D.rmsCalm)} + ${f(D.rmsFair - D.rmsCalm)} * smoothstep(0.12, 1.0, k) + ${f(D.rmsGale - D.rmsFair)} * smoothstep(1.0, 2.4, k);
  }
  vec4 twSeaDetail(vec2 p, vec2 wd, float t) {
    vec2 pr = vec2(wd.y, -wd.x);
    vec2 q = vec2(dot(p, pr), dot(p, wd));                                   // across, down the wind
    vec4 a = texture2D(uSeaDetail, (q + uSdOrg.xy - vec2(0.0, t * ${f(D.speedA)})) / ${f(D.tileA)});
    const float cb = ${Math.cos(D.rotB).toFixed(5)}, sb = ${Math.sin(D.rotB).toFixed(5)};
    vec2 qb = vec2(cb * q.x - sb * q.y, sb * q.x + cb * q.y) + uSdOrg.zw;
    vec4 b = texture2D(uSeaDetail, (qb - vec2(0.0, t * ${f(D.speedB)})) / ${f(D.tileB)} + vec2(0.37, 0.71));
    vec2 sa = (a.rg * 2.0 - 1.0) * ${f(D.slopeK)}, sbv = (b.rg * 2.0 - 1.0) * ${f(D.slopeK)};
    sbv = vec2(cb * sbv.x + sb * sbv.y, -sb * sbv.x + cb * sbv.y);           // back from the turned layer
    // the two layers' shares wander slowly, so neither one's repeat lines up across the sea
    float m = a.a;
    vec2 s = sa * (0.80 + 0.35 * m) + sbv * ${f(D.shareB)} * (1.25 - 0.6 * m);
    s *= ${(1 / Math.hypot(0.975, D.shareB * 0.95)).toFixed(4)};            // back to about unit rms
    return vec4(pr * s.x + wd * s.y, a.b, mix(a.a, b.a, 0.4));
  }
  // The foam lace at its own scale (x: 0 on a thread; y: patch noise there). q is (across, down the wind).
  vec2 twSeaLace(vec2 q, float t) {
    return texture2D(uSeaDetail, (q - vec2(0.0, t * ${f(D.speedA * 0.8)})) / ${f(D.laceTile)} + vec2(0.13, 0.52)).ba;
  }
  // Storm streaks: the lace stretched far down the wind, so its threads become long, branching lines of blown foam.
  vec2 twSeaStreak(vec2 q, float t) {
    return texture2D(uSeaDetail, vec2(q.x / ${f(D.streakTile[0])}, (q.y - t * ${f(D.speedA * 2.0)}) / ${f(D.streakTile[1])}) + vec2(0.61, 0.29)).ba;
  }
`;

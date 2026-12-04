// Tidewright: ocean surface, wind and the sailing boat.
// Conventions (shared.js): y up, sea level y = 0, metres, direction angle a = (sin a, 0, cos a).
import * as THREE from 'three';
import { PALETTE, SHARED, LAMP_COUNT, makeToonMaterial } from './shared.js';
import { buildBoatModel, shapeSail, shapeStreamer, shapeTelltales, makeAnchorGear, makeChainSound, C as SHIP_C,
  MAST_Z, BOOM_Y, BOOM_LEN, MAST_TOP, BOW_Z, ROLLER, SHEET_BLOCK, SHEET_BOOM, REEF_LUFF } from './ship.js';

const TAU = Math.PI * 2;
const { clamp, lerp } = THREE.MathUtils;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ───────────────────────────── Time-of-day look ─────────────────────────────
// Uniforms shared by the water, wake, spray and sails. sky.js drives them; the defaults are the daytime look.
export const LOOK = {
  foam: { value: new THREE.Color(PALETTE.foam) },      // crest, shore and wake foam
  glint: { value: new THREE.Color(PALETTE.foam) },     // sun (or moon) glint colour
  skyCol: { value: new THREE.Color(PALETTE.sky) },     // sky colour reflected at grazing angles
  skyK: { value: 0 },                                   // how much sky reflection (0 by day)
  fogCol: { value: new THREE.Color(PALETTE.background) },
  fogNear: { value: 1e5 }, fogFar: { value: 2e5 },      // distance fog on the water (matches scene.fog)
  stars: { value: 0 },                                  // stars reflected in the water, 0..1
  bio: { value: 0 },                                    // bioluminescence, 0..1 (night)
  bioCol: { value: new THREE.Color('#5cffd8') },
  bioPts: { value: [new THREE.Vector4(), new THREE.Vector4()] },   // (x, z, radius, strength): the boat and a swimmer
  sailGlow: { value: 0.62 },                            // how self-lit the sail cloth is (low at night)
  spray: new THREE.Color(PALETTE.foam),                 // bow spray colour (the spray material uses this Color)
};

// ───────────────────────────── Wind ─────────────────────────────
const WIND_DIR = 0.8, WIND_SPEED = 7;
// Weather inputs (weather.js sets them through ocean.setWeather); the defaults are the fair-weather sea.
const WX = { windDir: WIND_DIR, windSpeed: WIND_SPEED, wave: 1, chop: 1 };
// Pure function of time: slow direction drift (about ±8°) and gusts (within ±25%).
function windAt(t, out) {
  out.dir = WX.windDir + 0.09 * Math.sin(t * TAU / 71) + 0.05 * Math.sin(t * TAU / 37 + 1.3);
  out.speed = WX.windSpeed * (1 + 0.14 * Math.sin(t * TAU / 53 + 0.6) + 0.07 * Math.sin(t * TAU / 17 + 2.1)
    + 0.04 * Math.sin(t * TAU / 6.1 + 4.0));
  return out;
}

// ───────────────────────────── Waves ─────────────────────────────
// One Gerstner set, used by both the shader and the CPU. [wavelength m, amplitude m, direction offset rad]
const SHARPNESS = 2.2;   // horizontal orbit radius / amplitude (stylised, pointier crests)
const WAVES = [[58, 0.34, 0.05], [37, 0.22, -0.26], [21, 0.14, 0.32], [12, 0.085, -0.12], [6.5, 0.045, 0.55]]
  .map(([L, A, off]) => {
    const k = TAU / L, a = WIND_DIR + off;
    return { dx: Math.sin(a), dz: Math.cos(a), k, A, w: Math.sqrt(9.81 * k), Ah: A * SHARPNESS };
  });
// Weather sea state. The fair-weather set above grows with WX.wave (long waves most), and three long storm swells
// (amplitude 0 in fair weather) join in above wave 1.3. SEA is the set the CPU samples: just WAVES until a storm builds.
const WAVE_GAIN = [0.55, 0.5, 0.4, 0.3, 0.2];
WAVES.forEach((w, i) => { w.A0 = w.A; w.gain = WAVE_GAIN[i]; w.small = i >= 3; });
const STORM_WAVES = [[150, 1.5, 0.18], [96, 1.0, -0.4], [70, 0.6, 0.62]].map(([L, A, off]) => {
  const k = TAU / L, a = WIND_DIR + off;
  return { dx: Math.sin(a), dz: Math.cos(a), k, A: 0, w: Math.sqrt(9.81 * k), Ah: 0, A0: A, storm: true };
});
const ALL_WAVES = [...WAVES, ...STORM_WAVES];
let SEA = WAVES;
function applySea() {
  const s = WX.wave, u = clamp((s - 1.3) / 2.5, 0, 1), sharp = SHARPNESS * (1 - 0.4 * u), small = 1 + 0.25 * (WX.chop - 1);
  for (const w of ALL_WAVES) {
    w.A = w.storm ? w.A0 * u : w.A0 * (s < 1 ? s : 1 + (s - 1) * w.gain) * (w.small ? small : 1);
    w.Ah = w.A * (w.storm ? 1.1 : sharp);
  }
  SEA = u > 0 ? ALL_WAVES : WAVES;
}
// One travelling rogue wave (weather.js, through ocean.setRogue): a steep-faced ridge that builds, runs and fades.
const ROGUE = { amp: 0, x: 0, z: 0, dx: 0, dz: 1, t0: 0, speed: 10, life: 20 };
const ROGUE_FRONT = 7, ROGUE_BACK = 14, ROGUE_WIDTH = 45, ROGUE_RISE = 6, ROGUE_FALL = 4;
function rogueAt(x, z, t) {
  const R = ROGUE, tau = t - R.t0;
  if (tau <= 0 || tau >= R.life) return 0;
  const rx = x - R.x, rz = z - R.z, s = rx * R.dx + rz * R.dz - R.speed * tau, l = rx * R.dz - rz * R.dx;
  const w = s > 0 ? ROGUE_FRONT : ROGUE_BACK;
  return R.amp * sstep(0, ROGUE_RISE, tau) * (1 - sstep(R.life - ROGUE_FALL, R.life, tau))
    * Math.exp(-(s * s) / (w * w) - (l * l) / (ROGUE_WIDTH * ROGUE_WIDTH));
}

// Find the undisplaced grid point that ends up above world (x, z). Returns it in _p.
const _p = { x: 0, z: 0 };
function solveSource(x, z, t) {
  let px = x, pz = z;
  for (let it = 0; it < 3; it++) {
    let ox = 0, oz = 0;
    for (const w of SEA) {
      const c = Math.cos(w.k * (w.dx * px + w.dz * pz) - w.w * t) * w.Ah;
      ox += w.dx * c; oz += w.dz * c;
    }
    px = x - ox; pz = z - oz;
  }
  _p.x = px; _p.z = pz;
}
function heightAt(x, z, t) {
  solveSource(x, z, t);
  let y = 0;
  for (const w of SEA) y += w.A * Math.sin(w.k * (w.dx * _p.x + w.dz * _p.z) - w.w * t);
  return ROGUE.amp > 0 ? y + rogueAt(x, z, t) : y;
}
function normalAt(x, z, t, out = new THREE.Vector3()) {
  solveSource(x, z, t);
  let jxx = 1, jzz = 1, jxz = 0, sx = 0, sz = 0;
  for (const w of SEA) {
    const f = w.k * (w.dx * _p.x + w.dz * _p.z) - w.w * t, s = Math.sin(f), c = Math.cos(f), q = w.k * w.Ah * s;
    jxx -= w.dx * w.dx * q; jzz -= w.dz * w.dz * q; jxz -= w.dx * w.dz * q;
    sx += w.dx * w.k * w.A * c; sz += w.dz * w.k * w.A * c;
  }
  // cross(dP/dz0, dP/dx0)
  return out.set(sz * jxz - jzz * sx, jzz * jxx - jxz * jxz, jxz * sx - sz * jxx).normalize();
}

const WAVE_GLSL = /* glsl */`
  #define NW ${ALL_WAVES.length}
  uniform vec4 uWaveA[NW];   // dir.x, dir.z, k, amplitude
  uniform vec2 uWaveB[NW];   // omega, horizontal amplitude
  uniform float uT;
  uniform vec4 uRogueA;      // rogue wave: start x, start z, dir.x, dir.z
  uniform vec4 uRogueB;      // start time, speed, amplitude (0 = none), life
`;

const WATER_VERT = /* glsl */`
  ${WAVE_GLSL}
  uniform vec3 uFocus;
  varying vec2 vP0;
  varying vec3 vWorld;
  varying vec3 vRogue;       // rogue wave: height 0..1, slope x, slope z
  void main() {
    vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
    vec2 p0 = wp.xz;
    float dist = length(p0 - uFocus.xz);
    for (int i = 0; i < NW; i++) {
      vec4 a = uWaveA[i]; vec2 b = uWaveB[i];
      // Short waves fade out of the geometry where the grid gets coarse (shading keeps them).
      float fade = 1.0 - smoothstep(10.0, 22.0, dist * a.z / 6.2832);
      float f = a.z * dot(a.xy, p0) - b.x * uT;
      wp.xz += a.xy * (b.y * cos(f) * fade);
      wp.y += a.w * sin(f) * fade;
    }
    vRogue = vec3(0.0);
    float rTau = uT - uRogueB.x;
    if (uRogueB.z > 0.0 && rTau > 0.0 && rTau < uRogueB.w) {
      vec2 rr = wp.xz - uRogueA.xy;
      float rs = dot(rr, uRogueA.zw) - uRogueB.y * rTau, rl = rr.x * uRogueA.w - rr.y * uRogueA.z;
      float rw = rs > 0.0 ? ${ROGUE_FRONT.toFixed(1)} : ${ROGUE_BACK.toFixed(1)};
      float rg = smoothstep(0.0, ${ROGUE_RISE.toFixed(1)}, rTau) * (1.0 - smoothstep(uRogueB.w - ${ROGUE_FALL.toFixed(1)}, uRogueB.w, rTau))
        * exp(-rs * rs / (rw * rw) - rl * rl / ${(ROGUE_WIDTH * ROGUE_WIDTH).toFixed(1)});
      float rh = uRogueB.z * rg;
      wp.y += rh;
      vRogue = vec3(rg, (uRogueA.zw * (-2.0 * rs / (rw * rw)) + vec2(uRogueA.w, -uRogueA.z) * (-2.0 * rl / ${(ROGUE_WIDTH * ROGUE_WIDTH).toFixed(1)})) * rh);
    }
    vP0 = p0; vWorld = wp;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }`;

const NOISE_GLSL = /* glsl */`
  float twHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float twNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(twHash(i), twHash(i + vec2(1, 0)), f.x), mix(twHash(i + vec2(0, 1)), twHash(i + vec2(1, 1)), f.x), f.y);
  }`;

const WATER_FRAG = /* glsl */`
  ${WAVE_GLSL}
  ${NOISE_GLSL}
  uniform vec3 uSun, uShallow, uMid, uDeep, uFoam;
  uniform float uDive, uChop, uRain, uCap, uMurk;   // weather: ripple strength (1), rain rings (0), extra whitecaps (0), opaque storm water (0)
  uniform sampler2D uDepthTex;
  uniform vec3 uDepthRect;   // centre x, centre z, size (0 = no depth data yet)
  uniform sampler2D uDepthTex2;
  uniform vec3 uDepthRect2;  // the coarse far map, used outside the near one
  uniform vec2 uWindDir;
  uniform vec3 uGlint, uSkyCol, uFogCol, uBioCol;
  uniform float uSkyK, uFogNear, uFogFar, uStars, uBio;
  uniform vec4 uBioPts[2];
  uniform vec4 uTwLampPos[${LAMP_COUNT}];
  uniform vec3 uTwLampCol[${LAMP_COUNT}];
  varying vec2 vP0;
  varying vec3 vWorld;
  varying vec3 vRogue;
  void main() {
    vec2 p = vP0;
    float jxx = 1.0, jzz = 1.0, jxz = 0.0, sx = 0.0, sz = 0.0, h = 0.0;
    for (int i = 0; i < NW; i++) {
      vec4 a = uWaveA[i]; vec2 b = uWaveB[i];
      float f = a.z * dot(a.xy, p) - b.x * uT, s = sin(f), c = cos(f), q = a.z * b.y * s;
      jxx -= a.x * a.x * q; jzz -= a.y * a.y * q; jxz -= a.x * a.y * q;
      sx += a.x * a.z * a.w * c; sz += a.y * a.z * a.w * c; h += a.w * s;
    }
    float pinch = 1.0 - (jxx * jzz - jxz * jxz);          // > 0 where the surface bunches up into crests

    // Fragment-only ripples: cat's-paw detail that gives the toon bands and glints something to bite on.
    float n1 = twNoise(p * 0.11 + uWindDir * uT * 0.35), n2 = twNoise(p * 0.9 - uWindDir * uT * 0.5);
    float gust = smoothstep(0.25, 0.75, twNoise(p * 0.018 - uWindDir * uT * 0.12));
    vec2 w1 = uWindDir, w2 = vec2(uWindDir.x * 0.6 - uWindDir.y * 0.8, uWindDir.y * 0.6 + uWindDir.x * 0.8);
    vec2 w3 = vec2(uWindDir.x * 0.75 + uWindDir.y * 0.66, uWindDir.y * 0.75 - uWindDir.x * 0.66);
    vec2 rip = w1 * cos(dot(w1, p) * 2.1 - uT * 2.6 + n1 * 5.0) + w2 * cos(dot(w2, p) * 3.3 - uT * 3.4 + n1 * 7.0) * 0.7
             + w3 * cos(dot(w3, p) * 1.25 - uT * 1.9 + n1 * 4.0) * 1.2;
    rip *= 0.02 * (0.5 + 0.8 * gust) * uChop;
    sx += vRogue.y; sz += vRogue.z;
    vec3 N = normalize(vec3(-(sx + rip.x), 1.0, -(sz + rip.y)));

    // Shallows from the baked depth map.
    float depth = 30.0;
    if (uDepthRect2.z > 0.0) {
      vec2 uv2 = (vWorld.xz - uDepthRect2.xy) / uDepthRect2.z + 0.5;
      vec2 e2 = abs(uv2 - 0.5);
      depth = mix(30.0, texture2D(uDepthTex2, uv2).r * 18.0 - 2.0, 1.0 - smoothstep(0.44, 0.5, max(e2.x, e2.y)));
    }
    if (uDepthRect.z > 0.0) {
      vec2 uv = (vWorld.xz - uDepthRect.xy) / uDepthRect.z + 0.5;
      vec2 e = abs(uv - 0.5);
      float inside = 1.0 - smoothstep(0.44, 0.5, max(e.x, e.y));
      depth = mix(depth, texture2D(uDepthTex, uv).r * 18.0 - 2.0, inside);
    }
    float shallow = 1.0 - smoothstep(0.0, 8.0, depth);

    // Toon bands from the slope facing the sun.
    float tilt = dot(N.xz, normalize(uSun.xz));
    float b1 = smoothstep(0.030, 0.042, tilt), b2 = smoothstep(0.085, 0.100, tilt), bd = smoothstep(0.035, 0.050, -tilt);
    vec3 col = mix(uMid, uShallow, clamp(0.22 + 0.6 * shallow + h * 0.25, 0.0, 1.0));
    col = mix(col, mix(uShallow, uFoam, 0.18), b1 * 0.55);   // highlight bands take the time-of-day foam colour (white by day)
    col = mix(col, mix(uShallow, uFoam, 0.50), b2 * 0.65);
    col = mix(col, mix(uDeep, uMid, 0.45), bd * 0.5);
    float alpha = 0.40 + b1 * 0.05 + b2 * 0.07 + bd * 0.08 - shallow * 0.12;

    // Stylised sun glint: hard-edged sparkles in a patch between the view reflection and the sun.
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 L = normalize(mix(reflect(-V, vec3(0.0, 1.0, 0.0)), uSun, 0.3));
    float lobe = pow(max(dot(N, normalize(V + L)), 0.0), 500.0);
    float tw = twNoise(p * 2.3 + uWindDir * uT * 0.8) * twNoise(p * 3.9 - uT * 0.6);
    float glint = smoothstep(0.49, 0.52, tw * (0.5 + 0.7 * lobe));

    // Crest foam, in two bands, broken up by noise.
    float fn = n2 * 0.6 + twNoise(p * 2.6 + uT * 0.15) * 0.4;
    float crest = pinch + (fn - 0.5) * 0.34 + h * 0.03 + uCap;
    float foam = smoothstep(0.33, 0.345, crest);
    float lace = smoothstep(0.285, 0.3, crest) * 0.4;
    // The rogue wave: dark steep faces, a breaking crest, lace streaming down its back.
    col = mix(col, uDeep, smoothstep(0.06, 0.4, length(vRogue.yz)) * 0.55);
    foam = max(foam, smoothstep(0.82, 0.88, vRogue.x + (fn - 0.5) * 0.22));
    lace = max(lace, smoothstep(0.5, 0.62, vRogue.x * (0.55 + 0.6 * n2)) * 0.5);
    if (uRain > 0.0) {   // rain rings, near the camera only
      float rk = uRain * (1.0 - smoothstep(22.0, 60.0, length(cameraPosition - vWorld)));
      if (rk > 0.0) {
        float ring = 0.0;
        for (int i = 0; i < 2; i++) {
          vec2 rp = vWorld.xz * (i == 0 ? 1.25 : 0.8) + float(i) * 17.3, rc = floor(rp);
          float rh = twHash(rc), ph = fract(uT * (1.2 + rh * 0.6) + rh * 7.0);
          vec2 ro = vec2(twHash(rc + 3.1), twHash(rc + 7.7)) * 0.4 + 0.3;
          ring += (1.0 - smoothstep(0.0, 0.04, abs(length(fract(rp) - ro) - ph * 0.3))) * (1.0 - ph) * step(rh, 0.25 + 0.75 * uRain);
        }
        lace = max(lace, min(ring, 1.0) * rk * 0.55);
      }
    }

    // Shoreline: lines of foam rolling in, plus a solid lip right at the edge.
    float sh = 1.0 - smoothstep(0.3, 3.2, depth);
    float roll = sin(depth * 2.4 + uT * 1.2 + n1 * 5.0) * 0.5 + 0.5;
    float shore = smoothstep(0.62, 0.7, roll + (fn - 0.5) * 0.5) * sh * step(-1.5, depth);
    shore = max(shore, (1.0 - smoothstep(0.12, 0.22, depth + (fn - 0.5) * 0.25)) * step(-1.5, depth));
    lace = max(lace, (1.0 - smoothstep(0.4, 0.55, depth + (fn - 0.5) * 0.4)) * step(-1.5, depth) * 0.45);
    foam = max(foam, shore);

    alpha = mix(alpha, 0.93, uMurk);
    alpha *= mix(1.0, 0.2, uDive);

    // Sky reflection at grazing angles (dawn, dusk and night colour the sea).
    vec3 R = reflect(-V, N);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    col = mix(col, uSkyCol, clamp(uSkyK * (0.45 + 1.5 * fres), 0.0, 0.8));
    // Stars reflected in the swell: sparse twinkling points looked up along the reflected ray.
    if (uStars > 0.0 && R.y > 0.05) {
      vec2 sp = R.xz / R.y * 34.0, cell = floor(sp);
      float hs = twHash(cell), star = step(0.975, hs) * (1.0 - smoothstep(0.08, 0.26, length(fract(sp) - 0.5)));
      col += vec3(0.85, 0.9, 1.0) * star * uStars * (0.55 + 0.45 * sin(uT * 3.0 + hs * 60.0)) * (1.0 - uDive * 0.7);
    }

    float white = max(foam, lace);
    col = mix(col, uFoam, white);
    col = mix(col, uGlint, glint * 0.9);
    white = max(white, glint * 0.9);
    alpha = max(alpha, white * mix(0.95, 0.32, uDive));

    // Lantern light: a soft pool under each lamp and a wobbly reflection streak toward the camera.
    vec3 lampAdd = vec3(0.0);
    for (int i = 0; i < ${LAMP_COUNT}; i++) {
      vec4 Lp = uTwLampPos[i];
      if (Lp.w <= 0.0) continue;
      vec3 d = Lp.xyz - vWorld; float dist = length(d);
      float pool = 1.0 - clamp(length(d.xz) / Lp.w, 0.0, 1.0);
      float spec = pow(max(dot(R, d / dist), 0.0), 60.0) * (1.0 - smoothstep(Lp.w, Lp.w * 5.0, dist));
      lampAdd += uTwLampCol[i] * (pool * pool * 0.45 + spec * (0.6 + 1.2 * tw));
    }
    col += lampAdd;
    alpha = max(alpha, clamp(dot(lampAdd, vec3(0.4)), 0.0, 0.85));

    // Bioluminescence: sparkles stirred up around the moving boat and swimmers, and a faint glow in the shore break.
    if (uBio > 0.0) {
      float spk = smoothstep(0.30, 0.42, twNoise(p * 2.4 + vec2(uT * 0.9, -uT * 0.6)) * twNoise(p * 5.3 - uT * 1.1));
      float bio = shore * 0.25 * (0.4 + spk);
      for (int i = 0; i < 2; i++) {
        vec4 B = uBioPts[i];
        if (B.w <= 0.0) continue;
        float f = 1.0 - smoothstep(B.z * 0.35, B.z, length(vWorld.xz - B.xy));
        bio += f * B.w * (spk * 1.3 + 0.12);
      }
      bio *= uBio;
      col += uBioCol * bio;
      alpha = max(alpha, clamp(bio, 0.0, 0.9));
    }

    // Distance haze, matching scene.fog.
    float fogK = smoothstep(uFogNear, uFogFar, length(cameraPosition - vWorld));
    col = mix(col, uFogCol, fogK);
    alpha = mix(alpha, 1.0, fogK);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Water mesh: a uniform 1 m grid over the middle 160 m, then square rings whose spacing doubles outward (2, 4, 8 m) out
// to 704 m, each ring stitched edge to edge to the next (no T-junctions, so no cracks under the waves). Every spacing
// divides the 8 m snap step. (Performance pass: the earlier rectilinear grid carried its 1 m rows all the way to the edge,
// about 346k triangles; this has the same spacing at every distance from the focus for about half of that.)
const GRID_SNAP = 8;
function squareLoop(a, s) { // points around the square of half-size a, spacing s, the same order buildWaterSkirt stitches
  const n = (2 * a) / s, pts = [];
  for (let k = 0; k < n; k++) pts.push(-a + k * s, -a); for (let k = 0; k < n; k++) pts.push(a, -a + k * s);
  for (let k = 0; k < n; k++) pts.push(a - k * s, a); for (let k = 0; k < n; k++) pts.push(-a, a - k * s);
  return pts;
}
function stitchLoops(pos, idx, inner, innerBase, outer) { // appends `outer` and the band of triangles between the two loops
  const outerBase = pos.length / 3, nI = inner.length / 2, nO = outer.length / 2;
  for (let i = 0; i < outer.length; i += 2) pos.push(outer[i], 0, outer[i + 1]);
  let i = 0, o = 0;
  while (i < nI || o < nO) {
    const I0 = innerBase + (i % nI), O0 = outerBase + (o % nO);
    if (o < nO && (i >= nI || (o + 1) / nO <= (i + 1) / nI)) { idx.push(I0, outerBase + ((o + 1) % nO), O0); o++; }
    else { idx.push(I0, innerBase + ((i + 1) % nI), O0); i++; }
  }
  return outerBase;
}
function buildWaterGeometry() {
  const H = 80, pos = [], idx = [], n = 2 * H + 1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pos.push(-H + i, 0, -H + j);
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
    idx.push(a, d, b, b, d, e);
  }
  let inner = squareLoop(H, 1), innerBase = pos.length / 3;
  for (let k = 0; k < inner.length; k += 2) pos.push(inner[k], 0, inner[k + 1]);   // the grid's edge again, in loop order
  let a = H;
  for (const [s, end] of [[2, 160], [4, 320], [8, 704]]) {
    while (a < end) { a += s; const outer = squareLoop(a, s); innerBase = stitchLoops(pos, idx, inner, innerBase, outer); inner = outer; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

// The water grid split into pieces for frustum culling: the middle +-40 m square (always in view: the camera is near
// the focus) and 12 angular sectors in three rings (40-160, 160-320, 320-704 m) for the rest. They share the full grid's vertex buffer; each has its own index and a
// bounding sphere padded for the wave displacement.
function splitWater(full, R0 = 40, NS = 12, RINGS = [160, 320]) {
  const P = full.attributes.position, I = full.index.array, NR = RINGS.length + 1, parts = Array.from({ length: NS * NR + 1 }, () => []);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const cx = (P.getX(a) + P.getX(b) + P.getX(c)) / 3, cz = (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3, r = Math.max(Math.abs(cx), Math.abs(cz));
    let ring = 0; while (ring < RINGS.length && r > RINGS[ring]) ring++;
    const k = r < R0 ? NS * NR : ring * NS + Math.min(NS - 1, Math.floor((Math.atan2(cz, cx) / (2 * Math.PI) + 0.5) * NS));
    parts[k].push(a, b, c);
  }
  return parts.filter((idx) => idx.length).map((idx) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', P); g.setIndex(idx);
    const box = new THREE.Box3(), v = new THREE.Vector3();   // over this piece's vertices only (not the shared buffer's)
    for (let i = 0; i < idx.length; i++) box.expandByPoint(v.fromBufferAttribute(P, idx[i]));
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 30;   // waves (and a rogue wave) move vertices a few metres
    return g;
  });
}

// Far water (Phase 3 world): square rings from the grid's edge (704 m, 8 m spacing) out to 8 km, the spacing doubling
// ring by ring and stitched edge to edge, so the sea reaches the horizon for a few thousand triangles.
function buildWaterSkirt() {
  const rings = [[704, 8], [800, 16], [1024, 32], [1408, 64], [2048, 128], [3072, 256], [4608, 512], [8192, 1024]];
  const loop = (a, s) => { const n = (2 * a) / s, pts = [];
    for (let k = 0; k < n; k++) pts.push(-a + k * s, -a); for (let k = 0; k < n; k++) pts.push(a, -a + k * s);
    for (let k = 0; k < n; k++) pts.push(a - k * s, a); for (let k = 0; k < n; k++) pts.push(-a, a - k * s);
    return pts; };
  const pos = [], idx = [];
  let inner = loop(...rings[0]), innerBase = 0;
  for (let i = 0; i < inner.length; i += 2) pos.push(inner[i], 0, inner[i + 1]);
  for (let r = 1; r < rings.length; r++) {
    const outer = loop(...rings[r]), outerBase = pos.length / 3, nI = inner.length / 2, nO = outer.length / 2;
    for (let i = 0; i < outer.length; i += 2) pos.push(outer[i], 0, outer[i + 1]);
    let i = 0, o = 0;
    while (i < nI || o < nO) {
      const I0 = innerBase + (i % nI), O0 = outerBase + (o % nO);
      if (o < nO && (i >= nI || (o + 1) / nO <= (i + 1) / nI)) { idx.push(I0, outerBase + ((o + 1) % nO), O0); o++; }
      else { idx.push(I0, innerBase + ((i + 1) % nI), O0); i++; }
    }
    inner = outer; innerBase = outerBase;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

// Depth map: world.groundAt baked into a small texture around the boat, refreshed a few rows per frame.
const DEPTH_N0 = 192, DEPTH_CELL0 = 3, DEPTH_REBAKE0 = 60, DEPTH_ROWS0 = 12;
// Far depth map (Phase 3 world): 24 m cells over 4.6 km so distant islands get their shallows and surf too.
const FAR_N = 192, FAR_CELL = 24, FAR_REBAKE = 600, FAR_ROWS = 6;
function createDepthMap(uniforms, DEPTH_N = DEPTH_N0, DEPTH_CELL = DEPTH_CELL0, DEPTH_REBAKE = DEPTH_REBAKE0, DEPTH_ROWS = DEPTH_ROWS0, key = '') {
  const DEPTH_SIZE = DEPTH_N * DEPTH_CELL;
  const tex = new THREE.DataTexture(new Uint8Array(DEPTH_N * DEPTH_N).fill(255), DEPTH_N, DEPTH_N, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  uniforms['uDepthTex' + key].value = tex;
  const back = new Uint8Array(DEPTH_N * DEPTH_N);
  let world = null, cx = 0, cz = 0, nx = 0, nz = 0, row = -1, baked = false;
  const bakeRows = (count) => {
    for (let end = Math.min(DEPTH_N, row + count); row < end; row++) {
      const z = nz + (row + 0.5 - DEPTH_N / 2) * DEPTH_CELL;
      for (let i = 0; i < DEPTH_N; i++) {
        const d = -world.groundAt(nx + (i + 0.5 - DEPTH_N / 2) * DEPTH_CELL, z);
        back[row * DEPTH_N + i] = clamp((d + 2) / 18, 0, 1) * 255;
      }
    }
    if (row >= DEPTH_N) {   // finished: publish
      tex.image.data.set(back); tex.needsUpdate = true;
      cx = nx; cz = nz; row = -1; baked = true;
      uniforms['uDepthRect' + key].value.set(cx, cz, DEPTH_SIZE);
    }
  };
  return {
    attach(w) { world = w; },
    update(focus) {
      if (!world || typeof world.groundAt !== 'function') return;
      if (row >= 0) { bakeRows(DEPTH_ROWS); return; }
      if (!baked || Math.abs(focus.x - cx) > DEPTH_REBAKE || Math.abs(focus.z - cz) > DEPTH_REBAKE) {
        nx = Math.round(focus.x / DEPTH_CELL) * DEPTH_CELL; nz = Math.round(focus.z / DEPTH_CELL) * DEPTH_CELL; row = 0;
        bakeRows(baked ? DEPTH_ROWS : DEPTH_N);   // first bake is done in one go
      }
    },
  };
}

export function createOcean(scene, world = null) {
  const wind = windAt(SHARED.time.value, { dir: WIND_DIR, speed: WIND_SPEED });
  const uniforms = {
    uWaveA: { value: ALL_WAVES.map((w) => new THREE.Vector4(w.dx, w.dz, w.k, w.A)) },
    uWaveB: { value: ALL_WAVES.map((w) => new THREE.Vector2(w.w, w.Ah)) },
    uT: { value: 0 }, uFocus: { value: new THREE.Vector3() },
    uRogueA: { value: new THREE.Vector4(0, 0, 0, 1) }, uRogueB: { value: new THREE.Vector4(0, 10, 0, 20) },
    uChop: { value: 1 }, uRain: { value: 0 }, uCap: { value: 0 }, uMurk: { value: 0 },
    uSun: SHARED.sunDir, uDive: SHARED.diveMix,
    uShallow: { value: new THREE.Color(PALETTE.shallow) }, uMid: { value: new THREE.Color(PALETTE.mid) },
    uDeep: { value: new THREE.Color(PALETTE.deep) }, uFoam: LOOK.foam,
    uDepthTex: { value: null }, uDepthRect: { value: new THREE.Vector3(0, 0, 0) },
    uDepthTex2: { value: null }, uDepthRect2: { value: new THREE.Vector3(0, 0, 0) },
    uWindDir: { value: new THREE.Vector2(Math.sin(WIND_DIR), Math.cos(WIND_DIR)) },
    uGlint: LOOK.glint, uSkyCol: LOOK.skyCol, uSkyK: LOOK.skyK, uFogCol: LOOK.fogCol, uFogNear: LOOK.fogNear, uFogFar: LOOK.fogFar,
    uStars: LOOK.stars, uBio: LOOK.bio, uBioCol: LOOK.bioCol, uBioPts: LOOK.bioPts,
    uTwLampPos: SHARED.lampPos, uTwLampCol: SHARED.lampCol,
  };
  const depthMap = createDepthMap(uniforms), farDepth = createDepthMap(uniforms, FAR_N, FAR_CELL, FAR_REBAKE, FAR_ROWS, '2');
  if (world) { depthMap.attach(world); farDepth.attach(world); }
  const mesh = new THREE.Mesh(buildWaterGeometry(), new THREE.ShaderMaterial({
    uniforms, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, transparent: true, depthWrite: false,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.name = 'tw-water';
  // Performance: the full grid stays on ocean.mesh (dive.js draws its underside from mesh.geometry) but is not drawn
  // itself (layer 31); it is drawn as an always-on middle square plus 36 pieces that frustum culling can skip.
  for (const t of splitWater(mesh.geometry)) { const m = new THREE.Mesh(t, mesh.material); m.renderOrder = 1; m.name = 'tw-water-part'; mesh.add(m); }
  mesh.layers.set(31);
  { const skirt = new THREE.Mesh(buildWaterSkirt(), mesh.material); skirt.frustumCulled = false; skirt.renderOrder = 1; skirt.name = 'tw-water-far'; mesh.add(skirt); }
  scene.add(mesh);
  return {
    wind, mesh, heightAt, normalAt,
    uniforms, look: LOOK,                      // sky.js drives uShallow / uMid / uDeep and LOOK through these
    windAt: (t) => windAt(t, wind),            // also refreshes ocean.wind
    attachWorld: (w) => { depthMap.attach(w); farDepth.attach(w); },   // createBoat calls this so shoreline foam knows the seabed
    // Weather hooks (weather.js). setWeather: wind base direction (rad, blowing TOWARD, as wind.dir) and speed (m/s; the gusts of windAt
    // stay on top), wave (1 = fair-weather swell; scales the Gerstner set on GPU and CPU alike, so the boat and swimmers
    // ride it), chop (1 = normal ripples), rain 0..1 (rain rings), cap (extra whitecaps, 0), murk 0..1 (grey, opaque
    // storm water). Every field is optional.
    weather: WX,
    setWeather(o) {
      if (Number.isFinite(o.windDir)) WX.windDir = o.windDir;
      if (Number.isFinite(o.windSpeed)) WX.windSpeed = Math.max(0, o.windSpeed);
      if (Number.isFinite(o.rain)) uniforms.uRain.value = clamp(o.rain, 0, 1);
      if (Number.isFinite(o.cap)) uniforms.uCap.value = clamp(o.cap, -0.3, 0.3);
      if (Number.isFinite(o.murk)) uniforms.uMurk.value = clamp(o.murk, 0, 1);
      const wave = Number.isFinite(o.wave) ? clamp(o.wave, 0.3, 4) : WX.wave, chop = Number.isFinite(o.chop) ? clamp(o.chop, 0, 4) : WX.chop;
      if (wave === WX.wave && chop === WX.chop) return;
      WX.wave = wave; WX.chop = chop; uniforms.uChop.value = chop;
      applySea();
      for (let i = 0; i < ALL_WAVES.length; i++) { uniforms.uWaveA.value[i].w = ALL_WAVES[i].A; uniforms.uWaveB.value[i].y = ALL_WAVES[i].Ah; }
    },
    // setRogue({ x, z, dx, dz, t0, speed, amp, life }): one big wave starting at (x, z) at time t0, running along (dx, dz).
    // setRogue(null) clears it. heightAt includes it.
    rogue: ROGUE,
    setRogue(r) {
      if (!r) { ROGUE.amp = 0; uniforms.uRogueB.value.z = 0; return; }
      const l = Math.hypot(r.dx, r.dz) || 1;
      ROGUE.x = r.x; ROGUE.z = r.z; ROGUE.dx = r.dx / l; ROGUE.dz = r.dz / l; ROGUE.t0 = r.t0;
      ROGUE.speed = r.speed ?? 10; ROGUE.amp = Math.max(0, r.amp); ROGUE.life = r.life ?? 20;
      uniforms.uRogueA.value.set(ROGUE.x, ROGUE.z, ROGUE.dx, ROGUE.dz); uniforms.uRogueB.value.set(ROGUE.t0, ROGUE.speed, ROGUE.amp, ROGUE.life);
    },
    rogueAt,
    update(t, focus) {
      windAt(t, wind);
      uniforms.uT.value = t;
      uniforms.uFocus.value.copy(focus);
      mesh.position.set(Math.round(focus.x / GRID_SNAP) * GRID_SNAP, 0, Math.round(focus.z / GRID_SNAP) * GRID_SNAP);
      depthMap.update(focus); farDepth.update(focus);
    },
  };
}

// ───────────────────────────── Boat model ─────────────────────────────
// The hull, deck, rig, sails, anchor gear and the chain sound are built in ship.js. createBoat below sails her.
const REEF_AREA = [1, 0.8, 0.6, 0.38];     // sail area left at each reef (0 = full sail)
const JIB_ROLL = [1, 1, 0.6, 0];           // how much of the jib is unrolled at each reef

// ───────────────────────────── Wake + spray ─────────────────────────────
const WAKE_MAX = 150, WAKE_LIFE = 9, WAKE_ARMS = 6, WAKE_STEP = 0.5;   // the V arms fade in 6 s, the foam trail lingers for 9
function createWake(scene, ocean) {
  const pos = new Float32Array(WAKE_MAX * 6), dat = new Float32Array(WAKE_MAX * 8), idx = [];
  for (let i = 0; i < WAKE_MAX - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aData', new THREE.BufferAttribute(dat, 4));   // across (-1..1), age (0..1), strength, distance from bow
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uFoam: LOOK.foam, uDive: SHARED.diveMix, uT: SHARED.time, uBio: LOOK.bio, uBioCol: LOOK.bioCol },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute vec4 aData; varying vec4 vData; varying vec2 vW;
      void main() { vData = aData; vW = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      ${NOISE_GLSL}
      uniform vec3 uFoam, uBioCol; uniform float uDive, uT, uBio; varying vec4 vData; varying vec2 vW;
      void main() {
        float u = abs(vData.x), life = vData.y, d = vData.w;
        float age = min(1.0, life * ${(WAKE_LIFE / WAKE_ARMS).toFixed(3)});              // the arms and the churn keep their old timing
        float n = twNoise(vW * 1.6) * 0.6 + twNoise(vW * 4.3 + uT * 0.2) * 0.4;
        float edge = smoothstep(0.42, 0.8, u) * (1.0 - smoothstep(0.9, 1.0, u));          // the two arms of the V
        float churn = smoothstep(6.4, 8.0, d) * (1.0 - u * u) * (1.0 - age) * (1.0 - age);   // bubbly water astern
        float m = max(edge * (1.0 - age * 0.7), churn * 1.15) * vData.z * (1.0 - smoothstep(0.75, 1.0, age));
        float solid = smoothstep(n * 0.62 + 0.10, n * 0.62 + 0.15, m);
        float lace = smoothstep(n * 0.62 - 0.08, n * 0.62 - 0.04, m) * 0.4;
        // Foam trail: broken lace down the middle of the track that outlives the arms, wider and denser at speed.
        float n2 = twNoise(vW * 0.85 + 7.0) * 0.6 + twNoise(vW * 2.9 - uT * 0.12) * 0.4;
        float tr = (1.0 - smoothstep(0.12, 0.34 + 0.3 * vData.z, u)) * smoothstep(5.5, 10.0, d) * (1.0 - life) * (1.0 - life) * vData.z;
        float trail = smoothstep(n2 * 0.8 + 0.06, n2 * 0.8 + 0.12, tr) * 0.42;
        float a = max(max(solid, lace), trail) * mix(0.92, 0.4, uDive);
        vec3 col = uFoam;
        if (uBio > 0.0) {   // at night the churned water glows: teal light with brighter sparks
          float spk = smoothstep(0.30, 0.42, twNoise(vW * 3.1 + uT * 0.8) * twNoise(vW * 6.7 - uT * 1.4));
          col = mix(uFoam, uBioCol * (0.8 + 0.9 * spk), uBio * (0.45 + 0.55 * spk));
          a = max(a, uBio * spk * smoothstep(0.02, 0.2, max(m, tr)) * 0.95);
        }
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh);

  const trail = [];   // newest first: { x, z, lx, lz, t, s }
  const pool = [];    // recycled samples, so a moving boat allocates nothing
  const width = (d) => 1.05 * (1 - Math.exp(-d / 1.4)) + 0.13 * Math.max(0, d - 4);
  let n = 0, d = 0, px = 0, pz = 0;
  function put(t, x, z, kx, kz, age, s) {
    d += Math.hypot(x - px, z - pz); px = x; pz = z;
    const w = width(d);
    for (let side = 1; side >= -1; side -= 2) {
      const o = n * 2 + (side > 0 ? 0 : 1), vx = x + kx * w * side, vz = z + kz * w * side;
      pos[o * 3] = vx; pos[o * 3 + 1] = ocean.heightAt(vx, vz, t) + 0.05; pos[o * 3 + 2] = vz;
      dat[o * 4] = side; dat[o * 4 + 1] = age; dat[o * 4 + 2] = s; dat[o * 4 + 3] = d;
    }
    n++;
  }
  return {
    // (bx, bz): bow; (lx, lz): unit vector to port; strength 0..1 from boat speed.
    update(t, bx, bz, lx, lz, strength) {
      const last = trail[0];
      if (last && (t < last.t || Math.hypot(bx - last.x, bz - last.z) > 30)) { while (trail.length) pool.push(trail.pop()); }   // clock or boat jumped
      if (!trail[0] || Math.hypot(bx - trail[0].x, bz - trail[0].z) > WAKE_STEP) {
        const s = pool.pop() || { x: 0, z: 0, lx: 0, lz: 0, t: 0, s: 0 };
        s.x = bx; s.z = bz; s.lx = lx; s.lz = lz; s.t = t; s.s = strength;
        trail.unshift(s);
      }
      while (trail.length && (t - trail[trail.length - 1].t > WAKE_LIFE || trail.length > WAKE_MAX - 1)) pool.push(trail.pop());
      n = 0; d = 0; px = bx; pz = bz;
      put(t, bx, bz, lx, lz, 0, strength);   // live head pinned to the bow
      for (let i = 0; i < trail.length; i++) { const s = trail[i]; put(t, s.x, s.z, s.lx, s.lz, clamp((t - s.t) / WAKE_LIFE, 0, 1), s.s); }
      g.attributes.position.needsUpdate = g.attributes.aData.needsUpdate = true;
      g.setDrawRange(0, Math.max(0, n - 1) * 6);
    },
  };
}

const SPRAY_MAX = 180;
function createSpray(scene) {
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), SPRAY_MAX);
  mesh.material.color = LOOK.spray;   // sky.js tints it (bioluminescent at night)
  mesh.frustumCulled = false; mesh.renderOrder = 3; scene.add(mesh);
  const parts = Array.from({ length: SPRAY_MAX }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 1, size: 0.1 }));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  let seed = 12345, next = 0, debt = 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };   // deterministic
  return {
    // Emit `rate` droplets per second at the bow, thrown out to both sides. `big` scales the droplets and the throw (sea state).
    update(dt, bow, fx, fz, lx, lz, speed, rate, big = 1) {
      debt = Math.min(debt + rate * dt, 40);
      while (debt >= 1) {
        debt -= 1;
        const s = parts[next]; next = (next + 1) % SPRAY_MAX;
        const side = rnd() < 0.5 ? -1 : 1, out = (0.8 + rnd() * 1.4) * big, up = (1.4 + rnd() * 1.6) * big, fw = speed * (0.35 + rnd() * 0.3);
        s.p.set(bow.x + lx * side * 0.2 - fx * rnd() * 0.9, bow.y + 0.1, bow.z + lz * side * 0.2 - fz * rnd() * 0.9);
        s.v.set(lx * side * out + fx * fw, up, lz * side * out + fz * fw);
        s.max = s.life = (0.45 + rnd() * 0.35) * (0.7 + 0.3 * big); s.size = (0.07 + rnd() * 0.09) * (0.75 + 0.25 * big);
      }
      for (let i = 0; i < SPRAY_MAX; i++) {
        const s = parts[i];
        if (s.life > 0) { s.life -= dt; s.v.y -= 9.0 * dt; s.p.addScaledVector(s.v, dt); }
        const k = s.life > 0 ? s.size * Math.min(1, s.life / s.max * 2.5) : 0;
        mesh.setMatrixAt(i, m4.compose(s.p, q, sc.setScalar(k)));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    // A sheet of spray: n droplets from the line (x, z) ± (ex, ez), thrown along (vx, vz) and up.
    burst(n, x, y, z, ex, ez, vx, vz, up, size = 1) {
      for (let k = 0; k < n; k++) {
        const s = parts[next]; next = (next + 1) % SPRAY_MAX;
        const a = rnd() * 2 - 1, j = 0.5 + rnd();
        s.p.set(x + ex * a, y + rnd() * 0.3, z + ez * a);
        s.v.set(vx * j + (rnd() - 0.5) * 1.5, up * (0.5 + rnd()), vz * j + (rnd() - 0.5) * 1.5);
        s.max = s.life = 0.6 + rnd() * 0.6; s.size = (0.08 + rnd() * 0.12) * size;
      }
    },
  };
}

// ───────────────────────────── Sailing model ─────────────────────────────
// Tuning constants (accelerations, i.e. forces per unit mass).
const SAIL_K = 0.016;                                  // sail force per (m/s)² of apparent wind
const DRAG_LIN = 0.04, DRAG_QUAD = 0.008, DRAG_WALL = 0.05, HULL_SPEED = 3.2;   // drag rises steeply past hull speed
const SHEET_MIN = 0.13, SHEET_MAX = 1.5, SHEET_RATE = 0.7;
const TURN_RATE = 0.66, NO_GO_IN = 0.5, NO_GO_OUT = 0.8;   // radians off the true wind: dead below IN, full power above OUT
const wrapPi = (a) => a - TAU * Math.round(a / TAU);
const TRIM_SCAN = 14, HOIST_TIME = 1.4, ANCHOR_DRAG = 0.9;
// Upper bound of each point of sail, in radians off the true wind.
const POINTS_OF_SAIL = [[0.62, 'In irons'], [1.1, 'Close hauled'], [1.9, 'Beam reach'], [2.7, 'Broad reach'], [9, 'Running']];
// Heavy weather. Everything below is exactly zero in fair weather (the wind there never passes 9 m/s), so a calm-day
// sail is the Phase 1 sail to the last bit: tests/ship/trace.mjs checks that against the old code.
const GALE_IN = 11, GALE_FULL = 17;        // true wind, m/s: where sails start to overpower her, and where it is a full gale
const HEEL_FAIR = 0.44, HEEL_GALE = 0.5;   // fair-weather heel limit (rad), and how much more a gale can add
const BROACH_HEEL = 0.74, ROLL_MAX = 1.3;  // lying over this far she broaches (rad); a knockdown never goes past ROLL_MAX
// Anchor.
const ANCHOR_DEPTH = 40, ANCHOR_DROP = 5, ANCHOR_HAUL = 3, ANCHOR_SPEED = 5.5;   // deepest water (m), fall and haul rates (m/s), fastest to let go (m/s)
const REEF_TEXT = ['Reefs shaken out. Full sail.', 'First reef in.', 'Second reef in.', 'Third reef in. Storm canvas.'];
const moveTo = (x, target, step) => (x < target ? Math.min(target, x + step) : Math.max(target, x - step));

// Sail forces for an apparent wind (speed aws, angle awa off the bow) and a boom angle off the centreline.
// Returns [drive, side]: forward push and sideways (leeward) push. Lift/drag of a soft sail, with stall.
function sailForces(aws, awa, boomAngle, power, out) {
  const A = Math.abs(awa), raw = Math.max(0, A - boomAngle), alpha = Math.min(raw, Math.PI / 2);
  const fill = sstep(0.05, 0.22, alpha) * power;                    // too little angle of attack: the sail luffs
  const cl = 1.5 * Math.sin(2 * alpha) * (1 - 0.32 * sstep(0.55, 1.0, alpha)) * fill;
  const cd = 0.1 + (1.4 * Math.sin(raw) ** 2 + 0.45 * sstep(1.0, 1.5, raw) * Math.sin(raw)) * fill;   // square to the wind: a parachute
  const q = SAIL_K * aws * aws;
  out.drive = q * (cl * Math.sin(A) - cd * Math.cos(A));
  out.side = q * (cl * Math.cos(A) + cd * Math.sin(A));
  out.luff = 1 - fill;
  return out;
}

export function createBoat(scene, ocean, world) {
  if (ocean.attachWorld) ocean.attachWorld(world);
  const model = buildBoatModel(LOOK);
  const group = new THREE.Group(); group.add(model.root); group.rotation.order = 'YXZ'; scene.add(group);
  const wake = createWake(scene, ocean), spray = createSpray(scene);
  const gear = makeAnchorGear(scene), sound = makeChainSound();
  const groundAt = (x, z) => (world && world.groundAt ? world.groundAt(x, z) : -30);
  const windOf = (t) => (ocean.windAt ? ocean.windAt(t) : ocean.wind);
  const seaOf = () => (ocean.weather && Number.isFinite(ocean.weather.wave) ? ocean.weather.wave : 1);   // 1 = fair-weather swell

  // Dynamic state besides the public fields.
  const st = { lee: 0, yawRate: 0, sheet: -1, boom: 0, side: 0, luff: 0, hoist: 1, jib: 0, wing: 0, fillM: 0, fillJ: 0,
    twa: 0, awa: 0, aws: 0, ideal: 0.5, quality: 1, point: 'Beam reach', hint: '', trimHint: 0,
    heave: 0, heaveV: 0, pitch: 0, pitchV: 0, roll: 0, rollV: 0, heel: 0, bump: 0, capX: 0,
    reef: 0, reefA: 1, reefF: 0, jibK: 1, far: false, gale: 0, broach: 0, kick: 0, wet: 0, fade: 1, fadeSet: 1, slam: 0 };
  const anc = { state: 'up', x: 0, z: 0, y: 0, depth: 0, rode: 0, scope: 0, t: 0, lie: 0, yaw: 0 };
  const kn = { s: 0, dx: 0, dz: 0 };
  const F = { drive: 0, side: 0, luff: 0 }, G = { drive: 0, side: 0, luff: 0 }, bow = new THREE.Vector3();
  const tA = new THREE.Vector3(), tB = new THREE.Vector3(), tC = new THREE.Vector3();
  const roller = new THREE.Vector3(), ancAt = new THREE.Vector3(), stowQ = new THREE.Quaternion(), tiltQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.45, 0, 0.3));
  const GLASS_OFF = new THREE.Color(SHIP_C.glassOff), GLASS_ON = new THREE.Color(SHIP_C.glassOn);
  const spring = (x, v, target, w, z, dt) => v + ((target - x) * w * w - 2 * z * w * v) * dt;
  const bowX = () => group.position.x + Math.sin(boat.heading) * ROLLER.z, bowZ = () => group.position.z + Math.cos(boat.heading) * ROLLER.z;

  function letGo() {   // start the anchor down from the bow roller
    const x = bowX(), z = bowZ();
    anc.depth = clamp(-groundAt(x, z), 1.5, ANCHOR_DEPTH + 5);
    anc.x = x; anc.z = z; anc.y = group.position.y + ROLLER.y - 0.5; anc.lie = 0; anc.t = 0; anc.yaw = boat.heading;
    anc.rode = clamp(anc.depth * 1.5 + 7, 9, 75);
    anc.scope = Math.sqrt(Math.max(1, anc.rode * anc.rode - (anc.depth + 1) * (anc.depth + 1)));
    anc.state = 'dropping';
    sound.splash(0.4); sound.rattle(anc.depth / ANCHOR_DROP + 0.5, 24, 0.5);
  }
  function weigh() {
    if (anc.state === 'dropping') anc.scope = 0.4;
    anc.state = 'raising'; anc.t = 0;
    sound.rattle(anc.scope / ANCHOR_HAUL + anc.depth / 4, 9, 0.42);
  }

  const pennantEmissive = model.pennant.material.emissive.clone(), ensignEmissive = model.ensign.material.emissive.clone();
  const boat = {
    group, position: group.position, heading: 0, speed: 0,
    driveMult: 1,                                  // multiplies the sails' driving force (sails upgrade); 1 = stock
    lantern: { anchor: model.lantern, glass: model.lanternMat },   // stern lantern: world position + glass material (sky.js)
    // crewed: false = nobody at the helm. The sails come down, input is ignored and she drifts to a stop
    // (update's input.crewed === false does the same for one call). autoTrim: true = the sheet trims itself
    // whenever W/S are not held.
    crewed: true, autoTrim: false,
    // puppet (crew.js, co-op guests): null, or { x, z, h, spd, sheet, hoist, yawRate, reef?, anchor?, kick? }. While set, the host
    // sails her: update() takes position, heading, speed and sheet from it instead of sailing, and still draws rig, heel,
    // swell and wake. reef (0..3) and anchor (0 | 1) are the host's reef and anchor, when the snapshot carries them.
    puppet: null,
    get yawRate() { return st.yawRate; },         // rad/s, for the host's snapshot of the boat
    get sheet() { return st.sheet; }, set sheet(v) { st.sheet = clamp(+v || 0, SHEET_MIN, SHEET_MAX); },   // boom limit, rad
    get heel() { return st.heel; },
    get luffing() { return st.luff; },            // 0..1, how hard the sails are flapping
    get trimQuality() { return st.quality; },     // 0..1, drive now / drive at the best sheet for this wind angle
    get idealSheet() { return st.ideal; },        // boom angle (rad) that gives the most drive right now
    get trimHint() { return st.trimHint; },       // +1 haul in (W), -1 ease out (S), 0 fine or nothing to trim
    get pointOfSail() { return st.point; },       // 'In irons' | 'Close hauled' | 'Beam reach' | 'Broad reach' | 'Running'
    get sailHint() { return st.hint; },           // short sentence for the HUD, '' when all is well
    get twa() { return st.twa; }, get awa() { return st.awa; }, get aws() { return st.aws; },   // rad off the bow (+ port), m/s
    get boomAngle() { return st.boom; }, get hoist() { return st.hoist; },                     // rad (+ = boom to starboard), 0..1

    // ── Anchor ── setAnchor(true) lets go, setAnchor(false) weighs; both return { ok, text } with a sentence for the player.
    get anchored() { return anc.state === 'dropping' || anc.state === 'set'; },   // the anchor is down, or on its way down
    get anchorState() { return anc.state; },      // 'up' | 'dropping' | 'set' | 'raising'
    get anchorPoint() { return anc; },            // { x, z, depth, rode, scope } of the anchor on the bottom (read only)
    setAnchor(on) {
      if (on) {
        if (anc.state === 'dropping' || anc.state === 'set') return { ok: true, text: '' };
        const depth = -groundAt(bowX(), bowZ());
        if (depth > ANCHOR_DEPTH) return { ok: false, text: `Too deep to anchor here. The chain reaches ${ANCHOR_DEPTH} m and the bottom is at ${Math.round(depth)} m.` };
        if (Math.abs(boat.speed) > ANCHOR_SPEED) return { ok: false, text: 'Too fast to anchor. Slow down first.' };
        letGo();
        return { ok: true, text: `Anchor down in ${Math.max(1, Math.round(anc.depth))} m of water.` };
      }
      if (anc.state === 'up' || anc.state === 'raising') return { ok: true, text: '' };
      weigh();
      return { ok: true, text: 'Weighing anchor.' };
    },
    toggleAnchor() { return boat.setAnchor(anc.state === 'up' || anc.state === 'raising'); },
    // ── Reefing ── 0 = full sail, 1..3 = reefs tied in: less sail, less power, less heel.
    get reef() { return st.reef; }, set reef(v) { st.reef = clamp(Math.round(+v || 0), 0, 3); },
    cycleReef() { st.reef = (st.reef + 1) % 4; return { ok: true, text: REEF_TEXT[st.reef] }; },
    // Short state for the HUD: '' | 'At anchor' | 'Anchor coming up' | 'Reef 2 of 3' ...
    get status() {
      return anc.state === 'raising' ? 'Weighing anchor' : anc.state !== 'up' ? 'At anchor' : st.reef ? `Reef ${st.reef} of 3` : '';
    },
    // ── Heavy weather ── knock(dx, dz, strength): a breaking wave travelling along (dx, dz) hits her. strength 0..1.5
    // (1 = a wave that lays her on her beam ends under full sail). She heels away from it, slews, loses way and takes
    // spray over the deck; she always comes back up.
    knock(dx, dz, strength = 1) {
      const n = Math.hypot(dx, dz), k = clamp(+strength || 0, 0, 1.5);
      if (!(n > 1e-6) || k <= 0) return;
      kn.dx = dx / n; kn.dz = dz / n; kn.s = Math.max(kn.s, k);
    },
    get broaching() { return st.broach > 0.5; },
    get kick() { return st.kick; },               // the lean a knockdown has left her with, rad (crew.js sends it to guests)
    get wetness() { return st.wet; },             // 0..1: how much water is coming over the deck (fades in a few seconds)
    get gale() { return st.gale; },               // 0..1: how far into heavy weather the wind is
    // ── Camera ── fade the rig when it hides the player from the camera. cam, target: world points; on: false at the helm.
    viewFade(cam, target, on, dt) {
      let want = 1;
      if (cam) {   // level of detail: small gear, telltales and sheets only show within about 60 m of the camera
        const d2 = cam.distanceToSquared(group.position), far = st.far ? d2 > 56 * 56 : d2 > 64 * 64;
        if (far !== st.far) { st.far = far; model.detail.visible = model.burgee.visible = model.ropes.mesh.visible = !far; }
      }
      if (on && cam && target) {
        const c = Math.cos(boat.heading), s = Math.sin(boat.heading), p = group.position;
        const tx = (target.x - p.x) * c - (target.z - p.z) * s, tz = (target.x - p.x) * s + (target.z - p.z) * c, ty = target.y - p.y;
        if (tx * tx + tz * tz < 18 * 18) {
          const cx = (cam.x - p.x) * c - (cam.z - p.z) * s, cz = (cam.x - p.x) * s + (cam.z - p.z) * c, cy = cam.y - p.y;
          const head = BOOM_Y + (MAST_TOP - BOOM_Y - 0.3) * st.hoist * (1 - st.reefF);
          const bx = -BOOM_LEN * Math.sin(st.boom), bz = MAST_Z - BOOM_LEN * Math.cos(st.boom);
          if (crosses(cx, cy, cz, tx, ty, tz, 0, MAST_Z - 0.6, 0, MAST_Z + 0.6, MAST_TOP + 0.5, MAST_TOP + 0.5)       // the mast
            || crosses(cx, cy, cz, tx, ty, tz, 0.6, MAST_Z, -0.6, MAST_Z, MAST_TOP + 0.5, MAST_TOP + 0.5)
            || (st.hoist > 0.2 && crosses(cx, cy, cz, tx, ty, tz, 0, MAST_Z, bx * 1.12, MAST_Z + (bz - MAST_Z) * 1.12, head + 0.4, BOOM_Y + 0.6))   // mainsail
            || (model.jib.visible && crosses(cx, cy, cz, tx, ty, tz, st.jib * 0.5, BOW_Z + 0.2, 0, MAST_Z, 1.4, 7.6))) want = 0.16;               // jib
        }
      }
      st.fade += (want - st.fade) * Math.min(1, (dt || 0.016) * 7);
      if (Math.abs(st.fade - st.fadeSet) > 0.004 || (want === 1 && st.fade > 0.996 && st.fadeSet !== 1)) {
        st.fadeSet = st.fade > 0.996 ? 1 : st.fade;
        for (let i = 0; i < model.fadeMats.length; i++) model.fadeMats[i].opacity = st.fadeSet;
      }
    },
    get rigFade() { return st.fadeSet; },
    // Triangles of the boat's own meshes with the anchor stowed (the helm sailor is character.js's): far = beyond about
    // 60 m, where the small gear is hidden; near = everything.
    triangles: { far: model.triangles.far + gear.triangles, near: model.triangles.near + gear.triangles },
    get detailShown() { return !st.far; },
    debug: { st, anc, model, gear, sound, wake, spray },
    update(dtIn, t, input) {
      const dt = clamp(dtIn || 0, 0, 0.05), pos = group.position;
      const crewed = boat.crewed && input?.crewed !== false;
      const rudder = crewed ? clamp(input?.rudder || 0, -1, 1) : 0, trim = crewed ? clamp(input?.trim || 0, -1, 1) : 0;
      const pup = boat.puppet;
      if (pup) {   // the host's reef and anchor, when its snapshot carries them
        if (pup.reef >= 0) st.reef = clamp(pup.reef | 0, 0, 3);
        if (Number.isFinite(pup.kick)) st.kick = clamp(pup.kick, -1.05, 1.05);
        if (pup.anchor === 1 && (anc.state === 'up' || anc.state === 'raising')) letGo();
        else if (pup.anchor === 0 && (anc.state === 'dropping' || anc.state === 'set')) weigh();
      }
      const riding = anc.state !== 'up';            // the anchor is down or on its way: sails stay furled
      st.hoist = clamp(st.hoist + (crewed && !riding ? dt : -dt) / HOIST_TIME, 0, 1);
      if (pup) { boat.heading = pup.h; boat.speed = pup.spd; st.yawRate = pup.yawRate || 0; if (pup.hoist >= 0) st.hoist = clamp(pup.hoist, 0, 1); }
      const hoist = st.hoist * st.hoist * (3 - 2 * st.hoist);
      const wind = windOf(t);
      const fx = Math.sin(boat.heading), fz = Math.cos(boat.heading), lx = fz, lz = -fx;   // forward, port

      // Apparent wind = true wind minus boat velocity; (px, pz) is where it comes from, in the boat frame.
      const wx = Math.sin(wind.dir) * wind.speed, wz = Math.cos(wind.dir) * wind.speed;
      const ax = wx - (fx * boat.speed + lx * st.lee), az = wz - (fz * boat.speed + lz * st.lee);
      const aws = Math.hypot(ax, az), awa = Math.atan2(-(ax * lx + az * lz), -(ax * fx + az * fz));   // + = from port
      const twa = wrapPi(wind.dir + Math.PI - boat.heading);                                        // true wind angle
      const windward = awa >= 0 ? 1 : -1;

      // Sheet: W hauls in, S eases. The boom goes as far to leeward as the sheet and the wind allow.
      if (st.sheet < 0) st.sheet = clamp((Math.abs(twa) - 0.75) * 0.62, 0.18, 1.35);   // start with a sensible trim
      st.sheet = clamp(st.sheet - trim * SHEET_RATE * dt, SHEET_MIN, SHEET_MAX);
      const power = sstep(NO_GO_IN, NO_GO_OUT, Math.abs(twa)), reach = Math.min(SHEET_MAX, Math.abs(awa));

      // Best sheet for this apparent wind (a short scan of the same force model): trim quality and hints.
      let best = -1e9, ideal = st.sheet;
      for (let k = 0; k <= TRIM_SCAN; k++) {
        const b = lerp(SHEET_MIN, Math.max(SHEET_MIN, reach), k / TRIM_SCAN);
        if (sailForces(aws, awa, b, power, G).drive > best + 1e-5) { best = G.drive; ideal = b; }
      }
      st.ideal += (ideal - st.ideal) * Math.min(1, dt * 6);
      if (boat.autoTrim && crewed && trim === 0) st.sheet += clamp(st.ideal - st.sheet, -0.5 * SHEET_RATE * dt, 0.5 * SHEET_RATE * dt);
      if (pup) st.sheet = clamp(+pup.sheet || SHEET_MIN, SHEET_MIN, SHEET_MAX);
      const boomAngle = Math.min(st.sheet, Math.abs(awa));
      sailForces(aws, awa, boomAngle, power * hoist, F);
      // Reefs: tying them in or shaking them out takes a few seconds. Full sail is a factor of exactly 1.
      st.reefA = moveTo(st.reefA, REEF_AREA[st.reef], dt * 0.22);
      st.reefF = moveTo(st.reefF, REEF_LUFF[st.reef], dt * 0.16);
      st.jibK = moveTo(st.jibK, JIB_ROLL[st.reef], dt * 0.4);
      const sideF = F.side * st.reefA;                                        // sideways push of the sail that is set
      st.gale = sstep(GALE_IN, GALE_FULL, wind.speed);                        // 0 in fair weather
      let drive = F.drive * st.reefA * (Number.isFinite(boat.driveMult) ? boat.driveMult : 1);
      if (st.broach > 0) drive *= 1 - 0.7 * st.broach;                        // on her ear the sails spill
      const irons = power < 0.3, sailing = hoist > 0.99;
      const quality = !sailing || irons || best < 0.02 ? (sailing && !irons ? 1 : 0) : clamp(F.drive / best, 0, 1);
      st.quality += (quality - st.quality) * Math.min(1, dt * 4);
      st.twa = twa; st.awa = awa; st.aws = aws;
      const A = Math.abs(twa);
      // Labels switch with a little hysteresis so they do not flicker on a boundary.
      for (let k = 0, lo = 0; k < POINTS_OF_SAIL.length; lo = POINTS_OF_SAIL[k++][0]) {
        const own = POINTS_OF_SAIL[k][1] === st.point ? 0.04 : 0;
        if (A < POINTS_OF_SAIL[k][0] + own && A >= lo - own) { st.point = POINTS_OF_SAIL[k][1]; break; }
      }
      const off = st.sheet - st.ideal;
      st.trimHint = !sailing || irons || st.quality > 0.85 || Math.abs(off) < 0.1 ? 0 : off > 0 ? 1 : -1;
      st.hint = riding || !sailing ? '' : st.broach > 0.5 ? (st.reef < 3 ? 'Broaching: reef the sails (R)' : 'Broaching: ease the sail and bear away')
        : st.gale > 0 && Math.abs(st.heel) > 0.58 && st.reef < 3 ? 'Overpowered: reef the sails (R)'
        : irons ? 'In irons: turn away from the wind'
        : F.luff > 0.4 ? 'Sail is luffing: haul in or bear away'
        : st.trimHint > 0 ? 'Haul in the sail' : st.trimHint < 0 ? 'Ease the sail out' : '';

      const v = boat.speed;
      let drag = 0;
      if (riding && !pup) {
        // At anchor: the wind pushes her back until the rode comes taut, the rode holds her bow, and she swings head to wind.
        const wk = 0.022 * Math.min(wind.speed, 10);   // windage on hull and bare rig
        let au = wk * (wx * fx + wz * fz), al = wk * (wx * lx + wz * lz), yawAcc = 0;
        const rx = anc.x - (pos.x + fx * ROLLER.z), rz = anc.z - (pos.z + fz * ROLLER.z), rd = Math.hypot(rx, rz);
        if (anc.state !== 'dropping' && rd > anc.scope) {
          const T = Math.min(7, (rd - anc.scope) * 2.2) / rd, tl = T * (rx * lx + rz * lz);
          au += T * (rx * fx + rz * fz); al += tl; yawAcc = tl * 0.9;
        }
        boat.speed = (boat.speed + au * dt) * Math.exp(-(riding && anc.state === 'dropping' ? 0.6 : 1.0) * dt);
        st.lee = (st.lee + al * dt) * Math.exp(-1.6 * dt);
        st.yawRate = (st.yawRate + yawAcc * dt) * Math.exp(-1.4 * dt);
        boat.heading += st.yawRate * dt;
      } else {
        // Forward motion: drive against hull drag (plus the cost of turning hard).
        const over = Math.max(0, Math.abs(v) - HULL_SPEED * (boat.driveMult ?? 1));   // better sails also raise the speed where drag bites
        drag = v * (DRAG_LIN + DRAG_QUAD * Math.abs(v) + DRAG_WALL * over * over + 0.12 * Math.abs(st.yawRate)) * (v < 0 ? 6 : 1);   // hulls hate going astern
        boat.speed += (drive - drag) * dt;
        if (hoist < 1) boat.speed *= Math.exp(-ANCHOR_DRAG * (1 - hoist) * dt);   // nobody aboard: she drifts to a stop
        let leeTarget = -windward * sideF * 0.22;
        if (st.gale > 0 && hoist < 1 && !pup) {   // in a gale a boat left to herself is blown downwind: anchor her
          const vd = 0.03 * st.gale * (1 - hoist);
          boat.speed += vd * (wx * fx + wz * fz) * ANCHOR_DRAG * dt; leeTarget += vd * (wx * lx + wz * lz);
        }
        if (st.broach > 0) boat.speed *= Math.exp(-0.45 * st.broach * dt);     // and a broach kills her way
        st.lee += (leeTarget - st.lee) * Math.min(1, dt * 2);   // the keel resists, a little leeway remains

        // Rudder needs water flow; a becalmed bow slowly falls off the wind so nobody gets stuck in irons.
        const flow = clamp(Math.abs(v) / 2.6, 0, 1), steer = (0.16 + 0.84 * flow) * (v < -0.2 ? -0.6 : 1);
        let yawTarget = rudder * TURN_RATE * steer;
        if (Math.abs(twa) < NO_GO_IN + 0.1 && Math.abs(v) < 0.7) yawTarget -= (twa >= 0 ? 1 : -1) * 0.07;
        if (st.broach > 0) yawTarget = yawTarget * (1 - 0.8 * st.broach) + (twa >= 0 ? 1 : -1) * 0.5 * st.broach;   // she rounds up, the rudder barely bites
        else if (st.gale > 0 && Math.abs(twa) < NO_GO_OUT) yawTarget -= (twa >= 0 ? 1 : -1) * 0.22 * st.gale;      // a gale blows the bow off: no lying in irons
        st.yawRate += (yawTarget - st.yawRate) * Math.min(1, dt * 3.5);
        boat.heading += st.yawRate * dt;
      }
      // A breaking wave (boat.knock): heel away from it, slew, lose way, take spray across the deck.
      if (kn.s > 0) {
        const k = kn.s, beam = kn.dx * lx + kn.dz * lz, along = kn.dx * fx + kn.dz * fz, canvas = 0.55 + 0.45 * st.reefA * hoist;
        st.rollV -= beam * k * 2.4 * canvas; st.kick = clamp(st.kick - beam * k * 0.72 * canvas, -1.05, 1.05);
        st.heaveV += 1.1 * k; st.pitchV -= along * k * 0.5;
        if (!pup) {
          st.yawRate -= clamp(along * 2, -1, 1) * beam * k * 0.45;
          st.lee += beam * k * 1.1;
          boat.speed *= 1 - Math.min(0.7, k * (0.12 + 0.3 * Math.abs(beam) + 0.25 * Math.max(0, -along)));
        }
        spray.burst(Math.round(26 + 34 * Math.min(1, k)), pos.x - kn.dx * 1.1, pos.y + 0.7, pos.z - kn.dz * 1.1, fx * 3, fz * 3, kn.dx * 4.5, kn.dz * 4.5, 3.2 + 2 * k, 1.2 + 0.5 * k);
        st.wet = Math.min(1, st.wet + 0.6 * k);
        kn.s = 0;
      }
      if (pup) { boat.heading = pup.h; boat.speed = pup.spd; st.yawRate = pup.yawRate || 0; st.lee = 0; }

      // Move, unless that would put the hull on land: then bounce off and nudge toward deeper water.
      const nx = pos.x + (fx * boat.speed + lx * st.lee) * dt, nz = pos.z + (fz * boat.speed + lz * st.lee) * dt;
      st.bump = Math.max(0, st.bump - dt);
      let hit = 0;
      for (const o of [3.5, 0, -3.1]) if (!pup && !hit && groundAt(nx + fx * o, nz + fz * o) > -0.8) hit = o === 0 ? (boat.speed >= 0 ? 1 : -1) : Math.sign(o);
      if (hit) {
        const e = 4, gx = groundAt(pos.x + e, pos.z) - groundAt(pos.x - e, pos.z), gz = groundAt(pos.x, pos.z + e) - groundAt(pos.x, pos.z - e);
        const gl = Math.hypot(gx, gz);
        const ox = gl > 1e-4 ? -gx / gl : -fx * hit, oz = gl > 1e-4 ? -gz / gl : -fz * hit;   // downhill = away from shore
        pos.x += ox * 1.2 * dt; pos.z += oz * 1.2 * dt;
        if (st.bump <= 0 && boat.speed * hit > 0.3) { st.pitchV -= hit * Math.min(1.2, Math.abs(boat.speed) * 0.4); st.heaveV += 0.6; }
        if (boat.speed * hit > 0) boat.speed *= st.bump <= 0 ? -0.35 : 0;
        st.lee = 0; st.bump = 0.6;
      } else { pos.x = nx; pos.z = nz; }
      if (pup) { pos.x = pup.x; pos.z = pup.z; }

      // Buoyancy: sample the swell under the hull and spring toward it.
      const hB = ocean.heightAt(pos.x + fx * 3.0, pos.z + fz * 3.0, t), hS = ocean.heightAt(pos.x - fx * 2.8, pos.z - fz * 2.8, t);
      const hP = ocean.heightAt(pos.x + lx * 1.0, pos.z + lz * 1.0, t), hR = ocean.heightAt(pos.x - lx * 1.0, pos.z - lz * 1.0, t);
      const hC = ocean.heightAt(pos.x, pos.z, t);
      // Wind lays the boat over to leeward. In fair weather the heel stops at HEEL_FAIR; a gale pushes her past it.
      const press = sideF * 0.2;
      const heelTarget = windward * (Math.min(HEEL_FAIR, press) + st.gale * Math.min(HEEL_GALE, Math.max(0, press - HEEL_FAIR) * 0.45));
      st.heel += (heelTarget - st.heel) * Math.min(1, dt * 2.2);
      st.heaveV = spring(st.heave, st.heaveV, (hB + hS + hP + hR + 2 * hC) / 6, 5.0, 0.55, dt);
      st.pitchV = spring(st.pitch, st.pitchV, Math.atan2(hB - hS, 5.8) * 1.5 + clamp((drive - drag) * 0.02, -0.03, 0.03), 4.5, 0.5, dt);
      st.rollV = spring(st.roll, st.rollV, Math.atan2(hP - hR, 2.0) * 1.3 + st.heel - st.yawRate * v * 0.02 + st.kick, 4.0, 0.5, dt);
      st.heave += st.heaveV * dt; st.pitch += st.pitchV * dt; st.roll += st.rollV * dt;
      if (st.kick !== 0) { st.kick *= Math.exp(-dt / 1.2); if (Math.abs(st.kick) < 1e-3) st.kick = 0; }
      if (Math.abs(st.roll) > ROLL_MAX) { st.roll = Math.sign(st.roll) * ROLL_MAX; if (st.rollV * st.roll > 0) st.rollV = 0; }   // never past her beam ends
      // Broach: lying over too far in heavy weather she stops answering the helm until she comes back up.
      const heavy = st.gale > 0 || st.kick !== 0 || st.broach > 0;
      if (heavy) {
        const lean = Math.abs(st.heel + st.kick);   // the steady lean from wind and knockdown, not the roll of each wave
        st.broach = moveTo(st.broach, lean > BROACH_HEEL && !riding ? 1 : 0, dt * (lean > BROACH_HEEL ? 1.6 : 0.7));
        if (Math.abs(st.roll) > 0.6) st.wet = Math.min(1, st.wet + dt * 0.8);
      }
      if (st.wet > 0) st.wet = Math.max(0, st.wet - dt * 0.3);
      pos.y = st.heave - 0.03 * Math.abs(st.heel);
      group.rotation.set(-st.pitch, boat.heading, st.roll);

      // Rig: boom swings to leeward and slams about when luffing; sails fill to leeward or flap.
      const gust = clamp(aws / 7, 0.4, 1.3);
      st.luff += (F.luff * hoist - st.luff) * Math.min(1, dt * 5);
      st.side += (windward - st.side) * Math.min(1, dt * 4);
      st.boom += (windward * boomAngle * hoist - st.boom) * Math.min(1, dt * 5);
      const shake = st.luff * gust * (0.2 * Math.sin(t * 6.3) + 0.1 * Math.sin(t * 10.7 + 1.0) + 0.04 * Math.sin(t * 17.9));
      model.boomPivot.rotation.y = st.boom + shake;
      model.boomPivot.rotation.x = st.luff * gust * 0.035 * Math.sin(t * 12.7);   // the boom lifts and drops as the leech flogs
      const ease = Math.abs(st.boom) / SHEET_MAX;
      const camber = (0.13 + 0.11 * ease) * clamp(aws / 5, 0.6, 1.2) * (1 - 0.8 * st.luff) * hoist;
      // Wind direction (blowing to) in the boat frame, then in the boom frame: which face of each sail it presses on.
      const wxl = (ax * lx + az * lz) / (aws + 1e-6), wzl = (ax * fx + az * fz) / (aws + 1e-6);
      const cb = Math.cos(st.boom), sb = Math.sin(st.boom), kf = Math.min(1, dt * 5);
      st.fillM += (clamp((wxl * cb - wzl * sb) * -6, -1, 1) - st.fillM) * kf;   // main lies in the boom frame's x = 0 plane, normal -x
      const headY = lerp(0.32, MAST_TOP - BOOM_Y - 0.3, hoist);
      shapeSail(model.main, tA.set(0, 0.12, -0.08), tB.set(0, headY, -0.05), tC.set(0, 0.1, -BOOM_LEN + 0.1),
        st.fillM * camber, st.luff, t, 0, st.side * (0.07 + 0.16 * ease) * hoist, st.reefF * hoist, 0.1 * hoist);
      const flutter = Math.max(st.luff, (1 - st.quality) * 0.45);
      model.tellMain.visible = hoist > 0.6 && !st.far;
      if (model.tellMain.visible) shapeTelltales(model.tellMain, model.main, flutter, t);

      // Jib: sheeted to leeward, or goosewinged out to windward on a run so both sails show from above. Reefs roll it up.
      const wing = Math.abs(awa) > 2.5 && boomAngle > 0.9 ? 1 : 0;
      st.wing += (wing - st.wing) * Math.min(1, dt * 2);
      st.jib += ((wing ? windward : -windward) - st.jib) * Math.min(1, dt * (wing || st.wing > 0.3 ? 2 : 4));
      tA.set(0, 1.05, BOW_Z - 0.15);
      tB.set(0, 7.3, MAST_Z + 0.12).lerp(tA, 1 - Math.max(hoist, 0.05));
      tC.set(st.jib * (0.3 + 0.75 * ease + 0.75 * st.wing) * hoist, 1.55 - 0.3 * (1 - hoist), MAST_Z - 0.65 + 0.5 * ease + 0.45 * st.wing);
      if (st.jibK < 1) { tC.x = tA.x + (tC.x - tA.x) * st.jibK; tC.y = tA.y + (tC.y - tA.y) * (0.25 + 0.75 * st.jibK); tC.z = tA.z + (tC.z - tA.z) * st.jibK; }
      const jx = (tB.y - tA.y) * (tC.z - tA.z) - (tB.z - tA.z) * (tC.y - tA.y), jz = -(tB.y - tA.y) * (tC.x - tA.x);   // normal (x, z), head and tack on the centreline
      st.fillJ += (clamp((jx * wxl + jz * wzl) / (Math.hypot(jx, jz) + 1e-6) * 6, -1, 1) - st.fillJ) * kf;
      model.jib.visible = hoist > 0.06 && st.jibK > 0.04;
      shapeSail(model.jib, tA, tB, tC, st.fillJ * camber * 1.15, st.luff, t, 1.7);
      model.tellJibP.visible = model.tellJibS.visible = model.jib.visible && hoist > 0.6 && st.jibK > 0.5 && !st.far;
      if (model.tellJibP.visible) { shapeTelltales(model.tellJibP, model.jib, flutter, t); shapeTelltales(model.tellJibS, model.jib, flutter, t + 0.7); }

      // Sheets (boat frame): the mainsheet from the boom to the horse on the cabin top, the jib sheets to their winches.
      const R = model.ropes, bang = model.boomPivot.rotation.y;
      if (!st.far) {
      R.begin();
      { const sxb = -SHEET_BOOM * Math.sin(bang), szb = MAST_Z - SHEET_BOOM * Math.cos(bang), yb = BOOM_Y - 0.13;
        R.seg(sxb - 0.025, yb, szb, SHEET_BLOCK.x - 0.03, SHEET_BLOCK.y, SHEET_BLOCK.z, 0.011); R.seg(sxb + 0.025, yb, szb, SHEET_BLOCK.x + 0.03, SHEET_BLOCK.y, SHEET_BLOCK.z, 0.011); }
      if (model.jib.visible) {
        const act = tC.x >= 0 ? 1 : -1;
        R.seg(tC.x, tC.y, tC.z, act * 0.84, 0.82, 0.35, 0.01); R.seg(act * 0.84, 0.82, 0.35, act * 0.72, 0.93, -0.95, 0.01);
        R.sag(tC.x, tC.y, tC.z, -act * 0.12, 1.75, MAST_Z + 0.2, 0.12, 0.01, 2); R.sag(-act * 0.12, 1.75, MAST_Z + 0.2, -act * 0.84, 0.82, 0.35, 0.22, 0.01, 3);
        R.seg(-act * 0.84, 0.82, 0.35, -act * 0.72, 0.93, -0.95, 0.01);
      }
      R.end();
      }

      model.pennant.material.emissive.copy(pennantEmissive).multiplyScalar(LOOK.sailGlow.value / 0.62);
      model.ensign.material.emissive.copy(ensignEmissive).multiplyScalar(LOOK.sailGlow.value / 0.62);
      if (!st.far) { model.burgee.rotation.y = Math.atan2(wxl, wzl) + 0.2 * Math.sin(t * 6.1 + 2) * gust; shapeStreamer(model.burgee, t + 2.7, clamp(aws / 7, 0.1, 1)); }
      model.pennant.rotation.y = Math.atan2(wxl, wzl) + 0.1 * Math.sin(t * 7.1) * gust;
      shapeStreamer(model.pennant, t, clamp(aws / 6, 0.15, 1));
      model.ensign.rotation.y = Math.atan2(wxl, wzl) + 0.14 * Math.sin(t * 5.3 + 1) * gust;
      shapeStreamer(model.ensign, t + 1.3, clamp(aws / 7, 0.1, 1));
      model.tiller.rotation.y += (-rudder * 0.45 - model.tiller.rotation.y) * Math.min(1, dt * 8);
      st.capX += (windward * 0.38 * clamp(Math.abs(st.heel) * 4, 0.25, 1) - st.capX) * Math.min(1, dt * 2);   // sits to windward
      model.captain.position.x = st.capX; model.captain.rotation.z = -st.roll * 0.7;
      // Side lights and portholes follow the stern lantern, which sky.js lights at dusk.
      const lampL = clamp((model.lanternMat.color.r - GLASS_OFF.r) / (GLASS_ON.r - GLASS_OFF.r), 0, 1);
      model.navMat.color.setScalar(0.22 + 0.78 * lampL);

      // Anchor: falling, holding or coming home; the chain runs from the bow roller.
      roller.set(ROLLER.x, ROLLER.y, ROLLER.z).applyEuler(group.rotation).add(pos);
      if (anc.state === 'up') gear.stow(roller, stowQ.copy(group.quaternion).multiply(tiltQ));
      else {
        const floor = -anc.depth + 0.1;
        if (anc.state === 'dropping') {
          anc.y -= ANCHOR_DROP * dt;
          if (anc.y <= floor) { anc.y = floor; anc.state = 'set'; sound.clunk(0.3); }
        } else if (anc.state === 'raising') {
          anc.t += dt;
          if (anc.scope > 0.45 && anc.t < anc.rode / ANCHOR_HAUL + 5) anc.scope = Math.max(0.4, anc.scope - ANCHOR_HAUL * dt);   // hauling in: she is drawn up over the anchor
          else {
            anc.y += 4 * dt; anc.x += (roller.x - anc.x) * Math.min(1, dt * 2.5); anc.z += (roller.z - anc.z) * Math.min(1, dt * 2.5);
            if (anc.y >= roller.y - 0.6) { anc.state = 'up'; sound.clunk(0.5); }
          }
        }
        const onBottom = anc.y <= floor + 0.05 ? 1 : 0;
        anc.lie += (onBottom - anc.lie) * Math.min(1, dt * 4);
        ancAt.set(anc.x, anc.y, anc.z);
        const straight = roller.distanceTo(ancAt), paid = anc.state === 'dropping' ? straight : Math.hypot(anc.scope, anc.depth + 1) + 0.6;
        gear.deploy(roller, ancAt, anc.lie, clamp((paid - straight) / Math.max(1, paid), 0, 1) * anc.lie, floor - 0.04, anc.yaw);
      }

      // Wake and bow spray: more of both with speed, and bigger, wetter spray as the sea gets up.
      bow.set(pos.x + fx * 3.6, pos.y, pos.z + fz * 3.6);
      const sp = Math.abs(boat.speed), sea = seaOf(), rough = Math.max(0, sea - 1);
      wake.update(t, bow.x, bow.z, lx, lz, sstep(0.3, 3.2, sp));
      const slam = Math.max(0, -st.pitchV);
      let rate = boat.speed > 1.6 ? ((boat.speed - 1.6) * 16 + slam * 60) * (1 + 0.7 * rough) : 0;
      if (rough > 0 && slam > 0.35) rate += slam * 50 * rough;          // in a seaway the bow throws water even when she is slow
      if (st.broach > 0) rate += 40 * st.broach;
      spray.update(dt, bow, fx, fz, lx, lz, boat.speed, rate, 1 + 0.25 * sstep(2.6, 5, sp) + 0.45 * Math.min(2.5, rough));
      if (rough > 0.3 && slam > 0.9 && st.slam <= 0) {                  // green water over the bow
        spray.burst(18 + Math.round(10 * Math.min(2, rough)), bow.x - fx * 0.6, pos.y + 0.6, bow.z - fz * 0.6, lx * 0.6, lz * 0.6, -fx * 2.5 + fx * boat.speed, -fz * 2.5 + fz * boat.speed, 3.4, 1.3);
        st.wet = Math.min(1, st.wet + 0.35); st.slam = 1.2;
      }
      if (st.slam > 0) st.slam -= dt;
    },
  };
  // True when the sight line from the camera c to the target t passes through the upright panel standing on the ground
  // line (ax, az)-(bx, bz), whose top is ha above the boat's origin at a and hb at b (boat space, heel ignored).
  function crosses(cx, cy, cz, tx, ty, tz, ax, az, bx, bz, ha, hb) {
    const rx = tx - cx, rz = tz - cz, sx = bx - ax, sz = bz - az, den = rx * sz - rz * sx;
    if (Math.abs(den) < 1e-6) return false;
    const u = ((ax - cx) * sz - (az - cz) * sx) / den, w = ((ax - cx) * rz - (az - cz) * rx) / den;
    if (u < 0.02 || u > 0.98 || w < 0 || w > 1) return false;
    const y = cy + (ty - cy) * u;
    return y > 0.2 && y < ha + (hb - ha) * w;
  }
  if (world && world.spawn) { group.position.set(world.spawn.x, 0, world.spawn.z); boat.heading = world.spawn.heading || 0; }
  return boat;
}

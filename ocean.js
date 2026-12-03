// Tidewright: ocean surface, wind and the sailing boat.
// Conventions (shared.js): y up, sea level y = 0, metres, direction angle a = (sin a, 0, cos a).
import * as THREE from 'three';
import { PALETTE, SHARED, LAMP_COUNT, makeToonMaterial } from './shared.js';
import { buildCharacter, poseSeated } from './character.js';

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
// Pure function of time: slow direction drift (about ±8°) and gusts (within ±25%).
function windAt(t, out) {
  out.dir = WIND_DIR + 0.09 * Math.sin(t * TAU / 71) + 0.05 * Math.sin(t * TAU / 37 + 1.3);
  out.speed = WIND_SPEED * (1 + 0.14 * Math.sin(t * TAU / 53 + 0.6) + 0.07 * Math.sin(t * TAU / 17 + 2.1)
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

// Find the undisplaced grid point that ends up above world (x, z). Returns it in _p.
const _p = { x: 0, z: 0 };
function solveSource(x, z, t) {
  let px = x, pz = z;
  for (let it = 0; it < 3; it++) {
    let ox = 0, oz = 0;
    for (const w of WAVES) {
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
  for (const w of WAVES) y += w.A * Math.sin(w.k * (w.dx * _p.x + w.dz * _p.z) - w.w * t);
  return y;
}
function normalAt(x, z, t, out = new THREE.Vector3()) {
  solveSource(x, z, t);
  let jxx = 1, jzz = 1, jxz = 0, sx = 0, sz = 0;
  for (const w of WAVES) {
    const f = w.k * (w.dx * _p.x + w.dz * _p.z) - w.w * t, s = Math.sin(f), c = Math.cos(f), q = w.k * w.Ah * s;
    jxx -= w.dx * w.dx * q; jzz -= w.dz * w.dz * q; jxz -= w.dx * w.dz * q;
    sx += w.dx * w.k * w.A * c; sz += w.dz * w.k * w.A * c;
  }
  // cross(dP/dz0, dP/dx0)
  return out.set(sz * jxz - jzz * sx, jzz * jxx - jxz * jxz, jxz * sx - sz * jxx).normalize();
}

const WAVE_GLSL = /* glsl */`
  #define NW ${WAVES.length}
  uniform vec4 uWaveA[NW];   // dir.x, dir.z, k, amplitude
  uniform vec2 uWaveB[NW];   // omega, horizontal amplitude
  uniform float uT;
`;

const WATER_VERT = /* glsl */`
  ${WAVE_GLSL}
  uniform vec3 uFocus;
  varying vec2 vP0;
  varying vec3 vWorld;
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
  uniform float uDive;
  uniform sampler2D uDepthTex;
  uniform vec3 uDepthRect;   // centre x, centre z, size (0 = no depth data yet)
  uniform vec2 uWindDir;
  uniform vec3 uGlint, uSkyCol, uFogCol, uBioCol;
  uniform float uSkyK, uFogNear, uFogFar, uStars, uBio;
  uniform vec4 uBioPts[2];
  uniform vec4 uTwLampPos[${LAMP_COUNT}];
  uniform vec3 uTwLampCol[${LAMP_COUNT}];
  varying vec2 vP0;
  varying vec3 vWorld;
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
    rip *= 0.02 * (0.5 + 0.8 * gust);
    vec3 N = normalize(vec3(-(sx + rip.x), 1.0, -(sz + rip.y)));

    // Shallows from the baked depth map.
    float depth = 30.0;
    if (uDepthRect.z > 0.0) {
      vec2 uv = (vWorld.xz - uDepthRect.xy) / uDepthRect.z + 0.5;
      vec2 e = abs(uv - 0.5);
      float inside = 1.0 - smoothstep(0.44, 0.5, max(e.x, e.y));
      depth = mix(30.0, texture2D(uDepthTex, uv).r * 18.0 - 2.0, inside);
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
    float crest = pinch + (fn - 0.5) * 0.34 + h * 0.03;
    float foam = smoothstep(0.33, 0.345, crest);
    float lace = smoothstep(0.285, 0.3, crest) * 0.4;

    // Shoreline: lines of foam rolling in, plus a solid lip right at the edge.
    float sh = 1.0 - smoothstep(0.3, 3.2, depth);
    float roll = sin(depth * 2.4 + uT * 1.2 + n1 * 5.0) * 0.5 + 0.5;
    float shore = smoothstep(0.62, 0.7, roll + (fn - 0.5) * 0.5) * sh * step(-1.5, depth);
    shore = max(shore, (1.0 - smoothstep(0.12, 0.22, depth + (fn - 0.5) * 0.25)) * step(-1.5, depth));
    lace = max(lace, (1.0 - smoothstep(0.4, 0.55, depth + (fn - 0.5) * 0.4)) * step(-1.5, depth) * 0.45);
    foam = max(foam, shore);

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

// Square grid, 1 m cells in the middle, doubling outward to 8 m. Every spacing divides the 8 m snap step.
const GRID_SNAP = 8;
function buildWaterGeometry() {
  const half = [0];
  for (const [cells, size] of [[80, 1], [40, 2], [40, 4], [48, 8]]) for (let i = 0; i < cells; i++) half.push(half[half.length - 1] + size);
  const c = [...half.slice(1).reverse().map((v) => -v), ...half], n = c.length;   // 417 coords, ±704 m
  const pos = new Float32Array(n * n * 3), idx = new Uint32Array((n - 1) * (n - 1) * 6);
  for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o += 3) { pos[o] = c[i]; pos[o + 2] = c[j]; }
  for (let j = 0, o = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++, o += 6) {
    const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
    idx[o] = a; idx[o + 1] = d; idx[o + 2] = b; idx[o + 3] = b; idx[o + 4] = d; idx[o + 5] = e;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// Depth map: world.groundAt baked into a small texture around the boat, refreshed a few rows per frame.
const DEPTH_N = 192, DEPTH_CELL = 3, DEPTH_SIZE = DEPTH_N * DEPTH_CELL, DEPTH_REBAKE = 60, DEPTH_ROWS = 12;
function createDepthMap(uniforms) {
  const tex = new THREE.DataTexture(new Uint8Array(DEPTH_N * DEPTH_N).fill(255), DEPTH_N, DEPTH_N, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  uniforms.uDepthTex.value = tex;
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
      uniforms.uDepthRect.value.set(cx, cz, DEPTH_SIZE);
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
    uWaveA: { value: WAVES.map((w) => new THREE.Vector4(w.dx, w.dz, w.k, w.A)) },
    uWaveB: { value: WAVES.map((w) => new THREE.Vector2(w.w, w.Ah)) },
    uT: { value: 0 }, uFocus: { value: new THREE.Vector3() },
    uSun: SHARED.sunDir, uDive: SHARED.diveMix,
    uShallow: { value: new THREE.Color(PALETTE.shallow) }, uMid: { value: new THREE.Color(PALETTE.mid) },
    uDeep: { value: new THREE.Color(PALETTE.deep) }, uFoam: LOOK.foam,
    uDepthTex: { value: null }, uDepthRect: { value: new THREE.Vector3(0, 0, 0) },
    uWindDir: { value: new THREE.Vector2(Math.sin(WIND_DIR), Math.cos(WIND_DIR)) },
    uGlint: LOOK.glint, uSkyCol: LOOK.skyCol, uSkyK: LOOK.skyK, uFogCol: LOOK.fogCol, uFogNear: LOOK.fogNear, uFogFar: LOOK.fogFar,
    uStars: LOOK.stars, uBio: LOOK.bio, uBioCol: LOOK.bioCol, uBioPts: LOOK.bioPts,
    uTwLampPos: SHARED.lampPos, uTwLampCol: SHARED.lampCol,
  };
  const depthMap = createDepthMap(uniforms);
  if (world) depthMap.attach(world);
  const mesh = new THREE.Mesh(buildWaterGeometry(), new THREE.ShaderMaterial({
    uniforms, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, transparent: true, depthWrite: false,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.name = 'tw-water';
  scene.add(mesh);
  return {
    wind, mesh, heightAt, normalAt,
    uniforms, look: LOOK,                      // sky.js drives uShallow / uMid / uDeep and LOOK through these
    windAt: (t) => windAt(t, wind),            // also refreshes ocean.wind
    attachWorld: (w) => depthMap.attach(w),    // createBoat calls this so shoreline foam knows the seabed
    update(t, focus) {
      windAt(t, wind);
      uniforms.uT.value = t;
      uniforms.uFocus.value.copy(focus);
      mesh.position.set(Math.round(focus.x / GRID_SNAP) * GRID_SNAP, 0, Math.round(focus.z / GRID_SNAP) * GRID_SNAP);
      depthMap.update(focus);
    },
  };
}

// ───────────────────────────── Boat model ─────────────────────────────
const C = { hull: '#fbf3e4', stripe: '#e8553d', bottom: '#1f5568', deck: '#d2a473', trim: PALETTE.wood, cabin: '#fff9ee',
  jacket: '#2f5d8a', skin: '#f2c79c', hat: '#ffd27a', jib: '#f0705a', spar: '#e9dcc4', main: '#fffaf0', pennant: '#ffd23e' };
const MAST_Z = 1.75, BOOM_Y = 2.0, BOOM_LEN = 3.5, MAST_TOP = 9.0, BOW_Z = 3.7, STERN_Z = -3.3;

// Lofted low-poly hull with per-face colours: bottom paint, topsides, stripe, wooden rail, deck.
function buildHullGeometry() {
  const Z = [-3.3, -2.6, -1.5, 0, 1.4, 2.5, 3.2, 3.7], B = [0.8, 0.98, 1.14, 1.2, 1.02, 0.64, 0.3, 0.02];
  const S = [0.74, 0.71, 0.68, 0.7, 0.77, 0.87, 0.95, 1.02], K = [-0.22, -0.4, -0.5, -0.55, -0.5, -0.36, -0.15, 0.35];
  const P = (i, r, side) => {   // profile point r (keel → gunwale) on station i
    const b = B[i], wl = Math.max(0.06, K[i] + 0.1), s = S[i];
    const x = [0, 0.7, 0.93, 0.98, 1, 1][r] * b;
    const y = [K[i], lerp(K[i], wl, 0.6), wl, Math.max(s - 0.34, wl + 0.05), s - 0.13, s][r];
    return [x * side, y, Z[i]];
  };
  const band = [C.bottom, C.bottom, C.hull, C.stripe, C.trim].map((c) => new THREE.Color(c));
  const deck = new THREE.Color(C.deck), pos = [], col = [];
  const quad = (a, b, c, d, k) => { for (const v of [a, b, c, a, c, d]) { pos.push(...v); col.push(k.r, k.g, k.b); } };
  for (let i = 0; i < Z.length - 1; i++) {
    for (const side of [1, -1]) for (let r = 0; r < 5; r++) {
      if (side > 0) quad(P(i, r, 1), P(i + 1, r, 1), P(i + 1, r + 1, 1), P(i, r + 1, 1), band[r]);
      else quad(P(i, r, -1), P(i, r + 1, -1), P(i + 1, r + 1, -1), P(i + 1, r, -1), band[r]);
    }
    const D = (j, side) => [B[j] * 0.94 * side, S[j] - 0.07, Z[j]];
    quad(D(i, 1), D(i, -1), D(i + 1, -1), D(i + 1, 1), deck);
  }
  for (let r = 0; r < 5; r++) quad(P(0, r, 1), P(0, r + 1, 1), P(0, r + 1, -1), P(0, r, -1), band[r]);   // transom
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// A triangular sail (tack A, head B, clew C) as a grid that is re-shaped every frame.
// The cloth is self-lit so the shaded side stays bright against the water, and carries a hard-edged colour band.
const SAIL_ROWS = 10, SAIL_COLS = 7;
function makeSail(color, band) {
  const n = (SAIL_ROWS + 1) * (SAIL_COLS + 1), idx = [], sr = new Float32Array(n * 2);
  for (let i = 0, o = 0; i <= SAIL_ROWS; i++) for (let j = 0; j <= SAIL_COLS; j++, o += 2) { sr[o] = i / SAIL_ROWS; sr[o + 1] = j / SAIL_COLS; }
  for (let i = 0; i < SAIL_ROWS; i++) for (let j = 0; j < SAIL_COLS; j++) {
    const a = i * (SAIL_COLS + 1) + j, b = a + 1, c = a + SAIL_COLS + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aSail', new THREE.BufferAttribute(sr, 2));   // height up the sail (0 foot, 1 head), luff → leech
  g.setIndex(idx);
  const uBand = { value: new THREE.Color(band) };
  const mesh = new THREE.Mesh(g, makeToonMaterial({ color, side: THREE.DoubleSide, key: 'sail', onShader(sh) {
    sh.uniforms.uBand = uBand;
    sh.uniforms.uSailGlow = LOOK.sailGlow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSail;\nvarying vec2 vSail;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSail = aSail;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uBand;\nuniform float uSailGlow;\nvarying vec2 vSail;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float twBand = max(step(0.50, vSail.x) * step(vSail.x, 0.63), step(0.70, vSail.x) * step(vSail.x, 0.745));
        diffuseColor.rgb = mix(diffuseColor.rgb, uBand, twBand);
        totalEmissiveRadiance = diffuseColor.rgb * uSailGlow;
        diffuseColor.rgb *= 0.55;`);
  } }));
  mesh.castShadow = true; mesh.frustumCulled = false;
  return mesh;
}
// Shapes the cloth between its three corners.
//   belly: signed camber as a fraction of the chord, along the sail's own normal (B-A) × (C-A).
//   luff 0..1: how hard the cloth is flapping.  twist: radians the head falls off about the vertical, relative to the foot.
function shapeSail(mesh, A, B, Cw, belly, luff, t, phase, twist = 0) {
  const pos = mesh.geometry.attributes.position, arr = pos.array;
  const ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z, vx = Cw.x - A.x, vy = Cw.y - A.y, vz = Cw.z - A.z;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
  const gustiness = 0.65 + 0.35 * Math.sin(t * 3.1 + phase * 2.0), sag = Math.abs(belly) * 0.12;
  for (let i = 0, o = 0; i <= SAIL_ROWS; i++) {
    const s = i / SAIL_ROWS;
    const px = lerp(A.x, B.x, s), py = lerp(A.y, B.y, s), pz = lerp(A.z, B.z, s);
    const a = twist * s, ca = Math.cos(a), sa = Math.sin(a);
    const c0x = lerp(Cw.x, B.x, s) - px, cy = lerp(Cw.y, B.y, s) - py, c0z = lerp(Cw.z, B.z, s) - pz;
    const cx = c0x * ca + c0z * sa, cz = -c0x * sa + c0z * ca;
    const chord = Math.hypot(cx, cy, cz), rowFill = 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, s * 1.15 + 0.1));
    // The flapping needs some cloth to show: near the head it keeps the amplitude of a 1 m chord.
    const flapAmp = luff * gustiness * Math.max(chord, Math.min(1, (1 - s) * 6));
    const flog = 1 + luff * (0.1 * Math.sin(s * 9 - t * 17 + phase) + 0.05 * Math.sin(s * 15 + t * 11 + phase));   // the leech snakes in and out
    for (let j = 0; j <= SAIL_COLS; j++, o += 3) {
      const r = j / SAIL_COLS;
      const fill = Math.sin(Math.PI * Math.pow(r, 0.8)) * rowFill;
      const flap = flapAmp * Math.pow(r, 0.7) * (Math.sin(r * 7 - t * 14 + s * 5 + phase) * 0.26 + Math.sin(r * 4 + t * 22 + s * 9 + phase) * 0.1);
      const d = chord * belly * fill + flap;
      const rr = r * (1 + (flog - 1) * r);
      arr[o] = px + cx * rr + nx * d;
      arr[o + 1] = py + cy * rr + ny * d - chord * sag * fill + (flog - 1) * r * 0.6;
      arr[o + 2] = pz + cz * rr + nz * d;
    }
  }
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

// Masthead streamer: a short ribbon that trails downwind (apparent wind) and ripples.
const STREAM_SEG = 5, STREAM_LEN = 2.6;
function makeStreamer(material) {
  const g = new THREE.BufferGeometry(), idx = [];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((STREAM_SEG + 1) * 6), 3));
  for (let k = 0; k < STREAM_SEG; k++) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.castShadow = true;
  return mesh;
}
function shapeStreamer(mesh, t, strength) {
  const pos = mesh.geometry.attributes.position, arr = pos.array;
  for (let k = 0, o = 0; k <= STREAM_SEG; k++, o += 6) {
    const u = k / STREAM_SEG, x = Math.sin(u * 5.5 - t * 13) * 0.3 * u, h = 0.27 * (1 - 0.75 * u);
    const z = u * STREAM_LEN * (0.45 + 0.55 * strength), droop = -u * u * 1.4 * (1 - strength);
    arr[o] = x; arr[o + 1] = h + droop; arr[o + 2] = z; arr[o + 3] = x; arr[o + 4] = -h + droop; arr[o + 5] = z;
  }
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
}

function buildBoatModel() {
  const root = new THREE.Group();
  const toon = (color, extra = {}) => makeToonMaterial({ color, key: 'boat', ...extra });
  const add = (parent, geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  };
  const mTrim = toon(C.trim), mSpar = toon(C.spar), mCabin = toon(C.cabin), mStripe = toon(C.stripe);

  const hull = new THREE.Mesh(buildHullGeometry(), toon(0xffffff, { vertexColors: true, side: THREE.DoubleSide }));
  hull.castShadow = hull.receiveShadow = true; root.add(hull);
  add(root, new THREE.BoxGeometry(0.12, 0.95, 1.5), toon(C.bottom), 0, -0.95, 0.2);              // keel fin
  add(root, new THREE.BoxGeometry(1.25, 0.5, 2.0), mCabin, 0, 0.92, 0.6);                        // cabin
  add(root, new THREE.BoxGeometry(1.4, 0.08, 2.15), mStripe, 0, 1.2, 0.6);                       // cabin roof
  for (const sx of [1, -1]) add(root, new THREE.BoxGeometry(0.07, 0.2, 2.1), mTrim, sx * 0.72, 0.74, -1.65);   // coamings
  add(root, new THREE.BoxGeometry(1.3, 0.12, 0.3), mTrim, 0, 0.72, -2.55);                       // stern thwart
  add(root, new THREE.CylinderGeometry(0.06, 0.085, MAST_TOP - 0.6, 6), mSpar, 0, (MAST_TOP + 0.6) / 2, MAST_Z);   // mast
  const stay = add(root, new THREE.CylinderGeometry(0.015, 0.015, 1, 4), mTrim, 0, 0, 0);        // forestay, bow → mast
  const sa = new THREE.Vector3(0, 1.0, BOW_Z - 0.05), sb = new THREE.Vector3(0, 7.6, MAST_Z);
  stay.position.copy(sa).add(sb).multiplyScalar(0.5); stay.scale.y = sa.distanceTo(sb);
  stay.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), sb.clone().sub(sa).normalize());

  // Boom and mainsail swing together about the mast.
  const boomPivot = new THREE.Group(); boomPivot.position.set(0, BOOM_Y, MAST_Z); root.add(boomPivot);
  const boom = add(boomPivot, new THREE.CylinderGeometry(0.05, 0.05, BOOM_LEN, 6), mSpar, 0, 0, -BOOM_LEN / 2);
  boom.rotation.x = Math.PI / 2;
  const main = makeSail(C.main, C.stripe); boomPivot.add(main);
  const jib = makeSail(C.jib, C.main); root.add(jib);

  // Wind streamer at the masthead (trails downwind).
  const pennant = makeStreamer(toon(C.pennant, { side: THREE.DoubleSide }));
  pennant.material.emissive.set(C.pennant).multiplyScalar(0.45);
  pennant.position.set(0, MAST_TOP + 0.25, MAST_Z); root.add(pennant);

  // Tiller + rudder blade share one pivot at the transom.
  const tiller = new THREE.Group(); tiller.position.set(0, 0.9, STERN_Z + 0.1); root.add(tiller);
  add(tiller, new THREE.BoxGeometry(0.06, 0.06, 1.2), mTrim, 0, 0.05, 0.6);
  add(tiller, new THREE.BoxGeometry(0.07, 1.5, 0.42), toon(C.bottom), 0, -0.85, -0.25);

  // Captain: capsule body, head, sun hat, an arm on the tiller.
  const captain = new THREE.Group(); captain.position.set(0, 0.78, -2.15); root.add(captain);
  // The sailor at the helm is the same character as on foot, in a seated pose with a hand on the tiller.
  const sailor = poseSeated(buildCharacter());
  sailor.root.position.y = -0.42;
  sailor.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  captain.add(sailor.root);

  // Stern lantern on a short pole (starboard quarter, clear of the rod at the port side). sky.js lights it at night.
  const lanternMat = new THREE.MeshBasicMaterial({ color: '#5a4a32' });
  const pole = add(root, new THREE.CylinderGeometry(0.03, 0.035, 1.05, 5), mTrim, -0.62, 1.15, STERN_Z + 0.45);
  pole.castShadow = false;
  const lantern = new THREE.Group(); lantern.position.set(-0.62, 1.82, STERN_Z + 0.45); root.add(lantern);
  const mDark = toon('#3b3631');
  add(lantern, new THREE.CylinderGeometry(0.03, 0.15, 0.1, 6), mDark, 0, 0.2, 0);
  add(lantern, new THREE.CylinderGeometry(0.12, 0.12, 0.05, 6), mDark, 0, -0.17, 0);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.28, 6), lanternMat); lantern.add(glass);

  return { root, boomPivot, main, jib, pennant, tiller, captain, lantern, lanternMat };
}

// ───────────────────────────── Wake + spray ─────────────────────────────
const WAKE_MAX = 90, WAKE_LIFE = 6, WAKE_STEP = 0.5;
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
        float u = abs(vData.x), age = vData.y, d = vData.w;
        float n = twNoise(vW * 1.6) * 0.6 + twNoise(vW * 4.3 + uT * 0.2) * 0.4;
        float edge = smoothstep(0.42, 0.8, u) * (1.0 - smoothstep(0.9, 1.0, u));          // the two arms of the V
        float churn = smoothstep(6.4, 8.0, d) * (1.0 - u * u) * (1.0 - age) * (1.0 - age);   // bubbly water astern
        float m = max(edge * (1.0 - age * 0.7), churn * 1.15) * vData.z * (1.0 - smoothstep(0.75, 1.0, age));
        float solid = smoothstep(n * 0.62 + 0.10, n * 0.62 + 0.15, m);
        float lace = smoothstep(n * 0.62 - 0.08, n * 0.62 - 0.04, m) * 0.4;
        float a = max(solid, lace) * mix(0.92, 0.4, uDive);
        vec3 col = uFoam;
        if (uBio > 0.0) {   // at night the churned water glows: teal light with brighter sparks
          float spk = smoothstep(0.30, 0.42, twNoise(vW * 3.1 + uT * 0.8) * twNoise(vW * 6.7 - uT * 1.4));
          col = mix(uFoam, uBioCol * (0.8 + 0.9 * spk), uBio * (0.45 + 0.55 * spk));
          a = max(a, uBio * spk * smoothstep(0.02, 0.2, m) * 0.95);
        }
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh);

  const trail = [];   // newest first: { x, z, lx, lz, t, s }
  const width = (d) => 1.05 * (1 - Math.exp(-d / 1.4)) + 0.13 * Math.max(0, d - 4);
  return {
    // (bx, bz): bow; (lx, lz): unit vector to port; strength 0..1 from boat speed.
    update(t, bx, bz, lx, lz, strength) {
      const last = trail[0];
      if (last && (t < last.t || Math.hypot(bx - last.x, bz - last.z) > 30)) trail.length = 0;   // clock or boat jumped
      if (!trail[0] || Math.hypot(bx - trail[0].x, bz - trail[0].z) > WAKE_STEP) trail.unshift({ x: bx, z: bz, lx, lz, t, s: strength });
      while (trail.length && (t - trail[trail.length - 1].t > WAKE_LIFE || trail.length > WAKE_MAX - 1)) trail.pop();
      let n = 0, d = 0, px = bx, pz = bz;
      const put = (x, z, kx, kz, age, s) => {
        d += Math.hypot(x - px, z - pz); px = x; pz = z;
        const w = width(d);
        for (const side of [1, -1]) {
          const o = n * 2 + (side > 0 ? 0 : 1), vx = x + kx * w * side, vz = z + kz * w * side;
          pos[o * 3] = vx; pos[o * 3 + 1] = ocean.heightAt(vx, vz, t) + 0.05; pos[o * 3 + 2] = vz;
          dat[o * 4] = side; dat[o * 4 + 1] = age; dat[o * 4 + 2] = s; dat[o * 4 + 3] = d;
        }
        n++;
      };
      put(bx, bz, lx, lz, 0, strength);   // live head pinned to the bow
      for (const s of trail) put(s.x, s.z, s.lx, s.lz, clamp((t - s.t) / WAKE_LIFE, 0, 1), s.s);
      g.attributes.position.needsUpdate = g.attributes.aData.needsUpdate = true;
      g.setDrawRange(0, Math.max(0, n - 1) * 6);
    },
  };
}

const SPRAY_MAX = 48;
function createSpray(scene) {
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), SPRAY_MAX);
  mesh.material.color = LOOK.spray;   // sky.js tints it (bioluminescent at night)
  mesh.frustumCulled = false; mesh.renderOrder = 3; scene.add(mesh);
  const parts = Array.from({ length: SPRAY_MAX }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 1, size: 0.1 }));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  let seed = 12345, next = 0, debt = 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };   // deterministic
  return {
    // Emit `rate` droplets per second at the bow, thrown out to both sides.
    update(dt, bow, fx, fz, lx, lz, speed, rate) {
      debt += rate * dt;
      while (debt >= 1) {
        debt -= 1;
        const s = parts[next]; next = (next + 1) % SPRAY_MAX;
        const side = rnd() < 0.5 ? -1 : 1, out = 0.8 + rnd() * 1.4, up = 1.4 + rnd() * 1.6, fw = speed * (0.35 + rnd() * 0.3);
        s.p.set(bow.x + lx * side * 0.2 - fx * rnd() * 0.9, bow.y + 0.1, bow.z + lz * side * 0.2 - fz * rnd() * 0.9);
        s.v.set(lx * side * out + fx * fw, up, lz * side * out + fz * fw);
        s.max = s.life = 0.45 + rnd() * 0.35; s.size = 0.07 + rnd() * 0.09;
      }
      parts.forEach((s, i) => {
        if (s.life > 0) { s.life -= dt; s.v.y -= 9.0 * dt; s.p.addScaledVector(s.v, dt); }
        const k = s.life > 0 ? s.size * Math.min(1, s.life / s.max * 2.5) : 0;
        mesh.setMatrixAt(i, m4.compose(s.p, q, sc.setScalar(k)));
      });
      mesh.instanceMatrix.needsUpdate = true;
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
  const model = buildBoatModel();
  const group = new THREE.Group(); group.add(model.root); group.rotation.order = 'YXZ'; scene.add(group);
  const wake = createWake(scene, ocean), spray = createSpray(scene);
  const groundAt = (x, z) => (world && world.groundAt ? world.groundAt(x, z) : -30);
  const windOf = (t) => (ocean.windAt ? ocean.windAt(t) : ocean.wind);

  // Dynamic state besides the public fields.
  const st = { lee: 0, yawRate: 0, sheet: -1, boom: 0, side: 0, luff: 0, hoist: 1, jib: 0, wing: 0, fillM: 0, fillJ: 0,
    twa: 0, awa: 0, aws: 0, ideal: 0.5, quality: 1, point: 'Beam reach', hint: '', trimHint: 0,
    heave: 0, heaveV: 0, pitch: 0, pitchV: 0, roll: 0, rollV: 0, heel: 0, bump: 0, capX: 0 };
  const F = { drive: 0, side: 0, luff: 0 }, G = { drive: 0, side: 0, luff: 0 }, bow = new THREE.Vector3();
  const tA = new THREE.Vector3(), tB = new THREE.Vector3(), tC = new THREE.Vector3();
  const spring = (x, v, target, w, z, dt) => v + ((target - x) * w * w - 2 * z * w * v) * dt;

  const pennantEmissive = model.pennant.material.emissive.clone();
  const boat = {
    group, position: group.position, heading: 0, speed: 0,
    driveMult: 1,                                  // multiplies the sails' driving force (sails upgrade); 1 = stock
    lantern: { anchor: model.lantern, glass: model.lanternMat },   // stern lantern: world position + glass material (sky.js)
    // crewed: false = nobody at the helm. The sails come down, input is ignored and she drifts to a stop
    // (update's input.crewed === false does the same for one call). autoTrim: true = the sheet trims itself
    // whenever W/S are not held.
    crewed: true, autoTrim: false,
    // puppet (crew.js, co-op guests): null, or { x, z, h, spd, sheet, hoist, yawRate }. While set, the host sails her:
    // update() takes position, heading, speed and sheet from it instead of sailing, and still draws rig, heel, swell and wake.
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
    update(dtIn, t, input) {
      const dt = clamp(dtIn || 0, 0, 0.05), pos = group.position;
      const crewed = boat.crewed && input?.crewed !== false;
      const rudder = crewed ? clamp(input?.rudder || 0, -1, 1) : 0, trim = crewed ? clamp(input?.trim || 0, -1, 1) : 0;
      st.hoist = clamp(st.hoist + (crewed ? dt : -dt) / HOIST_TIME, 0, 1);
      const pup = boat.puppet;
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
      const drive = F.drive * (Number.isFinite(boat.driveMult) ? boat.driveMult : 1);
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
      st.hint = !sailing ? '' : irons ? 'In irons: turn away from the wind'
        : F.luff > 0.4 ? 'Sail is luffing: haul in or bear away'
        : st.trimHint > 0 ? 'Haul in the sail' : st.trimHint < 0 ? 'Ease the sail out' : '';

      // Forward motion: drive against hull drag (plus the cost of turning hard).
      const v = boat.speed, over = Math.max(0, Math.abs(v) - HULL_SPEED * (boat.driveMult ?? 1));   // better sails also raise the speed where drag bites
      const drag = v * (DRAG_LIN + DRAG_QUAD * Math.abs(v) + DRAG_WALL * over * over + 0.12 * Math.abs(st.yawRate)) * (v < 0 ? 6 : 1);   // hulls hate going astern
      boat.speed += (drive - drag) * dt;
      if (hoist < 1) boat.speed *= Math.exp(-ANCHOR_DRAG * (1 - hoist) * dt);   // nobody aboard: she drifts to a stop
      st.lee += (-windward * F.side * 0.22 - st.lee) * Math.min(1, dt * 2);   // the keel resists, a little leeway remains

      // Rudder needs water flow; a becalmed bow slowly falls off the wind so nobody gets stuck in irons.
      const flow = clamp(Math.abs(v) / 2.6, 0, 1), steer = (0.16 + 0.84 * flow) * (v < -0.2 ? -0.6 : 1);
      let yawTarget = rudder * TURN_RATE * steer;
      if (Math.abs(twa) < NO_GO_IN + 0.1 && Math.abs(v) < 0.7) yawTarget -= (twa >= 0 ? 1 : -1) * 0.07;
      st.yawRate += (yawTarget - st.yawRate) * Math.min(1, dt * 3.5);
      boat.heading += st.yawRate * dt;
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
      const heelTarget = windward * Math.min(0.44, F.side * 0.2);                    // wind lays the boat over to leeward
      st.heel += (heelTarget - st.heel) * Math.min(1, dt * 2.2);
      st.heaveV = spring(st.heave, st.heaveV, (hB + hS + hP + hR + 2 * hC) / 6, 5.0, 0.55, dt);
      st.pitchV = spring(st.pitch, st.pitchV, Math.atan2(hB - hS, 5.8) * 1.5 + clamp((drive - drag) * 0.02, -0.03, 0.03), 4.5, 0.5, dt);
      st.rollV = spring(st.roll, st.rollV, Math.atan2(hP - hR, 2.0) * 1.3 + st.heel - st.yawRate * v * 0.02, 4.0, 0.5, dt);
      st.heave += st.heaveV * dt; st.pitch += st.pitchV * dt; st.roll += st.rollV * dt;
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
        st.fillM * camber, st.luff, t, 0, st.side * (0.07 + 0.16 * ease) * hoist);

      // Jib: sheeted to leeward, or goosewinged out to windward on a run so both sails show from above.
      const wing = Math.abs(awa) > 2.5 && boomAngle > 0.9 ? 1 : 0;
      st.wing += (wing - st.wing) * Math.min(1, dt * 2);
      st.jib += ((wing ? windward : -windward) - st.jib) * Math.min(1, dt * (wing || st.wing > 0.3 ? 2 : 4));
      tA.set(0, 1.05, BOW_Z - 0.15);
      tB.set(0, 7.3, MAST_Z + 0.12).lerp(tA, 1 - Math.max(hoist, 0.05));
      tC.set(st.jib * (0.3 + 0.75 * ease + 0.75 * st.wing) * hoist, 1.55 - 0.3 * (1 - hoist), MAST_Z - 0.65 + 0.5 * ease + 0.45 * st.wing);
      const jx = (tB.y - tA.y) * (tC.z - tA.z) - (tB.z - tA.z) * (tC.y - tA.y), jz = -(tB.y - tA.y) * (tC.x - tA.x);   // normal (x, z), head and tack on the centreline
      st.fillJ += (clamp((jx * wxl + jz * wzl) / (Math.hypot(jx, jz) + 1e-6) * 6, -1, 1) - st.fillJ) * kf;
      model.jib.visible = hoist > 0.06;
      shapeSail(model.jib, tA, tB, tC, st.fillJ * camber * 1.15, st.luff, t, 1.7);
      model.pennant.material.emissive.copy(pennantEmissive).multiplyScalar(LOOK.sailGlow.value / 0.62);
      model.pennant.rotation.y = Math.atan2(wxl, wzl) + 0.1 * Math.sin(t * 7.1) * gust;
      shapeStreamer(model.pennant, t, clamp(aws / 6, 0.15, 1));
      model.tiller.rotation.y += (-rudder * 0.45 - model.tiller.rotation.y) * Math.min(1, dt * 8);
      st.capX += (windward * 0.38 * clamp(Math.abs(st.heel) * 4, 0.25, 1) - st.capX) * Math.min(1, dt * 2);   // sits to windward
      model.captain.position.x = st.capX; model.captain.rotation.z = -st.roll * 0.7;

      // Wake and bow spray.
      bow.set(pos.x + fx * 3.6, pos.y, pos.z + fz * 3.6);
      const sp = Math.abs(boat.speed);
      wake.update(t, bow.x, bow.z, lx, lz, sstep(0.3, 3.2, sp));
      spray.update(dt, bow, fx, fz, lx, lz, boat.speed, boat.speed > 1.6 ? (boat.speed - 1.6) * 16 + Math.max(0, -st.pitchV) * 60 : 0);
    },
  };
  if (world && world.spawn) { group.position.set(world.spawn.x, 0, world.spawn.z); boat.heading = world.spawn.heading || 0; }
  return boat;
}

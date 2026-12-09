// Tidewright: weather. Fronts drift across the world with the prevailing wind and bring breeze, squalls, storms and fog.
// const weather = createWeather({ scene, camera, ocean, sky, state, boat, player, net });
//   weather.update(dt, t, focus)   once per frame, BEFORE the boat is stepped (it sets the wind and the sea)
//   weather.snapshot() / apply(s)  co-op: the host publishes snapshot() as presence w.wx, guests apply() it (under 200 bytes;
//                                  it carries the clock, a forced kind, a rogue wave and the latest lightning strike)
//   weather.state                  { wind: { dir (rad, blowing TOWARD, as ocean.wind), speed (m/s) }, rain, fog, storm, lightning, cloud, wave, chop, kind }
//   weather.onWave(fn)             fn({ phase: 'warn' | 'hit', x, z, dx, dz, strength, eta }) for rogue waves
//   weather.force(kind, opts)      tests and debugging: 'calm' | 'breezy' | 'squall' | 'storm' | 'fog' | null (back to the
//                                  drifting fronts). opts: { instant: true } skips the build-up; { veer: rad } turns the wind.
//   weather.shelter                0 close in to an island (big seas lie down) .. 1 open sea
//   weather.rogue(opts)            throw a rogue wave at the boat now (tests): { amp, lead, offset }
//   weather.at(x, z, T)            the weather a place has at weather time T: { sigma, fog, veer, kind }
//
// How it works. The pattern is a pure function of the game clock (day and time of day), so a save resumes in the same
// weather and co-op guests only need the host's clock: a handful of cells cross the map downwind, each a patch of wet
// weather (its severity "sigma" 0..1 reads as breezy, squall or storm) or a fog bank. How hard a cell bites depends on the
// place (atlas CLIMATE): mild around home, fierce near Whalebone, which also brews its own storms. The local values are
// then eased over tens of seconds, the sea building slowest, and handed to ocean.setWeather and sky.setWeather.
// With no cell overhead every output is exactly the fair-weather default, so a calm day is untouched.
import * as THREE from 'three';
import { audio as sharedAudio } from './audio.js';
import { SHARED } from './shared.js';
import { CLIMATE, WORLD_HALF, islandNear } from './atlas.js';

const TAU = Math.PI * 2;
const { clamp, lerp } = THREE.MathUtils;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapPi = (a) => a - TAU * Math.round(a / TAU);
const DAY_SECONDS = 20 * 60;   // state.js DAY_SECONDS (not imported: weather must also run without a game state)

// ───────────────────────── The drifting pattern ─────────────────────────
const KINDS = ['calm', 'breezy', 'squall', 'storm', 'fog'];
const FORCE = { calm: [0, 0], breezy: [0.18, 0], squall: [0.42, 0], storm: [0.85, 0], fog: [0, 1] };   // [sigma, fog]
const WET_CELLS = 9, FOG_CELLS = 2, CELLS = WET_CELLS + FOG_CELLS;
const TRACK = 2 * (WORLD_HALF + 3000);          // a cell's run across the map, m
// Wind directions. ocean.js is the truth: wind.dir is the direction the wind blows TOWARD (its vector is sin, cos of dir, and
// the waves run along it). atlas CLIMATE.prevailingDir is documented as FROM, so it is turned by PI here.
const PREVAILING_TOWARD = CLIMATE.prevailingDir + Math.PI;
const DRIFT_X = Math.sin(PREVAILING_TOWARD), DRIFT_Z = Math.cos(PREVAILING_TOWARD);   // the fronts drift downwind
const hash = (a, b, c) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

/** Storminess of a place, 0 calm .. 1 often stormy (atlas CLIMATE). */
export function storminessAt(x, z) {
  let k = CLIMATE.baseStorminess;
  for (const S of CLIMATE.storminess) k = lerp(k, S.k, 1 - sstep(0.45 * S.r, S.r, Math.hypot(x - S.x, z - S.z)));
  return k;
}

const _cell = { x: 0, z: 0, r: 0, e: 0, veer: 0, fog: false, env: 0 };
function cellAt(i, T) {
  const speed = 7 + 4 * hash(i, 1, 0), period = TRACK / speed;
  const u = T / period + hash(i, 2, 0), n = Math.floor(u), tau = u - n;
  const along = (tau - 0.5) * TRACK, across = (hash(i, n, 3) * 2 - 1) * WORLD_HALF;
  _cell.x = DRIFT_X * along + DRIFT_Z * across; _cell.z = DRIFT_Z * along - DRIFT_X * across;
  _cell.fog = i >= WET_CELLS;
  _cell.r = _cell.fog ? 1100 + 1300 * hash(i, n, 4) : 1600 + 1500 * hash(i, n, 4);
  _cell.e = 0.15 + 0.85 * hash(i, n, 5);
  _cell.veer = (hash(i, n, 6) * 2 - 1) * 0.7;
  _cell.env = Math.sqrt(Math.sin(Math.PI * tau));     // cells grow in and die out at the ends of their run
  return _cell;
}

/** Weather of a place at weather time T, before any easing: sigma (wet severity 0..1), fog 0..1, veer (rad). */
function sample(x, z, T, out) {
  const k = storminessAt(x, z), bite = lerp(0.42, 1.5, k);
  let sigma = 0, fog = 0, veer = 0;
  for (let i = 0; i < CELLS; i++) {
    const c = cellAt(i, T), dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
    if (d >= c.r) continue;
    const w = (1 - sstep(0.35 * c.r, c.r, d)) * c.env;
    if (c.fog) { fog = Math.max(fog, w * Math.min(1, c.e * 1.6)); continue; }
    sigma = Math.max(sigma, w * c.e * bite);
    // The wind backs or veers under a cell, and swings as its front passes over.
    veer += w * (c.veer + 0.4 * clamp((dx * DRIFT_X + dz * DRIFT_Z) / c.r, -1, 1));
  }
  // Places with a stormy climate brew their own weather, in long pulses.
  const own = Math.pow(sstep(0.4, 0.85, k), 0.7);
  if (own > 0) {
    sigma = Math.max(sigma, own * (0.5 + 0.34 * Math.sin(T * TAU / 900 + 1) + 0.16 * Math.sin(T * TAU / 337)));
    veer += own * 0.45 * Math.sin(T * TAU / 620);
  }
  if (WEATHER_HOOKS.adjust) { _adj.sigma = sigma; _adj.fog = fog; _adj.veer = veer; WEATHER_HOOKS.adjust(x, z, T, _adj); sigma = _adj.sigma; fog = _adj.fog; veer = _adj.veer; }
  out.sigma = Math.min(1, sigma); out.fog = fog * (1 - 0.8 * sstep(0.2, 0.6, sigma)); out.veer = clamp(veer, -1.1, 1.1);
  return out;
}
// seasons.js (Phase 8): the season's fronts and the storm season. adjust(x, z, T, o) changes o = { sigma, fog, veer } in place
// (a calm sample stays calm unless a season storm is over it). Null: the weather is exactly as before.
export const WEATHER_HOOKS = { adjust: null };
const _adj = { sigma: 0, fog: 0, veer: 0 };
const kindOf = (sigma, fog) => (sigma > 0.55 ? 'storm' : sigma > 0.27 ? 'squall' : fog > 0.45 ? 'fog' : sigma > 0.06 ? 'breezy' : 'calm');

// Piecewise-linear curves over sigma.
const curve = (pts) => (s) => {
  let i = 0;
  while (i < pts.length - 2 && pts[i + 1][0] <= s) i++;
  const a = pts[i], b = pts[i + 1];
  return lerp(a[1], b[1], clamp((s - a[0]) / (b[0] - a[0]), 0, 1));
};
const WIND_K = curve([[0, 1], [0.2, 1.36], [0.45, 1.8], [0.8, 2.3], [1, 2.6]]);   // times the fair-weather 7 m/s
const WAVE_K = curve([[0, 1], [0.2, 1.4], [0.45, 2.0], [0.8, 3.1], [1, 3.7]]);

// ───────────────────────── Rain: streaks wrapped around the camera, all on the GPU ─────────────────────────
const RAIN_N = 5200, RAIN_BOX = new THREE.Vector3(46, 28, 46);
function createRain(look) {
  const seed = new Float32Array(RAIN_N * 4 * 3), info = new Float32Array(RAIN_N * 4 * 3), idx = new Uint16Array(RAIN_N * 6);
  let s = 12345;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < RAIN_N; i++) {
    const x = rnd(), y = rnd(), z = rnd(), r = rnd();
    for (let v = 0; v < 4; v++) {
      const o = (i * 4 + v) * 3;
      seed[o] = x; seed[o + 1] = y; seed[o + 2] = z;
      info[o] = v >> 1; info[o + 1] = (v & 1) * 2 - 1; info[o + 2] = r;   // end 0 or 1, side -1 or 1, random
    }
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
  geo.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const uniforms = {
    uBox: { value: RAIN_BOX }, uCentre: { value: new THREE.Vector3() }, uOff: { value: new THREE.Vector3() },
    uStreak: { value: new THREE.Vector3(0, 1, 0) }, uAmount: { value: 0 }, uRes: { value: new THREE.Vector2(1280, 720) },
    uCol: { value: new THREE.Color('#dfeaf2') }, uAlpha: { value: 0.4 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      uniform vec3 uBox, uCentre, uOff, uStreak;
      uniform float uAmount;
      uniform vec2 uRes;
      attribute vec3 aInfo;
      varying float vA;
      varying float vSide;
      void main() {
        float k = 1.0 + 0.25 * floor(aInfo.z * 2.999);                 // three fall speeds (uOff wraps at 4 boxes)
        vec3 p = position * uBox + uOff * k;
        p = mod(p - uCentre + uBox * 0.5, uBox) + uCentre - uBox * 0.5;   // the box follows the camera, drops stay put
        vec3 tail = p + uStreak * k;
        vec4 a = projectionMatrix * viewMatrix * vec4(p, 1.0), b = projectionMatrix * viewMatrix * vec4(tail, 1.0);
        float show = step(fract(aInfo.z * 7.31), uAmount) * step(0.6, min(a.w, b.w)) * step(0.0, p.y);
        vec4 c = mix(a, b, aInfo.x);
        vec2 d = (b.xy / max(b.w, 0.001) - a.xy / max(a.w, 0.001)) * uRes;
        d = d / max(length(d), 0.0001);
        float px = clamp(0.016 * uRes.y * projectionMatrix[1][1] * 0.5 / c.w, 0.75, 2.5) * (uRes.y / 1080.0 > 1.5 ? 1.5 : 1.0);
        c.xy += vec2(-d.y, d.x) * aInfo.y * px / uRes * c.w * 2.0 * 0.5;
        vSide = aInfo.y;
        vA = show * (0.45 + 0.55 * fract(aInfo.z * 13.7)) * smoothstep(0.6, 3.0, c.w) * (1.0 - smoothstep(26.0, 44.0, c.w));
        gl_Position = show > 0.0 ? c : vec4(2.0, 2.0, 2.0, 0.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uCol; uniform float uAlpha;
      varying float vA; varying float vSide;
      void main() {
        gl_FragColor = vec4(uCol, vA * uAlpha * (1.0 - vSide * vSide * 0.6));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.visible = false; mesh.name = 'tw-rain';
  const size = new THREE.Vector2();
  mesh.onBeforeRender = (renderer) => { renderer.getDrawingBufferSize(size); uniforms.uRes.value.copy(size); };
  const fwd = new THREE.Vector3(), wrap = new THREE.Vector3(RAIN_BOX.x * 4, RAIN_BOX.y * 4, RAIN_BOX.z * 4);
  return {
    mesh,
    update(dt, camera, amount, windDir, windSpeed) {
      const on = amount > 0.01 && camera.position.y > 0.1;
      mesh.visible = on;
      if (!on) return;
      // Rain falls at about 13 m/s and is carried downwind; the streak is the path of about 1/14 s.
      const vx = Math.sin(windDir) * windSpeed * 0.55, vz = Math.cos(windDir) * windSpeed * 0.55, vy = -13;   // windDir: blowing toward
      const off = uniforms.uOff.value;
      off.x = (off.x + vx * dt) % wrap.x; off.y = (off.y + vy * dt) % wrap.y; off.z = (off.z + vz * dt) % wrap.z;
      uniforms.uStreak.value.set(-vx * 0.07, -vy * 0.07, -vz * 0.07);
      camera.getWorldDirection(fwd);
      uniforms.uCentre.value.copy(camera.position).addScaledVector(fwd, RAIN_BOX.x * 0.42);
      uniforms.uAmount.value = amount;
      if (look) uniforms.uCol.value.copy(look.foam.value).lerp(look.fogCol.value, 0.35);
    },
  };
}

// ───────────────────────── Spindrift: spray torn off the crests in a hard wind ─────────────────────────
const SPRAY_N = 140;
function createSpindrift(look, ocean) {
  const pos = new Float32Array(SPRAY_N * 3).fill(-999), vel = new Float32Array(SPRAY_N * 3), life = new Float32Array(SPRAY_N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aLife', new THREE.BufferAttribute(life, 1));
  const uniforms = { uCol: { value: new THREE.Color('#f4fbff') }, uScale: { value: 800 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`attribute float aLife; uniform float uScale; varying float vL;
      void main() { vL = aLife; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = aLife > 0.0 ? (0.5 + 1.3 * (1.0 - aLife)) * uScale / -mv.z : 0.0; }`,
    fragmentShader: /* glsl */`uniform vec3 uCol; varying float vL;
      void main() { float d = length(gl_PointCoord - 0.5) * 2.0; if (vL <= 0.0 || d > 1.0) discard;
        gl_FragColor = vec4(uCol, (1.0 - d) * (1.0 - d) * min(1.0, vL * 2.5) * 0.5);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false; points.renderOrder = 6; points.visible = false; points.name = 'tw-spindrift';
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer, scene, camera) => {
    renderer.getDrawingBufferSize(size); uniforms.uScale.value = size.y * 0.5 * camera.projectionMatrix.elements[5];
  };
  let next = 0, debt = 0, alive = 0, seed = 4242;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  return {
    points,
    update(dt, t, focus, windDir, windSpeed, wave) {
      const k = sstep(10.5, 16, windSpeed);
      if (k > 0 && focus) {
        debt = Math.min(6, debt + dt * 60 * k);
        const dx = Math.sin(windDir), dz = Math.cos(windDir), crest = 0.3 * wave;   // downwind
        for (let tries = 0; tries < 6 && debt >= 1; tries++) {
          const a = rnd() * TAU, r = 6 + rnd() * 52, x = focus.x + Math.cos(a) * r, z = focus.z + Math.sin(a) * r;
          const h = ocean.heightAt(x, z, t);
          if (h < crest) continue;
          debt -= 1;
          const i = next; next = (next + 1) % SPRAY_N;
          pos[i * 3] = x; pos[i * 3 + 1] = h + 0.15; pos[i * 3 + 2] = z;
          const sp = windSpeed * (0.45 + 0.3 * rnd());
          vel[i * 3] = dx * sp; vel[i * 3 + 1] = 0.6 + rnd() * 1.4; vel[i * 3 + 2] = dz * sp;
          life[i] = 1;
        }
      } else debt = 0;
      alive = 0;
      for (let i = 0; i < SPRAY_N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt * 0.9;
        if (life[i] <= 0) { life[i] = 0; pos[i * 3 + 1] = -999; continue; }
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        vel[i * 3 + 1] -= 2.2 * dt;
        alive++;
      }
      points.visible = alive > 0;
      if (alive > 0 || k > 0) { geo.attributes.position.needsUpdate = true; geo.attributes.aLife.needsUpdate = true; }
      if (look) uniforms.uCol.value.copy(look.foam.value);
    },
  };
}

// ───────────────────────── Lightning bolt: a jagged ribbon far off, drawn through the murk ─────────────────────────
const BOLT_SEG = 16, BOLT_BRANCH = 6;
function createBolt() {
  const nv = (BOLT_SEG + 1 + BOLT_BRANCH + 1) * 2, pos = new Float32Array(nv * 3), idx = [];
  for (let k = 0; k < BOLT_SEG; k++) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  const b0 = (BOLT_SEG + 1) * 2;
  for (let k = 0; k < BOLT_BRANCH; k++) idx.push(b0 + k * 2, b0 + k * 2 + 1, b0 + k * 2 + 2, b0 + k * 2 + 1, b0 + k * 2 + 3, b0 + k * 2 + 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ color: '#eef3ff', transparent: true, opacity: 0, fog: false, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.visible = false; mesh.name = 'tw-bolt';
  return {
    mesh,
    /** Shape a new bolt from the cloud base down to the sea at (x, z); (sx, sz) is the sideways unit vector as seen. */
    strike(x, z, sx, sz, dist, rnd) {
      const top = 230, w = dist * 0.0032;
      let ox = (rnd() - 0.5) * 60, branchAt = 4 + Math.floor(rnd() * 6), bx = 0, by = 0;
      for (let k = 0, o = 0; k <= BOLT_SEG; k++, o += 6) {
        const u = k / BOLT_SEG, y = top * (1 - u);
        if (k > 0 && k < BOLT_SEG) ox += (rnd() - 0.5) * 26;
        const cx = ox * (1 - u * 0.5), ww = w * (1 - 0.6 * u);
        pos[o] = x + sx * (cx - ww); pos[o + 1] = y; pos[o + 2] = z + sz * (cx - ww);
        pos[o + 3] = x + sx * (cx + ww); pos[o + 4] = y; pos[o + 5] = z + sz * (cx + ww);
        if (k === branchAt) { bx = cx; by = y; }
      }
      const dir = rnd() < 0.5 ? -1 : 1;
      for (let k = 0, o = (BOLT_SEG + 1) * 6; k <= BOLT_BRANCH; k++, o += 6) {
        const u = k / BOLT_BRANCH, cx = bx + dir * u * (30 + rnd() * 14) + (k > 0 ? (rnd() - 0.5) * 10 : 0), y = by - u * 70, ww = w * 0.5 * (1 - u);
        pos[o] = x + sx * (cx - ww); pos[o + 1] = y; pos[o + 2] = z + sz * (cx - ww);
        pos[o + 3] = x + sx * (cx + ww); pos[o + 4] = y; pos[o + 5] = z + sz * (cx + ww);
      }
      geo.attributes.position.needsUpdate = true;
    },
    show(k) { mat.opacity = k; mesh.visible = k > 0.01; },
  };
}

// ───────────────────────── Sound: thunder, and a quiet bed of rain and wind (procedural WebAudio) ─────────────────────────
function createAudio() {
  let ctx = null, master = null, noise = null, rainGain = null, windGain = null, windFilter = null, seaGain = null, seaFilter = null, failed = false;
  const A = { volume: 0.6, ready: false };
  function start() {
    if (ctx || failed) return;
    try {
      ctx = sharedAudio.ctx; if (!ctx) { failed = true; return; }   // the shared context (audio.js)
      master = ctx.createGain(); master.gain.value = A.volume; master.connect(sharedAudio.out);
      // Four seconds of brown noise, shared by everything.
      const len = ctx.sampleRate * 4, data = new Float32Array(len);
      let b = 0, s = 99991;
      for (let i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; b = (b + 0.04 * (s / 2147483648 - 1)) / 1.04; data[i] = b * 3.2; }
      for (let i = 0; i < 2000; i++) { const u = i / 2000; data[i] = data[i] * u + data[len - 2000 + i] * (1 - u); }   // click-free loop
      noise = ctx.createBuffer(1, len, ctx.sampleRate); noise.copyToChannel(data, 0);
      const bed = (type, freq, q) => {
        const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
        const g = ctx.createGain(); g.gain.value = 0;
        src.connect(f); f.connect(g); g.connect(master); src.start(0, Math.random() * 3);
        return [g, f];
      };
      // Rain is its own buffer: a soft hiss with drops pattering on top (brown noise through a highpass was a thin, even hiss).
      // Drops wrap round the end of the buffer, so it loops without a seam.
      const rl = ctx.sampleRate * 3, rd = new Float32Array(rl); let lastW = 0, rs = 4242;
      const rr = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 2147483648 - 1; };
      for (let i = 0; i < rl; i++) { lastW = lastW * 0.6 + rr() * 0.4; rd[i] = lastW * 0.3; }
      for (let k = 0, nd = 3 * 190; k < nd; k++) {
        const at = Math.floor(((rr() + 1) / 2) * rl), amp = 0.25 + 0.75 * ((rr() + 1) / 2) ** 2, len2 = Math.floor(ctx.sampleRate * 0.006);
        for (let j = 0; j < len2; j++) rd[(at + j) % rl] += rr() * amp * 0.5 * Math.exp(-j / (ctx.sampleRate * 0.0013));
      }
      const rainBuf = ctx.createBuffer(1, rl, ctx.sampleRate); rainBuf.copyToChannel(rd, 0);
      {
        const src = ctx.createBufferSource(); src.buffer = rainBuf; src.loop = true;
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700; hp.Q.value = 0.5;
        const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 7500; lp2.Q.value = 0.5;
        rainGain = ctx.createGain(); rainGain.gain.value = 0; src.connect(hp); hp.connect(lp2); lp2.connect(rainGain); rainGain.connect(master); src.start(0, Math.random() * 2);
      }
      [windGain, windFilter] = bed('bandpass', 260, 0.7);
      // The sea itself: a low wash that swells and falls with a slow swell (about nine seconds), louder when the waves are big.
      [seaGain, seaFilter] = bed('lowpass', 520, 0.5);
      A.ready = true;
    } catch (e) { failed = true; ctx = null; }
  }
  sharedAudio.onReady(start);
  A.update = (rain, windSpeed, t, muffled, sea = 1) => {
    if (!A.ready) return;
    const now = ctx.currentTime, m = muffled ? 0.25 : 1;
    master.gain.setTargetAtTime(A.volume, now, 0.2);
    rainGain.gain.setTargetAtTime(rain * 0.3 * m, now, 0.4);
    const w = sstep(9, 19, windSpeed);
    seaGain.gain.setTargetAtTime(muffled ? 0 : (0.05 + 0.035 * Math.min(2, sea) + 0.05 * w) * (1 + 0.4 * Math.sin(t * 0.69)), now, 0.5);   // (under water dive.js has its own bed)
    seaFilter.frequency.setTargetAtTime(380 + 260 * Math.min(2, sea) + 300 * w, now, 0.8);
    windGain.gain.setTargetAtTime(w * (0.5 + 0.2 * Math.sin(t * 0.9) + 0.12 * Math.sin(t * 2.3)) * 0.5 * m, now, 0.3);
    windFilter.frequency.setTargetAtTime(220 + 260 * w + 60 * Math.sin(t * 0.6), now, 0.3);
  };
  /** A thunderclap `delay` seconds from now; near 0..1 (1 = overhead: a sharper crack before the rumble). */
  A.thunder = (delay, near) => {
    if (!A.ready || ctx.state !== 'running') return false;
    const t0 = ctx.currentTime + Math.max(0, delay), dur = 3.2 + 2.2 * Math.random();
    const src = ctx.createBufferSource(); src.buffer = noise; src.playbackRate.value = 0.55 + 0.25 * Math.random();
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5;
    lp.frequency.setValueAtTime(260 + 900 * near, t0); lp.frequency.exponentialRampToValueAtTime(70, t0 + dur * 0.8);
    const g = ctx.createGain(), peak = 0.3 + 0.35 * near;
    g.gain.value = 0; g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(peak, t0 + 0.06);
    for (let k = 1; k <= 3; k++) g.gain.linearRampToValueAtTime(peak * (0.25 + 0.5 * Math.random()) * (1 - k / 4.5), t0 + dur * k / 4.5);   // rolling
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(lp); lp.connect(g); g.connect(master);
    src.start(t0, Math.random() * 0.5); src.stop(t0 + dur + 0.1);
    return true;
  };
  return A;
}

// ───────────────────────── The weather system ─────────────────────────
export function createWeather({ scene, camera, ocean, sky = null, state = null, boat = null, player = null, net = null }) {
  const BASE_DIR = ocean.weather ? ocean.weather.windDir : 0.8, BASE_SPEED = ocean.weather ? ocean.weather.windSpeed : 7;
  const look = ocean.look || null;
  const rain = createRain(look), spindrift = createSpindrift(look, ocean), bolt = createBolt(), audio = createAudio();
  const group = new THREE.Group(); group.name = 'tw-weather';
  group.add(rain.mesh, spindrift.points, bolt.mesh); scene.add(group);

  // Eased local values. They start at fair weather and stay bit-exact there until a cell arrives.
  const cur = { sigma: 0, fog: 0, veer: 0, speedK: 1, wave: 1, chop: 1, cloud: 0, rain: 0, cap: 0 };
  const tgt = { sigma: 0, fog: 0, veer: 0 };
  const W = {
    wind: { dir: BASE_DIR, speed: BASE_SPEED }, rain: 0, fog: 0, storm: 0, lightning: 0, cloud: 0, wave: 1, chop: 1, kind: 'calm',
  };
  let forced = null, forcedVeer = 0, T = 0, first = true, simT = 0, shelter = 1, hostForced = false;
  let guest = null;                    // co-op guest: { t: host weather time, at: local sim time it was read }
  const snap = { t: 0, f: 0, r: 0 };   // reused snapshot object
  const waveFns = [];
  let seed = 20261203;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const isGuest = () => !!net && net.mode === 'guest';
  const weatherTime = () => (state && state.g ? ((state.g.day || 1) - 1) * DAY_SECONDS + (state.g.time || 0) : T);
  const aboard = () => !!player && (player.mode === 'helm' || player.mode === 'crew');
  const ease = (k, to, dt, tau) => { cur[k] += (to - cur[k]) * (1 - Math.exp(-dt / tau)); if (Math.abs(to - cur[k]) < 1e-5) cur[k] = to; };

  // ---- lightning. Co-op: the host's strikes go out in snapshot() (place, weather time, bolt seed); guests draw the same
  // strikes at the same place and time instead of their own. The bolt's jag comes from its own seed, so it matches too.
  const L = { next: 8, at: -99, flash: 0, id: 0, x: 0, z: 0, T0: -99, seed: 0, seen: -1 };
  const _fwd = new THREE.Vector3();
  let bseed = 0;
  const boltRnd = () => { bseed = (bseed + 0x6D2B79F5) >>> 0; let r = bseed; r = Math.imul(r ^ (r >>> 15), r | 1); r ^= r + Math.imul(r ^ (r >>> 7), r | 61); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  /** A strike at (x, z), drawn and heard from where this player's camera is. */
  function boltAt(x, z, seed, t) {
    L.at = t; L.x = x; L.z = z; L.seed = seed >>> 0;
    const ex = x - camera.position.x, ez = z - camera.position.z, d = Math.hypot(ex, ez) || 1, dx = ex / d, dz = ez / d, dist = clamp(d, 120, 3000);
    bseed = L.seed; bolt.strike(x, z, dz, -dx, dist, boltRnd);
    audio.thunder(0.35 + dist / 230, clamp(1 - (dist - 260) / 520, 0, 1));
  }
  function strike(t) {
    camera.getWorldDirection(_fwd);
    const ahead = rnd() < 0.7, a = Math.atan2(_fwd.x, _fwd.z) + (ahead ? (rnd() - 0.5) * 1.1 : rnd() * TAU), dist = 260 + rnd() * 520;
    L.id = (L.id % 99999) + 1; L.T0 = T;
    boltAt(camera.position.x + Math.sin(a) * dist, camera.position.z + Math.cos(a) * dist, Math.floor(rnd() * 1e6), t);   // seed under 1e6: presence carries it
  }
  function lightning(dt, t) {
    const rate = sstep(0.5, 0.8, cur.sigma);
    if (rate > 0 && !(isGuest() && guest)) { L.next -= dt * rate; if (L.next <= 0) { L.next = 7 + rnd() * 22; strike(t); } }   // a guest sees the host's
    const u = t - L.at;
    let f = 0;
    if (u >= 0 && u < 1.2) {
      f = Math.exp(-u * 16);
      if (u > 0.11) f = Math.max(f, 0.75 * Math.exp(-(u - 0.11) * 20));
      if (u > 0.27) f = Math.max(f, 0.5 * Math.exp(-(u - 0.27) * 9));
    }
    L.flash = f < 0.01 ? 0 : f;
    bolt.show(u < 0.45 ? L.flash : 0);
  }

  // ---- rogue waves
  const ROGUE_SPEED = 10, ROGUE_LIFE = 21, WARN_AHEAD = 5.5;
  const R = { on: false, id: 0, x: 0, z: 0, dx: 0, dz: 1, amp: 0, t0: 0, T0: 0, warned: false, hit: false, next: 30, lastS: 0 };
  function startRogue(o, t) {
    R.on = true; R.id = o.id; R.x = o.x; R.z = o.z; R.dx = o.dx; R.dz = o.dz; R.amp = o.amp; R.t0 = o.t0; R.T0 = o.T0;
    R.warned = t - R.t0 > o.lead - WARN_AHEAD + 1.5; R.hit = false; R.lastS = 1e9; R.lead = o.lead;
    ocean.setRogue?.({ x: R.x, z: R.z, dx: R.dx, dz: R.dz, t0: R.t0, speed: ROGUE_SPEED, amp: R.amp, life: ROGUE_LIFE });
  }
  /** Aim a rogue wave at the boat (or the swimmer): it starts `lead` seconds away and builds as it comes. */
  function spawnRogue(t, opts = {}) {
    const onBoat = aboard() || (net && net.mode === 'host' && boat && boat.crewed !== false);
    const target = onBoat && boat ? boat.position : player && player.mode === 'swim' ? player.position : opts.force && boat ? boat.position : null;
    if (!target) return false;
    const lead = opts.lead ?? 9.5, a = W.wind.dir + (opts.angle ?? (rnd() - 0.5) * 0.9), dx = Math.sin(a), dz = Math.cos(a);
    const off = opts.offset ?? (rnd() + rnd() - 1) * 32;   // most are not dead on
    let tx = target.x, tz = target.z;
    if (target === boat?.position) { tx += Math.sin(boat.heading) * boat.speed * lead; tz += Math.cos(boat.heading) * boat.speed * lead; }   // where she will be
    startRogue({ id: (R.id % 9999) + 1, x: tx - dx * ROGUE_SPEED * lead + dz * off, z: tz - dz * ROGUE_SPEED * lead - dx * off, dx, dz,
      amp: opts.amp ?? 2.4 + 2.2 * sstep(0.5, 1, cur.sigma), t0: t, T0: T, lead }, t);
    return true;
  }
  const _ev = { phase: '', x: 0, z: 0, dx: 0, dz: 0, strength: 0, eta: 0 };
  function emit(phase, strength, eta) {
    _ev.phase = phase; _ev.x = R.x + R.dx * ROGUE_SPEED * (simT - R.t0); _ev.z = R.z + R.dz * ROGUE_SPEED * (simT - R.t0);
    _ev.dx = R.dx; _ev.dz = R.dz; _ev.strength = strength; _ev.eta = eta;
    for (const fn of waveFns) fn(_ev);
  }
  function rogues(dt, t) {
    if (!isGuest()) {
      if (hostForced) { hostForced = false; forced = null; forcedVeer = 0; }   // the host left: back to the drifting fronts
      if (!R.on && weather.autoRogues && cur.sigma > 0.5 && cur.wave > 2.2 && shelter > 0.9) {
        R.next -= dt;
        if (R.next <= 0) { R.next = lerp(75, 38, sstep(0.5, 1, cur.sigma)) * (0.7 + 0.6 * rnd()); spawnRogue(t); }
      } else if (cur.sigma <= 0.5) R.next = Math.min(R.next, 25);
    }
    if (!R.on) return;
    const age = t - R.t0;
    if (age >= ROGUE_LIFE || age < -1) { R.on = false; ocean.setRogue?.(null); return; }
    // Where is the crest relative to whoever is at risk here: the boat when aboard (or hosting), else a swimmer.
    const me = aboard() && boat ? boat.position : player && player.mode === 'swim' ? player.position : boat && !isGuest() ? boat.position : null;
    if (!me) return;
    const rx = me.x - R.x, rz = me.z - R.z, s = rx * R.dx + rz * R.dz - ROGUE_SPEED * age, l = rx * R.dz - rz * R.dx;
    // Time until the crest arrives, from how fast the gap is closing (a boat running before it is caught slowly).
    const closing = R.lastS < 1e8 && dt > 0 ? clamp((R.lastS - s) / dt, 1, 30) : ROGUE_SPEED, eta = s / closing;
    if (!R.warned && s > 0 && eta < WARN_AHEAD && Math.abs(l) < 60) {
      R.warned = true;
      if (player && (aboard() || player.mode === 'swim')) player.say?.('Big wave coming. Hold on!', t);
      emit('warn', clamp(R.amp / 4.2, 0, 1), eta);
    }
    if (!R.hit && R.lastS < 1e8 && R.lastS > 1.5 && s <= 1.5) {
      R.hit = true;
      const local = ocean.rogueAt ? ocean.rogueAt(me.x, me.z, t) : R.amp * Math.exp(-(l * l) / 2025);
      const strength = clamp(local / 4.2, 0, 1);
      if (strength > 0.12) {
        if (boat && !isGuest() && me === boat.position) boat.knock?.(R.dx, R.dz, strength);
        if (aboard() && strength >= 0.7) player.knockOverboard?.(R.dx, R.dz);
        emit('hit', strength, 0);
      }
    }
    R.lastS = s;
  }

  const weather = {
    state: W, group, audio, kinds: KINDS,
    autoRogues: true,                  // tests may switch the storm's own rogue waves off
    get forced() { return forced; },
    get time() { return T; },
    get rogueActive() { return R.on; },
    get shelter() { return shelter; },
    at(x, z, when = T) { const o = sample(x, z, when, { sigma: 0, fog: 0, veer: 0 }); o.kind = kindOf(o.sigma, o.fog); o.storminess = storminessAt(x, z); return o; },
    onWave(fn) { waveFns.push(fn); return () => { const i = waveFns.indexOf(fn); if (i >= 0) waveFns.splice(i, 1); }; },
    force(kind, opts = {}) {
      forced = kind && FORCE[kind] ? kind : null;
      forcedVeer = forced && Number.isFinite(opts.veer) ? opts.veer : 0; hostForced = false;
      if (opts.instant) first = true;
      return forced;
    },
    rogue(opts = {}) { return spawnRogue(simT, { force: true, ...opts }); },
    strike() { strike(simT); },
    /** The latest strike, here: { id, x, z, at (local sim time), T0 (weather time), seed } (tests). */
    get lastStrike() { return { id: L.id, x: L.x, z: L.z, at: L.at, T0: L.T0, seed: L.seed }; },

    update(dt, t, focus) {
      simT = t;
      // Weather clock: the game clock (the host's, for a guest), so the pattern survives saves and matches across players.
      if (isGuest() && guest) T = guest.t + (t - guest.at);
      else { guest = null; T = state && state.g ? weatherTime() : T + dt; }

      // Where the weather is read: the boat or the player, whichever the game is following.
      const fx = focus ? focus.x : 0, fz = focus ? focus.z : 0;
      if (forced) { tgt.sigma = FORCE[forced][0]; tgt.fog = FORCE[forced][1]; tgt.veer = forcedVeer; }
      else sample(fx, fz, T, tgt);

      const s = tgt.sigma, f = tgt.fog;
      // Shelter: close in to an island the big seas lie down (docks and beaches are not swamped), the wind does not.
      shelter = s > 0 ? sstep(0, 350, islandNear(fx, fz).dist) : 1;
      const open = WAVE_K(s);
      const speedK = WIND_K(s) * (1 - 0.5 * f), wave = (1 + (open - 1) * (0.18 + 0.82 * shelter)) * (1 - 0.3 * f), chop = 1 + 1.6 * s - 0.4 * f;
      const cloud = Math.max(sstep(0.04, 0.7, s), 0.55 * f), rainT = sstep(0.27, 0.6, s), cap = 0.03 * sstep(0.1, 0.4, s) - 0.05 * sstep(0.5, 0.9, s);   // early whitecaps in a breeze; storm seas foam plenty on their own
      if (first) {
        first = false;
        Object.assign(cur, { sigma: s, fog: f, veer: tgt.veer, speedK, wave, chop, cloud, rain: rainT, cap });
      } else {
        ease('sigma', s, dt, 25); ease('fog', f, dt, 40); ease('veer', tgt.veer, dt, 28); ease('speedK', speedK, dt, 20);
        ease('wave', wave, dt, wave > cur.wave ? 55 : 80);     // the sea builds slowly and lies down more slowly still
        ease('chop', chop, dt, 15); ease('cloud', cloud, dt, 30); ease('rain', rainT, dt, 12); ease('cap', cap, dt, 20);
      }

      // Squalls and storms are gusty on top of the ocean's own gusts; fair weather adds nothing.
      const gust = cur.sigma > 0 ? 1 + cur.sigma * (0.11 * Math.sin(t * TAU / 9.3 + 1) + 0.05 * Math.sin(t * TAU / 5.1) + 0.06 * Math.sin(t * TAU / 23)) : 1;
      const dir = cur.veer === 0 ? BASE_DIR : BASE_DIR + cur.veer;
      ocean.setWeather?.({ windDir: dir, windSpeed: BASE_SPEED * cur.speedK * gust, wave: cur.wave, chop: cur.chop, rain: cur.rain, cap: cur.cap,
        murk: 0.8 * cur.cloud * cur.cloud });

      lightning(dt, t);
      rogues(dt, t);
      sky?.setWeather?.({ cloud: cur.cloud, rain: cur.rain, fog: cur.fog, flash: L.flash });

      const wind = ocean.wind || W.wind;
      W.wind.dir = wind.dir; W.wind.speed = wind.speed;
      W.rain = cur.rain; W.fog = Math.min(1, cur.fog + 0.3 * cur.rain); W.storm = cur.sigma; W.lightning = L.flash;
      W.cloud = cur.cloud; W.wave = cur.wave; W.chop = cur.chop; W.kind = kindOf(cur.sigma, cur.fog);

      const under = camera.position.y < 0.1 || SHARED.diveMix.value > 0.5 || SHARED.indoors.value > 0.5;   // (below deck: no rain in the cabin)
      rain.update(dt, camera, under ? 0 : cur.rain, wind.dir, wind.speed);
      spindrift.update(dt, t, focus, wind.dir, wind.speed, cur.wave);
      audio.update(cur.rain, wind.speed, t, camera.position.y < 0.1, cur.wave);
    },

    /** Co-op, host: a small object for the presence field w.wx (reused; about 60 bytes as JSON). */
    snapshot() {
      snap.t = Math.round(T * 10) / 10;
      snap.f = forced ? KINDS.indexOf(forced) + 1 : 0;
      if (R.on) {
        if (!Array.isArray(snap.r)) snap.r = [0, 0, 0, 0, 0, 0, 0];
        const r = snap.r;
        r[0] = R.id; r[1] = Math.round(R.x); r[2] = Math.round(R.z); r[3] = Math.round(Math.atan2(R.dx, R.dz) * 1000);
        r[4] = Math.round(R.amp * 10); r[5] = Math.round(R.T0 * 10) / 10; r[6] = Math.round(R.lead * 10);
      } else snap.r = 0;
      // The latest lightning strike for 2 s after it: [id, x, z, weather time x10, bolt seed].
      if (L.id && T - L.T0 >= 0 && T - L.T0 < 2) {
        if (!Array.isArray(snap.l)) snap.l = [0, 0, 0, 0, 0];
        const l = snap.l; l[0] = L.id; l[1] = Math.round(L.x); l[2] = Math.round(L.z); l[3] = Math.round(L.T0 * 10); l[4] = L.seed;
      } else snap.l = 0;
      return snap;
    },
    /** Co-op, guest: follow the host's weather. Safe with anything (bad data is ignored). */
    apply(s) {
      if (!s || typeof s !== 'object' || !Number.isFinite(s.t)) return;
      if (!guest) guest = { t: s.t, at: simT, raw: s.t };
      else if (s.t !== guest.raw) {
        // Only re-anchor on a real jump (sleep, a new day): small network jitter must not shake the clock.
        const est = guest.t + (simT - guest.at);
        if (Math.abs(s.t - est) > 1.5) { guest.t = s.t; guest.at = simT; }
        guest.raw = s.t;
      }
      const k = Number.isInteger(s.f) && s.f > 0 ? KINDS[s.f - 1] : null;
      if (k !== forced) { forced = k && FORCE[k] ? k : null; forcedVeer = 0; }
      hostForced = !!forced;
      const r = s.r;
      if (Array.isArray(r) && r.length >= 7 && r.every(Number.isFinite)) {
        if (r[0] !== R.id || !R.on) {
          const est = guest.t + (simT - guest.at), age = clamp(est - r[5], 0, ROGUE_LIFE), a = r[3] / 1000;
          if (age < ROGUE_LIFE - 0.5 && (r[0] !== R.id || age < 2)) startRogue({ id: r[0], x: r[1], z: r[2], dx: Math.sin(a), dz: Math.cos(a), amp: clamp(r[4] / 10, 0, 6), t0: simT - age, T0: r[5], lead: r[6] / 10 }, simT);
        }
      }
      const l = s.l;
      if (Array.isArray(l) && l.length >= 5 && l.every(Number.isFinite) && l[0] !== L.seen) {
        L.seen = l[0];
        const age = guest.t + (simT - guest.at) - l[3] / 10;
        if (age > -1 && age < 1.2 && Math.abs(l[1]) < 1e6 && Math.abs(l[2]) < 1e6) { L.id = l[0]; L.T0 = l[3] / 10; boltAt(l[1], l[2], l[4], simT - clamp(age, 0, 1.2)); }
      }
    },
  };
  return weather;
}

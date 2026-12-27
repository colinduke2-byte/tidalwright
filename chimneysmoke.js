// Tidewright: the smoke of a chimney (one Points draw for a whole town, moved by its shader), and how a house's fire draws by the clock.
// Gullhaven's own chimneys are found in town-dress.js makeSmoke; Ravenhithe's are in regions/north/lights.js. Nothing here belongs to one region.
import * as THREE from 'three';
import { HAZE, SKY_GLSL, HAZE_GLSL } from './horizon.js';
import { SHARED } from './shared.js';

const fract = (v) => v - Math.floor(v), hash = (x, y = 0, z = 0) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + 1.3) * 43758.5453);
export const PUFFS = 14, SMOKE_FAR = 2600;
export const MAXH = 32;
const ramp = (h, a, b) => Math.max(0, Math.min(1, (h - a) / 0.3)) * Math.max(0, Math.min(1, (b - h) / 0.5));
/** How well a house's fire draws at hour h, 0..1. */
export function fireAt(key, h) {
  if (key === 'tavern') return Math.max(ramp(h, 6.5, 24.6), h < 1 ? 0.6 * (1 - h) : 0);
  if (key === 'cannery') return ramp(h, 7, 17.5);
  if (key === 'office' || key === 'school') return 0.7 * ramp(h, 7.6, key === 'school' ? 15.2 : 17);
  if (key === 'museum' || key === 'aquarium' || key === 'chandlery') return 0.45 * ramp(h, 8.2, 13);
  if (!key.startsWith('cottage')) return 0;
  const n = +key.slice(7), q = (hash(n, 111) - 0.5) * 0.9;   // no two kitchens to the minute, and not every house lights a fire at noon
  return Math.max(ramp(h, 5.6 + q, 8.8 + q), n % 3 ? 0.8 * ramp(h, 11.6 + q, 13.6 + q) : 0, ramp(h, 16.8 + q, 22 + q));
}
const SMOKE_VERT = /* glsl */`
  attribute vec4 aS;                       // x: where in its life the puff starts, y: a number of its own, z: its stack's share, w: which house
  uniform float uT, uScale, uNight, uUp[${MAXH}], uTwHzNear, uTwHzFar;
  uniform vec3 uWind, uTone, uGlim;        // the way the wind blows (x, z) and its speed (m/s); the smoke's own colour; what the fire and the lit windows give its foot at night
  uniform float uDim, uThin, uTall;        // how dark it goes at night; how strong it is; how much higher than Gullhaven's it climbs
  varying vec4 vC;
  ${SKY_GLSL}
  ${HAZE_GLSL}
  void main() {
    float life = (9.0 + 3.0 * aS.y) * uTall, age = fract(uT / life + aS.x), up = uUp[int(aS.w + 0.5)] * aS.z, sp = min(uWind.z, 14.0);
    // it leaves the pot straight up and bends over: more wind, flatter and longer
    float rise = uTall * (6.2 - 0.28 * sp) * (1.0 - exp(-age * 2.0)), run = (0.8 + 0.95 * sp) * age * (0.35 + 0.65 * age);
    float wob = sin(uT * 0.7 + aS.y * 40.0 + age * 7.0) * 0.5 * age;
    vec3 p = position + vec3(uWind.x * run - uWind.y * wob, rise, uWind.y * run + uWind.x * wob);
    vec4 wp = modelMatrix * vec4(p, 1.0), mv = viewMatrix * wp;
    vec3 cr = wp.xyz - cameraPosition;
    float hd = length(cr), d = max(-mv.z, 0.5), rw = (0.2 + 1.25 * pow(age, 0.75)) * (0.85 + 0.3 * aS.y) * uScale / d, r = max(rw, 1.0);
    float hk = clamp(twAirK(uTwHzNear, uTwHzFar, hd * twHazeScale(cameraPosition.y, max(wp.y, 0.0))) * uHazeP.z, 0.0, 1.0);
    float a = uThin * up * smoothstep(0.0, 0.07, age) * pow(1.0 - age, 1.25) * (rw / r) * smoothstep(1.5, 6.0, d) * (1.0 - smoothstep(${(SMOKE_FAR * 0.6).toFixed(1)}, ${SMOKE_FAR.toFixed(1)}, hd));
    // lit by the sky it hangs in: near white by day, the horizon's own colour toward dusk, a dim grey at night
    vec3 c = mix(uTone, uHzCol, 0.38) * mix(1.0, uDim, uNight) * (0.9 + 0.16 * aS.y) + uGlim * uNight * exp(-6.0 * age);
    vC = vec4(mix(c, twHorizon(-cr), hk), a);
    gl_Position = projectionMatrix * mv; gl_PointSize = 2.0 * r;
    if (a < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);   // a cold hearth: off screen, nothing drawn
  }`;
const SMOKE_FRAG = /* glsl */`
  varying vec4 vC;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q); if (r2 >= 1.0) discard;
    gl_FragColor = vec4(vC.rgb * (1.06 - 0.1 * q.y - 0.06), vC.a * (1.0 - r2) * (1.0 - 0.45 * r2));
    #include <colorspace_fragment>
  }`;
let _smokeMat = null;
/** The smoke's material (one, shared: town.js warm compiles it before the first sight of the town). */
export function smokeMaterial() { return _smokeMat ?? (_smokeMat = newSmoke()); }
function newSmoke() {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uT: { value: 0 }, uScale: { value: 400 }, uNight: { value: 0 }, uTone: { value: new THREE.Color(0.80, 0.81, 0.83) }, uGlim: { value: new THREE.Color(0, 0, 0) }, uDim: { value: 0.08 }, uThin: { value: 0.42 }, uTall: { value: 1 }, uUp: { value: new Array(MAXH).fill(0) }, uWind: { value: new THREE.Vector3(0, 1, 3) },
      uHzCol: HAZE.hz, uZenCol: HAZE.zen, uGlowCol: HAZE.glow, uGlowK: HAZE.glowK, uBandK: HAZE.bandK, uSkySun: SHARED.sunDir, uIsleAir: HAZE.isle, uIsleTint: HAZE.isleTint, uHazeP: HAZE.p, uTwHzNear: HAZE.near, uTwHzFar: HAZE.far,
    },
    vertexShader: SMOKE_VERT, fragmentShader: SMOKE_FRAG, transparent: true, depthWrite: false, depthTest: true, fog: false, toneMapped: false,
  });
  m.name = 'tw-town-smoke'; return m;
}
/** A stand-in for the compile pass (town.js warm). */
export function smokeStandIn() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute([0, 0, 0, 0], 4)); return new THREE.Points(g, smokeMaterial()); }
const _sz = new THREE.Vector2();
export function smokeBeforeRender(renderer, scene, camera) {
  if (!camera.isPerspectiveCamera) return;
  renderer.getDrawingBufferSize(_sz); this.material.uniforms.uScale.value = _sz.y / (2 * Math.tan(camera.fov * Math.PI / 360) / (camera.zoom || 1));
}
/** Another town's chimneys (regions/north/lights.js), by the same shader. tops: [{ x, y, z, k (how much), key (whose fire, fireAt), base (the least it draws, 0..1) }].
 *  look: { tone, glim, dim, thin, tall, puffs, far (m) }. update(dt, t, h, night, wind, dist) as makeSmoke's. */
export function stackSmoke(tops, look = {}) {
  const pos = [], aS = [], n = look.puffs ?? PUFFS; tops = tops.slice(0, MAXH);
  tops.forEach(({ x, y, z, k = 1 }, s) => { const o = hash(x, z, 7); for (let i = 0; i < n; i++) { pos.push(x, y, z); aS.push((i + 0.6 * hash(i, x, 8)) / n + o, hash(i, z, 9), k, s); } });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aS', new THREE.Float32BufferAttribute(aS, 4)); if (pos.length) { geo.computeBoundingSphere(); geo.boundingSphere.radius += 16; }
  const mat = newSmoke(), U = mat.uniforms, mesh = new THREE.Points(geo, mat), up = U.uUp.value; mesh.renderOrder = 3; mesh.onBeforeRender = smokeBeforeRender; mesh.visible = false;
  if (look.tone) U.uTone.value.setRGB(...look.tone); if (look.glim) U.uGlim.value.setRGB(...look.glim); if (look.dim) U.uDim.value = look.dim; if (look.thin) U.uThin.value = look.thin; if (look.tall) U.uTall.value = look.tall;
  let first = true;
  return { mesh, update(dt, t, h, night, wind, dist) {
    mesh.visible = tops.length > 0 && dist < (look.far ?? SMOKE_FAR); if (!mesh.visible) return;
    for (let i = 0; i < tops.length; i++) { const g = Math.max(tops[i].base ?? 0, fireAt(tops[i].key ?? 'tavern', h)); up[i] += (g - up[i]) * (first ? 1 : Math.min(1, dt * 0.12)); } first = false;
    U.uT.value = t % 36000; U.uNight.value = night; if (wind) U.uWind.value.set(Math.sin(wind.dir ?? 0), Math.cos(wind.dir ?? 0), wind.speed ?? 3);
  } };
}

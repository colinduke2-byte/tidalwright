// Tidewright: the underwater experience (Phase 3, agent I). The dive camera itself lives in camera.js; this module
// builds everything you see and hear once the lens is under the surface.
//
//   createDive({ scene, camera, renderer, player, ocean, world, state, cam, uiOpen? }) -> dive
//   dive.update(dt)      call once per frame AFTER cam.update, sky.update and zones.update (it re-tints the fog and the
//                        water colours those set, for this frame only, while the lens is under water)
//   dive.light           { owned, on, toggle() }: the dive light (key L). Owned when state.g.upgrades.diveLight is set
//                        (agent K sells it) or the page has ?dl=1.
//   dive.audio           { volume (0..1), muted, ready }: the underwater sound bed; starts after the first click or key.
//                        It plays on the shared context through the master bus (audio.js); volume is this module's own trim.
//   dive.under, dive.depth (of the lens), dive.stats (extra draw calls and triangles this frame)
//
// What it draws (each one draw call, nothing allocated per frame):
//   water volume  a camera-centred sphere shaded up-bright / down-dark: the open water behind everything
//   surface       the sea seen from below, on the ocean's own wave grid: Snell's window with the sky and sun in it,
//                 the dark mirror around it, a bright wobbling rim between
//   light shafts  slanted along the refracted sun, fading with depth
//   marine snow   specks drifting around the lens; they light up in the dive light's beam
//   bubbles       from the diver's breaths, and a burst when the lens goes under
//   lens          one full-screen quad: vignette, the waterline as it crosses the lens, water running off the lens
//                 after surfacing, dimming at the edges when air is short
//   dive light    cone lighting in every toon material (shared.js spot uniforms) plus a faint visible beam
// The look by depth (shared.js toon shader, `SHARED.uw`): sunlight is absorbed with depth, reds first, so the reef is
// warm near the surface and blue and dim deep; things fade into the water with distance; caustics fade with depth.
// How far you see is VIS (105 m) at home; a region package may set look.water.vis (metres) for its own water (waterVis below),
// and look.water.colour and absorb for its colour and how fast sunlight goes with depth (shared.js waterAbsorb, waterTint; Phase 13, 1.3).
import { SEA } from './sealevel.js';   // the tide: SEA.y, the level of the sea now
import { seamless } from './noise.js';
import { SEALFX } from './sealswim.js';
import * as THREE from 'three';
import { SHARED, SEA_LOOK, makeToonMaterial, waterAbsorb, waterTint } from './shared.js';   // waterAbsorb, waterTint: a region's look.water colour and absorb (Phase 13, 1.3)
import { isAction } from './controls-settings.js';   // the player's chosen keys
import { HULL_GLSL, RAIN_GLSL, nz, nzAt } from './ocean.js';   // the boats' hull masks and their own waves, and the rain's rings, drawn on the surface from below as well
import { WAVEFIELD_GLSL } from './wavefield.js';
import { audio as sharedAudio } from './audio.js';   // the one shared context and master bus: the player's volume, mute and ?mute=1 apply
import { setReefScheme } from './coral-look.js';
import { NOW, ONE } from './oneworld.js';
import { REGION, look as regionLook } from './region.js';   // Phase 12 (1.3): the current region's look.water (vis; colour and absorb from Phase 13, 1.3)

const { clamp, lerp } = THREE.MathUtils;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;

const VIS = 105;                      // metres until things are lost in the water (clear day, clear zone)
/** Underwater visibility in metres for a region's look: its `look.water.vis` (Phase 12, task 1.3), else VIS (home, the open
 *  sea and any region that does not set it). Read every frame under water, so a region change takes effect at once. */
export function waterVis(look) {
  const v = look && look.water ? look.water.vis : null;
  return Number.isFinite(v) && v > 0 ? v : VIS;
}
const SPOT_REACH = 24, SPOT_CONE = Math.cos(0.62);   // dive light: reach in m, outer edge of the cone (about 35 degrees, wide so the soft edge sits well outside the bright core)
const SNOW_N = 700, BUB_N = 96, RAY_N = 40;

const FOG_GLSL = /* glsl */`
  uniform vec3 uFog[3];              // water colour looking up, level, down
  vec3 uwFog(float up) { return up > 0.0 ? mix(uFog[1], uFog[0], smoothstep(0.0, 1.0, up)) : mix(uFog[1], uFog[2], smoothstep(0.0, 1.0, -up)); }`;
// The open water in direction d: the fog colour plus the sun's glow spread through the water above (weaker the deeper the lens is).
const WATER_GLSL = /* glsl */`
  uniform vec3 uSun, uGlare; uniform float uDay, uCamDepth;
  vec3 uwWater(vec3 d) {
    float g = pow(max(dot(d, normalize(vec3(uSun.x * 0.75, max(uSun.y, 0.2), uSun.z * 0.75))), 0.0), 5.0) * smoothstep(-0.05, 0.3, d.y);
    return uwFog(d.y) + uGlare * g * 0.16 * uDay * exp(-uCamDepth / 16.0);
  }`;
const NOISE_GLSL = /* glsl */`
  float dvHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float dvNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(dvHash(i), dvHash(i + vec2(1, 0)), f.x), mix(dvHash(i + vec2(0, 1)), dvHash(i + vec2(1, 1)), f.x), f.y);
  }
  // dvNoise on a lattice that wraps every P cells, centred on 0 (dvNoise itself across the home sea): with the origin's offset
  // (nz() in ocean.js, dvz below) a shift of the moving origin (origin.js) leaves the surface seen from below as it was.
  float dvNoiseW(vec2 p, vec2 P) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    i -= P * floor((i + 0.5 * P) / P);
    vec2 j = i + 1.0; j -= P * step(0.5 * P, j);
    return mix(mix(dvHash(i), dvHash(vec2(j.x, i.y)), f.x), mix(dvHash(vec2(i.x, j.y)), dvHash(j), f.x), f.y);
  }`;
const dvz = (p, s, off = '') => nz(p, s, off, 'xz', 'dvNoiseW');

export function createDive({ scene, camera, renderer, player, ocean, world, state, cam = null, uiOpen = () => false }) {
  const q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  const U = {   // uniforms shared by this module's materials
    uT: SHARED.time, uFog: SHARED.uwFog, uUw: SHARED.uw, uSun: SHARED.sunDir,
    uSpotPos: SHARED.spotPos, uSpotDir: SHARED.spotDir, uSpotCol: SHARED.spotCol,
    uDay: { value: 1 },                                   // daylight reaching the water, 0..1
    uSky: { value: new THREE.Color('#bfe6ff') },          // the sky as seen through the surface
    uGlare: { value: new THREE.Color('#fff6dc') },        // the sun through the surface
    uCamDepth: { value: 0 },
  };
  const group = new THREE.Group(); group.name = 'tw-dive'; scene.add(group);
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Color(), _buf = new THREE.Vector2();
  const axis = new THREE.Vector3(0, -1, 0);               // direction sunlight travels under water

  // ───────────── water volume (backdrop) ─────────────
  const backdrop = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.ShaderMaterial({
    uniforms: { uFog: U.uFog, uSun: U.uSun, uDay: U.uDay, uGlare: U.uGlare, uCamDepth: U.uCamDepth },
    side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false,
    vertexShader: /* glsl */`varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * viewMatrix * vec4(cameraPosition + position * 50.0, 1.0); gl_Position = p; }`,
    fragmentShader: /* glsl */`${FOG_GLSL} ${WATER_GLSL}
      varying vec3 vDir;
      void main() { gl_FragColor = vec4(uwWater(normalize(vDir)), 1.0); }`,
  }));
  backdrop.frustumCulled = false; backdrop.renderOrder = -100; backdrop.visible = false; backdrop.name = 'tw-dive-water';
  group.add(backdrop);

  // ───────────── the surface from below ─────────────
  // Drawn on the ocean's own grid with the ocean's own vertex shader, so it is exactly the surface the diver breaks.
  let underside = null;
  if (ocean?.mesh?.material?.vertexShader && ocean.uniforms?.uWaveA) {
    const ou = ocean.uniforms, NW = ou.uWaveA.value.length;
    underside = new THREE.Mesh(ocean.mesh.geometry, new THREE.ShaderMaterial({
      uniforms: { uWaveA: ou.uWaveA, uWaveB: ou.uWaveB, uWavePh: ou.uWavePh, uNzO: ou.uNzO, uT: ou.uT, uFocus: ou.uFocus, uRogueA: ou.uRogueA, uRogueB: ou.uRogueB, uRogueC: ou.uRogueC,
        uHullInv: ou.uHullInv, uHull: ou.uHull, uHullZ: ou.uHullZ, uHullM: ou.uHullM,   // the boat's mask and waves (ocean.js HULL)
        uHullXN: ou.uHullXN, uHullXInv: ou.uHullXInv, uHullXZ: ou.uHullXZ, uHullXM: ou.uHullXM, uHullXC: ou.uHullXC, uHullXTex: ou.uHullXTex,   // and the other boats' (ocean.js HULLX)
        uFldA: ou.uFldA, uFldB: ou.uFldB, uFldC: ou.uFldC, uFldP: ou.uFldP, uFldR: ou.uFldR, uFldS: ou.uFldS, uTwSea: ou.uTwSea, uTwFlow: ou.uTwFlow, uFldLee: ou.uFldLee,   // the waves near land (wavefield.js)
        uRain: ou.uRain,                                                                // rain rings from below
        uFog: U.uFog, uUw: U.uUw, uSun: U.uSun, uSky: U.uSky, uGlare: U.uGlare, uDay: U.uDay, uCamDepth: U.uCamDepth },
      vertexShader: ocean.mesh.material.vertexShader, side: THREE.BackSide, transparent: true, depthWrite: true, fog: false,
      fragmentShader: /* glsl */`
        #define NW ${NW}
        uniform vec4 uWaveA[NW]; uniform vec2 uWaveB[NW]; uniform float uWavePh[NW]; uniform float uT;
        #define TW_FIELD_VARYING
        ${WAVEFIELD_GLSL} ${FOG_GLSL} ${WATER_GLSL} ${NOISE_GLSL} ${HULL_GLSL} ${RAIN_GLSL}
        varying vec4 vFA, vFB, vFC, vFG;
        uniform vec4 uUw; uniform vec3 uSky; uniform float uRain;
        varying vec2 vP0; varying vec3 vWorld; varying vec3 vRogue;
        void main() {
          if (uHullZ.z > 0.5) { vec3 hb = twHullLocal(vWorld); vec2 hg = twHullGap(hb); if (hg.x < -0.015 && hb.y < hg.y + HULL_TOP) discard; }   // no sea inside her hull
          if (twInHullX(vWorld)) discard;                       // nor inside another boat's
          vec2 p = vP0; float sx = vRogue.y, sz = vRogue.z; fldA = vFA; fldB = vFB; fldC = vFC;
          for (int i = 0; i < NW; i++) {
            vec4 a = uWaveA[i]; float f = a.z * dot(a.xy, p) - uWaveB[i].x * uT + uWavePh[i] + twPh(i), c = cos(f) * twAm(i);   // (uWavePh: origin.js)
            sx += (a.x * a.z + (i == 0 ? vFG.x : i == 1 ? vFG.z : 0.0)) * a.w * c; sz += (a.y * a.z + (i == 0 ? vFG.y : i == 1 ? vFG.w : 0.0)) * a.w * c;
          }
          // ripples: they are what makes the window's edge and the mirror shimmer
          // (noise and ripples take the origin's offsets, 0 at home: a shift of the origin moves none of them; origin.js)
          float n1 = ${dvz('p', 0.21, '+ uT * 0.11')}, n2 = ${dvz('p', 0.55, '- uT * 0.17')};
          vec2 rA = ${nzAt(1.9, 3.1, TAU, TAU)}, rB = ${nzAt(3.7, 2.3, TAU, TAU)};   // (the ripples' phases at local zero, origin.js: 0 at home)
          vec2 rip = vec2(cos(p.x * 1.9 + uT * 1.7 + n1 * 6.0 + rA.x) + cos(p.y * 3.1 - uT * 2.3 + n2 * 5.0 + rA.y) * 0.6,
                          cos(p.y * 2.3 - uT * 1.5 + n1 * 5.0 + rB.y) + cos(p.x * 3.7 + uT * 2.1 + n2 * 6.0 + rB.x) * 0.6) * 0.055;
          vec3 to = vWorld - cameraPosition; float dist = length(to); vec3 I = to / max(dist, 0.001);
          // rain: every drop dimples the surface and sends out its rings, which bend the window and the mirror
          vec4 rain = vec4(0.0); float rainFp = length(fwidth(vWorld.xz));
          if (uRain > 0.0 && dist < 45.0) { rain = twRain(vWorld.xz, uT, uRain, rainFp) * (1.0 - smoothstep(18.0, 45.0, dist)); rip += rain.xy * 0.16; }
          vec3 N = normalize(vec3(-(sx + rip.x), 1.0, -(sz + rip.y)));
          float c = dot(I, N);                                  // 1 = looking straight up through the surface
          // Snell's window: the whole sky squeezed into a bright disc overhead, its edge at the critical angle (48.6 degrees,
          // cosine 0.661). The edge follows the swell and only a little of the ripple, so it reads as one clear wobbling
          // circle with the dark mirror of the deep all round it, not as ribbons; it stays a pixel or two soft.
          vec3 Nw = normalize(vec3(-(sx * 0.8 + rip.x * 0.85), 1.0, -(sz * 0.8 + rip.y * 0.85)));
          float cw = dot(I, Nw), ew = 0.003 + fwidth(cw) * 0.9;
          float win = smoothstep(0.661 - ew, 0.661 + ew, cw);
          vec3 T = refract(I, -N, 1.333); if (dot(T, T) < 0.01) T = reflect(I, -N);
          // through the window: the sky, deep blue overhead and paler toward the rim (where the horizon is squeezed in), and the sun
          vec3 sky = mix(uSky * vec3(0.62, 0.86, 1.0), mix(uSky, vec3(1.0), 0.42), 1.0 - smoothstep(0.12, 0.85, T.y)) * (0.35 + 0.65 * uDay);
          // the ripples act as small lenses: bright creases run over the window, and over the mirror round it
          float lens1 = 1.0 - abs(rip.x * 6.0 + rip.y * 4.0 + (n1 - n2) * 0.9), lensK = smoothstep(0.62, 0.98, lens1) * (1.0 - smoothstep(14.0, 60.0, dist));
          sky += (uGlare * 0.30 + 0.06) * lensK * uDay;
          sky *= 0.88 + 0.22 * ${dvz('p', 0.9, '+ rip * 9.0 + uT * 0.25')};      // the sky breaks up a little in the ripples
          float sd = max(dot(normalize(T), uSun), 0.0);
          sky += uGlare * (smoothstep(0.9955, 0.999, sd) * 1.2 + pow(sd, 160.0) * 0.5 + pow(sd, 12.0) * 0.12) * uDay;   // a small hot sun, not a blob
          // sunlight is lost on the way down to the lens
          sky *= mix(vec3(1.0), exp(-uCamDepth * vec3(0.03, 0.012, 0.007)), 0.85);
          // outside it: the surface is a mirror of the water below (the colour of the water seen along the reflected ray, so
          // at a grazing angle it is the water's own level colour, the same the seabed fades into: no seam where they meet),
          // with moving light where the swell tilts, which flattens out toward the grazing distance
          float tilt = dot(N.xz, normalize(uSun.xz + vec2(0.001))), tw = fwidth(tilt) * 1.5;   // (edges widened where the swell is finer than a pixel, so far bands do not step)
          vec3 R = reflect(I, N);
          // (just outside the window the mirror shows the deep below, so it is darkest right at the rim: the total-reflection ring)
          vec3 mir = uwFog(R.y * 0.55) * (0.62 + 0.38 * smoothstep(0.0, 0.3, 0.661 - cw))
            + uFog[0] * (smoothstep(0.02 - tw, 0.07 + tw, tilt) * 0.08 + smoothstep(0.12 - tw, 0.16 + tw, tilt) * 0.06) * smoothstep(0.03, 0.3, I.y);
          mir += uFog[0] * 0.35 * lensK * uDay * smoothstep(0.05, 0.4, I.y);
          vec3 col = mix(mir, sky, win);
          col += mix(uSky, vec3(1.0), 0.6) * 0.22 * win * (1.0 - smoothstep(0.661, 0.70, cw)) * (0.35 + 0.65 * uDay);   // the bright rim, just inside the edge
          col += (uFog[0] * 0.55 + vec3(0.12)) * (rain.w * 0.9 + rain.z * 0.22) * (0.35 + 0.65 * uDay);   // the drops: a bright dimple where each one lands, light on its rings
          float alpha = mix(0.95, 0.92, win);
          // the surface itself fades into the water with distance
          // (and is all water well before the grid's far edge, about 700 m out, so the edge itself never shows)
          float fogK = max(1.0 - exp(-dist * uUw.y * 0.62), smoothstep(380.0, 620.0, dist));
          col = mix(col, uwWater(I), fogK);
          gl_FragColor = vec4(col, mix(alpha, 1.0, fogK));
        }`,
    }));
    // Drawn first of the see-through things (after the water volume and anything opaque) and writing depth: the surface is
    // the farthest thing up there, so whatever floats in front of it (jellies, bubbles, light shafts, specks, none of which
    // write depth) is drawn over it afterwards. Drawn after them (it used to be order 1) it painted over every one of them
    // wherever the surface lay behind, and where its grid ended they showed again: a hard line across the view with jellies
    // cut in half on it (player report, Day 7 08:00 at 11 m).
    underside.frustumCulled = false; underside.renderOrder = -50; underside.visible = false; underside.name = 'tw-dive-surface';
    ocean.mesh.add(underside);
  }

  // ───────────── light shafts ─────────────
  // Soft god rays: ribbons hung from the surface along the refracted sunlight, turned to face the lens. Each one is split
  // into a few rows so it can bend: the waves above tilt the little lens of water each shaft comes through, so the top
  // drifts and the shaft leans and brightens as a swell passes. Inside a ribbon the light is a soft bell across with a few
  // fine streaks, and it fades into the water below the surface. One draw call; they wrap around the lens in a 64 m tile.
  const RAY_SEG = 4;
  const rays = (() => {
    const pos = [], ray = [], uv = [], idx = [];
    let s = 20241;
    const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let k = 0; k < RAY_N; k++) {
      const ox = (rnd() - 0.5) * 64, oz = (rnd() - 0.5) * 64, w = 0.5 + rnd() * rnd() * 3.2, ph = rnd() * TAU + Math.floor(rnd() * 8) * 10, b = k * (RAY_SEG + 1) * 2;
      for (let j = 0; j <= RAY_SEG; j++) for (const u of [0, 1]) { pos.push(0, 0, 0); ray.push(ox, oz, w, ph); uv.push(u, j / RAY_SEG); }
      for (let j = 0; j < RAY_SEG; j++) { const a = b + j * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aRay', new THREE.Float32BufferAttribute(ray, 4));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const u = { uT: U.uT, uUw: U.uUw, uAxis: { value: axis }, uCenter: { value: new THREE.Vector3() }, uLen: { value: 20 }, uInt: { value: 0 },
      uCol: { value: new THREE.Color('#dff6ff') }, uSway: { value: 0.6 }, uTop: { value: 0 } };
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: /* glsl */`attribute vec4 aRay; uniform float uT, uLen, uSway, uTop; uniform vec3 uAxis, uCenter; uniform vec4 uUw;
        varying vec2 vUv; varying float vF; varying float vSeed; varying float vZ;
        void main() {
          vec2 tile = vec2(64.0);
          float ph = aRay.w;
          vec2 o = aRay.xy + vec2(sin(uT * 0.05 + ph), cos(uT * 0.04 + ph)) * 3.0;
          vec2 rel = mod(o - uCenter.xz + tile * 0.5, tile) - tile * 0.5;
          vec3 top = vec3(uCenter.x + rel.x, uTop, uCenter.z + rel.y);
          // the swell overhead: its slope tilts the water each shaft comes through (two slow swells and a quicker chop)
          vec2 sw = vec2(sin(uT * 0.83 + ph + top.x * 0.09) + 0.4 * sin(uT * 1.9 + ph * 2.3 + top.z * 0.21),
                         cos(uT * 0.71 + ph * 1.7 + top.z * 0.08) + 0.4 * cos(uT * 2.2 + ph * 3.1 + top.x * 0.19)) * uSway;
          top.xz += sw * 0.35;
          vec3 ax = normalize(uAxis + vec3(sw.x, 0.0, sw.y) * 0.05);
          float len = uLen * (0.65 + 0.35 * fract(ph * 0.37));
          vec3 mid = top + ax * len * 0.5;
          vec3 side = normalize(cross(ax, cameraPosition - mid));
          float w = aRay.z * (1.0 + uv.y * 1.1);
          // the far end bends further with the swell than the top (the shaft swings from the surface)
          vec3 p = top + ax * uv.y * len + side * (uv.x - 0.5) * w + vec3(sw.x, 0.0, sw.y) * uv.y * uv.y * 0.6;
          float near = length(cross(cameraPosition - top, ax));          // lens to the shaft's centre line
          // the light gathers and spreads as a crest passes over (focusing); a few shafts are always faint
          float focus = 0.5 + 0.5 * sin(uT * 1.1 + ph * 4.0 + dot(top.xz, vec2(0.21, 0.17)));
          float flick = (0.3 + 0.7 * focus * focus) * (0.45 + 0.55 * fract(ph * 0.61));
          vec2 ed = abs(rel) / (tile * 0.5);
          vF = flick * (1.0 - smoothstep(0.7, 0.95, max(ed.x, ed.y))) * smoothstep(1.0, 4.0, near) * exp(-length(p - cameraPosition) * uUw.y * 0.75);
          vUv = uv; vSeed = ph;
          vec4 mv = viewMatrix * vec4(p, 1.0); vZ = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`uniform float uInt, uT; uniform vec3 uCol; varying vec2 vUv; varying float vF; varying float vSeed; varying float vZ;
        void main() {
          float x = vUv.x - 0.5;
          float a = exp(-x * x * 14.0) - 0.0302;                          // a soft bell across, exactly 0 at the ribbon's edge
          a *= 0.62 + 0.38 * sin(vUv.x * 19.0 + vSeed * 3.0 + uT * 0.35) * sin(vUv.x * 7.0 - vSeed + uT * 0.21);   // fine streaks
          a *= smoothstep(0.0, 0.08, vUv.y) * pow(max(1.0 - vUv.y, 0.0), 1.6);     // in from the surface, out into the water below
          a *= smoothstep(0.4, 3.5, vZ);                                   // a shaft that sweeps past the lens fades before the near plane cuts it
          gl_FragColor = vec4(uCol * max(a, 0.0) * vF * uInt, 1.0);
        }`,
    }));
    mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.visible = false; mesh.name = 'tw-dive-shafts';
    group.add(mesh);
    return { mesh, u };
  })();

  // ───────────── marine snow ─────────────
  const snow = (() => {
    const pos = new Float32Array(SNOW_N * 3), seed = new Float32Array(SNOW_N);
    let s = 977;
    const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < SNOW_N; i++) { pos[i * 3] = rnd() * 26; pos[i * 3 + 1] = rnd() * 16; pos[i * 3 + 2] = rnd() * 26; seed[i] = rnd(); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const u = { uT: U.uT, uFog: U.uFog, uSpotPos: U.uSpotPos, uSpotDir: U.uSpotDir, uSpotCol: U.uSpotCol, uCenter: { value: new THREE.Vector3() },
      uScale: { value: 600 }, uK: { value: 0 }, uTop: { value: 0 }, uUw: U.uUw, uRun: { value: new THREE.Vector2() } };
    const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: /* glsl */`attribute float aSeed; uniform float uT, uScale, uK, uTop; uniform vec2 uRun; uniform vec3 uCenter, uSpotCol; uniform vec4 uSpotPos, uSpotDir, uUw;
        ${FOG_GLSL}
        varying vec3 vC;
        void main() {
          vec3 box = vec3(26.0, 16.0, 26.0);
          // each speck sinks slowly and wanders; the box wraps around the lens, so the specks stay put as you swim past
          vec3 p = position + vec3(sin(uT * 0.13 + aSeed * 40.0) * 0.5 + uT * 0.04, -uT * (0.02 + aSeed * 0.035) + sin(uT * 0.21 + aSeed * 23.0) * 0.25, cos(uT * 0.11 + aSeed * 31.0) * 0.5) + vec3(uRun.x, 0.0, uRun.y);   // (uRun: how far the tidal stream has carried them)
          vec3 lo = uCenter - box * 0.5;
          p = lo + mod(p - lo, box);
          vec3 e = min(p - lo, lo + box - p) / box;
          float edge = smoothstep(0.0, 0.14, min(min(e.x, e.z), e.y));
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float dz = -mv.z;
          float a = uK * edge * smoothstep(0.35, 1.3, dz) * smoothstep(uTop, uTop - 0.8, p.y) * (0.45 + 0.55 * aSeed) * exp(-dz * uUw.y);
          // in the dive light's beam the specks flare
          vec3 d = p - uSpotPos.xyz; float dl = length(d);
          float cone = uSpotPos.w > 0.0 ? smoothstep(uSpotDir.w, uSpotDir.w + (1.0 - uSpotDir.w) * 0.35, dot(d / max(dl, 0.001), uSpotDir.xyz)) * pow(1.0 - clamp(dl / uSpotPos.w, 0.0, 1.0), 2.0) : 0.0;
          vC = (mix(uFog[0], vec3(1.0), 0.5) * 0.3 + uSpotCol * cone * 0.85) * a;
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((0.022 + aSeed * 0.03 + cone * 0.012) * uScale / max(dz, 0.2), 1.3, 9.0);
        }`,
      fragmentShader: /* glsl */`varying vec3 vC;
        void main() { vec2 c = gl_PointCoord * 2.0 - 1.0; float r = dot(c, c); if (r > 1.0) discard; gl_FragColor = vec4(vC * (1.0 - r), 1.0); }`,
    }));
    pts.frustumCulled = false; pts.renderOrder = 3; pts.visible = false; pts.name = 'tw-dive-snow';
    group.add(pts);
    return { pts, u };
  })();

  // ───────────── bubbles ─────────────
  const bub = (() => {
    const p = new Float32Array(BUB_N * 3), v = new Float32Array(BUB_N * 3), life = new Float32Array(BUB_N), data = new Float32Array(BUB_N * 2);
    for (let i = 0; i < BUB_N; i++) p[i * 3 + 1] = -9999;
    const geo = new THREE.BufferGeometry();
    const aP = new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage), aD = new THREE.BufferAttribute(data, 2).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', aP); geo.setAttribute('aData', aD); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const u = { uScale: { value: 600 }, uFog: U.uFog, uUw: U.uUw };
    const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, fog: false,
      vertexShader: /* glsl */`attribute vec2 aData; uniform float uScale; uniform vec4 uUw; varying float vA;
        void main() { vec4 mv = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          vA = aData.y * smoothstep(0.5, 1.6, -mv.z) * exp(-length(mv.xyz) * uUw.y);   // lost in the water with distance like everything else
          gl_PointSize = clamp(aData.x * uScale / max(-mv.z, 0.2), 1.5, 30.0); }`,
      fragmentShader: /* glsl */`${FOG_GLSL} varying float vA;
        void main() {
          vec2 c = gl_PointCoord * 2.0 - 1.0; float r = length(c); if (r > 1.0 || vA < 0.01) discard;
          float rim = smoothstep(0.62, 0.9, r), glint = 1.0 - smoothstep(0.0, 0.34, length(c - vec2(-0.36, -0.4)));
          vec3 col = mix(uFog[0] * 1.15 + 0.12, vec3(1.0), max(rim * 0.75, glint));
          gl_FragColor = vec4(col, vA * (0.2 + 0.7 * max(rim, glint)));
        }`,
    }));
    pts.frustumCulled = false; pts.renderOrder = 4; pts.visible = false; pts.name = 'tw-dive-bubbles';
    group.add(pts);
    let next = 0, alive = 0;
    /** n bubbles around (x, y, z); spread in metres, size scales the bubbles, rise the upward speed. */
    function emit(n, x, y, z, spread, size = 1, rise = 1) {
      for (let j = 0; j < n; j++) {
        const i = next; next = (next + 1) % BUB_N; const k = i * 3;
        p[k] = x + (Math.random() - 0.5) * spread; p[k + 1] = y + (Math.random() - 0.5) * spread * 0.7; p[k + 2] = z + (Math.random() - 0.5) * spread;
        v[k] = (Math.random() - 0.5) * 0.5; v[k + 1] = (0.55 + Math.random() * 0.8) * rise; v[k + 2] = (Math.random() - 0.5) * 0.5;
        life[i] = 2.2 + Math.random() * 2.6; data[i * 2] = (0.035 + Math.random() * Math.random() * 0.085) * size; data[i * 2 + 1] = 1;
      }
      alive = BUB_N;
    }
    function update(dt, t) {
      if (alive <= 0) { pts.visible = false; return; }
      alive = 0;
      for (let i = 0; i < BUB_N; i++) {
        if (life[i] <= 0) continue;
        const k = i * 3;
        life[i] -= dt;
        v[k] *= 1 - Math.min(1, dt * 1.5); v[k + 2] *= 1 - Math.min(1, dt * 1.5);
        p[k] += (v[k] + Math.sin(t * 5.3 + i * 1.7) * 0.22) * dt; p[k + 1] += v[k + 1] * dt; p[k + 2] += (v[k + 2] + Math.cos(t * 4.7 + i * 2.3) * 0.22) * dt;
        data[i * 2] += dt * 0.006;                                         // they swell as they rise
        data[i * 2 + 1] = Math.min(1, life[i] * 2.5);
        if (life[i] <= 0 || p[k + 1] > ocean.heightAt(p[k], p[k + 2], t) - 0.03) { life[i] = 0; p[k + 1] = -9999; data[i * 2 + 1] = 0; } else alive++;
      }
      aP.needsUpdate = true; aD.needsUpdate = true; pts.visible = true;
    }
    return { pts, u, emit, update };
  })();

  // ───────────── the lens (one full-screen quad) ─────────────
  const lens = (() => {
    const u = { uT: U.uT, uFog: U.uFog, uVig: { value: 0 }, uLine: { value: 9 }, uUnder: { value: 0 }, uWet: { value: 0 }, uWash: { value: 0 }, uAir: { value: 0 }, uAspect: { value: 1.78 } };
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthTest: false, depthWrite: false, fog: false,
      vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */`${FOG_GLSL} ${NOISE_GLSL}
        uniform float uT, uVig, uLine, uUnder, uWet, uWash, uAir, uAspect; varying vec2 vUv;
        void main() {
          vec2 uv = vUv, sq = vec2(uv.x * uAspect, uv.y);
          vec3 col = vec3(0.0); float a = 0.0;
          // vignette: the water closes in at the edges, more so when air is short
          float r = length(uv * vec2(0.82, 1.0));
          float vig = smoothstep(0.55, 1.25, r) * uVig + smoothstep(0.35, 1.1, r) * uAir * (0.75 + 0.25 * sin(uT * 5.2));
          col = uFog[2] * 0.35; a = clamp(vig, 0.0, 0.92);
          // the waterline crossing the lens: water below it, a bright meniscus on it
          if (abs(uLine) < 1.6) {
            float yl = uLine + 0.035 * sin(uv.x * 7.0 + uT * 4.1) + 0.02 * sin(uv.x * 17.0 - uT * 6.3) + 0.012 * sin(uv.x * 41.0 + uT * 9.0);
            float d = uv.y - yl;
            float water = (1.0 - smoothstep(-0.02, 0.0, d)) * (1.0 - uUnder) * 0.62;      // lens half in the water, eye still in the air
            float airy = smoothstep(0.0, 0.02, d) * uUnder * 0.3;                          // eye in the water, top of the lens out
            vec3 wc = mix(uFog[1], uFog[0], 0.4);
            col = mix(col, wc, water / max(a + water, 0.001)); a = max(a, water);
            col = mix(col, vec3(0.85, 0.95, 1.0), airy / max(a + airy, 0.001)); a = max(a, airy);
            float men = 1.0 - smoothstep(0.0, 0.02, abs(d)), shade = (1.0 - smoothstep(0.0, 0.075, -d)) * step(d, 0.0);
            col = mix(col, uFog[2] * 0.5, shade * 0.5 * (1.0 - men)); a = max(a, shade * 0.4);
            col = mix(col, vec3(0.93, 1.0, 1.0), men); a = max(a, men * 0.85);
          }
          // going under: a pale veil and a rush of small bubbles up the lens
          if (uWash > 0.0) {
            float veil = uWash * uWash * 0.38;
            col = mix(col, vec3(0.86, 0.97, 1.0), veil / max(a + veil, 0.001)); a = max(a, veil);
            for (int k = 0; k < 2; k++) {
              vec2 g = sq * (k == 0 ? 5.5 : 9.0) + vec2(float(k) * 3.7, -uT * (k == 0 ? 2.6 : 3.8) - (1.0 - uWash) * 2.0);
              vec2 cell = floor(g), f = fract(g) - 0.5; float h = dvHash(cell + float(k) * 17.0);
              if (h < 0.4 * uWash + 0.05) {
                vec2 o = (vec2(dvHash(cell + 1.3), dvHash(cell + 4.1)) - 0.5) * 0.4;
                float rad = 0.13 + 0.2 * dvHash(cell + 8.2), dd = length(f - o);
                float ring = smoothstep(rad * 0.72, rad * 0.95, dd) * (1.0 - smoothstep(rad * 0.95, rad * 1.06, dd));
                float fill = (1.0 - smoothstep(rad * 0.8, rad, dd)) * 0.14;
                float hi = 1.0 - smoothstep(0.0, rad * 0.3, length(f - o - vec2(-rad * 0.4, rad * 0.42)));
                float ba = (ring * 0.7 + fill + hi * 0.5 * step(dd, rad)) * smoothstep(0.0, 0.25, uWash);
                col = mix(col, vec3(0.95, 1.0, 1.0), ba / max(a + ba, 0.001)); a = max(a, ba * 0.85);
              }
            }
          }
          // surfacing: water runs off the lens (a sheet first, then a few drops that slide and dry)
          if (uWet > 0.0) {
            float sheet = smoothstep(0.55, 1.0, uWet);
            float edge = (1.0 - sheet) * 2.6 - 1.3 + 0.12 * sin(uv.x * 6.0 + 1.0) + 0.05 * sin(uv.x * 23.0);
            float sh = (1.0 - smoothstep(edge - 0.25, edge, -uv.y)) * sheet * 0.3;
            col = mix(col, vec3(0.8, 0.94, 1.0), sh / max(a + sh, 0.001)); a = max(a, sh);
            vec2 g = sq * 3.2 + vec2(0.0, (1.0 - uWet) * 0.9); vec2 cell = floor(g), f = fract(g) - 0.5;
            float h = dvHash(cell);
            if (h > 0.62) {
              vec2 o = (vec2(dvHash(cell + 3.7), dvHash(cell + 9.1)) - 0.5) * 0.5;
              float rad = 0.07 + 0.09 * dvHash(cell + 5.3), dd = length((f - o) * vec2(1.0, 0.8));
              float drop = (1.0 - smoothstep(rad * 0.8, rad, dd)) * smoothstep(0.0, 0.3, uWet - h * 0.3);
              float hi = (1.0 - smoothstep(0.0, rad * 0.45, length(f - o - vec2(-rad * 0.3, rad * 0.35)))) * drop;
              float ring = smoothstep(rad * 0.55, rad * 0.95, dd) * drop;
              float da = drop * 0.1 + ring * 0.22 + hi * 0.55;
              col = mix(col, mix(vec3(0.75, 0.9, 1.0), vec3(1.0), hi), da / max(a + da, 0.001)); a = max(a, da);
            }
          }
          gl_FragColor = vec4(col, a);
        }`,
    }));
    mesh.frustumCulled = false; mesh.renderOrder = 9990; mesh.visible = false; mesh.name = 'tw-dive-lens';
    group.add(mesh);
    return { mesh, u };
  })();

  // ───────────── dive light ─────────────
  const light = {
    on: q.get('dl') === '1' && q.get('dlon') !== '0', dir: new THREE.Vector3(0, 0, 1), pos: new THREE.Vector3(), ref: new THREE.Vector3(0, 0, 1), k: 0, hit: 15, saidHint: false,
    get owned() { return q.get('dl') === '1' || !!state?.g?.upgrades?.diveLight; },
    toggle() {
      if (!light.owned) { player.say?.('You have no dive light yet.'); return false; }
      light.on = !light.on; audio.click();
      player.say?.(light.on ? 'Dive light on.' : 'Dive light off.');
      return light.on;
    },
  };
  // The beam you see in the water: the light scattered by the water along its path, worked out per pixel as an integral along
  // the view ray through a cone of density that fades smoothly with the angle off the axis (a gaussian, no edge at all), with
  // the distance from the lamp and where the seabed or the surface soaks it up. The cone mesh is only a bounding shape for
  // the pixels that need the sum; the density is nearly zero at its border, so no edge shows from any angle.
  const BEAM_MAX = 0.62, BEAM_CORE = 0.26, BEAM_LEN = 15;   // bounding half angle, the soft core's half angle (rad), reach in m
  const beam = (() => {
    const geo = new THREE.ConeGeometry(1, 1, 28, 1, false); geo.translate(0, -0.5, 0); geo.rotateX(-Math.PI / 2);   // apex at the origin, opening along +z, capped
    const u = {
      uK: { value: 0 }, uCol: U.uSpotCol, uLP: { value: new THREE.Vector3() }, uLD: { value: new THREE.Vector3(0, 0, 1) },
      uLen: { value: BEAM_LEN }, uHit: { value: BEAM_LEN }, uCos2: { value: Math.cos(BEAM_MAX) ** 2 }, uInvX: { value: 1 / (1 - Math.cos(BEAM_CORE)) },
      uAbs: SHARED.uwAbs,
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide, fog: false,
      vertexShader: /* glsl */`varying vec3 vW;
        void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: /* glsl */`uniform float uK, uLen, uHit, uCos2, uInvX; uniform vec3 uCol, uLP, uLD, uAbs; varying vec3 vW;
        float dens(vec3 p) {
          vec3 d = p - uLP; float t = dot(d, uLD);
          if (t <= 0.0) return 0.0;
          float cs = t * inversesqrt(dot(d, d));
          float prof = exp(-(1.0 - cs) * uInvX * 1.5);                  // smooth gaussian across the beam
          float ax = (1.0 - smoothstep(uLen * 0.25, uLen, t)) / (1.0 + 0.3 * t);   // thins away from the lamp
          return prof * ax * smoothstep(0.0, 0.18, t) * (1.0 - smoothstep(uHit - 2.5, uHit + 0.6, t));   // soft start at the lamp, soft end at a surface
        }
        void main() {
          vec3 O = cameraPosition, r = normalize(vW - O), w = O - uLP;
          float ra = dot(r, uLD), wa = dot(w, uLD), lo = 0.0, hi = 1e4;
          if (abs(ra) > 1e-5) { float s0 = -wa / ra, s1 = (uLen - wa) / ra; lo = max(0.0, min(s0, s1)); hi = max(s0, s1); }
          else if (wa < 0.0 || wa > uLen) discard;
          float qa = ra * ra - uCos2, qb = wa * ra - uCos2 * dot(w, r), qc = wa * wa - uCos2 * dot(w, w), disc = qb * qb - qa * qc;
          if (abs(qa) > 1e-5) {
            if (qa < 0.0) { if (disc < 0.0) discard; float sq = sqrt(disc), a = (-qb - sq) / qa, b = (-qb + sq) / qa; lo = max(lo, min(a, b)); hi = min(hi, max(a, b)); }
            else if (disc >= 0.0) { float sq = sqrt(disc), r1 = (-qb - sq) / qa, r2 = (-qb + sq) / qa; if (ra > 0.0) lo = max(lo, max(r1, r2)); else hi = min(hi, min(r1, r2)); }
          }
          if (hi <= lo) discard;
          float ds = (hi - lo) / 24.0, j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
          vec3 acc = vec3(0.0);
          // the water takes the red, then the green, out of the light on its way from the lamp and back to the eye, so the
          // beam is warm white near the lamp and turns sea green along its length (it was one flat grey)
          for (int i = 0; i < 24; i++) { float s = lo + (float(i) + j) * ds; vec3 p = O + r * s; acc += dens(p) * exp(-(max(dot(p - uLP, uLD), 0.0) + s) * uAbs * 1.6); }
          gl_FragColor = vec4(uCol * acc * (ds * uK * 1.25), 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.visible = false; mesh.name = 'tw-dive-beam';
    group.add(mesh);
    // the lit lens: a small soft glow that always faces the camera (additive, no hard edge)
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { uK: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: /* glsl */`varying vec2 vU; void main() { vU = position.xy * 2.0; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * modelMatrix[0].x; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */`uniform float uK; varying vec2 vU; void main() { float r2 = dot(vU, vU); float a = exp(-r2 * 5.0) * (1.0 - smoothstep(0.7, 1.0, r2)); gl_FragColor = vec4(vec3(1.0, 0.93, 0.74) * a * uK, 1.0); }`,
    }));
    glow.frustumCulled = false; glow.renderOrder = 5; glow.visible = false; glow.name = 'tw-dive-lamp'; glow.scale.setScalar(0.34); group.add(glow);
    return { mesh, u, glow, mat };
  })();

  // The head lamp: a lamp on a strap round the forehead, over the mask. It is parented to the mask bone of the diver's rig
  // (character.js), so it moves with the head in every pose and is hidden with the mask when the diver is out of the water.
  const lamp = (() => {
    const rig = player.model?.userData?.rig, host = rig?.mask ?? rig?.head ?? null;
    const L = { host, lens: new THREE.Object3D(), group: null };
    L.lens.name = 'tw-dive-lens-point';
    if (!host) return L;
    const g = new THREE.Group(); g.name = 'tw-head-lamp';
    const dark = makeToonMaterial({ color: '#232c33', key: 'headlamp' }), rim = makeToonMaterial({ color: '#c9d2d8', key: 'headlamp-rim' });
    const lensMat = new THREE.MeshBasicMaterial({ color: '#fff1c8', fog: false, toneMapped: false });
    const Y = 0.082, RX = 0.118, RZ = 0.128, ZC = -0.006;   // the band: round the forehead above the mask
    const pts = []; for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; pts.push(new THREE.Vector3(Math.sin(a) * RX, Y, ZC + Math.cos(a) * RZ)); }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 20, 0.0065, 5, true), dark));
    const zf = ZC + RZ;                                    // the front of the band
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.024, 0.038, 12).rotateX(Math.PI / 2), dark); body.position.set(0, Y + 0.004, zf + 0.012); g.add(body);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0225, 0.004, 5, 14), rim); ring.position.set(0, Y + 0.004, zf + 0.031); g.add(ring);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.019, 12), lensMat); lens.position.set(0, Y + 0.004, zf + 0.0325); g.add(lens);
    L.lens.position.set(0, Y + 0.004, zf + 0.04); g.add(L.lens);
    host.add(g); L.group = g;
    return L;
  })();

  // ───────────── sound (WebAudio, built on the first click or key) ─────────────
  const audio = (() => {
    const A = { volume: 0.5, muted: q.get('mute') === '1', ready: false, played: 0 };
    let ctx = null, master = null, bedGain = null, bedLp = null, rumbleGain = null, noise = null, wetLp = null;
    function noiseBuffer(seconds, brown) {
      const n = Math.floor(ctx.sampleRate * seconds), d = new Float32Array(n);
      let last = 0;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
      const o = brown ? seamless(d, Math.floor(ctx.sampleRate * 0.25)) : d, b = ctx.createBuffer(1, o.length, ctx.sampleRate); b.copyToChannel(o, 0);   // loops without a click
      return b;
    }
    function ensure() {
      if (ctx || A.muted) return !!ctx && !A.muted;
      try {
        const c = sharedAudio.ensure(); if (!c || !sharedAudio.out) return false;   // the shared context (audio.js), not one of our own
        ctx = c;
        master = ctx.createGain(); master.gain.value = A.volume; master.connect(sharedAudio.out);
        wetLp = ctx.createBiquadFilter(); wetLp.type = 'lowpass'; wetLp.frequency.value = 900; wetLp.connect(master);   // everything heard under water goes through this
        // the bed: low filtered noise (the weight of the water) and a slow rumble under it
        const src = ctx.createBufferSource(); src.buffer = noiseBuffer(4, true); src.loop = true;
        bedLp = ctx.createBiquadFilter(); bedLp.type = 'lowpass'; bedLp.frequency.value = 340; bedLp.Q.value = 0.4;
        bedGain = ctx.createGain(); bedGain.gain.value = 0;
        src.connect(bedLp); bedLp.connect(bedGain); bedGain.connect(master);
        const rb = ctx.createBiquadFilter(); rb.type = 'bandpass'; rb.frequency.value = 70; rb.Q.value = 1.2;
        rumbleGain = ctx.createGain(); rumbleGain.gain.value = 0;
        src.connect(rb); rb.connect(rumbleGain); rumbleGain.connect(master);
        const lfo = ctx.createOscillator(), lfoG = ctx.createGain(); lfo.frequency.value = 0.09; lfoG.gain.value = 90;
        lfo.connect(lfoG); lfoG.connect(bedLp.frequency); lfo.start();
        src.start();
        noise = noiseBuffer(1.5, false);
        A.ready = true;
      } catch (e) { ctx = null; A.muted = true; return false; }   // sound is a nicety
      return true;
    }
    const live = () => !!ctx && !A.muted && ctx.state === 'running';
    function blip(at, f0, f1, dur, gain, out = wetLp) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + dur);
      g.gain.value = 0; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(g); g.connect(out); o.start(at); o.stop(at + dur + 0.02);
    }
    function hiss(at, dur, f0, f1, q, gain, type = 'bandpass', out = master, attack = 0.15) {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(f1, at + dur);
      g.gain.value = 0; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + dur * attack); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      s.connect(f); f.connect(g); g.connect(out); s.start(at, Math.random() * 0.4, dur + 0.05);
    }
    Object.assign(A, {
      ensure,
      /** A breath let go under water: a run of bubbles. strength 0..1. */
      exhale(strength = 0.6) {
        if (!live()) return; A.played++;
        const t0 = ctx.currentTime + 0.02, n = 5 + Math.round(strength * 6);
        hiss(t0, 0.7, 500, 260, 0.8, 0.03 * strength + 0.012, 'lowpass', wetLp);
        for (let i = 0; i < n; i++) { const f = 260 + Math.random() * 420; blip(t0 + 0.05 + i * (0.05 + Math.random() * 0.06), f, f * (1.5 + Math.random() * 0.5), 0.07 + Math.random() * 0.05, 0.05 * (0.5 + Math.random() * 0.5)); }
      },
      /** The lens (and the ears) go under: a plunge that closes over. */
      plunge() {
        if (!live()) return; A.played++;
        const t0 = ctx.currentTime + 0.01;
        hiss(t0, 0.75, 2600, 240, 0.5, 0.16, 'lowpass', master, 0.06);
        for (let i = 0; i < 9; i++) { const f = 180 + Math.random() * 380; blip(t0 + 0.12 + i * 0.07 + Math.random() * 0.05, f, f * 1.7, 0.09, 0.045); }
      },
      /** Breaking the surface: water falling away and a breath in. gasp 0..1 = how badly it was needed. */
      surface(gasp = 0.3) {
        if (!live()) return; A.played++;
        const t0 = ctx.currentTime + 0.01;
        hiss(t0, 0.5, 900, 3200, 0.6, 0.1, 'bandpass', master, 0.08);
        hiss(t0 + 0.28, 0.5 + 0.35 * gasp, 700, 1500, 2.2, 0.035 + 0.06 * gasp, 'bandpass', master, 0.45);   // the breath in
      },
      /** Two soft thumps: the pulse in your ears when air is short. */
      heart(k = 1) {
        if (!live()) return; A.played++;
        const t0 = ctx.currentTime + 0.02;
        blip(t0, 62, 40, 0.14, 0.2 * k, master); blip(t0 + 0.21, 54, 38, 0.16, 0.14 * k, master);
      },
      /** Something large, a long way off. */
      call() {
        if (!live()) return; A.played++;
        const t0 = ctx.currentTime + 0.05, f0 = 120 + Math.random() * 60, dur = 2.4 + Math.random() * 1.4;
        const o = ctx.createOscillator(), g = ctx.createGain(), vib = ctx.createOscillator(), vg = ctx.createGain();
        const d = ctx.createDelay(1), fb = ctx.createGain(), lp = ctx.createBiquadFilter();
        o.type = 'sine'; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f0 * 1.35, t0 + dur * 0.35); o.frequency.exponentialRampToValueAtTime(f0 * 0.72, t0 + dur);
        vib.frequency.value = 4.5; vg.gain.value = 3; vib.connect(vg); vg.connect(o.frequency);
        g.gain.value = 0; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.03, t0 + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        lp.type = 'lowpass'; lp.frequency.value = 420; d.delayTime.value = 0.43; fb.gain.value = 0.45;
        o.connect(g); g.connect(lp); lp.connect(master); lp.connect(d); d.connect(fb); fb.connect(d); d.connect(master);
        o.start(t0); vib.start(t0); o.stop(t0 + dur + 0.1); vib.stop(t0 + dur + 0.1);
        setTimeout(() => { try { fb.disconnect(); d.disconnect(); lp.disconnect(); } catch (e) { /* gone already */ } }, (dur + 4) * 1000);
      },
      click() { if (live()) { const t0 = ctx.currentTime + 0.01; blip(t0, 1500, 900, 0.03, 0.05, master); } },
      /** Per frame: k = how far under the lens is (0..1, eased), depth of the lens in metres. */
      update(k, depth, paused) {
        if (!ctx) return;
        const now = ctx.currentTime, on = A.muted || paused ? 0 : k;
        master.gain.setTargetAtTime(A.muted ? 0 : A.volume, now, 0.1);
        bedGain.gain.setTargetAtTime(on * (0.3 + 0.2 * sstep(2, 30, depth)), now, 0.25);
        rumbleGain.gain.setTargetAtTime(on * 0.5 * sstep(4, 35, depth), now, 0.6);
        wetLp.frequency.setTargetAtTime(lerp(1100, 520, sstep(2, 30, depth)), now, 0.4);
      },
    });
    Object.defineProperty(A, 'context', { get: () => ctx });
    const wake = () => { if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {}); };
    window.addEventListener('pointerdown', wake, true); window.addEventListener('keydown', wake, true);
    return A;
  })();

  // ───────────── input: L toggles the dive light ─────────────
  window.addEventListener('keydown', (e) => {
    if (!isAction(e, 'light') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target?.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (state?.paused || uiOpen()) return;
    light.toggle();
  });

  // ───────────── per frame ─────────────
  // S.water false: the region's colour and absorb are ignored (home's numbers), for the on/off pixel hash in tests/dive/water-hash.mjs
  const S = { water: true, under: false, k: 0, depth: 0, first: true, wet: 0, wash: 0, lastBubT: 0, heartT: 0, callT: 40, trailT: 0, hintT: 0, oceanMat: ocean?.mesh?.material ?? null, reefShafts: undefined };
  const stats = { calls: 0, triangles: 0 };
  player.breathBubbles = false;   // player.js: this module draws (and sounds) the breath bubbles instead
  const fogUp = SHARED.uwFog.vec[0], fogMid = SHARED.uwFog.vec[1], fogDn = SHARED.uwFog.vec[2];
  const _abs0 = new THREE.Vector3(), _tint = new THREE.Color();   // the region's absorption per metre and water colour multiplier, this frame

  function setVisible(on) {
    backdrop.visible = on; snow.pts.visible = on;
    if (underside) underside.visible = on;
  }

  function update(dt) {
    const t = SHARED.time.value, cp = camera.position, pp = player.position;
    const surf = ocean.heightAt(cp.x, cp.z, t), h = cp.y - surf;             // lens height above the surface
    const under = SHARED.uw.value.x > 0.5, paused = !!state?.paused;
    const diving = player.mode === 'dive';
    S.depth = Math.max(0, -h);
    S.k += ((under ? 1 : 0) - S.k) * Math.min(1, dt * 5);
    U.uCamDepth.value = S.depth;

    // ---- crossing the surface
    if (under !== S.under) {
      S.under = under;
      if (!S.first && !paused) {
        if (under) {
          S.wash = 1; S.wet = 0;
          camera.getWorldDirection(_v);
          bub.emit(26, cp.x + _v.x * 1.6, cp.y - 0.25, cp.z + _v.z * 1.6, 2.0, 1.1, 0.8);
          audio.plunge();
        } else { S.wet = 1; S.wash = 0; audio.surface(clamp(1.2 - player.breath * 1.4, 0.15, 1)); }
      }
      setVisible(under);
      if (S.oceanMat) S.oceanMat.visible = true;
    }
    S.first = false;
    S.wash = Math.max(0, S.wash - dt * 2.2); S.wet = Math.max(0, S.wet - dt * 0.42);

    // ---- the look under water: colours by depth, fog, sway (toon shader and this module's materials)
    const day = clamp(1 - SHARED.night.value, 0, 1) * sstep(0.02, 0.35, SHARED.sunDir.value.y);
    U.uDay.value = lerp(0.12, 1, day);
    setReefScheme(camera.position.x, camera.position.z, ONE ? (NOW.w.coral > 0.5 ? 'coral' : NOW.w.north > 0.5 ? 'north' : null) : REGION.id);   // the crusts on the rock: this reef's colours
    if (under) {
      const clarity = clamp(SHARED.clarity.value, 0.25, 1.3), d = S.depth, ab = SHARED.uwAbs.value, wl = S.water ? regionLook() : null;
      // low sun (dawn, dusk): its warm light crosses far more water on the slant, so the red goes sooner and the reef,
      // kelp and sand stay sea-coloured instead of turning brown
      const lowSun = (1 - sstep(0.1, 0.5, SHARED.sunDir.value.y)) * clamp(1 - SHARED.night.value, 0, 1);
      const a0 = waterAbsorb(wl, _abs0);   // the region's look.water.absorb, else home's (shared.js UW_ABS_HOME)
      ab.set(a0.x * (1 + 2.4 * lowSun), a0.y * (1 + 0.5 * lowSun), a0.z);
      SHARED.uwEye.value = (1 - 0.72 * lowSun) * (1 - 0.65 * clamp(SHARED.night.value, 0, 1));   // (by night there is little colour to see without a lamp)
      if (wl?.water?.eye > 1) SHARED.uwEye.value *= 1 + (wl.water.eye - 1) * sstep(10, 30, d) * day * (1 - lowSun);   // (look.water.eye: how much more colour stays close to the diver in the deep of clear water; none at home)
      SHARED.uwBal.value.set(1 - 0.18 * lowSun, 1 + 0.05 * lowSun, 1 + 0.8 * lowSun);
      const sh = SHARED.waterShallow.value, dp = SHARED.waterDeep.value;
      // (the sky's deep-water colour is tuned for looking down from a boat: seen from inside it is a fuller blue. Clear
      //  Caribbean water is blue from a couple of metres down, cyan only right under the surface: no green in the daylight)
      //  (a little more green in it by day so the deep blue does not slide toward indigo as the red and green are lost)
      _c.copy(dp).multiplyScalar(2.3); _c.g += SEA_LOOK.deepLiftG * day; _c.b += SEA_LOOK.deepLiftB * day;
      fogMid.copy(sh).lerp(_c, sstep(0, 1, d / (34 * clarity) + 0.06));
      { const l = day * Math.exp(-d / 14); fogMid.r += 0.01 * l; fogMid.g += 0.07 * l * (1 - lowSun); fogMid.b += 0.10 * l; fogMid.g *= 1 - 0.2 * lowSun; fogMid.b *= 1 + 0.18 * lowSun; }   // sunlit water near the surface glows
      fogUp.copy(fogMid).lerp(sh, 0.6); fogUp.r += 0.03 * day; fogUp.g += 0.09 * day; fogUp.b += 0.13 * day;
      fogDn.copy(fogMid).lerp(_c, 0.6).multiplyScalar(0.45);
      // the open water loses light with depth as well (less than surfaces do: it is lit from all the way up)
      const f1 = SEA_LOOK.fogFallMid, f0 = 0.18, f2 = 0.5;   // (fogFallMid: still a full blue straight ahead at 25 m)
      fogMid.r *= Math.exp(-d * ab.x * f1); fogMid.g *= Math.exp(-d * ab.y * f1); fogMid.b *= Math.exp(-d * ab.z * f1);
      fogUp.r *= Math.exp(-d * ab.x * f0); fogUp.g *= Math.exp(-d * ab.y * f0); fogUp.b *= Math.exp(-d * ab.z * f0);
      fogDn.r *= Math.exp(-d * ab.x * f2); fogDn.g *= Math.exp(-d * ab.y * f2); fogDn.b *= Math.exp(-d * ab.z * f2);
      // the region's own water colour (look.water.colour, relative to home's level water): none at home, so nothing changes there
      const glow = wl?.water?.glow > 0 ? 1 + wl.water.glow * day * sstep(12, 42, d) : 1; if (glow > 1) { fogUp.multiplyScalar(glow); fogMid.multiplyScalar(glow); fogDn.multiplyScalar(glow); }   // (look.water.glow: how much lighter this sea is in the deep than home's)
      const tint = waterTint(wl, _tint);
      for (const c of [fogUp, fogMid, fogDn]) { const m = Math.max(c.r, c.g, c.b), k = SEA_LOOK.hazeK * day * (1 + SEA_LOOK.hazeDeep * sstep(8, 30, d)), H = SEA_LOOK.haze; c.r += (m * H[0] - c.r) * k; c.g += (m * H[1] - c.g) * k; c.b += (m * H[2] - c.b) * k; }   // sea water is never one pure blue
      if (tint) { fogUp.multiply(tint); fogMid.multiply(tint); fogDn.multiply(tint); }
      // clear shallows: you see far; with depth (less light to see by) and in murky water the water closes in
      const dens = 3 / (waterVis(regionLook()) * clarity) * lerp(0.72, 1.5, sstep(3, 45, d));
      SHARED.uw.value.y = dens; SHARED.uw.value.z = 0.0028; SHARED.uw.value.w = 1.15;
      if (scene.fog) { scene.fog.color.copy(fogMid); scene.fog.near = 1; scene.fog.far = 2.4 / dens; }   // for the few things that are not toon materials
      if (scene.background?.isColor) scene.background.copy(fogMid);
      // the sky and sun as seen through the surface
      const look = ocean.look;
      if (look?.skyCol) U.uSky.value.copy(look.skyCol.value).lerp(look.fogCol.value, 0.35);
      if (look?.glint) U.uGlare.value.copy(look.glint.value);
      backdrop.position.copy(cp);
      // sunlight bends toward the vertical as it enters the water
      const sd = SHARED.sunDir.value; axis.set(-sd.x * 0.75, -Math.sqrt(Math.max(0.05, 1 - 0.5625 * (1 - sd.y * sd.y))), -sd.z * 0.75).normalize();
      // light shafts: strongest a few metres down on a sunny day, gone at night and in the deep
      if (S.reefShafts === undefined) S.reefShafts = scene.getObjectByName('reeflife-lightshafts') ?? null;
      const share = S.reefShafts && S.reefShafts.visible ? 0.6 : 1;   // the home reef has its own shafts; do not double them
      // strongest with a high sun in clear water, a third as strong (and more slanted) at dawn and dusk, gone at night but for a faint moonlit few; they
      // fade with depth (the light spreads and is soaked up on the way down) and in murky water
      const sy = SHARED.sunDir.value.y, nt = clamp(SHARED.night.value, 0, 1);
      const sunK = (1 - nt) * sstep(0.03, 0.18, sy) * (0.3 + 0.7 * sstep(0.25, 0.8, sy)) * clamp(SHARED.caustic.value.g, 0.35, 1.2), moonK = 0.2 * nt * sstep(0.2, 0.7, sy);
      rays.u.uInt.value = 0.52 * (sunK + moonK) * share * Math.exp(-d / 20) * sstep(0.3, 1.0, clarity);
      rays.mesh.visible = rays.u.uInt.value > 0.003;
      rays.u.uCenter.value.set(cp.x, cp.y, cp.z); rays.u.uTop.value = surf - 0.25;
      rays.u.uLen.value = clamp(d + 12, 16, 38);
      // sunlight is a pale aqua; moonlight a cool silver blue
      rays.u.uCol.value.setRGB(0.87, 0.97, 1.0).lerp(_c.setRGB(0.6, 0.76, 0.95), nt);
      // the swell overhead sways them: the sum of the ocean's wave amplitudes (calm about 0.3, a big sea above 1)
      let amp = 0; const wa = ocean.uniforms?.uWaveA?.value; if (wa) for (let i = 0; i < wa.length; i++) amp += Math.abs(wa[i].w);
      rays.u.uSway.value = clamp(0.35 + amp * 0.5, 0.35, 1.3);
      // marine snow: sparse in the bright shallows, plain to see in dim water and at night
      if (ocean.force?.streamNow && !paused) { const v = ocean.force.streamNow(cp.x, cp.z), r = snow.u.uRun.value; r.x = (r.x + v.x * dt) % 26; r.y = (r.y + v.z * dt) % 26; }
      snow.u.uCenter.value.copy(cp); snow.u.uTop.value = surf - 0.15;
      snow.u.uK.value = lerp(0.28, 0.7, Math.max(sstep(4, 26, d), 1 - day)) * (light.k > 0.5 ? 1.15 : 1);
      renderer.getDrawingBufferSize(_buf);
      const scale = _buf.y * camera.projectionMatrix.elements[5] * 0.5;
      snow.u.uScale.value = scale; bub.u.uScale.value = scale;
      // deep enough: the top of the sea need not be drawn twice
      if (S.oceanMat) S.oceanMat.visible = d < 0.6;   // (from below its faces are culled anyway; only a wave trough right at the lens could show them)
    } else {
      SHARED.uw.value.z = 0;
      if (rays.mesh.visible) rays.mesh.visible = false;
      if (bub.pts.visible) { renderer.getDrawingBufferSize(_buf); bub.u.uScale.value = _buf.y * camera.projectionMatrix.elements[5] * 0.5; }
    }

    // ---- breaths: the diver lets a little air go every few seconds (player.js times it); more often when air is short
    const st = player.debug?.st;
    if (st && diving && pp.y < SEA.y - 0.5) {
      if (st.bubbleT > S.lastBubT + 0.2 && !paused) {
        const low = player.breath < 0.3, fx = Math.sin(player.facing), fz = Math.cos(player.facing);
        bub.emit(low ? 4 : 8, pp.x + fx * 0.55, pp.y + 0.3, pp.z + fz * 0.55, 0.22, 0.85);
        audio.exhale(low ? 0.25 : 0.55);
      }
      S.lastBubT = st.bubbleT;
      // a thin string of small bubbles off the fin tips with each kick while swimming along (alternating feet, quicker when faster)
      const sp = Math.hypot(player.velocity.x, player.velocity.y, player.velocity.z), rig = player.model?.userData?.rig;
      S.trailT -= dt * (sp > 0.8 ? 1 : 0);
      if (S.trailT <= 0 && sp > 0.8 && rig && !paused) {
        S.trailT = lerp(0.5, 0.2, sstep(0.8, 3.5, sp)); S.finSide = !S.finSide;
        (S.finSide ? rig.LL.fin : rig.RL.fin).getWorldPosition(_v);
        bub.emit(sp > 2.5 ? 2 : 1, _v.x, _v.y, _v.z, 0.12, 0.5, 0.6);
      }
    } else S.lastBubT = 0;
    bub.update(paused ? 0 : dt, t);

    // ---- the lens
    const L = lens.u;
    const air = diving ? sstep(0.3, 0.05, player.breath) : 0;
    L.uVig.value = S.k * lerp(0.3, 0.62, sstep(3, 32, S.depth));
    L.uAir.value += (air * 0.55 - L.uAir.value) * Math.min(1, dt * 3);
    L.uUnder.value = under ? 1 : 0; L.uWet.value = S.wet; L.uWash.value = S.wash;
    // the waterline is on the lens while the camera is within a hand's width of the surface
    const span = 0.1;
    L.uLine.value = Math.abs(h) < span * 1.6 && (cam ? cam.diveBlend > 0 : diving) ? -h / span : 9;
    L.uAspect.value = camera.aspect;
    lens.mesh.visible = L.uVig.value > 0.005 || L.uAir.value > 0.005 || S.wet > 0 || S.wash > 0 || L.uLine.value < 2;

    // ---- dive light
    player.lampState = light.owned ? (light.on ? 2 : 1) : 0;   // remote-players.js sends it so friends see the lamp (1 owned, 2 on)
    const want = light.on && light.owned && (diving || player.mode === 'swim') ? 1 : 0;
    light.k += (want - light.k) * Math.min(1, dt * 9);
    if (light.k > 0.01) {
      const fx = Math.sin(player.facing), fz = Math.cos(player.facing);
      // the lamp's own reference axis: where the face points, raised 35 degrees (the head of a swimming diver hangs a little
      // down; the lamp is set to point along the body)
      let hx = fx, hy = 0, hz = fz;
      if (lamp.group) {
        lamp.lens.getWorldPosition(light.pos);             // the lens of the head lamp, wherever the head is
        const e = lamp.lens.matrixWorld.elements, fl = Math.hypot(e[8], e[9], e[10]) || 1, ul = Math.hypot(e[4], e[5], e[6]) || 1;
        hx = (e[8] / fl) * 0.819 + (e[4] / ul) * 0.574; hy = (e[9] / fl) * 0.819 + (e[5] / ul) * 0.574; hz = (e[10] / fl) * 0.819 + (e[6] / ul) * 0.574;
      } else {                                              // no rig to carry it (should not happen): in front of the chest
        const ly = diving && cam ? cam.lookY : 0, lh = Math.sqrt(Math.max(0.05, 1 - ly * ly));
        light.pos.set(pp.x + fx * 0.3 * lh, pp.y + (diving ? 0.2 + 0.1 * ly : 0.3), pp.z + fz * 0.3 * lh);
      }
      light.ref.set(hx, hy, hz);
      // it points where the diver looks (the camera's centre ray, converging on the crosshair), settling a moment after the
      // view does, but never more than 60 degrees off the lamp's axis
      if (cam && diving) _v.copy(cam.centreRay.direction); else _v.set(hx, hy - 0.25, hz);
      _w.copy(cam && diving ? cam.centreRay.origin : light.pos).addScaledVector(_v, 14).sub(light.pos).normalize();
      const dh = _w.x * hx + _w.y * hy + _w.z * hz;
      if (dh < 0.5) { const k = 0.866 / Math.sqrt(Math.max(1e-6, 1 - dh * dh)); _w.set(hx * 0.5 + (_w.x - hx * dh) * k, hy * 0.5 + (_w.y - hy * dh) * k, hz * 0.5 + (_w.z - hz * dh) * k).normalize(); }
      light.dir.lerp(_w, Math.min(1, dt * 8)).normalize();
      const flick = 1 + 0.015 * Math.sin(t * 31);
      SHARED.spotPos.value.set(light.pos.x, light.pos.y, light.pos.z, SPOT_REACH);
      SHARED.spotDir.value.set(light.dir.x, light.dir.y, light.dir.z, SPOT_CONE);
      SHARED.spotCol.value.set(1.5, 1.14, 0.74).multiplyScalar(light.k * flick);
      // the beam: where the axis meets the seabed or the surface it is soaked up (softly, in the shader)
      let hit = BEAM_LEN;
      if (under) {
        if (light.dir.y > 0.02 && light.pos.y < SEA.y) hit = Math.min(hit, (SEA.y - light.pos.y) / light.dir.y);
        for (let s = 1.5; s <= BEAM_LEN; s += 1.5) { const px = light.pos.x + light.dir.x * s, pz = light.pos.z + light.dir.z * s; if (light.pos.y + light.dir.y * s < world.groundAt(px, pz)) { hit = Math.min(hit, s - 0.75); break; } }
      }
      light.hit += (hit - light.hit) * Math.min(1, dt * 6);
      const bu = beam.u, vx = camera.position.x - light.pos.x, vy = camera.position.y - light.pos.y, vz = camera.position.z - light.pos.z;
      const ct = vx * light.dir.x + vy * light.dir.y + vz * light.dir.z, cd2 = vx * vx + vy * vy + vz * vz;
      const inside = ct > 0 && ct < BEAM_LEN && ct * ct > cd2 * bu.uCos2.value;    // the lens is within the cone: draw its far side instead
      beam.mat.side = inside ? THREE.BackSide : THREE.FrontSide; beam.mat.depthTest = !inside;
      beam.mesh.visible = under; beam.glow.visible = true;
      beam.mesh.position.copy(light.pos); _v.copy(light.pos).add(light.dir); beam.mesh.lookAt(_v);
      beam.mesh.scale.set(Math.tan(BEAM_MAX) * BEAM_LEN, Math.tan(BEAM_MAX) * BEAM_LEN, BEAM_LEN);
      bu.uLP.value.copy(light.pos); bu.uLD.value.copy(light.dir); bu.uHit.value = light.hit;
      bu.uK.value = 0.15 * lerp(1, 0.45, U.uDay.value * Math.exp(-S.depth / 20));   // plainer to see in dark water
      _v.copy(light.pos).addScaledVector(light.dir, 0.02); beam.glow.position.copy(_v);
      beam.glow.material.uniforms.uK.value = 0.9 * light.k; beam.glow.scale.setScalar(0.3);
    } else if (SHARED.spotPos.value.w !== 0) { SHARED.spotPos.value.w = 0; SHARED.spotCol.value.set(0, 0, 0); beam.mesh.visible = false; beam.glow.visible = false; }
    // a nudge, once, when it gets dark and the light is in the bag
    if (under && light.owned && !light.on && !light.saidHint && (S.depth > 16 || SHARED.night.value > 0.6)) {
      S.hintT += dt; if (S.hintT > 2) { light.saidHint = true; player.say?.('It is getting dark down here. Press L for the dive light.'); }
    } else S.hintT = 0;

    // ---- sound
    audio.update(S.k, S.depth, paused);
    if (!paused && under) {
      if (player.breathWarn) { S.heartT -= dt; if (S.heartT <= 0) { S.heartT = lerp(0.62, 0.95, clamp(player.breath / 0.3, 0, 1)); audio.heart(lerp(1, 0.55, clamp(player.breath / 0.3, 0, 1))); } } else S.heartT = 0.3;
      if (S.depth > 9) { S.callT -= dt; if (S.callT <= 0) { S.callT = 45 + Math.random() * 60; audio.call(); } }
    }

    // ---- cost of this module's own meshes this frame
    let calls = 0, tris = 0;
    if (under) { calls += 2; tris += 24 * 12 * 2; if (underside) { calls++; tris += ocean.mesh.geometry.index.count / 3; } if (rays.mesh.visible) { calls++; tris += RAY_N * RAY_SEG * 2; } }
    if (bub.pts.visible) calls++; if (lens.mesh.visible) { calls++; tris += 2; } if (beam.mesh.visible) { calls += 2; tris += 84 + 2; } if (lamp.group && lamp.host.visible !== false) { calls += 4; tris += 420; }
    stats.calls = calls; stats.triangles = tris;
  }

  return {
    update, light, audio, stats, group,
    get under() { return S.under; }, get depth() { return S.depth; },
    bubbles: SEALFX.bubbles = bub.emit,
    debug: { S, U, lens, rays, snow, bub, beam, backdrop, underside, lamp },
  };
}

// ───────────── Deep gear for the trench (Phase 7, agent gear) ─────────────
// Two pieces of sailing-era diving gear, sold in the market's Dive gear tab beside the lungs and the tank (discoveries.js GEAR,
// saved in state.g.upgrades like them):
//   stone  the diving stone the sponge and pearl divers carry: hold C to sink fast with it, using less air on the way down; you
//          rise a little slower while you carry it. A lead core makes it heavier still.
//   shot   a shot line: a weighted line let down from your own boat while she lies at anchor. Within `reach` metres of it you pull
//          yourself along it, and your breath lasts longer.
// player.js reads three hooks set here: player.sinkK() (C's descent speed times this), player.riseK() (Space's ascent), and
// player.burnK() (the breath used per second times this). With neither piece owned all three return 1 and nothing changes.
export const DEEP_GEAR = {
  stone: { name: 'Diving stone', levels: ['None', 'Diving stone', 'Lead-cored diving stone'], price: [0, 350, 1100],
    sink: [1, 1.8, 2.4], burn: [1, 0.75, 0.65], rise: [1, 0.9, 0.85], sinking: -0.8,   // sinking: below this vertical speed (m/s) the stone carries you
    what: 'A flat stone on a cord, as the sponge divers carry. Hold C to sink fast with it and use less air on the way down, for deep water like the trench. You rise a little slower while you carry it.' },
  shot: { name: 'Shot line', levels: ['None', 'Shot line'], price: [0, 600], reach: 6, burn: 0.8,
    what: 'A weighted line let down beside your anchor while your boat lies at anchor. Within 6 metres of it you pull yourself along the line and your breath lasts a quarter longer.' },
};
/** The breath multiplier (player.burnK) from the gear levels and what the diver is doing. Pure: tests call it. */
export function deepBurn(stoneLv, shotLv, vy, nearLine) {
  let k = 1;
  if (stoneLv > 0 && vy < DEEP_GEAR.stone.sinking) k *= DEEP_GEAR.stone.burn[Math.min(stoneLv, 2)];
  if (shotLv > 0 && nearLine) k *= DEEP_GEAR.shot.burn;
  return k;
}
/** createDeepGear({ state, player, boat, yard?, gear?, scene? }) -> api. gear: discoveries.js GEAR (the Dive gear tab lists what is
 *  added to it); call after createDiscoveries. */
export function createDeepGear({ state, player, boat, yard = null, gear = null, scene = null }) {
  if (gear) for (const k of Object.keys(DEEP_GEAR)) if (!gear[k]) gear[k] = DEEP_GEAR[k];
  const lv = (k) => ((state.g.upgrades || {})[k] | 0);
  const diving = () => player.mode === 'dive';
  const anc = boat.debug && boat.debug.anc;
  const mine = () => !yard || yard.shown === yard.record;
  const lineOut = () => lv('shot') > 0 && mine() && boat.anchorState === 'set' && !!anc;
  const nearLine = () => { if (!lineOut()) return false; const p = player.position; return Math.hypot(p.x - anc.x, p.z - anc.z) < DEEP_GEAR.shot.reach; };
  player.sinkK = () => (diving() && lv('stone') ? DEEP_GEAR.stone.sink[Math.min(lv('stone'), 2)] : 1);
  player.riseK = () => (diving() && lv('stone') ? DEEP_GEAR.stone.rise[Math.min(lv('stone'), 2)] : 1);
  player.burnK = () => (diving() ? deepBurn(lv('stone'), lv('shot'), player.velocity ? player.velocity.y : 0, nearLine()) : 1);
  // the shot line: from the boat's rail straight down to the bottom by her anchor
  let line = null;
  if (scene) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#d8cba8' })); line.name = 'tw-shot-line'; line.frustumCulled = false; line.visible = false; scene.add(line);
  }
  function update() {
    if (!line) return;
    const show = lineOut() && Math.hypot(player.position.x - anc.x, player.position.z - anc.z) < 120;
    if (line.visible !== show) line.visible = show;
    if (!show) return;
    const a = line.geometry.attributes.position.array;
    a[0] = anc.x; a[1] = 0.3; a[2] = anc.z; a[3] = anc.x; a[4] = Number.isFinite(anc.y) ? Math.min(anc.y, -0.5) : -10; a[5] = anc.z;
    line.geometry.attributes.position.needsUpdate = true;
  }
  const api = { update, nearLine, lineOut, get line() { return line; } };
  if (typeof window !== 'undefined' && window.__tw) window.__tw.deepGear = api;
  return api;
}

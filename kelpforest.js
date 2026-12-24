// Tidewright kelp forest (Phase 4, agent O): the cold kelp forest around Stillwater Rock, one you swim through.
//
//   createKelpForest({ scene, world, ocean, camera, player, boat, state, zones?, dive?, discoveries?, net? }) -> kelp
//     kelp.update(dt, t, focus, mode)   every frame AFTER zones.update and dive.update (it darkens the water under the
//                                       canopy for this frame, on top of what dive.js set) and after player.update.
//     kelp.density(x, z)                0..1 how thick the forest is at a point (0 outside, in clearings and too deep)
//     kelp.collide(p, r)                push a diver (Vector3, radius) out of the rowboat and the big floor rocks
//     kelp.solidAt(x, y, z)             the same rock and hull, for the camera boom
//     kelp.stipesNear(x, z, r, out)     stipe anchors for other modules (critters): out gets {x, y, z, top} per plant
//     kelp.places, kelp.items           the hidden places (also listed in discoveries.places) and pickups
//     kelp.field                        { clearings, density, cover }: pure layout functions
//     kelp.stats, kelp.measure(), kelp.dispose()
//     kelp.region, kelp.regionRoot     a content region's own forest from its package's life.kelp (section 6), or null
//
// What is in it:
//   plants      giant kelp: several stipes from a holdfast up to the surface, gas bladders and blades all the way up,
//               the top lying along the surface as a golden canopy mat. Three levels of detail (one instanced draw
//               call each, no alpha): full plants within 24 m, lighter ones to 80 m, a stalk and canopy mat to 260 m.
//               The vertex shader sways them with the surge and pushes blades and stipes away from the diver (and
//               the boat's bow, and a sea lion going past), so the forest parts as you swim through it.
//   floor       granite rocks with purple urchins, darker light under the canopy (the understory).
//   clearings   open sand with no kelp; the biggest is the kelp cathedral, with wide sunbeams down into it.
//   sunbeams    shafts placed at gaps in the canopy (they stay put as you swim), wider in the clearings.
//   hidden      lost lobster pots, a diver's knife on a rock, an otter's stash of shells, a sunken rowboat with a tin
//               box. Pickups use E and go in the bag (state.addLoot), saved in state.g.found; places are listed in
//               discoveries.places so the journal shows them.
//   life        kelp crabs on the stipes, sea otters on the canopy (they dive when you come close), sea lions that dart
//               through the stalks now and then (away from the colony at the rock, which encounters.js has), and
//               glimpses of a giant sea bass moving between the stalks at the edge of sight.
//   feel        swimming through thick kelp slows you a little and rustles; the boat slows in the canopy mats.
// Everything is seeded, so a place looks the same every visit. Cells build a few per frame under a time budget and
// are dropped when far; props build over frames when within 160 m and are disposed beyond 260 m. Nothing is allocated
// per frame once built.
import * as THREE from 'three';
import { ringOn } from './islands/common.js';
import { audio } from './audio.js';
import { SHARED, makeToonMaterial } from './shared.js';
import { ZONES, ISLANDS } from './atlas.js';
import { N, mulberry } from './terrain.js';
import { SITES, speciesById } from './sealife.js';
import { frameBudget } from './lod.js';
import { SEA } from './sealevel.js';   // the tide (0 while it is off)
import { WAVEFIELD_GLSL } from './wavefield.js';   // the waves the canopy rides
import { buildSpeciesMesh } from './fishrig.js';
import { newSwimmer, swimStep, poseSwim, rnd as srnd } from './sealswim.js';   // how seals and sea lions swim
import { touch } from './watertouch.js';   // where her hull opens the mat; the white along it
import { kbd } from './controls-settings.js';   // hints show the player's chosen key
import { homeLayer } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside
import { isHome, onRegionChange, current as currentRegion } from './region.js';   // Phase 13 (2.1): a region's own forest (section 6)

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const C = (h) => new THREE.Color(h);
const cellSeed = (ix, iz, salt) => (Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ Math.imul(salt, 83492791)) >>> 0;

export const KZ = ZONES.find((z) => z.kind === 'kelp') ?? { x: -4300, z: -1900, r: 950 };
export const ROCK = ISLANDS.find((I) => I.id === 'kelprock') ?? { x: -4300, z: -1900, r: 200 };
export const KELP = { near: 24, mid: 80, far: 260, cell: 32, slot: 4, H0: 18, colony: ROCK.r + 220 };
const COLONY = KELP.colony;   // encounters.js runs its sea lion colony within this of the rock

// =====================================================================================================
// 1. The layout: pure functions of position (and the seabed)
// =====================================================================================================
/** The forest layout from the seabed: clearings (the first is the cathedral), density and canopy cover. */
export function makeKelpField(groundAt) {
  const G = (x, z) => { const g = groundAt(x, z); return Number.isFinite(g) ? g : -40; };
  const zoneK = (x, z) => 1 - sm(-140, 0, Math.hypot(x - KZ.x, z - KZ.z) - KZ.r);
  const depthK = (g) => sm(-3.5, -6, g) * sm(-36, -30, g);
  const clumpK = (x, z) => sm(0.22, 0.66, 0.5 + 0.5 * N(x * 0.018 + 7, z * 0.018 - 3) + 0.25 * N(x * 0.07, z * 0.07));
  // clearings: open sand patches on the plateau, well apart; the first and biggest is the cathedral
  const clearings = [];
  const r = mulberry(7311);
  for (let k = 0; k < 600 && clearings.length < 7; k++) {
    const a = r() * TAU, d = 170 + r() * 420, x = KZ.x + Math.sin(a) * d, z = KZ.z + Math.cos(a) * d, g = G(x, z);
    if (g > -13 || g < -23 || zoneK(x, z) < 0.95) continue;
    if (clearings.some((c) => Math.hypot(c.x - x, c.z - z) < 120)) continue;
    // a clearing sits in thick forest (so it reads as a room), not at the edge of a thin patch
    if (clumpK(x + 25, z) + clumpK(x - 25, z) + clumpK(x, z + 25) + clumpK(x, z - 25) < 2.2) continue;
    clearings.push({ x, z, g, r: clearings.length ? 8 + r() * 5 : 17, id: clearings.length ? 'clearing-' + clearings.length : 'cathedral' });
  }
  const clearK = (x, z) => {
    let k = 1;
    for (let i = 0; i < clearings.length; i++) {
      const c = clearings[i], dx = x - c.x, dz = z - c.z, R = c.r * 1.3;
      if (dx * dx + dz * dz > R * R) continue;
      k *= sm(c.r * 0.75, R, Math.sqrt(dx * dx + dz * dz));
    }
    return k;
  };
  /** 0..1 how thick the forest is at (x, z). */
  function density(x, z, g = null) {
    const zk = zoneK(x, z); if (zk <= 0) return 0;
    const dk = depthK(g ?? G(x, z)); if (dk <= 0) return 0;
    return zk * dk * clumpK(x, z) * clearK(x, z);
  }
  /** Canopy cover overhead (0 open sky .. 1 a closed roof), smoothed over a few metres. */
  function cover(x, z) { return (density(x, z) * 2 + density(x + 3, z) + density(x - 3, z) + density(x, z + 3) + density(x, z - 3)) / 6; }
  return { clearings, density, cover, clearK, zoneK, ground: G };
}

// The push field: kelp is pushed sideways away from the diver (and the bow, and a sea lion). This is the reference for
// the vertex shader below (same formula); pushes are {x, y, z, w = radius}. kH: normalised height on the plant (0..1).
export function kelpPush(wx, wy, wz, kH, pushes, out) {
  out.x = 0; out.z = 0;
  const stiff = sm(0.02, 0.2, kH);
  for (let i = 0; i < pushes.length; i++) {
    const P = pushes[i]; if (!(P.w > 0)) continue;
    const dx = wx - P.x, dy = (wy - P.y) * 0.6, dz = wz - P.z, dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const f = 1 - sm(0, P.w, dist); if (f <= 0) continue;
    const l = Math.sqrt(dx * dx + dz * dz + 0.09 * P.w * P.w);   // (soft in the middle: a stem that leans across the diver's own axis makes a gentle S there, no corner)
    out.x += dx / l * f * P.w * 0.9 * stiff; out.z += dz / l * f * P.w * 0.9 * stiff;
  }
  return out;
}
// How far over the tidal stream lays the kelp here: metres at the top for each metre of its height, eased (one value for all of it: the stream where the camera is).
const RUN = new THREE.Vector2();
function runKelp(ocean, x, z, dt) {
  const F = ocean && ocean.force, v = F && F.streamNow ? F.streamNow(x, z) : null, e = 1 - Math.exp(-Math.min(dt, 1) * 0.4);
  RUN.x += ((v ? v.x : 0) * 0.9 - RUN.x) * e; RUN.y += ((v ? v.z : 0) * 0.9 - RUN.y) * e;
}
// Each tall plant leans its own way, and hangs in a bow when the tide leaves its stem slack: a stem of length H with s metres to spare bows by
// about 0.64 sqrt(H s). At high water it is drawn straight. Metres at kH, 0 at the holdfast (reference for the shader).
const kelpOwn = (kH, kHt, sea) => sm(5, 10, kHt) * (0.8 * Math.pow(Math.max(kH, 0), 1.4) + 0.4 * Math.sqrt(kHt * Math.max(0.35 - sea, 0)) * Math.sin(Math.PI * clamp(kH, 0, 1)));
// The surge sway (reference for the shader): offset in metres at normalised height kH of a plant at (ix, iz), kHt tall.
export function kelpSway(ix, iz, kH, kHt, t, surge, out) {
  const bend = Math.pow(Math.max(kH, 0), 1.4), ph = t * surge.z + ix * 0.021 + iz * 0.017, s = Math.sin(ph) * bend * (0.4 + 0.035 * kHt);
  const l = bend * kHt;   // the tidal stream lays the plants over, all one way (RUN)
  const own = kelpOwn(kH, kHt, SEA.y);   // its own lean, and the bow a slack stem hangs in at low water
  out.x = RUN.x * l + Math.sin(ix * 0.61 + iz * 0.83) * own + surge.x * s + Math.sin(t * 0.7 + ix * 0.3 + kH * 4) * 0.22 * bend;
  out.z = RUN.y * l + Math.cos(ix * 0.47 - iz * 0.71) * own + surge.y * s + Math.cos(t * 0.6 + iz * 0.3 + kH * 3) * 0.22 * bend;
  return out;
}

const KELP_VERT = /* glsl */`
  vec3 kIp = instanceMatrix[3].xyz;
  float kHt = length(instanceMatrix[1].xyz);
  float kH = clamp(position.y, 0.0, 1.0);
  float kBend = pow(kH, 1.4);
  float kPh = uTime * uKSurge.z + dot(kIp.xz, vec2(0.021, 0.017));
  float kOwn = smoothstep(5.0, 10.0, kHt) * (0.8 * kBend + 0.4 * sqrt(kHt * max(0.35 - uTwSea, 0.0)) * sin(3.14159 * kH));   // kelpOwn above
  vec2 kOff = uKRun * kBend * kHt + kOwn * vec2(sin(kIp.x * 0.61 + kIp.z * 0.83), cos(kIp.x * 0.47 - kIp.z * 0.71)) + uKSurge.xy * (sin(kPh) * kBend * (0.4 + 0.035 * kHt))
            + vec2(sin(uTime * 0.7 + kIp.x * 0.3 + kH * 4.0), cos(uTime * 0.6 + kIp.z * 0.3 + kH * 3.0)) * 0.22 * kBend;
  kOff += vec2(sin(uTime * 2.1 + position.y * 37.0 + kIp.z + position.x * 3.0), cos(uTime * 1.9 + position.z * 5.0 + kIp.x)) * 0.08 * aFlex * uKSurge.w;
  vec3 kW = (instanceMatrix * vec4(position, 1.0)).xyz + vec3(kOff.x, 0.0, kOff.y);
  vec3 kAx = kW + mat3(instanceMatrix) * aAxis;   // (pushed as one with the stem it sits on: corner by corner, a stem beside the diver was torn wide into a plank and its blades into sheets)
  float kStiff = smoothstep(0.02, 0.2, kH), kSink = 0.0, kHull = 0.0; vec2 kOff0 = kOff;
  for (int i = 0; i < 4; i++) {
    vec4 P = uKPush[i];
    if (P.w <= 0.0) continue;
    vec3 d = kAx - P.xyz; d.y *= 0.6;
    float f = 1.0 - smoothstep(0.0, P.w, length(d));
    vec2 dir = d.xz / sqrt(dot(d.xz, d.xz) + 0.09 * P.w * P.w);
    kOff += dir * f * P.w * 0.9 * kStiff;
  }
  // a boat: the mat opens along the whole of her hull, is pressed under her side, and closes again some way astern (watertouch.js lane)
  if (uKBoat[2].z > 0.0 && kW.y > uKBoat[2].w) {
    float kDeep = smoothstep(uKBoat[2].w, uKBoat[2].w * 0.35, kW.y);
    for (int i = 0; i < 2; i++) {
      vec2 a = uKBoat[i].xy, e = uKBoat[i + 1].xy - a, q = kW.xz + kOff - vec2(kOff0.x, kOff0.y) - a; float l2 = dot(e, e); if (l2 < 0.01) continue;
      float u = clamp(dot(q, e) / l2, 0.0, 1.0), v = min(1.0, u / 0.35), R = uKBoat[2].z * (i == 0 ? 0.3 + 0.7 * v * (2.0 - v) : pow(1.0 - u, 0.7)) + 0.12; if (R < 0.14) continue;
      vec2 o = q - e * u; float dl = length(o); o = dl < 0.05 ? vec2(e.y, -e.x) / sqrt(l2) : o / dl;
      float m = (sqrt(dl * dl + R * R) - dl) * (1.0 - clamp((dl - R) / (2.0 * R), 0.0, 1.0)) * kDeep;
      kHull = max(kHull, kDeep * (1.0 - smoothstep(R, 3.0 * R, dl))); kOff += o * m; kSink = max(kSink, 0.35 * smoothstep(R * 1.6, 0.0, dl) * kDeep);
    }
  }
  // the canopy floats at the surface, some of it awash
  float kUp = smoothstep(0.86, 0.935, kH) * uKRide;   // (its tops lie flat: what is only their last twelfth of a tall plant hung a metre and more under the surface)
  kSink -= kUp * ((1.0 - kH) * kHt * 0.93 + 0.02 + 0.26 * fract(sin(dot(kIp.xz, vec2(0.129, 0.782))) * 437.58));
  vec3 kWo = vec3(kOff.x, uTwSea * mix(kH, 1.0, kUp) - kSink, kOff.y);   // (the tide: the floats hold the top at the surface, the stipe stretches straight or bows)
  // and it gives way to every wave: it goes where the water it lies in goes (the sea's own sum, ocean.js), less and less with depth, so what
  // is under the surface in a calm is under it in a blow, near and far
  #ifdef KELP_WAVES
  float kRide = uKRide * smoothstep(0.5, 0.8, kH);
  if (kRide > 0.0) {
    vec2 p0 = kW.xz + kOff - kOff0; float dp = max(uTwSea - kW.y - kWo.y, 0.0), dist = length(p0 - uFocus.xz); vec3 d = vec3(0.0); twField(p0);
    for (int i = 0; i < KELP_WAVES; i++) {
      if (i >= uWaveN) break;
      vec4 a = uWaveA[i]; float f = a.z * dot(a.xy, p0) - uWaveB[i].x * uT + uWavePh[i] + twPh(i);
      float k = twAm(i) * exp(-a.z * dp) * (1.0 - smoothstep(10.0, 22.0, dist * a.z / 6.2832));   // (the water's own fade of the short ones)
      d += vec3(a.xy * (uWaveB[i].y * cos(f)), a.w * sin(f)).xzy * k;
    }
    kWo += kRide * vec3(d.x * (1.0 - kHull), d.y, d.z * (1.0 - kHull));
  }
  #endif
  if (aLeaf.y > 9.0) kWo.y -= uKRide * 0.32 * smoothstep(0.3, -0.5, cameraPosition.y - uTwSea);   // (as the eye goes under, the mats sink just enough to be seen from below, not cut by the surface)
  // seen from above: the canopy draws in where the forest ends for the eye; and stems farther off are lost in the water they hang in, not drawn as pale threads
  if (aLeaf.y > 9.0 && uKUw.x > 0.5) transformed += aAxis * smoothstep(100.0, 128.0, length(kIp.xz - cameraPosition.xz));
  if (uKUw.x < 0.5) { float kD = length(kIp.xz - cameraPosition.xz); transformed += aAxis * (aLeaf.y > 9.0 ? smoothstep(205.0, 255.0, kD) : uKRide * smoothstep(26.0, 62.0, kD) * smoothstep(0.935, 0.86, kH)); }
  vec3 kc0 = instanceMatrix[0].xyz, kc1 = instanceMatrix[1].xyz, kc2 = instanceMatrix[2].xyz;
  transformed += vec3(dot(kc0, kWo) / dot(kc0, kc0), dot(kc1, kWo) / dot(kc1, kc1), dot(kc2, kWo) / dot(kc2, kc2));`;

// =====================================================================================================
// 2. Geometry: flat-shaded triangles with colours and a flex weight (0 at the stipe, 1 at a blade tip)
// =====================================================================================================
// A kelp blade: a long leaf, widest near its foot, with a rippled edge, wrinkles that slant out from the middle and light in its rim.
// A strand of the floating canopy (matGeo; vLeaf.x -1 to 1 across it, vLeaf.y 10 + metres from its foot): a thin stipe, a gas float every hand or so
// along either side of it, and from each float one long narrow blade that swings round and trails along with the stream, wavy, no two of a length.
// A point lies under the blades that started in the last metre and a half before it: the nearest start is on top. Far off, where a blade is
// thinner than a pixel, they widen till they close.
const MAT_L = 5.2, LEAF_FRAG = `
  if (vLeaf.y > 9.0) {
    float mA = abs(vLeaf.x) * 0.8, mS = vLeaf.y - 10.0, mSd = vLeaf.x > 0.0 ? 1.0 : 0.0, mPx = fwidth(vLeaf.x) * 0.8, mF = smoothstep(0.02, 0.09, max(mPx, fwidth(mS) * 0.25)), mI0 = floor(mS * 3.7 - 0.5 * mSd), mC = 0.0, mN = smoothstep(0.35, 1.5, length(vViewPosition)), mZ = floor(vLeaf.z * 4.0 + 0.5) * 0.25;   // (whole steps: the last digits of an interpolated value would give every pixel its own blade; mN: they part round the lens as it goes through them)
    for (int k = 0; k < 7; k++) {
      float mI = mI0 - float(k); if (mI < 0.0) break;
      float mH = fract(sin(mI * 12.9898 + mSd * 4.7 + mZ) * 43758.5453), mG = fract(mH * 57.31), mT = mS - (mI + 0.5 * mSd) / 3.7, mL = min(1.0 + 0.85 * mH, 5.2 - mS + mT), mQ = mT / mL;
      vec2 mB = vec2((mA - 0.03 - 0.07 * mG) / 0.034, (mT - 0.075 - 0.05 * mH) / 0.066); float mD = dot(mB, mB);
      if (mD < mN && mF < 0.6) { mC = 1.15 + 0.5 * sqrt(1.0 - mD); break; }
      if (mQ > 1.0) continue;
      float mW = 0.062 * pow(sin(3.1416 * pow(clamp(mQ * 0.97 + 0.02, 0.0, 1.0), 0.6)), 0.7) * (1.0 + 0.14 * sin(mT * 34.0 + mH * 20.0) * (1.0 - mF)) * (1.0 + 0.35 * mF) * mN;
      float mE = abs(mA - 0.03 - 0.07 * mG - 0.6 * mG * (1.0 - exp(-2.4 * mT)) - 0.045 * mQ * sin(mT * 6.5 + mH * 40.0)) / max(mW, 0.001);
      if (mE < 1.0) { mC = (0.70 + 0.46 * mH) * (1.0 - 0.05 * float(k)) * mix((0.90 + 0.12 * sin(mT * 52.0 - mE * 2.0)) * (0.86 + 0.34 * mE * mE), 0.94, mF); break; }
    }
    if (mC == 0.0) { if (mPx > 0.12 || mA > max(0.018, mPx) * mN || mS > 4.6 || mN < 0.3) discard; mC = 0.62; }
    diffuseColor.rgb *= mC;
  } else if (vLeaf.y > -0.5) {
    float lfX = abs(vLeaf.x), lfV = vLeaf.y, lfN = 1.0 - smoothstep(0.25, 0.9, fwidth(lfV * 13.0));
    float lfW = pow(max(sin(3.1416 * pow(clamp(lfV * 0.96 + 0.015, 0.0, 1.0), 0.72)), 0.0), 0.62) * (0.90 + lfN * (0.07 * sin(lfV * 31.0 + vLeaf.z + sign(vLeaf.x)) + 0.03 * sin(lfV * 73.0 + vLeaf.z)));
    if (lfX > lfW) discard;
    float lfR = sin((lfV * 13.0 - lfX * 1.3) * 6.2832 + vLeaf.z), lfE = smoothstep(0.55, 1.0, lfX / max(lfW, 0.01));
    diffuseColor.rgb *= (0.92 + 0.13 * lfR * lfN * (1.0 - lfE)) * mix(0.78, 1.0, smoothstep(0.0, 0.16, lfX)) * (1.0 + 0.28 * lfE) * (0.84 + 0.26 * lfV);
  } else if (vLeaf.y > -6.0) {   // a float: a little drop, lit as a ball
    vec2 lfB = vec2(vLeaf.x * (1.12 - 0.22 * (vLeaf.y + 4.0)), vLeaf.y + 4.0); float lfQ = dot(lfB, lfB); if (lfQ > 1.0) discard;
    diffuseColor.rgb *= 0.7 + 0.45 * sqrt(1.0 - lfQ);
  } else {   // a stem: round, with a soft sheen down its middle
    float lfS = abs(dot(normalize(vNormal), normalize(vViewPosition))); diffuseColor.rgb *= 0.74 + 0.34 * lfS * lfS;
  }`;
const TC = new THREE.Color();
class KB {
  constructor(seed) { this.p = []; this.c = []; this.f = []; this.u = []; this.x = []; this.ax = null; this.n = [];   // (n: normals given by hand, by their place in p)
    this.rng = mulberry(seed); }
  tri(a, b, c, col, fa = 0, fb = 0, fc = 0) {
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let k = 0; k < 3; k++) this.c.push(col.r, col.g, col.b);
    this.f.push(fa, fb, fc); this.u.push(0, -9, 0, -9, 0, -9);
    for (const v of [a, b, c]) { const m = v[6] || this.ax || v; this.x.push(m[0] - v[0], m[1] - v[1], m[2] - v[2]); }   // (from the corner to the point of the stem it hangs on)
  }
  /** A leaf in the two triangles of the strip a, b (foot), c, d (tip): the shader cuts its outline and draws its ribs. */
  leaf(a, b, c, d, col, fa, fb) { const n = this.u.length; this.tri(a, b, c, col, fa, fa, fb); this.tri(a, c, d, col, fa, fb, fb); [-1, 0, 1, 0, 1, 1, -1, 0, 1, 1, -1, 1].forEach((v, i) => { this.u[n + i] = v; }); }
  /** A gas float, in the two triangles of a card: the shader cuts it round and shades it as a ball. */
  float(a, b, c, d, col) { const n = this.u.length; this.quad(a, b, c, d, col, 0.05, 0.05, 0.1, 0.1); [-1, -5, 1, -5, 1, -3, -1, -5, 1, -3, -1, -3].forEach((v, i) => { this.u[n + i] = v; }); }
  quad(a, b, c, d, col, fa = 0, fb = 0, fc = 0, fd = 0) { this.tri(a, b, c, col, fa, fb, fc); this.tri(a, c, d, col, fa, fc, fd); }
  /** A round stem from p0 to p1 (y in shares of H metres): rings of `sides` points, half as wide as w along `q` (level, across it) and h the other way,
   *  turned by a; t: the way it runs there (m). shade(k) darkens one side of it, so that its twist shows. */
  stem(p0, p1, q, H, sides, col0, col1, fa, fb) {
    const ring = (p) => { const T = V1.set(p.t[0], p.t[1], p.t[2]).normalize(), Bx = T.y * q[2], By = T.z * q[0] - T.x * q[2], Bz = -T.y * q[0], out = [];
      for (let k = 0; k < sides; k++) { const an = p.a + k / sides * TAU, c = Math.cos(an), s = Math.sin(an), nx = q[0] * c / p.w + Bx * s / p.h, ny = By * s / p.h, nz = q[2] * c / p.w + Bz * s / p.h, l = Math.hypot(nx, ny * H, nz) || 1;
        out.push([p.p[0] + (q[0] * c * p.w + Bx * s * p.h), p.p[1] + By * s * p.h / H, p.p[2] + (q[2] * c * p.w + Bz * s * p.h), nx / l, ny * H / l, nz / l, p.p]); }
      return out; };
    const A = ring(p0), D = ring(p1);
    for (let k = 0; k < (sides < 3 ? 1 : sides); k++) {   // (two sides: a ribbon, for the plants farther off)
      const m = (k + 1) % sides, sh = k ? 1 : 0.8, a = A[k], b = A[m], c = D[m], d = D[k];
      for (const [x, y, z, f0, f1, f2, c0] of [[a, b, c, fa, fa, fb, col0], [a, c, d, fa, fb, fb, col1]]) { if (sides > 2) this.n[this.tris] = [...x.slice(3, 6), ...y.slice(3, 6), ...z.slice(3, 6)]; this.tri(x, y, z, TC.copy(c0).multiplyScalar(sh), f0, f1, f2); }
    }
  }
  /** Adds a three.js geometry (indexed or not) through matrix m with colour col (or fn(v) -> Color). */
  add(geo, m, col, flex = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, v = new THREE.Vector3(), q = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < P.count; i += 3) {
      for (let k = 0; k < 3; k++) { v.fromBufferAttribute(P, i + k); if (m) v.applyMatrix4(m); q[k][0] = v.x; q[k][1] = v.y; q[k][2] = v.z; }
      const cc = typeof col === 'function' ? col(v) : col;
      this.tri(q[0], q[1], q[2], cc, flex, flex, flex);
    }
    if (g !== geo) g.dispose();
    return this;
  }
  get tris() { return this.p.length / 9; }
  geometry(withFlex = true) {
    const P = new Float32Array(this.p), Nn = new Float32Array(P.length);
    for (let i = 0; i < P.length; i += 9) {
      const ux = P[i + 3] - P[i], uy = P[i + 4] - P[i + 1], uz = P[i + 5] - P[i + 2], vx = P[i + 6] - P[i], vy = P[i + 7] - P[i + 1], vz = P[i + 8] - P[i + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      if (this.n[i / 9]) { Nn.set(this.n[i / 9], i); continue; }
      for (let k = 0; k < 9; k += 3) { Nn[i + k] = nx; Nn[i + k + 1] = ny; Nn[i + k + 2] = nz; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    if (withFlex) g.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(this.u), 2));
    if (withFlex) g.setAttribute('aAxis', new THREE.BufferAttribute(new Float32Array(this.x), 3));
    if (withFlex) g.setAttribute('aFlex', new THREE.BufferAttribute(new Float32Array(this.f), 1));
    g.computeBoundingSphere();
    return g;
  }
}
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3();
const mat = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => { E.set(rx, ry, rz, 'YXZ'); Q.setFromEuler(E); return M4.compose(V1.set(x, y, z), Q, V2.set(sx, sy, sz)); };
function blob(detail, rough, seed, flatBottom) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    v.multiplyScalar(1 + rough * N(v.x * 1.9 + seed, v.y * 1.7 + v.z * 2.3 + seed * 0.7) + rough * 0.4 * N(v.x * 4.1 + v.z * 3.7, v.y * 4.3 + seed));
    if (flatBottom !== undefined && v.y < flatBottom) v.y = flatBottom;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
function tube(pts, radii, sides = 5) {
  const pos = [], idx = [], n = pts.length, T = new THREE.Vector3(), N1 = new THREE.Vector3(), B1 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), alt = new THREE.Vector3(1, 0, 0), N0 = new THREE.Vector3(), T0 = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    N1.crossVectors(Math.abs(T.y) > 0.95 ? alt : up, T).normalize(); if (i) ringOn(N1, T, N0, T0); N0.copy(N1); T0.copy(T); B1.crossVectors(T, N1);
    const R = radii[i];
    for (let k = 0; k < sides; k++) { const a = (k / sides) * TAU, c = Math.cos(a) * (R.x ?? R), s = Math.sin(a) * (R.y ?? R); pos.push(pts[i].x + N1.x * c + B1.x * s, pts[i].y + N1.y * c + B1.y * s, pts[i].z + N1.z * c + B1.z * s); }
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const a = i * sides + k, b = i * sides + (k + 1) % sides, c = a + sides, d = b + sides; idx.push(a, b, c, b, d, c); }
  for (const [e, i0, dir] of [[pts[n - 1], (n - 1) * sides, 1], [pts[0], 0, -1]]) {
    const ap = pos.length / 3; pos.push(e.x, e.y, e.z);
    for (let k = 0; k < sides; k++) dir > 0 ? idx.push(i0 + k, i0 + (k + 1) % sides, ap) : idx.push(i0 + (k + 1) % sides, i0 + k, ap);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
const P3 = (x, y, z) => new THREE.Vector3(x, y, z);

// Giant kelp, normalised height 1 (the instance scales y to the water depth), x/z in metres. lod 0 near, 1 mid, 2 far.
// Returns the geometry and each stipe's centre line (normalised), for the crabs.
const KCOL = {
  stipeLo: C('#3e3412'), stipeHi: C('#8a6c22'), bladeLo: C('#4c3f16'), bladeHi: C('#c0902c'), canopy: C('#d8a63a'), canopy2: C('#b8862a'),
  bladder: C('#c0923a'), hold: C('#3a2e16'),
};
for (const k in KCOL) KCOL[k].multiplyScalar(1.35);
const BEND0 = 0.86;   // where a stem starts to bend over
const kUpAt = (h) => h + sm(BEND0, 0.935, h) * (1 - h) * 0.93;   // where the shader puts height h (KELP_VERT kUp)
/** The plant height that comes to lie at share v of the way from the start of the bend to the surface. */
const bendAt = (v) => { let a = BEND0, b = 0.945; const w = BEND0 + (kUpAt(b) - BEND0) * v; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (kUpAt(m) < w) a = m; else b = m; } return (a + b) / 2; };
function kelpGeo(seed, lod) {
  const b = new KB(seed), r = b.rng, H0 = KELP.H0, tc = new THREE.Color(), tc2 = new THREE.Color();
  const stipes = lod === 0 ? 3 : lod === 1 ? 2 : 1, lines = [];
  const under = (h) => mix(0.55, 1, sm(0, 0.55, h));   // the understory is darker
  if (lod === 0) {   // holdfast: a squat tangle of roots
    const n = 7, top = [0, 0.4 / H0, 0];
    for (let i = 0; i < n; i++) {
      const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, r0 = 0.32 + r() * 0.12, r1 = 0.32 + r() * 0.12;
      b.tri([Math.sin(a0) * r0, -0.1 / H0, Math.cos(a0) * r0], [Math.sin(a1) * r1, -0.1 / H0, Math.cos(a1) * r1], top, tc.copy(KCOL.hold).multiplyScalar(0.8 + r() * 0.3));
    }
  }
  const a0 = r() * TAU;
  for (let k = 0; k < stipes; k++) {
    // the stems of one plant leave the holdfast together and spread as they rise, each with its own lean
    const a = a0 + (k + (r() - 0.5) * 0.5) / stipes * TAU, rad = lod === 2 ? 0 : 0.45 + r() * 0.55, foot = lod === 2 ? 0 : 0.07;
    const la = a + (r() - 0.5) * 1.6, lean = 0.4 + r() * 1.1, lx = Math.sin(la) * lean, lz = Math.cos(la) * lean, dir = la + (r() - 0.5) * 1.2;
    const cdx = Math.sin(dir), cdz = Math.cos(dir), canopyL = 3 + r() * 3, wig = r() * 6;
    const NS = lod === 0 ? 14 : lod === 1 ? 5 : 3, NB = lod === 0 ? 6 : lod === 1 ? 3 : 1, NC = lod === 0 ? 3 : 2, pts = [];
    for (let j = 0; j <= NS; j++) {
      const s = j / NS, h = s * BEND0, sp = foot + (rad - foot) * (1 - (1 - s) * (1 - s));
      pts.push([Math.sin(a) * sp + lx * s * s + Math.sin(s * 5 + wig) * 0.24 * s, h, Math.cos(a) * sp + lz * s * s + Math.cos(s * 4 + wig) * 0.24 * s]);
    }
    // the bend: a quarter round over into the canopy (the shader lifts its top to the surface: bendAt undoes that, so the round is round)
    const last = pts[NS], RB = lod === 2 ? 0.8 : 1.5;
    for (let j = 1; j <= NB; j++) { const th = j / NB * Math.PI / 2, o = RB * (1 - Math.cos(th)); pts.push([last[0] + cdx * o, bendAt(Math.sin(th)), last[2] + cdz * o]); }
    const TOP = pts.length - 1, flat = pts[TOP];
    for (let j = 1; j <= NC; j++) { const s = j / NC; pts.push([flat[0] + cdx * (canopyL - RB) * s, mix(flat[1], 1, Math.sin(s * Math.PI / 2)), flat[2] + cdz * (canopyL - RB) * s]); }
    lines.push(pts.slice(0, NS + 1));
    const qx = -cdz, qz = cdx, Q3 = [qx, 0, qz];
    if (lod === 2) {   // far: a crossed ribbon that twists as it rises, and a wide flat golden mat that reads from a boat
      for (let rb = 0; rb < 2; rb++) for (let j = 0; j < (rb ? NS : TOP); j++) {
        const p0 = pts[j], p1 = pts[j + 1], tw0 = dir + rb * Math.PI / 2 + j * 0.45, tw1 = tw0 + 0.45, h0 = 0.16 - 0.11 * p0[1], h1 = 0.16 - 0.11 * p1[1];   // (thin toward the top: as wide as the foot they read as posts from a boat)
        const s0x = Math.cos(tw0) * h0, s0z = -Math.sin(tw0) * h0, s1x = Math.cos(tw1) * h1, s1z = -Math.sin(tw1) * h1;
        tc.copy(KCOL.stipeLo).lerp(KCOL.stipeHi, p0[1]).multiplyScalar(under(p0[1])).lerp(KCOL.bladeHi, 0.25 + 0.35 * p0[1]);
        b.quad([p0[0] - s0x, p0[1], p0[2] - s0z], [p1[0] - s1x, p1[1], p1[2] - s1z], [p1[0] + s1x, p1[1], p1[2] + s1z], [p0[0] + s0x, p0[1], p0[2] + s0z], tc);
      }
      for (let j = TOP; j < pts.length - 1; j++) {
        const p0 = pts[j], p1 = pts[j + 1], w0 = 0.7, w1 = 0.55;
        tc.copy(KCOL.canopy);
        b.quad([p0[0] - qx * w0, p0[1], p0[2] - qz * w0], [p1[0] - qx * w1, p1[1], p1[2] - qz * w1], [p1[0] + qx * w1, p1[1], p1[2] + qz * w1], [p0[0] + qx * w0, p0[1], p0[2] + qz * w0], tc, 0, 0.3, 0.3, 0);
      }
    } else {   // near: one round stem with a slight twist, thin (a ribbon at mid distance), flattening where it lies on the water and running out to a point
      const ringAt = (j) => {
        const p = pts[j], n = pts.length - 1, A = pts[Math.max(0, j - 1)], D = pts[Math.min(n, j + 1)], f = sm(NS + NB * 0.4, TOP, j), end = j === n ? 0.3 : 1, w = lod === 0 ? mix(0.026, 0.017, j / n) : 0.034;
        return { p, a: j * 0.25 + wig, w: mix(w, lod === 0 ? 0.05 : 0.075, f) * end, h: mix(w, 0.012, f) * end, t: j >= TOP ? [cdx, 0, cdz] : j > NS ? (() => { const th = (j - NS) / NB * Math.PI / 2; return [cdx * Math.sin(th), Math.cos(th), cdz * Math.sin(th)]; })() : [D[0] - A[0], (D[1] - A[1]) * H0, D[2] - A[2]] };
      };
      const colAt = (o, j) => { const h = pts[j][1]; return o.copy(KCOL.stipeLo).lerp(KCOL.stipeHi, h).multiplyScalar(under(h)).lerp(KCOL.canopy, sm(NS + NB * 0.3, TOP, j)); };
      for (let j = 0; j < pts.length - 1; j++) b.stem(ringAt(j), ringAt(j + 1), Q3, H0, lod === 0 ? 3 : 2, colAt(tc, j), colAt(tc2, j + 1), j < TOP ? 0 : 0.3 * (j - TOP) / NC, j < TOP ? 0 : 0.3 * (j + 1 - TOP) / NC);
    }
    if (lod === 2) {   // a loose fan of mat around the canopy's middle
      const m = pts[TOP + 1], n = 5, R = 1.3;
      for (let i = 0; i < n; i++) {
        const a0 = i / n * TAU + dir, a1 = (i + 1) / n * TAU + dir, r0 = R * (0.6 + 0.5 * r()), r1 = R * (0.6 + 0.5 * r());
        b.tri([m[0], 0.995, m[2]], [m[0] + Math.sin(a0) * r0, 0.99, m[2] + Math.cos(a0) * r0], [m[0] + Math.sin(a1) * r1, 0.99, m[2] + Math.cos(a1) * r1], tc.copy(KCOL.canopy2).lerp(KCOL.canopy, r()), 0.2, 0.6, 0.6);
      }
      continue;
    }
    // blades: alternating leaves up the stipe, rising up and out on their gas bladders
    const nb = lod === 0 ? 34 : 12;
    for (let i = 0; i < nb; i++) {   // (all the way up, closer together toward the top, and round the bend)
      const u = 1 - Math.pow(1 - (i + 0.3 + r() * 0.6) / nb, 1.4), fj = u < 0.9 ? 0.05 * NS + u / 0.9 * NS * 0.95 : NS + (u - 0.9) / 0.1 * NB, j = Math.min(TOP - 1, Math.floor(fj)), f = fj - j;
      const p0 = pts[j], p1 = pts[j + 1], px = mix(p0[0], p1[0], f), py = mix(p0[1], p1[1], f), pz = mix(p0[2], p1[2], f);
      b.ax = [px, py, pz];
      const ba = dir + (i & 1 ? 1.7 : -1.7) + (r() - 0.5) * 1.4, L = (lod === 0 ? 0.55 : 0.75) + r() * 0.4, W = (lod === 0 ? 0.09 : 0.13) + r() * 0.05;
      const ex = Math.sin(ba), ez = Math.cos(ba), wx = Math.cos(ba) * W, wz = -Math.sin(ba) * W, rise = (L * (0.35 + r() * 0.4)) / H0;
      const bl = lod === 0 ? 0.1 : 0;   // the bladder at the base
      const B = [px + ex * bl, py + 0.03 / H0, pz + ez * bl];
      const ta = (r() - 0.5) * 0.08 / H0, tb = (r() - 0.5) * 0.08 / H0, K1 = 0.62;   // (a little twist)
      const T = [B[0] + ex * L, Math.min(B[1] + rise, Math.max(B[1], 0.985)), B[2] + ez * L];
      tc.copy(KCOL.bladeLo).lerp(KCOL.bladeHi, clamp(Math.pow(py, 0.8) + (r() - 0.5) * 0.2, 0, 1)).multiplyScalar(under(py));
      tc2.copy(tc).multiplyScalar(0.86);
      b.leaf([B[0] - wx * K1, B[1] + ta, B[2] - wz * K1], [B[0] + wx * K1, B[1] - ta, B[2] + wz * K1], [T[0] + wx * K1, T[1] + tb, T[2] + wz * K1], [T[0] - wx * K1, T[1] - tb, T[2] - wz * K1], tc, 0.1, 1);
      if (lod === 0) {   // gas bladder: a small golden float between stipe and blade
        const s = 0.045 / W, bx = wx * s, bz = wz * s, y0 = py, y1 = py + 0.05 / H0;
        tc2.copy(KCOL.bladder).multiplyScalar(under(py));
        b.float([px - bx, y0, pz - bz], [px + bx, y0, pz + bz], [px + ex * 0.13 + bx, y1, pz + ez * 0.13 + bz], [px + ex * 0.13 - bx, y1, pz + ez * 0.13 - bz], tc2);
      }
    }
    // its floating top: strands of the canopy (LEAF_FRAG), lying along the stem's own end and beyond it
    for (let i = 0; i < 3 - lod; i++) {
      const e = (i - 0.5) * (1 - lod), a = dir + e * 0.5, bow = (r() - 0.5) * 1.3, L = canopyL + 0.6 + r() * 0.8, w = 0.5 + r() * 0.2, c = tc.copy(KCOL.canopy2).lerp(KCOL.canopy, r());
      const P = (s, q) => { const h = a + bow * s, sx = Math.sin(h), sz = Math.cos(h), x = flat[0] + sx * L * s, y = mix(flat[1], 0.99, Math.min(1, s * 2)), z = flat[2] + sz * L * s; return [x + sz * w * q, y, z - sx * w * q, 0, 0, 0, [x, y, z]]; };
      for (let j = 0; j < 2; j++) { const s0 = j / 2, s1 = s0 + 0.5, k = b.u.length, v0 = 10 + s0 * MAT_L, v1 = 10 + s1 * MAT_L;
        b.tri(P(s0, -1), P(s0, 1), P(s1, 1), c, 0.2, 0.2, 0.5); b.tri(P(s0, -1), P(s1, 1), P(s1, -1), c, 0.2, 0.5, 0.5); [-1, v0, 1, v0, 1, v1, -1, v0, 1, v1, -1, v1].forEach((v, q) => { b.u[k + q] = v; }); }
    }
    b.ax = null;
  }
  return { geo: b.geometry(), lines };
}
/** The floating canopy of one plant, from above and from below, at any distance: strands lying on the surface, all trailing one way (+z) with the stream
 *  from where its stems come up, and under them darker ones that hang down a few metres. The same mesh near and far, so nothing changes shape. */
function matGeo(seed) {
  const b = new KB(seed), r = b.rng, c = new THREE.Color();
  const strand = (x, z, a, L, w, y0, y1, col, bow, hang = 0) => {   // from (x, z), heading a, L long, w to each side; hang: it reaches down from y0 to y1 instead
    const at = (s) => { const q = a + bow * s; return hang ? [x + Math.sin(a) * bow * s, y0 - (y0 - y1) * s, z + Math.cos(a) * bow * s] : [x + Math.sin(q) * L * s, mix(y0, y1, s), z + Math.cos(q) * L * s]; }, sx = Math.cos(a), sz = -Math.sin(a);
    for (let j = 0; j < 2; j++) { const p = at(j / 2), q = at((j + 1) / 2), k = b.u.length, P = (o, e) => [o[0] + sx * w * e, o[1], o[2] + sz * w * e, 0, 0, 0, o];
      b.tri(P(p, -1), P(p, 1), P(q, 1), col, 0.2, 0.2, 0.5); b.tri(P(p, -1), P(q, 1), P(q, -1), col, 0.2, 0.5, 0.5);
      const v0 = 10 + j / 2 * MAT_L, v1 = 10 + (j + 1) / 2 * MAT_L; [-1, v0, 1, v0, 1, v1, -1, v0, 1, v1, -1, v1].forEach((v, i) => { b.u[k + i] = v; }); }
  };
  for (let k = 0; k < 6; k++) { c.copy(KCOL.canopy2).lerp(KCOL.canopy, r()).multiplyScalar(0.8 + 0.3 * r()); strand((k / 5 - 0.5) * 3.4 + (r() - 0.5) * 0.7, (r() - 0.5) * 3.6 - 1.8, (r() - 0.5) * 0.5, MAT_L * (0.85 + r() * 0.3), 0.72 + r() * 0.22, 0.985, 0.994, c, (r() - 0.5) * 0.7); }
  for (let k = 0; k < 3; k++) { c.copy(KCOL.stipeLo).lerp(KCOL.bladeHi, 0.25 + 0.3 * r()); strand((r() - 0.5) * 3.2, (r() - 0.5) * 3.6, k * 1.1 + r() * 0.5, 0, 0.26 + r() * 0.12, 0.975, 0.76 + r() * 0.12, c, 0.8 + r() * 1.4, 1); }
  return b.geometry();
}
const GREY = (k) => (v) => C('#8e8880').multiplyScalar(k * (0.8 + 0.3 * clamp(v.y + 0.5, 0, 1)));
function rockGeo(seed) { return new KB(seed).add(blob(1, 0.32, seed, -0.35), mat(0, 0, 0, 0, 0, 0, 1.3, 0.55, 1.0), GREY(1)).geometry(false); }
function urchinGeo(pal = null) {   // purple urchins: a ball and spines (pal: a region's, { body, tip })
  const b = new KB(5), col = C(pal ? pal.body : '#5a2a6a').multiplyScalar(1.3), tip = C(pal ? pal.tip : '#8a4aa0').multiplyScalar(1.3);
  b.add(new THREE.IcosahedronGeometry(0.06, 0), mat(0, 0.03, 0, 0, 0, 0, 1, 0.7, 1), col);
  const r = b.rng;
  for (let i = 0; i < 14; i++) {
    const a = r() * TAU, e = r() * 1.3, dx = Math.cos(e) * Math.sin(a), dy = Math.sin(e), dz = Math.cos(e) * Math.cos(a), L = 0.1;
    const sx = Math.cos(a) * 0.012, sz = -Math.sin(a) * 0.012;
    b.tri([dx * 0.04 - sx, 0.03 + dy * 0.03, dz * 0.04 - sz], [dx * 0.04 + sx, 0.03 + dy * 0.03, dz * 0.04 + sz], [dx * L, 0.03 + dy * L, dz * L], tip);
  }
  return b.geometry(false);
}
// A kelp crab clinging flat to a stalk. Its own frame: x toward the nose (around the stalk), y along the stalk (the crab's width:
// it scuttles sideways, so up and down the stalk), z out from the stalk. Per vertex aL = (role, side, leg phase), aH = the hip or
// shoulder the part moves about; roles 0 shell, 1 leg, 3 claw. The leg stroke and claw lift are in the vertex shader (crabMat).
function crabGeo(pal = null) {   // pal (a region's crab, section 6): { shell, leg, claw } colours; none: the home kelp crab
  const b = new KB(9), shell = C(pal ? pal.shell : '#7a7030').multiplyScalar(1.4), leg = C(pal ? pal.leg : '#a08a40').multiplyScalar(1.3), claw = C(pal ? pal.claw : '#b5a050').multiplyScalar(1.3), eye = C('#14100a');
  const AL = [], AH = [];
  const T = (a, bb, c, col, role = 0, side = 0, ph = 0, hip = [0, 0, 0]) => { b.tri(a, bb, c, col); for (let k = 0; k < 3; k++) { AL.push(role, side, ph, 0); AH.push(hip[0], hip[1], hip[2]); } };
  const n0 = b.tris; b.add(blob(0, 0.08, 3), mat(0, 0, 0.017, 0, 0, 0, 0.045, 0.062, 0.027), shell);
  for (let i = n0; i < b.tris; i++) for (let k = 0; k < 3; k++) { AL.push(0, 0, 0, 0); AH.push(0, 0, 0); }
  const rib = (p, q, w, col, role, side, ph, hip) => { T([p[0] - w, p[1], p[2]], [p[0] + w, p[1], p[2]], [q[0] + w, q[1], q[2]], col, role, side, ph, hip); T([p[0] - w, p[1], p[2]], [q[0] + w, q[1], q[2]], [q[0] - w, q[1], q[2]], col, role, side, ph, hip); };
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {   // four legs a side, each hip -> knee (up off the stalk) -> foot (gripping it)
    const x = 0.026 - i * 0.017, hip = [x, s * 0.048, 0.006], knee = [x + 0.005, s * 0.098, 0.024], foot = [x - 0.006, s * 0.138, -0.01], ph = (i % 2) * Math.PI + (s > 0 ? Math.PI / 2 : 0);
    rib(hip, knee, 0.0034, leg, 1, s, ph, hip); rib(knee, foot, 0.0028, leg, 1, s, ph, hip);
  }
  for (const s of [-1, 1]) {   // claws: an arm forward and a pincer at its end
    const sh = [0.036, s * 0.026, 0.014], el = [0.07, s * 0.034, 0.022];
    T([sh[0], sh[1] - 0.005, sh[2]], [sh[0], sh[1] + 0.005, sh[2]], el, claw, 3, s, 0, sh);
    T([el[0], el[1] - 0.007, el[2]], [el[0], el[1] + 0.007, el[2]], [el[0] + 0.03, el[1] + s * 0.004, el[2] + 0.004], claw, 3, s, 0, sh);
    T([el[0] - 0.004, el[1] - 0.005, el[2]], [el[0] + 0.026, el[1] - s * 0.012, el[2] + 0.002], [el[0] + 0.004, el[1] + 0.005, el[2]], claw, 3, s, 0, sh);
    T([0.04, s * 0.017, 0.03], [0.047, s * 0.017, 0.03], [0.044, s * 0.017, 0.037], eye);   // eye
  }
  const g = b.geometry(false);
  g.setAttribute('aL', new THREE.BufferAttribute(new Float32Array(AL), 4)); g.setAttribute('aH', new THREE.BufferAttribute(new Float32Array(AH), 3));
  return g;
}
function otterGeo() {   // a sea otter floating on its back, nose toward +z, belly up (+y)
  const b = new KB(31), fur = C('#5a3e2a').multiplyScalar(1.35), pale = C('#c8b08a').multiplyScalar(1.3), dark = C('#2a1e16');
  const body = tube([P3(0, 0, -0.55), P3(0, 0.03, -0.25), P3(0, 0.05, 0.1), P3(0, 0.04, 0.35)], [0.07, 0.17, 0.19, 0.12], 7);
  b.add(body, null, (v) => (v.y > 0.1 ? fur.clone().lerp(pale, 0.25) : fur));
  b.add(blob(1, 0.04, 2), mat(0, 0.06, 0.5, 0, 0, 0, 0.12, 0.1, 0.13), pale);   // head with its pale face
  for (const s of [-1, 1]) b.add(new THREE.IcosahedronGeometry(1, 0), mat(s * 0.05, 0.13, 0.58, 0, 0, 0, 0.015), dark);
  b.add(new THREE.IcosahedronGeometry(1, 0), mat(0, 0.1, 0.63, 0, 0, 0, 0.02), dark);
  for (const s of [-1, 1]) b.add(blob(0, 0.05, 4), mat(s * 0.07, 0.2, 0.2, 0, 0, 0, 0.05, 0.04, 0.06), fur);   // forepaws on the chest
  b.add(blob(0, 0.05, 6), mat(0, 0.24, 0.2, 0, 0, 0, 0.06, 0.03, 0.05), C('#e0d0c0').multiplyScalar(1.2));   // a shell held on the chest
  for (const s of [-1, 1]) b.tri([s * 0.05, 0.05, -0.5], [s * 0.2, 0.1, -0.72], [s * 0.04, 0.06, -0.66], fur);   // hind flippers up
  b.quad([-0.06, 0, -0.55], [-0.04, -0.01, -0.95], [0.04, -0.01, -0.95], [0.06, 0, -0.55], fur);   // flat tail
  return b.geometry(false);
}
function bassGeo() {   // a giant sea bass, 2.2 m, nose toward +z: dark grey with black blotches
  const b = new KB(51), grey = C('#4a4e50').multiplyScalar(1.25), blot = C('#202426'), fin = C('#3a3e40').multiplyScalar(1.2);
  const body = tube([P3(0, 0, -1.0), P3(0, 0.02, -0.7), P3(0, 0.03, -0.1), P3(0, 0.02, 0.5), P3(0, -0.02, 0.95), P3(0, -0.03, 1.1)],
    [{ x: 0.05, y: 0.1 }, { x: 0.13, y: 0.28 }, { x: 0.27, y: 0.48 }, { x: 0.26, y: 0.44 }, { x: 0.14, y: 0.26 }, { x: 0.03, y: 0.05 }], 8);
  b.add(body, null, (v) => (N(v.x * 6 + 3, v.z * 5 + v.y * 4) > 0.35 ? blot : grey));
  b.quad([0, 0.05, -0.95], [0, 0.55, -1.35], [0, 0.0, -1.15], [0, -0.5, -1.35], fin);   // tail
  b.tri([0, 0.42, 0.3], [0, 0.7, -0.15], [0, 0.4, -0.55], fin);   // dorsal
  b.tri([0, -0.38, -0.1], [0, -0.58, -0.4], [0, -0.32, -0.55], fin);
  for (const s of [-1, 1]) b.tri([s * 0.24, -0.1, 0.4], [s * 0.45, -0.25, 0.1], [s * 0.24, -0.16, 0.15], fin);
  return b.geometry(false);
}

// Props for the hidden things (local frame: y up from the sand, +z forward). Each returns a geometry.
const WOOD = C('#8a6a44').multiplyScalar(1.3), WOOD_D = C('#5e4630').multiplyScalar(1.3), ROPE = C('#c8b890').multiplyScalar(1.2);
const GROW = C('#8a9a5a').multiplyScalar(1.2);
function potGeo(seed) {   // a lobster pot: slatted wooden cage with a broken float line
  const b = new KB(seed), r = b.rng, box = new THREE.BoxGeometry(1, 1, 1);
  const W = 0.9, H = 0.5, D = 0.6;
  for (let i = 0; i <= 5; i++) {   // slats over the top and sides
    const z = -D / 2 + i * D / 5;
    b.add(box, mat(0, H, z, 0, 0, 0, W, 0.03, 0.05), r() < 0.3 ? GROW : WOOD);
    for (const s of [-1, 1]) b.add(box, mat(s * W / 2, H / 2, z, 0, 0, 0, 0.03, H, 0.05), WOOD);
  }
  b.add(box, mat(0, 0.02, 0, 0, 0, 0, W, 0.04, D), WOOD_D);
  for (const s of [-1, 1]) b.add(box, mat(0, H / 2, s * D / 2, 0, 0, 0, W, H, 0.03), s > 0 ? WOOD_D : WOOD);
  // the line, broken off a few metres up
  const pts = [P3(0.3, H, 0), P3(0.5, H + 1.2, 0.2), P3(0.4, H + 2.6, 0.5), P3(0.6, H + 3.4, 0.4)];
  b.add(tube(pts, [0.015, 0.015, 0.015, 0.012], 3), null, ROPE);
  return b.geometry(false);
}
function lobsterGeo() {   // an American lobster inside the pot (the cold-water lobster; the spiny lobster is the warm one): dark green-brown, a big crusher claw and a smaller cutter
  const b = new KB(61), shell = C('#4a5638').multiplyScalar(1.35), dark = C('#2e3624').multiplyScalar(1.3), claw = C('#56603e').multiplyScalar(1.35), tip = C('#a8563a').multiplyScalar(1.2);
  b.add(tube([P3(0, 0.1, -0.22), P3(0, 0.11, -0.05), P3(0, 0.12, 0.12)], [0.04, 0.065, 0.06], 6), null, shell);
  for (const s of [-1, 1]) {
    b.add(tube([P3(s * 0.02, 0.14, 0.13), P3(s * 0.08, 0.17, 0.26), P3(s * 0.16, 0.15, 0.34)], [0.007, 0.006, 0.004], 3), null, tip);   // antennae (shorter than a spiny lobster's)
    b.add(tube([P3(s * 0.04, 0.11, 0.1), P3(s * 0.1, 0.12, 0.17), P3(s * 0.12, 0.12, 0.24)], [0.014, 0.016, 0.016], 4), null, dark);   // arm
    const big = s > 0 ? 1.25 : 1;   // one crusher claw, one slimmer cutter
    b.add(tube([P3(s * 0.12, 0.12, 0.24), P3(s * 0.14, 0.12, 0.31), P3(s * 0.15, 0.12, 0.38)], [0.028 * big, 0.034 * big, 0.012], 5), null, claw);
    for (let i = 0; i < 4; i++) b.tri([s * 0.04, 0.09, 0.05 - i * 0.05], [s * 0.14, 0.03, 0.07 - i * 0.06], [s * 0.04, 0.08, 0.02 - i * 0.05], dark);
  }
  b.tri([0, 0.1, -0.22], [-0.08, 0.08, -0.3], [0.08, 0.08, -0.3], shell);
  return b.geometry(false);
}
function knifeGeo() {
  const b = new KB(71), steel = C('#c8d0d4').multiplyScalar(1.3), grip = C('#2a3a3a').multiplyScalar(1.3), box = new THREE.BoxGeometry(1, 1, 1);
  b.add(box, mat(0, 0.015, 0.1, 0, 0, 0, 0.035, 0.008, 0.18), steel);
  b.tri([-0.0175, 0.02, 0.19], [0.0175, 0.02, 0.19], [0, 0.02, 0.24], steel);
  b.add(box, mat(0, 0.02, -0.05, 0, 0, 0, 0.03, 0.025, 0.12), grip);
  b.add(box, mat(0, 0.02, 0.01, 0, 0, 0, 0.07, 0.02, 0.012), steel);
  return b.geometry(false);
}
function shellsGeo() {   // the otter's stash: abalone shells (pearly inside) and urchin tests in a pile against a rock
  const b = new KB(81), r = b.rng, out = C('#8a6a5a').multiplyScalar(1.3), pearl = [C('#a8d8d0'), C('#d0b8e0'), C('#b0e0b0'), C('#e8d8b8')].map((c) => c.multiplyScalar(1.3));
  for (let i = 0; i < 11; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.35, x = Math.sin(a) * d, z = Math.cos(a) * d, s = 0.06 + r() * 0.05;
    b.add(blob(0, 0.1, i), mat(x, 0.02 + r() * 0.05, z, (r() - 0.5) * 0.8, r() * TAU, (r() - 0.5) * 0.8, s * 1.3, s * 0.35, s), (v) => (v.y > 0 ? pearl[i % 4] : out));
  }
  for (let i = 0; i < 4; i++) b.add(new THREE.IcosahedronGeometry(0.04, 0), mat((r() - 0.5) * 0.6, 0.03, (r() - 0.5) * 0.6), C('#c890a0').multiplyScalar(1.2));
  return b.geometry(false);
}
function rowboatGeo() {   // a small sunken rowboat, 3.6 m, lying on its side in the sand with an oar and a tin box under a thwart
  const b = new KB(91), r = b.rng, box = new THREE.BoxGeometry(1, 1, 1), paint = C('#3a6a7a').multiplyScalar(1.3), inside = C('#a07a50').multiplyScalar(1.3);
  const L = 3.6, Bw = 1.3, D = 0.55, NZ = 12, NY = 4;
  const hw = (zn, yn) => Bw / 2 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(zn), zn > 0 ? 2 : 4)), 0.5) * Math.pow(yn, 0.45);
  for (const side of [-1, 1]) for (let i = 0; i < NZ; i++) for (let j = 0; j < NY; j++) {
    const za = -1 + 2 * i / NZ, zb = -1 + 2 * (i + 1) / NZ, ya = j / NY, yb = (j + 1) / NY;
    if (side > 0 && i > 5 && i < 9 && j >= 1 && j <= 2) continue;   // a stove-in plank
    const P = (zn, yn) => [side * hw(zn, yn), yn * D, zn * L / 2];
    const col = (r() < 0.2 ? GROW : j === NY - 1 ? inside : paint);
    if (side > 0) b.quad(P(za, ya), P(zb, ya), P(zb, yb), P(za, yb), col); else b.quad(P(za, ya), P(za, yb), P(zb, yb), P(zb, ya), col);
  }
  for (const zz of [-0.9, 0.2, 0.9]) b.add(box, mat(0, D * 0.8, zz, 0, 0, 0, hw(zz / (L / 2), 0.8) * 2, 0.04, 0.2), inside);   // thwarts
  b.add(box, mat(0, D * 0.06, 0, 0, 0, 0, 0.12, 0.08, L * 0.95), WOOD_D);   // keel
  b.add(tube([P3(0.9, 0.05, -1.4), P3(1.2, 0.06, 0.6), P3(1.35, 0.06, 1.2)], [0.025, 0.025, 0.02], 4), null, WOOD);   // an oar on the sand
  b.add(box, mat(1.38, 0.06, 1.4, 0, 0.2, 0, 0.14, 0.02, 0.4), WOOD);
  return b.geometry(false);
}
function tinGeo() {
  const b = new KB(95), tin = C('#9a5a3a').multiplyScalar(1.3), lid = C('#c08a40').multiplyScalar(1.3), box = new THREE.BoxGeometry(1, 1, 1);
  b.add(box, mat(0, 0.07, 0, 0, 0, 0, 0.3, 0.14, 0.2), tin); b.add(box, mat(0, 0.15, 0, 0, 0, 0, 0.31, 0.02, 0.21), lid);
  return b.geometry(false);
}

// =====================================================================================================
// 3. Cell streaming: cells within `radius` of the focus are built a few per frame under a time budget; far cells dropped
// =====================================================================================================
class Cells {
  constructor(size, radius, build, salt) { Object.assign(this, { size, radius, build, salt }); this.cells = new Map(); this.version = 0; this.more = false; this.lx = 1e9; this.lz = 1e9; this.pend = []; this.maxMs = 0; }
  update(fx, fz, budgetMs, active) {   // budgetMs: ms, or a function asked once, only when a cell is waiting (lod.js ledger)
    const S = this.size, R = this.radius;
    let t0 = performance.now();
    if (active === this.lastActive && !this.more && Math.abs(fx - this.lx) < 4 && Math.abs(fz - this.lz) < 4) return false;
    this.lastActive = active; this.lx = fx; this.lz = fz; this.more = false;
    let changed = false;
    const drop = (R + S * 1.5) ** 2;
    for (const c of this.cells.values()) { const dx = c.cx - fx, dz = c.cz - fz; if (!active || dx * dx + dz * dz > drop) { this.cells.delete(c.key); changed = true; } }
    if (active) {
      const i0 = Math.floor((fx - R) / S), i1 = Math.floor((fx + R) / S), j0 = Math.floor((fz - R) / S), j1 = Math.floor((fz + R) / S), P = this.pend, O = this.order || (this.order = []);
      P.length = 0; O.length = 0;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const cx = (i + 0.5) * S, cz = (j + 0.5) * S, dx = cx - fx, dz = cz - fz, d2 = dx * dx + dz * dz;
        if (d2 > R * R || this.cells.has(i * 100003 + j)) continue;
        O.push(P.length); P.push(d2, i, j);
      }
      O.sort(this.byD || (this.byD = (a, b) => this.pend[a] - this.pend[b]));   // nearest first
      if (O.length && typeof budgetMs === 'function') { budgetMs = budgetMs(); t0 = performance.now(); }
      for (const k of O) {
        if (performance.now() - t0 > budgetMs) { this.more = true; break; }
        const i = P[k + 1], j = P[k + 2], cx = (i + 0.5) * S, cz = (j + 0.5) * S, tb = performance.now();
        const data = this.build(i, j, cx, cz, mulberry(cellSeed(i, j, this.salt)));
        const ms = performance.now() - tb; this.maxMs = Math.max(this.maxMs, ms); this.n = (this.n || 0) + 1; (this.ms || (this.ms = new Float32Array(256)))[this.n & 255] = ms;
        this.cells.set(i * 100003 + j, { key: i * 100003 + j, cx, cz, data });
        changed = true;
      }
    }
    if (changed) this.version++;
    return changed;
  }
}
// Records are baked straight into instance matrices: [m(16)] and colours [rgb] per item.
function writeInst(a, o, x, y, z, yaw, sx, sy, sz) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  a[o] = c * sx; a[o + 1] = 0; a[o + 2] = -s * sx; a[o + 3] = 0;
  a[o + 4] = 0; a[o + 5] = sy; a[o + 6] = 0; a[o + 7] = 0;
  a[o + 8] = s * sz; a[o + 9] = 0; a[o + 10] = c * sz; a[o + 11] = 0;
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}
class List {   // a growable baked list
  constructor() { this.m = []; this.c = []; this.n = 0; }
  push(x, y, z, yaw, sx, sy, sz, col) { const o = this.m.length; this.m.length += 16; writeInst(this.m, o, x, y, z, yaw, sx, sy, sz); this.c.push(col ? col.r : 1, col ? col.g : 1, col ? col.b : 1); this.n++; }
  bake() { this.m = Float32Array.from(this.m); this.c = Float32Array.from(this.c); return this; }
}
function makeInstanced(geo, material, cap, name, colors = false) {
  const im = new THREE.InstancedMesh(geo, material, cap);
  im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; im.name = name; im.visible = false;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (colors) { im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); im.instanceColor.setUsage(THREE.DynamicDrawUsage); }
  im.userData.tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
  return im;
}
const HALF_DIAG = KELP.cell * 0.7072;
/** Fill an InstancedMesh from the cells' baked lists `key`, taking items at a distance in (r0, r1] from (fx, fz). */
function fillRing(im, cells, key, fx, fz, r0, r1) {
  const a = im.instanceMatrix.array, cap = im.instanceMatrix.count, col = im.instanceColor ? im.instanceColor.array : null;
  if (r1 < 0) { im.count = 0; im.visible = false; return 0; }
  const r0s = r0 < 0 ? -1 : r0 * r0, r1s = r1 * r1;
  let n = 0;
  for (const c of cells.values()) {
    const L = c.data && c.data[key]; if (!L || !L.n) continue;
    const cd = Math.hypot(c.cx - fx, c.cz - fz);
    if (cd - HALF_DIAG > r1 || cd + HALF_DIAG <= r0) continue;
    const M = L.m, Cc = L.c, whole = cd + HALF_DIAG <= r1 && cd - HALF_DIAG > r0;
    for (let i = 0; i < L.n && n < cap; i++) {
      const o = i * 16;
      if (!whole) { const dx = M[o + 12] - fx, dz = M[o + 14] - fz, d2 = dx * dx + dz * dz; if (d2 <= r0s || d2 > r1s) continue; }
      const d = n * 16; for (let q = 0; q < 16; q++) a[d + q] = M[o + q];
      if (col) { col[n * 3] = Cc[i * 3]; col[n * 3 + 1] = Cc[i * 3 + 1]; col[n * 3 + 2] = Cc[i * 3 + 2]; }
      n++;
    }
  }
  im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; if (col) im.instanceColor.needsUpdate = true;
  return n;
}

// =====================================================================================================
// 4. Loot found in the kelp (prices: catch.js LOOT_PRICES)
// =====================================================================================================
export const KELP_LOOT = {
  lobster:   { name: 'American lobster', weight: 1.3, length: 0.4 },   // the cold-water lobster (saves from before Phase 9 keep 'Spiny lobster' as the item's name)
  diveknife: { name: 'Old dive knife', weight: 0.4, length: 0.3 },
  abalone:   { name: 'Abalone shells', weight: 0.6, length: 0.15 },
  spyglass:  { name: 'Brass spyglass', weight: 0.7, length: 0.35 },
};

// =====================================================================================================
// 5. createKelpForest
// =====================================================================================================
export function createKelpForest({ scene, world, ocean = null, camera = null, player = null, boat = null, state = null, zones = null, dive = null, discoveries = null, net = null } = {}) {
  const root = new THREE.Group(); root.name = 'tw-kelp'; scene.add(root);
  const ground = (x, z) => { const g = world && world.groundAt ? world.groundAt(x, z) : -40; return Number.isFinite(g) ? g : -40; };
  const field = makeKelpField(ground);
  const { density, clearings } = field;
  const stats = { cells: 0, plants: { near: 0, mid: 0, far: 0 }, cellMaxMs: 0, propMs: 0, cpuMs: 0, cpuAvg: 0, tris: 0, drawCalls: 0, slow: 0, boatSlow: 0, density: 0, cover: 0 };
  const focus = { x: 0, y: 0, z: 0 };
  const _o = { x: 0, z: 0 }, _o2 = { x: 0, z: 0 }, _v = new THREE.Vector3(), _c = new THREE.Color(), _wm = new THREE.Color();   // _wm: a region forest's water multiplier this frame

  // the old kelp in zones.js steps aside (this module draws the forest now)
  if (zones && zones.disableKelp) zones.disableKelp();
  // kelp sites for other modules (encounters' turtle leads you to a kelp grove)
  for (const c of clearings) if (!SITES.kelp.some((s) => s.id === 'kelp-' + c.id)) SITES.kelp.push({ x: c.x, z: c.z, r: c.r, id: 'kelp-' + c.id });

  // ---------- shared uniforms and materials ----------
  const U = {
    push: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    boat: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },   // bow, stern, the end of the lane (x, z); the last one: half her breadth (0: no boat in the kelp), how deep she reaches
    ride: { value: 0 },   // 1: the tops float and ride the waves (home's tall kelp), 0: a forest that ends under the surface
    surge: { value: new THREE.Vector4(0.6, 0.25, 0.55, 1) },
  };
  const pushes = U.push.value;
  const mKelp = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'kelpforest-kelp', onShader: (sh) => {
    sh.uniforms.uKPush = U.push; sh.uniforms.uKBoat = U.boat; sh.uniforms.uKRide = U.ride; sh.uniforms.uKSurge = U.surge; sh.uniforms.uKUw = SHARED.uw; sh.uniforms.uKSun = SHARED.sunDir; sh.uniforms.uTwSea = SEA.u; sh.uniforms.uKRun = { value: RUN };
    const W = ocean && ocean.uniforms && ocean.uniforms.uWaveA ? ocean.uniforms : null;   // the sea's waves, as surf.js takes them
    if (W) for (const k of ['uWaveA', 'uWaveB', 'uWavePh', 'uWaveN', 'uT', 'uFocus', 'uFldA', 'uFldB', 'uFldC', 'uFldR', 'uFldS', 'uTwFlow', 'uFldLee']) sh.uniforms[k] = W[k];
    const NWK = W ? W.uWaveA.value.length : 0, sea = W ? `${WAVEFIELD_GLSL}\n#define KELP_WAVES ${NWK}\nuniform vec4 uWaveA[${NWK}]; uniform vec2 uWaveB[${NWK}]; uniform float uWavePh[${NWK}]; uniform int uWaveN; uniform float uT; uniform vec3 uFocus;\n` : 'uniform float uTwSea;\n';
    // (seen from above water the gold is held down to brown and olive, awash or dry alike, and a low sun's orange partly taken back out, or the blades burn neon: the reefs do the same in ocean.js)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + sea + 'uniform float uTime, uKRide; uniform vec2 uKRun;\nuniform vec4 uKPush[4];\nuniform vec4 uKBoat[3];\nuniform vec4 uKSurge;\nuniform vec4 uKUw; uniform vec3 uKSun;\nattribute float aFlex; attribute vec3 aAxis;\nattribute vec2 aLeaf; varying vec3 vLeaf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeaf = vec3(aLeaf, color.r * 57.0 + color.g * 91.0 + (aLeaf.y > 9.0 ? fract(instanceMatrix[3].x * 0.37) * 50.0 : 0.0));\nif (aLeaf.y > 9.0 && uKUw.x * uKRide > 0.5) vColor.rgb *= mix(vec3(1.0), vec3(0.40, 0.42, 0.34), smoothstep(0.82, 0.985, position.y));   // (the canopy from below: dark against the light in its gaps; what hangs from it comes out of its shade)\nif (uKUw.x < 0.5) vColor.rgb *= mix(vec3(0.20, 0.66, 2.6), vec3(0.50, 0.64, 1.6), smoothstep(0.40, 0.72, uKSun.y));\n' + KELP_VERT)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nif (aLeaf.y < -6.0) vTwNormal = normalize(vec3(vTwNormal.x, min(vTwNormal.y, 0.0) - 0.35, vTwNormal.z));');   // (the dancing light ran along the thin stems as white glitter: it plays on the blades only)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLeaf;').replace('#include <color_fragment>', '#include <color_fragment>\n' + LEAF_FRAG);
  } });
  const mSolid = makeToonMaterial({ vertexColors: true, key: 'kelpforest-solid' });
  const mProp = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'kelpforest-prop' });
  // kelp crabs: the leg stroke (each foot reaches along the stalk, lifts, then pulls) and the claw lift are in the vertex shader;
  // per crab iCr = (stroke phase, stroke size, claw lift). The crabs are their own draw call already, so this costs nothing extra.
  const mCrab = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'kelpforest-crab', onShader: (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aL; attribute vec3 aH; attribute vec4 iCr;
vec2 crRot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
void crabAnim(inout vec3 p, inout vec3 n) {
  int role = int(aL.x + 0.5); float amp = iCr.y;
  if (role == 1) {
    vec3 q = p - aH; float ph = iCr.x + aL.z, f = clamp(abs(q.y) / 0.09, 0.0, 1.0); f *= f;
    q.y += sin(ph) * amp * 0.04 * f; q.z += max(0.0, -cos(ph)) * amp * 0.03 * f; q.x += cos(ph) * amp * 0.004 * f;
    p = aH + q;
  } else if (role == 3) {
    vec3 q = p - aH; float a = iCr.z * 0.8; q.xz = crRot(q.xz, a); n.xz = crRot(n.xz, a); p = aH + q;
  } else p.z += sin(iCr.x * 2.0) * amp * 0.003;
}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 crP = position; crabAnim(crP, objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = crP;');
  } });
  // swimmers: the body bends side to side, more toward the tail (object z < 0)
  const swimMat = (key, freq, amp) => {
    const u = { value: 0 };
    const m = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key, onShader: (sh) => {
      sh.uniforms.uKSwim = u;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uKSwim;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float kTail = smoothstep(0.4, -1.3, position.z);
          #ifdef USE_INSTANCING
            float kPh0 = instanceMatrix[3].x * 0.7;
          #else
            float kPh0 = 0.0;
          #endif
          transformed.x += sin(uKSwim * ${freq.toFixed(2)} + kPh0 - position.z * 2.2) * ${amp.toFixed(3)} * (0.25 + kTail);`);
    } });
    m.userData.phase = u;
    return m;
  };
  // sea otters float on their backs: the hind flippers paddle (alternating, up and down), the flat tail sways and the body
  // heaves a little with the swell; every otter has its own phase from where it floats
  const otterPhase = { value: 0 };
  const mOtter = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'kelpforest-otter', onShader: (sh) => {
    sh.uniforms.uKOtter = otterPhase;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uKOtter;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float oPh = uKOtter * 2.2 + instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.3;
        #else
          float oPh = uKOtter * 2.2;
        #endif
        float oHind = smoothstep(-0.45, -0.7, position.z) * smoothstep(0.02, 0.06, abs(position.x));
        transformed.y += sin(oPh + sign(position.x) * 1.4) * 0.05 * oHind + sin(oPh * 0.27 + position.z * 3.0) * 0.012;
        transformed.x += sin(oPh * 0.8 - position.z * 3.5) * 0.035 * smoothstep(-0.3, -0.95, position.z);`);
  } });
  mOtter.userData.phase = otterPhase;
  const mBass = swimMat('kelpforest-bass', 3.2, 0.06);

  // ---------- plants, rocks, urchins (streamed cells) ----------
  const geoNear = kelpGeo(1101, 0), geoMid = kelpGeo(1102, 1), geoFar = kelpGeo(1103, 2), geoMat = matGeo(1104);
  const LINES = geoNear.lines;   // stipe centre lines of the near plant (for the crabs)
  const kNear = makeInstanced(geoNear.geo, mKelp, 700, 'kelp-near', true), kMid = makeInstanced(geoMid.geo, mKelp, 3200, 'kelp-mid', true), kFar = makeInstanced(geoFar.geo, mKelp, 9000, 'kelp-far', true), kMat = makeInstanced(geoMat, mKelp, 9000, 'kelp-mat', true);
  const rocksIM = makeInstanced(rockGeo(17), mSolid, 900, 'kelp-rocks', true), urchIM = makeInstanced(urchinGeo(), mProp, 900, 'kelp-urchins');
  root.add(kNear, kMid, kFar, kMat, rocksIM, urchIM);
  const PLANT_COL = [C('#ffffff'), C('#f0e0c0'), C('#e0f0c8'), C('#fff0d8')];
  const ROCK_R = 130, URCH_R = 34;
  const cells = new Cells(KELP.cell, KELP.far, (i, j, cx, cz, r) => {
    if (Math.hypot(cx - KZ.x, cz - KZ.z) - KZ.r > 40) return null;
    const plants = new List(), mats = new List(), rm = mulberry(cellSeed(i, j, 47)), pl = [], rocks = new List(), urch = new List(), cols = [];
    const S = KELP.slot, n = KELP.cell / S;
    for (let gx = 0; gx < n; gx++) for (let gz = 0; gz < n; gz++) {
      const x = cx - KELP.cell / 2 + (gx + 0.15 + r() * 0.7) * S, z = cz - KELP.cell / 2 + (gz + 0.15 + r() * 0.7) * S, g = ground(x, z);
      const d = density(x, z, g), roll = r();
      if (roll > d * 1.05) continue;
      const top = -0.15 - r() * 0.3, yaw = r() * TAU, s = 0.85 + r() * 0.45;
      plants.push(x, g - 0.05, z, yaw, s, top - g + 0.05, s, _c.copy(PLANT_COL[(r() * 4) | 0]).multiplyScalar(0.92 + r() * 0.16));
      pl.push(x, g, z, yaw, s, top - g + 0.05);
      // its canopy: gathered in rafts with lanes of open water between, all streaming much the same way
      const raft = sm(0.36, 0.60, 0.5 + 0.42 * N(x * 0.042 + 11, z * 0.042 - 7) + 0.16 * N(x * 0.13 - 5, z * 0.13)), m = 0.6 + 0.75 * raft + 0.25 * rm();
      if (raft > 0.04) mats.push(x, g - 0.05, z, 0.8 + 1.4 * N(x * 0.005, z * 0.005) + (rm() - 0.5) * 0.6, m, top - g + 0.05, m, _c.copy(PLANT_COL[(rm() * 4) | 0]).multiplyScalar(0.74 + 0.22 * raft + 0.16 * rm()));
    }
    const nr = 3 + ((r() * 4) | 0);
    for (let k = 0; k < nr; k++) {
      const x = cx + (r() - 0.5) * KELP.cell, z = cz + (r() - 0.5) * KELP.cell, g = ground(x, z);
      if (g > -3 || g < -40 || field.zoneK(x, z) < 0.3) continue;
      const s = 0.6 + Math.pow(r(), 2) * 2.6, h = 0.5 + r() * 0.5;
      rocks.push(x, g - 0.15 * s, z, r() * TAU, s, s * h, s, _c.set('#9a948a').multiplyScalar(0.8 + r() * 0.3).lerp(C('#c08a90'), r() * 0.25));
      if (s > 1.3) cols.push(x, g + 0.1 * s, z, s * 0.85);
      const nu = (r() * 6 * s) | 0;
      for (let u = 0; u < nu; u++) { const a = r() * TAU, d = s * (0.4 + r() * 0.6); urch.push(x + Math.sin(a) * d, ground(x + Math.sin(a) * d, z + Math.cos(a) * d) + 0.02, z + Math.cos(a) * d, r() * TAU, 0.8 + r() * 0.6, 0.8 + r() * 0.6, 0.8 + r() * 0.6); }
    }
    if (!plants.n && !rocks.n) return null;
    return { plants: plants.bake(), mats: mats.bake(), pl, rocks: rocks.bake(), urch: urch.bake(), cols };
  }, 31);
  let fillVer = -1, fillX = 1e9, fillZ = 1e9, farR = KELP.far, fillFarR = 0;   // under water the far ring stops at 130 m (lost in the water past that)
  function refill(fx, fz) {
    fillVer = cells.version; fillX = fx; fillZ = fz; fillFarR = farR;
    stats.plants.near = fillRing(kNear, cells.cells, 'plants', fx, fz, -1, KELP.near);
    stats.plants.mid = fillRing(kMid, cells.cells, 'plants', fx, fz, KELP.near, KELP.mid);
    stats.plants.far = fillRing(kFar, cells.cells, 'plants', fx, fz, KELP.mid, farR < KELP.far ? farR : -1);   // (from above the canopy is all there is to see of them)
    fillRing(kMat, cells.cells, 'mats', fx, fz, -1, farR);   // (over the diver too: from below they are the roof)
    fillRing(rocksIM, cells.cells, 'rocks', fx, fz, -1, ROCK_R);
    fillRing(urchIM, cells.cells, 'urch', fx, fz, -1, URCH_R);
    stats.cells = cells.cells.size;
    pickCrabs(fx, fz);
  }

  // ---------- kelp crabs on the near stipes ----------
  // A set of crabs on the stipes of one forest (home's, or a region's: section 6): lines() the near plant's stipe centre lines,
  // cellMap() the forest's built cells, nearR how far from the focus they climb.
  function crabSet(name, geo, lines, cellMap, nearR) {
    const CRAB_N = 24, crabIM = makeInstanced(geo, mCrab, CRAB_N, name);
    const crabCr = new THREE.InstancedBufferAttribute(new Float32Array(CRAB_N * 4), 4); crabCr.setUsage(THREE.DynamicDrawUsage); crabIM.geometry.setAttribute('iCr', crabCr);
    const crabs = Array.from({ length: CRAB_N }, () => ({ on: false, x: 0, y: 0, z: 0, yaw: 0, s: 1, ht: 10, line: 0, kh: 0.3, v: 0, flee: 0, ph: 0, amp: 0, claw: 0, go: false, bt: 1, rn: 1 }));
    const crabRnd = (cr) => (cr.rn = (Math.imul(cr.rn, 1664525) + 1013904223) >>> 0) / 4294967296;
    function pickCrabs(fx, fz) {
      let n = 0;
      const LINES = lines();
      for (const c of cellMap().values()) {
        const P = c.data && c.data.pl; if (!P) continue;
        if (Math.hypot(c.cx - fx, c.cz - fz) - HALF_DIAG > nearR) continue;
        for (let o = 0; o < P.length && n < CRAB_N; o += 6) {
          const dx = P[o] - fx, dz = P[o + 2] - fz; if (dx * dx + dz * dz > nearR * nearR) continue;
          const h = (Math.imul(Math.round(P[o] * 10), 2654435761) ^ Math.round(P[o + 2] * 10)) >>> 0;
          if (h % 3) continue;
          const cr = crabs[n++];
          if (cr.on && Math.abs(cr.x - P[o]) < 0.01 && Math.abs(cr.z - P[o + 2]) < 0.01) continue;   // the same plant: keep its crab where it is
          Object.assign(cr, { on: true, x: P[o], y: P[o + 1], z: P[o + 2], yaw: P[o + 3], s: P[o + 4], ht: P[o + 5], line: h % LINES.length, kh: 0.12 + ((h >>> 8) % 100) / 100 * 0.48, v: ((h >>> 4) & 1) ? 0.004 : -0.004, flee: 0, rn: h | 1, ph: (h % 628) / 100, bt: 0.5 + (h % 300) / 100 });
        }
      }
      for (let k = n; k < CRAB_N; k++) crabs[k].on = false;
    }
    function stipeAt(line, kh, out) {   // normalised centre line point at height kh
      const L = lines()[line], top = L[L.length - 1][1], f = clamp(kh / (top > 0.8 ? top : 0.92), 0, 1) * (L.length - 1), j = Math.min(L.length - 2, Math.floor(f)), u = f - j;
      out.x = mix(L[j][0], L[j + 1][0], u); out.y = mix(L[j][1], L[j + 1][1], u); out.z = mix(L[j][2], L[j + 1][2], u);
      return out;
    }
    const _sp = { x: 0, y: 0, z: 0 };
    function updateCrabs(dt, t, px, py, pz) {
      const a = crabIM.instanceMatrix.array; let n = 0;
      for (const cr of crabs) {
        if (!cr.on) continue;
        stipeAt(cr.line, cr.kh, _sp);
        const c = Math.cos(cr.yaw), s = Math.sin(cr.yaw);
        let x = cr.x + (c * _sp.x + s * _sp.z) * cr.s, z = cr.z + (-s * _sp.x + c * _sp.z) * cr.s;
        const y = cr.y - 0.05 + _sp.y * cr.ht;
        kelpSway(cr.x, cr.z, cr.kh, cr.ht, t, U.surge.value, _o);
        kelpPush(x + _o.x, y, z + _o.z, cr.kh, pushes, _o2);
        x += _o.x + _o2.x; z += _o.z + _o2.z;
        // crawl in short sideways scuttles with pauses between (about the same distance in the end); scuttle down fast when a diver comes close
        const dd = Math.hypot(x - px, y - py, z - pz);
        if (dd < 1.6) cr.flee = 2;
        cr.flee = Math.max(0, cr.flee - dt);
        cr.bt -= dt; if (cr.bt <= 0) { cr.go = !cr.go; cr.bt = cr.go ? 0.7 + crabRnd(cr) * 1.1 : 1.5 + crabRnd(cr) * 3.5; }
        const kh0 = cr.kh;
        cr.kh = clamp(cr.kh + (cr.flee > 0 ? -0.05 : cr.go ? cr.v * 3 : 0) * dt, 0.06, 0.62);
        if (cr.kh <= 0.07 || cr.kh >= 0.61) cr.v = -cr.v;
        // the feet follow the distance covered: one half stroke per 7 cm, reversed when the crab heads up the stalk
        cr.ph = (cr.ph - (cr.kh - kh0) * cr.ht / 0.07 * Math.PI) % 6283.185;
        const moving = cr.flee > 0 || cr.go;
        cr.amp += ((cr.flee > 0 ? 1 : cr.go ? 0.55 : 0) - cr.amp) * Math.min(1, dt * 8);
        cr.claw += ((moving ? 0 : 0.7 * Math.max(0, Math.sin(t * 0.8 + cr.line * 1.7)) ** 2) - cr.claw) * Math.min(1, dt * 5);   // in the pauses it raises a claw now and then
        // the crab clings flat to the outside of the stalk (its frame: x around the stalk, y along it, z out; it scuttles along y)
        const o = n * 16, ox = Math.sin(cr.yaw), oz = Math.cos(cr.yaw), k = 0.9;
        a[o] = oz * k; a[o + 1] = 0; a[o + 2] = -ox * k; a[o + 3] = 0;
        a[o + 4] = 0; a[o + 5] = k; a[o + 6] = 0; a[o + 7] = 0;
        a[o + 8] = ox * k; a[o + 9] = 0; a[o + 10] = oz * k; a[o + 11] = 0;
        a[o + 12] = x + ox * 0.03; a[o + 13] = y; a[o + 14] = z + oz * 0.03; a[o + 15] = 1;
        const cc = crabCr.array, q = n * 4; cc[q] = cr.ph; cc[q + 1] = cr.amp; cc[q + 2] = cr.claw;
        n++;
      }
      crabIM.count = n; crabIM.visible = n > 0; if (n) { crabIM.instanceMatrix.needsUpdate = true; crabCr.needsUpdate = true; }
    }
    return { im: crabIM, crabs, pick: pickCrabs, update: updateCrabs };
  }
  const homeCrabs = crabSet('kelp-crabs', crabGeo(), () => LINES, () => cells.cells, KELP.near);
  const crabIM = homeCrabs.im, crabs = homeCrabs.crabs, pickCrabs = homeCrabs.pick, updateCrabs = homeCrabs.update;
  root.add(crabIM);

  // ---------- sunbeams at the canopy gaps ----------
  const SH_N = 28, SH_GRID = 6;
  // The sunbeams of one forest (home's, or a region's: section 6), placed at its gaps and clearings.
  function makeShafts(parent, density, clearK, ground) {
    const ray = new Float32Array(SH_N * 4 * 4), uv = [], idx = [], pos = new Float32Array(SH_N * 4 * 3);
    for (let k = 0; k < SH_N; k++) { for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) uv.push(u, v); const b = k * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const geo = new THREE.BufferGeometry();
    const aRay = new THREE.BufferAttribute(ray, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aRay', aRay); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const u = { uTime: SHARED.time, uAxis: { value: new THREE.Vector3(0, -1, 0) }, uInt: { value: 0 }, uLen: { value: 16 }, uCol: { value: C('#e8f0b0') }, uUw: SHARED.uw };
    const m = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: /* glsl */`attribute vec4 aRay; uniform float uTime, uLen; uniform vec3 uAxis; uniform vec4 uUw; varying vec2 vUv; varying float vF;
        void main() {
          vec3 top = vec3(aRay.x, -0.2, aRay.y);
          vec3 mid = top + uAxis * uLen * 0.5;
          vec3 side = normalize(cross(uAxis, cameraPosition - mid));
          float w = abs(aRay.z) * (1.0 + uv.y * 0.5);
          vec3 p = top + uAxis * uv.y * uLen * (aRay.z < 0.0 ? 1.15 : 1.0) + side * (uv.x - 0.5) * w;
          float near = length(cross(cameraPosition - top, uAxis));
          float flick = 0.55 + 0.45 * sin(uTime * 0.5 + aRay.x * 0.7 + aRay.y * 0.3) * sin(uTime * 0.17 + aRay.y);
          vF = aRay.w * flick * smoothstep(0.8, 3.0, near) * exp(-length(p - cameraPosition) * uUw.y * 0.7);
          vUv = uv;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */`uniform float uInt; uniform vec3 uCol; varying vec2 vUv; varying float vF;
        void main() { float a = sin(3.14159 * vUv.x); a = a * a * (0.65 + 0.35 * smoothstep(0.2, 0.8, sin(vUv.x * 7.0) * 0.5 + 0.5));
          a *= pow(max(1.0 - vUv.y, 0.0), 1.3) * smoothstep(0.0, 0.05, vUv.y);
          gl_FragColor = vec4(uCol * a * vF * uInt, 1.0); }`,
    });
    const mesh = new THREE.Mesh(geo, m); mesh.name = 'kelp-sunbeams'; mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.visible = false;
    parent.add(mesh);
    const cand = [];   // reused: [score, x, z, w, k] per candidate
    let lx = 1e9, lz = 1e9;
    function place(fx, fz) {
      if (Math.abs(fx - lx) < 3 && Math.abs(fz - lz) < 3) return;
      lx = fx; lz = fz; cand.length = 0;
      const i0 = Math.floor(fx / SH_GRID) - 5, j0 = Math.floor(fz / SH_GRID) - 5;
      for (let i = i0; i <= i0 + 10; i++) for (let j = j0; j <= j0 + 10; j++) {
        const h = cellSeed(i, j, 77), r1 = (h & 1023) / 1023, r2 = ((h >>> 10) & 1023) / 1023, r3 = ((h >>> 20) & 1023) / 1023;
        const x = (i + r1) * SH_GRID, z = (j + r2) * SH_GRID, g = ground(x, z);
        if (g > -2) continue;
        const cov = density(x, z, g), gap = 1 - sm(0.15, 0.6, cov), clear = 1 - clearK(x, z);
        if (gap < 0.25 && clear < 0.2) continue;
        if (r3 > 0.35 + 0.65 * clear && gap < 0.9) continue;
        const d = Math.hypot(x - fx, z - fz), w = clear > 0.2 ? -(1.6 + r3 * 2.6) : 0.5 + r3 * 1.3;   // negative width: a clearing beam (wider, longer)
        cand.push((gap + clear * 2) / (1 + d * 0.08), x, z, w, (0.4 + 0.6 * gap) * (clear > 0.2 ? 1.3 : 1));
      }
      // take the best SH_N (selection)
      const P = pos, R = ray; let n = 0;
      while (n < SH_N) {
        let b = -1, bs = -1;
        for (let k = 0; k < cand.length; k += 5) if (cand[k] > bs) { bs = cand[k]; b = k; }
        if (b < 0 || bs <= 0) break;
        cand[b] = -1;
        for (let v = 0; v < 4; v++) { const o = (n * 4 + v) * 4; R[o] = cand[b + 1]; R[o + 1] = cand[b + 2]; R[o + 2] = cand[b + 3]; R[o + 3] = cand[b + 4]; }
        n++;
      }
      for (; n < SH_N; n++) for (let v = 0; v < 4; v++) { const o = (n * 4 + v) * 4; R[o + 3] = 0; }
      aRay.needsUpdate = true;
    }
    return { mesh, u, place };
  }
  const shafts = makeShafts(root, density, field.clearK, ground);

  // ---------- sea otters on the canopy ----------
  const otter = (() => {
    // the raft: a sheltered patch of thick canopy over 6 to 12 m of water, not far from the rock
    const r = mulberry(4401);
    let raft = null;
    for (let k = 0; k < 800 && !raft; k++) {
      const a = r() * TAU, d = 150 + r() * 200, x = ROCK.x + Math.sin(a) * d, z = ROCK.z + Math.cos(a) * d, g = ground(x, z);
      if (g < -13 || g > -6.5 || density(x, z, g) < 0.45) continue;
      raft = { x, z, g };
    }
    const n = raft ? 7 : 0, im = makeInstanced(otterGeo(), mOtter, Math.max(1, n), 'kelp-otters');
    root.add(im);
    const list = [];
    for (let i = 0; i < n; i++) list.push({ ox: (r() - 0.5) * 14, oz: (r() - 0.5) * 14, yaw: r() * TAU, spin: (r() - 0.5) * 0.2, ph: r() * TAU, down: 0, gone: 0 });
    return { raft, im, list };
  })();
  function updateOtters(dt, t, fx, fz) {
    const O = otter; if (!O.raft) return;
    const d = Math.hypot(O.raft.x - fx, O.raft.z - fz);
    if (d > 320) { O.im.visible = false; return; }
    const a = O.im.instanceMatrix.array, pp = player ? player.position : null, bp = boat ? boat.position : null, bsp = boat ? Math.abs(boat.speed || 0) : 0;
    let n = 0;
    for (const o of O.list) {
      const x = O.raft.x + o.ox + Math.sin(t * 0.05 + o.ph) * 2, z = O.raft.z + o.oz + Math.cos(t * 0.04 + o.ph) * 2;
      o.yaw += o.spin * dt;
      // a diver or swimmer within 9 m, or the boat coming in fast within 25 m: they roll over and dive
      const scare = (pp && player.mode !== 'helm' && player.mode !== 'walk' && Math.hypot(pp.x - x, pp.z - z) < 9) || (bp && bsp > 1.5 && Math.hypot(bp.x - x, bp.z - z) < 25);
      if (scare && o.gone <= 0 && o.down === 0) o.down = 0.001;
      if (o.down > 0) { o.down += dt; if (o.down > 1.4) { o.down = 0; o.gone = 18 + Math.random() * 14; } }
      if (o.gone > 0) { o.gone -= dt; if (o.gone > 0) continue; }
      const h = ocean && ocean.heightAt ? ocean.heightAt(x, z, t) : 0, dn = o.down > 0 ? o.down / 1.4 : 0;
      const roll = dn * Math.PI, y = h - 0.06 - dn * dn * 2.5;
      // otter frame: lying on its back; roll about its own long axis when diving; a slow bob
      const cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), cr = Math.cos(roll), sr = Math.sin(roll), p = Math.sin(t * 1.3 + o.ph) * 0.06;
      const o16 = n * 16, cp = Math.cos(p), spp = Math.sin(p);
      // R = Ry(yaw) * Rz(roll) * Rx(pitch)
      const r00 = cy * cr, r01 = cy * -sr * cp + sy * spp, r02 = cy * -sr * -spp + sy * cp;
      const r10 = sr, r11 = cr * cp, r12 = -cr * spp;
      const r20 = -sy * cr, r21 = -sy * -sr * cp + cy * spp, r22 = -sy * -sr * -spp + cy * cp;
      a[o16] = r00; a[o16 + 1] = r10; a[o16 + 2] = r20; a[o16 + 3] = 0;
      a[o16 + 4] = r01; a[o16 + 5] = r11; a[o16 + 6] = r21; a[o16 + 7] = 0;
      a[o16 + 8] = r02; a[o16 + 9] = r12; a[o16 + 10] = r22; a[o16 + 11] = 0;
      a[o16 + 12] = x; a[o16 + 13] = y; a[o16 + 14] = z; a[o16 + 15] = 1;
      n++;
    }
    mOtter.userData.phase.value = t;
    O.im.count = n; O.im.visible = n > 0; if (n) O.im.instanceMatrix.needsUpdate = true;
  }

  // ---------- sea lions darting through, and the giant sea bass at the edge of sight ----------
  /** One or two seals or sea lions of the real kind (fishrig.js, sealswim.js) that come by a diver in the stalks. */
  function visitors(id, name) {
    const sp = speciesById(id), im = buildSpeciesMesh(sp, 2); im.name = name; im.visible = false; im.count = 0; const top = id === 'sealion' ? 5.5 : 4.4;
    return { im, sp, call: id === 'sealion', gap: [30, 40], t: 0, next: 25, active: false, b: [newSwimmer(5, sp.length, 1.7, top, id === 'sealion'), newSwimmer(9, sp.length * 0.9, 1.7, top, id === 'sealion')], E: { hx: 0, hz: 0, hy: -4, R: 6, floor: ground, who: null, goal: null, fear: null }, G: { x: 0, y: 0, z: 0, v: 3 }, W: { x: 0, y: 0, z: 0 }, dur: 20, n: 2 };
  }
  const lions = (() => {
    const L = visitors('sealion', 'kelp-sealions'); root.add(L.im); return L;
  })();
  const bass = (() => {
    const im = makeInstanced(bassGeo(), mBass, 1, 'kelp-bass');
    root.add(im);
    return { im, t: 0, next: 40, active: false, cx: 0, cz: 0, y: 0, R: 18, ang: 0, dir: 1, speed: 0.08, flee: 0, fx: 0, fz: 0, fade: 0, dur: 30 };
  })();
  const E3 = new THREE.Euler(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0), _f = new THREE.Vector3(), _p = new THREE.Vector3();
  function poseInto(im, i, p, dir, scale = 1, bank = 0) {
    // nose along dir, level-ish, banked
    const yaw = Math.atan2(dir.x, dir.z), pitch = -Math.asin(clamp(dir.y, -0.9, 0.9));
    E.set(pitch, yaw, bank, 'YXZ'); _q.setFromEuler(E); _s.set(scale, scale, scale);
    _m.compose(p, _q, _s); _m.toArray(im.instanceMatrix.array, i * 16);
  }
  // One or two come by a diver in the stalks (home: sea lions; a region's forest: its seals, section 6): in from the side, a look and a
  // round or two, and off again. L: visitors(); go: whether they may come now.
  function stepPass(L, dt, t, go, px, py, pz, camDir) {
    if (!L.active) {
      L.next -= dt;
      if (L.next <= 0 && go) {
        L.active = true; L.t = 0; L.dur = 16 + Math.random() * 14; L.n = Math.random() < 0.6 ? 2 : 1; const side = Math.random() < 0.5 ? -1 : 1, fl = Math.hypot(camDir.x, camDir.z) || 1, ax = camDir.x / fl, az = camDir.z / fl;
        for (let k = 0; k < L.n; k++) { const b = L.b[k]; b.x = px + ax * (9 + 2 * k) - az * side * 23; b.z = pz + az * (9 + 2 * k) + ax * side * 23; b.y = clamp(py + 0.8 * k, L.E.floor(b.x, b.z) + 1.2, -1.2); b.yaw = Math.atan2(px + ax * 5 - b.x, pz + az * 5 - b.z); b.pitch = b.roll = b.yr = b.pr = 0; b.v = 3; b.air = 30 + 20 * srnd(b); b.act = 'swim'; b.at = 0; }
        L.ox = az * side; L.oz = -ax * side;   // where they leave: on across
        if (L.call && dive && dive.audio && dive.audio.call && Math.random() < 0.3) dive.audio.call();
      }
      pushes[3].w = 0;
    }
    if (L.active) {
      L.t += dt; const A = L.im.geometry.attributes, E = L.E; let gone = L.t > L.dur + 14; E.hx = px; E.hz = pz; E.hy = Math.min(py, -2); L.W.x = px; L.W.y = py; L.W.z = pz;
      for (let k = 0; k < L.n; k++) {
        const b = L.b[k], d = Math.hypot(b.x - px, b.z - pz), away = L.t > L.dur; E.who = go ? L.W : null; E.goal = null;
        if (away) { L.G.x = px + L.ox * 60; L.G.z = pz + L.oz * 60; L.G.y = b.y; E.goal = L.G; gone = gone || (k === 0 && d > 26); } else if (d > 11 && (b.act === 'swim' || b.act === 'go')) { L.G.x = px + camDir.x * 4; L.G.z = pz + camDir.z * 4; L.G.y = py; E.goal = L.G; }
        swimStep(b, dt, E); const f = E.floor(b.x, b.z) + 0.4; if (b.y < f) b.y = f;
        A.aSwim.array[k * 2] = b.ph; A.aSwim.array[k * 2 + 1] = b.amp; A.aBend.array[k] = clamp(b.yr / 2.2, -1, 1); poseSwim(b, A.aLand.array, A.aGait.array, k * 4);
        E3.set(-b.pitch, b.yaw, b.roll, 'YXZ'); _q.setFromEuler(E3); _s.setScalar(k ? 0.9 : 1); _p.set(b.x, b.y, b.z); _m.compose(_p, _q, _s); _m.toArray(L.im.instanceMatrix.array, k * 16);
        if (k === 0) pushes[3].set(b.x, b.y, b.z, 1.3);
      }
      A.aSwim.needsUpdate = A.aBend.needsUpdate = A.aLand.needsUpdate = A.aGait.needsUpdate = true; L.im.count = L.n; L.im.visible = true; L.im.instanceMatrix.needsUpdate = true;
      if (gone) { L.active = false; L.im.visible = false; L.next = L.gap[0] + Math.random() * L.gap[1]; pushes[3].w = 0; }
    }
  }
  function updateLife(dt, t, diving, px, py, pz, inKelp, camDir) {
    // sea lions: a fast pass through the stalks every half minute or so (not near the rock: encounters.js has the colony)
    const colony = Math.hypot(px - ROCK.x, pz - ROCK.z) < COLONY;
    stepPass(lions, dt, t, diving && inKelp && !colony && py < -2, px, py, pz, camDir);
    // the giant sea bass: cruises slowly around the diver at the edge of sight, between the stalks; turns away if approached
    const B = bass;
    if (!B.active) {
      B.next -= dt;
      if (B.next <= 0 && diving && inKelp && py < -4) {
        B.active = true; B.t = 0; B.dur = 26 + Math.random() * 18; B.cx = px; B.cz = pz; B.R = 15 + Math.random() * 5; B.ang = Math.random() * TAU; B.dir = Math.random() < 0.5 ? -1 : 1;
        B.y = Math.max(ground(px, pz) + 2, py - 1.5 - Math.random() * 2); B.flee = 0;
      }
    }
    if (B.active) {
      B.t += dt;
      // the circle drifts along with the diver, slowly
      B.cx += (px - B.cx) * Math.min(1, dt * 0.05); B.cz += (pz - B.cz) * Math.min(1, dt * 0.05);
      const x0 = B.cx + Math.sin(B.ang) * B.R, z0 = B.cz + Math.cos(B.ang) * B.R;
      if (B.flee <= 0 && Math.hypot(px - x0, py - B.y, pz - z0) < 9) { B.flee = 0.001; B.fx = x0 - px; B.fz = z0 - pz; const l = Math.hypot(B.fx, B.fz) || 1; B.fx /= l; B.fz /= l; }
      if (B.flee > 0) {
        B.flee += dt;
        _p.set(x0 + B.fx * B.flee * B.flee * 1.5, B.y, z0 + B.fz * B.flee * B.flee * 1.5);
        _f.set(B.fx, 0, B.fz);
        if (B.flee > 5) B.active = false;
      } else {
        B.ang += B.dir * B.speed * dt * (18 / B.R);
        _p.set(x0, B.y + Math.sin(B.t * 0.3) * 0.4, z0);
        _f.set(Math.cos(B.ang) * B.dir, 0, -Math.sin(B.ang) * B.dir);
      }
      const gb = ground(_p.x, _p.z); if (_p.y < gb + 1.2) _p.y = gb + 1.2;
      poseInto(B.im, 0, _p, _f, 1.05, 0);
      B.im.count = 1; B.im.visible = true; B.im.instanceMatrix.needsUpdate = true;
      mBass.userData.phase.value = t * (B.flee > 0 ? 2.4 : 1);
      if (B.t > B.dur || !diving) B.active = false;
      if (!B.active) { B.im.visible = false; B.next = 70 + Math.random() * 70; }
    }
  }

  // ---------- hidden things: places and pickups ----------
  const foundMap = () => { if (!state) return {}; if (!state.g.found || typeof state.g.found !== 'object') state.g.found = {}; return state.g.found; };
  const found = (id) => !!foundMap()[id];
  const markFound = (id) => { foundMap()[id] = (state && state.g.day) || 1; if (state && state.save) state.save(); };
  const rr = mulberry(9157);
  function siteNear(x0, z0, R, test, tries = 300) {
    for (let k = 0; k < tries; k++) { const a = rr() * TAU, d = Math.sqrt(rr()) * R, x = x0 + Math.sin(a) * d, z = z0 + Math.cos(a) * d, g = ground(x, z); if (test(x, z, g)) return { x, z, g }; }
    return null;
  }
  const props = [];      // { id, x, z, R, build(group), state: 'far'|'live', group, cols: [x,y,z,r]... }
  const items = [];      // pickups { id, x, y, z, label, kind, loot?, money?, prop, mesh }
  const places = [];     // { id, name, x, z, findR, note, inWater, found getter }
  const cath = clearings[0] || null, rowC = clearings[1] || clearings[0] || null;
  if (cath) places.push({ id: 'kelp-cathedral', name: 'The kelp cathedral', x: cath.x, z: cath.z, findR: cath.r, kind: 'kelp', inWater: true,
    note: 'A round clearing in the kelp, open to the sky. The light comes down in columns.' });
  // the sunken rowboat with a tin box under a thwart
  if (rowC) {
    const s = siteNear(rowC.x, rowC.z, rowC.r * 0.5, (x, z, g) => g < -10) || { x: rowC.x, z: rowC.z, g: ground(rowC.x, rowC.z) };
    const yaw = rr() * TAU, roll = 0.5;
    places.push({ id: 'kelp-rowboat', name: 'The sunken rowboat', x: s.x, z: s.z, findR: 9, kind: 'kelp', inWater: true, note: 'A little rowboat on the sand in a kelp clearing, stove in on one side.' });
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const tx = s.x + sy * 0.3 - cy * 0.1, tz = s.z + cy * 0.3 + sy * 0.1;
    props.push({ id: 'rowboat', x: s.x, z: s.z, y: s.g, yaw, roll, geo: rowboatGeo, cols: [[s.x, s.g + 0.4, s.z, 1.0], [s.x + sy * 1.2, s.g + 0.4, s.z + cy * 1.2, 0.8], [s.x - sy * 1.2, s.g + 0.4, s.z - cy * 1.2, 0.8]] });
    items.push({ id: 'kelp-tinbox', x: tx, y: s.g + 0.15, z: tz, yaw, kind: 'tin', label: 'open the tin box', loot: 'spyglass', money: 90, geo: tinGeo });
  }
  // the diver's knife on a rock in thick kelp near a clearing
  { const c = clearings[2] || clearings[0];
    const s = c && siteNear(c.x, c.z, 45, (x, z, g) => g < -10 && g > -24 && density(x, z, g) > 0.55);
    if (s) { props.push({ id: 'knife-rock', x: s.x, z: s.z, y: s.g, yaw: rr() * TAU, rock: 1.1, cols: [[s.x, s.g + 0.1, s.z, 0.95]] });
      items.push({ id: 'kelp-knife', x: s.x + 0.1, y: s.g + 0.62, z: s.z, yaw: rr() * TAU, kind: 'loot', label: 'take the dive knife', loot: 'diveknife', geo: knifeGeo, glint: true }); } }
  // three lost lobster pots, at the edges of clearings among the stalks
  for (let k = 0; k < 3; k++) {
    const c = clearings[3 + k] || clearings[(k + 1) % Math.max(1, clearings.length)];
    if (!c) break;
    const a = rr() * TAU, d = c.r + 3 + rr() * 4, x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d, g = ground(x, z);
    const yaw = rr() * TAU;
    props.push({ id: 'pot-' + k, x, z, y: g, yaw, geo: potGeo, seed: 300 + k, cols: [[x, g + 0.3, z, 0.55]] });
    items.push({ id: 'kelp-pot-' + (k + 1), x, y: g + 0.25, z, yaw, kind: 'loot', label: 'open the lobster pot', loot: 'lobster', geo: lobsterGeo });
  }
  // the otters' stash: under the raft, against a rock on the seabed
  if (otter.raft) {
    const R = otter.raft, s = siteNear(R.x, R.z, 10, (x, z, g) => g < -5) || { x: R.x, z: R.z, g: R.g };
    places.push({ id: 'kelp-otters', name: 'The otter raft', x: R.x, z: R.z, findR: 30, kind: 'kelp', inWater: false, note: 'Sea otters float on their backs in the kelp canopy here, cracking shells on their chests.' });
    props.push({ id: 'stash-rock', x: s.x + 0.9, z: s.z, y: s.g, yaw: rr() * TAU, rock: 0.9, cols: [[s.x + 0.9, s.g + 0.1, s.z, 0.8]] });
    items.push({ id: 'kelp-shells', x: s.x, y: s.g + 0.02, z: s.z, yaw: 0, kind: 'loot', label: 'take the shells', loot: 'abalone', geo: shellsGeo });
  }
  // list the places with the discoveries (the journal reads them from there)
  const placeRecs = places.map((p) => ({ id: p.id, name: p.name, x: p.x, z: p.z, kind: p.kind, note: p.note, get found() { return found('place:' + p.id); } }));
  if (discoveries && Array.isArray(discoveries.places)) for (const p of placeRecs) if (!discoveries.places.some((q) => q.id === p.id)) discoveries.places.push(p);

  // props stream in within 160 m (built over frames), out beyond 260 m
  const rockPropGeo = rockGeo(23);
  const PROP_IN = 160, PROP_OUT = 260;
  let building = null;
  function* buildProp(P) {
    const t0 = performance.now(), grp = new THREE.Group(); grp.name = 'kelp-prop-' + P.id;
    if (P.rock) { const m = new THREE.Mesh(rockPropGeo, mSolid); m.position.set(P.x, P.y - 0.15 * P.rock, P.z); m.rotation.y = P.yaw; m.scale.set(P.rock, P.rock * 0.6, P.rock); grp.add(m); }
    if (P.geo) {
      const geo = P.geo(P.seed ?? 1); yield;
      const m = new THREE.Mesh(geo, mProp); m.position.set(P.x, P.y - (P.id === 'rowboat' ? 0.25 : 0.02), P.z); m.rotation.set(0, P.yaw, P.roll || 0, 'YXZ'); m.userData.own = true; grp.add(m);
    }
    yield;
    for (const it of items) {
      if (Math.hypot(it.x - P.x, it.z - P.z) > 3 || found(it.id) || it.mesh) continue;
      const m = new THREE.Mesh(it.geo(), mProp); m.position.set(it.x, it.y, it.z); m.rotation.y = it.yaw; m.userData.own = true; m.name = 'kelp-item-' + it.id;
      grp.add(m); it.mesh = m; it.group = grp;
      yield;
    }
    P.group = grp; root.add(grp); P.state = 'live';
    stats.propMs = Math.max(stats.propMs, performance.now() - t0);
  }
  function dropProp(P) {
    if (P.group) { root.remove(P.group); P.group.traverse((o) => { if (o.isMesh && o.userData.own) o.geometry.dispose(); }); }
    for (const it of items) if (it.group === P.group) { it.mesh = null; it.group = null; }
    P.group = null; P.state = 'far';
  }
  for (const P of props) P.state = 'far';
  function streamProps(fx, fz) {
    for (const P of props) { const d = Math.hypot(P.x - fx, P.z - fz); if (P.state === 'live' && d > PROP_OUT) dropProp(P); }
    if (building) {
      frameBudget.run('kelp-props', 1.5, (ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { const s = building.gen.next(); if (s.done) { building = null; break; } } }, { d: Math.hypot(building.P.x - fx, building.P.z - fz) });   // lod.js ledger
      return;
    }
    let best = null, bd = PROP_IN;
    for (const P of props) { if (P.state !== 'far') continue; const d = Math.hypot(P.x - fx, P.z - fz); if (d < bd) { bd = d; best = P; } }
    if (best) { best.state = 'building'; building = { P: best, gen: buildProp(best) }; }
  }
  // glints over pickups nobody has taken (one Points draw call)
  const glint = (() => {
    const n = 8, pos = new Float32Array(n * 3).fill(-999), geo = new THREE.BufferGeometry();
    const aP = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('position', aP); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const m = new THREE.ShaderMaterial({ uniforms: { uTime: SHARED.time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: /* glsl */`uniform float uTime; varying float vA; void main() { vec4 mv = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        float tw = pow(max(0.0, sin(uTime * 1.7 + position.x * 3.1 + position.z)), 12.0); vA = tw * smoothstep(22.0, 6.0, -mv.z); gl_PointSize = clamp(260.0 / -mv.z, 2.0, 22.0) * (0.4 + tw); }`,
      fragmentShader: /* glsl */`varying float vA; void main() { vec2 c = gl_PointCoord * 2.0 - 1.0; float s = max(0.0, 1.0 - abs(c.x) * 6.0) * (1.0 - abs(c.y)) + max(0.0, 1.0 - abs(c.y) * 6.0) * (1.0 - abs(c.x));
        if (vA < 0.01) discard; gl_FragColor = vec4(vec3(1.0, 0.97, 0.85) * s * vA, 1.0); }` });
    const pts = new THREE.Points(geo, m); pts.frustumCulled = false; pts.renderOrder = 3; pts.name = 'kelp-glints'; pts.visible = false; root.add(pts);
    return { pts, pos, aP, n };
  })();
  function updateGlints() {
    let k = 0;
    for (const it of items) if (it.mesh && it.glint !== false && !found(it.id) && k < glint.n) { glint.pos[k * 3] = it.x; glint.pos[k * 3 + 1] = it.y + 0.15; glint.pos[k * 3 + 2] = it.z; k++; }
    for (let j = k; j < glint.n; j++) glint.pos[j * 3 + 1] = -999;
    glint.aP.needsUpdate = true; glint.pts.visible = k > 0;
  }

  // ---------- UI: toast and the floating "E ..." prompt (the discoveries look) ----------
  const ui = (() => {
    if (typeof document === 'undefined') return { toast() {}, prompt() {} };
    if (!document.getElementById('kelp-ui-css')) {
      const st = document.createElement('style'); st.id = 'kelp-ui-css';
      st.textContent = `.kelp-toast { position: fixed; left: 50%; top: calc(64px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -10px); background: rgba(8, 30, 46, 0.88);
  color: #eaf7ff; padding: 9px 16px; border-radius: 10px; font: 14px/1.35 system-ui, sans-serif; opacity: 0; transition: opacity 0.3s, transform 0.3s; pointer-events: none; z-index: 30; max-width: min(520px, 86vw); text-align: center; }
.kelp-toast.show { opacity: 1; transform: translate(-50%, 0); } .kelp-toast b { color: #ffd27a; font-weight: 600; } .kelp-toast span { display: block; color: #a9cbe0; font-size: 12.5px; margin-top: 2px; }
.kelp-toast.warn b { color: #ffb4a0; }
.kelp-prompt { position: fixed; left: 0; top: 0; background: rgba(8, 30, 46, 0.8); color: #eaf7ff; padding: 4px 9px; border-radius: 7px; font: 13px system-ui, sans-serif; pointer-events: none; z-index: 29; display: none; white-space: nowrap; }
.kelp-prompt kbd { color: #ffd27a; font: inherit; font-weight: 600; margin-right: 4px; }`;
      document.head.appendChild(st);
    }
    const toast = document.createElement('div'); toast.className = 'kelp-toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast);
    const prompt = document.createElement('div'); prompt.className = 'kelp-prompt'; document.body.appendChild(prompt);
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let tt = 0, last = '';
    return {
      toast(title, sub = '', warn = false) {
        toast.innerHTML = `<b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}`; toast.classList.toggle('warn', !!warn); toast.classList.add('show');
        clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('show'), 3800);
      },
      prompt(label, x, y) {
        if (!label) { if (last) { prompt.style.display = 'none'; last = ''; } return; }
        if (label !== last) { prompt.innerHTML = `${kbd('E')}${esc(label)}`; last = label; prompt.style.display = 'block'; }
        prompt.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`;
      },
      el: { toast, prompt },
    };
  })();

  // ---------- picking things up (E) ----------
  let near = null;
  const REACH = 2.3;
  function nearestItem(p) {
    let best = null, bd = REACH;
    for (const it of items) {
      if (!it.mesh || found(it.id)) continue;
      const d = Math.hypot(p.x - it.x, (p.y - it.y) * 0.8, p.z - it.z);
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }
  const lastTake = { id: null, ok: false, msg: '' };
  function take(it) {
    const L = it.loot ? KELP_LOOT[it.loot] : null;
    if (L) {
      if (!state || (state.bagFull && state.bagFull())) { ui.toast('Your bag is full', `Sell or drop something to make room for the ${L.name.toLowerCase()}.`, true); lastTake.ok = false; lastTake.msg = 'bag full'; return false; }
      const where = state.addLoot ? state.addLoot({ speciesId: 'loot-' + it.loot, name: L.name, length: L.length, weight: L.weight, loot: it.loot }) : null;
      if (!where) { ui.toast('Your bag is full', `Sell or drop something to make room for the ${L.name.toLowerCase()}.`, true); lastTake.ok = false; lastTake.msg = 'bag full'; return false; }
    }
    if (it.money && state) state.addMoney(it.money);
    const msg = it.kind === 'tin' ? [`The tin box held ${it.money} old coins and a brass spyglass`, 'The coins are in your purse; the spyglass is in your bag.']
      : it.loot === 'lobster' ? ['An American lobster in a lost pot', 'It is in your bag. The market buys lobster.']
      : it.loot === 'abalone' ? ['The otters\' stash of abalone shells', 'They are in your bag. Pearly shells sell at the market.']
      : [`Found: ${L.name}`, 'It is in your bag. The market buys it.'];
    ui.toast(msg[0], msg[1]);
    markFound(it.id);
    if (it.mesh) { const g = it.mesh.parent; if (g) g.remove(it.mesh); it.mesh.geometry.dispose(); it.mesh = null; }
    if (state && state.emit) state.emit('change');
    lastTake.id = it.id; lastTake.ok = true; lastTake.msg = msg[0];
    near = null;
    return true;
  }
  if (player) {
    // wrap E and the prompt hook like discoveries.js does (whoever set them before keeps working)
    for (const key of ['onInteract', 'onNear']) {
      const desc = Object.getOwnPropertyDescriptor(player, key);
      let plain = desc && !desc.get ? desc.value : null;
      const prev = () => (desc && desc.get ? desc.get.call(player) : plain);
      const mine = homeLayer(key === 'onInteract'   // Phase 11 (2.2): away from home the layers under ours answer
        ? (t) => { const m = player.mode; if ((m === 'swim' || m === 'dive' || m === 'walk') && near) { take(near); return true; } const f = prev(); return f ? f(t) : false; }
        : () => { const f = prev(); if (f) f(); }, prev);
      Object.defineProperty(player, key, { configurable: true, get: () => mine, set: (f) => { if (desc && desc.set) desc.set.call(player, f); else plain = f; } });
    }
  }

  // ---------- finding the places ----------
  let findT = 0;
  function findPlaces(dt, t) {
    findT -= dt; if (findT > 0 || !player) return; findT = 0.3;
    const p = player.position, m = player.mode, inWater = m === 'swim' || m === 'dive';
    const bx = boat ? boat.position.x : 1e9, bz = boat ? boat.position.z : 1e9;
    for (const P of places) {
      if (found('place:' + P.id)) continue;
      const dp = Math.hypot(p.x - P.x, p.z - P.z), db = Math.hypot(bx - P.x, bz - P.z);
      const ok = P.inWater ? inWater && dp < P.findR : (dp < P.findR || (m === 'helm' && db < P.findR));
      if (!ok) continue;
      markFound('place:' + P.id);
      ui.toast(`You found ${P.name.replace(/^The /, 'the ')}`, P.note);
      if (state && state.emit) state.emit('change');
    }
  }

  // ---------- rustle (WebAudio, on the shared context and master bus of audio.js once they exist) ----------
  const rustle = { ctx: null, g: null, f: null, on: false, level: 0 };
  function ensureRustle() {
    const ctx = audio.ctx; if (!ctx || rustle.ctx || audio.muted) return;
    try {
      const n = Math.floor(ctx.sampleRate * 2), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin(i / ctx.sampleRate * 12 * Math.PI));
      const src = ctx.createBufferSource(); src.buffer = b; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 0.8;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(lp); lp.connect(g); g.connect(audio.out); src.start();
      Object.assign(rustle, { ctx, g, f });
    } catch (e) { rustle.ctx = false; }
  }

  // ---------- per frame ----------
  const camDir = new THREE.Vector3(), trail = new THREE.Vector3(), lastP = new THREE.Vector3(1e9, 0, 0);
  let trailT = 0, boatK = 0, boatN = 0, saidBoat = 0, saidSwim = false, kelpOn = true;

  // ---------- a region's own forest (section 6) ----------
  // Built from the current region's life.kelp on a region change (nothing at home, the open sea or a region without one) and
  // run after dive.update (it darkens the water under its canopy on top of dive.js's look for the frame, as update() does at
  // home); the home update() is the gate's and rests away from home. Its geometry and cells are built in the frame ledger's
  // slices ('kelp'), so arriving costs no long frame. Everything sits under regionRoot, which is drawn only away from home.
  const regionRoot = new THREE.Group(); regionRoot.name = 'tw-kelp-region'; regionRoot.visible = false; scene.add(regionRoot);
  function regionForest(spec, groundFn = ground) {
    const K = { near: spec.lod?.[0] ?? 18, mid: spec.lod?.[1] ?? 40, far: spec.lod?.[2] ?? 64 };
    const grp = new THREE.Group(); grp.name = 'kelp-region-' + (spec.id || 'forest'); regionRoot.add(grp);
    const F = regionKelpField(groundFn, spec), dens = F.density, look = spec.look || {}, cols = regionCols(look), life = new Set(spec.life || []);
    const share = spec.plants?.oarweed ?? 0.7, HO = spec.plants?.height?.oarweed ?? [1.8, 3.4], HS = spec.plants?.height?.sugar ?? [2.4, 4.2], TALL = Math.max(HO[1], HS[1]);
    const SN = Math.max(1, Math.round(KELP.cell / (spec.slot ?? 2.4))), SL = KELP.cell / SN;
    const TINT = [C('#ffffff'), C('#f2e6cc'), C('#e8ecd0'), C('#fff0dc')];
    const ROCK = C(look.rock || '#86887f'), CRUST = C(look.crust || '#b88690');
    const stats = { ready: false, steps: 0, stepMax: 0, buildMs: 0, cells: 0, cellMaxMs: 0, plants: { near: 0, mid: 0, far: 0 }, slow: 0, density: 0, cover: 0, cpuMs: 0, tris: 0, drawCalls: 0 };
    let gen = null, cells = null, crabs = null, shafts = null, seals = null, ims = null, lines = [[[0, 0, 0], [0, 0.6, 0]]];
    let fillVer = -1, fillX = 1e9, fillZ = 1e9, lastX = 1e9, lastZ = 1e9, on = false;
    function cellBuild(i, j, cx, cz, r) {
      if (F.zoneDist(cx, cz) > 40) return null;
      const oar = new List(), sug = new List(), pl = [], rocks = new List(), urch = new List();
      for (let gx = 0; gx < SN; gx++) for (let gz = 0; gz < SN; gz++) {
        const x = cx - KELP.cell / 2 + (gx + 0.15 + r() * 0.7) * SL, z = cz - KELP.cell / 2 + (gz + 0.15 + r() * 0.7) * SL, g = F.ground(x, z);
        const d = dens(x, z, g), roll = r();
        if (roll > d * 1.05) continue;
        const isOar = r() < share, yaw = r() * TAU, s = 0.8 + r() * 0.45, H = isOar ? mix(HO[0], HO[1], r()) : mix(HS[0], HS[1], r());
        _c.copy(TINT[(r() * 4) | 0]).multiplyScalar(0.86 + r() * 0.22);
        (isOar ? oar : sug).push(x, g - 0.05, z, yaw, s, H, s, _c);
        if (isOar) pl.push(x, g, z, yaw, s, H);
      }
      const nr = 2 + ((r() * 5) | 0);   // boulders and cobbles (small: a diver swims over them, so they need no collider)
      for (let k = 0; k < nr; k++) {
        const x = cx + (r() - 0.5) * KELP.cell, z = cz + (r() - 0.5) * KELP.cell, g = F.ground(x, z);
        if (g > -3 || F.zoneK(x, z) < 0.3) continue;
        const s = 0.3 + Math.pow(r(), 2) * 0.9, h = 0.45 + r() * 0.45;
        rocks.push(x, g - 0.15 * s, z, r() * TAU, s, s * h, s, _c.copy(ROCK).multiplyScalar(0.8 + r() * 0.3).lerp(CRUST, r() * 0.45));
        const nu = (r() * 5 * s) | 0;
        for (let u = 0; u < nu; u++) { const a = r() * TAU, dd = s * (0.4 + r() * 0.6), ux = x + Math.sin(a) * dd, uz = z + Math.cos(a) * dd; urch.push(ux, F.ground(ux, uz) + 0.02, uz, r() * TAU, 0.8 + r() * 0.6, 0.8 + r() * 0.6, 0.8 + r() * 0.6); }
      }
      if (!oar.n && !sug.n && !rocks.n) return null;
      return { oar: oar.bake(), sug: sug.bake(), pl, rocks: rocks.bake(), urch: urch.bake(), cols: [] };
    }
    function* build() {   // a step each: no step is more than one plant geometry
      const oN = oarweedGeo(2101, 0, cols); lines = oN.lines; yield; const oM = oarweedGeo(2102, 1, cols); yield; const oF = oarweedGeo(2103, 2, cols); yield;
      const sN = sugarGeo(2201, 0, cols); yield; const sM = sugarGeo(2202, 1, cols); yield; const sF = sugarGeo(2203, 2, cols); yield;
      ims = { oN: makeInstanced(oN.geo, mKelp, 500, 'kelp-oarweed-near', true), oM: makeInstanced(oM.geo, mKelp, 1400, 'kelp-oarweed-mid', true), oF: makeInstanced(oF.geo, mKelp, 2400, 'kelp-oarweed-far', true),
        sN: makeInstanced(sN.geo, mKelp, 300, 'kelp-sugar-near', true), sM: makeInstanced(sM.geo, mKelp, 800, 'kelp-sugar-mid', true), sF: makeInstanced(sF.geo, mKelp, 1300, 'kelp-sugar-far', true) };
      yield;
      ims.rocks = makeInstanced(rockGeo(29), mSolid, 700, 'kelp-region-rocks', true);
      ims.urch = makeInstanced(urchinGeo(life.has('urchin') ? (look.urchin || { body: '#5e7434', tip: '#8a9c52' }) : null), mProp, life.has('urchin') ? 700 : 1, 'kelp-region-urchins');
      for (const k in ims) grp.add(ims[k]);
      yield;
      if (life.has('crab')) { crabs = crabSet('kelp-region-crabs', crabGeo(look.crab || { shell: '#8a4e2c', leg: '#a8683e', claw: '#b4744a' }), () => lines, () => cells.cells, K.near); grp.add(crabs.im); }
      yield;
      shafts = makeShafts(grp, dens, F.clearK, F.ground);
      if (life.has('seal')) {
        seals = visitors('seal', 'kelp-region-seals'); seals.gap = [40, 50]; seals.next = 30; seals.E.floor = F.ground; grp.add(seals.im);
      }
      cells = new Cells(KELP.cell, K.far, cellBuild, spec.salt ?? 47);
      stats.ready = true;
    }
    function buildSome(ms) {
      const t0 = performance.now();
      while (gen && performance.now() - t0 < ms) {
        const s0 = performance.now(), done = gen.next().done, d = performance.now() - s0;
        stats.steps++; stats.buildMs += d; if (d > stats.stepMax) stats.stepMax = d;
        if (done) gen = null;
      }
    }
    function refill(fx, fz) {
      fillVer = cells.version; fillX = fx; fillZ = fz;
      stats.plants.near = fillRing(ims.oN, cells.cells, 'oar', fx, fz, -1, K.near) + fillRing(ims.sN, cells.cells, 'sug', fx, fz, -1, K.near);
      stats.plants.mid = fillRing(ims.oM, cells.cells, 'oar', fx, fz, K.near, K.mid) + fillRing(ims.sM, cells.cells, 'sug', fx, fz, K.near, K.mid);
      stats.plants.far = fillRing(ims.oF, cells.cells, 'oar', fx, fz, K.mid, K.far) + fillRing(ims.sF, cells.cells, 'sug', fx, fz, K.mid, K.far);
      fillRing(ims.rocks, cells.cells, 'rocks', fx, fz, -1, K.far);
      fillRing(ims.urch, cells.cells, 'urch', fx, fz, -1, 26);
      stats.cells = cells.cells.size;
      if (crabs) crabs.pick(fx, fz);
    }
    function rest() {   // out of the forest's reach: nothing of its life drawn, the push slots free
      if (!on) return; on = false;
      if (shafts) shafts.mesh.visible = false; if (crabs) crabs.im.visible = false; if (seals) { seals.im.visible = false; seals.active = false; }
      for (const P of pushes) P.w = 0; U.boat.value[2].z = 0; U.ride.value = 0;
      if (rustle.g) rustle.g.gain.setTargetAtTime(0, rustle.ctx.currentTime, 0.2);
      stats.slow = 0; stats.density = 0; stats.cover = 0;
    }
    // The water in the forest (kelp.js `water`, [r, g, b]): zones.js's kelp kind tints the water for home's warm kelp; a
    // region's forest may scale the water seen there (dive.js's three water colours and the background) channel by channel
    // toward its own, as far as the kelp zone's weight reaches the lens. Under water only, after dive.update; none: unchanged.
    function waterIn() {
      const w = spec.water;
      if (!Array.isArray(w) || w.length !== 3 || !w.every((v) => Number.isFinite(v) && v > 0 && v < 4)) return;
      if (!(dive ? dive.under : SHARED.uw.value.x > 0.5)) return;
      const zk = zones && zones.weights ? clamp(zones.weights.kelp || 0, 0, 1) : camera ? F.zoneK(camera.position.x, camera.position.z) : 0;
      if (zk <= 0) return;
      _wm.setRGB(mix(1, w[0], zk), mix(1, w[1], zk), mix(1, w[2], zk));
      for (const c of SHARED.uwFog.vec) c.multiply(_wm);
      if (scene.background && scene.background.isColor) scene.background.multiply(_wm);
    }
    const RF = {
      root: grp, field: F, stats, spec, get cells() { return cells; }, get crabs() { return crabs ? crabs.crabs : null; }, get seals() { return seals; },
      density: (x, z) => dens(x, z),
      /** Run the build to its end and stream every cell near (x, z) now (tests and teleports). */
      buildNow(x, z) { if (!stats.ready) { gen = gen || build(); buildSome(1e9); } cells.update(x, z, 1e9, true); refill(x, z); },
      stipesNear(x, z, r, out = []) {
        out.length = 0; if (!cells) return out;
        for (const c of cells.cells.values()) {
          if (!c.data || Math.hypot(c.cx - x, c.cz - z) - HALF_DIAG > r) continue;
          for (const key of ['oar', 'sug']) { const M = c.data[key].m; for (let o = 0; o < M.length; o += 16) if (Math.hypot(M[o + 12] - x, M[o + 14] - z) <= r) out.push({ x: M[o + 12], y: M[o + 13] + 0.05, z: M[o + 14], top: M[o + 13] + M[o + 5], kind: key === 'oar' ? 'oarweed' : 'sugar' }); }
        }
        return out;
      },
      update(dt, t, f) {
        const t0 = performance.now();
        dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
        if (!f || !Number.isFinite(f.x) || !Number.isFinite(f.z)) return;
        const fx = f.x, fz = f.z, zd = F.zoneDist(fx, fz), inZone = zd < K.far + 40;
        waterIn();
        if (!stats.ready) {
          if (zd > 600) return;
          gen = gen || build();
          frameBudget.run('kelp', 2, buildSome, { d: Math.max(0, zd) });   // lod.js ledger
          if (!stats.ready) return;
        }
        const jump = Math.hypot(fx - lastX, fz - lastZ) > 200; lastX = fx; lastZ = fz;
        { const lz = frameBudget.lazy('kelp', jump ? 12 : 1.2, jump); cells.update(fx, fz, () => lz.ms(), inZone); lz.done(); }   // the frame's one build ledger
        stats.cellMaxMs = cells.maxMs;
        if (fillVer !== cells.version || Math.hypot(fx - fillX, fz - fillZ) > 4) refill(fx, fz);
        if (!inZone) { rest(); stats.cpuMs = performance.now() - t0; return; }
        on = true;
        const wind = ocean && ocean.wind ? ocean.wind.speed : 5, wd = ocean && ocean.wind ? ocean.wind.dir : 0, amp = 0.3 + 0.35 * sm(2, 12, wind);   // a gentler surge 12 m down
        U.surge.value.set(Math.sin(wd) * amp, Math.cos(wd) * amp, 0.5, 0.7 + 0.5 * sm(2, 12, wind));
        runKelp(ocean, fx, fz, dt);
        // the diver pushes the kelp aside; nothing reaches the surface, so the boat parts nothing and is not slowed
        const pp = player ? player.position : null, pm = player ? player.mode : 'helm', inWater = pm === 'swim' || pm === 'dive';
        if (pp && inWater) {
          pushes[0].set(pp.x, pp.y, pp.z, 1.5);
          trailT -= dt; if (trailT <= 0) { trailT = 0.35; pushes[1].set(trail.x, trail.y, trail.z, 1.1); trail.copy(pp); }
        } else { pushes[0].w = 0; pushes[1].w = 0; trail.set(0, -1e4, 0); }
        pushes[2].w = 0; U.ride.value = 0;
        // swimming through it (below the tops) is slower, and rustles
        let dk = 0;
        if (pp && inWater) {
          const g = F.ground(pp.x, pp.z);
          dk = dens(pp.x, pp.z, g) * sm(g + TALL + 0.8, g + TALL * 0.6, pp.y);
          const k = 0.6 * dk;
          if (k > 0) { const s = Math.exp(-k * dt); player.velocity.x *= s; player.velocity.z *= s; }
          stats.slow = k;
          if (dk > 0.5 && !saidSwim && player.say) { saidSwim = true; player.say('Thick kelp. It slows you down a little.', t); }
        } else stats.slow = 0;
        stats.density = dk;
        ensureRustle();
        if (rustle.g) {
          const sp = pp ? Math.hypot(player.velocity.x, player.velocity.y, player.velocity.z) : 0;
          const want = inWater && dive && dive.under ? clamp(sp / 2.5, 0, 1) * dk * 0.16 : 0;
          rustle.level += (want - rustle.level) * Math.min(1, dt * 6);
          rustle.g.gain.setTargetAtTime(rustle.level * (state && state.paused ? 0 : 1), rustle.ctx.currentTime, 0.08);
          rustle.f.frequency.setTargetAtTime(900 + 900 * clamp(sp / 3, 0, 1), rustle.ctx.currentTime, 0.1);
        }
        // the light: darker among the plants (on top of dive.js's look for this frame), and sunbeams down to the gaps and clearings
        const under = !!(dive ? dive.under : SHARED.uw.value.x > 0.5), cam = camera ? camera.position : null;
        const day = clamp(1 - SHARED.night.value, 0, 1) * sm(0.05, 0.4, SHARED.sunDir.value.y);
        stats.cover = 0;
        if (under && cam) {
          const gc = F.ground(cam.x, cam.z), cov = F.cover(cam.x, cam.z) * sm(gc + TALL + 1, gc + TALL * 0.5, cam.y);
          stats.cover = cov;
          const k = 1 - (Number.isFinite(spec.shade) ? clamp(spec.shade, 0, 0.9) : 0.3) * cov;   // (kelp.js shade; 0.3 as at home)
          for (const c of SHARED.uwFog.vec) c.multiplyScalar(k);
          if (scene.background && scene.background.isColor) scene.background.multiplyScalar(k);
          const sd = SHARED.sunDir.value;
          shafts.u.uAxis.value.set(-sd.x * 0.75, -Math.sqrt(Math.max(0.05, 1 - 0.5625 * (1 - sd.y * sd.y))), -sd.z * 0.75).normalize();
          shafts.place(cam.x, cam.z);
          shafts.u.uLen.value = clamp(-gc * 1.05, 6, 30);
          shafts.u.uInt.value = 0.26 * day * clamp(SHARED.caustic.value.g, 0.3, 1.2);
          shafts.mesh.visible = shafts.u.uInt.value > 0.004;
        } else shafts.mesh.visible = false;
        // life: crabs on the oarweed stipes, a seal or two through the stalks now and then
        if (camera) camera.getWorldDirection(camDir);
        if (pp && crabs) crabs.update(dt, t, pp.x, pp.y, pp.z);
        if (pp && seals) {
          const inKelp = F.zoneK(pp.x, pp.z) > 0.5 && dens(pp.x, pp.z) + dens(pp.x + 8, pp.z) + dens(pp.x - 8, pp.z) > 0.6;
          stepPass(seals, dt, t, pm === 'dive' && under && inKelp && pp.y < -2, pp.x, pp.y, pp.z, camDir);
        }
        stats.cpuMs = performance.now() - t0;
      },
      /** Triangles and draw calls this forest shows right now. */
      measure() {
        let tris = 0, calls = 0; const per = {};
        grp.traverse((o) => {
          if (!o.isMesh && !o.isPoints) return;
          let vis = o.visible; for (let q = o.parent; q && vis; q = q.parent) vis = q.visible; if (!vis) return;
          if (o.isInstancedMesh && o.count === 0) return;
          const g = o.geometry, base = (g.index ? g.index.count : g.attributes.position.count) / 3, tr = o.isPoints ? 0 : o.isInstancedMesh ? base * o.count : base;
          tris += tr; calls++; per[o.name] = (per[o.name] || 0) + tr;
        });
        stats.tris = tris; stats.drawCalls = calls;
        return { tris, drawCalls: calls, per };
      },
      dispose() {   // its own geometries and the sunbeams' material; the materials are the home forest's and stay
        rest();
        grp.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
        if (shafts) shafts.mesh.material.dispose();
        regionRoot.remove(grp); gen = null; cells = null;
      },
    };
    return RF;
  }
  let away = null;   // the current region's forest, or null
  function regionChanged(pkg) {
    if (away) { away.dispose(); away = null; }
    const spec = pkg && pkg.id !== 'home' && pkg.life ? pkg.life.kelp : null;
    if (spec && Array.isArray(spec.zones) && spec.zones.length) {
      try { away = regionForest({ id: pkg.id, ...spec }); } catch (e) { console.warn(`The kelp forest of the ${pkg.id} region could not be set up (${e.message}), so it has none.`); away = null; }
    }
  }
  const offRegion = onRegionChange((pkg) => regionChanged(pkg));
  if (!isHome()) regionChanged(currentRegion());
  function stepAway(dt) {
    if (!away || isHome()) { if (regionRoot.visible) regionRoot.visible = false; return; }
    regionRoot.visible = true;
    const f = player ? (player.mode === 'helm' && boat ? boat.position : player.position) : boat ? boat.position : null;
    away.update(dt, SHARED.time.value, f);
  }
  if (dive && typeof dive.update === 'function') {   // after dive.update, as update() runs at home (divelights.js wraps it the same way)
    const du = dive.update;
    dive.update = function (...a) { const r = du.apply(this, a); stepAway(a[0]); return r; };
  }

  const api = {
    root, field, stats, items, places: placeRecs, clearings, otter, KELP_LOOT, lastTake,
    /** The current region's own forest (section 6), or null; regionRoot holds what it draws. regionForest(spec, groundAt) makes one (tests). */
    get region() { return away; }, regionRoot, regionForest,
    density: (x, z) => density(x, z),
    /** Swim slow-down factor per second at a point (what update applies to the diver's horizontal velocity). */
    dragAt(x, z) { return 0.6 * density(x, z); },
    get near() { return near ? { id: near.id, label: near.label, x: near.x, y: near.y, z: near.z } : null; },
    take(id) { const it = items.find((q) => q.id === id); return it && it.mesh && !found(it.id) ? take(it) : false; },
    isFound: (id) => found(id) || found('place:' + id),
    /** Push and sway in metres at a world point on a plant (kH 0..1 up the plant): the CPU twin of the shader. */
    offsetAt(x, y, z, kH, t = SHARED.time.value, plantX = x, plantZ = z, plantH = 18, out = { x: 0, z: 0 }) {
      kelpSway(plantX, plantZ, kH, plantH, t, U.surge.value, _o); kelpPush(x + _o.x, y, z + _o.z, kH, pushes, _o2);
      out.x = _o.x + _o2.x; out.z = _o.z + _o2.z; return out;
    },
    pushes,
    update(dt, t, f, mode = 'helm') {
      const t0 = performance.now();
      dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
      if (!f || !Number.isFinite(f.x) || !Number.isFinite(f.z)) return;
      focus.x = f.x; focus.z = f.z; focus.y = Number.isFinite(f.y) ? f.y : 0;
      const fx = focus.x, fz = focus.z;
      const inZone = Math.hypot(fx - KZ.x, fz - KZ.z) - KZ.r < KELP.far + 40;
      const jump = Math.hypot(fx - lastP.x, fz - lastP.z) > 200; lastP.set(fx, 0, fz);
      // streaming
      { const lz = frameBudget.lazy('kelp', jump ? 12 : 1.2, jump); cells.update(fx, fz, () => lz.ms(), inZone); lz.done(); }   // lod.js: the frame's one build ledger, taken only when a cell is waiting
      stats.cellMaxMs = cells.maxMs; stats.cellsBuilt = cells.n || 0;
      farR = (dive ? dive.under : SHARED.uw.value.x > 0.5) ? 130 : KELP.far;
      if (fillVer !== cells.version || farR !== fillFarR || Math.hypot(fx - fillX, fz - fillZ) > 5) refill(fx, fz);
      if (inZone || building) streamProps(fx, fz);
      else for (const P of props) if (P.state === 'live') dropProp(P);
      kelpOn = inZone;
      if (!inZone) {
        shafts.mesh.visible = false; otter.im.visible = false; lions.im.visible = false; bass.im.visible = false; crabIM.visible = false; glint.pts.visible = false;
        for (const P of pushes) P.w = 0; U.boat.value[2].z = 0; U.ride.value = 0;
        if (rustle.g) rustle.g.gain.setTargetAtTime(0, rustle.ctx.currentTime, 0.2);
        ui.prompt(null); near = null;
        stats.cpuMs = performance.now() - t0; return;
      }
      // surge: stronger with wind and swell
      const wind = ocean && ocean.wind ? ocean.wind.speed : 5, wd = ocean && ocean.wind ? ocean.wind.dir : 0, amp = 0.45 + 0.5 * sm(2, 12, wind);
      U.surge.value.set(Math.sin(wd) * amp, Math.cos(wd) * amp, 0.55, 0.8 + 0.6 * sm(2, 12, wind));
      runKelp(ocean, fx, fz, dt);

      U.ride.value = 1;
      // the diver (and the boat's bow) push the kelp aside
      const pp = player ? player.position : null, pm = player ? player.mode : mode, inWater = pm === 'swim' || pm === 'dive';
      if (pp && inWater) {
        pushes[0].set(pp.x, pp.y, pp.z, 1.5);
        trailT -= dt; if (trailT <= 0) { trailT = 0.35; pushes[1].set(trail.x, trail.y, trail.z, 1.1); trail.copy(pp); }
      } else { pushes[0].w = 0; pushes[1].w = 0; trail.set(0, -1e4, 0); }
      if (boat) {
        // how much of her lies in the mats: at her bow, her middle and her stern (touch.lane: where they are)
        const A = touch.lane, on = A.on && Math.abs(boat.position.x - A.sx) < 60 && Math.abs(boat.position.z - A.sz) < 60, bp = boat.position;
        const bb = on ? density(A.bx, A.bz) : 0, bm = density(bp.x, bp.z), bs = on ? density(A.sx, A.sz) : 0, bd = (bb + bm + bs) / 3, sp = Math.abs(boat.speed || 0), K = U.boat.value;
        pushes[2].w = 0;
        if (on && (bd > 0.02 || density(A.tx, A.tz) > 0.05)) { K[0].set(A.bx, A.bz, 0, 0); K[1].set(A.sx, A.sz, 0, 0); K[2].set(A.tx, A.tz, A.b, -1.2 - 0.9 * A.b); } else K[2].z = 0;
        // the canopy drags at the hull (the boat slows in the mats); never for a guest (the host sails the boat)
        stats.boatSlow = 0; boatK = 0;
        if (bd > 0.03) {
          boatK = bd;
          if (!(net && net.mode === 'guest') && sp > 0.05) {
            const k = 0.24 * bd + 0.02 * bd * sp; boat.speed *= Math.exp(-k * dt); stats.boatSlow = k;
            const S = boat.debug && boat.debug.st; if (S) { const q = Math.exp(-0.9 * bd * dt); S.rollV *= q; S.pitchV *= q; S.heaveV *= q; }   // and the mat holds her: she rolls and nods less in it
            if (pm === 'helm' && bd > 0.3 && t - saidBoat > 90 && player && player.say) { saidBoat = t; player.say('Kelp canopy. It drags at the hull.', t); }
          }
          // fronds dragged along her side: they come up wet at the shoulder of her bow, run aft with a little white, and let their water go
          boatN = Math.min(boatN + dt * bb * Math.min(sp, 5) * 2.2, 6);
          for (; boatN > 1; boatN--) {
            const sd = Math.random() < 0.5 ? -1 : 1, u = Math.random() ** 1.6 * 0.75, hx = Math.sin(boat.heading), hz = Math.cos(boat.heading), w = A.b * (0.35 + 0.65 * Math.min(1, u / 0.35)) + 0.1, x = A.bx + (A.sx - A.bx) * u + hz * sd * w, z = A.bz + (A.sz - A.bz) * u - hx * sd * w;
            if (density(x, z) < 0.1) continue;
            touch.foam(1, x + hz * sd * 0.15, z - hx * sd * 0.15, 0.12, 0.12 + 0.05 * sp, 1.5, 0.55, 0.15);
            if (sp > 1.4) touch.drops(2, x, ocean.heightAt(x, z, t), z, 0.06, 0.5 + 0.3 * sp, 0.3, 0.01, hz * sd * 0.5 + hx * sp * 0.4, -hx * sd * 0.5 + hz * sp * 0.4);
          }
        }
      }
      // swimming through thick kelp: slower (and it rustles)
      let dens = 0;
      if (pp && inWater) {
        dens = density(pp.x, pp.z);
        const k = 0.6 * dens;
        if (k > 0) { const s = Math.exp(-k * dt); player.velocity.x *= s; player.velocity.z *= s; }
        stats.slow = k;
        if (dens > 0.5 && !saidSwim && player.say) { saidSwim = true; player.say('Thick kelp. It slows you down a little.', t); }
      } else stats.slow = 0;
      stats.density = dens;
      ensureRustle();
      if (rustle.g) {
        const sp = pp ? Math.hypot(player.velocity.x, player.velocity.y, player.velocity.z) : 0;
        const want = inWater && dive && dive.under ? clamp(sp / 2.5, 0, 1) * dens * 0.16 : boat && boatK > 0 && !(dive && dive.under) ? clamp(Math.abs(boat.speed || 0) / 4, 0, 1) * boatK * 0.09 : 0;   // (or fronds along her planks)
        rustle.level += (want - rustle.level) * Math.min(1, dt * 6);
        rustle.g.gain.setTargetAtTime(rustle.level * (state && state.paused ? 0 : 1), rustle.ctx.currentTime, 0.08);
        rustle.f.frequency.setTargetAtTime(900 + 900 * clamp(sp / 3, 0, 1), rustle.ctx.currentTime, 0.1);
      }

      // the light under the canopy: darker water (on top of dive.js's look for this frame) and fewer of its generic shafts
      const under = !!(dive ? dive.under : SHARED.uw.value.x > 0.5), cam = camera ? camera.position : null;
      const day = clamp(1 - SHARED.night.value, 0, 1) * sm(0.05, 0.4, SHARED.sunDir.value.y);
      stats.cover = 0;
      if (under && cam) {
        const cov = field.cover(cam.x, cam.z) * sm(1.0, 5, -cam.y);
        stats.cover = cov;
        const k = 1 - 0.42 * cov;
        for (const c of SHARED.uwFog.vec) c.multiplyScalar(k);
        if (scene.background && scene.background.isColor) scene.background.multiplyScalar(k);
        if (dive && dive.debug && dive.debug.rays) dive.debug.rays.u.uInt.value *= 1 - 0.85 * sm(0.1, 0.6, field.cover(cam.x, cam.z));
        // our sunbeams: down through the gaps and into the clearings
        const sd = SHARED.sunDir.value;
        shafts.u.uAxis.value.set(-sd.x * 0.75, -Math.sqrt(Math.max(0.05, 1 - 0.5625 * (1 - sd.y * sd.y))), -sd.z * 0.75).normalize();
        shafts.place(cam.x, cam.z);
        shafts.u.uLen.value = clamp(-ground(cam.x, cam.z) * 1.05, 6, 30);
        shafts.u.uInt.value = 0.34 * day * clamp(SHARED.caustic.value.g, 0.3, 1.2);
        shafts.mesh.visible = shafts.u.uInt.value > 0.004;
      } else shafts.mesh.visible = false;

      // life
      if (camera) camera.getWorldDirection(camDir);
      const diving = pm === 'dive' && under;
      const inKelp = pp ? field.zoneK(pp.x, pp.z) > 0.5 && density(pp.x, pp.z) + density(pp.x + 8, pp.z) + density(pp.x - 8, pp.z) > 0.6 : false;
      if (pp) updateCrabs(dt, t, pp.x, pp.y, pp.z);
      updateOtters(dt, t, fx, fz);
      if (pp) updateLife(dt, t, diving, pp.x, pp.y, pp.z, inKelp, camDir);

      // pickups and places
      findPlaces(dt, t);
      near = pp && (pm === 'swim' || pm === 'dive' || pm === 'walk') ? nearestItem(pp) : null;
      if (near && camera) { _v.set(near.x, near.y + 0.6, near.z).project(camera); ui.prompt(_v.z < 1 ? near.label : null, (_v.x + 1) / 2 * innerWidth, (1 - _v.y) / 2 * innerHeight); }
      else ui.prompt(null);
      updateGlints();

      const ms = performance.now() - t0;
      stats.cpuMs = ms; stats.cpuAvg += (ms - stats.cpuAvg) * 0.05;
    },
    /** Push a diver out of the rowboat and the big floor rocks. p: Vector3 (moved in place). */
    collide(p, r = 0.45) {
      if (!kelpOn) return false;
      let moved = false;
      const one = (x, y, z, R) => {
        const dx = p.x - x, dy = p.y - y, dz = p.z - z, rr2 = R + r, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= rr2 * rr2) return;
        const d = Math.sqrt(d2) || 1e-3, push = rr2 - d; p.x += dx / d * push; p.y += dy / d * push; p.z += dz / d * push; moved = true;
      };
      for (const P of props) if (P.state === 'live' && Math.abs(p.x - P.x) < 6 && Math.abs(p.z - P.z) < 6) for (const c of P.cols) one(c[0], c[1], c[2], c[3]);
      const S = KELP.cell, key = Math.floor(p.x / S) * 100003 + Math.floor(p.z / S), c = cells.cells.get(key);
      if (c && c.data) { const A = c.data.cols; for (let o = 0; o < A.length; o += 4) one(A[o], A[o + 1], A[o + 2], A[o + 3]); }
      return moved;
    },
    solidAt(x, y, z) {
      if (!kelpOn) return false;
      const inS = (cx, cy, cz, R) => (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2 < R * R;
      for (const P of props) if (P.state === 'live' && Math.abs(x - P.x) < 6 && Math.abs(z - P.z) < 6) for (const c of P.cols) if (inS(c[0], c[1], c[2], c[3])) return true;
      const S = KELP.cell, c = cells.cells.get(Math.floor(x / S) * 100003 + Math.floor(z / S));
      if (c && c.data) { const A = c.data.cols; for (let o = 0; o < A.length; o += 4) if (inS(A[o], A[o + 1], A[o + 2], A[o + 3])) return true; }
      return false;
    },
    /** Plant anchors near (x, z) for other modules: out gets { x, y (seabed), z, top (canopy height) } per plant. */
    stipesNear(x, z, r, out = []) {
      out.length = 0;
      for (const c of cells.cells.values()) {
        const P = c.data && c.data.pl; if (!P || Math.hypot(c.cx - x, c.cz - z) - HALF_DIAG > r) continue;
        for (let o = 0; o < P.length; o += 6) if (Math.hypot(P[o] - x, P[o + 2] - z) <= r) out.push({ x: P[o], y: P[o + 1], z: P[o + 2], top: P[o + 1] + P[o + 5] });
      }
      return out;
    },
    /** Build everything near (x, z) now (tests and teleports). */
    buildNow(x, z) {
      kelpOn = Math.hypot(x - KZ.x, z - KZ.z) - KZ.r < KELP.far + 40;
      cells.update(x, z, 1e9, true); refill(x, z);
      for (let k = 0; k < 400; k++) { streamProps(x, z); if (!building && !props.some((P) => P.state === 'far' && Math.hypot(P.x - x, P.z - z) < PROP_IN)) break; }
    },
    /** Build times of the last 256 cells: { n, median, p95, max } in ms. */
    cellTimes() { const n = Math.min(cells.n || 0, 256), a = Array.from(cells.ms ? cells.ms.slice(0, n) : []).sort((x, y) => x - y); return { n: cells.n || 0, median: a[n >> 1] || 0, p95: a[Math.floor(n * 0.95)] || 0, max: cells.maxMs }; },
    /** The kelp crabs (tests: tests/anim/island.mjs reads and steers them). */
    crabs, crabMesh: crabIM,
    /** Triangles and draw calls this module shows right now. */
    measure() {
      let tris = 0, calls = 0; const per = {};
      root.traverse((o) => {
        if (!o.isMesh && !o.isPoints) return;
        let vis = o.visible; for (let q = o.parent; q && vis; q = q.parent) vis = q.visible; if (!vis) return;
        if (o.isInstancedMesh && o.count === 0) return;
        const g = o.geometry, base = (g.index ? g.index.count : g.attributes.position.count) / 3, tr = o.isPoints ? 0 : o.isInstancedMesh ? base * o.count : base;
        tris += tr; calls++; per[o.name] = (per[o.name] || 0) + tr;
      });
      stats.tris = tris; stats.drawCalls = calls;
      return { tris, drawCalls: calls, per };
    },
    dispose() {
      offRegion(); if (away) { away.dispose(); away = null; } scene.remove(regionRoot);
      for (const P of props) dropProp(P);
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      for (const m of [mKelp, mSolid, mProp, mCrab, mBass, mOtter, shafts.mesh.material, glint.pts.material]) m.dispose();
      scene.remove(root);
      if (ui.el) { ui.el.toast.remove(); ui.el.prompt.remove(); }
    },
  };
  return api;
}

// =====================================================================================================
// 6. Region forests (Phase 13, task 2.1). A content region's own kelp forest, from its package's `life.kelp` (the shape is in
//    regions/north/kelp.js, Kelp Sound's): the zones it grows in with their depth window, how thick it is, its clearings (data,
//    not searched for), its plants' look and its own animals. The home forest above is untouched by this section: it keeps
//    makeKelpField and its giant kelp, and hashes as before (tests/kelp/region-node.mjs).
//   regionKelpField(groundAt, spec)    the layout, the same shape as makeKelpField's, plus zoneDist(x, z) (m outside the nearest
//                                      zone's edge, negative inside) and the zones
//   createKelpForest(...).region       the current region's forest, built and run by the module (section 5, `away`)
// The plants are the cold north's: oarweed (a stiff stipe with a fingered blade on top) and sugar kelp (a short stipe and one
// long ruffled blade that lies over in the surge), brown and golden, 2 to 4.5 m tall, so a forest on a 12 m bank stands
// well under the surface: nothing at the surface, no drag on a boat. They take the home forest's materials (one program each,
// compiled with the home forest), so a region forest links no program of its own.
// =====================================================================================================
/** A region forest's layout from the seabed and its package's life.kelp (spec). */
export function regionKelpField(groundAt, spec) {
  const G = (x, z) => { const g = groundAt(x, z); return Number.isFinite(g) ? g : -40; };
  const Z = (spec.zones || []).map((q) => ({ id: q.id, x: q.x, z: q.z, r: q.r, d0: q.depth ? q.depth[0] : 6, d1: q.depth ? q.depth[1] : 20 }));
  const edge = spec.edge ?? 140, cl = spec.clump || {}, sc = cl.scale ?? 0.02, lo = cl.lo ?? 0.18, hi = cl.hi ?? 0.6, thick = clamp(spec.density ?? 1, 0, 1);
  const zoneDist = (x, z) => { let d = Infinity; for (let i = 0; i < Z.length; i++) { const q = Z[i], e = Math.hypot(x - q.x, z - q.z) - q.r; if (e < d) d = e; } return d; };
  const zoneK = (x, z) => 1 - sm(-edge, 0, zoneDist(x, z));
  // by zone: inside its edge and in its depth window (soft at both ends)
  function zoneDepthK(x, z, g) {
    let k = 0;
    for (let i = 0; i < Z.length; i++) {
      const q = Z[i], zk = 1 - sm(-edge, 0, Math.hypot(x - q.x, z - q.z) - q.r); if (zk <= k) continue;
      const v = zk * sm(-(q.d0 - 1.5), -(q.d0 + 1), g) * sm(-(q.d1 + 4), -q.d1, g); if (v > k) k = v;
    }
    return k;
  }
  const clumpK = (x, z) => sm(lo, hi, 0.5 + 0.5 * N(x * sc + 11, z * sc - 5) + 0.25 * N(x * 0.06 + 3, z * 0.06));
  const clearings = (spec.clearings || []).map((c) => ({ id: c.id, x: c.x, z: c.z, r: c.r, g: G(c.x, c.z) }));
  const clearK = (x, z) => {
    let k = 1;
    for (let i = 0; i < clearings.length; i++) {
      const c = clearings[i], dx = x - c.x, dz = z - c.z, R = c.r * 1.3;
      if (dx * dx + dz * dz > R * R) continue;
      k *= sm(c.r * 0.75, R, Math.sqrt(dx * dx + dz * dz));
    }
    return k;
  };
  /** 0..1 how thick the forest is at (x, z). */
  function density(x, z, g = null) {
    if (zoneDist(x, z) >= 0) return 0;
    const k = zoneDepthK(x, z, g ?? G(x, z)); if (k <= 0) return 0;
    return thick * k * clumpK(x, z) * clearK(x, z);
  }
  function cover(x, z) { return (density(x, z) * 2 + density(x + 3, z) + density(x - 3, z) + density(x, z + 3) + density(x, z - 3)) / 6; }
  return { clearings, density, cover, clearK, zoneK, zoneDist, ground: G, zones: Z };
}

// The north's kelp colours (a region's spec.look overrides any of them), brightened as the home kit's are for the toon light.
// (brighter than the home kit's: 12 m down in green water the light is low and the red goes first, so these are warmer and lighter
// than the plants' real colour to read brown at a few metres and olive further off)
const REGION_KCOL = { stipeLo: '#5e3e1c', stipeHi: '#966430', bladeLo: '#7e5420', bladeHi: '#d8923a', sugarLo: '#8e5e24', sugarHi: '#e09c42',
  sugarEdge: '#eab460', epiphyte: '#b04a52', epiphyte2: '#8a6a38', hold: '#40321e' };
function regionCols(look = {}) { const o = {}; for (const k in REGION_KCOL) o[k] = C(look[k] || REGION_KCOL[k]).multiplyScalar(1.5); return o; }
// Oarweed, normalised height 1 (the instance scales y to the plant's height), x/z in metres. lod 0 near, 1 mid, 2 far.
// The stipe stands stiff to 60% of the height, red weed growing on it; the blade on top splits into fingers that fan up and out.
// Returns the geometry and the stipe's centre line (normalised, for the crabs).
function oarweedGeo(seed, lod, K) {
  const b = new KB(seed), r = b.rng, HR = 3, tc = new THREE.Color(), tc2 = new THREE.Color(), lines = [];
  const ST = 0.6, dir = r() * TAU;
  if (lod === 0) {   // the holdfast: a squat claw of roots
    const n = 7, top = [0, 0.2 / HR, 0];
    for (let i = 0; i < n; i++) {
      const a0 = i / n * TAU, a1 = (i + 1) / n * TAU, r0 = 0.13 + r() * 0.08, r1 = 0.13 + r() * 0.08;
      b.tri([Math.sin(a0) * r0, -0.06 / HR, Math.cos(a0) * r0], [Math.sin(a1) * r1, -0.06 / HR, Math.cos(a1) * r1], top, tc.copy(K.hold).multiplyScalar(0.8 + r() * 0.35));
    }
  }
  const NS = lod === 0 ? 7 : lod === 1 ? 4 : 2, la = r() * TAU, lean = 0.06 + r() * 0.16, lx = Math.sin(la) * lean, lz = Math.cos(la) * lean, wig = r() * 6, pts = [];
  for (let j = 0; j <= NS; j++) { const s = j / NS; pts.push([lx * s * s + Math.sin(s * 3 + wig) * 0.03 * s, s * ST, lz * s * s + Math.cos(s * 2.5 + wig) * 0.03 * s]); }
  lines.push(pts);
  const hw0 = lod === 0 ? 0.03 : lod === 1 ? 0.045 : 0.1, ribbons = lod === 0 ? 2 : 1;
  for (let rb = 0; rb < ribbons; rb++) for (let j = 0; j < NS; j++) {
    const p0 = pts[j], p1 = pts[j + 1], s0 = j / NS, s1 = (j + 1) / NS, tw0 = dir + rb * Math.PI / 2 + j * 0.3, tw1 = tw0 + 0.3;
    const h0 = hw0 * (1 - 0.35 * s0), h1 = hw0 * (1 - 0.35 * s1);
    tc.copy(K.stipeLo).lerp(K.stipeHi, s0);
    b.quad([p0[0] - Math.cos(tw0) * h0, p0[1], p0[2] + Math.sin(tw0) * h0], [p1[0] - Math.cos(tw1) * h1, p1[1], p1[2] + Math.sin(tw1) * h1],
      [p1[0] + Math.cos(tw1) * h1, p1[1], p1[2] - Math.sin(tw1) * h1], [p0[0] + Math.cos(tw0) * h0, p0[1], p0[2] - Math.sin(tw0) * h0], tc);
  }
  if (lod === 0) for (let i = 0; i < 7; i++) {   // red weed and old growth on the stipe
    const s = 0.12 + 0.72 * r(), f = s * NS, j = Math.min(NS - 1, Math.floor(f)), u = f - j, p0 = pts[j], p1 = pts[j + 1];
    const px = mix(p0[0], p1[0], u), py = mix(p0[1], p1[1], u), pz = mix(p0[2], p1[2], u), a = r() * TAU, sz = 0.06 + r() * 0.06;
    tc.copy(r() < 0.65 ? K.epiphyte : K.epiphyte2).multiplyScalar(0.8 + r() * 0.4);
    for (let k = 0; k < 3; k++) {
      const b0 = a + k * 2.1, b1 = b0 + 0.7;
      b.tri([px, py, pz], [px + Math.sin(b0) * sz, py + sz * 0.6 / HR, pz + Math.cos(b0) * sz], [px + Math.sin(b1) * sz, py + sz * 1.4 / HR, pz + Math.cos(b1) * sz], tc, 0.05, 0.3, 0.3);
    }
  }
  // the blade: a palm at the top of the stipe, splitting into fingers that rise and fan out to the plant's full height
  const top = pts[NS], NF = lod === 0 ? 8 : lod === 1 ? 5 : 3, NG = lod === 0 ? 4 : lod === 1 ? 2 : 1, spread = 1.6;
  if (lod < 2) {
    const qx = Math.cos(dir) * 0.09, qz = -Math.sin(dir) * 0.09, up = 0.08 / HR;
    tc.copy(K.bladeLo);
    b.quad([top[0], top[1] - 0.02 / HR, top[2]], [top[0] + qx, top[1] + up, top[2] + qz], [top[0], top[1] + up * 1.6, top[2]], [top[0] - qx, top[1] + up, top[2] - qz], tc, 0.05, 0.1, 0.15, 0.1);
  }
  for (let f = 0; f < NF; f++) {
    const u = f / (NF - 1) - 0.5, a = dir + u * spread + (r() - 0.5) * 0.2, ex = Math.sin(a), ez = Math.cos(a), wx = Math.cos(a), wz = -Math.sin(a);
    const out = 0.15 + Math.abs(u) * 0.75 + r() * 0.2, Lf = (1 - ST) * (0.82 + r() * 0.18), w0 = (lod === 2 ? 0.16 : 0.075) + r() * 0.025;
    // (the middle fingers stand to the plant's full height; the outer ones rise from the palm, lie over and hang at the tip)
    const hang = Math.abs(u) * 1.5 * (0.7 + r() * 0.5), long = out * (1 + 0.5 * hang);
    const P = (s) => [top[0] + ex * long * Math.pow(s, 0.8), top[1] + 0.05 / HR + Lf * (s - hang * s * s * 0.95), top[2] + ez * long * Math.pow(s, 0.8)];
    for (let g = 0; g < NG; g++) {
      const s0 = g / NG, s1 = (g + 1) / NG, A = P(s0), B = P(s1), wa = w0 * (g ? 1.12 - 0.3 * s0 : 0.72), wb = w0 * (1.12 - 0.3 * s1) * (g === NG - 1 ? 0.3 : 1);   // straps: narrow at the palm, full width along, blunt at the tip
      tc.copy(K.bladeLo).lerp(K.bladeHi, clamp(0.25 + 0.75 * s1 + (r() - 0.5) * 0.15, 0, 1)); tc2.copy(tc).multiplyScalar(0.88);
      const fa = 0.15 + 0.85 * s0, fb = 0.15 + 0.85 * s1;
      b.tri([A[0] - wx * wa, A[1], A[2] - wz * wa], [B[0] - wx * wb, B[1], B[2] - wz * wb], [B[0] + wx * wb, B[1], B[2] + wz * wb], tc, fa, fb, fb);
      b.tri([A[0] - wx * wa, A[1], A[2] - wz * wa], [B[0] + wx * wb, B[1], B[2] + wz * wb], [A[0] + wx * wa, A[1], A[2] + wz * wa], tc2, fa, fb, fa);
    }
  }
  return { geo: b.geometry(), lines };
}
// Sugar kelp: a short stipe and one long blade, narrow at its foot, widest past the middle, rising and lying over to one side;
// a smooth darker band down its middle and paler ruffled edges (near).
function sugarGeo(seed, lod, K) {
  const b = new KB(seed), r = b.rng, tc = new THREE.Color();
  const SH = 0.1, dir = r() * TAU, NB = lod === 0 ? 14 : lod === 1 ? 6 : 3, arc = 0.6 + r() * 0.9, Wm = 0.095 + r() * 0.045, ruf = lod === 0 ? 0.036 : 0.022;
  const dx = Math.sin(dir), dz = Math.cos(dir), sx = Math.cos(dir), sz = -Math.sin(dir), ph = r() * TAU;
  if (lod < 2) {   // the stipe
    const hw = 0.02;
    tc.copy(K.stipeLo); b.quad([-sx * hw, 0, -sz * hw], [-sx * hw * 0.8, SH, -sz * hw * 0.8], [sx * hw * 0.8, SH, sz * hw * 0.8], [sx * hw, 0, sz * hw], tc);
    tc.copy(K.stipeLo).lerp(K.stipeHi, 0.5); b.quad([-dx * hw, 0, -dz * hw], [-dx * hw * 0.8, SH, -dz * hw * 0.8], [dx * hw * 0.8, SH, dz * hw * 0.8], [dx * hw, 0, dz * hw], tc);
  }
  // the centre line rises and lies over (sideways by arc at the tip, its last third bending back down a little), the blade
  // twisting about it by tw over its length
  const tw = (r() - 0.5) * 2.4, sag = 0.06 + r() * 0.06;
  const c = (s) => [dx * arc * s * s, SH + (1 - SH) * s - sag * sm(0.6, 1, s), dz * arc * s * s];
  const w = (s) => Wm * Math.pow(Math.max(0, Math.sin(Math.PI * (0.08 + 0.9 * s))), 0.6);
  const rf = (s, side) => ruf * Math.sin(s * NB * Math.PI + ph + side) * sm(0.05, 0.3, s);   // the ruffle, out of the blade's plane
  const sv = (s) => { const a = dir + tw * s; return [Math.cos(a), -Math.sin(a), Math.sin(a), Math.cos(a)]; };   // side and out-of-plane axes at s
  for (let j = 0; j < NB; j++) {
    const s0 = j / NB, s1 = (j + 1) / NB, A = c(s0), B = c(s1), wa = w(s0), wb = w(s1), fa = 0.1 + 0.9 * s0, fb = 0.1 + 0.9 * s1, V0 = sv(s0), V1 = sv(s1);
    for (const side of [-1, 1]) {
      const band = lod === 0 ? 0.35 : 0;   // the smooth middle band (near only)
      const e0 = [A[0] + V0[0] * side * wa + V0[2] * rf(s0, side), A[1], A[2] + V0[1] * side * wa + V0[3] * rf(s0, side)];
      const e1 = [B[0] + V1[0] * side * wb + V1[2] * rf(s1, side), B[1], B[2] + V1[1] * side * wb + V1[3] * rf(s1, side)];
      const i0 = [A[0] + V0[0] * side * wa * band, A[1], A[2] + V0[1] * side * wa * band], i1 = [B[0] + V1[0] * side * wb * band, B[1], B[2] + V1[1] * side * wb * band];
      tc.copy(K.sugarLo).lerp(K.sugarHi, clamp(0.2 + 0.8 * s1 + (r() - 0.5) * 0.12, 0, 1));
      if (band > 0) {
        b.quad(A, B, i1, i0, tc, fa, fb, fb, fa);
        tc.lerp(K.sugarEdge, 0.45);
        b.quad(i0, i1, e1, e0, tc, fa, fb, fb + 0.1, fa + 0.1);
      } else b.quad(A, B, e1, e0, tc, fa, fb, fb + 0.1, fa + 0.1);
    }
  }
  return { geo: b.geometry(), lines: [] };
}

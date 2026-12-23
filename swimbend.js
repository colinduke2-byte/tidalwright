// Tidewright swim bend (Phase 5, natural animal movement): the parts of an animal's body motion that every swimmer shares.
//
// The spine wave itself lives in the species shader (fishrig.js); this module adds what makes it read as an animal:
//
//   burst and glide   small fish do not beat their tails at one steady strength: a few hard kicks, then the body goes
//                     nearly straight and coasts. The gate is a smooth function of the tail phase alone (so it needs no
//                     extra data, and neighbours with different phases are never in step: a school ripples).
//   turn bend         a swimmer that is turning curves its whole body into the turn (head and tail both toward the
//                     centre of the circle) instead of staying a rigid stick that rotates. The renderer needs the
//                     turn rate per instance (aBend, -1..1); BendTracker works it out from the yaw the code already has.
//
// Everything is vertex shader work on the existing instanced meshes: no new draw calls, no per-frame allocation.
// Used by fishrig.js (shader and defaults per body plan) and by the files that place the animals (sealife.js, schools.js,
// sharks.js, pelagic.js, encounters.js), which only have to write aBend through a BendTracker.
import * as THREE from 'three';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const TAU = Math.PI * 2;

// Burst and glide: per body plan. Fast cruisers (tuna, billfish, sharks, whales) beat steadily; reef fish and most
// schooling fish kick and coast. A species may override it with swim.burst (0 = steady .. 1 = long coasts).
const BURST = { fusiform: 0.75, deep: 0.65, disc: 0.7, elongate: 0.45, seal: 0.5, flatfish: 0.25 };
// Turn bend at full turn rate: how far (in body lengths) the tail swings toward the turn; pivot = where the body stays straight.
const TURN = { fusiform: 0.3, tuna: 0.2, elongate: 0.36, deep: 0.26, disc: 0.2, eel: 0.34, puffer: 0.06, box: 0.04, billfish: 0.2, flatfish: 0.14,
  seahorse: 0.03, shark: 0.27, dolphin: 0.2, whale: 0.16, seal: 0.26, squid: 0.12, octopus: 0.05, cuttlefish: 0.08, cucumber: 0.1 };
const PIVOT = { eel: 0.5, whale: 0.45, dolphin: 0.42, shark: 0.4, seal: 0.4 };
// Arch at full pitch rate (aArch = 1, written by swimpose.js): how far (in body lengths, at one body length from the pivot)
// nose and tail rise in a pull-up and drop in a push-down. Big animals only; small fish keep 0 (they never write aArch).
const ARCH = { whale: 0.1, dolphin: 0.08, shark: 0.06, manta: 0.05, ray: 0.04, turtle: 0, seal: 0.12 };

// Debug and A/B tests: ?nobend in the page URL switches burst and glide and the turn bend off (the spine wave is untouched).
let NOBEND = false; try { NOBEND = typeof location !== 'undefined' && /[?&]nobend\b/.test(location.search); } catch { /* no page: keep the bend on */ }

/** [burst depth, turn bend, pivot, arch] for a resolved species (see fishrig.js resolveSpecies). */
export function bendParams(sp) {
  if (NOBEND) return [0, 0, 0.4, 0];
  const W = sp.swim ?? {}, plan = sp.plan ?? '';
  const arch = W.arch ?? ARCH[plan] ?? (sp.family === 'shark' ? ARCH.shark : 0);
  if (W.mode === 'ray') return [0, clamp(W.turn ?? (plan === 'manta' ? 0.14 : 0.2), 0, 0.6), W.pivot ?? 0.3, arch];   // rays: no burst, a gentle curve of the disc and tail
  if (W.mode === 'still' || W.mode === 'pulse' || W.mode === 'flipper') return [0, 0, 0.4, 0];
  return [clamp(W.burst ?? BURST[plan] ?? 0, 0, 1), clamp(W.turn ?? TURN[plan] ?? 0.1, 0, 0.6), W.pivot ?? PIVOT[plan] ?? 0.35, arch];
}

/** Uniform value for the shader (a fresh Vector4, built once per material). */
export function bendUniform(sp) { const b = bendParams(sp); return new THREE.Vector4(b[0], b[1], b[2], b[3]); }

// GLSL. slGate(phase): 1 = full beat; below 1 = coasting. Written so that it repeats when the phase wraps at 1000 turns
// (encounters.js keeps the phase below 6283.19), so the multipliers have at most three decimals.
export const GLSL_DECL = /* glsl */`
attribute float aBend; attribute float aArch; uniform vec4 uBend;
float slGate(float ph) {
  float g = sin(ph * 0.21 + 1.7 * sin(ph * 0.083));
  return mix(1.0, mix(0.12, 1.3, smoothstep(-0.4, 0.4, g)), uBend.x);
}
float slTurn(float s) { float d = s - uBend.z; return aBend * uBend.y * uLenG * d * d; }
float slArch(float s) { float d = s - uBend.z; return aArch * uBend.w * uLenG * d * d; }
`;

// JS mirror of the spine (fishrig.js slOff and this file's GLSL), for tests: the centreline offset at spine coordinate s,
// [sideways, up] in metres, for the lateral (0) and vertical (1) swim modes. Keep in step with the shader.
// The wave's envelope is u^q (u: 0 where the wave starts, 1 at the tail tip). With q > 2 its slope and curvature both start
// at zero, so the spine curves smoothly out of the stiff front instead of kinking there like a hinge. Thunniform swimmers
// (whales, dolphins: vertical mode) put the motion further aft, in the peduncle and fluke (q = pow + 1).
export function envPow(W) { return W.mode === 'vertical' ? W.pow + 1 : Math.max(W.pow, 2.2); }
export function slEnvelope(W, s) {
  const u = clamp((s - W.start) / (1 - W.start), 0, 1);
  return W.head + (1 - W.head) * Math.pow(u, envPow(W));
}
const spineWave = (sp, s, ph) => sp.swim.amp * sp.length * slEnvelope(sp.swim, s) * Math.sin(ph - TAU * sp.swim.waves * s);
export function spineAt(sp, s, ph, amp = 1, bend = 0, arch = 0) {
  const W = sp.swim, L = sp.length, b = bendParams(sp);
  const g = Math.sin(ph * 0.21 + 1.7 * Math.sin(ph * 0.083)), t = clamp((g + 0.4) / 0.8, 0, 1), sm = t * t * (3 - 2 * t);
  const gate = (1 + (0.12 + 1.18 * sm - 1) * b[0]) * amp;
  const o = W.amp * L * slEnvelope(W, s) * Math.sin(ph - TAU * W.waves * s) * gate, d = s - b[2];
  const turn = bend * b[1] * L * d * d, up = arch * b[3] * L * d * d;
  if (W.mode !== 'vertical') return [o + turn, up];
  // the fluke flick past the peduncle (fishrig.js uTailS)
  const T = sp.tail ?? { kind: 'none' }, s0 = 1 - (T.kind === 'none' ? 0 : T.len), k = sp.family === 'cetacean' ? (W.flick ?? 0.7) : 0;
  const ft = Math.max(s - s0, 0), fs = (spineWave(sp, s0 + 0.01, ph) - spineWave(sp, s0, ph)) * gate / (0.01 * L), c2 = 0.0144;
  return [turn, o + up + k * fs * L * ft * ft * ft / (ft * ft + c2)];
}

/** Turn rate -> smoothed bend in -1..1 for n animals. yaw: radians, positive turns the nose toward +x (left). */
export class BendTracker {
  constructor(n) { this.yaw = new Float32Array(n); this.k = new Float32Array(n); this.seen = new Uint8Array(n); }
  /** Call once per frame per animal; returns the bend to write to aBend. ref: turn rate (rad/s) that bends the body fully. */
  step(i, yaw, dt, ref) {
    if (!this.seen[i]) { this.seen[i] = 1; this.yaw[i] = yaw; this.k[i] = 0; return 0; }
    if (!(dt > 1e-4)) return this.k[i];
    let d = yaw - this.yaw[i]; this.yaw[i] = yaw;
    d -= TAU * Math.round(d / TAU);
    const target = clamp(d / dt / ref, -1, 1);
    this.k[i] += (target - this.k[i]) * Math.min(1, dt * 5);
    return this.k[i];
  }
  /** Forget an animal (it was hidden or teleported), so its next frame starts straight. */
  reset(i) { this.seen[i] = 0; this.k[i] = 0; }
}

/** Turn rate (rad/s) at which an animal of this length bends fully: big animals turn slowly. */
export const turnRef = (length) => clamp(2.6 / Math.sqrt(Math.max(0.05, length)), 0.3, 3);

/** An instanced per-animal attribute for the bend. */
export function bendAttr(n) { const a = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); a.setUsage(THREE.DynamicDrawUsage); return a; }

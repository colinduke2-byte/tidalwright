// Tidewright sharks (Phase 4, agent B): sharks as readable, avoidable danger.
//
//   const sharks = createSharks({ scene, world, ocean, camera, player, boat, state, life, danger, dive?, getFishing? });
//   sharks.update(dt, t)      once per simulated frame, after player.update, fishing.update and life.update
//   sharks.list               the live sharks (read only: kind, x, y, z, state, esc, dist, ...)
//   sharks.counts             running totals for tests and tuning (bumps, bites, steals, jabs, ...)
//   sharks.threat             0..1: how close the nearest shark is to charging (0 = nothing to worry about)
//   sharks.debug              spawn(kind, dist, angle), clear(), force(shark, state), KINDS, census()
//
// The escalation, the same for every dangerous species, each step slower or faster by personality:
//   patrol    a shape at the edge of sight, going about its business
//   curious   it has noticed you and comes in to a wide circle (about 12 m)
//   circling  the circle tightens over half a minute; the back starts to arch, the pectoral fins drop
//   display   it is close (about 5 m), hunched, fins down, tail jerking: a low pulse sounds, the screen edge glows on
//             its side when it is behind you. This lasts about 3 seconds and is the last warning
//   charge    it comes straight in. The first charges only bump (no harm; the tiger shark may tear a fish from the
//             bag). Only a shark that has bumped and still not been answered bites
// What stops it, at any step: looking at it (a nervous shark backs off, a bold one stalls and then backs off), a spear
// jab (left click with the spear: a shark within reach in front of you, or a thrown spear that touches it), leaving the
// water, or swimming into water too shallow for it. A bite always follows a full display, so a player who looks around
// when the pulse starts is never bitten.
// Blood draws them: a speared fish (a close shark may dart in and take it off the spear) and a fish fighting on the rod
// (a shark may circle it and take it, leaving the head, unless it is landed quickly).
//
// Species: grey reef shark (nervous; Lantern Cays and Palm Ring, a rare timid visitor at home), tiger shark (bold, a
// thief; the wreck field), scalloped hammerhead (a school wheeling over the trench; one leaves the column to circle a diver
// and is as nervous as the reef shark: it warns, breaks off when watched, and bites if ignored), great
// white (rare, offshore of Whalebone). Nurse sharks live in reef-life.js and are harmless. Sharks are local to each
// player in co-op (not synced), but a region's patrols run on the game clock, a guest's on the host's day (Phase 12 task 3.3).
// One InstancedMesh per species (built the first time one appears), one draw call each plus the shadow pass; nothing is
// allocated per frame.
import { audio } from './audio.js';
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { zoneAt, isHome, home as homeRegion, life as regionLife } from './region.js';   // Phase 11 (2.5): the current region's zones (the atlas itself at home); Phase 12 (2.2): its patrols
import { FAR_CORAL } from './species/index.js';   // Phase 12 (2.2): the far coral grey reef shark's model (until sealife resolves FAR_CORAL)
import { resolveAll } from './fishrig.js';
import * as SEALIFE from './sealife.js';
import { addHunter } from './lifefloor.js';
import { turnRef } from './swimbend.js';   // the body curves into a turn
import { followPose, POSE } from './swimpose.js';   // drawn pose under per-species rate caps
import { SEA, shapeOf } from './animalwater.js';   // the fin's wake
import { sharedDay } from './net.js';   // Phase 12 (3.3): a co-op guest runs the patrols on the host's day
import { onShift, shiftArray, shiftInstances } from './origin.js';   // Phase 11: the moving origin (places here are local metres)
const SITES = SEALIFE.SITES;

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

const TIP = 1.2;                 // player.js: the spear's point leads its grip by this much
const JAB_REACH = 3.5, JAB_CONE = Math.cos(1.0), JAB_COOL = 0.6;
const WATCH_CONE = Math.cos(0.68), WATCH_DIST = 20;   // "looking at it": within 39 degrees of the view centre
const BITE_LULL = 90;            // after any bite every shark keeps away this long
const DAY = 20 * 60;
const netOf = () => (typeof window !== 'undefined' && window.__tw && window.__tw.net) || null;   // the co-op session, when there is one
// The nervous way of warning and biting, shared by the grey reef shark and the scalloped hammerhead (Colin, 14 December 2026:
// the hammerhead bites too, the same way as the other biting sharks). Long display, two bumps before a bite, breaks off when
// watched, a light bite. Tune here and both change.
const NERVOUS = { displayT: 3.4, needBumps: 2, nerve: 1.1, watchK: -1.1, backEsc: 0.15, afterBump: 0.5, biteDmg: 0.28 };
// How many sharks of a school may leave the column to circle a diver while there is no blood in the water (with blood, any may).
export const SCHOOL_PEEL = 1;

// ---------------------------------------------------------------------------------------------
// Species. Lengths in metres, speeds in m/s, times in seconds.
// ---------------------------------------------------------------------------------------------
export const KINDS = {
  greyreef: {
    id: 'greyreef', sid: 'caribreef', name: 'Caribbean reef shark', a: 'a reef shark', the: 'the reef shark', L: 1.9, max: 3,
    facts: ['Patrols the reef edge at the Lantern Cays and Palm Ring.', 'Nervous: it arches its back and drops its fins before it charges, and breaks off if you look straight at it.'],
    cruise: 1.25, fast: 6.4, turn: 1.7, depth: [-2.2, -9], minWater: 1.6,
    interestT: 24, escTime: 44, ...NERVOUS,
    jabWary: 70, jabsToLeave: 1, thief: 0.6, stealR: 10, bagThief: false, rodP: 0.4, huntT: 16,
    shape: { girth: 1, dorsalH: 0.105, pecL: 0.185, tailUp: 0.215, tailLow: 0.1, snout: 0.9 },
    color: { dorsal: '#6f7672', flank: '#8d948c', belly: '#f1efe8', line: [-0.3, 0.12], tip: ['#17181a', 0.62, 0.8], bars: 0 },
  },
  tiger: {
    id: 'tiger', sid: 'tigershark', name: 'Tiger shark', a: 'a tiger shark', the: 'the tiger shark', L: 3.7, max: 1,
    facts: ['Lives around the wrecks. Bold, and a thief: it rams divers to tear fish from the bag.', 'Staring only stalls it. A spear jab sends it off; two send it away.'],
    cruise: 1.05, fast: 6.2, turn: 1.15, depth: [-4, -17], minWater: 2.4,
    interestT: 15, escTime: 32, displayT: 2.9, needBumps: 1, nerve: 4.5, watchK: 0.12, backEsc: 0.55, afterBump: 0.45,
    jabWary: 38, jabsToLeave: 2, biteDmg: 0.42, thief: 1, stealR: 15, bagThief: true, rodP: 0.8, huntT: 9,
    shape: { girth: 1.2, dorsalH: 0.085, pecL: 0.17, tailUp: 0.25, tailLow: 0.085, snout: 0.55 },
    color: { dorsal: '#5e6a66', flank: '#8b958c', belly: '#efece2', line: [-0.32, 0.2], tip: ['#2a2f30', 0.8, 0.25], bars: 13, barCol: '#39423f' },
  },
  hammerhead: {
    id: 'hammerhead', sid: 'hammerhead', name: 'Scalloped hammerhead', a: 'a hammerhead', the: 'the hammerhead', L: 2.8, max: 8, school: true,
    facts: ['Schools wheel slowly over the trench, 15 to 20 m down.', 'Shy: the column opens around a diver, but one may leave it to circle you. It breaks off if you look at it, and bites if you ignore it.'],
    cruise: 1.15, fast: 5.5, turn: 1.3, depth: [-12, -24], minWater: 8,
    interestT: 40, escTime: 60, ...NERVOUS,
    jabWary: 60, jabsToLeave: 1, thief: 0.25, stealR: 6, bagThief: false, rodP: 0.1, huntT: 20,
    shape: { girth: 0.9, dorsalH: 0.15, pecL: 0.16, tailUp: 0.24, tailLow: 0.1, snout: 0.5, hammer: true },
    color: { dorsal: '#7d7868', flank: '#9c9784', belly: '#f0ece0', line: [-0.3, 0.1], tip: ['#2b2a26', 0.75, 0.35], bars: 0 },
  },
  greatwhite: {
    id: 'greatwhite', sid: 'greatwhite', name: 'Great white shark', a: 'a great white shark', the: 'the great white', L: 4.9, max: 1,
    facts: ['Rare. Seen only in the open water off Whalebone.', 'Its bite takes more than half your health. Watch it, and jab it if it comes close.'],
    cruise: 1.35, fast: 8, turn: 1.0, depth: [-5, -24], minWater: 3.2,
    interestT: 26, escTime: 38, displayT: 3.3, needBumps: 1, nerve: 5, watchK: 0.2, backEsc: 0.5, afterBump: 0.4,
    jabWary: 45, jabsToLeave: 2, biteDmg: 0.55, thief: 0.8, stealR: 11, bagThief: false, rodP: 0.9, huntT: 7,
    shape: { girth: 1.42, dorsalH: 0.115, pecL: 0.2, tailUp: 0.2, tailLow: 0.155, snout: 1.15 },
    color: { dorsal: '#5a626a', flank: '#646d76', belly: '#f4f3ee', line: [-0.16, -0.06], tip: ['#1c1f24', 0.85, 0.3], bars: 0 },
  },
};

// Phase 12 (2.2): the Indo-Pacific grey reef shark of the far coral chain. The reef shark's nervous ways and numbers; it is never
// placed by the census at random, only by a region's patrols (region.js life().sharkPatrols, see patrolPlace below), so it is
// never met at home.
KINDS.greyreefshark = { ...KINDS.greyreef,
  id: 'greyreefshark', sid: 'greyreefshark', name: 'Grey reef shark', a: 'a grey reef shark', the: 'the grey reef shark', max: 8, patrolOnly: true,
  facts: ['Patrols the Blue Edge in the far coral chain, up and down the lip of the wall.', 'Nervous: it arches its back and drops its fins before it charges, and breaks off if you look straight at it.'],
  depth: [-8, -22], minWater: 6 };

// ---------------------------------------------------------------------------------------------
// Geometry: a lofted body, flat fins, heterocercal tail. Nose toward +z, y up. aRig = (s along the spine 0 nose .. 1
// tail tip, h -1 belly .. 1 back (9 = eye), fin tip 0..1, pectoral side -1 / 0 / 1), aPiv = pectoral root (x, y).
// ---------------------------------------------------------------------------------------------
const B_AT = [0, 0.035, 0.09, 0.2, 0.36, 0.52, 0.66, 0.76, 0.81];
const B_W = [0.014, 0.04, 0.056, 0.068, 0.066, 0.052, 0.032, 0.014, 0.008];     // half width / L
const B_T = [0.008, 0.03, 0.05, 0.07, 0.076, 0.062, 0.04, 0.02, 0.013];        // centre to back / L
const B_B = [0.008, 0.024, 0.04, 0.056, 0.058, 0.046, 0.03, 0.017, 0.012];     // centre to belly / L
const RING = 12;
function interp(at, v, t) {
  if (t <= at[0]) return v[0];
  for (let i = 1; i < at.length; i++) if (t <= at[i]) return lerp(v[i - 1], v[i], (t - at[i - 1]) / (at[i] - at[i - 1]));
  return v[v.length - 1];
}

function buildSharkGeometry(K) {
  const L = K.L, Sh = K.shape, G = Sh.girth;
  const pos = [], rig = [], piv = [], idx = [];
  const zOf = (s) => L * (0.45 - s);
  const push = (x, y, z, s, h, tip = 0, side = 0, px = 0, py = 0) => { pos.push(x, y, z); rig.push(s, h, tip, side); piv.push(px, py); return pos.length / 3 - 1; };
  // the head is blunter (tiger) or more pointed (white) by squeezing the first stations
  const headK = (i) => (i === 1 ? lerp(1.35, 0.85, clamp(Sh.snout, 0, 1.2) / 1.2) : i === 2 ? lerp(1.18, 0.95, clamp(Sh.snout, 0, 1.2) / 1.2) : 1);
  const wAt = (i) => B_W[i] * L * G * headK(i) * (Sh.hammer && i < 3 ? 0.8 : 1), tAt = (i) => B_T[i] * L * G * (i < 3 ? lerp(1.15, 0.92, clamp(Sh.snout, 0, 1.2) / 1.2) : 1), bAt = (i) => B_B[i] * L * G;
  const cAt = (i) => (i < 3 ? -0.006 * L * (3 - i) / 3 : i > 6 ? 0.006 * L * (i - 6) : 0);   // snout dips a little, the tail stock lifts toward the upper lobe
  // body rings
  const base = [];
  for (let i = 0; i < B_AT.length; i++) {
    base.push(pos.length / 3);
    const w = wAt(i), t = tAt(i), b = bAt(i), c = cAt(i);
    for (let k = 0; k < RING; k++) {
      const a = (k / RING) * TAU, sx = Math.sin(a), cy = Math.cos(a);
      const y = cy >= 0 ? t * cy : -b * Math.pow(-cy, 0.82);
      push(w * sx * (cy < 0 ? 1 + 0.12 * (1 + cy) : 1), c + y, zOf(B_AT[i]), B_AT[i], cy);
    }
  }
  for (let i = 0; i + 1 < B_AT.length; i++) for (let k = 0; k < RING; k++) {
    const a = base[i] + k, b = base[i] + (k + 1) % RING, c = base[i + 1] + k, d = base[i + 1] + (k + 1) % RING;
    idx.push(a, b, c, b, d, c);
  }
  { // nose and tail-stock caps
    const n = push(0, cAt(0), zOf(0) + 0.012 * L, 0, 0.2);
    for (let k = 0; k < RING; k++) idx.push(n, base[0] + (k + 1) % RING, base[0] + k);
    const e = B_AT.length - 1, m = push(0, cAt(e), zOf(B_AT[e]) - 0.004 * L, B_AT[e], 0.2);
    for (let k = 0; k < RING; k++) idx.push(m, base[e] + k, base[e] + (k + 1) % RING);
  }
  // a flat fin: outline points (u back along the body, v out along `o`), root at (ox, oy, z of s0)
  function fin(s0, ox, oy, o, pts, tris, h, side = 0) {
    const first = pos.length / 3;
    let vmax = 1e-6; for (const p of pts) vmax = Math.max(vmax, Math.abs(p[1]));
    for (const p of pts) push(ox + o[0] * p[1], oy + o[1] * p[1], zOf(s0) - p[0], s0 + p[0] / L, h, Math.abs(p[1]) / vmax, side, ox, oy);
    for (const t of tris) idx.push(first + t[0], first + t[1], first + t[2]);
  }
  const falcate = (r, h, sw) => [[0, -0.01 * L], [r * 0.5 + sw * h * 0.55, h * 0.62], [r * 0.62 + sw * h, h], [r * 0.86 + sw * h * 0.5, h * 0.42], [r, -0.01 * L], [r * 1.16, h * 0.07]];
  const F_TRI = [[0, 1, 4], [1, 3, 4], [1, 2, 3], [4, 3, 5]];
  const topAt = (s) => interp(B_AT, B_T, s) * L * G, botAt = (s) => interp(B_AT, B_B, s) * L * G, widAt = (s) => interp(B_AT, B_W, s) * L * G;
  fin(0.34, 0, topAt(0.36) * 0.9, [0, 1], falcate(0.115 * L, Sh.dorsalH * L, 0.75), F_TRI, 0.95);          // first dorsal
  fin(0.66, 0, topAt(0.68) * 0.9, [0, 1], falcate(0.04 * L, 0.03 * L, 0.9), F_TRI, 0.95);                   // second dorsal
  fin(0.68, 0, -botAt(0.7) * 0.9, [0, -1], falcate(0.04 * L, 0.028 * L, 0.9), F_TRI, 0.6);                  // anal
  for (const sd of [-1, 1]) {
    const e = -0.3, ox = sd * widAt(0.26) * 0.78, oy = -botAt(0.26) * 0.5;
    fin(0.235, ox, oy, [sd * Math.cos(e), Math.sin(e)], falcate(0.085 * L, Sh.pecL * L, 0.95), F_TRI, 0.7, sd);   // pectorals (they droop in the threat display)
    const e2 = -0.75, ox2 = sd * widAt(0.58) * 0.6, oy2 = -botAt(0.58) * 0.75;
    fin(0.56, ox2, oy2, [sd * Math.cos(e2), Math.sin(e2)], falcate(0.05 * L, 0.05 * L, 0.8), F_TRI, 0.6);          // pelvics
  }
  { // tail: long upper lobe, shorter lower lobe, a notch between
    const s0 = 0.795, c = cAt(B_AT.length - 1), up = Sh.tailUp * L, low = Sh.tailLow * L;
    const pts = [[0, 0.016 * L], [up * 0.62, up * 0.6], [up * 0.98, up], [up * 0.8, up * 0.66], [up * 0.36, 0.012 * L], [low * 0.95, -low], [low * 0.4, -low * 0.5], [0, -0.014 * L]];
    fin(s0, 0, c, [0, 1], pts, [[0, 1, 4], [1, 3, 4], [1, 2, 3], [0, 4, 7], [7, 4, 6], [6, 4, 5]], 0.9);
  }
  if (Sh.hammer) { // the cephalofoil: a flat wing across the snout, eyes at its ends
    const X = [-0.135, -0.105, -0.06, 0, 0.06, 0.105, 0.135], sC = 0.05, y0 = cAt(1);
    const first = pos.length / 3, P = 6;
    for (let i = 0; i < X.length; i++) {
      const ax = Math.abs(X[i]) / 0.135, ch = lerp(0.085, 0.045, ax * ax) * L, th = lerp(0.02, 0.009, ax) * L, back = 0.022 * L * ax * ax;
      for (let k = 0; k < P; k++) {
        const a = (k / P) * TAU;
        push(X[i] * L, y0 + Math.sin(a) * th, zOf(sC) - back + Math.cos(a) * ch * 0.5 + 0.012 * L * Math.cos(a * 2) * (1 - ax) * (Math.cos(a) > 0 ? 1 : 0), sC, Math.sin(a) >= 0 ? 0.9 : -0.9);
      }
    }
    for (let i = 0; i + 1 < X.length; i++) for (let k = 0; k < P; k++) {
      const a = first + i * P + k, b = first + i * P + (k + 1) % P, c = first + (i + 1) * P + k, d = first + (i + 1) * P + (k + 1) % P;
      idx.push(a, c, b, b, c, d);
    }
    for (const e of [0, X.length - 1]) { const m = push(X[e] * L * 1.02, y0, zOf(sC) - 0.022 * L, sC, 9); for (let k = 0; k < P; k++) { const a = first + e * P + k, b = first + e * P + (k + 1) % P; if (e === 0) idx.push(m, a, b); else idx.push(m, b, a); } }
  } else { // eyes: small dark studs on the sides of the head
    for (const sd of [-1, 1]) {
      const s = 0.075, r = 0.0065 * L * Math.sqrt(1.7 / L + 0.4), cx = sd * widAt(s) * headK(2) * 0.93, cyy = cAt(2) + topAt(s) * 0.25, cz = zOf(s);
      const c0 = push(cx + sd * r * 0.9, cyy, cz, s, 9), ring = [];
      for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; ring.push(push(cx, cyy + Math.sin(a) * r, cz + Math.cos(a) * r, s, 9)); }
      for (let k = 0; k < 6; k++) { if (sd > 0) idx.push(c0, ring[k], ring[(k + 1) % 6]); else idx.push(c0, ring[(k + 1) % 6], ring[k]); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aRig', new THREE.Float32BufferAttribute(rig, 4));
  geo.setAttribute('aPiv', new THREE.Float32BufferAttribute(piv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), L);
  return geo;
}

const VERT_DECL = /* glsl */`
attribute vec4 aRig; attribute vec2 aPiv; attribute vec4 aPose;
uniform float uShLen;
varying vec3 vShRig;
float shOff(float s, float ph) {
  float e = mix(0.07, 1.0, pow(clamp((s - 0.16) / 0.84, 0.0, 1.0), 1.5));
  return 0.085 * uShLen * e * sin(ph - 5.3 * s);
}`;
const VERT_BODY = /* glsl */`
vShRig = aRig.xyz;
{
  float s = aRig.x, ph = aPose.x, amp = aPose.y, arch = aPose.z, pec = aPose.w;
  if (abs(aRig.w) > 0.5) {                     // pectoral fins drop (threat display): rotate about the root, along the body
    float a = -aRig.w * (pec * 0.95);
    vec2 d = transformed.xy - aPiv; float c = cos(a), sn = sin(a);
    transformed.xy = aPiv + vec2(d.x * c - d.y * sn, d.x * sn + d.y * c);
  }
  float o = shOff(s, ph) * amp;
  float slope = (shOff(s + 0.01, ph) * amp - o) / (0.01 * uShLen);
  transformed.z += transformed.x * slope; transformed.x += o;
  float k = s - 0.4;                           // arched back: the snout lifts a little, the back humps, the tail drops
  transformed.y += arch * uShLen * (0.05 * smoothstep(0.2, 0.0, s) + 0.045 * exp(-k * k * 28.0) - 0.5 * max(k, 0.0) * max(k, 0.0));
}`;
const FRAG_DECL = /* glsl */`
varying vec3 vShRig;
uniform vec3 uShDorsal, uShFlank, uShBelly, uShTipC, uShBarC; uniform vec4 uShLine; uniform vec3 uShTip;
float shAA(float e, float x) { float w = fwidth(x) * 0.7 + 1e-4; return smoothstep(e - w, e + w, x); }`;
const FRAG_BODY = /* glsl */`
{
  float s = vShRig.x, h = vShRig.y;
  vec3 c = mix(uShBelly, uShFlank, shAA(uShLine.x, h));
  c = mix(c, uShDorsal, smoothstep(uShLine.y - 0.12, uShLine.y + 0.3, h));
  if (uShLine.z > 0.5) {                        // tiger bars: dark upright bars on the upper flank, fading toward the tail and with age
    float q = abs(fract(s * uShLine.z + 0.15 * h) - 0.5);
    float bar = (1.0 - shAA(0.16, q)) * smoothstep(-0.25, 0.3, h) * smoothstep(0.16, 0.24, s) * (1.0 - smoothstep(0.8, 0.98, s));
    c = mix(c, uShBarC, bar * 0.6);
  }
  { // gill slits
    float g = (s - uShLine.w) / 0.011;
    float line = (1.0 - shAA(0.2, abs(fract(g) - 0.5))) * step(0.0, g) * step(g, 5.0) * (1.0 - smoothstep(0.3, 0.5, abs(h + 0.05)));
    c *= 1.0 - 0.45 * line;
  }
  c = mix(c, uShTipC, smoothstep(uShTip.x, uShTip.x + 0.1, vShRig.z) * uShTip.y);
  if (h > 5.0) c = vec3(0.015, 0.015, 0.02);
  diffuseColor.rgb = c;
}`;

function buildSharkMesh(K) {
  const geo = buildSharkGeometry(K);
  const pose = new THREE.InstancedBufferAttribute(new Float32Array(K.max * 4), 4); pose.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aPose', pose);
  const C = K.color, col = (h) => new THREE.Color(h);
  const u = {
    uShLen: { value: K.L }, uShDorsal: { value: col(C.dorsal) }, uShFlank: { value: col(C.flank) }, uShBelly: { value: col(C.belly) },
    uShTipC: { value: col(C.tip[0]) }, uShBarC: { value: col(C.barCol ?? '#000000') },
    uShLine: { value: new THREE.Vector4(C.line[0], C.line[1], C.bars, 0.2) }, uShTip: { value: new THREE.Vector3(C.tip[1], C.tip[2], 0) },
  };
  const inject = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_DECL}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
  };
  const mat = makeToonMaterial({ side: THREE.DoubleSide, key: 'shark',
    onShader: (sh) => { inject(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_DECL}`).replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_BODY}`); } });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = inject; depth.customProgramCacheKey = () => 'shark-depth';
  const mesh = new THREE.InstancedMesh(geo, mat, K.max);
  mesh.customDepthMaterial = depth; mesh.castShadow = true; mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.name = 'shark-' + K.id;
  return mesh;
}

// The species pipeline's own model (species/*.js through fishrig.js), so the shark the player meets is the one in the
// encyclopedia. The threat pose is added to its swim shader: aShk = (arch, pectoral droop) per instance.
const SP_DECL = /* glsl */`attribute vec2 aShk;`;
const SP_BODY = /* glsl */`
{
  float shS = aRig.x, shK = shS - 0.4;
  if (aRig.y > 1.5 && aRig.y < 2.5) {          // the pectoral fins drop: rotate about the root, along the body
    float shA = (aRig.z >= 0.0 ? -1.0 : 1.0) * aShk.y * 0.95, shC = cos(shA), shN = sin(shA);
    vec2 shD = transformed.xy - aRig.zw;
    transformed.xy = aRig.zw + vec2(shD.x * shC - shD.y * shN, shD.x * shN + shD.y * shC);
  }
  transformed.y += aShk.x * uLenG * (0.05 * smoothstep(0.2, 0.0, shS) + 0.04 * exp(-shK * shK * 28.0) - 0.36 * max(shK, 0.0) * max(shK, 0.0));
}
#include <project_vertex>`;
function buildDataMesh(K, sp) {
  const mesh = SEALIFE.buildSpeciesMesh(sp, K.max);
  const pose = new THREE.InstancedBufferAttribute(new Float32Array(K.max * 2), 2); pose.setUsage(THREE.DynamicDrawUsage);
  mesh.geometry.setAttribute('aShk', pose);
  for (const m of [mesh.material, mesh.customDepthMaterial]) {
    if (!m) continue;
    const before = m.onBeforeCompile, key = m.customProgramCacheKey ? m.customProgramCacheKey() : m.type;
    m.onBeforeCompile = (sh, r) => {
      before.call(m, sh, r);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${SP_DECL}`).replace('#include <project_vertex>', SP_BODY);
    };
    m.customProgramCacheKey = () => key + '-shark';
  }
  mesh.castShadow = true; mesh.count = 0; mesh.visible = false; mesh.name = 'shark-' + K.id;
  mesh.userData.data = true; mesh.userData.len = sp.length;
  return mesh;
}

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash2(a, b) { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// ---------------------------------------------------------------------------------------------
// Where sharks live. census(x, z, clock seconds, groundAt, out) -> wanted count per species at that spot.
// The "sometimes" areas roll once per time slot from the game clock, so a quiet spell and a visit both last a while.
// ---------------------------------------------------------------------------------------------
const WHALEBONE = homeRegion().atlas.islands.find((I) => I.id === 'whalebone');   // the home sea's great white ground (home only)
export const HOME_VISIT = { period: 300, chance: 0.05 };       // a lone, timid grey reef shark is near home 5% of the time
export function census(x, z, clock, groundAt, out) {
  out.greyreef = 0; out.tiger = 0; out.hammerhead = 0; out.greatwhite = 0; out.greyreefshark = 0; out.timid = false; out.area = '';
  const Z = zoneAt(x, z), g = groundAt(x, z);
  const roll = (key, period, chance) => hash2(Math.floor(clock / period), key) < chance;
  if (Z.id === 'reef-cays') { out.greyreef = 3; out.area = 'cays'; }
  else if (Z.id === 'reef-atoll') { out.greyreef = 2; out.area = 'atoll'; }
  else if (Z.id === 'reef-home') { out.area = 'home'; if (roll(11, HOME_VISIT.period, HOME_VISIT.chance)) { out.greyreef = 1; out.timid = true; } }
  if (Z.kind === 'wreck' && SEALIFE.livesHere(KINDS.tiger.sid)) {   // (Phase 13 fix: a wreck zone's tiger shark only where the region lists it)
    out.area = 'wrecks';
    let near = false; for (const W of SITES.wreck) if (Math.hypot(W.x - x, W.z - z) < 150) near = true;
    if (near || roll(23, 240, 0.4)) out.tiger = 1;
  }
  if (Z.id === 'deep-north' && g < -45) { out.area = 'trench'; if (roll(37, 600, 0.75)) out.hammerhead = 7; }
  if (WHALEBONE && isHome()) {
    const d = Math.hypot(x - WHALEBONE.x, z - WHALEBONE.z);
    if (d > WHALEBONE.r + 120 && d < 2400 && g < -14) { if (!out.area) out.area = 'whalebone'; if (roll(53, 300, 0.3)) out.greatwhite = 1; }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Phase 12 (2.2): patrols. A region's life table may name sharks that patrol a line (life.sharkPatrols: [{ id, kind, line: [{ x,
// z }], n, beat (m), speed (m/s), sway (m), depth: [top, bottom], seed }]). Shark i of n keeps a beat of `beat` metres centred
// at (i + 0.5) / n of the line and swims it up and down at `speed`; where it is on its beat is a function of the game clock
// alone, so every player in co-op sees each patrolling shark at the same place (it leaves its beat only to come and look at a
// diver, and goes back to it after). The census puts a shark in the water when its place is within PATROL_NEAR of the player.
// ---------------------------------------------------------------------------------------------
export const PATROL_NEAR = 110;
const lines = new WeakMap();
function lineOf(P) {
  let L = lines.get(P);
  if (!L) {
    const pts = P.line || [], cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    L = { pts, cum, len: cum[cum.length - 1] || 0 }; lines.set(P, L);
  }
  return L;
}
/** Where shark i of patrol P is at game clock `clock` (s): out { x, z, y, yaw, along }. */
export function patrolPlace(P, i, clock, out = {}) {
  const L = lineOf(P), n = Math.max(1, P.n | 0), B = Math.min((P.beat || 600) / 2, L.len / 2), v = P.speed || 1;
  const h = hash2((P.seed | 0) + 101, i), c = clamp(L.len * (i + 0.5) / n, B, L.len - B);
  const u = (((clock * v) / (4 * Math.max(B, 1)) + h) % 1 + 1) % 1, tri = u < 0.5 ? 4 * u - 1 : 3 - 4 * u, dir = u < 0.5 ? 1 : -1;
  let along = clamp(c + B * tri, 0, L.len), k = 1;
  while (k < L.cum.length - 1 && L.cum[k] < along) k++;
  const a = L.pts[k - 1] || { x: 0, z: 0 }, b = L.pts[k] || a, seg = Math.max(1e-6, (L.cum[k] ?? 0) - (L.cum[k - 1] ?? 0)), f = clamp((along - (L.cum[k - 1] ?? 0)) / seg, 0, 1);
  const tx = (b.x - a.x) / seg, tz = (b.z - a.z) / seg, sw = (P.sway || 0) * Math.sin(clock * 0.011 + h * TAU);
  out.x = lerp(a.x, b.x, f) + tz * sw; out.z = lerp(a.z, b.z, f) - tx * sw;
  const D = P.depth || [-8, -20]; out.y = lerp(D[0], D[1], hash2((P.seed | 0) + 211, i));
  out.yaw = Math.atan2(tx * dir, tz * dir); out.along = along;
  return out;
}
const _pp = {};
/** The slots of the current region's patrols whose place is within `near` m of (x, z) at `clock`: [[P, i], ...]. */
export function patrolsNear(x, z, clock, near = PATROL_NEAR) {
  const L = regionLife(), out = [];
  if (!L || !Array.isArray(L.sharkPatrols)) return out;
  for (const P of L.sharkPatrols) {
    if (!KINDS[P.kind] || !Array.isArray(P.line) || P.line.length < 2) continue;
    for (let i = 0; i < (P.n | 0); i++) { patrolPlace(P, i, clock, _pp); if (Math.hypot(_pp.x - x, _pp.z - z) < near) out.push([P, i]); }
  }
  return out;
}
let farResolved = null;
function farSpecies(id) {
  try { farResolved ??= new Map(resolveAll(FAR_CORAL).map((sp) => [sp.id, sp])); } catch (e) { farResolved = new Map(); }
  return farResolved.get(id) ?? null;
}

// ---------------------------------------------------------------------------------------------
export function createSharks({ scene, world, ocean = null, camera, player, boat = null, state = null, life = null, danger = null, dive = null, getFishing = () => null, seed = 4242 }) {
  const rnd = mulberry32(seed);
  const root = new THREE.Group(); root.name = 'sharks'; scene.add(root);
  const meshes = {};                      // kind id -> InstancedMesh (built on first use)
  const list = [];                        // live sharks
  const pool = [];
  const counts = { spawned: 0, curious: 0, displays: 0, charges: 0, bumps: 0, bites: 0, steals: 0, bagSteals: 0, rodSteals: 0, jabs: 0, facedDown: 0, shallowEscapes: 0 };
  const want = { greyreef: 0, tiger: 0, hammerhead: 0, greatwhite: 0, timid: false, area: '' };
  const G = { censusT: 0, aggr: null, aggrCool: 0, lull: 0, jabCool: 0, blood: 0, bx: 0, by: 0, bz: 0, hadHit: false, throwHit: false, wasFight: false, edgeT: 0,
    pulseT: 0, threat: 0, said: {}, sight: {}, t: 0, school: { x: 0, z: 0, a: 0, y: -16, has: false }, homeSeen: 0, enabled: true };
  const _fwd = new THREE.Vector3(), _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _s = new THREE.Vector3(), _p = new THREE.Vector3();
  const fish = { x: 0, y: 0, z: 0 };

  // ---------------- small effects: blood in the water ----------------
  const BLOOD_N = 40;
  const blood = (() => {
    const geo = new THREE.BufferGeometry(), P = new Float32Array(BLOOD_N * 3), V = new Float32Array(BLOOD_N * 3), life_ = new Float32Array(BLOOD_N);
    for (let i = 0; i < BLOOD_N; i++) P[i * 3 + 1] = -999;
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    let tex = null;
    if (globalThis.document) {
      const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
      const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 32, 32); tex = new THREE.CanvasTexture(c);
    }
    const mat = new THREE.PointsMaterial({ color: '#6e1414', size: 0.9, map: tex, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true, fog: false });
    const pts = new THREE.Points(geo, mat); pts.name = 'shark-blood'; pts.visible = false; pts.frustumCulled = false; pts.renderOrder = 5; root.add(pts);
    let next = 0, alive = 0;
    return {
      pts,
      shift(dx, dz) { shiftArray(P, dx, dz); geo.attributes.position.needsUpdate = true; },
      puff(x, y, z, n, spread) {
        for (let k = 0; k < n; k++) {
          const i = next; next = (next + 1) % BLOOD_N;
          P[i * 3] = x + (rnd() - 0.5) * spread; P[i * 3 + 1] = y + (rnd() - 0.5) * spread; P[i * 3 + 2] = z + (rnd() - 0.5) * spread;
          V[i * 3] = (rnd() - 0.5) * 0.5; V[i * 3 + 1] = (rnd() - 0.3) * 0.25; V[i * 3 + 2] = (rnd() - 0.5) * 0.5; life_[i] = 5 + rnd() * 4;
        }
        pts.visible = true; alive = 9;
      },
      update(dt) {
        if (!pts.visible) return;
        alive -= dt; if (alive <= 0) { pts.visible = false; for (let i = 0; i < BLOOD_N; i++) P[i * 3 + 1] = -999; geo.attributes.position.needsUpdate = true; return; }
        for (let i = 0; i < BLOOD_N; i++) {
          if (life_[i] <= 0) continue;
          life_[i] -= dt; if (life_[i] <= 0) { P[i * 3 + 1] = -999; continue; }
          const k = Math.exp(-dt * 0.9); V[i * 3] *= k; V[i * 3 + 1] *= k; V[i * 3 + 2] *= k;
          P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] = Math.min(-0.1, P[i * 3 + 1] + V[i * 3 + 1] * dt); P[i * 3 + 2] += V[i * 3 + 2] * dt;
        }
        mat.opacity = 0.55 * clamp(alive / 3, 0, 1);
        geo.attributes.position.needsUpdate = true;
      },
    };
  })();

  // ---------------- screen-edge indicator ----------------
  let edge = null; const edgeCache = { key: '' };
  if (globalThis.document) {
    edge = document.createElement('div'); edge.id = 'twSharkEdge';
    edge.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:35;opacity:0;transition:opacity .25s;';
    document.body.appendChild(edge);
  }
  function setEdge(px, py, a) {
    if (!edge) return;
    const key = a <= 0 ? '' : `${Math.round(px / 4) * 4}|${Math.round(py / 4) * 4}|${Math.round(a * 10)}`;
    if (key === edgeCache.key) return;
    edgeCache.key = key;
    if (a <= 0) { edge.style.opacity = '0'; return; }
    edge.style.background = `radial-gradient(ellipse 30% 46% at ${Math.round(px / 4) * 4}% ${Math.round(py / 4) * 4}%, rgba(255,92,56,0.98) 0%, rgba(255,110,72,0.6) 42%, rgba(255,120,84,0) 100%)`;   // (integration: was too faint to notice)
    edge.style.opacity = (Math.round(a * 10) / 10).toFixed(1);
  }

  // ---------------- sound cues (the dive module's audio context when there is one) ----------------
  const snd = (() => {
    if (dive?.audio) audio.attachDive(dive.audio);   // dive.js plays through the shared master; its mute flag follows the master's
    const ctxOf = () => audio.ctx;   // the shared context (null before the first click or key)
    const ok = () => { const c = ctxOf(); return !!c && c.state === 'running' && !audio.muted; };
    const vol = () => 1;   // the master bus carries the player's volume
    // every cue goes through one small bus per context: a gentle lowpass (it is heard through water) and a soft limiter, so a bite on top of a rush cannot clip
    const buses = new WeakMap(), noiseOf = new WeakMap();
    function bus(c) {
      let b = buses.get(c);
      if (!b) {
        const lp = c.createBiquadFilter(), g = c.createGain(), lim = c.createDynamicsCompressor();
        lp.type = 'lowpass'; lp.frequency.value = 2200; lp.Q.value = 0.5; g.gain.value = 0.7;
        lim.threshold.value = -12; lim.knee.value = 8; lim.ratio.value = 8; lim.attack.value = 0.004; lim.release.value = 0.15;
        lp.connect(g); g.connect(lim); lim.connect(audio.out);
        buses.set(c, b = lp);
      }
      return b;
    }
    function noiseBuf(c) {   // one shared buffer per context (it used to be allocated for every cue)
      let b = noiseOf.get(c);
      if (!b) { const n = Math.floor(c.sampleRate * 1.5); b = c.createBuffer(1, n, c.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; noiseOf.set(c, b); }
      return b;
    }
    function tone(at, f0, f1, dur, gain, type = 'sine') {
      const c = ctxOf(), o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur);
      g.gain.value = 0; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain * vol(), at + dur * 0.2); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      let out = bus(c);
      if (type === 'sawtooth' || type === 'square') {   // a raw saw is buzzy: take the top off and let the filter follow the pitch
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6;
        lp.frequency.setValueAtTime(f0 * 2.2, at); lp.frequency.exponentialRampToValueAtTime(Math.max(60, f1 * 2.2), at + dur);
        lp.connect(out); out = lp;
      }
      o.connect(g); g.connect(out); o.start(at); o.stop(at + dur + 0.03);
      if (type === 'sine' && f0 < 140) {   // a note under 120 Hz is felt more than heard (laptop and phone speakers drop it): an octave above, quieter, makes it audible
        const h = c.createOscillator(), hg = c.createGain();
        h.type = 'sine'; h.frequency.setValueAtTime(f0 * 2, at); h.frequency.exponentialRampToValueAtTime(Math.max(40, f1 * 2), at + dur);
        hg.gain.value = 0; hg.gain.setValueAtTime(0.0001, at); hg.gain.exponentialRampToValueAtTime(gain * vol() * 0.35, at + dur * 0.2); hg.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        h.connect(hg); hg.connect(out); h.start(at); h.stop(at + dur + 0.03);
      }
    }
    function noise(at, dur, f, gain) {   // filtered noise with a soft attack and an exponential tail (it used to be a raw white burst with a linear fade)
      const c = ctxOf(), s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(), att = Math.min(0.02, dur * 0.2);
      s.buffer = noiseBuf(c); fl.type = 'lowpass'; fl.frequency.setValueAtTime(f, at); fl.frequency.exponentialRampToValueAtTime(Math.max(120, f * 0.45), at + dur); fl.Q.value = 0.5;
      g.gain.value = 0; g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(gain * vol() * 0.8, at + att); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      s.connect(fl); fl.connect(g); g.connect(bus(c)); s.start(at, Math.random() * 0.8, dur + 0.05);
    }
    const A = { played: 0, last: '' };
    const play = (name, fn) => { A.last = name; A.played++; if (!ok()) return; try { fn(ctxOf().currentTime + 0.02); } catch (e) { /* sound is a nicety */ } };
    A.notice = () => play('notice', (t0) => { tone(t0, 98, 92, 0.9, 0.09); tone(t0 + 0.45, 104, 98, 1.0, 0.08); });               // two low notes a semitone apart: something is here
    A.pulse = (k) => play('pulse', (t0) => { tone(t0, 58, 44, 0.16, 0.2 + 0.14 * k); tone(t0 + 0.17, 52, 40, 0.18, 0.13 + 0.1 * k); });   // the warning pulse, quicker as it gets closer to charging
    A.rush = () => play('rush', (t0) => { tone(t0, 70, 240, 0.55, 0.16, 'sawtooth'); noise(t0, 0.5, 700, 0.12); });
    A.thud = () => play('thud', (t0) => { tone(t0, 90, 38, 0.22, 0.4); noise(t0, 0.12, 300, 0.25); });
    A.bite = () => play('bite', (t0) => { tone(t0, 120, 34, 0.3, 0.45); noise(t0, 0.3, 1400, 0.35); noise(t0 + 0.12, 0.25, 900, 0.25); });
    A.flinch = () => play('flinch', (t0) => { tone(t0, 220, 120, 0.12, 0.14, 'triangle'); noise(t0, 0.18, 1800, 0.1); });
    return A;
  })();

  function say(key, text, gap = 20) {
    const last = G.said[key];
    if (last != null && G.t - last < gap) return;
    G.said[key] = G.t; player.say(text, G.t);
  }

  // ---------------- sharks ----------------
  function meshFor(K) {
    if (!meshes[K.id]) {
      const sp = SEALIFE.speciesById?.(K.sid) ?? farSpecies(K.sid);   // the species data; the built-in model stands in when it is missing
      let m = null;
      if (sp && SEALIFE.buildSpeciesMesh) { try { m = buildDataMesh(K, sp); K.name = sp.name ?? K.name; } catch (e) { console.warn(`Shark model for ${K.sid} failed (${e.message}); using the built-in one.`); } }
      meshes[K.id] = m ?? buildSharkMesh(K); root.add(meshes[K.id]);
      meshes[K.id].userData.shape = m && sp ? shapeOf(sp) : null;   // (animalwater.js: the fin's wake)
    }
    return meshes[K.id];
  }
  function newShark() {
    return pool.pop() ?? { K: null, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 0, phase: 0, amp: 1, arch: 0, pec: 0, scale: 1, state: 'patrol', st: 0,
      hx: 0, hz: 0, hr: 20, dir: 1, rad: 14, radOff: 0, yOff: 0, interest: 0, esc: 0, bumps: 0, wary: 0, jabs: 0, nerveT: 0, dispT: 0, leaveT: 0, watchedT: 0, dist: 99, deepX: 0, deepZ: 0,
      timid: false, slot: 0, huntT: 0, flinch: 0, watched: false, gone: false, facedDowns: 0, vx: 0, vz: 0, pyaw: NaN, bend: 0 };
  }
  const waterOK = (K, x, z) => world.groundAt(x, z) < -(K.minWater + 0.6);
  function spawn(K, px, pz, dist0, ang = null, timid = false) {
    let x = 0, z = 0, found = false;
    camera.getWorldDirection(_fwd);
    const back = Math.atan2(-_fwd.x, -_fwd.z);
    for (let k = 0; k < 14 && !found; k++) {
      const a = ang ?? (k < 6 ? back + (rnd() - 0.5) * 2.4 : rnd() * TAU), d = dist0 * (0.85 + rnd() * 0.3) * (ang != null ? 1 : 1 + k * 0.04);
      x = px + Math.sin(a) * d; z = pz + Math.cos(a) * d; found = waterOK(K, x, z);
      if (ang != null) break;
    }
    if (!found) return null;
    const s = newShark();
    s.K = K; s.x = x; s.z = z; s.yaw = rnd() * TAU; s.pitch = 0; s.roll = 0; s.speed = K.cruise; s.phase = rnd() * TAU; s.amp = 1; s.arch = 0; s.pec = 0;
    s.scale = 0.9 + rnd() * 0.2; s.state = 'patrol'; s.st = 0; s.hx = x; s.hz = z; s.hr = 12 + rnd() * 10; s.dir = rnd() < 0.5 ? -1 : 1; s.rad = 14; s.radOff = 0; s.yOff = (rnd() - 0.5) * 2;
    s.interest = 0; s.esc = 0; s.bumps = 0; s.wary = 0; s.jabs = 0; s.nerveT = 0; s.dispT = 0; s.leaveT = 0; s.watchedT = 0; s.dist = dist0; s.deepX = x; s.deepZ = z;
    s.timid = timid; s.huntT = 0; s.flinch = 0; s.watched = false; s.gone = false; s.facedDowns = 0; s.slot = 0; s.pyaw = NaN; s.bend = 0;
    s.patrol = null; s.pslot = -1;   // (Phase 12: set by the census for a patrolling shark)
    s.draw = undefined; s.ppitch = undefined; s.archP = 0;   // drawn pose (render only) starts from the spawn pose
    const g = world.groundAt(x, z);
    s.y = clamp(lerp(K.depth[0], K.depth[1], rnd()), g + 1 + K.L * 0.15, -0.6 - K.L * 0.08);
    let n = 0; for (const o of list) if (o.K === K) { n++; s.slot = Math.max(s.slot, o.slot + 1); }
    s.radOff = n * 2.4;
    list.push(s); counts.spawned++;
    return s;
  }
  function remove(s) {
    const i = list.indexOf(s); if (i < 0) return;
    list[i] = list[list.length - 1]; list.pop();
    if (G.aggr === s) { G.aggr = null; G.aggrCool = 2; }
    s.gone = true; pool.push(s);
  }
  function release(s, cool) { if (G.aggr === s) { G.aggr = null; G.aggrCool = Math.max(G.aggrCool, cool); } }
  function setState(s, name) { s.state = name; s.st = 0; }
  // how many of a school are away from the column (circling, warning, charging, fleeing ...) or back in it but still wary (sent
  // off, stared down or done biting): the next one waits until that one's wary time is over
  function outOfSchool(K) { let n = 0; for (let i = 0; i < list.length; i++) { const o = list[i]; if (o.K === K && (o.state !== 'patrol' || o.wary > 0)) n++; } return n; }
  function sendOff(s, wary) {
    s.wary = Math.max(s.wary, wary); s.esc = 0; s.interest = 0; s.bumps = Math.max(0, s.bumps - 1); s.nerveT = 0; s.dispT = 0;
    release(s, 5); setState(s, 'flee');
  }

  // steer toward (tx, ty, tz) at speed sp; returns nothing, moves the shark
  function swim(s, tx, ty, tz, sp, turn, dt) {
    const K = s.K;
    // water too shallow ahead: turn back toward the last deep water it knew
    const ax = s.x + Math.sin(s.yaw) * (1.5 + K.L * 0.5), az = s.z + Math.cos(s.yaw) * (1.5 + K.L * 0.5);
    const gA = world.groundAt(ax, az), g = world.groundAt(s.x, s.z);
    let shallow = false;
    if (gA > -K.minWater) { tx = s.deepX; tz = s.deepZ; turn = Math.max(turn, 2.6); shallow = true; }
    else if (g < -K.minWater - 0.8) { s.deepX = s.x; s.deepZ = s.z; }
    const dy = wrap(Math.atan2(tx - s.x, tz - s.z) - s.yaw), mt = turn * dt;
    const d = clamp(dy, -mt, mt); s.yaw = wrap(s.yaw + d);
    s.roll += (clamp(-dy, -1, 1) * 0.3 * Math.min(1, s.speed / K.cruise) - s.roll) * damp(2.5, dt);
    s.speed += (sp * (shallow && Math.abs(dy) > 1 ? 0.5 : 1) - s.speed) * damp(sp > s.speed ? 2.6 : 1.4, dt);
    s.vx = Math.sin(s.yaw) * s.speed; s.vz = Math.cos(s.yaw) * s.speed;
    s.x += s.vx * dt; s.z += s.vz * dt;
    addHunter(s.x, s.y, s.z, s.vx, s.vz, 2.6 + K.L * 2.0);   // small fish part round it (lifefloor.js)
    // highest it swims: back awash, so the dorsal fin cuts the surface
    const sea = ocean && s.y > -1.6 ? ocean.heightAt(s.x, s.z, G.t) : 0;
    const lo = Math.max(g, gA) + 0.45 + K.L * 0.12, hi = sea - 0.07 * K.L * K.shape.girth * s.scale;
    const yT = clamp(ty, Math.min(lo, hi), hi), vmax = 0.3 + 0.4 * s.speed;
    const vy = clamp((yT - s.y) * 1.1, -vmax, vmax);
    s.y += vy * dt; if (s.y < lo && lo < hi) s.y += (lo - s.y) * damp(4, dt);
    s.pitch += (Math.atan2(vy, Math.max(0.6, s.speed)) - s.pitch) * damp(3, dt);
    return shallow;
  }
  // a point ahead on a circle of radius r around (cx, cz), going the shark's way round
  function orbitPoint(s, cx, cz, r, out) {
    const a = Math.atan2(s.x - cx, s.z - cz) + s.dir * clamp(s.K.L * 0.9 / Math.max(r, 2), 0.35, 0.9);
    out.x = cx + Math.sin(a) * r; out.z = cz + Math.cos(a) * r; return out;
  }

  function spearState() { return player.spearApi?.spear ?? player.debug?.spear ?? null; }   // (agent Y: player.spearApi is the spear's public face)
  function onJab(s) {
    counts.jabs++; s.jabs++; s.flinch = 1; snd.flinch();
    const leave = s.jabs >= s.K.jabsToLeave;
    sendOff(s, leave ? s.K.jabWary + 80 : s.K.jabWary);
    if (leave) s.jabs = 0;
    say('jab', leave ? `That was enough for ${s.K.the}. It is leaving.` : `${cap(s.K.the)} flinched away. It may come back.`, 4);
    if (life?.scare) life.scare(s.x, s.y, s.z, 5, 3);
  }

  // avoid.js: how far shark s is drawn from where its script has it (index.html passes avoid.offsetOf)
  let drawnOff = null; const _so = [0, 0, 0], _no = [0, 0, 0];
  const drawnShift = (s) => (drawnOff && s.dmesh && drawnOff(s.dmesh, s.dslot, _so) ? _so : _no);
  const PT = { x: 0, z: 0 };
  function updateShark(s, dt, t, P) {
    const K = s.K;
    s.st += dt; if (s.wary > 0) s.wary -= dt; if (s.flinch > 0) s.flinch = Math.max(0, s.flinch - dt * 2.5);
    const dx = s.x - P.x, dy = s.y - P.y, dz = s.z - P.z, dist = Math.hypot(dx, dy, dz), hd = Math.hypot(dx, dz);
    s.dist = dist;
    // is the player looking at it?
    _v.set(s.x - camera.position.x, s.y - camera.position.y, s.z - camera.position.z);
    const cl = _v.length() || 1;
    s.watched = P.wet && dist < WATCH_DIST && (_v.x * _fwd.x + _v.y * _fwd.y + _v.z * _fwd.z) / cl > WATCH_CONE;
    s.watchedT = s.watched ? s.watchedT + dt : 0;
    if (s.watched && dist < 16 && state?.emit && G.t - (G.sight[K.sid] ?? -1e9) > 90) { G.sight[K.sid] = G.t; state.emit('sighting', K.sid); }   // journal.js: seen
    const truce = G.lull > 0 || (danger && (danger.grace > 0 || danger.blackedOut));
    const harmless = K.harmless || s.timid;
    let archT = 0, beat = 1;

    if (s.state === 'patrol') {
      if (K.school) {
        // the school wheels round a centre; each shark keeps its place in the column
        const S = G.school, R = 20 + (s.slot % 3) * 3.2, a = S.a - s.dir * 0 - s.slot * 0.2;
        let tx = S.x + Math.sin(a + 0.35) * R, tz = S.z + Math.cos(a + 0.35) * R;
        if (P.wet && dist < 7) { tx += (dx / (hd || 1)) * 8; tz += (dz / (hd || 1)) * 8; }   // shy: the column opens around a diver
        swim(s, tx, S.y + ((s.slot * 7) % 5 - 2) * 0.9, tz, K.cruise * (1 + 0.25 * Math.sin(s.slot * 1.7)) * (hd > 60 ? 1.5 : 1), K.turn, dt);
      } else if (s.patrol) {   // Phase 12 (2.2): along its beat, a few seconds behind where the clock has it, hurrying if it fell behind
        patrolPlace(s.patrol, s.pslot, G.pclock + 4, PT);
        const lag = Math.hypot(PT.x - s.x, PT.z - s.z);
        swim(s, PT.x, PT.y + s.yOff, PT.z, K.cruise * (lag > 14 ? 1.8 : lag < 3 ? 0.7 : 1), K.turn, dt);
      } else {
        if (Math.hypot(s.hx - P.x, s.hz - P.z) > 75 || s.st > 50) {   // drift after the player, never straight at them
          const a = rnd() * TAU, d = 34 + rnd() * 16, nx = P.x + Math.sin(a) * d, nz = P.z + Math.cos(a) * d;
          if (waterOK(K, nx, nz)) { s.hx = nx; s.hz = nz; }
          s.st = 0;
        }
        orbitPoint(s, s.hx, s.hz, s.hr, PT);
        swim(s, PT.x, lerp(K.depth[0], K.depth[1], 0.5) + s.yOff, PT.z, K.cruise, K.turn, dt);
      }
      // noticing the player
      if (P.wet && !truce && s.wary <= 0 && dist < 70) {
        s.interest += dt / K.interestT * P.mult * (dist < 35 ? 1 : 0.6);
        if (G.blood > 0.05 && Math.hypot(s.x - G.bx, s.z - G.bz) < 90) s.interest += dt * G.blood / 5;
        // a school shark waits its turn: one at a time leaves the column, and not while the others are taking the hint (aggrCool)
        if (K.school && s.interest > 1) s.interest = 1;
        if (s.interest >= 1 && (!K.school || G.blood > 0.2 || (G.aggrCool <= 0 && outOfSchool(K) < SCHOOL_PEEL))) { setState(s, 'orbit'); s.rad = Math.max(12, hd); s.esc = 0; s.leaveT = 0; if (K.school) s.watchedT = 0; counts.curious++; if (!K.school) snd.notice(); }
      } else s.interest = Math.max(0, s.interest - dt / 18);
    } else if (s.state === 'orbit') {
      const isA = G.aggr === s;
      if (!P.wet || truce) { s.leaveT += dt; if (s.leaveT > 4 || truce) { release(s, 3); s.interest = 0.25; s.esc = 0; s.hx = s.x; s.hz = s.z; setState(s, 'patrol'); } }
      else s.leaveT = 0;
      if (!isA && !G.aggr && G.aggrCool <= 0 && !harmless && P.wet && !truce) G.aggr = s;
      let rate = P.mult / K.escTime;
      if (s.watched) rate *= K.watchK; else if (P.shallowSafe) rate = -0.5 / K.escTime;
      if (rate > 0 && hd > s.rad + 5) rate *= 0.25;   // still on its way in
      s.esc = clamp(s.esc + rate * dt, 0, G.aggr === s ? 1 : 0.3);
      if (K.watchK < 0 && s.esc <= 0 && s.watchedT > 7) { counts.facedDown++; sendOff(s, 30); }   // stared down: a nervous shark gives up
      const radT = lerp(12, 4.9 + K.L * 0.12, smooth(s.esc)) + (G.aggr === s ? 0 : 2.5 + s.radOff);
      s.rad += clamp(radT - s.rad, -(s.rad > 13 ? 2.4 : 1.2) * dt, 1.6 * dt);
      orbitPoint(s, P.x, P.z, s.rad, PT);
      swim(s, PT.x, P.surf ? 1 : P.y - 0.25 + (G.aggr === s ? 0 : s.yOff * 0.6), PT.z, K.cruise * (1.05 + 0.5 * s.esc) + clamp((hd - s.rad - 1) * 0.55, 0, 2.6), K.turn * 1.25, dt);   // it keeps up with a swimming diver
      archT = smooth((s.esc - 0.55) / 0.45) * 0.55;
      if (harmless && s.st > 40) { s.interest = 0; s.wary = 40; s.hx = s.x; s.hz = s.z; setState(s, 'patrol'); }
      if (G.aggr === s && s.esc >= 1 && hd < s.rad + 2.5) {
        setState(s, 'display'); s.dispT = 0; s.nerveT = 0; counts.displays++; G.pulseT = 0;
        say('display', `${cap(K.the)} is arching its back: it is about to charge. Look at it, or jab it with the spear.`, 45);
      }
    } else if (s.state === 'display') {
      archT = 1; beat = 2.3;
      if (!P.wet || truce) { s.esc = 0.5; setState(s, 'orbit'); }
      else {
        if (s.watched) s.nerveT += dt; else { s.dispT += dt; s.nerveT = Math.max(0, s.nerveT - dt * 0.5); }
        orbitPoint(s, P.x, P.z, 4.9 + K.L * 0.12, PT);
        swim(s, PT.x, P.surf ? 1 : P.y - 0.2, PT.z, K.cruise * 0.9 + clamp((hd - 6) * 0.6, 0, 2.6), K.turn * 1.5, dt);
        s.yaw += Math.sin(t * 9) * 0.5 * dt;   // stiff, jerky swimming
        if (s.nerveT > K.nerve) {              // faced down
          counts.facedDown++; s.facedDowns++; s.esc = K.backEsc; release(s, K.watchK < 0 ? 8 : 3); setState(s, 'orbit');
          say('faced', K.watchK < 0 ? `${cap(K.the)} breaks off while you watch it.` : `${cap(K.the)} backs away, but it is not done. A spear jab would settle it.`, 25);
          if (K.watchK < 0) { sendOff(s, 60); G.aggrCool = Math.max(G.aggrCool, 45); }   // a nervous shark that was stared down stays away for a minute, and the others take the hint for a while
        } else if (s.dispT >= K.displayT) { setState(s, 'charge'); counts.charges++; snd.rush(); }
      }
    } else if (s.state === 'charge') {
      archT = 0.3; beat = 2.6;
      const shallow = swim(s, P.x, P.y - 0.15, P.z, K.fast, 4.2, dt);
      const reach = 0.6 + K.L * 0.24;
      if (!P.wet || truce || s.st > 3.5 || shallow) { if (shallow) counts.shallowEscapes++; s.esc = K.afterBump; release(s, 4); setState(s, 'veer'); }
      else if (dist < reach) {
        const bite = s.bumps >= K.needBumps, ux = -dx / (hd || 1), uz = -dz / (hd || 1);
        player.velocity.x += ux * (bite ? 2.2 : 3.4); player.velocity.z += uz * (bite ? 2.2 : 3.4);
        if (bite) {
          counts.bites++; s.bumps = 0; snd.bite();
          blood.puff(P.x, P.y - 0.2, P.z, 14, 0.7);
          const hurt = danger ? danger.hurt(K.biteDmg, { by: K.a, text: `${cap(K.a)} took` }) : false;
          if (!danger?.blackedOut) say('bite', `${cap(K.the)} bit you. Get out of the water: health only comes back there.`, 2);
          G.lull = BITE_LULL;
          for (const o of list) if (o !== s && o.state !== 'patrol') { o.esc = 0; o.interest = 0; o.wary = Math.max(o.wary, 20); o.hx = o.x; o.hz = o.z; setState(o, 'patrol'); }
          release(s, 8); s.wary = BITE_LULL; s.esc = 0; s.interest = 0; setState(s, 'veer');
          if (!hurt) { /* truce or no danger module: nothing lost */ }
        } else {
          counts.bumps++; s.bumps++; snd.thud(); danger?.bump(0.85);
          let took = null;
          if (K.bagThief && state) { const bag = state.g.bag; for (let i = bag.length - 1; i >= 0; i--) if (!bag[i].loot) { took = bag[i]; break; } if (took) { state.removeFish([took.id]); counts.bagSteals++; blood.puff(P.x, P.y - 0.3, P.z, 8, 0.6); } }
          if (took) say('bump', `${cap(K.the)} rammed you and tore the ${String(took.name).toLowerCase()} from your bag. Jab it with the spear (left click) when it comes back.`, 2);
          else say('bump', `${cap(K.the)} bumped you. That was a warning: face it, or jab it with the spear (left click).`, 2);
          s.esc = K.afterBump; release(s, 5); setState(s, 'veer');
          if (took) { s.wary = 25; s.bumps -= 0.5; }   // it got something: it goes off to eat it, and the ram counts as half a warning
        }
      }
    } else if (s.state === 'veer') {
      swim(s, s.x + Math.sin(s.yaw + s.dir * 0.5) * 10, s.y - 0.5, s.z + Math.cos(s.yaw + s.dir * 0.5) * 10, K.fast * 0.6, 1.6, dt);
      if (s.st > 1.6) { if (s.wary > 0) setState(s, 'flee'); else { s.rad = Math.max(8, hd); setState(s, 'orbit'); } }
    } else if (s.state === 'flee') {
      const a = Math.atan2(dx, dz) + s.dir * 0.3;
      swim(s, s.x + Math.sin(a) * 12, lerp(K.depth[0], K.depth[1], 0.6), s.z + Math.cos(a) * 12, s.st < 2.5 ? K.fast * 0.75 : K.cruise * 1.3, 3, dt);
      beat = s.st < 2.5 ? 2 : 1;
      if (s.st > 6 || hd > 40) { s.hx = s.x; s.hz = s.z; s.hr = 14 + rnd() * 8; setState(s, 'patrol'); }
    } else if (s.state === 'steal') {
      const S = spearState(), fishOn = S && S.hit && S.fishMesh;
      if (!fishOn) { s.esc = Math.min(1, s.esc + 0.2); s.interest = 1; s.rad = Math.max(7, hd); setState(s, harmless ? 'flee' : 'orbit'); if (harmless) s.wary = 30; }
      else {
        fish.x = S.pos.x + S.dir.x * (TIP - 0.3); fish.y = S.pos.y + S.dir.y * (TIP - 0.3); fish.z = S.pos.z + S.dir.z * (TIP - 0.3);
        swim(s, fish.x, fish.y, fish.z, K.fast * 1.15, 5, dt); beat = 2.6;
        if (Math.hypot(s.x - fish.x, s.y - fish.y, s.z - fish.z) < 0.7 + K.L * 0.26) {
          const name = String(S.hit.species?.name ?? 'fish').toLowerCase();
          S.fishMesh.visible = false; S.hit = null; S.fishMesh = null;
          counts.steals++; snd.thud(); blood.puff(fish.x, fish.y, fish.z, 10, 0.5);
          say('steal', `${cap(K.a)} took the ${name} off your spear.`, 2);
          sendOff(s, 50);
        }
      }
    } else if (s.state === 'hunt' || s.state === 'strike') {
      const f = getFishing(), F = f?.debug?.fight, on = f && (f.debug.rawState === 'fight' || f.debug.rawState === 'gaff') && F;
      if (!on) { s.hx = s.x; s.hz = s.z; s.interest = 0; s.wary = Math.max(s.wary, 20); setState(s, 'patrol'); }
      else {
        const fd = Math.hypot(s.x - F.x, s.z - F.z);
        if (s.state === 'hunt') {
          orbitPoint(s, F.x, F.z, 3.4 + K.L * 0.3, PT);
          // a running fish must not outpace the shark: close the gap at up to burst speed
          swim(s, PT.x, 1, PT.z, Math.min(K.fast, K.cruise * 1.5 + Math.max(0, fd - 5) * 0.9), K.turn * 1.5, dt);
          if (fd < 11) { s.huntT += dt; say('hunt', `A fin is circling your fish: ${K.a}. Get the fish in quickly.`, 30); }
          archT = smooth(s.huntT / K.huntT) * 0.4;
          if (s.huntT >= K.huntT) { setState(s, 'strike'); snd.rush(); }
        } else {
          swim(s, F.x, -0.6, F.z, K.fast, 5, dt); beat = 2.5;
          if (fd < 0.8 + K.L * 0.25 || s.st > 3) {
            const got = f.sharkTake ? f.sharkTake(`${cap(K.a)} took your fish`, 'Only the head came up. Land fish faster where sharks patrol.') : null;
            if (got) { counts.rodSteals++; blood.puff(F.x, -0.4, F.z, 12, 0.8); snd.thud(); }
            sendOff(s, 60);
          }
        }
      }
    }
    // body language and the tail beat
    s.arch += (archT - s.arch) * damp(archT > s.arch ? 2.2 : 3.5, dt);
    s.pec = s.arch;
    s.phase += dt * TAU * (0.3 + 0.95 * s.speed / K.L) * beat * (1 + s.flinch);
    s.amp += ((0.55 + 0.45 * Math.min(1.4, s.speed / K.cruise)) * (s.state === 'display' ? 0.8 : 1) - s.amp) * damp(3, dt);
  }

  // ---------------- per frame ----------------
  const P = { x: 0, y: 0, z: 0, wet: false, surf: false, mult: 1, shallowSafe: false };
  function update(dt, t) {
    G.t = t; G.clock = state ? state.g.day * DAY + state.g.time : t;   // the game clock (the census and the patrols, Phase 12)
    // the patrols' clock (Phase 12 task 3.3): a co-op guest keeps its own save's day, so its patrols run on the host's day
    // (net.js sharedDay) and every player sees each patrolling shark at the same place; solo and the host, G.clock itself
    G.pclock = state ? sharedDay(netOf(), state.g.day, state.g.time, DAY) * DAY + state.g.time : t;
    if (!G.enabled || !(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    const pp = player.position, mode = player.mode;
    P.x = pp.x; P.y = pp.y - (mode === 'swim' ? 0.35 : 0); P.z = pp.z; P.wet = (mode === 'swim' || mode === 'dive') && !player.animState?.transit;
    P.surf = mode !== 'dive';   // at the surface (or aboard): a circling shark rides high, fin out of the water
    camera.getWorldDirection(_fwd);
    if (G.aggrCool > 0) G.aggrCool -= dt;
    if (G.lull > 0) G.lull -= dt;
    if (G.jabCool > 0) G.jabCool -= dt;
    if (G.blood > 0) G.blood = Math.max(0, G.blood - dt / 40);
    if (G.aggr && G.aggr.gone) G.aggr = null;

    // what draws them: blood, fish in the bag, splashing at the surface, the dark
    let bagFish = 0; if (state) { const bag = state.g.bag; for (let i = 0; i < bag.length; i++) if (!bag[i].loot) bagFish++; }
    const fastSurf = mode === 'swim' && Math.hypot(player.velocity.x, player.velocity.z) > 2.4;
    const hour = state ? state.hour() : 12, night = hour < 5.5 || hour > 20 ? 1 : hour < 6.5 || hour > 19 ? 0.5 : 0;
    const strung = P.wet ? (player.spearApi?.stringer.count ?? 0) : 0;   // (agent Y) speared fish bleeding on the stringer at your hip
    P.mult = 1 + 1.2 * G.blood + Math.min(0.6, 0.15 * bagFish) + Math.min(0.5, 0.12 * strung) + (fastSurf ? 0.4 : 0) + 0.4 * night;
    P.shallowSafe = P.wet && world.groundAt(P.x, P.z) > -1.5;

    // ---- who lives here ----
    G.censusT -= dt;
    if (G.censusT <= 0) {
      G.censusT = 2;
      census(pp.x, pp.z, G.clock, world.groundAt, want);
      if (want.area === 'home' && want.greyreef > 0) G.homeSeen += 2;
      const truce = danger && (danger.grace > 0 || danger.blackedOut);
      for (const id in KINDS) {
        const K = KINDS[id]; if (K.patrolOnly) continue;   // (Phase 12: placed by the patrols below)
        let have = 0; for (const s of list) if (s.K === K) have++;
        const need = Math.min(K.max, want[id]);
        if (have < need && !truce) {
          if (K.school) {
            const S = G.school, a = rnd() * TAU; S.x = pp.x + Math.sin(a) * 38; S.z = pp.z + Math.cos(a) * 38; S.a = rnd() * TAU;
            S.y = Math.max(-17, world.groundAt(S.x, S.z) + 4); S.has = true;
            for (let k = have; k < need; k++) { const s = spawn(K, S.x + Math.sin(S.a - k * 0.2) * 22, S.z + Math.cos(S.a - k * 0.2) * 22, 0.01, 0); if (s) { s.dir = 1; s.yaw = S.a + Math.PI / 2; } }
          } else spawn(K, pp.x, pp.z, 48, null, want.timid && id === 'greyreef');
        }
      }
      // Phase 12 (2.2): the region's patrols. A shark for each slot whose place is near; one whose patrol is not the current
      // region's (or whose place has moved on) and is only patrolling leaves.
      const PN = patrolsNear(pp.x, pp.z, G.pclock);
      for (const [Pt, i] of PN) {
        const K = KINDS[Pt.kind]; want[Pt.kind] = (want[Pt.kind] || 0) + 1;
        if (truce || list.some((o) => o.patrol === Pt && o.pslot === i)) continue;
        patrolPlace(Pt, i, G.pclock, _pp);
        if (!waterOK(K, _pp.x, _pp.z) || Math.hypot(_pp.x - pp.x, _pp.z - pp.z) < 24) continue;   // never out of nothing beside you
        const s = spawn(K, _pp.x, _pp.z, 0.01, 0);
        if (s) { s.patrol = Pt; s.pslot = i; s.yaw = _pp.yaw; s.y = clamp(_pp.y, world.groundAt(s.x, s.z) + 1 + K.L * 0.15, -0.6 - K.L * 0.08); }
      }
      const PL = regionLife()?.sharkPatrols;
      for (let i = list.length - 1; i >= 0; i--) {
        const s = list[i]; if (!s.patrol) continue;
        if (!PL || !PL.includes(s.patrol)) { remove(s); continue; }
        if (s.state === 'patrol' && !PN.some(([Pt, k]) => Pt === s.patrol && k === s.pslot) && Math.hypot(s.x - pp.x, s.z - pp.z) > 62) remove(s);
      }
      for (let i = list.length - 1; i >= 0; i--) {
        const s = list[i]; let have = 0; for (const o of list) if (o.K === s.K) have++;
        const hd = Math.hypot(s.x - pp.x, s.z - pp.z);
        if (hd > 140 || (have > want[s.K.id] && hd > 62 && s.state === 'patrol')) remove(s);
      }
    }
    // the hammerhead school's wheel: it turns slowly and drifts after the diver
    if (G.school.has) {
      const S = G.school; S.a += dt * KINDS.hammerhead.cruise / 22;
      const d = Math.hypot(S.x - pp.x, S.z - pp.z);
      if (d > 55) { const k = dt * 0.9 / d; S.x += (pp.x - S.x) * k; S.z += (pp.z - S.z) * k; }
      S.y += (Math.max(-17, world.groundAt(S.x, S.z) + 4) - S.y) * damp(0.3, dt);
    }

    // ---- blood: a fish on the spear ----
    const S = spearState();
    if (S) {
      const hit = !!(S.hit && S.fishMesh);
      if (hit && !G.hadHit) {
        G.blood = 1; G.bx = S.pos.x; G.by = S.pos.y; G.bz = S.pos.z;
        fish.x = S.pos.x + S.dir.x * TIP; fish.y = S.pos.y + S.dir.y * TIP; fish.z = S.pos.z + S.dir.z * TIP;
        if (fish.y < -0.3) blood.puff(fish.x, fish.y, fish.z, 9, 0.35);
        // the nearest shark that is already close and interested may dart in for it
        let best = null, bd = 1e9;
        for (const s of list) {
          if (s.wary > 0 || s.state === 'flee' || s.state === 'charge' || s.state === 'hunt' || s.state === 'strike') continue;
          const d = Math.hypot(s.x - fish.x, s.y - fish.y, s.z - fish.z);
          if (d < s.K.stealR && d < bd) { best = s; bd = d; }
        }
        if (best && rnd() < best.K.thief && !(danger && danger.grace > 0)) { release(best, 4); setState(best, 'steal'); best.speed = Math.max(best.speed, best.K.fast * 0.7); snd.rush(); }   // a burst from a standing start
        // the others smell it too: they come in for a look
        for (const s of list) if (s !== best && s.wary <= 0 && s.state === 'patrol' && !s.K.school && Math.hypot(s.x - fish.x, s.z - fish.z) < 45) s.interest = Math.max(s.interest, 0.85);
      }
      G.hadHit = hit;
      // ---- the spear as a weapon: a jab at a shark in reach, or a thrown spear that touches one ----
      if (P.wet && player.tool === 'spear') {
        if ((player.spearApi ? player.spearApi.jabbed : player.mouse?.pressed) && G.jabCool <= 0) {   // (agent Y) spearApi.jabbed: a jab was made this frame
          G.jabCool = JAB_COOL;
          const fx = Math.sin(player.facing), fz = Math.cos(player.facing);
          let best = null, bd = 1e9;
          for (const s of list) {
            const o = drawnShift(s), sx = s.x + o[0], sy = s.y + o[1], sz = s.z + o[2], sd = Math.hypot(sx - P.x, sy - P.y, sz - P.z);
            const reach = JAB_REACH + s.K.L * 0.3; if (sd > reach) continue;
            const ux = (sx - P.x) / (sd || 1), uy = (sy - P.y) / (sd || 1), uz = (sz - P.z) / (sd || 1);
            const inCone = ux * _fwd.x + uy * _fwd.y + uz * _fwd.z > JAB_CONE || ux * fx + uz * fz > JAB_CONE;
            if (inCone && sd < bd) { best = s; bd = sd; }
          }
          if (best) { const o = drawnShift(best); onJab(best); player.spearApi?.jabHit(best.x + o[0], best.y + o[1], best.z + o[2]); }
        }
        if (S.state === 'fly') {
          if (!G.throwHit) {
            const tx = S.pos.x + S.dir.x * TIP, ty = S.pos.y + S.dir.y * TIP, tz = S.pos.z + S.dir.z * TIP;
            for (const s of list) {
              // distance from the spear point to the shark's spine (a segment of 0.8 L)
              const o = drawnShift(s), hx = Math.sin(s.yaw), hz = Math.cos(s.yaw), rx = tx - s.x - o[0], ry = ty - s.y - o[1], rz = tz - s.z - o[2];
              const al = clamp(rx * hx + rz * hz, -0.4 * s.K.L, 0.4 * s.K.L);
              if (Math.hypot(rx - hx * al, ry, rz - hz * al) < 0.5 + s.K.L * 0.09 * s.K.shape.girth) {
                G.throwHit = true; S.state = 'stop'; S.t = 0; S.stuck = false; onJab(s); break;
              }
            }
          }
        } else if (S.state === 'hand') G.throwHit = false;
      }
    }

    // ---- blood: a fish fighting on the rod ----
    const f = getFishing(), raw = f?.debug?.rawState, fighting = raw === 'fight' || raw === 'gaff';
    if (fighting && !G.wasFight) {
      const F = f.debug.fight; let best = null, bd = 1e9;
      for (const s of list) { if (s.wary > 0 || s.timid) continue; const d = Math.hypot(s.x - F.x, s.z - F.z); if (d < 85 && d < bd) { best = s; bd = d; } }
      if (best && rnd() < best.K.rodP && waterOK(best.K, F.x, F.z)) { release(best, 3); best.huntT = 0; setState(best, 'hunt'); }
    }
    G.wasFight = fighting;

    // ---- the sharks ----
    let threat = 0, tx = 0, ty = 0, tz = 0;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      updateShark(s, dt, t, P);
      const th = s.state === 'charge' ? 1 : s.state === 'display' ? 0.75 + 0.2 * clamp(s.dispT / s.K.displayT, 0, 1) : s.state === 'steal' ? 0.6 : s.state === 'orbit' && !s.K.harmless && !s.timid ? 0.12 + 0.4 * s.esc : 0;
      if (P.wet && th > threat && s.dist < 16) { threat = th; tx = s.x; ty = s.y; tz = s.z; }
    }
    G.threat = threat;
    blood.update(dt);

    // ---- warnings: the pulse, and the glow at the screen edge on the side of a shark you cannot see ----
    if (threat > 0.5) {
      G.pulseT -= dt;
      if (G.pulseT <= 0) { G.pulseT = lerp(1.0, 0.42, clamp((threat - 0.5) * 2, 0, 1)); snd.pulse(clamp((threat - 0.5) * 2, 0, 1)); }
    } else G.pulseT = 0;
    G.edgeT -= dt;
    if (G.edgeT <= 0) {
      G.edgeT = 0.08;
      let a = 0, ex = 50, ey = 100;
      if (threat > 0.3) {
        _p.set(tx, ty, tz).applyMatrix4(camera.matrixWorldInverse);   // camera space: x right, y up, -z ahead
        const ahead = -_p.z, side = _p.x, len = Math.hypot(ahead, side) || 1;
        const inView = ahead > 0 && Math.abs(side) < ahead * 0.9 && Math.abs(_p.y) < ahead * 0.6;
        if (!inView) {
          const vx = side / len, vy = ahead / len, k = 1 / Math.max(Math.abs(vx), Math.abs(vy), 1e-3);
          ex = 50 + 50 * vx * k; ey = 50 - 50 * vy * k;
          a = 0.45 + clamp((threat - 0.3) / 0.6, 0, 1) * 0.4 + (threat > 0.7 ? 0.15 * (0.5 + 0.5 * Math.sin(t * 9)) : 0);   // never below 0.45 once it shows
        }
      }
      G.edgeA = a; G.edgeX = ex; G.edgeY = ey;
      setEdge(ex, ey, a);
    }

    // ---- draw ----
    for (const id in meshes) meshes[id].count = 0;
    for (let i = 0; i < list.length; i++) {
      const s = list[i], mesh = meshFor(s.K), k = mesh.count;
      if (k >= s.K.max) continue;
      const data = mesh.userData.data === true;
      // render only: the body arches with its pitch rate (aArch, swimbend.js); position, heading, pitch and the bank stay the script's
      if (data && dt > 1e-4) {
        const pr = s.ppitch === s.ppitch && s.ppitch !== undefined ? (s.pitch - s.ppitch) / dt : 0; s.ppitch = s.pitch;
        s.archP = (s.archP ?? 0) + (clamp(pr * 0.5, -1, 1) - (s.archP ?? 0)) * Math.min(1, dt * 4);
      }
      // render only: the drawn heading, pitch and roll follow the script's under the species' rate caps (no pops)
      followPose(s.draw ?? (s.draw = {}), dt, s.yaw, s.pitch, s.roll + s.flinch * 0.5 * s.dir, POSE[s.K.L > 5 ? 'bigshark' : 'shark']);
      _e.set(-s.draw.dPitch, s.draw.dYaw, s.draw.dRoll);
      _m.compose(_p.set(s.x, s.y, s.z), _q.setFromEuler(_e), _s.setScalar(data ? s.scale * s.K.L / mesh.userData.len : s.scale));
      if (SEA && mesh.userData.shape) SEA.touch(s.wet ?? (s.wet = {}), mesh.userData.shape, s.x, s.y, s.z, s.draw.dYaw, s.draw.dPitch, s.draw.dRoll, _s.x, dt);   // its fin cuts the water it is in
      mesh.setMatrixAt(k, _m); s.dmesh = mesh; s.dslot = k;   // (avoid.js moves the drawn animal: jabs and thrown spears meet it where it is drawn)
      if (data) {
        const A = mesh.geometry.attributes.aSwim.array, B = mesh.geometry.attributes.aShk.array;
        A[k * 2] = s.phase; A[k * 2 + 1] = s.amp; B[k * 2] = s.arch; B[k * 2 + 1] = s.pec;
        // the whole body curves into a turn (swimbend.js): the yaw change since the last drawn frame
        if (s.pyaw === s.pyaw && dt > 1e-4) { let dw = s.yaw - s.pyaw; dw -= TAU * Math.round(dw / TAU); s.bend += (clamp(dw / dt / turnRef(s.K.L), -1, 1) - s.bend) * Math.min(1, dt * 5); }
        s.pyaw = s.yaw; mesh.geometry.attributes.aBend.array[k] = s.bend; mesh.geometry.attributes.aArch.array[k] = s.archP ?? 0;
      } else {
        const A = mesh.geometry.attributes.aPose.array;
        A[k * 4] = s.phase; A[k * 4 + 1] = s.amp; A[k * 4 + 2] = s.arch; A[k * 4 + 3] = s.pec;
      }
      mesh.count = k + 1;
    }
    for (const id in meshes) {
      const m = meshes[id]; m.visible = m.count > 0;
      if (m.visible) { m.instanceMatrix.needsUpdate = true; const a = m.geometry.attributes; if (a.aPose) a.aPose.needsUpdate = true; else { a.aSwim.needsUpdate = true; a.aShk.needsUpdate = true; a.aBend.needsUpdate = true; a.aArch.needsUpdate = true; } }
    }
  }

  function clear() { while (list.length) remove(list[0]); G.aggr = null; G.blood = 0; G.school.has = false; setEdge(50, 100, 0); for (const id in meshes) { meshes[id].count = 0; meshes[id].visible = false; } }
  if (danger?.onBlackout) danger.onBlackout(() => { clear(); G.lull = 30; });
  if (state?.on) state.on('load', () => clear());

  // The origin moved (origin.js, Phase 11): every shark (place, patrol centre, last deep water), the blood and scent in the
  // water, the hammerheads' school, and the drawn matrices.
  const offShift = onShift((dx, dz) => {
    for (const s of list) { s.x -= dx; s.z -= dz; s.hx -= dx; s.hz -= dz; s.deepX -= dx; s.deepZ -= dz; }
    G.bx -= dx; G.bz -= dz; G.school.x -= dx; G.school.z -= dz;
    blood.shift(dx, dz);
    for (const k in meshes) if (meshes[k]?.isInstancedMesh) shiftInstances(meshes[k], dx, dz);
  }, 'sharks');
  return {
    offShift,
    setDrawnOffset(fn) { drawnOff = fn; },
    update, list, counts, want, KINDS, sound: snd, blood: blood.pts,
    /** Scent in the water at (x, z), strength k 0..1 (chum from tackle.js): it draws sharks like blood does. */
    scent(x, z, k) { if (k > G.blood) { G.blood = Math.min(1, 0.6 * k); G.bx = x; G.by = -1; G.bz = z; } },
    get threat() { return G.threat; },
    get edge() { return { a: G.edgeA ?? 0, x: G.edgeX ?? 50, y: G.edgeY ?? 100 }; },
    get aggressor() { return G.aggr; },
    get enabled() { return G.enabled; }, set enabled(v) { G.enabled = !!v; if (!v) clear(); },
    get homeSeenSeconds() { return G.homeSeen; },
    /** Build every species' mesh and compile its shaders now, so the first shark does not cost a hitch (optional). */
    prewarm(renderer) {
      const was = [];
      for (const id in KINDS) { if (KINDS[id].patrolOnly && isHome()) continue; const m = meshFor(KINDS[id]); was.push([m, m.visible, m.count]); m.visible = true; m.count = 1; }
      try { renderer.compile(root, camera, scene); } catch (e) { console.warn(`Shark prewarm failed (${e.message})`); }
      for (const [m, v, c] of was) { m.visible = v; m.count = c; }
    },
    meshes,
    debug: {
      G, clear, census: (x, z, clock) => census(x, z, clock, world.groundAt, { }),
      /** Put a shark `dist` metres from the player at bearing `ang` (radians, 0 = +z). */
      spawn(kind, dist = 20, ang = 0) { return spawn(KINDS[kind], player.position.x, player.position.z, dist, ang); },
      force(s, name, opts = {}) { Object.assign(s, opts); if (name === 'display' || name === 'charge' || (name === 'orbit' && opts.esc > 0.3)) G.aggr = s; setState(s, name); },
    },
  };
}

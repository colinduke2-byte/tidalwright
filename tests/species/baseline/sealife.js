// Baseline copy of sealife.js before Phase 4 (agent A species pipeline). Used only by tests/species/lineup.html to draw
// the "before" lineup; not loaded by the game.
// Tidewright sea life. Every creature is generated from the species table below:
//   1. species data  2. mesh generator (lofted body, fins, tail, eyes)  3. swim + pattern shaders
//   4. behaviour (seeded boids, patrols, pods)  5. createSeaLife()
// Local model space: nose toward +z, y up, x to the animal's left. Spine coordinate s: 0 nose -> 1 tail tip.
import * as THREE from 'three';
import { PALETTE, SHARED, makeToonMaterial } from '../../../shared.js';
import { ZONES, inShape } from '../../../atlas.js';

// ---------------------------------------------------------------------------------------------
// 1. Species data. Positions along the body (`at`, profile stations, pattern positions) are body
// fractions (0 nose -> 1 tail root). Sizes are ratios of total length. Angles are degrees.
// `show` is a readability multiplier for the top-down demo camera; `length` stays the true length.
// ---------------------------------------------------------------------------------------------
export const SPECIES = [
  {
    id: 'sardine', name: 'Sardine', family: 'bony', length: 0.21, show: 1.7, sizeVar: 0.13, detail: 0, zones: ['reef', 'open', 'flats', 'kelp'],
    body: { at: [0, 0.1, 0.3, 0.55, 0.8, 1], depth: [0.03, 0.13, 0.19, 0.17, 0.09, 0.05], width: [0.02, 0.075, 0.1, 0.09, 0.05, 0.025] },
    tail: { kind: 'forked', len: 0.19, span: 0.26 },
    fins: [
      { t: 'dorsal', at: 0.42, root: 0.1, h: 0.08, sweep: 0.5 },
      { t: 'pectoral', at: 0.24, root: 0.03, h: 0.1, sweep: 0.9, elev: -20, flap: 1 },
      { t: 'pelvic', at: 0.55, root: 0.03, h: 0.05, sweep: 0.7 },
      { t: 'anal', at: 0.74, root: 0.08, h: 0.04, sweep: 0.5 },
    ],
    eye: { at: 0.09, r: 0.028, ang: 18, col: '#e8f0f4' },
    color: { dorsal: '#2c6fa8', flank: '#b8d3e4', belly: '#f2f8fb', line: [-0.15, 0.32, 0.05], fin: '#9fc0d4',
      spots: { cell: 0.05, r: 0.6, h: [0.22, 0.42], s: [0.28, 0.72], col: '#1d3f66', jitter: 0 } },
    swim: { mode: 'lateral', freq: 6.5, amp: 0.08, waves: 0.9, head: 0.05, start: 0.25, pow: 1.6, flap: [0.3, 0, 0, 0.5] },
    speed: [1.3, 3.2], depth: [-1.2, -7],
    beh: { kind: 'school', groups: 1, count: 240, radius: 1.4, sep: 0.32, sepK: 2.2, pull: 0.25, agility: 3, near: [12, 18], turn: 1.2 },
  },
  {
    id: 'clownfish', name: 'Clownfish', family: 'bony', length: 0.1, show: 3.2, sizeVar: 0.13, detail: 1, zones: ['reef'],
    body: { at: [0, 0.12, 0.35, 0.6, 0.85, 1], depth: [0.06, 0.28, 0.38, 0.34, 0.2, 0.15], width: [0.04, 0.13, 0.17, 0.15, 0.08, 0.05] },
    tail: { kind: 'rounded', len: 0.2, span: 0.32 },
    fins: [
      { t: 'dorsal', at: 0.3, root: 0.44, h: 0.13, sweep: 0.5, shape: 'round' },
      { t: 'pectoral', at: 0.3, root: 0.05, h: 0.16, sweep: 0.5, elev: -15, shape: 'round', flap: 1 },
      { t: 'pelvic', at: 0.38, root: 0.04, h: 0.1, sweep: 0.6, shape: 'round' },
      { t: 'anal', at: 0.68, root: 0.16, h: 0.11, sweep: 0.4, shape: 'round' },
    ],
    eye: { at: 0.13, r: 0.045, ang: 22, col: '#ffb070' },
    color: { dorsal: '#ff6a12', flank: '#ff7d1f', belly: '#ffa24c', line: [-0.45, 0.5, 0.2], fin: '#ff7a1c', tip: ['#16161c', 0.78],
      bands: { at: [0.2, 0.52, 0.93], w: 0.055, edge: 0.018, curve: -0.05, col: '#fffaf2', edgeCol: '#18161c' } },
    swim: { mode: 'lateral', freq: 3.2, amp: 0.07, waves: 0.8, head: 0.06, start: 0.3, pow: 1.4, flap: [0.6, 0, 0, 1.4] },
    speed: [0.35, 1.0], depth: [-1.5, -10],
    beh: { kind: 'reef', groups: 3, count: 5, radius: 1.2, sep: 0.35, sepK: 1.5, pull: 0.5, agility: 2.5, near: [8, 22], above: 1.1 },
  },
  {
    id: 'snapper', name: 'Red snapper', family: 'bony', length: 0.6, show: 1.15, sizeVar: 0.13, detail: 1, zones: ['reef', 'wreck', 'open'],
    body: { at: [0, 0.1, 0.33, 0.6, 0.85, 1], depth: [0.04, 0.21, 0.33, 0.3, 0.14, 0.09], width: [0.03, 0.1, 0.14, 0.12, 0.06, 0.04], centre: [-0.03, 0, 0.01, 0, 0, 0] },
    tail: { kind: 'emarginate', len: 0.2, span: 0.32 },
    fins: [
      { t: 'dorsal', at: 0.27, root: 0.42, h: 0.12, sweep: 0.5, shape: 'tri' },
      { t: 'pectoral', at: 0.28, root: 0.04, h: 0.15, sweep: 1.0, elev: -22, shape: 'falcate', flap: 1 },
      { t: 'pelvic', at: 0.34, root: 0.04, h: 0.1, sweep: 0.6 },
      { t: 'anal', at: 0.7, root: 0.12, h: 0.1, sweep: 0.6, shape: 'falcate' },
    ],
    eye: { at: 0.12, r: 0.04, ang: 25, col: '#d22030' },
    color: { dorsal: '#cf2f45', flank: '#ef6c76', belly: '#ffd2c9', line: [-0.35, 0.3, 0.12], fin: '#e8475a', tip: ['#b81e36', 0.8] },
    swim: { mode: 'lateral', freq: 2.0, amp: 0.075, waves: 0.85, head: 0.04, start: 0.3, pow: 1.6, flap: [0.35, 0, 0, 0.5] },
    speed: [0.6, 1.6], depth: [-3, -30],
    beh: { kind: 'school', groups: 3, count: 6, radius: 3.5, sep: 1.2, sepK: 1.4, pull: 0.15, agility: 1.5, near: [10, 45], turn: 0.8, above: 1.4 },
  },
  {
    id: 'tuna', name: 'Bluefin tuna', family: 'bony', length: 2.1, show: 1, sizeVar: 0.13, detail: 1, zones: ['reef', 'open', 'deep'],
    body: { at: [0, 0.08, 0.3, 0.55, 0.8, 1], depth: [0.03, 0.17, 0.26, 0.24, 0.11, 0.04], width: [0.025, 0.13, 0.21, 0.2, 0.09, 0.05] },
    tail: { kind: 'lunate', len: 0.15, span: 0.36 },
    fins: [
      { t: 'dorsal', at: 0.3, root: 0.14, h: 0.08, sweep: 0.6, col: '#22345e' },
      { t: 'dorsal', at: 0.53, root: 0.06, h: 0.11, sweep: 0.8, shape: 'falcate', col: '#4b5b7a' },
      { t: 'anal', at: 0.57, root: 0.06, h: 0.1, sweep: 0.8, shape: 'falcate', col: '#b8c0c8' },
      { t: 'pectoral', at: 0.25, root: 0.04, h: 0.17, sweep: 1.3, elev: -8, shape: 'falcate', col: '#2b3d68', flap: 1 },
      { t: 'pelvic', at: 0.3, root: 0.03, h: 0.06, sweep: 0.7 },
      { t: 'finlets', from: 0.66, to: 0.92, n: 8, h: 0.03, col: '#f4c53a' },
    ],
    eye: { at: 0.09, r: 0.022, ang: 12, col: '#d8dde6' },
    color: { dorsal: '#132a63', flank: '#7a98c4', belly: '#eef2f6', line: [-0.3, 0.22, 0.06], fin: '#9aa6b8',
      stripes: { h: [0.12], w: 0.05, until: 0.9, col: '#5fb0d8' },
      bars: { s: [0.3, 0.8], n: 9, w: 0.3, h: [-0.6, 0.05], col: '#cfdbe8' } },
    swim: { mode: 'lateral', freq: 3.4, amp: 0.085, waves: 0.55, head: 0.0, start: 0.55, pow: 2.4, flap: [0, 0, 0, 1] },
    speed: [4, 7.5], depth: [-4, -22],
    beh: { kind: 'school', groups: 1, count: 12, radius: 7, sep: 2.6, sepK: 1.8, pull: 0.3, agility: 1.8, near: [25, 45], turn: 1.6, minWater: 6 },
  },
  {
    id: 'blacktip', name: 'Blacktip reef shark', family: 'shark', length: 1.6, show: 1, sizeVar: 0.13, detail: 1, zones: ['reef', 'flats', 'wreck'],
    body: { at: [0, 0.07, 0.25, 0.45, 0.75, 1], depth: [0.03, 0.09, 0.16, 0.17, 0.09, 0.045], width: [0.05, 0.13, 0.17, 0.15, 0.07, 0.035], centre: [0.015, 0.01, 0, 0, 0, 0.005], belly: 0.45 },
    tail: { kind: 'heterocercal', len: 0.24, span: 0.32, lower: 0.55 },
    fins: [
      { t: 'dorsal', at: 0.38, root: 0.13, h: 0.12, sweep: 0.7, shape: 'falcate' },
      { t: 'dorsal', at: 0.78, root: 0.04, h: 0.03, sweep: 0.8 },
      { t: 'anal', at: 0.8, root: 0.04, h: 0.03, sweep: 0.8 },
      { t: 'pectoral', at: 0.28, root: 0.07, h: 0.2, sweep: 1.1, elev: -14, shape: 'falcate', flap: 1 },
      { t: 'pelvic', at: 0.6, root: 0.05, h: 0.06, sweep: 0.8, elev: -30 },
    ],
    eye: { at: 0.11, r: 0.016, ang: 18, col: '#c8b88a' },
    color: { dorsal: '#7b7f78', flank: '#9b9c90', belly: '#f4f1ea', line: [-0.35, 0.1, 0.08], fin: '#80837c', tip: ['#121214', 0.7],
      bars: { s: [0.19, 0.27], n: 4, w: 0.22, h: [-0.35, 0.35], col: '#5c605a' },
      stripes: { h: [-0.18], w: 0.07, until: 0.85, col: '#ece6d6' } },
    swim: { mode: 'lateral', freq: 0.8, amp: 0.09, waves: 0.85, head: 0.03, start: 0.18, pow: 1.4, flap: [0.06, 0, 0, 0.5] },
    speed: [1.4, 3], depth: [-2.5, -14],
    beh: { kind: 'patrol', groups: 2, count: 1, pull: 0.6, agility: 1.2, near: [22, 45], minWater: 3 },
  },
  {
    id: 'dolphin', name: 'Bottlenose dolphin', family: 'cetacean', length: 2.6, show: 1, sizeVar: 0.1, detail: 2, zones: ['reef', 'open', 'deep'],
    body: { at: [0, 0.05, 0.1, 0.17, 0.4, 0.62, 0.85, 1], depth: [0.02, 0.035, 0.09, 0.16, 0.19, 0.15, 0.075, 0.05],
      width: [0.02, 0.035, 0.08, 0.14, 0.17, 0.12, 0.045, 0.035], centre: [-0.03, -0.028, -0.012, 0.005, 0, 0, 0, 0] },
    tail: { kind: 'fluke', len: 0.12, span: 0.28 },
    fins: [
      { t: 'dorsal', at: 0.45, root: 0.13, h: 0.1, sweep: 0.9, shape: 'falcate' },
      { t: 'pectoral', at: 0.22, root: 0.05, h: 0.12, sweep: 0.9, elev: -32, ang: -35, shape: 'falcate', flap: 1 },
    ],
    eye: { at: 0.14, r: 0.011, ang: 5, col: '#2a2f38' },
    color: { dorsal: '#4f6378', flank: '#8fa2b3', belly: '#eef2f5', line: [-0.4, 0.2, 0.14], fin: '#5a6d80',
      patch: { at: 0.06, around: 0, rs: 0.07, ra: 0.06, col: '#4d6073' } },
    swim: { mode: 'vertical', freq: 1.6, amp: 0.085, waves: 0.45, head: 0.0, start: 0.36, pow: 2.0, flap: [0, 0, 0, 1] },
    speed: [3.2, 7], depth: [-1.8, -6],
    beh: { kind: 'pod', groups: 1, count: 4, radius: 5, sep: 2.6, sepK: 2, pull: 0.5, agility: 2, near: [9, 14], turn: 1, minWater: 3 },
  },
  {
    id: 'turtle', name: 'Green sea turtle', family: 'turtle', length: 1.05, show: 1, sizeVar: 0.13, detail: 2, zones: ['reef', 'flats'],
    body: { at: [0, 0.07, 0.15, 0.22, 0.32, 0.55, 0.8, 0.9, 1], depth: [0.08, 0.11, 0.08, 0.1, 0.22, 0.25, 0.16, 0.05, 0.02],
      width: [0.07, 0.12, 0.085, 0.3, 0.6, 0.64, 0.42, 0.07, 0.02], centre: [0.01, 0.01, 0.0, 0.01, 0.03, 0.03, 0.02, 0, 0], belly: 0.3, sq: 2.5 },
    tail: { kind: 'none' },
    fins: [
      { t: 'pectoral', at: 0.27, root: 0.12, h: 0.48, sweep: 0.55, elev: -6, ang: 2, shape: 'falcate', flap: 1, col: '#5f7d4c' },
      { t: 'pelvic', at: 0.8, root: 0.07, h: 0.13, sweep: 0.9, elev: -8, ang: -5, shape: 'round', flap: 2, col: '#5f7d4c' },
    ],
    eye: { at: 0.07, r: 0.022, ang: 25, col: '#1f2418' },
    color: { dorsal: '#7a6534', flank: '#8c7a44', belly: '#efe1a8', line: [-0.15, 0.15, 0.08], fin: '#5f7d4c', tip: ['#a8bd8a', 0.75],
      skin: { col: '#6c8a55', head: 0.21, tail: 0.86 },
      spots: { cell: 0.17, r: 0.1, h: [-0.05, 1.1], s: [0.23, 0.84], col: '#ead39a', scutes: true } },
    swim: { mode: 'flipper', freq: 0.55, amp: 0, waves: 0, head: 0, start: 0, pow: 1, flap: [0.75, 0.25, 1.4, 1] },
    speed: [0.7, 1.4], depth: [-1.5, -6],
    beh: { kind: 'cruise', groups: 2, count: 1, pull: 0.5, agility: 0.8, near: [10, 30], turn: 0.5, minWater: 2.5 },
  },
  {
    id: 'manta', name: 'Manta ray', family: 'ray', length: 3.0, show: 1, sizeVar: 0.13, detail: 2, zones: ['reef', 'open'],
    body: { at: [0, 0.08, 0.22, 0.36, 0.45, 0.56, 0.66, 0.74, 0.8, 1], depth: [0.05, 0.09, 0.12, 0.12, 0.1, 0.08, 0.05, 0.025, 0.016, 0.01],
      width: [0.42, 0.62, 1.2, 1.95, 2.0, 1.25, 0.42, 0.12, 0.03, 0.015], belly: 0.4 },
    tail: { kind: 'none' },
    fins: [
      { t: 'pectoral', at: 0.0, root: 0.12, h: 0.12, sweep: -0.6, elev: -40, ang: 0, shape: 'round', col: '#22272f' },
      { t: 'dorsal', at: 0.7, root: 0.05, h: 0.04, sweep: 0.8 },
    ],
    eye: { at: 0.06, r: 0.02, ang: 0, col: '#191c22' },
    color: { dorsal: '#1f252e', flank: '#2a313b', belly: '#f4f6f8', line: [-0.3, -0.05, 0.05], fin: '#22272f',
      patch: { at: 0.17, around: 0.42, rs: 0.035, ra: 0.3, col: '#c9cfd6' } },
    swim: { mode: 'ray', freq: 0.42, amp: 0.3, waves: 0.35, head: 0, start: 0, pow: 1, flap: [0, 0, 0, 1] },
    speed: [1.0, 1.8], depth: [-2, -9],
    beh: { kind: 'cruise', groups: 2, count: 1, pull: 0.5, agility: 0.6, near: [12, 35], turn: 0.4, minWater: 3 },
  },
  {
    id: 'whaleshark', name: 'Whale shark', family: 'shark', length: 9, show: 1, sizeVar: 0.1, detail: 2, zones: ['reef', 'open', 'deep'],
    body: { at: [0, 0.05, 0.16, 0.38, 0.6, 0.8, 1], depth: [0.07, 0.11, 0.16, 0.18, 0.14, 0.07, 0.04], width: [0.15, 0.17, 0.2, 0.19, 0.13, 0.06, 0.035], belly: 0.45, sq: 2.3 },
    tail: { kind: 'heterocercal', len: 0.21, span: 0.34, lower: 0.8 },
    fins: [
      { t: 'dorsal', at: 0.47, root: 0.12, h: 0.1, sweep: 0.6 },
      { t: 'dorsal', at: 0.78, root: 0.04, h: 0.03, sweep: 0.7 },
      { t: 'anal', at: 0.8, root: 0.04, h: 0.03, sweep: 0.7 },
      { t: 'pectoral', at: 0.27, root: 0.07, h: 0.17, sweep: 0.9, elev: -18, shape: 'falcate', flap: 1 },
      { t: 'pelvic', at: 0.63, root: 0.05, h: 0.05, sweep: 0.8 },
    ],
    eye: { at: 0.05, r: 0.007, ang: -8, col: '#20262c' },
    color: { dorsal: '#3b5568', flank: '#4d687b', belly: '#eef2f2', line: [-0.3, -0.05, 0.06], fin: '#3d566a',
      spots: { cell: 0.036, r: 0.34, h: [-0.12, 1.1], s: [0.02, 0.95], col: '#eef3e6', jitter: 0.25 },
      stripes: { h: [0.3, 0.62], w: 0.035, until: 0.8, col: '#7f97a6' },
      bars: { s: [0.19, 0.27], n: 5, w: 0.2, h: [-0.4, 0.3], col: '#2a3f50' } },
    swim: { mode: 'lateral', freq: 0.28, amp: 0.08, waves: 0.8, head: 0.02, start: 0.2, pow: 1.5, flap: [0.04, 0, 0, 0.5] },
    speed: [0.9, 1.4], depth: [-12, -20],
    beh: { kind: 'cruise', groups: 1, count: 1, pull: 0.4, agility: 0.35, near: [30, 45], turn: 0.25, minWater: 5 },
  },  // ---- Phase 3 zone species. `zones` lists the atlas zone kinds a species lives in; `wk` overrides the family
  // weight factor (kg = wk * length^3); `protect` is the message shown when someone tries to spear it.
  // beh extras: site ('wreck': the group keeps near a wreck), bow (false: never rides a bow wave), arc (surfacing
  // arcs for 'pod' kinds), leap (flying fish glides), rare (chance a group shows up at all), floor (seabed band for 'reef' homes).
  // kelp forest
  {
    id: 'calicobass', name: 'Calico bass', family: 'bony', length: 0.45, show: 1.25, sizeVar: 0.13, detail: 1, zones: ['kelp'], wk: 16,
    body: { at: [0, 0.1, 0.33, 0.6, 0.85, 1], depth: [0.05, 0.2, 0.27, 0.24, 0.12, 0.08], width: [0.03, 0.09, 0.12, 0.1, 0.05, 0.035] },
    tail: { kind: 'emarginate', len: 0.18, span: 0.27 },
    fins: [
      { t: 'dorsal', at: 0.22, root: 0.3, h: 0.13, sweep: 0.45, shape: 'tri' },
      { t: 'dorsal', at: 0.55, root: 0.2, h: 0.1, sweep: 0.5, shape: 'round' },
      { t: 'pectoral', at: 0.27, root: 0.04, h: 0.14, sweep: 0.9, elev: -22, shape: 'round', flap: 1 },
      { t: 'pelvic', at: 0.33, root: 0.04, h: 0.09, sweep: 0.6 },
      { t: 'anal', at: 0.68, root: 0.1, h: 0.09, sweep: 0.5, shape: 'round' },
    ],
    eye: { at: 0.11, r: 0.036, ang: 24, col: '#d0a050' },
    color: { dorsal: '#4a4a2c', flank: '#76703f', belly: '#e6dfbf', line: [-0.4, 0.25, 0.12], fin: '#5e5a36',
      spots: { cell: 0.075, r: 0.42, h: [-0.25, 0.95], s: [0.12, 0.88], col: '#d6d0a0', jitter: 0.35 } },
    swim: { mode: 'lateral', freq: 2.4, amp: 0.075, waves: 0.85, head: 0.04, start: 0.3, pow: 1.6, flap: [0.4, 0, 0, 0.6] },
    speed: [0.5, 1.5], depth: [-3, -16],
    beh: { kind: 'school', groups: 3, count: 6, radius: 3, sep: 1.0, sepK: 1.4, pull: 0.2, agility: 1.6, near: [10, 40], turn: 0.8, minWater: 4 },
  },
  {
    id: 'sheephead', name: 'California sheephead', family: 'bony', length: 0.7, show: 1.1, sizeVar: 0.13, detail: 1, zones: ['kelp'], wk: 17,
    body: { at: [0, 0.1, 0.3, 0.58, 0.85, 1], depth: [0.07, 0.24, 0.29, 0.25, 0.13, 0.09], width: [0.04, 0.1, 0.13, 0.11, 0.05, 0.035], centre: [-0.03, 0, 0, 0, 0, 0] },
    tail: { kind: 'emarginate', len: 0.16, span: 0.27, col: '#1d1b20' },
    fins: [
      { t: 'dorsal', at: 0.25, root: 0.55, h: 0.08, sweep: 0.4, shape: 'round', col: '#2a2228' },
      { t: 'pectoral', at: 0.3, root: 0.04, h: 0.13, sweep: 0.8, elev: -20, shape: 'round', flap: 1, col: '#c03a50' },
      { t: 'pelvic', at: 0.36, root: 0.04, h: 0.08, sweep: 0.6, col: '#2a2228' },
      { t: 'anal', at: 0.66, root: 0.2, h: 0.08, sweep: 0.4, shape: 'round', col: '#2a2228' },
    ],
    eye: { at: 0.11, r: 0.03, ang: 28, col: '#e0a040' },
    color: { dorsal: '#b8304a', flank: '#d84a5c', belly: '#f4f0ea', line: [-0.6, 0.2, 0.1], fin: '#2a2228',
      skin: { col: '#1f1c22', head: 0.3, tail: 0.74 } },
    swim: { mode: 'lateral', freq: 1.6, amp: 0.07, waves: 0.8, head: 0.04, start: 0.3, pow: 1.6, flap: [0.6, 0, 0, 1.2] },
    speed: [0.4, 1.2], depth: [-4, -20],
    beh: { kind: 'cruise', groups: 3, count: 1, pull: 0.5, agility: 1.0, near: [10, 35], turn: 0.7, minWater: 4, above: 1.4 },
  },
  {
    id: 'garibaldi', name: 'Garibaldi', family: 'bony', length: 0.28, show: 1.8, sizeVar: 0.12, detail: 1, zones: ['kelp'], wk: 32,
    protect: 'Garibaldi are protected. Let it guard its patch of rock.',
    body: { at: [0, 0.12, 0.35, 0.6, 0.85, 1], depth: [0.08, 0.33, 0.42, 0.38, 0.2, 0.14], width: [0.04, 0.12, 0.16, 0.14, 0.07, 0.04] },
    tail: { kind: 'emarginate', len: 0.2, span: 0.36 },
    fins: [
      { t: 'dorsal', at: 0.3, root: 0.5, h: 0.13, sweep: 0.4, shape: 'round' },
      { t: 'pectoral', at: 0.3, root: 0.05, h: 0.15, sweep: 0.6, elev: -15, shape: 'round', flap: 1 },
      { t: 'pelvic', at: 0.38, root: 0.04, h: 0.1, sweep: 0.6, shape: 'round' },
      { t: 'anal', at: 0.68, root: 0.18, h: 0.12, sweep: 0.4, shape: 'round' },
    ],
    eye: { at: 0.13, r: 0.045, ang: 22, col: '#ffd060' },
    color: { dorsal: '#ff6a00', flank: '#ff7a10', belly: '#ff9a3a', line: [-0.5, 0.5, 0.2], fin: '#ff7000' },
    swim: { mode: 'lateral', freq: 2.8, amp: 0.07, waves: 0.8, head: 0.06, start: 0.3, pow: 1.4, flap: [0.6, 0, 0, 1.4] },
    speed: [0.3, 0.9], depth: [-2, -16],
    beh: { kind: 'reef', groups: 4, count: 2, radius: 1.6, sep: 0.6, sepK: 1.5, pull: 0.5, agility: 2.4, near: [8, 26], above: 1.1, floor: [-3, -20] },
  },
  {
    id: 'seal', name: 'Harbour seal', family: 'seal', length: 1.7, show: 1, sizeVar: 0.1, detail: 2, zones: ['kelp'], wk: 18,
    protect: 'Seals are protected. Watch them play; do not spear them.',
    body: { at: [0, 0.05, 0.12, 0.19, 0.4, 0.66, 0.86, 1], depth: [0.05, 0.1, 0.13, 0.14, 0.21, 0.18, 0.09, 0.05],
      width: [0.05, 0.1, 0.13, 0.14, 0.22, 0.18, 0.08, 0.05], centre: [-0.01, 0, 0.005, 0, 0, 0, 0, 0], belly: 0.5 },
    tail: { kind: 'forked', len: 0.15, span: 0.26, col: '#55595e' },
    fins: [
      { t: 'pectoral', at: 0.28, root: 0.06, h: 0.12, sweep: 0.5, elev: -45, ang: -40, shape: 'round', flap: 1, col: '#5f6368' },
    ],
    eye: { at: 0.07, r: 0.022, ang: 28, col: '#101216' },
    color: { dorsal: '#6c7176', flank: '#9aa0a2', belly: '#d8d5ca', line: [-0.45, 0.15, 0.14], fin: '#5f6368',
      spots: { cell: 0.045, r: 0.32, h: [-0.3, 1.1], s: [0.12, 0.95], col: '#3c4044', jitter: 0.45 } },
    swim: { mode: 'lateral', freq: 1.1, amp: 0.1, waves: 0.6, head: 0.02, start: 0.45, pow: 2.0, flap: [0.25, 0, 0, 0.5] },
    speed: [1.2, 4], depth: [-1.5, -8],
    beh: { kind: 'pod', groups: 2, count: 2, radius: 3, sep: 1.6, sepK: 2, pull: 0.5, agility: 2.2, near: [12, 30], turn: 1.2, minWater: 3, bow: false,
      arc: { T: 1.3, top: 0.05, every: [3, 9] } },
  },
  // deep water
  {
    id: 'swordfish', name: 'Swordfish', family: 'bony', length: 2.6, show: 1, sizeVar: 0.12, detail: 1, zones: ['deep'], wk: 8,
    bill: { len: 0.3, r: 0.016, col: '#2e2b3a' },
    body: { at: [0, 0.08, 0.3, 0.55, 0.8, 1], depth: [0.035, 0.12, 0.17, 0.15, 0.08, 0.04], width: [0.03, 0.1, 0.14, 0.12, 0.06, 0.035] },
    tail: { kind: 'lunate', len: 0.14, span: 0.42 },
    fins: [
      { t: 'dorsal', at: 0.2, root: 0.1, h: 0.15, sweep: 0.75, shape: 'falcate' },
      { t: 'dorsal', at: 0.9, root: 0.03, h: 0.03, sweep: 0.8 },
      { t: 'anal', at: 0.62, root: 0.06, h: 0.06, sweep: 0.8, shape: 'falcate' },
      { t: 'pectoral', at: 0.23, root: 0.04, h: 0.15, sweep: 1.3, elev: -30, shape: 'falcate', flap: 1 },
    ],
    eye: { at: 0.09, r: 0.03, ang: 14, col: '#6a84a8' },
    color: { dorsal: '#332e48', flank: '#7a7690', belly: '#d6d4dc', line: [-0.35, 0.25, 0.1], fin: '#2c2840' },
    swim: { mode: 'lateral', freq: 1.6, amp: 0.08, waves: 0.55, head: 0.0, start: 0.55, pow: 2.2, flap: [0, 0, 0, 1] },
    speed: [1.8, 6], depth: [-6, -30],
    beh: { kind: 'cruise', groups: 2, count: 1, pull: 0.4, agility: 0.8, near: [30, 60], turn: 0.5, minWater: 14 },
  },
  {
    id: 'marlin', name: 'Blue marlin', family: 'bony', length: 3.0, show: 1, sizeVar: 0.12, detail: 1, zones: ['deep', 'open'], wk: 7,
    bill: { len: 0.22, r: 0.012, col: '#14284e' },
    body: { at: [0, 0.08, 0.28, 0.55, 0.8, 1], depth: [0.035, 0.12, 0.16, 0.14, 0.07, 0.035], width: [0.03, 0.09, 0.12, 0.1, 0.05, 0.03] },
    tail: { kind: 'lunate', len: 0.13, span: 0.44 },
    fins: [
      { t: 'dorsal', at: 0.12, root: 0.48, h: 0.15, sweep: 0.25, shape: 'falcate', col: '#1a3c8a' },
      { t: 'anal', at: 0.62, root: 0.08, h: 0.07, sweep: 0.8, shape: 'falcate' },
      { t: 'pectoral', at: 0.22, root: 0.04, h: 0.16, sweep: 1.3, elev: -25, shape: 'falcate', flap: 1 },
      { t: 'pelvic', at: 0.3, root: 0.02, h: 0.1, sweep: 0.9 },
    ],
    eye: { at: 0.08, r: 0.024, ang: 12, col: '#c0d0e0' },
    color: { dorsal: '#0f2f6e', flank: '#3c78b8', belly: '#e8eef4', line: [-0.3, 0.25, 0.08], fin: '#18346e',
      bars: { s: [0.22, 0.82], n: 13, w: 0.22, h: [-0.25, 0.55], col: '#8ad0f4' } },
    swim: { mode: 'lateral', freq: 1.5, amp: 0.08, waves: 0.55, head: 0.0, start: 0.55, pow: 2.2, flap: [0, 0, 0, 1] },
    speed: [2, 7], depth: [-3, -22],
    beh: { kind: 'cruise', groups: 2, count: 1, pull: 0.4, agility: 0.9, near: [30, 60], turn: 0.6, minWater: 12 },
  },
  {
    id: 'giantsquid', name: 'Giant squid', family: 'squid', length: 2.6, show: 1, sizeVar: 0.1, detail: 2, zones: ['deep'], wk: 11,
    protect: 'The giant squid is far too big to take. Watch it from a safe distance.',
    body: { at: [0, 0.08, 0.3, 0.6, 0.7, 0.76, 0.86, 1], depth: [0.02, 0.09, 0.15, 0.14, 0.09, 0.11, 0.1, 0.07],
      width: [0.02, 0.09, 0.15, 0.14, 0.09, 0.12, 0.11, 0.08] },
    tail: { kind: 'none' },
    fins: [
      { t: 'pectoral', at: 0.04, root: 0.2, h: 0.12, sweep: 0.3, elev: 0, ang: 0, shape: 'round', flap: 1 },
      { t: 'arms', at: 0.97, n: 8, len: 0.85, w: 0.028, spread: 0.6 },
      { t: 'arms', at: 0.97, n: 2, len: 2.0, w: 0.013, spread: 0.25, club: 0.05, rot: 0.4 },
    ],
    eye: { at: 0.8, r: 0.045, ang: 10, col: '#ece2b0' },
    color: { dorsal: '#a33042', flank: '#cf5e64', belly: '#f0c4b4', line: [-0.4, 0.3, 0.15], fin: '#b84452',
      spots: { cell: 0.04, r: 0.42, h: [-0.6, 1.1], s: [0.0, 1.0], col: '#701626', jitter: 0.5 } },
    swim: { mode: 'lateral', freq: 0.45, amp: 0.07, waves: 0.7, head: 0.0, start: 0.92, pow: 1.2, flap: [0.45, 0, 0, 1] },
    speed: [0.5, 1.4], depth: [-12, -30],
    beh: { kind: 'cruise', groups: 1, count: 1, pull: 0.4, agility: 0.5, near: [40, 60], turn: 0.4, minWater: 24, rare: 0.3 },
  },
  {
    id: 'humpback', name: 'Humpback whale', family: 'cetacean', length: 13, show: 1, sizeVar: 0.08, detail: 2, zones: ['deep', 'open'], wk: 14,
    protect: 'Whales are protected. Keep your distance and enjoy the view.',
    body: { at: [0, 0.05, 0.12, 0.25, 0.45, 0.65, 0.85, 1], depth: [0.04, 0.1, 0.15, 0.19, 0.19, 0.14, 0.06, 0.035],
      width: [0.05, 0.12, 0.16, 0.18, 0.17, 0.11, 0.045, 0.03], centre: [-0.012, 0, 0, 0, 0, 0, 0, 0], belly: 0.55 },
    tail: { kind: 'fluke', len: 0.1, span: 0.3, col: '#30343c' },
    fins: [
      { t: 'pectoral', at: 0.27, root: 0.06, h: 0.31, sweep: 0.5, elev: -25, ang: -30, shape: 'falcate', flap: 1, col: '#e4e6e6' },
      { t: 'dorsal', at: 0.63, root: 0.07, h: 0.03, sweep: 0.9 },
    ],
    eye: { at: 0.1, r: 0.006, ang: -10, col: '#1a1c20' },
    color: { dorsal: '#262a32', flank: '#363c46', belly: '#d8d8d4', line: [-0.5, 0.0, 0.12], fin: '#2c3038',
      stripes: { h: [-0.62, -0.74, -0.86], w: 0.018, until: 0.5, col: '#80848c' } },
    swim: { mode: 'vertical', freq: 0.22, amp: 0.07, waves: 0.5, head: 0.0, start: 0.4, pow: 2.0, flap: [0.12, 0, 0, 0.5] },
    speed: [1.2, 2.4], depth: [-4, -10],
    beh: { kind: 'pod', groups: 1, count: 2, radius: 14, sep: 9, sepK: 1.5, pull: 0.3, agility: 0.4, near: [50, 70], turn: 0.2, minWater: 16, bow: false,
      arc: { T: 7, top: -0.55, base: -6, every: [10, 26] } },
  },
  // wreck field
  {
    id: 'goliath', name: 'Goliath grouper', family: 'bony', length: 2.0, show: 1, sizeVar: 0.12, detail: 2, zones: ['wreck'], wk: 37,
    body: { at: [0, 0.1, 0.3, 0.55, 0.8, 1], depth: [0.06, 0.24, 0.3, 0.27, 0.16, 0.12], width: [0.05, 0.17, 0.22, 0.19, 0.09, 0.06], centre: [-0.02, 0, 0, 0, 0, 0] },
    tail: { kind: 'rounded', len: 0.16, span: 0.27 },
    fins: [
      { t: 'dorsal', at: 0.3, root: 0.46, h: 0.07, sweep: 0.4, shape: 'round' },
      { t: 'pectoral', at: 0.3, root: 0.06, h: 0.15, sweep: 0.5, elev: -25, shape: 'round', flap: 1 },
      { t: 'pelvic', at: 0.35, root: 0.05, h: 0.09, sweep: 0.6, shape: 'round' },
      { t: 'anal', at: 0.68, root: 0.12, h: 0.09, sweep: 0.4, shape: 'round' },
    ],
    eye: { at: 0.1, r: 0.02, ang: 26, col: '#c8a050' },
    color: { dorsal: '#544c32', flank: '#7e7550', belly: '#c6bd98', line: [-0.45, 0.3, 0.15], fin: '#4a4430',
      bars: { s: [0.16, 0.86], n: 5, w: 0.35, h: [-0.5, 0.65], col: '#3a3626' },
      spots: { cell: 0.03, r: 0.32, h: [-0.2, 1.0], s: [0.0, 0.5], col: '#2c281c', jitter: 0.3 } },
    swim: { mode: 'lateral', freq: 0.6, amp: 0.06, waves: 0.8, head: 0.03, start: 0.3, pow: 1.6, flap: [0.35, 0, 0, 0.8] },
    speed: [0.25, 0.9], depth: [-8, -30],
    beh: { kind: 'reef', groups: 3, count: 1, radius: 2, pull: 0.4, agility: 0.8, near: [14, 30], above: 1.6, minWater: 6, site: 'wreck' },
  },
  {
    id: 'amberjack', name: 'Greater amberjack', family: 'bony', length: 1.2, show: 1, sizeVar: 0.13, detail: 1, zones: ['wreck'], wk: 14.5,
    body: { at: [0, 0.08, 0.3, 0.55, 0.8, 1], depth: [0.04, 0.17, 0.23, 0.2, 0.09, 0.05], width: [0.03, 0.09, 0.12, 0.1, 0.05, 0.03] },
    tail: { kind: 'forked', len: 0.18, span: 0.34 },
    fins: [
      { t: 'dorsal', at: 0.24, root: 0.06, h: 0.05, sweep: 0.6 },
      { t: 'dorsal', at: 0.4, root: 0.38, h: 0.09, sweep: 0.4, shape: 'falcate' },
      { t: 'anal', at: 0.62, root: 0.22, h: 0.07, sweep: 0.4, shape: 'falcate' },
      { t: 'pectoral', at: 0.26, root: 0.03, h: 0.1, sweep: 1.0, elev: -15, shape: 'falcate', flap: 1 },
      { t: 'pelvic', at: 0.3, root: 0.03, h: 0.07, sweep: 0.7 },
    ],
    eye: { at: 0.09, r: 0.026, ang: 16, col: '#d8d0b0' },
    color: { dorsal: '#56645c', flank: '#b4b8aa', belly: '#eceee6', line: [-0.3, 0.32, 0.1], fin: '#c49a48',
      stripes: { h: [0.12], w: 0.06, until: 0.92, col: '#d8a440' },
      patch: { at: 0.07, around: 0.3, rs: 0.05, ra: 0.06, col: '#34362e' } },
    swim: { mode: 'lateral', freq: 2.4, amp: 0.08, waves: 0.6, head: 0.0, start: 0.45, pow: 2.0, flap: [0.2, 0, 0, 1] },
    speed: [1.2, 3.5], depth: [-6, -26],
    beh: { kind: 'school', groups: 2, count: 8, radius: 4, sep: 1.6, sepK: 1.6, pull: 0.25, agility: 1.6, near: [15, 40], turn: 1.0, minWater: 6, site: 'wreck', leash: 45 },
  },
  {
    id: 'moray', name: 'Spotted moray', family: 'bony', length: 1.4, show: 1, sizeVar: 0.13, detail: 1, zones: ['wreck'], wk: 3.6,
    body: { at: [0, 0.05, 0.14, 0.5, 0.85, 1], depth: [0.035, 0.075, 0.085, 0.08, 0.06, 0.03], width: [0.03, 0.055, 0.06, 0.05, 0.035, 0.012] },
    tail: { kind: 'none' },
    fins: [
      { t: 'dorsal', at: 0.12, root: 0.86, h: 0.03, sweep: 0.15, shape: 'round' },
      { t: 'anal', at: 0.5, root: 0.48, h: 0.025, sweep: 0.15, shape: 'round' },
    ],
    eye: { at: 0.05, r: 0.012, ang: 30, col: '#e8d890' },
    color: { dorsal: '#4a3c20', flank: '#c4b07a', belly: '#dccca0', line: [-0.4, 0.4, 0.2], fin: '#a89058',
      spots: { cell: 0.024, r: 0.55, h: [-0.9, 1.1], s: [0.02, 1.0], col: '#2a2214', jitter: 0.35 } },
    swim: { mode: 'lateral', freq: 1.1, amp: 0.13, waves: 1.3, head: 0.25, start: 0.0, pow: 1.0, flap: [0, 0, 0, 1] },
    speed: [0.3, 0.8], depth: [-6, -30],
    beh: { kind: 'reef', groups: 3, count: 1, radius: 1.5, pull: 0.5, agility: 1.2, near: [12, 30], above: 0.5, minWater: 5, site: 'wreck' },
  },
  // seagrass flats
  {
    id: 'bonefish', name: 'Bonefish', family: 'bony', length: 0.6, show: 1.15, sizeVar: 0.13, detail: 1, zones: ['flats'], wk: 13,
    body: { at: [0, 0.1, 0.3, 0.58, 0.82, 1], depth: [0.04, 0.15, 0.2, 0.17, 0.08, 0.05], width: [0.03, 0.08, 0.11, 0.09, 0.045, 0.03], centre: [-0.015, 0, 0, 0, 0, 0] },
    tail: { kind: 'forked', len: 0.2, span: 0.32 },
    fins: [
      { t: 'dorsal', at: 0.38, root: 0.14, h: 0.11, sweep: 0.5, shape: 'falcate' },
      { t: 'pectoral', at: 0.25, root: 0.03, h: 0.1, sweep: 0.9, elev: -25, flap: 1 },
      { t: 'pelvic', at: 0.5, root: 0.03, h: 0.07, sweep: 0.7 },
      { t: 'anal', at: 0.76, root: 0.06, h: 0.05, sweep: 0.5 },
    ],
    eye: { at: 0.1, r: 0.03, ang: 18, col: '#e0e8ec' },
    color: { dorsal: '#6a8288', flank: '#c8d4d6', belly: '#f4f8f8', line: [-0.25, 0.35, 0.1], fin: '#a8b8bc',
      stripes: { h: [0.15, 0.35, 0.55], w: 0.025, until: 0.85, col: '#8aa0a6' } },
    swim: { mode: 'lateral', freq: 2.6, amp: 0.08, waves: 0.8, head: 0.04, start: 0.3, pow: 1.6, flap: [0.3, 0, 0, 0.8] },
    speed: [0.6, 2.5], depth: [-0.6, -3],
    beh: { kind: 'school', groups: 3, count: 6, radius: 2.5, sep: 1.0, sepK: 1.6, pull: 0.25, agility: 1.8, near: [10, 30], turn: 1.0, minWater: 0.8, above: 0.45 },
  },
  {
    id: 'permit', name: 'Permit', family: 'bony', length: 0.8, show: 1.05, sizeVar: 0.13, detail: 1, zones: ['flats'], wk: 19.5,
    body: { at: [0, 0.1, 0.3, 0.55, 0.82, 1], depth: [0.08, 0.34, 0.42, 0.34, 0.12, 0.06], width: [0.03, 0.08, 0.1, 0.08, 0.04, 0.025], centre: [-0.06, 0, 0.01, 0, 0, 0] },
    tail: { kind: 'forked', len: 0.22, span: 0.44, col: '#3a3c40' },
    fins: [
      { t: 'dorsal', at: 0.42, root: 0.3, h: 0.14, sweep: 0.5, shape: 'falcate', col: '#3a3c40' },
      { t: 'anal', at: 0.5, root: 0.28, h: 0.14, sweep: 0.5, shape: 'falcate', col: '#3a3c40' },
      { t: 'pectoral', at: 0.25, root: 0.03, h: 0.12, sweep: 1.1, elev: -15, shape: 'falcate', flap: 1 },
      { t: 'pelvic', at: 0.3, root: 0.03, h: 0.06, sweep: 0.6, col: '#e0a040' },
    ],
    eye: { at: 0.11, r: 0.035, ang: 20, col: '#e8e4d0' },
    color: { dorsal: '#5a646a', flank: '#c8ccce', belly: '#f2f0e4', line: [-0.3, 0.3, 0.12], fin: '#3a3c40' },
    swim: { mode: 'lateral', freq: 2.0, amp: 0.075, waves: 0.7, head: 0.03, start: 0.4, pow: 1.8, flap: [0.2, 0, 0, 1] },
    speed: [0.7, 2.4], depth: [-1, -4],
    beh: { kind: 'school', groups: 2, count: 4, radius: 3, sep: 1.2, sepK: 1.5, pull: 0.2, agility: 1.5, near: [12, 35], turn: 0.9, minWater: 1.2 },
  },
  {
    id: 'stingray', name: 'Southern stingray', family: 'ray', length: 1.6, show: 1, sizeVar: 0.12, detail: 2, zones: ['flats'], wk: 11,
    protect: 'Stingrays are best left alone. That tail carries a barb.',
    body: { at: [0, 0.07, 0.18, 0.3, 0.4, 0.48, 0.56, 0.66, 1], depth: [0.03, 0.06, 0.08, 0.08, 0.065, 0.04, 0.02, 0.014, 0.006],
      width: [0.24, 0.62, 0.86, 0.86, 0.62, 0.28, 0.05, 0.02, 0.006], belly: 0.35 },
    tail: { kind: 'none' },
    fins: [],
    eye: { at: 0.13, r: 0.014, ang: 70, col: '#2a2418' },
    color: { dorsal: '#76694f', flank: '#857858', belly: '#f2eee2', line: [-0.3, -0.1, 0.05], fin: '#6e6248',
      spots: { cell: 0.05, r: 0.3, h: [0.2, 1.1], s: [0.05, 0.55], col: '#5e5240', jitter: 0.5 } },
    swim: { mode: 'ray', freq: 0.55, amp: 0.1, waves: 1.0, head: 0, start: 0, pow: 1, flap: [0, 0, 0, 1] },
    speed: [0.4, 1.0], depth: [-0.8, -4],
    beh: { kind: 'cruise', groups: 4, count: 1, pull: 0.5, agility: 0.7, near: [10, 30], turn: 0.5, minWater: 0.8, above: 0.3 },
  },
  // open ocean
  {
    id: 'mahi', name: 'Mahi-mahi', family: 'bony', length: 1.2, show: 1, sizeVar: 0.13, detail: 1, zones: ['open'], wk: 8.7,
    body: { at: [0, 0.05, 0.15, 0.4, 0.75, 1], depth: [0.1, 0.2, 0.22, 0.17, 0.08, 0.04], width: [0.04, 0.07, 0.08, 0.07, 0.04, 0.025] },
    tail: { kind: 'forked', len: 0.2, span: 0.38, col: '#c8b83a' },
    fins: [
      { t: 'dorsal', at: 0.06, root: 0.8, h: 0.08, sweep: 0.25, shape: 'round', col: '#1e6aa0' },
      { t: 'anal', at: 0.48, root: 0.42, h: 0.06, sweep: 0.25, shape: 'round', col: '#d8c840' },
      { t: 'pectoral', at: 0.2, root: 0.03, h: 0.1, sweep: 0.9, elev: -18, flap: 1, col: '#d8c840' },
    ],
    eye: { at: 0.07, r: 0.022, ang: 10, col: '#2a2a2a' },
    color: { dorsal: '#1f8a6e', flank: '#d6c63e', belly: '#f2ea96', line: [-0.4, 0.3, 0.14], fin: '#d8c840',
      spots: { cell: 0.04, r: 0.35, h: [-0.3, 0.8], s: [0.1, 0.85], col: '#2a6ad6', jitter: 0.4 } },
    swim: { mode: 'lateral', freq: 2.6, amp: 0.085, waves: 0.7, head: 0.02, start: 0.35, pow: 1.8, flap: [0.2, 0, 0, 1] },
    speed: [2, 5], depth: [-1, -9],
    beh: { kind: 'school', groups: 2, count: 5, radius: 4, sep: 1.6, sepK: 1.6, pull: 0.25, agility: 1.8, near: [20, 40], turn: 1.2, minWater: 6 },
  },
  {
    id: 'flyingfish', name: 'Flying fish', family: 'bony', length: 0.3, show: 1.6, sizeVar: 0.12, detail: 0, zones: ['open'], wk: 9,
    body: { at: [0, 0.1, 0.3, 0.55, 0.8, 1], depth: [0.03, 0.12, 0.15, 0.13, 0.08, 0.05], width: [0.03, 0.09, 0.12, 0.1, 0.06, 0.03] },
    tail: { kind: 'forked', len: 0.2, span: 0.3 },
    fins: [
      { t: 'pectoral', at: 0.25, root: 0.08, h: 0.5, sweep: 0.55, elev: -4, ang: 5, shape: 'round', col: '#9ec4e6' },
      { t: 'pelvic', at: 0.58, root: 0.05, h: 0.2, sweep: 0.6, elev: -10, shape: 'round', col: '#9ec4e6' },
      { t: 'dorsal', at: 0.66, root: 0.12, h: 0.05, sweep: 0.5 },
    ],
    eye: { at: 0.09, r: 0.04, ang: 15, col: '#e8eef4' },
    color: { dorsal: '#1c4a8c', flank: '#86b2d8', belly: '#eef4f8', line: [-0.2, 0.3, 0.06], fin: '#9ec4e6' },
    swim: { mode: 'lateral', freq: 5, amp: 0.08, waves: 0.9, head: 0.05, start: 0.3, pow: 1.6, flap: [0, 0, 0, 1] },
    speed: [1.4, 3.6], depth: [-0.4, -2],
    beh: { kind: 'school', groups: 1, count: 24, radius: 3, sep: 0.7, sepK: 2, pull: 0.25, agility: 2.4, near: [16, 34], turn: 1.2, minWater: 3,
      leap: { T: 1.7, h: 0.9, every: [3, 12], speed: 9 } },
  },
  {
    id: 'sailfish', name: 'Sailfish', family: 'bony', length: 2.5, show: 1, sizeVar: 0.12, detail: 1, zones: ['open'], wk: 3,
    bill: { len: 0.2, r: 0.01, col: '#1a2a54' },
    body: { at: [0, 0.08, 0.28, 0.55, 0.8, 1], depth: [0.03, 0.1, 0.13, 0.12, 0.06, 0.03], width: [0.025, 0.07, 0.09, 0.08, 0.04, 0.025] },
    tail: { kind: 'lunate', len: 0.13, span: 0.38 },
    fins: [
      { t: 'dorsal', at: 0.1, root: 0.56, h: 0.24, sweep: 0.15, shape: 'round', col: '#22428e' },
      { t: 'anal', at: 0.62, root: 0.07, h: 0.06, sweep: 0.8, shape: 'falcate' },
      { t: 'pectoral', at: 0.22, root: 0.03, h: 0.12, sweep: 1.2, elev: -25, shape: 'falcate', flap: 1 },
      { t: 'pelvic', at: 0.28, root: 0.02, h: 0.14, sweep: 0.8 },
    ],
    eye: { at: 0.08, r: 0.024, ang: 12, col: '#c0d0e0' },
    color: { dorsal: '#14306a', flank: '#4a80b8', belly: '#eaf0f4', line: [-0.3, 0.25, 0.08], fin: '#1c3a7e',
      bars: { s: [0.2, 0.8], n: 15, w: 0.18, h: [-0.2, 0.5], col: '#a8dcf8' } },
    swim: { mode: 'lateral', freq: 1.7, amp: 0.08, waves: 0.55, head: 0.0, start: 0.55, pow: 2.2, flap: [0, 0, 0, 1] },
    speed: [2, 7], depth: [-1.5, -12],
    beh: { kind: 'cruise', groups: 2, count: 1, pull: 0.4, agility: 1.0, near: [25, 50], turn: 0.7, minWater: 8 },
  },
];

// ---------------------------------------------------------------------------------------------
// 2. Mesh generator
// ---------------------------------------------------------------------------------------------
const PAIRED = new Set(['pectoral', 'pelvic']);
const D2R = Math.PI / 180;

// Cubic Hermite through the stations (Catmull-Rom style tangents, non-uniform spacing).
function interp(at, v, t) {
  const n = at.length;
  if (t <= at[0]) return v[0];
  if (t >= at[n - 1]) return v[n - 1];
  let i = 0; while (t > at[i + 1]) i++;
  const slope = (k) => k <= 0 ? (v[1] - v[0]) / (at[1] - at[0]) : k >= n - 1 ? (v[n - 1] - v[n - 2]) / (at[n - 1] - at[n - 2])
    : (v[k + 1] - v[k - 1]) / (at[k + 1] - at[k - 1]);
  const h = at[i + 1] - at[i], u = (t - at[i]) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v[i] + (u3 - 2 * u2 + u) * slope(i) * h + (-2 * u3 + 3 * u2) * v[i + 1] + (u3 - u2) * slope(i + 1) * h;
}

class Mesher {
  constructor() { this.p = []; this.c = []; this.rig = []; this.surf = []; this.idx = []; }
  // part: 0 body, 1 fin, 2 front flapping fin, 3 rear flapping fin, 4 eye. (px, py) pivot for flapping.
  v(x, y, z, col, s, part, px, py, a, b, c) {
    this.p.push(x, y, z); this.c.push(col.r, col.g, col.b); this.rig.push(s, part, px, py); this.surf.push(a, b, c);
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aRig', new THREE.Float32BufferAttribute(this.rig, 4));
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.surf, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

// Body frame helpers shared by the loft, fins, tail and eyes.
function bodyFrame(sp) {
  const L = sp.length, B = sp.body, T = sp.tail ?? { kind: 'none' };
  const bodyEnd = 1 - (T.kind === 'none' ? 0 : T.len);
  const sec = (b) => {
    const d = Math.max(interp(B.at, B.depth, b), 0.004) * L, bel = B.belly ?? 0.5;
    return { w: Math.max(interp(B.at, B.width, b), 0.004) * L * 0.5, dt: d * (1 - bel), db: d * bel,
      cy: B.centre ? interp(B.at, B.centre, b) * L : 0 };
  };
  const e = 2 / (B.sq ?? 2);
  // Point on a section; th = 90deg is the dorsal midline. Returns [x, y, normalized height].
  const ring = (S, th) => {
    const c = Math.cos(th), s = Math.sin(th);
    const xc = Math.sign(c) * Math.abs(c) ** e, ys = Math.sign(s) * Math.abs(s) ** e;
    return [S.w * xc, S.cy + (ys > 0 ? S.dt : S.db) * ys, ys];
  };
  return { L, bodyEnd, sec, ring, zOf: (s) => L * (0.42 - s) };
}

function addBody(m, sp, F) {
  const det = sp._lo ? [8, 6] : [[12, 8], [20, 12], [28, 16]][sp.detail ?? 1], N = det[0], M = det[1];
  const white = new THREE.Color(1, 1, 1), rings = [];
  let first, last;
  for (let i = 0; i <= N; i++) {
    const b = (1 - Math.cos(Math.PI * i / N)) / 2, s = b * F.bodyEnd, S = F.sec(b), z = F.zOf(s);
    const pts = [];
    for (let j = 0; j < M; j++) pts.push(F.ring(S, Math.PI / 2 + 2 * Math.PI * j / M));
    const around = new Array(M).fill(0);
    for (let j = 1; j <= M / 2; j++) {
      around[j] = around[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]);
      around[M - j] = around[j];
    }
    rings.push(pts.map((p, j) => m.v(p[0], p[1], z, white, s, 0, 0, 0, s * F.L, around[j], p[2])));
    if (i === 0) first = { S, z, s }; last = { S, z, s };
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const j1 = (j + 1) % M;
    m.quad(rings[i][j], rings[i + 1][j], rings[i + 1][j1], rings[i][j1]);
  }
  // Caps: rounded nose, closed peduncle.
  const nose = m.v(0, first.S.cy, first.z + 0.4 * Math.min(first.S.w, first.S.dt + first.S.db), white, 0, 0, 0, 0, 0, 0, 0);
  const tail = m.v(0, last.S.cy, last.z - 0.002, white, last.s, 0, 0, 0, last.s * F.L, 0, 0);
  for (let j = 0; j < M; j++) {
    const j1 = (j + 1) % M;
    m.tri(nose, rings[0][j], rings[0][j1]);
    m.tri(tail, rings[N][j1], rings[N][j]);
  }
}

// Fin outline: edge(u) for u in [0, 1] runs root-front -> tip -> root-rear, in (a back, b out) metres.
function finEdge(shape, r, h, sweep) {
  const tip = [sweep * h, h], end = [r, 0];
  const mid = [(tip[0] + r) / 2, h / 2];
  let c1, c2;
  if (shape === 'falcate') { c1 = [tip[0] * 0.2, h * 0.75]; c2 = [mid[0] - 0.3 * h, mid[1] - 0.25 * h]; }
  else if (shape === 'round') { c1 = [tip[0] * 0.1 - 0.15 * h, h * 0.8]; c2 = [mid[0] + 0.3 * h, mid[1] + 0.2 * h]; }
  else { c1 = [tip[0] / 2, h / 2]; c2 = mid; }
  const bez = (p0, c, p1, t) => [0, 1].map((k) => (1 - t) * (1 - t) * p0[k] + 2 * (1 - t) * t * c[k] + t * t * p1[k]);
  return (u) => u < 0.5 ? bez([0, 0], c1, tip, u * 2) : bez(tip, c2, end, u * 2 - 1);
}

// Builds a strip between a root line and an edge line. place(a, b) -> [x, y, z].
function addStrip(m, K, root, edge, place, col, part, piv, sOf, tipOf) {
  let prev = null;
  for (let k = 0; k <= K; k++) {
    const u = k / K, pair = [root(u), edge(u)].map(([a, b]) => {
      const [x, y, z] = place(a, b);
      return m.v(x, y, z, col, sOf(a), part, piv[0], piv[1], tipOf(a, b), piv[2], 0);
    });
    if (prev) m.quad(prev[0], pair[0], pair[1], prev[1]);
    prev = pair;
  }
}

function addFin(m, sp, f, F) {
  const L = F.L, K = sp._lo ? 2 : sp.detail === 0 ? 5 : 8, col = new THREE.Color(f.col ?? sp.color.fin);
  if (f.t === 'arms') { addArms(m, sp, f, F, col); return; }
  if (f.t === 'finlets') {
    const n = f.n;
    for (let i = 0; i < n; i++) {
      const b = f.from + (f.to - f.from) * (i / (n - 1));
      for (const t of ['dorsal', 'anal']) addFin(m, sp, { t, at: b, root: (f.to - f.from) * 0.7 / n * F.bodyEnd, h: f.h * (1 - 0.3 * i / n), sweep: 0.7, col: f.col }, F);
    }
    return;
  }
  const dorsal = f.t === 'dorsal';
  const elev = (f.elev ?? (dorsal ? 90 : f.t === 'anal' ? -90 : f.t === 'pelvic' ? -55 : -20)) * D2R;
  const ang = (f.ang ?? (dorsal ? 90 : f.t === 'anal' ? -90 : f.t === 'pelvic' ? -60 : -15)) * D2R;
  const part = f.flap === 1 ? 2 : f.flap === 2 ? 3 : 1;
  const r = f.root * L, h = f.h * L, edge = finEdge(f.shape ?? 'tri', r, h, f.sweep ?? 0.5);
  const S = F.sec(f.at), s0 = f.at * F.bodyEnd, z0 = F.zOf(s0);
  for (const side of PAIRED.has(f.t) ? [1, -1] : [1]) {
    const [rx, ry] = F.ring(S, side > 0 ? ang : Math.PI - ang);
    const ax = rx * 0.88, ay = S.cy + (ry - S.cy) * 0.88;
    const bx = side * Math.cos(elev), by = Math.sin(elev);
    addStrip(m, K, (u) => [r * u, 0], edge, (a, b) => [ax + bx * b, ay + by * b, z0 - a], col, part, [ax, ay, z0],
      (a) => Math.min(1, Math.max(0, s0 + a / L)), (a, b) => b / h);
  }
}

// Squid arms: n tapering ribbons trailing back from a ring at body fraction f.at (optional club at the tip).
function addArms(m, sp, f, F, col) {
  const L = F.L, S = F.sec(f.at), s0 = f.at * F.bodyEnd, z0 = F.zOf(s0), len = f.len * L, K = 10;
  for (let k = 0; k < f.n; k++) {
    const th = (f.rot ?? 0) + 2 * Math.PI * (k + 0.5) / f.n, [rx, ry] = F.ring(S, th), ox = rx * 0.55, oy = S.cy + (ry - S.cy) * 0.55;
    const ux = Math.cos(th), uy = Math.sin(th);   // radial direction; the ribbon lies across it
    let prev = null;
    for (let j = 0; j <= K; j++) {
      const u = j / K, spread = 1 + u * (f.spread ?? 0.5) * 3, cx = ox * spread, cy = S.cy + (oy - S.cy) * spread, z = z0 - u * len;
      let w = f.w * L * (1 - 0.75 * u);
      if (f.club && u > 0.82) w = f.club * L * Math.sin(Math.PI * (u - 0.82) / 0.18) + w * 0.4;
      const s = s0 + u * len / L;
      const a = m.v(cx - uy * w, cy + ux * w, z, col, s, 1, 0, 0, 0, 0, 0), b = m.v(cx + uy * w, cy - ux * w, z, col, s, 1, 0, 0, 0, 0, 0);
      if (prev) m.quad(prev[0], a, b, prev[1]);
      prev = [a, b];
    }
  }
}

// Billfish: a thin cone forward of the nose.
function addBill(m, sp, F) {
  const B = sp.bill; if (!B) return;
  const S = F.sec(0), L = F.L, z0 = F.zOf(0) - 0.02 * L, tipZ = F.zOf(0) + B.len * L, r = B.r * L, col = new THREE.Color(B.col ?? sp.color.dorsal), n = 6;
  const tip = m.v(0, S.cy - r * 0.3, tipZ, col, 0, 1, 0, 0, 0, 0, 0), ring = [];
  for (let j = 0; j < n; j++) { const a = 2 * Math.PI * j / n; ring.push(m.v(Math.cos(a) * r * 1.2, S.cy + Math.sin(a) * r, z0, col, 0, 1, 0, 0, 0, 0, 0)); }
  for (let j = 0; j < n; j++) m.tri(ring[j], ring[(j + 1) % n], tip);
}

// Tail outlines in (a back, b up/out) for a half span H and length Lt; from (0, rt) to (0, -rt).
const TAILS = {
  forked: (Lt, H) => [[Lt * 0.55, H * 0.7], [Lt, H], [Lt * 0.6, H * 0.25], [Lt * 0.42, 0], [Lt * 0.6, -H * 0.25], [Lt, -H], [Lt * 0.55, -H * 0.7]],
  lunate: (Lt, H) => [[Lt * 0.35, H * 0.45], [Lt * 0.75, H * 0.88], [Lt, H], [Lt * 0.78, H * 0.55], [Lt * 0.55, H * 0.18], [Lt * 0.5, 0],
    [Lt * 0.55, -H * 0.18], [Lt * 0.78, -H * 0.55], [Lt, -H], [Lt * 0.75, -H * 0.88], [Lt * 0.35, -H * 0.45]],
  fluke: (Lt, H) => [[Lt * 0.25, H * 0.5], [Lt * 0.6, H * 0.9], [Lt * 0.95, H], [Lt * 0.78, H * 0.62], [Lt * 0.7, H * 0.25], [Lt * 0.8, 0],
    [Lt * 0.7, -H * 0.25], [Lt * 0.78, -H * 0.62], [Lt * 0.95, -H], [Lt * 0.6, -H * 0.9], [Lt * 0.25, -H * 0.5]],
  heterocercal: (Lt, H, T) => { const lo = T.lower ?? 0.55; return [[Lt * 0.45, H * 0.55], [Lt * 0.85, H * 1.05], [Lt, H * 1.1], [Lt * 0.9, H * 0.82],
    [Lt * 0.72, H * 0.4], [Lt * 0.62, H * 0.12], [Lt * 0.55 * (0.6 + 0.4 * lo), 0], [Lt * 0.6 * lo + Lt * 0.15, -H * 0.75 * lo], [Lt * 0.25, -H * 0.4 * lo]]; },
  rounded: (Lt, H) => [[Lt * 0.5, H * 0.85], [Lt * 0.85, H * 0.72], [Lt, H * 0.35], [Lt * 1.03, 0], [Lt, -H * 0.35], [Lt * 0.85, -H * 0.72], [Lt * 0.5, -H * 0.85]],
  emarginate: (Lt, H) => [[Lt * 0.6, H * 0.8], [Lt, H], [Lt * 0.9, H * 0.45], [Lt * 0.84, 0], [Lt * 0.9, -H * 0.45], [Lt, -H], [Lt * 0.6, -H * 0.8]],
};

function addTail(m, sp, F) {
  const T = sp.tail;
  if (!T || T.kind === 'none') return;
  const L = F.L, Lt = T.len * L, H = T.span * L / 2, S = F.sec(1), flat = T.kind === 'fluke';
  const rt = (flat ? S.w : (S.dt + S.db) / 2) * 0.9;
  const pts = [[0, rt], ...TAILS[T.kind](Lt, H, T), [0, -rt]];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const edge = (u) => {
    const d = u * cum[cum.length - 1];
    let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
    const k = (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k];
  };
  const z0 = F.zOf(F.bodyEnd), col = new THREE.Color(T.col ?? sp.color.tail ?? sp.color.fin);
  addStrip(m, sp._lo ? 6 : sp.detail === 0 ? 14 : 24, (u) => [0, rt * (1 - 2 * u)], edge,
    (a, b) => flat ? [b, S.cy, z0 - a] : [0, S.cy + b, z0 - a], col, 1, [0, 0, 0],
    (a) => Math.min(1, F.bodyEnd + a / L), (a) => a / Lt);
}

function addSphere(m, c, r, col, s, part, R = 5, C = 8) {
  const base = m.p.length / 3;
  for (let i = 0; i <= R; i++) for (let j = 0; j < C; j++) {
    const th = Math.PI * i / R, ph = 2 * Math.PI * j / C;
    m.v(c[0] + r * Math.sin(th) * Math.cos(ph), c[1] + r * Math.cos(th), c[2] + r * Math.sin(th) * Math.sin(ph), col, s, part, 0, 0, 0, 0, 0);
  }
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
    const a = base + i * C + j, b = base + i * C + (j + 1) % C;
    m.quad(a, b, b + C, a + C);
  }
}

function addEyes(m, sp, F) {
  const E = sp.eye; if (!E) return;
  const S = F.sec(E.at), s = E.at * F.bodyEnd, z = F.zOf(s), r = E.r * F.L;
  const sclera = new THREE.Color(E.col), pupil = new THREE.Color('#0b0d12'), glint = new THREE.Color('#ffffff');
  for (const side of [1, -1]) {
    const [x, y] = F.ring(S, side > 0 ? E.ang * D2R : Math.PI - E.ang * D2R);
    const nx = Math.sign(x) || side;
    // Performance: the pupil and glint are mostly hidden inside the eye, so they get fewer facets (the eyes were over
    // half of a small fish's triangles); the tiniest fish (detail 0: sardines, flying fish) get a coarser eyeball too.
    // Big animals (detail 2) keep the full eye.
    const det = sp.detail ?? 1, lo = det === 0, hi = det >= 2;
    if (sp._lo) {   // far version: an eyeball and a pupil
      addSphere(m, [x - nx * r * 0.25, y, z], r, sclera, s, 4, 3, 6);
      addSphere(m, [x + nx * r * 0.35, y + r * 0.05, z + r * 0.1], r * 0.62, pupil, s, 4, 2, 4);
      continue;
    }
    addSphere(m, [x - nx * r * 0.25, y, z], r, sclera, s, 4, lo ? 4 : 5, lo ? 6 : 8);
    addSphere(m, [x + nx * r * 0.35, y + r * 0.05, z + r * 0.1], r * 0.62, pupil, s, 4, hi ? 5 : lo ? 3 : 4, hi ? 8 : 6);
    addSphere(m, [x + nx * r * 0.62, y + r * 0.32, z + r * 0.28], r * 0.18, glint, s, 4, hi ? 5 : 2, hi ? 8 : 4);
  }
}

// lo: the far version of a small fish (sealife draws detail-0 species beyond LOD_D with it): fewer rings, fin and tail
// segments and a simpler eye, about half the triangles. Same shape, rig attributes and pattern.
export function buildSpeciesGeometry(sp, lo = false) {
  if (lo) sp = Object.assign(Object.create(sp), { _lo: true });
  const m = new Mesher(), F = bodyFrame(sp);
  addBody(m, sp, F);
  for (const f of sp.fins) addFin(m, sp, f, F);
  addTail(m, sp, F);
  addBill(m, sp, F);
  addEyes(m, sp, F);
  return m.geometry();
}

// ---------------------------------------------------------------------------------------------
// 3. Shaders: swim bend (vertex) and procedural pattern (fragment), injected into the toon material.
// ---------------------------------------------------------------------------------------------
const MODES = { lateral: 0, vertical: 1, ray: 2, flipper: 3 };

const VERT_DECL = /* glsl */`
attribute vec4 aRig; attribute vec3 aSurf; attribute vec2 aSwim;
uniform vec4 uSwim; uniform vec4 uFlap; uniform float uHeadAmp; uniform float uLenG; uniform float uSpan;
varying vec3 vSurf; varying vec2 vRig;
float slOff(float s, float ph) {
  float e = mix(uHeadAmp, 1.0, pow(clamp((s - uSwim.z) / (1.0 - uSwim.z), 0.0, 1.0), uSwim.w));
  return uSwim.x * uLenG * e * sin(ph - 6.2832 * uSwim.y * s);
}
vec2 slRot(vec2 d, float a) { float c = cos(a), s = sin(a); return vec2(d.x * c - d.y * s, d.x * s + d.y * c); }
`;

const VERT_BODY = /* glsl */`
vSurf = aSurf; vRig = aRig.xy;
float slPh = aSwim.x, slA = aSwim.y;
if (aRig.y > 1.5 && aRig.y < 3.5) {            // flapping appendage: rotate about its root (along the body axis)
  float side = aRig.z >= 0.0 ? 1.0 : -1.0;
  bool front = aRig.y < 2.5;
  float a = front ? uFlap.x * sin(slPh * uFlap.w) : uFlap.y * sin(slPh * uFlap.w + uFlap.z);
  transformed.xy = aRig.zw + slRot(transformed.xy - aRig.zw, a * side * slA);
  #if SL_MODE == 3
  // turtle stroke: flippers also row back on the downstroke (figure-of-eight tip path)
  float row = (front ? 0.35 : 0.2) * cos(slPh * uFlap.w) * slA;
  vec2 d = slRot(vec2(transformed.z - aSurf.y, transformed.x - aRig.z), row * side);
  transformed.z = aSurf.y + d.x; transformed.x = aRig.z + d.y;
  #endif
}
#if SL_MODE == 0 || SL_MODE == 1
{ // travelling body wave; cross-sections turn with the local spine slope so fins and tail stay attached
  float s = aRig.x;
  float o = slOff(s, slPh) * slA;
  float slope = (slOff(s + 0.01, slPh) * slA - o) / (0.01 * uLenG);
  #if SL_MODE == 0
  transformed.z += transformed.x * slope; transformed.x += o;   // side to side: fish and sharks
  #else
  transformed.z += transformed.y * slope; transformed.y += o;   // up and down: cetaceans
  #endif
}
#elif SL_MODE == 2
{ // ray: wings flap with a wave running nose to tail; the whip tail trails
  float ax = clamp(abs(transformed.x) / uSpan, 0.0, 1.0);
  transformed.y += uSwim.x * uLenG * slA * pow(ax, 1.5) * sin(slPh - 6.2832 * uSwim.y * aRig.x);
  transformed.x += 0.04 * uLenG * slA * smoothstep(0.7, 1.0, aRig.x) * sin(slPh * 0.7 - 5.0 * aRig.x);
}
#endif
`;

const FRAG_DECL = /* glsl */`
varying vec3 vSurf; varying vec2 vRig;
uniform vec3 uDorsal; uniform vec3 uFlank; uniform vec3 uBelly; uniform vec3 uLine;
uniform vec4 uSkin; uniform vec2 uSkinR;
uniform vec4 uBands; uniform vec4 uBandW; uniform vec3 uBandC; uniform vec3 uBandE;
uniform vec4 uSpotA; uniform vec4 uSpotB; uniform vec3 uSpotC;
uniform vec4 uStripe; uniform vec2 uStripeW; uniform vec3 uStripeC;
uniform vec4 uBarA; uniform vec2 uBarH; uniform vec3 uBarC;
uniform vec4 uPatch; uniform vec3 uPatchC; uniform vec4 uTip;
float slAA(float e, float x) { float w = fwidth(x) * 0.7 + 1e-4; return smoothstep(e - w, e + w, x); }
float slHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 slBody(vec3 f, float s) {
  float h = f.z;
  vec3 c = mix(uBelly, uFlank, smoothstep(uLine.x - uLine.z, uLine.x + uLine.z, h));
  c = mix(c, uDorsal, smoothstep(uLine.y - uLine.z, uLine.y + uLine.z, h));
  if (uSkin.w > 0.5 && (s < uSkinR.x || s > uSkinR.y)) c = mix(uBelly, uSkin.rgb, smoothstep(-0.6, 0.0, h));
  for (int i = 0; i < 4; i++) if (uStripe[i] > -1.5 && s < uStripeW.y)
    c = mix(c, uStripeC, 1.0 - slAA(uStripeW.x, abs(h - uStripe[i])));
  if (uBarA.z > 0.0) {
    float k = (s - uBarA.x) / (uBarA.y - uBarA.x);
    float q = abs(fract(k * uBarA.z) - 0.5);
    float m = (1.0 - slAA(uBarA.w * 0.5, q)) * step(0.0, k) * step(k, 1.0) * slAA(uBarH.x, h) * (1.0 - slAA(uBarH.y, h));
    c = mix(c, uBarC, m);
  }
  if (uSpotA.x > 0.0) {
    vec2 p = f.xy / uSpotA.x;
    p.x += 0.5 * mod(floor(p.y), 2.0);
    vec2 id = floor(p), q = fract(p) - 0.5;
    float m, shade = 1.0;
    float region = slAA(uSpotB.x, s) * (1.0 - slAA(uSpotB.y, s)) * slAA(uSpotA.z, h) * (1.0 - slAA(uSpotA.w, h));
    if (uSpotB.z < 0.5) {
      q += (vec2(slHash(id), slHash(id + 7.3)) - 0.5) * uSpotB.w;
      m = 1.0 - slAA(uSpotA.y * (0.7 + 0.6 * slHash(id + 3.1)) * 0.5, length(q));
    } else {
      vec2 ip = floor(f.xy / uSpotA.x), fp = fract(f.xy / uSpotA.x);   // Voronoi plates (scutes)
      float d1 = 9.0, d2 = 9.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 o = vec2(x, y), r = o + 0.5 + (vec2(slHash(ip + o), slHash(ip + o + 7.3)) - 0.5) * 0.75 - fp;
        float d = dot(r, r);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      shade = mix(1.12, 0.78, smoothstep(0.0, 0.7, sqrt(d1)));
      m = 1.0 - slAA(uSpotA.y, sqrt(d2) - sqrt(d1));
    }
    c = mix(c, c * shade, region);
    c = mix(c, uSpotC, m * region);
  }
  if (uPatch.z > 0.0) {
    float d = length(vec2((s - uPatch.x) / uPatch.z, (f.y - uPatch.y) / uPatch.w));
    c = mix(c, uPatchC, 1.0 - slAA(1.0, d));
  }
  for (int i = 0; i < 4; i++) if (uBands[i] >= 0.0) {
    float d = abs(s - uBands[i] - uBandW.z * h * h);
    c = mix(c, uBandE, 1.0 - slAA(uBandW.x + uBandW.y, d));
    c = mix(c, uBandC, 1.0 - slAA(uBandW.x, d));
  }
  return c;
}
`;

const FRAG_BODY = /* glsl */`
#include <color_fragment>
if (vRig.y < 0.5) diffuseColor.rgb = slBody(vSurf, vRig.x);
else if (vRig.y < 3.5) diffuseColor.rgb = mix(diffuseColor.rgb, uTip.rgb, slAA(uTip.w, vSurf.x));
`;

function buildMaterial(sp) {
  const C = sp.color, W = sp.swim, F = bodyFrame(sp), be = F.bodyEnd;
  const col = (h) => new THREE.Color(h ?? '#000000');
  const v4 = (a = -9, b = -9, c = -9, d = -9) => new THREE.Vector4(a, b, c, d);
  const u = {
    uSwim: { value: v4(W.amp, W.waves, W.start, W.pow) }, uHeadAmp: { value: W.head },
    uFlap: { value: v4(...W.flap) }, uLenG: { value: sp.length },
    uSpan: { value: Math.max(...sp.body.width) * sp.length * 0.5 },
    uDorsal: { value: col(C.dorsal) }, uFlank: { value: col(C.flank) }, uBelly: { value: col(C.belly) },
    uLine: { value: new THREE.Vector3(...C.line) },
    uSkin: { value: v4(0, 0, 0, 0) }, uSkinR: { value: new THREE.Vector2(0, 1) },
    uBands: { value: v4() }, uBandW: { value: v4(0, 0, 0, 0) }, uBandC: { value: col() }, uBandE: { value: col() },
    uSpotA: { value: v4(0, 0, 0, 0) }, uSpotB: { value: v4(0, 0, 0, 0) }, uSpotC: { value: col() },
    uStripe: { value: v4() }, uStripeW: { value: new THREE.Vector2(0, 0) }, uStripeC: { value: col() },
    uBarA: { value: v4(0, 1, 0, 0) }, uBarH: { value: new THREE.Vector2(0, 0) }, uBarC: { value: col() },
    uPatch: { value: v4(0, 0, 0, 0) }, uPatchC: { value: col() },
    uTip: { value: v4(0, 0, 0, 2) },
  };
  if (C.skin) { const c = col(C.skin.col); u.uSkin.value.set(c.r, c.g, c.b, 1); u.uSkinR.value.set(C.skin.head * be, C.skin.tail * be); }
  if (C.bands) {
    const B = C.bands; u.uBands.value.set(...[0, 1, 2, 3].map((i) => B.at[i] != null ? B.at[i] * be : -9));
    u.uBandW.value.set(B.w, B.edge, B.curve ?? 0, 1); u.uBandC.value = col(B.col); u.uBandE.value = col(B.edgeCol);
  }
  if (C.spots) {
    const S = C.spots; u.uSpotA.value.set(S.cell * sp.length, S.r, S.h[0], S.h[1]);
    u.uSpotB.value.set(S.s[0] * be, S.s[1] * be, S.scutes ? 1 : 0, S.jitter ?? 0); u.uSpotC.value = col(S.col);
  }
  if (C.stripes) {
    const S = C.stripes; u.uStripe.value.set(...[0, 1, 2, 3].map((i) => S.h[i] ?? -9));
    u.uStripeW.value.set(S.w, (S.until ?? 1) * be); u.uStripeC.value = col(S.col);
  }
  if (C.bars) { const B = C.bars; u.uBarA.value.set(B.s[0] * be, B.s[1] * be, B.n, B.w); u.uBarH.value.set(...B.h); u.uBarC.value = col(B.col); }
  if (C.patch) { const P = C.patch; u.uPatch.value.set(P.at * be, P.around * sp.length, P.rs, P.ra * sp.length); u.uPatchC.value = col(P.col); }
  if (C.tip) { const c = col(C.tip[0]); u.uTip.value.set(c.r, c.g, c.b, C.tip[1]); }
  const mode = MODES[W.mode];
  const inject = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#define SL_MODE ${mode}\n#include <common>\n${VERT_DECL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
  };
  // Shadow caster that swims with the body.
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = inject;
  depth.customProgramCacheKey = () => 'sealife-depth-' + W.mode;
  const mat = makeToonMaterial({
    vertexColors: true, side: THREE.DoubleSide, key: 'sealife-' + W.mode,
    onShader: (sh) => {
      inject(sh);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAG_DECL}`)
        .replace('#include <color_fragment>', FRAG_BODY);
    },
  });
  return { mat, depth };
}

// One InstancedMesh per species (one draw call). aSwim = (phase, amplitude scale) per instance.
export function buildSpeciesMesh(sp, count) {
  const geo = buildSpeciesGeometry(sp);
  const swim = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2);
  swim.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aSwim', swim);
  const { mat, depth } = buildMaterial(sp);
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.customDepthMaterial = depth;
  mesh.castShadow = sp.length >= 1;   // big animals only: keeps the shadow pass to a few draw calls
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;   // instances roam far from the geometry's own bounds
  mesh.name = 'sealife-' + sp.id;
  return mesh;
}

// ---------------------------------------------------------------------------------------------
// 4. Behaviour
// ---------------------------------------------------------------------------------------------
function mulberry32(a) {
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function gaussian(r) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
// Same formula as the catch system: clamp(1 + 0.13 g, 0.62, 1.38), 4% trophies at 1.4-1.65.
export function sizeRatio(r, sd = 0.13) {
  if (r() < 0.04) return 1.4 + r() * 0.25;
  return Math.min(1.38, Math.max(0.62, 1 + sd * gaussian(r)));
}
const wrap = (a) => a - 6.283185307179586 * Math.round(a / 6.283185307179586);   // to [-pi, pi]
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const VIEW_R = 60;        // m: nothing appears, vanishes or jumps closer than this to the focus (horizontal)
const LOD_D = 26;         // m: small fish (detail 0) beyond this from the focus are drawn with the far geometry
const RELOC_MIN = 78;     // m: a relocated group lands at least this far from the focus
const FLEE_DECAY = 1.6;   // 1/s: a scare() push fades over ~1.5 s
const lerpK = (rate, dt) => 1 - Math.exp(-rate * dt);   // frame-rate independent smoothing factor
// Zone kind at a point without allocating (same rule as atlas zoneAt: later zones win, 'open' elsewhere).
export function zoneKindAt(x, z) {
  let kind = 'open';
  for (let i = 0; i < ZONES.length; i++) if (inShape(ZONES[i], x, z)) kind = ZONES[i].kind;
  return kind;
}
// Homes that zones.js registers for species with beh.site (e.g. 'wreck': [{x, z, r}]); zones.js fills these.
export const SITES = { wreck: [], kelp: [] };
function siteNear(list, x, z, maxD) {
  let best = null, bd = maxD;
  for (const s of list) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } }
  return best;
}
const hashCell = (x, y, z) => Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);   // & mask before use

class Population {
  constructor(scene, world, sp, seed, F) {
    const B = sp.beh, n = B.groups * B.count, r = mulberry32(seed);
    Object.assign(this, { sp, B, n, r, world });
    this.mesh = buildSpeciesMesh(sp, n);
    scene.add(this.mesh);
    this.swimAttr = this.mesh.geometry.getAttribute('aSwim');
    // Performance: small fish (detail 0: sardine schools, flying fish) beyond LOD_D of the focus are drawn with a cheaper
    // geometry in a second instanced mesh; write() packs each animal into the near or the far mesh (absent ones into neither).
    this.far = null;
    if ((sp.detail ?? 1) === 0) {
      const geo = buildSpeciesGeometry(sp, true), swim = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
      swim.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aSwim', swim);
      const fm = new THREE.InstancedMesh(geo, this.mesh.material, n);
      fm.customDepthMaterial = this.mesh.customDepthMaterial; fm.castShadow = this.mesh.castShadow;
      fm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); fm.frustumCulled = false; fm.name = this.mesh.name + '-far'; fm.count = 0;
      scene.add(fm); this.far = fm; this.farSwim = swim;
    }
    this.fx = 0; this.fy = 0; this.fz = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3);
    this.fl = new Float32Array(n * 3);   // flee velocity from scare(): added to the steering, decays
    this.yaw = new Float32Array(n); this.pitch = new Float32Array(n); this.roll = new Float32Array(n);
    this.yr = new Float32Array(n);       // yaw rate, rad/s
    this.phase = new Float32Array(n); this.amp = new Float32Array(n).fill(1); this.scale = new Float32Array(n);
    this.gone = new Float32Array(n);   // seconds until a caught animal reappears (0 = present)
    this.arcT = new Float32Array(n).fill(-1); this.arcNext = new Float32Array(n); this.arcBase = new Float32Array(n);
    this.halfH = Math.max(...sp.body.depth) * sp.length * 0.5;
    this.halfW = Math.max(...sp.body.width) * sp.length * 0.5;
    this.yawMax = clamp(4.5 / Math.sqrt(sp.length * (sp.show ?? 1)), 0.6, 7);   // rad/s: big animals turn slowly
    this.vr = Math.max(0.8, sp.speed[1] * 0.35);   // m/s: how fast depth-band corrections move an animal
    this.bTop = 0; this.bBot = 0; this.k12 = this.k3 = this.kP = 0;
    this.gy = new Float32Array(n).fill(NaN);   // seabed height under each animal (NaN = not sampled yet)
    this.zones = new Set(sp.zones ?? ['reef', 'open']);
    this.awake = true; this.present = n;   // asleep: no zone of this species near the focus and nobody in the water
    // Big schools: cohesion and alignment use whole-school averages, separation uses a hash grid, so the
    // cost stays linear in the school size. Small groups use exact neighbour sums.
    this.big = B.count > 32;
    if (this.big) { this.hMask = 4095; this.hStart = new Int32Array(4097); this.hIdx = new Int32Array(B.count); this.hCell = new Int32Array(B.count); }
    for (let i = 0; i < n; i++) {
      this.scale[i] = sizeRatio(r, sp.sizeVar) * (sp.show ?? 1);
      this.phase[i] = r() * 100; this.arcNext[i] = 1 + r() * 5;
    }
    this.groups = [];
    for (let g = 0; g < B.groups; g++) {
      const i0 = g * B.count, members = []; for (let k = 0; k < B.count; k++) members.push(i0 + k);
      const grp = { members, i0, i1: i0 + B.count, seed: r() * 100, head: r() * 6.28, hx: 0, hy: -3, hz: 0, hvx: 0, hvy: 0, hvz: 0,
        ty: -3, tyT: 0, avoid: 0, mode: 'bow', modeT: 25, cx: 0, cz: 0, R: 25, ang: 0, dir: r() < 0.5 ? 1 : -1,
        minD: 0, ext: 10, retry: 0, hidden: false, offZone: false, site: null };
      this.groups.push(grp);
      this.place(grp, F, true);
    }
  }

  inZone(x, z) { return this.zones.has(zoneKindAt(x, z)); }
  wants(kinds) { for (const k of this.zones) if (kinds.has(k)) return true; return false; }
  // Take a group out of the water until a later relocation finds a place for it.
  hide(g, F, retry) {
    for (let i = g.i0; i < g.i1; i++) this.gone[i] = 1e9;
    g.hx = g.cx = F.x + 1e4; g.hz = g.cz = F.z;   // far away, so the next relocation check moves it
    g.minD = 1e4; g.retry = retry; g.hidden = true;
    return false;
  }
  ground(x, z) { const g = this.world.groundAt ? this.world.groundAt(x, z) : -30; return Number.isFinite(g) ? g : -30; }
  // Vertical band available to this species above seabed height gy, for an animal of scale sc.
  // Sets this.bTop / this.bBot (no allocation); returns true when the water is deep enough for it.
  bandAt(gy, sc) {
    this.bTop = -0.6 - this.halfH * sc;
    this.bBot = gy + 0.4 + this.halfH * sc * 1.6;
    return this.bBot <= this.bTop - 0.1;
  }
  floorAt(gy, sc) { return gy + this.halfH * sc * 0.9 + 0.08; }   // hard limit: the body never touches the seabed
  // A step onto seabed gy is refused when the water there is too shallow (and no deeper than here),
  // or when the seabed rises faster than the animal can climb this frame.
  blocked(gy, gHere, sc, y, climb) { return (!this.bandAt(gy, sc) && gy > gHere - 0.005) || this.floorAt(gy, sc) > y + climb; }
  pickDepth(x, z) {
    const gy = this.ground(x, z);
    this.bandAt(gy, this.sp.show ?? 1);
    const top = this.bTop, bottom = this.bBot;
    const y = this.B.above != null ? gy + this.B.above : this.sp.depth[0] + (this.sp.depth[1] - this.sp.depth[0]) * this.r();
    return bottom > top ? top : clamp(y, bottom, top);
  }

  // Put a group somewhere sensible: around the focus at the start, or later out of view (ahead of a
  // moving focus, anywhere around a slow one). Returns false when no hidden spot was found.
  place(g, F, initial) {
    const r = this.r, B = this.B, spread = B.radius ?? 1, need = -(B.minWater ?? 2);
    const keep = initial ? 0 : RELOC_MIN + spread * 2;
    // None of this species' zones near the focus: stay out of the water (cheap, no search).
    if (F.kinds && !this.wants(F.kinds)) return this.hide(g, F, 2);
    if (B.rare != null && r() > B.rare) return this.hide(g, F, 40 + r() * 60);   // a rare sight: most of the time it is not there
    const sites = B.site ? SITES[B.site] : null;
    if (sites && !sites.length) return this.hide(g, F, 2);
    let x = F.x, z = F.z, ok = false, site = null;
    for (let tries = 0; tries < 12 && !ok; tries++) {
      const a = initial ? r() * 6.283 : F.moving ? F.ang + (r() - 0.5) * 2.0 : r() * 6.283;
      const d = initial ? B.near[0] + (B.near[1] - B.near[0]) * r() : F.moving ? 88 + r() * 40 : 100 + r() * 40;
      x = F.x + Math.sin(a) * d; z = F.z + Math.cos(a) * d;
      if (sites) {   // home is a registered site (a wreck): a spot beside it
        site = siteNear(sites, x, z, 260); if (!site) continue;
        const sa = r() * 6.283, sd = (site.r ?? 8) * (0.6 + 0.8 * r());
        x = site.x + Math.sin(sa) * sd; z = site.z + Math.cos(sa) * sd;
      } else if (B.kind === 'reef') { const s = findShallow(this.world, x, z, r, B.floor); x = s.x; z = s.z; }
      ok = this.ground(x, z) < need && Math.hypot(x - F.x, z - F.z) >= keep && this.inZone(x, z);
    }
    // All tries hit land or shallows (e.g. the focus is a player on the island): search rings outward.
    for (let rad = 12; !ok && !sites && rad <= 320; rad += 10) {
      const a0 = r() * 6.283, n = Math.ceil(rad / 6);
      for (let j = 0; j < n && !ok; j++) {
        const a = a0 + 6.283 * j / n;
        x = F.x + Math.sin(a) * rad; z = F.z + Math.cos(a) * rad;
        ok = this.ground(x, z) < need && rad >= keep && this.inZone(x, z);
      }
    }
    if (!ok) return this.hide(g, F, 2);   // no water of the right kind near: hide the group until a later relocation finds some
    if (g.hidden) { for (let i = g.i0; i < g.i1; i++) this.gone[i] = 0; g.hidden = false; }
    g.site = site; g.offZone = false;
    g.hx = g.cx = x; g.hz = g.cz = z; g.hy = g.ty = this.pickDepth(x, z); g.hvx = g.hvy = g.hvz = 0;
    g.R = 18 + r() * 18; g.ang = r() * 6.283; g.head = initial && F.moving ? F.ang + (r() - 0.5) : r() * 6.283;
    const cruise = this.sp.speed[0];
    for (let i = g.i0; i < g.i1; i++) {
      const k = i * 3;
      let px = x + gaussian(r) * spread, pz = z + gaussian(r) * spread, gy = this.ground(px, pz);
      if (!(gy < need)) { px = x; pz = z; gy = this.ground(x, z); }   // scatter landed on a shoal: start at the centre
      this.bandAt(gy, this.scale[i]);
      this.p[k] = px; this.p[k + 2] = pz;
      this.p[k + 1] = Math.max(this.floorAt(gy, this.scale[i]), Math.min(this.bTop, g.hy + gaussian(r) * spread * 0.3));
      this.v[k] = Math.sin(g.head) * cruise; this.v[k + 1] = 0; this.v[k + 2] = Math.cos(g.head) * cruise;
      this.fl[k] = this.fl[k + 1] = this.fl[k + 2] = 0;
      this.yaw[i] = g.head; this.yr[i] = 0; this.pitch[i] = 0; this.roll[i] = 0; this.arcT[i] = -1; this.gy[i] = NaN;
    }
    g.ext = spread * 4 + 1; g.minD = Math.hypot(x - F.x, z - F.z) - g.ext;
    return true;
  }

  // A caught animal comes back: at its group when that is out of view, otherwise from just beyond the
  // edge of view, from where it swims back to the group.
  revive(g, i, F) {
    const B = this.B, k = i * 3, sc = this.scale[i], spread = B.radius ?? 1;
    let x = g.hx, z = g.hz;
    const dh = Math.hypot(x - F.x, z - F.z);
    if (dh < VIEW_R + spread * 2 + 4 || !(this.ground(x, z) < -(B.minWater ?? 2))) {
      const base = dh > 1e-3 ? Math.atan2(x - F.x, z - F.z) : this.r() * 6.283;
      let ok = false;
      for (let tr = 0; tr < 9 && !ok; tr++) {
        const a = base + ((tr + 1) >> 1) * 0.45 * (tr & 1 ? 1 : -1);
        x = F.x + Math.sin(a) * (VIEW_R + 8); z = F.z + Math.cos(a) * (VIEW_R + 8);
        ok = this.ground(x, z) < -(B.minWater ?? 2);
      }
      if (!ok) { this.gone[i] = 1; return; }   // no hidden water to come from: try again in a second
    }
    const gy = this.ground(x, z), valid = this.bandAt(gy, sc);
    const y = valid ? clamp(g.hy, this.bBot, this.bTop) : this.bTop;
    this.p[k] = x; this.p[k + 1] = Math.max(y, this.floorAt(gy, sc)); this.p[k + 2] = z;
    const hx = g.hx - x, hz = g.hz - z, hd = Math.hypot(hx, hz), c = this.sp.speed[0];
    const a = hd > 1 ? Math.atan2(hx, hz) : g.head;
    this.v[k] = Math.sin(a) * c; this.v[k + 1] = 0; this.v[k + 2] = Math.cos(a) * c;
    this.fl[k] = this.fl[k + 1] = this.fl[k + 2] = 0;
    this.yaw[i] = a; this.yr[i] = 0; this.pitch[i] = 0; this.roll[i] = 0; this.arcT[i] = -1;
    this.gone[i] = 0; this.gy[i] = NaN;
  }

  // Move the group's home point (the thing members follow). Vertical moves are rate limited and the
  // home velocity is capped so members never get a sudden kick.
  moveHome(g, dt, t, F) {
    const B = this.B, sp = this.sp, ox = g.hx, oy = g.hy, oz = g.hz, show = sp.show ?? 1;
    const need = -(B.minWater ?? 2), vr = this.vr * 0.6;
    let ty;
    if (B.kind === 'reef') {
      g.hx = g.cx + Math.sin(t * 0.07 + g.seed) * 1.5; g.hz = g.cz + Math.cos(t * 0.05 + g.seed) * 1.5;
      ty = this.pickDepth(g.hx, g.hz);
    } else if (B.kind === 'patrol') {
      g.ang += dt * sp.speed[0] / g.R * g.dir;
      const R = g.R * (1 + 0.3 * Math.sin(g.ang * 2 + g.seed));
      g.hx = g.cx + Math.sin(g.ang) * R; g.hz = g.cz + Math.cos(g.ang) * R;
      if (this.ground(g.hx, g.hz) > need) { g.cx += (g.cx - g.hx) * 0.4 * dt; g.cz += (g.cz - g.hz) * 0.4 * dt; }
      this.bandAt(this.ground(g.hx, g.hz), show);
      const y = clamp(-4.5 + 2.5 * Math.sin(t * 0.09 + g.seed), sp.depth[1], sp.depth[0]);
      ty = this.bBot > this.bTop ? this.bTop : clamp(y, this.bBot, this.bTop);
    } else {
      let speed = sp.speed[0], bow = false;
      if (B.kind === 'pod') {
        g.modeT -= dt;
        if (g.modeT < 0) { g.mode = g.mode === 'bow' ? 'roam' : 'bow'; g.modeT = g.mode === 'bow' ? 25 + this.r() * 15 : 20 + this.r() * 25; }
        bow = g.mode === 'bow' && F.speed > 2 && B.bow !== false;   // only a boat under way has a bow wave to ride
      }
      if (bow) {   // ride just ahead of the bow
        const tx = F.x + F.fx * 7, tz = F.z + F.fz * 7, dx = tx - g.hx, dz = tz - g.hz, d = Math.hypot(dx, dz);
        const step = Math.min(d, Math.max(sp.speed[0], F.speed + 1.5) * (d > 12 ? 1.6 : 1) * dt);
        if (d > 1e-3) { g.hx += dx / d * step; g.hz += dz / d * step; g.head = Math.atan2(dx, dz); }
        if (d < 4) g.head = F.ang;
      } else {
        g.head += dt * (Math.sin(t * 0.11 + g.seed) * 0.25 + Math.sin(t * 0.047 + g.seed * 2) * 0.2) * (B.turn ?? 1);
        if (g.site) {   // keep near its wreck
          const sx = g.site.x - g.hx, sz = g.site.z - g.hz;
          if (sx * sx + sz * sz > (B.leash ?? 40) ** 2) g.head += clamp(wrap(Math.atan2(sx, sz) - g.head), -1, 1) * dt * 0.8;
        }
        const la = 10 + speed * 3, ax = g.hx + Math.sin(g.head) * la, az = g.hz + Math.cos(g.head) * la;
        if (this.ground(ax, az) > need || !this.inZone(ax, az)) {     // shallows (or the edge of its zone) ahead: turn toward the deeper side
          if (!g.avoid) {
            const gl = this.ground(g.hx + Math.sin(g.head + 0.9) * la, g.hz + Math.cos(g.head + 0.9) * la);
            const gr = this.ground(g.hx + Math.sin(g.head - 0.9) * la, g.hz + Math.cos(g.head - 0.9) * la);
            g.avoid = gl < gr ? 1 : -1;
          }
          g.head += g.avoid * 1.4 * dt; speed *= 0.6;
        } else g.avoid = 0;
        g.hx += Math.sin(g.head) * speed * dt; g.hz += Math.cos(g.head) * speed * dt;
      }
      g.tyT -= dt;
      if (g.tyT < 0) { g.tyT = 8 + this.r() * 12; g.ty = this.pickDepth(g.hx, g.hz); }
      if (B.above != null) g.ty = this.pickDepth(g.hx, g.hz);
      this.bandAt(this.ground(g.hx, g.hz), show);
      ty = this.bBot > this.bTop ? this.bTop : clamp(g.ty, this.bBot, this.bTop);
    }
    g.hy += clamp((ty - g.hy) * lerpK(0.5, dt), -vr * dt, vr * dt);
    const k = 1 / Math.max(dt, 1e-4), cap = sp.speed[1] * 1.6;
    g.hvx = (g.hx - ox) * k; g.hvy = clamp((g.hy - oy) * k, -vr, vr); g.hvz = (g.hz - oz) * k;
    const hs = Math.hypot(g.hvx, g.hvz);
    if (hs > cap) { g.hvx *= cap / hs; g.hvz *= cap / hs; }
  }

  update(dt, t, F) {
    this.fx = F.x; this.fy = F.y ?? 0; this.fz = F.z;
    if (!(dt > 0)) { this.write(); return; }
    const sp = this.sp, B = this.B, p = this.p, v = this.v, fl = this.fl, cruise = sp.speed[0], vmax = sp.speed[1];
    const pod = B.kind === 'pod', need = -(B.minWater ?? 2);
    const diver = F.y < -1 && sp.family === 'bony' && sp.length < 1;   // reef fish keep a little away from a diver
    const kFlee = Math.exp(-FLEE_DECAY * dt), vmin = cruise * (B.kind === 'reef' ? 0.25 : 0.45);
    const R2 = (B.radius ?? 1) ** 2, rs2 = (B.sep ?? 1) ** 2, sk = (B.sepK ?? 1) * (B.sep ?? 1) * cruise * 0.3;
    const climb = (vmax * 0.7 + 0.5) * dt + 0.02, kAg = lerpK(B.agility, dt);
    this.k12 = lerpK(12, dt); this.k3 = lerpK(3, dt); this.kP = lerpK(pod ? 6 : 3, dt);   // per-frame smoothing factors for orient()
    let present = 0;
    for (const g of this.groups) {
      // Relocate a group only when every member is well out of view: far away, or left behind a boat.
      const ox = g.hx - F.x, oz = g.hz - F.z, od = Math.hypot(ox, oz);
      g.retry -= dt;
      const far = od > 150 && g.minD > VIEW_R + 10;
      const behind = F.speed > Math.max(2.5, cruise) && B.kind !== 'reef' && g.minD > VIEW_R + 12 && od > 70 && ox * F.fx + oz * F.fz < -0.3 * od;
      const off = g.offZone && g.minD > VIEW_R + 10;   // wandered out of its zone, out of view: move it somewhere right
      if ((far || behind || off) && g.retry <= 0 && !this.place(g, F, false)) g.retry = Math.max(g.retry, 2);
      this.moveHome(g, dt, t, F);
      const multi = g.i1 - g.i0 > 1 && !this.big;
      let mcx = 0, mcy = 0, mcz = 0, mvx = 0, mvy = 0, mvz = 0, mn = 0, cs = 1;
      if (this.big) {   // school sums and a separation grid, both from the start-of-frame positions
        const H = this.hStart, idx = this.hIdx, cell = this.hCell, mask = this.hMask;
        cs = Math.sqrt(rs2) + 0.06; H.fill(0);   // cell ~ separation radius: the 3 x 3 x 3 block around an animal covers it
        for (let i = g.i0; i < g.i1; i++) {
          const k = i * 3, c = i - g.i0;
          if (this.gone[i] > 0) { cell[c] = -1; continue; }
          mcx += p[k]; mcy += p[k + 1]; mcz += p[k + 2]; mvx += v[k]; mvy += v[k + 1]; mvz += v[k + 2]; mn++;
          cell[c] = hashCell(Math.floor(p[k] / cs), Math.floor(p[k + 1] / cs), Math.floor(p[k + 2] / cs)) & mask;
          H[cell[c] + 1]++;
        }
        for (let h = 0; h < mask + 1; h++) H[h + 1] += H[h];
        for (let c = 0; c < g.i1 - g.i0; c++) if (cell[c] >= 0) idx[H[cell[c]]++] = c + g.i0;
        for (let h = mask; h > 0; h--) H[h] = H[h - 1];   // restore bucket starts
        H[0] = 0;
      }
      let minD2 = Infinity, ext2 = 0;
      for (let i = g.i0; i < g.i1; i++) {
        const k = i * 3;
        if (this.gone[i] > 0) {
          this.gone[i] -= dt;
          if (this.gone[i] > 0) continue;
          this.revive(g, i, F);
          if (this.gone[i] > 0) continue;
        }
        present++;
        const px = p[k], py = p[k + 1], pz = p[k + 2], sc = this.scale[i];
        // desired velocity = group motion + spring to home + boids + wander + diver avoidance + flee
        let dx = g.hvx + (g.hx - px) * B.pull, dy = g.hvy + (g.hy - py) * B.pull, dz = g.hvz + (g.hz - pz) * B.pull;
        if (multi) {
          let cx = 0, cy = 0, cz = 0, ax = 0, ay = 0, az = 0, sx = 0, sy = 0, sz = 0, nc = 0;
          for (let j = g.i0; j < g.i1; j++) {
            if (j === i) continue;
            const q = j * 3, ex = p[q] - px, ey = p[q + 1] - py, ez = p[q + 2] - pz, d2 = ex * ex + ey * ey + ez * ez;
            if (d2 > R2 || this.gone[j] > 0) continue;
            nc++; cx += ex; cy += ey; cz += ez; ax += v[q]; ay += v[q + 1]; az += v[q + 2];
            if (d2 < rs2) { const w = 1 / (d2 + 0.01); sx -= ex * w; sy -= ey * w; sz -= ez * w; }
          }
          if (nc) {
            dx += cx / nc * 0.4 + (ax / nc - v[k]) * 0.5 + sx * sk;
            dy += cy / nc * 0.4 + (ay / nc - v[k + 1]) * 0.5 + sy * sk * 0.5;
            dz += cz / nc * 0.4 + (az / nc - v[k + 2]) * 0.5 + sz * sk;
          }
        }
        if (this.big && mn > 1) {
          const m1 = 1 / (mn - 1), ccx = (mcx - px) * m1 - px, ccy = (mcy - py) * m1 - py, ccz = (mcz - pz) * m1 - pz;
          if (ccx * ccx + ccy * ccy + ccz * ccz < R2 * 4) {   // stragglers far from the school just follow home
            dx += ccx * 0.4 + ((mvx - v[k]) * m1 - v[k]) * 0.5;
            dy += ccy * 0.4 + ((mvy - v[k + 1]) * m1 - v[k + 1]) * 0.5;
            dz += ccz * 0.4 + ((mvz - v[k + 2]) * m1 - v[k + 2]) * 0.5;
          }
          // (a rare hash collision between two of the 27 cells only counts a close neighbour twice)
          let sx = 0, sy = 0, sz = 0;
          const H = this.hStart, idx = this.hIdx, mask = this.hMask;
          const cx0 = Math.floor(px / cs) - 1, cy0 = Math.floor(py / cs) - 1, cz0 = Math.floor(pz / cs) - 1;
          for (let a = 0; a < 3; a++) {
            const ha = Math.imul(cx0 + a, 73856093);
            for (let b = 0; b < 3; b++) {
              const hb = ha ^ Math.imul(cy0 + b, 19349663);
              for (let c = 0; c < 3; c++) {
                const h = (hb ^ Math.imul(cz0 + c, 83492791)) & mask;
                for (let e = H[h], e1 = H[h + 1]; e < e1; e++) {
                  const j = idx[e];
                  if (j === i) continue;
                  const q = j * 3, ex = p[q] - px, ey = p[q + 1] - py, ez = p[q + 2] - pz, d2 = ex * ex + ey * ey + ez * ez;
                  if (d2 < rs2) { const w = 1 / (d2 + 0.01); sx -= ex * w; sy -= ey * w; sz -= ez * w; }
                }
              }
            }
          }
          dx += sx * sk; dy += sy * sk * 0.5; dz += sz * sk;
        }
        const wa = t * 0.6 + i * 2.39;   // per-animal wander
        dx += Math.sin(wa) * cruise * 0.25; dz += Math.cos(wa * 0.83) * cruise * 0.25; dy += Math.sin(wa * 0.7) * cruise * 0.05;
        if (diver) {
          const ex = px - F.x, ey = py - F.y, ez = pz - F.z, d2 = ex * ex + ey * ey + ez * ez;
          if (d2 < 9 && d2 > 1e-6) {
            const d = Math.sqrt(d2), f = Math.max(cruise, 0.5) * 1.5 * (1 - d / 3) / d;
            dx += ex * f; dy += ey * f * 0.4; dz += ez * f;
          }
        }
        const fm = Math.sqrt(fl[k] * fl[k] + fl[k + 1] * fl[k + 1] + fl[k + 2] * fl[k + 2]);
        let fear = 0;
        if (fm > 0.02) {
          dx += fl[k]; dy += fl[k + 1]; dz += fl[k + 2];
          fear = Math.min(1, fm / Math.max(cruise, 0.5));
          fl[k] *= kFlee; fl[k + 1] *= kFlee; fl[k + 2] *= kFlee;
        } else if (fm > 0) fl[k] = fl[k + 1] = fl[k + 2] = 0;
        const a = fear > 0 ? lerpK(B.agility + 8 * fear, dt) : kAg;
        let vx = v[k] + (dx - v[k]) * a, vy = v[k + 1] + (dy - v[k + 1]) * a, vz = v[k + 2] + (dz - v[k + 2]) * a;
        let s;
        if (pod) { vy = 0; s = Math.sqrt(vx * vx + vz * vz); }   // a dolphin's depth comes from porpoise()
        else {
          const hs = Math.sqrt(vx * vx + vz * vz);
          vy = clamp(vy, -hs * 0.45 - 0.1 - fm * 0.3, hs * 0.45 + 0.1 + fm * 0.3);   // no steep climbs
          s = Math.sqrt(vx * vx + vy * vy + vz * vz);
        }
        const cap = vmax + fm;
        if (s > cap) { const f = cap / s; vx *= f; vy *= f; vz *= f; s = cap; }
        else if (s < vmin) {
          const fx = Math.sin(this.yaw[i]), fz = Math.cos(this.yaw[i]);
          vx += fx * (vmin - s); vz += fz * (vmin - s); s = vmin;
        }
        // Horizontal step. Never step into water too shallow for the species, or onto seabed rising
        // faster than the animal can climb: turn down the slope instead (smoothly) and hold position.
        let gP = this.gy[i];
        if (gP !== gP) gP = this.ground(px, pz);
        // (positions are stored as float32: test the terrain at exactly the stored point)
        let nx = Math.fround(px + vx * dt), nz = Math.fround(pz + vz * dt), gN = this.ground(nx, nz);
        if (this.blocked(gN, gP, sc, py, climb)) {
          const gx = this.ground(nx + 1, nz) - this.ground(nx - 1, nz), gz = this.ground(nx, nz + 1) - this.ground(nx, nz - 1);
          const gl = Math.hypot(gx, gz), b = lerpK(5, dt);
          if (gl > 1e-6) { vx += (-gx / gl * cruise - vx) * b; vz += (-gz / gl * cruise - vz) * b; }
          else { const c = Math.cos(2 * dt), sn = Math.sin(2 * dt), tx = vx * c - vz * sn; vz = vx * sn + vz * c; vx = tx; }
          fl[k] *= 0.5; fl[k + 2] *= 0.5;
          nx = Math.fround(px + vx * dt); nz = Math.fround(pz + vz * dt); gN = this.ground(nx, nz);
          if (this.blocked(gN, gP, sc, py, climb)) { nx = px; nz = pz; gN = gP; }
        }
        const valid = this.bandAt(gN, sc), floor = this.floorAt(gN, sc);
        let ny, vyO;
        if (pod) {
          ny = Math.max(floor, this.porpoise(i, dt, py, this.bBot));
          vyO = (ny - py) / dt;
        } else {
          // soft depth band: an animal outside it is eased back at a limited rate, never snapped
          let lo = this.bBot, hi = this.bTop;
          if (!valid) lo = hi = Math.max(floor, (lo + hi) * 0.5);
          ny = py + vy * dt;
          const lim = this.vr * dt, damp = 1 - lerpK(4, dt);
          if (ny > hi) { ny = py > hi ? Math.max(hi, Math.min(ny, py) - lim) : hi; if (vy > 0) vy *= damp; }
          else if (ny < lo) { ny = py < lo ? Math.min(lo, Math.max(ny, py) + lim) : lo; if (vy < 0) vy *= damp; }
          // hard limits: just under the surface, never into the seabed
          const ceil = -0.25 - this.halfH * sc * 0.5;
          if (ny > ceil) { ny = Math.max(floor, ceil); if (vy > 0) vy = 0; }
          if (ny < floor) { ny = floor; if (vy < 0) vy = 0; }
          vyO = vy;
          if (B.leap) {   // flying fish: burst out of the water, glide a few metres, drop back in
            const Lp = B.leap;
            if (this.arcT[i] >= 0) {
              this.arcT[i] += dt;
              const u = this.arcT[i] / Lp.T;
              if (u >= 1) { this.arcT[i] = -1; this.arcNext[i] = Lp.every[0] + this.r() * (Lp.every[1] - Lp.every[0]); }
              else {
                const b = this.arcBase[i];
                ny = b + (Lp.h - b) * Math.pow(Math.sin(Math.PI * u), 0.4); vyO = (ny - py) / dt; vy = 0;
                const fx = Math.sin(this.yaw[i]), fz = Math.cos(this.yaw[i]);
                vx = fx * Lp.speed; vz = fz * Lp.speed; s = Lp.speed;
                nx = Math.fround(px + vx * dt); nz = Math.fround(pz + vz * dt); gN = this.ground(nx, nz);
                if (gN > -0.3) { nx = px; nz = pz; gN = gP; }
              }
            } else if ((this.arcNext[i] -= dt) < 0 && py > -1.2 && fear < 0.5) { this.arcT[i] = 0; this.arcBase[i] = py; }
          }
        }
        this.gy[i] = gN;
        p[k] = nx; p[k + 1] = ny; p[k + 2] = nz; v[k] = vx; v[k + 1] = pod ? 0 : vy; v[k + 2] = vz;
        this.orient(i, dt, vx, vyO, vz, s, cruise, fear);
        if (B.leap && this.arcT[i] >= 0) this.amp[i] = this.arcT[i] < 0.2 ? 1.5 : 0.12;   // a few hard beats, then a glide
        const fx = nx - F.x, fz = nz - F.z, hx = nx - g.hx, hz = nz - g.hz;
        minD2 = Math.min(minD2, fx * fx + fz * fz); ext2 = Math.max(ext2, hx * hx + hz * hz);
      }
      g.minD = Math.sqrt(minD2); g.ext = Math.sqrt(ext2) + 1;
    }
    this.present = present;
    this.mesh.visible = present > 0;
    this.write();
  }

  // Dolphins: cruise at a shallow depth, then arc up so the back and fin break the surface, then dive.
  // The arc is base + h * sin^2(pi u): it leaves and rejoins the cruise depth with zero vertical speed.
  porpoise(i, dt, y, bottom) {
    const A = this.B.arc, T = A?.T ?? 1.6, peak = A?.top ?? 0.25, ev = A?.every ?? [2, 7];
    const top = -0.6 - this.halfH, base = Math.min(Math.max(A?.base ?? -2.4, bottom), top);
    if (this.arcT[i] >= 0) {
      this.arcT[i] += dt;
      const u = this.arcT[i] / T;
      if (u >= 1) { this.arcT[i] = -1; this.arcNext[i] = ev[0] + this.r() * (ev[1] - ev[0]); return this.arcBase[i]; }
      const sn = Math.sin(Math.PI * u);
      return this.arcBase[i] + (peak - this.arcBase[i]) * sn * sn;
    }
    this.arcNext[i] -= dt;
    const yy = y + clamp((base - y) * lerpK(1.5, dt), -this.vr * dt, this.vr * dt);
    if (this.arcNext[i] < 0 && Math.abs(yy - base) < 0.4) { this.arcT[i] = 0; this.arcBase[i] = yy; }
    return yy;
  }

  // Heading follows the velocity through a rate-limited, smoothed yaw rate (no snaps, no flip-flopping
  // when the velocity reverses); pitch is rate limited too.
  orient(i, dt, vx, vy, vz, s, cruise, fear) {
    const hs = Math.sqrt(vx * vx + vz * vz), pod = this.B.kind === 'pod';
    let dyaw = 0;
    if (hs > Math.max(0.03, cruise * 0.08)) {
      dyaw = wrap(Math.atan2(vx, vz) - this.yaw[i]);
      if (Math.abs(dyaw) > 2.6 && this.yr[i] * dyaw < 0) dyaw -= Math.sign(dyaw) * 6.2832;   // keep turning the same way
    }
    const maxR = this.yawMax * (1 + 0.6 * fear);
    this.yr[i] += (clamp(dyaw * 6, -maxR, maxR) - this.yr[i]) * this.k12;
    this.yaw[i] = wrap(this.yaw[i] + this.yr[i] * dt);
    const rate = this.yr[i];
    const pt = clamp(Math.atan2(vy, Math.max(hs, 0.05)), pod ? -1 : -0.5, pod ? 1 : 0.5), pmax = (pod ? 2.5 : 1.2) * dt;
    this.pitch[i] += clamp((pt - this.pitch[i]) * this.kP, -pmax, pmax);
    const rt = clamp(-rate * (this.sp.family === 'ray' ? 0.9 : 0.35), -0.6, 0.6);
    this.roll[i] += (rt - this.roll[i]) * this.k3;
    const rel = s / cruise, W = this.sp.swim, u = this.arcT[i] / (this.B.arc?.T ?? 1.6);
    const glide = pod && u > 0.35 && u < 0.9 ? 0.35 : 1;
    this.phase[i] += dt * 6.2832 * W.freq * clamp(0.55 + 0.45 * rel, 0.4, 2);
    this.amp[i] += (clamp(0.75 + 0.3 * (rel - 1) + Math.abs(rate) * 0.5, 0.5, 1.5) * glide - this.amp[i]) * this.k3;
  }

  write() {
    const sw = this.swimAttr.array;
    if (this.far) return this.writeLod();
    for (let i = 0; i < this.n; i++) {
      const k = i * 3;
      _e.set(-this.pitch[i], this.yaw[i], this.roll[i], 'YXZ');
      _q.setFromEuler(_e);
      _m.compose(_p.set(this.p[k], this.p[k + 1], this.p[k + 2]), _q, _s.setScalar(this.gone[i] > 0 ? 0 : this.scale[i]));
      this.mesh.setMatrixAt(i, _m);
      sw[i * 2] = this.phase[i]; sw[i * 2 + 1] = this.amp[i];
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.swimAttr.needsUpdate = true;
  }
  // Small fish: present animals packed into the near mesh (within LOD_D of the focus) or the far mesh.
  writeLod() {
    const near = this.mesh, far = this.far, sw = this.swimAttr.array, fw = this.farSwim.array, D2 = LOD_D * LOD_D;
    let a = 0, b = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.gone[i] > 0) continue;
      const k = i * 3, x = this.p[k], y = this.p[k + 1], z = this.p[k + 2];
      const dx = x - this.fx, dy = y - this.fy, dz = z - this.fz, isNear = dx * dx + dy * dy + dz * dz < D2;
      _e.set(-this.pitch[i], this.yaw[i], this.roll[i], 'YXZ');
      _q.setFromEuler(_e);
      _m.compose(_p.set(x, y, z), _q, _s.setScalar(this.scale[i]));
      if (isNear) { near.setMatrixAt(a, _m); sw[a * 2] = this.phase[i]; sw[a * 2 + 1] = this.amp[i]; a++; }
      else { far.setMatrixAt(b, _m); fw[b * 2] = this.phase[i]; fw[b * 2 + 1] = this.amp[i]; b++; }
    }
    const shown = near.visible;   // update() set it: anyone present
    near.count = a; far.count = b; far.visible = shown && b > 0; near.visible = shown && a > 0;   // no empty draw calls
    near.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true;
    this.swimAttr.needsUpdate = this.farSwim.needsUpdate = true;
  }
}

// Reef fish home: world.reef ({x, z} or an array) when one is in range, else the nearest shallow seabed.
function findShallow(world, x, z, r, floor) {
  const f0 = floor ? floor[0] : -2.2, f1 = floor ? floor[1] : -12;
  const reefs = world.reef ? (Array.isArray(world.reef) ? world.reef : [world.reef]) : [];
  let best = null, bd = 150;
  for (const e of reefs) { const d = Math.hypot(e.x - x, e.z - z); if (d < bd) { bd = d; best = e; } }
  for (let k = 0; best && k < 24; k++) {   // a spot on or beside the reef with room to swim
    const rad = (best.radius ?? 10) * (0.3 + 0.12 * k) * Math.sqrt(r()), a = r() * 6.283;
    const gx = best.x + Math.sin(a) * rad, gz = best.z + Math.cos(a) * rad;
    if (world.groundAt(gx, gz) < -2.2) return { x: gx, z: gz };
  }
  for (let k = 0; k < 80; k++) {
    const a = k * 2.4, d = k * 2;
    const gx = x + Math.sin(a) * d, gz = z + Math.cos(a) * d, gy = world.groundAt ? world.groundAt(gx, gz) : -8;
    if (gy < f0 && gy > f1) return { x: gx, z: gz };
  }
  return { x, z };
}

// ---------------------------------------------------------------------------------------------
// 5. Public API
// ---------------------------------------------------------------------------------------------
// Rough weight from length (kg): w = a * L^3 with a per body family.
const WEIGHT_K = { bony: 13, shark: 6.5, cetacean: 14, turtle: 120, ray: 12, seal: 18, squid: 11 };
export function weightOf(sp, L) {
  const a = sp.wk ?? WEIGHT_K[sp.family] ?? 12;   // per-species factor (sp.wk) for shapes far from the family norm
  return a * L * L * L;
}
const byDist = (a, b) => a.dist - b.dist;

export function createSeaLife(scene, world) {
  const S = world.spawn ?? { x: 0, z: 0, heading: 0 };
  const F = { x: S.x, y: 0, z: S.z, fx: Math.sin(S.heading ?? 0), fz: Math.cos(S.heading ?? 0), ang: S.heading ?? 0,
    speed: 0, moving: false, vx: 0, vz: 0, lx: S.x, lz: S.z, kinds: new Set() };
  // Zone kinds at the focus and on a ring where groups get placed: a species with none of them nearby sleeps
  // (no simulation, no draw call) until the player gets near one of its zones.
  const RING = 140;
  const scanKinds = () => {
    F.kinds.clear(); F.kinds.add(zoneKindAt(F.x, F.z));
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; F.kinds.add(zoneKindAt(F.x + Math.sin(a) * RING, F.z + Math.cos(a) * RING)); }
  };
  scanKinds();
  const pops = SPECIES.map((sp, i) => new Population(scene, world, sp, 1000 + i * 7919, F));
  let started = false, zoneT = 0;
  function zoneCheck() {
    scanKinds();
    for (const p of pops) {
      p.awake = p.present > 0 || p.wants(F.kinds);
      if (!p.awake) { p.mesh.visible = false; if (p.far) p.far.visible = false; continue; }
      for (const g of p.groups) g.offZone = !g.hidden && !p.inZone(g.hx, g.hz);
    }
  }
  return {
    populations: pops,
    /** Zone kinds near the focus (from the last check) and the species currently awake, for debugging and HUDs. */
    get zoneKinds() { return [...F.kinds]; },
    get awakeSpecies() { return pops.filter((p) => p.awake).map((p) => p.sp.id); },
    /**
     * Animals within radius r of (x, y, z), nearest first. Each hit:
     * { species, pop, index, x, y, z, vx, vy, vz, dist, length (real metres), weight (kg), radius (visible body radius, m) }
     * opts.families: optional array of families to include (e.g. ['bony']).
     */
    fishNear(x, y, z, r, opts = {}) {
      const out = [], r2 = r * r, fam = opts && opts.families;
      if (!(r > 0)) return out;
      for (const pop of pops) {
        if (!pop.awake || (fam && !fam.includes(pop.sp.family))) continue;
        for (const g of pop.groups) {
          const gr = r + g.ext + 2, gx = g.hx - x, gz = g.hz - z;
          if (gx * gx + gz * gz > gr * gr) continue;   // whole group out of range
          for (let i = g.i0; i < g.i1; i++) {
            if (pop.gone[i] > 0) continue;
            const k = i * 3, dx = pop.p[k] - x, dy = pop.p[k + 1] - y, dz = pop.p[k + 2] - z, d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > r2) continue;
            const real = pop.scale[i] / (pop.sp.show ?? 1), length = pop.sp.length * real;
            out.push({ species: pop.sp, pop, index: i, x: pop.p[k], y: pop.p[k + 1], z: pop.p[k + 2],
              vx: pop.v[k], vy: pop.v[k + 1], vz: pop.v[k + 2], dist: Math.sqrt(d2), length,
              weight: weightOf(pop.sp, length), radius: Math.max(pop.halfW, pop.halfH) * pop.scale[i] * 1.3 });
          }
        }
      }
      if (out.length > 1) out.sort(byDist);
      return out;
    },
    /** Remove a caught animal (a fishNear hit); it reappears with its group after `seconds` (never in view). */
    take(hit, seconds = 45) {
      const pop = hit && hit.pop, i = hit ? hit.index : -1;
      if (!pop || !(i >= 0 && i < pop.n)) return;
      const s = Number.isFinite(seconds) ? Math.max(seconds, 1e-3) : 45;
      pop.gone[i] = Math.max(pop.gone[i], s);
      pop.fl[i * 3] = pop.fl[i * 3 + 1] = pop.fl[i * 3 + 2] = 0;
      pop.write();
    },
    /**
     * Push animals within radius r away from (x, y, z): a scared reaction, strength in m/s. The push is a
     * flee velocity that the integrator steers with: the animal turns and darts away, then calms down
     * over ~1.5 s. Repeated calls (e.g. every frame) do not stack beyond the strongest single push.
     */
    scare(x, y, z, r, strength = 3) {
      if (!(r > 0) || !Number.isFinite(x + y + z + strength)) return;
      const r2 = r * r;
      for (const pop of pops) {
        if (!pop.awake) continue;
        const fl = pop.fl, P = pop.p, capP = pop.sp.speed[1] * 2 + 3;
        for (const g of pop.groups) {
          const gr = r + g.ext + 2, gx = g.hx - x, gz = g.hz - z;
          if (gx * gx + gz * gz > gr * gr) continue;
          for (let i = g.i0; i < g.i1; i++) {
            if (pop.gone[i] > 0) continue;
            const k = i * 3, dx = P[k] - x, dy = P[k + 1] - y, dz = P[k + 2] - z, d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > r2) continue;
            let d = Math.sqrt(d2), ux, uy, uz;
            if (d < 1e-3) { ux = Math.sin(pop.yaw[i]); uy = 0; uz = Math.cos(pop.yaw[i]); d = 0; }
            else { ux = dx / d; uy = dy / d; uz = dz / d; }
            const m = strength * (1 - d / r);
            const old = Math.hypot(fl[k], fl[k + 1], fl[k + 2]);
            let fx = fl[k] + ux * m, fy = fl[k + 1] + uy * m * 0.3, fz = fl[k + 2] + uz * m;
            const nm = Math.hypot(fx, fy, fz), lim = Math.min(capP, Math.max(old, Math.abs(m)));
            if (nm > lim) { const f = lim / nm; fx *= f; fy *= f; fz *= f; }
            fl[k] = fx; fl[k + 1] = fy; fl[k + 2] = fz;
          }
        }
      }
    },
    /**
     * Start every group afresh around a new focus {x, z} (after a respawn, loading a save far from home, or a
     * teleport): groups land 10 to 60 m away in the zones that suit them, as at the start of the game.
     */
    reset(focus) {
      if (focus && Number.isFinite(focus.x) && Number.isFinite(focus.z)) { F.x = F.lx = focus.x; F.z = F.lz = focus.z; }
      F.vx = F.vz = 0; F.speed = 0; F.moving = false; started = true;
      scanKinds();
      for (const p of pops) { for (const g of p.groups) p.place(g, F, true); p.present = 1; p.awake = true; }
      zoneT = 0;
    },
    /** focus: {x, z, y?}: the boat or the player. y < -1 means a diver is underwater. */
    update(dt, t, focus) {
      dt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;
      if (focus && Number.isFinite(focus.x) && Number.isFinite(focus.z)) {
        F.y = Number.isFinite(focus.y) ? focus.y : 0;
        if (started && dt > 0) {
          const mx = focus.x - F.lx, mz = focus.z - F.lz;
          if (mx * mx + mz * mz > 400) { F.vx = 0; F.vz = 0; }   // a jump (respawn, boarding) is not motion
          else { const k = lerpK(2, dt); F.vx += (mx / dt - F.vx) * k; F.vz += (mz / dt - F.vz) * k; }
        }
        F.x = focus.x; F.z = focus.z; F.lx = focus.x; F.lz = focus.z;
        if (!started) {   // start around the real focus
          started = true; scanKinds();
          for (const p of pops) for (const g of p.groups) p.place(g, F, true);
          zoneT = 0;
        }
        F.speed = Math.hypot(F.vx, F.vz); F.moving = F.speed > 0.4;
        if (F.moving) { F.ang = Math.atan2(F.vx, F.vz); F.fx = F.vx / F.speed; F.fz = F.vz / F.speed; }
      }
      if ((zoneT -= dt) <= 0) { zoneT = 1.5; zoneCheck(); }
      for (const p of pops) if (p.awake) p.update(dt, t, F);
    },
  };
}

// Tidewright: the trade counters of the islands, standing where you can see them (open list 6.02). trade-ui.js decides which islands
// have a counter; this file finds each one a level, free place beside its landing, draws the stall and puts its keeper behind it:
//   Palm Ring (atoll)        a palm-thatched shade on leaning trunks: coconuts, coir, a string of fish
//   Emberpeak (volcano)      a lava-stone counter under a tarred roof: limes, ginger and sacks of coffee
//   Tangle Isles (mangrove)  a reed-roofed hut on stilts: baskets inside baskets and eel traps
//   Lantern Cays (cays)      a limewashed kiosk with blue shutters and a row of lanterns: salt and salt fish
//   Whalebone (whalebone)    whale ribs with sailcloth laced between them: planks, copper and fleeces
//   Gullhaven (cliffs)       a small striped barrow at the head of the quay (the town is the dearest view: about 500 triangles, no keeper)
// Cost: one mesh and one keeper (one skinned mesh) each, drawn only within DRAW_R; the lamps are one more mesh from dusk to dawn.
// createIslandStalls({ scene, world, state, player, camera, trade, outposts }) -> { update(dt, t), stalls, place }
// Pure parts for node tests: findStall(g, C, keep), drawStall(K, id, S), STALL_LOOKS.
import { COVERS, coverOf } from './boom-cover.js';   // the awning and the lamps, for the camera
import * as THREE from 'three';
import { makeKit, lin, hash, PAL, prop, lampHalo, lampSpill } from './town-kit.js';
import { makeToonMaterial, SHARED } from './shared.js';
import { frameBudget } from './lod.js';
import { folkActs } from './folk-acts.js';

export const STALLS_TUNE = { drawR: 260, barrowR: 115, shadowR: 70, keeperR: 90, poseR: 60, half: [2.0, 1.55], front: 1.95, search: 26 };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const C = { thatch: lin('#b79a5c'), thatchD: lin('#8a7040'), palm: lin('#8d7a5e'), lime: lin('#efe9da'), blue: lin('#3f77a8'), lava: lin('#4a4442'), tar: lin('#37312e'), coco: lin('#6f4e33'), husk: lin('#8f9a4a'), red: lin('#c4503a'),
  cream: lin('#efe6cf'), sack: lin('#c0a878'), limeF: lin('#a6c84a'), ginger: lin('#c79a5c'), nut: lin('#7a4a30'), salt: lin('#f4f3ee'), fish: lin('#c8b088'), silver: lin('#a9bcc6'), bone: lin('#e9e2cf'), sail: lin('#e6dcc2'),
  copper: lin('#5f9a86'), copperL: lin('#b8734a'), fleece: lin('#ece6d8'), reed: lin('#a99a5a'), reedD: lin('#7a7040'), basket: lin('#b08a52'), yellow: lin('#e8b84a') };

/** What each counter looks like and who stands behind it. look: character.js options. */
const pal = (skin, shade, hair, shirt, shorts, accent) => ({ skin, skinShade: shade, hair, shirt, stripe: '#f1e8d6', trim: '#f1e8d6', shorts, shortsTrim: shorts, belt: '#4a3628', accent, hat: '#e2c98a', hatLight: '#f0dda8', hatEdge: '#a8854a' });
// What each keeper does behind the counter, turn about (folk-acts.js acts), while nobody is close.
export const KEEPER_WORK = { atoll: ['tend', 'lean', 'watch'], volcano: ['tend', 'lean', 'write'], mangrove: ['lean', 'tend', 'watch'], cays: ['write', 'tend', 'lean'], whalebone: ['lean', 'tend', 'write'] };
/** The act of keeper `id` at time t (s): each in turn for about a quarter of a minute, a plain stand between. greet: s since somebody came up (or -1). */
export function keeperAct(id, t, dist, greet) {
  if (greet >= 0 && greet < 1.6) return 'wave';
  if (dist < 4.5) return (t % 19) < 12 ? 'lean' : null;      // with a customer: hands on the counter, or a plain stand
  const L = KEEPER_WORK[id] || KEEPER_WORK.atoll, q = t / 17 + id.length * 0.37, u = q % 1; return u > 0.88 ? null : L[Math.floor(q) % L.length];
}
export const STALL_LOOKS = {
  atoll: { look: { palette: pal('#a9714a', '#8c5838', '#17131a', '#e0704a', '#2f6f8f', '#f6d36a'), hair: 'bun', hat: false, top: 'camp', sleeve: 'short', legs: 'slops', feet: 'bare', build: 'average', height: 0.97 } },
  volcano: { look: { palette: pal('#8a5a3c', '#6f452c', '#2a2422', '#6f8a4a', '#4a3f36', '#d9822b'), hair: 'crop', hat: 'hat', top: 'camp', sleeve: 'elbow', legs: 'trousers', feet: 'sandal', build: 'broad', height: 1.02, face: { beard: 'full' } } },
  mangrove: { look: { palette: pal('#7a4d34', '#623c28', '#151216', '#3f9a8c', '#e3cfa0', '#c96f4a'), hair: 'headscarf', hat: false, top: 'smock', legs: 'slops', feet: 'bare', build: 'slight', height: 0.95 } },
  cays: { look: { palette: pal('#c98d62', '#a96f48', '#4a2f22', '#f0ece0', '#3f77a8', '#e0a13a'), hair: 'plait', hat: 'hat', top: 'camp', sleeve: 'elbow', legs: 'trousers', feet: 'sandal', build: 'average', height: 0.98 } },
  whalebone: { look: { palette: pal('#e6ae86', '#c98c64', '#b9b3a8', '#4a5f78', '#3a3a40', '#b8463a'), hair: 'crop', hat: 'hat', top: 'jersey', sleeve: 'elbow', legs: 'trousers', feet: 'boot', build: 'sturdy', height: 1.03, face: { beard: 'full' } } },
  cliffs: { look: null },
};

// ═════════════════════════════ where a counter stands (pure) ═════════════════════════════
/** A level, dry, free place near (c.x, c.z) for a stall 4 m wide, its front to (c.faceX, c.faceZ). g: ground height; keep: [{ x, z, r }]
 *  places to stay off (the landing's own building plots, the way up from the jetty, trees). null when there is none. */
export function findStall(g, c, keep = [], o = {}) { const s = findStallSteps(g, c, keep, o); let r; do r = s.next(); while (!r.done); return r.value; }
/** The same, a ring of places a step: sixteen rings and more of ground heights are too much for one frame. */
export function* findStallSteps(g, c, keep = [], o = {}) {
  const T = STALLS_TUNE, R = o.search ?? T.search, B = { best: null, bs: Infinity };
  for (let ring = 0; ring <= R; ring += 1) { const n = ring ? Math.max(8, Math.round(ring * 5)) : 1; for (let i = 0; i < n; i += 48) { if (ring) yield; stallRing(g, c, keep, ring, n, i, Math.min(n, i + 48), B); } if (B.best && ring > B.bs) break; }
  return stallOn(B.best);
}
const FEET = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1]].map(([a, b]) => [a * STALLS_TUNE.half[0], b * STALLS_TUNE.half[1]]).concat([[0, STALLS_TUNE.front + 0.3], [-1.2, STALLS_TUNE.front], [1.2, STALLS_TUNE.front]]);
function stallRing(g, c, keep, ring, n, from, to, B) {
  const T = STALLS_TUNE, [hw, hd] = T.half;
  for (let i = from; i < to; i++) {
    const a = i / n * Math.PI * 2, x = c.x + Math.sin(a) * ring, z = c.z + Math.cos(a) * ring, mid = g(x, z); if (mid < 0.9) continue;   // (too low, whichever way it is turned)
    const ry0 = Math.atan2(c.faceX - x, c.faceZ - z);
    for (const turn of [0, 0.5, -0.5]) {
      const ry = ry0 + turn, cs = Math.cos(ry), sn = Math.sin(ry); let lo = mid, hi = mid, fr = 0, k = 0;
      for (; k < FEET.length; k++) { const lx = FEET[k][0], lz = FEET[k][1], h = g(x + lx * cs + lz * sn, z - lx * sn + lz * cs); if (h < lo) lo = h; if (h > hi) hi = h; if (lz === T.front) fr += h / 2; if (lo < 0.9 || hi - lo > 1.5) break; }
      if (k < FEET.length || hi + 0.1 - fr > 0.75) continue;   // (the floor stands clear of the highest corner, and the counter must not stand over the customer's head)
      let clear = true;   // the stall's own rectangle, and the standing room in front of it
      for (const k of keep) { const dx = k.x - x, dz = k.z - z, lx = dx * cs - dz * sn, lz = dx * sn + dz * cs, ex = Math.max(0, Math.abs(lx) - hw), ez = Math.max(0, lz > 0 ? lz - T.front - 0.5 : -lz - hd); if (Math.hypot(ex, ez) < k.r) { clear = false; break; } }
      if (!clear) continue;
      const s = (hi - lo) * 12 + Math.max(0, hi - fr) * 8 + ring + Math.abs(turn) * 1.5; if (s < B.bs) { B.bs = s; B.best = { x, z, ry, lo, hi }; }
    }
  }
}
function stallOn(best) {
  const T = STALLS_TUNE;
  if (!best) return null;
  const S = best, cs = Math.cos(S.ry), sn = Math.sin(S.ry); S.y = S.hi + 0.1;
  S.front = { x: S.x + T.front * sn, z: S.z + T.front * cs }; S.keeper = { x: S.x - 0.42 * sn, z: S.z - 0.42 * cs };
  return S;
}

// ═════════════════════════════ the drawing (town-kit Poly, one merged mesh) ═════════════════════════════
const fishOn = (P, x, y, z, L, col, up = false, ry = 0) => { P.push(x, y, z, ry, 0, up ? Math.PI / 2 : 0);   // a fish lying (or hung by the tail): body, belly and tail
  P.lathe(0, 0, 0, [[0, -L * 0.5], [L * 0.16, -L * 0.2], [L * 0.17, L * 0.05], [L * 0.05, L * 0.38], [0, L * 0.4]], 5, col, { sz: 0.5 }); P.tri([0, L * 0.34, 0], [L * 0.16, L * 0.56, 0], [-L * 0.16, L * 0.56, 0], mul(col, 0.8)); P.tri([0, L * 0.34, 0], [-L * 0.16, L * 0.56, 0], [L * 0.16, L * 0.56, 0], mul(col, 0.8)); P.pop(); };
const sack = (P, x, y, z, s, col, top = null) => { P.lathe(x, y, z, [[0.2 * s, 0], [0.27 * s, 0.12 * s], [0.26 * s, 0.34 * s], [0.19 * s, 0.46 * s], ...(top ? [[0.21 * s, 0.5 * s], [0, 0.52 * s]] : [[0.05 * s, 0.52 * s], [0.1 * s, 0.6 * s], [0, 0.6 * s]])], 7, top ? (px, py) => (py > P._sackTop ? top : col) : col); };
const heap = (P, x, y, z, r, n, d, col, seed) => { for (let i = 0; i < n; i++) { const a = i * 2.4 + seed, q = r * Math.sqrt((i + 0.4) / n), h = (1 - q / r) * r * 0.55; P.lathe(x + Math.cos(a) * q, y + h, z + Math.sin(a) * q, [[0, 0], [d * 0.5, d * 0.25], [d * 0.5, d * 0.7], [0, d]], 5, mul(col, 0.8 + 0.4 * hash(i, seed))); } };
const basket = (P, x, y, z, r, h, col = C.basket) => { P.lathe(x, y, z, [[r * 0.75, 0], [r, h * 0.55], [r * 0.96, h]], 9, (px, py, pz) => mul(col, 0.75 + 0.45 * hash(Math.floor(py * 16), Math.floor((px + pz) * 9)))); P.lathe(x, y + h - 0.02, z, [[r * 1.04, 0], [r * 1.06, 0.05], [r * 0.9, 0.05], [r * 0.7, -0.05], [0, -0.05]], 9, mul(col, 0.7)); };
/** Laid thatch: overlapping courses of ragged-edged strips on a slope from (z0, y0) at the eave to (z1, y1) at the ridge, x0..x1. */
function thatch(P, x0, x1, z0, y0, z1, y1, courses, col, seed) {
  const n = Math.max(4, Math.round((x1 - x0) / 0.3)), dir = z1 > z0 ? 1 : -1;
  for (let c = 0; c < courses; c++) {
    const t0 = c / courses - 0.06, t1 = Math.min(1, (c + 1.45) / courses), lift = 0.07;
    for (let i = 0; i < n; i++) {
      const u0 = x0 + (x1 - x0) * i / n, u1 = x0 + (x1 - x0) * (i + 1) / n, r = (hash(i, c, seed) - 0.5) * 0.1, k = mul(mix(col, C.thatchD, 0.12 * hash(i, c, seed + 1) + 0.16 * (c % 2)), 0.94 + 0.1 * hash(c, i, seed + 2));
      if (c === 0) for (let q = 0; q < 3; q++) { const u = u0 + (u1 - u0) * (q + hash(i, q, seed)) / 3, l = 0.1 + 0.14 * hash(q, i, seed), zz = z0 + (z1 - z0) * t0; P.tri([u, y0 + (y1 - y0) * t0 + 0.05, zz], [u + 0.09, y0 + (y1 - y0) * t0 + 0.05, zz], [u + 0.04, y0 + (y1 - y0) * t0 - l, zz - dir * 0.02], k); P.tri([u + 0.09, y0 + (y1 - y0) * t0 + 0.05, zz], [u, y0 + (y1 - y0) * t0 + 0.05, zz], [u + 0.04, y0 + (y1 - y0) * t0 - l, zz - dir * 0.02], mul(k, 0.7)); }
      const a = [u0, y0 + (y1 - y0) * (t0 - r) + lift, z0 + (z1 - z0) * (t0 - r)], b = [u1, y0 + (y1 - y0) * (t0 - r * 0.4) + lift, z0 + (z1 - z0) * (t0 - r * 0.4)], cc = [u1, y0 + (y1 - y0) * t1, z0 + (z1 - z0) * t1], d = [u0, y0 + (y1 - y0) * t1, z0 + (z1 - z0) * t1];
      const kd = mul(k, 0.55); if (dir < 0) { P.quad(a, b, cc, d, k); P.quad(d, cc, b, a, kd); } else { P.quad(b, a, d, cc, k); P.quad(cc, d, a, b, kd); }
    }
  }
}
/** The floor: boards on short posts down to the ground, a step in front when it stands high. */
function deck(P, S, H, col, w = 3.5, d = 2.5, z0 = -1.35) {
  const cs = Math.cos(S.ry), sn = Math.sin(S.ry), gl = (lx, lz) => H(S.x + lx * cs + lz * sn, S.z - lx * sn + lz * cs) - S.y, n = 8;
  for (let i = 0; i < n; i++) P.box(0, -0.035, z0 + d * (i + 0.5) / n, w + (hash(i, 3) - 0.5) * 0.12, 0.07, d / n - 0.02, mul(col, 0.82 + 0.3 * hash(i, 9)));
  P.box(0, -0.12, z0 + 0.15, w - 0.1, 0.12, 0.12, PAL.woodD); P.box(0, -0.12, z0 + d - 0.15, w - 0.1, 0.12, 0.12, PAL.woodD);
  for (const lx of [-w / 2 + 0.2, 0, w / 2 - 0.2]) for (const lz of [z0 + 0.15, z0 + d - 0.15]) { const b = gl(lx, lz) - 0.3; if (b < -0.15) P.cyl(lx, b, lz, 0.09, -0.1 - b, PAL.woodD, 6); }
  const f = gl(0, z0 + d + 0.25); if (f < -0.26) P.box(0, f / 2 - 0.04, z0 + d + 0.18, 1.5, 0.09, 0.32, mul(col, 0.9));
  return gl;
}
const pole = (P, x0, y0, z0, x1, y1, z1, r, col, n = 5) => { const L = Math.hypot(x1 - x0, y1 - y0, z1 - z0), seg = n; let px = x0, py = y0, pz = z0; for (let i = 1; i <= seg; i++) { const t = i / seg, bow = Math.sin(t * Math.PI) * L * 0.03, x = x0 + (x1 - x0) * t + bow, y = y0 + (y1 - y0) * t, z = z0 + (z1 - z0) * t; P.beam([px, py, pz], [x, y, z], r * 2 * (1 - t * 0.3), mul(col, i % 2 ? 1 : 0.86)); px = x; py = y; pz = z; } };
const lamp = (K, S, x, y, z, s = 1) => { const { P } = K; P.beam([x, y + 0.3 * s, z], [x, y + 0.17 * s, z], 0.015, PAL.iron); P.box(x, y + 0.15 * s, z, 0.15 * s, 0.04 * s, 0.15 * s, PAL.iron); P.box(x, y + 0.02 * s, z, 0.11 * s, 0.22 * s, 0.11 * s, C.yellow); P.box(x, y - 0.1 * s, z, 0.15 * s, 0.03 * s, 0.15 * s, PAL.iron); K.lamps.push(P.W([x, y + 0.02 * s, z])); };

const DRAW = {
  // Palm Ring: four leaning trunks, a hipped shade of palm leaf, a plank on driftwood trestles
  atoll(K, S, H) {
    const { P } = K, gl = deck(P, S, H, mix(PAL.woodL, C.lime, 0.2));
    for (const [x, z] of [[-1.6, -1.15], [1.6, -1.15], [-1.62, 0.95], [1.62, 0.95]]) pole(P, x * 1.06, gl(x, z) - 0.3, z * 1.06, x * 0.95, z > 0 ? 2.25 : 2.6, z * 0.95, 0.075, C.palm);
    P.beam([-1.75, 2.27, 0.92], [1.75, 2.27, 0.92], 0.09, C.palm); P.beam([-1.75, 2.62, -1.1], [1.75, 2.62, -1.1], 0.09, C.palm); P.beam([-1.75, 3.0, -0.3], [1.75, 3.0, -0.3], 0.09, C.palm);
    thatch(P, -2.05, 2.05, 1.45, 2.05, -0.3, 3.05, 5, C.thatch, 1); thatch(P, -2.05, 2.05, -1.6, 2.36, -0.3, 3.05, 4, C.thatch, 7);
    P.box(0, 0.93, 0.55, 3.0, 0.07, 0.62, C.palm); for (const x of [-1.2, 1.2]) for (const s of [-1, 1]) P.beam([x - s * 0.22, 0, 0.35], [x + s * 0.12, 0.92, 0.55], 0.08, PAL.wood);
    P.quad([-1.2, 0.975, 0.3], [-1.2, 0.975, 0.86], [1.2, 0.975, 0.86], [1.2, 0.975, 0.3], (x, y, z) => mix(C.reed, C.red, (Math.floor(hash(1) + (x + z) * 4) & 1) * 0.35));   // the woven mat
    heap(P, -0.85, 0.98, 0.56, 0.3, 9, 0.17, C.coco, 2); heap(P, 1.0, 0.98, 0.56, 0.24, 6, 0.18, C.husk, 5); fishOn(P, 0.05, 1.03, 0.45, 0.5, C.silver, true, 0.2); fishOn(P, 0.1, 1.03, 0.66, 0.42, lin('#d98a6a'), true, -0.1);
    for (let i = 0; i < 5; i++) fishOn(P, -1.2 + i * 0.36, 1.86, 0.95, 0.4 + 0.08 * (i % 3), i % 2 ? C.silver : C.fish);
    P.beam([-1.6, 2.14, 0.95], [0.5, 2.14, 0.95], 0.02, PAL.rope);
    P.push(-1.3, 0, -0.95); prop.coil(P, 1); P.push(0, 0.16, 0); prop.coil(P, 2); P.pop(); P.pop(); basket(P, 1.25, 0, -0.95, 0.34, 0.42); heap(P, 1.25, 0.36, -0.95, 0.27, 7, 0.17, C.coco, 9);
    heap(P, -2.25, gl(-2.25, 0.6), 0.6, 0.46, 13, 0.24, C.coco, 4); lamp(K, S, 1.2, 1.95, 0.95);
  },
  // Emberpeak: dark stone laid dry, a low tarred roof on squared posts, fruit in the sun
  volcano(K, S, H) {
    const { P } = K, gl = deck(P, S, H, C.tar);
    for (let c = 0; c < 4; c++) for (let i = 0; i < 8; i++) { const w = 3.2 / 8, x = -1.6 + w * (i + 0.5 + (c % 2 ? 0.22 : -0.08)); P.box(clamp(x, -1.5, 1.5), 0.12 + c * 0.21, 0.6 + 0.03 * hash(i, c), w * 0.94, 0.2, 0.5 + 0.05 * hash(c, i), mul(mix(C.lava, lin('#6a5a52'), hash(i, c, 3)), 0.8 + 0.5 * hash(i, c))); }
    P.box(0, 0.93, 0.58, 3.4, 0.09, 0.72, PAL.woodL);
    for (const [x, z, h] of [[-1.65, -1.2, 2.2], [1.65, -1.2, 2.2], [-1.65, 0.95, 2.75], [1.65, 0.95, 2.75]]) { const b = gl(x, z) - 0.3; P.box(x, (h + b) / 2, z, 0.14, h - b, 0.14, PAL.woodD); }
    P.box(0, 1.1, -1.28, 3.2, 2.1, 0.06, C.tar); for (let i = 0; i < 9; i++) P.box(-1.5 + i * 0.375, 1.1, -1.24, 0.05, 2.1, 0.04, mul(C.tar, 1.4));
    for (let i = 0; i < 11; i++) { const x0 = -2.0 + i * 4 / 11, x1 = x0 + 4 / 11 - 0.02, k = mul(C.tar, 0.9 + 0.6 * hash(i, 4)); P.quad([x0, 2.76, 1.4], [x1, 2.76, 1.4], [x1, 2.16, -1.6], [x0, 2.16, -1.6], k); P.quad([x0, 2.7, 1.4], [x0, 2.1, -1.6], [x1, 2.1, -1.6], [x1, 2.7, 1.4], mul(k, 0.6)); P.quad([x0, 2.7, 1.4], [x1, 2.7, 1.4], [x1, 2.76, 1.4], [x0, 2.76, 1.4], k); }
    for (const [x, col, d, s] of [[-1.2, C.limeF, 0.12, 1], [-0.45, C.ginger, 0.11, 2], [0.35, C.nut, 0.08, 3]]) { basket(P, x, 0.98, 0.58, 0.29, 0.17); heap(P, x, 1.1, 0.58, 0.25, 14, d, col, s); }
    P.beam([1.1, 0.98, 0.55], [1.1, 1.42, 0.55], 0.04, PAL.brass); P.beam([0.85, 1.4, 0.55], [1.35, 1.4, 0.55], 0.03, PAL.brass); for (const x of [0.85, 1.35]) { P.beam([x, 1.4, 0.55], [x, 1.14, 0.55], 0.01, PAL.rope); P.lathe(x, 1.09, 0.55, [[0, 0], [0.11, 0.05], [0, 0.03]], 8, PAL.brass); }
    for (const [x, z, s] of [[-1.25, -0.85, 1.25], [-0.72, -0.95, 1.1], [1.25, -0.9, 1.3]]) { P._sackTop = 1e9; sack(P, x, 0, z, s, C.sack); } sack(P, 2.15, gl(2.15, 0.5), 0.5, 1.2, C.sack, null); heap(P, 2.15, gl(2.15, 0.5) + 0.58, 0.5, 0.2, 9, 0.07, C.nut, 6);
    for (let i = 0; i < 6; i++) { const x = -1.3 + i * 0.24; P.beam([x, 2.6, 0.95], [x, 2.35, 0.95], 0.012, PAL.rope); P.lathe(x, 2.08, 0.95, [[0, 0], [0.05, 0.05], [0.06, 0.2], [0, 0.29]], 5, i % 2 ? C.red : C.yellow); }   // peppers drying
    lamp(K, S, 1.35, 2.35, 0.95);
  },
  // Tangle Isles: a hut on thin stilts, walls of split reed, everything it sells made of the same reed
  mangrove(K, S, H) {
    const { P } = K, gl = deck(P, S, H, PAL.wood);
    for (const [x, z] of [[-1.6, -1.2], [1.6, -1.2], [-1.6, 0.92], [1.6, 0.92], [0, -1.2]]) pole(P, x, gl(x, z) - 0.4, z, x, 2.35, z, 0.055, PAL.wood, 3);
    const reed = (x0, x1, y0, y1, z, side) => { const n = Math.round(Math.abs(x1 - x0) / 0.11); for (let i = 0; i < n; i++) { const u = x0 + (x1 - x0) * (i + 0.5) / n, c = mul(mix(C.reed, C.reedD, hash(i, 5)), 0.85 + 0.3 * hash(i, 8)); if (side) P.box(z, (y0 + y1) / 2 + 0.05 * hash(i), u, 0.035, y1 - y0, 0.1, c); else P.box(u, (y0 + y1) / 2 + 0.05 * hash(i), z, 0.1, y1 - y0, 0.035, c); } };
    reed(-1.6, 1.6, 0, 2.15, -1.25, false); reed(-1.2, 0.2, 0, 1.25, -1.64, true); reed(-1.2, 0.2, 0, 1.25, 1.64, true); reed(-1.5, 1.5, 0.02, 0.88, 0.8, false);
    for (const y of [0.25, 0.7]) P.beam([-1.55, y, 0.84], [1.55, y, 0.84], 0.05, C.reedD);
    P.box(0, 0.93, 0.56, 3.2, 0.07, 0.66, PAL.woodL); P.beam([-1.75, 2.35, 0.92], [1.75, 2.35, 0.92], 0.08, PAL.wood); P.beam([-1.9, 3.25, -0.15], [1.9, 3.25, -0.15], 0.09, PAL.wood);
    thatch(P, -1.95, 1.95, 1.42, 1.98, -0.15, 3.3, 6, C.reed, 3); thatch(P, -1.95, 1.95, -1.72, 1.98, -0.15, 3.3, 6, C.reed, 11);
    for (const s of [-1, 1]) { P.tri([s * 1.62, 2.2, 0.95], [s * 1.62, 2.2, -1.25], [s * 1.62, 3.2, -0.15], C.reedD); P.tri([s * 1.62, 2.2, -1.25], [s * 1.62, 2.2, 0.95], [s * 1.62, 3.2, -0.15], C.reedD); }
    basket(P, -1.15, 0.97, 0.55, 0.28, 0.3); basket(P, -1.15, 1.2, 0.55, 0.23, 0.26, C.reed); basket(P, -0.5, 0.97, 0.6, 0.2, 0.18, C.reed); basket(P, 1.15, 0.97, 0.55, 0.26, 0.2); for (let i = 0; i < 3; i++) fishOn(P, 0.35, 1.01, 0.42 + i * 0.13, 0.46, mul(C.silver, 0.75 + 0.15 * i), true, 0.1 * i);
    for (const [x, y] of [[-1.1, 1.55], [-0.35, 1.7]]) { P.beam([x, 2.3, 0.95], [x, y + 0.3, 0.95], 0.012, PAL.rope); basket(P, x, y, 0.95, 0.17, 0.26, C.reed); }
    for (const [x, z, a] of [[2.05, 0.4, 0.2], [2.1, -0.25, -0.15]]) { P.push(x, gl(x, z) + 0.17, z, a, Math.PI / 2, 0); P.lathe(0, -0.45, 0, [[0.17, 0], [0.18, 0.55], [0.07, 0.9]], 8, (px, py, pz) => mul(C.basket, 0.7 + 0.5 * hash(Math.floor((px + py + pz) * 11)))); P.pop(); }   // eel traps
    basket(P, -2.05, gl(-2.05, 0.3), 0.3, 0.42, 0.55); basket(P, -2.05, gl(-2.05, 0.3) + 0.42, 0.3, 0.35, 0.45, C.reed); lamp(K, S, 0.75, 1.98, 0.98);
  },
  // Lantern Cays: a limewashed box with its shutter propped up for a roof over the counter, and the lanterns that name the place
  cays(K, S, H) {
    const { P } = K, gl = deck(P, S, H, mix(PAL.woodL, C.lime, 0.35)), wall = (x, y) => mul(C.lime, 0.86 + 0.14 * clamp((y - S.y) / 1.2, 0, 1));
    P.box(0, 1.2, -1.28, 3.2, 2.4, 0.1, wall); for (const s of [-1, 1]) P.box(s * 1.56, 1.2, -0.3, 0.1, 2.4, 1.96, wall);
    P.box(0, 0.45, 0.68, 3.2, 0.9, 0.1, wall); P.box(0, 0.93, 0.62, 3.4, 0.07, 0.6, C.blue); for (const s of [-1, 1]) P.box(s * 1.5, 1.65, 0.68, 0.2, 1.5, 0.1, wall); P.box(0, 2.3, 0.68, 3.2, 0.24, 0.1, wall);
    for (let i = 0; i < 5; i++) P.box(-1.2 + i * 0.6, 0.45, 0.745, 0.06, 0.8, 0.03, mul(C.blue, 0.9));
    P.quad([-1.45, 2.02, 1.55], [1.45, 2.02, 1.55], [1.45, 2.24, 0.72], [-1.45, 2.24, 0.72], C.blue); P.quad([-1.45, 1.98, 1.55], [-1.45, 2.2, 0.72], [1.45, 2.2, 0.72], [1.45, 1.98, 1.55], mul(C.blue, 0.65)); for (const s of [-1, 1]) P.beam([s * 1.3, 0.98, 0.9], [s * 1.35, 2.02, 1.45], 0.04, PAL.woodD);
    for (const sd of [-1, 1]) for (let c = 0; c < 5; c++) for (let i = 0; i < 9; i++) { const y0 = 2.38 + c * 0.17, z0 = -0.3 + sd * (1.35 - c * 0.27), y1 = y0 + 0.22, z1 = z0 - sd * 0.32, x0 = -1.8 + i * 0.4, x1 = x0 + 0.39, k = mul(mix(lin('#8f8474'), lin('#b9ab93'), hash(i, c, sd)), 0.85 + 0.25 * hash(c, i)); if (sd > 0) P.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1], k); else P.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z1], [x1, y1, z1], k); }
    for (const s of [-1, 1]) { const x = s * 1.6; if (s > 0) P.tri([x, 2.4, 1.0], [x, 2.4, -1.6], [x, 3.28, -0.3], wall); else P.tri([x, 2.4, -1.6], [x, 2.4, 1.0], [x, 3.28, -0.3], wall); }
    P.beam([-1.85, 3.27, -0.3], [1.85, 3.27, -0.3], 0.1, C.blue);
    for (let i = 0; i < 4; i++) lamp(K, S, -1.1 + i * 0.73, 1.66 + 0.06 * (i % 2), 1.5, 0.95);
    P._sackTop = S.y + 1.18; sack(P, -1.15, 0.97, 0.6, 0.5, C.sack, C.salt); P.lathe(-0.6, 0.97, 0.6, [[0.25, 0], [0.12, 0.13], [0, 0.17]], 8, C.salt); for (let i = 0; i < 4; i++) fishOn(P, 0.35 + 0.05 * i, 1.0 + i * 0.05, 0.5 + i * 0.07, 0.5, mul(C.fish, 0.9 + 0.08 * i), true, 0.12 * i);
    const gx = 2.35, gy = gl(gx, 0.2); for (const z of [-0.6, 0.9]) { P.beam([gx - 0.25, gy, z], [gx, gy + 1.45, z], 0.05, PAL.wood); P.beam([gx + 0.25, gy, z], [gx, gy + 1.45, z], 0.05, PAL.wood); } P.beam([gx, gy + 1.4, -0.7], [gx, gy + 1.4, 1.0], 0.04, PAL.wood);
    for (const [x, z, ry] of [[-0.75, -1.34, Math.PI], [0.75, -1.34, Math.PI], [1.62, -0.45, Math.PI / 2], [-1.62, -0.45, -Math.PI / 2]]) { P.push(x, 1.35, z, ry); P.box(0, 0, 0, 0.56, 0.72, 0.04, PAL.trim); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) P.box(s * 0.13, -0.24 + i * 0.16, 0.025, 0.23, 0.13, 0.03, mul(C.blue, 0.85 + 0.12 * (i % 2))); P.box(0, -0.4, 0.05, 0.7, 0.05, 0.12, PAL.trim); P.pop(); }
    for (let i = 0; i < 5; i++) fishOn(P, gx, gy + 1.12, -0.45 + i * 0.3, 0.6, mul(C.fish, i % 2 ? 1.1 : 0.85), false, Math.PI / 2);   // split fish on the rack
    P._sackTop = 1e9; sack(P, -2.0, gl(-2.0, 0.5), 0.5, 1.1, C.sack); sack(P, -2.05, gl(-2.05, -0.1), -0.1, 1.2, C.sack);
  },
  // Whalebone: two pairs of ribs meeting overhead, old sailcloth laced between them
  whalebone(K, S, H) {
    const { P } = K, gl = deck(P, S, H, PAL.stoneD), rib = (z, s, k = 1) => { let p = null; { const b = gl(s * 2, z) - 0.35; if (b < -0.3) P.beam([s * 2.02, b, z], [s * 2.0, -0.28, z], 0.21, C.bone, 0.14); } for (let i = 0; i <= 9; i++) { const t = i / 9, a = t * 1.75, x = s * (1.95 * Math.cos(a * 0.92) * k + 0.05), y = -0.3 + 3.15 * Math.sin(Math.min(1.5708, a)) , q = [x * (1 - t * t * 0.15), y, z]; if (p) P.beam(p, q, 0.2 * (1 - t * 0.6), mul(C.bone, 0.88 + 0.12 * (i % 2)), 0.13); p = q; } return p; };
    for (const z of [-1.25, -0.1, 1.05]) for (const s of [-1, 1]) rib(z, s);
    const arc = (s, t) => { const a = t * 1.75; return [s * (1.95 * Math.cos(a * 0.92) + 0.05) * (1 - t * t * 0.15) , -0.3 + 3.15 * Math.sin(Math.min(1.5708, a)) + 0.07]; };
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) for (const [z0, z1] of [[-1.3, -0.1], [-0.1, 1.15]]) { const [x0, y0] = arc(s, 0.42 + i * 0.116), [x1, y1] = arc(s, 0.42 + (i + 1) * 0.116), zm = (z0 + z1) / 2, k = mul(C.sail, 0.9 + 0.12 * hash(i, s + 2, z0)), sag = 0.07;
      for (const [za, zb, ya, yb] of [[z0, zm, 0, -sag], [zm, z1, -sag, 0]]) { const A = [x0, y0 + ya, za], B = [x0, y0 + yb, zb], CC = [x1, y1 + yb, zb], D = [x1, y1 + ya, za]; if (s > 0) { P.quad(A, D, CC, B, k); P.quad(B, CC, D, A, mul(k, 0.7)); } else { P.quad(B, CC, D, A, k); P.quad(A, D, CC, B, mul(k, 0.7)); } } }
    for (let i = 0; i < 7; i++) P.box(0, 0.1 + i * 0.12, 0.6, 2.9 - 0.12 * hash(i), 0.105, 0.36 + 0.05 * hash(i, 2), mul(PAL.woodL, 0.75 + 0.4 * hash(i, 6)));   // the counter is his own stack of planks
    P.box(0, 0.93, 0.6, 3.0, 0.06, 0.62, PAL.woodL); P.lathe(-1.0, 0.96, 0.6, [[0.3, 0], [0.36, 0.09], [0.28, 0.2], [0, 0.22]], 8, C.fleece, { sz: 0.7 });
    for (let i = 0; i < 3; i++) P.box(0.95 + i * 0.03, 0.985 + i * 0.045, 0.6, 0.62, 0.035, 0.42, i === 2 ? C.copperL : C.copper, { ry: 0.12 * i }); for (let i = 0; i < 5; i++) P.cyl(-0.2 + i * 0.13, 0.96, 0.62 + 0.05 * (i % 2), 0.025, 0.16, PAL.brass, 5);
    const px = 2.3, py = gl(px, -0.2); for (let r = 0; r < 4; r++) for (let i = 0; i < 3; i++) P.box(px + (i - 1) * 0.25, py + 0.12 + r * 0.13, -0.2, 0.22, 0.09, 2.3 - 0.2 * hash(r, i), mul(PAL.woodL, 0.7 + 0.45 * hash(r, i, 4)));
    P.push(-1.15, 0, -0.85); prop.barrel(P, 3, 0.8); P.pop(); P.push(1.1, 0, -0.85); prop.crate(P, 0.85, 4); P.pop(); P.box(1.1, 0.66, -0.85, 0.7, 0.1, 0.5, C.fleece);
    P.box(-2.2, gl(-2.2, 0.3) + 0.2, 0.3, 0.6, 0.42, 0.5, mul(PAL.stone, 0.9)); P.box(-2.2, gl(-2.2, 0.3) + 0.5, 0.3, 0.28, 0.17, 0.2, PAL.iron); lamp(K, S, 0, 2.3, 1.05, 1.1);   // the anvil stone
  },
  // Gullhaven: a two-wheeled barrow under a striped cloth, cheap on purpose
  cliffs(K, S, H) {
    const { P } = K, cs = Math.cos(S.ry), sn = Math.sin(S.ry), y = H(S.x, S.z) - S.y; P.push(0, y, 0);
    P.box(0, 0.72, 0.25, 2.0, 0.1, 0.95, PAL.woodL); P.box(0, 0.86, 0.72, 2.0, 0.2, 0.05, PAL.wood); P.box(0, 0.86, -0.22, 2.0, 0.2, 0.05, PAL.wood); for (const s of [-1, 1]) P.box(s * 0.98, 0.86, 0.25, 0.05, 0.2, 0.95, PAL.wood);
    for (const s of [-1, 1]) { P.push(s * 1.1, 0.38, 0.25, 0, 0, Math.PI / 2); P.lathe(0, -0.035, 0, [[0.3, 0], [0.38, 0], [0.38, 0.07], [0.3, 0.07], [0.3, 0]], 10, PAL.woodD); P.pop(); for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; P.beam([s * 1.1, 0.38 - Math.sin(a) * 0.33, 0.25 - Math.cos(a) * 0.33], [s * 1.1, 0.38 + Math.sin(a) * 0.33, 0.25 + Math.cos(a) * 0.33], 0.05, PAL.wood); } P.beam([s * 0.7, 0.7, -0.2], [s * 0.6, 0.85, -1.05], 0.06, PAL.wood); P.beam([s * 0.9, 0.7, 0.65], [s * 0.9, 0, 0.7], 0.06, PAL.wood); }
    for (const x of [-0.92, 0.92]) for (const z of [-0.18, 0.68]) P.beam([x, 0.76, z], [x, z > 0 ? 1.95 : 2.2, z], 0.05, PAL.woodD);
    for (let i = 0; i < 6; i++) { const x0 = -1.14 + i * 0.38, x1 = x0 + 0.38, k = i % 2 ? C.cream : C.blue; P.quad([x0, 1.88, 0.98], [x1, 1.88, 0.98], [x1, 2.28, -0.42], [x0, 2.28, -0.42], k); P.quad([x1, 1.86, 0.98], [x0, 1.86, 0.98], [x0, 2.26, -0.42], [x1, 2.26, -0.42], mul(k, 0.62)); P.quad([x0, 1.7, 0.98], [x1, 1.7, 0.98], [x1, 1.88, 0.98], [x0, 1.88, 0.98], k); }
    for (const [x, c] of [[-0.6, C.sail], [-0.1, C.copperL], [0.55, C.coco]]) P.box(x, 0.95, 0.3, 0.36, 0.2, 0.5, c); P.pop();
  },
};
/** Draw a stall into a kit (makeKit): K.solid the stall, K.glow its lamps after dusk. Returns { boxes, posts } for walking. */
export function drawStall(K, id, S) {
  const { P, H } = K; K.lamps = []; P._sackTop = 1e9; P.tag = 0; P.at(S.x, S.y, S.z, S.ry); (DRAW[id] || DRAW.atoll)(K, S, H);
  for (const [x, y, z] of K.lamps) { lampHalo(K, x, y, z, 0.55, 0.8); } if (K.lamps.length) lampSpill(K, S.front.x, S.front.z, 2.8, 0.4);
  return stallColliders(id, S);
}
export function stallColliders(id, S) {
  const cs = Math.cos(S.ry), sn = Math.sin(S.ry), box = (lx, lz, hw, hd, top) => ({ x: S.x + lx * cs + lz * sn, z: S.z - lx * sn + lz * cs, hw, hd, rot: S.ry, top: S.y + top });
  if (id === 'cliffs') return [box(0, 0.25, 1.15, 0.55, 1.1)];
  const side = { atoll: [-2.25, 0.6, 0.5, 0.5], volcano: [2.15, 0.5, 0.33, 0.33], mangrove: [-2.05, 0.3, 0.42, 0.42], cays: [2.35, 0.2, 0.3, 0.85], whalebone: [2.3, -0.2, 0.4, 1.2] }[id];
  return [box(0, -0.3, 1.75, 1.22, 2.3), ...(side ? [box(...side, 1.2)] : [])];   // (the keeper's side is not walked: the counter, the posts and the goods are one solid piece)
}

// ═════════════════════════════ in the game ═════════════════════════════
export function createIslandStalls({ scene, world, state = null, player = null, camera = null, trade, outposts = null, town = null }) {
  const group = new THREE.Group(); group.name = 'island-stalls'; scene.add(group);   // (regiongate.js hides it away from the home sea)
  const T = STALLS_TUNE, stalls = [], done = new Set(), g = (x, z) => world.groundAt(x, z);
  const mat = makeToonMaterial({ vertexColors: true });
  const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  /** What a stall must stay off at counter c: its landing's building plots, the way up from the jetty, and whatever already stands there. */
  function keepOff(c) {
    const out = [], s = outposts && outposts.sites ? outposts.sites.find((q) => q.island === c.market) : null;
    if (s) {
      for (const [k, r] of [['hut', 4.4], ['stall', 2.2], ['store', 2.6], ['smoke', 2.6], ['beacon', 1.6]]) if (s[k]) out.push({ x: s[k].x, z: s[k].z, r });
      const to = s.door || s.hut, L = Math.hypot(to.x - s.x, to.z - s.z); for (let u = 0; u <= L; u += 0.8) out.push({ x: s.x + (to.x - s.x) * u / L, z: s.z + (to.z - s.z) * u / L, r: 1.5 });
      for (const p of s.keep || []) out.push(p);
    }
    for (const o of world.obstaclesNear ? world.obstaclesNear(c.x, c.z, T.search + 5) : []) out.push({ x: o.x, z: o.z, r: o.r + 0.3 });
    for (const b of world.boxesNear ? world.boxesNear(c.x, c.z, T.search + 5) : []) out.push({ x: b.x, z: b.z, r: Math.hypot(b.hw, b.hd) + 0.2 });
    return out;
  }
  /** A counter's stall is given its place (a ring of places a step: findStallSteps). */
  function* placeSteps(c, n) {
    done.add(c.market); let S;
    if (c.market === 'cliffs') { const [ax, az, bx, bz] = c.seg, L = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / L, dz = (bz - az) / L; S = { x: c.x, z: c.z, ry: Math.atan2(-dx, -dz), y: g(c.x, c.z), front: { x: c.x - dx * 1.6, z: c.z - dz * 1.6 } }; S.keeper = null; }
    else { const s = outposts && outposts.sites ? outposts.sites.find((q) => q.island === c.market) : null; const keep = keepOff(c); yield; S = yield* findStallSteps(g, { x: c.x, z: c.z, faceX: s ? s.x : c.x, faceZ: s ? s.z : c.z + 5 }, keep); }
    if (!S) { console.info(`stalls: no level place for the counter at ${c.market}`); return null; }
    const q = { id: c.market, n, c, S, home: { x: c.x, z: c.z }, boxes: stallColliders(c.market, S), mesh: null, lamps: null, rig: null, job: null, anim: null, st: { mode: 'walk', speed: 0, grounded: true, vy: 0, yawRate: 0 }, yaw: S.ry };
    stalls.push(q); if (c.market !== 'cliffs' && trade.moveCounter) trade.moveCounter(c.market, S.front.x, S.front.z);   // E answers in front of the stall
    return q;
  }
  const place = (c) => { const s = placeSteps(c, trade.counters.indexOf(c)); let r; do r = s.next(); while (!r.done); return r.value; };
  function build(q) {
    const K = makeKit(g); drawStall(K, q.id, q.S);
    const mk = (L, col, m, name) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(L.pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals(); geo.computeBoundingSphere(); const me = new THREE.Mesh(geo, m); me.name = name; me.matrixAutoUpdate = false; me.updateMatrix(); group.add(me); return me; };
    q.cover = coverOf(K.solid.pos, q.S.y, K.lampAt); if (q.cover) COVERS.add(q.cover);
    q.mesh = mk(K.solid, K.solid.col, mat, 'tw-stall-' + q.id); q.mesh.castShadow = q.mesh.receiveShadow = true;
    if (K.glow.pos.length) { q.lamps = mk(K.glow, K.glow.lit, lampMat, 'tw-stall-lamps-' + q.id); q.lamps.renderOrder = 2; q.lamps.visible = false; }
  }
  let rigMod = null, rigAsk = false;
  function keeper(q, ms = 1) {
    if (!rigMod) { if (!rigAsk) { rigAsk = true; import('./character.js').then((m) => { rigMod = m; }).catch(() => {}); } return; }
    const L = STALL_LOOKS[q.id]; if (!L || !L.look || !q.S.keeper) return;
    if (!q.job) { q.job = rigMod.buildCharacterSteps({ ...L.look, kit: false }); }
    if (!q.job.step(ms)) return;   // (in slices: update() comes back every frame while one is being made)
    const rig = q.job.finish(); q.job = null; rig.root.traverse((o) => { if (o.isMesh) o.castShadow = false; }); rig.root.name = 'stall-keeper-' + q.id;
    q.rig = rig; q.anim = rigMod.createAnimator(rig); group.add(rig.root);
    q.fa = folkActs(scene).add(rig, q.anim, { look: L.look, kind: 'keeper', id: 'stall-' + q.id, seed: q.n, kit: false, S: q.st }); q.t = q.id.length * 5; q.greet = -1; q.away = true;
  }
  /** The island's trees and rocks load after the place is chosen: a stall found to stand in one of them moves once they are known. */
  function* recheckSteps(q) {
    if (q.id === 'cliffs' || (q.moves | 0) >= 3) return; const cs = Math.cos(q.S.ry), sn = Math.sin(q.S.ry), own = new Set(q.boxes);
    const hit = (o, rr) => { const dx = o.x - q.S.x, dz = o.z - q.S.z; return Math.abs(dx * cs - dz * sn) < T.half[0] + rr && dx * sn + dz * cs > -T.half[1] - rr && dx * sn + dz * cs < T.front + rr; };
    const bad = (world.obstaclesNear ? world.obstaclesNear(q.S.x, q.S.z, 4) : []).some((o) => hit(o, o.r)) || (world.boxesNear ? world.boxesNear(q.S.x, q.S.z, 4) : []).some((b) => !own.has(b) && hit(b, Math.min(b.hw, b.hd)));
    if (!bad) return; q.moves = (q.moves | 0) + 1; const old = q.boxes; q.boxes = []; const keep = keepOff({ ...q.c, x: q.home.x, z: q.home.z }); q.boxes = old; yield;   // (solid where it stands until the new place is found)
    const s = outposts && outposts.sites ? outposts.sites.find((p) => p.island === q.id) : null, S = yield* findStallSteps(g, { x: q.home.x, z: q.home.z, faceX: s ? s.x : q.home.x, faceZ: s ? s.z : q.home.z + 5 }, keep);
    if (!S) return;
    q.S = S; q.yaw = S.ry; q.boxes = stallColliders(q.id, S); if (trade.moveCounter) trade.moveCounter(q.id, S.front.x, S.front.z);
    if (q.cover) { COVERS.delete(q.cover); q.cover = null; }
    for (const k of ['mesh', 'lamps']) if (q[k]) { group.remove(q[k]); q[k].geometry.dispose(); q[k] = null; }
  }
  // the stalls are solid (chained like the outposts' buildings)
  const near = (q, x, z, r) => Math.abs(x - q.S.x) < 4 + r && Math.abs(z - q.S.z) < 4 + r;
  if (world.boxesNear) { const o = world.boxesNear.bind(world); world.boxesNear = (x, z, r) => { const out = o(x, z, r); for (const q of stalls) if (near(q, x, z, r)) for (const b of q.boxes) if (Math.hypot(b.x - x, b.z - z) < r + Math.hypot(b.hw, b.hd)) out.push(b); return out; }; }
  let tick = 0, seek = null, seekD = 0;
  function update(dt = 0, t = 0, focus = null) {
    const p = focus || (camera && camera.position) || (player && player.position); if (!p) return;
    if (!seek && trade.counters.length > done.size) {   // the nearest counter without a place first, one at a time
      let near = null; for (const c of trade.counters) if (!done.has(c.market)) { if (!c.it) { done.add(c.market); continue; } const d = Math.hypot(p.x - c.x, p.z - c.z); if (!near || d < seekD) { near = c; seekD = d; } }
      if (near) seek = placeSteps(near, trade.counters.indexOf(near));
    }
    if (seek) frameBudget.run('stalls', 1, (ms) => { const t0 = performance.now(); let r; do r = seek.next(); while (!r.done && performance.now() - t0 < ms); if (r.done) seek = null; }, { d: seekD });
    const k = Math.round(clamp((SHARED.night.value - 0.15) / 0.5, 0, 1) * 20) / 20; if (lampMat.opacity !== k) lampMat.opacity = k;
    if ((tick -= dt) <= 0) { tick = 0.4;
      for (const q of stalls) { q.d = Math.hypot(p.x - q.S.x, p.z - q.S.z); if (q.d < T.drawR && !seek) { const s = recheckSteps(q); if (!s.next().done) { seek = s; seekD = q.d; } } if (!q.mesh && q.d < T.drawR + 60) frameBudget.run('stalls', 1, () => build(q), { d: Math.max(0, q.d - 80) }); if (q.mesh) { const c = camera && camera.position; q.mesh.visible = q.id === 'cliffs' && c ? Math.hypot(c.x - q.S.x, c.z - q.S.z) < T.barrowR : q.d < T.drawR;   // (the barrow by how far it is from the eye: at the helm that is well astern)
        q.mesh.castShadow = q.d < T.shadowR; } if (!q.rig && !q.job && q.d < T.keeperR + 40) frameBudget.run('stalls', 1, () => keeper(q), { d: q.d }); } }
    for (const q of stalls) {
      if (q.lamps) q.lamps.visible = k > 0 && q.d < T.drawR;
      if (!q.rig) { if (q.job) frameBudget.run('stalls', 1, (ms) => keeper(q, ms), { d: q.d }); continue; } const on = q.d < T.keeperR; if (q.rig.root.visible !== on) { q.rig.root.visible = on; if (!on) folkActs(scene).keeper(q.fa, null, 0, dt, t, 0, q.S.y, false); } if (!on) continue;
      const kp = q.S.keeper, pp = player && player.position, dx = pp ? pp.x - kp.x : 0, dz = pp ? pp.z - kp.z : 0, dd = Math.hypot(dx, dz);   // turns to whoever comes to the counter
      let want = q.S.ry; if (pp && dd < 7) { let a = Math.atan2(dx, dz) - q.S.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); want = q.S.ry + clamp(a, -0.7, 0.7); }
      q.yaw += (want - q.yaw) * Math.min(1, dt * 3); q.rig.root.position.set(kp.x, q.S.y, kp.z); q.rig.root.rotation.y = q.yaw; if (q.d < T.poseR || !q.posed) { q.anim.update(dt, t, q.st); q.posed = true; }
      // the keeper's own work, a hand up when you come along, and an eye on you while you are there
      q.t += dt; if (q.greet >= 0) q.greet += dt; if (pp && dd < 7.5 && q.away) { q.away = false; q.greet = 0; } else if (dd > 14) { q.away = true; q.greet = -1; }
      let lk = 0; if (pp && dd < 11) { lk = Math.atan2(dx, dz) - q.yaw; lk = Math.atan2(Math.sin(lk), Math.cos(lk)); lk = Math.abs(lk) > 1.9 || dd > 7.5 && (q.t % 9) > 4 ? 0 : clamp(lk, -1, 1); }
      folkActs(scene).keeper(q.fa, keeperAct(q.id, q.t, dd, q.greet), lk, dt, t, q.d, q.S.y);
    }
  }
  return { update, stalls, place, keepOff, group };
}

// Tidewright boarding ladders: how a swimmer (or someone on a dock) gets aboard each boat without passing through her hull.
//
//   const plan = planBoarding({ root, G, tierId, deck, up })   the boat's boarding plan, worked out from her built model
//   fitBoarding(boat, model, { G, tierId, deck, up })            plan + the ladders drawn on boat.group; sets boat.boarding
//   ensureBoarding(boat)                                         the sloop's plan when nothing set one (player.js, at start)
//   setSloopDeck(deck)                                           crew.js hands over the sloop's deck (so this file needs no crew.js)
//   boardRoute(plan, from, inWater, target)                      the path of a climb aboard, in boat space (player.js)
//   descendRoute(plan, from, P)                                  the path down a ladder into the water (player.js)
//   jumpRoute(plan, from, side)                                  over the rail into the water, or null when the plain jump clears her
//
// Boat space: +x port, +z bow, y up, y 0 about the waterline (as ship.js builds her and boat.group carries her). A route is a
// list of points { x, y, z, w, u, arc }: w = the point is in the water (player.js puts it at the swimmer's height there), u = where
// the move's clip stands at that point (0..1, the same breakpoints for every boat, so a friend's copy of the move poses alike),
// arc = how high the segment into it lifts in the middle. Everything is in boat space, so the path rides her heave, heel and pitch.
//
// What each boat gets (docs/BOATS.md, "Boarding"): a boat whose rail stands more than ROLL_MAX above the water gets a ladder.
//   transom   a stainless swim ladder on the transom: two tube rails, round rungs, hooks over her stern and a grab handle each
//             side, to port of her name (the yachts; the catamaran's on her port hull's stern; the sloop's where her old wooden one
//             hung, player.js 'tw-ladder', now hidden). With a dive platform fitted it stands on the platform.
//   side      a rope ladder with wooden rungs hooked over her rail, each side, abaft the houses (the working boats).
//   pilot     a pilot ladder over each side from her bulwark's top, two hand-hold stanchions there to step on between, and a
//             short ladder down inside her bulwark (the brigantine; the barque has one, BOARD.AT).
//   roll      no ladder: a swimmer rolls in over the gunwale amidships (the small open boats).
// The ladders are a mesh per material (wood, rope, steel), toon materials sharing the player's program (no new shader).
import * as THREE from 'three';
import { stowRest, ladderRig } from './stow.js';
import { makeToonMaterial } from './shared.js';
import { deckAt, partBoxesSteps } from './partboxes.js';
import { FLEET } from './fleet.js';   // the catamaran's hulls (FLEET.cat.off)

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;

export const BOARD = {
  ROLL_MAX: 0.6,        // m: a rail this high over the water is climbed over from the water; higher needs a ladder
  KIND: { sloop: 'transom', cutter: 'transom', schooner: 'transom', classic: 'transom', yacht: 'transom', ketch: 'transom', catamaran: 'transom',
    smack: 'side', lugger: 'side', junk: 'side', brig: 'pilot', barque: 'pilot', dinghy: 'roll', skiff: 'roll', outrigger: 'roll', fjordboat: 'roll' },
  ROLL_SIDES: { outrigger: [-1] },   // the reef outrigger's float is to port: she is boarded from starboard
  // ── the barque (boat 14): her one pilot ladder, to port about her ship's boat (barque.js shipsBoat z 23.9), where she is
  //    boarded and left. (Kept to this block: barque.js is hers.)
  AT: { barque: { sides: [1], z: 23.9 } },
  // ──
  QUAY_UP: 0.95, QUAY_ALONG: 7, QUAY_FAR: 6.5,   // m: (further from the helm than QUAY_FAR he comes aboard on deck there) from a quay he steps over a rail this much higher than the quay, looking this far along her side for a clear place
  LONG_WALK: 8,         // m: from a ladder's head further than this from the helm, you come aboard on deck there (player.js)
  FOOT: -0.62,          // m: the lowest rung reaches this far under the water
  RUNG: 0.3,            // m: rung spacing (a person's step up a ladder)
  WIDTH: 0.42,          // m: between a ladder's rails or ropes
  FOFF: 0.13,           // m: a climber's feet (the root, at the ankles) stand this far out from the rungs, the balls of the feet on them
  OFF: 0.27,            // m: a swimmer rolling in over a small boat's gunwale starts this far out from her side
  STAND: 0.6,           // m: a swimmer waits this far out from the hull before the climb
  REACH: 9,             // m: the furthest a swimmer is taken along her side to a ladder (further: swim nearer, no prompt)
  WOOD: '#9a6a43', ROPE: '#c9b48a', STEEL: '#c6cdd2',   // teak and manila for the working boats' ladders, stainless for the swim ladders
  U: { swim: 0.2, top: 0.8, over: 0.92 },   // the clip's breakpoints: in the water, up the ladder, over the rail, onto the deck
};
const NEVER = () => false, drain = (g) => { let q; do q = g.next(); while (!q.done); return q.value; };   // (the plan a little at a time: see planBoardingSteps)
const DZ = 0.2;   // profile station spacing, m

// ─────────────────────────── the hull, read from the built model ───────────────────────────
const SKIP = /sail|character|captain|(?<!outrig)boom|gaff|^yards?$|^mast|^shrouds|^stays|backstay|bobstay|whiskers|^sprit|telltale|glass/;
const HULLISH = (n) => n === 'hull' || n === 'cap' || n === 'bulwark' || n.startsWith('hulls') || n === 'junkquarter';
const _pv = new THREE.Vector3();
function placed(P, i, e, M, W) { for (; i < e; i++) { _pv.fromBufferAttribute(P, i).applyMatrix4(M); W[i * 3] = _pv.x; W[i * 3 + 1] = _pv.y; W[i * 3 + 2] = _pv.z; } }
/** Every vertex of the hull and her fittings in boat space, split into the hull itself (hull, cap, bulwark) and the rest,
 *  and every triangle (for the collider). */
export const scanModel = (root, skipObjs = [], lodObjs = []) => drain(scanSteps(root, skipObjs, lodObjs));
function* scanSteps(root, skipObjs, lodObjs, due = NEVER) {   // lodObjs: hidden only while she is far (ocean.js), so scanned anyway
  root.updateMatrixWorld(true); if (root.userData.stow) stowRest(root.userData.stow);   // (measured with her ladder down and her fenders out, as built)
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const hull = [], rest = [], restName = [], names = [], tris = [], triPart = [];
  const skip = new Set(skipObjs.filter(Boolean)), lod = new Set(lodObjs.filter(Boolean));
  const nameIx = (n) => { let k = names.indexOf(n); if (k < 0) { k = names.length; names.push(n); } return k; };
  const list = [], visit = (o) => {
    if (skip.has(o) || (!o.visible && !lod.has(o)) || o.name === 'tw-ladder' || o.name === 'tw-boardladders') return;
    if (o.isMesh && o.geometry && o.geometry.attributes.position && !SKIP.test(o.name || '')) list.push([o, new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)]);   // (where each is, now: the boat moves on while this waits)
    for (const c of o.children) visit(c);
  };
  for (const c of root.children) visit(c);
  const some = (o, W, P, I, i, e, ni, hullish) => {   // triangles i .. e of one part
    for (; i < e; i += 3) {
      for (let k = 0; k < 3; k++) {
        const vi = I ? I.getX(i + k) : i + k, x = W[vi * 3], y = W[vi * 3 + 1], z = W[vi * 3 + 2];
        tris.push(x, y, z);
        if (hullish) hull.push(x, y, z); else { rest.push(x, y, z); restName.push(ni); }
      }
      triPart.push(ni);
    }
  };
  for (const [o, M] of list) {
    if (due()) yield;
    const P = o.geometry.attributes.position, I = o.geometry.index, ps = o.userData.parts || [], cnt = I ? I.count : P.count, W = new Float32Array(P.count * 3);
    for (let a = 0; a < P.count; a += 4000) { placed(P, a, Math.min(P.count, a + 4000), M, W); if (due()) yield; }
    // run by run: a part's triangles are those that start at or after its first vertex, up to the next part's
    let pi = -1, name = o.name || 'untagged', i = 0;
    while (i + 2 < cnt) {
      while (pi + 1 < ps.length && ps[pi + 1][1] <= i) { pi++; name = ps[pi][0]; }
      let e = pi + 1 < ps.length ? Math.min(cnt, ps[pi + 1][1]) : cnt; e = i + Math.ceil((e - i) / 3) * 3; if (e > cnt) e -= 3;
      if (e <= i) break;
      if (!SKIP.test(name)) { const ni = nameIx(name), hullish = HULLISH(name); for (let a = i; a < e; a += 3000) { some(o, W, P, I, a, Math.min(e, a + 3000), ni, hullish); if (due()) yield; } }
      i = e;
    }
  }
  if (due()) yield;
  const S = { hull: new Float32Array(hull), rest: null, restName: null, names, tris: null, triPart: null };
  if (due()) yield; S.rest = new Float32Array(rest); if (due()) yield; S.restName = Uint16Array.from(restName);
  if (due()) yield; S.tris = new Float32Array(tris); if (due()) yield; S.triPart = Uint16Array.from(triPart); if (due()) yield;
  return S;
}

// ─────────────────────────── the collider: segments and plumb lines against her triangles ───────────────────────────
// A grid over boat-space x and z (cells of CELL m), each cell listing the triangles over it.
const CELL = 0.25;
function hitParam(px, py, pz, dx, dy, dz, T, o) {   // Möller–Trumbore: where along p + s d (s in 0..1) it meets triangle o, or -1
  const e1x = T[o + 3] - T[o], e1y = T[o + 4] - T[o + 1], e1z = T[o + 5] - T[o + 2], e2x = T[o + 6] - T[o], e2y = T[o + 7] - T[o + 1], e2z = T[o + 8] - T[o + 2];
  const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, a = e1x * hx + e1y * hy + e1z * hz;
  if (Math.abs(a) < 1e-12) return -1;
  const f = 1 / a, sx = px - T[o], sy = py - T[o + 1], sz = pz - T[o + 2], u = f * (sx * hx + sy * hy + sz * hz);
  if (u < 0 || u > 1) return -1;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, w = f * (dx * qx + dy * qy + dz * qz);
  if (w < 0 || u + w > 1) return -1;
  const s = f * (e2x * qx + e2y * qy + e2z * qz);
  return s >= 0 && s <= 1 ? s : -1;
}
// The grid's loops over triangles t0 .. t1 (makeColliderSteps): the cells each lies over (R) with the lowest and highest of them (L); how many lie over each cell; which.
function cellsOf(T, R, L, t0, t1) {
  let i0 = L[0], i1 = L[1], k0 = L[2], k1 = L[3];
  for (let t = t0, o = t0 * 9, q = t0 * 4; t < t1; t++, o += 9, q += 4) {
    const a = R[q] = Math.floor(Math.min(T[o], T[o + 3], T[o + 6]) / CELL), b = R[q + 1] = Math.floor(Math.max(T[o], T[o + 3], T[o + 6]) / CELL);
    const c = R[q + 2] = Math.floor(Math.min(T[o + 2], T[o + 5], T[o + 8]) / CELL), d = R[q + 3] = Math.floor(Math.max(T[o + 2], T[o + 5], T[o + 8]) / CELL);
    if (a < i0) i0 = a; if (b > i1) i1 = b; if (c < k0) k0 = c; if (d > k1) k1 = d;
  }
  L[0] = i0; L[1] = i1; L[2] = k0; L[3] = k1;
}
function countCells(R, from, i0, k0, nk, t0, t1) { for (let q = t0 * 4; q < t1 * 4; q += 4) for (let i = R[q]; i <= R[q + 1]; i++) for (let k = R[q + 2]; k <= R[q + 3]; k++) from[(i - i0) * nk + k - k0 + 1]++; }
function listCells(R, list, at, i0, k0, nk, t0, t1) { for (let t = t0, q = t0 * 4; t < t1; t++, q += 4) for (let i = R[q]; i <= R[q + 1]; i++) for (let k = R[q + 2]; k <= R[q + 3]; k++) list[at[(i - i0) * nk + k - k0]++] = t; }
function highLow(T, Y, t0, t1) { for (let t = t0, o = t0 * 9; t < t1; t++, o += 9) { Y[t * 2] = Math.min(T[o + 1], T[o + 4], T[o + 7]) - 1e-5; Y[t * 2 + 1] = Math.max(T[o + 1], T[o + 4], T[o + 7]) + 1e-5; } }
export const makeCollider = (S) => drain(makeColliderSteps(S));
function* makeColliderSteps(S, due = NEVER) {
  // the grid as two flat arrays (from[c] .. from[c + 1] in list are cell c's triangles): built once per refit, asked thousands of times
  const T = S.tris, n = T.length / 9, R = new Int32Array(n * 4), L = new Float64Array([Infinity, -Infinity, Infinity, -Infinity]), M = 6000;
  for (let t = 0; t < n; t += M) { cellsOf(T, R, L, t, Math.min(n, t + M)); if (due()) yield; }
  const i0 = L[0], k0 = L[2], ni = n ? L[1] - i0 + 1 : 0, nk = n ? L[3] - k0 + 1 : 0, from = new Uint32Array(ni * nk + 1);
  for (let t = 0; t < n; t += M) { countCells(R, from, i0, k0, nk, t, Math.min(n, t + M)); if (due()) yield; }
  for (let c = 0; c < ni * nk; c++) from[c + 1] += from[c];
  const list = new Uint32Array(from[ni * nk]), at = from.slice(); if (due()) yield;
  for (let t = 0; t < n; t += M) { listCells(R, list, at, i0, k0, nk, t, Math.min(n, t + M)); if (due()) yield; }
  const Y = new Float32Array(n * 2); for (let t = 0; t < n; t += M) { highLow(T, Y, t, Math.min(n, t + M)); if (due()) yield; }   // (each one's lowest and highest)
  const seen = new Uint32Array(n); let stamp = 0;
  /** The first triangle the segment a -> b passes through: { s (0..1 along it), part } or null. */
  function seg(a, b) {
    stamp++; let best = 2, bt = -1; const ya = Math.min(a[1], b[1]), yb = Math.max(a[1], b[1]);
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], plumb = dx === 0 && dz === 0, w = plumb ? 0 : 1, m = plumb ? 0 : Math.max(1, Math.ceil(Math.hypot(dx, dz) / (CELL * 0.5)));   // (a plumb line meets only what stands in its own cell)
    for (let j = 0; j <= m; j++) {
      const ci = Math.floor((a[0] + (m && dx * j / m)) / CELL), ck = Math.floor((a[2] + (m && dz * j / m)) / CELL);
      for (let di = -w; di <= w; di++) for (let dk = -w; dk <= w; dk++) {
        const gi = ci + di - i0, gk = ck + dk - k0; if (gi < 0 || gk < 0 || gi >= ni || gk >= nk) continue;
        const c = gi * nk + gk;
        for (let q = from[c]; q < from[c + 1]; q++) {
          const t = list[q]; if (seen[t] === stamp) continue; seen[t] = stamp; if (Y[t * 2] > yb || Y[t * 2 + 1] < ya) continue;
          const s = hitParam(a[0], a[1], a[2], dx, dy, dz, T, t * 9); if (s >= 0 && s < best) { best = s; bt = t; }
        }
      }
    }
    return bt < 0 ? null : { s: best, part: S.names[S.triPart[bt]] };
  }
  /** The highest surface over (x, z) between yHi and yLo (the first thing a plumb line from yHi meets), or -Infinity. */
  function topAt(x, z, yHi, yLo) { const h = seg([x, yHi, z], [x, yLo, z]); return h ? yHi - h.s * (yHi - yLo) : -Infinity; }
  function topNear(x, z, r, yHi, yLo) { let y = topAt(x, z, yHi, yLo); for (const [ox, oz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) y = Math.max(y, topAt(x + ox, z + oz, yHi, yLo)); return y; }
  return { seg, topAt, topNear };
}

// Per station (every DZ along her length): hb = the hull's half breadth above y -0.7, top = the rail's top, side = how far
// anything at all stands out of her side up to the rail (fenders, channels, a ship's boat), low = how far anything stands
// out at a swimmer's height (her hull, a float, a lowered platform).
function* profile(S, due) {
  let z0 = Infinity, z1 = -Infinity;
  for (let i = 2; i < S.hull.length; i += 3) { z0 = Math.min(z0, S.hull[i]); z1 = Math.max(z1, S.hull[i]); }
  z0 -= DZ; z1 += DZ; if (due()) yield;
  const n = Math.ceil((z1 - z0) / DZ) + 1, hb = new Float32Array(n), top = new Float32Array(n).fill(-9), side = new Float32Array(n), low = new Float32Array(n);
  const bin = (z) => clamp(Math.floor((z - z0) / DZ), 0, n - 1);
  for (let i = 0; i < S.hull.length; i += 3) { const x = Math.abs(S.hull[i]), y = S.hull[i + 1], k = bin(S.hull[i + 2]); if (y > -0.7 && x > hb[k]) hb[k] = x; if (y > -0.9 && y < 0.8 && x > low[k]) low[k] = x; }
  for (let i = 0; i < S.hull.length; i += 3) { const x = Math.abs(S.hull[i]), y = S.hull[i + 1], k = bin(S.hull[i + 2]); if (x > hb[k] - 0.4 && y > top[k]) top[k] = y; }
  if (due()) yield;
  // the hull is lofted through a few stations: fill the stations between them by straight lines
  const fill = (arr, none) => { let last = -1; for (let k = 0; k < n; k++) { if (arr[k] === none) continue;
    if (last >= 0) for (let j = last + 1; j < k; j++) arr[j] = lerp(arr[last], arr[k], (j - last) / (k - last));
    else for (let j = 0; j < k; j++) arr[j] = arr[k];
    last = k; } if (last >= 0) for (let j = last + 1; j < n; j++) arr[j] = arr[last]; };
  fill(hb, 0); fill(top, -9);
  { const t0 = top.slice(), hb0 = hb.slice(); for (let k = 0; k < n; k++) for (let j = Math.max(0, k - 3); j <= Math.min(n - 1, k + 3); j++) { top[k] = Math.max(top[k], t0[j]); hb[k] = Math.max(hb[k], hb0[j] - 0.02 * Math.abs(j - k)); } }   // (the rail's top and her breadth are read over 0.6 m: the loft's stations are further apart than a bin)
  for (let k = 0; k < n; k++) { side[k] = hb[k]; low[k] = Math.max(low[k], Math.min(hb[k], low[k] || hb[k])); }
  if (due()) yield;
  for (let i = 0, j = 0; i < S.rest.length; i += 3, j++) {
    const x = Math.abs(S.rest[i]), y = S.rest[i + 1], k = bin(S.rest[i + 2]);
    if (y > -0.8 && y < top[k] + 0.35 && x > side[k]) side[k] = x;
    if (y > -0.9 && y < 0.8 && x > low[k]) low[k] = x;
  }
  const stickOut = (za, zb) => { let m = 0; for (let k = bin(za); k <= bin(zb); k++) m = Math.max(m, side[k] - hb[k], low[k] - hb[k]); return m; };   // how far anything stands out of her side between za and zb
  const at = (arr, z, r = 0) => { let mx = -9; for (let k = bin(z - r); k <= bin(z + r); k++) mx = Math.max(mx, arr[k]); return mx; };
  return { z0, z1, n, hb, top, side, low, at, stickOut, zAft: z0 + DZ, zFwd: z1 - DZ };
}

// The walkable deck (crew.js's record): height and half width at z, and whether a point is clear of her houses.
function deckFns(D) {
  const of = (z, arr) => { const Z = D.Z; if (z <= Z[0]) return arr[0]; for (let i = 1; i < Z.length; i++) if (z <= Z[i]) return lerp(arr[i - 1], arr[i], (z - Z[i - 1]) / (Z[i] - Z[i - 1])); return arr[arr.length - 1]; };
  const inBox = (x, z, pad = 0) => (D.boxes || []).some((B) => Math.abs(x) < B.x + pad && z > B.z0 - pad && z < B.z1 + pad);
  return { y: (z, x = 0) => deckAt(D, x, z), w: (z) => of(z, D.W), inBox, zmin: D.zmin, zmax: D.zmax, boxes: D.boxes || [] };
}
/** Does the straight walk (ax, az) -> (bx, bz) on deck cross one of her houses (crew.js walks round them the same way)? */
export function walkBlocked(plan, ax, az, bx, bz) {
  const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1));
  for (let i = 1; i < n; i++) { const f = i / n; if (plan.deck.inBox(lerp(ax, bx, f), lerp(az, bz, f), 0.05)) return true; }
  return false;
}

// Can a walker get from (x, z) on deck to the helm: straight, or out along her side to abeam of the helm and in (as boardRoute walks)?
function reachable(plan, side, x, z) {
  const helm = plan.helm; if (!walkBlocked(plan, x, z, helm.x, helm.z)) return true;
  const lx = Math.sign(x || side) * Math.max(0.3, plan.deck.w(helm.z) - 0.5);
  return !walkBlocked(plan, x, z, lx, helm.z) && !walkBlocked(plan, lx, helm.z, helm.x, helm.z);
}

// ─────────────────────────── the plan ───────────────────────────
/**
 * The boat's boarding plan. root: her built model (ship.js), G: RIG[tier], tierId: her id, deck: crew.js's deck record
 * ({ Z, Y, W, zmin, zmax, boxes }), up: her fitted parts (a dive platform changes the transom ladder), helm: { x, z, y }.
 */
export const planBoarding = (o) => drain(planBoardingSteps(o));
/** The same a little at a time (shipyard.js, while her next parts are built beside the boat): yields wherever due() says the time is up. */
export function* planBoardingSteps({ root, G, tierId, deck, up = {}, helm = { x: 0, z: -2.15, y: 0.8 }, skip = [], lod = [], due = NEVER }) {
  const S = yield* scanSteps(root, skip, lod, due), PR = yield* profile(S, due); if (due()) yield;
  const DK = deckFns(deck), col = yield* makeColliderSteps(S, due); if (due()) yield;
  let kind = BOARD.KIND[tierId] || null;
  // freeboard: the rail's lowest top over her middle half
  let fb = 9; for (let z = lerp(PR.zAft, PR.zFwd, 0.25); z <= lerp(PR.zAft, PR.zFwd, 0.75); z += DZ) fb = Math.min(fb, PR.at(PR.top, z));
  if (!kind) kind = fb > BOARD.ROLL_MAX ? 'side' : 'roll';
  // Keep space for the first step inboard of a pilot ladder, including fitted gear.
  if (kind === 'pilot') {
    const gear = (yield* partBoxesSteps(root, deck, undefined, due)).filter(b => b.part !== 'helmwheel');
    DK.gear = (x, z, pad = 0) => gear.some(b =>
      Math.abs(x - b.cx) < b.hx + pad && z > b.z0 - pad && z < b.z1 + pad);
  }
  const plan = { kind, tierId, freeboard: fb, points: [], prof: PR, deck: DK, helm, col, rollSides: BOARD.ROLL_SIDES[tierId] || [1, -1], rollZ: null, notes: [], swim: deck.swimOn ? deck.swim : null, zPlat: up.platform && deck && deck.swim ? deck.swim.z0 - 0.15 : Infinity };
  if (kind === 'roll') {   // amidships, where her gunwale is low and a swimmer can come over it onto a clear floor near the helm
    let run = [], bestRun = [];
    for (let z = Math.max(PR.zAft + 0.6, DK.zmin); z <= Math.min(PR.zFwd - 0.6, DK.zmax) + 1e-6; z += DZ) {
      if (due()) yield;
      const good = PR.at(PR.top, z, 0.2) < 0.95 && plan.rollSides.every((sd) => rollAt(plan, sd, z));
      if (good) run.push(z); else { if (run.length > bestRun.length) bestRun = run; run = []; }
    }
    if (run.length > bestRun.length) bestRun = run;
    if (!bestRun.length) plan.notes.push('no clear place to roll in');
    plan.rollZ = bestRun.length ? [bestRun[0], bestRun[bestRun.length - 1]] : [helm.z, helm.z];
    plan.rollCache = new Map();
    return plan;
  }
  if (kind === 'transom') plan.points.push(...yield* transomPoints(plan, S, G, tierId, up, due));
  else plan.points.push(...yield* sidePoints(plan, kind, due));
  if (G.landOnDeck) for (const point of plan.points) point.landOnDeck = true;
  return plan;
}

// From the top of a climb (feet at a, outside her) over everything to a clear place on her deck, the first of cands ([x, z])
// that works: up to a height over everything on the way, across, and down. { over: [up, across], head } or null.
const overTo = (...a) => drain(overToSteps(NEVER, ...a));
function* overToSteps(due, plan, a, cands, maxDrop = 1.9, goodH = -Infinity) {
  const C = plan.col, DK = plan.deck, memo = new Map(), yHi = a[1] + 3.5;
  const top = (x, z) => {   // the highest thing under the way across, near (x, z) (kept on a 4 cm grid: the candidates share most of their way)
    const ix = Math.round(x / 0.04), iz = Math.round(z / 0.04), k = ix * 100003 + iz; let y = memo.get(k);
    if (y === undefined) { y = C.topNear(ix * 0.04, iz * 0.04, 0.12, yHi, -1.5); memo.set(k, y); }
    return y;
  };
  const list = cands.map(([x, z]) => [x, z, Math.hypot(x - a[0], z - a[2])]).sort((p, q) => p[2] - q[2]);
  let best = null, bestScore = Infinity;
  for (const [x, z, d] of list) {
    if (due()) yield;
    if (2 * Math.max(a[1], goodH - 0.2) + d >= bestScore) break;   // (sorted by distance: nothing further on can be lower and nearer)
    if (DK.gear?.(x, z, 0.15) || DK.inBox(x, z, 0.1) || Math.abs(x) > DK.w(z) + 0.01) continue;
    const dy = DK.y(z, x);
    if (C.topNear(x, z, 0.1, dy + 1.9, dy + 0.12) > -Infinity) continue;   // room to stand: nothing over her deck there
    let H = a[1];
    const n = Math.max(2, Math.ceil(d / 0.08));
    for (let i = 0; i <= n && 2 * (H + 0.1) + d < bestScore; i++) H = Math.max(H, top(lerp(a[0], x, i / n), lerp(a[2], z, i / n)));
    H += 0.1;
    if (H - dy > maxDrop || 2 * H + d >= bestScore) continue;
    const fy = Math.max(dy, C.topNear(x, z, 0.06, dy + 0.4, dy - 0.3));   // (her deck as drawn there, if it stands above her deck record)
    const p1 = [a[0], H, a[2]], p2 = [x, H, z], f = [x, fy + 0.06, z], ch = (q) => [q[0], q[1] + 1.1, q[2]];
    if (C.seg(a, p1) || C.seg(p1, p2) || C.seg(p2, f) || C.seg(ch(a), ch(p1)) || C.seg(ch(p1), ch(p2))) continue;
    best = { over: [p1, p2], head: [x, fy, z] }; bestScore = 2 * H + d;   // the lowest way over, then the shortest
    if (H <= goodH) break;
  }
  return best;
}
// Places on deck inside her rail at z, from the rail inward (side +1 port, -1 starboard), then a little fore and aft.
function inboard(plan, side, z) {
  const DK = plan.deck, out = [];
  for (const dz of [0, -0.2, 0.2, -0.4, 0.4]) { const w = DK.w(z + dz), x0 = w < 0.5 ? w : w - 0.25, x1 = w < 0.5 ? 0 : Math.min(0.3, x0); for (let x = x0; x >= x1 - 1e-6; x -= w < 0.5 ? 0.05 : 0.1) out.push([side * x, z + dz]); }
  return out;
}

// A point of a plan: line = the feet's path up the ladder in boat space (bottom first), over = over the rail, head = on deck.
function point(id, kind, side, line, over, head, extra = {}) {
  const b = line[0], out = extra.out || [side, 0];
  return { id, kind, side, line, over, head, approach: [b[0] + out[0] * BOARD.STAND, b[1], b[2] + out[1] * BOARD.STAND], out, ...extra };
}

// The points of A (x, y, z in a row) within r of x = lx, without those whose name (N: one for each point) is set aside.
function nearX(A, lx, r, N, aside) { const out = []; for (let i = 0, j = 0; i < A.length; i += 3, j++) if (Math.abs(A[i] - lx) < r && !(N && aside[N[j]])) out.push(A[i], A[i + 1], A[i + 2]); return new Float32Array(out); }
function* transomPoints(plan, S, G, tierId, up, due) {
  const DK = plan.deck, helm = plan.helm, t = G.like ?? G.tier, plateR = t ? 0.44 * (G.plateK ?? 1 + 0.22 * t) : 0.28;
  const lx0 = G.cat ? FLEET.cat.off + 0.34 : tierId === 'sloop' ? 0.5 : plateR + 0.22;   // to port of the name (the catamaran: her port hull's stern, outboard of its rudder)
  const plat = (up.platform | 0) > 0;
  // the transom's face over the ladder's width at lx: the aftmost point of her hull, then of anything else there (a vane, a rail)
  // (only the points within its reach of the places tried below, picked out once: up to a hundred places are asked)
  const aside = S.names.map((nm) => plat && (nm === 'platform' || nm === 'ladder')), H = nearX(S.hull, lx0, 0.3 + 0.5, null, null); if (due()) yield; const R = nearX(S.rest, lx0, 0.3 + 0.5, S.restName, aside); if (due()) yield;
  const face = (lx) => {
    let zH = Infinity, topT = -9;
    for (let i = 0; i < H.length; i += 3) { const x = H[i], y = H[i + 1], z = H[i + 2]; if (Math.abs(x - lx) < 0.3 && y > -0.75) { if (z < zH) zH = z; } }
    for (let i = 0; i < H.length; i += 3) { const x = H[i], y = H[i + 1], z = H[i + 2]; if (Math.abs(x - lx) < 0.3 && z < zH + 0.45 && y > topT) topT = y; }
    let zF = zH;
    for (let i = 0; i < R.length; i += 3) { const x = R[i], y = R[i + 1], z = R[i + 2]; if (Math.abs(x - lx) < 0.3 && y > -0.75 && y < topT + 0.1 && z < zF) zF = z; }
    let zl = zF - 0.035, ytop = topT + 0.06;
    return { zH, zl, ytop };
  };
  // the hooks over her stern and the grab handles (buildLadders draws them) clear of what stands on her deck there (a bait box, a rail)
  const fits = (lx, zl, ytop, body = true) => [-BOARD.WIDTH / 2 - 0.03, -BOARD.WIDTH / 2, -BOARD.WIDTH / 2 + 0.03, BOARD.WIDTH / 2 - 0.03, BOARD.WIDTH / 2, BOARD.WIDTH / 2 + 0.03].every((sx) => { const x = lx + sx;
    return [-0.02, 0, 0.02].every((e) => { const z = zl + e;   // (and 2 cm either side: the tube's own thickness)
      const pts = [[x, ytop, z], [x, ytop + 0.06, z + 0.06], [x, ytop + 0.46, z + 0.1], [x, ytop + 0.46, z + 0.16], [x, ytop + 0.06, z + 0.2], [x, ytop - 0.02, z + 0.2]];
      return pts.every((q, k) => !k || !plan.col.seg(pts[k - 1], q)) && !plan.col.seg([x, ytop + 0.06, z + 0.06], [x, ytop + 0.06, z + 0.2]); }); })
    // and room for a climber's body at its head, leaning as she heels 15 degrees either way (a rod holder, a pushpit's corner)
    && (!body || [-0.35, 0, 0.35].every((dx) => !plan.col.seg([lx + dx, ytop + 0.15, zl - 0.12], [lx + dx, ytop + 1.4, zl - 0.12])));
  let lx = lx0, F = face(lx0), found = false;
  const DX = [0]; for (let k = 1; k <= 12; k++) DX.push(k * 0.04, -k * 0.04);   // (out from her name to either side, 4 cm at a time)
  const FINE = []; for (let k = 1; k <= 48; k++) if (k % 4) FINE.push(k * 0.01, -k * 0.01);   // (then 1 cm at a time: a gap between two rod holders is narrow)
  for (const [body, xs] of [[true, DX], [true, FINE], [false, DX]]) for (const dx of xs) { if (found) break; if (due()) yield; const f = face(lx0 + dx); if (fits(lx0 + dx, f.zl, f.ytop, body)) { lx = lx0 + dx; F = f; found = true; } }
  if (!found) plan.notes.push('her swim ladder touches something on her stern');
  const { zH, ytop } = F; let { zl } = F;
  // its rails and rungs clear of her stern below the hooks (a raked transom, a platform's brackets): moved aft until they are
  const yLow = plat ? 0.47 : BOARD.FOOT - 0.2, W2 = BOARD.WIDTH / 2, tubes = (z) => [[[lx - W2, yLow, z], [lx - W2, ytop - 0.03, z]], [[lx + W2, yLow, z], [lx + W2, ytop - 0.03, z]],
    ...[...Array(Math.max(0, Math.floor((ytop - yLow) / BOARD.RUNG)))].map((_, k) => [[lx - W2, ytop - (k + 1) * BOARD.RUNG, z], [lx + W2, ytop - (k + 1) * BOARD.RUNG, z]])];
  for (let k = 0; k < 8 && tubes(zl + 0.025).some(([a, b]) => plan.col.seg(a, b)); k++) zl -= 0.01;
  const rungs = []; for (let y = ytop - BOARD.RUNG; y > BOARD.FOOT - 0.06; y -= BOARD.RUNG) rungs.push([lx, y, zl]);
  rungs.reverse();
  const yFoot = rungs[0][1], line = rungs.map((r) => [lx, r[1] + 0.02, zl - BOARD.FOFF]);
  const cands = [];
  for (let z = G.landOnDeck ? Math.max(DK.zmin + 0.06, zH + 0.22) : zH + 0.22; z <= Math.max(zH + 0.6, helm.z + 0.5); z += 0.1) for (const dx of [0, 0.1, -0.2, 0.2, -0.4, -0.6, -0.8, -1.0, -1.2]) cands.push([clamp(lx + dx, -DK.w(z) + 0.12, DK.w(z) - 0.12), z]);   // (the catamaran: in from her hull's deck to the bridge deck)
  const o = yield* overToSteps(due, plan, line[line.length - 1], cands, 1.9, ytop + 0.2);
  if (!o) { plan.notes.push('no way in over her transom'); return []; }
  // The catamaran's hangs aft of her port rudder's swing: stand-off brackets carry it from her transom (mount: the transom's z and how far out it reaches)
  let mount = null; if (G.cat && zH - zl > 0.12) { const near = []; for (let i = 0; i < S.hull.length; i += 3) if (S.hull[i] > FLEET.cat.off - 0.1 && S.hull[i + 1] > ytop - 0.7 && S.hull[i + 1] < ytop + 0.02 && S.hull[i + 2] < zH + 0.6) near.push([S.hull[i], S.hull[i + 2]]);
    if (near.length) { const zt = Math.min(...near.map((q) => q[1])), xo = Math.max(...near.filter((q) => q[1] < zt + 0.15).map((q) => q[0])); mount = { z: zt + 0.03, x: xo - 0.06 }; } }
  // Any other boat's, where her stern falls away behind it (a counter's round quarter): two stand-offs a side from the rails in to her hull, so it never hangs in the air
  const stays = []; if (!G.cat) for (const y of [ytop - 0.1, ytop - 0.36]) for (const sx of [-W2, W2]) {
    const p = [lx + sx, y, zl]; let to = null; for (const [dx, dz] of [[0, 0.5], [-0.15, 0.6], [-0.35, 0.65], [-0.6, 0.7], [-0.9, 0.7]]) { const q = [p[0] + dx, y, zl + dz], h = plan.col.seg([p[0], y, zl + 0.03], q); if (h && [0, 0.05, -0.05].every((e) => [0, 0.05, -0.05].every((f) => { const g = plan.col.seg([p[0] + f, y + e, zl + 0.03], [q[0] + f, y + e, q[2]]); return !g || !/rod|vane|grill|platform|ladder|rail|cockpit/.test(g.part || ''); }))) { to = [p[0] + dx * h.s, y, zl + 0.03 + (dz - 0.03) * h.s]; break; } }
    const l = to ? Math.hypot(to[0] - p[0], to[2] - p[2]) : 0; if (l > 0.09 && l < 0.5) stays.push([p, to]);   // (a longer one has gone in under her deck, not to her outside)
  }
  const P = point('transom', 'transom', 1, line, o.over, o.head, { out: [0, -1], ladder: { mount, stays, x: lx, z: zl, top: ytop, foot: yFoot, rungs, across: [1, 0],
    grips: [[lx - W2, ytop + 0.4, zl + 0.08], [lx + W2, ytop + 0.4, zl + 0.08]] } });
  if (plat) {   // the dive platform's ladder takes a swimmer up to its boards (ship.js: at lx, 0.33 aft of the platform's middle)
    let zp = Infinity; for (let i = 0, j = 0; i < S.rest.length; i += 3, j++) if (S.names[S.restName[j]] === 'platform' && Math.abs(S.rest[i] - (G.cat ? lx : plateR + 0.22)) < 0.3) zp = Math.min(zp, S.rest[i + 2]);
    if (zp < Infinity) {   // up the platform's own ladder, across its boards, up this one from them (its foot clear of the platform ladder's hand-holds)
      const R = P.ladder.rungs.filter((r) => r[1] > 0.4 && !plan.col.seg([lx - W2 - 0.02, r[1] - 0.02, zl + 0.02], [lx + W2 + 0.02, r[1] - 0.02, zl + 0.02])); P.ladder.rungs = R; P.ladder.foot = R.length ? R[0][1] : 0.21; P.ladder.none = !R.length;   // (only rungs above the platform's boards; none: her stern is a step up from it)
      P.platform = { z: zp, y: 0.2 };
      const xp = plateR + 0.22;   // (the platform's own ladder: ship.js, at plateR + 0.22)
      // straight to the ladder's foot, or in along the platform first and then across, where her own ladder's hand-holds are in the way
      const p0 = [xp, 0.23, zp - BOARD.OFF + 0.02], pe = [xp, 0.23, zl - BOARD.FOFF], p1 = [lx, 0.23, zl - BOARD.FOFF], elbow = !!plan.col.seg(p0, p1) && !plan.col.seg(p0, pe) && !plan.col.seg(pe, p1);
      P.line = [[xp, BOARD.FOOT, zp - BOARD.OFF + 0.02], [xp, 0.21, zp - BOARD.OFF + 0.02], ...(elbow ? [[xp, 0.21, zl - BOARD.FOFF]] : []), [lx, 0.21, zl - BOARD.FOFF], ...R.map((r) => [lx, r[1] + 0.02, zl - BOARD.FOFF])];
      P.approach = [xp, BOARD.FOOT, zp - BOARD.OFF - BOARD.STAND];
    }
  }
  if (!(G.cat && plat && plan.swim)) return [P];
  // Her boarding platform is a way aboard of its own: up its ladder and onto its boards, from there she is walked up into (crew.js).
  const W = plan.swim, zl2 = W.z0 - 0.05, L2 = []; for (let y = BOARD.FOOT; y < W.y - 0.05; y += BOARD.RUNG) L2.push([W.ladder, y, zl2 - BOARD.FOFF]); L2.push([W.ladder, W.y - 0.04, zl2 - BOARD.FOFF]);
  return [P, point('swim', 'transom', 1, L2, [[W.ladder, W.y + 0.06, W.z0 + 0.08]], [W.ladder, W.y, W.z0 + 0.42], { out: [0, -1], landOnDeck: true, ladder: { none: true, x: W.ladder, z: zl2, top: W.y, foot: L2[0][1], rungs: [], across: [1, 0],
    grips: [[W.ladder - 0.17, W.y + 0.5, W.z0 + 0.1], [W.ladder + 0.17, W.y + 0.5, W.z0 + 0.1]] } })];
}

// How far out from her middle her side stands at (y, z) on a side: a level line in from outboard to her first surface.
export function sideAt(plan, side, y, z) {
  const h = plan.col.seg([side * 12, y, z], [0, y, z]);
  return h ? 12 * (1 - h.s) : 0;
}
// A ladder hung over her side at z from her rail (top) down into the water: its rungs RUNG apart, each as far out as her side
// at that height (so the ladder lies against her where she bulges out and hangs plumb where she falls in), and the feet's
// line up it. Rungs across her length (z) at the rung's x.
function hangOverSide(plan, side, z, top, xTop) {
  const rungs = [];
  for (let y = top - BOARD.RUNG; y > BOARD.FOOT - 0.06; y -= BOARD.RUNG) {
    const out = Math.max(xTop, ...[-0.22, 0, 0.22].map((dz) => sideAt(plan, side, y, z + dz) + 0.045));
    rungs.push([side * out, y, z]);
  }
  rungs.reverse();   // (bottom first)
  const line = rungs.map((r) => [r[0] + side * BOARD.FOFF, r[1] + 0.02, z]);
  return { rungs, line };
}
// Side ladders: one each side (or where the boat has her own place for it, BOARD.AT), at the aftmost station clear of anything
// on her side, with a clear way in over the rail to her deck, and from there a walk to the helm that keeps off her houses.
// kind 'side': a rope ladder with wooden rungs, hooked over her rail (the working boats). kind 'pilot': a pilot ladder from her
// bulwark's top, with a spreader every ninth step on a long one, two hand-hold stanchions on her rail to step on between and
// a short ladder down the inside of her bulwark to the deck (the brigantine and the barque).
function* sidePoints(plan, kind, due) {
  const PR = plan.prof, DK = plan.deck, pilot = kind === 'pilot', pts = [];
  const at = BOARD.AT[plan.tierId], z0 = Math.max(DK.zmin + 0.5, PR.zAft + 0.8);
  // the stations to try, in order: from her stern forward, or (a boat with her own place for it, BOARD.AT) out from that place
  const zs = []; if (at) for (let k = 0; k <= 40; k++) { zs.push(at.z + k * DZ); if (k) zs.push(at.z - k * DZ); } else { for (let z = z0; z < Math.min(DK.zmax - 1, PR.zAft + 0.8 + 16); z += DZ) zs.push(z); for (let z = z0 - DZ; z > DK.zmin + 0.25; z -= DZ) zs.push(z); }   // (last: right aft, when gear along her side fills the rest)
  for (const side of at ? at.sides : [1, -1]) {
    let made = null;
    for (const z of zs) {
      if (made) break;
      if (due()) yield;
      if (z < (at ? z0 : DK.zmin + 0.25) || z > DK.zmax - 1 || z > PR.zFwd - 1) continue;
      const za = z - 0.45, zb = z + 0.45;
      if (PR.stickOut(za, zb) > 0.06) continue;   // something on her side there (fenders, channels, davits, a crane)
      const hb = PR.at(PR.hb, z, 0.35), xTop = PR.at(PR.side, z, 0.45) + 0.04, top0 = PR.at(PR.top, z, 0.3);
      // her rail's top where the ropes cross it (the highest of it across the ladder's width)
      const top = Math.max(...[-0.25, 0, 0.25].map((dz) => plan.col.topNear(side * (xTop - 0.1), z + dz, 0.05, top0 + 0.4, top0 - 0.6)));
      if (!(top > top0 - 0.12)) continue;   // (her rail higher close by, a raised quarter or a bulwark's step: the ladder would hang beside it)
      if (due()) yield;
      const { rungs, line } = hangOverSide(plan, side, z, top, xTop); if (due()) yield;
      if (rungs.length < 2) continue;
      // the inside of her rail or bulwark just under its top (the hooks, the inner ladder): in from her deck's edge to the first surface
      const xi0 = Math.max(0, DK.w(z) - 0.3), hi = Math.min(...[-0.25, 0.25].map((dz) => { const h = plan.col.seg([side * xi0, top - 0.1, z + dz], [side * xTop, top - 0.1, z + dz]); return h ? lerp(xi0, xTop, h.s) : xTop - 0.08; }));
      const xIn = Math.max(xi0, hi - 0.02);
      // the ropes over her rail and their hooks (buildLadders) clear of what stands on it there (rod holders, pin rails, a stanchion)
      const zr = BOARD.WIDTH / 2 + 0.03, room = [-zr - 0.03, -zr + 0.03, zr - 0.03, zr + 0.03].every((dz) => !plan.col.seg([side * (xIn - 0.025), top + 0.05, z + dz], [side * (xTop + 0.02), top + 0.05, z + dz])
        && !plan.col.seg([side * (xIn - 0.025), top + 0.06, z + dz], [side * (xIn - 0.025), top - 0.06, z + dz]));
      if (!room) continue;
      if (pilot) {   // and its stanchions and the ladder down the inside of her bulwark (buildLadders) clear of her gear there (a galley stove's chimney, a pin rail)
        const W2 = BOARD.WIDTH / 2, dy = DK.y(z), xl = xIn - 0.05, segs = [];
        for (const dz of [-W2 - 0.025, -W2 + 0.025, W2 - 0.025, W2 + 0.025]) for (const dx of [-0.025, 0.025]) segs.push([[side * (xl - 0.14 + dx), dy + 0.05, z + dz], [side * (xl + dx), top - 0.06, z + dz]]);
        for (let y = dy + BOARD.RUNG; y < top - 0.12; y += BOARD.RUNG) { const xx = xl - 0.14 * (1 - (y - dy) / (top - 0.06 - dy)); segs.push([[side * xx, y, z - W2], [side * xx, y, z + W2]]); }
        for (const dz of [-0.38, 0.38]) for (const e of [-0.03, 0.03]) segs.push([[side * (xTop - 0.06 + e), top + 0.02, z + dz + e], [side * (xTop - 0.06 + e), top + 1.17, z + dz + e]], [[side * (xTop - 0.06), top + 1.15 + e, z + dz], [side * (xTop - 0.22), top + 1.15 + e, z + dz]]);
        if (segs.some(([a, b]) => plan.col.seg(a, b))) continue;
      }
      const cands = [];
      for (const c of inboard(plan, side, z)) { const [x, zz] = c; if (pilot && !(Math.abs(zz - z) < 0.01 && Math.abs(x) > DK.w(z) - 0.45)) continue; if (due()) yield; if (reachable(plan, side, x, zz)) cands.push(c); }
      const a = line[line.length - 1];
      if (due()) yield;
      const o = yield* overToSteps(due, plan, a, cands, pilot ? 1.6 : 1.9, top + 0.2);
      if (!o) continue;
      if (due()) yield;
      if (line.some((q, i) => i && (plan.col.seg(line[i - 1], q) || plan.col.seg([line[i - 1][0], line[i - 1][1] + 1.1, z], [q[0], q[1] + 1.1, z])))) continue;
      // Check the automatic walk before choosing a pilot ladder station.
      // If the path crosses fitted equipment, prefer a different station.
      if (pilot) {
        const distance = Math.hypot(o.head[0] - plan.helm.x, o.head[2] - plan.helm.z);
        let blocked = false;
        if (distance <= BOARD.LONG_WALK) {
          for (let d = 0.1; d < distance - 0.45; d += 0.1) {
            const x = lerp(o.head[0], plan.helm.x, d / distance), zz = lerp(o.head[2], plan.helm.z, d / distance);
            if (DK.gear(x, zz, 0.08)) { blocked = true; break; }
          }
        }
        if (blocked) continue;
      }
      made = point(side > 0 ? 'port' : 'starboard', kind, side, line, o.over, o.head, {
        ladder: { x: side * xTop, z, top: top + 0.03, foot: rungs[0][1], hb, xIn: side * xIn, deckY: DK.y(z), rungs, across: [0, 1],
          grips: pilot ? [[side * (xTop - 0.06), top + 1.05, z - 0.38], [side * (xTop - 0.06), top + 1.05, z + 0.38]] : [[side * xTop, top + 0.02, z - 0.3], [side * xTop, top + 0.02, z + 0.3]] } });
    }
    if (made) pts.push(made); else plan.notes.push(`no clear place on the ${side > 0 ? 'port' : 'starboard'} side`);
  }
  return pts;
}
// The roll-in over a small open boat's gunwale at z on one side: the point, or null when there is no clear way in there.
function rollAt(plan, side, z) {
  const key = side + ':' + z.toFixed(2);
  if (plan.rollCache && plan.rollCache.has(key)) return plan.rollCache.get(key);
  const PR = plan.prof, top = PR.at(PR.top, z, 0.25), hb = PR.at(PR.hb, z, 0.25), helm = plan.helm;
  const line = [[side * (hb + BOARD.OFF), -0.35, z], [side * (hb + BOARD.OFF), top - 0.5, z]];
  const o = overTo(plan, line[1], inboard(plan, side, z).filter(([x, zz]) => reachable(plan, side, x, zz)), 1.2, top + 0.2);
  const P = o ? point(side > 0 ? 'port' : 'starboard', 'roll', side, line, o.over, o.head) : null;
  if (plan.rollCache) plan.rollCache.set(key, P);
  return P;
}

// ─────────────────────────── routes ───────────────────────────
// Along her side in the water: from (x, z) out to a lane clear of everything at a swimmer's height, along it to the ladder.
function swimRoute(plan, fx, fz, P) {
  const PR = plan.prof, ax = P.approach[0], az = P.approach[2], pts = [];
  const lane = (s, za, zb) => s * (PR.at(PR.low, (za + zb) / 2, Math.abs(zb - za) / 2 + 0.3) + BOARD.STAND);
  const inside = (x, z) => z > PR.zAft - 0.3 && z < PR.zFwd + 0.3 && Math.abs(x) < PR.at(PR.low, z, 0.3) + 0.25;
  const clear = (x0, z0, x1, z1) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.15) + 1; for (let i = 0; i <= n; i++) if (inside(lerp(x0, x1, i / n), lerp(z0, z1, i / n))) return false; return true; };
  if (clear(fx, fz, ax, az)) return pts;
  const sf = fx >= 0 ? 1 : -1;
  if (P.kind !== 'transom' && P.side === sf) {   // on her side already: out to the lane, along it
    const lx = lane(sf, Math.min(fz, az), Math.max(fz, az));
    pts.push([lx, fz], [lx, az]);
  } else {   // round her stern (from forward of her middle on the far side: round her bow)
    const round = P.kind === 'transom' || fz < (PR.zAft + PR.zFwd) / 2 ? 'aft' : 'fwd';
    const zr = round === 'aft' ? Math.min(PR.zAft, plan.zPlat) - 0.3 - BOARD.STAND : PR.zFwd + 0.3 + BOARD.STAND;   // (clear of a boarding platform's ladder too)
    const l1 = lane(sf, Math.min(fz, zr), Math.max(fz, zr));
    pts.push([l1, fz], [l1, zr]);
    if (P.kind !== 'transom') { const l2 = lane(P.side, Math.min(zr, az), Math.max(zr, az)); pts.push([l2, zr], [l2, az]); }
  }
  // drop the first point when the swimmer is already further out than the lane
  if (pts.length && Math.abs(fx) > Math.abs(pts[0][0]) && Math.sign(fx) === Math.sign(pts[0][0])) pts[0][0] = fx;
  return pts;
}

/** Route length in the water from (fx, fz) to P's approach (m). */
export function swimLength(plan, fx, fz, P) {
  let x = fx, z = fz, L = 0;
  for (const [px, pz] of swimRoute(plan, fx, fz, P)) { L += Math.hypot(px - x, pz - z); x = px; z = pz; }
  return L + Math.hypot(P.approach[0] - x, P.approach[2] - z);
}
/** The boarding point a swimmer at (fx, fz) reaches soonest, and how far it is: { P, len } or null. */
export function nearestPoint(plan, fx, fz) {
  if (plan.kind === 'roll') { const P = rollPoint(plan, fx, fz); return P ? { P, len: swimLength(plan, fx, fz, P) } : null; }
  let best = null;
  for (const P of plan.points) { const len = swimLength(plan, fx, fz, P); if (!best || len < best.len) best = { P, len }; }
  return best;
}
// The roll-in point of a small open boat abeam of the swimmer, on a side she is boarded from (planned stations, 0.2 m apart).
function rollPoint(plan, fx, fz) {
  let side = fx >= 0 ? 1 : -1; if (!plan.rollSides.includes(side)) side = plan.rollSides[0];
  const z0 = plan.rollZ[0], z = z0 + Math.round((clamp(fz, z0, plan.rollZ[1]) - z0) / DZ) * DZ;
  return rollAt(plan, side, z) || rollAt(plan, side, z0);
}

// The walk on deck from the climb's head to the target, onto pts: aft (or forward) along the deck, round her houses as crew.js keeps a walker off
// them, stepping over what is low.
function deckWalk(plan, head, target, pts) {
  const U = BOARD.U, push = (q, w, u) => pts.push({ x: q[0], y: q[1], z: q[2], w, u, arc: 0 });
  const hx = head[0], hz = head[2], walk = [];
  if (walkBlocked(plan, hx, hz, target.x, target.z)) { const lx = Math.sign(hx || 1) * Math.max(0.3, plan.deck.w(target.z) - 0.5); walk.push([lx, plan.deck.y(target.z), target.z]); }
  walk.push([target.x, target.y, target.z]);
  // something too tall to step over on the way (a smoker, a winch): in toward her middle first, round it
  const tall = (a, b, ef) => { const s = stepOver(plan, a, b, ef); return !s.length && walkClips(plan, a, b, ef); };
  if (tall(head, walk[0], walk.length === 1 ? 0.45 : 0)) {
    for (const fx of [0.6, 0.35, 0.1]) {
      const q = [Math.sign(hx || 1) * Math.max(0, plan.deck.w(hz) * fx), plan.deck.y(hz), hz];
      if (!walkBlocked(plan, hx, hz, q[0], q[2]) && !walkBlocked(plan, q[0], q[2], walk[0][0], walk[0][2]) && !tall(head, q, 0) && !tall(q, walk[0], walk.length === 1 ? 0.45 : 0)) { walk.unshift(q); break; }
    }
  }
  let from = head;
  for (let k = 0; k < walk.length; k++) {
    // a long leg (a ship's) in pieces about a metre long, each at her deck's height there (it rises to a raised poop or fo'c'sle)
    const to = walk[k], dl = Math.hypot(to[0] - from[0], to[2] - from[2]), n = dl > BOARD.LONG_WALK ? Math.ceil(dl / 1.0) : 1, uk = lerp(U.over, 1, (k + 0.5) / walk.length);
    for (let j = 1; j <= n; j++) {
      const f = j / n, last = j === n, q = last ? to : [lerp(from[0], to[0], f), plan.deck.y(lerp(from[2], to[2], f)), lerp(from[2], to[2], f)], a = j === 1 ? from : pts[pts.length - 1];
      const qa = [a.x ?? a[0], a.y ?? a[1], a.z ?? a[2]];
      for (const st of stepOver(plan, qa, q, last && k === walk.length - 1 ? 0.45 : 0)) push(st, false, uk);
      push(q, false, last && k === walk.length - 1 ? 1 : uk);
    }
    from = to;
  }
}
function walkClear(plan, w) {
  for (let i = 1; i < w.length; i++) {
    const a = w[i - 1], b = w[i], d = Math.hypot(b.x - a.x, b.z - a.z); if (walkBlocked(plan, a.x, a.z, b.x, b.z)) return false; if (i === w.length - 1 && d <= 0.5) continue;
    const f = i === w.length - 1 ? 1 - 0.45 / d : 1; if (plan.col.seg([a.x, a.y + 0.06, a.z], [lerp(a.x, b.x, f), lerp(a.y, b.y, f) + 0.06, lerp(a.z, b.z, f)])) return false;
  }
  return true;
}
/**
 * On foot on a quay alongside: the nearest place he can step across and over her rail, { head, pts } (the quay's walk, then over), or null
 * (her rail too high over the quay, nothing clear inboard, or he stands off her ends). Before this he was led to her ladder from
 * wherever he stood, at the pace of a climb: up to 15 s, and through her side when the ladder hangs on her stern.
 */
export function quayStep(plan, from, target) {
  const PR = plan.prof, side = Math.sign(from.x) || 1; if (from.z < PR.zAft + 0.3 || from.z > PR.zFwd - 0.3 || (plan.kind === 'roll' && !plan.rollSides.includes(side))) return null;
  const z0 = Math.max(PR.zAft + 0.6, plan.deck.zmin), z1 = Math.min(PR.zFwd - 0.6, plan.deck.zmax), lim = PR.at(PR.side, clamp(from.z, z0, z1), 0.4); if (Math.abs(from.x) < lim - 0.15) return null;
  const tries = []; for (let k = 0; k <= BOARD.QUAY_ALONG / DZ; k++) for (const s of k ? (k * DZ < 1.2 ? [Math.sign(target.z - from.z) || -1, Math.sign(from.z - target.z) || 1] : [Math.sign(target.z - from.z) || -1]) : [0]) tries.push(from.z + s * k * DZ);
  for (const z of tries) {
    if (z < z0 || z > z1 || PR.at(PR.top, z, 0.2) - from.y > BOARD.QUAY_UP) continue;
    const a = [side * Math.max(PR.at(PR.side, z, 0.3) + 0.12, Math.min(Math.abs(from.x), PR.at(PR.side, z, 0.3) + 0.45)), from.y, z], o = overTo(plan, a, inboard(plan, side, z), 2.4);
    if (!o || o.over[0][1] - from.y > BOARD.QUAY_UP + 0.25 || plan.col.seg([a[0], a[1] + 0.06, z], [Math.sign(from.x) * Math.max(Math.abs(from.x), Math.abs(a[0])), a[1] + 0.06, z])) continue;
    { const q = o.over[1], p = o.over[0]; if ([0, 0.08, -0.08].some((dz) => plan.col.seg([q[0], q[1] + 0.07, q[2] + dz], [q[0], o.head[1] + 0.12, q[2] + dz])) || plan.col.seg([q[0], q[1] + 0.07, q[2]], [p[0], p[1] + 0.07, p[2]])) continue; }
    if (Math.hypot(o.head[0] - target.x, o.head[2] - target.z) <= BOARD.QUAY_FAR) {   // (to the helm: only where the walk to it is clear of her gear)
      const w = [{ x: o.head[0], y: o.head[1], z: o.head[2] }]; deckWalk(plan, o.head, target, w); if (!walkClear(plan, w)) continue;
    }
    return { a, over: o.over, head: o.head };
  }
  return null;
}
/**
 * The climb aboard: from (boat space) where the climber is, in the water (inWater) or on foot, to target { x, y, z } on deck
 * (the helm seat or a place on deck; null = the ladder's head). Returns { P, pts, len } or null when there is no way from here.
 */
export function boardRoute(plan, from, inWater, target = null, P = null) {
  const ladder = !!P;   // (a ladder was asked for by name)
  if (!P) { const n = nearestPoint(plan, from.x, from.z); if (!n) return null; P = n.P; }
  const U = BOARD.U, pts = [{ x: from.x, y: from.y, z: from.z, w: inWater, u: 0 }];
  const push = (q, w, u, arc = 0) => pts.push({ x: q[0], y: q[1], z: q[2], w, u, arc });
  const line = P.line, yb = line[0][1], yt = line[line.length - 1][1];
  if (inWater) {
    const wp = swimRoute(plan, from.x, from.z, P);
    for (const [x, z] of wp) push([x, 0, z], true, U.swim * 0.5);
    push(P.approach, true, U.swim * 0.75);
    for (let i = 0; i < line.length; i++) push(line[i], i === 0, i === 0 ? U.swim : lerp(U.swim, U.top, (line[i][1] - yb) / Math.max(0.01, yt - yb)));
  } else {
    // on foot on a quay beside her: a step across and over her rail where he stands
    const Q = target && !ladder && quayStep(plan, from, target);
    if (Q) {
      pts[0].u = U.top; if (Math.hypot(Q.a[0] - from.x, Q.a[2] - from.z) > 0.25) push(Q.a, false, U.top);
      for (let i = 0; i < Q.over.length; i++) push(Q.over[i], false, lerp(U.top, U.over, (i + 1) / Q.over.length));
      P = { ...P, side: Math.sign(from.x) || 1, head: Q.head, over: Q.over, quay: true };
    } else {
    // on foot (a dock, a beach): hop onto the ladder at our own height, or straight over the rail when it is no higher than a step up
    const top = P.over[0][1];
    if (top - from.y > 0.9) {
      const h = clamp(from.y, yb, yt), k = line.findIndex((q) => q[1] >= h - 1e-6), a = line[Math.max(0, k - 1)], b = line[Math.max(0, k)], f = b[1] > a[1] ? (h - a[1]) / (b[1] - a[1]) : 0;
      push([lerp(a[0], b[0], f), h, lerp(a[2], b[2], f)], false, lerp(U.swim, U.top, (h - yb) / Math.max(0.01, yt - yb)), 0.35);
      for (let i = Math.max(0, k); i < line.length; i++) if (line[i][1] > h) push(line[i], false, lerp(U.swim, U.top, (line[i][1] - yb) / Math.max(0.01, yt - yb)));
    } else pts[0].u = U.top;
    }
  }
  if (!P.quay) for (let i = 0; i < P.over.length; i++) push(P.over[i], false, lerp(U.top, U.over, (i + 1) / P.over.length), i === 0 && !inWater && pts.length === 1 ? 0.3 : 0);
  push(P.head, false, U.over);
  if (target) deckWalk(plan, P.head, target, pts);
  else pts[pts.length - 1].u = 1;
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z);
  return { P, pts, len };
}
// A walk on deck from a to b ([x, y, z], the feet): the points that step up onto what stands in the way (a coaming, a seat, a
// hatch's edge) and down off it, so the feet never pass through it. [] when the straight walk is clear.
function walkClips(plan, a, b, endFree = 0) {   // do the feet on the straight walk a -> b (but its last endFree m) pass through her?
  const d = Math.hypot(b[0] - a[0], b[2] - a[2]), fe = d > endFree + 0.05 ? 1 - endFree / d : 0;
  return fe > 0 && !!plan.col.seg([a[0], a[1] + 0.06, a[2]], [lerp(a[0], b[0], fe), lerp(a[1], b[1], fe) + 0.06, lerp(a[2], b[2], fe)]);
}
function stepOver(plan, a, b, endFree = 0) {   // endFree: the last metres before b are not stepped over (sitting down on the helm seat)
  const C = plan.col, d = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(2, Math.ceil(d / 0.08));
  const fe = d > endFree + 0.05 ? 1 - endFree / d : 0, ee = [lerp(a[0], b[0], fe), lerp(a[1], b[1], fe) + 0.06, lerp(a[2], b[2], fe)];
  if (fe <= 0 || !C.seg([a[0], a[1] + 0.06, a[2]], ee)) return [];
  let i0 = -1, i1 = -1, H = -Infinity;
  for (let i = 0; i <= n; i++) {
    const f = i / n, x = lerp(a[0], b[0], f), z = lerp(a[2], b[2], f), y = lerp(a[1], b[1], f);
    if (f > fe) break;
    const h = C.topNear(x, z, 0.1, y + 1.0, y - 0.3);
    if (h > y + 0.03) { if (i0 < 0) i0 = i; i1 = i; H = Math.max(H, h); }
  }
  if (i0 < 0 || H - Math.max(a[1], b[1]) > 0.8) return [];   // (nothing to step over, or too high to: crew.js's deck says it is walked)
  const at = (i) => { const f = clamp(i / n, 0, 1); return [lerp(a[0], b[0], f), H + 0.04, lerp(a[2], b[2], f)]; };
  const back = Math.ceil(0.12 / (d / n));
  return [at(i0 - back), at(i1 + back)];
}
/** Down a ladder into the water: from where you stand on deck to the swimmer's place off its foot. */
export function descendRoute(plan, from, P) {
  const up = boardRoute(plan, { x: P.approach[0], y: P.approach[1], z: P.approach[2] }, true, { x: from.x, y: from.y, z: from.z }, P);
  if (!up) return null;
  const pts = up.pts.slice().reverse().map((q, i, a) => ({ ...q, u: q.u, arc: i > 0 ? a[i - 1].arc : 0 }));
  pts[pts.length - 1].x += P.out[0] * 0.4; pts[pts.length - 1].z += P.out[1] * 0.4;   // push off from her
  return { P, pts, len: up.len };
}
/** The ladder head nearest a point on deck: { P, d } (d in m, on the deck) or null. */
export function nearestHead(plan, x, z) {
  let best = null;
  for (const P of plan.points) { const d = Math.hypot(P.head[0] - x, P.head[2] - z); if (!best || d < best.d) best = { P, d }; }
  return best;
}
// Sampled points of the arc a -> b that lifts arc metres in the middle (as player.js flies it).
function arcPts(a, b, arc, n = 8) { const out = []; for (let k = 0; k <= n; k++) { const f = k / n; out.push([lerp(a[0], b[0], f), lerp(a[1], b[1], f) + 4 * f * (1 - f) * arc, lerp(a[2], b[2], f)]); } return out; }
function arcClear(C, pts) { for (let k = 1; k < pts.length; k++) if (C.seg(pts[k - 1], pts[k])) return false; return true; }
/**
 * Over the side from the deck at from (boat space, feet at from.y), toward side (+1 port, -1 starboard). null when the plain
 * jump (player.js: 2.2 m out, the feet 0.95 m under at the end, a 1 m arc, its height falling as the square) clears her and
 * lands clear of her; else up onto her rail and a dive out from it: [{ x, y, z, w, u, arc }].
 */
export function plainJump(from, side, n = 12) {   // player.js's own jump over the side, sampled: x eased (0.4 f^2 + 0.6 f), y falling as f^2, a 1 m arc
  const out = [], tx = from.x + side * 2.2;
  for (let k = 0; k <= n; k++) { const f = k / n; out.push([lerp(from.x, tx, 0.4 * f * f + 0.6 * f), lerp(from.y + 0.06, -0.95, f * f) + 4 * f * (1 - f), from.z]); }
  return out;
}
/** Is z on her boarding platform (deck.swim, when it is fitted)? */
export const onSwimDeck = (plan, z) => !!plan.swim && z < plan.swim.z1 + 0.1;
export function jumpRoute(plan, from, side) {
  if (onSwimDeck(plan, from.z)) { const S = plan.swim, x = from.x, near = Math.abs(x - S.ladder) < 0.4 ? S.ladder - Math.sign(S.ladder - x || 1) * 0.55 : x;   // straight off its after edge, beside the ladder
    return [{ x, y: from.y, z: from.z, w: false, u: 0 }, { x: near, y: S.y, z: S.z0 + 0.12, w: false, u: 0.3 }, { x: near, y: -0.95, z: S.z0 - 1.5, w: true, u: 1, arc: 0.5 }]; }
  const PR = plan.prof, C = plan.col, z = from.z, low = PR.at(PR.low, z, 0.6);
  if (arcClear(C, plainJump(from, side)) && arcClear(C, plainJump(from, side, 16)) && Math.abs(from.x + side * 2.2) > low + 0.4) return null;
  const hb = PR.at(PR.hb, z, 0.3);
  let H = from.y, xr = hb;   // (xr: the outer edge of her rail. hb counts what hangs outside it too: a boat in davits, a channel)
  for (let x = Math.abs(from.x); x <= hb + 0.1; x += 0.08) { const y = C.topNear(side * x, z, 0.12, from.y + 3, from.y - 0.3); if (y > from.y - 0.3) xr = x; H = Math.max(H, y); }
  H += 0.08; xr = Math.min(xr, hb);
  const up = [from.x, H, z]; let rail = [side * (xr + 0.02), H, z];
  let out = null;
  if (xr < hb - 0.3) for (const [d, arc] of [[1.2, 0.6], [1.6, 0.6], [2.4, 0.9]]) { const o = [side * (Math.max(low, xr) + d), -0.95, z]; if (Math.max(low, xr) + d > low + 0.4 && arcClear(C, arcPts(rail, o, arc, 16))) { out = [o, arc]; break; } }
  if (!out) rail = [side * (hb + 0.02), H, z];
  if (!out) for (const [d, arc] of [[1.6, 0.6], [2.4, 0.9], [3.2, 1.2]]) { const o = [side * (Math.max(low, hb) + d), -0.95, z]; if (arcClear(C, arcPts(rail, o, arc))) { out = [o, arc]; break; } }
  if (!out) out = [[side * (Math.max(low, hb) + 3.2), -0.95, z], 1.2];
  return [{ x: from.x, y: from.y, z, w: false, u: 0 }, { x: up[0], y: up[1], z, w: false, u: 0.25 }, { x: rail[0], y: rail[1], z, w: false, u: 0.4 },
    { x: out[0][0], y: -0.95, z, w: true, u: 1, arc: out[1] }];
}

// ─────────────────────────── drawing ───────────────────────────
const _yAx = new THREE.Vector3(0, 1, 0), _qd = new THREE.Quaternion(), _vd = new THREE.Vector3();
function boxGeo(boxes, sx, sy, sz, x, y, z) {
  const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); boxes.push(g.toNonIndexed());
}
function cyl(list, a, b, r, seg = 6) {   // a round rod (a tube, a rope, a rung) from a to b
  _vd.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = _vd.length(); if (L < 1e-4) return;
  const g = new THREE.CylinderGeometry(r, r, L, seg, 1, false); g.translate(0, L / 2, 0);
  g.applyQuaternion(_qd.setFromUnitVectors(_yAx, _vd.normalize())); g.translate(a[0], a[1], a[2]); list.push(g.toNonIndexed());
}
function poly(list, pts, r, seg = 5) { for (let i = 1; i < pts.length; i++) cyl(list, pts[i - 1], pts[i], r, seg); }
function merge(boxes) {
  const geo = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const n = boxes.reduce((t, bx) => t + bx.attributes[name].array.length, 0), arr = new Float32Array(n); let o = 0;
    for (const bx of boxes) { arr.set(bx.attributes[name].array, o); o += bx.attributes[name].array.length; }
    geo.setAttribute(name, new THREE.BufferAttribute(arr, name === 'uv' ? 2 : 3));
  }
  for (const bx of boxes) bx.dispose();
  geo.computeBoundingSphere();
  return geo;
}
/** The plan's ladders as meshes (boat space). mats: { wood, rope, steel } toon materials. Returns a group named 'tw-boardladders'. */
export function buildLadders(plan, mats) {
  const g = new THREE.Group(); g.name = 'tw-boardladders';
  const wood = [], rope = [], steel = [], W2 = BOARD.WIDTH / 2;
  for (const P of plan.points) {
    const L = P.ladder; if (!L || L.none) continue;
    if (P.kind === 'transom') {
      // a stainless swim ladder: two tube rails from below the water to her stern, round rungs RUNG apart, each rail bent over
      // her stern to a foot on deck, and a grab handle rising from the bend for the hands at the top
      const x = L.x, z = L.z, y0 = P.platform ? Math.max(L.foot - 0.12, 0.47) : L.foot - 0.12, y1 = L.top;
      for (const sx of [-W2, W2]) {
        const xr = x + sx;
        poly(steel, [[xr, y0, z], [xr, y1, z], [xr, y1 + 0.06, z + 0.06], [xr, y1 + 0.06, z + 0.2], [xr, y1 - 0.02, z + 0.2]], 0.017, 5);   // the rail and its hook over her stern
        poly(steel, [[xr, y1 + 0.06, z + 0.06], [xr, y1 + 0.42, z + 0.06], [xr, y1 + 0.46, z + 0.1], [xr, y1 + 0.46, z + 0.16], [xr, y1 + 0.06, z + 0.2]], 0.014, 5);   // the grab handle
      }
      if (L.mount) for (const sx of [-W2, W2]) { const xr = x + sx, xm = Math.min(xr, L.mount.x + (sx > 0 ? 0 : -0.1)), zm = L.mount.z;   // its stand-offs: two a side, level tubes to plates on the transom, a stay between them
        for (const y of [y1 - 0.12, y1 - 0.44]) { cyl(steel, [xr, y, z], [xm, y, zm + 0.02], 0.017, 7); boxGeo(steel, 0.075, 0.075, 0.016, xm, y, zm - 0.006); }
        cyl(steel, [xr, y1 - 0.44, z], [xm, y1 - 0.12, zm], 0.011, 6); }
      for (const [p, q] of L.stays || []) { cyl(steel, p, q, 0.015, 4); boxGeo(steel, 0.06, 0.06, 0.02, q[0], q[1], q[2] - 0.006); }
      for (const r of L.rungs) cyl(steel, [x - W2, r[1], z], [x + W2, r[1], z], 0.016, 5);   // round rungs
      if (L.foot > 0.3) cyl(steel, [x - W2, y0 + 0.02, z], [x + W2, y0 + 0.02, z], 0.014, 6);   // (standing on a platform: a bar across its feet)
    } else {
      // a rope ladder (a pilot ladder on a ship): two ropes from hooks over her rail down her side, wooden rungs RUNG apart
      // (on the pilot ladder a long spreader every ninth); the pilot ladder's two hand-hold stanchions on her rail, and a short
      // ladder down the inside of her bulwark
      const s = P.side, z = L.z, R = L.rungs, xT = L.x, yT = L.top, pilot = P.kind === 'pilot', xIn = L.xIn, zr = W2 + 0.03;
      for (const dz of [-zr, zr]) {
        const pts = [[xIn + s * 0.005, yT - 0.05, z + dz], [xIn + s * 0.005, yT + 0.02, z + dz], [xT, yT + 0.02, z + dz]];
        for (let k = R.length - 1; k >= 0; k--) pts.push([R[k][0] + s * 0.02, R[k][1], z + dz]);
        pts.push([R[0][0] + s * 0.02, R[0][1] - 0.15, z + dz]);
        poly(rope, pts, 0.013, 5);
        poly(steel, [[xIn + s * 0.03, yT + 0.035, z + dz], [xIn - s * 0.012, yT + 0.035, z + dz], [xIn - s * 0.012, yT - 0.05, z + dz]], 0.011, 5);   // its hook over the rail
      }
      for (let k = 0; k < R.length; k++) {
        const r = R[k], spreader = pilot && R.length > 9 && (R.length - 1 - k) % 9 === 4;
        boxGeo(wood, 0.09, 0.03, 2 * zr + 0.06, r[0] + s * 0.02, r[1] - 0.012, z);                     // the rung, the ropes through its ends
        if (spreader) boxGeo(wood, 0.06, 0.05, 1.8, r[0] + s * 0.05, r[1] + 0.03, z);                     // a spreader: the long bar that stops her twisting
        for (const dz of [-zr, zr]) boxGeo(wood, 0.035, 0.05, 0.035, r[0] + s * 0.02, r[1] - 0.05, z + dz);   // the chocks under it on the ropes
      }
      if (pilot) {
        for (const dz of [-0.38, 0.38]) {   // the hand-hold stanchions, each in a socket on her rail, their tops bent inboard
          const xs = xT - s * 0.06;
          cyl(steel, [xs, yT - 0.05, z + dz], [xs, yT + 1.15, z + dz], 0.022, 7);
          boxGeo(steel, 0.08, 0.04, 0.08, xs, yT - 0.03, z + dz);
          cyl(steel, [xs, yT + 1.15, z + dz], [xs - s * 0.14, yT + 1.15, z + dz], 0.02, 6);
        }
        // the ladder down the inside of her bulwark: two stiles from her deck to over her rail, round rungs
        const xl = xIn - s * 0.05, yd = L.deckY, k0 = s * 0.14;
        for (const dz of [-W2, W2]) poly(steel, [[xl - k0, yd + 0.02, z + dz], [xl, yT - 0.06, z + dz], [xl + s * 0.03, yT + 0.03, z + dz]], 0.018, 6);
        for (let y = yd + BOARD.RUNG; y < yT - 0.12; y += BOARD.RUNG) { const f = (y - yd) / (yT - 0.06 - yd), xx = xl - k0 * (1 - f); cyl(steel, [xx, y, z - W2], [xx, y, z + W2], 0.016, 6); }
      }
    }
  }
  const add = (list, mat, name) => { if (!list.length) return; const m = new THREE.Mesh(merge(list), mat); m.name = name; g.add(keepWide(m)); };
  add(wood, mats.wood, 'tw-boardladders-wood'); add(rope, mats.rope, 'tw-boardladders-rope'); add(steel, mats.steel, 'tw-boardladders-steel');
  return g;
}

/** Seen from far off a rail three centimetres through is less than a pixel, and broke into dashes. In steps with the camera's distance the
 *  bars are drawn stouter, pushed out along their own normals, so that they stay about a pixel wide (as ship.js does with her ropes). */
export const FAR_STEPS = [0, 28, 42, 62, 92, 135];   // m from the camera: from each on, a bar's half width is at least that far x 0.0007
const _lp = new THREE.Vector3();
export const farExtra = (d) => { let i = 0; while (i + 1 < FAR_STEPS.length && d >= FAR_STEPS[i + 1]) i++; return i ? Math.max(0, FAR_STEPS[Math.min(i + 1, FAR_STEPS.length - 1)] * 0.0007 - 0.014) : 0; };
function keepWide(m) {
  const at = m.geometry.attributes.position, nr = m.geometry.attributes.normal; if (!nr) return m; m.geometry.computeBoundingSphere(); const c = m.geometry.boundingSphere.center.clone(); let base = null, was = 0;
  m.geometry.boundingSphere.radius += 0.1;
  m.onBeforeRender = (r, s, camera) => {
    if (!camera.isPerspectiveCamera) return; const k = farExtra(_lp.copy(c).applyMatrix4(m.matrixWorld).distanceTo(camera.position)); if (k === was) return;
    was = k; base ||= at.array.slice(); const a = at.array, n = nr.array; for (let i = 0; i < a.length; i++) a[i] = base[i] + n[i] * k; at.needsUpdate = true;
  };
  return m;
}
let MATS = null;
const mats = () => (MATS ||= { wood: makeToonMaterial({ color: BOARD.WOOD, key: 'player' }), rope: makeToonMaterial({ color: BOARD.ROPE, key: 'player' }), steel: makeToonMaterial({ color: BOARD.STEEL, key: 'player' }) });   // (the player's program: no new shader)

/** Work out the boat's plan from her model as drawn now and hang her ladders on boat.group. Returns the plan. */
export function fitBoarding(boat, model, spec = {}, ahead = null) {   // ahead: what boardingSteps made of the same boat before she was put together
  let { G, tierId, deck, up = {}, helmY = 0.8 } = spec;
  const old = boat.group.getObjectByName('tw-boardladders');
  if (old) { boat.group.remove(old); old.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
  boat.boarding = null; boat.boardingWant = null; boat.ladderRig = null;
  deck = deck || (tierId === 'sloop' ? SLOOP_DECK : null); G = G || { tier: 0 };
  if (!deck) { boat.boardingWant = spec; return null; }   // (the sloop before crew.js has loaded: ensureBoarding fits her later)
  const own = boat.group.getObjectByName('tw-ladder');
  if (own) own.visible = false;   // (the sloop's old wooden one: hers is drawn here now, a proper swim ladder where it hung)
  const { plan, g } = ahead || drain(boardingSteps(model, spec));
  for (const c of g.children) { c.castShadow = false; c.receiveShadow = false; }
  boat.group.add(g); g.userData.rig = ladderRig(g, plan.points);   // (shipyard.js takes them in under way: stow.js)
  boat.ladderRig = g.userData.rig;
  boat.boarding = plan;
  return plan;
}
/** Her plan and her ladders { plan, g }, not yet hung on her, a little at a time (yields wherever due() says the time is up); null for the sloop before crew.js has loaded. */
export function* boardingSteps(model, { G, tierId, deck, up = {}, helmY = 0.8 } = {}, due = NEVER) {
  deck = deck || (tierId === 'sloop' ? SLOOP_DECK : null); G = G || { tier: 0 }; if (!deck) return null;
  const skip = [model.captain, model.boomPivot, model.hidden, model.rig, model.jib, ...(model.extra?.booms || []).map((b) => b.pivot)];
  const plan = yield* planBoardingSteps({ root: model.root, G, tierId, deck, up, helm: { x: 0, z: -2.15, y: helmY }, skip, lod: [model.detail], due });
  if (due()) yield;
  return { plan, g: buildLadders(plan, mats()) };
}
let SLOOP_DECK = null;
/** crew.js gives the sloop's deck record here when it loads. */
export function setSloopDeck(d) { SLOOP_DECK = d; }
/** The sloop's plan, when nothing has fitted one yet (player.js at start, a page without the shipyard). Null until crew.js
 *  has given the sloop's deck: player.js then boards as before and asks again later. */
export function ensureBoarding(boat) {
  if (boat.boarding) return boat.boarding;
  const model = boat.debug && boat.debug.model;
  if (!model || !model.root || !SLOOP_DECK || (boat.boardingWant && boat.boardingWant.tierId !== 'sloop')) return null;
  return fitBoarding(boat, model, { ...(boat.boardingWant || {}), tierId: 'sloop', deck: SLOOP_DECK });
}

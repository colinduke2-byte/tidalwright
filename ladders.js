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
//   transom   a swim ladder on the transom, to port of her name (the yachts; the catamaran's on her port hull's stern). The sloop
//             keeps hers (player.js 'tw-ladder'); a dive platform keeps its own ladder, and the swim ladder then stands on it.
//   side      a rope ladder with wooden steps over each side, abaft the houses (the working boats).
//   gangway   an accommodation ladder on each side: a platform at the water and a flight of steps up her side to a landing
//             under the rail, from which you step over it (the brigantine and the barque).
//   roll      no ladder: a swimmer rolls in over the gunwale amidships (the small open boats).
// The ladders are one mesh per boat side group, in the toon material the sloop's own ladder uses (no new shader program).
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { FLEET } from './fleet.js';   // the catamaran's hulls (FLEET.cat.off)

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;

export const BOARD = {
  ROLL_MAX: 0.6,        // m: a rail this high over the water is climbed over from the water; higher needs a ladder
  KIND: { sloop: 'transom', cutter: 'transom', schooner: 'transom', classic: 'transom', yacht: 'transom', ketch: 'transom', catamaran: 'transom',
    smack: 'side', lugger: 'side', junk: 'side', brig: 'gangway', barque: 'gangway', dinghy: 'roll', skiff: 'roll', outrigger: 'roll', fjordboat: 'roll' },
  ROLL_SIDES: { outrigger: [-1] },   // the reef outrigger's float is to port: she is boarded from starboard
  // ── the barque (boat 14): her one accommodation ladder, to port beside her ship's boat's chocks (barque.js shipsBoat z 23.9),
  //    where she is boarded and left. (Kept to this block: barque.js is hers.)
  AT: { barque: { sides: [1], z: 23.9 } },
  // ──
  LONG_WALK: 8,         // m: from a ladder's head further than this from the helm, you come aboard on deck there (player.js)
  FOOT: -0.62,          // m: the lowest rung (or the gangway's platform top is GANG_Y), under the water
  GANG_Y: 0.32,         // m: the gangway's bottom platform, just clear of the water
  OFF: 0.27,            // m: a climber's feet stand this far out from the ladder's face
  STAND: 0.6,           // m: a swimmer waits this far out from the hull before the climb
  REACH: 9,             // m: the furthest a swimmer is taken along her side to a ladder (further: swim nearer, no prompt)
  WOOD: '#9a6a43', ROPE: '#c9b48a',
  U: { swim: 0.2, top: 0.8, over: 0.92 },   // the clip's breakpoints: in the water, up the ladder, over the rail, onto the deck
};
const DZ = 0.2;   // profile station spacing, m

// ─────────────────────────── the hull, read from the built model ───────────────────────────
const SKIP = /sail|character|captain|boom|gaff|^yards?$|^mast|^shrouds|^stays|backstay|bobstay|whiskers|^sprit|telltale|glass/;
const HULLISH = (n) => n === 'hull' || n === 'cap' || n === 'bulwark' || n.startsWith('hulls') || n === 'junkquarter';
/** Every vertex of the hull and her fittings in boat space, split into the hull itself (hull, cap, bulwark) and the rest,
 *  and every triangle (for the collider). */
export function scanModel(root, skipObjs = [], lodObjs = []) {   // lodObjs: hidden only while she is far (ocean.js), so scanned anyway
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4(), v = new THREE.Vector3();
  const hull = [], rest = [], restName = [], names = [], tris = [], triPart = [];
  const skip = new Set(skipObjs.filter(Boolean)), lod = new Set(lodObjs.filter(Boolean));
  const nameIx = (n) => { let k = names.indexOf(n); if (k < 0) { k = names.length; names.push(n); } return k; };
  const visit = (o) => {
    if (skip.has(o) || (!o.visible && !lod.has(o)) || o.name === 'tw-ladder' || o.name === 'tw-boardladders') return;
    if (o.isMesh && o.geometry && o.geometry.attributes.position && !SKIP.test(o.name || '')) {
      m.multiplyMatrices(inv, o.matrixWorld);
      const P = o.geometry.attributes.position, I = o.geometry.index, ps = o.userData.parts || [], cnt = I ? I.count : P.count;
      const W = new Float32Array(P.count * 3);
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z; }
      let pi = -1, name = o.name || 'untagged', ni = -1;
      for (let i = 0; i + 2 < cnt; i += 3) {
        while (pi + 1 < ps.length && ps[pi + 1][1] <= i) { pi++; name = ps[pi][0]; ni = -1; }
        if (SKIP.test(name)) continue;
        if (ni < 0) ni = nameIx(name);
        const hullish = HULLISH(name);
        for (let k = 0; k < 3; k++) {
          const vi = I ? I.getX(i + k) : i + k, x = W[vi * 3], y = W[vi * 3 + 1], z = W[vi * 3 + 2];
          tris.push(x, y, z);
          if (hullish) hull.push(x, y, z); else { rest.push(x, y, z); restName.push(ni); }
        }
        triPart.push(ni);
      }
    }
    for (const c of o.children) visit(c);
  };
  for (const c of root.children) visit(c);
  return { hull: new Float32Array(hull), rest: new Float32Array(rest), restName: Uint16Array.from(restName), names, tris: new Float32Array(tris), triPart: Uint16Array.from(triPart) };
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
export function makeCollider(S) {
  const T = S.tris, n = T.length / 9, cells = new Map(), key = (i, k) => (i + 4096) * 8192 + (k + 4096);
  for (let t = 0; t < n; t++) {
    const o = t * 9, x0 = Math.min(T[o], T[o + 3], T[o + 6]), x1 = Math.max(T[o], T[o + 3], T[o + 6]), z0 = Math.min(T[o + 2], T[o + 5], T[o + 8]), z1 = Math.max(T[o + 2], T[o + 5], T[o + 8]);
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let k = Math.floor(z0 / CELL); k <= Math.floor(z1 / CELL); k++) {
      const c = key(i, k); let a = cells.get(c); if (!a) cells.set(c, a = []); a.push(t);
    }
  }
  const seen = new Uint32Array(n); let stamp = 0;
  /** The first triangle the segment a -> b passes through: { s (0..1 along it), part } or null. */
  function seg(a, b) {
    stamp++; let best = 2, bt = -1;
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], m = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (CELL * 0.5)));
    for (let j = 0; j <= m; j++) {
      const ci = Math.floor((a[0] + dx * j / m) / CELL), ck = Math.floor((a[2] + dz * j / m) / CELL);
      for (let di = -1; di <= 1; di++) for (let dk = -1; dk <= 1; dk++) {
        const list = cells.get(key(ci + di, ck + dk)); if (!list) continue;
        for (let q = 0; q < list.length; q++) {
          const t = list[q]; if (seen[t] === stamp) continue; seen[t] = stamp;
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
function profile(S) {
  let z0 = Infinity, z1 = -Infinity;
  for (let i = 2; i < S.hull.length; i += 3) { z0 = Math.min(z0, S.hull[i]); z1 = Math.max(z1, S.hull[i]); }
  z0 -= DZ; z1 += DZ;
  const n = Math.ceil((z1 - z0) / DZ) + 1, hb = new Float32Array(n), top = new Float32Array(n).fill(-9), side = new Float32Array(n), low = new Float32Array(n);
  const bin = (z) => clamp(Math.floor((z - z0) / DZ), 0, n - 1);
  for (let i = 0; i < S.hull.length; i += 3) { const x = Math.abs(S.hull[i]), y = S.hull[i + 1], k = bin(S.hull[i + 2]); if (y > -0.7 && x > hb[k]) hb[k] = x; if (y > -0.9 && y < 0.8 && x > low[k]) low[k] = x; }
  for (let i = 0; i < S.hull.length; i += 3) { const x = Math.abs(S.hull[i]), y = S.hull[i + 1], k = bin(S.hull[i + 2]); if (x > hb[k] - 0.4 && y > top[k]) top[k] = y; }
  // the hull is lofted through a few stations: fill the stations between them by straight lines
  const fill = (arr, none) => { let last = -1; for (let k = 0; k < n; k++) { if (arr[k] === none) continue;
    if (last >= 0) for (let j = last + 1; j < k; j++) arr[j] = lerp(arr[last], arr[k], (j - last) / (k - last));
    else for (let j = 0; j < k; j++) arr[j] = arr[k];
    last = k; } if (last >= 0) for (let j = last + 1; j < n; j++) arr[j] = arr[last]; };
  fill(hb, 0); fill(top, -9);
  { const t0 = top.slice(), hb0 = hb.slice(); for (let k = 0; k < n; k++) for (let j = Math.max(0, k - 3); j <= Math.min(n - 1, k + 3); j++) { top[k] = Math.max(top[k], t0[j]); hb[k] = Math.max(hb[k], hb0[j] - 0.02 * Math.abs(j - k)); } }   // (the rail's top and her breadth are read over 0.6 m: the loft's stations are further apart than a bin)
  for (let k = 0; k < n; k++) { side[k] = hb[k]; low[k] = Math.max(low[k], Math.min(hb[k], low[k] || hb[k])); }
  const sideNF = new Float32Array(n), fi = S.names.indexOf('fenders');   // the same without her fenders (a gangway stands off them)
  for (let k = 0; k < n; k++) sideNF[k] = hb[k];
  for (let i = 0, j = 0; i < S.rest.length; i += 3, j++) {
    const x = Math.abs(S.rest[i]), y = S.rest[i + 1], k = bin(S.rest[i + 2]);
    if (y > -0.8 && y < top[k] + 0.35 && x > side[k]) side[k] = x;
    if (y > -0.8 && y < top[k] + 0.35 && x > sideNF[k] && S.restName[j] !== fi) sideNF[k] = x;
    if (y > -0.9 && y < 0.8 && x > low[k]) low[k] = x;
  }
  const stickOut = (za, zb, fenders = true) => { let m = 0; for (let k = bin(za); k <= bin(zb); k++) m = Math.max(m, (fenders ? side[k] : sideNF[k]) - hb[k], low[k] - hb[k]); return m; };   // how far anything stands out of her side between za and zb
  const at = (arr, z, r = 0) => { let mx = -9; for (let k = bin(z - r); k <= bin(z + r); k++) mx = Math.max(mx, arr[k]); return mx; };
  return { z0, z1, n, hb, top, side, low, at, stickOut, zAft: z0 + DZ, zFwd: z1 - DZ };
}

// The walkable deck (crew.js's record): height and half width at z, and whether a point is clear of her houses.
function deckFns(D) {
  const of = (z, arr) => { const Z = D.Z; if (z <= Z[0]) return arr[0]; for (let i = 1; i < Z.length; i++) if (z <= Z[i]) return lerp(arr[i - 1], arr[i], (z - Z[i - 1]) / (Z[i] - Z[i - 1])); return arr[arr.length - 1]; };
  const inBox = (x, z, pad = 0) => (D.boxes || []).some((B) => Math.abs(x) < B.x + pad && z > B.z0 - pad && z < B.z1 + pad);
  return { y: (z) => of(z, D.Y), w: (z) => of(z, D.W), inBox, zmin: D.zmin, zmax: D.zmax, boxes: D.boxes || [] };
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
export function planBoarding({ root, G, tierId, deck, up = {}, helm = { x: 0, z: -2.15, y: 0.8 }, skip = [], lod = [], sloopLadder = null }) {
  const S = scanModel(root, skip, lod), PR = profile(S), DK = deckFns(deck), col = makeCollider(S);
  let kind = BOARD.KIND[tierId] || null;
  // freeboard: the rail's lowest top over her middle half
  let fb = 9; for (let z = lerp(PR.zAft, PR.zFwd, 0.25); z <= lerp(PR.zAft, PR.zFwd, 0.75); z += DZ) fb = Math.min(fb, PR.at(PR.top, z));
  if (!kind) kind = fb > BOARD.ROLL_MAX ? 'side' : 'roll';
  const plan = { kind, tierId, freeboard: fb, points: [], prof: PR, deck: DK, helm, col, rollSides: BOARD.ROLL_SIDES[tierId] || [1, -1], rollZ: null, notes: [] };
  if (kind === 'roll') {   // amidships, where her gunwale is low and a swimmer can come over it onto a clear floor near the helm
    let run = [], bestRun = [];
    for (let z = Math.max(PR.zAft + 0.6, DK.zmin); z <= Math.min(PR.zFwd - 0.6, DK.zmax) + 1e-6; z += DZ) {
      const good = PR.at(PR.top, z, 0.2) < 0.95 && plan.rollSides.every((sd) => rollAt(plan, sd, z));
      if (good) run.push(z); else { if (run.length > bestRun.length) bestRun = run; run = []; }
    }
    if (run.length > bestRun.length) bestRun = run;
    if (!bestRun.length) plan.notes.push('no clear place to roll in');
    plan.rollZ = bestRun.length ? [bestRun[0], bestRun[bestRun.length - 1]] : [helm.z, helm.z];
    plan.rollCache = new Map();
    return plan;
  }
  if (kind === 'transom') plan.points.push(...transomPoints(plan, S, G, tierId, up, sloopLadder));
  else plan.points.push(...sidePoints(plan, kind));
  return plan;
}

// From the top of a climb (feet at a, outside her) over everything to a clear place on her deck, the first of cands ([x, z])
// that works: up to a height over everything on the way, across, and down. { over: [up, across], head } or null.
function overTo(plan, a, cands, maxDrop = 1.9, goodH = -Infinity) {
  const C = plan.col, DK = plan.deck, memo = new Map(), yHi = a[1] + 3.5;
  const top = (x, z) => {   // the highest thing under the way across, near (x, z) (kept on a 4 cm grid: the candidates share most of their way)
    const ix = Math.round(x / 0.04), iz = Math.round(z / 0.04), k = ix * 100003 + iz; let y = memo.get(k);
    if (y === undefined) { y = C.topNear(ix * 0.04, iz * 0.04, 0.12, yHi, -1.5); memo.set(k, y); }
    return y;
  };
  const list = cands.map(([x, z]) => [x, z, Math.hypot(x - a[0], z - a[2])]).sort((p, q) => p[2] - q[2]);
  let best = null, bestScore = Infinity;
  for (const [x, z, d] of list) {
    if (2 * Math.max(a[1], goodH - 0.2) + d >= bestScore) break;   // (sorted by distance: nothing further on can be lower and nearer)
    if (DK.inBox(x, z, 0.1) || Math.abs(x) > DK.w(z) + 0.01) continue;
    const dy = DK.y(z);
    if (C.topNear(x, z, 0.1, dy + 1.9, dy + 0.12) > -Infinity) continue;   // room to stand: nothing over her deck there
    let H = a[1];
    const n = Math.max(2, Math.ceil(d / 0.08));
    for (let i = 0; i <= n && 2 * (H + 0.1) + d < bestScore; i++) H = Math.max(H, top(lerp(a[0], x, i / n), lerp(a[2], z, i / n)));
    H += 0.1;
    if (H - dy > maxDrop || 2 * H + d >= bestScore) continue;
    const p1 = [a[0], H, a[2]], p2 = [x, H, z], f = [x, dy + 0.06, z], ch = (q) => [q[0], q[1] + 1.1, q[2]];
    if (C.seg(a, p1) || C.seg(p1, p2) || C.seg(p2, f) || C.seg(ch(a), ch(p1)) || C.seg(ch(p1), ch(p2))) continue;
    best = { over: [p1, p2], head: [x, dy, z] }; bestScore = 2 * H + d;   // the lowest way over, then the shortest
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

function transomPoints(plan, S, G, tierId, up, sloopLadder) {
  const DK = plan.deck, helm = plan.helm, t = G.like ?? G.tier, plateR = t ? 0.44 * (1 + 0.22 * t) : 0.28;
  const lx = G.cat ? FLEET.cat.off + 0.34 : tierId === 'sloop' ? 0.5 : plateR + 0.22;   // to port of the name (the catamaran: her port hull's stern, outboard of its rudder)
  // the transom's face over the ladder's width: the aftmost point of her hull, then of anything else there (a vane, a rail)
  let zH = Infinity, topT = -9;
  for (let i = 0; i < S.hull.length; i += 3) { const x = S.hull[i], y = S.hull[i + 1], z = S.hull[i + 2]; if (Math.abs(x - lx) < 0.3 && y > -0.75) { if (z < zH) zH = z; } }
  for (let i = 0; i < S.hull.length; i += 3) { const x = S.hull[i], y = S.hull[i + 1], z = S.hull[i + 2]; if (Math.abs(x - lx) < 0.3 && z < zH + 0.45 && y > topT) topT = y; }
  const plat = (up.platform | 0) > 0;
  let zF = zH;
  for (let i = 0, j = 0; i < S.rest.length; i += 3, j++) {
    const x = S.rest[i], y = S.rest[i + 1], z = S.rest[i + 2], nm = S.names[S.restName[j]];
    if (Math.abs(x - lx) < 0.3 && y > -0.75 && y < topT + 0.1 && z < zF && !(plat && (nm === 'platform' || nm === 'ladder'))) zF = z;
  }
  let zl = zF - 0.035, ytop = topT + 0.06;
  if (sloopLadder) { zl = sloopLadder.z; ytop = sloopLadder.y; }   // the sloop keeps her own ladder (player.js)
  const yFoot = BOARD.FOOT, line = [[lx, yFoot, zl - BOARD.OFF], [lx, ytop - 0.45, zl - BOARD.OFF]];
  const cands = [];
  for (let z = zH + 0.22; z <= Math.max(zH + 0.6, helm.z + 0.5); z += 0.1) for (const dx of [0, 0.1, -0.2, 0.2, -0.4, -0.6, -0.8, -1.0, -1.2]) cands.push([clamp(lx + dx, -DK.w(z) + 0.12, DK.w(z) - 0.12), z]);   // (the catamaran: in from her hull's deck to the bridge deck)
  const o = overTo(plan, line[1], cands, 1.9, ytop + 0.2);
  if (!o) { plan.notes.push('no way in over her transom'); return []; }
  const P = point('transom', 'transom', 1, line, o.over, o.head, { out: [0, -1], ladder: { x: lx, z: zl, top: ytop, foot: yFoot, own: !!sloopLadder } });
  if (plat) {   // the dive platform's ladder takes a swimmer up to its boards (ship.js: at lx, 0.33 aft of the platform's middle)
    let zp = Infinity; for (let i = 0, j = 0; i < S.rest.length; i += 3, j++) if (S.names[S.restName[j]] === 'platform' && Math.abs(S.rest[i] - lx) < 0.3) zp = Math.min(zp, S.rest[i + 2]);
    if (zp < Infinity) { P.platform = { z: zp, y: 0.2 }; P.line[0] = [lx, yFoot, zp - BOARD.OFF + 0.02]; P.line.splice(1, 0, [lx, 0.21, zp - BOARD.OFF + 0.02], [lx, 0.21, zl - BOARD.OFF]); P.approach = [lx, yFoot, zp - BOARD.OFF - BOARD.STAND]; P.ladder.foot = 0.42; }   // (its foot clear of the platform ladder's hand-holds, 0.3 m up)
  }
  return [P];
}

// Side ladders and gangways: one each side, at the aftmost station clear of anything on her side, with a clear way in over
// the rail to her deck, and from there a walk to the helm that keeps off her houses.
function sidePoints(plan, kind) {
  const PR = plan.prof, DK = plan.deck, helm = plan.helm, gang = kind === 'gangway', pts = [];
  const at = BOARD.AT[plan.tierId], z0 = Math.max(DK.zmin + 0.5, PR.zAft + 0.8);
  // the stations to try, in order: from her stern forward, or (a boat with her own place for it, BOARD.AT) out from that place
  const zs = []; if (at) for (let k = 0; k <= 30; k++) { zs.push(at.z + k * DZ); if (k) zs.push(at.z - k * DZ); } else for (let z = z0; z < Math.min(DK.zmax - 1, PR.zAft + 0.8 + 16); z += DZ) zs.push(z);
  for (const side of at ? at.sides : [1, -1]) {
    let made = null;
    for (const z of zs) {
      if (made) break;
      if (z < z0 || z > DK.zmax - 1) continue;
      const top = PR.at(PR.top, z, 0.3), hb = PR.at(PR.hb, z, 0.35);
      const span = gang ? Math.max(1.8, (top - 0.55 - BOARD.GANG_Y) / Math.tan(38 * Math.PI / 180)) : 0;   // the flight runs forward from the landing
      const za = z - 0.4, zb = z + 0.4 + span, zm = (za + zb) / 2, r = (zb - za) / 2;
      if (zb > PR.zFwd - 0.5) { if (at) continue; break; }
      if (PR.stickOut(za, gang ? z + 0.4 : zb) > 0.06 || (gang && PR.stickOut(za, zb, false) > 0.06)) continue;   // something on her side there (fenders, channels, davits, a crane; the flight of a gangway stands off her fenders)
      const lx = side * (PR.at(PR.side, zm, r) + 0.04);
      if (!gang) {
        const line = [[lx + side * BOARD.OFF, BOARD.FOOT, z], [lx + side * BOARD.OFF, top - 0.45, z]];
        const o = overTo(plan, line[1], inboard(plan, side, z).filter(([x, zz]) => reachable(plan, side, x, zz)), 1.9, top + 0.2);
        if (o) made = point(side > 0 ? 'port' : 'starboard', 'side', side, line, o.over, o.head, { ladder: { x: lx, z, top: top + 0.04, foot: BOARD.FOOT, hb } });
      } else {
        // a landing under the rail (aft), the flight down forward to the platform at the water
        const yl = top - 0.55, mid = lx + side * 0.5;   // the middle of the 0.8 m wide flight
        const line = [[mid + side * 0.1, BOARD.GANG_Y + 0.04, z + span + 0.35], [mid, BOARD.GANG_Y + 0.04, z + span], [mid, yl + 0.04, z], [lx + side * 0.25, yl + 0.04, z - 0.15]];
        const o = overTo(plan, line[3], inboard(plan, side, z - 0.15).filter(([x, zz]) => reachable(plan, side, x, zz)), 2.2, top + 0.2);
        if (o && !plan.col.seg(line[0], line[1]) && !plan.col.seg(line[1], line[2]) && !plan.col.seg(line[2], line[3])) {
          made = point(side > 0 ? 'port' : 'starboard', 'gangway', side, line, o.over, o.head, { stair: true, ladder: { x: lx, z, top, foot: BOARD.GANG_Y, hb, span, yl } });
          made.approach = [mid + side * 0.95, BOARD.FOOT, z + span + 0.35];
        }
      }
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
    const zr = round === 'aft' ? PR.zAft - 0.3 - BOARD.STAND : PR.zFwd + 0.3 + BOARD.STAND;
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

/**
 * The climb aboard: from (boat space) where the climber is, in the water (inWater) or on foot, to target { x, y, z } on deck
 * (the helm seat or a place on deck; null = the ladder's head). Returns { P, pts, len } or null when there is no way from here.
 */
export function boardRoute(plan, from, inWater, target = null, P = null) {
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
    // on foot (a dock, a beach): hop onto the ladder at our own height, or straight over the rail when it is no higher than a step up
    const top = P.over[0][1];
    if (top - from.y > 0.9) {
      const h = clamp(from.y, yb, yt), k = line.findIndex((q) => q[1] >= h - 1e-6), a = line[Math.max(0, k - 1)], b = line[Math.max(0, k)], f = b[1] > a[1] ? (h - a[1]) / (b[1] - a[1]) : 0;
      push([lerp(a[0], b[0], f), h, lerp(a[2], b[2], f)], false, lerp(U.swim, U.top, (h - yb) / Math.max(0.01, yt - yb)), 0.35);
      for (let i = Math.max(0, k); i < line.length; i++) if (line[i][1] > h) push(line[i], false, lerp(U.swim, U.top, (line[i][1] - yb) / Math.max(0.01, yt - yb)));
    } else pts[0].u = U.top;
  }
  for (let i = 0; i < P.over.length; i++) push(P.over[i], false, lerp(U.top, U.over, (i + 1) / P.over.length), i === 0 && !inWater && pts.length === 1 ? 0.3 : 0);
  push(P.head, false, U.over);
  if (target) {   // walk aft (or forward) along the deck, round her houses as crew.js keeps a walker off them, stepping over what is low
    const hx = P.head[0], hz = P.head[2], walk = [];
    if (walkBlocked(plan, hx, hz, target.x, target.z)) { const lx = Math.sign(hx || 1) * Math.max(0.3, plan.deck.w(target.z) - 0.5); walk.push([lx, plan.deck.y(target.z), target.z]); }
    walk.push([target.x, target.y, target.z]);
    // something too tall to step over on the way (a smoker, a winch): in toward her middle first, round it
    const tall = (a, b, ef) => { const s = stepOver(plan, a, b, ef); return !s.length && walkClips(plan, a, b, ef); };
    if (tall(P.head, walk[0], walk.length === 1 ? 0.45 : 0)) {
      for (const fx of [0.6, 0.35, 0.1]) {
        const q = [Math.sign(hx || 1) * Math.max(0, plan.deck.w(hz) * fx), plan.deck.y(hz), hz];
        if (!walkBlocked(plan, hx, hz, q[0], q[2]) && !walkBlocked(plan, q[0], q[2], walk[0][0], walk[0][2]) && !tall(P.head, q, 0) && !tall(q, walk[0], walk.length === 1 ? 0.45 : 0)) { walk.unshift(q); break; }
      }
    }
    let from = P.head;
    for (let k = 0; k < walk.length; k++) {
      for (const q of stepOver(plan, from, walk[k], k === walk.length - 1 ? 0.45 : 0)) push(q, false, lerp(U.over, 1, (k + 0.5) / walk.length));
      push(walk[k], false, k === walk.length - 1 ? 1 : lerp(U.over, 1, (k + 0.5) / walk.length)); from = walk[k];
    }
  } else pts[pts.length - 1].u = 1;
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
export function jumpRoute(plan, from, side) {
  const PR = plan.prof, C = plan.col, z = from.z, low = PR.at(PR.low, z, 0.6);
  if (arcClear(C, plainJump(from, side)) && Math.abs(from.x + side * 2.2) > low + 0.4) return null;
  const hb = PR.at(PR.hb, z, 0.3);
  let H = from.y;
  for (let x = Math.abs(from.x); x <= hb + 0.1; x += 0.08) H = Math.max(H, C.topNear(side * x, z, 0.12, from.y + 3, from.y - 0.3));
  H += 0.08;
  const up = [from.x, H, z], rail = [side * (hb + 0.02), H, z];
  let out = null;
  for (const [d, arc] of [[1.6, 0.6], [2.4, 0.9], [3.2, 1.2]]) { const o = [side * (Math.max(low, hb) + d), -0.95, z]; if (arcClear(C, arcPts(rail, o, arc))) { out = [o, arc]; break; } }
  if (!out) out = [[side * (Math.max(low, hb) + 3.2), -0.95, z], 1.2];
  return [{ x: from.x, y: from.y, z, w: false, u: 0 }, { x: up[0], y: up[1], z, w: false, u: 0.25 }, { x: rail[0], y: rail[1], z, w: false, u: 0.4 },
    { x: out[0][0], y: -0.95, z, w: true, u: 1, arc: out[1] }];
}

// ─────────────────────────── drawing ───────────────────────────
function boxGeo(boxes, sx, sy, sz, x, y, z, rx = 0) {
  const g = new THREE.BoxGeometry(sx, sy, sz); if (rx) g.rotateX(rx); g.translate(x, y, z); boxes.push(g.toNonIndexed());
}
function rod(boxes, a, b, r) {   // a square rod from a to b
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); if (L < 1e-4) return;
  const g = new THREE.BoxGeometry(r, L, r); g.translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(a[0], a[1], a[2]); boxes.push(g.toNonIndexed());
}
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
/** The plan's ladders as meshes (boat space). mats: { wood, rope } toon materials. Returns a group named 'tw-boardladders'. */
export function buildLadders(plan, mats) {
  const g = new THREE.Group(); g.name = 'tw-boardladders';
  const wood = [], rope = [];
  for (const P of plan.points) {
    const L = P.ladder; if (!L || L.own) continue;
    if (P.kind === 'transom') {   // a swim ladder: two rails and rungs, hooked over the taffrail
      const x = L.x, z = L.z, y0 = L.foot, y1 = L.top;
      for (const sx of [-0.19, 0.19]) { boxGeo(wood, 0.05, y1 - y0, 0.05, x + sx, (y0 + y1) / 2, z); rod(wood, [x + sx, y1, z], [x + sx, y1 + 0.03, z + 0.2], 0.045); }
      for (let y = y1 - 0.2; y > y0 + 0.08; y -= 0.29) boxGeo(wood, 0.38, 0.045, 0.07, x, y, z - 0.01);
    } else if (P.kind === 'side') {   // a rope ladder: two ropes over the rail, flat wooden steps between them, chocks off her side
      const x = L.x, s = P.side, z = L.z, y0 = L.foot, y1 = L.top, xin = s * (L.hb - 0.05);
      for (const dz of [-0.21, 0.21]) { rod(rope, [x, y0, z + dz], [x, y1, z + dz], 0.028); rod(rope, [x, y1, z + dz], [xin, y1 + 0.03, z + dz], 0.028); }
      for (let y = y1 - 0.25; y > y0 + 0.05; y -= 0.3) { boxGeo(wood, 0.1, 0.035, 0.48, x + s * 0.02, y, z); boxGeo(wood, 0.04, 0.05, 0.05, x - s * 0.02, y - 0.03, z - 0.17); boxGeo(wood, 0.04, 0.05, 0.05, x - s * 0.02, y - 0.03, z + 0.17); }
    } else if (P.kind === 'gangway') {   // an accommodation ladder: platform, flight, landing, handrail, brackets to her side
      const s = P.side, x0 = L.x, xo = x0 + s * 0.55, z = L.z, zb = z + L.span, yb = L.foot, yl = L.yl, W = 0.8;
      boxGeo(wood, W + 0.1, 0.06, 0.7, xo, yb, zb + 0.3);                                  // the platform at the water
      boxGeo(wood, W + 0.1, 0.06, 0.6, xo, yl, z - 0.1);                                    // the landing under the rail
      for (const dx of [-W / 2, W / 2]) rod(wood, [xo + dx, yb + 0.02, zb], [xo + dx, yl - 0.02, z + 0.2], 0.07);   // the stringers
      const n = Math.max(4, Math.round((yl - yb) / 0.22));
      for (let i = 1; i < n; i++) { const f = i / n; boxGeo(wood, W - 0.04, 0.04, 0.24, xo, lerp(yb, yl, f), lerp(zb, z + 0.2, f)); }
      const xr = xo + s * W / 2, hr = 0.9;                                                  // the outboard handrail and its stanchions
      for (const f of [0, 0.33, 0.66, 1]) rod(rope, [xr, lerp(yb, yl, f), lerp(zb, z + 0.2, f)], [xr, lerp(yb, yl, f) + hr, lerp(zb, z + 0.2, f)], 0.03);
      rod(rope, [xr, yb + hr, zb], [xr, yl + hr, z + 0.2], 0.03); rod(rope, [xr, yl + hr, z + 0.2], [xr, yl + hr, z - 0.4], 0.03);
      for (const dz of [-0.35, 0.15]) { rod(wood, [x0 - s * 0.02, yl - 0.03, z + dz], [s * (L.hb - 0.04), L.top - 0.02, z + dz], 0.06); }   // davit brackets: landing to her side
    }
  }
  if (wood.length) { const m = new THREE.Mesh(merge(wood), mats.wood); m.name = 'tw-boardladders-wood'; g.add(m); }
  if (rope.length) { const m = new THREE.Mesh(merge(rope), mats.rope); m.name = 'tw-boardladders-rope'; g.add(m); }
  return g;
}

let MATS = null;
const mats = () => (MATS ||= { wood: makeToonMaterial({ color: BOARD.WOOD, key: 'player' }), rope: makeToonMaterial({ color: BOARD.ROPE, key: 'player' }) });   // (the sloop's ladder's own program)

/** Work out the boat's plan from her model as drawn now and hang her ladders on boat.group. Returns the plan. */
export function fitBoarding(boat, model, spec = {}) {
  let { G, tierId, deck, up = {}, helmY = 0.8 } = spec;
  const old = boat.group.getObjectByName('tw-boardladders');
  if (old) { boat.group.remove(old); old.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
  boat.boarding = null; boat.boardingWant = null;
  deck = deck || (tierId === 'sloop' ? SLOOP_DECK : null); G = G || { tier: 0 };
  if (!deck) { boat.boardingWant = spec; return null; }   // (the sloop before crew.js has loaded: ensureBoarding fits her later)
  const own = boat.group.getObjectByName('tw-ladder');
  const sloopLadder = tierId === 'sloop' && own ? { z: own.position.z, y: own.position.y } : null;
  const skip = [model.captain, model.boomPivot, model.hidden, model.rig, model.jib, ...(model.extra?.booms || []).map((b) => b.pivot)];
  const plan = planBoarding({ root: model.root, G, tierId, deck, up, helm: { x: 0, z: -2.15, y: helmY }, skip, lod: [model.detail], sloopLadder });
  const g = buildLadders(plan, mats());
  for (const c of g.children) { c.castShadow = false; c.receiveShadow = false; }
  boat.group.add(g);
  boat.boarding = plan;
  return plan;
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

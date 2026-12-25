// Tidewright: walk boxes for the parts fitted on deck (Phase 14, B2-02 and B2-14).
//
// crew.js walks the crew round the deck boxes of ship.js (houses, masts, the barque's binnacle). The parts a player fits (the
// fighting chair, the storm sail locker, the bait tank, the water casks, the sea anchor, the log line, the hold's casks, the
// livewell and the ice chest) and the ketch's own stores chests had none, so you walked through them. fitDeck() measures the
// built model (the parts' tagged geometry, so a box can never drift from the drawing) and returns a copy of the deck record with
// a box for each part that stands on the walked deck, in crew.js's off-centre form { cx, hx, z0, z1, top }.
//
// It never closes the way: with the boxes the walker must still reach as far aft and as far forward as on the bare deck, and
// no part of the deck he could reach before may be shut off. A box that would do that is left out (fitDeck's `dropped`;
// tests/deck/partboxes-node.mjs checks that no legal fit-out on any boat drops one).
//
//   partBoxes(root, deck)   the boxes of the parts on the model under root (boat space), measured against the deck record
//   fitDeck(deck, root)     { deck, boxes, dropped }: deck is the same record when there is nothing to add
//   reach(deck)             the walk search: { zLo, zHi, cells, n } (tests and fitDeck)
//   deckAt(deck, x, z)      the walked height at (x, z) (the catamaran's hull decks and the drawn floor, deck.rise, included)
import { stowRest } from './stow.js';
import * as THREE from 'three';

// The tags of what stands on deck and is walked round. p2*: parts2.js; livewell, icebox: ship.js; ketchcasks: ketch.js;
// helmwheel: the ships' standing wheel, its standard and the barrel box at its foot (helmseats.js; the brigantine and the barque).
export const PART_TAGS = ['p2chair', 'p2storm', 'p2bait', 'p2casks', 'p2seaanchor', 'p2logline', 'p2chrono', 'p2hold', 'livewell', 'icebox', 'ketchcasks', 'helmwheel'];
const TAGS = new Set(PART_TAGS);
export const BOX = {
  cell: 0.1,      // m: the grid the parts' footprints and the walk search use
  pad: 0.1,       // m: a body's room round a part (as the houses have)
  onDeck: 0.5,    // a cluster whose lowest point is more than this above the deck stands on a roof or a rail: not walked into
  body: 1.6,      // only what is lower than this above the deck makes the footprint
  railGap: 0.25,  // m: a part this close to the walk edge closes the gap outboard of it: its box runs out past the rail
  lost: 0.6,      // m2: the most of the walked deck a box may cut off (slivers between boxes, a dead end beside a house)
};

const NEVER = () => false, drain = (g) => { let q; do q = g.next(); while (!q.done); return q.value; };
export const tab = (Z, A, z) => { if (z <= Z[0]) return A[0]; for (let i = 1; i < Z.length; i++) if (z <= Z[i]) return A[i - 1] + (A[i] - A[i - 1]) * (z - Z[i - 1]) / (Z[i] - Z[i - 1]); return A[A.length - 1]; };
/** The walked deck's height at (x, z): the deck table, or a catamaran's hull deck outboard of its inner edge (deck.hulls). */
export function hullRampWidth(H, z) {
  const L = H.landing;
  if (!L) return H.ramp;
  const t = Math.max(0, Math.min(1, (z - L.z0) / L.taper, (L.z1 - z) / L.taper));
  return H.ramp + (L.width - H.ramp) * t;
}
// The low cabin trunk on each of the catamaran's hulls (fleet.js catTrunk): stepped up onto and walked along. How far its top is above the
// hull's deck at (a = |x|, z): the hatch aft, the cushions, down the sloped fore end; a short ramp at its sides and after end.
function trunkRise(T, a, z) {
  if (!T || z < T.z0 - 0.16 || z > T.z1) return 0;
  const e = Math.max(0, Math.min(1, (T.w + 0.1 - Math.abs(a - T.x)) / 0.12, (z - T.z0 + 0.16) / 0.18)); if (e <= 0) return 0;
  const u = Math.min(1, (T.z1 - z) / T.slope), pad = Math.max(0, Math.min(1, (z - 1.0) / 0.08, (T.z1 - T.slope - z) / 0.08));
  const gap = 0.045 * Math.max(0, Math.min(1, (z - 0.62) / 0.06, (1.04 - z) / 0.06));   // (bare trunk between the hatch and the first cushion)
  return e * e * (3 - 2 * e) * (T.h * (0.35 + 0.65 * u * (2 - u)) + 0.05 * Math.min(1, u * u) + 0.035 * pad - gap);
}
export function deckAt(D, x, z) { return D.rise ? tableAt(D, x, z) + riseAt(D.rise, x, z) : tableAt(D, x, z); }
function tableAt(D, x, z) {
  if (D.swimOn && z < D.swim.z1 + 0.2 && Math.abs(x) < D.swim.x + 0.1) { const S = D.swim, y0 = tab(D.Z, D.Y, z), u = Math.max(0, Math.min(1, (S.z1 + 0.2 - z) / 0.42)); return y0 + (S.y - y0) * u * u * (3 - 2 * u); }   // (down the step onto her boarding platform)
  const y = tab(D.Z, D.Y, z), H = D.hulls;
  if (!H) return y;
  const xi = tab(D.Z, H.X, z), a = Math.abs(x);
  if (a >= xi) {
    const top = tab(D.Z, H.Y, z);
    if (D.holdHatches) for (const h of D.holdHatches) {
      const gap = Math.max(Math.abs(x-h.x)-0.18, Math.abs(z-h.z)-0.2, 0);
      if (gap < 0.12) return top + 0.09 * (1-gap/0.12);
    }
    return top + trunkRise(D.trunks, a, z);
  }
  const width = hullRampWidth(H, z);
  if (a > xi - width) { const t = (a - (xi - width)) / width; return y + (tab(D.Z, H.Y, z) - y) * t * t * (3 - 2 * t); }   // (a step up onto her hull, not a jump)
  const net = D.trampoline;
  if (net && z > net.start && z < net.end && a > net.edge && a < xi-width) {
    const u = (a-net.edge)/(xi-width-net.edge), v = (z-net.start)/(net.end-net.start);
    return y - 0.023*Math.min(1,12*u,12*(1-u),20*v,20*(1-v)) - net.sag*16*u*(1-u)*v*(1-v);
  }
  return y;
}
// The floor as it is drawn over the deck table (deck.rise, measured by fitDeck): the helmsman's grating, a hatch you step onto, a cockpit
// sole that lies lower, a sheer that curves between the table's stations. A grid of heights (m over the table), read between its points.
export const FLOORS = new Set(['deck', 'cockpit', 'helmgrating', 'hatch', 'floor', 'smackpounds']);
export const RISE = { cell: 0.05, coarse: 0.1, long: 20, min: 0.006, lo: -0.12, hi: 0.23 };   // cell: m (coarse on a deck over `long` m); lo..hi: what counts as underfoot (higher is a coaming, a seat: stepped over or walked round)
function riseAt(R, x, z) {
  const u = (x - R.x0) / R.c, v = (z - R.z0) / R.c, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i > R.nx - 2 || j > R.nz - 2) return 0;
  const k = j * R.nx + i, A = R.a, f = u - i, g = v - j; return (A[k] * (1 - f) + A[k + 1] * f) * (1 - g) + (A[k + R.nx] * (1 - f) + A[k + R.nx + 1] * f) * g;
}
/** The drawn floor under root over deck record D's table: { x0, z0, c, nx, nz, a } or null where they agree. */
export const floorRise = (root, D) => drain(floorRiseSteps(root, D));
function* floorRiseSteps(root, D, due = NEVER) {
  const c = D.zmax - D.zmin > RISE.long ? RISE.coarse : RISE.cell, w = Math.ceil(Math.max(...D.W) / c), x0 = -w * c, nx = 2 * w + 1, z0 = D.zmin - 2 * c, nz = Math.ceil((D.zmax - D.zmin) / c) + 5, a = new Float32Array(nx * nz).fill(-9);
  const T = new Float32Array(nz); if (!D.hulls) for (let j = 0; j < nz; j++) T[j] = tab(D.Z, D.Y, z0 + j * c);
  const pts = yield* partPointsSteps(root, FLOORS, due);
  for (const t of Object.keys(pts)) { const P = pts[t];
    for (let q = 0, m0 = 0; q + 8 < P.length; q += 9) {
      if (++m0 % 32 === 0 && due()) yield;
      const ax = P[q], ay = P[q + 1], az = P[q + 2], bx = P[q + 3] - ax, by = P[q + 4] - ay, bz = P[q + 5] - az, ex = P[q + 6] - ax, ey = P[q + 7] - ay, ez = P[q + 8] - az;
      const n = bz * ex - bx * ez; if (Math.abs(n) < 1e-7 || Math.abs(n) < 0.8 * Math.hypot(by * ez - bz * ey, n, bx * ey - by * ex)) continue;   // (a wall, or a sliver)
      const j1 = Math.min(nz - 1, Math.floor((az + Math.max(0, bz, ez) - z0) / c + 1e-4)), i1 = Math.min(nx - 1, Math.floor((ax + Math.max(0, bx, ex) - x0) / c + 1e-4));
      for (let j = Math.max(0, Math.ceil((az + Math.min(0, bz, ez) - z0) / c - 1e-4)); j <= j1; j++) for (let i = Math.max(0, Math.ceil((ax + Math.min(0, bx, ex) - x0) / c - 1e-4)); i <= i1; i++) {
        const px = x0 + i * c - ax, pz = z0 + j * c - az, l = (pz * ex - px * ez) / n, m = (bz * px - bx * pz) / n; if (l < -1e-4 || m < -1e-4 || l + m > 1.0002) continue;
        const h = ay + l * by + m * ey - (D.hulls ? tableAt(D, px + ax, pz + az) : T[j]), k = j * nx + i; if (h > RISE.lo && h < RISE.hi && h > a[k]) a[k] = h;
      }
    } }
  for (let k = 0; k < a.length; k++) if (a[k] < (D.hulls ? 0 : -8) || Math.abs(a[k]) < RISE.min) a[k] = 0;   // (the catamaran's table has her ramps up onto the hulls: only what lies on it is added)
  // Only a floor broad enough for a foot counts (a coaming, a cleat's bed, a batten does not lift you): what is narrower than 2 r + 1 cells goes.
  if (due()) yield;
  const r = c < 0.07 ? 2 : 1, tmp = new Float32Array(a.length), run = (src, dst, step, f) => { for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, p = step === 1 ? i : j, n = step === 1 ? nx : nz; let v = src[k]; for (let d = -r; d <= r; d++) if (p + d >= 0 && p + d < n) v = f(v, src[k + d * step]); dst[k] = v; } };
  const up = a.map((v) => Math.max(0, v)); run(up, tmp, 1, Math.min); if (due()) yield; run(tmp, up, nx, Math.min); if (due()) yield; run(up, tmp, 1, Math.max); if (due()) yield; run(tmp, up, nx, Math.max); if (due()) yield;
  let any = false; for (let k = 0; k < a.length; k++) { if (a[k] > 0) a[k] = Math.min(a[k], up[k]); if (Math.abs(a[k]) >= RISE.min) any = true; }
  return any ? { x0, z0, c, nx, nz, a } : null;
}
const walkW = (D, z) => Math.max(0.05, tab(D.Z, D.W, z) - 0.1);   // crew.js constrain's rail

function takePoints(P, k, e, M, a) { for (; k < e; k++) { _pv.fromBufferAttribute(P, k).applyMatrix4(M); a.push(_pv.x, _pv.y, _pv.z); } }
const _pv = new THREE.Vector3();
/** Every triangle of the tagged parts under root, in root's space: { tag: [x, y, z, x, y, z, x, y, z, ...] } (the meshes are not indexed). */
export const partPoints = (root, tags = TAGS) => drain(partPointsSteps(root, tags));
function* partPointsSteps(root, tags, due = NEVER) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), out = {};
  const all = []; root.traverse((o) => { if (o.isMesh && o.geometry && o.userData.parts && o.userData.parts.length) all.push([o, new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)]); });   // (where each is, now: the boat moves on while this waits)
  for (const [o, M] of all) {
    const ps = o.userData.parts;
    let any = false; for (let i = 0; i < ps.length; i++) if (tags.has(ps[i][0])) { any = true; break; }
    if (!any) continue;
    const P = o.geometry.attributes.position;
    for (let i = 0; i < ps.length; i++) {
      const n = ps[i][0]; if (!tags.has(n)) continue;
      const e = i + 1 < ps.length ? ps[i + 1][1] : P.count, a = out[n] || (out[n] = []);
      for (let k = ps[i][1]; k < e; k += 2000) { takePoints(P, k, Math.min(e, k + 2000), M, a); if (due()) yield; }
    }
  }
  return out;
}

/** The walk boxes of the parts on the model under root, measured against deck record D: [{ cx, hx, z0, z1, top, part }]. */
export const partBoxes = (root, D, tags = TAGS) => drain(partBoxesSteps(root, D, tags));
export function* partBoxesSteps(root, D, tags = TAGS, due = NEVER) {
  if (root.userData.stow) stowRest(root.userData.stow);
  const pts = yield* partPointsSteps(root, tags, due), out = [], C = BOX.cell;
  for (const tag of Object.keys(pts).sort()) {
    const a = pts[tag], cells = new Map();
    for (let i = 0; i + 8 < a.length; i += 9) {
      if (i % 576 === 0 && due()) yield;
      // the footprint on a grid, triangle by triangle: each cell keeps its extent and its lowest point over the deck
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, lo = Infinity, top = -Infinity;
      for (let k = i; k < i + 9; k += 3) {
        const x = a[k], y = a[k + 1], z = a[k + 2], rel = y - deckAt(D, x, z);
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; if (rel < lo) lo = rel; if (y > top) top = y;
      }
      if (lo > BOX.body) continue;
      for (let ix = Math.floor(x0 / C); ix <= Math.floor(x1 / C); ix++) for (let iz = Math.floor(z0 / C); iz <= Math.floor(z1 / C); iz++) {
        const key = ix + ',' + iz, cx0 = Math.max(x0, ix * C), cx1 = Math.min(x1, (ix + 1) * C), cz0 = Math.max(z0, iz * C), cz1 = Math.min(z1, (iz + 1) * C);
        let c = cells.get(key);
        if (!c) cells.set(key, c = { ix, iz, x0: cx0, x1: cx1, z0: cz0, z1: cz1, lo, top, seen: false });
        else { if (cx0 < c.x0) c.x0 = cx0; if (cx1 > c.x1) c.x1 = cx1; if (cz0 < c.z0) c.z0 = cz0; if (cz1 > c.z1) c.z1 = cz1; if (lo < c.lo) c.lo = lo; if (top > c.top) c.top = top; }
      }
    }
    for (const c0 of cells.values()) {   // the clusters: cells within two of each other (a tank and its lid, two casks side by side)
      if (c0.seen) continue;
      if (due()) yield;
      c0.seen = true; const q = [c0], g = { x0: c0.x0, x1: c0.x1, z0: c0.z0, z1: c0.z1, lo: c0.lo, top: c0.top };
      while (q.length) {
        const c = q.pop();
        for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
          const n = cells.get((c.ix + dx) + ',' + (c.iz + dz)); if (!n || n.seen) continue;
          n.seen = true; q.push(n);
          g.x0 = Math.min(g.x0, n.x0); g.x1 = Math.max(g.x1, n.x1); g.z0 = Math.min(g.z0, n.z0); g.z1 = Math.max(g.z1, n.z1); g.lo = Math.min(g.lo, n.lo); g.top = Math.max(g.top, n.top);
        }
      }
      if (g.lo > BOX.onDeck) continue;   // on a roof, a rail or a rack: not in the way
      const zc = (g.z0 + g.z1) / 2; if (zc < D.zmin - 0.3 || zc > D.zmax + 0.3) continue;   // (past the ends of the walked deck)
      let x0 = g.x0 - BOX.pad, x1 = g.x1 + BOX.pad;
      // Close to the rail: no sliver outboard of it, and a walker is never pushed out over the side (crew.js pushes by the nearest edge).
      let lim = Infinity; for (let z = g.z0; z <= g.z1 + 1e-6; z += C / 2) lim = Math.min(lim, walkW(D, z));
      // (out past the rail by more than half its length: crew.js then never finds the outboard edge the nearest one)
      const past = lim + 0.3 + (g.z1 - g.z0 + 2 * BOX.pad) / 2;
      if (x1 > 0 && lim - x1 < BOX.railGap) x1 = Math.max(x1, past);
      if (x0 < 0 && lim + x0 < BOX.railGap) x0 = Math.min(x0, -past);
      out.push({ cx: +((x0 + x1) / 2).toFixed(3), hx: +((x1 - x0) / 2).toFixed(3), z0: +(g.z0 - BOX.pad).toFixed(3), z1: +(g.z1 + BOX.pad).toFixed(3), top: +(g.top + 0.05).toFixed(3), w: +(g.x1 - g.x0).toFixed(3), part: tag });
    }
  }
  return out;
}

/** Deck D's cells inside the rail and each one's distance from the start: the same whatever boxes stand on it (fitBoxesSteps asks many times). */
function gridOf(D, start = { x: 0.45, z: -1.95 }) {
  const C = BOX.cell, nx = Math.ceil(Math.max(...D.W) / C), cols = 2 * nx + 1, z0 = D.zmin, nz = Math.floor((D.zmax - D.zmin) / C + 1e-6) + 1, bare = new Uint8Array(cols * nz), dist = new Float64Array(cols * nz);
  for (let j = 0; j < nz; j++) { const w = walkW(D, z0 + j * C); for (let i = -nx; i <= nx; i++) if (Math.abs(i * C) <= w) { bare[j * cols + i + nx] = 1; dist[j * cols + i + nx] = Math.hypot(i * C - start.x, z0 + j * C - start.z); } }
  return { nx, cols, z0, nz, bare, dist };
}
/** The walk search over deck D on BOX.cell, from the free cell nearest the helm's side, 4 ways: { zLo, zHi, n, seen, free, nx }.
 *  A cell is free as crew.js constrain leaves its centre where it is: inside the rail, in no box. */
export function reach(D, start = { x: 0.45, z: -1.95 }, grid = gridOf(D, start)) {
  const C = BOX.cell, { nx, cols, z0, nz, dist } = grid, free = grid.bare.slice(), B = D.boxes || [];
  for (const b of B) {   // (each box clears the cells whose centres are strictly inside it)
    const xa = b.cx !== undefined ? b.cx - b.hx : -b.x, xb = b.cx !== undefined ? b.cx + b.hx : b.x;
    for (let j = Math.max(0, Math.floor((b.z0 - z0) / C)); j < nz && z0 + j * C < b.z1; j++) { const z = z0 + j * C; if (!(z > b.z0)) continue;
      for (let i = Math.max(-nx, Math.floor(xa / C)); i <= nx && i * C < xb; i++) if (i * C > xa) free[j * cols + i + nx] = 0; }
  }
  const out = { zLo: Infinity, zHi: -Infinity, n: 0, seen: new Uint8Array(cols * nz), free, nx };
  let s = -1; for (let k = 0; k < free.length; k++) if (free[k] && (s < 0 || dist[k] < dist[s])) s = k;
  if (s < 0) return out;
  const q = [s]; out.seen[s] = 1;
  while (q.length) {
    const k = q.pop(), j = (k / cols) | 0, i = k - j * cols, z = z0 + j * C;
    if (z < out.zLo) out.zLo = z; if (z > out.zHi) out.zHi = z; out.n++;
    if (i > 0 && free[k - 1] && !out.seen[k - 1]) { out.seen[k - 1] = 1; q.push(k - 1); }
    if (i < cols - 1 && free[k + 1] && !out.seen[k + 1]) { out.seen[k + 1] = 1; q.push(k + 1); }
    if (j > 0 && free[k - cols] && !out.seen[k - cols]) { out.seen[k - cols] = 1; q.push(k - cols); }
    if (j < nz - 1 && free[k + cols] && !out.seen[k + cols]) { out.seen[k + cols] = 1; q.push(k + cols); }
  }
  return out;
}
const withBoxes = (D, boxes) => ({ ...D, boxes: (D.boxes || []).concat(boxes) });
// Does deck D2 still let the walker everywhere the bare deck R0 did (ends within a cell, at most BOX.lost m2 shut off)?
function keepsWay(R0, D2, grid) {
  const R = reach(D2, undefined, grid), C = BOX.cell;
  if (R.zLo > R0.zLo + C + 1e-6 || R.zHi < R0.zHi - C - 1e-6) return false;
  let lost = 0;   // (the same grid: same zmin, zmax and widths)
  for (let k = 0; k < R0.seen.length; k++) if (R0.seen[k] && !R.seen[k] && R.free[k]) lost++;
  return lost * C * C <= BOX.lost;
}

/** The deck to walk with the parts on the model under root: { deck, boxes, dropped }. deck is D itself when nothing is added. */
export const fitDeck = (D, root, tags = TAGS) => drain(fitDeckSteps(D, root, tags));
// The same a little at a time (shipyard.js, while her next parts are built beside the boat): yields wherever due() says the time is up.
export function* fitDeckSteps(D, root, tags = TAGS, due = NEVER) {
  if (!D || !root) return { deck: D, boxes: [], dropped: [] };
  if (D.swim && !D.swimOn) { let on = false; root.traverse((o) => { if (!on && o.isMesh && o.userData.parts) on = o.userData.parts.some((p) => p[0] === 'platform'); }); if (on) D = { ...D, swimOn: true }; }   // (a boarding platform she is fitted with: walked onto)
  const boxes = yield* partBoxesSteps(root, D, D.gear ? new Set([...tags, ...D.gear]) : tags, due);   // (gear: what else this hull has the room to walk round)
  const fit = yield* fitBoxesSteps(D, boxes, due); if (due()) yield; const rise = yield* floorRiseSteps(root, D, due);
  return rise ? { ...fit, deck: { ...fit.deck, rise } } : fit;
}
// Box b as measured, then drawn in step by step: its ends and the side(s) you pass it on. A box run out past the rail keeps that side.
const SQUEEZE = [[0, 0], [0.05, 0.05], [0.1, 0.1], [0.1, 0.2], [0.15, 0.3], [0.2, 0.4], [0.25, 0.5], [0.3, 0.6]];
function squeezes(b) {
  const xa = b.cx - b.hx, xb = b.cx + b.hx, out = [], w = b.w ?? 2 * b.hx - 2 * BOX.pad, rail = 2 * b.hx > w + 2 * BOX.pad + 0.01 ? Math.sign(b.cx) : 0, dz = b.z1 - b.z0 - 2 * BOX.pad;
  for (const [ez, ex] of SQUEEZE) {
    const mz = Math.min(ez, BOX.pad + dz * 0.33), mx = Math.min(ex, BOX.pad + w * (rail ? 0.45 : 0.33)), x0 = xa + (rail > 0 || !rail ? mx : 0), x1 = xb - (rail < 0 || !rail ? mx : 0);
    if (x1 - x0 < 0.1 || b.z1 - b.z0 - 2 * mz < 0.1) break;
    out.push(ex || ez ? { ...b, cx: +((x0 + x1) / 2).toFixed(3), hx: +((x1 - x0) / 2).toFixed(3), z0: +(b.z0 + mz).toFixed(3), z1: +(b.z1 - mz).toFixed(3) } : b);
  }
  return out;
}
/** The same from boxes already measured (tests: every legal fit-out from each part's own boxes). */
export const fitBoxes = (D, boxes) => drain(fitBoxesSteps(D, boxes));
function* fitBoxesSteps(D, boxes, due = NEVER) {
  if (!boxes.length) return { deck: D, boxes: [], dropped: [] };
  const grid = gridOf(D); if (due()) yield; const R0 = reach(D, undefined, grid); if (due()) yield;
  if (keepsWay(R0, withBoxes(D, boxes), grid)) return { deck: withBoxes(D, boxes), boxes, dropped: [] };
  // (tight on the smaller boats with their decks full: the walker squeezes past instead of through. The largest first; a box that would
  // shut the way is drawn in, first by the body's room round it, then from the side you pass on, never past its middle)
  const kept = [], dropped = [];
  for (const b of boxes.slice().sort((p, q) => q.hx * (q.z1 - q.z0) - p.hx * (p.z1 - p.z0))) {
    let fit = null;
    for (const s of squeezes(b)) { if (due()) yield; if (keepsWay(R0, withBoxes(D, kept.concat(s)), grid)) { fit = s; break; } }
    if (fit) kept.push(fit); else dropped.push(b);
  }
  return { deck: withBoxes(D, kept), boxes: kept, dropped };
}

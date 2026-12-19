// Phase 14 (B2): the boat parts' own geometry, read from the built model in node (no browser). Shared by tests/boats/parts2-node.mjs.
//   build(tier, up)   refits the model with the parts in `up` and returns { G, tris } (tris: tag -> flat [x,y,z, x,y,z, x,y,z, ...] in boat space)
//   boxOf(arr)        the bounding box of a tag's triangles
//   hitsAt(T, x, z)   every surface height a vertical line at (x, z) meets: [[y, tag], ...], top down
//   walkway(G, T, keys, c)   can a walker with c metres of clear width get from the cockpit past every house and mast on the deck record?
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const { refitBoatModel, RIG } = await import('../../ship.js');
export const Y = await import('../../shipyard.js');
export const P2 = await import('../../parts2.js');
export { RIG };
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model;
/** The highest level of upgrade k that is for sale. */
export const saleMax = (k) => Y.UPGRADES[k].levels.filter((L) => !L.rare).length;
/** Every part that fits this tier, at level lv (capped at its sale maximum). */
export function allAt(tier, lv) { const up = {}; for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Math.min(lv, saleMax(k)); return up; }

export function build(tier, up) {
  refitBoatModel(model, ocean.look, Y.specOf(Y.cleanYard({ tier, owned: [tier], up, look: {}, name: 'Sea Otter' }), 0));
  boat.group.position.set(0, 0, 0); boat.group.rotation.set(0, 0, 0); boat.group.updateMatrixWorld(true);
  const tris = {}, v = new THREE.Vector3();
  boat.group.traverse((o) => {
    if (!o.isMesh || !o.userData.parts) return;
    let p = o, vis = true; while (p) { if (!p.visible) vis = false; p = p.parent; } if (!vis) return;
    const P = o.userData.parts, pos = o.geometry.attributes.position, idx = o.geometry.index; if (idx) return;
    for (let i = 0; i < P.length; i++) {
      const [name, s] = P[i], e = i + 1 < P.length ? P[i + 1][1] : pos.count, arr = (tris[name] ||= []);
      for (let j = s - (s % 3); j + 2 < e; j += 3) for (let k = 0; k < 3; k++) { v.fromBufferAttribute(pos, j + k).applyMatrix4(o.matrixWorld); arr.push(v.x, v.y, v.z); }
    }
  });
  return { G: RIG[tier], tris };
}
export function boxOf(a) {
  const q = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 };
  for (let i = 0; i < a.length; i += 3) { q.x0 = Math.min(q.x0, a[i]); q.x1 = Math.max(q.x1, a[i]); q.y0 = Math.min(q.y0, a[i + 1]); q.y1 = Math.max(q.y1, a[i + 1]); q.z0 = Math.min(q.z0, a[i + 2]); q.z1 = Math.max(q.z1, a[i + 2]); }
  return q;
}
export function hitsAt(T, x, z, skip = () => false) {
  const out = [];
  for (const [name, a] of Object.entries(T)) {
    if (skip(name)) continue;
    for (let i = 0; i + 8 < a.length; i += 9) {
      const ax = a[i], az = a[i + 2], bx = a[i + 3], bz = a[i + 5], cx = a[i + 6], cz = a[i + 8];
      const d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (Math.abs(d) < 1e-9) continue;
      const w1 = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / d, w2 = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / d;
      if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
      out.push([a[i + 1] + w1 * (a[i + 4] - a[i + 1]) + w2 * (a[i + 7] - a[i + 1]), name]);
    }
  }
  return out.sort((p, q) => q[0] - p[0]);
}
const lerpOf = (D, z, arr) => { const Z = D.Z; if (z <= Z[0]) return arr[0]; for (let i = 1; i < Z.length; i++) if (z <= Z[i]) return arr[i - 1] + (arr[i] - arr[i - 1]) * (z - Z[i - 1]) / (Z[i] - Z[i - 1]); return arr[arr.length - 1]; };
export const deckW = (D, z) => lerpOf(D, z, D.W), deckYAt = (D, z) => lerpOf(D, z, D.Y);

// The walkway. A grid of 2 cm cells over the deck record as crew.js constrain() walks it: inside W - 0.1, outside every house and
// mast box (those already carry 0.1 m of margin). A part blocks the cells under any of its triangles that stand between 8 cm and
// 1.7 m over the deck there (what a walker would walk into; anything higher he passes under), grown by the same 0.1 m margin.
// Every free cell then has a clearance d (its distance to the nearest blocked cell), and the clear width of a way is 2 d + 0.2 m
// at its narrowest (the margins put back: the width between the solid things on either side).
// The way runs along the side decks: from 0.3 m abaft the after end of the first house (the cockpit's forward end) to the foredeck,
// forward of the foremast (of every box on a boat with no mast box, the sloop). The cockpit itself is not judged here.
const CELL = 0.02, MARGIN = 0.1;
export function blockedGrid(G, T, keys) {
  const D = G.deck, nx = Math.ceil((2 * Math.max(...D.W) + 0.4) / CELL), x0 = -nx * CELL / 2, z0 = D.zmin, nz = Math.ceil((D.zmax - D.zmin) / CELL) + 1;
  const free = new Uint8Array(nx * nz), part = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) { const z = z0 + j * CELL, w = Math.max(0.05, deckW(D, z) - 0.1);
    for (let i = 0; i < nx; i++) { const x = x0 + (i + 0.5) * CELL;
      let ok = Math.abs(x) <= w;
      for (const B of D.boxes || []) if (ok && (B.cx !== undefined ? Math.abs(x - B.cx) < B.hx : Math.abs(x) < B.x) && z > B.z0 && z < B.z1) ok = false;
      free[j * nx + i] = ok ? 1 : 0; } }
  const mark = (x, z) => { const i = Math.floor((x - x0) / CELL), j = Math.round((z - z0) / CELL); if (i >= 0 && i < nx && j >= 0 && j < nz) part[j * nx + i] = 1; };
  for (const k of keys) { const a = T[k]; if (!a) continue;
    for (let t = 0; t + 8 < a.length; t += 9) {
      const ys = [a[t + 1], a[t + 4], a[t + 7]], zc = (a[t + 2] + a[t + 5] + a[t + 8]) / 3, dk = deckYAt(D, zc);
      if (Math.max(...ys) < dk + 0.08 || Math.min(...ys) > dk + 1.7) continue;
      const xs = [a[t], a[t + 3], a[t + 6]], zs = [a[t + 2], a[t + 5], a[t + 8]];
      for (let s = 0; s < 3; s++) mark(xs[s], zs[s]);
      const xa = Math.min(...xs), xb = Math.max(...xs), za = Math.min(...zs), zb = Math.max(...zs);
      const d = (xs[1] - xs[0]) * (zs[2] - zs[0]) - (xs[2] - xs[0]) * (zs[1] - zs[0]);
      for (let z = za; z <= zb + 1e-9; z += CELL / 2) for (let x = xa; x <= xb + 1e-9; x += CELL / 2) {
        if (Math.abs(d) < 1e-9) { mark(x, z); continue; }   // seen edge on: its line
        const w1 = ((x - xs[0]) * (zs[2] - zs[0]) - (xs[2] - xs[0]) * (z - zs[0])) / d, w2 = ((xs[1] - xs[0]) * (z - zs[0]) - (x - xs[0]) * (zs[1] - zs[0])) / d;
        if (w1 >= -0.02 && w2 >= -0.02 && w1 + w2 <= 1.02) mark(x, z); } } }
  const dist = distance(part, nx, nz);   // grow the parts by the margin
  for (let q = 0; q < free.length; q++) if (dist[q] <= MARGIN + 1e-6) free[q] = 0;
  return { free, nx, nz, x0, z0, d: distance(free.map((v) => 1 - v), nx, nz) };
}
// Distance (m) from each cell to the nearest set cell of `solid` (two-pass chamfer 3-4, about 2% off Euclid).
function distance(solid, nx, nz) {
  const INF = 1e9, d = new Float64Array(nx * nz); for (let q = 0; q < d.length; q++) d[q] = solid[q] ? 0 : INF;
  const a = CELL, b = CELL * Math.SQRT2;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; let v = d[q];
    if (i > 0) v = Math.min(v, d[q - 1] + a); if (j > 0) { v = Math.min(v, d[q - nx] + a); if (i > 0) v = Math.min(v, d[q - nx - 1] + b); if (i < nx - 1) v = Math.min(v, d[q - nx + 1] + b); } d[q] = v; }
  for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { const q = j * nx + i; let v = d[q];
    if (i < nx - 1) v = Math.min(v, d[q + 1] + a); if (j < nz - 1) { v = Math.min(v, d[q + nx] + a); if (i < nx - 1) v = Math.min(v, d[q + nx + 1] + b); if (i > 0) v = Math.min(v, d[q + nx - 1] + b); } d[q] = v; }
  return d;
}
function reaches(G, grid, dmin) {
  const { d, nx, nz, z0 } = grid, D = G.deck;
  const masts = (D.boxes || []).filter((B) => B.x !== undefined && B.x <= 0.25), goalOf = masts.length ? masts : D.boxes || [];
  const zGoal = Math.min(D.zmax, Math.max(...goalOf.map((B) => B.z1)) + 0.1), jGoal = Math.min(nz - 1, Math.round((zGoal - z0) / CELL));
  const houses = (D.boxes || []).filter((B) => B.x !== undefined && B.x > 0.25), zStart = Math.max(D.zmin, (houses.length ? Math.min(...houses.map((B) => B.z0)) : D.zmin) - 0.3);
  const j0 = Math.round((zStart - z0) / CELL), seen = new Uint8Array(nx * nz), Q = [];
  for (let j = j0; j < Math.min(nz, j0 + 5); j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (d[q] >= dmin) { seen[q] = 1; Q.push(q); } }
  while (Q.length) { const q = Q.pop(), i = q % nx, j = (q - i) / nx; if (j >= jGoal) return true;
    for (const p of [i + 1 < nx ? q + 1 : -1, i > 0 ? q - 1 : -1, j + 1 < nz ? q + nx : -1, j > j0 ? q - nx : -1]) if (p >= 0 && !seen[p] && d[p] >= dmin) { seen[p] = 1; Q.push(p); } }
  return false;
}
/** The clear width (m) of the widest way along the side decks to the foredeck, to 2 cm; 0 when there is none. */
export function clearWidth(G, grid) {
  if (!reaches(G, grid, CELL * 0.5)) return 0;
  let lo = CELL * 0.5, hi = 2;
  while (hi - lo > 0.005) { const m = (lo + hi) / 2; if (reaches(G, grid, m)) lo = m; else hi = m; }
  return +(2 * lo + 2 * MARGIN).toFixed(2);
}
/** Both grids' free cells (a cell is free only where it is free in both). */
export const andGrid = (a, b) => { const free = a.free.map((v, i) => v & b.free[i]); return { ...a, free, d: distanceOfFree(free, a.nx, a.nz) }; };
const distanceOfFree = (free, nx, nz) => distance(free.map((v) => 1 - v), nx, nz);

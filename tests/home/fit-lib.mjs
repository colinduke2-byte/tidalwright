// Fit and collision checks on merged building geometry (node, no browser), used by fit-node.mjs.
//   looseParts(pos, H, gap)        parts (triangles that share corners) in clusters that touch neither the ground nor anything standing on it
//   openWalls(pos, H, boxes, obs)  upright faces at body height that no collider covers: [{ x, z, area }], by part
import { Vector3 } from 'three';
const key = (x, y, z) => Math.round(x * 500) + ',' + Math.round(y * 500) + ',' + Math.round(z * 500);
export function parts(pos) {   // triangles sharing a corner (to 2 mm) are one part
  const n = pos.length / 9, par = Array.from({ length: n }, (_, i) => i), f = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }, m = new Map();
  for (let i = 0; i < n; i++) for (let v = 0; v < 3; v++) { const o = i * 9 + v * 3, k = key(pos[o], pos[o + 1], pos[o + 2]), j = m.get(k); if (j == null) m.set(k, i); else par[f(i)] = f(j); }
  const G = new Map(); for (let i = 0; i < n; i++) { const r = f(i); if (!G.has(r)) G.set(r, []); G.get(r).push(i); }
  return [...G.values()].map((T) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const i of T) for (let v = 0; v < 9; v++) { const a = v % 3, q = pos[i * 9 + v]; lo[a] = Math.min(lo[a], q); hi[a] = Math.max(hi[a], q); } return { T, lo, hi }; });
}
export function looseParts(pos, H, gap = 0.06) {
  const P = parts(pos), held = new Uint8Array(P.length), q = [];
  P.forEach((p, i) => {   // on the ground: some corner at or below it (or under water level where the bed is deep and it reaches the bed)
    for (const t of p.T) for (let v = 0; v < 3; v++) { const o = t * 9 + v * 3; if (pos[o + 1] <= H(pos[o], pos[o + 2]) + 0.12) { if (!held[i]) { held[i] = 1; q.push(i); } return; } } });
  // two parts touch when a triangle of one comes within `gap` of a triangle of the other: by triangle boxes in a coarse grid
  const cell = 0.5, grid = new Map(), tb = (t) => { const o = t * 9, a = [0, 1, 2].map((k) => Math.min(pos[o + k], pos[o + 3 + k], pos[o + 6 + k]) - gap / 2), b = [0, 1, 2].map((k) => Math.max(pos[o + k], pos[o + 3 + k], pos[o + 6 + k]) + gap / 2); return [a, b]; };
  const own = new Int32Array(pos.length / 9), B = []; P.forEach((p, i) => { for (const t of p.T) own[t] = i; }); for (let t = 0; t < own.length; t++) B[t] = tb(t);
  const each = (t, fn) => { const [a, b] = B[t]; for (let x = Math.floor(a[0] / cell); x <= Math.floor(b[0] / cell); x++) for (let y = Math.floor(a[1] / cell); y <= Math.floor(b[1] / cell); y++) for (let z = Math.floor(a[2] / cell); z <= Math.floor(b[2] / cell); z++) fn(x + ',' + y + ',' + z); };
  for (let t = 0; t < own.length; t++) each(t, (k) => { if (!grid.has(k)) grid.set(k, []); grid.get(k).push(t); });
  while (q.length) { const i = q.pop(); for (const t of P[i].T) each(t, (k) => { for (const u of grid.get(k)) { const j = own[u]; if (held[j]) continue; const [a, b] = B[t], [c, d] = B[u]; if (a[0] <= d[0] && c[0] <= b[0] && a[1] <= d[1] && c[1] <= b[1] && a[2] <= d[2] && c[2] <= b[2]) { held[j] = 1; q.push(j); } } }); }
  return P.filter((_, i) => !held[i]).map((p) => ({ x: (p.lo[0] + p.hi[0]) / 2, y: (p.lo[1] + p.hi[1]) / 2, z: (p.lo[2] + p.hi[2]) / 2, size: p.hi.map((v, k) => v - p.lo[k]), above: p.lo[1] - H((p.lo[0] + p.hi[0]) / 2, (p.lo[2] + p.hi[2]) / 2) }));
}
export function openWalls(pos, H, boxes, obs, o = {}) {
  const pad = o.pad ?? 0.3, out = new Map(), a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), e = new Vector3(), P = parts(pos), own = new Int32Array(pos.length / 9); P.forEach((p, i) => { for (const t of p.T) own[t] = i; });
  const covered = (x, z) => boxes.some((B) => { const cs = Math.cos(B.rot), s = Math.sin(B.rot), dx = x - B.x, dz = z - B.z; return Math.abs(dx * cs - dz * s) <= B.hw + pad && Math.abs(dx * s + dz * cs) <= B.hd + pad; }) || obs.some((q) => Math.hypot(q.x - x, q.z - z) <= q.r + pad);
  const floor = o.floor || H;   // what the walker stands on there
  for (let t = 0; t < own.length; t++) {
    const i = t * 9; a.fromArray(pos, i); b.fromArray(pos, i + 3); c.fromArray(pos, i + 6); n.crossVectors(e.copy(b).sub(a), c.clone().sub(a)); const A = n.length() / 2; if (A < 0.01 || Math.abs(n.y) / (2 * A) > 0.4) continue;
    const k = Math.min(12, Math.ceil(Math.sqrt(A / 0.04))); let open = 0, all = 0, sx = 0, sz = 0;
    for (let u = 0; u < k; u++) for (let v = 0; v < k - u; v++) { const p = (u + 0.33) / k, q = (v + 0.33) / k, x = a.x + (b.x - a.x) * p + (c.x - a.x) * q, y = a.y + (b.y - a.y) * p + (c.y - a.y) * q, z = a.z + (b.z - a.z) * p + (c.z - a.z) * q; all++; const g = floor(x, z); if (y > g + 0.5 && y < g + 1.5 && !covered(x, z)) { open++; sx += x; sz += z; } }
    if (open) { const r = out.get(own[t]) || { area: 0, sx: 0, sz: 0, n: 0 }; r.area += A * open / all; r.sx += sx; r.sz += sz; r.n += open; out.set(own[t], r); }
  }
  return [...out.values()].map((r) => ({ area: r.area, x: r.sx / r.n, z: r.sz / r.n })).filter((r) => r.area > (o.min ?? 0.25)).sort((p, q) => q.area - p.area);
}

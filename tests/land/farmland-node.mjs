// The home islands' worked land (farmland.js and the islands-extra/land-*.js plans), without a browser:
//   node --import ./tests/reef/register.mjs tests/land/farmland-node.mjs [island,...]
//  1. the models: every farmland prop builds inside its triangle allowance, its far look-alike is lighter;
//  2. each plan on its island's real ground: plots above the tide line and not too steep, plots that do not overlap one another, buildings on
//     ground level enough for their plinth and off the plots' walls, props on land, everything off the island's own keep-clear ground (town, docks,
//     carvings, outposts, landmarks), named trails run exactly where they ran without the plan;
//  3. the built island: walls stand on the ground, no plant grows in a plot, every closed plot can be walked into, footpaths are dry, start and
//     end joined to something (a landing, a trail, a path, a building, a gate or a landmark), and no steeper than a walker climbs;
//  4. the cost: what the plan adds to the island's near group, against ADD_TRIS and ADD_CALLS.
import * as THREE from 'three';
import * as S from '../../shore.js';
import * as F from '../../farmland.js';
import * as T from '../../trails.js';
import '../../flora.js';
import { ISLANDS } from '../../atlas.js';
import { CARVINGS } from '../../carvings.js';
import { SITES, findSite } from '../../outposts.js';
import { NESTS } from '../../nestclimb.js';
import { DIVE } from '../../cliffdive.js';
import { makeToonMaterial } from '../../shared.js';
import { mulberry, segDist } from '../../islands/common.js';
export const ADD_TRIS = 260000, ADD_CALLS = 34;   // near-group totals with every instance at full detail; the view budget itself is tests/perf/views.mjs
let bad = 0; const fail = (m) => { console.log('  FAIL ' + m); bad++; };
const only = (process.argv[2] || '').split(',').filter(Boolean);
const MAXT = { 'field-wall': 260, 'field-wallb': 220, 'field-rail': 60, woodpile: 480, 'field-hedge': 180, 'crop-maize': 260, 'crop-cane': 260, 'crop-greens': 110, 'crop-yams': 180, 'crop-beans': 220, 'crop-banana': 260, 'crop-fruit': 420, 'crop-stook': 110 };
console.log('models');
for (const [key, d] of Object.entries(F.LAND_PROPS)) {
  const n = S.libGeo(key).tris, far = d[3] ? d[3]() : null, ft = far ? far.attributes.position.count / 3 : 0; if (n > (MAXT[key] ?? 420)) fail(`${key}: ${n} triangles`); if (far && ft > n * 0.6) fail(`${key}: far look-alike ${ft} of ${n}`);
  if (d[1] === 'sway' && !S.libGeo(key).geo.attributes.aSway) fail(`${key}: no sway`); console.log(`  ${key.padEnd(13)} ${n}${far ? ', far ' + ft : ''}`);
}
for (const [k, D] of Object.entries(F.BUILD)) { const b = new S.Builder(1); D.draw(F.frameAt(b, 0, 0, 0, 0), {}, mulberry(5), ['#ddd', '#ccc', '#eee'].map((c) => new THREE.Color(c))); if (b.tris > 1900 || !b.pos.every(Number.isFinite)) fail(`${k}: ${b.tris} triangles`); console.log(`  ${k.padEnd(13)} ${b.tris}`); }
const quadOf = (b, pad) => { const [w, d] = b.size || F.BUILD[b.kind].size, c = Math.cos(b.ry || 0), s = Math.sin(b.ry || 0); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const lx = i * (w / 2 + pad), lz = j * (d / 2 + pad); return [b.x + lx * c + lz * s, b.z - lx * s + lz * c]; }); };
async function buildIt(I, plan) {
  F.LANDS.delete(I.id); T.LAND_PATHS.delete(I.id); if (plan) F.registerLand(I.id, plan);
  const mod = await import(`../../islands/${I.kind}.js`); let K = null, snap = null; HOOK = (k) => { K = k; snap = new Map([...k.sc.items].map(([a, l]) => [a, l.slice()])); };
  const res = S.runToEnd(mod.build(I, { makeToonMaterial, THREE, groundAt: null, rng: mulberry(I.seed * 7919 + 13), shore: S, budget: { ms: 6 } }));
  return { K, snap, res, trails: (T.LIVE.get(I.id) || []).slice(), foot: (T.FOOTPATHS.get(I.id) || []).slice(), stats: res.stats.near, boxes: res.boxes };
}
let HOOK = null; S.onFinishIsland(function* (k) { HOOK?.(k); });
for (const [id, plan] of [...F.LANDS]) {
  if (only.length && !only.includes(id)) continue;
  const fields = plan.fields || [], blds = plan.buildings || [], paths = plan.paths || [], props = plan.props || [];
  console.log(`${id}: ${fields.length} plots, ${blds.length} buildings, ${paths.length} paths, ${props.length} props`);
  if (!fields.length && !blds.length && !paths.length && !props.length) continue;
  const I = ISLANDS.find((i) => i.id === id), bare = await buildIt(I, null); bare.res.dispose(); const R = await buildIt(I, plan), H = R.K.H, K = R.K;
  // 2. the plan on the ground
  for (const f of fields) {
    let lo = Infinity, hi = -Infinity, st = 0, n = 0, steep = 0; const xs = f.pts.map((p) => p[0]), zs = f.pts.map((p) => p[1]);
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 2) for (let z = Math.min(...zs); z <= Math.max(...zs); z += 2) if (F.inPoly(f.pts, x, z)) {
      const h = H(x, z), s = S.slopeAt(H, x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); st += s; n++; if (s > 0.5) steep++; if (K.floraClear && K.floraClear(x, z, 0) && !f.inTown) { fail(`${f.id}: (${x.toFixed(0)}, ${z.toFixed(0)}) is on ground the island keeps clear`); break; }
    }
    for (const [x, z] of f.pts) lo = Math.min(lo, H(x, z));
    if (lo < 1.0) fail(`${f.id}: runs down to ${lo.toFixed(2)} m, under the tide line's reach`); if (st / n > 0.32) fail(`${f.id}: mean slope ${(st / n).toFixed(2)}`); if (steep > n * 0.06) fail(`${f.id}: ${steep} of ${n} samples steeper than 0.5`);
    if (f.crop && !F.CROPS[f.crop]) fail(`${f.id}: no crop ${f.crop}`); if (f.ground && !F.GROUND[f.ground]) fail(`${f.id}: no ground ${f.ground}`);
    const kinds = Array.isArray(f.edge) ? f.edge : Array(f.pts.length).fill(f.edge); if (kinds.length !== f.pts.length) fail(`${f.id}: ${kinds.length} edges for ${f.pts.length} sides`); if (kinds.every(Boolean) && !(f.gates || []).length) fail(`${f.id}: closed on every side with no gate`);
    for (const g of fields) if (g !== f) for (const [x, z] of f.pts) if (F.inPoly(g.pts, x, z) && F.edgeDist(g.pts, x, z) > 0.6) fail(`${f.id}: corner (${x}, ${z}) lies inside ${g.id}`);
    for (const tr of R.trails) { let k = 0; for (const [x, z] of tr.pts) if (F.inPoly(f.pts, x, z) && F.edgeDist(f.pts, x, z) > 1) k++; if (k && f.crop) fail(`${f.id}: the trail ${tr.id} runs through its crop`); }
  }
  for (const b of blds) {
    const D = F.BUILD[b.kind]; if (!D) { fail(`no building ${b.kind}`); continue; } const q = quadOf(b, 0), hs = [...q.map(([x, z]) => H(x, z)), H(b.x, b.z)], gap = Math.max(...hs) - Math.min(...hs);
    if (Math.min(...hs) < 1.0) fail(`${b.kind} (${b.x}, ${b.z}): ground at ${Math.min(...hs).toFixed(2)} m`); if (gap > 1.15) fail(`${b.kind} (${b.x}, ${b.z}): ${gap.toFixed(2)} m of fall under it`);
    if (!b.inTown && K.floraClear && K.floraClear(b.x, b.z, 0)) fail(`${b.kind} (${b.x}, ${b.z}): on ground the island keeps clear`);
    for (const f of fields) for (let e = 0; e < f.pts.length; e++) { if (!(Array.isArray(f.edge) ? f.edge[e] : f.edge)) continue; const a = f.pts[e], c = f.pts[(e + 1) % f.pts.length], P = quadOf(b, 0.1); if (P.some(([x, z]) => segDist(x, z, ...a, ...c, [0, 0]) < 0.3) || segDist(b.x, b.z, ...a, ...c, [0, 0]) < 1) fail(`${b.kind} (${b.x}, ${b.z}) stands on ${f.id}'s boundary`); }
    for (const o of blds) if (o !== b && Math.hypot(o.x - b.x, o.z - b.z) < 2.5) fail(`${b.kind} and ${o.kind} at (${b.x}, ${b.z}) overlap`);
    for (const tr of [...R.trails, ...R.foot]) if (quadOf(b, 0.2).some(([x, z]) => T.distToTrail(tr, x, z) < T.TRAIL.hw) || T.distToTrail(tr, b.x, b.z) < 1.2) fail(`${b.kind} (${b.x}, ${b.z}) stands on ${tr.id}`);
  }
  for (const p of props) { if (!(H(p.x, p.z) > 0.5)) fail(`prop ${p.key} (${p.x}, ${p.z}) at ${H(p.x, p.z)?.toFixed(2)} m`); try { S.libGeo(p.key); } catch { fail(`no prop ${p.key}`); } }
  // fixed places: carved stones, outpost sites, docks, landmarks
  const spots = [...CARVINGS.filter((c) => Math.hypot(c.site.x - I.x, c.site.z - I.z) < I.r * 1.4).map((c) => ['the ' + c.name, c.site.x, c.site.z, 2.5]), ...R.res.docks.map((d) => ['a dock', d.x, d.z, 6])];
  for (const s of SITES) if (s.island === id) { try { const f = findSite((x, z) => H(x, z) ?? -40, I, s); if (f) spots.push([`the outpost ${s.name}`, f.hut?.x ?? f.x, f.hut?.z ?? f.z, 12]); } catch { /* needs the whole world: tests/layout covers it */ } }
  for (const n of NESTS.sites) if (n.isle === id) for (const k of ['nest', 'view', 'foot', 'feather']) spots.push([`the ${n.id} nest's ${k}`, n[k].x, n[k].z, 3]);
  for (const d of DIVE.spots) if (d.isle === id) spots.push([`the dive mark ${d.name}`, d.x, d.z, 3], ...(d.foot ? [[`the foot of ${d.name}`, d.foot.x, d.foot.z, 3]] : []));
  for (const [n, x, z, r] of spots) if (F.inLand(plan, x, z, r)) fail(`${n} (${x.toFixed(0)}, ${z.toFixed(0)}) is under the worked land`);
  // the named trails did not move
  for (const a of bare.trails) { const b = R.trails.find((t) => t.id === a.id); if (!b) fail(`trail ${a.id} is gone`); else if (a.pts.length !== b.pts.length || a.pts.some((p, i) => Math.hypot(p[0] - b.pts[i][0], p[1] - b.pts[i][1]) > 0.01)) fail(`trail ${a.id} moved`); }
  // 3. as built
  let float = 0, walls = 0, grown = 0;
  for (const [key, l] of R.snap) for (let i = 0; i < l.length; i += 13) {
    const x = l[i], y = l[i + 1], z = l[i + 2];
    if (/^field-(wall|hedge|rail)/.test(key)) { walls++; const g = H(x, z); if (y > g + 0.12 || y < g - 0.75) float++; } else if (!/^field-|^crop-/.test(key) && !props.some((p) => p.x === x && p.z === z) && fields.some((f) => F.inPoly(f.pts, x, z) && F.edgeDist(f.pts, x, z) > 0.5)) { grown++; }
  }
  if (float > walls * 0.04) fail(`${float} of ${walls} wall sections off the ground`); if (grown) fail(`${grown} plants or stones of the island's own inside the plots`);
  // every plot with a boundary: a walker (0.4 m) gets from outside its gate to its middle
  const solid = (x, z) => R.boxes.some((b) => { const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.hw + 0.4 && Math.abs(dx * s + dz * c) < b.hd + 0.4; }) || R.res.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.38);
  for (const f of fields) for (const [i, g] of (f.gates || []).entries()) { const a = f.pts[g.e], b = f.pts[(g.e + 1) % f.pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), mx = a[0] + (b[0] - a[0]) * g.t, mz = a[1] + (b[1] - a[1]) * g.t, nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L; let ok = false; for (const off of [-0.8, -0.4, 0, 0.4, 0.8]) { let clear = true; for (let s = -2.2; s <= 2.2; s += 0.2) if (solid(mx + nx * s + nz * off, mz + nz * s - nx * off)) { clear = false; break; } if (clear) ok = true; } if (!ok) fail(`${f.id}: gate ${i} is blocked`); }
  // nobody is shut in: from the middle of every plot, and beside every building, a walker finds a way 30 m clear of the plot (an open side may be a neighbour's wall)
  for (const f of fields) {
    const xs = f.pts.map((p) => p[0]), zs = f.pts.map((p) => p[1]), x0 = Math.min(...xs) - 30, z0 = Math.min(...zs) - 30, c = 0.4, nx = Math.ceil((Math.max(...xs) + 30 - x0) / c), nz = Math.ceil((Math.max(...zs) + 30 - z0) / c), seen = new Uint8Array(nx * nz);
    let st = null; for (let k = 0; k < 400 && !st; k++) { const u = (k * 0.618) % 1, v = (k * 0.7549) % 1, x = Math.min(...xs) + u * (Math.max(...xs) - Math.min(...xs)), z = Math.min(...zs) + v * (Math.max(...zs) - Math.min(...zs)); if (F.inPoly(f.pts, x, z) && F.edgeDist(f.pts, x, z) > 1 && !solid(x, z)) st = [x, z]; }
    if (!st) { if (xs.some((x, i) => i && Math.hypot(x - xs[i - 1], zs[i] - zs[i - 1]) < 2.4)) continue; fail(`${f.id}: no free ground in it`); continue; }   // (a wall drawn as a plot a metre or two deep has no inside)
    const near = R.boxes.filter((b) => b.x > x0 - 15 && b.x < x0 + nx * c + 15 && b.z > z0 - 15 && b.z < z0 + nz * c + 15), obs = R.res.obstacles.filter((o) => o.x > x0 - 5 && o.x < x0 + nx * c + 5 && o.z > z0 - 5 && o.z < z0 + nz * c + 5);
    for (const b of near) { const co = Math.cos(b.rot || 0), si = Math.sin(b.rot || 0), e = b.hw + b.hd + 1; for (let i = Math.max(0, ((b.x - e - x0) / c) | 0); i < Math.min(nx, (b.x + e - x0) / c); i++) for (let j = Math.max(0, ((b.z - e - z0) / c) | 0); j < Math.min(nz, (b.z + e - z0) / c); j++) { const dx = x0 + i * c - b.x, dz = z0 + j * c - b.z; if (Math.abs(dx * co - dz * si) < b.hw + 0.35 && Math.abs(dx * si + dz * co) < b.hd + 0.35) seen[j * nx + i] = 2; } }
    for (const o of obs) { const e = o.r + 0.35; for (let i = Math.max(0, ((o.x - e - x0) / c) | 0); i < Math.min(nx, (o.x + e - x0) / c); i++) for (let j = Math.max(0, ((o.z - e - z0) / c) | 0); j < Math.min(nz, (o.z + e - z0) / c); j++) if ((x0 + i * c - o.x) ** 2 + (z0 + j * c - o.z) ** 2 < e * e) seen[j * nx + i] = 2; }
    const q = [(((st[1] - z0) / c) | 0) * nx + (((st[0] - x0) / c) | 0)]; let out = false; seen[q[0]] = 1;
    while (q.length && !out) { const k = q.pop(), i = k % nx, j = (k / nx) | 0; if (i < 2 || j < 2 || i > nx - 3 || j > nz - 3) { out = true; break; } for (const d of [1, -1, nx, -nx]) if (!seen[k + d]) { seen[k + d] = 1; q.push(k + d); } }
    if (!out) fail(`${f.id}: shut in, no way out for a walker`);
  }
  // paths
  const ends = [...R.res.docks.map((d) => [d.x, d.z, 26]), ...R.res.landmarks.map((l) => [l.x, l.z, 16]), ...blds.map((b) => [b.x, b.z, 9]), ...(plan.yards || []).map((y) => [y.x, y.z, y.r + 2]), ...(plan.joins || []).map((j) => [j[0], j[1], j[2] || 6]), ...fields.flatMap((f) => (f.gates || []).map((g) => { const a = f.pts[g.e], b = f.pts[(g.e + 1) % f.pts.length]; return [a[0] + (b[0] - a[0]) * g.t, a[1] + (b[1] - a[1]) * g.t, 6]; }))];
  for (const p of R.foot) {
    let len = 0, steep = 0, wet = 0, block = 0; for (let i = 1; i < p.pts.length; i++) { const d = Math.hypot(p.pts[i][0] - p.pts[i - 1][0], p.pts[i][1] - p.pts[i - 1][1]) || 1; len += d; if (Math.abs(p.ys[i] - p.ys[i - 1]) / d > 0.6) steep++; if (p.ys[i] < 0.6) wet++; if (solid(...p.pts[i])) block++; }
    if (steep > p.pts.length * 0.04) fail(`${p.id}: ${steep} of ${p.pts.length} steps steeper than 0.6`); if (wet > 2) fail(`${p.id}: ${wet} points under 0.6 m`); if (block) fail(`${p.id}: blocked at ${block} points`);
    for (const e of [p.pts[0], p.pts[p.pts.length - 1]]) if (!ends.some(([x, z, r]) => Math.hypot(x - e[0], z - e[1]) < r) && ![...R.trails, ...R.foot].some((o) => o !== p && T.distToTrail(o, ...e) < 3)) fail(`${p.id}: its end (${e.map((v) => v.toFixed(0))}) leads nowhere`);
    console.log(`  path ${p.id}: ${len.toFixed(0)} m`);
  }
  const dT = R.stats.tris - bare.stats.tris, dC = R.stats.calls - bare.stats.calls;
  console.log(`  near group ${bare.stats.tris} -> ${R.stats.tris} triangles, ${bare.stats.calls} -> ${R.stats.calls} calls`); if (dT > ADD_TRIS) fail(`adds ${dT} triangles (allowance ${ADD_TRIS})`); if (dC > ADD_CALLS) fail(`adds ${dC} draw calls (allowance ${ADD_CALLS})`);
  // the island's own colour function carries the plan (near tiles, far tiles and the chart read it)
  const shp = (await import(`../../islands/${I.kind}.js`)).shape(I), c = new THREE.Color(), q = new THREE.Color(); const f0 = fields[0];
  if (f0) { const m = f0.pts.reduce((a, p) => [a[0] + p[0] / f0.pts.length, a[1] + p[1] / f0.pts.length], [0, 0]); shp.color(m[0], m[1], H(...m), 1, c); q.copy(c); F.landPaint(plan)(m[0], m[1], H(...m), 1, q); if (Math.abs(c.r - q.r) + Math.abs(c.g - q.g) + Math.abs(c.b - q.b) > 0.12) fail("the island's ground colour does not show the plots (landPaint is not wired into its shape's color)"); }
  R.res.dispose();
}
console.log(bad ? `FAIL (${bad})` : 'PASS'); process.exit(bad ? 1 : 0);

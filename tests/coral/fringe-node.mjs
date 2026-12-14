// The home fringing reef's outline (Phase 9, workstream D), node only: the west reef must not end in a rectangle
// (ragged ends along the shore, a fore reef that shortens toward them) and must not grow in cost.
// Run from the repo root: node --import ./tests/reef/register.mjs tests/coral/fringe-node.mjs
import * as THREE from 'three';
const { createWorld } = await import('../../world.js');
const { ISLANDS } = await import('../../atlas.js');
const C = await import('../../corals.js');
const w = createWorld(new THREE.Scene());
let bad = 0; const fail = (m) => { bad++; process.exitCode = 1; console.log('FAIL', m); };
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1.78, 0.5, 2000);
const corals = C.createCoralReefs({ scene, world: w, camera: cam, islands: ISLANDS, budgetMs: 50, home: true });
const site = corals.sites.find((s) => s.id === 'home-fringe');
for (let f = 0; f < 4000 && site.state !== 'in'; f++) corals.update(1 / 60, f / 60, { x: site.x, z: site.z });
if (site.state !== 'in') { fail('home fringe never built'); process.exit(); }
const R = site.reef.stats, F = site.features.flat, L = 52;
// before this work (main 3b1a5ca): items 1521, rockTris 15300
console.log('home fringe: items', R.items, 'rockTris', R.rockTris, 'domes', R.domes);
if (R.items > 1521) fail('more coral items than before');
if (R.rockTris > 15300) fail('more rock triangles than before');
// outline from the coral items: seaward distance s and along-shore u from the reef flat marker
const pts = [];
for (const key in site.reef.items) for (const list of site.reef.items[key]) for (const it of list) {
  if (key === 'grass') continue;
  const dx = it.x - F.x, dz = it.z - F.z;
  pts.push({ s: dx * F.nx + dz * F.nz + 7, u: Math.abs(dx * F.nz - dz * F.nx) });
}
const reachAt = (s0, s1) => { const us = pts.filter((p) => p.s >= s0 && p.s < s1).map((p) => p.u).sort((a, b) => a - b); return us.length ? us[Math.floor(us.length * 0.97)] : 0; };
const inner = reachAt(10, 22), outer = reachAt(44, 62);
const corner = pts.filter((p) => p.u > 0.92 * L && p.s > 42).length;
console.log('along-shore reach (97th pct): crest', inner.toFixed(1), 'm, outer fore reef', outer.toFixed(1), 'm; items in the outer corners', corner);
if (!(outer < 0.9 * L)) fail('the outer fore reef runs the full length of the reef (rectangular outline)');
if (corner > 3) fail('coral fills the outer corners of the old rectangle');
console.log(bad ? bad + ' failed' : 'fringe: all good');
process.exit();

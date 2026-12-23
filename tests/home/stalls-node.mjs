// The islands' trade counters (island-stalls.js): node --import ./tests/zone/on-index.mjs tests/home/stalls-node.mjs [--out=sheet.png] [--night] [--only=cays] [--boxes]
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { mkState, mkPlayer } from './stand-in.mjs';
import { render, sheet, groundTris, colliderTris } from './render-lib.mjs';
import { W, ISLANDS } from '../layout/world-node.mjs';
const IS = await import('../../island-stalls.js'), O = await import('../../outposts.js'), Kit = await import('../../town-kit.js');
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${x !== '' ? `  [${x}]` : ''}`); };
const arg = (k) => { const a = process.argv.find((s) => s.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : ''; }, night = process.argv.includes('--night');
const G = (x, z) => W.groundAt(x, z), sites = [];
for (const S of O.SITES) { const P = O.placeSite(G, ISLANDS.find((i) => i.id === S.island), S); if (P) sites.push({ ...S, ...P }); }
const counters = sites.filter((s) => s.island !== 'kelprock').map((s) => ({ market: s.island, it: true, x: s.x + (s.hut.x - s.x) * 0.4, z: s.z + (s.hut.z - s.z) * 0.4, seg: [s.x, s.z, s.x, s.z] })), moved = {};
const scene = new THREE.Scene(), w = { groundAt: G, boxesNear: () => [], obstaclesNear: () => [] };
const api = IS.createIslandStalls({ scene, world: w, state: mkState(), player: mkPlayer(), trade: { counters, moveCounter: (m, x, z) => { moved[m] = [x, z]; } }, outposts: { sites } });
for (let i = 0; i < 2000 && api.stalls.length < counters.length; i++) api.update(0.1, 0, { x: 0, z: 0 });   // (a ring of places a frame, one counter at a time)
api.stalls.sort((a, b) => a.n - b.n);
ok('each of the five islands with a counter has room for its stall', api.stalls.length === 5, api.stalls.map((q) => q.id).join(' '));
ok('nothing is drawn far away', scene.children[0].children.length === 0);
const cells = [], only = arg('only');
for (const q of api.stalls) {
  const S = q.S, s = sites.find((p) => p.island === q.id), K = Kit.makeKit(G), I = IS.drawStall(K, q.id, S), n = K.solid.pos.length / 9;
  const slope = S.hi - S.lo, dj = Math.hypot(S.x - s.x, S.z - s.z);
  ok(`${q.id}: near the landing, on fairly level dry ground`, dj < 32 && slope <= 1.5 && S.lo > 0.8, `${dj.toFixed(1)} m from the jetty root, ${slope.toFixed(2)} m of slope, ${n} triangles, ${K.glow.pos.length / 9} at night`);
  ok(`${q.id}: under 6,000 triangles`, n < 6000, n);
  ok(`${q.id}: the counter is reached from in front`, Math.hypot(moved[q.id][0] - S.front.x, moved[q.id][1] - S.front.z) < 1e-9 && I.boxes === undefined && !I.some((b) => inside(b, S.front.x, S.front.z, 0.3)));
  const steps = O.OUTPOST_STEPS.map((x) => x.id), C2 = O.outpostColliders(s, steps, G);
  ok(`${q.id}: clear of a finished outpost`, !C2.boxes.some((b) => corners(I[0]).some(([x, z]) => inside(b, x, z, 0.1)) || corners(b).some(([x, z]) => inside(I[0], x, z, 0.1))) && !C2.obs.some((o) => I.some((b) => inside(b, o.x, o.z, o.r))));
  let nan = 0; for (const v of K.solid.pos) if (!Number.isFinite(v)) nan++; for (const v of K.solid.col) if (!Number.isFinite(v)) nan++; ok(`${q.id}: no broken vertices`, nan === 0, nan);
  if (arg('out') && (!only || only === q.id)) {
    const geo = O.buildOutpostGeometry(s, ['jetty', 'hut'], G), T = [...groundTris(G, S.x, S.z, 34, 0.5), { kind: 'solid', pos: K.solid.pos, col: K.solid.col }, { kind: 'glow', pos: K.glow.pos, col: K.glow.col, lit: K.glow.lit }, { kind: 'solid', front: true, pos: geo.attributes.position.array, col: geo.attributes.color.array }, ...(process.argv.includes('--boxes') ? [colliderTris(G, I, [])] : [])];
    for (const [b, d, up] of [[0.45, 6.2, 1.9], [-0.9, 7, 2.6], [2.7, 6.5, 2.8]]) { const e = [S.x + Math.sin(S.ry + b) * d, 0, S.z + Math.cos(S.ry + b) * d]; e[1] = Math.max(S.y + up, G(e[0], e[2]) + 1.5); cells.push(render({ tris: T, w: 520, h: 360, eye: e, at: [S.x, S.y + 1.2, S.z], night })); }
  }
}
function corners(b) { const c = Math.cos(b.rot), s = Math.sin(b.rot); return [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([i, j]) => [b.x + i * b.hw * c + j * b.hd * s, b.z - i * b.hw * s + j * b.hd * c]); }
function inside(b, x, z, r) { const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.hw + r && Math.abs(dx * s + dz * c) < b.hd + r; }
// ---- close by: one mesh, then the keeper (he is made in slices of about 1 ms, one an update: hence up to 120 of them)
{ const q = api.stalls[0], f = { x: q.S.x + 5, z: q.S.z }; for (let i = 0; i < 12 || (i < 120 && !q.rig); i++) { api.update(0.5, i * 0.5, f); await new Promise((r) => setTimeout(r, 30)); }
  let meshes = 0; scene.traverse((o) => { if (o.isMesh && o.visible) meshes++; }); ok('close by it is one mesh and one keeper, by day', !!q.mesh && !!q.rig && meshes <= 3, `${meshes} meshes with the lamps' and the keeper's`);
  ok('solid to walk into', w.boxesNear(q.S.x, q.S.z, 1).length > 0); api.update(0.5, 9, { x: 0, z: 0 }); ok('hidden again from far off', !q.mesh.visible && !q.rig.root.visible); }
// ---- a tree that turns up later (the island's own planting streams in): the stall moves off it
{ const q = api.stalls[1], x0 = q.S.x, z0 = q.S.z; w.obstaclesNear = (x, z, r) => (Math.hypot(x - x0, z - z0) < r + 1 ? [{ x: x0, z: z0, r: 0.5 }] : []); for (let i = 0; i < 4 || (i < 200 && !(q.mesh && q.S.x !== x0)); i++) api.update(0.5, i, { x: x0 + 4, z: z0 });
  ok('a stall moves off a tree that streams in later, and its counter with it', Math.hypot(q.S.x - x0, q.S.z - z0) > 1.2 && moved[q.id][0] === q.S.front.x && !!q.mesh); }
if (arg('out')) writeFileSync(arg('out'), sheet(cells, 3));
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);

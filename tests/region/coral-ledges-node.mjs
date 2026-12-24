// The relief of the coral chain's walls (regions/coral/ledges.js), node only:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-ledges-node.mjs
// Pure and seeded; ledges on a wall and none on a flat; the wreck's ring stays clear; each lies in the face (its back in the rock, its lip out in the water);
// drawn within its caps and few triangles on the chain's own walls; its slab is solid, and no more once the region goes.
import { register } from 'node:module'; register('../ship/hooks.mjs', import.meta.url);
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${i ? '  ' + i : ''}`); if (!c) fails++; };
const THREE = await import('three'), { ledgesAt, installLedges, onLedge, LEDGES } = await import('../../regions/coral/ledges.js'), { gardenWarm } = await import('../../regions/coral/garden.js'), { materialOf } = await import('../../regions/coral/growth.js');
const wall = (x) => -20 - 1.3 * x, wall2 = (x) => -20 - 1.3 * x, gather = (g, cl) => { const L = []; for (let i = -1; i < 4; i++) for (let j = -6; j < 6; j++) L.push(...ledgesAt(g, i, j, cl)); return L; };
const A = gather(wall), B = gather(wall2); ok('the same wall has the same ledges every time', A.length > 30 && A.length === B.length && A.every((l, i) => l.x === B[i].x && l.w === B[i].w && l.cave === B[i].cave), `${A.length} ledges, ${A.filter((l) => l.cave).length} of them caves`);
ok('none on a flat, none in the shallows', !gather(() => -20).length && A.every((l) => l.y <= LEDGES.top)); ok('the wreck\'s ring stays clear', !gather((x) => -20 - 1.3 * x, () => true).length);
ok('each sits on the face, its top out over the water', A.every((l) => { const p = onLedge(l, 0, 0.9); return Math.abs(l.y - wall(l.x)) < 1e-6 && p[1] > wall(p[0]) + 1 && l.ox > 0.99; }));
const { createField } = await import('../../terrain.js'), { default: P } = await import('../../regions/coral/region.js'), PLAN = await import('../../regions/coral/reefs.js');
const mods = {}; for (const I of P.atlas.islands) mods[I.kind] = await P.kinds[I.kind](); const G = createField({ kinds: mods, islands: P.atlas.islands, seabed: P.seabed, zones: P.atlas.zones, mods: false }).groundAt;
for (const [zone, id, n] of [['coral-wall', 'blue-edge-4', 12], ['coral-ringwater-reef', 'lagoon-1', 0]]) {
  const s = PLAN.ZONES[zone].sites().find((q) => q.id === id), y = G(s.x, s.z), scene = new THREE.Scene(), camera = { position: new THREE.Vector3(s.x, y + 5, s.z) }, world = { groundAt: G }, I = installLedges({ scene, camera, world });
  let ms = 0; for (let i = 0; i < 90; i++) { const t = performance.now(); I.update(); if (i > 8) ms = Math.max(ms, performance.now() - t); }
  ok(`${id}: ${n ? 'ledges in sight' : 'a lagoon has no wall'}, under 14 000 triangles, four draws at most`, (n ? I.stats.shown >= n : I.stats.shown === 0) && I.stats.tris < 14000, `${I.stats.shown} ledges, ${I.stats.tris} triangles; slowest frame ${ms.toFixed(1)} ms`);
  if (n) { const F = I.face(), ps = F.root.children; ok(`${id}: the face is cut into beds, the nearest patches finely, under 75 000 triangles in all`, F.stats.patches > 8 && F.stats.fine > 0 && F.stats.fine < 9 && F.stats.tris < 75000 && ps.every((m) => m.geometry.attributes.position.array.every(Number.isFinite)), `${F.stats.patches} patches near`); }
  camera.position.y = 3; I.update(); if (n) ok(`${id}: nor the face`, !I.face().root.visible); const g = scene.getObjectByName('coral-ledges'); ok(`${id}: not drawn from the deck`, !g || !g.visible);
  if (n) { let hit = 0, all = 0, bad = 0; for (let a = -3; a < 3; a++) for (let b = -3; b < 3; b++) for (const l of ledgesAt(G, Math.floor(s.x / LEDGES.cell) + a, Math.floor(s.z / LEDGES.cell) + b)) { all++; const q = onLedge(l, 0.1, 0.6), p = new THREE.Vector3(q[0], q[1] - 0.12 * l.H, q[2]), p0 = p.clone(); if (world.reefCollide(p, 0.45)) hit++; if (!(p.distanceTo(p0) < 5)) bad++; } ok(`${id}: their rock is solid, and lets go by a short way`, all > 3 && hit === all && !bad, `${hit} of ${all}`); }
  I.dispose(); ok(`${id}: gone when the region goes`, !scene.getObjectByName('coral-ledges') && !scene.getObjectByName('coral-face') && !world.reefCollide(new THREE.Vector3(s.x, y, s.z), 0.4));
}
ok('drawn with a program that is on the warm list', gardenWarm().some((m) => m.material === materialOf('head')));
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

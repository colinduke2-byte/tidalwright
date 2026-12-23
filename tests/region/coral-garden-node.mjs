// The corals, fans and sea grass close round a diver in the coral chain (regions/coral/garden.js), node only:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-garden-node.mjs
// Pure and seeded; nothing above the water; a wall carries fans, the lagoon's sand has grass; the wreck's ring stays clear; every kind is drawn within
// its cap and the triangles of a dive stay small on the chain's own ground; not drawn from above the water, and gone when the region goes.
import { register } from 'node:module'; register('../ship/hooks.mjs', import.meta.url);
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${i ? '  ' + i : ''}`); if (!c) fails++; };
const THREE = await import('three'), { gardenPlan, installGarden, GARDEN, gardenWarm } = await import('../../regions/coral/garden.js');
const steep = (x) => -14 - 0.8 * x, flat = () => -9, gather = (g, n = 14, cl) => { const L = []; for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) L.push(...gardenPlan(g, i, j, cl)); return L; };
const A = gardenPlan(steep, 1, 2), B = gardenPlan(steep, 1, 2); ok('the same cell is the same every time', A.length === B.length && A.every((o, i) => o.k === B[i].k && o.m.equals(B[i].m)));
const shore = (x) => -0.4 * x, S = gather(shore), hi = Math.max(...S.map((o) => o.y)); ok('nothing on ground above 1.9 m deep', S.length > 50 && hi < -1.9, `highest ${hi.toFixed(2)} m, ${S.length} things`);
const F9 = gather(flat), count = (L, k) => L.filter((o) => o.k === k).length; ok('the flat has grass, tables, heads and thickets', ['grass', 'table', 'head', 'stag'].every((k) => count(F9, k) > 20), ['grass', 'table', 'head', 'stag'].map((k) => k + ' ' + count(F9, k)).join(', '));
const wall = (x) => -14 - 0.8 * (((x % 40) + 40) % 40), W = gather(wall); ok('a wall carries fans and whips', count(W, 'fan') > 100 && count(W, 'whip') > 40, `${count(W, 'fan')} fans, ${count(W, 'whip')} whips`);
ok('no bad numbers', [...S, ...W, ...F9].every((o) => o.m.elements.every(Number.isFinite)));
ok('the wreck\'s ring stays clear', gather(flat, 5, (x, z) => Math.hypot(x, z) < 200).length === 0);
const { createField } = await import('../../terrain.js'), { default: P } = await import('../../regions/coral/region.js'), PLAN = await import('../../regions/coral/reefs.js');
const mods = {}; for (const I of P.atlas.islands) mods[I.kind] = await P.kinds[I.kind](); const G = createField({ kinds: mods, islands: P.atlas.islands, seabed: P.seabed, zones: P.atlas.zones, mods: false }).groundAt;
for (const [zone, id] of [['coral-wall', 'blue-edge-4'], ['coral-longreef', 'back-reef--1800'], ['coral-ringwater-reef', 'lagoon-1'], ['coral-ringwater-reef', 'ringwater-wall-0.3']]) {
  const s = PLAN.ZONES[zone].sites().find((q) => q.id === id), y = G(s.x, s.z), scene = new THREE.Scene(), camera = { position: new THREE.Vector3(s.x, Math.min(-2, y + 4), s.z) }, I = installGarden({ scene, camera, world: { groundAt: G } });
  let ms = 0, n = 0; for (let i = 0; i < 70; i++) { const t = performance.now(); I.update(); const d = performance.now() - t; if (i > 6) { ms = Math.max(ms, d); if (d > 4) n++; } }
  const g = scene.getObjectByName('coral-garden'); ok(`${id}: drawn, each kind within its cap, under 90 000 triangles`, g.visible && I.stats.shown > 20 && I.stats.tris < 90000 && g.children.every((m) => m.count <= GARDEN.cap[m.name.slice(13)]), `ground ${y.toFixed(1)} m, ${I.stats.shown} things, ${Math.round(I.stats.tris)} triangles; slowest frame ${ms.toFixed(1)} ms, ${n} over 4 ms; ${g.children.map((m) => m.name.slice(13) + ' ' + m.count).join(', ')}`);
  camera.position.y = 2; I.update(); ok(`${id}: not drawn from above the water`, !g.visible); I.dispose(); ok(`${id}: gone when the region goes`, !scene.getObjectByName('coral-garden'));
}
ok('its programs are on the warm list', gardenWarm().length === 2);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

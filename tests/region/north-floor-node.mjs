// The north's sea floor life (regions/north/floor.js), node only:
//   node --import ./tests/zone/on-index.mjs tests/region/north-floor-node.mjs
// Pure and seeded; nothing above the water or floating off the ground; hard ground is richer than flat; every kind is drawn within its cap, nothing
// out of the water; and the triangles of a dive stay small.
import { register } from 'node:module'; register('../ship/hooks.mjs', import.meta.url);
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${i ? '  ' + i : ''}`); if (!c) fails++; };
const THREE = await import('three'), { floorPlan, installFloor, FLOOR, floorWarm } = await import('../../regions/north/floor.js');
const steep = (x) => -14 - 0.7 * x, flat = () => -12, gather = (g, n = 12) => { const L = []; for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) L.push(...floorPlan(g, i, j)); return L; };
const A = floorPlan(steep, 1, 2), B = floorPlan(steep, 1, 2); ok('the same cell is the same every time', A.length === B.length && A.every((o, i) => o.k === B[i].k && o.m.equals(B[i].m)));
const shore = (x) => -0.4 * x, S = gather(shore), hi = Math.max(...S.map((o) => o.y)); ok('nothing on ground above 1.5 m deep', S.length > 50 && hi < -0.2, `highest ${hi.toFixed(2)} m, ${S.length} things`);
const off = Math.max(...gather(flat).map((o) => Math.abs(o.y + 12))); ok('all of it stands on the floor or on a boulder', off < 2.4, off.toFixed(2));
const wall = (x, z) => -14 - 0.7 * (x % 40), nW = gather(wall).length, nF = gather(flat).length; ok('a wall carries more than the flat', nW > nF * 1.2, `${nW} against ${nF}`);
ok('no bad numbers', S.every((o) => o.m.elements.every(Number.isFinite)));
const scene = new THREE.Scene(), camera = { position: new THREE.Vector3(8, -10, 0) }, F = installFloor({ scene, camera, world: { groundAt: wall } });
let ms = 0; for (let i = 0; i < 60; i++) { const t = performance.now(); F.update(); ms = Math.max(ms, i > 2 ? performance.now() - t : 0); }
const g = scene.getObjectByName('north-floor'); ok('drawn under water, each kind within its cap', g.visible && F.stats.shown > 150 && g.children.every((m) => m.count <= FLOOR.cap[m.name.slice(12)]), `${F.stats.shown} things, ${Math.round(F.stats.tris)} triangles, ${g.children.length} draw calls, longest frame ${ms.toFixed(1)} ms`);
ok('under 60000 triangles', F.stats.tris < 60000); camera.position.y = 2; F.update(); ok('not drawn from above the water', !g.visible); F.dispose(); ok('and gone when the region goes', !scene.getObjectByName('north-floor'));
ok('the weed is on the warm list', floorWarm().length === 1);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

// The small growth round a walker (groundlife.js), in node on the game's own ground.
//   node --import ./tests/zone/on-index.mjs tests/land/groundlife-node.mjs        prints PASS / FAIL lines, exits 1 on a failure
// Checks: what the rule grows by the ground's colour; the same cell gives the same plants; nothing under the waterline, on a marked way, in a
// collider or on a drawn floor; the ring stays inside its caps, five draws and its triangle budget; it goes at sea, on a clear and under water.
import * as THREE from 'three';
const { W } = await import('../layout/world-node.mjs'), { ISLANDS } = await import('../../atlas.js'), GL = await import('../../groundlife.js'), { frameBudget } = await import('../../lod.js'), { FOOTPATHS, LIVE, distToTrail, TRAIL } = await import('../../trails.js');
let fails = 0; const ok = (c, t, d) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + t + (d === undefined ? '' : ' : ' + JSON.stringify(d))); };
{
  const C = (h) => new THREE.Color(h), turf = GL.growth(C('#7fb85a'), 5, 0.1, {}), sand = GL.growth(C('#ecd9a6'), 3, 0.05, {}), rock = GL.growth(C('#7d7a76'), 9, 0.2, {}), steep = GL.growth(C('#7fb85a'), 5, 1.1, {});
  ok(turf.grass > 0.7 && sand.grass < 0.2 && rock.grass < turf.grass * 0.6, 'turf bears grass, sand and bare rock hardly any', [turf.grass, sand.grass, rock.grass].map((v) => +v.toFixed(2)));
  ok(rock.stone > turf.stone && steep.grass === 0 && steep.flower === 0, 'rock bears stones, a steep face nothing green');
}
const L = GL.createGroundLife({ world: W, parent: new THREE.Scene() }), S = GL.LIFE.cell, bad = { wet: 0, way: 0, solid: 0, floor: 0 }; let n = 0, cells = 0, same = true;
for (const I of ISLANDS) for (let a = 0; a < 40; a++) {
  const r = I.r * 0.85 * Math.sqrt(a / 40), i = Math.floor((I.x + Math.sin(a * 2.4) * r) / S), j = Math.floor((I.z + Math.cos(a * 2.4) * r) / S), c = L.make(i, j); cells++;
  if (a % 8 === 0) same &&= JSON.stringify(L.make(i, j)) === JSON.stringify(c);
  for (const k of ['tuft', 'weed', 'flower', 'stone']) for (let q = 0; q < c[k].length; q += 11) {
    const x = c[k][q], y = c[k][q + 1], z = c[k][q + 2]; n++; if (y < GL.LIFE.minH) bad.wet++;
    for (const m of [LIVE, FOOTPATHS]) for (const l of m.values()) for (const T of l) if (distToTrail(T, x, z) < TRAIL.hw - 0.12) bad.way++;
    if ((W.obstaclesNear(x, z, 0.1) || []).some((o) => !o.bush && Math.hypot(o.x - x, o.z - z) < o.r)) bad.solid++;
    if (W.walkHeight(x, z) > W.groundAt(x, z) + 0.06) bad.floor++;
  }
}
ok(n > 2000, 'it grows on the islands', { cells, plants: n }); ok(!bad.wet && !bad.way && !bad.solid && !bad.floor, 'none in the water, on a way, in a collider or on a floor', bad); ok(same, 'the same ground bears the same plants every time');
{
  const at = ISLANDS.find((i) => i.id === 'cliffs'); let f = null; for (let a = 0; a < 200 && !f; a++) { const x = at.x + Math.sin(a) * a * 1.5, z = at.z + Math.cos(a) * a * 1.5; if (W.groundAt(x, z) > 6) f = { x, y: W.groundAt(x, z), z }; }
  const run = (p, k = 60) => { for (let i = 0; i < k; i++) { frameBudget.begin(50); L.update(0.3, p); } }; run(f);
  const shown = Object.values(L.set).filter((m) => m.visible); ok(L.stats.plants > 300 && shown.length <= 5, 'the ring fills round a walker, five draws at most', L.stats);
  ok(Object.entries(L.set).every(([k, m]) => m.count <= GL.LIFE.cap[k]) && L.stats.tris < 160000, 'inside its caps and 160,000 triangles', L.stats.tris);
  ok(shown.every((m) => !m.castShadow && m.count > 0), 'no shadow draws');
  L.clear(); ok(Object.values(L.set).every((m) => !m.visible), 'a clear empties it'); run(f, 20); run({ x: 0, y: 0, z: 2500 }, 3); ok(Object.values(L.set).every((m) => !m.visible), 'and it is gone at sea');
  run(f, 20); run({ ...f, y: -3 }, 2); ok(Object.values(L.set).every((m) => !m.visible), 'and under water');
}
// the floor reader: a slab laid on the ground keeps growth off
{
  const g = new THREE.Scene(), flat = { groundAt: () => 2, walkHeight: () => 2, obstaclesNear: () => [], boxesNear: () => [], field: { paint: (x, z, h, ny, o) => o.set('#7fb85a') } }, slab = new THREE.Mesh(new THREE.BoxGeometry(6, 0.2, 6), new THREE.MeshBasicMaterial()); slab.position.set(5000, 2.05, 5000); g.add(slab); g.updateMatrixWorld(true);
  const M = GL.createGroundLife({ world: flat, parent: g }); for (let i = 0; i < 40; i++) { frameBudget.begin(50); M.update(0.3, { x: 5000, y: 2, z: 5000 }); }
  let on = 0; for (const m of Object.values(M.set)) for (let i = 0; i < m.count; i++) { const x = m.instanceMatrix.array[i * 16 + 12] - 5000, z = m.instanceMatrix.array[i * 16 + 14] - 5000; if (Math.abs(x) < 3 && Math.abs(z) < 3) on++; } ok(M.stats.plants > 300 && on === 0, 'nothing grows through a slab laid on the ground', { on, plants: M.stats.plants });
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

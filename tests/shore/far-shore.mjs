// The shore from afar (Phase 8, shores): node --import ./tests/zone/on-index.mjs tests/shore/far-shore.mjs
// Node only. Checks
//   1. the haze at a far island's foot (horizon.js seaBand / farHaze, the JS mirror of the shader): land at the waterline takes
//      exactly the sea's own melt, it thins smoothly with height above the SEA (no step at the eye's level, which is what cut
//      every far island off along a straight line), and the sea 2 km off keeps some water colour for a shore to stand in;
//   2. what every tile vertex near the water carries (terrain.js shoreAt): a beach where the real shore is gentle and none under
//      a cliff, the beach's own colour (black on Emberpeak, pale on the cays), surf on open shores and none in the mangroves;
//   1b. each island's own tint and low mist from afar (horizon.js ISLE_AIR), and none of it close by;
//   3. that the streamed tiles carry it (the aShore attribute) at every size the far shore is drawn on.
import { loadField } from '../geo/field.mjs';
import { ISLANDS } from '../../atlas.js';
const { T, field } = await loadField();
const { seaBand, farHaze } = await import('../../horizon.js');
const THREE = await import('three');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// ---- 1. the foot of a far island ----
for (const cam of [3, 12, 30]) for (const d of [600, 2000, 5000]) {
  const sea = seaBand(d, cam / d) * 0.97, foot = farHaze(d, 0, cam);
  ok(foot >= sea - 1e-9 && foot - sea <= 0.0301, `eye ${cam} m, ${d} m off: land at the waterline is hazed like the sea beside it (${foot.toFixed(3)})`);
  let mono = true, step = 0; for (let y = 0.5; y <= 120; y += 0.5) { const a = farHaze(d, y - 0.5, cam), b = farHaze(d, y, cam); if (b > a + 1e-12) mono = false; step = Math.max(step, a - b); }
  const rowM = d * 0.0012;   // about one screen row at this range (720 rows, 50 degree lens)
  let rowStep = 0; for (let y = 0; y <= 120; y += rowM) rowStep = Math.max(rowStep, farHaze(d, y, cam) - farHaze(d, y + rowM, cam));
  ok(mono && rowStep < 0.2, `eye ${cam} m, ${d} m off: the foot thins steadily with height, at most ${(rowStep * 100).toFixed(0)}% a screen row (no cut)`);
  ok(foot === 0 || Math.abs(farHaze(d, cam + 1, cam) / farHaze(d, cam - 1, cam) - farHaze(d, cam + 41, cam) / farHaze(d, cam + 39, cam)) < 1e-9, `eye ${cam} m, ${d} m off: nothing special happens at the eye's own level (the same falloff there as 40 m higher)`);
}
ok(seaBand(2000, 12 / 2000) < 0.4, `the sea 2 km off keeps its colour for a far shore to stand in (band ${seaBand(2000, 0.006).toFixed(2)}; it was 0.78)`);
ok(seaBand(4500, 12 / 4500) > 0.97 && seaBand(8000, 12 / 8000) > 0.99, 'from 4.5 km the sea melts into the horizon as before');
ok(seaBand(100, 0.001) === 0, 'no melt close by');
{ // far off, where the sea at the foot is gone (its distance haze is full), the land comes out of the mist slowly: from a tenth
  // to half of what the distance haze leaves of it (12%) takes at least five screen rows, so a faint silhouette has no bottom edge
  const d = 4500, cam = 27, rowM = d * 0.0012; let y10 = -1, y50 = -1;
  for (let y = 0; y < 300; y += 0.25) { const c = 1 - farHaze(d, y, cam, 1); if (y10 < 0 && c >= 0.012) y10 = y; if (y50 < 0 && c >= 0.06) y50 = y; }
  ok(farHaze(d, 0, cam, 1) > 0.995 && (y50 - y10) / rowM >= 5, `4.5 km off, the sea there gone: the foot comes out of the mist over ${((y50 - y10) / rowM).toFixed(1)} screen rows`);
  ok(farHaze(2000, 20, 12, 0.66) < 0.1, `2 km off by day (the sea there two thirds hazed) the mist at the foot stays low (${farHaze(2000, 20, 12, 0.66).toFixed(2)} at 20 m)`);
  ok(Math.abs(farHaze(600, 0, 3, 1) - farHaze(600, 0, 3, 0)) < 1e-9, 'close by, thick weather adds no foot mist of its own');
}

// ---- 1b. each island's own air from afar (horizon.js ISLE_AIR) ----
{
  const { isleAir, ISLE_AIR, HAZE, HAZE_GLSL } = await import('../../horizon.js');
  ok(ISLANDS.every((I) => ISLE_AIR[I.id]), 'every island has its own air in the table');
  ok(HAZE.isle.vec.length === 8 && HAZE.isleTint.vec.length === 8 && HAZE.isle.value instanceof Float32Array && HAZE.isle.value.length === 32 && HAZE.isleTint.value.length === 32 && /uniform vec4 uIsleAir\[8\]/.test(HAZE_GLSL), 'the shader gets eight islands');
  const seen = new Set();
  for (const I of ISLANDS) {
    const near = isleAir(I.x, 3, I.z, 250), far = isleAir(I.x, 0, I.z, 3000), high = isleAir(I.x, 150, I.z, 3000), off = isleAir(I.x + I.r * 1.6, 3, I.z, 3000);
    ok(near.a === 0 && near.r === 1 && near.g === 1 && near.b === 1, `${I.id}: nothing changes within 300 m`);
    ok(off.a === 0 && off.r === 1, `${I.id}: nothing beyond its reach`);
    ok(Math.abs(far.a - ISLE_AIR[I.id].mist) < 1e-6 && high.a <= far.a && far.a <= 0.5, `${I.id}: mist ${far.a.toFixed(2)} at the water, ${high.a.toFixed(2)} at 150 m`);
    seen.add([far.r, far.g, far.b].map((v) => v.toFixed(2)).join());
  }
  ok(seen.size >= 6, `the far silhouettes differ in hue (${seen.size} tints)`);
}

// ---- 2. what the shore looks like, per island ----
const out = new Uint8Array(4), lum = (o) => { const r = (o[0] / 255) ** 2, g = (o[1] / 255) ** 2, b = (o[2] / 255) ** 2; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const rows = {};
for (const I of ISLANDS.filter((q) => q.kind !== 'home')) {
  const R = { n: 0, beach: 0, surf: 0, lum: 0, found: 0 };
  for (let a = 0; a < 360; a += 3) {
    const dx = Math.sin(a * Math.PI / 180), dz = Math.cos(a * Math.PI / 180);
    let r = I.r * 1.5; while (r > 0 && field.meshHeight(I.x + dx * r, I.z + dz * r) < 0) r -= 4;   // the outer shore on this bearing
    if (r <= 0) continue;
    for (const cell of [8, 32]) {   // as a tile of that cell size would ask, from a vertex a little inland
      const x = I.x + dx * (r - cell * 0.4), z = I.z + dz * (r - cell * 0.4), h = field.meshHeight(x, z);
      const gx = (field.meshHeight(x + cell, z) - field.meshHeight(x - cell, z)) / (2 * cell), gz = (field.meshHeight(x, z + cell) - field.meshHeight(x, z - cell)) / (2 * cell);
      T.shoreAt(field, x, z, h, gx, gz, Math.hypot(gx, gz), cell, out, 0); R.n++;
      if (out[0] + out[1] + out[2] + out[3] === 0) continue;
      R.found++; R.beach += Math.floor(out[3] / 4) / 63; R.surf += (out[3] % 4) / 3; R.lum += lum(out);
    }
  }
  R.beach /= R.found || 1; R.surf /= R.found || 1; R.lum /= R.found || 1; rows[I.id] = R;
  console.log(`${I.id.padEnd(10)} shore found at ${R.found}/${R.n} vertices  beach ${R.beach.toFixed(2)}  surf ${R.surf.toFixed(2)}  beach colour luminance ${R.lum.toFixed(3)}`);
  ok(R.found > R.n * 0.6, `${I.id}: the waterline is found from most vertices beside it`);
}
ok(rows.volcano.lum < 0.12, 'Emberpeak: the beach is black sand');
ok(rows.cays.lum > 0.5 && rows.atoll.lum > 0.5, 'Lantern Cays and Palm Ring: the beach is pale sand');
ok(rows.cays.beach > 0.6 && rows.atoll.beach > 0.45, 'the cays and the atoll are mostly beach');
ok(rows.mangrove.surf < 0.01, 'Tangle Isles: no surf among the mangroves');
ok(rows.volcano.surf > 0.5 && rows.whalebone.surf > 0.5 && rows.kelprock.surf > 0.5, 'open shores carry surf');
{ // under Gullhaven's cliffs there is surf but no beach; in its harbour bay there is a beach
  const I = ISLANDS.find((q) => q.id === 'cliffs'); let cliff = 0, cliffN = 0, bay = 0;
  for (let a = 0; a < 360; a += 2) {
    const dx = Math.sin(a * Math.PI / 180), dz = Math.cos(a * Math.PI / 180);
    let r = I.r * 1.5; while (r > 0 && field.meshHeight(I.x + dx * r, I.z + dz * r) < 0) r -= 3;
    const top = field.meshHeight(I.x + dx * (r - 30), I.z + dz * (r - 30)), x = I.x + dx * (r - 4), z = I.z + dz * (r - 4), h = field.meshHeight(x, z);
    const gx = (field.meshHeight(x + 8, z) - field.meshHeight(x - 8, z)) / 16, gz = (field.meshHeight(x, z + 8) - field.meshHeight(x, z - 8)) / 16;
    T.shoreAt(field, x, z, h, gx, gz, Math.hypot(gx, gz), 8, out, 0);
    const b = Math.floor(out[3] / 4) / 63;
    if (top > 25) { cliffN++; cliff += b; } else if (top < 5) bay = Math.max(bay, b);
  }
  ok(cliffN > 20 && cliff / cliffN < 0.1, `Gullhaven: no beach under the cliffs (mean ${(cliff / Math.max(1, cliffN)).toFixed(2)} over ${cliffN} bearings)`);
  ok(bay > 0.6, `Gullhaven: a beach where the shore is low (${bay.toFixed(2)})`);
}
{ // away from any shore a vertex carries nothing
  T.shoreAt(field, 3000, 1200, field.meshHeight(3000, 1200), 0.01, 0, 0.01, 32, out, 0); ok(out[3] === 0, 'open sea: nothing');
  const V = ISLANDS.find((q) => q.id === 'volcano'); T.shoreAt(field, V.x, V.z, field.meshHeight(V.x, V.z), 0.3, 0, 0.3, 32, out, 0); ok(out[3] === 0, 'the top of Emberpeak: nothing');
}

// ---- 3. the tiles carry it ----
{
  const mat = { onBeforeCompile: null, needsUpdate: false }, parent = new THREE.Group();
  const tiles = T.createTerrainTiles({ field, material: mat, parent });
  const V = ISLANDS.find((q) => q.id === 'volcano');
  tiles.prime({ x: V.x + 900, y: 12, z: V.z }, 20000);
  let withShore = 0, total = 0, marked = 0; const sizes = new Set();
  for (const m of tiles.group.children) { if (m.name !== 'tile') continue; total++; const a = m.geometry.attributes.aShore; if (!a) continue; let n = 0; for (let i = 3; i < a.array.length; i += 4) if (a.array[i]) n++; if (n) { withShore++; marked += n; sizes.add(m.userData.node.size); } }
  console.log(`tiles: ${total} built, ${withShore} carry a shore (${marked} vertices), sizes ${[...sizes].sort((a, b) => a - b).join(', ')} m`);
  ok(tiles.group.children.every((m) => m.name !== 'tile' || (m.geometry.attributes.aShore && m.geometry.attributes.aShore.normalized && m.geometry.attributes.aShore.itemSize === 4)), 'every tile has the aShore attribute (four normalised bytes)');
  ok(withShore >= 3 && sizes.size >= 2, 'tiles of several sizes along Emberpeak carry its shore');
  // the shader patch is installed and compiles its pieces in
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <opaque_fragment>' };
  mat.onBeforeCompile(sh, null);
  ok(sh.vertexShader.includes('aShore') && sh.fragmentShader.includes('twFsNoise') && sh.fragmentShader.includes('uFsPx') && sh.uniforms.uFsNear && sh.uniforms.uWet, 'the terrain shader draws the far shore (and still the wet sand)');
  ok(T.FAR_SHORE.near[0] >= 100, 'nothing is added close by (the real beach is there)');
  tiles.dispose();
  // a region switch makes fresh tiles on the same material (world.js setRegion): the patch goes in once, or the program fails to link
  const again = T.createTerrainTiles({ field, material: mat, parent }), again2 = T.createTerrainTiles({ field, material: mat, parent });
  const sh2 = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <opaque_fragment>' };
  mat.onBeforeCompile(sh2, null);
  const count = (s, w) => s.split(w).length - 1;
  ok(count(sh2.fragmentShader, 'float twWetK') === 1 && count(sh2.fragmentShader, 'varying vec2 vTwShoreK') === 1 && count(sh2.vertexShader, 'attribute vec4 aShore') === 1,
    `three sets of tiles on one material patch its shader once (twWetK ${count(sh2.fragmentShader, 'float twWetK')}, vTwShoreK ${count(sh2.fragmentShader, 'varying vec2 vTwShoreK')})`);
  again.dispose(); again2.dispose();
}
console.log(fails ? `${fails} check(s) failed` : 'far shore: all checks pass');
process.exit(fails ? 1 : 0);

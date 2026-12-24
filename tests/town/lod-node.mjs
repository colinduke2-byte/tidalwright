// Gullhaven drawn by parts (town-lod.js): the areas and the small things, and what each view of the town costs.
//   node --import ./tests/zone/on-index.mjs tests/town/lod-node.mjs      Node only, about 15 s. Prints PASS / FAIL lines, and a table of views.
import * as THREE from 'three';
const { collect } = await import('../layout/collect-node.mjs');
const C = await collect(), W = C.W;
const { createTown } = await import('../../town.js');
const Kit = await import('../../town-kit.js');
const { splitSolid, splitLamp, createLod, seenTo, LOD, REACH, AREAS } = await import('../../town-lod.js');
const { frameBudget } = await import('../../lod.js');
const { SHARED } = await import('../../shared.js');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const run = (g) => { let r; do { r = g.next(); } while (!r.done); return r.value; };

// ── 1. a small target of known pieces: walls (quads), pebbles and rods, in two areas
{
  const K = Kit.makeKit(() => 0), P = K.P, b = K.solid, FR = { hx: 0, hz: 0, ax: 1, az: 0, px: 0, pz: 1 }; b.det = [];   // (u is x, v is z)
  for (let i = 0; i < 60; i++) {
    const x = i % 2 ? 70 : -30; P.at(x + i * 0.1, 0, -5, i); P.quad([0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [i / 60, 0.5, 0.5]);
    P.box(0, 0.5, 0.1, 0.1 + i * 0.01, 0.1, 0.1, [0.2, i / 60, 0.2]); P.lathe(0, 0, 1, [[0.02, 0], [0.02, 3], [0, 3]], 4, [0.1, 0.1, i / 60]);
  }
  P.at(0, 0, 0); P.beam([0, 0, 0], [2, 0, 0], 0.05, [1, 1, 1]);
  const n = b.pos.length / 9, key = (p, c, t) => [...p.slice(t * 9, t * 9 + 9), ...c.slice(t * 9, t * 9 + 9)].map((v) => Math.fround(v)).join();
  const quads = new Set(), all = []; for (let t = 0; t < n; t++) all.push(key(b.pos, b.col, t));
  { let i = 0; for (let t = 0; t < n; t++) { while (i < b.det.length && t >= b.det[i + 1]) i += 3; if (i >= b.det.length || t < b.det[i]) quads.add(all[t]); } }
  const S = run(splitSolid(b, FR)), p = Array.from(S.whole.attributes.position.array), c = Array.from(S.whole.attributes.color.array), got = []; for (let t = 0; t < n; t++) got.push(key(p, c, t));
  ok(JSON.stringify([...all].sort()) === JSON.stringify([...got].sort()), 'the cut town holds the very triangles that were written, each once', n);
  ok(quads.size === 120, 'only boxes and turned pieces are noted as small, never a quad', quads.size);
  const body = new Set(); for (const q of S.chunks) for (let t = q.first; t < q.first + q.upTo[0] / 3; t++) body.add(got[t]);
  ok([...quads].every((k) => body.has(k)), 'every quad is in the body, which is always drawn');
  const place = new Map(all.map((k, t) => [k, t])); let turned = 0;
  for (const q of S.chunks) for (let s = 0, i = q.first; s < q.upTo.length; s++) { let last = -1; for (; i < q.first + q.upTo[s] / 3; i++) { const w = place.get(got[i]); if (w < last) turned++; last = w; } }
  ok(!turned, 'inside an area and a step the triangles keep the order they were written in (it decides where two faces meet exactly)', turned);
  const ref = new THREE.BufferGeometry(); ref.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); ref.computeVertexNormals(); const na = S.whole.attributes.normal.array; let off = 0; for (let i = 0; i < na.length; i++) off = Math.max(off, Math.abs(na[i] - ref.attributes.normal.array[i]));
  ok(off < 1e-6, 'the normals are those three.js makes', off);
  const lamp = { pos: Float32Array.from(b.pos), col: Float32Array.from(b.col), src: Int32Array.from({ length: n }, (_, t) => (t % 7 ? t : -1)) }, Ll = run(splitLamp(lamp, S.tier, FR));
  ok(Ll.chunks.reduce((a, q) => a + q.tris, 0) === n && Ll.chunks.length === 3, 'the lamplight is cut the same way, each piece once', Ll.chunks.map((q) => q.tris));
  { // light on the ground itself (src -1) goes by its own size: a pool's wide pieces are the body, one under the speck size at the far step is not
    const tri = (a) => [0, 0, 0, a, 0, 0, 0, 0, a], sizes = [3, 0.3, 3, 0.1, 2], P = Float32Array.from(sizes.flatMap(tri)), G = run(splitLamp({ pos: P, col: P.slice(), src: new Int32Array(sizes.length).fill(-1) }, S.tier, FR));
    const body = G.chunks.reduce((a, q) => a + q.upTo[0] / 3, 0), all = G.chunks.reduce((a, q) => a + q.upTo[q.upTo.length - 1] / 3, 0);
    ok(body === 3 && all === 5, 'light on the ground is drawn as far as its own size can be seen', [body, all]); }
}
ok(seenTo(0.35, 0.35, 0.35) > 150 && seenTo(0.35, 0.35, 0.35) < 220 && seenTo(1, 0.035, 0.05) < 180 && seenTo(3, 3, 0.05) > 600, 'a 35 cm crate is a speck at about 170 m, a window bar goes sooner, a big flat board stays', [seenTo(0.35, 0.35, 0.35), seenTo(1, 0.035, 0.05), seenTo(3, 3, 0.05)].map(Math.round));

// ── 2. the town
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
const state = new Proxy({ g: { found: {}, time: 400, day: 1 }, paused: false, hour: () => 21.5, addInteractable: (o) => o }, { get: (t, k) => (k in t ? t[k] : stub()) });
const player = { mode: 'walk', position: new THREE.Vector3() }, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 2000);
const T = createTown({ scene, world: W, state, player, boat: { position: new THREE.Vector3(), heading: 0 }, camera, cam: null, net: null, get: () => null });
const q0 = T.computeLayout().spots.quayRoot; player.position.set(q0.x, 0, q0.z); camera.position.set(q0.x, 5, q0.z);
for (let n = 0; !T.built && n < 6000; n++) { frameBudget.begin(6); T.update(1 / 60); }
const B = T.parts, L = T.layout, chunks = B.lod.chunks, solid = chunks.filter((c) => c.geo.attributes.normal), lamps = chunks.filter((c) => !c.geo.attributes.normal);
for (const [name, set, tris, whole] of [['town', solid, B.solidTris, B.mesh], ['lamplight', lamps, B.lampTris, B.lampMesh]]) {
  let at = 0; const row = set.every((c) => { const good = c.first === at && c.geo.drawRange.start === c.first * 3 && c.upTo[c.upTo.length - 1] === c.tris * 3; at += c.tris; return good; });
  ok(row && at === tris && whole.geometry.attributes.position.count === tris * 3, `the ${name}'s areas follow one another through the whole buffer: every triangle in one of them, once`, set.map((c) => `${c.name} ${c.tris}`).join(', '));
  ok(set.every((c) => c.geo.attributes.position === whole.geometry.attributes.position), `and the ${name} is in memory once`);
  let out = 0; for (const c of set) { const S = c.geo.boundingSphere, P = whole.geometry.attributes.position.array; for (let i = c.first * 9; i < (c.first + c.tris) * 9; i += 3) { if ((P[i] - S.center.x) ** 2 + (P[i + 1] - S.center.y) ** 2 + (P[i + 2] - S.center.z) ** 2 > S.radius ** 2 || P[i] < c.box.min.x || P[i] > c.box.max.x || P[i + 1] < c.box.min.y || P[i + 1] > c.box.max.y || P[i + 2] < c.box.min.z || P[i + 2] > c.box.max.z) out++; } }
  ok(!out, `each sphere and box holds its area's triangles (${name})`, set.map((c) => Math.round(c.geo.boundingSphere.radius)).join(' '));
}
ok(solid.length === AREAS.length && lamps.length === 3 && scene.getObjectByName('town-buildings') && !B.mesh.parent && !B.lampMesh.parent, 'seven areas and three of light stand in the scene; the whole meshes stand in none');

// far and near, and no flicker on the edge
{
  const c = solid.find((k) => k.name === 'tavern'), m = c.box.getCenter(new THREE.Vector3()), put = (d) => { camera.position.set(c.box.max.x + d, m.y, m.z); B.lod.update(camera); return c.geo.drawRange.count; };
  const near = put(20), mid = put(170), far = put(450);
  ok(near === c.tris * 3 && mid < near && far < mid && far === c.upTo[0], 'near by all of an area is drawn, at 170 m less, past the last step its body alone', [near, mid, far].map((v) => v / 3));
  let flips = 0; const e = REACH[8]; put(e * 0.9); let was = put(e); for (let i = 0; i < 40; i++) { const now = put(e * (1 + (i % 2 ? 0.02 : -0.02))); if (now !== was) flips++; was = now; }
  ok(flips <= 1, 'swaying two in a hundred about a step\'s edge does not switch it to and fro', flips);
  let jump = 0; for (const k of solid) for (let s = 1; s < k.upTo.length; s++) jump = Math.max(jump, (k.upTo[s] - k.upTo[s - 1]) / 3); ok(jump < 2600, 'no step takes many pieces at once', jump);
  camera.fov = 8; camera.updateProjectionMatrix(); ok(put(170) === near, 'through a long lens (the telescope) all of it is there at 170 m'); camera.fov = 38; camera.updateProjectionMatrix();
}

// ── 3. what each view draws: before (the town and its light whole, wherever you look) and now
const Q = L.quay, on = (u, v, h) => { const p = L.W(u, v); return [p.x, Math.max(0, W.groundAt(p.x, p.z)) + h, p.z]; }, along = (d, h) => [Q.root.x + Q.dv[0] * d, h, Q.root.z + Q.dv[1] * d], town = on(20, -30, 6);
const VIEWS = {
  'the helm 70 m off the quay': [along(Q.len + 70, 3.2), town, 0.97], 'the quay, walking in': [along(Q.len - 3, Q.y + 1.7), town, 0.99], 'the quay, looking out': [along(4, Q.y + 1.7), along(Q.len + 90, 1), 0.5],
  'the square, up the combe': [on(-36, 4, 1.7), on(-90, 0, 3), 0.5], 'the square, down to the water': [on(-48, 4, 1.7), on(20, 0, 1), 0.99], 'the back lane': [on(54, -65, 1.7), on(25, -60, 1.5), 0.85],
  '300 m out': [on(368, 0, 3.5), town, 0.75], '600 m out': [on(668, 0, 3.5), town, 0.67],
};
const grp = scene.getObjectByName('town-near'), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), gone = new Set([...solid, ...lamps].map((c) => c.mesh));
const range = (o) => { const G = o.geometry, n = G.index ? G.index.count : G.attributes.position.count; return o.isPoints ? 0 : Math.max(0, Math.min(n, G.drawRange.start + G.drawRange.count) - G.drawRange.start) / 3 * (o.isInstancedMesh ? o.count : 1); };
console.log('view: triangles before -> now, draws before -> now (day | night)');
let worse = [];
for (const [name, [e, t, most]] of Object.entries(VIEWS)) {
  camera.position.set(...e); camera.lookAt(...t); camera.updateMatrixWorld(true); const line = [];
  for (const night of [0, 1]) {
    SHARED.night.value = night; for (let i = 0; i < 3; i++) T.update(1 / 60); scene.updateMatrixWorld(true); grp.visible = true;
    fr.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let t0 = B.solidTris + (night ? B.lampTris : 0), c0 = 1 + night, t1 = 0, c1 = 0;
    grp.traverseVisible((o) => { if (!(o.isMesh || o.isPoints) || (o.isInstancedMesh && !o.count) || (o.frustumCulled && !fr.intersectsObject(o))) return; const n = o.name === 'town-shadow' ? 0 : range(o); t1 += n; c1++; if (!gone.has(o)) { t0 += o.name === 'town-shadow' ? o.geometry.attributes.position.count / 3 : n; c0++; } });
    line.push(`${Math.round(t0)} -> ${Math.round(t1)}, ${c0} -> ${c1}`); if (!(t1 < t0 * most && c1 <= c0 + 8)) worse.push(name + (night ? ' (night)' : ''));
  }
  console.log(`  ${name.padEnd(30)} ${line.join('  |  ')}`);
}
ok(!worse.length, 'every view draws fewer triangles than the whole town, by its share, and at most eight draws more', worse);
{ const proxy = scene.getObjectByName('town-shadow'); proxy.onBeforeRender(); const a = range(proxy); proxy.onBeforeShadow(); ok(a === 0 && range(proxy) > 1000 && proxy.castShadow, 'the shadow proxy sends its triangles to the shadow map alone', range(proxy)); }
console.log(fails ? `FAIL (${fails})` : 'ALL PASS'); process.exit(fails ? 1 : 0);

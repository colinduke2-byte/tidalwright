// Node checks for the far look-alikes of the island scatter (Phase 6 performance pass): lod.js lodSplit and shore.js Scatter.
// Run from the repo root: node --import ./tests/reef/register.mjs tests/perf/lod-node.mjs
//  - lodSplit re-packs a set into near (full geometry) and far (lodGeo) instances: every instance is drawn exactly once,
//    with its own matrix and colour, on the right side of nearD; it waits for the focus to move; hide() hides both halves.
//  - shadowNear keeps casting from the whole set after lodSplit re-packed the matrices it was built from.
//  - every scatter kind with a far look-alike: same attributes as the near geometry, at most 60 % of its triangles, about the
//    same size; a big set of it gets the far mesh, a small set does not.
import * as THREE from 'three';
const { lodSplit, shadowNear } = await import('../../lod.js');
const shore = await import('../../shore.js');
let bad = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { bad++; console.log('FAIL', m); } };
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

// ── lodSplit on a synthetic set: 400 instances spread over 600 m
{
  const n = 400, geo = new THREE.BoxGeometry(1, 1, 1), lodGeo = new THREE.BoxGeometry(1, 1, 1), mat = new THREE.MeshBasicMaterial();
  const im = new THREE.InstancedMesh(geo, mat, n), m = new THREE.Matrix4(), c = new THREE.Color();
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pos = [];
  for (let i = 0; i < n; i++) { const x = (rnd() - 0.5) * 600, z = (rnd() - 0.5) * 600; pos.push([x, z]); m.makeTranslation(x, i * 0.01, z); im.setMatrixAt(i, m); im.setColorAt(i, c.setRGB(i / n, 0.5, 1 - i / n)); }
  im.castShadow = true; im.computeBoundingSphere();
  const sn = shadowNear(im);
  const sp = lodSplit(im, lodGeo, { nearD: 120, move: 10 });
  ok(sp.mesh.count === 0 && !sp.mesh.visible && im.count === n, 'before the first update everything is near and the far mesh is hidden');
  ok(sp.mesh.geometry === lodGeo && sp.mesh.material === mat && !!sp.mesh.instanceColor, 'the far mesh draws lodGeo with the same material and instance colours');
  const check = (fx, fz, label) => {
    const want = pos.filter(([x, z]) => (x - fx) ** 2 + (z - fz) ** 2 < 120 * 120).length;
    ok(im.count === want && sp.mesh.count === n - want, `${label}: ${im.count} near (want ${want}), ${sp.mesh.count} far`);
    const seen = new Set();
    for (const [mesh, near] of [[im, true], [sp.mesh, false]]) for (let i = 0; i < mesh.count; i++) {
      const a = mesh.instanceMatrix.array, x = a[i * 16 + 12], y = a[i * 16 + 13], z = a[i * 16 + 14], k = Math.round(y * 100);
      ok(Math.abs(pos[k][0] - x) < 1e-3 && Math.abs(pos[k][1] - z) < 1e-3, `${label}: instance ${k} keeps its matrix`);
      ok(Math.abs(mesh.instanceColor.array[i * 3] - k / n) < 1e-5, `${label}: instance ${k} keeps its colour`);
      ok(((x - fx) ** 2 + (z - fz) ** 2 < 120 * 120) === near, `${label}: instance ${k} on the right side of nearD`);
      ok(!seen.has(k), `${label}: instance ${k} drawn once`); seen.add(k);
    }
    ok(seen.size === n, `${label}: every instance drawn (${seen.size} of ${n})`);
    ok(im.visible === im.count > 0 && sp.mesh.visible === sp.mesh.count > 0, `${label}: an empty half is hidden (no empty draw call)`);
  };
  sp.update({ x: 0, z: 0 }); check(0, 0, 'focus at the centre');
  const r0 = sp.stats.refreshes; sp.update({ x: 5, z: 3 });
  ok(sp.stats.refreshes === r0, 'no re-pack while the focus moved less than `move`');
  sp.update({ x: 250, z: -180 }); check(250, -180, 'focus at the edge');
  sp.hide(true); ok(!im.visible && !sp.mesh.visible, 'hide(true) hides both halves');
  sp.hide(false); ok(im.visible === im.count > 0 && sp.mesh.visible === sp.mesh.count > 0, 'hide(false) shows them again');
  // shadowNear still casts from the whole set (its own copy of the matrices), not from the near half lodSplit left in im
  const sun = new THREE.Vector3(0.3, 0.8, 0.2).normalize();
  sn.update({ x: 250, z: -180 }, sun);
  const box = new Set(); const a = sn.mesh.instanceMatrix.array;
  for (let i = 0; i < sn.stats.near; i++) box.add(Math.round(a[i * 16 + 13] * 100));
  const farOnes = [...box].filter((k) => (pos[k][0] - 250) ** 2 + (pos[k][1] + 180) ** 2 >= 120 * 120).length;
  ok(sn.stats.near > im.count && farOnes > 0, `shadowNear casts from far instances too (${sn.stats.near} casters, ${farOnes} of them far)`);
}

// ── the scatter kinds with a far look-alike
{
  const LOD = ['shrubA', 'shrubB', 'gorse', 'heath', 'saltbush', 'grass', 'dunegrass', 'tussock'];
  let near = 0, far = 0;
  for (const key of LOD) {
    const sc = new shore.Scatter(), g = new THREE.Group();
    for (let i = 0; i < 40; i++) sc.add(key, i * 10, 0, 0);
    sc.finish(g);
    const m = g.children.find((o) => o.name === 'isle-' + key), f = g.children.find((o) => o.name === 'isle-' + key + '-far');
    ok(m && f && m.userData.lodSplit && sc.lodSets.length === 1, `${key}: a set of 40 gets a far mesh`);
    if (!m || !f) continue;
    const A = Object.keys(m.geometry.attributes).sort().join(','), B = Object.keys(f.geometry.attributes).sort().join(',');
    ok(A === B, `${key}: same attributes near and far (${A} / ${B})`);
    ok(tris(f.geometry) <= tris(m.geometry) * 0.6, `${key}: far ${tris(f.geometry)} triangles, near ${tris(m.geometry)}`);
    m.geometry.computeBoundingBox(); f.geometry.computeBoundingBox();
    const sa = m.geometry.boundingBox.getSize(new THREE.Vector3()), sb = f.geometry.boundingBox.getSize(new THREE.Vector3());
    ok(Math.abs(sb.x / sa.x - 1) < 0.35 && Math.abs(sb.y / sa.y - 1) < 0.35, `${key}: about the same size far (${sb.x.toFixed(2)} x ${sb.y.toFixed(2)}) as near (${sa.x.toFixed(2)} x ${sa.y.toFixed(2)})`);
    near += tris(m.geometry); far += tris(f.geometry);
    const sc2 = new shore.Scatter(), g2 = new THREE.Group();
    for (let i = 0; i < 5; i++) sc2.add(key, i * 10, 0, 0);
    sc2.finish(g2);
    ok(!g2.children.some((o) => o.name.endsWith('-far')) && sc2.lodSets.length === 0, `${key}: a set of 5 has no far mesh`);
  }
  console.log(`far look-alikes: ${far} triangles for ${near} near (${Math.round(100 * far / near)} %)`);
  const sc = new shore.Scatter(), g = new THREE.Group();
  for (let i = 0; i < 40; i++) sc.add('palm0', i * 10, 0, 0);
  sc.finish(g);
  ok(!g.children.some((o) => o.name.endsWith('-far')), 'palms keep one mesh (activities.js reads their matrices)');
}
console.log(bad ? `${bad} of ${checks} checks failed` : `all ${checks} checks pass`);
process.exit(bad ? 1 : 0);

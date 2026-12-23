// damage.js acrossCaster: a ray across the boat first meets the same place, the same face and the same part as three's own ray through every
// triangle of her, on boats of several sizes; and what each costs.
//   node --import ./tests/zone/on-index.mjs tests/perf2/marks-node.mjs
import { openPage } from '../hitch/page.mjs';
import * as THREE from 'three';
const page = await openPage({ query: 'play=1&hour=11', draw: true }), tw = page.tw;
const { acrossCaster } = await import('../../damage.js'), { TIERS } = await import('../../shipyard.js');
const run = async (n) => { for (let i = 0; i < n; i++) { page.frame(16); if ((i & 7) === 7) await page.settle(); } };
let fails = 0; await run(30); tw.state.g.money = 1e8;
for (const i of [0, 1, 3, 5, 8, TIERS.length - 1]) {
  if (i) tw.yard.preview({ tier: i, up: {}, look: {} }); await run(150);
  const g = tw.boat.group, meshes = [], inv = new THREE.Matrix4(), o = new THREE.Vector3(), d = new THREE.Vector3(), ray = new THREE.Raycaster(), T = TIERS[i]; let tris = 0;
  g.updateMatrixWorld(true); inv.copy(g.matrixWorld).invert();
  g.traverse((m) => { if (m.isMesh && m.visible && !m.userData.twDmg && !m.geometry.attributes.aSail) { meshes.push(m); tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; } });
  if (process.argv.includes('--parts')) for (const m of meshes) { const t = performance.now(); let n = 0; o.set(12, 0.5, 0).applyMatrix4(g.matrixWorld); d.set(-1, 0, 0).transformDirection(g.matrixWorld); ray.set(o, d); for (let k = 0; k < 20; k++) n = ray.intersectObject(m, false).length; console.log('   ', m.name, m.type, m.raycast === THREE.Mesh.prototype.raycast, Array.isArray(m.material), m.count, m.geometry.attributes.position.count, m.geometry.index?.count, 'hits', n, ((performance.now() - t) / 20).toFixed(2)); }
  let best = [9e9, 9e9, 9e9], bad = 0, hit = 0;
  for (let rep = 0; rep < 3; rep++) { const A = [], B = [], set = (k) => { const side = k & 1 ? 1 : -1, z = T.bow * 0.9 - (T.bow + T.stern) * k / 16, y = 0.1 + (k * 7 % 16) * 0.05; o.set(side * 12, y, z).applyMatrix4(g.matrixWorld); d.set(-side, 0, 0).transformDirection(g.matrixWorld); ray.set(o, d); ray.far = 24; return [y, z]; };
    let t = performance.now(); for (let k = 0; k < 16; k++) { set(k); A.push(ray.intersectObjects(meshes, false)[0]); } best[0] = Math.min(best[0], performance.now() - t);
    t = performance.now(); const cast = acrossCaster(meshes, inv); for (let k = 0; k < 16; k++) { const [y, z] = set(k); B.push(cast(ray, y, z)); } best[1] = Math.min(best[1], performance.now() - t); { t = performance.now(); const c = acrossCaster(meshes.filter((m) => m.name !== 'character'), inv); for (let k = 0; k < 16; k++) { const [y, z] = set(k); c(ray, y, z); } best[2] = Math.min(best[2], performance.now() - t); }
    bad = 0; hit = 0; for (let k = 0; k < 16; k++) { const a = A[k], b = B[k]; if (!a !== !b) { bad++; continue; } if (!a) continue; hit++; if (!a.point.equals(b.point) || !a.face !== !b.face || (a.face && !a.face.normal.equals(b.face.normal)) || !a.object.matrixWorld.equals(b.object.matrixWorld)) bad++; } }
  console.log(`${bad || !hit ? 'FAIL' : 'ok  '} boat ${i}: ${meshes.length} parts, ${tris | 0} triangles, ${hit} of 16 rays hit, ${bad} differ; 16 rays: every triangle ${best[0].toFixed(1)} ms, now ${best[1].toFixed(1)} ms, and as the marks ask (no people) ${best[2].toFixed(1)} ms`); if (bad || !hit) fails++;
}
process.exit(fails ? 1 : 0);

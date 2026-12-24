// Nothing floats (Phase 9 world fixes): on the islands checked here, no rock, plant or prop of an island's full detail has its
// underside more than 1.5 m above the ground under its middle (Stillwater Rock had rocks about 16 m up over its cliff-dive pool;
// islands/landform.js dropOverCuts lowers them). Flying things (the gulls) are left out.
//   node --import ./tests/reef/register.mjs tests/layout/float-node.mjs        prints PASS / FAIL lines, exits 1 on a failure
import * as THREE from 'three';
let WROOT = null; const add0 = THREE.Object3D.prototype.add;
THREE.Object3D.prototype.add = function (...a) { for (const o of a) if (o && o.name === 'world') WROOT = o; return add0.apply(this, a); };
const { W, ISLANDS } = await import('./world-node.mjs');
THREE.Object3D.prototype.add = add0;
const LIMIT = 1.5, FLYING = /gull|bird/, ARCH = /^isx-arch-/;   // (a sea arch's middle is open air under its span, so its box is judged by its pillars: left out)
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
const m4 = new THREE.Matrix4(), box = new THREE.Box3(), v = new THREE.Vector3();
let t = 0;
for (const id of ['kelprock', 'atoll', 'whalebone', 'cliffs']) {
  const I = ISLANDS.find((q) => q.id === id), rec = W.islands.find((r) => r.id === id);
  for (let k = 0; k < 8000 && !rec.loaded; k++) W.update((t += 0.016), { x: I.x, y: 0, z: I.z });
  ok(rec.loaded, `${I.name || id}: its full detail loads`);
  const up = [];
  { const nan = new Set(); WROOT.traverse((o) => { const a = o.isMesh && o.geometry.attributes.position; if (!a) return; for (let i = 0; i < a.array.length; i++) if (!Number.isFinite(a.array[i])) { nan.add(o.name || o.type); break; } }); ok(!nan.size, `${I.name || id}: every mesh has a real place for every corner (one bad corner and its triangles are not drawn) ${[...nan].join(', ')}`); }
  WROOT.updateMatrixWorld(true);
  WROOT.traverse((o) => {
    if (!o.isMesh || FLYING.test(o.name) || ARCH.test(o.name)) return;
    const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
    for (let i = 0, n = o.isInstancedMesh ? o.count : 1; i < n; i++) {
      if (o.isInstancedMesh) { o.getMatrixAt(i, m4); m4.premultiply(o.matrixWorld); } else m4.copy(o.matrixWorld);
      box.copy(g.boundingBox).applyMatrix4(m4); box.getCenter(v);
      if (Math.hypot(v.x - I.x, v.z - I.z) > I.r * 2.5 || box.max.x - box.min.x > 60) continue;   // (merged chunks: too big to judge by their middle)
      const lift = box.min.y - W.groundAt(v.x, v.z);
      if (lift > LIMIT) up.push(`${o.name || o.type} at (${v.x.toFixed(0)}, ${v.z.toFixed(0)}) ${lift.toFixed(1)} m up`);
    }
  });
  ok(!up.length, `${I.name || id}: nothing stands more than ${LIMIT} m above the ground${up.length ? ': ' + up.slice(0, 6).join('; ') : ''}`);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);

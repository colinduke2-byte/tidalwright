// node tests/deck/cloth-between-node.mjs [--only=1,2]
// On deck no sail is left solid between the camera and you (ocean.js viewFade, rigfade.js clothBetween): from places along her deck and sixteen
// directions round you, wherever the line of sight goes through cloth (three.js's own ray is the judge) the rig is see-through within a second.
import assert from 'node:assert/strict';
import { make } from '../ship/feel-bench.mjs';
const THREE = await import('three'), { TIERS } = await import('../../shipyard.js'), { drawExtraRig } = await import('../../ship.js'), { createMainClearance } = await import('../../ocean.js');
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7), tiers = only ? only.split(',').map(Number) : TIERS.map((_, i) => i), ray = new THREE.Raycaster(), V = (x, y, z) => new THREE.Vector3(x, y, z);
for (const t of tiers) {
  const S = make(t, 6, 0.6, 90); S.hold(90, 30, () => { if (S.t > 28) drawExtraRig(S.boat.debug.model, S.boat.debug.st, S.boat.debug.mainClear, S.plan, 1 / 60, S.t, 0.62, createMainClearance); }); const boat = S.boat, model = boat.debug.model, root = model.root; root.updateWorldMatrix(true, true);
  const cloth = [model.sailBatch, root.getObjectByName('ship-square-sails')].filter(Boolean).map((m) => { const q = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); q.matrixAutoUpdate = false; q.matrixWorld.copy(m.matrixWorld); return q; });
  let hid = 0, clear = 0;
  for (const f of [0.12, 0.3, 0.42, 0.6]) for (let k = 0; k < 16; k++) {
    const z = f * TIERS[t].lengthM, a = k / 16 * Math.PI * 2, up = TIERS[t].id === 'barque' ? 3 : 0, tl = V(0.6, 3 + up, z), cl = V(0.6 + Math.sin(a) * 6.7, 4.9 + up, z + Math.cos(a) * 6.7), T = root.localToWorld(tl), C = root.localToWorld(cl);
    ray.set(C, T.clone().sub(C).normalize()); ray.far = C.distanceTo(T) * 0.975; ray.near = C.distanceTo(T) * 0.025;
    const h = cloth.length > 0 && ray.intersectObjects(cloth, false).length > 0;
    for (let q = 0; q < 30; q++) boat.viewFade(C, T, false, 0.1); for (let q = 0; q < 12; q++) boat.viewFade(C, T, true, 0.1);
    if (h) { hid++; assert.ok(boat.rigFade < 0.25, `${TIERS[t].id}: cloth stays solid before you at ${f} of her length, direction ${k}: ${boat.rigFade}`); } else clear++;
  }
  for (let q = 0; q < 60; q++) boat.viewFade(root.localToWorld(V(0, 4, -12)), root.localToWorld(V(0, 3, -5)), true, 0.1);
  assert.equal(boat.rigFade, 1, TIERS[t].id + ': solid again when nothing is hidden');
  console.log(`ok  ${TIERS[t].id.padEnd(10)} cloth in the way in ${hid} views of ${hid + clear}, see-through in all`);
}
process.exit(0);

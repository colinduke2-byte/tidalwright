// node tests/deck/rig-fade-node.mjs [tiers]
// On deck the rig goes see-through when it is between you and the camera (ocean.js viewFade). What hangs on a mast goes with it (rigfade.js):
// on every boat, with every part fitted, nothing of the lanterns, ladder rungs, halyard falls, coils and the nest is left solid over her deck;
// it is all in one mesh that has the rig's own material; and once the rig is solid again she is as she was.
import { register } from 'node:module';
import assert from 'node:assert/strict';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js'), Y = await import('../../shipyard.js'), { refitBoatModel } = await import('../../ship.js');
const { createRigFade, aloftOf } = await import('../../rigfade.js');
const scene = new THREE.Scene(), ocean = createOcean(scene), boat = createBoat(scene, ocean, { groundAt: () => -12, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model;
const tiers = process.argv[2] ? process.argv[2].split(',').map(Number) : Y.TIERS.map((_, i) => i); let n = 0;
for (const tier of tiers) for (const full of [true, false]) {
  const up = {}; if (full) for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.filter((L) => !L.rare).length;
  refitBoatModel(model, ocean.look, { tier, up, look: {} });
  const name = `${tier} ${Y.TIERS[tier].name}${full ? '' : ' bare'}`, kids = model.root.children.length, tris = [model.hull, model.detail].map((m) => m.geometry.attributes.position.count / 3);
  const F = createRigFade(model), A = aloftOf(model), k = A.reduce((s, q) => s + q[1].length, 0);
  F.set(0.16); assert.equal(model.root.children.length, kids + (k ? 1 : 0), name + ': one mesh more at most');
  if (k) { const M = F.mesh; assert.equal(M.material, model.rig.material); assert.equal(M.geometry.attributes.position.count, k * 3); assert.equal(M.castShadow, false); }
  // left solid: every triangle of the hull and the detail that is still drawn; high up there may be nothing but what stands on the deck or hangs outboard or forward of her
  let high = 0; const G = model.geom;
  for (const mesh of [model.hull, model.detail]) {
    const g = mesh.geometry, P = g.attributes.position.array, I = g.index, c = I ? I.count : g.attributes.position.count, want = A.find((q) => q[0] === mesh)[1].length;
    assert.equal(c, g.attributes.position.count - want * 3, name + ': the solid mesh leaves out just those');
    const parts = mesh.userData.parts, at = (v) => { let q = ''; for (const [s, a] of parts) if (a <= v) q = s; else break; return q; };
    for (let i = 0; i < c; i += 3) { const v = I ? I.array[i] : i; if (/^(mast\d|shrouds\d|nest|mastcleats)$/.test(at(v)) || (at(v) === 'lights' && P[v * 3 + 2] < (tier ? (G.lampZ ?? G.bow) - 0.3 : 3.68))) high++; }
  }
  assert.equal(high, 0, name + ': nothing on a mast is left solid');
  if (full && !G.small) assert.ok(k > 200, name + ': the parts were found, ' + k);
  // refitted while it is faded: the new meshes are taken care of
  refitBoatModel(model, ocean.look, { tier, up, look: {} }); if (k) { assert.equal(F.hold(), true); assert.ok(model.hull.geometry.index || model.detail.geometry.index); }
  F.set(1); assert.equal(model.root.children.length, kids, name + ': solid again, the mesh is gone'); assert.ok(!model.hull.geometry.index && !model.detail.geometry.index);
  assert.deepEqual([model.hull, model.detail].map((m) => m.geometry.attributes.position.count / 3), tris);
  if (full) console.log(`ok  ${name}: ${k} triangles go with the rig`); n++;
}
console.log(n + ' boats ok'); process.exit(0);

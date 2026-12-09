// Triangles and draw calls of every boat's own model (docs/BOATS-REVIEW.md, the budget table), in node, no browser:
//   node tests/review/boat-cost-node.mjs
// Per boat, as built and with every part at its best: the near and far triangle counts ship.js keeps (model.triangles), and the
// visible meshes and lines under the model's root (one draw call each in the main pass; those that cast a shadow are drawn again
// in the shadow pass). The helm sailor, the cabin interior (cabins.js, drawn only below), boatlooks.js, ownership.js and the sea's own hull meshes are not in it.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const { refitBoatModel } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const { buildInterior, hasCabinFor } = await import('../../cabins.js');
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 2.2 } });
const model = boat.debug.model;
const count = (root) => { let calls = 0, shadow = 0, tris = 0; root.traverseVisible((o) => { if (!o.isMesh && !o.isLine && !o.isPoints) return; calls++; if (o.castShadow) shadow++; const g = o.geometry, n = g.index ? g.index.count : g.attributes.position.count, dc = g.drawRange && g.drawRange.count !== Infinity ? Math.min(n, g.drawRange.count) : n; tris += Math.floor(dc / 3) * (o.isInstancedMesh ? o.count : 1); }); return { calls, shadow, tris }; };
console.log('boat          | plain: tris near / far, draws (+shadow) | full: tris near / far, draws (+shadow) | cabin tris, draws');
for (let tier = 0; tier < Y.TIERS.length; tier++) {
  const cell = [];
  for (const full of [false, true]) {
    const up = {}; if (full) for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length;
    refitBoatModel(model, ocean.look, Y.specOf(Y.cleanYard({ tier, owned: [tier], up, look: {}, name: full ? 'Sea Otter' : '' }), 3));
    const c = count(model.root); cell.push(`${model.triangles.near} / ${model.triangles.far}, ${c.calls} (+${c.shadow})`);
  }
  let cab = 'no cabin';
  if (hasCabinFor(tier)) { const up = {}; for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length; try { const I = buildInterior(tier, up); I.group.visible = true; const c = count(I.group); cab = `${c.tris}, ${c.calls}`; } catch (e) { cab = 'not built in node: ' + e.message.slice(0, 60); } }
  console.log(`${Y.TIERS[tier].id.padEnd(13)} | ${cell[0]} | ${cell[1]} | ${cab}`);
}

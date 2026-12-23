// node tests/ship/refit-node.mjs : builds every boat in node (no browser) at each part tier and with each finish and cloth, and prints
// the triangle counts. Catches an exception or a runaway loop in ship.js in seconds, before the browser tests.
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const { refitBoatModel } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 2.2 } });
const model = boat.debug.model;
let bad = 0;
for (const tier of [0, 1, 2, 3, 6, 7, 8, Y.tierOf('yacht')].filter((t) => t >= 0 && t < Y.TIERS.length)) {
  const row = [];
  for (const lv of [0, 1, 2, 3]) for (const look of [{}, { finish: 1, cloth: 1, rope: 1, boot: 1 }, { finish: 3, cloth: 2, rope: 3, boot: 4, sail: 2, hull: 3 }]) {
    const up = {}; for (const k of Y.UP_KEYS) up[k] = Math.min(lv, Y.UPGRADES[k].levels.length);
    const rec = Y.cleanYard({ tier, owned: [0, 1, 2, 3, 6, 7, 8], up, look, name: 'Sea Otter' });
    const t0 = Date.now();
    try { refitBoatModel(model, ocean.look, Y.specOf(rec, 3)); if (!Object.keys(look).length) row.push(`L${lv} ${model.triangles.near} near ${model.triangles.far} far (${Date.now() - t0} ms)`); }
    catch (e) { bad++; console.log(`FAIL tier ${tier} level ${lv} look ${JSON.stringify(look)}: ${e.stack.split('\n').slice(0, 4).join(' | ')}`); }
  }
  console.log(`tier ${tier}: ${row.join(', ')}`);
}
// each refit frees the bone textures of the parts it takes off (they are on the card; the renderer makes them, so here they are made by hand)
{
  const refit = (tier) => refitBoatModel(model, ocean.look, Y.specOf(Y.cleanYard({ tier, owned: [0, tier], up: {}, look: {} }), 3)); let made = 0, freed = 0;
  for (const tier of [8, Y.tierOf('brig'), Y.tierOf('ketch'), 8]) { refit(tier); model.hull.parent.traverse((o) => { if (/^ship-/.test(o.name) && o.skeleton && !o.skeleton.boneTexture) { o.skeleton.computeBoneTexture(); made++; o.skeleton.boneTexture.addEventListener('dispose', () => freed++); } }); }
  refit(0); let left = 0; model.hull.parent.traverse((o) => { if (/^ship-/.test(o.name) && o.skeleton && o.skeleton.boneTexture) left++; });
  console.log(`bone textures: ${made} made, ${freed} freed, ${left} still on her`); if (!(made > 2) || left || freed !== made) { bad++; console.log('FAIL a refit left bone textures behind'); }
}
console.log(bad ? `${bad} builds failed` : 'every build ran');
process.exit(bad ? 1 : 0);

// Prints the classic three-master's numbers (rig stops, sizes): node tests/ship/tm-info.mjs
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat, createMainClearance } = await import('../../ocean.js');
const Y = await import('../../shipyard.js');
const { refitBoatModel, drawExtraRig, RIG } = await import('../../ship.js');
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } });
const model = boat.debug.model;
refitBoatModel(model, ocean.look, { tier: 3, up: JSON.parse(process.argv[2] || '{}'), look: {} });
Y.applyTune(boat, 3, {}); const plan = Y.createSailPlan(boat, 3);
boat.update(1 / 30, 0.03, { rudder: 0, trim: 0, crewed: true }); drawExtraRig(model, boat.debug.st, boat.debug.mainClear, plan, 1 / 30, 0.03, 0.62, createMainClearance);
model.root.updateMatrixWorld(true);
const box = new THREE.Box3().setFromObject(model.root);
console.log('bbox', box.min.toArray().map((v) => v.toFixed(2)), box.max.toArray().map((v) => v.toFixed(2)));
for (const b of model.extra.booms) console.log(b.m.name, 'gaff stop', (b.stop * 57.3).toFixed(1), 'shroud stop', b.clear.stop.map((v) => (v * 57.3).toFixed(1)), 'area', (b.m.area * 11.22).toFixed(1), 'm2');
console.log('triangles', model.triangles, 'T', JSON.stringify(Y.TIERS[3], (k, v) => (k === 'text' ? undefined : v)));
console.log('deck', JSON.stringify(RIG[3].deck));

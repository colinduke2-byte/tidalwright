// Headless check of the small boats (dinghy tier 4, flats skiff tier 5): node tests/ship/small-node.mjs
// Builds each, plain and with every part that fits, sails her a little, and prints her size, triangle counts and parts;
// fails on NaN positions or an exception.
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { RIG, refitBoatModel, drawExtraRig, sailNormals } = await import('../../ship.js');
const { TIERS, UP_KEYS, UPGRADES, partFits, applyTune, createSailPlan } = await import('../../shipyard.js');
let bad = 0;
for (const tier of [4, 5]) for (const full of [false, true]) {
  const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: 7, wave: 0.3 });
  const boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model;
  const up = {}; if (full) for (const k of UP_KEYS) if (partFits(tier, k)) up[k] = UPGRADES[k].levels.length;
  refitBoatModel(model, ocean.look, { tier, up: { ...up, cloth: 0 }, look: {} });
  applyTune(boat, tier, up); createSailPlan(boat, tier);
  const mc = boat.debug.mainClear; mc.boom = (a) => a; mc.fit = (m) => sailNormals(m);
  boat.autoTrim = true; boat.heading = ocean.windAt(0).dir + Math.PI / 2;
  let t = 0; for (let n = 0; n < 600; n++) { t += 1 / 30; SHARED.time.value = t; ocean.update(t, boat.position); boat.update(1 / 30, t, { rudder: 0, trim: 0, crewed: true }); drawExtraRig(model, boat.debug.st, mc, null, 1 / 30, t, 0.62); }
  model.root.position.set(0, 0, 0); model.root.rotation.set(0, 0, 0); model.root.updateMatrixWorld(true);
  const box = new THREE.Box3(), parts = {}; let nan = 0;
  model.root.traverse((o) => {
    if (!o.isMesh || !o.geometry.attributes.position) return;
    const P = o.geometry.attributes.position.array; for (let i = 0; i < P.length; i++) if (!Number.isFinite(P[i])) nan++;
    if (o.parent === model.hidden) return;
    if (o.geometry.attributes.position.count) box.expandByObject(o);
    for (const [name, s] of o.userData.parts || []) parts[name] = (parts[name] || 0) + 1;
  });
  if (nan) bad++;
  console.log(`${TIERS[tier].name}${full ? ' (every part)' : ''}: box x ${box.min.x.toFixed(2)}..${box.max.x.toFixed(2)} y ${box.min.y.toFixed(2)}..${box.max.y.toFixed(2)} z ${box.min.z.toFixed(2)}..${box.max.z.toFixed(2)}  tris far ${model.triangles.far} near ${model.triangles.near}  NaN ${nan}  speed ${(boat.speed * 1.944).toFixed(1)} kn heel ${(boat.heel * 57.3).toFixed(0)} deg`);
  if (full) console.log('  parts:', Object.keys(parts).join(' '));
}
console.log(bad ? 'FAILED' : 'ok');
process.exit(bad ? 1 : 0);

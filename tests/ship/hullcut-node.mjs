// The hole in the sea goes with her (ocean.js HULL.uHullInv), no browser: node --import ./tests/zone/on-index.mjs tests/ship/hullcut-node.mjs
// A long hull pitches and turns about her middle (shipyard.js); the sea's cut, the foam round her and the wet line read the world-to-boat
// matrix, which has to be the one she is drawn with. It used to lag by her middle times her pitch: 22 cm on the brigantine, enough
// for a strip of blue sea to show along the inside of her hull below decks.
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat, HULL } = await import('../../ocean.js');
const { refitBoatModel, RIG } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
let fails = 0; const ok = (n, p, i = '') => { if (!p) fails++; console.log(`${p ? 'ok  ' : 'FAIL'} ${n}${i ? `  [${i}]` : ''}`); };
const scene = new THREE.Scene(), ocean = createOcean(scene), boat = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 900, z: -900, heading: 0.4 } });
ocean.setWeather?.({ wave: 1.6, wind: 9 });
// shipyard.js's own lines round boat.update for a long hull, taken from its source, so the test follows the game
const src = readFileSync(new URL('../../shipyard.js', import.meta.url), 'utf8'), i0 = src.indexOf('    const h0 = boat.heading, cz ='), i1 = src.indexOf('    if (boat.puppet && plan && !synced)', i0);
ok('shipyard.js: the long hull code is where this test looks for it', i0 > 0 && i1 > i0);
const step = new Function('boat', 'S', 'RIG', 'st', 'baseUpdate', 'dt', 't', 'input', 'trim0', 'rud0', src.slice(i0, i1));
const st = boat.debug.st, base = boat.update.bind(boat), v = new THREE.Vector3();
let t = 0;
for (let tier = 0; tier < Y.TIERS.length; tier++) {
  if (tier) refitBoatModel(boat.debug.model, ocean.look, { tier, up: {}, look: {} });
  let worst = 0, pitch = 0;
  for (let i = 0; i < 400; i++) {
    t += 1 / 30; step(boat, { tier }, RIG, st, base, 1 / 30, t, { rudder: Math.sin(t) }, null, null);
    boat.group.updateMatrixWorld(true); pitch = Math.max(pitch, Math.abs(st.pitch));
    v.set(0, 0, 4).applyMatrix4(boat.group.matrixWorld).applyMatrix4(HULL.uHullInv.value); worst = Math.max(worst, Math.abs(v.x), Math.abs(v.y), Math.abs(v.z - 4));
  }
  ok(`${Y.TIERS[tier].id}: the sea's cut is where her hull is (worst ${(worst * 100).toFixed(2)} cm, pitching up to ${(pitch * 57.3).toFixed(1)} degrees)`, worst < 0.001);
  ok(`${Y.TIERS[tier].id}: she pitched, so that means something`, pitch > 0.005);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

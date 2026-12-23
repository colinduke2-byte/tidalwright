// The anchor chain takes the load softly (ocean.js): no snatch when she comes to the end of it, she lies within its length in a breeze and in a gale.
//   node --import ./tests/zone/on-index.mjs tests/ship/chain-node.mjs
// (the old chain, by the same measure: 0.47, 1.08 and 0.46 m/s2 in the breeze; in the gale the seas themselves shove her, 2 to 3.3 then and now)
import * as THREE from 'three';
const R = new URL('../../', import.meta.url).href, imp = (f) => import(R + f);
const { SHARED } = await imp('shared.js'), { createOcean, createBoat } = await imp('ocean.js'), { TIERS, applyTune } = await imp('shipyard.js');
let bad = 0; const ok = (n, c, i = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}  ${i}`); };
for (const tier of [0, 2, 4]) for (const wind of [6, 16]) {
  const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: wind, wave: 0.6 }); const boat = createBoat(scene, ocean, { groundAt: () => -8, spawn: { x: 0, z: 0, heading: 0 } }); applyTune(boat, tier, {});
  let t = 0, snatch = 0, v = null, far = 0, near = 1e9; const dt = 1 / 30, a = boat.debug.anc, step = () => { t += dt; SHARED.time.value = t; ocean.update(t, boat.position); boat.update(dt, t, { rudder: 0, trim: 0, crewed: true }); };
  boat.setAnchor(true); for (let i = 0; i < 30 * 90; i++) { const px = boat.position.x, pz = boat.position.z; step(); const vx = (boat.position.x - px) / dt, vz = (boat.position.z - pz) / dt; if (v && a.state === 'set' && i > 200) snatch = Math.max(snatch, Math.hypot(vx - v[0], vz - v[1]) / dt); v = [vx, vz]; if (i > 1500) { const d = Math.hypot(boat.debug.roller().x - a.x, boat.debug.roller().z - a.z) / a.scope; far = Math.max(far, d); near = Math.min(near, d); } }
  ok(`${TIERS[tier].name}, wind ${wind}: she lies to her chain`, far < 1.15 && far > 0.6, `${near.toFixed(2)} to ${far.toFixed(2)} of its reach`); ok(`${TIERS[tier].name}, wind ${wind}: no snatch`, snatch < (wind < 10 ? 0.7 : 3.6), `${snatch.toFixed(2)} m/s2 at most`);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);

// save-place.js floatFree: a boat saved in water that a later version of the islands turned into dry land is set afloat close by; every other boat stays.
//   node --import ./tests/reef/register.mjs tests/saves/float-free-node.mjs
import { floatFree } from '../../save-place.js';
const { W } = await import('../layout/world-node.mjs');
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };
const world = { groundAt: W.groundAt }, put = (x, z) => { const boat = { position: { x, z } }, moved = floatFree(boat, world); return { moved, ...boat.position, d: Math.hypot(boat.position.x - x, boat.position.z - z), g: W.groundAt(boat.position.x, boat.position.z) }; };
for (const [n, x, z] of [["Whalebone's west point", 396, 5472], ["Whalebone's north point", 908, 5408]]) { const r = put(x, z); console.log(`  ${n}: ground ${W.groundAt(x, z).toFixed(1)} m, moved ${r.d.toFixed(0)} m to ${r.g.toFixed(1)} m`); ok(W.groundAt(x, z) > -0.2 ? r.moved && r.g < -4 && r.d < 200 : !r.moved, `${n}: afloat`); }
{ let still = 0, n = 0; for (let i = 0; i < 4000; i++) { const x = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 6000, z = (Math.sin(i * 78.233) * 12543.123 % 1) * 6000, g = W.groundAt(x, z); if (g > -0.2) continue; n++; if (!put(x, z).moved) still++; } ok(still === n, `${still} of ${n} boats in water that floats a hull stay where they were saved`); }
ok(!floatFree(null, world) && !floatFree({ position: { x: 0, z: 0 } }, null), 'nothing to move: no error');
// at anchor, with the game's own boat: she stays afloat and near her anchor (it used to stay ashore and haul her back)
{ const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
  const THREE = await import('three'), { SHARED } = await import('../../shared.js'), { createOcean, createBoat } = await import('../../ocean.js'), { applyTune } = await import('../../shipyard.js');
  for (const [n, x, z, h] of [["Whalebone's north point", 930, 5410, 0], ["Whalebone's north shoal", 926, 5412, 2], ["Emberpeak's new bench", -2832, 1792, 1]]) {
    const scene = new THREE.Scene(), ocean = createOcean(scene), boat = createBoat(scene, ocean, { groundAt: W.groundAt }); applyTune(boat, 0, {}); boat.position.set(x, 0, z); boat.heading = h; boat.restoreRig({ reef: 0, anchor: 1 });
    const g0 = W.groundAt(x, z), moved = floatFree(boat, world); let shoal = -99; for (let i = 0; i < 30 * 90; i++) { SHARED.time.value = i / 30; ocean.update(i / 30, boat.position); boat.update(1 / 30, i / 30, null); shoal = Math.max(shoal, W.groundAt(boat.position.x, boat.position.z)); }
    const A = boat.anchorPoint, far = Math.hypot(boat.position.x - A.x, boat.position.z - A.z); ok(g0 > -0.2 && moved && boat.anchored && shoal < -2 && far < A.scope + 12, `${n}, at anchor: 90 s later in ${(-W.groundAt(boat.position.x, boat.position.z)).toFixed(1)} m, never less than ${(-shoal).toFixed(1)} m, ${far.toFixed(0)} m from her anchor`); } }
console.log(bad ? `FAIL (${bad})` : 'ALL PASS'); process.exit(bad ? 1 : 0);

// save-place.js floatFree: a boat saved in water that a later version of the islands turned into dry land is set afloat close by; every other boat stays.
//   node --import ./tests/reef/register.mjs tests/saves/float-free-node.mjs
import { floatFree } from '../../save-place.js';
const { W } = await import('../layout/world-node.mjs');
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); };
const world = { groundAt: W.groundAt }, put = (x, z) => { const boat = { position: { x, z } }, moved = floatFree(boat, world); return { moved, ...boat.position, d: Math.hypot(boat.position.x - x, boat.position.z - z), g: W.groundAt(boat.position.x, boat.position.z) }; };
for (const [n, x, z] of [["Whalebone's west point", 396, 5472], ["Whalebone's north point", 908, 5408]]) { const r = put(x, z); console.log(`  ${n}: ground ${W.groundAt(x, z).toFixed(1)} m, moved ${r.d.toFixed(0)} m to ${r.g.toFixed(1)} m`); ok(W.groundAt(x, z) > 1.2 ? r.moved && r.g < -4 && r.d < 200 : !r.moved, `${n}: afloat`); }
{ let still = 0, n = 0; for (let i = 0; i < 4000; i++) { const x = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 6000, z = (Math.sin(i * 78.233) * 12543.123 % 1) * 6000, g = W.groundAt(x, z); if (g > 1.2) continue; n++; if (!put(x, z).moved) still++; } ok(still === n, `${still} of ${n} boats on water, beach or bar stay where they were saved`); }
ok(!floatFree(null, world) && !floatFree({ position: { x: 0, z: 0 } }, null), 'nothing to move: no error');
console.log(bad ? `FAIL (${bad})` : 'ALL PASS'); process.exit(bad ? 1 : 0);

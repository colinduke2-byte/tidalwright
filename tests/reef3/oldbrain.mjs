// The home reef's one-of-a-kind old brain coral: where it is, and that a diver swimming at it rides over it, never through.
// node --import ./tests/reef/register.mjs tests/reef3/oldbrain.mjs
import * as THREE from 'three';
const { createWorld } = await import('../../world.js');
const w = createWorld(new THREE.Scene());
const ob = w.reefApi.stats.oldBrain;
console.log('old brain', JSON.stringify(ob));
if (!ob) { console.log('FAIL no old brain placed'); process.exit(1); }
let bad = 0;
for (let a = 0; a < 6.28; a += 0.5) {   // swim at it from all sides, a metre above the sand
  const p = new THREE.Vector3(ob.x + Math.sin(a) * 6, ob.y + 1, ob.z + Math.cos(a) * 6);
  for (let i = 0; i < 80; i++) { p.x -= Math.sin(a) * 0.1; p.z -= Math.cos(a) * 0.1; w.reefCollide(p, 0.45); }
  const d = Math.hypot(p.x - ob.x, p.z - ob.z), lift = p.y - ob.y;
  if (a === 0) console.log('end of a swim at it: ', d.toFixed(2), 'm from the centre,', lift.toFixed(2), 'm above its foot');
  if (d < 2.5 && lift < 2) { bad++; console.log('FAIL inside the coral', d.toFixed(2), lift.toFixed(2), 'bearing', a.toFixed(1)); }
}
console.log(bad ? bad + ' failures' : 'all checks passed');

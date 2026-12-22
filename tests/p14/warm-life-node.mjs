// Node check: warm-water life (pilot fish, mahi, weed mats, mantas, bait balls) only in warm water (Phase 14 leftovers).
// Run from the repo root: node --import ./tests/zone/on-index.mjs tests/p14/warm-life-node.mjs
const R = await import('../../region.js');
const A = await import('../../activities.js');
let bad = 0; const ck = (ok, m) => { console.log(ok ? 'PASS' : 'FAIL', m); if (!ok) { bad++; process.exitCode = 1; } };
ck(R.warmWater(null) === true, 'no look: warm (home)');
ck(R.warmWater({ water: { vis: 105 } }) === true, 'no water temp: warm (home, open sea, coral)');
ck(R.warmWater({ water: { temp: 4 } }) === false, 'the north (4 C): not warm');
ck(R.warmWater({ water: { temp: 20 } }) === true && R.warmWater({ water: { temp: 19.9 } }) === false, 'the line is 20 C');
ck(R.warmWater() === true, 'current region (home) is warm');
const gnd = () => -200;
let n = 0; for (let t = 0; t < 40 * 86400 && !n; t += 3600) n = A.debrisNear(gnd, 5000, 5000, 3000, t).length;
ck(n > 0, 'debris spawns at home (sanity)');
const north = await import('../../regions/north/region.js').catch(() => null);
const pkg = north && (north.default || north.REGION || north.PKG || north.pkg);
ck(!!(pkg && pkg.look), 'north package found');
const coral = (await import('../../regions/coral/region.js')).default;
ck(R.warmWater(coral.look) === true, 'coral package look is warm');
R.setRegion(pkg);
const O1 = await import('../../oneworld.js'), HERE = O1.ONE ? { x: -1245, z: -8900 } : { x: 0, z: 0 }; O1.setNow(HERE.x, HERE.z);   // in the one sea the water is judged where the player is: off Ravenhithe
ck(R.warmWater() === false, 'current region north: not warm');
ck(A.debrisNear(gnd, 5000, 5000, 3000, 0).length === 0, 'no debris in the north');
let m = 0; for (let t = 0; t < 40 * 86400; t += 3600) m += A.debrisNear(gnd, 5000, 5000, 3000, t).length;
ck(m === 0, 'no debris in the north over 40 days');
const SL = await import('../../sealife.js');
ck(['sardine', 'mahi', 'manta', 'pilotfish'].every((id) => !SL.livesHere(id)), 'north lists none of sardine, mahi, manta, pilotfish (schools.js bait balls follow this)');
R.setRegion(coral); if (O1.ONE) O1.setNow(8000, 700);
ck(R.warmWater() === true, 'current region coral: warm');
process.exit(bad ? 1 : 0);

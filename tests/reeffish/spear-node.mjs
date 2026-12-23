// The reef's own fish that look like something to spear can be aimed at and taken (reef-life.js reefSpearNear).
//   node --import ./tests/zone/on-index.mjs tests/reeffish/spear-node.mjs
import * as THREE from 'three';
const { createWorld } = await import('../../world.js'), { SHARED } = await import('../../shared.js'), RL = await import('../../reef-life.js'), { handNetOnly, ruleOf } = await import('../../fight.js'), { weightOf } = await import('../../sealife.js');
let bad = 0; const ok = (m, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (i !== '' ? '  ' + JSON.stringify(i).slice(0, 220) : '')); if (!c) { bad++; process.exitCode = 1; } };
const scene = new THREE.Scene(), w = createWorld(scene), cam = new THREE.PerspectiveCamera(70, 1.78, 0.1, 400), life = RL.createReefLife({ scene, world: w, camera: cam }), S = life.systems.swarms, arr = S.mesh.instanceMatrix.array;
let T = 0; const step = (p, look, n) => { for (let k = 0; k < n; k++) { T += 1 / 30; cam.position.set(p.x, p.y, p.z); cam.lookAt(look.x, look.y, look.z); cam.updateMatrixWorld(); life.update(1 / 30, T, p, 'dive'); } };
const seen = {}, drawnAt = (h) => { let d = 9; for (let i = 0; i < S.count; i++) { const o = i * 16; if (Math.hypot(arr[o], arr[o + 1], arr[o + 2]) > 1e-3) d = Math.min(d, Math.hypot(arr[o + 12] - h.x, arr[o + 13] - h.y, arr[o + 14] - h.z)); } return d; };
let off = 0, small = 0, wrong = 0, one = null;
for (const night of [0, 1]) { SHARED.night.value = night;
  for (const hd of S.heads) { const p = { x: hd.x + hd.r + 4, y: Math.min(hd.y + 1.5, -1), z: hd.z }; step(p, hd, 40); const hits = RL.reefSpearNear(p.x, p.y, p.z, 9, []);
    for (const h of hits) { seen[h.species.id] = (seen[h.species.id] || 0) + 1; if (handNetOnly(h.species) || ruleOf(h.species) !== 'keep') wrong++; if (!(h.weight > 0 && h.length > 0.1 && h.radius >= 0.1)) small++;
      if (h.species.id !== 'stoplightparrot' && drawnAt(h) > 0.01) off++; if (!one && h.species.id === 'yellowtail') { one = { h, hd, p }; } } } }
ok('grunts, yellowtail, squirrelfish and parrotfish can all be aimed at', ['frenchgrunt', 'bluestripedgrunt', 'yellowtail', 'squirrelfish', 'stoplightparrot'].every((id) => seen[id] > 0), seen);
ok('no hand-net or aquarium fish among them', wrong === 0); ok('each hit is where the fish is drawn', off === 0, off); ok('each has a length, a weight and a body', small === 0);
SHARED.night.value = 0; step(one.p, one.hd, 60); const list = () => RL.reefSpearNear(one.p.x, one.p.y, one.p.z, 14, []).filter((h) => h.species.id === 'yellowtail'), a = list(), h = a[0], n0 = a.length;
h.take(); ok('one taken is gone from the water at once', list().length === n0 - 1 && drawnAt(h) > 0.02, [n0, list().length]); step(one.p, one.hd, 300); ok('and is not back while you watch', list().length <= n0 - 1 && h.pop.gone[0] === 1);
T += 500; step(one.p, one.hd, 60); ok('nor later, while its school is in view', h.pop.gone[0] === 1);
{ const u = Math.hypot(one.p.x - one.hd.x, one.p.z - one.hd.z), q = (d) => ({ x: one.hd.x + (one.p.x - one.hd.x) / u * d, y: one.p.y, z: one.hd.z + (one.p.z - one.hd.z) / u * d }); step(q(40), q(80), 20); } step(one.p, one.hd, 90); list(); ok('out of sight for a while, the school is whole again', h.pop.gone[0] === 0);
const t0 = performance.now(), o = []; for (let k = 0; k < 2000; k++) { o.length = 0; RL.reefSpearNear(one.p.x, one.p.y, one.p.z, 9, o); } console.log(`one search: ${((performance.now() - t0) / 2000 * 1000).toFixed(0)} us`);
life.dispose(); ok('a reef that is gone has no fish to aim at', RL.reefSpearNear(one.p.x, one.p.y, one.p.z, 9, []).length === 0);
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);

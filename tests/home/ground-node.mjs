// Nothing of the island comes up through the floors of what is built on Driftwood Key (home-ground.js). Node only:
//   node --import ./tests/zone/on-index.mjs tests/home/ground-node.mjs          prints PASS / FAIL, exits 1 on a failure
// Every plot at every step, as a player builds it: no leaf, stalk or stone of the Key's own, and no ground, inside a room or on a floor;
// what stood there is back, to the last corner, when the building is gone (another save); nothing else on the Key is touched.
import * as THREE from 'three';
const { W } = await import('../layout/world-node.mjs');
const { mkHome, defaultHome, IDS } = await import('./stand-in.mjs');
const { clearing, groundPlots, under } = await import('../../home-ground.js');
let bad = 0; const ok = (c, m, info = '') => { if (!c) { bad++; process.exitCode = 1; } console.log(`${c ? 'PASS' : 'FAIL'} ${m}${c || info === '' ? '' : ' : ' + JSON.stringify(info).slice(0, 600)}`); };

{ // the tool itself
  const g = new THREE.BufferGeometry(), a = new Float32Array(27).map((_, i) => i * 0.1); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); const was = a.slice();
  const f = clearing(g, [{ x: 0, z: 0, r: 0.3, i0: 0, i1: 3 }, { x: 5, z: 0, r: 0.3, i0: 3, i1: 6 }, { x: 2.2, z: 0, r: 0.3, i0: 6, i1: 9 }]), P = groundPlots({ x: 0, z: 0, ry: Math.PI / 2, w: 2, d: 4 }, { walk: [] });
  ok(under(P, 1.9, 0) && !under(P, 0, 1.9) && under(P, 2.2, 0, 0.3), 'a turned plot covers what lies under it');
  ok(f(P) === 2 && a[1] === -60 && a[10] === was[10] && a[19] === -60, 'what stands on it, or within its own width of it, is away; the rest is not'); ok(f([]) === 0 && a.every((v, i) => v === was[i]), 'and it is all back when the building is gone');
}
const F = W.keyClear, A = F.geo.attributes.position.array, was = A.slice(), { home, state, frame } = await mkHome(W, {});
const load = (lv) => { state.g.home = { ...defaultHome(), claimed: true, lv }; state.emit('load', state.g); frame(0.1); };
ok(F.loose.length > 150, `the Key's loose plants and stones are known one by one (${F.loose.length})`);
let took = 0; const through = [], earth = [];
for (const id of IDS) for (const n of [1, 2, 3]) {
  load({ [id]: n }); if (home.level(id) !== n) continue; took = Math.max(took, F.away.size); const p = home.plot(id), I = home._placed.info[id], c = Math.cos(p.ry), s = Math.sin(p.ry);
  for (const w of I.walk) {
    const y = w.y;   // the floor, in the world
    for (const q of F.loose) for (let k = q.i0 * 3; k < q.i1 * 3; k += 3) { const dx = A[k] - p.x, dz = A[k + 2] - p.z, u = dx * c - dz * s, v = dx * s + dz * c; if (u > w.x0 && u < w.x1 && v > w.z0 && v < w.z1 && A[k + 1] > y - 0.02 && A[k + 1] < y + 1.8) { through.push([id, n, +u.toFixed(1), +v.toFixed(1), +(A[k + 1] - y).toFixed(2)]); break; } }
    for (let u = w.x0 + 0.15; u < w.x1 - 0.1; u += 0.2) for (let v = w.z0 + (id === 'docks' && w.z0 < 0 ? 0.9 : 0.2); v < w.z1; v += 0.2) { /* a deck's outer edge meets the sand, and a jetty's root runs into the beach: that is how one walks on to them */ const h = W.groundAt(p.x + u * c + v * s, p.z - u * s + v * c) - y; if (h > (id === 'boatshed' ? 0.035 : 0.01)) { /* the slip's sleepers and the shed's steps are bedded in the beach: the sand is level with them */ earth.push([id, n, +u.toFixed(1), +v.toFixed(1), +h.toFixed(2)]); v = 1e9; } }
  }
}
ok(!through.length, 'no plant and no stone of the Key comes up through a floor (to 1.8 m over it), at any plot and step', through); ok(!earth.length, 'nor does the ground', earth.slice(0, 12)); ok(took > 0, `(there was something to take away: ${took} at most)`);
load({}); ok(F.away.size === 0 && A.every((v, i) => v === was[i]), 'nothing built: every plant is back as it grew');
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);

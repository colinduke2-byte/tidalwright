// How the reef's named schools swim (reef-life.js createSchools), played out without a browser: by day, through dusk and dawn, and
// with a diver and a hunter among them.
// Run from the repo root: node --import ./tests/zone/on-index.mjs tests/reeffish/swim-node.mjs
//   1. a fish goes where its nose points (little of its way sideways or backwards) and never leaps
//   2. none grows, shrinks, appears or vanishes in the water: at dusk the wrasse go down into the reef and the squirrelfish
//      come out of it
//   3. none is drawn inside the rock
//   4. a school parts round a hunter and closes again
// TW_ROOT=<another tree> plays the same with that tree's reef-life.js.
import * as THREE from 'three';
const R = process.env.TW_ROOT || new URL('../../', import.meta.url).pathname;
const { createWorld } = await import(R + 'world.js'), { SHARED } = await import(R + 'shared.js'), RL = await import(R + 'reef-life.js');
let bad = 0; const fail = (m) => { bad++; process.exitCode = 1; console.log('FAIL', m); };
const scene = new THREE.Scene(), w = createWorld(scene), cam = new THREE.PerspectiveCamera(75, 1.78, 0.1, 400), life = RL.createReefLife({ scene, world: w, camera: cam });
const S = life.systems.swarms, A = S.mesh.instanceMatrix.array, N = S.count, K = RL.REEF_FISH.kinds, kd = S.mesh.geometry.getAttribute('aKind').array, wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const hd = S.heads[0], _v = new THREE.Vector3(); let T = 0;
function play(secs, diver, night, each = null, dt = 1 / 60) {
  const pr = new Float32Array(N * 4), pn = new Uint8Array(N), s = { way: 0, side: 0, back: 0, leap: 0, grow: 0, pop: 0, rock: 0, n: 0 }, pt = new Float64Array(N);
  for (let f = 0; f < secs / dt; f++) {
    T += dt; SHARED.night.value = night((f * dt) / secs); const p = diver(T);
    cam.position.set(hd.x - 7, hd.y + 5, hd.z - 7); cam.lookAt(hd.x, hd.y, hd.z); cam.updateMatrixWorld(); life.update(dt, T, p, 'dive'); if (each) each(f * dt);
    for (let i = 0; i < N; i++) {
      const o = i * 16, on = A[o + 13] > -9000 && A[o + 15] !== 0 && (A[o + 8] || A[o + 10]), x = A[o + 12], y = A[o + 13], z = A[o + 14];
      const g = w.groundAt(x, z), near = on || pn[i];
      if (on && pn[i] && (x !== pr[i * 4] || z !== pr[i * 4 + 2] || y !== pr[i * 4 + 1])) {
        const q = i * 4, DT = T - pt[i], dx = x - pr[q], dz = z - pr[q + 2], d = Math.hypot(dx, dz), l = Math.hypot(A[o + 8], A[o + 10]) || 1, fx = A[o + 8] / l, fz = A[o + 10] / l, fw = dx * fx + dz * fz;
        s.n++; s.way += d; s.side += Math.abs(dx * fz - dz * fx); if (fw < 0) s.back -= fw; s.leap = Math.max(s.leap, Math.hypot(d, y - pr[q + 1]) / DT);
        const sz = Math.hypot(A[o + 8], A[o + 9], A[o + 10]); s.grow = Math.max(s.grow, Math.abs(sz - pr[q + 3]) / sz);
        if (y < g - 0.12 && !['blueheadwrasse', 'squirrelfish'].includes(K[kd[i * 2]].id)) s.rock++;
      }
      if (on !== !!pn[i] && f > 1 && !on === !!pn[i]) { const yy = on ? y : pr[i * 4 + 1], gg = on ? g : w.groundAt(pr[i * 4], pr[i * 4 + 2]); _v.set(on ? x : pr[i * 4], yy, on ? z : pr[i * 4 + 2]).project(cam); if (yy > gg + 0.15 && Math.abs(_v.x) < 1 && Math.abs(_v.y) < 1 && _v.z < 1 && Math.hypot((on ? x : pr[i * 4]) - hd.x, (on ? z : pr[i * 4 + 2]) - hd.z) < 75) { s.pop++; if (process.env.DIAG && s.pop < 9) console.log('  pop', on, K[kd[i * 2]].id, (yy - gg).toFixed(2), (f * dt).toFixed(1)); } }
      if (on && (!pn[i] || x !== pr[i * 4] || y !== pr[i * 4 + 1])) { pr[i * 4] = x; pr[i * 4 + 1] = y; pr[i * 4 + 2] = z; pr[i * 4 + 3] = Math.hypot(A[o + 8], A[o + 9], A[o + 10]); pt[i] = T; }
      pn[i] = on ? 1 : 0;
    }
  }
  return s;
}
const lap = (r) => (t) => ({ x: hd.x + Math.sin(t * 0.3) * r, y: hd.y + 1.6, z: hd.z + Math.cos(t * 0.3) * r }), off = () => ({ x: hd.x - 13, y: hd.y + 7, z: hd.z - 13 });
for (const [name, d, nk, secs] of [['day, nobody near', off, () => 0, 14], ['day, a diver circling', lap(2.5), () => 0, 14], ['dusk', lap(9), (u) => u, 60], ['dawn', lap(9), (u) => 1 - u, 60]]) {
  play(3, d, () => nk(0)); const s = play(secs, d, nk);
  console.log(`${name}: ${(s.n / secs / 60).toFixed(0)} fish, sideways ${(100 * s.side / s.way).toFixed(1)} %, backwards ${(100 * s.back / s.way).toFixed(2)} %, fastest ${s.leap.toFixed(1)} m/s, most growth in a frame ${(100 * s.grow).toFixed(2)} %, came or went in open water ${s.pop}, in the rock ${s.rock}`);
  if (s.side / s.way > 0.2) fail('fish slide sideways: ' + name); if (s.back / s.way > 0.01) fail('fish go backwards: ' + name); if (s.leap > 6) fail('a fish leaps: ' + name);
  if (s.grow > 0.001) fail('a fish changes size: ' + name); if (s.pop) fail('fish appear or vanish in open water: ' + name); if (s.rock > s.n * 0.002) fail('fish in the rock: ' + name);
}
if (!process.env.TW_ROOT) {
  const H = await import(R + 'lifefloor.js'), g = S.groups.find((q) => q.mode === 'top' && q.h === 0); let open = 0, m = 0, before = 0, mb = 0, after = 0, ma = 0;
  const count = (x, y, z) => { let c = 0; for (let i = g.i0; i < g.i1; i++) if (Math.hypot(A[i * 16 + 12] - x, A[i * 16 + 13] - y, A[i * 16 + 14] - z) < 1.5) c++; return c; };
  const at = (u) => [g.cx, g.cy, g.cz + (u - 6) * 1.5];
  play(14, off, () => 0, (u) => { const q = at(u); H.turnHunters(); if (u > 1 && u < 11) H.addHunter(q[0], q[1], q[2], 0, 1.5, 4); if (u < 1) { before += count(g.cx, g.cy, g.cz); mb++; } else if (Math.abs(u - 6) < 0.5) { open += count(...q); m++; } });
  play(8, off, () => 0, (u) => { H.turnHunters(); if (u > 6) { after += count(g.cx, g.cy, g.cz); ma++; } });
  console.log(`sergeant majors within 1.5 m of the middle: ${(before / mb).toFixed(1)} before, ${(open / m).toFixed(1)} round a hunter there, ${(after / ma).toFixed(1)} after`);
  if (open / m > 0.35 * before / mb) fail('the school does not part'); if (after / ma < 0.5 * before / mb) fail('the school does not close again');
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS');

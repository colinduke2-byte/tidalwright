// CPU cost of avoid.update in node, no browser: a synthetic dense scene (whales, sharks, dolphins, mid and small fish, a boat, a diver),
// animals swimming on scripted paths that cross. Measures process CPU time (not wall time), so a loaded machine does not inflate it.
//   node --import ./tests/avoid/register.mjs tests/avoid/bench.mjs [frames=2000] [fish=1500]
import * as THREE from 'three';
import { createAvoid } from '../../avoid.js';
const REEF = process.env.MID ? ' (reef: ' + process.env.MID + ' mid-size animals near the sea floor)' : '';
const FRAMES = +(process.argv[2] || 2000), NFISH = +(process.argv[3] || 1500);
let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(); camera.position.set(0, -4, 0);
const GUS = +(process.env.GROUND_US || 0);   // GROUND_US=2: make each floor lookup cost about as much as the game's world.groundAt (about 2 us)
let gCalls = 0; const gBy = {};
const world = { groundAt: (x, z) => { gCalls++; if (process.env.WHERE && (gCalls & 7) === 0) { const l = (new Error().stack.split('\n')[3] || '').replace(/.*avoid\.js[^:]*:/, 'avoid.js:').replace(/:\d+\)?$/, ''); gBy[l] = (gBy[l] || 0) + 8; } if (GUS) { const e = performance.now() + GUS / 1000; while (performance.now() < e); } return -26 + 6 * Math.sin(x * 0.02) * Math.cos(z * 0.02); } };
const boat = { position: new THREE.Vector3(30, 0, 40), heading: 0.6, anchored: true, anchorPoint: { x: 20, z: 55, depth: 20 }, speed: 0, hullShape: { c: 4, a: 7.5, b: 2.4 } };
const player = { mode: 'dive', position: new THREE.Vector3(0, -4, 0) };
const yard = { shown: { tier: 3 } };
const kinds = [  // name, length, count, speed, y
  ['sealife-humpback', 12, 12, 2.2, -9], ['sealife-spermwhale', 14, 6, 1.8, -14], ['sealife-whaleshark', 9, 6, 1.2, -4], ['sealife-dolphin', 2.6, 30, 3.5, -3],
  ['shark-tiger', 3.4, 10, 1.6, -8], ['sealife-tuna', 1.6, 60, 3.0, -7], ['sealife-spinner', 1.9, 40, 3.5, -2], ['sealife-snapper', 0.55, 200, 1.2, -9], ['reeflife-grouper', 0.9, +(process.env.MID || 0), 0.6, -23],
];
const meshes = [];
const add = (name, L, n, sp, y0) => {
  const geo = new THREE.BoxGeometry(L * 0.18, L * 0.2, L); const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), n); m.name = name; m.frustumCulled = false;
  const A = []; for (let i = 0; i < n; i++) A.push({ x: (rnd() - 0.5) * 300, y: y0 + (rnd() - 0.5) * 4, z: (rnd() - 0.5) * 300, a: rnd() * 6.28, w: (rnd() - 0.5) * 0.1, sp: sp * (0.7 + 0.6 * rnd()) });
  scene.add(m); meshes.push({ m, A });
};
for (const [nm, L, c, sp, y] of kinds) add(nm, L, c, sp, y);
// schools of small fish: clusters
{ const geo = new THREE.BoxGeometry(0.06, 0.1, 0.3), m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), NFISH); m.name = 'schools-sardine'; m.frustumCulled = false;
  const A = []; for (let i = 0; i < NFISH; i++) { const c = (i / 150) | 0; A.push({ x: Math.sin(c * 2.1) * 40 + (rnd() - 0.5) * 8, y: -5 - (c % 4) * 2 + (rnd() - 0.5) * 3, z: Math.cos(c * 1.7) * 40 + (rnd() - 0.5) * 8, a: c * 0.6 + rnd() * 0.5, w: 0, sp: 1.4 }); }
  scene.add(m); meshes.push({ m, A }); }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const dt = 1 / 60;
function script() {   // what the animal systems do each frame: write instance matrices
  for (const { m, A } of meshes) {
    for (let i = 0; i < A.length; i++) {
      const a = A[i]; a.a += a.w * dt + (rnd() - 0.5) * 0.01; a.x += Math.sin(a.a) * a.sp * dt; a.z += Math.cos(a.a) * a.sp * dt;
      if (Math.abs(a.x) > 160 || Math.abs(a.z) > 160) a.a += Math.PI;
      _q.setFromEuler(_e.set(0, a.a, 0)); _m.compose(_p.set(a.x, a.y, a.z), _q, _s); m.setMatrixAt(i, _m);
    }
    m.instanceMatrix.needsUpdate = true;
  }
}
const avoid = createAvoid({ scene, camera, world, ocean: { heightAt: (x, z, t) => 0.4 * Math.sin(x * 0.3 + t), crestMax: () => 0.4 }, boat, player, yard });
let t = 0; const cpu = [], wall = [];
for (let f = 0; f < FRAMES + 120; f++) {
  script(); t += dt; boat.position.x += 0.0; 
  const c0 = process.cpuUsage(), w0 = performance.now();
  if (!process.env.NOUPDATE) avoid.update(dt, t);
  const c1 = process.cpuUsage(c0), w1 = performance.now();
  if (f >= 120) { cpu.push((c1.user + c1.system) / 1000); wall.push(w1 - w0); }
}
const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const f2 = (v) => v.toFixed(2);
if (process.env.WHERE) console.log('floor lookups per frame by line:', Object.entries(gBy).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => k.trim() + ' ' + (v / (FRAMES + 120)).toFixed(0)).join(', '));
console.log(`floor lookups per frame: ${(gCalls / (FRAMES + 120)).toFixed(0)}`);
console.log(`avoid.update over ${FRAMES} frames, ${meshes.reduce((n, o) => n + o.A.length, 0)} animals (${JSON.stringify(avoid.stats)})`);
console.log(`  cpu ms:  median ${f2(q(cpu, 0.5))}  p95 ${f2(q(cpu, 0.95))}  p99 ${f2(q(cpu, 0.99))}  max ${f2(Math.max(...cpu))}`);
console.log(`  wall ms: median ${f2(q(wall, 0.5))}  p95 ${f2(q(wall, 0.95))}  p99 ${f2(q(wall, 0.99))}  max ${f2(Math.max(...wall))}`);

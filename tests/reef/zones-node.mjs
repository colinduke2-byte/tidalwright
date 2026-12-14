// Home reef zoning (Phase 9, workstream D), node only:
//   1. sand halos: every lagoon head and patch reef has a bare sand ring, with no turtle grass on it (reef or scenery)
//   2. no kelp anywhere near home (kelp lives in the cold far zones)
//   3. no straight terrain step where the fore-reef shaping box ends (the old box cut the 20 m floor at x -50 and z -203)
//   4. the crest line for the surf: a continuous run of points just under the surface, with surge gaps
//   5. the home reef draws no more triangles than it did before this work (main 3b1a5ca: 1,308,063 instanced)
// Run from the repo root: node --import ./tests/reef/register.mjs tests/reef/zones-node.mjs
import * as THREE from 'three';
const { createWorld } = await import('../../world.js');
const { REEFZONE } = await import('../../reef.js');
const scene = new THREE.Scene();
const w = createWorld(scene);
const api = w.reefApi;
let bad = 0;
const fail = (m) => { bad++; process.exitCode = 1; console.log('FAIL', m); };

// 1. halos
const heads = w.reefAnchors.heads;
let ringed = 0;
for (const h of heads) {
  let n = 0; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, o = h.r * 1.45 + 1; if (api.halo(h.x + Math.sin(a) * o, h.z + Math.cos(a) * o) > 0.5) n++; }
  if (n >= 9) ringed++;
}
console.log('heads with a sand halo:', ringed, '/', heads.length);
if (ringed < heads.length * 0.9) fail('heads without a sand halo: ' + (heads.length - ringed));
let grassIn = 0, grassAll = 0;
for (const s of api.lod.sets) if (s && /-grass-/.test(s.hi.name)) for (let i = 0; i < s.n; i++) { grassAll++; if (api.halo(s.P[i * 4], s.P[i * 4 + 2]) >= REEFZONE.haloGrass) grassIn++; }
const M = new THREE.Matrix4(), p = new THREE.Vector3();
let sgIn = 0, sgAll = 0, kelp = 0;
scene.traverse((o) => {
  if (/kelp/i.test(o.name || '')) kelp++;
  if (o.isInstancedMesh && o.name === 'scn-seagrass') for (let i = 0; i < o.instanceMatrix.count; i++) { o.getMatrixAt(i, M); p.setFromMatrixPosition(M); sgAll++; if (api.halo(p.x, p.z) >= REEFZONE.haloGrass) sgIn++; }
});
console.log('turtle grass on halos: reef', grassIn, '/', grassAll, ', scenery', sgIn, '/', sgAll);
if (grassIn || sgIn) fail('turtle grass on a sand halo');
if (!grassAll || !sgAll) fail('no turtle grass at all (check the names)');

// 2. kelp
console.log('kelp objects in the home scene:', kelp);
if (kelp) fail('kelp at home');

// 3. no step in the deep floor round the old shaping box edge
let worst = 0, at = '';
const scan = (x0, z0, x1, z1) => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.5); let prev = w.groundAt(x0, z0); for (let i = 1; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n, g = w.groundAt(x, z); if (Math.abs(g - prev) > worst) { worst = Math.abs(g - prev); at = x.toFixed(1) + ',' + z.toFixed(1); } prev = g; } };
for (let z = -205; z <= -150; z += 5) scan(-75, z, -30, z);    // across the old x edge (-50)
for (let x = -40; x <= 120; x += 10) scan(x, -215, x, -190);   // across the old z edge (-203)
console.log('largest floor jump between 0.5 m samples near the old box edges:', worst.toFixed(2), 'm at', at);
if (worst > 0.5) fail('terrain step in the deep floor');

// 4. crest line
const crest = api.crestLine();
const ys = crest.map((c) => c.y), gaps = crest.filter((c) => c.gap > 0.5).length;
let maxGap = 0; for (let i = 1; i < crest.length; i++) maxGap = Math.max(maxGap, Math.hypot(crest[i].x - crest[i - 1].x, crest[i].z - crest[i - 1].z));
console.log('crest line:', crest.length, 'points, top', Math.max(...ys).toFixed(2), 'to', Math.min(...ys).toFixed(2), 'm, surge-gap points', gaps, ', widest spacing', maxGap.toFixed(1), 'm');
if (crest.length < 24) fail('crest line too short');
if (crest.some((c) => c.y > -0.9 || (c.gap < 0.3 && c.y < -2.2) || Math.abs(Math.hypot(c.nx, c.nz) - 1) > 1e-6 || c.nz > 0)) fail('crest point out of range (top must sit 0.9 to 2.2 m down outside the surge gaps)');
if (!gaps || gaps > crest.length * 0.6) fail('crest gaps missing or everywhere');
if (maxGap > 6) fail('crest line has holes');

// 5. triangles
const tris = api.stats.instancedTriangles ?? api.lod.fullTris();
console.log('home reef instanced triangles:', tris);
if (tris > 1308063) fail('more home reef triangles than before');

console.log(bad ? bad + ' failed' : 'zones: all good');

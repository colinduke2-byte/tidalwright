// Reef checks (node): boat clearance over the reef, anchor sanity, arch and cave passable, 3D rock blocks, timings.
// Run from the repo root: node --import ./tests/reef/register.mjs tests/reef/check.mjs
import * as THREE from 'three';
const { createWorld } = await import('../../world.js');
const w = createWorld(new THREE.Scene());
const A = w.reefAnchors, api = w.reefApi; let bad = 0;
const fail = (m) => { bad++; process.exitCode = 1; console.log('FAIL', m); };
// 1. shallow: new obstacles to the boat (ground above -0.8 where the boat could sail before? compare to terrain-only sample)
let shallow = 0;
let ground = 0; for (let x = -20; x < 180; x += 1) for (let z = -220; z < -45; z += 1) { const g = w.groundAt(x, z); if (g > -1.1) shallow++; if (g > -0.8) ground++; }
console.log('boat would ground (> -0.8 m):', ground);
console.log('cells shallower than 1.1 m in reef box:', shallow);
// 2. anchors sanity
for (const h of A.heads) if (h.y > -1.2) fail('head too shallow ' + JSON.stringify(h));
for (const h of A.holes) { const l = Math.hypot(h.nx, h.ny, h.nz); if (Math.abs(l - 1) > 0.1) fail('hole normal ' + l); const g = w.groundAt(h.x + h.nx * 1.5, h.z + h.nz * 1.5); if (g > h.y + 0.5) fail('hole faces into rock ' + JSON.stringify(h) + ' g=' + g.toFixed(2)); }
for (const s of A.sand) { const g = w.groundAt(s.x, s.z); if (g > -1) fail('sand too shallow'); }
for (const c of A.caves) { const g = w.groundAt(c.x, c.z); if (c.y < g) fail('cave below ground ' + JSON.stringify(c) + ' g=' + g); const p = { x: c.x, y: c.y, z: c.z }; if (w.reefCollide(p, 0.3)) fail('cave centre inside rock ' + JSON.stringify(c)); }
for (const a of A.anemones) { const g = w.groundAt(a.x, a.z), onArch = Math.hypot(a.x - A.arches[0].x, a.z - A.arches[0].z) < 4.5; if (!onArch && Math.abs(g - a.y) > 0.8) fail('anemone off ground ' + (g - a.y).toFixed(2)); }
// 3. swim through the arch along the passage: no blocking, and the lintel blocks from above
const ar = A.arches[0], px = ar.az, pz = -ar.ax; // passage direction (perpendicular to the span)
{ const p = new THREE.Vector3(ar.x - px * 8, ar.y, ar.z - pz * 8); let maxDev = 0;
  for (let i = 0; i <= 160; i++) { p.x += px * 0.1; p.z += pz * 0.1; const g = w.groundAt(p.x, p.z); p.y = Math.max(ar.y, g + 0.45); const o = p.clone(); w.reefCollide(p, 0.45); maxDev = Math.max(maxDev, o.distanceTo(p)); }
  console.log('arch passage: max push', maxDev.toFixed(3), 'end', p.x.toFixed(1), p.z.toFixed(1), 'expected', (ar.x + px * 8).toFixed(1), (ar.z + pz * 8).toFixed(1), 'clearance', ar.clearance.toFixed(2));
  if (maxDev > 0.05) fail('arch passage blocked');
  const q = new THREE.Vector3(ar.x, ar.y, ar.z); for (let i = 0; i < 60; i++) { q.y += 0.1; w.reefCollide(q, 0.45); } console.log('rising under the lintel stops at', q.y.toFixed(2), 'lintel bottom ~', api.arch.under.toFixed(2));
  if (q.y > api.arch.top) fail('rose through the lintel');
  const s = new THREE.Vector3(ar.x - ar.ax * 8, ar.y, ar.z - ar.az * 8); for (let i = 0; i < 160; i++) { s.x += ar.ax * 0.1; s.z += ar.az * 0.1; w.reefCollide(s, 0.45); }
  console.log('swimming along the span into a pillar: reached', Math.hypot(s.x - ar.x, s.z - ar.z).toFixed(2), 'm from centre');
}
// 4. cave: swim in from the sea
{ const c = A.caves[0], p = new THREE.Vector3(c.x + c.nx * 7, c.y, c.z + c.nz * 7); let maxDev = 0;
  for (let i = 0; i < 70; i++) { p.x -= c.nx * 0.1; p.z -= c.nz * 0.1; const g = w.groundAt(p.x, p.z); if (p.y < g + 0.45) p.y = g + 0.45; const o = p.clone(); w.reefCollide(p, 0.45); maxDev = Math.max(maxDev, o.distanceTo(p)); }
  console.log('cave entry: max push', maxDev.toFixed(3), 'dist to centre', Math.hypot(p.x - c.x, p.z - c.z).toFixed(2), 'y', p.y.toFixed(2), 'floor', w.groundAt(c.x, c.z).toFixed(2));
  if (maxDev > 0.1) fail('cave mouth blocked');
  const q = new THREE.Vector3(c.x - c.nx * 0.3, c.y, c.z - c.nz * 0.3); for (let i = 0; i < 80; i++) { q.y += 0.1; w.reefCollide(q, 0.45); } console.log('rising in the cave stops at', q.y.toFixed(2));
}
// 5. collide perf + no allocation
{ const p = new THREE.Vector3(); const t0 = performance.now(); for (let i = 0; i < 1e6; i++) { p.set(ar.x + Math.sin(i) * 6, ar.y + Math.cos(i * 0.7) * 3, ar.z + Math.cos(i) * 6); w.reefCollide(p, 0.45); } console.log('collide us/call', ((performance.now() - t0) / 1e6 * 1000).toFixed(3)); }
{ const t0 = performance.now(); let s = 0; for (let i = 0; i < 2e5; i++) s += w.groundAt(40 + (i % 400) * 0.3, -60 - (i / 400 | 0) * 0.2); console.log('groundAt us/call (reef area)', ((performance.now() - t0) / 2e5 * 1000).toFixed(3)); }
{ const pp = new THREE.Vector3(ar.x, ar.y, ar.z); const t0 = performance.now(); for (let i = 0; i < 1000; i++) api.update(1 / 60, pp); console.log('update ms/frame', ((performance.now() - t0) / 1000).toFixed(4)); }
console.log(bad ? bad + ' failures' : 'all checks passed');
console.log('anchor sample', JSON.stringify({ head: A.heads[0], hole: A.holes[0], anemone: A.anemones[0], sand: A.sand[0], ledge: A.ledges[0], cave: A.caves[0], arch: A.arches[0], wall: A.wall[0] }));

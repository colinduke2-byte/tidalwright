// The massive corals hold a diver off (reef.js coralPush, through world.coralPush in player.js): swum at from every side the diver is never left
// inside one, gets round or over it, and the arch and the cave stay open.
// Run: node --import ./tests/zone/on-index.mjs tests/reef/coralpush-node.mjs
import * as THREE from 'three';
const { createWorld } = await import('../../world.js');
const w = createWorld(new THREE.Scene()), api = w.reefApi, A = w.reefAnchors; let bad = 0;
const check = (ok, text) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}`); if (!ok) bad++; };
check(api.stats.bigCorals > 20, `${api.stats.bigCorals} massive corals on the home reef`);
// swims across the reef, 1.4 m/s, 0.5 m over the ground, a frame at a time
const p = new THREE.Vector3(), q = new THREE.Vector3(); let hits = 0, stuck = 0, inside = 0, jump = 0, swims = 0;
for (let k = 0; k < 400; k++) {
  const a = k * 2.399, x0 = 20 + (k * 37 % 110), z0 = -70 - (k * 53 % 80), g0 = w.groundAt(x0, z0); if (g0 > -3) continue;
  p.set(x0, g0 + 0.5, z0); for (let j = 0; j < 4; j++) api.coralPush(p, 0.35); const s = p.clone(); let touched = false; swims++;
  for (let i = 0; i < 360; i++) {
    p.x += Math.sin(a) * 1.4 / 60; p.z += Math.cos(a) * 1.4 / 60; q.copy(p); if (api.coralPush(p, 0.35)) { hits++; touched = true; }
    const g = w.groundAt(p.x, p.z) + 0.45; if (p.y < g) p.y = g; else p.y -= Math.min(0.01, p.y - g);
    jump = Math.max(jump, q.distanceTo(p));
    q.copy(p); q.y = Math.max(q.y, g); if (api.coralPush(q, -0.05)) inside++;
  }
  if (touched && Math.hypot(p.x - s.x, p.z - s.z) < 2) stuck++;
}
check(hits > 100, `${swims} swims, ${hits} frames in touch with a coral`);
check(inside === 0, `never left inside one (${inside} frames)`);
check(stuck <= swims * 0.03, `${stuck} swims of ${swims} held up on a coral met head on`);
for (const c of A.caves) { p.set(c.x, c.y, c.z); check(!api.coralPush(p, 0.35), `open water at the cave spot ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`); }
{ const a = A.arches[0]; p.set(a.x, a.y, a.z); check(!api.coralPush(p, 0.35), 'the arch is open'); }
{ const t = performance.now(); for (let i = 0; i < 1e6; i++) { p.set(20 + i % 110, -6, -70 - i % 80); api.coralPush(p, 0.35); } const us = (performance.now() - t) / 1e3; check(us < 2, `${us.toFixed(3)} us a call`); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);

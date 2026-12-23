// Out of deep water and over a steep-sided bank of sand, on foot (user, v72: stuck on the bar by Gullhaven's harbour light).
//   node --import ./tests/zone/on-index.mjs tests/move/bar-node.mjs
// The game's own ground is searched for banks that rise steeply out of a channel and stay under water at the top. The real player
// swims up to each square on, and wades and swims at it both ways: over it, never held.
import { playerRig } from './node-rig.mjs';
import { ISLANDS } from '../layout/world-node.mjs';
let fails = 0; const ok = (n, c, w = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}  ${w}`); };
const R = await playerRig(), G = (x, z) => R.world.groundAt(x, z), B = 0.6; R.boat.position.set(9000, 0, 9000); R.hold = { x: 9000, z: 9000, heading: 0 };
const g2 = (x, z) => [(G(x + B, z) - G(x - B, z)) / (2 * B), (G(x, z + B) - G(x, z - B)) / (2 * B)];
const L = [];
for (const I of ISLANDS) { const r = I.r * 1.3, c = [];
  for (let z = I.z - r; z < I.z + r; z += 2) for (let x = I.x - r; x < I.x + r; x += 2) {
    const h = G(x, z); if (h > -0.35 || h < -0.9) continue;
    const [a, b] = g2(x, z), s = Math.hypot(a, b); if (s < 1.0 || s > 2.6) continue;
    const ux = a / s, uz = b / s; let top = -9, low = 9, far = 0; for (let d = 0; d <= 5; d += 0.5) { top = Math.max(top, G(x + ux * d, z + uz * d)); far = G(x + ux * d, z + uz * d); } for (let d = 0; d <= 5; d += 0.5) low = Math.min(low, G(x - ux * d, z - uz * d));
    if (top > -0.05 || low > -1.3) continue;
    if (c.every((q) => Math.hypot(q.x - x, q.z - z) > 10)) c.push({ id: I.id, x, z, ux, uz, s, top, low });
  }
  console.log(I.id, c.length, 'steep banks under water'); L.push(...c.sort((p, q) => q.s - p.s).slice(0, 8));
}
// ledges: the ground jumps up under water (rock, reef flat, mangrove mud), at places found on the islands; both ways across each
for (const [id, x, z] of [['atoll', 1709.5, -1521], ['atoll', 1841.5, -1521], ['atoll', 1809.5, -1473], ['cays', 4104.5, -346], ['mangrove', 2315.5, 2253], ['mangrove', 2155.5, 2269], ['mangrove', 2379.5, 2313]]) {
  const up = G(x + 0.8, z) > G(x - 0.8, z) ? 1 : -1; L.push({ id: id + ' ledge', x, z, ux: up, uz: 0, s: 9, top: G(x + 0.8 * up, z), low: G(x - 0.8 * up, z), near: 1.5, over: 1.2 });
}
// and the harbour at Gullhaven, where the wall was: out from the shallows into the deep
for (const [x, z, ux, uz] of [[-1526, -3080, 1, 0], [-1526, -3070, 1, 0], [-1475, -3105, -0.6, 0.8], [-1465, -3100, -0.6, 0.8], [-1485, -3113, -0.6, 0.8]]) L.push({ id: 'Gullhaven bar', x, z, ux, uz, s: 0, top: 0, low: 0, near: 4, over: 4 });
let held = 0, n = 0; const bad = [];
for (const q of L) for (const run of [false, true]) {
  n++; const x0 = q.x - q.ux * (q.near || 5), z0 = q.z - q.uz * (q.near || 5), over = q.over || 4;
  R.place(G(x0, z0) < -1.15 ? 'swim' : 'walk', x0, z0, Math.atan2(q.ux, q.uz));
  R.keysTo(run ? ['KeyW', 'ShiftLeft'] : ['KeyW']); let best = -9, tm = 0; for (; tm < 14 && best < over; tm += 1 / 60) { R.step(); const p = R.player.position; best = Math.max(best, (p.x - q.x) * q.ux + (p.z - q.z) * q.uz); }
  if (best < over) { held++; bad.push(`${q.id} ${q.x.toFixed(0)},${q.z.toFixed(0)} slope ${q.s.toFixed(2)} top ${q.top.toFixed(2)} got ${best.toFixed(1)} m ${R.player.mode}`); }
}
ok(`${n} crossings of ${L.length} steep banks: none held`, n > 6 && !held, `${held} held: ${bad.slice(0, 8).join(' | ')}`);
process.exit(fails ? 1 : 0);

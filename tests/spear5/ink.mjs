// Octopus ink on a near miss. node --import ./tests/zone/on-index.mjs tests/spear5/ink.mjs
import { open, ROOT } from './harness.mjs';
import { mkdirSync } from 'fs';
mkdirSync(ROOT + 'p4shots/spear5/', { recursive: true });
const shot = async (h, name) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: ROOT + 'p4shots/spear5/' + name + '.png', timeout: 300000 }); };
const h = await open('index.html', 'play=1&hour=11&mute=1', { width: 640, height: 360 });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const R = await h.ev(() => ({ x: __tw.world.reef.x, z: __tw.world.reef.z }));
// a rocky spot 4 to 12 m deep near the reef for two dens
const spot = await h.ev(([rx, rz]) => {
  const T = __tw; let best = null;
  for (let r = 6; r < 70 && !best; r += 4) for (let a = 0; a < 6.28 && !best; a += 0.3) { const x = rx + Math.sin(a) * r, z = rz + Math.cos(a) * r, g = T.world.groundAt(x, z); if (g < -4 && g > -12) best = { x, z, g }; }
  return best;
}, [R.x, R.z]);
ok('found a place for a den', !!spot, JSON.stringify(spot));
await h.ev((s) => { __tw.critters.spawner.add('octopus', [{ x: s.x, z: s.z, hab: 'rock', yaw: 0 }, { x: s.x + 40, z: s.z, hab: 'rock', yaw: 0 }], 'spear5'); }, spot);
// diver well outside the startle distance (4.5 m closing, 1.5 m near)
await h.go(spot.x, spot.g + 3, spot.z - 9, 0, 0.3, 4);
await h.adv(3);
const slot = () => h.ev((s) => {
  const o = __tw.critters.systems.octopus.slots.filter((q) => q.on).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0];
  return o ? { mode: o.mode, x: o.x, y: o.y, z: o.z, ink: __tw.critters.stats.inks, live: __tw.critters.systems.puffs.live, flash: o.flashT } : null;
}, spot);
let o0 = await slot();
ok('an octopus is at the den, in its den, nobody has startled it', o0 && o0.mode !== 'jet' && o0.ink === 0, JSON.stringify(o0));
// throw: tip path from the diver passing `off` metres to the side of the octopus (the hand is at the diver)
const miss = (off, far = 0) => h.ev(([o, off, far]) => {
  const T = __tw, S = T.player.debug.spear, P = T.player.position;
  S.start.set(P.x, P.y + 0.3, P.z); const dx = o.x + off - P.x, dz = o.z + far - P.z, dy = o.y + 0.3 - (P.y + 0.3), l = Math.hypot(dx, dy, dz);
  S.dir.set(dx / l, dy / l, dz / l);
  const e = { x: P.x + S.dir.x * (l + 3), y: P.y + 0.3 + S.dir.y * (l + 3), z: P.z + S.dir.z * (l + 3) };
  T.player.spearKit.onMiss(S, false, e.x, e.y, e.z, T.clock.t);
  return true;
}, [o0, off, far]);
// 1. far miss (4 m off the line): nothing
await miss(4);
await h.adv(0.2);
let o1 = await slot();
ok('a miss 4 m wide leaves it alone', o1.mode !== 'jet' && o1.ink === o0.ink, JSON.stringify(o1));
// 2. near miss (0.8 m off): flash, ink, jet
await miss(0.8);
await h.ev(() => { __tw.noRender = false; });
await h.adv(0.15);
let o2 = await slot();
ok('a near miss makes it jet', o2.mode === 'jet' && o2.ink === o0.ink + 1, JSON.stringify(o2));
ok('and puts an ink cloud in the water', o2.live >= o0.live + 12, `${o0.live} -> ${o2.live} puffs`);
await shot(h, 'ink-0');
const mid = [];
for (const [t, name] of [[0.45, 'ink-1'], [1.6, 'ink-2'], [2.5, 'ink-3']]) { await h.adv(t - (mid.at(-1)?.t ?? 0.15)); mid.push({ t, ...(await slot()) }); await shot(h, name); }
const moved = Math.hypot(mid.at(-1).x - o0.x, mid.at(-1).z - o0.z);
ok('it jetted several metres away', moved > 3, `${moved.toFixed(1)} m`);
const peak = Math.max(...mid.map((m) => m.live));
await h.adv(8);
const o3 = await slot();
ok('the ink drifts and fades away (cheap: a few dozen puffs, gone after ~9 s)', peak > 12 && peak < 120 && o3.live < peak / 3, `peak ${peak}, after ${o3.live}`);
// 3. the hit path also counts (a fish hit elsewhere while an octopus is by the line): the other den, 40 m off
await h.go(spot.x + 40, spot.g + 3, spot.z - 9, 0, 0.3, 4); await h.adv(2);
o0 = await h.ev((s) => { const o = __tw.critters.systems.octopus.slots.filter((q) => q.on).sort((a, b) => Math.hypot(a.x - s.x - 40, a.z - s.z) - Math.hypot(b.x - s.x - 40, b.z - s.z))[0]; return o ? { x: o.x, y: o.y, z: o.z, mode: o.mode, ink: __tw.critters.stats.inks } : null; }, spot);
if (o0) {
  const j = await h.ev((o) => { const T = __tw, S = T.player.debug.spear, P = T.player.position; S.start.set(P.x, P.y + 0.3, P.z); S.dir.set(o.x - P.x, 0, o.z - P.z).normalize(); S.pos.set(o.x, o.y, o.z + 2).addScaledVector(S.dir, -1.2);
    T.player.spearKit.onHit(S, { species: T.life.fishNear(P.x, P.y, P.z, 80)[0]?.species ?? { id: 'x', name: 'x' }, x: o.x, y: o.y, z: o.z + 2, vx: 0, vy: 0, vz: 0, length: 0.3, weight: 0.5, radius: 0.2, pop: { yaw: [0], scale: [1], gone: [0], p: [0, 0, 0], v: [0, 0, 0], fl: [0, 0, 0] }, index: 0 }, T.clock.t); T.advance(0.2); return __tw.critters.stats.inks; }, o0);
  ok('a shot that goes by an octopus on its way to a fish also startles it', j === o0.ink + 1, `${o0.ink} -> ${j}`);
}
await h.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

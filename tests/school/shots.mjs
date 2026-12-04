// Screenshots for schools and rarity: node tests/school/shots.mjs  -> p4shots/school/*.png
import { open, ROOT } from '../zone/harness.mjs';
const OUT = ROOT + 'p4shots/school/';
const h = await open('index-school.html', 'play=1&hour=10');
const shot = async (n) => { await h.ev(() => { __tw.renderer.render(__tw.scene, __tw.camera); }); await h.page.screenshot({ path: OUT + n + '.png' }); console.log('shot', n); };
const X = 3000, Z = 1200;
// 1. under water, 24 m off a bait ball under attack
await h.ev(([X, Z]) => {
  const T = __tw; T.freeze = true; T.schools.force({ x: X, z: Z, age: 51, drift: 0 });
  __twTeleport(X - 22, Z - 4, 'dive', -6, Math.PI / 2 - 0.1, 0.12); T.advance(2.5);
  T.player.position.set(X - 22, -6, Z - 4); T.player.velocity.set(0, 0, 0); T.advance(0.1);
}, [X, Z]);
await shot('ball-under');
await h.ev(() => { const T = __tw; T.player.position.x += 10; T.player.velocity.set(0, 0, 0); T.advance(1.2); });
await shot('ball-under-close');
// 2. from the boat, stopped 45 m off, looking at the boil
await h.ev(([X, Z]) => {
  const T = __tw; T.schools.force({ x: X, z: Z, age: 49, drift: 0 });
  T.boat.position.set(X - 45, 0, Z - 10); T.boat.speed = 0; T.boat.heading = Math.atan2(45, 10); T.player.setMode('helm');
  for (let k = 0; k < 8; k++) { T.boat.position.set(X - 45, 0, Z - 10); T.boat.speed = 0; T.advance(0.25); }
  T.cam.reset(T.boat.heading, 0.1); T.cam.settle(); T.advance(0.05);
  return T.schools.status().live.find((b) => b.id === 'bb-test');
}, [X, Z]).then((b) => console.log('boil', b.boil));
await shot('ball-boat');
// 3. jack tornado at a wreck, daytime
const tor = await h.ev(() => {
  const T = __tw; T.schools.force(null);
  const J = T.schools.tornados.find((t) => t.pool === 'jack');
  __twTeleport(J.x - 16, J.z - 6, 'dive', -10, Math.atan2(16, 6), 0.05); T.advance(2);
  T.player.position.set(J.x - 16, -10, J.z - 6); T.player.velocity.set(0, 0, 0); T.advance(0.1);
  return T.schools.status().tornados;
});
console.log('tornados', JSON.stringify(tor));
await shot('jack-tornado');
// 4. sardine tornado on the atoll reef (the first site there with the right depth)
const st = await h.ev(() => {
  const T = __tw;
  for (const J of T.schools.tornados.filter((t) => t.id.startsWith('reef-atoll'))) {
    __twTeleport(J.x - 14, J.z - 4, 'dive', -5, Math.atan2(14, 4), 0.1); T.advance(1.5);
    if (J.ok) {
      const y = (J.yBot + J.yTop) / 2 + 1;
      __twTeleport(J.x - 8, J.z - 3, 'dive', y, Math.atan2(8, 3), 0.05); T.advance(1);
      T.player.position.set(J.x - 8, y, J.z - 3); T.player.velocity.set(0, 0, 0); T.advance(0.1);
      return { id: J.id, x: J.x, z: J.z, yBot: J.yBot, yTop: J.yTop, active: J.active };
    }
  }
  return null;
});
console.log('sardine tornado', JSON.stringify(st));
await shot('sardine-tornado');
// 5. the same reef at night: the column loosens and sinks
await h.ev(() => { const T = __tw; T.state.g.time = 23 / 24 * 1200; T.advance(2.5); T.player.velocity.set(0, 0, 0); });
await shot('night-atoll');
// 6. night on the home reef with the dive light: day fish asleep low on the reef, crabs and octopus out (reef-life)
const nr = await h.ev(() => {
  const T = __tw, R0 = T.world.reef; let R = { x: R0.x + 8, z: R0.z + 8 };
  for (let k = 0; k < 200; k++) { const a = k * 2.4, d = 4 + k * 0.4, x = R0.x + Math.sin(a) * d, z = R0.z + Math.cos(a) * d, g = T.world.groundAt(x - 8, z - 8); if (g < -4.5 && g > -8) { R = { x, z }; break; } }
  const y = T.world.groundAt(R.x - 8, R.z - 8) + 1.8;
  __twTeleport(R.x - 8, R.z - 8, 'dive', y, 0.8, 0.12); T.life.reset(T.player.position); T.advance(4);
  if (T.dive.light) { T.dive.light.owned = true; T.dive.light.on = true; }
  for (let k = 0; k < 6; k++) { T.player.position.set(R.x - 8, y, R.z - 8); T.player.velocity.set(0, 0, 0); T.advance(0.25); }
  T.cam.reset(0.8, 0.12); T.cam.settle(); T.advance(0.05);
  const P = T.player.position, near = T.life.fishNear(P.x, P.y, P.z, 25);
  return { env: T.life.env, n: near.length, ids: [...new Set(near.map((h) => h.species.id))].slice(0, 12) };
});
console.log('night reef', JSON.stringify(nr));
await shot('night-reef');
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();

// node tests/shark/shots.mjs [only] : staged screenshots of each shark moment -> p4shots/shark/*.png
import { open } from './lib.mjs';
const only = process.argv[2] || '';
const h = await open('play=1&hour=11&mute=1');
await h.ev(() => { __tw.freeze = true; __tw.sharks.debug.G.censusT = 1e9; });
const want = (n) => !only || only.split(',').includes(n);
const go = (spot, y = -3.5, mode = 'dive', yaw = 0.6, pitch = 0.1) => h.ev(([s, y, mode, yaw, pitch]) => {
  const T = __tw; T.sharks.debug.clear(); T.sharks.debug.G.censusT = 1e9; T.sharks.debug.G.said = {}; T.danger.health = 1; T.danger.grace = 0; T.state.g.bag = [];
  __twTeleport(s.x, s.z, mode, y, yaw, pitch); T.life.reset(T.player.position); T.player.breath = 1; T.advance(1.5); T.player.breath = 1;
  if (mode === 'dive') { T.player.position.y = y; T.cam.reset(yaw, pitch); T.cam.settle(); T.advance(0.3); }
}, [spot, y, mode, yaw, pitch]);
// put shark s at (ahead, right, up) metres in the camera's frame, heading `rel` radians from the view direction
const PLACE = `(s, ahead, right, up, rel) => { const T = __tw, c = T.camera, f = new c.position.constructor(); c.getWorldDirection(f); const yaw = Math.atan2(f.x, f.z);
  s.x = c.position.x + Math.sin(yaw) * ahead - Math.cos(yaw) * right * -1 * -1; s.z = c.position.z + Math.cos(yaw) * ahead + Math.sin(yaw) * right * -1; s.x = c.position.x + Math.sin(yaw) * ahead - Math.cos(yaw) * right; s.z = c.position.z + Math.cos(yaw) * ahead + Math.sin(yaw) * right;
  s.y = c.position.y + up; s.yaw = yaw + rel; s.deepX = s.x; s.deepZ = s.z; }`;
const cays = await h.findWater(4300, -300, 8);

if (want('circling')) {
  await go(cays);
  await h.ev((PL) => { const T = __tw, S = T.sharks, place = eval(PL);
    const a = S.debug.spawn('greyreef', 9, 0), b = S.debug.spawn('greyreef', 12, 2), c = S.debug.spawn('greyreef', 14, 4);
    S.debug.force(a, 'orbit', { esc: 0.45, rad: 8, interest: 1 }); S.debug.force(b, 'orbit', { esc: 0.2, rad: 11, interest: 1 }); S.debug.force(c, 'orbit', { esc: 0.1, rad: 13, interest: 1 });
    place(a, 13, 2.2, -0.9, -1.75); place(b, 17, -4, 0.2, 1.4); place(c, 22, 5, -1.5, -1.5);
    for (let i = 0; i < 20; i++) { T.player.breath = 1; T.advance(1 / 30, 1 / 30); }
  }, PLACE);
  await h.shot('1-circling');
}
if (want('warning')) {
  await go(cays);
  await h.ev((PL) => { const T = __tw, S = T.sharks, place = eval(PL);
    const a = S.debug.spawn('greyreef', 6, 0); S.debug.force(a, 'display', { esc: 1, rad: 5, interest: 1, arch: 0.9, pec: 0.9 }); place(a, 9.6, 1.3, -1.1, -1.9);
    T.sharks.debug.G.said = {}; T.player.say(`The reef shark is arching its back: it is about to charge. Look at it, or jab it with the spear.`, T.clock.t);
    for (let i = 0; i < 6; i++) { T.player.breath = 1; a.nerveT = 0; T.advance(1 / 30, 1 / 30); }
  }, PLACE);
  await h.shot('2-warning-display');
}
if (want('edge')) {
  await go(cays);
  await h.ev((PL) => { const T = __tw, S = T.sharks, place = eval(PL);
    const a = S.debug.spawn('greyreef', 6, 0); S.debug.force(a, 'display', { esc: 1, rad: 5, interest: 1, arch: 1, pec: 1 }); place(a, 3, 5.5, -1, 0.4);
    for (let i = 0; i < 12; i++) { T.player.breath = 1; T.advance(1 / 30, 1 / 30); }
  }, PLACE);
  console.log('edge', await h.ev(() => JSON.stringify(__tw.sharks.edge) + ' ' + document.getElementById('twSharkEdge').style.cssText));
  await h.page.waitForTimeout(400);
  await h.shot('3-edge-indicator');
}
if (want('steal')) {
  await go(cays);
  await h.ev(async (PL) => { const T = __tw, S = T.sharks, P = T.player, place = eval(PL);
    const sp = P.debug.spear, yaw = T.cam.yaw;
    const species = T.life.populations.find((p) => p.sp.id === 'snapper').sp;
    const fm = (await import('./sealife.js')).buildSpeciesMesh(species, 1); T.scene.add(fm);
    // a real throw makes the player's own fish mesh; do one into open water to create it, then stage the hit
    const f = { x: P.position.x + Math.sin(yaw) * 4.5, y: P.position.y + 0.1, z: P.position.z + Math.cos(yaw) * 4.5 };
    const a = S.debug.spawn('greyreef', 8, 0); S.debug.force(a, 'orbit', { esc: 0.5, rad: 7, interest: 1 }); place(a, 13.5, 2.6, -1.0, -2.2);
    window.__stage = () => { sp.dir.set(Math.sin(yaw), 0, Math.cos(yaw)); sp.pos.set(f.x, f.y, f.z).addScaledVector(sp.dir, -0.95);
      sp.hit = { species, length: 0.6, weight: 2.8, pop: null, index: -1, x: f.x, y: f.y, z: f.z, radius: 0.2 }; sp.fishMesh = fm; sp.fishScale = 1; if (fm) fm.visible = true; sp.state = 'stop'; sp.t = 0; sp.stuck = false; };
    window.__a = a; window.__fm = !!fm;
  }, PLACE);
  console.log('fish mesh found', await h.ev(() => window.__fm));
  await h.ev(() => { const T = __tw; window.__stage(); T.advance(1 / 30, 1 / 30); T.sharks.debug.force(window.__a, 'steal'); for (let i = 0; i < 7; i++) { T.player.debug.spear.t = 0; T.player.debug.spear.state = 'stop'; T.advance(1 / 30, 1 / 30); } });
  await h.shot('4-steal-lunge');
  await h.ev(() => { const T = __tw; for (let i = 0; i < 40 && T.sharks.counts.steals === 0; i++) { T.player.debug.spear.t = 0; T.advance(1 / 30, 1 / 30); } T.advance(0.3); });
  console.log('steals', await h.ev(() => __tw.sharks.counts.steals + ' ' + __tw.player.message));
  await h.shot('4-steal-taken');
}
if (want('bite')) {
  await go(cays);
  await h.ev((PL) => { const T = __tw, S = T.sharks, place = eval(PL);
    const a = S.debug.spawn('greyreef', 6, 0); a.bumps = 2; S.debug.force(a, 'charge', { esc: 1, interest: 1 }); place(a, 9.5, 2.5, -0.6, -2.4);
    for (let i = 0; i < 60 && S.counts.bites === 0; i++) { T.player.breath = 1; T.advance(1 / 30, 1 / 30); }
    T.advance(2 / 30, 1 / 30);
  }, PLACE);
  console.log('bite', await h.ev(() => JSON.stringify({ c: __tw.sharks.counts.bites, hp: __tw.player.health, msg: __tw.player.message, flash: document.getElementById('twHurt').style.opacity })));
  await h.shot('5-bite-flash');
  await h.ev(() => { __tw.advance(1.2); });
  await h.shot('5-after-bite-health');
}
if (want('bump')) {
  await go(cays);
  await h.ev((PL) => { const T = __tw, S = T.sharks, place = eval(PL);
    const a = S.debug.spawn('greyreef', 6, 0); a.bumps = 0; S.debug.force(a, 'charge', { esc: 1, interest: 1 }); place(a, 9.5, 2.5, -0.6, -2.4);
    for (let i = 0; i < 60 && S.counts.bumps === 0; i++) { T.player.breath = 1; T.advance(1 / 30, 1 / 30); }
    T.advance(2 / 30, 1 / 30);
  }, PLACE);
  await h.shot('5-bump');
}
if (want('blackout')) {
  await go(cays);
  await h.ev(() => { const T = __tw; for (const [id, name, L, W] of [['snapper', 'Red snapper', 0.6, 2.8], ['snapper', 'Red snapper', 0.5, 2.1], ['sardine', 'Sardine', 0.2, 0.1]]) T.log.add({ speciesId: id, name, length: L, weight: W, method: 'spear' });
    T.state.addLoot({ speciesId: 'loot-coin', name: 'Old coin', length: 0.03, weight: 0.01, loot: true });
    window.__before = { bag: T.state.g.bag.length, money: T.state.g.money, hold: T.state.g.hold.length };
    T.danger.hurt(0.6, { by: 'a tiger shark', text: 'A tiger shark took' }); T.danger.hurt(0.6, { by: 'a tiger shark', text: 'A tiger shark took' }); T.advance(0.45); });
  await h.shot('6-blackout-fading');
  await h.ev(() => { __tw.advance(2.2); });
  await h.page.waitForTimeout(900);
  await h.shot('6-blackout-screen');
  console.log('blackout', await h.ev(() => JSON.stringify({ before: window.__before, bag: __tw.state.g.bag.map((f) => f.name), money: __tw.state.g.money, mode: __tw.player.mode, hp: __tw.player.health, text: __tw.danger.lastText, phase: __tw.danger.phase })));
  await h.ev(() => { __tw.advance(4); });
  await h.page.waitForTimeout(300);
  await h.shot('6-awake-on-boat');
}
if (want('fin')) {
  await go(cays, undefined, 'swim', 0.6, 0.35);
  await h.ev((PL) => { const T = __tw, S = T.sharks, place = eval(PL);
    const a = S.debug.spawn('greyreef', 7, 0.6); S.debug.force(a, 'orbit', { esc: 0.6, rad: 6.5, interest: 1 });
    const p = T.player.position, yaw = T.cam.yaw; a.x = p.x + Math.sin(yaw + 0.35) * 7; a.z = p.z + Math.cos(yaw + 0.35) * 7; a.y = -0.5; a.yaw = yaw - 1.6; a.deepX = a.x; a.deepZ = a.z;
    for (let i = 0; i < 30; i++) T.advance(1 / 30, 1 / 30);
    window.__fin = [a.y, a.dist];
  }, PLACE);
  console.log('fin y, dist', await h.ev(() => window.__fin));
  await h.shot('7-fin-at-surface');
}
if (want('tiger')) {
  const w = await h.findWater(3250, -3240, 15, 60);
  await go(w, -9, 'dive', 1.6, 0.25);
  await h.ev((PL) => { const T = __tw, S = T.sharks, place = eval(PL);
    const a = S.debug.spawn('tiger', 10, 0); S.debug.force(a, 'orbit', { esc: 0.7, rad: 7, interest: 1 }); place(a, 14, 1.5, -1.2, -1.8);
    for (let i = 0; i < 10; i++) { T.player.breath = 1; T.advance(1 / 30, 1 / 30); }
  }, PLACE);
  await h.shot('8-tiger-at-the-wrecks');
}
if (want('hammer')) {
  const w = await h.findWater(600, 6900, 90, 0);
  await go(w, -9, 'dive', 0.3, 0.45);
  await h.ev(() => { const T = __tw, S = T.sharks; T.state.g.day = 1; S.debug.G.censusT = 0;
    for (let d = 1; d < 40 && !S.list.length; d++) { T.state.g.day = d; S.debug.G.censusT = 0; T.advance(0.1); }
    const G = S.debug.G, p = T.player.position, yaw = T.cam.yaw; G.school.x = p.x + Math.sin(yaw) * 24; G.school.z = p.z + Math.cos(yaw) * 24; G.school.y = -17;
    for (let i = 0; i < 900; i++) { T.player.breath = 1; T.player.position.y = -8; T.advance(1 / 30, 1 / 30); G.school.x = p.x + Math.sin(yaw) * 24; G.school.z = p.z + Math.cos(yaw) * 24; }
    window.__n = S.list.map((s) => [s.K.id, s.state, +s.dist.toFixed(0), +s.y.toFixed(0)]);
  });
  console.log('hammerheads', JSON.stringify(await h.ev(() => window.__n)));
  await h.shot('9-hammerhead-school');
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();

import { open } from './lib.mjs';
const OUT = '/home/user/tidalwright/p2shots/avatars/';
const which = process.argv[2] || 'all';
const { browser, page, logs } = await open('mode=walk&play=1&px=22&pz=-16&cam=3.14');
const snap = (name) => page.screenshot({ path: OUT + name + '.png' });
const adv = (s) => page.evaluate((s) => __tw.advance(s), s);
// settle the camera on the local player, then freeze everything but remote players
async function setup(px, pz, tool = 'spear', mode = 'walk', cam) {
  await page.evaluate(({ px, pz, tool, mode, cam }) => { __tw.fake.clear(); __tw.player.setMode(mode, { x: px, z: pz }); __tw.player.tool = tool; if (cam !== undefined) { /* camYaw is internal */ } }, { px, pz, tool, mode, cam });
  await adv(4);
}
// place the camera by hand after the last advance (view() would move it on the next step); hide the local player's model
const cam = (x, y, z, dist = 16, yaw = Math.PI, pitch = 0.75) => page.evaluate(({ x, y, z, dist, yaw, pitch }) => {
  const c = __tw.camera, p = __tw.player; p.model.visible = false; __tw.scene.traverse((o) => { if (o.name === 'spear') o.visible = false; });
  c.position.set(x + Math.sin(yaw + Math.PI) * Math.cos(pitch) * dist, y + Math.sin(pitch) * dist, z + Math.cos(yaw + Math.PI) * Math.cos(pitch) * dist);
  c.lookAt(x, y, z);
}, { x, y, z, dist, yaw, pitch });
const run = async (fn) => page.evaluate(`(async()=>{ const S = await import('/tests/avatars/scenes.js'); const {fake, world} = __tw; ${fn} })()`);

if (which === 'all' || which === 'walk') {
  await setup(22, -16);
  await run(`S.walkingGroup(fake, world, 22, -16)`);
  await adv(7.3); await snap('walking-group');
}
if (which === 'all' || which === 'swim') {
  await setup(-12, -44, 'spear', 'swim');
  await run(`S.swimmers(fake, world, -12, -44)`);
  await adv(7.3); await snap('swimming');
}

async function zoomIn(n = 8) { for (let i = 0; i < n; i++) await page.mouse.wheel(0, -100); await adv(1); }
// advance so that (fake.T mod period) === phase, then (optionally) a screenshot
const advPhase = (period, phase) => page.evaluate(({ period, phase }) => { const f = __tw.fake; let n = 0; phase = ((phase % period) + period) % period; while (Math.abs(((((f.T % period) - phase + period * 1.5) % period) + period) % period - period * 0.5) > 1 / 60 && n++ < 2000) __tw.advance(1 / 30); return f.T; }, { period, phase });
if (which === 'all' || which === 'spear') {
  await setup(-3.5, -57, 'spear', 'swim');
  await zoomIn(4);
  await run(`S.spearThrower(fake, 0.5, 1.21, -48, Math.PI, { id: 't', name: 'Ana', pal: 'moss' })`);
  await advPhase(4, 0.75 + 8); await cam(0.5, 1.5, -51, 14); await snap('spear-charge');
  await advPhase(4, 1.25); await cam(0.5, 1.5, -51, 14); await snap('spear-flight');   // true phase; render lags ~0.3 s
  await advPhase(4, 1.5); await cam(0.5, 1.5, -51, 14); await snap('spear-flight-late');
  await advPhase(4, 2.0); await cam(0.5, 1.5, -51, 14); await snap('spear-stuck-return');
}
if (which === 'all' || which === 'rod') {
  await setup(-3.5, -57, 'spear', 'swim');
  await zoomIn(4);
  await run(`S.angler(fake, 0.5, 1.21, -49, Math.PI, { id: 'r', name: 'Sam', pal: 'coral' })`);
  await advPhase(15, 1.9 + 0.3); await cam(0.5, 0.5, -52, 17); await snap('rod-charge');
  await advPhase(15, 2.9 + 0.3); await cam(0.5, 0.5, -54, 17); await snap('rod-flight');
  await advPhase(15, 5.0 + 0.3); await cam(0.5, 0.5, -54, 17); await snap('rod-wait');
  await advPhase(15, 7.4 + 0.3); await cam(0.5, 0.5, -54, 17); await snap('rod-bite');
  await advPhase(15, 8.4 + 0.3); await cam(0.5, 0.5, -54, 17); await snap('rod-fight-rest');
  await advPhase(15, 10.0 + 0.3); await cam(0.5, 0.5, -54, 17); await snap('rod-fight-run');
  await advPhase(15, 13.4 + 0.3); await cam(0.5, 0.5, -52, 17); await snap('rod-landed');
}
if (which === 'all' || which === 'tags') {
  await setup(22, -16);
  await run(`S.walkingGroup(fake, world, 22, -16);
    const { walkPath } = await import('/tests/avatars/fakenet.js');
    fake.add('far', { name: 'Offscreen', pal: 'islander', path: walkPath({ cx: 22, cz: 60, r: 3, speed: 2, y: (x, z) => world.groundAt(x, z) }) });`);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 100);   // zoom out to the maximum (2.2x)
  await adv(7.3);
  await snap('name-tags-max-zoom-out');
  console.log('tags:', JSON.stringify(await page.evaluate(() => ['a', 'b', 'c', 'far'].map((id) => [id, __tw.remote.debug.get(id).tagShown]))));
  // catch toast
  await page.evaluate(async () => { const { walkPath } = await import('/tests/avatars/fakenet.js'); __tw.fake.clear(); __tw.advance(1);
    const t0 = __tw.fake.T; __tw.fake.add('t', { name: 'Sam', pal: 'coral', path: walkPath({ cx: 22, cz: -16, r: 5, speed: 3, y: (x, z) => __tw.world.groundAt(x, z) }), ev: (T) => (T > t0 + 2 ? [{ id: 5, k: 'catch', name: 'tuna', kg: 41.3 }] : []) }); });
  await adv(3.8); await snap('catch-toast');
}
if (which === 'all' || which === 'fade') {
  await setup(22, -16); await zoomIn(5);
  await page.evaluate(async () => { const { walkPath } = await import('/tests/avatars/fakenet.js'); const f = __tw.fake; f.clear(); __tw.advance(1);
    f.add('j', { name: 'Newcomer', pal: 'moss', joinAt: f.T + 0.2, path: walkPath({ cx: 22, cz: -16, r: 3, speed: 2.5, y: (x, z) => __tw.world.groundAt(x, z) }) }); });
  // first sample arrives about 0.2 + 0.15 s after joinAt; the fade takes 0.4 s
  await page.evaluate(() => { let n = 0; while (!__tw.remote.debug.get('j') && n++ < 300) __tw.advance(1 / 30); __tw.advance(0.1); });
  await snap('fade-in-mid');
  console.log('alpha at shot', await page.evaluate(() => __tw.remote.debug.get('j').alpha));
}
console.log(logs.length ? logs.join('\n') : 'no console problems');
await browser.close();

import { launch, adv, ev, shot } from './lib.mjs';
const L = await launch();
for (const [name, q] of [['smoke-helm', ''], ['smoke-walk', 'mode=walk'], ['smoke-swim', 'mode=swim'], ['smoke-dive', 'mode=dive']]) {
  const p = await L.open(q);
  await adv(p, 2);
  console.log(name, await ev(p, () => { const c = __tw.cam, k = __tw.camera.position; return { mode: c.mode, yaw: c.yaw, pitch: c.pitch, dist: c.distance, cam: [k.x, k.y, k.z].map((v) => +v.toFixed(2)), st: c.debug.state }; }));
  await shot(p, name);
  await ev(p, () => __tw.cam.debug.forceCapture(true)); await adv(p, 0.2); await shot(p, name + '-captured');
  await p.close();
}
console.log('errors:', L.errors);
await L.browser.close();

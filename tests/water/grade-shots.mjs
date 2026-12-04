// Grade and cloud shots (post.js, horizon.js clouds): node --import ./tests/zone/on-index.mjs tests/water/grade-shots.mjs <label> [--before] [--only=a,b]
// --before: the old look (no post pass, no clouds) for comparison. Saves p4shots/grade/<shot>-<label>.png.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const BEFORE = args.includes('--before'), only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
mkdirSync(`${ROOT}p4shots/grade`, { recursive: true });
// [name, hour, weather, view]  view: helm | sun (helm facing the sun) | uw (swimmer underwater at the home reef)
const SHOTS = [['dawn', 5.9, 'calm', 'helm'], ['dawn-sun', 6.2, 'calm', 'sun'], ['noon', 12, 'calm', 'helm'], ['noon-sun', 12, 'calm', 'sun'],
  ['sunset', 18.9, 'calm', 'helm'], ['sunset-sun', 19.3, 'calm', 'sun'], ['dusk', 19.9, 'calm', 'helm'], ['night', 23, 'calm', 'helm'],
  ['sunup-dawn', 6.3, 'calm', 'sunup'], ['sunup-noon', 15, 'calm', 'sunup'], ['sunup-sunset', 19.2, 'calm', 'sunup'], ['night-dock', 22, 'calm', 'dock'], ['dusk-dock', 20.2, 'calm', 'dock'], ['fog', 12, 'fog', 'helm'], ['rain', 14, 'squall', 'helm'], ['storm', 16, 'storm', 'helm'],
  ['uw-noon', 12, 'calm', 'uw'], ['uw-dusk', 19.6, 'calm', 'uw'], ['uw-night', 23, 'calm', 'uw'], ['uw-storm', 16, 'storm', 'uw']];
const h = await open('index.html', 'play=1&hour=12', { width: 1280, height: 720 });
h.page.setDefaultTimeout(240000);
await h.ev((before) => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s);
  const tw = window.__tw; tw.freeze = true;
  if (before) { if (tw.sky.post) tw.sky.post.enabled = false; const c = tw.scene.getObjectByName('tw-clouds'); if (c) c.material.visible = false; } }, BEFORE);
for (const [name, hour, wx, view] of SHOTS) {
  if (only && !only.split(',').includes(name)) continue;
  await h.ev(async ([hour, wx, view]) => {
    const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world;
    tw.weather.force(wx, { instant: true });
    tw.state.g.time = hour / 24 * 1200;
    if (view === 'uw') {
      tw.cam.diveView = false; const x = W.reef.x, z = W.reef.z; window.__twTeleport(x, z, 'dive', -4, 0.8);
      const put = () => { P.position.set(x, -4, z); P.velocity.set(0, 0, 0); };
      for (let k = 0; k < 12; k++) { tw.advance(0.5); put(); }
      tw.state.g.time = hour / 24 * 1200; tw.cam.reset(0.8); tw.cam.settle(); tw.advance(0.3); put();
      return;
    }
    B.position.set(W.spawn?.x ?? 14, 0, W.spawn?.z ?? -88); B.heading = 2.3;
    if (view === 'dock') { const D = W.dock, Hh = W.hut; const x = D.x + 26, z = D.zend + 30; B.position.set(x, 0, z); B.heading = Math.atan2(Hh.x - x, Hh.z - z); }
    if (view === 'sun' || view === 'sunup') { tw.advance(0.5); const { SHARED } = await import('/shared.js'); B.heading = Math.atan2(SHARED.sunDir.value.x, SHARED.sunDir.value.z); }
    B.speed = 0; P.setMode('helm'); tw.advance(4); tw.cam.reset(B.heading); tw.cam.settle(); tw.state.g.time = hour / 24 * 1200; tw.advance(3);
    if (view === 'sunup') { const { SHARED } = await import('/shared.js'); const C = tw.camera, d = SHARED.sunDir.value; C.lookAt(C.position.x + d.x * 100, C.position.y + d.y * 100 - 12, C.position.z + d.z * 100); C.updateMatrixWorld(); }
  }, [hour, wx, view]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${ROOT}p4shots/grade/${name}-${label}.png` });
  console.log(name);
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();

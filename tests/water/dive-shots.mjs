// Dive view shots (agent Q). node tests/water/dive-shots.mjs <label> [--only=a,b]
// Top-down "dive view" from the helm (cam.diveView on, camera placed straight above the boat) at six places, noon and
// dusk, plus the swimmer's underwater view at three. Saves p4shots/water/dive-<place>-<time>-<label>.png.
import { open, ROOT } from '../zone/harness.mjs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const PLACES = [['home', 'reef', 0, 34], ['atoll', 1990, -1180, 34], ['cays', 4270, -215, 34], ['kelp', -4020, -1700, 34], ['open', 900, 900, 34], ['wreck', 3250, -3240, 34],
  ['uw-home', 'reef', 0, -4], ['uw-kelp', -4020, -1700, -7], ['uw-wreck', 3250, -3240, -12]];
const h = await open('index.html', 'play=1&hour=12', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
for (const [name, px, pz, y] of PLACES) for (const [tn, hour] of [['noon', 12], ['dusk', 19.6]]) {
  if (only && !only.split(',').some((o) => `${name}-${tn}`.startsWith(o))) continue;
  const info = await h.ev(async ([px, pz, y, hour]) => {
    const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world;
    const x = px === 'reef' ? W.reef.x : px, z = px === 'reef' ? W.reef.z : pz;
    tw.weather.force('calm', { instant: true }); tw.state.g.time = hour / 24 * 1200; tw.clock.t = 100;
    const settle = (fn) => { for (let k = 0, calm = 0; k < 60 && calm < 4; k++) { calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1; tw.advance(0.5); fn(); } };
    if (y > 0) {
      P.setMode('helm'); tw.cam.diveView = true;
      const put = () => { B.position.x = x; B.position.z = z; B.heading = 0.6; B.speed = 0; };
      put(); tw.advance(0.2); settle(put); tw.state.g.time = hour / 24 * 1200; tw.cam.reset(0.6); tw.cam.settle(); tw.advance(0.2);
      const C = tw.camera; C.position.set(x, y, z - 0.01); C.up.set(0, 1, 0); C.lookAt(x, 0, z); C.updateMatrixWorld();
    } else {
      tw.cam.diveView = false; window.__twTeleport(x, z, 'dive', y, 0.8);
      const put = () => { P.position.set(x, y, z); P.velocity.set(0, 0, 0); };
      tw.advance(0.2); settle(put); tw.state.g.time = hour / 24 * 1200; tw.cam.reset(0.8); tw.cam.settle(); tw.advance(0.2);
    }
    return { depth: -W.groundAt(x, z), dive: tw.cam.diveView };
  }, [px, pz, y, hour]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${ROOT}p4shots/water/dive-${name}-${tn}-${label}.png` });
  console.log(name, tn, JSON.stringify(info));
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();

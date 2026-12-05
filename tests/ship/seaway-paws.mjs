// Cat's-paws on the water and the boat in them: a frame sequence while a paw comes down on her, upwind sea in view.
//   node --import ./tests/zone/on-index.mjs tests/ship/seaway-paws.mjs <label> [--tier=0] [--wx=breezy] [--hour=12]
//        [--view=helm|above] [--dark=<k>] [--frames=6] [--every=2.5]
// Writes p4shots/seaway/<label>-t<tier>-<view>-h<hour>-<n>.png and the strip <label>-t<tier>-<view>-h<hour>.png (python3 + PIL).
// --view=helm (default) is the game's own helm camera turned to look upwind (the player looking round from the wheel);
// --view=above is a higher view from astern. Each frame prints the paw she is in (field, felt), her heel and speed.
// --dark sets how strongly the paws are drawn (0 = not at all, for a side by side; 1 = as in the game). The sequence is
// timed so that a paw reaches her: the script waits until one is coming her way and starts a little before it arrives.
// Hours: dawn 5.9, noon 12, sunset 18.5 (as tests/water/horizon.mjs).
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
import { execFileSync } from 'child_process';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const tier = +opt('tier', 0), wx = opt('wx', 'breezy'), dark = opt('dark', ''), frames = +opt('frames', 6), every = +opt('every', 2.5);
const hour = +opt('hour', 12), view = opt('view', 'helm');
const OUT = `${ROOT}p4shots/seaway/`; mkdirSync(OUT, { recursive: true });
const h = await open('index.html', `play=1&hour=${hour}&yard=${tier}&mute=1`, { width: 960, height: 540 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
const info = await h.page.evaluate(`(async () => {
  const tw = __tw, B = tw.boat, O = tw.ocean;
  tw.weather.force('${wx}', { instant: true }); if ('autoRogues' in tw.weather) tw.weather.autoRogues = false;
  tw.clock.t = 500; tw.state.g.time = ${hour} / 24 * 1200;
  const { islandNear } = await import('./atlas.js'); let spot = null;
  for (let r = 2500; r <= 7000 && !spot; r += 500) for (let a = 0; a < 6.28 && !spot; a += 0.4) {
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (islandNear(x, z).dist > 1600 && tw.world.groundAt(x, z) < -40) spot = [x, z];
  }
  B.position.set(spot[0], 0, spot[1]); B.heading = O.weather.windDir + Math.PI / 2; B.speed = 5; B.autoTrim = true; B.reef = 0; tw.player.setMode('helm');
  tw.cam.reset(B.heading); tw.cam.settle();
  window.__course = B.heading;
  const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  window.__look = () => { if ('${view}' === 'helm') tw.cam.orbit = wrap(O.weather.windDir + Math.PI - B.heading); };   // look upwind
  window.__sail = (sec) => { for (let i = 0, n = Math.round(sec * 30); i < n; i++) {
    window.__look(); tw.advance(1 / 30);
    const d = wrap(window.__course - B.heading);
    B.heading += (d > 0 ? 1 : -1) * Math.min(Math.abs(d), 0.01);
  } };
  window.__sail(15);
  // wait until a paw of +12% or more is on her within the sequence, ending about two thirds through it
  let waited = 0;
  for (; waited < 240; waited += 1) {
    const t = tw.clock.t + ${frames * every * 0.6}, fx = Math.sin(B.heading) * B.speed * ${frames * every * 0.6}, fz = Math.cos(B.heading) * B.speed * ${frames * every * 0.6};
    if (O.gustAt(B.position.x + fx, B.position.z + fz, t) > 0.12 && O.gustAt(B.position.x, B.position.z, tw.clock.t) === 0) break;
    window.__sail(1);
  }
  ${dark ? `O.gusts.uniforms.uGustDir.value.z = ${+dark}; O.gusts.update = ((u) => function (...a) { u.apply(this, a); this.uniforms.uGustDir.value.z = ${+dark}; })(O.gusts.update);` : ''}
  return { wave: O.weather.wave, wind: O.weather.windSpeed, strength: O.gusts.strength, speed: B.speed, at: spot, waited };
})()`);
console.log(`t${tier} ${view} h${hour} paws`, JSON.stringify(info));
const files = [], tag = `${label}-t${tier}-${view}-h${hour}`;
for (let n = 0; n < frames; n++) {
  const f = await h.page.evaluate(`(() => {
    const tw = __tw, B = tw.boat, C = tw.camera, p = B.position, O = tw.ocean;
    if (${n} > 0) window.__sail(${every});
    tw.state.g.time = ${hour} / 24 * 1200; window.__look(); tw.advance(1 / 30);   // the light of the hour asked for
    if ('${view}' === 'above') {
      const w = O.weather.windDir, ux = -Math.sin(w), uz = -Math.cos(w);          // toward the wind
      const L = (${tier} ? [9.4, 13, 17][${tier} - 1] : 7);
      C.position.set(p.x - ux * (18 + 2 * L), 14 + 1.6 * L, p.z - uz * (18 + 2 * L)); C.fov = 55; C.updateProjectionMatrix();
      C.lookAt(p.x + ux * 70, 0, p.z + uz * 70);
      B.viewFade(C.position, null, false, 0.016);
    }
    return { t: +tw.clock.t.toFixed(1), field: +O.gustAt(p.x, p.z, tw.clock.t).toFixed(3), felt: +B.gust.toFixed(3), heelDeg: +(B.heel * 180 / Math.PI).toFixed(1), speed: +B.speed.toFixed(2), aws: +B.aws.toFixed(2), camY: +C.position.y.toFixed(1) };
  })()`);
  console.log(`  frame ${n}`, JSON.stringify(f));
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const file = `${OUT}${tag}-${n}.png`;
  await h.page.screenshot({ path: file, timeout: 300000 }); files.push(file);
}
try {
  execFileSync('python3', ['-c', `
import sys
from PIL import Image
fs = sys.argv[2:]; ims = [Image.open(f).convert('RGB').resize((640, 360)) for f in fs]
out = Image.new('RGB', (640 * 3, 360 * ((len(ims) + 2) // 3)))
for i, im in enumerate(ims): out.paste(im, (640 * (i % 3), 360 * (i // 3)))
out.save(sys.argv[1])`, `${OUT}${tag}.png`, ...files]);
} catch (e) { console.log('no strip:', e.message.split('\n')[0]); }
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
await h.close();

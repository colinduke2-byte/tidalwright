// Relative cost of the water shader, old against new (agent Q).
//   node tests/water/gpu.mjs --old=<path to an older ocean.js> [--n=6] [--w=1280] [--h=720]
// Software GL, so only the ratio means anything. One page builds a fresh ocean from each file (depth maps baked from the
// real world, same weather, same camera), draws each alone and alternates them, taking the best time of each, so the
// machine's load cancels out. Cases: fair noon, storm with rain, night.
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const args = process.argv.slice(2), arg = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OLD = arg('old', ''), N = Number(arg('n', 6)), W = Number(arg('w', 1280)), H = Number(arg('h', 720));
if (!OLD) { console.log('give --old=<file>'); process.exit(1); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = []; page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(e.message));
await page.route('http://tw.test/**', (route) => {
  const u = new URL(route.request().url()); let f = join(ROOT, decodeURIComponent(u.pathname));
  if (u.pathname === '/ocean-old.js') f = OLD;
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
await page.goto('http://tw.test/index-water.html?play=1&hour=12');
await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
const rows = await page.evaluate(async ([N]) => {
  const tw = window.__tw, B = tw.boat; tw.freeze = true; tw.noRender = true;
  const THREE = await import('three');
  const mods = { old: await import('/ocean-old.js'), new: await import('/ocean.js') };
  const R = tw.renderer, gl = R.getContext(), px = new Uint8Array(4), out = [];
  const place = (x, z, hour) => {
    tw.state.g.time = hour / 24 * 1200; tw.player.setMode('helm'); B.position.set(x, 0, z); B.heading = 1; B.speed = 0;
    for (let k = 0; k < 6; k++) { tw.advance(0.5); B.position.set(x, 0, z); B.speed = 0; }
    tw.cam.reset(1); tw.cam.settle(); tw.advance(0.2);
  };
  const cases = [['fair noon, open sea', 900, 900, 12, null], ['fair noon, home shallows', 150, -150, 12, null],
    ['storm with rain', 900, 900, 12, { windSpeed: 16, wave: 3.1, chop: 2.4, rain: 0.8, cap: -0.05, murk: 0.5 }], ['night', 900, 900, 23, null],
    ['dive view, home shallows', 150, -150, 12, null, 1], ['dive view, open sea', 900, 900, 12, null, 1]];
  for (const [name, x, z, hour, wx, dive] of cases) {
    place(x, z, hour);
    tw.ocean.uniforms.uDive.value = dive ? 1 : 0;   // (the shared dive-view mix)
    if (dive) { const C = tw.camera; C.position.set(x, 34, z - 0.01); C.lookAt(x, 0, z); C.updateMatrixWorld(); }
    const sc = {};
    for (const k of ['old', 'new']) {
      const scene = new THREE.Scene(), o = mods[k].createOcean(scene, tw.world), src = tw.ocean.uniforms;
      for (const u of ['uShallow', 'uMid', 'uDeep']) o.uniforms[u].value.copy(src[u].value);
      if (wx) o.setWeather(wx);
      for (let i = 0; i < 40; i++) o.update(tw.clock.t, B.position);   // bake both depth maps
      sc[k] = scene;
    }
    const best = { old: 1e9, new: 1e9 };
    const draw = (k) => { const t0 = performance.now(); R.render(sc[k], tw.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t0; };
    draw('old'); draw('new');
    for (let i = 0; i < N; i++) for (const k of ['old', 'new']) best[k] = Math.min(best[k], draw(k));
    out.push([name, best.old, best.new]);
  }
  return out;
}, [N]);
for (const [name, a, b] of rows) console.log(`${name.padEnd(26)} old ${a.toFixed(0).padStart(5)} ms   new ${b.toFixed(0).padStart(5)} ms   x${(b / a).toFixed(2)}`);
console.log(errors.length ? errors.join('\n') : 'no console errors');
await browser.close();

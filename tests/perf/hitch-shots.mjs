// Fixed screenshots for a before/after check of a performance change: the page loads with the loading card (prewarm=1) and
// a seeded random stream, the simulation is frozen from its first frame and then stepped only in fixed 1/30 s steps, so two
// runs of the same code give the same pictures. Writes tests/perf/out/shot-<label>-<n>.png.
//   node --import ./tests/zone/on-index.mjs tests/perf/hitch-shots.mjs <label> [--size=960x540]
// Compare two labels with any image diff (python3 PIL: ImageChops.difference).
import { createRequire } from 'module';
import { readFileSync, existsSync, mkdirSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const args = process.argv.slice(2), arg = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d;
const label = args.find((a) => !a.startsWith('--')) || 'now';
const [VW, VH] = arg('size', '960x540').split('x').map(Number);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
mkdirSync(join(ROOT, 'tests/perf/out'), { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
page.setDefaultTimeout(3000000);
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.route('http://tw.test/**', (route) => {
  const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
await page.addInitScript(() => {
  let s = 12345; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { if (cb.name === 'frame' && window.__tw) window.__tw.freeze = true; return cb(t); });   // frozen from the first game frame
});
await page.goto(`http://tw.test/index.html?mute=1&prewarm=1&seed=7`);
await page.waitForFunction(() => window.__tw && window.__tw.player && window.__prewarm, null, { timeout: 3000000 });
await page.evaluate(() => { window.__tw.menu.skipTitle(); window.__tw.clock.t = 100; });
const shots = [
  ['harbour-noon', () => { const tw = window.__tw; tw.state.g.time = 12 / 24 * 1200; tw.player.setMode('helm'); tw.cam.reset(tw.boat.heading + 2.6, 0.25); tw.cam.settle(); tw.advance(20); }],
  ['reef-dive', () => { const tw = window.__tw, x = tw.world.reef.x, z = tw.world.reef.z; tw.boat.position.set(x - 4, 0, z); tw.boat.speed = 0; tw.player.setMode('dive', { x, z, y: -5, facing: 0.8 }); tw.cam.reset(0.8, 0.15); tw.cam.settle(); tw.advance(8); }],
  ['home-night', () => { const tw = window.__tw; tw.state.g.time = 22 / 24 * 1200; tw.boat.position.set(-2, 0, -96); tw.player.setMode('helm'); tw.cam.reset(tw.boat.heading + 2.6, 0.25); tw.cam.settle(); tw.advance(10); }],
  ['gullhaven-day', () => { const tw = window.__tw, L = tw.town.layout || tw.town.computeLayout(), q = L.spots.quayRoot; tw.state.g.time = 15 / 24 * 1200;
    tw.boat.position.set(q.x + 40, 0, q.z + 40); tw.player.setMode('walk', { x: q.x, z: q.z, facing: Math.atan2(L.ax, L.az) + 2.4 }); tw.cam.reset(Math.atan2(L.ax, L.az) + 2.4); tw.cam.settle(); tw.advance(90); }],
];
let n = 0;
for (const [name, fn] of shots) {
  await page.evaluate(fn);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const f = join(ROOT, `tests/perf/out/shot-${label}-${++n}-${name}.png`);
  for (let k = 0; ; k++) {   // on this busy machine the compositor sometimes has no frame ready: wait and try again
    try { await page.screenshot({ path: f, timeout: 120000 }); break; } catch (e) { if (k >= 5) throw e; console.log('  screenshot retry: ' + e.message.split('\n')[0]); await page.waitForTimeout(5000); }
  }
  const info = await page.evaluate(() => { const i = window.__tw.renderer.info; return { calls: i.render.calls, tris: i.render.triangles, programs: i.programs.length }; });
  console.log(f, JSON.stringify(info));
}
console.log(errors.length ? errors.slice(0, 5).join('\n') : 'no page errors');
await browser.close();

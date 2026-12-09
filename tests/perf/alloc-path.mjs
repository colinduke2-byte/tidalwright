// Who allocates in the frame loop: a sampling heap profile (Chromium DevTools protocol) over a few seconds of real frames in
// each place of the first session (sailing out, Palm Ring, a dive, Gullhaven town, night), objects collected by the
// garbage collector included, so short-lived per-frame garbage shows. Prints the functions that allocate most per frame.
//   node --import ./tests/zone/on-index.mjs tests/perf/alloc-path.mjs [--secs=8] [--top=40]
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const args = process.argv.slice(2), arg = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d;
const SECS = +arg('secs', 8), TOP = +arg('top', 40);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 }, deviceScaleFactor: 1 });
page.setDefaultTimeout(900000);
await page.route('http://tw.test/**', (route) => {
  const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname));
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
await page.addInitScript(() => { let s = 12345; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const raf = window.requestAnimationFrame.bind(window); window.__frames = 0;
  window.requestAnimationFrame = (cb) => raf((t) => { if (cb.name === 'frame') { window.__frames++; if (window.__drive) window.__drive(); } return cb(t); }); });
await page.goto('http://tw.test/index.html?play=1&mute=1&hour=11');
await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 900000 });
const cdp = await page.context().newCDPSession(page);
await cdp.send('HeapProfiler.enable');
const total = new Map();
async function sample(name, setup) {
  await page.evaluate(setup);
  await page.waitForTimeout(3000);   // let first-sight builds pass; we want the steady state
  const f0 = await page.evaluate(() => window.__frames);
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  await page.waitForTimeout(SECS * 1000);
  const { profile } = await cdp.send('HeapProfiler.stopSampling');
  const frames = (await page.evaluate(() => window.__frames)) - f0;
  const per = new Map();
  const walk = (n) => { const cf = n.callFrame, key = `${cf.functionName || '(anon)'} ${(cf.url || '').split('/').pop()}:${cf.lineNumber + 1}`; if (n.selfSize) per.set(key, (per.get(key) || 0) + n.selfSize); for (const c of n.children) walk(c); };
  walk(profile.head);
  const rows = [...per.entries()].sort((a, b) => b[1] - a[1]);
  const all = rows.reduce((a, r) => a + r[1], 0);
  console.log(`\n${name}: ${frames} frames, ${(all / Math.max(1, frames) / 1024).toFixed(1)} KB allocated per frame`);
  for (const [k, v] of rows.slice(0, 15)) console.log(`  ${(v / Math.max(1, frames) / 1024).toFixed(2).padStart(7)} KB/frame  ${k}`);
  for (const [k, v] of rows) total.set(k, (total.get(k) || 0) + v / Math.max(1, frames));
}
await sample('sailing out', () => { const tw = window.__tw, b = tw.boat; tw.player.setMode('helm'); b.anchorState = 'up'; let x = 0, z = -60; window.__drive = () => { x += 1.2; z -= 0.8; b.position.x = x; b.position.z = z; b.heading = Math.atan2(1.2, -0.8); b.speed = 6; }; });
await sample('Palm Ring', () => { const tw = window.__tw, b = tw.boat; window.__drive = null; b.position.set(1500, 0, -1000); b.speed = 5; });
await sample('dive', () => { const tw = window.__tw, x = tw.world.reef.x, z = tw.world.reef.z; tw.boat.position.set(x - 4, 0, z); tw.boat.speed = 0; tw.player.setMode('dive', { x, z, y: -5, facing: 0.8 }); tw.cam.reset(0.8); tw.cam.settle(); });
await sample('town', () => { const tw = window.__tw, L = tw.town.layout || tw.town.computeLayout(), q = L.spots.quayRoot; tw.boat.position.set(q.x + 40, 0, q.z + 40); tw.player.setMode('walk', { x: q.x, z: q.z, facing: Math.atan2(L.ax, L.az) + 2.4 }); tw.cam.reset(Math.atan2(L.ax, L.az) + 2.4); tw.cam.settle(); });
await sample('night town', () => { window.__tw.state.g.time = 22 / 24 * 1200; });
console.log('\nsum over the five places (KB per frame):');
for (const [k, v] of [...total.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOP)) console.log(`  ${(v / 1024).toFixed(2).padStart(7)}  ${k}`);
await browser.close();

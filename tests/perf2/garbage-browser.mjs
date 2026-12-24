// What the frame loop throws away in a real Chromium: bytes allocated per frame once a place has settled and its code is optimised, by function
// (V8's sampling heap profiler over the DevTools protocol, collected objects included). The page's own frame loop runs with a fixed clock and a fixed
// random stream, Ultra setting; the WebGL calls that only cost drawing time (software drawing here) are left out, so thousands of frames can run.
//   node --import ./tests/zone/on-index.mjs tests/perf2/garbage-browser.mjs [--places=helm,town,reef,storm,sail] [--frames=1500] [--warm=2500] [--hz=120] [--top=30] [--who=name,name: the callers of those functions] [--root=<another tree, for a comparison>]
import { createRequire } from 'module';
import { readFileSync, existsSync, writeFileSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const a = process.argv.slice(2), str = (k, d) => (a.find((q) => q.startsWith(`--${k}=`)) || '').slice(k.length + 3) || d, N = +str('frames', 1500), WARM = +str('warm', 2500), TOP = +str('top', 30), HZ = +str('hz', 120);
const ROOT = str('root', new URL('../../', import.meta.url).pathname), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--expose-gc'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 }, deviceScaleFactor: 1 }), errors = [];
page.setDefaultTimeout(900000); page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.route('http://tw.test/**', (route) => { const f = join(ROOT, decodeURIComponent(new URL(route.request().url()).pathname)); if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' }); route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) }); });
await page.addInitScript(() => {
  localStorage.setItem('tidewright.graphics.v1', JSON.stringify({ preset: 'ultra', scale: 1, shadows: true, shadowSize: 4096, reflections: true, farShadows: true, antialias: true, fps: true, open: false, res: null, limit: false, cap: 60 }));
  let s = 12345; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const G = WebGL2RenderingContext.prototype; for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'clear', 'blitFramebuffer', 'generateMipmap']) G[k] = () => {};
  const raf = window.requestAnimationFrame.bind(window), q = []; let on = false, wall = 0;   // the page's frame() is called here, by hand, once driving starts
  window.requestAnimationFrame = (cb) => (cb.name === 'frame' ? (on ? q.push(cb) : raf((t) => { wall = t; if (on) q.push(cb); else cb(t); })) : raf(cb));
  window.__run = async (n, ms) => { on = true; while (!q.length) await new Promise((r) => setTimeout(r, 1)); for (let i = 0; i < n; i++) { window.__drive?.(); wall += ms; for (const f of q.splice(0)) f(wall); if ((i & 7) === 7) await new Promise((r) => setTimeout(r, 0)); } };
});
await page.goto('http://tw.test/index.html?play=1&mute=1&hour=11'); await page.waitForFunction(() => window.__tw && window.__tw.player);
const cdp = await page.context().newCDPSession(page); await cdp.send('HeapProfiler.enable');
const PLACES = {
  helm: () => { const tw = window.__tw, B = tw.boat; window.__drive = null; B.position.set(60, 0, -60); B.heading = 0.24; B.speed = 0; if (tw.player.mode !== 'helm') tw.player.setMode('helm'); },
  sail: () => { const tw = window.__tw, B = tw.boat; B.position.set(-300, 0, 900); B.heading = 0.67; if (tw.player.mode !== 'helm') tw.player.setMode('helm'); let k = 0; window.__drive = () => { k++; B.position.x = -300 + k * 0.04; B.position.z = 900 + k * 0.05; B.speed = 6; }; },
  storm: () => { const tw = window.__tw, B = tw.boat; tw.weather.force('storm', { instant: true }); B.position.set(-300, 0, 2400); B.heading = 0.67; B.speed = 3; if (tw.player.mode !== 'helm') tw.player.setMode('helm'); window.__drive = null; },
  town: () => { const tw = window.__tw, L = tw.town.layout || tw.town.computeLayout(), q = L.spots.quayRoot; window.__drive = null; tw.boat.position.set(q.x + 40, 0, q.z + 40); tw.boat.speed = 0; tw.player.setMode('walk', { x: q.x, z: q.z, facing: 0.5 }); },
  reef: () => { const tw = window.__tw, { x, z } = tw.world.reef; window.__drive = null; tw.boat.position.set(x - 4, 0, z); tw.boat.speed = 0; tw.player.setMode('dive', { x, z, y: -5, facing: 0.8 }); },
};
console.log(await browser.version(), ROOT); const out = {};
for (const name of str('places', 'helm,town').split(',')) {
  await page.evaluate(PLACES[name]); await page.evaluate(() => { const tw = window.__tw; tw.cam.reset(0.6); tw.cam.settle(); });
  await page.evaluate(([n, ms]) => window.__run(n, ms), [WARM, 1000 / HZ]);
  await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  await page.evaluate(([n, ms]) => window.__run(n, ms), [N, 1000 / HZ]);
  const { profile } = await cdp.send('HeapProfiler.stopSampling'), F = new Map(), Q = new Map(), who = str('who', '').split(',').filter(Boolean); let tot = 0;
  (function walk(n, up, path) { const c = n.callFrame, f = c.url.split('/').pop().replace(/\?.*/, ''), id = `${c.functionName || '(anon)'}@${f}:${c.lineNumber + 1}`, own = c.url ? id : up ? `${c.functionName} < ${up}` : id; if (n.selfSize) { tot += n.selfSize; F.set(own, (F.get(own) || 0) + n.selfSize); if (who.includes(c.functionName)) { const k = c.functionName + ' < ' + path.slice(-8).reverse().join(' < '); Q.set(k, (Q.get(k) || 0) + n.selfSize); } } for (const q of n.children) walk(q, c.url ? id : up, [...path, id]); })(profile.head, '', []);
  const kb = (v) => (v / N / 1024).toFixed(2).padStart(8); out[name] = { tot: tot / N, F: Object.fromEntries([...F].map(([k, v]) => [k, v / N])) };
  console.log(`\n${name}: ${kb(tot).trim()} kB a frame, ${(tot / N * HZ / 1048576).toFixed(1)} MB a second at ${HZ} frames`); for (const [k, v] of [...F].sort((x, y) => y[1] - x[1]).slice(0, TOP)) console.log(kb(v), k);
  if (Q.size) { console.log('called by'); for (const [k, v] of [...Q].sort((x, y) => y[1] - x[1]).slice(0, TOP)) console.log(kb(v), k); }
}
if (str('json', '')) writeFileSync(str('json', ''), JSON.stringify(out));
console.log(errors.length ? errors.slice(0, 5).join('\n') : 'no console errors'); await browser.close();

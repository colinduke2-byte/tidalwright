// Dive test harness (agent I): serves the repo from disk through Playwright routing (no web server needed).
// import { open } from './harness.mjs'; const h = await open('index-dive.html', 'play=1');
import { createRequire } from 'module';
import { readFileSync, existsSync, mkdirSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
export const ROOT = new URL('../../', import.meta.url).pathname;
export const OUT = join(ROOT, 'p3shots/dive/');
mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };

/** The game captures the mouse on the first click. Headless Chrome's own capture floods itself with mouse moves (each one it answers makes the next), and
 *  while a slow frame is being drawn they pile up: 20 to 100 MB a second in the page and in the browser, until the kernel kills one of them, on a bare page
 *  with nothing but a canvas as well. This stand-in keeps the same promises, events and pointerLockElement. realLock: use Chrome's own. */
const standInLock = () => {
  let on = null; const tell = (e) => { on = e; setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 0); };
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => on });
  Element.prototype.requestPointerLock = function () { return new Promise((r) => setTimeout(() => { tell(this); r(); }, 0)); };
  Document.prototype.exitPointerLock = () => { if (on) tell(null); };
};

export async function open(pageName = 'index-dive.html', query = 'play=1', { width = 1280, height = 720, override = {}, init = null, realLock = false } = {}) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GL Driver|GPU stall|WebGL|AudioContext/.test(m.text()))) errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.route('http://tw.test/**', (route) => {
    const u = new URL(route.request().url()), f = join(ROOT, decodeURIComponent(u.pathname));
    const ov = override[u.pathname.slice(1)]; if (ov != null) return route.fulfill({ status: 200, contentType: 'text/javascript', body: ov });
    if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
  });
  if (!realLock) await page.addInitScript(standInLock);
  if (init) await page.addInitScript(init);   // init: a script run before the page's own (for example a seeded Math.random)
  await page.goto(`http://tw.test/${pageName}?${query}`);
  await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
  await page.evaluate(() => { __tw.freeze = true; __tw.advance(0.3); });
  const h = {
    browser, page, errors,
    ev: (fn, arg) => page.evaluate(fn, arg),
    adv: (s) => page.evaluate((s) => __tw.advance(s), s),
    /** Put the diver at (x, y, z) looking along yaw with the camera tilted by pitch (+ looks down), settle, step `secs`. */
    go: (x, y, z, yaw = 0, pitch = 0.2, secs = 2, mode = 'dive') => page.evaluate(([x, y, z, yaw, pitch, secs, mode]) => {
      __twTeleport(x, z, mode, y, yaw, pitch); __tw.life.reset?.(__tw.player.position); __tw.advance(secs);
      if (mode === 'dive' && __tw.player.mode === 'dive') { __tw.player.position.y = Math.max(y, __tw.world.groundAt(x, z) + 0.6); __tw.player.velocity.set(0, 0, 0); __tw.cam.reset(yaw, pitch); __tw.cam.settle(); __tw.advance(0.4); }
      const p = __tw.player.position, c = __tw.camera.position;
      return { mode: __tw.player.mode, p: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], cam: [+c.x.toFixed(1), +c.y.toFixed(1), +c.z.toFixed(1)], g: +__tw.world.groundAt(p.x, p.z).toFixed(1), under: __tw.dive.under, d: __tw.cam.debug.dive };
    }, [x, y, z, yaw, pitch, secs, mode]),
    async shot(name) {
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.screenshot({ path: OUT + name + '.png' });
      return page.evaluate(() => { const i = __tw.renderer.info; return { calls: i.render.calls, tris: i.render.triangles, dive: { ...__tw.dive.stats } }; });
    },
    async close() { console.log(errors.length ? 'CONSOLE:\n' + errors.slice(0, 20).join('\n') : 'no console errors'); await browser.close(); },
  };
  return h;
}

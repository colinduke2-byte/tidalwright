// Agent N (critters and guides) test helpers: serve the repo from disk through Playwright routing, open index-critter.html.
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const require = createRequire('/opt/node-tools/node_modules/x.js');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire(import.meta.url)('playwright')); }
export const ROOT = new URL('../../', import.meta.url).pathname;
export const OUT = join(ROOT, 'p4shots/critter/');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
export async function open(query = 'play=1', { page: pageName = 'index-critter.html', width = 1280, height = 720 } = {}) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('error: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack || '')));
  await page.route('http://tw.test/**', (route) => {
    const u = new URL(route.request().url()), f = join(ROOT, decodeURIComponent(u.pathname));
    if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
  });
  await page.goto(`http://tw.test/${pageName}?${query}`);
  for (let i = 0; i < 240; i++) {
    if (errors.some((e) => e.startsWith('pageerror'))) throw new Error(errors.join('\n'));
    if (await page.evaluate(() => !!(window.__tw && window.__tw.player))) break;
    await page.waitForTimeout(500);
  }
  await page.evaluate(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
  return {
    browser, page, errors,
    ev: (fn, arg) => page.evaluate(fn, arg),
    async shot(name) { await page.evaluate(() => { window.__tw.noRender = false; }); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.screenshot({ path: OUT + name + '.png' }); await page.evaluate(() => { window.__tw.noRender = true; }); },
    /** A close-up: the diver at `diver`, the camera at `from` looking at `at` (the game camera is put back on the next step). */
    async close_up(name, at, from, diver = from) {
      await page.evaluate(({ at, from, diver }) => {
        const tw = window.__tw, cam = tw.camera;
        tw.player.position.set(diver.x, diver.y, diver.z);
        cam.position.set(from.x, from.y, from.z); cam.lookAt(at.x, at.y, at.z); cam.updateMatrixWorld();
        for (let i = 0; i < 3; i++) { tw.critters.update(1 / 30, tw.clock.t += 1 / 30, tw.player.position, tw.player.mode); if (tw.guides) tw.guides.update(1 / 30, tw.clock.t, tw.player.position, tw.player.mode); }
        cam.position.set(from.x, from.y, from.z); cam.lookAt(at.x, at.y, at.z); cam.updateMatrixWorld();
      }, { at, from, diver });
      await this.shot(name);
    },
    async close() { await browser.close(); },
  };
}

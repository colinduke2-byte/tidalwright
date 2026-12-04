// Reef3 test harness (agent J): serves the repo from disk through Playwright routing, opens a page, collects errors.
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
export const ROOT = new URL('../../', import.meta.url).pathname;
export const OUT = join(ROOT, 'p3shots/reef3/');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
export async function open(pageName = 'index-reef3.html', query = 'play=1', { width = 1280, height = 720, override = {} } = {}) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('error: ' + m.text()); if (m.type() === 'warning' && !/GL Driver|GPU stall|WebGL|swiftshader/i.test(m.text())) errors.push('warning: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.route('http://tw.test/**', (route) => {
    const u = new URL(route.request().url()), f = override[u.pathname] ?? join(ROOT, decodeURIComponent(u.pathname));
    if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
  });
  await page.goto(`http://tw.test/${pageName}?${query}`);
  try { await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 240000 }); }
  catch (e) { console.log('page did not start:', errors.join('\n'), await page.evaluate(() => document.getElementById('err')?.textContent)); await browser.close(); throw e; }
  await page.evaluate(() => { __tw.freeze = true; });
  return {
    browser, page, errors,
    ev: (fn, arg) => page.evaluate(fn, arg),
    adv: (s) => page.evaluate((s) => __tw.advance(s), s),
    async shot(name) { await page.evaluate(() => { __tw.renderer.render(__tw.scene, __tw.camera); }); await page.screenshot({ path: OUT + name + '.png' }); },
    // renderer.info for one render of the current view, plus a per-name breakdown of visible instanced/mesh triangles
    async info() {
      return page.evaluate(() => {
        const r = __tw.renderer; r.info.autoReset = false; r.info.reset(); r.render(__tw.scene, __tw.camera);
        const out = { tris: r.info.render.triangles, calls: r.info.render.calls }; r.info.autoReset = true;
        return out;
      });
    },
    // render with a filter: hide objects whose name matches re, and report the triangle drop
    async without(reSrc) {
      return page.evaluate((reSrc) => {
        const re = new RegExp(reSrc), r = __tw.renderer, hid = [];
        __tw.scene.traverse((o) => { if (o.visible && re.test(o.name || '')) { hid.push(o); } });
        const run = () => { r.info.autoReset = false; r.info.reset(); r.render(__tw.scene, __tw.camera); const v = { tris: r.info.render.triangles, calls: r.info.render.calls }; r.info.autoReset = true; return v; };
        const a = run(); for (const o of hid) o.visible = false; const b = run(); for (const o of hid) o.visible = true;
        return { all: a, without: b, delta: a.tris - b.tris, dCalls: a.calls - b.calls, n: hid.length };
      }, reSrc);
    },
    async close() { await browser.close(); },
  };
}

// Tackle test harness: serves the repo from disk through Playwright routing (no web server), opens a page, collects
// console errors with stacks. Screenshots go to p4shots/tackle/. Usage: const h = await open('index-tackle.html', 'play=1').
import { createRequire } from 'module';
import { readFileSync, existsSync, mkdirSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
export const ROOT = new URL('../../', import.meta.url).pathname;
export const OUT = join(ROOT, 'p4shots/tackle/');
mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
export async function open(pageName = 'index-tackle.html', query = 'play=1', { width = 1280, height = 720, init = null } = {}) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('error: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message)));
  await page.route('http://tw.test/**', (route) => {
    const u = new URL(route.request().url()), f = join(ROOT, decodeURIComponent(u.pathname));
    if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
  });
  if (init) await page.addInitScript(init);
  await page.goto(`http://tw.test/${pageName}?${query}`);
  await page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.fishing, null, { timeout: 180000 });
  return {
    browser, page, errors,
    ev: (fn, arg) => page.evaluate(fn, arg),
    async shot(name) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.screenshot({ path: OUT + name + '.png' }); },
    async close() { await browser.close(); },
  };
}

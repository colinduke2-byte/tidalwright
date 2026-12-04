// Zone test harness: serves the repo straight from disk through Playwright routing (no web server needed),
// opens a page, collects console errors. Usage: import { open } from './harness.mjs'.
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
export const ROOT = new URL('../../', import.meta.url).pathname;
export const OUT = join(ROOT, 'p3shots/zone/');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };

export async function open(pageName = 'index-zone.html', query = 'play=1', { width = 1280, height = 720 } = {}) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('error: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.route('http://tw.test/**', (route) => {
    const u = new URL(route.request().url()), f = join(ROOT, decodeURIComponent(u.pathname));
    if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
  });
  await page.goto(`http://tw.test/${pageName}?${query}`);
  await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
  return {
    browser, page, errors,
    ev: (fn, arg) => page.evaluate(fn, arg),
    async shot(name) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.screenshot({ path: OUT + name + '.png' }); },
    async close() { await browser.close(); },
  };
}

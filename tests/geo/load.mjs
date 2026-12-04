// Does the page load? Prints console errors while waiting. Usage: node tests/geo/load.mjs [page] [query]
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname, TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); const errors = [];
page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); console.log('console error:', m.text().slice(0, 400)); } });
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror:', e.message, (e.stack || '').split('\n').slice(0, 4).join(' | ')); });
await page.route('http://tw.test/**', (route) => { const u = new URL(route.request().url()), f = join(ROOT, decodeURIComponent(u.pathname)); if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' }); route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) }); });
const t0 = Date.now();
await page.goto(`http://tw.test/${process.argv[2] || 'index-geo.html'}?${process.argv[3] || 'play=1'}`);
try { await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 100000 }); console.log('loaded in', Date.now() - t0, 'ms'); await page.evaluate(() => { window.__tw.advance(3); }); await page.waitForTimeout(3000); }
catch (e) { console.log('NOT LOADED:', e.message.split('\n')[0]); }
console.log('errors:', errors.length);
await browser.close();

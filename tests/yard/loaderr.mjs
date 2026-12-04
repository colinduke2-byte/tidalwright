// Why does a page not start? node tests/yard/loaderr.mjs [page] : prints console errors and failed requests during load.
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname, pageName = process.argv[2] || 'index-yard.html';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('error:', m.text().slice(0, 500)); });
page.on('pageerror', (e) => console.log('pageerror:', e.message, '|', String(e.stack).slice(0, 800)));
page.on('requestfinished', async (r) => { try { const res = await r.response(); const b = await res.body(); if (/\.js$/.test(r.url()) && process.env.SIZES) console.log(r.url(), b.length); } catch (e) {} });
await page.route('http://tw.test/**', (route) => { const u = new URL(route.request().url()), f = join(ROOT, decodeURIComponent(u.pathname)); if (!existsSync(f)) { console.log('404', u.pathname); return route.fulfill({ status: 404, body: 'not found' }); } route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) }); });
await page.goto(`http://tw.test/${pageName}?play=1`);
try { await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 90000 }); console.log('started'); } catch (e) { console.log('did not start'); }
await browser.close();

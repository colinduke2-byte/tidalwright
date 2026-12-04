// node tests/shark/loaderr.mjs [page] : open a page and print its console errors after 60 s (for when it does not start)
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname, T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage(); const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', (e) => errs.push('pageerror: ' + e.message + ' ' + (e.stack || '').split('\n')[1]));
await p.route('http://tw.test/**', (r) => { const f = join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); if (!existsSync(f)) { errs.push('404 ' + f); return r.fulfill({ status: 404, body: '' }); } r.fulfill({ status: 200, contentType: T[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) }); });
await p.goto(`http://tw.test/${process.argv[2] || 'index.html'}?play=1&mute=1`);
for (let i = 0; i < 40; i++) { await p.waitForTimeout(3000); if (await p.evaluate(() => !!(window.__tw && window.__tw.player)) || errs.length) break; }
console.log('started:', await p.evaluate(() => !!(window.__tw && window.__tw.player)), '\n' + errs.slice(0, 6).join('\n'));
await b.close();

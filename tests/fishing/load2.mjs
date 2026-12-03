import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('console', (m) => console.log(m.type(), m.text()));
page.on('pageerror', (e) => console.log('pageerror', e.message));
const t0 = Date.now();
await page.goto('http://127.0.0.1:8762/index-opus-fish.html');
for (let i = 0; i < 30; i++) { const ok = await page.evaluate(() => !!(window.__tw && window.__tw.fishing)); if (ok) { console.log('loaded at', Date.now() - t0); break; } await page.waitForTimeout(1000); }
await browser.close();

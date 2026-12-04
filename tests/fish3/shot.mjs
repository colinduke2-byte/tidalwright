// node tests/fish3/shot.mjs <query> <out.png> <js to run after load (string)> [waitSteps]
// Loads index-fish.html on port 8787, runs the given setup snippet in the page, takes a screenshot.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [q, out, js = '', page2 = 'index-fish.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('error ' + m.text()); });
await page.goto(`http://127.0.0.1:8787/${page2}?play=1&${q}`);
await page.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 120000 });
await page.evaluate(() => { window.__tw.freeze = true; window.__tw.advance(1); });
const r = await page.evaluate(new Function('return (async () => {' + js + '})()'));
if (r !== undefined) console.log(JSON.stringify(r));
await page.waitForTimeout(500);
await page.screenshot({ path: out });
console.log(errs.length ? errs.join('\n') : 'no console errors');
await browser.close();

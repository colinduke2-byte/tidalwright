// node tests/ship/shot.mjs <port> <scenes.mjs> [page] : one browser, many screenshots.
// scenes.mjs default-exports [{ name, js }] ; js is an async function body run in the page; then the page is rendered and shot.
import { createRequire } from 'module';
import path from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const [port = '8785', scenesFile, pageName = 'index-ship.html', query = 'play=1'] = process.argv.slice(2);
const scenes = (await import(path.resolve(scenesFile))).default;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error') logs.push('error: ' + m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
await page.goto(`http://127.0.0.1:${port}/${pageName}?${query}`);
await page.waitForFunction(() => window.__tw && window.__tw.boat, null, { timeout: 180000 });
await page.evaluate(() => { __tw.freeze = true; });
await page.waitForTimeout(1500);
for (const sc of scenes) {
  const r = await page.evaluate(`(async () => { ${sc.js} })()`);
  if (r !== undefined) console.log(sc.name, JSON.stringify(r));
  if (sc.shot === false) continue;
  await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res)))));
  await page.screenshot({ path: `p3shots/ship/${sc.name}.png` });
}
console.log(logs.slice(0, 20).join('\n') || 'no console errors');
await browser.close();

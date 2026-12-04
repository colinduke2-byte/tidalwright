// node tests/world/run.mjs <page.html> <query> <waitMs> <script.js> [outDir]
// Loads the page in headless Chromium (SwiftShader), waits, then runs the script body in the page. The script may call
// `await shot(name)` (a page function exposed from node) to save a screenshot into outDir, and `log(...)` to print.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('/tmp/claude-0/-home-user-Paper-Trading-App/1a36a0b4-d2b1-56ce-be4a-36ac0f6d8992/scratchpad/demo/shot.mjs');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire(import.meta.url)('playwright')); }
const [pageName, query = 'play=1', wait = '3000', script, outDir = 'p3shots/world', vw = '1280', vh = '720'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +vw, height: +vh }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('error: ' + m.text()); else if (m.type() === 'warning' && !/GPU stall|ReadPixels/.test(m.text())) errors.push('warning: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.exposeFunction('shot', async (name) => { await page.screenshot({ path: `${outDir}/${name}.png` }); return true; });
await page.exposeFunction('log', (...a) => { console.log(...a); });
const t0 = Date.now();
await page.goto(`http://127.0.0.1:8781/${pageName}${query ? '?' + query : ''}`);
await page.waitForTimeout(+wait);
if (script) {
  const body = fs.readFileSync(script, 'utf8');
  try { const r = await page.evaluate(`(async () => { ${body} })()`); if (r !== undefined) console.log('result:', JSON.stringify(r, null, 1)); }
  catch (e) { errors.push('script: ' + e.message); }
}
console.log(errors.length ? errors.slice(0, 30).join('\n') : 'no console errors', `(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
await browser.close();

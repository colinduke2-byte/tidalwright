// node tests/wx/wxshot.mjs <port> <out.png or -> <query> <js-file-or-empty> [width] [height] [page]
// Loads index-wx.html (or [page]), runs an async JS body in the page, screenshots, prints the result and console errors.
import { createRequire } from 'module';
import fs from 'fs';
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); }
catch { ({ chromium } = createRequire(process.env.PW_FROM || '/tmp/x.mjs')('playwright')); }
const [port, out, query = '', jsFile = '', w = '1280', h = '720', pageName = 'index-wx.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|GL Driver/.test(m.text()))) logs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
// FREEZE=1: the sim never steps on its own (deterministic runs): __tw.freeze is set the moment the page publishes __tw.
if (process.env.FREEZE) await page.addInitScript(() => { let v; Object.defineProperty(window, '__tw', { configurable: true, get: () => v, set: (x) => { v = x; x.freeze = true; x.noRender = true; } }); });
await page.goto(`http://127.0.0.1:${port}/${pageName}${query ? '?' + query : ''}`);
await page.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 120000 });
await page.waitForTimeout(1500);
if (jsFile) {
  const r = await page.evaluate(`(async () => { ${fs.readFileSync(jsFile, 'utf8')} })()`);
  if (r !== undefined) console.log('result:', JSON.stringify(r));
}
if (out && out !== '-') { await page.waitForTimeout(2500); await page.screenshot({ path: out }); }
console.log(logs.slice(0, 20).join('\n') || 'no console errors');
await browser.close();

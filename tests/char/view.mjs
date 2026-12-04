// node tests/char/view.mjs <out.png> <jsFile | inline js> [width] [height]
// Opens tests/char/viewer.html (port 8786), runs the JS in the page (V is the viewer api), renders, screenshots.
import { createRequire } from 'module';
import fs from 'fs';
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const [out, js = '', w = '1280', h = '720'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|GL Driver/.test(m.text()))) logs.push(m.type() + ': ' + m.text()); if (m.type() === 'log') console.log('page:', m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
await page.goto('http://127.0.0.1:8786/tests/char/viewer.html');
await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
const body = fs.existsSync(js) ? fs.readFileSync(js, 'utf8') : js;
const r = await page.evaluate(`(async () => { ${body}\n; return V.render(); })()`);
console.log('render info', JSON.stringify(r));
await page.screenshot({ path: out });
console.log(logs.slice(0, 20).join('\n') || 'no console errors');
await browser.close();

// node tests/char/shots4.mjs <shots.js> [before]   (port 8809)
// shots.js evaluates in the page to an array of { name, w?, h?, run: (V) => void } ; each is rendered to p4shots/char/<prefix><name>.png
import { createRequire } from 'module';
import fs from 'fs';
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const [file, before] = process.argv.slice(2);
const prefix = before ? 'before-' : 'after-';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|GL Driver/.test(m.text()))) logs.push(m.type() + ': ' + m.text()); if (m.type() === 'log') console.log('page:', m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
await page.goto('http://127.0.0.1:8809/tests/char/viewer4.html' + (before ? '?before=1' : ''));
await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
const src = fs.readFileSync(file, 'utf8');
const names = await page.evaluate(`window.__shots = (${src}); window.__shots.map(s => [s.name, s.w || 900, s.h || 900])`);
const onlyArg = process.argv[4];
for (let i = 0; i < names.length; i++) {
  const [name, w, h] = names[i];
  if (onlyArg && !onlyArg.split(',').includes(name)) continue;
  await page.setViewportSize({ width: w, height: h });
  const r = await page.evaluate(`(async () => { const V = window.V; V.renderer.setSize(innerWidth, innerHeight); V.camera.aspect = innerWidth / innerHeight; V.camera.fov = 30; V.clear(); await window.__shots[${i}].run(V); V.camera.updateProjectionMatrix(); return V.render(); })()`);
  await page.screenshot({ path: `p4shots/char/${prefix}${name}.png` });
  console.log(name, JSON.stringify(r));
}
console.log(logs.slice(0, 20).join('\n') || 'no console errors');
await browser.close();

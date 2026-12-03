// Solo sailing trace: a fixed script of helm inputs, sampled every second. Run before and after a change and diff.
// node tests/crew/solo-trace.mjs <page> <out.json>
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('/opt/node-tools/node_modules/');
const { chromium } = require('playwright');
const page_ = process.argv[2] || 'index-crew.html', out = process.argv[3] || '/dev/stdout', port = process.argv[4] || 8772;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', (e) => errs.push(String(e)));
// freeze from the very first frame, so no real-time frame runs before the script (that would make runs differ)
await p.addInitScript(() => { localStorage.clear(); let tw; Object.defineProperty(window, '__tw', { configurable: true, get: () => tw, set: (v) => { v.freeze = true; v.noRender = true; tw = v; } }); });
await p.goto(`http://localhost:${port}/${page_}?play=1&${process.argv[5] || ""}`);
await p.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 60000 });
const res = await p.evaluate(() => {
  const tw = window.__tw; tw.freeze = true; tw.noRender = true;
  const rows = [], b = tw.boat, pl = tw.player;
  const snap = () => rows.push([+tw.clock.t.toFixed(3), pl.mode, b.position.x, b.position.y, b.position.z, b.heading, b.speed, b.sheet, b.heel, b.boomAngle, b.hoist,
    b.group.rotation.x, b.group.rotation.z, pl.position.x, pl.position.y, pl.position.z, pl.prompt]);
  const run = (s, keys = []) => { for (const k of keys) tw.keys.add(k); for (let i = 0; i < s; i++) { tw.advance(1); snap(); } for (const k of keys) tw.keys.delete(k); };
  snap();
  run(8); run(6, ['KeyA']); run(5, ['KeyW']); run(10); run(7, ['KeyD']); run(4, ['KeyS']); run(6, ['KeyD', 'KeyW']); run(10); run(9, ['KeyA']); run(8);
  // jump overboard, swim, climb back, sail on
  tw.pressed.add('KeyE'); run(2);
  for (let i = 0; i < 60 && !pl.near.boat; i++) { pl.position.x += (b.position.x - pl.position.x) * 0.1; pl.position.z += (b.position.z - pl.position.z) * 0.1; tw.advance(0.25); }
  snap(); tw.pressed.add('KeyE'); run(3); run(6, ['KeyA']); run(6);
  return rows;
});
fs.writeFileSync(out, JSON.stringify(res));
console.log('rows', res.length, 'last', JSON.stringify(res[res.length - 1]), 'errors', errs.length, errs.slice(0, 3));
await b.close();

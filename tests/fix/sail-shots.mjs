// Mainsail against the rig, before (clearance switched off on the page) and after: a dead run with the sheet all the way
// out, and flogging head to wind. node tests/fix/sail-shots.mjs <port> [page]   -> p4shots/fix/sail-*.png
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8808', page = process.argv[3] || 'index-fix.html';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 600 } });
const p = await ctx.newPage(); const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push(e.message));
await p.goto(`http://127.0.0.1:${port}/${page}?play=1&x=600&z=-900`);
await p.waitForFunction(() => window.__tw && window.__tw.boat, null, { timeout: 400000 });
await p.evaluate(() => { __tw.freeze = true; __tw.weather.force('calm', { instant: true }); });
for (const [name, twa, sheet] of [['run', 180, 1.5], ['flog', 0, 0.6]]) for (const mode of ['before', 'after']) {
  const info = await p.evaluate(({ twa, sheet, mode }) => {
    const b = __tw.boat, C = b.debug.mainClear;
    if (!C._fit) { C._fit = C.fit; C._boom = C.boom; }
    C.fit = mode === 'before' ? (m) => { m.geometry.computeVertexNormals(); } : C._fit; C.boom = mode === 'before' ? (a) => a : C._boom;
    b.autoTrim = false;
    const hold = () => { b.heading = __tw.ocean.wind.dir + Math.PI - twa * Math.PI / 180; b.sheet = sheet; };
    for (let i = 0; i < 150; i++) { hold(); __tw.advance(1 / 30); }
    // A close view from ahead, on the side the boom is out, looking aft at the mast, shrouds and sail.
    const side = b.debug.model.boomPivot.rotation.y >= 0 ? -1 : 1, g = b.group; g.updateMatrixWorld(true);
    const eye = new g.position.constructor(side * 5.5, 6.5, 9.5).applyMatrix4(g.matrixWorld), at = new g.position.constructor(side * 0.8, 4.2, 0.5).applyMatrix4(g.matrixWorld);
    __tw.camera.position.copy(eye); __tw.camera.lookAt(at); __tw.camera.updateMatrixWorld(true);
    return { boom: +b.boomAngle.toFixed(2), drawn: +b.debug.model.boomPivot.rotation.y.toFixed(2), luff: +b.luffing.toFixed(2), point: b.pointOfSail };
  }, { twa, sheet, mode });
  await p.evaluate(() => { __tw.noRender = false; }); await p.waitForTimeout(1500);
  await p.screenshot({ path: `p4shots/fix/sail-${name}-${mode}.png` });
  await p.evaluate(() => { __tw.noRender = true; });
  console.log(name, mode, JSON.stringify(info));
}
console.log(errs.length ? errs.join('\n') : 'no console errors');
await browser.close();

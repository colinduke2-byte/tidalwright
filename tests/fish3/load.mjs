// Loads a page and reports console errors. node tests/fish3/load.mjs [page] [query]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [pg = 'index-fish.html', q = 'play=1'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ' ' + m.text()); });
await page.goto(`http://127.0.0.1:8787/${pg}?${q}`);
await page.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 120000 });
await page.waitForTimeout(4000);
console.log(await page.evaluate(() => [document.getElementById('err')?.textContent || '', typeof __tw.fishing.rodState]));
if (process.argv[4] === 'info') console.log(await page.evaluate(() => {
  const tw = __tw; tw.freeze = true; const r = tw.renderer; const out = {};
  for (const tool of ['spear', 'rod']) {
    tw.player.tool = tool; tw.advance(0.5); r.info.autoReset = false; r.info.reset(); r.render(tw.scene, tw.camera);
    out[tool] = { tris: r.info.render.triangles, calls: r.info.render.calls }; r.info.autoReset = true;
  }
  return JSON.stringify(out);
}));
console.log(errs.length ? errs.join('\n') : 'no console errors');
await browser.close();

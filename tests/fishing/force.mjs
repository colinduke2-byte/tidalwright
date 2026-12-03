// node force.mjs <query> <state> <species> <out.png> [yaw] [range]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [q, st, sp, out, yaw = '', range = '14'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('pageerror', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('error', m.text()); });
await page.goto(`http://127.0.0.1:8762/index-opus-fish.html?${q}&t=5`);
await page.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 90000 });
await page.evaluate(([st, sp, yaw, range]) => {
  const tw = window.__tw; tw.freeze = true;
  if (tw.player.mode === 'helm') { tw.boat.heading = tw.ocean.wind.dir + Math.PI; }
  tw.advance(2);
  tw.fishing.debug.forceSpecies = sp;
  const ctxYaw = yaw === '' ? undefined : Number(yaw);
  // run one frame so the fishing module has a ctx, then force
  tw.fishing.debug.force(st, undefined, { yaw: ctxYaw, range: Number(range) });
  tw.advance(st === 'landed' ? 0.4 : 0.5);
}, [st, sp, yaw, range]);
await page.waitForTimeout(400);
await page.screenshot({ path: out });
console.log(await page.evaluate(() => window.__tw.fishing.debug.state));
await browser.close();

import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto(`http://127.0.0.1:8787/index-fish.html?play=1&x=800&z=600&tool=rod`);
await page.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 120000 });
console.log(await page.evaluate(() => {
  const tw = __tw; tw.freeze = true; tw.noRender = true;
  tw.boat.heading = tw.ocean.wind.dir + 1.7; tw.keys.add('KeyW'); tw.advance(3); tw.keys.delete('KeyW');
  const out = [];
  for (let i = 0; i < 6; i++) { tw.advance(2); out.push([+tw.boat.speed.toFixed(2), +tw.boat.position.x.toFixed(0), +tw.boat.position.z.toFixed(0), -tw.world.groundAt(tw.boat.position.x, tw.boat.position.z), tw.fishing.debug.zoneAt(tw.boat.position.x, tw.boat.position.z)]); }
  return JSON.stringify(out) + ' mode ' + tw.player.mode + ' hint ' + document.getElementById('hint').textContent;
}));
await browser.close();

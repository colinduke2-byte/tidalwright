import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto('http://127.0.0.1:8762/index-opus-fish.html?x=40&z=-175&h=1.2&tool=rod&t=5');
await page.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 90000 });
console.log(await page.evaluate(() => {
  const tw = window.__tw, el = tw.renderer.domElement, f = tw.fishing.debug, o = []; tw.freeze = true; tw.boat.heading = tw.ocean.wind.dir + Math.PI; o.push('wind ' + tw.ocean.wind.dir);
  el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
  tw.advance(8); o.push('after settle spd ' + tw.boat.speed.toFixed(2)); for (let i = 0; i < 40; i++) { tw.advance(1 / 30); if (i % 4 == 0) o.push(`${i} ${f.state} spd=${tw.boat.speed.toFixed(2)} mode=${tw.player.mode} tool=${tw.player.tool} held=${tw.player.mouse.held}`); }
  window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
  for (let i = 0; i < 20; i++) { tw.advance(1 / 30); o.push(`${i} ${f.state} ev=${f.events.join(',')}`); }
  return o.join('\n');
}));
await browser.close();

import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('console', (m) => console.log(m.type(), m.text()));
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto('http://127.0.0.1:8762/index-opus-fish.html'); await page.waitForTimeout(6000);
console.log(await page.evaluate(async () => { const r = [typeof window.__tw, document.getElementById('err')?.textContent]; try { await import('./fishing.js'); r.push('import ok'); const m = await import('./fishing.js'); const tw = window.__tw; try { m.createFishing({ scene: tw.scene, ocean: tw.ocean, world: tw.world, life: tw.life, log: tw.log, camera: tw.camera, state: tw.state }); r.push('create ok'); } catch (e) { r.push('create fail ' + e.stack); } } catch (e) { r.push('import fail ' + e.message); } return r; }));
await browser.close();

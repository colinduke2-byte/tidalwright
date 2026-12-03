import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
await page.goto('http://127.0.0.1:8762/index-opus-fish.html'); await page.waitForTimeout(3000);
console.log(await page.evaluate(() => {
  const w = window.__tw.world, o = [];
  for (let z = -30; z >= -140; z -= 10) { let row = `z=${z} cx=${w.channelCx(z).toFixed(1)}: `; for (let x = -30; x <= 40; x += 10) row += (-w.groundAt(x, z)).toFixed(1).padStart(6); o.push(row); }
  const r = w.reef; o.push('reef ' + JSON.stringify(r)); o.push('depth at reef centre ' + (-w.groundAt(r.x, r.z)).toFixed(1));
  for (let x = 0; x <= 60; x += 10) o.push(`reef row z=${r.z} x=${r.x - x}: ${(-w.groundAt(r.x - x, r.z)).toFixed(1)}`);
  return o.join('\n');
}));
await browser.close();

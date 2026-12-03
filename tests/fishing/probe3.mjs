import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto('http://127.0.0.1:8762/index-opus-fish.html'); await page.waitForTimeout(3000);
console.log(await page.evaluate(() => {
  const w = window.__tw.world, o = [];
  // highest walkable ground within 22 m of water
  let best = [];
  for (let x = -70; x <= 70; x += 2) for (let z = -40; z <= 60; z += 2) {
    const h = w.groundAt(x, z); if (h < 1.5) continue;
    let nearest = 99, dir = 0;
    for (let a = 0; a < 24; a++) for (let r = 2; r < 24; r += 1) { const th = a / 24 * 6.283; if (w.groundAt(x + Math.sin(th) * r, z + Math.cos(th) * r) < -0.5) { if (r < nearest) { nearest = r; dir = th; } break; } }
    if (nearest < 22) best.push([h, x, z, nearest, dir]);
  }
  best.sort((a, b) => b[0] - a[0]);
  for (const b of best.slice(0, 8)) o.push(`h=${b[0].toFixed(2)} at (${b[1]}, ${b[2]}) water ${b[3]} m at yaw ${b[4].toFixed(2)}`);
  o.push('obstacles near: ' + w.obstacles.length);
  return o.join('\n');
}));
await browser.close();

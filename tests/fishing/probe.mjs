import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto('http://127.0.0.1:8762/index-opus-fish.html'); await page.waitForTimeout(3000);
const r = await page.evaluate(() => { if (window.PROBE2) {}
  const w = window.__tw.world, out = [];
  for (let a = 0; a < 360; a += 15) {
    const th = a * Math.PI / 180, sx = Math.sin(th), sz = Math.cos(th);
    // walk outward from centre, find last land point (ground > 0.3) then measure height 3 m inland and water depth 15 m out
    let rC = 0; for (let r = 5; r < 120; r += 0.5) { if (w.groundAt(sx * r, sz * r) < 0) { rC = r; break; } }
    const hIn = w.groundAt(sx * (rC - 3), sz * (rC - 3)), dOut = [8, 15, 25].map((k) => -w.groundAt(sx * (rC + k), sz * (rC + k)).toFixed(1));
    out.push(`${a}° coast r=${rC} at (${(sx*rC).toFixed(1)}, ${(sz*rC).toFixed(1)}) h3in=${hIn.toFixed(2)} h6in=${w.groundAt(sx*(rC-6),sz*(rC-6)).toFixed(2)} depth+8/15/25=${dOut}`);
  }
  out.push('dock ' + JSON.stringify(w.dock) + ' deck ' + JSON.stringify(w.dockDeck.segments));
  out.push('boat ' + JSON.stringify(window.__tw.boat.position));
  return out.join('\n');
});
console.log(r);
await browser.close();

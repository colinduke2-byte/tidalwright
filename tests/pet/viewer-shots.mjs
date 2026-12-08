// Screenshots of the pet models in their poses, no game needed (fast): node --import ./tests/zone/on-index.mjs tests/pet/viewer-shots.mjs [cat|parrot]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const which = process.argv[2] || 'cat';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 420 } });
page.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text()); });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto('http://127.0.0.1:8123/tests/pet/viewer.html');
await page.waitForFunction(() => window.__ready, null, { timeout: 60000 });
const OUT = 'p4shots/pet/';
if (which === 'cat') {
  const poses = [['stand', {}], ['walk', { walk: 1 }], ['sit', { post: 'sit' }], ['beg', { post: 'sit', beg: 1, lookX: -0.2 }], ['sleep', { post: 'sleep' }], ['stretch', { post: 'stretch' }], ['crouch', { post: 'crouch', ears: 1 }], ['eat', { post: 'eat' }]];
  for (const coat of [0, 1, 2]) {
    const tris = await page.evaluate(([poses, coat]) => { const v = window.__v; v.clear(); poses.forEach(([n, w], i) => v.add('cat', coat, (i - 3.5) * 0.9, w, 0.5)); v.step(2.0); v.step(0.12); v.view(0, 1.1, 6.2, 0, 0.15, 0, 22); return v.tris[0]; }, [poses, coat]);
    await page.screenshot({ path: `${OUT}cat-row-${coat}.png` });
    if (coat === 0) console.log('cat triangles', tris);
  }
  // close up front and side
  for (const [nm, yaw] of [['front', 0.0], ['side', Math.PI / 2], ['threeq', 0.6]]) {
    await page.evaluate((yaw) => { const v = window.__v; v.clear(); v.add('cat', 0, -0.4, { post: 'stand' }, yaw); v.add('cat', 1, 0.0, { post: 'sit' }, yaw); v.add('cat', 2, 0.4, { post: 'sleep' }, yaw); v.step(2); v.view(0, 0.7, 2.6, 0, 0.18, 0, 24); }, yaw);
    await page.screenshot({ path: `${OUT}cat-close-${nm}.png` });
  }
} else if (which === 'fly') {
  for (const [nm, yaw, cx, cy, cz] of [['front', Math.PI, 0, 0.5, 2.2], ['side', Math.PI / 2, 2.2, 0.5, 0], ['top', 0.3, 0, 2.4, 0.4]]) {
    await page.evaluate(([yaw, cx, cy, cz]) => { const v = window.__v; v.clear(); v.add('parrot', 0, -0.2, { post: 'fly', flap: 1 }, yaw); v.add('parrot', 1, 0.2, { post: 'fly', flap: 0 }, yaw); v.step(0.55); v.view(cx, cy, cz, 0, 0.16, 0, 26); }, [yaw, cx, cy, cz]);
    await page.screenshot({ path: `${OUT}parrot-fly-${nm}.png` });
  }
} else {
  const poses = [['perch', {}], ['look', { lookY: 0.9 }], ['squawk', { squawk: 1 }], ['ruffle', { ruffle: 1 }], ['sleep', { post: 'sleep' }], ['fly', { post: 'fly', flap: 1 }], ['preen', { preen: 1 }]];
  for (const coat of [0, 1]) {
    const tris = await page.evaluate(([poses, coat]) => { const v = window.__v; v.clear(); poses.forEach(([n, w], i) => v.add('parrot', coat, (i - 3) * 0.55, w, 0.5)); v.step(1.0); v.view(0, 0.75, 5.2, 0, 0.12, 0, 22); return v.tris[0]; }, [poses, coat]);
    await page.screenshot({ path: `${OUT}parrot-row-${coat}.png` });
    if (coat === 0) console.log('parrot triangles', tris);
  }
  for (const [nm, yaw] of [['front', 0.0], ['side', Math.PI / 2], ['threeq', 0.6]]) {
    await page.evaluate((yaw) => { const v = window.__v; v.clear(); v.add('parrot', 0, -0.2, { post: 'perch' }, yaw); v.add('parrot', 1, 0.2, { post: 'perch', squawk: 1 }, yaw); v.step(1); v.view(0, 0.5, 1.9, 0, 0.16, 0, 24); }, yaw);
    await page.screenshot({ path: `${OUT}parrot-close-${nm}.png` });
  }
}
await browser.close();

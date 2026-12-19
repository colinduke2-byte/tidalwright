// Core loop smoke test on a page (default index.html): sail, dive, spear, rod cast, sell. node tests/world/loop.mjs [page] [port]
import { createRequire } from 'module';
const { chromium } = createRequire('/tmp/claude-0/-home-user-Paper-Trading-App/1a36a0b4-d2b1-56ce-be4a-36ac0f6d8992/scratchpad/demo/shot.mjs')('playwright');
const [pageName = 'index.html', port = '8781'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
// headless Chromium crashes on pointer lock; the game falls back to edge-pan without it
await page.addInitScript(() => { Element.prototype.requestPointerLock = function () { return Promise.reject(new Error('no pointer lock in tests')); }; });
await page.goto(`http://127.0.0.1:${port}/${pageName}?play=1`);
await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
await page.waitForTimeout(4000);
const hasRod = await page.evaluate(() => !!window.__tw.fishing);
await page.evaluate(() => { __tw.freeze = true; });
const ev = (fn, a) => page.evaluate(fn, a);
const adv = (s) => ev((s) => __tw.advance(s), s);
const out = [];
const P = () => ev(() => ({ mode: __tw.player.mode, p: __tw.player.position.toArray().map((v) => +v.toFixed(1)), boat: [+__tw.boat.position.x.toFixed(1), +__tw.boat.position.z.toFixed(1), +__tw.boat.speed.toFixed(2)], entries: __tw.log.entries?.length ?? null }));
const proj = (pt) => ev((pt) => { const v = new __tw.camera.position.constructor(pt.x, pt.y, pt.z).project(__tw.camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; }, pt);
// 1. sail for 20 s from the start
const s0 = await P(); await ev(() => __tw.keys.add('KeyW')); await adv(20); await ev(() => __tw.keys.delete('KeyW')); const s1 = await P();
out.push(['sailed m', +Math.hypot(s1.boat[0] - s0.boat[0], s1.boat[1] - s0.boat[1]).toFixed(1), 'speed', s1.boat[2]]);
// 2. over the reef: jump overboard and dive
await ev(() => { const w = __tw.world; __tw.boat.position.set(w.reef.x - 20, 0, w.reef.z - 30); __tw.boat.speed = 0; }); await adv(1);
await ev(() => __tw.pressed.add('KeyE')); await adv(1); out.push(['after E', (await P()).mode]);
await ev(() => __tw.keys.add('KeyC')); await adv(2); await ev(() => __tw.keys.delete('KeyC')); out.push(['dive', await P()]);
// 3. rod: walk to the dock end, cast
if (hasRod) {
await ev(() => { const d = __tw.world.dock; __tw.player.setMode('walk', { x: d.x, z: d.zend + 2, facing: Math.PI }); __tw.player.tool = 'rod'; }); await adv(1);
await page.mouse.move(640, 300); await page.mouse.down(); await adv(0.6); await page.mouse.up(); await adv(2.5);
out.push(['rod active after cast', await ev(() => !!__tw.fishing.active), await ev(() => __tw.fishing.state ?? __tw.fishing.phase ?? null)]);
} else out.push(['rod', 'fishing.js did not load (skipped)']);
// 4. sell at the market
const sold = await ev(() => { const tw = __tw, S = tw.state; tw.log.add({ speciesId: 'snapper', name: 'Red snapper', length: 0.6, weight: 2.8, method: 'rod' });
  const it = S.interactables.find((i) => /market/.test(i.label)); tw.player.setMode('walk', { x: it.x + 0.5, z: it.z + 0.5 }); tw.advance(0.3); tw.pressed.add('KeyE'); tw.advance(0.3);
  const btn = (txt) => [...document.querySelectorAll('button')].find((b) => b.offsetParent && b.textContent.trim().startsWith(txt));
  const m0 = S.g.money; document.querySelector('[data-act="sell-all"]')?.click(); tw.advance(0.1); btn('Confirm')?.click(); tw.advance(0.2); return [tw.market?.isOpen, m0, S.g.money, S.g.bag.length]; });
out.push(['market open, money before/after, bag', sold]);
// 5. spear last: headless SwiftShader crashes the renderer during a spear charge on the unmodified HEAD build too
console.log(JSON.stringify(out));
try {
let hits = 0;
for (let k = 0; k < 4 && !hits; k++) {
  const f = await ev(() => { const p = __tw.player.position; const hs = __tw.life.fishNear(p.x, p.y, p.z, 80).filter((f) => f.species.family === 'bony' && f.y < -1.5 && f.species.beh.kind !== 'school'); const f = hs[0]; return f ? { x: f.x, y: f.y, z: f.z } : null; });
  if (!f) { await adv(1); continue; }
  await ev((f) => { __tw.player.setMode('dive', { x: f.x - 4, y: f.y + 0.6, z: f.z - 2, facing: 0 }); __tw.player.velocity.set(0, 0, 0); }, f); await adv(0.6);
  const before = (await P()).entries;
  let s = await proj(f); await page.mouse.move(s.x, s.y); await page.mouse.down(); await adv(0.45); await page.mouse.up();
  await adv(1.6);
  const after = (await P()).entries; if (after > before) hits++;
  out.push(['spear try', k, before, after]);
}
} catch (e) { out.push(['spear', 'renderer crashed: ' + e.message.split('\n')[0]]); }
console.log(JSON.stringify(out));
console.log(errs.length ? errs.join('\n') : 'no console errors');
await browser.close().catch(() => {});

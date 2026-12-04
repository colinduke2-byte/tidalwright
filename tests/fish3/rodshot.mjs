// Close-up screenshots of the rod. node tests/fish3/rodshot.mjs <out.png> <state> <species> [lure] [camSide] [camBack] [camUp] [extraSteps] [query]
// The game camera is frozen (cam.update stubbed) and placed relative to the rod hand, looking at the middle of the rod.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [out, st = 'fight', sp = 'tuna', lure = 'bait', side = '3', back = '-3', up = '1.2', extra = '1.5', q = 'x=40&z=-175&h=1.2&tool=rod', look = 'rod'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('error ' + m.text()); });
await page.goto(`http://127.0.0.1:8787/index-fish.html?play=1&${q}&t=5`);
await page.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 120000 });
const r = await page.evaluate(([st, sp, lure, side, back, up, extra, look]) => {
  const tw = window.__tw; tw.freeze = true;
  if (tw.player.mode === 'helm') { tw.boat.heading = tw.ocean.wind.dir + Math.PI; }
  tw.advance(4);
  const f = tw.fishing; f.debug.forceSpecies = sp;
  if (st === 'whip' || st === 'windup') {
    tw.cam.debug.forceFallback(); f.tackle.select(lure);
    const el = tw.renderer.domElement; el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
  } else f.debug.force(st, undefined, { lure, range: 16 });
  const camUpd = tw.cam.update; tw.cam.update = () => {};
  const place = () => {
    const h = f.rodState.hand, tip = f.rodState.tip, b = tw.boat;
    const yaw = Math.atan2(tip.x - h.x, tip.z - h.z), fx = Math.sin(yaw), fz = Math.cos(yaw);
    tw.camera.position.set(h.x + fz * side + fx * back, h.y + up, h.z - fx * side + fz * back);
    const L = look === 'fish' && f.debug.fight.x !== undefined ? { x: f.debug.fight.x, y: 0.5, z: f.debug.fight.z } : { x: (h.x + tip.x) / 2, y: (h.y + tip.y) / 2, z: (h.z + tip.z) / 2 };
    tw.camera.lookAt(L.x, L.y, L.z);
  };
  place(); tw.advance(0.1); place();
  if (st === 'jump') { tw.advance(Number(extra)); place(); }
  else if (st === 'windup') { for (let i = 0; i < 12; i++) { tw.advance(0.1); place(); } }
  else if (st === 'whip') { for (let i = 0; i < 12; i++) { tw.advance(0.1); place(); } window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true })); tw.advance(Number(extra)); place(); }
  else for (let i = 0; i < Number(extra) * 10; i++) { tw.advance(0.1); place(); if (st === 'fight' && f.debug.tension < 0.6) f.debug.tensionPin = 0.85; }
  return { bendY: f.debug.bend.y.toFixed(2), state: f.debug.rawState, T: f.debug.tension, bend: f.rodState.bend, phase: f.rodState.phase, jump: f.debug.jumping, reel: f.rodState.reel, hand: f.rodState.hand.toArray().map((v) => +v.toFixed(2)), tip: f.rodState.tip.toArray().map((v) => +v.toFixed(2)) };
}, [st, sp, lure, Number(side), Number(back), Number(up), extra, look]);
console.log(JSON.stringify(r));
await page.waitForTimeout(600);
await page.screenshot({ path: out });
console.log(errs.length ? errs.join('\n') : 'no console errors');
await browser.close();

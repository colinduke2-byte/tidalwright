// Screenshots of trolling in the game camera: line out astern, the strike, beside the boat for the gaff.
// node tests/fish3/trollshot.mjs [lure=plug] [zoom=0.55] [orbit=2.2]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [lure = 'plug', zoom = '0.55', orbit = '2.2', force = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('error ' + m.text()); });
await page.goto(`http://127.0.0.1:8787/index-fish.html?play=1&x=800&z=600&tool=rod&t=5&zoom=${zoom}`);
await page.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 120000 });
const S = (n) => page.screenshot({ path: `p3shots/fish/troll-${n}.png` });
const ev = (fn, arg) => page.evaluate(fn, arg);
await page.evaluate((f) => { window.__force = f; }, force);
await ev(([lure, orbit]) => {
  const tw = __tw, el = tw.renderer.domElement; tw.freeze = true;
  window.__down = () => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
  window.__up = () => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
  tw.cam.debug.forceCapture(true);
  tw.state.g.tackle = { own: ['bait', lure], cur: lure }; if (window.__force) tw.fishing.debug.forceSpecies = window.__force;
  tw.boat.heading = tw.ocean.wind.dir + 1.7; tw.keys.add('KeyW'); tw.advance(4); tw.keys.delete('KeyW'); tw.advance(3);
  __down(); tw.advance(0.1); __up(); tw.advance(6);
  tw.cam.orbit = Number(orbit); tw.advance(1.5);
}, [lure, orbit]);
await page.waitForTimeout(500); await S('1-out');
let r = await ev(() => { const tw = __tw, f = tw.fishing, d = f.debug; let t = 0; while (d.rawState === 'wait' && t < 90) { tw.advance(0.25); t += 0.25; } tw.advance(0.4); return [t, d.rawState, d.fish, f.rodState.reel.toFixed(1), d.tension.toFixed(2)]; });
console.log('strike', JSON.stringify(r));
await page.waitForTimeout(400); await S('2-strike');
r = await ev(() => {
  const tw = __tw, f = tw.fishing, d = f.debug; let held = false, tt = 0; const q = [];
  while (d.rawState === 'fight' && tt < 300) {
    const want = d.tension < 0.62 && !d.fishRun;
    q.push([tt + 0.25, want]); while (q.length && q[0][0] <= tt) { const w = q.shift()[1]; if (w && !held) { __down(); held = true; } else if (!w && held) { __up(); held = false; } }
    if (tw.boat.speed > 1.2) tw.keys.add('KeyS'); else tw.keys.delete('KeyS');
    tw.advance(1 / 30); tt += 1 / 30;
  }
  if (held) __up(); tw.keys.delete('KeyS'); tw.advance(1.2);
  return [tt.toFixed(1), d.rawState, d.lastEnd];
});
console.log('fight', JSON.stringify(r));
await page.waitForTimeout(400); await S('3-beside');
r = await ev(() => { const tw = __tw; tw.pressed.add('KeyF'); tw.advance(1 / 30); tw.advance(0.7); return tw.fishing.debug.gaff; });
await page.waitForTimeout(400); await S('4-gaff');
r = await ev(() => { const tw = __tw; tw.advance(1.5); return [tw.fishing.debug.lastEnd, tw.state.g.hold.map((x) => x.name), tw.state.g.bag.length]; });
console.log('end', JSON.stringify(r));
console.log(errs.length ? errs.join('\n') : 'no console errors');
await browser.close();

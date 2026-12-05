// Rod and catch logic without rendering (bug hunt): cast, bite, fight, land, catch card text, bag, market prices, release.
import { open } from '../dive/harness.mjs';
const h = await open('index-dive.html', 'play=1&hour=11&mute=1&tool=rod', { width: 800, height: 450 }); h.page.setDefaultTimeout(240000);
await h.page.waitForFunction(() => window.__tw.fishing, null, { timeout: 180000 });
const r = await h.ev(() => {
  const T = __tw, p = T.player, el = T.renderer.domElement; T.noRender = true; T.freeze = true; p.tool = 'rod'; T.cam.debug.forceFallback(); T.cam.debug.forceCapture(true);
  p.setMode('walk', { x: T.world.dock.x, z: T.world.dock.zend + 2, facing: 3.14 }); T.cam.reset(3.14); T.cam.settle(); T.advance(1);
  const b = { down() { el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true })); }, up() { window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true })); },
    aim(x, z) { T.camera.updateMatrixWorld(); const v = new T.camera.position.constructor(x, 0, z).project(T.camera); window.dispatchEvent(new PointerEvent('pointermove', { clientX: (v.x + 1) / 2 * innerWidth, clientY: (1 - v.y) / 2 * innerHeight })); }, steps(n) { T.advance(n / 30); } };
  const d = T.fishing.debug, out = [], tgt = [T.world.dock.x - 5, T.world.dock.zend - 16];
  const card = () => { const els = [...document.querySelectorAll('[class*="catch"], .twcl, .cc-card, #catch')].filter((e) => e.offsetHeight); return els.map((e) => e.className + ': ' + e.innerText.replace(/\n/g, ' | ').slice(0, 200)); };
  for (let k = 0; k < 2; k++) {
    b.aim(...tgt); b.steps(10); b.down(); b.steps(25); b.up(); b.steps(10);
    out.push('cast ' + d.state + ' ' + JSON.stringify(d.events.slice(-2)));
    let t = 0; while (d.state !== 'bite' && t < 90) { b.steps(15); t += 0.5; }
    out.push('bite ' + d.state + ' after ' + t + ' fish ' + JSON.stringify(d.fish));
    if (d.state !== 'bite') continue;
    b.steps(8); b.down(); b.up(); b.steps(2); out.push('hook ' + d.state);
    let tt = 0, mx = 0, mn = 9; while (d.state === 'fight' && tt < 240) { const want = d.tension < 0.62 && !d.fishRun; b[want ? 'down' : 'up'](); b.steps(1); tt += 1 / 30; mx = Math.max(mx, d.tension); mn = Math.min(mn, d.tension); }
    b.up(); out.push(`fight ${tt.toFixed(1)}s end ${d.lastEnd} T ${mn.toFixed(2)}..${mx.toFixed(2)}`);
    b.steps(15); out.push('card ' + JSON.stringify(card())); b.steps(60);
    out.push('bag ' + JSON.stringify(T.state.g.bag.map((f) => `${f.name} ${Math.round(f.length * 100)}cm ${f.weight.toFixed(2)}kg`)) + ' pending ' + !!T.log.pending);
    if (T.log.pending) { out.push('release prompt: ' + JSON.stringify(card())); }
  }
  return out;
});
console.log(r.join('\n'));
await h.close();

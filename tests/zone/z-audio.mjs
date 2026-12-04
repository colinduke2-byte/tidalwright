// Integration check (agent Z): the reel / drag sound during a trolling fight on index.html. A real (trusted) click starts the
// AudioContext; then a forced fish is fought for a while in real time. Counts click sources and buzz starts; any console
// error or page error (AudioContext or other) fails.   node tests/zone/z-audio.mjs
import { open } from './harness.mjs';
const h = await open('index.html', 'play=1&x=800&z=600&tool=rod&t=5', { width: 1280, height: 720 });
await h.page.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 120000 });
await h.ev(() => {
  window.__au = { ctx: 0, starts: 0, loops: 0, stops: 0, states: [], errs: [] };
  const AC = window.AudioContext; window.AudioContext = function (...a) { const c = new AC(...a); window.__au.ctx++; window.__au.ac = c; return c; };
  const st = AudioBufferSourceNode.prototype.start, sp = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.start = function (...a) { try { window.__au.starts++; if (this.loop) window.__au.loops++; return st.apply(this, a); } catch (e) { window.__au.errs.push(String(e)); throw e; } };
  AudioBufferSourceNode.prototype.stop = function (...a) { try { window.__au.stops++; return sp.apply(this, a); } catch (e) { window.__au.errs.push(String(e)); throw e; } };
});
await h.page.mouse.click(640, 360); await h.page.keyboard.press('KeyQ');
const setup = await h.ev(() => {
  const tw = __tw, f = tw.fishing, el = tw.renderer.domElement; tw.freeze = true; tw.noRender = true;
  window.__down = () => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
  window.__up = () => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
  tw.state.g.tackle = { own: ['bait', 'plug'], cur: 'plug' }; f.debug.forceSpecies = 'yellowfin';
  tw.cam.debug.forceCapture(true);
  tw.boat.heading = tw.ocean.wind.dir + 1.7; tw.keys.add('KeyW'); tw.advance(4); tw.keys.delete('KeyW'); tw.advance(4);
  __down(); tw.advance(0.1); __up(); tw.advance(1);
  let t = 0; while (f.debug.rawState === 'wait' && t < 240) { tw.advance(0.5); t += 0.5; }
  return { mode: tw.player.mode, state: f.debug.rawState, fish: f.debug.fish, waited: t, ac: window.__au.ctx, acState: window.__au.ac?.state };
});
console.log('setup', JSON.stringify(setup));
let maxT = 0, secs = 0, held = false;
for (let k = 0; k < 240; k++) {                       // up to 24 s of real time, 0.1 s of game per 100 ms
  const r = await h.ev((hold) => { const tw = __tw, f = tw.fishing; if (hold && !window.__h) { __down(); window.__h = 1; } else if (!hold && window.__h) { __up(); window.__h = 0; }
    for (let i = 0; i < 6; i++) tw.advance(1 / 60); return { s: f.debug.rawState, T: f.debug.tension, run: f.debug.fishRun, st: window.__au.ac?.state }; }, held);
  if (r.s !== 'fight') { console.log('fight ended', r.s, 'after', secs.toFixed(1), 's'); break; }
  held = r.T < 0.62 && !r.run; maxT = Math.max(maxT, r.T); secs += 0.1;
  await h.page.waitForTimeout(100);
}
const au = await h.ev(() => ({ ctx: __au.ctx, state: __au.ac?.state, starts: __au.starts, loops: __au.loops, stops: __au.stops, errs: __au.errs }));
console.log('audio', JSON.stringify(au), 'fight secs', secs.toFixed(1), 'max tension', maxT.toFixed(2));
const ok = setup.state === 'fight' && au.ctx >= 1 && au.state === 'running' && au.starts > 10 && !au.errs.length && !h.errors.length;
console.log(h.errors.length ? h.errors.join('\n').slice(0, 2000) : 'no console errors');
console.log(ok ? 'PASS reel sound ran through a fight with no errors' : 'FAIL');
await h.close(); process.exit(ok ? 0 : 1);

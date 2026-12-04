// Integration check (agent Z): forced encounters on index.html with the sound on (a trusted click starts audio):
// every kind is forced in turn off the home island and run for 60 game seconds in real time slices. Counts audio
// source starts; any console or page error fails.   node tests/zone/z-enc.mjs [kinds,comma]
import { open } from './harness.mjs';
const kinds = (process.argv[2] || 'dolphins,whale').split(',');
const h = await open('index.html', 'play=1&x=800&z=600&t=5', { width: 1280, height: 720 });
await h.ev(() => {
  window.__au = { ctx: 0, starts: 0, errs: [] };
  const AC = window.AudioContext; window.AudioContext = function (...a) { const c = new AC(...a); window.__au.ctx++; return c; };
  for (const P of [AudioBufferSourceNode.prototype, OscillatorNode.prototype]) { const st = P.start;
    P.start = function (...a) { try { window.__au.starts++; return st.apply(this, a); } catch (e) { window.__au.errs.push(String(e)); throw e; } }; }
});
await h.page.mouse.click(640, 360); await h.page.keyboard.press('KeyQ');
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; __tw.advance(1); });
let ok = true;
for (const k of kinds) {
  const s0 = await h.ev(() => __au.starts);
  const forced = await h.ev((k) => __tw.encounters.force(k), k);
  let seen = 0;
  for (let i = 0; i < 100; i++) {   // 60 s of game time, 0.6 s per slice
    const a = await h.ev((k) => { for (let j = 0; j < 18; j++) __tw.advance(1 / 30); return [...__tw.encounters.active].includes(k); }, k);
    if (a) seen++; await h.page.waitForTimeout(40);
  }
  const s1 = await h.ev(() => __au.starts);
  console.log(k, 'forced', forced, 'active slices', seen, 'of 100, sound starts', s1 - s0);
  if (!forced || !seen) ok = false;
}
const au = await h.ev(() => ({ ctx: __au.ctx, errs: __au.errs }));
console.log('audio contexts', au.ctx, 'audio errors', JSON.stringify(au.errs));
console.log(h.errors.length ? h.errors.join('\n').slice(0, 2000) : 'no console errors');
ok = ok && !au.errs.length && !h.errors.length;
console.log(ok ? 'PASS' : 'FAIL'); await h.close(); process.exit(ok ? 0 : 1);

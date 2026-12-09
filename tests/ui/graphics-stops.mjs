// Graphics panel: the resolution stops (720p, 1080p, 1440p, 4K, Native), the slider snapping to them, and the frame limiter.
// node --import ./tests/zone/on-index.mjs tests/ui/graphics-stops.mjs
import { open } from '../zone/harness.mjs';
const fails = [];
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
const h = await open('index.html', 'play=1&mute=1');   // play=1 skips the title menu (the panel hides behind open menus)
h.page.setDefaultTimeout(240000);
const q = (fn, a) => h.page.evaluate(fn, a);
await h.page.setViewportSize({ width: 1700, height: 1200 }); await h.page.waitForTimeout(300);   // tall enough that 720p and 1080p are below full resolution
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; window.__tw.settings?.setOpen?.(true); window.__tw.advance(0.3); });
const state = () => q(() => {
  const c = document.querySelector('canvas'), s = window.__tw.settings.settings;
  const stops = [...document.querySelectorAll('#twgStops button')].map((b) => ({ t: b.textContent, dis: b.disabled, on: b.getAttribute('aria-pressed') === 'true' }));
  return { h: c.height, full: window.innerHeight * (window.devicePixelRatio || 1), scale: s.scale, res: s.res, label: document.getElementById('twgScaleVal').textContent, stops, limit: s.limit, cap: s.cap, capDis: document.getElementById('twgCap').disabled };
});
let s = await state();
ok(s.stops.map((b) => b.t).join(',') === '720p,1080p,1440p,4K,Native', 'the stops read 720p, 1080p, 1440p, 4K, Native: ' + s.stops.map((b) => b.t).join(','));
for (const b of s.stops.slice(0, 4)) {
  const hgt = { '720p': 720, '1080p': 1080, '1440p': 1440, '4K': 2160 }[b.t];
  ok(b.dis === hgt > s.full + 0.5, `${b.t} is ${b.dis ? 'disabled' : 'enabled'} on a screen ${s.full} pixels tall`);
}
await h.page.click('#twgStops button[data-h="720"]'); s = await state();
ok(Math.abs(s.h - 720) <= 1 && s.res === 720 && s.label.startsWith('720p'), `720p renders 720 pixels tall (got ${s.h}, label "${s.label}")`);
ok(s.stops[0].on && !s.stops[4].on, '720p is shown as chosen');
// the slider snaps to a stop within two points of it
const pct720 = Math.round(720 / s.full * 100);
await q((v) => { const r = document.getElementById('twgScale'); r.value = v; r.dispatchEvent(new Event('input')); }, pct720 + 2); s = await state();
ok(s.res === 720 && Math.abs(s.h - 720) <= 1, `the slider two points above 720p snaps to it (res ${s.res}, ${s.h} tall)`);
await q((v) => { const r = document.getElementById('twgScale'); r.value = v; r.dispatchEvent(new Event('input')); }, pct720 + 9); s = await state();
ok(s.res === null && s.label === (pct720 + 9) + '%', `away from a stop the slider is a plain percentage ("${s.label}")`);
await h.page.click('#twgStops button[data-h="0"]'); s = await state();
ok(s.scale === 1 && s.res === null && s.label === 'Native' && s.stops[4].on, 'Native goes back to full resolution');
// a chosen stop keeps its height when the window changes size
await h.page.click('#twgStops button[data-h="720"]');
const vp = h.page.viewportSize(); await h.page.setViewportSize({ width: vp.width - 100, height: vp.height - 120 }); await h.page.waitForTimeout(300); s = await state();
ok(s.res === 720 && Math.abs(s.h - 720) <= 1, `720p stays 720 tall after a resize (got ${s.h})`);
await h.page.setViewportSize(vp);
// a preset clears the stop
await q(() => { const p = document.getElementById('twgPreset'); p.value = 'medium'; p.dispatchEvent(new Event('change')); }); s = await state();
ok(s.res === null && Math.abs(s.scale - 0.75) < 1e-6, 'the Medium preset still sets 75% and clears the stop');
// frame limiter
ok(!s.limit && s.capDis && s.cap === 60, 'the frame limiter starts off, at 60 fps, with its slider disabled');
await h.page.click('#twgLimit');
await q(() => { const r = document.getElementById('twgCap'); r.value = 30; r.dispatchEvent(new Event('input')); }); s = await state();
ok(s.limit && s.cap === 30 && !s.capDis, 'the toggle turns it on and the slider sets 30 fps');
const drawn = await q(() => {   // a 120 Hz display for one simulated second: at 30 fps one frame in four is drawn
  const st = window.__tw.settings; const fz = window.__tw.freeze; window.__tw.freeze = false;
  const t0 = performance.now() + 5000; let n = 0; for (let i = 0; i < 120; i++) if (!st.skipFrame(t0 + i * 1000 / 120)) n++;
  window.__tw.freeze = fz; return n;
});
ok(drawn >= 29 && drawn <= 31, `at a 30 fps limit a 120 Hz display draws ${drawn} frames a second`);
const saved = await q(() => JSON.parse(localStorage.getItem('tidewright.graphics.v1')));
ok(saved.limit === true && saved.cap === 30, 'the limiter is saved for next time');
await h.page.click('#twgLimit');
const all = await q(() => { const st = window.__tw.settings; const fz = window.__tw.freeze; window.__tw.freeze = false; let n = 0; for (let i = 0; i < 120; i++) if (!st.skipFrame(performance.now() + 9000 + i * 1000 / 120)) n++; window.__tw.freeze = fz; return n; });
ok(all === 120, `with the limiter off every frame is drawn (${all})`);
await q(() => { const p = document.getElementById('twgPreset'); p.value = 'high'; p.dispatchEvent(new Event('change')); });
console.log(fails.length ? 'FAILED ' + fails.length : 'ALL OK'); await h.browser?.close?.(); process.exit(fails.length ? 1 : 0);

// node --import ./tests/zone/on-index.mjs tests/charlook/maker-browser.mjs
// The character maker's picture (char-ui.js): the face camera, the idle (4 frames a second while open, none when closed),
// swatches and hair pictures, Randomise, dragging to turn, and the open/close signal the guided first hour waits on (charLooks.isOpen).
import { open } from '../zone/harness.mjs';
import { LOOK_TABLE } from '../../looks-char.js';
const fails = [];
const ok = (c, m, info = '') => { console.log((c ? 'ok   ' : 'FAIL ') + m + (info !== '' ? '  [' + (typeof info === 'string' ? info : JSON.stringify(info)) + ']' : '')); if (!c) fails.push(m); };
const h = await open('index.html', 'mute=1');
h.page.setDefaultTimeout(240000);
const q = (fn, a) => h.page.evaluate(fn, a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await q(() => { localStorage.clear(); });
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.charLooks, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const kclick = (sel) => q((sel) => { const b = document.querySelector('.twk ' + sel); if (!b) return false; b.click(); return true; }, sel);
const ink = () => q(() => { const c = document.querySelector('.twk canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, sum = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0) { n++; sum += d[i] + d[i + 1] * 3 + d[i + 2]; } return { n: n / (d.length / 4), sum }; });

ok(await q(() => !window.__tw.charLooks.isOpen && window.__tw.charLooks.debug.draws === 0 && !window.__tw.charLooks.debug.idling), 'closed: nothing is drawn and no idle timer runs');
await q(() => { const b = document.querySelector('.twm [data-act="new"]'); b && b.click(); window.__tw.advance(0.2); });
ok(await q(() => window.__tw.charLooks.isOpen), 'a new game opens the maker (isOpen is the signal the guided first hour waits on)');
const cv = await q(() => { const c = document.querySelector('.twk canvas'); return [c.width, c.height]; });
ok(cv[0] >= 540 && cv[1] >= 705, 'the picture is 360 x 470 CSS px (was 280 x 400)', cv);
const i0 = await ink();
ok(i0.n > 0.05 && i0.n < 0.7, 'the picture shows a figure', i0.n.toFixed(3));

// swatches and hair pictures
ok(await kclick('[data-act="tab"][data-t="face"]'), 'tab: Face and hair');
const f = await q(() => ({ cam: window.__tw.charLooks.debug.preview().face, th: [...document.querySelectorAll('.twk-th img')].map((i) => i.src.length), sw: document.querySelectorAll('.twk-sw').length, camBtn: document.querySelector('[data-act="cam"]').textContent }));
ok(f.cam === true && /Whole figure/.test(f.camBtn), 'the Face and hair tab brings the face camera in', f);
ok(f.th.length === LOOK_TABLE.hairStyles.length && f.th.every((n) => n > 500), `each of the ${LOOK_TABLE.hairStyles.length} hair styles has a small picture`, f.th);
ok(f.sw >= 13, 'colour swatches for hair and eyes', f.sw);
const iFace = await ink();
ok(iFace.n > i0.n * 1.4, 'the face camera fills the picture with the head', [i0.n.toFixed(3), iFace.n.toFixed(3)]);
ok(await kclick('[data-act="cam"]'), 'Whole figure button');
ok(await q(() => window.__tw.charLooks.debug.preview().face === false), 'the button goes back to the whole figure');
ok(await kclick('[data-act="tab"][data-t="body"]') && await q(() => window.__tw.charLooks.debug.preview().face === false), 'the Body tab shows the whole figure');
ok(await kclick('[data-act="tab"][data-t="face"]') && await q(() => window.__tw.charLooks.debug.preview().face === true), 'and the face tab goes back to the face');

// the idle: about 4 frames a second while open
const d0 = await q(() => window.__tw.charLooks.debug.draws); await wait(2000); const d1 = await q(() => window.__tw.charLooks.debug.draws);
ok(d1 - d0 >= 4 && d1 - d0 <= 10, 'the idle draws about 4 frames a second while open', d1 - d0);
const a = await ink(); await wait(1500); const b = await ink();
console.log('info  the picture ink over 1.5 s of idle (a change means it moves):', a.sum, b.sum);

// Randomise
const before = await q(() => JSON.stringify(window.__tw.charLooks.debug.draft)); let changed = 0;
for (let k = 0; k < 6; k++) { await kclick('[data-act="random"]'); if (await q(() => JSON.stringify(window.__tw.charLooks.debug.draft)) !== before) changed++; }
ok(changed >= 5, 'Randomise changes the look', changed);
const rl = await q(async () => { const m = await import('./looks-char.js'); const c = window.__tw.state.g.char, d = window.__tw.charLooks.debug.draft; return { clean: JSON.stringify(m.cleanLook(d, c)) === JSON.stringify(d), d }; });
ok(rl.clean, 'a random look is a valid look that you own', rl.d);

// open to close: the idle stops
ok(await kclick('[data-act="done"]'), 'Set sail');
const c0 = await q(() => window.__tw.charLooks.debug.draws); await wait(1200); const c1 = await q(() => window.__tw.charLooks.debug.draws);
ok(!(await q(() => window.__tw.charLooks.isOpen)) && c1 === c0 && await q(() => !window.__tw.charLooks.debug.idling), 'closed: not drawn at all, the timer is gone', [c0, c1]);
// reopen from the sea chest keeps working
await q(() => window.__tw.charLooks.open('chest')); await wait(600);
ok(await q(() => window.__tw.charLooks.isOpen && window.__tw.charLooks.debug.idling), 'the sea chest reopens it and the idle starts again');
await q(() => window.__tw.charLooks.close()); ok(await q(() => !window.__tw.charLooks.isOpen && !window.__tw.charLooks.debug.idling), 'closing it stops the idle');
ok(h.errors.length === 0, 'no console errors', h.errors.slice(0, 3));
await h.close();
console.log(fails.length ? 'FAILED: ' + fails.length : 'ALL OK'); process.exit(fails.length ? 1 : 0);

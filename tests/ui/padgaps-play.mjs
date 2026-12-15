// Controller gaps in the browser, one short check each (Phase 10, wave 2):
// node --import ./tests/zone/on-index.mjs tests/ui/padgaps-play.mjs
// A made-up controller (navigator.getGamepads is replaced) rebinds a button in Settings, flies photo mode, and types a boat name.
import { open } from '../dive/harness.mjs';
const h = await open('index.html', 'play=1&mute=1', { width: 1280, height: 720 });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const { page } = h;
page.setDefaultTimeout(240000);
await page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.controlsSettings, null, { timeout: 180000 });
await h.ev(() => {
  localStorage.removeItem('tidewright.padbinds.v1');
  const tw = window.__tw; tw.noRender = true;
  const names = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'];
  const P = { connected: true, index: 0, id: 'Test pad', mapping: 'standard', axes: [0, 0, 0, 0], buttons: names.map(() => ({ pressed: false, value: 0 })) };
  window.__pad = { P, names, hold(list, tr = {}) { P.buttons.forEach((b, i) => { const on = list.includes(names[i]); b.pressed = on; b.value = tr[names[i]] ?? (on ? 1 : 0); }); }, axes(a) { P.axes = a; } };
  navigator.getGamepads = () => [P];
  tw.advance(0.1);
});
const adv = (t = 0.1, n = 1) => h.ev(({ t, n }) => { for (let i = 0; i < n; i++) window.__tw.advance(t); }, { t, n });
const press = async (list, tr) => { await h.ev(({ list, tr }) => window.__pad.hold(list, tr), { list, tr }); await adv(0.05); await h.ev(() => window.__pad.hold([])); await adv(0.05); };

// 1. rebinding
await h.ev(() => { window.__tw.settings.setOpen(true); });
await adv(0.1, 3);
ok('the Controller section lists rows', await h.ev(() => document.querySelectorAll('#twsetPad .twpad-binds .twset-key').length > 20));
await h.ev(() => document.querySelector('#twsetPad button[data-pid="interact"]').click());
await adv(0.05, 2);
ok('the row waits for a button', await h.ev(() => document.querySelector('#twsetPad button[data-pid="interact"]').textContent === 'Press a button'));
await press(['B']);
await adv(0.05, 2);
const r1 = await h.ev(() => ({ i: document.querySelector('#twsetPad button[data-pid="interact"]').textContent, d: document.querySelector('#twsetPad button[data-pid="dive"]').textContent, saved: localStorage.getItem('tidewright.padbinds.v1'), msg: document.querySelector('#twsetPad .twpad-msg').textContent, hint: window.__tw.gamepad.binds.label('interact') }));
ok('B is now interact, dive moved to X, saved', r1.i === 'B' && r1.d === 'X' && /interact/.test(r1.saved || '') , JSON.stringify(r1));
await h.ev(() => { window.__tw.settings.setOpen(false); });
await adv(0.1, 3);

// 2. photo mode
await h.ev(() => { window.__tw.photoMode.enter('key'); });
await adv(0.1, 3);
const p0 = await h.ev(() => ({ ...window.__tw.photoMode.camera.pos }));
await h.ev(() => window.__pad.axes([0, -1, 0, 0]));
await adv(0.05, 20);
await h.ev(() => window.__pad.axes([0, 0, 0, 0]));
const p1 = await h.ev(() => ({ ...window.__tw.photoMode.camera.pos }));
ok('left stick up flies the free camera', Math.hypot(p1.x - p0.x, p1.z - p0.z) > 1, JSON.stringify([p0, p1]));
await h.ev(() => window.__pad.hold([], { RT: 1 }));
await adv(0.05, 20);
await h.ev(() => window.__pad.hold([]));
const p2 = await h.ev(() => ({ ...window.__tw.photoMode.camera.pos }));
ok('RT rises', p2.y > p1.y + 0.5, `${p1.y.toFixed(2)} -> ${p2.y.toFixed(2)}`);
const y0 = await h.ev(() => window.__tw.photoMode.camera.yaw);
await h.ev(() => window.__pad.axes([0, 0, 1, 0]));
await adv(0.05, 10);
await h.ev(() => window.__pad.axes([0, 0, 0, 0]));
ok('right stick looks', await h.ev((y0) => Math.abs(window.__tw.photoMode.camera.yaw - y0) > 0.1, y0));
await adv(0.05, 5);
await press(['B']);
await adv(0.1, 3);
ok('B leaves photo mode', await h.ev(() => !window.__tw.photoMode.on));

// 3. typing a name
await h.ev(() => { const i = document.createElement('input'); i.type = 'text'; i.maxLength = 16; i.id = 'padTest'; i.setAttribute('aria-label', 'Boat name'); document.body.appendChild(i); i.focus(); window.__tw.menu.open && window.__tw.menu.open(); });
await adv(0.1, 3);
await h.ev(() => document.getElementById('padTest').focus());
await press(['A']);
await adv(0.05, 2);
ok('A on a text field opens the letter picker', await h.ev(() => !!document.querySelector('.twpt')));
await press(['A']);                         // types A
await press(['D-pad right']); await press(['A']);   // b
await press(['D-pad down']); await press(['A']);    // small letter in the next row
const typed = await h.ev(() => document.querySelector('.twpt .txt').textContent);
ok('letters are typed', /^Ab[a-z]/.test(typed), typed);
await h.ev(() => { const p = window.__tw.gamepad.picker; p.picker.goto(4, 3); });
await press(['A']);
await adv(0.05, 2);
const v = await h.ev(() => ({ v: document.getElementById('padTest').value, open: !!document.querySelector('.twpt') }));
ok('Done puts the name in the field and closes the picker', v.v.length >= 3 && !v.open, JSON.stringify(v));
ok('no console errors', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
await h.browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

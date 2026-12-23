// Settings, Controller: Vibration. On by default, the switch stops every shake, and the choice is kept.
//   node --import ./tests/zone/on-index.mjs tests/ui/vibration.mjs   (browser)
import { open } from '../zone/harness.mjs';
let fails = 0; const ok = (n, c, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${d ? '  ' + d : ''}`); if (!c) fails++; };
const h = await open('index.html', 'play=1&mute=1', { width: 1280, height: 720 });
const r = await h.ev(async () => {
  const { rumble } = await import('./rumble.js'), C = await import('./controls-settings.js'), o = {}; let n = 0;
  const pad = { connected: true, vibrationActuator: { playEffect: () => { n++; return Promise.resolve('complete'); } } };
  navigator.getGamepads = () => [pad]; navigator.vibrate = () => { n++; return true; };
  window.matchMedia = ((m) => (q) => (/coarse/.test(q) ? { matches: true, addEventListener() {}, addListener() {} } : m.call(window, q)))(window.matchMedia);
  const el = document.querySelector('#twsetVibe'); o.row = !!el; o.on = el && el.checked; o.label = document.querySelector('label[for=twsetVibe]')?.textContent;
  const wait = () => new Promise((f) => setTimeout(f, 90));
  await wait(); rumble('hook'); await wait(); o.shaken = n;
  el.checked = false; el.dispatchEvent(new Event('change')); n = 0; await wait(); rumble('hook'); await wait(); o.off = n; o.flag = C.vibrationOn();
  o.kept = C.readAccess().vibration;
  el.checked = true; el.dispatchEvent(new Event('change')); await wait(); rumble('hook'); await wait(); o.again = n; o.kept2 = C.readAccess().vibration;
  return o;
});
ok('the row is in Settings and on by default', r.row && r.on && r.label === 'Vibration', JSON.stringify(r));
ok('it shakes while on', r.shaken === 1); ok('it never shakes while off', r.off === 0 && r.flag === false);
ok('the choice is kept', r.kept === false && r.kept2 === true); ok('on again', r.again === 1);
ok('no console errors', !h.errors.filter((e) => !/404/.test(e)).length, h.errors.slice(0, 2).join(' | '));
await h.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

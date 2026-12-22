// The button click and a friend's footsteps (sfx.js), on a stand-in AudioContext:
//   node --import ./tests/zone/on-index.mjs tests/audio/clicks-node.mjs
import { makeFakeCtx } from './fakectx.mjs';
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const c = makeFakeCtx(), listeners = [];
globalThis.window = { addEventListener: (type, fn) => listeners.push([type, fn]) };
globalThis.AudioContext = function () { return c; };
const realInterval = globalThis.setInterval; globalThis.setInterval = () => 1;   // (audio.js's underwater poll)
const { audio } = await import('../../audio.js');
const { sfx } = await import('../../sfx.js');
globalThis.setInterval = realInterval;
audio.ensure();
const sources = () => (c.count.osc || 0) + (c.count.buffer || 0);
const clicks = listeners.filter((l) => l[0] === 'click').map((l) => l[1]);
const press = (button) => { c.currentTime += 1; const before = sources(); for (const fn of clicks) fn({ target: { closest: () => button } }); return sources() - before; };
ok('a button in a shop or menu ticks', press({ disabled: false }) > 0);
ok('a greyed out button and a click elsewhere are silent', press({ disabled: true }) === 0 && press(null) === 0);
const step = (far) => { c.currentTime += 1; const before = sources(); sfx.step('wood', 0.8, far); return sources() - before; };
ok('a friend beside you is heard walking, one out of earshot is not', step({ who: 'a', near: 0.9 }) > 0 && step({ who: 'a', near: 0 }) === 0);
c.currentTime += 1; let n = sources(); sfx.step('wood', 0.8); sfx.step('wood', 0.8, { who: 'b', near: 1 });
ok('a friend\'s step does not use up yours', sources() - n === 6, String(sources() - n));
ok('no Web Audio misuse', c.errors.length === 0, c.errors[0]);
process.exit(fails ? 1 : 0);

// Controller support (gamepad.js), node only: the pure mapper with a made-up pad. Buttons send their actions (and LB's second
// set), releases match their presses, triggers press the mouse buttons past a threshold, the left stick holds the move keys
// with hysteresis, the right stick turns the view with a dead zone, LB + right stick is the wheel, menus get arrows with
// repeat, Enter/Esc/focus moves, and opening a menu lets go of everything held. Also the hint labels for the buttons.
// node tests/ui/gamepad.mjs
import { createPadMapper, BUTTONS, LAYOUT, PAD, padLabels } from '../../gamepad.js';
import { ACTIONS, setPadLabels, setDevice, hintKey } from '../../controls-settings.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const pad = (held = [], axes = [0, 0, 0, 0], tr = {}) => ({
  buttons: BUTTONS.map((b, i) => (i === 6 || i === 7 ? { pressed: false, value: tr[b] ?? (held.includes(b) ? 1 : 0) } : { pressed: held.includes(b), value: held.includes(b) ? 1 : 0 })),
  axes,
});
const fmt = (evs) => evs.map((e) => e.t === 'action' ? `${e.id}${e.down ? '+' : '-'}` : e.t === 'mouse' ? `m${e.button}${e.down ? '+' : '-'}` : e.t === 'key' ? `${e.code}${e.down ? '+' : '-'}` : e.t === 'menu' ? e.what : e.t === 'wheel' ? `wheel${e.dy}` : e.t).join(' ');
const dt = 1 / 60;

// the table
const ids = new Set(ACTIONS.map((a) => a.id).concat(['tool', 'use', 'aim']));
const all = Object.values(LAYOUT).flat().filter(Boolean);
ok('every button in the layout is a standard button', Object.keys(LAYOUT).every((b) => BUTTONS.includes(b)));
ok('every action in the layout exists', all.every((id) => ids.has(id)), all.filter((id) => !ids.has(id)).join());
ok('no action is on two buttons', new Set(all).size === all.length);
const missing = ['jump', 'dive', 'interact', 'anchor', 'reef', 'oars', 'sailGroup', 'pump', 'bait', 'gaff', 'release', 'light', 'bag', 'map', 'journal', 'pause', 'sprint', 'tool', 'use', 'aim'].filter((id) => !all.includes(id));
ok('the actions play needs are all on the pad', missing.length === 0, missing.join());

let M = createPadMapper();
ok('nothing held, sticks centred: nothing sent', M.step(dt, pad(), false).events.length === 0 && M.step(dt, pad(), false).touched === false);
let r = M.step(dt, pad(['X']), false);
ok('X sends interact down, and counts as using the pad', fmt(r.events) === 'interact+' && r.touched);
ok('held: nothing more', fmt(M.step(dt, pad(['X']), false).events) === '');
ok('let go: interact up', fmt(M.step(dt, pad(), false).events) === 'interact-');
ok('LB + X: the second set (pump), LB alone sends nothing', fmt(M.step(dt, pad(['LB']), false).events) === '' && fmt(M.step(dt, pad(['LB', 'X']), false).events) === 'pump+');
ok('let go of LB first: X still lets go of what it pressed (pump)', fmt(M.step(dt, pad(['X']), false).events) === '' && fmt(M.step(dt, pad(), false).events) === 'pump-');
ok('Y chooses the next tool (down only)', fmt(M.step(dt, pad(['Y']), false).events) === 'tool+' && fmt(M.step(dt, pad(), false).events) === '');
ok('D-pad up: the anchor', fmt(M.step(dt, pad(['D-pad up']), false).events) === 'anchor+' && fmt(M.step(dt, pad(), false).events) === 'anchor-');

// triggers
ok('RT under the threshold: nothing', fmt(M.step(dt, pad([], undefined, { RT: PAD.triggerOn - 0.05 }), false).events) === '');
ok('RT past it: the left mouse button', fmt(M.step(dt, pad([], undefined, { RT: PAD.triggerOn + 0.05 }), false).events) === 'm0+');
ok('RT eased back but above the let-go point: still down', fmt(M.step(dt, pad([], undefined, { RT: PAD.triggerOff + 0.05 }), false).events) === '');
ok('RT below the let-go point: up', fmt(M.step(dt, pad([], undefined, { RT: PAD.triggerOff - 0.05 }), false).events) === 'm0-');
ok('LT: the right mouse button (aim)', fmt(M.step(dt, pad([], undefined, { LT: 1 }), false).events) === 'm2+' && fmt(M.step(dt, pad(), false).events) === 'm2-');

// left stick
ok('left stick in the dead band: no move', fmt(M.step(dt, pad([], [0, -0.4, 0, 0]), false).events) === '');
ok('left stick forward: forward down', fmt(M.step(dt, pad([], [0, -0.8, 0, 0]), false).events) === 'forward+');
ok('eased to between the two thresholds: still held', fmt(M.step(dt, pad([], [0, -0.35, 0, 0]), false).events) === '');
ok('back under the let-go point: forward up', fmt(M.step(dt, pad([], [0, -0.2, 0, 0]), false).events) === 'forward-');
ok('diagonal: forward and right', fmt(M.step(dt, pad([], [0.7, -0.7, 0, 0]), false).events) === 'forward+ right+' && fmt(M.step(dt, pad(), false).events) === 'forward- right-');

// right stick
r = M.step(dt, pad([], [0, 0, 0.15, 0.1]), false);
ok('right stick in the dead zone: no look, not counted as use', r.events.length === 0 && r.touched === false);
{ const R = createPadMapper(); const a = R.step(dt, pad([], [0, 0, 0.6, 0]), false), b = R.step(dt, pad([], [0, 0, 0.6, 0]), false), c = R.step(dt, pad(['A']), false), d = R.step(dt, pad(['A']), false);
  ok('a stick resting off centre, or a button held, counts as picking up the pad once (no flapping back from the keyboard)', a.touched && !b.touched && c.touched && !d.touched); }
{ const R = createPadMapper(); const t = [0.24, 0.2, 0.24, 0.05, 0.24].map((v) => R.step(dt, pad([], [0, 0, v, 0]), false).touched);
  ok('a stick drifting at the edge of the dead zone counts once until it comes back near the centre', t.join() === 'true,false,false,false,true'); }
r = M.step(0.5, pad([], [0, 0, 1, 0]), false);
const lk = r.events.find((e) => e.t === 'look');
ok('right stick fully right for half a second: half the full yaw rate, no pitch', lk && Math.abs(lk.yaw - PAD.lookYaw * 0.5) < 1e-9 && Math.abs(lk.pitch) < 1e-12, JSON.stringify(lk));
r = M.step(1, pad([], [0, 0, 0, -1]), false);
ok('right stick up looks up (pitch < 0, as moving the mouse up)', r.events[0].pitch < 0 && Math.abs(r.events[0].pitch + PAD.lookPitch) < 1e-9);
const small = M.step(1, pad([], [0, 0, 0.4, 0]), false).events[0].yaw;
ok('fine near the centre: 0.4 of the stick turns much less than 0.4 of the rate', small > 0 && small < 0.4 * PAD.lookYaw * 0.6, String(small));
ok('LB + right stick up: one wheel notch now, the next after wheelEvery', fmt(M.step(dt, pad(['LB'], [0, 0, 0, -1]), false).events) === `wheel-${PAD.wheelDelta}` && fmt(M.step(dt, pad(['LB'], [0, 0, 0, -1]), false).events) === '' && fmt(M.step(PAD.wheelEvery, pad(['LB'], [0, 0, 0, -1]), false).events) === `wheel-${PAD.wheelDelta}`);
ok('LB + right stick: no look', !M.step(dt, pad(['LB'], [0, 0, 1, 0]), false).events.some((e) => e.t === 'look'));
M.step(dt, pad(), false);

// menus
M = createPadMapper();
ok('in a menu: A confirms, B is Esc, LB and RB move the focus', fmt(M.step(dt, pad(['A']), true).events) === 'confirm' && fmt(M.step(dt, pad(), true).events) === ''
  && fmt(M.step(dt, pad(['B']), true).events) === 'Escape+' && fmt(M.step(dt, pad(), true).events) === 'Escape-'
  && fmt(M.step(dt, pad(['RB']), true).events) === 'next' && fmt(M.step(dt, pad(['LB']), true).events) === 'prev');
M.step(dt, pad(), true);
ok('in a menu: the D-pad is the arrows, a held direction repeats', fmt(M.step(dt, pad(['D-pad down']), true).events) === 'ArrowDown+'
  && fmt(M.step(PAD.repeatDelay - 0.01, pad(['D-pad down']), true).events) === ''
  && fmt(M.step(0.02, pad(['D-pad down']), true).events) === 'ArrowDown+ ArrowDown-'
  && fmt(M.step(PAD.repeatEvery, pad(['D-pad down']), true).events) === 'ArrowDown+ ArrowDown-'
  && fmt(M.step(dt, pad(), true).events) === 'ArrowDown-');
ok('in a menu: the left stick is the arrows too (a press, then repeats while held)', fmt(M.step(dt, pad([], [0.9, 0, 0, 0]), true).events) === 'ArrowRight+ ArrowRight-'
  && fmt(M.step(PAD.repeatDelay, pad([], [0.9, 0, 0, 0]), true).events) === 'ArrowRight+ ArrowRight-' && fmt(M.step(dt, pad(), true).events) === '');
ok('in a menu: no look, no move keys', M.step(1, pad([], [0, 0, 1, 1]), true).events.length === 0);
ok('in a menu: Menu is Esc too', fmt(M.step(dt, pad(['Menu']), true).events) === 'Escape+' && fmt(M.step(dt, pad(), true).events) === 'Escape-');

// a menu opening lets go of everything held for play (so nothing sticks), and the other way round
M = createPadMapper();
M.step(dt, pad(['LS'], [0, -1, 0, 0], { RT: 1 }), false);
r = M.step(dt, pad(['LS'], [0, -1, 0, 0], { RT: 1 }), true);
ok('a menu opens while running forward and holding RT: all three let go, nothing new sent', fmt(r.events).split(' ').sort().join(' ') === 'forward- m0- sprint-', fmt(r.events));
ok('the menu closes with B still down (it closed the menu): no dive until B is let go and pressed again', (M.step(dt, pad(['B']), true), M.step(dt, pad(['B']), true), fmt(M.step(dt, pad(['B']), false).events)) === 'Escape-'
  && fmt(M.step(dt, pad(['B']), false).events) === '' && fmt(M.step(dt, pad(), false).events) === '' && fmt(M.step(dt, pad(['B']), false).events) === 'dive+');
M.step(dt, pad(), false);
ok('the stick held through a menu opening sends no arrow until it comes back to the centre', (M.step(dt, pad([], [0, -1, 0, 0]), false), fmt(M.step(dt, pad([], [0, -1, 0, 0]), true).events)) === 'forward-'
  && fmt(M.step(dt, pad([], [0, -1, 0, 0]), true).events) === '' && fmt(M.step(dt, pad(), true).events) === '' && fmt(M.step(dt, pad([], [0, -1, 0, 0]), true).events) === 'ArrowUp+ ArrowUp-');
ok('the pad is gone: everything held is let go', (M.step(dt, pad(), false), M.step(dt, pad(['X']), false), fmt(M.step(dt, null, false).events)).includes('interact-'));

// hint labels
const L = padLabels();
ok('labels: one button, LB+ for the second set, the left stick for moving', L.interact === 'X' && L.release === 'LB+A' && L.forward === 'Left stick' && L.use === 'RT' && L.tool === 'Y');
setPadLabels(L); setDevice('pad');
ok('hints on a controller: E shows X, Space shows A, Left mouse shows RT, H shows LB+Menu', hintKey('E') === 'X' && hintKey('Space') === 'A' && hintKey('Left mouse') === 'RT' && hintKey('H') === 'LB+Menu');
setDevice('keys');
ok('hints on the keyboard again: E', hintKey('E') === 'E');

console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

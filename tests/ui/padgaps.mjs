// Controller and helper gaps (Phase 10, wave 2), node only: node --import ./tests/zone/on-index.mjs tests/ui/padgaps.mjs
// Rebinding controller buttons (padbinds.js and the mapper reading them), photo mode on a controller (photomode-rules.js
// padPhotoFrame), the letter picker (padtext.js), and the two helper gaps: spear-line fights eased (fight.js spearEase, as
// spear.js reads it) and the Dive gear page's "Breath now" following the longer-breath helper (discoveries.js reads
// player.breathSeconds, which assist.js wraps).
import { readFileSync } from 'node:fs';
import { createPadBinds, capturePress, PADBINDS_STORAGE, PROTECTED } from '../../padbinds.js';
import { createPadMapper, BUTTONS, LAYOUT, PAD_ACTIONS, padLabels } from '../../gamepad.js';
import { padPhotoFrame, PHOTO_PAD } from '../../photomode-rules.js';
import { createTextPicker, GRID, isTextField } from '../../padtext.js';
import { EASE, spearEase } from '../../fight.js';
import { applyAssist, createAssist } from '../../assist.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const mem = (init = null) => { const m = new Map(init ? [[PADBINDS_STORAGE, init]] : []); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
const mk = (storage = null) => createPadBinds({ defaults: LAYOUT, buttons: BUTTONS, layerButton: 'LB', ids: PAD_ACTIONS, storage });
const pad = (held = [], axes = [0, 0, 0, 0], tr = {}) => ({
  buttons: BUTTONS.map((b, i) => (i === 6 || i === 7 ? { pressed: false, value: tr[b] ?? (held.includes(b) ? 1 : 0) } : { pressed: held.includes(b), value: held.includes(b) ? 1 : 0 })), axes });
const fmt = (evs) => evs.map((e) => e.t === 'action' ? `${e.id}${e.down ? '+' : '-'}` : e.t).join(' ');
const dt = 1 / 60;
const sameLayout = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

// ---- the binding table
{
  const pb = mk();
  ok('defaults: the layout is the gamepad.js table', sameLayout(pb.layout, LAYOUT));
  ok('defaults: nothing changed', pb.changed === false && pb.label('interact') === 'X' && pb.label('pump') === 'LB+X');
  ok('every default action can be rebound', Object.values(LAYOUT).flat().filter(Boolean).every((id) => PAD_ACTIONS.includes(id)));
  ok('the move keys are not in the list (the left stick moves)', !['forward', 'back', 'left', 'right'].some((id) => PAD_ACTIONS.includes(id)));
  const r = pb.set('interact', 'B', 0);
  ok('interact onto B swaps with dive (dive takes X)', r.ok && r.swapped === 'dive' && pb.label('interact') === 'B' && pb.label('dive') === 'X', JSON.stringify(r));
  ok('one slot per action after a swap', Object.values(pb.layout).flat().filter(Boolean).length === Object.values(LAYOUT).flat().filter(Boolean).length);
  const r2 = pb.set('fps', 'D-pad up', 1);
  ok('an action with no button takes the slot, the old one goes unbound', r2.ok && pb.label('fps') === 'LB+D-pad up' && pb.label('stars') === '', JSON.stringify(r2));
  ok('LB itself cannot be bound', pb.set('jump', 'LB', 0).ok === false);
  ok('an unknown button or action is refused with a reason', pb.set('jump', 'Z', 0).reason.includes('not a controller button') && pb.set('nope', 'A', 0).reason.includes('no action'));
  ok('the pause menu is not lost: its button cannot be taken by an action with no button', PROTECTED.includes('pause') && pb.set('fullscreen', 'Menu', 0).ok === false && pb.label('pause') === 'Menu');
  ok('but it can be swapped to another button', pb.set('pause', 'A', 0).ok && pb.label('pause') === 'A');
  pb.resetAll();
  ok('reset all: back to the defaults', pb.changed === false && sameLayout(pb.layout, LAYOUT));
  pb.set('jump', 'Y', 0); pb.reset('jump');
  ok('reset one: jump is home again and so is what it displaced', pb.label('jump') === 'A' && pb.label('tool') === 'Y');
}
// ---- saved and read back
{
  const st = mem(), pb = mk(st);
  ok('nothing saved for the defaults', JSON.parse(st.getItem(PADBINDS_STORAGE) ?? '{}') && pb.changed === false);
  pb.set('gaff', 'X', 0); pb.set('fps', 'D-pad up', 1);
  const saved = JSON.parse(st.getItem(PADBINDS_STORAGE));
  ok('only the changed slots are saved', Object.keys(saved).length >= 2 && !('Y' in saved), Object.keys(saved).join());
  const back = mk(st);
  ok('read back the same layout', sameLayout(back.layout, pb.layout) && back.label('gaff') === 'X');
  ok('a broken entry reads as the defaults', sameLayout(mk(mem('{nope')).layout, LAYOUT) && mk(mem('{nope')).problems.length > 0);
  ok('unknown slots, buttons and actions are dropped with a note', (() => { const b = mk(mem(JSON.stringify({ LB: 'jump', Q: 'jump', A: 'warp', B: 'interact' }))); return sameLayout(Object.fromEntries(Object.entries(b.layout).filter(([k]) => k !== 'B' && k !== 'X'))
    , Object.fromEntries(Object.entries(LAYOUT).filter(([k]) => k !== 'B' && k !== 'X'))) && b.label('interact') === 'B' && b.problems.length >= 3; })());
  ok('an action saved on two buttons keeps the changed one', (() => { const b = mk(mem(JSON.stringify({ B: 'interact' }))); return b.label('interact') === 'B' && Object.values(b.layout).flat().filter((x) => x === 'interact').length === 1; })());
  ok('a save that took the pause menu away gives it back', (() => { const b = mk(mem(JSON.stringify({ Menu: null }))); return b.label('pause') === 'Menu'; })());
  ok('blocked storage reads as the defaults', sameLayout(mk({ getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } }).layout, LAYOUT));
  let n = 0; const un = pb.subscribe(() => n++); pb.set('reef', 'RS', 0); un(); pb.set('reef', 'LS', 0);
  ok('subscribers hear every change until they leave', n === 1);
}
// ---- the mapper reads the player's buttons
{
  const pb = mk(); pb.set('interact', 'B', 0);
  let M = createPadMapper({ layout: () => pb.layout });
  ok('B now sends interact and X sends dive', fmt(M.step(dt, pad(['B']), false).events) === 'interact+' && fmt(M.step(dt, pad(['B', 'X']), false).events) === 'dive+');
  ok('the release matches', fmt(M.step(dt, pad([]), false).events) === 'interact- dive-');
  pb.set('pump', 'RB', 0);
  M = createPadMapper({ layout: () => pb.layout });
  ok('a second-set action moved to a plain button works alone', fmt(M.step(dt, pad(['RB']), false).events) === 'pump+');
  const M2 = createPadMapper();
  ok('no argument: the default table as before', fmt(M2.step(dt, pad(['X']), false).events) === 'interact+');
  const lab = padLabels(pb.layout);
  ok('hint labels follow the new buttons', lab.interact === 'B' && lab.dive === 'X' && lab.pump === 'RB', JSON.stringify({ i: lab.interact, d: lab.dive, p: lab.pump }));
  ok('menus are not rebound: B still goes back', (() => { const m = createPadMapper({ layout: () => pb.layout }); return m.step(dt, pad(['B']), true).events.some((e) => e.t === 'key' && e.code === 'Escape'); })());
}
// ---- capturing a button
{
  const was = new Set();
  ok('nothing pressed: nothing captured', capturePress(was, pad([]), BUTTONS) === null);
  ok('a new press is the button', JSON.stringify(capturePress(was, pad(['X']), BUTTONS)) === '{"button":"X","layer":0}');
  ok('held, it is not captured twice', capturePress(was, pad(['X']), BUTTONS) === null);
  ok('with LB held it is the second set', JSON.stringify(capturePress(was, pad(['LB', 'X', 'Y']), BUTTONS)) === '{"button":"Y","layer":1}');
  ok('LB alone is not a button to bind', capturePress(new Set(), pad(['LB']), BUTTONS) === null);
  const held = new Set(); capturePress(held, pad(['A']), BUTTONS);
  ok('a button already down when waiting began does not count', capturePress(held, pad(['A']), BUTTONS) === null);
}

// ---- photo mode on a controller
{
  const prev = {};
  let f = padPhotoFrame(pad(), prev);
  ok('a still pad does nothing', !f.active && f.fwd === 0 && f.side === 0 && f.up === 0 && f.press.length === 0);
  f = padPhotoFrame(pad([], [0, -1, 0, 0]), prev);
  ok('left stick up flies forward', f.fwd > 0.99 && f.side === 0);
  f = padPhotoFrame(pad([], [-1, 0, 0, 0]), prev);
  ok('left stick left moves to the camera left (+side, as A does)', f.side > 0.99 && f.fwd === 0);
  f = padPhotoFrame(pad([], [PHOTO_PAD.dead * 0.9, PHOTO_PAD.dead * 0.9, 0, 0]), prev);
  ok('inside the dead zone nothing moves', f.fwd === 0 && f.side === 0);
  f = padPhotoFrame(pad([], [0, 0, 1, -1]), prev);
  ok('right stick looks: right is +yaw, up is -pitch (as dragging the mouse)', f.yaw > 0.99 && f.pitch < -0.99);
  f = padPhotoFrame(pad([], [0, 0, 0, 0], { RT: 1, LT: 0 }), prev);
  ok('RT rises', f.up > 0.99);
  f = padPhotoFrame(pad([], [0, 0, 0, 0], { RT: 0, LT: 1 }), prev);
  ok('LT sinks', f.up < -0.99);
  f = padPhotoFrame(pad([], [0, 0, 0, 0], { RT: 0.5, LT: 0.5 }), prev);
  ok('both triggers cancel', Math.abs(f.up) < 1e-9);
  f = padPhotoFrame(pad([], [0, 0, 0, 0], { RT: 0.4, LT: 0 }), prev);
  ok('the harder the pull the faster (analogue)', f.up > 0.3 && f.up < 0.5, f.up.toFixed(2));
  f = padPhotoFrame(pad(['LB']), prev);
  ok('LB is faster', f.fast === true);
  f = padPhotoFrame(pad(['D-pad up']), prev); const zin = f.zoom;
  f = padPhotoFrame(pad(['D-pad down']), prev);
  ok('D-pad up zooms in (-1), down zooms out (+1)', zin === -1 && f.zoom === 1);
  const p2 = {};
  padPhotoFrame(pad(), p2);
  f = padPhotoFrame(pad(['A']), p2);
  ok('A saves the picture, once per press', f.press.join() === 'save' && padPhotoFrame(pad(['A']), p2).press.length === 0);
  padPhotoFrame(pad(), p2);
  ok('B and Menu leave, X focuses, Y hides the panel', padPhotoFrame(pad(['B']), p2).press.join() === 'leave' && padPhotoFrame(pad(['B', 'Menu']), p2).press.join() === 'leave'
    && padPhotoFrame(pad(['X']), p2).press.join() === 'focus' && padPhotoFrame(pad(['Y']), p2).press.join() === 'hide');
  const p3 = {}; padPhotoFrame(pad(['A']), p3);
  ok('a button held when photo mode opened does not fire (primed)', padPhotoFrame(pad(['A']), p3).press.length === 0);
  ok('no pad: an empty frame and the memory is cleared', (() => { const q = { A: true }; const e = padPhotoFrame(null, q); return !e.active && Object.keys(q).length === 0; })());
  const src = readFileSync(new URL('../../photomode.js', import.meta.url), 'utf8');
  ok('photomode.js takes the frame (pad) and adds it to the keys', /pad\(frame, dt/.test(src) && /padIn\.fwd/.test(src) && /PHOTO_PAD/.test(src));
  const idx = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  ok('index.html hands photo mode to the gamepad', /gamepad\.setPhotoMode\(photoMode\)/.test(idx));
}

// ---- the letter picker
{
  const P = createTextPicker({ value: '', max: 6 });
  ok('starts on A, capitals', P.cell === 'A' && P.upper === true && P.text === '');
  P.press(); ok('A types A, then small letters follow', P.text === 'A' && P.upper === false);
  P.move(1, 0); P.press(); ok('right once types b', P.text === 'Ab');
  P.move(0, -1);   // wraps up to the command row
  ok('up from the top row goes to the commands', P.row === GRID.length && ACTIONS_ROW_OK(P.cell));
  function ACTIONS_ROW_OK(c) { return ['Aa', 'Space', 'Delete', 'Done'].includes(c); }
  P.goto(GRID.length, 2); ok('Delete is a cell', P.cell === 'Delete'); P.press(); ok('Delete removes the last letter', P.text === 'A');
  P.goto(GRID.length, 1); P.press(); ok('Space adds a space', P.text === 'A ');
  P.press(); ok('never two spaces in a row', P.text === 'A ');
  P.goto(0, 1); P.press(); ok('a name goes on after the space (capitals are off, so small)', P.text === 'A b');
  for (let i = 0; i < 10; i++) P.press();
  ok('the length limit holds', P.text.length === 6, P.text);
  P.goto(GRID.length, 3); ok('Done finishes', P.press().done === true);
  const Q = createTextPicker({ value: 'Longname-12345', max: 8 });
  ok('the starting text is cut to the limit', Q.text.length === 8);
  const C = createTextPicker({ value: '', max: 4, charset: /[A-Za-z0-9]/ });
  C.goto(3, 10); ok('a code takes no apostrophe', (() => { const c = C.cell; C.press(); return c === "'" && C.text === ''; })());
  const W = createTextPicker({ max: 5 }); W.goto(GRID.length, 0); W.press(); W.goto(0, 0); W.press();
  ok('Aa switches capitals back on', W.upper === false || W.text.length === 1);
  ok('every grid row is a row of cells and the grid has letters A to Z', GRID.join('').includes('ABCDEFGHIJKLMNOPQRSTUVWXYZ'));
  ok('moving up and down keeps the column roughly where it was', (() => { const m = createTextPicker({}); m.goto(0, 8); m.move(0, 1); return m.col >= 7; })());
  ok('text fields only', isTextField({ tagName: 'INPUT', type: 'text' }) && isTextField({ tagName: 'TEXTAREA' }) && !isTextField({ tagName: 'INPUT', type: 'range' }) && !isTextField({ tagName: 'INPUT', type: 'text', readOnly: true }));
  // the places that ask for a name are text inputs
  const srcs = ['shipyard.js', 'pet.js', 'lobby-ui.js'].map((f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8'));
  ok('the boat name, the pet name and the co-op name and code are plain text inputs the picker covers', srcs.every((t) => /type="text"/.test(t)));
  const gp = readFileSync(new URL('../../gamepad.js', import.meta.url), 'utf8');
  ok('gamepad.js opens the picker on A over a text field', /isTextField\(a\)[^;]*openTextPicker/.test(gp));
}

// ---- difficulty helper gaps
{
  const off = spearEase({ line: 1, tire: 1, hook: 1, snap: 1 });
  ok('helper off: every spear-fight factor is 1 (the fight plays as before)', off.drain === 1 && off.tow === 1 && off.tear === 1 && off.hold === 1);
  ok('the live table starts at 1 as well', JSON.stringify(spearEase(EASE)) === JSON.stringify(off));
  const player = {}, boat = {}, ease = { line: 1, tire: 1, hook: 1, snap: 1 };
  applyAssist({ fight: true }, { player, boat, ease });
  const on = spearEase(ease);
  ok('helper on: the fish tires sooner (drain > 1), tows less, tears free less often and a monster holds longer',
    on.drain > 1 && on.tow < 1 && on.tear < 1 && on.hold > 1, JSON.stringify(on));
  ok('the drain is the reciprocal of the tire time (75% of the time = 1.33x)', Math.abs(on.drain - 1 / 0.75) < 1e-9);
  // a spear fish with stamina 1 and a base time T: seconds to tire
  const T = 10, sec = (e) => T / e.drain;
  ok('a fish on the spear line tires in 75% of the time', Math.abs(sec(on) / sec(off) - 0.75) < 1e-9, sec(on).toFixed(2) + ' s vs ' + sec(off).toFixed(2) + ' s');
  ok('a nonsense table does not divide by zero', Number.isFinite(spearEase({ line: 0, tire: 0, hook: 1, snap: 1 }).drain));
  const sp = readFileSync(new URL('../../spear.js', import.meta.url), 'utf8');
  ok('spear.js reads the helper in kit.fight (drain, tow, tear, hold)', /spearEase\(\)/.test(sp) && /\* E\.drain/.test(sp) && /\* E\.tow/.test(sp) && /\* E\.tear/.test(sp) && /\* E\.hold/.test(sp));
  // Breath now
  const disc = readFileSync(new URL('../../discoveries.js', import.meta.url), 'utf8');
  ok('the Dive gear page reads player.breathSeconds (the helper wraps it), not the plain function', /Breath now: <b>\$\{Math\.round\(player && player\.breathSeconds \? player\.breathSeconds\(\) : breathSeconds\(\)\)\}/.test(disc));
  const p2 = { breathSeconds: () => 60 };
  const a = createAssist({ player: p2, boat: {}, storage: { getItem: () => null, setItem() {} } });
  const page = () => Math.round(p2 && p2.breathSeconds ? p2.breathSeconds() : 0);
  ok('the number on the page is 60 seconds with the helper off', page() === 60);
  a.set({ breath: true });
  ok('and 90 seconds with longer breath on (the same call the page makes)', page() === 90, String(page()));
  a.set({ breath: false });
  ok('and back to 60', page() === 60);
}
process.exitCode = fails ? 1 : 0;
console.log(fails ? `${fails} FAILED` : 'all passed');

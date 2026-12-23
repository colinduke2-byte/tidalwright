// Key bindings (controls-settings.js), node only: rebinding, clash detection, reset, the remap targets, and a bad or missing
// saved entry falling back to the default key. How the game reads a moved key (isAction, actionCodes, held), hold or toggle,
// and the labels hints show (the chosen key, or the controller button). Also the accessibility options' loader and the safe map markers.
// node --import ./tests/zone/on-index.mjs tests/ui/keybinds.mjs
import { createBindings, ACTIONS, KEYS_STORAGE, ACCESS_STORAGE, HOLD_STORAGE, HOLD_TOGGLE, readAccess, codeLabel, refuseReason, isAction, held, actionCodes, tokensFor, bindings, createHoldToggle, createLatch,
  hintKey, hintFor, kbd, refreshKbd, setDevice, getDevice, setPadLabels, padLabel, SAFE_MARKERS, drawSafeMarker } from '../../controls-settings.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const mem = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };

// the table: one action per default key, every default usable, labels readable
const defs = ACTIONS.map((a) => a.def);
ok('every action has its own default key', new Set(defs).size === defs.length, defs.join(' '));
ok('every default key is a usable key', ACTIONS.every((a) => refuseReason(a.def) === ''), ACTIONS.filter((a) => refuseReason(a.def)).map((a) => a.id).join());
ok('tool key 3 (the camera) can be rebound', ACTIONS.some((a) => a.id === 'camera' && a.def === 'Digit3'));
ok('labels read as keys', codeLabel('KeyX') === 'X' && codeLabel('Digit3') === '3' && codeLabel('ShiftLeft') === 'Shift' && codeLabel('Space') === 'Space' && codeLabel('Slash') === '/');

// fresh: defaults, nothing remapped
let s = mem(); let B = createBindings({ storage: s });
ok('no saved keys: the defaults', B.get('anchor') === 'KeyX' && B.label('anchor') === 'X' && B.problems.length === 0);
ok('no saved keys: no key is remapped', ACTIONS.every((a) => B.targetsFor(a.def) === null) && B.targetsFor('KeyN') === null && B.targetsFor('Escape') === null);
ok('no saved keys: no clashes', B.clashes().length === 0);

// rebinding
let r = B.set('anchor', 'Semicolon');
ok('rebind anchor to ; works and reports no clash', r.ok && r.clashes.length === 0 && B.get('anchor') === 'Semicolon', JSON.stringify(r));
ok('the new key is sent on as the default key', JSON.stringify(B.targetsFor('Semicolon')) === '["KeyX"]');
ok('the old default key is dropped', JSON.stringify(B.targetsFor('KeyX')) === '[]');
ok('the rebind is saved under its own storage key', JSON.parse(s.getItem(KEYS_STORAGE)).anchor === 'Semicolon');
ok('a reload keeps it', createBindings({ storage: s }).get('anchor') === 'Semicolon');
let calls = 0; const off = B.subscribe(() => calls++); B.set('reef', 'KeyR'); off(); B.set('reef', 'KeyR');
ok('subscribers hear a change (and stop when unsubscribed)', calls === 1);

// clash detection
r = B.set('reef', 'KeyE');
ok('a clash is allowed but named', r.ok && r.clashes.length === 1 && r.clashes[0] === 'interact', JSON.stringify(r));
ok('clashes() lists the shared key and both actions', JSON.stringify(B.clashes()) === JSON.stringify([{ code: 'KeyE', ids: ['interact', 'reef'] }]), JSON.stringify(B.clashes()));
ok('a shared key is sent on as both actions', JSON.stringify(B.targetsFor('KeyE')) === '["KeyE","KeyR"]', JSON.stringify(B.targetsFor('KeyE')));
ok('usersOf names who else uses a key', JSON.stringify(B.usersOf('KeyE', 'reef')) === '["interact"]');
// swapping two keys
B.set('map', 'KeyJ'); B.set('journal', 'KeyM');
ok('swapping M and J: each sends the other', JSON.stringify(B.targetsFor('KeyJ')) === '["KeyM"]' && JSON.stringify(B.targetsFor('KeyM')) === '["KeyJ"]');

// refused keys
for (const [code, word] of [['Escape', 'Esc'], ['Tab', 'Tab'], ['ArrowUp', 'arrow'], ['ControlLeft', 'Ctrl'], ['F5', 'F5'], ['MediaPlayPause', 'cannot be used']]) {
  const before = B.get('light'); r = B.set('light', code);
  ok(`${code} is refused with a reason that names it`, !r.ok && r.reason.includes(word) && B.get('light') === before, r.reason);
}
ok('an unknown action is refused', !B.set('fly', 'KeyK').ok);

// reset
B.reset('reef');
ok('reset one action', B.get('reef') === 'KeyR' && B.clashes().length === 0 && !B.isMoved('reef'));
B.resetAll();
ok('reset all: every default back, storage cleared', ACTIONS.every((a) => B.get(a.id) === a.def) && s.getItem(KEYS_STORAGE) === '{}' && createBindings({ storage: s }).get('anchor') === 'KeyX');
ok('rebinding to the default key clears the entry', (B.set('anchor', 'KeyN'), B.set('anchor', 'KeyX'), !B.isMoved('anchor') && JSON.parse(s.getItem(KEYS_STORAGE)).anchor === undefined));

// bad or missing saved entries fall back to the defaults
for (const [name, raw] of [['not JSON', '{oops'], ['an array', '[1,2]'], ['a number', '42'], ['null', 'null'], ['an empty string', '']]) {
  B = createBindings({ storage: mem({ [KEYS_STORAGE]: raw }) });
  ok(`saved keys that are ${name}: all defaults`, ACTIONS.every((a) => B.get(a.id) === a.def), B.problems.join('; '));
}
B = createBindings({ storage: mem({ [KEYS_STORAGE]: JSON.stringify({ anchor: 'KeyN', reef: 'Escape', oars: 42, map: 'NotAKey', fly: 'KeyK', light: 'Semicolon' }) }) });
ok('good entries load beside bad ones', B.get('anchor') === 'KeyN' && B.get('light') === 'Semicolon');
ok('bad entries fall back to the default key', B.get('reef') === 'KeyR' && B.get('oars') === 'KeyO' && B.get('map') === 'KeyM');
ok('each bad entry is reported', B.problems.length === 4, B.problems.join('; '));
const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
B = createBindings({ storage: throwing });
ok('blocked storage: defaults, and a rebind still works for the session', B.get('anchor') === 'KeyX' && B.set('anchor', 'KeyN').ok && B.get('anchor') === 'KeyN');

// how the game reads keys: isAction answers to the player's key; index.html's held-key set holds action tokens (actionCodes)
ok('isAction: the default key and the fixed extras', isAction({ code: 'KeyX' }, 'anchor') && isAction({ code: 'Tab' }, 'bag') && isAction({ code: 'KeyI' }, 'bag') && !isAction({ code: 'KeyN' }, 'anchor'));
ok('held reads a set of tokens, with the fixed extras', held(new Set(['ArrowUp']), 'forward') && held(new Set(['KeyW']), 'forward') && !held(new Set(['KeyS']), 'forward') && !held(null, 'forward'));
ok('actionCodes: a default key stands for its own action; a key that is no action passes as it is', JSON.stringify(actionCodes('KeyX')) === '["KeyX"]' && JSON.stringify(actionCodes('Escape')) === '["Escape"]' && JSON.stringify(actionCodes('ArrowUp')) === '["ArrowUp"]');
bindings.set('anchor', 'Semicolon');
ok('moved: isAction answers to the new key only', isAction({ code: 'Semicolon' }, 'anchor') && !isAction({ code: 'KeyX' }, 'anchor'));
ok('moved: the new key gives the action token, the old key gives nothing', JSON.stringify(actionCodes('Semicolon')) === '["KeyX"]' && JSON.stringify(actionCodes('KeyX')) === '[]');
ok('moved: a held-key set filled from the new key reads as the action', held(new Set(actionCodes('Semicolon')), 'anchor') && !held(new Set(actionCodes('KeyX')), 'anchor'));
bindings.set('map', 'Digit8');
ok('moved: panel keys stay theirs (Digit1 is still the spear and nothing else; Enter passes through)', JSON.stringify(actionCodes('Digit1')) === '["Digit1"]' && JSON.stringify(actionCodes('Enter')) === '["Enter"]');
bindings.set('reef', 'KeyE');
ok('a shared key stands for both actions', JSON.stringify(actionCodes('KeyE').sort()) === '["KeyE","KeyR"]' && isAction({ code: 'KeyE' }, 'reef') && isAction({ code: 'KeyE' }, 'interact'));
bindings.set('forward', 'KeyI'); bindings.set('bag', 'KeyB');
ok('tokensFor keeps a module to its own actions (a telescope turning on the move keys)', JSON.stringify(tokensFor('KeyI', ['forward', 'back'])) === '["KeyW"]' && tokensFor('KeyW', ['forward']).length === 0 && JSON.stringify(tokensFor('ArrowUp', ['forward'])) === '["ArrowUp"]');
ok('hints show the chosen key', hintKey('X') === ';' && hintKey('M') === '8' && hintKey('W') === 'I' && hintKey('Esc') === 'Esc' && hintKey('Left mouse') === 'Left mouse' && hintFor('anchor') === ';');
setPadLabels({ interact: 'X', anchor: 'D-pad up', forward: 'Left stick', use: 'RT', aim: 'LT', bag: 'Y', pause: 'Menu', tool: 'RB' });
ok('on the keyboard, hints keep showing keys', getDevice() === 'keys' && hintKey('E') === 'E' && hintKey('Left mouse') === 'Left mouse');
setDevice('pad');
ok('on a controller, hints show its buttons (mouse buttons and Tab and Esc too)', hintKey('E') === 'X' && hintKey('X') === 'D-pad up' && hintKey('W') === 'Left stick' && hintKey('Left mouse') === 'RT' && hintKey('Right mouse') === 'LT' && hintKey('Tab') === 'Y' && hintKey('Esc') === 'Menu' && padLabel('tool') === 'RB');
ok('on a controller, an action with no button keeps its key', hintKey('H') === 'H' && hintKey('Q') === 'Q');
const shown = [{ dataset: { k: 'E' }, textContent: 'E' }, { dataset: { k: 'H' }, textContent: 'H' }];
ok('kbd writes the live label and remembers which hint it is', kbd('E') === '<kbd data-k="E">X</kbd>' && kbd('"<') === '<kbd data-k="&quot;&lt;">"<</kbd>');
ok('refreshKbd brings hints already on screen up to date', refreshKbd({ querySelectorAll: () => shown }) === 1 && shown[0].textContent === 'X' && shown[1].textContent === 'H' && refreshKbd(null) === 0);
setDevice('keys'); setPadLabels({}); bindings.resetAll();
ok('reset: back to the default keys', isAction({ code: 'KeyX' }, 'anchor') && JSON.stringify(actionCodes('KeyM')) === '["KeyM"]');

// hold or toggle
let hs = mem(); let HT = createHoldToggle({ storage: hs });
ok('hold or toggle: hold everywhere at first', HOLD_TOGGLE.every((h) => !HT.isToggle(h.id)) && HOLD_TOGGLE.map((h) => h.id).join() === 'sprint,dive,pump,aim');
HT.set('sprint', true); HT.set('aim', true);
ok('hold or toggle: a choice is kept under its own storage key and loads again', JSON.parse(hs.getItem(HOLD_STORAGE)).sprint === 'toggle' && createHoldToggle({ storage: hs }).isToggle('aim') && !createHoldToggle({ storage: hs }).isToggle('dive'));
ok('hold or toggle: an unknown action is refused', HT.set('map', true) === false && !HT.isToggle('map'));
ok('hold or toggle: a damaged entry means hold', !createHoldToggle({ storage: mem({ [HOLD_STORAGE]: '{x' }) }).isToggle('sprint'));
// the latch: a toggled key is held from the first press to the second
const L = createLatch((c) => c === 'ShiftLeft');
const seq = (evs) => evs.map(([t, c, r]) => L.step(t, c, !!r)).join(' ');
ok('latch: first press passes, its key-up is kept back (the key stays held)', seq([['keydown', 'ShiftLeft'], ['keydown', 'ShiftLeft', 1], ['keyup', 'ShiftLeft']]) === 'pass swallow swallow');
ok('latch: second press lets it go (one key-up sent), its repeats and key-up are kept back', seq([['keydown', 'ShiftLeft'], ['keydown', 'ShiftLeft', 1], ['keyup', 'ShiftLeft']]) === 'release swallow swallow');
ok('latch: after that the next press holds again', seq([['keydown', 'ShiftLeft']]) === 'pass' && L.latched.join() === 'ShiftLeft');
ok('latch: focus lost lets every held key go', JSON.stringify(L.clear()) === '["ShiftLeft"]' && L.latched.length === 0);
ok('latch: other keys pass untouched', seq([['keydown', 'KeyW'], ['keyup', 'KeyW'], ['keydown', 'KeyE', 1]]) === 'pass pass pass');
ok('latch: a toggle key pressed while a panel is open passes but does not latch', L.step('keydown', 'ShiftLeft', false, false) === 'pass' && L.latched.length === 0 && L.step('keyup', 'ShiftLeft') === 'pass');
ok('latch: once latched, a press in a panel still lets it go', L.step('keydown', 'ShiftLeft') === 'pass' && L.step('keyup', 'ShiftLeft') === 'swallow' && L.step('keydown', 'ShiftLeft', false, false) === 'release' && L.step('keyup', 'ShiftLeft') === 'swallow' && L.latched.length === 0);

// accessibility options
ok('accessibility: missing entry gives the defaults', JSON.stringify(readAccess(mem())) === JSON.stringify({ text: 1, captions: false, markers: 'standard', vibration: true }));
ok('accessibility: a damaged entry gives the defaults', readAccess(mem({ [ACCESS_STORAGE]: '{bad' })).text === 1);
const acc = readAccess(mem({ [ACCESS_STORAGE]: JSON.stringify({ text: 1.25, captions: true, markers: 'safe' }) }));
ok('accessibility: saved values load', acc.text === 1.25 && acc.captions === true && acc.markers === 'safe');
ok('accessibility: out-of-range values are ignored', readAccess(mem({ [ACCESS_STORAGE]: JSON.stringify({ text: 3, captions: 'yes', markers: 'pink' }) })).text === 1);

// safe markers: a different shape or ring for every kind, and the painter draws only what it knows
const sig = Object.values(SAFE_MARKERS).map((m) => m.join('/'));
ok('safe markers: no two kinds look the same', new Set(sig).size === sig.length);
const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
ok('safe markers: draws known kinds, leaves the sea floor shapes alone', drawSafeMarker(ctx, 'market') === true && drawSafeMarker(ctx, 'canyon') === false);

console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

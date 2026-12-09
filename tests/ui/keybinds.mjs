// Key bindings (controls-settings.js), node only: rebinding, clash detection, reset, the remap targets, and a bad or missing
// saved entry falling back to the default key. Also the accessibility options' loader and the safe map markers.
// node --import ./tests/zone/on-index.mjs tests/ui/keybinds.mjs
import { createBindings, ACTIONS, KEYS_STORAGE, ACCESS_STORAGE, readAccess, codeLabel, refuseReason, isAction, held, SAFE_MARKERS, drawSafeMarker } from '../../controls-settings.js';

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

// isAction / held read the default code (what the remap layer hands on), plus the fixed extra keys
ok('isAction matches the default code and the fixed extras', isAction({ code: 'KeyX' }, 'anchor') && isAction({ code: 'Tab' }, 'bag') && isAction({ code: 'KeyI' }, 'bag') && !isAction({ code: 'KeyN' }, 'anchor'));
ok('held reads a set of codes', held(new Set(['ArrowUp']), 'forward') && held(new Set(['KeyW']), 'forward') && !held(new Set(['KeyS']), 'forward'));

// accessibility options
ok('accessibility: missing entry gives the defaults', JSON.stringify(readAccess(mem())) === JSON.stringify({ text: 1, captions: false, markers: 'standard' }));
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

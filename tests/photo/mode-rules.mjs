// Photo mode (Phase 9, wave 3) with no page: the rules (photomode-rules.js), then photomode.js itself on a stand-in page
// (a stub DOM, a real three.js camera): opening and closing, the keys it holds back, the free camera, the still sea,
// co-op, the panel's settings, the last pass and the saved picture, and the hooks in index.html, post.js and the keys.
// Prints PASS or FAIL per check and exits 1 on a failure.
//   node --import ./tests/zone/on-index.mjs tests/photo/mode-rules.mjs
import { readFileSync } from 'node:fs';
const ROOT = new URL('../../', import.meta.url).pathname;
const read = (f) => readFileSync(ROOT + f, 'utf8');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// ── a stand-in page: window listeners we can fire, a DOM that accepts anything ──
const L = { keydown: [], keyup: [], pointerdown: [], pointermove: [], pointerup: [], wheel: [], blur: [] };
globalThis.window = { addEventListener(t, f) { (L[t] = L[t] || []).push(f); }, removeEventListener() {} };
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k in t ? t[k] : (t[k] = stub())), set: (t, k, v) => { t[k] = v; return true; }, apply: () => stub() });
globalThis.document = stub();
globalThis.KeyboardEvent = class { constructor(type, o) { Object.assign(this, o, { type }); } };
const R = await import('../../photomode-rules.js');
const { createPhotoMode } = await import('../../photomode.js');
const { pauseHold } = await import('../../pause.js');   // the title's own hold, for the check that the title keeps the game paused
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { ACTIONS } = await import('../../controls-settings.js');
const { PHOTOMODE: P } = R;

// ── 1. the rules ──
ok('every number sits in one table at the top', P.speed > 0 && P.fast > P.speed && P.reach > 0 && P.fov.min < P.fov.def && P.fov.def < P.fov.max && P.fstops[0] === 0 && P.stillScale > 0 && P.stillScale < 1e-3);
ok('every filter is complete and listed once', R.FILTER_ORDER.length === Object.keys(R.FILTERS).length && R.FILTER_ORDER.every((k) => { const f = R.FILTERS[k]; return f && f.name && f.tint.length === 3 && f.lift.length === 3 && Number.isFinite(f.sat + f.con + f.grain + f.vig); }));
ok('Natural changes nothing', (() => { const f = R.FILTERS.natural; return f.sat === 1 && f.con === 1 && f.tint.every((v) => v === 1) && f.lift.every((v) => v === 0) && f.grain === 0 && f.vig === 0; })());
const solo = R.policyFor('solo'), host = R.policyFor('host'), guest = R.policyFor('guest');
ok('solo: pauses, stills the sea, sets the time', solo.pause && solo.still && solo.time && solo.why === '');
ok('co-op (host and guest): pauses your game only; the sea and the time keep going, and the panel says why', host.pause && !host.still && !host.time && guest.pause && !guest.still && !guest.time && /co-op/.test(host.why));
ok('the still sea gives the world a sliver of time, never 0 (nothing divides by zero)', R.simDt(1 / 60, true, solo) > 0 && R.simDt(1 / 60, true, solo) < 1e-5);
ok('a moving sea, or co-op, gets the real time', R.simDt(1 / 60, false, solo) === 1 / 60 && R.simDt(1 / 60, true, host) === 1 / 60);
ok('a bad dt gives 0, not NaN', R.simDt(NaN, true, solo) === 0 && R.simDt(-1, false, solo) === 0);
ok('looking is held short of straight up and down; the heading wraps', R.clampLook(3) === P.pitch[1] && R.clampLook(-3) === P.pitch[0] && near(R.wrapYaw(2 * Math.PI + 0.5), 0.5));
{ const o = R.moveCam({ x: 0, y: 5, z: 0 }, 0, 0, { fwd: 1 }, 1, undefined);
  ok('forward at heading 0 goes along +z at the normal speed (dt capped at 0.1 s)', near(o.z, P.speed * 0.1) && near(o.x, 0) && near(o.y, 5)); }
{ const o = R.moveCam({ x: 0, y: 5, z: 0 }, 0, 0.5, { fwd: 1, fast: true }, 0.1);
  ok('forward follows the view up, and the run key goes faster', o.y > 5 && near(Math.hypot(o.x, o.y - 5, o.z), P.fast * 0.1)); }
{ const o = R.moveCam({ x: 0, y: 0, z: 0 }, 0, 0, { fwd: 1, side: 1, up: 1 }, 0.1);
  ok('diagonals are no faster', Math.hypot(o.x, o.y, o.z) <= P.speed * 0.1 + 1e-9); }
{ const v = { x: 0, y: 0, z: 0 }, o = R.moveCam({ x: 0, y: 0, z: 0 }, 0, 0, { fwd: 1 }, 0.05, undefined, v);
  ok('the camera eases up to speed', o.z > 0 && v.z < P.speed); }
{ const { out, held } = R.clampCam({ x: 500, y: 2, z: 0 }, { x: 0, y: 0, z: 0 }, -10, 0);
  ok('held within reach of where you were', held && near(out.x, P.reach)); }
{ const a = R.clampCam({ x: 0, y: -12, z: 0 }, { x: 0, y: 0, z: 0 }, -10, 0), b = R.clampCam({ x: 0, y: 500, z: 0 }, { x: 0, y: 0, z: 0 }, -10, 0);
  ok('kept out of the sea floor and under the ceiling', a.held && near(a.out.y, -10 + P.clearGround) && b.held && near(b.out.y, P.up)); }
ok('the sliders come back to what they set', near(R.sliderFromFov(R.fovFromSlider(0.3)), 0.3) && near(R.focusFromSlider(R.sliderFromFocus(37)), 37, 1e-6) && near(R.focusFromSlider(0), P.focus.min) && near(R.focusFromSlider(1), P.focus.max));
ok('the time slider wraps to 0..24', R.hourFromSlider(24) === 0 && R.sliderFromHour(-1) === 23);
{ const k = R.cocScale(40, 2.8, 1080), k2 = R.cocScale(40, 8, 1080), kw = R.cocScale(80, 2.8, 1080);
  ok('aperture off blurs nothing', R.cocScale(40, 0, 1080) === 0 && R.blurRadius(0, 10, 100, 16) === 0);
  ok('a wider aperture, and a longer lens, blur more', k > k2 && k > kw);
  ok('in focus is sharp, farther off blurs more, capped', R.blurRadius(k, 10, 10, 16) === 0 && R.blurRadius(k, 10, 12, 99) < R.blurRadius(k, 10, 40, 99) && R.blurRadius(k, 10, 0.5, 16) === 16); }
ok('the blur cap follows the picture height', near(R.maxBlurPx(1080), P.maxBlur) && R.maxBlurPx(2160) > R.maxBlurPx(1080));
{ const probe = { ground: () => -10, sea: () => 0, subjects: [{ x: 0, y: 2, z: 20, r: 2 }] };
  ok('autofocus finds a subject on the middle ray', near(R.autoFocus({ x: 0, y: 2, z: 0 }, { x: 0, y: 0, z: 1 }, probe), 18, 1e-6));
  const down = Math.SQRT1_2, d = R.autoFocus({ x: 0, y: 5, z: 0 }, { x: 0, y: -down, z: down }, { ground: () => -10, sea: () => 0 });
  ok('above water the ray stops at the sea', Math.abs(d - 5 / down) < 1);
  const u = R.autoFocus({ x: 0, y: -3, z: 0 }, { x: 0, y: -down, z: down }, { ground: () => -10, sea: () => 0 });
  ok('under water it stops at the sea floor', Math.abs(u - 7 / down) < 1);
  ok('nothing on the ray: the far reach', R.autoFocus({ x: 0, y: 5, z: 0 }, { x: 0, y: 1, z: 0 }, { sea: () => 0 }) === P.focusReach); }
ok('the file name is dated and a PNG', R.pictureName(new Date(2026, 11, 14, 13, 5, 2)) === 'tidewright-2026-12-14-130502.png' && /^tidewright-.*\.png$/.test(R.pictureName('bad')));
{ const g = {}; R.photoModeData(g); const bad = { photoMode: { filter: 'x', fstop: 3, exposure: 9, vignette: -1, fov: 999, still: 0, saved: -4 } }; R.photoModeData(bad);
  ok('an old save gets the defaults', g.photoMode.filter === 'natural' && g.photoMode.fstop === 0 && g.photoMode.still === true && g.photoMode.saved === 0);
  ok('bad saved values are put right', bad.photoMode.filter === 'natural' && bad.photoMode.fstop === 0 && bad.photoMode.exposure === P.exposure && bad.photoMode.vignette === 0 && !('fov' in bad.photoMode) && bad.photoMode.still === true && bad.photoMode.saved === 0); }
ok('the last pass runs only when it has something to do', !R.needsFinish({ fstop: 0, filter: 'natural', exposure: 0, vignette: 0 }) && R.needsFinish({ fstop: 2 }) && R.needsFinish({ filter: 'mono' }) && R.needsFinish({ exposure: 1 }) && R.needsFinish({ vignette: 0.2 }));

// ── 2. photomode.js on the stand-in page ──
const fire = (type, init) => { const e = { type, repeat: false, target: null, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, stopped: false, prevented: false, ...init,
  stopImmediatePropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; } };
  for (const f of L[type] || []) { f(e); if (e.stopped) break; } return e; };
const S = { g: { time: 600, day: 3 }, paused: false, emits: [] };
const state = { get g() { return S.g; }, get paused() { return S.paused; }, set paused(v) { S.paused = v; }, hour: () => S.g.time / 1200 * 24, emit: (n, d) => S.emits.push(n) };
const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 2000); camera.position.set(0, 4, -10); camera.lookAt(0, 2, 0); camera.updateMatrixWorld();
let draws = 0, blobs = 0;
const canvas = { toBlob: (cb) => { blobs++; cb({ size: 10 }); }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
const renderer = { domElement: canvas, getDrawingBufferSize: (v) => v.set(800, 600), setRenderTarget() {}, render() { draws++; } };
globalThis.URL.createObjectURL = () => 'blob:x'; globalThis.URL.revokeObjectURL = () => {};
const post = { available: true, enabled: false, photo: null };
const net = { mode: 'solo' }, keys = new Set(['KeyW']), pressed = new Set();
let menuOpened = 0, faded = 0;
const menu = { onTitle: false, open: () => { menuOpened++; } };
const boat = { position: new THREE.Vector3(0, 0, 30), viewFade: () => { faded++; } };
const pm = createPhotoMode({ camera, player: {}, boat, ocean: { heightAt: () => 0 }, world: { groundAt: () => -8 }, state, post, net, menu, renderer, keys, pressed,
  subjects: () => [{ x: 0, y: 1.5, z: 30, r: 5 }] });

ok('F2 is the photo mode key, in the controls list', ACTIONS.some((a) => a.id === 'photoMode' && a.def === 'F2'));
const fr = fire('keydown', { code: 'F2' });
ok('F2 opens it: the game pauses, the held keys are let go', pm.on && S.paused && keys.size === 0 && fr.stopped);
ok('solo: the sea is still and the time can be set', pm.policy.still && pm.policy.time && pm.settings.still);
ok('it starts from the game camera (lens and focus on what is in front)', near(pm.settings.fov, 38) && pm.settings.focus > P.focus.min && pm.settings.focus < P.focusReach);
ok('post.js gets the hook', post.photo && post.photo.on && post.enabled === true);
ok('the still sea: the world gets a sliver of the frame', pm.step(1 / 60) < 1e-5);
const before = camera.position.clone();
const kd = fire('keydown', { code: 'KeyW' });
ok('game keys are held back while open', kd.stopped && kd.prevented);
for (let i = 0; i < 60; i++) { pm.step(1 / 60); pm.place(1 / 60); }
ok('W flies the view forward (towards where it looked)', camera.position.z > before.z + 2, `${before.z.toFixed(2)} -> ${camera.position.z.toFixed(2)}`);
ok('the view is the free camera, the boat rig gets its distance', faded > 0 && near(camera.fov, pm.settings.fov));
fire('keyup', { code: 'KeyW' });
const z1 = camera.position.z; for (let i = 0; i < 90; i++) { pm.step(1 / 60); pm.place(1 / 60); }
ok('letting go stops it (eased)', camera.position.z - z1 < 1.5);
fire('keydown', { code: 'KeyC' }); for (let i = 0; i < 600; i++) { pm.step(1 / 60); pm.place(1 / 60); } fire('keyup', { code: 'KeyC' });
ok('down goes under water and stops above the sea floor; the underwater look follows', near(camera.position.y, -8 + P.clearGround, 1e-6) && SHARED.uw.value.x === 1 && near(camera.near, 0.16));
ok('F3 and F9 still go through', !fire('keydown', { code: 'F3' }).stopped && !fire('keydown', { code: 'F9' }).stopped);
pm.set('hour', 21);
ok('the time of day is set for the picture', near(state.hour(), 21));
pm.set('fov', 500); pm.set('filter', 'nope'); pm.set('fstop', 3);
ok('the panel settings are kept in range', pm.settings.fov === P.fov.max && pm.settings.filter === 'natural' && pm.settings.fstop === 0);
ok('with nothing to finish the grade goes straight to the screen', (post.photo.finish(renderer, true), post.photo.target === null));
pm.set('filter', 'mono'); pm.set('fstop', 2.8); pm.place(1 / 60);
ok('a filter or a blur makes the grade draw into photo mode\'s own picture, and asks for the depth', post.photo.target && post.photo.target.width === 800 && post.photo.depth === true);
draws = 0; post.photo.finish(renderer, true);
ok('the last pass is one draw', draws === 1);
ok('the choices are saved with the game (not the time)', S.g.photoMode.filter === 'mono' && S.g.photoMode.fstop === 2.8 && !('hour' in S.g.photoMode));
{ const d = fire('pointerdown', { target: canvas, pointerId: 1, clientX: 10, clientY: 10, button: 2 }), m = fire('pointermove', { target: canvas, pointerId: 1, clientX: 60, clientY: 10 }), u = fire('pointerup', { target: canvas, pointerId: 1, clientX: 60, clientY: 10, button: 2 });
  ok('a drag on the picture looks round and is held back, but the button coming up reaches the game (camera.js lets go)', d.stopped && m.stopped && !u.stopped); }
ok('Enter asks for the picture', fire('keydown', { code: 'Enter' }).prevented && blobs === 0);
post.photo.finish(renderer, true);
ok('the picture is taken right after the frame is drawn, counted, and announced', blobs === 1 && S.g.photoMode.saved === 1 && S.emits.includes('photomode-saved'));
fire('keydown', { code: 'Escape' });
ok('Esc leaves: the game, the clock, the lens and post.js are as they were', !pm.on && !S.paused && near(S.g.time, 600) && near(camera.fov, 38) && near(camera.near, 0.5) && post.photo === null && post.enabled === false && camera.position.distanceTo(before) < 1e-6);
ok('opened by its key, it does not reopen the pause menu', menuOpened === 0);
ok('closed, the keys go to the game again', !fire('keydown', { code: 'KeyW' }).stopped && pm.step(0.02) === 0.02);
net.mode = 'host'; S.paused = true;
ok('F2 does nothing while the game is paused (the pause menu has a button)', !fire('keydown', { code: 'F2' }).stopped && !pm.on);
S.paused = false; pm.enter('menu');
ok('co-op: the sea keeps moving and the time stays the host\'s', pm.on && !pm.settings.still && pm.step(1 / 60) === 1 / 60 && (pm.set('hour', 3), near(state.hour(), 12)));
menu.onTitle = true; pauseHold(state, 'menu'); pm.leave(); menu.onTitle = false;   // (the title screen holds the pause itself: pause.js)
ok('leaving under the title screen keeps the game paused', S.paused === true);
S.paused = false; pm.enter('menu'); pm.leave();
ok('opened from the pause menu, leaving goes back to it', menuOpened === 1 && !pm.on);

// ── 3. the hooks ──
const idx = read('index.html'), pj = read('post.js'), cs = read('controls-settings.js'), mn = read('menu.js');
ok('index.html: imported right after the key remap layer', /controls-settings\.js';[^\n]*\nimport \{ createPhotoMode \} from '\.\/photomode\.js';/.test(idx));
ok('index.html: the step and view hooks, the pause menu button, and no pause menu while open',
  /function step\(dt\) \{\n(  gamepad\.update\(dt\);[^\n]*\n)?  if \(photoMode\.on\) dt = photoMode\.step\(dt\);/.test(idx) && /photo\.update\(dt\);[^\n]*\n  photoMode\.place\(dt\);/.test(idx)
  && /menu\.extras\.push\(\{ label: 'Photo mode'/.test(idx) && /!window\.__tw\?\.photoMode\?\.on \}\);/.test(idx) && /window\.__tw = \{[^}]*\bphotoMode\b/.test(idx));
ok('post.js: nothing changes while photo mode is off (post.photo null)', /const PH = post\.photo && post\.photo\.on \? post\.photo : null;/.test(pj) && /pass\(mGrade, PH && PH\.target \? PH\.target : null\);/.test(pj) && /photo: null,/.test(pj));
ok('controls-settings.js: one new action, F2', (cs.match(/id: 'photoMode'/g) || []).length === 1);
ok('the controls screen tells you about F2', /kbd\('F2'\), 'Photo mode/.test(mn));

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

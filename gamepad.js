// Tidewright: controller support (the browser Gamepad API, "standard" layout: Xbox and PlayStation pads, most others).
//
// A controller drives the game through the same doors the keyboard and mouse use, so every module that reads a key or a click
// works with it and nothing else needs to know a controller exists:
//   - a button for an action sends that action's key (the key the player chose in Settings, Keys), down and up;
//   - the triggers press the mouse buttons on the game (RT the left button: throw, cast, shoot, take a picture; LT the right:
//     aim the speargun, lower the camera);
//   - the left stick holds the move keys; the right stick turns the view (camera.js turn, with the player's look sensitivity
//     and invert Y; through the binoculars or a camera the stick turns finer);
//   - with a menu or panel open, the pad works the panel: the D-pad and the left stick are the arrow keys, A presses the
//     focused button, B is Esc, LB and RB move between buttons.
// Hold LB for the second set of buttons (the second column of LAYOUT). LB with the right stick up or down is the mouse wheel
// (zoom, a fish's drag). Hints on screen show the buttons while the controller is in use (controls-settings.js hintKey).
//
//   const pad = createGamepad({ cam, player, state, uiOpen, canvas, photo, photoZoom, lensZoom, controls });   index.html, once
//   pad.update(dt)            every frame, paused or not (index.html step(), first thing)
//   pad.connected / pad.name  the controller in use, if any
//   pad.setPhotoMode(photoMode)   index.html, once photo mode exists: while it is open the pad flies the free camera (photomode-rules.js)
//
// Rebinding (padbinds.js): Settings, Controller lists every action with its button; click one and press the new button (hold LB for
// the second set). The choices live in localStorage (PADBINDS_STORAGE). Menu buttons are fixed. Typing: A on a text field opens a
// letter picker (padtext.js).
//
// The mapping is pure (createPadMapper: buttons and sticks in, events out) so node tests can drive it with a made-up pad.

import { keyFor, keyValue, setDevice, getDevice, setPadLabels, onDeviceChange, refreshKbd, ACTIONS } from './controls-settings.js';
import { createPadBinds, capturePress } from './padbinds.js';
import { padPhotoFrame } from './photomode-rules.js';
import { openTextPicker, isTextField } from './padtext.js';

// ---------------------------------------------------------------------------------------------------------------------------
// Tuning
export const PAD = {
  dead: 0.22,                 // stick dead zone (radial, of 1)
  rearm: 0.6,                 // a stick counts as picked up again only after coming back inside rearm x dead (a drifting stick does not flap)
  moveOn: 0.45, moveOff: 0.3, // left stick: a move key goes down past moveOn and up below moveOff on that axis
  lookYaw: 2.6,               // right stick fully over: radians a second of turn at look sensitivity 1
  lookPitch: 1.8,             // the same, up and down
  curve: 1.6,                 // stick response: (travel past the dead zone) ^ curve, fine near the centre
  triggerOn: 0.5, triggerOff: 0.35,   // an analogue trigger counts as pressed past triggerOn, let go below triggerOff
  repeatDelay: 0.38, repeatEvery: 0.11,   // menus: a held direction repeats after repeatDelay, then every repeatEvery seconds
  wheelOn: 0.5, wheelEvery: 0.12,     // LB + right stick up or down: one wheel notch every wheelEvery seconds past wheelOn
  wheelDelta: 100,            // deltaY of one notch (a mouse wheel's)
};
// The buttons of the standard layout, in the Gamepad API's order, as the player reads them.
export const BUTTONS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'];
// What each button does in play: [alone, with LB held]. An action id from controls-settings.js ACTIONS, or 'tool' (the next
// of spear, rod and camera), 'use' (left mouse), 'aim' (right mouse). LB itself is the second set.
export const LAYOUT = {
  A: ['jump', 'release'], B: ['dive', 'oars'], X: ['interact', 'pump'], Y: ['tool', 'bag'],
  RB: ['sailGroup', 'starFix'], LT: ['aim', null], RT: ['use', null],
  View: ['map', 'journal'], Menu: ['pause', 'hud'], LS: ['sprint', null], RS: ['light', 'giveUp'],
  'D-pad up': ['anchor', 'stars'], 'D-pad down': ['reef', 'sleep'], 'D-pad left': ['bait', 'flare'], 'D-pad right': ['gaff', 'vane'],
};
export const LAYER_BUTTON = 'LB';
/** The actions a button can be given in Settings: every key action but the four move keys (the left stick), and the three hands. */
export const PAD_ACTIONS = ['tool', 'use', 'aim', ...ACTIONS.map((a) => a.id).filter((id) => !['forward', 'back', 'left', 'right'].includes(id))];
export const PAD_ACTION_NAMES = { tool: 'Next tool (spear, rod, camera)', use: 'Use the tool: throw, cast, shoot, take a picture (left mouse)', aim: 'Aim the speargun, lower the camera (right mouse)' };
// In a menu or panel.
export const MENU_LAYOUT = { A: 'confirm', B: 'back', Menu: 'back', X: 'interact', Y: 'bag', LB: 'prev', RB: 'next',
  'D-pad up': 'ArrowUp', 'D-pad down': 'ArrowDown', 'D-pad left': 'ArrowLeft', 'D-pad right': 'ArrowRight' };
const TOOLS = ['spear', 'rod', 'camera'];
const MOVES = [['forward', 1, -1], ['back', 1, 1], ['left', 0, -1], ['right', 0, 1]];   // [action, axis, sign]
const MENU_MOVES = [['ArrowUp', 1, -1], ['ArrowDown', 1, 1], ['ArrowLeft', 0, -1], ['ArrowRight', 0, 1]];

/** The labels hints show for each action ({ interact: 'X', release: 'LB+A', forward: 'Left stick', ... }). */
export function padLabels(layout = LAYOUT) {
  const out = { forward: 'Left stick', back: 'Left stick', left: 'Left stick', right: 'Left stick' };
  for (const [b, [one, two]] of Object.entries(layout)) { if (one && !out[one]) out[one] = b; if (two && !out[two]) out[two] = LAYER_BUTTON + '+' + b; }
  return out;
}

const curve = (v) => { const a = Math.abs(v); if (a <= PAD.dead) return 0; return Math.sign(v) * ((a - PAD.dead) / (1 - PAD.dead)) ** PAD.curve; };

// ---------------------------------------------------------------------------------------------------------------------------
/** The pure part. step(dt, pad, ui) -> events, where pad is { buttons: [{ pressed, value }], axes: [lx, ly, rx, ry] } (a Gamepad,
 *  or a made-up one) and ui is true while a menu or panel is open. Events:
 *    { t: 'action', id, down }   press or let go of an action's key (id 'tool' comes down only: choose the next tool)
 *    { t: 'mouse', button, down } the left (0) or right (2) mouse button
 *    { t: 'key', code, down }     a key that is no action (the arrows, Esc) in a menu; a held direction repeats as fresh presses
 *    { t: 'menu', what }          'confirm', 'prev', 'next' (the focused button, or the focus)
 *    { t: 'look', yaw, pitch }    radians this step at sensitivity 1, mouse-like signs (pitch < 0 looks up)
 *    { t: 'wheel', dy }           one notch of the mouse wheel
 *  touched: true when the pad was picked up this step (a new press, or a stick leaving the dead zone). */
export function createPadMapper({ layout = null } = {}) {
  const layoutNow = () => (typeof layout === 'function' ? layout() : layout) || LAYOUT;   // the player's buttons (padbinds.js) or the defaults
  const down = new Map();          // button name -> what its press sent (so its release matches, even if LB was let go between)
  const moveOn = new Set();        // move actions held by the left stick
  const rep = new Map();           // menu direction -> seconds to its next repeat
  let wasUi = null, wheelT = 0, stickWait = false, stickOut = false;   // stickWait: the left stick waits to come back to the centre after a menu opened or closed
  const pressedOf = (pad, i) => {
    const b = pad.buttons && pad.buttons[i]; if (!b) return false;
    if (i === 6 || i === 7) { const v = typeof b === 'object' ? (b.value ?? (b.pressed ? 1 : 0)) : +b; return v; }
    return typeof b === 'object' ? !!b.pressed : !!b;
  };
  const trig = new Map();          // trigger -> pressed (hysteresis)
  function isDown(pad, i) {
    if (i !== 6 && i !== 7) return pressedOf(pad, i);
    const v = pressedOf(pad, i), was = trig.get(i) || false, now = was ? v > PAD.triggerOff : v > PAD.triggerOn;
    trig.set(i, now); return now;
  }
  function releaseAll(out) {
    for (const [, sent] of down) if (sent) out.push({ ...sent, down: false });
    down.clear();
    for (const id of moveOn) out.push({ t: 'action', id, down: false });
    moveOn.clear(); rep.clear();
  }
  return {
    step(dt, pad, ui) {
      const out = []; let touched = false;
      if (!pad) { releaseAll(out); wasUi = null; stickOut = false; return { events: out, touched }; }
      ui = !!ui;
      const ax = pad.axes || [];
      if (wasUi !== null && wasUi !== ui) {   // a menu opened or closed: let go of everything held for the other side, and what is
        releaseAll(out);                      // still held does nothing until it is let go (B that closed a menu does not then dive)
        for (let i = 0; i < BUTTONS.length; i++) if (isDown(pad, i)) down.set(BUTTONS[i], null);
        stickWait = true;
      }
      wasUi = ui;
      if (stickWait && Math.hypot(ax[0] || 0, ax[1] || 0) < PAD.moveOff) stickWait = false;
      // menu repeats (a held D-pad direction or stick), counted before this step's presses
      for (const [k, left] of rep) {
        const t = left - dt;
        if (t > 0) { rep.set(k, t); continue; }
        rep.set(k, PAD.repeatEvery);
        const code = k.startsWith('stick:') ? k.slice(6) : MENU_LAYOUT[k];
        if (code && code.startsWith('Arrow')) out.push({ t: 'key', code, down: true }, { t: 'key', code, down: false });   // a repeat is a fresh press
      }
      const layer = isDown(pad, BUTTONS.indexOf(LAYER_BUTTON));
      for (let i = 0; i < BUTTONS.length; i++) {
        const name = BUTTONS[i], now = isDown(pad, i), was = down.has(name);
        if (now && !was) touched = true;   // a new press (a button resting down, as on some pedals, does not count)
        if (now === was) continue;
        if (!now) { const sent = down.get(name); down.delete(name); if (sent) { out.push({ ...sent, down: false }); rep.delete(name); } continue; }
        let sent = null;
        if (ui) {
          const m = MENU_LAYOUT[name];
          if (m === 'confirm' || m === 'prev' || m === 'next') out.push({ t: 'menu', what: m });
          else if (m === 'back') sent = { t: 'key', code: 'Escape' };
          else if (m === 'interact' || m === 'bag') sent = { t: 'action', id: m };
          else if (m) { sent = { t: 'key', code: m }; rep.set(name, PAD.repeatDelay); }
        } else if (name !== LAYER_BUTTON) {
          const id = (layoutNow()[name] || [])[layer ? 1 : 0];
          if (id === 'tool') out.push({ t: 'action', id: 'tool', down: true });
          else if (id === 'use' || id === 'aim') sent = { t: 'mouse', button: id === 'use' ? 0 : 2 };
          else if (id) sent = { t: 'action', id };
        }
        down.set(name, sent);
        if (sent) out.push({ ...sent, down: true });
      }
      // sticks
      const lx = ax[0] || 0, ly = ax[1] || 0, rx = ax[2] || 0, ry = ax[3] || 0;
      const mag = Math.max(Math.hypot(lx, ly), Math.hypot(rx, ry));
      if (mag > PAD.dead && !stickOut) { touched = true; stickOut = true; }   // a stick leaving the dead zone (one resting off centre counts once)
      else if (mag < PAD.dead * PAD.rearm) stickOut = false;
      const L = [lx, ly];
      if (!ui) {
        if (!stickWait) for (const [id, axis, sign] of MOVES) {
          const v = L[axis] * sign, on = moveOn.has(id);
          if (!on && v > PAD.moveOn) { moveOn.add(id); out.push({ t: 'action', id, down: true }); }
          else if (on && v < PAD.moveOff) { moveOn.delete(id); out.push({ t: 'action', id, down: false }); }
        }
        if (layer) {
          if (Math.abs(ry) > PAD.wheelOn) { wheelT -= dt; if (wheelT <= 0) { wheelT = PAD.wheelEvery; out.push({ t: 'wheel', dy: Math.sign(ry) * PAD.wheelDelta }); } }
          else wheelT = 0;
        } else {
          const m = Math.hypot(rx, ry);
          if (m > PAD.dead) { const k = curve(Math.min(1, m)) / m; out.push({ t: 'look', yaw: rx * k * PAD.lookYaw * dt, pitch: ry * k * PAD.lookPitch * dt }); }
        }
      } else {
        // the left stick as the arrow keys, with repeat (pressed once past moveOn, again after repeatDelay, then every repeatEvery)
        if (!stickWait) for (const [code, axis, sign] of MENU_MOVES) {
          const key = 'stick:' + code, v = L[axis] * sign, on = rep.has(key);
          if (!on && v > PAD.moveOn) { rep.set(key, PAD.repeatDelay); out.push({ t: 'key', code, down: true }, { t: 'key', code, down: false }); }
          else if (on && v < PAD.moveOff) rep.delete(key);
        }
      }
      return { events: out, touched };
    },
    /** Let go of everything (the pad was unplugged, the page lost focus). */
    release() { const out = []; releaseAll(out); return out; },
    get held() { return [...down.keys()]; },
  };
}

// ---------------------------------------------------------------------------------------------------------------------------
// The browser part.
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
/** cam: camera.js; player: player.js (tool); photo: photocam.js (look while the camera is at the eye); photoZoom: its zoom;
 *  lensZoom: the binoculars' or wildlife camera's zoom (the stick looks finer through them; the mouse is left as it was). */
/** The nearest box to boxes[from] in an arrow's direction (index, or -1 when there is none that way): distance along the arrow, and twice
 *  the sideways gap, so a button in the same row or column wins over a nearer one off to the side. */
export function towards(boxes, from, arrow) {
  const a = boxes[from], x = arrow === 'ArrowLeft' || arrow === 'ArrowRight', s = arrow === 'ArrowLeft' || arrow === 'ArrowUp' ? -1 : 1;
  const mid = (b, h) => (h ? (b.left + b.right) / 2 : (b.top + b.bottom) / 2), gap = (b, h) => (h ? Math.max(0, b.left - a.right, a.left - b.right) : Math.max(0, b.top - a.bottom, a.top - b.bottom));
  let best = -1, least = Infinity;
  boxes.forEach((b, i) => {
    if (i === from || (mid(b, x) - mid(a, x)) * s < 2 || gap(b, x) <= 0 && gap(b, !x) > 0) return;   // behind, or beside rather than ahead
    const k = gap(b, x) + 2 * gap(b, !x) + 0.05 * Math.abs(mid(b, !x) - mid(a, !x));
    if (x && gap(b, false) > 0) return;   // left and right stay in the row
    if (k < least) { least = k; best = i; }
  });
  return best;
}

export function createGamepad({ cam = null, player = null, state = null, uiOpen = () => false, canvas = null, photo = null, photoZoom = () => 1, lensZoom = () => 1, controls = null } = {}) {
  let has = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function' && typeof window !== 'undefined';
  let store = null; try { store = typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { store = null; }
  const binds = createPadBinds({ defaults: LAYOUT, buttons: BUTTONS, layerButton: LAYER_BUTTON, ids: PAD_ACTIONS, storage: store });
  const mapper = createPadMapper({ layout: () => binds.layout });
  let index = -1, name = '', mouseBits = 0, shown = null;
  let photoMode = null, wasPhoto = false, quiet = false, waitId = null, picker = null;
  const photoPrev = {}, capDown = new Set();
  const applyLabels = () => { setPadLabels(padLabels(binds.layout)); refreshKbd(); };
  setPadLabels(padLabels(binds.layout));
  binds.subscribe(applyLabels);
  if (cam) onDeviceChange((d) => { cam.padMode = d === 'pad'; });

  const target = () => { const a = document.activeElement; return a && a !== document.body ? a : (canvas || document.body); };
  function key(type, code, repeat = false) {
    const ev = new KeyboardEvent(type, { code, key: keyValue(code, false), repeat, bubbles: true, cancelable: true, composed: true });
    target().dispatchEvent(ev);
    return ev;
  }
  function mouse(button, downNow) {
    const bit = button === 0 ? 1 : 2;
    mouseBits = downNow ? mouseBits | bit : mouseBits & ~bit;
    const r = canvas ? canvas.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    const ev = new PointerEvent(downNow ? 'pointerdown' : 'pointerup', { button, buttons: mouseBits, pointerType: 'mouse', pointerId: 1, isPrimary: true,
      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true, composed: true });
    ev.twPad = true;   // player.js: this press is the controller's (a real mouse moving with no button down does not let it go)
    (canvas || document.body).dispatchEvent(ev);
  }
  function nextTool() {
    const i = TOOLS.indexOf(player && player.tool), id = TOOLS[(i + 1) % TOOLS.length], code = keyFor(id);
    key('keydown', code); key('keyup', code);
  }
  // menus: move the focus among the buttons of the panel in front
  function container(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) if (getComputedStyle(n).position === 'fixed') return n;
    return document.body;
  }
  function focusables(root) {
    return [...root.querySelectorAll(FOCUSABLE)].filter((e) => !e.disabled && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden');
  }
  function moveFocus(d, dir = '') {   // dir: an arrow's name, so the focus goes where the thumb points; without one, the next in order
    const a = document.activeElement, start = a && a !== document.body ? a : document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    const list = focusables(container(start || document.body)); if (!list.length) return;
    const i = list.indexOf(a), to = dir && i >= 0 ? towards(list.map((e) => e.getBoundingClientRect()), i, dir) : -1;
    const n = to >= 0 ? list[to] : list[i < 0 ? (d > 0 ? 0 : list.length - 1) : (i + d + list.length) % list.length];
    n.focus(); if (n.scrollIntoView) n.scrollIntoView({ block: 'nearest' });
  }
  function nudgeValue(el, d) {
    if (el.tagName === 'INPUT' && el.type === 'range') { if (d > 0) el.stepUp(); else el.stepDown(); }
    else if (el.tagName === 'SELECT') { const i = Math.max(0, Math.min(el.options.length - 1, el.selectedIndex + d)); if (i === el.selectedIndex) return; el.selectedIndex = i; }
    else return false;
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  function confirm() {
    const a = document.activeElement;
    if (a && isTextField(a)) { picker = openTextPicker(a, { onClose: () => { picker = null; } }); return; }   // a name or a code: the letter picker
    if (a && a !== document.body && (a.tagName === 'BUTTON' || a.tagName === 'A' || a.getAttribute('role') === 'button' || (a.tagName === 'INPUT' && /^(checkbox|radio|button|submit)$/.test(a.type)) || a.tabIndex >= 0 && a.onclick)) { a.click(); return; }
    key('keydown', 'Enter'); key('keyup', 'Enter');
  }
  function run(ev) {
    if (picker) { if (picker.handle(ev)) return; }   // the letter picker has the pad while it is open
    if (ev.t === 'action') {
      if (ev.id === 'tool') { if (ev.down) nextTool(); return; }
      const code = keyFor(ev.id); if (code) key(ev.down ? 'keydown' : 'keyup', code);
    } else if (ev.t === 'mouse') mouse(ev.button, ev.down);
    else if (ev.t === 'key') {
      const e = key(ev.down ? 'keydown' : 'keyup', ev.code);
      if (ev.down && !e.defaultPrevented && ev.code.startsWith('Arrow')) {   // nobody took the arrow: move the focus, or change a slider or a list
        const a = document.activeElement, h = ev.code === 'ArrowLeft' ? -1 : ev.code === 'ArrowRight' ? 1 : 0;
        if (h && a && nudgeValue(a, h)) return;
        moveFocus(ev.code === 'ArrowUp' || ev.code === 'ArrowLeft' ? -1 : 1, ev.code);
      }
    } else if (ev.t === 'menu') { if (ev.what === 'confirm') confirm(); else moveFocus(ev.what === 'prev' ? -1 : 1); }
    else if (ev.t === 'look') {
      const s = cam && Number.isFinite(cam.sensitivity) ? cam.sensitivity : 1, inv = cam && cam.invertY ? -1 : 1;
      if (photo && photo.active) { const z = 1 / Math.max(1, photoZoom() || 1); photo.look(photo.yaw - ev.yaw * s * z, photo.pitch - ev.pitch * s * z * inv); }
      else if (cam) { const k = s / Math.max(1, lensZoom() || 1); cam.turn(ev.yaw * k, ev.pitch * k * inv); }   // finer through a zoomed lens (a stick has no fine control of its own)
    } else if (ev.t === 'wheel') (canvas || document.body).dispatchEvent(new WheelEvent('wheel', { deltaY: ev.dy, bubbles: true, cancelable: true }));
  }
  function pick() {
    let pads = [];
    try { pads = navigator.getGamepads ? [...navigator.getGamepads()] : []; }
    catch { has = false; index = -1; name = ''; return null; }   // a page embedded without gamepad permission throws here: no controller, keep playing
    if (index >= 0 && pads[index] && pads[index].connected && pads[index].mapping === 'standard') return pads[index];
    const p = pads.find((g) => g && g.connected && g.mapping === 'standard') || null;   // only pads the browser maps to the standard layout (not wheels or pedals)
    index = p ? p.index : -1; name = p ? p.id : '';
    return p;
  }
  // Settings, Controller: which pad is in use, and every action with its button (click one, then press the new button)
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const nameOf = (id) => PAD_ACTION_NAMES[id] || (ACTIONS.find((a) => a.id === id) || {}).name || id;
  let ui = null;
  function rowsHtml() {
    let html = '', group = '';
    const ordered = ['tool', 'use', 'aim', ...ACTIONS.filter((a) => PAD_ACTIONS.includes(a.id)).map((a) => a.id)];
    for (const id of ordered) {
      const g = id === 'tool' || id === 'use' || id === 'aim' ? 'Hands' : (ACTIONS.find((a) => a.id === id) || {}).group;
      if (g !== group) { group = g; html += `<div class="twset-group">${esc(g)}</div>`; }
      html += `<div class="twset-key" data-pid="${id}"><span>${esc(nameOf(id))}</span><button type="button" data-pid="${id}" aria-label="Change the controller button for: ${esc(nameOf(id))}"></button></div>`;
    }
    return html;
  }
  function syncBinds() {
    if (!ui) return;
    for (const row of ui.binds.querySelectorAll('.twset-key')) {
      const id = row.dataset.pid, btn = row.querySelector('button');
      if (waitId !== id) btn.textContent = binds.label(id) || 'None';
      row.classList.toggle('twset-moved', binds.isMoved(id));
    }
  }
  const sayPad = (t) => { if (ui) ui.msg.textContent = t; };
  function stopWait(text) {
    const id = waitId; waitId = null;
    if (id && ui) { const b = ui.binds.querySelector(`button[data-pid="${id}"]`); if (b) b.classList.remove('twset-wait'); }
    if (text != null) sayPad(text);
    syncBinds();
  }
  function startWait(id) {
    if (waitId) stopWait(null);
    waitId = id; capDown.clear(); capturePress(capDown, lastPad, BUTTONS);   // buttons already down do not count
    const b = ui.binds.querySelector(`button[data-pid="${id}"]`); if (b) { b.textContent = 'Press a button'; b.classList.add('twset-wait'); }
    sayPad(`Press the new button for: ${nameOf(id).toLowerCase()}. Hold LB for the second set of buttons. Esc cancels.`);
  }
  function finishWait(c) {
    const id = waitId, r = binds.set(id, c.button, c.layer), slot = (c.layer ? LAYER_BUTTON + '+' : '') + c.button;
    if (!r.ok) { stopWait(`${r.reason} It stays on ${binds.label(id) || 'no button'}.`); return; }
    stopWait(r.swapped ? `${slot} now does: ${nameOf(id).toLowerCase()}. What was there, ${nameOf(r.swapped).toLowerCase()}, moved to ${binds.label(r.swapped) || 'no button'}.` : `${slot} now does: ${nameOf(id).toLowerCase()}.`);
  }
  function buildUi() {
    const box = controls && controls.padBox; if (!box || ui) return !!ui;
    const st = document.createElement('p'); st.className = 'twg-note twpad-st'; box.appendChild(st);
    const t = document.createElement('div'); t.className = 'twpad-map';
    t.innerHTML = '<p class="twg-note">To change a button, click it, then press the new button on the controller (hold LB for the second set). Esc cancels. The sticks, the menus and LB itself cannot be changed. Hints on screen show the button you choose.</p>'
      + '<div class="twset-key"><span>Left stick</span><small>move, steer and trim</small></div><div class="twset-key"><span>Right stick</span><small>look round; with LB, zoom</small></div>'
      + '<div class="twpad-binds">' + rowsHtml() + '</div><p class="twset-msg twpad-msg" role="status" aria-live="polite"></p>'
      + '<button type="button" class="twset-btn" id="twpadReset">Reset all buttons to the defaults</button>'
      + '<p class="twg-note">In menus: the D-pad or left stick moves, A presses, B goes back, LB and RB move between buttons. On a text field, A opens a letter picker.</p>';
    box.appendChild(t);
    ui = { st, binds: t.querySelector('.twpad-binds'), msg: t.querySelector('.twpad-msg') };
    ui.binds.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('button[data-pid]'); if (!b) return;
      if (waitId === b.dataset.pid) stopWait('Kept ' + (binds.label(waitId) || 'no button') + '.'); else startWait(b.dataset.pid);
    });
    t.querySelector('#twpadReset').addEventListener('click', () => { if (waitId) stopWait(null); binds.resetAll(); sayPad('Every button is back to its default.'); });
    binds.subscribe(syncBinds);
    window.addEventListener('keydown', (e) => { if (waitId && e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); stopWait('Kept ' + (binds.label(waitId) || 'no button') + '.'); } }, true);
    window.addEventListener('pointerdown', (e) => { if (waitId && !(ui.binds.contains(e.target))) stopWait('Kept ' + (binds.label(waitId) || 'no button') + '.'); }, true);
    syncBinds();
    return true;
  }
  function showPad() {
    if (!buildUi()) return;
    if (shown === name) return;
    shown = name;
    ui.st.textContent = name ? 'Controller in use: ' + name.replace(/\s*\(.*$/, '') + '.' : 'No controller found yet (press a button on it; a pad the browser does not map to the standard layout is not used).';
  }
  if (has) {
    window.addEventListener('gamepadconnected', () => { index = -1; pick(); });
    window.addEventListener('gamepaddisconnected', () => { for (const ev of mapper.release()) run(ev); index = -1; pick(); });
    window.addEventListener('blur', () => { for (const ev of mapper.release()) run(ev); });
  }
  let lastPad = null;
  const anyDown = (p) => !!p && BUTTONS.some((b, i) => { const x = p.buttons && p.buttons[i]; return !!x && (typeof x === 'object' ? x.pressed || (x.value ?? 0) > 0.5 : !!x); });
  const letGo = () => { for (const ev of mapper.release()) run(ev); };
  return {
    update(dt) {
      if (!has) return;
      const p = pick(); lastPad = p;
      showPad();
      // photo mode: the game is paused, but the pad flies the free camera (photomode.js pad)
      if (photoMode && photoMode.on) {
        if (!wasPhoto) { wasPhoto = true; letGo(); padPhotoFrame(p, photoPrev); if (picker) picker.close(false); }   // the press that opened it does not count
        else {
          const f = padPhotoFrame(p, photoPrev);
          if (f.active && getDevice() !== 'pad') setDevice('pad');
          photoMode.pad(p ? f : null, dt);
        }
        return;
      }
      if (wasPhoto) { wasPhoto = false; photoMode && photoMode.pad && photoMode.pad(null); for (const k of Object.keys(photoPrev)) delete photoPrev[k]; quiet = true; }
      // a button is being chosen in Settings: the pad does nothing else until it has been pressed
      if (waitId) {
        quiet = true; letGo();
        const c = p ? capturePress(capDown, p, BUTTONS) : null;
        if (c) { if (getDevice() !== 'pad') setDevice('pad'); finishWait(c); }
        return;
      }
      if (quiet) { if (anyDown(p)) { letGo(); return; } quiet = false; }   // after photo mode or a rebind: wait until the buttons are let go
      const { events, touched } = mapper.step(dt, p, (state && state.paused) || uiOpen() || !!picker);
      if (touched && getDevice() !== 'pad') setDevice('pad');
      for (const ev of events) run(ev);
      // the harbour's telescope (town.js) stops the game, so the mapper is in its menu mode: the right stick turns it all the same, with LB it zooms
      const sc = globalThis.__tw?.town?.scope;
      if (p && sc && sc.on) {
        const x = curve(p.axes[2] || 0), y = curve(p.axes[3] || 0), k = sc.fov / 38 * dt * (cam && Number.isFinite(cam.sensitivity) ? cam.sensitivity : 1);
        if (p.buttons[BUTTONS.indexOf(LAYER_BUTTON)]?.pressed) sc.fov = Math.min(24, Math.max(2.5, sc.fov * Math.exp(y * dt * 1.4)));
        else { sc.yaw -= x * PAD.lookYaw * k; sc.pitch = Math.min(0.25, Math.max(-0.35, sc.pitch - y * PAD.lookPitch * k * (cam && cam.invertY ? -1 : 1))); }
      }
    },
    setPhotoMode(pm) { photoMode = pm || null; },
    get connected() { return index >= 0; },
    get name() { return name; },
    get binds() { return binds; },
    get picker() { return picker; },
    mapper,
  };
}

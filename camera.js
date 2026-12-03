// Tidewright camera: third-person mouse look, on foot and at the helm.
// createCamera({ camera, renderer, player, boat, ocean, world, state, getFishing, uiOpen }) -> cam (see the object at the end).
//
// How the player looks around
//   'locked': the mouse is captured (Pointer Lock). Click the game to capture, Esc to release. Mouse X turns, mouse Y tilts.
//             A crosshair marks the screen centre and cam.aimRay (camera centre ray) is what the spear and the rod aim along.
//   'free'  : not captured (yet). The cursor aims as before; holding the right mouse button and dragging turns the camera.
//   'edge'  : Pointer Lock was refused or does not exist (for example a sandboxed frame). Same as 'free', and the camera also
//             turns while the cursor rests in the outer 12% of the screen.
//   'touch' : a finger dragged on the game turns the camera; the crosshair aims, as in 'locked'.
// The wheel zooms in every mode. cam.yaw is the camera heading (forward = (sin yaw, 0, cos yaw)); WASD is relative to it.
//
// The camera never goes under the terrain or below the waves: the boom is shortened smoothly where the ground is in the
// way, and the final position is kept above the ground and the water surface.
// update(dt) allocates nothing.
import * as THREE from 'three';
import { SHARED } from './shared.js';

const KEY = 'tidewright.look.v1';
const SENS = 0.0023;                  // radians per pixel of mouse travel at sensitivity 1
const TOUCH_SENS = 0.0055, DRAG_SENS = 0.005;
const EDGE = 0.12;                    // edge-pan zone: outer 12% of the screen on each side
const EDGE_YAW = 1.7, EDGE_PITCH = 0.9;   // radians per second at the very edge
const HELM_PITCH = [0.2, 1.42], FOOT_PITCH = [0.06, 1.4], DIVE_PITCH = [0.5, 1.45];
const HELM_IDLE = 2.0, HELM_SAILING = 0.8;   // drift back behind the boat after 2 s without looking, when moving faster than 0.8 m/s
const GROUND_CLEAR = 0.55, WATER_CLEAR = 0.6, MIN_BOOM = 2.2;
const ESC_GUARD = 300;                // ms after the mouse is released by Esc during which that same Esc is still swallowed
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth01 = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

function loadOpts() {
  const o = { sens: 1, invertY: false };
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && typeof s === 'object') { if (Number.isFinite(s.sens)) o.sens = clamp(s.sens, 0.2, 3); o.invertY = !!s.invertY; } } catch (e) { /* storage blocked */ }
  return o;
}

const CSS = `
.twc-cross { position: fixed; left: 50%; top: 50%; width: 18px; height: 18px; margin: -9px 0 0 -9px; pointer-events: none; display: none; z-index: 5; opacity: 0.9; }
.twc-cross.on { display: block; }
.twc-cross::before, .twc-cross::after { content: ''; position: absolute; filter: drop-shadow(0 0 1.5px rgba(4, 20, 32, 0.95)); }
.twc-cross::before { left: 8px; top: 0; width: 2px; height: 18px; background: linear-gradient(#eaf7ff 0 5px, transparent 5px 13px, #eaf7ff 13px); }
.twc-cross::after { top: 8px; left: 0; height: 2px; width: 18px; background: linear-gradient(90deg, #eaf7ff 0 5px, transparent 5px 8px, #ffd27a 8px 10px, transparent 10px 13px, #eaf7ff 13px); }
.twc-hint { position: fixed; left: 50%; top: calc(148px + env(safe-area-inset-top, 0px)); transform: translateX(-50%); padding: 8px 14px; border-radius: 10px;
  background: rgba(8,30,46,0.72); color: #eaf7ff; font: 13px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: center;
  max-width: calc(100vw - 64px); pointer-events: none; opacity: 0; transition: opacity .3s; z-index: 5; }
.twc-hint.show { opacity: 1; }
`;

export function createCamera({ camera, renderer, player, boat, ocean, world, state, getFishing = () => null, uiOpen = () => false }) {
  const el = renderer.domElement;
  const opts = loadOpts();
  const saveOpts = () => { try { localStorage.setItem(KEY, JSON.stringify(opts)); } catch (e) { /* storage blocked */ } };

  // ---------------- view state ----------------
  let camYaw = boat.heading, followYaw = boat.heading, orbit = 0, helmOff = 0, pitchFoot = 0.3, pitchDive = 1.0;
  let zoom = 1.5, footZoom = 1, footDistS = 9, diveView = false, diveMix = 0, footMix = 0, lookY = 0, first = true;
  let pitchNow = 0.62, distNow = 117, pull = 1, idleT = 99, lookAct = 0, wasFoot = false;
  const pivot = new THREE.Vector3(), pivotS = new THREE.Vector3(), camPos = new THREE.Vector3(), lead = new THREE.Vector3(), want = new THREE.Vector3();
  const focus = new THREE.Vector3();
  const aim = { origin: new THREE.Vector3(), direction: new THREE.Vector3(0, 0, 1) };

  // ---------------- input state ----------------
  const lockSupported = typeof el.requestPointerLock === 'function' && 'pointerLockElement' in document;
  let captured = false, lockFailed = !lockSupported, everLocked = false, pending = 0 /* 0 none, 1 from a click, 2 automatic */, pendingAt = 0;
  let selfExit = false, wantRelock = false, escAt = -1e9, forced = false;
  let dragging = false, lastX = 0, lastY = 0, touchId = -1, touchMode = false, skipMove = false;
  const edge = { on: false, x: 0, y: 0 };
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  // ---------------- DOM: crosshair, hint ----------------
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const cross = document.createElement('div'); cross.className = 'twc-cross'; cross.setAttribute('aria-hidden', 'true'); document.body.appendChild(cross);
  const hintEl = document.createElement('div'); hintEl.className = 'twc-hint'; hintEl.setAttribute('role', 'status'); document.body.appendChild(hintEl);
  let crossOn = false, hintT = 0, hintShown = false, saidClick = false, saidFallback = false, hintText = '';
  function say(text, seconds) { hintText = text; hintEl.textContent = text; hintT = seconds; if (!hintShown) { hintShown = true; hintEl.classList.add('show'); } }
  function hush() { hintT = 0; if (hintShown) { hintShown = false; hintEl.classList.remove('show'); } }

  // ---------------- looking ----------------
  /** Turn the view by angles in radians: dyaw > 0 turns right, dpitch > 0 tilts the view down (the camera rises). */
  function turn(dyaw, dpitch) {
    if (player.mode === 'helm') {
      orbit = wrap(orbit - dyaw);
      const base = lerp(0.62, 1.15, diveMix);
      helmOff = clamp(helmOff + dpitch, HELM_PITCH[0] - base, HELM_PITCH[1] - base);
    } else {
      camYaw = wrap(camYaw - dyaw);
      if (diveMix > 0.5) pitchDive = clamp(pitchDive + dpitch, DIVE_PITCH[0], DIVE_PITCH[1]);
      else pitchFoot = clamp(pitchFoot + dpitch, FOOT_PITCH[0], FOOT_PITCH[1]);
    }
    idleT = 0; lookAct = 1;
  }
  /** Mouse travel in pixels (movementX, movementY). Applies sensitivity and invert-Y. */
  function look(dx, dy, k = SENS * opts.sens) {
    turn(clamp(dx, -150, 150) * k, clamp(dy, -150, 150) * k * (opts.invertY ? -1 : 1));   // the clamp drops the rare wild jump some browsers report
  }
  /** Cursor position in normalised screen coordinates (-1..1, y up) for the edge-pan fallback; on = false when it left the game. */
  function pointerAt(nx, ny, on = true) {
    const lim = 1 - 2 * EDGE;
    edge.x = Math.sign(nx) * smooth01((Math.abs(nx) - lim) / (1 - lim));
    edge.y = Math.sign(ny) * smooth01((Math.abs(ny) - lim) / (1 - lim));
    edge.on = on && (edge.x !== 0 || edge.y !== 0);
  }

  // ---------------- Pointer Lock ----------------
  function lockFail() {
    const kind = pending; pending = 0;
    // A refusal only means "not available here" if the lock has never worked. Later refusals are passing (browsers
    // refuse a new lock for about a second after Esc), so the player simply clicks again.
    if (kind === 1 && !everLocked) { lockFailed = true; if (!saidFallback && !coarse) { saidFallback = true; say('Mouse look is not available here, so move the cursor to the screen edge to turn.', 8); } }
  }
  function requestLock(kind) {
    if (!lockSupported || lockFailed || captured || pending) return false;
    pending = kind; pendingAt = performance.now();
    try { const p = el.requestPointerLock(); if (p && typeof p.catch === 'function') p.catch(() => { if (pending) lockFail(); }); }
    catch (e) { lockFail(); }
    return true;
  }
  function releaseLock() {
    if (forced) { forced = false; setCaptured(false, true); return; }
    if (document.pointerLockElement === el) { selfExit = true; try { document.exitPointerLock(); } catch (e) { /* ignore */ } }
  }
  function setCaptured(on, byUs) {
    if (on === captured) return;
    captured = on;
    if (on) { everLocked = true; edge.on = false; dragging = false; skipMove = true; if (hintText.startsWith('Click')) hush(); }
    else if (!byUs) escAt = performance.now();
  }
  document.addEventListener('pointerlockchange', () => {
    const on = document.pointerLockElement === el;
    if (on) pending = 0;
    setCaptured(on, selfExit); if (!on) selfExit = false;
  });
  document.addEventListener('pointerlockerror', () => { if (pending) lockFail(); });

  // Left click on the game captures the mouse. That click is not passed on as an action (capture phase, before player.js).
  window.addEventListener('pointerdown', (e) => {
    if (e.target !== el) return;
    if (e.pointerType === 'touch') {
      touchMode = true;
      if (touchId < 0) { touchId = e.pointerId; lastX = e.clientX; lastY = e.clientY; }
      return;
    }
    if (e.button === 2) { if (!captured) { dragging = true; lastX = e.clientX; lastY = e.clientY; } return; }
    if (e.button !== 0 || captured || coarse || state.paused || uiOpen()) return;
    if (requestLock(1)) e.stopPropagation();
  }, true);
  window.addEventListener('pointerup', (e) => { if (e.button === 2) dragging = false; if (e.pointerId === touchId) touchId = -1; });
  window.addEventListener('pointercancel', (e) => { if (e.pointerId === touchId) touchId = -1; });
  window.addEventListener('blur', () => { dragging = false; touchId = -1; edge.on = false; });
  document.documentElement.addEventListener('mouseleave', () => { edge.on = false; });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') {
      if (e.pointerId === touchId) { look(e.clientX - lastX, e.clientY - lastY, TOUCH_SENS * opts.sens); lastX = e.clientX; lastY = e.clientY; }
      return;
    }
    touchMode = false;
    if (captured) {   // the first move after capturing can carry the jump to the lock position: skip it
      if (skipMove) skipMove = false; else if (document.pointerLockElement === el) look(e.movementX || 0, e.movementY || 0);
      return;
    }
    if (dragging) { look(e.clientX - lastX, e.clientY - lastY, DRAG_SENS * opts.sens); lastX = e.clientX; lastY = e.clientY; edge.on = false; return; }
    if (lockFailed && e.target === el) pointerAt(e.clientX / window.innerWidth * 2 - 1, 1 - e.clientY / window.innerHeight * 2);
    else edge.on = false;
  });
  window.addEventListener('wheel', (e) => {
    if (e.target !== el && !captured) return;
    const k = 1 + Math.sign(e.deltaY) * 0.1;
    if (player.mode === 'helm') zoom = clamp(zoom * k, 0.45, 2.4); else footZoom = clamp(footZoom * k, 0.6, 2.2);
  }, { passive: true });
  // The Esc that releases the mouse does nothing else: no pause menu, no reeling in. The next Esc works as usual.
  // (Most browsers keep that Esc to themselves; this covers the ones that also send it to the page.)
  const escBlocked = () => captured || performance.now() - escAt < ESC_GUARD;
  window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && escBlocked()) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);

  // ---------------- settings rows (added to the settings panel when it exists; no change to settings.js) ----------------
  let rowsDone = false, rowsT = 0, sensEl = null, sensVal = null, invEl = null;
  function syncRows() { if (!sensEl) return; sensEl.value = String(Math.round(opts.sens * 100)); sensVal.textContent = Math.round(opts.sens * 100) + '%'; invEl.checked = opts.invertY; }
  function addRows() {
    const panel = document.getElementById('twgPanel');
    if (!panel) return;
    rowsDone = true;
    const a = document.createElement('div'); a.className = 'twg-row';
    a.innerHTML = '<label for="twcSens">Mouse look sensitivity</label><span class="twg-val" id="twcSensVal"></span><input class="twg-full" id="twcSens" type="range" min="20" max="300" step="5">';
    const b = document.createElement('div'); b.className = 'twg-row';
    b.innerHTML = '<label for="twcInv">Invert up and down</label><input id="twcInv" type="checkbox">';
    panel.append(a, b);
    sensEl = a.querySelector('#twcSens'); sensVal = a.querySelector('#twcSensVal'); invEl = b.querySelector('#twcInv');
    sensEl.addEventListener('input', () => { opts.sens = clamp(Number(sensEl.value) / 100, 0.2, 3); saveOpts(); syncRows(); });
    invEl.addEventListener('change', () => { opts.invertY = invEl.checked; saveOpts(); invEl.blur(); });
    syncRows();
  }

  // ---------------- collision ----------------
  // Fraction (0..1) of the boom from p to c that is clear of the ground. A pivot that starts inside the ground (the
  // helm look-ahead point can lie inside the island) is skipped until the boom first comes out.
  function clearFraction(p, c, n) {
    let buried = true, lastOk = 0;
    const dx = c.x - p.x, dy = c.y - p.y, dz = c.z - p.z;
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      if (p.y + dy * f > world.groundAt(p.x + dx * f, p.z + dz * f) + GROUND_CLEAR) { buried = false; lastOk = f; }
      else if (!buried) {
        let a = lastOk, b = f;
        for (let k = 0; k < 4; k++) { const m = (a + b) * 0.5; if (p.y + dy * m > world.groundAt(p.x + dx * m, p.z + dz * m) + GROUND_CLEAR) a = m; else b = m; }
        return a;
      }
    }
    return 1;
  }

  // ---------------- per frame ----------------
  function update(dt) {
    const mode = player.mode, onFoot = mode !== 'helm', paused = !!state.paused;
    const fishing = getFishing(), fishOn = !!(fishing && fishing.active);
    const ui = paused || uiOpen();

    // capture housekeeping: menus and panels need the cursor; give the mouse back to the game when they close
    if (captured && ui) { wantRelock = true; releaseLock(); }
    else if (wantRelock && !ui && !captured) { wantRelock = false; requestLock(2); }
    if (pending && performance.now() - pendingAt > 1500) lockFail();   // neither granted nor refused: treat as refused
    if (!rowsDone && (rowsT -= dt) <= 0) { rowsT = 0.5; addRows(); }

    // hints
    if (!ui && !saidClick && !captured && !lockFailed && !coarse) { saidClick = true; say('Click to look around. Esc frees the mouse.', 7); }
    if (hintT > 0 && !ui) { hintT -= dt; if (hintT <= 0) hush(); }
    const showCross = (captured || touchMode) && !ui;
    if (showCross !== crossOn) { crossOn = showCross; cross.classList.toggle('on', showCross); }

    // edge-pan fallback
    if (edge.on && lockFailed && !captured && !ui && !dragging) turn(edge.x * EDGE_YAW * dt, -edge.y * EDGE_PITCH * dt * (opts.invertY ? -1 : 1));
    idleT += dt; lookAct = Math.max(0, lookAct - dt * 2.5);

    // view blends: dive view at the helm is the Space toggle; on foot it follows the diver underwater
    if (onFoot) diveView = false;
    const diveT = onFoot ? (player.underwater ? 1 : 0) : (diveView ? 1 : 0);
    diveMix += (diveT - diveMix) * Math.min(1, dt * 3);
    SHARED.diveMix.value = diveMix;
    footMix += ((onFoot ? 1 : 0) - footMix) * Math.min(1, dt * 2);

    // yaw. Helm: trails the boat's heading, plus the player's own orbit, which drifts back behind the boat when they
    // stop looking around while sailing. On foot: the camera keeps the heading the player gave it.
    if (!onFoot) {
      if (wasFoot) { followYaw = camYaw; orbit = 0; helmOff = 0; }
      const sailing = Math.abs(boat.speed) > HELM_SAILING && !fishOn;
      if (!paused && !dragging && idleT > HELM_IDLE && sailing) { const k = Math.max(0, 1 - dt * 0.6); orbit *= k; helmOff *= k; }
      followYaw += wrap(boat.heading - followYaw) * Math.min(1, dt * 1.6);
      camYaw = wrap(followYaw + orbit);
    } else { orbit = 0; followYaw = camYaw; }
    wasFoot = onFoot;

    // distance and pitch
    const helmDist = lerp(78, 46, diveMix) * zoom;
    const footBase = mode === 'walk' || mode === 'crew' ? 9 : mode === 'swim' ? 10 : 20 + (state.stat('spearRange') - 8) * 1.1;
    footDistS += (footBase - footDistS) * Math.min(1, dt * 2.5);
    const footPitch = lerp(pitchFoot, pitchDive, diveMix);
    let footDist = footDistS * footZoom;
    // the dive view looks down through the surface: keep the boom long enough for the camera to stay above the water
    if (mode === 'dive') footDist = Math.max(footDist, (WATER_CLEAR + 1.2 - player.position.y) / Math.sin(footPitch));
    const dist = lerp(helmDist, footDist, footMix);
    const pitch = lerp(clamp(lerp(0.62, 1.15, diveMix) + helmOff, HELM_PITCH[0], HELM_PITCH[1]), footPitch, footMix);
    pitchNow = pitch; distNow = dist;

    // pivot: the point the camera looks at
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    focus.copy(onFoot ? player.position : boat.position);
    if (onFoot) {
      // Over the shoulder on land and at the surface (the character stands left of the crosshair). Diving, the view
      // looks ahead of the diver, farther the flatter the camera is tilted (7% to 24% of the boom: about 1.5 to 5 m), so
      // tilting moves the crosshair nearer or farther while the diver stays in the lower half of the screen. While a line
      // is out, lean toward the bobber.
      const shoulder = 0.1 * dist * (1 - diveMix) * (1 - smooth01((pitch - 0.7) / 0.5));
      const ahead = diveMix * dist * lerp(0.07, 0.24, clamp((DIVE_PITCH[1] - pitchDive) / (DIVE_PITCH[1] - DIVE_PITCH[0]), 0, 1));
      want.set(-fz * shoulder + fx * ahead, 0, fx * shoulder + fz * ahead);
      const fl = fishOn && fishing.state !== 'charge' && fishing.state !== 'whip' ? fishing.lookAt : null;   // not while aiming: the aim must not move the view
      if (fl) { lead.set((fl.x - focus.x) * 0.3, 0, (fl.z - focus.z) * 0.3).clampLength(0, 0.3 * dist); want.add(lead); }
      lead.copy(want);
    } else lead.set(fx, 0, fz).multiplyScalar(lerp(0.32, 0.05, diveMix) * dist);   // sailing: look well ahead of the boat
    const footY = mode === 'dive' ? player.position.y + 0.2 : mode === 'swim' ? 0.9 : player.position.y + 1.5;
    lookY += (lerp(lerp(0, -6, diveMix), footY, footMix) - lookY) * Math.min(1, dt * (onFoot ? 5 : 3));
    pivot.set(focus.x + lead.x, lookY, focus.z + lead.z);
    if (onFoot && mode !== 'dive') pivot.y = Math.max(pivot.y, world.groundAt(pivot.x, pivot.z) + 0.4);
    // On foot the pivot follows softly and the view turns rigidly about it, so mouse look is crisp. At the helm the
    // camera position itself trails (the sailing feel), and catches up faster while the player is looking around.
    if (first || !onFoot) pivotS.copy(pivot);
    else { const k = Math.min(1, dt * 10); pivotS.x += (pivot.x - pivotS.x) * k; pivotS.z += (pivot.z - pivotS.z) * k; pivotS.y = pivot.y; }

    // boom, shortened where the ground is in the way
    const yaw = camYaw + Math.PI, cp = Math.cos(pitch), sp = Math.sin(pitch);
    camPos.set(pivotS.x + Math.sin(yaw) * cp * dist, pivotS.y + sp * dist, pivotS.z + Math.cos(yaw) * cp * dist);
    const clear = Math.max(clearFraction(pivotS, camPos, onFoot ? 12 : 18), Math.min(1, MIN_BOOM / dist));
    if (first) pull = clear; else pull += (clear - pull) * Math.min(1, dt * (clear < pull ? 14 : 2.5));
    if (pull < 0.999) camPos.set(pivotS.x + Math.sin(yaw) * cp * dist * pull, pivotS.y + sp * dist * pull, pivotS.z + Math.cos(yaw) * cp * dist * pull);
    if (first) { camera.position.copy(camPos); first = false; }
    else if (footMix > 0.999) camera.position.copy(camPos);
    else camera.position.lerp(camPos, Math.min(1, dt * lerp(lerp(2.5, 9, lookAct), 14, footMix)));
    // never under the terrain or the waves
    const p = camera.position;
    const floor = Math.max(world.groundAt(p.x, p.z) + GROUND_CLEAR - 0.1, ocean.heightAt(p.x, p.z, SHARED.time.value) + WATER_CLEAR);
    if (p.y < floor) p.y = floor;
    camera.lookAt(pivotS);

    aim.origin.copy(p);
    aim.direction.copy(pivotS).sub(p).normalize();
  }

  const cam = {
    update,
    get yaw() { return camYaw; },                       // camera heading; pass to player.update as camYaw
    get pitch() { return pitchNow; },                   // elevation of the camera above its look point, radians
    get distance() { return distNow * pull; },
    get mode() { return captured ? 'locked' : touchMode ? 'touch' : lockFailed ? 'edge' : 'free'; },
    get captured() { return captured; },
    /** { origin, direction } of the screen-centre ray while the crosshair aims (captured or touch), else null (the cursor aims). */
    get aimRay() { return captured || touchMode ? aim : null; },
    centreRay: aim,                                     // the same ray, always (for tests and tools)
    /** True while an Esc press would only free the mouse (captured, or released within the last 0.3 s). Esc is already
     *  swallowed by this module when it is created before menu.js; this is for code that cannot rely on that order. */
    get escGuard() { return escBlocked(); },
    setMouseLook(on) { if (on) requestLock(1); else { wantRelock = false; releaseLock(); } },
    look, turn, pointerAt,                              // input functions (also what the event handlers call)
    /** Turn the on-foot view by d radians without counting as the player looking around (the deck turning under a crew member). */
    addYaw(d) { if (player.mode !== 'helm') camYaw = followYaw = wrap(camYaw + d); },
    get sensitivity() { return opts.sens; }, set sensitivity(v) { opts.sens = clamp(Number(v) || 1, 0.2, 3); saveOpts(); syncRows(); },
    get invertY() { return opts.invertY; }, set invertY(v) { opts.invertY = !!v; saveOpts(); syncRows(); },
    get zoom() { return zoom; }, set zoom(v) { zoom = clamp(Number(v) || 1.5, 0.45, 2.4); },
    get footZoom() { return footZoom; }, set footZoom(v) { footZoom = clamp(Number(v) || 1, 0.6, 2.2); },
    get orbit() { return orbit; }, set orbit(v) { orbit = wrap(v); },          // helm orbit angle away from "behind the boat"
    get diveView() { return diveView; }, set diveView(v) { diveView = !!v; },  // the Space toggle at the helm
    get diveMix() { return diveMix; }, get footMix() { return footMix; },
    /** Set the heading (and optionally pitch) at once, e.g. after loading a save: cam.reset(boat.heading). */
    reset(yaw, pitch) {
      if (yaw != null) { camYaw = followYaw = wrap(yaw); orbit = 0; helmOff = 0; }
      if (pitch != null) { pitchFoot = clamp(pitch, FOOT_PITCH[0], FOOT_PITCH[1]); pitchDive = clamp(pitch, DIVE_PITCH[0], DIVE_PITCH[1]); }
      first = true; wasFoot = player.mode !== 'helm';
    },
    /** Jump the view blends to the current mode without easing (used when a test starts on foot or diving). */
    settle() { const f = player.mode !== 'helm'; footMix = f ? 1 : 0; diveMix = (f ? player.underwater || player.mode === 'dive' : diveView) ? 1 : 0; first = true; wasFoot = f; },
    debug: {
      get state() { return { camYaw, followYaw, orbit, helmOff, pitchFoot, pitchDive, zoom, footZoom, pull, idleT, captured, lockFailed, lockSupported, everLocked, pending, hint: hintShown ? hintText : '', cross: crossOn, edge: edge.on }; },
      /** Tests: behave as if the mouse were captured (headless browsers cannot always grant Pointer Lock). */
      forceCapture(on) { forced = !!on; if (on) setCaptured(true, true); else setCaptured(false, true); },
      /** Tests: behave as if Pointer Lock had been refused. */
      forceFallback() { pending = 1; everLocked = false; lockFail(); },
      escRelease() { forced = false; setCaptured(false, false); },   // as if Esc had released the mouse
      pivot: pivotS, clearFraction,
    },
  };
  return cam;
}

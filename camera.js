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
//
// Diving is the exception: the camera follows the diver under the surface (the "dive rig" below). It sits close behind
// and a little above the diver's shoulder, looks exactly where the mouse points (up at the surface, down a drop-off),
// trails the diver softly and floats a little. It is kept out of the seabed, the reef rock, wrecks (world.reefCollide),
// the boat's hull and the surface by shortening the boom, and it moves in by itself in tight places (caves, hulls).
// SHARED.uw.x says whether the camera itself is under water this frame; dive.js builds the underwater look on that.
// The old top-down dive view is gone on foot; the Space "dive view" at the helm looks steeply down into the water ahead of the bow, the boat low in the picture (HELM_DIVE_*).
// update(dt) allocates nothing.
import { coverAt, stoneAt } from './boom-cover.js';   // under a porch roof the boom may not end while the player stands outside it
import { turns } from './reward-turns.js';
import { SEA } from './sealevel.js';   // the tide: SEA.y, the level of the sea now
import { steadyCamera } from './comfort.js';   // less movement, when the system or the player asks for it
import * as THREE from 'three';
import { onShift, shiftXZ } from './origin.js';   // Phase 11: the moving origin (places here are local metres)
import { SHARED, BODY_NEAR } from './shared.js';

const KEY = 'tidewright.look.v1';
const SENS = 0.0023;                  // radians per pixel of mouse travel at sensitivity 1
const TOUCH_SENS = 0.0055, DRAG_SENS = 0.005;
const EDGE = 0.12;                    // edge-pan zone: outer 12% of the screen on each side
const EDGE_YAW = 1.7, EDGE_PITCH = 0.9;   // radians per second at the very edge
// Looking up (pitch < 0): at the helm, on foot, on deck and at the surface the view tilts up to UP_MIN (about 64 degrees above
// the horizon). The boom swings under the look point but the camera stays above the sea, the ground and the deck (UP_*
// below), low and behind, so the subject (the boat's deck at the helm, the player's head) rises over the lens against the sky.
// Down to UP_FRAME the view is aimed so the subject stays in the frame, in its lower part; past it the view tilts on up to
// UP_MIN and the subject slides out of the bottom (the sky, the clouds, the aurora).
const UP_MIN = -1.12;
const HELM_PITCH = [UP_MIN, 1.53], FOOT_PITCH = [UP_MIN, 1.4], DIVE_PITCH = [-1.3, 1.38];   // dive: negative = the camera is below the diver, looking up
// Dive rig (metres unless noted)
const DIVE_DIST = 5.8, DIVE_MIN = 1.25;       // boom length in open water (times the wheel zoom), and the shortest it gets
const DIVE_SIDE = 0.9, DIVE_RISE = 0.8;     // the camera sits right of and above the line through the diver, so the crosshair is clear
const DIVE_TIGHT = 0.52;                     // boom scale in the tightest place
const DIVE_CLEAR = 0.42, DIVE_SURF = 0.32;   // kept this far from the seabed and rock, and this far below the waves
const DIVE_FOV = 7;                          // degrees wider under water (it feels roomier close in)
const DIVE_NEAR = 0.16;                       // near plane under water (the far plane is left alone: world.extendView owns it)
// Helm view (agent HC). Sailing: low behind the boat, looking out over the bow: the horizon about a quarter of the way down
// the frame and the boat in the lower third, with the sea ahead filling the middle. The look point lies ahead of the bow,
// farther the faster she goes. Space (the dive view): straight down on the boat and the water around her (the small tilt
// keeps her heading up the screen), close enough to see the reef and the fish under her, never down in the rig.
// Standing up from the helm (Phase 14 follow-up): the boom goes from the helm's (78 m and more astern) to the on-foot view's
// 9 m. It came in at up to 150 m/s with a jerk of 0.21 m a frame squared (tests/move/probe.mjs helmStand); now footMix rises at
// `rate` (sitting down keeps its 2) on a smootherstep: jerk 0.08, top speed 80 m/s, within a metre of rest after 1.9 s (1.5).
// Only for standing up: being put on deck from the helm (crew.standAt: a load, the cabin, mooring, tests) keeps the plain blend.
const STAND_UP = { rate: 1.2, shape: 1.5 };
const smoother01 = (x) => x * x * x * (x * (x * 6 - 15) + 10);
const HELM_SAIL_PITCH = 0.185, HELM_SAIL_DIST = 78, HELM_LEAD = [0.27, 0.335], HELM_LEAD_SPEED = 5;   // look-ahead: fraction of the boom, at rest .. at 5 m/s
const HELM_DIVE_PITCH = 1.1, HELM_DIVE_DIST = 34, HELM_DIVE_MIN = 28, HELM_DIVE_LEAD = 0.2;          // MIN: the boom never gets shorter (clear of the masthead)
const helmPitchBase = (m) => lerp(HELM_SAIL_PITCH, HELM_DIVE_PITCH, m);
const HELM_ZOOM = 1.5;   // the wheel's setting until the player turns it (117 m astern of the sloop). The user keeps this default (docs/PHASE8.md); what the wheel is turned to is remembered from one session to the next.
const HELM_IDLE = 2.0, HELM_SAILING = 0.8;   // drift back behind the boat after 2 s without looking, when moving faster than 0.8 m/s
// The view trails her heading (HELM_FOLLOW per second), so a turn swings her across the frame a little. In a hard turn that
// trail grew to 18-22 degrees and she was seen side on; past HELM_LAG rad the rest is taken up quickly (HELM_LAG_K per second),
// so a hard turn holds near 12 degrees and a gentle one is as before (feel, Phase 14).
const HELM_FOLLOW = 1.6, HELM_LAG = 0.17, HELM_LAG_K = 6, HELM_TURN = 0.12;   // HELM_TURN: rad/s of turn that counts as turning
const GROUND_CLEAR = 0.55, WATER_CLEAR = 0.6, MIN_BOOM = 2.2;
// A jolt (cam.nudge(k), k 0..1): the hull striking rock or the bottom gives the view a short damped shake about its own axes,
// at most JOLT_RAD of pitch (a third of it in roll), JOLT_HZ, fading over about JOLT_T s. The lens does not move, so it never
// goes into the ground or the water. Off for players who ask the system for reduced motion.
const JOLT_RAD = 0.022, JOLT_HZ = 9, JOLT_T = 0.13;
// Looking up: the boom's scale at UP_MIN (helm, on foot, swimming; at the helm never nearer than UP_HULL m past her ends), how
// far the look point rises at UP_MIN (m; the helm's times the boat's scale), the camera's height over the deck or the dock
// under the player's feet, and the hard floors under the eased one (m over the sea and the ground).
const UP_PULL_HELM = 0.3, UP_PULL_FOOT = 0.32, UP_PULL_SWIM = 0.6, UP_HULL = 3, UP_RISE_HELM = 4, UP_RISE_FOOT = 0.5;
const UP_DECK = 0.45, UP_SEA_MIN = 0.3, UP_GROUND_MIN = 0.25;
// Framing while looking up: down to UP_FRAME rad of pitch the subject is held UP_O_END rad below the centre of the view at
// most (the lower third; the frame's half height is 19 degrees); UP_O_LO: how far above the centre it may start. The subject:
// the deck's centre (UP_DECK_H m over her origin, times the boat's scale), the head (on foot, swimming).
const UP_FRAME = 0.6, UP_O_END = 0.21, UP_O_LO = -0.07, UP_DECK_H = 1, UP_HEAD_FOOT = 1.5, UP_HEAD_SWIM = 0.25;
// Aboard (mode 'crew') and looking up, the low boom would end inside a deckhouse, a mast or outside her rail below its top: the
// boom stops DECK_PAD m short of them (boat.deckSolid: ship.js's deck boxes with their tops, and her rail), never nearer the look
// point than DECK_MIN m. A box with no top of its own (a tender on chocks, a basket) stands DECK_LOW m over the deck.
const DECK_PAD = 0.15, DECK_MIN = 0.5, DECK_LOW = 0.6;
// Aboard and looking level or down: a deckhouse between the lens and you (the barque's is taller than you are) hid you whole. The view tilts
// over its roof until your chest is in sight, by SEE_MAX rad at most and never steeper than SEE_PITCH.
const SEE_CHEST = 1.05, SEE_MAX = 0.62, SEE_PITCH = 0.95, SEE_OVER = 0.12;
const ESC_GUARD = 300;                // ms after the mouse is released by Esc during which that same Esc is still swallowed
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth01 = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

function loadOpts() {
  const o = { sens: 1, invertY: false, hz: 0, fz: 0 };   // hz, fz: the wheel's zoom at the helm and on foot (0: never turned)
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && typeof s === 'object') { if (Number.isFinite(s.sens)) o.sens = clamp(s.sens, 0.2, 3); o.invertY = !!s.invertY; if (s.hz > 0) o.hz = clamp(s.hz, 0.45, 2.4); if (s.fz > 0) o.fz = clamp(s.fz, 0.6, 2.2); } } catch (e) { /* storage blocked */ }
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
  let camYaw = boat.heading, followYaw = boat.heading, orbit = 0, helmOff = 0, pitchFoot = 0.3, pitchDive = 0.2;
  // A ship's own helm view (ship.js RIG[tier].shipCam, index.html sets cam.shipCam; null on every other boat): her chase
  // camera sits further back (back: boom scale), higher (up: radians more pitch) and looks higher (look: m) so her sails and
  // yards stay in the frame. shipMix eases it in and out (0: exactly the view every other boat has). Helm only: the dive
  // view (Space), the walk camera aboard and the zoom's range are the same as on every boat.
  // min (m, optional): the shortest boom her helm view takes, so a ship brought closer (back < 1) keeps her rig in frame at the nearest zoom.
  // deck (optional, [y, z]: m above the water and forward of her stern post, boat frame): her quarterdeck view. One wheel step in
  // past the nearest zoom at her helm the lens goes aboard, over her poop at about a man's height on a raised step, looking
  // forward along the camera's heading (the mouse still looks round); wheeling out again leaves it. deckMix eases it.
  const SHIP0 = { back: 1, up: 0, look: 0, min: 0, deck: null };
  let shipCam = SHIP0, shipOn = false, shipMix = 0, deckMix = 0;
  const ZOOM_MIN = 0.45, ZOOM_DECK = 0.4, deckEye = new THREE.Vector3(), deckLook = new THREE.Vector3();
  const zoomMin = () => (shipOn && shipCam.deck ? ZOOM_DECK : ZOOM_MIN);
  let boatScale = 1, boatScaleTo = 1;   // helm boom scale for the boat's size (index.html sets cam.boatScale from the shipyard tier; 1 = the sloop)
  let standPl = player.placed | 0, standK = 0, zoom = opts.hz || HELM_ZOOM, footZoom = opts.fz || 1, castBack = 0, castCfg = null, footDistS = 9, diveView = false, diveMix = 0, footMix = 0, lookY = 0, first = true;
  let helmHead = boat.heading;   // her heading at the last update (how fast she turns)
  let jolt = 0, joltT = 9;   // cam.nudge: the shake's size (rad) and its age (s)
  let pitchNow = HELM_SAIL_PITCH, distNow = 117, helmLead = HELM_LEAD[0], pull = 1, idleT = 99, lookAct = 0, wasFoot = false;
  // dive rig
  const base = new THREE.Vector3(), dOrigin = new THREE.Vector3(), dCam = new THREE.Vector3(), dDir = new THREE.Vector3(), dRight = new THREE.Vector3(),
    dUp = new THREE.Vector3(), dLook = new THREE.Vector3(), dTmp = new THREE.Vector3(), dTmp2 = new THREE.Vector3(), dVel = new THREE.Vector3();
  let uw = 0, dFirst = true, dPull = 1, dTight = 1, dDistS = DIVE_DIST, dPitchS = 0.2, dRoll = 0, dYawPrev = 0, dSlide = 0, dHid = false, dSqueeze = false, dProbe = 0, wasDive = false, under = false, dSea = 0, dFov = 0;
  const dProbes = new Float32Array(8);
  const baseFov = camera.fov, baseNear = camera.near;
  let projKey = 0;
  const pivot = new THREE.Vector3(), pivotS = new THREE.Vector3(), camPos = new THREE.Vector3(), lead = new THREE.Vector3(), want = new THREE.Vector3();
  const focus = new THREE.Vector3();
  // surface swim (agent F, Phase 4): the view leads the swimmer a little, heaves slowly with the swell (the horizon never
  // tilts), and is lifted over a passing crest smoothly
  const swimLead = new THREE.Vector3();
  // Between water, land and boat (Phase 14, move): the look point is kept continuous. Wading, the view's height blends from a
  // walker's to a swimmer's with the depth (WADE_LOOK: from thigh deep to the depth where you swim), so wading in or out
  // never lifts or drops it at once; through a scripted move (a climb out, a ladder, a jump in) it blends with the move;
  // and when the view changes between the helm's and the on-foot one, the look point starts where it was and eases over.
  // A change that would still jump (the mode changes and the look height or point differs) is carried: the old value is kept
  // as an offset that fades out on an S curve (CARRY_Y, CARRY_P seconds), so the view starts and ends its move gently.
  const WADE_LOOK = [0.55, 1.15], CARRY_Y = 0.6, CARRY_P = 0.8, CARRY_D = 0.9;
  let footBasePrev = 9, distOff = 0, distT = 9, distOn = false, footDistB = 9;
  const pivOff = new THREE.Vector3(), pivPrev = new THREE.Vector3();
  let pivWasFoot = null, pivT = 9, footPrevY = 0, footPrevMode = null, footOff = 0, footT = 9;
  const carryK = (t, T) => (t >= T ? 0 : 1 - smooth01(t / T));
  let swimSea = 0, swimFloor = 0, swimBoom = 1, swimLift = 0;
  let dLeadY = 0;   // dive rig: how far the followed point leads the diver up or down
  const aim = { origin: new THREE.Vector3(), direction: new THREE.Vector3(0, 0, 1) };

  // ---------------- input state ----------------
  const lockSupported = typeof el.requestPointerLock === 'function' && 'pointerLockElement' in document;
  let captured = false, lockFailed = !lockSupported, everLocked = false, pending = 0 /* 0 none, 1 from a click, 2 automatic */, pendingAt = 0;
  let selfExit = false, wantRelock = false, escAt = -1e9, forced = false;
  let dragging = false, lastX = 0, lastY = 0, touchId = -1, touchMode = false, skipMove = false;
  let padMode = false;   // a controller is in use (gamepad.js: the crosshair aims, no mouse capture)
  const edge = { on: false, x: 0, y: 0 };
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  // ---------------- DOM: crosshair, hint ----------------
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const cross = document.createElement('div'); cross.className = 'twc-cross'; cross.setAttribute('aria-hidden', 'true'); document.body.appendChild(cross);
  const hintEl = document.createElement('div'); hintEl.className = 'twc-hint'; hintEl.setAttribute('role', 'status'); document.body.appendChild(hintEl);
  let crossOn = false, hintHidden = false, hintT = 0, hintShown = false, saidClick = false, saidFallback = false, hintText = '';
  function say(text, seconds) { hintText = text; hintEl.textContent = text; hintT = seconds; if (!hintShown) { hintShown = true; hintEl.classList.add('show'); } }
  function hush() { hintT = 0; if (hintShown) { hintShown = false; hintEl.classList.remove('show'); } }

  // ---------------- looking ----------------
  const rodIn = { x: 0, y: 0 }, FIGHT_LOOK = 0.35;
  /** Turn the view by angles in radians: dyaw > 0 turns right, dpitch > 0 tilts the view down (the camera rises). */
  function turn(dyaw, dpitch) {
    // a fish on: the same movement leans the rod (rodhand.js takes rodIn), and the view turns less, so the fish stays in it
    const fz = getFishing();
    if (fz && fz.state === 'fight') { rodIn.x += dyaw; rodIn.y -= dpitch; dyaw *= FIGHT_LOOK; dpitch *= FIGHT_LOOK; }
    if (player.mode === 'helm') {
      orbit = wrap(orbit - dyaw);
      const base = helmPitchBase(diveMix);
      helmOff = clamp(helmOff + dpitch, HELM_PITCH[0] - base, HELM_PITCH[1] - base);
    } else {
      camYaw = wrap(camYaw - dyaw);
      if (player.mode === 'dive') pitchDive = clamp(pitchDive + dpitch, DIVE_PITCH[0], DIVE_PITCH[1]);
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
    if (e.button !== 0 || captured || coarse || padMode || state.paused || uiOpen()) return;   // (a controller's trigger is no click to capture the mouse)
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
  let zoomSave = 0;
  window.addEventListener('wheel', (e) => {
    if (e.target !== el && !captured) return;
    const k = 1 + Math.sign(e.deltaY) * 0.1;
    if (player.mode === 'helm') zoom = clamp(zoom * k, zoomMin(), 2.4); else footZoom = clamp(footZoom * k, 0.6, 2.2);
    if (player.mode === 'helm') opts.hz = Math.max(ZOOM_MIN, zoom); else opts.fz = footZoom;
    clearTimeout(zoomSave); zoomSave = setTimeout(saveOpts, 600);
  }, { passive: true });
  // The Esc that releases the mouse does nothing else: no pause menu, no reeling in. The next Esc works as usual.
  // (Most browsers keep that Esc to themselves; this covers the ones that also send it to the page.)
  const escBlocked = () => captured || performance.now() - escAt < ESC_GUARD;
  window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && escBlocked()) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);

  // ---------------- settings rows (added to the settings panel when it exists; no change to settings.js) ----------------
  let rowsDone = false, rowsT = 0, sensEl = null, sensVal = null, invEl = null;
  // The knob runs on a log scale from 20% to 300%, so 100% sits where it looks like the middle, not at 30%.
  const SENS_MIN = 0.2, SENS_MAX = 3, SENS_STEPS = 1000;
  const sensToKnob = (s) => Math.round(SENS_STEPS * Math.log(clamp(s, SENS_MIN, SENS_MAX) / SENS_MIN) / Math.log(SENS_MAX / SENS_MIN));
  const knobToSens = (k) => { const v = SENS_MIN * Math.pow(SENS_MAX / SENS_MIN, clamp(Number(k) / SENS_STEPS, 0, 1)); return Math.abs(v - 1) < 0.02 ? 1 : v; };
  function syncRows() { if (!sensEl) return; sensEl.value = String(sensToKnob(opts.sens)); sensVal.textContent = Math.round(opts.sens * 100) + '%'; invEl.checked = opts.invertY; }
  function addRows() {
    const panel = document.getElementById('twgPanel');
    if (!panel) return;
    rowsDone = true;
    const a = document.createElement('div'); a.className = 'twg-row';
    a.innerHTML = '<label for="twcSens">Mouse look sensitivity</label><span class="twg-val" id="twcSensVal"></span><input class="twg-full" id="twcSens" type="range" min="0" max="1000" step="1">';
    const b = document.createElement('div'); b.className = 'twg-row';
    b.innerHTML = '<label for="twcInv">Invert up and down</label><input id="twcInv" type="checkbox">';
    panel.append(a, b);
    sensEl = a.querySelector('#twcSens'); sensVal = a.querySelector('#twcSensVal'); invEl = b.querySelector('#twcInv');
    sensEl.addEventListener('input', () => { opts.sens = clamp(knobToSens(sensEl.value), 0.2, 3); saveOpts(); syncRows(); });
    invEl.addEventListener('change', () => { opts.invertY = invEl.checked; saveOpts(); invEl.blur(); });
    syncRows();
  }

  // ---------------- collision ----------------
  // Fraction (0..1) of the boom from p to c that is clear of the ground. A pivot that starts inside the ground (the
  // helm look-ahead point can lie inside the island) is skipped until the boom first comes out.
  // free(x, y, z): above the ground and (when the game sets cam.solidAt, e.g. discoveries.solidAt) outside cave rock
  // On foot the boom also stops at solid boxes (house walls, the market stall, huts): world.boxesNear. A box carries its own
  // height as `top` (town houses); the others are taken as low (a rowboat, a crate) or a stall-sized (3.4 m) block.
  let boxBoom = false; const boomBoxes = [];
  // the boxes near any point of the boom, asked for once (it was asked again for each of its 13 to 17 points, and each asking goes through every
  // place that has walls of its own). A copy: the world gives the same list back filled anew each time.
  function gatherBoxes(p, c) {
    boomBoxes.length = 0; if (!world.boxesNear) return;
    const bs = world.boxesNear((p.x + c.x) / 2, (p.z + c.z) / 2, Math.hypot(c.x - p.x, c.z - p.z) / 2 + 0.4); for (let i = 0; i < bs.length; i++) boomBoxes.push(bs[i]);
  }
  function inBox(x, y, z) {
    const bs = boomBoxes;
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i], c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < b.hw + 0.15 && Math.abs(lz) < b.hd + 0.15 && y < (b.top ?? world.groundAt(b.x, b.z) + (Math.min(b.hw, b.hd) < 1 ? 1.8 : 3.4))) return true;
    }
    return false;
  }
  // Aboard: her deck boxes (houses, masts, deck cargo) and the space outside her rail below its top, in boat space (+x port,
  // +z bow, y up from her origin), riding her heel and pitch. deckFrame() takes her pose once a frame; inDeck() then tests a point.
  let deckBoom = false, deckD = null;
  const dQ = new THREE.Quaternion(), dP = new THREE.Vector3(), dL = new THREE.Vector3();
  const table = (Z, A, z) => { if (z <= Z[0]) return A[0]; for (let i = 1; i < Z.length; i++) if (z <= Z[i]) return lerp(A[i - 1], A[i], (z - Z[i - 1]) / (Z[i] - Z[i - 1])); return A[A.length - 1]; };
  let railX = 0, railY = 0;
  function railAt(R, z) {   // railX, railY: the half breadth and the top of her rail at z (rows [z, x, y], stern to stem)
    let a = R[0], b = R[0], t = 0;
    if (z >= R[R.length - 1][0]) a = b = R[R.length - 1];
    else if (z > R[0][0]) for (let i = 1; i < R.length; i++) if (z <= R[i][0]) { a = R[i - 1]; b = R[i]; t = (z - a[0]) / (b[0] - a[0]); break; }
    railX = lerp(a[1], b[1], t); railY = lerp(a[2], b[2], t);
  }
  function deckFrame() {
    const g = boat.group; deckD = boat.deckSolid && g ? boat.deckSolid : null;
    if (deckD) { dP.copy(g.position); dQ.copy(g.quaternion).invert(); }
    return !!deckD;
  }
  function inDeck(x, y, z) {
    const D = deckD; dL.set(x - dP.x, y - dP.y, z - dP.z).applyQuaternion(dQ);
    const lx = dL.x, ly = dL.y, lz = dL.z, ax = Math.abs(lx), dy = table(D.Z, D.Y, lz);
    if (ly < dy - 0.3) return false;   // under her deck (the sea and the floors are the other checks' business)
    const B = D.boxes;
    for (let i = 0; i < B.length; i++) {
      const b = B[i];
      if ((b.cx !== undefined ? Math.abs(lx - b.cx) < b.hx + DECK_PAD : ax < b.x + DECK_PAD) && lz > b.z0 - DECK_PAD && lz < b.z1 + DECK_PAD && ly < (b.top ?? dy + DECK_LOW) + DECK_PAD) return true;
    }
    const R = D.rail;
    if (R && R.length > 1) {
      railAt(R, lz);
      if ((ax > railX - DECK_PAD || lz < D.Z[0] + DECK_PAD || lz > D.Z[D.Z.length - 1] - DECK_PAD) && ly < railY + DECK_PAD) return true;
    }
    return false;
  }
  // How much steeper than pitch the view must be to see the player's chest over her houses: the steepest line from it to the near edge of a roof
  // that the view crosses (plan, boat space). Masts (narrow) see through already and what stands low on deck hides only the legs.
  let climbing = false, seeTilt = 0;
  function tiltOver(pitch, yaw, dist) {
    const D = deckD, q = player.position; dL.set(q.x - dP.x, q.y + SEE_CHEST - dP.y, q.z - dP.z).applyQuaternion(dQ);
    const x0 = dL.x, y0 = dL.y, z0 = dL.z, l = Math.cos(pitch) * dist; dL.set(Math.sin(yaw) * l, 0, Math.cos(yaw) * l).applyQuaternion(dQ);
    const dx = dL.x, dz = dL.z; let need = 0;
    for (const b of D.boxes) {
      if (!(b.top > y0) || b.hx !== undefined || b.x < 0.5) continue;
      let a = 0, e = 1; const cut = (p, d, lo, hi) => { if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) e = -1; return; } const u = (lo - p) / d, v = (hi - p) / d; a = Math.max(a, Math.min(u, v)); e = Math.min(e, Math.max(u, v)); };
      cut(x0, dx, -b.x, b.x); cut(z0, dz, b.z0, b.z1);
      if (e > a && a > 0.02) need = Math.max(need, Math.atan2(b.top + SEE_OVER - y0, a * l));
    }
    return need > pitch ? Math.min(SEE_MAX, Math.max(0, Math.min(need, SEE_PITCH) - pitch)) : 0;
  }
  // (the boom on foot is walked twice along the same points, bare and with the walls: the ground under the last ones is kept)
  let pullT0 = 9, inRoom = false, sideK = 1;   // how much of the shoulder's room is taken (update)
  const gX = new Float64Array(16).fill(NaN), gZ = new Float64Array(16), gH = new Float64Array(16); let gI = 0;
  const groundOnBoom = (x, z) => {
    if (boxBoom) for (let i = 0; i < 16; i++) if (gX[i] === x && gZ[i] === z) return gH[i];
    const g = world.groundAt(x, z); gX[gI] = x; gZ[gI] = z; gH[gI] = g; gI = (gI + 1) & 15; return g;
  };
  // (in a room its own walls and ceiling say it all: the hood over the door outside had his head in it on the threshold)
  const free = (x, y, z) => y > groundOnBoom(x, z) + GROUND_CLEAR && !(cam.solidAt && cam.solidAt(x, y, z)) && !(boxBoom && (inBox(x, y, z) || (inRoom ? stoneAt(x, y, z) : coverAt(player.position, x, y, z)))) && !(deckBoom && inDeck(x, y, z));
  function clearFraction(p, c, n) {
    let buried = true, lastOk = 0;
    const dx = c.x - p.x, dy = c.y - p.y, dz = c.z - p.z;
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      if (free(p.x + dx * f, p.y + dy * f, p.z + dz * f)) { buried = false; lastOk = f; }
      else if (!buried) {
        let a = lastOk, b = f;
        for (let k = 0; k < 4; k++) { const m = (a + b) * 0.5; if (free(p.x + dx * m, p.y + dy * m, p.z + dz * m)) a = m; else b = m; }
        return a;
      }
    }
    return 1;
  }

  // On foot with a bank, a wall or a boulder close behind him: how much steeper the view must be to stand off over it, instead of ending against the
  // back of his head. The least of a few tilts that gives CLEAR_M, or the best of them if it gives a good deal more room than none, and 3 m at the least (nearer, it looks down on his hat). (Not in a room.)
  const TILTS = [0.2, 0.4, 0.6, 0.78], CLEAR_M = 4.2, TILT_TOP = 1.3;
  let tiltT = 0;   // the tilt taken: kept until the view without it is open all the way, or it is itself closed (so it does not come and go beside a shed)
  function roomAt(p, yaw, l, n) {
    const c = Math.cos(p); head.set(player.position.x, pivotS.y, player.position.z); dTmp2.set(head.x + Math.sin(yaw) * c * l, head.y + Math.sin(p) * l, head.z + Math.cos(yaw) * c * l);   // (from his own place: the shoulder's room comes and goes with the boom, and the two drove each other in and out)
    boxBoom = true; gatherBoxes(head, dTmp2); let f = clearFraction(head, dTmp2, n); if (p > pitchNow + 0.05) f = Math.min(f, waistFraction(dTmp2, n)); boxBoom = false; return f * l;
  }
  /** The free share of a boom of length l from (x, y, z). */
  function boomAt(x, y, z, p, yaw, l) {
    const c = Math.cos(p); head.set(x, y, z); dTmp2.set(x + Math.sin(yaw) * c * l, y + Math.sin(p) * l, z + Math.cos(yaw) * c * l);
    boxBoom = true; gatherBoxes(head, dTmp2); const f = clearFraction(head, dTmp2, 12); boxBoom = false; return f;
  }
  // (looking over a roof or a boulder: its edge may not come between the lens and the middle of him either: his own, not the point beside his shoulder)
  const waist = new THREE.Vector3(), head = new THREE.Vector3();
  const waistFraction = (c, n) => clearFraction(waist.set(player.position.x, pivotS.y - 0.7, player.position.z), c, n * 2);
  let openBack = false;   // (this frame there is room all the way behind him: tight() need not ask again)
  function tiltClear(pitch, yaw, dist) {
    openBack = false;
    const l = Math.min(CLEAR_M, dist * 0.9), held = tiltT > 0;
    if (inRoom) return tiltT = 0;
    const r0 = roomAt(pitch, yaw, held ? dist : l, held ? 14 : 8); if (r0 >= (held ? dist : l) - 0.01) { openBack = l >= TIGHT[1]; return tiltT = 0; }
    if (held && pitch + tiltT <= TILT_TOP && roomAt(pitch + tiltT, yaw, l, 8) >= l - 0.01) return tiltT;
    let best = 0, room = Math.max(3, Math.min(r0, l) + 0.8); if (room >= l) return tiltT = 0;
    for (const t of TILTS) { if (pitch + t > TILT_TOP) break; const r = roomAt(pitch + t, yaw, l, 8); if (r >= l - 0.01) return tiltT = t; if (r > room) { room = r + 0.4; best = t; } }
    return tiltT = best;
  }

  // In a tight place (a wall, a cliff or a room's wall close behind him, and no way up over it) the boom does not just run in against his head: the lens
  // slides to one side of him and a little up, looking the same way as before, so the middle of the picture is open and he stands at its edge. Which
  // side: the one with more room, the right one when there is little in it. What of him is still very near the lens thins out (SHARED.bodyNear). It is
  // all worked out from where he stands and the way he looks, never from the lens itself, so it cannot drive itself in and out. TIGHT: m of
  // room behind him, all of it .. none of it; TIGHT_SIDE, TIGHT_UP: m to the side and up (TIGHT_LOW: right up against him); TIGHT_NEAR: the near plane there.
  const TIGHT = [2.3, 3.4], TIGHT_SIDE = 0.5, TIGHT_UP = 0.12, TIGHT_LOW = -0.06, TIGHT_NEAR = 0.2, tHead = new THREE.Vector3(), tAt = new THREE.Vector3(), tEnd = new THREE.Vector3();
  let tightK = 0, tSide = 1, tHold = 0, tS = 0, tB = 0, tOut = 9, tRoom = 0, tReach = 0, tDown = 0, tStep = 9;   // (tStep: how fast tightK may go: the lens no faster than 7 m a second between the two views)
  const tightUp = (b) => lerp(TIGHT_LOW, TIGHT_UP, smooth01((b - 0.5) / 1.3));   // close in: past his shoulder, not over it
  /** How far the lens may go to that side of him (tReach, 0..1 of TIGHT_SIDE), and how much room there is behind that place (tRoom, m). */
  function besideHim(side, rx, rz, dx, dy, dz, l) {
    tAt.set(head.x + rx * side * TIGHT_SIDE, head.y + TIGHT_UP, head.z + rz * side * TIGHT_SIDE); tReach = clearFraction(head, tAt, 4); tAt.lerpVectors(head, tAt, tReach);
    if (!free(tAt.x, tAt.y, tAt.z)) { tReach = tRoom = 0; return 0; }
    tEnd.set(tAt.x - dx * l, tAt.y - dy * l, tAt.z - dz * l); tRoom = clearFraction(tAt, tEnd, 9) * l; return tReach + 0.4 * Math.min(tRoom, 2.5);
  }
  /** Moves camPos to the place beside him, by tightK; tAt is then the point the lens looks at. p: the view's tilt, dist: the open boom. */
  function tight(dt, on, p, to, dist) {
    const c = Math.cos(p), dx = Math.sin(camYaw) * c, dy = -Math.sin(p), dz = Math.cos(camYaw) * c, rx = -Math.cos(camYaw), rz = Math.sin(camYaw), l = Math.min(TIGHT[1], dist); let want = 0;
    if (on && !openBack) { const r = roomAt(to, camYaw + Math.PI, l, 12); want = 1 - smooth01((r - TIGHT[0]) / (TIGHT[1] - TIGHT[0])); }
    openBack = false; if (first) tightK = want; else { const d = want - tightK; tightK = Math.abs(d) < 0.002 ? want : tightK + clamp(d * Math.min(1, dt * (d > 0 ? 9 : 3)), -tStep * dt, tStep * dt); }
    if (tightK <= 0) { SHARED.bodyNear.value.x = 0; tHold = 0; tDown = 0; tStep = 2; return; }
    head.set(player.position.x, pivotS.y, player.position.z); const far = Math.min(3, l); tEnd.set(head.x - dx * far, head.y, head.z - dz * far); boxBoom = true; gatherBoxes(head, tEnd);
    let a = besideHim(tSide, rx, rz, dx, dy, dz, far), reach = tReach, room = tRoom; tHold += dt;
    if (tightK < 0.02 || first || (a < 1.7 && tHold > 0.5)) { const b = besideHim(-tSide, rx, rz, dx, dy, dz, far); if (b > a + (first || tightK < 0.02 ? (tSide > 0 ? 0.25 : -0.25) : 0.45)) { tSide = -tSide; reach = tReach; room = tRoom; tHold = 0; } }
    let s = tSide * reach * TIGHT_SIDE; const wide = 0.52 * Math.min(1, camera.aspect / 1.78) * room;   // (no farther aside than leaves him in the picture: nearer than that one looks through him)
    if (wide < Math.abs(s)) { s = tSide * Math.max(0.06, wide); tAt.set(head.x + rx * s, head.y + TIGHT_UP, head.z + rz * s); tEnd.set(tAt.x - dx * room, tAt.y - dy * room, tAt.z - dz * room); room *= clearFraction(tAt, tEnd, 6); }
    boxBoom = false; const b = Math.max(0.15, room - 0.08);   // (what blocks it is counted 0.15 m thicker than it is)
    if (first || tightK < 0.02) { tS = s; tB = b; tHead.copy(head); }
    else { tS += (s - tS) * Math.min(1, dt * 7); tOut = b < tB - 1e-3 ? 0 : tOut + dt; if (b < tB) tB += Math.max((b - tB) * Math.min(1, dt * 14), -dt * 18); else if (tOut > 0.35) tB += (b - tB) * Math.min(1, dt * 3); const k = Math.min(1, dt * 16); tHead.x += (head.x - tHead.x) * k; tHead.y += (head.y - tHead.y) * k; tHead.z += (head.z - tHead.z) * k; if (tHead.distanceToSquared(head) > 4) tHead.copy(head); }
    const e = smooth01(tightK), g = 1 - smooth01((tB - 0.72) / 0.12);   // (g: right up against him all of him goes, not just what is nearest: belt and buttons would hang in the air)
    SHARED.bodyNear.value.set(tightK, lerp(BODY_NEAR[0], 1.7, g), lerp(BODY_NEAR[1], 2.3, g));
    tAt.set(tHead.x + rx * tS, tHead.y + tightUp(tB), tHead.z + rz * tS);   // (the point beside his head)
    tEnd.set(tAt.x - dx * tB, tAt.y - dy * tB, tAt.z - dz * tB); tStep = 5 / Math.max(0.5, camPos.distanceTo(tEnd)); camPos.lerp(tEnd, e);
    // (nearer than 1.5 m the level view would lose him under its lower edge: it looks down a little, just so far that his chest stays in it; not when the player looks up, nor right against a wall, where he has gone and only the ground would be left to see)
    const down = clamp(Math.atan2(tEnd.y - tHead.y + 0.5, Math.max(0.05, tB)) - p - 0.29, 0, 0.85) * e * (1 - g) * smooth01((p + 0.35) / 0.49); tDown = first ? down : tDown + (down - tDown) * Math.min(1, dt * 6);
    const q = p + tDown; tAt.set(tEnd.x + Math.sin(camYaw) * Math.cos(q) * 6, tEnd.y - Math.sin(q) * 6, tEnd.z + Math.cos(camYaw) * Math.cos(q) * 6);
  }

  // ---------------- dive rig ----------------
  // True where the dive camera must not be: in the seabed, in reef rock or a wreck (world.reefCollide), in the boat's hull.
  function diveBlocked(q, clearance) {
    if (q.y < world.groundAt(q.x, q.z) + clearance) return true;
    if (world.reefCollide) { dTmp2.copy(q); if (world.reefCollide(dTmp2, clearance)) return true; }
    if (cam.solidAt && cam.solidAt(q.x, q.y, q.z)) return true;   // caves and tunnels (discoveries.js)
    if (q.y > -1.6) {   // the hull: the same ellipse that keeps swimmers out (player.js), a little larger
      const h = boat.heading, bx = Math.sin(h), bz = Math.cos(h), dx = q.x - boat.position.x, dz = q.z - boat.position.z;
      const H = boat.hullShape, a = (dx * bx + dz * bz - (H ? H.c : 0.2)) / (H ? H.a + 0.4 : 4.3), b = (dx * bz - dz * bx) / (H ? H.b + 0.4 : 1.85);   // hullShape: a bigger hull (shipyard.js)
      if (a * a + b * b < 1) return true;
    }
    return false;
  }
  // Fraction (0..1) of the way from a to b that is clear for the dive camera; `top` is the highest y allowed (the surface).
  function diveClear(a, b, top) {
    const N = 14, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    let ok = 0;
    for (let i = 1; i <= N; i++) {
      const f = i / N;
      dTmp.set(a.x + dx * f, a.y + dy * f, a.z + dz * f);
      if (dTmp.y > top || diveBlocked(dTmp, DIVE_CLEAR)) {
        let lo = ok, hi = f;
        for (let k = 0; k < 4; k++) { const m = (lo + hi) * 0.5; dTmp.set(a.x + dx * m, a.y + dy * m, a.z + dz * m); if (dTmp.y > top || diveBlocked(dTmp, DIVE_CLEAR)) hi = m; else lo = m; }
        return lo;
      }
      ok = f;
    }
    return 1;
  }
  /** Works out the dive camera (dCam, looking along dDir at dLook). Called while the diver is, or was just, under water. */
  function updateDive(dt) {
    const t = SHARED.time.value, pp = player.position, fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    dSea = ocean.heightAt(pp.x, pp.z, t);
    const top = dSea - DIVE_SURF;
    // the diver's shoulders, followed softly (a little slower up and down): the camera has some weight
    // (going down or up, the point leads the diver a little, so the view shows where they are heading and they do not sink to the edge of the frame)
    dLeadY = dFirst ? 0 : dLeadY + (clamp(player.velocity.y, -3, 3) * 0.3 - dLeadY) * Math.min(1, dt * 2.5);
    dTmp.set(pp.x, Math.min(pp.y + 0.3 + dLeadY, top - 0.25), pp.z);
    if (dFirst) dOrigin.copy(dTmp);
    else {
      const kh = Math.min(1, dt * 8), kv = Math.min(1, dt * 5.5);
      dOrigin.x += (dTmp.x - dOrigin.x) * kh; dOrigin.z += (dTmp.z - dOrigin.z) * kh; dOrigin.y += (dTmp.y - dOrigin.y) * kv;
      if (dOrigin.distanceToSquared(dTmp) > 9) dOrigin.copy(dTmp);   // teleported
      // the smoothed point must stay in open water (it trails round corners): fall back toward the diver
      if (diveBlocked(dOrigin, 0.2)) dOrigin.lerp(dTmp, 0.5);
    }
    // tight places: probe around the diver, a couple of directions per frame; walls close by bring the camera in
    for (let n = 0; n < 2; n++) {
      const i = dProbe; dProbe = (dProbe + 1) % 8;
      const a = camYaw + i * Math.PI / 4, r = 2.6;
      dTmp.set(pp.x + Math.sin(a) * r, pp.y + (i % 2 ? 2.1 : 1.0), pp.z + Math.cos(a) * r);   // above the diver's level: a sloping seabed is not a wall
      dProbes[i] = diveBlocked(dTmp, 0.1) ? 1 : 0;
    }
    let shut = 0; for (let i = 0; i < 8; i++) shut += dProbes[i];
    const tightT = lerp(1, DIVE_TIGHT, smooth01((shut - 1) / 4));
    dTight += (tightT - dTight) * Math.min(1, dt * (tightT < dTight ? 3.5 : 1.1));
    const sp = Math.hypot(player.velocity.x, player.velocity.y, player.velocity.z);
    const distT = DIVE_DIST * footZoom * dTight * (1 + 0.1 * smooth01((sp - 2.6) / 1.2));
    dDistS += (distT - dDistS) * Math.min(1, dt * 3);
    const k = clamp(dDistS / DIVE_DIST, 0.45, 1.3), side = DIVE_SIDE * k, rise = DIVE_RISE * k;

    // the view direction is exactly the player's, whatever is in the way
    dPitchS = pitchDive;
    const cp = Math.cos(dPitchS), sn = Math.sin(dPitchS);
    dDir.set(fx * cp, -sn, fz * cp); dRight.set(-fz, 0, fx); dUp.crossVectors(dRight, dDir);

    // the boom, shortened where anything is in the way (quick in, slow out)
    dCam.copy(dOrigin).addScaledVector(dDir, -dDistS).addScaledVector(dRight, side).addScaledVector(dUp, rise);
    // Looking up from near the seabed (or down from just under the waves) the camera would end up in the sand (or the
    // air): slide it along the bottom (or the surface) instead of jamming it against the diver. The view stays open.
    const gC = world.groundAt(dCam.x, dCam.z) + DIVE_CLEAR + 0.1;
    let slide = 0;
    if (dCam.y < gC && gC < top) slide = gC - dCam.y; else if (dCam.y > top) slide = top - dCam.y;
    dSlide = dFirst ? slide : dSlide + (slide - dSlide) * Math.min(1, dt * 10);
    dCam.y += dSlide;
    const clear = Math.max(diveClear(dOrigin, dCam, top + 0.05), Math.min(1, DIVE_MIN / dDistS));
    dPull = dFirst ? clear : dPull + (clear - dPull) * Math.min(1, dt * (clear < dPull ? 16 : 2.2));
    dCam.sub(dOrigin).multiplyScalar(dPull).add(dOrigin);
    // a slow float, as if the camera were another swimmer
    if (!steadyCamera()) dCam.addScaledVector(dUp, Math.sin(t * 0.83) * 0.045 + Math.sin(t * 0.31 + 1.7) * 0.03).addScaledVector(dRight, Math.sin(t * 0.57 + 0.6) * 0.04);
    // last resort: out of the rock, above the seabed, below the waves
    if (world.reefCollide) world.reefCollide(dCam, DIVE_CLEAR - 0.06);
    // In a tight corner (the bilge of a wreck's hold) the push out of one wall can leave the lens against another, and the
    // shortest boom (DIVE_MIN) can still reach into the planking: then the boom comes in toward the diver's shoulders (or, when
    // a deck is right over them, the diver) until it is clear. So close in, the view is through the diver's eyes (below).
    dSqueeze = false;
    if (cam.solidAt && cam.solidAt(dCam.x, dCam.y, dCam.z)) {
      const O = !cam.solidAt(dOrigin.x, dOrigin.y, dOrigin.z) ? dOrigin : !cam.solidAt(pp.x, pp.y, pp.z) ? pp : null;
      if (O) {
        let lo = 0, hi = 1;
        for (let k = 0; k < 6; k++) { const m = (lo + hi) * 0.5; dTmp.lerpVectors(O, dCam, m); if (cam.solidAt(dTmp.x, dTmp.y, dTmp.z)) hi = m; else lo = m; }
        dCam.lerpVectors(O, dCam, lo); dSqueeze = dCam.distanceToSquared(pp) < 2.56;   // within 1.6 m: through the diver's eyes
      }
    }
    const g = world.groundAt(dCam.x, dCam.z) + DIVE_CLEAR - 0.04, s = ocean.heightAt(dCam.x, dCam.z, t) - DIVE_SURF + 0.06;
    if (g < s) dCam.y = clamp(dCam.y, g, s); else dCam.y = (g + s) * 0.5 - 0.05;
    dLook.copy(dCam).addScaledVector(dDir, Math.max(4, dDistS));
    // The camera never rolls: the horizon stays level however the diver turns (the body may bank; the view does not).
    // (It used to lean into turns by up to 3 degrees and sway by a third of one; dRoll stays 0 for cam.debug.)
    dYawPrev = camYaw;
    dFirst = false;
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
    if (!ui && !saidClick && !captured && !lockFailed && !coarse && !turns.busy()) { saidClick = true; say('Click to look around. Esc frees the mouse.', 7); }
    if (hintT > 0 && !ui) { hintT -= dt; if (hintT <= 0) hush(); }
    if (ui !== hintHidden) { hintHidden = ui; hintEl.style.visibility = ui ? 'hidden' : ''; }   // a menu or panel is up: the hint would show through it and overlap its title
    const showCross = (captured || touchMode || padMode) && !ui;
    if (showCross !== crossOn) { crossOn = showCross; cross.classList.toggle('on', showCross); }

    // edge-pan fallback
    if (edge.on && lockFailed && !captured && !ui && !dragging) turn(edge.x * EDGE_YAW * dt, -edge.y * EDGE_PITCH * dt * (opts.invertY ? -1 : 1));
    idleT += dt; lookAct = Math.max(0, lookAct - dt * 2.5);

    // Below deck (cabins.js sets cam.room): the room places the camera itself, inside the cabin and riding the boat.
    // Mouse look still turns camYaw / pitchFoot; leaving the room snaps back to the on-foot view.
    if (cam.room && onFoot) {
      const r = cam.room(dt, camYaw, pitchFoot, camera);
      diveView = false; diveMix = 0; SHARED.diveMix.value = 0; footMix = standK = 1; uw = 0; dFov = 0; under = false; SHARED.uw.value.x = SHARED.see.value.w = tightK = SHARED.bodyNear.value.x = 0;
      first = true; wasFoot = true; wasDive = false; pitchNow = pitchFoot; distNow = r.dist; pull = 1;
      const key = -1e6 - Math.round(r.fov * 100);
      if (key !== projKey) { projKey = key; camera.fov = r.fov; camera.near = r.near; camera.updateProjectionMatrix(); }
      aim.origin.copy(camera.position); camera.getWorldDirection(aim.direction);
      return;
    }

    // view blends: dive view at the helm is the Space toggle; on foot it follows the diver underwater
    if (onFoot) diveView = false;
    const diveT = onFoot ? (player.underwater ? 1 : 0) : (diveView ? 1 : 0);
    diveMix += (diveT - diveMix) * Math.min(1, dt * 3);
    SHARED.diveMix.value = diveMix;
    // (which curve the boom takes, see fmS: at either end the two curves are the same, so it switches at once there; between,
    // after a quick sit-stand, it moves over slowly)
    // (put on deck by crew.standAt since the last helm frame, player.placed: standK is left where it is and footMix rises at
    // lerp(2, rate, standK), so from the helm's settled view, standK 0, the blend is exactly the plain one: tests/cam/freelook.mjs)
    const placed = onFoot && (player.placed | 0) !== standPl;
    if (!onFoot) standPl = player.placed | 0;
    if (placed) { /* standK stays */ }
    else if (onFoot ? footMix < 0.005 : footMix > 0.995) standK = onFoot ? 1 : 0; else standK += ((onFoot ? 1 : 0) - standK) * Math.min(1, dt * STAND_UP.shape);
    footMix += ((onFoot ? 1 : 0) - footMix) * Math.min(1, dt * (onFoot ? (placed ? lerp(2, STAND_UP.rate, standK) : STAND_UP.rate) : 2));
    // On foot the dive is the dive rig's (below); the surface path under it frames a diver like a swimmer, and the
    // two are blended by `uw` as the diver goes under or comes up. gm is the helm's dive view only.
    const diving = mode === 'dive', gm = onFoot ? 0 : diveMix;
    if (diving && !wasDive) { pitchDive = clamp(pitchFoot * 0.7, DIVE_PITCH[0], DIVE_PITCH[1]); dFirst = uw < 0.01; }
    else if (!diving && wasDive) pitchFoot = clamp(Math.max(pitchDive, 0.24), FOOT_PITCH[0], FOOT_PITCH[1]);
    wasDive = diving;
    // coming up: the view starts back to the surface camera in the last metre, so the lens is out of the water with the
    // swimmer's head instead of watching their legs from below for a moment
    const rising = diving && player.velocity.y > 0.8 && player.position.y > ocean.heightAt(player.position.x, player.position.z, SHARED.time.value) - 1.25;
    if (rising) pitchFoot = clamp(Math.max(pitchDive, 0.24), FOOT_PITCH[0], FOOT_PITCH[1]);
    uw = clamp(uw + (diving && !rising ? dt : -dt) / 0.85, 0, 1);

    // yaw. Helm: trails the boat's heading, plus the player's own orbit, which drifts back behind the boat when they
    // stop looking around while sailing. On foot: the camera keeps the heading the player gave it.
    if (!onFoot) {
      if (wasFoot) { followYaw = camYaw; orbit = 0; helmOff = 0; }
      const sailing = Math.abs(boat.speed) > HELM_SAILING && !fishOn;
      if (!paused && !dragging && idleT > HELM_IDLE && sailing) { const k = Math.max(0, 1 - dt * 0.6); orbit *= k; helmOff *= k; }
      followYaw += wrap(boat.heading - followYaw) * Math.min(1, dt * HELM_FOLLOW);
      { const lag = wrap(boat.heading - followYaw), over = Math.abs(lag) - HELM_LAG, turn = dt > 0 ? wrap(boat.heading - helmHead) / dt : 0;
        // a hard turn (she turns the way the view trails): the trail past HELM_LAG is taken up fast. Not when the view only
        // swings back behind her (sitting down at the helm, or a still boat): that keeps its slow swing.
        if (over > 0 && Math.abs(turn) > HELM_TURN && Math.sign(turn) === Math.sign(lag)) followYaw += Math.sign(lag) * over * Math.min(1, dt * HELM_LAG_K); }
      camYaw = wrap(followYaw + orbit);
    } else { orbit = 0; followYaw = camYaw; }
    wasFoot = onFoot; helmHead = boat.heading;

    // distance and pitch
    boatScale += (boatScaleTo - boatScale) * Math.min(1, dt * 2);   // a bigger boat (shipyard tiers) is framed from further off
    { const to = shipOn && !onFoot ? 1 : 0; shipMix += (to - shipMix) * Math.min(1, dt * 1.5); if (Math.abs(to - shipMix) < 1e-3) shipMix = to; }
    const sk = shipMix * (1 - diveMix);   // (0 on every boat but a ship, so their numbers are untouched)
    let helmDist = lerp(HELM_SAIL_DIST * zoom, Math.max(HELM_DIVE_DIST * zoom, HELM_DIVE_MIN), diveMix) * boatScale * (sk > 0 ? lerp(1, shipCam.back, sk) : 1);
    if (sk > 0 && shipCam.min > 0) helmDist = Math.max(helmDist, lerp(helmDist / lerp(1, shipCam.back, sk), shipCam.min, sk));   // a ship's nearest boom (min, m): her rig stays in frame at the nearest zoom
    helmLead += (lerp(HELM_LEAD[0], HELM_LEAD[1], smooth01(Math.abs(boat.speed) / HELM_LEAD_SPEED)) - helmLead) * Math.min(1, dt * 0.7);   // farther ahead the faster she goes
    const footBase = mode === 'walk' || mode === 'crew' ? 9 : mode === 'swim' || diving ? 10 : 20 + (state.stat('spearRange') - 8) * 1.1;   // (the last is the helm's: stepping off the boat eases in from it)
    // (a new boom length for the new mode: from the old one on an S curve, CARRY_D s, so the lens does not set off at once)
    // (after a reset, a teleport or a load, the boom eases as it always did, footDistB; the carry only follows a mode change
    // made in play, and starts from wherever the boom is)
    footDistB += (footBase - footDistB) * Math.min(1, dt * 2.5);
    if (first) { distOn = false; footBasePrev = footBase; }
    else if (footBase !== footBasePrev) { distOff = footDistS - footBase; distT = 0; distOn = true; footBasePrev = footBase; } else distT += dt;
    footDistS = distOn ? footBase + (distT < CARRY_D ? distOff * carryK(distT, CARRY_D) : 0) : footDistB;
    const footPitch = diving ? Math.max(pitchFoot, 0.3) : pitchFoot;
    swimBoom += ((mode === 'swim' && Math.hypot(player.velocity.x, player.velocity.z) > 2.6 ? 1.07 : 1) - swimBoom) * Math.min(1, dt * 1.2);   // a sprint: the view drops back a touch
    // fly casting (fly.js castBack): the close view crops the high back cast, so ease back while casting and home after
    if (fishing && fishing.cam) castCfg = fishing.cam;
    if (castCfg) { const to = fishing && fishing.castBack ? 1 : 0; castBack += (to - castBack) * (1 - Math.exp(-dt / (to ? castCfg.in : castCfg.out))); if (castBack < 0.002) castBack = 0; }
    const footDist = footDistS * (castBack > 0 ? lerp(footZoom, Math.max(footZoom, castCfg.zoom), castBack) : footZoom) * swimBoom;
    // (the boom and its tilt go between the helm's and the on-foot view on an eased curve: they start and finish gently, so
    // the view does not fly back at full speed the moment you sit down at the helm)
    // (standing up from the helm, the boom comes in from far astern on a curve that starts more gently still: STAND_UP. The two
    // curves meet at 0 and 1, and standK moves between them slowly, so a quick sit-stand-sit never jumps)
    const fmS = lerp(smooth01(footMix), smoother01(footMix), standK);
    const dist = lerp(helmDist, footDist, fmS);
    const pitch = lerp(clamp(helmPitchBase(diveMix) + (sk > 0 ? sk * shipCam.up : 0) + helmOff, HELM_PITCH[0], HELM_PITCH[1]), footPitch, fmS);
    // looking up: u is how far below level (0..1 at UP_MIN); the boom comes in early (pullT), the look point rises
    const u = pitch < 0 ? clamp(pitch / UP_MIN, 0, 1) : 0, pullT = smooth01(u * 1.6), up = smooth01(u);
    let boom = dist;
    if (u > 0) {
      const H = boat.hullShape, r = (H ? H.a + Math.abs(H.c) : 4.1) + UP_HULL, c = Math.cos(pitch);   // r: clear of her hull (hullShape: shipyard.js)
      const helmBoom = Math.max(dist * lerp(1, UP_PULL_HELM, pullT), Math.min(dist, r / c));   // well behind her at the water, the hull and the rig over the lens
      boom = lerp(helmBoom, dist * lerp(1, mode === 'swim' ? UP_PULL_SWIM : UP_PULL_FOOT, pullT), fmS);
    }
    const deckY = u > 0 && onFoot && (mode === 'walk' || mode === 'crew') ? player.position.y + UP_DECK : -1e9;   // aboard or on a dock: not through the planking
    pitchNow = pitch; distNow = boom;

    // pivot: the point the camera looks at
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    focus.copy(onFoot ? player.position : boat.position);
    if (onFoot) {
      // Over the shoulder on land and at the surface (the character stands left of the crosshair). Diving, the view
      // looks ahead of the diver, farther the flatter the camera is tilted (7% to 24% of the boom: about 1.5 to 5 m), so
      // tilting moves the crosshair nearer or farther while the diver stays in the lower half of the screen. While a line
      // is out, lean toward the bobber.
      if (mode === 'walk' && !under) {   // boom short, or a wall, a rock or a bank at that side: less of it (0.9 m to the side at a boom of 1.3 m put him out of the picture). A room has its own small view.
        const q = player.position, room = inRoom = !!(cam.solidAt && cam.solidAt(q.x, q.y + 6, q.z)), s = 0.1 * dist, x = q.x - fz * s, z = q.z + fx * s, y = q.y + 1.5;
        const to = room ? (cam.solidAt(x, y, z) ? 0 : clamp(boomAt(x, y, z, pitch, camYaw + Math.PI, Math.min(dist, 4)) * 1.4 - 0.2, 0, 1)) : world.groundAt(x, z) + 0.4 > y || stoneAt(x, y, z) || (cam.solidAt && cam.solidAt(x, y, z)) ? 0 : Math.min(pull, boomAt(x, y, z, pitch + seeTilt, camYaw + Math.PI, dist));   // (not by the boom as it is now alone: the two drove each other in and out while he stood still)
        sideK = first ? to : sideK + (to - sideK) * Math.min(1, dt * 8);
      } else { inRoom = false; sideK = first ? 1 : sideK + (1 - sideK) * Math.min(1, dt * 8); }
      const shoulder = 0.1 * dist * (1 - smooth01((pitch - 0.7) / 0.5)) * sideK;
      want.set(-fz * shoulder, 0, fx * shoulder);
      const fl = fishOn && fishing.state !== 'charge' && fishing.state !== 'whip' ? fishing.lookAt : null;   // not while aiming: the aim must not move the view
      if (fl) { lead.set((fl.x - focus.x) * 0.3, 0, (fl.z - focus.z) * 0.3).clampLength(0, 0.3 * dist); want.add(lead); }
      // swimming: look where the swimmer is going (0.4 s ahead, eased), so there is more water ahead than behind
      const sl = mode === 'swim' ? 0.4 : 0;
      swimLead.x += (player.velocity.x * sl - swimLead.x) * Math.min(1, dt * 1.6); swimLead.z += (player.velocity.z * sl - swimLead.z) * Math.min(1, dt * 1.6);
      want.add(swimLead);
      lead.copy(want);
    } else lead.set(fx, 0, fz).multiplyScalar(lerp(helmLead, HELM_DIVE_LEAD, diveMix) * dist * (1 - pullT));   // sailing: look well ahead of the bow (looking up: toward her)
    // swimming: the look point follows the swell under the swimmer, slowly and only part of the way: a long gentle heave
    // (wading: k 0..1 from thigh to chest deep, the swimmer's look height taking over; a scripted move into or out of the
    // water: tr 0..1 along it, from the one look height to the other)
    const AT = player.animState, trK = onFoot && AT && AT.transit ? AT.toMode : null, wetNow = mode === 'swim' || mode === 'dive';
    const tr = trK && trK !== 'helm' && wetNow !== (trK === 'swim' || trK === 'dive') ? smooth01(AT.u) : -1;
    const seaHere = mode === 'walk' || tr >= 0 ? ocean.heightAt(player.position.x, player.position.z, SHARED.time.value) : SEA.y;
    const wadeK = mode === 'walk' && tr < 0 ? smooth01((seaHere - player.position.y - WADE_LOOK[0]) / (WADE_LOOK[1] - WADE_LOOK[0])) : 0;
    const swimT = mode === 'swim' && tr < 0 ? (player.position.y - SEA.y + 0.1) * (steadyCamera() ? 0.25 : 0.7) : wadeK > 0 ? wadeK * (seaHere - SEA.y) * 0.7 : tr >= 0 ? (seaHere - SEA.y) * 0.7 : 0;
    swimSea += (swimT - swimSea) * Math.min(1, dt * (first ? 1e9 : mode === 'swim' || wadeK > 0 || tr >= 0 ? 0.8 : 3));
    const walkY = player.position.y + 1.5, swimY = SEA.y + 0.9 + swimSea;
    let footY = tr >= 0 ? (wetNow ? lerp(swimY, walkY, tr) : lerp(walkY, swimY, tr))
      : mode === 'dive' ? Math.max(player.position.y + 0.2, SEA.y + 0.2) : mode === 'swim' ? swimY : wadeK > 0 ? lerp(walkY, Math.max(walkY, swimY), wadeK) : walkY;
    if (first) { footOff = 0; footT = 9; }
    else if (onFoot && footPrevMode !== null && mode !== footPrevMode && mode !== 'helm' && footPrevMode !== 'helm') { footOff = footOff * carryK(footT, CARRY_Y) + footPrevY - footY; footT = 0; }
    else footT += dt;
    if (footT < CARRY_Y) footY += footOff * carryK(footT, CARRY_Y);
    footPrevY = footY; footPrevMode = first ? null : mode;
    lookY += (lerp(SEA.y + lerp(0, -6, diveMix) + (sk > 0 ? sk * shipCam.look : 0), footY, footMix) - lookY) * Math.min(1, dt * (onFoot ? 5 : 3));
    pivot.set(focus.x + lead.x, u > 0 ? lookY + up * lerp(UP_RISE_HELM * boatScale, UP_RISE_FOOT, footMix) : lookY, focus.z + lead.z);
    if (onFoot && mode !== 'dive') pivot.y = Math.max(pivot.y, world.groundAt(pivot.x, pivot.z) + 0.4);
    // the helm's view and the on-foot one look at different points (her middle and ahead of her bow, or the player): at the
    // change the look point starts where it was and eases over, so climbing aboard, standing up or sitting down never snaps the view
    if (first || pivWasFoot === null) { pivOff.set(0, 0, 0); pivT = 9; }
    else if (onFoot !== pivWasFoot) { pivOff.multiplyScalar(carryK(pivT, CARRY_P)).add(pivPrev).sub(pivot); pivT = 0; }
    else pivT += dt;
    pivWasFoot = onFoot;
    if (pivT < CARRY_P) pivot.addScaledVector(pivOff, carryK(pivT, CARRY_P));
    pivPrev.copy(pivot);
    // On foot the pivot follows softly and the view turns rigidly about it, so mouse look is crisp. At the helm the
    // camera position itself trails (the sailing feel), and catches up faster while the player is looking around.
    if (first || !onFoot) pivotS.copy(pivot);
    else { const k = Math.min(1, dt * 10); pivotS.x += (pivot.x - pivotS.x) * k; pivotS.z += (pivot.z - pivotS.z) * k; pivotS.y = pivot.y; }

    // boom, shortened where the ground is in the way
    const yaw = camYaw + Math.PI;
    { const to = u === 0 && mode === 'crew' && deckFrame() ? tiltOver(pitch, yaw, dist) : u === 0 && mode === 'walk' && !under ? tiltClear(pitch, yaw, dist) : 0; climbing = mode === 'walk' && to - seeTilt > 0.06; const arc = 20 * dt / Math.max(1, pull * dist); seeTilt = first ? to : seeTilt + (mode === 'walk' ? clamp((to - seeTilt) * Math.min(1, dt * (climbing ? 7 : 3.5)), -arc, arc) : (to - seeTilt) * Math.min(1, dt * 3.5)); if (seeTilt < 1e-4) seeTilt = 0; }
    const tilted = pitch + (u > 0 ? 0 : seeTilt), cp = Math.cos(tilted), sp = Math.sin(tilted);
    if (u > 0) {   // looking up: the boom's end is kept above the sea, the ground and the deck before the collision test
      camPos.set(pivotS.x + Math.sin(yaw) * cp * boom, pivotS.y + sp * boom, pivotS.z + Math.cos(yaw) * cp * boom);
      camPos.y = Math.max(camPos.y, world.groundAt(camPos.x, camPos.z) + GROUND_CLEAR + 0.05, ocean.heightAt(camPos.x, camPos.z, SHARED.time.value) + WATER_CLEAR, deckY);
    } else camPos.set(pivotS.x + Math.sin(yaw) * cp * dist, pivotS.y + sp * dist, pivotS.z + Math.cos(yaw) * cp * dist);
    let clear = Math.max(clearFraction(pivotS, camPos, onFoot ? 12 : 18), Math.min(1, MIN_BOOM / boom));
    if (onFoot && mode !== 'dive') {   // a wall behind you: the boom comes in as far as 0.8 m rather than ending inside the house
      boxBoom = true; gatherBoxes(pivotS, camPos); let cb = clearFraction(pivotS, camPos, 12); if (seeTilt > 0.05 && mode === 'walk') cb = Math.min(cb, waistFraction(camPos, 12)); boxBoom = false;
      if (cb < clear) clear = Math.max(cb, Math.min(1, 0.8 / boom));
    }
    // aboard and looking up: not through her deckhouses, masts or rails. The boom eases in and out as everywhere, but never past
    // the first one it meets (so the lens is never inside one while it eases).
    let deckCap = 1;
    if (u > 0 && mode === 'crew' && deckFrame()) {
      deckBoom = true; const cd = clearFraction(pivotS, camPos, 24); deckBoom = false;
      if (cd < 1) { deckCap = Math.max(cd, Math.min(1, DECK_MIN / boom)); clear = Math.min(clear, deckCap); }
    }
    if (mode === 'walk' && tiltT > 0 && seeTilt > 0 && !first) clear = Math.max(clear, Math.min(1, 2.6 / boom));   // (on its way up over a rock the lens does not first run in against him: it is over the top a moment later)
    const risen = mode === 'walk' && seeTilt > 0.12 && pull * dist < 3;   // (looking over what is behind him there is room again: out at once, or for a second one sees nothing but his hat)
    if (first) pull = clear; else { const d = (clear - pull) * Math.min(1, dt * (clear < pull ? 14 : risen ? 6 : 2.5)); pullT0 = d < -1e-4 ? 0 : pullT0 + dt; pull += mode !== 'walk' ? d : d < 0 ? Math.max(d, -dt * 26 / boom) : pullT0 > 0.6 || risen ? d : 0; }   // (on foot no faster than 26 m a second, the tilt no faster than 20: at the first frame of a long way in it leapt 2 m; and out again only when it has been clear for a while, so a row of posts or stones does not pump it)
    if (pull > deckCap) pull = deckCap;
    if (u > 0) { if (pull < 0.999) camPos.sub(pivotS).multiplyScalar(pull).add(pivotS); }
    else if (pull < 0.999) camPos.set(pivotS.x + Math.sin(yaw) * cp * dist * pull, pivotS.y + sp * dist * pull, pivotS.z + Math.cos(yaw) * cp * dist * pull);
    if (u === 0 && mode === 'walk' && !under && !inRoom && pull * dist < 2.2) camPos.y += 0.6 * (1 - smooth01((pull * dist - 0.9) / 1.3));   // with nowhere else to go: over his shoulder, not against the back of his head
    if (onFoot) tight(dt, mode === 'walk' && !under && uw < 0.01, tilted, pitch + (u > 0 ? 0 : tiltT), dist); else tightK = SHARED.bodyNear.value.x = 0;
    if (first) { base.copy(camPos); first = false; }
    else if (footMix > 0.999) base.copy(camPos);
    else base.lerp(camPos, Math.min(1, dt * lerp(lerp(2.5, 9, lookAct), 14, footMix)));
    // never under the terrain or the waves
    const gB = world.groundAt(base.x, base.z), sB = ocean.heightAt(base.x, base.z, SHARED.time.value);
    const floor = Math.max(gB + GROUND_CLEAR - 0.1, sB + WATER_CLEAR, deckY);
    // (swimming, or looking up: the floor is followed quickly up and slowly down, so a crest lifts the view once instead of
    // jogging it. Looking up it is never left more than 3 m off, never snaps, and never comes nearer the sea, the ground or
    // the deck than UP_SEA_MIN, UP_GROUND_MIN or 0.15 m less than UP_DECK: those floors follow the swell itself, so no jump.)
    if (u > 0) {
      swimFloor = Math.abs(floor - swimFloor) > 3 ? floor : swimFloor + (floor - swimFloor) * Math.min(1, dt * (floor > swimFloor ? 9 : 0.9));
      swimFloor = Math.max(swimFloor, gB + UP_GROUND_MIN, sB + UP_SEA_MIN, deckY - 0.15);
    } else swimFloor = mode !== 'swim' || swimFloor < floor - 0.35 ? floor : swimFloor + (floor - swimFloor) * Math.min(1, dt * (floor > swimFloor ? 9 : 0.9));
    // lifted over a crest while swimming, the look point rises with the camera: the view heaves, the horizon stays put
    const lift = mode === 'swim' && base.y < swimFloor ? swimFloor - base.y : 0;
    if (base.y < swimFloor) base.y = swimFloor;
    swimLift += (lift - swimLift) * Math.min(1, dt * (mode === 'swim' ? 30 : 4));
    const p = camera.position;
    if (uw > 0) {
      // diving: the dive rig, eased in from (and back out to) the swimmer's view as the diver crosses the surface
      updateDive(dt);
      const e = smooth01(uw);
      p.copy(base).lerp(dCam, e);
      if (e < 1) {   // crossing the surface: the lens goes through the waterline quickly (a view cut in half by it is hard to read)
        const sy = ocean.heightAt(p.x, p.z, SHARED.time.value), h = p.y - sy, ah = Math.abs(h);
        p.y += (h * (ah + 0.55) / (ah + 0.2) - h) * Math.sin(Math.PI * e);
      }
      if (e < 1) { lookPoint(p, pitch, u, mode); dTmp.lerp(dLook, e); camera.lookAt(dTmp); } else camera.lookAt(dLook);
    } else {
      p.copy(base); const lt = u > 0 || swimLift > 1e-4 ? lookPoint(p, pitch, u, mode) : pivotS; dFirst = true;
      { const to = sk > 0.5 && shipCam.deck && zoom < ZOOM_MIN - 1e-6 ? 1 : 0; deckMix += (to - deckMix) * Math.min(1, dt * 2.5); if (Math.abs(to - deckMix) < 1e-3) deckMix = to; }
      if (deckMix > 0) {   // a ship's quarterdeck view (shipCam.deck)
        const D = shipCam.deck, hx = Math.sin(boat.heading), hz = Math.cos(boat.heading), e = smooth01(deckMix), dn = clamp(0.1 + helmOff * 0.8, -0.5, 0.9);
        deckEye.set(boat.position.x + hx * D[1], boat.position.y + D[0], boat.position.z + hz * D[1]);
        deckLook.set(deckEye.x + Math.sin(camYaw) * 30, deckEye.y - Math.tan(dn) * 30, deckEye.z + Math.cos(camYaw) * 30);
        p.lerp(deckEye, e); dTmp2.copy(lt).lerp(deckLook, e); camera.lookAt(dTmp2);
      } else if (tightK > 0) {   // (the two views' directions blended, not their points: these lie at different distances)
        dTmp2.copy(lt).sub(p).normalize(); tEnd.copy(tAt).sub(p).normalize(); dTmp2.lerp(tEnd, smooth01(tightK)).add(p); camera.lookAt(dTmp2);
      } else camera.lookAt(lt);
    }
    if (jolt > 0) {   // cam.nudge: a damped shake about the view's own axes
      joltT += dt; const a = jolt * Math.exp(-joltT / JOLT_T), w = Math.sin(2 * Math.PI * JOLT_HZ * joltT);
      if (a < 1e-4) jolt = 0; else { camera.rotateX(a * w); camera.rotateZ(a * 0.35 * Math.cos(2 * Math.PI * JOLT_HZ * 0.8 * joltT)); }
    }
    // squeezed right up against the diver (a cave, inside a hull): see through their eyes rather than the back of their head
    const model = player.model;
    if (model) {
      const near = diving && uw >= 1 && (dDistS * dPull < (dHid ? 1.95 : 1.6) || dSqueeze);
      if (near !== dHid) { dHid = near; if (near) model.visible = false; else if (mode !== 'helm') model.visible = true; }
    }
    // Is the lens itself under water? (dive.js builds the underwater look on this.) Lens, fov and clip planes follow.
    const surf = ocean.heightAt(p.x, p.z, SHARED.time.value);
    under = p.y < surf;
    SHARED.uw.value.x = under ? 1 : 0;
    dFov += ((under ? 1 : 0) - dFov) * Math.min(1, dt * 2.2);
    if (!under && dFov < 0.002) dFov = 0; else if (under && dFov > 0.998) dFov = 1;
    const fov = baseFov + DIVE_FOV * dFov, near = under ? DIVE_NEAR : tightK > 0.05 ? TIGHT_NEAR : baseNear;   // (close to a wall the plain one would cut a hole in it)
    const key = Math.round(fov * 100) * (under ? -1 : 1) + (near === TIGHT_NEAR ? 0.5 : 0);
    if (key !== projKey) { projKey = key; camera.fov = fov; camera.near = near; camera.updateProjectionMatrix(); }
    if (boat.viewFade) boat.viewFade(p, focus, onFoot || gm > 0.6, dt);   // the rig goes see-through when it hides the player (ocean.js), or the water under her in the dive view

    // the plants between the lens and the walker stand open (foliage.js openSight)
    { const S = SHARED.see.value, q = player.position, on = onFoot && uw < 0.5 ? 1 : 0; S.set(q.x, q.y + (mode === 'swim' ? 0.3 : 1), q.z, S.w + clamp(on - S.w, -dt * 3, dt * 3)); }

    aim.origin.copy(p);
    camera.getWorldDirection(aim.direction);
  }

  // The point the surface camera at p looks at, into dTmp: the pivot (lifted with the camera over a crest while swimming).
  // Looking up (u > 0), the view turns toward the pivot and is tilted to an elevation e chosen from the subject's elevation a
  // seen from the lens: down to UP_FRAME the subject goes from where the plain view puts it to UP_O_END below the centre (so
  // it stays in the lower part of the frame however low the camera sits); past UP_FRAME e goes on up to -UP_MIN.
  const anc = new THREE.Vector3();
  function lookPoint(p, pitch, u, mode) {
    dTmp.copy(pivotS); dTmp.y += swimLift;
    if (u > 0) {
      const hd = Math.max(0.3, Math.hypot(dTmp.x - p.x, dTmp.z - p.z)), ePiv = Math.atan2(dTmp.y - p.y, hd);
      const head = player.position.y + (mode === 'swim' ? UP_HEAD_SWIM : UP_HEAD_FOOT), deck = boat.position.y + UP_DECK_H * boatScale;
      anc.set(lerp(boat.position.x, player.position.x, footMix), lerp(deck, head, footMix), lerp(boat.position.z, player.position.z, footMix));
      const a = Math.atan2(anc.y - p.y, Math.max(0.3, Math.hypot(anc.x - p.x, anc.z - p.z))), q = -pitch;
      let e = q <= UP_FRAME ? a + lerp(clamp(ePiv - a, UP_O_LO, UP_O_END), UP_O_END, q / UP_FRAME)
        : lerp(a + UP_O_END, -UP_MIN, smooth01((q - UP_FRAME) / (-UP_MIN - UP_FRAME)));
      e = clamp(lerp(ePiv, e, clamp(q / 0.12, 0, 1)), -1.2, 1.2);   // eased in from the plain view over the first 0.12 rad
      dTmp.y = p.y + Math.tan(e) * hd;
    }
    return dTmp;
  }

  // The origin moved (origin.js, Phase 11): every place the rig keeps (the eased boom end, the pivot, the dive rig's origin,
  // camera and look point, the ray) moves by (-dx, -dz) with the camera itself, so the easing sees no jump and the next frame
  // goes on as if nothing happened (no swoop, no velocity spike). Offsets (lead, want, swimLead) are relative and stay.
  function shift(dx, dz) {
    shiftXZ(dx, dz, base, pivot, pivotS, camPos, focus, dOrigin, dCam, dLook, aim.origin, camera.position);
    camera.updateMatrixWorld();
  }
  const offShift = onShift(shift, 'camera');

  const cam = {
    update, shift, offShift,
    /** cabins.js: (dt, camYaw, pitchFoot, camera) => { dist, fov, near }, placing the camera itself; null on deck. */
    room: null,
    rodIn,                                              // what the view was asked to turn while a fish is on: right +, up + (radians); the reader empties it
    get yaw() { return camYaw; },                       // camera heading; pass to player.update as camYaw
    get pitch() { return pitchNow; },                   // elevation of the camera above its look point, radians
    get distance() { return distNow * pull; },
    get mode() { return captured ? 'locked' : touchMode ? 'touch' : lockFailed ? 'edge' : 'free'; },
    get captured() { return captured; },
    /** { origin, direction } of the screen-centre ray while the crosshair aims (captured or touch), else null (the cursor aims). */
    get aimRay() { return captured || touchMode || padMode ? aim : null; },
    centreRay: aim,                                     // the same ray, always (for tests and tools)
    /** True while an Esc press would only free the mouse (captured, or released within the last 0.3 s). Esc is already
     *  swallowed by this module when it is created before menu.js; this is for code that cannot rely on that order. */
    get escGuard() { return escBlocked(); },
    setMouseLook(on) { if (on) requestLock(1); else { wantRelock = false; releaseLock(); } },
    look, turn, pointerAt,                              // input functions (also what the event handlers call)
    /** Turn the on-foot view by d radians without counting as the player looking around (the deck turning under a crew member). */
    addYaw(d) { if (player.mode !== 'helm') camYaw = followYaw = wrap(camYaw + d); },
    /** A short jolt of the view (k 0..1: a light knock .. a hard grounding), for the hull striking something. The bigger of a
     *  running jolt and the new one wins. Nothing with reduced motion asked for. */
    nudge(k = 0.5) { const a = JOLT_RAD * clamp(Number(k) || 0, 0, 1); if (a <= 0 || steadyCamera()) return; const now = jolt * Math.exp(-joltT / JOLT_T); if (a > now) { jolt = a; joltT = 0; } },
    get jolt() { return jolt > 0 ? jolt * Math.exp(-joltT / JOLT_T) : 0; },   // the shake's size now (rad; tests)
    get sensitivity() { return opts.sens; }, set sensitivity(v) { opts.sens = clamp(Number(v) || 1, 0.2, 3); saveOpts(); syncRows(); },
    get invertY() { return opts.invertY; }, set invertY(v) { opts.invertY = !!v; saveOpts(); syncRows(); },
    /** A controller is in use (gamepad.js): the crosshair shows and aims, a trigger does not capture the mouse. */
    get padMode() { return padMode; }, set padMode(v) { padMode = !!v; },
    get zoom() { return zoom; }, set zoom(v) { zoom = clamp(Number(v) || 1.5, zoomMin(), 2.4); },
    get boatScale() { return boatScaleTo; }, set boatScale(v) { boatScaleTo = clamp(Number(v) || 1, 0.62, 2); },
    /** A ship's helm view { back, up, look } (ship.js RIG[tier].shipCam), or null for the view every other boat has. */
    get shipCam() { return shipOn ? shipCam : null; },
    set shipCam(v) { shipOn = !!v; if (v) shipCam = { back: clamp(Number(v.back) || 1, 0.5, 2), up: clamp(Number(v.up) || 0, 0, 0.4), look: clamp(Number(v.look) || 0, 0, 20), min: clamp(Number(v.min) || 0, 0, 1000), deck: Array.isArray(v.deck) && v.deck.length === 2 && v.deck.every(Number.isFinite) ? v.deck.slice() : null }; zoom = Math.max(zoom, zoomMin()); },
    get shipMix() { return shipMix; }, get deckMix() { return deckMix; },
    get footZoom() { return footZoom; }, set footZoom(v) { footZoom = clamp(Number(v) || 1, 0.6, 2.2); },
    get orbit() { return orbit; }, set orbit(v) { orbit = wrap(v); },          // helm orbit angle away from "behind the boat"
    get diveView() { return diveView; }, set diveView(v) { diveView = !!v; },  // the Space toggle at the helm
    get tight() { return tightK; },                     // 0..1: the lens is beside him, in a tight place
    get diveMix() { return diveMix; }, get footMix() { return footMix; },
    get under() { return under; },                      // the lens is below the water surface this frame
    get diveBlend() { return uw; },                     // 0 = surface camera, 1 = the dive rig
    get diveLook() { return dDir; },                    // unit view direction of the dive rig (valid while diveBlend > 0)
    get divePitch() { return pitchDive; }, set divePitch(v) { pitchDive = clamp(Number(v) || 0, DIVE_PITCH[0], DIVE_PITCH[1]); },
    /** Vertical part of where the diver is looking (-1 straight down .. 1 straight up), 0 unless diving: pass to player.update as lookY. */
    get lookY() { return player.mode === 'dive' ? -Math.sin(pitchDive) : 0; },
    /** Set the heading (and optionally pitch) at once, e.g. after loading a save: cam.reset(boat.heading). */
    reset(yaw, pitch) {
      if (yaw != null) { camYaw = followYaw = wrap(yaw); orbit = 0; helmOff = 0; }
      if (pitch != null) { pitchFoot = clamp(pitch, FOOT_PITCH[0], FOOT_PITCH[1]); pitchDive = clamp(pitch, DIVE_PITCH[0], DIVE_PITCH[1]); }
      first = true; wasFoot = player.mode !== 'helm';
    },
    /** Jump the view blends to the current mode without easing (used when a test starts on foot or diving). */
    settle() { helmLead = lerp(HELM_LEAD[0], HELM_LEAD[1], smooth01(Math.abs(boat.speed) / HELM_LEAD_SPEED));
      const f = player.mode !== 'helm'; footMix = standK = f ? 1 : 0; shipMix = shipOn && !f ? 1 : 0; diveMix = (f ? player.underwater || player.mode === 'dive' : diveView) ? 1 : 0; first = true; wasFoot = f;
      uw = player.mode === 'dive' ? 1 : 0; dFirst = true; wasDive = player.mode === 'dive'; dFov = uw; },
    debug: {
      get state() { return { camYaw, followYaw, orbit, helmOff, pitchFoot, pitchDive, zoom, footZoom, pull, idleT, captured, lockFailed, lockSupported, everLocked, pending, hint: hintShown ? hintText : '', cross: crossOn, edge: edge.on }; },
      /** Tests: behave as if the mouse were captured (headless browsers cannot always grant Pointer Lock). */
      forceCapture(on) { forced = !!on; if (on) setCaptured(true, true); else setCaptured(false, true); },
      /** Tests: behave as if Pointer Lock had been refused. */
      forceFallback() { pending = 1; everLocked = false; lockFail(); },
      escRelease() { forced = false; setCaptured(false, false); },   // as if Esc had released the mouse
      pivot: pivotS, clearFraction, diveBlocked, diveClear,
      /** Tests: is (x, y, z) inside her deck boxes or outside her rail below its top (with the camera's margin)? */
      inDeck(x, y, z) { return deckFrame() && inDeck(x, y, z); },
      get dive() { return { uw, pull: dPull, tight: dTight, dist: dDistS, pitch: dPitchS, pitchDive, roll: dRoll, under, sea: dSea }; },
    },
  };
  return cam;
}

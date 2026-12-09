// Tidewright photo mode (Phase 8 fix, agent photo): the box camera raised to your eye, from anywhere.
//   const photo = createPhotoCam({ camera, cam, player, boat, ocean, world, state, wildlife, birding?, renderer, uiOpen? })
//   photo.update(dt)        once per frame, right after cam.update (index.html view()): while the camera is up, the view is
//                           moved to the player's eyes and turned by the mouse
//   photo.raise() / lower() / toggle()   the same as the ` key (PHOTO.key) and Esc
//   photo.active / yaw / pitch           the camera is up; where it looks (radians; pitch > 0 looks up)
//   photo.look(yaw, pitch)               aim it (tests; the mouse does this in play)
//   photo.hint(K)            the hint bar's line while the camera is up ('' otherwise)
//   photo.sceneLook()        what a picture taken now would be as a landscape: { key, name, score, dist } (never null)
//
// One way to take pictures: the ` key (the key left of 1) or the pause menu's Camera raise wildlife.js's box camera, and this
// module makes it first person: the view goes to the eyes (seated at the helm or at the oars, standing on deck or ashore, the
// head just above the water when swimming, behind the mask when diving), the body is hidden, the mouse looks round, the wheel
// zooms, a click takes the picture and the same key or Esc lowers it. Nothing else stops: the boat sails on as it was (the keys
// still steer and trim), the breath runs down under water, and on foot W A S D move you the way you look.
// wildlife.js still recognises and scores every animal (sea life, birds through birding.js, land animals through landlife.js);
// a picture with no animal in it is a landscape (PHOTO_HOOKS.scene below): the island, the lighthouse, the landmark or the
// wreck in the middle of the frame, else the sunset, the night sky, the open sea or the water round you. It goes in the same
// album (state.g.wild.ph, key 'scene:<place>[@dawn|dusk|night]'), pays nothing, and old albums load as they were.
// Nothing allocates per frame.
import * as THREE from 'three';
import { SHARED } from './shared.js';
import { ISLANDS } from './atlas.js';
import { LANDMARKS } from './landmarks.js';
import { WRECKS } from './zones.js';
import { TOWER } from './lighthouse.js';
import { PHOTO_HOOKS } from './wildlife.js';
import { PHOTO, eyeFor, moodAt, sceneKey, sceneName, scoreLandscape, clampPitch } from './photo-rules.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// While the camera is up the display steps back for a clean view: only the viewfinder, its card, the hint bar, the breath bar,
// messages and the menus stay (the hint bar carries the camera keys, so the viewfinder's own key line is hidden).
const CSS = `body.tw-photo .twc-cross{display:none!important}
body.tw-photo .twl-vf .hint{display:none!important}
body.tw-photo > :not(canvas):not(script):not(style):not(#err):not(.twl-vf):not(.twl-card):not(#hint):not(#breath):not(#msg):not(.twm):not(.twm-toast){visibility:hidden!important}`;

/** The places a landscape can be of: id, name, a point to aim at, a size (m) and whether it is under water. */
export function photoPlaces(world = null) {
  const out = [];
  for (const I of ISLANDS) out.push({ id: 'isle-' + I.id, name: I.name, x: I.x, y: 18, z: I.z, r: I.r * 0.55, ground: I.r * 0.7, under: false });
  for (const L of LANDMARKS) if (L.surface) out.push({ id: 'mark-' + L.id, name: L.name, x: L.x, y: 8, z: L.z, r: L.kind === 'lighthouse' || L.kind === 'stack' ? 26 : 18, under: false });
  if (TOWER) out.push({ id: 'lighthouse', name: 'The Lantern Cays lighthouse', x: TOWER.X, y: TOWER.FLOOR + TOWER.H * 0.55, z: TOWER.Z, r: TOWER.H * 0.6, under: false });
  for (const W of WRECKS) out.push({ id: 'wreck-' + W.id, name: W.name.replace(/^The /, 'The wrecked '), x: W.x, y: null, z: W.z, r: W.r * 0.5, under: true });
  const hw = world && world.wreck;
  if (hw && Number.isFinite(hw.x)) out.push({ id: 'wreck-home', name: 'The wreck off Driftwood Key', x: hw.x, y: Number.isFinite(hw.y) ? hw.y + 2 : null, z: hw.z, r: 8, under: true });
  return out;
}

export function createPhotoCam({ camera, cam, player, boat, ocean, world, state, wildlife, birding = null, renderer = null, uiOpen = () => false } = {}) {
  const W = wildlife.camera, el = renderer && renderer.domElement;
  const css = document.createElement('style'); css.textContent = CSS; document.head.appendChild(css);
  const P = { on: false, yaw: 0, pitch: 0, heading: 0, mode: '', root: true, cap: false, dragging: false, lx: 0, ly: 0, byUs: false };
  const eye = { x: 0, y: 0, z: 0 };
  const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _f = new THREE.Vector3(), _v = new THREE.Vector3();
  const typing = (t) => t && t.closest && (t.closest('.twg') || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable);
  const seaAt = (x, z) => (ocean && ocean.heightAt ? ocean.heightAt(x, z, SHARED.time.value) : 0);

  // ---- the places a landscape can be of, and their names for the album
  const PLACES = photoPlaces(world), NAMES = {};
  for (const q of PLACES) NAMES[q.id] = q.name;
  for (const q of PLACES) if (q.under && q.y == null && world && world.groundAt) q.y = world.groundAt(q.x, q.z) + 3;

  // ---- raise and lower
  function raise() {
    if (W.active) return true;
    if (state.paused || uiOpen() || player.indoors) return false;
    if (birding && birding.active) birding.close();   // the binoculars are for spotting: put them down to take the picture
    return W.open();
  }
  function lower() { if (W.active) W.close(); }
  function toggle() { return W.active ? (lower(), false) : raise(); }
  window.addEventListener('keydown', (e) => {
    if (e.code !== PHOTO.key || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    e.preventDefault(); toggle();
  });
  // Esc while the mouse is captured: the browser keeps that Esc to release the mouse, so losing the capture lowers the camera
  document.addEventListener('pointerlockchange', () => { if (P.on && el && document.pointerLockElement !== el && !P.byUs) lower(); });

  // ---- the mouse looks round (capture phase: camera.js and the player never see it while the camera is up)
  const sens = () => 1 / Math.max(1, W.zoom || 1);   // finer at a long zoom
  function turn(dx, dy, k) { P.yaw = wrap(P.yaw - Math.max(-150, Math.min(150, dx)) * k * sens()); P.pitch = clampPitch(P.pitch - Math.max(-150, Math.min(150, dy)) * k * sens()); }
  window.addEventListener('pointermove', (e) => {
    if (!P.on || e.pointerType === 'touch') return;
    if (el && document.pointerLockElement === el) turn(e.movementX || 0, e.movementY || 0, PHOTO.sens);
    else if (P.dragging) { turn(e.clientX - P.lx, e.clientY - P.ly, PHOTO.dragSens); P.lx = e.clientX; P.ly = e.clientY; }
    e.stopImmediatePropagation();
  }, true);
  window.addEventListener('pointerdown', (e) => {
    if (!P.on || e.button !== 2 || (el && e.target !== el)) return;
    P.dragging = true; P.lx = e.clientX; P.ly = e.clientY; e.stopImmediatePropagation();   // (not the speargun's aim)
  }, true);
  window.addEventListener('pointerup', (e) => { if (e.button === 2) P.dragging = false; });
  window.addEventListener('blur', () => { P.dragging = false; });

  // ---- the body: hidden while the camera is up, given back as the mode wants it after
  const root = player.model, capt = player.captain || null;
  function hideBody() {
    if (player.mode !== P.mode) { P.mode = player.mode; P.root = P.mode !== 'helm'; P.cap = P.mode === 'helm'; }   // a new mode: its own body
    if (root && root.visible) { P.root = true; root.visible = false; }
    if (capt && capt.visible) { P.cap = true; capt.visible = false; }
  }
  function enter() {
    P.on = true; P.mode = player.mode; P.root = !!(root && root.visible); P.cap = !!(capt && capt.visible); P.dragging = false;
    camera.getWorldDirection(_f);
    P.yaw = Math.atan2(_f.x, _f.z);
    P.pitch = player.mode === 'dive' ? clampPitch(Math.asin(Math.max(-1, Math.min(1, _f.y)))) : clampPitch(Math.asin(Math.max(-1, Math.min(1, _f.y))) * 0.4);   // the follow camera looks down at you: level it
    P.heading = boat.heading;
    document.body.classList.add('tw-photo');
    hideBody();
  }
  function leave() {
    P.on = false; P.dragging = false;
    if (root) root.visible = P.root; if (capt) capt.visible = P.cap;
    document.body.classList.remove('tw-photo');
  }

  /** Put the view at the eyes. Called right after cam.update. */
  function update() {
    if (W.active && !state.paused && uiOpen()) lower();   // a panel opened over it (the journal, the map, the bag)
    const on = W.active && !state.paused;
    if (on !== P.on) { if (on) enter(); else leave(); }
    if (!on) return;
    hideBody();
    const m = player.mode;
    if (m === 'helm' || m === 'crew') { P.yaw = wrap(P.yaw + wrap(boat.heading - P.heading)); }   // aboard, the view turns with the boat
    P.heading = boat.heading;
    if (m !== 'helm' && cam) {   // on foot, swimming and diving you move the way you look (camera.js's heading drives W A S D)
      if (cam.addYaw) cam.addYaw(wrap(P.yaw - cam.yaw));
      if (m === 'dive' && 'divePitch' in cam) cam.divePitch = -P.pitch;
    }
    const p = player.position;
    eyeFor(m, p, seaAt(p.x, p.z), P.yaw, eye);
    camera.position.set(eye.x, eye.y, eye.z);
    _e.set(P.pitch, P.yaw + Math.PI, 0, 'YXZ'); camera.quaternion.setFromEuler(_e);
    camera.updateMatrixWorld();
  }

  // ---- landscapes: what is in the middle of the frame when no animal is
  function sceneLook() {
    camera.updateMatrixWorld(); camera.getWorldDirection(_f);
    const cp = camera.position, under = cp.y < seaAt(cp.x, cp.z) - 0.05, mood = moodAt(state.hour ? state.hour() : 12);
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), S = PHOTO.scene, reach = under ? S.reachWater : S.reachAir;
    const sd = SHARED.sunDir.value, sunAng = Math.acos(Math.max(-1, Math.min(1, _f.dot(sd))));
    const sunIn = !under && (mood === 'dawn' || mood === 'dusk') && sd.y > -0.08 && sunAng < S.sunCone;
    let best = null, bestSc = null, bestD = 0;
    for (const q of PLACES) {
      if (q.under !== under) continue;
      const dx = q.x - cp.x, dz = q.z - cp.z, flat = Math.hypot(dx, dz);
      let cx = 0, cy = 0, size = 0.6, d = flat;
      if (q.ground && flat < q.ground && !under) { /* standing on it (or just off its shore): it is the picture */ }
      else {
        d = Math.hypot(dx, (q.y ?? 0) - cp.y, dz); if (d > reach + q.r) continue;
        if (dx * _f.x + ((q.y ?? 0) - cp.y) * _f.y + dz * _f.z <= 0) continue;   // behind you
        _v.set(q.x, q.y ?? 0, q.z).project(camera);
        if (Math.abs(_v.x) > 1.05 || Math.abs(_v.y) > 1.05 || _v.z > 1) continue;   // its middle is out of the frame
        cx = _v.x; cy = _v.y; size = q.r / Math.max(1, d) / tanH;
      }
      const sc = scoreLandscape({ cx, cy, size, mood: under ? 'day' : mood, sun: sunIn, under });
      if (!bestSc || sc.total > bestSc.total) { best = q; bestSc = sc; bestD = d; }
    }
    let key, score;
    if (best) { key = sceneKey(best.id, under ? 'day' : mood); score = bestSc; }
    else {
      const id = under ? 'underwater' : sunIn ? (mood === 'dawn' ? 'sunrise' : 'sunset') : mood === 'night' ? 'night' : 'sea';
      let cx = 0, cy = 0;
      if (sunIn) { _v.copy(cp).addScaledVector(sd, 1000).project(camera); cx = _v.x; cy = _v.y; }
      key = sceneKey(id); score = scoreLandscape({ cx, cy, size: 0, mood: under ? 'day' : mood, sun: sunIn, under });
    }
    return { key, name: sceneName(key, NAMES), score, dist: bestD, place: best ? best.id : null, under };
  }
  PHOTO_HOOKS.scene = sceneLook;
  PHOTO_HOOKS.sceneName = (key) => sceneName(key, NAMES);

  const api = {
    update, raise, lower, toggle, sceneLook, places: PLACES,
    look(yaw, pitch) { if (Number.isFinite(yaw)) P.yaw = wrap(yaw); if (Number.isFinite(pitch)) P.pitch = clampPitch(pitch); },
    get active() { return P.on; }, get yaw() { return P.yaw; }, get pitch() { return P.pitch; }, get eye() { return eye; },
    hint(K) {
      if (!P.on) return '';
      const m = player.mode, move = m === 'helm' ? `${K('A')} ${K('D')} steer · ` : `${K('W')}${K('A')}${K('S')}${K('D')} move · `;
      return `${K('Left mouse')} take a picture · ${K('Mouse wheel')} zoom · ${move}${el && document.pointerLockElement === el ? 'move the mouse to look' : `${K('Right mouse')} drag to look`} · ${K(PHOTO.keyLabel)} or ${K('Esc')} lower the camera`;
    },
    _test: { setByUs(v) { P.byUs = !!v; } },
  };
  return api;
}

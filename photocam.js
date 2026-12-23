// Tidewright: your camera (Phase 8 fix, agent photo). A compact camera in the old rangefinder style (camera-model.js), the third
// slot of the tool bar (3, after the spear and the rod), usable everywhere: at the helm and at the oars, on deck, ashore,
// swimming and diving, solo and in co-op.
//   const photo = createPhotoCam({ camera, cam, player, boat, ocean, world, state, wildlife, birding?, renderer, uiOpen? })
//   photo.update(dt)        once per frame, right after cam.update (index.html view()): the camera in your hand, or, while it is
//                           at your eye, the view at your eyes turned by the mouse, with the optical viewfinder over it
//   photo.raise() / lower() / toggle()   to the eye and down again (a left click raises it, a right click or Esc lowers it)
//   photo.active / yaw / pitch / eye     at the eye; where it looks (radians; pitch > 0 looks up); the eye point
//   photo.look(yaw, pitch)               aim it (tests; the mouse does this in play)
//   photo.hint(K)            the hint bar's line while the camera is in hand or at the eye ('' otherwise)
//   photo.sceneLook()        what a picture taken now would be as a landscape: { key, name, score, dist } (never null)
//   photo.model              the camera in your hand (a THREE.Mesh in the scene)
//   photo.shots              pictures taken (state.g.photo.n): no limit, the counter only counts
//
// How it plays. 3 takes the camera in hand (player.tool = 'camera'; 1 and 2 put it away for the spear or the rod). A left click
// raises it to your eye: the view goes to the eyes (seated at the helm or the oars, standing on deck or ashore, the head just
// above the water when swimming, behind the mask when diving), the body is hidden and the viewfinder shows its bright frame
// lines, the focus box and the readout along the bottom (shutter speed, aperture, the exposure scale, the focal length and the
// pictures taken). The mouse looks round, the wheel zooms, a left click takes the picture (a soft shutter and a blink of the
// viewfinder), and a right click or Esc lowers it. Nothing else stops: the boat sails on as it was (the keys still steer and
// trim), the breath runs down under water, and on foot W A S D move you the way you look.
// wildlife.js still recognises, scores and pays for every animal (sea life, birds through birding.js, land animals through
// landlife.js); a picture with no animal in it is a landscape (PHOTO_HOOKS.scene below): the island, the lighthouse, the landmark
// or the wreck in the middle of the frame, else the sunset, the night sky, the open sea or the water round you. It goes in the
// same album (state.g.wild.ph, key 'scene:<place>[@dawn|dusk|night]'), pays nothing, and old albums load as they were.
// Co-op: player.cameraUp is sent with the tool (remote-players.js), so friends see the camera in your hand or at your eye.
// Saved: state.g.photo = { n, names? } (photoData fills it for an old save; names: region places photographed, id -> name).
// Nothing allocates per frame.
// Regions (Phase 12, task 1.3): the places are the current region's, placesFor(pkg): at home photoPlaces (photo-home.js, the list
// as before); in another region its atlas islands and wrecks and its own `sights` (regionPlaces below); none on the open sea.
// The module is generic (regions/modules.js): it runs in every region, and index.html runs wildlife.js's camera.tick away from home.
import * as THREE from 'three';
import { SHARED } from './shared.js';
import { homePlaces } from './photo-home.js';   // the home sea's places (home-bound; split out in Phase 12 task 1.3)
import { REGION, onRegionChange } from './region.js';
import { PHOTO_HOOKS } from './wildlife.js';
import { sfx } from './sfx.js';
import { buildCameraModel } from './camera-model.js';
import { PHOTO, eyeFor, moodAt, sceneKey, sceneName, scoreLandscape, clampPitch, exposureFor, photoData } from './photo-rules.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// While the camera is at the eye the display steps back: only the viewfinder, the picture card, the hint bar, the breath bar,
// messages and the menus stay. wildlife.js's plain viewfinder keeps only its subject line; this module draws the optical one.
const CSS = `body.tw-photo .twc-cross{display:none!important}
body.tw-photo .twl-vf .c,body.tw-photo .twl-vf .g,body.tw-photo .twl-vf .zoom,body.tw-photo .twl-vf .hint{display:none!important}
body.tw-photo .twl-vf .sub{top:calc(9vh + 10px)!important;bottom:auto!important;color:#eafbe9!important}
body.tw-photo > #msg{top:calc((15vh + 36px) / var(--hud-z,1))!important}
body.tw-photo .twl-card{bottom:max(118px, calc(max(11vh, calc(var(--twp-lift,0px) + 44px)) + 6px))!important}
@media (max-height:430px){body.tw-photo .twl-card{bottom:max(118px, calc(var(--twp-lift,0px) + 34px))!important}}
body.tw-photo > :not(canvas):not(script):not(style):not(#err):not(.twl-vf):not(.twl-card):not(.twp-ovf):not(#hint):not(#breath):not(#msg):not(.twm):not(.twm-toast){visibility:hidden!important}
.twp-ovf{position:fixed;inset:0;pointer-events:none;display:none;z-index:6;font:600 13px/1 ui-monospace,"SF Mono",Menlo,Consolas,monospace;color:#eafbe9;letter-spacing:.04em}
.twp-ovf.on{display:block}
.twp-ovf .vig{position:absolute;inset:0;background:radial-gradient(ellipse at center,transparent 58%,rgba(0,0,0,.38) 100%)}
.twp-ovf .fl{position:absolute;left:9vw;right:9vw;top:9vh;bottom:max(11vh, calc(var(--twp-lift,0px) + 44px));border:1.5px solid rgba(240,255,240,.82);box-shadow:0 0 3px rgba(240,255,240,.55),inset 0 0 3px rgba(240,255,240,.35);border-radius:2px}
.twp-ovf .af{position:absolute;left:50%;top:50%;width:7vh;height:5vh;margin:-2.5vh 0 0 -3.5vh;border:1.5px solid rgba(240,255,240,.9);box-shadow:0 0 3px rgba(240,255,240,.6)}
.twp-ovf .af.ok{border-color:#9dffa8;box-shadow:0 0 4px #9dffa8}
.twp-ovf .rd{position:absolute;left:9vw;right:9vw;bottom:calc(max(11vh, calc(var(--twp-lift,0px) + 44px)) - 30px);display:flex;justify-content:space-between;align-items:center;text-shadow:0 0 3px rgba(0,0,0,.8)}
.twp-ovf .rd span{min-width:9em}.twp-ovf .rd .r{text-align:right}
.twp-ovf .ev{display:flex;gap:.55em;align-items:flex-end;position:relative}
.twp-ovf .ev i{display:block;width:1.5px;height:7px;background:rgba(240,255,240,.8)}.twp-ovf .ev i.m{height:11px}
.twp-ovf .ev b{position:absolute;bottom:-9px;width:0;height:0;border:4px solid transparent;border-bottom:5px solid #eafbe9;margin-left:-3.25px}
.twp-ovf .bo{position:absolute;inset:0;background:#000;opacity:0;transition:opacity .12s}
.twp-ovf .bo.on{opacity:1;transition:none}`;

/** The home sea's places a landscape can be of: id, name, a point to aim at, a size (m) and whether it is under water. */
export function photoPlaces(world = null) { return homePlaces(world); }

/**
 * A region's places (Phase 12, task 1.3), in its local metres: each island of its atlas, each wreck of its atlas, and its own
 * sights, `pkg.sights` (optional): [{ id, name, x, z, y?, r, under? }], for what an island or a wreck does not cover (a reef
 * wall, a cleaning station, a pass). Ids are the region's id, a dot and the place's id, so they never meet home's in the album.
 */
export function regionPlaces(pkg) {
  const out = [], A = (pkg && (pkg.own || pkg.atlas)) || {}, pre = (pkg && pkg.id) + '.';
  for (const I of A.islands || []) out.push({ id: pre + 'isle-' + I.id, name: I.name, x: I.x, y: 18, z: I.z, r: (I.r || 100) * 0.55, ground: (I.r || 100) * 0.7, under: false });
  for (const W of A.wrecks || []) out.push({ id: pre + 'wreck-' + W.id, name: String(W.name || 'A wreck').replace(/^The /, 'The wrecked '), x: W.x, y: null, z: W.z, r: (W.r || 10) * 0.5, under: true });
  for (const S of (pkg && pkg.sights) || []) {
    if (!S || !S.id || !S.name || !Number.isFinite(S.x) || !Number.isFinite(S.z)) continue;
    out.push({ id: pre + S.id, name: S.name, x: S.x, y: Number.isFinite(S.y) ? S.y : S.under ? null : 8, z: S.z, r: Number.isFinite(S.r) ? S.r : 20, under: !!S.under, sight: true, ...(Number.isFinite(S.ground) && !S.under ? { ground: S.ground } : {}) });
  }
  return out;
}

/** The places of region pkg: home's at home, the package's elsewhere (none on the open sea). */
export const placesFor = (pkg, world = null) => (!pkg || pkg.id === 'home' ? photoPlaces(world) : regionPlaces(pkg));

/** Phase 14: a region's own sight (Puffin Stack) that lies inside a bigger place (the Skerries) is the picture when it is nearly
 *  as good a picture as that place, so a photograph of the stack carries the stack's name. */
export function prefersSight(q, sc, best, bestSc) {
  if (!best || !q.sight || best.sight || !bestSc) return false;
  return Math.hypot(q.x - best.x, q.z - best.z) <= (best.r || 0) + (best.ground || 0) && sc.total >= bestSc.total - 12;
}

export function createPhotoCam({ camera, cam, player, boat, ocean, world, state, wildlife, birding = null, renderer = null, uiOpen = () => false, scene = null } = {}) {
  const W = wildlife.camera, el = renderer && renderer.domElement;
  const css = document.createElement('style'); css.textContent = CSS; document.head.appendChild(css);
  const P = { on: false, yaw: 0, pitch: 0, heading: 0, mode: '', root: true, cap: false, dragging: false, moved: 0, lx: 0, ly: 0, tool: player.tool, blink: 0, rdT: 0 };
  const eye = { x: 0, y: 0, z: 0 };
  const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _f = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
  const seaAt = (x, z) => (ocean && ocean.heightAt ? ocean.heightAt(x, z, SHARED.time.value) : 0);
  const held = () => player.tool === PHOTO.tool;
  const Dp = () => photoData(state.g);

  // ---- the places a landscape can be of (the current region's: placesFor), and their names for the album. The list is refilled in
  // place on a region change; NAMES keeps every name seen, and a region place's name is kept in the save once it is photographed
  // (state.g.photo.names), so the album still names it at home after a reload.
  const PLACES = [], NAMES = {};
  const keptNames = () => { const D = Dp(); if (!D.names || typeof D.names !== 'object' || Array.isArray(D.names)) D.names = {}; return D.names; };
  const nameOf = (id) => NAMES[id] || (typeof keptNames()[id] === 'string' ? keptNames()[id] : undefined);
  function fillPlaces(pkg) {
    PLACES.length = 0;
    for (const q of placesFor(pkg, world)) { PLACES.push(q); NAMES[q.id] = q.name; }
    for (const q of PLACES) if (q.under && q.y == null && world && world.groundAt) q.y = world.groundAt(q.x, q.z) + 3;
  }
  fillPlaces(REGION.pkg);
  onRegionChange((pkg) => fillPlaces(pkg));   // (world.groundAt answers the new region's floor by then: world.setRegion builds it first)
  state.on('photo', (rec) => { if (rec && rec.scene && typeof rec.key === 'string') { const id = rec.key.slice(6).split('@')[0]; if (id.includes('.') && NAMES[id]) keptNames()[id] = NAMES[id]; } });
  const NAMED = new Proxy(NAMES, { get: (t, k) => (typeof k === 'string' ? nameOf(k) : undefined) });   // sceneName's lookup

  // ---- the camera in your hand
  const model = buildCameraModel(); model.scale.setScalar(1.25); model.visible = false;
  const sc0 = scene || (player.model && player.model.parent) || null; if (sc0) sc0.add(model);
  const helmHand = () => { const r = player.captain && player.captain.children[0] && player.captain.children[0].userData && player.captain.children[0].userData.rig; return r && r.hand ? r.hand : null; };

  // ---- the optical viewfinder
  const ovf = document.createElement('div'); ovf.className = 'twp-ovf'; ovf.setAttribute('aria-hidden', 'true');
  let ticks = ''; for (let i = -4; i <= 4; i++) ticks += `<i${i % 2 === 0 ? ' class="m"' : ''}></i>`;
  ovf.innerHTML = `<i class="vig"></i><i class="fl"></i><i class="af"></i><div class="rd"><span class="l"></span><span class="ev">${ticks}<b></b></span><span class="r"></span></div><i class="bo"></i>`;
  document.body.appendChild(ovf);
  const rdL = ovf.querySelector('.l'), rdR = ovf.querySelector('.r'), evMark = ovf.querySelector('.ev b'), af = ovf.querySelector('.af'), bo = ovf.querySelector('.bo');
  let rdKey = '';
  // the key hints and the breath bar stay up under the viewfinder: the readout sits above whichever reaches higher (the hints
  // run to two lines in a small window), and the frame and the picture card move up with it
  const under = [document.getElementById('hint'), document.getElementById('breath')];
  let lift = -1;
  function clearBelow() {
    let top = innerHeight;
    for (const e of under) { const r = e && e.getBoundingClientRect(); if (r && r.height > 1) top = Math.min(top, r.top); }
    const v = Math.ceil(innerHeight - top);
    if (v !== lift) { lift = v; document.body.style.setProperty('--twp-lift', v + 'px'); }
  }
  function readout() {
    const cp = camera.position, under = cp.y < seaAt(cp.x, cp.z) - 0.05, x = exposureFor(moodAt(state.hour ? state.hour() : 12), under, W.zoom || 1);
    const l = `${x.shutter}   ${x.aperture}`, r = `${x.focal}mm   ${Dp().n}`, k = l + r + x.ev;
    if (k === rdKey) return; rdKey = k;
    rdL.textContent = l; rdR.textContent = r;
    evMark.style.left = `${((x.ev + 2) / 4) * 100}%`;   // the scale runs -2 .. +2 in half stops
  }
  // every press of the shutter: the counter, a soft click and a blink of the viewfinder
  state.on('shutter', () => { Dp().n++; try { sfx.leaf(); } catch (e) { /* sound is a nicety */ } if (P.on) { bo.classList.add('on'); P.blink = 0.07; } rdKey = ''; });

  // ---- raise and lower
  function raise() {
    if (W.active) return true;
    if (state.paused || uiOpen() || player.indoors) return false;
    if (birding && birding.active) birding.close();   // the binoculars are for spotting: put them down to take the picture
    if (!held()) { player.tool = PHOTO.tool; P.tool = PHOTO.tool; }
    return W.open();
  }
  function lower() { if (W.active) W.close(); }
  function toggle() { return W.active ? (lower(), false) : raise(); }
  // Esc while the mouse is captured: the browser keeps that Esc to release the mouse, so losing the capture lowers the camera
  document.addEventListener('pointerlockchange', () => { if (P.on && el && document.pointerLockElement !== el) lower(); });

  // ---- the mouse: a left click raises the camera in hand; at the eye the mouse looks round, a right click lowers it
  // (capture phase: camera.js, the spear and the rod never see it while the camera is in use)
  const onGame = (e) => !el || e.target === el;
  const sens = () => 1 / Math.max(1, W.zoom || 1);   // finer at a long zoom
  function turn(dx, dy, k) { k *= cam && Number.isFinite(cam.sensitivity) ? cam.sensitivity : 1; P.yaw = wrap(P.yaw - Math.max(-150, Math.min(150, dx)) * k * sens()); P.pitch = clampPitch(P.pitch - Math.max(-150, Math.min(150, dy)) * k * sens() * (cam && cam.invertY ? -1 : 1)); }   // the player's look sensitivity and invert Y (camera.js)
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || !onGame(e)) return;
    if (!P.on) { if (e.button === 0 && held() && !state.paused && !uiOpen() && !player.indoors) { if (raise()) e.stopImmediatePropagation(); } return; }
    if (e.button === 2) { P.dragging = true; P.moved = 0; P.lx = e.clientX; P.ly = e.clientY; e.stopImmediatePropagation(); }
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (!P.on || e.pointerType === 'touch') return;
    if (el && document.pointerLockElement === el) turn(e.movementX || 0, e.movementY || 0, PHOTO.sens);
    else if (P.dragging) { const dx = e.clientX - P.lx, dy = e.clientY - P.ly; P.moved += Math.abs(dx) + Math.abs(dy); turn(dx, dy, PHOTO.dragSens); P.lx = e.clientX; P.ly = e.clientY; }
    e.stopImmediatePropagation();
  }, true);
  window.addEventListener('pointerup', (e) => {
    if (e.button !== 2 || !P.dragging) return;
    P.dragging = false;
    if (P.on && P.moved < 6) lower();   // a right click, not a drag: lower the camera
  }, true);
  window.addEventListener('blur', () => { P.dragging = false; });

  // ---- the body: hidden while the camera is at the eye, given back as the mode wants it after
  const root = player.model, capt = player.captain || null;
  function hideBody() {
    if (player.mode !== P.mode) { P.mode = player.mode; P.root = P.mode !== 'helm'; P.cap = P.mode === 'helm'; }   // a new mode: its own body
    if (root && root.visible) { P.root = true; root.visible = false; }
    if (capt && capt.visible) { P.cap = true; capt.visible = false; }
  }
  function enter() {
    P.on = true; P.rdT = 0; P.mode = player.mode; P.root = !!(root && root.visible); P.cap = !!(capt && capt.visible); P.dragging = false;
    camera.getWorldDirection(_f);
    P.yaw = Math.atan2(_f.x, _f.z);
    P.pitch = player.mode === 'dive' ? clampPitch(Math.asin(Math.max(-1, Math.min(1, _f.y)))) : clampPitch(Math.asin(Math.max(-1, Math.min(1, _f.y))) * 0.4);   // the follow camera looks down at you: level it
    P.heading = boat.heading;
    document.body.classList.add('tw-photo'); ovf.classList.add('on'); rdKey = '';
    if (player.message && player.message.startsWith('Camera in hand')) player.messageAt = -99;   // the in-hand line is done: keep the viewfinder clear
    hideBody();
  }
  function leave() {
    P.on = false; P.dragging = false;
    if (root) root.visible = P.root; if (capt) capt.visible = P.cap;
    document.body.classList.remove('tw-photo'); ovf.classList.remove('on'); bo.classList.remove('on');
  }

  /** In hand: the camera at the hand, lens forward. Hidden at the eye (the viewfinder is the camera then). */
  function placeInHand() {
    const show = held() && !P.on && !player.indoors && !state.paused;
    const hand = !show ? null : player.mode === 'helm' ? helmHand() : root && root.visible ? player.hand : null;
    if (!hand) { if (model.visible) model.visible = false; return; }
    hand.getWorldPosition(_v);
    const yaw = player.mode === 'helm' ? boat.heading : player.facing || 0;
    _q.setFromAxisAngle(_up, yaw);
    model.position.set(_v.x + Math.sin(yaw) * 0.06, _v.y + 0.02, _v.z + Math.cos(yaw) * 0.06); model.quaternion.copy(_q);
    model.visible = true;
  }

  /** Called right after cam.update. */
  function update(dt = 0) {
    // the tool bar: a different tool lowers the camera; raising it from elsewhere (the pause menu) takes it in hand
    if (player.tool !== P.tool) { if (P.tool === PHOTO.tool && W.active) lower(); P.tool = player.tool; }
    if (W.active && !held()) { player.tool = PHOTO.tool; P.tool = PHOTO.tool; }
    if (W.active && (state.paused || uiOpen())) lower();   // a menu or a panel opened over it (the pause menu, the journal, the map, the bag)
    const on = W.active && !state.paused;
    if (on !== P.on) { if (on) enter(); else leave(); }
    player.cameraUp = on;   // remote-players.js: friends see the camera at your eye
    placeInHand();
    if (!on) return;
    hideBody();
    if (P.blink > 0 && (P.blink -= dt) <= 0) bo.classList.remove('on');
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
    if ((P.rdT -= dt) <= 0) { P.rdT = 0.25; readout(); clearBelow(); const L = W.look ? W.look() : null; af.classList.toggle('ok', !!(L && L.score.total >= PHOTO.scene.min && Math.abs(L.cx) < 0.25 && Math.abs(L.cy) < 0.25)); }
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
      if (!bestSc || sc.total > bestSc.total || prefersSight(q, sc, best, bestSc)) { best = q; bestSc = sc; bestD = d; }
    }
    let key, score;
    if (best) { key = sceneKey(best.id, under ? 'day' : mood); score = bestSc; }
    else {
      const id = under ? 'underwater' : sunIn ? (mood === 'dawn' ? 'sunrise' : 'sunset') : mood === 'night' ? 'night' : 'sea';
      let cx = 0, cy = 0;
      if (sunIn) { _v.copy(cp).addScaledVector(sd, 1000).project(camera); cx = _v.x; cy = _v.y; }
      key = sceneKey(id); score = scoreLandscape({ cx, cy, size: 0, mood: under ? 'day' : mood, sun: sunIn, under });
    }
    return { key, name: sceneName(key, NAMED), score, dist: bestD, place: best ? best.id : null, under };
  }
  PHOTO_HOOKS.scene = sceneLook;
  PHOTO_HOOKS.sceneName = (key) => sceneName(key, NAMED);

  const api = {
    update, raise, lower, toggle, sceneLook, places: PLACES, model,
    look(yaw, pitch) { if (Number.isFinite(yaw)) P.yaw = wrap(yaw); if (Number.isFinite(pitch)) P.pitch = clampPitch(pitch); },
    get active() { return P.on; }, get yaw() { return P.yaw; }, get pitch() { return P.pitch; }, get eye() { return eye; }, get shots() { return Dp().n; },
    get readout() { return { left: rdL.textContent, right: rdR.textContent, focus: af.classList.contains('ok') }; },
    hint(K) {
      if (!P.on) return held() ? `${K('Left mouse')} raise the camera to your eye · ${K('1')} ${K('2')} ${K('3')} tool` : '';
      const m = player.mode, move = m === 'helm' ? `${K('A')} ${K('D')} steer · ` : `${K('W')}${K('A')}${K('S')}${K('D')} move · `;
      return `${K('Left mouse')} take a picture · ${K('Mouse wheel')} zoom · ${move}${el && document.pointerLockElement === el ? 'move the mouse to look' : `${K('Right mouse')} drag to look`} · ${K('Right mouse')} click or ${K('Esc')} lower the camera`;
    },
  };
  return api;
}

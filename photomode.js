// Tidewright photo mode (Phase 9, wave 3). The game stops, the display steps back and the view becomes a free camera you
// fly anywhere near where you were, with a panel to set the time of day, still the sea, the lens (field of view, tilt,
// exposure), depth of field (aperture and focus) and a filter, then save the picture as a PNG.
// Not the camera you carry (photocam.js, tool 3, which pays for wildlife pictures): photo mode takes no album shots.
//
//   import './photomode.js' early in index.html (right after controls-settings.js): its key layer must run before the
//   game's own key listeners. Then:
//   const photoMode = createPhotoMode({ camera, cam, player, boat, ocean, world, state, post, net, menu, renderer, keys, pressed,
//                                       photo?, birding?, subjects?, canEnter? })
//   photoMode.on                 open
//   photoMode.enter(from) / leave()   open ('menu' when opened from the pause menu: Esc goes back to it) and close
//   photoMode.step(dt) -> dt     index.html step(): moves the free camera on the real dt, returns the world's dt (a sliver
//                                while the sea is still, photomode-rules.js simDt)
//   photoMode.place(dt)          index.html view(), after photo.update: puts the game camera where the free camera is
//   photoMode.save()             take the picture at the end of the next frame (Enter, or the panel's button)
//   photoMode.set(key, value)    the panel's settings (tests): 'hour', 'still', 'fov', 'roll', 'exposure', 'fstop', 'focus',
//                                'filter', 'vignette'
//   photoMode.settings           what is set now; photoMode.policy  what this session allows (photomode-rules.js policyFor)
//
// Keys while open (the remap layer's keys, controls-settings.js): W A S D or the arrows move, Space up, C down, Shift faster,
// the gaff key (F) focuses on the middle of the frame, the hide-display key (H) hides the panel, Enter saves the picture,
// Esc or the photo mode key (F2) leaves. A drag looks round, the wheel zooms, a click focuses on what is under the pointer.
// Every other game key is held back while photo mode is open; a key with Ctrl, Alt or the system key, and the browser's
// own function keys, go through.
//
// Controller (gamepad.js hands the pad over while this is open; photomode-rules.js padPhotoFrame): left stick flies, right stick
// looks, RT rises and LT sinks, LB is faster, the D-pad up and down zoom, X focuses on the middle, Y hides the panel, A saves
// the picture, B or Menu leaves.   photoMode.pad(frame, dt)
//
// Co-op (photomode-rules.js policyFor): photo mode pauses your game like the pause menu. The shared boat keeps sailing and
// the sea, the weather and the host's clock keep going, so "still the sea" and the time of day are off there.
// The picture: post.js draws the game's grade into our own target, then one pass here adds the depth of field and the filter
// on the way to the screen (post.photo). When nothing needs it (aperture off, Natural, no exposure or vignette) the grade
// goes straight to the screen as always. Costs while open: one extra full-screen pass (1 draw call, 1 triangle) and one depth
// copy; nothing when closed. Saved in state.g.photoMode: the panel's last choices and the pictures saved (not the time).
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import * as THREE from 'three';
import { SHARED } from './shared.js';
import { isAction, keyLabel } from './controls-settings.js';
import { UI_SCALE_CSS, scalePx } from './ui-style.js';
import { DAY_SECONDS } from './state.js';
import {
  PHOTOMODE, FILTERS, FILTER_ORDER, policyFor, simDt, clampLook, wrapYaw, moveCam, clampCam, fovFromSlider, sliderFromFov,
  focusFromSlider, sliderFromFocus, cocScale, maxBlurPx, autoFocus, pictureName, photoModeData, needsFinish, PHOTO_PAD,
} from './photomode-rules.js';

// ---- the key layer (window, capture phase, registered as this module is evaluated: before the game's other key listeners)
let live = null;   // the open photo mode's handlers
const hasWindow = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
const PASS = /^F([13-9]|1[0-2])$/;   // the browser's and the game's function keys (frame rate, full screen) still work
if (hasWindow) {
  window.addEventListener('keydown', (e) => { if (live) live.key(e, true); else if (openKey) openKey(e); }, true);
  window.addEventListener('keyup', (e) => { if (live) live.key(e, false); }, true);
}
let openKey = null;   // the closed photo mode's F2 (set by createPhotoMode)

const CSS = `body.tw-pm > :not(canvas):not(script):not(style):not(#err):not(.twpm){visibility:hidden!important}
.twpm{position:fixed;top:16PX;right:16PX;width:288px;max-height:calc(100vh - 32PX);box-sizing:border-box;overflow:auto;z-index:40;display:none;
font:13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eaf7ff;background:rgba(8,28,42,.86);backdrop-filter:blur(4px);
border-radius:10px;padding:12px 16px 14px}
.twpm.on{display:block}.twpm.hide{display:none}
.twpm h2{font-size:14px;font-weight:600;margin:0 0 4px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,.14)}
.twpm .row{margin:9px 0 0}.twpm label{display:flex;justify-content:space-between;align-items:center;gap:10px}
.twpm label b{font-weight:400;color:#ffd27a;font-variant-numeric:tabular-nums}
.twpm input[type=range]{width:100%;accent-color:#ffd27a;margin:4px 0 0}.twpm input[type=checkbox]{accent-color:#ffd27a;width:16px;height:16px;margin:0}
.twpm select{display:block;width:100%;margin-top:4px;font:inherit;background:rgba(255,255,255,.1);color:#eaf7ff;border:1px solid rgba(255,255,255,.22);border-radius:6px;padding:3px 6px}
.twpm select option{color:#07202f;background:#eaf7ff}
.twpm .note{color:#a9cbe0;font-size:11.5px;margin-top:8px}.twpm .note:empty,.twpm .st:empty{display:none}.twpm .st{margin-top:8px;color:#ffd27a;font-size:11.5px}
.twpm .btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.twpm button{font:inherit;padding:4px 10px;border-radius:6px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.1);color:#eaf7ff;cursor:pointer}
.twpm button:hover{background:rgba(255,255,255,.18)}
.twpm button.main{background:#ffd27a;border-color:#ffd27a;color:#07202f}.twpm button.main:hover{background:#ffdf9e}
.twpm :focus-visible{outline:2px solid #ffd27a;outline-offset:2px}
.twpm .dis{opacity:.45}
.twpm-tip{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:40;font:13px system-ui,sans-serif;color:#eaf7ff;background:rgba(8,28,42,.86);padding:6px 12px;border-radius:10px;display:none}
.twpm-tip.on{display:block}`;

// the last pass: depth of field (a gather that keeps sharp things in front of a blurred background), then the filter
const FINISH_FRAG = /* glsl */`
  precision highp float;
  uniform sampler2D tCol; uniform sampler2D tDepth;
  uniform vec2 uTexel; uniform float uNear, uFar, uFocus, uK, uMax, uDof, uAspect, uTime;
  uniform float uSat, uCon, uExp, uGrain, uGrainAmp, uVig; uniform vec3 uTint, uLift;
  varying vec2 vUv;
  float lin(float d) { return d >= 0.99999 ? uFar : uNear * uFar / (uFar - d * (uFar - uNear)); }
  float coc(float z) { return min(uMax, uK * abs(1.0 / uFocus - 1.0 / z)); }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime) * 43758.5453); }
  void main() {
    vec3 c = texture2D(tCol, vUv).rgb;
    if (uDof > 0.5) {
      float z0 = lin(texture2D(tDepth, vUv).x), c0 = coc(z0);
      vec3 sum = c; float wsum = 1.0;
      for (int i = 0; i < 24; i++) {
        float fi = float(i), r = sqrt((fi + 0.5) / 24.0) * uMax, a = fi * 2.39996;
        vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uTexel;
        float zt = lin(texture2D(tDepth, uv).x), ct = coc(zt);
        float wt = clamp(ct - r + 1.0, 0.0, 1.0);
        if (zt > z0) wt = min(wt, clamp(c0 - r + 1.0, 0.0, 1.0));   // a background tap does not blur over a sharper thing in front
        sum += texture2D(tCol, uv).rgb * wt; wsum += wt;
      }
      c = sum / wsum;
    }
    c *= uExp;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, uSat);
    c = (c - 0.5) * uCon + 0.5;
    c = c * uTint + uLift * (1.0 - clamp(c, 0.0, 1.0));
    c += (hash(vUv * 731.0) - 0.5) * uGrainAmp * uGrain;
    vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
    c *= 1.0 - uVig * smoothstep(0.35, 1.05, length(q) * 1.3);
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`;
const FINISH_VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const two = (n) => String(n).padStart(2, '0');
const hhmm = (h) => { const m = Math.round(h * 60) % 1440; return `${two(Math.floor(m / 60))}:${two(m % 60)}`; };
const fstopName = (n) => (n > 0 ? `f/${n}` : 'Off (all sharp)');

export function createPhotoMode({ camera, cam = null, player, boat, ocean, world, state, post = null, net = null, menu = null, renderer,
  keys = null, pressed = null, photo = null, birding = null, subjects = () => [], canEnter = () => true } = {}) {
  const el = renderer && renderer.domElement;
  const baseNear = camera.near;   // the near plane above water (made before camera.js changes it)
  const D = () => photoModeData(state.g);
  const S = { hour: 12, still: true, fov: PHOTOMODE.fov.def, roll: 0, exposure: 0, fstop: 0, focus: PHOTOMODE.focus.def, filter: 'natural', vignette: 0 };
  const F = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, anchor: { x: 0, y: 0, z: 0 } };
  const held = new Set();
  const padIn = { fwd: 0, side: 0, up: 0, fast: false };   // the controller's flying, added to the keys' in step()
  let on = false, from = '', policy = policyFor('solo'), save = false, tipT = 0;
  const mine = { fov: 0, near: 0 };   // what place() last set, to see when camera.js changes the lens under us
  const was = { time: 0, fov: 60, near: 0.1, postOn: true, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), uw: 0, mix: 0 };
  const _dir = new THREE.Vector3(), _at = new THREE.Vector3(), _out = { x: 0, y: 0, z: 0 }, _v = new THREE.Vector3();

  // ---- the last pass (made once; the target follows the drawing buffer's size)
  const U = {
    tCol: { value: null }, tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uNear: { value: 0.1 }, uFar: { value: 1000 },
    uFocus: { value: 12 }, uK: { value: 0 }, uMax: { value: 0 }, uDof: { value: 0 }, uAspect: { value: 1 }, uTime: { value: 0 },
    uSat: { value: 1 }, uCon: { value: 1 }, uExp: { value: 1 }, uGrain: { value: 0 }, uGrainAmp: { value: PHOTOMODE.grain }, uVig: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uLift: { value: new THREE.Vector3() },
  };
  const mFinish = new THREE.ShaderMaterial({ uniforms: U, vertexShader: FINISH_VERT, fragmentShader: FINISH_FRAG, depthTest: false, depthWrite: false });
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const fq = new THREE.Mesh(tri, mFinish); fq.frustumCulled = false;
  const fScene = new THREE.Scene(); fScene.add(fq);
  const fCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new THREE.Vector2();
  let rt = null;
  const hook = { on: false, depth: false, target: null, finish };
  function prepare() {   // once a frame from place(): what the last pass needs this frame
    const need = needsFinish(S) && !!(post && post.enabled);
    if (need) {
      renderer.getDrawingBufferSize(size);
      if (!rt) rt = new THREE.WebGLRenderTarget(size.x, size.y, { depthBuffer: false, stencilBuffer: false });
      else if (rt.width !== size.x || rt.height !== size.y) rt.setSize(size.x, size.y);
    }
    hook.target = need ? rt : null;
    hook.depth = need && S.fstop > 0;
  }
  function finish(r, depthOk) {
    if (hook.target) {
      const F2 = FILTERS[S.filter] || FILTERS.natural, H = rt.height;
      U.tCol.value = rt.texture; U.tDepth.value = SHARED.grab && SHARED.grab.depth ? SHARED.grab.depth.value : null;
      U.uDof.value = depthOk && S.fstop > 0 && U.tDepth.value ? 1 : 0;
      U.uTexel.value.set(1 / rt.width, 1 / H); U.uAspect.value = rt.width / H;
      U.uNear.value = camera.near; U.uFar.value = camera.far; U.uFocus.value = S.focus;
      U.uK.value = cocScale(camera.fov, S.fstop, H); U.uMax.value = maxBlurPx(H);
      U.uTime.value = (U.uTime.value + 0.37) % 100;
      U.uSat.value = F2.sat; U.uCon.value = F2.con; U.uExp.value = Math.pow(2, S.exposure); U.uGrain.value = F2.grain;
      U.uVig.value = Math.min(1, S.vignette + F2.vig); U.uTint.value.fromArray(F2.tint); U.uLift.value.fromArray(F2.lift);
      r.setRenderTarget(null); r.render(fScene, fCam);
    }
    if (save) { save = false; takePicture(); }
  }

  // ---- the picture: read the canvas right after this frame was drawn, and hand it to the browser as a download
  function takePicture() {
    if (!el || typeof el.toBlob !== 'function') { say('This browser cannot save the picture.'); return; }
    const name = pictureName(new Date());
    try {
      el.toBlob((blob) => {
        if (!blob) { say('The picture could not be made. Try again.'); return; }
        const url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = name; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        D().saved++;
        say(`Saved ${name} to your downloads.`);
        state.emit('photomode-saved', { name });
      }, 'image/png');
    } catch (e) { say('The picture could not be made. Try again.'); }
  }

  // ---- the panel
  const css = document.createElement('style'); css.textContent = UI_SCALE_CSS + scalePx(CSS, /^\.twpm-tip/); document.head.appendChild(css);   // the shared size rule (ui-style.js), as the settings panel
  const panel = document.createElement('div'); panel.className = 'twpm';
  const tip = document.createElement('div'); tip.className = 'twpm-tip';
  document.body.appendChild(panel); document.body.appendChild(tip);
  panel.innerHTML = `<h2>Photo mode</h2>
<div class="row" data-k="hour"><label><span>Time of day</span><b></b></label><input type="range" min="0" max="24" step="0.25"></div>
<div class="row" data-k="still"><label><span>Still the sea</span><input type="checkbox"></label></div>
<div class="note coop"></div>
<div class="row" data-k="fov"><label><span>Field of view</span><b></b></label><input type="range" min="0" max="1" step="0.005"></div>
<div class="row" data-k="roll"><label><span>Tilt</span><b></b></label><input type="range" min="${-PHOTOMODE.roll}" max="${PHOTOMODE.roll}" step="0.5"></div>
<div class="row" data-k="exposure"><label><span>Exposure</span><b></b></label><input type="range" min="${-PHOTOMODE.exposure}" max="${PHOTOMODE.exposure}" step="0.1"></div>
<div class="row" data-k="fstop"><label><span>Aperture (depth of field)</span></label><select>${PHOTOMODE.fstops.map((n) => `<option value="${n}">${fstopName(n)}</option>`).join('')}</select></div>
<div class="row" data-k="focus"><label><span>Focus</span><b></b></label><input type="range" min="0" max="1" step="0.002"></div>
<div class="row" data-k="filter"><label><span>Filter</span></label><select>${FILTER_ORDER.map((k) => `<option value="${k}">${FILTERS[k].name}</option>`).join('')}</select></div>
<div class="row" data-k="vignette"><label><span>Vignette</span><b></b></label><input type="range" min="0" max="${PHOTOMODE.vignette.max}" step="0.05"></div>
<div class="note nofx"></div>
<div class="btns"><button class="main" data-a="save">Save picture</button><button data-a="focus">Focus on the middle</button><button data-a="hide">Hide panel</button><button data-a="leave">Leave</button></div>
<div class="st"></div>
<div class="note help"></div>`;
  const rowOf = (k) => panel.querySelector(`[data-k="${k}"]`);
  const inp = (k) => rowOf(k).querySelector('input,select');
  const out = (k) => rowOf(k).querySelector('b');
  const stEl = panel.querySelector('.st');
  let sayT = 0;
  function say(t) { stEl.textContent = t; sayT = PHOTOMODE.sayFor; }
  function show() {   // the panel from S
    const set = (k, v, text) => { const i = inp(k); if (i.type === 'checkbox') i.checked = !!v; else i.value = String(v); const o = out(k); if (o) o.textContent = text; };
    set('hour', S.hour, hhmm(S.hour));
    set('still', S.still);
    set('fov', sliderFromFov(S.fov).toFixed(3), `${Math.round(S.fov)}°`);
    set('roll', S.roll, `${S.roll > 0 ? '+' : ''}${S.roll.toFixed(1)}°`);
    set('exposure', S.exposure, `${S.exposure > 0 ? '+' : ''}${S.exposure.toFixed(1)}`);
    set('fstop', S.fstop);
    set('focus', sliderFromFocus(S.focus).toFixed(3), S.focus < 10 ? `${S.focus.toFixed(1)} m` : `${Math.round(S.focus)} m`);
    set('filter', S.filter);
    set('vignette', S.vignette, S.vignette.toFixed(2));
    for (const k of ['hour', 'still']) { inp(k).disabled = !policy[k === 'hour' ? 'time' : 'still']; rowOf(k).classList.toggle('dis', inp(k).disabled); }
    panel.querySelector('.coop').textContent = policy.why;
    rowOf('focus').classList.toggle('dis', !(S.fstop > 0));
    panel.querySelector('.nofx').textContent = post && post.available ? '' : 'Depth of field and filters need the full graphics, which this computer cannot run.';
    const K = (id) => keyLabel(id);
    panel.querySelector('.help').textContent = `${K('forward')} ${K('left')} ${K('back')} ${K('right')} move, ${K('jump')} up, ${K('dive')} down, ${K('sprint')} faster. `
      + `Drag to look, the wheel zooms, click to focus there. ${K('gaff')} focuses on the middle, ${K('hud')} hides this panel, Enter saves, Esc leaves. `
      + 'Controller: left stick moves, right stick looks, RT up, LT down, LB faster, D-pad up and down zoom, X focuses, Y hides this panel, A saves, B leaves.';
  }
  function set(k, v) {
    switch (k) {
      case 'hour': if (policy.time) { S.hour = ((+v % 24) + 24) % 24; state.g.time = S.hour / 24 * DAY_SECONDS; } break;
      case 'still': if (policy.still) S.still = !!v; break;
      case 'fov': S.fov = Math.min(PHOTOMODE.fov.max, Math.max(PHOTOMODE.fov.min, +v || PHOTOMODE.fov.def)); break;
      case 'roll': S.roll = Math.min(PHOTOMODE.roll, Math.max(-PHOTOMODE.roll, +v || 0)); break;
      case 'exposure': S.exposure = Math.min(PHOTOMODE.exposure, Math.max(-PHOTOMODE.exposure, +v || 0)); break;
      case 'fstop': S.fstop = PHOTOMODE.fstops.includes(+v) ? +v : 0; break;
      case 'focus': S.focus = Math.min(PHOTOMODE.focus.max, Math.max(PHOTOMODE.focus.min, +v || PHOTOMODE.focus.def)); break;
      case 'filter': S.filter = FILTERS[v] ? v : 'natural'; break;
      case 'vignette': S.vignette = Math.min(PHOTOMODE.vignette.max, Math.max(0, +v || 0)); break;
      default: return false;
    }
    if (k !== 'hour' && k !== 'roll' && k !== 'focus') { const d = D(); if (k in d) d[k] = S[k]; }
    if (on) show();
    return true;
  }
  panel.addEventListener('input', (e) => {
    const row = e.target.closest('[data-k]'); if (!row) return;
    const k = row.dataset.k, v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (k === 'fov') set('fov', fovFromSlider(+v)); else if (k === 'focus') set('focus', focusFromSlider(+v)); else set(k, v);
  });
  panel.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') e.target.blur(); });   // the keys go back to the camera
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    b.blur();
    const a = b.dataset.a;
    if (a === 'save') api.save(); else if (a === 'focus') focusAlong(null); else if (a === 'hide') hidePanel(true); else if (a === 'leave') leave();
  });
  function hidePanel(h) {
    panel.classList.toggle('hide', h);
    if (h) { tip.textContent = `${keyLabel('hud')} shows the panel again.`; tip.classList.add('on'); tipT = PHOTOMODE.tipFor; } else tip.classList.remove('on');
  }

  // ---- focus on the middle of the frame, or on what is under the pointer (ndc: {x, y} in -1..1)
  function focusAlong(ndc) {
    if (ndc) _dir.set(ndc.x, ndc.y, 0.5).unproject(camera).sub(camera.position).normalize();
    else camera.getWorldDirection(_dir);
    const t = SHARED.time.value;
    const d = autoFocus(camera.position, _dir, { ground: (x, z) => world.groundAt(x, z), sea: (x, z) => ocean.heightAt(x, z, t), subjects: subjects() || [] });
    if (!(S.fstop > 0)) { S.fstop = PHOTOMODE.focusFstop; D().fstop = S.fstop; }   // asking for focus means wanting the blur
    set('focus', d);
    say(`Focused at ${d < 10 ? d.toFixed(1) : Math.round(d)} m.`);
  }

  // ---- open and close
  function enter(how = '') {
    if (on) return true;
    if (!state || state.g == null || (menu && menu.onTitle)) return false;
    on = true; live = handlers; from = how;
    policy = policyFor(net ? net.mode : 'solo');
    const d = D();
    Object.assign(S, { still: policy.still && d.still, roll: 0, exposure: d.exposure, fstop: d.fstop, filter: d.filter, vignette: d.vignette, hour: state.hour() });
    if (photo && photo.active && photo.lower) photo.lower();   // the camera in hand and the glasses give the lens back first
    if (birding && birding.active && birding.close) birding.close();
    was.time = state.g.time; was.fov = camera.fov; was.near = camera.near; was.uw = SHARED.uw.value.x; was.mix = SHARED.diveMix.value;
    was.pos.copy(camera.position); was.quat.copy(camera.quaternion); mine.fov = mine.near = 0;
    pauseHold(state, 'photomode', () => on);
    try { if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); } catch (e) { /* no pointer lock */ }
    F.pos.x = camera.position.x; F.pos.y = camera.position.y; F.pos.z = camera.position.z; F.vel.x = F.vel.y = F.vel.z = 0;
    Object.assign(F.anchor, F.pos);
    camera.getWorldDirection(_dir);
    F.yaw = Math.atan2(_dir.x, _dir.z); F.pitch = clampLook(Math.asin(Math.max(-1, Math.min(1, _dir.y))));
    S.fov = camera.fov > 1 ? Math.min(PHOTOMODE.fov.max, Math.max(PHOTOMODE.fov.min, camera.fov)) : S.fov;
    S.focus = autoFocus(camera.position, _dir, { ground: (x, z) => world.groundAt(x, z), sea: (x, z) => ocean.heightAt(x, z, SHARED.time.value), subjects: subjects() || [] });
    held.clear(); if (keys) keys.clear(); if (pressed) pressed.clear();
    if (post) { was.postOn = post.enabled; if (post.available) post.enabled = true; hook.on = true; post.photo = hook; }
    document.body.classList.add('tw-pm'); panel.classList.add('on'); hidePanel(false);
    stEl.textContent = ''; show();
    return true;
  }
  function leave() {
    if (!on) return;
    on = false; live = null; save = false;
    if (post) { hook.on = false; if (post.photo === hook) post.photo = null; post.enabled = was.postOn; }
    if (rt) { rt.dispose(); rt = null; hook.target = null; }
    if (policy.time) state.g.time = was.time;   // the time of day was for the picture only
    pauseRelease(state, 'photomode');   // (the title or a menu, if something showed it meanwhile, keeps its own hold)
    camera.fov = was.fov; camera.near = was.near; camera.updateProjectionMatrix();
    camera.position.copy(was.pos); camera.quaternion.copy(was.quat); SHARED.uw.value.x = was.uw; SHARED.diveMix.value = was.mix;   // camera.js takes it from here next frame
    held.clear(); if (keys) keys.clear(); if (pressed) pressed.clear(); drag.on = false; padIn.fwd = padIn.side = padIn.up = 0; padIn.fast = false;
    document.body.classList.remove('tw-pm'); panel.classList.remove('on'); tip.classList.remove('on');
    if (from === 'menu' && menu && menu.open && !menu.onTitle) menu.open();
    from = '';
  }

  // ---- keys (from the module's key layer while open; the remap layer has already put the player's keys on the defaults)
  const isField = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'SELECT') && panel.contains(t);
  const handlers = {
    key(e, down) {
      if (e.ctrlKey || e.metaKey || e.altKey || PASS.test(e.code)) return;   // the browser's own and the frame rate and full screen keys
      e.stopImmediatePropagation();
      const field = isField(e.target);
      if (!down) { held.delete(e.code); return; }
      if (e.code === 'Escape' || isAction(e, 'photoMode')) { e.preventDefault(); leave(); return; }
      if (e.code === 'Tab') return;   // move between the panel's controls
      if (field && /^Arrow|^Home$|^End$|^Page/.test(e.code)) return;   // the slider or the list moves
      if (e.code === 'Enter' || e.code === 'NumpadEnter') { if (!(e.target && e.target.tagName === 'BUTTON')) { e.preventDefault(); if (!e.repeat) api.save(); } return; }
      e.preventDefault();
      if (e.repeat) return;
      held.add(e.code);
      if (isAction(e, 'hud')) hidePanel(!panel.classList.contains('hide'));
      else if (isAction(e, 'gaff')) focusAlong(null);
    },
  };
  openKey = (e) => {   // F2 (or the player's key) while closed: open, when nothing else is up
    if (!isAction(e, 'photoMode') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (state.paused || !canEnter()) return;
    e.preventDefault(); e.stopImmediatePropagation(); enter('key');
  };
  if (hasWindow) window.addEventListener('blur', () => { held.clear(); drag.on = false; });

  // ---- the pointer on the picture: drag to look, the wheel zooms, a click focuses there
  const drag = { on: false, id: -1, x: 0, y: 0, moved: 0 };
  const onPic = (e) => on && el && e.target === el;
  if (hasWindow) {
    window.addEventListener('pointerdown', (e) => {
      if (!onPic(e)) return;
      e.stopImmediatePropagation(); e.preventDefault();
      const a = document.activeElement; if (a && a !== document.body && panel.contains(a) && a.blur) a.blur();   // the keys come back to the camera
      drag.on = true; drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY; drag.moved = 0;
    }, true);
    window.addEventListener('pointermove', (e) => {
      if (!on) return;
      if (drag.on && e.pointerId === drag.id) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
        const k = PHOTOMODE.lookSens * (cam && Number.isFinite(cam.sensitivity) ? cam.sensitivity : 1) * (S.fov / PHOTOMODE.fov.def);
        F.yaw = wrapYaw(F.yaw - dx * k); F.pitch = clampLook(F.pitch - dy * k * (cam && cam.invertY ? -1 : 1));
      }
      if (e.target === el || drag.on) e.stopImmediatePropagation();
    }, true);
    window.addEventListener('pointerup', (e) => {   // (not held back: camera.js and others must see the button come up)
      if (!on || !drag.on || e.pointerId !== drag.id) return;
      drag.on = false;
      if (drag.moved < PHOTOMODE.clickPx && el) { const r = el.getBoundingClientRect(); focusAlong({ x: (e.clientX - r.left) / r.width * 2 - 1, y: 1 - (e.clientY - r.top) / r.height * 2 }); }
    }, true);
    window.addEventListener('pointercancel', (e) => { if (e.pointerId === drag.id) drag.on = false; }, true);
    for (const ev of ['mousedown', 'mouseup', 'click', 'contextmenu', 'dblclick']) window.addEventListener(ev, (e) => { if (onPic(e)) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    window.addEventListener('wheel', (e) => {
      if (!onPic(e)) return;
      e.stopImmediatePropagation(); e.preventDefault();
      set('fov', S.fov * (1 + Math.sign(e.deltaY) * PHOTOMODE.wheelStep));
    }, { capture: true, passive: false });
  }

  // ---- each frame
  const _in = { fwd: 0, side: 0, up: 0, fast: false };
  const has = (id) => { for (const c of held) if (isAction({ code: c }, id)) return true; return false; };
  function step(dt) {
    if (!on) return dt;
    if (sayT > 0 && (sayT -= dt) <= 0) stEl.textContent = '';
    if (tipT > 0 && (tipT -= dt) <= 0) tip.classList.remove('on');
    // W/S: forward along the view; A/D: sideways (yaw 0 looks along +z, so the camera's right is -x)
    _in.fwd = (has('forward') ? 1 : 0) - (has('back') ? 1 : 0);
    _in.side = (has('left') ? 1 : 0) - (has('right') ? 1 : 0);
    _in.up = (has('jump') ? 1 : 0) - (has('dive') ? 1 : 0);
    _in.fast = has('sprint') || padIn.fast;
    _in.fwd += padIn.fwd; _in.side += padIn.side; _in.up += padIn.up;   // (moveCam keeps each within -1..1)
    moveCam(F.pos, F.yaw, F.pitch, _in, dt, _out, F.vel);
    const t = SHARED.time.value;
    const { out: c, held: stopped } = clampCam(_out, F.anchor, world.groundAt(_out.x, _out.z), ocean.heightAt(_out.x, _out.z, t), F.pos);
    if (stopped) { F.vel.x *= 0.5; F.vel.y *= 0.5; F.vel.z *= 0.5; }
    F.pos = c;
    return simDt(dt, S.still, policy);
  }
  function place(dt) {
    if (!on) return;
    _dir.set(Math.sin(F.yaw) * Math.cos(F.pitch), Math.sin(F.pitch), Math.cos(F.yaw) * Math.cos(F.pitch));
    camera.position.set(F.pos.x, F.pos.y, F.pos.z);
    camera.up.set(0, 1, 0);
    camera.lookAt(_at.copy(camera.position).add(_dir));
    if (S.roll) camera.rotateZ(S.roll * Math.PI / 180);
    const under = F.pos.y < ocean.heightAt(F.pos.x, F.pos.z, SHARED.time.value);
    SHARED.uw.value.x = under ? 1 : 0; SHARED.diveMix.value = under ? 1 : 0;   // the underwater look follows this camera, not the player's
    const near = under ? PHOTOMODE.diveNear : baseNear;
    if (camera.fov !== mine.fov || camera.near !== mine.near) { was.fov = camera.fov; was.near = camera.near; }   // camera.js's lens: given back on leaving
    if (camera.fov !== S.fov || camera.near !== near) { camera.fov = S.fov; camera.near = near; camera.updateProjectionMatrix(); }
    mine.fov = camera.fov; mine.near = camera.near;
    camera.updateMatrixWorld();
    if (boat && boat.viewFade) boat.viewFade(_v.copy(camera.position), null, false, dt);   // the rig's detail for this distance, nothing see-through
    prepare();
  }

  const api = {
    get on() { return on; }, get settings() { return S; }, get policy() { return policy; }, get camera() { return F; },
    enter, leave, step, place, set,
    /** The controller for this frame (gamepad.js): a padPhotoFrame, or null to let go. dt: the real time step. */
    pad(frame, dt = 0) {
      if (!on || !frame) { padIn.fwd = padIn.side = padIn.up = 0; padIn.fast = false; return; }
      padIn.fwd = frame.fwd; padIn.side = frame.side; padIn.up = frame.up; padIn.fast = !!frame.fast;
      const d = Math.min(0.1, Math.max(0, dt)), k = PHOTO_PAD.look * d * (cam && Number.isFinite(cam.sensitivity) ? cam.sensitivity : 1) * (S.fov / PHOTOMODE.fov.def);
      if (frame.yaw || frame.pitch) { F.yaw = wrapYaw(F.yaw - frame.yaw * k); F.pitch = clampLook(F.pitch - frame.pitch * k * (cam && cam.invertY ? -1 : 1)); }
      if (frame.zoom) set('fov', S.fov * (1 + frame.zoom * PHOTO_PAD.zoomRate * d));
      for (const what of frame.press || []) {
        if (what === 'save') api.save(); else if (what === 'focus') focusAlong(null);
        else if (what === 'hide') hidePanel(!panel.classList.contains('hide'));
        else if (what === 'leave') { leave(); return; }
      }
    },
    save() { if (!on) return false; save = true; say('Saving the picture...'); return true; },
    toggle(how = '') { return on ? (leave(), false) : enter(how); },
  };
  return api;
}

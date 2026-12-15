// Tidewright photo mode, the rules (Phase 9, wave 3). Pure: no three.js, no DOM; node tests call these
// (tests/photo/mode-rules.mjs). photomode.js is the paused free camera that uses them. Not the camera you carry
// (photocam.js, tool 3): photo mode stops the game and lets you fly the view anywhere near you to make a picture.
//
//   PHOTOMODE                  every number in one table (speeds, reach, lens, depth of field, filters, the still sea)
//   FILTERS / FILTER_ORDER     the looks a picture can take (grade numbers per filter, applied after the game's own grade)
//   policyFor(netMode)         what photo mode may do: solo pauses and stills the sea and sets the time; co-op does neither
//   simDt(dt, still, policy)   the time step the world gets while photo mode is open (a sliver when the sea is still)
//   moveCam(pos, yaw, pitch, input, dt, out)    the free camera's move for one frame (fly where you look)
//   clampCam(pos, anchor, ground, sea, out)     keep the camera near you, out of the ground and under the ceiling
//   clampLook(pitch), wrapYaw(yaw)
//   fovFromSlider(v), focusFromSlider(v), sliderFromFocus(d)   the panel's sliders and what they mean
//   cocScale(fovDeg, fstop, heightPx)   blur radius in pixels per (1/m) of defocus: radius = k * |1/focus - 1/depth|
//   blurRadius(k, focus, depth, maxPx)  the same, for one depth, capped (tests; the shader does it per pixel)
//   autoFocus(origin, dir, probe)       distance to the first thing on the middle ray: a subject, the ground or the sea
//   hourFromSlider(v), sliderFromHour(h)  the time of day slider (hours 0..24)
//   pictureName(date)          the saved file's name: tidewright-2026-12-14-131502.png
//   photoModeData(g)           a valid state.g.photoMode (the panel's last choices and pictures saved); an old save has none
//   needsFinish(s)             true when the last pass (depth of field or filter) has anything to do
//   PHOTO_PAD, padPhotoFrame(pad, prev)   the controller in photo mode: sticks, triggers and buttons -> one frame of input

export const PHOTOMODE = {
  // the free camera
  speed: 6, fast: 22,                     // m/s: normal, and with the run key held
  accel: 8,                               // per second: how quickly the camera reaches its speed (and stops)
  lookSens: 0.0035,                       // radians per pixel of drag (times the player's look sensitivity, camera.js)
  pitch: [-1.5, 1.5],                     // radians: nearly straight down to nearly straight up
  reach: 80,                              // m: how far from where you were the camera may fly (keeps the view inside the world that is built round you)
  up: 60,                                 // m above the sea at most
  clearGround: 0.35,                      // m: kept above the ground or the sea floor
  wheelStep: 0.06,                        // the wheel changes the field of view by this share a notch
  clickPx: 5,                             // a press that moves less than this (px) is a click: focus there
  // the lens
  fov: { min: 15, max: 100, def: 40 },    // degrees (the game's own camera is 38; photo mode starts from it)
  roll: 30,                               // degrees either way
  exposure: 2,                            // stops either way
  diveNear: 0.16,                         // m: the near plane under water (camera.js DIVE_NEAR)
  // depth of field
  focus: { min: 0.4, max: 600, def: 12 }, // m (the slider is logarithmic)
  fstops: [0, 1.4, 2, 2.8, 4, 5.6, 8, 11, 16],   // 0: off (everything sharp); the rest are apertures, wider blurs more
  fstopDef: 0,
  sensor: 0.024,                          // m: the frame's height, as a 35 mm camera (sets how much a given aperture blurs)
  maxBlur: 16,                            // px at 1080 lines (scaled with the picture's height)
  focusReach: 600,                        // m: autofocus looks this far
  focusStep: 0.5,                         // m: its first steps along the ray (they grow with distance)
  focusFstop: 2.8,                        // asking for focus with the aperture off opens it to this
  // time
  stillScale: 1e-4,                       // the world's time step while the sea is still (not 0: a few systems divide by dt)
  // the picture
  vignette: { max: 1, def: 0 },
  grain: 0.09,                            // film grain at a filter's grain 1 (display units, either way)
  // the panel
  sayFor: 6, tipFor: 2.5,                 // s: a status line, and the hint after hiding the panel
};

/** The looks. Display-space numbers applied after the game's own colour grade:
 *  sat: saturation multiplier, con: contrast multiplier round mid grey, tint: multiplied in, lift: added in the shadows,
 *  grain: film grain strength (0..1), vig: extra vignette. */
export const FILTERS = {
  natural: { name: 'Natural', sat: 1, con: 1, tint: [1, 1, 1], lift: [0, 0, 0], grain: 0, vig: 0 },
  vivid: { name: 'Vivid', sat: 1.35, con: 1.1, tint: [1, 1, 1], lift: [0, 0, 0], grain: 0, vig: 0.05 },
  warm: { name: 'Warm', sat: 1.08, con: 1.02, tint: [1.08, 1.0, 0.86], lift: [0.02, 0.01, 0], grain: 0, vig: 0.08 },
  cool: { name: 'Cool', sat: 0.95, con: 1.03, tint: [0.88, 0.98, 1.1], lift: [0, 0.01, 0.03], grain: 0, vig: 0.08 },
  faded: { name: 'Faded film', sat: 0.72, con: 0.82, tint: [1.02, 1.0, 0.95], lift: [0.07, 0.06, 0.05], grain: 0.35, vig: 0.15 },
  mono: { name: 'Black and white', sat: 0, con: 1.15, tint: [1, 1, 1], lift: [0, 0, 0], grain: 0.25, vig: 0.12 },
  sepia: { name: 'Sepia', sat: 0, con: 1.05, tint: [1.07, 0.93, 0.72], lift: [0.04, 0.025, 0.01], grain: 0.3, vig: 0.2 },
};
export const FILTER_ORDER = ['natural', 'vivid', 'warm', 'cool', 'faded', 'mono', 'sepia'];

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const num = (x, d) => (Number.isFinite(x) ? x : d);

/** What photo mode may do in a session. In co-op nobody can stop the shared sea or the host's clock, so photo mode there
 *  is like the pause menu: your own game pauses (the shared boat keeps sailing as she was), the sea moves and the time
 *  of day is the host's. */
export function policyFor(netMode = 'solo') {
  const solo = !netMode || netMode === 'solo';
  return { pause: true, still: solo, time: solo, why: solo ? '' : 'In co-op the sea and the time of day are shared, so they keep going.' };
}

/** The time step the world's update gets this frame. */
export function simDt(dt, still, policy = policyFor()) {
  const d = Math.max(0, num(dt, 0));
  return still && policy.still ? d * PHOTOMODE.stillScale : d;
}

export const clampLook = (p) => clamp(num(p, 0), PHOTOMODE.pitch[0], PHOTOMODE.pitch[1]);
export const wrapYaw = (a) => Math.atan2(Math.sin(num(a, 0)), Math.cos(num(a, 0)));

/**
 * One frame of the free camera. yaw: heading (0 looks along +z, the game's convention), pitch > 0 looks up.
 * input = { fwd, side, up: each -1..1, fast }. vel (optional, {x,y,z}) is eased toward the wanted speed.
 * Writes the new position to out and returns it.
 */
export function moveCam(pos, yaw, pitch, input = {}, dt = 0, out = { x: 0, y: 0, z: 0 }, vel = null) {
  const P = PHOTOMODE, d = clamp(num(dt, 0), 0, 0.1);
  const sp = input.fast ? P.fast : P.speed;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), spch = Math.sin(pitch);
  const f = clamp(num(input.fwd, 0), -1, 1), s = clamp(num(input.side, 0), -1, 1), u = clamp(num(input.up, 0), -1, 1);
  // forward follows the view (pitch included), side stays level, up is straight up
  let wx = (sy * cp * f + cy * s) * sp, wy = (spch * f + u) * sp, wz = (cy * cp * f - sy * s) * sp;
  const n = Math.hypot(wx, wy, wz); if (n > sp) { wx *= sp / n; wy *= sp / n; wz *= sp / n; }
  let vx = wx, vy = wy, vz = wz;
  if (vel) { const k = 1 - Math.exp(-P.accel * d); vel.x += (wx - vel.x) * k; vel.y += (wy - vel.y) * k; vel.z += (wz - vel.z) * k; vx = vel.x; vy = vel.y; vz = vel.z; }
  out.x = pos.x + vx * d; out.y = pos.y + vy * d; out.z = pos.z + vz * d;
  return out;
}

/** Keep the camera within reach of anchor, above the ground (ground: m, the ground or sea floor under it), and no more than
 *  PHOTOMODE.up above the sea (sea: m). Writes out; returns { out, held: true if it was moved back }. */
export function clampCam(pos, anchor, ground, sea, out = { x: 0, y: 0, z: 0 }) {
  const P = PHOTOMODE;
  let x = num(pos.x, anchor.x), y = num(pos.y, anchor.y), z = num(pos.z, anchor.z), held = false;
  const dx = x - anchor.x, dz = z - anchor.z, r = Math.hypot(dx, dz);
  if (r > P.reach) { x = anchor.x + dx * P.reach / r; z = anchor.z + dz * P.reach / r; held = true; }
  const lo = num(ground, -1e9) + P.clearGround, hi = num(sea, 0) + P.up;
  if (y < lo) { y = lo; held = true; }
  if (y > hi) { y = hi; held = true; }
  out.x = x; out.y = y; out.z = z;
  return { out, held };
}

/** Sliders: 0..1 in, a lens or a distance out. */
export const fovFromSlider = (v) => { const F = PHOTOMODE.fov; return F.min + (F.max - F.min) * clamp(num(v, 0.5), 0, 1); };
export const sliderFromFov = (f) => { const F = PHOTOMODE.fov; return clamp((num(f, F.def) - F.min) / (F.max - F.min), 0, 1); };
export function focusFromSlider(v) { const F = PHOTOMODE.focus; return F.min * Math.pow(F.max / F.min, clamp(num(v, 0), 0, 1)); }
export function sliderFromFocus(d) { const F = PHOTOMODE.focus; return clamp(Math.log(clamp(num(d, F.def), F.min, F.max) / F.min) / Math.log(F.max / F.min), 0, 1); }
export const hourFromSlider = (v) => clamp(num(v, 12), 0, 24) % 24;
export const sliderFromHour = (h) => ((num(h, 12) % 24) + 24) % 24;

/**
 * The thin-lens blur. The circle of confusion on a 35 mm frame is about (f * f / N) * |1/focus - 1/depth| (for focus well
 * past the focal length f); as a share of the frame's height (PHOTOMODE.sensor) times the picture's height in pixels,
 * halved for a radius. f comes from the field of view: f = (sensor / 2) / tan(fov / 2). fstop 0: no blur.
 */
export function cocScale(fovDeg, fstop, heightPx) {
  if (!(fstop > 0) || !(heightPx > 0)) return 0;
  const S = PHOTOMODE.sensor, f = (S / 2) / Math.tan(clamp(num(fovDeg, 60), 1, 170) * Math.PI / 360);
  return 0.5 * (f * f / fstop) / S * heightPx;
}
export function blurRadius(k, focus, depth, maxPx) {
  const F = Math.max(PHOTOMODE.focus.min, num(focus, PHOTOMODE.focus.def)), D = Math.max(0.01, num(depth, 1e6));
  return Math.min(num(maxPx, PHOTOMODE.maxBlur), num(k, 0) * Math.abs(1 / F - 1 / D));
}
export const maxBlurPx = (heightPx) => PHOTOMODE.maxBlur * clamp(num(heightPx, 1080), 240, 4320) / 1080;

/**
 * Autofocus: march the middle ray and return the distance to the first thing on it (m), or PHOTOMODE.focusReach.
 * origin, dir: {x,y,z} (dir a unit vector). probe = { ground(x, z), sea(x, z), subjects: [{ x, y, z, r }] }.
 * Above the water the sea surface stops the ray; below it the sea floor does, or the surface from below.
 */
export function autoFocus(origin, dir, probe = {}) {
  const P = PHOTOMODE, reach = P.focusReach;
  let best = reach;
  for (const s of probe.subjects || []) {   // spheres: the boat, you, your friends
    if (!s || !Number.isFinite(s.x)) continue;
    const ox = origin.x - s.x, oy = origin.y - s.y, oz = origin.z - s.z;
    const b = ox * dir.x + oy * dir.y + oz * dir.z, c = ox * ox + oy * oy + oz * oz - s.r * s.r, disc = b * b - c;
    if (disc < 0) continue;
    const q = Math.sqrt(disc), t = -b - q > 0 ? -b - q : -b + q;
    if (t > 0 && t < best) best = t;
  }
  const ground = probe.ground || (() => -1e9), sea = probe.sea || (() => 0);
  const under0 = origin.y < sea(origin.x, origin.z);
  let t = 0, step = P.focusStep;
  while (t < best) {
    t = Math.min(best, t + step);
    const x = origin.x + dir.x * t, y = origin.y + dir.y * t, z = origin.z + dir.z * t;
    const g = ground(x, z), s = sea(x, z);
    if (y <= g || (!under0 && y <= s) || (under0 && y >= s)) return Math.max(P.focus.min, t);
    step = Math.min(8, P.focusStep + t * 0.02);
  }
  return Math.max(P.focus.min, best);
}

const two = (n) => String(n).padStart(2, '0');
export function pictureName(date = new Date()) {
  const d = date instanceof Date && !isNaN(date) ? date : new Date(0);
  return `tidewright-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.png`;
}

/** A valid state.g.photoMode from anything (changes and returns it). Only the panel's look is kept, not the time of day
 *  or where the camera was: { filter, fstop, exposure, vignette, still, saved }. */
export function photoModeData(g) {
  let D = g.photoMode; if (!D || typeof D !== 'object' || Array.isArray(D)) D = g.photoMode = {};
  const P = PHOTOMODE;
  if (!FILTERS[D.filter]) D.filter = 'natural';
  if (!P.fstops.includes(D.fstop)) D.fstop = P.fstopDef;
  D.exposure = clamp(num(D.exposure, 0), -P.exposure, P.exposure);
  D.vignette = clamp(num(D.vignette, P.vignette.def), 0, P.vignette.max);
  delete D.fov;   // (photo mode starts from the game's own lens; an early build kept one here)
  D.still = D.still !== false;
  D.saved = Number.isFinite(D.saved) && D.saved >= 0 ? Math.floor(D.saved) : 0;
  return D;
}

/** True when the last pass has work: a blur, a filter other than Natural, exposure or a vignette. */
export function needsFinish(s = {}) {
  return (s.fstop > 0) || (s.filter && s.filter !== 'natural') || Math.abs(num(s.exposure, 0)) > 1e-3 || num(s.vignette, 0) > 1e-3;
}

// ---------------------------------------------------------------------------------------------------------------------------
// The controller in photo mode (Phase 10). The game is paused, so gamepad.js hands the pad to photo mode instead of the menus.
//   left stick   fly (forward and back, left and right)       right stick  look round
//   RT / LT      rise / sink (the more you pull, the faster)    LB           faster
//   D-pad up/down   zoom in / out (the field of view)           A  save the picture    B or Menu  leave
//   X  focus on the middle of the frame                         Y  hide or show the panel
export const PHOTO_PAD = {
  dead: 0.2, curve: 1.6,              // stick dead zone and response (travel past the dead zone) ^ curve
  look: 2.0,                          // radians a second at full stick, at the default field of view (narrower lenses turn slower)
  zoomRate: 0.9,                      // share of the field of view changed a second while a D-pad direction is held
  trigger: 0.08,                      // a trigger under this reads as let go
  // button name -> what pressing it does
  press: { A: 'save', B: 'leave', Menu: 'leave', X: 'focus', Y: 'hide' },
  index: { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, View: 8, Menu: 9, 'D-pad up': 12, 'D-pad down': 13 },
};
const stick = (v) => { const P = PHOTO_PAD, a = Math.abs(num(v, 0)); if (a <= P.dead) return 0; return Math.sign(v) * Math.pow(Math.min(1, (a - P.dead) / (1 - P.dead)), P.curve); };
/** One frame of controller input for photo mode. pad: { buttons: [{ pressed, value }], axes: [lx, ly, rx, ry] } or null.
 *  prev: an object kept between frames ({}), which remembers the buttons that were down so a press counts once.
 *  Returns { fwd, side, up, fast, yaw, pitch, zoom, press: ['save', ...], active }: fwd, side and up are -1..1 like the keys
 *  (side > 0 is to the camera's left), yaw and pitch are -1..1 stick travel (stick right is +yaw, down is +pitch, as for the
 *  mouse: drag right, drag down), zoom is -1 (in) .. 1 (out), press the buttons newly down this frame. */
export function padPhotoFrame(pad, prev = {}) {
  const P = PHOTO_PAD, out = { fwd: 0, side: 0, up: 0, fast: false, yaw: 0, pitch: 0, zoom: 0, press: [], active: false };
  const ax = (pad && pad.axes) || [];
  const down = (name) => { const b = pad && pad.buttons && pad.buttons[P.index[name]]; return !!b && (typeof b === 'object' ? !!b.pressed || num(b.value, 0) > 0.5 : !!b); };
  const trig = (name) => { const b = pad && pad.buttons && pad.buttons[P.index[name]]; if (!b) return 0; const v = typeof b === 'object' ? num(b.value, b.pressed ? 1 : 0) : +b; return v > P.trigger ? clamp(v, 0, 1) : 0; };
  if (!pad) { for (const k of Object.keys(prev)) delete prev[k]; return out; }
  out.fwd = -stick(ax[1]); out.side = -stick(ax[0]);
  out.up = trig('RT') - trig('LT');
  out.fast = down('LB');
  out.yaw = stick(ax[2]); out.pitch = stick(ax[3]);
  out.zoom = (down('D-pad down') ? 1 : 0) - (down('D-pad up') ? 1 : 0);
  for (const [name, what] of Object.entries(P.press)) {
    const d = down(name), was = !!prev[name]; prev[name] = d;
    if (d && !was) out.press.push(what);
  }
  out.active = !!(out.fwd || out.side || out.up || out.yaw || out.pitch || out.zoom || out.press.length);
  return out;
}

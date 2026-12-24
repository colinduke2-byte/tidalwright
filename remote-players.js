// Tidewright remote players: draws every other player in the session from presence.
//
// createRemotePlayers({ scene, net, ocean, world, boat, camera }) -> { update(dt), count, debug, dispose() }
//   net.peers() -> [{ peer, isMe?, name, pal, p }] where p is that peer's presence: { sent (sender clock, ms), name, pal,
//   pl (avatar state, see below), ev: [{ id, k:'catch', name, kg }] }.
//   Call update(dt) once per frame, after the camera has moved (name tags project with the camera as it is).
//
// localAvatarState(player, fishing, seat?, out?) -> the `pl` object the local page publishes, e.g. every frame:
//   net.setPresence({ pl: localAvatarState(player, fishing, crew.mySeat) });
//   (net coalesces to about 15 to 20 Hz). Reads only public fields of player.js and fishing.js; no edits needed there.
//
// ---------------------------------------------------------------------------------------------------------------
// pl SCHEMA (all numbers; strings only for m, tool, seat)
//   m    'walk' | 'swim' | 'dive' | 'helm' | 'crew'      what the player is doing
//   x y z  position of the feet (swim: the body; dive: the body centre), 2 decimals, y up, sea level 0
//   f    facing yaw in radians (forward = (sin f, 0, cos f)), 2 decimals
//   vx vz  velocity m/s, 2 decimals
//   tool 'spear' | 'rod'
//   seat boat seat id or null (the crew module draws seated players; this module hides its avatar then)
//   a    anim extras, only the fields that are non-zero are sent (a missing field means 0):
//     c   0..1   charge: spear draw (tool spear) or cast power (tool rod, while winding up)
//     sn  int    spear throw counter, +1 per throw. A change makes the remote start a flying spear.
//     sx sy sz   unit direction of the last throw (2 decimals)
//     sv  m/s    launch speed of the last throw (1 decimal)
//     sr  m      range of the last throw, tip travel (1 decimal)
//     g   1..3   spear gear when it is not the pole spear: 1 sling, 2 band gun, 3 pneumatic gun (missing = pole spear)
//     hl  1|2    head lamp: 1 owned and off, 2 on (missing = none). Old clients ignore both fields; a missing field is 0.
//     rs  int    rod state: 0 idle 1 charge 2 whip 3 flight 4 wait 5 bite 6 fight 7 landed 8 retract
//                (= index in fishing.debug.state: idle charge whip flight wait bite fight landed retract)
//     rt  0..1.2 line tension (fishing.debug.tension), drives the rod bend and the line colour
//     rf  0|1|2  fish phase while fighting: 0 rest, 1 tell, 2 run
//     bx by bz   bobber position (2 decimals), sent while rs is 2..8 (y matters in flight and retract; it is
//                recomputed from the water surface the rest of the time)
//     tk  int    scripted move in progress (player.animState): 1 hop, 2 dive, 3 climb, 4 tumble, 5 ladder; +8 if it starts seated,
//                +16 if it ends seated.  tu 0..1: how far through it is (2 decimals)
//     rp  num    on a boarding ladder (tk 5): the rung phase, rungs climbed from the bottom rung (player.js T.rungPh, 2 decimals),
//                so a friend's copy steps once a rung on any ladder. Missing: the old fixed three steps over the climb.
//     ar  1      in the air (a jump or a fall) while m is 'walk'
//     kn  0..1   just knocked overboard: spluttering, falling to 0
//     ch  0..1   how cold they are (coldwater.js): hunched and shivering
//     li  [h, p] lying down: the height of what they lie on above their feet (m), and how far they are propped up 0..1
//   (tk, tu, ar, kn, ch, li are additions for the new animation clips: an old client ignores them, a new one treats them as 0.)
//     fl  [fx, fz, ex, ey, ez]   spearfishing float out (spear.js: a big fish runs with the float line): the float's x and z
//                (its height is the sea's, worked out here) and the line's other end, the spear in the fish. Sent only then.
//     sf  [id, cm, id, cm, ...]  the stringer at the hip: up to 4 speared fish, species id and drawn length in cm (spear.js
//                draws them no longer than 50 cm). Sent only while fish hang there (walking, swimming or diving).
//   (fl and sf are additions too: an old client ignores them; a missing field means no float and an empty stringer.)
//     fh  [id, cm, x, y, z, yaw, pitch, roll]   the fish on their line, on the gaff, held up or on the spear, as their own page draws it (only then)
//     rd  [yaw, pitch]   where the rod points in a fight, so a friend sees it leaned over and lifted
//   Typical size: 120 bytes standing, about 260 bytes with a rod out and a fish on; fl adds about 45 bytes, sf up to about 110.
// ---------------------------------------------------------------------------------------------------------------
import { touch } from './watertouch.js';
import { bodyWater, newBodyWet } from './bodywater.js';   // the waterline on him
import { friendRod } from './friendrod.js';   // his reel, and the hand that winds it
import * as THREE from 'three';
import { SHARED, makeToonMaterial } from './shared.js';
import { buildCharacter, createAnimator, PALETTES } from './character.js';
import { WEAR, dress, undress } from './coldwear.js';
import { createBedSettle } from './seabed.js';
import { isLookCode, rigOptsFor, shirtOf } from './looks-char.js';   // char: a player's own look (lk in their presence)
import { buildCameraModel } from './camera-model.js';   // photocam.js: a friend's camera
import { buildSpeciesMesh, speciesById } from './sealife.js';
import { sfx } from './sfx.js';   // a friend's footsteps

import { SEA } from './sealevel.js';
import { catchShow } from './catchshow.js';   // a catch held up
import { armTo, shaftBlocked } from './spearhold.js';
import { onShift } from './origin.js';   // the moving origin (PHASE11.md)   // a friend's stringer: the fish as spear.js hangs them

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

// ---- tuning ----
const BASE_DELAY = 0.12;        // s behind the sender's clock
const MAX_DELAY = 0.26;
const MAX_EXTRAP = 0.25;        // s of extrapolation on a gap
const SNAP_DIST = 8;            // m
const CAP = 32, STR = 32;       // ring buffer: samples per peer, floats per sample
const FADE_IN = 2.5, FADE_OUT = 1.8, FADE_SEAT = 7;
const NAME_MAX = 16, FISH_NAME_MAX = 24;
// Places on the wire are in our own frame (net.js converts them, task 4.1), so they reach as far as the sea does: net.js clamps
// every number to 1e6 m before converting, and a friend a whole voyage away is still a finite place.
const REACH = 2e6;
/** How far (m) a drawn spear is held out from the head, to the friend's right and a little down, and how far (rad, at full power) a rod winding up is splayed out to the right
 *  and how far (m) its grip moves out, so neither goes up through the hat brim: tests/coop/hold-node.mjs measured them (the straw hats were 0.1 to 0.3 cm into the shaft before). */
export const HOLD_SIDE = 0.09, HOLD_DOWN = 0.04, HOLD_SPLAY = 0.7, HOLD_ROD_SIDE = 0.03;
/** How far (0 to 1) the rod leans out while winding up at power c (0 to 1): it grows all the way to full power, where the rod is
 *  furthest back over the hat. The lean is HOLD_SPLAY times it and the grip's move HOLD_ROD_SIDE times it; it eases back on the cast. */
export const holdLean = (c) => Math.sin(Math.PI / 2 * Math.min(1, Math.max(0, c)));
const SPEAR_LEN = 1.9, TIP = 1.2, ROD_L = 2.2, NS = 10, RAD = 5, LINE_N = 14;

// sample channels
const T = 0, X = 1, Y = 2, Z = 3, F = 4, VX = 5, VZ = 6;                // interpolated
const C = 7, RT = 8, BX = 9, BY = 10, BZ = 11, TU = 12, KN = 13;        // interpolated
const M = 14, TOOL = 15, SEAT = 16, SN = 17, SX = 18, SY = 19, SZ = 20, SV = 21, SR = 22, RS = 23, RF = 24, TK = 25, AIR = 26, GEAR = 27, HL = 28, HAS = 29;   // discrete
const RP = 30, RPH = 31;   // the ladder's rung phase (interpolated while both samples have one) and whether it was sent
const KINDS = [null, 'hop', 'dive', 'climb', 'tumble', 'ladder'], KIND_IX = { hop: 1, dive: 2, climb: 3, tumble: 4, ladder: 5 };   // (5: up or down a boarding ladder, ladders.js)

const MODES = { walk: 0, swim: 1, dive: 2, helm: 3, crew: 4 };
const TOOLS = { spear: 1, rod: 2, camera: 3, 'camera-up': 4 };   // camera: photocam.js, in the hand (3) or at the eye (4)
const GEAR_IX = { sling: 1, gun: 2, pneu: 3 };
const STRINGER_MAX = 4, STRINGER_POOL = 16;   // fish on one friend's stringer (as spear.js); instances per species for every friend
const ROD_STATES = ['idle', 'charge', 'whip', 'flight', 'wait', 'bite', 'fight', 'landed', 'retract'];

// ---- validation of untrusted numbers ----
const num = (v, lo, hi, def = 0) => (typeof v === 'number' && v === v ? (v < lo ? lo : v > hi ? hi : v) : def);
const r2 = (v) => Math.round(v * 100) / 100;
const r1 = (v) => Math.round(v * 10) / 10;
function cleanText(s, max) {
  if (typeof s !== 'string') return '';
  let out = '';
  for (let i = 0; i < s.length && out.length < max; i++) { const c = s.charCodeAt(i); if (c >= 32 && c !== 127) out += s[i]; }
  return out.trim();
}

// ---------------------------------------------------------------------------------------------------------------
// The local side: build `pl` from the local player and the fishing module.
// ---------------------------------------------------------------------------------------------------------------
const localTrack = new WeakMap();
export function localAvatarState(player, fishing, seat = null, out = null) {
  const pl = out ?? {};
  const a = pl.a = out && out.a ? out.a : {};
  for (const k in a) delete a[k];
  const pos = player.position, vel = player.velocity;
  pl.m = player.mode; pl.x = r2(pos.x); pl.y = r2(pos.y); pl.z = r2(pos.z); pl.f = r2(player.facing || 0);
  pl.vx = r2(vel.x); pl.vz = r2(vel.z); pl.tool = player.tool === 'rod' ? 'rod' : player.tool === 'camera' ? (player.cameraUp ? 'camera-up' : 'camera') : 'spear'; pl.seat = seat ?? null;
  let tr = localTrack.get(player);
  if (!tr) { tr = { sn: 0, last: 'hand', dx: 0, dy: 0, dz: 1, v: 0, r: 0 }; localTrack.set(player, tr); }
  const sp = player.debug?.spear;
  if (sp) {
    if (sp.state !== 'hand' && tr.last === 'hand') { tr.sn++; tr.dx = sp.dir.x; tr.dy = sp.dir.y; tr.dz = sp.dir.z; tr.v = sp.v0; tr.r = sp.range; }
    tr.last = sp.state;
  }
  if (tr.sn > 0) { a.sn = tr.sn; a.sx = r2(tr.dx); a.sy = r2(tr.dy); a.sz = r2(tr.dz); a.sv = r1(tr.v); a.sr = r1(tr.r); }
  { const gi = GEAR_IX[player.spearKit?.gear?.id]; if (gi) a.g = gi; if (player.lampState) a.hl = player.lampState; }
  {   // the spearfishing float and the stringer (spear.js draws both for the local diver; these are what it drew this frame)
    const kd = player.spearKit?.debug, fb = kd?.floatBuoy, S = player.debug?.spear, st = kd?.stringer;
    if (fb && fb.visible && S && S.pos) a.fl = [r2(fb.position.x), r2(fb.position.z), r2(S.pos.x), r2(S.pos.y), r2(S.pos.z)];
    if (st && st.n > 0) {
      const sf = []; for (let i = 0; i < st.n && i < STRINGER_MAX; i++) { const it = st.items[i]; sf.push(it.sp.id, Math.round(it.sp.length * it.scale * 100)); }
      a.sf = sf;
    }
  }
  {   // the fish in play: the rod's (fishing.debug.fishSeen) or the one on the spear
    const f = catchShow.on && catchShow.seen.id ? catchShow.seen : pl.tool === 'rod' && fishing && fishing.debug ? fishing.debug.fishSeen : null, S = pl.tool === 'spear' ? player.debug?.spear : null;
    if (f && f.id) a.fh = [f.id, Math.round(f.cm), r2(f.x), r2(f.y), r2(f.z), r2(f.yaw), r2(f.pitch), r2(f.roll)];
    else if (S && S.state !== 'hand' && S.hit && S.fishMesh && S.fishMesh.visible && S.hit.species && S.pos) a.fh = [S.hit.species.id, Math.round(S.hit.species.length * S.fishScale * 100), r2(S.pos.x + S.dir.x * (TIP - 0.3)), r2(S.pos.y + S.dir.y * (TIP - 0.3)), r2(S.pos.z + S.dir.z * (TIP - 0.3)), r2(Math.atan2(S.dir.x, S.dir.z) + Math.PI / 2), 0, 0];
  }
  if (pl.tool === 'spear') { const c = player.charge; if (c > 0.005) a.c = r2(c); }
  else if (fishing && fishing.debug) {
    const d = fishing.debug, rs = ROD_STATES.indexOf(d.state);
    if (rs > 0) {
      a.rs = rs;
      if (rs === 1) a.c = r2(d.power);
      else {
        const b = d.bobber;
        if (b) { a.bx = r2(b.x); a.by = r2(b.y); a.bz = r2(b.z); }
        if (rs === 6) { a.rt = r2(d.tension); const ph = d.phase; a.rf = ph === 'run' ? 2 : ph === 'tell' ? 1 : 0; if (typeof d.rodYaw === 'number') a.rd = [r2(d.rodYaw), r2(d.rodPitch)]; }
      }
    }
  }
  const as = player.animState;
  if (as) {
    if (as.transit && KIND_IX[as.transit]) { a.tk = KIND_IX[as.transit] + (as.fromSeat ? 8 : 0) + (as.toSeat ? 16 : 0); a.tu = r2(as.u); }
    if (as.transit === 'ladder' && typeof as.rungPh === 'number' && as.rungPh === as.rungPh) a.rp = r2(as.rungPh);
    if (!as.grounded && pl.m === 'walk' && !as.transit) a.ar = 1;
    if (as.knocked > 0.02) a.kn = r2(as.knocked);
  }
  if (player.chill && player.chill.meter > 0.02) a.ch = r2(player.chill.meter);
  if (player.lie && !(as && as.transit)) a.li = [r2(player.lie.h), r2(player.lie.prop || 0)];
  else if (player.indoors && player.benchSeat > 0) a.se = r2(player.benchSeat);   // sat at a cabin table (cabins.js)
  return pl;
}

// ---------------------------------------------------------------------------------------------------------------
// Geometry helpers (tools). One mesh each, vertex colours, drawn with the peer's own fade material.
// ---------------------------------------------------------------------------------------------------------------
const _c = new THREE.Color();
function mergeParts(parts) {   // parts: [{ g, hex? , fn?(y) -> Color }]
  const pieces = parts.map((p) => (p.g.index ? p.g.toNonIndexed() : p.g));
  let total = 0; for (const g of pieces) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0;
  pieces.forEach((g, i) => {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let k = 0; k < p.count; k++, o++) {
      pos[o * 3] = p.getX(k); pos[o * 3 + 1] = p.getY(k); pos[o * 3 + 2] = p.getZ(k);
      nor[o * 3] = n.getX(k); nor[o * 3 + 1] = n.getY(k); nor[o * 3 + 2] = n.getZ(k);
      const c = parts[i].fn ? parts[i].fn(p.getY(k)) : _c.set(parts[i].hex);
      col[o * 3] = c.r; col[o * 3 + 1] = c.g; col[o * 3 + 2] = c.b;
    }
    g.dispose();
  });
  parts.forEach((p) => p.g.dispose());
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return geo;
}
function buildSpearGeo() {
  return mergeParts([
    { g: new THREE.CylinderGeometry(0.022, 0.022, SPEAR_LEN, 6).rotateX(Math.PI / 2).translate(0, 0, SPEAR_LEN * 0.5 - 0.75), hex: '#c99a62' },
    { g: new THREE.ConeGeometry(0.05, 0.26, 6).rotateX(Math.PI / 2).translate(0, 0, SPEAR_LEN - 0.75 + 0.12), hex: '#d9e2e8' },
    { g: new THREE.CylinderGeometry(0.035, 0.035, 0.16, 6).rotateX(Math.PI / 2).translate(0, 0, -0.65), hex: '#e8553d' },
  ]);
}
function buildBobberGeo() {
  const red = new THREE.Color(1.0, 0.24, 0.16), yel = new THREE.Color(1, 0.86, 0.3), wht = new THREE.Color(0.97, 0.97, 0.97);
  return mergeParts([
    { g: new THREE.SphereGeometry(0.36, 12, 8), fn: (y) => (y > 0.12 ? red : y > -0.02 ? yel : wht) },
    { g: new THREE.CylinderGeometry(0.05, 0.05, 0.6, 6).translate(0, 0.6, 0), hex: '#ffd27a' },
  ]);
}
function buildRodGeo() {
  const geo = new THREE.BufferGeometry();
  const n = (NS + 1) * RAD;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), idx = [];
  for (let i = 0; i < NS; i++) for (let r = 0; r < RAD; r++) {
    const a = i * RAD + r, b = i * RAD + (r + 1) % RAD, c = (i + 1) * RAD + r, d = (i + 1) * RAD + (r + 1) % RAD;
    idx.push(a, c, b, b, c, d);
  }
  const k = new THREE.Color();
  for (let i = 0; i <= NS; i++) {
    const u = i / NS;
    if (u < 0.17) k.set('#4a3020'); else k.setHSL(0.09, 0.55, lerp(0.42, 0.62, u));
    for (let r = 0; r < RAD; r++) { const j = (i * RAD + r) * 3; col[j] = k.r; col[j + 1] = k.g; col[j + 2] = k.b; }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 1), 3);   // local space, never recomputed
  return geo;
}
const bendAt = (u, d) => -d * u * u;
function fillRod(geo, bend) {
  const pos = geo.attributes.position.array, nor = geo.attributes.normal.array, d = bend * 0.62;
  for (let i = 0; i <= NS; i++) {
    const u = i / NS, y = bendAt(u, d), z = u * ROD_L * (1 - 0.05 * Math.abs(bend));
    const dy = (-2 * d * u) / ROD_L, inv = 1 / Math.hypot(dy, 1);
    const ty = dy * inv, tz = inv;                  // tangent in the y-z plane; the ring normal is x or (0, tz, -ty)
    const rad = lerp(0.03, 0.011, Math.pow(u, 0.7)) * (u < 0.17 ? 1.15 : 1);   // a little stouter than the local rod (fishing.js grip 0.03, blank under 0.015) so it reads at a distance; it was 0.085 at the butt, a beam
    for (let r = 0; r < RAD; r++) {
      const a = (r / RAD) * TAU, cs = Math.cos(a), sn = Math.sin(a), k = (i * RAD + r) * 3;
      const ny = tz * sn, nz = -ty * sn;
      nor[k] = cs; nor[k + 1] = ny; nor[k + 2] = nz;
      pos[k] = cs * rad; pos[k + 1] = y + ny * rad; pos[k + 2] = z + nz * rad;
    }
  }
  geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
}

// ---------------------------------------------------------------------------------------------------------------
// Module
// ---------------------------------------------------------------------------------------------------------------
const EMPTY = [];

let cssDone = false;
const CSS = `
.rp-tags { position: fixed; inset: 0; pointer-events: none; overflow: hidden; z-index: 3; }
.rp-tag { position: absolute; left: 0; top: 0; display: none; align-items: center; gap: 6px; padding: 3px 9px 3px 7px; border-radius: 999px;
  background: rgba(8, 30, 46, 0.72); color: #eaf7ff; font: 600 12.5px/1.25 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  white-space: nowrap; will-change: transform; text-shadow: 0 1px 2px rgba(0,0,0,0.4); }
.rp-tag i { width: 9px; height: 9px; border-radius: 50%; box-shadow: 0 0 0 1.5px rgba(255,255,255,0.85); flex: none; }
.rp-toasts { position: fixed; left: 50%; top: calc(150px + env(safe-area-inset-top, 0px)); transform: translateX(-50%); display: flex;
  flex-direction: column; align-items: center; gap: 6px; pointer-events: none; z-index: 6; max-width: calc(100vw - 32px); }
.rp-toast { padding: 7px 14px; border-radius: 10px; background: rgba(8, 30, 46, 0.72); color: #eaf7ff; font: 13px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  opacity: 0; transition: opacity .3s; display: none; text-align: center; backdrop-filter: blur(4px); }
.rp-toast b { color: #ffd27a; font-weight: 600; }
.rp-toast.show { opacity: 1; }
`;

export function createRemotePlayers({ scene, net, ocean, world, boat, camera } = {}) {
  if (!cssDone && typeof document !== 'undefined') {
    cssDone = true; const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  }
  const tagLayer = document.createElement('div'); tagLayer.className = 'rp-tags'; document.body.appendChild(tagLayer);
  const toastBox = document.createElement('div'); toastBox.className = 'rp-toasts'; document.body.appendChild(toastBox);
  const toasts = [];
  for (let i = 0; i < 3; i++) {
    const el = document.createElement('div'); el.className = 'rp-toast'; toastBox.appendChild(el);
    toasts.push({ el, age: 99, on: false });
  }
  const TOAST_LIFE = 5, TOAST_OUT = 0.35;

  // shared tool geometry (one copy, never disposed per peer)
  const spearGeo = buildSpearGeo(), bobberGeo = buildBobberGeo();
  // Guns: copies of the local kit's gun models (spear.js builds them once and names the groups; geometry and materials are
  // shared, nothing here disposes them). The 9 band meshes at the end of the band gun are dropped: they are placed by the
  // loading code and have no meaning on a copy.
  let gunTpl = null;
  function gunCopy(id) {
    if (!gunTpl) gunTpl = scene.getObjectByName('spear-gun') ?? null;
    const src = gunTpl?.getObjectByName(id === 2 ? 'band-gun' : 'pneu-gun');
    if (!src) return null;
    const g = src.clone(true); g.visible = true;
    if (id === 2) for (let i = 0; i < 9; i++) g.remove(g.children[g.children.length - 1]);
    const o = new THREE.Group(); o.add(g); o.visible = false; o.frustumCulled = false; o.userData.gear = id; scene.add(o); return o;
  }
  // A friend's float (the same orange float and yellow line as spear.js) and the fish on their stringer: one instanced mesh per
  // species for every friend, filled again each frame.
  const floatGeo = new THREE.SphereGeometry(0.2, 10, 7).scale(1, 0.8, 1.7), floatMat = makeToonMaterial({ color: '#ff7a2f', key: 'player' });
  const floatLineGeo = new THREE.CylinderGeometry(0.014, 0.014, 1, 4).translate(0, 0.5, 0).rotateX(Math.PI / 2), floatLineMat = makeToonMaterial({ color: '#ffd27a', key: 'player' });
  const fhMeshes = new Map();   // the fish in play: up to FH_POOL of a kind at once, with their tails going
  const FH_POOL = 4;
  function drawFh(e, dt) {
    if (!e.fhSp || e.away || e.leaving) return;
    let m = fhMeshes.get(e.fhSp.id);
    if (!m) { m = buildSpeciesMesh(e.fhSp, FH_POOL); m.castShadow = false; m.frustumCulled = false; m.name = 'rp-fish-' + e.fhSp.id; m.count = 0; scene.add(m); fhMeshes.set(e.fhSp.id, m); }
    const i = m.count; if (i >= FH_POOL) return;
    const k = damp(14, dt), A = e.fh, B = e.fhT; for (let j = 0; j < 3; j++) A[j] += (B[j] - A[j]) * k; for (let j = 3; j < 6; j++) A[j] += wrap(B[j] - A[j]) * k;
    _e.set(-A[4], A[3], A[5], 'YXZ'); _q.setFromEuler(_e); _m4.compose(_v.set(A[0], A[1], A[2]), _q, _sc.setScalar(e.fhScale)); m.setMatrixAt(i, _m4); m.instanceMatrix.needsUpdate = true;
    e.fhPh += dt * TAU * (e.fhSp.swim?.freq ?? 3); const sw = m.geometry.getAttribute('aSwim'); if (sw) { sw.array[i * 2] = e.fhPh; sw.array[i * 2 + 1] = 1; sw.needsUpdate = true; }
    m.count = i + 1; m.visible = true;
  }
  const strMeshes = new Map();
  function strMesh(sp) {
    let m = strMeshes.get(sp.id);
    if (!m) { m = buildSpeciesMesh(sp, STRINGER_POOL); m.castShadow = false; m.frustumCulled = false; m.name = 'rp-stringer-' + sp.id; m.count = 0; m.visible = false; scene.add(m); strMeshes.set(sp.id, m); }
    return m;
  }
  const loopMat = makeToonMaterial({ color: '#c23a28', key: 'player' });
  const lensMat = new THREE.MeshBasicMaterial({ color: '#fff1c8', fog: false, toneMapped: false });
  const lampDark = makeToonMaterial({ color: '#232c33', key: 'headlamp' });
  const glowMat = new THREE.ShaderMaterial({
    uniforms: { uK: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: 'varying vec2 vU; void main() { vU = position.xy * 2.0; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * 0.3; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float uK; varying vec2 vU; void main() { float r2 = dot(vU, vU); float a = exp(-r2 * 5.0) * (1.0 - smoothstep(0.7, 1.0, r2)); gl_FragColor = vec4(vec3(1.0, 0.93, 0.74) * a * uK, 1.0); }',
  });
  // a head lamp on a strap over the mask, the same look as the local diver's (dive.js); the glow shows while it is on
  function addLamp(e) {
    const host = e.rig.mask ?? e.rig.head, g = new THREE.Group(); g.name = 'rp-head-lamp';
    const Y = 0.082, RX = 0.118, RZ = 0.128, ZC = -0.006, pts = [];
    for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; pts.push(new THREE.Vector3(Math.sin(a) * RX, Y, ZC + Math.cos(a) * RZ)); }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 20, 0.0065, 5, true), lampDark));
    const zf = ZC + RZ;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.024, 0.038, 12).rotateX(Math.PI / 2), lampDark); body.position.set(0, Y + 0.004, zf + 0.012); g.add(body);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.019, 12), lensMat); lens.position.set(0, Y + 0.004, zf + 0.0325); g.add(lens);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat); glow.position.set(0, Y + 0.004, zf + 0.045); glow.frustumCulled = false; glow.renderOrder = 5; glow.visible = false; g.add(glow);
    host.add(g); e.lamp = g; e.lampGlow = glow; e.lampLens = lens;
  }

  const byId = new Map(), entries = [];
  let clock = 0, frame = 0;
  const api = { count: 0, entries, debug: null };

  // temps
  const YAX = new THREE.Vector3(0, 1, 0);
  const _hand = new THREE.Vector3(), _grip = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _proj = new THREE.Vector3(), _tip = new THREE.Vector3(), _bob = new THREE.Vector3();
  const _e = new THREE.Euler(), _m4 = new THREE.Matrix4(), _sc = new THREE.Vector3();
  const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), ZAX = new THREE.Vector3(0, 0, 1);
  const _col = new THREE.Color(), CALM = new THREE.Color(0xfff3cf), TIGHT = new THREE.Color(0xffb54d), DANGER = new THREE.Color(0xff4f3f);

  // ---------------------------------------------------------------- entries
  function makeEntry(id) {
    const e = {
      id, name: '', pal: '', stamp: 0, leaving: false, alpha: 0, rate: FADE_IN, hidden: false, away: false,
      buf: new Float64Array(CAP * STR), head: 0, n: 0, lastSent: -1, lastT: 0,
      hasOff: false, off: 0, ivl: 0.05, dev: 0.01, delay: BASE_DELAY, rt: 0, haveRt: false,
      cur: new Float64Array(STR), curValid: false, extrap: false, wasExtrap: false, gap: 0,
      px: 0, py: 0, pz: 0, ex: 0, ey: 0, ez: 0, ux: 0, uy: 0, uz: 0, wx: 0, wz: 0, drawnT: 0, dx: 0, dy: 0, dz: 0, fAng: 0, hasDisp: false, snaps: 0, speed: 0,
      rig: null, mat: null, lineMat: null, spearMesh: null, rodMesh: null, bobMesh: null, lineMesh: null, linePos: null,
      tag: null, tagDot: null, tagText: null, tagShown: false, tagX: -1e9, tagY: -1e9, tagO: -1,
      // animation state
      anim: null, S: { transit: null, toolDir: null }, T: { kind: 'hop', u: 0, fromSeat: false, toSeat: false, edge: null, rungPh: null }, tdir: new THREE.Vector3(0, 0, 1), hasDir: false,
      wade: 0, yawRate: 0, vy: 0, lastY: 0, lastF: 0,
      rodDir: new THREE.Vector3(0, 0, 1), rodOn: -1, fr: null, body: {}, blendT: 0, lastM: 0, throwT: 0, lastSn: -1, reel: 0,
      sp: { state: 0, pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), d: 0, range: 8, v0: 15, t: 0, stuck: false },
      rYaw: 0, rPitch: 0.95, rBend: 0, rLean: 0, rFilled: 0, bobDip: 0, lastA: -1, lastTransparent: false,
      seen: [], seenN: 0, firstView: true,
      flOn: false, flHas: false, flT: new Float64Array(5), fl: new Float64Array(5), floatMesh: null, floatLine: null, fhSp: null, fhScale: 1, fh: new Float64Array(6), fhT: new Float64Array(6), fhPh: 0, rdOn: false, rdYaw: 0, rdPitch: 0, sfSig: '', sfItems: [],
    };
    e.tag = document.createElement('div'); e.tag.className = 'rp-tag';
    e.tagDot = document.createElement('i'); e.tagText = document.createElement('span');
    e.tag.append(e.tagDot, e.tagText); tagLayer.appendChild(e.tag);
    return e;
  }

  function buildRig(e) {
    disposeRig(e);
    const rig = buildCharacter(rigOptsFor(e.pal || 'islander')); e.cold = WEAR.cold;
    const mat = makeToonMaterial({ vertexColors: true, key: 'character' });
    mat.transparent = false; mat.opacity = 1; mat.userData.body = newBodyWet();
    rig.root.traverse((o) => { if (o.isMesh) o.material = mat; });
    rig.root.visible = false;
    scene.add(rig.root);
    e.rig = rig; e.mat = mat; e.lastA = -1; e.lastTransparent = false; e.anim = createAnimator(rig); e.bed = createBedSettle(rig, world);
    if (!e.lineMat) e.lineMat = new THREE.MeshBasicMaterial({ color: 0xfff3cf, side: THREE.DoubleSide, transparent: true, depthWrite: false });
    const pk = PALETTES[e.pal] ?? PALETTES.islander;
    e.tagDot.style.background = shirtOf(e.pal) ?? pk.shirt;
  }
  function ensureTools(e) {
    if (!e.spearMesh) { e.spearMesh = new THREE.Mesh(spearGeo, e.mat); e.spearMesh.castShadow = true; e.spearMesh.visible = false; e.spearMesh.frustumCulled = false; scene.add(e.spearMesh); }
    if (!e.rodMesh) {
      const g = buildRodGeo(); fillRod(g, 0); e.fr = friendRod(g);
      e.rodMesh = new THREE.Mesh(g, e.mat); e.rodMesh.castShadow = true; e.rodMesh.visible = false; e.rodMesh.frustumCulled = false; scene.add(e.rodMesh);
      e.bobMesh = new THREE.Mesh(bobberGeo, e.mat); e.bobMesh.castShadow = true; e.bobMesh.visible = false; e.bobMesh.frustumCulled = false; scene.add(e.bobMesh);
      const lg = new THREE.BufferGeometry();
      e.linePos = new Float32Array(LINE_N * 2 * 3);
      lg.setAttribute('position', new THREE.BufferAttribute(e.linePos, 3).setUsage(THREE.DynamicDrawUsage));
      const idx = []; for (let i = 0; i < LINE_N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      lg.setIndex(idx); lg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
      e.lineMesh = new THREE.Mesh(lg, e.lineMat); e.lineMesh.visible = false; e.lineMesh.frustumCulled = false; e.lineMesh.renderOrder = 3; scene.add(e.lineMesh);
    }
  }
  function disposeRig(e) {
    if (e.rig) { undress(e.rig);
      scene.remove(e.rig.root);
      e.rig.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      e.rig = null;
    }
    if (e.mat) { e.mat.dispose(); e.mat = null; }
    if (e.sling && e.sling.isMesh) e.sling.geometry.dispose();   // the sling's rubber loop (its material is shared)
    e.lamp = e.lampGlow = e.lampLens = null; e.sling = false;
    if (e.camMesh) { scene.remove(e.camMesh); e.camMesh = null; }   // (its geometry and material are shared)
    for (const k of ['spearMesh', 'rodMesh', 'bobMesh', 'lineMesh', 'gunMesh', 'floatMesh', 'floatLine']) {   // (the float's geometry and materials are shared)
      const m = e[k]; if (!m) continue;
      scene.remove(m);
      if (k === 'rodMesh' || k === 'lineMesh') m.geometry.dispose();
      e[k] = null;
    }
    if (e.lineMat) { e.lineMat.dispose(); e.lineMat = null; }
  }
  function disposeEntry(e) {
    disposeRig(e);
    if (e.tag.parentNode) e.tag.parentNode.removeChild(e.tag);
    byId.delete(e.id);
    const i = entries.indexOf(e);
    if (i >= 0) { entries[i] = entries[entries.length - 1]; entries.pop(); }
  }

  // ---------------------------------------------------------------- ingest
  function writeSample(e, t, pl) {
    const B = e.buf, o = e.head * STR;
    const a = pl.a && typeof pl.a === 'object' ? pl.a : null;
    B[o + T] = t;
    B[o + X] = num(pl.x, -REACH, REACH); B[o + Y] = num(pl.y, -300, 100); B[o + Z] = num(pl.z, -REACH, REACH);
    B[o + F] = num(pl.f, -1e4, 1e4); B[o + VX] = num(pl.vx, -40, 40); B[o + VZ] = num(pl.vz, -40, 40);
    B[o + M] = MODES[pl.m] ?? 0; B[o + TOOL] = TOOLS[pl.tool] ?? 1;
    B[o + SEAT] = typeof pl.seat === 'string' && pl.seat ? 1 : 0;
    if (a) {
      B[o + C] = num(a.c, 0, 1); B[o + RT] = num(a.rt, 0, 1.3);
      B[o + BX] = num(a.bx, -REACH, REACH); B[o + BY] = num(a.by, -300, 100); B[o + BZ] = num(a.bz, -REACH, REACH);
      B[o + SN] = Math.floor(num(a.sn, 0, 1e9)); B[o + SX] = num(a.sx, -1, 1); B[o + SY] = num(a.sy, -1, 1); B[o + SZ] = num(a.sz, -1, 1, 1);
      B[o + SV] = num(a.sv, 0, 80); B[o + SR] = num(a.sr, 0, 60);
      B[o + RS] = Math.floor(num(a.rs, 0, 8)); B[o + RF] = Math.floor(num(a.rf, 0, 2));
      B[o + GEAR] = Math.floor(num(a.g, 0, 3)); B[o + HL] = Math.floor(num(a.hl, 0, 2));
      B[o + TK] = Math.floor(num(a.tk, 0, 31)); B[o + TU] = num(a.tu, 0, 1); B[o + AIR] = a.ar ? 1 : 0; B[o + KN] = num(a.kn, 0, 1);
      B[o + RPH] = typeof a.rp === 'number' && a.rp === a.rp ? 1 : 0; B[o + RP] = num(a.rp, -4, 80);
    } else {
      B[o + RP] = 0; B[o + RPH] = 0;
      B[o + C] = 0; B[o + RT] = 0; B[o + BX] = 0; B[o + BY] = 0; B[o + BZ] = 0; B[o + SN] = 0; B[o + SX] = 0; B[o + SY] = 0; B[o + SZ] = 1;
      B[o + SV] = 0; B[o + SR] = 0; B[o + RS] = 0; B[o + RF] = 0; B[o + GEAR] = 0; B[o + HL] = 0; B[o + TK] = 0; B[o + TU] = 0; B[o + AIR] = 0; B[o + KN] = 0;
    }
    e.chill = a ? num(a.ch, 0, 1) : 0; e.lie = a && Array.isArray(a.li) ? num(a.li[0], -1, 3) : null; e.lieProp = e.lie != null ? num(a.li[1], 0, 1) : 0;   // (slow: the latest will do)
    B[o + HAS] = 1;
    e.head = (e.head + 1) % CAP; if (e.n < CAP) e.n++;
  }

  function toast(name, text) {
    let slot = null;
    for (let i = 0; i < toasts.length; i++) if (!toasts[i].on) { slot = toasts[i]; break; }
    if (!slot) { slot = toasts[0]; for (let i = 1; i < toasts.length; i++) if (toasts[i].age > slot.age) slot = toasts[i]; }
    slot.el.textContent = '';
    const b = document.createElement('b'); b.textContent = name;
    slot.el.append(b, ' ' + text);
    slot.el.style.display = 'block'; slot.on = true; slot.age = 0;
    void slot.el.offsetWidth; slot.el.classList.add('show');
  }
  function catchText(kgRaw, fish) {
    const kg = kgRaw < 10 ? String(Math.round(kgRaw * 10) / 10) : String(Math.round(kgRaw));
    const art = /^[aeiou]/i.test(fish) ? 'an' : 'a';
    return `caught ${art} ${kg} kg ${fish}`;
  }
  function handleEvents(e, ev) {
    if (!Array.isArray(ev)) return;
    for (let i = 0; i < ev.length && i < 6; i++) {
      const x = ev[i]; if (!x || typeof x !== 'object' || x.k !== 'catch') continue;
      const id = typeof x.id === 'number' && x.id === x.id ? String(x.id) : cleanText(x.id, 24); if (!id) continue;
      let known = false;
      for (let j = 0; j < e.seen.length; j++) if (e.seen[j] === id) { known = true; break; }
      if (known) continue;
      e.seen.push(id); if (e.seen.length > 24) e.seen.shift();
      if (e.firstView) continue;   // events handed to a late joiner are history, not news
      const fish = cleanText(x.name, FISH_NAME_MAX); if (!fish) continue;
      toast(e.name || 'Someone', catchText(num(x.kg, 0, 9999), fish));
    }
  }

  function ingest(e, pe) {
    const p = pe.p; if (!p || typeof p !== 'object') return;
    const name = cleanText(pe.name ?? p.name, NAME_MAX) || 'Player';
    if (name !== e.name) { e.name = name; e.tagText.textContent = name; }
    const pal = isLookCode(p.lk) ? p.lk : typeof (pe.pal ?? p.pal) === 'string' ? (pe.pal ?? p.pal).slice(0, 16) : 'islander';   // a look code, else the lobby palette
    if (pal !== e.pal) { e.pal = pal; if (e.rig) buildRig(e); }
    else if (e.rig && e.cold !== WEAR.cold) { e.cold = WEAR.cold; dress(e.rig, rigOptsFor(e.pal || 'islander')); }   // (warm things on in the cold north, and off again)
    handleEvents(e, p.ev);
    e.away = !!pe.away;   // in another region (net.js): only the world chart shows them (PHASE11.md section 6)
    const pl = p.pl;
    if (!pl || typeof pl !== 'object') { e.firstView = false; return; }
    // the sender's clock stamp: net.js keeps it on the peer record (`pe.sent`); the copy inside the sanitised presence is clamped
    // to the +-1e6 range of every number in it, which froze the avatar after its first sample
    let sent = typeof pe.sent === 'number' && pe.sent > 1e6 ? pe.sent : typeof p.sent === 'number' && p.sent === p.sent ? p.sent : clock * 1000;
    if (sent === e.lastSent) { e.firstView = false; return; }
    const t = sent / 1000;
    if (e.n > 0) {
      if (sent < e.lastSent - 3000) { e.n = 0; e.head = 0; e.haveRt = false; e.hasOff = false; e.hasDisp = false; e.lastT = 0; }   // sender restarted its clock
      else if (sent < e.lastSent) { e.firstView = false; return; }                                                                  // arrived out of order
    }
    // clock offset: the fastest arrivals define it (their latency is the floor); jitter shows up as excess above it
    const arr = clock - t;
    if (!e.hasOff) { e.hasOff = true; e.off = arr; }
    else if (arr < e.off) e.off = arr; else e.off += (arr - e.off) * 0.01;
    e.dev += (Math.min(0.3, arr - e.off) - e.dev) * 0.05;
    if (e.n > 0) { const gap = t - e.lastT; if (gap > 0 && gap < 0.5) e.ivl += (gap - e.ivl) * 0.1; }
    e.lastT = t; e.lastSent = sent;
    writeSample(e, t, pl);
    readGear(e, pl.a && typeof pl.a === 'object' ? pl.a : null);
    e.firstView = false;
  }
  // The float and the stringer: only the newest presence counts (neither moves fast enough to need the sample buffer).
  function readGear(e, a) {
    const fl = a && Array.isArray(a.fl) && a.fl.length >= 5 ? a.fl : null;
    if (fl) {
      e.flT[0] = num(fl[0], -REACH, REACH); e.flT[1] = num(fl[1], -REACH, REACH);
      e.flT[2] = num(fl[2], -REACH, REACH); e.flT[3] = num(fl[3], -300, 100); e.flT[4] = num(fl[4], -REACH, REACH);
      if (!e.flOn) { e.fl.set(e.flT); e.flHas = false; }
      e.flOn = true;
    } else e.flOn = false;
    const fh = a && Array.isArray(a.fh) && a.fh.length >= 8 && typeof a.fh[0] === 'string' ? a.fh : null, fsp = fh ? speciesById(fh[0].slice(0, 32)) : null;
    if (fsp && fsp.length > 0) {
      const Q = e.fhT; for (let i = 0; i < 3; i++) Q[i] = num(fh[2 + i], i === 1 ? -300 : -REACH, i === 1 ? 100 : REACH);
      for (let i = 3; i < 6; i++) Q[i] = num(fh[2 + i], -1e3, 1e3);
      e.fhScale = clamp(num(fh[1], 1, 900, 30) / 100 / fsp.length, 0.02, 4); if (e.fhSp !== fsp || Math.hypot(Q[0] - e.fh[0], Q[2] - e.fh[2]) > 12) e.fh.set(Q); e.fhSp = fsp;
    } else e.fhSp = null;
    const rd = a && Array.isArray(a.rd) ? a.rd : null; e.rdOn = !!rd; if (rd) { e.rdYaw = num(rd[0], -1e3, 1e3); e.rdPitch = num(rd[1], -1, 3); }
    const sf = a && Array.isArray(a.sf) ? a.sf : null;
    let sig = '';
    if (sf) for (let i = 0; i + 1 < sf.length && i < 2 * STRINGER_MAX; i += 2) sig += (typeof sf[i] === 'string' ? sf[i].slice(0, 32) : '') + ':' + num(sf[i + 1], 0, 50) + ',';
    if (sig === e.sfSig) return;
    e.sfSig = sig; e.sfItems.length = 0;
    if (sf) for (let i = 0; i + 1 < sf.length && i < 2 * STRINGER_MAX; i += 2) {
      const sp = typeof sf[i] === 'string' ? speciesById(sf[i].slice(0, 32)) : null, cm = num(sf[i + 1], 1, 50, 0);
      if (sp && cm > 0 && sp.length > 0) e.sfItems.push({ sp, scale: cm / 100 / sp.length });
    }
  }

  // ---------------------------------------------------------------- sampling the buffer at render time
  // Fills e.cur with the state at sender time rt: interpolated between the two samples around it, extrapolated
  // (up to MAX_EXTRAP) past the newest one, held before the oldest.
  function sampleAt(e, rt) {
    const B = e.buf, out = e.cur;
    const newest = ((e.head - 1 + CAP) % CAP) * STR;
    let ai = -1, bi = -1;
    e.extrap = false; e.gap = 0;
    if (B[newest + T] <= rt) { ai = newest; }
    else {
      let idx = (e.head - 1 + CAP) % CAP, k = 1;
      bi = newest;
      for (; k < e.n; k++) {
        idx = (idx - 1 + CAP) % CAP;
        if (B[idx * STR + T] <= rt) { ai = idx * STR; break; }
        bi = idx * STR;
      }
      if (ai < 0) { ai = bi; bi = -1; }          // older than everything we have: hold the oldest
    }
    for (let k = M; k <= HAS; k++) out[k] = B[ai + k];
    out[RPH] = B[ai + RPH]; out[RP] = B[ai + RP];
    if (bi < 0) {
      for (let k = X; k <= KN; k++) out[k] = B[ai + k];
      out[T] = B[ai + T];
      if (ai === newest && rt > B[ai + T]) {   // past the newest sample: dead-reckon on its velocity
        const dtx = MAX_EXTRAP * (1 - Math.exp(-(rt - B[ai + T]) / MAX_EXTRAP));   // (less and less: with nothing coming he slows, he does not stop dead)
        e.extrap = rt - B[ai + T] > 0.0005; e.gap = rt - B[ai + T];
        out[X] += B[ai + VX] * dtx; out[Z] += B[ai + VZ] * dtx;
      }
    } else {
      const t0 = B[ai + T], t1 = B[bi + T], u = t1 > t0 ? clamp((rt - t0) / (t1 - t0), 0, 1) : 1;
      out[T] = rt;
      for (let k = X; k <= KN; k++) out[k] = B[ai + k] + (B[bi + k] - B[ai + k]) * u;
      out[F] = B[ai + F] + wrap(B[bi + F] - B[ai + F]) * u;
      if (B[ai + RPH] && B[bi + RPH]) out[RP] = B[ai + RP] + (B[bi + RP] - B[ai + RP]) * u; else if (B[bi + RPH]) { out[RP] = B[bi + RP]; out[RPH] = 1; }
      const jx = B[bi + X] - B[ai + X], jz = B[bi + Z] - B[ai + Z];
      if (jx * jx + jz * jz > SNAP_DIST * SNAP_DIST) {            // a teleport: do not slide across the map
        for (let k = X; k <= KN; k++) out[k] = B[ai + k]; out[F] = B[ai + F];
        if (rt >= t1 - 0.02) for (let k = X; k <= KN; k++) out[k] = B[bi + k];
      }
      // a bobber in flight or being reeled in is sent while rs is 2..8; before the first such sample use the later one
      if (B[ai + RS] === 0 && B[bi + RS] > 0) { out[BX] = B[bi + BX]; out[BY] = B[bi + BY]; out[BZ] = B[bi + BZ]; }
    }
  }

  // A friend's footsteps, on the same beat and surfaces as your own (player.js), fainter with distance and silent beyond HEARD m.
  const HEARD = 22;
  function footstep(e, m, hs) {
    const ph = e.anim?.st?.ph; if (!Number.isFinite(ph)) return;
    const half = Math.floor(ph / Math.PI), was = e.stepHalf; e.stepHalf = half;
    if (was === undefined || half === was || m !== 0 || hs <= 0.5 || e.S.transit || !e.S.grounded || !camera || !world) return;
    const near = 1 - Math.hypot(e.dx - camera.position.x, e.dy - camera.position.y, e.dz - camera.position.z) / HEARD;
    if (near <= 0) return;
    const gy = world.groundAt(e.dx, e.dz);
    sfx.step(e.wade > 0.12 ? 'water' : e.dy - gy > 0.25 ? 'wood' : gy < 1.6 ? 'sand' : 'ground', clamp(0.35 + hs / 8, 0.3, 1), { who: e.id, near });
  }

  // ---------------------------------------------------------------- animation: the same animator as player.js, fed from replicated state
  function animate(e, dt, t, m, tool, hs, c, rs, rf, rt) {
    const S = e.S, cur = e.cur, tk = cur[TK] | 0, kind = KINDS[tk & 7] ?? null;
    S.mode = m === 2 ? 'dive' : m === 1 ? 'swim' : 'walk'; S.speed = hs; S.vy = e.vy; S.yawRate = e.yawRate; S.wade = e.wade;
    S.grounded = !(cur[AIR] > 0); S.tool = tool === 2 ? 'rod' : tool >= 3 ? 'camera' : 'spear'; S.holding = e.sp.state === 0;
    S.charge = tool === 1 ? c : 0; S.throwT = e.throwT / 0.3;
    S.rod = tool === 2 ? rs : 0; S.rodPower = c; S.rodT = rt; S.rodRun = rf; S.reel = rs === 6 || rs === 8 ? 9 : 0;
    S.toolDir = tool === 1 && e.hasDir && !kind && e.sp.state === 0 ? e.tdir : tool === 2 && rs >= 3 && e.rodOn === rs ? e.rodDir : null;      // last frame's spear direction (see updateTools)
    S.knocked = cur[KN]; S.chill = e.chill || 0; S.lie = m === 0 && !kind && hs < 0.35 ? e.lie ?? null : null; S.lieProp = e.lieProp || 0;
    if (m === 1 && ocean) {   // a swimmer lies on the wave face: the slopes along and across the body, read off the local sea (nothing is sent for this)
      const x = cur[X], z = cur[Z], tt = SHARED.time.value, fx = Math.sin(cur[F]), fz = Math.cos(cur[F]);
      const sx = (ocean.heightAt(x + 0.7, z, tt) - ocean.heightAt(x - 0.7, z, tt)) / 1.4, sz = (ocean.heightAt(x, z + 0.7, tt) - ocean.heightAt(x, z - 0.7, tt)) / 1.4;
      S.slopeF = sx * fx + sz * fz; S.slopeS = sx * fz - sz * fx;
    } else { S.slopeF = 0; S.slopeS = 0; }
    if (kind) { const T = e.T; T.kind = kind; T.u = cur[TU]; T.fromSeat = (tk & 8) !== 0; T.toSeat = (tk & 16) !== 0; T.rungPh = kind === 'ladder' && cur[RPH] ? cur[RP] : null; S.transit = T; }
    else S.transit = null;
    // lying on the bottom, worked out here from the synced position and the local seabed (nothing is sent for it)
    e.bed.update(dt, e.fAng, e.dx, e.dy, e.dz, m === 2, !kind && hs < 0.8 && Math.abs(e.vy) < 0.6);
    S.bed = e.bed.w; S.bedSlope = e.bed.slope;
    setHold(e, m, tool, kind, c, cur);
    e.anim.update(dt, t, S);
    {   // a catch held up: the left hand is at its jaw
      let k = 0; if (e.fhSp && !kind && sp0(e)) { const L = e.rig.L, n = e.fhSp.length * e.fhScale * 0.46; _e.set(-e.fh[4], e.fh[3], e.fh[5], 'YXZ'); _u.set(0, 0, n).applyEuler(_e); _u.x += e.fh[0]; _u.y += e.fh[1]; _u.z += e.fh[2]; L.sh.updateWorldMatrix(true, false); L.sh.getWorldPosition(_v); if (_v.distanceTo(_u) < 0.85) { k = 1; e.armAt ??= new THREE.Vector3(); e.armAt.copy(e.rig.chest.worldToLocal(_u)); } }
      e.armK = clamp((e.armK || 0) + (k ? dt / 0.22 : -dt / 0.3), 0, 1);
      if (e.armK > 0 && e.armAt) { const L = e.rig.L, a = _q.copy(L.sh.quaternion), e0 = L.el.rotation.x, w = e.armK * e.armK * (3 - 2 * e.armK); armTo(e.rig, L, e.armAt); _q4.copy(L.sh.quaternion); L.sh.quaternion.copy(a).slerp(_q4, w); L.el.rotation.x = lerp(e0, L.el.rotation.x, w); e.rig.setGrip('L', Math.max(0.15, w)); }
    }
  }
  const sp0 = (e) => e.sp.state === 0, _q4 = new THREE.Quaternion();
  /** What spearhold.js needs to know of a friend, worked out from what is synced already. */
  function setHold(e, m, tool, kind, c, cur) {
    const S = e.S, sp = e.sp, H = S.hold ??= { on: false, gear: 0, aim: false, dir: new THREE.Vector3(0, 0, 1), snap: false, recoil: 0, load: -1, work: null, out: null, haul: false, tight: 0, deck: false, away: false, slide: 0, back: 0, floor: null, sea: null, o: new THREE.Vector3() };
    H.on = tool === 1 && m <= 2; if (!H.on) return;
    H.gear = cur[GEAR] | 0; H.aim = c > 0.02 || e.throwT > 0; if (H.aim) H.dir.copy(e.throwT > 0 && sp.state !== 0 ? sp.dir : e.tdir); H.snap = e.throwT > 0; H.away = !!kind && kind !== 'hop';
    H.out = sp.state !== 0 && !H.aim ? H.o.copy(sp.pos).addScaledVector(sp.dir, -0.6) : null; H.haul = !!H.out && sp.state === 3; H.slide = H.gear >= 2 && sp.state !== 0 ? 0.45 : 0;
    H.deck = m === 0 && e.dy - world.groundAt(e.dx, e.dz) > 0.35; H.sea = m === 1 ? SEA.y : null;
    if (m === 0 && !H.deck) {   // (upright where something is in front of it, as on your own)
      if (!(e.closeN-- > 0)) { const x = e.dx, z = e.dz; e.closeN = 8; e.closeOn = shaftBlocked(x, e.dy, z, Math.sin(e.fAng), Math.cos(e.fAng), 1.9, world.boxesNear && world.boxesNear(x, z, 2), world.obstaclesNear && world.obstaclesNear(x, z, 2), api.solidAt); }
      H.room = true; H.tight = clamp(H.tight + (e.closeOn ? 0.08 : -0.05), 0, 1);
    } else H.tight = 0;
    H.floor = e.holdFloor ??= (x, z) => (e.S.hold.deck ? Math.max(e.dy, world.groundAt(x, z)) : world.groundAt(x, z));
  }

  function lineRibbon(e, ax, ay, az, bx, by, bz, tension, wMul) {
    const pos = e.linePos, cam = camera.position;
    const dist = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
    const sag = clamp((1 - tension) * (1 - tension) * dist * 0.1, 0, 2.2);
    const camD = Math.sqrt((cam.x - ax) ** 2 + (cam.y - ay) ** 2 + (cam.z - az) ** 2), w = Math.max(0.035, camD * 0.0021) * (0.5 + 0.25 * tension) * wMul;
    const seaEnd = wMul === 1 ? ocean.heightAt(bx, bz, SHARED.time.value) + 0.06 : -1e9;
    for (let i = 0; i < LINE_N; i++) {
      const u = i / (LINE_N - 1);
      const x = lerp(ax, bx, u), z = lerp(az, bz, u);
      let y = lerp(ay, by, u) - sag * 4 * u * (1 - u);
      if (u > 0.04 && y < seaEnd) y = seaEnd;
      pos[i * 6] = x; pos[i * 6 + 1] = y; pos[i * 6 + 2] = z;
    }
    for (let i = 0; i < LINE_N; i++) { pos[i * 6 + 3] = pos[i * 6]; pos[i * 6 + 4] = pos[i * 6 + 1]; pos[i * 6 + 5] = pos[i * 6 + 2]; }
    for (let i = 0; i < LINE_N; i++) {
      const a = Math.max(0, i - 1) * 6, b = Math.min(LINE_N - 1, i + 1) * 6;
      _v.set(pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]);
      _w.set(pos[i * 6] - cam.x, pos[i * 6 + 1] - cam.y, pos[i * 6 + 2] - cam.z);
      _u.crossVectors(_v, _w); const l = _u.length(); if (l > 1e-9) _u.multiplyScalar(w / l); else _u.set(w, 0, 0);
      pos[i * 6] += _u.x; pos[i * 6 + 1] += _u.y; pos[i * 6 + 2] += _u.z;
      pos[i * 6 + 3] -= _u.x; pos[i * 6 + 4] -= _u.y; pos[i * 6 + 5] -= _u.z;
    }
    e.lineMesh.geometry.attributes.position.needsUpdate = true; e.lineMesh.visible = true;
    if (tension < 0.6) _col.copy(CALM); else if (tension < 0.85) _col.copy(CALM).lerp(TIGHT, (tension - 0.6) / 0.25);
    else _col.copy(TIGHT).lerp(DANGER, clamp((tension - 0.85) / 0.12, 0, 1));
    e.lineMat.color.copy(_col);
  }

  function friendGun(e, gi, dir, k) {
    if (!e.gunMesh || e.gunMesh.userData.gear !== gi) { if (e.gunMesh) scene.remove(e.gunMesh); e.gunMesh = gunCopy(gi); }
    if (!e.gunMesh) return false;
    e.gunMesh.position.copy(_hand); e.gunMesh.quaternion.setFromUnitVectors(ZAX, dir); if (k > 0) e.gunMesh.quaternion.slerp(e.anim.hold.quat, k); e.gunMesh.visible = true; return true;
  }

  function updateTools(e, dt, t, m, tool, rs, rf, rt, c, cur) {
    const rig = e.rig, sp = e.sp, vis = e.alpha > 0.002;
    if (e.spearMesh) { e.spearMesh.visible = false; e.spearMesh.scale.z = 1; }
    if (e.gunMesh) e.gunMesh.visible = false;
    e.rodOn = -1; if (e.rodMesh) { e.rodMesh.visible = false; e.bobMesh.visible = false; e.lineMesh.visible = false; }
    if (e.camMesh) e.camMesh.visible = false;
    if (!vis) return;
    rig.hand.getWorldPosition(_hand);
    if (tool >= 3) {   // a friend's camera (photocam.js): in the hand, or held up at the eye
      if (!e.camMesh) { e.camMesh = buildCameraModel(); e.camMesh.scale.setScalar(1.25); scene.add(e.camMesh); }
      const f = cur[F], fx = Math.sin(f), fz = Math.cos(f);
      if (tool === 4 && rig.head) { rig.head.getWorldPosition(_v); e.camMesh.position.set(_v.x + fx * 0.16, _v.y + 0.04, _v.z + fz * 0.16); }
      else e.camMesh.position.set(_hand.x + fx * 0.06, _hand.y + 0.02, _hand.z + fz * 0.06);
      e.camMesh.quaternion.setFromAxisAngle(YAX, f); e.camMesh.visible = true;
    }
    const water = m === 1 || m === 2, HO = e.anim.hold, hk = tool === 1 && m <= 2 ? HO.w * HO.w * (3 - 2 * HO.w) : 0;   // (hk: how far the spear is where spearhold.js carries it)
    if (hk > 0) { e.rig.chest.updateWorldMatrix(true, false); _hand.lerp(e.rig.chest.localToWorld(_grip.copy(HO.gripC)), hk); }

    // ---- spear: carried, thrown, stuck, hauled back
    if (tool === 1 && m <= 2 || sp.state !== 0) {
      ensureTools(e);
      if (sp.state === 0) {
        const dx = Math.sin(cur[F]), dz = Math.cos(cur[F]);
        let dy = 0;
        if (e.throwT > 0) dy = water ? 0 : -0.05; else if (c > 0.02) dy = water ? (m === 2 ? -Math.sin(e.anim.cur.pitch - Math.PI / 2) : 0) : -0.12; else dy = water ? (m === 2 ? -Math.sin(e.anim.cur.pitch - Math.PI / 2) : 0) : 0.9;
        _v.set(dx, dy, dz).normalize(); e.tdir.copy(_v); e.hasDir = true;
        e.spearMesh.position.copy(_hand);
        if (hk > 0) _v.lerp(HO.dir, hk).normalize();
        if (c > 0.02 && !(cur[GEAR] >= 2)) e.spearMesh.position.addScaledVector(_v, -0.4 * c + (c >= 1 ? Math.sin(t * 40) * 0.012 : 0));
        if (c > 0.02 && hk === 0) { e.spearMesh.position.x -= Math.cos(cur[F]) * HOLD_SIDE * c; e.spearMesh.position.z += Math.sin(cur[F]) * HOLD_SIDE * c; e.spearMesh.position.y -= HOLD_DOWN * c; }   // (held out to the right of the head, not through it)
        e.spearMesh.quaternion.setFromUnitVectors(ZAX, _v);
        e.spearMesh.visible = true;
        const gi = cur[GEAR] | 0;
        if (gi >= 2 && friendGun(e, gi, _v, hk)) {   // a gun: the gun in the hand, the shaft lying in it (the pole spear's shaft is the same length as a gun's flight)
          e.spearMesh.scale.z = 0.72; _w.set(0, gi === 3 ? 0.076 : 0.115, 0.35).applyQuaternion(e.gunMesh.quaternion); e.spearMesh.position.copy(_hand).add(_w); e.spearMesh.quaternion.copy(e.gunMesh.quaternion);   // a gun's shaft is shorter: tail 0.12 behind the grip, in the track
        }
        if (gi === 1 && !e.sling) { const loop = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 5, 10), lampDark); loop.position.z = -0.65; loop.material = loopMat; e.spearMesh.add(loop); e.sling = loop; }
        else if (gi !== 1 && e.sling) { if (e.sling.isMesh) { e.spearMesh.remove(e.sling); e.sling.geometry.dispose(); } e.sling = null; }   // back to the pole spear or a gun: the rubber loop comes off (its material is shared)
      } else {
        if (hk > 0 && cur[GEAR] >= 2) friendGun(e, cur[GEAR] | 0, HO.dir, hk);   // (the gun stays in the hand while its shaft is out)
        if (sp.state === 1) {
          const u = clamp(sp.d / sp.range, 0, 1), v = Math.max(2.5, sp.v0 * (1 - 0.8 * u * u));
          const stepLen = Math.min(v * dt, sp.range - sp.d);
          sp.t += dt; sp.pos.addScaledVector(sp.dir, stepLen); sp.d += stepLen;
          const tx = sp.pos.x + sp.dir.x * TIP, ty = sp.pos.y + sp.dir.y * TIP, tz = sp.pos.z + sp.dir.z * TIP;
          const stuck = ty < world.groundAt(tx, tz) + 0.03;
          if (stuck || sp.d >= sp.range - 1e-4 || sp.t > 3) { sp.state = 2; sp.t = 0; sp.stuck = stuck; }
        } else if (sp.state === 2) {
          sp.t += dt; if (sp.t > (sp.stuck ? 0.4 : 0.22)) { sp.state = 3; sp.t = 0; }
        } else {
          sp.t += dt;
          _v.copy(_hand).sub(sp.pos); const d = _v.length(), step = Math.min(d, (5 + sp.t * 26) * dt);
          if (d > 1e-4) sp.pos.addScaledVector(_v, step / d);
          if (d > 0.6) { _u.copy(_v).divideScalar(-d); sp.dir.lerp(_u, Math.min(1, dt * 6)).normalize(); }
          if (d < 0.35 || sp.t > 3) { sp.state = 0; sp.t = 0; }
        }
        if (sp.state !== 0) {
          e.spearMesh.position.copy(sp.pos);
          if (sp.state === 2 && sp.stuck) { _v.copy(sp.dir); _v.x += Math.sin(t * 38) * 0.05 * Math.exp(-sp.t * 9); _v.normalize(); e.spearMesh.quaternion.setFromUnitVectors(ZAX, _v); }
          else e.spearMesh.quaternion.setFromUnitVectors(ZAX, sp.dir);
          e.spearMesh.visible = true;
          _w.copy(sp.pos).addScaledVector(sp.dir, -0.7);
          lineRibbon(e, _hand.x, _hand.y, _hand.z, _w.x, _w.y, _w.z, 0.9, 0.5);
          e.lineMat.color.set(0xf4fbff);
        }
      }
    }

    // ---- rod: bent by the fish, line to the bobber
    if (tool === 2 && m === 0) {
      ensureTools(e);
      const sea = ocean.heightAt(cur[BX], cur[BZ], SHARED.time.value);
      const hasBob = rs >= 2 && rs <= 8 && rs !== 7;
      let yawT = cur[F], pitchT = 0.95, bendT = 0.06 + 0.03 * Math.sin(t * 1.7), k = 6;
      if (rs === 1) { pitchT = lerp(0.95, 1.95, c); bendT = -0.1 * c; k = 10; }
      else if (rs === 2) { pitchT = 0.3; bendT = -0.5; k = 24; }
      else if (rs === 3) { pitchT = 0.62; bendT = 0.1; k = 8; }
      else if (rs === 4) { pitchT = 0.62 + 0.05 * Math.sin(t * 1.3); bendT = 0.12; k = 4; }
      else if (rs === 5) { pitchT = 0.6; bendT = 0.5 + 0.2 * Math.sin(t * 40); k = 14; }
      else if (rs === 6) { pitchT = 0.45 + 0.35 * (1 - clamp(rt, 0, 1)); bendT = 0.25 + rt * 1.1; k = 7; }
      else if (rs === 7) { pitchT = 1.3; bendT = 0.5; }
      else if (rs === 8) { pitchT = 0.9; bendT = 0.1; }
      if (hasBob && (cur[BX] !== 0 || cur[BZ] !== 0)) {
        const dx = cur[BX] - _hand.x, dz = cur[BZ] - _hand.z;
        if (dx * dx + dz * dz > 0.5) yawT = Math.atan2(dx, dz);
      } else if (rs === 7) yawT = e.rYaw;
      if (rs === 6 && e.rdOn) { yawT = e.rdYaw; pitchT = e.rdPitch; k = 12; }   // where they really hold it
      e.rPitch += (pitchT - e.rPitch) * Math.min(1, dt * k);
      e.rYaw += wrap(yawT - e.rYaw) * Math.min(1, dt * (rs === 2 ? 20 : 9));
      e.rBend += (bendT - e.rBend) * Math.min(1, dt * 12);
      if (Math.abs(e.rBend - e.rFilled) > 0.003) { fillRod(e.rodMesh.geometry, e.rBend); e.rFilled = e.rBend; }
      _q.setFromAxisAngle(AY, e.rYaw); _q2.setFromAxisAngle(AX, -e.rPitch); _q.multiply(_q2);
      _w.copy(_hand);
      e.rLean = (e.rLean || 0) + ((rs === 1 ? holdLean(c) : 0) - (e.rLean || 0)) * Math.min(1, dt * k);   // winding up: the rod leans out to the right and its grip moves out a little, clear of the hat brim
      if (e.rLean > 1e-4) {
        _v.set(Math.sin(e.rYaw), 0, Math.cos(e.rYaw)); _q2.setFromAxisAngle(_v, HOLD_SPLAY * e.rLean); _q.premultiply(_q2);
        const side = HOLD_ROD_SIDE * e.rLean; _w.x -= Math.cos(e.rYaw) * side; _w.z += Math.sin(e.rYaw) * side;
      }
      e.rodMesh.position.copy(_w); e.rodMesh.quaternion.copy(_q); e.rodMesh.visible = true;
      _tip.set(0, bendAt(1, e.rBend * 0.62), ROD_L * (1 - 0.05 * Math.abs(e.rBend))).applyQuaternion(_q).add(_w);
      const rv = rs === 6 && rf !== 2 ? 7 + 3 * rt : rs === 8 ? 12 : 0; if (rv) { e.reel = (e.reel + rv * dt) % TAU; e.fr.turn(e.reel); }
      e.rodDir.set(0, 0, 1).applyQuaternion(_q); e.rodOn = rs;
      if (hasBob) {
        const wet = rs === 4 || rs === 5 || rs === 6;
        const under = rs === 5 || (rs === 6 && rf > 0);
        const dipT = rs === 5 ? 1 : rs === 6 ? (rf === 2 ? 1 : rf === 1 ? 0.7 : 0.25) : 0;
        e.bobDip += (dipT - e.bobDip) * Math.min(1, dt * 5);
        const camD = Math.sqrt((camera.position.x - cur[BX]) ** 2 + (camera.position.y - cur[BY]) ** 2 + (camera.position.z - cur[BZ]) ** 2);
        const sc = clamp(camD / 26, 1, 2.4);
        const dip = under ? 0.55 * sc * Math.min(1, e.bobDip) : 0.28 * sc * e.bobDip;
        const by = wet ? sea + 0.08 - dip + (rs === 4 ? Math.sin(t * 2.1) * 0.03 : 0) : cur[BY];
        e.bobMesh.scale.setScalar(sc);
        e.bobMesh.position.set(cur[BX], by, cur[BZ]);
        const rock = rs === 3 ? 0 : 0.12;
        e.bobMesh.rotation.set(rs === 3 || rs === 8 ? t * 8 : Math.sin(t * 1.7) * rock, 0, Math.cos(t * 1.3) * rock);
        e.bobMesh.visible = true;
        const tension = rs === 6 ? rt : rs === 3 ? 0.75 : rs === 5 ? 0.6 : rs === 8 ? 0.85 : 0.1;
        lineRibbon(e, _tip.x, _tip.y, _tip.z, cur[BX], by, cur[BZ], tension, 1);
      } else if (rs === 7) {
        e.bobDip = 0;
        lineRibbon(e, _tip.x, _tip.y, _tip.z, _tip.x, _tip.y - 0.5, _tip.z, 0.9, 1);
      }
    }
  }

  // ---------------------------------------------------------------- name tags
  function updateTag(e) {
    const rig = e.rig, cur = e.cur, want = e.alpha > 0.02 && e.hasDisp && !e.hidden;
    let show = false, sx = 0, sy = 0, sc = 1;
    if (want) {
      const m = cur[M];
      _proj.set(e.dx, e.dy + (m === 0 || m >= 3 ? 2.35 : m === 1 ? 1.5 : 1.7), e.dz);
      const dist = _proj.distanceTo(camera.position);
      _proj.project(camera);
      if (_proj.z < 1 && Math.abs(_proj.x) < 1.06 && Math.abs(_proj.y) < 1.06 && dist < 400) {
        show = true;
        sx = (_proj.x * 0.5 + 0.5) * window.innerWidth; sy = (-_proj.y * 0.5 + 0.5) * window.innerHeight;
        sc = clamp(34 / dist, 0.85, 1.15);
      }
    }
    if (show !== e.tagShown) { e.tagShown = show; e.tag.style.display = show ? 'flex' : 'none'; }
    if (!show) return;
    sx = Math.round(sx * 2) / 2; sy = Math.round(sy * 2) / 2;
    if (sx !== e.tagX || sy !== e.tagY) { e.tagX = sx; e.tagY = sy; e.tag.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%) scale(${sc.toFixed(2)})`; }
    const o = Math.round(e.alpha * 20) / 20;
    if (o !== e.tagO) { e.tagO = o; e.tag.style.opacity = o; }
  }

  function setOpacity(e, a) {
    if (a === e.lastA) return;
    e.lastA = a;
    const tr = a < 0.999;
    e.mat.opacity = a; e.lineMat.opacity = a;
    if (tr !== e.lastTransparent) { e.lastTransparent = tr; e.mat.transparent = tr; e.mat.depthWrite = true; e.mat.needsUpdate = true; }
  }

  // ---------------------------------------------------------------- per frame
  function updateEntry(e, dt, t) {
    const cur = e.cur;
    if (e.n === 0) { if (e.rig) e.rig.root.visible = false; updateTag(e); return; }
    if (!e.rig) buildRig(e);
    // render clock: follows the sender's clock minus a delay that grows a little with jitter, corrected gently
    const wantDelay = clamp(Math.max(BASE_DELAY, 1.1 * e.ivl + 2.5 * e.dev + 0.03), BASE_DELAY, MAX_DELAY);
    e.delay += clamp(wantDelay - e.delay, -0.03 * dt, 0.03 * dt);
    const target = clock - e.off - e.delay;
    if (!e.haveRt) { e.rt = target; e.haveRt = true; }
    else {
      e.rt += dt;
      const err = target - e.rt;
      if (Math.abs(err) > 0.5) e.rt = target; else e.rt += clamp(err * damp(2, dt), -0.1 * dt, 0.1 * dt);
    }
    sampleAt(e, e.rt);
    const m = cur[M] | 0, tool = cur[TOOL] | 0;

    // position with an error term that bleeds off after an extrapolation ends (so a late packet does not pop)
    let jumped = false;
    if (!e.hasDisp) { e.px = cur[X]; e.py = cur[Y]; e.pz = cur[Z]; e.ex = e.ey = e.ez = e.ux = e.uy = e.uz = 0; e.fAng = cur[F]; e.lastF = cur[F]; e.lastY = cur[Y]; e.hasDisp = true; jumped = true; }
    else {
      const jx = cur[X] - e.px, jz = cur[Z] - e.pz;
      if (e.wasExtrap && dt > 0 && e.lastT !== e.drawnT) {   // news after running ahead: on from the place and at the way he was drawn
        e.ex = e.dx + e.wx * dt - cur[X]; e.ez = e.dz + e.wz * dt - cur[Z]; e.ey = e.dy - cur[Y]; e.ux = e.wx - cur[VX]; e.uz = e.wz - cur[VZ]; e.uy = 0;
      } else {   // the offset is eased out critically damped, so neither his place nor his way steps
        const w = 6, k = Math.exp(-w * dt), ax = e.ux + w * e.ex, ay = e.uy + w * e.ey, az = e.uz + w * e.ez;
        e.ex = (e.ex + ax * dt) * k; e.ux = (e.ux - w * ax * dt) * k; e.ey = (e.ey + ay * dt) * k; e.uy = (e.uy - w * ay * dt) * k; e.ez = (e.ez + az * dt) * k; e.uz = (e.uz - w * az * dt) * k;
      }
      if (jx * jx + jz * jz > SNAP_DIST * SNAP_DIST) { e.ex = e.ey = e.ez = e.ux = e.uy = e.uz = 0; e.snaps++; jumped = true; }
      else if (e.ex * e.ex + e.ez * e.ez > SNAP_DIST * SNAP_DIST) { e.ex = e.ey = e.ez = e.ux = e.uy = e.uz = 0; e.snaps++; }
      e.px = cur[X]; e.py = cur[Y]; e.pz = cur[Z];
    }
    e.wasExtrap = e.extrap;
    e.drawnT = e.lastT;
    if (Math.abs(e.ex) + Math.abs(e.ey) + Math.abs(e.ez) < 1e-4) e.ex = e.ey = e.ez = e.ux = e.uy = e.uz = 0;
    if (dt > 0) { const go = !jumped; e.wx = go ? (e.px + e.ex - e.dx) / dt : cur[VX]; e.wz = go ? (e.pz + e.ez - e.dz) / dt : cur[VZ]; }
    e.dx = e.px + e.ex; e.dy = e.py + e.ey; e.dz = e.pz + e.ez;
    e.fAng = cur[F];

    // derived motion
    const hs = Math.sqrt(cur[VX] * cur[VX] + cur[VZ] * cur[VZ]);
    if (dt > 0 && !jumped) {
      e.vy += (clamp((e.dy - e.lastY) / dt, -6, 6) - e.vy) * damp(8, dt);
      e.yawRate += (clamp(wrap(e.fAng - e.lastF) / dt, -8, 8) - e.yawRate) * damp(8, dt);
    }
    e.lastY = e.dy; e.lastF = e.fAng;
    e.speed = hs;
    const wadeT = m === 0 ? clamp(-cur[Y] / 1.0, 0, 1) : 0;
    e.wade += (wadeT - e.wade) * damp(6, dt);
    if (jumped && e.anim) e.anim.snap();

    // seat: crew.js draws this player, so hide ours; a friend in another region is not drawn at all
    e.hidden = cur[SEAT] > 0 || !!e.away;
    const want = e.leaving ? 0 : e.hidden ? 0 : 1;
    e.rate = e.leaving ? FADE_OUT : e.hidden ? FADE_SEAT : FADE_IN;
    e.alpha += clamp(want - e.alpha, -e.rate * dt, e.rate * dt);
    if (e.alpha < 0.002 && want === 0) e.alpha = 0;
    const rig = e.rig;
    if (e.alpha <= 0) { rig.root.visible = false; updateTools(e, dt, t, m, tool, 0, 0, 0, 0, cur); updateGear(e, dt, t, m); updateTag(e); return; }
    setOpacity(e, e.alpha);
    if (m <= 2) touch.body(e.touch || (e.touch = {}), m === 2 ? 'dive' : m === 1 ? 'swim' : 'walk', e.dx, e.dy, e.dz, e.fAng, e.speed, dt, e.wade);   // the water round a friend who swims, wades or jumps in

    // discrete and slow channels
    const sn = cur[SN], c = cur[C], rs = cur[RS] | 0, rf = cur[RF] | 0, rt = cur[RT];
    if (e.lastSn < 0) e.lastSn = sn;
    else if (sn !== e.lastSn) {
      e.lastSn = sn;
      if (sn > 0 && e.sp.state === 0 && tool === 1) {     // a throw: fly from the hand along the sent direction
        const sp = e.sp; rig.hand.getWorldPosition(sp.pos);
        sp.dir.set(cur[SX], cur[SY], cur[SZ]); if (sp.dir.lengthSq() < 0.01) sp.dir.set(Math.sin(e.fAng), 0, Math.cos(e.fAng)); sp.dir.normalize();
        sp.d = 0; sp.t = 0; sp.range = Math.max(0.5, cur[SR]); sp.v0 = Math.max(4, cur[SV]); sp.state = 1; sp.stuck = false;
        e.throwT = 0.3;
      }
    }
    if (e.throwT > 0) e.throwT = Math.max(0, e.throwT - dt);

    rig.root.visible = true;
    rig.root.position.set(e.dx, e.dy + e.bed.lift, e.dz);
    rig.root.rotation.y = e.fAng;
    { const hl = cur[HL] | 0; if (hl && !e.lamp) addLamp(e); if (e.lamp) { e.lamp.visible = hl > 0; e.lampGlow.visible = hl === 2; } }
    animate(e, dt, t, m === 2 ? 2 : m === 1 ? 1 : 0, tool, hs, c, rs, rf, rt);
    footstep(e, m, hs);
    rig.root.updateMatrixWorld(true);
    e.bed.settle(m === 2 || m === 1, dt);   // (seabed.js: out of the ground, and lying on it when still)
    updateTools(e, dt, t, m === 2 ? 2 : m === 1 ? 1 : 0, tool, rs, rf, rt, c, cur);
    if (e.fr) { const on = e.rodOn >= 0; e.fr.hand(dt, rig, { mesh: on ? e.rodMesh : null, state: ROD_STATES[on ? rs : 0], reel: on && (rs === 6 || rs === 8) ? 1 : 0, run: rf === 2, away: e.armK > 0 || !!(cur[TK] & 7), walk: m !== 1 && m !== 2 }); }
    bodyWater.step(e.body, rig, m === 2 ? 'dive' : m === 1 ? 'swim' : cur[M] >= 3 ? 'crew' : 'walk', dt, SHARED.time.value, e.mat);
    updateGear(e, dt, t, m);
    updateTag(e);
  }

  // A friend's float on the surface with its line down to the fish, and the fish at their hip (placed as spear.js places its own).
  function updateGear(e, dt, t, m) {
    const shown = e.alpha > 0.002 && !e.hidden;
    if (e.flOn && shown) {
      if (!e.floatMesh) {
        e.floatMesh = new THREE.Mesh(floatGeo, floatMat); e.floatMesh.name = 'rp-float'; e.floatMesh.frustumCulled = false; scene.add(e.floatMesh);
        e.floatLine = new THREE.Mesh(floatLineGeo, floatLineMat); e.floatLine.frustumCulled = false; scene.add(e.floatLine);
      }
      const k = e.flHas ? damp(10, dt) : 1; e.flHas = true;
      for (let i = 0; i < 5; i++) e.fl[i] += (e.flT[i] - e.fl[i]) * k;
      const fx = e.fl[0], fz = e.fl[1];
      e.floatMesh.position.set(fx, ocean ? ocean.heightAt(fx, fz, SHARED.time.value) : 0, fz);
      e.floatMesh.rotation.set(0, Math.atan2(e.fl[2] - fx, e.fl[4] - fz), 0);
      _w.set(e.fl[2], e.fl[3], e.fl[4]).sub(e.floatMesh.position); const len = _w.length();
      e.floatLine.position.copy(e.floatMesh.position); e.floatLine.scale.set(1, 1, Math.max(0.01, len));
      if (len > 1e-3) e.floatLine.quaternion.setFromUnitVectors(ZAX, _w.divideScalar(len));
      e.floatMesh.visible = e.floatLine.visible = true;
    } else if (e.floatMesh) e.floatMesh.visible = e.floatLine.visible = false;
    if (!shown || e.alpha < 0.5 || m > 2 || !e.sfItems.length) return;
    const water = m !== 0, yaw = e.fAng, rx = Math.cos(yaw), rz = -Math.sin(yaw), bx = -Math.sin(yaw), bz = -Math.cos(yaw);
    const trail = water ? clamp(e.speed / 2.5, 0, 1) : 0;
    for (let i = 0; i < e.sfItems.length; i++) {
      const it = e.sfItems[i], mesh = strMesh(it.sp); if (mesh.count >= STRINGER_POOL) continue;
      const drop = 0.12 + i * 0.1 + it.sp.length * it.scale * 0.5, sway = Math.sin(t * 2.1 + i * 1.7) * 0.12;
      _v.set(e.dx + rx * 0.24 + bx * (0.15 + trail * drop), e.dy + (water ? -0.05 : 0.95) - drop * (1 - trail * 0.8), e.dz + rz * 0.24 + bz * (0.15 + trail * drop));
      _e.set(-Math.PI / 2 + trail * 1.25 + sway * 0.5, yaw + sway, i * 0.9, 'YXZ'); _q.setFromEuler(_e);
      _m4.compose(_v, _q, _sc.setScalar(it.scale)); mesh.setMatrixAt(mesh.count++, _m4); mesh.instanceMatrix.needsUpdate = true; mesh.visible = true;
    }
  }

  api.update = function update(dt) {
    dt = clamp(dt || 0, 0, 0.1);
    clock += dt; frame++;
    for (const mesh of strMeshes.values()) { mesh.count = 0; mesh.visible = false; }   // the stringers are filled again below
    for (const m of fhMeshes.values()) { m.count = 0; m.visible = false; }
    const list = (net && net.peers && net.peers()) || EMPTY;
    for (let i = 0; i < list.length; i++) {
      const pe = list[i];
      if (!pe || pe.isMe || pe.peer == null) continue;
      let e = byId.get(pe.peer);
      if (!e) { e = makeEntry(pe.peer); byId.set(pe.peer, e); entries.push(e); }
      else if (e.leaving) { e.leaving = false; }
      e.stamp = frame;
      ingest(e, pe);
    }
    const t = clock;
    let n = 0;
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i];
      if (e.stamp !== frame) e.leaving = true;
      updateEntry(e, dt, t); drawFh(e, dt);
      if (e.leaving && e.alpha <= 0) { disposeEntry(e); continue; }
      if (!e.leaving && e.n > 0) n++;
    }
    api.count = n;
    // toasts
    for (let i = 0; i < toasts.length; i++) {
      const s = toasts[i]; if (!s.on) continue;
      s.age += dt;
      if (s.age > TOAST_LIFE - TOAST_OUT) s.el.classList.remove('show');
      if (s.age > TOAST_LIFE) { s.on = false; s.el.style.display = 'none'; }
    }
  };

  api.dispose = function dispose() {
    for (let i = entries.length - 1; i >= 0; i--) disposeEntry(entries[i]);
    spearGeo.dispose(); bobberGeo.dispose(); floatGeo.dispose(); floatLineGeo.dispose();
    for (const mesh of strMeshes.values()) scene.remove(mesh);   // (the species geometry and materials belong to sealife.js's builder; dropped with the meshes)
    strMeshes.clear(); for (const m of fhMeshes.values()) scene.remove(m); fhMeshes.clear();
    tagLayer.remove(); toastBox.remove();
  };

  // test hooks
  api.debug = {
    get(peer) {
      const e = byId.get(peer); if (!e) return null;
      return { x: e.dx, y: e.dy, z: e.dz, f: e.fAng, rt: e.rt, delay: e.delay, extrap: e.extrap, gap: e.gap, snaps: e.snaps, alpha: e.alpha,
        speed: e.speed, hidden: e.hidden, mode: e.cur[M], samples: e.n, off: e.off, ivl: e.ivl, dev: e.dev, spear: e.sp.state, rig: e.rig, gun: e.gunMesh, lamp: e.lamp, lampGlow: e.lampGlow, gear: e.cur[GEAR], hl: e.cur[HL],
        float: e.floatMesh, floatLine: e.floatLine, fl: e.flOn ? Array.from(e.fl) : null, stringer: e.sfItems.map((q) => ({ id: q.sp.id, cm: Math.round(q.sp.length * q.scale * 100) })),
        tagShown: e.tagShown, tag: e.tag, rod: e.rodMesh, bob: e.bobMesh, line: e.lineMesh, spearMesh: e.spearMesh, rodBend: e.rBend };
    },
    stringerMeshes() { const out = {}; for (const [id, mesh] of strMeshes) if (mesh.visible && mesh.count) out[id] = mesh.count; return out; },
    toastText() { const out = []; for (const s of toasts) if (s.on) out.push(s.el.textContent); return out; },
  };
  // The origin moved (origin.js): every friend's buffered samples, the shown position and their gear move by (-dx, -dz),
  // so the next frame is not a jump (no snap). What arrives on the wire is already in our frame (net.js, task 4.1), and net.js
  // moves what it holds on a shift too.
  api.shift = (dx, dz) => {
    for (const e of entries) {
      for (const B of [e.buf, e.cur]) for (let o = 0; o + STR <= B.length; o += STR) {
        B[o + X] -= dx; B[o + Z] -= dz;
        if (B[o + BX] !== 0 || B[o + BZ] !== 0) { B[o + BX] -= dx; B[o + BZ] -= dz; }
      }
      e.px -= dx; e.pz -= dz; e.dx -= dx; e.dz -= dz;
      e.sp.pos.x -= dx; e.sp.pos.z -= dz;
      for (const A of [e.fh, e.fhT]) { A[0] -= dx; A[2] -= dz; }
      for (const A of [e.fl, e.flT]) { A[0] -= dx; A[1] -= dz; A[2] -= dx; A[4] -= dz; }
      for (const o of [e.rig?.root, e.spearMesh, e.rodMesh, e.bobMesh, e.camMesh, e.gunMesh, e.floatMesh, e.floatLine]) {
        if (o && o.parent === scene) { o.position.x -= dx; o.position.z -= dz; }
      }
    }
  };
  api.offShift = onShift(api.shift, 'remote players');
  return api;
}

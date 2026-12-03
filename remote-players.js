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
//     rs  int    rod state: 0 idle 1 charge 2 whip 3 flight 4 wait 5 bite 6 fight 7 landed 8 retract
//                (= index in fishing.debug.state: idle charge whip flight wait bite fight landed retract)
//     rt  0..1.2 line tension (fishing.debug.tension), drives the rod bend and the line colour
//     rf  0|1|2  fish phase while fighting: 0 rest, 1 tell, 2 run
//     bx by bz   bobber position (2 decimals), sent while rs is 2..8 (y matters in flight and retract; it is
//                recomputed from the water surface the rest of the time)
//   Typical size: 120 bytes standing, about 260 bytes with a rod out and a fish on.
// ---------------------------------------------------------------------------------------------------------------
import * as THREE from 'three';
import { SHARED, makeToonMaterial } from './shared.js';
import { buildCharacter, PALETTES } from './character.js';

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
const CAP = 32, STR = 24;       // ring buffer: samples per peer, floats per sample
const FADE_IN = 2.5, FADE_OUT = 1.8, FADE_SEAT = 7;
const NAME_MAX = 16, FISH_NAME_MAX = 24;
const SPEAR_LEN = 1.9, TIP = 1.2, ROD_L = 2.2, NS = 10, RAD = 5, LINE_N = 14;

// sample channels
const T = 0, X = 1, Y = 2, Z = 3, F = 4, VX = 5, VZ = 6;                // interpolated
const C = 7, RT = 8, BX = 9, BY = 10, BZ = 11;                          // interpolated
const M = 12, TOOL = 13, SEAT = 14, SN = 15, SX = 16, SY = 17, SZ = 18, SV = 19, SR = 20, RS = 21, RF = 22, HAS = 23;   // discrete

const MODES = { walk: 0, swim: 1, dive: 2, helm: 3, crew: 4 };
const TOOLS = { spear: 1, rod: 2 };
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
  pl.vx = r2(vel.x); pl.vz = r2(vel.z); pl.tool = player.tool === 'rod' ? 'rod' : 'spear'; pl.seat = seat ?? null;
  let tr = localTrack.get(player);
  if (!tr) { tr = { sn: 0, last: 'hand', dx: 0, dy: 0, dz: 1, v: 0, r: 0 }; localTrack.set(player, tr); }
  const sp = player.debug?.spear;
  if (sp) {
    if (sp.state !== 'hand' && tr.last === 'hand') { tr.sn++; tr.dx = sp.dir.x; tr.dy = sp.dir.y; tr.dz = sp.dir.z; tr.v = sp.v0; tr.r = sp.range; }
    tr.last = sp.state;
  }
  if (tr.sn > 0) { a.sn = tr.sn; a.sx = r2(tr.dx); a.sy = r2(tr.dy); a.sz = r2(tr.dz); a.sv = r1(tr.v); a.sr = r1(tr.r); }
  if (pl.tool === 'spear') { const c = player.charge; if (c > 0.005) a.c = r2(c); }
  else if (fishing && fishing.debug) {
    const d = fishing.debug, rs = ROD_STATES.indexOf(d.state);
    if (rs > 0) {
      a.rs = rs;
      if (rs === 1) a.c = r2(d.power);
      else {
        const b = d.bobber;
        if (b) { a.bx = r2(b.x); a.by = r2(b.y); a.bz = r2(b.z); }
        if (rs === 6) { a.rt = r2(d.tension); const ph = d.phase; a.rf = ph === 'run' ? 2 : ph === 'tell' ? 1 : 0; }
      }
    }
  }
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
    const rad = lerp(0.085, 0.034, Math.pow(u, 0.7)) * (u < 0.17 ? 1.15 : 1);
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
const POSE_N = 17;
const K = { pelvisY: 0, pitch: 1, roll: 2, twist: 3, neck: 4, aLx: 5, aLz: 6, aRx: 7, aRz: 8, eL: 9, eR: 10, lLx: 11, lRx: 12, kL: 13, kR: 14, lLz: 15, lRz: 16 };
const POSE0 = [0.86, 0, 0, 0, 0, 0, 0.08, 0, -0.08, -0.15, -0.15, 0, 0, 0.05, 0.05, 0, 0];
const newPose = () => Float64Array.from(POSE0);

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

  const byId = new Map(), entries = [];
  let clock = 0, frame = 0;
  const api = { count: 0, entries, debug: null };

  // temps
  const _hand = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();
  const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _proj = new THREE.Vector3(), _tip = new THREE.Vector3(), _bob = new THREE.Vector3();
  const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), ZAX = new THREE.Vector3(0, 0, 1);
  const _col = new THREE.Color(), CALM = new THREE.Color(0xfff3cf), TIGHT = new THREE.Color(0xffb54d), DANGER = new THREE.Color(0xff4f3f);
  const secCtx = { t: 0, speed: 0, mode: 'walk', water: false, yawRate: 0 };

  // ---------------------------------------------------------------- entries
  function makeEntry(id) {
    const e = {
      id, name: '', pal: '', stamp: 0, leaving: false, alpha: 0, rate: FADE_IN, hidden: false,
      buf: new Float64Array(CAP * STR), head: 0, n: 0, lastSent: -1, lastT: 0,
      hasOff: false, off: 0, ivl: 0.05, dev: 0.01, delay: BASE_DELAY, rt: 0, haveRt: false,
      cur: new Float64Array(STR), curValid: false, extrap: false, wasExtrap: false, gap: 0,
      px: 0, py: 0, pz: 0, ex: 0, ey: 0, ez: 0, dx: 0, dy: 0, dz: 0, fAng: 0, hasDisp: false, snaps: 0, speed: 0,
      rig: null, mat: null, lineMat: null, spearMesh: null, rodMesh: null, bobMesh: null, lineMesh: null, linePos: null,
      tag: null, tagDot: null, tagText: null, tagShown: false, tagX: -1e9, tagY: -1e9, tagO: -1,
      // animation state
      P: newPose(), Cp: newPose(), ph: 0, moveBlend: 0, wade: 0, accF: 0, lastHs: 0, yawRate: 0, vy: 0, lastY: 0, lastF: 0,
      blendT: 0, lastM: 0, throwT: 0, lastSn: -1, reel: 0,
      sp: { state: 0, pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), d: 0, range: 8, v0: 15, t: 0, stuck: false },
      rYaw: 0, rPitch: 0.95, rBend: 0, rFilled: 0, bobDip: 0, lastA: -1, lastTransparent: false,
      seen: [], seenN: 0, firstView: true,
    };
    e.tag = document.createElement('div'); e.tag.className = 'rp-tag';
    e.tagDot = document.createElement('i'); e.tagText = document.createElement('span');
    e.tag.append(e.tagDot, e.tagText); tagLayer.appendChild(e.tag);
    return e;
  }

  function buildRig(e) {
    disposeRig(e);
    const rig = buildCharacter({ palette: e.pal || 'islander' });
    const mat = makeToonMaterial({ vertexColors: true, key: 'character' });
    mat.transparent = false; mat.opacity = 1;
    rig.root.traverse((o) => { if (o.isMesh) o.material = mat; });
    rig.root.visible = false;
    scene.add(rig.root);
    e.rig = rig; e.mat = mat; e.lastA = -1; e.lastTransparent = false;
    if (!e.lineMat) e.lineMat = new THREE.MeshBasicMaterial({ color: 0xfff3cf, side: THREE.DoubleSide, transparent: true, depthWrite: false });
    const pk = PALETTES[e.pal] ?? PALETTES.islander;
    e.tagDot.style.background = pk.shirt;
  }
  function ensureTools(e) {
    if (!e.spearMesh) { e.spearMesh = new THREE.Mesh(spearGeo, e.mat); e.spearMesh.castShadow = true; e.spearMesh.visible = false; e.spearMesh.frustumCulled = false; scene.add(e.spearMesh); }
    if (!e.rodMesh) {
      const g = buildRodGeo(); fillRod(g, 0);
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
    if (e.rig) {
      scene.remove(e.rig.root);
      e.rig.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      e.rig = null;
    }
    if (e.mat) { e.mat.dispose(); e.mat = null; }
    for (const k of ['spearMesh', 'rodMesh', 'bobMesh', 'lineMesh']) {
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
    B[o + X] = num(pl.x, -20000, 20000); B[o + Y] = num(pl.y, -300, 100); B[o + Z] = num(pl.z, -20000, 20000);
    B[o + F] = num(pl.f, -1e4, 1e4); B[o + VX] = num(pl.vx, -40, 40); B[o + VZ] = num(pl.vz, -40, 40);
    B[o + M] = MODES[pl.m] ?? 0; B[o + TOOL] = TOOLS[pl.tool] ?? 1;
    B[o + SEAT] = typeof pl.seat === 'string' && pl.seat ? 1 : 0;
    if (a) {
      B[o + C] = num(a.c, 0, 1); B[o + RT] = num(a.rt, 0, 1.3);
      B[o + BX] = num(a.bx, -20000, 20000); B[o + BY] = num(a.by, -300, 100); B[o + BZ] = num(a.bz, -20000, 20000);
      B[o + SN] = Math.floor(num(a.sn, 0, 1e9)); B[o + SX] = num(a.sx, -1, 1); B[o + SY] = num(a.sy, -1, 1); B[o + SZ] = num(a.sz, -1, 1, 1);
      B[o + SV] = num(a.sv, 0, 80); B[o + SR] = num(a.sr, 0, 60);
      B[o + RS] = Math.floor(num(a.rs, 0, 8)); B[o + RF] = Math.floor(num(a.rf, 0, 2));
    } else {
      B[o + C] = 0; B[o + RT] = 0; B[o + BX] = 0; B[o + BY] = 0; B[o + BZ] = 0; B[o + SN] = 0; B[o + SX] = 0; B[o + SY] = 0; B[o + SZ] = 1;
      B[o + SV] = 0; B[o + SR] = 0; B[o + RS] = 0; B[o + RF] = 0;
    }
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
    const pal = typeof (pe.pal ?? p.pal) === 'string' ? (pe.pal ?? p.pal).slice(0, 16) : 'islander';
    if (pal !== e.pal) { e.pal = pal; if (e.rig) buildRig(e); }
    handleEvents(e, p.ev);
    const pl = p.pl;
    if (!pl || typeof pl !== 'object') { e.firstView = false; return; }
    let sent = typeof p.sent === 'number' && p.sent === p.sent ? p.sent : clock * 1000;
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
    e.firstView = false;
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
    if (bi < 0) {
      for (let k = X; k <= BZ; k++) out[k] = B[ai + k];
      out[T] = B[ai + T];
      if (ai === newest && rt > B[ai + T]) {   // past the newest sample: dead-reckon on its velocity
        const dtx = Math.min(MAX_EXTRAP, rt - B[ai + T]);
        e.extrap = rt - B[ai + T] > 0.0005; e.gap = rt - B[ai + T];
        out[X] += B[ai + VX] * dtx; out[Z] += B[ai + VZ] * dtx;
      }
    } else {
      const t0 = B[ai + T], t1 = B[bi + T], u = t1 > t0 ? clamp((rt - t0) / (t1 - t0), 0, 1) : 1;
      out[T] = rt;
      for (let k = X; k <= BZ; k++) out[k] = B[ai + k] + (B[bi + k] - B[ai + k]) * u;
      out[F] = B[ai + F] + wrap(B[bi + F] - B[ai + F]) * u;
      const jx = B[bi + X] - B[ai + X], jz = B[bi + Z] - B[ai + Z];
      if (jx * jx + jz * jz > SNAP_DIST * SNAP_DIST) {            // a teleport: do not slide across the map
        for (let k = X; k <= BZ; k++) out[k] = B[ai + k]; out[F] = B[ai + F];
        if (rt >= t1 - 0.02) for (let k = X; k <= BZ; k++) out[k] = B[bi + k];
      }
      // a bobber in flight or being reeled in is sent while rs is 2..8; before the first such sample use the later one
      if (B[ai + RS] === 0 && B[bi + RS] > 0) { out[BX] = B[bi + BX]; out[BY] = B[bi + BY]; out[BZ] = B[bi + BZ]; }
    }
  }

  // ---------------------------------------------------------------- animation (the same poses as player.js, from replicated state)
  function animate(e, dt, t, m, tool, hs, c, rs, rf, rt) {
    const P = e.P, rig = e.rig, water = m === 1 || m === 2;
    const holdingSpear = tool === 1 && e.sp.state === 0;
    if (dt > 0) e.accF += (clamp((hs - e.lastHs) / dt, -30, 30) - e.accF) * damp(10, dt);
    e.lastHs = hs;
    P[K.roll] = 0; P[K.twist] = 0; P[K.neck] = 0; P[K.aLz] = 0.1; P[K.aRz] = -0.1; P[K.lLz] = 0.02; P[K.lRz] = -0.02;
    if (!water) {
      const A_ = clamp(hs / 6, 0, 1), wd = e.wade;
      e.moveBlend += ((hs > 0.2 ? 1 : 0) - e.moveBlend) * damp(12, dt);
      const stride = lerp(1.5, 2.6, A_) * (1 - 0.3 * wd);
      e.ph += hs * dt * TAU / stride;
      const sw = Math.sin(e.ph), cw = Math.cos(e.ph), mb = e.moveBlend, idle = 1 - mb, br = Math.sin(t * 1.8);
      const amp = (0.5 + 0.45 * A_) * mb;
      P[K.lLx] = -sw * amp - 0.25 * wd * mb; P[K.lRx] = sw * amp - 0.25 * wd * mb;
      const lift = 0.55 + 0.75 * A_ + 0.7 * wd;
      P[K.kL] = 0.08 + mb * Math.max(0, cw) * lift; P[K.kR] = 0.08 + mb * Math.max(0, -cw) * lift;
      P[K.aLx] = sw * amp * 1.15; P[K.aRx] = -sw * amp * 1.15;
      P[K.eL] = -0.25 - A_ * 1.15 * mb - 0.5 * wd; P[K.eR] = P[K.eL];
      P[K.aLz] = 0.12 + 0.45 * wd + 0.05 * br * idle; P[K.aRz] = -P[K.aLz];
      P[K.twist] = -sw * (0.14 + 0.12 * A_) * mb;
      P[K.pitch] = 0.03 + (0.1 + 0.2 * A_) * mb + clamp(e.accF * 0.012, -0.16, 0.14);
      P[K.roll] = -sw * 0.05 * mb + clamp(-e.yawRate * 0.035 * A_, -0.22, 0.22);
      P[K.pelvisY] = 0.86 - 0.055 * mb * Math.abs(cw) * (1 + A_) - 0.02 * A_ - 0.02 * idle * (0.5 + 0.5 * br);
      if (holdingSpear) { P[K.aRx] = lerp(-0.55, P[K.aRx] * 0.4 - 0.5, mb); P[K.eR] = -1.0; P[K.aRz] = -0.25; }
      if (tool === 2) {
        P[K.aRx] = -0.9; P[K.eR] = -0.7; P[K.aRz] = -0.15;
        if (rs === 1) { P[K.aRx] = lerp(-0.9, -2.0, c); P[K.eR] = lerp(-0.7, -1.2, c); P[K.pitch] -= 0.1 * c; P[K.twist] = -0.3 * c; P[K.aLx] = -0.9; P[K.eL] = -0.5; }
        else if (rs === 2) { P[K.aRx] = -1.15; P[K.eR] = -0.2; P[K.pitch] += 0.2; P[K.aLx] = -0.5; }
        else if (rs === 3 || rs === 4) { P[K.aRx] = -1.0; P[K.eR] = -0.6; }
        else if (rs === 5) { P[K.aRx] = -1.35 + Math.sin(t * 38) * 0.05; P[K.eR] = -0.5; P[K.pitch] -= 0.06; }
        else if (rs === 6) {
          P[K.aRx] = -1.3 + Math.sin(t * 17) * 0.05 * rt; P[K.eR] = -0.55; P[K.pitch] = -0.1 - 0.06 * rt + (rf === 2 ? 0.1 * Math.sin(t * 12) : 0);
          P[K.aLx] = -0.85; P[K.aLz] = 0.15; P[K.eL] = -1.25 + Math.sin(e.reel) * 0.45; P[K.twist] = -0.15;
        } else if (rs === 8) { P[K.aRx] = -1.1; P[K.eR] = -0.5; P[K.aLx] = -0.8; P[K.eL] = -1.25 + Math.sin(e.reel) * 0.45; }
        else if (rs === 7) { P[K.aRx] = -1.5; P[K.eR] = -0.6; P[K.pitch] -= 0.04; }
      }
      if (holdingSpear && c > 0.02) { P[K.aRx] = lerp(-0.6, 2.75, c); P[K.eR] = lerp(-0.6, -1.1, c); P[K.aRz] = -0.35; P[K.aLx] = -1.2; P[K.eL] = -0.4; P[K.pitch] = -0.08 * c; P[K.roll] = 0.15 * c; P[K.twist] = -0.35 * c; }
      if (e.throwT > 0 && tool === 1) { const u = e.throwT / 0.3; P[K.aRx] = lerp(-1.45, 2.4, u * u); P[K.eR] = -0.15; P[K.pitch] = 0.22 * (1 - u); P[K.aLx] = 0.4; P[K.twist] = lerp(0.3, -0.3, u); }
    } else {
      const moving = clamp(hs / 1.2 + (m === 2 ? Math.abs(e.vy) * 0.6 : 0), 0, 1);
      e.moveBlend += (moving - e.moveBlend) * damp(4, dt);
      const mb = e.moveBlend, has = hs > 0.3;
      const strokeHz = has ? 0.42 + 0.3 * hs : (m === 2 ? 0.18 : 0.42);
      e.ph += dt * TAU * strokeHz;
      const ph = e.ph, bank = clamp(-e.yawRate * 0.22, -0.5, 0.5) * mb;
      if (m === 1) {
        P[K.pitch] = lerp(0.25, Math.PI / 2 - 0.16, mb);
        P[K.pelvisY] = lerp(-0.62, -0.05, mb);
        P[K.aLx] = lerp(-0.4 + Math.sin(ph) * 0.3, -(ph % TAU), mb); P[K.aRx] = lerp(-0.4 - Math.sin(ph) * 0.3, -((ph + Math.PI) % TAU), mb);
        P[K.aLz] = lerp(1.1 + Math.sin(ph * 2) * 0.3, 0.2, mb); P[K.aRz] = -P[K.aLz];
        P[K.eL] = lerp(-0.6, -0.25, mb); P[K.eR] = P[K.eL];
        P[K.lLx] = lerp(Math.sin(ph * 2) * 0.5, Math.sin(ph * 3) * 0.32, mb); P[K.lRx] = lerp(-Math.sin(ph * 2) * 0.5, -Math.sin(ph * 3) * 0.32, mb);
        P[K.kL] = lerp(0.6 + Math.cos(ph * 2) * 0.4, 0.15, mb); P[K.kR] = lerp(0.6 - Math.cos(ph * 2) * 0.4, 0.15, mb);
        P[K.roll] = Math.sin(ph) * 0.38 * mb + bank;
        P[K.neck] = lerp(-0.1, -0.5, mb);
      } else {
        const climb = Math.atan2(e.vy, Math.max(0.6, hs));
        const kick = lerp(0.12, 0.5, mb);
        P[K.pitch] = Math.PI / 2 - clamp(climb, -1.2, 1.2) * lerp(0.4, 1, mb);
        P[K.pelvisY] = -0.1;
        P[K.lLx] = Math.sin(ph * 2) * kick; P[K.lRx] = -P[K.lLx];
        P[K.kL] = 0.22 + 0.3 * kick * (1 + Math.sin(ph * 2 + 1.2)); P[K.kR] = 0.22 + 0.3 * kick * (1 - Math.sin(ph * 2 + 1.2));
        P[K.aLx] = lerp(-0.6 + Math.sin(ph) * 0.3, 0.05, mb); P[K.aRx] = P[K.aLx];
        P[K.aLz] = lerp(0.9, 0.15, mb); P[K.aRz] = -P[K.aLz];
        P[K.eL] = -0.3; P[K.eR] = -0.3; P[K.neck] = -0.6;
        P[K.roll] = Math.sin(t * 0.9) * 0.06 + bank;
      }
      if (holdingSpear) { P[K.aRx] = -2.9; P[K.eR] = -0.1; P[K.aRz] = -0.05; }
      if (holdingSpear && c > 0.02) { P[K.aRx] = lerp(-2.9, -1.4, c); P[K.eR] = lerp(-0.1, -1.6, c); P[K.aLx] = -2.6; P[K.aLz] = 0.4; }
      if (e.throwT > 0 && tool === 1) { const u = e.throwT / 0.3; P[K.aRx] = lerp(-3.05, -1.5, u * u); P[K.eR] = -0.05; }
    }
    if (e.blendT > 0) e.blendT -= dt;
    const kk = damp(e.blendT > 0 ? 7 : water ? 13 : 20, dt), Cp = e.Cp;
    for (let i = 0; i < POSE_N; i++) {
      const tv = P[i];
      if (i === K.aLx || i === K.aRx) Cp[i] += wrap(tv - Cp[i]) * kk; else Cp[i] += (tv - Cp[i]) * kk;
    }
    rig.pelvis.position.y = Cp[K.pelvisY]; rig.pelvis.rotation.set(Cp[K.pitch], Cp[K.twist], Cp[K.roll]);
    rig.neck.rotation.x = Cp[K.neck];
    rig.L.sh.rotation.set(Cp[K.aLx], 0, Cp[K.aLz]); rig.R.sh.rotation.set(Cp[K.aRx], 0, Cp[K.aRz]);
    rig.L.el.rotation.x = Cp[K.eL]; rig.R.el.rotation.x = Cp[K.eR];
    rig.LL.hip.rotation.set(Cp[K.lLx], 0, Cp[K.lLz]); rig.RL.hip.rotation.set(Cp[K.lRx], 0, Cp[K.lRz]);
    rig.LL.knee.rotation.x = Cp[K.kL]; rig.RL.knee.rotation.x = Cp[K.kR];
    rig.LL.foot.rotation.x = water ? 0.9 : -Cp[K.kL] * 0.4; rig.RL.foot.rotation.x = water ? 0.9 : -Cp[K.kR] * 0.4;
    rig.LL.fin.visible = water; rig.RL.fin.visible = water; rig.mask.visible = water; rig.hat.visible = m !== 2;
    secCtx.t = t; secCtx.speed = hs; secCtx.mode = m === 2 ? 'dive' : m === 1 ? 'swim' : 'walk'; secCtx.water = water; secCtx.yawRate = e.yawRate;
    rig.updateSecondary(dt, secCtx);
  }

  // ---------------------------------------------------------------- tools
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

  function updateTools(e, dt, t, m, tool, rs, rf, rt, c, cur) {
    const rig = e.rig, sp = e.sp, vis = e.alpha > 0.002;
    if (e.spearMesh) e.spearMesh.visible = false;
    if (e.rodMesh) { e.rodMesh.visible = false; e.bobMesh.visible = false; e.lineMesh.visible = false; }
    if (!vis) return;
    rig.hand.getWorldPosition(_hand);
    const water = m === 1 || m === 2;

    // ---- spear: carried, thrown, stuck, hauled back
    if (tool === 1 && m <= 2 || sp.state !== 0) {
      ensureTools(e);
      if (sp.state === 0) {
        const dx = Math.sin(cur[F]), dz = Math.cos(cur[F]);
        let dy = 0;
        if (e.throwT > 0) dy = water ? 0 : -0.05; else if (c > 0.02) dy = water ? (m === 2 ? -Math.sin(e.Cp[K.pitch] - Math.PI / 2) : 0) : -0.12; else dy = water ? (m === 2 ? -Math.sin(e.Cp[K.pitch] - Math.PI / 2) : 0) : 0.9;
        _v.set(dx, dy, dz).normalize();
        e.spearMesh.position.copy(_hand);
        if (c > 0.02) e.spearMesh.position.addScaledVector(_v, -0.4 * c + (c >= 1 ? Math.sin(t * 40) * 0.012 : 0));
        e.spearMesh.quaternion.setFromUnitVectors(ZAX, _v);
        e.spearMesh.visible = true;
      } else {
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
      e.rPitch += (pitchT - e.rPitch) * Math.min(1, dt * k);
      e.rYaw += wrap(yawT - e.rYaw) * Math.min(1, dt * (rs === 2 ? 20 : 9));
      e.rBend += (bendT - e.rBend) * Math.min(1, dt * 12);
      if (Math.abs(e.rBend - e.rFilled) > 0.003) { fillRod(e.rodMesh.geometry, e.rBend); e.rFilled = e.rBend; }
      _q.setFromAxisAngle(AY, e.rYaw); _q2.setFromAxisAngle(AX, -e.rPitch); _q.multiply(_q2);
      e.rodMesh.position.copy(_hand); e.rodMesh.quaternion.copy(_q); e.rodMesh.visible = true;
      _tip.set(0, bendAt(1, e.rBend * 0.62), ROD_L * (1 - 0.05 * Math.abs(e.rBend))).applyQuaternion(_q).add(_hand);
      e.reel += (rs === 6 && rf !== 2 ? 7 + 3 * rt : rs === 8 ? 12 : 0) * dt;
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
    if (!e.hasDisp) { e.px = cur[X]; e.py = cur[Y]; e.pz = cur[Z]; e.ex = e.ey = e.ez = 0; e.fAng = cur[F]; e.lastF = cur[F]; e.lastY = cur[Y]; e.hasDisp = true; jumped = true; }
    else {
      const jx = cur[X] - e.px, jz = cur[Z] - e.pz;
      if (e.wasExtrap && !e.extrap) { e.ex += e.px + cur[VX] * dt - cur[X]; e.ez += e.pz + cur[VZ] * dt - cur[Z]; e.ey += e.py - cur[Y]; }
      if (jx * jx + jz * jz > SNAP_DIST * SNAP_DIST) { e.ex = e.ey = e.ez = 0; e.snaps++; jumped = true; }
      else if (e.ex * e.ex + e.ez * e.ez > SNAP_DIST * SNAP_DIST) { e.ex = e.ey = e.ez = 0; e.snaps++; }
      e.px = cur[X]; e.py = cur[Y]; e.pz = cur[Z];
    }
    e.wasExtrap = e.extrap;
    const decay = Math.exp(-12 * dt);
    e.ex *= decay; e.ey *= decay; e.ez *= decay;
    if (Math.abs(e.ex) < 1e-4) e.ex = 0; if (Math.abs(e.ez) < 1e-4) e.ez = 0; if (Math.abs(e.ey) < 1e-4) e.ey = 0;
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
    if (m !== e.lastM) { e.blendT = 0.5; e.lastM = m; }

    // seat: crew.js draws this player, so hide ours
    e.hidden = cur[SEAT] > 0;
    const want = e.leaving ? 0 : e.hidden ? 0 : 1;
    e.rate = e.leaving ? FADE_OUT : e.hidden ? FADE_SEAT : FADE_IN;
    e.alpha += clamp(want - e.alpha, -e.rate * dt, e.rate * dt);
    if (e.alpha < 0.002 && want === 0) e.alpha = 0;
    const rig = e.rig;
    if (e.alpha <= 0) { rig.root.visible = false; updateTools(e, dt, t, m, tool, 0, 0, 0, 0, cur); updateTag(e); return; }
    setOpacity(e, e.alpha);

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
    rig.root.position.set(e.dx, e.dy, e.dz);
    rig.root.rotation.y = e.fAng;
    animate(e, dt, t, m === 2 ? 2 : m === 1 ? 1 : 0, tool, hs, c, rs, rf, rt);
    rig.root.updateMatrixWorld(true);
    updateTools(e, dt, t, m === 2 ? 2 : m === 1 ? 1 : 0, tool, rs, rf, rt, c, cur);
    updateTag(e);
  }

  api.update = function update(dt) {
    dt = clamp(dt || 0, 0, 0.1);
    clock += dt; frame++;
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
      updateEntry(e, dt, t);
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
    spearGeo.dispose(); bobberGeo.dispose();
    tagLayer.remove(); toastBox.remove();
  };

  // test hooks
  api.debug = {
    get(peer) {
      const e = byId.get(peer); if (!e) return null;
      return { x: e.dx, y: e.dy, z: e.dz, f: e.fAng, rt: e.rt, delay: e.delay, extrap: e.extrap, gap: e.gap, snaps: e.snaps, alpha: e.alpha,
        speed: e.speed, hidden: e.hidden, mode: e.cur[M], samples: e.n, off: e.off, ivl: e.ivl, dev: e.dev, spear: e.sp.state, rig: e.rig,
        tagShown: e.tagShown, tag: e.tag, rod: e.rodMesh, bob: e.bobMesh, line: e.lineMesh, spearMesh: e.spearMesh, rodBend: e.rBend };
    },
    toastText() { const out = []; for (const s of toasts) if (s.on) out.push(s.el.textContent); return out; },
  };
  return api;
}

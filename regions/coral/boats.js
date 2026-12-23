// Tidewright: Ringwater's village boats (Phase 12 task 2.7; docs/PHASE12.md section 4). Four reef outriggers work the lagoon:
//   two fish it (a slow trolling circle each: one off Brightwater, one out in the middle) and two sail between the motu (a lane
//   out and a lane back between two motu, a rounded turn at each end, the sail up).
// By day (6 to 19 h) all four are under way; at night the sailing boats lie at a berth at a motu (the sail down; a boat that makes
// half a lap a day lies at the far motu, and sails back next day) and the fishing boats drift where they were, so two to four canoes are always under way by day.
//
// Where they are is a pure function of the game clock (boatAt: the clock in seconds, (day - 1) * 1200 + time as traders.js
// clockNow), the way village.js whereAt is a function of the hour: every player sees them in the same place, and the lap each
// boat has made is counted from the clock, not from frames or from where the camera was. Nothing is random at run time.
//
// Water: a path keeps SAFE m (200) off the inner edge of the reef flat, where the lagoon is 18 m or more deep, so a boat of 0.3 m
// draught is never near the flat or the coral heads (their tops are 4.5 m or more under the surface and only lie more than
// 140 m from the flat's edge). Every point of every path is a convex mix of points inside that line, so none leaves the lagoon.
//
// The model: the cheap far one, in the style of trader-boat.js buildFarTrader: one vertex-coloured mesh (one draw call) of about
// 350 triangles, her hull lofted through outrigger.js OUTRIGGER.lines with her float, booms, platform, mast, boom, sprit and a
// sail drawn from the same table, and a sailor. It stands for her beyond TUNE.nearIn.
// Up close (within TUNE.nearIn, 150 m, dropped again past nearOut) a boat is the full reef outrigger, built by the page's boat
// kit (ctx.boatKit, boatkit.js: ship.js buildBoatModel and refitBoatModel through outrigger.js, which a region package cannot
// import itself). Her sail is set on the tack her course gives with the page's wind (ocean.wind: the boom out to leeward), and
// furled on her boom when she lies at night or fishes. At most TUNE.nearMax (2), the nearest, are full at once; the rest are far.
// A full model is built when its boat comes within TUNE.prebuild (300 m), kept while the region is up, and never without a kit.
// Building takes its slice of the frame-build ledger (lod.js frameBudget, taker 'coral-boats'): one boat's mesh at a time (a far
// one, or one step of a full model), only once the camera is within BUILD_R of the lagoon. A full model is two steps a frame
// apart (the kit's start: her hull model, then her fitting out), and a frame with no full-model step follows each finished one,
// so two full models are never built in frames next to each other (performance package E).
import * as THREE from 'three';
import * as S from '../../shore.js';
import { frameBudget } from '../../lod.js';
import { createRide, leanOf } from '../../boatride.js';   // how they ride the sea
import { OUTRIGGER as O } from '../../outrigger.js';
import { ISLANDS } from './layout.js';
import { ringPlan } from './islands/plan.js';
import { sharedDay } from '../../net.js';   // Phase 13 (3.5): a co-op guest reads the clock on the host's day

export const DAY = 1200;                    // s in a game day (state.js DAY_SECONDS)
export const TUNE = {
  from: 6 * 50, to: 19 * 50,                // s into the day the boats are under way between (6 and 19 h)
  safe: 200,                                // m off the reef flat's inner edge: the paths' margin
  troll: 75,                                // m: the fishing boats' circle
  jettyTh: -0.03, jettyOff: 153,            // Brightwater's fishing boat trolls off the village jetty (its bearing from the lagoon's centre is
                                            // Brightwater motu's less 0.03 rad, village.js plan.jetty): her circle's nearest point is
                                            // jettyOff m inside the reef flat, so she passes within TUNE.nearIn of the jetty's end
  jettyH: 10,                               // h: when she passes closest to the jetty (and again a lap, 6.5 h, later)
  lane: 45,                                 // m: half the gap between a sailing boat's lane out and her lane back
  bend: 45,                                 // m: the radius of her turn at each end
  sailV: 4.5,                               // m/s: about what a sailing boat makes by day (laps a day round it)
  trollLaps: 2,                             // laps of the circle a day
  drawR: 6000,                              // m from the camera: drawn within this
  buildR: 5000,                             // m from the camera to the lagoon's centre: built (one a frame) within this
  bob: 0.05,                                // m: how far a boat rides up and down
  nearIn: 150, nearOut: 170,                // m from the camera: the full model inside nearIn, the far one again past nearOut
  nearMax: 2,                               // full models shown at once (the nearest boats)
  prebuild: 300,                            // m: a boat's full model is built (once, through the ledger) when she comes this close
  wind: { dir: 0, speed: 6 },               // the wind when the ctx has no ocean.wind (dir: blowing toward, rad; m/s)
};

// ---- the lagoon, from the island's own plan -------------------------------------------------------------------------------------
const RW = ISLANDS.find((I) => I.kind === 'ringatoll');
const P = ringPlan(RW);
/** The radius (m from the lagoon's centre) of the inner edge of the reef flat at bearing th, less `m`. */
export const innerAt = (th, m = 0) => { const s = Math.sin(th), c = Math.cos(th); return P.ringR(c, s) - P.flatW(c, s, th) - m; };
const pointAt = (th, r) => ({ x: RW.x + Math.sin(th) * r, z: RW.z + Math.cos(th) * r });
/** A motu's stop: in the lagoon off its shore. */
const stopOf = (k, along = 0) => { const m = P.motu[k], th = m.th + along / P.R0; return pointAt(th, innerAt(th, TUNE.safe)); };

// ---- paths: { len, at(s, out) -> out { x, z } } with s metres along (periodic), and the berth where s = 0 --------------------------
function circle(c, r, a0 = 0) {   // a0: the bearing from the centre where s = 0
  const len = 2 * Math.PI * r;
  return { len, at(s, o) { const a = (s / r + a0) % (2 * Math.PI); o.x = c.x + Math.sin(a) * r; o.z = c.z + Math.cos(a) * r; return o; } };
}
/** A closed polygon with its corners cut by a quadratic curve of reach `cut` (the path starts where the first corner's curve starts). */
export function rounded(pts, cut) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n], c = pts[i], q = pts[(i + 1) % n];
    const d1 = Math.hypot(p.x - c.x, p.z - c.z), d2 = Math.hypot(q.x - c.x, q.z - c.z), k = Math.min(cut, d1 / 2.2, d2 / 2.2);
    const a = { x: c.x + (p.x - c.x) / d1 * k, z: c.z + (p.z - c.z) / d1 * k }, b = { x: c.x + (q.x - c.x) / d2 * k, z: c.z + (q.z - c.z) / d2 * k };
    for (let j = 0; j <= 8; j++) { const t = j / 8, u = 1 - t; out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, z: u * u * a.z + 2 * u * t * c.z + t * t * b.z }); }
  }
  const cum = [0]; for (let i = 1; i <= out.length; i++) { const a = out[i - 1], b = out[i % out.length]; cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.z - a.z)); }
  const len = cum[out.length];
  return { len, at(s, o) {
    s = ((s % len) + len) % len; let lo = 0, hi = out.length;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= s) lo = mid; else hi = mid; }
    const a = out[lo], b = out[(lo + 1) % out.length], f = (s - cum[lo]) / Math.max(1e-6, cum[lo + 1] - cum[lo]);
    o.x = a.x + (b.x - a.x) * f; o.z = a.z + (b.z - a.z) * f; return o;
  } };
}
/** A lane out and a lane back between stops A and B, `lane` m either side of the line, the sails' turn rounded at each end. */
function lanes(A, B) {
  const dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz), nx = -dz / d * TUNE.lane, nz = dx / d * TUNE.lane;
  return rounded([{ x: A.x + nx, z: A.z + nz }, { x: B.x + nx, z: B.z + nz }, { x: B.x - nx, z: B.z - nz }, { x: A.x - nx, z: A.z - nz }], TUNE.bend);
}

// The four boats: hull paint, the cloth, the path, and the laps of it each day (whole, or half for a long lane: 4 to 5 m/s by day).
const mid = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
const dayLen = TUNE.to - TUNE.from, JTH = P.motu[0].th + TUNE.jettyTh;
// laps a day: the lane round is half a lap out and half back, so a half lap (the boat lies at the far motu overnight) is allowed
const lapsFor = (path) => Math.max(0.5, Math.round(2 * dayLen * TUNE.sailV / path.len) / 2);
function spec(id, kind, path, look, laps) { return { id, kind, path, look, laps: laps ?? (kind === 'fishing' ? TUNE.trollLaps : lapsFor(path)) }; }
export const BOATS = [
  spec('fish-brightwater', 'fishing', circle(pointAt(JTH, innerAt(JTH, TUNE.jettyOff + TUNE.troll)), TUNE.troll,
    JTH - 2 * Math.PI * ((TUNE.jettyH * 50 - TUNE.from) / dayLen * TUNE.trollLaps % 1)),   // (at jettyH she is on the circle's outer side, toward the jetty)
    { hull: '#7a5434', stripe: '#d8c27e', canvas: '#d9c08a' }),
  spec('fish-middle', 'fishing', circle(mid({ x: RW.x, z: RW.z }, stopOf(1), 0.45), TUNE.troll),
    { hull: '#5d6b4a', stripe: '#e6d9a8', canvas: '#cdb27a' }),
  spec('sail-brightwater-little', 'sailing', lanes(stopOf(0), stopOf(1)),
    { hull: '#8a4a30', stripe: '#e9dcb8', canvas: '#c5683f' }),
  spec('sail-windward-brightwater', 'sailing', lanes(stopOf(2), stopOf(0, 120)),
    { hull: '#34566a', stripe: '#d9b56a', canvas: '#ecdcb0' }),
];

/**
 * Where boat i is at game clock t (s): { x, z, yaw, moving, lap, v }. Pure. yaw is the bow's bearing (x = sin, z = cos: the
 * boat model's rotation.y). `moving` is true by day. At night the boat holds the place the day's last lap ended in (a berth
 * for the sailing boats: whole or half laps are made between 6 and 19 h).
 */
const _a = { x: 0, z: 0 }, _b = { x: 0, z: 0 };
export function boatAt(i, t, out = {}) {
  const B = BOATS[i], tod = ((t % DAY) + DAY) % DAY, day = Math.floor(t / DAY), a = Math.min(Math.max(tod - TUNE.from, 0), dayLen);
  const laps = (day + a / dayLen) * B.laps, s = (laps % 1) * B.path.len;   // (laps are whole or half, so at 19 h a sailing boat is at a berth)
  B.path.at(s, _a); B.path.at(s + 1.5, _b);
  out.x = _a.x; out.z = _a.z; out.yaw = Math.atan2(_b.x - _a.x, _b.z - _a.z);
  out.moving = tod > TUNE.from && tod < TUNE.to; out.lap = laps; out.v = out.moving ? B.laps * B.path.len / dayLen : 0;
  return out;
}

// ---- the far model --------------------------------------------------------------------------------------------------------------
const C = S.C, V3 = THREE.Vector3;
const lerpAt = (Z, Y, z) => { const n = Z.length; if (z <= Z[0]) return Y[0]; for (let i = 1; i < n; i++) if (z <= Z[i]) return Y[i - 1] + (Y[i] - Y[i - 1]) * (z - Z[i - 1]) / (Z[i] - Z[i - 1]); return Y[n - 1]; };
/** A triangle into the builder, wound so its normal points away from `from` (the three materials here are one flat-lit double-sided one). */
function tri(b, p, q, r, col, from) {
  const ux = q.x - p.x, uy = q.y - p.y, uz = q.z - p.z, vx = r.x - p.x, vy = r.y - p.y, vz = r.z - p.z;
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const out = nx * (p.x - from.x) + ny * (p.y - from.y) + nz * (p.z - from.z) >= 0, e = out ? [p, q, r] : [p, r, q];
  for (const v of e) { b.pos.push(v.x, v.y, v.z); b.col.push(col.r, col.g, col.b); b.sway.push(0); }
}
const quad = (b, p, q, r, s, col, from) => { tri(b, p, q, r, col, from); tri(b, q, s, r, col, from); };
const P3 = (x, y, z) => new V3(x, y, z);
/** A thin rod from a to c (the unit cylinder, 7 sides). */
function rod(b, a, c, r, col) {
  const d = new V3().subVectors(c, a), len = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.divideScalar(len));
  b.add(S.unitCyl, new THREE.Matrix4().compose(a, q, new V3(r, len, r)), col);
}

/**
 * The far outrigger: look { hull, stripe, canvas } as hex strings; sail: the cloth up (sailing) or the sprit and boom lashed
 * along the mast (fishing). Boat space as outrigger.js: +z bow, +x port (the float's side), y up, the waterline at y = 0.
 * Returns a THREE.Mesh (one draw call) with userData.triangles.
 */
export function buildFarOutrigger(look = {}, sail = true) {
  const L = O.lines, n = L.Z.length, hullC = C(look.hull || '#7a5434'), stripeC = C(look.stripe || '#d8c27e'), cloth = C(look.canvas || '#d9c08a');
  const wet = hullC.clone().multiplyScalar(0.55), bottom = C('#2b2522'), inner = C(O.inner), timber = C(O.timber), slat = C(O.slats), lash = C(O.lash);
  const b = new S.Builder(3);
  // the hull, lofted through the stations: the sheer, the waterline, the turn of the bilge, the keel
  const st = L.Z.map((z, i) => { const w = L.B[i], t = L.S[i], k = L.K[i]; return { z, pts: [[w, t], [w * 1.02, t * 0.35], [w * 0.8, Math.min(-0.03, k * 0.2)], [w * 0.45, k * 0.75], [0, k]] }; });
  const cols = [stripeC, hullC, wet, bottom];
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j < 4; j++) for (const sx of [1, -1]) {
    const A = st[i], B = st[i + 1], cen = P3(0, 0.15, (A.z + B.z) / 2);
    quad(b, P3(sx * A.pts[j][0], A.pts[j][1], A.z), P3(sx * A.pts[j + 1][0], A.pts[j + 1][1], A.z), P3(sx * B.pts[j][0], B.pts[j][1], B.z), P3(sx * B.pts[j + 1][0], B.pts[j + 1][1], B.z), cols[j], cen);
  }
  { const A = st[0]; for (let j = 0; j < 4; j++) quad(b, P3(A.pts[j][0], A.pts[j][1], A.z), P3(-A.pts[j][0], A.pts[j][1], A.z), P3(A.pts[j + 1][0], A.pts[j + 1][1], A.z), P3(-A.pts[j + 1][0], A.pts[j + 1][1], A.z), cols[j], P3(0, 0.1, 0)); }   // the transom
  for (let i = 0; i + 1 < n; i++) {   // the floor boards, a plank a station
    const A = st[i], B = st[i + 1], f = O.floor, wa = Math.max(0.03, A.pts[2][0] * 0.9), wb = Math.max(0.03, B.pts[2][0] * 0.9);
    quad(b, P3(-wa, f, A.z), P3(wa, f, A.z), P3(-wb, f, B.z), P3(wb, f, B.z), inner, P3(0, -1, (A.z + B.z) / 2));
  }
  // the float on its two booms and the slatted platform between the hull and the float
  const F = O.float; rod(b, P3(F.x, F.y, F.z0), P3(F.x, F.y + F.lift * 0.4, F.z1), F.r, hullC);
  for (const z of O.booms) rod(b, P3(O.boomX[0], 0.58, z), P3(O.boomX[1], 0.58, z), O.boomR, timber);
  S.box(b, (O.plat.x0 + O.plat.x1) / 2, 0.62, (O.booms[0] + O.booms[1]) / 2, O.plat.x1 - O.plat.x0, 0.04, O.booms[1] - O.booms[0], slat);
  // the mast, the boom and the sprit, and the sail on them
  const mz = O.mastZ, base = P3(0, O.floor, mz), top = P3(0, O.mastTop, mz), SL = O.sail, at = (q, x = SL.x) => P3(x, O.boomY + q[0], mz + q[1]);
  rod(b, base, top, 0.045, timber);
  const tack = at(SL.tack), throat = at(SL.throat), peak = at(SL.peak), clew = at(SL.clew), snot = at(SL.snotter, 0.03);
  if (sail) {
    rod(b, tack, clew, 0.03, timber); rod(b, snot, peak, 0.026, timber);
    const rows = 3, cols2 = 3, g = [];   // the cloth: a grid between tack, throat, peak and clew, bellied to starboard (away from the float)
    for (let r = 0; r <= rows; r++) { g.push([]); for (let q = 0; q <= cols2; q++) {
      const s = r / rows, t = q / cols2, lx = tack.clone().lerp(throat, s), ex = clew.clone().lerp(peak, s), p = lx.lerp(ex, t);
      p.x -= 0.28 * Math.sin(Math.PI * t) * Math.sin(Math.PI * Math.min(1, 0.15 + 0.8 * s)); g[r].push(p);
    } }
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols2; q++) quad(b, g[r][q], g[r][q + 1], g[r + 1][q], g[r + 1][q + 1], (q + r) % 2 ? cloth : cloth.clone().multiplyScalar(0.9), P3(1, 2, mz));
  } else {   // lashed: the sprit and boom along the mast, the cloth furled in a roll on the boom
    rod(b, P3(0.1, O.boomY, mz - 1.4), P3(0.1, O.boomY + 0.1, mz + 0.1), 0.03, timber);
    rod(b, P3(0.14, O.boomY + 0.08, mz - 1.2), P3(0.14, O.boomY + 0.08, mz - 0.1), 0.06, cloth);
    rod(b, P3(0.06, O.boomY + 0.25, mz - 1.1), P3(0.04, O.mastTop - 0.4, mz - 0.05), 0.022, timber);
  }
  // the sailor on the helm's thwart, aft: a body and a head; a second forward of the mast in a fishing boat's bows
  const man = (z, col) => { S.box(b, 0, O.seat + 0.28, z, 0.34, 0.5, 0.24, col); S.box(b, 0, O.seat + 0.66, z, 0.2, 0.22, 0.2, C('#a9764f')); };
  man(-2.15, C(sail ? '#3b5f73' : '#a8483a')); if (!sail) man(2.0, C('#4a6b4a'));
  const mesh = new THREE.Mesh(b.geometry(), S.mats().solid2);
  mesh.name = 'far-outrigger'; mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = true;
  mesh.userData.triangles = b.pos.length / 9;
  return mesh;
}

/**
 * The wind on a boat heading `yaw` (the bow's bearing) at v m/s: { twa, awa, aws }. twa and awa are the true and apparent wind's
 * angles off the bow (rad, + from port: the float's side, so the boom goes out to starboard), aws the apparent speed. wind: { dir
 * (blowing toward, rad, as ocean.wind), speed }. Pure.
 */
export function windOn(yaw, v, wind = TUNE.wind, out = {}) {
  const dir = Number.isFinite(wind && wind.dir) ? wind.dir : TUNE.wind.dir, ws = Number.isFinite(wind && wind.speed) ? wind.speed : TUNE.wind.speed;
  let twa = (dir + Math.PI - yaw) % (2 * Math.PI); if (twa > Math.PI) twa -= 2 * Math.PI; if (twa < -Math.PI) twa += 2 * Math.PI;
  const ax = ws * Math.sin(twa), az = ws * Math.cos(twa) + v;
  out.twa = twa; out.awa = Math.atan2(ax, az); out.aws = Math.hypot(ax, az);
  return out;
}

// ---- the system (systems.js installs it with the loader's ctx) ------------------------------------------------------------------
/**
 * install(ctx) -> { update(dt), hide(on), dispose(), boats, at(i, t) }. ctx (all optional): scene, camera, state (the game clock:
 * state.g.day and time), clock ({ t }), ocean (heightAt, wind), boatKit (boatkit.js: the full model up close; without it every
 * boat is the far model). Without a scene it only answers where the boats are.
 *   boats   [{ id, kind, x, z, yaw, moving, built, visible, near, nearBuilt }]   (tests)
 *   nearOf(i)   boat i's full model from the kit (or null)                         (tests)
 */
export function installBoats(ctx = {}) {
  const { scene = null, camera = null, state = null, ocean = null } = ctx;
  const kit = ctx.boatKit && typeof ctx.boatKit.build === 'function' ? ctx.boatKit : null;
  let tNow = 0, hidden = false, disposed = false;
  const clockT = () => (state && state.g && Number.isFinite(state.g.day) && Number.isFinite(state.g.time) ? (sharedDay(ctx.net, state.g.day, state.g.time, DAY) - 1) * DAY + state.g.time
    : ctx.clock && Number.isFinite(ctx.clock.t) ? ctx.clock.t : tNow);
  const boats = BOATS.map((B, i) => ({ B, i, ride: createRide('outrigger', 3.7, 1.2), x: 0, z: 0, yaw: 0, moving: false, up: null, down: null, shown: null, visible: false, w: {}, d: 1e9, near: null, noNear: false, nearOn: false }));
  const order = boats.slice(), wo = {};
  const group = scene ? new THREE.Group() : null;
  if (group) { group.name = 'coral-village-boats'; scene.add(group); }
  const need = (V) => (V.B.kind === 'sailing' ? [['up', true], ['down', false]] : [['down', false]]).find(([k]) => !V[k]);
  function build(V, key, sail) { const m = buildFarOutrigger(V.B.look, sail); m.name = `far-outrigger-${V.B.id}-${key}`; m.visible = false; group.add(m); V[key] = m; }
  let nearRest = 0;   // frames to wait after a full model is finished before the next one starts
  function buildNear(V, ms) {   // about ms of boat V's full model (the whole model with a kit that has no start)
    try {
      if (typeof kit.start !== 'function') V.near = kit.build('outrigger', { ...V.B.look, name: '' });
      else {   // her hull model, then her fitting out, in slices (boatkit.js start)
        if (!V.job) V.job = kit.start('outrigger', { ...V.B.look, name: '' });
        const b = V.job ? V.job.step(ms) : null;
        if (V.job && !b) return;
        V.job = null; V.near = b;
      }
    } catch (e) { V.job = null; V.near = null; console.warn(`A village outrigger's full model could not be built (${e.message})`); }
    nearRest = 1;
    if (!V.near) { V.noNear = true; return; }
    V.near.root.name = `near-outrigger-${V.B.id}`; V.near.show(false); group.add(V.near.root);
  }
  function update(dt = 0) {
    if (disposed) return;
    tNow += dt;
    const t = clockT(), cam = camera ? camera.position : null;
    for (const V of boats) { const w = boatAt(V.i, t, V.w); V.x = w.x; V.z = w.z; V.yaw = w.yaw; V.moving = w.moving; V.d = cam ? Math.hypot(cam.x - V.x, cam.z - V.z) : 1e9; }
    if (!hidden && group && cam && Math.hypot(cam.x - RW.x, cam.z - RW.z) < TUNE.buildR) {   // one mesh a frame: the far ones first, then a full model near the camera
      let job = null;
      for (const V of boats) { const k = need(V); if (k) { job = { d: Math.max(0, V.d - 150), fn: () => build(V, k[0], k[1]) }; break; } }
      if (!job && kit) {   // a full model already begun goes on first; else, after a rest frame, the first boat within prebuild
        const V = boats.find((q) => q.job) || (nearRest > 0 ? (nearRest--, null) : boats.find((q) => !q.near && !q.noNear && q.d < TUNE.prebuild));
        if (V) job = { d: V.d, fn: (ms) => buildNear(V, ms), own: 3 };
      }
      if (job) frameBudget.run('coral-boats', job.own || 0.5, job.fn, { d: job.d });
    }
    // the nearest boats with a full model, at most nearMax of them, are shown full; the rest far
    order.sort((a, b) => a.d - b.d);
    let nNear = 0;
    for (const V of order) {
      const want = !hidden && !!V.near && nNear < TUNE.nearMax && V.d < (V.nearOn ? TUNE.nearOut : TUNE.nearIn);
      if (want) nNear++;
      V.nearOn = want;
    }
    const wt = ctx.clock && Number.isFinite(ctx.clock.t) ? ctx.clock.t : t, wind = ocean && ocean.wind ? ocean.wind : TUNE.wind;
    for (const V of boats) {
      V.visible = !hidden && (cam ? V.d : 0) < TUNE.drawR;
      // the sailing boats sail by day with the cloth up and lie with it down at night; fishing boats lie as built
      const sailUp = V.B.kind === 'sailing' && V.moving, want = V.nearOn ? null : sailUp ? V.up : V.down;
      for (const m of [V.up, V.down]) if (m) m.visible = V.visible && m === want;
      if (V.near) V.near.show(V.visible && V.nearOn);
      const obj = V.nearOn ? V.near.root : want;
      if (!V.visible || !obj) { V.ride.reset(); continue; }
      const a = windOn(V.yaw, V.w.v, wind, wo), q = V.ride.step(dt, ocean, wt, V.x, V.z, V.yaw, sailUp ? leanOf(a.awa, a.aws, V.w.v) : 0, V.nearOn ? V.near.root : null), ph = wt * 0.9 + V.i * 1.7;   // she rides the water (boatride.js)
      obj.position.set(V.x, q.y + TUNE.bob * 0.3 * Math.sin(ph) - 0.05, V.z);
      obj.rotation.set(0.006 * Math.sin(ph * 0.8) - q.pitch, V.yaw, 0.012 * Math.sin(ph * 0.6) + q.roll, 'YXZ');
      if (V.nearOn) { V.near.set({ dt, t: wt, awa: a.awa, aws: a.aws, hoist: sailUp ? 1 : 0, d: V.d }); }
    }
  }
  function hide(on = true) { hidden = !!on; for (const V of boats) { for (const m of [V.up, V.down]) if (m) m.visible = false; if (V.near) V.near.show(false); V.nearOn = false; } }
  function dispose() {
    if (disposed) return; disposed = true;
    for (const V of boats) { V.job = null; if (V.near) { V.near.dispose(); V.near = null; } }
    if (group) { for (const V of boats) for (const m of [V.up, V.down]) if (m) m.geometry.dispose(); scene.remove(group); }   // (the material is shore.js's, shared)
  }
  return {
    update, hide, dispose, at: (i, t, out) => boatAt(i, t, out), nearOf: (i) => (boats[i] && boats[i].near) || null,
    get boats() { return boats.map((V) => ({ id: V.B.id, kind: V.B.kind, x: V.x, z: V.z, yaw: V.yaw, moving: V.moving, built: !!(V.up || V.down), visible: V.visible, near: V.nearOn, nearBuilt: !!V.near })); },
  };
}

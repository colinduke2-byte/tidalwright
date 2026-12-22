// Tidewright: Ravenhithe's boats (Phase 13 task 2.7; docs/PHASE13.md section 7). Four fjord boats work the water off the town:
//   fish-quay    trolls a slow circle off the quay, by day (5 to 19 h)
//   fish-reach   trolls a wider circle up the fjord from the town, by day
//   row-quay     rows a small loop along the town shore from the quay (8 to 17 h), but only on a calm day; on a rough day she lies at
//                her berth by the quay. (Calm is a function of the day number alone, calmDay below: every player agrees.)
//   sail-skerries  sails between the town and the Skerries, a leg a day: quay to the night stop off the mouth, to the Skerries, and back
//                (a four-day round: she lies at the quay, off the mouth, at the Skerries, off the mouth). 5 to 19 h.
// By day two to four are under way (the two fishing boats always; the sailing boat always; the rower when it is calm). At night every
// boat lies where her day ended with her sail down.
//
// Where they are is a pure function of the game clock (boatAt: the clock in seconds, (day - 1) * 1200 + time as coral boats.js and
// traders.js), so every player in a co-op game sees them in the same place; nothing is random at run time and nothing is sent.
//
// Water (tests/region/north-boats.mjs checks every point over eight days): a path keeps to the water of the fjord's town side and
// channel, 4 m or more over a 12 m ring, 45 m or more off the waterline, 150 m off every skerry, and inside the fjord stays within the
// first 4.5 km from the mouth, so the pack ice (the inner 2 km, tasks 2.2 and 3.3) and the Ice Wall's fallen blocks are far off. The
// bergs drift down the centre of the fjord (task 2.2): only the sailing boat crosses it, and a berg touching a boat only wears her.
//
// The package's `boats` (BOATS, first below) is data: [{ id, tier: 'fjordboat', doing: 'fish' | 'row' | 'sail', hours: [from, to],
// path: [{ x, z }], closed, ... }]. The rest of the file is the system (systems.js installs it): the cheap far model (one vertex-
// coloured mesh a boat) and, up close, the full fjord boat from the page's boat kit (ctx.boatKit: boatkit.js), built through the
// frame-build ledger ('north-boats'): one step a frame (her hull model in the kit's fine steps, then her fitting out: task 3.6 split
// the hull model, which cost 30 to 120 ms in one frame), a rest frame after each finished boat so two full models are never built in
// frames next to each other, and only for a boat within TUNE.prebuild.
import * as THREE from 'three';
import * as S from '../../shore.js';
import { frameBudget } from '../../lod.js';
import { createRide, leanOf } from '../../boatride.js';   // how they ride the sea
import { FJORDBOAT as O } from '../../fjordboat.js';
import { FJORD, SKERRIES, ISLANDS } from './layout.js';
import { sharedDay } from '../../net.js';   // Phase 13 (3.5): a co-op guest reads the clock on the host's day

export const DAY = 1200;   // s in a game day (state.js DAY_SECONDS)
export const TUNE = {
  fishV: 1.0,                     // m/s: about what a trolling boat makes
  rowV: 1.5,                      // m/s: a boat rowed easily
  sailLeg: [0, 1, 2, 1],          // the four-day round, by stop (0 the quay, 1 off the mouth, 2 the Skerries): day d runs leg d mod 4
  calm: 0.7,                      // the share of days calm enough to row
  drawR: 5000,                    // m from the camera: drawn within this
  buildR: 4500,                   // m from the camera: a boat's far model is built (one a frame) within this
  bob: 0.06,                      // m: how far a boat rides up and down
  nearIn: 150, nearOut: 170,      // m from the camera: the full model inside nearIn, the far one again past nearOut
  nearMax: 2,                     // full models shown at once (the nearest boats)
  prebuild: 300,                  // m: a boat's full model is built (once, through the ledger) when she comes this close
  wind: { dir: 1.84, speed: 7 },  // the wind when the ctx has no ocean.wind (blowing toward, rad; m/s): the prevailing west-south-west
};

// ---- the places, from the fjord's and the skerries' plans (layout.js), never as copied numbers ------------------------------------
const SIDE = FJORD.town.side, TS = ISLANDS.find((I) => I.kind === 'fjordland').town.s;   // the town's shore and its s up the fjord (layout.js)
/** A point s up the fjord and g metres out from the town's waterline. */
const shore = (s, g) => { const p = FJORD.at(s, SIDE * (FJORD.halfW(s) - g)); return { x: p.x, z: p.z }; };
const mid = (s) => { const p = FJORD.at(s, 0); return { x: p.x, z: p.z }; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** A circle of r metres round c as a closed polygon of n points (a0: where the boat starts). */
function circle(c, r, n = 36, a0 = 0) { return Array.from({ length: n }, (_, k) => { const a = a0 + (k / n) * 2 * Math.PI; return { x: c.x + Math.sin(a) * r, z: c.z + Math.cos(a) * r }; }); }
/** A closed polygon with its corners cut by a quadratic curve of reach `cut`. */
function rounded(pts, cut) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n], c = pts[i], q = pts[(i + 1) % n];
    const d1 = dist(p, c), d2 = dist(q, c), k = Math.min(cut, d1 / 2.2, d2 / 2.2);
    const a = { x: c.x + (p.x - c.x) / d1 * k, z: c.z + (p.z - c.z) / d1 * k }, b = { x: c.x + (q.x - c.x) / d2 * k, z: c.z + (q.z - c.z) / d2 * k };
    for (let j = 0; j <= 6; j++) { const t = j / 6, u = 1 - t; out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, z: u * u * a.z + 2 * u * t * c.z + t * t * b.z }); }
  }
  return out;
}

const QUAY = shore(TS - 80, 150);                 // the sailing boat's berth in the anchorage, off the quay
const FISH_Q = shore(TS + 150, 165);              // the circle off the quay's upfjord end
const FISH_R = shore(TS + 1000, 230);             // the wider circle up the fjord
const ROW = rounded([shore(TS - 140, 50), shore(TS + 20, 50), shore(TS + 20, 100), shore(TS - 140, 100)], 24);   // her lane: out and back along the shore
const SK = SKERRIES.sound;
const toMouth = { x: (FJORD.M.x - SK.x) / dist(FJORD.M, SK), z: (FJORD.M.z - SK.z) / dist(FJORD.M, SK) };   // from the Skerries toward the mouth
const AT_SK = { x: SK.x + toMouth.x * 1150, z: SK.z + toMouth.z * 1150 };   // her stop off the Skerries: 1150 m out, clear of the rocks
const ROUTE = [QUAY, shore(TS - 400, 260), mid(450), FJORD.at(150, 0), FJORD.at(-300, 0)].map((p) => ({ x: p.x, z: p.z }));
{ const last = ROUTE[ROUTE.length - 1]; for (const f of [0.25, 0.5, 0.75, 1]) ROUTE.push({ x: last.x + (AT_SK.x - last.x) * f, z: last.z + (AT_SK.z - last.z) * f }); }

/** The four boats. `path` is the polyline (closed: a loop; else an open route). hours: the day's window. `look`: hull, stripe, canvas. */
export const BOATS = [
  { id: 'fish-quay', tier: 'fjordboat', doing: 'fish', hours: [5, 19], path: circle(FISH_Q, 55), closed: true, look: { hull: '#6d4a33', stripe: '#a8483a', canvas: '#cfc3a6' } },
  { id: 'fish-reach', tier: 'fjordboat', doing: 'fish', hours: [5, 19], path: circle(FISH_R, 80, 40, 2.2), closed: true, look: { hull: '#4e5f66', stripe: '#a8483a', canvas: '#d8cdb5' } },
  { id: 'row-quay', tier: 'fjordboat', doing: 'row', hours: [8, 17], path: ROW, closed: true, look: { hull: '#73513a', stripe: '#b35a3a', canvas: '#cfc3a6' } },
  { id: 'sail-skerries', tier: 'fjordboat', doing: 'sail', hours: [5, 19], path: ROUTE, closed: false, look: { hull: '#3f5a66', stripe: '#a8483a', canvas: '#e2d6b8' } },
];

// ---- paths: { len, at(s, out) } and where each boat is ---------------------------------------------------------------------------
function pathOf(B) {
  const pts = B.closed ? B.path.concat([B.path[0]]) : B.path, cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  const len = cum[pts.length - 1];
  return { len, cum, at(s, o) {
    s = B.closed ? ((s % len) + len) % len : Math.min(Math.max(s, 0), len);
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const a = pts[lo], b = pts[lo + 1], f = (s - cum[lo]) / Math.max(1e-6, cum[lo + 1] - cum[lo]);
    o.x = a.x + (b.x - a.x) * f; o.z = a.z + (b.z - a.z) * f; return o;
  } };
}
const PATHS = BOATS.map(pathOf);
// the sailing boat's three stops, as metres along her route: the quay, the night stop half way (off the mouth, in the open sea), the Skerries
const SAIL_STOPS = [0, PATHS[3].len / 2, PATHS[3].len];
/** The laps a boat makes in her day's window: whole, at about her speed. */
const windowS = (B) => (B.hours[1] - B.hours[0]) * 50;
const LAPS = BOATS.map((B, i) => (B.closed ? Math.max(1, Math.round((B.doing === 'row' ? TUNE.rowV : TUNE.fishV) * windowS(B) / PATHS[i].len)) : 0));
/** Whether day number `day` (the game day, from 1) is calm enough to row: a pure hash of the day, so every player agrees. */
export function calmDay(day) { const x = Math.sin(day * 12.9898 + 4.1414) * 43758.5453; return x - Math.floor(x) < TUNE.calm; }

/**
 * Where boat i is at game clock t (s): { x, z, yaw, moving, lap, v }. Pure. yaw is the bow's bearing (x = sin, z = cos: the boat
 * model's rotation.y). `moving` is true inside the boat's hours (for the rower: on a calm day). Before her morning window she holds
 * the place and heading her last day ended in.
 */
const _a = { x: 0, z: 0 }, _b = { x: 0, z: 0 };
export function boatAt(i, t, out = {}) {
  const B = BOATS[i], P = PATHS[i], tod = ((t % DAY) + DAY) % DAY, from = B.hours[0] * 50, to = B.hours[1] * 50, W = to - from;
  let day = Math.floor(t / DAY), a = Math.min(Math.max(tod - from, 0), W) / W;
  if (tod < from) { day -= 1; a = 1; }   // before dawn: still where yesterday ended
  const gameDay = day + 1, working = B.doing !== 'row' || calmDay(gameDay);
  let s, dir = 1;
  if (B.doing === 'sail') {
    const leg = (((day % 4) + 4) % 4), from_ = SAIL_STOPS[TUNE.sailLeg[leg]], to_ = SAIL_STOPS[TUNE.sailLeg[(leg + 1) % 4]];
    s = from_ + (to_ - from_) * a; dir = to_ >= from_ ? 1 : -1;
  } else s = working ? ((day * LAPS[i] + a * LAPS[i]) % 1) * P.len : 0;
  P.at(s, _a); P.at(s + dir * 1.5, _b);
  out.x = _a.x; out.z = _a.z; out.yaw = Math.atan2(_b.x - _a.x, _b.z - _a.z);
  out.moving = working && tod > from && tod < to; out.lap = day + a;
  out.v = !out.moving ? 0 : B.doing === 'sail' ? Math.abs(SAIL_STOPS[TUNE.sailLeg[(((day % 4) + 4) % 4 + 1) % 4]] - SAIL_STOPS[TUNE.sailLeg[(((day % 4) + 4) % 4)]]) / W : LAPS[i] * P.len / W;
  return out;
}

// ---- the far model --------------------------------------------------------------------------------------------------------------
const C = S.C, V3 = THREE.Vector3;
/** A triangle into the builder, wound so its normal points away from `from` (the shore kit's solid2 material is double-sided and flat-lit). */
function tri(b, p, q, r, col, from) {
  const ux = q.x - p.x, uy = q.y - p.y, uz = q.z - p.z, vx = r.x - p.x, vy = r.y - p.y, vz = r.z - p.z;
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const out = nx * (p.x - from.x) + ny * (p.y - from.y) + nz * (p.z - from.z) >= 0, e = out ? [p, q, r] : [p, r, q];
  for (const v of e) { b.pos.push(v.x, v.y, v.z); b.col.push(col.r, col.g, col.b); b.sway.push(0); }
}
const quad = (b, p, q, r, s, col, from) => { tri(b, p, q, r, col, from); tri(b, q, s, r, col, from); };
const P3 = (x, y, z) => new V3(x, y, z);
function rod(b, a, c, r, col) {
  const d = new V3().subVectors(c, a), len = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.divideScalar(len));
  b.add(S.unitCyl, new THREE.Matrix4().compose(a, q, new V3(r, len, r)), col);
}

/**
 * The far fjord boat: look { hull, stripe, canvas } as hex strings; rig: 'sail' (the square sail set on its yard), 'stowed' (the yard
 * lowered along the boat, the cloth furled on it) or 'oars' (stowed, with the three pairs of oars out, for the rower). Boat space as
 * fjordboat.js: +z bow, +x port, y up, the waterline at y = 0. Returns a THREE.Mesh (one draw call) with userData.triangles.
 */
export function buildFarFjordBoat(look = {}, rig = 'sail') {
  const L = O.lines, n = L.Z.length, hullC = C(look.hull || '#6d4a33'), stripeC = C(look.stripe || '#a8483a'), cloth = C(look.canvas || '#d8cdb5');
  const wet = hullC.clone().multiplyScalar(0.55), bottom = C('#2b2522'), inner = C(O.inner), timber = C(O.timber), tar = C(O.tar);
  const b = new S.Builder(3);
  // the hull, lofted through the stations: the sheer strake, the waterline, the turn of the bilge, the keel
  const st = L.Z.map((z, i) => { const w = L.B[i], t = L.S[i], k = L.K[i]; return { z, pts: [[w, t], [w * 1.02, t * 0.35], [w * 0.8, Math.min(-0.03, k * 0.2)], [w * 0.45, k * 0.75], [0, k]] }; });
  const cols = [stripeC, hullC, wet, bottom];
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j < 4; j++) for (const sx of [1, -1]) {
    const A = st[i], B = st[i + 1], cen = P3(0, 0.15, (A.z + B.z) / 2);
    quad(b, P3(sx * A.pts[j][0], A.pts[j][1], A.z), P3(sx * A.pts[j + 1][0], A.pts[j + 1][1], A.z), P3(sx * B.pts[j][0], B.pts[j][1], B.z), P3(sx * B.pts[j + 1][0], B.pts[j + 1][1], B.z), cols[j], cen);
  }
  for (let i = 0; i + 1 < n; i++) {   // the floor boards, a plank a station
    const A = st[i], B = st[i + 1], wa = Math.max(0.03, A.pts[2][0] * 0.9), wb = Math.max(0.03, B.pts[2][0] * 0.9);
    quad(b, P3(-wa, O.floor, A.z), P3(wa, O.floor, A.z), P3(-wb, O.floor, B.z), P3(wb, O.floor, B.z), inner, P3(0, -1, (A.z + B.z) / 2));
  }
  { const A = st[0]; for (let j = 0; j < 4; j++) quad(b, P3(A.pts[j][0], A.pts[j][1], A.z), P3(-A.pts[j][0], A.pts[j][1], A.z), P3(A.pts[j + 1][0], A.pts[j + 1][1], A.z), P3(-A.pts[j + 1][0], A.pts[j + 1][1], A.z), cols[j], P3(0, 0.1, 0)); }   // the transom
  // the stem and the sternpost, rising over the sheer
  rod(b, P3(0, L.S[n - 1], L.Z[n - 1]), P3(0, L.S[n - 1] + O.stem.up, L.Z[n - 1] + O.stem.curl), 0.04, timber);
  rod(b, P3(0, L.S[0], L.Z[0]), P3(0, L.S[0] + O.stern.up, L.Z[0] - O.stern.curl), 0.04, timber);
  // the cuddy forward (a box under an arched roof) and the fish well's lid amidships
  S.box(b, 0, (O.cuddy.rise + 0.7) / 2 + 0.25, (O.cuddy.z0 + O.cuddy.z1) / 2, 1.1, O.cuddy.rise + 0.1, O.cuddy.z1 - O.cuddy.z0, C(O.roof));
  S.box(b, 0, O.well.top - 0.03, (O.well.z0 + O.well.z1) / 2, O.well.w * 2, 0.06, O.well.z1 - O.well.z0, timber);
  // the mast and its rig
  const mz = O.mastZ, base = P3(0, O.floor, mz), top = P3(0, O.mastTop, mz), sq = O.sq, yardY = sq.footY + sq.drop;
  rod(b, base, top, 0.05, timber);
  if (rig === 'sail') {
    rod(b, P3(-sq.head - 0.2, yardY, mz + sq.off), P3(sq.head + 0.2, yardY, mz + sq.off), sq.yardR, timber);
    const g = [];   // the cloth: a grid from the yard to the foot, belled forward
    for (let r = 0; r <= 3; r++) { g.push([]); for (let q = 0; q <= 3; q++) {
      const s = r / 3, t = q / 3 * 2 - 1, w = sq.head + (sq.foot - sq.head) * s;
      g[r].push(P3(t * w, yardY - sq.drop * s, mz + sq.off + 0.42 * Math.sin(Math.PI * (q / 3)) * Math.sin(Math.PI * Math.min(1, 0.2 + 0.8 * s)))); } }
    for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) quad(b, g[r][q], g[r][q + 1], g[r + 1][q], g[r + 1][q + 1], (q + r) % 2 ? cloth : cloth.clone().multiplyScalar(0.92), P3(0, yardY - 2, mz - 3));
  } else {   // the yard lowered fore and aft along the boat (sq.stow high), the cloth furled on it
    rod(b, P3(0.14, sq.stow, mz - 2.5), P3(0.14, sq.stow + 0.15, mz + 2.4), sq.yardR, timber);
    rod(b, P3(0.14, sq.stow + 0.05, mz - 2.3), P3(0.14, sq.stow + 0.12, mz + 2.2), 0.1, cloth);
  }
  if (rig === 'oars') for (const at of O.locks.at) for (const sx of [1, -1]) {   // three pairs, blades in the water
    const lk = P3(sx * O.locks.x, O.locks.y, at.z), tip = P3(sx * (O.locks.x + O.locks.len * 0.92), -0.05, at.z - 0.5), han = P3(sx * (O.locks.x - 0.5), O.locks.y + 0.35, at.z + 0.35);
    rod(b, han, tip, 0.03, tar); quad(b, P3(tip.x - 0.04 * sx, tip.y, tip.z - 0.3), P3(tip.x + 0.04 * sx, tip.y, tip.z - 0.3), P3(tip.x - 0.04 * sx, tip.y, tip.z + 0.05), P3(tip.x + 0.04 * sx, tip.y, tip.z + 0.05), timber, P3(tip.x, 5, tip.z)); void lk;
  }
  // the helmsman aft and, in the fishing boat, a second in the bows
  const man = (z, col) => { S.box(b, 0, O.seat + 0.28, z, 0.36, 0.5, 0.26, col); S.box(b, 0, O.seat + 0.66, z, 0.2, 0.22, 0.2, C('#a9764f')); };
  man(-2.15, C(rig === 'sail' ? '#3b5f73' : '#a8483a')); if (rig !== 'sail') man(O.thwarts[1], C('#4a6b4a'));
  const mesh = new THREE.Mesh(b.geometry(), S.mats().solid2);
  mesh.name = 'far-fjordboat'; mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = true;
  mesh.userData.triangles = b.pos.length / 9;
  return mesh;
}

/**
 * The wind on a boat heading `yaw` at v m/s: { twa, awa, aws }. twa and awa are the true and apparent wind's angles off the bow
 * (rad, + from port), aws the apparent speed. wind: { dir (blowing toward, rad, as ocean.wind), speed }. Pure.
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
 * installBoats(ctx) -> { update(dt), hide(on), dispose(), at(i, t), nearOf(i), boats }. ctx (all optional): scene, camera, state
 * (the game clock: state.g.day and time), clock ({ t }), ocean (heightAt, wind), boatKit (boatkit.js: the full fjord boat up close;
 * without it every boat is the far model). Without a scene it only answers where the boats are.
 *   boats   [{ id, doing, x, z, yaw, moving, built, visible, near, nearBuilt }]   (tests)
 */
export function installBoats(ctx = {}) {
  const { scene = null, camera = null, state = null, ocean = null } = ctx;
  const kit = ctx.boatKit && typeof ctx.boatKit.build === 'function' ? ctx.boatKit : null;
  let tNow = 0, hidden = false, disposed = false;
  const clockT = () => (state && state.g && Number.isFinite(state.g.day) && Number.isFinite(state.g.time) ? (sharedDay(ctx.net, state.g.day, state.g.time, DAY) - 1) * DAY + state.g.time
    : ctx.clock && Number.isFinite(ctx.clock.t) ? ctx.clock.t : tNow);
  const boats = BOATS.map((B, i) => ({ B, i, ride: createRide('fjordboat', 4.2, 1.0), x: 0, z: 0, yaw: 0, moving: false, far: {}, shown: null, visible: false, w: {}, d: 1e9, near: null, noNear: false, nearOn: false, job: null }));
  const order = boats.slice(), wo = {};
  const group = scene ? new THREE.Group() : null;
  if (group) { group.name = 'north-town-boats'; scene.add(group); }
  // the rigs a boat is drawn in far: the sailing boat under sail by day and stowed at night, the rower with her oars out (stowed when she lies), the fishers stowed
  const rigsOf = (B) => (B.doing === 'sail' ? ['sail', 'stowed'] : B.doing === 'row' ? ['oars', 'stowed'] : ['stowed']);
  const need = (V) => rigsOf(V.B).find((r) => !V.far[r]);
  function build(V, rig) { const m = buildFarFjordBoat(V.B.look, rig); m.name = `far-fjordboat-${V.B.id}-${rig}`; m.visible = false; group.add(m); V.far[rig] = m; }
  const rigNow = (V) => (V.B.doing === 'sail' && V.moving ? 'sail' : V.B.doing === 'row' && V.moving ? 'oars' : 'stowed');
  let nearRest = 0;   // frames to wait after a full model is finished before the next one starts
  function buildNear(V) {   // one step of boat V's full model (the whole model with a kit that has no start)
    try {
      if (typeof kit.start !== 'function') V.near = kit.build('fjordboat', { ...V.B.look, name: '' });
      else {   // her hull model in small steps (the kit's fine steps, task 3.6), then her fitting out, which returns her
        if (!V.job) V.job = kit.start('fjordboat', { ...V.B.look, name: '' }, { fine: true });
        const b = V.job ? V.job.step() : null;
        if (V.job && !b) return;
        V.job = null; V.near = b;
      }
    } catch (e) { V.job = null; V.near = null; console.warn(`A fjord boat's full model could not be built (${e.message})`); }
    nearRest = 1;
    if (!V.near) { V.noNear = true; return; }
    V.near.root.name = `near-fjordboat-${V.B.id}`; V.near.show(false); group.add(V.near.root);
  }
  function update(dt = 0) {
    if (disposed) return;
    tNow += dt;
    const t = clockT(), cam = camera ? camera.position : null;
    for (const V of boats) { const w = boatAt(V.i, t, V.w); V.x = w.x; V.z = w.z; V.yaw = w.yaw; V.moving = w.moving; V.d = cam ? Math.hypot(cam.x - V.x, cam.z - V.z) : 1e9; }
    if (!hidden && group && cam) {   // one mesh a frame: the far ones first (nearest first), then a full model near the camera
      let job = null;
      const nearest = boats.filter((V) => V.d < TUNE.buildR && need(V)).sort((a, b) => a.d - b.d)[0];
      if (nearest) job = { d: nearest.d, fn: () => build(nearest, need(nearest)) };
      if (!job && kit) {   // a full model already begun goes on first; else, after a rest frame, the first boat within prebuild
        const V = boats.find((q) => q.job) || (nearRest > 0 ? (nearRest--, null) : boats.find((q) => !q.near && !q.noNear && q.d < TUNE.prebuild));
        if (V) job = { d: V.d, fn: () => buildNear(V), own: 6 };
      }
      if (job) frameBudget.run('north-boats', job.own || 0.5, job.fn, { d: job.d });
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
      const sailUp = V.B.doing === 'sail' && V.moving, want = V.nearOn ? null : V.far[rigNow(V)] || V.far.stowed;
      for (const m of Object.values(V.far)) m.visible = V.visible && m === want;
      if (V.near) V.near.show(V.visible && V.nearOn);
      const obj = V.nearOn ? V.near.root : want;
      if (!V.visible || !obj) { V.ride.reset(); continue; }
      const a = windOn(V.yaw, V.w.v, wind, wo), q = V.ride.step(dt, ocean, wt, V.x, V.z, V.yaw, sailUp ? leanOf(a.awa, a.aws, V.w.v) : 0, V.nearOn ? V.near.root : null), ph = wt * 0.8 + V.i * 1.7;   // she rides the water (boatride.js)
      obj.position.set(V.x, q.y + TUNE.bob * 0.3 * Math.sin(ph) - 0.05, V.z);
      obj.rotation.set(0.006 * Math.sin(ph * 0.8) - q.pitch, V.yaw, 0.012 * Math.sin(ph * 0.6) + q.roll, 'YXZ');
      if (V.nearOn) { V.near.set({ dt, t: wt, awa: a.awa, aws: a.aws, hoist: sailUp ? 1 : 0, d: V.d }); }
    }
  }
  function hide(on = true) { hidden = !!on; for (const V of boats) { for (const m of Object.values(V.far)) m.visible = false; if (V.near) V.near.show(false); V.nearOn = false; } }
  function dispose() {
    if (disposed) return; disposed = true;
    for (const V of boats) { V.job = null; if (V.near) { V.near.dispose(); V.near = null; } }
    if (group) { for (const V of boats) for (const m of Object.values(V.far)) m.geometry.dispose(); scene.remove(group); }   // (the material is shore.js's, shared)
  }
  return {
    update, hide, dispose, at: (i, t, out) => boatAt(i, t, out), nearOf: (i) => (boats[i] && boats[i].near) || null,
    get boats() { return boats.map((V) => ({ id: V.B.id, doing: V.B.doing, x: V.x, z: V.z, yaw: V.yaw, moving: V.moving, built: Object.keys(V.far).length > 0, visible: V.visible, near: V.nearOn, nearBuilt: !!V.near })); },
  };
}

// Tidewright avoid: animals steer round each other, boats, the diver and the sea floor instead of passing through them.
//   createAvoid({ scene, camera, world, ocean, boat, player, yard }) -> avoid
//     avoid.update(dt, t)     once per frame, AFTER every system that moves animals (it runs last in step())
//     avoid.enabled           false = off (tests compare before and after); also ?noavoid=1 on the page
//     avoid.stats             { ms, big, fish, shown, pushed, urgent, safe, fixed, scaled }  last frame
//
// How it works. Each animal system keeps simulating exactly as before (scripted whale lines, orbits, schools, sharks: their
// own paths, hit tests and random numbers are untouched, so a co-op guest still replays the host's encounter). This module
// then reads the instance matrices of the animal meshes that those systems wrote this frame, and moves each animal a little:
//   - every animal gets a smooth OFFSET from its scripted position (a spring with a speed limit and an acceleration limit per
//     size class), so a whale banks slowly and early, a dolphin quickly, a fish at once; nothing ever jumps;
//   - the offset is steered by what the animal's capsule (from its real model size) would hit in the next few seconds if it
//     kept going: other animals, the boat's hull box, her anchor chain, the diver, the sea floor and rocks. Head-on threats
//     become a sideways swerve (the side is remembered), side threats push away, the sea floor pushes up;
//   - the displayed heading follows the displaced path with its own turn-rate limit;
//   - if steering is not enough the same spring just gets a higher speed and acceleration limit (a last-resort push eased
//     over about a second), never a teleport;
//   - the offset relaxes back to the scripted path when nothing is in the way, and never lifts a submerged animal through the
//     surface (a whale that surfaces on purpose does so by its own script);
//   - last, safe() projects each animal out of the hull planform (past her side), off the chain, off the floor and the surface,
//     and off animals already drawn, then scales its offset back if it is still deeper into anything than its script put it.
//     Big animals are finished largest first. So avoid never draws an animal worse than its script, only the same or better.
// Co-op: this is a render-side layer. It reads local poses (identical scripts on host and guest, boats from the synced puppet)
// and writes only matrices, so the host's and guests' simulations stay the same and each client steers round what it sees.
// Cost: only animals within BIG_R / FISH_R of the camera are touched; spatial hashes, no allocation per frame.
import { TIERS } from './shipyard.js';
import { onShift, shiftArray } from './origin.js';   // Phase 11: the moving origin (places here are local metres)
import { floorGrid } from './lifefloor.js';
import { groundDirtySince } from './terrain.js';   // P2-02/06: a ground mod clears the kept floor cells
import { REGION } from './region.js';
import { NUM } from './regs.js';

// Steering's floor memo (perf review 2, P2-06): the floor at the centre of a 0.5 m cell, looked up once and kept across frames
// (the floor at a cell centre is the same number next frame). It is forgotten when the ground can have changed: a ground mod
// anywhere (terrain.js groundModsChanged), a region change, the world's groundAt being swapped, an origin shift (the caller
// calls clear) and above CAP cells. tests/avoid/floor-memo-node.mjs checks it against fresh lookups with Object.is.
//   const M = floorMemo(world, ground)   M.q(x, z) the floor at the centre of (x, z)'s cell;  M.frame() once a frame;  M.clear()
export function floorMemo(world, ground, CAP = 60000) {
  // (a table of our own, the place in it by the cell's two numbers: a Map took a number object for its key and handed back another, at every look)
  let bits = 1; while ((1 << bits) < CAP * 2) bits++;
  const M = 1 << bits, kx = new Int32Array(M), kz = new Int32Array(M), used = new Uint8Array(M), h = new Float64Array(M); let size = 0;
  let seq = groundDirtySince(Infinity).seq, region = REGION.pkg.atlas, fn = world?.groundAt;
  const S = { hits: 0, misses: 0, clears: 0 };
  const clear = () => { if (size) { S.clears++; used.fill(0); size = 0; } };
  const qIn = () => {
    const ix = Math.floor(NUM[0] * 2), iz = Math.floor(NUM[1] * 2); let s = (Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663)) & (M - 1);
    while (used[s] === 1 && (kx[s] !== ix || kz[s] !== iz)) s = (s + 1) & (M - 1);
    if (used[s] === 0) { if (size > CAP * 1.5) { clear(); s = (Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663)) & (M - 1); } const g = ground((ix + 0.5) / 2, (iz + 0.5) / 2); used[s] = 1; kx[s] = ix; kz[s] = iz; h[s] = g; size++; S.misses++; } else S.hits++;
    NUM[0] = h[s];
  };
  return {
    stats: S, get size() { return size; }, clear, qIn,   // (qIn: the place, and the answer, in NUM: regs.js)
    frame() {
      const g = groundDirtySince(seq).seq;
      if (g !== seq || REGION.pkg.atlas !== region || world?.groundAt !== fn || size > CAP) { seq = g; region = REGION.pkg.atlas; fn = world?.groundAt; clear(); }
    },
    q(x, z) { NUM[0] = x; NUM[1] = z; qIn(); return NUM[0]; },
  };
}

const hyp = (a, b, c) => (c === undefined ? Math.sqrt(a * a + b * b) : Math.sqrt(a * a + b * b + c * c));   // Math.hypot is slow in a hot loop
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrapA = (a) => a - 6.283185307179586 * Math.round(a / 6.283185307179586);
// Meshes that hold animals (names from sealife.js, encounters.js, pelagic.js, sharks.js, schools.js, reef-life.js, critters.js).
const NAME_OK = /^(encounter-|shark-|schools-|reeflife-|critter-|pelagic-|sealife-)/;
const NAME_NO = /garden-eel|octopus|spray|foam|jelly|weed|gull|far$|particles|plankton|blood|bubble|spinner-?ring|island|crab|shell|urchin|anemone|starfish|bait-dig|fx$/i;
const BIG_R = 230, FISH_R = 50;
const MID_R = 60, BIGC_R = 120;   // smaller animals are only steered nearer the camera
const STAG_FISH = 5;   // (fish offsets are at most 0.6 m, so they can be slow to react)
const STAG = 3;   // a calm animal re-evaluates its threats every STAG frames (one that is being pushed, every frame); its offset still moves every frame

// Size classes: lateral speed limit (m/s), acceleration limit (m/s2), turn-rate limit (rad/s), look-ahead (s), relax rate (1/s).
const CLASSES = [
  { id: 'whale', minL: 7, vmax: 2.0, acc: 0.36, turn: 0.28, T: 20, relax: 0.1, zone: 3.0, offMax: 70 },
  { id: 'large', minL: 3, vmax: 1.9, acc: 0.65, turn: 0.55, T: 11, relax: 0.2, zone: 1.6, offMax: 40 },
  { id: 'big', minL: 1.4, vmax: 2.6, acc: 1.6, turn: 1.0, T: 5, relax: 0.35, zone: 0.6, offMax: 20 },
  { id: 'mid', minL: 0.7, vmax: 2.0, acc: 3.0, turn: 2.0, T: 1.8, relax: 0.6, zone: 0.25, offMax: 6 },
  { id: 'fish', minL: 0, vmax: 2.4, acc: 8.0, turn: 3.0, T: 0.8, relax: 1.3, zone: 0.08, offMax: 0.6 },
];
const psiRate = (cls) => Math.min(cls.turn, 0.6);   // rad/s: how fast the drawn heading offset may turn (see psiRange)

class Hash {   // cells of xz, each { n, v }: v's first n. The cells persist between frames and only n goes back to 0 (an array set to length 0 gives its room away), so a frame allocates nothing
  constructor(cell) { this.cell = cell; this.m = new Map(); this.used = []; this.nu = 0; }
  key(ix, iz) { return ((ix & 0x7fff) << 15) | (iz & 0x7fff); }   // (a small integer: no heap number per lookup)
  clear() { for (let i = 0; i < this.nu; i++) this.used[i].n = 0; this.nu = 0; if (this.m.size > 6000) this.m.clear(); }
  add(v) {
    const k = this.key(Math.floor(v.cx / this.cell), Math.floor(v.cz / this.cell));
    let a = this.m.get(k); if (!a) { a = { n: 0, v: [] }; this.m.set(k, a); }
    if (a.n === 0) this.used[this.nu++] = a;
    a.v[a.n++] = v;
  }
  get(ix, iz) { const a = this.m.get(this.key(ix, iz)); return a && a.n ? a : undefined; }
}

/** The next instance from i on that update() has to look at: in the water, and within BIG_R of the camera (at) or still held off its script. The others it
 *  passes are marked not live. (Its own small function: most of some 3,500 instances are passed here, and in the long update() each cost five number objects.) */
function nextNear(a, live, st, i, n, at) {
  const cx = at.x, cz = at.z;
  for (; i < n; i++) {
    const o = i * 16, x = a[o + 12], y = a[o + 13], z = a[o + 14];
    if (!(y < -5000 || (x === 0 && y === 0 && z === 0))) {
      if (!(Math.abs(x - cx) > BIG_R || Math.abs(z - cz) > BIG_R)) return i;
      if (live[i] === 1) { const k = i * 12; if (st[k] !== 0 || st[k + 1] !== 0 || st[k + 2] !== 0 || st[k + 6] !== 0) return i; }
    }
    live[i] = 0;
  }
  return n;
}

export function createAvoid({ scene, camera, world, ocean, boat, player, yard = null }) {
  const api = { enabled: !/[?&]noavoid=1/.test(typeof location !== 'undefined' ? location.search : ''), stats: { ms: 0, big: 0, fish: 0, shown: 0, pushed: 0, urgent: 0, meshes: 0 } };
  const recs = new Map();   // mesh -> record
  /** Offset (m) of instance `i` of `mesh` from its scripted pose, into out[0..2]; false when it is not displaced. Hit tests add it, so a spear meets what is drawn. */
  api.offsetOf = (m, i, out) => {
    const r = recs.get(m); if (!r || !api.enabled || !(i >= 0 && i < r.cap) || !r.live[i]) return false;
    const k = i * 12; out[0] = r.st[k]; out[1] = r.st[k + 1]; out[2] = r.st[k + 2]; return out[0] !== 0 || out[1] !== 0 || out[2] !== 0;
  };
  let uidN = 0;
  let list = [], listT = -1e9, simT = 0, lastDt = 1 / 60, kids = -1, crest = 4;
  const ground = (x, z) => { const g = world.groundAt(x, z); return Number.isFinite(g) ? g : -40; };
  // Cost: the floor under an animal's script centre, looked up once a frame and shared by its steering and its safety check. With
  // a bound on how steeply the sea floor can rise (BED_S, m per m), it tells when a body is too high above the floor for any
  // pose it could take this frame (or in a look-ahead) to touch it, so those floor samples (about 2 us each) are skipped.
  const BED_S = 2.5;
  // Steering's floor (not the safety check's, which reads the exact floor): the floor at the centre of a 0.5 m cell, looked up once
  // per cell and kept across frames (floorMemo above), so a pod or a school reading the same patch of sea floor shares the lookups.
  const gMemo = floorMemo(world, ground);
  const groundIn = gMemo.qIn;   // (the place, and the answer, in NUM: regs.js)
  // The kept sea floor (lifefloor.js, shared with the fish that swim over it): good to a few centimetres on open bottom; `steep` says
  // when it is not (beside a rock's edge), and then the exact floor is asked.
  const KEPT = world.groundAt ? floorGrid(world) : null;
  /** b.g0: the floor under its script centre. */
  const g0Of = (b) => { if (b.g0F === frameN) return; if (KEPT) { NUM[0] = b.rawx; NUM[1] = b.rawz; KEPT.qIn(); b.g0 = NUM[0]; } if (!KEPT || KEPT.steep) b.g0 = ground(b.rawx, b.rawz); b.g0F = frameN; };
  const cp = camera.position;

  // ---- animal meshes
  function refresh(now) {
    // (game seconds, not wall time: a fast-forward must not leave a new animal's mesh unseen; and at once when the scene gains or
    // loses a top-level object, which is how sealife.js and encounters.js add a species' mesh as it streams in)
    if (now >= listT && now - listT < 1 && (scene.children.length === kids || now - listT < 0.1)) return; listT = now; kids = scene.children.length; list = [];
    scene.traverse((o) => {
      if (!o.isInstancedMesh || !o.name || !NAME_OK.test(o.name) || NAME_NO.test(o.name) || !o.geometry || o.userData.noAvoid) return;   // noAvoid: rocks, dens and animals held to one spot (critters.js, reef-life.js morays)
      list.push(o);
    });
    for (const m of [...recs.keys()]) if (!list.includes(m)) recs.delete(m);
  }
  function recOf(m) {
    let r = recs.get(m); const cap = m.instanceMatrix.count;
    if (r && r.cap === cap) return r;
    const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox;
    r = { m, cap, cx: (bb.max.x + bb.min.x) / 2, cy: (bb.max.y + bb.min.y) / 2, cz: (bb.max.z + bb.min.z) / 2,
      hx: (bb.max.x - bb.min.x) / 2, hy: (bb.max.y - bb.min.y) / 2, hz: (bb.max.z - bb.min.z) / 2,
      uid: ++uidN, raw: new Float32Array(cap * 16), last: new Float32Array(cap * 16), st: new Float32Array(cap * 12), cache: new Float32Array(cap * 8), dirty: new Uint8Array(cap), live: new Uint8Array(cap),
      // the drawn heading offset's own motion: wanted (smoothed), its rate, the last drawn one and its frame, the script's last heading
      ws: new Float32Array(cap), pv: new Float32Array(cap), pe: new Float32Array(cap), pf: new Int32Array(cap), ry: new Float32Array(cap),
      // the body bend for the drawn heading offset's turn (aBend, swimbend.js): the bend avoid adds, the script's own bend
      // under it, the value avoid wrote and its frame (a script that did not rewrite its bend leaves that value)
      bendA: g.getAttribute('aBend') || null, bk: new Float32Array(cap), braw: new Float32Array(cap), bw: new Float32Array(cap), bf: new Int32Array(cap),
      shark: /^shark-/.test(m.name), pn: 0, im: m.instanceMatrix, arr: m.instanceMatrix.array, vs: new Float32Array(cap * 3) };
    recs.set(m, r); return r;
  }
  // st layout per instance: 0..2 offset, 3..5 offset velocity, 6 yaw offset, 7 side, 8..10 previous raw centre, 11 smoothed speed

  // ---- bodies (reused objects)
  // (-0: a number V8 keeps as a double from the start. With 0 each field turned from whole to broken one after another as animals came near, and
  // every new body threw the optimised update() away, a quarter of a second to compile again.)
  // (numbers that change animal by animal are kept in one array of doubles: a variable a closure shares gets a new object at every write)
  const V = new Float64Array(11), TOL = 10, PSILO = 0, PSIHI = 1, PSIPE = 2, PSIL0 = 3, PSIH0 = 4, RAWH = 5, RAWC = 6, RAWB = 7, RAWS = 8, GREACH = 9;
  V[PSILO] = V[PSIL0] = V[RAWH] = V[RAWC] = V[RAWS] = -9; V[PSIHI] = V[PSIH0] = 9;
  const pool = []; let nb = 0;
  const bodies = [];   // this frame's near animals (big first processed separately)
  function body() { let b = pool[nb++]; if (!b) { b = { r: -0, half: -0, ax: -0, ay: -0, az: -0, bx: -0, by: -0, bz: -0, cx: -0, cy: -0, cz: -0, ux: -0, uy: -0, uz: 0.5, vx: -0, vy: -0, vz: -0, L: -0, cls: null, rec: null, i: 0, uid: 0, big: false, grp: -1, k: 0, par: 0, worst: -0, xx: -0, xy: -0, xz: -0, sx: -0, sy: -0, sz: -0, lead: null, rawx: -0, rawy: -0, rawz: -0, bcx: -0, bcy: -0, bcz: -0, mag: -0, doneF: -1, g0: -0, g0F: -1 }; pool.push(b); } return b; }
  const bigHash = new Hash(24), fishHash = new Hash(1.6);
  let grpDv = new Float64Array(256);   // (four a group: its way x, y, z and how strong)
  const grpLead = [];
  let fishN = 0, bigN = 0; const bigs = [], fishes = [], touched = new Set(), sepOut = [0, 0, 0];

  // ---- obstacles
  const hull = { on: false, pw: 4, vx: -0, vz: -0, px: -0, pz: -0, x: -0, z: -0, fx: -0, fz: 1, hb: 1.2, dr: 1.7, bow: 3.6, stern: 3.3, top: 1.0 };
  const chain = { on: false, ax: -0, ay: -0, az: -0, bx: -0, by: -0, bz: -0 };
  const diver = { on: false, x: -0, y: -0, z: -0, r: 0.75 };
  function obstacles() {
    const p = boat.position, T = TIERS[(yard && yard.shown && yard.shown.tier) | 0] || TIERS[0];
    hull.on = hyp(p.x - cp.x, p.z - cp.z) < 320;
    if (hull.on) {
      { const dtv = Math.max(lastDt, 1e-3), k = Math.min(1, dtv * 2); if (hull.px !== 0 || hull.pz !== 0) { hull.vx += ((p.x - hull.px) / dtv - hull.vx) * k; hull.vz += ((p.z - hull.pz) / dtv - hull.vz) * k; } hull.px = p.x; hull.pz = p.z; if (hyp(hull.vx, hull.vz) > 12) hull.vx = hull.vz = 0; }
      hull.x = p.x; hull.z = p.z; hull.fx = Math.sin(boat.heading); hull.fz = Math.cos(boat.heading);
      hull.hb = T.beam / 2; hull.dr = T.draught; hull.bow = T.bow; hull.stern = T.stern; hull.pw = 4;
      const hs = boat.hullShape;   // the game's own planform of this hull (shipyard.js: an ellipse for swimmers and the camera)
      if (hs) { hull.hb = hs.b; hull.bow = hs.c + hs.a; hull.stern = hs.a - hs.c; hull.pw = 2; }
    }
    const a = boat.anchored ? boat.anchorPoint : null;
    chain.on = hull.on && !!a && a.depth > 0.5;
    if (chain.on) { chain.ax = p.x + hull.fx * (hull.bow - 0.3); chain.ay = 0; chain.az = p.z + hull.fz * (hull.bow - 0.3); chain.bx = a.x; chain.by = -a.depth; chain.bz = a.z; }
    const m = player.mode; diver.on = m === 'dive' || m === 'swim';
    if (diver.on) { diver.x = player.position.x; diver.y = player.position.y; diver.z = player.position.z; }
  }
  // distance from a point to the hull box; out = escape vector (world) when inside
  // the planform tapers to the stem and the transom: half beam at boat-frame z (a fuller shape than an ellipse)
  const hullBeam = (lz) => { const hl = (hull.bow + hull.stern) / 2, a = Math.abs((lz - (hull.bow - hull.stern) / 2) / hl); return a >= 1 ? 0.15 : hull.hb * Math.sqrt(Math.max(1 - (hull.pw === 2 ? a * a : a * a * a * a), 0.02)); };
  const hv = { d: -0, x: -0, y: -0, z: -0 };
  const HA = new Float64Array(3);
  /** hv: how far the point HA is from her hull box (d), and the way out. */
  function hullAt(roomBelow) {
    const x = HA[0], y = HA[1], z = HA[2];
    const dx = x - hull.x, dz = z - hull.z, lz = dx * hull.fx + dz * hull.fz, lx = dx * hull.fz - dz * hull.fx;
    const hbz = hullBeam(lz), ex = Math.abs(lx) - hbz, ezf = lz - hull.bow, ezb = -hull.stern - lz, ez = Math.max(ezf, ezb), ey = Math.max(-hull.dr - y, y - hull.top);
    const ox = Math.max(ex, 0), oy = Math.max(ey, 0), oz = Math.max(ez, 0);
    let lxo, lyo, lzo;   // direction away from the box in the boat frame
    if (ox > 0 || oy > 0 || oz > 0) {
      lxo = ox > 0 ? Math.sign(lx) * ox : 0; lyo = oy > 0 ? (y > hull.top ? oy : -oy) : 0; lzo = oz > 0 ? (ezf > ezb ? oz : -oz) : 0;
      hv.d = hyp(ox, oy, oz);
    } else {   // inside: leave by the nearest face (down only if there is water below)
      const sx = hbz - Math.abs(lx), sf = hull.bow - lz, sb = lz + hull.stern, su = hull.top - y, sd = y + hull.dr;
      let best = sx, kind = 0; if (sf < best) { best = sf; kind = 1; } if (sb < best) { best = sb; kind = 2; } if (su < best * 0.6) { best = su; kind = 3; } if (roomBelow && sd < best * 0.6) { best = sd; kind = 4; }
      lxo = lyo = lzo = 0; if (kind === 0) lxo = lx >= 0 ? 1 : -1; else if (kind === 1) lzo = 1; else if (kind === 2) lzo = -1; else if (kind === 3) lyo = 1; else lyo = -1;
      hv.d = -best;
    }
    const n = hyp(lxo, lyo, lzo) || 1; lxo /= n; lyo /= n; lzo /= n;
    hv.x = lxo * hull.fz + lzo * hull.fx; hv.z = -lxo * hull.fx + lzo * hull.fz; hv.y = lyo;   // back to world
  }
  // closest points of segments P (p0,p1) and Q (q0,q1); fills cp
  const C = { sx: -0, sy: -0, sz: -0, tx: -0, ty: -0, tz: -0, d: -0 };
  // (its twelve numbers go through SG and its answer through C.d: a number handed to or back from a call this big is an object of its
  // own, and at the reef that was over 1 MB of garbage a frame)
  const SG = new Float64Array(12), setP = (q) => { SG[0] = q.ax; SG[1] = q.ay; SG[2] = q.az; SG[3] = q.bx; SG[4] = q.by; SG[5] = q.bz; };
  function segs() {
    const p0x = SG[0], p0y = SG[1], p0z = SG[2], p1x = SG[3], p1y = SG[4], p1z = SG[5], q0x = SG[6], q0y = SG[7], q0z = SG[8], q1x = SG[9], q1y = SG[10], q1z = SG[11];
    const d1x = p1x - p0x, d1y = p1y - p0y, d1z = p1z - p0z, d2x = q1x - q0x, d2y = q1y - q0y, d2z = q1z - q0z, rx = p0x - q0x, ry = p0y - q0y, rz = p0z - q0z;
    const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz, c = d1x * rx + d1y * ry + d1z * rz;
    let s, t;
    if (a < 1e-9 && e < 1e-9) { s = t = 0; }
    else if (a < 1e-9) { s = 0; t = clamp(f / e, 0, 1); }
    else if (e < 1e-9) { t = 0; s = clamp(-c / a, 0, 1); }
    else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b;
      s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0; t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
    }
    C.sx = p0x + d1x * s; C.sy = p0y + d1y * s; C.sz = p0z + d1z * s; C.tx = q0x + d2x * t; C.ty = q0y + d2y * t; C.tz = q0z + d2z * t;
    { const x = C.sx - C.tx, y = C.sy - C.ty, z = C.sz - C.tz; C.d = Math.sqrt(x * x + y * y + z * z); }
  }

  // ---- steering for one animal: fills dv (desired offset velocity) and CU[5], the worst penetration ratio (0..1+)
  const dvX = { x: -0, y: -0, z: -0 }, dvS = { x: -0, y: -0, z: -0 }; let acc = dvX, urgent = 0;   // X: what the whole group must avoid; S: separation inside the group
  const TAUS = [0, 0.25, 0.5, 0.75, 1];
  let cB = null, cCls = null, cSide = 0, cMoving = false;
  const CU = new Float64Array(8);   // [0..2] its way (unit), [3, 4] to its right, [5] the worst so far, [7] the vote for a side;    // the body threats() is working on (add() reads these)
  const AD = new Float64Array(5);
  const add = (isGround, keep) => {   // threat pushing along AD[0..2] with penetration AD[3], in AD[4] seconds
    const nx = AD[0], ny = AD[1], nz = AD[2], pen = AD[3], tau = AD[4];
    const cls = cCls, b = cB, ux = CU[0], uy = CU[1], uz = CU[2], moving = cMoving, lat0x = CU[3], lat0z = CU[4], side = cSide;
    const k = clamp(pen / Math.max(tau * 0.5, cls.T * 0.12) / cls.vmax, 0, 1.2); if (tau === 0) CU[5] = Math.max(CU[5], pen / Math.max(b.r * 2, 0.05));
    let px = nx * k, py = ny * k, pz = nz * k;
    if (moving && !isGround && !keep) {   // steer round, not back: take out the part along travel, turn it into a swerve
      const al = px * ux + py * uy + pz * uz; px -= al * ux; py -= al * uy; pz -= al * uz;
      const head = Math.abs(al);
      if (head > 0.25) { const sg = side !== 0 ? side : (nx * lat0x + nz * lat0z) >= 0 ? -1 : 1; px += lat0x * sg * head * 0.9; pz += lat0z * sg * head * 0.9; CU[7] += sg * head; }
      py *= 0.55;   // prefer going round to going over
    }
    acc.x += px; acc.y += py; acc.z += pz;
  };
  function threats(b, st, o) {
    const cls = b.cls, T = cls.T, vxz = Math.sqrt(b.vx * b.vx + b.vz * b.vz), speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
    dvX.x = dvX.y = dvX.z = dvS.x = dvS.y = dvS.z = 0; acc = dvX; CU[5] = 0; cSide = st[o + 7]; CU[7] = 0; cB = b; cCls = cls;
    const ux = speed > 0.3 ? b.vx / speed : 0, uy = speed > 0.3 ? b.vy / speed : 0, uz = speed > 0.3 ? b.vz / speed : 0, moving = speed > 0.3;
    const lat0x = vxz > 0.2 ? b.vz / vxz : 1, lat0z = vxz > 0.2 ? -b.vx / vxz : 0;   // to the right of travel, horizontal
    CU[0] = ux; CU[1] = uy; CU[2] = uz; cMoving = moving; CU[3] = lat0x; CU[4] = lat0z;
    const nt = cls.id === 'fish' ? 1 : cls.id === 'mid' ? 3 : TAUS.length;
    for (let ti = 0; ti < nt; ti++) {
      const tau = TAUS[ti] * T, w = 1;
      const pcx = b.vx * tau, pcy = b.vy * tau, pcz = b.vz * tau;
      const a0x = b.ax + pcx, a0y = b.ay + pcy, a0z = b.az + pcz, a1x = b.bx + pcx, a1y = b.by + pcy, a1z = b.bz + pcz;
      const zone = cls.zone * (tau === 0 ? 1 : 0.7);
      // other animals
      const hx = Math.floor((b.cx + pcx) / 24), hz = Math.floor((b.cz + pcz) / 24), rr = b.cls.id === 'whale' ? 2 : 1;
      for (let ix = -rr; ix <= rr; ix++) for (let iz = -rr; iz <= rr; iz++) {
        const cell = bigHash.get(hx + ix, hz + iz); if (!cell) continue;
        for (let q = 0; q < cell.n; q++) {
          const n = cell.v[q]; if (n === b) continue;
          const nx0 = n.ax + n.vx * tau, ny0 = n.ay + n.vy * tau, nz0 = n.az + n.vz * tau, nx1 = n.bx + n.vx * tau, ny1 = n.by + n.vy * tau, nz1 = n.bz + n.vz * tau;
          const need = b.r + n.r + zone * 0.5 + 0.12;
          if (Math.abs(nx0 - a0x) > need + b.half + n.half + 2 && Math.abs(nx1 - a0x) > need + b.half + n.half + 2) continue;
          SG[0] = a0x; SG[1] = a0y; SG[2] = a0z; SG[3] = a1x; SG[4] = a1y; SG[5] = a1z; SG[6] = nx0; SG[7] = ny0; SG[8] = nz0; SG[9] = nx1; SG[10] = ny1; SG[11] = nz1; segs(); const d = C.d;
          if (d < need) {
            let dx = C.sx - C.tx, dy = C.sy - C.ty, dz = C.sz - C.tz; const L = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (L < 0.04 * (b.r + n.r) + 1e-3) { const ang = ((Math.min(b.uid, n.uid) * 2654435761) >>> 0) / 4294967296 * 6.2832, sg = b.uid < n.uid ? 1 : -1; dx = Math.cos(ang) * sg; dy = 0.15 * sg; dz = Math.sin(ang) * sg; const q = Math.sqrt(dx * dx + dy * dy + dz * dz); dx /= q; dy /= q; dz /= q; } else { dx /= L; dy /= L; dz /= L; }
            // a fish never shoves a bigger animal; a bigger one gives way a little less than a smaller one
            const share = n.cls.id === 'fish' && cls.id !== 'fish' ? 0 : n.r > b.r ? 1 : 0.6;
            acc = b.grp >= 0 && n.grp === b.grp ? dvS : dvX;   // a packmate only keeps its spacing; anything else is avoided by the whole group
            if (share > 0) { AD[0] = dx * share; AD[1] = dy * share; AD[2] = dz * share; AD[3] = need - d; AD[4] = ti === 0 ? 0 : tau; add(false, false); }
            acc = dvX;
            if (ti === 0 && d < b.r + n.r) urgent++;
          }
        }
      }
      if (cls.id === 'fish') { /* fish: separation from neighbours handled by the caller */ }
      // the boat's hull box. Big animals can surface at any moment (a script rises 7 m in a few seconds, which no look-ahead
      // sees coming), so for them the hull is a column: they keep clear of her footprint at every depth.
      if (hull.on) {
        const col = cls.id === 'whale' || cls.id === 'large' || cls.id === 'big';
        const need = b.r + zone + (cls.id === 'whale' ? 1.2 : col ? 0.5 : 0.2);
        let roomBelow = -1;   // (looked up only when a sample comes near her)
        const rider = Math.sqrt((b.vx - hull.vx) * (b.vx - hull.vx) + (b.vz - hull.vz) * (b.vz - hull.vz)) < 1.8;   // swimming along with the boat (a bow rider): getting out of her way means going ahead of her, not round her
        for (let s = 0; s <= 4; s++) {
          const u = s / 4, x = a0x + (a1x - a0x) * u, y = a0y + (a1y - a0y) * u, z = a0z + (a1z - a0z) * u;
          if (Math.abs(x - hull.vx * tau - hull.x) > 24 || Math.abs(z - hull.vz * tau - hull.z) > 24) continue;   // (her predicted place, not where she is now)
          if (roomBelow < 0) roomBelow = !col && a0y - b.r - ground(a0x, a0z) > hull.dr + 2.5 ? 1 : 0;
          HA[0] = x - hull.vx * tau; HA[1] = col ? clamp(y, 0.05 - hull.dr, hull.top - 0.05) : y; HA[2] = z - hull.vz * tau; hullAt(roomBelow === 1); const d = hv.d;   // (the boat swings at anchor: her own drift moves with the look-ahead)
          if (d < need) {
            let nx = hv.x, ny = col ? 0 : hv.y, nz = hv.z;
            if (col || (roomBelow !== 1 && ny < 0)) { ny = 0; const l = Math.sqrt(nx * nx + nz * nz); if (l > 0.01) { nx /= l; nz /= l; } else { nx = hull.fz; nz = -hull.fx; } }
            AD[0] = nx; AD[1] = ny; AD[2] = nz; AD[3] = need - d; AD[4] = ti === 0 ? 0 : tau; add(false, rider);
            if (ti === 0 && d < b.r) { urgent++; }
          }
        }
      }
      // the anchor chain (a thin capsule)
      if (chain.on && cls.id !== 'fish') {
        SG[0] = a0x; SG[1] = a0y; SG[2] = a0z; SG[3] = a1x; SG[4] = a1y; SG[5] = a1z; SG[6] = chain.ax; SG[7] = chain.ay; SG[8] = chain.az; SG[9] = chain.bx; SG[10] = chain.by; SG[11] = chain.bz; segs();
        const need = b.r + 0.1 + zone * 0.4, d = C.d;
        if (d < need) { let dx = C.sx - C.tx, dy = C.sy - C.ty, dz = C.sz - C.tz; const L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; AD[0] = dx / L; AD[1] = dy / L; AD[2] = dz / L; AD[3] = need - d; AD[4] = ti === 0 ? 0 : tau; add(false, false); if (ti === 0 && d < b.r) urgent++; }
      }
      // the diver (predators keep their own rules with the player)
      if (diver.on && !b.rec.shark) {
        const need = b.r + diver.r + zone * 0.5 + 0.1;
        SG[0] = a0x; SG[1] = a0y; SG[2] = a0z; SG[3] = a1x; SG[4] = a1y; SG[5] = a1z; SG[6] = SG[9] = diver.x; SG[7] = SG[10] = diver.y; SG[8] = SG[11] = diver.z; segs(); const d = C.d;
        if (d < need) { let dx = C.sx - C.tx, dy = C.sy - C.ty, dz = C.sz - C.tz; const L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; AD[0] = dx / L; AD[1] = dy / L; AD[2] = dz / L; AD[3] = need - d; AD[4] = ti === 0 ? 0 : tau; add(false, false); }
      }
      // the sea floor and rocks: up, and away from rising ground
      {
        const comfort = cls.id === 'mid' || cls.id === 'fish' ? b.r + 0.04 : 0.25 + b.r * 0.35 + cls.zone * 0.5;   // (reef animals live on the bottom: only stop them going into it)
        const reach = b.half + Math.sqrt((b.cx - b.rawx) * (b.cx - b.rawx) + (b.cz - b.rawz) * (b.cz - b.rawz)) + speed * tau;   // how far across the ground this look-ahead's capsule can be from the script centre
        const fishy = cls.id === 'fish';
        // (a descent is looked ahead at most 0.5 s: a script's dive or the fall of a porpoising arc bottoms out on its own, and
        // carried on straight for seconds it read as a dive into the floor, which lifted whole dolphin pods in shallow water)
        const fy = b.vy < 0 ? Math.max(pcy, b.vy * Math.min(tau, 0.5)) - pcy : 0;
        g0Of(b); if (!fishy && Math.min(a0y, a1y) + fy - b.r - b.g0 - BED_S * reach > comfort + 0.1) continue;   // too high above the floor to come near it
        for (let s = 0, ns = fishy ? 0 : 2; s <= ns; s++) {
          const u = ns ? s / ns : 0.5, x = a0x + (a1x - a0x) * u, y = a0y + (a1y - a0y) * u + fy, z = a0z + (a1z - a0z) * u, g = fishy ? b.g0 : (NUM[0] = x, NUM[1] = z, groundIn(), NUM[0]), clr = y - b.r - g;
          if (clr < comfort) {
            NUM[0] = x + 3; NUM[1] = z; groundIn(); const g1 = NUM[0]; NUM[0] = x - 3; NUM[1] = z; groundIn(); const gx = g1 - NUM[0];
            NUM[0] = x; NUM[1] = z + 3; groundIn(); const g2 = NUM[0]; NUM[0] = x; NUM[1] = z - 3; groundIn(); const gz = g2 - NUM[0], gl = Math.sqrt(gx * gx + gz * gz);
            const k = clamp((comfort - clr) / Math.max(tau * 0.5, cls.T * 0.12) / cls.vmax, 0, 1.2);
            let px = gl > 0.05 ? -gx / gl * 0.6 * k : 0, pz = gl > 0.05 ? -gz / gl * 0.6 * k : 0, py = k;
            if (moving) { const al = px * ux + py * uy + pz * uz; if (al < -0.5 * k) { /* climbing into a wall: keep the lift, drop the backwards push */ px -= al * ux * 0.5; pz -= al * uz * 0.5; } }
            dvX.x += px; dvX.y += py; dvX.z += pz; if (tau === 0) CU[5] = Math.max(CU[5], (comfort - clr) / Math.max(b.r * 2, 0.05) * 0.5);
          }
        }
      }
    }
    // scale to a speed limit
    let m = Math.sqrt(dvX.x * dvX.x + dvX.y * dvX.y + dvX.z * dvX.z); if (m > 1) { dvX.x /= m; dvX.y /= m; dvX.z /= m; }
    m = Math.sqrt(dvS.x * dvS.x + dvS.y * dvS.y + dvS.z * dvS.z); if (m > 1) { dvS.x /= m; dvS.y /= m; dvS.z /= m; }
    if (CU[7] !== 0) st[o + 7] = CU[7] > 0 ? 1 : -1;
  }

  let pushed = 0, shown = 0, frameN = 0, members = new Int16Array(64);
  const sepFish = (b, st, so) => {   // fish: keep apart in a school, flow round the big animals
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    const cell = fishHash.cell, hx = Math.floor(b.cx / cell), hz = Math.floor(b.cz / cell);
    for (let ix = -1; ix <= 1; ix++) for (let iz = -1; iz <= 1; iz++) {
      const c = fishHash.get(hx + ix, hz + iz); if (!c) continue;
      for (let q = 0, lim = Math.min(c.n, 7); q < lim; q++) {
        const n = c.v[q]; if (n === b) continue;
        const dx = b.cx - n.cx, dy = b.cy - n.cy, dz = b.cz - n.cz, d2 = dx * dx + dy * dy + dz * dz, need = (b.r + n.r) * 1.6 + 0.08;
        if (d2 < need * need) { const d = Math.sqrt(d2) || 1e-3, k = (need - d) / need; if (d < 1e-2) { const ang = ((Math.min(b.uid, n.uid) * 2654435761) >>> 0) / 4294967296 * 6.2832, sg = b.uid < n.uid ? 1 : -1; sx += Math.cos(ang) * sg * k; sz += Math.sin(ang) * sg * k; } else { sx += dx / d * k; sy += dy / d * k; sz += dz / d * k; } cnt++; }
      }
    }
    if (!cnt) return null; sepOut[0] = sx; sepOut[1] = sy; sepOut[2] = sz; return sepOut;
  };
  const emit = (b) => {
    const r = b.rec, st = r.st, so = b.i * 12, raw = r.raw, a = r.arr, o = b.i * 16, cs = Math.cos(st[so + 6]), sn = Math.sin(st[so + 6]);
    for (let c = 0; c < 3; c++) { const k = o + c * 4, X = raw[k], Z = raw[k + 2]; a[k] = X * cs + Z * sn; a[k + 1] = raw[k + 1]; a[k + 2] = -X * sn + Z * cs; a[k + 3] = 0; }
    a[o + 12] = raw[o + 12] + st[so]; a[o + 13] = raw[o + 13] + st[so + 1]; a[o + 14] = raw[o + 14] + st[so + 2]; a[o + 15] = 1;
    for (let k = 0; k < 16; k++) r.last[o + k] = a[o + k];
    const ba = r.bendA;
    if (ba) {   // a turn avoid draws bends the body into it, as the script's own turns do (else the body turns stiff)
      const i = b.i, arr = ba.array; let raw = arr[i];
      if (r.bf[i] === frameN - 1 && raw === r.bw[i]) raw = r.braw[i];
      const pr = r.pf[i] === frameN - 1 && lastDt > 0 ? wrapA(st[so + 6] - r.pe[i]) / lastDt : 0;
      const ref = Math.min(3, Math.max(0.3, 2.6 / Math.sqrt(Math.max(0.05, b.L))));   // swimbend.js turnRef
      r.bk[i] += (pr / ref - r.bk[i]) * Math.min(1, lastDt * 5);
      const v = clamp(raw + r.bk[i], -1, 1); arr[i] = v; r.braw[i] = raw; r.bw[i] = v; r.bf[i] = frameN; ba.needsUpdate = true;
    }
    r.pe[b.i] = st[so + 6]; r.pf[b.i] = frameN;
    touched.add(r);
    shown++;
  };
  // ---- final safety projection (after steering). Steering works on predictions and small accelerations, so on its own it can
  // still draw an animal somewhere worse than its script put it (a sideways swerve into a rising floor, a moving hull, the chain).
  // safe(b) takes the steered offset and (1) pushes the animal out of the hull planform past her side, off the chain and back off
  // the sea floor and the surface, then (2) checks the drawn capsule against every obstacle and every near animal as drawn; if
  // anything is deeper than with no offset at all, the offset (and the heading offset) is scaled back until it is not. Offset 0
  // is the script's own pose, so the drawn animal is never worse than the script in any respect; the hull and chain can be better.
  const EPS = 0.01, HULL_M = 0.12, CHAIN_M = 0.05;
  const Q = { ax: -0, ay: -0, az: -0, bx: -0, by: -0, bz: -0, cx: -0, cy: -0, cz: -0 }, RQ = { ax: -0, ay: -0, az: -0, bx: -0, by: -0, bz: -0, cx: -0, cy: -0, cz: -0 }, NQ = { ax: -0, ay: -0, az: -0, bx: -0, by: -0, bz: -0, cx: -0, cy: -0, cz: -0 };
  // (Numbers go in and come back through arrays here, as with SG above: PS holds the pose asked about (the offset and the heading offset), RV the
  // answer of the function before. At the reef these calls made most of 100 kB of number objects a frame.)
  const PS = new Float64Array(4), RV = new Float64Array(1);
  function caps(b, q) {   // the capsule as drawn with offset PS[0..2] and heading offset PS[3] (emit() turns the basis about y)
    const ox = PS[0], oy = PS[1], oz = PS[2], psi = PS[3];
    const cs = Math.cos(psi), sn = Math.sin(psi), rbx = b.bcx * cs + b.bcz * sn, rbz = -b.bcx * sn + b.bcz * cs;
    const cx = b.rawx - b.bcx + rbx + ox, cy = b.rawy + oy, cz = b.rawz - b.bcz + rbz + oz, ux = b.ux * cs + b.uz * sn, uz = -b.ux * sn + b.uz * cs, h = b.half;
    q.cx = cx; q.cy = cy; q.cz = cz; q.ax = cx - ux * h; q.ay = cy - b.uy * h; q.az = cz - uz * h; q.bx = cx + ux * h; q.by = cy + b.uy * h; q.bz = cz + uz * h;
  }
  const hullD = (x, y, z) => {   // signed distance from a point to the hull (her planform from the stem to the transom, keel to deck)
    const dx = x - hull.x, dz = z - hull.z, lz = dx * hull.fx + dz * hull.fz, lx = dx * hull.fz - dz * hull.fx;
    const ex = Math.abs(lx) - hullBeam(lz), ez = Math.max(-hull.stern - lz, lz - hull.bow), ey = Math.max(-hull.dr - y, y - hull.top);
    const o = hyp(Math.max(ex, 0), Math.max(ey, 0), Math.max(ez, 0)); return o > 0 ? o : Math.max(ex, ey, ez);
  };
  /** RV[0]: how deep the capsule q of body b is in the hull (m, below 0: clear of it); chainPen, bedPen and surfPen the same for the chain, the floor and the surface. */
  const hullPen = (q, b) => {
    const r = b.r; RV[0] = -9;
    if (Math.max(q.ay, q.by) + r < -hull.dr - 0.3 || Math.min(q.ay, q.by) - r > hull.top + 0.3) return;
    let hd = 1e9; for (let s = 0; s <= 8; s++) { const u = s / 8; hd = Math.min(hd, hullD(q.ax + (q.bx - q.ax) * u, q.ay + (q.by - q.ay) * u, q.az + (q.bz - q.az) * u)); }
    RV[0] = r - hd;
  };
  const chainPen = (q, b) => { const r = b.r; setP(q); SG[6] = hull.x + hull.fx * hull.bow; SG[7] = 0; SG[8] = hull.z + hull.fz * hull.bow; SG[9] = chain.bx; SG[10] = chain.by; SG[11] = chain.bz; segs(); RV[0] = C.d * -1 + r + 0.06; };
  // The floor and the sea surface along a capsule depend only on where it is across the ground (x, z), so the samples are kept
  // for the script's pose (RQ) and for the last other pose: a lift or a drop (only y changed) and the check after it reuse them.
  const SMP = () => ({ ax: NaN, az: NaN, bx: NaN, bz: NaN, ns: -1, t: NaN, v: new Float64Array(9) });
  const gRaw = SMP(), gOth = SMP(), hRaw = SMP(), hOth = SMP();
  const samples = (q, ns, raw, oth, fn, t) => {
    let c = q === RQ ? raw : null;
    if (!c) c = raw.ax === q.ax && raw.az === q.az && raw.bx === q.bx && raw.bz === q.bz && raw.ns === ns && raw.t === t ? raw : oth;
    if (c.ax !== q.ax || c.az !== q.az || c.bx !== q.bx || c.bz !== q.bz || c.ns !== ns || c.t !== t) {
      c.ax = q.ax; c.az = q.az; c.bx = q.bx; c.bz = q.bz; c.ns = ns; c.t = t;
      for (let s = 0; s <= ns; s++) { const u = s / ns; NUM[0] = q.ax + (q.bx - q.ax) * u; NUM[1] = q.az + (q.bz - q.az) * u; fn(); c.v[s] = NUM[0]; }
    }
    return c.v;
  };
  const seaIn = ocean.heightIn ? () => { NUM[2] = simT; ocean.heightIn(); } : () => { NUM[0] = ocean.heightAt(NUM[0], NUM[1], simT); }, bedIn = () => { NUM[0] = ground(NUM[0], NUM[1]); };   // (the place, and the answer, in NUM: regs.js)
  const bedPen = (q, b, ns) => {
    const r = b.r;
    if (KEPT) {   // well clear of the kept floor: that is the answer (only a depth above 0 or near it matters); else the exact floor
      KEPT.penIn(q, b, ns); RV[0] = NUM[0]; if (RV[0] < -0.12) return;
    }
    const G = samples(q, ns, gRaw, gOth, bedIn, 0); let p = -1e9; for (let s = 0; s <= ns; s++) p = Math.max(p, G[s] - (q.ay + (q.by - q.ay) * s / ns - r)); RV[0] = p;
  };
  const surfPen = (q, b, ns) => {
    const r = b.r; RV[0] = -9;
    if (Math.max(q.ay, q.by) + r <= -crest) return;   // below the lowest a crest can reach: cannot touch the surface (only positive values matter)
    const H = samples(q, ns, hRaw, hOth, seaIn, simT);
    let up = -9; for (let s = 0; s <= ns; s++) { const y = q.ay + (q.by - q.ay) * s / ns, h = H[s]; if (y < h - 0.3 * r) up = Math.max(up, y + r - h); }
    RV[0] = up;
  };
  // near animals as they are drawn now (those already steered this frame with their new offset), and their script-to-script overlap
  let nbN = 0, bigExt = 0; const nbB = [], nbC = new Float32Array(64 * 8), nbO = new Float32Array(64 * 3), nbBig = new Uint8Array(64), nbH = new Float32Array(64);
  // How deep the body b drawn at Q is in near animal j, less what their two scripts are (m): in RV[0]. Most pairs are apart: those are
  // told by their middles alone when they cannot be deeper than `least` (then `least` comes back); else C holds the closest points.
  function nbPen(b, j) {   // (RV[0]: `least`, and then the answer)
    const least = RV[0], k = j * 8, dx = Q.cx - (nbC[k] + nbC[k + 3]) * 0.5, dy = Q.cy - (nbC[k + 1] + nbC[k + 4]) * 0.5, dz = Q.cz - (nbC[k + 2] + nbC[k + 5]) * 0.5, e = b.r + nbC[k + 6] - nbC[k + 7], lim = e - least + b.half + nbH[j] + 1e-3;
    if (lim <= 0 || dx * dx + dy * dy + dz * dz > lim * lim) return;
    setP(Q); for (let i = 0; i < 6; i++) SG[6 + i] = nbC[k + i]; segs(); RV[0] = e - C.d;
  }
  /** RV[0]: the worst so far, or how deep the body drawn at Q is in the near animal it is deepest in. */
  function nbWorst(b) { let v = RV[0]; for (let j = 0; j < nbN; j++) { RV[0] = v; nbPen(b, j); v = Math.max(v, RV[0]); } RV[0] = v; }
  let gB = null;
  function nbAdd(n) {
    // An animal already finished this frame is taken where it is drawn. One not finished yet is taken at its script's pose: it
    // can always fall back to that pose itself, so the pair can never end up worse than the two scripts. A much smaller one
    // not finished yet is left out: it gives way to this one when its turn comes (pushed off it, or back towards its script).
    const b = gB; if (n === b || nbN >= 64) return;
    const fin = n.doneF === frameN; if (!fin && n.L < 0.5 * b.L) return;
    const ns = n.rec.st, no = n.i * 12, lim = b.half + n.half + b.r + n.r + V[GREACH], ox = fin ? ns[no] : 0, oy = fin ? ns[no + 1] : 0, oz = fin ? ns[no + 2] : 0;
    if (Math.abs(n.rawx + ox - b.rawx) > lim || Math.abs(n.rawz + oz - b.rawz) > lim || Math.abs(n.rawy + oy - b.rawy) > lim) return;
    PS[0] = ox; PS[1] = oy; PS[2] = oz; PS[3] = fin ? ns[no + 6] : 0; caps(n, NQ);
    const k = nbN * 8; nbC[k] = NQ.ax; nbC[k + 1] = NQ.ay; nbC[k + 2] = NQ.az; nbC[k + 3] = NQ.bx; nbC[k + 4] = NQ.by; nbC[k + 5] = NQ.bz; nbC[k + 6] = n.r;
    const cx = b.rawx - n.rawx, cy = b.rawy - n.rawy, cz = b.rawz - n.rawz, rr = b.r + n.r, far = b.half + n.half + rr;   // (too far apart to touch: no overlap, no search for the closest points)
    if (cx * cx + cy * cy + cz * cz > far * far) nbC[k + 7] = 0; else { setP(RQ); SG[6] = n.rawx - n.ux * n.half; SG[7] = n.rawy - n.uy * n.half; SG[8] = n.rawz - n.uz * n.half; SG[9] = n.rawx + n.ux * n.half; SG[10] = n.rawy + n.uy * n.half; SG[11] = n.rawz + n.uz * n.half; segs(); nbC[k + 7] = Math.max(b.r + n.r - C.d, 0); }
    nbH[nbN] = n.half;
    nbO[nbN * 3] = ox; nbO[nbN * 3 + 1] = oy; nbO[nbN * 3 + 2] = oz; nbBig[nbN] = fin && n.L > 2 * b.L && (ox !== 0 || oy !== 0 || oz !== 0) ? 1 : 0;
    nbB[nbN++] = n;
  }
  function gather(b) {   // (as far as V[GREACH])
    nbN = 0; gB = b; const reach = V[GREACH];
    { const E = b.half + b.r + reach + bigExt, x0 = Math.floor((b.rawx - E) / 24), x1 = Math.floor((b.rawx + E) / 24), z0 = Math.floor((b.rawz - E) / 24), z1 = Math.floor((b.rawz + E) / 24);   // (only the cells a neighbour that can touch it may be hashed in)
      for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) { const c = bigHash.get(ix, iz); if (c) for (let q = 0; q < c.n; q++) nbAdd(c.v[q]); } }
    if (b.cls.id === 'fish') {   // fish: the rest of its own school (other schools' fish are not compared, as in the meter)
      const cell = fishHash.cell, hx = Math.floor(b.rawx / cell), hz = Math.floor(b.rawz / cell);
      for (let ix = -1; ix <= 1; ix++) for (let iz = -1; iz <= 1; iz++) { const c = fishHash.get(hx + ix, hz + iz); if (c) for (let q = 0, lim = Math.min(c.n, 16); q < lim; q++) if (c.v[q].rec === b.rec) nbAdd(c.v[q]); }
    }
  }
  let sBed = 1, sNear = 0, sChain = 0, sNs = 4;
  // An animal its own script already has breaking the surface (a dolphin breathing, a leap) may poke up to 0.35 m further out than
  // the script has it where the swell under its drawn place is higher: holding it to the script's exact surface depth pulled
  // a swerving dolphin back onto its script in one frame (a snap of a metre or more) every time it came up to breathe.
  // V[TOL] (worked out where V[RAWS] is, in safe()): 0.35 * clamp((V[RAWS] + 0.3) / 0.3, 0, 1)   // (rises from 0 to 0.35 m as the script comes up from 0.3 m under to breaking the surface: no step;
  // none while the script has the animal out of the water in a leap: its drawn body may be partly back in)
  function viol(b) {   // RV[0]: how much deeper than the script's own pose the animal drawn at PS is into anything (m)
    caps(b, Q);
    let v = Math.max(sBed ? (bedPen(Q, b, sNs), RV[0]) - Math.max(V[RAWB], 0) : -1, (surfPen(Q, b, sNs), RV[0]) - Math.max(V[RAWS], 0) - V[TOL]);
    if (sNear) v = Math.max(v, (hullPen(Q, b), RV[0]) - Math.max(V[RAWH], 0));
    if (sChain) v = Math.max(v, (chainPen(Q, b), RV[0]) - Math.max(V[RAWC], 0));
    RV[0] = v; if (nbN) nbWorst(b);
  }
  const nbOff = [0, 0, 0];
  function pushOffNeighbours(b, passes) {   // translate the pose PS off any near animal it is drawn deeper into than the two scripts are
    const psi = PS[3]; let placed = false, hit = true, ox = PS[0], oy = PS[1], oz = PS[2];
    for (let pass = 0; pass < passes && hit; pass++) { hit = false; for (let j = 0; j < nbN; j++) for (let it = 0; it < 2; it++) {   // (a pass that pushed nothing ends it: the next would find the same)
      if (!placed) { PS[0] = ox; PS[1] = oy; PS[2] = oz; PS[3] = psi; caps(b, Q); placed = true; } RV[0] = EPS; nbPen(b, j); const e = RV[0];
      if (e <= EPS) break; placed = false; hit = true;
      let dx = C.sx - C.tx, dy = C.sy - C.ty, dz = C.sz - C.tz; const l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l > 1e-3) { dx /= l; dy /= l; dz /= l; } else { dx = (b.uid & 1 ? 1 : -1); dy = 0; dz = 0; }
      ox += dx * (e + 0.02); oy += dy * (e + 0.02); oz += dz * (e + 0.02);
    } }
    nbOff[0] = ox; nbOff[1] = oy; nbOff[2] = oz;
  }
  function violWorld(b) {   // viol() without the other animals: the floor, the surface, the hull and the chain
    caps(b, Q);
    let v = Math.max(sBed ? (bedPen(Q, b, sNs), RV[0]) - Math.max(V[RAWB], 0) : -1, (surfPen(Q, b, sNs), RV[0]) - Math.max(V[RAWS], 0) - V[TOL]);
    if (sNear) v = Math.max(v, (hullPen(Q, b), RV[0]) - Math.max(V[RAWH], 0));
    if (sChain) v = Math.max(v, (chainPen(Q, b), RV[0]) - Math.max(V[RAWC], 0));
    RV[0] = v;
  }
  // could the drawn capsule (offset o, heading offset psi), or any pose between it and the script's, reach the sea floor?
  // (false: higher above the floor under the script centre than the floor can rise across the ground they cover)
  const bedNear = (b) => { const ox = PS[0], oy = PS[1], oz = PS[2], psi = PS[3]; g0Of(b); const R = b.half + Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.abs(psi) * (b.half + Math.sqrt(b.bcx * b.bcx + b.bcz * b.bcz)) + 0.3; return b.rawy - R - b.r - b.g0 <= BED_S * R + 0.3 ? 1 : 0; };
  let safeN = 0, safeFix = 0, safeScale = 0, safeSkip = 0;
  // The drawn heading (script heading + offset psi) never turns faster than the script's own turn this frame or psiRate,
  // whichever is more, and psi itself moves at most psiRate: so avoid never adds a snap, a flicker or a turn above an animal's
  // own rate caps (swimpose.js). psiLo/psiHi: the psi this frame may take (set by psiRange, used by safe and the rigid calves).
  function psiRange(b) {
    const r = b.rec, i = b.i, o = i * 16, ry = Math.atan2(r.raw[o + 8], r.raw[o + 10]);
    if (r.pf[i] !== frameN - 1) { V[PSILO] = -9; V[PSIHI] = 9; r.ry[i] = ry; return; }   // (not drawn by us last frame: its psi is 0 or it was just placed)
    const dRaw = wrapA(ry - r.ry[i]), p = psiRate(rigid(b) ? b.lead.cls : b.cls) * lastDt, tot = Math.max(Math.abs(dRaw), p);   // (a calf turns with its mother: at a whale's rate, not at its own size class's)
    V[PSILO] = r.pe[i] + Math.max(-p, -tot - dRaw); V[PSIHI] = r.pe[i] + Math.min(p, tot - dRaw); r.ry[i] = ry;
    V[PSIPE] = r.pe[i]; V[PSIL0] = V[PSILO]; V[PSIH0] = V[PSIHI];
  }
  // safety first: when the limited psi cannot keep the drawn animal out of something its script is clear of, the limit is
  // widened (by half, then three times) for this frame, and past that set to the safe heading offset nearest the limit (found
  // by bisection toward the script's own heading, which is safe) when the floor, the surface, the hull or the chain need it;
  // when only another animal is in the way the least bad pose within the limit is drawn. The first step keeps a whale
  // under its own turn cap; a quick turn is better than a body in the sea floor or the hull
  const psiWiden = (f) => { if (V[PSIL0] < -8) return; V[PSILO] = f > 100 ? -9 : V[PSIPE] + (V[PSIL0] - V[PSIPE]) * f; V[PSIHI] = f > 100 ? 9 : V[PSIPE] + (V[PSIH0] - V[PSIPE]) * f; };
  let psiWide = 0;
  const psiC = (v) => (v < V[PSILO] ? V[PSILO] : v > V[PSIHI] ? V[PSIHI] : v);
  // EX: where safe()'s scale-back runs to. (These two are not closures made in safe(): that gave every call of it an object.)
  const EX = new Float64Array(3);
  const endOk = (b) => (PS[0] = EX[0], PS[1] = EX[1], PS[2] = EX[2], PS[3] = psiC(0), viol(b), RV[0]) <= EPS;
  const slide = (b) => { if (!nbN || rigid(b) || (PS[0] = 0, PS[1] = 0, PS[2] = 0, PS[3] = psiC(0), violWorld(b), RV[0]) > EPS) return; PS[0] = 0; PS[1] = 0; PS[2] = 0; PS[3] = psiC(0); pushOffNeighbours(b, 3); if ((PS[0] = nbOff[0], PS[1] = nbOff[1], PS[2] = nbOff[2], PS[3] = psiC(0), viol(b), RV[0]) <= EPS) { EX[0] = nbOff[0]; EX[1] = nbOff[1]; EX[2] = nbOff[2]; } };
  function safe(b) {
    const st = b.rec.st, so = b.i * 12;
    let ox = st[so], oy = st[so + 1], oz = st[so + 2], psi = psiC(st[so + 6]);
    st[so + 6] = psi;
    const moved = ox !== 0 || oy !== 0 || oz !== 0 || psi !== 0, om = Math.sqrt(ox * ox + oy * oy + oz * oz), reach = b.half + b.r + om + 1;
    sNear = 0; if (hull.on) { const hr = Math.max(hull.bow, hull.stern) + reach + 0.5, dx = b.rawx - hull.x, dz = b.rawz - hull.z; sNear = dx * dx + dz * dz < hr * hr && b.rawy - reach < hull.top && b.rawy + reach > -hull.dr ? 1 : 0; }
    sChain = 0;
    if (chain.on) { const x0 = Math.min(hull.x, chain.bx) - reach - 2, x1 = Math.max(hull.x, chain.bx) + reach + 2, z0 = Math.min(hull.z, chain.bz) - reach - 2, z1 = Math.max(hull.z, chain.bz) + reach + 2; sChain = b.rawx > x0 && b.rawx < x1 && b.rawz > z0 && b.rawz < z1 ? 1 : 0; }
    if (!moved && !sNear && !sChain) return;
    safeN++;
    sNs = b.cls.id === 'fish' ? 2 : 4;
    PS[0] = 0; PS[1] = 0; PS[2] = 0; PS[3] = 0; caps(b, RQ);
    V[RAWH] = sNear ? (hullPen(RQ, b), RV[0]) : -9; V[RAWC] = sChain ? (chainPen(RQ, b), RV[0]) : -9;
    if (!moved && V[RAWH] <= -HULL_M && V[RAWC] <= -CHAIN_M) return;   // in its script's pose and clear of the boat: nothing to do
    V[RAWB] = NaN; V[RAWS] = (surfPen(RQ, b, sNs), RV[0]); V[TOL] = V[RAWS] === -9 && Math.max(RQ.ay, RQ.by) + b.r > -crest ? 1e9 : 0.35 * clamp((V[RAWS] + 0.3) / 0.3, 0, 1);   // (rawB: the script pose's floor depth, looked up only if the drawn pose comes near the floor)
    V[GREACH] = b.cls.id === 'fish' ? om + 0.3 : om + (sNear || sChain ? 3 : 1.2); gather(b);   // (room for the pushes below: the hull and the chain push further than an animal does)
    if (!sNear && !sChain && nbN === 0 && V[RAWS] < -1 && !(PS[0] = ox, PS[1] = oy, PS[2] = oz, PS[3] = psi, bedNear(b))) {   // far from the boat, the chain, the floor, the surface and every animal: nothing to check
      PS[0] = ox; PS[1] = oy; PS[2] = oz; PS[3] = psi; caps(b, Q); if ((surfPen(Q, b, sNs), RV[0]) <= EPS) { safeSkip++; return; }
    }
    const px = ox, py = oy, pz = oz;
    // (1) projection: out past the hull's side (the side the animal is on), off the chain, back off the floor and the surface
    if (sNear) for (let it = 0; it < 3; it++) {
      PS[0] = ox; PS[1] = oy; PS[2] = oz; PS[3] = psi; caps(b, Q); const h = (hullPen(Q, b), RV[0]); if (h <= -HULL_M) break;
      let lx = (Q.cx - hull.x) * hull.fz - (Q.cz - hull.z) * hull.fx; if (Math.abs(lx) < 0.05) lx = ((b.rawx - hull.x) * hull.fz - (b.rawz - hull.z) * hull.fx) || (b.uid & 1 ? 1 : -1);
      const sg = lx >= 0 ? 1 : -1, d = h + HULL_M + 0.02; ox += hull.fz * sg * d; oz -= hull.fx * sg * d;
    }
    if (sChain) for (let it = 0; it < 2; it++) {
      PS[0] = ox; PS[1] = oy; PS[2] = oz; PS[3] = psi; caps(b, Q); const c = (chainPen(Q, b), RV[0]); if (c <= -CHAIN_M) break;
      let dx = C.sx - C.tx, dz = C.sz - C.tz; const l = Math.sqrt(dx * dx + dz * dz); if (l > 1e-3) { dx /= l; dz /= l; } else { dx = hull.fz; dz = -hull.fx; }
      const d = c + CHAIN_M + 0.02; ox += dx * d; oz += dz * d;
    }
    if (nbN) { PS[0] = ox; PS[1] = oy; PS[2] = oz; PS[3] = psi; pushOffNeighbours(b, nbN > 1 ? 3 : 1); ox = nbOff[0]; oy = nbOff[1]; oz = nbOff[2]; }   // (passes: a push off one can push into another)
    PS[0] = ox; PS[1] = oy; PS[2] = oz; PS[3] = psi; caps(b, Q);
    sBed = (PS[0] = ox, PS[1] = oy, PS[2] = oz, PS[3] = psi, bedNear(b));
    if (sBed) {   // the drawn pose first: clear of the floor by more than it moved, then every pose between it and the script's is clear
      const dB = (bedPen(Q, b, sNs), RV[0]), D = Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.abs(psi) * (b.half + Math.sqrt(b.bcx * b.bcx + b.bcz * b.bcz)) + 0.3;
      if (dB < -2 * D - 0.3) sBed = 0;
      else { if (V[RAWB] !== V[RAWB]) V[RAWB] = (bedPen(RQ, b, sNs), RV[0]); const e = dB - Math.max(V[RAWB], 0); if (e > EPS) { oy += e; PS[0] = ox; PS[1] = oy; PS[2] = oz; PS[3] = psi; caps(b, Q); } }
    }
    for (let it = 0; it < 3; it++) { const e = (surfPen(Q, b, sNs), RV[0]) - Math.max(V[RAWS], 0) - V[TOL]; if (e <= EPS) break; { oy -= e + (it ? 0.02 : 0); PS[0] = ox; PS[1] = oy; PS[2] = oz; PS[3] = psi; caps(b, Q); if (!sBed && (PS[0] = ox, PS[1] = oy, PS[2] = oz, PS[3] = psi, bedNear(b))) { const D = Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.abs(psi) * (b.half + Math.sqrt(b.bcx * b.bcx + b.bcz * b.bcz)) + 0.3; if (V[RAWB] !== V[RAWB]) V[RAWB] = (bedPen(RQ, b, sNs), RV[0]); sBed = V[RAWB] > -2 * D - 0.3 ? 1 : 0; } } }
    // (2) verify; scale back towards the script's pose if anything is still worse than it
    let s = 1;
    if ((PS[0] = ox, PS[1] = oy, PS[2] = oz, PS[3] = psi, viol(b), RV[0]) > EPS) {
      safeScale++;
      // The end the scale-back runs to: the script's place with the limited psi. When only another animal is in the way
      // there, that place pushed off it (a small slide, no turn). Otherwise the limit widens by half, then to three times,
      // and past that psi is set to the safe value nearest the limit (bisection toward the script's own heading, which is safe).
      EX[0] = EX[1] = EX[2] = 0;
      if (!endOk(b)) slide(b);
      if (!endOk(b) && (PS[0] = 0, PS[1] = 0, PS[2] = 0, PS[3] = 0, viol(b), RV[0]) <= EPS) {
        EX[0] = EX[1] = EX[2] = 0;
        let f = 1; while (f < 3 && !endOk(b)) { f = f === 1 ? 1.5 : 3; psiWiden(f); psiWide++; if (!endOk(b)) slide(b); }
        if (!endOk(b) && V[PSIL0] > -8) {
          EX[0] = EX[1] = EX[2] = 0;
          const p3 = psiC(0); let lo = 0, hi = 1; for (let it = 0; it < 8; it++) { const m = (lo + hi) / 2; if ((PS[0] = 0, PS[1] = 0, PS[2] = 0, PS[3] = p3 * (1 - m), viol(b), RV[0]) <= EPS) hi = m; else lo = m; }
          V[PSILO] = V[PSIHI] = p3 * (1 - hi); psiWide++;
        }
      }
      if ((PS[0] = EX[0], PS[1] = EX[1], PS[2] = EX[2], PS[3] = psiC(0), viol(b), RV[0]) <= EPS) { let lo = 0, hi = 1; for (let it = 0; it < 6; it++) { const m = (lo + hi) / 2; if ((PS[0] = EX[0] + (ox - EX[0]) * m, PS[1] = EX[1] + (oy - EX[1]) * m, PS[2] = EX[2] + (oz - EX[2]) * m, PS[3] = psiC(psi * m), viol(b), RV[0]) <= EPS) lo = m; else hi = m; } s = lo; ox = EX[0] + (ox - EX[0]) * s; oy = EX[1] + (oy - EX[1]) * s; oz = EX[2] + (oz - EX[2]) * s; psi = psiC(psi * s); }
      else {   // another animal has already been drawn onto its script's place: the least bad of these
        let best = 1e9, bx = 0, by = 0, bz = 0, bp = 0;
        for (let k = 0; k <= 4; k++) { const m = k / 4, v = (PS[0] = ox * m, PS[1] = oy * m, PS[2] = oz * m, PS[3] = psiC(psi * m), viol(b), RV[0]); if (v < best - 1e-4) { best = v; s = m; bx = ox * m; by = oy * m; bz = oz * m; bp = psiC(psi * m); } }
        for (let j = 0; j < nbN; j++) if (nbBig[j]) {   // or moved along with a much bigger animal that was moved over it (a pilot fish with its whale)
          const v = (PS[0] = nbO[j * 3], PS[1] = nbO[j * 3 + 1], PS[2] = nbO[j * 3 + 2], PS[3] = psiC(0), viol(b), RV[0]); if (v < best - 1e-4) { best = v; s = 0; bx = nbO[j * 3]; by = nbO[j * 3 + 1]; bz = nbO[j * 3 + 2]; bp = psiC(0); }
        }
        ox = bx; oy = by; oz = bz; psi = bp;
      }
    }
    if (ox !== px || oy !== py || oz !== pz || s !== 1) {
      safeFix++;
      st[so + 3] *= s; st[so + 4] *= s; st[so + 5] *= s;
      const dx = ox - px * s, dy = oy - py * s, dz = oz - pz * s, l = Math.sqrt(dx * dx + dy * dy + dz * dz);   // the push: no offset velocity left back into what it was pushed out of
      if (l > 1e-5) { const vn = (st[so + 3] * dx + st[so + 4] * dy + st[so + 5] * dz) / l; if (vn < 0) { st[so + 3] -= dx / l * vn; st[so + 4] -= dy / l * vn; st[so + 5] -= dz / l * vn; } }
      st[so] = ox; st[so + 1] = oy; st[so + 2] = oz; st[so + 6] = psi;
    }
  }
  const run = (b, isFish) => {
    const r = b.rec, st = r.st, so = b.i * 12, cls = b.cls;
    let worst, tx, ty, tz;
    if (isFish) {
      const c = r.cache, co = b.i * 8;
      if (c[co + 7] === 1 && c[co + 6] < 0.02 && (b.uid + frameN) % STAG_FISH !== 0) { worst = c[co + 6]; tx = c[co]; ty = c[co + 1]; tz = c[co + 2]; }   // calm and not its turn
      else {
        threats(b, st, so); worst = CU[5]; tx = dvX.x + dvS.x; ty = dvX.y + dvS.y; tz = dvX.z + dvS.z;
        const s = sepFish(b, st, so); if (s) { tx += s[0]; ty += s[1]; tz += s[2]; } const m = Math.sqrt(tx * tx + ty * ty + tz * tz); if (m > 1) { tx /= m; ty /= m; tz /= m; }
        c[co] = tx; c[co + 1] = ty; c[co + 2] = tz; c[co + 6] = worst; c[co + 7] = 1;
      }
    } else {   // the group's shared avoidance (the most urgent member's), plus this one's own spacing
      worst = b.worst; const g = b.grp >= 0 ? b.grp * 4 : -1;
      tx = (g >= 0 ? grpDv[g] : b.xx) + b.sx; ty = (g >= 0 ? grpDv[g + 1] : b.xy) + b.sy; tz = (g >= 0 ? grpDv[g + 2] : b.xz) + b.sz;
      const m0 = Math.sqrt(tx * tx + ty * ty + tz * tz); if (m0 > 1) { tx /= m0; ty /= m0; tz /= m0; }
    }
    const mag = Math.sqrt(tx * tx + ty * ty + tz * tz);
    const urg = clamp(worst * 2, 0, 1);   // steering is not keeping up: ease in a harder push
    const vmax = cls.vmax * (1 + 2.5 * urg), accel = cls.acc * (1 + 3 * urg);
    const offx = st[so], offy = st[so + 1], offz = st[so + 2];
    let dvx = tx * vmax, dvy = ty * vmax, dvz = tz * vmax;
    // the pull back onto the script fades out as a push comes in (it used to switch on below a push of 0.02: an animal held at
    // the edge of a push, a fish on the floor, flickered between the two, a sideways shiver of 0.3-0.9 m/s on a fish at rest)
    const kr = mag < 0.05 ? 1 - mag / 0.05 : 0;
    if (kr > 0) { const k = cls.relax * kr; let rx = -offx * k, ry = -offy * k, rz = -offz * k; const rm = Math.sqrt(rx * rx + ry * ry + rz * rz), lim = vmax * 0.5 * kr; if (rm > lim) { rx *= lim / rm; ry *= lim / rm; rz *= lim / rm; } dvx += rx; dvy += ry; dvz += rz; }
    if (mag >= 0.02) pushed++;
    // accelerate the offset velocity towards the wanted one, limited
    let ax = dvx - st[so + 3], ay = dvy - st[so + 4], az = dvz - st[so + 5];
    const am = Math.sqrt(ax * ax + ay * ay + az * az), lim = accel * lastDt; if (am > lim) { ax *= lim / am; ay *= lim / am; az *= lim / am; }
    st[so + 3] += ax; st[so + 4] += ay; st[so + 5] += az;
    let nx = offx + st[so + 3] * lastDt, ny = offy + st[so + 4] * lastDt, nz = offz + st[so + 5] * lastDt;
    // never lift a submerged animal through the surface; its own script surfaces it when it should
    if (ny > offy) {
      NUM[0] = b.rawx + nx; NUM[1] = b.rawz + nz; seaIn(); const h = NUM[0];
      let room = h - 0.12 - b.r - b.rawy;   // how far up it may go from its raw centre
      if (cls.id !== 'fish') for (let e = -1; e <= 1; e += 2) {   // and from both ends of its body (a long body under a wave's trough breaks the surface at one end)
        const hx = b.ux * b.half * e, hz = b.uz * b.half * e, he = (NUM[0] = b.rawx + nx + hx, NUM[1] = b.rawz + nz + hz, seaIn(), NUM[0]);
        room = Math.min(room, he - 0.12 - b.r - (b.rawy + b.uy * b.half * e));
      }
      const hy = Math.max(room, 0); if (ny > hy && b.rawy + b.r < h) { ny = Math.max(offy, Math.min(ny, hy)); if (st[so + 4] > 0) st[so + 4] *= 0.5; }
      else if (b.rawy + b.r >= h - 0.12) { ny = Math.min(ny, Math.max(offy, 0)); }
    }
    // a lift is let down in good time while the script is up at the surface (a breath, a leap): safe() allows a body there to
    // poke out further than its script only by a little, so a lift kept through a leap was cut away in one frame as it went back in
    if (ny > 0.25 && cls.id !== 'fish') {
      NUM[0] = b.rawx + nx; NUM[1] = b.rawz + nz; seaIn(); const h = NUM[0];
      if (b.rawy + b.r > h - 0.6 - Math.max(0, b.vy) * 0.3) { const dn = Math.max(0.25, offy - 1.5 * lastDt); if (ny > dn) { ny = dn; if (st[so + 4] > 0) st[so + 4] = 0; } }
    }
    const om = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (om > cls.offMax) { const k = cls.offMax / om; nx *= k; ny *= k; nz *= k; st[so + 3] *= 0.5; st[so + 4] *= 0.5; st[so + 5] *= 0.5; }
    st[so] = nx; st[so + 1] = ny; st[so + 2] = nz;
    // heading follows the displaced path (turn-rate limited)
    const rh = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
    let want = 0;
    if (rh > 0.4) { const dxv = b.vx + st[so + 3], dzv = b.vz + st[so + 5]; want = clamp(wrapA(Math.atan2(dxv, dzv) - Math.atan2(b.vx, b.vz)), -0.7, 0.7); }
    // (a second-order follower of the smoothed wish: the steering's wish flickers from frame to frame, the drawn turn must not)
    const ws = r.ws, pv = r.pv, pm = psiRate(cls), w0 = 3;
    ws[b.i] += (want - ws[b.i]) * Math.min(1, lastDt * 2.5);
    const yo = st[so + 6], pa = clamp((ws[b.i] - yo) * w0 * w0 - 2 * w0 * pv[b.i], -3 * pm, 3 * pm);
    pv[b.i] = clamp(pv[b.i] + pa * lastDt, -pm, pm); st[so + 6] = yo + pv[b.i] * lastDt;
    b.mag = mag;
  };
  // the last word for each animal (after every big one has steered): safe(), then write its matrix. Big animals are finished
  // largest first and each checks itself only against animals already finished, so a whale is never pulled back over a fish.
  const finish = (b) => {
    const r = b.rec, st = r.st, so = b.i * 12;
    psiRange(b);
    if (rigid(b)) {   // whale pods move as one rigid body: the leader steers, her calf keeps its place beside her through every swerve
      const L = b.lead, ls = L.rec.st, lo = L.i * 12, psi = psiC(ls[lo + 6]), c = Math.cos(psi), sn = Math.sin(psi);
      const rx = b.rawx - L.rawx, rz = b.rawz - L.rawz;
      st[so] = ls[lo] + (rx * c + rz * sn - rx); st[so + 1] = ls[lo + 1]; st[so + 2] = ls[lo + 2] + (-rx * sn + rz * c - rz);
      st[so + 3] = ls[lo + 3]; st[so + 4] = ls[lo + 4]; st[so + 5] = ls[lo + 5]; st[so + 6] = psi;
      const fl = ground(b.rawx + st[so], b.rawz + st[so + 2]) + b.r + 0.3; if (b.rawy + st[so + 1] < fl) st[so + 1] = fl - b.rawy;   // a calf near the bottom still clears it
      safe(b); b.doneF = frameN; emit(b); pushed++; return;
    }
    safe(b);   // never drawn deeper into the hull, the chain, the sea floor, the surface or another animal than its script put it
    b.doneF = frameN;
    if (b.mag < 0.02 && Math.abs(st[so]) + Math.abs(st[so + 1]) + Math.abs(st[so + 2]) < 3e-3 && Math.abs(st[so + 3]) + Math.abs(st[so + 4]) + Math.abs(st[so + 5]) < 3e-3 && Math.abs(st[so + 6]) < 1e-3) {
      st[so] = st[so + 1] = st[so + 2] = st[so + 3] = st[so + 4] = st[so + 5] = st[so + 6] = 0;
      r.pe[b.i] = 0; r.pf[b.i] = frameN;
      if (!r.dirty[b.i]) return;   // settled and untouched: the matrix in the array is the script's own, leave it alone
    }
    r.dirty[b.i] = (st[so] !== 0 || st[so + 1] !== 0 || st[so + 2] !== 0 || st[so + 6] !== 0) ? 1 : 0;
    emit(b);
  };
  const DRY_K = [0, 1, 2, 6], dryB = { rec: null, i: 0, L: 1 };
  const order = [], bySize = (a, b) => (a.L === b.L ? a.uid - b.uid : b.L > a.L ? 1 : -1);
  const find = (k) => { while (bigs[k].par !== k) { bigs[k].par = bigs[bigs[k].par].par; k = bigs[k].par; } return k; };
  const rigid = (b) => b.grp >= 0 && b.lead !== b && b.lead.cls.id === 'whale' && b.L < 0.6 * b.lead.L;

  /** A fish on the gaff, on deck or in the hand (fishing.js sets userData.held each frame): it is where the angler has it, hull or no hull. What it was pushed off by fades out. */
  function letGo(m, dt) {
    const r = recs.get(m); if (!r || !r.live[0]) return;
    const q = Math.exp(-dt * 8), a = m.instanceMatrix.array, st = r.st; let s = 0;
    for (let k = 0; k < 3; k++) { st[k] *= q; s += Math.abs(st[k]); }
    if (s < 0.01) { r.live[0] = 0; st.fill(0, 0, 12); r.pn = 0; return; }
    a[12] += st[0]; a[13] += st[1]; a[14] += st[2]; m.instanceMatrix.needsUpdate = true;
  }

  // ---- per frame
  // (take(), herd() and judge() are update()'s longest loops as functions of their own: in the long update() V8 kept throwing its fast code away and every number
  // in them was a new object, some 370 kB a frame on the home reef)
  /** Pass 1 for one animal: its raw matrix read (or the raw one kept when its system did not rewrite it), its body filled in and put in the hash. */
  function take(m, r, a, i) {
    const dt = lastDt, raw = r.raw, last = r.last, st = r.st;
    const o = i * 16, so = i * 12;
    const dxc = a[o + 12] - cp.x, dzc = a[o + 14] - cp.z;
    // an animal still drawn off its script (moved or turned) stays ours past the range limits until it has eased back:
    // dropping it there would snap it onto its script in one frame
    const held = r.live[i] === 1 && (st[so] !== 0 || st[so + 1] !== 0 || st[so + 2] !== 0 || st[so + 6] !== 0);
    // did the system rewrite it? (our own output is what is in the array otherwise)
    let same = r.live[i] === 1 && a[o + 12] === last[o + 12] && a[o + 13] === last[o + 13] && a[o + 14] === last[o + 14] && a[o + 8] === last[o + 8] && a[o + 10] === last[o + 10] && a[o] === last[o] && a[o + 5] === last[o + 5];   // (a system that rewrote the slot moved it; a few elements tell)
    if (!same) for (let k = 0; k < 16; k++) raw[o + k] = a[o + k];
    // hauled out on land (encounters.js Herd): it lies where its script laid it. The floor's push slid it down its own rock and
    // left it hanging beside it. What is left of an offset from the water fades, then the slot is the script's alone.
    if (m.userData.dry?.[i]) {
      st[so + 3] = st[so + 4] = st[so + 5] = st[so + 11] = 0;
      if (!held) { r.live[i] = 0; return; }
      const k = Math.exp(-4 * dt); for (const q of DRY_K) st[so + q] = Math.abs(st[so + q]) < 0.01 ? 0 : st[so + q] * k;
      dryB.rec = r; dryB.i = i; dryB.L = 2 * r.hz; emit(dryB); return;
    }
    // geometry from the raw matrix
    const sx = Math.sqrt(raw[o] * raw[o] + raw[o + 1] * raw[o + 1] + raw[o + 2] * raw[o + 2]), sy = Math.sqrt(raw[o + 4] * raw[o + 4] + raw[o + 5] * raw[o + 5] + raw[o + 6] * raw[o + 6]), sz = Math.sqrt(raw[o + 8] * raw[o + 8] + raw[o + 9] * raw[o + 9] + raw[o + 10] * raw[o + 10]);
    if (!(sz > 1e-4)) { r.live[i] = 0; return; }
    const L = 2 * r.hz * sz, rad = Math.max(r.hy * sy, 0.3 * r.hx * sx, 0.03), half = Math.max(r.hz * sz - rad, 0);
    const fishy = L < 0.7;
    if (fishy && !held && (Math.abs(dxc) > FISH_R || Math.abs(dzc) > FISH_R)) { r.live[i] = 0; return; }
    const cx = raw[o] * r.cx + raw[o + 4] * r.cy + raw[o + 8] * r.cz + raw[o + 12], cy = raw[o + 1] * r.cx + raw[o + 5] * r.cy + raw[o + 9] * r.cz + raw[o + 13], cz = raw[o + 2] * r.cx + raw[o + 6] * r.cy + raw[o + 10] * r.cz + raw[o + 14];
    const ux = raw[o + 8] / sz, uy = raw[o + 9] / sz, uz = raw[o + 10] / sz;
    // a jump in the raw position is a new animal in a reused slot (or a respawn): drop the offset
    const px = st[so + 8], py = st[so + 9], pz = st[so + 10];
    const had = r.live[i] === 1 || (st[so + 11] > 0);
    let vx = 0, vy = 0, vz = 0;
    if (had && (px !== 0 || pz !== 0)) {
      const jx = cx - px, jy = cy - py, jz = cz - pz;
      if (Math.sqrt(jx * jx + jy * jy + jz * jz) > 6 + 3 * dt * 20) { for (let k = 0; k < 8; k++) st[so + k] = 0; r.cache[i * 8 + 7] = 0; r.ws[i] = r.pv[i] = r.pe[i] = 0; r.pf[i] = -9; }
      else { vx = jx / dt; vy = jy / dt; vz = jz / dt; }
    } else { for (let k = 0; k < 8; k++) st[so + k] = 0; r.cache[i * 8 + 7] = 0; r.ws[i] = r.pv[i] = r.pe[i] = 0; r.pf[i] = -9; }
    // smoothed velocity (raw motion is stepwise in some systems)
    if (same === false || true) { const sm = Math.min(1, dt * 4); st[so + 11] = 1; r.vs[i * 3] += (vx - r.vs[i * 3]) * sm; r.vs[i * 3 + 1] += (vy - r.vs[i * 3 + 1]) * sm; r.vs[i * 3 + 2] += (vz - r.vs[i * 3 + 2]) * sm; }
    st[so + 8] = cx; st[so + 9] = cy; st[so + 10] = cz;
    const b = body(); b.rec = r; b.i = i; b.uid = r.uid * 8192 + i; b.r = rad; b.half = half; b.L = L; { let c = 0; while (c < CLASSES.length - 1 && !(L >= CLASSES[c].minL)) c++; b.cls = CLASSES[c]; }
    if (b.cls.id === 'mid' && !held && (Math.abs(dxc) > MID_R || Math.abs(dzc) > MID_R)) { r.live[i] = 0; return; }
    if (b.cls.id === 'big' && !held && (Math.abs(dxc) > BIGC_R || Math.abs(dzc) > BIGC_R)) { r.live[i] = 0; return; }
    b.ux = ux; b.uy = uy; b.uz = uz; b.vx = r.vs[i * 3]; b.vy = r.vs[i * 3 + 1]; b.vz = r.vs[i * 3 + 2];
    // displayed capsule = raw + current offset
    const ox = st[so], oy = st[so + 1], oz = st[so + 2];
    b.cx = cx + ox; b.cy = cy + oy; b.cz = cz + oz;
    b.ax = b.cx - ux * half; b.ay = b.cy - uy * half; b.az = b.cz - uz * half; b.bx = b.cx + ux * half; b.by = b.cy + uy * half; b.bz = b.cz + uz * half;
    b.rawx = cx; b.rawy = cy; b.rawz = cz; b.bcx = cx - raw[o + 12]; b.bcy = cy - raw[o + 13]; b.bcz = cz - raw[o + 14]; b.big = !fishy; b.grp = -1; r.live[i] = 1;
    if (fishy) { fishes[fishN++] = b; fishHash.add(b); } else { bigs[bigN++] = b; bigHash.add(b); const e = half + rad + Math.abs(ox) + Math.abs(oz) + 1; if (e > bigExt) bigExt = e; }
  }
  /** Pass 2, first: big animals of one mesh travelling together share one group (bigs[].par). */
  function herd(b) {
    const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz); if (sp < 0.3) return;
    const hx = Math.floor(b.cx / 24), hz = Math.floor(b.cz / 24);
    for (let ix = -1; ix <= 1; ix++) for (let iz = -1; iz <= 1; iz++) { const c = bigHash.get(hx + ix, hz + iz); if (!c) continue;
      for (let q = 0; q < c.n; q++) { const n = c.v[q]; if (n === b || n.rec !== b.rec) continue; const sn = Math.sqrt(n.vx * n.vx + n.vy * n.vy + n.vz * n.vz); if (sn < 0.3) continue;
        if ((b.vx * n.vx + b.vy * n.vy + b.vz * n.vz) < 0.6 * sp * sn) continue; if (Math.sqrt((b.cx - n.cx) * (b.cx - n.cx) + (b.cy - n.cy) * (b.cy - n.cy) + (b.cz - n.cz) * (b.cz - n.cz)) > 24) continue;
        const ra = find(b.k), rb = find(n.k); if (ra !== rb) bigs[ra].par = rb; } }
  }
  /** Pass 2 for one big animal: what it has to avoid (or, calm and not its turn, what was found last), and its group's worst. */
  function judge(b) {
    const c = b.rec.cache, co = b.i * 8;
    if (c[co + 7] === 1 && c[co + 6] < 0.02 && (b.uid + frameN) % STAG !== 0) {   // calm and not its turn: the last evaluation still stands
      b.worst = c[co + 6]; b.xx = c[co]; b.xy = c[co + 1]; b.xz = c[co + 2]; b.sx = c[co + 3]; b.sy = c[co + 4]; b.sz = c[co + 5];
    } else {
      threats(b, b.rec.st, b.i * 12); b.worst = CU[5];
      if (api.watch && b.L > 8 && b.L > (api.watchOut?.L ?? 0) - 1e-6) api.watchOut = { L: b.L, v: [b.vx, b.vy, b.vz], X: [dvX.x, dvX.y, dvX.z], S: [dvS.x, dvS.y, dvS.z], worst: b.worst, grp: b.grp, cls: b.cls.id, T: b.cls.T }; b.xx = dvX.x; b.xy = dvX.y; b.xz = dvX.z; b.sx = dvS.x; b.sy = dvS.y; b.sz = dvS.z;
      c[co] = b.xx; c[co + 1] = b.xy; c[co + 2] = b.xz; c[co + 3] = b.sx; c[co + 4] = b.sy; c[co + 5] = b.sz; c[co + 6] = b.worst; c[co + 7] = 1;
    }
    if (b.grp >= 0) { const g = b.grp * 4, m = Math.sqrt(b.xx * b.xx + b.xy * b.xy + b.xz * b.xz); if (m > grpDv[g + 3]) { grpDv[g + 3] = m; grpDv[g] = b.xx; grpDv[g + 1] = b.xy; grpDv[g + 2] = b.xz; } if (!grpLead[b.grp] || b.L > grpLead[b.grp].L) grpLead[b.grp] = b; }
  }
  function update(dt, t) {
    if (!api.enabled || !(dt > 0)) return;
    const t0 = performance.now(); simT = t; dt = Math.min(dt, 0.1); lastDt = dt;
    { const c = typeof ocean.crestMax === 'function' ? ocean.crestMax() : 4; crest = Number.isFinite(c) ? Math.max(0, c) : 4; }   // no wave crest is higher than this (m)
    refresh(t); obstacles();
    nb = 0; bigN = 0; fishN = 0; bigHash.clear(); fishHash.clear(); urgent = 0; bigExt = 0; gMemo.frame(); if (KEPT) KEPT.tick();
    shown = 0; pushed = 0; frameN++; safeN = safeFix = safeScale = safeSkip = 0;
    // pass 1: read every near animal's raw matrix (or keep the raw one when its system did not rewrite it)
    for (const m of list) {
      if (!m.visible) { const r0 = recs.get(m); if (r0 && r0.pn) { r0.live.fill(0, 0, r0.pn); r0.pn = 0; } continue; }
      if (m.userData.held) { letGo(m, dt); continue; }
      const r = recOf(m), a = m.instanceMatrix.array, n = Math.min(m.count, r.cap), st = r.st;
      r.im = m.instanceMatrix; r.arr = a;   // (looked up here only: the meshes are of many shapes to V8, and a rare place that asked one again threw the whole optimised update() away)
      if (r.pn > n) r.live.fill(0, n, r.pn); r.pn = n;   // slots that fell out of the drawn range (an animal moved to the far mesh) are no longer ours
      for (let i = 0; i < n; i++) {
        i = nextNear(a, r.live, st, i, n, cp); if (i >= n) break;
        take(m, r, a, i);
      }
    }
    if (bigs.length > bigN) bigs.length = bigN;   // (cut to size only here: emptied first, the array gave its room away every frame)
    // pass 2: steer the big ones, then the fish, and write the matrices
    touched.clear();
    // write a big or small animal's matrix: raw basis turned about y by its heading offset, centre moved to raw + offset
    // groups: big animals of one mesh travelling together (a whale and her calf, a dolphin pod) avoid obstacles as one
    for (let k = 0; k < bigs.length; k++) { const b = bigs[k]; b.k = k; b.par = k; b.grp = -1; }
    for (const b of bigs) herd(b);
    let ng = 0; for (const b of bigs) { const root = find(b.k); if (bigs[root].grp < 0) bigs[root].grp = ng++; }
    for (const b of bigs) b.grp = bigs[find(b.k)].grp;
    if (grpDv.length < ng * 4) grpDv = new Float64Array(ng * 8); grpDv.fill(0, 0, ng * 4); for (let g = 0; g < ng; g++) grpLead[g] = null;
    if (members.length < ng) members = new Int16Array(ng * 2); members.fill(0, 0, ng); for (const b of bigs) members[b.grp]++;
    for (const b of bigs) { if (members[b.grp] < 2) { b.grp = -1; } }
    for (const b of bigs) judge(b);
    for (const b of bigs) b.lead = b.grp >= 0 ? grpLead[b.grp] : b;
    for (const b of bigs) if (!rigid(b)) run(b, false);
    for (let k = 0; k < bigN; k++) order[k] = bigs[k]; if (order.length > bigN) order.length = bigN; order.sort(bySize);
    for (const b of order) finish(b);
    for (let i = 0; i < fishN; i++) { const b = fishes[i]; run(b, true); finish(b); }
    for (const r of touched) r.im.needsUpdate = true;
    const s = api.stats; s.ms = performance.now() - t0; s.big = bigs.length; s.fish = fishN; s.shown = shown; s.pushed = pushed; s.urgent = urgent; s.meshes = list.length; s.safe = safeN; s.fixed = safeFix; s.scaled = safeScale; s.skipped = safeSkip; s.psiWide = psiWide;
  }
  /** Tests: the script's own matrices of the animals avoid.js drew this frame (mesh -> { raw, live } or null), so one run can be measured both ways. */
  api.rawOf = (m) => { const r = recs.get(m); return r && api.enabled ? { raw: r.raw, live: r.live, n: r.pn | 0 } : null; };
  /** Debug and tests: the current offsets of animals whose mesh name matches re: [{ name, i, off: [x, y, z], speed, yaw }]. */
  api.peek = (re) => { const out = []; for (const [m, r] of recs) { if (!re.test(m.name)) continue; for (let i = 0; i < r.cap; i++) if (r.live[i]) { const k = i * 12; out.push({ name: m.name, i, off: [r.st[k], r.st[k + 1], r.st[k + 2]], speed: hyp(r.st[k + 3], r.st[k + 4], r.st[k + 5]), yaw: r.st[k + 6] }); } } return out; };
  /** Debug: the big animals handled this frame whose mesh name matches re. */
  api.bigs = (re) => bigs.filter((b) => re.test(b.rec.m.name)).map((b) => ({ name: b.rec.m.name, i: b.i, grp: b.grp, lead: b.lead ? b.lead.i : -1, worst: +b.worst.toFixed(2), x: [b.xx, b.xy, b.xz].map((v) => +v.toFixed(2)), s: [b.sx, b.sy, b.sz].map((v) => +v.toFixed(2)), v: [b.vx, b.vy, b.vz].map((v) => +v.toFixed(2)), r: +b.r.toFixed(2), half: +b.half.toFixed(2), L: +b.L.toFixed(1) }));
  api.update = update;
  api.floorMemo = gMemo;
  api.dispose = () => { recs.clear(); list = []; };
  // The origin moved (origin.js, Phase 11): each mesh's raw and last matrices and previous centres (the animal systems move
  // their own matrices by the same amount, so "rewritten this frame?" and the jump test still read true), the obstacles (the
  // hull's last place feeds its speed) and the floor samples kept by place (dropped: they are taken again).
  api.offShift = onShift((dx, dz) => {
    for (const r of recs.values()) { shiftArray(r.raw, dx, dz, 16, r.cap, 12, 14); shiftArray(r.last, dx, dz, 16, r.cap, 12, 14); shiftArray(r.st, dx, dz, 12, r.cap, 8, 10); }
    if (hull.px !== 0 || hull.pz !== 0) { hull.px -= dx; hull.pz -= dz; }   // (0, 0: not measured yet)
    hull.x -= dx; hull.z -= dz;
    chain.ax -= dx; chain.az -= dz; chain.bx -= dx; chain.bz -= dz; diver.x -= dx; diver.z -= dz;
    for (const c of [gRaw, gOth, hRaw, hOth]) c.ax = NaN;
    gMemo.clear();
  }, 'avoid');
  return api;
}

// Tidewright docking (Phase 6, agent dock): moor alongside any dock, jetty or the Gullhaven quay.
//
// const docking = createDocking({ scene, world, boat, player, ocean, state, net, sharedW, town: () => town, yard, crew, camera });
//   create it after crew.js, cabins.js and the other modules that wrap player.onInteract / onNear (it wraps them last)
// docking.update(dt, t, keys)        once per frame, after crew.update (which runs boat.update); also while paused in co-op
// docking.moored               true while she is made fast (the host's boat for a co-op guest), and while a saved mooring waits
//                              for its berth to be laid out after Continue (docking.held)
// docking.tryMoor() / castOff()   -> { ok, text }: what E does at the helm (the host does it; a guest asks the host)
// docking.berths()             every berth of the docks that exist right now (see "Berths" below)
// docking.addDock(spec)        another module's dock (a home dock that was built, an outpost's jetty): see dockBerths()
// docking.info()               numbers for tests and a HUD: lines, fenders, clearance
//
// How it works.
//   Coming in: at the helm, when the hull is within DOCK.reach of a berth's face, within DOCK.angle of parallel and
//   moving slower than DOCK.speed, the prompt reads "E throw the lines". E makes her fast and stands you up from the helm.
//   Moored: a bow line, a stern line and two springs run from her rail to the berth's cleats, bollards or piles, and
//   her rope fenders hang where the berth's face is. The lines are hauled in over a few seconds until she lies alongside. She
//   still heaves, pitches and rolls on the sea exactly as ocean.js moves her; only her place on the water (x, z, heading)
//   is held, by stepMooring below: springy lines that pull only when taut, fenders that push only when squeezed, wind and
//   the slope of the swell pushing her about, and one hard rule on top: no part of her side comes nearer the face than
//   DOCK.hull.clear (her side as drawn, heeled, pitched and skew, and only where the face is: sideGap). E at the helm
//   casts off: the lines come aboard, she is shoved off and drifts clear for DOCK.cast.time seconds (poled off with the boat hook if the wind pins her), then sails as ever.
//   The anchor: ocean.js holds an anchored boat in its own branch of update(); a moored boat takes this module's branch
//   instead (boat.moor, the same kind of hook as rowing.js's boat.oars), so only one of them ever moves her. She cannot
//   moor with the anchor down, and cannot anchor while made fast; both say why.
//   With boat.moor absent or off, ocean.js runs exactly as before (tests/ship/trace.mjs checks it bit for bit).
// Save: state.g.dock = null | { id, side, face, a } (the berth, which side of her lies to it, which way she faces along
//   it, where along the face her middle lies; the cleats and fender places follow from those). A save without it is a boat that is not moored.
// Co-op: the host moors and publishes w.dock = [id, side, face, a in cm]; guests draw the same lines and
//   fenders on the host's boat (its place already comes with crew.js's snapshot) and ask with net.request('dock', { a }).
// Rise and fall: the lines hold her in plan only. They are long enough, and tended, to let her go up and down with the
// swell beside the dock, so however the sea rises (a 2.5 m swell or a tide: tests/dock/physics.mjs runs both) they
// neither hang her nor leave her adrift. The tide clock of this game (tides.js) does not move the sea, so today the
// only rise and fall she has to follow is the swell's.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { makeRopes, hullMaskProfile, HULL_MASK_N, RIG } from './ship.js';
import { held } from './controls-settings.js';   // the player's bound key for E
import { NO_MOOR } from './barque.js';   // a ship too big for any quay (the barque): what E says
import { here, atHome } from './regiongate.js';   // Phase 11 (2.2): berths answer only in their own region

// ───────────────────────────── Data (every number of the feature) ─────────────────────────────
export const DOCK = {
  speed: 1.3,            // m/s: the fastest she may be going when the lines are thrown (2.5 knots)
  reach: 3.2,            // m: how far her side may be from the face
  inside: 2.0,           // m: how far her side may overlap the face (the boat's own collision works on her centreline)
  angle: 0.5,            // rad: how far off parallel she may lie
  along: 3.0,            // m: how far the lines may have to haul her along the face, plus a fifth of her length
  minBear: 1.0,          // m of face her side must be able to lie against
  seek: 90,              // m: berths further than this from the boat are not looked at
  hintR: 30,             // m: within this of a berth, a boat that is too fast or lies at the wrong angle is told to slow down (the sail hint line)
  line: {
    k: 18, k2: 500,      // tension (m/s^2 of the boat) per unit of strain and per unit squared: firm, then hard. A short line is stiffer.
    c: 2.6,              // damping of a line that is being stretched, 1/s
    max: 14,             // the most a line pulls, m/s^2 (it renders round the cleat rather than snap)
    pre: 0.06,           // the most a line is pre-strained to hold her on her fenders at rest
    short: 1.0,          // m: a cleat that would make a line shorter than this is passed over if another will do
    lead: 0.25, leadMin: 1.2, leadMax: 3.2,   // how far beyond her end a bow or stern line leads along the dock: a share of her length, limits in m
    spring: 0.45, springMax: 6,   // how far a spring leads back along her side: a share of her length, at most this many metres
    haul: 0.5,           // m/s: how fast a line is hauled in (or paid out) by hand
    r: 0.017,            // m: rope radius as drawn
    sagMax: 0.9, sagTaut: 0.012, sagEase: 0.07,   // m: the deepest a slack line hangs; a hard taut one still sags this share of its length, one just taut this share
  },
  fender: {
    size: 0.105, sizeMin: 0.15, sizeMax: 0.32,   // diameter as a share of her beam, and its limits in m
    len: 2.4,            // length of a fender, in diameters
    k: 6, k3: 30,        // push per metre squeezed and per metre cubed over the diameter squared, m/s^2
    c: 6,                // damping while squeezed, 1/s
    max: 5,              // the most one fender pushes, m/s^2
    mu: 0.3,             // friction along the face, as a share of the push
    min: 0.35,           // a fender squeezed flat is this share of its diameter: her side never comes nearer there
    set: 0.78,           // at rest she lies with the fenders squeezed to this share
    flat: 0.2,           // fenders hang where her half beam is within this share of a diameter of her widest
    every: 1.3, most: 4, // one fender about every so many metres of side that bears, at most this many
    snap: 0.6,           // m: a fender is hung on a pile or fender timber of the dock that is this near
  },
  hull: { clear: 0.03, gyration: 0.28 },   // m her bare side is kept off the face; radius of gyration as a share of her length
  water: { surge: 0.9, sway: 1.3, yaw: 1.6 },   // how fast the water stops her surging, swaying and turning, 1/s
  swell: 0.5,            // how much of the slope of the swell pushes her (1 = she slides down it freely)
  swellMax: 2.5,         // m/s^2: the most the swell pushes
  wind: 0.022, windMax: 10,   // windage as in ocean.js at anchor: push per m/s of wind, and the wind beyond which it grows no more
  // casting off: the shove (m/s), then she is poled off (m/s^2) while her side is within poleReach (m) of the face; how
  // long she drifts before she sails (s), and her sway damping meanwhile (1/s)
  cast: { shove: 0.35, pole: 0.5, poleReach: 1.3, time: 3.0, sway: 0.25 },   // casting off: shove off (m/s); the boat hook pushes pole (m/s2) more than whatever pins her, while she is within poleReach (m); adrift for time (s); sway drag adrift
  substep: 1 / 120,      // s: the longest step of the line and fender physics
  shallow: 0.6,          // m of water a face must stand in to be a berth
  loadWait: 40,          // s: how long a saved mooring waits for its island to load before the lines are let go
  jump: 4,               // m: moved further than this in one frame by anything else (a new game, a tow), she is let go
};
const G = 9.81, TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const KN = 1.943844;

// ───────────────────────────── The hull, as the mooring sees it ─────────────────────────────
/**
 * prof: (half beam, sheer, keel, section power) per station from the transom (z0) to the stem (z1), as ship.js
 * hullMaskProfile gives it. -> the stations, her widest half beam, the stretch of side that takes fenders, the fender
 * diameter and where the two mooring cleats are (boat frame, +x port side: multiply x by the side she lies on).
 */
export function makeHull(prof, z0, z1) {
  const n = prof.length >> 2, z = new Float64Array(n), b = new Float64Array(n), s = new Float64Array(n), k = new Float64Array(n), p = new Float64Array(n);
  let bmax = 0, im = 0;
  for (let i = 0; i < n; i++) { z[i] = z0 + (z1 - z0) * i / (n - 1); b[i] = prof[i * 4]; s[i] = prof[i * 4 + 1]; k[i] = prof[i * 4 + 2]; p[i] = prof[i * 4 + 3]; if (b[i] > bmax) { bmax = b[i]; im = i; } }
  const F = DOCK.fender, D = clamp(F.size * 2 * bmax, F.sizeMin, F.sizeMax);
  let i0 = im, i1 = im;
  while (i0 > 0 && b[i0 - 1] >= bmax - F.flat * D) i0--;
  while (i1 < n - 1 && b[i1 + 1] >= bmax - F.flat * D) i1++;
  const H = { n, z, b, s, k, p, z0, z1, L: z1 - z0, zm: (z0 + z1) / 2, bmax, D, zf0: z[i0], zf1: z[i1], kz: DOCK.hull.gyration * (z1 - z0) };
  H.at = (arr, zz) => { const u = clamp((zz - z0) / (z1 - z0), 0, 1) * (n - 1), i = Math.min(n - 2, Math.floor(u)); return arr[i] + (arr[i + 1] - arr[i]) * (u - i); };
  /** Half breadth of her side at height y above her origin, at station zz (ship.js halfBreadth). */
  H.half = (zz, y) => { const kk = H.at(k, zz), ss = H.at(s, zz); return H.at(b, zz) * Math.pow(clamp((y - kk) / (ss - kk), 0, 1), H.at(p, zz)); };
  const cleat = (zz, inset) => ({ x: H.at(b, zz) * inset, y: H.at(s, zz), z: zz });
  H.bow = cleat(z1 - 0.13 * H.L, 0.82); H.stern = cleat(z0 + 0.05 * H.L, 0.9);
  return H;
}
const _prof = new Float32Array(HULL_MASK_N * 4), hulls = [];
/** The hull of boat tier `tier` (shipyard.js TIERS). */
export function hullFor(tier) {
  const t = tier | 0;
  if (!hulls[t]) { const r = hullMaskProfile(t, _prof); hulls[t] = makeHull(_prof, r.z0, r.z1); hulls[t].tier = t;
    if (r.moor) { const [bx, by, bz] = r.moor.bow, [sx, sy, sz] = r.moor.stern; hulls[t].bow = { x: bx, y: by, z: bz }; hulls[t].stern = { x: sx, y: sy, z: sz }; } }   // (the catamaran: her lines come from her crossbeams, not from her outer rail (fleet.js FLEET.cat.moor), so they draw her in and not only along the dock)
  return hulls[t];
}

// ───────────────────────────── Berths ─────────────────────────────
// A berth is one straight face a boat can lie against:
//   { id, name, ox, oz (a point on the face), ax, az (unit vector along it), nx, nz (unit vector out over the water),
//     a0, a1 (the stretch of the face that stands in water, metres along from the point), f0, f1 (where the face itself
//     begins and ends, shallow or not: beyond them there is no face for her side to meet), y (the top of the dock),
//     cleats: [{ a, inb, y }]  bollards, cleats and piles a line can go to: metres along, metres in from the face, height
//     fenders: [a, ...]        where the dock itself gives a fender something to bear on: its fender timbers or piles }
/**
 * The berths of one dock. spec: { id, name, x, z (the root), dx, dz (unit, out to sea along it), len, y (deck top),
 *   left, right: for the side on the left and on the right looking out to sea, { c (metres from the centre line to the
 *   face), from (the face starts this far along; 0), to (it ends here; len), wall (true: the dock widens just past `to`, as a
 *   walkway meets its wider head, so her whole hull must lie short of it: fitBerth) },
 *   posts: [{ a, c, y }] (metres along, metres to the right of the centre line (- left), top height), timbers: [a, ...] }.
 * groundAt(x, z): the seabed, to find where the face stands in water. Sides with no water get no berth.
 */
export function dockBerths(spec, groundAt) {
  const out = [], px = -spec.dz, pz = spec.dx;   // across: to the right looking out to sea (shore.js addDock's p)
  for (const s of [-1, 1]) {
    const S = s < 0 ? spec.left : spec.right; if (!S) continue;
    const c = Math.abs(S.c), ox = spec.x + px * s * c, oz = spec.z + pz * s * c, from = S.from ?? 0, to = S.to ?? spec.len;
    let a0 = to;
    for (let a = from; a < to; a += 0.5) { if (groundAt(ox + spec.dx * a + px * s * 1.2, oz + spec.dz * a + pz * s * 1.2) < -DOCK.shallow) { a0 = a; break; } }
    if (to - a0 < DOCK.minBear) continue;
    const cleats = [], fenders = [];
    for (const p of spec.posts || []) {
      if (p.c * s <= 0 || p.a < from - 6 || p.a > to + 0.5) continue;
      const inb = c - p.c * s; if (inb < -0.05 || inb > 2.2) continue;
      cleats.push({ a: p.a, inb: Math.max(0, inb), y: p.y });
      if (inb < 0.3 && p.a >= a0 && p.a <= to) fenders.push(p.a);
    }
    for (const a of spec.timbers || []) if (a >= a0 && a <= to) fenders.push(a);
    if (!cleats.length) continue;
    out.push({ id: `${spec.id}:${s < 0 ? 'l' : 'r'}`, name: spec.name, ox, oz, ax: spec.dx, az: spec.dz, nx: px * s, nz: pz * s, a0, a1: to, f0: from, f1: to, y: spec.y, cleats, fenders, wall: !!S.wall });
  }
  return out;
}
/** A dock built by shore.js addDock: b = { x0, z0, dx, dz, len, w, head, headW, y } (its `berth` record). */
export function shoreDockSpec(id, name, b) {
  const posts = [], top = b.y + 0.06;
  for (let a = 0.8; a < b.len; a += 3.2) { const c = (a > b.len - b.head ? b.headW : b.w) / 2 - 0.05; posts.push({ a, c, y: top + 0.3 }, { a, c: -c, y: top + 0.3 }); }   // piles
  for (const s of [-1, 1]) {
    posts.push({ a: b.len - 0.2, c: s * (b.headW / 2 - 0.05), y: top + 0.6 });                              // the tall mooring posts at the head
    posts.push({ a: b.len - b.head - 0.4, c: s * (b.w / 2 - 0.22), y: top + 0.3 });                          // lathe bollards
    if (b.len > 14) posts.push({ a: (b.len - b.head) * 0.5, c: s * (b.w / 2 - 0.22), y: top + 0.3 });
  }
  const side = { c: b.headW / 2, from: b.len - b.head, to: b.len };
  return { id, name, x: b.x0, z: b.z0, dx: b.dx, dz: b.dz, len: b.len, y: top, left: side, right: side, posts };
}
/**
 * S-08 (Phase 14): the walkway of a shore.js dock as a berth too, each side from the root to where the wider head begins, so a
 * boat can lie along the whole jetty where the water is deep enough and not only at its head. Her hull keeps short of the head
 * (wall). The same piles and bollards (shoreDockSpec's posts: those on the walkway are the ones near enough to this face).
 */
export function shoreWalkSpec(id, name, b) {
  const H = shoreDockSpec(id, name, b), to = b.len - b.head;
  if (!(to > DOCK.minBear) || !(b.headW > b.w)) return null;
  const side = { c: b.w / 2 + 0.07, from: 0, to, wall: true };   // the kerb timber's outer face
  return { ...H, id: id + 'w', left: side, right: side };
}
/** The Driftwood Key jetty (world.js addDock): it runs north from the beach, its head is wider on the east side only. */
export function homeDockSpec(D, deck) {
  const len = D.zroot - D.zend, top = deck?.y ?? D.y + 0.06, posts = [];
  for (let z = D.zroot - 1; z > D.zend + 0.2; z -= 3.4) { const a = D.zroot - z, wide = z < D.zend + 3.6; posts.push({ a, c: -1.1, y: top + 0.3 }, { a, c: 1.1 + (wide ? 1.6 : 0), y: top + 0.3 }); }
  posts.push({ a: len + 0.1, c: 2.35, y: top + 0.6 }, { a: len + 0.1, c: -1.1, y: top + 0.6 });   // the two end posts
  // dx, dz = (0, -1): across to the right is (1, 0), east. The west face is the straight walkway, the east face is the head.
  return { id: 'home', name: 'Driftwood Key jetty', x: D.x, z: D.zroot, dx: 0, dz: -1, len, y: top,
    left: { c: 1.15, from: 0, to: len + 0.2 }, right: { c: 2.75, from: len - 3.6, to: len + 0.2 }, posts };
}
/** S-08: the Key jetty's east walkway, from the beach to where the head widens (the west side is one straight face already). */
export function homeWalkSpec(D, deck) {
  const H = homeDockSpec(D, deck);
  return { ...H, id: 'homew', left: null, right: { c: 1.15, from: 0, to: H.len - 3.6, wall: true } };
}
/** The Gullhaven quay (town.js layout.quay, town-kit.js buildQuay): stone, 4.2 m wide, bollards every 5 m, fender timbers every 3.1 m. */
export function quaySpec(Q) {
  const posts = [], timbers = [];
  for (let a = 3; a < Q.len - 0.5; a += 5) for (const s of [-1, 1]) posts.push({ a, c: s * (2.1 - 0.42), y: Q.y + 0.45 });
  for (let a = 1.8; a < Q.len - 0.6; a += 3.1) timbers.push(a);
  const side = { c: 2.1 + 0.15, from: 0, to: Q.len };   // the fender timbers stand 0.15 m proud of the stone
  return { id: 'gull', name: 'Gullhaven quay', x: Q.root.x, z: Q.root.z, dx: Q.dv[0], dz: Q.dv[1], len: Q.len, y: Q.y, left: side, right: side, posts, timbers };
}

// ───────────────────────────── Lying alongside: where, and with which lines ─────────────────────────────
const _fit = { ok: false, shallow: false, berth: null, side: 1, face: 1, gap: 0, a: 0, aNom: 0, sin: 0 };
/**
 * How the boat at (x, z, heading) lies to berth B. Fills `out`: side (+1 her port side to the dock, -1 starboard), face
 * (+1 bow along the berth's axis), gap (her widest side to the face, m), a (her middle, metres along), aNom (where the
 * lines will bring it), ok (close, parallel and alongside enough to throw the lines). deep(a, face): is there water
 * enough for her with her middle at a? Given, her place is moved along the face to the nearest that has it; with none,
 * shallow is set and ok is false.
 */
export function fitBerth(B, H, x, z, heading, out = _fit, deep = null) {
  const fx = Math.sin(heading), fz = Math.cos(heading), lx = fz, lz = -fx;
  const cx = x + fx * H.zm, cz = z + fz * H.zm;
  const fa = fx * B.ax + fz * B.az, fn = fx * B.nx + fz * B.nz;
  out.berth = B; out.face = fa >= 0 ? 1 : -1; out.side = lx * B.nx + lz * B.nz <= 0 ? 1 : -1; out.sin = fn;
  out.a = (cx - B.ox) * B.ax + (cz - B.oz) * B.az; out.gap = (cx - B.ox) * B.nx + (cz - B.oz) * B.nz - H.bmax;
  // the stretch of side that takes fenders, in metres along the face about her middle
  const r0 = out.face * (H.zf0 - H.zm), r1 = out.face * (H.zf1 - H.zm), lo = Math.min(r0, r1), hi = Math.max(r0, r1);
  let c0 = B.a0 - lo, c1 = B.a1 - hi;
  if (c0 > c1) c0 = c1 = (B.a0 + B.a1) / 2 - (lo + hi) / 2;
  // a walkway face that runs into a wider head (B.wall): her stem or stern may not reach the head's corner
  const cap = B.wall ? B.f1 - 0.3 - Math.max(out.face * (H.z1 - H.zm), out.face * (H.z0 - H.zm)) : Infinity;
  const tooLong = cap < c0;
  if (c1 > cap) c1 = Math.max(c0, cap);
  // and, where the dock is long enough, her two cleats between its outermost ones, so each line has a cleat to lead to
  let m0 = Infinity, m1 = -Infinity; for (const c of B.cleats) { if (c.a < m0) m0 = c.a; if (c.a > m1) m1 = c.a; }
  const q0 = out.face * (H.bow.z - H.zm), q1 = out.face * (H.stern.z - H.zm), e0 = m0 + 0.3 - Math.min(q0, q1), e1 = m1 - 0.3 - Math.max(q0, q1);
  if (e0 <= e1) { const k0 = Math.max(c0, e0), k1 = Math.min(c1, e1); if (k0 <= k1) { c0 = k0; c1 = k1; } else c0 = c1 = clamp((e0 + e1) / 2, c0, c1); }
  let aN = clamp(out.a, c0, c1); out.shallow = false;
  if (deep && !deep(aN, out.face)) {
    let found = false;
    for (let d = 0.25; !found && (aN - d >= B.a0 - lo || aN + d <= B.a1 - hi); d += 0.25) for (const q of [aN + d, aN - d]) if (q >= B.a0 - lo && q <= B.a1 - hi && q <= cap && deep(q, out.face)) { aN = q; found = true; break; }
    out.shallow = !found;
  }
  out.aNom = aN;
  out.ok = !out.shallow && !tooLong && Math.abs(fn) <= Math.sin(DOCK.angle) && out.gap <= DOCK.reach && out.gap >= -DOCK.inside && Math.abs(out.a - out.aNom) <= DOCK.along + 0.2 * H.L;
  return out;
}
// The dock cleat for a line from her cleat at `from` (metres along the face) that should lead `want` metres along
// (+ ahead of her, - astern; face turns that into the berth's direction). One that leads the wrong way is a last resort.
function pickCleat(B, from, want, face, inw) {
  let best = 0, bd = 1e9;
  for (let i = 0; i < B.cleats.length; i++) {
    const c = B.cleats[i], l = (c.a - from) * face;
    const d = Math.abs(l - want) + 0.6 * c.inb + (l * Math.sign(want) < 0.25 ? 8 : 0) + 4 * Math.max(0, DOCK.line.short - Math.hypot(l, inw + c.inb));
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/**
 * Make her fast. B: the berth, H: her hull, fit: { side, face, aNom } (fitBerth), pose: { x, z, heading, vx, vz, w } of
 * the boat's origin now. opts: { settled (true: the lines are already at their length, as after a load), y (her height now) }. -> the mooring M that stepMooring moves.
 */
export function makeFast(B, H, fit, pose, opts = {}) {
  const P = DOCK, side = fit.side, face = fit.face, aNom = fit.aNom;
  // the nominal berth: parallel, her widest side a squeezed fender off the face
  const dNom = H.bmax + H.D * P.fender.set, thN = Math.atan2(B.ax * face, B.az * face);
  const xN = B.ox + B.ax * aNom + B.nx * dNom, zN = B.oz + B.az * aNom + B.nz * dNom;   // her middle
  const fNx = Math.sin(thN), fNz = Math.cos(thN), lNx = fNz, lNz = -fNx;
  const alongOf = (lz) => aNom + face * (lz - H.zm);
  // fenders: on the stretch of her side that is both flat and against the face
  const r0 = Math.max(Math.min(alongOf(H.zf0), alongOf(H.zf1)), B.a0), r1 = Math.min(Math.max(alongOf(H.zf0), alongOf(H.zf1)), B.a1);
  const span = Math.max(0, r1 - r0), nf = clamp(1 + Math.round(span / P.fender.every), 2, P.fender.most), fend = [];
  const mid = span > 0 ? (r0 + r1) / 2 : clamp(aNom, B.a0, B.a1), half = Math.max(span / 2, 0.3);
  for (let i = 0; i < nf; i++) {
    let a = mid + half * (nf === 1 ? 0 : 2 * i / (nf - 1) - 1);
    for (const fa of B.fenders) if (Math.abs(fa - a) < P.fender.snap && fa >= r0 - 0.05 && fa <= r1 + 0.05 && !fend.some((q) => Math.abs(q.a - fa) < 0.5)) { a = fa; break; }
    const lz = clamp(H.zm + face * (a - aNom), H.z0, H.z1);
    const yf = H.at(H.s, lz) - 0.12 - 0.5 * P.fender.len * H.D;   // it hangs from the rail on a short lanyard
    fend.push({ a, lz, zr: lz - H.zm, b: H.at(H.b, lz), s: H.at(H.s, lz), y: Math.max(yf, 0.12), hb: 0, c: 0, g: 0 });
  }
  for (const f of fend) f.hb = H.half(f.lz, f.y);
  // lines: a bow line leading ahead and a stern line leading astern, and a spring from each end leading the other way.
  // Four lines hold both her ends in and stop her ranging along the dock; two alone would let her pivot on her fenders.
  // Where the dock is too short for a lead (she overhangs its end) two lines can come to the same cleat: one is rigged.
  const lead = clamp(P.line.lead * H.L, P.line.leadMin, P.line.leadMax), spring = clamp(P.line.spring * H.L, P.line.leadMin, P.line.springMax);
  const lines = [];
  const mkLine = (name, end, bc, want) => {
    const ic = pickCleat(B, alongOf(bc.z), want, face, dNom - bc.x);
    if (lines.some((q) => q.end === end && q.cleat === ic)) return;
    const c = B.cleats[ic], L = { name, end, cleat: ic, lx: side * bc.x, ly: bc.y, lz: bc.z, zr: bc.z - H.zm,
      cx: B.ox + B.ax * c.a - B.nx * c.inb, cy: c.y, cz: B.oz + B.az * c.a - B.nz * c.inb,
      hn: 0, nfrac: 0, afrac: 0, pre: 0, rest: 0, paid: 0, len: 0, hlen: 0, tension: 0, sag: 0, px: 0, py: 0, pz: 0 };
    const px = xN + fNx * L.zr + lNx * L.lx, pz = zN + fNz * L.zr + lNz * L.lx;
    L.hn = Math.max(0.3, Math.hypot(L.cx - px, L.cz - pz));   // its length in plan with her at her berth
    L.nfrac = Math.max(0.08, -((L.cx - px) * B.nx + (L.cz - pz) * B.nz) / L.hn);         // how much of its pull draws her in
    L.afrac = ((L.cx - px) * B.ax + (L.cz - pz) * B.az) * face / L.hn;                     // and how much draws her ahead (+) or astern (-)
    lines.push(L);
  };
  mkLine('Bow line', 0, H.bow, lead); mkLine('Stern line', 1, H.stern, -lead);
  mkLine('Fore spring', 0, H.bow, -spring); mkLine('Aft spring', 1, H.stern, spring);
  // pre-stretch: at the nominal berth the lines pull her in as hard as the fenders push her off, each end with its share
  // (by the lever about the fenders), and the two lines of an end pull against each other along the dock.
  { let push = 0, zc = 0; for (const f of fend) { const c = Math.max(0, H.D - (dNom - f.b)); push += P.fender.k * c + P.fender.k3 * c * c * c / (H.D * H.D); zc += f.zr / fend.length; }
    const zb = H.bow.z - H.zm, zs = H.stern.z - H.zm, sb = clamp((zc - zs) / (zb - zs), 0.15, 0.85);
    const preOf = (T) => clamp((-P.line.k + Math.sqrt(P.line.k * P.line.k + 4 * P.line.k2 * T)) / (2 * P.line.k2), 0, P.line.pre);   // the strain that gives tension T
    for (const end of [0, 1]) {
      const E = lines.filter((q) => q.end === end), S = push * (end ? 1 - sb : sb);
      if (E.length === 2 && E[0].afrac * E[1].afrac < -1e-4) {
        const r = Math.abs(E[0].afrac / E[1].afrac), T0 = S / (E[0].nfrac + E[1].nfrac * r);
        E[0].pre = preOf(T0); E[1].pre = preOf(T0 * r);
      } else for (const q of E) q.pre = preOf(S / E.length / q.nfrac);
    } }
  const M = { berth: B, hull: H, side, face, aNom, dNom, thN, xN, zN, lines, fend,
    x: pose.x + Math.sin(pose.heading) * H.zm, z: pose.z + Math.cos(pose.heading) * H.zm, th: pose.heading,
    vx: pose.vx || 0, vz: pose.vz || 0, w: pose.w || 0,
    phase: 'fast', t: 0, pen: 0, minGap: 0, lowGap: Infinity, maxStretch: 0, maxSpeed: 0,
    env: { ax: 0, az: 0, y: opts.y ?? 0, roll: 0, pitch: 0 } };
  // her heading is kept within half a turn of the berth's, so the lines never wind her round
  M.th = thN + Math.atan2(Math.sin(M.th - thN), Math.cos(M.th - thN));
  measure(M);
  M.pen = Math.max(0, deficit(M));                      // she may start overlapping the face: she is eased out, never pushed in
  for (const L of lines) { L.rest = L.hn / (1 + L.pre); L.paid = opts.settled ? L.rest : Math.max(L.rest, L.hlen + 0.05); }
  return M;
}

// Where things are right now (world): the lines' ends on her rail, their lengths, the fenders' gaps.
function measure(M) {
  const H = M.hull, B = M.berth, E = M.env, fx = Math.sin(M.th), fz = Math.cos(M.th), lx = fz, lz = -fx;
  const cr = Math.cos(E.roll), sr = Math.sin(E.roll), sp = Math.sin(E.pitch);
  for (const L of M.lines) {
    const xr = L.lx * cr - L.ly * sr;
    L.px = M.x + fx * L.zr + lx * xr; L.pz = M.z + fz * L.zr + lz * xr; L.py = E.y + L.ly * cr + L.lx * sr + L.lz * sp;
    L.hlen = Math.hypot(L.cx - L.px, L.cz - L.pz); L.len = Math.hypot(L.hlen, L.cy - L.py);
  }
  const d0 = (M.x - B.ox) * B.nx + (M.z - B.oz) * B.nz, fn = fx * B.nx + fz * B.nz, ln = (lx * B.nx + lz * B.nz) * M.side, lean = Math.max(0, -M.side * sr);
  for (const f of M.fend) { f.g = d0 + f.zr * fn + (f.b * cr + f.s * lean) * ln; f.c = Math.max(0, H.D - f.g); }
  const g = sideGap(M, M.x, M.z, M.th, cr, sr, Math.cos(E.pitch), sp);
  M.minGap = g;
  return g;
}
// Her side as ocean.js draws it: the boat's group turns her by roll, then pitch, then heading (rotation order YXZ, about
// her origin, hull.zm astern of her middle), so a station's side lies out by its half breadth and swings with the roll,
// and a pitched bow or stern moves along her length, which counts across the face when she lies a little skew. Every
// station at five heights from near the keel to the sheer (the same points tests/dock/dock.mjs and clearance() look at):
// the least distance of any of them from the face, with her middle at (x, z) and heading th. Exact for the drawn hull.
// Only where the face is (B.f0 to B.f1): a long boat at a short jetty head has her ends out past it, over open water or
// beside a narrower walkway, and a rule there would pin her quarter to a wall that is not there.
export const SIDE_U = [0.2, 0.4, 0.6, 0.8, 1];
function sidePoints(H) {
  if (!H.pts) {
    const P = new Float64Array(H.n * SIDE_U.length * 3); let i = 0;
    for (let j = 0; j < H.n; j++) for (const u of SIDE_U) { P[i++] = H.b[j] * Math.pow(u, H.p[j]); P[i++] = H.k[j] + (H.s[j] - H.k[j]) * u; P[i++] = H.z[j]; }
    H.pts = P;
  }
  return H.pts;
}
export function sideGap(M, x, z, th, cr, sr, cp, sp, top = Infinity, y0 = 0) {
  const H = M.hull, B = M.berth, P = sidePoints(H), nu = SIDE_U.length, fx = Math.sin(th), fz = Math.cos(th), sd = M.side;
  const fn = fx * B.nx + fz * B.nz, lnR = fz * B.nx - fx * B.nz, fa = fx * B.ax + fz * B.az, laR = fz * B.ax - fx * B.az;
  const ox = x - fx * H.zm, oz = z - fz * H.zm, o = (ox - B.ox) * B.nx + (oz - B.oz) * B.nz, oa = (ox - B.ox) * B.ax + (oz - B.oz) * B.az;
  const f0 = B.f0 ?? -Infinity, f1 = B.f1 ?? Infinity, pa = _pa, pd = _pd;
  let g = Infinity;
  for (let j = 0, i = 0; j < H.n; j++) for (let u = 0; u < nu; u++, i += 3) {
    const hb = sd * P[i], y = P[i + 1], x1 = hb * cr - y * sr, y1 = hb * sr + y * cr, z2 = P[i + 2] * cp - y1 * sp;
    let a = oa + x1 * laR + z2 * fa, d = o + x1 * lnR + z2 * fn;
    if (top < Infinity && y0 + y1 * cp + P[i + 2] * sp > top) { a = NaN; d = Infinity; }   // above the dock: she may lean over it (clearance() only)
    if (a >= f0 && a <= f1 && d < g) g = d;
    // the face ends: where her side runs past an end of it, her side there (between this station and the last) is what meets its corner
    if (j > 0 && pd[u] !== Infinity && d !== Infinity) {
      const a0 = pa[u], d0 = pd[u];
      if ((a0 - f0) * (a - f0) < 0) { const q = d0 + (d - d0) * (f0 - a0) / (a - a0); if (q < g) g = q; }
      if ((a0 - f1) * (a - f1) < 0) { const q = d0 + (d - d0) * (f1 - a0) / (a - a0); if (q < g) g = q; }
    }
    pa[u] = a; pd[u] = d;
  }
  return g;
}
const _pa = new Float64Array(8), _pd = new Float64Array(8);
// How far she is inside what is allowed: her bare side nearer than hull.clear, or a fender flatter than it goes.
function deficit(M) {
  let d = DOCK.hull.clear - M.minGap;
  const fmin = DOCK.fender.min * M.hull.D;
  if (M.phase !== 'gone') for (const f of M.fend) if (fmin - f.g > d) d = fmin - f.g;
  return d;
}

/**
 * Move a moored boat by dt seconds. env: { ax, az (push of wind and swell, m/s^2, world), y (her height now), roll,
 * pitch (rad, as ocean.js draws them) }. Steps of at most DOCK.substep, so the result does not depend on the frame rate.
 */
export function stepMooring(M, dtIn, env) {
  const P = DOCK, H = M.hull, B = M.berth, dt = clamp(dtIn || 0, 0, 0.25);
  if (env) { M.env.ax = env.ax || 0; M.env.az = env.az || 0; M.env.y = env.y || 0; M.env.roll = env.roll || 0; M.env.pitch = env.pitch || 0; }
  if (dt <= 0) return M;
  const E = M.env, fast = M.phase === 'fast', n = Math.max(1, Math.ceil(dt / P.substep - 1e-9)), h = dt / n, kz2 = H.kz * H.kz;
  const cr = Math.cos(E.roll), sr = Math.sin(E.roll), cp = Math.cos(E.pitch), sp = Math.sin(E.pitch), lean = Math.max(0, -M.side * sr), cMax = H.D * (1 - P.fender.min);
  // the lines are hauled in by hand to the length that holds her at her berth
  if (fast) for (const L of M.lines) L.paid += clamp(L.rest - L.paid, -P.line.haul * dt, P.line.haul * dt);
  const ks = Math.exp(-P.water.surge * h), kw = Math.exp(-(fast ? P.water.sway : P.cast.sway) * h), ky = Math.exp(-P.water.yaw * h);
  for (let it = 0; it < n; it++) {
    const fx = Math.sin(M.th), fz = Math.cos(M.th), lx = fz, lz = -fx;
    let ax = E.ax, az = E.az, al = 0;
    if (!fast && M.minGap < P.cast.poleReach) { const q = P.cast.pole + Math.max(0, -(E.ax * B.nx + E.az * B.nz)); ax += B.nx * q; az += B.nz * q; }   // the boat hook, against a wind that pins her
    if (fast) for (const L of M.lines) {
      const xr = L.lx * cr - L.ly * sr, jx = L.zr * lx - xr * fx, jz = L.zr * lz - xr * fz;   // d(point)/d(heading)
      const dx = L.cx - (M.x + fx * L.zr + lx * xr), dz = L.cz - (M.z + fz * L.zr + lz * xr);
      const len = Math.hypot(dx, dz), s = len - L.paid;   // in plan: her rise and fall is let run (see the top of the file)
      if (s <= 0) continue;
      const rate = -(dx * (M.vx + M.w * jx) + dz * (M.vz + M.w * jz)) / len;   // how fast it is being stretched
      const e = s / L.paid, T = Math.min(P.line.max, P.line.k * e + P.line.k2 * e * e + P.line.c * Math.max(0, rate)) / len;
      ax += T * dx; az += T * dz; al += T * (dx * jx + dz * jz) / kz2;
    }
    if (M.phase !== 'gone') {
      const d0 = (M.x - B.ox) * B.nx + (M.z - B.oz) * B.nz, fn = fx * B.nx + fz * B.nz, ln = (lx * B.nx + lz * B.nz) * M.side;
      for (const f of M.fend) {
        const ext = f.b * cr + f.s * lean, c = Math.min(H.D - (d0 + f.zr * fn + ext * ln), cMax);   // (beyond flat it pushes no harder: a boat that began inside the face is eased out)
        if (c <= 0) continue;
        const jx = f.zr * lx - M.side * ext * fx, jz = f.zr * lz - M.side * ext * fz;
        const vx = M.vx + M.w * jx, vz = M.vz + M.w * jz, vn = vx * B.nx + vz * B.nz, va = vx * B.ax + vz * B.az;
        const F = clamp(P.fender.k * c + P.fender.k3 * c * c * c / (H.D * H.D) - P.fender.c * vn, 0, P.fender.max);
        const Ft = -P.fender.mu * F * clamp(va / 0.05, -1, 1);   // it drags along the face
        const Fx = F * B.nx + Ft * B.ax, Fz = F * B.nz + Ft * B.az;
        ax += Fx; az += Fz; al += (Fx * jx + Fz * jz) / kz2;
      }
    }
    M.vx += ax * h; M.vz += az * h; M.w += al * h;
    const vf = (M.vx * fx + M.vz * fz) * ks, vl = (M.vx * lx + M.vz * lz) * kw;   // the water stops her: more across than along
    M.vx = fx * vf + lx * vl; M.vz = fz * vf + lz * vl; M.w *= ky;
    M.x += M.vx * h; M.z += M.vz * h; M.th += M.w * h;
    // the hard rule: her side never comes nearer the face than allowed (nearer than it began, if she began inside)
    {
      const fx2 = Math.sin(M.th), fz2 = Math.cos(M.th), d0 = (M.x - B.ox) * B.nx + (M.z - B.oz) * B.nz, fn = fx2 * B.nx + fz2 * B.nz, ln = (fz2 * B.nx - fx2 * B.nz) * M.side;
      let df = -Infinity, d = P.hull.clear - sideGap(M, M.x, M.z, M.th, cr, sr, cp, sp);   // her side as drawn, not only its widest line
      if (M.phase !== 'gone') { const fmin = P.fender.min * H.D; for (const f of M.fend) { const gf = d0 + f.zr * fn + (f.b * cr + f.s * lean) * ln; if (fmin - gf > df) df = fmin - gf; } if (df > d) d = df; }
      if (d > M.pen) {
        const push = d - M.pen; M.x += B.nx * push; M.z += B.nz * push;
        const vn = M.vx * B.nx + M.vz * B.nz; if (vn < 0) { M.vx -= B.nx * vn; M.vz -= B.nz * vn; }
      } else if (d < M.pen) M.pen = Math.max(0, d);
    }
  }
  M.t += dt;
  measure(M);
  if (M.minGap < M.lowGap) M.lowGap = M.minGap;
  for (const L of M.lines) { L.tension = fast ? Math.max(0, L.hlen - L.paid) : 0; if (fast && M.t > 8 && L.tension / L.paid > M.maxStretch) M.maxStretch = L.tension / L.paid; }
  const spd = Math.hypot(M.vx, M.vz); if (spd > M.maxSpeed) M.maxSpeed = spd;
  return M;
}
/** Let go: the lines come aboard, she is shoved off the face and drifts on her fenders. */
export function letGo(M) {
  if (M.phase !== 'fast') return;
  M.phase = 'adrift'; M.t = 0;
  M.vx += M.berth.nx * DOCK.cast.shove; M.vz += M.berth.nz * DOCK.cast.shove;
}

// ───────────────────────────── The game module ─────────────────────────────
export function createDocking({ scene, world, boat, player, ocean, state, net = null, sharedW = null, town = null, yard = null, crew = null, camera = null }) {
  const townOf = typeof town === 'function' ? town : () => town;
  const mode = () => (net && net.mode) || 'solo';
  const tierNow = () => (yard && yard.shown ? yard.shown.tier | 0 : 0);
  const seabed = (x, z) => world.groundAt(x, z);
  const st = () => boat.debug.st;
  let clock = 0, pubM = null, M = null, pending = null, pendT = 0, pendLaid = false, cand = null, guest = false, lastX = NaN, lastZ = NaN, tierOf = -1;

  // ── berths: the home jetty, every loaded island's docks, the quay once the town is laid out, and docks other modules add ──
  let list = [], sig = '', scanT = 0;
  const gk = ['', 0, 0, 0, 0, ''];   // the host's mooring as a guest last drew it
  const extra = [];
  function scan() {
    const home = atHome();   // Phase 11 (2.2): away from home only the current region's islands and berths (regiongate.js here)
    let s = home ? '' : 'away:';
    const T = home ? townOf() : null, Q = T && T.layout && T.layout.quay;
    if (Q) s += 'q';
    for (const r of world.islands || []) if (r.loaded && here(r)) for (const d of r.docks || []) if (d.berth) s += r.id + d.berth.len;
    s += ':' + extra.length;
    if (s === sig) return;
    sig = s; list = [];
    if (world.dock) list.push(...dockBerths(homeDockSpec(world.dock, world.dockDeck), seabed), ...dockBerths(homeWalkSpec(world.dock, world.dockDeck), seabed));
    for (const r of world.islands || []) if (r.loaded && here(r)) {
      let i = 0;
      for (const d of r.docks || []) if (d.berth) {
        const id = `${r.id}${i++ || ''}`, wk = shoreWalkSpec(id, `${r.name} jetty`, d.berth);
        list.push(...dockBerths(shoreDockSpec(id, `${r.name} jetty`, d.berth), seabed), ...(wk ? dockBerths(wk, seabed) : []));
      }
    }
    if (Q) list.push(...dockBerths(quaySpec(Q), seabed));
    for (const e of extra) if (here(e)) list.push(...dockBerths(e, seabed));
  }
  const berthById = (id) => { for (const b of list) if (b.id === id) return b; return null; };

  // ── what is drawn: two ropes (world space) and her rope fenders (they hang from her rail, so they are her children) ──
  const R = makeRopes(4 * 10 + 4 * 3 + DOCK.fender.most, makeToonMaterial({ color: '#c9b182', key: 'dock-rope' }));
  R.mesh.castShadow = false; R.mesh.visible = false; R.mesh.name = 'dock-lines'; scene.add(R.mesh);
  const fGeo = new THREE.LatheGeometry([[0, -0.5], [0.3, -0.47], [0.47, -0.36], [0.5, -0.2], [0.5, 0.2], [0.47, 0.36], [0.3, 0.47], [0, 0.5]].map((p) => new THREE.Vector2(p[0], p[1])), 8);
  const fMesh = new THREE.InstancedMesh(fGeo, makeToonMaterial({ color: '#b3925e', key: 'dock-fender' }), DOCK.fender.most);
  fMesh.castShadow = false; fMesh.frustumCulled = false; fMesh.visible = false; fMesh.name = 'dock-fenders'; boat.group.add(fMesh);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  function draw(dt) {
    const on = !!M;
    if (R.mesh.visible !== on) R.mesh.visible = on;
    if (fMesh.visible !== on) fMesh.visible = on;
    if (!on) return;
    const H = M.hull, D = H.D, S = st(), y0 = boat.position.y;
    // fenders, in the boat's frame: squeezed across, a little fatter along
    const nf = M.phase === 'gone' ? 0 : M.fend.length;
    for (let i = 0; i < nf; i++) {
      const f = M.fend[i], q = clamp(1 - f.c / D, DOCK.fender.min, 1);
      _p.set(M.side * (f.hb + 0.5 * D * q), f.y, f.lz); _s.set(D * q, D * DOCK.fender.len, D * (1 + 0.5 * (1 - q)));
      fMesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    }
    if (fMesh.count !== nf) fMesh.count = nf;
    fMesh.instanceMatrix.needsUpdate = true;
    R.minR = camera ? Math.max(0, camera.position.distanceTo(boat.position) * 0.0006) : 0;
    R.begin();
    if (M.phase === 'fast') for (const L of M.lines) {
      const slack = Math.max(0, L.paid - L.hlen), e = Math.max(0, L.hlen - L.paid) / L.paid, T = DOCK.line.k * e + DOCK.line.k2 * e * e;
      // slack, it hangs in a bight; taut, it still droops under its own weight, less the harder it pulls
      const want = Math.min(DOCK.line.sagMax, Math.sqrt(0.375 * L.len * slack) + L.len * Math.min(DOCK.line.sagEase, DOCK.line.sagTaut * 1.15 / (0.15 + T)));
      L.sag += (want - L.sag) * Math.min(1, dt * 6);
      R.sag(L.px, L.py, L.pz, L.cx, L.cy - 0.08, L.cz, L.sag, DOCK.line.r, 10);
      for (let k = 0; k < 3; k++) {   // a turn round the bollard
        const a0 = k * TAU / 3, a1 = (k + 1) * TAU / 3;
        R.seg(L.cx + 0.15 * Math.sin(a0), L.cy - 0.08, L.cz + 0.15 * Math.cos(a0), L.cx + 0.15 * Math.sin(a1), L.cy - 0.08, L.cz + 0.15 * Math.cos(a1), DOCK.line.r);
      }
    }
    // the fenders' lanyards (world space, like the lines)
    const fx = Math.sin(boat.heading), fz = Math.cos(boat.heading), lx = fz, lz = -fx, cr = Math.cos(S.roll), sr = Math.sin(S.roll), sp = Math.sin(S.pitch);
    for (let i = 0; i < nf; i++) {
      const f = M.fend[i], xa = M.side * f.hb, ya = f.y + 0.5 * D * DOCK.fender.len, xb = M.side * f.b * 0.97, yb = f.s + 0.02;
      const wa = xa * cr - ya * sr, wb = xb * cr - yb * sr;
      R.seg(boat.position.x + fx * f.lz + lx * wa, y0 + ya * cr + xa * sr + f.lz * sp, boat.position.z + fz * f.lz + lz * wa,
        boat.position.x + fx * f.lz + lx * wb, y0 + yb * cr + xb * sr + f.lz * sp, boat.position.z + fz * f.lz + lz * wb, DOCK.line.r * 0.6);
    }
    R.end();
  }

  // ── the hook ocean.js calls in place of its sailing (or anchor) forces while she is made fast ──
  const hook = {
    on: false, x: 0, z: 0,
    step(dt, t, S, b, TU, wx, wz, wsp) {
      if (!M) { if (!pending) hook.on = false; return; }
      const p = b.position, H = M.hull, f0x = Math.sin(b.heading), f0z = Math.cos(b.heading);
      if (Number.isFinite(lastX) && Math.hypot(p.x - lastX, p.z - lastZ) > DOCK.jump) { release(true); hook.x = p.x; hook.z = p.z; return; }   // something else moved her: let go
      const e = Math.max(1.5, 0.22 * H.L), k = -G * DOCK.swell / (2 * e), f = ocean.feelAt ?? ocean.heightAt;   // (with the wake of whoever goes by: she surges, her lines take it)
      let sx = k * (f(M.x + e, M.z, t, b.group) - f(M.x - e, M.z, t, b.group)), sz = k * (f(M.x, M.z + e, t, b.group) - f(M.x, M.z - e, t, b.group));
      const sl = Math.hypot(sx, sz); if (sl > DOCK.swellMax) { sx *= DOCK.swellMax / sl; sz *= DOCK.swellMax / sl; }
      const wk = DOCK.wind * Math.min(wsp, DOCK.windMax);
      const E = M.env; E.ax = sx + wk * wx; E.az = sz + wk * wz; E.y = p.y; E.roll = S.roll + S.rollV * dt; E.pitch = S.pitch;
      stepMooring(M, dt, null);
      // ocean.js takes her heading from here and her place from place() below; speed and leeway are what she is really doing
      b.heading = M.th; S.yawRate = M.w;
      b.speed = M.vx * f0x + M.vz * f0z; S.lee = M.vx * f0z - M.vz * f0x;
      hook.x = M.x - Math.sin(M.th) * H.zm; hook.z = M.z - Math.cos(M.th) * H.zm;
      if (M.phase === 'adrift' && M.t >= DOCK.cast.time) release(false);
    },
    place(pos) { pos.x = hook.x; pos.z = hook.z; lastX = pos.x; lastZ = pos.z; },
  };
  boat.moor = hook;
  function release(quiet) {   // she is free: ocean.js sails her from the next step on, with the way she has
    if (M && !quiet) { const S = st(), f0x = Math.sin(boat.heading), f0z = Math.cos(boat.heading); boat.speed = M.vx * f0x + M.vz * f0z; S.lee = M.vx * f0z - M.vz * f0x; S.yawRate = M.w; }
    M = null; hook.on = false; lastX = lastZ = NaN;
  }

  // A saved mooring not made fast again yet (her island or Gullhaven's quay is still being laid out after Continue): she is held
  // where she was saved (hook.on, update below), and everything that asks reads her as moored, so she is never "cast off" for
  // those first seconds. Never on a co-op guest (the host's boat is the host's).
  const waiting = () => !M && !!pending && !boat.puppet && mode() !== 'guest';
  const poseNow = () => { const S = st(), fx = Math.sin(boat.heading), fz = Math.cos(boat.heading); return { x: boat.position.x, z: boat.position.z, heading: boat.heading, vx: fx * boat.speed + fz * S.lee, vz: fz * boat.speed - fx * S.lee, w: S.yawRate }; };
  const record = () => (M ? { id: M.berth.id, side: M.side, face: M.face, a: Math.round(M.aNom * 100) / 100 } : null);
  function attach(B, fit, opts) {
    M = makeFast(B, hullFor(tierNow()), fit, poseNow(), { ...opts, y: boat.position.y }); tierOf = M.hull.tier;
    hook.on = mode() !== 'guest'; hook.x = boat.position.x; hook.z = boat.position.z; lastX = lastZ = NaN;
    if (mode() !== 'guest') { state.g.dock = record(); state.emit('change'); }
  }
  /** The berth she could be made fast to right now, or null. */
  let deepB = null, deepH = null, shallowSeen = false;
  const deep = (a, face) => {   // water enough under her keel with her middle at a (the same probes her grounding uses)
    const need = boat.tune?.ground ?? 0.8, dN = deepH.bmax + deepH.D * DOCK.fender.set, pr = boat.tune?.probes;
    for (let i = 0, n = pr ? pr.length : 1; i < n; i++) { const al = a + face * ((pr ? pr[i] : 0) - deepH.zm); if (seabed(deepB.ox + deepB.ax * al + deepB.nx * dN, deepB.oz + deepB.az * al + deepB.nz * dN) > -need) return false; }
    return true;
  };
  function candidate() {
    if (RIG[tierNow()] && RIG[tierNow()].barque) return null;   // (no berth takes her: tryMoor says why, the sail hint too)
    const H = hullFor(tierNow()), p = boat.position; let best = null, bg = Infinity;
    deepH = H; shallowSeen = false;
    for (const B of list) {
      if (Math.abs(p.x - B.ox) + Math.abs(p.z - B.oz) > DOCK.seek + B.a1) continue;
      deepB = B; const f = fitBerth(B, H, p.x, p.z, boat.heading, _fit, deep); if (f.ok && Math.abs(f.gap) < bg) { bg = Math.abs(f.gap); best = B; }   // the face her side lies nearest (a walkway or the head beyond it)
      if (f.shallow && Math.abs(f.sin) <= Math.sin(DOCK.angle) && f.gap <= DOCK.reach && f.gap >= -DOCK.inside) shallowSeen = true;
    }
    if (!best) return null;
    deepB = best; return { ...fitBerth(best, H, p.x, p.z, boat.heading, _fit, deep) };
  }
  function tryMoor() {
    if (M || waiting()) return { ok: true, text: '' };
    if (RIG[tierNow()] && RIG[tierNow()].barque) return { ok: false, text: NO_MOOR };   // she anchors off (barque.js; the harbour tow, tow.js)
    scan(); const c = candidate();
    if (!c) return { ok: false, text: shallowSeen ? `Too shallow to lie alongside here. She needs ${(boat.tune?.ground ?? 0.8).toFixed(1)} m of water.` : 'No berth within reach. Bring her alongside a dock, slowly and nearly parallel.' };
    if (boat.anchorState && boat.anchorState !== 'up') return { ok: false, text: 'The anchor is down. Weigh it before you throw the lines.' };
    const v = Math.hypot(boat.speed, st().lee);
    if (v > DOCK.speed) return { ok: false, text: `Too fast to throw the lines. Slow to under ${(DOCK.speed * KN).toFixed(1)} knots; she is doing ${(v * KN).toFixed(1)}.` };
    const B = c.berth;
    attach(B, c);
    return { ok: true, text: `Lines ashore. She is made fast to the ${B.name}.` };
  }
  function castOff() {
    if (!M || M.phase !== 'fast') return { ok: true, text: '' };
    letGo(M); state.g.dock = null; state.emit('change');
    return { ok: true, text: 'Lines aboard. She is cast off and drifting clear.' };
  }
  const say = (r) => { if (r && r.text && player.say) player.say(r.text); return r; };

  // ── the anchor and the status line: the two never hold her at once ──
  const setAnchor = boat.setAnchor.bind(boat);
  boat.setAnchor = (on) => (on && ((M && M.phase === 'fast' && mode() !== 'guest') || waiting()) ? { ok: false, text: 'She is made fast alongside. Cast off before you anchor.' } : setAnchor(on));
  { const d = Object.getOwnPropertyDescriptor(boat, 'status');
    if (d && d.get) Object.defineProperty(boat, 'status', { configurable: true, enumerable: true, get() { return M ? (M.phase === 'fast' ? 'Moored' : 'Cast off') : waiting() ? 'Moored' : d.get.call(boat); } }); }

  // ── E at the helm: throw the lines, or cast off ──
  let otherI = player.onInteract || null, otherN = player.onNear || null;
  const TOO_FAST = 'Slow down to moor';
  // Moored at the helm: a tap of E stands you up, holding it HOLD_T seconds casts off. E is an edge press here, so a press
  // starts `hold`; update() (which is given the held keys) times it: key let go early = tap, held long enough = cast off.
  const HOLD_T = 0.6;
  let hold = null;
  const castOffNow = () => { if (mode() === 'guest') net.request('dock', { a: 0 }); else say(castOff()); };
  const mineI = (t) => {
    if (player.mode === 'helm') {
      if (M && M.phase === 'fast') { if (!hold) hold = { t: 0, at: t }; return true; }
      if (M) return true;   // drifting clear: nothing to do for a moment
      if (cand) {
        if (mode() === 'guest') { net.request('dock', { a: 1 }); return true; }
        const r = say(tryMoor());
        if (r.ok && otherI) otherI(t);   // made fast: get up from the helm (crew.js), as you would to throw a line
        return true;
      }
    }
    return otherI ? otherI(t) : false;
  };
  const mineN = () => {
    if (otherN) otherN();
    cand = null;
    if (player.mode !== 'helm') return;
    if (M) player.prompt = M.phase === 'fast' ? 'E stand up · hold E cast off' : '';
    else if (waiting()) { /* her lines go ashore again as soon as her berth is laid out: nothing to throw */ }
    else {
      cand = candidate();
      if (cand) player.prompt = Math.hypot(boat.speed, st().lee) > DOCK.speed ? TOO_FAST : 'E throw the lines';
    }
    if (crew) crew.prompt = player.prompt;
  };
  Object.defineProperty(player, 'onInteract', { configurable: true, get: () => mineI, set: (f) => { otherI = f; } });
  Object.defineProperty(player, 'onNear', { configurable: true, get: () => mineN, set: (f) => { otherN = f; } });

  // ── co-op: the host does it ──
  if (net && net.onRequest) net.onRequest((peer, req) => {
    if (mode() !== 'host' || !req || req.k !== 'dock') return;
    say(req.a === 1 ? tryMoor() : castOff());
  });
  // ── saved games ──
  state.on('load', (g) => { release(true); pending = g && g.dock && typeof g.dock === 'object' && typeof g.dock.id === 'string' ? g.dock : null; pendT = 0; pendLaid = false; if (g && g.dock === undefined) g.dock = null; });
  if (state.g.dock === undefined) state.g.dock = null;

  function fromRecord(d, settled) {
    const B = berthById(d.id); if (!B) return false;
    const H = hullFor(tierNow()), f = fitBerth(B, H, boat.position.x, boat.position.z, boat.heading);
    if (f.gap > DOCK.reach + 4 || Math.abs(f.a - (+d.a || 0)) > DOCK.along + H.L) return true;   // she is not there any more: let it go
    attach(B, { side: d.side < 0 ? -1 : 1, face: d.face < 0 ? -1 : 1, aNom: Number.isFinite(+d.a) ? +d.a : f.aNom }, { settled });
    return true;
  }

  // The sail hint line, "Slow down to moor": a berth within DOCK.hintR of the boat, she is not moored, and she is going too fast or lies too far off parallel to throw the lines.
  let hintT = 0, slowHint = '';
  const _hf = { ok: false, shallow: false, berth: null, side: 1, face: 1, gap: 0, a: 0, aNom: 0, sin: 0 };
  function slowCheck() {
    if (M || player.mode !== 'helm' || (boat.anchorState && boat.anchorState !== 'up') || mode() === 'guest') return '';
    const H = hullFor(tierNow()), p = boat.position, v = Math.hypot(boat.speed, st().lee), sa = Math.sin(DOCK.angle);
    for (const B of list) {
      if (Math.abs(p.x - B.ox) + Math.abs(p.z - B.oz) > DOCK.hintR + B.a1 + 20) continue;
      fitBerth(B, H, p.x, p.z, boat.heading, _hf);
      const alongOff = _hf.a < B.a0 ? B.a0 - _hf.a : _hf.a > B.a1 ? _hf.a - B.a1 : 0;
      if (Math.hypot(Math.max(0, _hf.gap), alongOff) > DOCK.hintR || _hf.gap < -DOCK.inside) continue;
      if (RIG[tierNow()] && RIG[tierNow()].barque) return 'Too big to lie alongside: anchor off';
      if (v > DOCK.speed || (Math.abs(_hf.sin) > sa && _hf.gap <= DOCK.reach * 3 && v > DOCK.speed * 0.5)) return 'Slow down to moor';
    }
    return '';
  }

  function update(dt, t, keys) {
    if (hold) {
      if (!M || M.phase !== 'fast' || player.mode !== 'helm' || !keys) hold = null;   // moved on, or a menu has the keys
      else if (held(keys, 'interact')) { hold.t += dt; if (hold.t >= HOLD_T) { hold = null; castOffNow(); } }
      else { hold = null; if (otherI) otherI(t); }   // a tap: stand up (crew.js, solo or co-op)
    }
    clock = t;
    hintT -= dt; if (hintT <= 0) { hintT = 0.3; slowHint = slowCheck(); }
    scanT -= dt; if (scanT <= 0) { scanT = 1; scan(); }
    const m = mode();
    if (m === 'guest') {
      // the host's mooring, drawn on the host's boat
      const hd = net.hostPresence()?.w?.dock, has = Array.isArray(hd) && typeof hd[0] === 'string', tn = tierNow();
      if (!guest || has !== !!M || (has && (hd[0] !== gk[0] || hd[1] !== gk[1] || hd[2] !== gk[2] || hd[3] !== gk[3] || tn !== gk[4] || sig !== gk[5]))) {
        guest = true; M = null; hook.on = false;
        if (has) { gk[0] = hd[0]; gk[1] = hd[1]; gk[2] = hd[2]; gk[3] = hd[3]; gk[4] = tn; gk[5] = sig; fromRecord({ id: hd[0], side: hd[1], face: hd[2], a: hd[3] / 100 }, true); }
        hook.on = false;
      }
      if (M) { M.x = boat.position.x + Math.sin(boat.heading) * M.hull.zm; M.z = boat.position.z + Math.cos(boat.heading) * M.hull.zm; M.th = boat.heading; const S = st(); M.env.y = boat.position.y; M.env.roll = S.roll; M.env.pitch = S.pitch; measure(M); }
    } else {
      if (guest) { guest = false; M = null; hook.on = false; pending = state.g.dock || null; pendT = 0; pendLaid = false; }   // back from a friend's game: my own boat, as I left her
      if (pending && !boat.puppet) {
        scan(); pendT += dt; hook.on = true; hook.x = boat.position.x; hook.z = boat.position.z;   // she is held where she was saved until her berth is known
        // her berth not there yet: lay out what stands where she lies, once, as a save made standing there does (save-place.js):
        // world.js builds an island's jetty, town.js lays out Gullhaven's quay (its layout alone, about 0.4 s), so she is made fast now
        if (!pendLaid && !berthById(pending.id)) { pendLaid = true; if (world.ensureWalkAt) { world.ensureWalkAt(boat.position.x, boat.position.z); sig = ''; scan(); } }
        if (!M) { boat.speed = 0; if (fromRecord(pending, true) || pendT > DOCK.loadWait) { pending = null; if (!M) { hook.on = false; state.g.dock = null; } else if (player.mode === 'helm' && crew && crew.standAt && m === 'solo') crew.standAt(0.45, -1.95); } }
      }
      if (M && M.hull.tier !== tierNow()) {   // another boat was brought out at this berth: her own fenders and lines
        const r = record(), B = M.berth; M = null; hook.on = false;
        attach(B, { side: r.side, face: r.face, aNom: r.a }, {});
      }
      if (sharedW) {
        if (m === 'host' && M && M.phase === 'fast') { if (pubM !== M) { pubM = M; sharedW.dock = [M.berth.id, M.side, M.face, Math.round(M.aNom * 100)]; } }
        else if (sharedW.dock) { delete sharedW.dock; pubM = null; }
      }
    }
    holdDrawn();
    draw(dt);
  }

  /** Her least clearance from the berth's face right now, measured on the drawn boat (the pose ocean.js gave her group:
   *  her place, heading, roll and pitch): every station of her side at five heights, for the parts of her below the top
   *  of the dock and where the face is (sideGap). Metres; negative = through it. */
  const drawnGap = (top) => {
    const r = boat.group.rotation, p = boat.group.position, zm = M.hull.zm;
    return sideGap(M, p.x + Math.sin(r.y) * zm, p.z + Math.cos(r.y) * zm, r.y, Math.cos(r.z), Math.sin(r.z), Math.cos(r.x), -Math.sin(r.x), top, p.y);
  };
  function clearance() {
    if (!M) return Infinity;
    return drawnGap(M.berth.y);
  }
  // The hard rule once more, on her as drawn this frame: stepMooring ran before ocean.js settled her roll and pitch for
  // the frame, so the drawn side can lie a few millimetres nearer than the rule allowed. Here it is held off again.
  function holdDrawn() {
    if (!M || !hook.on || M.phase === 'gone' || boat.puppet) return;
    const B = M.berth, push = DOCK.hull.clear - drawnGap(Infinity) - M.pen;
    if (!(push > 0)) return;
    M.x += B.nx * push; M.z += B.nz * push; hook.x += B.nx * push; hook.z += B.nz * push;
    boat.position.x += B.nx * push; boat.position.z += B.nz * push; lastX = boat.position.x; lastZ = boat.position.z;
    const vn = M.vx * B.nx + M.vz * B.nz; if (vn < 0) { M.vx -= B.nx * vn; M.vz -= B.nz * vn; }
    measure(M);
  }

  return {
    update, tryMoor, castOff, clearance,
    berths() { scan(); return list; },   // every berth loaded now (tow.js finds the dock heads in it)
    get moored() { return (!!M && M.phase === 'fast') || waiting(); },   // (held: a saved mooring whose berth is still being laid out)
    get held() { return waiting(); },
    get mooring() { return M; },
    get candidate() { return cand; },
    get slowHint() { return slowHint; },
    get holdFrac() { return hold ? Math.min(1, hold.t / HOLD_T) : 0; },   // the cast-off fill on the prompt
    addDock(spec) { extra.push(spec); sig = ''; return () => { const i = extra.indexOf(spec); if (i >= 0) { extra.splice(i, 1); sig = ''; } }; },
    info() {
      if (!M) return waiting() ? { moored: true, phase: 'held', berth: pending.id, side: pending.side, face: pending.face } : { moored: false };
      return { moored: M.phase === 'fast', phase: M.phase, berth: M.berth.id, side: M.side, face: M.face, t: M.t, minGap: M.minGap, lowGap: M.lowGap, maxStretch: M.maxStretch, maxSpeed: M.maxSpeed, pen: M.pen,
        lines: M.lines.map((L) => ({ name: L.name, len: L.len, paid: L.paid, rest: L.rest, stretch: Math.max(0, L.hlen - L.paid) / L.paid, slack: Math.max(0, L.paid - L.hlen), sag: L.sag })),
        fenders: M.fend.map((f) => ({ z: f.lz, gap: f.g, squeeze: f.c / M.hull.D })) };
    },
    triangles: 8 * 7 * 2 * DOCK.fender.most + 6 * (4 * 13 + DOCK.fender.most),
    debug: { hook, get list() { return list; }, get pending() { return pending; }, R, fMesh },
  };
}

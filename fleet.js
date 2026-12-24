// Tidewright: the Phase 6 fleet (docs/BOATS.md): what the pearl lugger and the catamaran have that no other boat has.
// ship.js owns every boat (RIG, refitBoatModel, drawExtraRig) and calls in here through small hooks, handing over its own
// helpers as K (ship.js KIT): V, C (the colours in use), the hull functions of the lines in use (deckHeight, deckEdge, beamAt,
// sheerAt, keelAt, halfBreadth), mastPt, gaffMastR, gaffPlan, roofTop, houseTop, hullFlag, makeBatch. Nothing here sails her.
// Boat space: +z bow, +x port, y up, waterline y = 0.
//
//   The pearl lugger (RIG[7]): pole masts with shrouds, standing lug sails (the yard crosses the mast, the luff stands ahead of
//   it), the diving gear on deck, and a dive platform on each side that folds down to the water when she lies stopped with
//   her sails down, and up against her topsides under way and at a berth.
//   The catamaran (RIG[8]): two hulls, the bridge deck between them, the trampoline forward, twin rudders.
import * as GEAR from './boatgear.js';
import * as THREE from 'three';
import { deckAt, hullRampWidth } from './partboxes.js';

const { clamp, lerp } = THREE.MathUtils;

// ───────────────────────────── Numbers (one table, for tuning) ─────────────────────────────
export const FLEET = {
  lug: { side: 0.11,          // m: the lug sail and its yard hang this far off the mast's port face
    stopMax: 1.2,             // rad: a lug's boom never swings further than this (its cloth has no fit round the shrouds)
    belly: 0.22,              // m: its boom keeps this far off every wire, room for the belly of the cloth above it
    lamp: 1.22 },             // m above the deck: the iron a deck lantern hangs from on the mizzen (the lights part)
  flap: { z: 2.0, len: 1.4, wide: 0.55, y: 0.15, rate: 0.9,   // the lugger's dive platforms: middle (z), length, width, height above the water (m), fold speed (rad/s)
    downSpeed: 0.6,           // m/s: they come down below this speed with the sails down, and go up above it
    reach: 7 },               // m: how far off a swimmer can climb aboard over a lowered platform (shipyard.js boat.boardReach)
  // The catamaran: a double canoe. Two slim deep-V hulls (ship.js buildBigHull draws each from catHullLines), `off` either side
  // of the centre line, each with her own deck at her sheer; between them crossbeams carry a slatted platform with a low pod
  // on it, the trampoline forward of it, the forward crossbeam on the bows. catLines is the envelope of the two: what the
  // deck table, the rail and the cabin measure on (its sheer is the hulls' sheer, its deck the platform: `wall` below it).
  cat: { off: 2.35,           // m: each hull's centre line off the boat's
    hullB: [0.34, 0.5, 0.6, 0.62, 0.55, 0.38, 0.19, 0.02],          // a hull's half breadth at the eight stations, stern to stem (m)
    hullS: [1.02, 1.02, 1.02, 1.02, 1.08, 1.21, 1.37, 1.55],         // its sheer: 0.36 m of topside above the platform, rising to the stems
    hullK: [-0.2, -0.36, -0.44, -0.46, -0.42, -0.3, -0.12, 0.42],   // its keel
    // What the sea knows of a hull (catProfile, the hull mask and the two wakes): her lines as they were before her topsides
    // were raised. Below the waterline the drawn hull is the same (catHullLines keeps the breadth at the waterline).
    sea: { S: [0.68, 0.68, 0.68, 0.68, 0.68, 0.69, 0.74, 0.83] },
    landing: { z0: -2.95, z1: -1.05, width: 0.46, taper: 0.36 },
    hullBul: 0.05,            // each hull's toe rail round her own deck (m)
    bul: 0.02,                // (the old toe rail: tests/fleet/check.mjs reads FLEET.cat.deck + G.bul as her deck)
    wall: 0.36,               // the envelope's sheer stands this far above the platform (catLines bul): the hulls' topsides
    deck: 0.66,               // the platform, the catwalk and the trampoline at the bridge deck: what you walk on (m above the water)
    thick: 0.04,              // the platform's slats
    slat: 0.11, gap: 0.035,   // their width and the gaps between them (m)
    z0: -3.28, z1: 3.6,       // the platform, from the after beam's after face to the mast beam's fore edge
    beams: [{ z: -3.13, w: 0.3, d: 0.28 }, { z: -0.95, w: 0.14, d: 0.15 }, { z: 1.0, w: 0.14, d: 0.15 }, { z: 3.0, w: 0.24, d: 0.22 }],   // the crossbeams under the platform (the first, the after beam between the transoms, carries the boarding platform; the last is the mast beam)
    beam: { z: 7.75, y: 1.43, r: 0.09 },   // the forward crossbeam, on the bows' decks (ship.js RIG[8].stem and .roller stand on it)
    figureK: -0.25,   // her figureheads' size, as a beamK (ship.js buildFigurehead: 0.75 + 0.25 beamK of the sloop's)
    moor: { bow: [0.55, 1.58, 7.75], stern: [2.5, 1.0, -2.6] },   // where her dock lines are made fast (docking.js): a cleat on the crossbeam and one on each hull's quarter
    holdZ: 5.7,                // paired forehatches, shared by geometry and the hold action
    netSag: 0.045, windlassInset: 1,
    net: 0.17,                // the trampoline's mesh (m)
    spine: 0.42,              // the catwalk's width
    trunk: { z0: -0.2, z1: 4.4, w: 0.27, h: 0.2 },   // the low cabin trunk on each hull's deck (half width), its sliding hatch over the berth below
    // The boarding platform between her hulls when it is fitted (catPlatform draws it, partboxes.js and crew.js walk it): its boards' top y, from
    // z1 aft to z0, x across; steps (x) down to it through the opening in her stern rail (gap: half of it), clear of the bench (bench: its half width).
    swim: { y: 0.2, z0: -4.2, z1: -3.36, x: 1.74, step: { x: 1.02, w: 0.42, y: 0.43, z: -3.41 }, gap: 1.3, bench: 0.84,
      walk: [[-1.18, 1.18, -3.45, -2.88], [0.84, 1.18, -2.98, -2.6], [-1.18, -0.84, -2.98, -2.6], [-1.16, 1.6, -4.1, -3.45]], ladder: 0.85 },   // walk: [x0, x1, z0, z1] a body's middle may be in, aft of the walked deck
    keel: { z0: -2.7, z1: 5.2, d: 0.16, t: 0.05 },    // a long shallow keel under each hull
    rudder: { z: -3.34, y: 0.52, deep: 1.12, wide: 0.4, top: 0.34,   // each hull's rudder: its stock (boat frame), the blade's depth and width, the stock's head above it (under her deck's level: her steering gear runs inside the hulls and under the platform, so the stern is open)
      bar: -2.68, pin: 1.02, helm: -2.9 } },   // the tiller bar's z (just aft of the helm seat's back), how low its pin comes down to the helm's tiller, and that tiller's head (ship.js)
};

// ───────────────────────────── The lug rig ─────────────────────────────
// The four corners of mast m's lug sail in its pivot's frame (origin at the gooseneck, y up the raked mast, -z aft) at this
// hoist (0..1): out = [tack, throat (the fore end of the yard), clew, peak]. The yard is slung on the mast at m.lug of its
// length from its fore end; lowered, the sling comes down the mast and the yard levels onto the boom.
export function lugCorners(m, hoist, out, steeve) {
  const bt = m.rake + steeve, sb = Math.sin(bt), cb = Math.cos(bt), xo = m.r + FLEET.lug.side, L = m.gaff, f = m.lug;
  const gam = lerp(Math.PI / 2 - bt - 0.05, m.gam, hoist), sg = Math.sin(gam), cg = Math.cos(gam);
  const ys = lerp(0.55, m.luff + f * L * Math.cos(m.gam), hoist);
  out[0].set(xo, 0.16, 0.08);
  out[1].set(xo, ys - f * L * cg, f * L * sg);
  out[2].set(0, (m.boom - 0.12) * sb + 0.085 * cb, -(m.boom - 0.12) * cb + 0.085 * sb);
  out[3].set(xo, ys + (1 - f) * L * cg, -(1 - f) * L * sg);
  return out;
}
// How far round a lug's boom may swing (rad from aft, either way): the yard, both its ends, clears every wire by 2.5 cm at
// every hoist. lines: gaffPlan's [from, to, r0, r1, name] in the mast frame; segDist: ship.js's.
export function lugStop(m, lines, segDist) {
  const xo = m.r + FLEET.lug.side, L = m.gaff, f = m.lug, sg = Math.sin(m.gam), cg = Math.cos(m.gam), a = new THREE.Vector3(), b = new THREE.Vector3();
  let stop = FLEET.lug.stopMax;
  for (let ph = 0.2; ph < stop; ph += 0.01) for (let q = 0; q <= 8 && ph < stop; q++) for (const sgn of [1, -1]) {
    const ys = lerp(0.52, 1, q / 8) * (m.luff + f * L * cg), th = sgn * ph, c = Math.cos(th), s = Math.sin(th);
    const z0 = f * L * sg, z1 = -(1 - f) * L * sg;
    a.set(xo * c + z0 * s, ys - f * L * cg, -xo * s + z0 * c); b.set(xo * c + z1 * s, ys + (1 - f) * L * cg, -xo * s + z1 * c);
    for (const l of lines) if (l[4] !== 'mast' && segDist(a, b, l[0], l[1]) < 0.058 + Math.max(l[2], l[3]) + 0.025) { stop = ph - 0.01; break; }
    if (!q) { a.set(0.3 * s, 0.05, -0.3 * c); b.set(m.boom * s, 0.05 + m.boom * 0.1, -m.boom * c);   // the boom, and the cloth above it
      for (const l of lines) if (l[4] !== 'mast' && segDist(a, b, l[0], l[1]) < FLEET.lug.belly) { stop = ph - 0.01; break; } }
  }
  return stop;
}
// The yard of a lug sail: a spar along +y from its fore end at the origin (drawExtraRig lays it along the head of the sail),
// with the iron traveller that holds it to the mast at the sling and the band its halyard is made fast to.
export function buildLugYard(B, m, K) {
  const { V, C, SPRUCE } = K, L = m.gaff, f = m.lug, xo = m.r + FLEET.lug.side, rM = K.gaffMastR(m, m.luff + f * L * Math.cos(m.gam));
  B.tag('gaff');
  B.rod(V(0, -0.06, 0), V(0, L * 0.4, 0), 0.04, 0.056, SPRUCE, 7, true);
  B.rod(V(0, L * 0.4, 0), V(0, L - 0.3, 0), 0.056, 0.042, SPRUCE, 7, true);
  B.rod(V(0, L - 0.3, 0), V(0, L + 0.06, 0), 0.0425, 0.034, C.cabin, 7, true);                            // white peak
  B.geo(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 7), C.metal, B.at(0, f * L, 0));                      // the sling band
  B.geo(new THREE.CylinderGeometry(0.047, 0.047, 0.035, 7), C.metal, B.at(0, L * 0.78, 0));
  if (m.pen) B.rod(V(0, L + 0.04, 0), V(0, L + 0.64, 0), 0.012, 0.009, C.metal, 4);                                      // the peak staff: the pennant's on the main, the ensign's on the mizzen
  // the traveller: an iron ring round the mast, square to it (the yard lies at the peak angle to the mast), hooked to the sling band
  B.geo(new THREE.TorusGeometry(rM + 0.03, 0.013, 5, 14), C.dark, B.at(-xo, f * L, 0, m.gam - Math.PI / 2, 0, 0));
  B.box(Math.max(0.02, xo - rM - 0.08), 0.03, 0.03, C.dark, -(0.06 + (xo - rM - 0.03)) / 2 - 0.0, f * L, 0);
}
// The standing part of pole mast i (B: the rig batch, D: the detail batch, both in the boat frame): one stout spar from below
// the deck to its truck, a white masthead, the halyard's sheave blocks, a spider band. It stands unstayed, as a lugger's masts
// do: a lug yard crosses its mast and swings both ways, and the luff stands ahead of it, so shrouds would foul yard and cloth
// on one tack or the other. (The headsail's stay still comes to the foremast: ship.js buildGaffStanding.)
export function buildPoleMast(B, D, G, i, staff, K) {
  const { V, C, SPRUCE } = K, P = K.gaffPlan(G)[i], m = P.m, { rH } = P, dkY = K.houseTop(G, m.z), h0 = (dkY - m.y) / Math.cos(m.rake) - 0.12, dk = K.dk;
  B.xform(P.F); B.tag('mast' + i);
  B.rod(V(0, h0, 0), V(0, m.hounds, 0), K.gaffMastR(m, h0), rH, SPRUCE, 10, true);
  B.rod(V(0, m.hounds - 0.02, 0), V(0, m.h, 0), rH * 0.98, rH * 0.78, C.cabin, 10, true);                  // masthead, painted
  B.geo(new THREE.CylinderGeometry(m.r + 0.016, m.r + 0.016, 0.08, 10), C.metal, B.at(0, 0, 0));           // gooseneck band
  B.geo(new THREE.CylinderGeometry(rH + 0.014, rH + 0.014, 0.07, 10), C.metal, B.at(0, m.hounds - 0.08, 0)); // hounds band, where the shrouds meet
  B.geo(new THREE.SphereGeometry(rH * 0.78 + 0.02, 8, 6), C.brass, B.at(0, m.h + 0.01, 0, 0, 0, 0, 1, 0.55, 1)); // truck
  if (staff) B.rod(V(0, m.h, P.zT), V(0, m.h + staff, P.zT), 0.014, 0.01, C.metal, 4);
  for (const h of [P.cap - 0.14, m.hounds + 0.22]) B.box(0.05, 0.1, 0.06, C.dark, 0, h, -rH * 0.95 - 0.02);   // the halyard's blocks on the aft face
  { const y = Math.max(h0 + 0.75, -1.05), r = K.gaffMastR(m, y);                                           // a spider band with belaying pins
    B.geo(new THREE.CylinderGeometry(r + 0.05, r + 0.05, 0.035, 10), C.metal, B.at(0, y, 0));
    for (let k = 0; k < 6; k++) { const a = (k + 0.5) * Math.PI / 3; B.rod(V((r + 0.035) * Math.sin(a), y - 0.07, (r + 0.035) * Math.cos(a)), V((r + 0.035) * Math.sin(a), y + 0.1, (r + 0.035) * Math.cos(a)), 0.009, 0.013, C.margin, 4, true); } }
  B.xform(null);
}

// Where a deck lantern hangs on pole mast P (ship.js hangs a gaff boat's in her shrouds): q, on the mast's side, and p, the
// lantern, out on the iron that ship.js then draws from q. sd: 0 port, 1 starboard.
export function lampIron(P, sd, q, p, G, K) {
  const m = P.m, sx = sd ? -1 : 1, y = K.deckHeight(m.z) + FLEET.lug.lamp, ym = (y - m.y) / Math.cos(m.rake), c = K.mastPt(m, ym, 0);
  q.set(sx * (K.gaffMastR(m, ym) - 0.01), c.y, c.z); p.set(sx * (K.gaffMastR(m, ym) + 0.2), c.y - 0.2, c.z);
}

// ───────────────────────────── The pearl lugger's diving gear ─────────────────────────────
const COPPER = '#b8683a', WICKER = '#c09a58', WICKER2 = '#a07d44', SHELL = '#e9e2d0', SHELL2 = '#cfd6d2', HOSE = '#7c5a3a', IRON = '#3b3f45';
// Where a dive platform is hinged to the port side (mirror x for starboard): the hinge line's ends, and how far it folds up
// to lie against the topsides. Call with the lugger's lines in use.
function flapPlan(K) {
  const F = FLEET.flap, z0 = F.z - F.len / 2, z1 = F.z + F.len / 2, hx = (z) => K.halfBreadth(z, F.y) + 0.035;
  let up = Math.PI / 2;
  for (const z of [z0, F.z, z1]) { const top = F.y + F.wide * 0.86; up = Math.min(up, Math.atan2(top - F.y, Math.max(0.01, K.halfBreadth(z, top) + 0.06 - hx(z)))); }
  return { z0, z1, x0: hx(z0), x1: hx(z1), up };
}
// The static gear (B: always drawn, D: near only). Tags begin 'lugger' (tests/ship/clip.mjs).
export function buildLuggerGear(B, D, G, K) {
  const { V, C } = K, dy = K.deckHeight, F = FLEET.flap, P = flapPlan(K), h = G.houses[0];
  const tag = (n) => { B.tag('lugger' + n); D.tag('lugger' + n); };
  // Under each platform: two iron knees on the topsides that it rests on when down, and at the rail a gate, two posts with a
  // man rope between them, where the divers go over the side.
  tag('knees');
  for (const sx of [1, -1]) for (const z of [P.z0 + 0.22, P.z1 - 0.22]) {
    const x = K.halfBreadth(z, F.y - 0.03), xl = K.halfBreadth(z, F.y - 0.3);
    B.box(0.34, 0.035, 0.05, IRON, sx * (x + 0.17), F.y - 0.045, z);
    B.rod(V(sx * (x + 0.32), F.y - 0.06, z), V(sx * (xl + 0.01), F.y - 0.3, z), 0.016, 0.016, IRON, 4);
  }
  tag('gate');
  for (const sx of [1, -1]) {
    const tops = [];
    for (const z of [P.z0 + 0.05, P.z1 - 0.05]) { const x = sx * (K.beamAt(z) - 0.02 * K.dk), y = K.sheerAt(z) + 0.015 * K.dk;
      B.rod(V(x, y - 0.01, z), V(x, y + 0.36, z), 0.022, 0.018, C.trim, 5, true); B.geo(new THREE.SphereGeometry(0.03, 6, 4), C.brass, B.at(x, y + 0.37, z)); tops.push(V(x, y + 0.33, z)); }
    const N = 5; let prev = tops[0];
    for (let k = 1; k <= N; k++) { const u = k / N, p = tops[0].clone().lerp(tops[1], u); p.y -= 0.1 * 4 * u * (1 - u); D.rod(prev, p, 0.011, 0.011, C.rope, 3); prev = p; }
  }
  // On the cabin top: the divers' air pump (a teak case, two iron flywheels with cranks, a brass gauge), its hose coiled beside it,
  // and a copper helmet on its stand.
  { const z = h.z0 + 0.72, y = K.roofTop(G, z);
    tag('pump');
    B.box(0.44, 0.3, 0.3, C.trim, 0, y + 0.15, z); B.box(0.48, 0.03, 0.34, C.margin, 0, y + 0.31, z); B.box(0.48, 0.03, 0.34, C.margin, 0, y + 0.015, z);
    for (const sx of [1, -1]) {
      const x = sx * 0.27;
      B.geo(new THREE.TorusGeometry(0.17, 0.02, 5, 14), IRON, B.at(x, y + 0.2, z, 0, Math.PI / 2, 0));
      for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; D.rod(V(x, y + 0.2 - 0.16 * Math.sin(a), z - 0.16 * Math.cos(a)), V(x, y + 0.2 + 0.16 * Math.sin(a), z + 0.16 * Math.cos(a)), 0.009, 0.009, IRON, 3); }
      B.rod(V(sx * 0.22, y + 0.2, z), V(sx * 0.3, y + 0.2, z), 0.02, 0.02, IRON, 5, true);
      D.rod(V(x, y + 0.2 + sx * 0.12, z + 0.1), V(x + sx * 0.1, y + 0.2 + sx * 0.12, z + 0.1), 0.012, 0.012, C.margin, 4, true);   // crank handle
    }
    D.geo(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 10), C.brass, D.at(0, y + 0.335, z + 0.02)); D.geo(new THREE.CylinderGeometry(0.036, 0.036, 0.022, 10), '#f4f1ea', D.at(0, y + 0.337, z + 0.02));
    tag('hose');
    const hz = h.z1 - 0.27, hy = K.roofTop(G, hz), hx = -0.22;
    for (let k = 0; k < 3; k++) B.geo(new THREE.TorusGeometry(0.16 - 0.015 * k, 0.022, 4, 12), HOSE, B.at(hx, hy + 0.024 + 0.04 * k, hz, Math.PI / 2, 0, 0));
    D.geo(new THREE.CylinderGeometry(0.024, 0.024, 0.07, 6), C.brass, D.at(hx + 0.17, hy + 0.11, hz, Math.PI / 2, 0, 0));
    tag('helmet');
    const ex = 0.22, ez = h.z1 - 0.27, ey = K.roofTop(G, ez) - 0.012;
    B.geo(new THREE.CylinderGeometry(0.1, 0.13, 0.05, 8), C.trim, B.at(ex, ey + 0.025, ez));                 // its stand
    B.geo(new THREE.CylinderGeometry(0.1, 0.19, 0.11, 10), COPPER, B.at(ex, ey + 0.105, ez));               // the corselet
    B.geo(new THREE.SphereGeometry(0.15, 10, 8), COPPER, B.at(ex, ey + 0.27, ez));
    B.geo(new THREE.TorusGeometry(0.105, 0.014, 4, 12), C.brass, B.at(ex, ey + 0.165, ez, Math.PI / 2, 0, 0));
    for (const [a, up] of [[0, 0], [Math.PI / 2, 0], [-Math.PI / 2, 0], [0, 1]]) {   // the face plate, the side lights, the top light
      const nx = up ? 0 : Math.sin(a), nz = up ? 0.45 : Math.cos(a), ny = up ? 0.89 : 0.05, r = up ? 0.035 : a ? 0.04 : 0.055;
      D.geo(new THREE.CylinderGeometry(r, r, 0.03, 8), C.brass, D.at(ex + nx * 0.145, ey + 0.27 + ny * 0.145, ez + nz * 0.145, Math.PI / 2 - (up ? 1.1 : 0), up ? 0 : a, 0, 1, 1, 1));
    }
  }
  // Abreast of the mizzen: baskets of pearl shell, one either side.
  tag('baskets');
  { const z = G.masts[0].z - 0.05;
    for (const sx of [1, -1]) {
      const x = sx * 0.52, y = dy(z) - 0.005, hh = 0.34;
      B.geo(new THREE.CylinderGeometry(0.21, 0.16, hh, 9, 1, true), WICKER, B.at(x, y + hh / 2, z));
      B.geo(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 9), WICKER2, B.at(x, y + 0.012, z));
      D.geo(new THREE.TorusGeometry(0.21, 0.014, 4, 12), WICKER2, D.at(x, y + hh, z, Math.PI / 2, 0, 0));
      D.geo(new THREE.TorusGeometry(0.185, 0.012, 4, 12), WICKER2, D.at(x, y + hh * 0.5, z, Math.PI / 2, 0, 0));
      B.geo(new THREE.SphereGeometry(0.19, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), SHELL2, B.at(x, y + hh - 0.06, z, 0, 0, 0, 1, 0.45, 1));   // the heap of shell
      for (let k = 0; k < 5; k++) { const a = k * 1.9 + sx, r = 0.1 + 0.02 * (k % 2);
        D.geo(new THREE.CylinderGeometry(0.075, 0.07, 0.014, 7), k % 2 ? SHELL : SHELL2, D.at(x + r * Math.cos(a), y + hh + 0.022 + 0.012 * (k % 3), z + r * Math.sin(a), 0.5 * Math.sin(a * 1.7), a, 0.4 * Math.cos(a))); }
    } }
  // The quick anchor: a second anchor catted at the port bow on a timber cathead, hanging by its ring, ready to let go.
  tag('cat');
  { const z = G.bow - 1.75, xi = K.deckEdge(z) - 0.35, xo = K.beamAt(z) + 0.42, y = K.sheerAt(z) + 0.015 * K.dk + 0.045, xa = xo - 0.08;
    B.box(xo - xi, 0.11, 0.12, C.trim, (xi + xo) / 2, y + 0.01, z); B.box(0.03, 0.13, 0.14, IRON, xo + 0.005, y + 0.01, z);
    B.box(0.1, 0.02, 0.16, IRON, (K.beamAt(z) + xi) / 2 + 0.1, y + 0.068, z);
    B.rod(V(xa, y - 0.03, z), V(xa, y - 0.215, z), 0.011, 0.011, C.rope, 3);                                   // the cat stopper
    B.geo(new THREE.TorusGeometry(0.05, 0.012, 4, 8), IRON, B.at(xa, y - 0.25, z, 0, Math.PI / 2, 0));
    B.rod(V(xa, y - 0.27, z), V(xa, y - 0.95, z), 0.022, 0.026, IRON, 5, true);                              // shank
    B.rod(V(xa, y - 0.34, z - 0.27), V(xa, y - 0.34, z + 0.27), 0.02, 0.02, C.trim, 5, true);                // the wooden stock, fore and aft
    for (const sx of [1, -1]) {   // the arms and their flukes, athwartships under the hull's flare
      B.rod(V(xa, y - 0.95, z), V(xa + sx * 0.2, y - 0.8, z), 0.022, 0.017, IRON, 5, true);
      B.box(0.09, 0.1, 0.012, IRON, xa + sx * 0.21, y - 0.78, z, 0, 0, sx * 0.9);
    } }
}
// The dive platforms: one teak grating on a frame with a short ladder at its outer edge, drawn twice (the starboard one is
// the port one mirrored). Returns [{ pivot (set its rotation.z: 0 down, `up` folded), up, sx }]. add(o): puts o on the boat.
export function buildFlaps(G, K, material, add) {
  const { V, C } = K, F = FLEET.flap, P = flapPlan(K), B = K.makeBatch(), L = F.len, W = F.wide;
  B.tag('flap');
  for (const z of [-L / 2 + 0.03, L / 2 - 0.03]) B.box(W, 0.05, 0.06, C.trim, W / 2, -0.005, z);              // frame: ends, inner and outer rails
  B.box(0.06, 0.05, L, C.trim, 0.03, -0.005, 0); B.box(0.06, 0.05, L, C.trim, W - 0.03, -0.005, 0);
  for (let k = 0; k < 5; k++) B.box(0.068, 0.028, L - 0.12, C.deck, 0.1 + k * (W - 0.2) / 4, 0.012, 0);        // the grating's slats
  for (const z of [-L / 6, L / 6]) B.box(W - 0.1, 0.03, 0.045, C.margin, W / 2, -0.02, z);                    // bearers under them
  for (const z of [-L / 2 + 0.22, L / 2 - 0.22]) { B.box(0.16, 0.012, 0.07, IRON, 0.07, 0.03, z); B.geo(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 6), IRON, B.at(0, 0.005, z, Math.PI / 2, 0, 0)); }   // hinge straps
  for (const z of [-0.17, 0.17]) B.rod(V(W - 0.03, 0.0, z), V(W - 0.03, -0.62, z), 0.016, 0.016, C.metal, 5, true);   // the ladder into the water
  for (let k = 0; k < 2; k++) B.box(0.035, 0.028, 0.34, C.trim, W - 0.03, -0.24 - 0.27 * k, 0);
  const out = [];
  for (const sx of [1, -1]) {
    const hinge = new THREE.Group(), pivot = new THREE.Group(), mesh = B.mesh(material);
    hinge.position.set(sx * (P.x0 + P.x1) / 2, F.y, F.z); hinge.rotation.y = sx * Math.atan2(P.x0 - P.x1, L); hinge.scale.x = sx;
    mesh.name = 'ship-flap'; mesh.castShadow = false; pivot.rotation.z = P.up; pivot.add(mesh); hinge.add(pivot); add(hinge);
    out.push({ pivot, up: P.up, sx });
  }
  out.triangles = B.triangles * 2;
  return out;
}
/** Fold the lugger's platforms toward down (true) or up; returns how far down they are (0..1). */
export function stepFlaps(flaps, dt, down) {
  let k = 0;
  for (const f of flaps) { const to = down ? 0 : f.up, r = f.pivot.rotation; r.z += clamp(to - r.z, -FLEET.flap.rate * dt, FLEET.flap.rate * dt); k = 1 - r.z / f.up; }
  return k;
}

// ───────────────────────────── The catamaran ─────────────────────────────
// Her lines for ship.js. catLines: the envelope of both hulls, what the deck, the rail, the berth and the helm are measured
// on (half breadth to the outer topsides, its sheer the hulls' sheer, its deck the platform `wall` below it, straight sides).
// catHullLines: one hull. Her topsides were raised above the lines the sea knows (FLEET.cat.sea); each station's section
// power is eased (P) so that the hull is as broad at the waterline as before and only flares out higher up.
const catZ = (G) => { const k = G.L / 7; return [-3.3, -2.6, -1.5, 0, 1.4, 2.5, 3.2, 3.7].map((z) => -3.3 + (z + 3.3) * k); };
const ss3 = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const CAT_P = [-3.3, -2.6, -1.5, 0, 1.4, 2.5, 3.2, 3.7].map((zs, i) => {   // (ship.js sectionPow at the sloop's stations, eased)
  const C = FLEET.cat, p = lerp(0.36, 0.95, ss3(1.0, 3.7, zs)) + 0.07 * ss3(-1.4, -3.3, zs), k = C.hullK[i];
  return k < 0 ? p * Math.log(-k / (C.sea.S[i] - k)) / Math.log(-k / (C.hullS[i] - k)) : p;
});
// Drawn only (ship.js HL.dS): each hull's sheer sweeps up into her stem over the last CAT_BOW.len metres, forward of the
// crossbeam's chocks, so nothing that stands on her decks moves; the sea and the sailing never see it.
const CAT_BOW = { len: 0.75, rise: 0.12,
  stem: { from: 7.9, foot: 0.42, back: 0.24, over: 0.5, ease: 1.9 } };   // the stem: drawn back at the forefoot's knuckle, curving up and forward to an overhang of (over - back) at its head
// The stem's drawn curve (ship.js HL.stem): moves a point of the bow along z by its height, forward of `from`.
export const stemCurve = (S, bow) => (p) => { if (p.z > S.from && p.y > 0) { const u = ss3(S.from, bow, p.z); p.z += u * (S.over * (1 - Math.exp(-S.ease * Math.max(0, p.y - S.foot))) - S.back * Math.min(1, p.y / S.foot)); } return p; };
const catBowRise = (G, z) => { const b = -3.3 + G.L; return CAT_BOW.rise * Math.pow(ss3(b - CAT_BOW.len, b, z), 1.4); };
export function catHullLines(G) {
  const C = FLEET.cat, k = G.L / 7;
  return { Z: catZ(G), B: C.hullB, S: C.hullS, K: C.hullK, P: CAT_P, stern: -3.3, bow: -3.3 + 7 * k, bul: C.hullBul, map: (z) => -3.3 + (z + 3.3) / k, k, dk: 1, paintedStern: true,
    dS: (z) => catBowRise(G, z), subs: [2, 2, 3, 3, 3, 4, 7], stem: stemCurve(CAT_BOW.stem, -3.3 + 7 * k) };
}
export function catLines(G) {
  const C = FLEET.cat, k = G.L / 7, n = C.hullB.length;
  return { Z: catZ(G), B: C.hullB.map((b) => b + C.off), S: C.hullS.slice(), K: C.hullK.map((v) => Math.min(v, -0.2)), P: new Array(n).fill(0.04),
    stern: -3.3, bow: -3.3 + 7 * k, bul: C.wall, map: (z) => -3.3 + (z + 3.3) / k, k, dk: 1 };
}
// One hull's half breadth at boat-frame z and height y (stations joined straight: close to buildBigHull's, for fitting to it).
function catHalf(G, z, y) {
  const C = FLEET.cat, Z = catZ(G); let i = 0; while (i < Z.length - 2 && z > Z[i + 1]) i++;
  const u = clamp((z - Z[i]) / (Z[i + 1] - Z[i]), 0, 1), f = (A) => lerp(A[i], A[i + 1], u), k = f(C.hullK), s = f(C.hullS);
  return Math.max(0, f(C.hullB)) * Math.pow(clamp((y - k) / (s - k), 0, 1), f(CAT_P));
}
const catSheer = (G, z) => { const C = FLEET.cat, Z = catZ(G); let i = 0; while (i < Z.length - 2 && z > Z[i + 1]) i++; return lerp(C.hullS[i], C.hullS[i + 1], clamp((z - Z[i]) / (Z[i + 1] - Z[i]), 0, 1)); };
/** One hull's stations for the sea (ocean.js hulls: half beam, sheer, keel, section power at n even stations): { z0, z1, data }. */
export function catProfile(G, n) {
  const C = FLEET.cat, Z = catZ(G), data = new Float32Array(n * 4);
  const at = (A, z) => { let i = 0; while (i < Z.length - 2 && z > Z[i + 1]) i++; const u = clamp((z - Z[i]) / (Z[i + 1] - Z[i]), 0, 1); return lerp(A[i], A[i + 1], u); };
  for (let i = 0; i < n; i++) { const z = lerp(Z[0], Z[Z.length - 1], i / (n - 1)); data[i * 4] = Math.max(0.02, at(C.hullB, z)); data[i * 4 + 1] = at(C.sea.S, z); data[i * 4 + 2] = at(C.hullK, z); data[i * 4 + 3] = 0.45; }
  return { z0: Z[0], z1: Z[Z.length - 1], data };
}
// A figurehead on each bow, drawn small for her slim hulls. draw(g): ship.js draws one on the centre line of a boat like g.
export function catFigureheads(B, G, draw) {
  for (const sx of [1, -1]) { B.xform(new THREE.Matrix4().makeTranslation(sx * FLEET.cat.off, catBowRise(G, G.bow - 0.1), CAT_BOW.stem.over * 0.9 - CAT_BOW.stem.back)); draw({ bow: G.bow, beamK: FLEET.cat.figureK }); }   // (up with her stem head)
  B.xform(null);
}
// A varnished stem piece up each bow, from under the forefoot to a rounded head a little over the rail.
function catStems(B, G, K) {
  const { V, C } = K, L = catHullLines(G), Z = L.Z, bow = L.bow, kz = (y) => { let a = bow - 1.2, b = bow; const f = (z) => { let i = 0; while (i < Z.length - 2 && z > Z[i + 1]) i++; const u = (z - Z[i]) / (Z[i + 1] - Z[i]); return lerp(L.K[i], L.K[i + 1], u); }; for (let k = 0; k < 24; k++) { const c = (a + b) / 2; if (f(c) < y) a = c; else b = c; } return a; };
  const top = catSheer(G, bow) + CAT_BOW.rise, ys = [0.02, 0.22, 0.42, 0.62, 0.85, 1.12, 1.4, top, top + 0.07], P = ys.map((y) => { const p = L.stem(V(0, y, y < 0.42 ? kz(y) : bow)); p.z += 0.012; return p; });
  B.tag('hull');
  for (const sx of [1, -1]) { const x = sx * T0.off;
    for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], t = b.clone().sub(a).normalize(), f = V(0, -t.z, t.y), w = (k) => 0.03 + 0.012 * k / P.length, d = 0.075, q = (p, s, k, dz) => V(x + s * w(k), p.y - f.y * dz, p.z - f.z * dz);
      B.quad(q(a, -1, i, 0), q(a, 1, i, 0), q(b, 1, i + 1, 0), q(b, -1, i + 1, 0), C.trim, f, f, f, f);
      for (const s of [1, -1]) { const n = V(s, 0, 0); B.quad(q(a, s, i, 0), q(a, s, i, d), q(b, s, i + 1, d), q(b, s, i + 1, 0), C.trim, n, n, n, n); } }
    const h = P[P.length - 1]; B.box(0.084, 0.02, 0.09, C.margin, x, h.y + 0.006, h.z - 0.036, 0.3, 0, 0); }
}
const T0 = FLEET.cat;
// Both hulls (B: the hull batch). hull(L): ship.js draws one hull of lines L on the centre line.
const NEVER = () => false;
export function* buildCatHulls(B, G, K, hull) {
  const L = catHullLines(G);
  for (const sx of [1, -1]) { B.xform(new THREE.Matrix4().makeTranslation(sx * FLEET.cat.off, 0, 0)); yield* hull(L); }
  B.xform(null);
}
// Where a deck's height y(z) bends between za and zb: joints so far apart that a straight plank stays within `eps` of it.
export function deckBreaks(y, za, zb, eps = 0.0015) {
  const n = 48, z = (i) => lerp(za, zb, i / n), out = [za];
  for (let i = 0; i < n;) { let j = n; for (; j > i + 1; j--) { let ok = true; for (let k = i + 1; k < j && ok; k++) ok = Math.abs(y(z(k)) - lerp(y(z(i)), y(z(j)), (k - i) / (j - i))) < eps; if (ok) break; } out.push(z(j)); i = j; }
  return out;
}
// A plank from x0 to x1 (x0 < x1) along z, its top at yt(z), `th` deep, in n pieces: top, both sides, the underside, its ends.
// (n: a count, or the z of every joint: deckBreaks.)
function catPlank(B, K, x0, x1, za, zb, yt, th, top, side, n) {
  const { V } = K, up = V(0, 1, 0), dn = V(0, -1, 0), pn = V(1, 0, 0), sn = V(-1, 0, 0), zs = Array.isArray(n) ? n : Array.from({ length: n + 1 }, (_, i) => lerp(za, zb, i / n));
  for (let i = 0; i < zs.length - 1; i++) {
    const a = zs[i], b = zs[i + 1], ya = yt(a), yb = yt(b);
    B.quad(V(x1, ya, a), V(x1, yb, b), V(x0, yb, b), V(x0, ya, a), top, up, up, up, up, 1);
    B.quad(V(x1, ya - th, a), V(x1, yb - th, b), V(x1, yb, b), V(x1, ya, a), side, pn, pn, pn, pn);
    B.quad(V(x0, ya, a), V(x0, yb, b), V(x0, yb - th, b), V(x0, ya - th, a), side, sn, sn, sn, sn);
    B.quad(V(x0, ya - th, a), V(x0, yb - th, b), V(x1, yb - th, b), V(x1, ya - th, a), side, dn, dn, dn, dn);
  }
  const fN = V(0, 0, 1), aN = V(0, 0, -1), y0 = yt(za), y1 = yt(zb);
  B.quad(V(x0, y1 - th, zb), V(x1, y1 - th, zb), V(x1, y1, zb), V(x0, y1, zb), side, fN, fN, fN, fN);
  B.quad(V(x1, y0 - th, za), V(x0, y0 - th, za), V(x0, y0, za), V(x1, y0, za), side, aN, aN, aN, aN);
}
// Her saloon from outside. Its walls stand where the saloon's lining is (cabins.js), so nothing inside moves: a varnished foot,
// painted sides, the fore corners cut back, a long window down each side whose panes sit over the ports below, and a cambered
// roof with rounded corners that comes out over the fore windows and the door. Its top is at the height ship.js roofTop gives.
const POD = { cut: 0.13, foot: 0.17, crown: 0.065, side: 0.085, fwd: 0.2, aft: 0.14, round: 0.3, edge: 0.055, border: 0.86 };
function catPod(B, K, h, glass, i) {
  const { V, C } = K, dy = K.deckHeight, { z0, z1, w: wb } = h, wt = wb * 0.89, top = dy((z0 + z1) / 2) + h.h, tw = top + 0.025, rake = 0.12, c = POD.cut;
  B.tag('house' + i);
  const ring = (u) => { const w = lerp(wb, wt, u), y = lerp(dy((z0 + z1) / 2) - 0.02, tw, u), zf = z1 - rake * u; return [V(-w, y, z0), V(w, y, z0), V(w, y, zf - c), V(w - c, y, zf), V(c - w, y, zf), V(-w, y, zf - c)]; };
  const levels = [0, POD.foot, 1].map(ring);
  for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) {
    const a = levels[r][k], b = levels[r][(k + 1) % 6], d = levels[r + 1][k], e = levels[r + 1][(k + 1) % 6];
    const n = V(0, 0, 0).subVectors(d, a).cross(V(0, 0, 0).subVectors(b, a)).normalize();
    if (n.x * (a.x + b.x) / 2 + n.z * ((a.z + b.z) / 2 - (z0 + z1) / 2) < 0) n.negate();
    const q = [a, b, e, d]; if (V(0, 0, 0).subVectors(b, a).cross(V(0, 0, 0).subVectors(d, a)).dot(n) < 0) q.reverse();
    B.quad(...q, r ? C.cabin : C.trim, n, n, n, n, r ? 0.08 : 0);   // (0.08: painted boards, surface.js)
  }
  // the roof: stations closer together at the ends, where its corners round off
  const rz0 = z0 - POD.aft, rz1 = z1 - rake + POD.fwd, R = POD.round, rw = wt + POD.side, y0 = top + 0.02, arc = [0, 0.06, 0.2, 0.42, 0.7, 1];
  const zs = [...arc.map((u) => rz0 + R * u), ...arc.slice().reverse().map((u) => rz1 - R * u)];
  const half = (z) => { const e = clamp(Math.min(z - rz0, rz1 - z) / R, 0, 1); return rw - R * (1 - Math.sqrt(Math.max(0, 1 - (1 - e) * (1 - e)))); };
  const U = [-1, -POD.border, -0.62, -0.36, 0, 0.36, 0.62, POD.border, 1];
  const yr = (x) => y0 + POD.crown * (1 - Math.pow(Math.min(1, Math.abs(x) / rw), 4)), at = (z, u) => { const x = half(z) * u; return V(x, yr(x), z); };
  const nr = (p) => V(4 * POD.crown * Math.pow(Math.abs(p.x) / rw, 3) / rw * Math.sign(p.x), 1, 0).normalize();
  const dn = V(0, -1, 0), low = (p) => V(p.x, y0 - POD.edge, p.z);
  for (let j = 0; j < zs.length - 1; j++) {
    const za = zs[j], zb = zs[j + 1]; if (zb - za < 1e-4) continue;
    const rim = j < 2 || j > zs.length - 4;
    for (let k = 0; k < U.length - 1; k++) { const p = [at(za, U[k]), at(zb, U[k]), at(zb, U[k + 1]), at(za, U[k + 1])];
      B.quad(...p, rim || k === 0 || k === U.length - 2 ? C.stripe : C.cabin, ...p.map(nr)); }
    for (const sx of [1, -1]) { const a = at(za, sx), b = at(zb, sx), n = V(sx * (zb - za), 0, a.x * sx - b.x * sx).normalize(), q = [low(a), low(b), b, a]; if (sx < 0) q.reverse(); B.quad(...q, C.trim, n, n, n, n); }
    B.quad(low(at(za, -1)), low(at(za, 1)), low(at(zb, 1)), low(at(zb, -1)), C.cabin, dn, dn, dn, dn);
  }
  for (const [z, s] of [[rz0, -1], [rz1, 1]]) { const a = at(z, 1), b = at(z, -1), n = V(0, 0, s), q = [low(b), low(a), a, b]; if (s < 0) q.reverse(); B.quad(...q, C.trim, n, n, n, n); }
  // the companionway: a door in the after face down to the deck, a sliding hatch on the roof
  { const dh = h.doorH, yc = top - 0.05 - dh / 2;
    B.box(0.5, dh, 0.03, C.trim, 0, yc, z0 - 0.012);
    for (const sx of [1, -1]) { B.box(0.2, dh - 0.1, 0.012, C.margin, sx * 0.12, yc, z0 - 0.032); B.box(0.035, dh + 0.04, 0.045, C.margin, sx * 0.265, yc + 0.01, z0 - 0.016); }
    B.box(0.56, 0.045, 0.62, C.trim, 0, top + 0.115, z0 + 0.3);
    for (let i = -3; i <= 3; i++) B.box(0.071, 0.012, 0.55, i % 2 ? C.margin : C.deck || C.margin, i * 0.074, top + 0.14, z0 + 0.3);   // its planked top
    for (const sx of [1, -1]) { B.box(0.035, 0.05, 1.12, C.margin, sx * 0.305, top + 0.105, z0 + 0.55); B.box(0.012, 0.01, 1.08, C.brass, sx * 0.305, top + 0.134, z0 + 0.55); }   // the runners it slides on
    B.box(0.2, 0.02, 0.022, C.brass, 0, top + 0.172, z0 + 0.09); for (const sx of [1, -1]) B.box(0.022, 0.034, 0.022, C.brass, sx * 0.09, top + 0.155, z0 + 0.09); }
  { const y = y0 + POD.crown;   // the butterfly skylight
    const tilt = 0.24, w = 0.33, ym = y + 0.125, xm = 0.167;
    B.box(0.7, 0.05, 0.56, C.margin, 0, y + 0.01, h.sky); B.box(0.64, 0.08, 0.5, C.trim, 0, y + 0.05, h.sky);
    for (const s of [1, -1]) for (let i = 0; i < 2; i++) B.box(0.32 - i * 0.16, 0.034, 0.022, C.trim, 0, y + 0.1 + i * 0.03, h.sky + s * 0.238);   // the gable ends
    for (const sx of [1, -1]) {   // two leaves, glazed, hinged at the ridge, with brass bars over the glass
      const c = Math.cos(tilt), n = Math.sin(tilt), on = (u, o) => [sx * (xm + u * c + o * n), ym - u * n + o * c];
      { const [px, py] = on(0, -0.012); B.box(w, 0.018, 0.54, C.dark, px, py, h.sky, 0, 0, -sx * tilt); }
      for (const [u, z, ww, d] of [[-w / 2 + 0.018, 0, 0.036, 0.56], [w / 2 - 0.018, 0, 0.036, 0.56], [0, 0.262, w - 0.07, 0.036], [0, -0.262, w - 0.07, 0.036], [0, 0, w - 0.07, 0.022]]) { const [px, py] = on(u, 0.004); B.box(ww, 0.026, d, C.margin, px, py, h.sky + z, 0, 0, -sx * tilt); }
      for (const dz of [-0.128, 0.128]) { const [px, py] = on(0, 0); glass.push([px, py, h.sky + dz, 14, -sx * tilt, w - 0.07, 0.232]); for (const q of [-0.05, 0.05]) { const p = on(-w / 2 + 0.03, 0.026), r = on(w / 2 - 0.03, 0.026); B.rod(V(p[0], p[1], h.sky + dz + q), V(r[0], r[1], h.sky + dz + q), 0.006, 0.006, C.brass, 4); } }
      for (const dz of [-0.17, 0.17]) { const [px, py] = on(-w / 2 + 0.03, 0.02); B.box(0.05, 0.01, 0.045, C.brass, px, py, h.sky + dz, 0, 0, -sx * tilt); }
    }
    B.rod(V(0, ym + 0.05, h.sky - 0.28), V(0, ym + 0.05, h.sky + 0.28), 0.014, 0.014, C.trim, 6, true); }
  // the side windows: one dark band with a pane over each port, thin posts between them
  { const yb = dy((z0 + z1) / 2) - 0.02, yw = top - 0.22, lean = Math.atan((wb - wt) / (tw - yb)), x = lerp(wb, wt, (yw - yb) / (tw - yb)), P = h.ports, dz = P[1] - P[0], za = P[0] - dz / 2, zb = P[P.length - 1] + dz / 2 - 0.1;
    for (const sx of [1, -1]) { B.box(0.02, 0.32, zb - za, C.dark, sx * (x + 0.004), yw, (za + zb) / 2, 0, 0, sx * lean);
      B.box(0.03, 0.028, zb - za + 0.05, C.trim, sx * (lerp(wb, wt, (yw - 0.17 - yb) / (tw - yb)) + 0.006), yw - 0.17, (za + zb) / 2, 0, 0, sx * lean);   // the sill
      for (const p of P) { const a = Math.max(za + 0.04, p - dz / 2 + 0.03), b = Math.min(zb - 0.04, p + dz / 2 - 0.03); glass.push([sx * (x + 0.016), yw, (a + b) / 2, 6, sx * lean, b - a, 0.25]); } } }
}
// Down each hull's outer side: a spray rail low on her topsides, and long lights to the berths below, set along her planking.
function catTopsides(B, K, G, glass) {
  const { V, C } = K, T = FLEET.cat, y = 0.3, z0 = -3.0, z1 = 7.6, n = 18, out = 0.032;
  B.tag('hull');
  const p = (z, yy, o) => V(catHalf(G, z, yy) + o, yy, z);
  for (const sx of [1, -1]) for (const side of [1, -1]) {
    const at = (q) => V(sx * T.off + side * q.x, q.y, q.z), up = V(side * 0.3, 1, 0).normalize(), dn = V(side * 0.4, -1, 0).normalize();
    for (let i = 0; i < n; i++) { const a = lerp(z0, z1, i / n), b = lerp(z0, z1, (i + 1) / n), oa = out * Math.min(1, i / 1.5, (n - i) / 3), ob = out * Math.min(1, (i + 1) / 1.5, (n - i - 1) / 3);
      const u = [p(a, y + 0.03, 0), p(b, y + 0.03, 0), p(b, y, ob), p(a, y, oa)].map(at), d = [p(a, y, oa), p(b, y, ob), p(b, y - 0.035, 0), p(a, y - 0.035, 0)].map(at);
      if (side > 0) { u.reverse(); d.reverse(); } B.quad(...u, C.hull, up, up, up, up); B.quad(...d, C.hull, dn, dn, dn, dn); }
  }
  for (const sx of [1, -1]) for (const z of [-1.0, 0.1, 1.2, 2.3]) {
    const yw = 0.49, x = catHalf(G, z, yw), lean = Math.atan(catHalf(G, z, yw + 0.06) - catHalf(G, z, yw - 0.06)) / 0.12, yaw = Math.atan((catHalf(G, z + 0.3, yw) - catHalf(G, z - 0.3, yw)) / 0.6);
    B.box(0.022, 0.17, 0.72, C.dark, sx * (T.off + x + 0.004), yw, z, 0, sx * yaw, -sx * lean);
    glass.push([sx * (T.off + x + 0.017), yw, z, 6, -sx * lean, 0.62, 0.1, sx * yaw]);
  }
}
// A round port's brass rim on a side facing +x or -x (side), bolted through: shared by every boat's round ports. 104 triangles.
export function portRim(D, K, x, y, z, side, r, bolts = 4) {
  const { V, C } = K, n = 14, t = r * 0.15, P = (k, q, o) => { const a = k * 2 * Math.PI / n; return V(x + side * o, y + q * Math.cos(a), z + q * Math.sin(a)); }, N = (k, u) => { const a = k * 2 * Math.PI / n; return V(side * (1 - Math.abs(u)), u * Math.cos(a), u * Math.sin(a)).normalize(); };
  for (let k = 0; k < n; k++) {   // (a face and an outer edge, rounded by its normals; an inner edge down to the glass)
    D.quad(P(k, r + t, -t), P(k + 1, r + t, -t), P(k + 1, r + t * 0.4, t), P(k, r + t * 0.4, t), C.brass, N(k, 0.8), N(k + 1, 0.8), N(k + 1, 0.25), N(k, 0.25));
    D.quad(P(k, r + t * 0.4, t), P(k + 1, r + t * 0.4, t), P(k + 1, r - t, 0), P(k, r - t, 0), C.brass, N(k, 0.25), N(k + 1, 0.25), N(k + 1, -0.7), N(k, -0.7));
  }
  for (let i = 0; i < bolts; i++) { const a = (i + 0.5) * 2 * Math.PI / bolts, q = 0.0075, cx = x + side * (t + 0.003), cy = y + r * Math.cos(a), cz = z + r * Math.sin(a); D.quad(V(cx, cy - q, cz), V(cx, cy, cz - q), V(cx, cy + q, cz), V(cx, cy, cz + q), C.dark, ...Array(4).fill(V(side, 0, 0))); }
}
// The lifelines along each hull's outer side, from forward of the davit to the crossbeam: the quarters stay open for the
// ladder, the rods and coming alongside. They stand low, so the pot hauler's arm and the eased jib pass over them.
const STERN_GAP = FLEET.cat.swim.gap;   // half the opening in her stern rail (m)
const LIFE = { zs: [0.1, 1.25, 2.4, 3.55, 4.75, 5.85, 6.85], h: 0.5, mid: 0.27 };
function catLifelines(B, D, K, G) {
  const { V, C } = K, T = FLEET.cat;
  for (const sx of [1, -1]) {
    const foot = (z) => V(sx * (T.off + catHalf(G, z, catSheer(G, z)) - 0.045), catSheer(G, z), z), at = (z, h) => { const f = foot(z); return V(f.x - sx * 0.02 * h, f.y + h, z); };
    B.tag('catlines');
    LIFE.zs.forEach((z, i) => { const f = foot(z);
      B.rod(f, at(z, LIFE.h), 0.015, 0.013, C.metal, 6, true); B.box(0.06, 0.02, 0.08, C.metal, f.x, f.y + 0.012, z);
      D.tag('catlines'); D.geo(new THREE.SphereGeometry(0.02, 5, 3), C.metal, D.at(f.x - sx * 0.01, f.y + LIFE.h, z));
      if (i) { const p = LIFE.zs[i - 1]; for (const [h, r] of [[LIFE.h - 0.01, 0.0085], [LIFE.mid, 0.007]]) B.rod(at(p, h), at(z, h), r, r, C.metal, 4); } });
    const e = LIFE.zs[0], l = LIFE.zs[LIFE.zs.length - 1];
    B.rod(at(e, LIFE.h - 0.02), foot(e - 0.24), 0.013, 0.013, C.metal, 5, true);        // a brace at each end
    B.rod(at(l, LIFE.h - 0.02), foot(l + 0.32), 0.013, 0.013, C.metal, 5, true);
    // two fenders, tied along the lines inboard
    D.tag('catlines');
    for (const z of [5.1, 5.5]) { const p = at(z, 0.26); p.x -= sx * 0.09;
      D.geo(new THREE.CylinderGeometry(0.055, 0.055, 0.3, 8, 1, true), '#f4efe2', D.at(p.x, p.y, z)); for (const s of [1, -1]) D.geo(new THREE.SphereGeometry(0.055, 8, 4), C.stripe, D.at(p.x, p.y + s * 0.15, z, 0, 0, 0, 1, 0.7, 1));
      D.rod(V(p.x, p.y + 0.18, z), at(z, LIFE.h - 0.01), 0.006, 0.006, C.rope, 4); }
  }
}
// A hull's low cabin trunk: painted, its top edges eased and its fore end sloped, with cushions along it to lie or sit on.
function catTrunk(B, D, K, x, hd) {
  const { V, C } = K, R = FLEET.cat.trunk, sl = 0.42;
  const prof = [[-R.w, -0.03], [-R.w, 0.72], [-R.w + 0.055, 0.96], [0, 1.06], [R.w - 0.055, 0.96], [R.w, 0.72], [R.w, -0.03]];
  const at = (z, k) => { const u = clamp((R.z1 - z) / sl, 0, 1), f = 0.35 + 0.65 * u * (2 - u); return V(x + prof[k][0] * (0.86 + 0.14 * u), hd(z) + (prof[k][1] > 0 ? prof[k][1] * R.h * f : -0.03), z); };
  const zs = [R.z0, 1, 2, 3, R.z1 - sl, R.z1 - sl * 0.6, R.z1 - sl * 0.25, R.z1];
  for (let j = 0; j < zs.length - 1; j++) for (let k = 0; k < 6; k++) { const p = [at(zs[j], k), at(zs[j + 1], k), at(zs[j + 1], k + 1), at(zs[j], k + 1)], n = V(0, 0, 0).subVectors(p[1], p[0]).cross(V(0, 0, 0).subVectors(p[3], p[0])).normalize(); B.quad(...p, C.cabin, n, n, n, n); }
  for (const [z, s] of [[R.z0, -1], [R.z1, 1]]) { const n = V(0, 0, s); for (let k = 0; k < 3; k++) { const q = [at(z, k), at(z, 6 - k), at(z, 5 - k), at(z, k + 1)]; if (s < 0) q.reverse(); B.quad(...q, C.cabin, n, n, n, n); } }
  for (const s of [1, -1]) B.box(0.03, 0.035, R.z1 - R.z0 - sl, C.trim, x + s * (R.w + 0.01), hd((R.z0 + R.z1) / 2) + 0.02, (R.z0 + R.z1 - sl) / 2);   // a varnished foot
  const pad = '#d9c6a0', a = 1.06, b = R.z1 - sl - 0.02, np = 3, len = (b - a) / np;
  for (let i = 0; i < np; i++) { const z = a + len * (i + 0.5), y = hd(z) + R.h + 0.045;
    B.box(0.42, 0.055, len - 0.035, pad, x, y, z); B.box(0.36, 0.02, len - 0.095, pad, x, y + 0.035, z);
    D.tag('housetrunk'); for (const s of [1, -1]) D.box(0.012, 0.012, len - 0.03, C.stripe, x + s * 0.211, y + 0.024, z);
    for (const q of [-0.25, 0.25]) D.geo(new THREE.CylinderGeometry(0.014, 0.014, 0.006, 4), C.stripe, D.at(x, y + 0.046, z + q * len)); }
  B.geo(new THREE.CylinderGeometry(0.065, 0.065, 0.4, 12), C.stripe, B.at(x, hd(b) + R.h + 0.13, b - 0.09, 0, 0, Math.PI / 2));   // a bolster at the fore end
}
// A chain from a to b, n links of half width r lying alternately flat and on edge: 36 triangles a link, for any boat's cable.
export function chainLinks(D, K, a, b, r, n = Math.ceil(a.distanceTo(b) / (r * 2.9))) {
  const d = b.clone().sub(a), q = new THREE.Quaternion().setFromUnitVectors(K.V(0, 1, 0), d.normalize()), roll = new THREE.Quaternion().setFromAxisAngle(K.V(0, 1, 0), Math.PI / 2), one = K.V(1, 1, 1), w = r * 0.29;
  for (let k = 0; k <= n; k++) D.geo(new THREE.TorusGeometry(r, w, 3, 6).rotateZ(Math.PI / 6).scale(1, 1.93, 1), k % 2 ? '#77828c' : K.C.metal, new THREE.Matrix4().compose(a.clone().lerp(b, k / n), k % 2 ? q.clone().multiply(roll) : q, one));
}
// Turns of rope round an upright drum at (x, y, z): n rounded rings of pitch p, 2 bands of 12 faces each. Shared by every winch and bitt.
export function ropeTurns(D, K, x, y, z, r, n, p) {
  const { V, C } = K, m = 12, at = (k, q, h) => { const a = k * 2 * Math.PI / m + 0.13; return V(x + q * Math.cos(a), h, z + q * Math.sin(a)); }, N = (k, u) => { const a = k * 2 * Math.PI / m + 0.13; return V(Math.cos(a), u, Math.sin(a)).normalize(); };
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) { const y0 = y + i * p, ym = y0 + p / 2, y1 = y0 + p, o = r + p * 0.45;
    D.quad(at(k, r, y0), at(k + 1, r, y0), at(k + 1, o, ym), at(k, o, ym), C.rope, N(k, -1.4), N(k + 1, -1.4), N(k + 1, 0), N(k, 0));
    D.quad(at(k, o, ym), at(k + 1, o, ym), at(k + 1, r, y1), at(k, r, y1), C.rope, N(k, 0), N(k + 1, 0), N(k + 1, 1.4), N(k, 1.4)); }
}
// Everything on deck (B: always drawn, D: near only), with the envelope lines in use. The parts other code looks for keep the
// names they have on every boat (cockpit, house0, horse, partners, rails, cleats, windlass, roller, chain, lanternpole,
// lifering, door, mastcleats); her own begin 'cat' (tests/ship/clip.mjs).
// (in parts: it yields wherever due() says the time is up: ship.js slice)
export function* buildCatDeck(B, D, G, K, glass, due = NEVER) {
  const { V, C } = K, T = FLEET.cat, dy = K.deckHeight;
  const hd = (z) => catSheer(G, z) - T.hullBul;                  // each hull's own deck
  const xi = (z, y = dy(z)) => T.off - catHalf(G, z, y) + 0.03;  // the platform's edge, against a hull's inner topside
  const plat = (z) => dy(z), th = T.thick, XM = 1.62;            // the slats run out to XM, a margin plank on to each hull
  // The platform: fore-and-aft slats with the sea showing between them, a margin plank against each hull.
  if (due()) yield;
  B.tag('deck');
  if (due()) yield;
  { const zs = deckBreaks(dy, T.z0, T.z1), n = Math.ceil((T.z1 - T.z0) / 0.7), pitch = T.slat + T.gap, ns = Math.floor((2 * XM + T.gap) / pitch), x0 = -(ns * pitch - T.gap) / 2;
    for (let i = 0; i < ns; i++) { const a = x0 + i * pitch; catPlank(B, K, a, a + T.slat, T.z0, T.z1, plat, th, C.trim, C.margin, zs); }   // (the slats varnished: the hulls' decks are the deck colour)
    for (const sx of [1, -1]) for (let i = 0; i < n; i++) {   // the margin planks: a strip following the hull's side
      const a = lerp(T.z0, T.z1, i / n), b = lerp(T.z0, T.z1, (i + 1) / n), up = V(0, 1, 0), dn = V(0, -1, 0), q = [V(sx * XM, plat(a), a), V(sx * xi(a), plat(a), a), V(sx * xi(b), plat(b), b), V(sx * XM, plat(b), b)];
      if (sx > 0) B.quad(q[0], q[3], q[2], q[1], C.margin, up, up, up, up, 1); else B.quad(q[0], q[1], q[2], q[3], C.margin, up, up, up, up, 1);
      const r = q.map((p) => V(p.x, p.y - th - 0.03, p.z)); if (sx > 0) B.quad(r[0], r[1], r[2], r[3], C.hull, dn, dn, dn, dn); else B.quad(r[0], r[3], r[2], r[1], C.hull, dn, dn, dn, dn);
      const sn = V(-sx, 0, 0); if (sx > 0) B.quad(r[0], r[3], q[3], q[0], C.margin, sn, sn, sn, sn); else B.quad(r[0], q[0], q[3], r[3], C.margin, sn, sn, sn, sn);
    }
  }
  // A pair of cambered timber thresholds. Sample the walked surface, including the tapered ends.
  const H = G.deck.hulls, L = H.landing, Z = G.deck.Z;
  const stations = [L.z0, L.z0 + L.taper, L.z1 - L.taper, L.z1, ...Z.filter(z => z > L.z0 && z < L.z1)].sort((a,b) => a-b);
  if (due()) yield;
  for (const side of [-1, 1]) {
    const edge = (z, t) => {
      let i = 0; while (i < Z.length - 2 && Z[i+1] < z) i++;
      const x = side * (lerp(H.X[i], H.X[i+1], (z-Z[i])/(Z[i+1]-Z[i])) - (1-t)*hullRampWidth(H,z));
      return V(x, deckAt(G.deck,x,z) + 0.004, z);
    };
    for (let j = 1; j < stations.length; j++) for (let i = 0; i < 8; i++) {
      const a = stations[j-1], b = stations[j], u = i/8, v = (i+1)/8;
      const q = [edge(a,u), edge(b,u), edge(b,v), edge(a,v)];
      if (side < 0) q.reverse();
      const n = q[1].clone().sub(q[0]).cross(q[3].clone().sub(q[0])).normalize();
      B.quad(...q, i === 7 || i === 0 ? C.trim : C.margin, n,n,n,n,1);
    }
    for (const z of [L.z0,L.z1]) for (let i=0;i<8;i++) {
      const a=edge(z,i/8), b=edge(z,(i+1)/8), n=V(0,0,z === L.z0 ? -1 : 1);
      const q=[a,b,V(b.x,plat(z),z),V(a.x,plat(z),z)];
      if (side*n.z>0) q.reverse();
      B.quad(...q,C.trim,n,n,n,n);
    }
  }
  // The crossbeams under it, their ends lashed where they pass into the hulls; the last is the mast beam with the step on it
  // and a dolphin striker under it, stayed to the hulls.
  if (due()) yield;
  B.tag('deck'); D.tag('deck');   // (the platform's own structure: what stands on the platform stands on them too)
  if (due()) yield;
  for (const bm of T.beams) {
    const y = plat(bm.z) - th, xe = xi(bm.z, y - bm.d / 2) - 0.02;
    B.box(2 * T.off, bm.d, bm.w, C.spar, 0, y - bm.d / 2, bm.z);
    B.box(2 * T.off - 0.02, 0.025, bm.w + 0.02, C.trim, 0, y - bm.d + 0.012, bm.z);
    for (const sx of [1, -1]) for (const dx of [0.05, 0.13]) D.box(0.035, bm.d + 0.03, bm.w + 0.03, C.rope, sx * (xe - dx), y - bm.d / 2, bm.z);   // the lashings
  }
  if (due()) yield;
  { const h = G.houses[0], z0 = h.z0 + 0.05, z1 = h.z1 - 0.05, dn = V(0, -1, 0), x = h.w + 0.1, n = 4;   // the saloon's floor seen from below: a sheathed panel under the slats between the beams
    for (let i = 0; i < n; i++) { const a = lerp(z0, z1, i / n), b = lerp(z0, z1, (i + 1) / n), ya = plat(a) - th - 0.006, yb = plat(b) - th - 0.006;
      B.quad(V(-x, ya, a), V(x, ya, a), V(x, yb, b), V(-x, yb, b), C.hull, dn, dn, dn, dn); }
    for (const sx of [1, -1]) B.box(0.05, 0.06, z1 - z0, C.spar, sx * x, plat((z0 + z1) / 2) - th - 0.036, (z0 + z1) / 2); }
  if (due()) yield;
  { const mb = T.beams[T.beams.length - 1], y = plat(mb.z) - th - mb.d, ys = y - 0.42;
    B.rod(V(0, y, mb.z), V(0, ys, mb.z), 0.035, 0.028, C.metal, 6, true);
    for (const sx of [1, -1]) B.rod(V(0, ys + 0.02, mb.z), V(sx * (xi(mb.z, y) - 0.05), y + 0.01, mb.z), 0.011, 0.011, C.wire, 4);
    // The mast step: a pad on the beam under the platform's slats, cheeks either side of the mast's heel, bolted through.
    const m = G.masts[0], yd = plat(m.z), xc = 0.24 * m.s + 0.04;
    B.box(2 * xc + 0.24, 0.05, 0.6, C.trim, 0, yd + 0.025, m.z);
    B.tag('partners'); D.tag('partners');
    for (const sx of [1, -1]) { B.box(0.06, 0.44, 0.44, C.spar, sx * xc, yd + 0.27, m.z); D.geo(new THREE.CylinderGeometry(0.022, 0.022, 2 * xc + 0.1, 6), C.metal, D.at(0, yd + 0.36 + sx * 0.08, m.z + sx * 0.12, 0, 0, Math.PI / 2)); }
  }
  // Each hull's own deck: a low cabin trunk with a sliding hatch over the berth below, a forehatch, a boarding step at the stern.
  if (due()) yield;
  B.tag('hull'); for (const sx of [1, -1]) B.box(0.13, 0.1, 0.02, C.dark, sx * T.off, T.rudder.y + 0.04, -3.306);   // the slot in each transom its rudder's arm goes in by
  if (due()) yield;
  B.tag('housetrunk');   // (house*: its ports' glass is set in it)
  if (due()) yield;
  { const R = T.trunk;
    for (const sx of [1, -1]) {
      const x = sx * T.off;
      if (due()) yield; catTrunk(B, D, K, x, hd); if (due()) yield;
      B.box(0.42, 0.05, 0.62, C.trim, x, hd(R.z0 + 0.4) + R.h + 0.03, R.z0 + 0.4);                         // the sliding hatch
      for (const dx of [-0.23, 0.23]) B.box(0.03, 0.04, 1.1, C.trim, x + dx, hd(R.z0 + 0.6) + R.h + 0.02, R.z0 + 0.6);   // its runners
      for (const z of [1.3, 2.4, 3.5]) for (const s2 of [1, -1]) { const y = hd(z) + R.h * 0.5; D.tag('housetrunk'); D.geo(new THREE.CylinderGeometry(0.086, 0.086, 0.02, 10, 1, true), C.brass, D.at(x + s2 * (R.w + 0.008), y, z, 0, 0, Math.PI / 2)); glass.push([x + s2 * (R.w + 0.02), y, z, 8, 0, Math.PI / 2]); }
      D.tag('housetrunk');
      const lid = hd(R.z0 + 0.4) + R.h + 0.055;
      for (let i = -2; i <= 2; i++) D.box(0.069, 0.01, 0.54, i % 2 ? C.margin : C.trim, x + i * 0.073, lid + 0.004, R.z0 + 0.4);
      D.box(0.18, 0.012, 0.075, C.dark, x, lid + 0.012, R.z0 + 0.23);
      for (const side of [-1,1]) {
        D.box(0.022, 0.035, 0.04, C.brass, x + side * 0.072, lid + 0.03, R.z0 + 0.23);
        for (const z of [1.3,2.4,3.5]) {
          const y = hd(z) + R.h * 0.5, px = x + side * (R.w + 0.02);
          portRim(D, K, px, y, z, side, 0.087);
        }
      }
      D.rod(V(x-0.082,lid+0.047,R.z0+0.23),V(x+0.082,lid+0.047,R.z0+0.23),0.012,0.012,C.brass,8);
      const hz = T.holdZ, hy = hd(hz);
      B.box(0.36, 0.07, 0.4, C.trim, x, hy + 0.035, hz);
      B.box(0.3, 0.02, 0.34, C.cabin, x, hy + 0.08, hz);
      for (const dx of [-0.09, 0.09]) D.box(0.055, 0.018, 0.075, C.brass, x + dx, hy + 0.095, hz + 0.145);
      D.box(0.105, 0.012, 0.048, C.metal, x, hy + 0.095, hz - 0.11);
      D.box(0.075, 0.018, 0.015, C.brass, x, hy + 0.11, hz - 0.11);
      B.tag('hull'); B.box(0.5, 0.04, 0.2, C.trim, x, 0.42, -3.38); for (const dx of [-0.22, 0.22]) B.box(0.04, 0.22, 0.06, C.metal, x + dx, 0.52, -3.33);   // a boarding step on the transom
      B.tag('housetrunk');
    }
  }
  if (due()) yield; catStems(B, G, K); if (due()) yield; catTopsides(B, K, G, glass); if (due()) yield; catLifelines(B, D, K, G);
  // Her keels: a long shallow keel under each hull, the stems' forefoot down to it.
  if (due()) yield;
  B.tag('keel');
  if (due()) yield;
  { const Kk = T.keel, Z = catZ(G), kAt = (z) => { let i = 0; while (i < Z.length - 2 && z > Z[i + 1]) i++; return lerp(T.hullK[i], T.hullK[i + 1], clamp((z - Z[i]) / (Z[i + 1] - Z[i]), 0, 1)); };
    const n = 8;
    for (const sx of [1, -1]) {
      const x = sx * T.off, dep = (z) => Kk.d * Math.min(1, (z - Kk.z0) / 0.8, (Kk.z1 - z) / 1.6);
      for (let i = 0; i < n; i++) {
        const a = lerp(Kk.z0, Kk.z1, i / n), b = lerp(Kk.z0, Kk.z1, (i + 1) / n), ya = kAt(a) + 0.03, yb = kAt(b) + 0.03, la = ya - Math.max(0.01, dep(a)), lb = yb - Math.max(0.01, dep(b));
        for (const s2 of [1, -1]) { const nn = V(s2, 0, 0), q = [V(x + s2 * Kk.t, ya, a), V(x + s2 * Kk.t, yb, b), V(x + s2 * Kk.t, lb, b), V(x + s2 * Kk.t, la, a)]; if (s2 > 0) B.quad(q[0], q[1], q[2], q[3], C.bottom, nn, nn, nn, nn); else B.quad(q[0], q[3], q[2], q[1], C.bottom, nn, nn, nn, nn); }
        const dn = V(0, -1, 0); B.quad(V(x + Kk.t, la, a), V(x + Kk.t, lb, b), V(x - Kk.t, lb, b), V(x - Kk.t, la, a), C.bottom, dn, dn, dn, dn);
      }
    }
  }
  // The forward crossbeam: a spar from bow to bow on chocks on their decks, its striker under the middle with its stays, and
  // the forestay's iron.
  if (due()) yield;
  B.tag('catbeam');
  if (due()) yield;
  { const b = T.beam;
    B.rod(V(-T.off - 0.12, b.y, b.z), V(T.off + 0.12, b.y, b.z), b.r, b.r, C.spar, 8, true);
    for (const sx of [1, -1]) { const y0 = hd(b.z); B.box(0.34, b.y - b.r - y0 + 0.03, 0.24, C.trim, sx * T.off, (y0 + b.y - b.r) / 2, b.z);
      D.tag('catbeam'); D.geo(new THREE.CylinderGeometry(b.r + 0.012, b.r + 0.012, 0.05, 8), C.rope, D.at(sx * (T.off - 0.2), b.y, b.z, 0, 0, Math.PI / 2)); }   // its lashing inboard of the chock
    B.rod(V(0, b.y, b.z), V(0, b.y - 0.52, b.z), 0.03, 0.022, C.metal, 5, true);
    for (const sx of [1, -1]) B.rod(V(0, b.y - 0.51, b.z), V(sx * (T.off - 0.25), b.y - 0.02, b.z), 0.01, 0.01, C.wire, 4);
    B.geo(new THREE.CylinderGeometry(b.r + 0.014, b.r + 0.014, 0.09, 8), C.metal, B.at(0, b.y, b.z, 0, 0, Math.PI / 2));
    B.box(0.05, 0.1, 0.03, C.metal, 0, b.y + b.r + 0.04, b.z);
    B.box(0.03, 0.03, 0.17, C.metal, -0.022, b.y - 0.005, b.z + b.r + 0.07);   // the bow lantern's iron
    // Its fittings: a cap on each end, a strap over it either side of each chock, bolted down through the chock's flanges.
    for (const sx of [1, -1]) { const xe = sx * (T.off + 0.12), y0 = hd(b.z);
      B.geo(new THREE.CylinderGeometry(b.r + 0.008, b.r + 0.008, 0.035, 8), C.metal, B.at(xe - sx * 0.012, b.y, b.z, 0, 0, Math.PI / 2));
      D.geo(new THREE.CylinderGeometry(b.r * 0.45, b.r * 0.45, 0.012, 8), C.dark, D.at(xe + sx * 0.008, b.y, b.z, 0, 0, Math.PI / 2));
      for (const dx of [-0.13, 0.13]) { const x = sx * T.off + dx;
        D.geo(new THREE.TorusGeometry(b.r + 0.006, 0.009, 3, 7, Math.PI), C.metal, D.at(x, b.y, b.z, 0, Math.PI / 2, 0));
        for (const dz of [-1, 1]) { const ct = b.y - b.r + 0.015, z = b.z + dz * (b.r + 0.006);
          D.box(0.04, b.y - ct, 0.012, C.metal, x, (b.y + ct) / 2, z);                                          // the strap's leg
          D.box(0.04, 0.01, 0.03, C.metal, x, ct + 0.005, b.z + dz * 0.1);                                      // its flange on the chock
          D.box(0.016, 0.01, 0.016, C.dark, x, ct + 0.014, b.z + dz * 0.1); } } }
  }
  // The catwalk from the platform to the crossbeam, and the trampoline either side of it: a net laced to the hulls.
  if (due()) yield;
  B.tag('catspine');
  if (due()) yield;
  { const za = T.z1 - 0.06, zb = T.beam.z - T.beam.r - 0.01;
    catPlank(B, K, -T.spine / 2, T.spine / 2, za, zb, (z) => dy(z), 0.07, C.trim, C.trim, 5);
    for (const sx of [1, -1]) catPlank(B, K, sx * (T.spine / 2 - 0.018) - 0.018, sx * (T.spine / 2 - 0.018) + 0.018, za, zb, (z) => dy(z) + 0.03, 0.03, C.margin, C.margin, 5); }
  if (due()) yield;
  B.tag('catnet');
  if (due()) yield;
  { const NET = '#ece6d4', za = T.z1 + 0.05, zb = T.beam.z - T.beam.r - 0.03, yn = (z) => dy(z) - 0.035, x0 = T.spine / 2, nz = Math.round((zb - za) / T.net);
    const gap = 0.075, xb = (z) => xi(z, yn(z)) - 0.012, xn = (z) => xb(z) - gap;   // a batten on each hull's inner side, the net's bolt rope laced to it across the gap
    for (const sx of [1, -1]) {
      // Warp fans with the bows. Both sets of strands share the same perimeter. Each strand is a few long pieces following the sag;
      // every other one belongs to the hull (drawn at any distance), the rest close up only.
      const nx = Math.round((xn(za) - x0) / T.net);
      const knot = (u, v, lift) => { const z = lerp(za, zb, v); return V(sx * lerp(x0, xn(z), u), yn(z) - T.netSag * 16 * u * (1-u) * v * (1-v) + lift, z); };
      D.tag('catnet');
      if (due()) yield;
      for (let j = 0; j <= nz; j++) { const end = j === 0 || j === nz, r = end ? 0.014 : 0.0075, m = 4;
        for (let i = 0; i < m; i++) (j % 2 ? D : B).rod(knot(i / m, j / nz, -0.004), knot((i + 1) / m, j / nz, -0.004), r, r, NET, end ? 5 : 3); }
      if (due()) yield;
      for (let i = 1; i < nx; i++) for (let j = 0, m = 6; j < m; j++) (i % 2 ? D : B).rod(knot(i / nx, j / m, 0.004), knot(i / nx, (j + 1) / m, 0.004), 0.0075, 0.0075, '#dbd3bb', 3);
      if (due()) yield;
      const ns = 8, P = (f, z) => V(sx * f(z), yn(z), z);
      for (let i = 0; i < ns; i++) { const a = lerp(za, zb, i / ns), b = lerp(za, zb, (i + 1) / ns);
        B.rod(P(xn, a), P(xn, b), 0.011, 0.011, '#d8cfb6', 4);                                                  // the bolt rope round the net's edge
        B.rod(V(sx * xb(a), yn(a) + 0.008, a), V(sx * xb(b), yn(b) + 0.008, b), 0.022, 0.022, C.trim, 5); }    // the lacing batten, bolted to the hull
      D.tag('catnet');
      const nl = Math.round((zb - za) / 0.13);
      for (let i = 0; i < nl; i++) { const a = lerp(za, zb, i / nl), b = lerp(za, zb, (i + 1) / nl), lo = i % 2 ? xb : xn, hi = i % 2 ? xn : xb;   // the lacing, zigzag from rope to batten
        D.rod(V(sx * lo(a), yn(a) + 0.006, a), V(sx * hi(b), yn(b) + 0.006, b), 0.0045, 0.0045, '#c9bd9c', 3); }
      for (let i = 0; i <= 6; i++) { const z = lerp(za + 0.1, zb - 0.1, i / 6); D.box(0.012, 0.022, 0.022, C.metal, sx * (xb(z) - 0.025), yn(z) + 0.008, z, Math.PI / 4, 0, 0); }   // the batten's bolts
      B.tag('catnet');
    } }
  // The cockpit, as on every keelboat: coamings with a sheet winch each, the helm seat across them.
  if (due()) yield;
  B.tag('cockpit');
  if (due()) yield;
  for (const sx of [1, -1]) {
    B.box(0.07, 0.2, 2.2, C.trim, sx * 0.72, 0.74, -1.6);
    B.geo(new THREE.CylinderGeometry(0.055, 0.07, 0.12, 8), C.metal, B.at(sx * 0.72, 0.9, -0.95));
    D.tag('cockpit');
    const wx = sx * 0.72;
    ropeTurns(D, K, wx, 0.89, -0.95, 0.066, 3, 0.017);
    for (const y of [0.884,0.951]) D.geo(new THREE.CylinderGeometry(0.078,0.078,0.014,10),C.brass,D.at(wx,y,-0.95));
    B.box(0.16, 0.035, 0.05, C.dark, sx * 0.72, 0.975, -0.95);
  }
  if (due()) yield;
  for (const sx of [1, -1]) {   // varnished caps on the coamings, their winch pads, a pocket for the winch handle
    B.box(0.11, 0.022, 2.24, C.margin, sx * 0.72, 0.851, -1.6);
    B.box(0.15, 0.012, 0.2, C.trim, sx * 0.72, 0.868, -0.95);
    D.box(0.012, 0.11, 0.09, C.dark, sx * (0.72 - 0.041), 0.76, -1.45); D.box(0.006, 0.02, 0.1, C.margin, sx * (0.72 - 0.045), 0.825, -1.45); }
  GEAR.roundBox(B, 1.3, 0.06, 0.3, '#d9c6a0', 0, G.wheel ? 0.91 : 0.81, -2.55, 0.05, 0.025); for (const x of [-0.42, 0, 0.42]) D.geo(new THREE.CylinderGeometry(0.014, 0.014, 0.006, 6), C.stripe, D.at(x, G.wheel ? 0.941 : 0.841, -2.55));   // its cushion
  B.box(1.37, G.wheel ? 0.22 : 0.12, 0.3, C.trim, 0, G.wheel ? 0.77 : 0.72, -2.55);   // a locker under the helm seat's back (helmseats.js builds the seat on the coamings)
  if (!G.wheel) for (const sx of [1, -1]) B.box(0.07, 0.22, 0.06, C.trim, sx * 0.7, 0.95, -2.36);   // a chock on each coaming under the helm seat's back posts (helmseats.js HELM.back)
  // The deck house, the mainsheet's horse on its roof, the mast's collar on the deck and its cleats.
  G.houses.forEach((h, i) => catPod(B, K, h, glass, i));
  if (due()) yield;
  B.tag('cathouse');   // windows in the pod's fore face, looking forward over the trampoline, and handrails along its roof
  if (due()) yield;
  for (const h of G.houses) { const yb = dy((h.z0 + h.z1) / 2) - 0.02, top = dy((h.z0 + h.z1) / 2) + h.h, tw = top + 0.025, wt = h.w * 0.89, rake = 0.12, yw = top - 0.27;
    const f = (yw - yb) / (tw - yb), leanF = Math.atan(rake / (tw - yb)), zf = h.z1 - rake * f;
    B.tag('glass'); for (const sx of [1, -1]) { B.box(wt * 0.76, 0.34, 0.02, C.dark, sx * wt * 0.43, yw, zf + 0.004, -leanF, 0, 0); glass.push([sx * wt * 0.43, yw, zf + 0.016, 7, -leanF, wt * 0.76 - 0.07, 0.27]); } }
  D.tag('grabrails');
  if (due()) yield;
  for (const h of G.houses) for (const sx of [1, -1]) { const y = dy((h.z0 + h.z1) / 2) + h.h + 0.02, x = sx * h.w * 0.62;
    D.rod(V(x, y + 0.16, h.z0 + 0.35), V(x, y + 0.16, h.z1 - 0.45), 0.018, 0.018, C.trim, 5, true);
    for (const z of [h.z0 + 0.4, (h.z0 + h.z1) / 2 - 0.1, h.z1 - 0.5]) D.box(0.03, 0.17, 0.04, C.trim, x, y + 0.08, z); }
  if (due()) yield;
  B.tag('horse');
  if (due()) yield;
  for (const m of G.masts) { const z = K.horseZ(m), y = K.roofTop(G, z) + 0.02; B.box(0.64, 0.04, 0.06, C.metal, 0, y, z); m.sheet = { y: y + 0.065, z }; }
  if (due()) yield;
  B.tag('partners'); for (const m of G.masts) B.geo(new THREE.CylinderGeometry(0.2 * m.s, 0.24 * m.s, 0.1, 8), C.trim, B.at(0, K.houseTop(G, m.z) + 0.04, m.z));
  if (due()) yield;
  B.tag('mastcleats');
  if (due()) yield;
  for (const m of G.masts) { const y = K.houseTop(G, m.z) + 0.55, r = (yy) => K.mastR(m, yy);
    B.box(0.05, 0.035, 0.14, C.dark, r(y + 0.1) + 0.015, y + 0.1, m.z); B.box(0.05, 0.035, 0.14, C.dark, -r(y - 0.05) - 0.015, y - 0.05, m.z);
    B.geo(new THREE.TorusGeometry(0.08, 0.024, 4, 8), C.rope, B.at(r(y) + 0.05, y + 0.005, m.z, 0, Math.PI / 2, 0));
    B.box(0.07, 0.09, 0.06, C.dark, 0, m.sheet.y, m.sheet.z); B.geo(new THREE.CylinderGeometry(0.035, 0.035, 0.075, 8), C.brass, B.at(0, m.sheet.y, m.sheet.z, 0, 0, Math.PI / 2)); }
  if (due()) yield;
  B.tag('lifering'); for (let k = 0; k < 4; k++) B.geo(new THREE.TorusGeometry(0.17, 0.05, 6, 5, Math.PI / 2), k % 2 ? '#ffffff' : C.stripe, B.at(0.72, dy(-0.45) + 0.62, -0.502, 0, 0, k * Math.PI / 2));   // (beside her saloon's door, against the house)
  if (due()) yield;
  B.tag('door'); B.geo(new THREE.CylinderGeometry(0.03, 0.05, 0.07, 6), C.brass, B.at(-0.33, dy(-0.45) + 0.5, -0.49));
  D.tag('catnav');   // a bulkhead compass in the house's after face, where the helmsman sees it over the cockpit
  if (due()) yield;
  { const h = G.houses[0], y = dy(h.z0) + 0.45, x = 0.27, z = h.z0;   // (under where ownership.js hangs her bell)
    D.geo(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 12), C.dark, D.at(x, y, z - 0.012, Math.PI / 2, 0, 0));
    D.geo(new THREE.TorusGeometry(0.066, 0.011, 4, 12), C.brass, D.at(x, y, z - 0.03));
    D.geo(new THREE.CylinderGeometry(0.056, 0.056, 0.008, 12), '#e9e1c8', D.at(x, y, z - 0.026, Math.PI / 2, 0, 0));
    D.box(0.006, 0.07, 0.004, '#b8322a', x, y, z - 0.031); D.box(0.07, 0.004, 0.004, C.dark, x, y, z - 0.031); }
  // Mooring cleats on the hulls' decks, a stern rail round each hull's quarter, the stern lantern's pole.
  if (due()) yield;
  B.tag('cleats'); D.tag('cleats');
  if (due()) yield;
  for (const z of [-2.4, 2.4, 6.6]) for (const sx of [1, -1]) {
    const x = sx * (T.off + catHalf(G, z, hd(z)) - 0.12), y = hd(z);
    D.box(0.074, 0.014, 0.18, C.metal, x, y + 0.007, z);
    for (const end of [-1, 1]) D.box(0.038, 0.045, 0.034, C.dark, x, y + 0.035, z + end * 0.046);
    B.box(0.04, 0.028, 0.22, C.dark, x, y + 0.067, z);
  }
  if (due()) yield;
  for (const sx of [1, -1]) for (const [x, y, z] of [T.moor.bow, T.moor.stern]) { B.box(0.05, 0.05, 0.05, C.dark, sx * x, y - 0.035, z); B.box(0.22, 0.03, 0.04, C.dark, sx * x, y, z); }   // the dock lines' cleats
  if (due()) yield;
  B.tag('rails');   // (no baluster wall: a light rail on posts round each quarter, high enough for the rudders' tillers to swing under it; open between them, the way down to the boarding platform)
  if (due()) yield;
  { const z = -3.08, y = K.sheerAt(z) + K.TAFF[G.tier], xs = [];
    for (const sx of [1, -1]) { const w = catHalf(G, z, hd(z)) - 0.1; // Stop at the inner port post so the ladder opens onto the hull deck.
      if (sx < 0) xs.push(sx * (T.off + w));
      xs.push(sx * (T.off - w), sx * STERN_GAP); }
    const xe = T.off + catHalf(G, z, hd(z)) - 0.1;
    B.rod(V(-xe - 0.02, y, z), V(-STERN_GAP, y, z), 0.019, 0.019, C.metal, 7, true); B.rod(V(STERN_GAP, y, z), V(T.off - catHalf(G, z, hd(z)) + 0.12, y, z), 0.019, 0.019, C.metal, 7, true);
    for (const sx of [1, -1]) B.geo(new THREE.SphereGeometry(0.03, 8, 6), C.metal, B.at(sx * STERN_GAP, y, z));   // a brass cap each side of the opening
    for (const x of xs) { const y0 = Math.abs(x) > 1.8 ? hd(z) - 0.01 : plat(z) - 0.01; B.rod(V(x, y0, z), V(x, y - 0.01, z), 0.018, 0.018, C.metal, 5); D.tag('rails'); D.rod(V(x, y0, z), V(x, y0 + 0.03, z), 0.036, 0.03, C.metal, 8, true); }
    for (const [a, b] of [[-T.off + 0.35, -STERN_GAP], [STERN_GAP, T.off - 0.35]]) { const ym = lerp(plat(z), y, 0.62); B.rod(V(a, ym, z), V(b, ym, z), 0.009, 0.009, C.metal, 4); } }   // a wire under the rail
  if (due()) yield;
  { const [lx, ly, lz] = K.lanternAt(G);
    B.tag('lanternpole'); B.rod(V(lx, dy(lz) - 0.02, lz), V(lx, dy(lz) + 0.05, lz), 0.055, 0.035, C.brass, 10, true); B.rod(V(lx, dy(lz), lz), V(lx, ly - 0.14, lz), 0.021, 0.018, C.metal, 8);
    for (let k = 0; k < 4; k++) { const an = Math.PI / 4 + k * Math.PI / 2, c = 0.108 * Math.cos(an), s = 0.108 * Math.sin(an); D.tag('lanternpole'); D.rod(V(lx + c, ly - 0.15, lz + s), V(lx + c, ly + 0.16, lz + s), 0.007, 0.007, C.brass, 4); }
    D.geo(new THREE.TorusGeometry(0.035, 0.007, 4, 10), C.brass, D.at(lx, ly + 0.28, lz));
    B.geo(new THREE.CylinderGeometry(0.035, 0.145, 0.1, 10), C.brass, B.at(lx, ly + 0.2, lz)); B.geo(new THREE.CylinderGeometry(0.125, 0.1, 0.05, 10), C.brass, B.at(lx, ly - 0.17, lz)); }
  // Ground tackle on the catwalk: the windlass, its chain forward to the roller on the crossbeam.
  if (due()) yield;
  { const R = K.ROLLER, wz = T.beam.z - T.windlassInset;
    const y1 = dy(wz) + 0.07; const W = K.movingPart(B, 'wind', [R.x, y1 + 0.16, wz]);   // the drum turns while the chain runs (ship.js adds it on its own pivot, ocean.js turns it)
    W.geo(new THREE.CylinderGeometry(0.09, 0.09, 0.27, 10), C.metal, W.at(0, 0, 0, 0, 0, Math.PI / 2)); B.tag('windlass');
    for (const u of [-0.066, -0.022, 0.022, 0.066]) W.geo(new THREE.TorusGeometry(0.1, 0.017, 4, 9), '#77828c', W.at(u, 0, 0, 0, Math.PI / 2, 0));   // turns of chain on it
    W.rod(V(0.235, 0, 0), V(0.235, 0.03, -0.24), 0.014, 0.012, C.metal, 6, true); W.rod(V(0.235, 0.03, -0.24), V(0.33, 0.03, -0.24), 0.019, 0.019, C.trim, 7, true);   // the crank
    for (const sx of [1, -1]) B.box(0.05, 0.24, 0.18, C.trim, R.x + sx * 0.17, y1 + 0.12, wz);
    B.tag('roller'); B.box(0.1, 0.08, 0.36, C.metal, R.x, R.y - 0.06, R.z - 0.12);
    B.tag('chain');
    const a = V(R.x, y1 + 0.2, wz + 0.06), b = V(R.x, R.y - 0.03, R.z - 0.22), n = Math.ceil(a.distanceTo(b) / 0.06);
    for (const side of [-1, 1]) {
      W.geo(new THREE.CylinderGeometry(0.112, 0.112, 0.022, 12), C.brass, W.at(side * 0.13, 0, 0, 0, 0, Math.PI / 2));
      W.geo(new THREE.CylinderGeometry(0.045, 0.045, 0.045, 8), C.metal, W.at(side * 0.217, 0, 0, 0, 0, Math.PI / 2));
    }
    D.tag('chain'); chainLinks(D, K, a, b, 0.021, n);
    B.rod(a, b, 0.008, 0.008, '#77828c', 3); }   // (what is left of it from far off)

}
// The boarding platform (the 'platform' part) between her hulls, a step above the water: teak boards on a varnished frame hung from
// the after beam, a step down to it either side of her name, a swim ladder folding down from its after edge between two grab
// hoops. lv 2: a grating and a hand rail; 3: a longer ladder and the dive lamp. S: FLEET.cat.swim, so another boat can give her own.
export function catPlatform(B, D, K, S, lv, glass) {
  const { V, C } = K, w = 2 * S.x, zc = (S.z0 + S.z1) / 2, dz = S.z1 - S.z0, lx = S.ladder, y = S.y, n = 7, p = (dz - 0.08) / n;
  B.tag('platform'); D.tag('platform');
  for (const x of [-1, 1]) B.box(0.05, 0.075, dz, C.trim, x * (S.x - 0.025), y - 0.0375, zc);                                   // the frame: its ends, its fore and after edges
  for (const z of [S.z0 + 0.025, S.z1 - 0.025]) B.box(w - 0.1, 0.075, 0.05, C.trim, 0, y - 0.0375, z);
  for (let i = 0; i < n; i++) B.box(w - 0.1, 0.03, p - 0.02, lv > 1 && i % 2 ? C.margin : C.deck, 0, y - 0.017, S.z0 + 0.04 + p * (i + 0.5));   // the boards
  for (const x of [-1.25, 0, 1.25]) { B.box(0.06, 0.05, dz - 0.06, C.trim, x, y - 0.06, zc);                                    // bearers, and a strut from each outer one up to the after beam
    if (x) B.rod(V(x, y - 0.07, S.z0 + 0.3), V(x, 0.36, -3.2), 0.02, 0.02, C.metal, 5); }
  for (const s of [1, -1]) { const T = S.step, x = s * T.x; B.box(T.w, 0.035, 0.19, C.deck, x, T.y, T.z); B.box(T.w + 0.02, 0.02, 0.02, C.margin, x, T.y + 0.01, T.z - 0.1);   // the steps down
    for (const q of [-1, 1]) B.box(0.025, T.y - y + 0.02, 0.1, C.metal, x + q * (T.w / 2 - 0.05), (T.y + y) / 2 - 0.02, T.z); }
  B.tag('ladder'); D.tag('ladder');
  const ze = S.z0 - 0.03, foot = lv > 2 ? -1.5 : -0.95, nr = lv > 2 ? 6 : 4;
  K.hang(B, 'ladder', [0, y + 0.02, ze, 0], () => {   // (folded up on its edge under way: stow.js)
    for (const s of [1, -1]) B.rod(V(lx + s * 0.17, y + 0.02, ze), V(lx + s * 0.17, foot, ze - 0.04), 0.018, 0.018, C.metal, 6, true);
    for (let k = 0; k < nr; k++) B.box(0.34, 0.03, 0.07, C.trim, lx, -0.02 - k * 0.24, ze - 0.02 - 0.006 * k); });
  for (const s of [1, -1]) { const x = lx + s * 0.17;
    B.rod(V(x, y - 0.02, S.z0 + 0.05), V(x, y + 0.5, S.z0 + 0.08), 0.018, 0.018, C.metal, 6); B.rod(V(x, y + 0.5, S.z0 + 0.08), V(x, y + 0.5, S.z0 + 0.3), 0.018, 0.018, C.metal, 6, true); B.rod(V(x, y + 0.5, S.z0 + 0.3), V(x, y - 0.02, S.z0 + 0.36), 0.018, 0.018, C.metal, 6); }   // the hoops
  B.tag('platform'); D.tag('platform');
  if (lv > 1) { const x = -S.x + 0.06;   // a hand rail down the starboard end
    for (const z of [S.z0 + 0.08, S.z1 - 0.06]) B.rod(V(x, y - 0.02, z), V(x, y + 0.62, z), 0.018, 0.018, C.metal, 6);
    B.rod(V(x, y + 0.62, S.z0 + 0.06), V(x, y + 0.62, S.z1 - 0.04), 0.02, 0.02, C.metal, 6, true); D.rod(V(x, y + 0.34, S.z0 + 0.08), V(x, y + 0.34, S.z1 - 0.06), 0.008, 0.008, C.metal, 4); }
  if (lv > 2) { const gx = lx - 0.55, gz = S.z0 + 0.2;   // the dive lamp under the boards: lit with the lanterns, it shows the way back up at night
    B.geo(new THREE.CylinderGeometry(0.05, 0.065, 0.05, 8), C.dark, B.at(gx, y - 0.1, gz)); glass.push([gx, y - 0.2, gz, 3]); }
}
// Her rudders: one hung on each hull's transom, a stock up past her deck with a tiller forward over the deck, and the tiller
// bar across the boat joining the two tillers' ends; the helm's own tiller (ship.js) is pinned to the bar's middle, so as it
// swings the bar slides across and turns both rudders. All of it goes into the skinned mesh of her moving deck gear (ship.js
// movingPart, on the hull batch H; one draw call for the lot): a bone for each rudder and one for the bar. Returns [steer]: ship.js drawExtraRig sets steer.rotation.y to the helm's tiller angle
// (no allocation: the setter only moves the bones). lv: the rudder part's level, as the monohulls' (ship.js buildRudderTier): 1 a
// broader blade with an iron end plate; 2 bronze straps across the blade and a brass cap on the stock; 3 a broader blade again
// with a balance ahead of the stock and a wide bronze end plate.
export function buildCatRudders(H, G, K, lv) {
  const { V, C } = K, T = FLEET.cat, R = T.rudder, rw = lv > 2 ? 1.45 : lv ? 1.3 : 1, top = R.top, La = R.bar - R.z;
  const BRONZE = '#a8763a', yf = -0.1 - R.deep, zc = -R.wide * rw / 2 + 0.06;   // (the blade's foot and the middle of its chord)
  for (const sx of [1, -1]) {
    const B = K.movingPart(H, sx > 0 ? 'rudderL' : 'rudderR', [sx * T.off, R.y, R.z]); B.tag('catrudder');
    B.rod(V(0, -0.4, 0), V(0, top, 0), 0.046, 0.042, C.trim, 8, true);                                              // the stock, up past the deck
    K.rudderBlade(B, lv ? C.bottom : C.trim, zc, -0.1 - R.deep / 2, R.deep, R.wide * rw, 0.085);   // a shaped blade: full at the stock, fine aft, its foot rounded (hulls.js)
    B.box(0.06, 0.05, R.wide * rw, C.trim, 0, -0.1, -R.wide * rw / 2 + 0.06);                                  // the blade's head
    if (lv) B.box(lv > 2 ? 0.13 : 0.09, 0.022, R.wide * rw * 0.62, lv > 2 ? BRONZE : C.metal, 0, yf, zc + R.wide * rw * 0.17);   // the end plate (the best runs forward under the balance)
    if (lv > 1) { for (const u of [0.2, 0.5]) B.box(0.092, 0.035, R.wide * rw * 0.5, BRONZE, 0, -0.1 - R.deep * u, zc + R.wide * rw * 0.26);   // bronze straps across the blade
      B.box(0.1, 0.035, 0.12, C.brass, 0, top + 0.02, 0); }                                                                         // a cap on the stock's head
    if (lv > 2) B.box(0.045, R.deep * 0.55, 0.13, C.bottom, 0, yf + R.deep * 0.275 + 0.015, 0.11);                   // the balance, ahead of the stock
    for (const y of [-0.02, -0.3, 0.3]) B.box(0.085, 0.035, 0.16, C.metal, 0, y, 0.03);                        // pintle straps
    B.geo(new THREE.SphereGeometry(0.052, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), C.brass, B.at(0, top, 0, 0, 0, 0, 1, 0.7, 1));   // a turned cap on the stock's head
    B.rod(V(0, 0.04, 0.04), V(0, 0.04, La - 0.04), 0.024, 0.02, C.metal, 5, true);                            // its arm, in through the transom to the bar
  }
  // the tiller bar, at the tillers' ends: a varnished spar with an iron jaw at each end and the pin down to the helm's tiller
  const B = K.movingPart(H, 'rudderBar', [0, 0, 0]); B.tag('cattillerbar');
  const yb = R.y + 0.04, zb = R.bar;   // (under the platform's slats, its ends inside the hulls)
  B.rod(V(-T.off - 0.06, yb, zb), V(T.off + 0.06, yb, zb), 0.022, 0.022, C.metal, 8, true);
  for (const sx of [1, -1]) B.box(0.09, 0.1, 0.1, C.metal, sx * T.off, yb - 0.02, zb);
  if (!G.wheel) B.rod(V(0, yb, zb), V(0, R.pin, zb), 0.02, 0.02, C.metal, 5, true); B.box(0.12, 0.05, 0.08, C.metal, 0, yb - 0.01, zb);
  // The helm's tiller turns about its head (ship.js: z = -2.9); at the bar it has swung Lc sin(a) across; the bar slides that
  // far, and each rudder's tiller, La long, follows it.
  const Lc = zb - R.helm; let a0 = 0;
  const steer = { rotation: { get y() { return a0; }, set y(a) {
    a0 = a; const dx = Lc * Math.sin(a), f = Math.asin(clamp(dx / La, -1, 1));
    const b = steer.bones; b[0].rotation.y = f; b[1].rotation.y = f; b[2].position.set(dx, 0, La * (Math.cos(f) - 1));
  } }, bones: null, bind(X) { steer.bones = [X.rudderL, X.rudderR, X.rudderBar]; } };   // (bind: ship.js, once the moving gear's mesh is made. tests/fleet/cat-build.mjs turns it)
  return [steer];
}

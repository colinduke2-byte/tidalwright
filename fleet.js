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
import * as THREE from 'three';

const { clamp, lerp } = THREE.MathUtils;

// ───────────────────────────── Numbers (one table, for tuning) ─────────────────────────────
export const FLEET = {
  lug: { side: 0.11,          // m: the lug sail and its yard hang this far off the mast's port face
    stopMax: 1.2 },           // rad: a lug's boom never swings further than this (its cloth has no fit round the shrouds)
  flap: { z: 2.0, len: 1.4, wide: 0.55, y: 0.15, rate: 0.9,   // the lugger's dive platforms: middle (z), length, width, height above the water (m), fold speed (rad/s)
    downSpeed: 0.6,           // m/s: they come down below this speed with the sails down, and go up above it
    reach: 7 },               // m: how far off a swimmer can climb aboard over a lowered platform (shipyard.js boat.boardReach)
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
  // the traveller: an iron ring round the mast, square to it (the yard lies at the peak angle to the mast), hooked to the sling band
  B.geo(new THREE.TorusGeometry(rM + 0.03, 0.013, 5, 14), C.dark, B.at(-xo, f * L, 0, m.gam - Math.PI / 2, 0, 0));
  B.box(Math.max(0.02, xo - rM - 0.08), 0.03, 0.03, C.dark, -(0.06 + (xo - rM - 0.03)) / 2 - 0.0, f * L, 0);
}
// The standing part of pole mast i (B: the rig batch, D: the detail batch, both in the boat frame): one stout spar from below
// the deck to its truck, a white masthead, the halyard's sheave blocks, three shrouds a side to deadeyes on the cap rail with a
// sheer pole and ratlines, chainplates. The names (mast, shrouds) are the gaff masts', so everything that looks for them finds them.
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
  B.tag('shrouds' + i);
  const w = 0.013;
  for (let sd = 0; sd < 2; sd++) {
    const ups = [];
    for (let k = 0; k < 3; k++) {
      const foot = P.feetM[sd][k], top = P.tops[sd][k], d = top.clone().sub(foot).normalize(), lo = foot.clone().addScaledVector(d, 0.07), up = foot.clone().addScaledVector(d, 0.36);
      B.rod(up, top, w, w, C.wire, 4);
      B.rod(foot.clone().addScaledVector(d, -0.01), up, 0.02, 0.02, C.dark, 5, true);                       // the lanyards between the deadeyes
      for (const q of [lo, up]) B.geo(new THREE.CylinderGeometry(0.052, 0.052, 0.034, 8), C.dark, B.at(q.x, q.y, q.z, 0, 0, Math.PI / 2));
      ups.push(up.clone().addScaledVector(d, 0.1));
    }
    B.rod(ups[0].clone().lerp(ups[1], -0.12), ups[2].clone().lerp(ups[1], -0.12), 0.014, 0.014, C.trim, 4, true);   // sheer pole
  }
  D.xform(P.F); D.tag('shrouds' + i);
  for (let sd = 0; sd < 2; sd++) {
    const at = (k, y) => { const a = P.feetM[sd][k], b = P.tops[sd][k]; return a.clone().lerp(b, (y - a.y) / (b.y - a.y)); };
    const y0 = Math.max(...P.feetM[sd].map((f) => f.y)) + 0.85;
    for (let y = y0; y < m.hounds - 0.9; y += 0.4) { D.rod(at(0, y), at(1, y), 0.006, 0.006, C.wire, 3); D.rod(at(1, y), at(2, y), 0.006, 0.006, C.wire, 3); }
  }
  D.xform(null); B.xform(null);
  B.tag('shrouds' + i);
  for (let sd = 0; sd < 2; sd++) for (const f of P.feet[sd]) {
    const sx = sd ? -1 : 1, y1 = f.y - 0.42 * dk;
    B.rod(V(f.x, f.y - 0.015, f.z), V(sx * (K.beamAt(f.z) + 0.034 * dk), f.y - 0.05 * dk, f.z), 0.014, 0.014, C.metal, 4);
    B.rod(V(sx * (K.beamAt(f.z) + 0.034 * dk), f.y - 0.05 * dk, f.z), V(sx * (K.halfBreadth(f.z, y1) + 0.006), y1, f.z), 0.014, 0.014, C.metal, 4);
  }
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
  { const z = h.z0 + 0.86, y = K.roofTop(G, z);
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
    const hz = h.z1 - 0.34, hy = K.roofTop(G, hz);
    for (let k = 0; k < 3; k++) B.geo(new THREE.TorusGeometry(0.19 - 0.015 * k, 0.022, 4, 12), HOSE, B.at(-0.12, hy + 0.024 + 0.04 * k, hz, Math.PI / 2, 0, 0));
    D.geo(new THREE.CylinderGeometry(0.024, 0.024, 0.07, 6), C.brass, D.at(-0.12 + 0.2, hy + 0.11, hz, Math.PI / 2, 0, 0));
    tag('helmet');
    const ex = 0.33, ez = h.z1 - 0.3, ey = K.roofTop(G, ez) - 0.012;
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
  { const z = G.masts[0].z + 0.12;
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
    B.box(0.1, 0.02, 0.16, IRON, (K.beamAt(z) + xi) / 2 + 0.1, y + 0.075, z);
    D.rod(V(xa, y - 0.05, z), V(xa, y - 0.2, z), 0.011, 0.011, C.rope, 3);                                   // the cat stopper
    B.geo(new THREE.TorusGeometry(0.05, 0.012, 4, 8), IRON, B.at(xa, y - 0.24, z, 0, Math.PI / 2, 0));
    B.rod(V(xa, y - 0.28, z), V(xa, y - 0.95, z), 0.022, 0.026, IRON, 5, true);                              // shank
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

// Tidewright: the helmsman's seat on every boat (Phase 8 fix "helmseat"). The sailor at the helm (ship.js's captain group,
// character.js poseSeated) used to sit in mid-air beside the tiller. This file gives him something real to sit on and to put
// his feet on, on every boat, and keeps him rigid on it as she heels. Nothing here sails the boat.
//
// How it fits in (smallest hooks; nothing else is edited):
//   ship.js   buildBoatModel (the sloop as built) and refitBoatModel (every tier) call buildHelmSeat(B, G, K) on the hull's own
//             batch, so the seat costs no draw call, and fitHelm(model, G) to set the three numbers below on the model.
//   ocean.js  reads model.capMin (how far up to windward he always sits, as a part of capMax) and model.capLean (how much of the
//             heel the captain group leans against: 0, he sits on the boat now and leans with his back instead).
//   player.js reads model.helmGrip (how far along the tiller his hand goes) and helmLean(boat) (the lean of his back).
//   crew.js   poseRemoteHelm(rig, boat) for a friend at the helm: the same seat, the same lean.
//
// The seated pose's numbers (character.js SEAT, measured on the skinned mesh in the captain group's frame, +z to the bow):
// the underside of the seat of the shorts is 0.30 m above the group between 0.15 m aft and 0.06 m forward of it, the soles of
// the shoes 0.065 m under it from 0.36 to 0.58 m forward of it, the hips at most 0.23 m to either side.
// Boat space: +z bow, +x port, y up. The captain group sits at z -2.15 on every boat (player.js and crew.js know that place).
//
// The ships (the brigantine and the barque: RIG[].wheel) are steered from a wheel, standing (Phase 14, B2-07). The captain group
// stays where it is; the helmsman stands in it on a grating with his feet at the seated helmsman's soles, the wheel 0.4 m ahead
// of him on its standard, and both hands on its rim (character.js mode 'wheel', crew-stations.js kind 'wheel'). The wheel turns
// with the rudder (ship.js shapeExtraRig: WHEEL.ratio times the tiller's angle); the rudder head carries a quadrant instead of a
// tiller. He does not slide to windward (capMax 0) and does not duck (the booms are well over his head). Nothing here sails her.
import * as THREE from 'three';

// ───────────────────────────── Numbers (one table) ─────────────────────────────
export const HELM = {
  capZ: -2.15,            // the captain group's place (ship.js; do not move)
  seatUp: 0.303,          // m: the seat's top above the captain group (the seat of the shorts rests on it)
  seatAft: 0.15,          // m: the seat runs from this far aft of the group ...
  seatFwd: 0.06,          // ... to this far forward of it (his thighs go on over its front edge; the tiller hand is ahead of it)
  board: 0.03,            // m: the seat board's thickness (its underside stays clear of the tiller, and of a dressed tiller's grip, swinging under it)
  footDown: 0.072,        // m: the soles of his shoes under the group: the top of the foot grating
  footZ: [0.32, 0.67],    // m: the foot grating, fore and aft of the group (the soles are at 0.36 to 0.58)
  footX: 0.62,            // m: the grating's half width (his feet go 0.21 either side of him, and he sits up to 0.38 to windward)
  coamX: 0.72, coamW: 0.07, coamTop: 0.84,   // the cockpit coamings every decked boat has (ship.js buildFittings / buildBigFittings, fleet.js)
  // The open boats (ship.js SMALL; their captain group stands FOOT_DOWN 0.07 over the sole). cap: how far up to windward he
  // slides (0.12 and 0.16 before), so he sits on his thwart beside the tiller's end, not on it; lift: the captain group goes up
  // this much (the animator's seated soles reach 7 mm under poseSeated's). The dinghy's floorboards stop 0.33 m out from her
  // middle, where her bilge rises: sitting beside the tiller puts his outer foot out there, so she gets a helm cushion on the
  // thwart and raised floorboards under his feet, both `lift` thick.
  small: {
    dinghy: { cap: 0.235, lift: 0.085, sole: -0.04, thwart: 0.33, cushionX: 0.48, boardX: 0.4, boardUnder: -0.01 },
    skiff: { cap: 0.27, lift: 0.008 },
  },
  smallFoot: 0.07,        // ship.js FOOT_DOWN
  capMin: 0.85,           // he always sits at least this part of capMax up to windward: beside the tiller, never astride it
  grip: 1.17,             // m along the tiller where the steering hand goes (ahead of the seat's front edge); 0.95 before
  gripCat: 0.95,          // the catamaran's tiller starts 0.3 m further forward, so her hand point is already ahead of the seat
  tillerLean: 0.48,      // rad: how far he leans over to the tiller from the seat (character.js seat(); 0.26 before) so the straight arm reaches it
  // a tiller that stands out on her quarter (the fjord boat's side rudder), its grip at his chest inside the gunwale: he sits this far toward it on the thwart, and hardly leans
  sideAt: 0.1, sideLean: 0.1,
  smallLean: 0.3,         // rad: the same on the dinghy and the skiff, whose tiller is as high as his hip: he needs less
  lean: 1.4,              // his back leans against the heel by this times the roll (the animator halves it and stops at 0.2 rad)
  back: { h: 0.3, t: 0.04, z: 0.04 },   // the catamaran's seat back: height above the seat, thickness, gap behind the seat
};

// The standing helm (the ships). All in boat space from the captain group (z, y), except r, which is the ship's (RIG[].wheel.r).
export const WHEEL = {
  ahead: 0.4,             // m: the rim's plane ahead of the helmsman's feet (his reach: the hands stay inside 0.59 m of the shoulders)
  hub: 1.0,               // m: the hub over the soles of his shoes
  standard: 0.13,         // m: the standard (with the barrel of the wheel ropes at its foot) stands this far ahead of the rim
  grip: 0.95,             // rad from the top of the rim where each hand holds it, either side
  slide: 0.4,             // rad: the hands go round with the wheel this far, then slip along the rim (hand over hand)
  ratio: 3,               // the wheel turns this many times the rudder's angle (0.45 rad hard over: 1.35 rad, about a third of a turn)
  grate: [0.3, 0.32],     // m: the grating he stands on, aft and forward of his feet
  rimW: 0.035, spokes: 8, handle: 0.16,   // the rim's half thickness, the spokes, how far a spoke's handle stands past the rim
};
/** How far the seated helmsman leans over to his tiller (rad). */
export const tillerLean = (model) => (Math.abs(model?.tiller?.position.x || 0) > 0.3 ? HELM.sideLean - 0.75 * model.tiller.rotation.y : model?.helmRun === TILLER_RUN.small ? HELM.smallLean : HELM.tillerLean);   // (the side rudder: he goes out with its tiller and back from it as it comes to him)
export const isWheelHelm = (G) => !!(G && G.wheel && !G.small);
export const WHEEL_ROOT_Y = -HELM.footDown + 0.008;   // the standing helmsman's root in the captain group (his soles reach 7 mm under it)

const STYLE = {   // per boat: wood colour key (ship.js C), board ends, carved or plain
  plain: { top: 'trim', end: 'trim', grate: 'trim', solidEnds: false },
  work: { top: 'deck', end: 'trim', grate: 'margin', solidEnds: true },    // the working boats: a broad seat on solid ends
  cat: { top: 'trim', end: 'trim', grate: 'margin', solidEnds: true, back: true },
};
const styleOf = (G) => (G.cat ? STYLE.cat : G.smack || G.junk || G.ketch || G.lugger || G.gaff ? STYLE.work : STYLE.plain);   // (the brigantine is gaff: a working seat)
const col = (K, k) => (K.C && K.C[k]) || K.C.trim;

/** The seat's box in boat space for a captain group at height capY: { x0, x1, z0, z1, top, under }. */
export function seatBox(capY = 0.78) {
  const top = capY + HELM.seatUp;
  return { x0: -(HELM.coamX + HELM.coamW / 2), x1: HELM.coamX + HELM.coamW / 2, z0: HELM.capZ - HELM.seatAft, z1: HELM.capZ + HELM.seatFwd, top, under: top - HELM.board };
}

/**
 * Build the helm seat and the foot grating into the hull's batch B (ship.js makeBatch) for the rig G (ship.js RIG[tier]).
 * K: ship.js KIT (C, V, ...). The small open boats (dinghy, skiff) sit on their own thwart and sole: nothing is added.
 * A seat board from coaming to coaming, standing on chocks on the coaming tops, high enough that the tiller swings under it;
 * a grating on the cockpit sole under his feet; on the working boats solid seat ends outboard of the tiller's swing; on the
 * catamaran a seat back as well. About 150 triangles.
 */
export function buildHelmSeat(B, G, K) {
  if (!G) return B;
  if (isWheelHelm(G)) return buildWheelStand(B, G, K);
  if (G.small) {   // the dinghy: a cushion on the helm's thwart, floorboards raised under his feet (the skiff needs nothing)
    const S = HELM.small[G.small];
    if (!S || !S.cushionX) return B;
    const capY = S.sole + HELM.smallFoot + S.lift, top = capY + HELM.seatUp, z0 = HELM.capZ - HELM.seatAft, z1 = HELM.capZ + HELM.seatFwd;
    B.tag('helmseat');
    B.box(2 * S.cushionX, top - S.thwart, z1 - z0, col(K, 'stripe'), 0, (top + S.thwart) / 2, (z0 + z1) / 2);
    B.tag('helmgrating');
    const ft = capY - HELM.footDown, gz0 = HELM.capZ + HELM.footZ[0], gz1 = HELM.capZ + HELM.footZ[1], n = 4;
    for (let i = 0; i < n; i++) B.box(2 * S.boardX, ft - S.boardUnder, (gz1 - gz0) / n - 0.02, col(K, 'trim'), 0, (ft + S.boardUnder) / 2, gz0 + (i + 0.5) * (gz1 - gz0) / n);
    for (const x of [-0.2, 0, 0.2]) B.box(0.05, S.boardUnder - S.sole, gz1 - gz0, col(K, 'dark'), x, (S.boardUnder + S.sole) / 2, (gz0 + gz1) / 2);   // its bearers on the floor
    return B;
  }
  const S = styleOf(G), L = G.lift || 0, b = seatBox(0.78 + L), cz = (b.z0 + b.z1) / 2, dz = b.z1 - b.z0, w = b.x1 - b.x0;
  B.tag('helmseat');
  B.box(w, HELM.board, dz, col(K, S.top), 0, b.top - HELM.board / 2, cz);                     // the seat board
  for (const sx of [1, -1]) B.box(0.16, 0.025, 0.03, col(K, 'dark'), sx * 0.6, b.top - HELM.board - 0.0125, b.z1 - 0.03);   // knees under its front edge, outboard of the tiller's swing
  for (const sx of [1, -1]) {
    const x = sx * HELM.coamX, h = b.under - HELM.coamTop - L;   // (L: the brigantine's deck, and her coamings, stand G.lift higher)
    if (S.solidEnds) B.box(HELM.coamW + 0.02, h, dz, col(K, S.end), x, HELM.coamTop + L + h / 2, cz);        // a solid end on each coaming
    else for (const z of [b.z0 + 0.04, b.z1 - 0.04]) B.box(HELM.coamW, h, 0.05, col(K, S.end), x, HELM.coamTop + L + h / 2, z);   // two chocks
  }
  if (S.back) {   // the catamaran: a seat back on two posts from the seat's after edge
    const H = HELM.back, z = b.z0 - H.z - H.t / 2;
    for (const sx of [1, -1]) B.box(0.05, H.h + HELM.board, 0.05, col(K, 'trim'), sx * (HELM.coamX - 0.02), b.top + (H.h - HELM.board) / 2, z);
    B.box(w - 0.06, 0.13, H.t, col(K, S.top), 0, b.top + H.h - 0.08, z);
    B.box(w - 0.06, 0.06, H.t, col(K, S.top), 0, b.top + H.h - 0.22, z);
  }
  // The foot grating on the cockpit sole: its top where the soles of his shoes are, its foot below the sole (hidden in the hull).
  B.tag('helmgrating');
  const top = 0.78 + L - HELM.footDown, bot = 0.57 + L, gz0 = HELM.capZ + HELM.footZ[0], gz1 = HELM.capZ + HELM.footZ[1], gx = HELM.footX;
  B.box(2 * gx, top - bot - 0.015, gz1 - gz0, col(K, S.grate), 0, (top - 0.015 + bot) / 2, (gz0 + gz1) / 2);   // the frame (under the slats)
  const n = 5;
  for (let i = 0; i < n; i++) B.box(2 * gx, 0.015, (gz1 - gz0) / n - 0.018, col(K, 'trim'), 0, top - 0.0075, gz0 + (i + 0.5) * (gz1 - gz0) / n);   // the slats
  return B;
}

// The catamaran's: a varnished pedestal with a brass foot and a compass binnacle on its head, a teak grating to stand on, and the
// locker behind the helmsman (fleet.js) made a bench with a low back, clear of the tiller bar over it.
function buildCatStand(B, G, K) {
  const { V } = K, W = WHEEL, sole = 0.78 - HELM.footDown, z = HELM.capZ, zr = z + W.ahead, zs = zr + W.standard + 0.03, hub = sole + W.hub, floor = 0.66;
  const wood = col(K, 'trim'), dark = col(K, 'dark'), brass = (K.C && K.C.brass) || '#c8a24a';
  const cyl = (r1, r0, y0, y1, c, n = 14, px = 0, pz = zs) => B.geo(new THREE.CylinderGeometry(r1, r0, y1 - y0, n), c, B.at(px, (y0 + y1) / 2, pz));
  B.tag('helmgrating');
  const gz0 = z - 0.25, gz1 = zr - 0.06, n = 6, gx = 0.5;
  B.box(2 * gx, sole - floor - 0.015, gz1 - gz0, col(K, 'margin'), 0, (sole - 0.015 + floor) / 2, (gz0 + gz1) / 2);
  for (let i = 0; i < n; i++) B.box(2 * gx, 0.015, (gz1 - gz0) / n - 0.018, wood, 0, sole - 0.0075, gz0 + (i + 0.5) * (gz1 - gz0) / n);
  B.tag('helmwheel');
  cyl(0.17, 0.19, floor, floor + 0.035, brass, 18);                    // the foot plate
  cyl(0.085, 0.13, floor + 0.035, hub - 0.16, wood, 14);               // the pedestal, tapering
  cyl(0.1, 0.1, floor + 0.3, floor + 0.32, brass); cyl(0.115, 0.095, hub - 0.17, hub - 0.145, brass);
  B.box(0.19, 0.24, 0.17, wood, 0, hub - 0.03, zs);                    // the head, the wheel's shaft through it
  B.box(0.05, 0.05, zs - zr, brass, 0, hub, (zr + zs) / 2);
  cyl(0.115, 0.1, hub + 0.09, hub + 0.12, brass, 16); cyl(0.09, 0.09, hub + 0.12, hub + 0.15, '#e9e1c8', 16);   // the compass in its bowl
  B.box(0.012, 0.02, 0.012, brass, 0, hub + 0.158, zs + 0.1);   // the lubber's line on the rim: her heading is read against it (the card is compassCard's)
  for (const s of [1, -1]) {   // a grab rail round the pedestal, to hold in a seaway and to walk past by
    B.rod(V(s * 0.2, floor, zs + 0.14), V(s * 0.2, hub + 0.17, zs + 0.14), 0.014, 0.014, K.C.metal, 6);
  }
  B.rod(V(-0.2, hub + 0.17, zs + 0.14), V(0.2, hub + 0.17, zs + 0.14), 0.014, 0.014, K.C.metal, 6);
  for (const s of [1, -1]) B.geo(new THREE.SphereGeometry(0.018, 8, 6), K.C.metal, B.at(s * 0.2, hub + 0.17, zs + 0.14));
  B.tag('helmseat');   // the bench's back
  for (const s of [1, -1]) B.box(0.05, 0.42, 0.04, wood, s * 0.6, 0.93, -2.735);
  B.box(1.34, 0.08, 0.03, wood, 0, 1.1, -2.715); B.box(1.34, 0.06, 0.03, wood, 0, 0.98, -2.715);
  return B;
}

// The ships' standing helm, into the hull's batch: the grating under his feet and the wheel's standard, with the barrel of the
// wheel ropes at its foot (the wheel itself turns: buildWheel). About 120 triangles.
function buildWheelStand(B, G, K) {
  if (G.cat) return buildCatStand(B, G, K);
  const L = G.lift || 0, sole = 0.78 + L - HELM.footDown, z = HELM.capZ, W = WHEEL, zr = z + W.ahead, zs = zr + W.standard, hub = sole + W.hub;
  B.tag('helmgrating');
  const gz0 = z - W.grate[0], gz1 = zr - 0.08, bot = 0.57 + L, gx = HELM.footX, n = 6;
  B.box(2 * gx, sole - bot - 0.015, gz1 - gz0, col(K, 'margin'), 0, (sole - 0.015 + bot) / 2, (gz0 + gz1) / 2);   // the frame (under the slats)
  for (let i = 0; i < n; i++) B.box(2 * gx, 0.015, (gz1 - gz0) / n - 0.018, col(K, 'trim'), 0, sole - 0.0075, gz0 + (i + 0.5) * (gz1 - gz0) / n);   // the slats
  B.tag('helmwheel');
  const floor = 0.672 + L;   // (the cockpit's sole, cockpits.js: 4 cm under the grating's top)
  B.box(0.16, hub - floor, 0.14, col(K, 'trim'), 0, (hub + floor) / 2 - 0.02, zs);                             // the standard, up to the hub
  B.box(0.62, sole + 0.34 - floor, 0.36, col(K, 'trim'), 0, (sole + 0.34 + floor) / 2, zs + 0.1);               // the barrel's box at its foot
  B.box(0.66, 0.04, 0.4, col(K, 'dark'), 0, sole + 0.35, zs + 0.1);                                            // its lid
  B.box(0.08, 0.08, W.standard + 0.06, col(K, 'dark'), 0, hub, zr + (W.standard + 0.06) / 2 - 0.02);         // the wheel's axle in its bearing
  B.box(0.2, 0.12, 0.12, col(K, 'dark'), 0, hub + 0.06, zs);                                                   // the bearing's cap
  return B;
}

/**
 * The ships' wheel (the part that turns), its hub at the origin and its rim in the x-y plane facing aft, into the batch B (ship.js
 * puts it in the rudder's mesh under a translation to model.helmWheel's hub, on a bone of its own that turns it about z: one
 * draw call for the rudder and the wheel). K: ship.js KIT. Returns B (about 260 triangles more).
 */
export function buildWheel(G, K, B = K.makeBatch()) {
  const { V } = K, W = WHEEL, r = G.wheel.r, wood = col(K, 'trim'), brass = (K.C && K.C.brass) || '#c8a24a';
  B.tag('helmwheel');
  if (G.cat) {   // the catamaran's: a slim laminated rim with a brass band let into it, six turned spokes, a rope turk's head on the king spoke
    const teak = col(K, 'margin');
    B.geo(new THREE.TorusGeometry(r, 0.021, 6, 32), teak, B.at(0, 0, 0)); B.geo(new THREE.RingGeometry(r - 0.009, r + 0.009, 32, 1).rotateY(Math.PI), brass, B.at(0, 0, -0.0215));
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, sx = Math.sin(a), sy = Math.cos(a), p = (q) => V(q * sx, q * sy, 0);
      B.rod(p(0.05), p(r * 0.42), 0.014, 0.022, teak, 5); B.rod(p(r * 0.42), p(r - 0.015), 0.022, 0.013, teak, 5);
      B.rod(p(r + 0.015), p(r + 0.05), 0.011, 0.011, brass, 5); B.rod(p(r + 0.05), p(r + 0.12), 0.013, 0.019, teak, 6, true); }
    B.rod(V(0, 0, -0.045), V(0, 0, 0.09), 0.06, 0.06, brass, 14, true); B.geo(new THREE.SphereGeometry(0.03, 10, 6), brass, B.at(0, 0, -0.05));
    B.rod(V(0, r + 0.052, 0), V(0, r + 0.085, 0), 0.024, 0.024, '#efe6cf', 8, true);
    return B;
  }
  for (let k = 0; k < 16; k++) {   // the rim: sixteen straight felloes (as a torus would, at a fraction of the triangles)
    const a0 = k * Math.PI / 8, a1 = (k + 1) * Math.PI / 8;
    B.rod(V(r * Math.sin(a0), r * Math.cos(a0), 0), V(r * Math.sin(a1), r * Math.cos(a1), 0), W.rimW, W.rimW, wood, 5);
  }
  for (let k = 0; k < W.spokes; k++) {   // the spokes, through the rim to their turned handles
    const a = k * 2 * Math.PI / W.spokes, sx = Math.sin(a), sy = Math.cos(a);
    B.rod(V(0.07 * sx, 0.07 * sy, 0), V((r - 0.02) * sx, (r - 0.02) * sy, 0), 0.024, 0.018, wood, 4);
    B.rod(V((r + 0.02) * sx, (r + 0.02) * sy, 0), V((r + W.handle) * sx, (r + W.handle) * sy, 0), 0.026, 0.016, wood, 4);
  }
  B.rod(V(0, 0, -0.05), V(0, 0, 0.1), 0.085, 0.085, brass, 8, true);                     // the brass hub
  B.box(0.04, 0.03, 0.03, brass, 0, r + 0.01, -0.03);                                     // the king spoke's mark, on the rim's top when she steers straight
  return B;
}

const _gp = { x: 0, y: 0 };
/** Where a hand holds the wheel (side +1 the left hand, -1 the right), in the wheel's parent's space (the boat), into out. */
export function wheelGrip(model, side, out) {
  const H = model.helmWheel, a = (H.turn > WHEEL.slide ? WHEEL.slide : H.turn < -WHEEL.slide ? -WHEEL.slide : H.turn) - side * WHEEL.grip;
  _gp.x = -(H.r - 0.01) * Math.sin(a); _gp.y = (H.r - 0.01) * Math.cos(a);   // (rotation.z = turn: the top goes to -x, to starboard)
  return out.set(H.x + _gp.x, H.y + _gp.y, H.z - (H.near ?? 0.012));   // (the middle of the fist: a ship's rim is square, and its far corners stay outside the fingers)
}
/** The steering hand's point on the tiller (just over its middle line) and the tiller's run there, both in the world (player.js, crew.js: the animator's S.tiller and S.tillerDir). */
const TILLER_RUN = { keel: [0, 0.066, 1], small: [0, 0.012, 1], outrigger: [0.475, -0.055, 0.87] };
export function tillerHold(model, out, dir) {
  const T = model.tiller, h = model.helmHand; T.updateWorldMatrix(true, false);
  if (h) out.fromArray(h); else out.set(0, 0.12, model.helmGrip ?? 0.95);
  T.localToWorld(out); dir.fromArray(model.helmRun || TILLER_RUN.keel).transformDirection(T.matrixWorld);
  return out;
}
/** Both hands' points on the wheel in the world (player.js, crew.js: the animator's S.wheelL and S.wheelR), and if asked the rim's own run there (dL, dR). */
export function wheelGrips(model, outL, outR, dL = null, dR = null) {
  const par = model.root, H = model.helmWheel;
  wheelGrip(model, 1, outL); wheelGrip(model, -1, outR);
  if (dL) { dL.set(-(outL.y - H.y), outL.x - H.x, 0); dR.set(-(outR.y - H.y), outR.x - H.x, 0); if (par) { par.updateWorldMatrix(true, false); dL.transformDirection(par.matrixWorld); dR.transformDirection(par.matrixWorld); } }
  if (par) { par.updateWorldMatrix(true, false); outL.applyMatrix4(par.matrixWorld); outR.applyMatrix4(par.matrixWorld); }
  return outL;
}

/** Set the helm's numbers on a boat model (ocean.js and player.js read them). Returns the model. */
export function fitHelm(model, G) {
  model.capMin = HELM.capMin;
  model.capLean = 0;
  const wheel = isWheelHelm(G), sailor = model.captain && model.captain.children[0];
  if (sailor) sailor.position.set(0, wheel ? WHEEL_ROOT_Y : -0.42, 0);   // standing at the wheel, his feet on the grating; else seated (ship.js)
  if (wheel) {   // ship.js adds the wheel (model.helmWheel.obj: the rudder's skinned mesh) and turns it; ocean.js leaves him in the middle and upright
    const y = 0.78 + (G.lift || 0) - HELM.footDown + WHEEL.hub;
    model.helmWheel = { x: 0, y, z: HELM.capZ + WHEEL.ahead, r: G.wheel.r, near: G.cat ? 0 : 0.012, turn: 0, obj: model.helmWheel && model.helmWheel.obj || null, bone: model.helmWheel && model.helmWheel.bone || null };
    model.capMax = 0; model.capDuck = false; model.helmGrip = HELM.grip; model.helmR = G.cat ? 0.021 : WHEEL.rimW;
    return model;
  }
  model.helmWheel = null;
  const S = G && G.small ? HELM.small[G.small] : null;
  if (S) {
    model.capMax = S.cap;
    if (model.capFoot && !model.capFoot.lifted) { model.capFoot[2] += S.lift; model.captain.position.y = model.capFoot[2]; model.capFoot.lifted = true; }
  }
  model.helmAt = G && G.small === 'fjordboat' ? -HELM.sideAt : 0; if (sailor) sailor.position.x = model.helmAt;   // (crew.js seats a friend there too)
  model.helmGrip = G && G.cat ? HELM.gripCat : G && G.small ? 0.92 : HELM.grip;
  model.helmR = G && G.small ? 0.02 : 0.028;   // the bar's half thickness there: how far the fist closes
  model.helmRun = G && G.small === 'fjordboat' ? [0.31, -0.1, 0.95] : G && G.small ? TILLER_RUN[G.small] || TILLER_RUN.small : TILLER_RUN.keel;
  return model;
}

/** How far the helmsman's back leans against the heel (character.js animator S.heel). */
export function helmLean(boat) {
  const st = boat && boat.debug && boat.debug.st;
  return st ? -HELM.lean * st.roll : 0;
}

/** A friend at the helm (crew.js): the same lean of the back as the animator gives the local helmsman. */
export function poseRemoteHelm(rig, boat) {
  const h = helmLean(boat) * 0.5;
  rig.chest.rotation.z = h > 0.2 ? 0.2 : h < -0.2 ? -0.2 : h;
  return rig;
}

let cardTex = null;
/** The card of the catamaran's steering compass: it stays with the north while she turns under it (ship.js turns it), and is lit from
 *  below at night. Read against the lubber's line on the forward side of the rim. */
export function compassCard(makeToon) {
  if (!cardTex && typeof document !== 'undefined') {
    const c = document.createElement('canvas'), n = 256, m = n / 2; c.width = c.height = n; const g = c.getContext('2d');
    if (g) {
      g.fillStyle = '#f1e9d2'; g.fillRect(0, 0, n, n); g.translate(m, m);
      for (let i = 0; i < 72; i++) { g.save(); g.rotate(i * Math.PI / 36); g.fillStyle = '#2a2a30'; const big = i % 6 === 0; g.fillRect(-(big ? 1.5 : 0.75), -m + 6, big ? 3 : 1.5, big ? 14 : 8); g.restore(); }
      for (let i = 0; i < 8; i++) { const k = i % 2 ? 0.34 : 0.56; g.save(); g.rotate(i * Math.PI / 4); g.fillStyle = i ? '#31506b' : '#b8322a'; g.beginPath(); g.moveTo(0, -m * k); g.lineTo(m * 0.09, 0); g.lineTo(-m * 0.09, 0); g.fill(); g.restore(); }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 34px serif';
      ['N', 'E', 'S', 'W'].forEach((t, i) => { g.save(); g.rotate(i * Math.PI / 2); g.fillStyle = i ? '#2a2a30' : '#b8322a'; g.fillText(t, 0, -m * 0.7); g.restore(); });
      cardTex = new THREE.CanvasTexture(c); cardTex.colorSpace = THREE.SRGBColorSpace; cardTex.anisotropy = 8;
    }
  }
  const mat = makeToon({ color: '#b9b3a4' }); mat.map = cardTex; if (mat.emissive) { mat.emissiveMap = cardTex; mat.emissive.set(0, 0, 0); }
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.098, 28).rotateX(-Math.PI / 2), mat); mesh.name = 'compass-card'; mesh.castShadow = false;
  mesh.position.set(0, 0.78 - HELM.footDown + WHEEL.hub + 0.1535, HELM.capZ + WHEEL.ahead + WHEEL.standard + 0.03);
  return mesh;
}

// ───────────────────────────── The steering compass of every other boat ─────────────────────────────
// A brass bowl in a varnished box where the helmsman sees it: on the after end of the house's roof beside the hatch, on a stand
// where the house is further forward, on a thwart or the foredeck of an open boat, ahead of the wheel on a ship. The bowl is near-only
// detail; the card turns in the side lights' mesh (ship.js navMaterial), so she has no draw call more.
// [x, z, height of the box (m), size]. An open boat's (and the barque's) is in her own numbers: RIG[].compass [x, y, z, height, size].
const COMPASS = { sloop: [0.44, -0.3, 0.05, 0.85], yacht: [0.22, -0.14, 0.05, 0.75], ketch: [0.2, -0.32, 0.05, 1], lugger: [0, -0.3, 0.42, 1] };
/** Build it into the near-only batch D. top: the roof's crown at z -0.3 (ship.js roofTop). Returns the card's { x, y, z, r } or null. */
export function buildCompass(D, G, K, top) {
  if (!G || G.cat) return null;
  const { C } = K, L = G.lift || 0;
  let x, y, z, h, s;
  if (G.small) { const c = G.compass; if (!c) return null; [x, y, z, h, s] = c; }
  else if (G.compass) { [x, y, z, h, s] = G.compass; y += K.deckHeight(z); }   // (the barque's own binnacle)
  else if (isWheelHelm(G)) { const W = WHEEL; s = 1.2; x = 0; z = HELM.capZ + W.ahead + W.standard + 0.2; y = 0.78 + L - HELM.footDown + 0.37; h = W.hub - 0.32; }
  else {
    const P = G.lugger ? COMPASS.lugger : G.yacht ? COMPASS.yacht : G.ketch ? COMPASS.ketch : G.tier === 0 ? COMPASS.sloop : null, H = G.houses[0];
    if (P) [x, z, h, s] = P; else { x = H.door ? 0.47 : 0; z = -0.3; h = 0.06; s = 1.1; }   // (no door: no hatch, so it stands in the middle)
    if (G.lugger) y = K.deckHeight(z); else { const rw = H.w * 0.89 + 0.07; y = top - 0.065 * (x / rw) ** 2; }
  }
  const r = 0.066 * s, w = 0.2 * s, wood = C.trim, brass = C.brass;
  D.tag('compass');
  D.box(w, h, w, wood, x, y + h / 2, z); D.box(w + 0.03, 0.018, w + 0.03, C.margin, x, y + h + 0.009, z);
  const yb = y + h + 0.018;
  D.geo(new THREE.CylinderGeometry(r * 1.2, r * 1.28, 0.045 * s, 14, 1, true), brass, D.at(x, yb + 0.0225 * s, z));
  D.geo(new THREE.RingGeometry(r, r * 1.2, 14, 1).rotateX(-Math.PI / 2), brass, D.at(x, yb + 0.045 * s, z));
  D.box(0.008, 0.012, 0.022 * s, C.dark, x, yb + 0.048 * s, z + r * 1.02);   // the lubber's line: her heading is read against it
  return { x, y: yb + 0.04 * s, z, r };
}
/** The card itself into the side lights' batch: an eight-pointed rose, red to the north, on cream. 48 triangles. */
export function compassCardInto(B, at, K) {
  const { V } = K, c = (h) => { const q = new THREE.Color(h); q.r += 2; q.g += 2; q.b += 2; return q; };
  const cream = c('#f3ead2'), red = c('#c0301f'), redD = c('#8a2016'), navy = c('#27455f'), sea = c('#5b86a3'), edge = c('#d8caa4'), up = V(0, 1, 0);
  const P = (i, k) => { const a = i * Math.PI / 8; return V(at.x + Math.sin(a) * at.r * k, at.y, at.z + Math.cos(a) * at.r * k); }, R = (i) => (i % 2 ? 0.24 : i % 4 ? 0.52 : 0.84), O = V(at.x, at.y, at.z);
  B.tag('compass');
  for (let i = 0; i < 16; i++) {
    const j = i + 1, north = i === 0 || i === 15, dark = i % 2 === 0;
    B.tri(O, P(i, R(i)), P(j, R(j)), north ? (dark ? red : redD) : dark ? navy : sea, up, up, up);
    B.quad(P(i, R(i)), P(i, 1), P(j, 1), P(j, R(j)), i % 4 < 2 ? cream : edge, up, up, up, up);
  }
  return B;
}

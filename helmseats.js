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
  tillerLean: 0.42,      // rad: how far he leans over to the tiller from the seat (character.js seat(); 0.26 before) so the straight arm reaches it
  lean: 1.4,              // his back leans against the heel by this times the roll (the animator halves it and stops at 0.2 rad)
  back: { h: 0.3, t: 0.04, z: 0.04 },   // the catamaran's seat back: height above the seat, thickness, gap behind the seat
};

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

/** Set the helm's numbers on a boat model (ocean.js and player.js read them). Returns the model. */
export function fitHelm(model, G) {
  model.capMin = HELM.capMin;
  model.capLean = 0;
  const S = G && G.small ? HELM.small[G.small] : null;
  if (S) {
    model.capMax = S.cap;
    if (model.capFoot && !model.capFoot.lifted) { model.capFoot[2] += S.lift; model.captain.position.y = model.capFoot[2]; model.capFoot.lifted = true; }
  }
  model.helmGrip = G && G.cat ? HELM.gripCat : G && G.small ? 0.95 : HELM.grip;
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


// Tidewright: the brigantine (boat 13, the first ship; docs/LINEUP.md section 4, option C). A 24 m brigantine: square sails
// on her foremast (a course, a topsail and a topgallant on yards that brace round the mast), a gaff mainsail on her mainmast,
// and three headsails on a bowsprit and jib-boom.
//
// Everything about her that is not shared with the other boats lives here: her numbers (BRIG: the shipyard entry, slots, her
// lines and rig for ship.js RIG, her hull character for hulls.js), her bowsprit and jib-boom, her own gear on deck, and her
// square sails: the yards, the cloth, how they brace, clew up and fill, and how much they drive on each point of sail
// (squareDrive, read by shipyard.js createSailPlan). The 55 m barque that comes later reuses the square-sail half.
// This module imports nothing of the game (ship.js imports it); her tier number is looked up where it is used: tierOf('brig').
//
// Her deck stands `lift` metres higher than every other boat's (ship.js makeLines adds it to her sheer): a ship has far more
// freeboard than the 0.67 m deck the smaller boats keep for the sloop's cockpit. The helm, its seat and the cockpit well go up
// with it (ship.js, helmseats.js, cockpits.js read G.lift); every other boat has none, so nothing of theirs moves.
//
// Milestone 2: her ship's boat (rig.shipsBoat: the dinghy on chocks; shipsboat.js lowers and hoists it at anchor) and her
// cabins below (cabin: the great cabin, the galley, the hold and the crew's fo'c'sle; cabins.js and cabinfit.js). She takes
// the harbour tow (tow.js; harbourTow above). She steers with a wheel, her helmsman standing at it (helmseats.js, rig.wheel).
// She has no sweeps: she is too big to row.
import * as THREE from 'three';

const { clamp, lerp } = THREE.MathUtils;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const LIFT = 0.62;   // m her deck stands above every other boat's

// Her square sails, from the foot of the mast up: the course on the fore yard, the topsail, the topgallant. Heights are up the
// mast from its origin (ship.js mastFrame: y up the mast, z forward); half: the yard's half length; the foot of each sail is
// the yard below it (the course's: `foot`). reef: the share of the sail set at each reef level (0 to 3), clewed up to its
// yard as a reef is taken in: the topgallant first, then the course, then half the topsail.
const SQUARE = {
  yards: [{ name: 'Fore course', h: 8.05, half: 5.5, r: 0.13, reef: [1, 1, 0, 0] },
    { name: 'Fore topsail', h: 12.55, half: 4.4, r: 0.105, reef: [1, 1, 1, 0.5] },
    { name: 'Fore topgallant', h: 16.25, half: 3.15, r: 0.08, reef: [1, 0, 0, 0] }],
  foot: { h: 0.75, half: 5.0 },   // the course's foot: its clews sheeted to the rail abaft the mast
  fwd: 0.16,                      // m: the yards hang this far forward of the mast's (or the topmast's) fore face
  top: 1.15,                      // m: her fore top's half width
  brace: 0.74,                    // rad: the yards brace round at most this far from square (the lower shrouds stop them)
};

export const BRIG = {
  id: 'brig',
  // ── her shipyard entry (shipyard.js appends it to TIERS; stats measured by tests/yard/polars.mjs --tier=<tierOf('brig')>) ──
  yard: {
    id: 'brig', harbourTow: true, name: 'Brigantine', price: 52000, crew: 2, holdK: 9, lengthM: 24, mastH: 21.9, draught: 3.15,
    text: 'A 24 metre brigantine, the first ship in the yard: square sails on her foremast (a course, a topsail and a topgallant on yards that brace round), a gaff mainsail, and three headsails on a long bowsprit and jib-boom. She carries about 9,000 kilograms of cargo and has the most slots of any boat. Her square sails drive hardest with the wind on the quarter, so she is fast off the wind and slow close to it, and her big hull is steady in a blow. She is too big to row, and she lies alongside only the longest quays.',
    tune: { hull: 1.92, acc: 0.3, turn: 0.42, turnLag: 0.42, flow: 3.6, heel: 0.42, lee: 1.0, knock: 0.32, gale: 4, point: -0.12 }, K: 1.0, polar: { close: 0.3, free: 1.15, run: 1.15 },
    // the square sails' drive against the gaff and headsails' on each point of sail (shipyard.js createSailPlan, squareDrive)
    square: { close: 0.5, free: 1.3, run: 1.2, min: Math.PI / 2 - SQUARE.brace, max: Math.PI / 2 },
    stats: { speed: 12.4, turn: 16.7, accel: 17.4, heel: 7 },   // measured: polars.mjs (best speed and half a turn at 7 m/s, 90 % of full speed from rest, heel close-hauled at 11 m/s)
  },
  slots: [6, 5, 6, 6, 6],
  // rowing.js ROW_TIERS: she carries no sweeps (pairs 0); `noRow` is what she says when you try
  row: { name: 'sweeps', pairs: 0, Lo: 9, inb: 1.6, blade: 2, z: [], period: 4.6, reach: 0.9, eff: 3, thrust: 0.3, c1: 0.1, c2: 0.08, inertia: 0.5, yaw: 0.05, yawDamp: 0.35,
    noRow: 'She is too big to row: a ship this size needs wind to move.' },
  // the mangrove canals (mangroves.js BOATS): her beam, and room no canal has (she is stopped at every mouth)
  canal: { name: 'brigantine', beam: 5.99, room: 14.0 },
  caskLitres: 300,   // modes.js SURVIVAL: big water stores (only the barque's are bigger)
  live: 8,           // galley.js LIVE_SLOTS: live fish her tanks hold
  // ── below (cabins.js SPECS, the fields documented there): the great cabin under the doghouse and on forward under her deck to
  // the bulkhead at 2.3, the galley along its starboard side; the hold forward of it under the main hatch (2.4 to 3.8), the
  // mainmast through it; a bulkhead at 8.7 with an open doorway to port of the centre line, and the crew's fo'c'sle beyond it
  // under the deckhouse, to 12.6 (aft of the foremast at 13.7)
  cabin: { sole: -0.5, za: -0.41, zf: 2.3, xs: 0.6, seat: -0.09, shelf: 0.36, berth: -0.05, ladder: 0.12, hatch: 0.58, walkZ1: 1.0, chartAt: { x: -0.24, y: 1.46, w: 0.44, dials: 0.68 },
    fwd: { z1: 12.6, step: 0.1, name: 'hold', door: 'door', doorX: 0.3, hatch: [2.4, 3.8], part: { z: 8.7, name: "crew's fo'c'sle", dx: 0.5 } } },
  // ── her lines and rig (ship.js RIG). Boat frame: +z forward, the stern at z -3.3, her stem at -3.3 + L. ──
  rig: {
    L: 24.0, beamK: 2.62, bul: 0.82, rise: 0.95, keelK: 2.85, lift: LIFT, sprit: 7.6, spritUp: 0.14, rollerX: 0.34, ensignOff: 0.5, gaff: true, brig: true, like: 3, partK: 1.4, wheel: { r: 0.5 }, headFoot: [0, 0.42, 1], bowLamp: 0.2, noBurgee: true, taff: 0.3,
    // B: a full, powerful bow and quarters; K: the forefoot kept down, the run lifted a little under the counter
    shape: { B: [0.8, 0.93, 1, 1.02, 1.02, 0.98, 0.92, 1], K: [0.35, 0.3, 0, 0, 0, 0, 0.02, 0.0] },
    // masts[0] the gaff main (ocean.js swings its boom), masts[1] the square-rigged fore (no boom: its yards brace, brig.js)
    masts: [{ z: 6.6, y: 4.05, boom: 9.3, luff: 8.3, gaff: 6.2, gam: 0.88, hounds: 10.7, h: 16.2, rake: 0.06, r: 0.2, name: 'Mainsail' },
      { z: 13.7, y: 3.15, hounds: 8.7, h: 17.6, rake: 0.035, r: 0.21, name: 'Square sails', square: SQUARE }],
    heads: ['Fore topmast staysail', 'Jib', 'Flying jib'], headR: [3.5, 4.0, 4.4],   // (headR: short feet, so the headsails stay forward of the braced course)
    // the doghouse over the companion by the helm, the main hatch, the deckhouse (galley and fo'c'sle), the fore hatch
    houses: [{ z0: -0.45, z1: 1.25, w: 1.0, h: 0.95, dog: true, door: true },   // (door: the companion down to the great cabin)
      { z0: 2.4, z1: 3.8, w: 0.85, h: 0.22, low: true },
      { z0: 9.0, z1: 11.4, w: 1.05, h: 0.8, ports: [9.5, 10.2, 10.9], roofDark: true, door: true, flueZ: 11.0 },
      { z0: 15.3, z1: 16.1, w: 0.55, h: 0.14, low: true }],
    boxes: [],
    fenders: [0.5, 7.8, 15.0],
    lantern: [-0.62, 1.82 + LIFT, -2.85],
    post: 0.9, plateY: null,
    // her ship's boat (ship.js buildShipsBoat, shipsboat.js): the dinghy on chocks over the main hatch, lowered to port at anchor
    shipsBoat: { small: 'dinghy', z: 3.45, clear: 0.42, side: 1, chocks: [-1.32, 0.9] },   // (the chocks either side of the hatch, 2.4 to 3.8)
    // her helm camera (camera.js shipCam): further back (boom x back), higher (pitch + up, rad) and looking higher (look, m) than
    // the chase view every other boat keeps, so her square sails and yards stay in the frame; the 55 m barque sets her own
    shipCam: { back: 1.08, up: 0.03, look: 5 },
  },
  // her hull's character (hulls.js HULLS and SHAPES, registered by ship.js under her tier)
  hull: { name: 'brigantine', bow: 'clipper', knee: 0.55, stern: 'counter', keel: { fwd: 0.55, toe: 0.2, root: 0.13, foot: 0.095 },
    wale: [[2.8, 0.035, 'hull', 0.11], [1.0, 0.008, 'gilt', 0.03], [4.6, 0.03, 'trim', 0.08]], gilt: '#d7b157',
    paint: { hull: '#1b2630', stripe: '#e3d6b2', bottom: '#8f3f27', boot: '#ece3cc' } },
  shape: { stem: { back: 0.18, over: 0.45, ease: 1.5, run: 1.1 }, dS: [0.26, 0.2, 0.17, 0.16, 0.17, 0.23, 0.33, 0.42], deck: { from: -0.45, ramp: 4, share: 0.55 },
    counter: { len: 1.2, knuckle: 1.0, sweep: 1.6, taper: 0.32, rake: 0.6 } },
  square: SQUARE,
};
if (BRIG.rig.plateY == null) delete BRIG.rig.plateY;

// Her tier number is her place in ship.js RIG, which is not known here. ship.js tells it with setBrigTier; a module that keeps a
// table by tier and cannot ask shipyard.js tierOf('brig') (rowing.js, galley.js, mangroves.js) adds her row with onBrigTier,
// which runs at once when the tier is known and otherwise as soon as it is (as junk.js does for the junk).
let _tier = -1; const _wait = [];
export function setBrigTier(t) { _tier = t; for (const f of _wait.splice(0)) f(t); }
export function onBrigTier(f) { if (_tier >= 0) f(_tier); else _wait.push(f); }
Object.assign(BRIG.row, { hull: BRIG.yard.tune.hull, acc: BRIG.yard.tune.acc, turn: BRIG.yard.tune.turn });

// ───────────────────────────── The square sails' drive ─────────────────────────────
/**
 * How much a square sail drives against a fore-and-aft sail of the same cloth, at apparent wind angle A (rad, 0 to pi):
 * `close` close-hauled (it cannot be braced round far enough to draw well), rising to `free` from a beam reach to a broad
 * reach (the whole cloth square to the wind and pulling), and `run` dead before it (the main blankets nothing: the square
 * sails are ahead of it). P: the shipyard entry's `square` table.
 */
export function squareDrive(A, P) {
  const f = lerp(P.close, P.free, sstep(0.75, 1.75, A));
  return lerp(f, P.run, sstep(2.35, 3.0, A));
}
/** The sails of a square-rigged mast for shipyard.js createSailPlan: [{ name, area (m2), reef: [share set per reef level] }]. */
export function squareSails(m) {
  const Q = m.square, out = [];
  for (let k = 0; k < Q.yards.length; k++) {
    const Y = Q.yards[k], F = k ? Q.yards[k - 1] : Q.foot, top = Y.h, bot = k ? F.h + 0.35 : F.h;
    out.push({ name: Y.name, area: (top - bot) * (Y.half + F.half), reef: Y.reef });
  }
  return out;
}

// ───────────────────────────── Her bowsprit and jib-boom ─────────────────────────────
const IRON = '#2d2b29', OAK = '#8a5a2e', HEMP = '#b59a6a';
/**
 * The bowsprit (a heavy spar over the stem, steeved up), its cap, and the jib-boom run out through the cap, with the bobstays,
 * the dolphin striker and martingale, the bowsprit shrouds, and footropes on stirrups under the jib-boom (near only).
 * B, D: the hull batch and the details batch; G: her RIG entry; K: ship.js's kit (K.spritAt: the line the headstays start on).
 */
export function buildSprit(B, D, G, K) {
  const { V, C } = K, bow = G.bow, dk = K.dk, z0 = bow - 1.25, tipZ = bow + G.sprit, capZ = bow + 0.45 * G.sprit, jb0 = bow + 0.25 * G.sprit;
  const sp = (z, dy = 0) => V(0, K.spritAt(G, z) + dy, z);
  const rS = (z) => lerp(0.2, 0.14, clamp((z - z0) / (capZ - z0), 0, 1)), rJ = (z) => lerp(0.105, 0.06, clamp((z - jb0) / (tipZ - jb0), 0, 1));
  const jbOff = (z) => lerp(rS(jb0) + rJ(jb0), rJ(tipZ - 0.45) + 0.035, clamp((z - jb0) / (tipZ - 0.45 - jb0), 0, 1));   // the jib-boom's axis above the bowsprit's line
  const steeve = Math.atan2(K.spritAt(G, tipZ) - K.spritAt(G, bow), G.sprit);
  B.tag('sprit');
  B.rod(sp(z0), sp(capZ), rS(z0), rS(capZ), K.SPRUCE, 10, true);                                  // the bowsprit
  B.rod(sp(jb0, rS(jb0) + rJ(jb0)), sp(tipZ - 0.45, rJ(tipZ - 0.45) + 0.035), rJ(jb0), rJ(tipZ - 0.45), K.SPRUCE, 8, true);   // the jib-boom, on top of it
  B.rod(sp(tipZ - 0.45, rJ(tipZ - 0.45) + 0.035), sp(tipZ, 0.03), rJ(tipZ - 0.45), rJ(tipZ), C.cabin, 8, true);   // its white end
  B.box(0.5, 0.5, 0.18, C.dark, 0, K.spritAt(G, capZ) + 0.1, capZ + 0.08, -steeve, 0, 0);                         // the bowsprit cap
  for (const z of [bow - 0.2, jb0 + 0.3]) B.geo(new THREE.CylinderGeometry(rS(z) + 0.02, rS(z) + 0.02, 0.1, 10), C.metal, B.at(0, K.spritAt(G, z), z, Math.PI / 2 - steeve, 0, 0));   // gammon iron, a band
  B.box(0.12, 0.42, 0.14, OAK, 0, K.spritAt(G, jb0 - 0.2) + 0.25, jb0 - 0.2);                     // the heel chock of the jib-boom
  B.tag('bobstay');
  const stemAt = (y) => { let a = bow - 3, b = bow + 0.5; for (let k = 0; k < 30; k++) { const c = (a + b) / 2; if (K.keelAt(c) < y) a = c; else b = c; } if (K.stem) return K.stem(V(0, y, (a + b) / 2)).z; return (a + b) / 2; };
  const foot = V(0, 0.55, stemAt(0.55) + 0.02), striker = sp(capZ - 0.1, -1.55);
  B.rod(sp(capZ - 0.15, -rS(capZ)), foot, 0.024 * dk, 0.024 * dk, C.wire, 5);                                    // the bobstay
  B.rod(sp(bow + 0.25 * G.sprit, -rS(bow) + 0.02), V(0, 1.1, stemAt(1.1) + 0.02), 0.02 * dk, 0.02 * dk, C.wire, 5);   // the inner bobstay
  B.rod(sp(capZ - 0.1, -rS(capZ) + 0.02), striker, 0.04, 0.03, C.metal, 6, true);                               // the dolphin striker
  B.rod(sp(tipZ - 0.1, -rJ(tipZ) + rS(capZ) * 0 + 0.02), striker, 0.012 * dk, 0.012 * dk, C.wire, 4);           // the martingale stay
  if (G.backRope === 'stem') { const ys = K.sheerAt(bow - 0.1) - G.bul - 0.4; B.rod(striker, V(0, ys, stemAt(ys) + 0.02), 0.012 * dk, 0.012 * dk, C.wire, 4); }   // its back rope (the barque's: to her stem under the rail, where her fine bow's bulwarks meet)
  else B.rod(striker, V(0, K.sheerAt(bow - 0.5) - 0.35, bow - 0.5), 0.012 * dk, 0.012 * dk, C.wire, 4);           // its back rope
  B.tag('whiskers');
  const wz = bow - 2.2;
  for (const sx of [1, -1]) {
    B.rod(sp(capZ - 0.25, -0.02), V(sx * (K.beamAt(wz) + 0.01), K.sheerAt(wz) - 0.2, wz), 0.016 * dk, 0.016 * dk, C.wire, 4);   // bowsprit shrouds
    B.rod(sp(tipZ - 0.12, 0.02), V(sx * 0.95, K.spritAt(G, capZ) + 0.12, capZ + 0.15), 0.01 * dk, 0.01 * dk, C.wire, 4);           // jib-boom guys to whisker irons
    B.rod(V(sx * 0.02, K.spritAt(G, capZ) + 0.12, capZ + 0.15), V(sx * 0.95, K.spritAt(G, capZ) + 0.12, capZ + 0.15), 0.025, 0.02, C.metal, 5, true);   // the whisker iron
  }
  D.tag('whiskers');
  for (const sx of [1, -1]) {   // footropes under the bowsprit and the jib-boom, hung from stirrups
    const segs = [[bow + (G.footIn ?? 0.1), capZ - 0.25, -rS(capZ) - 0.5], [capZ + 0.3, tipZ - 0.3, -0.75]];   // (footIn: the barque's start clear of the knee of her head)
    for (const [za, zb, drop] of segs) {
      const pts = [], N = 6;
      for (let k = 0; k <= N; k++) { const u = k / N, z = lerp(za, zb, u), p = sp(z, drop * (0.6 + 0.4 * Math.sin(Math.PI * u))); p.x = sx * 0.12; pts.push(p); }
      for (let k = 0; k < N; k++) D.rod(pts[k], pts[k + 1], 0.013, 0.013, C.rope, 3);
      for (const k of [2, 4]) D.rod(pts[k], sp(pts[k].z, pts[k].z > capZ ? jbOff(pts[k].z) : 0), 0.008, 0.008, C.rope, 3);   // stirrups up to the spar's middle
    }
  }
}

// ───────────────────────────── Her gear on deck and aloft ─────────────────────────────
/**
 * Her own gear: the fore top (a platform on the trestle trees with its rail), the topgallant doublings on the fore topmast,
 * catheads with their anchors, pin rails along the bulwarks, and the yards' slings and the truss gear stay with the yards.
 * B, D: the hull batch and the details batch (boat frame); RB: the rig batch; G: her RIG entry; K: ship.js's kit.
 */
export function buildBrigGear(B, D, RB, G, K) {
  const f = G.masts[1], Q = f.square;
  const tag = (n) => { B.tag('brig' + n); D.tag('brig' + n); };
  buildTop(RB, G, K, 1, Q.top);
  buildDoubling(RB, G, K, 1, Q.yards[1].h + 1.25, f.h - 0.1);
  tag('catheads'); buildCatheads(B, G, K, G.bow - 2.4, 1);
  tag('pinrails'); buildPinRails(B, D, G, K);
}
// The outline of the top of mast i (mast frame), as real tops are cut: straight across its after edge, the fore edge rounded back from
// just ahead of the crosstrees to the rim abreast of the mast, so the topsail hanging before it never lies on a corner. w: its half
// width; y: its height; z0: the after edge; front(x): the fore edge. The square sails are kept ahead of it (drapeCloth).
export function topPlan(P, w) {
  const m = P.m, z0 = -P.rH - 0.75 * (w / 1.15), z1 = P.zT + 0.24, zs = z0 * 0.35;
  return { w, y: m.hounds + 0.08, z0, z1, front: (x) => { const u = Math.min(1, Math.abs(x) / w); return zs + (z1 - zs) * Math.sqrt(Math.max(0, 1 - u * u * u)); } };
}
// The top of mast i: a platform of planks on the trestle trees at the lower masthead (w: its half width), its fore edge
// rounded, open in the middle (the lubber's hole), with a rail along its after edge. RB: the rig batch (boat frame).
export function buildTop(RB, G, K, i, w) {
  const { C } = K, P = K.gaffPlan(G)[i], { y, z0, z1, front } = topPlan(P, w);
  RB.xform(P.F); RB.tag('mast' + i);
  { const N = 4;
    for (const sx of [1, -1]) for (let k = 0; k < N; k++) {   // the two halves either side of the lubber's hole: planks fore and aft, each cut to the round of the fore edge
      const x0 = lerp(0.3, w, k / N), x1 = lerp(0.3, w, (k + 1) / N), zf = front(x1 - 0.3 * (x1 - x0)); RB.box(x1 - x0, 0.06, zf - z0, K.SPRUCE, sx * (x0 + x1) / 2, y, (z0 + zf) / 2); }
    RB.box(0.6, 0.06, 0.4, K.SPRUCE, 0, y, z0 + 0.2); RB.box(0.6, 0.06, 0.12, K.SPRUCE, 0, y, z1 - 0.06);
    RB.box(2 * w + 0.06, 0.1, 0.08, C.trim, 0, y + 0.02, z0 - 0.02);                                                  // its after rail
    for (const sx of [1, -1]) RB.box(0.06, 0.5, 0.06, C.trim, sx * w, y + 0.28, z0 + 0.02);
    RB.box(2 * w + 0.06, 0.05, 0.05, C.trim, 0, y + 0.52, z0 + 0.02);
  }
  RB.xform(null);
}
// A doubling at height h up mast i: a second cap and crosstrees at the head of the topmast, where a topgallant mast is
// fidded, and that mast abaft the topmast's head up to `top`. k: the size against the brigantine's.
export function buildDoubling(RB, G, K, i, h, top, k = 1) {
  const { V, C } = K, f = G.masts[i], P = K.gaffPlan(G)[i], rT = f.r * 0.6 * 0.72;
  RB.xform(P.F); RB.tag('mast' + i);
  RB.geo(new THREE.TorusGeometry(rT + 0.03, 0.02 * k, 5, 10), C.dark, RB.at(0, h, P.zT, Math.PI / 2, 0, 0));
  for (const sx of [1, -1]) RB.rod(V(0, h - 0.08, P.zT + 0.05), V(sx * 0.75 * k, h - 0.08, P.zT + 0.05), 0.022 * k, 0.014 * k, C.trim, 5, true);
  RB.rod(V(0, h - 0.3, P.zT - 0.02), V(0, top, P.zT - 0.02), rT * 0.75, rT * 0.5, K.SPRUCE, 6, true);   // the topgallant mast, abaft the topmast's head
  RB.xform(null);
}
// Catheads at z: a heavy timber out over the bow each side, with the anchor hung from it, its stock across. k: its size.
export function buildCatheads(B, G, K, z, k = 1) {
  const { V } = K, y = K.sheerAt(z) + 0.05 * k;
  for (const sx of [1, -1]) {
    const x0 = sx * (K.beamAt(z) - 0.25 * k), x1 = sx * (K.beamAt(z) + 0.55 * k);
    B.rod(V(x0, y, z - 0.25 * k), V(x1, y + 0.15 * k, z + 0.2 * k), 0.1 * k, 0.09 * k, OAK, 6, true);
    B.box(0.2 * k, 0.06 * k, 0.24 * k, IRON, x1, y + 0.2 * k, z + 0.2 * k);
    // the anchor: shank hanging down the bow from the cathead, arms and flukes at the foot, the stock across the head
    const top = V(x1 - sx * 0.02 * k, y + 0.12 * k, z + 0.18 * k), ft = V(x1 - sx * 0.18 * k, y - 1.65 * k, z + 0.05 * k);
    B.rod(top, ft, 0.05 * k, 0.05 * k, IRON, 6);
    for (const s of [1, -1]) { const a = V(ft.x - sx * 0.02 * k, ft.y + 0.05 * k, ft.z + s * 0.45 * k); B.rod(ft, V(a.x, a.y + 0.35 * k, a.z), 0.045 * k, 0.035 * k, IRON, 5); B.box(0.06 * k, 0.22 * k, 0.18 * k, IRON, a.x, a.y + 0.38 * k, a.z); }
    B.rod(V(top.x, top.y - 0.15 * k, top.z - 0.75 * k), V(top.x, top.y - 0.15 * k, top.z + 0.75 * k), 0.04 * k, 0.03 * k, OAK, 5, true);
  }
}
// Pin rails inside the bulwarks abreast of each mast, with belaying pins (near only) and coils hung on them.
export function buildPinRails(B, D, G, K) {
  const { V, C } = K, dy = K.deckHeight;
  for (const m of G.masts) for (const sx of [1, -1]) {
    const zc = K.mastZAt(m, dy(m.z)) - 0.9, z0 = zc - 1.1, z1 = zc + 1.1, x = (z) => sx * (K.deckEdge(z) - 0.12), y = (z) => dy(z) + 0.62;
    B.rod(V(x(z0), y(z0), z0), V(x(z1), y(z1), z1), 0.045, 0.045, OAK, 4, true);
    for (const z of [z0 + 0.25, z1 - 0.25]) B.box(0.07, 0.64, 0.07, OAK, x(z), dy(z) + 0.31, z);   // its legs, down to the deck
    for (let k = 0; k < 9; k++) { const z = lerp(z0 + 0.12, z1 - 0.12, k / 8); D.rod(V(x(z), y(z) - 0.08, z), V(x(z), y(z) + 0.12, z), 0.012, 0.016, C.margin, 4, true); }
    for (const k of [1, 4, 7]) { const z = lerp(z0 + 0.12, z1 - 0.12, k / 8), p = V(x(z), y(z) - 0.11, z);   // hung on the pin
      D.geo(new THREE.TorusGeometry(0.11, 0.025, 4, 10), C.rope, D.at(p.x, p.y, p.z, 0, Math.PI / 2, 0, 1, 1.5, 1)); }
  }
}

// ───────────────────────────── Her square sails: yards and cloth ─────────────────────────────
// Each sail is a grid of R rows by Cc columns, as fine as the other sails (ship.js SAIL_ROWS by SAIL_COLS). A ship with
// many square sails may set G.squareLod { yard: sides of each yard's spar (8), far: [rows, cols] }: far off (ocean.js's far
// level of detail) her cloth is drawn through every far[0]-th row and far[1]-th column of the same grid (a second set of
// triangles after the first in the one index, picked by the draw range), so the barque's eighteen sails keep to her far
// triangle cap. The brigantine has neither.
const grid = (G) => { const L = (G && G.squareLod) || {}, R = 18, Cc = 12, W = Cc + 1, far = L.far && R % L.far[0] === 0 && Cc % L.far[1] === 0 ? L.far : null;
  return { R, Cc, W, NV: (R + 1) * W, seg: L.yard || 8, far, farTris: far ? (R / far[0]) * (Cc / far[1]) * 2 : R * Cc * 2 }; };
/**
 * The square rig of mast m, built once per refit. `sail`: a sail mesh from ship.js makeSail (its material is the sails' own);
 * its geometry is replaced here by one grid per sail, all three in one mesh (one draw call). `mat`: the rig's material, for the
 * yards (one mesh). add: puts an object on the boat's root. Returns the state drawSquare works with.
 */
export function buildSquareRig(G, K, sail, mat, add) {
  const m = G.masts[1], Q = m.square, n = Q.yards.length;
  const rake = new THREE.Group(); rake.position.set(0, m.y, m.z); rake.rotation.x = -m.rake; rake.updateMatrix(); rake.name = 'ship-square'; add(rake);
  const pivot = new THREE.Group(); rake.add(pivot);
  const S = squareState(G, K, 1), Y = K.makeBatch();
  buildYards(Y, S, K);
  const yards = Y.mesh(mat); yards.name = 'ship-yards'; yards.castShadow = false; pivot.add(yards);
  sail.geometry.dispose(); sail.geometry = clothGeometry(n, S.D); sail.name = 'ship-square-sails'; pivot.add(sail);
  Object.assign(S, { rake, pivot, yards, sail, triangles: Y.triangles + n * S.D.R * S.D.Cc * 2 });
  shapeSquare(S, 1, 0, 0, 0, 0);
  return S;
}
// One square-rigged mast's state (G.masts[i]): where its yards hang (z: on the fore side of the lower mast for the course,
// of the topmast for the upper yards), how much of each sail is set and filled, the brace, and where the course's braces
// and sheets come to the rail (port side; x mirrored), worked out now: the hull's functions read the lines in use, which
// are only hers while the boat is being built. main: the mast abaft it, where the upper yards' braces lead.
function squareState(G, K, i) {
  const m = G.masts[i], Q = m.square, P = K.gaffPlan(G)[i];
  const zOf = (k) => (k === 0 ? P.rH + Q.fwd + Q.yards[0].r : P.zT + m.r * 0.6 * 0.8 + Q.fwd + Q.yards[k].r);
  const bz = m.z - (Q.braceZ ?? 4.6), sz = m.z - (Q.sheetZ ?? 2.6);
  return { D: grid(G), top: Q.top ? topPlan(P, Q.top) : null, guard: new Float64Array(32), clew: [0, 0], m, i, main: G.masts[i - 1], Q, P, z: Q.yards.map((q, k) => zOf(k)), set: Q.yards.map(() => 1), fill: Q.yards.map(() => 0), brace: 0, luff: 0,
    braceTo: [K.deckEdge(bz) + 0.02, K.deckHeight(bz) + K.bul + 0.02, bz], sheetTo: [K.deckEdge(sz) - 0.05, K.deckHeight(sz) + K.bul + 0.02, sz] };
}
// The yards of mast S into batch Y, in the yards' own frame (x along them, y up the mast, z forward): each yard a spar
// tapered to its white yardarms, its truss and parrel to the mast, the sling band, footropes on stirrups and the jackstay.
function buildYards(Y, S, K) {
  const Q = S.Q, V = K.V, C = K.C, sg = S.D.seg;
  Y.tag('yards');
  for (let k = 0; k < Q.yards.length; k++) {
    const q = Q.yards[k], z = S.z[k];
    Y.rod(V(-q.half, q.h, z), V(-q.half * 0.45, q.h, z), q.r * 0.6, q.r, K.SPRUCE, sg, true);
    Y.rod(V(-q.half * 0.45, q.h, z), V(q.half * 0.45, q.h, z), q.r, q.r, K.SPRUCE, sg, true);
    Y.rod(V(q.half * 0.45, q.h, z), V(q.half, q.h, z), q.r, q.r * 0.6, K.SPRUCE, sg, true);
    for (const sx of [1, -1]) Y.rod(V(sx * (q.half - 0.25), q.h, z), V(sx * (q.half + 0.06), q.h, z), q.r * 0.62, q.r * 0.55, C.cabin, sg);   // white yardarms
    Y.box(0.16, 0.1, z + 0.02, C.dark, 0, q.h + 0.02, z / 2);                                           // the truss and parrel to the mast
    Y.geo(new THREE.CylinderGeometry(q.r + 0.02, q.r + 0.02, 0.08, sg), C.metal, Y.at(0, q.h, z, 0, 0, Math.PI / 2));   // the sling band
    // the footropes under the yard, on stirrups, and the jackstay along its top
    for (const sx of [1, -1]) {
      const a = V(sx * 0.4, q.h - 0.75, z - 0.25), b = V(sx * (q.half - 0.1), q.h - 0.7, z - 0.25), mid = a.clone().lerp(b, 0.5); mid.y -= 0.12;
      Y.rod(a, mid, 0.012, 0.012, C.rope, 3).rod(mid, b, 0.012, 0.012, C.rope, 3);
      { const xs = q.half * 0.55, u = Math.abs(mid.x) > xs ? (xs - 0.4) / (Math.abs(mid.x) - 0.4) : (xs - Math.abs(mid.x)) / (Math.abs(b.x) - Math.abs(mid.x)), yf = Math.abs(mid.x) > xs ? lerp(a.y, mid.y, u) : lerp(mid.y, b.y, u);   // (down to the footrope where it hangs under the stirrup)
        Y.rod(V(sx * xs, q.h, z), V(sx * xs, yf + 0.01, z - 0.25), 0.007, 0.007, C.rope, 3); }
      Y.rod(V(sx * 0.3, q.h + q.r * 0.9, z), V(sx * (q.half - 0.3), q.h + q.r * 0.9, z), 0.008, 0.008, C.metal, 3);
    }
  }
}
// The cloth of n square sails: n grids of (R + 1) x W points in one geometry; aSail as ship.js makeSail's (height foot to
// head, side to side).
function clothGeometry(n, { R, Cc, W, NV, far }) {
  const g = new THREE.BufferGeometry(), N = n * NV, idx = [], uv = new Float32Array(N * 2);
  for (let s = 0; s < n; s++) {
    for (let i = 0; i <= R; i++) for (let j = 0; j <= Cc; j++) { const o = (s * NV + i * W + j) * 2; uv[o] = i / R; uv[o + 1] = j / Cc; }
    for (let i = 0; i < R; i++) for (let j = 0; j < Cc; j++) { const a = s * NV + i * W + j, b = a + 1, c = a + W, d = c + 1; idx.push(a, b, c, b, d, c); }
  }
  const nNear = idx.length;
  if (far) for (let s = 0; s < n; s++) for (let i = 0; i < R; i += far[0]) for (let j = 0; j < Cc; j += far[1]) {   // the far grid (G.squareLod)
    const a = s * NV + i * W + j, b = a + far[1], c = a + far[0] * W, d = c + far[1]; idx.push(a, b, c, b, d, c); }
  g.userData.lod = far ? { near: nNear, far: idx.length - nNear } : null;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('aSail', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx); g.userData.clothIdx = idx.length; g.userData.reefPts = []; g.userData.gridV = N;
  if (far) g.setDrawRange(0, g.userData.lod.near);
  return g;
}

// ───────────────────────────── A ship with several square-rigged masts ─────────────────────────────
// The four-masted barque (barque.js) has three: every square sail of the ship is one grid in ONE mesh of cloth, and every
// yard is in ONE mesh of spars, both in the boat's own frame (two draw calls for the whole square rig, however many masts).
// Each mast's sails are shaped in its yards' frame as the brigantine's are, then carried into the boat's frame through the
// mast's rake and its brace; the yards' vertices are turned the same way when a mast's brace changes.
const _r = new THREE.Matrix4(), _n3 = new THREE.Matrix3(), _v = new THREE.Vector3();
/**
 * The square rigs of every mast of G that has `square`, built once per refit. `sail`: a sail mesh from ship.js makeSail (its
 * material is the sails' own; its geometry is replaced); `mat`: the rig's material, for the yards. add: puts an object on the
 * boat's root. Returns { masts: [state per mast, as buildSquareRig's], sail, yards, triangles } for drawSquares.
 */
export function* buildSquareRigs(G, K, sail, mat, add, due = () => false) {   // (in parts: it yields wherever due() says the time is up: ship.js slice)
  const masts = [], Y = K.makeBatch(), ranges = [];
  let grids = 0;
  for (let i = 0; i < G.masts.length; i++) {
    const m = G.masts[i]; if (!m.square) continue; if (due()) yield;
    const S = squareState(G, K, i), v0 = Y.triangles * 3;
    buildYards(Y, S, K); ranges.push([v0, Y.triangles * 3]);
    S.frame = new THREE.Matrix4().makeTranslation(0, m.y, m.z).multiply(new THREE.Matrix4().makeRotationX(-m.rake));   // (ship.js mastFrame)
    S.g0 = grids; grids += m.square.yards.length; S.local = new Float32Array(m.square.yards.length * S.D.NV * 3); S.drawnBrace = NaN;
    masts.push(S);
  }
  if (due()) yield;
  const yards = Y.mesh(mat); yards.name = 'ship-yards'; yards.castShadow = false; add(yards);
  const yp = yards.geometry.attributes.position, yn = yards.geometry.attributes.normal;
  masts.forEach((S, k) => { S.yv = ranges[k]; S.yBase = yp.array.slice(ranges[k][0] * 3, ranges[k][1] * 3); S.nBase = yn.array.slice(ranges[k][0] * 3, ranges[k][1] * 3); });
  const D = grid(G);
  sail.geometry.dispose(); sail.geometry = clothGeometry(grids, D); sail.name = 'ship-square-sails'; add(sail);
  // what the camera may cull them by: a sphere round every yard at any brace, set once (the cloth moves every frame)
  let lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (const S of masts) for (const q of S.Q.yards.concat([S.Q.foot])) for (const sx of [1, -1]) for (const sz of [1, -1]) {
    _v.set(sx * (q.half + 0.5), q.h + (sz > 0 ? 1 : -0.5), sz * (q.half + 1)).applyMatrix4(S.frame); lo.min(_v); hi.max(_v); }
  const sph = new THREE.Sphere(lo.clone().add(hi).multiplyScalar(0.5), lo.distanceTo(hi) / 2);
  sail.geometry.boundingSphere = sph.clone(); yards.geometry.boundingSphere = sph.clone();
  // triangles: drawn far off (the far grid when G.squareLod has one); nearTris: what the fine grid adds near
  const X = { D, masts, sail, yards, far: false, triangles: Y.triangles + grids * D.farTris, nearTris: grids * (D.R * D.Cc * 2 - D.farTris) };
  for (const S of masts) { if (due()) yield; shapeCloth(S, S.local, 0, 1, 0, 0); placeMast(X, S); }
  if (due()) yield;
  sail.geometry.attributes.position.needsUpdate = true; gridNormals(sail.geometry, grids, D);
  return X;
}
// Mast S's cloth (shaped in S.local) and, if its brace moved, its yards, into the boat's frame.
function placeMast(X, S) {
  _r.makeRotationY(S.brace).premultiply(S.frame);
  const A = X.sail.geometry.attributes.position.array, L = S.local, o0 = S.g0 * S.D.NV * 3, e = _r.elements;
  for (let o = 0; o < L.length; o += 3) {
    const x = L[o], y = L[o + 1], z = L[o + 2];
    A[o0 + o] = e[0] * x + e[4] * y + e[8] * z + e[12]; A[o0 + o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; A[o0 + o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  if (S.drawnBrace === S.brace) return;
  S.drawnBrace = S.brace; _n3.getNormalMatrix(_r);
  const yp = X.yards.geometry.attributes.position, yn = X.yards.geometry.attributes.normal, P = yp.array, Nn = yn.array, b = S.yBase, nb = S.nBase, v0 = S.yv[0] * 3, n = _n3.elements;
  for (let o = 0; o < b.length; o += 3) {
    const x = b[o], y = b[o + 1], z = b[o + 2], nx = nb[o], ny = nb[o + 1], nz = nb[o + 2];
    P[v0 + o] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[v0 + o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[v0 + o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    Nn[v0 + o] = n[0] * nx + n[3] * ny + n[6] * nz; Nn[v0 + o + 1] = n[1] * nx + n[4] * ny + n[7] * nz; Nn[v0 + o + 2] = n[2] * nx + n[5] * ny + n[8] * nz;
  }
  yp.needsUpdate = true; yn.needsUpdate = true;
}
/**
 * Every square-rigged mast of a ship with several (buildSquareRigs' X), every frame: as drawSquare, each mast by its own
 * group in the sail plan (plan.groups, id 'm' + its index in G.masts), or by ocean.js's sheet with no plan.
 */
export function drawSquares(X, plan, st, dt, t, hoist, wxl, wzl, kf, Rp, K) {
  const L = X.sail.geometry.userData.lod, far = !Rp;   // (no ropes: ocean.js's far level of detail)
  if (L && far !== X.far) { X.far = far; X.sail.geometry.setDrawRange(far ? L.near : 0, far ? L.far : L.near); }
  for (const S of X.masts) {
    const g = plan ? plan.groups.find((q) => q.id === 'm' + S.i) : null;
    const camber = stepSquare(S, g, st, dt, hoist, wxl, wzl, kf);
    shapeCloth(S, S.local, 0, camber, S.luff * (0.5 + 0.5 * hoist), t);
    placeMast(X, S);
    if (Rp) { _m.makeRotationY(S.brace).premultiply(S.frame); squareRopes(S, _m, Rp, K); }
  }
  X.sail.geometry.attributes.position.needsUpdate = true;
  gridNormals(X.sail.geometry, X.masts.reduce((a, S) => a + S.Q.yards.length, 0), X.D);
}
/** Furl every square sail of X (a brigantine's state or a ship's of several masts) on its yard: at anchor (shipsboat.js). */
export function furlSquare(X) { for (const S of X.masts || [X]) if (S.set) S.set.fill(0); }

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Vector3();
// The cloth of every sail at the yards' brace: k's foot is the yard below (or the course's foot), its head its own yard, all
// in the pivot's frame (x along the yards, y up the mast, z forward). belly: per sail, signed fraction of the width it bellies
// (+ forward). set: per sail, how much of it is let fall (0 clewed up to its yard, 1 set).
function shapeSquare(S, camber, luff, t, aws, side) {
  shapeCloth(S, S.sail.geometry.attributes.position.array, 0, camber, luff, t);
  S.sail.geometry.attributes.position.needsUpdate = true;
  gridNormals(S.sail.geometry, S.Q.yards.length, S.D);
}
// The cloth of mast S's sails into A (its pivot's frame), its first sail's grid at grid number g0 (a ship with several square
// masts keeps all their sails in one array: buildSquareRigs).
function shapeCloth(S, A, g0, camber, luff, t) {
  const { Q } = S, { R, Cc, NV } = S.D;
  for (let k = 0; k < Q.yards.length; k++) {
    const q = Q.yards[k], F = k ? Q.yards[k - 1] : Q.foot, set = S.set[k], z0 = S.z[k], zf = k ? S.z[k - 1] : S.z[0];
    const yH = q.h - q.r * 0.6, yF0 = k ? F.h + F.r * 0.8 : F.h, hwH = q.half - 0.22, hwF0 = F.half - (k ? 0.22 : 0);
    // clewed up: the clews come up under the yard's quarters and the foot rises to the yard; the cloth hangs in a loose bag
    const yF = lerp(yH - 0.32, yF0, set), hwF = lerp(hwH * 0.42, hwF0, set);
    const belly = S.fill[k] * camber * (0.6 + 0.4 * set), sag = 0.35 * (1 - set);
    // furled (set near 0): the cloth is rolled up tight on top of the yard, fattest in the bunt amidships and thinning to the
    // yardarms, its head along the yard's upper fore edge; as the sail is let fall it unrolls into the bag above (fu: the roll's share)
    const fu = 1 - sstep(0, 0.4, set), R0 = clamp(0.032 * q.half, 0.1, 0.3), hwR = hwH * 0.97, yR = q.h + q.r * 0.8;
    for (let i = 0, o = ((g0 + k) * NV) * 3; i <= R; i++) {
      const s = i / R, y = lerp(yF, yH, s), hw = lerp(hwF, hwH, s), zb = lerp(zf + (k ? 0.1 : 0.25), z0, s);
      const rowFill = (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, (1 - s) * 0.9 + 0.1))) * (1 - Math.pow(s, 5));
      const chord = 2 * hw, soft = k === 0 || S.fill[k] < 0.75 || luff > 0.02, ng = soft ? guardRow(S, y, Math.abs(yH - yF) / R) : 0;   // (well filled, the cloth stands clear of everything by itself, but for the course, braced sharp up: her foot bears on the lee shrouds)
      for (let j = 0; j <= Cc; j++, o += 3) {
        const r = j / Cc, u = 2 * r - 1, fill = Math.sin(Math.PI * r) * rowFill;
        const flap = luff * Math.min(1, chord / 4) * (Math.sin(r * 7 - t * 13 + s * 4 + k) * 0.18 + Math.sin(r * 3 + t * 19 + s * 7 + k) * 0.07) * (1 - s * s);
        let d = belly * chord * fill + flap;
        if (soft) { const lie = guardAt(S.guard, ng, hw * u, chord / Cc) - zb; if (d < lie) d = lie; }   // aback or shaking, the cloth lies on the mast, the top and the shrouds, not through them
        A[o] = hw * u;
        A[o + 1] = y - sag * Math.sin(Math.PI * r) * (1 - s) - Math.abs(belly) * chord * 0.05 * fill;
        A[o + 2] = zb + d; if (k === 0 && i === 0 && (j === 0 || j === Cc)) S.clew[j ? 0 : 1] = zb + d;
        if (fu > 0) {
          const rr = R0 * (0.5 + 0.5 * (1 - u * u)), ph = -Math.PI / 2 + 2 * Math.PI * 0.92 * (1 - s) + 0.35;
          A[o] = lerp(A[o], hwR * u, fu);
          A[o + 1] = lerp(A[o + 1], yR + rr + rr * Math.sin(ph), fu);
          A[o + 2] = lerp(A[o + 2], z0 + 0.05 + rr * Math.cos(ph), fu);
        }
      }
    }
  }
}
// Aback, in stays or shaking, the wind lays the cloth back on the mast: it lies on whatever stands behind it (the mast, the top's rim,
// the crosstrees, the shrouds) and drapes from one to the next, and nothing comes through it. For a row of cloth at height y, the
// points it may lie on go into S.guard as [across the yards, how far forward], in the yards' frame; drapeAt lifts the cloth to them.
const LIE = 0.075;   // m of room between the cloth and what it lies on
function guardRow(S, y, dy) {
  const g = S.guard, c = Math.cos(S.brace), s = Math.sin(S.brace), P = S.P, m = S.m, up = y > m.hounds + 0.35, hy = Math.abs(y - m.hounds); let n = 0;
  const add = (x, z) => { g[n++] = x * c - z * s; g[n++] = x * s + z * c + LIE; };
  add(0, up ? P.zT + m.r * 0.6 : P.rH + 0.03);
  if (y < m.hounds) for (let sd = 0; sd < 2; sd++) for (const k of [0, 2]) {   // the foremost and the aftermost lower shroud each side
    const a = P.feetM[sd][k], b = P.tops[sd][k], u = clamp((y - a.y) / (b.y - a.y), 0, 1); add(a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u + 0.02); }
  if (y > m.hounds - 0.7 && y < m.h) { const u = clamp((y - m.hounds) / (m.h - 0.55 - m.hounds), 0, 1); for (const sx of [1, -1]) add(sx * lerp(0.42, m.r * 0.3, u), P.zT + 0.13 * (1 - u) + 0.03); }   // the crosstrees (ship.js CROSS) and the topmast shrouds
  if (S.top && hy < dy + 0.15) for (const u of [0, -0.4, 0.4, -0.75, 0.75, -0.94, 0.94]) add(u * S.top.w, S.top.front(u * S.top.w) + 0.05);
  return n;
}
// How far forward (yards' frame) the cloth at x along the yards must lie: flat for a cell either side of a point, then falling away.
function guardAt(g, n, x, cell) {
  let z = -1e9; for (let k = 0; k < n; k += 2) { const q = g[k + 1] - 0.6 * Math.max(0, Math.abs(x - g[k]) - cell); if (q > z) z = q; }
  return z;
}
// Normals of each sail grid from its neighbours (as ship.js sailNormals, one grid after another).
function gridNormals(g, n, { R, Cc, W, NV }) {
  const P = g.attributes.position.array, Nn = g.attributes.normal.array;
  for (let s = 0; s < n; s++) {
    const base = s * NV;
    for (let i = 0; i <= R; i++) {
      const i0 = base + Math.max(0, i - 1) * W, i1 = base + Math.min(R, i + 1) * W;
      for (let j = 0; j <= Cc; j++) {
        const o = (base + i * W + j) * 3, l = (base + i * W + Math.max(0, j - 1)) * 3, rr = (base + i * W + Math.min(Cc, j + 1)) * 3, d = (i0 + j) * 3, u = (i1 + j) * 3;
        const ax = P[rr] - P[l], ay = P[rr + 1] - P[l + 1], az = P[rr + 2] - P[l + 2], bx = P[u] - P[d], by = P[u + 1] - P[d + 1], bz = P[u + 2] - P[d + 2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const nl = Math.hypot(nx, ny, nz) || 1;
        Nn[o] = nx / nl; Nn[o + 1] = ny / nl; Nn[o + 2] = nz / nl;
      }
    }
  }
  g.attributes.normal.needsUpdate = true;
}

/**
 * Brace the yards, set or clew up each sail and fill it, every frame (ship.js drawExtraRig). S: buildSquareRig's state;
 * g: the square sails' group in the sail plan (shipyard.js createSailPlan: its sheet, luff and reef), or null; st: ocean.js's
 * state (awa, aws, sheet, luff); hoist: the sails' hoist (0 furled at anchor, 1 set); wxl, wzl: the apparent wind in the
 * boat's frame (the way it blows); R: the ropes (null far off: no braces or sheets drawn); K: ship.js's kit.
 */
export function drawSquare(S, g, st, dt, t, hoist, wxl, wzl, kf, Rp, K) {
  const camber = stepSquare(S, g, st, dt, hoist, wxl, wzl, kf);
  shapeSquare(S, camber, S.luff * (0.5 + 0.5 * hoist), t, st.aws, st.awa >= 0 ? 1 : -1);
  if (!Rp) return;
  S.pivot.updateMatrix(); _m.multiplyMatrices(S.rake.matrix, S.pivot.matrix);
  squareRopes(S, _m, Rp, K);
}
// One mast's yards braced, its sails set or clewed up and filled, for this frame; returns the cloth's camber.
function stepSquare(S, g, st, dt, hoist, wxl, wzl, kf) {
  const Q = S.Q, A = Math.abs(st.awa), windward = st.awa >= 0 ? 1 : -1;
  const sheet = g ? g.sheet : clamp(st.sheet, Math.PI / 2 - Q.brace, Math.PI / 2), reef = g ? g.reef : st.reef | 0, luffT = g ? g.luff : st.luff;
  // the yards: square to the boat with the sails furled; under sail braced round to the wind, the weather yardarms forward and the
  // lee ones aft against the lee rigging, so the wind blows into the after side of the cloth (a turn of + about y takes port aft)
  const target = -windward * clamp(Math.PI / 2 - Math.min(sheet, Math.max(A, Math.PI / 2 - Q.brace)), 0, Q.brace) * hoist;
  S.brace += (target - S.brace) * Math.min(1, kf * 0.6);
  if (S.pivot) S.pivot.rotation.y = S.brace;
  S.luff += (luffT * hoist - S.luff) * kf;
  // the wind on the cloth, in the yards' frame: blowing toward +z fills the sails forward
  const c = Math.cos(S.brace), s = Math.sin(S.brace), wz = wxl * s + wzl * c;
  for (let k = 0; k < Q.yards.length; k++) {
    const want = hoist * Q.yards[k].reef[clamp(reef, 0, 3)];
    S.set[k] += clamp(want - S.set[k], -dt * 0.35, dt * 0.35);
    S.fill[k] += (clamp(wz * 6, -1, 1) * (wz < 0 ? 0.35 : 1) - S.fill[k]) * kf;
  }
  return 0.11 * clamp(st.aws / 5, 0.6, 1.2) * (1 - 0.7 * S.luff);
}
// Braces from the yardarms aft (the course's to the rail, the upper yards' to the mast abaft: S.main, at Q.braceH or the
// brigantine's two heights), the course's sheets to the rail. M: the yards' frame to the boat's.
function squareRopes(S, M, Rp, K) {
  const Q = S.Q, main = S.main;
  for (let k = 0; k < Q.yards.length; k++) {
    const q = Q.yards[k];
    for (const sx of [1, -1]) {
      _p.set(sx * (q.half - 0.12), q.h, S.z[k] - 0.05).applyMatrix4(M);
      if (k === 0) _q.set(sx * S.braceTo[0], S.braceTo[1], S.braceTo[2]);
      else _q.copy(K.mastPt(main, Q.braceH ? Q.braceH[k] : k === 1 ? main.hounds - 0.4 : main.hounds + 2.6, -0.1)).setX(sx * 0.12);
      Rp.seg(_p.x, _p.y, _p.z, _q.x, _q.y, _q.z, 0.011);
    }
  }
  if (S.set[0] > 0.3) for (const sx of [1, -1]) {   // the course's sheets, clew to the rail abaft the mast
    const F = Q.foot, y = lerp(Q.yards[0].h - 0.32, F.h, S.set[0]), hw = lerp((Q.yards[0].half - 0.22) * 0.42, F.half, S.set[0]);
    _p.set(sx * hw, y, S.clew[sx > 0 ? 0 : 1]).applyMatrix4(M);
    Rp.seg(_p.x, _p.y, _p.z, sx * S.sheetTo[0], S.sheetTo[1], S.sheetTo[2], 0.011);
  }
}

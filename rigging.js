// Tidewright: running rigging (Phase 8 boat wave, "rig"). The ropes that work the sails, drawn on every boat: halyard falls
// down the masts to cleats and pins with their coils hung up, blocks at the mastheads, topping lifts, mast hoops on the gaff
// luffs, coils on the sheer poles, and the flag halyard the ensign flies from on a backstay.
// ship.js calls in here from its rig builders and hands over its own helpers as K (ship.js KIT), the way fleet.js does.
// Nothing here sails the boat: every rope is static geometry in a batch the boat already draws (no new draw calls), or a
// segment of the boat's own rope mesh (makeRopes) written each frame without allocating.
// Boat space: +z bow, +x port, y up, waterline y = 0.
import * as THREE from 'three';

const { clamp, lerp } = THREE.MathUtils;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ───────────────────────────── Numbers (one table, for tuning) ─────────────────────────────
export const RIGGING = {
  fall: 0.0075,                 // m: a halyard's fall (radius)
  lift: 0.008,                  // m: a topping lift
  coil: { r: 0.068, tube: 0.013, drop: 1.35, seg: 10 },   // a hung coil: radius, rope, how much longer than round it hangs, segments round
  cleatUp: 0.62,                // m: a Bermudan mast's halyard cleats stand this far above the deck or roof at the mast
  hoopGap: 0.62,                // m: mast hoops on a gaff luff, about this far apart at full hoist
  hoopR: 0.011,                 // m: a hoop's thickness (radius of its rope segments)
  hoopOff: 0.03,                // m: a hoop stands this far off the mast
  hoopSides: 6,                 // segments round a hoop
  flagUp: 0.45,                 // m: the flag halyard runs on this far up the backstay over the ensign's head, and down from its foot
};

// A coil of rope hung flat against a surface: its middle c, ny the turn about y of its face's normal (the surface's outward
// normal is (sin ny, 0, cos ny)), k its size.
export function coil(B, c, ny, color, k = 1) {
  const R = RIGGING.coil;
  B.geo(new THREE.TorusGeometry(R.r * k, R.tube * k, 4, R.seg), color, B.at(c.x, c.y, c.z, 0, ny, 0, 1, R.drop, 1));
}

// ───────────────────────────── Bermudan masts ─────────────────────────────
// In the sloop's mast-unit frame (ship.js buildRig / buildMastUnit; D under the same xform as the mast): the main and jib
// halyards' falls down the fore face of the mast from the masthead sheaves to a cleat either side, a coil hung on each.
// yCleat: the cleats' height in that frame; w: wire scale (ship.js: the sloop's look in pixels).
export function bermudaRunning(D, K, yCleat, w = 1) {
  const { C, MAST_Z, MAST_TOP } = K, rM = (y) => lerp(0.088, 0.048, clamp((y - 0.62) / (MAST_TOP - 0.62), 0, 1));
  const y0 = MAST_TOP - 0.24, y1 = yCleat + 0.06, rf = RIGGING.fall * w;
  for (const sx of [1, -1]) {
    D.rod(V(sx * 0.022, y0, MAST_Z + rM(y0) + 0.012), V(sx * 0.03, y1, MAST_Z + rM(y1) + 0.012), rf, rf, C.rope, 3);   // the fall
    const a = sx * 0.62, r = rM(yCleat);
    D.box(0.026, 0.15, 0.026, C.metal, Math.sin(a) * (r + 0.02), yCleat, MAST_Z + Math.cos(a) * (r + 0.02), 0, a, 0);   // its cleat
    D.rod(V(sx * 0.03, y1, MAST_Z + rM(y1) + 0.012), V(Math.sin(a) * (r + 0.033), yCleat + 0.05, MAST_Z + Math.cos(a) * (r + 0.033)), rf, rf, C.rope, 3);
    coil(D, V(Math.sin(a) * (r + 0.036), yCleat - 0.115, MAST_Z + Math.cos(a) * (r + 0.036)), a, C.rope, 0.8);
  }
}
// The topping lift of Bermudan mast m with the boat's ropes (R: ship.js makeRopes, each frame): from the boom's end (the boom
// at angle a, rad from aft) up to the masthead. (Not in the boom's own batch: boatlooks.js lifts the awning over whatever
// lies above the boom in its pivot. The sloop, which has no extra ropes, goes without one.)
export function liftRope(R, K, m, a, rx = 0) {   // rx: how far the boom is topped up (rad)
  const L = K.BOOM_LEN * m.s - 0.1;
  R.seg(-L * Math.sin(a), m.y + 0.05 + L * Math.sin(rx), m.z - L * Math.cos(a), 0, m.top - 0.3 * m.sy, m.z - 0.05, RIGGING.lift);
}

// ───────────────────────────── Gaff masts ─────────────────────────────
// In gaff mast m's own frame (ship.js mastFrame: y up the mast from the gooseneck; D under that xform): the throat and peak
// halyards' blocks under the masthead, their falls down either side of the mast to the pins of the spider band, and a
// coil hung on four of its pins. P: ship.js gaffPlan(G)[i]; yBand: the spider band's height, rBand the mast's radius there.
export function gaffRunning(D, K, m, P, yBand, rBand) {
  const { C } = K, rH = P.rH, rf = RIGGING.fall;
  const blocks = [[P.cap - 0.14, 1], [m.hounds + 0.22, -1]];   // [height, side of the mast its fall comes down]: the throat halyard's, the peak halyard's (ship.js mkGaffBoom: b.blocks)
  for (const [y, sx] of blocks) {
    const z = -rH * 0.95 - 0.035;
    D.box(0.05, 0.12, 0.05, C.dark, 0, y - 0.04, z);   // the block's shell
    D.rod(V(0, y + 0.02, z + 0.01), V(0, y + 0.08, -rH * 0.6), 0.012, 0.012, C.dark, 4);   // its iron strop to the mast band
    const s = V(sx * (rH + 0.075), m.hounds - 0.45, 0.0), f = V(sx * (rBand + 0.06), yBand + 0.12, 0.0);
    D.rod(V(sx * 0.02, y - 0.1, z), s, rf, rf, C.rope, 3); D.rod(s, f, rf, rf, C.rope, 3);
  }
  for (const k of [0, 1, 4, 5]) {   // coils on the band's pins (ship.js buildGaffMast: six pins, (k + 0.5) * 60 degrees round from forward)
    const a = (k + 0.5) * Math.PI / 3, r = rBand + 0.072, sa = Math.sin(a), ca = Math.cos(a);
    coil(D, V(r * sa, yBand - 0.1, r * ca), a, C.rope, 0.9);
    D.rod(V((rBand + 0.035) * sa, yBand + 0.09, (rBand + 0.035) * ca), V(r * sa, yBand - 0.02, r * ca), 0.008, 0.008, C.rope, 3);   // the turn over the pin it hangs from
  }
}
// Coils hung on a sheer pole across a gaff mast's shrouds (boat frame): ups, the pole's points on the three shrouds; sx the side.
export function poleCoils(D, K, ups, sx) {
  for (const u of [0.5, 1.5]) {
    const a = u < 1 ? ups[0].clone().lerp(ups[1], u) : ups[1].clone().lerp(ups[2], u - 1);
    coil(D, V(a.x + sx * 0.02, a.y - 0.095, a.z), Math.PI / 2, K.C.rope, 0.85);
  }
}
// The topping lift of a gaff boom: its shackle at the boom's end (B: the boom's batch, in its pivot's frame, ship.js
// buildGaffBoom: the mast is the y axis, the boom along -z), and the lift itself drawn each frame with the ropes (gaffLiftRope,
// M the pivot's frame in the boat's): from the shackle up to the masthead, to starboard of the cloth. (Kept out of the boom's
// batch: boatlooks.js raises the awning over whatever lies above the boom in its pivot.)
const liftEnd = (m, GS) => { const bt = m.rake + GS, l = m.boom - 0.12; return [l * Math.sin(bt) + 0.07 * Math.cos(bt), -l * Math.cos(bt) + 0.07 * Math.sin(bt)]; };
export function gaffLift(B, K, m, GS) {
  const [y, z] = liftEnd(m, GS); B.box(0.03, 0.05, 0.03, K.C.dark, 0.05, y - 0.01, z);
}
const lA = V(0, 0, 0), lB = V(0, 0, 0);
export function gaffLiftRope(R, K, m, GS, M) {
  const [y, z] = liftEnd(m, GS);
  lA.set(0.05, y, z).applyMatrix4(M); lB.set(0.07, m.hounds + 0.38, -K.gaffMastR(m, m.hounds) * 0.9).applyMatrix4(M);
  R.seg(lA.x, lA.y, lA.z, lB.x, lB.y, lB.z, RIGGING.lift);
}
// Mast hoops on a gaff luff, drawn each frame with the boat's ropes (R: ship.js makeRopes), from the tack (A) to the throat
// (T), both in the sail's pivot frame (whose y axis is the mast), M the pivot's frame in the boat's. Spread up the luff at
// full hoist, they gather at the boom as the sail comes down.
const hA = V(0, 0, 0), hB = V(0, 0, 0);
export function hoopCount(m) { return m.lug || m.junk || m.square ? 0 : Math.max(3, Math.round(m.luff / RIGGING.hoopGap)); }
export function hoops(R, K, m, A, T, M) {
  const n = hoopCount(m), S = RIGGING.hoopSides; if (!n) return;
  for (let k = 0; k < n; k++) {
    const y = lerp(A.y + 0.12, T.y - 0.06, k / (n - 1)), r = K.gaffMastR(m, y) + RIGGING.hoopOff;
    hA.set(0, y, r).applyMatrix4(M);
    for (let j = 1; j <= S; j++) {
      const a = j / S * Math.PI * 2;
      hB.set(r * Math.sin(a), y, r * Math.cos(a)).applyMatrix4(M);
      R.seg(hA.x, hA.y, hA.z, hB.x, hB.y, hB.z, RIGGING.hoopR); hA.copy(hB);
    }
  }
}
export const hoopSegs = (G) => G.masts.reduce((s, m) => s + hoopCount(m) * RIGGING.hoopSides + (m.lug || m.junk || m.square ? 0 : 1), 0);   // (and the gaff lifts)

// ───────────────────────────── The ensign's halyard ─────────────────────────────
// The ensign flies from a flag halyard on the backstay (Bermudan keelboats): the halyard runs from a block on the backstay
// over the flag down to its head, on from its foot along the backstay to where the backstay splits, and down the starboard
// leg to the rail. head, split: the backstay's ends; foot: the starboard leg's foot; E: the ensign's luff (its middle), eh
// half its hoist. Tag the batch 'backstay' first (the halyard lies along it).
export function ensignHalyard(B, K, head, split, foot, E, eh) {
  const { C } = K, d = head.clone().sub(split), at = (y) => split.clone().addScaledVector(d, clamp((y - split.y) / d.y, 0, 1)), r = 0.006, ox = 0.022;
  const off = (p) => V(p.x + ox, p.y, p.z);
  const top = off(at(E.y + eh + RIGGING.flagUp)), low = off(at(E.y - eh - RIGGING.flagUp)), sp = off(split);
  B.rod(V(E.x, E.y + eh, E.z), top, r, r, C.rope, 3); B.box(0.03, 0.06, 0.03, C.dark, top.x, top.y, top.z);   // up to its block
  B.rod(V(E.x, E.y - eh, E.z), low, r, r, C.rope, 3);
  if (low.y > sp.y + 0.05) B.rod(low, sp, r, r, C.rope, 3);
  const f = V(foot.x - Math.sign(foot.x || 1) * 0.03, foot.y + 0.06, foot.z + 0.04);
  B.rod(low.y > sp.y + 0.05 ? sp : low, f, r, r, C.rope, 3);
}

// ───────────────────────────── Lanterns on brackets ─────────────────────────────
// An iron bracket from the mast out to a lantern's bail: an arm from the mast's face over the lantern and a brace under it.
// mz: the mast's axis z at that height, rm its radius; p: the lantern's middle; top: the top of its cap.
export function lanternBracket(B, K, mz, rm, p, top) {
  const { C } = K, dx = p.x, dz = p.z - mz, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, ya = top + 0.1;
  B.rod(V(ux * rm * 0.9, ya, mz + uz * rm * 0.9), V(p.x, ya, p.z), 0.011, 0.011, C.metal, 4, true);    // the arm
  B.rod(V(ux * rm * 0.9, ya - 0.24, mz + uz * rm * 0.9), V(lerp(0, p.x, 0.62), ya, lerp(mz, p.z, 0.62)), 0.008, 0.008, C.metal, 3);   // its brace
  B.rod(V(p.x, ya + 0.01, p.z), V(p.x, top - 0.01, p.z), 0.007, 0.007, C.metal, 3);   // the bail
}

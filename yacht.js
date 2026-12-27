// Tidewright: the racing yacht (docs/BOATS.md section 1, Phase 6 fleet wave 2): a 12 m classic racing yacht of the
// game's era. A long, narrow, low hull with long overhangs (a spoon bow and a counter stern), a long lead keel with a
// cut-away forefoot and the rudder hung on its sternpost, a flush deck with a small varnished doghouse over the
// companionway, a butterfly skylight and two cowl vents, a tall Bermudan mainsail on a long boom and a big jib from
// the stem head, its clew just short of the mast (not overlapping: see RIG_ENTRY).
//
// ship.js owns every boat (RIG, refitBoatModel, drawExtraRig) and calls in here through small hooks, as it does for
// fleet.js: K is ship.js's KIT (V, C, the hull functions of the lines in use, makeBatch, hullFlag, dk, bul). Her rig,
// cockpit, houses and the upgrade parts are ship.js's own; this file draws her hull, keel, rudder and deck gear.
// shipyard.js takes her tier entry (TIER) and sails her with ocean.js through boat.tune and the sail plan, as every boat.
// Boat space: +z bow, +x port, y up, waterline y = 0. Her tier number is never written: shipyard.js tierOf('yacht').
//
// Her spinnaker is spinnaker.js: it sets and comes down by itself off the wind. Its pole lies in chocks on deck and the sail is
// in its bag on the foredeck (racingGear) until then; spinnaker.js moves the vertices tagged 'yachtpole' and 'yachtbag'.
import * as THREE from 'three';

const { clamp, lerp } = THREE.MathUtils;

// ───────────────────────────── Numbers (one table, for tuning) ─────────────────────────────
export const YACHT = {
  // Her lines (ship.js reads them as any hull's): eight stations from the transom (z -3.3) to the stem head (L m on deck),
  // half breadth, sheer and keel (the bottom of the canoe body) at each, and the section power (above 1 a hollow
  // wineglass section, below 1 a full round one: halfBreadth = beam * ((y - keel) / (sheer - keel)) ^ power).
  L: 12.0,
  B: [0.90, 1.16, 1.36, 1.44, 1.24, 0.76, 0.33, 0.02],
  S: [0.90, 0.87, 0.87, 0.91, 1.03, 1.18, 1.31, 1.40],   // (0.14 to 0.17 higher than she was built: she put her rail under whenever she was sailed hard)
  K: [0.3, -0.05, -0.5, -0.6, -0.46, -0.1, 0.42, 1.06],   // (her bow overhangs the water by about 1.7 m, her counter by about 1.1 m: its run is full enough to stay in the sea in a swell)
  P: [0.62, 0.72, 0.78, 0.8, 0.84, 0.92, 1.0, 1.0],
  bul: 0.2,                   // m: her low bulwark round a flush deck (it was a 7 cm toe rail; the deck itself is 1 to 4 cm higher)
  // The keel: a long lead keel faired into the canoe body. Its leading edge sweeps down and aft from the forefoot (z0 at the
  // hull) to its forward foot (z1), its bottom runs aft to the sternpost (z2), deepest aft; t: half its thickness.
  keel: { z0: 5.0, z1: 1.9, z2: -1.5, y1: -1.92, y2: -1.98, t: 0.15, rows: 7, cols: 16 },
  // The rudder, hung on the sternpost: its stock (boat frame), the blade's chord at the top and the foot, its foot.
  rudder: { z: -1.52, chord: 0.62, foot: 0.42, y1: -1.9, t: 0.05 },
  shoe: 0.12,                 // m: the lead shoe of the basic ballast part, under the keel's bottom
  deep: 0.26,                 // m: how much deeper the deep keel is
  bulb: { r: 0.2, len: 2.4 }, // the bulb keel's lead bulb: radius and length (m)
  skylight: { z: 1.62, w: 0.36, len: 0.62 },   // the butterfly skylight between the doghouse and the mast: centre, half width, length
  vents: { z: 4.95, x: 0.4 }, // the two cowl vents forward of the mast
  cove: '#d9b55a',            // the gilt cove line under her sheer
  bronze: '#b17b3d',
};

// Her place in ship.js's RIG (no tier number: ship.js gives each entry its index). yacht: true selects this file's hull,
// keel, rudder and deck gear. like: the tier whose size tables (name plate, ensign, grill, rod holders) her fittings follow.
// One mast (z, gooseneck y, the sloop's rig scaled by s across and sy up: a tall, narrow mainsail on a long boom), one big
// headsail from the stem head: a big jib whose clew falls just short of the mast (headGap 0.15; an overlapping genoa, headGap < 0,
// fouls her shrouds and spreaders on the shared headsail sheeting, tests/ship/clip-node.mjs). houses: the varnished
// doghouse over the companionway (the cabin is below it and forward of it, under her flush deck), a fore hatch.
export const RIG_ENTRY = {
  id: 'yacht', L: YACHT.L, beamK: 1.2, bul: YACHT.bul, rise: 0, keelK: 1.15, sprit: 0, yacht: true, like: 1, noBurgee: false,
  masts: [{ z: 3.45, y: 2.3, s: 1.5, sy: 1.95, name: 'Mainsail' }], heads: ['Jib'], headGap: 0.15,
  houses: [{ z0: -0.45, z1: 0.62, w: 0.5, h: 0.4, door: true, doorH: 0.3, varnish: true, roofDark: true, flueZ: 2.2 },   // (flueZ: the cabin stove's pipe comes up through the deck over the galley, forward of the doghouse)
    { z0: 5.55, z1: 6.05, w: 0.3, h: 0.1, low: true }],
  cabin: 0, plateY: 0.7, plateK: 0.94, lampZ: 8.8, fenders: [-1.2, 2.6, 5.2],
  // lampZ: the bow lantern hangs just ahead of her stem (bow 8.7) from the arm of a bronze light post on the stem head (lampY), above any figurehead
  bundleK: Math.sqrt(1 / 1.5),   // her furled or reefed main: its cloth lies along a boom 1.5 times the sloop's, so the roll is that much thinner
  backX: 0.15,   // the backstay's legs come down close either side of the tiller's head, inboard of the rods
  rods: [0.25, 0.13], grillX: 0.22, sonarZ: -1.0,   // (sonarZ: the transducer forward of the rudder, under her canoe body)   // rod holders on her narrow counter (inboard from the side, apart); the grill off the centre line, clear of the tiller
  // no swim platform: her counter stands too high above the water to hang one from
  parts: ['keel', 'rudder', 'copper', 'winch', 'vane', 'rods', 'lights', 'signal', 'bunk', 'sonar', 'livewell', 'icebox'],
};

// Her entry in shipyard.js TIERS. Measured by tests/yard/polars.mjs --tier=<tierOf('yacht')> and tests/fleet/yacht.mjs.
// tune (ocean.js boat.tune): a long, light, narrow hull that is quick (hull, acc), points higher than any boat (point),
// heels a lot (heel; gale at the sloop's 0, which is faster to windward in 11 m/s than -1). Under full sail on a beam reach in
// 11 m/s a strong cat's-paw lays her past the broach angle and she rounds up (the cutter does the same with her heel); her
// third reef stops it. She is knocked about by a breaking sea (knock), answers the helm at
// once and turns quickly for her length (turn, turnLag, flow), and her deep keel holds her up to windward (lee).
// polar: her drive by apparent wind angle (shipyard.js createSailPlan): the best of all close-hauled, less with the wind free.
export const TIER = { id: 'yacht', name: 'Racing yacht', price: 11000, crew: 3, holdK: 1.2, lengthM: 12,
  text: 'A 12 metre racing yacht: a long, low hull with long overhangs, a deep lead keel, a flush deck and a tall mainsail on a long boom and a big jib. She is the fastest boat to windward and in light air, and points higher than any other. She heels a long way, is quick and lively on the helm, and has a small hold and a little cabin.',
  tune: { hull: 1.54, acc: 1.25, turn: 1.12, turnLag: 1.25, flow: 2.0, heel: 1.05, lee: 0.5, knock: 1.15, gale: 0, point: 0.1, ground: 1.0 },
  K: 1.12, polar: { close: 1.25, free: 0.66, run: 0.08 },
  stats: { speed: 11.7, turn: 6.7, accel: 6.6, heel: 15 } };

/** Her lines for ship.js (as makeLines returns them). */
export function lines() {
  const k = YACHT.L / 7, Z = [-3.3, -2.6, -1.5, 0, 1.4, 2.5, 3.2, 3.7].map((z) => -3.3 + (z + 3.3) * k);
  return { Z, B: YACHT.B.slice(), S: YACHT.S.slice(), K: YACHT.K.slice(), P: YACHT.P.slice(), stern: -3.3, bow: Z[7], bul: YACHT.bul,
    map: (z) => -3.3 + (z + 3.3) / k, k, dk: Math.sqrt(k) };
}

// ───────────────────────────── The hull ─────────────────────────────
const CAP_IN = 0.075, CAP_UP = 0.022;   // the toe rail's top: this far (times dk) inboard of the sheer and above it (ship.js railTable puts the rail's top at
// 0.015 dk; the awning's guys, boatlooks.js, are made fast a hand's breadth inboard of that, and bear on it)
// Drawn as ship.js draws the larger hulls (the same station spacing and bands, hullFlag for varnish and sheathing), but
// her bands are measured from the water, not from her keel: the counter and the spoon bow stand clear of the sea, so
// there the bottom paint and the boot top end where the hull does and the topsides run down to the keel line. A gilt
// cove line under the sheer in place of a wale, a varnished transom, a low toe rail on a covering board, a planked deck.
export function* buildHull(B, G, K, due = () => false) {   // (in parts: it yields wherever due() says the time is up: ship.js slice)
  const { V, C } = K, HL = G.lines, dk = K.dk, sub = Math.max(3, Math.round(3 * HL.k)), zs = [];
  for (let i = 0; i < HL.Z.length - 1; i++) for (let s = 0; s < sub; s++) zs.push(lerp(HL.Z[i], HL.Z[i + 1], s / sub));
  zs.push(HL.Z[HL.Z.length - 1]);
  const WL = 0.05, BOOT = 0.13;
  const rowY = (z) => {
    const k = K.keelAt(z), s = K.sheerAt(z), wl = clamp(WL, k, s), bt = clamp(BOOT, wl, s), c0 = Math.max(bt, s - 0.235), c1 = Math.max(c0, s - 0.2);   // (the cove line runs at the deck's edge)
    const r = [k, lerp(k, wl, 0.22), lerp(k, wl, 0.45), lerp(k, wl, 0.66), lerp(k, wl, 0.85), wl, bt, lerp(bt, c0, 0.34), lerp(bt, c0, 0.68), c0, c1, Math.max(c1, s - 0.04), s];
    for (let i = 1; i < r.length; i++) r[i] = Math.max(r[i], r[i - 1]);
    return r;
  };
  const NR = 13, COVE = 9;
  const band = [C.bottom, C.bottom, C.bottom, C.bottom, C.bottom, C.boot, C.hull, C.hull, C.hull, YACHT.cove, C.hull, C.hull];
  const pt = zs.map((z) => rowY(z).map((y) => V(K.halfBreadth(z, y), y, z)));
  const nor = pt.map((row, i) => row.map((p, r) => {
    const a = pt[Math.max(0, i - 1)][r], b = pt[Math.min(zs.length - 1, i + 1)][r];
    let c = row[Math.max(0, r - 1)], d = row[Math.min(NR - 1, r + 1)];
    for (let q = r - 1; q >= 0 && c.distanceToSquared(d) < 1e-8; q--) c = row[q];   // (rows that run together on the overhangs)
    for (let q = r + 1; q < NR && c.distanceToSquared(d) < 1e-8; q++) d = row[q];
    const n = new THREE.Vector3().subVectors(d, c).cross(new THREE.Vector3().subVectors(b, a));
    if (n.lengthSq() < 1e-10) n.set(1, -0.3, 0.2);
    return n.normalize();
  }));
  const midS = K.sheerAt(0.5 * (HL.stern + HL.bow)), nPl = Math.max(4, Math.round((midS - 0.2) / (0.15 * dk)));
  const strake = (i, r) => { const ys = rowY(zs[i]), boot = ys[6], s = ys[NR - 1]; return r < 6 ? 0 : -(1 + nPl * clamp((pt[i][r].y - boot) / Math.max(1e-3, s - boot), 0, 1)); };
  const mir = (p) => V(-p.x, p.y, p.z);
  B.tag('hull'); if (due()) yield;
  for (let i = 0; i < zs.length - 1; i++) for (let r = 0; r < NR - 1; r++) {
    if (!r && due()) yield;
    const a = pt[i][r], b = pt[i][r + 1], c = pt[i + 1][r + 1], d = pt[i + 1][r];
    if (a.distanceToSquared(b) < 1e-9 && c.distanceToSquared(d) < 1e-9) continue;   // a band that is not there at this station
    const na = nor[i][r], nb = nor[i][r + 1], nc = nor[i + 1][r + 1], nd = nor[i + 1][r];
    const q = K.hullFlag(r < 5 ? 'bottom' : r > 5 && r !== COVE ? 'top' : '', r < 6 ? 0 : [strake(i, r), strake(i, r + 1), strake(i + 1, r + 1), strake(i + 1, r)]);
    B.quad(a, b, c, d, band[r], na, nb, nc, nd, q);
    B.quad(mir(a), mir(b), mir(c), mir(d), band[r], mir(na), mir(nb), mir(nc), mir(nd), q);
  }
  // The transom: varnished, raked, with a moulding round its edge.
  const back = V(0, 0.25, -1).normalize();
  for (let r = 0; r < NR - 1; r++) if (pt[0][r].distanceToSquared(pt[0][r + 1]) > 1e-9) B.quad(pt[0][r], pt[0][r + 1], mir(pt[0][r + 1]), mir(pt[0][r]), r < 6 ? band[r] : C.trim, back, back, back, back);
  for (let r = 6; r < NR - 1; r++) for (const sx of [1, -1]) { const a = pt[0][r], b = pt[0][r + 1]; if (a.distanceToSquared(b) > 1e-6) B.rod(V(sx * a.x, a.y, a.z - 0.01), V(sx * b.x, b.y, b.z - 0.01), 0.02 * dk, 0.02 * dk, C.margin, 4); }
  { const a = pt[0][NR - 1]; B.rod(V(a.x, a.y, a.z - 0.01), V(-a.x, a.y, a.z - 0.01), 0.02 * dk, 0.02 * dk, C.margin, 4); }
  // Deck, covering board and the toe rail.
  const upN = V(0, 1, 0);
  for (let i = 0; i < zs.length - 1; i++) {
    if (due()) yield;
    const col = (z) => { const e = K.deckEdge(z), m = Math.min(0.12 * dk, e * 0.5), y = K.sheerAt(z) - HL.bul; return [V(e, y, z), V(e - m, y, z), V(0, y, z), V(m - e, y, z), V(-e, y, z)]; };
    const a = col(zs[i]), b = col(zs[i + 1]);
    B.tag('deck');
    for (let k = 0; k < 4; k++) B.quad(a[k], b[k], b[k + 1], a[k + 1], k === 0 || k === 3 ? C.margin : C.deck, upN, upN, upN, upN, dk);
    B.tag('cap');
    for (const sx of [1, -1]) {
      const cap = (z) => { const bm = K.beamAt(z), s = K.sheerAt(z) + CAP_UP * dk; return [V(sx * (bm + 0.02 * dk), s - 0.04 * dk, z), V(sx * (bm + 0.02 * dk), s, z), V(sx * Math.max(0, bm - CAP_IN * dk), s, z), V(sx * Math.max(0, bm - CAP_IN * dk), s - 0.035 * dk, z)]; };
      const p = cap(zs[i]), n = cap(zs[i + 1]), outN = V(sx, 0, 0), inN = V(-sx, 0, 0);
      B.quad(p[0], n[0], n[1], p[1], C.trim, outN, outN, outN, outN);
      B.quad(p[1], n[1], n[2], p[2], C.trim, upN, upN, upN, upN);
      B.quad(p[2], n[2], n[3], p[3], C.trim, inN, inN, inN, inN);
    }
    B.tag('bulwark');
    for (const sx of [1, -1]) {
      const iw = (z) => { const bm = K.beamAt(z), s = K.sheerAt(z); return [V(sx * K.deckEdge(z), s - HL.bul, z), V(sx * Math.max(0, bm - CAP_IN * dk), s - 0.025 * dk, z)]; };
      const p = iw(zs[i]), n = iw(zs[i + 1]), inN = V(-sx, 0.15, 0).normalize();
      B.quad(p[0], n[0], n[1], p[1], C.bul || C.hull, inN, inN, inN, inN);   // (cream, or painted as her topsides, under a varnished cap)
    }
  }
  if (due()) yield;
  buildKeel(B, G, K);
}

// A faired foil standing in the centre plane, drawn as a grid of rows (top to foot) and columns (leading to trailing edge):
// at(u, v, out) puts the centre-plane point of chord fraction u, depth fraction v in out (x = 0); half(u, v) is its half
// thickness there. Both faces, the foot (a rounded edge) and the edges. flag(r): the aDeck flag of row r (the sheathing).
function foil(B, K, rows, cols, at, half, color, flag = () => 0) {
  const { V } = K, P = [], T = [];
  for (let r = 0; r <= rows; r++) { const pr = [], tr = []; for (let c = 0; c <= cols; c++) { const p = at(c / cols, r / rows, V(0, 0, 0)); pr.push(p); tr.push(half(c / cols, r / rows)); } P.push(pr); T.push(tr); }
  const n = (r, c, sx) => {   // the face normal at a grid point, from the thickness's slope along the chord and down
    const a = P[r][Math.max(0, c - 1)], b = P[r][Math.min(cols, c + 1)], u = P[Math.max(0, r - 1)][c], d = P[Math.min(rows, r + 1)][c];
    const dz = b.z - a.z, dyy = d.y - u.y;
    const dtz = Math.abs(dz) > 1e-4 ? (T[r][Math.min(cols, c + 1)] - T[r][Math.max(0, c - 1)]) / dz : 0, dty = Math.abs(dyy) > 1e-4 ? (T[Math.min(rows, r + 1)][c] - T[Math.max(0, r - 1)][c]) / dyy : 0;
    return V(sx, -dty, -dtz).normalize();
  };
  for (const sx of [1, -1]) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const q = (rr, cc) => V(sx * T[rr][cc], P[rr][cc].y, P[rr][cc].z);
    B.quad(q(r, c), q(r + 1, c), q(r + 1, c + 1), q(r, c + 1), color, n(r, c, sx), n(r + 1, c, sx), n(r + 1, c + 1, sx), n(r, c + 1, sx), flag(r));
  }
  // the foot: the two faces meet under a rounded edge
  for (let c = 0; c < cols; c++) {
    const p0 = P[rows][c], p1 = P[rows][c + 1], t0 = T[rows][c], t1 = T[rows][c + 1], dn = V(0, -1, 0);
    const m0 = V(0, p0.y - t0 * 0.7, p0.z), m1 = V(0, p1.y - t1 * 0.7, p1.z);
    for (const sx of [1, -1]) B.quad(V(sx * t0, p0.y, p0.z), m0, m1, V(sx * t1, p1.y, p1.z), color, V(sx, -1, 0).normalize(), dn, dn, V(sx, -1, 0).normalize(), flag(rows));
  }
  // the leading and trailing edges
  for (const c of [0, cols]) for (let r = 0; r < rows; r++) {
    const a = P[r][c], b = P[r + 1][c], o = V(0, 0, c ? -1 : 1);
    B.quad(V(T[r][c], a.y, a.z), V(T[r + 1][c], b.y, b.z), V(-T[r + 1][c], b.y, b.z), V(-T[r][c], a.y, a.z), color, o, o, o, o, flag(r));
  }
}
// Where the keel stands: the centre-plane point at chord u (0 the leading edge, 1 the sternpost), depth v (0 at the hull).
function keelAt(K, u, v, out, deep = 0) {
  const k = YACHT.keel, zl = lerp(k.z0, k.z1, Math.pow(v, 0.62)), z = lerp(zl, k.z2, u);
  const top = K.keelAt(z) + 0.06, foot = lerp(k.y1, k.y2, clamp((k.z1 - z) / (k.z1 - k.z2), 0, 1)) - deep;
  return out.set(0, lerp(top, foot, v), z);
}
// Half the keel's thickness: fullest a third of the way aft, fined to a narrow edge fore and aft, a little thinner at the foot.
const keelHalf = (u, v) => YACHT.keel.t * (0.12 + 0.88 * Math.sqrt(u) * (1 - u) / 0.385) * (1 - 0.25 * v);
function buildKeel(B, G, K) {
  const k = YACHT.keel;
  B.tag('keel');
  foil(B, K, k.rows, k.cols, (u, v, o) => keelAt(K, u, v, o), keelHalf, K.C.bottom, () => K.hullFlag('bottom'));
}
// The depth of her keel's foot at z (boat frame), and its half thickness there.
export function keelFoot(z, deep = 0) { const k = YACHT.keel; return lerp(k.y1, k.y2, clamp((k.z1 - z) / (k.z1 - k.z2), 0, 1)) - deep; }

/** The keel and ballast part (shipyard.js keel), lv 1 to 3: a lead shoe along the keel's foot; the deep keel, a deeper
 *  fin of keel under it; the bulb keel, a faired lead bulb at its foot. ship.js calls it from both its part builders:
 *  base (the basic part, buildUpgradeParts) draws the shoe, else (buildPartTiers) the deep keel and the bulb. */
export function keelPart(B, D, G, K, lv, base) {
  if (!lv) return;
  const { V, C } = K, k = YACHT.keel, LEAD = '#6d7780';
  B.tag('keel'); D.tag('keel');
  const za = k.z2 + 0.25, zb = k.z1 - 0.15, n = 10;
  if (base) {   // the lead shoe: a slab of lead under the foot, bolted through (the bolt heads on its flanks are near only)
    for (let i = 0; i < n; i++) { const z0 = lerp(za, zb, i / n), z1 = lerp(za, zb, (i + 1) / n), zm = (z0 + z1) / 2, y = keelFoot(zm) - YACHT.shoe / 2 - 0.02, t = keelHalf(clamp((k.z1 - zm) / (k.z1 - k.z2), 0, 1), 1) + 0.012;
      B.box(2 * t, YACHT.shoe + 0.05, z1 - z0 + 0.004, LEAD, 0, y + 0.02, zm, Math.atan((keelFoot(z1) - keelFoot(z0)) / (z1 - z0)), 0, 0);
      for (const sx of [1, -1]) D.geo(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 6), YACHT.bronze, D.at(sx * (t + 0.005), y + 0.01, zm, 0, 0, Math.PI / 2)); }
    return;
  }
  if (lv < 2) return;
  const deep = YACHT.deep, ex = YACHT.shoe + 0.01;
  // the deeper keel: a fin of keel under the old foot, faired fore and aft, painted with the bottom (sheathed with it)
  foil(B, K, 3, 12, (u, v, o) => { const z = lerp(zb - 0.1, za - 0.1, u), y0 = keelFoot(z) + 0.04; return o.set(0, lerp(y0, keelFoot(z, deep + ex), v), z); },
    (u, v) => keelHalf(clamp(0.08 + 0.84 * u, 0, 1), 1) * (0.25 + 0.75 * Math.sin(Math.PI * clamp(u * 1.08 - 0.04, 0, 1))) + 0.01, C.bottom, () => K.hullFlag('bottom'));
  if (lv > 2) {   // the bulb: a faired lead torpedo at the foot of the deep keel, its fullest a little forward of its middle
    const r = YACHT.bulb.r, L = YACHT.bulb.len, zc = lerp(za, zb, 0.52), y = keelFoot(zc, deep + ex) - r * 0.55;
    B.geo(new THREE.SphereGeometry(1, 14, 9), LEAD, B.at(0, y, zc, Math.atan((keelFoot(zc + 1) - keelFoot(zc - 1)) / 2), 0, 0, r, r * 0.86, L / 2));
    for (const sx of [1, -1]) B.box(0.012, 0.09, 0.5, LEAD, sx * r * 0.55, y - 0.02, zc - L / 2 + 0.3, 0, sx * 0.04, 0);   // a little winglet of a fin aft on each side
  }
}

// ───────────────────────────── The rudder ─────────────────────────────
// Hung on the sternpost at the after end of the keel, under her counter: a pivot in the boat frame at YACHT.rudder.z, turned
// with the tiller (ship.js drawExtraRig turns X.rudders). lv: the rudder part's level: 1 a wider blade, 2 bronze straps
// and an end plate, 3 a fuller blade with a wide bronze end plate (and the tiller extension, drawn in the tiller's frame TB).
// Returns [pivot] with .triangles. add(o): puts o on the boat.
export function buildRudder(G, K, material, add, lv, TB) {
  const { V, C } = K, R = YACHT.rudder, B = K.makeBatch(), wide = [1, 1.2, 1.25, 1.35][lv] || 1;
  const save = { z: R.z };
  const top = K.keelAt(R.z) + 0.04, c0 = R.chord * wide, c1 = R.foot * wide * (lv > 2 ? 1.18 : 1);
  B.tag('yachtrudder');
  foil(B, K, 6, 8, (u, v, o) => { const ch = lerp(c0, c1, v), y = lerp(top, R.y1, v); return o.set(0, y, -0.03 - u * ch + (lv > 2 ? 0.04 * Math.sin(Math.PI * v) * u : 0)); },
    (u, v) => R.t * (0.25 + 0.75 * Math.sqrt(clamp(u * 1.2, 0, 1)) * (1 - 0.7 * u)) * (1 - 0.3 * v) + 0.008, C.bottom, () => K.hullFlag('bottom'));
  B.rod(V(0, top - 0.1, 0), V(0, top + 0.5, 0), 0.035, 0.035, YACHT.bronze, 6);   // the stock up into her counter
  if (lv > 1) {   // bronze straps round the blade at its pintles
    for (const v of [0.12, 0.45, 0.78]) { const y = lerp(top, R.y1, v), ch = lerp(c0, c1, v); B.box(2 * R.t + 0.035, 0.045, Math.min(0.3, ch * 0.55), YACHT.bronze, 0, y, -0.03 - Math.min(0.3, ch * 0.55) / 2 + 0.03); }
    const w = lv > 2 ? 0.34 : 0.2;   // the end plate under the foot
    B.box(w, 0.035, c1 + (lv > 2 ? 0.16 : 0.06), lv > 2 ? YACHT.bronze : C.metal, 0, R.y1 - 0.03, -0.03 - c1 / 2);
  }
  if (lv > 2 && TB) { TB.rod(V(0, 0.112, 0.5), V(0, 0.136, 1.16), 0.013, 0.011, C.trim, 5, true); TB.geo(new THREE.SphereGeometry(0.022, 6, 4), C.brass, TB.at(0, 0.112, 0.5)); }   // the tiller extension, stowed along the tiller
  const p = new THREE.Group(), mesh = B.mesh(material); mesh.name = 'ship-rudder'; mesh.castShadow = false;
  p.position.set(0, 0, save.z); p.add(mesh); add(p);
  const out = [p]; out.triangles = B.triangles;
  return out;
}

// ───────────────────────────── Deck gear ─────────────────────────────
// B: always drawn, D: near only. Tags begin 'yacht' (tests/ship/clip.mjs). The stem head fitting the forestay comes down to,
// bronze fairleads at the bow and the quarters, a butterfly skylight, two cowl vents on varnished dorade boxes, deck prisms,
// a boom crutch stowed on the doghouse's after edge, and the bow lantern's iron on the stem head.
export function buildDeck(B, D, G, K, glass) {
  const { V, C } = K, dy = K.deckHeight, dk = K.dk, BR = YACHT.bronze;
  const tag = (n) => { B.tag('yacht' + n); D.tag('yacht' + n); };
  // the stem head: a bronze fitting over the stem with the forestay's tang, and a pair of fairleads either side
  tag('stem');
  { const z = G.bow - 0.12, y = K.sheerAt(z) + CAP_UP * dk;
    B.box(0.11, 0.05, 0.34, BR, 0, y + 0.02, z - 0.08); B.box(0.035, 0.12, 0.1, BR, 0, y + 0.09, z);
    // the bow light's post on the stem head and its arm out ahead of the stem (ship.js hangs the lantern's iron from the arm's end: lampY, lampZ)
    B.rod(V(0, y + 0.03, z + 0.04), V(0, y + 0.52, z + 0.04), 0.018, 0.016, BR, 6, true);
    B.box(0.035, 0.035, G.lampZ + 0.03 - (z + 0.02), BR, 0, y + 0.5, (G.lampZ + 0.03 + z + 0.02) / 2);
    for (const sx of [1, -1]) { const zc = G.bow - 0.75, x = sx * (K.beamAt(zc) - 0.06), yc = K.sheerAt(zc) + CAP_UP * dk;
      B.box(0.06, 0.06, 0.2, BR, x, yc + 0.03, zc); D.box(0.05, 0.03, 0.12, BR, x - sx * 0.03, yc + 0.075, zc); } }
  tag('chocks');
  for (const sx of [1, -1]) { const z = -2.85, x = sx * (K.beamAt(z) - 0.06), y = K.sheerAt(z) + CAP_UP * dk; B.box(0.06, 0.06, 0.18, BR, x, y + 0.03, z); D.box(0.05, 0.03, 0.1, BR, x - sx * 0.03, y + 0.075, z); }
  // the butterfly skylight: a varnished box, two glazed lids hinged on the middle, brass guard bars over each pane
  tag('sky');
  { const S = YACHT.skylight, y = dy(S.z), h = 0.2;
    B.box(2 * S.w, h, S.len, C.trim, 0, y + h / 2, S.z); B.box(2 * S.w + 0.04, 0.03, S.len + 0.04, C.trim, 0, y + 0.015, S.z);
    for (const sx of [1, -1]) {
      const lid = 0.17;   // the lids lean down from the ridge
      B.box(S.w + 0.01, 0.025, S.len + 0.02, C.trim, sx * S.w / 2, y + h + 0.04, S.z, 0, 0, -sx * lid);
      glass.push([sx * S.w / 2, y + h + 0.055, S.z, 9 + 0 * sx]);
      for (const dz of [-0.16, 0, 0.16]) D.rod(V(sx * 0.03, y + h + 0.09, S.z + dz), V(sx * (S.w - 0.02), y + h + 0.09 - (S.w - 0.05) * Math.tan(lid), S.z + dz), 0.007, 0.007, C.brass, 3);
    }
    B.box(0.05, 0.04, S.len + 0.03, C.trim, 0, y + h + 0.05, S.z); }
  // two cowl vents on varnished dorade boxes forward of the mast: a bronze cowl with a red mouth, turned aft
  tag('vents');
  { const Vn = YACHT.vents;
    for (const sx of [1, -1]) { const x = sx * Vn.x, z = Vn.z, y = dy(z);
      B.box(0.24, 0.17, 0.42, C.trim, x, y + 0.055, z);   // (let into the deck a little: the deck is cambered under it)
      B.rod(V(x, y + 0.13, z + 0.1), V(x, y + 0.36, z + 0.1), 0.045, 0.045, BR, 8);
      B.geo(new THREE.TorusGeometry(0.075, 0.045, 6, 10, Math.PI / 2), BR, B.at(x, y + 0.36, z + 0.025, 0, -Math.PI / 2, 0));   // the elbow: up from the pipe and over, aft
      B.geo(new THREE.CylinderGeometry(0.05, 0.1, 0.11, 10, 1, true), BR, B.at(x, y + 0.435, z - 0.03, Math.PI / 2, 0, 0));   // the cowl's bell, flaring aft from the elbow
      D.geo(new THREE.CircleGeometry(0.095, 10), '#c0392b', D.at(x, y + 0.435, z - 0.08, 0, Math.PI, 0)); } }
  // deck prisms: little glass lights let into the deck over the cabin (near only; lit from below at night)
  for (const [x, z] of [[0.62, 0.95], [-0.62, 0.95], [0.62, 2.35], [-0.62, 2.35]]) D.geo(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 8), '#d8e6ea', D.at(x, dy(z) + 0.004, z));
  // two bronze pads under the mainsheet horse's ends, down onto the doghouse's cambered roof (ship.js puts the horse at the roof's crown)
  B.tag('horse');
  { const h = G.houses[0], m = G.masts[0], z = K.horseZ(m), yr = dy((h.z0 + h.z1) / 2) + h.h + 0.085;
    for (const sx of [1, -1]) B.box(0.05, 0.09, 0.07, BR, sx * 0.29, yr - 0.035, z); }
  // the genoa sheet tracks: a bronze T track along each side deck abreast of the doghouse, its car with the lead block on it
  tag('tracks');
  for (const sx of [1, -1]) {
    const N = 4, z0 = -0.25, z1 = 0.95, at = (z) => V(sx * (K.deckEdge(z) - 0.3), dy(z) + 0.012, z);
    for (let k = 0; k < N; k++) D.rod(at(lerp(z0, z1, k / N)), at(lerp(z0, z1, (k + 1) / N)), 0.014, 0.014, BR, 4);
    const c = at(0.5); D.box(0.05, 0.035, 0.12, BR, c.x, c.y + 0.012, c.z); D.box(0.03, 0.07, 0.05, K.C.dark, c.x, c.y + 0.06, c.z);
  }
  racingGear(B, D, G, K);
  tag('spin');
  for (const sx of [1, -1]) { const z = 1.25, x = sx * (K.beamAt(z) - 0.05), y = K.sheerAt(z) + CAP_UP * dk; D.box(0.07, 0.03, 0.16, BR, x, y + 0.01, z); D.box(0.035, 0.08, 0.07, C.dark, x, y + 0.055, z); }
  // the boom crutch, stowed upright in its socket at the doghouse's after edge to starboard
  tag('crutch');
  { const h = G.houses[0], x = -h.w * 0.89 + 0.06, z = h.z0 + 0.12, y = dy(z);
    B.rod(V(x, y, z - 0.02), V(x, y + 0.38, z - 0.02), 0.02, 0.018, C.trim, 5, true); B.box(0.05, 0.07, 0.04, BR, x, y + 0.03, z - 0.02); }
}
// Her racing deck hardware: the mainsheet traveller on the doghouse roof (a car on the horse, end stops, its control
// lines), the halyards led aft from turning blocks at the mast's foot along the deck to an organiser at the doghouse's fore
// face and on its roof to a bank of clutches each side, a halyard winch abaft each bank, foot chocks and winch-handle
// pockets in the cockpit, the spinnaker pole stowed in chocks on the starboard deck and the spinnaker in its bag forward.
// Tags: 'horse' (on the horse), 'yachtroof' (on the doghouse), 'yachtlines' (on the deck), 'cockpit', 'yachtpole', 'yachtbag'.
// 'yachtspin': the blocks on the rail abreast of the skylight that the spinnaker's sheet and guy run through (ship.js blocks).
const SPI = { pole: { a: [-0.74, 3.95], b: [-0.3, 7.55], r: 0.034 }, bag: { x: 0.42, z: 6.55, r: 0.2 } };
function racingGear(B, D, G, K) {
  const { V, C } = K, dy = K.deckHeight, BR = YACHT.bronze, h = G.houses[0], m = G.masts[0];
  const top = dy((h.z0 + h.z1) / 2) + h.h, wt = h.w * 0.89, rw = wt + 0.07, cr = rw * 0.45, tw = top + 0.025;
  const roofY = (x) => { const ax = Math.abs(x); return top + 0.02 + 0.065 * (ax <= cr ? 1 : Math.max(0, 1 - (ax - cr) / (rw - cr))); };
  const cyl = (T, r0, r1, hh, col, x, y, z) => T.geo(new THREE.CylinderGeometry(r1, r0, hh, 10), col, T.at(x, y, z));
  // the traveller car on the horse (ship.js: the bar's top at roofTop + 0.04), its end stops and the control lines between them
  { const z = K.horseZ(m), y = K.roofTop(G, z) + 0.04;
    B.tag('horse'); for (const sx of [1, -1]) B.box(0.025, 0.035, 0.09, C.dark, sx * 0.05, y + 0.0175, z);   // the car's cheeks either side of the sheet's block (ship.js)
    for (const sx of [1, -1]) B.box(0.03, 0.045, 0.07, BR, sx * 0.29, y + 0.02, z);
    D.tag('horse'); for (const sx of [1, -1]) { D.rod(V(sx * 0.065, y + 0.02, z + 0.025), V(sx * 0.275, y + 0.02, z + 0.025), 0.005, 0.005, C.rope, 3); D.box(0.04, 0.02, 0.03, C.dark, sx * 0.25, y + 0.03, z - 0.05); } }
  // the halyards: three a side from turning blocks at the mast's foot, along the deck outboard of the skylight, into an
  // organiser at the doghouse's fore face; on the roof they come out of a second organiser and run aft into the clutches
  const xs = [0.4, 0.44, 0.48], zc = 0.23, zw = -0.22, zo = h.z1 - 0.12 + 0.03;
  for (const sx of [1, -1]) {
    B.tag('yachtlines'); D.tag('yachtlines');
    const zt = m.z - 0.45; B.box(0.16, 0.06, 0.07, BR, sx * 0.2, dy(zt) + 0.03, zt);   // the turning blocks' plate at the mast's foot
    xs.forEach((x, k) => {
      const a = V(sx * (0.15 + 0.03 * k), dy(zt) + 0.04, zt - 0.04), b = V(sx * x, dy(2.6) + 0.012, 2.6), c = V(sx * x, dy(0.73) + 0.012, 0.73);
      D.rod(a, b, 0.0055, 0.0055, k === 1 ? C.stripe : C.rope, 3); D.rod(b, c, 0.0055, 0.0055, k === 1 ? C.stripe : C.rope, 3);
      cyl(D, 0.024, 0.024, 0.02, BR, sx * (0.15 + 0.03 * k), dy(zt) + 0.07, zt - 0.02);
    });
    B.tag('yachtroof');
    B.box(0.2, 0.07, 0.1, BR, sx * 0.44, dy(0.72) + 0.035, h.z1 + 0.05);   // the organiser at the fore face's foot
    D.tag('yachtroof');
    xs.forEach((x, k) => { const xr = sx * (0.335 + 0.05 * k), y = roofY(xr); D.rod(V(xr, y + 0.012, zo - 0.02), V(xr, y + 0.022, zc + 0.06), 0.0055, 0.0055, k === 1 ? C.stripe : C.rope, 3); });
    { const xr = sx * 0.385; B.box(0.17, 0.025, 0.06, BR, xr, roofY(xr) + 0.008, zo); }   // the roof organiser
    for (let k = 0; k < 3; k++) {   // the clutches: a body and its lever
      const xr = sx * (0.335 + 0.05 * k), y = roofY(xr); B.box(0.042, 0.05, 0.12, C.dark, xr, y + 0.02, zc); D.box(0.03, 0.014, 0.09, C.stripe, xr, y + 0.05, zc - 0.01, -0.25, 0, 0);
    }
    { const xr = sx * 0.4, y = roofY(xr);   // the halyard winch abaft the clutches
      cyl(B, 0.068, 0.064, 0.03, C.dark, xr, y + 0.008, zw); cyl(B, 0.055, 0.044, 0.08, C.metal, xr, y + 0.063, zw); cyl(B, 0.058, 0.058, 0.018, C.dark, xr, y + 0.112, zw); cyl(B, 0.048, 0.036, 0.02, C.metal, xr, y + 0.13, zw);
      D.rod(V(xr - sx * 0.05, y + 0.08, zw + 0.02), V(xr - sx * 0.02, y + 0.08, zc - 0.07), 0.005, 0.005, C.stripe, 3); }   // a halyard's tail from its clutch round the drum
  }
  // the cockpit: foot chocks across the sole for the crew when she heels, a winch-handle pocket inside each coaming
  B.tag('cockpit'); for (const z of [-1.25, -0.78]) B.box(1.0, 0.03, 0.045, C.trim, 0, dy(z) + 0.012 + 0.015, z);
  D.tag('cockpit'); for (const sx of [1, -1]) { D.box(0.03, 0.17, 0.1, C.dark, sx * 0.665, 0.66, -1.05); D.rod(V(sx * 0.66, 0.66, -1.05), V(sx * 0.66, 0.78, -1.05), 0.012, 0.012, C.metal, 5); }
  // the spinnaker pole, stowed in chocks along the starboard deck, its end fittings dark
  { const P = SPI.pole, a = V(P.a[0], dy(P.a[1]) + P.r + 0.04, P.a[1]), b = V(P.b[0], dy(P.b[1]) + P.r + 0.04, P.b[1]), d = b.clone().sub(a).normalize();
    B.tag('yachtpole'); B.rod(a, b, P.r, P.r, '#d4dade', 8, false);
    for (const [p, s] of [[a, -1], [b, 1]]) B.rod(p, p.clone().addScaledVector(d, s * 0.14), P.r + 0.006, P.r - 0.004, C.dark, 8, true);
    D.tag('yachtpole'); for (const u of [0.15, 0.5, 0.85]) { const c = a.clone().lerp(b, u); D.box(0.1, c.y - P.r - dy(c.z) + 0.02, 0.06, C.trim, c.x, (c.y - P.r + dy(c.z)) / 2 + 0.005, c.z, 0, Math.atan2(d.x, d.z), 0); } }
  // the spinnaker in its bag, lashed down on the port foredeck abreast of the fore hatch
  { const S = SPI.bag, y = dy(S.z);
    B.tag('yachtbag'); B.geo(new THREE.SphereGeometry(1, 10, 7), '#2f5f8f', B.at(S.x, y + S.r * 0.62, S.z, 0, 0.3, 0, S.r * 0.85, S.r * 0.75, S.r * 1.3));
    D.tag('yachtbag'); D.geo(new THREE.TorusGeometry(0.045, 0.012, 4, 10), C.rope, D.at(S.x, y + S.r * 1.36, S.z, Math.PI / 2, 0, 0));
    cyl(D, 0.05, 0.035, 0.05, '#2f5f8f', S.x, y + S.r * 1.36, S.z); }
}
/** The rail across her counter (ship.js, in place of a taffrail): a low varnished rail on the covering board, under the tiller's
 *  sweep, on three bronze chocks; the rod holders and the grill's clamp are made fast to it. */
export function sternRail(B, G, K, z, bx) {
  const { C } = K, y = K.sheerAt(z), BR = YACHT.bronze;
  B.tag('yachtrail');
  B.box(2 * bx + 0.04, 0.035, 0.07, C.trim, 0, y + 0.05, z);
  for (const x of [-bx * 0.8, 0, bx * 0.8]) B.box(0.05, 0.05, 0.06, BR, x, y + 0.02, z);
}
/** Where the bow lantern's iron is made fast: the height of the stem head at z (ship.js spritAt). */
export const lampY = (G, K, z) => K.sheerAt(G.bow - 0.12) + CAP_UP * K.dk + 0.52;   // (ship.js: the lantern's iron comes up to 0.02 under this, at the light post's arm)

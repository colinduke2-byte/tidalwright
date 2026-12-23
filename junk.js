// Tidewright: the junk-rigged trader (docs/BOATS.md, Phase 6 fleet wave 2). Everything that is hers alone.
// ship.js owns every boat (RIG, refitBoatModel, drawExtraRig) and calls in here through small hooks, handing over its own
// helpers as K (ship.js KIT), the way fleet.js builds the pearl lugger and the catamaran. Nothing here sails her: her
// handling is the numbers in JUNK_TIER (shipyard.js TIERS) and the two reef numbers ocean.js reads from boat.tune.
// Boat space: +z bow, +x port, y up, waterline y = 0.
//
//   The hull: 16 m, beamy and full, a flat transom stern with raised quarters, a bluff bow that ends in a flat bow plate.
//   The rig: three unstayed pole masts, each with one fully battened balanced lug sail. The sail is a stack of panels
//   between battens: the lower ones are parallelograms, the upper ones fan round to the yard. It reefs by letting the
//   halyard go: the lowest panels fold down onto the boom one after another and the rest of the sail keeps its shape, so
//   a reef takes a second and costs little drive. Every batten has its own sheetlet; they meet at a block on the sheet.
//   The work gear: a cargo hatch amidships, a derrick on the mainmast lying in its crutch over the hatch (it is her
//   salvage crane), deck cargo forward.
import * as THREE from 'three';

const { clamp, lerp } = THREE.MathUtils;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ───────────────────────────── Numbers (one table, for tuning) ─────────────────────────────
export const JUNK = {
  // the sail
  panels: 6,                  // panels in every sail (the cloth has SAIL_ROWS / panels rows to a panel)
  par: 3,                     // the lowest three are parallelograms: their battens lie parallel to the boom
  fan: 0.45,                  // a fanned panel's height on the luff, as a share of a parallel panel's
  peak: 0.78,                 // rad: the yard stands this far above the boom's line (the head fans aft)
  balance: 0.16,              // the share of the boom that lies ahead of the mast (a balanced lug)
  yard: 0.96,                 // the yard's length as a share of the boom's
  // (drawn only: the sail plan reads the area of the cloth as she was tuned, junkMast SAIL0 and each mast's `sail`)
  steeve: 0.03,               // rad: the boom stands this much above level (ship.js GAFF_STEEVE)
  side: 0.11,                 // m: the sail hangs this far off the mast's port face (fleet.js FLEET.lug.side)
  stack: 0.045,               // m: a folded panel lies this thick on the boom
  camber: 0.3,                // a batten takes this share of the cloth's belly; the rest is the bulge of each panel between its battens
  flog: 0.3,                  // battens hold the cloth: it shakes this much of what a soft sail does when it luffs
  twist: 0.5,                 // and twists this much of what a gaff sail does
  battenR: 0.027,             // m: a batten's radius
  bamboo: '#c9a25c',          // the battens' colour
  // reefing (boat.tune.reefArea / reefRate, ocean.js; shipyard.js createSailPlan): what is left of the sail's drive at
  // each reef, and how many times faster than a soft sail's reef it goes in and comes out
  reefPanels: [0, 1, 2, 3],   // panels down at each reef
  reefArea: [1, 0.9, 0.78, 0.64],
  reefRate: 4,
  // the hull's own pieces
  quarter: { z0: -1.72, z1: -3.0, h: 0.68 },   // the raised quarters: from z0 they sweep up to h above the rail at z1 and run on to the transom
  bowPlate: 0.045,            // m: the bow plate's planking stands this proud of the hull's end
  // the work gear
  hatch: 1,                   // RIG houses index of the cargo hatch
  derrick: { mast: 1, heel: 0.8, len: 2.75, top: 0.2,   // on the mainmast: its heel above the deck (m), its length, how far it is topped up in its crutch (rad)
    kg: 2600 },               // what it lifts (shipyard.js craneLift): more than any fitted crane (the three-master's davit lifts 1000)
  cargo: { z0: 8.78, z1: 9.72, x: 0.74 },   // the deck cargo forward of the fore sheet's horse (crew.js walks round it: RIG boxes)
};

// A junk mast for ship.js RIG, from what you would give a sailmaker: where it stands (z), its gooseneck's height (y), the
// boom's length, a parallel panel's height (panel), its rake and radius. The rest is worked out so that every piece of
// ship.js and fleet.js that draws a lug rig (the yard and its traveller, the halyard, the lamp irons, the swing stop)
// finds the numbers it reads: luff (the throat's height above the gooseneck), gaff (the yard), gam (the yard's angle from
// the mast), lug (the share of the yard ahead of the mast), hounds and h (the masthead).
// sail: the sailmaker's numbers the sail plan was tuned on ({ boom, panel }): her sail area (sailM2, which shipyard.js reads) is
// worked out from them and SAIL0, so the drawn sail (o.boom, o.panel and JUNK) can be cut fuller without changing how she sails.
const SAIL0 = { panels: 6, par: 3, fan: 0.4, peak: 0.55, balance: 0.16, yard: 0.93, steeve: 0.03 };
function junkMast(o, J = JUNK) {
  const n = J.panels, bt = o.rake + J.steeve, zf = J.balance * o.boom, y0 = 0.14;
  const dy = [0], da = [0], len = [o.boom], ys = [y0], as = [bt];
  for (let k = 1; k <= n; k++) {
    const f = k > J.par;
    dy.push(f ? o.panel * J.fan : o.panel); da.push(f ? J.peak / (n - J.par) : 0);
    len.push(lerp(o.boom, o.boom * J.yard, Math.max(0, k - J.par) / (n - J.par)));
    ys.push(ys[k - 1] + dy[k]); as.push(as[k - 1] + da[k]);
  }
  const aY = as[n], gaff = len[n], gam = Math.PI / 2 - aY, lug = zf / Math.cos(aY) / gaff, sling = ys[n] + lug * gaff * Math.sin(aY);
  // the cloth's area (m2): the panels as quadrilaterals, luff to leech
  let area = 0;
  for (let k = 1; k <= n; k++) {
    const ax = -len[k - 1] * Math.cos(as[k - 1]), ay = ys[k - 1] + len[k - 1] * Math.sin(as[k - 1]), bx = -len[k] * Math.cos(as[k]), by = ys[k] + len[k] * Math.sin(as[k]);
    area += 0.5 * Math.abs((bx - 0) * (ay - ys[k]) - (ax - 0) * (by - ys[k - 1]));   // the shoelace of (luff k-1, leech k-1, leech k, luff k)
  }
  return { z: o.z, y: o.y, boom: o.boom, luff: +ys[n].toFixed(3), gaff: +gaff.toFixed(3), gam: +gam.toFixed(4), lug: +lug.toFixed(4), pole: true, pen: o.pen,
    hounds: +(sling + 0.4).toFixed(3), h: +(sling + 1.15).toFixed(3), rake: o.rake, r: o.r, name: o.name, horseZ: o.horseZ, reefRate: JUNK.reefRate, sailM2: o.sail ? junkMast({ ...o, ...o.sail, sail: null }, { ...JUNK, ...SAIL0 }).sailM2 : +area.toFixed(2),
    junk: { n, zf, y0, bt, dy, da, len, ys, as, top: ys[n] - y0 } };
}
// A mast whose sail is drawn fuller than the cut she sails on: the sailing numbers (boom, luff, gaff, gam, h: ship.js works
// out s, sy and the mast's top from them) come from the sail cut, and the drawn ones go in draw (put in after those).
function junkMastCut(o) {
  const d = junkMast(o), c = junkMast({ ...o, ...o.sail, sail: null }, { ...JUNK, ...SAIL0 }), draw = {};
  for (const k of ['boom', 'luff', 'gaff', 'gam', 'lug', 'hounds', 'h', 'junk']) { draw[k] = d[k]; d[k] = c[k]; }
  return { ...d, draw };
}

// Her entry in ship.js RIG (ship.js adds `tier`). gaff: true: every sail is drawn by ship.js drawGaffBooms in its mast's own
// raked frame. No headsails and no bowsprit. like: the tier whose size tables her fittings follow (the three-master's).
//   houses: the poop cabin abaft the mizzen (cabins.js: the way below), the cargo hatch amidships.
//   shape: B multiplies the sloop's half beam per station and K is added to the keel line: a broad transom, a full, bluff
//   bow that does not close (the flat bow plate, buildJunkGear); P: her sections' fullness, flat floored and wall sided.
export const JUNK_RIG = {
  L: 16.0, beamK: 1.85, bul: 0.42, rise: 0.34, keelK: 1.3, sprit: 0, gaff: true, junk: true, like: 3, noBurgee: true, heads: [], hullPorts: [], lampZ: 12.86,
  shape: { B: [1.14, 1.07, 1.02, 1, 1.06, 1.34, 2.1, 22], K: [0.06, 0.02, 0, 0, 0, -0.04, -0.2, -0.42], P: [0.42, 0.36, 0.33, 0.33, 0.36, 0.42, 0.5, 0.56] },
  masts: [
    junkMastCut({ z: 2.25, y: 2.78, boom: 3.2, panel: 0.78, rake: 0.03, r: 0.105, name: 'Mizzen', pen: 'ensign', horseZ: -1.25, sail: { boom: 3.0, panel: 0.72 } }),
    junkMastCut({ z: 7.24, y: 2.62, boom: 4.85, panel: 1.35, rake: 0.0, r: 0.15, name: 'Mainsail', pen: 'pennant', horseZ: 3.1, sail: { boom: 4.8, panel: 1.25 } }),
    junkMastCut({ z: 10.65, y: 2.95, boom: 2.95, panel: 0.84, rake: -0.12, r: 0.11, name: 'Foresail', horseZ: 8.35, sail: { boom: 2.8, panel: 0.76 } }),
  ],
  cabin: 0, houses: [{ z0: -0.45, z1: 1.9, w: 1.25, h: 0.95, door: true, ports: [0.2, 0.95, 1.6], flueZ: 1.5 }, { z0: 3.7, z1: 5.7, w: 1.0, h: 0.32, low: true }],
  boxes: [{ x: JUNK.cargo.x, z0: JUNK.cargo.z0 - 0.05, z1: JUNK.cargo.z1 + 0.05 }],
  fenders: [0.2, 4.6, 8.6], deckLooks: { awning: false },   // (her mizzen's boom and its folded sail lie over the poop cabin where an awning would spread)
  // every part fits her but the salvage crane (her derrick is one) and the crow's nest (her yards hoist to the mastheads)
  parts: ['keel', 'rudder', 'copper', 'winch', 'vane', 'rods', 'lights', 'signal', 'bunk', 'sonar', 'livewell', 'icebox'],
};

// Her entry in shipyard.js TIERS. The stats are measured by tests/yard/polars.mjs (14 knots of wind, flat water) and checked
// by tests/fleet/junk.mjs. derrickKg: her derrick is a salvage crane without the part (shipyard.js craneLift).
// mastH, draught: her size for arches and berths (the other boats' are tables in shipyard.js).
export const JUNK_TIER = { id: 'junk', name: 'Trading junk', price: 24000, crew: 4, holdK: 7, lengthM: 16, derrickKg: JUNK.derrick.kg, mastH: 11.9, draught: 1.6,
  text: 'A 16 metre trading junk with the biggest hold of any boat: a broad, deep hull with a flat transom, high quarters and a bluff bow, and three masts that need no rigging. Each sets one battened sail that reefs in a single pull and loses little drive, so one person can handle her in any weather. The derrick on her mainmast lifts cargo and heavy salvage finds without a crane. She is steady and dry and sails well with the wind free. She is slower than the schooner, will not point high and turns slowly.',
  tune: { hull: 1.08, acc: 0.4, turn: 0.55, turnLag: 0.46, flow: 3.5, heel: 0.5, lee: 1.12, knock: 0.35, gale: 3, point: -0.12, reefArea: JUNK.reefArea, reefRate: JUNK.reefRate }, K: 0.84, polar: { close: 0.62, free: 1.0, run: 0.55 },
  stats: { speed: 9.2, turn: 14.1, accel: 12.9, heel: 9 } };
export const JUNK_SLOTS = [4, 3, 4, 4, 5];   // hull / rig / deck / cabin / work (docs/BOATS.md)
// rowing.js ROW_TIERS: three pairs of long sweeps over her rail, the first abreast of the helm forward of her raised quarters, the
// others in the clear between her houses, masts and cargo (tests/row/clear.mjs). She is the heaviest boat to pull.
export const JUNK_ROW = { name: 'sweeps', pairs: 3, Lo: 7.8, inb: 1.28, blade: 2, z: [-1.43, 3.45, 6.3], period: 4.4, reach: 0.85, eff: 3.0, thrust: 0.42, c1: 0.11, c2: 0.09, inertia: 0.62, yaw: 0.075, yawDamp: 0.35,
  hull: JUNK_TIER.tune.hull, acc: JUNK_TIER.tune.acc, turn: JUNK_TIER.tune.turn };

// Her tier number is her place in ship.js RIG, which is not known here (boats built side by side merge in any order). ship.js
// tells it with setJunkTier; a module that keeps a table by tier and cannot ask shipyard.js tierOf('junk') (rowing.js, galley.js,
// mangroves.js) adds her row with onJunkTier, which runs at once when the tier is known and otherwise as soon as it is.
let _tier = -1; const _wait = [];
export function setJunkTier(t) { _tier = t; for (const f of _wait.splice(0)) f(t); }
export function onJunkTier(f) { if (_tier >= 0) f(_tier); else _wait.push(f); }
export const junkTier = () => _tier;
// galley.js: live fish her tanks hold (the most of any boat). mangroves.js BOATS: her beam and the clear water she needs between the
// roots: more than any canal has (Heron Run, the widest, pinches to 12.1 m), so she is stopped at every mouth.
export const JUNK_LIVE = 10, JUNK_CANAL = { name: 'junk-rigged trader', beam: 4.19, room: 11.6 };

// ───────────────────────────── The battened sail ─────────────────────────────
// How many panels are down: all of them with the sail lowered, the reef's with it set. reefF is the luff fraction ship.js and
// ocean.js ease toward (REEF_LUFF, 0 / 0.16 / 0.3 / 0.44 at reef 0..3); between two reefs the panel is on its way down.
const _RL = [0, 0.16, 0.3, 0.44];
export function panelsDown(reefF, hoist) {
  let p = JUNK.reefPanels[3];
  for (let i = 0; i < 3; i++) if (reefF <= _RL[i + 1]) { p = lerp(JUNK.reefPanels[i], JUNK.reefPanels[i + 1], clamp((reefF - _RL[i]) / (_RL[i + 1] - _RL[i]), 0, 1)); break; }
  return lerp(JUNK.panels, p, clamp(hoist, 0, 1));
}
// The battens of mast m's sail with `drop` panels down, in its pivot's frame (origin at the gooseneck, y up the mast, -z
// aft; the sail hangs at x = xo): out.y[k], out.a[k] (the batten's height on the luff and its angle above level, k = 0 the
// boom to k = panels the yard) and out.o[k] (how far open the panel under batten k is, 0 folded to 1 set).
// A panel that is down lies folded on the boom, JUNK.stack thick, with its batten on top of it.
const _bat = { y: new Float64Array(16), a: new Float64Array(16), o: new Float64Array(16) };
export function junkBattens(m, drop, out = _bat) {
  const g = m.junk; let y = g.y0, a = g.bt;
  out.y[0] = y; out.a[0] = a; out.o[0] = 1;
  for (let k = 1; k <= g.n; k++) { const o = clamp(k - drop, 0, 1); y += lerp(JUNK.stack, g.dy[k], o); a += g.da[k] * o; out.y[k] = y; out.a[k] = a; out.o[k] = o; }
  return out;
}
// Shapes the cloth (a ship.js sail grid: rows foot to head, columns luff to leech) between the battens.
//   belly: signed camber (ship.js shapeSail's), luff 0..1: how hard she is luffing, twist: rad the head falls off, drop: panels down.
// The foot is laced to the boom and the head to the yard (both straight). A batten bends a little (JUNK.camber of the
// belly); each panel bulges between its two battens. Folded panels lie flat in the stack on the boom.
export function shapeJunkSail(mesh, m, drop, belly, luff, t, phase, twist, K) {
  const g = m.junk, n = g.n, ROWS = K.SAIL_ROWS, COLS = K.SAIL_COLS, per = ROWS / n, arr = mesh.geometry.attributes.position.array;
  const bt = junkBattens(m, drop), xo = m.r + JUNK.side, gust = 0.65 + 0.35 * Math.sin(t * 3.1 + phase * 2.0), tw0 = twist * JUNK.twist / g.top;
  for (let i = 0, o = 0; i <= ROWS; i++) {
    const pj = Math.max(1, Math.min(n, Math.ceil(i / per - 1e-9))), k0 = pj - 1, f = (i - k0 * per) / per, open = bt.o[pj];
    const yy = lerp(bt.y[k0], bt.y[pj], f), aa = lerp(bt.a[k0], bt.a[pj], f), len = lerp(g.len[k0], g.len[pj], f);
    const tw = tw0 * (yy - g.y0), c0z = -len * Math.cos(aa), cy = len * Math.sin(aa), cx = c0z * Math.sin(tw), cz = c0z * Math.cos(tw);
    const nl = Math.hypot(cx, cz) || 1, nx = cz / nl, nz = -cx / nl;                       // (0, 1, 0) x chord
    const edge = i === 0 || i === ROWS ? 0 : 1, sl = (yy - g.y0) / g.top;
    const sc = edge * open * (JUNK.camber + (1 - JUNK.camber) * Math.sin(Math.PI * f)) * (0.75 + 0.25 * Math.sin(Math.PI * Math.min(1, sl)));
    const rM = K.gaffMastR(m, yy);
    const flapAmp = luff * gust * Math.max(len, 1) * JUNK.flog * edge * open;
    for (let j = 0; j <= COLS; j++, o += 3) {
      const r = j / COLS, fill = Math.sin(Math.PI * Math.pow(r, 0.85));
      const flap = flapAmp * Math.pow(r, 0.7) * (Math.sin(r * 7 - t * 14 + sl * 5 + phase) * 0.26 + Math.sin(r * 4 + t * 22 + sl * 9 + phase) * 0.1);
      const d = len * belly * fill * sc + flap;
      const z = g.zf + cz * r + nz * d, x = xo + cx * r + nx * d, az = Math.abs(z);
      // on the tack that blows her against the mast the cloth lies on it, it does not pass through
      arr[o] = az < rM + 0.45 ? Math.max(x, (rM + 0.035) * Math.min(1, (rM + 0.45 - az) / 0.3)) : x; arr[o + 1] = yy + cy * r; arr[o + 2] = z;
    }
  }
  mesh.geometry.attributes.position.needsUpdate = true;
  if (!mesh.userData.deferNormals) K.sailNormals(mesh);
}
// The sail's corners at full hoist, as ship.js's gaffCorners gives a gaff sail's: [tack, throat, clew, peak] (pivot frame).
export function junkCorners(m, out) {
  const g = m.junk, n = g.n, xo = m.r + JUNK.side;
  out[0].set(xo, g.ys[0], g.zf); out[1].set(xo, g.ys[n], g.zf);
  out[2].set(xo, g.ys[0] + g.len[0] * Math.sin(g.as[0]), g.zf - g.len[0] * Math.cos(g.as[0]));
  out[3].set(xo, g.ys[n] + g.len[n] * Math.sin(g.as[n]), g.zf - g.len[n] * Math.cos(g.as[n]));
  return out;
}

// The boom of a junk sail, in its pivot's frame: it lies to port of the mast like the yard and crosses it (the tack is
// ahead of the mast), held to the mast by a rope parrel; a white end, the sheet band, the tack band.
export function buildJunkBoom(B, m, K) {
  const { C, SPRUCE } = K, g = m.junk, xo = m.r + JUNK.side, sb = Math.sin(g.bt), cb = Math.cos(g.bt), L = m.boom;
  const at = (l, up = 0) => V(xo, g.y0 - 0.085 + l * sb + up * cb, g.zf - l * cb + up * sb);        // l metres aft of the tack, along the boom (the foot is laced 8.5 cm above its axis)
  B.tag('boom');
  B.rod(at(-0.14), at(L - 0.3), 0.06, 0.056, SPRUCE, 8, true);
  B.rod(at(L - 0.3), at(L + 0.08), 0.0565, 0.048, C.cabin, 8, true);
  for (const l of [-0.06, L - 0.36]) B.geo(new THREE.CylinderGeometry(0.068, 0.068, 0.05, 8), C.metal, B.at(at(l).x, at(l).y, at(l).z, g.bt + Math.PI / 2, 0, 0));
  { const lm = g.zf / cb, p = at(lm), rM = K.gaffMastR(m, p.y);                                       // the parrel round the mast, where the boom crosses it
    B.geo(new THREE.TorusGeometry(rM + 0.022, 0.016, 5, 14), C.rope, B.at(0, p.y, 0, Math.PI / 2, 0, 0));
    B.box(Math.max(0.02, xo - rM - 0.05), 0.03, 0.05, C.rope, (xo + rM) / 2 - 0.01, p.y, 0); }
}

// ── Drawn every frame: the battens, and the running rigging of one sail (ship.js drawGaffBooms calls this per boom) ──
// b: ship.js's boom record (sail, gaff, m, blocks); M: its pivot's frame in the boat's; BT: the battens' rods (ship.js
// makeRopes, one mesh for the whole boat), always drawn; R: the boat's ropes, near only (null when far).
// The battens follow the cloth they are sewn to (four points along each); a batten that is down lies in the stack.
// Sheetlets: one from each batten's leech end and the boom's, to a block (the euphroe) on the sheet above its horse.
// Lazy jacks: from the masthead to the boom on both sides of the stack, so the folded panels stay on the boom.
const _p = V(0, 0, 0), _q = V(0, 0, 0), _e = V(0, 0, 0), _s = V(0, 0, 0);
const PARREL = [[0.5, 0.866], [-0.5, 0.866], [-1, 0], [-0.5, -0.866], [0.5, -0.866]];   // a batten parrel's turn round the mast (x, z over its radius)
export function drawJunkSail(b, M, BT, R, K, sheetAt) {
  const m = b.m, g = m.junk, n = g.n, ROWS = K.SAIL_ROWS, COLS = K.SAIL_COLS, W = COLS + 1, per = ROWS / n, S = b.sail.geometry.attributes.position.array;
  const at = (i, j, v) => v.set(S[(i * W + j) * 3], S[(i * W + j) * 3 + 1], S[(i * W + j) * 3 + 2]).applyMatrix4(M);
  if (BT) for (let k = 1; k < n; k++) {
    const i = Math.round(k * per); at(i, 0, _p);
    // a hand's breadth past the luff and the leech, as a batten's ends stand out of its pocket
    at(i, 1, _q); _p.addScaledVector(_s.subVectors(_p, _q).normalize(), 0.07);
    for (let c = 4; c <= COLS; c += 4) { at(i, c, _q); if (c === COLS) { at(i, c - 1, _s); _q.addScaledVector(_s.subVectors(_q, _s).normalize(), 0.07); } BT.seg(_p.x, _p.y, _p.z, _q.x, _q.y, _q.z, JUNK.battenR); _p.copy(_q); }
  }
  if (!R) return;
  // the sheet: its horse on deck, the euphroe above it, a sheetlet to every batten end
  at(0, COLS, _p); at(Math.round((n - 1) * per), COLS, _q);
  _s.set(sheetAt.x, sheetAt.y, sheetAt.z);
  _e.copy(_p).lerp(_q, 0.3).lerp(_s, 0.48);
  R.seg(_e.x, _e.y, _e.z, _s.x, _s.y, _s.z, 0.012);
  for (let k = 0; k < n; k++) { at(Math.round(k * per), COLS, _p); R.seg(_p.x, _p.y, _p.z, _e.x, _e.y, _e.z, 0.006); }
  // the halyard: from the sling on the yard to its block on the masthead (as ship.js draws a lug's)
  at(ROWS, 0, _p); at(ROWS, COLS, _q); _p.lerp(_q, m.lug); _p.y += 0.07; const q = b.blocks[1]; R.seg(_p.x, _p.y, _p.z, q.x, q.y, q.z, 0.009);
  // lazy jacks: masthead to the boom at a quarter and at three quarters of its length
  for (const u of [3, 9]) { at(0, u, _p); R.seg(_p.x, _p.y - 0.06, _p.z, q.x, q.y - 0.12, q.z, 0.005); }
  // batten parrels: from each batten where it passes the mast, a rope round the mast's far side and back (in the pivot's
  // frame the mast is the y axis, so the loop stays round it as the sail swings)
  const jm = Math.max(1, Math.round(COLS * g.zf / g.len[0]));
  for (let k = 1; k < n; k++) {
    const o = (Math.round(k * per) * W + jm) * 3, y = S[o + 1], rP = (K.gaffMastR(m, y) + 0.02) / 0.866, xo = S[o];
    _p.set(xo, y, S[o + 2] + 0.03).applyMatrix4(M);
    for (const [px, pz] of PARREL) { _q.set(px * rP, y, pz * rP).applyMatrix4(M); R.seg(_p.x, _p.y, _p.z, _q.x, _q.y, _q.z, 0.007); _p.copy(_q); }
    _q.set(xo, y, S[o + 2] - 0.03).applyMatrix4(M); R.seg(_p.x, _p.y, _p.z, _q.x, _q.y, _q.z, 0.007);
  }
}
/** How many rope segments a junk's sails need of ship.js's ropes (near), and of the battens' rods. */
export const junkRopes = (G) => G.masts.length * (JUNK.panels + 4 + 6 * (JUNK.panels - 1)), junkBattenSegs = (G) => G.masts.length * (JUNK.panels - 1) * 3;

// ───────────────────────────── Her own hull pieces and work gear ─────────────────────────────
const IRON = '#3b3f45', BALE = '#c9b27c', BALE2 = '#b39a62', JAR = '#8a4f32', CRATE = '#a47a4a', CRATE2 = '#8c6238', EYE_W = '#f4efe2', EYE_D = '#23262b';
// B: always drawn, D: near only. Tags begin 'junk' (tests/ship/clip.mjs).
export function buildJunkGear(B, D, G, K) {
  const { C, SPRUCE } = K, dy = K.deckHeight, dk = K.dk, bow = G.bow, up = V(0, 1, 0);
  const tag = (n) => { B.tag('junk' + n); D.tag('junk' + n); };

  // ── The bow plate: her hull does not come to a stem, it ends in a flat plate of thwartship planks between the bows,
  //    with a stout beam across its head and a knee each side. The anchor's roller stands on the beam. ──
  tag('bow');
  { const k0 = K.keelAt(bow), s = K.sheerAt(bow), nr = 7, fN = V(0, 0.18, 1).normalize(), zp = bow + JUNK.bowPlate;
    const row = (i) => { const y = lerp(k0, s, i / nr); return V(K.halfBreadth(bow, y), y, zp); };
    for (let i = 0; i < nr; i++) {
      const a = row(i), b = row(i + 1), col = i === nr - 1 ? C.trim : i === nr - 2 ? C.wale || C.stripe : i % 2 ? C.hull : C.margin;
      B.quad(V(a.x, a.y, a.z), V(-a.x, a.y, a.z), V(-b.x, b.y, b.z), V(b.x, b.y, b.z), col, fN, fN, fN, fN);
      for (const sx of [1, -1]) { const o = V(sx, 0, 0); B.quad(V(sx * a.x, a.y, bow - 0.02), V(sx * a.x, a.y, zp), V(sx * b.x, b.y, zp), V(sx * b.x, b.y, bow - 0.02), C.trim, o, o, o, o); }
      if (i) B.box(2 * a.x, 0.012, 0.012, C.margin, 0, a.y, zp + 0.004);                                   // the seam between two planks
    }
    { const a = row(0), dn = V(0, -1, 0); B.quad(V(a.x, a.y, bow - 0.02), V(-a.x, a.y, bow - 0.02), V(-a.x, a.y, zp), V(a.x, a.y, zp), C.bottom, dn, dn, dn, dn); }
    const bw = K.beamAt(bow) + 0.03 * dk, by = s + 0.015 * dk;
    B.box(2 * bw + 0.1, 0.1 * dk, 0.17, C.trim, 0, by - 0.035 * dk, bow - 0.005);                          // the bow beam, across the heads of the planks and the cap rails
    for (const sx of [1, -1]) B.box(0.07, 0.07, 0.3, C.trim, sx * (bw - 0.06), by - 0.11 * dk, bow - 0.22);  // its knees
    // inside: the bulwark across the bow, in the cabin's white, from the deck up under the beam
    { const e = K.deckEdge(bow - 0.09), aN = V(0, 0, -1), yd = dy(bow - 0.09);
      B.quad(V(e, yd, bow - 0.09), V(-e, yd, bow - 0.09), V(-(bw - 0.1), by - 0.05, bow - 0.09), V(bw - 0.1, by - 0.05, bow - 0.09), C.bul || C.cabin, aN, aN, aN, aN, 0.08); }
  }
  // An eye on each bow, as trading junks carry: a white disc with a dark pupil, set on the topsides looking forward and down.
  tag('eyes');
  for (const sx of [1, -1]) {
    // laid flat on the flare: turned to the hull's own slope both ways, and stood off by the most the hull bulges under the disc
    const z = bow - 0.95, y = K.sheerAt(z) - 0.46 * dk * 0.8 - 0.23, x = K.halfBreadth(z, y), e = 0.2, hb = (dz, dy) => K.halfBreadth(z + dz, y + dy);
    const sz = (hb(e, 0) - hb(-e, 0)) / (2 * e), sy = (hb(0, e) - hb(0, -e)) / (2 * e), n = V(sx, -sy, -sz).normalize();
    let out = 0; for (let k = 0; k < 12; k++) { const dz = e * Math.cos(k * Math.PI / 6), dy = e * Math.sin(k * Math.PI / 6); out = Math.max(out, hb(dz, dy) - x - sz * dz - sy * dy); }
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), n), one = V(1, 1, 1);
    const disc = (r, thick, seg, col, dz, dy, up) => B.geo(new THREE.CylinderGeometry(r, r, thick, seg), col, new THREE.Matrix4().compose(V(sx * (x + sz * dz + sy * dy), y + dy, z + dz).addScaledVector(n, out + up), q, one));
    disc(0.2, 0.04, 20, EYE_W, 0, 0, 0.004); disc(0.09, 0.05, 16, EYE_D, 0.05, -0.03, 0.006);
  }

  // ── The raised quarters: abaft the helm station her bulwarks sweep up to a high stern, planked and capped, each ending
  //    in a post at the transom's corner with a turned head. The taffrail runs between the posts. ──
  tag('quarter');
  { const Q = JUNK.quarter, hq = (z) => { const u = clamp((Q.z0 - z) / (Q.z0 - Q.z1), 0, 1); return Q.h * u * u * (3 - 2 * u); }, zs = [];
    for (let i = 0; i <= 10; i++) zs.push(lerp(Q.z0, -3.3, i / 10));
    const sec = (z, sx) => { const bm = K.beamAt(z), y0 = K.sheerAt(z) + 0.015 * dk - 0.005, y1 = y0 + hq(z) + 0.005, xo = bm + 0.03 * dk - 0.012, xi = Math.max(0, bm - 0.075 * dk) + 0.012;
      return [V(sx * xo, y0, z), V(sx * xo, y1, z), V(sx * xi, y1, z), V(sx * xi, y0, z)]; };
    for (const sx of [1, -1]) {
      for (let i = 0; i + 1 < zs.length; i++) {
        const p = sec(zs[i], sx), q = sec(zs[i + 1], sx), oN = V(sx, 0, 0), iN = V(-sx, 0, 0);
        B.quad(p[0], q[0], q[1], p[1], C.hull, oN, oN, oN, oN, K.hullFlag('top'));
        B.quad(p[3], q[3], q[2], p[2], C.bul || C.cabin, iN, iN, iN, iN, 0.08);   // (0.08: painted boards, surface.js)
        // its cap: a varnished rail that follows the sweep
        const c = (s, w) => [V(s[1].x + sx * 0.02, s[1].y + w, s[1].z), V(s[2].x - sx * 0.02, s[2].y + w, s[2].z)];
        const a0 = c(p, 0), a1 = c(q, 0), b0 = c(p, 0.045 * dk), b1 = c(q, 0.045 * dk);
        B.quad(b0[0], b1[0], b1[1], b0[1], C.trim, up, up, up, up);
        B.quad(a0[0], a1[0], b1[0], b0[0], C.trim, oN, oN, oN, oN); B.quad(a0[1], a1[1], b1[1], b0[1], C.trim, iN, iN, iN, iN);
      }
      { const p = sec(Q.z0, sx), fN = V(0, 0, 1); B.quad(p[0], p[3], p[2], p[1], C.trim, fN, fN, fN, fN); }
      // the corner post and its head
      const z = -3.26, bm = K.beamAt(z), yb = K.sheerAt(z) - 0.2, yt = K.sheerAt(z) + Q.h + 0.3, x = sx * (bm - 0.03 * dk);
      B.box(0.13, yt - yb, 0.13, C.trim, x, (yt + yb) / 2, z);
      B.geo(new THREE.CylinderGeometry(0.085, 0.07, 0.05, 8), C.margin, B.at(x, yt + 0.025, z));
      B.geo(new THREE.SphereGeometry(0.07, 8, 6), C.brass, B.at(x, yt + 0.11, z));
    }
    // across the transom between the posts: a carved board above the name, in the stripe's colour, with its mouldings
    const z = -3.3, bm = K.beamAt(z) - 0.1, y = K.sheerAt(z), aN = V(0, 0, -1);
    B.quad(V(bm, y - 0.02, z - 0.012), V(-bm, y - 0.02, z - 0.012), V(-bm, y + Q.h * 0.42, z - 0.012), V(bm, y + Q.h * 0.42, z - 0.012), C.wale || C.stripe, aN, aN, aN, aN);
    { const fN = V(0, 0, 1); B.quad(V(bm, y - 0.02, z + 0.02), V(-bm, y - 0.02, z + 0.02), V(-bm, y + Q.h * 0.42, z + 0.02), V(bm, y + Q.h * 0.42, z + 0.02), C.bul || C.cabin, fN, fN, fN, fN, 0.08); }
    B.box(2 * bm + 0.04, 0.045, 0.07, C.trim, 0, y + Q.h * 0.42, z + 0.004);
    for (let k = -2; k <= 2; k++) D.geo(new THREE.CylinderGeometry(0.07, 0.07, 0.012, 8), C.brass, D.at(k * bm * 0.4, y + Q.h * 0.2, z - 0.02, Math.PI / 2, 0, 0));
    // her transom's planks run across it: the seams under her name, a gilt bead over them
    const hb = (q) => K.halfBreadth(z + 0.001, q) - 0.03, yb = y - 0.9;
    B.box(2 * hb(yb), 0.035, 0.03, C.brass, 0, yb, z - 0.012);
    for (let q = yb - 0.2; q > 0.34; q -= 0.2) D.box(2 * hb(q), 0.014, 0.012, '#3f2a1c', 0, q, z - 0.003);
    // carved either side of her name: a cloud scroll, two curls and a trailing wave, gilt, on a red ground (near only)
    { const yc = (y - 0.06 + yb) / 2, xc = hb(yc) - 0.36;
      for (const sx of [1, -1]) {
        D.geo(new THREE.CircleGeometry(0.235, 12), C.wale || C.stripe, D.at(sx * xc, yc, z - 0.006, 0, Math.PI, 0));
        D.geo(new THREE.TorusGeometry(0.235, 0.016, 3, 14), C.brass, D.at(sx * xc, yc, z - 0.012));
        const curl = (cx, cy, r, a0, turns) => { const n = 7; let p = null; for (let i = 0; i <= n; i++) { const t = i / n, a = a0 + turns * 6.2832 * t, rr = r * (1 - 0.8 * t), q = V(sx * (xc + cx + rr * Math.cos(a)), yc + cy + rr * Math.sin(a), z - 0.016); if (p) D.rod(p, q, 0.017 * (1 - 0.35 * t), 0.017 * (1 - 0.35 * (t + 0.1)), C.brass, 3); p = q; } };
        curl(-0.07, 0.03, 0.115, -2.2, 1.25); curl(0.095, 0.045, 0.085, 3.6, -1.2); curl(0.0, -0.105, 0.075, 2.7, 1.15);
      }
    }
  }

  // ── The derrick on the mainmast: a spar hinged on an iron band on the mast's after side, lying aft in a scissor crutch
  //    on the cargo hatch; its lift, a block and hook under its head, the fall to a hand winch at the mast's foot. ──
  tag('derrick');
  { const Dk = JUNK.derrick, m = G.masts[Dk.mast], yd = dy(m.z), yh = yd + Dk.heel, zm = K.mastZAt(m, yh), rM = K.gaffMastR(m, (yh - m.y) / Math.cos(m.rake));
    const heel = V(0, yh, zm - rM - 0.1), tip = V(0, yh + Dk.len * Math.sin(Dk.top), heel.z - Dk.len * Math.cos(Dk.top)), d = tip.clone().sub(heel).normalize();
    B.geo(new THREE.CylinderGeometry(rM + 0.02, rM + 0.02, 0.09, 10), IRON, B.at(0, yh, zm, -m.rake, 0, 0));            // the band
    B.box(0.05, 0.07, 0.14, IRON, 0, yh, zm - rM - 0.05);                                                       // its lug
    B.rod(heel, heel.clone().addScaledVector(d, Dk.len - 0.28), 0.062, 0.05, SPRUCE, 8, true);
    B.rod(heel.clone().addScaledVector(d, Dk.len - 0.28), tip, 0.0505, 0.044, C.cabin, 8, true);
    const hb = heel.clone().addScaledVector(d, Dk.len - 0.16);
    B.geo(new THREE.CylinderGeometry(0.058, 0.058, 0.05, 8), IRON, B.at(hb.x, hb.y, hb.z, Math.PI / 2 - Dk.top, 0, 0));   // the head band
    B.box(0.06, 0.13, 0.09, C.dark, hb.x, hb.y - 0.13, hb.z); B.geo(new THREE.CylinderGeometry(0.036, 0.036, 0.07, 8), C.brass, B.at(hb.x, hb.y - 0.13, hb.z, 0, 0, Math.PI / 2));   // the block
    B.rod(V(hb.x, hb.y - 0.2, hb.z), V(hb.x, hb.y - 0.4, hb.z), 0.012, 0.012, IRON, 4);
    B.geo(new THREE.TorusGeometry(0.055, 0.016, 5, 10, Math.PI * 1.4), IRON, B.at(hb.x, hb.y - 0.455, hb.z, 0, Math.PI / 2, -0.6));   // the hook
    // the crutch: two legs crossed under the spar, standing on the hatch cover
    const zc = lerp(heel.z, tip.z, 0.72), yc = lerp(heel.y, tip.y, 0.72), yr = K.roofTop(G, zc) - 0.02;
    for (const sx of [1, -1]) B.rod(V(sx * 0.3, yr, zc), V(-sx * 0.1, yc + 0.12, zc), 0.03, 0.026, C.trim, 5, true);
    B.box(0.72, 0.04, 0.09, C.trim, 0, yr + 0.02, zc);
    // the lift, from the head band to an eye on the mast under the gooseneck, and the fall down to the winch (near)
    const eye = V(0, m.y - 0.34, K.mastZAt(m, m.y - 0.34) - K.gaffMastR(m, -0.34) - 0.02), wz = zm - 0.62, wy = yd + 0.26;
    D.rod(V(hb.x, hb.y + 0.05, hb.z), eye, 0.009, 0.009, C.rope, 3); B.box(0.04, 0.05, 0.05, IRON, 0, eye.y, eye.z);
    D.rod(V(hb.x, hb.y - 0.1, hb.z + 0.03), V(0, wy + 0.06, wz), 0.008, 0.008, C.rope, 3);
    B.geo(new THREE.CylinderGeometry(0.075, 0.075, 0.34, 8), C.metal, B.at(0, wy, wz, 0, 0, Math.PI / 2));          // the winch: a barrel between two cheeks, a crank
    for (const sx of [1, -1]) B.box(0.05, 0.36, 0.2, C.trim, sx * 0.2, yd + 0.18, wz);
    D.rod(V(0.225, wy, wz), V(0.33, wy, wz), 0.014, 0.014, IRON, 4); D.rod(V(0.33, wy, wz), V(0.33, wy + 0.16, wz), 0.012, 0.012, IRON, 4); D.rod(V(0.33, wy + 0.16, wz), V(0.43, wy + 0.16, wz), 0.016, 0.016, C.margin, 4, true);
  }

  // ── The cargo hatch: a tarpaulin over its boards, battened down along the coamings with wedged battens, the derrick's
  //    crutch standing on it. (Tagged as the hatch: it is the hatch's own cover.) ──
  { const h = G.houses[JUNK.hatch], yT = K.roofTop(G, (h.z0 + h.z1) / 2), zc = (h.z0 + h.z1) / 2, L = h.z1 - h.z0, TARP = '#7d6a4a';
    B.tag('house' + JUNK.hatch); D.tag('house' + JUNK.hatch);
    B.box(2 * h.w * 0.94, 0.03, L * 0.97, TARP, 0, yT - 0.005, zc);
    for (const sx of [1, -1]) { B.box(0.02, 0.2, L * 0.97, TARP, sx * (h.w + 0.012), yT - 0.1, zc); D.box(0.035, 0.05, L * 0.95, C.trim, sx * (h.w + 0.03), yT - 0.17, zc); }
    for (const sz of [1, -1]) B.box(2 * h.w * 0.94, 0.2, 0.02, TARP, 0, yT - 0.1, zc + sz * (L * 0.485 + 0.012));
    for (const u of [0.2, 0.5, 0.8]) D.box(2 * h.w + 0.08, 0.012, 0.035, C.rope, 0, yT + 0.012, h.z0 + u * L); }
  // ── Deck cargo, lashed on the centre line forward of the fore sheet's horse: bales, a crate with a smaller one on it, and two
  //    stoneware jars. (Her hold is below; this is what did not fit.) ──
  tag('cargo');
  { const T = JUNK.cargo, zc = (T.z0 + T.z1) / 2, y = dy(zc) - 0.004;
    B.box(0.62, 0.5, 0.56, CRATE, -0.3, y + 0.25, T.z0 + 0.3); B.box(0.4, 0.3, 0.38, CRATE2, -0.33, y + 0.65, T.z0 + 0.3, 0, 0.25, 0);
    for (const yy of [0.09, 0.41]) D.box(0.64, 0.035, 0.58, CRATE2, -0.3, y + yy, T.z0 + 0.3);
    for (const [bx, by, bz] of [[0.34, 0.17, T.z0 + 0.24], [0.34, 0.17, T.z0 + 0.74], [0.34, 0.49, T.z0 + 0.49]]) {
      B.geo(new THREE.CylinderGeometry(0.17, 0.17, 0.62, 8), by > 0.3 ? BALE2 : BALE, B.at(bx, y + by, bz, 0, 0, Math.PI / 2, 1, 1, 1.15));
      for (const dx of [-0.17, 0.17]) D.geo(new THREE.TorusGeometry(0.185, 0.012, 4, 10), C.rope, D.at(bx + dx, y + by, bz, 0, Math.PI / 2, 0, 1.15, 1, 1));
    }
    for (const jx of [-0.47, -0.12]) {
      B.geo(new THREE.SphereGeometry(0.16, 9, 7), JAR, B.at(jx, y + 0.2, T.z1 - 0.17, 0, 0, 0, 1, 1.25, 1));
      B.geo(new THREE.CylinderGeometry(0.07, 0.09, 0.08, 8), JAR, B.at(jx, y + 0.42, T.z1 - 0.17)); D.geo(new THREE.CylinderGeometry(0.075, 0.075, 0.025, 8), BALE2, D.at(jx, y + 0.47, T.z1 - 0.17));
    }
  }
}

// Her rudder (ship.js builds it into the tiller's batch, which turns with the helm; the origin is the tiller's pivot on the
// stern, y 0.9): a big barn-door blade of planks hung on a long stock abaft the transom, deeper than her keel, with its
// cheek pieces and straps. lv: the rudder part's level: a broader blade, then a shod foot (iron, then bronze).
export function buildJunkRudder(TB, G, K, lv) {
  const { C } = K, w = [1.0, 1.14, 1.26, 1.36][lv] * 1.05, deep = 1.9, top = -0.6, z0 = -0.2, shoe = lv > 2 ? '#a8763a' : C.metal, dark = '#' + new THREE.Color(C.bottom).lerp(new THREE.Color('#1b1512'), 0.2).getHexString();
  TB.box(0.1, 0.8, 0.12, C.trim, 0, -0.98, -0.13);                                                            // the stock: its head goes into a trunk in the transom under her name, and up inside to the tiller
  for (let k = 0; k < 4; k++) { const zz = z0 - w * (k + 0.5) / 4 + 0.06, h = deep - 0.12 * k; TB.box(0.075, h, w / 4 - 0.012, k % 2 ? C.bottom : dark, 0, top - h / 2, zz); }   // the blade's planks, shorter toward its after edge
  for (const y of [top - 0.35, top - 1.05, top - 1.7]) TB.box(0.1, 0.07, w * 0.86, C.trim, 0, y, z0 - w * 0.43 + 0.06);   // cheek pieces across the planks
  for (const y of [-0.64, -1.02]) TB.box(0.13, 0.05, 0.2, C.metal, 0, y, -0.08);                                // straps on the transom
  if (lv) TB.box(0.11, 0.06, w * 0.9, shoe, 0, top - deep + 0.03, z0 - w * 0.43 + 0.08);
  // her signature: the blade is holed (fenestrated), diamond holes in rows between the cheek pieces, dark through the planks
  for (const [y, n] of [[top - 0.7, 3], [top - 1.38, 3]]) for (let k = 0; k < n; k++) {
    const zz = z0 - w * (k + 0.75) / (n + 0.6);
    for (const sx of [1, -1]) TB.box(0.012, 0.13, 0.13, '#1b2226', sx * 0.039, y, zz, Math.PI / 4, 0, 0);
  }
}

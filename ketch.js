// Tidewright: the expedition ketch (Phase 6, fleet wave 2). A 15 m gaff ketch for long voyages and research.
//
// Everything about her that is not shared with the other boats lives here: her numbers (one table, KETCH, for the economy
// agent to tune), her lines and rig for ship.js (KETCH.rig, appended to RIG), her shipyard entry (KETCH.yard, appended to
// TIERS), her cabin (KETCH.cabin, cabins.js), and her own gear on deck (buildKetchGear, called from ship.js refitBoatModel).
// Her tender is the ship's boat of ship.js and shipsboat.js (rig.shipsBoat), not gear of her own.
// This module imports nothing of the game (ship.js imports it), so her tier number is looked up where it is used:
// tierOf('ketch') in shipyard.js.
//
// Why a gaff ketch. She is made for long passages far from a yard, so both her masts carry gaff sails: short spars that
// can be mended aboard, a low centre of effort that keeps her on her feet in a gale, and true reef bands. Splitting the
// sail between two masts keeps each sail small enough for a crew of four, and in a blow she can sail under staysail and
// mizzen alone. The mizzen is stepped forward of the rudder post (that is what makes her a ketch, not a yawl).
//
// What she does (each effect is plain and is said in her shipyard text):
//   lab        her lab bench (in the saloon, below): photos of wildlife taken while she is near count as studied in a lab.
//              The scientist's requests need one star fewer, and every research fee pays labPay times as much.
//   stores     big water and food stores: the survival water cask holds 200 litres (modes.js caskLitres); a hired skipper charges skipperFee
//              of his usual fee and loses only stormDelayK of the usual time to bad weather; sleeping aboard her, you
//              are woken only by weather above sleepStorm (the other boats wake you at 0.55).
//   tender     her ship's boat (rig.shipsBoat): the dinghy right way up on two chocks on her foredeck, between the mainmast and
//              the windlass. At anchor, E by it on deck lowers it over her port side and you row ashore; come back alongside,
//              slow, and E hoists it aboard (shipsboat.js, as on the brigantine and the barque).
import * as THREE from 'three';

export const KETCH = {
  id: 'ketch',
  // ── what she does (wildlife.js, travel.js, modes.js read these) ──
  lab: { near: 300, starsLess: 1, pay: 1.5 },   // within this many metres of her; the requests' star bar comes down by starsLess; fees x pay
  stores: { skipperFee: 0.75, stormDelayK: 0.5, sleepStorm: 0.75 },
  // ── her shipyard entry (shipyard.js appends it to TIERS; stats measured by tests/yard/polars.mjs --tier=<tierOf('ketch')>) ──
  yard: {
    id: 'ketch', name: 'Expedition ketch', price: 30000, crew: 4, holdK: 3.4, lengthM: 15,
    text: 'A 15 metre gaff ketch built for long voyages and research: a deep long keel, a mizzen mast aft of the main, a staysail and a jib on a bowsprit, a wheelhouse and a deckhouse with a lab below. She handles a gale better than any boat but the square-rigged ships and is good all round, though not the fastest at anything. Her lab bench makes the scientist\'s photo requests one star easier and pays 50% more for research while you are within 300 metres of her. Her big stores hold a 200 litre water cask, make a hired skipper 25% cheaper and half as slowed by bad weather, and let you sleep aboard through rougher weather. She carries a tender on her foredeck: at anchor, lower it and row ashore.',
    tune: { hull: 1.4, acc: 0.46, turn: 0.6, turnLag: 0.54, flow: 3.4, heel: 0.6, lee: 0.84, knock: 0.4, gale: 3.5, point: -0.06 }, K: 0.95,
    polar: { close: 0.78, free: 1.1, run: 0.85 },
    stats: { speed: 11.0, turn: 12.4, accel: 11.1, heel: 10 },   // measured: polars.mjs, 14 knots of wind
  },
  slots: [5, 3, 4, 4, 5],
  // her sweeps for the canals (rowing.js ROW_TIERS): three pairs, abreast of the helm, abreast of the deckhouse's after end
  // (between the mizzen's shrouds and the casks) and forward of the main's shrouds, aft of her tender: the dinghy sits right way
  // up on its chocks with its transom at 6.3 (rig.shipsBoat), so a forward pair any further forward swings its handles into its
  // transom at the finish, and any further aft puts its looms on the main's shrouds (tests/row/clear.mjs); she rows like the heavy boat she is.
  // hull, acc and turn are filled from yard.tune below (rowing.js applies the rudder and copper upgrades as a ratio of them).
  row: { name: 'sweeps', pairs: 3, Lo: 7.8, inb: 1.45, blade: 2, z: [-1.43, 2.45, 6.6], period: 4.2, reach: 0.85, eff: 3.2, thrust: 0.62, c1: 0.12, c2: 0.1,
    inertia: 0.7, yaw: 0.09, yawDamp: 0.35, helm: 0.25 },
  // the mangrove canals (mangroves.js BOATS): her beam and the room she needs between the roots to row (tests/row/canals)
  canal: { name: 'expedition ketch', beam: 4.03, room: 10.0 },
  mastH: 16.3, draught: 2.1,   // measured: tests/fleet/ketch-size.mjs (the top of her main's staff; her keel with the deep keel fitted)
  // ── her lines and rig (ship.js RIG). Boat frame: +z forward, the stern at z -3.3, her stem at -3.3 + L. ──
  rig: {
    L: 15.0, beamK: 1.72, bul: 0.4, rise: 0.6, keelK: 1.85, sprit: 3.0, gaff: true, ketch: true, like: 3, headFoot: [0, 1], bowLamp: 0.36, noBurgee: true,
    // B: a full, strong bow and a narrow raked transom over a counter; K: the counter lifts the stern clear of the water, the
    // keel runs long and deep, the forefoot stays down (no cut-away) so she tracks and lies quiet hove-to.
    shape: { B: [0.85, 0.93, 1, 1.02, 1.02, 0.99, 0.94, 1], K: [0.3, 0.3, 0, 0, 0, 0, 0.02, 0.0] },
    // draw: each gaff sail cut fuller than the numbers she was tuned on (a longer gaff peaked lower); drawn only (ship.js "draw")
    masts: [{ z: 1.35, y: 2.5, boom: 3.1, luff: 4.0, gaff: 2.1, gam: 0.76, hounds: 5.3, h: 8.4, rake: 0.08, r: 0.1, name: 'Mizzen', horseZ: 0.15, draw: { gaff: 2.6, gam: 0.92 } },
      { z: 5.9, y: 2.6, boom: 4.0, luff: 6.5, gaff: 3.6, gam: 0.8, hounds: 8.1, h: 12.6, rake: 0.06, r: 0.14, name: 'Mainsail', draw: { gaff: 3.8, gam: 1.1 } }],
    heads: ['Staysail', 'Jib'], hullPorts: [0.4, 2.6, 3.9, 7.0, 8.4],
    // the wheelhouse (dog: the shelter by the helm), the deckhouse with the saloon and the lab below (cabin: 1), the forehatch
    cabin: 1, houses: [{ z0: -0.45, z1: 1.0, w: 0.95, h: 0.95, dog: true },
      { z0: 2.3, z1: 4.9, w: 0.95, h: 0.62, ports: [2.8, 3.5, 4.2], roofDark: true, sky: 3.9, door: true, flueZ: 4.3 },
      { z0: 7.5, z1: 8.15, w: 0.5, h: 0.12, low: true }],
    // Her tender on its chocks on the foredeck (crew.js keeps the crew off it), in three nested boxes from its stern that
    // narrow with its bow and the deck: each stays inside the walkable deck at its forward end, so a walker coming aft from the
    // bow can always step round it (one full-width box to z 9.95 trapped the player forward of it), and they overlap so no
    // seam between them runs through it. tests/fleet/ketch-tender.mjs walks round it and tries to walk through it.
    boxes: [{ x: 0.82, z0: 6.3, z1: 8.9 }, { x: 0.62, z0: 6.3, z1: 9.5 }, { x: 0.35, z0: 6.3, z1: 9.95 }],
    smoker: { x: 1.22, z: -0.7 },   // her smoker (its middle) on the port side deck by the wheelhouse, a hand's breadth off its side (clear of the stowed sweeps)
    fenders: [0.5, 4.7, 8.8],   // (clear of her sweeps' looms: tests/row/clear.mjs)
    post: 0.8, plateY: 0.62,   // her rudder stock shows under the counter; her name sits high on her short transom
    rudderK: 1.3,   // her rudder hangs on the heel of her long keel (hulls.js OWN_KEELS) and stops at its foot (drawn only; ship.js reads keelK for the blade elsewhere)
    // her tender, the ship's boat (ship.js buildShipsBoat, shipsboat.js): the dinghy on chocks on her foredeck, its stern just
    // forward of the mainmast's fife rail and its bow over the windlass (tests/fleet/ketch-tender.mjs measures the gaps), lowered to port
    shipsBoat: { small: 'dinghy', z: 8.1, clear: 0.42, side: 1, chocks: [-0.95, 0.8] },
  },
  // her cabin below the deckhouse (cabins.js SPECS): standing headroom, the saloon aft, the lab bench on the forward bulkhead
  cabin: { sole: -0.6, za: 2.36, zf: 5.1, xs: 0.55, seat: -0.19, shelf: 0.26, berth: -0.15, ladder: 0.12, hatch: 0.58, walkZ1: 4.5 },
};

// Where the game tells this module what is going on (shipyard.js fills near: is the boat that is drawn the ketch, and are you
// aboard her or within m metres of her?). Nothing here reaches into the game itself.
export const KETCH_NOW = { near: (m) => false };   // eslint-disable-line no-unused-vars
/** The lab's numbers while her lab counts for your photos (you are aboard her or near her), else null. */
export const labNow = () => (KETCH_NOW.near(KETCH.lab.near) ? KETCH.lab : null);
/** The stars a request of the scientist's needs, with the lab (or null). Never below one. */
export const labStars = (need, lab) => (lab ? Math.max(1, need - lab.starsLess) : need);
/** A research fee with the lab (or null). */
export const labFee = (coins, lab) => (lab ? Math.round(coins * lab.pay) : coins);
/** Out in her tender near her: the ship's boat is out (sb: state.g.shipsBoat, shipsboat.js, where she lies at anchor), it came
 *  off the ketch (tierId: the shipyard id of sb.tier), and (x, z) is within m metres of her. shipyard.js KETCH_NOW.near uses it. */
export const tenderNear = (sb, tierId, x, z, m) => !!(sb && sb.out && tierId === KETCH.id && Math.hypot(x - sb.x, z - sb.z) < m);
/** Her stores' numbers when the shipyard entry t (TIERS[i]) is the ketch, else null (travel.js). */
export const storesOf = (t) => (t && t.id === KETCH.id ? KETCH.stores : null);

Object.assign(KETCH.row, { hull: KETCH.yard.tune.hull, acc: KETCH.yard.tune.acc, turn: KETCH.yard.tune.turn });

const BRONZE = '#a8743c', OAK = '#8a5a2e', CASK = '#7a5230', HOOP = '#3c3a36';

/** Her own gear on deck. B, D: the hull batch and the details batch; G: her RIG entry; K: ship.js's kit; glass: lit panes. */
export function buildKetchGear(B, D, G, K, glass) {
  const { V, C } = K, dy = K.deckHeight, houses = G.houses;
  const tag = (n) => { B.tag('ketch' + n); D.tag('ketch' + n); };
  // Dorades: cowl vents on boxes on the deckhouse roof (two) and the wheelhouse roof (two), turned aft into the wind's lee.
  tag('dorades');
  const cowl = (x, z, roof, turn) => {
    const y = K.houseTop(G, z) - 0.04;   // (sunk a little into the roof's crown)
    B.box(0.24, 0.1, 0.3, C.trim, x, y + 0.05, z);
    B.rod(V(x, y + 0.1, z), V(x, y + 0.3, z), 0.045, 0.045, C.brass, 8);
    const g = new THREE.TorusGeometry(0.075, 0.045, 6, 10, Math.PI * 0.6);
    B.geo(g, C.brass, B.at(x, y + 0.3, z + turn * 0.075, 0, turn * Math.PI / 2, Math.PI));   // (mirrored for a cowl turned aft)
    B.geo(new THREE.CylinderGeometry(0.09, 0.06, 0.08, 10, 1, true), C.brass, B.at(x, y + 0.36, z + turn * 0.15, turn * Math.PI / 2, 0, 0));
    D.geo(new THREE.CircleGeometry(0.075, 10), '#24201c', D.at(x, y + 0.36, z + turn * 0.19, 0, turn > 0 ? 0 : Math.PI, 0));
  };
  { const h = houses[1]; for (const sx of [1, -1]) cowl(sx * 0.3, h.z1 - 0.28, true, 1); }
  { const h = houses[0]; for (const sx of [1, -1]) cowl(sx * 0.3, h.z0 + 0.42, true, -1); }
  // (Her tender is the ship's boat, rig.shipsBoat: ship.js buildShipsBoat draws it on its chocks.)
  // Water casks in chocks on each side deck, abreast of the deckhouse's forward half: part of her big stores.
  tag('casks');
  for (const sx of [1, -1]) for (const z of [houses[1].z1 - 1.15, houses[1].z1 - 0.5]) {   // (forward on the house's sides, clear of the sweeps worked abreast of its after end)
    const x = sx * Math.min(K.deckEdge(z) - 0.38, houses[1].w + 0.22), y = dy(z) + 0.2;   // (against the house: a clear side deck outboard of them, partboxes.js)
    B.geo(new THREE.CylinderGeometry(0.17, 0.17, 0.5, 10), CASK, B.at(x, y, z, Math.PI / 2, 0, 0));
    B.geo(new THREE.CylinderGeometry(0.2, 0.2, 0.4, 12), CASK, B.at(x, y, z, Math.PI / 2, 0, 0));
    for (const dz of [-0.17, 0.17]) D.geo(new THREE.TorusGeometry(0.19, 0.012, 4, 14), HOOP, D.at(x, y, z + dz));
    B.box(0.42, 0.06, 0.08, OAK, x, dy(z) + 0.03, z - 0.14).box(0.42, 0.06, 0.08, OAK, x, dy(z) + 0.03, z + 0.14);
  }
  // A bronze band down her stem: she was built to meet ice and driftwood.
  tag('stemband');
  { const n = 14, pts = [], TOP = 0.3;
    for (let i = 0; i <= n; i++) {   // along her forefoot and up the stem to just under the bobstay's iron and any figurehead
      const z = lerp(G.bow - 1.1, G.bow, i / n), y = K.keelAt(z);
      if (y > TOP) { const zp = pts[pts.length - 1].z, yp = pts[pts.length - 1].y; pts.push(V(0, TOP, zp + (z - zp) * (TOP - yp) / (y - yp))); break; }
      pts.push(V(0, y, z));
    }
    pts.forEach(K.stem); const y1 = K.sheerAt(G.bow) - 0.34, zAt = (y) => { let a = G.bow - 2, b = G.bow; for (let k = 0; k < 24; k++) { const c = (a + b) / 2; if (K.keelAt(c) < y) a = c; else b = c; } return b; };
    for (let i = 1; i < pts.length; i++) B.rod(pts[i - 1], pts[i], 0.045, 0.045, BRONZE, 5, true);
    B.tag('hullstem'); let a = pts[pts.length - 1];   // and the oak stem above it, up to her head
    for (let i = 1; i <= 6; i++) { const y = lerp(TOP, y1, i / 6), b = K.stem(V(0, y, zAt(y))); b.z += 0.01; B.rod(a, b, 0.05, 0.05, OAK, 5, i === 6); a = b; }
  }
}
const lerp = (a, b, t) => a + (b - a) * t;

// ───────────────────────────── Below: the lab bench ─────────────────────────────
/** What E at the lab bench says (one plain paragraph; cabins.js shows it). */
export function labText() {
  const L = KETCH.lab;
  return `The lab bench: a brass microscope, sample jars and a field notebook. Photos you take aboard her or within ${L.near} metres of her are studied here: Dr Quayle's requests need one star fewer, and research pays half as much again.`;
}
/**
 * The lab bench across the forward end of her saloon, under the chart: a teak bench on a locker of drawers, a microscope, sample
 * jars and a notebook on it, a rack of jars on the bulkhead over it, and a small lamp. c: cabins.js's build context (CABIN_HOOKS).
 * Returns { spots } for cabins.js: E there says what the bench does (labText).
 */
export function buildLabBench(c) {
  const { S, lamps, LAMPS, sole, zf, walkX, codes, COL, B } = c, V = (x, y, z) => new THREE.Vector3(x, y, z);
  // on the starboard half of the forward bulkhead, clear of the store room's door to port
  const xe = S.xs - 0.02, xw = 0.03, xb = (xe - xw) / 2 + 0.03, xm = -(xe + xw) / 2, z0 = zf - 0.4, z1 = zf - 0.004, zc = (z0 + z1) / 2, yt = sole + 0.82;
  B.tag('cabin-lab');
  B.box(2 * xb, 0.04, z1 - z0, COL.teak, xm, yt - 0.02, zc, 0, 0, 0, codes.PANEL);                       // the bench top
  B.box(2 * xb, 0.03, 0.016, COL.woodDark, xm, yt + 0.015, z0 + 0.008, 0, 0, 0, codes.PANEL);           // its fiddle
  B.box(2 * xb - 0.04, yt - 0.04 - sole, 0.02, COL.wood, xm, sole + (yt - 0.04 - sole) / 2, z0 + 0.04, 0, 0, 0, codes.PANEL);   // the locker front
  B.box(2 * xb - 0.04, 0.08, 0.03, COL.woodDark, xm, sole + 0.04, z0 + 0.05, 0, 0, 0, codes.PANEL);     // its toe kick
  for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) {                                            // six drawers with brass pulls
    const x = xm + (k ? -1 : 1) * xb * 0.5, y = sole + 0.2 + i * 0.2;
    B.box(xb * 0.86, 0.16, 0.012, COL.woodDark, x, y, z0 + 0.026, 0, 0, 0, codes.PANEL);
    B.box(0.07, 0.014, 0.016, COL.brass, x, y + 0.03, z0 + 0.015, 0, 0, 0, codes.METAL);
  }
  // the microscope, to port
  { const x = xm + xb * 0.68, z = zc + 0.02, y = yt;
    B.box(0.1, 0.02, 0.13, COL.iron, x, y + 0.01, z, 0, 0, 0, codes.METAL);
    B.rod(V(x, y + 0.02, z + 0.04), V(x, y + 0.17, z + 0.05), 0.012, 0.012, COL.iron, 6);
    B.box(0.08, 0.008, 0.07, COL.iron, x, y + 0.1, z - 0.01, 0, 0, 0, codes.METAL);                    // the stage
    B.rod(V(x, y + 0.12, z - 0.01), V(x, y + 0.28, z + 0.03), 0.017, 0.014, COL.brass, 8, true);         // the tube
    B.rod(V(x, y + 0.28, z + 0.03), V(x, y + 0.31, z + 0.04), 0.011, 0.011, COL.iron, 6, true);          // the eyepiece
    B.geo(new THREE.CylinderGeometry(0.022, 0.022, 0.006, 10), '#d8e4e2', B.at(x, y + 0.035, z - 0.01), codes.METAL);   // the mirror
  }
  // sample jars in a tray, to starboard, and a notebook open between
  { const x0 = xm - xb + 0.05, z = zc + 0.1, y = yt, tints = ['#9cc7b8', '#c4d6a0', '#a9c4d8', '#d8c79c', '#b8d4cc'];
    B.box(0.25, 0.02, 0.12, COL.wood, x0 + 0.095, y + 0.01, z, 0, 0, 0, codes.PANEL);
    for (let i = 0; i < 4; i++) { const x = x0 + i * 0.065;
      B.geo(new THREE.CylinderGeometry(0.025, 0.025, 0.1, 8), tints[i], B.at(x, y + 0.07, z), codes.PAINT);
      B.geo(new THREE.CylinderGeometry(0.027, 0.027, 0.018, 8), COL.brass, B.at(x, y + 0.128, z), codes.METAL); }
    B.box(0.22, 0.012, 0.15, COL.sheet, xm - 0.02, y + 0.006, zc - 0.08, 0, 0.12, 0, codes.PANEL);         // the notebook, open
    B.box(0.006, 0.014, 0.15, '#2c4e6e', xm - 0.02, y + 0.007, zc - 0.08, 0, 0.12, 0, codes.PANEL);
    B.rod(V(xm + 0.11, y + 0.006, zc - 0.14), V(xm + 0.14, y + 0.006, zc - 0.06), 0.004, 0.004, COL.iron, 4);     // a pencil
  }
  // a rack of specimen jars on the bulkhead over the bench (a rail keeps them in at sea)
  { const y = Math.min(yt + 0.36, c.yd(zf) - 0.2), z = z1 - 0.07, w = xb * 0.9, n = 5;   // (under the deck beams)
    B.box(2 * w, 0.02, 0.12, COL.wood, xm, y, z, 0, 0, 0, codes.PANEL);
    B.box(2 * w, 0.016, 0.012, COL.brass, xm, y + 0.07, z - 0.055, 0, 0, 0, codes.METAL);
    for (let i = 0; i < n; i++) { const x = xm - w + (i + 0.5) * (2 * w / n);
      B.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.11, 8), ['#b7d2c8', '#d9cf9e', '#a7c0d6'][i % 3], B.at(x, y + 0.065, z), codes.PAINT);
      B.geo(new THREE.CylinderGeometry(0.031, 0.031, 0.015, 8), COL.woodDark, B.at(x, y + 0.128, z), codes.PANEL); }
  }
  // a small brass lamp on the bench, lit after dark like the cabin's others
  { const x = xm + 0.06, z = zc + 0.13, y = yt;
    B.geo(new THREE.CylinderGeometry(0.035, 0.045, 0.04, 10), COL.brass, B.at(x, y + 0.02, z), codes.METAL);
    B.geo(new THREE.CylinderGeometry(0.02, 0.024, 0.07, 10, 1, true), COL.glowLamp, B.at(x, y + 0.075, z), codes.GLOW);
    if (lamps.length < LAMPS) lamps.push({ local: V(x, y + 0.08, z), col: new THREE.Color('#ffc274'), power: 0.08, flicker: 0.4 });
  }
  return { spots: [{ id: 'lab', x: -Math.min(0.2, walkX), z: S.walkZ1 ?? zf - 0.6, r: 0.42, at: [xm, zc], y: yt, label: 'E use the lab bench', say: labText }], blocks: [{ x0: xm - xb, x1: xm + xb, z0, z1: zf }] };
}

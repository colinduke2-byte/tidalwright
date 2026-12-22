// Tidewright galley and fish-keeping fittings (docs/BOATS.md section 3: "Cooking and food", "Work").
//
// Three kinds of thing live here, so that ship.js and cabins.js only need a few lines each:
//
//  1. The live fish rules. The livewell keeps small fish (under the livewell's size limit, 3, 6 or 10 kg by its tier) in the boat's hold alive; a tank holds only so many
//     (LIVE_SLOTS per boat), live fish sell for more (LIVE_BONUS, market.js) and can be released from the bag screen like any
//     fish. shipyard.js defines state.isLive from isLiveItem(); the ice chest's freshness (shipyard.js ICE_LOSS by tier) stays as it was.
//
//  2. Deck fittings, built into the boat's own batches by ship.js (buildUpgradeParts calls buildDeckFittings): a kettle
//     grill clamped to the stern rail on every keelboat, and a smoker on the schooner and the three-master. E at
//     them opens the cook panel (cooking.js, through GALLEY_USE). deckPlan()
//     gives where they stand (boat space), for the geometry and for cabins.js, which answers E on deck.
//
//  3. Below deck, for cabins.js buildInterior: the galley (counter, sink, a two-burner stove with a kettle and a pot,
//     lockers, pans on the wall), the livewell tank (a glass-fronted tank with the live fish swimming in it) and the ice
//     room. Each takes a run of the starboard side of the saloon; cabins.js lays them out with cabinLayout().
//
// Money, cash and the ledger are not touched here. Nothing here talks to the network.
import * as THREE from 'three';
import { roundBox } from './boatgear.js';
import { JUNK_LIVE, onJunkTier } from './junk.js';
import { BRIG, onBrigTier } from './brig.js';
import { BARQUE, onBarqueTier } from './barque.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ───────────────────────────── 1. Live fish ─────────────────────────────
export const LIVE_BONUS = 1.2;             // live fish sell for a fifth more
export const LIVE_SLOTS = [3, 4, 6, 8, 2, 3, 7, 5, 6, 6, 3];    // live fish each boat's tanks hold: sloop, cutter, schooner, three-master, dinghy, skiff, fishing smack, pearl lugger, catamaran, expedition ketch, racing yacht (the junk's: junk.js)
// The tier whose deck fittings a boat takes (ship.js RIG[].like): the fishing smack's grill and smoker are the classic three-master's.
const KIN = [0, 1, 2, 3, 4, 5, 3, 1, 2, 3, 1], kin = (t) => KIN[t | 0] ?? t;
onJunkTier((t) => { LIVE_SLOTS[t] = JUNK_LIVE; KIN[t] = 3; });   // the junk-rigged trader: the three-master's deck fittings, the biggest tanks
onBrigTier((t) => { LIVE_SLOTS[t] = BRIG.live; KIN[t] = 3; });   // the brigantine (brig.js): the three-master's deck fittings, the biggest tanks
onBarqueTier((t) => { LIVE_SLOTS[t] = BARQUE.live; KIN[t] = 3; });   // the barque (barque.js): the same, and bigger tanks
const slotsOf = (tier) => LIVE_SLOTS[clamp(tier | 0, 0, LIVE_SLOTS.length - 1)];
// kg: the size limit of the fitted livewell (shipyard.js LIVE_KG[level]: 3, 6 or 10 kg); the number of places is the boat's
const smallEnough = (f, kg) => !f.loot && f.method !== 'spear' && f.weight < kg;

/** The live fish of a hold (the first ones in, up to what the tank holds). */
export function liveItems(hold, tier, kg) {
  const out = [], cap = slotsOf(tier);
  for (const f of hold) if (smallEnough(f, kg)) { if (out.length >= cap) break; out.push(f); }
  return out;
}
export function isLiveItem(hold, item, tier, kg) { return liveItems(hold, tier, kg).includes(item); }
/** Does a fish of this weight get a place in the tank right now? (state.addCatch asks before it routes a fresh catch.) */
export function tankHasRoom(hold, tier, entry, kg) { return smallEnough(entry, kg) && liveItems(hold, tier, kg).length < slotsOf(tier); }

// ───────────────────────────── What E says ─────────────────────────────
// Cooking is built (cooking.js, Phase 6): E at the grill, the stove or the smoker opens the cook panel through GALLEY_USE,
// which cooking.js sets and cabins.js asks first. SAY is what E says when cooking.js is not running.
export const GALLEY_USE = { fn: null };   // fn(id) -> true when it handled E at fitting `id` ('grill', 'stove', 'smoker')
// What each galley fitting can do in the kitchen (cooking.js STATIONS): the grill grills (every keelboat), the stove
// boils and stews (cutter and larger), the smoker smokes fish (schooner, three-master, fishing smack).
export const STATION_OF = { grill: 'grill', stove: 'stove', smoker: 'smoker' };
/** The cooking places a boat of this tier carries (ship.js tier numbers; the open boats carry none). */
export function stationsOf(tier) {
  const k = kin(tier); if (!(k >= 0 && k <= 3)) return [];
  return ['grill', ...(k >= 1 ? ['stove'] : []), ...(k >= 2 ? ['smoker'] : [])];
}
export const SAY = {
  grill: 'The stern grill: charcoal in the bowl and a grate for fresh fish.',
  smoker: 'The smoker: a cabinet where fish hang over wood smoke and keep for weeks.',
  stove: 'The galley stove: two burners, with a kettle and a pot on top.',
  sink: 'The galley sink, with a brass tap and a hand pump.',
  icebox: (n) => `The ice chest keeps the hold's fish fresh: they lose their value more slowly.${n ? ` ${n === 1 ? 'One fish is' : `${n} fish are`} on ice in the hold.` : ' The hold is empty.'}`,
  livewell: (n, list, cap, kg) => n
    ? `The livewell holds ${n} of ${cap} live fish: ${list}. Live fish sell for a fifth more at the market. Open your bag with Tab to release any of them.`
    : `The livewell is empty. It keeps small fish under ${kg} kg alive (up to ${cap}), and live fish sell for a fifth more at the market.`,
};
export const LABEL = { grill: 'E cook at the grill', smoker: 'E use the smoker', stove: 'E cook at the stove', sink: 'E look at the sink', icebox: 'E look at the ice chest', livewell: 'E look in the livewell', tank: 'E look in the livewell', ice: 'E look at the ice room' };

// ───────────────────────────── 2. Deck fittings ─────────────────────────────
const TAFF = [0.56, 0.56, 0.22, 0.22];   // ship.js: the stern rail's height above the sheer (geo.taff, when given, is the boat's own: the racing yacht's low rail)
const K = { kettle: '#b23a2b', stove: '#3f4d52', enamel: '#24272b', rim: '#33383d', coal: '#2e2825', grate: '#aab2b6', brass: '#d6a94c', wood: '#8a5a34', iron: '#2c2f33', ironLight: '#4a4f55',
  oak: '#8c5e36', oakDark: '#6b4527', steel: '#9aa4aa', rope: '#e9dcb8' };

/**
 * Where the galley fittings stand on deck, in boat space. geo: { sheer(z), beam(z), half(z, y), bul } (ship.js passes its
 * own faired hull lines, cabins.js the hull mask: near enough for the E reach).
 */
export function deckPlan(tier, geo) {
  const own = tier | 0; tier = kin(tier);
  if (!(tier >= 0 && tier <= 3)) return null;
  const taff = geo.taff ?? TAFF[tier], dz = geo.dz || 0, zr = -3.05 + dz, yr = geo.sheer(zr) + taff, bx = geo.beam(zr) * 0.985 - 0.03;
  const deck = (z) => (geo.deck ? geo.deck(z) : geo.sheer(z) - geo.bul), edge = (z) => geo.half(z, deck(z));   // (geo.deck: a raised sheer leaves the deck below it)
  const P = { tier, rail: { z: zr, y: yr, bx }, grill: null, smoker: null, livewell: null, icebox: null };
  // the kettle grill hangs over the stern from the rail, aft of the cockpit, above the name plate
  const r = own === 0 ? 0.14 : own === 1 || own === 7 ? 0.155 : 0.17, gx = geo.grillX ?? (geo.G && geo.G.cat ? geo.G.grillX : GRILL_X(tier, bx));   // (geo.grillX: the racing yacht's, off the centre line, clear of her tiller)
  P.grill = { x: gx, z: -3.62 + dz, y: Math.max(yr - 0.05, geo.sheer(-3.3 + dz) + 0.3), r };   // (geo.dz: a counter carries the stern aft)
  if (tier >= 2) {
    const at = SMOKER_AT[own] || geo.smoker || (geo.G && geo.G.smoker), sz = at ? at.z : SMOKER_Z[tier], sx = at ? at.x : edge(sz) - SMOKER_IN[tier], y = deck(sz);
    const room = geo.ceil ? geo.ceil(sx, sz) - 0.06 - (y + 0.1) - 0.45 : 0.78;   // the pipe and its cap add 0.45; a boom sweeps over the side deck
    P.smoker = { x: sx, z: sz, y, w: 0.4, d: 0.36, h: clamp(room, 0.42, 0.78) };
  }
  // the livewell and the ice chest are ship.js's (the work parts); their places, for the E reach
  const z = -1.7, ze = [z - 0.31, z + 0.31];
  const fit = (wd) => { if (!tier) return 0.38; const e = Math.min(...ze.map(edge)) - 0.06, ww = Math.min(wd, e - 0.775); return e - ww / 2; };
  P.livewell = { x: fit(0.44), z: tier ? z : z + 0.51 };
  P.icebox = { x: -fit(0.46), z: tier ? z : z + 0.51 };
  return P;
}
const GRILL_X = (tier, bx) => (tier === 0 ? 0.2 : 0);   // clear of the rod holders, the sloop's stern rods and the backstay's feet
const SMOKER_Z = { 2: -0.74, 3: -0.74 }, SMOKER_IN = { 2: 0.3, 3: 0.3 };   // on the port side deck (+x), between the house and the livewell
// A boat whose smoker stands somewhere else (by her own tier): the catamaran's against the port side of her bridge-deck house
// (ship.js RIG[8].houses[0]: 1.15 m its half width at the deck), between its first two ports, in its lee and off her open
// side deck. x is its middle: the house's side, a hand's breadth, half its width (0.4).
const SMOKER_AT = { 8: { x: 1.15 + 0.04 + 0.2, z: 0.55 } };
// (a newer boat gives her own as RIG[].smoker, { x, z }: geo.smoker from ship.js, geo.G from cabins.js. The expedition ketch's.)

/** The deck E spots (boat space) for the fittings that are on this boat. up: the fitted parts. */
export function deckSpots(tier, up, geo) {
  const P = deckPlan(tier, geo); if (!P) return [];
  const out = [{ id: 'grill', x: P.grill.x, z: P.rail.z + 0.1, r: 0.7 }];
  if (P.smoker) out.push({ id: 'smoker', x: P.smoker.x, z: P.smoker.z, r: 0.6 });
  if (up && up.livewell) out.push({ id: 'livewell', x: P.livewell.x, z: P.livewell.z, r: 0.6 });
  if (up && up.icebox) out.push({ id: 'icebox', x: P.icebox.x, z: P.icebox.z, r: 0.6 });
  return out;
}

/**
 * The grill (every keelboat) and the smoker (schooner, three-master), built into ship.js's batches.
 * B: the hull batch (always drawn), D: the detail batch (near only); both are ship.js makeBatch() objects.
 */
export function buildDeckFittings(B, D, tier, geo) {
  const P = deckPlan(tier, geo); if (!P) return;
  kettleGrill(B, D, P);
  if (P.smoker) ironSmoker(B, D, P.smoker);
}

function kettleGrill(B, D, P) {
  const { x, y, z, r } = P.grill, { y: yr, z: zr } = P.rail;
  B.tag('grill'); D.tag('grill');
  // the bowl (a lower hemisphere with its rim at y), a ring round the rim, the bed of coals and the grate
  B.geo(new THREE.SphereGeometry(r, 14, 7, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), K.kettle, B.at(x, y, z));
  B.geo(new THREE.CylinderGeometry(r * 0.985, r * 0.985, 0.012, 16), K.coal, B.at(x, y - 0.03, z));
  D.geo(new THREE.TorusGeometry(r, 0.008, 5, 18), K.rim, D.at(x, y, z, Math.PI / 2, 0, 0));
  D.geo(new THREE.CylinderGeometry(r * 0.95, r * 0.95, 0.008, 16), K.grate, D.at(x, y - 0.012, z));
  for (let k = 0; k < 5; k++) { const dx = (k - 2) * 0.062; D.box(0.006, 0.006, 2 * Math.sqrt(r * r * 0.9 - dx * dx), K.ironLight, x + dx, y - 0.004, z); }   // the grate's bars
  // the lid stands open behind the bowl (hinged on the side toward the rail), its rim facing aft
  const a = Math.PI * 0.47, hy = r * Math.sin(a), hz = r - r * Math.cos(a);
  B.geo(new THREE.SphereGeometry(r * 1.03, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), K.kettle, B.at(x, y + hy, z + hz, a, 0, 0));
  B.geo(new THREE.CylinderGeometry(r * 1.03, r * 1.03, 0.012, 16), K.rim, B.at(x, y + hy, z + hz, a, 0, 0));
  { const lr = r * 1.03, ax = V(0, Math.cos(a), Math.sin(a)), c = V(x, y + hy, z + hz).addScaledVector(ax, lr + 0.012); D.geo(new THREE.SphereGeometry(0.02, 6, 4), K.brass, D.at(c.x, c.y, c.z)); }   // the vent knob on the lid's crown
  for (const sx of [-1, 1]) D.rod(V(x + sx * 0.07, y + 0.02, z - r * 0.97), V(x + sx * 0.07, y + 0.02, z - r - 0.06), 0.008, 0.008, K.iron, 4, true);   // a wooden handle on two stubs
  D.rod(V(x - 0.075, y + 0.02, z - r - 0.06), V(x + 0.075, y + 0.02, z - r - 0.06), 0.011, 0.011, K.oak, 5, true);
  // the mount: a clamp on the rail bar and two arms to the bowl's side, a post to its base
  B.box(0.1, 0.08, 0.07, K.iron, x, yr, zr - 0.02);
  for (const s of [-1, 1]) B.rod(V(x + s * 0.045, yr - 0.015, zr - 0.04), V(x + s * 0.06, y - r * 0.55, z + r * 0.78), 0.011, 0.011, K.iron, 5, true);
  B.rod(V(x, yr - 0.02, zr - 0.04), V(x, y - r * 0.9, z + r * 0.25), 0.014, 0.014, K.iron, 5, true);
}

function ironSmoker(B, D, S) {
  const { x, z, y, w, d, h } = S, leg = 0.1, yb = y + leg, yt = yb + h;
  B.tag('smoker'); D.tag('smoker');
  // a tall iron cabinet on four short legs, bolted down: body, a plinth, and a door on its forward face
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(0.04, leg + 0.01, 0.04, K.iron, x + sx * (w / 2 - 0.03), y + leg / 2, z + sz * (d / 2 - 0.03));
  roundBox(B, w, h, d, K.stove, x, yb + h / 2, z, 0.06);
  roundBox(B, w + 0.03, 0.03, d + 0.03, K.iron, x, yb + 0.015, z, 0.07, 0.008);
  for (const u of [0.14, 0.9]) roundBox(D, w + 0.012, 0.016, d + 0.012, K.brass, x, yb + h * u, z, 0.065, 0.004);
  roundBox(B, w + 0.04, 0.045, d + 0.04, K.iron, x, yt + 0.02, z, 0.08, 0.025);   // the lid
  // the door (a lighter panel, stood off the face a little) with louvres, two strap hinges and a latch
  const zf = z + d / 2;
  D.box(w - 0.08, h * 0.62, 0.016, K.oakDark, x, yb + h * 0.5, zf + 0.008);
  for (let k = 0; k < 6; k++) D.box(w - 0.14, 0.012, 0.012, K.oak, x, yb + h * 0.26 + k * 0.058, zf + 0.022, -0.35, 0, 0);
  for (const hy of [0.16, 0.5]) D.box(0.07, 0.022, 0.012, K.brass, x - w / 2 + 0.05, yb + h * hy + h * 0.14, zf + 0.02);
  D.box(0.02, 0.07, 0.014, K.brass, x + w / 2 - 0.07, yb + h * 0.5, zf + 0.022);
  // a small firebox behind it (toward the stern), with the smoke pipe up from the lid under a rain cap
  const fz = z - d / 2 - 0.07;
  B.box(0.2, 0.18, 0.16, K.ironLight, x, yb + 0.09, fz);
  D.box(0.12, 0.1, 0.012, K.enamel, x, yb + 0.09, fz - 0.082);
  B.rod(V(x, yt + 0.03, z - 0.04), V(x, yt + 0.36, z - 0.04), 0.036, 0.036, K.iron, 8, true);
  B.geo(new THREE.ConeGeometry(0.07, 0.06, 8), K.iron, B.at(x, yt + 0.4, z - 0.04));
  D.rod(V(x, yt + 0.36, z - 0.04), V(x, yt + 0.38, z - 0.04), 0.05, 0.05, K.ironLight, 8, true);
  // a dial thermometer above the door
  D.geo(new THREE.CylinderGeometry(0.034, 0.034, 0.014, 12), K.brass, D.at(x, yb + h * 0.88, zf + 0.008, Math.PI / 2, 0, 0));
  D.geo(new THREE.CylinderGeometry(0.027, 0.027, 0.004, 12), '#f3ead6', D.at(x, yb + h * 0.88, zf + 0.017, Math.PI / 2, 0, 0));
}

// ───────────────────────────── 3. Below deck ─────────────────────────────
// What each run of the starboard side (-x) is, from the ladder forward. A part that is not fitted leaves its run to the saloon
// (settee, lockers and the bookshelf), which cabins.js builds as before.
export const GALLEY_LEN = { 1: 1.18, 2: 1.0, 3: 1.22, 6: 1.0 };      // the counter with the sink and the stove
const TANK_LEN = { 2: 0.46, 3: 0.5, 6: 0.46 }, ICE_LEN = { 2: 0.36, 3: 0.38, 6: 0.36 };
onJunkTier((t) => { GALLEY_LEN[t] = 1.1; TANK_LEN[t] = 0.48; ICE_LEN[t] = 0.38; });   // the junk-rigged trader's poop cabin

/**
 * The starboard side's runs: [{ kind: 'galley' | 'tank' | 'ice' | 'fill', z0, z1 }] from za to zEnd (the heater or the forward end).
 * No galley on the sloop's cuddy (tier 0).
 */
export function cabinLayout(tier, up, za, zEnd) {
  if (!GALLEY_LEN[tier] && tier !== kin(tier)) tier = kin(tier);   // a newer boat with no runs of her own lays out like her kin (the expedition ketch: the three-master)
  if (!GALLEY_LEN[tier]) return [{ kind: 'fill', z0: za, z1: zEnd }];
  const runs = []; let z = za;
  const add = (kind, len) => { const z1 = Math.min(zEnd, z + len); if (z1 > z + 1e-3) runs.push({ kind, z0: z, z1 }); z = z1; };
  add('galley', GALLEY_LEN[tier]);
  if (TANK_LEN[tier]) { if (up.livewell) add('tank', TANK_LEN[tier]); else add('fill', TANK_LEN[tier]); }
  if (ICE_LEN[tier]) { if (up.icebox) add('ice', ICE_LEN[tier]); else add('fill', ICE_LEN[tier]); }
  if (z < zEnd - 1e-3) add('fill', zEnd - z);
  const out = [];
  for (const r of runs) { const p = out[out.length - 1]; if (p && p.kind === 'fill' && r.kind === 'fill') p.z1 = r.z1; else out.push({ ...r }); }
  return out;
}

export const plaque = (text, sub) => (g, w, h) => {
  g.fillStyle = '#c99a3f'; g.fillRect(0, 0, w, h);
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,240,190,0.55)'); gr.addColorStop(0.5, 'rgba(255,240,190,0)'); gr.addColorStop(1, 'rgba(90,55,10,0.35)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#6b4a14'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10);
  g.fillStyle = '#3d2a08'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold ${Math.round(h * 0.5)}px serif`; g.fillText(text, w / 2, h * (sub ? 0.4 : 0.52));
  if (sub) { g.font = `${Math.round(h * 0.22)}px serif`; g.fillText(sub, w / 2, h * 0.78); }
};

/**
 * The galley counter on the starboard side (-x) from z0 to z1: lockers under it, a sink (aft), a gimballed two-burner stove with a
 * pot and a kettle (forward), a fiddle round the edge, pans on the wall and a lamp over the sink. c is cabins.js's context.
 * Returns where the sink and the stove are, for the E spots.
 */
export function galleyUnit(c, z0, z1) {
  const { B, sole, xs, xh, COL, K: code } = c, up = V(0, 1, 0), yt = sole + (c.counter ?? 0.78), len = z1 - z0, mid = (z0 + z1) / 2;   // (c.counter: a sitting cabin's lower counter)
  B.tag('cabin-galley');
  c.locker(-1, xs, sole + 0.002, yt, z0, z1, 3); B.tag('cabin-galley');
  B.box(0.022, 0.05, len, COL.woodDark, -(xs - 0.01), sole + 0.025, mid, 0, 0, 0, code.PANEL);                  // toe kick
  B.box(0.02, 0.04, len - 0.02, COL.wood, -xs + 0.01, yt + 0.02, mid, 0, 0, 0, code.PANEL);                       // the fiddle on the front edge
  const strip = (za, zb, xa, xb, y = yt, col = COL.teak, cd = code.PANEL) => {   // a piece of top between x = -xa and -xb ('hull' = to the hull)
    const xo = (v, z) => (v === 'hull' ? xh(z, y) : v);
    c.run(za, zb, (a, b) => B.quad(V(-xa, y, a), V(-xa, y, b), V(-xo(xb, b), y, b), V(-xo(xb, a), y, a), col, up, up, up, up, cd));
  };
  // the counter top, with the sink's hole (aft) and the steel plate round it
  const sc = z0 + 0.3, sa = sc - 0.19, sb = sc + 0.19, bx0 = xs + 0.06, bx1 = xs + 0.38;
  strip(z0, sa, xs - 0.02, 'hull'); strip(sb, z1, xs - 0.02, 'hull');
  strip(sa, sb, xs - 0.02, bx0 - 0.03); strip(sa, sb, bx1 + 0.03, 'hull');
  for (const [za, zb] of [[sa, sa + 0.03], [sb - 0.03, sb]]) strip(za, zb, bx0 - 0.03, bx1 + 0.03, yt + 0.004, K_STEEL, code.METAL);
  for (const [xa, xb] of [[bx0 - 0.03, bx0], [bx1, bx1 + 0.03]]) strip(sa + 0.03, sb - 0.03, xa, xb, yt + 0.004, K_STEEL, code.METAL);
  // the basin: four steel walls and a floor, a drain
  const yf = yt - 0.14, st = K_STEEL;
  const wall = (a, b, n) => B.quad(a, V(b.x, a.y, b.z), V(b.x, yf, b.z), V(a.x, yf, a.z), st, n, n, n, n, code.METAL);
  wall(V(-bx0, yt, sa + 0.03), V(-bx1, yt, sa + 0.03), V(0, 0, 1)); wall(V(-bx1, yt, sb - 0.03), V(-bx0, yt, sb - 0.03), V(0, 0, -1));
  B.quad(V(-bx0, yt, sb - 0.03), V(-bx0, yt, sa + 0.03), V(-bx0, yf, sa + 0.03), V(-bx0, yf, sb - 0.03), st, V(-1, 0, 0), V(-1, 0, 0), V(-1, 0, 0), V(-1, 0, 0), code.METAL);
  B.quad(V(-bx1, yt, sa + 0.03), V(-bx1, yt, sb - 0.03), V(-bx1, yf, sb - 0.03), V(-bx1, yf, sa + 0.03), st, V(1, 0, 0), V(1, 0, 0), V(1, 0, 0), V(1, 0, 0), code.METAL);
  B.quad(V(-bx0, yf, sa + 0.03), V(-bx1, yf, sa + 0.03), V(-bx1, yf, sb - 0.03), V(-bx0, yf, sb - 0.03), '#7f898f', up, up, up, up, code.METAL);
  B.geo(new THREE.CylinderGeometry(0.022, 0.022, 0.004, 10), '#2a2f33', B.at(-(bx0 + bx1) / 2, yf + 0.003, sc));
  // the tap: a brass goose-neck on the outboard side of the basin, a pump handle beside it
  const tx = -(bx1 + 0.08);
  B.rod(V(tx, yt, sc), V(tx, yt + 0.2, sc), 0.016, 0.014, COL.brass, 6, true);
  B.rod(V(tx, yt + 0.2, sc), V(tx + 0.1, yt + 0.22, sc), 0.012, 0.012, COL.brass, 6, true);
  B.rod(V(tx + 0.1, yt + 0.22, sc), V(tx + 0.12, yt + 0.16, sc), 0.012, 0.012, COL.brass, 6, true);
  B.rod(V(tx, yt + 0.19, sc - 0.03), V(tx, yt + 0.19, sc + 0.03), 0.007, 0.007, COL.brass, 4, true);
  B.rod(V(tx - 0.07, yt, sc + 0.1), V(tx - 0.07, yt + 0.12, sc + 0.1), 0.012, 0.012, COL.brass, 5, true);
  B.rod(V(tx - 0.07, yt + 0.12, sc + 0.1), V(tx - 0.03, yt + 0.18, sc + 0.1), 0.008, 0.008, COL.woodDark, 5, true);
  // the stove: an iron box with two burners, a pot grid and a rail round it, brass knobs on its front
  const zs0 = Math.max(sb + 0.14, z1 - 0.58), zs1 = z1 - 0.07, zc = (zs0 + zs1) / 2, sx0 = xs + 0.06, sx1 = xs + 0.46, scx = -(sx0 + sx1) / 2, sy = yt + 0.09;
  B.box(sx1 - sx0, 0.09, zs1 - zs0, COL.iron, scx, yt + 0.045, zc, 0, 0, 0, code.METAL);
  B.box(sx1 - sx0 + 0.02, 0.012, zs1 - zs0 + 0.02, COL.iron, scx, sy + 0.006, zc, 0, 0, 0, code.METAL);
  const bz = [zc - (zs1 - zs0) * 0.25, zc + (zs1 - zs0) * 0.25];
  for (const z of bz) {
    B.geo(new THREE.TorusGeometry(0.052, 0.008, 5, 16), '#6a5f55', B.at(scx, sy + 0.015, z, Math.PI / 2, 0, 0), code.METAL);
    B.geo(new THREE.TorusGeometry(0.03, 0.006, 5, 12), '#6a5f55', B.at(scx, sy + 0.013, z, Math.PI / 2, 0, 0), code.METAL);
    for (const a of [0, Math.PI / 2]) B.box(0.19, 0.012, 0.012, COL.iron, scx, sy + 0.04, z, 0, a, 0, code.METAL);
  }
  for (const z of bz) B.geo(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 8), COL.brass, B.at(-(sx0 - 0.005), yt + 0.045, z, 0, 0, Math.PI / 2), code.METAL);
  const rail = (a, b) => B.rod(a, b, 0.006, 0.006, COL.brass, 4, true);
  for (const [px, pz] of [[sx0 + 0.015, zs0 + 0.015], [sx0 + 0.015, zs1 - 0.015], [sx1 - 0.015, zs0 + 0.015], [sx1 - 0.015, zs1 - 0.015]]) rail(V(-px, sy, pz), V(-px, sy + 0.1, pz));
  for (const y of [sy + 0.1]) { rail(V(-(sx0 + 0.015), y, zs0 + 0.015), V(-(sx0 + 0.015), y, zs1 - 0.015)); rail(V(-(sx1 - 0.015), y, zs0 + 0.015), V(-(sx1 - 0.015), y, zs1 - 0.015)); rail(V(-(sx0 + 0.015), y, zs0 + 0.015), V(-(sx1 - 0.015), y, zs0 + 0.015)); rail(V(-(sx0 + 0.015), y, zs1 - 0.015), V(-(sx1 - 0.015), y, zs1 - 0.015)); }
  // a pot with its lid on the aft burner, the copper kettle on the forward one
  const py = sy + 0.052;
  B.geo(new THREE.CylinderGeometry(0.07, 0.066, 0.11, 14), '#4d565c', B.at(scx, py + 0.055, bz[0]), code.METAL);
  B.geo(new THREE.CylinderGeometry(0.074, 0.074, 0.012, 14), '#59636a', B.at(scx, py + 0.116, bz[0]), code.METAL);
  B.geo(new THREE.SphereGeometry(0.014, 6, 4), COL.woodDark, B.at(scx, py + 0.13, bz[0]));
  for (const s of [-1, 1]) B.geo(new THREE.TorusGeometry(0.02, 0.006, 4, 8), COL.iron, B.at(scx, py + 0.09, bz[0] + s * 0.078, 0, Math.PI / 2, 0), code.METAL);
  B.geo(new THREE.SphereGeometry(0.075, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), '#c8693c', B.at(scx, py + 0.034, bz[1], 0, 0, 0, 1, 1, 1), code.METAL);
  B.geo(new THREE.CylinderGeometry(0.058, 0.07, 0.04, 12), '#c8693c', B.at(scx, py + 0.01, bz[1]), code.METAL);
  B.rod(V(scx + 0.05, py + 0.06, bz[1] - 0.02), V(scx + 0.12, py + 0.1, bz[1] - 0.04), 0.014, 0.008, '#c8693c', 5, true);
  B.geo(new THREE.TorusGeometry(0.055, 0.006, 4, 12, Math.PI), COL.iron, B.at(scx, py + 0.075, bz[1], 0, Math.PI / 2, 0), code.METAL);
  // a tin mug by the sink; two pans and a ladle hung on the house wall above the counter
  B.geo(new THREE.CylinderGeometry(0.035, 0.032, 0.08, 10), '#e7e2d6', B.at(-(xs + 0.2), yt + 0.04, sb + 0.1));
  B.geo(new THREE.TorusGeometry(0.022, 0.007, 5, 10), '#e7e2d6', B.at(-(xs + 0.2) - 0.04, yt + 0.045, sb + 0.1, 0, Math.PI / 2, 0));
  const wy = yt + 0.46;
  for (const [z, r, col] of [[zs0 + 0.08, 0.1, COL.iron], [zs0 + 0.34, 0.075, '#4d565c']]) {
    const wall = (y) => -((c.counter != null && y < c.yd(z) ? xh(z, y) : c.xWall(y, z)) - 0.014), y = c.counter != null ? Math.max(wy - 0.12, c.yd(z) + r + 0.04) : wy - 0.12, yh = y + r + 0.15;   // (on the hull lining where it hangs below the side deck)
    B.geo(new THREE.CylinderGeometry(r, r * 0.86, 0.026, 16), col, B.at(wall(y) + 0.008, y, z, 0, 0, -Math.PI / 2), code.METAL);
    B.rod(V(wall(y + r) + 0.012, y + r - 0.01, z), V(wall(yh) + 0.012, yh, z), 0.009, 0.011, COL.woodDark, 6, true);   // hung by its handle on a brass hook
    B.rod(V(wall(yh) - 0.01, yh - 0.012, z), V(wall(yh) + 0.035, yh - 0.012, z), 0.005, 0.005, COL.brass, 5);
  }
  // a brass oil lamp on gimbals on the hull over the sink
  const lz = sc, ly = yt + 0.22, lx = -(xh(lz, yt + 0.25) - 0.09);
  B.box(0.09, 0.02, 0.02, COL.brass, lx - 0.04, ly - 0.02, lz, 0, 0, 0, code.METAL);
  B.geo(new THREE.CylinderGeometry(0.035, 0.04, 0.05, 10), COL.brass, B.at(lx, ly - 0.06, lz), code.METAL);
  c.Bg.geo(new THREE.CylinderGeometry(0.028, 0.035, 0.1, 10, 1, true), '#ffffff', c.Bg.at(lx, ly + 0.01, lz));
  B.geo(new THREE.CylinderGeometry(0.012, 0.012, 0.07, 5), COL.glowLamp, B.at(lx, ly, lz), code.GLOW);
  c.lamps.push({ local: V(lx, ly, lz), col: new THREE.Color('#ffb25e'), power: 0.11, flicker: 1.3 });
  // fiddles at the counter's two ends (the front one is above), so nothing slides off in a seaway
  B.tag('cabin-galley-fiddles');
  for (const [z, d] of [[z0 + 0.012, 1], [z1 - 0.012, -1]]) { const xa = xs - 0.01, xb = xh(z, yt) - 0.02; if (xb > xa + 0.05) B.box(xb - xa, 0.045, 0.018, COL.wood, -(xa + xb) / 2, yt + 0.022, z + d * 0.0, 0, 0, 0, code.PANEL); }
  // the stove hangs in gimbals: an iron cradle at each end with its pivot pin, so it stays level as she heels
  for (const z of [zs0 - 0.018, zs1 + 0.018]) {
    B.box(sx1 - sx0 - 0.06, 0.016, 0.012, COL.iron, scx, yt + 0.01, z, 0, 0, 0, code.METAL);
    B.box(0.016, 0.12, 0.012, COL.iron, scx, yt + 0.06, z, 0, 0, 0, code.METAL);
    B.geo(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 8), COL.brass, B.at(scx, yt + 0.11, z, Math.PI / 2, 0, 0), code.METAL);
  }
  // a fiddled plate rack between the sink and the stove, where there is room: plates on edge behind a bar
  const r0 = sb + 0.16, r1 = zs0 - 0.04, ry = yt + 0.04;   // (clear of the mug by the sink)
  if (r1 - r0 > 0.16) {
    const rx = -(xs + 0.33), rc = (r0 + r1) / 2, n = Math.min(6, Math.floor((r1 - r0 - 0.04) / 0.035));
    B.box(0.2, 0.012, r1 - r0, COL.wood, rx, ry - 0.034, rc, 0, 0, 0, code.PANEL);
    for (const dx of [-0.08, 0.08]) B.box(0.012, 0.09, r1 - r0, COL.wood, rx + dx, ry, rc, 0, 0, 0, code.PANEL);
    for (let i = 0; i < n; i++) B.geo(new THREE.CylinderGeometry(0.085, 0.085, 0.012, 14), i % 2 ? '#e9e3d4' : '#d8e2e6', B.at(rx, ry + 0.06, r0 + 0.04 + i * 0.035, Math.PI / 2, 0, 0), code.PAINT);
  }
  return { sink: { z: sc }, stove: { z: zc, z0: zs0, z1: zs1 } };
}
const K_STEEL = '#aeb7bc';

/**
 * The livewell tank on the starboard side from z0 to z1: a cabinet with the tank on top, glass to the walkway, the live fish
 * inside, a lamp over the water and a brass plate. Returns the swim box for the fish.
 */
export function tankUnit(c, z0, z1, tier) {
  const { B, Bg, sole, xs, xh, COL, K: code } = c, up = V(0, 1, 0), yt = sole + 0.78, mid = (z0 + z1) / 2;
  B.tag('cabin-tank');
  c.locker(-1, xs, sole + 0.002, yt, z0, z1, 1); B.tag('cabin-tank');
  B.box(0.022, 0.05, z1 - z0, COL.woodDark, -(xs - 0.01), sole + 0.025, mid, 0, 0, 0, code.PANEL);
  c.run(z0, z1, (a, b) => B.quad(V(-xs + 0.02, yt, a), V(-xs + 0.02, yt, b), V(-xh(b, yt), yt, b), V(-xh(a, yt), yt, a), COL.teak, up, up, up, up, code.PANEL));
  // the tank: x from tx0 (the glass) to tx1 (the back), z0+0.04 to z1-0.04, 0.34 tall on the counter
  const tx0 = xs + 0.05, tx1 = xs + 0.4, tz0 = z0 + 0.04, tz1 = z1 - 0.04, th = 0.34, ty0 = yt + 0.02, ty1 = yt + th;
  const water = '#2a86a3', deep = '#1f6f8c', sand = '#d9c9a0';
  const f = (a, b, cc, d, col, n) => B.quad(a, b, cc, d, col, n, n, n, n, code.PAINT);
  f(V(-tx0, ty0, tz0), V(-tx1, ty0, tz0), V(-tx1, ty0, tz1), V(-tx0, ty0, tz1), sand, up);                                  // sand floor
  f(V(-tx1, ty0, tz0), V(-tx1, ty1, tz0), V(-tx1, ty1, tz1), V(-tx1, ty0, tz1), deep, V(1, 0, 0));                           // back
  f(V(-tx0, ty0, tz0), V(-tx1, ty0, tz0), V(-tx1, ty1, tz0), V(-tx0, ty1, tz0), water, V(0, 0, 1));                          // aft end
  f(V(-tx1, ty0, tz1), V(-tx0, ty0, tz1), V(-tx0, ty1, tz1), V(-tx1, ty1, tz1), water, V(0, 0, -1));                         // forward end
  // frame: a wooden base ring, four corner posts, a top rim, and a lid over the back half
  const wood = COL.wood, wy = (ty0 + ty1) / 2;
  B.box(tx1 - tx0 + 0.06, 0.03, tz1 - tz0 + 0.06, wood, -(tx0 + tx1) / 2, ty0 - 0.015, mid, 0, 0, 0, code.PANEL);
  for (const [px, pz] of [[tx0, tz0], [tx0, tz1], [tx1, tz0], [tx1, tz1]]) B.box(0.035, th + 0.04, 0.035, wood, -px, wy, pz, 0, 0, 0, code.PANEL);
  B.box(0.03, 0.03, tz1 - tz0 + 0.06, wood, -tx0, ty1 + 0.015, mid, 0, 0, 0, code.PANEL);
  B.box(0.03, 0.03, tz1 - tz0 + 0.06, wood, -tx1, ty1 + 0.015, mid, 0, 0, 0, code.PANEL);
  for (const z of [tz0, tz1]) B.box(tx1 - tx0, 0.03, 0.03, wood, -(tx0 + tx1) / 2, ty1 + 0.015, z, 0, 0, 0, code.PANEL);
  B.box((tx1 - tx0) * 0.5, 0.025, tz1 - tz0, wood, -(tx0 + tx1) / 2 - (tx1 - tx0) * 0.25, ty1 + 0.04, mid, 0, 0, 0, code.PANEL);   // the lid, over the back half
  Bg.box(0.006, th - 0.02, tz1 - tz0 - 0.03, '#ffffff', -tx0, wy, mid);                                                        // the glass front
  Bg.box(tx1 - tx0, 0.004, tz1 - tz0, '#ffffff', -(tx0 + tx1) / 2, ty1 - 0.045, mid);                                          // the water's surface
  // weed and a shell on the sand
  for (const [dz, hh] of [[-0.12, 0.17], [0.08, 0.12], [0.14, 0.2]]) B.geo(new THREE.ConeGeometry(0.018, hh, 5), '#4f8f4b', B.at(-(tx1 - 0.06), ty0 + hh / 2, mid + dz));
  B.geo(new THREE.ConeGeometry(0.03, 0.06, 7), '#f2c9a8', B.at(-(tx0 + 0.07), ty0 + 0.03, mid - 0.06, 0, 0, Math.PI / 2));
  // an air pump on the counter with a hose into the tank
  const px = -(xh(z1 - 0.08, yt) - 0.18);
  B.box(0.09, 0.07, 0.07, COL.iron, px, yt + 0.035, z1 - 0.08, 0, 0, 0, code.METAL);
  B.rod(V(px + 0.04, yt + 0.06, z1 - 0.08), V(-(tx1 + 0.01), ty1 + 0.0, tz1 - 0.05), 0.006, 0.006, '#d8d2c4', 4, true);
  // the lamp over the water (a strip under the lid's front edge) and the brass plate on the cabinet
  B.box(0.02, 0.012, tz1 - tz0 - 0.08, COL.glowLamp, -(tx0 + tx1) / 2 - 0.04, ty1 + 0.02, mid, 0, 0, 0, code.GLOW);
  c.lamps.push({ local: V(-(tx0 + tx1) / 2, ty1 + 0.1, mid), col: new THREE.Color('#8fe0ff'), power: 0.07, flicker: 0.3 });
  c.plate('tank', 'Livewell', null, -xs + 0.006, yt - 0.2, mid, 0.26, 0.07, 1);
  return { box: { x0: -tx1 + 0.05, x1: -tx0 - 0.04, y0: ty0 + 0.07, y1: ty1 - 0.08, z0: tz0 + 0.05, z1: tz1 - 0.05 }, z: mid, zr: (z1 - z0) / 2 };
}

/**
 * The ice room on the starboard side from z0 to z1: on the schooner a built-in chest with a thick white lid, on the
 * three-master a tall cold cupboard with a heavy door. A cold lamp over it.
 */
export function iceUnit(c, z0, z1, tier) {
  const { B, sole, xs, xh, xWall, yd, yc, COL, K: code } = c, up = V(0, 1, 0), yt = sole + 0.78, mid = (z0 + z1) / 2, tall = tier === 3;   // (the three-master's tall ice room; the smack's is the schooner's)
  const pale = '#e6eef0', blue = '#5f8ea6', white = '#f7fbfc';
  B.tag('cabin-ice');
  if (!tall) {
    B.box(0.02, yt - sole, z1 - z0, pale, -(xs - 0.01), (sole + yt) / 2, mid, 0, 0, 0, code.PAINT);                      // the chest's white front
    B.box(0.022, 0.05, z1 - z0, COL.woodDark, -(xs - 0.012), sole + 0.025, mid, 0, 0, 0, code.PANEL);
    c.run(z0, z1, (a, b) => B.quad(V(-xs + 0.02, yt, a), V(-xs + 0.02, yt, b), V(-xh(b, yt), yt, b), V(-xh(a, yt), yt, a), COL.teak, up, up, up, up, code.PANEL));
    const lw = 0.62, lh = 0.08;                                                                                          // the thick lid, hinged on the outboard side
    B.box(lw, lh, z1 - z0 - 0.03, white, -(xs + lw / 2 - 0.02), yt + lh / 2, mid, 0, 0, 0, code.PAINT);
    B.box(lw + 0.02, 0.015, z1 - z0 - 0.01, blue, -(xs + lw / 2 - 0.02), yt + lh - 0.008, mid, 0, 0, 0, code.PAINT);
    B.box(0.05, 0.012, 0.09, COL.brass, -(xs - 0.02), yt + lh + 0.006, mid, 0, 0, 0, code.METAL);                        // the hasp
    for (const s of [-1, 1]) B.box(0.1, 0.012, 0.05, COL.brass, -(xs + lw - 0.1), yt + lh + 0.006, mid + s * 0.1, 0, 0, 0, code.METAL);   // the hinges
    for (const s of [-1, 1]) B.box(0.02, 0.07, 0.016, COL.brass, -(xs - 0.012), yt - 0.14, mid + s * 0.13, 0, 0, 0, code.METAL);   // strap hinges on the front
    c.plate('ice', 'Ice chest', null, -xs + 0.006, yt - 0.28, mid, 0.26, 0.07, 1);
    // a small brass lamp standing on the lid's outboard end (the deck head is too low to hang one), with a cold bulb
    const lx = -(xs + 0.3), by = yt + 0.08 + 0.012;
    B.geo(new THREE.CylinderGeometry(0.05, 0.06, 0.024, 10), COL.brass, B.at(lx, by + 0.012, mid), code.METAL);
    B.geo(new THREE.CylinderGeometry(0.032, 0.032, 0.1, 10, 1, true), '#e9f6fb', B.at(lx, by + 0.074, mid), code.PAINT);
    B.geo(new THREE.SphereGeometry(0.026, 8, 6), '#d8f1ff', B.at(lx, by + 0.07, mid), code.GLOW);
    B.geo(new THREE.CylinderGeometry(0.02, 0.045, 0.03, 10), COL.brass, B.at(lx, by + 0.139, mid), code.METAL);
    c.lamps.push({ local: V(lx, by + 0.09, mid), col: new THREE.Color('#bfe6ff'), power: 0.05, flicker: 0.1 });
    return { z: mid, zr: (z1 - z0) / 2 };
  }
  // the ice room: floor to head height, the door in its front, thick gaskets, a brass latch
  const yT = sole + 1.56;
  B.box(0.03, yT - sole, z1 - z0, pale, -(xs - 0.015), (sole + yT) / 2, mid, 0, 0, 0, code.PAINT);                       // front, 3 cm thick of insulation
  B.box(0.022, 0.06, z1 - z0 + 0.004, COL.woodDark, -(xs - 0.012), sole + 0.03, mid, 0, 0, 0, code.PANEL);
  const dz = (z1 - z0) - 0.1, dy0 = sole + 0.1, dy1 = yT - 0.12, dyc = (dy0 + dy1) / 2, fx = -(xs - 0.03);
  B.box(0.026, dy1 - dy0, dz, blue, fx + 0.004, dyc, mid, 0, 0, 0, code.PAINT);                                          // the door
  B.box(0.014, dy1 - dy0 + 0.03, 0.02, white, fx + 0.014, dyc, mid - dz / 2 - 0.005, 0, 0, 0, code.PAINT);               // gaskets
  B.box(0.014, dy1 - dy0 + 0.03, 0.02, white, fx + 0.014, dyc, mid + dz / 2 + 0.005, 0, 0, 0, code.PAINT);
  B.box(0.014, 0.02, dz + 0.03, white, fx + 0.014, dy0 - 0.005, mid, 0, 0, 0, code.PAINT);
  B.box(0.014, 0.02, dz + 0.03, white, fx + 0.014, dy1 + 0.005, mid, 0, 0, 0, code.PAINT);
  for (const y of [dy0 + 0.22, dy1 - 0.22]) B.box(0.014, 0.05, dz * 0.55, COL.brass, fx + 0.02, y, mid - dz * 0.2, 0, 0, 0, code.METAL);   // hinge straps
  B.rod(V(fx + 0.03, dyc + 0.05, mid + dz * 0.3), V(fx + 0.06, dyc - 0.1, mid + dz * 0.3), 0.012, 0.012, COL.brass, 5, true);   // the latch lever
  B.geo(new THREE.CylinderGeometry(0.026, 0.026, 0.012, 10), COL.brass, B.at(fx + 0.024, dyc + 0.05, mid + dz * 0.3, 0, 0, Math.PI / 2), code.METAL);
  // the top and the two ends, closing the box to the hull and the house wall
  for (const z of [z0, z1]) {
    const s = new THREE.Shape(), pts = [];
    for (let k = 0; k <= 8; k++) { const y = sole + (yd(z) - sole) * k / 8; pts.push([xh(z, y), y]); }
    s.moveTo(xs, sole); for (const [x, y] of pts) s.lineTo(x, y);
    if (yT > yd(z)) { s.lineTo(xWall(yd(z), z), yd(z)); s.lineTo(xWall(yT, z), yT); }
    s.lineTo(xs, yT); s.closePath();
    c.shapePiece(B, s, (u, v) => [-u, v, z], V(0, 0, z === z0 ? -1 : 1), pale, code.PAINT);
  }
  c.run(z0, z1, (a, b) => B.quad(V(-xs, yT, a), V(-xs, yT, b), V(-xWall(yT, b), yT, b), V(-xWall(yT, a), yT, a), pale, up, up, up, up, code.PAINT));
  c.plate('ice', 'Ice room', null, -xs + 0.008, yT - 0.08, mid, 0.26, 0.07, 1);
  // a caged cold lamp over the door
  B.box(0.05, 0.012, 0.09, COL.iron, -(xs - 0.02), yT + 0.012, mid, 0, 0, 0, code.METAL);
  B.geo(new THREE.SphereGeometry(0.022, 6, 4), '#d8f1ff', B.at(-(xs - 0.05), yT + 0.03, mid), code.GLOW);
  c.lamps.push({ local: V(-(xs - 0.12), yT + 0.02, mid), col: new THREE.Color('#bfe6ff'), power: 0.05, flicker: 0.1 });
  return { z: mid, zr: (z1 - z0) / 2 };
}

// ───────────────────────────── The fish in the tank ─────────────────────────────
const FISH_COLORS = ['#e0823a', '#b9c6cc', '#d6b24a', '#7da9c9', '#c2564b', '#8fb27a', '#d9d2c2', '#b57fb0'];
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
function fishGeometry() {
  const body = new THREE.SphereGeometry(1, 9, 6); body.scale(0.058, 0.026, 0.013);
  const tail = new THREE.ConeGeometry(0.02, 0.042, 4); tail.rotateZ(Math.PI / 2); tail.translate(-0.07, 0, 0); tail.scale(1, 1.6, 0.35);
  const fin = new THREE.ConeGeometry(0.012, 0.03, 4); fin.translate(0.0, 0.03, 0);
  const parts = [body, tail, fin].map((g) => (g.index ? g.toNonIndexed() : g));
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), D = new Float32Array(n);
  let o = 0; for (const g of parts) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; g.dispose(); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('aDeck', new THREE.BufferAttribute(D, 1));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  return geo;
}
/** The live fish swimming in the tank: up to n meshes in the swim box (boat space), shown for the live items. */
export function makeTankFish(material, n, box) {
  const group = new THREE.Group(); group.name = 'cabin-fish';
  const fish = [], tmp = new THREE.Color(), belly = new THREE.Color('#f1ead8');
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(fishGeometry(), material); m.frustumCulled = false; m.visible = false; m.castShadow = m.receiveShadow = false;
    fish.push({ m, ph: i * 2.1 + 0.7, w: 0.35 + 0.07 * (i % 4), lane: (i / Math.max(1, n - 1) - 0.5) });
    group.add(m);
  }
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, cz = (box.z0 + box.z1) / 2, ax = (box.x1 - box.x0) / 2, ay = (box.y1 - box.y0) / 2, az = (box.z1 - box.z0) / 2;
  const pos = (f, t, out) => {
    const s = t * f.w + f.ph;
    out.x = cx + ax * 0.8 * Math.sin(s * 0.6 + f.ph) * 0.9 + f.lane * ax * 0.3;
    out.y = cy + ay * (0.65 * Math.sin(s * 0.8 + f.ph * 1.7) + 0.2 * f.lane);
    out.z = cz + az * 0.92 * Math.sin(s);
    return out;
  };
  const a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 };
  return {
    group, count: 0,
    /** items: the live fish (state items), in the order of the hold. */
    sync(items) {
      this.count = Math.min(n, items.length);
      fish.forEach((f, i) => {
        const it = items[i]; f.m.visible = !!it; if (!it) return;
        const base = tmp.set(FISH_COLORS[hashStr(String(it.speciesId)) % FISH_COLORS.length]).clone(), c = f.m.geometry.attributes.color, p = f.m.geometry.attributes.position;
        for (let k = 0; k < c.count; k++) { const lo = p.getY(k) < -0.004; const col = lo ? belly.clone().lerp(base, 0.25) : base; c.setXYZ(k, col.r, col.g, col.b); }
        c.needsUpdate = true;
        const s = clamp(0.75 + it.weight * 0.22, 0.75, 1.3); f.m.scale.setScalar(s);
      });
    },
    tick(t) {
      for (const f of fish) {
        if (!f.m.visible) continue;
        pos(f, t, a); pos(f, t + 0.05, b);
        f.m.position.set(a.x, a.y, a.z);
        const dx = b.x - a.x, dz = b.z - a.z;
        f.m.rotation.set(0, Math.atan2(-dz, dx), Math.sin(t * 3 + f.ph) * 0.05);
      }
    },
  };
}

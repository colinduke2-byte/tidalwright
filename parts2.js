// Tidewright: the second set of boat parts (Phase 6, fleet wave 2; docs/BOATS.md section 1e). Six parts that make a boat more
// useful, each shown on the boat and each with a plain effect in a system that already exists:
//
//   chair    Fighting chair (deck)            a big fish on the rod tires sooner while you fight it from your own boat (fishing.js, fight.js)
//   hauler   Pot hauler (deck)                your crab and lobster pots can be hauled from further off (activities.js)
//   storm    Storm sails and reefing gear (rig)   she stands up to more wind before a gale overpowers her, and breaking seas knock her about less (ocean.js tune)
//   chart    Chart table and barometer (cabin)    the glass forecasts the weather where she lies, hours ahead (weather.js)
//   bait     Bait tank (work)                 fish bite sooner while she lies at anchor or drifts (fishing.js boat.biteQuiet)
//   casks    Water casks (work)               more fresh water aboard in Survival (modes.js caskExtra)
//
// Most come in basic, good and best, each about three times the price of the one before (docs/PROGRESSION.md). Two have a rare
// fourth that is never for sale: the contest fighting chair (won at the Gullhaven fishing contest, events.js) and the admiral's
// weather station (found with the marine chronometer in a wreck, wrecks.js). A rare part goes to the shipyard's storage.
//
// How it is wired (small hooks only):
//   shipyard.js   UPGRADES gets PARTS2 and KIND_OF gets P2_KIND (new keys at the end: the co-op string lists parts in order);
//                 partFits asks p2Fits for these parts; applyTune calls p2Tune; a rare level is never offered for sale
//   ship.js       refitBoatModel calls buildParts2 after the other parts (its helpers come in as K, ship.js KIT)
//   index.html    createParts2({ ... }) after the shipyard, weather, events, wrecks and modes exist
//   fishing.js    one line: a new fight's tire time times boat.fightTire(kg)
//   activities.js the pot reach is boat.potReach() when it is set
// A part fits only the boats named in its `boats` list (fitted and checked on each of them: tests/parts2, tests/ship/clip.mjs).
// A boat added later gets a part by adding her id to that list once the part has a place on her and passes the clip test.
// The second wave: the expedition ketch takes all six. The racing yacht takes the chair, the storm sails and the chart table, and
// refuses the pot hauler (a flush deck and a 7 cm toe rail: nothing to step a davit's post through, and a racer works no pots),
// the bait tank and the casks (dead weight on deck where she races; her narrow side decks are her jib sheets' lead). The junk
// takes all but the storm sails: her masts stand unstayed, with no stay to hank a storm jib to, and her battened sails already
// reef down to a storm rig in one pull.
// Boat space: +z bow, +x port, y up, waterline y = 0. Parts are tagged 'p2<key>' for the clip test.
import * as THREE from 'three';

const { clamp, lerp } = THREE.MathUtils;

// ───────────────────────────── Numbers (one table, for tuning) ─────────────────────────────
export const P2 = {
  chair: { minKg: 8, tire: [1, 0.8, 0.7, 0.6, 0.5] },        // a fish of minKg or more tires in this share of the time (by level)
  hauler: { reach: [7, 11, 15, 20] },                          // m from the boat a pot buoy can be hauled (activities.js TUNE.potReach is 7)
  storm: { gale: [0, 1.5, 3, 4.5], knock: [1, 0.9, 0.8, 0.7] }, // m/s more wind before the gale overpowers her (ocean.js tune.gale); share of a breaking sea's knock
  chart: { hours: [0, 3, 6, 12, 24], every: 2 },              // how far ahead the glass reads (game hours); seconds between readings
  bait: { wait: [1, 0.88, 0.8, 0.72], still: 0.6 },            // the wait for a bite times this while she lies still (|speed| under `still` m/s, or at anchor)
  casks: { litres: [0, 15, 35, 60] },                          // litres of fresh water more in her cask (modes.js SURVIVAL.caskLitres)
  rare: { chairContest: true, chartLoot: 'wk-sub-chrono' },    // where the rare ones come from
};
const HOUR = 50;   // game seconds in a game hour (state.js: a day is 1200)

// The parts, shaped like shipyard.js UPGRADES (levels: [{ name, price, text }]); `rare: true` marks a level that is never sold.
export const PARTS2 = {
  chair: { name: 'Fighting chair', kind: 'deck', boats: ['cutter', 'schooner', 'classic', 'smack', 'catamaran', 'ketch', 'yacht', 'junk', 'brig', 'barque'],
    does: 'A chair in the cockpit to fight big fish from. A fish of 8 kg or more tires sooner while you fight it from your own boat.',
    levels: [{ name: 'Fighting chair', price: 900, text: 'A swivel chair with a rod socket and a foot rest. Big fish tire 20% sooner.' },
      { name: 'Padded fighting chair', price: 2700, text: 'Padded, with arm rests and a gimballed rod socket. Big fish tire 30% sooner.' },
      { name: 'Teak fighting chair', price: 8100, text: 'Teak and bronze, with a harness and a rod rack on its back. Big fish tire 40% sooner.' },
      { name: 'Contest fighting chair', price: 12000, rare: true, text: 'The prize of the Gullhaven fishing contest: teak and gilt bronze, with the winner\'s plate. Big fish tire in half the time.' }] },
  hauler: { name: 'Pot hauler', kind: 'deck', boats: ['sloop', 'cutter', 'schooner', 'classic', 'smack', 'lugger', 'catamaran', 'ketch', 'junk', 'brig', 'barque', 'fjordboat'],
    does: 'A davit and sheave on the rail for the pot lines: haul your crab and lobster pots from further off than the 7 metres of a bare rail.',
    levels: [{ name: 'Pot davit', price: 500, text: 'A post and a sheave on the rail. Haul a pot from 11 metres.' },
      { name: 'Geared pot hauler', price: 1500, text: 'A geared drum with a crank. Haul a pot from 15 metres.' },
      { name: 'Bronze pot hauler', price: 4500, text: 'A bronze drum on a long arm, and a spare pot on deck. Haul a pot from 20 metres.' }] },
  storm: { name: 'Storm sails and reefing gear', kind: 'rig', boats: ['cutter', 'schooner', 'classic', 'smack', 'lugger', 'catamaran', 'ketch', 'yacht', 'brig', 'barque'],
    does: 'A storm jib and the gear to reef fast: she carries her way in a blow, and breaking seas knock her about less.',
    levels: [{ name: 'Storm jib', price: 800, text: 'An orange storm jib in its bag. She stands up to 1.5 m/s more wind before a gale overpowers her, and breaking seas knock her 10% less.' },
      { name: 'Storm jib and trysail', price: 2400, text: 'A trysail as well. 3 m/s more wind before a gale overpowers her, and breaking seas knock her 20% less.' },
      { name: 'Storm locker', price: 7200, text: 'Both storm sails in a teak locker with the reefing gear. 4.5 m/s more wind before a gale overpowers her, and breaking seas knock her 30% less.' }] },
  chart: { name: 'Chart table and barometer', kind: 'cabin', boats: ['sloop', 'cutter', 'schooner', 'classic', 'smack', 'lugger', 'catamaran', 'ketch', 'yacht', 'junk', 'brig', 'barque'],
    does: 'A barometer by the companionway and charts below: the glass forecasts the weather where she lies.',
    levels: [{ name: 'Barometer', price: 600, text: 'The glass reads the weather 3 hours ahead.' },
      { name: 'Barometer and ship\'s clock', price: 1800, text: 'With a ship\'s clock and a chart table below. The glass reads the weather 6 hours ahead.' },
      { name: 'Chart table and storm glass', price: 5400, text: 'With a storm glass as well. The glass reads the weather 12 hours ahead, with the wind it brings.' },
      { name: 'Admiral\'s weather station', price: 10000, rare: true, text: 'Found with a marine chronometer in a wreck: gilt brass instruments on a carved board. The glass reads the weather a full day ahead.' }] },
  bait: { name: 'Bait tank', kind: 'work', boats: ['sloop', 'cutter', 'schooner', 'classic', 'smack', 'lugger', 'catamaran', 'ketch', 'junk', 'brig', 'barque', 'fjordboat', 'outrigger'],
    does: 'Live bait and chum aboard: fish bite sooner while she lies at anchor or drifts.',
    levels: [{ name: 'Bait tub', price: 450, text: 'A tub of live bait. Bites come 12% sooner while she lies still.' },
      { name: 'Bait tank and chum bucket', price: 1350, text: 'A tank with an aerator pipe, and chum to scatter. Bites come 20% sooner while she lies still.' },
      { name: 'Teak bait tank', price: 4000, text: 'Teak-clad, with a hand pump and a chum box. Bites come 28% sooner while she lies still.' }] },
  casks: { name: 'Water casks', kind: 'work', boats: ['cutter', 'schooner', 'classic', 'smack', 'lugger', 'catamaran', 'ketch', 'junk', 'brig', 'barque', 'outrigger', 'fjordboat'],
    does: 'Fresh water casks lashed on deck: more water aboard for long passages in Survival.',
    levels: [{ name: 'Water cask', price: 300, text: 'One cask in a chock. 15 litres more water aboard.' },
      { name: 'Two water casks', price: 900, text: 'Two casks in a rack. 35 litres more water aboard.' },
      { name: 'Casks and stores', price: 2700, text: 'Two big casks and a stores barrel. 60 litres more water aboard.' }] },
};
export const P2_KEYS = Object.keys(PARTS2);
export const P2_KIND = Object.fromEntries(P2_KEYS.map((k) => [k, PARTS2[k].kind]));

// ───────────────────────────── The voyage gear (Phase 11 task 3.3) ─────────────────────────────
// Four parts for long passages between regions, on the same ladder (basic, good and best, about three times apart). Each is used
// through a system that already exists. They are drawn on the boat where VPLACE (below) puts them for each boat.
//   seaanchor  Sea anchor (deck)          sleep at sea, more than 3 km from land, with no anchor down (travel.js sleepRule, TRAVEL.sleep.seaStorm)
//   logline    Log line (deck)            dead reckoning: the log reads the distance run, the estimate drifts less (stores-rules.js DR.rate)
//   chrono     Chronometer (cabin)        a star sight in the sextant's ring fixes the longitude as well as the latitude (DR.chrono)
//   hold       Long-voyage hold (work)    more water and food aboard on a voyage (stores-rules.js STORES.hold)
// shipyard.js puts them in UPGRADES after PARTS2 (new keys at the end of the co-op string) and asks vpFits for which boats take them.
const BIG_BOATS = ['sloop', 'cutter', 'schooner', 'classic', 'smack', 'lugger', 'catamaran', 'ketch', 'yacht', 'junk', 'brig', 'barque'];
export const VOYAGE_PARTS = {
  seaanchor: { name: 'Sea anchor', kind: 'deck', boats: BIG_BOATS,
    does: 'A cone of canvas streamed from the bow holds her head to the sea: sleep aboard with no anchor down (on a star voyage, more than 3 km from land).',
    levels: [{ name: 'Canvas drogue', price: 350, text: 'A canvas cone on a long warp. Sleep at sea; a blow that would wake you at anchor wakes you here too.' },
      { name: 'Parachute sea anchor', price: 1050, text: 'A nylon parachute on a bridle. Sleep at sea through a fresh gale.' },
      { name: 'Storm sea anchor', price: 3150, text: 'A big parachute with a swivel, a trip line and a chafe guard. Sleep at sea through all but a storm.' }] },
  logline: { name: 'Log line', kind: 'deck', boats: BIG_BOATS,
    does: 'A line streamed astern that counts the distance run: on a voyage you know how far you have come, and your reckoning drifts less.',
    levels: [{ name: 'Chip log', price: 300, text: 'A wooden chip, a knotted line and a sand glass. The reckoning drifts half as much.' },
      { name: 'Taffrail log', price: 900, text: 'A spinner on a line and a brass dial on the rail. The reckoning drifts a quarter as much.' },
      { name: 'Patent log and sounding machine', price: 2700, text: 'A bronze patent log that rings each mile, with a sounding machine. The reckoning drifts an eighth as much.' }] },
  chrono: { name: 'Chronometer', kind: 'cabin', boats: BIG_BOATS,
    does: 'Home time kept below: a star sight in the sextant\'s ring then fixes your longitude as well as your latitude.',
    levels: [{ name: 'Deck watch', price: 1500, text: 'A good watch in a padded box. A star sight fixes your position to within 1.5 km.' },
      { name: 'Marine chronometer', price: 4500, text: 'A chronometer in gimbals in a brass-bound box. A star sight fixes your position to within 600 metres.' },
      { name: 'Two chronometers', price: 13500, text: 'Two chronometers checked against each other in a teak case. A star sight fixes your position to within 200 metres.' }] },
  hold: { name: 'Long-voyage hold', kind: 'work', boats: BIG_BOATS.filter((id) => id !== 'yacht'),
    does: 'Water casks and stores lashed on deck for a long passage: more water and food aboard on a voyage.',
    levels: [{ name: 'Two water barrels', price: 1200, text: 'Two barrels lashed on a chock on deck. Half as much water and food again on a voyage.' },
      { name: 'Cask rack', price: 3600, text: 'Casks lying in a rack on deck, lashed down. Water and food for more than twice as long.' },
      { name: 'Long-voyage hold', price: 10800, text: 'Copper-hooped casks stacked two high where there is room, with a cooper\'s spare staves. Water and food for three and a half times as long.' }] },
};
export const VP_KEYS = Object.keys(VOYAGE_PARTS);
export const VP_KIND = Object.fromEntries(VP_KEYS.map((k) => [k, VOYAGE_PARTS[k].kind]));
/** Does voyage part k fit the boat with this id? */
export const vpFits = (id, k) => !!VOYAGE_PARTS[k] && VOYAGE_PARTS[k].boats.includes(id);
/** Does part k fit the boat with this id? */
export const p2Fits = (id, k) => !!PARTS2[k] && PARTS2[k].boats.includes(id);
/** The highest level of part k that is for sale. */
export const p2SaleMax = (k) => PARTS2[k].levels.filter((L) => !L.rare).length;

/** shipyard.js applyTune: storm sails move where the gale starts and soften the knock of a breaking sea. */
export function p2Tune(T, up) {
  const s = up.storm | 0;
  if (s) { T.gale += P2.storm.gale[s]; T.knock *= P2.storm.knock[s]; }
}

// ───────────────────────────── Where each part goes, per boat ─────────────────────────────
// The id of the boat a RIG entry draws (ship.js RIG has no ids; a boat this file does not know gets nothing drawn).
export const idOfRig = (G) => (G.cat ? 'catamaran' : G.lugger ? 'lugger' : G.smack ? 'smack' : G.small ? G.small : G.ketch ? 'ketch' : G.yacht ? 'yacht' : G.junk ? 'junk' : G.barque ? 'barque' : G.brig ? 'brig'
  : ['sloop', 'cutter', 'schooner', 'classic'][G.tier] || null);
// Places in boat space, measured on each boat (ptools free-space maps and tests/ship/clip.mjs). The ketch's barometer is on her
// deckhouse's after face by its door (her companionway: the wheelhouse aft is a shelter, its mizzen horse across the face's foot);
// the yacht's on her doghouse's forward face (the after one has the door, the life ring and the boom crutch).
//   chair  [x, z, ry]               on the cockpit sole (cockpits.js: the deck there and its ply), facing aft (ry turns it)
//   hauler [z, side]                on the rail at z (side 1 port, -1 starboard)
//   storm  [x, z, on]               the bag's middle; on 'roof' (the house roof over z) or 'deck'
//   chart  [x, y, z, fwd]           the middle of the instrument board on the aft face of the house at z (fwd: its forward face), y above the deck there
//   bait   [x, z, k]                on deck (k: its size, when not the boat's PART_SIZE)
//   casks  [x, z, ry]               on deck (the rack's middle; ry: 0 the casks lie fore and aft); a list of them: one rack at each
// Small keelboats (B2-10): on the cutter, the smack and the lugger the gear stands on one side and leaves the other side deck clear
// from the cockpit to the foremast, at least 0.6 m wide where the bare boat is (as wide as the bare boat elsewhere): tests/boats/parts2-node.mjs.
export const PLACE = {
  sloop:     { hauler: [1.35, -1], chart: [-0.45, 0.22, -0.45], bait: [0.9, -0.62] },
  cutter:    { chair: [0, -1.05, 0], hauler: [3.3, -1], storm: [0, 3.85, 'roof', Math.PI / 2, 0.9], chart: [-0.56, 0.22, -0.45], bait: [-0.66, 3.6], casks: [-1.02, 0.415, 0, 'stand'] },   // (B2-10: the casks standing against the house to starboard, between the crane and the jib sheet's track; the storm sails lashed athwartships on the forehatch; the port side deck clear)
  schooner:  { chair: [0, -0.75, 0], hauler: [0.6, -1], storm: [1.15, 0.15, 'deck'], chart: [-0.6, 0.24, -0.45], bait: [1.3, 2.56], casks: [-1.15, 2.6, Math.PI / 2] },
  classic:   { chair: [0, -0.75, 0], hauler: [4.3, -1], storm: [1.35, 3.0, 'deck'], chart: [-0.6, 0.3, -0.45], bait: [1.3, 1.66], casks: [-1.5, 1.71, Math.PI / 2] },
  smack:     { chair: [0, -1.05, 0], hauler: [2.2, -1], storm: [-0.96, 5.25, 'deck'], chart: [-0.6, 0.34, -0.45], bait: [-1.25, -0.32], casks: [-1.3, 0.84, Math.PI / 2] },   // (B2-04, B2-10: the storm locker on the starboard bow, not through the port bulwark; the bait tank and casks to starboard, the port side deck clear)
  lugger:    { hauler: [3.55, -1], storm: [-1.16, 2.4, 'deck'], chart: [-0.45, 0.26, 3.3, 'fwd'], bait: [-1.15, -0.75], casks: [-1.15, 0.3, Math.PI / 2] },   // (B2-10: her gear to starboard, the port side deck clear)
  catamaran: { chair: [0, -1.0, 0], hauler: [4.2, -1], storm: [-1.45, 0.6, 'deck'], chart: [-0.75, 0.62, -0.45], bait: [1.32, -0.9], casks: [-1.45, -0.8, Math.PI / 2] },   // (on the platform: the bait tank and casks abaft the pod against a hull's inner side, the sail bag beside the pod to starboard)
  ketch:     { chair: [0, -0.75, 0], hauler: [5.3, -1], storm: [1.4, 2.8, 'deck'], chart: [-0.6, 0.3, 2.3], bait: [1.1, 1.51], casks: [-1.3, 1.26, Math.PI / 2] },
  yacht:     { chair: [0, -1.05, 0], storm: [0.82, 1.55, 'deck'], chart: [0.11, 0.21, 0.62, 'fwd'] },
  junk:      { chair: [0, -0.75, 0], hauler: [5.0, 1], chart: [-0.6, 0.34, -0.45], bait: [1.3, 2.75], casks: [-1.3, 2.55, Math.PI / 2] },
  barque:    { chair: [0, -0.75, 0], hauler: [25.9, -1], storm: [2.6, 21.0, 'deck'], chart: [-0.9, 0.6, -0.45], bait: [2.6, 26.6], casks: [[-2.45, 22.4, Math.PI / 2], [-3.5, 22.4, Math.PI / 2]] },   // (the barque: her waist, about the boat's hatch abaft the mainmast; two cask racks)
  outrigger: { bait: [1.16, 0.12, 0.66], casks: [1.05, 2.05, 0] },   // (the reef outrigger: on her platform forward of the mast, lying fore and aft; outrigger.js stands them on its slats)
  fjordboat: { hauler: [-0.51, -1], bait: [0, 1.52], casks: [0.1, 0.56, 0] },   // (the fjord boat: on her floorboards, the tub forward of the mast thwart, the casks between it and the rowers' thwart)
  brig:      { chair: [0, -0.75, 0], hauler: [7.6, -1], storm: [1.7, 4.4, 'deck'], chart: [-0.6, 0.3, -0.45], bait: [1.5, 5.99], casks: [-1.7, 4.9, Math.PI / 2] },   // (the brigantine: her waist, between the main hatch and the deckhouse)
};

// B2-06: the stores and the gear grow with the ship: the storm sails, the bait tank, the casks, the sea anchor and the hold are drawn this
// many times their size on a ship (and the barque carries two cask racks). What a hand uses at his own size does not: the chair, the
// hauler, the glass, the chronometer and the log.
export const PART_SIZE = { sloop: 0.84, brig: 1.4, barque: 1.8 };

// ───────────────────────────── Drawing ─────────────────────────────
const ORANGE = '#e8742c', ORANGE2 = '#c95f22', TRYSAIL = '#d4b089', TEAK = '#9a6a43', TEAK2 = '#7a5233', BRASS = '#d6a94c', BRONZE = '#b17b3d', GILT = '#e8c25a',
  IRON = '#3b3f45', DIAL = '#f4eedc', WATER = '#3e8fb0', WATER2 = '#7fd3e8', CASK = '#a87a4a', HOOP = '#4a4f55', PAD = '#2f5d8a', ROPE = '#c9b083', CHUM = '#8a4a3a', GLASSC = '#bfe3ee';
const M4 = new THREE.Matrix4(), M5 = new THREE.Matrix4();
/** A frame at (x, y, z) turned ry about y: everything drawn in it is in its own coordinates. */
function frame(B, D, x, y, z, ry = 0, rx = 0, k = 1, pitch = 0) { const m = new THREE.Matrix4().makeTranslation(x, y, z); if (pitch) m.multiply(M5.makeRotationX(pitch)); m.multiply(M5.makeRotationY(ry)); if (rx) m.multiply(M5.makeRotationX(rx)); if (k !== 1) m.multiply(M5.makeScale(k, k, k)); B.xform(m); D.xform(m); }
function unframe(B, D) { B.xform(null); D.xform(null); }
// A ship's gear drawn bigger (k) is long enough to bridge her sheer's rise: it lies with the deck's fore and aft slope at z.
const pitchAt = (K, z, k, on) => (k === 1 || on === 'roof' ? 0 : -Math.atan((K.deckHeight(z + 0.3) - K.deckHeight(z - 0.3)) / 0.6));

/** ship.js refitBoatModel: draw the parts of `up` that this file owns. K: ship.js KIT (its helpers and colours). */
export function buildParts2(B, D, G, up, glass, K) { drain(buildParts2Steps(B, D, G, up, glass, K, () => false)); }
const drain = (g) => { while (!g.next().done); };
/** The same, stopping between one part and the next when due() says that this frame has had enough. */
export function* buildParts2Steps(B, D, G, up, glass, K, due) {
  const id = idOfRig(G), P = PLACE[id]; if (!P) return;
  const lv = (k) => (p2Fits(id, k) ? up[k] | 0 : 0), k = PART_SIZE[id] || 1;
  const each = (pl, f) => { for (const q of Array.isArray(pl[0]) ? pl : [pl]) f(q); };
  const tag = (n) => { B.tag('p2' + n); D.tag('p2' + n); };
  if (lv('chair') && P.chair) { tag('chair'); drawChair(B, D, G, K, P.chair, lv('chair')); }
  if (lv('hauler') && P.hauler) { if (due()) yield; tag('hauler'); drawHauler(B, D, G, K, P.hauler, lv('hauler')); }
  if (lv('storm') && P.storm) { if (due()) yield; tag('storm'); drawStorm(B, D, G, K, P.storm, lv('storm'), k); }
  if (lv('chart') && P.chart) { if (due()) yield; tag('chart'); drawChart(D, D, G, K, P.chart, lv('chart')); }
  if (lv('bait') && P.bait) { if (due()) yield; tag('bait'); drawBait(B, D, G, K, P.bait, lv('bait'), k); }
  if (lv('casks') && P.casks) { if (due()) yield; tag('casks'); each(P.casks, (q) => drawCasks(B, D, G, K, q, lv('casks'), k)); }
  const Q = VPLACE[id], vl = (k) => (vpFits(id, k) ? Math.min(3, up[k] | 0) : 0);   // the voyage gear (Phase 11), drawn the same way
  if (Q) {
    if (vl('seaanchor') && Q.seaanchor) { if (due()) yield; tag('seaanchor'); drawSeaAnchor(B, D, G, K, Q.seaanchor, vl('seaanchor'), k); }
    if (vl('logline') && Q.logline) { if (due()) yield; tag('logline'); drawLogLine(D, D, G, K, Q.logline, vl('logline')); }
    if (vl('chrono') && Q.chrono) { if (due()) yield; tag('chrono'); drawChrono(D, D, G, K, Q.chrono, vl('chrono')); }
    if (vl('hold') && Q.hold) { if (due()) yield; tag('hold'); drawHold(B, D, G, K, Q.hold, vl('hold'), k); }
  }
  unframe(B, D);
}
const cyl = (r0, r1, h, n = 10) => new THREE.CylinderGeometry(r1, r0, h, n);

// The fighting chair: a pedestal on the cockpit sole, a swivel seat facing aft, a foot rest, a rod socket in front of the seat.
// good: padded with arm rests and a gimballed socket; best: teak with bronze, a harness and a rod rack behind; rare: gilt bronze and a plate.
function drawChair(B, D, G, K, [x, z, ry], L) {
  const y0 = K.deckHeight(z) + 0.012;   // the cockpit sole: the deck there and the sole's ply (cockpits.js WELL.solePly), so on a raised deck too (B2-01)
  frame(B, D, x, y0, z, Math.PI + ry);   // its +z faces aft: the angler looks astern
  const best = L >= 3, rare = L >= 4, metal = rare ? GILT : best ? BRONZE : K.C.metal, seatC = L >= 2 ? (best ? TEAK : PAD) : '#e9e2d0';
  B.geo(cyl(0.16, 0.16, 0.03, 12), metal, B.at(0, 0.015, 0));                               // the foot plate on the sole
  B.geo(cyl(0.06, 0.05, 0.32, 10), metal, B.at(0, 0.18, 0));                                // pedestal
  B.geo(cyl(0.1, 0.1, 0.04, 10), K.C.dark, B.at(0, 0.35, 0));                               // the swivel
  B.box(0.46, 0.06, 0.4, seatC, 0, 0.4, 0.02);                                             // seat
  B.box(0.46, 0.38, 0.06, seatC, 0, 0.6, -0.17, -0.12, 0, 0);                               // back
  if (L >= 2) { for (const sx of [1, -1]) { B.box(0.05, 0.05, 0.34, seatC, sx * 0.25, 0.52, 0.0); B.box(0.04, 0.12, 0.04, metal, sx * 0.25, 0.46, 0.13); } }   // arm rests
  B.rod(new THREE.Vector3(0, 0.37, 0.16), new THREE.Vector3(0, 0.2, 0.36), 0.02, 0.02, metal, 6, true);   // the foot rest's arm
  B.box(0.36, 0.03, 0.1, metal, 0, 0.19, 0.38);                                            // foot rest
  // the rod socket in the front of the seat (a gimbal on the good ones)
  B.geo(cyl(0.035, 0.035, 0.14, 8), metal, B.at(0, 0.38, 0.23, 0.5, 0, 0));
  if (L >= 2) D.geo(new THREE.TorusGeometry(0.05, 0.008, 4, 10), metal, D.at(0, 0.4, 0.23, Math.PI / 2 + 0.5, 0, 0));
  if (best) {
    for (const sx of [1, -1]) D.rod(new THREE.Vector3(sx * 0.18, 0.76, -0.2), new THREE.Vector3(sx * 0.1, 0.45, 0.08), 0.012, 0.012, PAD, 4);   // the harness straps
    for (const sx of [1, -1]) B.geo(cyl(0.025, 0.025, 0.16, 6), metal, B.at(sx * 0.16, 0.74, -0.24));   // two rod tubes on the back
    D.box(0.46, 0.025, 0.07, metal, 0, 0.8, -0.215, -0.12, 0, 0);                            // the back's cap rail
  }
  if (rare) { D.box(0.16, 0.06, 0.012, GILT, 0, 0.62, -0.135, -0.12, 0, 0); D.box(0.12, 0.035, 0.004, '#3b2a1a', 0, 0.62, -0.128, -0.12, 0, 0); }   // the winner's plate
  unframe(B, D);
}

// The pot hauler on the rail: a post from the deck, an arm out over the side with a sheave, the line down to the water.
// good: a geared drum with a crank on the post; best: a bronze drum on a longer arm and a spare pot on deck beside it.
function drawHauler(B, D, G, K, [z, side], L) {
  const open = !!G.small, { V, C } = K, sx = side, edge = open ? K.beamAt(z) : K.deckEdge(z), ys = K.sheerAt(z), yd = open ? ys - 0.1 : K.deckHeight(z), bul = (G.bul || 0) > 0.05;
  const xp = sx * (edge - (open ? 0.1 : 0.12)), top = Math.max((G.lines0 && G.bul ? Math.max(yd, ys - G.bul) : yd) + 0.95, ys + 0.45), reach = L >= 3 ? 0.62 : 0.48, best = L >= 3, metal = best ? BRONZE : C.metal;   // (a shaped hull: top over her sheer where it rises above the deck)
  const xo = sx * (K.beamAt(z) + reach);
  const yb = Math.min(yd, ys - (G.bul || 0)) - 0.12;   // its heel, through the deck at the side (the deck falls off to the rail)
  B.rod(V(xp, yb, z), V(xp, top, z), 0.045, 0.04, TEAK, 8, true);                      // the post (an open boat's: stepped in a cleat inside her gunwale)

  B.rod(V(xp, top - 0.05, z), V(xo, top + 0.01, z), 0.03, 0.026, metal, 6, true);            // the arm, to the sheave's pin
  B.rod(V(xp, top - 0.3, z), V(lerp(xp, xo, 0.45), top - 0.02, z), 0.016, 0.016, metal, 4);   // its brace
  B.geo(cyl(0.09, 0.09, 0.03, 12), metal, B.at(xo, top + 0.0, z, 0, 0, 0));                    // the sheave, flat: the line comes up and turns inboard
  D.geo(new THREE.TorusGeometry(0.085, 0.015, 4, 10), C.dark, D.at(xo, top - 0.01, z, Math.PI / 2, 0, 0));
  D.rod(V(xo + sx * 0.085, top - 0.02, z), V(xo + sx * 0.085, 0.25, z), 0.006, 0.006, ROPE, 3);   // the pot line, down to the water
  if (L >= 2) {   // the drum and its crank, on the post's inboard face
    const xd = xp - sx * 0.12, yd2 = yd + 0.55;
    B.geo(cyl(0.08, 0.08, 0.16, 12), best ? BRONZE : '#c9cfd2', B.at(xd, yd2, z, 0, 0, Math.PI / 2));
    for (const e of [-0.09, 0.09]) D.geo(cyl(0.1, 0.1, 0.02, 10), C.dark, D.at(xd + e, yd2, z, 0, 0, Math.PI / 2));
    B.box(0.2, 0.05, 0.05, C.dark, (xd + xp) / 2, yd2, z);
    D.box(0.03, 0.2, 0.03, C.dark, xd - sx * 0.11, yd2 - 0.1, z); D.geo(cyl(0.02, 0.02, 0.1, 6), C.trim, D.at(xd - sx * 0.16, yd2 - 0.2, z, 0, 0, Math.PI / 2));   // the crank
    D.geo(new THREE.TorusGeometry(0.075, 0.012, 4, 10), ROPE, D.at(xd, yd2, z, 0, Math.PI / 2, 0));   // turns of line on the drum
  }
  if (best) {   // a spare pot on deck, inboard of the post, aft of it: a slatted box
    const px = open ? 0 : xp - sx * 0.05, pz = open ? -0.95 : z - 0.42, w = 0.36, d = 0.3, h = 0.26, yd = open ? 0.408 : K.deckHeight(pz) - 0.004;   // (the fjord boat's spare pot stands on her fish well's lid)
    B.box(w, 0.025, d, TEAK2, px, yd + 0.0125, pz);
    for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) B.box(0.03, h, 0.03, TEAK2, px + a * (w / 2 - 0.015), yd + h / 2, pz + b * (d / 2 - 0.015));
    for (const yy of [0.1, 0.2, h]) { D.box(w, 0.02, 0.025, TEAK, px, yd + yy, pz - d / 2 + 0.0125); D.box(w, 0.02, 0.025, TEAK, px, yd + yy, pz + d / 2 - 0.0125); D.box(0.025, 0.02, d, TEAK, px - w / 2 + 0.0125, yd + yy, pz); D.box(0.025, 0.02, d, TEAK, px + w / 2 - 0.0125, yd + yy, pz); }
    D.box(w - 0.06, 0.01, d - 0.06, '#5d6b5a', px, yd + h - 0.005, pz);   // the net top
  }
  void bul;
}

// Storm sails: an orange sail bag in chocks (basic); the trysail's bag beside it (good); both on a teak locker with the reefing
// gear's coil (best). On a house roof or on deck. [x, z, on, ry, k]: ry turns it (PI / 2: the bags lie athwartships); k its size when
// not the boat's PART_SIZE. On a roof the locker stands on two skids, clear of the hatch's battens.
function drawStorm(B, D, G, K, [x, z, on, ry = 0, k1], L, k = 1) {
  const y0 = on === 'roof' ? K.roofTop(G, z) : K.deckHeight(z), best = L >= 3, kk = k1 ?? k;
  frame(B, D, x, y0, z, ry, 0, kk, pitchAt(K, z, kk, on));
  let base = 0;
  if (best) {   // the locker: a teak box with a lid, brass hinges
    const lift = on === 'roof' ? 0.12 : 0;   // (on a roof: up on its skids)
    if (lift) for (const sz of [-0.3, 0.3]) B.box(0.44, 0.04, 0.05, TEAK2, 0, 0.02, sz);
    B.box(0.5, 0.3, 0.92, TEAK, 0, 0.07 + lift, 0); B.box(0.54, 0.035, 0.96, TEAK2, 0, 0.235 + lift, 0);
    for (const sz of [-0.28, 0.28]) D.box(0.02, 0.04, 0.08, BRASS, 0.27, 0.22 + lift, sz);
    D.box(0.08, 0.05, 0.02, BRASS, 0, 0.17 + lift, 0.47);
    base = 0.25 + lift;
  } else {
    for (const sz of [-0.3, 0.3]) B.box(0.44, 0.1, 0.05, TEAK2, 0, 0.0, sz);   // two chocks (bedded in the deck's camber)
    if (on === 'roof') base = 0.035;   // (on a roof the bags lie in the chocks clear of the hatch's battens)
  }
  const sack = (bx, r, len, col) => {
    B.geo(bag(r, len), col, B.at(bx, base + r * 0.82 + (best ? -0.015 : 0.02), 0, Math.PI / 2, 0, 0, 1, 0.82, 1));
    for (const sz of [-len * 0.3, len * 0.3]) D.geo(new THREE.TorusGeometry(r + 0.006, 0.01, 3, 10), ROPE, D.at(bx, base + r * 0.82 + (best ? -0.015 : 0.02), sz, 0, 0, 0, 1, 0.82, 1));
  };
  if (L >= 2) { sack(0.11, 0.1, 0.62, ORANGE); sack(-0.11, 0.09, 0.56, TRYSAIL); }
  else sack(0, 0.12, 0.6, ORANGE);
  unframe(B, D);
}

// The barometer (basic), with a ship's clock (good), and a storm glass between them (best), on a teak board on the aft face of a
// house; the rare station is gilt, on a carved board. [x, y, z]: the board's middle, y above the deck there; it faces aft.
function drawChart(B, D, G, K, [x, yU, z, fwd], L) {
  const y = K.deckHeight(z) + yU, rare = L >= 4, rim = rare ? GILT : BRASS, board = rare ? TEAK2 : TEAK;
  if (fwd) {   // a house's fore face leans aft (ship.js buildHouse: rake): stand on it at this height, leaning with it
    const h = G.houses.find((q) => Math.abs(q.z1 - z) < 0.02), yb = K.deckHeight(z) - 0.02, tw = K.deckHeight((h.z0 + h.z1) / 2) + h.h + 0.025, rake = h.low ? 0 : 0.12;
    frame(B, D, x, y, z - rake * (y - yb) / (tw - yb) + 0.004, 0, -Math.atan(rake / (tw - yb)));
  } else frame(B, D, x, y, z - 0.004, Math.PI);   // local +z points out of the face (aft)
  const items = L >= 2 ? [-1, 1] : [0], w = L >= 3 ? 0.44 : L >= 2 ? 0.4 : 0.22, h = rare ? 0.28 : 0.22;
  B.box(w, h, 0.024, board, 0, 0, 0.012);
  if (rare) { B.box(w + 0.02, 0.03, 0.03, GILT, 0, h / 2, 0.015); B.box(w + 0.02, 0.03, 0.03, GILT, 0, -h / 2, 0.015); }
  for (const it of items) {
    const cx = it * (L >= 3 ? 0.135 : 0.1), r = rare ? 0.078 : 0.07;
    B.geo(cyl(r + 0.012, r + 0.012, 0.04, 14), rim, B.at(cx, 0, 0.044, Math.PI / 2, 0, 0));
    B.geo(cyl(r, r, 0.01, 14), DIAL, B.at(cx, 0, 0.066, Math.PI / 2, 0, 0));
    D.box(0.008, r * 0.85, 0.004, '#2b2a2e', cx, r * 0.2, 0.073, 0, 0, it < 0 ? 0.6 : -0.3);   // the needle (the clock's hand)
    if (it > 0 || items.length === 1) { /* barometer: a second, set hand */ D.box(0.006, r * 0.7, 0.004, '#b8463a', cx, r * 0.18, 0.075, 0, 0, -0.9); }
  }
  if (L >= 3) {   // the storm glass: a tall glass in brass caps between them
    B.geo(cyl(0.022, 0.022, 0.03, 8), rim, B.at(0, 0.09, 0.05)); B.geo(cyl(0.022, 0.022, 0.03, 8), rim, B.at(0, -0.09, 0.05));
    B.geo(cyl(0.017, 0.017, 0.15, 8), GLASSC, B.at(0, 0, 0.05)); D.geo(cyl(0.012, 0.012, 0.04, 6), '#f4f4f4', D.at(0, -0.05, 0.05));
    D.box(0.012, 0.012, 0.04, rim, 0, 0.09, 0.03); D.box(0.012, 0.012, 0.04, rim, 0, -0.09, 0.03);
  }
  unframe(B, D);
}

// The bait tank: a tub with a lid (basic); a tank with an aerator pipe and a chum bucket (good); teak-clad with bronze bands, a
// hand pump and a chum box (best).
function drawBait(B, D, G, K, [x, z, k1], L, k0 = 1) {   // (k1: its size, when not the boat's PART_SIZE)
  const k = k1 ?? k0;
  const y0 = K.deckHeight(z), best = L >= 3;
  frame(B, D, x, y0, z, 0, 0, k, pitchAt(K, z, k));
  if (L === 1) {
    B.geo(cyl(0.19, 0.2, 0.4, 12), '#e9e2d0', B.at(0, 0.14, 0)); B.geo(cyl(0.205, 0.205, 0.03, 12), '#2f6d4f', B.at(0, 0.34, 0));
    D.geo(cyl(0.17, 0.17, 0.01, 12), WATER2, D.at(0, 0.356, 0));
    D.geo(cyl(0.1, 0.1, 0.02, 10), '#2f6d4f', D.at(0.06, 0.37, -0.05));   // the lid, half off
  } else {
    const w = 0.4, d = 0.44, h = 0.36;
    B.box(w, h + 0.06, d, best ? TEAK : '#2a7fa6', 0, (h - 0.06) / 2, 0); B.box(w + 0.03, 0.035, d + 0.03, best ? TEAK2 : '#f4f1ea', 0, h + 0.017, 0);
    D.box(w * 0.7, 0.01, d * 0.7, WATER2, 0, h + 0.037, 0);
    if (best) for (const u of [0.25, 0.75]) B.box(w + 0.014, 0.03, d + 0.014, BRONZE, 0, h * u, 0);
    const pz = -d / 2 + 0.07, col = best ? BRONZE : K.C.dark;   // the aerator pipe, up from the tank and back down into it
    D.rod(new THREE.Vector3(0.12, h + 0.03, pz), new THREE.Vector3(0.12, h + 0.24, pz), 0.016, 0.016, col, 5, true); D.rod(new THREE.Vector3(0.12, h + 0.23, pz), new THREE.Vector3(0.12, h + 0.19, pz + 0.12), 0.013, 0.013, col, 5, true);
    if (best) { D.box(0.025, 0.025, 0.18, BRASS, 0.12, h + 0.25, pz - 0.07); }   // pump handle
    // the chum: a bucket (good) or a lidded box (best) beside the tank, with a ladle
    if (best) { B.box(0.22, 0.26, 0.22, TEAK2, 0, 0.07, d / 2 + 0.14); B.box(0.24, 0.03, 0.24, TEAK, 0, 0.215, d / 2 + 0.14); D.box(0.05, 0.02, 0.02, BRASS, 0, 0.215, d / 2 + 0.255); }
    else { B.geo(cyl(0.09, 0.11, 0.26, 10), '#c0483a', B.at(0, 0.07, d / 2 + 0.13)); D.geo(cyl(0.095, 0.095, 0.01, 10), CHUM, D.at(0, 0.196, d / 2 + 0.13)); }
    D.rod(new THREE.Vector3(0.03, (best ? 0.23 : 0.2), d / 2 + 0.13), new THREE.Vector3(0.11, (best ? 0.42 : 0.38), d / 2 + 0.2), 0.008, 0.008, TEAK2, 4);   // the ladle's handle
  }
  unframe(B, D);
}

// Water casks lying in a rack lashed to the deck: one (basic), two (good), two big ones and a stores barrel standing (best).
function drawCasks(B, D, G, K, [x, z, ry, stand], L, k = 1) {
  const y0 = K.deckHeight(z), best = L >= 3, len = best ? 0.56 : 0.48;
  let r = best ? 0.17 : 0.15;
  frame(B, D, x, y0, z, ry, 0, k, pitchAt(K, z, k));
  if (stand === 'stand') {   // B2-10: standing on end in a row along local z against a house side (one, two, or two big and the stores barrel)
    if (best) r = 0.16;   // (the row of three fits the cutter's side deck between her crane and her jib sheet's track: 1.06 m)
    const n = L >= 3 ? 3 : L, h = best ? 0.52 : 0.48, gap = 2 * r + 0.02, zs = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * gap);
    B.box(2 * r + 0.06, 0.05, n * gap + 0.04, TEAK2, 0, 0.0, 0);   // the chock
    zs.forEach((cz, i) => {
      const store = best && i === n - 1, hh = store ? 0.5 : h;
      cask(B, D, 0, 0.025 + hh / 2, cz, r, hh, false, CASK, HOOP);
      if (store) B.geo(cyl(r + 0.005, r + 0.005, 0.03, 12), TEAK2, B.at(0, 0.025 + hh + 0.01, cz));   // the stores barrel's lid
      else D.geo(cyl(0.025, 0.025, 0.03, 6), TEAK2, D.at(0.04, 0.025 + hh + 0.01, cz));   // the bung
    });
    const yl = 0.025 + h * 0.6;   // the lashing round the row
    D.rod(V3(r + 0.008, yl, zs[0]), V3(r + 0.008, yl, zs[n - 1]), 0.008, 0.008, ROPE, 3); D.rod(V3(-r - 0.008, yl, zs[0]), V3(-r - 0.008, yl, zs[n - 1]), 0.008, 0.008, ROPE, 3);
    for (const [e, sz] of [[0, -1], [n - 1, 1]]) D.geo(new THREE.TorusGeometry(r + 0.008, 0.008, 3, 8, Math.PI), ROPE, D.at(0, yl, zs[e], Math.PI / 2, 0, sz > 0 ? 0 : Math.PI));
    unframe(B, D);
    return;
  }
  const n = L >= 2 ? 2 : 1, gap = 2 * r + 0.04, xs = n === 2 ? [gap / 2, -gap / 2] : [0];
  const w = n * gap + 0.04;
  for (const sz of [-len * 0.32, len * 0.32]) B.box(w, 0.1, 0.06, TEAK2, 0, 0.01, sz);   // the rack's two cross bearers (bedded in the deck's camber)
  for (const cx of xs) {
    const yc = r + 0.035;
    cask(B, D, cx, yc, 0, r, len, true, CASK, HOOP);
    D.geo(cyl(0.025, 0.025, 0.05, 6), TEAK2, D.at(cx, yc + r * 0.98, 0.02));   // the bung
    D.geo(new THREE.TorusGeometry(r + 0.012, 0.008, 3, 12, Math.PI), ROPE, D.at(cx, yc, 0.0, 0, 0, 0));   // a lashing over it
  }
  if (best) {   // a stores barrel standing at the end of the rack
    const bx = -(w / 2 + 0.2);   // beside the rack
    B.geo(cyl(0.17, 0.17, 0.5, 12), CASK, B.at(bx, 0.19, 0)); B.geo(cyl(0.175, 0.175, 0.03, 12), TEAK2, B.at(bx, 0.445, 0));
    for (const yy of [0.08, 0.36]) D.geo(new THREE.CylinderGeometry(0.176, 0.176, 0.03, 12, 1, true), HOOP, D.at(bx, yy, 0));
  }
  unframe(B, D);
}

// ───────────────────────────── The voyage gear, drawn (Phase 11) ─────────────────────────────
// Where each piece of voyage gear goes, per boat (measured on each boat like PLACE: a free-deck map of every part fitted at its
// best, then tests/ship/clip.mjs, tests/ship/big-clip-node.mjs and tests/row/clear.mjs with ROWUP=voyage). Stowed gear only:
// nothing is streamed, so nothing moves with the boat's speed.
//   seaanchor [x, z, ry, on, k]   the drogue and its rode on the foredeck (ry: 0 the drogue lies fore and aft, its mouth aft; k: its
//                                 size when not the boat's PART_SIZE: the sloop's small foredeck takes it at 0.78, inside her rail)
//   logline   [x, z, ry, on]      the log's gear by the taffrail (ry: 0 the dial faces forward, to the helm); on 'rail': clamped on the
//                                 head of a rail stanchion at (x, y, z) instead, [x, z, ry, 'rail', y] (the sloop: her cockpit runs to the transom)
//   chrono    [x, y, z, fwd, shut]   a shelf on a house face with the box on it, as chart's board (y above the deck there; fwd: the forward
//                                 face; shut: the lid closed, its glass showing the dial, under a low roof: the yacht's doghouse)
//   hold      [x, z, ry, on, n, low]   casks in a rack (ry: 0 they lie fore and aft); n: 2 a narrow rack (two abreast), else three;
//                                 low: 'low' leaves out the best rack's upper tier where the boom sweeps low over it; 'stand': the casks
//                                 stand on end in a chock, two abreast, at every level (the sloop's coachroof, B2-11: the boom's vang leaves no room at her mast)
// on: 'roof' stands it on the house roof over z (a boat with no room on deck), else on deck.
const H = Math.PI / 2;
export const VPLACE = {
  sloop:     { seaanchor: [0.51, 1.83, 0, '', 0.78], logline: [-1.0375, -2.05, 0, 'rail', 1.29], chrono: [-0.33, 0.12, 1.5, 'fwd'], hold: [0.5, 0.5, H, 'roof', 2, 'stand'] },   // (B2-05: the log on her starboard quarter stanchion, by the helm; B2-11: the casks standing, not lying, on her coachroof)
  cutter:    { seaanchor: [0.1, 0.4, 0, 'roof'], logline: [-0.4, -0.4, 0, 'roof'], chrono: [-0.48, 0.12, 2.15, 'fwd'], hold: [-0.6, 2.7, -H, '', 2] },
  schooner:  { seaanchor: [0.7, 6.4, 0], logline: [0, -3.6, 0], chrono: [0.59, 0.22, 1.55, 'fwd'], hold: [-0.75, 6.45, H, '', 3] },
  classic:   { seaanchor: [-0.6, 8.3, 0], logline: [0, -3.7, 0], chrono: [0.65, 0.32, 1, 'fwd'], hold: [-0.9, 5.23, H, '', 3] },
  smack:     { seaanchor: [0, -0.05, 0, 'roof'], logline: [-1.3, -1.2, H], chrono: [0.59, 0.12, 1.3, 'fwd'], hold: [-0.8, 4.3, H, '', 2] },   // (B2-10: the sea anchor on the house roof, the hold to starboard by the mast)
  lugger:    { seaanchor: [-0.6, 4, 0], logline: [0, -1, 0], chrono: [0.48, 0.16, 3.3, 'fwd'], hold: [-1.3, 1.53, H, '', 2] },
  catamaran: { seaanchor: [1.1, 3.2, 0], logline: [1.66, -2.9, 0], chrono: [-0.78, 0.12, -0.45], hold: [-1.1, 3, 0, '', 2] },   // (the sea anchor and the hold on the platform forward of the pod)
  ketch:     { seaanchor: [-0.95, 7.7, 0], logline: [0, -3.52, 0], chrono: [-0.61, 0.42, -0.45], hold: [-0.8, 5.3, 0, '', 3] },
  yacht:     { seaanchor: [0.7, 3.7, 0], logline: [-0.8, 0.1, H], chrono: [-0.32, 0.2, 0.62, 'fwd', 'shut'] },   // (B2-05: the chronometer beside the glass on the doghouse's forward face)
  junk:      { seaanchor: [-0.3, 11.9, 0], logline: [-1, -2.6, H], chrono: [0.83, 0.32, 1.9, 'fwd'], hold: [-1.5, 4.2, H, '', 3] },
  brig:      { seaanchor: [-0.1, 17.76, 0], logline: [0, -3.58, 0], chrono: [-0.55, 0.52, -0.45], hold: [2.4, 7.1, H, '', 3] },
  barque:    { seaanchor: [0, 46.6, 0], logline: [-0.9, -4.5, 0], chrono: [-0.9, 0.84, -0.45], hold: [-4.6, 19.8, H, '', 3] },
};
const CANVAS = '#d8ccaa', CANVAS2 = '#b9aa84', NYLON = '#c8432f', NYLON2 = '#2f4f7a', LINE = '#ece6d6', LEATHER = '#6a4127', MAHOG = '#6b2f22', LEAD = '#6d7378', COPPER = '#b8743f', WIRE = '#9aa3a8', BUOY = '#e8742c';
// A capsule bag as a lathe whose ends stop just off the axis, so it has no zero-area triangles (three's capsule has them)
function bag(r, len) {
  const pts = [];
  for (let i = 0; i <= 3; i++) { const a = -Math.PI / 2 + (i / 3) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.max(0.002, r * Math.cos(a)), -len / 2 + r * Math.sin(a))); }
  for (let i = 0; i <= 3; i++) { const a = (i / 3) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.max(0.002, r * Math.cos(a)), len / 2 + r * Math.sin(a))); }
  return new THREE.LatheGeometry(pts, 10);
}
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const baseY = (G, K, z, on) => (on === 'roof' ? K.roofTop(G, z) : K.deckHeight(z));
// A cask: a lathe of 10 sides (a bilge and two heads), two hoops on the body and the chime hoops near the ends in the detail.
const CASK_P = [[0.001, -0.5], [0.86, -0.5], [0.97, -0.2], [0.97, 0.2], [0.86, 0.5], [0.001, 0.5]];
function cask(B, D, x, y, z, r, len, lying, wood, hoop, rx0 = 0) {
  const g = new THREE.LatheGeometry(CASK_P.map(([a, b]) => new THREE.Vector2(a * r, b * len)), 10);
  const rx = lying ? Math.PI / 2 : rx0, at = (u) => (lying ? [x, y, z + u * len] : [x, y + u * len, z]);
  B.geo(g, wood, B.at(x, y, z, rx, 0, 0));
  for (const u of [-0.28, 0.28]) { const p = at(u); B.geo(new THREE.CylinderGeometry(r * 0.96, r * 0.96, 0.035, 10, 1, true), hoop, B.at(p[0], p[1], p[2], rx, 0, 0)); }
  for (const u of [-0.44, 0.44]) { const p = at(u); D.geo(new THREE.CylinderGeometry(r * 0.905, r * 0.905, 0.025, 10, 1, true), hoop, D.at(p[0], p[1], p[2], rx, 0, 0)); }
}
// A coil of rope lying flat, flaked in turns: rings of the given radii one on the other (each a flattened torus).
function coil(B, x, y, z, rings, tube, col) {
  let yy = y;
  for (const r of rings) { B.geo(new THREE.TorusGeometry(r, tube, 4, 11), col, B.at(x, yy + tube * 0.7, z, Math.PI / 2, 0, 0, 1, 1, 0.7)); yy += tube * 1.25; }
  return yy;
}

// The sea anchor, stowed on the foredeck with its rode flaked down beside it, ready to stream from the bow.
//   basic: a canvas drogue (a cone on its iron hoop) folded flat, its bridle to a thimble, the hemp warp in a coil
//   good:  the parachute packed in a red nylon bag in two chocks, the nylon rode in a bigger coil
//   best:  a bigger parachute in a blue bag on a teak grating, a bronze swivel, a trip line with its buoy, a leather chafe guard
function drawSeaAnchor(B, D, G, K, [x, z, ry, on, k1], L, k = 1) {
  frame(B, D, x, baseY(G, K, z, on), z, ry, 0, k1 ?? k, pitchAt(K, z, k1 ?? k, on));
  if (L === 1) {
    const r = 0.16, len = 0.46, f = 0.42, xc = 0.12;   // the drogue lies along z, its mouth aft (-z), squashed flat (f)
    B.geo(new THREE.CylinderGeometry(0.04, r, len, 8, 1, true), CANVAS, B.at(xc, r * f, 0, Math.PI / 2, 0, 0, 1, 1, f));
    B.geo(new THREE.CircleGeometry(0.04, 8), CANVAS2, B.at(xc, r * f, len / 2, 0, 0, 0, 1, f, 1));   // its narrow end, sewn shut
    B.geo(new THREE.TorusGeometry(r, 0.014, 4, 12), IRON, B.at(xc, r * f, -len / 2, 0, 0, 0, 1, f, 1));   // the hoop at the mouth
    for (const u of [-0.12, 0.1]) { const rr = lerp(r, 0.04, (u + len / 2) / len) + 0.006; D.geo(new THREE.TorusGeometry(rr, 0.008, 3, 10), ROPE, D.at(xc, r * f, u, 0, 0, 0, 1, f, 1)); }   // its stops
    const th = V3(xc - 0.02, 0.03, -len / 2 - 0.09);
    for (const a of [0.4, 2.1, 4.2]) D.rod(V3(xc + Math.cos(a) * r * 0.95, r * f + Math.sin(a) * r * f * 0.95, -len / 2), th, 0.006, 0.006, ROPE, 3);   // the bridle to its thimble
    D.geo(new THREE.TorusGeometry(0.022, 0.007, 3, 8), IRON, D.at(th.x, th.y, th.z, Math.PI / 2, 0, 0));
    const top = coil(B, -0.17, 0, -0.02, [0.13, 0.1], 0.032, ROPE);
    D.rod(th, V3(-0.1, top - 0.01, -0.08), 0.014, 0.014, ROPE, 4);   // the warp from the thimble onto the coil
  } else {
    const best = L >= 3, r = best ? 0.14 : 0.12, len = best ? 0.36 : 0.3, xc = 0.13, base = best ? 0.032 : 0, col = best ? NYLON2 : NYLON;   // (base: on the grating's slats)
    if (best) {   // a teak grating under it all
      B.box(0.64, 0.04, 0.66, TEAK2, 0, 0.0, 0);
      for (let i = -2; i <= 2; i++) D.box(0.62, 0.012, 0.045, TEAK, 0, 0.024, i * 0.13);
    } else for (const sz of [-0.13, 0.13]) B.box(0.3, 0.06, 0.05, TEAK2, xc, 0.0, sz);   // two chocks
    const yb = base + r * 0.82 + (best ? 0.005 : 0.0);
    B.geo(bag(r, len), col, B.at(xc, yb, 0, Math.PI / 2, 0, 0, 1, 0.82, 1));
    for (const sz of [-len * 0.28, len * 0.28]) D.geo(new THREE.TorusGeometry(r + 0.005, 0.009, 3, 12), best ? LINE : ROPE, D.at(xc, yb, sz, 0, 0, 0, 1, 0.82, 1));   // its lashings
    D.geo(cyl(0.03, 0.045, 0.05, 8), col, D.at(xc, yb, -(len / 2 + r * 0.9), Math.PI / 2, 0, 0));   // the gathered neck
    const top = coil(B, -0.16, base, -0.02, best ? [0.14, 0.12, 0.1] : [0.14, 0.11], best ? 0.03 : 0.028, LINE);
    const neck = V3(xc, yb, -(len / 2 + r * 0.9) - 0.03);
    if (best) {   // the bronze swivel and shackle between the bridle and the rode, the chafe guard on the rode, the trip line's buoy forward
      const sw = V3(xc - 0.06, base + 0.035, neck.z - 0.07);
      D.rod(neck, sw, 0.012, 0.012, LINE, 4);
      B.geo(cyl(0.02, 0.02, 0.07, 8), BRONZE, B.at(sw.x, sw.y, sw.z, Math.PI / 2, 0, 0)); D.geo(new THREE.TorusGeometry(0.022, 0.007, 3, 8), BRONZE, D.at(sw.x, sw.y, sw.z - 0.05, 0, Math.PI / 2, 0));
      B.rod(V3(sw.x - 0.01, sw.y, sw.z + 0.02), V3(-0.1, top - 0.02, -0.09), 0.026, 0.026, LEATHER, 6, true);   // the chafe guard where the rode leads off the coil
      B.geo(new THREE.SphereGeometry(0.06, 8, 5), BUOY, B.at(-0.16, 0.075, 0.24));   // the trip line's buoy on the grating, its line in a small coil
      coil(D, xc - 0.15, 0.02, len / 2 + 0.04, [0.055], 0.012, LINE);
    } else D.rod(neck, V3(-0.09, top - 0.02, -0.08), 0.013, 0.013, LINE, 4);
  }
  unframe(B, D);
}

// The log by the taffrail, laid out athwartships in a strip about 0.3 m deep (ry 0: across the boat, the dial facing forward).
// basic: a chip log: the log reel in its stand, the chip beside it and the sand glass; good: a taffrail log: a brass register on a
// teak post, its line coiled at the post's foot and the spinner in its chock; best: a bronze patent log with its mile bell, and a
// sounding machine (a drum of wire in iron cheeks, a crank and a brake) with the lead stood beside it.
function drawLogLine(B, D, G, K, [x, z, ry, on, yr], L) {
  if (on === 'rail') { drawRailLog(B, D, [x, yr, z, ry], L); return; }
  frame(B, D, x, baseY(G, K, z, on), z, ry);
  if (L === 1) {
    B.box(0.4, 0.03, 0.12, TEAK2, 0, 0.0, 0);   // the stand's foot
    for (const sx of [-0.17, 0.17]) B.box(0.03, 0.24, 0.05, TEAK2, sx, 0.12, 0);   // its cheeks
    const yr = 0.2;
    B.geo(cyl(0.012, 0.012, 0.42, 6), TEAK2, B.at(0, yr, 0, 0, 0, Math.PI / 2));   // the spindle, its ends the handles
    B.geo(cyl(0.075, 0.075, 0.24, 10), ROPE, B.at(0, yr, 0, 0, 0, Math.PI / 2));   // the line on the reel
    for (const sx of [-0.13, 0.13]) B.geo(cyl(0.11, 0.11, 0.016, 12), TEAK, B.at(sx, yr, 0, 0, 0, Math.PI / 2));   // the reel's flanges
    for (const sx of [-0.06, 0.02, 0.09]) D.geo(cyl(0.077, 0.077, 0.008, 10), '#7a3a2a', D.at(sx, yr, 0, 0, 0, Math.PI / 2));   // knots marked in the line
    B.geo(new THREE.CylinderGeometry(0.13, 0.13, 0.014, 5, 1, false, 0, Math.PI / 2), TEAK, B.at(-0.3, 0.007, -0.07, 0, Math.PI * 0.25, 0));   // the chip, a quadrant of board, flat on deck
    D.box(0.09, 0.016, 0.02, LEAD, -0.3 + 0.065, 0.018, -0.07 + 0.065, 0, -Math.PI * 0.25, 0);   // the lead on its arc
    D.rod(V3(-0.27, 0.016, -0.04), V3(-0.12, 0.13, 0.0), 0.005, 0.005, ROPE, 3);   // its bridle up to the reel
    const gx = 0.3, gz = 0;   // the sand glass in its little frame
    for (const yy of [0.008, 0.132]) B.geo(cyl(0.034, 0.034, 0.016, 8), TEAK2, B.at(gx, yy, gz));
    for (const a of [0, 2.09, 4.19]) D.box(0.008, 0.12, 0.008, TEAK2, gx + Math.cos(a) * 0.027, 0.07, gz + Math.sin(a) * 0.027);
    B.geo(new THREE.CylinderGeometry(0.004, 0.024, 0.055, 8), GLASSC, B.at(gx, 0.043, gz)); B.geo(new THREE.CylinderGeometry(0.024, 0.004, 0.055, 8), GLASSC, B.at(gx, 0.098, gz));
    D.geo(new THREE.CylinderGeometry(0.004, 0.018, 0.02, 6), '#e6cf8f', D.at(gx, 0.026, gz));   // the sand run down
  } else {
    const best = L >= 3, metal = best ? BRONZE : BRASS, px = best ? -0.05 : 0, h = 0.5;
    B.box(0.16, 0.03, 0.16, TEAK2, px, 0.0, 0);   // the post's foot, bolted to the deck
    B.box(0.075, h, 0.075, TEAK, px, h / 2, 0);   // the post
    B.box(0.03, 0.08, 0.14, metal, px, h - 0.02, 0.0);   // the bracket
    const yr = h + 0.07;
    B.geo(cyl(0.05, 0.05, 0.16, 12), metal, B.at(px, yr, 0.0, Math.PI / 2, 0, 0));   // the register, its dial forward (+z)
    B.geo(cyl(0.043, 0.043, 0.006, 12), DIAL, B.at(px, yr, 0.082, Math.PI / 2, 0, 0));
    D.box(0.004, 0.034, 0.003, '#2b2a2e', px, yr + 0.01, 0.087, 0, 0, -0.5); D.box(0.003, 0.022, 0.003, '#b8463a', px, yr + 0.005, 0.087, 0, 0, 1.2);
    D.geo(new THREE.TorusGeometry(0.05, 0.007, 3, 12), metal, D.at(px, yr, 0.083));   // the bezel
    D.geo(cyl(0.012, 0.02, 0.05, 6), metal, D.at(px, yr, -0.1, Math.PI / 2, 0, 0)); D.geo(new THREE.TorusGeometry(0.016, 0.005, 3, 8), metal, D.at(px, yr, -0.13, 0, Math.PI / 2, 0));   // the hook the line hangs on
    if (best) { B.geo(new THREE.CylinderGeometry(0.016, 0.045, 0.05, 10, 1, true), BRONZE, B.at(px, yr + 0.085, 0)); D.geo(cyl(0.006, 0.006, 0.04, 4), BRONZE, D.at(px, yr + 0.05, 0)); D.geo(new THREE.SphereGeometry(0.012, 5, 3), BRONZE, D.at(px, yr + 0.115, 0)); }   // the mile bell on top
    const cx = px - 0.2;
    coil(B, cx, 0.0, 0, [0.1, 0.085], 0.022, LINE);   // the log line, hauled in and coiled at the foot (stowed)
    D.rod(V3(px, yr - 0.02, -0.13), V3(cx + 0.06, 0.06, -0.04), 0.008, 0.008, LINE, 3);
    // the spinner in its chock (a brass torpedo with three fins), across the deck by the post
    const sx = best ? cx : px + 0.2, sz = best ? 0 : 0;
    if (best) { /* (on the best one it lies on the coil) */ B.geo(new THREE.CylinderGeometry(0.008, 0.024, 0.2, 8), metal, B.at(sx, 0.085, sz, 0, 0, Math.PI / 2)); for (const a of [0, 2.09, 4.19]) D.box(0.06, 0.04, 0.004, metal, sx - 0.07, 0.085 + Math.sin(a) * 0.022, sz + Math.cos(a) * 0.022, a, 0, 0); }
    else { B.box(0.26, 0.04, 0.1, TEAK2, sx, 0.0, sz); B.geo(new THREE.CylinderGeometry(0.008, 0.024, 0.2, 8), metal, B.at(sx, 0.045, sz, 0, 0, Math.PI / 2)); for (const a of [0, 2.09, 4.19]) D.box(0.06, 0.04, 0.004, metal, sx - 0.07, 0.045 + Math.sin(a) * 0.022, sz + Math.cos(a) * 0.022, a, 0, 0); }
    if (best) {   // the sounding machine: iron cheeks, a drum of wire, a crank and a brake; the lead stood beside it
      const mx = 0.22, my = 0.2;
      for (const s of [-0.09, 0.09]) B.box(0.025, 0.26, 0.24, IRON, mx + s, 0.13, 0);
      B.box(0.22, 0.03, 0.28, TEAK2, mx, 0.0, 0);
      B.geo(cyl(0.1, 0.1, 0.15, 12), WIRE, B.at(mx, my, 0, 0, 0, Math.PI / 2));
      for (const s of [-0.075, 0.075]) D.geo(cyl(0.11, 0.11, 0.012, 12), IRON, D.at(mx + s, my, 0, 0, 0, Math.PI / 2));
      D.geo(cyl(0.012, 0.012, 0.26, 6), IRON, D.at(mx, my, 0, 0, 0, Math.PI / 2));
      D.box(0.02, 0.16, 0.025, IRON, mx + 0.13, my - 0.06, 0.0); D.geo(cyl(0.012, 0.012, 0.08, 6), TEAK, D.at(mx + 0.17, my - 0.13, 0, 0, 0, Math.PI / 2));   // the crank and its handle
      D.box(0.03, 0.03, 0.16, BRONZE, mx - 0.11, my + 0.1, 0.0, -0.4, 0, 0);   // the brake lever
      B.geo(cyl(0.035, 0.03, 0.2, 8), LEAD, B.at(mx + 0.27, 0.1, 0.02));   // the lead, armed with tallow in its foot
      D.geo(new THREE.TorusGeometry(0.014, 0.005, 3, 8), IRON, D.at(mx + 0.27, 0.215, 0.02, 0, Math.PI / 2, 0));
    }
  }
  unframe(B, D);
}

// The log clamped on the head of a rail stanchion (a boat with no deck at her taffrail), the origin at the stanchion's top, local +z
// forward and +x inboard (to port: she carries it to starboard). basic: the chip log's reel in a bracket with its sand glass, the chip
// hung on its lanyard; good: a brass register on a bracket, its line coiled and hung on the lifeline aft; best: the bronze patent log
// with its bell, and a small sounding machine clamped lower on the stanchion, outboard, its lead hung under it.
function drawRailLog(B, D, [x, y, z, ry], L) {
  frame(B, D, x, y, z, ry);
  const best = L >= 3, metal = L === 1 ? TEAK2 : best ? BRONZE : BRASS;
  // the clamp: a sleeve round the stanchion between its two lifelines (open: the stanchion runs through it), a strap up its outboard
  // side to the bracket on the stanchion's head, and the clamp's bolt lugs outboard
  B.geo(new THREE.CylinderGeometry(0.026, 0.026, 0.07, 8, 1, true), L === 1 ? IRON : metal, B.at(0, -0.09, 0));
  B.box(0.012, 0.1, 0.03, L === 1 ? IRON : metal, -0.032, -0.04, 0);
  for (const s of [-1, 1]) D.box(0.022, 0.012, 0.036, IRON, -0.036, -0.09 + s * 0.022, 0);
  if (L === 1) {
    for (const sx of [-0.07, 0.07]) B.box(0.018, 0.14, 0.05, TEAK2, sx, 0.07, 0);   // the bracket's cheeks
    B.box(0.16, 0.02, 0.06, TEAK2, 0, 0.025, 0);   // (clear of the stanchion's head)
    B.geo(cyl(0.01, 0.01, 0.2, 6), TEAK2, B.at(0, 0.1, 0, 0, 0, Math.PI / 2));   // the spindle
    B.geo(cyl(0.05, 0.05, 0.11, 10), ROPE, B.at(0, 0.1, 0, 0, 0, Math.PI / 2));   // the line on the reel
    for (const sx of [-0.055, 0.055]) B.geo(cyl(0.072, 0.072, 0.012, 12), TEAK, B.at(sx, 0.1, 0, 0, 0, Math.PI / 2));   // the flanges
    for (const sx of [-0.02, 0.025]) D.geo(cyl(0.052, 0.052, 0.006, 10), '#7a3a2a', D.at(sx, 0.1, 0, 0, 0, Math.PI / 2));   // knots in the line
    D.rod(V3(0.07, 0.03, 0.02), V3(0.1, -0.12, 0.08), 0.004, 0.004, ROPE, 3);   // the chip's lanyard, the chip hung on it inboard
    B.geo(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 5, 1, false, 0, Math.PI / 2), TEAK, B.at(0.1, -0.12, 0.08, Math.PI / 2, 0, Math.PI * 0.75));
    const gx = 0.09;   // the sand glass in a little rack on the inboard cheek
    for (const yy of [0.03, 0.13]) B.geo(cyl(0.024, 0.024, 0.012, 8), TEAK2, B.at(gx, yy, 0));
    B.geo(new THREE.CylinderGeometry(0.003, 0.018, 0.045, 8), GLASSC, B.at(gx, 0.058, 0)); B.geo(new THREE.CylinderGeometry(0.018, 0.003, 0.045, 8), GLASSC, B.at(gx, 0.103, 0));
    D.geo(new THREE.CylinderGeometry(0.003, 0.013, 0.016, 6), '#e6cf8f', D.at(gx, 0.044, 0));
  } else {
    const yr = 0.11;
    B.box(0.03, 0.07, 0.03, metal, 0, 0.05, 0); B.box(0.05, 0.012, 0.03, metal, -0.017, 0.021, 0);   // the bracket on the stanchion's head, its foot on the strap
    B.geo(cyl(0.045, 0.045, 0.15, 12), metal, B.at(0, yr, 0, Math.PI / 2, 0, 0));   // the register, its dial forward (+z), to the helm
    B.geo(cyl(0.038, 0.038, 0.006, 12), DIAL, B.at(0, yr, 0.077, Math.PI / 2, 0, 0));
    D.box(0.004, 0.03, 0.003, '#2b2a2e', 0, yr + 0.008, 0.082, 0, 0, -0.5); D.box(0.003, 0.02, 0.003, '#b8463a', 0, yr + 0.004, 0.082, 0, 0, 1.2);
    D.geo(new THREE.TorusGeometry(0.045, 0.006, 3, 12), metal, D.at(0, yr, 0.078));   // the bezel
    D.geo(cyl(0.01, 0.018, 0.045, 6), metal, D.at(0, yr, -0.095, Math.PI / 2, 0, 0));   // the eye the line hangs on
    if (best) { B.geo(new THREE.CylinderGeometry(0.014, 0.04, 0.045, 10, 1, true), BRONZE, B.at(0, yr + 0.075, 0)); D.geo(cyl(0.005, 0.005, 0.035, 4), BRONZE, D.at(0, yr + 0.043, 0)); D.geo(new THREE.SphereGeometry(0.011, 5, 3), BRONZE, D.at(0, yr + 0.1, 0)); }   // the mile bell
    // the line, hauled in and coiled, hung over the upper lifeline aft of the stanchion (the lifeline runs aft and a little inboard)
    // (the sloop's upper lifeline, 0.3 m aft of the stanchion, is at (0.06, 0.012): the coils hang across it, the line through them)
    const cz = -0.3, cx = 0.06, cy = -0.04;
    B.geo(new THREE.TorusGeometry(0.085, 0.018, 5, 14), LINE, B.at(cx, cy, cz)); B.geo(new THREE.TorusGeometry(0.075, 0.016, 5, 14), LINE, B.at(cx, cy + 0.01, cz - 0.025));
    D.rod(V3(0, yr - 0.02, -0.11), V3(cx - 0.06, cy + 0.06, cz), 0.006, 0.006, LINE, 3);
    // the spinner lashed to the stanchion below the clamp, nose down
    B.geo(new THREE.CylinderGeometry(0.022, 0.007, 0.18, 8), metal, B.at(0.08, -0.15, 0.06));
    for (const a of [0, 2.09, 4.19]) D.box(0.004, 0.05, 0.04, metal, 0.08 + Math.cos(a) * 0.02, -0.09, 0.06 + Math.sin(a) * 0.02, 0, -a, 0);
    D.rod(V3(0.02, -0.08, 0.02), V3(0.08, -0.06, 0.06), 0.004, 0.004, ROPE, 3);   // its lanyard to the clamp
    if (best) {   // the sounding machine: a drum of wire in iron cheeks, clamped to the stanchion lower down and outboard; the lead under it
      const my = -0.4, mx = -0.1;
      B.geo(new THREE.CylinderGeometry(0.032, 0.032, 0.06, 8, 1, true), IRON, B.at(-0.006, my, 0));   // its clamp (a sleeve round the stanchion, which leans out a little below)
      B.box(0.07, 0.025, 0.03, IRON, -0.068, my, 0);   // (its arm, from the sleeve's outboard side)
      for (const s of [-0.045, 0.045]) B.box(0.012, 0.15, 0.15, IRON, mx, my, s);
      B.geo(cyl(0.06, 0.06, 0.08, 12), WIRE, B.at(mx, my, 0, Math.PI / 2, 0, 0));
      D.geo(cyl(0.008, 0.008, 0.13, 6), IRON, D.at(mx, my, 0, Math.PI / 2, 0, 0));
      D.box(0.012, 0.09, 0.015, IRON, mx, my - 0.04, 0.07); D.geo(cyl(0.008, 0.008, 0.05, 6), TEAK, D.at(mx - 0.025, my - 0.085, 0.07, 0, 0, Math.PI / 2));   // the crank
      B.geo(cyl(0.022, 0.018, 0.12, 8), LEAD, B.at(mx, my - 0.15, 0)); D.rod(V3(mx, my - 0.06, 0), V3(mx, my - 0.09, 0), 0.003, 0.003, WIRE, 3);   // the lead
    }
  }
  unframe(B, D);
}

// The chronometer at the nav station: a small teak shelf with a fiddle rail on a house face by the companionway, the box on it with
// its lid up against the face. basic: a deck watch in a padded box; good: a marine chronometer in gimbals in a brass-bound
// mahogany box; best: two chronometers side by side in a brass-bound teak case. [x, y, z, fwd]: the shelf's middle at the face.
function drawChrono(B, D, G, K, [x, yU, z, fwd, shut], L) {
  const y = K.deckHeight(z) + yU;
  if (fwd) { const h = G.houses.find((q) => Math.abs(q.z1 - z) < 0.02), yb = K.deckHeight(z) - 0.02, tw = K.deckHeight((h.z0 + h.z1) / 2) + h.h + 0.025, rake = h.low ? 0 : 0.12;
    frame(B, D, x, y, z - rake * (y - yb) / (tw - yb) + 0.004, 0, -Math.atan(rake / (tw - yb))); }
  else frame(B, D, x, y, z - 0.004, Math.PI);   // local +z out of the face
  const w = L >= 3 ? 0.4 : L >= 2 ? 0.27 : 0.2, dp = L >= 2 ? 0.24 : 0.17, wood = L >= 3 ? TEAK : L >= 2 ? MAHOG : TEAK2;
  B.box(w, 0.025, dp, TEAK, 0, 0, dp / 2);   // the shelf
  B.box(w, 0.06, 0.015, TEAK2, 0, -0.01, 0.0075);   // its back batten on the face
  D.box(w, 0.035, 0.012, TEAK2, 0, 0.03, dp - 0.006); for (const s of [-1, 1]) D.box(0.012, 0.035, dp, TEAK2, s * (w / 2 - 0.006), 0.03, dp / 2);   // the fiddle rail
  for (const s of [-1, 1]) B.box(0.02, 0.1, 0.02, TEAK2, s * (w / 2 - 0.04), -0.07, dp * 0.4, Math.PI / 4.5, 0, 0);   // the brackets under it
  const y0 = 0.0125, bw = L >= 3 ? 0.35 : L >= 2 ? 0.2 : 0.13, bh = L >= 2 ? 0.13 : 0.06, bd = L >= 2 ? 0.19 : 0.11, bz = 0.03 + bd / 2;
  B.box(bw, bh, bd, wood, 0, y0 + bh / 2, bz);   // the box
  // the lid, up against the face, its lining showing
  if (shut) {   // the lid closed: a frame round its glass, the dials seen through it
    const t = y0 + bh + 0.006, f = 0.022;
    for (const sz of [-1, 1]) B.box(bw, 0.012, f, wood, 0, t, bz + sz * (bd / 2 - f / 2));
    for (const sx of [-1, 1]) B.box(f, 0.012, bd - 2 * f, wood, sx * (bw / 2 - f / 2), t, bz);
  } else { B.box(bw, bd, 0.012, wood, 0, y0 + bh + bd / 2, 0.022); D.box(bw - 0.02, bd - 0.02, 0.004, L >= 2 ? '#7a2f3a' : PAD, 0, y0 + bh + bd / 2, 0.03); }
  const dials = L >= 3 ? [-0.085, 0.085] : [0], r = L >= 3 ? 0.06 : L >= 2 ? 0.065 : 0.04, top = y0 + bh;
  for (const dx of dials) {
    B.geo(cyl(r + 0.01, r + 0.01, 0.012, 14), BRASS, B.at(dx, top + 0.004, bz));   // the gimbal ring (a watch: its bezel)
    B.geo(cyl(r, r, 0.006, 14), DIAL, B.at(dx, top + 0.011, bz));
    D.box(0.005, 0.003, r * 0.8, '#2b2a2e', dx, top + 0.016, bz - r * 0.25, 0, 0.6, 0); D.box(0.004, 0.003, r * 0.55, '#2b2a2e', dx, top + 0.016, bz - r * 0.2, 0, -1.1, 0);   // the hands
    if (L >= 2) D.geo(cyl(r * 0.22, r * 0.22, 0.004, 8), '#f8f4e6', D.at(dx, top + 0.016, bz + r * 0.45));   // the seconds dial
  }
  if (L >= 2) {   // brass bound: the corners, the rims and the escutcheon; the handles on the ends
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) D.box(0.018, bh + 0.004, 0.018, BRASS, sx * (bw / 2 - 0.007), y0 + bh / 2, bz + sz * (bd / 2 - 0.007));
    D.box(bw + 0.004, 0.014, 0.014, BRASS, 0, top - 0.006, bz + bd / 2 - 0.005); D.box(bw + 0.004, 0.014, 0.014, BRASS, 0, y0 + 0.008, bz + bd / 2 - 0.005);
    D.box(0.03, 0.035, 0.004, BRASS, 0, y0 + bh * 0.6, bz + bd / 2 + 0.002);
    for (const sx of [-1, 1]) D.geo(new THREE.TorusGeometry(0.022, 0.005, 3, 8, Math.PI), BRASS, D.at(sx * (bw / 2 + 0.003), y0 + bh * 0.55, bz, 0, Math.PI / 2, 0));
    if (L >= 3) D.box(0.07, 0.02, 0.003, GILT, 0, y0 + bh * 0.3, bz + bd / 2 + 0.002);   // the maker's plate
  } else D.box(0.02, 0.012, 0.004, BRASS, 0, y0 + bh * 0.6, bz + bd / 2 + 0.002);   // a little hasp
  unframe(B, D);
}

// The long-voyage hold, its casks lashed on deck in a rack on two bearers. basic: two water barrels standing in a chock, lashed
// together; good: three casks (two on a narrow rack) lying in the rack; best: a tier of casks, two on the three below (one on two
// on a narrow rack) with copper hoops, and a bundle of the cooper's spare staves lashed at its end.
function drawHold(B, D, G, K, [x, z, ry, on, n, low], L, k = 1) {
  frame(B, D, x, baseY(G, K, z, on) - (low === 'stand' && on === 'roof' ? 0.045 : 0), z, ry, 0, k, pitchAt(K, z, k, on));   // (standing: down onto the roof's side, off its crown)
  if (low === 'stand') {   // two casks on end in a chock, lashed together and down to it: bigger at each level, copper hooped at the best
    const r = [0.11, 0.115, 0.12][L - 1], h = [0.36, 0.38, 0.4][L - 1], hoop = L >= 3 ? COPPER : HOOP, sx = r + 0.012, cw = 2 * sx + 2 * r + 0.04;
    B.box(cw, 0.05, 2 * r + 0.04, TEAK2, 0, 0.0, 0);   // the chock
    for (const s of [-sx, sx]) { cask(B, D, s, 0.025 + h / 2, 0, r, h, false, CASK, hoop); D.geo(cyl(0.02, 0.02, 0.025, 6), TEAK2, D.at(s, 0.025 + h + 0.005, 0.03)); }
    const yl = 0.025 + h * 0.62, rr = r * 0.99 + 0.008;
    for (const s of [-1, 1]) D.geo(new THREE.TorusGeometry(rr, 0.007, 3, 8, Math.PI), ROPE, D.at(s * sx, yl, 0, Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2));
    for (const sz of [-1, 1]) D.rod(V3(-sx, yl, sz * rr), V3(sx, yl, sz * rr), 0.007, 0.007, ROPE, 3);
    for (const s of [-1, 1]) D.rod(V3(s * (sx + rr), yl, 0), V3(s * (cw / 2 - 0.01), 0.03, 0), 0.007, 0.007, ROPE, 3);   // and down to eyes in the chock's ends
    unframe(B, D);
    return;
  }
  if (L === 1) {
    const r = 0.13, h = 0.42;
    B.box(0.6, 0.05, 0.32, TEAK2, 0, 0.0, 0);   // the chock
    for (const sx of [-0.15, 0.15]) { cask(B, D, sx, 0.025 + h / 2, 0, r, h, false, CASK, HOOP); D.geo(cyl(0.022, 0.022, 0.03, 6), TEAK2, D.at(sx, 0.025 + h + 0.005, 0.04)); }
    const yl = 0.025 + h * 0.62, rr = r * 0.99 + 0.008;   // the lashing round both
    for (const sx of [-1, 1]) D.geo(new THREE.TorusGeometry(rr, 0.008, 3, 8, Math.PI), ROPE, D.at(sx * 0.15, yl, 0, Math.PI / 2, 0, sx > 0 ? -Math.PI / 2 : Math.PI / 2));
    for (const sz of [-1, 1]) D.rod(V3(-0.15, yl, sz * rr), V3(0.15, yl, sz * rr), 0.008, 0.008, ROPE, 3);
  } else {
    const best = L >= 3, r = best ? 0.15 : 0.14, len = best ? 0.5 : 0.46, nb = n === 2 ? 2 : 3, gap = 2 * r + 0.02, hoop = best ? COPPER : HOOP;
    const xs = Array.from({ length: nb }, (_, i) => (i - (nb - 1) / 2) * gap), w = nb * gap + 0.06, yc = r + 0.045;
    for (const sz of [-len * 0.3, len * 0.3]) B.box(w, 0.09, 0.07, TEAK2, 0, 0.0, sz);   // the bearers, scored for the casks
    for (const cx of xs) { cask(B, D, cx, yc, 0, r, len, true, CASK, hoop); D.geo(cyl(0.022, 0.022, 0.03, 6), TEAK2, D.at(cx, yc + r * 0.97, 0.03)); }
    let ytop = yc + r;
    if (best) {   // the tier above, in the hollows between the casks below (not where the boom sweeps low over it: 'low')
      const dy = Math.sqrt(gap * gap - (gap / 2) * (gap / 2));
      if (low !== 'low') { for (let i = 0; i < nb - 1; i++) { const cx = (xs[i] + xs[i + 1]) / 2; cask(B, D, cx, yc + dy, 0, r, len, true, CASK, hoop); } ytop = yc + dy + r; }
      for (const sx of [-1, 1]) B.box(0.05, 0.05, 0.09, TEAK2, sx * (w / 2 - 0.02), 0.07, 0);   // the end chocks
      const ex = w / 2 + 0.02;   // the spare staves, a bundle on end against the rack's end, lashed to it
      for (let i = 0; i < 5; i++) B.box(0.03, 0.56, 0.07, TEAK, ex + (i % 2) * 0.03, 0.26, -0.14 + i * 0.07, 0, 0.08 * (i - 2), 0);
      for (const yy of [0.14, 0.42]) D.box(0.075, 0.015, 0.38, ROPE, ex + 0.015, yy, 0.0);
    }
    for (const sz of [-len * 0.3, len * 0.3]) D.rod(V3(-w / 2 + 0.02, 0.05, sz), V3(w / 2 - 0.02, 0.05, sz), 0.008, 0.008, ROPE, 3);   // the lashings along the bearers
    D.rod(V3(-w / 2 + 0.02, 0.05, 0), V3(0, ytop + 0.008, 0), 0.008, 0.008, ROPE, 3); D.rod(V3(0, ytop + 0.008, 0), V3(w / 2 - 0.02, 0.05, 0), 0.008, 0.008, ROPE, 3);   // and over the top
  }
  unframe(B, D);
}

// ───────────────────────────── At sea: the effects ─────────────────────────────
/** What the barometer says, from samples of the weather ahead: kinds[i] is the weather kind at i half-hours from now
 *  ('calm' | 'breezy' | 'squall' | 'storm' | 'fog'), sigma[i] its strength. hours: how far the glass reads. */
export function forecastText(kinds, sigma, hours, withWind = false) {
  const RANK = { calm: 0, breezy: 1, fog: 1, squall: 2, storm: 3 }, now = kinds[0];
  const word = { calm: 'fair weather', breezy: 'a fresh breeze', squall: 'a squall', storm: 'a storm', fog: 'fog' };
  const when = (i) => { const h = i / 2; return h <= 1 ? 'within the hour' : `in about ${Math.round(h)} hours`; };
  const wind = (s) => (s > 0.75 ? ' with winds near gale force' : s > 0.4 ? ' with strong gusts' : s > 0.15 ? ' with a fresh wind' : '');
  for (let i = 1; i < kinds.length; i++) {
    if (kinds[i] === now) continue;
    const worse = RANK[kinds[i]] > RANK[now] || (kinds[i] === 'fog' && now !== 'fog');
    if (worse) return `The glass is falling: ${word[kinds[i]]} ${when(i)}${withWind && kinds[i] !== 'fog' ? wind(sigma[i]) : ''}.`;
    return `The glass is rising: ${kinds[i] === 'calm' ? 'clearing' : word[kinds[i]]} ${when(i)}.`;
  }
  return `The glass is steady: ${now === 'calm' ? 'fair weather' : word[now]} for the next ${hours} hours.`;
}

/** The parts at sea. Call once, after the shipyard (it reads yard.record and yard.shown) and after createShipyard has set boat.biteQuiet. */
export function createParts2({ state, boat, yard, player = null, weather = null, events = null, wrecks = null, modes = null } = {}) {
  const mine = () => yard.shown === yard.record;
  const lv = (k) => (mine() ? yard.record.up[k] | 0 : 0);
  const aboard = () => !player || player.mode === 'helm' || player.mode === 'crew';
  const say = (text) => { if (player && player.say) player.say(text); else if (state.emit) state.emit('message', text); };

  // the fighting chair: fishing.js multiplies a new fight's tire time by this
  boat.fightTire = (kg) => (kg >= P2.chair.minKg ? P2.chair.tire[lv('chair')] ?? 1 : 1);
  // the pot hauler: activities.js hauls within this many metres
  boat.potReach = () => P2.hauler.reach[lv('hauler')] ?? P2.hauler.reach[0];
  // the bait tank: on top of the skiff's quiet hull (shipyard.js), while she lies still
  const quiet0 = boat.biteQuiet;
  boat.biteQuiet = (x, z) => {
    const q = quiet0 ? quiet0(x, z) : 1, b = lv('bait');
    if (!b || !aboard()) return q;
    const still = boat.anchorState === 'set' || boat.anchored || Math.abs(boat.speed) < P2.bait.still;
    return still ? q * P2.bait.wait[b] : q;
  };
  // the water casks: more litres in the cask (Survival), on top of what integrate.js gives
  if (modes) { const cask0 = modes.caskExtra; modes.caskExtra = () => (typeof cask0 === 'function' ? cask0() | 0 : 0) + (P2.casks.litres[yard.record.up.casks | 0] || 0); }

  // ── the glass: a line in the shipyard's HUD while aboard your own boat with a barometer fitted ──
  let chip = null, readT = 0, text = '';
  const kinds = [], sig = [];
  function reading() {
    const L = lv('chart'), hrs = P2.chart.hours[L] || 0;
    if (!L || !weather || !weather.at || !state.g) return '';
    const T = ((state.g.day || 1) - 1) * 1200 + (state.g.time || 0), p = boat.position;
    const danger = weather.glassNote ? weather.glassNote(p.x, p.z) : '';   // rogue.js, waterspouts.js: a storm danger close by comes first
    if (danger) return danger;
    kinds.length = 0; sig.length = 0;
    for (let i = 0; i <= hrs * 2; i++) { const w = weather.at(p.x, p.z, T + i * HOUR / 2); kinds.push(w.kind); sig.push(w.sigma); }
    return forecastText(kinds, sig, hrs, L >= 3);
  }
  function hud(dt) {
    if (typeof document === 'undefined') return;
    if (!chip) { const root = document.querySelector('.twy-hud'); if (!root) return; chip = document.createElement('div'); chip.className = 'twy-chip twy-glass'; chip.style.display = 'none'; root.appendChild(chip); }
    const show = lv('chart') > 0 && aboard() && !(yard.isOpen);
    if ((readT -= dt) <= 0 || (show && !text)) { readT = P2.chart.every; text = show ? reading() : ''; }
    const t = show ? text : '';
    if (chip.textContent !== t) chip.textContent = t;
    chip.style.display = t ? '' : 'none';
  }

  // ── rare parts: into the shipyard's storage, once each ──
  const got = () => { const g = state.g; if (!g.parts2 || typeof g.parts2 !== 'object') g.parts2 = { rare: {} }; if (!g.parts2.rare) g.parts2.rare = {}; return g.parts2.rare; };
  function grant(k, why) {
    const R = got(); if (R[k]) return false;
    const top = PARTS2[k].levels.length, Y = yard.record;
    R[k] = state.g.day || 1;
    Y.store.push({ k, lv: top });
    say(`${why} The ${PARTS2[k].levels[top - 1].name.toLowerCase()} is waiting in the shipyard's storage: fit it in the Fitting tab.`);
    if (state.emit) state.emit('change');
    return true;
  }
  if (events && events.on && P2.rare.chairContest) events.on((type, e) => { if (type === 'contest' && e && e.won) grant('chair', 'The contest committee adds a prize: a fighting chair in teak and gilt bronze.'); });
  const lootId = P2.rare.chartLoot;
  if (wrecks && wrecks.onItem) wrecks.onItem((it) => { if (it && it.id === lootId) grant('chart', 'Beside the chronometer lies a ship\'s weather station in gilt brass, still sound.'); });
  const catchUp = () => { if (state.g && state.g.found && state.g.found[lootId]) grant('chart', 'You remember the gilt weather station beside the chronometer in the wreck.'); };   // a save from before this part
  catchUp(); if (state.on) state.on('load', catchUp);

  const baseUpdate = yard.update;
  yard.update = (dt, t) => { baseUpdate(dt, t); hud(dt || 0); };
  const api = { reading, grant, get text() { return text; }, debug: { kinds, sig } };
  if (typeof window !== 'undefined' && window.__tw) window.__tw.parts2 = api;
  return api;
}

// Tidewright shipyard: boat tiers, boat upgrades, paint and flags, the shipyard panel, and what the upgrades do at sea.
//
// const yard = createShipyard({ scene, world, state, boat, player, ocean, camera, life, log, net, w, market, uiOpen });
//   create it after crew.js and market.js (it wraps boat.update, boat.cycleReef, state.stat and state.freshness)
// yard.update(dt, t)        once per frame, after crew.update (which runs boat.update); also while paused
// yard.isOpen / open(where?) / close()   the panel (E at the shipwright's bench on the home dock, or a town's harbour)
// openShipyard(where?)      the same from any module: where = { x, z, r, name } is the harbour the boat must lie in
// TIERS[i].mastH / beam / draught / bow / stern / loa / mid      each boat's size in metres (arches, canals, berths)
// yard.wire()               the boat as one short string for co-op; update() puts the host's in w.yard and reads it as a guest
// yard.craneLift(kg) / hasCrane / craneMaxKg()   salvage hook: can the crane lift this right now? { ok, text }
// yard.spec()               { tier, up, look } as drawn right now (the host's while a guest)
// Keys aboard: G next sail (helm), V wind vane, B signal flare, Z sleep in the bunk. ?yard=3full previews a boat (tests): every part at its best, varnished, tanbark sails.
//
// How it fits in. ship.js builds every tier and every upgrade part (refitBoatModel) and draws the extra masts and
// headsails (drawExtraRig). ocean.js sails her exactly as before, with two small hooks this file fills in: boat.tune
// (handling numbers per hull) and boat.sailPlan (the other sails of a larger rig). The sloop without upgrades leaves
// both alone, so she sails bit for bit as she always did. Everything is saved in state.g.yard; a save without it is a
// sloop with the upgrades it already had.
//
// Fleet, slots and parts (docs/BOATS.md sections 2 and 4): any boat can be bought at any time. Each owned boat has its own fitted
// parts, paint and name (Y.fleet[tier]). Y.up / Y.look / Y.name are accessors for the boat being sailed, so the rest of
// this file reads them as before. A part fits a free slot of its kind (SLOTS, KIND_OF); parts taken off, or left by a boat that is
// sold, wait in Y.store. Moving a part to another boat costs a little labour (partLabour). A save from before this (one shared
// set of parts and looks) loads onto the boat being sailed; parts beyond its slots go to storage, never lost.
import * as THREE from 'three';
import { paintOf, LIVERY } from './hulls.js';
import { RIG, HULL_MASK_N, refitBoatModel, refitBoatModelSteps, drawExtraRig, sailNormals, C as SHIP_C, SHIP_NAME, SHIP_PORT, REEF_LUFF, WOODS, CLOTHS, SHEATHING } from './ship.js';
import { createMainClearance } from './ocean.js';
import { frameBudget } from './lod.js';
import { isLiveItem, tankHasRoom } from './galley.js';
import { FLEET, stepFlaps, catProfile } from './fleet.js';
import { stepStow, stepLadders, stowSignals, atLadder } from './stow.js';
import { isAction, kbd, hintKey, keyText } from './controls-settings.js';   // the player's chosen keys
const trimKeys = () => { const w = hintKey('W'), s = hintKey('S'); return w === s ? w : `${w} and ${s}`; };   // one stick on a controller
import { makeSpin, stepSpin } from './spinnaker.js';
import { TIER as YACHT_TIER } from './yacht.js';   // the racing yacht's tier entry (fleet wave 2)
import { PARTS2, P2_KIND, p2Fits, p2Tune, VOYAGE_PARTS, VP_KIND, vpFits } from './parts2.js';   // the second set of parts (fleet wave 2): data, fit and handling; the voyage gear (Phase 11)
import { JUNK_TIER, JUNK_SLOTS } from './junk.js';   // the junk-rigged trader (her numbers are in junk.js)
import { KETCH, KETCH_NOW, tenderNear } from './ketch.js';   // the expedition ketch's shipyard entry and slots (Phase 6, fleet wave 2)
import { BRIG, squareDrive, squareSails } from './brig.js';   // the brigantine's shipyard entry, slots and square sails (boat 13)
import { BARQUE } from './barque.js';   // the four-masted barque's shipyard entry and slots (boat 14)
import { OUTRIGGER } from './outrigger.js';   // the reef outrigger (Phase 12 task 1.6): her numbers, slots and handling
import { FJORDBOAT } from './fjordboat.js';   // the fjord boat (Phase 13 task 1.5): the same
import { rareLevelsInto, levelOf, maxLv, drawUp, effUp, effLv, rareTune, rareFits, altOf } from './rareparts.js';   // Phase 7 gear: rare parts are levels after these parts' own (drawn and counted as a level for sale, plus their own difference)
import { fitDeck, fitDeckSteps } from './partboxes.js';   // Phase 14: walk boxes for the parts on deck
import { fitBoarding, boardingSteps } from './ladders.js';   // boarding ladders, fitted to each boat as she is built
import { heelTune } from './heel.js';   // the heel pass: each boat's drawn lean and pitch
import { buyButton, priceCell, createConfirm, ensureShopCss, tabStep, stepId, createPurse, WALK_AWAY } from './shop-ui.js';   // the shared shop pieces (buy button with the shortfall, two-press big buys, tab keys)
import { createTrollStrike, createTrollKeep } from './trollstrike.js';   // a fish on a rod in its holder, drawn in
import { createYardView, YARD_VIEW_CSS } from './yardview.js';   // your boat in view beside the panel
import { boatPic, slotPic } from './shop-pics.js';   // small pictures for the cards
import { UI_SCALE_CSS } from './ui-style.js';   // the panels' shared size rule (--ui-px)   // the livewell's rules: how many live fish a tank holds (galley.js)

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const wrapPi = (a) => a - TAU * Math.round(a / TAU);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const KN = 1.943844;

// ───────────────────────────── Data ─────────────────────────────
// Boat tiers. tune: boat.tune fields that differ from the sloop's (see ocean.js). K: drive of the whole sail plan
// relative to the sloop's. stats are measured by tests/yard/polars.mjs (14 knots of wind, flat water) and shown in the panel.
export const TIERS = [
  { id: 'sloop', name: 'Sloop', price: 0, crew: 2, holdK: 1, lengthM: 7,
    text: 'The boat you started with. One mast and two sails. Quick to turn and easy to sail alone.',
    tune: {}, K: 1, stats: { speed: 9.1, turn: 7.0, accel: 4.3, heel: 16 } },
  { id: 'cutter', name: 'Cutter', price: 4000, crew: 3, holdK: 1.6, lengthM: 9.4,
    text: 'A longer hull with a bowsprit and two headsails. Faster in a breeze, steadier in a blow, and a little slower to turn.',
    tune: { hull: 1.16, acc: 0.78, turn: 0.84, turnLag: 0.8, flow: 2.9, heel: 0.86, lee: 0.9, knock: 0.8, gale: 1 }, K: 1.0, stats: { speed: 9.8, turn: 8.7, accel: 6.2, heel: 14 } },
  { id: 'schooner', name: 'Schooner', price: 13500, crew: 4, holdK: 2.6, lengthM: 13,
    text: 'Two masts and four sails on a deep hull. She carries her way, rides out rough weather, and needs room to turn.',
    tune: { hull: 1.36, acc: 0.6, turn: 0.68, turnLag: 0.62, flow: 3.3, heel: 0.72, lee: 0.82, knock: 0.6, gale: 2 }, K: 1.0, stats: { speed: 10.8, turn: 10.9, accel: 9.1, heel: 12 } },
  { id: 'classic', name: 'Classic three-master', price: 34000, crew: 4, holdK: 4, lengthM: 14.6,
    text: 'A classic of 48 feet: three raked masts, gaff sails, a long bowsprit, a doghouse and a deckhouse with brass portholes. The fastest monohull with the wind free, and she carries her way. She will not point as high as the schooner, and she likes room to turn.',
    // polar: the gaff rig's own drive by apparent wind angle (createSailPlan): a little less close-hauled, more with the wind free.
    tune: { hull: 1.47, acc: 0.42, turn: 0.58, turnLag: 0.5, flow: 3.5, heel: 0.66, lee: 0.82, knock: 0.5, gale: 2.5, point: -0.06 }, K: 1.0, polar: { close: 0.7, free: 1.4, run: 0.6 },
    stats: { speed: 11.8, turn: 12.5, accel: 9.7, heel: 11 } },
  // The small boats (new tiers go at the end: a saved boat is her tier's number). ground: the least water she floats in, metres.
  { id: 'dinghy', name: 'Dinghy', price: 300, crew: 1, holdK: 0.25, lengthM: 3.5,
    text: 'A small open boat with a pair of oars and one lug sail. She turns in her own length, floats in a hand of water, and fits the mangrove canals and shallow lagoons where no bigger boat can go.',
    tune: { hull: 0.5, acc: 1.5, turn: 1.7, turnLag: 1.8, flow: 1.4, heel: 1.2, lee: 1.35, knock: 1.5, gale: -3, ground: 0.3 }, K: 0.62, stats: { speed: 6.1, turn: 4.3, accel: 3.1, heel: 18 } },
  { id: 'skiff', name: 'Flats skiff', price: 2000, crew: 2, holdK: 0.6, lengthM: 6,
    text: 'A flat, quiet hull that floats in knee-deep water, with casting decks and a poling platform over the stern. Over water less than 3.5 metres deep fish bite 20% sooner from her, and 38% sooner when you cast from the platform.',
    tune: { hull: 0.88, acc: 1.3, turn: 1.25, turnLag: 1.3, flow: 2.0, heel: 0.8, lee: 1.6, knock: 1.3, gale: -2, point: -0.06, ground: 0.25 }, K: 0.85, stats: { speed: 8.2, turn: 5.7, accel: 3.6, heel: 14 } },
  // The fishing smack (gaff cutter): a working boat. Big hold, deep steady hull, trolling lines that bite sooner (lineK); slower than the
  // schooner, with more leeway and a lower point. Her numbers are measured by tests/yard/polars.mjs --tier=6.
  { id: 'smack', name: 'Fishing smack', price: 9500, crew: 3, holdK: 4.8, lengthM: 12.2, lineK: 0.7,
    text: 'A 40 foot gaff cutter built to work: a deep, beamy hull with a high bulwark, a gaff mainsail with a topsail over it, a staysail and a jib on a long bowsprit. She has the biggest fish hold of any boat but the trading junk, four work slots, and her trolling lines bite sooner. She is slow and steady, slips sideways more than the schooner and will not point as high.',
    tune: { hull: 1.0, acc: 0.52, turn: 0.62, turnLag: 0.56, flow: 3.2, heel: 0.7, lee: 0.98, knock: 0.55, gale: 2, point: -0.12 }, K: 0.9, polar: { close: 0.8, free: 1.0, run: 0.9 },
    stats: { speed: 8.9, turn: 12.5, accel: 9.5, heel: 12 } },
  // The pearl lugger: a dive boat. Wide, stiff and shallow, two standing lugs: she is handy and steady, slips to leeward more than a
  // keelboat and points lower. boardReach: a swimmer climbs aboard over her dive platforms from this far off (no part needed).
  // anchorK: her anchor falls and comes home this many times faster (ocean.js). Numbers measured by tests/yard/polars.mjs --tier=7.
  { id: 'lugger', name: 'Pearl lugger', price: 5500, crew: 2, holdK: 1.8, lengthM: 10, boardReach: 7,
    text: 'A 10 metre dive boat: a low, wide deck close to the water, a platform that folds down to the water on each side, a hand pump and a copper helmet on the cabin top, and an anchor catted at the bow that goes down and comes home in half the time. She floats in half a metre of water and stands up stiffly under two lug sails. She slips sideways more than a keelboat and will not point high.',
    tune: { hull: 0.93, acc: 0.74, turn: 0.86, turnLag: 0.84, flow: 2.8, heel: 0.6, lee: 1.2, knock: 0.7, gale: 0.5, point: -0.1, ground: 0.5, anchorK: 2 }, K: 0.9, polar: { close: 0.78, free: 1.04, run: 0.9 },
    stats: { speed: 8.7, turn: 8.9, accel: 6.0, heel: 11 } },
  // The catamaran: two fine hulls far apart. She hardly heels, is the fastest boat on a reach, floats in half a metre, and pays for it:
  // she turns slowly (two long hulls, small rudders), slips to leeward, will not point, and a head sea checks her hard (punch:
  // ocean.js's head-sea check times this). twin: her hulls in the water (ocean.js). Two pairs of sweeps over her outer rails (rowing.js). Measured by polars.mjs --tier=8.
  { id: 'catamaran', name: 'Catamaran', price: 20000, crew: 4, holdK: 2.2, lengthM: 12,
    text: 'Two slim hulls under one huge flat deck, with a trampoline between the bows. She is the fastest boat on a reach, hardly heels and floats in half a metre of water. She turns slowly, will not point high and is checked hard by a head sea.',
    tune: { hull: 1.75, acc: 0.62, turn: 0.5, turnLag: 0.5, flow: 3.4, heel: 0.14, lee: 1.25, knock: 0.3, gale: 1, point: -0.14, ground: 0.5, punch: 2.6, twin: FLEET.cat.off }, K: 1.15, polar: { close: 0.72, free: 1.5, run: -0.55 },
    stats: { speed: 13.2, turn: 10.1, accel: 6.2, heel: 3 } },
  // The expedition ketch: long voyages and research (ketch.js has her numbers, her lab and her stores). Measured by polars.mjs --tier=<tierOf('ketch')>.
  { ...KETCH.yard },
  // The racing yacht (yacht.js): fastest to windward and in light air, points highest, tender and quick on the helm, a small hold.
  { ...YACHT_TIER },
];
TIERS.push(JUNK_TIER);
TIERS.push({ ...BRIG.yard });   // the brigantine (brig.js): the first ship, square sails on her foremast
TIERS.push({ ...BARQUE.yard });   // the four-masted barque (barque.js): the flagship, square sails on three masts
TIERS.push({ ...OUTRIGGER.yard });   // the reef outrigger (outrigger.js): the far coral chain's sailing canoe (regionYard: 'coral')
TIERS.push({ ...FJORDBOAT.yard });   // the fjord boat (fjordboat.js): the north's open boat (regionYard: 'north')
/** A boat's tier number from her id ('yacht', 'junk', 'ketch'...). New boats' code and tests use this, never a bare number,
 *  so boats built side by side merge in any order. */
export const tierOf = (id) => TIERS.findIndex((t) => t.id === id);
// Boat upgrades. levels: [{ name, price, text }] (level 0 = not fitted). does: one plain sentence for the list.
// Most parts come in three: basic, good and best, each a different thing to see on the boat (ship.js buildPartTiers) and each priced
// about three times the one before (docs/PROGRESSION.md). The crane and the bunk are one of a kind.
export const TIER_WORDS = ['Basic', 'Good', 'Best', 'Rare'];   // (a rare level is never for sale: parts2.js)
export const UPGRADES = {
  keel:     { name: 'Keel and ballast', does: 'Less heel, less leeway, and she points closer to the wind.',
    levels: [{ name: 'Lead ballast', price: 600, text: 'Heels 12% less, slips sideways 20% less and points 2 degrees closer to the wind.' }, { name: 'Deep keel', price: 1800, text: 'Heels 22% less, slips sideways 38% less and points 4 degrees closer to the wind.' },
      { name: 'Bulb keel', price: 5400, text: 'A faired lead bulb at the foot of the deep keel. Heels 30% less, slips sideways 50% less and points 5 degrees closer to the wind.' }] },
  rudder:   { name: 'Rudder', does: 'Turns faster, and answers the helm at low speed.',
    levels: [{ name: 'Balanced rudder', price: 400, text: 'Turns 14% faster.' }, { name: 'Racing rudder', price: 1200, text: 'Turns 28% faster and steers at a crawl.' },
      { name: 'Deep spade rudder', price: 3600, text: 'A fuller blade with a wide bronze end plate and a tiller extension. Turns 40% faster and steers when she is barely moving.' }] },
  copper:   { name: 'Bottom sheathing', does: 'A slick metal bottom: a higher top speed and quicker to get going. The metal shows in place of the bottom paint.',
    levels: [{ name: 'Copper sheathing', price: 1500, text: 'Top speed 5% higher, and 8% quicker to gather way.' }, { name: 'Yellow metal sheathing', price: 4500, text: 'Bright brass plates. Top speed 7% higher, and 11% quicker to gather way.' },
      { name: 'Bronze bottom', price: 12000, text: 'Polished bronze, the slickest there is. Top speed 9% higher, and 14% quicker to gather way.' }] },
  winch:    { name: 'Winches', does: 'Sheets come in faster. Self-tailing winches trim every sail for you while W and S are at rest.',
    levels: [{ name: 'Two-speed winches', price: 500, text: 'Sheets move 50% faster.' }, { name: 'Self-tailing winches', price: 2000, text: 'Sheets move more than twice as fast, and every sail trims itself.' },
      { name: 'Bronze self-tailing winches', price: 6000, text: 'Big bronze drums, and a second pair aft for the halyards. Sheets move three times as fast, and the sails trim themselves twice as quickly.' }] },
  vane:     { name: 'Wind vane steering', does: 'Press V at the helm and she holds her course to the wind. Steer to take over.',
    levels: [{ name: 'Wind vane', price: 1400, text: 'A vane and servo oar on the transom.' },
      { name: 'Vane and course keeper', price: 4200, text: 'A compass in a brass binnacle on the vane tower, with a counterweight. Press V a second time and she holds a compass course instead of an angle to the wind.' }] },
  sonar:    { name: 'Sounder', does: 'Shows the depth and the bottom under the boat. The fish finder also shows fish and how deep they are.',
    levels: [{ name: 'Depth sounder', price: 900, text: 'Depth and bottom profile.' }, { name: 'Fish finder', price: 2600, text: 'Fish under and around the boat.' },
      { name: 'Scanning sonar', price: 7800, text: 'A second screen and a scanning head. Finds fish twice as far out, and reports the nearest wreck or bait ball within 600 metres.' }] },
  rods:     { name: 'Rod holders', does: 'Extra lines troll by themselves while you sail. Fish under 12 kg go straight to the hold; bigger ones break the line.',
    levels: [{ name: 'Two rod holders', price: 450, text: 'Two lines fish behind you while you sail. Leave room in the hold for their catch.' }, { name: 'Four rod holders', price: 1100, text: 'Four lines fish behind you while you sail.' },
      { name: 'Four rods and outriggers', price: 3300, text: 'Bamboo outriggers spread four heavy lines wide of the wake. They land fish up to 20 kg.' }] },
  livewell: { name: 'Livewell', does: 'Small fish in the hold stay alive, up to what the tank holds, and sell for a fifth more.',
    levels: [{ name: 'Livewell', price: 800, text: 'A tank of running sea water on deck. Keeps fish under 3 kg alive.' }, { name: 'Large livewell', price: 2400, text: 'A longer tank with an aerator pipe. Keeps fish under 6 kg alive.' },
      { name: 'Teak livewell', price: 7200, text: 'A teak-clad tank bound in bronze, with a hand pump. Keeps fish under 10 kg alive.' }] },
  icebox:   { name: 'Ice chest', does: 'Fish in the hold lose value more slowly.',
    levels: [{ name: 'Ice chest', price: 700, text: 'A big insulated chest of ice. Fish lose value half as fast.' }, { name: 'Zinc-lined ice chest', price: 2100, text: 'A longer chest with a zinc lining. Fish lose value a third as fast.' },
      { name: 'Cold store', price: 6300, text: 'A teak-clad chest with bronze straps and two lids. Fish lose value a fifth as fast.' }] },
  platform: { name: 'Dive platform', does: 'A platform and ladder at the stern: a swimmer can climb aboard from further away than the 3.5 metres of a bare hull. The Pearl lugger already has platforms that reach 7 metres, so each level adds 1, 1.75 or 2.5 metres to that.',
    levels: [{ name: 'Dive platform', price: 600, text: 'Platform and ladder on the transom. Climb aboard from 5.5 metres.' }, { name: 'Teak dive platform', price: 1800, text: 'A teak grating with a hand rail. Climb aboard from 7 metres.' },
      { name: 'Dive platform with lamp', price: 5400, text: 'A longer ladder and a dive lamp under the boards. Climb aboard from 8.5 metres.' }] },
  crane:    { name: 'Salvage crane', does: 'Lifts heavy wreck cargo aboard when the boat is anchored over it.',
    levels: [{ name: 'Davit and winch', price: 2200, text: 'Lifts 400 kg on the sloop, and more on bigger boats.' }] },
  lights:   { name: 'Deck lanterns', does: 'Lanterns and masthead lights: a wide pool of light around the boat at night.',
    levels: [{ name: 'Lanterns and masthead lights', price: 500, text: 'Lit from dusk to dawn.' }, { name: 'Brass lanterns', price: 1500, text: 'Polished brass lanterns on every mast. The pool of light is a quarter wider.' },
      { name: 'Great bronze lanterns', price: 4500, text: 'Big bronze lanterns with tall glasses. The pool of light is half as wide again, and brighter.' }] },
  bunk:     { name: 'Cabin bunk', does: 'Sleep aboard after dark, at anchor or tied up: go below (E at the hatch) and turn in, or press Z. Sleeping saves the game where you are.',
    levels: [{ name: 'Bunk and stove', price: 1200, text: 'A made-up bunk below. The cutter and the bigger boats also get a cabin stove; the sloop\'s cuddy has no room for one.' }] },
  signal:   { name: 'Signal gun', does: 'Press B to fire a flare. Friends in your game see it from far away.',
    levels: [{ name: 'Brass signal gun', price: 350, text: 'A swivel gun on the port quarter.' }, { name: 'Long signal gun', price: 1000, text: 'A longer brass barrel on a pedestal. The flare climbs a third higher and burns for 13 seconds.' },
      { name: 'Bronze signal cannon', price: 3000, text: 'A heavy bronze gun with reinforcing rings. The flare climbs twice as high and burns for 18 seconds.' }] },
  nest:     { name: 'Crow\'s nest', does: 'A lookout aloft calls out bait balls, big fish and wrecks from far off, with a bearing.',
    levels: [{ name: 'Crow\'s nest', price: 1600, text: 'On the tallest mast.' }, { name: 'Railed crow\'s nest', price: 4800, text: 'A taller tub with a guard rail. The lookout sees half as far again.' },
      { name: 'Great top', price: 12000, text: 'A brass-bound top on braces, with a spyglass on the rail. The lookout sees more than twice as far.' }] },
  ...PARTS2,   // parts2.js: fighting chair, pot hauler, storm sails, chart table, bait tank, water casks (new keys stay at the end)
  ...VOYAGE_PARTS,   // parts2.js (Phase 11): sea anchor, log line, chronometer, long-voyage hold
};
rareLevelsInto(UPGRADES);   // rareparts.js: the found and earned versions get the level numbers after each part's levels (never for sale; read with levelOf)
export const UP_KEYS = Object.keys(UPGRADES);
// Slots. Five kinds; a part fits only a free slot of its kind. SLOTS[tier] lists hull / rig / deck / cabin / work (docs/BOATS.md).
export const SLOT_KINDS = ['hull', 'rig', 'deck', 'cabin', 'work'];
export const SLOT_NAMES = { hull: 'Hull', rig: 'Rig', deck: 'Deck', cabin: 'Cabin', work: 'Work' };
export const SLOTS = [[2, 2, 2, 1, 1], [3, 2, 3, 2, 2], [4, 3, 4, 3, 3], [5, 4, 5, 5, 4], [1, 1, 1, 0, 0], [2, 1, 2, 0, 2], [3, 3, 3, 2, 4], [2, 2, 3, 2, 3], [3, 2, 5, 3, 2]];
SLOTS[tierOf('ketch')] = KETCH.slots;   // the expedition ketch
SLOTS[tierOf('junk')] = JUNK_SLOTS;
SLOTS[tierOf('brig')] = BRIG.slots;   // the brigantine
SLOTS[tierOf('barque')] = BARQUE.slots;   // the four-masted barque
SLOTS[tierOf('yacht')] = [3, 3, 2, 1, 1];   // the racing yacht
SLOTS[tierOf('outrigger')] = OUTRIGGER.slots;   // the reef outrigger
SLOTS[tierOf('fjordboat')] = FJORDBOAT.slots;   // the fjord boat
/** Whether part k is made for boat `tier` at all (a small boat has no place for some: RIG[tier].parts lists what fits). */
export const partFits = (tier, k) => (P2_KIND[k] ? p2Fits(TIERS[tier] && TIERS[tier].id, k) : VP_KIND[k] ? vpFits(TIERS[tier] && TIERS[tier].id, k) : !RIG[tier].parts || RIG[tier].parts.includes(k));   // (parts2.js names the boats each of its parts is fitted to)
export const KIND_OF = { keel: 'hull', rudder: 'hull', copper: 'hull', winch: 'rig', vane: 'rig',
  rods: 'deck', platform: 'deck', crane: 'deck', lights: 'deck', signal: 'deck', nest: 'deck',
  bunk: 'cabin', sonar: 'work', livewell: 'work', icebox: 'work', ...P2_KIND, ...VP_KIND };
export const slotCap = (tier, kind) => SLOTS[tier][SLOT_KINDS.indexOf(kind)];
/** Phase 14 (B2-08): the slots of a kind the yard shows on a boat: her slots, but no more than the parts of that kind made for her (a big
 *  ship has more slots than there are parts yet). Read from the parts list, so a new part shows its slot at once. Fitting still checks
 *  slotCap; with every part that fits her fitted, the two agree. */
export const slotShown = (tier, kind) => Math.min(slotCap(tier, kind), UP_KEYS.filter((k) => KIND_OF[k] === kind && partFits(tier, k)).length);
/** The labour fee for fitting a part on a boat: 25 coins and 4% of the part's price. Taking a part off is free. */
export const partLabour = (k, lv) => 25 + Math.round(levelOf(k, lv).price * 0.04);
/** Called as (tier, parts) after the shipwright repairs a boat: damage.js clears the leak, the bilge water and the frayed sheet. */
export const repairHooks = [];
// Light damage (docs/BOATS.md section 5). Wear is data plus gentle effects through boat.tune: at 100 a worn hull gives 6% less top speed
// and worn sails 10% slower gathering way and 3% less top speed. Nothing ever sinks. Repairs are priced to the boat.
export const WEAR_HULL_SPEED = 0.0006, WEAR_SAIL_ACC = 0.001, WEAR_SAIL_SPEED = 0.0003, KIT_PRICE = 60, KIT_POINTS = 30;
/** Coins per point of wear: the hull costs 0.04% of the boat's price, the sails 0.03% (the sloop counts as 1500). */
export const repairRate = (tier, part) => Math.max(0.4, Math.max(1500, TIERS[tier].price) * (part === 'hull' ? 0.0004 : 0.0003));
export const repairCost = (tier, part, points) => Math.ceil(points * repairRate(tier, part) - 1e-9);
/** What a boat sells for: half her price. Her fitted parts go to storage as well. */
/** Forget a second-hand boat's fault when she is sold, so the next boat of her kind bought new starts clean (usedboats.js keeps it in used.fault by tier). */
export function clearUsedFault(g, tier) { if (g && g.used && g.used.fault && typeof g.used.fault === 'object') delete g.used.fault[tier]; }
export const sellPrice = (tier) => Math.round(TIERS[tier].price / 2);
// What a boat bought before the prices came down cost then: she still sells for half of that (cleanYard keeps it in fleet[t].was).
export const OLD_PRICE = { cutter: 4500, schooner: 15000, classic: 38000, smack: 11000, lugger: 6000, yacht: 12000, junk: 26000, ketch: 32000, brig: 60000, barque: 150000 };
// Each tier's size in metres, for anything she must fit through or under (arches, canals, berths):
//   mastH  top of the pennant staff above the waterline, upright (add about 0.5 m for a swell)
//   beam   widest point of the hull          draught  keel below the waterline
//   bow, stern   how far the hull reaches ahead of and behind boat.position (the helm end stays where the sloop's is)
//   loa    stern to the tip of the bowsprit  mid  the middle of the hull ahead of boat.position (she turns about it)
TIERS.forEach((T, i) => {
  const G = RIG[i];
  T.mastH = [9.7, 12.0, 14.7, 15.2, 4.9, 6.6, 14.9, 10.6, 15.3][i] ?? (G.ketch ? KETCH.mastH : G.yacht ? 17.45 : T.mastH);          // measured on the model (tests/yard/smoke.mjs prints the bounding box)
  T.beam = +(2 * Math.max(...G.deck.W) + 0.12).toFixed(2);
  T.draught = [1.65, 1.65, 1.8, 1.95, 0.8, 0.5, 1.9, 0.9, 0.5][i] ?? (G.ketch ? KETCH.draught : G.yacht ? 2.65 : T.draught);   // with the deep keel fitted (dinghy, skiff: board down; they float in TIERS[i].tune.ground with it up)
  if (G.small) T.beam = T.wide || +(2.4 * G.beamK + 0.06).toFixed(2);   // (wide: her whole width, the outrigger's float and booms)
  T.bow = G.bow; T.stern = 3.3; T.loa = +(G.bow + G.sprit + 3.3).toFixed(2); T.mid = G.cz;
});
// The shipyard panel of the running game, for other places that have a shipwright (a town's harbour):
//   openShipyard({ x, z, r = 60, name = 'the harbour' })   the boat must lie within r metres of (x, z) to be worked on.
//   openShipyard()                                          the home dock.
// Returns true when the panel opened.
let current = null;
// While the panel is open its keys come before every other window-level key handler (the pause menu's Esc, for one):
// module code runs before the game creates those handlers, so this gate is first in line. It does nothing while closed.
let keyGate = null;
if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => { if (keyGate) keyGate(e); }, true);
export function openShipyard(where) { return current ? current.open(where) : false; }
// Phase 12 (2.4): a region's own yard (the far coral chain's canoe shed: openShipyard({ ..., yard: 'coral' })) sells only the tiers
// marked regionYard: '<that region>' (the reef outrigger, task 1.6), and every other yard (home, the towns) only the tiers without
// one. A boat you own is listed everywhere, so you can sail, repair or sell her wherever you are.
export const listedAt = (T, yard = null) => ((T && T.regionYard) || null) === (yard || null);
// Paint and flags. Index 0 is always the boat as built (free). price: coins, paid once per colour.
export const LOOKS = {
  hull:    { name: 'Hull paint', price: 200, opts: [['As built', null], ['Navy', '#2c4a6e'], ['Forest green', '#2f6b52'], ['Black', '#2b2a2e'], ['Sky blue', '#8cc4dd'], ['Barn red', '#a8443a'], ['Sunflower', '#e8c14e']] },
  stripe:  { name: 'Sheer stripe and trim', price: 120, opts: [['Red', null], ['Gold', '#e2b84a'], ['White', '#f6f3ea'], ['Teal', '#2a9d8f'], ['Navy', '#27496b'], ['Black', '#2b2a2e']] },
  bottom:  { name: 'Bottom paint', price: 120, opts: [['Sea blue', null], ['Oxide red', '#9a3d30'], ['Black', '#26282c'], ['Green', '#2f6d4f']] },
  sail:    { name: 'Sail colour', price: 300, opts: [['Natural', null], ['Brick red', '#b5523a'], ['Sky', '#bfe1f2'], ['Saffron', '#f0c75e'], ['Sea green', '#9fd8c0'], ['Charcoal', '#4c4f59'], ['Rose', '#f2b8b0']] },
  pattern: { name: 'Sail pattern', price: 250, opts: [['Two bands', 0], ['Plain', 1], ['Sunburst panels', 2], ['Coloured foot', 3]] },
  figure:  { name: 'Figurehead', price: 600, opts: [['None', 0], ['Dolphin', 1], ['Mermaid', 2], ['Sea horse', 3]] },
  flag:    { name: 'Ensign', price: 100, opts: [['Red', null], ['Blue', '#2f6fb5'], ['Green', '#2e9a5b'], ['Gold', '#f0c040'], ['White', '#f4f1ea'], ['Black', '#26262a'], ['Pink', '#ef7fa6']] },
  // (new keys go at the end: the co-op string lists the looks in this order, and a shorter one from an older build reads as "as built")
  boot:    { name: 'Boot top', price: 120, opts: [['White', null], ['Red', '#c0483a'], ['Black', '#26282c'], ['Gold', '#e2b84a'], ['Navy', '#27496b'], ['Green', '#2f6d4f']] },
  finish:  { name: 'Topsides finish', price: 800, opts: [['Painted', 0, SHIP_C.hull], ['Varnished mahogany', 1, WOODS[1]], ['Varnished teak', 2, WOODS[2]], ['Oiled pine', 3, WOODS[3]]] },
  cloth:   { name: 'Sail cloth', price: 600, opts: [['Canvas', 0, SHIP_C.main], ['Tanbark', 1, CLOTHS[1]], ['Modern white', 2, CLOTHS[2]]] },
  rope:    { name: 'Rope', price: 150, opts: [['Manila', null], ['Tarred hemp', '#4a3a2a'], ['White cotton', '#f1ede2'], ['Navy', '#2f4d78'], ['Red', '#b8463a'], ['Green', '#3d7a58']] },
};
// The Paint tab's order and headings (the co-op string keeps LOOK_KEYS' order).
export const LOOK_GROUPS = [['Hull', ['finish', 'hull', 'stripe', 'boot', 'bottom']], ['Sails and rope', ['cloth', 'sail', 'pattern', 'rope']], ['Flags and carving', ['flag', 'figure']]];
export const LOOK_KEYS = Object.keys(LOOKS);
// More cards for the Paint tab from other modules (boatlooks.js: deck and lights): { render(ctx) -> html, act(a, data, ctx) -> result or null }.
// ctx = { pay(price, what), done(), esc }.
export const lookPanels = [];
// Phase 7 gear: more cards for the Boats or Fitting tab (usedboats.js, rareparts.js): { tab: 'boats' | 'fitting', render(ctx) -> html,
// act(a, data, ctx) -> result or null }. ctx as for lookPanels, plus place() -> { x, z, r, name } where the panel was opened (null: home).
export const yardPanels = [];
// Phase 7 gear: repair hooks. repairK(tier, part) -> price multiplier (rare copper sheathing); wearFloor(tier, part) -> wear points that
// the shipyard's repair and a kit cannot take off (a second-hand boat's fault until it is fixed: usedboats.js). null: none.
export const yardHooks = { repairK: null, wearFloor: null };
const wearFloor = (t, q) => (yardHooks.wearFloor ? clamp(yardHooks.wearFloor(t, q) | 0, 0, 100) : 0);
const fixCost = (t, q, pts) => { const n = Math.max(0, pts - wearFloor(t, q)), k = yardHooks.repairK ? yardHooks.repairK(t, q) : 1; return k === 1 ? repairCost(t, q, n) : Math.ceil(repairCost(t, q, n) * k - 1e-9); };
const CODE = '0123456789abcdefghijklmnopqrstuvwxyz';

// wear: 0 (as new) to 100 (worn out), hull and sails, per boat. hold: the fish aboard while she is NOT the boat being sailed (the sailed
// boat's fish are state.g.hold, so every module that reads the hold keeps working; switching boats swaps them).
const emptyBoat = () => ({ up: {}, look: {}, name: '', wear: { hull: 0, sail: 0 }, hold: [] });
// up / look / name read and write the boat being sailed. They are enumerable, so a saved record also carries the sailed
// boat's set the old way (a build from before the fleet still reads it); the fleet is the truth when it is there.
function withActive(y) {
  for (const f of ['up', 'look', 'name']) {
    Object.defineProperty(y, f, { enumerable: true, configurable: true,
      get() { return (this.fleet[this.tier] || (this.fleet[this.tier] = emptyBoat()))[f]; },
      set(v) { (this.fleet[this.tier] || (this.fleet[this.tier] = emptyBoat()))[f] = v; } });
  }
  return y;
}
// Paint you have paid for belongs to the whole fleet (Y.paid: look key -> colour indexes): a colour bought once can go on any boat.
function mergePaid(into, src) {
  if (src && typeof src === 'object') for (const k of LOOK_KEYS) if (Array.isArray(src[k])) {
    const have = new Set(into[k] || []);
    for (const v of src[k].map((q) => q | 0)) if (v > 0 && v < LOOKS[k].opts.length) have.add(v);
    if (have.size) into[k] = [...have].sort((a, b) => a - b);
  }
}
export function emptyYard() { return withActive({ tier: 0, owned: [0], fleet: { 0: emptyBoat() }, store: [], kits: 0, paid: {}, pv: 2 }); }
function cleanBoat(y) {
  const out = emptyBoat();
  if (!y || typeof y !== 'object') return out;
  for (const k of UP_KEYS) { const r = (y.up && y.up[k]) | 0, v = r > UPGRADES[k].levels.length && r <= maxLv(k) ? r : clamp(r, 0, UPGRADES[k].levels.length); if (v) out.up[k] = v; }   // (a rare part keeps its level: rareparts.js)
  for (const k of LOOK_KEYS) { const v = clamp((y.look && y.look[k]) | 0, 0, LOOKS[k].opts.length - 1); if (v) out.look[k] = v; }
  out.name = typeof y.name === 'string' ? cleanName(y.name) : '';
  if (y.wear && typeof y.wear === 'object') for (const k of ['hull', 'sail']) out.wear[k] = clamp(Math.round(+y.wear[k]) || 0, 0, 100);
  if (Array.isArray(y.hold)) out.hold = y.hold.filter((f) => f && typeof f === 'object' && Number.isFinite(f.weight) && Number.isFinite(f.id)).slice(0, 500);
  return out;
}
/** A saved or received yard record made safe: known keys, levels in range. A record without a fleet (a save from before boats had
 *  their own parts, or a boat spec received in co-op) puts its up / look / name on the boat it sails (paid colours are fleet-wide).
 *  slots = true (loading a save): a boat carrying more parts of a kind than she has slots keeps the first ones and the rest go to
 *  storage. Left off for other boats (a friend's, a preview), which are only drawn. */
export function cleanYard(y, slots = false) {
  if (!y || typeof y !== 'object') y = {};
  const out = withActive({ tier: 0, owned: [0], fleet: {}, store: [], kits: 0, paid: {} });
  out.tier = clamp(y.tier | 0, 0, TIERS.length - 1);
  out.owned = [...new Set([0, ...(Array.isArray(y.owned) ? y.owned.map((v) => v | 0).filter((v) => v > 0 && v < TIERS.length) : []), out.tier])];
  const fl = y.fleet && typeof y.fleet === 'object' ? y.fleet : null;
  for (const t of out.owned) out.fleet[t] = cleanBoat(fl ? fl[t] : t === out.tier ? y : null);
  // colours paid for: the shared set, plus any a save from before the fleet-wide set kept per boat
  mergePaid(out.paid, y.paid); if (fl) for (const t of out.owned) mergePaid(out.paid, fl[t] && fl[t].paid);
  // a record from before the prices came down (no pv): the boats she already has keep their old price for a sale
  out.pv = 2;
  for (const t of out.owned) { const was = y.pv ? fl && fl[t] && +fl[t].was : OLD_PRICE[TIERS[t].id]; if (was > TIERS[t].price && was === OLD_PRICE[TIERS[t].id]) out.fleet[t].was = was; }
  out.fleet[out.tier].hold = [];   // the sailed boat's fish are state.g.hold
  out.kits = clamp(y.kits | 0, 0, 99);
  if (Array.isArray(y.store)) for (const it of y.store.slice(0, 300)) {
    const k = it && it.k, lv = it && it.lv | 0;
    if (UPGRADES[k] && lv >= 1 && lv <= maxLv(k)) out.store.push({ k, lv });
  }
  if (slots) for (const t of out.owned) {
    const b = out.fleet[t], n = {};
    for (const k of UP_KEYS) {
      if (!b.up[k]) continue;
      const kind = KIND_OF[k], fits = partFits(t, k) && rareFits(TIERS[t].id, k, b.up[k]); if (fits) n[kind] = (n[kind] | 0) + 1;
      if (!fits || n[kind] > slotCap(t, kind)) { out.store.push({ k, lv: b.up[k] }); delete b.up[k]; }   // (a part she is too small for: storage too)
    }
  }
  return out;
}
/** Slots of one boat of a record: { hull: { used, cap, free, keys }, ... }. */
export function slotUse(y, tier = y.tier) {
  const b = y.fleet[tier] || emptyBoat(), out = {};
  for (const kind of SLOT_KINDS) {
    const keys = UP_KEYS.filter((k) => KIND_OF[k] === kind && (b.up[k] | 0) > 0), cap = slotCap(tier, kind);
    out[kind] = { used: keys.length, cap, free: Math.max(0, cap - keys.length), keys, shown: Math.max(keys.length, slotShown(tier, kind)) };
  }
  return out;
}
/** Why part k at level lv cannot be fitted to boat `tier` of the record, or '' when it can. A better version of the same part replaces
 *  the one fitted (which goes to storage); otherwise she needs a free slot of its kind. */
export function fitProblem(y, tier, k, lv) {
  const b = y.fleet[tier], kind = KIND_OF[k], cur = b ? b.up[k] | 0 : 0, name = TIERS[tier].name.toLowerCase();
  if (!b) return `You do not own the ${name}.`;
  if (!partFits(tier, k)) return `The ${name} is too small for ${UPGRADES[k].name.toLowerCase()}.`;
  if (!rareFits(TIERS[tier].id, k, lv)) return `The ${levelOf(k, lv).name.toLowerCase()} is not made for the ${name}.`;   // (rareparts.js: a rare part fits fewer boats)
  if (cur === lv || (cur > lv && !altOf(k, cur) && !altOf(k, lv))) return `The ${name} already has ${levelOf(k, cur).name.toLowerCase()}, which is as good or better.`;
  if (!cur && !slotCap(tier, kind)) return `The ${name} has no ${kind} slots.`;
  if (!cur && slotUse(y, tier)[kind].free <= 0) return `The ${name} has no free ${kind} slot: all ${slotCap(tier, kind)} are in use. Take a ${kind} part off first.`;
  return '';
}
export function cleanName(s) { return String(s).replace(/[^\p{L}\p{N} '\-.]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16); }
/** The boat as one short string for co-op: tier, upgrade levels, looks, cloth level, name. */
export function encodeYard(y, cloth = 0) {
  return `1${CODE[y.tier | 0]}${UP_KEYS.map((k) => CODE[y.up[k] | 0]).join('')}.${LOOK_KEYS.map((k) => CODE[y.look[k] | 0]).join('')}.${CODE[cloth | 0]}.${y.name || ''}`;
}
export function decodeYard(s) {
  if (typeof s !== 'string' || s[0] !== '1' || s.length > 64) return null;
  const p = s.split('.'); if (p.length < 4) return null;
  const y = { tier: CODE.indexOf(s[1]), up: {}, look: {}, name: p.slice(3).join('.') };
  UP_KEYS.forEach((k, i) => { y.up[k] = Math.max(0, CODE.indexOf(p[0][2 + i] ?? '0')); });
  LOOK_KEYS.forEach((k, i) => { y.look[k] = Math.max(0, CODE.indexOf(p[1][i] ?? '0')); });
  const c = cleanYard(y); c.cloth = clamp(CODE.indexOf(p[2][0] ?? '0'), 0, 3);
  return c;
}
/** What ship.js needs to build her: { tier, up, look } with colours looked up. cloth: the sail-cloth level (state's 'sails' upgrade). */
export function specOf(y, cloth = 0) {
  const look = {};
  for (const k of LOOK_KEYS) { const o = LOOKS[k].opts[y.look[k] | 0]; if (o && o[1] != null && o[1] !== 0) look[k] = o[1]; }
  if (look.sail || look.cloth) look.band = look.stripe || LIVERY[y.tier]?.band || SHIP_C.stripe;
  if (y.name) look.name = y.name;
  return { tier: y.tier, up: { ...drawUp(y.up), cloth }, look, spin: true };   // (a rare part is drawn as the level its `as` names: rareparts.js)
}

// ───────────────────────────── Handling ─────────────────────────────
const TUNE0 = { hull: 1, acc: 1, turn: 1, turnLag: 1, flow: 2.6, heel: 1, lee: 1, knock: 1, gale: 0, point: 0, sheetRate: 1, sea: 1, ground: 0.8, wakeW: 1, wakeL: 1, anchorK: 1, twin: 0, punch: 1, twinProfile: null, reefArea: null, reefRate: 1,
  cz: 0, b0: 3.0, b1: 2.8, bl: 5.8, bw: 1.0, bwid: 2.0, bow: 3.6, spar: 0 };
const PROBES0 = [3.5, 0, -3.1];
/** Set boat.tune for a tier and its upgrades. The sloop with no upgrades gets exactly ocean.js's own numbers back. */
export function applyTune(boat, tier, up = {}) {
  const T = boat.tune; if (!T) return;
  const G = RIG[tier], D = TIERS[tier].tune;
  Object.assign(T, TUNE0, D, heelTune(TIERS[tier].id)); T.tier = tier;
  T.cz = tier ? G.cz || 0 : 0;   // (ocean.js: she pitches about her middle)
  const raw = up; up = effUp(up);   // rare parts count as a level for sale here, and rareTune adds their own difference at the end   // (rowing.js reads the tier: wear and upgrades scale T.hull, so the hull number alone cannot name her)
  if (G.small) {   // a short hull: her bow wave, and where she touches the bottom, from her own length
    const len = G.bow + 3.3;
    T.b0 = G.bow - 0.3; T.b1 = 2.8; T.bl = T.b0 + T.b1; T.bw = G.beamK; T.bwid = 2 * G.beamK; T.bow = G.bow - 0.1;
    T.wakeW = G.beamK + 0.03; T.wakeL = len / 7;
    T.probes = [G.bow - 0.2, G.bow - len / 2, -3.1];
  } else if (tier) {
    const b0 = G.bow * 0.84, bw = G.beamK;
    T.b0 = b0; T.b1 = 2.8; T.bl = b0 + 2.8; T.bw = bw; T.bwid = 2 * bw; T.bow = G.bow - 0.1;
    // she grounds where her hull does (the bow probe at her forefoot). The smack's bowsprit (spar: a probe 1 m past her stem) stops
    // her only at what stands at the water's edge or above it, such as roots or the root wall across the shut mouth of a canal she
    // cannot enter, so there she stays out in the parent water where she can turn (tests/row/canals-node.mjs, Grandmother spur);
    // over a shoaling bottom it overhangs the water (tests/ship/ground-node.mjs)
    T.probes = [G.bow - 0.2, G.bow * 0.5, 0, -3.1];
    if (G.smack) T.spar = G.bow + 1.0;
    if (!D.wakeL && !T.twin) { T.wakeW = G.beamK + 0.03; T.wakeL = (G.bow + 3.3) / 7; }   // her foam starts at her own stern (look only: on a brig the sloop's wake was narrower than her hull and had faded before it left her)
    if (G.cat) T.twinProfile = G.twinProfile || (G.twinProfile = catProfile(G, HULL_MASK_N));
  } else T.probes = PROBES0;
  const keel = up.keel | 0, rud = up.rudder | 0, winch = up.winch | 0;
  const cu = up.copper | 0;
  if (keel) { T.heel *= [1, 0.88, 0.78, 0.7][keel]; T.lee *= [1, 0.8, 0.62, 0.5][keel]; T.point += [0, 0.04, 0.07, 0.09][keel]; T.knock *= [1, 0.85, 0.7, 0.6][keel]; }
  if (rud) { T.turn *= [1, 1.14, 1.28, 1.4][rud]; T.turnLag *= [1, 1.2, 1.4, 1.6][rud]; T.flow *= [1, 0.85, 0.7, 0.58][rud]; }
  if (cu) { T.hull *= [1, 1.05, 1.07, 1.09][cu]; T.acc *= [1, 1.08, 1.11, 1.14][cu]; }
  if (winch) T.sheetRate *= [1, 1.5, 2.2, 3][winch];
  p2Tune(T, up);   // storm sails (parts2.js)
  rareTune(T, raw);   // rareparts.js
}

// The sail plan of a larger rig: the sheets and reefs of every sail that is not ocean.js's own mainsail, and what they
// add to the force. Sails are grouped the way a crew works them: one group per extra mast, one for the headsails.
//   plan.groups  [{ id, name, off, reef, sheet, ideal, quality, luff }]   off: sheet relative to the main sheet (rad)
//   plan.select  -1 = W/S and R work every sail together (the default), else an index into groups
//   plan.hands   co-op (crew.js): null, or [bool per group] = somebody works that group's sheet (its own trimmer, or the
//                helm through G). Those groups do not self-tail and do not follow the main reef. Solo: always null.
//   plan.trimGroup(i, trim, dt, rate)   W/S on group i (crew.js: a crew station; plan.trim: the helm's G choice)
// Each sail sees the wind a little freer than the mainsail (upwash ahead of the mast), so its best sheet is a little
// further out than the mainsail's: leaving every sheet ganged to the main costs a few percent of drive, trimming each
// group (or self-tailing winches) gets it back.
const SHEET_MIN = 0.13, SHEET_MAX = 1.5, REEF_AREA = [1, 0.8, 0.6, 0.38], HEAD_ROLL = [1, 1, 0.6, 0];
export function createSailPlan(boat, tier) {
  if (!tier) { boat.sailPlan = null; return null; }
  if (RIG[tier].small) { const K = TIERS[tier].K; boat.sailPlan = (F) => { F.drive *= K; F.side *= K; }; return null; }   // one sail, one sheet: only her sail area differs
  const G = RIG[tier], T = TIERS[tier], fo = { drive: 0, side: 0, luff: 0 };
  const sails = [], groups = [];
  const areaOf = (m) => m.area ?? m.s * m.sy, area0 = areaOf(G.masts[0]);   // in units of the sloop's mainsail
  let total = area0;
  for (let i = 1; i < G.masts.length; i++) {
    const m = G.masts[i], g = { id: 'm' + i, name: m.name, off: 0, reef: 0, sheet: 0.5, ideal: 0.5, quality: 1, luff: 0, lift: 0.08 * i, sails: [] };
    if (m.square) {   // a square-rigged mast (the brigantine's fore, the barque's three): one sail per yard, braced round as one (brig.js), each clewed up at its own reef
      g.square = T.square; g.sheet = g.ideal = T.square.min;
      for (const q of squareSails(m)) { const s = { area: q.area / 11.22, g, k: 1, kT: 1, sheet: g.sheet, luff: 0, reef: 0, head: false, reefK: q.reef }; g.sails.push(s); sails.push(s); total += s.area; }
      groups.push(g); continue;
    }
    const s = { area: areaOf(m), g, k: 1, kT: 1, sheet: 0.5, luff: 0, reef: 0, head: false };
    g.sails.push(s); sails.push(s); groups.push(g); total += s.area;
  }
  { const g = { id: 'head', name: G.heads.length > 1 ? 'Headsails' : G.heads[0], off: 0, reef: 0, sheet: 0.5, ideal: 0.5, quality: 1, luff: 0, lift: 0.22, sails: [] };
    const f = G.masts[G.masts.length - 1];
    for (let k = 0; k < G.heads.length; k++) { const s = { area: G.headArea ? G.headArea[k] : (f.area ? 0.5 * f.area : 0.42 * f.s * f.sy) * (1 - 0.12 * k), g, k: 1, kT: 1, sheet: 0.5, luff: 0, reef: 0, head: true, order: k }; g.sails.push(s); sails.push(s); total += s.area; }
    if (G.heads.length) groups.push(g); }   // (the junk sets no headsails)
  const plan = { tier, groups, select: -1, auto: false, autoRate: 0.4, booms: sails.filter((s) => !s.head), heads: sails.filter((s) => s.head), share0: area0 / total,
    names: [G.masts[0].name, ...groups.map((g) => g.name)], quality: 1, dt: 1 / 60,   // dt: the step about to run (the caller sets it)
    /** W/S for the selected group this frame (trim -1..1), before boat.update. */
    trim(trim, dt, rate = 0.7) { plan.trimGroup(plan.select, trim, dt, rate); },
    trimGroup(i, trim, dt, rate = 0.7) { const g = groups[i]; if (g && trim) g.off = clamp(g.off - trim * rate * dt, -0.7, 0.9); },
    hands: null,
    /** R: reef the selected group, or (nothing selected) follow the mainsail's reef. Returns the group's new reef, or -1. */
    cycleReef() { const g = groups[plan.select]; if (!g) return -1; g.reef = (g.reef + 1) % 4; return g.reef; },
    followReef(r) { for (let i = 0; i < groups.length; i++) if (!(plan.hands && plan.hands[i])) groups[i].reef = r; },
  };
  if (G.yacht) plan.spin = makeSpin();   // her spinnaker sets and strikes by itself (spinnaker.js)
  let scanN = 0;
  boat.sailPlan = (F, aws, awa, boomAngle, power, sailForces, st) => {
    const A = Math.abs(awa), main = st.sheet, rA0 = Math.max(0.05, st.reefA), dt = plan.dt;
    let drive = plan.share0 * F.drive * rA0, side = plan.share0 * F.side * rA0, q = plan.share0, qn = plan.share0;
    const scan = (scanN++ & 3) === 0;
    let lead = null, leadB = 0;
    for (let gi = 0; gi < groups.length; gi++) {
      const g = groups[gi], Q = g.square, Ag = Math.min(Math.PI, A + g.lift), lo = Q ? Q.min : SHEET_MIN, hi = Q ? Q.max : SHEET_MAX, reach = Math.min(hi, Ag);   // (Q: square sails brace only so far round)
      if (scan) {   // the best sheet for this group, every fourth step
        let best = -1e9, ideal = g.sheet;
        for (let k = 0; k <= 12; k++) { const b = lerp(lo, Math.max(lo, reach), k / 12); if (sailForces(aws, Ag, b, power, fo).drive > best + 1e-5) { best = fo.drive; ideal = b; } }
        // Before the wind two very different braces pull almost alike, and one mast's yards would swing to the other while the rest stay: the
        // watch braces all her masts as the first of them, each a little freer as its wind is.
        if (Q && A > 1.75) { if (!lead) { lead = g; leadB = ideal; } else ideal = clamp(leadB + g.lift - lead.lift, lo, Math.max(lo, reach)); }
        g.ideal += (ideal - g.ideal) * 0.3; g.best = best;
      }
      if ((plan.auto || Q) && plan.select !== gi && !boat.puppet && !(plan.hands && plan.hands[gi])) g.off +=   // (Q: the watch braces the yards to the wind unless the player has them)
        clamp(g.ideal - main - g.off, -plan.autoRate * dt, plan.autoRate * dt);   // (a co-op guest's sheets are the host's)
      g.sheet = clamp(main + g.off, lo, hi);
      sailForces(aws, Ag, Math.min(g.sheet, Ag), power, fo);
      g.luff = fo.luff; g.quality = g.best > 0.02 ? clamp(fo.drive / g.best, 0, 1) : 1;
      for (let i = 0; i < g.sails.length; i++) {
        const s = g.sails[i]; s.sheet = g.sheet; s.luff = g.luff; s.reef = g.reef;
        s.kT = s.head ? HEAD_ROLL[Math.min(3, g.reef + (s.order > 0 ? 1 : 0))] : s.reefK ? s.reefK[g.reef] : (T.tune.reefArea || REEF_AREA)[g.reef];   // (reefK: a square sail clewed up)   // (reefArea, reefRate: the junk's battened sails, junk.js)
        s.k += clamp(s.kT - s.k, -0.22 * dt * (T.tune.reefRate || 1), 0.22 * dt * (T.tune.reefRate || 1));
        const a = s.area / total * s.k;
        if (Q) { const f = squareDrive(A, Q); drive += a * fo.drive * f; side += a * fo.side * Math.min(1, f); }   // a square sail drives by its own curve (brig.js)
        else { drive += a * fo.drive; side += a * fo.side; } q += s.area / total * g.quality; qn += s.area / total;
      }
    }
    plan.quality = q / qn;
    const pk = T.polar ? lerp(T.polar.close, T.polar.free, sstep(0.45, 1.0, A)) + T.polar.run * sstep(1.5, 2.8, A) : 1;   // a rig with its own polar (the gaff rig: free wind)
    const sp = plan.spin ? stepSpin(plan.spin, dt, aws, awa, boat.speed, !st.reef && groups.every((g) => !g.reef), st) : 1;
    F.drive = drive / rA0 * T.K * pk * sp; F.side = side / rA0 * T.K;
  };
  return plan;
}

// ───────────────────────────── The shipyard at sea and ashore ─────────────────────────────
const CRANE_KG = 400;
/** How far off a swimmer climbs aboard: the platform's reach on a boat with none of her own; on one with her own platforms (the Pearl lugger, 7 m) each level adds half of what it adds on a bare hull (B08: levels 1 and 2 used to do nothing there). undefined: the default 3.5 m. */
export const boardReachFor = (tier, lv = 0) => { const own = TIERS[tier].boardReach || 0, p = BOARD_REACH[lv] || 0; return !lv ? TIERS[tier].boardReach : own ? own + (p - BOARD_REACH[0]) / 2 : Math.max(p, own); };
/** What a salvage crane lifts on boat tier t: 400 kg on the 7 m sloop, 100 kg more for each metre of her length, up to a 24 m hull (B09: it used to follow the tier number, the order the boats were added). */
export const craneKgFor = (tier) => Math.max(CRANE_KG * (1 + 0.5 * tier), Math.round(CRANE_KG * (1 + 0.25 * (Math.min(24, TIERS[tier].lengthM) - 7)) / 10) * 10);   // never less than the old rule gave, so no boat a player owns loses lift
/** How far the lookout sees (m): 300 m from the 7 m sloop, 24 m more for each metre of hull up to 30 m; the crow's nest adds 120 m before its multiplier (B09: it used to follow the tier number). nest: the part's level, 0 for none. */
export const lookoutRange = (tier, nest = 0) => { const base = Math.max(240, 300 + 24 * (Math.min(30, TIERS[tier].lengthM) - 7)); return nest ? (base + 120) * NEST_RANGE[nest] : base; };
// What each tier of a part does (index = level).
export const BIG_KG = [12, 12, 12, 20], LIVE_KG = [0, 3, 6, 10], ICE_LOSS = [1, 0.5, 1 / 3, 0.2], BOARD_REACH = [3.5, 5.5, 7, 8.5];
// LAMP_POOL: the deck lanterns' pool of light at the boat (times LAMP_GLOW): at the best lanterns as bright as the deck lamps
// at their brightest (boatlooks.js), so pale decks and topsides take a warm light, not a flood of orange.
export const LAMP_POOL = 0.85, LAMP_REACH = [0, 1, 1.25, 1.5], LAMP_GLOW = [0, 1, 1.15, 1.35], FLARE_UP = [0, 34, 40, 50], FLARE_SEC = [0, 9, 13, 18], NEST_RANGE = [0, 1, 1.5, 2.2];
// The flats skiff: over water shallower than SKIFF_SHALLOW metres the wait for a bite is this much shorter from her quiet hull,
// and shorter still when the cast is made standing on her poling platform (you see the fish before they see you).
export const SKIFF_SHALLOW = 3.5, SKIFF_QUIET = 0.8, SKIFF_SIGHT = 0.62;
const GLASS_OFF_R = 0x5a / 255, GLASS_ON_R = 1;
export function createShipyard({ scene, world, state, boat, player, ocean, camera = null, life = null, log = null, net = null, w = null,
  market = null, getFishing = () => null, uiOpen = () => false, blind = () => false } = {}) {
  const model = boat.debug.model, st = boat.debug.st, LOOKU = ocean.look;
  const say = (text) => { if (player.say) player.say(text); else state.emit('message', text); };
  const mode = () => (net && (net.mode === 'host' || net.mode === 'guest') ? net.mode : 'solo');
  const aboard = () => player.mode === 'helm' || player.mode === 'crew';

  // ───────── the record: mine (saved), and the one that is drawn (the host's while I am a guest) ─────────
  let Y = cleanYard(state.g.yard, true); state.g.yard = Y;
  let forced = null;
  let tender = null;   // shipsboat.js: the ship's boat this player is in, drawn and sailed instead of the ship (useTender)
  let setDeck = null, sloopDeck = null;   // crew.js: the walkable deck of the hull that is drawn; the sloop's own
  let S = Y, shownKey = '', plan = null, refitted = false, hostStr = null, hostRec = null, wireStr = '';
  state.on('load', () => { strike.drop(); const was = Y; Y = cleanYard(state.g.yard, true); state.g.yard = Y; if (S === was) S = Y; pilot.on = false; if (isOpen) render(); });   // (the drawn boat is the loaded record from now: voyage.js resume() and the vane read S before the next update)
  const cloth = () => state.upgradeLevel('sails');
  const up = (k) => effLv(k, S.up[k] | 0);               // level of an upgrade on the boat that is drawn (a rare part counts as the level it acts as)

  // The hold grows with the hull (my own boat's, also while crewing a friend's); fish keep better with ice and a livewell.
  const baseStat = state.stat;
  state.stat = (name) => { const v = baseStat(name); return name === 'holdKg' ? Math.round(v * TIERS[Y.tier].holdK) : v; };
  const baseFresh = state.freshness;
  state.freshness = (item) => {
    const f = baseFresh(item);
    if (f >= 1 || item.loot || (!Y.up.icebox && !Y.up.livewell) || !state.g.hold.includes(item)) return f;
    if (state.isLive(item)) return 1;
    return Y.up.icebox ? 1 - (1 - f) * ICE_LOSS[Y.up.icebox] : f;
  };
  // A live fish: in the hold of a boat with a livewell, under LIVE_KG[level] (3, 6 or 10 kg), and the tank has a place for it (galley.js). It does not
  // spoil and the market pays a fifth more for it (market.js).
  state.isLive = (item) => !!Y.up.livewell && isLiveItem(state.g.hold, item, Y.tier, LIVE_KG[Y.up.livewell]);
  // A small fish landed at the boat goes into the livewell (the hold) while the tank has room, not into the bag.
  const baseAdd = state.addCatch;
  state.addCatch = (entry, opts = {}) => {
    if (opts && opts.nearBoat && Y.up.livewell && !entry.prefer && tankHasRoom(state.g.hold, Y.tier, entry, LIVE_KG[Y.up.livewell]) && state.holdKgUsed() + entry.weight <= state.stat('holdKg')) entry = { ...entry, prefer: 'hold' };
    return baseAdd(entry, opts);
  };

  /** On the flats skiff's poling platform (standing, aft of the helm, well above the deck). */
  const onPlatform = () => RIG[S.tier].small === 'skiff' && player.mode === 'crew' && player.position.y - boat.position.y > 1.0;
  // The expedition ketch's lab (ketch.js labNow): the boat that is drawn is the ketch, and you are aboard or within m metres of her;
  // or you are out in her tender (shipsboat.js: state.g.shipsBoat holds where she lies at anchor) within m metres of her.
  KETCH_NOW.near = (m) => {
    if (TIERS[S.tier].id === KETCH.id) return aboard() || Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z) < m;
    if (mode() !== 'solo') return false;   // the ship's boat is for solo games (shipsboat.js): no saved tender counts in co-op
    const sb = state.g && state.g.shipsBoat, t = sb && TIERS[sb.tier | 0];
    return tenderNear(sb, t && t.id, player.position.x, player.position.z, m);
  };
  boat.biteQuiet = (x, z) => {   // fishing.js multiplies the mean wait for a bite by this
    if (S !== Y || RIG[S.tier].small !== 'skiff' || !aboard()) return 1;
    const depth = world && world.groundAt ? -world.groundAt(x, z) : 99;
    return depth < SKIFF_SHALLOW ? (onPlatform() ? SKIFF_SIGHT : SKIFF_QUIET) : 1;
  };
  // Her next parts are built beside the boat over several frames (ship.js refitBoatModelSteps, hold) and put on her in one: the boat a
  // button under the pointer would give, the one a press has just asked for (act: the purchase itself waits for her), a paint, or a host's
  // boat. Until then she is whole, as she was, and so is every record.
  let ahead = null, tried = null;   // ahead: { key, job }, one at a time; tried: the record of a paint shown before it is bought
  function build(rec, cl, key) {
    if (ahead && ahead.key === key) return;
    const A = ahead = { key, job: null, deck: null, sloop: undefined, board: null }, G = RIG[rec.tier];
    A.job = refitBoatModelSteps(model, LOOKU, specOf(rec, cl), { hold: function* (view, due) {   // and what is measured on her once she is whole (apply): her walked deck, the climbs aboard
      A.deck = (yield* fitDeckSteps(G.deck, view.root, undefined, due)).deck;
      if (!rec.tier && sloopDeck) A.sloop = (yield* fitDeckSteps(sloopDeck, view.root, undefined, due)).deck;
      A.board = yield* boardingSteps(view, boardSpec(rec, rec.tier ? A.deck : null, G.small || G.lift ? view.capY + 0.02 : undefined), due);
    } });
  }
  const boardSpec = (rec, deck, helmY) => ({ G: RIG[rec.tier], tierId: TIERS[rec.tier].id, deck, up: rec.up, helmY: helmY ?? 0.8 });
  const stepAhead = () => { if (ahead && !ahead.job.ready) frameBudget.run('refit', held ? 4 : 3, (ms) => ahead.job.step(ms), { free: !!held }); };   // (free: somebody is waiting for her)
  /** Another boat to draw: may she wait for her parts? Only where nothing but her looks changes (the record is followed at once), or on a friend's boat. */
  const mayWait = (rec, cl, m) => shownKey !== null && !forced && !tender && (m === 'guest' ? hostRec === rec && S !== Y
    : (S === Y || S === tried) && shownKey.split('.')[0] === encodeYard(rec, cl).split('.')[0]);
  function apply(rec, cl, key) {
    const made = ahead && ahead.key === key ? ahead : null;   // (built ahead: only to be put on her)
    shownKey = key; S = rec;
    {   // (a new game's bare sloop too: her compass and her halyards' falls are the refit's, and her two sails one draw call)
      if (made) made.job.fit(); else refitBoatModel(model, LOOKU, specOf(rec, cl)); refitted = true;
      ahead = null;
      boat.triangles.far = model.triangles.far + boat.debug.gear.triangles; boat.triangles.near = model.triangles.near + boat.debug.gear.triangles;
    }
    applyTune(boat, rec.tier, rec.up); applyWear();
    const lad = boat.group.getObjectByName('tw-ladder');   // player.js's boarding ladder: aft of the name plate, whose length grows with the boat (it hid the first letters of the bigger boats' names)
    if (lad) lad.position.x = 0.5;   // (the sloop's alone now: ladders.js hangs every other boat's own)
    plan = createSailPlan(boat, rec.tier);
    boat.plan = plan;                                                        // crew.js: the sail groups are crew stations
    if (plan) { const wl = effLv('winch', rec.up.winch | 0); plan.auto = wl >= 2; plan.autoRate = wl >= 3 ? 0.8 : 0.4; plan.followReef(boat.reef); }
    boat.hullBow = rec.tier ? RIG[rec.tier].bow - 0.2 : undefined;          // player.js: how far forward the hull reaches
    boat.hullShape = rec.tier ? { c: (RIG[rec.tier].bow - 3.3) / 2, a: (RIG[rec.tier].bow + 3.3) / 2 + 0.25, b: RIG[rec.tier].small ? 0.27 + 1.0 * RIG[rec.tier].beamK : 1.45 * RIG[rec.tier].beamK } : undefined;   // player.js, camera.js: keep swimmers and the camera out of the hull
    { // What the sloop's code assumes about the rig and the stern, put right for a small open boat (and back again).
      const G = RIG[rec.tier], small = !!G.small, mc = boat.debug.mainClear, gear = boat.debug.gear;
      if (mc) { if (!mc.base) mc.base = { boom: mc.boom, fit: mc.fit };
        mc.boom = G.clear === 'free' ? (a) => a : mc.base.boom; mc.fit = G.clear === 'free' ? (mesh) => sailNormals(mesh) : mc.base.fit; }   // an unstayed mast: nothing for the boom or the cloth to lie against
      boat.group.traverse((o) => { if (o.name === 'tw-ladder') { o.visible = rec.tier === 0; o.position.y = 0.78; } });   // the sloop's own swim ladder; the other boats' are ladders.js's
      if (gear && gear.anchor) gear.anchor.scale.setScalar(G.small === 'dinghy' ? 0.55 : small ? 0.75 : 1);
      boat.rowGeom = small ? RIG[rec.tier].locks : undefined;                // rowing.js: where her rowlocks are, how long her oars
      boat.helmY = small || G.lift ? model.captain.position.y + 0.02 : undefined;   // (G.lift: the brigantine's helm stands higher with her deck)      // player.js: how high the helm sits above boat.position (0.8 on a decked boat)
    }
    boat.boardReach = boardReachFor(rec.tier, rec.up.platform | 0);             // player.js: how close a swimmer must be to climb aboard
    // The deck to walk: her own record with a box for each part fitted on it (partboxes.js, measured from the model just built),
    // so the crew walk round the livewell, the casks and the chair instead of through them. The same record when nothing is fitted.
    const walkDeck = (D) => fitDeck(D, model.root).deck;
    const deck0 = made ? made.deck : walkDeck(RIG[rec.tier].deck);
    boat.deck = rec.tier ? deck0 : null;              // crew.js: the deck to walk on
    boat.deckSolid = deck0;           // camera.js: her deck boxes and rails (the sloop's too), kept out of the on-deck view
    boat.carries = TIERS[rec.tier].carries ? { n: TIERS[rec.tier].carries, name: TIERS[rec.tier].name } : null;   // crew.js: how many people she takes (Phase 12 task 3.3; null: as before)
    const handDeck = (m) => { setDeck = m.setDeck || (() => {}); sloopDeck = m.SLOOP_DECK || null; const sd = !boat.deck && sloopDeck ? (made && made.sloop) || walkDeck(sloopDeck) : null; setDeck(boat.deck || (sd !== sloopDeck ? sd : null)); };   // (the sloop: crew.js's own deck, null unless a part is on it)
    if (setDeck) handDeck({ setDeck, SLOOP_DECK: sloopDeck }); else import('./crew.js').then(handDeck).catch(() => {});
    fitBoarding(boat, model, boardSpec(rec, boat.deck, boat.helmY), made && made.board);   // her boarding ladders and the climbs over them (player.js); the sloop's waits for crew.js's deck (ensureBoarding)
    pilot.on = false;
    hud.dirty = true;
  }

  // Wear changes handling a little, through boat.tune (ocean.js reads it every step): applyTune's numbers scaled by the sailed boat's wear in
  // steps of 5 points. With no wear nothing is touched, so a fresh save sails bit for bit as before. Only my own boat wears, never a friend's.
  let wearApplied = '0,0';
  const wearNow = () => { if (S !== Y || forced || !Y.fleet[Y.tier]) return '0,0'; const w = Y.fleet[Y.tier].wear; return `${Math.round(w.hull / 5) * 5},${Math.round(w.sail / 5) * 5}`; };
  function applyWear() {
    wearApplied = wearNow(); if (wearApplied === '0,0') return;
    const [h, sl] = wearApplied.split(',').map(Number), T = boat.tune; if (!T) return;
    T.hull *= 1 - WEAR_HULL_SPEED * h - WEAR_SAIL_SPEED * sl; T.acc *= 1 - WEAR_SAIL_ACC * sl;
  }
  // ───────── boat.update: the helm's extra hands, then the rest of the rig ─────────
  const pilot = { on: false, twa: 0, compass: false, hdg: 0 };   // compass: hold the heading hdg (the course keeper), else the wind angle twa
  const baseUpdate = boat.update, baseReef = boat.cycleReef;
  boat.update = (dt, t, input) => {
    let trim0 = null, rud0 = null;
    if (plan) plan.dt = clamp(dt || 0, 0, 0.05);
    // (oars out: W and S row, rowing.js)
    // (input.mainOnly: crew.js in co-op has trimmed the groups itself, input.trim is the main sheet's alone)
    if (input && plan && plan.select >= 0 && input.trim && !input.mainOnly && !(boat.oars && boat.oars.out)) { plan.trim(input.trim, dt, 0.7 * boat.tune.sheetRate); trim0 = input.trim; input.trim = 0; }
    // a co-op guest: every sail group's sheet and reef as the host has them (crew.js puts them in the puppet), before she is drawn
    const pup = boat.puppet, synced = !!(pup && plan && pup.gn === plan.groups.length);
    if (synced) for (let i = 0; i < plan.groups.length; i++) { plan.groups[i].off = pup.go[i]; plan.groups[i].reef = pup.gr[i]; }
    if (pilot.on) {
      if (!input || !boat.crewed || boat.anchored || !up('vane')) pilot.on = false;
      else if (input.rudder) { pilot.on = false; say('You have the helm.'); }
      else { rud0 = input.rudder; input.rudder = pilot.steer ? pilot.steer(boat, pilot) : clamp(2.6 * (pilot.compass ? wrapPi(pilot.hdg - boat.heading) : wrapPi(boat.twa - pilot.twa)) - 1.4 * boat.yawRate, -1, 1); }   // pilot.steer: travel.js (the same rule, and the vane hangs slack in no wind)
    }
    const h0 = boat.heading, cz = S.tier ? RIG[S.tier].cz : 0;
    baseUpdate(dt, t, input);
    if (trim0 !== null) input.trim = trim0;
    if (rud0 !== null) input.rudder = rud0;
    if (cz) {   // and turns about it
      const p = boat.position, h1 = boat.heading;
      if (!boat.puppet && h1 !== h0 && !(boat.moor && boat.moor.on)) { p.x -= cz * (Math.sin(h1) - Math.sin(h0)); p.z -= cz * (Math.cos(h1) - Math.cos(h0)); }   // (made fast: docking.js already turns her about her middle and places her itself)
      if (boat.syncHull) boat.syncHull();   // the hole in the sea goes with her
    }
    if (boat.puppet && plan && !synced) plan.followReef(boat.reef);   // a host that does not send its groups: follow the main reef
    if (refitted) drawExtraRig(model, st, boat.debug.mainClear || null, plan, clamp(dt || 0, 0, 0.05), t, LOOKU.sailGlow.value, createMainClearance);
    // the pearl lugger's dive platforms: down to the water while she lies stopped with her sails down, up under way and at a berth
    if (refitted && model.extra && model.extra.flaps) stepFlaps(model.extra.flaps, clamp(dt || 0, 0, 0.05), st.hoist < 0.05 && Math.abs(boat.speed) < FLEET.flap.downSpeed && !(boat.moor && boat.moor.on) && !(boat.oars && boat.oars.out));
    if (refitted && (boat.ladderRig || model.extra && model.extra.stow)) {   // fenders, ladders, boarding platform: in under way, out when she lies still
      const sig = stowSignals(boat.speed, st.hoist, !!(boat.moor && boat.moor.on), !!(boat.oars && boat.oars.out), world && world.groundAt ? -world.groundAt(boat.position.x, boat.position.z) : 99), h = clamp(dt || 0, 0, 0.05);
      if (atLadder(player)) sig[0] = true;   // (never taken in under a swimmer's hands)
      stepStow(model.extra && model.extra.stow, h, sig[0], sig[1]); stepLadders(boat.ladderRig, h, sig[0]);
    }
  };
  boat.cycleReef = () => {
    if (plan && plan.select >= 0) { const r = plan.cycleReef(), g = plan.groups[plan.select]; return { ok: true, text: r ? `${g.name}: reef ${r} of 3.` : `${g.name}: full sail.` }; }
    const res = baseReef(); if (plan) plan.followReef(boat.reef); return res;
  };

  // ───────── keys: G choose a sail, V wind vane, B signal gun, Z sleep aboard ─────────
  function selectSail() {
    if (!plan) { say('This boat has one sheet. A bigger boat has more to trim.'); return; }
    plan.select = plan.select + 1 >= plan.groups.length ? -1 : plan.select + 1;
    hud.dirty = true;
  }
  function toggleVane() {
    if (!up('vane')) { say('No wind vane fitted. The shipyard sells one.'); return; }
    if (mode() === 'guest') { say('Only the host\'s helm can set the wind vane.'); return; }
    if (player.mode !== 'helm' || boat.anchored) return;
    // V: wind angle, then (with the course keeper) compass course, then off
    if (!pilot.on) { pilot.on = true; pilot.compass = false; pilot.twa = boat.twa; }
    else if (!pilot.compass && up('vane') >= 2 && !blind()) { pilot.compass = true; pilot.hdg = boat.heading; }   // (no compass course with the compass hidden: Wayfinder, a night voyage)
    else pilot.on = false;
    say(!pilot.on ? 'Wind vane off. You have the helm.' : pilot.compass ? `Course keeper set: holding ${compassDeg(pilot.hdg)} degrees by the compass. Steer to take over.`
      : `Wind vane set: holding ${Math.round(Math.abs(boat.twa) * 180 / Math.PI)} degrees off the wind. Steer to take over.`);
    hud.dirty = true;
  }
  function sleepAboard({ rest = false } = {}) {   // rest: lying on the bunk (cabins.js), so by day too: until the evening
    const gst = mode() === 'guest';   // a guest sleeps in the bunk of the boat they crew (the host's), and joins the sleep vote
    if (!S.up.bunk || (S !== Y && !gst)) { if (!S.up.bunk) say('No bunk aboard. The shipyard fits one.'); else say('This is not your boat. Sleep on your own.'); return; }
    const h = state.hour();
    if (!(h >= 18 || h < 5) && !(rest && api.sleepHook)) { say('Too early to sleep. The bunk is for after dark (from 18:00).'); return; }
    if (Math.abs(boat.speed) > 0.6 && boat.anchorState !== 'set' && !(S.up.seaanchor | 0)) { say('Stop the boat or drop the anchor (X) before you turn in.'); return; }   // (a sea anchor: travel.js decides, at sea only)
    if (api.sleepHook) { api.sleepHook({ rest }); return; }   // travel.js: anchored or tied up only, the weather and tide move on through the night; a guest too (coophome.js holds the night until everyone has turned in)
    if (gst) { say('Sleeping aboard is not available here.'); return; }
    if (market && market.sleep) market.sleep(); else { state.sleep(); say('You slept aboard until morning. Game saved.'); }
  }
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isOpen || state.paused || uiOpen()) return;
    const tag = e.target && e.target.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (!aboard()) return;
    if (isAction(e, 'sailGroup') && player.mode === 'helm' && (!boat.crewStation || boat.crewStation === 'helm')) selectSail();   // (at a sheet station, W and S are that sheet's)
    else if (isAction(e, 'vane')) toggleVane();
    else if (isAction(e, 'flare')) fireSignal();
    else if (isAction(e, 'sleep')) sleepAboard();
  });

  // ───────── signal flares (B): mine, and those of friends ─────────
  const flares = [], flareTex = makeGlowTexture();
  function flareAt(x, y, z, lv = 1) {
    lv = clamp(lv | 0, 1, 3);
    let f = flares.find((q) => q.t <= 0);
    if (!f) { if (flares.length >= 4 || !flareTex) return; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex, color: '#ff5a3c', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); sp.visible = false; sp.renderOrder = 5; scene.add(sp); f = { sp, t: 0, vy: 0 }; flares.push(f); }
    f.sp.position.set(x, y, z); f.t = FLARE_SEC[lv]; f.vy = FLARE_UP[lv]; f.sp.visible = true;
  }
  let flareId = 0, flareAtT = -99;
  const seenFlare = new Map();
  function fireSignal() {
    if (!up('signal')) { say('No signal gun aboard. The shipyard sells one.'); return; }
    if (clockT - flareAtT < 3) return;
    flareAtT = clockT;
    const p = boat.position, lv = up('signal'); flareAt(p.x, p.y + 2, p.z, lv);
    try { boat.debug.sound.clunk(0.9); } catch (e) { /* no sound */ }
    say('Signal flare away.');
    if (net && mode() !== 'solo') net.setPresence({ fl: { id: ++flareId, x: Math.round(p.x), z: Math.round(p.z), lv } });
  }

  // ───────── rod holders: lines that fish by themselves while she sails ─────────
  let FM = null, SL = null, asked = false;   // fishing.js and sealife.js, loaded when first needed (both are optional here)
  function needFish() {
    if (asked) return; asked = true;
    import('./fishing.js').then((m) => { FM = m; }).catch((e) => { console.warn('shipyard: no fishing.js, rod holders are idle', e); });
    import('./sealife.js').then((m) => { SL = m; }).catch((e) => { console.warn('shipyard: no sealife.js, rod holders are idle', e); });
  }
  const lines = [], table = { ids: [], w: [], W: 0, mean: Infinity };
  let bigToldT = -999;
  const strike = createTrollStrike({ boat, ocean, wet: (x, y, z, k) => { const f = player && player.fishing; if (f && f.wet) f.wet(x, y, z, k); } }), keep = log ? createTrollKeep({ state, log, strike }) : null;
  let linesOut = false, wasTier = -1;   // the lines from the holders are seen astern while they fish (trollstrike.js)
  function idleLines(dt) {
    const n = Math.min(2, S.up.rods | 0) * 2, sp = Math.abs(boat.speed); if (!n || S !== Y || !FM) { if (linesOut) { linesOut = false; strike.idle(9, clockT, 4, wasTier, false, false); } return; }
    const fish = FM.trollSpeedK(sp) > 0 && !boat.anchored && aboard(); if (!fish && !linesOut) return;
    linesOut = fish || strike.linesOut; wasTier = Y.tier; strike.idle(dt, clockT, n, Y.tier, fish, (Y.up.rods | 0) > 2);
  }
  function stepLines(dt) {
    const n = Math.min(2, Y.up.rods | 0) * 2, bigKg = BIG_KG[Y.up.rods | 0];
    if (!n || S !== Y || !aboard() || !log) return;
    if (!FM || !SL) { needFish(); return; }
    while (lines.length < n) lines.push({ t: 0, sec: 90 + Math.random() * 240 });
    const sp = Math.abs(boat.speed), k = FM.trollSpeedK(sp);
    if (k <= 0 || boat.anchored) return;
    const p = boat.position, water = -world.groundAt(p.x, p.z);
    if (water < 3) return;
    for (let i = 0; i < n; i++) {
      const L = lines[i]; L.t += dt * k;
      if (L.t < L.sec) continue;
      L.t = 0;
      FM.biteTable(SL.zoneKindAt(p.x, p.z), 'plug', water, { trolling: true, speed: sp, x: p.x, z: p.z, hour: state.hour() }, table);
      // An unwatched line fishes far slower than the rod in your hands: a bite every four to ten minutes on each line.
      L.sec = clamp((Number.isFinite(table.mean) ? table.mean : 45) * 24, 600, 900) * (0.75 + 0.5 * Math.random()) * (TIERS[Y.tier].lineK || 1);
      if (!(table.W > 0)) continue;
      let got = null, big = null;
      for (let tries = 0; tries < 3 && !got; tries++) {   // the big ones break a line nobody is holding
        const id = FM.pickFrom(table), fsp = SL.speciesById(id) || FM.rodSpecies().find((q) => q.id === id); if (!fsp) continue;
        const len = fsp.length * lerp(0.7, 1.05, (Math.random() + Math.random()) / 2), wt = SL.weightOf(fsp, len);
        if (wt >= bigKg) big = fsp; else got = { speciesId: fsp.id, name: fsp.name, length: len, weight: wt, method: 'rod', prefer: 'hold' };
      }
      if (got) { keep.catchOne(got, SL.speciesById(got.speciesId), i, Y.tier); }   // seen coming in over the stern, then counted (trollstrike.js)
      else if (big && !strike.busy) strike.part(i, Y.tier);
      if (!got && big && clockT - bigToldT > 240) { bigToldT = clockT; say(`A big ${String(big.name).toLowerCase()} broke a trolling line. Fight the big ones with the rod in your hands.`); }
    }
  }

  // ───────── HUD: the sail chip, the sounder, the lookout ─────────
  injectCss();
  const hud = { dirty: true, t: 0, root: el('div', 'twy-hud'), sails: el('div', 'twy-chip'), look: el('div', 'twy-chip twy-look'), sonar: el('div', 'twy-sonar'), shown: false };
  hud.sonar.innerHTML = '<canvas></canvas><div class="twy-depth"><b>0</b><span>m under the boat</span></div><div class="twy-fish"></div>';
  hud.root.append(hud.sonar, hud.sails, hud.look); document.body.appendChild(hud.root);
  const sonarCv = hud.sonar.querySelector('canvas'), sonarB = hud.sonar.querySelector('b'), sonarF = hud.sonar.querySelector('.twy-fish');
  const sonarHist = new Float32Array(60).fill(-1), blips = [];
  let sonarT = 0, lookT = 0, lookText = '', sailsText = '', clockT = 0;
  const CARD = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  const compassDeg = (h) => Math.round((Math.atan2(Math.sin(h), -Math.cos(h)) * 180 / Math.PI + 360) % 360) % 360;   // 0 north (-z), 90 east
  const bearingText = (dx, dz) => {
    const rel = wrapPi(Math.atan2(dx, dz) - boat.heading), a = Math.abs(rel) * 180 / Math.PI;   // + = to port
    const side = rel > 0 ? 'port' : 'starboard';
    const where = a < 12 ? 'dead ahead' : a < 60 ? `off the ${side} bow` : a < 120 ? `on the ${side} beam` : a < 168 ? `on the ${side} quarter` : 'astern';
    if (blind()) return where;   // a night voyage by the stars (starvoyage.js): no compass point, only where it lies from the bow
    return `${where}, to the ${CARD[Math.round(((Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360) / 45) % 8]}`;
  };
  const fmtM = (d) => (d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 10) * 10} m`);
  // The nearest thing worth steering for: the crow's nest's report, and a crew lookout's at the bow (crew.js, the 'look'
  // station: a shorter view without the nest, a longer one with it). Returns { x, z, what, d } or null.
  function sight(station = false) {
    const p = boat.position, range = lookoutRange(S.tier, up('nest')) + (station ? 120 : 0);   // (no nest: the lookout at the bow sees 300 m)
    let best = null, bd = range;
    const consider = (x, z, what) => { const d = Math.hypot(x - p.x, z - p.z); if (d < bd && d > 25) { bd = d; best = { x, z, what }; } };
    if (!SL) needFish();
    if (SL && SL.SITES) {
      for (const b of SL.SITES.baitball) consider(b.x, b.z, 'Bait ball');
      for (const b of SL.SITES.wreck) consider(b.x, b.z, 'Wreck');
    }
    if (life && life.fishNear) {
      const hits = life.fishNear(p.x, -3, p.z, Math.min(range, 160));
      for (let i = 0; i < hits.length; i++) if (hits[i].weight >= 25 && hits[i].y > -14) { consider(hits[i].x, hits[i].z, String(hits[i].species.name)); break; }
    }
    if (best) best.d = bd;
    return best;
  }
  const describe = (x, z, what) => { const p = boat.position; return `${String(what).toLowerCase()} ${fmtM(Math.hypot(x - p.x, z - p.z))} ${bearingText(x - p.x, z - p.z)}`; };
  function lookout(station = false) { const b = sight(station); return b ? `Lookout: ${describe(b.x, b.z, b.what)}.` : ''; }
  boat.lookout = { find: sight, describe };   // crew.js: Q at the lookout station calls it out, and everyone hears it from where they are
  function drawSonar() {
    const p = boat.position, depth = Math.max(0, -world.groundAt(p.x, p.z));
    sonarHist.copyWithin(0, 1); sonarHist[sonarHist.length - 1] = depth;
    sonarB.textContent = depth >= 100 ? Math.round(depth) : depth.toFixed(1);
    blips.length = 0;
    let top = null;
    if (up('sonar') >= 2 && life && life.fishNear) {
      const hits = life.fishNear(p.x, -depth * 0.5, p.z, Math.min(45, Math.max(14, depth * 0.5 + 12)) * (up('sonar') >= 3 ? 2 : 1));
      for (let i = 0; i < hits.length && blips.length < 24; i++) { const h = hits[i]; if (h.y > -0.3) continue; blips.push(h.y, h.weight); if (!top || h.weight > top.weight) top = h; }
    }
    let scanText = '';
    if (up('sonar') >= 3) {   // the scanning head: the nearest wreck or bait ball within 600 m
      if (!SL) needFish();
      let bd = 600, best = null;
      if (SL && SL.SITES) for (const [kind, what] of [['wreck', 'Wreck'], ['baitball', 'Bait ball']]) for (const b of SL.SITES[kind] || []) { const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < bd) { bd = d; best = { x: b.x, z: b.z, what }; } }
      if (best) scanText = bd < 25 ? ` ${best.what} right under the boat.` : ` ${best.what} ${fmtM(bd)} ${bearingText(best.x - p.x, best.z - p.z)}.`;
    }
    sonarF.textContent = up('sonar') < 2 ? '' : (top ? `${blips.length / 2} fish. Biggest: ${String(top.species.name).toLowerCase()}, about ${top.weight >= 10 ? Math.round(top.weight) : top.weight.toFixed(1)} kg at ${Math.round(-top.y)} m.` : 'No fish under the boat.') + scanText;
    hud.sonar.dataset.fish = top ? '1' : '';   // hud.js: off the helm the sounder shows only while it has fish to report
    const dpr = Math.min(3, window.devicePixelRatio || 1), W = Math.round(sonarCv.clientWidth * dpr), H = Math.round(sonarCv.clientHeight * dpr);
    if (!W || !H) return;
    if (sonarCv.width !== W || sonarCv.height !== H) { sonarCv.width = W; sonarCv.height = H; }
    const g = sonarCv.getContext('2d'); if (!g) return;
    let mx = 8; for (let i = 0; i < sonarHist.length; i++) mx = Math.max(mx, sonarHist[i]);
    const scale = mx * 1.15, yOf = (d) => Math.min(H, d / scale * H);
    g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(6,26,40,0.9)'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(169,203,224,0.18)'; g.lineWidth = dpr;
    for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(0, H * k / 4); g.lineTo(W, H * k / 4); g.stroke(); }
    g.fillStyle = '#b58b4c'; g.beginPath(); g.moveTo(0, H);
    for (let i = 0; i < sonarHist.length; i++) g.lineTo(i / (sonarHist.length - 1) * W, sonarHist[i] < 0 ? H : yOf(sonarHist[i]));
    g.lineTo(W, H); g.closePath(); g.fill();
    g.fillStyle = '#ffd27a';
    for (let i = 0; i < blips.length; i += 2) { const r = clamp(2 + Math.cbrt(blips[i + 1]) * 1.6, 2.5, 9) * dpr, x = W * (0.55 + 0.4 * ((i * 0.618) % 1)), y = yOf(-blips[i]); g.beginPath(); g.ellipse(x, y, r * 1.8, r * 0.7, 0, Math.PI, 0); g.lineTo(x + r * 1.8, y); g.fill(); }
    g.fillStyle = 'rgba(234,247,255,0.6)'; g.font = `${10 * dpr}px system-ui, sans-serif`; g.textAlign = 'right';
    g.fillText(`${Math.round(scale)} m`, W - 4 * dpr, H - 4 * dpr);
  }
  function updateHud(dt) {
    const on = aboard() && !state.paused && !uiOpen() && !isOpen;
    if (on !== hud.shown) { hud.shown = on; hud.root.style.display = on ? 'flex' : 'none'; }
    if (!on) return;
    hud.t -= dt;
    if (hud.t > 0 && !hud.dirty) return;
    hud.t = 0.25; hud.dirty = false;
    // sails
    let text = '';
    const stn = boat.crewStation || null;   // crew.js: the co-op station this player works (null: solo, or the helm as always)
    if (plan && player.mode === 'helm' && !boat.anchored && stn && stn !== 'helm') {   // (at anchor the sails are furled: no trim to show)
      const pct = (q) => `${Math.round(q * 100)}%`, g = plan.groups.find((q) => q.id === stn);
      if (stn === 'sails') text = `<b>${esc(plan.names[0])}</b> on ${trimKeys()}, ${hintKey('R')} reefs it${boat.reef ? ` (reef ${boat.reef})` : ''}. Trim ${pct(boat.trimQuality)}.`;
      else if (g) text = `<b>${esc(g.name)}</b> on ${trimKeys()}, ${hintKey('R')} reefs it${g.reef ? ` (reef ${g.reef})` : ''}. Trim ${pct(g.quality)}.`;
    } else if (plan && player.mode === 'helm' && !boat.anchored) {
      const g = plan.groups[plan.select], pct = (q) => `${Math.round(q * 100)}%`;
      text = (g ? `<b>${esc(g.name)}</b> on ${trimKeys()}, ${hintKey('R')} reefs it${g.reef ? ` (reef ${g.reef})` : ''}. Trim ${pct(g.quality)}.` : '');   // (all sails together, the usual way: nothing to say)
      if (g) text += ' ' + kbd('G') + ' next sail';
    }
    if (pilot.on && pilot.compass) text += `${text ? '<br>' : ''}<b>Course keeper</b> holding ${compassDeg(pilot.hdg)}° by the compass. ${kbd('V')} off`;
    else if (pilot.on) text += `${text ? '<br>' : ''}<b>Wind vane</b> holding ${Math.round(Math.abs(pilot.twa) * 180 / Math.PI)}° off the wind. ${kbd('V')} ${up('vane') >= 2 ? 'compass course' : 'off'}`;
    if (up('signal') && globalThis.__tw?.hud && !globalThis.__tw.hud.calm) text += `${text ? ' · ' : ''}${kbd('B')} flare`;   // with the key list, for as long as that shows
    if (S.up.bunk && (S === Y || mode() === 'guest') && (state.hour() >= 18 || state.hour() < 5)) text += `${text ? ' · ' : ''}${kbd('Z')} sleep aboard`;
    if (text !== sailsText) { sailsText = text; hud.sails.innerHTML = text; hud.sails.style.display = text ? 'block' : 'none'; }
    // sounder
    const son = up('sonar') > 0;
    if ((hud.sonar.style.display !== 'none') !== son) hud.sonar.style.display = son ? 'block' : 'none';
    if (son && (sonarT -= 0.25) <= 0) { sonarT = 0.5; drawSonar(); }
    // lookout
    if (up('nest') || stn === 'look') { if ((lookT -= 0.25) <= 0 || hud.lookStn !== stn) { hud.lookStn = stn; lookT = stn === 'look' ? 1 : 3; const s = lookout(stn === 'look'); if (s !== lookText) { lookText = s; hud.look.textContent = s; hud.look.style.display = s ? 'block' : 'none'; } } }
    else if (lookText) { lookText = ''; hud.look.style.display = 'none'; }
  }
  hud.sails.style.display = hud.look.style.display = hud.sonar.style.display = 'none'; hud.root.style.display = 'none';

  // ───────── per frame ─────────
  const lampPos = new THREE.Vector3();
  let shared = null;
  import('./shared.js').then((m) => { shared = m.SHARED; }).catch(() => {});
  function update(dt, t) {
    clockT = t ?? clockT + dt;
    if (state.g.yard !== Y) { Y = cleanYard(state.g.yard, true); state.g.yard = Y; }   // a new game or a loaded one
    // which boat is drawn: mine, or the host's while I crew for a friend
    const m = mode();
    let rec = Y, cl = cloth();
    if (m === 'guest') {
      const s = net.hostPresence()?.w?.yard;
      if (s !== hostStr) { hostStr = s; hostRec = decodeYard(s); }
      if (hostRec) { rec = hostRec; cl = hostRec.cloth; }
    } else hostStr = null;
    if (tender && m !== 'guest') { rec = tender; cl = 0; }
    if (forced) { rec = forced; cl = forced.cloth | 0; }
    else if (lookPreview && m !== 'guest' && !tender) { const pv = decodeYard(encodeYard(Y, cl)); if (pv) { pv.look[lookPreview.k] = lookPreview.i; rec = pv; } }   // a paint tried before it is bought
    const key = encodeYard(rec, cl);
    const wait = key !== shownKey && mayWait(rec, cl, m); tried = rec === Y ? null : rec;
    if (wait && !(build(rec, cl, key), ahead.job.ready)) { if (m !== 'guest') S = rec; }
    else if (key !== shownKey) apply(rec, cl, key);
    else { S = rec; if (wearNow() !== wearApplied) { applyTune(boat, S.tier, S.up); applyWear(); } }   // (S follows the record: a load replaces Y with an equal one)
    if (m === 'host' && w && !lookPreview) { if (wireStr !== key) wireStr = key; w.yard = wireStr; }
    if (m === 'solo') boat.autoTrim = up('winch') >= 2 || !!boat.assistTrim;   // assistTrim: the auto-trim helper (assist.js)
    stepLines(dt); if (strike.busy) strike.update(dt, clockT); idleLines(dt); if (keep && dt > 0) keep.update(m !== 'guest' && !state.worldHeld);
    // lanterns: a pool of light in the free lamp slot, lit with the stern lantern's glass. The slot is held (SHARED.lampHold) while
    // they burn, so the deck lamps (boatlooks.js) leave it to them rather than taking it whenever the glass goes dark for a frame
    // (a refit at night) and keeping it.
    if (shared) {
      const P = shared.lampPos.vec[5], Cc = shared.lampCol.vec[5], hold = shared.lampHold || (shared.lampHold = []);
      const lv = up('lights'), L = lv ? clamp((model.lanternMat.color.r - GLASS_OFF_R) / (GLASS_ON_R - GLASS_OFF_R), 0, 1) : 0;
      if (L > 0.01) {
        const G = RIG[S.tier]; lampPos.set(0, 3.2, G.cz + 0.5).applyEuler(boat.group.rotation).add(boat.position);
        P.set(lampPos.x, lampPos.y, lampPos.z, (13 + 0.9 * G.L) * LAMP_REACH[lv]); Cc.set(1.0, 0.45, 0.11).multiplyScalar(LAMP_POOL * L * LAMP_GLOW[lv]);
        hud.lampOn = true; hold[5] = true;
      } else if (hud.lampOn) { P.w = 0; Cc.set(0, 0, 0); hud.lampOn = false; hold[5] = false; }
    }
    // flares
    if (net && m !== 'solo') {
      const list = net.peers();
      for (let i = 0; i < list.length; i++) {
        if (list[i].isMe || !list[i].p) continue;
        const f = list[i].p.fl, id = f && typeof f === 'object' ? f.id | 0 : 0, who = list[i].peer;
        if (!seenFlare.has(who)) seenFlare.set(who, id);            // a flare fired before I met them is not replayed
        else if (id !== seenFlare.get(who)) { seenFlare.set(who, id); if (id) flareAt(+f.x || 0, 2, +f.z || 0, f.lv); }
      }
    }
    for (let i = 0; i < flares.length; i++) {
      const f = flares[i]; if (f.t <= 0) continue;
      f.t -= dt; f.vy = Math.max(-2.2, f.vy - 16 * dt); f.sp.position.y += f.vy * dt;
      const d = camera ? camera.position.distanceTo(f.sp.position) : 60, s = clamp(d * 0.05, 2.5, 60) * (0.9 + 0.1 * Math.sin(clockT * 31 + i));
      f.sp.scale.setScalar(s); f.sp.material.opacity = clamp(f.t / 1.5, 0, 1);
      if (f.t <= 0) f.sp.visible = false;
    }
    if (dt > 0) stepWork(dt);
    updateHud(dt);
    if (isOpen && (Math.hypot(player.position.x - openAt.x, player.position.z - openAt.z) > WALK_AWAY)) close();
  }

  // ───────── buying ─────────
  const dock = world.dock;
  let place = null;   // where the panel was opened: null = the home dock, else { x, z, r, name }
  const boatAtDock = () => { if (place) return Math.hypot(boat.position.x - place.x, boat.position.z - place.z) <= (place.r ?? 60); if (!dock) return true; const z = Math.min(dock.zroot, Math.max(dock.zend, boat.position.z)); return Math.hypot(boat.position.x - dock.x, boat.position.z - z) <= 60; };
  const blocked = () => (tender && mode() !== 'guest' ? 'You are in the ship\'s boat. Row back to her and hoist it aboard first.' : mode() === 'guest' ? 'You are crewing a friend\'s boat. Leave their game to work on your own.' : !boatAtDock() ? `Bring the boat to ${place ? place.name || 'the harbour' : 'the dock'} first: the shipwright works on her there.` : '');
  function pay(price, what) {
    const b = blocked(); if (b) return { ok: false, reason: b };
    if (state.g.money < price) return { ok: false, reason: `Not enough money: ${what} costs ${price} coins and you have ${state.g.money}.` };
    if (price) { state.g.money -= price; state.emit('money', state.g.money); }
    return { ok: true };
  }
  let pendingSell = -1;   // the boat whose Sell button was pressed once (it asks again before selling)
  // A big purchase asks twice, as a sale does (SH-04): the first press arms the button, the second buys (shop-ui.js createConfirm: 500 coins and up).
  const confirm = createConfirm(), purse = createPurse();
  let armed = false, lookPreview = null;   // lookPreview: { k, i }, a paint tried on the boat before it is bought
  const isPending = (key) => confirm.isPending(key);
  /** null when this press may go ahead; else the result of the first press (the note says what it costs and how to confirm). */
  function askFirst(key, price, what, atYard = true) {
    if (state.g.money < price || (atYard && blocked())) { confirm.clear(); return null; }   // (what cannot be bought says why when it is tried)
    if (confirm.ask(key, price)) return null;
    armed = true;
    return { ok: true, pending: true, text: `${what} costs ${price.toLocaleString('en-US')} coins and you have ${state.g.money.toLocaleString('en-US')}. Press the button again to buy.` };
  }
  const clearAsk = () => { confirm.clear(); if (lookPreview) { lookPreview = null; update(0, clockT); } };
  const done = () => { state.emit('change'); state.save(); };
  const panelCtx = { pay: (price, what) => pay(price, what), done: () => done(), esc: (t) => esc(t), place: () => place, ask: (key, price, what) => askFirst(key, price, what), pending: (key) => isPending(key), buyBtn: (data, price, key, off, label) => buyBtn(data, price, key, off, label) };
  const boatName = (t) => { const n = (Y.fleet[t] || {}).name; return `${TIERS[t].name.toLowerCase()}${n ? ` ${n}` : ''}`; };
  /** Sail boat i: each boat keeps her own hold, so the fish aboard now go with the boat I leave and her successor's come out. */
  function setTier(i) {
    if (i === Y.tier) return;
    Y.fleet[Y.tier].hold = state.g.hold; state.g.hold = Y.fleet[i].hold || []; Y.fleet[i].hold = [];
    Y.tier = i; pendingSell = -1;
  }
  function buyTier(i) {
    if (!Number.isInteger(i) || i < 0 || i >= TIERS.length) return { ok: false, reason: 'There is no such boat.' };
    if (Y.owned.includes(i)) { const b = blocked(); if (b) return { ok: false, reason: b }; setTier(i); done(); return { ok: true, text: `You are sailing the ${boatName(i)}. Her hold has ${Math.round(state.holdKgUsed())} kg of fish.` }; }
    if (!listedAt(TIERS[i], place && place.yard)) return { ok: false, reason: TIERS[i].regionYard ? `The ${TIERS[i].name.toLowerCase()} is built and sold only in her own waters, at the yard there.` : `The ${TIERS[i].name.toLowerCase()} is not built here. The shipyards at home sell her.` };
    const r = pay(TIERS[i].price, `the ${TIERS[i].name.toLowerCase()}`); if (!r.ok) return r;
    Y.owned.push(i); Y.fleet[i] = emptyBoat(); setTier(i); done();
    return { ok: true, text: `She is yours: the ${TIERS[i].name.toLowerCase()}. She has no parts yet. Buy some, or move them from your other boats in the Fitting tab.` };
  }
  // open list 6.01, 6.03: an island's counter sells some of the parts only (island-yards.js): place.parts = { part: the best step sold there }
  const soldHere = (k, lv) => !(place && place.parts) || lv <= (place.parts[k] | 0);
  function buyUp(k) {
    const U = UPGRADES[k], lv = Y.up[k] | 0; if (!U || lv >= U.levels.length) return { ok: false, reason: 'Already at the best one.' };
    if (U.levels[lv].rare) return { ok: false, reason: `The ${U.levels[lv].name.toLowerCase()} is not for sale. ${U.levels[lv].text.split('.')[0]}.` };
    if (!soldHere(k, lv + 1)) return { ok: false, reason: 'That is not sold here.' };
    const b = blocked(); if (b) return { ok: false, reason: b };
    const why = fitProblem(Y, Y.tier, k, lv + 1); if (why) return { ok: false, reason: why };
    const r = pay(U.levels[lv].price, U.levels[lv].name.toLowerCase()); if (!r.ok) return r;
    Y.up[k] = lv + 1; done();
    return { ok: true, text: `Fitted: ${U.levels[lv].name.toLowerCase()}.` };
  }
  /** Move part k between my boats and the storage shed. from / to: a boat's tier index, or 'store' (then lv says which stored part).
   *  Taking a part off is free; fitting it costs partLabour. A better part replaces a worse one of the same kind, which goes to storage. */
  function movePart(k, from, to, lv = 0) {
    const U = UPGRADES[k]; if (!U) return { ok: false, reason: 'There is no such part.' };
    const b = blocked(); if (b) return { ok: false, reason: b };
    const num = (v) => (v === 'store' ? v : Number.isInteger(+v) && v !== '' && v !== null ? +v : NaN);
    from = num(from); to = num(to);
    const okEnd = (v) => v === 'store' || Y.owned.includes(v);
    if (!okEnd(from) || !okEnd(to)) return { ok: false, reason: 'You can only move parts between your own boats and the storage shed.' };
    if (from === to) return { ok: false, reason: from === 'store' ? 'It is already in storage.' : `It is already on the ${boatName(from)}.` };
    let si = -1;
    if (from === 'store') { si = Y.store.findIndex((p) => p.k === k && p.lv === (lv | 0)); if (si < 0) return { ok: false, reason: `There is no ${U.name.toLowerCase()} like that in storage.` }; lv = Y.store[si].lv; }
    else { lv = Y.fleet[from].up[k] | 0; if (!lv) return { ok: false, reason: `The ${boatName(from)} has no ${U.name.toLowerCase()} fitted.` }; }
    const pname = levelOf(k, lv).name.toLowerCase();
    const take = () => { if (from === 'store') Y.store.splice(si, 1); else delete Y.fleet[from].up[k]; };
    if (to === 'store') { take(); Y.store.push({ k, lv }); pendingSell = -1; done(); return { ok: true, text: `Took the ${pname} off the ${boatName(from)}. It is in storage and costs nothing.` }; }
    const why = fitProblem(Y, to, k, lv); if (why) return { ok: false, reason: why };
    const fee = partLabour(k, lv), r = pay(fee, `the labour to fit the ${pname}`); if (!r.ok) return r;
    const old = Y.fleet[to].up[k] | 0;
    take(); if (old) Y.store.push({ k, lv: old }); Y.fleet[to].up[k] = lv; pendingSell = -1; done();
    return { ok: true, text: `Fitted the ${pname} to the ${boatName(to)} for ${fee} coins of labour.${old ? ` Her old ${levelOf(k, old).name.toLowerCase()} is in storage.` : ''}` };
  }
  /** Sell a boat I am not sailing: half her price back, and every part fitted to her goes to storage. The starter sloop stays. */
  const worthOf = (i) => Math.max(sellPrice(i), Math.round(((Y.fleet[i] && Y.fleet[i].was) || 0) / 2));
  function sellBoat(i) {
    const b = blocked(); if (b) return { ok: false, reason: b };
    if (!Y.owned.includes(i)) return { ok: false, reason: 'You do not own that boat.' };
    if (i === 0) return { ok: false, reason: 'The sloop is the boat you started with and is not for sale.' };
    if (i === Y.tier) return { ok: false, reason: `You are sailing the ${boatName(i)}. Sail another boat first, then sell her.` };
    const fish = Y.fleet[i].hold.reduce((a, f) => a + f.weight, 0);
    if (Y.fleet[i].hold.length) return { ok: false, reason: `The ${boatName(i)} still has ${Math.round(fish)} kg of fish in her hold. Sail her and sell or unload the fish first.` };
    const goods = globalThis.__tw?.economy?.cargoKgOf?.(TIERS[i].id) || 0;
    if (goods > 0) return { ok: false, reason: `The ${boatName(i)} still has ${Math.round(goods)} kg of trade goods in her hold. Sail her and sell or unload the goods first.` };
    const parts = Object.keys(Y.fleet[i].up).filter((k) => Y.fleet[i].up[k] > 0), val = worthOf(i), nm = boatName(i);
    for (const k of parts) Y.store.push({ k, lv: Y.fleet[i].up[k] });
    delete Y.fleet[i]; Y.owned = Y.owned.filter((t) => t !== i); pendingSell = -1; clearUsedFault(state.g, i);
    state.g.money += val; state.emit('money', state.g.money); done();
    return { ok: true, text: `Sold the ${nm} for ${val.toLocaleString('en-US')} coins.${parts.length ? ` Her ${parts.length} ${parts.length > 1 ? 'parts are' : 'part is'} in storage.` : ''}` };
  }
  const wearOf = (t) => Y.fleet[t].wear;
  /** The wear of boat t (the one sailed by default): { hull, sail } 0..100, the handling it costs, kits in the locker, and the price of a full repair. */
  function wear(t = Y.tier) {
    const w = (Y.fleet[t] || emptyBoat()).wear, h = Math.round(w.hull / 5) * 5, sl = Math.round(w.sail / 5) * 5;
    return { hull: w.hull, sail: w.sail, speedK: 1 - WEAR_HULL_SPEED * h - WEAR_SAIL_SPEED * sl, accK: 1 - WEAR_SAIL_ACC * sl, kits: Y.kits,
      repairAll: fixCost(t, 'hull', w.hull) + fixCost(t, 'sail', w.sail) };
  }
  /** Hook for other files: add wear to the boat I sail. part 'hull' | 'sail', points > 0 (a grounding about 4 to 12, a hard dock hit 2 to 5,
   *  a storm knockdown 6, a hard blow with the sails over-pressed about 1 per few seconds). Gentle: a boat never sinks. Returns the new value. */
  function addWear(part, points = 1, why = '') {
    if (part !== 'hull' && part !== 'sail') return -1;
    const w = wearOf(Y.tier), was = w[part];
    if (!(points > 0)) return was;   // wear only grows; repairs go through repair() and useKit()
    const now = clamp(was + points, 0, 100); if (now === was) return now;
    w[part] = now;
    const the = part === 'hull' ? 'The hull is' : 'The sails are', them = part === 'hull' ? 'it' : 'them', by = why ? ` (${why})` : '';
    for (const [lim, text] of [[75, `${the} badly worn. A shipyard or a wear kit will put ${them} right.`], [50, `${the} getting worn${by}.`], [25, `${the.replace(' is', '').replace(' are', '')} ${part === 'hull' ? 'shows' : 'show'} some wear${by}.`]]) {
      if (was < lim && now >= lim) { say(text); break; }
    }
    state.emit('change'); return now;
  }
  /** Repair boat t at the shipyard for coins: part 'hull' | 'sail' | 'all'. */
  function repair(t = Y.tier, part = 'all') {
    const b = blocked(); if (b) return { ok: false, reason: b };
    if (!Y.owned.includes(t)) return { ok: false, reason: 'You do not own that boat.' };
    const w = wearOf(t), parts = part === 'all' ? ['hull', 'sail'] : [part];
    if (!parts.every((q) => q === 'hull' || q === 'sail')) return { ok: false, reason: 'The shipwright repairs the hull or the sails.' };
    const todo = parts.filter((q) => w[q] > wearFloor(t, q)); if (!todo.length) return { ok: false, reason: parts.some((q) => w[q] > 0) ? `The ${boatName(t)} has a fault an ordinary repair cannot mend: see her card for the shipwright's price.` : `Nothing to repair on the ${boatName(t)}: ${parts.length > 1 ? 'hull and sails are' : part === 'hull' ? 'the hull is' : 'the sails are'} as good as new.` };
    const cost = todo.reduce((a, q) => a + fixCost(t, q, w[q]), 0), r = pay(cost, `repairing the ${boatName(t)}`); if (!r.ok) return r;
    for (const q of todo) w[q] = wearFloor(t, q); for (const f of repairHooks) f(t, todo); done();
    return { ok: true, text: `The shipwright repaired the ${boatName(t)} for ${cost} coins.` };
  }
  function buyKit(n = 1) {
    if (!Number.isInteger(n) || n < 1) return { ok: false, reason: 'Choose a whole number of wear kits, one or more.' };
    if (Y.kits + n > 99) return { ok: false, reason: Y.kits >= 99 ? 'You already carry 99 wear kits, the most the locker holds.' : `The locker holds 99 wear kits and you have ${Y.kits}. There is room for ${99 - Y.kits} more.` };
    const r = pay(KIT_PRICE * n, n > 1 ? `${n} wear kits` : 'a wear kit'); if (!r.ok) return r;
    Y.kits = Math.min(99, Y.kits + n); done();
    return { ok: true, text: `Bought ${n > 1 ? `${n} wear kits` : 'a wear kit'}. You have ${Y.kits}.` };
  }
  /** Use a wear kit on the boat I sail, at sea or in port: takes the worse of hull and sails down by KIT_POINTS. */
  function useKit() {
    if (mode() === 'guest') return { ok: false, reason: 'You are crewing a friend\'s boat. Use the kit on your own.' };
    if (Y.kits <= 0) return { ok: false, reason: 'No wear kits. The shipyard sells them.' };
    const w = wearOf(Y.tier), part = w.hull >= w.sail ? 'hull' : 'sail';
    if (w[part] <= 0) return { ok: false, reason: 'Nothing to repair: hull and sails are as good as new. The kit is kept.' };
    if (w[part] <= wearFloor(Y.tier, part)) return { ok: false, reason: `A kit cannot mend what is wrong with the ${part === 'hull' ? 'hull' : 'sails'}: the shipwright has to fix it.` };
    const was = w[part]; w[part] = Math.max(wearFloor(Y.tier, part), w[part] - KIT_POINTS); Y.kits--; done();
    return { ok: true, text: `Wear kit used: the ${part === 'hull' ? 'hull is' : 'sails are'} ${was - w[part]} points better. ${Y.kits} ${Y.kits === 1 ? 'kit' : 'kits'} left.` };
  }
  function setLook(k, i) {
    const Lk = LOOKS[k]; if (!Lk || !(i >= 0 && i < Lk.opts.length)) return { ok: false, reason: 'No such paint.' };
    const owned = i === 0 || (Y.paid[k] || []).includes(i);
    const r = pay(owned ? 0 : Lk.price, `${Lk.name.toLowerCase()} (${Lk.opts[i][0].toLowerCase()})`); if (!r.ok) return r;
    if (!owned) (Y.paid[k] || (Y.paid[k] = [])).push(i);
    if (i) Y.look[k] = i; else delete Y.look[k];
    done();
    return { ok: true, text: `${Lk.name}: ${Lk.opts[i][0].toLowerCase()}.` };
  }
  function rename(name) {
    const b = blocked(); if (b) return { ok: false, reason: b };
    const n = cleanName(name); Y.name = n === SHIP_NAME ? '' : n; done();
    return { ok: true, text: n ? `She is now called ${n}.` : `She is called ${SHIP_NAME} again.` };
  }

  // ───────── the shipwright's bench on the dock ─────────
  let bench = null;
  if (dock) {
    bench = { x: dock.x - 0.78, z: dock.zroot - 8.5 };
    buildBench(scene, bench.x, (world.dockDeck?.y ?? (dock.y ?? 1.15) + 0.06), bench.z);
    world.obstacles?.push({ x: bench.x, z: bench.z, r: 0.34 });
    state.addInteractable({ id: 'shipyard', x: bench.x + 0.7, z: bench.z, r: 2.4, label: 'E open the shipyard', use: () => open() });
  }
  if (market && market.addTab) market.addTab({ id: 'yard', label: 'Shipyard',
    render: () => `<p class="twm-hint top">The shipwright works from the bench on the dock: bigger boats, boat upgrades, paint and flags.</p>
      <div class="twm-row">${slotPic('hull')}<div class="twm-name"><b>${esc(TIERS[Y.tier].name)}${Y.name ? ` "${esc(Y.name)}"` : ''}</b><span>${Object.keys(Y.up).length} of ${UP_KEYS.length} boat upgrades fitted. Hold ${state.stat('holdKg')} kg.</span></div>
      <button class="go" data-act="yard-open" data-key="yard-open">Open the shipyard</button></div>`,
    act: (a) => { if (a === 'yard-open') { market.close(); open(); } } });

  // ───────── the panel ─────────
  const root = el('div', 'twy-root');
  root.innerHTML = '<div class="twy-panel" role="dialog" aria-label="Shipyard"></div>';
  const panel = root.firstChild;
  let isOpen = false, tab = 'boats', note = '', noteBad = false, unsub = null, view = null;
  /** Is my own boat shown beside the panel? When she lies at the yard and the window has the room. */
  const inView = () => isOpen && !forced && !blocked() && innerWidth >= 900 && innerWidth / innerHeight >= 1.3;
  view = camera ? createYardView({ camera, boat, ground: (x, z) => world.groundAt(x, z), root, panel, on: inView, size: () => { const T = TIERS[Y.tier]; return { L: T.loa, H: T.mastH, mid: T.mid, tier: Y.tier }; } }) : null;
  const openAt = { x: 0, z: 0 };
  for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); }, ev === 'wheel' ? { passive: true } : undefined);
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) { act(b.dataset.act, b.dataset); return; } if (e.target === root && !(view && view.dragged)) close(); });
  keyGate = (e) => {
    if (!isOpen) return;
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return;
    const typing = e.target && e.target.tagName === 'INPUT';
    if (e.code === 'Escape' || (isAction(e, 'interact') && !typing)) { if (!e.repeat) close(); e.preventDefault(); }
    else if (typing) { if (e.code === 'Enter') act('rename', {}); }
    else if (e.target && e.target.tagName === 'SELECT' && /^Arrow(Up|Down)$/.test(e.code)) { /* the list changes its own choice */ }
    else if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4') { tab = ['boats', 'upgrades', 'fitting', 'paint'][+e.code.slice(5) - 1]; note = ''; pendingSell = -1; clearAsk(); render(); e.preventDefault(); }   // key-ok: the panel's own tab keys
    else if (tabStep(e)) { tab = stepId(['boats', 'upgrades', 'fitting', 'paint'], tab, tabStep(e)); note = ''; pendingSell = -1; clearAsk(); render(); e.preventDefault(); }   // [ and ] (or Page Up and Down): the same keys as the market
    else if (e.code === 'ArrowDown' || e.code === 'ArrowUp' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {   // arrows walk the buttons
      if (tab === 'boats' && boatKeys(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      const all = [...panel.querySelectorAll('button:not([disabled])')], i = all.indexOf(document.activeElement), d = e.code === 'ArrowDown' || e.code === 'ArrowRight' ? 1 : -1;
      if (all.length) all[(i < 0 ? (d > 0 ? 0 : all.length - 1) : i + d + all.length) % all.length].focus();
      e.preventDefault();
    }
    e.stopImmediatePropagation();
  };
  /** The arrows on the Boats page: up and down go through the list and show each boat, right goes to her buttons, left comes back. */
  function boatKeys(code) {
    const f = document.activeElement, picks = [...panel.querySelectorAll('.twy-pick')], i = picks.indexOf(f), go = (e) => { if (!e) return false; e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest' }); return true; };
    const now = () => panel.querySelector('.twy-pick.on');
    if (i >= 0) {
      if (code === 'ArrowRight') return go(panel.querySelector('.twy-detail button:not([disabled])')) || true;
      if (code === 'ArrowLeft') return true;
      const n = i + (code === 'ArrowDown' ? 1 : -1); if (n < 0) return go(panel.querySelector('.twy-tabs .on')); if (n < picks.length) { act('pick', picks[n].dataset); go(now()); } return true;
    }
    if (f && f.closest('.twy-detail') && code === 'ArrowLeft') return go(now());
    return (!panel.contains(f) || !!f.closest('.twy-tabs')) && code === 'ArrowDown' ? go(now()) : false;
  }
  function open(where) {
    if (isOpen) return false;
    place = where && Number.isFinite(where.x) && Number.isFinite(where.z) ? { x: where.x, z: where.z, r: where.r, name: where.name, yard: where.yard || null, parts: where.parts || null } : null;
    isOpen = true; tab = 'boats'; sel = null; note = ''; purse.set(state.g.money); openAt.x = player.position.x; openAt.z = player.position.z;
    document.body.appendChild(root); render();
    unsub = state.on('change', () => { if (isOpen) render(); });
    panel.querySelector('.twy-pick.on')?.focus({ preventScroll: true });
    return true;
  }
  // ── the slip: a press that gives another boat (or fits a part) waits the few frames her parts take to build, then all of it is done at once.
  let held = null, hover = null;   // held: { id, fn, wait }; hover: { a, d, t }
  const idOf = (a, d) => [a, d.i, d.k, d.from, d.sel].join('|');
  /** The boat a press of this button would leave me sailing ({ tier, up, look, name }), or null when it changes nothing she shows. */
  function nextOf(a, d) {
    if (tender || forced || S !== Y || blocked()) return null;
    if (a === 'tier') { const i = +d.i, B = Y.fleet[i] || emptyBoat(); return !TIERS[i] || i === Y.tier || !Y.owned.includes(i) && (state.g.money < TIERS[i].price || !listedAt(TIERS[i], place && place.yard)) ? null : { tier: i, up: B.up, look: B.look, name: B.name }; }
    const cur = { tier: Y.tier, up: { ...Y.up }, look: Y.look, name: Y.name };
    if (a === 'up') { const lv = (Y.up[d.k] | 0) + 1, L = UPGRADES[d.k] && UPGRADES[d.k].levels[lv - 1]; if (!L || L.rare || state.g.money < L.price || !soldHere(d.k, lv) || fitProblem(Y, Y.tier, d.k, lv)) return null; cur.up[d.k] = lv; return cur; }
    if (a === 'move') {
      const st = d.from === 'store', to = d.to ?? panel.querySelector(`select[data-sel="${CSS.escape(d.sel)}"]`)?.value ?? 'store'; if (d.from === to) return null;
      if (!st && +d.from === Y.tier) delete cur.up[d.k]; else if (to !== 'store' && +to === Y.tier) cur.up[d.k] = st ? +d.lv | 0 : Y.fleet[+d.from] ? Y.fleet[+d.from].up[d.k] | 0 : 0; else return null;
      return cur;
    }
    return null;
  }
  const buildNext = (a, d) => { const n = nextOf(a, d), key = n && encodeYard(n, cloth()); if (!key || key === shownKey) return true; build(n, cloth(), key); return ahead.job.ready; };
  function settle() { const h = held; if (!h) return; held = null; clearTimeout(h.timer); h.fn(); }
  function stepWork(dt) {
    if (hover && !held && (hover.t -= dt) <= 0) { const h = hover; hover = null; buildNext(h.a, h.d); }
    if (held && (!ahead || ahead.job.ready)) settle(); else stepAhead();   // (put on her in a frame of its own)
  }
  const over = (e) => { const b = e.target.closest && e.target.closest('[data-act]'), d = b && b.dataset; hover = d && (d.act === 'tier' || d.act === 'up' || d.act === 'move') ? { a: d.act, d: { ...d }, t: 0.1 } : null; };
  root.addEventListener('pointerover', over); root.addEventListener('focusin', over);
  function close() { if (!isOpen) return; settle(); isOpen = false; hover = null; if (ahead && encodeYard(Y, cloth()) !== ahead.key) ahead = null; clearAsk(); root.remove(); if (unsub) { unsub(); unsub = null; } }
  function act(a, d) {
    if (held) { if (held.id === idOf(a, d)) return; settle(); }   // (the same button again while she is being built: one press)
    let r = null; armed = false;
    if (a === 'close') return close();
    if (a === 'pick') { sel = d.i === 'used' ? 'used' : +d.i; const said = note; note = ''; pendingSell = -1; clearAsk(); return said ? render(true) : repick(); }
    if (a === 'tab') { tab = d.tab; note = ''; pendingSell = -1; clearAsk(); return render(); }
    if (a === 'tier') { const T = TIERS[+d.i]; r = T && !Y.owned.includes(+d.i) && listedAt(T, place && place.yard) ? askFirst(`tier:${+d.i}`, T.price, `The ${T.name.toLowerCase()}`) : null; if (r) buildNext(a, d); else if (!hold(a, d, () => buyTier(+d.i))) return; else r = buyTier(+d.i); }
    else if (a === 'up') { const U = UPGRADES[d.k], L = U && U.levels[Y.up[d.k] | 0]; r = L && !L.rare && !fitProblem(Y, Y.tier, d.k, (Y.up[d.k] | 0) + 1) ? askFirst(`up:${d.k}`, L.price, `The ${L.name.toLowerCase()}`) : null; if (r) buildNext(a, d); else if (!hold(a, d, () => buyUp(d.k))) return; else r = buyUp(d.k); }
    else if (a === 'move') { const to = panel.querySelector(`select[data-sel="${CSS.escape(d.sel)}"]`)?.value ?? 'store', go = () => movePart(d.k, d.from, to, +d.lv || 0); if (!hold(a, { ...d, to }, go)) return; r = go(); }
    else if (a === 'repair') r = repair(+d.i, d.part);
    else if (a === 'kitbuy') r = buyKit(1);
    else if (a === 'kituse') r = useKit();
    else if (a === 'sell') { if (pendingSell === +d.i) r = sellBoat(+d.i); else { pendingSell = +d.i; r = { ok: true, text: `Selling the ${boatName(+d.i)} returns ${worthOf(+d.i).toLocaleString('en-US')} coins and puts her parts in storage. Press Sell again to confirm.` }; } }
    else if (a === 'unlook') { r = { ok: true, text: 'Your own paint is back on the boat.' }; }
    else if (a === 'look') {
      const Lk = LOOKS[d.k], i = +d.i, tried = lookPreview && lookPreview.k === d.k && lookPreview.i === i;
      if (Lk && i > 0 && i < Lk.opts.length && !(Y.paid[d.k] || []).includes(i) && !tried) {   // a colour not paid for yet: she wears it first, a second press buys it
        armed = true; lookPreview = { k: d.k, i }; update(0, clockT);
        r = { ok: true, pending: true, text: '' };   // (the card says what she wears, what it costs, and has the button)
      } else r = setLook(d.k, i);
    }
    else if (a !== 'rename' && a !== 'base') { for (const p of lookPanels) { r = p.act(a, d, panelCtx); if (r) break; } if (!r) for (const p of yardPanels) { r = p.act(a, d, panelCtx); if (r) break; } }
    else if (a === 'rename') r = rename(panel.querySelector('.twy-nameinput')?.value ?? '');
    else if (a === 'base') { const nx = state.nextUpgrade(d.k); r = nx ? askFirst(`base:${d.k}`, nx.price, `The ${nx.name.toLowerCase()}`, false) : null; if (r) { note = r.text; noteBad = false; return render(); } const q = state.buyUpgrade(d.k); r = q.ok ? { ok: true, text: `Bought: ${state.UPGRADES[d.k].levels[state.upgradeLevel(d.k)].toLowerCase()}.` } : q; }
    finish(a, r);
    if (r && r.pending && a === 'look') panel.querySelector('.twy-try')?.scrollIntoView({ block: 'nearest' });
  }
  function finish(a, r) {
    if (r) { note = r.ok ? r.text : r.reason; noteBad = !r.ok; if (a !== 'sell') pendingSell = -1; }
    if (r && r.ok && !armed && (a === 'tier' || a === 'used-buy')) sel = a === 'tier' ? null : Y.owned[Y.owned.length - 1];   // (the boat just bought is the one shown)
    if (!armed) clearAsk();
    render();
  }
  /** true: do it now (her parts are ready, or she does not change). Else fn waits for them (stepWork), three seconds at most. */
  function hold(a, d, fn) {
    if (buildNext(a, d)) return true;
    const h = held = { id: idOf(a, d), fn: () => { armed = false; finish(a, fn()); }, timer: 0 };
    h.timer = setTimeout(() => { if (held === h) settle(); }, 3000);   // (a hidden page draws no frames)
    return false;
  }
  const coins = (n) => n.toLocaleString('en-US');
  /** The price and the Buy button of a card, the same on every card (SH-11; shop-ui.js): a price you cannot pay is dim with what is missing and the button is off. */
  const buyBtn = (data, price, key, off = false, label = 'Buy') => priceCell(price, state.g.money, { cls: 'twy-price' }) + (off ? buyButton({ price, money: state.g.money, key, data, confirm, label, cls: 'sh-off' }).replace(/class="[^"]*"/, 'class="sh-off" disabled') : buyButton({ price, money: state.g.money, key, data, confirm, label }));
  const holdOf = (tier) => Math.round(baseStat('holdKg') * TIERS[tier].holdK);
  // The Boats page: the boats in a list, and the one picked beside it with her picture and what she does against the boat you sail.
  let sel = null;   // the boat shown: a tier, 'used' for the second-hand boat on offer, or null for the boat you sail
  const best = (f) => Math.max(...TIERS.map((_, i) => f(i)));
  const STATS = [['Top speed in a fresh breeze', (i) => TIERS[i].stats.speed, 'knots', 1, 1], ['Fish hold', (i) => holdOf(i), 'kg', 1, 0], ['Deck to walk', (i) => TIERS[i].lengthM, 'metres', 1, 1], ['Heel in a strong wind', (i) => TIERS[i].stats.heel, 'degrees', -1, 0],
    ['Half turn', (i) => TIERS[i].stats.turn, 'seconds', -1, 1], ['Up to speed from rest', (i) => TIERS[i].stats.accel, 'seconds', -1, 1], ['Sails to trim', (i) => RIG[i].masts.length + RIG[i].heads.length, '', 1, 0]];
  /** What boat i does, a bar each (as long as the best of all boats would fill it), with a mark where the boat you sail stands. */
  function statTable(i) {
    const cur = Y.tier, own = i === cur, n = (v, d) => v.toFixed(d);
    return `<table class="twy-stats">${own ? '' : `<tr class="hd"><th></th><td></td><td>Now</td><td>${esc(TIERS[i].name)}</td></tr>`}${STATS.map(([label, f, unit, good, d]) => {
      const a = f(cur), b = f(i), m = best(f), same = n(a, d) === n(b, d), cls = own || same ? 'same' : (b - a) * good > 0 ? 'up' : 'down', pc = (v) => (100 * v / m).toFixed(1);
      return `<tr><th>${label}</th><td class="gauge"><i class="${cls}"><b style="width:${pc(b)}%"></b>${own ? '' : `<u style="left:${pc(a)}%"></u>`}</i></td>${own ? '' : `<td class="now">${n(a, d)}</td>`}<td class="${cls}">${!own && same ? 'the same' : `${n(b, d)} ${unit}`}</td></tr>`; }).join('')}</table>`;
  }
  /** The boat you own, on her card: wear and its repair, her hold. */
  function ownPart(i) {
    const here = i === Y.tier, wr = wear(i), used = here ? state.holdKgUsed() : Y.fleet[i].hold.reduce((a, f) => a + f.weight, 0);
    const bars = [['hull', 'Hull'], ['sail', 'Sails']].map(([q, n]) => `<div class="w" aria-label="${n} wear ${wr[q]} of 100"><span>${n}</span><i class="bar"><b style="width:${wr[q]}%" class="${wr[q] >= 50 ? 'hi' : ''}"></b></i><small>${wr[q]}</small></div>`).join('');
    const fix = wr.hull || wr.sail ? buyButton({ price: wr.repairAll, money: state.g.money, key: `rp${i}`, data: { act: 'repair', i, part: 'all' }, label: `Repair for ${coins(wr.repairAll)}`, confirm }) : '<button disabled>As new</button>';
    const kits = here ? `<div class="twy-kits"><span>${Y.kits} ${Y.kits === 1 ? 'wear kit' : 'wear kits'} in the locker. A kit takes ${KIT_POINTS} points of wear off the worse of the hull and sails on the boat you sail, at sea or in port.</span>
      ${buyBtn({ act: 'kitbuy' }, KIT_PRICE, 'kitbuy', false, 'Buy a wear kit')}<button data-act="kituse" data-key="kituse"${Y.kits ? '' : ' disabled'}>Use a wear kit</button></div>` : '';
    return `<div class="twy-wear">${bars}${fix}</div>${kits}<p class="twy-slotline">Hold: ${Math.round(used)} of ${holdOf(i)} kg of fish aboard.</p>`;
  }
  function boatCard(i) {
    const T = TIERS[i], own = Y.owned.includes(i), here = i === Y.tier, G = RIG[i], nSails = G.masts.length + G.heads.length, sc = own ? slotUse(Y, i) : null, nm = own ? Y.fleet[i].name : '';
    const sellBtn = own && i && !here ? `<button data-act="sell" data-i="${i}" data-key="s${i}">${pendingSell === i ? 'Confirm sale for' : 'Sell for'} <small>${worthOf(i).toLocaleString('en-US')}</small></button>` : '';
    const btn = here ? '<div class="twy-tag">Your boat</div>' : own ? `<div class="twy-btns"><button class="go" data-act="tier" data-i="${i}" data-key="t${i}">Sail this boat</button>${sellBtn}</div>` : buyBtn({ act: 'tier', i }, T.price, `tier:${i}`);
    const slotLine = `<p class="twy-slotline">Slots: ${SLOT_KINDS.map((kd) => `${SLOT_NAMES[kd].toLowerCase()} ${sc ? `${sc[kd].used} of ${sc[kd].shown} used` : slotShown(i, kd)}`).join(', ')}.</p>`;
    return `<div class="twy-card twy-one${here ? ' here' : ''}">${boatPic(T.id)}<div class="twy-cardhead"><div><b>${esc(T.name)}${nm ? ` <em>${esc(nm)}</em>` : ''}</b><small>${own && !here ? 'Yours. ' : ''}${T.lengthM} m, ${G.masts.length} ${G.masts.length > 1 ? 'masts' : 'mast'}, ${nSails} ${nSails > 1 ? 'sails' : 'sail'}</small></div>${btn}</div>
      ${own ? ownPart(i) : ''}<p>${esc(T.text)}</p>${statTable(i)}${slotLine}${here ? '<p class="twy-slotline">Each boat keeps her own parts, paint and name; move parts between boats in the Fitting tab.</p>' : ''}</div>`;
  }
  /** The boats this yard shows: yours, the one you sail first, then those for sale, the cheapest first. */
  function listed() {
    const ry = place && place.yard, all = TIERS.map((_, i) => i).sort((a, b) => TIERS[a].price - TIERS[b].price);
    return { own: [Y.tier, ...all.filter((i) => i !== Y.tier && Y.owned.includes(i))], sale: all.filter((i) => !Y.owned.includes(i) && listedAt(TIERS[i], ry)) };
  }
  function renderBoats() {
    const ry = place && place.yard, { own, sale } = listed(), used = ry ? null : yardPanels.find((p) => p.offer), off = used ? used.offer(panelCtx) : null;   // (a region's own yard: its boats and yours only)
    if (sel === 'used' ? !off : sel !== null && !own.includes(sel) && !sale.includes(sel)) sel = null;
    const at = sel ?? Y.tier;
    const row = (k, id, name, sub) => `<button class="twy-pick${k === at ? ' on' : ''}" data-act="pick" data-i="${k}" data-key="pick${k}" aria-pressed="${k === at}">${boatPic(id)}<span><b>${esc(name)}</b><small>${sub}</small></span></button>`;
    const price = (n) => `<span class="${n > state.g.money ? 'far' : 'can'}">${coins(n)} coins</span>`;
    let list = own.map((i) => row(i, TIERS[i].id, `${TIERS[i].name}${Y.fleet[i].name ? ` ${Y.fleet[i].name}` : ''}`, `<span class="mine">${i === Y.tier ? 'Your boat' : 'Yours'}</span>`)).join('');
    if (off || sale.length) list += '<h3>For sale</h3>';
    if (off) list += row('used', off.boat, off.name, `Second-hand, ${price(off.price)}`);
    list += sale.map((i) => row(i, TIERS[i].id, TIERS[i].name, price(TIERS[i].price))).join('');
    if (ry && !sale.length) list += '<p>No boat is for sale here yet. The shipwright here repairs your boats.</p>';
    if (used && !off) list += `<p>${esc(used.none())}</p>`;
    const extra = ry ? '' : yardPanels.filter((p) => p.tab === 'boats').map((p) => p.render(panelCtx, at)).join('');
    return `<div class="twy-list" aria-label="Boats">${list}</div><div class="twy-detail">${extra}${at === 'used' ? `<div class="twy-card twy-one">${boatPic(off.boat)}${statTable(off.tier)}</div>` : boatCard(at)}</div>`;
  }
  function renderUpgrades() {
    let h = `<p class="twy-lead">Parts are bolted to the boat you sail (the ${esc(boatName(Y.tier))}) and you can see them on deck. Each takes one free slot of its kind. They stay with this boat until you move them in the Fitting tab.</p>${slotMeter(Y.tier)}<div class="twy-cards two">`;
    for (const [k, label, stat, unit] of place && place.parts ? [] : [['sails', 'Sail drive', 'sailDrive', 'pct'], ['hold', 'Fish hold', 'holdKg', 'kg']]) {
      const U = state.UPGRADES[k], lv = state.upgradeLevel(k), nx = state.nextUpgrade(k), can = nx && state.g.money >= nx.price;
      const val = (v) => (unit === 'pct' ? `${Math.round(v * 100)}%` : `${v} kg`);
      const g = state.g.upgrades, at = (L) => { const was = g[k]; g[k] = L; const v = state.stat(stat); g[k] = was; return v; };
      h += `<div class="twy-card"><div class="twy-cardhead"><div><b>${esc(U.name)}</b><small>${esc(U.levels[lv])}, level ${lv + 1} of ${U.levels.length}</small></div>
        ${nx ? buyBtn({ act: 'base', k }, nx.price, `base:${k}`) : '<div class="twy-tag">Best fitted</div>'}</div>
        <p>${label} ${val(at(lv))}${nx ? ` &rarr; <b class="up">${val(at(nx.level))}</b> with ${esc(nx.name.toLowerCase())}.` : '.'}</p></div>`;
    }
    for (const k of UP_KEYS) {
      if (!soldHere(k, (Y.up[k] | 0) + 1)) continue;
      if (!partFits(Y.tier, k)) continue;   // a small boat is only offered the parts made for her
      const U = UPGRADES[k], lv = Y.up[k] | 0, nx = U.levels[lv] && !U.levels[lv].rare ? U.levels[lv] : null, can = nx && state.g.money >= nx.price, kind = KIND_OF[k], full = !lv && slotUse(Y, Y.tier)[kind].free <= 0;
      const stored = Y.store.filter((q) => q.k === k).length;
      // the tiers of this part: a chip each (basic, good, best), filled up to the one fitted
      const LV = U.levels, nT = LV.length, alt = altOf(k, lv), tierWord = (n) => (nT > 1 ? TIER_WORDS[nT === 2 && n === 1 ? 2 : n] : '');
      const chips = nT > 1 ? `<div class="twy-tiers" role="list" aria-label="${esc(U.name)}: ${alt ? 'a rare find fitted' : lv ? `${tierWord(lv - 1).toLowerCase()} fitted` : 'not fitted'}">${LV.map((Lv, n) => `<span role="listitem" class="${n < lv ? 'on' : n === lv && !Lv.rare ? 'next' : ''}" title="${esc(Lv.name)}, ${Lv.rare ? 'not for sale' : `${Lv.price.toLocaleString('en-US')} coins`}">${tierWord(n)}</span>`).join('')}</div>` : '';
      h += `<div class="twy-card${lv ? ' here' : ''}"><div class="twy-cardhead">${slotPic(kind)}<div><b>${esc(U.name)}</b><small><span class="twy-kind">${SLOT_NAMES[kind]} slot</span> ${lv ? `${esc(levelOf(k, lv).name)} fitted` : 'Not fitted'}</small></div>
        ${nx ? buyBtn({ act: 'up', k }, nx.price, `up:${k}`, full) : `<div class="twy-tag">${nT > 1 ? 'Best fitted' : 'Fitted'}</div>`}</div>
        ${chips}<p>${esc(keyText(U.does))}${alt ? `<br><span class="twy-stored">${esc(levelOf(k, lv).name)}, a rare find: ${esc(keyText(levelOf(k, lv).text))}</span>` : ''}${nx ? `<br><span>Next${nT > 1 ? ` (${tierWord(lv).toLowerCase()})` : ''}: ${esc(nx.name.toLowerCase())}. ${esc(keyText(nx.text))}</span>` : ''}${full ? `<br><span class="twy-bad">No free ${kind} slot on this boat.</span>` : ''}${stored ? `<br><span class="twy-stored">You have ${stored === 1 ? 'one' : stored} in storage: fit ${stored === 1 ? 'it' : 'them'} from the Fitting tab for the labour fee only.</span>` : ''}</p></div>`;
    }
    return h + '</div>';
  }
  /** The slots of one boat: a row per kind with a pip for each slot (filled = used) and the count in words. */
  function slotMeter(t) {
    const u = slotUse(Y, t);
    return `<div class="twy-slots" role="list" aria-label="Slots on the ${esc(boatName(t))}">${SLOT_KINDS.map((kd) => { const q = u[kd], free = q.shown - q.used;   // (B2-08: the slots parts can fill)
      return `<div class="twy-slot${free > 0 ? '' : ' full'}" role="listitem" aria-label="${SLOT_NAMES[kd]}: ${q.used} of ${q.shown} used, ${free} free"><span>${SLOT_NAMES[kd]}</span><span class="pips" aria-hidden="true">${Array.from({ length: q.shown }, (_, n) => `<i${n < q.used ? ' class="on"' : ''}></i>`).join('')}</span><small>${q.used} of ${q.shown} used</small></div>`; }).join('')}</div>`;
  }
  /** One part with a destination list and a Move or Fit button. from: a tier index or 'store'. */
  function partRow(k, lv, from) {
    const U = UPGRADES[k], kind = KIND_OF[k], sel = `${from}-${k}-${lv}`;
    const dests = [];
    if (from !== 'store') dests.push(['store', 'Storage, free']);
    for (const t of Y.owned) { if (t === from) continue; const why = fitProblem(Y, t, k, lv); dests.push([t, `${TIERS[t].name}${Y.fleet[t].name ? ` ${Y.fleet[t].name}` : ''}, ${why ? (!partFits(t, k) ? 'too small for it' : Y.fleet[t].up[k] ? 'has as good' : `no free ${kind} slot`) : `${partLabour(k, lv)} coins`}`, !!why]); }
    const first = dests.findIndex((d) => !d[2]);
    const opts = dests.map((d, n) => `<option value="${d[0]}"${d[2] ? ' disabled' : ''}${n === first ? ' selected' : ''}>${esc(d[1])}</option>`).join('');
    return `<div class="twy-part"><div class="nm"><b>${esc(levelOf(k, lv).name)}</b><small>${SLOT_NAMES[kind]} slot, ${esc(U.name.toLowerCase())}${altOf(k, lv) ? ', a rare find' : ''}</small></div>
      <select data-sel="${sel}" aria-label="Move ${esc(levelOf(k, lv).name.toLowerCase())} to" data-key="sel-${sel}">${opts}</select>
      <button data-act="move" data-k="${k}" data-from="${from}" data-lv="${lv}" data-sel="${sel}" data-key="mv-${sel}"${first < 0 ? ' disabled' : ''}>${from === 'store' ? 'Fit' : 'Move'}</button></div>`;
  }
  function renderFitting() {
    let h = `<p class="twy-lead">Move parts between your boats. Taking a part off is free and puts it in storage; fitting it to a boat costs a small labour fee (25 coins and 4% of what the part cost). A part you paid for is never lost.</p><div class="twy-cards">`;
    const order = [Y.tier, ...Y.owned.filter((t) => t !== Y.tier)];
    for (const t of order) {
      const b = Y.fleet[t], keys = UP_KEYS.filter((k) => b.up[k] > 0);
      h += `<div class="twy-card${t === Y.tier ? ' here' : ''}"><div class="twy-cardhead"><div><b>${esc(TIERS[t].name)}${b.name ? ` <em>${esc(b.name)}</em>` : ''}</b><small>${keys.length} ${keys.length === 1 ? 'part' : 'parts'} fitted</small></div>${t === Y.tier ? '<div class="twy-tag">Your boat</div>' : ''}</div>
        ${slotMeter(t)}${keys.length ? keys.map((k) => partRow(k, b.up[k], t)).join('') : '<p>Nothing fitted.</p>'}</div>`;
    }
    h += `<div class="twy-card"><div class="twy-cardhead"><div><b>Storage</b><small>${Y.store.length} ${Y.store.length === 1 ? 'part' : 'parts'} waiting</small></div></div>`;
    h += Y.store.length ? Y.store.map((q) => partRow(q.k, q.lv, 'store')).join('') : '<p>Nothing in storage. Parts you take off, and parts from a boat you sell, wait here.</p>';
    h += '</div>'; for (const p of yardPanels) if (p.tab === 'fitting') h += p.render(panelCtx);
    return h + '</div>';
  }
  function renderPaint() {
    let h = `<p class="twy-lead">Paint, cloth and flags change how she looks, not how she sails. You pay for a colour or a cloth once: it is yours for the whole fleet, so any of your boats can wear it, and you can switch back for free.</p>
      <div class="twy-card"><div class="twy-cardhead"><div><b>Her name</b><small>Shown on the transom. Up to 16 letters.</small></div>
      <input class="twy-nameinput" type="text" maxlength="16" value="${esc(Y.name || SHIP_NAME)}" aria-label="Boat name" data-key="name"><button data-act="rename" data-key="rename">Rename</button></div></div><div class="twy-cards">`;
    h = h.replace(/<div class="twy-cards">$/, '');
    const builtCol = { hull: SHIP_C.hull, stripe: SHIP_C.stripe, bottom: SHIP_C.bottom, boot: SHIP_C.boot, ...paintOf(Y.tier), sail: SHIP_C.main, flag: SHIP_C.stripe, rope: SHIP_C.rope };   // (her own paint: hulls.js)
    const sheath = Y.up.copper | 0;
    // why a choice does not show right now (it is kept, and shows again when the cause goes)
    const hidden = { hull: (Y.look.finish | 0) ? 'Hidden while the topsides are varnished: choose Painted above to show it.' : '',
      bottom: sheath ? `Hidden under the ${levelOf('copper', sheath).name.toLowerCase()}: the metal shows instead.` : '' };
    const hint = { finish: 'Paint, or the wood itself under varnish.', cloth: 'What the sails are made of. Every sail changes.', sail: 'A dye over the cloth you chose.', rope: 'Sheets, falls and the coils on deck.', boot: 'The band at the waterline.' };
    for (const [title, keys] of LOOK_GROUPS) {
      h += `<h3 class="twy-group">${title}</h3><div class="twy-cards">`;
      for (const k of keys) {
        const Lk = LOOKS[k], cur = Y.look[k] | 0;
        h += `<div class="twy-card"><div class="twy-cardhead"><div><b>${esc(Lk.name)}</b><small>${hint[k] ? `${hint[k]} ` : ''}${Lk.price} coins for a new one. Press a colour to see it on the boat first.</small></div></div><div class="twy-swatches">`;
        Lk.opts.forEach(([name, v, sw], i) => {
          const owned = i === 0 || (Y.paid[k] || []).includes(i), col = sw || (typeof v === 'string' ? v : i === 0 ? builtCol[k] : null);
          h += `<button class="twy-sw${i === cur ? ' on' : ''}" data-act="look" data-k="${k}" data-i="${i}" data-key="l${k}${i}" aria-pressed="${i === cur}">${col ? `<i style="background:${col}"></i>` : ''}${esc(name)}${owned ? '' : `<small>${Lk.price}</small>`}</button>`;
        });
        const tr = lookPreview && lookPreview.k === k ? lookPreview.i : -1;
        h += `</div>${tr > 0 ? `<div class="twy-try"><span>On the boat now: ${esc(Lk.opts[tr][0].toLowerCase())}.</span>${buyBtn({ act: 'look', k, i: tr }, Lk.price, `look:${k}:${tr}`)}<button data-act="unlook" data-key="lback${k}">Put it back</button></div>` : ''}${hidden[k] ? `<p class="twy-hidden">${esc(hidden[k])}</p>` : ''}</div>`;
      }
      h += '</div>';
    }
    for (const p of lookPanels) h += p.render(panelCtx);
    return h;
  }
  /** Another boat was picked: her card alone is drawn again (the list keeps its pictures). */
  function repick() {
    const t = el('div', ''), old = panel.querySelector('.twy-detail'); t.innerHTML = renderBoats(); if (!old) return render(true);
    old.replaceWith(t.querySelector('.twy-detail'));
    for (const b of panel.querySelectorAll('.twy-pick')) { const on = b.dataset.i === String(sel ?? Y.tier); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
  }
  function render(fresh = false) {   // fresh: another boat was picked, so her card starts at its top
    const focusKey = document.activeElement?.dataset?.key, sel = document.activeElement?.tagName === 'INPUT' ? document.activeElement.value : null;
    const tops = ['.twy-body', '.twy-list', fresh ? null : '.twy-detail'].filter(Boolean).map((q) => [q, panel.querySelector(q)?.scrollTop ?? 0]);
    const tabs = [['boats', 'Boats'], ['upgrades', 'Upgrades'], ['fitting', 'Fitting'], ['paint', 'Paint<span class="wide"> and flags</span>']];
    const b = blocked(); root.classList.toggle('side', !!view && inView());
    panel.innerHTML = `<div class="twy-head"><div><b>${place && place.yard && place.name ? esc(place.name.replace(/^the /, 'The ')) : 'Shipyard'}</b><span>${esc(TIERS[Y.tier].name)}${Y.name ? `, ${esc(Y.name)}` : ''}</span></div>
      <div class="twy-money">${state.g.money.toLocaleString('en-US')} coins</div><button class="twy-x" data-act="close" aria-label="Close" data-key="x">Esc</button></div>
      <div class="twy-tabs" role="tablist">${tabs.map(([k, n], i) => `<button role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}" data-key="tab-${k}"><kbd>${i + 1}</kbd>${n}</button>`).join('')}</div>
      ${b ? `<div class="twy-note bad" role="status">${esc(b)}</div>` : ''}
      <div class="twy-body${tab === 'boats' ? ' split' : ''}">${tab === 'boats' ? renderBoats() : tab === 'upgrades' ? renderUpgrades() : tab === 'fitting' ? renderFitting() : renderPaint()}</div>
      ${note ? `<div class="twy-note${noteBad ? ' bad' : ''}" role="status">${esc(note)}</div>` : ''}`;
    purse.show(panel.querySelector('.twy-money'), state.g.money);
    for (const [q, y] of tops) { const e = y && panel.querySelector(q); if (e) e.scrollTop = y; }
    if (focusKey) { const f = panel.querySelector(`[data-key="${CSS.escape(focusKey)}"]`); if (f) { f.focus({ preventScroll: true }); if (sel !== null && f.tagName === 'INPUT') f.value = sel; } }
  }

  const api = {
    update, open, close, place: (dt) => { if (view) view.place(dt); }, get isOpen() { return isOpen; },
    show(id) { if (isOpen && id !== tab) { tab = id; render(); panel.querySelector('button.on')?.focus({ preventScroll: true }); } },   // (firsthour.js: open at the gifts)
    get record() { return Y; }, get shown() { return S; }, get plan() { return plan; }, get pilot() { return pilot; }, bench,
    spec: () => specOf(S, S === Y ? cloth() : (S.cloth | 0)),
    wire: () => encodeYard(Y, cloth()),
    /** Draw another boat for a while (null = back to mine). Tests and previews; update() does the co-op one itself. */
    /** shipsboat.js: sail the ship's boat (a yard record: { tier, up, look }) instead of my ship, or null to be back aboard her.
     *  My record (Y) does not change: the ship is still the boat I own, and the shipyard refuses work while the boat is out. */
    useTender(rec) { tender = rec ? cleanYard(rec) : null; update(0, clockT); },
    get tender() { return tender; },
    /** My own ship as she is drawn when she is mine (for a model of her other than the player's boat: shipsboat.js). */
    ownSpec: () => specOf(Y, cloth()),
    preview(rec) { forced = rec ? Object.assign(cleanYard(rec), { cloth: rec.cloth | 0 }) : null; update(0, clockT); },
    buyTier, buyUp, movePart, sellBoat, wear, addWear, repair, buyKit, useKit, setLook, rename,
    get onPlatform() { return onPlatform(); },
    slots: (tier = Y.tier) => slotUse(Y, tier), selectSail, toggleVane, fireSignal, sleepAboard,
    /** Salvage hook (wrecks.js): can the crane bring kg aboard right now? { ok, text }. */
    craneLift(kg = 0) {
      const derrick = TIERS[Y.tier].derrickKg || 0;   // (the junk's derrick is a crane without the part)
      if ((!Y.up.crane && !derrick) || S !== Y) return { ok: false, text: 'No salvage crane aboard. The shipyard fits one.' };
      const max = derrick || craneKgFor(Y.tier);
      if (kg > max) return { ok: false, text: `Too heavy for the crane: it lifts ${Math.round(max)} kg and this is ${Math.round(kg)} kg.` };
      if (boat.anchorState !== 'set') return { ok: false, text: 'Anchor over the wreck first (X): the crane needs a steady boat.' };
      return { ok: true, text: `The crane lifts ${Math.round(kg)} kg aboard.` };
    },
    get hasCrane() { return (!!Y.up.crane || !!TIERS[Y.tier].derrickKg) && S === Y; }, craneMaxKg: () => TIERS[Y.tier].derrickKg || (Y.up.crane ? craneKgFor(Y.tier) : 0),
    debug: { hud, flares, lines, lookout, get linesReady() { return { fishing: !!FM, sealife: !!SL, log: !!log, mine: S === Y, aboard: aboard(), rods: Y.up.rods | 0 }; }, get refitted() { return refitted; }, press: (a, d = {}) => act(a, d), get ahead() { return ahead; }, get held() { return !!held; } },
  };
  // ?yard=<tier>[full] draws that boat without buying it (tests, the frame budget): ?yard=3full is the classic three-master with everything; a boat's id works as well as her number (?yard=junkfull).
  try {
    const q = new URLSearchParams(location.search).get('yard');
    if (q) { const qn = /^\d/.test(q) ? parseInt(q, 10) || 0 : Math.max(0, TIERS.findIndex((T) => q === T.id || q === T.id + 'full')), all = {}, qt = clamp(qn, 0, TIERS.length - 1);
      if (q.includes('full')) for (const k of UP_KEYS) if (partFits(qt, k)) all[k] = UPGRADES[k].levels.length;
      forced = Object.assign(cleanYard({ tier: qn, up: all, look: q.includes('full') ? { figure: 1, pattern: 2, finish: 1, cloth: 1, rope: 1, boot: 1 } : {} }), { cloth: q.includes('full') ? 3 : 0 }); }
  } catch (e) { /* no URL here */ }
  update(0, 0);
  current = api;
  return api;
}

// ───────────────────────────── helpers ─────────────────────────────
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function el(tag, cls) { const e = document.createElement(tag); e.className = cls; return e; }
function makeGlowTexture() {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'); if (!g) return null;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,220,200,0.8)'); gr.addColorStop(1, 'rgba(255,120,80,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}
// The shipwright's bench: a signboard on a post and a half-model of a hull on a stand. One mesh.
function buildBench(scene, x, y, z) {
  const geos = [], cols = [], c = new THREE.Color();
  const add = (g, color, px, py, pz, ry = 0, rz = 0) => { g.rotateZ(rz); g.rotateY(ry); g.translate(px, py, pz); const n = (g.index ? g.toNonIndexed() : g); geos.push(n); c.set(color); cols.push([c.r, c.g, c.b, n.attributes.position.count]); };
  for (const sz of [1, -1]) add(new THREE.BoxGeometry(0.1, 2.36, 0.1), '#6b4a2e', 0.02, 1.18, sz * 0.72);
  add(new THREE.BoxGeometry(0.06, 0.5, 1.3), '#e9dcc4', 0.02, 2.0, 0);
  add(new THREE.BoxGeometry(0.07, 0.07, 1.36), '#6b4a2e', 0.02, 2.27, 0); add(new THREE.BoxGeometry(0.07, 0.07, 1.36), '#6b4a2e', 0.02, 1.73, 0);
  add(new THREE.BoxGeometry(0.5, 0.06, 1.2), '#8a6238', 0.3, 0.86, 0); add(new THREE.BoxGeometry(0.08, 0.86, 0.08), '#6b4a2e', 0.48, 0.43, 0.5); add(new THREE.BoxGeometry(0.08, 0.86, 0.08), '#6b4a2e', 0.48, 0.43, -0.5);
  { const g = new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); g.scale(0.26, 0.3, 1); add(g, '#fbf3e4', 0.3, 1.06, 0); }
  add(new THREE.BoxGeometry(0.02, 0.03, 0.95), '#e8553d', 0.3, 1.075, 0); add(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 5), '#6b4a2e', 0.3, 1.3, 0.1);
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0.42, 0, 0, 0, -0.32, 0, 0, 0, 0, 0, -0.32, 0, 0.42, 0], 3)); g.computeVertexNormals(); add(g, '#fffaf0', 0.3, 1.1, 0.09); }
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), K = new Float32Array(n * 3);
  let o = 0;
  geos.forEach((g, i) => { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); for (let k = 0; k < cols[i][3]; k++) K.set(cols[i].slice(0, 3), (o + k) * 3); o += cols[i][3]; g.dispose(); });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.BufferAttribute(K, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ vertexColors: true, side: THREE.DoubleSide })); mesh.name = 'shipyard-bench';
  mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
  // the word on the board
  if (typeof document !== 'undefined') {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 192; const g = cv.getContext('2d');
    if (g) { g.fillStyle = '#e9dcc4'; g.fillRect(0, 0, 512, 192); g.fillStyle = '#3b2a1a'; g.font = '700 96px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Shipyard', 256, 100, 480);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      for (const s of [1, -1]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.46), new THREE.MeshBasicMaterial({ map: tex })); pl.position.set(x + 0.02 + s * 0.032, y + 2.0, z); pl.rotation.y = s * Math.PI / 2; pl.name = 'shipyard-sign'; scene.add(pl); } }
  }
  return mesh;
}
function injectCss() {
  if (typeof document === 'undefined' || document.getElementById('twy-css')) return;
  const s = document.createElement('style'); s.id = 'twy-css';
  s.textContent = UI_SCALE_CSS + `
.twy-root{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;background:rgba(3,14,22,.35);color:#eaf7ff;
  font:calc(15 * var(--ui-px))/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  padding:max(calc(12 * var(--ui-px)),env(safe-area-inset-top)) max(calc(12 * var(--ui-px)),env(safe-area-inset-right)) max(calc(12 * var(--ui-px)),env(safe-area-inset-bottom)) max(calc(12 * var(--ui-px)),env(safe-area-inset-left))}
.twy-panel{box-sizing:border-box;width:min(54em,100%);max-height:min(46em,100%);display:flex;flex-direction:column;background:rgba(8,30,46,.93);border:1px solid rgba(190,230,255,.2);border-radius:.75em;box-shadow:0 .8em 3em rgba(0,0,0,.5);overflow:hidden;backdrop-filter:blur(6px)}
.twy-head{display:flex;align-items:center;gap:1em;padding:.8em 1em;border-bottom:1px solid rgba(190,230,255,.12)}
.twy-head>div:first-child{flex:1}.twy-head b{font-size:1.2em}.twy-head span{margin-left:.8em;color:#a9cbe0;font-size:.92em}
.twy-money{color:#ffd27a;font-weight:600;font-size:1.1em}
.twy-panel button{font:inherit;color:#eaf7ff;background:rgba(190,230,255,.12);border:1px solid rgba(190,230,255,.22);border-radius:.55em;padding:.4em .85em;cursor:pointer}
.twy-panel button:hover{background:rgba(190,230,255,.22)}.twy-panel button:focus-visible{outline:.15em solid #ffd27a;outline-offset:.08em}
.twy-panel button.go{background:#ffd27a;border-color:#ffd27a;color:#2a1c00;font-weight:600}.twy-panel button.go:hover{background:#ffe19c}
.twy-x{font-size:.88em!important;color:#a9cbe0!important}
.twy-tabs{display:flex;gap:.4em;padding:.7em 1em 0}.twy-tabs button{border-radius:.55em .55em 0 0;border-bottom:none;background:transparent}
.twy-tabs button.on{background:rgba(255,210,122,.18);color:#ffd27a;border-color:rgba(255,210,122,.4)}
.twy-tabs kbd,.twy-chip kbd{font:inherit;font-size:.82em;background:rgba(255,255,255,.14);border-radius:.3em;padding:0 .4em;margin-right:.45em;color:#eaf7ff}
.twy-head,.twy-tabs,.twy-note{flex:none}
.twy-body{padding:.9em 1em;overflow-y:auto;overflow-x:hidden;flex:1 1 auto;min-height:0;overscroll-behavior:contain;border-top:1px solid rgba(190,230,255,.12)}
.twy-lead{margin:0 0 .8em;color:#c9e0ee}.twy-lead b{color:#eaf7ff}
.twy-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.7em}
@media (max-width:760px){.twy-cards{grid-template-columns:1fr}}
.twy-card{padding:.7em .8em;border-radius:.6em;background:rgba(190,230,255,.07)}
.twy-card.here{box-shadow:inset 0 0 0 1px rgba(156,240,180,.45);background:rgba(156,240,180,.07)}
.twy-body.split{display:grid;grid-template-columns:minmax(12.5em,17em) minmax(0,1fr);gap:.8em;overflow:hidden;padding-right:.4em}
.twy-list,.twy-detail{overflow-y:auto;overflow-x:hidden;min-height:0;overscroll-behavior:contain;padding:.15em .5em .15em .15em}
.twy-list{display:flex;flex-direction:column;gap:.35em}.twy-list h3{margin:.6em 0 .1em;font-size:.88em;font-weight:600;color:#a9cbe0}.twy-list p{margin:.6em .2em;color:#a9cbe0;font-size:.86em}
.twy-panel button.twy-pick{flex:none;display:flex;align-items:center;gap:.6em;padding:.3em .5em .3em .3em;text-align:left;background:rgba(190,230,255,.06);border-color:transparent}
.twy-panel button.twy-pick:hover{background:rgba(190,230,255,.16)}.twy-panel button.twy-pick.on{background:rgba(255,210,122,.16);border-color:rgba(255,210,122,.55)}
.twy-pick .sh-boat{flex:none;width:5.6em;margin:0;border-radius:.35em}.twy-pick>span{min-width:0}.twy-pick b{display:block;font-weight:600;line-height:1.2}
.twy-pick small{font-size:.86em;color:#a9cbe0}.twy-pick .mine{color:#9cf0b4}.twy-pick .can{color:#ffd27a}
.twy-one>.sh-boat{margin:0 0 .7em}.twy-one .twy-cardhead b{font-size:1.25em}.twy-detail>.twy-card+.twy-card{margin-top:.7em}
.twy-kits{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:.4em .7em;margin:.5em 0;font-size:.94em;color:#c9e0ee}.twy-kits>span{flex:1 1 100%}
.twy-card p{margin:.45em 0 0;color:#c9e0ee;font-size:.94em}.twy-card p span{color:#a9cbe0}
.twy-cardhead{display:flex;align-items:center;gap:.7em}.twy-cardhead>div:first-child,.twy-cardhead>.sh-pic+div{flex:1;min-width:0}
.twy-cardhead b{display:block;font-size:1.05em}.twy-cardhead small{color:#a9cbe0;font-size:.86em}
.twy-try{display:flex;flex-wrap:wrap;align-items:center;gap:.4em .7em;margin-top:.55em;padding:.45em .6em;border-radius:.5em;background:rgba(255,210,122,.12);color:#ffe7ad}.twy-try>span{flex:1 1 10em}
.twy-price{color:#ffd27a;font-weight:600;text-align:right;white-space:nowrap}.twy-price small{color:#a9cbe0;font-weight:400}.twy-price.dim{color:#a9cbe0}
.twy-tag{color:#9cf0b4;font-size:.9em;white-space:nowrap}
.twy-stats{width:100%;border-collapse:collapse;margin-top:.55em;font-size:.9em}
.twy-stats th{text-align:left;font-weight:400;color:#a9cbe0;padding:.14em .5em .14em 0}.twy-stats td{text-align:right;padding:.14em 0 .14em .6em;white-space:nowrap}
.twy-stats tr.hd td{color:#a9cbe0;font-size:.9em}.twy-stats td.up,.twy-card .up{color:#9cf0b4}.twy-stats td.down{color:#ffb9a3}.twy-stats td.same,.twy-stats td.now{color:#a9cbe0}
.twy-stats td.gauge{width:32%;padding:0 0 0 .6em}.gauge i{position:relative;display:block;height:.5em;border-radius:.25em;background:rgba(0,0,0,.3)}.gauge b{display:block;height:100%;border-radius:inherit;background:#a9cbe0}.gauge .up b{background:#9cf0b4}.gauge .down b{background:#ffb9a3}
.gauge u{position:absolute;top:-.15em;bottom:-.15em;width:.16em;margin-left:-.08em;border-radius:.1em;background:#ffd27a}
.twy-swatches{display:flex;flex-wrap:wrap;gap:.4em;margin-top:.55em}
.twy-sw{display:inline-flex;align-items:center;gap:.45em}.twy-sw i{display:inline-block;width:1.05em;height:1.05em;border-radius:50%;border:1px solid rgba(255,255,255,.5)}
.twy-sw small{color:#ffd27a}.twy-panel button.twy-sw.on{box-shadow:inset 0 0 0 .12em #9cf0b4;background:rgba(156,240,180,.14)}
.twy-nameinput{font:inherit;color:#eaf7ff;background:rgba(0,0,0,.25);border:1px solid rgba(190,230,255,.3);border-radius:.5em;padding:.4em .6em;width:11em}
.twy-nameinput:focus-visible{outline:.15em solid #ffd27a}
.twy-note{margin:0 1em .8em;padding:.5em .75em;border-radius:.5em;background:rgba(156,240,180,.14);color:#c9f7d6}.twy-note.bad{background:rgba(255,140,110,.16);color:#ffcbbb;margin-top:.7em}
.twy-card b em{font-style:normal;color:#ffd27a;font-weight:500;margin-left:.3em}
.twy-btns{display:flex;flex-wrap:wrap;gap:.4em;justify-content:flex-end}.twy-btns button small{color:#ffd27a;margin-left:.2em}
.twy-wide{grid-column:1/-1}.twy-wide .twy-cardhead{flex-wrap:wrap}.twy-wide .twy-cardhead>div:first-child{flex:1 1 15em}
.twy-wear{display:flex;flex-wrap:wrap;align-items:center;gap:.4em .9em;margin:.35em 0 .1em}.twy-wear .w{display:flex;align-items:center;gap:.4em;flex:1 1 7em;min-width:0}
.twy-wear .w span{font-size:.86em;color:#a9cbe0;min-width:2.6em}.twy-wear .w small{color:#a9cbe0;min-width:1.6em;text-align:right}
.twy-wear .bar{flex:1;height:.55em;border-radius:.3em;background:rgba(0,0,0,.3);overflow:hidden;display:block}.twy-wear .bar b{display:block;height:100%;background:#9cf0b4}.twy-wear .bar b.hi{background:#ffb27a}
.twy-wear button small{color:#ffd27a;margin-left:.2em}
.twy-slotline{font-size:.88em!important;color:#a9cbe0!important}
.twy-tiers{display:flex;gap:.3em;margin:.5em 0 0}.twy-tiers span{flex:0 0 auto;padding:.05em .6em;border-radius:.5em;border:1px solid rgba(190,230,255,.28);color:#9db8c8;font-size:.86em}
.twy-tiers span.on{background:rgba(156,240,180,.16);border-color:#9cf0b4;color:#dff7e6}.twy-tiers span.next{border-color:#ffd27a;color:#ffd27a}
.twy-group{margin:1.1em 0 .5em;font-size:1.02em;font-weight:600;color:#eaf7ff}.twy-hidden{margin:.5em 0 0;color:#ffd27a;font-size:.92em}
.twy-kind{display:inline-block;margin-right:.4em;padding:0 .45em;border-radius:.4em;background:rgba(190,230,255,.14);color:#c9e0ee;font-size:.92em}
.twy-bad{color:#ffb9a3!important}.twy-stored{color:#9cf0b4!important}
.twy-slots{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:.45em;margin:.1em 0 .9em}
.twy-card .twy-slots{grid-template-columns:repeat(5,minmax(0,1fr));margin:.6em 0 .5em;gap:.3em}
.twy-slot{display:flex;flex-direction:column;gap:.15em;padding:.4em .5em;border-radius:.5em;background:rgba(0,0,0,.2);min-width:0}
.twy-slot>span:first-child{font-size:.88em;color:#eaf7ff}.twy-slot small{color:#a9cbe0;font-size:.8em;line-height:1.2}
.twy-slot .pips{display:flex;flex-wrap:wrap;gap:.2em}.twy-slot .pips i{width:.7em;height:.7em;border-radius:50%;border:1px solid rgba(190,230,255,.6);display:block}
.twy-slot .pips i.on{background:#9cf0b4;border-color:#9cf0b4}.twy-slot.full .pips i.on{background:#ffd27a;border-color:#ffd27a}.twy-slot.full small{color:#ffd27a}
@media (max-width:760px){.twy-slots,.twy-card .twy-slots{grid-template-columns:repeat(3,minmax(0,1fr))}}
.twy-rare{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:1.4em}   /* the rare parts list in two columns, so the card is shorter than the list it scrolls in */
@media (max-width:760px){.twy-rare{grid-template-columns:1fr}}
.twy-part{display:flex;flex-wrap:wrap;align-items:center;gap:.45em .6em;padding:.45em 0;border-top:1px solid rgba(190,230,255,.1)}
.twy-part .nm{flex:1 1 9em;min-width:0}.twy-part .nm b{display:block;font-size:.95em}.twy-part .nm small{color:#a9cbe0;font-size:.82em}
.twy-part select{font:inherit;font-size:.9em;color:#eaf7ff;background:rgba(0,0,0,.3);border:1px solid rgba(190,230,255,.3);border-radius:.5em;padding:.3em .4em;max-width:100%;flex:1 1 10em;min-width:0}
.twy-part select:focus-visible{outline:.15em solid #ffd27a}.twy-part select option{background:#0a2236;color:#eaf7ff}
.twy-panel button:disabled{opacity:.45;cursor:default}
@media (max-width:620px){.twy-body.split{grid-template-columns:minmax(0,1fr) minmax(0,1.6fr);gap:.4em}.twy-pick .sh-boat{display:none}}
@media (max-width:520px){.twy-tabs{gap:.25em;padding-left:.6em;padding-right:.6em}.twy-tabs button{padding:.4em .55em}.twy-tabs kbd{display:none}.twy-tabs .wide{display:none}}
.twy-hud{position:fixed;right:max(16px,env(safe-area-inset-right));top:calc(192px + env(safe-area-inset-top,0px));z-index:9;display:flex;flex-direction:column;align-items:flex-end;gap:.5em;pointer-events:none;
  font:clamp(12.5px,calc(.55vmin + 7px),26px)/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eaf7ff}
.twy-chip{background:rgba(8,30,46,.72);border-radius:.7em;padding:.5em .75em;max-width:24em;backdrop-filter:blur(4px);color:#c9e0ee;text-align:right}.twy-chip b{color:#eaf7ff}
.twy-look{color:#ffe7ad}
.twy-sonar{background:rgba(8,30,46,.72);border-radius:.7em;padding:.5em;width:15em;backdrop-filter:blur(4px)}
.twy-sonar canvas{display:block;width:100%;height:6.2em;border-radius:.4em}
.twy-depth{display:flex;align-items:baseline;gap:.5em;margin-top:.3em}.twy-depth b{font-size:1.25em}.twy-depth span{color:#a9cbe0;font-size:.88em}
${YARD_VIEW_CSS}.twy-fish{color:#ffe7ad;font-size:.88em}.twy-fish:empty{display:none}
`;
  document.head.appendChild(s); ensureShopCss();
}

// Tidewright activities (Phase 6, agent "world"): things to do in the world.
//
//   const act = createActivities({ state, world, weather, boat, player, schools, ocean, market, view })
//   act.update(dt, t, focus)      once per frame, after the animals; all time comes from the game clock (state.g.day, state.g.time)
//   act.status()                  what is going on, for tests and the journal
//   state.g.activities            everything saved (see defaults()); old saves load with the defaults
//
// This file has no three.js: the rules and the save live here and run in node (tests/world/activities-rules.mjs). What you
// see (pot and buoy, finds on the sand, floating logs, the bird on the rail, the beach fire) is drawn by activities-view.js,
// which createActivities drives through `view` (optional: without it everything still works, nothing is drawn).
//
//   1. Crab and lobster pots   2. Beachcombing   3. Floating logs and debris   4. Fish frenzies   5. Tired seabirds
//   6. Shaking trees           7. Campfire nights
// Every number you might want to tune is in TUNE below. Prices of finds are in FINDS (coins) and reach the market through
// FIND_PRICES (catch.js adds them to LOOT_PRICES). Text of finds and stories is from docs/drafts/campfire-beachcombing.md.
import SPECIES_DATA, { FAR_CORAL, NORTH, speciesSet } from './species/index.js';
import CRITTER_DATA from './critters-species.js';   // Phase 14: the red king crab is a pot animal of the north
import { islands as regionIslands, zoneAt, islandNear, warmWater, life as regionLife, REGION } from './region.js';   // Phase 11 (2.5): the current region's layout (the atlas itself at home)
import { DAY_SECONDS } from './state.js';
import { potMaxOf } from './home-perks.js';   // the net loft on the Key: more pots than TUNE.potMax
import { FX as SKILL_FX } from './skills.js';   // agent char: the spotting skill sees debris and frenzies from further off
import { turns } from './reward-turns.js';
import { guided, noteHeld } from './hour-flag.js';   // the guided first hour holds random events (firsthour.js)
import { coopHub } from './coophome.js';           // coophome: the sleep vote
import { potPlace } from './one-save.js';
import { HAUL, newHaul, stepHaul, railAt } from './pothaul.js';   // hauling a pot by hand
import { sfx } from './sfx.js';
import { SHARED } from './shared.js';
import { rumble } from './rumble.js';
import { held } from './controls-settings.js';
import { ORIGIN, onShift } from './origin.js';     // the moving origin (PHASE11.md): debris is hashed by global place
import { isPlainPrompt } from './prompts.js';   // the one list of plain prompts (Phase 14)
import { goodPic } from './shop-pics.js';   // a small picture for each thing on sale

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const hyp = Math.hypot;
export function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function hash3(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16; return (h >>> 0) / 4294967296;
}

// ---------------------------------------------------------------------------------------------
// TUNE: every number of this module in one place (the economy agent can change them here)
// ---------------------------------------------------------------------------------------------
export const TUNE = {
  // 1. pots
  potPrice: 60,            // coins for one pot at the market's Shore tab
  potStart: 1,             // pots you own in a new game
  potMax: 4,               // pots you may own, and so set, at once
  potDepth: [1.5, 40],     // m of water a pot may be set in (the buoy line is about 1.3 x the depth; the flats are 1 to 4 m deep)
  potSpacing: 12,          // m between two of your pots
  potReach: 7,             // m from the boat a buoy can be hauled
  potSoak: 0.5,            // game days a pot must soak before it can be checked, and it must also be a new day
  potDaysCap: 2,           // days that add to the catch
  potPerDay: 0.8,          // animals per soaked day, on average
  potCatchMax: 5,          // animals in one pot
  potEmpty: 0.1,           // chance a pot comes up empty
  potSlope: 0.45,          // steepest bottom a pot sits on (rise over run)
  // 2. beachcombing
  stormOn: 0.55, stormOff: 0.2,       // weather.at(island).sigma: above stormOn is a storm, below stormOff it is over
  stormCheck: 2,           // s between looks at the weather of each island
  findsBase: 3,            // finds on a beach that has had no storm in your game
  findsStorm: [6, 12],     // finds after a storm: from + power * (to - from)
  findHeight: [0.45, 1.25],// m above the sea: the wrack line (shore.js draws its wrack line at about 0.75)
  findAtFeet: 0.6,         // m: a find this near comes before any other prompt
  findReach: 1.7,          // m to pick one up
  findNear: 220,           // m: finds are placed for an island once you are this close to its coast
  rareStorm: 2.2,          // a big storm makes rare finds this much likelier
  pocketMax: 40,           // commons in the pocket in all
  // 3. debris
  debrisCell: 420, debrisChance: 0.34, debrisMinDepth: 25, debrisMinCoast: 300, debrisSee: 160, debrisKinds: { small: 0.6, mahi: 0.28, turtle: 0.12 },
  // 4. frenzies
  frenzyBoil: 0.6, frenzySee: 1100, frenzyJoin: 55,
  // 5. seabirds
  birdSea: 450,            // m from land at least
  birdChancePerHour: 0.5,  // chance a tired bird comes in each game hour at sea (more in wind), 0 in calm and short of 1 knot
  birdWind: 8,             // m/s of wind that tires them
  birdStay: [0.25, 0.9],   // game hours it rides along (it leaves at once when you come close or go below)
  birdScare: 1.7,          // m: you walk this close and it flies
  // 6. trees
  palmReach: 2.4, palmRefresh: 3, palmCoconuts: [1, 3], palmGreen: 0.25,
  // 7. campfire
  fireMeal: 30,            // survival food points for a fish cooked on a stick at a fire (cooking.js COOK.fill.small)
  fireWood: 2, fireHours: 6, fireReach: 3.6, fireRain: 0.5, sleepStorm: 0.55, fireSite: 12, fireAhead: 1.3,   // fireAhead: m in front of you the fire is laid
  // coins
  coconut: 3, greenCoconut: 2,
};

// Prices of everything found (catch.js adds these to LOOT_PRICES, so the market's Sell tab and price list know them)
export const FIND_PRICES = {};

// ---------------------------------------------------------------------------------------------
// The save: state.g.activities
// ---------------------------------------------------------------------------------------------
export function defaults() {
  return { v: 1, pots: [], potsOwned: TUNE.potStart, potSeq: 1, stats: { potCatch: 0, hauls: 0, finds: 0, coconuts: 0, frenzies: 0, debris: 0, birds: 0, nights: 0, stories: 0, meals: 0 },
    beach: { gen: {}, taken: {}, power: {} }, pocket: {}, trees: {}, heard: [], fire: null, fireNight: null, seen: { debris: {}, bird: 0 } };
}
/** Make sure g.activities exists and has every field (old saves, hand-edited saves). Returns it. */
export function ensure(g) {
  const d = defaults(), a = g.activities && typeof g.activities === 'object' ? g.activities : (g.activities = d);
  for (const k of Object.keys(d)) if (a[k] === undefined || a[k] === null || typeof a[k] !== typeof d[k] || Array.isArray(a[k]) !== Array.isArray(d[k])) a[k] = d[k];
  for (const k of Object.keys(d.stats)) if (!Number.isFinite(a.stats[k])) a.stats[k] = 0;
  for (const k of Object.keys(d.beach)) if (!a.beach[k] || typeof a.beach[k] !== 'object') a.beach[k] = {};
  a.pots = a.pots.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.setAbs));
  a.potsOwned = clamp(Math.floor(a.potsOwned) || 0, a.pots.length, potMaxOf(g));
  if (!a.seen || typeof a.seen !== 'object') a.seen = d.seen;
  return a;
}
/** Game seconds since day 1, 00:00. */
export const absTime = (g) => (g.day - 1) * DAY_SECONDS + g.time;

// ---------------------------------------------------------------------------------------------
// 1. Crab and lobster pots
// ---------------------------------------------------------------------------------------------
// You own a few pots (the market's Shore tab sells them). On deck, away from the helm, E sets one over the side: it sinks on
// the bottom with a buoy at the surface. Come back the next game day and E hauls it: the catch is rolled from the species whose
// data says catch.trap, that live in this kind of bottom at this depth (rarer ones less often). Saved in state.g.activities.pots.
const trapOk = (e) => e.catch && e.catch.trap === true && !e.protected && Array.isArray(e.size) && Array.isArray(e.zones);
const TRAP_HOME = SPECIES_DATA.filter(trapOk), TRAP_FAR = [...FAR_CORAL, ...NORTH].filter(trapOk), TRAP_CRITTERS = CRITTER_DATA.filter((e) => trapOk(e) && Array.isArray(e.trapRegions));
// Phase 14: pots catch what lives in the region you are in. At home that is the home list as before; elsewhere the region's own species
// list (life.species) decides, so the coral chain gives crayfish, prawns and snapper and the north its wolffish, lumpfish and red king crab.
let trapFor = null, trapList = TRAP_HOME;
function trapNow() {
  if (trapFor === REGION.pkg) return trapList;
  trapFor = REGION.pkg;
  const L = regionLife(), set = speciesSet(L && L.species != null ? L.species : null);
  trapList = set ? [...TRAP_HOME, ...TRAP_FAR].filter((e) => set.has(e.id)).concat(TRAP_CRITTERS.filter((e) => e.trapRegions.includes(REGION.id))) : TRAP_HOME;
  return trapList;
}
export const trapSpecies = () => trapNow().map((e) => e.id);
const RARITY_W = { common: 1, uncommon: 0.45, rare: 0.12, legendary: 0.03 };

const KEY_REEF = { x: 60, z: -84, rx: 58, rz: 44 };   // world.js REEF
/** What kind of bottom a pot at (x, z) sits on: the atlas zone, or, on an island's shelf, flats (shallow) or reef (deeper). null: nothing lives there. */
export function potZone(x, z, depth) {
  const k = zoneAt(x, z).kind;
  if (k === 'reef' && depth < 6 && hyp(x, z) < 420 && hyp((x - KEY_REEF.x) / KEY_REEF.rx, (z - KEY_REEF.z) / KEY_REEF.rz) > 1.3) return 'flats';   // the Key's shallows off its own reef are weed and mud (world.js seagrassMask), where the blue crabs are
  if (k && k !== 'open') return k === 'deep' ? null : k;
  const n = islandNear(x, z, 0);
  if (n.island && n.dist < 220) return depth < 6 ? 'flats' : 'reef';
  return null;
}
/** Where may a pot go? groundAt(x, z) is the seabed height (negative under water). Returns { ok, reason?, depth, zone }. */
export function potSpot(groundAt, x, z) {
  const h = groundAt(x, z), depth = -h;
  if (!(depth >= TUNE.potDepth[0])) return { ok: false, reason: depth <= 0 ? 'There is no water here to set a pot in.' : `The water is only ${depth.toFixed(1)} m deep here. A pot needs at least ${TUNE.potDepth[0]} m to stay covered at low tide.`, depth };
  if (depth > TUNE.potDepth[1]) return { ok: false, reason: `The bottom is ${Math.round(depth)} m down here. The buoy line would be too long to haul: set it in less than ${TUNE.potDepth[1]} m.`, depth };
  const e = 1.5, sl = hyp(groundAt(x + e, z) - groundAt(x - e, z), groundAt(x, z + e) - groundAt(x, z - e)) / (2 * e);
  if (sl > TUNE.potSlope) return { ok: false, reason: 'The bottom slopes too steeply here. The pot would slide off into deeper water.', depth };
  const zone = potZone(x, z, depth);
  if (!zone) return { ok: false, reason: 'The bottom here is bare sand and open sea. Try the flats, the reef or the kelp.', depth };
  if (!potTable(zone, depth).length) return { ok: false, reason: 'Nothing that walks into a pot lives on this bottom.', depth, zone };
  return { ok: true, depth, zone };
}
/** How good the ground is for a pot, 0 (flat and bare) .. 1 (the foot of a ledge, the edge of a reef): crabs and lobsters keep to broken
 *  ground, so where on a zone the pot goes down is the skill. Kept on the pot as q; a pot from an older save has none and fishes as it did. */
export function potGround(groundAt, x, z) {
  const h = groundAt(x, z); let up = 0, sum = 0;
  for (let r = 3; r <= 7; r += 4) for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + r, d = groundAt(x + Math.sin(a) * r, z + Math.cos(a) * r) - h; sum += Math.abs(d); if (d > up) up = d; }
  return clamp(0.55 * sum / 16 / 0.7 + 0.45 * up / 1.8, 0, 1);   // broken all round it, and something that stands above it
}
/** The animals a pot can catch on this bottom: [{ sp, w }] (weights: rarity, and night animals count more because a pot soaks overnight). */
export function potTable(zone, depth) {
  const out = [];
  for (const sp of trapNow()) {
    if (!sp.zones.includes(zone)) continue;
    const d = sp.depth || [0, 999]; if (depth < d[0] || depth > d[1]) continue;
    out.push({ sp, w: (RARITY_W[sp.rarity] ?? 0.5) * (sp.time === 'night' ? 1.6 : 1) });
  }
  return out;
}
/** Roll what is in a pot after `days` game days on the bottom. Deterministic from the pot. Returns [{ speciesId, name, length, weight }]. */
export function rollPot(pot, days) {
  const rng = mulberry(hash3(pot.id, Math.round(pot.setAbs / 60), 7) * 4294967296), table = potTable(pot.zone, pot.depth), out = [];
  const q = pot.q ?? 1 / 3;   // (a third: the old even chance)
  if (!table.length || rng() < TUNE.potEmpty * (1.5 - 1.5 * q)) return out;
  const n = clamp(Math.round(TUNE.potPerDay * Math.min(TUNE.potDaysCap, days) * (0.8 + 0.6 * q) * (0.4 + rng() * 1.2)), 1, TUNE.potCatchMax);
  const total = table.reduce((a, q) => a + q.w, 0);
  for (let i = 0; i < n; i++) {
    let r = rng() * total, pick = table[0];
    for (const q of table) { r -= q.w; if (r <= 0) { pick = q; break; } }
    const sp = pick.sp, L = sp.size[0] + (sp.size[1] - sp.size[0]) * Math.pow(rng(), 1.4);
    out.push({ speciesId: sp.id, name: sp.name, length: +L.toFixed(3), weight: +((sp.weightK ?? 12) * L * L * L).toFixed(3) });
  }
  return out;
}
/** Can this pot be checked now? It must have soaked potSoak days and a new game day must have begun. */
export function potReady(pot, g) { return absTime(g) - pot.setAbs >= TUNE.potSoak * DAY_SECONDS && g.day > pot.setDay; }
export const potDays = (pot, g) => (absTime(g) - pot.setAbs) / DAY_SECONDS;

// ---------------------------------------------------------------------------------------------
// 2. Beachcombing
// ---------------------------------------------------------------------------------------------
// After every storm each island's beaches get fresh finds on the wrack line (the high-water line of weed and driftwood). The
// storm is read from weather.at(island).sigma: above TUNE.stormOn it is a storm, and when it falls below TUNE.stormOff the
// beach is renewed (generation + 1); a bigger storm leaves more, and better. Which finds, where on the sand, and what is still
// there is deterministic from the island, the generation and what you have taken (state.g.activities.beach).
// Text, rarity and price of the 40 finds are from docs/drafts/campfire-beachcombing.md (corrected). Commons go into a pocket
// (10 to a stack, 40 in all) so a 2 coin find does not take a bag slot; they are sold on the market's Shore tab. The rest are bag items.
// [id, name, text, rarity, coins, look (how it is drawn), where it can wash up]
//   where: any | mangrove (home and the Tangle Isles) | volcanic (Emberpeak, Whalebone, Lantern Cays) | tavari (Palm Ring, Lantern Cays)
export const FINDS = [
  ['forkeddriftwood', 'Forked driftwood', 'Two smooth prongs meet where salt has whitened the grain.', 'common', 2, 'wood', 'any'],
  ['cedarslat', 'Cedar slat', 'A split cedar slat still smells faintly sweet when wet.', 'common', 3, 'wood', 'any'],
  ['driftwoodknot', 'Driftwood knot', 'The softer wood has worn away around this hard knot.', 'common', 3, 'wood', 'any'],
  ['greyroot', 'Grey root', 'Sand still clings between the branches of this bleached root.', 'common', 2, 'wood', 'any'],
  ['greenseaglass', 'Green sea glass', 'One edge keeps the curve of a thick bottle shoulder.', 'common', 4, 'glass', 'any'],
  ['brownseaglass', 'Brown sea glass', 'A flat brown chip with corners rounded by the surf.', 'common', 3, 'glass', 'any'],
  ['clearseaglass', 'Clear sea glass', 'The glass looks white until a little water clears it.', 'common', 3, 'glass', 'any'],
  ['bluebottlelip', 'Blue bottle lip', 'A deep blue rim with a seam still visible inside.', 'uncommon', 18, 'glass', 'any'],
  ['glassstopper', 'Glass stopper', 'A milky stopper with a narrow neck and a rounded head.', 'uncommon', 25, 'glass', 'any'],
  ['bottlebase', 'Bottle base', 'A thick disc of green glass with a shallow dimple underneath.', 'uncommon', 14, 'glass', 'any'],
  ['cockleshell', 'Cockle shell', 'Fine ridges run from the hinge to the chipped edge.', 'common', 2, 'shell', 'any'],
  ['pinkscallopshell', 'Pink scallop shell', 'The colour is strongest in the hollows between the ribs.', 'common', 3, 'shell', 'any'],
  ['limpetshell', 'Limpet shell', 'A small limpet shell with a hole through its point.', 'common', 1, 'shell', 'any'],
  ['whelkshell', 'Whelk shell', 'The outer whorl is worn down to a pale spiral.', 'common', 3, 'shell', 'any'],
  ['cowrieshell', 'Cowrie shell', 'Two rows of blunt teeth line the narrow opening underneath.', 'uncommon', 8, 'shell', 'any'],
  ['seaurchinshell', 'Sea urchin shell', 'The green shell is bare of spines and nearly whole.', 'uncommon', 10, 'shell', 'any'],
  ['cuttlebone', 'Cuttlebone', 'This chalky strip leaves white dust on a dry thumb.', 'common', 3, 'bone', 'any'],
  ['mangroveseedling', 'Mangrove seedling', 'A green shoot has begun to split the long seed case.', 'common', 3, 'plant', 'mangrove'],
  ['pumicestone', 'Pumice stone', 'This thumb-sized stone floats with one dark face above water.', 'common', 3, 'stone', 'volcanic'],
  ['crabmoult', 'Crab moult', 'The empty claw still opens when you press the joint.', 'common', 2, 'shell', 'any'],
  ['seabean', 'Sea bean', 'The hard brown seed is polished along its raised seam.', 'uncommon', 12, 'plant', 'any'],
  ['tubewormstone', 'Tubeworm stone', 'Brittle white tubes cover one face of a flat pebble.', 'common', 2, 'stone', 'any'],
  ['spongefragment', 'Sponge fragment', 'The dry sponge holds coarse sand deep in its pores.', 'common', 3, 'plant', 'any'],
  ['gianttritonshell', 'Giant triton shell', 'The lip is chipped but the long spiral is sound.', 'rare', 55, 'shell', 'any'],
  ['corknetfloat', 'Cork net float', 'A groove circles the cork where the line wore into it.', 'common', 4, 'cork', 'any'],
  ['netneedle', 'Net needle', 'A short length of twine is still wound around the tongue.', 'common', 6, 'wood', 'any'],
  ['handlinewinder', 'Handline winder', 'Two deep notches hold a few turns of tarred line.', 'common', 5, 'wood', 'any'],
  ['leadsinker', 'Lead sinker', 'The eye is flattened where it caught against a rock.', 'common', 4, 'metal', 'any'],
  ['brassswivel', 'Brass swivel', 'The centre still turns after the salt has been rinsed away.', 'uncommon', 14, 'metal', 'any'],
  ['bonefishhook', 'Bone fishhook', 'The point is ground thin and the shank has two grooves.', 'uncommon', 22, 'bone', 'any'],
  ['woodentrollinglure', 'Wooden trolling lure', 'A small strip of shell is pinned to one flank.', 'uncommon', 20, 'wood', 'any'],
  ['creellatch', 'Creel latch', 'Salt has stiffened the hinge on this small brass latch.', 'uncommon', 14, 'metal', 'any'],
  ['glassnetfloat', 'Glass net float', 'The green globe still wears a tight net of tarred cord.', 'rare', 75, 'glass', 'any'],
  ['brassreelspool', 'Brass reel spool', 'A few turns of linen line remain beneath the bent flange.', 'rare', 60, 'metal', 'any'],
  ['tavarijarrim', 'Tavari jar rim', 'A thumbprint shows in the clay on the inside lip.', 'uncommon', 24, 'clay', 'tavari'],
  ['tavaripothandle', 'Tavari pot handle', 'Three finger hollows show where the clay was pressed into shape.', 'uncommon', 20, 'clay', 'tavari'],
  ['tavaripaintedsherd', 'Tavari painted sherd', 'A red stripe runs across the grey clay and stops at the break.', 'uncommon', 32, 'clay', 'tavari'],
  ['tavaricarvedfloat', 'Tavari carved float', 'This pumice float has two cut channels where the cord once held it.', 'rare', 85, 'stone', 'tavari'],
  ['tavarisoundingweight', 'Tavari sounding weight', 'A shallow hollow under the stone once held tallow to bring up the sand.', 'rare', 110, 'stone', 'tavari'],
  ['tavaribowlfoot', 'Tavari bowl foot', 'The broken base keeps its full ring of pierced clay.', 'rare', 45, 'clay', 'tavari'],
];
export const FIND = Object.fromEntries(FINDS.map(([id, name, text, rarity, price, look, where]) => [id, { id, name, text, rarity, price, look, where }]));
// Fruit shaken from palms (6) go in the pocket like any common find; their prices are in TUNE.
FIND.coconut = { id: 'coconut', name: 'Coconut', text: 'The husk is heavy and the water inside slops when you shake it.', rarity: 'common', price: TUNE.coconut, look: 'coconut', where: 'palm' };
FIND.greencoconut = { id: 'greencoconut', name: 'Green coconut', text: 'A young coconut, smooth and green, full of sweet water.', rarity: 'common', price: TUNE.greenCoconut, look: 'coconut', where: 'palm' };
/** The Tavari finds keep their plain names until you have read a Tavari fragment (the journal names the people only then). */
const PLAIN_NAME = { tavarijarrim: 'Old clay jar rim', tavaripothandle: 'Old clay pot handle', tavaripaintedsherd: 'Old painted sherd', tavaricarvedfloat: 'Old carved float', tavarisoundingweight: 'Old sounding weight', tavaribowlfoot: 'Old clay bowl foot' };
export const tavariKnown = (g) => Object.keys(g.found || {}).some((k) => /f\d+$/.test(k));
export const findName = (f, g) => (f.where === 'tavari' && !tavariKnown(g) && PLAIN_NAME[f.id]) || f.name;
const WOOD_FINDS = FINDS.filter((f) => f[5] === 'wood' && f[3] === 'common').map((f) => f[0]);
export const isWood = (id) => WOOD_FINDS.includes(id);
export const isCommon = (id) => FIND[id] && FIND[id].rarity === 'common';
for (const k of Object.keys(FIND)) FIND_PRICES['loot-find-' + k] = { base: FIND[k].price, perKg: 0 };
const WHERE_OK = {
  any: () => true, mangrove: (I) => I.kind === 'mangrove' || I.kind === 'home', volcanic: (I) => I.kind === 'volcano' || I.kind === 'whalebone' || I.kind === 'cays',
  tavari: (I) => I.kind === 'atoll' || I.kind === 'cays',
};
const RARE_W = { common: 1, uncommon: 0.3, rare: 0.06 };

/** Feed the storm tracker one reading of the storm value; returns the storm's power 0..1 when a storm has just ended, else 0. */
export function stormStep(st, sigma) {
  if (sigma >= TUNE.stormOn) { st.on = true; st.max = Math.max(st.max || 0, sigma); return 0; }
  if (st.on && sigma <= TUNE.stormOff) { const p = clamp((st.max - TUNE.stormOn) / (1 - TUNE.stormOn), 0.05, 1); st.on = false; st.max = 0; return p; }
  return 0;
}
/** Points on an island's wrack line: rays from outside inward find where the sand first rises above the sea. groundAt(x, z) is the land height. */
export function shorePoints(groundAt, I, from = 0, to = 240, rays = 240, step = 3) {
  const out = [], R = I.r * 1.15;
  for (let k = from; k < Math.min(to, rays); k++) {
    const a = k / rays * TAU + 0.013, dx = Math.sin(a), dz = Math.cos(a);
    let r = R, h = groundAt(I.x + dx * r, I.z + dz * r), hit = null;
    for (; r > 0; r -= step) { const h2 = groundAt(I.x + dx * r, I.z + dz * r); if (h2 >= TUNE.findHeight[0] && h < TUNE.findHeight[0]) { hit = r; break; } h = h2; }
    if (hit == null) continue;
    // inland of the waterline, the wrack line: the first spot up to 4 m on whose height is in range and which is not steep
    for (let s = 0; s <= 4; s += 0.5) {
      const rr = hit - s, x = I.x + dx * rr, z = I.z + dz * rr, y = groundAt(x, z), e = 1.1, sl = hyp(groundAt(x + e, z) - groundAt(x - e, z), groundAt(x, z + e) - groundAt(x, z - e)) / (2 * e);
      if (y >= TUNE.findHeight[0] && y <= TUNE.findHeight[1] && sl < 0.32) { out.push({ x: +x.toFixed(2), z: +z.toFixed(2), y: +y.toFixed(2), a }); break; }
    }
  }
  return out;
}
/** Is (x, z) a beach? Sand above the water, gentle, with the sea within 25 m downhill. Used for finds and for lighting a campfire. */
export function isBeach(groundAt, x, z) {
  const y = groundAt(x, z); if (y < 0.35 || y > 2.2) return false;
  const e = 1.1, gx = groundAt(x + e, z) - groundAt(x - e, z), gz = groundAt(x, z + e) - groundAt(x, z - e), sl = hyp(gx, gz) / (2 * e);
  if (sl > 0.34) return false;
  const l = hyp(gx, gz) || 1, ux = -gx / l, uz = -gz / l;
  for (let d = 1; d <= 25; d += 1) if (groundAt(x + ux * d, z + uz * d) < -0.1) return true;
  return false;
}
/** What lies on island I's beaches in generation gen after a storm of the given power (0 = none yet). Deterministic. Returns [{ i, id, x, z, ry }]. */
export function findsFor(I, gen, power, points, g = {}) {
  if (!points.length) return [];
  const rng = mulberry(Math.floor(hash3(I.seed || 1, gen, 4242) * 4294967296));
  const n = gen === 0 ? TUNE.findsBase : Math.round(TUNE.findsStorm[0] + power * (TUNE.findsStorm[1] - TUNE.findsStorm[0])), pool = FINDS.filter((f) => WHERE_OK[f[6]](I));
  const bonus = 1 + power * (TUNE.rareStorm - 1), out = [], used = new Set();
  for (let i = 0; i < n; i++) {
    let r = 0; const w = pool.map((f) => (RARE_W[f[3]] ?? 0.1) * (f[3] === 'common' ? 1 : bonus)), tot = w.reduce((p, q) => p + q, 0);
    r = rng() * tot; let pick = pool[0]; for (let j = 0; j < pool.length; j++) { r -= w[j]; if (r <= 0) { pick = pool[j]; break; } }
    let pi = Math.floor(rng() * points.length), tries = 0; while (used.has(pi) && tries++ < 12) pi = Math.floor(rng() * points.length);
    used.add(pi); const p = points[pi], t = (rng() - 0.5) * 3, off = rng() * 1.6;   // along and across the beach
    out.push({ i, id: pick[0], look: pick[5], x: +(p.x + Math.cos(p.a) * t + Math.sin(p.a) * off).toFixed(2), z: +(p.z - Math.sin(p.a) * t + Math.cos(p.a) * off).toFixed(2), ry: +(rng() * TAU).toFixed(2) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// 7. Stories from the campfire (docs/drafts/campfire-beachcombing.md, corrected): who told them, and what
// ---------------------------------------------------------------------------------------------
export const STORIES = [
  { n: 1, teller: "Jago", text: "The old flying boat west of Driftwood Key lies in about nine metres of water. On a calm morning you can see her pale shape from the boat.", kind: 'rumour' },
  { n: 2, teller: "Loveday", text: "My father kept the good tea in a tin under his bait bench. He reckoned the shopkeeper gave him a better price when the tin smelt of pilchards. The shopkeeper's sister told me she only felt sorry for him.", kind: 'story' },
  { n: 3, teller: "Lowen", text: "Brown water runs out of the Tangle Isles canals after a hard rain, with sticks in it thick enough to stop an oar. Off Muddy Mouth I wait for the tide to bring clear water back.", kind: 'story' },
  { n: 4, teller: "Morwenna", text: "The cave under the white cliffs is dry only at low water. The sea shuts the mouth twice a day, so go in as it falls.", kind: 'rumour' },
  { n: 5, teller: "Tressa", text: "My aunt used to hang her wet apron on the harbour rail. A gull took it once with a sardine still in the pocket. She found the apron on the net loft roof the following spring.", kind: 'story' },
  { n: 6, teller: "Old Tam", text: "A north wind puts a wrinkle on the water outside the harbour mouth. In the lee of the quay you will never feel it. When I was your age I learnt to look past the mouth before I put up a sail.", kind: 'story' },
  { n: 7, teller: "Pasco", text: "Take the spur off Heron Run to the Still Pool. I have taken snook in the bend there on the last of the flood.", kind: 'rumour' },
  { n: 8, teller: "Kerensa", text: "The keeper at Kestrel Light set his bread to rise beside the stair. On rough nights the dough came out with a lean to it. He moved the bowl downstairs after one loaf rose into the handrail.", kind: 'story' },
  { n: 9, teller: "Tamsyn", text: "If Emberpeak has a smooth cap of cloud, I bring the washing in. The hill can wear that same cap all morning. By supper the rain is usually running off the back step.", kind: 'story' },
  { n: 10, teller: "Senara", text: "At the eastern tip of the Lantern Cays sandbar a line of cut stone runs out into five metres of clear water. It is an old quay.", kind: 'rumour' },
  { n: 11, teller: "Meraud", text: "The boatbuilder before Piran kept a chalk mark for each of her children on the shed door. When the youngest passed her mark, she asked for an oar of her own. Her mother gave her a plane and a length of ash.", kind: 'story' },
  { n: 12, teller: "Wenna", text: "The sand goes dark first where the rain comes up from the south, from Whalebone. You can watch the wet edge cross the beach. If it reaches the dock before I have folded my sail, I leave the sail loose and get under cover.", kind: 'story' },
  { n: 13, teller: "Steren", text: "Watch for the gannets over Gannet Ledge, south-east of Driftwood Key. On a falling tide the mackerel push small fish against the lip.", kind: 'rumour' },
  { n: 14, teller: "Demelza", text: "My brother hung a spoon above his bunk after a rough crossing. When it taps the boards, the swell has reached the harbour, so check your moorings. They say he did it in his socks.", kind: 'story' },
  { n: 15, teller: "Gwenno", text: "The woman who sold eels on the Gullhaven quay used to mend her boots with sail thread. She left a loop at the heel so she could pull them on with cold hands. I still put loops on mine.", kind: 'story' },
];

// ---------------------------------------------------------------------------------------------
// 3. Floating logs and debris
// ---------------------------------------------------------------------------------------------
// Each 420 m cell of open sea may hold one floating log or tangle of weed for a day (its day starts at a different hour in each
// cell, so they come and go all the time, fading in and out over 15 s). It drifts slowly. Under it live small fish (pilotfish),
// mahi-mahi or a turtle: the shade and the weed hold the food chain. Only in open water: deep, away from any coast and reef.
export function debrisRecord(groundAt, cx, cz, abs) {
  const off = hash3(cx, cz, 5) * DAY_SECONDS, tt = abs + off, slot = Math.floor(tt / DAY_SECONDS), age = tt - slot * DAY_SECONDS;
  if (hash3(cx, cz, slot * 31 + 11) > TUNE.debrisChance) return null;
  const C = TUNE.debrisCell, a = hash3(cx, cz, slot * 31 + 12) * TAU, v = 0.08 + hash3(cx, cz, slot * 31 + 13) * 0.1;
  const x = (cx + 0.1 + hash3(cx, cz, slot * 31 + 14) * 0.8) * C + Math.sin(a) * v * age, z = (cz + 0.1 + hash3(cx, cz, slot * 31 + 15) * 0.8) * C + Math.cos(a) * v * age;
  if (groundAt(x, z) > -TUNE.debrisMinDepth || islandNear(x, z, 0).dist < TUNE.debrisMinCoast) return null;
  const k = zoneAt(x, z).kind; if (k !== 'open' && k !== 'deep') return null;
  const r = hash3(cx, cz, slot * 31 + 16), K = TUNE.debrisKinds, kind = r < K.small ? 'small' : r < K.small + K.mahi ? 'mahi' : 'turtle';
  return { id: `${cx},${cz},${slot}`, x, z, kind, age, ry: hash3(cx, cz, slot * 31 + 17) * TAU, fade: clamp(Math.min(age, DAY_SECONDS - age) / 15, 0, 1) };
}
/** Debris within r of (x, z) at game time abs. */
export function debrisNear(groundAt, x, z, r, abs, out = []) {
  out.length = 0; if (!warmWater()) return out;   // Phase 14: pilot fish, mahi and weed mats are warm-water life: none in the cold north
  const C = TUNE.debrisCell, c0 = Math.floor((x - r) / C), c1 = Math.floor((x + r) / C), d0 = Math.floor((z - r) / C), d1 = Math.floor((z + r) / C);
  for (let cx = c0 - 1; cx <= c1 + 1; cx++) for (let cz = d0 - 1; cz <= d1 + 1; cz++) { const d = debrisRecord(groundAt, cx, cz, abs); if (d && hyp(d.x - x, d.z - z) <= r) out.push(d); }
  return out;
}
export const DEBRIS_TEXT = {
  small: 'A floating log, with small fish sheltering in its shade.',
  mahi: 'A drifting log, and mahi-mahi flashing gold and green under it.',
  turtle: 'A green turtle rests beside a drifting log.',
};
/** fishing.js BITE_HOOKS.speed: the base multiplier (bait balls, tides) times activities.biteBoost (debris, frenzies) when there
 *  are activities. getAct() returns the activities api or null; a missing or broken value counts as 1. */
export function chainBiteSpeed(base, getAct) {
  return (x, z) => {
    const b = base ? base(x, z) : 1, a = getAct && getAct(), k = a && typeof a.biteBoost === 'function' ? a.biteBoost(x, z) : 1;
    return b * (Number.isFinite(k) && k > 0 ? k : 1);
  };
}
export const DEBRIS_BOOST = { small: 0.7, mahi: 0.5, turtle: 1 };   // multiplies the mean wait for a bite within 40 m (like schools.biteBoost)

// ---------------------------------------------------------------------------------------------
// 4. Fish frenzies
// ---------------------------------------------------------------------------------------------
// schools.js already makes the bait balls and the predators that drive them up: when one boils at the surface (boil > 0.6) this
// tells you which way and how far, and counts how fast you get there. Birds working it (birds.js) show it from far away.
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** Compass word for the direction from (x, z) to (bx, bz): the map's -z is north. */
export function compassWord(x, z, bx, bz) { const a = Math.atan2(bx - x, -(bz - z)), i = Math.round(((a % TAU) + TAU) % TAU / (TAU / 8)) % 8; return POINTS[i]; }
export const roundDist = (m) => (m >= 950 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(50, Math.round(m / 50) * 50)} m`);
export function frenzyText(x, z, b) { return `The surface is boiling about ${roundDist(hyp(b.x - x, b.z - z))} to the ${compassWord(x, z, b.x, b.z)}, with birds diving on it. A frenzy: get there while it lasts.`; }
export const gameMinutes = (s) => { const m = Math.max(1, Math.round(s / (DAY_SECONDS / 24 / 60))); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };

// ---------------------------------------------------------------------------------------------
// 5. Tired seabirds
// ---------------------------------------------------------------------------------------------
/** Chance per game second that a tired bird comes to the boat: far from land, by day, more in a wind. */
export function birdChance(coastDist, hour, wind) {
  if (coastDist < TUNE.birdSea || hour < 6 || hour > 18.5) return 0;
  return TUNE.birdChancePerHour * clamp(0.25 + (wind - 2) / (TUNE.birdWind - 2) * 0.75, 0.15, 2.2) / (DAY_SECONDS / 24);
}
/** How long it stays, game seconds, from a roll in 0..1. */
export const birdStay = (r) => (TUNE.birdStay[0] + (TUNE.birdStay[1] - TUNE.birdStay[0]) * r) * (DAY_SECONDS / 24);

// ---------------------------------------------------------------------------------------------
// 6. Shaking trees
// ---------------------------------------------------------------------------------------------
/** What falls when you shake a palm on a given game day (deterministic), and whether it is ready (it refills in TUNE.palmRefresh days). */
export function palmYield(key, day) {
  let h = 2166136261; for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  const rng = mulberry((h >>> 0) + day * 7919), n = TUNE.palmCoconuts[0] + Math.floor(rng() * (TUNE.palmCoconuts[1] - TUNE.palmCoconuts[0] + 1)), out = [];
  for (let i = 0; i < n; i++) out.push(rng() < TUNE.palmGreen ? 'greencoconut' : 'coconut');
  return out;
}
export const palmReady = (a, key, day) => !(key in a.trees) || day - a.trees[key] >= TUNE.palmRefresh;
export const palmKey = (islandId, x, z) => `${islandId}:${Math.round(x)},${Math.round(z)}`;

// ---------------------------------------------------------------------------------------------
// 7. Campfire nights
// ---------------------------------------------------------------------------------------------
// On a beach, with two pieces of driftwood from the wrack line, E lights a fire (it burns a few game hours and goes out in
// rain). By a lit fire (this one, or the camp fire on Driftwood Key) after dusk, E in turn: listens to a story or rumour (one a
// night, from the fifteen of the draft, in order, none twice until all are heard), cooks a fish from the bag, and sleeps until
// 06:00 (not in a storm). The fire is ash by morning.
export const isEvening = (hour) => hour >= 17 || hour < 5.5;
/** The night a moment belongs to: nights run from 05:30 to 05:30. */
export const nightOf = (g) => Math.floor((absTime(g) - 5.5 / 24 * DAY_SECONDS) / DAY_SECONDS);
/** The next story to tell: the first, in a fixed shuffled order, that you have not heard and that may be told yet. Returns an index in STORIES. */
export function nextStory(heard, g = {}) {
  const order = STORIES.map((s, i) => i).sort((p, q) => hash3(p, 77) - hash3(q, 77)), known = Object.keys(g.found || {}).some((k) => /f15$/.test(k));
  const may = (i) => STORIES[i].n !== 10 || known;   // the Last Landing is found through the star disc (STORY-RUINS.md): its rumour waits for fragment 15
  let pick = order.find((i) => !heard.includes(i) && may(i));
  if (pick === undefined) pick = order.find((i) => may(i));   // all heard: start again
  return pick;
}
/** A story as short lines for the screen: the teller, then its sentences (the toast shows 3 s). */
export function storyLines(st) { return [`${st.teller} tells it by the fire.`, ...st.text.match(/[^.!?]+[.!?]+(\s|$)/g).map((x) => x.trim())]; }

// ---------------------------------------------------------------------------------------------
// createActivities
// ---------------------------------------------------------------------------------------------
export function createActivities({ state, world, weather = null, boat = null, player = null, schools = null, ocean = null, market = null, view = null, cooking = null } = {}) {
  const G = () => ensure(state.g);
  const noticeQ = []; let noticeT = 0;
  const say = (text) => { noticeT = 3.3; if (player && player.say) player.say(text, player._t ?? 0); else state.emit('message', text); };   // a message you caused holds back the queued ones
  const gnd = (x, z) => world.groundAt(x, z);
  const api = { TUNE };
  const updaters = [], loaders = [];
  api.addUpdater = (f) => updaters.push(f);   // every activity adds its per-frame work and its reset here
  // Announcements that arrive on their own (a frenzy, floating debris, a bird, a storm gone by) queue, so one never hides another.
  // Nor does one overwrite a message someone else just put up (a lookout's call, a fish landed): it waits until that has been read.
  // Each takes its place in the one line for news (reward-turns.js), so a run of other people's news cannot keep it waiting for ever.
  let claimed = false;
  const reading = () => noticeT > 0 || (!!player && !!player.message && (player._t ?? 0) - (player.messageAt ?? -1e9) < 3.3);
  const heldBack = () => turns.busy() || reading();
  // `still` says whether news about a place is worth telling yet: a frenzy that is over or far astern by its turn is let go.
  const notice = (text, still = null) => { if (guided() && noteHeld('notice')) return; if (!heldBack() && !noticeQ.length) { say(text); } else if (noticeQ.length < 8) noticeQ.push({ text, still }); };
  const fresh = () => { while (noticeQ.length && noticeQ[0].still && !noticeQ[0].still()) noticeQ.shift(); return noticeQ.length > 0; };
  updaters.push((dt) => {
    if (noticeT > 0) noticeT -= dt;
    if (claimed || reading() || !fresh()) return;
    claimed = true; turns.take(() => { claimed = false; if (fresh()) say(noticeQ.shift().text); }, 3300, 'activities');
  });
  api.onReload = (f) => loaders.push(f);
  api.onReload(() => { turns.drop('activities'); claimed = false; noticeQ.length = 0; noticeT = 0; });   // news of the game before is not told in the next
  let T = 0;                                  // seconds since the module started (animation only; never game logic)

  // Boat-local position of a world point (boat frame as player.js: +x port, +z bow).
  const local = (x, z) => { const h = boat.heading, c = Math.cos(h), s = Math.sin(h), dx = x - boat.position.x, dz = z - boat.position.z; return { x: dx * c - dz * s, z: dx * s + dz * c }; };
  const world2 = (lx, lz) => { const h = boat.heading, c = Math.cos(h), s = Math.sin(h); return { x: boat.position.x + lx * c + lz * s, z: boat.position.z - lx * s + lz * c }; };
  /** Standing on deck, clear of the helm seat: where pots go over the side. */
  const SLOOP_RAIL = [[-3.05, 0.87, 1.2], [3.05, 0.4, 1.4]], _rail = { x: 0, y: 0 };   // (without a view to ask)
  const onDeckStation = () => {
    if (!boat || !player || player.mode !== 'crew' || player.indoors) return null;
    const l = local(player.position.x, player.position.z);
    if (l.z < 0.6 || l.z > 2.6 || Math.abs(l.x) > Math.max(1.9, railAt(view && view.railRows ? view.railRows() : SLOOP_RAIL, l.z, _rail).x)) return null;   // (out to her rail on a wide deck)
    return l;
  };

  // ---- 1. pots
  api.potsAvailable = () => { const a = G(); return a.potsOwned - a.pots.length; };
  api.buyPot = () => {
    const a = G();
    if (a.potsOwned >= potMaxOf(state.g)) return { ok: false, reason: `You already own ${potMaxOf(state.g)} pots, as many as you can look after.` };
    if (state.g.money < TUNE.potPrice) return { ok: false, reason: `Not enough money: a pot costs ${TUNE.potPrice} coins and you have ${state.g.money}.` };
    state.addMoney(-TUNE.potPrice); a.potsOwned++; state.emit('change'); return { ok: true };
  };
  /** Set a pot at (x, z). Returns { ok, reason?, pot? }. */
  api.setPot = (x, z) => {
    const a = G();
    if (a.potsOwned - a.pots.length <= 0) return { ok: false, reason: a.potsOwned ? 'All your pots are already down. Haul one first.' : 'You have no pot. The market sells them.' };
    const sp = potSpot(gnd, x, z); if (!sp.ok) return sp;
    for (const p of a.pots) if (hyp(p.x - x, p.z - z) < TUNE.potSpacing) return { ok: false, reason: `Another of your pots is only ${Math.round(hyp(p.x - x, p.z - z))} m away. Keep them ${TUNE.potSpacing} m apart.` };
    const pot = { id: a.potSeq++, x: +x.toFixed(2), z: +z.toFixed(2), depth: +sp.depth.toFixed(1), zone: sp.zone, setDay: state.g.day, setAbs: absTime(state.g), q: +potGround(gnd, x, z).toFixed(2), catch: null };
    a.pots.push(pot); view && view.potAdded && view.potAdded(pot); view && view.potCast && view.potCast(pot.id); state.emit('change');
    return { ok: true, pot, text: `You set the pot in ${Math.round(pot.depth)} m of water on ${potZoneName(pot.zone)}. Come back tomorrow.` };
  };
  const potZoneName = (z) => ({ flats: 'seagrass and sand', reef: 'reef rock', kelp: 'kelp and rock', wreck: 'a sandy wreck field' }[z] || 'the bottom');
  /** Haul a pot (by id). Returns { ok, reason?, got: [...], left }. The animals go in the bag (or the hold); what does not fit stays in the pot. */
  api.haulPot = (id, { nearBoat = true } = {}) => {
    const a = G(), i = a.pots.findIndex((p) => p.id === id); if (i < 0) return { ok: false, reason: 'There is no such pot.' };
    const pot = a.pots[i];
    if (!pot.catch && !potReady(pot, state.g)) {
      const left = Math.max(0, TUNE.potSoak * DAY_SECONDS - (absTime(state.g) - pot.setAbs)) / DAY_SECONDS * 24;
      return { ok: false, reason: pot.setDay === state.g.day ? 'The pot has been down only a few hours. Leave it until tomorrow.' : `The pot needs about ${Math.max(1, Math.ceil(left))} more hours on the bottom.` };
    }
    if (!pot.catch) pot.catch = rollPot(pot, potDays(pot, state.g));
    const got = [];
    while (pot.catch.length) {
      const c = pot.catch[0], where = state.addCatch({ ...c, method: 'trap' }, { nearBoat, at: { x: pot.x, z: pot.z } });
      if (!where) break;
      pot.catch.shift(); got.push(c);
    }
    G().stats.potCatch += got.length;
    if (pot.catch.length) { say(`${got.length ? `Landed ${got.length}. ` : ''}Your bag and hold are full. The other ${pot.catch.length} stay in the pot: make room and haul it again.`); return { ok: true, got, left: pot.catch.length }; }
    a.pots.splice(i, 1); G().stats.hauls++; view && view.potRemoved && view.potRemoved(pot.id); state.emit('pot-hauled', pot, got); state.emit('change');
    return { ok: true, got, left: 0, empty: !got.length };
  };
  const potText = (r) => {
    if (!r.got.length) return 'The pot comes up empty. Set it again, or try another bottom.';
    const names = {}; for (const c of r.got) names[c.name] = (names[c.name] || 0) + 1;
    return `In the pot: ${Object.entries(names).map(([n, k]) => (k > 1 ? `${n} (${k})` : n)).join(', ')}. The pot is back aboard.`;
  };
  const nearestPot = (x, z, r) => { let best = null, bd = r; for (const p of G().pots) { const d = hyp(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } } return best; };
  api.nearestPot = nearestPot;

  // ---- E key and prompt (chained in front of the others, like discs.js)
  const interactFns = [], nearFns = [];
  function hook() {
    if (!player) return;
    for (const [key, list] of [['onInteract', interactFns], ['onNear', nearFns]]) {
      const prev = Object.getOwnPropertyDescriptor(player, key);
      let other = prev && !prev.get ? prev.value : null;
      const inner = () => (prev && prev.get ? prev.get() : other);
      const mine = key === 'onInteract' ? (t) => { for (const f of list) if (f(t)) return true; return false; } : () => { for (const f of list) f(); };
      const fn = key === 'onInteract' ? (t) => mine(t) || (inner() ? inner()(t) : false) : () => { const f = inner(); if (f) f(); mine(); };
      Object.defineProperty(player, key, { configurable: true, get: () => fn, set: (f) => { if (prev && prev.set) prev.set(f); else other = f; } });
    }
  }
  api.onInteract = (f) => interactFns.push(f);
  api.onNear = (f) => nearFns.push(f);
  api.prompt = (text) => { if (!player.prompt) player.prompt = text; };

  // hauling by hand: E pulls the line in, held or pressed again and again; the pot hangs on the line while you rest (pothaul.js). The catch
  // is counted when the pot stands on deck. Walking off, or sailing out of reach, lets it go down again.
  let hauling = null; const _here = { side: { x: 0, z: 0 }, rail: { x: 0, y: 0, z: 0 }, deck: { x: 0, y: 0, z: 0 } };
  const pullSound = (f, k) => { try { sfx[f](k); } catch (e) { /* sound is a nicety */ } };
  const inHand = (p) => { const e = view && view.potPlace && view.potPlace(p.id); if (e && player.fishing && player.fishing.wet) player.fishing.wet(e.x, e.y, e.z, 10); };
  api.hauling = () => (hauling ? { id: hauling.pot.id, u: hauling.h.u, done: hauling.h.done } : null);
  function endHaul() { if (!hauling) return; if (view && view.potHeld) view.potHeld(hauling.pot.id, null); hauling = null; }
  function haulPlace(l) {   // the rail beside you, and where the pot is set down inside it
    const rows = view && view.railRows ? view.railRows() : SLOOP_RAIL, s = hauling.side; railAt(rows, l.z, _rail);
    const y = boat.position.y, r = world2(s * _rail.x, l.z), d = world2(s * Math.max(0, _rail.x - 0.5), l.z + 0.55), o = world2(s * (_rail.x + 1), l.z);
    _here.rail.x = r.x; _here.rail.z = r.z; _here.rail.y = y + _rail.y; _here.side.x = o.x - r.x; _here.side.z = o.z - r.z;
    _here.deck.x = d.x; _here.deck.z = d.z; _here.deck.y = Math.min(_here.rail.y, player.position.y) + 0.02; return _here;
  }
  updaters.push((dt) => {
    const H = hauling; if (!H) return;
    const l = onDeckStation(), p = H.pot, d = l ? hyp(p.x - boat.position.x, p.z - boat.position.z) : 1e9;
    if (!l || !G().pots.includes(p) || d > potReach() + 6) { if (H.h.off && l) pullSound('plop', 0.5); endHaul(); return; }
    H.tap = Math.max(0, H.tap - dt); const pull = H.tap > 0 || held(api.keys, 'interact'), ev = stepHaul(H.h, pull, dt), at = haulPlace(l);
    if (pull) { const o = local(at.rail.x, at.rail.z); player.using = { x: o.x, z: o.z, act: 'haul', t: 0.3 }; }
    if (view && view.potHeld) view.potHeld(p.id, H.h, at);
    if (ev === 'heave') pullSound('creak', 0.12 + 0.2 * (1 - H.h.u)); else if (ev === 'off') { pullSound('creak', 0.7); rumble('pull'); } else if (ev === 'surface') { pullSound('plop', 0.9); inHand(p); rumble('pull'); }
    else if (ev === 'in') {
      pullSound('step', 'wood'); if (view && view.potDone) view.potDone(p.id); hauling = null;
      const r = api.haulPot(p.id); say(r.ok ? potText(r) : r.reason);
    }
  });
  const potReach = () => (boat && boat.potReach ? boat.potReach() : TUNE.potReach);   // parts2.js: a pot hauler reaches further
  // With a landing in reach E steps ashore from anywhere on deck: only a pot (yours or a friend's) that is ready to haul comes before
  // it, never one to set or to look at (tests/fishing/potshore-node.mjs). E does what the prompt says.
  const SET_POT = 'E set a pot over the side', ashore = () => player.prompt === 'E step ashore';
  api.onInteract(() => {
    const l = onDeckStation(); if (!l || (ashore() && !hauling)) return false;
    const near = nearestPot(boat.position.x, boat.position.z, potReach() + 3);
    if (near && hyp(near.x - boat.position.x, near.z - boat.position.z) <= potReach() + 1.5) {
      if (!near.catch && !potReady(near, state.g)) { const r = api.haulPot(near.id); say(r.reason); return true; }   // (it says how long it needs)
      if (!hauling || hauling.pot !== near) { endHaul(); hauling = { pot: near, h: newHaul(near.depth, potReach()), side: local(near.x, near.z).x >= 0 ? 1 : -1, tap: 0 }; }
      hauling.tap = Math.max(hauling.tap, HAUL.tap); return true;
    }
    const pp = api.peerPot && api.peerPot(boat.position.x, boat.position.z, potReach() + 1.5); if (pp) { pp.use(); return true; }   // co-op: a friend's pot (coophome.js)
    if (api.potsAvailable() <= 0) return false;                 // nothing to set: E does what it did (over the side)
    if (player.prompt && player.prompt !== SET_POT && !isPlainPrompt(player.prompt)) return false;   // another prompt is showing (the pet beside you): E is for that
    const side = l.x >= 0 ? 1 : -1, p = world2(side * 3.2, l.z), r = api.setPot(p.x, p.z);
    say(r.ok ? r.text : r.reason); return true;
  });
  api.onNear(() => {
    const l = onDeckStation(); if (!l) return;
    const near = nearestPot(boat.position.x, boat.position.z, potReach() + 3);
    if (near && hyp(near.x - boat.position.x, near.z - boat.position.z) <= potReach() + 1.5) { const ready = potReady(near, state.g) || near.catch; if (ready || !ashore()) player.prompt = ready ? 'E haul the pot' : 'E look at the pot'; return; }
    const pp = api.peerPot && api.peerPot(boat.position.x, boat.position.z, potReach() + 1.5); if (pp) { if (pp.ready || !ashore()) player.prompt = pp.prompt; return; }
    if (api.potsAvailable() > 0 && isPlainPrompt(player.prompt, SET_POT) && !ashore()) player.prompt = SET_POT;   // a seat, a fitting or the pet (pet.js runs first, beside the pet) wins
  });

  // ---- the market's Shore tab: buy pots (and, later, sell the pocket)
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const shoreSections = [];
  api.addShoreSection = (fn) => shoreSections.push(fn);
  api.addShoreSection(() => {
    const a = G(), n = a.potsOwned, down = a.pots.length;
    return `<section class="twd-shop"><h3>Crab and lobster pots</h3>
      <p class="q">A pot sits on the bottom with a buoy on a line. Stand on deck, away from the helm, and press E to set one over the side, in ${TUNE.potDepth[0]} to ${TUNE.potDepth[1]} m of water on the flats, the reef or the kelp. Check it the next game day. Pots fish best on broken ground, close under a ledge.</p>
      <div class="twd-row twm-row">${goodPic('pot')}<div class="twm-name"><b>Pot</b><span>You own ${n} of ${potMaxOf(state.g)}; ${down} ${down === 1 ? 'is' : 'are'} down.</span></div>
      <button class="${n < potMaxOf(state.g) && state.g.money >= TUNE.potPrice ? 'go' : ''}" data-act="shore-buypot" data-key="sh-pot">Buy <small>${TUNE.potPrice}</small></button></div></section>`;
  });
  function shoreAct(a, d) {
    if (a === 'shore-buypot') { const r = api.buyPot(); return r.ok ? { note: `Bought a pot. You own ${G().potsOwned}.` } : { note: r.reason, bad: true }; }
    for (const f of api.shoreActs || []) { const r = f(a, d); if (r !== undefined) return r; }
    return undefined;
  }
  api.shoreActs = [];
  if (market && market.addTab) market.addTab({ id: 'shore', label: 'Shore', render: () => shoreSections.map((f) => f()).join(''), act: shoreAct });

  // ---- 2. beachcombing
  const shores = new Map();      // island id -> { points, k (rays done), done }
  const stormSt = new Map();     // island id -> storm tracker
  let stormT = 0, nearFinds = [], findsT = 0, lastAbs = null;
  const islandOf = (id) => regionIslands().find((I) => I.id === id);
  const genOf = (I) => G().beach.gen[I.id] | 0;
  /** A storm has passed this island: its beaches are renewed. power 0..1. */
  api.stormEnded = (id, power = 0.5) => {
    const a = G(); a.beach.gen[id] = (a.beach.gen[id] | 0) + 1; a.beach.power[id] = power; delete a.beach.taken[id];
    const I = islandOf(id); if (I && hyp(I.x - focusX, I.z - focusZ) < I.r + 900) notice(`The storm has passed ${I.name}. The tide has left new things on the beach.`);
    state.emit('change');
  };
  /** The finds lying on island I now (not yet taken), or [] while its shore is still being surveyed. */
  api.findsOn = (I) => {
    const sh = shores.get(I.id); if (!sh || !sh.done) return [];
    const a = G(), gen = genOf(I), taken = a.beach.taken[I.id] && a.beach.taken[I.id].gen === gen ? a.beach.taken[I.id].ids : [];
    if (!sh.list || sh.gen !== gen) { sh.list = findsFor(I, gen, a.beach.power[I.id] || 0, sh.points, state.g); sh.gen = gen; }
    return sh.list.filter((f) => !taken.includes(f.i));
  };
  api.surveyNow = (I) => { const sh = shores.get(I.id) || (shores.set(I.id, { points: [], k: 0, done: false }), shores.get(I.id)); sh.points = shorePoints(gnd, I); sh.done = true; sh.list = null; return sh.points.length; };
  function survey(I) {
    let sh = shores.get(I.id); if (!sh) { sh = { points: [], k: 0, done: false }; shores.set(I.id, sh); }
    if (sh.done) return;
    // up to 12 rays a frame, fewer once they have taken a millisecond (a ray across Ringwater is a thousand steps)
    for (let n = 0, t0 = performance.now(); n < 12 && (n === 0 || performance.now() - t0 < 1); n++, sh.k++) sh.points.push(...shorePoints(gnd, I, sh.k, sh.k + 1));
    if (sh.k >= 240) { sh.done = true; sh.list = null; }
  }
  const pocketTotal = () => Object.values(G().pocket).reduce((p, q) => p + q, 0);
  const lc = (n) => (/^(Tavari)/.test(n) ? n : n[0].toLowerCase() + n.slice(1));
  /** Take a find (by its record) into the pocket or the bag. Returns { ok, text }. */
  api.takeFind = (I, f) => {
    const a = G(), def = FIND[f.id], name = findName(def, state.g);
    if (isCommon(f.id)) {
      if (pocketTotal() >= TUNE.pocketMax) return { ok: false, text: `Your pocket is full of small finds (${TUNE.pocketMax}). Sell some at the market's Shore tab.` };
      a.pocket[f.id] = (a.pocket[f.id] | 0) + 1;
    } else {
      const where = state.addLoot({ speciesId: 'loot-find-' + f.id, name, length: 0.1, weight: 0.1, loot: 'find-' + f.id });
      if (!where) return { ok: false, text: 'Your bag is full. Sell or put away a fish first.' };
    }
    const t = a.beach.taken[I.id]; if (!t || t.gen !== genOf(I)) a.beach.taken[I.id] = { gen: genOf(I), ids: [f.i] }; else t.ids.push(f.i);
    a.stats.finds++; state.emit('change');
    return { ok: true, text: `${name}. ${def.text}${isCommon(f.id) ? '' : ` (${def.rarity})`}` };
  };
  api.nearestFind = (x, z, r = TUNE.findReach) => {
    let best = null, bd = r;
    for (const f of nearFinds) { const d = hyp(f.x - x, f.z - z); if (d < bd) { bd = d; best = f; } }
    return best;
  };
  // E takes a find only while the line says so: with another prompt up, E is for that. A find beats the plain way aboard, and one right at her
  // feet beats any prompt, so none is out of reach beside a bench or a door. With no room for it, it never stands in front of something else.
  let shownFind = null, shownText = '';
  const roomFor = (f) => (isCommon(f.id) ? pocketTotal() < TUNE.pocketMax : !state.bagFull());
  api.onInteract(() => {
    const f = shownFind; if (!player || player.mode !== 'walk' || !f || player.prompt !== shownText || !nearFinds.includes(f)) return false;
    const r = api.takeFind(f.island, f); say(r.text); if (r.ok) { shownFind = null; nearFinds = nearFinds.filter((q) => q !== f); view && view.setFinds && view.setFinds(nearFinds); }
    return true;
  });
  api.onNear(() => {
    shownFind = null; if (!player || player.mode !== 'walk') return;
    const x = player.position.x, z = player.position.z, f = api.nearestFind(x, z); if (!f) return;
    if (player.prompt && !(roomFor(f) && (isPlainPrompt(player.prompt) || hyp(f.x - x, f.z - z) < TUNE.findAtFeet))) return;
    shownFind = f; player.prompt = shownText = `E pick up ${lc(findName(FIND[f.id], state.g))}`;
  });
  api.addShoreSection(() => {
    const a = G(), ids = Object.keys(a.pocket).filter((k) => a.pocket[k] > 0); let total = 0, n = 0;
    const rows = ids.map((k) => { const f = FIND[k], c = a.pocket[k]; total += f.price * c; n += c; return `<div class="twd-row"><div><b>${esc(findName(f, state.g))}</b><span>${esc(f.text)}</span><small>${c} in your pocket, ${f.price} coins each</small></div>
      <button data-act="shore-sell1" data-id="${k}" data-key="sh-s-${k}">Sell <small>${f.price * c}</small></button></div>`; }).join('');
    return `<section class="twd-shop"><h3>Things from the beach</h3><p class="q">Small finds go in your pocket, ${TUNE.pocketMax} in all, and do not use a bag slot. Walk the wrack line of a beach after a storm and press E to pick things up.</p>
      ${ids.length ? rows + `<div class="twd-row"><div><b>${n} finds</b></div><button class="go" data-act="shore-sellall" data-key="sh-sa">Sell all <small>${total}</small></button></div>` : '<p class="q">Your pocket is empty.</p>'}</section>`;
  });
  api.sellPocket = (id = null) => {
    const a = G(); let total = 0, n = 0;
    for (const k of Object.keys(a.pocket)) { if (id && k !== id) continue; const c = a.pocket[k] | 0; if (!c || !FIND[k]) continue; total += FIND[k].price * c; n += c; delete a.pocket[k]; }
    if (total) { state.addMoney(total); state.g.stats.sold += n; state.g.stats.earned += total; state.emit('change'); }
    return { n, total };
  };
  api.shoreActs.push((act, d) => {
    if (act === 'shore-sellall' || act === 'shore-sell1') { const r = api.sellPocket(act === 'shore-sell1' ? d.id : null); return r.n ? { note: `Sold ${r.n} ${r.n === 1 ? 'find' : 'finds'} for ${r.total} coins.` } : { note: 'Nothing to sell.', bad: true }; }
    return undefined;
  });
  let focusX = 0, focusZ = 0;
  api.addUpdater((dt, t, focus) => {
    focusX = focus.x; focusZ = focus.z;
    // storms: read each island's weather now and then; after a jump of the clock (sleep, travel) look at the whole stretch in between
    if (weather && (stormT -= dt) <= 0) {
      stormT = TUNE.stormCheck;
      const now = absTime(state.g), from = lastAbs == null || now < lastAbs || now - lastAbs > 4 * DAY_SECONDS ? now : lastAbs;
      for (const I of regionIslands()) {
        let st = stormSt.get(I.id); if (!st) { st = { on: false, max: 0 }; stormSt.set(I.id, st); }
        let p = 0; for (let T = from; ; T += 100) { const w = Math.min(T, now), q = stormStep(st, weather.at(I.x, I.z, w).sigma); if (q > p) p = q; if (w >= now) break; }
        if (p > 0) api.stormEnded(I.id, p);
      }
      lastAbs = now;
    }
    // beaches near you: survey the shore (a few rays a frame), then show what is there
    for (const I of regionIslands()) if (hyp(I.x - focus.x, I.z - focus.z) < I.r * 1.15 + TUNE.findNear) survey(I);
    if ((findsT -= dt) <= 0) {
      findsT = 0.4; nearFinds = [];
      for (const I of regionIslands()) if (shores.get(I.id) && shores.get(I.id).done && hyp(I.x - focus.x, I.z - focus.z) < I.r * 1.15 + 150) for (const f of api.findsOn(I)) if (hyp(f.x - focus.x, f.z - focus.z) < 150) { f.island = I; nearFinds.push(f); }
      view && view.setFinds && view.setFinds(nearFinds);
    }
  });
  api.onReload(() => { shores.clear(); stormSt.clear(); nearFinds = []; findsT = 0; lastAbs = null; });

  // ---- 3. debris, 4. frenzies, 5. the bird on the rail
  const absNow = () => absTime(state.g);
  let debrisT = 0, debris = [], seenNow = new Set(), frenzyT = 0, frenzy = null, frenzyAt = new Map(), joined = new Set();
  // Debris is hashed by global place (local + ORIGIN; exactly the same at ORIGIN 0), so a shift of the origin changes no log.
  const gndG = (x, z) => world.groundAt(x - ORIGIN.x, z - ORIGIN.z);
  const debrisLocal = (x, z, r, abs) => {
    const out = debrisNear(gndG, x + ORIGIN.x, z + ORIGIN.z, r, abs);
    if (ORIGIN.x || ORIGIN.z) for (const d of out) { d.x -= ORIGIN.x; d.z -= ORIGIN.z; }
    return out;
  };
  api.debrisNear = (x, z, r) => debrisLocal(x, z, r, absNow());
  /** Multiplier on the mean wait for a bite at (x, z) from debris and frenzies, 1 = none (fishing may multiply its wait by it). */
  api.biteBoost = (x, z) => {
    let k = 1;
    for (const d of debris) if (hyp(d.x - x, d.z - z) < 40) k = Math.min(k, DEBRIS_BOOST[d.kind]);
    if (frenzy && hyp(frenzy.x - x, frenzy.z - z) < TUNE.frenzyJoin * 1.4) k = Math.min(k, 0.3);
    return k;
  };
  const bird = { on: false, side: 1, z: 0, ph: 'perch', t: 0, until: 0 };
  api.bird = bird;
  // The origin moved (origin.js): the logs in sight and the frenzy move by (-dx, -dz) (the view draws them from this list each
  // frame). Pots stay: they are saved in the home sea's frame and are set near its islands.
  api.offShift = onShift((dx, dz) => {
    for (const d of debris) { d.x -= dx; d.z -= dz; }
    if (frenzy) { frenzy.x -= dx; frenzy.z -= dz; }
    focusX -= dx; focusZ -= dz;
  }, 'activities');
  const aboard = () => player && (player.mode === 'helm' || player.mode === 'crew');
  api.landBird = (side = 1, z = -0.8, stay = null) => {
    Object.assign(bird, { on: true, side, z, ph: 'arrive', t: 0, until: stay ?? birdStay(0.5) }); G().stats.birds++;
    notice('A tired seabird flaps in and lands on the rail. Keep still and it will rest a while.', () => bird.on && bird.ph !== 'leave');
  };
  api.birdLeaves = (why) => { if (!bird.on || bird.ph === 'leave') return; bird.ph = 'leave'; bird.t = 0; if (why) say(why); };
  api.addUpdater((dt, t, focus) => {
    const abs = absNow();
    // debris
    if (!(guided() && noteHeld('debris')) && (debrisT -= dt) <= 0) {
      debrisT = 0.5; debris = debrisLocal(focus.x, focus.z, 320, abs).slice();
      view && view.setDebris && view.setDebris(debris);
      for (const d of debris) if (!seenNow.has(d.id) && hyp(d.x - focus.x, d.z - focus.z) < TUNE.debrisSee * SKILL_FX.spot && d.fade > 0.9) {
        seenNow.add(d.id); const A = G(); if (!A.seen.debris[d.id]) { A.seen.debris[d.id] = 1; const ks = Object.keys(A.seen.debris); if (ks.length > 40) delete A.seen.debris[ks[0]]; A.stats.debris++; }
        notice(DEBRIS_TEXT[d.kind], () => debris.some((e) => e.id === d.id));
      }
      if (seenNow.size > 200) seenNow = new Set([...seenNow].slice(-60));
    }
    // frenzies
    if (schools && !(guided() && noteHeld('frenzy')) && (frenzyT -= dt) <= 0) {
      frenzyT = 1;
      let best = null; for (const b of schools.baitBalls(focus.x, focus.z, TUNE.frenzySee * SKILL_FX.spot)) if (b.formed && b.boil >= TUNE.frenzyBoil) { best = b; break; }
      frenzy = best ? { id: best.id, x: best.x, z: best.z, boil: best.boil } : null;
      if (frenzy) {
        const d = hyp(frenzy.x - focus.x, frenzy.z - focus.z);
        if (!frenzyAt.has(frenzy.id)) { frenzyAt.set(frenzy.id, { t: abs, d }); if (d > TUNE.frenzyJoin) { const id = frenzy.id; notice(frenzyText(focus.x, focus.z, frenzy), () => frenzy?.id === id && !joined.has(id)); } }
        if (d <= TUNE.frenzyJoin && !joined.has(frenzy.id)) {
          joined.add(frenzy.id); const A = G(), t0 = frenzyAt.get(frenzy.id); A.stats.frenzies++;
          const secs = t0 && t0.d > TUNE.frenzyJoin ? abs - t0.t : 0; if (secs > 0 && (!A.stats.frenzyBest || secs < A.stats.frenzyBest)) A.stats.frenzyBest = Math.round(secs);
          const id = frenzy.id; notice(secs > 0 ? `You are in the frenzy, ${gameMinutes(secs)} after you saw it. Fish bite fast here.` : 'You are in the frenzy. Fish bite fast here.', () => frenzy?.id === id && hyp(frenzy.x - focusX, frenzy.z - focusZ) <= TUNE.frenzyJoin * 1.4);
        }
      }
      if (frenzyAt.size > 60) frenzyAt.clear();
    }
    // the bird
    if (bird.on) {
      bird.t += dt;
      if (bird.ph === 'arrive' && bird.t > 2.6) { bird.ph = 'perch'; bird.t = 0; }
      else if (bird.ph === 'perch') {
        if (bird.t > bird.until) api.birdLeaves('The seabird shakes itself and flies off, rested.');
        else if (!aboard() || (weather && weather.state.storm > 0.6)) api.birdLeaves();
        else if (player.mode === 'crew' && !player.indoors) { const l = local(player.position.x, player.position.z), pp = view && view.perchLocal ? view.perchLocal(bird.side, bird.z) : { x: bird.side * 0.95, z: bird.z }; if (hyp(l.x - pp.x, l.z - pp.z) < TUNE.birdScare) api.birdLeaves('The seabird startles and flies off.'); }
      } else if (bird.ph === 'leave' && bird.t > 3) bird.on = false;
    } else if (aboard() && boat && weather && !api.noBird) {   // co-op guest (coophome.js): the bird is the host's
      const coast = islandNear(boat.position.x, boat.position.z, 0).dist, p = birdChance(coast, state.hour(), weather.state.wind.speed) * dt;
      if (p > 0 && (birdRng() < p)) api.landBird(birdRng() < 0.5 ? -1 : 1, -0.5 + birdRng() * 1.4, birdStay(birdRng()));
    }
    view && view.setBird && view.setBird(bird);
  });
  let birdSeed = 12345; const birdRng = () => { birdSeed = (birdSeed * 1664525 + 1013904223) >>> 0; return birdSeed / 4294967296; };
  api.onReload(() => { debris = []; seenNow = new Set(); frenzy = null; frenzyAt.clear(); joined.clear(); bird.on = false; debrisT = 0; });
  api.frenzy = () => frenzy;

  // ---- 6. shaking trees
  const palms = new Map();    // island id -> [{ x, z, key }] of the island's loaded palms
  let palmT = 0, nearPalm = null;
  const gatherPalms = (rec) => {
    const out = [];
    if (rec.id === 'home') { for (const p of world.palms || []) out.push({ x: p[0], z: p[1], key: palmKey('home', p[0], p[1]) }); return out; }
    const e = world._islands && world._islands.list && world._islands.list.find((q) => q.I.id === rec.id), grp = e && e.res && e.res.group; if (!grp || !grp.traverse) return out;
    grp.traverse((o) => { if (!o.isInstancedMesh || !o.name.startsWith('isle-palm')) return; const A = o.instanceMatrix.array, n = Math.min(o.userData.all ?? o.count, 500); for (let k = 0; k < n; k++) out.push({ x: A[k * 16 + 12], z: A[k * 16 + 14], key: palmKey(rec.id, A[k * 16 + 12], A[k * 16 + 14]) }); });
    return out;
  };
  api.palmsOf = (id) => palms.get(id) || [];
  api.nearestPalm = (x, z, r = TUNE.palmReach) => { let best = null, bd = r; for (const L of palms.values()) for (const p of L) { const d = hyp(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } } return best; };
  /** Shake palm p. Returns { ok, text }. */
  api.shakePalm = (p) => {
    const a = G(), day = state.g.day;
    if (!palmReady(a, p.key, day)) return { ok: false, text: 'Nothing falls. Someone has shaken this palm lately: give it a few days.' };
    const fruit = palmYield(p.key, day); if (pocketTotal() + fruit.length > TUNE.pocketMax) return { ok: false, text: `Your pocket is full (${TUNE.pocketMax}). Sell some finds at the market's Shore tab first.` };
    for (const id of fruit) a.pocket[id] = (a.pocket[id] | 0) + 1;
    a.trees[p.key] = day; a.stats.coconuts += fruit.length; const keys = Object.keys(a.trees); if (keys.length > 400) delete a.trees[keys[0]];
    view && view.dropFruit && view.dropFruit(p.x, world.groundAt(p.x, p.z), p.z, fruit.length); state.emit('change');
    const n = fruit.length, green = fruit.filter((f) => f === 'greencoconut').length;
    return { ok: true, text: `You shake the palm and ${n === 1 ? 'a coconut thumps' : `${n} coconuts thump`} onto the sand${green ? `, ${green === 1 ? 'one of them a green one' : 'green ones among them'}` : ''}.` };
  };
  api.onInteract(() => {
    if (!player || player.mode !== 'walk' || !nearPalm) return false;
    say(api.shakePalm(nearPalm).text); return true;
  });
  api.onNear(() => { if (player && player.mode === 'walk' && !player.prompt) { nearPalm = api.nearestPalm(player.position.x, player.position.z); if (nearPalm) player.prompt = 'E shake the palm'; } else nearPalm = null; });
  api.addUpdater((dt, t, focus) => {
    if ((palmT -= dt) > 0) return; palmT = 2;
    const loaded = new Set();
    for (const rec of world.islands || []) {
      if (!rec.loaded) continue; loaded.add(rec.id);
      if (!palms.has(rec.id)) palms.set(rec.id, gatherPalms(rec));
    }
    for (const id of [...palms.keys()]) if (!loaded.has(id)) palms.delete(id);
  });
  api.onReload(() => { palms.clear(); palmT = 0; nearPalm = null; });

  // ---- 7. campfire nights
  api.peerFires = [];   // co-op (coophome.js): the other players' fires, which anyone may sit at
  const fireSites = () => { const a = G(), out = []; if (world.fire) out.push({ x: world.fire.x, z: world.fire.z, home: true }); if (a.fire) out.push({ x: a.fire.x, z: a.fire.z, home: false }); for (const f of api.peerFires) out.push(f); return out; };
  const nearFire = (x, z) => { for (const s of fireSites()) if (hyp(s.x - x, s.z - z) <= TUNE.fireReach) return s; return null; };
  const woodCount = () => Object.entries(G().pocket).reduce((p, [k, c]) => p + (isWood(k) ? c : 0), 0);
  const takeWood = (n) => { const a = G(); for (const k of Object.keys(a.pocket)) { if (!isWood(k)) continue; while (n > 0 && a.pocket[k] > 0) { a.pocket[k]--; n--; } if (!a.pocket[k]) delete a.pocket[k]; } };
  const evening = () => isEvening(state.hour());
  const rainNow = () => (weather ? weather.state.rain : 0);
  api.canLight = (x, z) => {
    const a = G();
    if (!isBeach(gnd, x, z)) return { ok: false, text: 'Light a fire on a beach, on dry sand above the tide.' };
    if (world.fire && hyp(x - world.fire.x, z - world.fire.z) < TUNE.fireSite) return { ok: false, text: 'The camp fire on Driftwood Key is close: sit at that one.' };
    if (a.fire && hyp(x - a.fire.x, z - a.fire.z) < 6) return { ok: false, text: 'There is a fire here already.' };
    if (rainNow() > TUNE.fireRain) return { ok: false, text: 'The rain would put a fire out. Wait for it to ease.' };
    if (woodCount() < TUNE.fireWood) return { ok: false, text: `A fire needs ${TUNE.fireWood} pieces of driftwood. Look along the wrack line after a storm: forked driftwood, a cedar slat, a knot or a grey root will do.` };
    return { ok: true };
  };
  api.lightFire = (x, z) => {
    const r = api.canLight(x, z); if (!r.ok) return r;
    takeWood(TUNE.fireWood); const a = G(), abs = absNow();
    a.fire = { x: +x.toFixed(2), z: +z.toFixed(2), lit: abs, until: abs + TUNE.fireHours / 24 * DAY_SECONDS };
    view && view.setFire && view.setFire(a.fire); state.emit('change');
    return { ok: true, text: 'You pile the driftwood and light it. The fire catches and the sand glows orange.' };
  };
  const putOut = (why) => { const a = G(); if (!a.fire) return; a.fire = null; view && view.setFire && view.setFire(null); if (why) say(why); };
  const nightState = () => { const a = G(), id = nightOf(state.g); if (!a.fireNight || a.fireNight.id !== id) a.fireNight = { id, heard: false, cooked: 0 }; return a.fireNight; };
  const rawFish = () => state.g.bag.filter((f) => !f.loot && !f.cooked).sort((p, q) => p.weight - q.weight)[0];
  let lines = [], lineT = 0;
  api.tellStory = () => {
    const a = G(), i = nextStory(a.heard, state.g), st = STORIES[i]; if (!a.heard.includes(i)) a.heard.push(i); else if (a.heard.length >= STORIES.length) a.heard = [i];
    nightState().heard = true; a.stats.stories++; lines = storyLines(st); lineT = 0; say(lines.shift()); lineT = 3.3; return st;
  };
  /** Cook a fish from the bag on a stick and eat it: the one with that id (the cook panel's fire tab), or the lightest raw fish. In
   *  survival mode it feeds you: 'eat' is what modes.js listens for. */
  api.cookFish = (id) => {
    const f = id == null ? rawFish() : state.g.bag.find((q) => q.id === id && !q.loot); if (!f) return { ok: false, text: 'You have no fish to cook.' };
    state.removeFish([f.id]); const a = G(); a.stats.meals++; nightState().cooked++; state.emit('meal', f);
    state.emit('eat', { name: `the ${f.name.toLowerCase()}`, food: TUNE.fireMeal }); state.emit('change');
    return { ok: true, text: `You cook the ${f.name.toLowerCase()} on a green stick over the coals and eat it. It tastes of smoke and salt.` };
  };
  api.sleepByFire = () => {
    if (weather && weather.state.storm > TUNE.sleepStorm) return { ok: false, text: 'The wind is too hard to sleep out here. Wait for the storm to pass.' };
    const C = coopHub.inst; if (C && C.sleepGate('fire', () => { const r2 = api.sleepByFire(); say(r2.text); })) return { ok: true, text: 'You lie down by the fire.' };   // co-op: everyone turns in first
    const a = G(); a.stats.nights++; putOut(); state.sleep(); lastAbs = null;
    return { ok: true, text: 'You sleep on the sand by the fire. At dawn it is cold ash, and the sea is quiet.' };
  };
  /** The one thing E does at a lit fire right now: 'story' | 'cook' | 'sleep' | null. */
  const fireAction = () => { if (!evening()) return null; const n = nightState(); if (!n.heard) return 'story'; if (rawFish()) return 'cook'; return 'sleep'; };
  api.fireAction = fireAction;
  /** Phase 14: what the cook panel (cooking.js, its fire tab) asks of a fire: is it evening, has tonight's story been told, and the
   *  story and sleep themselves. The Driftwood Key fire is cooking.js's own interactable (the campfire, or the home kitchen with its
   *  smokehouse and racks), so E there opens the cook panel and the story and the night's sleep are in that panel. */
  api.fire = { evening: () => evening(), heard: () => nightState().heard, story: () => api.tellStory(), sleep: () => api.sleepByFire(), cook: (id) => api.cookFish(id) };
  // A beach fire (yours or a friend's) opens the same cook panel as the campfire, with the fire tab (A-02): a fish is cooked only
  // when you pick it there. With no cook panel (a test, a stripped build) E tells the story, then sleeps; it never eats a fish.
  const cookPanel = () => cooking || (typeof window !== 'undefined' && window.__tw && window.__tw.cooking) || null;
  let firePrompt = '';   // the fire's own line: under any other prompt (the boat, a quest, a find) E is not for the fire
  api.onInteract(() => {
    if (!player || player.mode !== 'walk' || SHARED.indoors.value > 0.5 || (player.prompt && player.prompt !== firePrompt)) return false;
    const x = player.position.x, z = player.position.z, site = nearFire(x, z);
    if (site && site.home) return false;   // the Driftwood Key fire: cooking.js answers E there (A-01)
    if (site) {
      const C = cookPanel(); if (C && typeof C.open === 'function' && C.open('station', 'campfire', { fire: true })) return true;
      if (!evening()) { say('The fire crackles. It is too early to settle in: come back after dusk.'); return true; }
      if (!nightState().heard) api.tellStory(); else say(api.sleepByFire().text);
      return true;
    }
    if (isBeach(gnd, x, z) && evening() && !api.nearestFind(x, z) && !nearPalm) {
      // the fire goes on the sand beside you, not under your feet: ahead if that is beach, else to a side, else behind
      let fx = x, fz = z; const f = player.facing || 0;
      for (const da of [0, 1.57, -1.57, 3.14]) { const ax = x + Math.sin(f + da) * TUNE.fireAhead, az = z + Math.cos(f + da) * TUNE.fireAhead; if (isBeach(gnd, ax, az)) { fx = ax; fz = az; break; } }
      const r = api.lightFire(fx, fz); say(r.text); return true;
    }
    return false;
  });
  api.onNear(() => {
    firePrompt = ''; if (!player || player.mode !== 'walk' || SHARED.indoors.value > 0.5 || player.prompt) return;   // (no fire on the floor of the shipwright's shed, which stands by the beach)
    fireLine(); firePrompt = player.prompt;
  });
  function fireLine() {
    const x = player.position.x, z = player.position.z;
    const near = nearFire(x, z); if (near && near.home) return;   // cooking.js puts up its own prompt at the Driftwood Key fire
    if (near) { const C = cookPanel(); player.prompt = C && typeof C.open === 'function' ? 'E sit by the fire' : !evening() ? '' : nightState().heard ? 'E sleep by the fire' : 'E listen to a story by the fire'; return; }
    if (evening() && isBeach(gnd, x, z) && !(world.fire && hyp(x - world.fire.x, z - world.fire.z) < TUNE.fireSite)) player.prompt = woodCount() >= TUNE.fireWood ? 'E light a campfire' : 'E gather driftwood for a fire';
  }
  api.addUpdater((dt) => {
    if (lines.length && (lineT -= dt) <= 0) { lineT = 3.3; say(lines.shift()); }
    const a = G(); if (!a.fire) return;
    const abs = absNow();
    if (abs >= a.fire.until) putOut(hyp(a.fire.x - focusX, a.fire.z - focusZ) < 40 ? 'The fire burns down to embers.' : '');
    else if (rainNow() > 0.8) putOut(hyp(a.fire.x - focusX, a.fire.z - focusZ) < 40 ? 'The rain puts the fire out.' : '');
  });
  api.onReload(() => { lines = []; lineT = 0; const a = G(); view && view.setFire && view.setFire(a.fire); });

  // ---- per frame
  function reload() {
    const a = G();
    if (Array.isArray(a.v3pots)) { for (const p of a.pots) Object.assign(p, potPlace(p, a.v3pots, -gnd(p.x, p.z))); delete a.v3pots; }   // (a save of before the seas were one)
    if (view && view.reset) view.reset();
    for (const p of a.pots) view && view.potAdded && view.potAdded(p);
    for (const f of loaders) f();
  }
  api.update = (dt, t, focus) => {
    T += dt;
    if (view && view.update) view.update(dt, t, focus, { pots: G().pots, ready: (p) => potReady(p, state.g) || !!p.catch });
    for (const f of updaters) f(dt, t, focus);
  };
  api.status = () => { const a = G(); return { pots: a.pots.map((p) => ({ id: p.id, x: p.x, z: p.z, depth: p.depth, zone: p.zone, ready: potReady(p, state.g) })), potsOwned: a.potsOwned, stats: { ...a.stats } }; };
  api.keys = null;   // index.html: the held keys, for hauling a pot
  api.reload = reload;
  state.on('load', reload);
  hook();
  G();
  reload();
  return api;
}

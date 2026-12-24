// Tidewright: Driftwood Key, your home island (agent home, Phase 6). Claim the Key, then build on its plots with coins and
// materials: twelve buildings, each with three steps (docs/drafts/phase6-boat-home-skills.md section C). The look of the
// buildings is in home-look.js; this file holds the numbers, the rules, the save, the build mode and the hooks.
//
// ───────────────────────────── API for other modules ─────────────────────────────
// const home = createHome({ scene, world, state, player, camera, net, sharedW, market, clock });   (window.__tw.home)
//
// Reading the Key (in co-op a guest reads the host's island):
//   home.claimed                      true once the Key is claimed
//   home.has(id)                      true when building `id` stands (level 1 or more)
//   home.level(id)                    0 (not built) .. 3
//   home.capacity(id)                 numbers for the level built, e.g. { racks: 4 } (CAPACITY below; {} when not built)
//   home.spot(id, name)               a named place at a building in world space { x, y, z } or null. Names per building:
//                                       house: door, bed · smokehouse: door, racks, fire, bench (level 3) · workshop: door, bench
//                                       boatshed: door, slip, winch · docks: root, end, steps, berthZ · garden: gate, beds
//                                       aquarium: door, pool, view · carepen: door, pen, gate, tidal · trophy: door, wall
//                                       lookout: door, ladder, top · icehouse: door, bench (level 3) · netloft: door, rack
//   home.building                     the build going up { id, level, t } or null (a getter; wildlife.js reads a plot with plot(id) and has(id))
//   home.plot(id)                     the plot { id, x, z, ry, y, w, d } (where it stands or will stand)
//   home.berths()                     docks: [{ x, z, y, heading, side }] where a boat lies alongside the jetty (agent dock)
//   home.jetty()                      the jetty deck as world rectangles in its frame { root: {x,z}, heading, len, hw, y } or null
//   home.homes()                      places villagers can live: [{ building, beds }] (agent people; the house's spare beds)
//   home.jobs()                       jobs the buildings offer: [{ building, job, slots }] (agent people)
//   home.crops()                      garden produce in store: { herbs: 4, onion: 2, ... } (agent cook)
//   home.takeCrop(id, n)              take up to n of a crop from the store; returns how many were taken
//   home.trophies()                   the mounted fish: [{ speciesId, name, kg, len, day }] biggest first
//   home.materials()                  { timber: 12, stone: 0, ... }
//   home.addMaterial(id, n)           add (or with n < 0 take) building materials; returns the new count
// Events (fn gets the details):
//   home.on('claim', fn())            the Key was claimed
//   home.on('built', fn(id, level))   a building finished going up (also state.emit('home-built', id, level))
//   home.on('change', fn())           anything about the Key changed (levels, materials, crops, trophies)
// Also: home.boatGround(x, z) (the jetty and the boat shed are solid to boats), home.update(dt, t, focus), home.open(id),
// home.build(id, { free }) (tests), home.shopHtml() / home.shopAct(a, d) (the Gullhaven chandlery sells materials).
//
// Save: state.g.home (defaultHome below; migrateHome fills in anything an older save lacks).
// Co-op (agent coophome, rules in coophome.js): the host owns the island and publishes it in sharedW.home: { c claimed, l levels,
// m trophies, mt the Key's materials, f the Key fund, cr the garden store, b the build going up [building, level, tenths of s] }.
// A guest sees the host's buildings and the build going up, gathers and buys materials for its own store, and can give
// materials and coins to the Key (requests hGive, hFund; back to the guest if the host leaves first). A guest starts a build
// (hBuild) only when the Key fund and the Key's store pay all of it; the host's builds take the fund first, then his purse.
// A garden pick (hPick) gives the guest half of what is ripe (coophome pickShare). Saved: h.fund (coins) and h.gifts
// ({ name: coins }, the last eight givers).
// Test hook: ?home=all claims the Key and shows every building at its finest step (not saved).
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import * as THREE from 'three';
import * as Kit from './town-kit.js';
import * as S from './shore.js';
import { SHARED } from './shared.js';
import { drawBuilding, drawCrops, farShell, floorOf, toWorld, roomSolid, BUILDING_IDS, KEEPSAKES } from './home-look.js';
import { groundPlots } from './home-ground.js';
import { grainOf, grainMaterial } from './grain.js';
import { COVERS, coverOf } from './boom-cover.js';   // porch roofs and lamps, for the camera
import { leafTarget, leavesNow } from './town-leaves.js';   // garden plants as leaf cards
import { coopHub } from './coophome.js';
import { trophyPlace, poolPlace } from './open-rooms.js';
import { oneRoom } from './town-rooms.js';   // the room in the house: its furniture and its light
import { REQ_FULL } from './net.js';   // the line when the host has not answered a guest's last requests
import { encodeCounts, decodeCounts, payBuild, guestPays, giftOf, missingMats, pickShare, coinsMayPass, COOP_RULES } from './coophome-rules.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys
import { homeLayer, atHome } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside
import { iceList, iceUsed, cleanIce, iceStore, iceTake, HOME_PERKS } from './home-perks.js';   // what the buildings do in play
import { chandRow } from './chandlery-ui.js';   // the chandlery's one table row (Buy button, price, what is missing)

// ═════════════════════════════ numbers (one place, for the economy agent) ═════════════════════════════
/** The prevailing wind blows TOWARD this bearing (ocean.js WIND_DIR, radians, x = sin, z = cos): from the north-west. */
export const WIND_TOWARD = 0.8;
/** Building materials. price: coins per unit at Gullhaven (null: not sold there). lot: units per purchase. */
export const MATERIALS = {
  driftwood: { name: 'Driftwood', price: null, lot: 0, from: 'Gather it on the Driftwood Key beaches.' },
  thatch:    { name: 'Palm thatch', price: 2, lot: 10, from: 'Gather fallen fronds under the Key\'s palms, or order it at the Gullhaven chandlery from the basket maker.' },
  stone:     { name: 'Building stone', price: 3, lot: 10, from: 'Gather it on the Key\'s rocky beach, or order dressed stone at the Gullhaven chandlery.' },
  timber:    { name: 'Sawn timber', price: 6, lot: 10, from: 'Order it at the Gullhaven chandlery from the sawyer, or salvage planks from the old wreck on the home reef.' },
  rope:      { name: 'Rope', price: 5, lot: 5, from: 'Order it at the Gullhaven chandlery from the ropemaker, or salvage it from the old wreck.' },
  iron:      { name: 'Nails and ironwork', price: 8, lot: 5, from: 'Order it at the Gullhaven chandlery from the smith, or salvage it from the old wreck.' },
  brick:     { name: 'Brick', price: 2, lot: 20, from: 'Order it at the Gullhaven chandlery: it comes in on the trading boats.' },
  glass:     { name: 'Glass panes', price: 20, lot: 2, from: 'Buy it at the Gullhaven chandlery.' },
};
export const MATERIAL_IDS = Object.keys(MATERIALS);
/** Gathering on the Key (spots refill each morning) and salvage from the old wreck on the home reef (once a day). */
export const GATHER = {
  driftwood: { spots: 8, yield: [2, 3], label: 'gather driftwood' },
  stone:     { spots: 6, yield: [2, 4], label: 'gather building stone' },
  thatch:    { spots: 8, yield: [2, 3], label: 'gather palm fronds for thatch' },
  salvage:   { timber: 6, iron: 3, rope: 2, reach: 7, label: 'salvage planks, rope and ironwork from the wreck' },
};
/** Claiming the Key: free, a few minutes of walking. */
export const CLAIM = { coins: 0, x: -5, z: -21 };
/** Seconds a building takes to go up once paid for. */
export const BUILD_SECONDS = 7;
/** The house's room is drawn within this of the camera (m). */
const ROOM_D = 18;
// The twelve buildings. Coins from docs/PROGRESSION.md section 3.3 (first step; later steps cost more, about 2.5 and 5 times);
// care pen, ice house and net loft are not in that table: priced alongside. needs: what must stand first (building: level).
// Names and texts: docs/drafts/phase6-boat-home-skills.md section C.
export const BUILDINGS = {
  house: { name: 'House', levels: [
    { name: 'Shore hut', text: 'A timber room with a palm roof gives you a dry bed and somewhere to hang your coat.', coins: 1200, mats: { driftwood: 10, thatch: 12, rope: 4 } },
    { name: 'Shuttered cottage', text: 'Hinged shutters and a stone hearth make the room easier to live in through wet weather.', coins: 3000, mats: { timber: 30, stone: 24, iron: 8 }, needs: { workshop: 1 } },
    { name: 'Veranda house', text: 'A covered veranda runs along the front, and a spare room gives visiting crew somewhere to sleep.', coins: 6500, mats: { timber: 60, stone: 20, iron: 16, glass: 6 }, needs: { workshop: 2 } }] },
  smokehouse: { name: 'Smokehouse', levels: [
    { name: 'Smoke shed', text: 'A low timber shed has a fire pit and bars for hanging fish.', coins: 900, mats: { driftwood: 8, timber: 6, thatch: 6 }, needs: { house: 1 } },
    { name: 'Brick smokehouse', text: 'A brick firebox sends smoke into a closed chamber where the racks are sheltered from the wind.', coins: 2400, mats: { brick: 120, timber: 12, iron: 6 }, needs: { workshop: 1 } },
    { name: 'Curing house', text: 'A covered salting bench and a dry store sit beside the smoke room. The keeper can prepare the next catch while the racks are full.', coins: 5000, mats: { timber: 30, stone: 20, brick: 40 }, needs: { workshop: 2 } }] },
  workshop: { name: 'Workshop', levels: [
    { name: 'Work shelter', text: 'A roof over a rough bench gives small repairs a dry place.', coins: 1500, mats: { timber: 14, thatch: 6, rope: 2 }, needs: { house: 1 } },
    { name: 'Tool shop', text: 'Shuttered walls surround a stout bench with a vice and pegs for tools.', coins: 3600, mats: { timber: 40, iron: 12, stone: 10 } },
    { name: 'Fitting workshop', text: 'A long assembly bench and a separate metalworking hearth give the island somewhere to make fittings as well as mend them.', coins: 7500, mats: { timber: 50, brick: 60, iron: 24 } }] },
  boatshed: { name: 'Boat shed', levels: [
    { name: 'Haul-out shed', text: 'A timber roof stands over a sloping slip, with a hand winch to draw small boats clear of the tide.', coins: 2000, mats: { timber: 40, rope: 10, iron: 10 }, needs: { docks: 1, workshop: 1 } },
    { name: 'Tidal repair dock', text: 'Stone walls and timber gates enclose a basin where a boat can settle on blocks as the tide falls.', coins: 5000, mats: { stone: 80, timber: 40, iron: 16 }, needs: { workshop: 2 } },
    { name: 'Covered dry dock', text: 'A high roof spans the main berth, and a hand pump clears the water left after the ebb. The boatwright can work under the hull through a shower.', coins: 10000, mats: { timber: 90, iron: 30, rope: 16 }, needs: { workshop: 3 } }] },
  docks: { name: 'Jetty', levels: [
    { name: 'Shore jetty', text: 'A short timber walk reaches past the stones and provides a ring for a bow line.', coins: 600, mats: { timber: 16, rope: 6, iron: 4 } },
    { name: 'Tide pier', text: 'The pier reaches deeper water and has steps at different heights for boarding as the tide changes.', coins: 1600, mats: { timber: 40, stone: 10, iron: 10, rope: 8 }, needs: { workshop: 1 } },
    { name: 'Outer landing', text: 'A wider end berth takes visiting traders, with a sheltered side for small boats and space to stack their cargo.', coins: 3600, mats: { timber: 70, iron: 18, rope: 12 }, needs: { workshop: 2 } }] },
  garden: { name: 'Garden', levels: [
    { name: 'Kitchen beds', text: 'Boards hold soil and compost above the beach sand. Herbs and onions grow within reach of the house.', coins: 250, mats: { driftwood: 6, stone: 4 }, needs: { house: 1 } },
    { name: 'Walled garden', text: 'A low stone wall shelters the beds from salt spray, and a rain barrel stands beside the gate.', coins: 1200, mats: { stone: 40, timber: 6 } },
    { name: 'Orchard garden', text: 'Fruit trees shade a path through the beds, and a covered bench gives seedlings somewhere to start out of the wind.', coins: 3000, mats: { timber: 16, stone: 10, glass: 4 } }] },
  aquarium: { name: 'Aquarium', levels: [
    { name: 'Viewing pool', text: 'A stone pool fed by the tide has a shaded edge where visitors can look down.', coins: 1800, mats: { stone: 40, thatch: 6 }, needs: { house: 1 } },
    { name: 'Reef and sand pools', text: 'Separate pools give the reef fish rock cover and leave open sand for bottom dwellers.', coins: 4500, mats: { stone: 60, timber: 10 } },
    { name: 'Tidewater aquarium', text: 'Deep basins receive fresh seawater through gated channels as the tide turns. Glass viewing panes show the fish at eye level.', coins: 9500, mats: { stone: 60, glass: 24, iron: 12 }, needs: { workshop: 2 } }] },
  carepen: { name: 'Care pen', levels: [
    { name: 'Quiet pen', text: 'A shaded enclosure with a dry perch gives injured shorebirds somewhere to rest.', coins: 700, mats: { driftwood: 10, thatch: 6, rope: 4 }, needs: { house: 1 } },
    { name: 'Recovery yard', text: 'A screened yard adds a shallow wash pool and separate shelter for animals that need quiet.', coins: 1800, mats: { timber: 20, stone: 10, rope: 6 } },
    { name: 'Shore care station', text: 'A fenced tidal pen gives recovering swimmers room to practise before release. A covered handling bay lets the carer work out of the rain.', coins: 4200, mats: { timber: 40, rope: 16, iron: 8 } }] },
  trophy: { name: 'Trophy wall', levels: [
    { name: 'Catch board', text: 'A broad plank under the eaves holds a mounted fish and a small plaque.', coins: 800, mats: { driftwood: 6, iron: 2 }, needs: { house: 1 } },
    { name: 'Trophy wall', text: 'Shallow shelves and a deeper roof give mounts and catch records shelter from spray.', coins: 2000, mats: { timber: 16, iron: 4 } },
    { name: 'Catch gallery', text: 'A dry room has wall space for mounts, drawings and photographs. A long bench lets visitors sit and read the plaques.', coins: 4500, mats: { timber: 30, stone: 20, glass: 8 } }] },
  lookout: { name: 'Lookout tower', levels: [
    { name: 'Lookout platform', text: 'A ladder reaches a timber platform high enough to see over the beach huts.', coins: 2000, mats: { timber: 24, rope: 8, iron: 4 }, needs: { house: 1 } },
    { name: 'Roofed lookout', text: 'A sheltered platform gives the watch a place to scan the channels in rain.', coins: 4000, mats: { timber: 16, thatch: 8, iron: 4 } },
    { name: 'Watch tower', text: 'A higher gallery has a clear view around the island, with signal flags and an oil lamp for passing word to boats.', coins: 8000, mats: { timber: 40, iron: 10, rope: 8, glass: 2 }, needs: { workshop: 2 } }] },
  icehouse: { name: 'Ice house', levels: [
    { name: 'Ice chest shed', text: 'A shaded shed holds an insulated chest for ice brought from the colder islands.', coins: 1000, mats: { timber: 12, thatch: 6 }, needs: { house: 1 } },
    { name: 'Banked ice store', text: 'An earth-banked room keeps blocks packed in sawdust, with a drain for meltwater.', coins: 2600, mats: { timber: 14, stone: 20 } },
    { name: 'Stone ice house', text: 'Thick walls and a double doorway shelter a deep ice store. A separate packing bench lets the keeper fill fish boxes without opening the store for long.', coins: 5500, mats: { stone: 80, timber: 10, iron: 6 } }] },
  netloft: { name: 'Net loft', levels: [
    { name: 'Net rack', text: 'A covered frame holds small nets off the sand while they drain.', coins: 600, mats: { driftwood: 8, rope: 4 }, needs: { house: 1 } },
    { name: 'Mending loft', text: 'An upstairs room has a long bench, drying poles and broad shutters for air.', coins: 1800, mats: { timber: 36, stone: 8, iron: 6 }, needs: { workshop: 1 } },
    { name: 'Full net loft', text: 'An overhead beam and hand tackle lift heavy wet nets from the landing. Clear floor space lets menders spread a whole panel and see where the mesh has torn.', coins: 4000, mats: { timber: 20, rope: 12, iron: 10 } }] },
};
export const IDS = Object.keys(BUILDINGS);
/**
 * Where each building stands (world metres; north is -z). ry turns the building: its front faces (sin ry, cos ry).
 * Laid out with the Key's plan (keyplan.js, layout wave W2; tests/home/browser.mjs and tests/layout/key-node.mjs check them): each land
 * building on its own terrace (keyplan.js PADS), facing the sea or a path. The house and the trophy room stand by the landing above the
 * jetty; the smokehouse, workshop, net loft and ice house down the lee slope to the boat yard, with the jetty, boat shed and aquarium at
 * the shore on the sheltered south-east side (in the lee of the island from the north-west wind, where the shelf runs out to boat
 * depth); the smokehouse downwind of the house; the lookout on the summit; the garden and the care pen on the south slope.
 * w, d: the body's footprint (the floor height is the highest ground under it). shore: a building that meets the sea (fixed floor y).
 */
export const PLOTS = {
  house:      { x: 11, z: -12, ry: 3.3, w: 7.6, d: 5.4 },
  trophy:     { x: -8, z: -14, ry: 2.9, w: 7.2, d: 3.8 },
  lookout:    { x: -1, z: -4, ry: 0, w: 3.4, d: 3.4 },
  garden:     { x: -11, z: 15, ry: 2.356, w: 9.4, d: 7.0 },
  smokehouse: { x: 25, z: 4, ry: 0.4, w: 4.2, d: 3.6 },
  workshop:   { x: 37, z: 8, ry: 1.2, w: 7.2, d: 4.4 },
  icehouse:   { x: 25, z: 27, ry: 0.57, w: 4.2, d: 3.8 },
  netloft:    { x: 33, z: 19.5, ry: 0.57, w: 5.6, d: 4.2 },
  docks:      { x: 39, z: 28, ry: 0.57, w: 2.4, d: 3, shore: true, y: 1.21 },
  boatshed:   { x: 53, z: 23, ry: 0.57, w: 6.4, d: 11, shore: true, y: 1.1 },
  aquarium:   { x: 19, z: 41, ry: 0.57, w: 9.2, d: 7, shore: true, y: 1.0 },
  carepen:    { x: -14, z: 39, ry: 0.15, w: 6.6, d: 5.2 },
};
/** What each step gives other systems (read with home.capacity(id)). */
export const CAPACITY = {
  house: { beds: [1, 2, 4] }, smokehouse: { racks: [2, 4, 8] }, workshop: { benches: [1, 2, 3] }, boatshed: { boats: [1, 1, 2], dryDock: [0, 1, 1] },
  docks: { berths: [2, 2, 3], length: [12, 26, 34] }, garden: { beds: [4, 4, 4] }, aquarium: { pools: [1, 2, 3], fish: [4, 10, 20] },
  carepen: { animals: [1, 3, 6], swimmers: [0, 0, 2] }, trophy: { mounts: [1, 4, 8] }, lookout: { range: [2500, 4000, 6000] },
  icehouse: { iceKg: [120, 300, 600] }, netloft: { nets: [2, 4, 8] },
};
/** Jobs the buildings offer to villagers (names from docs/drafts/phase6-people.md and the building texts). slots by level. */
export const JOBS = [
  { building: 'smokehouse', job: 'Smokehouse keeper', slots: [1, 1, 2] }, { building: 'garden', job: 'Gardener', slots: [1, 1, 2] },
  { building: 'garden', job: 'Water keeper', slots: [0, 1, 1] }, { building: 'netloft', job: 'Net mender', slots: [1, 1, 2] },
  { building: 'netloft', job: 'Sailmaker', slots: [0, 1, 1] }, { building: 'boatshed', job: 'Boatwright', slots: [1, 1, 2] },
  { building: 'docks', job: 'Landing keeper', slots: [0, 1, 1] }, { building: 'carepen', job: 'Carer', slots: [1, 1, 2] },
  { building: 'workshop', job: 'Basket maker', slots: [0, 1, 1] }, { building: 'icehouse', job: 'Ice house keeper', slots: [0, 1, 1] },
  { building: 'aquarium', job: 'Aquarium keeper', slots: [0, 1, 1] }, { building: 'lookout', job: 'Lookout', slots: [0, 1, 1] },
];
/** Garden crops (names from docs/drafts/recipes.md, species-uses-1.md and phase6-people.md). Grow each morning into the store, up to cap. */
export const CROPS = [
  { id: 'herbs', name: 'Wild herbs', level: 1, perDay: 3, cap: 12, col: '#5f9a3c' }, { id: 'onion', name: 'Onions', level: 1, perDay: 2, cap: 10, col: '#c9b26a' },
  { id: 'chives', name: 'Chives', level: 1, perDay: 2, cap: 8, col: '#4f8f3a' }, { id: 'mint', name: 'Mint', level: 1, perDay: 2, cap: 8, col: '#6fb85a' },
  { id: 'tomato', name: 'Tomatoes', level: 2, perDay: 2, cap: 10, col: '#d0462e' }, { id: 'pepper', name: 'Peppers', level: 2, perDay: 2, cap: 8, col: '#3f8f2e' },
  { id: 'chilli', name: 'Chillies', level: 2, perDay: 2, cap: 8, col: '#c8281e' }, { id: 'ginger', name: 'Ginger', level: 2, perDay: 1, cap: 6, col: '#c79a52' },
  { id: 'lime', name: 'Limes', level: 3, perDay: 3, cap: 12, col: '#9acb3c' }, { id: 'mango', name: 'Mangoes', level: 3, perDay: 2, cap: 8, col: '#e8b03a' },
  { id: 'breadfruit', name: 'Breadfruit', level: 3, perDay: 1, cap: 6, col: '#8fae4a' },
];
/** Mounts on the trophy wall per level (the biggest fish of each species, heaviest first). */
export const TROPHY_KEEP = 24;

// ═════════════════════════════ rules (pure; node tests use these) ═════════════════════════════
export function defaultHome() {
  return { v: 1, claimed: false, claimDay: 0, lv: {}, mat: {}, taken: { day: 0, ids: [] }, salvageDay: 0, trophies: [], crops: {}, cropDay: 0, fund: 0, gifts: {}, ice: [] };
}
const int = (v, lo, hi, d = 0) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);
/** An older save (or none) becomes a valid home: every field present, levels 0..3, counts whole and not negative. */
export function migrateHome(h) {
  const d = defaultHome(); if (!h || typeof h !== 'object') return d;
  const out = { ...d, claimed: !!h.claimed, claimDay: int(h.claimDay, 0, 1e6), salvageDay: int(h.salvageDay, 0, 1e6), cropDay: int(h.cropDay, 0, 1e6) };
  for (const id of IDS) { const l = int(h.lv && h.lv[id], 0, 3); if (l) out.lv[id] = l; }
  for (const m of MATERIAL_IDS) { const n = int(h.mat && h.mat[m], 0, 1e6); if (n) out.mat[m] = n; }
  for (const c of CROPS) { const n = int(h.crops && h.crops[c.id], 0, c.cap); if (n) out.crops[c.id] = n; }
  if (h.taken && typeof h.taken === 'object') out.taken = { day: int(h.taken.day, 0, 1e6), ids: Array.isArray(h.taken.ids) ? h.taken.ids.filter((s) => typeof s === 'string').slice(0, 64) : [] };
  if (Array.isArray(h.trophies)) out.trophies = h.trophies.filter((t) => t && typeof t.speciesId === 'string' && Number.isFinite(t.kg)).slice(0, TROPHY_KEEP)
    .map((t) => ({ speciesId: t.speciesId, name: String(t.name || t.speciesId).slice(0, 40), kg: +t.kg, len: Number.isFinite(t.len) ? +t.len : 0.5, day: int(t.day, 0, 1e6) }));
  out.fund = int(h.fund, 0, 1e7);   // co-op: coins friends gave to the Key (and what is left of them)
  if (h.gifts && typeof h.gifts === 'object') for (const k of Object.keys(h.gifts).slice(-8)) { const n = int(h.gifts[k], 0, 1e7); if (n && k.length <= 16) out.gifts[k] = n; }
  out.ice = cleanIce(h.ice);   // fish left in the ice house (home-perks.js)
  if (!out.claimed) out.lv = {};   // nothing stands on an unclaimed Key
  return out;
}
export const levelOf = (h, id) => (h && h.lv && h.lv[id]) | 0;
export function costOf(id, level) { const L = BUILDINGS[id] && BUILDINGS[id].levels[level - 1]; return L ? { coins: L.coins, mats: { ...L.mats } } : null; }
/** Can building `id` take its next step? { ok, level, cost, reason, missing: [[mat, need, have]], needs: [[id, level]] } */
export function checkBuild(h, id, money) {
  const B = BUILDINGS[id]; if (!B) return { ok: false, reason: 'There is no such building.' };
  if (!h.claimed) return { ok: false, reason: 'Claim Driftwood Key first: the marker post stands above the dock.' };
  const level = levelOf(h, id) + 1; if (level > 3) return { ok: false, level: 3, reason: `The ${B.levels[2].name.toLowerCase()} is the finest it gets.` };
  const L = B.levels[level - 1], cost = costOf(id, level), needs = [], missing = [];
  for (const k in L.needs || {}) if (levelOf(h, k) < L.needs[k]) needs.push([k, L.needs[k]]);
  for (const m in cost.mats) { const have = (h.mat && h.mat[m]) | 0; if (have < cost.mats[m]) missing.push([m, cost.mats[m], have]); }
  let reason = '';
  if (needs.length) reason = `Build ${needs.map(([k, l]) => `the ${BUILDINGS[k].levels[l - 1].name.toLowerCase()}`).join(' and ')} first.`;
  else if (missing.length) reason = `Not enough materials: ${missing.map(([m, n, hv]) => `${MATERIALS[m].name.toLowerCase()} ${hv} of ${n}`).join(', ')}.`;
  else if (money < cost.coins) reason = `Not enough money: it costs ${cost.coins} coins and you have ${Math.floor(money)}.`;
  return { ok: !reason, level, cost, reason, missing, needs };
}
/** Pay for and raise the next step (mutates h). Returns { ok, level, coins (paid), reason }. free: no cost (tests). */
export function applyBuild(h, id, money, free = false) {
  const c = checkBuild(h, id, free ? Infinity : money);
  if (!c.ok && !(free && c.cost && !c.needs.length && levelOf(h, id) < 3)) return { ok: false, reason: c.reason };
  if (!free) for (const m in c.cost.mats) h.mat[m] = ((h.mat[m] | 0) - c.cost.mats[m]) || undefined;
  for (const m of MATERIAL_IDS) if (!h.mat[m]) delete h.mat[m];
  h.lv[id] = c.level;
  return { ok: true, level: c.level, coins: free ? 0 : c.cost.coins };
}
const fract = (x) => x - Math.floor(x);
const hash2 = (a, b) => fract(Math.sin(a * 127.1 + b * 311.7 + 1.3) * 43758.5453);
/** How much one gather spot gives on a given day (the same for everyone, so a co-op guest and the host agree). */
export function gatherYield(kind, i, day) { const G = GATHER[kind], [lo, hi] = G.yield; return lo + Math.floor(hash2(i + kind.length * 31, day) * (hi - lo + 1)); }
/** Crops that grow at a garden level. */
export const cropsAt = (level) => CROPS.filter((c) => c.level <= level);
/** Grow the garden from h.cropDay to `day` (one harvest per morning, capped). Returns true if the store changed. */
export function growCrops(h, day) {
  const lv = levelOf(h, 'garden'); if (!lv) { h.cropDay = day; return false; }
  const days = Math.min(10, Math.max(0, day - (h.cropDay || day))); h.cropDay = day; if (!days) return false;
  let changed = false;
  for (const c of cropsAt(lv)) { const n = Math.min(c.cap, ((h.crops[c.id] | 0) + c.perDay * days)); if (n !== (h.crops[c.id] | 0)) { h.crops[c.id] = n; changed = true; } }
  return changed;
}
/** A fish was caught: keep it if it is the heaviest of its species. Returns true when the record changed. */
export function addTrophy(h, item) {
  if (!item || item.loot || !item.speciesId || !Number.isFinite(item.weight)) return false;
  const T = h.trophies, i = T.findIndex((t) => t.speciesId === item.speciesId);
  if (i >= 0 && T[i].kg >= item.weight) return false;
  const rec = { speciesId: item.speciesId, name: String(item.name || item.speciesId).slice(0, 40), kg: Math.round(item.weight * 100) / 100, len: Number.isFinite(item.length) ? Math.round(item.length * 100) / 100 : 0.5, day: item.caughtDay | 0 };
  if (i >= 0) T.splice(i, 1);
  T.push(rec); T.sort((a, b) => b.kg - a.kg); if (T.length > TROPHY_KEEP) T.length = TROPHY_KEEP;
  return T.includes(rec);
}
/** Plaque text for a mount: species, length, weight and the day it was caught. */
export const plaque = (t) => `${t.name}: ${Math.round(t.len * 100)} cm, ${t.kg >= 10 ? t.kg.toFixed(1) : t.kg.toFixed(2)} kg. Caught on day ${t.day}.`;
/** Facts about the layout the node tests check (the browser test checks the terrain). */
export function layoutFacts() {
  const wx = Math.sin(WIND_TOWARD), wz = Math.cos(WIND_TOWARD), P = PLOTS, down = (a, b) => ((P[b].x - P[a].x) * wx + (P[b].z - P[a].z) * wz) / Math.hypot(P[b].x - P[a].x, P[b].z - P[a].z);
  const lee = (id) => (P[id].x * wx + P[id].z * wz) / Math.hypot(P[id].x, P[id].z);   // > 0: the downwind (sheltered) side of the island
  return { smokeDownwind: down('house', 'smokehouse'), smokeGap: Math.hypot(P.smokehouse.x - P.house.x, P.smokehouse.z - P.house.z),
    docksLee: lee('docks'), boatshedLee: lee('boatshed'), jettyHeadingDownwind: Math.cos(P.docks.ry - WIND_TOWARD), lookoutR: Math.hypot(P.lookout.x, P.lookout.z) };
}

// ═════════════════════════════ walls, floors and the walker (pure) ═════════════════════════════
/** The walker, as player.js has it: radius, a step up (in the water), the steepest natural ground, the shallowest swim, room to stand under a floor; cell: the flood's grid. */
export const WALKER = { r: 0.35, up: 0.45, upWade: 0.7, slope: 1.1, wade: -0.9, head: 1.95, cell: 0.28 };
/** Is a walker at (x, z) clear of these boxes and posts? (bushes are soft) */
export function clearOf(x, z, boxes, posts, r = WALKER.r) {
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i], dx = x - b.x, dz = z - b.z, R = b.hw + b.hd + r; if (dx > R || dx < -R || dz > R || dz < -R) continue;
    const c = Math.cos(b.rot), s = Math.sin(b.rot); if (Math.abs(dx * c - dz * s) < b.hw + r && Math.abs(dx * s + dz * c) < b.hd + r) return false;
  }
  for (let i = 0; i < posts.length; i++) { const o = posts[i]; if (!o.bush && (o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + r) ** 2) return false; }
  return true;
}
/**
 * Where someone can stand near (x, z), walking in from outside: a flood over a grid of half size R round the place, from its rim, that steps up
 * no more than the walker does and never through a wall, so a place shut in by walls does not count. surface(x, z, y): what they stand on
 * there when they come from height y; ground(x, z): the natural ground, which they climb only up to WALKER.slope. y: the height they are at now (a place much higher or lower is another floor). min: the lowest
 * ground that will do. Returns null when (x, z) itself is fine, else the nearest place { x, y, z }, or false when there is none.
 */
export function standNear(x, z, y, { surface, ground = null, boxes, posts, R = 9, min = WALKER.wade }) {
  const C = WALKER.cell, n = Math.ceil(R / C), N = 2 * n + 1, ys = new Float32Array(N * N).fill(NaN), queue = [];
  const visit = (i, j, from) => {
    const k = i * N + j; if (ys[k] === ys[k]) return;
    const px = x + (i - n) * C, pz = z + (j - n) * C; if (!clearOf(px, pz, boxes, posts)) { ys[k] = -Infinity; return; }
    const h = surface(px, pz, from); if (h < WALKER.wade || h - from > (from < 0.15 ? WALKER.upWade : WALKER.up)) return;
    if (ground && from > 0.15 && h - from > WALKER.slope * C && h < ground(px, pz) + 0.02) return;
    ys[k] = h; queue.push(k);
  };
  for (let i = 0; i < N; i++) for (const [a, b] of [[i, 0], [i, N - 1], [0, i], [N - 1, i]]) visit(a, b, surface(x + (a - n) * C, z + (b - n) * C, 1e9));
  for (let q = 0; q < queue.length; q++) { const k = queue[q], i = Math.floor(k / N), j = k - i * N, h = ys[k]; if (i > 0) visit(i - 1, j, h); if (i < N - 1) visit(i + 1, j, h); if (j > 0) visit(i, j - 1, h); if (j < N - 1) visit(i, j + 1, h); }
  let best = Infinity, at = -1;
  for (const k of queue) { const h = ys[k]; if (h < min) continue; const i = Math.floor(k / N) - n, j = k % N - n, d = (i * i + j * j) * C * C + (y - h) ** 2 * 0.25; if (d < best) { best = d; at = k; } }
  if (at < 0) return false;
  const px = x + (Math.floor(at / N) - n) * C, pz = z + (at % N - n) * C, h = ys[at];
  if (Math.hypot(px - x, pz - z) < 0.6 && Math.abs(h - y) < 0.75 && surface(x, z, h) >= min && clearOf(x, z, boxes, posts)) return null;
  return { x: px, y: h, z: pz };
}

// ═════════════════════════════ the build moment (pure) ═════════════════════════════
/** Shares of BUILD_SECONDS. show: when the first and the last part of the building goes up; solid: how much of it stands when its walls and
 *  floors count instead of the old ones; strike: when the scaffolding starts to come down. */
export const WORK = { up: 0.12, show: [0.07, 0.86], solid: 0.45, strike: 0.88, lag: 0.05 };
/** How much of the building stands (0..1) at t seconds. */
export const shownAt = (t) => Math.max(0, Math.min(1, (t / BUILD_SECONDS - WORK.show[0]) / (WORK.show[1] - WORK.show[0])));
/**
 * The order a building's triangles go up in: the floor and footings, the frame (posts and beams), the walls and then the roof, each from the
 * bottom up, and last what stands about. pos: world corners, nine numbers a triangle; p: its plot; top: its height over the floor
 * (the taller of the old and the new step, so the new one takes the old one's place part for part). along: a jetty goes up from the shore
 * outward instead, top metres long. Returns { order: triangle numbers, key: when each goes up, 0..1 ascending }.
 */
export function workOrder(pos, p, top, along = false) {
  const n = pos.length / 9, c = Math.cos(p.ry), s = Math.sin(p.ry), key = new Float32Array(n), par = new Int32Array(n), cl = (v) => Math.max(0, Math.min(1, v));
  const Y = (v) => pos[v * 3 + 1] - p.y, X = (v) => (pos[v * 3] - p.x) * c - (pos[v * 3 + 2] - p.z) * s, Z = (v) => (pos[v * 3] - p.x) * s + (pos[v * 3 + 2] - p.z) * c;
  if (along) for (let t = 0; t < n; t++) key[t] = cl((Math.max(Z(t * 3), Z(t * 3 + 1), Z(t * 3 + 2)) + 2) / (top + 2)) * 0.98 + 0.01;   // (a long beam when the planks reach its end)
  else {
    // a part: triangles written close together that share a corner (a box is twelve of them)
    const root = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }, same = (a, b) => Math.abs(pos[a * 3] - pos[b * 3]) + Math.abs(pos[a * 3 + 1] - pos[b * 3 + 1]) + Math.abs(pos[a * 3 + 2] - pos[b * 3 + 2]) < 2e-3;
    const touch = (i, j) => { for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (same(i * 3 + a, j * 3 + b)) return true; return false; };
    for (let i = 0; i < n; i++) { par[i] = i; for (let j = i - 1; j >= 0 && j > i - 11; j--) if (root(i) !== root(j) && touch(i, j)) par[root(i)] = root(j); }
    const box = new Map();
    for (let t = 0; t < n; t++) { const r = root(t); let B = box.get(r); if (!B) box.set(r, B = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9, 0]); for (let v = t * 3; v < t * 3 + 3; v++) { const x = X(v), y = Y(v), z = Z(v); B[0] = Math.min(B[0], x); B[1] = Math.max(B[1], x); B[2] = Math.min(B[2], y); B[3] = Math.max(B[3], y); B[4] = Math.min(B[4], z); B[5] = Math.max(B[5], z); } B[6]++; }
    for (let t = 0; t < n; t++) {
      const B = box.get(par[t] === t ? t : root(t)), d = [B[1] - B[0], B[3] - B[2], B[5] - B[4]].sort((a, b) => b - a), big = B[6] > 12 && d[1] > 0.9, v = t * 3;
      const lo = big ? Math.min(Y(v), Y(v + 1), Y(v + 2)) : B[2], hi = big ? Math.max(Y(v), Y(v + 1), Y(v + 2)) : B[3], y = (lo + hi) / 2;
      const ax = pos[v * 3 + 3] - pos[v * 3], ay = pos[v * 3 + 4] - pos[v * 3 + 1], az = pos[v * 3 + 5] - pos[v * 3 + 2], bx = pos[v * 3 + 6] - pos[v * 3], by = pos[v * 3 + 7] - pos[v * 3 + 1], bz = pos[v * 3 + 8] - pos[v * 3 + 2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, flat = Math.abs(ny) > 0.3 * Math.hypot(nx, ny, nz);
      key[t] = hi < 0.3 ? 0.01 + 0.13 * cl((y + 1.5) / 1.8) : d[0] > 0.9 && d[1] < 0.3 ? (lo > 1.6 && lo > top * 0.5 && hi - lo < 0.4 ? 0.6 + 0.2 * cl(lo / top) : 0.12 + 0.4 * cl(lo / top))   // (a ridge or a purlin waits for the walls)
        : d[0] < 1.2 && lo < (top < 3.2 ? 1.1 : 0.4) && hi < 1.5 ? 0.88 + 0.1 * hash2(B[0], B[4])
        : y > top * 0.5 && y > 1.6 && flat && d[1] > 0.3 ? 0.7 + 0.2 * cl((y - top * 0.5) / (top * 0.5)) : y > top * 0.68 && top > 3.2 ? 0.73 + 0.15 * cl((y / top - 0.68) / 0.32) : 0.26 + 0.44 * cl(y / top / (top > 3.2 ? 0.68 : 1));   // (a turret or a gable's peak goes up with the roof)
    }
  }
  const order = Uint32Array.from({ length: n }, (_, i) => i).sort((a, b) => key[a] - key[b] || a - b);
  return { order, key: Float32Array.from(order, (i) => key[i]) };
}
/** How many of the ascending keys are below v. */
export function countBelow(key, v) { let a = 0, b = key.length; while (a < b) { const m = (a + b) >> 1; if (key[m] < v) a = m + 1; else b = m; } return a; }

// ═════════════════════════════ the small parts (pure) ═════════════════════════════
/** What is only drawn near by: bottles, lamps, flowers, glazing bars, tools... tris: more triangles than this for each square metre it covers
 *  (so tiles, boards and wall stones, which make a surface, never count), and more than few; span: at most this long, m; high: nothing over
 *  this share of the building's height (it stands against the sky). long: a thin part counts as (long x its length) squared, if that is more.
 *  sizes: [up to so many m2, shown nearer than this, hidden farther than this]: m from the building's small parts, so that each size comes
 *  and goes when it is about as big to the eye. */
export const DETAIL = { tris: 44, few: 2, long: 0.4, span: 1.6, high: 0.65, sizes: [[0.45, 60, 66], [0.2, 35, 39], [0.1, 21, 23], [0.05, 14.5, 16], [0.02, 9.5, 10.5]] };
/** Which triangles are small parts. pos: world corners, nine numbers a triangle; p: the plot. A part is what shares corners (to 2 mm).
 *  Returns { order: triangle numbers, the big parts' first, then each of DETAIL.sizes; ends: how many up to the end of each; box: how far
 *  the small parts reach in the plot's frame, [x0, x1, z0, z1] }. */
export function smallParts(pos, p, o = DETAIL) {
  const n = pos.length / 9, par = new Int32Array(n), c = Math.cos(p.ry), s = Math.sin(p.ry), root = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  let size = 64; while (size < n * 6) size *= 2; const slot = new Int32Array(size).fill(-1), at = new Int32Array(n * 9); for (let i = 0; i < at.length; i++) at[i] = Math.round(pos[i] * 500);
  for (let t = 0; t < n; t++) {
    par[t] = t;
    for (let v = t * 9; v < t * 9 + 9; v += 3) {
      const a = at[v], b = at[v + 1], d = at[v + 2]; let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(d, 83492791)); h = (h ^ (h >>> 15)) & (size - 1);
      for (;; h = (h + 1) & (size - 1)) { const q = slot[h]; if (q < 0) { slot[h] = v; break; } if (at[q] === a && at[q + 1] === b && at[q + 2] === d) { const i = root(Math.floor(q / 9)), j = root(t); if (i !== j) par[j] = i; break; } }
    }
  }
  const B = new Float32Array(n * 7); let top = -Infinity; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { B[i * 7 + k] = 1e9; B[i * 7 + 3 + k] = -1e9; }
  for (let t = 0; t < n; t++) {
    const b = root(t) * 7; B[b + 6]++;
    for (let v = t * 9; v < t * 9 + 9; v += 3) { const dx = pos[v] - p.x, dz = pos[v + 2] - p.z, x = dx * c - dz * s, y = pos[v + 1] - p.y, z = dx * s + dz * c; if (x < B[b]) B[b] = x; if (y < B[b + 1]) B[b + 1] = y; if (z < B[b + 2]) B[b + 2] = z; if (x > B[b + 3]) B[b + 3] = x; if (y > B[b + 4]) B[b + 4] = y; if (z > B[b + 5]) B[b + 5] = z; if (y > top) top = y; }
  }
  const kind = new Uint8Array(n), order = new Uint32Array(n), ends = new Array(o.sizes.length + 1).fill(0), box = [1e9, -1e9, 1e9, -1e9];
  for (let t = 0; t < n; t++) {
    const b = root(t) * 7, x = B[b + 3] - B[b], y = B[b + 4] - B[b + 1], z = B[b + 5] - B[b + 2], long = Math.max(x, y, z), thin = Math.min(x, y, z), area = Math.max(1e-4, long * (x + y + z - long - thin));
    if (area < o.sizes[0][0] && Math.hypot(x, y, z) < o.span && B[b + 6] > o.few && B[b + 6] > o.tris * area && !(long > 0.3 && B[b + 1] > top * o.high)) {
      const eye = Math.max(area, (o.long * long) ** 2); kind[t] = 1; while (kind[t] < o.sizes.length && eye < o.sizes[kind[t]][0]) kind[t]++;   // (a thin bar across a pane shows further than its area says)
      box[0] = Math.min(box[0], B[b]); box[1] = Math.max(box[1], B[b + 3]); box[2] = Math.min(box[2], B[b + 2]); box[3] = Math.max(box[3], B[b + 5]);
    }
    ends[kind[t]]++;
  }
  for (let k = 1; k < ends.length; k++) ends[k] += ends[k - 1];
  const next = [0, ...ends]; for (let t = 0; t < n; t++) order[next[kind[t]]++] = t;
  return { order, ends, box };
}
/** Metres from (x, z) to the small parts' box of a plot, and how many of the sizes show from there; was: how many did. */
export function detailFrom(p, box, x, z, k = 1, was = 0, y = p.y) {
  const c = Math.cos(p.ry), s = Math.sin(p.ry), lx = (x - p.x) * c - (z - p.z) * s, lz = (x - p.x) * s + (z - p.z) * c;
  const d = k * Math.hypot(Math.max(0, box[0] - lx, lx - box[1]), Math.max(0, box[2] - lz, lz - box[3]), Math.max(0, y - p.y - 6)); let n = 0;
  while (n < DETAIL.sizes.length && d < DETAIL.sizes[n][n < was ? 2 : 1]) n++; return n;
}

// ═════════════════════════════ the game side ═════════════════════════════
const NEAR_D = 520, FAR_D = 3200;
const FOV0 = Math.tan(38 * Math.PI / 360);   // index.html's camera
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nameOf = (id) => BUILDINGS[id].name.toLowerCase();

export function createHome({ scene, world, state, player, camera, net = null, sharedW = null, market = null, clock = null, get = (k) => (typeof window !== 'undefined' && window.__tw ? window.__tw[k] ?? null : null) } = {}) {
  const H = (x, z) => world.groundAt(x, z);
  const listeners = new Map();
  const emit = (ev, ...a) => { for (const fn of listeners.get(ev) || []) { try { fn(...a); } catch (e) { console.error(e); } } };
  const now = () => (clock ? clock.t : 0);
  const say = (t) => { if (player && player.say) player.say(t, now()); };
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  const SHOW_ALL = q.get('home') === 'all';

  // ---- the save
  const G = () => { if (!state.g.home || state.g.home.v !== 1 || !state.g.home.lv) state.g.home = migrateHome(state.g.home); return state.g.home; };
  state.on('load', () => { state.g.home = migrateHome(state.g.home); growCrops(G(), state.g.day); stopWork(); refresh(true); for (const id of IDS) unsettled.add(id); });   // (a save made where a wall stands now)
  G();

  // ---- plots: floor heights from the real ground
  const plots = {};
  for (const id of IDS) { const p = { id, ...PLOTS[id] }; p.y = p.shore ? p.y : floorOf(H, p); plots[id] = p; }

  // ---- what is shown: the local save, or the host's island for a co-op guest, or everything (?home=all)
  const guest = () => !!(net && net.mode === 'guest');
  /** The keepsakes that hang on the Key (quests.js; home-look.js KEEPSAKES), as letters. */
  const keepNow = () => { const L = state.g.quests && state.g.quests.keep; return Array.isArray(L) && L.length ? Object.keys(KEEPSAKES).filter((k) => L.includes(KEEPSAKES[k])).join('') : ''; };
  function shown() {
    if (SHOW_ALL) return { claimed: true, lv: Object.fromEntries(IDS.map((id) => [id, 3])), trophies: G().trophies };
    if (guest()) {
      const w = net.hostPresence()?.w?.home; const lv = {};
      if (w && typeof w.l === 'string') IDS.forEach((id, i) => { const n = +w.l[i] || 0; if (n > 0 && n <= 3) lv[id] = n; });
      const tr = Array.isArray(w?.m) ? w.m.filter((x) => Array.isArray(x)).slice(0, 8).map(([len, kg], i) => ({ speciesId: 'host' + i, name: 'A fish', len: Math.max(0.2, Math.min(4, +len || 0.5)), kg: +kg || 1, day: 0 })) : [];
      const b = Array.isArray(w?.b) && IDS[w.b[0]] ? { id: IDS[w.b[0]], level: Math.max(1, Math.min(3, w.b[1] | 0)), t: Math.max(0, +w.b[2] || 0) / 10 } : null;
      return { claimed: !!(w && w.c), lv, trophies: tr, keep: typeof w?.k === 'string' ? Object.keys(KEEPSAKES).filter((k) => w.k.includes(k)).join('') : '', mat: decodeCounts(MATERIAL_IDS, w?.mt), fund: Math.max(0, +w?.f || 0), crops: decodeCounts(CROPS.map((c) => c.id), w?.cr), b };
    }
    const h = G(); return { claimed: h.claimed, lv: h.lv, trophies: h.trophies, keep: keepNow(), mat: h.mat, fund: h.fund | 0, crops: h.crops, b: null };
  }
  let view = shown();
  const lvOf = (id) => (view.lv[id] | 0);

  // ---- meshes: merged near layers (solid, glass, glow), the far shells, a coarse shadow caster
  const group = new THREE.Group(); group.name = 'home-key'; scene.add(group);
  const glassMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide, forceSinglePass: true });   // both sides: the town kit's lamp spill is wound face down
  const proxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const solidMat = grainMaterial();   // the shore kit's solid, with the grain of its wood
  const near = { solid: null, detail: null, glass: null, glow: null, lights: null, glassBase: null, glassLit: null, glassTag: null, glowBase: null, glowLit: null, glowTag: null, room: null, trophy: null, pools: null };
  let farMesh = null, shadowMesh = null;
  const cache = new Map();   // `${id}:${level}:${sig}` -> { solid, glass, glow (arrays), info, floors }
  const mountsAt = (lv) => view.trophies.slice(0, CAPACITY.trophy.mounts[lv - 1] || 0);
  const mountSig = () => mountsAt(lvOf('trophy')).map((t) => t.speciesId + Math.round(t.len * 20)).join(',');
  const toArrays = (L) => ({ pos: Float32Array.from(L.pos), col: Float32Array.from(L.col), lit: L.lit ? Float32Array.from(L.lit) : null, tag: L.lit ? Float32Array.from(L.sway) : null });
  let paint = null;   // the house's colours when the owner chose some (homestead.js): { wall, roof, trim }
  function piece(id, lv) {
    const tro = id === 'trophy' ? mountsAt(lv) : null, sig = tro ? tro.map((t) => t.speciesId + Math.round(t.len * 20)).join(',') : id === 'house' && paint ? Object.values(paint).join('') : '', keep = (id === 'house' && lv > 1) || id === 'aquarium' ? view.keep || '' : '';
    const key = `${id}:${lv}:${sig}${keep && ':' + keep}`; let c = cache.get(key); if (c) return c;
    const K = Kit.makeKit(H), leaves = K.P.leaves = leafTarget(), info = drawBuilding(K, plots[id], lv, { trophies: tro || [], keep, paint: id === 'house' ? paint : null });
    c = { leaves, solid: toArrays(K.solid), glass: toArrays(K.glass), glow: toArrays(K.glow), info, floors: floorsOf(id, info.walk) };
    c.solid.nrm = flatNormals(c.solid.pos);   // kept with the piece: a rebuild only copies
    c.cover = coverOf(c.solid.pos, plots[id].y, K.lampAt);
    c.lights = Kit.glassLights(c.glass, { fade: 0.3 });
    boxTops(info.boxes, c.solid.pos);
    c.solid.gr = grainOf(c.solid.pos, plots[id].x, plots[id].z); bigFirst(c.solid, plots[id]); if (id === 'aquarium') bigFirst(c.glass, plots[id]);   // (the fish behind the panes)
    if (tro !== null) for (const k of [...cache.keys()]) if (k.startsWith(`trophy:${lv}:`)) cache.delete(k);
    cache.set(key, c); return c;
  }
  /** The triangles of L again with its big parts first and its small ones after them, size by size (smallParts). */
  function bigFirst(L, p) {
    const { order, ends, box } = smallParts(L.pos, p); L.ends = ends; L.box = box;
    for (const k of ['pos', 'col', 'nrm', 'lit', 'tag', 'gr']) { const A = L[k]; if (!A) continue; const w = k === 'tag' ? 3 : k === 'gr' ? 6 : 9, B = new A.constructor(A.length); for (let i = 0; i < order.length; i++) for (let j = 0, a = i * w, b = order[i] * w; j < w; j++) B[a + j] = A[b + j]; L[k] = B; }
  }
  function flatNormals(P) {
    const N = new Float32Array(P.length);
    for (let i = 0; i < P.length; i += 9) {
      const ax = P[i + 6] - P[i + 3], ay = P[i + 7] - P[i + 4], az = P[i + 8] - P[i + 5], bx = P[i] - P[i + 3], by = P[i + 1] - P[i + 4], bz = P[i + 2] - P[i + 5];
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1;
      for (let v = 0; v < 9; v += 3) { N[i + v] = x / l; N[i + v + 1] = y / l; N[i + v + 2] = z / l; }
    }
    return N;
  }
  /** Each box gets r, its reach (world.js near() then needs no square root), and top, the height the camera must clear (camera.js): what stands on it without a gap. */
  function boxTops(boxes, P) {
    for (const b of boxes) {
      b.r = Math.hypot(b.hw, b.hd); if (b.top != null) continue;
      const c = Math.cos(b.rot), s = Math.sin(b.rot), spans = [];
      for (let i = 0; i < P.length; i += 9) {
        const dx = (P[i] + P[i + 3] + P[i + 6]) / 3 - b.x, dz = (P[i + 2] + P[i + 5] + P[i + 8]) / 3 - b.z; if (dx * dx + dz * dz > (b.r + 0.1) ** 2) continue;
        if (Math.abs(dx * c - dz * s) < b.hw + 0.1 && Math.abs(dx * s + dz * c) < b.hd + 0.1) spans.push([Math.min(P[i + 1], P[i + 4], P[i + 7]), Math.max(P[i + 1], P[i + 4], P[i + 7])]);
      }
      let top = H(b.x, b.z) + 0.6; spans.sort((p, q) => p[0] - q[0]);
      for (const [lo, hi] of spans) { if (lo > top + 0.35) break; if (hi > top) top = hi; }
      b.top = top;
    }
  }
  /** One layer of several pieces in one. part: 'big' or 'small' only those parts of each, else all of it. */
  function concat(parts, key, part = '') {
    const Ls = parts.map((c) => { const L = c[key], n = L.pos.length / 9, a = part === 'small' ? L.ends[0] : 0, b = part === 'big' ? L.ends[0] : n, cut = (A, w) => A && A.subarray(a * w, b * w); return { pos: cut(L.pos, 9), col: cut(L.col, 9), nrm: cut(L.nrm, 9), gr: cut(L.gr, 6), lit: cut(L.lit, 9), tag: cut(L.tag, 3) }; });
    let n = 0; for (const L of Ls) n += L.pos.length;
    const pos = new Float32Array(n), col = new Float32Array(n), solid = key === 'solid', nrm = solid ? new Float32Array(n) : null, gr = solid ? new Int16Array(n / 3 * 2) : null, lit = solid ? null : new Float32Array(n), tag = solid ? null : new Float32Array(n / 3);
    let o = 0, ot = 0;
    for (const L of Ls) { pos.set(L.pos, o); col.set(L.col, o); if (solid) { nrm.set(L.nrm, o); gr.set(L.gr, o / 3 * 2); } else { lit.set(L.lit, o); tag.set(L.tag, ot); } o += L.pos.length; ot += L.pos.length / 3; }
    return { pos, col, nrm, lit, tag, gr, n: n / 3 };
  }
  function geoOf(A) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(A.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(A.col, 3)); if (A.nrm) g.setAttribute('normal', new THREE.BufferAttribute(A.nrm, 3)); if (A.gr) g.setAttribute('aGr', new THREE.BufferAttribute(A.gr, 2)); return g; }
  let greens = [];   // the garden plants of the buildings as drawn (town-leaves.js targets)
  function leafMesh(crops) { if (near.leaves) { group.remove(near.leaves.mesh); near.leaves.dispose(); } near.leaves = leavesNow(crops ? [...greens, crops] : greens, 'home-leaves'); if (near.leaves) { near.leaves.mesh.visible = lodState === 'near'; group.add(near.leaves.mesh); } }
  function dropMesh(m) { if (!m) return; group.remove(m); m.geometry.dispose(); }
  let building = null;   // { id, level, t } while a building goes up
  let rising = null;   // a building whose next step was ordered and is going up over days (homestead.js)
  let stale = false;   // changed while away from home: drawn on coming back
  const unsettled = new Set();   // buildings whose walls and floors have just changed: see that the player is not in one (settle)
  const work = { meshes: [], fresh: null, old: null, scaf: null, solid: false };   // the meshes of the build moment (makeWork below)
  // under: the island's own rocks that a building stands over. boxes, obstacles, floors, walk: what the built buildings add to the walker's world. info: each building as it stands now (its spots, berths, beds)
  const placed = { boxes: [], obstacles: [], walk: [], floors: [], info: {}, of: {}, under: [] };
  /** The step of a building that stands: while the next one goes up the old one does, until the new walls are up. 0: nothing yet. */
  const standing = (id) => (building && building.id === id && !work.solid ? building.level - 1 : lvOf(id));
  /** Everything about the look and the walls again, from what is shown now. Away from home the ground under the Key does not answer: later, then. */
  function redraw() {
    if (!atHome()) { stale = true; return; }
    stale = false; if (building && !work.meshes.length) makeWork();
    rebuild(); placeStakes(); placePlants();
  }
  const covers = new Set();
  function rebuild() {
    const parts = [], farK = Kit.makeKit(H), used = new Set();
    for (const m of ['solid', 'glass', 'glow']) { dropMesh(near[m]); near[m] = null; }
    if (near.lights) { dropMesh(near.lights.mesh); near.lights = null; }
    if (near.detail) { dropMesh(near.detail.mesh); near.detail = null; }
    if (near.room) { group.remove(near.room.group); near.room.dispose(); near.room = null; } if (near.trophy) { group.remove(near.trophy.group); near.trophy.dispose(); near.trophy = null; } if (near.pools) { group.remove(near.pools.group); near.pools.dispose(); near.pools = null; }
    dropMesh(farMesh); dropMesh(shadowMesh); farMesh = shadowMesh = null; const ids = [];
    for (const id of IDS) {
      const lv = lvOf(id); if (!lv) continue;
      if (rising === id) { used.add(piece(id, lv)); continue; }   // the next step is going up day by day: homestead.js draws it, and what is left of this one
      if (building && building.id === id) { used.add(piece(id, building.level)); if (building.level > 1) used.add(piece(id, building.level - 1)); continue; }   // drawn by the build moment, with its own shadow
      const c = piece(id, lv); used.add(c); parts.push(c); ids.push(id); farShell(farK, plots[id], lv, id === 'house' ? paint : null);
    }
    for (const [k, c] of cache) if (!used.has(c)) cache.delete(k);   // steps that are gone
    for (const c of covers) COVERS.delete(c); covers.clear(); for (const c of parts) if (c.cover) { covers.add(c.cover); COVERS.add(c.cover); }
    greens = parts.map((c) => c.leaves);   // (placePlants makes the mesh, with the crops in it)
    if (parts.length) {
      const sA = concat(parts, 'solid', 'big'), dA = concat(parts, 'solid', 'small'), fish = ids.indexOf('aquarium'), gA = concat(fish < 0 ? parts : [...parts.filter((c, i) => i !== fish), parts[fish]], 'glass'), wA = concat(parts, 'glow');
      const s = new THREE.Mesh(geoOf(sA), solidMat); s.name = 'home-buildings'; s.castShadow = false; s.receiveShadow = true; near.solid = s; group.add(s);
      const inn = (parts[ids.indexOf('house')] || { info: {} }).info.inside;   // the house's room (town-rooms.js): furnished when somebody comes near, drawn from the door on
      if (inn) { near.room = oneRoom(inn, ROOM_D); group.add(near.room.group); }
      const tr = (parts[ids.indexOf('trophy')] || { info: {} }).info.trophy; if (tr) { near.trophy = trophyPlace(tr); group.add(near.trophy.group); }   // the mounts
      const po = (parts[ids.indexOf('aquarium')] || { info: {} }).info.pools; if (po && po.fish.length) { near.pools = poolPlace(po); group.add(near.pools.group); }   // the fish in the pools
      if (dA.n) {   // every small part in one mesh too; its index holds only those near enough to be seen (details below)
        const g = geoOf(dA), index = new THREE.BufferAttribute(new Uint32Array(dA.n), 1); index.setUsage(THREE.DynamicDrawUsage); g.setIndex(index); g.setDrawRange(0, 0);
        const m = new THREE.Mesh(g, solidMat); m.name = 'home-detail'; m.castShadow = false; m.receiveShadow = true; m.visible = false; group.add(m); let at = 0;
        near.detail = { mesh: m, of: parts.map((c, i) => { const L = c.solid, q = { id: ids[i], at, ends: L.ends, box: L.box }; at += L.ends[L.ends.length - 1] - L.ends[0]; return q; }), fish: fish < 0 ? null : parts[fish].glass.box, glass: fish < 0 ? null : parts[fish].glass.ends.map((v) => gA.n - (parts[fish].glass.pos.length / 9 - v) * 3), key: '' };
      }
      if (gA.n) { const m = new THREE.Mesh(geoOf(gA), glassMat); m.name = 'home-glass'; near.glass = m; near.glassBase = Float32Array.from(gA.col); near.glassLit = gA.lit; near.glassTag = gA.tag; group.add(m); }
      // the lit windows as soft points of light (town-kit lightsLayer), so from the air or the sea at night the buildings show
      // their lamps (Phase 14, S-15: the glass alone is a few pixels from there); close by the glass itself shows
      { const Lp = {}; for (const k in parts[0].lights) Lp[k] = parts.flatMap((c) => c.lights[k]); if (Lp.size.length) { near.lights = Kit.lightsLayer(Lp, 'home-lights'); group.add(near.lights.mesh); } }
      if (wA.n) { const m = new THREE.Mesh(geoOf(wA), glowMat); m.name = 'home-glow'; m.renderOrder = 2; near.glow = m; near.glowBase = Float32Array.from(wA.col); near.glowDay = near.glowBase.some((v) => v > 0.002); near.glowLit = wA.lit; near.glowTag = wA.tag; group.add(m); }
      if (farK.solid.tris) {
        farMesh = new THREE.Mesh(farK.solid.geometry(), S.mats().solid2); farMesh.name = 'home-far'; farMesh.castShadow = false; group.add(farMesh);
        shadowMesh = new THREE.Mesh(farMesh.geometry, proxyMat); shadowMesh.name = 'home-shadow'; shadowMesh.castShadow = true; shadowMesh.receiveShadow = false; group.add(shadowMesh);
      }
    }
    lastGlow = -1; lodState = null;
    placeColliders();
  }
  // ---- the walker's world: boxes, obstacles and what you stand on (terraces, stairs, verandas, the jetty). Only at home (redraw): away, world.boxes is an empty list
  function placeColliders() {
    const drop = (L, gone) => { if (!gone.length) return; const S0 = new Set(gone); let n = 0; for (let i = 0; i < L.length; i++) if (!S0.has(L[i])) L[n++] = L[i]; L.length = n; };
    const inPlot = (o) => Object.keys(placed.of).some((id) => { const p = plots[id], c = Math.cos(p.ry), s = Math.sin(p.ry), dx = o.x - p.x, dz = o.z - p.z; return Math.abs(dx * c - dz * s) < p.w / 2 && Math.abs(dx * s + dz * c) < p.d / 2; });
    const was = placed.of; drop(world.boxes, placed.boxes); drop(world.obstacles, placed.obstacles);
    for (const o of placed.under) world.obstacles.push(o); placed.under = [];
    placed.boxes = []; placed.obstacles = []; placed.walk = []; placed.floors = []; placed.info = {}; placed.of = {};
    for (const id of IDS) {
      if (!lvOf(id)) continue;
      const lv = standing(id); placed.info[id] = piece(id, lv || lvOf(id)).info; if (!lv) continue;   // (a first step going up: its places are known, its walls not up yet)
      const c = piece(id, lv), I = c.info; placed.of[id] = I;
      for (const b of I.boxes) { world.boxes.push(b); placed.boxes.push(b); }
      for (const o of I.obstacles) { world.obstacles.push(o); placed.obstacles.push(o); }
      for (const w of I.walk) placed.walk.push({ ...w, p: plots[id] });
      if (c.floors) placed.floors.push(c.floors);
    }
    // a shore boulder or a palm of the island's own whose middle is on a built plot, under a deck or under a wall of ours: the building stands over it, so it stops nobody up there
    if (placed.boxes.length || placed.floors.length) { placed.under = world.obstacles.filter((o) => !o.home && !o.bush && (walkAt(o.x, o.z) != null || inPlot(o) || !clearOf(o.x, o.z, placed.boxes, [], 0.1))); drop(world.obstacles, placed.under); }
    if (world.keyClear) world.keyClear(IDS.filter((id) => lvOf(id)).flatMap((id) => groundPlots(plots[id], placed.info[id])));   // and no grass through its floor
    for (const id of IDS) if (was[id] !== placed.of[id]) unsettled.add(id);
    doors.clear();
  }
  /** A building's walk rectangles for walkAt: numbers in one flat list, the highest first, with the plot's turn and their bounds. */
  function floorsOf(id, walk) {
    if (!walk.length) return null;
    const p = plots[id], W = walk.slice().sort((a, b) => b.y - a.y), r = new Float64Array(W.length * 5); W.forEach((w, i) => r.set([w.x0, w.x1, w.z0, w.z1, w.y], i * 5));
    const lo = (k) => Math.min(...W.map((w) => w[k])), hi = (k) => Math.max(...W.map((w) => w[k]));
    const F = { id, x: p.x, z: p.z, c: Math.cos(p.ry), s: Math.sin(p.ry), x0: lo('x0'), x1: hi('x1'), z0: lo('z0'), z1: hi('z1'), r, R2: 0 };
    F.R2 = Math.max(F.x0 * F.x0, F.x1 * F.x1) + Math.max(F.z0 * F.z0, F.z1 * F.z1); return F;
  }
  /** The floor of the Key's buildings at (x, z), or null: the highest one, but for someone at height y the highest they could be on (a
   *  platform overhead does not hide the terrace under it). Many times a frame: a distance and a bounds test a building, nothing made. */
  function walkAt(x, z, y = Infinity) {
    const L = placed.floors; let out = null, over = null;
    for (let i = 0; i < L.length; i++) {
      const F = L[i], dx = x - F.x, dz = z - F.z; if (dx * dx + dz * dz > F.R2) continue;
      const lx = dx * F.c - dz * F.s, lz = dx * F.s + dz * F.c; if (lx < F.x0 || lx > F.x1 || lz < F.z0 || lz > F.z1) continue;
      const r = F.r;
      for (let k = 0; k < r.length; k += 5) if (lx >= r[k] && lx <= r[k + 1] && lz >= r[k + 2] && lz <= r[k + 3]) {
        const h = r[k + 4]; if (h - 0.75 >= y) { if (over == null || h > over) over = h; continue; }
        if (out == null || h > out) out = h; break;
      }
    }
    return out ?? over;
  }
  let baseWalk = null;
  if (world.walkHeight) {
    const base = baseWalk = world.walkHeight;
    world.walkHeight = (x, z) => {
      const q = base.call(world, x, z); if (!placed.floors.length) return q;
      const P = player && player.mode === 'walk' ? player.position : null, by = P && Math.abs(P.x - x) < 2 && Math.abs(P.z - z) < 2;   // round the walker: the floor they are on
      const y = walkAt(x, z, by ? P.y : Infinity); return y != null && y > q ? y : q;
    };
  }
  /** What someone coming from height y stands on at (x, z), and the walls round there. */
  const surface = (x, z, y) => { const q = baseWalk ? baseWalk.call(world, x, z) : H(x, z), w = walkAt(x, z, y); return w != null && w > q ? w : q; };
  const wallsBy = (x, z, R) => ({ surface, ground: H, boxes: (world.boxesNear ? world.boxesNear(x, z, R) : world.boxes).slice(), posts: (world.obstaclesNear ? world.obstaclesNear(x, z, R) : world.obstacles).slice(), R });
  /** Is (x, z) in or right beside what stands of building id? */
  function reachOf(id, x, z) {
    const I = placed.of[id], p = plots[id]; if (!I) return false;
    for (const b of I.boxes) if ((b.x - x) ** 2 + (b.z - z) ** 2 < (b.r + 2) ** 2) return true;
    for (const o of I.obstacles) if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + 2) ** 2) return true;
    const c = Math.cos(p.ry), s = Math.sin(p.ry), dx = x - p.x, dz = z - p.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) < p.w / 2 + 1 && Math.abs(lz) < p.d / 2 + 1) return true;   // (shut in by walls further off)
    return I.walk.some((w) => lx > w.x0 - 1 && lx < w.x1 + 1 && lz > w.z0 - 1 && lz < w.z1 + 1);
  }
  /** The walls and floors have changed: a player on foot where a wall stands now, or under a new low floor, or shut in, goes to the nearest place to stand. */
  function settle() {
    if (!player || (player.mode !== 'walk' && player.mode !== 'swim')) return;
    const p = player.position, near1 = [...unsettled].some((id) => reachOf(id, p.x, p.z)); if (!near1) return;
    const W = wallsBy(p.x, p.z, 9);
    if (player.mode === 'swim' && clearOf(p.x, p.z, W.boxes, W.posts)) return;
    const top = walkAt(p.x, p.z), g = baseWalk ? baseWalk.call(world, p.x, p.z) : H(p.x, p.z);
    const y = top != null && top > p.y + 0.02 && top - g < WALKER.head ? top : p.y, up = clearOf(p.x, p.z, W.boxes, W.posts) && Math.abs(surface(p.x, p.z, y) - y) < 0.3 && y - g > WALKER.head;
    const q = up ? null : standNear(p.x, p.z, y, W);   // y: up onto a floor laid over where they stand; up: at the top of a tower, by its ladder, they are well placed
    if (q === false) return;
    if (!q && y === p.y) return;
    const to = q || { x: p.x, y, z: p.z };
    if (player.mode === 'swim' && player.setMode) player.setMode('walk', { ...to, facing: player.facing }); else { p.x = to.x; p.y = to.y; p.z = to.z; }
    if (player.velocity) player.velocity.set(0, 0, 0);
  }

  // ---- instanced bits: plot stakes, gather heaps, scaffolding, garden crops
  const stakeGeo = (() => { const b = new S.Builder(5), P = new Kit.Poly(b); P.at(0, 0, 0, 0); P.box(0, 0.55, 0, 0.09, 1.3, 0.09, Kit.PAL.woodL); P.box(0.02, 1.12, 0.06, 0.05, 0.22, 0.14, Kit.lin('#d8492e')); return b.geometry(); })();
  // the marker post where the Key is claimed: a man and a half high, white with red bands, a red pennant at its head, stones round its foot (it was a plot stake,
  // half as big again, the colour of the palm trunks behind it). In the stakes' own mesh, which has nothing else to draw while the Key is nobody's
  const postGeo = (() => {
    const b = new S.Builder(6), P = new Kit.Poly(b), W = Kit.lin('#f4efe2'), R = Kit.lin('#d8372a'), G = Kit.lin('#a59c8c'); P.at(0, 0, 0, 0);
    P.box(0, 1.35, 0, 0.15, 2.7, 0.15, W); for (const y of [0.62, 1.32, 2.02]) P.box(0, y, 0, 0.165, 0.3, 0.165, R);
    P.box(0, 2.74, 0, 0.22, 0.07, 0.22, R); P.box(0, 2.98, 0, 0.045, 0.46, 0.045, W);
    const F = [[0.02, 3.18, 0], [0.4, 3.13, 0.07], [0.78, 3.0, -0.03], [1.12, 2.84, 0.05]], Lo = [[0.02, 2.66, 0], [0.4, 2.68, 0.07], [0.78, 2.74, -0.03], [1.12, 2.82, 0.05]];   // the pennant, blown out with a wave in it, seen from both sides
    for (let i = 0; i < 3; i++) { const c = i === 1 ? W : R; P.quad(Lo[i], Lo[i + 1], F[i + 1], F[i], c); P.quad(F[i], F[i + 1], Lo[i + 1], Lo[i], c); }
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283, q = 0.24 + 0.05 * (i % 3); P.at(Math.sin(a) * q, 0, Math.cos(a) * q, a * 1.7); P.box(0, 0.22, 0, 0.2 + 0.05 * (i % 2), 0.17, 0.17, G); }
    return b.geometry(); })();
  const stakes = new THREE.InstancedMesh(stakeGeo, S.twinMaterial(S.mats().solid, 'inst'), IDS.length * 4 + 1); stakes.name = 'home-stakes'; stakes.castShadow = false; stakes.frustumCulled = false; group.add(stakes);
  const heapGeo = {
    driftwood: (() => { const b = new S.Builder(6), P = new Kit.Poly(b); P.at(0, 0, 0, 0); for (let i = 0; i < 4; i++) P.box(0, 0.09 + (i % 2) * 0.12, (i - 1.5) * 0.18, 1.5 - i * 0.15, 0.14, 0.14, Kit.lin(['#b9ad98', '#a89a84', '#c9bea8', '#9a8c78'][i]), { ry: i * 0.3 - 0.4 }); return b.geometry(); })(),
    stone: (() => { const b = new S.Builder(7), P = new Kit.Poly(b); P.at(0, 0, 0, 0); for (let i = 0; i < 5; i++) P.lathe((i % 3 - 1) * 0.35, 0, (i - 2) * 0.18, [[0.2, 0], [0.24, 0.1], [0.16, 0.2], [0, 0.24]], 5, Kit.lin(['#a39b8e', '#8c919b', '#b8b2a6'][i % 3])); return b.geometry(); })(),
    thatch: (() => { const b = new S.Builder(8), P = new Kit.Poly(b); P.at(0, 0, 0, 0); for (let i = 0; i < 4; i++) { P.push(0, 0.03 + i * 0.03, 0, i * 0.8); P.quad([-0.1, 0, -0.9], [0.1, 0, -0.9], [0.35, 0, 0.9], [-0.35, 0, 0.9], Kit.lin(i % 2 ? '#a98a4a' : '#8f7a3e')); P.pop(); } return b.geometry(); })(),
  };
  const heaps = {}, spots = [];
  for (const k of ['driftwood', 'stone', 'thatch']) { const m = new THREE.InstancedMesh(heapGeo[k], S.twinMaterial(S.mats().solid2, 'inst'), GATHER[k].spots); m.name = 'home-heaps-' + k; m.castShadow = false; m.frustumCulled = false; heaps[k] = m; group.add(m); }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  const setI = (im, i, x, y, z, ry, s, sy = s) => { _q.setFromEuler(_e.set(0, ry, 0)); im.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q, _s.set(s, sy, s))); };
  function placeStakes() {
    let n = 0;
    if (view.claimed) for (const id of IDS) {
      if (lvOf(id)) continue; const p = plots[id], hw = p.w / 2, hd = p.d / 2;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const [x, z] = toWorld(p, sx * hw, sz * hd); setI(stakes, n++, x, H(x, z) - 0.15, z, p.ry, 1); }
    }
    if (!view.claimed || n === 0) { setI(stakes, n++, CLAIM.x, H(CLAIM.x, CLAIM.z) - 0.2, CLAIM.z, 0.9, 1); stakes.geometry = postGeo; } else stakes.geometry = stakeGeo;   // the marker post above the dock
    stakes.count = n; stakes.instanceMatrix.needsUpdate = true;
  }
  function placePlants() {
    const lv = lvOf('garden'), I = placed.info.garden; 
    if (!lv || !I || !I.beds || (building && building.id === 'garden')) { leafMesh(null); return; }
    const h = G(), K = Kit.makeKit(H), B = K.P.leaves = leafTarget(), of = Object.fromEntries(CROPS.map((c) => [c.id, c]));
    drawCrops(K, I.beds, cropsAt(lv).map((c) => (c.level === 3 ? null : c.id)), (id) => (guest() ? 1 : 0.25 + 0.75 * Math.min(1, (h.crops[id] | 0) / of[id].cap)));   // (the fruit of level 3 grows on the trees)
    { const b = B.small[0], n = K.solid.pos.length; for (const k of ['lf', 'nrm']) while (b[k].length < b.pos.length) b[k].push(0); for (let i = 0; i < n; i++) { b.pos.push(K.solid.pos[i]); b.col.push(K.solid.col[i]); b.lf.push(0); b.nrm.push(0); if (i % 3 === 0) b.sway.push(0); } }   // their stakes and fruit in the same mesh
    leafMesh(B);
  }
  // gather spots: driftwood on the upper beach, stone on the beach, fronds under the palms (found on the real ground, avoiding the plots)
  function nearPlot(x, z, pad) {
    for (const id of IDS) { const p = plots[id], dx = x - p.x, dz = z - p.z, c = Math.cos(p.ry), s = Math.sin(p.ry), lx = dx * c - dz * s, lz = dx * s + dz * c;
      const ext = id === 'docks' ? [2, -2, 40] : id === 'boatshed' ? [4, -7, 12] : id === 'carepen' ? [p.w / 2 + 1, -p.d / 2 - 1, 12] : [p.w / 2 + 1.5, -p.d / 2 - 1.5, p.d / 2 + 3];
      if (Math.abs(lx) < ext[0] + pad && lz > ext[1] - pad && lz < ext[2] + pad) return true; }
    return Math.hypot(x - world.dock.x, z - (world.dock.zroot - 2)) < 9 || Math.hypot(x - world.hut.x, z - world.hut.z) < 7 || (market && market.stall && Math.hypot(x - market.stall.x, z - market.stall.z) < 6);
  }
  const blocked = (x, z, r) => world.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r) || world.boxes.some((b) => Math.hypot(b.x - x, b.z - z) < Math.max(b.hw, b.hd) + r);
  function findSpots() {
    const out = { driftwood: [], stone: [], thatch: [] };
    for (const [k, h0, h1, a0] of [['driftwood', 0.7, 1.3, 0.2], ['stone', 0.3, 0.75, 1.9]]) {
      for (let i = 0; i < 64 && out[k].length < GATHER[k].spots; i++) {
        const a = a0 + i * 2.39996, dx = Math.sin(a), dz = Math.cos(a);
        for (let r = 70; r > 20; r -= 0.5) { const x = dx * r, z = dz * r, h = H(x, z); if (h < h0) continue; if (h > h1) break;
          if (!nearPlot(x, z, 1) && !blocked(x, z, 1.2) && out[k].every((s) => Math.hypot(s.x - x, s.z - z) > 12)) out[k].push({ x, z, y: h }); break; }
      }
    }
    for (const o of world.obstacles) {
      if (out.thatch.length >= GATHER.thatch.spots) break;
      if (o.r !== 0.5 || o.bush || Math.hypot(o.x, o.z) > 60) continue;
      const x = o.x + 1.3, z = o.z + 0.7, h = H(x, z); if (h < 0.8 || nearPlot(x, z, 0.5) || blocked(x, z, 0.6)) continue;
      if (out.thatch.every((s) => Math.hypot(s.x - x, s.z - z) > 8)) out.thatch.push({ x, z, y: h });
    }
    return out;
  }
  const spotList = findSpots();
  for (const k in spotList) spotList[k].forEach((s, i) => {
    const id = `${k}-${i}`, sp = { id, kind: k, i, ...s };
    spots.push(sp);
    setI(heaps[k], i, s.x, s.y - 0.02, s.z, hash2(i, 7) * 6, 1);
    state.addInteractable({ id: 'home-gather-' + id, x: s.x, z: s.z, r: 2.2, label: `E ${GATHER[k].label}`, enabled: () => !takenToday(id), use: () => gather(sp) });
  });
  for (const k in heaps) heaps[k].count = spotList[k].length;
  const takenToday = (id) => { const h = G(); return h.taken.day === state.g.day && h.taken.ids.includes(id); };
  function showHeaps() {
    for (const sp of spots) { const t = takenToday(sp.id); setI(heaps[sp.kind], sp.i, sp.x, sp.y - 0.02, sp.z, hash2(sp.i, 7) * 6, t ? 0.0001 : 1); }
    for (const k in heaps) heaps[k].instanceMatrix.needsUpdate = true;
  }
  function gather(sp) {
    const h = G(); if (h.taken.day !== state.g.day) h.taken = { day: state.g.day, ids: [] };
    if (h.taken.ids.includes(sp.id)) return;
    const n = gatherYield(sp.kind, sp.i, state.g.day); h.taken.ids.push(sp.id);
    h.mat[sp.kind] = (h.mat[sp.kind] | 0) + n;
    say(`${MATERIALS[sp.kind].name}: ${n} gathered. You have ${h.mat[sp.kind]}.${h.claimed ? '' : ' Claim the Key at the marker post above the dock to build with it.'}`);
    showHeaps(); emit('change'); state.emit('change');
  }
  // salvage on the old wreck of the home reef: E while diving beside it, once a day
  const wreck = world.wreck;
  let nearWreck = false;
  if (player && wreck) {
    let otherI = player.onInteract || null, otherN = player.onNear || null;
    const can = () => player.mode === 'dive' && Math.hypot(player.position.x - wreck.x, player.position.z - wreck.z) < GATHER.salvage.reach + 6 && G().salvageDay !== state.g.day;
    // (E answers only when the prompt on screen is ours: a wreck's own find within reach shows its prompt and takes the press)
    const mineI = (t) => { if (nearWreck && can()) { salvage(); return true; } return otherI ? otherI(t) : false; };
    const mineN = () => { if (otherN) otherN(); nearWreck = can() && !player.prompt; if (nearWreck) player.prompt = 'E ' + GATHER.salvage.label; };
    const homeI = homeLayer(mineI, () => otherI), homeN = homeLayer(mineN, () => otherN);   // Phase 11 (2.2): away from home the layers under ours answer
    Object.defineProperty(player, 'onInteract', { configurable: true, get: () => homeI, set: (f) => { otherI = f; } });
    Object.defineProperty(player, 'onNear', { configurable: true, get: () => homeN, set: (f) => { otherN = f; } });
  }
  function salvage() {
    const h = G(); if (h.salvageDay === state.g.day) return; h.salvageDay = state.g.day;
    const S2 = GATHER.salvage; for (const m of ['timber', 'iron', 'rope']) h.mat[m] = (h.mat[m] | 0) + S2[m];
    say(`You work loose ${S2.timber} sound planks, ${S2.rope} lengths of rope and ${S2.iron} pieces of ironwork. They are stored on the Key.`);
    emit('change'); state.emit('change');
  }

  // ---- interactables: the marker post, and one at each plot's front
  state.addInteractable({ id: 'home-claim', x: CLAIM.x, z: CLAIM.z, r: 2.6, label: 'E claim Driftwood Key', enabled: () => !view.claimed && !guest(), use: () => open(null) });
  { const bed = { id: 'home-bed', r: 1.6, label: 'E sleep until morning', enabled: () => { const hr = state.hour(); return !!placed.of.house && !!placed.of.house.room && (hr >= 18 || hr < 5) && !(market && market.sleeping); }, use: () => { if (market && market.sleep) market.sleep(); else state.sleep(); } };   // by the bed in the house (its room: home-look.js houseInside)
    for (const k of ['x', 'z']) Object.defineProperty(bed, k, { get: () => (placed.of.house && placed.of.house.room ? placed.of.house.spots.bed[k] : 1e9) }); state.addInteractable(bed); }
  state.addInteractable({ id: 'home-plan', x: CLAIM.x, z: CLAIM.z, r: 2.6, label: 'E open the building plan for the Key', enabled: () => view.claimed, use: () => open(null) });
  // where E answers at a plot: the building's door, or before it stands the ground before the plot; somewhere dry you can stand and walk to
  const doors = new Map();
  function doorOf(id) {
    let q = doors.get(id); if (q) return q;
    const I = placed.info[id], p = plots[id], d = lvOf(id) && I && (I.spots.door || I.spots.root), [x, z] = d ? [d.x, d.z] : toWorld(p, 0, p.shore ? -p.d / 2 - 1.2 : p.d / 2 + 1.6), y = d ? d.y : p.y;
    q = { x, y, z };
    if (!atHome()) return q;
    const W = wallsBy(x, z, 6), h = surface(x, z, y);
    if (h < 0.15 || !clearOf(x, z, W.boxes, W.posts) || !wayOut(x, z, h, W)) { const s = standNear(x, z, h, { ...W, min: 0.15 }); if (s) q = s; }
    doors.set(id, q); return q;
  }
  /** Four metres straight ahead one way or another: enough to know a place is not shut in, for much less than the flood. */
  function wayOut(x, z, y, W) {
    for (let a = 0; a < 12; a++) { const dx = Math.sin(a * Math.PI / 6), dz = Math.cos(a * Math.PI / 6); let h = y, d = 0.25; for (; d <= 4; d += 0.25) { const n = surface(x + dx * d, z + dz * d, h); if (n < 0 || Math.abs(n - h) > 0.35 || !clearOf(x + dx * d, z + dz * d, W.boxes, W.posts)) break; h = n; } if (d > 4) return true; }
    return false;
  }
  for (const id of IDS) {
    const it = { id: 'home-plot-' + id, x: 0, z: 0, r: 2.4, get label() { return lvOf(id) ? `E ${nameOf(id)}: ${BUILDINGS[id].levels[lvOf(id) - 1].name.toLowerCase()}` : `E build here: the ${nameOf(id)}`; },
      enabled: () => view.claimed && !(building && building.id === id), use: () => open(id) };
    Object.defineProperty(it, 'x', { get: () => doorOf(id).x }); Object.defineProperty(it, 'z', { get: () => doorOf(id).z });
    state.addInteractable(it);
  }

  // ---- building
  // The build moment (BUILD_SECONDS): scaffolding and stacks of the step's materials go up, the new step grows part by part from the ground
  // while the old one goes the same way under it, and the scaffolding comes down. Three meshes drawn by range (workOrder), gone at the end.
  function workMesh(pos, col, name) {
    const nrm = flatNormals(pos), m = new THREE.Mesh(geoOf({ pos, col, nrm, gr: grainOf(pos, pos[0] || 0, pos[2] || 0) }), solidMat); m.name = name; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m); work.meshes.push(m); return m;
  }
  function orderedMesh(c, p, top, along, name) {   // (the panes with it, dark: the lamps are lit when the work is done)
    const pos = new Float32Array(c.solid.pos.length + c.glass.pos.length), col = new Float32Array(pos.length); pos.set(c.solid.pos); pos.set(c.glass.pos, c.solid.pos.length); col.set(c.solid.col); col.set(c.glass.col, c.solid.col.length);
    const { order, key } = workOrder(pos, p, top, along), P2 = new Float32Array(pos.length), C2 = new Float32Array(pos.length);
    for (let i = 0; i < order.length; i++) { const o = order[i] * 9; for (let k = 0; k < 9; k++) { P2[i * 9 + k] = pos[o + k]; C2[i * 9 + k] = col[o + k]; } }
    return { mesh: workMesh(P2, C2, name), key };
  }
  function makeWork() {
    const { id, level } = building, p = plots[id], c = piece(id, level), was = level > 1 ? piece(id, level - 1) : null, along = id === 'docks'; let top = 1;
    for (const q of was ? [c, was] : [c]) for (let i = 0; i < q.solid.pos.length; i += 3) top = Math.max(top, along ? (q.solid.pos[i] - p.x) * Math.sin(p.ry) + (q.solid.pos[i + 2] - p.z) * Math.cos(p.ry) : q.solid.pos[i + 1] - p.y);
    work.fresh = orderedMesh(c, p, top, along, 'home-rising'); work.old = was ? orderedMesh(was, p, top, along, 'home-replaced') : null;
    const sc = scaffolding(id, c, costOf(id, level)); work.scaf = sc ? { mesh: workMesh(sc.pos, sc.col, 'home-scaffold'), n: sc.n, heaps: sc.heaps } : null;
    showWork(building.t);
  }
  function dropWork() { for (const m of work.meshes) dropMesh(m); work.meshes.length = 0; work.fresh = work.old = work.scaf = null; work.solid = false; }
  /** The work as it looks t seconds in (any t: a guest may join in the middle), and the walls that count then. */
  function showWork(t) {
    const r = shownAt(t), k = t / BUILD_SECONDS, solid = r >= (building.id === 'docks' ? 1 : WORK.solid);   // (a longer jetty holds nobody before its planks are down)
    if (work.fresh) { const { mesh, key } = work.fresh; mesh.geometry.setDrawRange(0, (r >= 1 ? key.length : countBelow(key, r)) * 3); }
    if (work.old) { const { mesh, key } = work.old, a = r >= 1 ? key.length : countBelow(key, r - WORK.lag); mesh.geometry.setDrawRange(a * 3, (key.length - a) * 3); }
    if (work.scaf) { const { mesh, n, heaps } = work.scaf, u = k < WORK.up ? k / WORK.up : k > WORK.strike ? Math.max(0, (1 - k) / (1 - WORK.strike)) : 1; mesh.geometry.setDrawRange(0, Math.round(heaps * Math.min(1, u * 6) + (n - heaps) * u) * 3); }
    if (solid !== work.solid) { work.solid = solid; if (atHome()) placeColliders(); }
  }
  /** Poles, ledgers, braces, a ladder and planks round the new step, and stacks of what it is made of by the way in. Triangles bottom up, the stacks first. */
  function scaffolding(id, c, cost) {
    const p = plots[id], K = Kit.makeKit(H), P = K.P, pole = Kit.lin('#b3925f'), poleD = Kit.lin('#8f7046'), plank = Kit.lin('#c9a870'), mul = (a, k) => a.map((v) => v * k);
    const gy = (lx, lz) => { const [x, z] = toWorld(p, lx, lz); return H(x, z) - p.y; }, cs = Math.cos(p.ry), sn = Math.sin(p.ry);
    let x0 = 0, x1 = 0, z0 = 0, z1 = 0, top = 0; const L = c.solid.pos, wx = p.w / 2 + 1.5, wz = p.d / 2 + 1.5;
    for (let i = 0; i < L.length; i += 3) { const y = L[i + 1] - p.y; if (y < 1) continue; const dx = L[i] - p.x, dz = L[i + 2] - p.z, lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; if (Math.abs(lx) > wx || Math.abs(lz) > wz) continue; x0 = Math.min(x0, lx); x1 = Math.max(x1, lx); z0 = Math.min(z0, lz); z1 = Math.max(z1, lz); top = Math.max(top, y); }
    // the stacks: up to four of the step's materials, on dry ground either side of the way in
    P.at(p.x, p.y, p.z, p.ry); const back = p.shore ? -1 : 1, at = [];
    for (const [u, v] of [[-1, 0.7], [1, 0.7], [-1, -0.1], [1, -0.1], [-1, 1.5], [1, 1.5]]) { const lx = u * (p.w / 2 + 2.1), lz = back * (v * p.d / 2 + (v > 1 ? 1 : 0)), [x, z] = toWorld(p, lx, lz); if (gy(lx, lz) + p.y > 0.4 && clearOf(x, z, c.info.boxes, world.obstacles, 0.7)) at.push([lx, lz]); }
    Object.entries(cost.mats).sort((a, b) => b[1] - a[1]).slice(0, 4).forEach(([m], i) => {
      if (!at[i]) return; const [lx, lz] = at[i]; P.push(lx, gy(lx, lz), lz, 0.4 * (hash2(i, p.w) - 0.5));
      if (m === 'stone') for (let k = 0; k < 6; k++) P.box((k % 3 - 1) * 0.42, 0.14 + (k > 2 ? 0.26 : 0), (k % 2 - 0.5) * 0.3, 0.4, 0.3, 0.42, mul(Kit.PAL.stone, 0.8 + 0.3 * hash2(k, 3)), { ry: hash2(k, 5) });
      else if (m === 'brick') for (let k = 0; k < 6; k++) P.box(0, 0.08 + k * 0.13, 0, 1.0 - (k === 5 ? 0.5 : 0), 0.12, 0.55, mul(Kit.PAL.brick, 0.85 + 0.25 * hash2(k, 7)));
      else if (m === 'thatch') for (let k = 0; k < 5; k++) { P.push(-0.55, 0.17 + (k > 2 ? 0.27 : 0), (k % 3 - 1) * 0.36 + (k > 2 ? 0.18 : 0), 0.1 * (hash2(k, 8) - 0.5), 0, -Math.PI / 2); P.lathe(0, 0, 0, [[0, 0], [0.21, 0.02], [0.14, 0.5], [0.2, 1.1], [0, 1.12]], 6, mul(Kit.lin('#b59a5e'), 0.8 + 0.3 * hash2(k, 9))); P.pop(); }   // tied bundles lying side by side
      else if (m === 'rope') P.lathe(0, 0, 0, [[0.3, 0], [0.36, 0.1], [0.32, 0.22], [0.16, 0.24], [0.14, 0.06]], 8, Kit.PAL.rope);
      else if (m === 'iron' || m === 'glass') { P.box(0, 0.24, 0, 0.7, 0.44, 0.5, poleD); P.box(0, 0.48, 0, 0.76, 0.05, 0.56, plank); }
      else for (let k = 0; k < 7; k++) P.box(0.1 * (hash2(k, 2) - 0.5), 0.08 + Math.floor(k / 3) * 0.14, (k % 3 - (k > 5 ? 0 : 1)) * 0.24, 1.9, 0.12, 0.2, mul(m === 'timber' ? plank : Kit.lin('#b9ad98'), 0.82 + 0.3 * hash2(k, 4)));
      P.pop();
    });
    const heaps = K.solid.pos.length / 9;
    if (top > 2 && !['docks', 'garden', 'carepen'].includes(id)) {   // (a jetty, beds and pens need none)
      const o = 0.55, X0 = x0 - o, X1 = x1 + o, Z0 = z0 - o, Z1 = z1 + o, lifts = []; for (let y = 2; y < Math.max(2.1, top - 0.7); y += 1.9) lifts.push(y); const h = lifts[lifts.length - 1] + 1.05;
      const sides = [[[X0, Z1], [X1, Z1]], [[X1, Z0], [X0, Z0]], [[X1, Z1], [X1, Z0]], [[X0, Z0], [X0, Z1]]];
      sides.forEach(([[ax, az], [bx, bz]], si) => {
        const len = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.round(len / 2.4)), ux = (bx - ax) / len, uz = (bz - az) / len, at2 = (t) => [ax + (bx - ax) * t, az + (bz - az) * t];
        for (let i = 0; i < n; i++) { const [x, z] = at2(i / n), g = Math.min(gy(x, z), 0); P.box(x, (h + g - 0.2) / 2, z, 0.09, h - g + 0.2, 0.09, mul(pole, 0.85 + 0.25 * hash2(i, si)), { ry: hash2(i, si + 4) }); }
        for (const y of [...lifts, h - 0.12]) P.beam([ax - ux * 0.25, y - 0.09, az - uz * 0.25], [bx + ux * 0.25, y - 0.09, bz + uz * 0.25], 0.075, poleD);
        for (let l = 0; l < lifts.length; l++) {
          const [qx, qz] = at2((l + si) % 2 ? 0 : 1 / n), [rx, rz] = at2((l + si) % 2 ? 1 / n : 0), lo = l ? lifts[l - 1] : Math.max(0.1, gy(qx, qz) + 0.1); P.beam([qx, lo, qz], [rx, lifts[l], rz], 0.06, pole);
          if (si < 2 || lifts.length > 1) for (let i = 0; i < n; i++) for (const w of [-0.02, 0.24]) {   // planks along the lift, inside the poles, one short here and there
            if (hash2(i * 7 + l, si * 3 + w) < 0.18) continue; const [mx, mz] = at2((i + 0.5) / n); P.box(mx + uz * -(w + 0.1), lifts[l], mz + ux * (w + 0.1), len / n - 0.05 + 0.3 * hash2(i, l + si), 0.05, 0.22, mul(plank, 0.8 + 0.3 * hash2(i + l, w * 9 + si)), { ry: -Math.atan2(uz, ux) });
          }
        }
      });
      const lx = X1 - 0.5, g = gy(lx, Z1 + 0.7); for (const u of [-0.2, 0.2]) P.beam([lx + u, g, Z1 + 0.75], [lx + u, lifts[0] + 0.6, Z1 + 0.05], 0.06, poleD); for (let y = g + 0.3; y < lifts[0] + 0.4; y += 0.33) { const t = (y - g) / (lifts[0] + 0.6 - g); P.box(lx, y, Z1 + 0.75 - 0.7 * t, 0.42, 0.04, 0.05, pole); }
    }
    // bottom up (the stacks stay first)
    const A = K.solid, n = A.pos.length / 9; if (!n) return null;
    const low = (t) => Math.min(A.pos[t * 9 + 1], A.pos[t * 9 + 4], A.pos[t * 9 + 7]), part = Array.from({ length: n }, (_, i) => i), yOf = new Float32Array(n);
    for (let t = 0; t < n; t += 12) { let y = 1e9; for (let i = t; i < Math.min(n, t + 12); i++) y = Math.min(y, low(i)); for (let i = t; i < Math.min(n, t + 12); i++) yOf[i] = y; }
    part.sort((a, b) => (a < heaps ? 0 : 1) - (b < heaps ? 0 : 1) || (a < heaps ? a - b : yOf[a] - yOf[b] || a - b));
    const pos = new Float32Array(n * 9), col = new Float32Array(n * 9); part.forEach((t, i) => { for (let k = 0; k < 9; k++) { pos[i * 9 + k] = A.pos[t * 9 + k]; col[i * 9 + k] = A.col[t * 9 + k]; } });
    return { pos, col, n, heaps };
  }
  function startBuild(id, level, t = 0) { dropWork(); building = { id, level, t }; redraw(); }
  function stopWork() { if (!building && !work.meshes.length) return; building = null; dropWork(); }
  function finishBuild() {
    const b = building; stopWork(); redraw();
    if (b) { emit('built', b.id, b.level); state.emit('home-built', b.id, b.level); emit('change'); say(`The ${BUILDINGS[b.id].levels[b.level - 1].name.toLowerCase()} is built.`); }
  }
  function build(id, o = {}) {
    if (guest()) return askBuild(id);
    if (building) return { ok: false, reason: `The ${nameOf(building.id)} is still going up.` };
    const h = G(), fundOnly = !!o.fundOnly, money = fundOnly ? 0 : state.g.money;
    if (fundOnly && !o.free) { const c = costOf(id, levelOf(h, id) + 1), gp = c ? guestPays(c.coins, h.fund) : { ok: false, reason: 'There is no such building.' }; if (!gp.ok) return gp; }
    const r = applyBuild(h, id, money + (h.fund | 0), !!o.free);
    if (!r.ok) return r;
    if (r.coins) { const p = payBuild(r.coins, h.fund, money); h.fund = (h.fund | 0) - p.fromFund; if (p.fromPurse) state.addMoney(-p.fromPurse); r.fromFund = p.fromFund; }
    view = shown(); state.emit('change'); state.save && state.save();
    if (o.instant) { redraw(); emit('built', id, r.level); state.emit('home-built', id, r.level); emit('change'); }
    else startBuild(id, r.level);
    return r;
  }
  function claim() {
    if (guest()) return { ok: false, reason: 'The host owns the Key.' };
    const h = G(); if (h.claimed) return { ok: false, reason: 'The Key is already yours.' };
    if (state.g.money < CLAIM.coins) return { ok: false, reason: `Claiming costs ${CLAIM.coins} coins.` };
    if (CLAIM.coins) state.addMoney(-CLAIM.coins);
    h.claimed = true; h.claimDay = state.g.day; h.cropDay = state.g.day; view = shown(); placeStakes();
    emit('claim'); state.emit('home-claim'); emit('change'); state.emit('change'); state.save && state.save();
    return { ok: true };
  }

  // ---- night: windows and the warm spill light up with the dusk
  let lastGlow = -1;
  function lights() {
    const g = Math.round(Math.min(1, Math.max(0, (SHARED.night.value - 0.15) / 0.5)) * 20) / 20; if (g === lastGlow) return; lastGlow = g;
    for (const [m, base, lit, tag] of [[near.glass, near.glassBase, near.glassLit, near.glassTag], [near.glow, near.glowBase, near.glowLit, near.glowTag]]) {
      if (!m) continue; const a = m.geometry.attributes.color.array;
      for (let v = 0, i = 0; v < tag.length; v++, i += 3) { const k = g * tag[v]; a[i] = base[i] + (lit[i] - base[i]) * k; a[i + 1] = base[i + 1] + (lit[i + 1] - base[i + 1]) * k; a[i + 2] = base[i + 2] + (lit[i + 2] - base[i + 2]) * k; }
      m.geometry.attributes.color.needsUpdate = true;
    }
    if (near.glow) near.glow.material.visible = g > 0 || near.glowDay;   // by day the lamps' spill adds nothing: drawn only for what shines by day too (the sheen on the pools)
    if (near.lights) { const Ly = near.lights, a = Ly.attr.array; for (let v = 0; v < Ly.tag.length; v++) for (let c = 0; c < 3; c++) a[v * 3 + c] = Ly.lit[v * 3 + c] * g * Ly.tag[v]; Ly.attr.needsUpdate = true; }
  }
  // ---- level of detail: the detailed buildings near the Key, the shells from afar, nothing past the haze
  let lodState = null;
  function lod(focus) {
    const d = Math.hypot(focus.x, focus.z), st = d > FAR_D ? 'off' : d > (lodState === 'near' ? NEAR_D + 40 : NEAR_D) ? 'far' : 'near';
    if (st !== lodState) { lodState = st; layers(st); }
    details(focus, st === 'near');
    if (near.leaves) { near.leaves.mesh.visible = st === 'near'; if (st === 'near' && camera && camera.getWorldPosition) near.leaves.update(camera); }
    if (near.pools) near.pools.update(st === 'near' ? (player && player.position) || focus : null, Math.min(1, Math.max(0, (SHARED.night.value - 0.15) / 0.5)));
    if (near.trophy) near.trophy.update(st === 'near' ? (player && player.position) || focus : null, Math.min(1, Math.max(0, (SHARED.night.value - 0.15) / 0.5)));
    if (near.room) { const P = st === 'near' ? (player && player.position) || focus : null, inn = near.room.update(P, Math.min(1, Math.max(0, (SHARED.night.value - 0.15) / 0.5))); if (near.lights) near.lights.mesh.visible = st !== 'off' && !inn; }   // (the points of light are for afar: from in here none shows)
  }
  // the small parts: each building's own when the lens is near enough, by how big they look (a raised lens narrows camera.fov, as in
  // outposts.js). The index is only written when a building changes, a few times on a walk across the Key.
  const sizes = {};   // building -> how many of DETAIL.sizes show (kept over a rebuild)
  function details(focus, on) {
    const D = near.detail; if (!D) return; if (!on) { D.mesh.visible = false; return; }
    const e = camera ? camera.position : focus, k = camera && camera.fov ? Math.min(1, Math.tan(camera.fov * Math.PI / 360) / FOV0) : 1; let key = '';
    for (const q of D.of) key += sizes[q.id] = q.box[0] > q.box[1] ? 0 : detailFrom(plots[q.id], q.box, e.x, e.z, k, sizes[q.id], camera ? e.y : 0);
    if (D.fish) key += sizes.fish = detailFrom(plots.aquarium, D.fish, e.x, e.z, k, sizes.fish, camera ? e.y : 0);
    if (key !== D.key) {
      D.key = key; const g = D.mesh.geometry, I = g.index.array; let n = 0;
      for (const q of D.of) for (let v = q.at * 3, end = (q.at + q.ends[sizes[q.id]] - q.ends[0]) * 3; v < end; v++) I[n++] = v;
      g.index.needsUpdate = true; g.setDrawRange(0, n); if (D.glass && near.glass) near.glass.geometry.setDrawRange(0, D.glass[sizes.fish]);   // (the fish are last in the panes' mesh)
    }
    D.mesh.visible = D.mesh.geometry.drawRange.count > 0;
  }
  function layers(st) {
    for (const m of [near.solid, near.glass, near.glow, stakes, heaps.driftwood, heaps.stone, heaps.thatch, shadowMesh, ...work.meshes]) if (m) m.visible = st === 'near';
    if (farMesh) farMesh.visible = st === 'far';
    if (near.lights) near.lights.mesh.visible = st !== 'off';   // the window lights show over the far shells too
  }

  // ---- co-op: the host publishes the island; a guest follows it (and sees a build go up)
  let pubT = 0, sig = '', sig2 = '';
  function coop(dt) {
    if (!net || net.mode === 'solo' || SHOW_ALL) return;
    if (net.mode === 'host' && sharedW) {
      if ((pubT -= dt) > 0) return; pubT = building ? 0.25 : 1;
      const h = G(); sharedW.home = { c: h.claimed ? 1 : 0, ...(keepNow() ? { k: keepNow() } : {}), l: IDS.map((id) => h.lv[id] | 0).join(''), m: h.trophies.slice(0, 8).map((t) => [Math.round(t.len * 100) / 100, Math.round(t.kg * 10) / 10]),
        mt: encodeCounts(MATERIAL_IDS, h.mat), f: h.fund | 0, cr: encodeCounts(CROPS.map((c) => c.id), h.crops), b: building ? [IDS.indexOf(building.id), building.level, Math.round(building.t * 10)] : null };
      return;
    }
    if ((pubT -= dt) > 0) return; pubT = 0.25;
    const v = shown(), s = (v.claimed ? 'c' : '') + IDS.map((id) => v.lv[id] | 0).join('') + v.trophies.map((t) => t.len).join(',') + v.keep;
    const hb = v.b;
    if (s !== sig) {
      sig = s; view = v;
      if (hb && !building) startBuild(hb.id, hb.level, hb.t);
      else redraw();
      emit('change');
    } else {
      const s2 = JSON.stringify([v.mat, v.fund, v.crops]); view = v; if (s2 !== sig2) { sig2 = s2; emit('change'); if (openId !== undefined) render(); }
      if (hb && !building) startBuild(hb.id, hb.level, hb.t);
    }
    if (building && !hb && building.t > 0.5) building.t = Math.max(building.t, BUILD_SECONDS);   // the host's build is up: finish ours now
    else if (building && hb && hb.id === building.id && Math.abs(hb.t - building.t) > 1) building.t = hb.t;
  }
  // ---- co-op: what a guest asks of the host's Key (net requests; coophome.js keeps a gift if the host leaves first)
  const CH = () => coopHub.inst;
  const mats0 = () => { const o = {}; for (const m of MATERIAL_IDS) o[m] = G().mat[m] | 0; return o; };
  function giveMats(want) {
    const C = CH(); if (!guest() || !C) return { ok: false, reason: 'Only a guest gives to the host\'s Key.' };
    const g = giftOf(mats0(), want); if (!g.total) return { ok: false, reason: 'You have none of those materials in your store. Gather them on the Key or buy them at the Gullhaven chandlery.' };
    const h = G();
    for (const [m, n] of Object.entries(g.give)) {
      h.mat[m] = (h.mat[m] | 0) - n; if (!h.mat[m]) delete h.mat[m];
      C.send('hGive', { m, n }, () => { const hh = G(); hh.mat[m] = (hh.mat[m] | 0) + n; emit('change'); });
    }
    state.emit('change'); state.save && state.save(); emit('change');
    return { ok: true, reason: '', text: `You give ${Object.entries(g.give).map(([m, n]) => `${n} ${MATERIALS[m].name.toLowerCase()}`).join(', ')} to the Key.` };
  }
  // A Creative sandbox's coins are free (the purse fills itself): they never go to a normal game's Key fund, nor a normal game's coins to a sandbox's.
  const selfCreative = () => !!(state.g.mode && state.g.mode.id === 'creative');
  const peerCreative = (peer) => { for (const i of net && net.peers ? net.peers() : []) if (i.peer === peer) return !!(i.p && i.p.ctc); return false; };
  const sameKind = (peer) => coinsMayPass(selfCreative(), peer == null ? !!(net.hostPresence && net.hostPresence()?.ctc) : peerCreative(peer));
  function giveCoins(n) {
    const C = CH(); n = Math.floor(n); if (!guest() || !C || !(n > 0)) return { ok: false, reason: 'Only a guest gives to the Key fund.' };
    if (!sameKind(null)) return { ok: false, reason: 'A Creative sandbox and a normal game cannot share coins. The Key fund stays as it is.' };
    if (state.g.money < n) return { ok: false, reason: `You have ${Math.floor(state.g.money)} coins, not ${n}.` };
    state.addMoney(-n); if (!C.send('hFund', { n }, () => state.addMoney(n))) return { ok: false, reason: REQ_FULL };   // refused: coophome gave the coins back
    state.save && state.save();
    return { ok: true, reason: '', text: `You put ${n} coins in the Key fund.` };
  }
  function askBuild(id) {
    const C = CH(), B = BUILDINGS[id]; if (!C || !B) return { ok: false, reason: 'The host owns the Key: only the host can build on it.' };
    if (view.b) return { ok: false, reason: `The ${nameOf(view.b.id)} is still going up.` };
    const c = checkBuild({ claimed: view.claimed, lv: view.lv, mat: view.mat }, id, view.fund);
    if (!c.ok) return { ok: false, reason: `${c.reason.replace('you have', 'the Key fund holds')} Give what is missing from your own store and purse, or ask the host to build it.` };
    C.send('hBuild', { b: id });   // not 'id': net.request uses that for its own id
    return { ok: true, level: c.level, asked: true };
  }
  if (net && net.onRequest) net.onRequest((peer, req) => {
    if (!req || net.mode !== 'host' || !/^h(Give|Fund|Build|Pick)$/.test(req.k)) return;
    const C = CH(), who = C ? C.peerName(peer) : 'Your friend', h = G();
    const note = (t) => { if (C) C.grant(peer, 'note', 0, t.slice(0, 64)); };
    if (req.k === 'hGive' && MATERIALS[req.m]) {
      const n = Math.max(0, Math.min(COOP_RULES.maxGift, Math.floor(req.n) || 0)); if (!n) return;
      h.mat[req.m] = (h.mat[req.m] | 0) + n; say(`${who} gives ${n} ${MATERIALS[req.m].name.toLowerCase()} to the Key.`); emit('change'); state.save && state.save();
    } else if (req.k === 'hFund') {
      if (!sameKind(peer)) return;   // a sandbox's free coins never reach a normal save (the guest's own check normally stops it first)
      const n = Math.max(0, Math.min(COOP_RULES.maxGift, Math.floor(req.n) || 0)); if (!n) return;
      h.fund = (h.fund | 0) + n; h.gifts[who] = (h.gifts[who] | 0) + n;
      const ks = Object.keys(h.gifts); if (ks.length > 8) delete h.gifts[ks[0]];
      say(`${who} puts ${n} coins in the Key fund. It holds ${h.fund}.`); emit('change'); state.save && state.save();
    } else if (req.k === 'hBuild' && typeof req.b === 'string' && BUILDINGS[req.b]) {
      const id = req.b, r = build(id, { fundOnly: true });
      if (r.ok) { say(`${who} starts work on the ${BUILDINGS[id].levels[r.level - 1].name.toLowerCase()}, paid from the Key fund.`); note(`Work starts on the ${BUILDINGS[id].levels[r.level - 1].name.toLowerCase()}.`); }
      else note(r.reason);
    } else if (req.k === 'hPick') {
      let n = 0, back = 0;
      // Phase 9: if the guest never gets the pick (they leave, or the game ends first), it goes back in the garden
      const lost = (id, k) => () => { const h2 = G(); h2.crops[id] = (h2.crops[id] | 0) + k; if (!back) say(`The garden pick for ${who} never reached them, so it is back in the garden.`); back += k; placePlants(); emit('change'); state.save && state.save(); };
      for (const c of CROPS) { const have = h.crops[c.id] | 0, k = pickShare(have, true); if (!k) continue; const got = api.takeCrop(c.id, k); if (got && C) { C.grant(peer, 'crop', got, c.id, lost(c.id, got)); n += got; } }
      if (C) C.grant(peer, 'cropDone', n, ''); if (n) say(`${who} picks ${n} from the garden.`);
    }
  });
  // the save follows a session change (a guest goes back to its own Key)
  let wasGuest = guest();
  if (net && net.on) net.on('mode', () => {
    const g = guest(), own = building && g && !wasGuest ? building : null;
    if (g || wasGuest) stopWork();   // the building going up was on the other Key (your own step is in your save already)
    wasGuest = g; if (own) state.emit('home-built', own.id, own.level);
    sig = ''; pubT = 0; refresh(true);
  });

  // ---- catches: the biggest of each species goes on the trophy wall
  state.on('catch', (item) => { if (guest()) return; if (addTrophy(G(), item) && lvOf('trophy')) { const was = mountSig(); view = shown(); if (mountSig() !== was) redraw(); emit('change'); } });   // (a fish that hangs on the wall)
  // the garden grows each morning
  state.on('quest', () => { if (guest()) return; const was = view.keep; view = shown(); if (view.keep !== was) redraw(); });   // (a keepsake to hang up)
  state.on('time', () => { if (guest()) return; if (growCrops(G(), state.g.day)) { placePlants(); emit('change'); } });

  function refresh(geo) { view = shown(); if (geo) redraw(); else { placeStakes(); placePlants(); } showHeaps(); emit('change'); }

  // ═════════════════════════════ the panel ═════════════════════════════
  injectCss();
  const root = document.createElement('div'); root.className = 'twh-root';
  root.innerHTML = '<div class="twh-panel" role="dialog" aria-label="Driftwood Key"></div>';
  const panel = root.firstChild;
  let openId = undefined, note = '', noteBad = false;
  for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev === 'wheel' });
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act, b.dataset); else if (e.target === root) close(); });
  window.addEventListener('keydown', (e) => {
    if (openId === undefined) return; if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return;
    if (e.code === 'Escape' || isAction(e, 'interact')) { if (!e.repeat) close(); e.preventDefault(); }
    e.stopImmediatePropagation();
  }, true);
  function open(id = null) {
    if (openId !== undefined) return; openId = id; note = ''; noteBad = false; pauseHold(state, 'home', () => openId !== undefined);
    if (!guest() && growCrops(G(), state.g.day)) placePlants();
    document.body.appendChild(root); render();
  }
  function close() { if (openId === undefined) return; openId = undefined; root.remove(); pauseRelease(state, 'home'); }
  function act(a, d) {
    if (a === 'close') return close();
    if (a === 'claim') { const r = claim(); note = r.ok ? 'Driftwood Key is yours. The plots are marked with stakes: walk to one and press E to build.' : r.reason; noteBad = !r.ok; return render(); }
    if (a === 'build') { const r = build(d.id); if (r.ok && r.asked) { note = `You ask to start the ${BUILDINGS[d.id].levels[r.level - 1].name.toLowerCase()} from the Key fund.`; noteBad = false; return render(); } if (r.ok) { close(); say(`Work starts on the ${BUILDINGS[d.id].levels[r.level - 1].name.toLowerCase()}.`); return; } note = r.reason; noteBad = true; return render(); }
    if (a === 'give') { const id = d.id, want = id ? missingMats(costOf(id, lvOf(id) + 1).mats, view.mat) : (d.m ? { [d.m]: 1e6 } : null); const r = giveMats(want); note = r.ok ? r.text : r.reason; noteBad = !r.ok; return render(); }
    if (a === 'fund') { const r = giveCoins(+d.n); note = r.ok ? r.text : r.reason; noteBad = !r.ok; return render(); }
    if (a === 'go') { openId = d.id; note = ''; return render(); }
    if (a === 'plan') { openId = null; note = ''; return render(); }
    if (a === 'sleep') { close(); if (market && market.sleep) market.sleep(); else state.sleep(); return; }
    if (a === 'ice-store' || a === 'ice-take') { const r = iceAct(a); if (r) { note = r.text; noteBad = !r.ok; } return render(); }
    if (a === 'buy') { const r = shopAct('home-buy', d); note = r.note; noteBad = r.bad; return render(); }
  }
  const matLine = (mats, have) => Object.entries(mats).map(([m, n]) => { const hv = (have[m] | 0); return `<span class="${hv >= n ? 'ok' : 'short'}">${esc(MATERIALS[m].name)} ${Math.min(hv, n)}/${n}</span>`; }).join(' ');
  function guestStepHtml(id, s) {
    const lv = lvOf(id), B = BUILDINGS[id];
    if (lv >= 3) return s + '<p class="q">This is the finest it gets.</p></section>';
    const L = B.levels[lv], cost = costOf(id, lv + 1), c = checkBuild({ claimed: view.claimed, lv: view.lv, mat: view.mat }, id, view.fund);
    const miss = missingMats(cost.mats, view.mat), mine = giftOf(mats0(), miss);
    s += `<div class="step"><b>${lv ? 'Next' : 'First'}: ${esc(L.name)}</b><p>${esc(L.text)}</p><p class="cost">${cost.coins} coins · ${matLine(cost.mats, view.mat)}</p>
      <p class="q">The host owns the Key. You can give materials from your own store and coins to the Key fund, and start this step yourself once the fund and the Key's store pay for all of it.</p>
      <button data-act="give" data-id="${id}"${mine.total ? '' : ' disabled'}>Give what is missing from your store</button>
      <button class="${c.ok && !view.b ? 'go' : ''}" data-act="build" data-id="${id}"${c.ok && !view.b ? '' : ' disabled'}>Build it from the Key fund</button>${c.ok ? '' : `<p class="why">${esc(c.reason.replace('and you have', 'and the Key fund holds'))}</p>`}</div>`;
    return s + '</section>';
  }
  function fundHtml() {
    const h = G(), f = guest() ? view.fund : h.fund | 0, gifts = guest() ? null : Object.entries(h.gifts || {});
    if (!guest() && !f && !(gifts && gifts.length)) return '';
    let s = `<section><h3>The Key fund</h3><p class="q">The fund holds ${f} coins. ${guest() ? 'Builds take their coins from the fund first. Only the fund pays for a step you start.' : 'Your builds take their coins from the fund first, then from your purse.'}</p>`;
    if (gifts && gifts.length) s += `<p class="q">Given by ${gifts.map(([k, n]) => `${esc(k)} (${n})`).join(', ')}.</p>`;
    if (guest()) s += `<p>${COOP_RULES.giveCoins.map((n) => `<button data-act="fund" data-n="${n}"${state.g.money >= n ? '' : ' disabled'}>Give ${n} coins</button>`).join(' ')}</p>`;
    return s + '</section>';
  }
  function stepHtml(id) {
    const h = G(), lv = lvOf(id), B = BUILDINGS[id], c = guest() ? null : checkBuild(h, id, state.g.money + (h.fund | 0));
    let s = `<section><h3>${esc(B.name)}${lv ? ` · ${esc(B.levels[lv - 1].name)}` : ''}</h3>`;
    if (lv) s += `<p class="q">${esc(B.levels[lv - 1].text)}</p>`;
    if (guest()) return guestStepHtml(id, s);
    if (lv < 3) {
      const L = B.levels[lv], cost = costOf(id, lv + 1);
      s += `<div class="step"><b>${lv ? 'Next' : 'First'}: ${esc(L.name)}</b><p>${esc(L.text)}</p><p class="cost">${cost.coins} coins · ${matLine(cost.mats, h.mat)}</p>
        ${L.needs ? `<p class="q">Needs ${Object.entries(L.needs).map(([k, l]) => `the ${esc(BUILDINGS[k].levels[l - 1].name.toLowerCase())}`).join(' and ')}.</p>` : ''}
        <button class="${c.ok ? 'go' : ''}" data-act="build" data-id="${id}"${c.ok ? '' : ' disabled'}>${lv ? 'Build the next step' : 'Build it'}</button>${c.ok ? '' : `<p class="why">${esc(c.reason)}</p>`}</div>`;
    } else s += '<p class="q">This is the finest it gets.</p>';
    return s + '</section>';
  }
  function useHtml(id) {
    const lv = lvOf(id); if (!lv) return '';
    if (id === 'house') { const hr = state.hour(), ok = hr >= 18 || hr < 5; return `<section><h3>Your bed</h3><p class="q">${ok ? 'Sleep until morning. The game saves.' : 'You can sleep here from six in the evening.'}</p><button data-act="sleep"${ok ? '' : ' disabled'}>Sleep until morning</button></section>`; }
    if (id === 'trophy') {
      const n = CAPACITY.trophy.mounts[lv - 1], T = view.trophies.slice(0, n);
      return `<section><h3>The plaques</h3>${T.length ? `<ul class="list">${T.map((t) => `<li>${esc(plaque(t))}</li>`).join('')}</ul>` : '<p class="q">Nothing mounted yet. The heaviest fish of each kind you catch goes on the wall.</p>'}<p class="q">Room for ${n} mount${n > 1 ? 's' : ''}.</p></section>`;
    }
    if (id === 'garden') {
      const h = G(), cs = cropsAt(lv);
      return `<section><h3>In the garden store</h3><ul class="list">${cs.map((c) => `<li>${esc(c.name)}: ${(h.crops[c.id] | 0)} of ${c.cap}</li>`).join('')}</ul><p class="q">The beds give a little every morning.</p></section>`;
    }
    if (id === 'lookout') { const S2 = sightings(); return `<section><h3>From the lookout</h3>${S2.length ? `<ul class="list">${S2.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="q">Nothing in sight just now.</p>'}<p class="q">The watch reaches about ${(CAPACITY.lookout.range[lv - 1] / 1000).toFixed(1)} km.</p></section>`; }
    if (id === 'icehouse' && !guest()) return iceHtml(lv);
    const cap = capacity(id), keys = Object.keys(cap); if (!keys.length) return '';
    const words = { racks: 'fish racks', benches: 'work benches', boats: 'boats on the slip', dryDock: 'dry dock', berths: 'berths', length: 'metres of jetty', pools: 'pools', fish: 'fish in the pools', animals: 'animals in care', swimmers: 'swimmers in the tidal pen', iceKg: 'kg of fish on ice', nets: 'nets on the racks', beds: 'beds' };
    return `<section><h3>What it holds</h3><p class="q">${keys.filter((k) => cap[k]).map((k) => (k === 'dryDock' ? 'A dry dock' : `${cap[k]} ${words[k] || k}`)).join(', ')}.</p></section>`;
  }
  // the ice house keeps fish (home-perks.js): the same words and buttons as an outpost's storage (travel.js)
  const boatAtKey = () => { const b = get('boat'); return !!(b && b.position && atHome() && Math.hypot(b.position.x, b.position.z) < HOME_PERKS.keyR); };
  const iceable = (l) => (l || []).filter((f) => !f.loot);
  function iceHtml(lv) {
    const g = state.g, l = iceList(g), max = CAPACITY.icehouse.iceKg[lv - 1], hold = boatAtKey(), any = iceable(g.bag).length || (hold && iceable(g.hold).length);
    return `<section><h3>Storage</h3><p class="q">${Math.round(iceUsed(g))} of ${max} kg used.</p>
      <p>Leave every fish from your bag${hold ? ' and the hold' : ''} here. <button data-act="ice-store"${any ? '' : ' disabled'}>Store</button></p>
      ${l.length ? `<p>${l.length} fish stored: ${esc([...new Set(l.map((f) => f.name))].slice(0, 4).join(', '))}. <button data-act="ice-take">Take all</button></p>` : ''}</section>`;
  }
  function iceAct(a) {
    const g = state.g, max = CAPACITY.icehouse.iceKg[Math.max(1, lvOf('icehouse')) - 1]; let r;
    if (guest() || !lvOf('icehouse')) return null;
    if (a === 'ice-store') { const n = iceStore(g, [...iceable(g.bag), ...(boatAtKey() ? iceable(g.hold) : [])], max, (id) => state.removeFish([id])); r = { ok: n > 0, text: n ? `Left ${n} fish in the store at Driftwood Key.` : `The store is full: it holds ${max} kg.` }; }
    else { const n = iceTake(g, () => state.bagFull(), (f) => g.bag.push(f)); r = { ok: n > 0, text: n ? `Took ${n} fish from the store into your bag.` : 'Your fish bag is full.' }; }
    state.emit('change'); state.save && state.save(); return r;
  }
  function planHtml() {
    const h = G();
    let s = `<section><h3>The plan</h3><p class="q">Plots are marked with stakes. Walk to one and press E, or choose here.</p><table>`;
    for (const id of IDS) { const lv = lvOf(id), B = BUILDINGS[id], c = guest() ? checkBuild({ claimed: view.claimed, lv: view.lv, mat: view.mat }, id, view.fund) : checkBuild(h, id, state.g.money + (h.fund | 0));
      s += `<tr><td><button class="link" data-act="go" data-id="${id}">${esc(B.name)}</button></td><td>${lv ? esc(B.levels[lv - 1].name) : '<span class="q">not built</span>'}</td><td>${lv < 3 ? `${esc(B.levels[lv].name)}: ${costOf(id, lv + 1).coins} coins${c && c.ok ? ' <b class="ok">ready</b>' : ''}` : 'finest'}</td></tr>`; }
    return s + '</table></section>';
  }
  function matsHtml() {
    const h = G();
    if (guest()) return `<section><h3>Materials</h3><table><tr><td></td><td class="n q">on the Key</td><td class="n q">yours</td><td></td></tr>${MATERIAL_IDS.map((m) => `<tr><td>${esc(MATERIALS[m].name)}</td><td class="n">${view.mat[m] | 0}</td><td class="n">${h.mat[m] | 0}</td><td>${h.mat[m] ? `<button data-act="give" data-m="${m}">Give all</button>` : ''}</td></tr>`).join('')}</table></section>`;
    return `<section><h3>Materials on the Key</h3><table>${MATERIAL_IDS.map((m) => `<tr><td>${esc(MATERIALS[m].name)}</td><td class="n">${h.mat[m] | 0}</td><td class="q">${esc(MATERIALS[m].from)}</td></tr>`).join('')}</table></section>`;
  }
  function render() {
    if (openId === undefined) return;
    let body = '', title = 'Driftwood Key';
    if (!view.claimed) {
      body = guest() ? '<section><p class="q">The host has not claimed the Key yet.</p></section>' : `<section><h3>Claim the Key</h3><p class="q">The island has a dock, a hut and a market, and nobody holds it. Drive in the marker post and it is yours to build on: a house, a smokehouse, a jetty on the sheltered side and more, each in three steps.</p>
        <p class="q">You pay for each building in coins and materials. Gather driftwood, stone and thatch on the Key, salvage from the old wreck on the home reef, or buy the rest at the Gullhaven chandlery.</p>
        <button class="go" data-act="claim">Claim Driftwood Key</button></section>`;
    } else if (openId) { title = BUILDINGS[openId].name; body = stepHtml(openId) + useHtml(openId) + `<section><button class="link" data-act="plan">See the whole plan</button></section>` + fundHtml() + matsHtml(); }
    else body = planHtml() + fundHtml() + matsHtml();
    panel.innerHTML = `<div class="twh-head"><b>${esc(title)}</b><span>${esc(state.clockText())}</span><div class="twh-money">${Math.floor(state.g.money)} coins</div><button class="twh-x" data-act="close">Esc</button></div>
      <div class="twh-body">${body}</div>${note ? `<div class="twh-note${noteBad ? ' bad' : ''}" role="status">${esc(note)}</div>` : ''}`;
  }

  // ---- the Gullhaven chandlery sells building materials (town.js shows this section and passes the clicks back)
  function shopHtml(ui) {
    const h = G();
    return `<section><h3>Building stores</h3><p class="q">Elowen takes orders for the sawyer, the ropemaker, the smith and the trading boats, and sends them over to Driftwood Key on the next boat.</p>
      <table>${MATERIAL_IDS.filter((m) => MATERIALS[m].price).map((m) => { const M = MATERIALS[m], p = M.price * M.lot; return chandRow({ name: M.name, have: `${h.mat[m] | 0} on the Key`, price: p, unit: `coins for ${M.lot}`, money: state.g.money, key: `hm-${m}`, data: { act: 'home-buy', m } }, ui); }).join('')}</table></section>`;
  }
  function shopAct(a, d) {
    if (a !== 'home-buy') return null;
    const M = MATERIALS[d.m]; if (!M || !M.price) return { note: 'That is not sold here.', bad: true };
    const p = M.price * M.lot; if (state.g.money < p) return { note: `${M.lot} ${M.name.toLowerCase()} costs ${p} coins and you have ${Math.floor(state.g.money)}.`, bad: true };
    state.addMoney(-p); const h = G(); h.mat[d.m] = (h.mat[d.m] | 0) + M.lot; emit('change'); state.save && state.save();
    return { note: `Bought ${M.lot} ${M.name.toLowerCase()}. You have ${h.mat[d.m]} on the Key.`, bad: false };
  }

  // ---- the lookout: what the watch can see from the Key (sails, birds over bait, weather), lines from docs/drafts/phase6-home-market.md D
  function sightings() {
    const lv = lvOf('lookout'); if (!lv) return [];
    const R = CAPACITY.lookout.range[lv - 1], out = [], seen = new Set(), T = get('town'), W = get('weather'), oc = get('ocean');
    const dir = (x, z) => { const b = (Math.atan2(x, -z) * 180 / Math.PI + 360) % 360; return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(b / 45) % 8]; };
    const km = (d) => (d < 1000 ? `${Math.round(d / 100) * 100} m` : `${(d / 1000).toFixed(1)} km`);
    const tg = T && T.scopeTargets ? T.scopeTargets() : [];
    for (const g of tg) {
      const d = Math.hypot(g.x, g.z); if (d > R) continue;
      if (g.kind === 'sail' && !seen.has('sail')) { seen.add('sail'); out.push(`"Trader off the point, with her deck crates under canvas." ${g.name.split(',')[0]}, ${km(d)} to the ${dir(g.x, g.z)}.`); }
      if (g.kind === 'bait' && !seen.has('bait')) { seen.add('bait'); out.push(`"Terns are dropping into a tight patch off the reef." Birds over a bait ball, ${km(d)} to the ${dir(g.x, g.z)}.`); }
    }
    if (W && typeof W.at === 'function') for (let k = 0; k < 12 && !seen.has('wx'); k++) for (const dd of [R * 0.5, R]) {
      const a = k / 12 * Math.PI * 2, x = Math.sin(a) * dd, z = Math.cos(a) * dd, w = W.at(x, z);
      if (w && (w.sigma > 0.4 || w.fog > 0.5)) { seen.add('wx'); out.push(`${w.fog > 0.5 ? 'A fog bank' : '"A dark line\'s moving across the bay. There\'s wind behind it."'} ${w.fog > 0.5 ? '' : (w.sigma > 0.7 ? 'A storm front' : 'A squall line')} ${km(dd)} to the ${dir(x, z)}.`.replace(/\s+/g, ' ')); break; }
    }
    if (!out.length && oc && oc.wind && oc.wind.speed < 3) out.push('"The water\'s flat out to Whalebone. Even the flag\'s hanging."');
    return out;
  }

  // ═════════════════════════════ hooks ═════════════════════════════
  function capacity(id) { const lv = lvOf(id), C2 = CAPACITY[id]; if (!lv || !C2) return {}; const o = {}; for (const k in C2) o[k] = C2[k][lv - 1]; return o; }
  const api = {
    get claimed() { return !!view.claimed; },
    has: (id) => lvOf(id) > 0,
    level: (id) => lvOf(id),
    /** The next step of a building for the homestead page: { claimed, needs: what must stand first, in words, or '' }. */
    check(id) { const h = G(), c = checkBuild(h, id, Infinity); return { claimed: !!h.claimed, needs: c.needs && c.needs.length ? c.reason : '' }; },
    /** For the camera boom: the walls, ceiling and roof of the house's room while the player stands in it. */
    solidAt(x, y, z) { const I = placed.of.house, P = player && player.position; return !!(I && I.room && P && roomSolid(I.room, P.x, P.y, P.z, x, y, z)); },
    /** homestead.js draws building id while its next step goes up over days: it is left out here, but its walls and floors stay. null: none. */
    setRising(id) { if (id === rising) return; rising = id; redraw(); },
    setPaint(p) { if (JSON.stringify(p) === JSON.stringify(paint)) return; paint = p; if (lvOf('house')) redraw(); },
    capacity,
    spot(id, name) { const I = placed.info[id]; return (I && lvOf(id) && I.spots[name]) ? { ...I.spots[name] } : null; },
    plot: (id) => (plots[id] ? { ...plots[id] } : null),
    /** For wildlife.js: { x, z, r, built } of a building's plot (the care pen and the aquarium), or null. */
    berths() { const I = placed.info.docks; return I && lvOf('docks') ? I.berths.map((b) => ({ ...b })) : []; },
    jetty() { const I = placed.info.docks, p = plots.docks; if (!I || !lvOf('docks')) return null; return { root: { x: p.x, z: p.z }, heading: p.ry, len: I.len, hw: 1.1, y: p.y }; },
    homes() { const lv = lvOf('house'); return lv ? [{ building: 'house', beds: CAPACITY.house.beds[lv - 1] - 1 }] : []; },
    jobs() { const out = []; for (const J of JOBS) { const lv = lvOf(J.building); if (lv && J.slots[lv - 1]) out.push({ building: J.building, job: J.job, slots: J.slots[lv - 1] }); } return out; },
    crops() { return { ...(guest() ? view.crops || {} : G().crops) }; },
    /** co-op: how many of n ripe a pick takes here (half in a co-op game, coophome pickShare); a guest's pick asks the host. */
    pickShare: (n) => pickShare(n, !!(net && net.mode !== 'solo')),
    coopPick() { const C = CH(); if (!guest() || !C) return false; C.send('hPick', {}); return true; },
    giveMats, giveCoins, get fund() { return guest() ? view.fund : G().fund | 0; }, keyMaterials() { return { ...(guest() ? view.mat : G().mat) }; },
    takeCrop(id, n = 1) { if (guest()) return 0; const h = G(), have = h.crops[id] | 0, k = Math.max(0, Math.min(have, n | 0)); if (k) { h.crops[id] = have - k; if (!h.crops[id]) delete h.crops[id]; placePlants(); emit('change'); } return k; },
    trophies() { return view.trophies.map((t) => ({ ...t })); },
    materials() { const h = G(), o = {}; for (const m of MATERIAL_IDS) o[m] = h.mat[m] | 0; return o; },
    addMaterial(id, n) { if (!MATERIALS[id]) return 0; const h = G(); h.mat[id] = Math.max(0, (h.mat[id] | 0) + Math.round(n)); if (!h.mat[id]) delete h.mat[id]; emit('change'); return h.mat[id] | 0; },
    on(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, []); listeners.get(ev).push(fn); return () => { const a = listeners.get(ev), i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }; },
    boatGround(x, z) {
      for (const id of ['docks', 'boatshed']) {
        if (!lvOf(id)) continue; const p = plots[id], dx = x - p.x, dz = z - p.z, c = Math.cos(p.ry), s = Math.sin(p.ry), lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (id === 'docks') { const L = CAPACITY.docks.length[lvOf(id) - 1]; if ((Math.abs(lx) < 1.4 && lz > -1 && lz < L + 0.3) || (lvOf(id) === 3 && lx > -4.8 && lx < (lz > L + 0.3 ? 8.1 : 4.8) && lz > L && lz < L + 4.8)) return 1; }   // the landing, with the lee stage and its punt at the +x end
        else if (lvOf(id) === 1 ? Math.abs(lx) < 3 && lz > -7 && lz < 5.3 : Math.abs(lx) < (lz > 7.6 ? 4.6 : 3.75) && lz > -6 && lz < 9.8) return 1;   // the slip shed's walks; the dock's quays, gates and balance beams
      }
      return null;
    },
    update(dt, t, focus) {
      coop(dt);
      if (stale) redraw();   // changed while away: the Key's own ground answers again now
      if (building) {
        building.t += dt; showWork(building.t);
        if (building.t >= BUILD_SECONDS && !(guest() && view.b && view.b.id === building.id)) finishBuild();   // a guest finishes with the host
      }
      if (unsettled.size && !state.worldHeld) { settle(); unsettled.clear(); }   // (after a load: once the player stands where the save says)
      if (focus) lod(focus);
      lights();
    },
    ice: { act: iceAct, html: iceHtml }, open, close, get isOpen() { return openId !== undefined; }, build, claim, sightings, shopHtml, shopAct,
    get building() { return building ? { ...building } : null; },
    refresh: () => refresh(true),
    _plots: plots, _placed: placed, _group: group, _near: near, _spots: spots, _sharedW: sharedW,
  };
  refresh(true);
  return api;
}

function injectCss() {
  if (typeof document === 'undefined' || document.getElementById('twh-css')) return;
  const s = document.createElement('style'); s.id = 'twh-css';
  s.textContent = `
.twh-root{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;background:rgba(3,14,22,.35);font:13.5px/1.4 system-ui,sans-serif;color:#eaf7ff;padding:16px;box-sizing:border-box}
.twh-panel{box-sizing:border-box;width:min(660px,100%);max-height:min(720px,100%);display:flex;flex-direction:column;background:rgba(14,30,26,.94);border:1px solid rgba(190,230,200,.22);border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.5);overflow:hidden}
.twh-head{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid rgba(190,230,200,.15)}.twh-head b{font-size:16px}.twh-head span{color:#a9cbe0;font-size:12px}
.twh-money{margin-left:auto;color:#ffd27a;font-weight:600}.twh-body{overflow:auto;padding:4px 16px 12px}
.twh-body section{padding:10px 0;border-bottom:1px solid rgba(190,230,200,.1)}.twh-body h3{margin:0 0 6px;font-size:14px;color:#ffd27a}
.twh-body p{margin:4px 0}.twh-body .q{color:#a9cbe0}.twh-body .why{color:#ffb4a0;font-size:12.5px}.twh-body .cost span{margin-right:8px;font-size:12.5px}
.twh-body .ok{color:#9be3a8}.twh-body .short{color:#ffb4a0}.twh-body .step{background:rgba(255,255,255,.04);border-radius:8px;padding:8px 10px;margin-top:6px}
.twh-body table{width:100%;border-collapse:collapse;font-size:12.5px}.twh-body td{padding:3px 6px 3px 0;vertical-align:top}.twh-body td.n{text-align:right;white-space:nowrap}
.twh-body .list{margin:4px 0;padding-left:18px}
.twh-panel button{font:inherit;color:#eaf7ff;background:rgba(190,230,200,.12);border:1px solid rgba(190,230,200,.25);border-radius:8px;padding:6px 11px;cursor:pointer}
.twh-panel button.go{background:#ffd27a;color:#2a1c00;border-color:#ffd27a;font-weight:600}.twh-panel button[disabled]{opacity:.5;cursor:default}
.twh-panel button.link{background:none;border:none;padding:0;color:#9fd6e6;text-decoration:underline}
.twh-panel button:focus-visible{outline:2px solid #ffd27a;outline-offset:1px}.twh-x{padding:4px 9px!important;font-size:12px}
.twh-note{padding:9px 16px;border-top:1px solid rgba(190,230,200,.15);color:#9be3a8}.twh-note.bad{color:#ffb4a0}`;
  document.head.appendChild(s);
}

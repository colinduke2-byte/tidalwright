// Tidewright: settlers on Driftwood Key (Phase 7, agent living). Once you have claimed the Key and built your own house,
// people from the other islands and passing boats come to settle, one at a time (docs/drafts/phase7-settlers.md section 1).
// Each arrives with a preferred house size, a feature they ask for and a job. You build them a home on one of the Key's
// settler plots (palm-roof, shingled or stone, section 2), they move in, work at their job (each job has a real effect in
// the game), talk, ask you for one thing from another island, and leave if they stay unhappy too long.
// The rescued crew who live on the Key (villagers.js, home.js) are untouched: this module only reads home.js through its API.
//
//   const settlers = createSettlers({ scene, world, state, player, camera, net, journal, weather });   (window.__tw.settlers)
//   settlers.update(dt, t)          once per frame (index.html, with the other Phase 7 living hooks)
//   settlers.open() / close() / isOpen   the settlers' board (E at the board by the landing): who wants what, homes, wares
//   settlers.act(cmd, d) -> { ok, reason?, text? }   what the board's buttons do: 'build' { id, plot, style }, 'offer' { id, plot },
//                                   'buy' { id }, 'lesson' { id }, 'talk' { id }
//   settlers.list()                 [{ id, name, status, mood, reasons, plot, job }] for the People pages and tests
//   settlers.day()                  run the morning now (tests): arrivals, moods, leaving, the daily work
//
// Pure part (node-safe, tests/living/node.mjs): SETTLERS, PLOTS, STYLES, SIZES, FEATURES, TUNE, houseCost, plotTags,
// featureMet, moodOf, nextArrival, morning, cleanSettlersSave, talkLine.
// Save: state.g.settlers = { v: 1, day, last, s: { id: { st, day, plot, mood, sad, talk, n, req, gift, left, lesson } },
//   h: { plotId: { style, size, addon, who } }, keep: [gift names] }.
// Co-op: the host owns the village. The host publishes w.stl = { h: [[plot, style, size, addon, who]], s: [[id, st, mood]] };
// a guest draws the host's houses and settlers and can talk to them, but only the host builds, offers homes and runs the days.
import { goRound, roomAt } from './folk-way.js';   // round you and round each other
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import * as P from './poi-props.js';
import { buildPersonSteps } from './rescues.js';
import { frameBudget } from './lod.js';
import { dayPlan, freeSpot } from './villagers.js';
import { folkActs, lookOf as personaOf } from './folk-acts.js';   // Phase 9 (charfolk): work at the trade, rain gear, lanterns, who they are
import { PLOTS as HOME_PLOTS, WIND_TOWARD, MATERIALS } from './home.js';
import { practise } from './skills.js';
import { coopHub } from './coophome.js';
import { homeLayer } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

// ═════════════════════════════ THE TABLE (every number in one place, for the economy agent) ═════════════════════════════
export const TUNE = {
  firstDelay: 1,          // days after your own house stands before the first settler comes
  gapDays: 2,             // days between arrivals (after the last one has a home)
  waitDays: 7,            // a settler with no home waits this many unhappy days before sailing on
  leaveDays: 4,           // a settler who has moved in leaves after this many unhappy days in a row
  returnDays: 20,         // one who left may come back this many days later
  unhappy: 45,            // a mood below this is unhappy
  talkDays: 6,            // days without a word before it weighs on them
  mood: { base: 60, noHome: -35, small: -35, big: 5, feature: 10, noFeature: -15, work: 5, noWork: -20, request: 10, lonely: -10, carer: 5 },
  // A settler's house. Coins by size; materials by style and size (home.js MATERIALS). Built at once (a crew of the settlers' friends).
  house: {
    coins: { small: 600, medium: 1400, large: 2800 },
    mats: {
      palm:    { small: { driftwood: 8, thatch: 12, rope: 2 }, medium: { driftwood: 12, thatch: 20, stone: 6, rope: 4 }, large: { driftwood: 16, thatch: 30, stone: 14, rope: 6 } },
      shingle: { small: { timber: 14, stone: 4, iron: 3 }, medium: { timber: 24, stone: 8, iron: 5 }, large: { timber: 40, stone: 14, iron: 8 } },
      stone:   { small: { stone: 20, thatch: 8, timber: 4 }, medium: { stone: 34, timber: 10, iron: 3 }, large: { stone: 56, timber: 16, iron: 5 } },
    },
    addon: { coins: 250, mats: { timber: 6, rope: 2 } },   // the feature built with the house (a yard, a front room, ...)
  },
  // The jobs' effects (each settler's job does something real; drafts' notes: a stall, a recipe, cheaper repairs, a bigger store).
  work: {
    potterCoins: 12,                       // Endellion sells her jars to the traders: coins each morning she works
    kitOff: 0.4,                           // Sennen (hull patch), Osei (rope and twine), Jonah (sail palm and twine): this much off a kit
    lessonSecs: 300,                       // Wilmet's chart lesson: this much sailing practice (skills.js), once a day
    bakerPantry: { biscuit: 2, breadfruit: 1 },   // Beatriz's bench each morning (cooking.js pantry)
    curerPantry: { salt: 3 },              // Dorcas: coarse salt for curing
    gardenPantry: { herbs: 2, pepper: 1, ginger: 1 },   // Salome
    smithIron: { lot: 5, price: 6 },       // Merrick: nails and ironwork, 5 for 6 coins each (the chandlery asks 8)
    ropeLot: { lot: 5, price: 4 },         // Osei: rope, 5 for 4 coins each (the chandlery asks 5)
  },
  walk: 1.15, keyR: 300, drawR: 420,       // m/s; near the Key (m); settlers drawn within this distance of the camera
  board: { x: 4.5, z: -19.5, r: 2.6 },     // the settlers' board on the landing green, beside the path and clear of the house door (S-10, Phase 14)
};

// The house styles and sizes (section 2): names and what they are made of.
export const SIZES = ['small', 'medium', 'large'];
export const SIZE_DIM = { small: [4.2, 3.6], medium: [5.4, 4.4], large: [7.0, 5.4] };   // m: width, depth of the body
export const STYLES = {
  palm:    { name: 'Palm-roof house', small: ['Thatch hut', 'Timber, palm thatch and cane. A low roof hangs over a single shutter and a narrow doorstep.'],
    medium: ['Palm cottage', 'Timber, palm thatch and lime plaster. White walls sit under deep eaves with space for a bench.'],
    large: ['Palm veranda house', 'Timber, stone footings and palm thatch. A broad shaded veranda runs past the front rooms.'] },
  shingle: { name: 'Shingled house', small: ['Shingle cabin', 'Timber, wooden shingles and stone piers. A steep roof sits over a short flight of steps.'],
    medium: ['Boarded cottage', 'Timber, wooden shingles and lime plaster. Wide boards frame a plastered doorway with a small porch.'],
    large: ['Shingle house', 'Timber, wooden shingles and stone footings. The main roof runs down over a side room with its own door.'] },
  stone:   { name: 'Stone house', small: ['Limewashed hut', 'Fieldstone, lime plaster and palm thatch. The whitewashed walls have a deep window opening and a broad sill.'],
    medium: ['Stone cottage', 'Fieldstone, lime plaster and timber shingles. A timber lintel spans the door beneath a short shingled hood.'],
    large: ['Courtyard house', 'Fieldstone, reclaimed coral rag, lime plaster and timber shingles. Low white rooms look onto a paved yard sheltered from the wind.'] },
};
export const STYLE_IDS = Object.keys(STYLES);

// The settler plots on Driftwood Key (world metres; checked on the terrain by tests/living/browser.mjs: dry, not too steep,
// clear of home.js's plots, the palms, the hut, the fire and the dock). max: the biggest house the plot takes.
export const PLOTS = [
  { id: 'p1', x: 32, z: -17, ry: 3.0, max: 'large' }, { id: 'p2', x: 42, z: -5, ry: 1.75, max: 'medium' }, { id: 'p3', x: -24, z: -6, ry: -1.9, max: 'medium' },
  { id: 'p4', x: -38, z: 3, ry: -1.45, max: 'small', level: true }, { id: 'p5', x: -35, z: 18, ry: -1.2, max: 'medium' }, { id: 'p6', x: -26, z: 31, ry: -0.7, max: 'large' },
  { id: 'p7', x: -3, z: 33, ry: 0.05, max: 'medium' }, { id: 'p8', x: 7, z: 34, ry: 0.1, max: 'medium' }, { id: 'p9', x: 22, z: -15, ry: 3.1, max: 'small' }, { id: 'p10', x: -27, z: 10, ry: -1.4, max: 'large' },
  { id: 'p11', x: 21, z: -4, ry: 3.0, max: 'medium' },
];
// ry: the front faces (sin ry, cos ry): the sea or the path past the door (keyplan.js lays the rows out: the east row by the landing
// faces the cove, the west row the weather shore, the south row the lee beach). Each plot stands on its own terrace (keyplan.js PADS).
const DOCK_ROOT = { x: 0.5, z: -24 }, STORE = { x: 10, z: -20.5 };   // world.js's landing and the Key market stall (its terrace, keyplan.js PADS)

// The features asked for (the "Home" line of each settler). plot: a place the plot must be; addon: built with the house.
export const FEATURES = {
  yard:      { name: 'a sheltered yard for drying pots', addon: true },
  slip:      { name: 'a view of the slip', plot: 'slip' },
  frontRoom: { name: 'a front room for a bench and a slate board', addon: true },
  tree:      { name: 'a sunny patch for a breadfruit tree', addon: true },
  ropewalk:  { name: 'a level path for the ropewalk', plot: 'level' },
  smokehouse:{ name: 'a place close to the smokehouse and upwind of its chimney', plot: 'smoke' },
  landing:   { name: 'a clear view of the landing', plot: 'landing' },
  garden:    { name: 'a garden plot and a rain barrel by the door', addon: true },
  path:      { name: 'a dry path between the docks and the store', plot: 'path' },
  quietRoom: { name: 'a quiet room away from the boat shed', addon: true, plot: 'quiet' },
};

// The ten settlers (section 1). need: the home.js building their job works in (they come once it stands).
const F = (o) => o;
export const SETTLERS = [
  F({ id: 'endellion', name: 'Endellion', age: 36, from: 'Gullhaven', job: 'Potter', size: 'medium', feature: 'yard', need: null, effect: 'potter',
    why: 'She wants a wheel of her own and enough yard to dry pots without moving them every time a cart comes through.',
    jobText: 'She turns clay into lidded jars for the galley and broad dishes for the gardens.',
    arriving: 'Put the drying boards under the eaves. A shower can undo a morning’s work.', atWork: 'Bring me clay without roots in it. I can sift out the small stones.',
    evening: 'You can hear the lids settle as the pots cool.', request: 'Bring a sack of clean sand from above the wash at Palm Ring for her drying boards.',
    fetch: { at: 'atoll', what: 'a sack of clean sand', cost: 0 }, gift: 'A glazed jar with a fitted lid.', giftKind: 'keep',
    look: { palette: { skin: '#e9b892', skinShade: '#cc9672', hair: '#6b3a22', shirt: '#b86a4a', stripe: '#efe3cc', trim: '#efe3cc', shorts: '#5a4a3c', accent: '#d9a23a' }, hair: 'bob', hat: 'bandana', top: 'camp', sleeve: 'elbow', legs: 'trousers', feet: 'sandal', face: { eyes: 'almond', brows: 'soft', lashes: true, freckles: true } } }),
  F({ id: 'sennen', name: 'Sennen', age: 19, from: 'Gullhaven', job: 'Boatbuilder’s apprentice', size: 'small', feature: 'slip', need: 'boatshed', effect: 'patchKit',
    why: 'He wants to learn how a boat goes together and has heard that Cadan will let him work on more than loose boards.',
    jobText: 'He prepares patches and replacement planks at the boat shed.',
    arriving: 'Leave room beside the slip for the planks. The long ones won’t go round a corner.', atWork: 'Lay the old board on the new one. You can take the curve straight off it.',
    evening: 'Cadan let me mark the cut today. He only looked over it once.', request: 'Bring three straight pine offcuts from Whalebone for his first set of patches.',
    fetch: { at: 'whalebone', what: 'three straight pine offcuts', cost: 0 }, gift: 'A fitted pine repair patch.', giftKind: 'patch',
    look: { palette: { skin: '#f3cba8', skinShade: '#dba483', hair: '#c9893a', shirt: '#3f6f8c', stripe: '#e9e2d0', trim: '#e9e2d0', shorts: '#4a4038', accent: '#d8a83a' }, hair: 'tousle', hat: false, top: 'jersey', sleeve: 'elbow', legs: 'trousers', feet: 'boot', face: { eyes: 'round', brows: 'fine', freckles: true } } }),
  F({ id: 'wilmet', name: 'Wilmet', age: 48, from: 'Gullhaven', job: 'Schoolteacher', size: 'large', feature: 'frontRoom', need: null, effect: 'lesson',
    why: 'She wants somewhere quieter than the quay to teach children their letters.',
    jobText: 'She runs lessons that unlock a set of reading and chart-marking exercises for the player.',
    arriving: 'Put the lesson bench by the window. The letters show better in side light.', atWork: 'Write the island’s name beside its outline before you fold the chart.',
    evening: 'Someone drew the smokehouse with more windows than it has. It looked quite cheerful.', request: 'Bring a flat piece of slate from Stillwater Rock for her lesson board.',
    fetch: { at: 'kelprock', what: 'a flat piece of slate', cost: 0 }, gift: 'A waxed cloth sleeve for charts.', giftKind: 'keep',
    look: { palette: { skin: '#f0c4a0', skinShade: '#d8a07c', hair: '#8a7f78', shirt: '#2f5f7a', stripe: '#f1ede2', trim: '#f1ede2', shorts: '#3a3a44', accent: '#c9a14a' }, hair: 'bob', hat: false, top: 'camp', sleeve: 'elbow', legs: 'trousers', feet: 'boot', face: { eyes: 'narrow', brows: 'arched', lashes: true } } }),
  F({ id: 'beatriz', name: 'Beatriz Costa', age: 43, from: 'a passing fruit sloop', job: 'Baker', size: 'medium', feature: 'tree', need: null, effect: 'baker',
    why: 'She wants to put down roots somewhere she can keep a breadfruit tree and bake without watching the galley pan slide.',
    jobText: 'She adds tin bread and breadfruit cakes to the village food stall.',
    arriving: 'Plant the tree away from the roof. You’ll want room to pick the fruit.', atWork: 'Use the soft breadfruit in cakes. Keep the firm ones for roasting.',
    evening: 'The bread’s under a cloth. You can take an end while it’s warm.', request: 'Bring dry flour from Gullhaven for her first bake.',
    fetch: { at: 'gull', what: 'a sack of dry flour', cost: 6 }, gift: 'A loaf of bread and her breadfruit cake recipe.', giftKind: 'bread',
    look: { palette: { skin: '#c98d62', skinShade: '#a8704a', hair: '#2a1a14', shirt: '#e9d9b0', stripe: '#c96f4a', trim: '#c96f4a', shorts: '#6a4a3a', accent: '#f2c14e' }, hair: 'curls', hat: 'bandana', top: 'camp', sleeve: 'short', legs: 'trousers', feet: 'sandal', face: { eyes: 'almond', brows: 'arched', lashes: true } } }),
  F({ id: 'osei', name: 'Osei Grant', age: 32, from: 'Tangle Isles', job: 'Ropemaker', size: 'small', feature: 'ropewalk', need: null, effect: 'rope',
    why: 'He wants a long, straight piece of ground where his rope can dry clear of mud.',
    jobText: 'He turns coir fibre and hemp into mooring lines and pot ropes.',
    arriving: 'Leave the path clear to the far post. I need its full length to lay a line.', atWork: 'Keep the old rope if the middle is sound. I can splice a fresh eye onto it.',
    evening: 'The line’s dry at the far end. It can hang till morning.', request: 'Bring a bundle of dry coir from Palm Ring for his first mooring line.',
    fetch: { at: 'atoll', what: 'a bundle of dry coir', cost: 0 }, gift: 'A coir mooring line with a spliced eye.', giftKind: 'rope',
    look: { palette: { skin: '#7a4a30', skinShade: '#603a24', hair: '#17161a', shirt: '#4f8a58', stripe: '#e9f3c9', trim: '#e9f3c9', shorts: '#3d4a52', accent: '#e8a03a' }, hair: 'crop', hat: 'cap', top: 'vest', sleeve: 'none', legs: 'trousers', feet: 'bare', face: { eyes: 'almond', brows: 'thick', nose: 'broad', beard: 'stubble' } } }),
  F({ id: 'dorcas', name: 'Dorcas Reed', age: 54, from: 'Whalebone', job: 'Fish curer', size: 'medium', feature: 'smokehouse', need: 'smokehouse', effect: 'curer',
    why: 'She wants to live near the smoking racks, where the fishers can find her before they sail again.',
    jobText: 'She adds salted and dried fish to the smokehouse’s work.',
    arriving: 'Put the salting bench under cover. Wet salt runs straight off the fish.', atWork: 'Bring the catch in cool. I can dress it as soon as the boards are clear.',
    evening: 'I’ve left the lightest pieces on the rack. They can come down in the morning.', request: 'Bring a sack of coarse salt from the Lantern Cays for her curing bench.',
    fetch: { at: 'cays', what: 'a sack of coarse salt', cost: 4 }, gift: 'A wrapped bundle of salt-cured mullet.', giftKind: 'keep',
    look: { palette: { skin: '#f3c9a6', skinShade: '#d9a585', hair: '#c9c4bc', shirt: '#6a5a8c', stripe: '#efe8dc', trim: '#efe8dc', shorts: '#4a4038', accent: '#b8433a' }, hair: 'bob', hat: 'bandana', top: 'jersey', sleeve: 'elbow', legs: 'trousers', feet: 'boot', face: { eyes: 'narrow', brows: 'soft', lashes: true } } }),
  F({ id: 'merrick', name: 'Merrick Shaw', age: 27, from: 'Stillwater Rock', job: 'Smith', size: 'small', feature: 'landing', need: 'workshop', effect: 'smith',
    why: 'He wants work where he can see the boats that use the fittings he makes.',
    jobText: 'He supplies replacement hinges, oarlocks and boat fastenings from the workshop hearth.',
    arriving: 'Keep a dry shelf for the spare fastenings. They’ll rust in a wet box.', atWork: 'Bring the old hinge with you. I can match the holes and spare you some drilling.',
    evening: 'I watched a boat come in with one of my oarlocks. It sounded as it should.', request: 'Bring a bundle of sound iron offcuts from the Gullhaven smithy.',
    fetch: { at: 'gull', what: 'a bundle of sound iron offcuts', cost: 8 }, gift: 'A matched pair of forged oarlocks.', giftKind: 'keep',
    look: { palette: { skin: '#e8b48e', skinShade: '#c99270', hair: '#3a2a22', shirt: '#5a4a3a', stripe: '#c9b48a', trim: '#c9b48a', shorts: '#2e3a4a', accent: '#c96f4a' }, hair: 'crop', hat: false, top: 'vest', sleeve: 'none', legs: 'trousers', feet: 'boot', face: { eyes: 'narrow', brows: 'thick', beard: 'full' } } }),
  F({ id: 'salome', name: 'Salome King', age: 39, from: 'Emberpeak', job: 'Garden keeper', size: 'medium', feature: 'garden', need: 'garden', effect: 'garden',
    why: 'She wants a garden she can work through the dry months and neighbours close enough to ask for herbs.',
    jobText: 'She raises seedlings and supplies the market with herbs, peppers and ginger.',
    arriving: 'Give the mint its own pot. It’ll take the chives’ bed if you let it.', atWork: 'Pick the peppers with a bit of stalk. You’ll do less harm to the branch.',
    evening: 'There’s ginger by the step. You can take a piece for the pot.', request: 'Bring a glazed crock from Stillwater Rock for her mint.',
    fetch: { at: 'kelprock', what: 'a glazed crock', cost: 10 }, gift: 'A tray of pepper and tomato seedlings.', giftKind: 'seedlings',
    look: { palette: { skin: '#8a563a', skinShade: '#70422c', hair: '#1c1613', shirt: '#d8443c', stripe: '#fff6dc', trim: '#fff6dc', shorts: '#4f6a2a', accent: '#f2b93b' }, hair: 'pony', hat: true, top: 'camp', sleeve: 'short', legs: 'trousers', feet: 'sandal', face: { eyes: 'almond', brows: 'soft', lashes: true } } }),
  F({ id: 'jonah', name: 'Jonah Pike', age: 24, from: 'a passing salt cutter', job: 'Stores keeper', size: 'small', feature: 'path', need: 'docks', effect: 'stores',
    why: 'He has had enough of rolling oil jars from one hold to another and wants a shelf that stays level.',
    jobText: 'He stocks lamp oil, wick and spare twine at the village supply stall.',
    arriving: 'Keep the oil upright by the door. We can carry it straight to the store from there.', atWork: 'Bring the old wick when you need another. I stock both widths.',
    evening: 'The shelves are full for once. I’ll see how long that lasts.', request: 'Bring two lidded oil jars from Stillwater Rock for the supply stall.',
    fetch: { at: 'kelprock', what: 'two lidded oil jars', cost: 12 }, gift: 'A stoppered flask filled with lamp oil.', giftKind: 'keep',
    look: { palette: { skin: '#f6cfae', skinShade: '#e2a987', hair: '#d9b25f', shirt: '#2c4f73', stripe: '#c3d3dc', trim: '#c3d3dc', shorts: '#efe3c2', accent: '#ffd23c' }, hair: 'tousle', hat: 'cap', top: 'jersey', sleeve: 'short', legs: 'shorts', feet: 'boot', face: { eyes: 'round', brows: 'fine' } } }),
  F({ id: 'esther', name: 'Esther Vale', age: 61, from: 'Palm Ring', job: 'Midwife', size: 'large', feature: 'quietRoom', need: null, effect: 'carer',
    why: 'She wants a quiet room near the landing so people can reach her when the boats stop running.',
    jobText: 'She tends village families and stocks clean linen and soap at the care shelf.',
    arriving: 'Leave the path to my door clear. Someone may come looking for it in the dark.', atWork: 'Put the clean linen in the top drawer. Keep the work rags below.',
    evening: 'You can sit on the step. I’ve finished putting things away.', request: 'Bring a bolt of plain linen from Gullhaven for her care shelf.',
    fetch: { at: 'gull', what: 'a bolt of plain linen', cost: 12 }, gift: 'A stitched linen cradle blanket.', giftKind: 'keep',
    look: { palette: { skin: '#b97a50', skinShade: '#9c6040', hair: '#d9d4cc', shirt: '#7a55b0', stripe: '#f2d9ff', trim: '#f2d9ff', shorts: '#3b3f52', accent: '#e8553d' }, hair: 'bob', hat: false, top: 'camp', sleeve: 'elbow', legs: 'trousers', feet: 'sandal', face: { eyes: 'round', brows: 'soft', lashes: true } } }),
];
export const BY_ID = Object.fromEntries(SETTLERS.map((s) => [s.id, s]));
// Where a request is fetched: an island (atlas.js), on foot within r.
export const FETCH_PLACES = {
  atoll: { name: 'Palm Ring', x: 1900, z: -1300, r: 520 }, whalebone: { name: 'Whalebone', x: 700, z: 5700, r: 560 }, kelprock: { name: 'Stillwater Rock', x: -4300, z: -1900, r: 300 },
  gull: { name: 'Gullhaven', x: -1600, z: -3300, r: 750 }, cays: { name: 'the Lantern Cays', x: 4300, z: -300, r: 460 },
};
const NEED_NAME = { boatshed: 'the boat shed', smokehouse: 'the smokehouse', workshop: 'the workshop', garden: 'the garden', docks: 'the jetty' };

// ═════════════════════════════ rules (pure) ═════════════════════════════
/** Coins and materials for a house (style, size) and its feature if it is built with it. */
export function houseCost(style, size, addon = false) {
  const H = TUNE.house, mats = { ...(H.mats[style] && H.mats[style][size]) };
  let coins = H.coins[size] | 0;
  if (addon) { coins += H.addon.coins; for (const m in H.addon.mats) mats[m] = (mats[m] | 0) + H.addon.mats[m]; }
  return { coins, mats };
}
/** What a plot is near (for the plot features): { slip, landing, smoke, level, path, quiet }. */
export function plotTags(p) {
  const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), shed = HOME_PLOTS.boatshed, smoke = HOME_PLOTS.smokehouse;
  const wx = Math.sin(WIND_TOWARD), wz = Math.cos(WIND_TOWARD), toP = { x: p.x - smoke.x, z: p.z - smoke.z }, dS = Math.hypot(toP.x, toP.z);
  // distance from p to the path between the landing and the store
  const ax = STORE.x - DOCK_ROOT.x, az = STORE.z - DOCK_ROOT.z, t = Math.max(0, Math.min(1, ((p.x - DOCK_ROOT.x) * ax + (p.z - DOCK_ROOT.z) * az) / (ax * ax + az * az)));
  const dPath = Math.hypot(p.x - DOCK_ROOT.x - ax * t, p.z - DOCK_ROOT.z - az * t);
  return { slip: d(p, shed) <= 45, landing: d(p, DOCK_ROOT) <= 40, smoke: dS <= 32 && (toP.x * wx + toP.z * wz) / dS <= 0.3, level: !!p.level, path: dPath <= 18, quiet: d(p, shed) >= 60 };
}
/** Is a settler's feature met by this house (plot, addon)? */
export function featureMet(S, house) {
  if (!house) return false;
  const Fe = FEATURES[S.feature], plot = PLOTS.find((p) => p.id === house.plot);
  if (Fe.plot && !(plot && plotTags(plot)[Fe.plot])) return false;
  if (Fe.addon && !house.addon) return false;
  return true;
}
const sizeI = (s) => SIZES.indexOf(s);
/**
 * A settler's mood and what weighs on them (pure). rec: their save record; ctx: { house: { plot, size, addon } | null,
 * has(building) -> bool, day, carer: bool (Esther lives on the Key) }. -> { mood 0..100, reasons: [plain sentences], happy }
 */
export function moodOf(S, rec, ctx) {
  const M = TUNE.mood, why = [], H = ctx.house; let m = M.base;
  if (!H) { m += M.noHome; why.push(`${S.name.split(' ')[0]} has no home yet and wants a ${S.size} house.`); }
  else {
    const d = sizeI(H.size) - sizeI(S.size);
    if (d < 0) { m += M.small; why.push(`The house is too small: ${S.name.split(' ')[0]} wants a ${S.size} house.`); } else if (d > 0) m += M.big;
    if (featureMet(S, H)) m += M.feature; else { m += M.noFeature; why.push(`It lacks ${FEATURES[S.feature].name}.`); }
  }
  if (S.need && !ctx.has(S.need)) { m += M.noWork; why.push(`There is no work yet: ${NEED_NAME[S.need]} is not built.`); } else m += M.work;
  if (rec.req === 3) m += M.request;
  if (ctx.day - (rec.talk || rec.day || ctx.day) >= TUNE.talkDays) { m += M.lonely; why.push('Nobody has stopped to talk for days.'); }
  if (ctx.carer && S.id !== 'esther') m += M.carer;
  m = Math.max(0, Math.min(100, m));
  return { mood: m, reasons: why, happy: m >= TUNE.unhappy };
}
/** Who comes next (pure): the first settler in the draft's order who has not come (or left long enough ago) and whose work exists. */
export function nextArrival(sv, ctx) {
  if (!ctx.claimed || !ctx.has('house')) return null;
  if (ctx.day < (ctx.houseDay || 0) + TUNE.firstDelay) return null;
  if (Object.values(sv.s).some((r) => r.st === 'waiting')) return null;
  if (sv.last && ctx.day - sv.last < TUNE.gapDays) return null;
  for (const S of SETTLERS) {
    const r = sv.s[S.id];
    if (r && r.st !== 'left') continue;
    if (r && r.st === 'left' && ctx.day - r.left < TUNE.returnDays) continue;
    if (S.need && !ctx.has(S.need)) continue;
    return S.id;
  }
  return null;
}
export function newRec(day) { return { st: 'waiting', day, plot: null, mood: 50, sad: 0, talk: day, n: 0, req: 0, gift: false, left: 0, lesson: 0 }; }
/**
 * The morning (pure, mutates sv): moods, the unhappy count, who leaves, and who arrives. ctx as moodOf plus nextArrival's.
 * Returns events: [{ k: 'arrive' | 'leave' | 'warn' | 'work', id, reasons? }].
 */
export function morning(sv, ctx) {
  const ev = [];
  const carer = sv.s.esther && sv.s.esther.st === 'home';
  for (const S of SETTLERS) {
    const r = sv.s[S.id]; if (!r || (r.st !== 'home' && r.st !== 'waiting')) continue;
    const house = r.plot && sv.h[r.plot] ? { ...sv.h[r.plot], plot: r.plot } : null;
    const M = moodOf(S, r, { ...ctx, house: r.st === 'home' ? house : null, carer });
    r.mood = M.mood;
    if (M.happy) r.sad = 0; else r.sad++;
    const limit = r.st === 'waiting' ? TUNE.waitDays : TUNE.leaveDays;
    if (!M.happy && r.sad >= limit) {
      r.st = 'left'; r.left = ctx.day; r.sad = 0;
      if (r.plot && sv.h[r.plot]) sv.h[r.plot].who = null;
      r.plot = null; ev.push({ k: 'leave', id: S.id, reasons: M.reasons });
    } else if (!M.happy && (r.sad === 1 || r.sad === limit - 1)) ev.push({ k: 'warn', id: S.id, reasons: M.reasons, left: limit - r.sad });
    else if (r.st === 'home' && (!S.need || ctx.has(S.need))) ev.push({ k: 'work', id: S.id });
  }
  const nx = nextArrival(sv, ctx);
  if (nx) { sv.s[nx] = { ...newRec(ctx.day), n: sv.s[nx] ? sv.s[nx].n : 0 }; sv.last = ctx.day; ev.push({ k: 'arrive', id: nx }); }
  return ev;
}
/** What a settler says when you talk (pure). ctx: { hour, n, atWork, status, req, carrying }. -> { line, ask? } */
export function talkLine(S, ctx) {
  if (ctx.carrying) return { line: `Thank you. ${S.gift}`, give: true };
  if (ctx.status === 'waiting' || ctx.n === 0) return { line: ctx.n === 0 ? S.arriving : S.why };
  if (ctx.req === 0 && ctx.n >= 1) return { line: S.request, ask: true };
  if (ctx.atWork) return { line: S.atWork };
  if (ctx.hour >= 17 || ctx.hour < 7) return { line: S.evening };
  return { line: ctx.n % 2 ? S.atWork : S.jobText };
}
export function defaultSettlers() { return { v: 1, day: 0, last: 0, s: {}, h: {}, keep: [] }; }
export function cleanSettlersSave(o) {
  const d = defaultSettlers(); if (!o || typeof o !== 'object') return d;
  const int = (v, lo = 0, hi = 1e6) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : 0);
  d.day = int(o.day); d.last = int(o.last);
  if (o.h && typeof o.h === 'object') for (const P0 of PLOTS) { const h = o.h[P0.id]; if (h && STYLES[h.style] && SIZES.includes(h.size) && sizeI(h.size) <= sizeI(P0.max)) d.h[P0.id] = { style: h.style, size: h.size, addon: !!h.addon, who: BY_ID[h.who] ? h.who : null }; }
  if (o.s && typeof o.s === 'object') for (const S of SETTLERS) {
    const r = o.s[S.id]; if (!r || typeof r !== 'object' || !['waiting', 'home', 'left'].includes(r.st)) continue;
    const plot = r.st === 'home' && d.h[r.plot] && d.h[r.plot].who === S.id ? r.plot : null;
    d.s[S.id] = { st: r.st === 'home' && !plot ? 'waiting' : r.st, day: int(r.day), plot, mood: int(r.mood, 0, 100), sad: int(r.sad, 0, 99), talk: int(r.talk), n: int(r.n), req: int(r.req, 0, 3), gift: !!r.gift, left: int(r.left), lesson: int(r.lesson) };
  }
  for (const id in d.h) if (d.h[id].who && !(d.s[d.h[id].who] && d.s[d.h[id].who].plot === id)) d.h[id].who = null;
  if (Array.isArray(o.keep)) d.keep = o.keep.filter((k) => typeof k === 'string' && SETTLERS.some((S) => S.gift === k)).slice(0, 10);
  return d;
}

// ═════════════════════════════ the houses (one merged mesh) ═════════════════════════════
const COL = { thatch: '#b89a5a', thatchD: '#8d7444', lime: '#ece6d6', timber: '#8a6a4c', timberD: '#5a4432', shingle: '#6b5a4c', shingleD: '#4e4238', stone: '#a9a396', stoneD: '#7d786d', door: '#2f5f7a', door2: '#6a3a2a', glass: '#33434f', leaf: '#4f8a3a', leafD: '#3f6f2e', soil: '#5a4230', barrel: '#6a4a32', rope: '#c9b48a', pot: '#b8643a' };
const prism = () => { const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 3, 1); g.rotateZ(Math.PI / 2); g.rotateX(Math.PI / 6 * 3); return g; };   // a gable roof block along x
let PRISM = null;
function houseInto(b, plot, h, gy) {
  const [W, D] = SIZE_DIM[h.size], c = Math.cos(plot.ry), s = Math.sin(plot.ry);
  const at = (lx, lz) => ({ x: plot.x + lx * c + lz * s, z: plot.z - lx * s + lz * c });
  const add = (g, lx, ly, lz, o) => { const q = at(lx, lz); b.add(g, q.x, gy + ly, q.z, { ...o, ry: plot.ry + (o.ry || 0) }); };
  const style = h.style, wallH = h.size === 'large' ? 2.9 : 2.6;
  const wall = style === 'stone' ? COL.lime : style === 'shingle' ? (h.size === 'small' ? COL.timber : COL.lime) : (h.size === 'small' ? COL.timber : COL.lime);
  // footings (stone piers for the shingle cabin), body, door, windows
  add(P.boxG(), 0, -0.6, 0, { sx: W + 0.3, sy: 1.6, sz: D + 0.3, color: style === 'palm' && h.size === 'small' ? COL.timberD : COL.stoneD });
  add(P.boxG(), 0, 0.2 + wallH / 2, 0, { sx: W, sy: wallH, sz: D, color: wall, jitter: 0.08 });
  if (style === 'shingle' && h.size !== 'small') for (let k = -2; k <= 2; k++) add(P.boxG(), k * W / 5, 0.2 + wallH / 2, D / 2 + 0.02, { sx: 0.12, sy: wallH, sz: 0.05, color: COL.timber });   // wide boards framing
  add(P.boxG(), 0, 0.2 + 1.0, D / 2 + 0.04, { sx: 0.95, sy: 2.0, sz: 0.08, color: style === 'stone' ? COL.door2 : COL.door });
  for (const u of h.size === 'small' ? [-W * 0.3] : [-W * 0.3, W * 0.3]) add(P.boxG(), u, 0.2 + 1.5, D / 2 + 0.04, { sx: 0.8, sy: 0.8, sz: 0.08, color: COL.glass });
  for (const u of [-1, 1]) add(P.boxG(), u * (W / 2 + 0.04), 0.2 + 1.5, 0, { sx: 0.08, sy: 0.75, sz: 0.75, color: COL.glass });
  // the roof
  const top = 0.2 + wallH;
  if (style === 'palm' || (style === 'stone' && h.size === 'small')) {   // a hipped thatch roof with deep eaves
    add(P.coneG(), 0, top + 1.0, 0, { ry: Math.PI / 4, sx: (W + 1.6) * 1.42, sy: 2.2, sz: (D + 1.6) * 1.42, color: COL.thatch, jitter: 0.12 });
    add(P.coneG(), 0, top + 1.9, 0, { ry: Math.PI / 4, sx: 0.8, sy: 0.6, sz: 0.8, color: COL.thatchD });
  } else {   // a gable of shingles
    const rh = style === 'shingle' ? 2.3 : 1.7;
    add(PRISM || (PRISM = prism()), 0, top + rh / 2 - 0.05, 0, { sx: W + 0.7, sy: rh, sz: (D + 0.9) / 0.866, color: COL.shingle, jitter: 0.1 });
    if (style === 'stone') add(P.boxG(), 0, top - 0.1, D / 2 + 0.5, { sx: 1.6, sy: 0.15, sz: 0.9, color: COL.shingleD });   // the shingled hood over the door
    if (h.size !== 'small') add(P.boxG(), W * 0.28, top + rh * 0.55, -D * 0.1, { sx: 0.6, sy: rh + 0.6, sz: 0.6, color: COL.stoneD });   // a chimney
  }
  // the large houses: a veranda (palm), a side room under the roof (shingle), a walled paved yard (stone)
  if (h.size === 'large') {
    if (style === 'palm') { add(P.boxG(), 0, 0.25, D / 2 + 1.1, { sx: W, sy: 0.12, sz: 2.0, color: COL.timber }); for (const u of [-W / 2 + 0.2, 0, W / 2 - 0.2]) add(P.cylG(), u, 1.5, D / 2 + 1.95, { sx: 0.16, sy: 2.6, sz: 0.16, color: COL.timberD }); add(P.boxG(), 0, 2.85, D / 2 + 1.1, { rx: 0.25, sx: W + 0.4, sy: 0.18, sz: 2.4, color: COL.thatch }); }
    else if (style === 'shingle') { add(P.boxG(), W / 2 + 1.1, 1.3, 0, { sx: 2.2, sy: 2.2, sz: D * 0.7, color: COL.lime }); add(P.boxG(), W / 2 + 1.1, 2.55, 0, { rz: -0.35, sx: 2.6, sy: 0.15, sz: D * 0.8, color: COL.shingle }); add(P.boxG(), W / 2 + 2.21, 1.1, 0, { sx: 0.06, sy: 1.9, sz: 0.85, color: COL.door }); }
    else { add(P.boxG(), 0, 0.12, D / 2 + 2.0, { sx: W, sy: 0.12, sz: 3.6, color: '#c8c2b3' }); for (const sd of [-1, 1]) add(P.boxG(), sd * W / 2, 0.6, D / 2 + 2.0, { sx: 0.4, sy: 1.0, sz: 3.6, color: COL.lime }); }
  }
  // the feature, when it was built with the house
  if (h.addon) {
    const f = h.feature;
    if (f === 'yard') { for (const sd of [-1, 1]) add(P.boxG(), sd * (W / 2 + 1.5), 0.55, 0, { sx: 0.1, sy: 0.9, sz: D, color: COL.timber }); add(P.boxG(), W / 2 + 1.5, 1.0, -D / 2 - 0.1, { sx: 3.0, sy: 0.08, sz: 0.6, color: COL.timberD }); for (let k = 0; k < 4; k++) add(P.cylG(), W / 2 + 0.6 + k * 0.6, 1.2, -D / 2 - 0.1, { sx: 0.4, sy: 0.35, sz: 0.4, color: COL.pot }); }
    else if (f === 'frontRoom') { add(P.boxG(), -W / 2 - 1.2, 1.3, D * 0.1, { sx: 2.4, sy: 2.3, sz: D * 0.8, color: wall }); add(P.boxG(), -W / 2 - 1.2, 2.55, D * 0.1, { rz: 0.3, sx: 2.8, sy: 0.15, sz: D * 0.9, color: style === 'palm' ? COL.thatch : COL.shingle }); add(P.boxG(), -W / 2 - 2.42, 1.5, D * 0.1, { sx: 0.06, sy: 0.9, sz: 1.6, color: COL.glass }); }
    else if (f === 'tree') { add(P.cylG(), W / 2 + 3.0, 1.6, D / 2 + 1.0, { sx: 0.35, sy: 3.4, sz: 0.35, color: COL.timberD }); add(P.sphG(), W / 2 + 3.0, 3.6, D / 2 + 1.0, { sx: 3.2, sy: 2.4, sz: 3.2, color: COL.leaf, jitter: 0.15 }); for (let k = 0; k < 5; k++) add(P.sphG(), W / 2 + 2.2 + (k % 3) * 0.8, 2.6, D / 2 + 0.4 + (k >> 1) * 0.6, { sx: 0.35, sy: 0.35, sz: 0.35, color: '#9fbf4a' }); }
    else if (f === 'garden') { add(P.boxG(), -W / 2 - 1.8, 0.25, 0, { sx: 2.4, sy: 0.3, sz: D, color: COL.soil }); for (let k = 0; k < 6; k++) add(P.sphG(), -W / 2 - 2.5 + (k % 2) * 1.2, 0.55, -D / 2 + 0.6 + (k >> 1) * 1.2, { sx: 0.5, sy: 0.4, sz: 0.5, color: k % 2 ? COL.leaf : COL.leafD }); add(P.cylG(), W * 0.3 + 0.9, 0.7, D / 2 + 0.6, { sx: 0.8, sy: 1.1, sz: 0.8, color: COL.barrel }); }
    else if (f === 'quietRoom') { add(P.boxG(), 0, 1.3, -D / 2 - 1.3, { sx: W * 0.6, sy: 2.2, sz: 2.4, color: wall }); add(P.boxG(), 0, 2.5, -D / 2 - 1.3, { rx: -0.3, sx: W * 0.7, sy: 0.15, sz: 2.8, color: style === 'palm' ? COL.thatch : COL.shingle }); }
  }
  if (h.feature === 'ropewalk') for (let k = 1; k <= 6; k++) add(P.cylG(), W / 2 + 0.8, 0.6, -D / 2 + 2 - k * 3.2, { sx: 0.18, sy: 1.2, sz: 0.18, color: COL.timberD }); // the ropewalk's posts along the level path
}

// ═════════════════════════════ the game side ═════════════════════════════
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const first = (S) => S.name.split(' ')[0];
const KIT_OF = { patchKit: 'patch', rope: 'rope', stores: 'sail' };

export function createSettlers({ scene, world, state, player, camera = null, net = null, journal = null, weather = null, get = (k) => (typeof window !== 'undefined' && window.__tw ? window.__tw[k] ?? null : null) } = {}) {
  let SV = null, g0 = null;
  const save = () => { if (state.g !== g0 || !SV || state.g.settlers !== SV) { g0 = state.g; SV = state.g.settlers = cleanSettlersSave(state.g.settlers); dirty = true; } return SV; };
  const say = (title, text, secs = 7) => { if (journal && journal.toast) journal.toast(`<b>${esc(title)}</b><br><span>${esc(text)}</span>`, secs); else if (player && player.say) player.say(`${title}. ${text}`, player._t); };
  const isGuest = () => !!(net && net.mode === 'guest');
  const home = () => get('home');
  const has = (id) => { const H = home(); try { return !!(H && H.has && H.has(id)); } catch (e) { return false; } };
  const storm = () => { const s = weather && weather.state; return !!s && (s.kind === 'storm' || s.storm > 0.55); };
  const ground = (x, z) => (world.walkHeight ? world.walkHeight(x, z) : world.groundAt(x, z));
  // the village as drawn: the host's in co-op (published), else our own save
  let guestV = null, gSig = '';
  function view() {
    if (!isGuest()) return save();
    return guestV || { s: {}, h: {} };
  }
  function decodeGuest(w) {
    const v = { s: {}, h: {} };
    if (!w || typeof w !== 'object') return v;
    for (const e of Array.isArray(w.h) ? w.h : []) { const p = PLOTS[e[0]]; if (!p || !STYLE_IDS[e[1]] || !SIZES[e[2]]) continue; v.h[p.id] = { style: STYLE_IDS[e[1]], size: SIZES[e[2]], addon: !!e[3], who: SETTLERS[e[4]] ? SETTLERS[e[4]].id : null }; }
    for (const e of Array.isArray(w.s) ? w.s : []) { const S = SETTLERS[e[0]]; if (!S) continue; const st = ['waiting', 'home', 'left'][e[1]]; if (!st) continue; const plot = Object.keys(v.h).find((k) => v.h[k].who === S.id) || null; v.s[S.id] = { st, mood: e[2] | 0, plot, n: 1, req: 1 }; }
    return v;
  }
  function encodeHost(v) {
    return { h: Object.entries(v.h).map(([k, h]) => [PLOTS.findIndex((p) => p.id === k), STYLE_IDS.indexOf(h.style), SIZES.indexOf(h.size), h.addon ? 1 : 0, SETTLERS.findIndex((S) => S.id === h.who)]),
      s: SETTLERS.map((S, i) => { const r = v.s[S.id]; return r && r.st !== 'left' ? [i, ['waiting', 'home', 'left'].indexOf(r.st), r.mood | 0] : null; }).filter(Boolean) };
  }

  // ───────── the houses ─────────
  const group = new THREE.Group(); group.name = 'settlers'; scene.add(group);
  const mat = makeToonMaterial({ vertexColors: true });
  let houseMesh = null, dirty = true;
  const placed = { boxes: [] };
  function rebuildHouses() {
    if (!dirty) return; dirty = false; const v = view();
    if (houseMesh) { group.remove(houseMesh); houseMesh.geometry.dispose(); houseMesh = null; }
    const B = world.boxes || (world.boxes = []); for (const b of placed.boxes) { const i = B.indexOf(b); if (i >= 0) B.splice(i, 1); } placed.boxes = [];
    const b = new P.Batch();
    for (const p of PLOTS) {
      const h = v.h[p.id]; if (!h) continue;
      const who = h.who && BY_ID[h.who], [W, D] = SIZE_DIM[h.size];
      houseInto(b, p, { ...h, feature: who ? who.feature : null }, ground(p.x, p.z));
      const bx = { x: p.x, z: p.z, hw: W / 2, hd: D / 2, rot: p.ry, settler: p.id }; B.push(bx); placed.boxes.push(bx);
    }
    if (!b.pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    g.setIndex(b.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1)); g.computeBoundingSphere();
    houseMesh = new THREE.Mesh(g, mat); houseMesh.name = 'settler-houses'; houseMesh.castShadow = true; houseMesh.receiveShadow = true; group.add(houseMesh);
  }
  const doorOf = (plotId) => { const p = PLOTS.find((q) => q.id === plotId), [, D] = SIZE_DIM[(view().h[plotId] || { size: 'small' }).size]; return { x: p.x + Math.sin(p.ry) * (D / 2 + 1.4), z: p.z + Math.cos(p.ry) * (D / 2 + 1.4) }; };

  // ───────── the board by the landing ─────────
  const BD = TUNE.board;
  let boardMesh = null;
  function buildBoard() {
    if (boardMesh) return;
    const b = new P.Batch(), y = ground(BD.x, BD.z), ry = Math.atan2(-BD.x, -BD.z);
    for (const sd of [-1, 1]) b.add(P.boxG(), BD.x + Math.cos(ry) * sd * 0.8, y + 0.9, BD.z - Math.sin(ry) * sd * 0.8, { ry, sx: 0.12, sy: 1.8, sz: 0.12, color: COL.timberD });
    b.add(P.boxG(), BD.x, y + 1.45, BD.z, { ry, sx: 1.8, sy: 0.9, sz: 0.08, color: COL.timber });
    for (let k = 0; k < 5; k++) b.add(P.boxG(), BD.x + Math.cos(ry) * (-0.6 + k * 0.3), y + 1.45 + (k % 2) * 0.15, BD.z - Math.sin(ry) * (-0.6 + k * 0.3) + Math.cos(ry) * 0.05, { ry, sx: 0.22, sy: 0.3, sz: 0.09, color: '#efe6cf' });
    b.add(P.boxG(), BD.x, y + 1.97, BD.z, { ry, sx: 2.0, sy: 0.1, sz: 0.3, color: COL.shingle });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3)); g.setIndex(b.idx); g.computeBoundingSphere();
    boardMesh = new THREE.Mesh(g, mat); boardMesh.name = 'settler-board'; group.add(boardMesh);
  }
  const boardOn = () => { const H = home(); return !!(H && H.claimed && has('house')); };
  state.addInteractable({ id: 'settlers-board', x: BD.x, z: BD.z, r: BD.r, label: 'E read the settlers’ board', enabled: boardOn, use: () => open() });

  // ───────── the settlers on the Key ─────────
  const walkers = new Map();   // id -> { pr, x, z, yaw, tx, tz, plan, rm, talkT }
  const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
  function workSpot(S, rec, i) {
    const H = home(), sp = (b, n) => { try { return H && H.has(b) && H.spot ? H.spot(b, n) : null; } catch (e) { return null; } };
    let s = null;
    switch (S.id) {
      case 'sennen': s = sp('boatshed', 'slip'); break;
      case 'dorcas': s = sp('smokehouse', 'racks'); break;
      case 'merrick': s = sp('workshop', 'bench'); break;
      case 'salome': s = sp('garden', 'gate'); break;
      case 'jonah': { const it = state.interactables.find((x) => x.id === 'market'); s = it ? { x: it.x + 2.2, z: it.z + 1.5 } : null; break; }
      default: break;
    }
    if (!s && rec.plot) { const p = PLOTS.find((q) => q.id === rec.plot), d = doorOf(rec.plot); s = S.id === 'osei' ? { x: p.x + Math.cos(p.ry) * 3.5 - Math.sin(p.ry) * 4, z: p.z - Math.sin(p.ry) * 3.5 - Math.cos(p.ry) * 4 } : { x: d.x + Math.cos(p.ry) * 1.6, z: d.z - Math.sin(p.ry) * 1.6 }; }
    return s || landingSpot(i);
  }
  const landingSpot = (i) => { const d = world.dock || { x: 0.5, zroot: -24 }; return { x: d.x + 4 + (i % 3) * 1.3, z: d.zroot + 5 + ((i / 3) | 0) * 1.3 }; };
  const fireSpot = (i) => { const f = world.fire || { x: -26, z: -33 }, a = 1.3 + i * 0.7; return { x: f.x + Math.sin(a) * 3.1, z: f.z + Math.cos(a) * 3.1 }; };
  function target(S, rec, plan, i) {
    let p;
    if (rec.st === 'waiting') p = plan === 'fire' ? fireSpot(i) : plan === 'inside' ? { ...(world.hut || { x: -29.5, z: -28 }), inside: true } : landingSpot(i);
    else if (plan === 'work') p = workSpot(S, rec, i);
    else if (plan === 'fire') p = fireSpot(i);
    else p = doorOf(rec.plot);
    const q = freeSpot({ x: p.x, z: p.z }, world.obstacles || []);
    return q;
  }
  let making = null;   // the settler being made { id, job }: one at a time, in slices of the frame's build ledger (four at once took a quarter of a second)
  const crowd = [], room = roomAt(world);
  function updateWalkers(dt, t) {
    const v = view(), h = state.hour(), plan = dayPlan(h, storm()), cp = camera ? camera.position : player.position;
    const pp = player.position, near = Math.hypot(cp.x, cp.z) < TUNE.drawR || Math.hypot(pp.x, pp.z) < TUNE.drawR;
    let i = 0; crowd.length = 0; for (const W of walkers.values()) crowd.push(W);
    for (const S of SETTLERS) {
      const rec = v.s[S.id], on = near && rec && (rec.st === 'home' || rec.st === 'waiting');
      let W = walkers.get(S.id);
      if (!on) { if (W) dropWalker(S.id, W); if (making && making.id === S.id) making = null; continue; }
      const idx = i++;
      if (!W) {
        if (!making) making = { id: S.id, job: buildPersonSteps(personaOf(S.id, S.look)), done: false };
        if (making.id !== S.id) continue;
        if (!making.done) frameBudget.run('settlers', 1, (ms) => { making.done = making.job.step(ms); }, { d: Math.min(Math.hypot(cp.x, cp.z), Math.hypot(pp.x, pp.z)) });
        if (!making.done) continue;
      }
      if (!W || W.plan !== plan || W.st !== rec.st || W.plot !== rec.plot) {
        const tg = target(S, rec, plan === 'inside' ? 'home' : plan, idx);
        if (!W) {
          const look = personaOf(S.id, S.look), pr = making.job.finish(); making = null; scene.add(pr.rig.root); pr.fa = folkActs(scene).add(pr.rig, pr.anim, { look, kind: 'settler', id: S.id, seed: idx, kit: false, S: pr.S });
          W = { pr, x: tg.x, z: tg.z, yaw: 0, tx: 0, tz: 0, plan: '', st: '', plot: null, talkT: 0, stuck: 0, best: 1e9 };
          const it = { id: 'settler-' + S.id, x: W.x, z: W.z, r: 2.2, label: `E talk to ${S.name}`, enabled: () => W.pr.rig.root.visible, use: () => talk(S.id) };
          W.it = it; W.rm = state.addInteractable(it); walkers.set(S.id, W);
        }
        W.tx = tg.x; W.tz = tg.z; W.st = rec.st; W.plot = rec.plot; W.plan = plan; W.stuck = 0; W.best = 1e9;
      }
      const dx = W.tx - W.x, dz = W.tz - W.z, d = Math.hypot(dx, dz);
      let sp = 0;
      if (d > 60 || W.stuck > 3) { W.x = W.tx; W.z = W.tz; W.stuck = 0; }
      else if (W.talkT > 0) { W.talkT -= dt; W.yaw += wrap(Math.atan2(player.position.x - W.x, player.position.z - W.z) - W.yaw) * Math.min(1, dt * 4); }
      else if (d > 0.4 && !(W.place0 && d < 1)) {
        if (d < W.best - 0.3) { W.best = d; W.stuck = 0; } else W.stuck += dt;
        sp = TUNE.walk; const st = Math.min(d, sp * dt); W.x += dx / d * st; W.z += dz / d * st; W.yaw += wrap(Math.atan2(dx, dz) - W.yaw) * Math.min(1, dt * 5);
        const obs = world.obstacles || [];
        for (let k = 0; k < obs.length; k++) { const o = obs[k], ox = W.x - o.x, oz = W.z - o.z, rr = o.r + 0.3, q = ox * ox + oz * oz; if (q < rr * rr && q > 1e-8) { const s = Math.sqrt(q); W.x = o.x + ox / s * rr; W.z = o.z + oz / s * rr; } }
      }
      const inside = plan === 'inside' && d < 2; W.on = !inside; if (!inside && !(W.talkT > 0)) goRound(W, sp ? Math.atan2(dx, dz) : W.yaw, sp > 0, crowd, player.mode === 'walk' ? pp : null, dt, room);
      W.pr.rig.root.visible = !inside;
      if (inside) continue;
      W.pr.rig.root.position.set(W.x, ground(W.x, W.z), W.z); W.pr.rig.root.rotation.y = W.yaw;
      W.pr.S.speed += (sp - W.pr.S.speed) * Math.min(1, dt * 6);
      W.it.x = W.x; W.it.z = W.z;
      const cd = Math.hypot(cp.x - W.x, cp.z - W.z);
      if (cd < 90) W.pr.anim.update(dt, t, W.pr.S);
      folkActs(scene).settler(W, S.id, dt, t, plan, sp > 0, W.talkT > 0, W.pr.rig.root.position.y, cd);   // folk-acts.js
    }
  }
  function dropWalker(id, W) { if (W.pr.fa) folkActs(scene).remove(W.pr.fa); if (W.pr.rig.root.parent) W.pr.rig.root.parent.remove(W.pr.rig.root); W.pr.rig.root.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); }); if (W.rm) W.rm(); walkers.delete(id); }

  // ───────── talking ─────────
  function talk(id) {
    const S = BY_ID[id], v = view(), rec = v.s[id]; if (!S || !rec) return null;
    const W = walkers.get(id); if (W) W.talkT = 4;
    const atWork = !!(W && W.plan === 'work' && rec.st === 'home');
    const r = talkLine(S, { hour: state.hour(), n: rec.n | 0, atWork, status: rec.st, req: rec.req | 0, carrying: rec.req === 2 });
    if (!isGuest()) {
      rec.n = (rec.n | 0) + 1; rec.talk = state.g.day;
      if (r.ask) rec.req = 1;
      if (r.give) { rec.req = 3; giveGift(S); }
      state.emit && state.emit('change');
    }
    say(`${S.name}, ${S.job.toLowerCase()}`, `“${r.line}”${r.ask ? ` ${FETCH_PLACES[S.fetch.at].name}: go ashore there.` : ''}`, 7);
    return r.line;
  }
  function giveGift(S) {
    const v = save(), ck = get('cooking'), dm = get('damage');
    const pantry = (o) => { if (ck && ck.addIngredient) for (const k in o) ck.addIngredient(k, o[k]); };
    const kit = (k) => { if (!dm || !dm.buyKit) return false; const KP = { patch: 45, sail: 35, rope: 20 }[k] || 0; if (state.g.money < KP) return false; const r = dm.buyKit(k, 1); if (r.ok) state.addMoney(KP); return r.ok; };
    if (S.giftKind === 'patch') kit('patch');
    else if (S.giftKind === 'rope') kit('rope');
    else if (S.giftKind === 'bread') pantry({ biscuit: 2, breadfruit: 2 });
    else if (S.giftKind === 'seedlings') pantry({ tomato: 3, pepper: 3 });
    if (!v.keep.includes(S.gift)) v.keep.push(S.gift);
    if (S.id === 'wilmet') { const sk = state.g.skills; if (sk && sk.p) practise(sk, 'sailing', TUNE.work.lessonSecs * 2); }
  }
  // fetching a request: on foot on the island, E (when nothing else answers it)
  function pendingFetch() {
    if (isGuest() || player.mode !== 'walk') return null;
    const v = save(), pp = player.position;
    for (const S of SETTLERS) { const r = v.s[S.id]; if (!r || r.req !== 1 || r.st === 'left') continue; const Pl = FETCH_PLACES[S.fetch.at]; if (Math.hypot(pp.x - Pl.x, pp.z - Pl.z) <= Pl.r) return S; }
    return null;
  }
  function fetchNow(S) {
    const v = save(), r = v.s[S.id], cost = S.fetch.cost | 0;
    if (cost && state.g.money < cost) { say(S.fetch.what.charAt(0).toUpperCase() + S.fetch.what.slice(1), `Not enough money: it costs ${cost} coins and you have ${state.g.money}.`); return false; }
    if (cost) state.addMoney(-cost);
    r.req = 2; say(`For ${S.name}`, `${cost ? `You buy ${S.fetch.what} for ${cost} coins` : `You collect ${S.fetch.what}`}. Take it to ${first(S)} on Driftwood Key.`);
    state.emit && state.emit('change'); return true;
  }
  {
    const prevI = Object.getOwnPropertyDescriptor(player, 'onInteract'), prevN = Object.getOwnPropertyDescriptor(player, 'onNear');
    let otherI = prevI && !prevI.get ? prevI.value : null, otherN = prevN && !prevN.get ? prevN.value : null;
    const innerI = () => (prevI && prevI.get ? prevI.get() : otherI), innerN = () => (prevN && prevN.get ? prevN.get() : otherN);
    const free = () => player.mode === 'walk' && !(player.near && (player.near.use || player.near.boat || player.near.dock));
    const mineI = (t) => { const S = free() && pendingFetch(); if (S) return fetchNow(S); const f = innerI(); return f ? f(t) : false; };
    const mineN = () => { const f = innerN(); if (f) f(); const S = free() && pendingFetch(); if (S) player.prompt = S.fetch.cost ? `E buy ${S.fetch.what} for ${first(S)} (${S.fetch.cost} coins)` : `E collect ${S.fetch.what} for ${first(S)}`; };
    const homeI = homeLayer(mineI, innerI), homeN = homeLayer(mineN, innerN);   // Phase 11 (2.2): away from home the layers under ours answer
    Object.defineProperty(player, 'onInteract', { configurable: true, get: () => homeI, set: (f) => { if (prevI && prevI.set) prevI.set(f); else otherI = f; } });
    Object.defineProperty(player, 'onNear', { configurable: true, get: () => homeN, set: (f) => { if (prevN && prevN.set) prevN.set(f); else otherN = f; } });
  }

  // ───────── the morning ─────────
  function ctxNow() {
    const H = home();
    return { day: state.g.day, claimed: !!(H && H.claimed), has, houseDay: houseDay() };
  }
  let houseSeen = 0;
  const houseDay = () => { if (has('house') && !houseSeen) houseSeen = state.g.day; return houseSeen || 1e9; };
  function day() {
    if (isGuest()) return [];
    const v = save(), ev = morning(v, ctxNow());
    v.day = state.g.day;
    for (const e of ev) {
      const S = BY_ID[e.id];
      if (e.k === 'arrive') say(`${S.name} has come to Driftwood Key`, `${S.age}, from ${S.from}. ${S.job}: wants a ${S.size} house with ${FEATURES[S.feature].name}. Read the settlers’ board by the landing.`, 10);
      else if (e.k === 'leave') say(`${S.name} has left Driftwood Key`, e.reasons.join(' ') || 'They were not happy here.', 10);
      else if (e.k === 'warn') say(`${S.name} is unhappy`, `${e.reasons.join(' ')} ${e.left === 1 ? 'They will leave tomorrow if nothing changes.' : ''}`.trim(), 8);
      else if (e.k === 'work') doWork(S);
    }
    dirty = true; state.emit && state.emit('change');
    return ev;
  }
  function doWork(S) {
    const Wk = TUNE.work, ck = get('cooking'), pantry = (o) => { if (ck && ck.addIngredient) for (const k in o) ck.addIngredient(k, o[k]); };
    if (S.effect === 'potter') state.addMoney(Wk.potterCoins);
    else if (S.effect === 'baker') pantry(Wk.bakerPantry);
    else if (S.effect === 'curer') pantry(Wk.curerPantry);
    else if (S.effect === 'garden') pantry(Wk.gardenPantry);
  }

  // ───────── the board: who wants what, homes, wares ─────────
  const KITP = { patch: 45, sail: 35, rope: 20 };
  function wares(S) {
    const Wk = TUNE.work, k = KIT_OF[S.effect];
    if (k) return { id: S.id, text: `${{ patch: 'Hull patch kit', rope: 'Rope and whipping twine', sail: 'Sail palm and twine' }[k]}, ${Math.round(KITP[k] * (1 - Wk.kitOff))} coins (the chandlery asks ${KITP[k]})`, kind: 'kit', kit: k };
    if (S.effect === 'smith') return { id: S.id, text: `Nails and ironwork, ${Wk.smithIron.lot} for ${Wk.smithIron.lot * Wk.smithIron.price} coins`, kind: 'mat', mat: 'iron', lot: Wk.smithIron.lot, price: Wk.smithIron.price };
    if (S.effect === 'lesson') return { id: S.id, text: 'A chart-marking lesson, once a day (sailing practice)', kind: 'lesson' };
    return null;
  }
  function act(cmd, d = {}) {
    const v = save(), S = BY_ID[d.id], rec = S && v.s[S.id];
    if (isGuest()) return { ok: false, reason: 'This is your friend’s Key. Only the host builds homes and trades with the settlers.' };
    if (cmd === 'talk') { const l = talk(d.id); return l ? { ok: true, text: l } : { ok: false, reason: 'Nobody by that name lives here.' }; }
    if (!S || !rec || rec.st === 'left') return { ok: false, reason: 'Nobody by that name lives here.' };
    if (cmd === 'build' || cmd === 'offer') {
      if (rec.st !== 'waiting') return { ok: false, reason: `${first(S)} already has a home.` };
      const p = PLOTS.find((q) => q.id === d.plot); if (!p) return { ok: false, reason: 'Choose a plot.' };
      if (cmd === 'offer') {
        const h = v.h[p.id]; if (!h || h.who) return { ok: false, reason: 'That house is not empty.' };
        h.who = S.id; rec.st = 'home'; rec.plot = p.id; rec.sad = 0; dirty = true; state.emit && state.emit('change');
        state.emit && state.emit('settler-home', { id: S.id, size: h.size, want: S.size, feature: featureMet(S, { plot: p.id, size: h.size, addon: !!h.addon }), work: !S.need || has(S.need) });   // achievements.js
        return { ok: true, text: `${first(S)} moves into the empty ${STYLES[h.style][h.size][0].toLowerCase()}.` };
      }
      if (v.h[p.id]) return { ok: false, reason: 'A house already stands on that plot.' };
      const size = SIZES.includes(d.size) ? d.size : S.size, style = STYLES[d.style] ? d.style : 'palm';
      if (sizeI(size) > sizeI(p.max)) return { ok: false, reason: `That plot only takes a ${p.max} house.` };
      const addon = !!FEATURES[S.feature].addon, cost = houseCost(style, size, addon), H = home(), have = H && H.materials ? H.materials() : {};
      const short = Object.entries(cost.mats).filter(([m, n]) => (have[m] | 0) < n);
      if (short.length) return { ok: false, reason: `Not enough materials: ${short.map(([m, n]) => `${MATERIALS[m].name.toLowerCase()} ${have[m] | 0} of ${n}`).join(', ')}.` };
      if (state.g.money < cost.coins) return { ok: false, reason: `Not enough money: it costs ${cost.coins} coins and you have ${state.g.money}.` };
      state.addMoney(-cost.coins); for (const [m, n] of Object.entries(cost.mats)) H.addMaterial(m, -n);
      v.h[p.id] = { style, size, addon, who: S.id }; rec.st = 'home'; rec.plot = p.id; rec.sad = 0; dirty = true;
      rebuildHouses();   // now: the game is paused behind the board
      state.emit && state.emit('settler-home', { id: S.id, size, want: S.size, feature: featureMet(S, { plot: p.id, size, addon }), work: !S.need || has(S.need) });   // achievements.js
      state.emit && state.emit('change'); state.save && state.save();
      return { ok: true, text: `The ${STYLES[style][size][0].toLowerCase()} is built and ${first(S)} moves in. “${S.arriving}”` };
    }
    if (rec.st !== 'home') return { ok: false, reason: `${first(S)} needs a home first.` };
    if (S.need && !has(S.need)) return { ok: false, reason: `${first(S)} cannot work until ${NEED_NAME[S.need]} is built.` };
    const w = wares(S); if (!w) return { ok: false, reason: `${first(S)} has nothing to sell.` };
    if (cmd === 'lesson') {
      if (rec.lesson === state.g.day) return { ok: false, reason: 'You have had today’s lesson. Come back tomorrow.' };
      const sk = state.g.skills; if (sk && sk.p) practise(sk, 'sailing', TUNE.work.lessonSecs);
      rec.lesson = state.g.day; state.emit && state.emit('change');
      return { ok: true, text: `“${S.atWork}” You practise marking the islands on a chart.` };
    }
    if (cmd === 'buy') {
      if (w.kind === 'kit') {
        const dm = get('damage'); if (!dm || !dm.buyKit) return { ok: false, reason: 'There is no kit locker to put it in.' };
        const r = dm.buyKit(w.kit, 1); if (!r.ok) return { ok: false, reason: r.reason };
        state.addMoney(Math.round(KITP[w.kit] * TUNE.work.kitOff)); return { ok: true, text: r.text };
      }
      if (w.kind === 'mat') {
        const H = home(), c = w.lot * w.price; if (state.g.money < c) return { ok: false, reason: `Not enough money: it costs ${c} coins and you have ${state.g.money}.` };
        state.addMoney(-c); H.addMaterial(w.mat, w.lot); return { ok: true, text: `Bought ${w.lot} nails and ironwork for the Key’s store.` };
      }
    }
    return { ok: false, reason: 'That is not something the board offers.' };
  }
  // the osei rope lot (a second ware)
  function ropeLot() { const Wk = TUNE.work.ropeLot, c = Wk.lot * Wk.price, H = home(); if (state.g.money < c) return { ok: false, reason: `Not enough money: it costs ${c} coins and you have ${state.g.money}.` }; state.addMoney(-c); H.addMaterial('rope', Wk.lot); return { ok: true, text: `Bought ${Wk.lot} rope for the Key’s store.` }; }

  // the panel
  let root = null, isOpen = false, note = '', noteBad = false;
  const pick = {};   // id -> { plot, style }
  function ensureRoot() {
    if (root || typeof document === 'undefined') return;
    root = document.createElement('div'); root.className = 'twst';
    const css = document.createElement('style');
    css.textContent = `.twst{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.35);font:13px/1.45 system-ui,sans-serif;color:#eaf7ff}
.twst .pn{width:min(46em,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;background:rgba(8,30,46,.94);border-radius:10px;padding:14px 16px}
.twst h2{margin:0 0 6px;font-size:18px;color:#ffd27a}.twst h3{margin:12px 0 2px;font-size:15px;color:#ffd27a}.twst p{margin:4px 0}.twst .q{color:#a9cbe0}.twst .bad{color:#ffb4a0}.twst .ok{color:#8fe3b0}
.twst button{font:inherit;color:#eaf7ff;background:rgba(255,255,255,.1);border:0;border-radius:7px;padding:4px 10px;margin:2px 4px 2px 0;cursor:pointer}.twst button:hover{background:rgba(255,255,255,.18)}
.twst select{font:inherit;background:#0e2c40;color:#eaf7ff;border:0;border-radius:6px;padding:2px 6px;margin-right:4px}.twst .card{border-top:1px solid rgba(255,255,255,.08);padding:6px 0}`;
    document.head.appendChild(css);
    for (const ev of ['pointerdown', 'mousedown', 'wheel', 'contextmenu', 'keydown']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev === 'wheel' });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b) { if (e.target === root) close(); return; }
      const a = b.dataset.act, id = b.dataset.id;
      if (a === 'close') return close();
      let r;
      if (a === 'build') r = act('build', { id, plot: pick[id] && pick[id].plot, style: pick[id] && pick[id].style });
      else if (a === 'offer') r = act('offer', { id, plot: b.dataset.plot });
      else if (a === 'rope') r = ropeLot();
      else r = act(a, { id });
      note = r.ok ? r.text || '' : r.reason; noteBad = !r.ok; render();
    });
    root.addEventListener('change', (e) => { const s = e.target.closest('select[data-pick]'); if (!s) return; const id = s.dataset.id; pick[id] = pick[id] || {}; pick[id][s.dataset.pick] = s.value; render(); });
    window.addEventListener('keydown', (e) => { if (isOpen && (e.code === 'Escape')) { close(); e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  }
  function open() { ensureRoot(); if (isOpen || !root) return; isOpen = true; pauseHold(state, 'settlers', () => isOpen); note = ''; document.body.appendChild(root); render(); }
  function close() { if (!isOpen) return; isOpen = false; root.remove(); pauseRelease(state, 'settlers'); }
  function render() {
    if (!root) return;
    const v = view(), guest = isGuest(), H = home(), mats = H && H.materials ? H.materials() : {};
    let html = `<div class="pn"><h2>Settlers on Driftwood Key</h2>`;
    if (note) html += `<p class="${noteBad ? 'bad' : 'ok'}">${esc(note)}</p>`;
    if (guest) html += '<p class="q">This is your friend’s Key: the host builds the homes. You can talk to the settlers.</p>';
    const list = SETTLERS.filter((S) => v.s[S.id] && v.s[S.id].st !== 'left');
    if (!list.length) html += '<p class="q">Nobody has asked to settle yet. People come once your own house stands, one at a time.</p>';
    for (const S of list) {
      const r = v.s[S.id], tags = r.st === 'home' && r.plot ? v.h[r.plot] : null;
      const M = guest ? { mood: r.mood, reasons: [] } : moodOf(S, r, { day: state.g.day, has, house: tags ? { ...tags, plot: r.plot } : null, carer: !!(v.s.esther && v.s.esther.st === 'home') });
      html += `<div class="card"><h3>${esc(S.name)}, ${S.age}, ${esc(S.job.toLowerCase())}</h3><p class="q">From ${esc(S.from)}. ${esc(S.why)}</p>`;
      html += `<p>Wants a ${S.size} house with ${esc(FEATURES[S.feature].name)}. ${S.need ? `Works at ${NEED_NAME[S.need]}.` : ''} Mood ${M.mood} of 100${M.mood < TUNE.unhappy ? ' (unhappy)' : ''}.</p>`;
      if (M.reasons.length) html += `<p class="bad">${esc(M.reasons.join(' '))}</p>`;
      if (r.req === 1) html += `<p class="q">Asked: ${esc(S.request)}</p>`; else if (r.req === 2) html += `<p class="q">You have ${esc(S.fetch.what)} for ${esc(first(S))}. Talk to ${esc(first(S))} to hand it over.</p>`;
      if (r.st === 'home') {
        const h = v.h[r.plot]; html += `<p>Lives in the ${esc(STYLES[h.style][h.size][0].toLowerCase())}. ${esc(S.jobText)}</p>`;
        const w = !guest && wares(S);
        if (w) html += `<p>${esc(w.text)} <button data-act="${w.kind === 'lesson' ? 'lesson' : 'buy'}" data-id="${S.id}">${w.kind === 'lesson' ? 'Take the lesson' : 'Buy'}</button></p>`;
        if (!guest && S.effect === 'rope') { const Wr = TUNE.work.ropeLot; html += `<p>Rope, ${Wr.lot} for ${Wr.lot * Wr.price} coins <button data-act="rope" data-id="${S.id}">Buy</button></p>`; }
      } else if (!guest) {
        const empty = PLOTS.filter((p) => v.h[p.id] && !v.h[p.id].who);
        for (const p of empty) { const h = v.h[p.id]; html += `<p>An empty ${esc(STYLES[h.style][h.size][0].toLowerCase())} (${h.size}${featureMet(S, { ...h, plot: p.id }) ? `, with ${esc(FEATURES[S.feature].name)}` : ''}). <button data-act="offer" data-id="${S.id}" data-plot="${p.id}">Offer it</button></p>`; }
        const free = PLOTS.filter((p) => !v.h[p.id] && sizeI(p.max) >= sizeI(S.size));
        const pk = pick[S.id] || (pick[S.id] = {}); if (!free.some((p) => p.id === pk.plot)) pk.plot = (free.find((p) => !FEATURES[S.feature].plot || plotTags(p)[FEATURES[S.feature].plot]) || free[0] || {}).id; pk.style = pk.style || 'palm';
        if (free.length) {
          const cost = houseCost(pk.style, S.size, !!FEATURES[S.feature].addon), P1 = PLOTS.find((p) => p.id === pk.plot), fm = P1 && featureMet(S, { plot: P1.id, size: S.size, addon: !!FEATURES[S.feature].addon });
          html += `<p>Build: <select data-pick="plot" data-id="${S.id}">${free.map((p) => `<option value="${p.id}"${p.id === pk.plot ? ' selected' : ''}>Plot ${p.id.slice(1)} (up to ${p.max})${FEATURES[S.feature].plot && plotTags(p)[FEATURES[S.feature].plot] ? ', ' + esc(FEATURES[S.feature].name) : ''}</option>`).join('')}</select>`;
          html += `<select data-pick="style" data-id="${S.id}">${STYLE_IDS.map((k) => `<option value="${k}"${k === pk.style ? ' selected' : ''}>${esc(STYLES[k][S.size][0])}</option>`).join('')}</select> <button data-act="build" data-id="${S.id}">Build</button></p>`;
          html += `<p class="q">${esc(STYLES[pk.style][S.size][1])} ${cost.coins} coins, ${Object.entries(cost.mats).map(([m, n]) => `${esc(MATERIALS[m].name.toLowerCase())} ${Math.min(mats[m] | 0, n)}/${n}`).join(', ')}.${FEATURES[S.feature].addon ? ` Includes ${esc(FEATURES[S.feature].name)}.` : ''}${fm ? '' : ` This plot lacks ${esc(FEATURES[S.feature].name)}.`}</p>`;
        } else html += '<p class="bad">No plot is free for a house that size.</p>';
      }
      html += '</div>';
    }
    const keep = (v.keep || []); if (keep.length) html += `<h3>Gifts on your shelf</h3><p>${keep.map(esc).join(' ')}</p>`;
    html += '<p><button data-act="close">Close</button></p></div>';
    root.innerHTML = html;
  }

  // ───────── per frame ─────────
  let tick = 0;
  function update(dt, t) {
    const co = coopHub.inst;
    if (isGuest()) {
      if ((tick -= dt) <= 0) { tick = 0.5; const w = co && co.hostW('stl'), sg = JSON.stringify(w || null); if (sg !== gSig) { gSig = sg; guestV = decodeGuest(w); dirty = true; } }
    } else {
      if (guestV) { guestV = null; gSig = ''; dirty = true; }
      const v = save();
      if (v.day !== state.g.day) { if (v.day) day(); else v.day = state.g.day; }
      if (co && co.mode === 'host' && (tick -= dt) <= 0) { tick = 0.5; co.publish('stl', encodeHost(v)); }
    }
    if (boardOn()) buildBoard(); else if (boardMesh) { group.remove(boardMesh); boardMesh.geometry.dispose(); boardMesh = null; }
    rebuildHouses();
    updateWalkers(dt, t);
  }
  if (state.on) state.on('load', () => { g0 = null; dirty = true; houseSeen = 0; for (const [id, W] of walkers) dropWalker(id, W); if (isOpen) close(); });

  return {
    update, open, close, get isOpen() { return isOpen; }, act, talk, day, ropeLot,
    list: () => { const v = view(); return SETTLERS.filter((S) => v.s[S.id]).map((S) => { const r = v.s[S.id]; return { id: S.id, name: S.name, status: r.st, mood: r.mood, plot: r.plot, job: S.job, req: r.req }; }); },
    houses: () => ({ ...view().h }), walkers, group,
  };
}

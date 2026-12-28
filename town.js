// Tidewright: Gullhaven harbour town. A stone quay you can moor at, a small port town laid out by town-plan.js (the quay
// street along the west bank with the fish market, the harbour office with the job board, the cannery, the chandlery, the Gull
// and Anchor and a net loft; the back lane and its steps; the east bank with a loft, the shipyard slip and shed and the ice house;
// the combe street with its square, the harbour museum, the aquarium and the school up the hill; cottages), lamps that come on at dusk, townsfolk going about their day, gulls, a clifftop lookout with a telescope,
// and a few trading sails out at sea. Plus the small job board on the home dock.
//
// const town = createTown({ scene, world, state, player, boat, camera, cam, net, sharedW, missions, compass, journal });
//   town.update(dt, t)    once per frame AFTER view() (camera, sky); also while paused (the telescope and the tavern pause the game)
//   town.boatGround(x, z) -> number | null   the quay is solid for the boat (chain into the boat's groundAt)
//   town.install()        chains the quay's walk surface and the buildings' colliders into world.walkHeight / obstaclesNear / boxesNear
//   town.layout           where everything stands (null until first computed), town.isOpen (a town panel or the telescope is up)
//   town.scope            the telescope: { on, enter(), exit(), spotted: Map }
//   town.rumours()        today's rumour list (each { id, text, x, z, src }), town.hearRumour() buys one (once a day)
//
// Streaming: the town builds over a few frames when the focus comes within 1.6 km of Gullhaven and is disposed beyond 2 km.
// The trading sails and the home board are always there (a few hundred triangles).
import { COVERS, roofsOver } from './boom-cover.js';
import { passing, makeRoom, roomAt } from './folk-way.js';   // the townsfolk go round you and round each other
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import * as THREE from 'three';
import { frameBudget } from './lod.js';
import { SHARED, LAYER, twinMaterial } from './shared.js';
import { DAY_SECONDS } from './state.js';
import { ISLANDS } from './atlas.js';
import { atHome } from './regiongate.js';   // Phase 14: a save on the quay lays the town out at once, only in the home sea
import { buildCharacterSteps, createAnimator } from './character.js';
import { createDay, TUNE as DAY_TUNE } from './town-day.js';   // where the townsfolk are by the hour, storms, whom they notice
import { folkActs, lookOf as personaOf, lanes } from './folk-acts.js';   // Phase 9 (charfolk): work, talk, seats, lanterns, oilskins, who they are
import { shape as cliffShape } from './islands/cliffs.js';
import * as S from './shore.js';
import * as Kit from './town-kit.js';
import * as Dress from './town-dress.js';   // what finishes the houses, the quay and the harbour street, and the chimneys' smoke
import * as TP from './town-plan.js';   // the plan of the town: streets, the square, which building stands where
import { yardsOf, buildYardsSteps, buildYardsFar } from './town-yards.js';   // the ground between and behind the buildings: gardens, lane walls, terraces
import { buildTrader, trimTrader } from './trader-boat.js';
import { craftAt, ashoreSteps } from './npcboats.js';   // the boats that are not the player's: moored in the inlet and drawn up on the hard
import { mooredSteps, updateMoored, disposeMoored, clearOfBerth } from './moorings.js';
import { dockBerths, quaySpec } from './docking.js';
import { LEGENDS } from './rarity.js';
import { BARKS } from './barks-data.js';   // Phase 7 (barks.js): talk lines of the townsfolk who have no talk of their own
import { greenOf, buildGreenSteps, buildGreenFar } from './town-green.js';   // trees, hedgebanks and the working ground along the shore
import { leafTarget, leafMeshes } from './town-leaves.js';   // the town's trees, hedges and garden plants as leaf cards
import { FRONTS, SEEN, createFronts } from './town-fronts.js';   // what is seen through the windows of those you do not walk into
import { ROOMS, roomsSteps } from './town-rooms.js';   // the inn, the shop and two homes, furnished, to walk into
import { createHall, standsOf } from './work-rooms.js';   // the market hall you walk into, and where the people of the workplaces stand
import { createIndoors } from './town-indoors.js';      // the keeper behind each counter and the inn's guests
import { splitSolid, splitLamp, createLod } from './town-lod.js';   // the near town by areas, and its small things only as far as they are seen
import { createTownLights, bakeLamplight, lamplightMaterial, hazed, lampWave, duskPhase, stormDark } from './town-light.js';   // the town at night: windows by the hour, lamplight on the streets and walls
import { SITES as BAIT_SITES } from './sealife.js';
import { isAction, held, tokensFor, kbd } from './controls-settings.js';   // the player's chosen keys
const SCOPE_MOVE = ['forward', 'back', 'left', 'right'];   // the telescope turns on the move keys
import { UI_SCALE_CSS, scalePx } from './ui-style.js';   // the panels' shared size rule
import { TACKLE as TACKLE_LIST, GROUPS as TACKLE_GROUPS, isConsumable } from './tackle.js';   // the bait and lures Elowen stocks (SH-15)
import { MARKET_TEXT } from './shop-text.js';
import { createConfirm, ensureShopCss, createPurse, jumpBar, redrawPanel, panelKeys, focusFirst, fmtCoins } from './shop-ui.js';   // the shared shop pieces: Buy buttons that say what is missing, the second press on a big buy
import { chandRow, CH_CSS } from './chandlery-ui.js';
import { tacklePic } from './shop-pics.js';
import { KNOWN } from './regions/loader.js';   // Phase 12 (3.1): where the far seas lie, for Tam's talk of them
import { sendSteps, NEXT_FRAME } from './uploads.js';
// The shore kit's solid2 as drawn by the moored boats, the buoys and the trading sails' hulls: an instance of its own, so three does
// not switch programs between plain and instanced users of one material in the draw list (shared.js twinMaterial; shore.js makes
// the twin right after solid2, so the draw order against other materials stays). Same program, same look. The houses, their doors
// and the far shell share one other twin (below): they touch, and moving one of them to another material changes which is drawn first where
// their surfaces meet exactly (a few pixels).
const solid2Plain = () => twinMaterial(S.mats().solid2, 'plain');
// The houses, their doors and the quay: the twin that shows the tide's band (shared.js tideOn), all three the same one.
const solid2Tide = () => twinMaterial(S.mats().solid2, 'tide');

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const C = (h) => new THREE.Color(h);
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const GULL = ISLANDS.find((I) => I.id === 'cliffs');
const LOAD_R = 1600, UNLOAD_R = 2000;
const USE_CLEAR = 2.8;   // m: townsfolk do not stop this near a spot a player uses with E (the job board's, a shop's) (a walker halts up to 0.6 m short of a stop, so they end 2.2 m off at least, outside their own 2.2 m E reach of it)
const RUMOUR_PRICE = 8, BUCKET_PRICE = 40;
const CARD8 = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const bearingWord = (fx, fz, tx, tz) => CARD8[Math.round(((Math.atan2(tx - fx, -(tz - fz)) * 180 / Math.PI + 360) % 360) / 45) % 8];
const kmText = (m) => (m >= 950 ? `${(m / 1000).toFixed(m >= 9500 ? 0 : 1)} km` : `${Math.round(m / 50) * 50} m`);
// Phase 12 (3.1): far seas Old Tam has heard of. Hearing one puts its region on the world chart as heard of (state 'heardOf',
// worldchart.js). From day FAR_DAY he tells it first, until it is heard or the region is known some other way (its chart, a visit).
const FAR_DAY = 7;
export const FAR_RUMOURS = [
  { region: 'coral', name: 'The far coral chain',
    text: (dir, km) => `"A trader's mate swore to me there are coral islands about ${km} km ${dir} of here: a great ring of reef round a lagoon, and water so clear you can see your anchor on the bottom. Keep the Lantern Cays astern and you will raise it before noon."` },
  // Phase 13 (3.1): the cold north. `from`: Tam has not heard of it before that day, so the home rumours stay as they were until then;
  // from it he tells it first (after the chain, when both are untold: the far rumours go in this order).
  { region: 'north', name: 'The cold north', from: 10,
    text: (dir, km) => `"When I was whaling we went ${dir} once, about ${km} km, to a cold coast: a long fjord between snowy walls, ice drifting out of it, and a fishing town at the mouth. Take something warm to wear."` },
];

// The people of Gullhaven. stops: named spots (see layout.spots) they walk between by day. home: the door they go in at (layout.doors),
// bed: the hour they go indoors (they set off early enough to arrive then), rise: the hour they come out; late: they stand about at the
// tavern door until bed. night: 'lamps' is the lamplighter's round.
const barkLines = (role) => BARKS[role].any;   // barks-data.js: a person with no talk of their own says their "any time" lines
export const FOLK = [
  { id: 'morwenna', bark: 'harbourmaster', name: 'Morwenna', job: 'the harbour master', pal: 'coral', look: { hat: 'cap', tint: { skin: '#e8b48e', skinShade: '#cc9270', hair: '#6b2e1c', shirt: '#2f4660', stripe: '#d8c9a0', trim: '#d8c9a0', shorts: '#34343c', shortsTrim: '#44444e', hat: '#2f4660', hatLight: '#3f5a78', hatEdge: '#1c2a3a', accent: '#c9a14a' }, hair: 'bob', top: 'jacket', legs: 'trousers', feet: 'boot', face: { eyes: 'almond', brows: 'arched', nose: 'straight', lashes: true } }, stops: ['office', 'quayEnd', 'office', 'quayRoot'], night: 'office', home: 'office', bed: 19.4, rise: 6.3,
    lines: ['The board is fresh every morning. Fish must come in fresh, mind.', 'Moor alongside the quay and we can unload your hold for a job.', 'Do good work and the harbour remembers. Do bad work and it remembers longer.', 'Small camps stand on the islands with no town. Sail close to one and your map marks it. Stand there and press E to build.'] },
  { id: 'tam', name: 'Old Tam', job: 'a retired whaler', pal: 'dusk', look: { hat: false, tint: { skin: '#a8704a', skinShade: '#8a5636', hair: '#e6e1d8', shirt: '#3c4a5a', stripe: '#c3c8cc', trim: '#c3c8cc', shorts: '#4a4038', shortsTrim: '#5a5046', accent: '#7d2f24' }, hair: 'crop', top: 'jersey', sleeve: 'long', legs: 'trousers', feet: 'boot', face: { eyes: 'narrow', brows: 'thick', nose: 'broad', beard: 'full' } }, stops: ['tavern', 'head', 'tavern'], night: 'tavern', home: 'tavern', bed: 23.3, rise: 7.4, late: true,
    lines: ['Buy me a drink and I will tell you something worth knowing.', 'I harpooned whales off Whalebone when I was your age. I would not do it now.', 'Storms come in from the south-west. You see them first from the lookout.'] },
  { id: 'jory', bark: 'netmender', name: 'Jory', job: 'a net mender', pal: 'amber', look: { hat: 'watch', tint: { skin: '#c98d62', skinShade: '#a8704a', hair: '#2a1d16', shirt: '#8a6a4a', stripe: '#d9cfb8', trim: '#d9cfb8', shorts: '#4b5a4a', shortsTrim: '#5b6a5a', hat: '#8a3a2a', hatLight: '#a84a36', hatEdge: '#5a261c' }, hair: 'curls', top: 'camp', sleeve: 'elbow', legs: 'trousers', feet: 'bare', face: { eyes: 'round', brows: 'thick', nose: 'button', beard: 'stubble' } }, stops: ['loft1', 'quayRoot', 'loft2', 'head'], night: 'tavern', home: 'loft1', bed: 20.2, rise: 6.8,
    lines: ['Mending nets is like fishing, only the fish never come.', 'The gulls know where the bait balls are. Watch where they dive.', 'Cod and pollack love the kelp off Stillwater Rock.'] },
  { id: 'elowen', name: 'Elowen', job: 'the chandler', pal: 'moss', look: { hat: false, tint: { skin: '#f3cba8', skinShade: '#dba483', hair: '#c9893a', shirt: '#e9e2d0', stripe: '#8a6a4a', trim: '#8a6a4a', shorts: '#5a4a3c', shortsTrim: '#6a5a4a', accent: '#3f6f8c' }, hair: 'pony', top: 'camp', sleeve: 'elbow', legs: 'trousers', feet: 'shoe', face: { eyes: 'almond', brows: 'fine', nose: 'straight', freckles: true, lashes: true } }, stops: ['chandlery', 'quayRoot', 'chandlery'], night: 'chandlery', home: 'chandlery', bed: 19.7, rise: 6.0,
    lines: ['A bait bucket keeps a small fish alive for the aquarium. Forty coins.', 'Rope, lamp oil, hooks: if it floats or sinks, I sell it.', 'The aquarium pays well for a live fish. Do not spear it.', 'For the fly rod, wade the seagrass flats of the Tangle Isles with it in hand (key 2) and press E at the water.'] },
  { id: 'piran', bark: 'boatwright', name: 'Piran', job: 'the shipwright', pal: 'storm', look: { hat: 'cap', tint: { skin: '#e2a987', skinShade: '#c48868', hair: '#6b4a2a', shirt: '#c9b48a', stripe: '#6b4a32', trim: '#6b4a32', shorts: '#3d4a52', shortsTrim: '#4d5a62', hat: '#4a3a2c', hatLight: '#5a4a3a', hatEdge: '#2a2018' }, hair: 'tousle', top: 'vest', sleeve: 'none', legs: 'trousers', feet: 'boot', face: { eyes: 'almond', brows: 'thick', nose: 'broad', beard: 'full' } }, stops: ['slip', 'slipShed', 'slip', 'head'], night: 'tavern', home: 'slipShed', bed: 20.5, rise: 6.5,
    lines: ['Bring her up to the slip and I will look her over.', 'A bigger hull carries more fish and rides out more weather.', 'Copper on the bottom, she slides like a seal.'] },
  { id: 'demelza', name: 'Demelza', job: 'a fisher', pal: 'islander', look: { hat: 'bandana', tint: { skin: '#b97a50', skinShade: '#9c6040', hair: '#1c1613', shirt: '#3f6f8c', stripe: '#e9e2d0', trim: '#e9e2d0', shorts: '#4a4038', shortsTrim: '#5a5046', accent: '#b8433a', hat: '#b8433a', hatLight: '#c85a4a', hatEdge: '#7a2a22' }, hair: 'pony', top: 'jersey', sleeve: 'elbow', legs: 'trousers', feet: 'bare', face: { eyes: 'almond', brows: 'soft', nose: 'straight', lashes: true } }, stops: ['quayEnd', 'quayRoot', 'tavern', 'head'], night: 'tavern', home: 'cottage0', bed: 23.8, rise: 7.8, late: true,
    lines: ['Snapper bite all day on the reef. Tuna want a lure that moves.', 'Bring the fish in before a storm and the market pays double.', 'I saw a sail on the horizon with no flag. Smugglers, they say.', 'Dr Quayle pays for good pictures of animals. The box camera is sold at the Driftwood Key market, and you open it from the pause menu.'] },
  { id: 'lamp', name: 'Kitto', job: 'the lamplighter', pal: 'amber', look: { hat: 'cap', tint: { skin: '#f0c4a0', skinShade: '#d8a07c', hair: '#3a2a22', shirt: '#5a5a3a', stripe: '#c9c4a0', trim: '#c9c4a0', shorts: '#2e2e30', shortsTrim: '#3e3e42', hat: '#2e2e30', hatLight: '#3e3e42', hatEdge: '#1a1a1c' }, hair: 'crop', top: 'jacket', legs: 'trousers', feet: 'boot', face: { eyes: 'narrow', brows: 'fine', nose: 'straight', beard: 'stubble' } }, stops: ['head', 'quayRoot', 'office', 'tavern'], night: 'lamps', home: 'cottage1', bed: 22.5, rise: 5.3,
    lines: ['Every lamp lit by dark, every lamp out by dawn.', 'From the lookout you can see the far islands on a clear day.', 'The old telescope up there was a captain\'s. It still finds sails.'] },
  // Phase 7 (barks.js): the other roles of docs/drafts/phase9-town-barks.md. Their talk lines are their "any time" barks. Since the layout wave
  // (town-plan.js) the fishmonger works the fish market, the ice-house keeper the ice house by the slip, the child goes up to the school and
  // the square, and the naturalist keeps to the aquarium and the museum.
  { id: 'tegan', bark: 'fishmonger', name: 'Tegan', job: 'the fishmonger', pal: 'coral', look: { hat: false, tint: { skin: '#f0b888', skinShade: '#d9946a', hair: '#8a3a1a', shirt: '#d8d0c0', stripe: '#3b4a5c', trim: '#3b4a5c', shorts: '#3b4a5c', shortsTrim: '#4b5a6c' }, hair: 'bob', top: 'camp', sleeve: 'elbow', legs: 'trousers', feet: 'boot', face: { eyes: 'round', brows: 'soft', nose: 'button', freckles: true, lashes: true } }, stops: ['market', 'quayEnd', 'market', 'chandlery'], night: 'tavern', home: 'cottage2', bed: 20.0, rise: 5.8, lines: barkLines('fishmonger') },
  { id: 'loveday', bark: 'grower', name: 'Loveday', job: 'a market grower', pal: 'moss', look: { hat: 'bandana', tint: { skin: '#d6a06c', skinShade: '#b97f50', hair: '#4a2a1a', shirt: '#b86a4a', stripe: '#efe3cc', trim: '#efe3cc', shorts: '#6a5a3a', shortsTrim: '#7a6a4a', accent: '#d9a23a', hat: '#d9a23a', hatLight: '#e9b84a', hatEdge: '#9a6a1a' }, hair: 'curls', top: 'camp', sleeve: 'short', legs: 'trousers', feet: 'sandal', face: { eyes: 'almond', brows: 'arched', nose: 'button', lashes: true } }, stops: ['square', 'market', 'quayRoot', 'head'], night: 'tavern', home: 'cottage4', bed: 19.8, rise: 6.2, lines: barkLines('grower') },
  { id: 'pasco', bark: 'icehouse', name: 'Pasco', job: 'the ice-house keeper', pal: 'dusk', look: { hat: 'cap', tint: { skin: '#8a563a', skinShade: '#70422c', hair: '#17161a', shirt: '#5a6a7a', stripe: '#d9d4cc', trim: '#d9d4cc', shorts: '#2b3440', shortsTrim: '#3b4450', hat: '#d9d4cc', hatLight: '#ece8e0', hatEdge: '#8a8580' }, hair: 'crop', top: 'jersey', sleeve: 'short', legs: 'trousers', feet: 'boot', face: { eyes: 'round', brows: 'thick', nose: 'broad', beard: 'stubble' } }, stops: ['icehouse', 'slip', 'icehouse', 'market'], night: 'tavern', home: 'cottage4', bed: 20.4, rise: 5.9, lines: barkLines('icehouse') },
  { id: 'cador', bark: 'ferryhand', name: 'Cador', job: 'a ferry hand', pal: 'islander', look: { hat: 'cap', tint: { skin: '#f3cba8', skinShade: '#dba483', hair: '#d9b25f', shirt: '#b8433a', stripe: '#f6efe0', trim: '#f6efe0', shorts: '#2c4f73', shortsTrim: '#3f6c98', hat: '#2c4f73', hatLight: '#3f6c98', hatEdge: '#1c2f43' }, hair: 'tousle', top: 'jersey', sleeve: 'short', legs: 'shorts', feet: 'bare', face: { eyes: 'round', brows: 'fine', nose: 'button', freckles: true } }, stops: ['quayEnd', 'quayRoot', 'quayEnd', 'head'], night: 'tavern', home: 'tavern', bed: 20.8, rise: 6.4, lines: barkLines('ferryhand') },
  { id: 'treve', bark: 'diver', name: 'Treve', job: 'a retired diver', pal: 'storm', look: { hat: false, tint: { skin: '#e8b48e', skinShade: '#c99270', hair: '#c9c4bc', shirt: '#465c6e', stripe: '#c3d3dc', trim: '#c3d3dc', shorts: '#3a3028', shortsTrim: '#4a4038' }, hair: 'crop', top: 'jersey', sleeve: 'elbow', legs: 'trousers', feet: 'boot', face: { eyes: 'narrow', brows: 'thick', nose: 'straight', beard: 'stubble' } }, stops: ['slip', 'quayEnd', 'slip', 'head'], night: 'tavern', home: 'loft2', bed: 21.5, rise: 7.2, lines: barkLines('diver') },
  { id: 'nance', bark: 'child', scale: 0.62, name: 'Nance', job: 'a child on the quay', pal: 'amber', look: { hat: false, tint: { skin: '#f6cfae', skinShade: '#e2a987', hair: '#c9893a', shirt: '#e0b860', stripe: '#fff6dc', trim: '#fff6dc', shorts: '#6b4a32', shortsTrim: '#7b5a42' }, hair: 'pony', top: 'camp', sleeve: 'short', legs: 'shorts', feet: 'bare', scarf: false, face: { eyes: 'round', brows: 'soft', nose: 'button', freckles: true, lashes: true } }, stops: ['quayEnd', 'school', 'square', 'quayRoot'], night: 'tavern', home: 'cottage2', bed: 19.6, rise: 7.0, lines: barkLines('child') },
  { id: 'quayle', bark: 'quayle', name: 'Dr Quayle', job: 'the naturalist', pal: 'moss', look: { hat: 'hat', tint: { skin: '#f0c4a0', skinShade: '#d8a07c', hair: '#6a5a4a', shirt: '#7a6a4a', stripe: '#e9e2d0', trim: '#e9e2d0', shorts: '#4a4038', shortsTrim: '#5a5046', hat: '#e6d6a0', hatLight: '#f3e6b8', hatEdge: '#a08a4a' }, hair: 'tousle', top: 'jacket', legs: 'trousers', feet: 'shoe', face: { eyes: 'almond', brows: 'soft', nose: 'straight', beard: 'stubble' } }, stops: ['aquarium', 'museum', 'quayEnd', 'head'], night: 'tavern', home: 'tavern', bed: 21.8, rise: 6.6, lines: barkLines('quayle') },
];

// Trading sails on routes between islands (far off, they make the sea feel used). Names are made up.
const SAILS = [
  { name: 'Morning Star', from: 'cliffs', to: 'home', speed: 4.6, col: '#f3ecdb', hull: '#6a4a36' },
  { name: 'Kestrel', from: 'cliffs', to: 'kelprock', speed: 4.2, col: '#d79a72', hull: '#2f4a5e' },
  { name: 'Patience', from: 'home', to: 'cays', speed: 4.0, col: '#ece4cf', hull: '#7a2f2a' },
  { name: 'Three Sisters', from: 'atoll', to: 'mangrove', speed: 3.8, col: '#e8d9a6', hull: '#3b3b40' },
  { name: 'Wanderer', from: 'volcano', to: 'cliffs', speed: 4.4, col: '#f1e7d2', hull: '#4d6b4a' },
  { name: 'Grey Lady', from: 'whalebone', to: 'home', speed: 4.8, col: '#bfc4c8', hull: '#2b2b30' },
];

const PLACE_GUIDE = { grotto: 'turtle', lagoon: 'dolphin', beach: 'seabird', glowpool: 'squid', hideaway: 'pip' };   // guides.js: which animal leads to which place
// When and where the animal guides show up (guides.js TRAILS), told the way a fisher would.
const TRAIL_HINTS = {
  turtle: 'A green turtle near Driftwood Key in the daytime will lead a diver somewhere, if you swim after it.',
  dolphin: 'A dolphin near the Tangle Isles sometimes leads a boat in between the islands. Follow it.',
  seabird: 'Of an afternoon a gull along the Gullhaven cliffs will show you a beach no map has. Follow where it circles.',
  squid: 'At night off the Lantern Cays a little glowing squid leads divers to sand that lights up.',
  pip: 'Make a friend of the batfish by the wreck field, and it may show you where it hides.',
};

export function createTown({ scene, world, state, player, boat, camera, cam = null, net = null, sharedW = null, missions = null, compass = null, journal = null,
  get = (k) => (window.__tw ? window.__tw[k] ?? null : null) } = {}) {
  const group = new THREE.Group(); group.name = 'town'; scene.add(group);
  const homeGroup = new THREE.Group(); homeGroup.name = 'town-home-board'; scene.add(homeGroup);
  const seaGroup = new THREE.Group(); seaGroup.name = 'town-sails'; scene.add(seaGroup);
  const extra = { landmarks: null, stories: null, sites: null, trails: null, bench: null, rumourMods: [] };
  import('./landmarks.js').then((m) => { extra.landmarks = m.LANDMARKS; }).catch(() => {});
  import('./wrecks.js').then((m) => { extra.stories = m.STORIES; }).catch(() => {});
  import('./story.js').then((m) => { extra.sites = m.SITES; }).catch(() => {});
  import('./guides.js').then((m) => { extra.trails = m.TRAILS ?? (Array.isArray(m.PLACES) ? m.PLACES.map((p) => ({ id: PLACE_GUIDE[p.id] ?? p.id, place: p.id })) : null); }).catch(() => {});
  import('./seafloor.js').then((m) => { extra.bench = m.SEAFLOOR_LAYOUT && m.SEAFLOOR_LAYOUT.BENCH; }).catch(() => {});
  // modules that may add tavern rumours as data: export const RUMOURS = [{ id, text, x?, z? }]
  for (const f of ['./tides.js', './events.js']) import(f).then((m) => { if (Array.isArray(m.RUMOURS)) extra.rumourMods.push(m.RUMOURS); }).catch(() => {});

  // ───────────────────────── layout (pure: from the island's height field) ─────────────────────────
  // The layout samples the island's height field tens of thousands of times (about 0.4 s in one go), so it is a generator:
  // the town's build runs it a few milliseconds per frame (stepBuild). computeLayout() is the same thing in one call.
  let L = null;
  function computeLayout() { const it = layoutGen(); let r; do { r = it.next(); } while (!r.done); return r.value; }
  function* layoutGen() {
    let tick = performance.now();
    const due = () => performance.now() - tick > 1.5, resume = () => { tick = performance.now(); };
    const I = GULL, SH = cliffShape(I), P = SH.plan, H = groundMemo(), Hs = SH.height;
    // the beach at the head of the inlet, found the way islands/cliffs.js finds it for its dock
    if (due()) { yield; resume(); } let hx = I.x + P.bs * 150, hz = I.z + P.bc * 150;
    for (let i = 0; i < 300 && Hs(hx, hz) > 0.55; i++) { hx += P.bs; hz += P.bc; }
    if (due()) { yield; resume(); } const ax = P.bs, az = P.bc, px = P.bc, pz = -P.bs;                     // a: out to sea along the inlet, p: across it
    const W = (u, v) => ({ x: hx + ax * u + px * v, z: hz + az * u + pz * v });
    const Huv = (u, v) => { const w = W(u, v); return H(w.x, w.z); };
    const shoreV = (u, side) => { let v = side * 4; for (let i = 0; i < 60; i++) { if (Huv(u, v) > 0.45) return v; v += side * 2; } return v; };
    // 1. the stone quay on the west bank, axis-aligned (its walk surface is an exact rectangle)
    const qu = TP.QUAY_U, qv = shoreV(qu, -1), qs = W(qu, qv - 3);
    const dirs = { e: [1, 0], w: [-1, 0], s: [0, 1], n: [0, -1] }, toC = W(qu, 0);
    const dk = Math.abs(toC.x - qs.x) > Math.abs(toC.z - qs.z) ? (toC.x > qs.x ? 'e' : 'w') : (toC.z > qs.z ? 's' : 'n');
    const dv = dirs[dk];
    let qlen = 10; while (qlen < 30 && H(qs.x + dv[0] * qlen, qs.z + dv[1] * qlen) > -3.4) qlen += 1;
    qlen += 4;
    const QW = 4.2, QY = 1.35;
    const qx0 = qs.x, qz0 = qs.z, qx1 = qs.x + dv[0] * qlen, qz1 = qs.z + dv[1] * qlen;
    const quay = { x0: Math.min(qx0, qx1) - (dv[0] ? 0 : QW / 2), x1: Math.max(qx0, qx1) + (dv[0] ? 0 : QW / 2), z0: Math.min(qz0, qz1) - (dv[1] ? 0 : QW / 2), z1: Math.max(qz0, qz1) + (dv[1] ? 0 : QW / 2), y: QY, dir: dk, dv, len: qlen, root: { x: qx0, z: qz0 }, end: { x: qx1, z: qz1 } };
    // the berth: alongside the quay on the seaward side (the side away from the head of the inlet)
    const sideA = [-dv[1], dv[0]], mid = { x: (qx0 + qx1) / 2 + dv[0] * 4, z: (qz0 + qz1) / 2 + dv[1] * 4 };
    const sgn = ((mid.x + sideA[0] * 5 - hx) * ax + (mid.z + sideA[1] * 5 - hz) * az) > ((mid.x - sideA[0] * 5 - hx) * ax + (mid.z - sideA[1] * 5 - hz) * az) ? 1 : -1;
    quay.moor = { x: mid.x + sideA[0] * sgn * (QW / 2 + 3.2), z: mid.z + sideA[1] * sgn * (QW / 2 + 3.2) };

    // 2. the streets (town-plan.js). The quay street runs along the west bank from the quay to the head, across the hard and up the east bank
    // past the slip to the foot of the lookout trail (islands-extra/gullhaven.js starts the trail at its last point, so it is built the same way).
    const street = [];
    for (let u = qu + 6; u >= 4; u -= 8) { const v = shoreV(u, -1) - 4.5; street.push(W(u, v)); }
    street.push(W(-6, -6), W(-8, 0), W(-6, 6));
    for (let u = 4; u <= 60; u += 8) { const v = shoreV(u, 1) + 4.5; street.push(W(u, v)); }
    if (due()) { yield; resume(); } for (const q of street) q.y = H(q.x, q.z);
    const toUV = (x, z) => { const dx = x - hx, dz = z - hz; return [dx * ax + dz * az, dx * px + dz * pz]; };
    const streets = { quay: { id: 'quay', hw: 1.45, pts: street } };
    for (const S0 of TP.STREETS) {
      const pts = S0.pts.map(([u, v]) => W(u, v));
      for (const [end, k] of [[S0.from, 0], [S0.to, pts.length - 1]]) if (end && streets[end]) { const q = TP.nearestOnLine(streets[end].pts, pts[k].x, pts[k].z); if (q.d < 3) { pts[k].x = q.x; pts[k].z = q.z; } }   // meet the other street exactly
      for (const q of pts) q.y = H(q.x, q.z);
      streets[S0.id] = { ...S0, pts };
    }
    const sq = W(TP.SQUARE.u, TP.SQUARE.v), square = { ...TP.SQUARE, x: sq.x, z: sq.z, y: H(sq.x, sq.z), ax, az, px, pz };
    if (due()) { yield; resume(); }
    // the walkers' network: every street point a node, joined along each street, where streets meet, and across the square
    const net = { nodes: [], adj: [] };
    const node = (q, sid) => { net.nodes.push({ x: q.x, z: q.z, y: q.y, s: sid }); net.adj.push([]); return net.nodes.length - 1; };
    const link = (a, b) => { if (a !== b && !net.adj[a].includes(b)) { net.adj[a].push(b); net.adj[b].push(a); } };
    for (const sid in streets) { const S1 = streets[sid]; S1.nodes = S1.pts.map((q) => node(q, sid)); for (let i = 1; i < S1.nodes.length; i++) link(S1.nodes[i - 1], S1.nodes[i]); }
    for (let a = 0; a < net.nodes.length; a++) for (let b = a + 1; b < net.nodes.length; b++) {
      const A = net.nodes[a], Bn = net.nodes[b]; if (A.s !== Bn.s && Math.hypot(A.x - Bn.x, A.z - Bn.z) < 1.0) link(a, b);
    }
    for (const S0 of TP.STREETS) for (const [end, k] of [[S0.from, 0], [S0.to, S0.pts.length - 1]]) if (end && streets[end]) {   // a street that meets another mid-segment joins both ends of that segment
      const me = streets[S0.id].nodes[k], q = TP.nearestOnLine(streets[end].pts, net.nodes[me].x, net.nodes[me].z);
      if (q.d < 3) { link(me, streets[end].nodes[q.i]); link(me, streets[end].nodes[q.i + 1]); }
    }

    // 3. the slip on the east bank stays where it was: a ramp down into the water
    const su = TP.SLIP_U, sv = shoreV(su, 1), stop = W(su, sv + 7), sbot = W(su, sv - 12);
    const slip = { x0: stop.x, z0: stop.z, x1: sbot.x, z1: sbot.z, y0: Math.max(0.6, H(stop.x, stop.z)), y1: -1.6, x: (stop.x + sbot.x) / 2, z: (stop.z + sbot.z) / 2, ry: Math.atan2(sbot.x - stop.x, sbot.z - stop.z) };
    slip.stand = W(su, sv + 9.5); slip.stand.y = H(slip.stand.x, slip.stand.z);
    const hull = { ...W(su - 3, sv + 14.6), ry: Math.atan2(ax, az) }; hull.y = H(hull.x, hull.z);   // the boat the shipwright is building: beside his shed, off the street

    if (due()) { yield; resume(); }
    // 4. the buildings, each on its street (town-plan.js): a few metres of search round the planned place for the best ground, the front
    // turned to the street, the floor never below the ground under the footprint (nothing buried) and the plinth kept low
    const trailPts = SH.gull?.trail?.pts ?? [];
    const placed = [], B = {}, cottages = [];
    const quayBox = { x: (quay.x0 + quay.x1) / 2, z: (quay.z0 + quay.z1) / 2, ry: 0, w: quay.x1 - quay.x0, d: quay.z1 - quay.z0 };
    const slipBox = { x: slip.x, z: slip.z, ry: slip.ry + Math.PI / 2, w: Math.hypot(slip.x1 - slip.x0, slip.z1 - slip.z0) + 4, d: 4.6 };
    const inQuad = (Q, x, z) => { let s = 0; for (let i = 0; i < 4; i++) { const [x0, z0] = Q[i], [x1, z1] = Q[(i + 1) % 4], c = (x1 - x0) * (z - z0) - (z1 - z0) * (x - x0); if (c !== 0) { if (s && Math.sign(c) !== s) return false; s = Math.sign(c); } } return true; };
    const clearSite = (rec) => {
      const C0 = TP.corners(rec), C1 = TP.corners(rec, 0.7);
      for (const b of placed) if (TP.overlap(C1, TP.corners(b, 0.7))) return false;                 // at least 1.4 m between walls
      if (TP.overlap(TP.corners(rec, 2.0), TP.corners(quayBox, 0)) || TP.overlap(C1, TP.corners(slipBox))) return false;
      for (const sid in streets) { const S1 = streets[sid], Cs = TP.corners(rec, S1.hw + 0.9); for (let i = 0; i + 1 < S1.pts.length; i++) { const a = S1.pts[i], c = S1.pts[i + 1], n = Math.ceil(Math.hypot(c.x - a.x, c.z - a.z)); for (let k = 0; k <= n; k++) if (inQuad(Cs, a.x + (c.x - a.x) * k / n, a.z + (c.z - a.z) * k / n)) return false; } }
      { const Cs = TP.corners(rec, 0.6); if ([[square.u - square.hu, square.v - square.hv], [square.u + square.hu, square.v - square.hv], [square.u + square.hu, square.v + square.hv], [square.u - square.hu, square.v + square.hv]].map(([u, v]) => { const w = W(u, v); return [w.x, w.z]; }).some(([x, z]) => inQuad(Cs, x, z)) || inQuad(Cs, square.x, square.z)) return false; }
      { const Ct = TP.corners(rec, 3.2); for (const p of trailPts) if (inQuad(Ct, p[0], p[1])) return false; }
      for (const o of TP.STANDING) if (inQuad(TP.corners(rec, o.r), o.x, o.z)) return false;
      void C0; return true;
    };
    function* place(spec) {
      const st = streets[spec.on]; if (!st) return null;
      let base = null, tx = 0, tz = 0;
      const pts = st.pts, n = pts.length;
      if (spec.end) { const a = pts[n - 2], c = pts[n - 1], l = Math.hypot(c.x - a.x, c.z - a.z); tx = (c.x - a.x) / l; tz = (c.z - a.z) / l; base = { x: c.x, z: c.z }; }
      else for (let i = 0; i + 1 < n; i++) {
        const a = pts[i], c = pts[i + 1], [ua, va] = toUV(a.x, a.z), [uc, vc] = toUV(c.x, c.z);
        if (spec.bank && Math.sign(va + vc) !== (spec.bank === 'w' ? -1 : 1)) continue;
        if (ua === uc || (ua - spec.at) * (uc - spec.at) > 0) continue;
        const t = (spec.at - ua) / (uc - ua), l = Math.hypot(c.x - a.x, c.z - a.z); tx = (c.x - a.x) / l; tz = (c.z - a.z) / l; base = { x: a.x + (c.x - a.x) * t, z: a.z + (c.z - a.z) * t }; break;
      }
      if (!base) return null;
      // out from the street toward the building: across the street on the planned side (or straight on past its end)
      let nx = spec.end ? tx : -tz, nz = spec.end ? tz : tx;
      if (!spec.end && (nx * px + nz * pz) * spec.side < 0) { nx = -nx; nz = -nz; }
      if (spec.dir) { const l = Math.hypot(spec.dir[0], spec.dir[1]); nx = (ax * spec.dir[0] + px * spec.dir[1]) / l; nz = (az * spec.dir[0] + pz * spec.dir[1]) / l; tx = -nz; tz = nx; }   // a set direction (the school faces down the combe)
      const ry = Math.atan2(-nx, -nz), back = spec.back ?? TP.BACK, hd = spec.d / 2;
      let best = null, bs = Infinity;
      for (const db of [0, 0.5, 1, 1.5, 2.5]) for (const da of [0, -0.75, 0.75, -1.5, 1.5, -2.5, 2.5, -3.5, 3.5]) {
        if (due()) { yield; resume(); }
        const x = base.x + tx * da + nx * (back + db + hd), z = base.z + tz * da + nz * (back + db + hd), rec = { x, z, ry, w: spec.w, d: spec.d };
        // a place that cannot beat the best so far is given up as soon as that is sure: by its distance alone, or by the plinth the ground seen so
        // far already asks for (more ground only makes it higher). The same winner; the layout took 0.4 s of samples without this.
        const far = Math.abs(da) * 0.12 + db * 0.35, lost = (lo, hi) => { const q = Math.max(hi - lo - 0.18, 0.18); return Math.max(0, q - 0.6) * 2 + q * 0.3 + far > bs + 1e-6; };
        if (far + 0.054 > bs + 1e-6 || !clearSite(rec)) continue;
        const fg = TP.footGround(H, rec, lost); if (!fg) continue;
        const { lo, hi } = fg, fr = { x: x - nx * (hd + 1.8), z: z - nz * (hd + 1.8) }; fr.y = H(fr.x, fr.z);
        if (lo < 0.6) continue;
        const y = Math.max(hi - 0.18, fr.y + 0.22, lo + 0.18), ped = y - lo;   // at most a hand's breadth of turf against the uphill plinth, never the wall
        const score = Math.max(0, ped - 0.6) * 2 + ped * 0.3 + Math.max(0, y - fr.y - 1.2) * 1.5 + Math.abs(da) * 0.12 + db * 0.35 + (ped > 1.5 ? 20 : 0);
        if (score < bs) { bs = score; best = { ...rec, key: spec.key, kind: spec.kind, street: spec.on, lo, hi, y, r: Math.hypot(spec.w / 2, hd), front: fr, nx, nz, u: toUV(x, z)[0], v: toUV(x, z)[1], noDoor: spec.door === false }; }
      }
      if (best) placed.push(best);
      return best;
    }
    for (const spec of TP.BUILDINGS) {
      const f = yield* place(spec); if (!f) continue;
      if (ROOMS[spec.key] || spec.kind === 'market') f.y = Math.max(f.y, f.hi);   // (what is walked into: no turf over its floor)
      if (spec.key === 'office') f.run = 0.3;   // (its steps are one more, and end where they did: off the paving)
      if (spec.kind === 'cottage') cottages[+spec.key.slice(7)] = f; else B[spec.key] = f;
    }
    for (let i = 0; i < cottages.length; i++) if (!cottages[i]) cottages[i] = null;
    // 5. the clifftop lookout: high ground near the mouth of the inlet with the sea below (islands-extra/gullhaven.js finds it and plans the
    // trail up to it, so that the trail is carved into the height field; the old search below is the fallback if that module has no plan)
    const trail = SH.gull?.trail ?? null;
    let look = SH.gull?.look ? { ...SH.gull.look } : null, ls = -Infinity;
    if (!look) for (let x = I.x - I.r; x <= I.x + I.r; x += 8) for (let z = I.z - I.r; z <= I.z + I.r; z += 8) {
      const dh = Math.hypot(x - hx, z - hz); if (dh > 420) continue;   // (checked before the height: same result, far fewer samples)
      if (due()) { yield; resume(); }
      const h = H(x, z); if (h < 20 || h > 70) continue;
      const sl = Math.hypot(H(x + 2, z) - H(x - 2, z), H(x, z + 2) - H(x, z - 2)) / 4; if (sl > 0.3) continue;
      // the sea close below: look along 24 bearings for water within 36 m, and remember the open-sea side
      let sea = null; for (let k = 0; k < 24; k++) { const a = k / 24 * TAU; for (const d of [18, 27, 36]) if (H(x + Math.sin(a) * d, z + Math.cos(a) * d) < -0.5) { if (!sea || d < sea.d) sea = { a, d }; break; } }
      if (!sea) continue;
      // open sea: far along that bearing the water stays deep (not across the inlet)
      const fx = x + Math.sin(sea.a) * 220, fz = z + Math.cos(sea.a) * 220; if (H(fx, fz) > -4) continue;
      const score = h * 0.25 - dh * 0.06 - sea.d * 0.1;
      if (score > ls) { ls = score; look = { x, z, y: h, ry: sea.a }; }
    }
    if (look) { look.tel = { x: look.x + Math.sin(look.ry) * 2.2, z: look.z + Math.cos(look.ry) * 2.2, y: H(look.x + Math.sin(look.ry) * 2.2, look.z + Math.cos(look.ry) * 2.2) }; }
    // what is paved, for the builder (town-kit.js buildStreet): the lower rank runs through where two streets meet. The lane goes on past
    // its ends by the half width and kerb of the steps that come up to it, and is kerbed across there, so each corner is paved whole
    const paving = Object.values(streets).map((S1) => ({ id: S1.id, pts: S1.pts, hw: S1.hw, steps: S1.steps, rank: { quay: 0, lane: 1 }[S1.id] ?? 2 }));
    { const w = paving.find((q) => q.id === 'lane'), P1 = w.pts.slice(), past = (a, c, d) => { const l = Math.hypot(a.x - c.x, a.z - c.z), x = a.x + (a.x - c.x) / l * d, z = a.z + (a.z - c.z) / l * d; return { x, z, y: H(x, z) }; }, n = P1.length; w.pts = [past(P1[0], P1[1], 1.15), ...P1.slice(1, n - 1), past(P1[n - 1], P1[n - 2], 1.15)]; w.ends = [true, true]; }
    // and a short apron from the quay street onto the quay's deck, where the kerb opens
    { const q = TP.nearestOnLine(street, qx0, qz0), out = Math.min(4, Math.max(q.d, 1.5) + 0.3), g = { x: qx0 - dv[0] * out, z: qz0 - dv[1] * out }, e = { x: qx0 + dv[0], z: qz0 + dv[1] }; paving.push({ id: 'apron', pts: [g, e], hw: QW / 2 - 0.3, rank: 1, cell: 0.4 }); }
    // 6. lamps: along the streets (on the verge, clear of every street's paving, of the doors and the ways to them, of the way onto the quay), round the square and on the quay
    const lamps = [], VERGE = 0.55;   // how far a post stands from the paving's edge (m)
    const edgeD = (x, z) => { let d = Infinity; for (const w of paving) d = Math.min(d, TP.nearestOnLine(w.pts, x, z).d - w.hw); return d; };
    const ways = placed.filter((b) => !b.noDoor).map((b) => [{ x: b.x, z: b.z }, { x: b.front.x + b.nx * -2.2, z: b.front.z + b.nz * -2.2 }]);   // from each door out onto the street
    const inSq = (x, z, pad) => { const [u, v] = toUV(x, z); return Math.abs(u - square.u) < square.hu + pad && Math.abs(v - square.v) < square.hv + pad; };
    const lampOK = (x, z) => edgeD(x, z) > VERGE - 0.1 && !inSq(x, z, 0.5) && !placed.some((b) => inQuad(TP.corners(b, 0.9), x, z)) && !lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 6) && H(x, z) > 0.4
      && Math.hypot(qx0 + dv[0] * 1.5 - x, qz0 + dv[1] * 1.5 - z) > 3.6 && !ways.some((w) => TP.nearestOnLine(w, x, z).d < 1.1) && !TP.STANDING.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 1) && !trailPts.some((p) => Math.hypot(p[0] - x, p[1] - z) < 2) && !inQuad(TP.corners(slipBox, 1), x, z) && Math.hypot(slip.stand.x - x, slip.stand.z - z) > 3;
    // on the verge by a place q on the street (heading tx, tz), or the nearest good place a few steps along it
    const lampBy = (S1, q, tx, tz, odd) => {
      for (const da of [0, 1.2, -1.2, 2.4, -2.4, 3.6, -3.6]) for (const sd of odd ? [1, -1] : [-1, 1]) {
        const near = TP.nearestOnLine(S1.pts, q.x + tx * da - tz * sd * 0.5, q.z + tz * da + tx * sd * 0.5), A = S1.pts[near.i], C = S1.pts[near.i + 1], m = Math.hypot(C.x - A.x, C.z - A.z), x = near.x - (C.z - A.z) / m * sd * (S1.hw + VERGE), z = near.z + (C.x - A.x) / m * sd * (S1.hw + VERGE);
        if (lampOK(x, z)) { lamps.push({ x, z, y: H(x, z) }); return; }
      }
    };
    const streetLamps = (S1, every, first = 1) => {
      for (let i = first; i < S1.pts.length; i += every) {
        const a = S1.pts[Math.max(0, i - 1)], c = S1.pts[Math.min(S1.pts.length - 1, i + 1)], l = Math.hypot(c.x - a.x, c.z - a.z) || 1, q = S1.pts[i];
        if (Math.hypot(q.x - square.x, q.z - square.z) < Math.max(square.hu, square.hv) + 2) continue;   // the square has its own
        lampBy(S1, q, (c.x - a.x) / l, (c.z - a.z) / l, i % 2);
      }
    };
    // one more in the long stretches with no point of their own: the two sides of the hard at the head of the inlet, and the steep combe above the square
    const lampAt = (S1, u, v, odd) => { const w = W(u, v), n = TP.nearestOnLine(S1.pts, w.x, w.z), A = S1.pts[n.i], C = S1.pts[n.i + 1], m = Math.hypot(C.x - A.x, C.z - A.z) || 1; lampBy(S1, n, (C.x - A.x) / m, (C.z - A.z) / m, odd); };
    streetLamps(streets.quay, 3);
    lamps.push({ x: qx1 - dv[0] * 1.2 + sideA[0] * 1.6, z: qz1 - dv[1] * 1.2 + sideA[1] * 1.6, y: QY }, { x: (qx0 + qx1) / 2 - sideA[0] * 1.6, z: (qz0 + qz1) / 2 - sideA[1] * 1.6, y: QY });
    for (const k of ['tavern', 'office', 'chandlery']) if (B[k]) {   // by the corner of the front (at the office past the end of the notice board, which it lights), back from the street far enough to stand behind its kerb
      const f = B[k]; const at = f.w / 2 + (k === 'office' ? 1.05 : -0.4); let x = f.front.x + Math.cos(f.ry) * at, z = f.front.z - Math.sin(f.ry) * at; for (let i = 0; i < 8 && edgeD(x, z) < VERGE - 0.1; i++) { x += f.nx * 0.1; z += f.nz * 0.1; }
      lamps.push({ x, z, y: H(x, z) });
    }
    for (const [su0, sv0] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) { const w = W(square.u + su0 * (square.hu - 0.6), square.v + sv0 * (square.hv - 0.6)); lamps.push({ x: w.x, z: w.z, y: H(w.x, w.z) }); }
    streetLamps(streets.combe, 3, 2); streetLamps(streets.lane, 3, 2); streetLamps(streets.stepsN, 9, 1); streetLamps(streets.stepsS, 9, 1);
    lampAt(streets.quay, 2, -21, 0); lampAt(streets.quay, -0.5, 18, 0); lampAt(streets.combe, -71.5, -0.3, 1);
    for (const l of lamps) l.ph = duskPhase(toUV(l.x, l.z)[0]);   // when it is lit in the dusk (town-light.js)
    // named spots for the townsfolk and the interactables
    const spot = (o) => (o ? { x: o.x, z: o.z, y: H(o.x, o.z) } : null);
    const spots = {
      office: B.office && spot(B.office.front), tavern: B.tavern && spot(B.tavern.front), chandlery: B.chandlery && spot(B.chandlery.front),
      loft1: B.loft1 && spot(B.loft1.front), loft2: B.loft2 && spot(B.loft2.front), slipShed: B.slipShed && spot(B.slipShed.front),
      slip: slip && spot(slip.stand), head: spot(W(-8, 0)),
      quayRoot: { x: qx0 + dv[0] * 3, z: qz0 + dv[1] * 3, y: QY }, quayEnd: { x: qx1 - dv[0] * 2, z: qz1 - dv[1] * 2, y: QY },
      market: B.market && spot(B.market.front), cannery: B.cannery && spot(B.cannery.front), icehouse: B.icehouse && spot(B.icehouse.front),
      school: B.school && spot(B.school.front), museum: B.museum && spot(B.museum.front), aquarium: B.aquarium && spot(B.aquarium.front),
      square: spot(W(square.u + 2.5, square.v - 2.5)), lane: spot(streets.lane.pts[2]),
    };
    for (const k in spots) if (!spots[k]) delete spots[k];
    // the doors: the point on the wall where each house's door stands, its outward normal, and the state the door animates (see updateDoors)
    const doorOf = (f) => {
      const cs = Math.cos(f.ry), sn = Math.sin(f.ry), dy = f.y - f.front.y;
      return (f.door = { x: f.x + (f.d / 2 - 0.1) * sn, z: f.z + (f.d / 2 - 0.1) * cs, y: f.y, ry: f.ry, nx: sn, nz: cs, fx: f.front.x, fz: f.front.z, fy: f.front.y,
        stair: dy > 0.5 ? Math.ceil(dy / 0.3) * 0.32 + 0.6 : 1.2, open: 0, idle: 0, idx: -1, key: '', inside: 0 });
    };
    const doors = {};
    for (const k in B) if (B[k] && !B[k].noDoor) { doors[k] = doorOf(B[k]); doors[k].key = k; }
    cottages.forEach((c, i) => { if (c) { doors['cottage' + i] = doorOf(c); doors['cottage' + i].key = 'cottage' + i; } });
    const ctr = W(40, 0);
    return { hx, hz, ax, az, px, pz, quay, street, streets, paving, square, net, B, cottages, slip, hull, look, trail, doors, lamps, spots, hours: true, centre: { x: ctr.x, z: ctr.z }, W, Huv, toUV, hard: TP.HARD };
  }

  // ───────────────────────── geometry ─────────────────────────
  // The buildings, quay, plots, cobbles and props are made by town-kit.js into three merged meshes (solid, glass, glow); see there.
  const STONE = C('#b9b3a6'), WOOD = C('#7a5b44'), WOOD_D = C('#4e3a2c'), TRIM = C('#f7f4ec'), ROPE = C('#cdb98f'), NET = C('#5d6b5a');
  const glassMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  // the warm spill of window and lamp light on the ground: additive, no depth write, drawn just above the ground (a vertex-colour gradient)
  const glowMat = hazed(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'tw-town-glow-air');
  const lampMat = lamplightMaterial();   // the lamplight on the town's own surfaces (town-light.js): one colour for the dusk
  const proxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  // perf review 2 (P2-01 b): what the town builds once and never moves composes its matrix once (as world.js freezeMatrix);
  // the moored boats, the buoys and the gulls move and are left alone (tests/perf/builders-node.mjs)
  const freeze = (...os) => { for (const o of os) if (o) { o.updateMatrix(); o.matrixAutoUpdate = false; o.userData.staticMatrix = true; } };
  /**
   * The ground for one build: a small memo in front of world.groundAt (about 5 us a sample here), keyed by the exact coordinates, so what comes
   * back is the very number the field gives. Neighbouring paving, props and the lamplight ask for the same points again and again.
   */
  const groundMemo = () => {
    const N = 16384, K = new Float64Array(N * 3).fill(NaN);
    return (x, z) => {
      let h = (Math.imul((x * 8192) | 0, 73856093) ^ Math.imul((z * 8192) | 0, 19349663)); h = ((h ^ (h >>> 15)) & (N - 1)) * 3;
      if (K[h] === x && K[h + 1] === z) return K[h + 2];
      const y = world.groundAt(x, z); K[h] = x; K[h + 1] = z; K[h + 2] = y; return y;
    };
  };
  // the near and far builds yield on elapsed time inside their long steps (P2-03): stepBuild and stepFar set the deadline
  let stepUntil = Infinity;
  const over = () => performance.now() > stepUntil;
  const mkMesh = (b, mat, name, shadow = true) => { const m = new THREE.Mesh(b.geometry(), mat); m.name = name; m.castShadow = shadow; m.receiveShadow = true; return m; };
  let doorsAcc = null;   // while the town builds: the houses' doors, to become one instanced mesh that swings (see buildGen)
  const TL = createTownLights({ folk: FOLK });   // the windows by the hour and the borrowed lamp slots (town-light.js), for the near and the far town together
  let KT = null;         // the kit being built (trail lamps and signs write into it)
  const GLASS_OFF = Kit.PAL.glassOff;
  // lamp posts: a lathe pole, a bracket and a lantern with four panes; the light on the ground under it is a glow fan, the
  // light itself a soft round point (the same one the far town draws: Kit.lampLight)
  function lampPost(b, g, x, y, z) {
    const quay = L && y >= L.quay.y - 0.01, P = KT.P;
    if (quay) P.at(x, y, z, 0); else Kit.onGround(KT, x, z, 0, 0.2, 0);
    KT.G.at(0, 0, 0, 0); KT.G.m.copy(P.m);   // (the glass has a frame of its own: without this the panes stood wherever the last house had left it, and the lantern was empty)
    const m0 = Kit.markOf(KT), ph = duskPhase(L.toUV(x, z)[0]); Kit.prop.lantern(P, KT.G);
    Kit.lampLight(KT, x, y, z); Kit.lampRange(KT, m0, ph);
    KT.posts.push({ x, y, z, wet: 0, ph });   // its light on the street and the walls is baked from the finished town (bakeLamplight)
  }
  /** A small lantern on a bracket out in the town (not a house's): lit with the street lamps near it. The bracket's foot at (x, y, z), facing ry. */
  function hangLantern(x, y, z, ry, reach = 4, k = 0.9) {
    const m0 = Kit.markOf(KT), ph = duskPhase(L.toUV(x, z)[0]); KT.P.at(x, y, z, ry); KT.G.at(x, y, z, ry); Kit.prop.doorLantern(KT.P, KT.G);
    const p = KT.P.W([0, 0.02, 0.27]); Kit.lightPoint(KT, p[0], p[1], p[2], 0.42, Kit.LIGHTS.lamp.map((c) => c * 0.7)); Kit.assign(KT, m0, -1); Kit.lampRange(KT, m0, ph);
    KT.hung.push({ x: p[0], y: p[1], z: p[2], reach, k });
  }
  // the sign atlas: every painted board in the town on one canvas, one mesh
  const SIGNS = { office: ['Harbour office', 'Gullhaven', '#2c4a5e'], tavern: ['The Gull and Anchor', 'ales · rumours · warm fire', '#5a2e26'], chandlery: ['Chandlery', 'rope · bait · lamp oil', '#34503e'],
    shipwright: ['Shipwright', 'repairs · refits · new hulls', '#3d3a36'], trail: ['Clifftop lookout', 'telescope · steps and rope rails', '#3d4a38'],
    cannery: ['Cannery', 'Gullhaven', '#4a3b30'], market: ['Fish market', 'fresh every morning', '#2f4f5e'], icehouse: ['Ice house', '', '#3b4a5a'],
    school: ['School', '', '#5a3a2e'], museum: ['Harbour museum', '', '#2c3e4e'], aquarium: ['Harbour aquarium', 'live fish', '#2a5560'] };
  const SIGN_IDS = Object.keys(SIGNS);
  function signAtlas(list) {
    const rows = Math.ceil(SIGN_IDS.length / 2), c = document.createElement('canvas'); c.width = 1024; c.height = 128 * rows; const x = c.getContext('2d'), fg = '#ffe7b0';
    SIGN_IDS.forEach((id, i) => {
      const [text, sub, bg] = SIGNS[id], ox = (i % 2) * 512, oy = Math.floor(i / 2) * 128;
      x.fillStyle = bg; x.fillRect(ox, oy, 512, 128); x.strokeStyle = fg; x.lineWidth = 6; x.strokeRect(ox + 8, oy + 8, 496, 112);
      x.fillStyle = fg; x.textAlign = 'center'; x.font = '600 48px Georgia, serif'; x.fillText(text, ox + 256, oy + (sub ? 64 : 82));
      if (sub) { x.font = '28px Georgia, serif'; x.fillText(sub, ox + 256, oy + 104); }
    });
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const pos = [], uv = [];
    for (const s of list) {
      const i = SIGN_IDS.indexOf(s.id); if (i < 0) continue;
      const u0 = (i % 2) * 0.5, u1 = u0 + 0.5, v1 = 1 - Math.floor(i / 2) / rows, v0 = v1 - 1 / rows;
      const nx = Math.sin(s.ry), nz = Math.cos(s.ry), hw = s.w / 2, hh = s.h / 2;
      for (const side of s.off ? [1, -1] : [1]) {
        const rx = nz * side, rz = -nx * side, cx = s.x + nx * s.off * side, cz = s.z + nz * s.off * side;   // right-hand vector as the viewer sees it
        const BL = [cx - rx * hw, s.y - hh, cz - rz * hw], BR = [cx + rx * hw, s.y - hh, cz + rz * hw], TR = [cx + rx * hw, s.y + hh, cz + rz * hw], TL = [cx - rx * hw, s.y + hh, cz - rz * hw];
        pos.push(...BL, ...BR, ...TR, ...BL, ...TR, ...TL); uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex })); m.name = 'town-signs'; m.frustumCulled = true;
    disposables.push(g, m.material, tex); return m;
  }
  const disposables = [];

  function noticeBoard(b, g, x, y, z, ry, papers = 6) {
    const cs = Math.cos(ry), sn = Math.sin(ry);
    for (const sd of [-1, 1]) S.cyl(b, x + sd * 0.95 * cs, y, z - sd * 0.95 * sn, 0.07, 2.3, WOOD_D);
    S.box(b, x, y + 1.55, z, 2.1, 1.25, 0.1, WOOD, ry); S.box(b, x, y + 2.3, z + 0.05 * cs, 2.4, 0.12, 0.38, WOOD_D, ry, -0.25);
    for (let i = 0; i < papers; i++) { const lx = -0.7 + (i % 3) * 0.7, ly = 1.85 - Math.floor(i / 3) * 0.6; S.box(b, x + lx * cs + 0.06 * sn, y + ly, z - lx * sn + 0.06 * cs, 0.48, 0.5, 0.02, i % 2 ? C('#f6f1e2') : C('#efe4c8'), ry, 0, (i - 2.5) * 0.05); }
  }

  // The lookout trail (the carve and the paint are in islands-extra/gullhaven.js): timber steps across it where it climbs, rope and wooden
  // rails where the ground falls away beside it, white cairns and a bench as waymarks, a trailhead sign, three lamps.
  function* trailProps(b, g, signs, obstacles, T, rng, H) {
    const n = T.pts.length, ROPE_C = ROPE, TIMBER = C('#8a6a48'), TIMBER_D = C('#6d5238');
    const dirAt = (i) => { const a = T.pts[Math.max(0, i - 1)], c = T.pts[Math.min(n - 1, i + 1)], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
    const gradeAt = (i) => { const a = Math.max(0, i - 1), c = Math.min(n - 1, i + 1); return (T.ys[c] - T.ys[a]) / Math.max(0.1, T.s[c] - T.s[a]); };
    // 1. steps: a timber sunk across the trail every ~0.18 m of climb
    let carry = 0;
    for (let i = 3; i < n - 2; i++) {
      if ((i & 7) === 7 && over()) yield 'trail';
      const gr = gradeAt(i); if (gr < 0.12) { carry = 0; continue; }
      carry += (T.s[i] - T.s[i - 1]) * gr; if (carry < 0.19) continue; carry = 0;
      const [dx, dz] = dirAt(i), x = T.pts[i][0], z = T.pts[i][1];
      S.box(b, x, T.ys[i] - 0.015, z, 2.7, 0.16, 0.2, rng() < 0.5 ? TIMBER : TIMBER_D, Math.atan2(dx, dz), 0, 0, { jitter: 0.1 });
    }
    // 2. rails on the side where the hillside falls away
    const railSide = (i, side) => { const [dx, dz] = dirAt(i), nx = dz * side, nz = -dx * side, x = T.pts[i][0], z = T.pts[i][1]; return { px: x + nx * 1.85, pz: z + nz * 1.85, drop: T.ys[i] - H(x + nx * 6, z + nz * 6), nx, nz }; };
    for (const side of [-1, 1]) {
      let run = [];
      const flush = function* () {
        if (run.length >= 2) { if (over()) yield 'trail';
          const top = [], mid = []; let steep = 0;
          for (const q of run) { const gy = H(q.px, q.pz); const y0 = Math.max(gy, T.ys[q.i] - 0.2); S.cyl(b, q.px, y0 - 0.2, q.pz, 0.06, 1.3, WOOD_D); obstacles.push({ x: q.px, z: q.pz, r: 0.1 });
            top.push(new THREE.Vector3(q.px, y0 + 0.95, q.pz)); mid.push(new THREE.Vector3(q.px, y0 + 0.5, q.pz)); if (q.drop > 3.6) steep++; if (over()) yield 'trail'; }
          const line = (pts, sag) => { const out = []; for (let k = 0; k + 1 < pts.length; k++) for (let u = 0; u < 3; u++) { const f = u / 3, a = pts[k], c = pts[k + 1]; out.push(new THREE.Vector3(a.x + (c.x - a.x) * f, a.y + (c.y - a.y) * f - sag * Math.sin(f * Math.PI), a.z + (c.z - a.z) * f)); } out.push(pts[pts.length - 1]); return out; };
          if (steep >= run.length * 0.5) { for (let k = 0; k + 1 < top.length; k++) { const a = top[k], c = top[k + 1], len = a.distanceTo(c); S.box(b, (a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2, 0.08, 0.08, len, WOOD, Math.atan2(c.x - a.x, c.z - a.z), -Math.asin((c.y - a.y) / len)); } }
          else b.add(S.tubeGeo(line(top, 0.1), line(top, 0.1).map(() => 0.028), 4, false), null, ROPE_C);
          if (over()) yield 'trail';
          b.add(S.tubeGeo(line(mid, 0.08), line(mid, 0.08).map(() => 0.024), 4, false), null, ROPE_C);
        }
        run = [];
      };
      for (let i = 2; i < n - 1; i++) {
        const r = railSide(i, side);
        if (r.drop >= 2.0) { if (!run.length || T.s[i] - run[run.length - 1].s >= 2.4) run.push({ ...r, i, s: T.s[i] }); }
        else if (r.drop < 1.4) yield* flush();
        if ((i & 15) === 15 && over()) yield 'trail';
      }
      yield* flush();
    }
    if (over()) yield 'trail';
    // 3. waymarks: cairns of white stones on alternating sides, one bench at the middle landing
    for (let k = 1; k <= 5; k++) {
      const i = Math.round(n * k / 6), [dx, dz] = dirAt(i), sd = k % 2 ? 1 : -1, x = T.pts[i][0] + dz * sd * 2.6, z = T.pts[i][1] - dx * sd * 2.6, y = H(x, z);
      for (let j = 0; j < 4; j++) b.add(S.unitIco, S.mat(x, y + 0.25 + j * 0.3, z, j, j * 1.3, 0, 0.5 - j * 0.08), C('#ece7da'));
      obstacles.push({ x, z, r: 0.4 });
    }
    { const i = Math.round(n * 0.5), [dx, dz] = dirAt(i), x = T.pts[i][0] - dz * 2.6, z = T.pts[i][1] + dx * 2.6, y = H(x, z), ry = Math.atan2(dx, dz);
      S.box(b, x, y + 0.45, z, 1.7, 0.1, 0.42, WOOD, ry); for (const sd of [-1, 1]) S.box(b, x + Math.cos(ry) * sd * 0.7, y + 0.22, z - Math.sin(ry) * sd * 0.7, 0.1, 0.44, 0.36, WOOD_D, ry);
      obstacles.push({ x, z, r: 0.9 }); }
    // 4. the trailhead sign beside the way, and lamps at the foot, the middle and the top
    { const i = 4, [dx, dz] = dirAt(i), x = T.pts[i][0] + dz * 2.5, z = T.pts[i][1] - dx * 2.5, y = H(x, z);
      for (const sd of [-1, 1]) S.cyl(b, x + Math.cos(Math.atan2(dx, dz)) * sd * 1.0, y, z - Math.sin(Math.atan2(dx, dz)) * sd * 1.0, 0.07, 2.3, WOOD_D); obstacles.push({ x, z, r: 0.9 });
      KT.signs.push({ x, y: y + 1.7, z, ry: Math.atan2(-dx, -dz), w: 2.4, h: 0.6, id: 'trail', off: 0 }); }
    for (const f of [0.02, 0.5, 0.98]) { if (over()) yield 'trail'; const i = Math.round((n - 1) * f), [dx, dz] = dirAt(i), x = T.pts[i][0] - dz * 2.1, z = T.pts[i][1] + dx * 2.1; lampPost(b, g, x, H(x, z), z); obstacles.push({ x, z, r: 0.12 }); }
  }

  // The house specs: a harbour town's palette, six silhouettes. Kept apart from the build so the far version draws the same houses.
  const DOORC = ['#2f5f7a', '#7a3a33', '#355e45', '#2b3d5c', '#6e5a2a'].map(Kit.lin), lin = Kit.lin, R = Kit.ROOFC;
  function houseSpecs() {
    const out = [], Bs = L.B, add = (key, f, s) => { if (f) out.push({ key, f, s: { seed: out.length * 7 + 3, upper: Dress.upperWall(key), ...s } }); };
    add('office', Bs.office, { storeys: 2, ridge: 'x', hip: true, wall: lin('#ece4d0'), roof: R.slate, door: lin('#2f5f7a'), porch: true, turret: true, quoins: true, chimneys: [-1, 1], board: { y: 3.95, w: 2.5, h: 0.62, id: 'office' }, shutters: lin('#3d5a6a'), moss: 0.3, fade: 0.08 });
    add('tavern', Bs.tavern, { storeys: 2, ridge: 'x', wall: lin('#e0c98e'), roof: R.pantile, door: lin('#7a3a33'), shutters: lin('#2f4a3a'), bayAt: -3.0, chimneys: [-1, 1], dormers: [-2.6, 2.6], porch: false, sign: { u: 4.15, y: 3.35, w: 1.2, h: 0.75, id: 'tavern' }, quoins: true, alwaysLit: true, moss: 0.4 });
    add('chandlery', Bs.chandlery, { garden: false, storeys: 1, ridge: 'z', wall: lin('#b6d0d6'), roof: R.slate, door: lin('#355e45'), shutters: lin('#355e45'), awning: { u: 2.1, w: 1.5, col: lin('#b8402f') }, sign: { u: -2.75, y: 2.65, w: 1.0, h: 0.6, id: 'chandlery' }, chimneys: [1], moss: 0.5 });
    add('loft1', Bs.loft1, { garden: false, storeys: 2, ridge: 'z', boards: true, wall: lin('#3a3431'), roof: R.tarred, door: lin('#5a4636'), loft: true, hoist: true, chimney: false, trimDoor: lin('#8a7a62'), frame: lin('#8a7a62'), roofTrim: lin('#6a5c4a'), moss: 0.2 });
    add('loft2', Bs.loft2, { garden: false, storeys: 2, ridge: 'z', boards: true, wall: lin('#8d9890'), roof: R.green, door: lin('#6e5a2a'), loft: true, hoist: true, chimney: false, moss: 0.6 });
    add('slipShed', Bs.slipShed, { garden: false, storeys: 1, ridge: 'z', boards: true, wall: lin('#6f7873'), roof: R.shingle, door: lin('#5a4636'), big: { u: 2.2, half: true }, leanTo: { w: 2.3, d: 3.0, h: 1.9, col: lin('#8a7b66'), seated: true }, chimney: false, sign: { u: -2.7, y: 2.6, w: 1.1, h: 0.6, id: 'shipwright' }, moss: 0.5, trimDoor: lin('#c9c2b0') });
    // the civic buildings the jobs and the talk name (town-plan.js): cannery and fish market on the quay, ice house by the slip, the school up
    // the hill, the harbour museum and the aquarium on the square
    add('cannery', Bs.cannery, { garden: false, storeys: 2, ridge: 'x', wall: lin('#ddd6c6'), roof: R.slate, door: lin('#3d3a36'), big: { u: -3.4 }, hoist: true, chimney: false, board: { y: 3.95, w: 2.4, h: 0.62, id: 'cannery' }, shutters: null, moss: 0.35, fade: 0.1, stack: true });
    add('market', Bs.market, { storeys: 1, ridge: 'x', hip: true, wall: lin('#8a857a'), roof: R.slateD, chimney: false, market: true, moss: 0.5 });
    add('icehouse', Bs.icehouse, { garden: false, storeys: 1, ridge: 'z', wall: lin('#a8a397'), roof: R.slateD, door: lin('#2b3d5c'), blind: true, chimney: false, rh: 1.3, sign: { u: -1.6, y: 2.45, w: 1.0, h: 0.55, id: 'icehouse' }, moss: 0.8, fade: 0.05, grime: 0.8 });
    add('school', Bs.school, { storeys: 1, ridge: 'x', wall: lin('#efe6cf'), roof: R.slate, door: lin('#7a3a33'), porch: true, turret: true, chimneys: [-1, 1], sign: { u: 3.4, y: 2.5, w: 1.1, h: 0.6, id: 'school' }, shutters: lin('#2f5f7a'), moss: 0.4 });
    add('museum', Bs.museum, { storeys: 2, ridge: 'x', hip: true, wall: lin('#cfc9bb'), roof: R.slateD, door: lin('#2b3d5c'), porch: true, quoins: true, chimneys: [-1, 1], board: { y: 3.95, w: 2.8, h: 0.62, id: 'museum' }, shutters: null, moss: 0.3, fade: 0.06 });
    add('aquarium', Bs.aquarium, { storeys: 1, ridge: 'x', wall: lin('#9fc0cf'), roof: R.green, door: lin('#2f5f7a'), tanks: true, awning: { u: 2.6, w: 1.8, col: lin('#2f5f7a') }, sign: { u: -3.3, y: 2.6, w: 1.2, h: 0.6, id: 'aquarium' }, chimneys: [1], dormers: [-2.2, 2.2], shutters: lin('#e8e4d8'), moss: 0.45 });
    const kinds = [{ ridge: 'x', storeys: 1, dormers: 'one' }, { ridge: 'x', storeys: 2, chimneys: [-1, 1] }, { ridge: 'x', storeys: 1, hip: true }, { ridge: 'z', storeys: 1, leanTo: true }, { ridge: 'z', storeys: 2 }, { ridge: 'x', storeys: 1, dormers: 'two', chimneys: [1] }, { ridge: 'x', storeys: 2, dormers: 'one' }];
    const roofs = [R.slate, R.pantile, R.slateD, R.shingle, R.pantile, R.slate, R.slateD];
    L.cottages.forEach((c, i) => {
      if (!c) return;
      const k = { ...kinds[i % kinds.length] }, wash = Kit.WASH[(i * 3 + 2) % Kit.WASH.length];
      if (k.dormers === 'one') k.dormers = [0]; else if (k.dormers === 'two') k.dormers = [-c.w * 0.27, c.w * 0.27];
      if (k.leanTo) { k.leanTo = { w: 2.0, d: 2.8, h: 1.9, col: wash, seated: true }; k.bare = 1; } if (i % 3 === 0 || i === 4) k.bare = 1;   // (the washing line's side)
      add('cottage' + i, c, { wall: wash, roof: roofs[i % roofs.length], door: DOORC[i % DOORC.length], shutters: i % 2 ? lin('#35506a') : lin('#4e6b4a'), moss: 0.4 + (i % 3) * 0.15, fade: 0.14, ...k });
    });
    return out;
  }
  // small lanterns by the doors of the three houses people come to at night and a few cottages: which side of the door (m from its middle)
  const DOOR_LAMPS = { tavern: -0.98, office: -0.98, chandlery: -0.98, cottage0: 0.98, cottage2: -0.98, cottage3: 0.98, cottage5: -0.98, cottage8: 0.98 };
  const FAR_R = 7000, FAR_UNLOAD = 8800, NEAR_VIS = 750;
  const doorCounter = { n: 0 };

  let built = null, building = null, pending = null;
  // The walk surfaces of the quay and the lookout's platform come from the layout alone (Phase 14): before the town's meshes are
  // built (a save loaded on the quay, town.ensure below) they are walked on just the same.
  const quayWalk = (Q) => ({ x0: Q.x0, x1: Q.x1, z0: Q.z0, z1: Q.z1, y: Q.y + 0.01 });
  const lookY = (o) => Math.max(o.y, world.groundAt(o.x, o.z)) + 0.1;
  const lookWalk = (o, y = lookY(o)) => ({ x0: o.x - 2.4, x1: o.x + 2.4, z0: o.z - 2.4, z1: o.z + 2.4, y: y + 0.11 });
  let preWalk = null, preL = null;
  const layoutWalk = () => { if (preL !== L) { preL = L; preWalk = [quayWalk(L.quay), lookWalk(L.look)]; } return preWalk; };
  function* buildGen() {
    if (!L) { const l0 = yield* layoutGen(); if (!L) L = l0; }   // the far and near builds may both start from nothing: the first layout stays
    yield 'layout';
    const H = groundMemo(), rng = mulberry(4242), Q = L.quay;
    const Kt = Kit.makeKit(H); KT = Kt; Kt.wins = []; Kt.posts = []; Kt.hung = []; Kt.doorLamps = []; Kt.solid.det = []; Kt.solid.pos = new Kit.NumList(2.6e6); Kt.solid.col = new Kit.NumList(2.6e6); Kt.solid.sway = new Kit.NumList(9e5); const b = Kt.solid, g = Kt.glass, P = Kt.P; P.craft = []; P.leaves = Object.assign(leafTarget(), { toUV: L.toUV });
    const obstacles = Kt.obstacles, boxes = [], walk = [];
    doorsAcc = [];
    for (const k in L.doors) { const D = L.doors[k]; D.open = 0; D.idle = 0; D.idx = -1; D.inside = 0; delete D.gv; }
    const specs = houseSpecs(), houses = [], benches = [];
    for (const sp of specs) { const D = L.doors[sp.key]; if (D) { D.k = 0; D.hid = houses.length; houses.push(D); } }
    // ── the stone quay, with its fixtures, and what lies on it
    yield* Kit.buildQuaySteps(Kt, Q, rng, over); if (over()) yield 'quay';
    walk.push(quayWalk(Q));
    {
      const sa = [-Q.dv[1], Q.dv[0]], berth = Math.sign((Q.moor.x - Q.root.x) * sa[0] + (Q.moor.z - Q.root.z) * sa[1]) || 1;
      const at = (a, s, lat) => [Q.root.x + Q.dv[0] * a + sa[0] * s * lat, Q.root.z + Q.dv[1] * a + sa[1] * s * lat];
      const put = (a, s, lat, yaw, r, fn, lift = 0) => { if (a > Q.len - 0.8) return; const [x, z] = at(a, s, lat); P.at(x, Q.y + lift, z, yaw); fn(P); if (r) obstacles.push({ x, z, r }); };
      put(1.35, berth, 1.35, 0.12, 0.55, (p) => Kit.prop.crate(p, 1, 1)); put(1.4, berth, 1.35, -0.1, 0, (p) => { p.push(0.05, 0.72, 0, 0.5); Kit.prop.crate(p, 0.8, 2); p.pop(); });
      put(4.15, berth, 1.5, 0, 0.4, (p) => Kit.prop.barrel(p, 3)); put(4.85, berth, 1.45, 0, 0.4, (p) => Kit.prop.barrel(p, 4));
      put(7, -berth, 1.45, 0, 0.5, (p) => Kit.prop.coil(p, 1));
      put(9.5, -berth, 1.35, 0.4, 0.6, (p) => { Kit.prop.pot(p, 1); p.push(0.8, 0, 0.1, 0.5); Kit.prop.pot(p, 2); p.pop(); p.push(0.3, 0.38, 0.0, 0.8); Kit.prop.pot(p, 3); p.pop(); });
      put(11.9, berth, 1.3, 1.0, 0.7, (p) => Kit.prop.netHeap(p, 2));
      put(14.4, berth, 1.5, 0.4, 0.5, (p) => { for (let i = 0; i < 3; i++) { p.push(0, i * 0.22, 0); Kit.prop.fishBox(p, i, i === 2 ? 1 : -1); p.pop(); } });
      if (Q.len > 20) { const [x, z] = at(17.5, -berth, 1.0); const dx = -sa[0] * -berth, dz = -sa[1] * -berth; P.at(x, Q.y, z, Math.atan2(sa[0] * berth, sa[1] * berth)); Kit.stall(P, Kt.G, 5); { const p = P.W([1.15, 1.72, 0.66]); hangLantern(p[0], p[1], p[2], Math.atan2(sa[0] * berth, sa[1] * berth), 4.5, 0.95); } for (const da of [-1, 0, 1]) { const [ox, oz] = at(17.5 + da, -berth, 1.0); obstacles.push({ x: ox, z: oz, r: 0.75 }); } void dx; void dz; }
      L.stallAt = Q.len > 20 ? { x: at(17.5, -berth, 0.4)[0], z: at(17.5, -berth, 0.4)[1] } : null;
    }
    yield 'quay';
    yield* Dress.dressQuaySteps(Kt, Q, obstacles, walk, over); yield 'quay:dress';
    // the streets give way where the step's time is up (tests/region/town-steps.mjs), wherever that falls in a street: a step
    // over the town's 3 ms grant ends its frame, so a fixed step per street would cost the arrival a frame each
    { const ways = L.paving, o = { ways, square: L.square, quay: L.quay, doors: Object.values(L.doors) };
      for (const w of ways) { yield* Kit.buildStreetSteps(Kt, w.pts, { ...o, ...w }, over); if (w === ways[0]) yield 'street:quay'; }
      if (over()) yield 'street';
      yield* Kit.buildSquareSteps(Kt, L.square, { ways, rings: [{ u: 0, v: -4.5, r0: 1.16, r1: 2.3, star: true }, { u: -2.2, v: 4.9, r0: 1.66, r1: 2.2 }] }, over); }
    yield 'street';
    // ── the buildings, each with its plot, steps, windows, spill of light and roof
    const mkFlat = (x, y, z, yaw) => P.at(x, y, z, yaw);
    let hallAt = -1; const roomed = [];   // the houses with a room to walk into (town-rooms.js)
    const house = function* (key) {
      const sp = specs.find((q) => q.key === key); if (!sp) return null;
      const f = sp.f, mark = Kit.markOf(Kt), cs = Math.cos(f.ry), sn = Math.sin(f.ry); Kt.key = key;
      if (sp.s.market) { hallAt = boxes.length; boxes.push(Kit.marketHall(Kt, f, sp.s.seed)); return { f, sp, mark, cs, sn, hid: -1 }; }
      const box = yield* Kit.buildHouseSteps(Kt, f, { ...sp.s, ...Dress.kitOptions(key), room: ROOMS[key], show: !!(FRONTS[key] || SEEN[key]) }, over); if (over()) yield 'house'; yield* Dress.dressHouseSteps(Kt, f, sp, box, obstacles, over);
      const ri = boxes.length; boxes.push(box); const pl = box.plot; if (ROOMS[key]) roomed.push({ key, f, box, kind: ROOMS[key], from: ri });
      boxes.push({ x: f.x + pl.cx * cs + pl.cz * sn, z: f.z - pl.cx * sn + pl.cz * cs, hw: pl.hw, hd: pl.hd, rot: f.ry, top: f.y });
      if (doorsAcc && f.door) { doorsAcc.push({ f, col: sp.s.door ? new THREE.Color().setRGB(...sp.s.door) : C('#2f5f7a') }); f.door.stair = (f.nSteps ?? 0) * (f.run ?? 0.36) + 0.9; }
      if (DOOR_LAMPS[key]) {   // a small lantern on the wall by the door
        const lx = (sp.s.doorX ?? 0) + DOOR_LAMPS[key], lz = f.d / 2 + 0.01, m0 = Kit.markOf(Kt); Kt.P.at(f.x + lx * cs + lz * sn, f.y + 2.14, f.z - lx * sn + lz * cs, f.ry); Kt.G.at(f.x + lx * cs + lz * sn, f.y + 2.14, f.z - lx * sn + lz * cs, f.ry);
        Kit.prop.doorLantern(Kt.P, Kt.G); const p = Kt.P.W([0, 0.02, 0.27]); Kit.lightPoint(Kt, p[0], p[1], p[2], 0.42, Kit.LIGHTS.lamp.map((c) => c * 0.7)); Kit.winRange(Kt, m0, 'lantern', -1); Kt.doorLamps.push({ x: p[0], y: p[1], z: p[2], key });
      }
      return { f, sp, mark, cs, sn, hid: f.door ? f.door.hid : -1 };
    };
    const own = (h) => { if (h) Kit.assign(Kt, h.mark, h.hid); };
    let h;
    if ((h = yield* house('office'))) {
      const f = h.f, cs = h.cs, sn = h.sn;
      const bx = f.front.x + 2.4 * cs, bz = f.front.z - 2.4 * sn; noticeBoard(b, g, bx, H(bx, bz), bz, f.ry); hangLantern(bx + 0.1 * sn, H(bx, bz) + 2.32, bz + 0.1 * cs, f.ry, 4.2, 0.95); for (const e of [-0.3, 0.3]) obstacles.push({ x: bx + e * cs, z: bz - e * sn, r: 0.3 });
      L.boardAt = { x: bx + 0.9 * sn, z: bz + 0.9 * cs };
      own(h);
    }
    yield 'office';
    if ((h = yield* house('tavern'))) {
      const f = h.f, cs = h.cs, sn = h.sn;
      // tables with benches that stand on legs, one past the corner of the house and two over the street by the water (the street and the way
      // to the door stay open), a barrel by the bay and the pump at the corner
      L.tavernTables = [];
      for (const [lx, lz] of [[7.4, 0.75], [-1.2, 6.7], [3.9, 6.7]]) {
        const tx = f.front.x + lx * cs + (lz - 1.8) * sn, tz = f.front.z - lx * sn + (lz - 1.8) * cs; L.tavernTables.push({ x: tx, z: tz });   // (discs.js puts the record on the first)
        Kit.onGround(Kt, tx, tz, f.ry, 0.9, 0.7); Kit.prop.table(P, lx);
        for (const sd of [-1, 1]) { const bx = tx + sd * 0.82 * sn, bz = tz + sd * 0.82 * cs, gb = Kit.onGround(Kt, bx, bz, f.ry, 0.8, 0.7); Kit.prop.bench(P, 1.3, lx + sd, false); benches.push({ x: bx, z: bz, y: gb.y }); }
        obstacles.push({ x: tx, z: tz, r: 0.75 }); for (const sd of [-1, 1]) { obstacles.push({ x: tx + sd * 0.7 * sn, z: tz + sd * 0.7 * cs, r: 0.4 }); for (const e of [-0.42, 0.42]) obstacles.push({ x: tx + sd * 0.86 * sn + e * cs, z: tz + sd * 0.86 * cs - e * sn, r: 0.28 }); }   // (and the two ends of each bench: people walked through them)
        Kit.onGround(Kt, tx, tz, 0, 0.3, 0.7); P.push(0, 0.8, 0); P.box(0, 0.08, 0, 0.14, 0.16, 0.14, C('#8a6a46').toArray()); P.pop();
      }
      { const bx = f.front.x - 3.4 * cs - 0.6 * sn, bz = f.front.z + 3.4 * sn - 0.6 * cs; Kit.onGround(Kt, bx, bz, 0, 0.4, 0.6); Kit.prop.barrel(P, 7); obstacles.push({ x: bx, z: bz, r: 0.4 }); }
      { const px = f.front.x - 4.9 * cs - 0.7 * sn, pz = f.front.z + 4.9 * sn - 0.7 * cs; Kit.onGround(Kt, px, pz, f.ry, 0.3, 0.5); Kit.prop.pump(P); obstacles.push({ x: px, z: pz, r: 0.35 }); }
      own(h);
    }
    yield 'tavern';
    if ((h = yield* house('chandlery'))) {
      const f = h.f, cs = h.cs, sn = h.sn;
      for (let i = 0; i < 3; i++) { const lx = f.w / 2 - 0.6 - i * 0.8, x = f.front.x + lx * cs - 1.0 * sn, z = f.front.z - lx * sn - 1.0 * cs; Kit.onGround(Kt, x, z, i, 0.4, 0.6); Kit.prop.barrel(P, i + 9, 0.8); obstacles.push({ x, z, r: 0.38 }); }
      for (let i = 0; i < 3; i++) { const x = f.front.x - (f.w / 2 + 0.5) * cs - 0.2 * sn + i * 0.1, z = f.front.z + (f.w / 2 + 0.5) * sn - 0.2 * cs; Kit.onGround(Kt, x, z, i, 0.4, 0.6); P.push(0, i === 2 ? 0.4 : 0, i === 2 ? 0 : 0); if (i < 2) P.push(i * 0.9, 0, 0); Kit.prop.pot(P, i + 4); if (i < 2) P.pop(); P.pop(); }
      own(h);
    }
    yield 'chandlery';
    for (const k of ['loft1', 'loft2']) if ((h = yield* house(k))) {
      const f = h.f, cs = h.cs, sn = h.sn;
      // nets hung to dry on a rack beside the loft, floats on them
      for (let i = 0; i < 3; i++) {
        const lx = f.w / 2 + 1.9, lz = -1.2 + i * 1.2, x = f.x + lx * cs + lz * sn, z = f.z - lx * sn + lz * cs, y = H(x, z);
        S.cyl(b, x, y - 0.3, z, 0.06, 2.7, WOOD_D); obstacles.push({ x, z, r: 0.15 });
      }
      const nx = f.x + (f.w / 2 + 1.9) * cs, nz = f.z - (f.w / 2 + 1.9) * sn, ny = H(nx, nz);
      b.add(S.unitBox, S.mat(nx, ny + 1.5, nz, 0, f.ry + Math.PI / 2, 0.08, 2.4, 1.6, 0.04), NET, { double: true, jitter: 0.1 });
      for (let i = 0; i < 6; i++) S.box(b, nx + (i - 2.5) * 0.4 * sn, ny + 2.25, nz + (i - 2.5) * 0.4 * cs, 0.14, 0.14, 0.14, i % 2 ? C('#e8553d') : C('#f2c14e'));
      { const x = f.front.x - 1.9 * cs - 0.55 * sn, z = f.front.z + 1.9 * sn - 0.55 * cs; Kit.onGround(Kt, x, z, 0.3, 0.4, 0.6); Kit.prop.barrel(P, k === 'loft1' ? 12 : 13); obstacles.push({ x, z, r: 0.4 }); }
      { const x = f.front.x + 1.8 * cs - 0.5 * sn, z = f.front.z - 1.8 * sn - 0.5 * cs; Kit.onGround(Kt, x, z, 0.8, 0.5, 0.6); Kit.prop.netHeap(P, 5 + (k === 'loft2' ? 1 : 0)); obstacles.push({ x, z, r: 0.6 }); }
      own(h); yield 'loft';
    }
    yield 'core';
    for (const [i, c] of L.cottages.entries()) {
      if (!c) continue;
      h = yield* house('cottage' + i); if (!h) continue;
      const f = h.f, cs = h.cs, sn = h.sn, py = f.y - 0.03;
      for (const sd of i % 3 === 2 ? [-1, 1] : [i % 2 ? 1 : -1]) { const lx = sd * 1.35, lz = f.d / 2 + 0.22, x = f.x + lx * cs + lz * sn, z = f.z - lx * sn + lz * cs; mkFlat(x, py, z, i); Kit.prop.tub(P, i + sd); }   // a tub of flowers by the door (two at some)
      if (i % 2 === 0) { const lx = -f.w / 2 + 0.2, lz = f.d / 2 + 0.52, x = f.x + lx * cs + lz * sn, z = f.z - lx * sn + lz * cs; mkFlat(x, py, z, f.ry + Math.PI);   // (feet out, blades against the wall)
        P.push(0, 0, 0, 0, 0.0, 0.08); Kit.prop.oars(P); P.pop(); }
      if (i % 3 === 0 || i === 4) {   // a washing line down the side yard
        const lx = f.w / 2 + 0.85, mk = (lz) => [f.x + lx * cs + lz * sn, f.z - lx * sn + lz * cs]; const a = mk(-f.d / 2 + 0.6), bb = mk(f.d / 2 - 0.7);
        Kit.washing(Kt, a[0], a[1], bb[0], bb[1], i, py);
      }
      own(h); yield 'cottage';
    }
    yield 'cottages';
    // ── the civic buildings (town-plan.js), each with what stands at its door
    const loc = (f, lx, lz) => [f.x + lx * Math.cos(f.ry) + lz * Math.sin(f.ry), f.z - lx * Math.sin(f.ry) + lz * Math.cos(f.ry)];
    const putAt = (f, lx, lz, yaw, r, fn, tilt = 0.6) => { const [x, z] = loc(f, lx, lz); Kit.onGround(Kt, x, z, f.ry + yaw, Math.max(0.3, r), tilt); fn(P); if (r) obstacles.push({ x, z, r }); };
    if ((h = yield* house('cannery'))) {   // the boiler stack at the back corner, crates and barrels stacked at the loading door
      const f = h.f; P.at(f.x, f.y, f.z, f.ry); Kit.chimney(P, f.w / 2 - 1.1, -f.d / 2 + 0.95, 4.2, 10.6, { w: 1.05, d: 1.05, pots: 0, seed: 7 });
      putAt(f, -3.4 - 1.9, f.d / 2 + 1.0, 0.2, 0.55, (p) => { Kit.prop.crate(p, 1, 3); p.push(0.05, 0.72, 0, 0.4); Kit.prop.crate(p, 0.85, 4); p.pop(); });
      putAt(f, -3.4 + 1.8, f.d / 2 + 1.0, 0, 0.4, (p) => Kit.prop.barrel(p, 21));
      putAt(f, f.w / 2 - 1.2, f.d / 2 + 0.9, 0.6, 0.45, (p) => { for (let i = 0; i < 4; i++) { p.push(0, i * 0.22, 0, i * 0.2); Kit.prop.fishBox(p, i + 5, i === 3 ? 3 : -1); p.pop(); } });
      own(h);
    }
    yield 'cannery';
    if ((h = yield* house('market'))) {
      const f = h.f; putAt(f, -f.w / 2 - 0.9, f.d / 2 - 0.6, 0.3, 0.4, (p) => Kit.prop.barrel(p, 22));
      putAt(f, f.w / 2 + 0.9, f.d / 2 - 0.4, 0.8, 0.5, (p) => { for (let i = 0; i < 3; i++) { p.push(0, i * 0.22, 0); Kit.prop.fishBox(p, i + 2, i === 2 ? 2 : -1); p.pop(); } });
      own(h);
    }
    yield 'civic';
    if ((h = yield* house('icehouse'))) {   // fish boxes waiting for ice (the other side is the way to the cottage's gate)
      const f = h.f;
      putAt(f, -f.w / 2 - 1.6, f.d / 2 + 0.4, 0.2, 0.45, (p) => { for (let i = 0; i < 2; i++) { p.push(0, i * 0.22, 0); Kit.prop.fishBox(p, i + 9, i || -1); p.pop(); } });
      own(h);
    }
    yield 'icehouse';
    if ((h = yield* house('school'))) {   // a bench under the windows
      const f = h.f; const [bx, bz] = loc(f, -3.0, f.d / 2 + 1.4), gb = Kit.onGround(Kt, bx, bz, f.ry, 0.8, 0.7); Kit.prop.bench(P, 1.6, 5); benches.push({ x: bx, z: bz, y: gb.y, face: f.ry }); obstacles.push({ x: bx, z: bz, r: 0.7 });
      own(h);
    }
    yield 'school';
    if ((h = yield* house('museum'))) {   // an old anchor laid out on the forecourt
      const f = h.f, [ax0, az0] = loc(f, 3.0, f.d / 2 + 1.6); Kit.onGround(Kt, ax0, az0, f.ry + 1.45, 1.2, 0.5);
      P.box(0, 0.12, 0, 0.16, 0.16, 2.6, Kit.PAL.iron); P.box(0, 0.2, -1.2, 1.9, 0.14, 0.14, Kit.PAL.woodD);
      for (const sd of [-1, 1]) P.beam([0, 0.12, 1.25], [sd * 0.75, 0.12, 0.65], 0.14, Kit.PAL.iron, 0.14);
      P.lathe(0, 0.1, -1.42, [[0.0, -0.06], [0.16, 0], [0.0, 0.06]], 6, Kit.PAL.iron);
      obstacles.push({ x: ax0, z: az0, r: 1.2 });
      own(h);
    }
    yield 'museum';
    if ((h = yield* house('aquarium'))) {   // tubs of sea plants either side of the door
      const f = h.f; for (const sd of [-1, 1]) { const [x, z] = loc(f, sd * 1.4, f.d / 2 + 0.3); P.at(x, f.y - 0.03, z, f.ry); Kit.prop.tub(P, sd + 8); }
      own(h);
    }
    yield 'civic2';
    // ── the square: the pump on the west half (the combe street runs through the middle), benches facing it, a bench on the east half, a handcart
    {
      const Sq = L.square, at = (u, v) => [Sq.x + L.ax * u + L.px * v, Sq.z + L.az * u + L.pz * v], yaw = Math.atan2(L.ax, L.az);
      if (over()) yield 'square'; { const [x, z] = at(0, -4.5); Kit.onGround(Kt, x, z, yaw, 0.5, 0); P.box(0, 0.12, 0, 1.6, 0.24, 1.6, Kit.PAL.granite); P.push(0, 0.24, 0); Kit.prop.pump(P); P.pop(); P.box(0.45, 0.36, 0, 0.6, 0.24, 0.5, Kit.PAL.stoneD); obstacles.push({ x, z, r: 0.9 }); }
      if (over()) yield 'square'; for (const [u, v, ry] of [[-Sq.hu + 1.2, -4.5, 0], [Sq.hu - 1.2, -4.5, Math.PI], [-Sq.hu + 1.2, 4.8, 0]]) { if (over()) yield 'square'; const [x, z] = at(u, v), gb = Kit.onGround(Kt, x, z, yaw + ry, 0.8, 0.7); Kit.prop.bench(P, 1.6, u + v); benches.push({ x, z, y: gb.y, face: yaw + ry }); obstacles.push({ x, z, r: 0.7 }); }
      if (over()) yield 'square'; { const [x, z] = at(4, Sq.hv - 2.9); Kit.onGround(Kt, x, z, yaw + 1.9, 1.0, 1); Kit.prop.cart(P); obstacles.push({ x, z, r: 1.0 }, { x: x + Math.sin(yaw + 1.9) * 1.6, z: z + Math.cos(yaw + 1.9) * 1.6, r: 0.55 }); }
      // (S-09: the square was a bare paved slab) a tree in a raised bed on the east half, a grower's barrow under an awning
      // facing the pump, and tubs of flowers at the corners where the lanes come in
      if (over()) yield 'square'; { const [x, z] = at(-2.2, 4.9); Kit.onGround(Kt, x, z, yaw, 1.5, 0); Kit.prop.treeBed(P, 2); obstacles.push({ x, z, r: 1.6 }); }
      if (over()) yield 'square'; { const [x, z] = at(4.2, -6.4); Kit.onGround(Kt, x, z, yaw + Math.PI / 2, 1.1, 0); Kit.prop.barrow(P, 1); obstacles.push({ x, z, r: 1.1 }, { x: at(4.2, -5.6)[0], z: at(4.2, -5.6)[1], r: 0.7 }); }
      if (over()) yield 'square'; for (const [u, v] of [[Sq.hu - 1.7, Sq.hv - 0.8], [-Sq.hu + 1.7, -Sq.hv + 0.8]]) { const [x, z] = at(u, v); if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < 1.4)) continue; Kit.onGround(Kt, x, z, 0, 0.4, 0); Kit.prop.tub(P, u > 0 ? 3 : 4); obstacles.push({ x, z, r: 0.45 }); }
    }
    // ── the harbour edge of the quay street: bollards, coils of rope, pots and nets along the water side
    {
      const Sq = L.streets.quay.pts, sideOf = (q) => (L.toUV(q.x, q.z)[1] < 0 ? 1 : -1);
      let n = 0;
      for (let i = 0; i + 1 < Sq.length; i++) {
        const a = Sq[i], c = Sq[i + 1], len = Math.hypot(c.x - a.x, c.z - a.z), ux = (c.x - a.x) / len, uz = (c.z - a.z) / len;
        if (len > 20) continue;   // not across the head of the inlet (the hard is open)
        const sd = sideOf(a), nx0 = -uz, nz0 = ux, flip = (nx0 * L.px + nz0 * L.pz) * sd > 0 ? 1 : -1, nx = nx0 * flip, nz = nz0 * flip;
        for (let s0 = 2.5; s0 < len; s0 += 6.5) {
          const x = a.x + ux * s0 + nx * 2.35, z = a.z + uz * s0 + nz * 2.35; if (H(x, z) < 0.55 || Math.hypot(x - Q.root.x, z - Q.root.z) < 5 || (L.slip && TP.nearestOnLine([{ x: L.slip.x0, z: L.slip.z0 }, { x: L.slip.x1, z: L.slip.z1 }], x, z).d < 2.7)) continue;
          if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < 1.2) || L.lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 1.5)) continue;
          const k = [0, 1, 0, 2, 0, 4][n++ % 6];
          Kit.onGround(Kt, x, z, Math.atan2(ux, uz) + (k === 1 || k === 4 ? -Math.PI / 2 + (hashN(i, s0) - 0.5) * 0.3 : hashN(i, s0)), 0.4, 0.3);   // (pots in a row along the kerb, not over it)
          if (k === 0 || k === 3) { P.lathe(0, -0.1, 0, [[0.21, 0], [0.18, 0.1], [0.14, 0.32], [0.2, 0.38], [0.2, 0.48], [0, 0.52]], 6, Kit.PAL.tar); obstacles.push({ x, z, r: 0.3 }); }
          else if (k === 1) { Kit.prop.coil(P, i); P.push(0.7, 0, 0.2); Kit.prop.pot(P, i + 1); P.pop(); obstacles.push({ x, z, r: 0.6 }); }
          else if (k === 2) { Kit.prop.netHeap(P, i + 7); obstacles.push({ x, z, r: 0.7 }); }
          else { Kit.prop.pot(P, i); P.push(0.85, 0, -0.1, 0.5); Kit.prop.pot(P, i + 2); P.pop(); P.push(0.4, 0.4, 0, 0.9); Kit.prop.pot(P, i + 3); P.pop(); obstacles.push({ x, z, r: 0.8 }); }
        }
      }
    }
    yield 'square'; yield* Dress.dressFrontSteps(Kt, L, obstacles, over); yield 'front';
    // ── the shipyard: the slip ramp into the water, a cradle with a half-planked hull, the shed
    if (L.slip && L.B.slipShed) {
      // the ramp lies on the shore as it falls, from the street's kerb into the water: planks across, a rail down each side
      const s = L.slip, len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), ry = s.ry, sx = Math.sin(ry), cx = Math.cos(ry), at = (a) => { const x = s.x0 + sx * a, z = s.z0 + cx * a; return [x, Math.max(H(x, z), H(x + cx * 1.6, z - sx * 1.6), H(x - cx * 1.6, z + sx * 1.6)), z]; };
      let a0 = 0; while (a0 < len && TP.nearestOnLine(L.streets.quay.pts, at(a0)[0], at(a0)[2]).d < L.streets.quay.hw + 0.95 || a0 < 2) a0 += 0.1;
      for (let a = a0; a < len; a += 1.2) { const [x, y, z] = at(a), t = Math.atan2(at(a - 0.6)[1] - at(a + 0.6)[1], 1.2); S.box(b, x, y - 0.05, z, 3.6, 0.2, 1.1, WOOD, ry, t); }
      for (const sd of [-1, 1]) for (let a = a0 - 0.5; a < len - 0.5; a += 3.6) { const p = at(a), q = at(Math.min(a + 3.62, len + 0.5)), o = sd * 1.9; P.at(0, 0, 0, 0); P.beam([p[0] + o * cx, p[1], p[2] - o * sx], [q[0] + o * cx, q[1], q[2] - o * sx], 0.25, Kit.PAL.woodD, 0.25); }
      if ((h = yield* house('slipShed'))) own(h);
      // a hull in frame on the hard standing beside the shed: keel, ribs, a few planks
      const hu = L.hull, hy = hu.y - 0.1, hx0 = hu.x, hz0 = hu.z, hr = hu.ry, hs = Math.sin(hr), hc = Math.cos(hr);
      S.box(b, hx0, hy + 0.3, hz0, 0.25, 0.3, 7, WOOD_D, hr);
      for (let i = -2; i <= 2; i += 2) S.box(b, hx0 + hs * i, hy + 0.05, hz0 + hc * i, 0.7, 0.3, 0.3, WOOD_D, hr);   // the blocks it stands on
      for (let i = -3; i <= 3; i++) { const ox = hx0 + hs * i, oz = hz0 + hc * i, wdt = 1.3 * Math.cos(i / 4.2); for (const sd of [-1, 1]) S.box(b, ox + sd * wdt * hc, hy + 1.0, oz - sd * wdt * hs, 0.12, 1.5, 0.12, WOOD, hr, 0, sd * 0.35); }
      for (const sd of [-1, 1]) S.box(b, hx0 + sd * 1.05 * hc, hy + 0.55, hz0 - sd * 1.05 * hs, 0.08, 0.35, 5.2, C('#b48a5e'), hr, 0, sd * 0.4);
      for (const i of [-2.4, 0, 2.4]) obstacles.push({ x: hx0 + hs * i, z: hz0 + hc * i, r: 1.45 });
    }
    yield 'slip';
    // ── the lookout: a round stone platform, a low wall, a bench, the brass telescope on a tripod, a flagstaff
    if (L.look) {
      const o = L.look, y = Math.max(o.y, H(o.x, o.z)) + 0.1;
      b.add(new THREE.CylinderGeometry(3.6, 4.0, 1.2, 12), S.mat(o.x, y - 0.5, o.z), STONE, { jitter: 0.08 });
      for (let k = 0; k < 9; k++) { const a = o.ry - Math.PI * 0.55 + k / 8 * Math.PI * 1.1, wx = o.x + Math.sin(a) * 3.5, wz = o.z + Math.cos(a) * 3.5; S.box(b, wx, y + 0.35, wz, 1.3, 0.6, 0.45, C('#8f8a80'), a); obstacles.push({ x: wx, z: wz, r: 0.6 }); }
      const T = o.tel; T.y = y;
      for (let k = 0; k < 3; k++) { const a = k / 3 * TAU; b.add(S.unitCyl5, S.mat(T.x + Math.sin(a) * 0.35, y, T.z + Math.cos(a) * 0.35, Math.cos(a) * 0.22, 0, -Math.sin(a) * 0.22, 0.03, 1.25, 0.03), WOOD_D); }
      b.add(new THREE.CylinderGeometry(0.07, 0.11, 1.3, 8).rotateX(Math.PI / 2), S.mat(T.x, y + 1.35, T.z, -0.08, o.ry, 0), C('#c9a14a'));
      { const bx = o.x - Math.sin(o.ry) * 1.4 - Math.cos(o.ry) * 2.3, bz = o.z - Math.cos(o.ry) * 1.4 + Math.sin(o.ry) * 2.3; P.at(bx, y + 0.1, bz, o.ry); Kit.prop.bench(P, 1.8, 3); benches.push({ x: bx, z: bz, y: y + 0.1, platform: true }); obstacles.push({ x: bx, z: bz, r: 0.6 }); }
      const fx = o.x + Math.cos(o.ry) * 2.6, fz = o.z - Math.sin(o.ry) * 2.6; S.cyl(b, fx, y, fz, 0.06, 6, TRIM); obstacles.push({ x: fx, z: fz, r: 0.15 }, { x: T.x, z: T.z, r: 0.3 });
      // the flag at the masthead: the harbour's blue and white, swallow-tailed, flying from the top of the staff, and its halyard
      { const fa = o.ry + Math.PI / 2, fw = 1.6, fh = 0.95, top = y + 5.92, pt = (u, v) => [fx + Math.sin(fa) * u, top - v, fz + Math.cos(fa) * u];
        const blue = C('#2f5f7a'), white = C('#efe9da'), tri = (p, q, r, c) => { const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute([...p, ...q, ...r], 3)); gg.computeVertexNormals(); b.add(gg, S.mat(0, 0, 0), c, { double: true }); };
        const sag = (u) => 0.08 * u * u;   // the fly droops a little
        const P0 = pt(0.06, 0), P1 = pt(fw, sag(fw)), P2 = pt(fw * 0.72, fh * 0.5 + sag(fw * 0.72)), P3 = pt(fw, fh + sag(fw)), P4 = pt(0.06, fh);
        const M0 = pt(0.06, fh * 0.33), M1 = pt(0.06, fh * 0.67), N0 = pt(fw * 0.86, fh * 0.33 + sag(fw * 0.86)), N1 = pt(fw * 0.86, fh * 0.67 + sag(fw * 0.86));
        tri(P0, P1, N0, blue); tri(P0, N0, M0, blue); tri(M0, N0, P2, white); tri(M0, P2, M1, white); tri(M1, P2, N1, white); tri(M1, N1, P4, blue); tri(N1, P3, P4, blue);
        S.box(b, fx + Math.sin(fa) * 0.08, y + 3.2, fz + Math.cos(fa) * 0.08, 0.015, 5.4, 0.015, C('#d8ceb4'));
        S.box(b, fx, y + 6.05, fz, 0.16, 0.1, 0.16, C('#c9a14a')); }
      walk.push(lookWalk(o, y));   // the platform's top: walk on it, not in it
      for (let k = 0; k < 5; k++) { const cx = o.x - Math.sin(o.ry) * 7 + Math.cos(o.ry) * 3.2, cz = o.z - Math.cos(o.ry) * 7 - Math.sin(o.ry) * 3.2; b.add(S.unitIco, S.mat(cx, H(cx, cz) + 0.3 + k * 0.32, cz, k, k * 1.3, 0, 0.55 - k * 0.08), C('#ece7da')); }
    }
    yield 'lookout';
    { const m0 = Kit.markOf(Kt); if (L.trail) yield* trailProps(b, g, [], obstacles, L.trail, rng, H); Kit.assign(Kt, m0, -1); }
    yield 'trail';
    // ── lamps along the street and the quay, and a market cart past the end of the street, clear of the market's steps
    { const m0 = Kit.markOf(Kt); for (const l of L.lamps) { lampPost(b, g, l.x, l.y, l.z); obstacles.push({ x: l.x, z: l.z, r: 0.12 }); } Kit.assign(Kt, m0, -1); }
    { const { x, z } = L.W(75, -61.6); if (H(x, z) > 0.8) { const yaw = Math.atan2(Q.dv[0], Q.dv[1]) + 0.3; Kit.onGround(Kt, x, z, yaw, 1.0, 1); Kit.prop.cart(P); obstacles.push({ x, z, r: 1.0 }, { x: x + Math.sin(yaw) * 1.6, z: z + Math.cos(yaw) * 1.6, r: 0.55 }); } }
    // boats drawn up on the hard at the head of the inlet, bows up the shingle, and net racks with nets drying (town-plan.js HARD)
    for (const [i, [u, v, off, kind, col]] of L.hard.boats.entries()) {
      const w = L.W(u, v); if (H(w.x, w.z) < -0.4 || obstacles.some((o) => Math.hypot(o.x - w.x, o.z - w.z) < 2.5)) continue;
      Kit.onGround(Kt, w.x, w.z, Math.atan2(-L.ax, -L.az) + off, 1.6, 1); P.push(0, 0.12, 0, 0, 0, (i % 2 ? 1 : -1) * 0.12); craftAt(P, kind, col, 20 + i); P.pop();
      obstacles.push({ x: w.x, z: w.z, r: 1.3 }, { x: w.x - L.ax * 1.6, z: w.z - L.az * 1.6, r: 1.0 }, { x: w.x + L.ax * 1.6, z: w.z + L.az * 1.6, r: 1.0 });
    }
    for (const [i, [u, v, off]] of L.hard.racks.entries()) {
      const w = L.W(u, v), yaw = Math.atan2(L.ax, L.az) + off, cs = Math.cos(yaw), sn = Math.sin(yaw);
      for (let k = 0; k < 3; k++) { const lx = (k - 1) * 1.6, x = w.x + lx * cs, z = w.z - lx * sn; S.cyl(b, x, H(x, z) - 0.3, z, 0.06, 2.6, WOOD_D); obstacles.push({ x, z, r: 0.15 }); }
      const ny = H(w.x, w.z); b.add(S.unitBox, S.mat(w.x, ny + 1.45, w.z, 0, yaw, 0, 3.3, 1.5, 0.04), NET, { double: true, jitter: 0.1 });
      for (let k = 0; k < 7; k++) S.box(b, w.x + (k - 3) * 0.45 * cs, ny + 2.15, w.z - (k - 3) * 0.45 * sn, 0.14, 0.14, 0.14, k % 2 ? C('#e8553d') : C('#f2c14e'));
      { const x = w.x + 0.9 * sn, z = w.z + 0.9 * cs; Kit.onGround(Kt, x, z, yaw, 0.6, 0.6); Kit.prop.netHeap(P, 11 + i); obstacles.push({ x, z, r: 0.6 }); }
    }
    yield 'props';
    // ── the yards (town-yards.js): gardens, lane walls, terraces
    const yards = yield* yardsOf(L, H, over); yield 'yards:plan';
    yield* buildYardsSteps(Kt, yards, { obstacles, boxes }, over); yield 'yards';
    const green = yield* greenOf(L, H, yards, over); yield 'green:plan';
    yield* buildGreenSteps(Kt, green, { obstacles, boxes }, over); yield 'green';
    // ── the meshes
    // the detailed mesh does not cast shadows (they would cost every triangle twice): a coarse proxy of the houses and the quay does, and draws nothing
    // It is drawn by areas (town-lod.js): `mesh` is the whole of it and stands in no scene; the chunks are stretches of the same buffer, and they do.
    b.pos = b.pos.done(); b.col = b.col.done(); b.sway = b.sway.done();
    const cut = yield* splitSolid(b, L, over), part = (name, mat, c, order = 0) => { const m = new THREE.Mesh(c.geo, mat); m.name = name; m.userData.area = c.name; m.castShadow = false; m.receiveShadow = false; m.renderOrder = order; c.mesh = m; return m; };
    const mesh = new THREE.Mesh(cut.whole, solid2Tide()), solids = cut.chunks.map((c) => part('town-buildings', solid2Tide(), c)); for (const m of solids) m.receiveShadow = true;   // (not the twin: the doors lie flush on its walls, and their draw order decides the few pixels where the two meet exactly)
    yield 'mesh:town';
    // which lamps stand by the water, and how far from it (m): they may take the slot that lights it (town-light.js)
    for (const p of Kt.posts) { for (const d of p.y < 1.75 ? [1.5, 4.5, 7.5, 10.5, 13.5] : []) { for (let k = 0; k < 12 && !p.wet; k++) if (H(p.x + Math.cos(k * 0.5236) * d, p.z + Math.sin(k * 0.5236) * d) < -0.15) p.wet = d; } if (over()) yield 'lamplight:shore'; }
    // the lamplight on all of it (whatever stands in the solid target by now), and the door lanterns' into the glow
    Kt.doorFaces = doorsAcc.map(({ f, col }) => ({ key: f.door.key, x: f.door.x, y: f.door.y, z: f.door.z, nx: f.door.nx, nz: f.door.nz, col: [col.r, col.g, col.b] }));
    const lampGeo = yield* bakeLamplight(Kt, Kt.posts, boxes, over); yield 'lamplight:done';
    const lampCut = yield* splitLamp(lampGeo, cut.tier, L, over), lampMesh = new THREE.Mesh(lampCut.whole, lampMat); lampMesh.visible = false;   // (the whole of it, in no scene, as `mesh`)
    const lampParts = lampCut.chunks.map((c) => part('town-lamplight', lampMat, c, 0.5)); for (const m of lampParts) m.visible = false;   // (before the people's contact shadows and the water)
    const lod = createLod([...cut.chunks, ...lampCut.chunks]); cut.tier = null;
    yield 'mesh:solid';
    const leaves = yield* leafMeshes(P.leaves, over), leafTris = leaves.tris; P.leaves = null; if (over()) yield 'mesh:leaves';
    const Ks = Kit.makeKit(H); yield* Kit.buildFarSteps(Ks, L, specs, over); if (over()) yield 'proxy'; buildYardsFar(Ks, yards); if (over()) yield 'proxy'; buildGreenFar(Ks, green);
    if (over()) yield 'proxy';
    const shadowProxy = new THREE.Mesh(Ks.solid.geometry(), proxyMat); shadowProxy.name = 'town-shadow'; shadowProxy.castShadow = true; shadowProxy.receiveShadow = false;
    // it draws nothing in the picture itself (no colour, no depth), so there it need not send its triangles either: all of them for the shadow map, none for the eye
    { const range = shadowProxy.geometry.drawRange; shadowProxy.onBeforeShadow = () => { range.count = Infinity; }; shadowProxy.onBeforeRender = () => { range.count = 0; }; }
    // (P2-03: the shadow proxy and the layers below were one step of about 17 ms; they now give way when the step's time is up)
    if (over()) yield 'layers';
    const plain = (B) => { const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3)); return gg; };
    const layerOf = (B, ranges, name, mat, order) => {
      const geo = plain(B), m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = false; m.receiveShadow = false; m.renderOrder = order;
      return { mesh: m, geo, attr: geo.attributes.color, base: new Float32Array(B.col), lit: new Float32Array(B.lit), tag: new Float32Array(B.sway), owner: Kit.ownerArray(B, ranges) };
    };
    const glassL = layerOf(Kt.glass, Kt.owner.glass, 'town-glass', glassMat, 0), glowL = layerOf(Kt.glow, Kt.owner.glow, 'town-glow', glowMat, 2);
    if (over()) yield 'lights';
    // the lights as points: the lanterns, and the far town's window points, which come in with distance (Kit.LIGHTS.fade), so
    // the town seen from a few hundred metres is as lit as the far version that takes over (S-09: it used to go darker)
    const ride0 = Kt.spr.size.length, m0R = Kit.markOf(Kt); for (let i = 0; i < 3; i++) Kit.lightPoint(Kt, Q.root.x, -20, Q.root.z, 0.5, Kit.LIGHTS.lamp.map((c) => c * 0.75)); Kit.lampRange(Kt, m0R, 0.12);   // the riding lights of the moored crabbers: put over their wheelhouses once they lie at their moorings (rideLights)
    const sprL = nearLights(Kt, Ks, specs); sprL.ride0 = ride0;
    const glass = glassL.mesh, glassCols = glassL.attr, hidKey = (id) => (houses[id] ? houses[id].key : null);
    if (over()) yield 'lights:chans';
    glassL.dim = 0.62; TL.layer(glassL, TL.chans(glassL.owner.length, Kt.owner.glass, Kt.wins, 'glass', hidKey)); TL.layer(glowL, TL.chans(glowL.owner.length, Kt.owner.glow, Kt.wins, 'glow', hidKey));
    // the kits' plain arrays (about 25 MB) are in the meshes now: let them go before the townsfolk are made, not after
    const solidTris = b.tris, allTris = b.tris + leafTris + Kt.glass.tris + Kt.glow.tris;
    for (const B of [Kt.solid, Kt.glass, Kt.glow, Ks.solid, Ks.glass, Ks.glow]) { B.pos = []; B.col = []; B.sway = []; B.det = null; if (B.lit) B.lit = []; }
    // the doors: one instanced mesh, each door a slab hinged on its left edge (setDoorMatrix)
    const doorGeo = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0);
    doorGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(doorGeo.attributes.position.count * 3).fill(1), 3));
    const doorIM = new THREE.InstancedMesh(doorGeo, solid2Tide(), Math.max(1, doorsAcc.length + roomed.length)); doorIM.name = 'town-doors'; doorIM.frustumCulled = false; doorIM.castShadow = false;
    doorsAcc.forEach(({ f, col }, i) => { f.door.idx = i; f.door.col = col; doorIM.setColorAt(i, col); setDoorMatrix(doorIM, f.door); });
    // the rooms: their own small meshes, drawn only near their doors; until then a dark board stands in the doorway (the last doors of the mesh)
    const rooms = yield* roomsSteps(roomed, over); rooms.first = doorsAcc.length; rooms.rooms.forEach((r, i) => { doorIM.setColorAt(rooms.first + i, C('#241c16')); setRoomBoard(doorIM, rooms, i, true); });
    doorIM.instanceMatrix.needsUpdate = true; if (doorIM.instanceColor) doorIM.instanceColor.needsUpdate = true;
    doorsAcc = null;
    if (over()) yield 'doors';
    const signMesh = signAtlas(Kt.signs);
    const grp = new THREE.Group(); grp.name = 'town-near'; grp.add(...solids, shadowProxy, glass, glowL.mesh, ...lampParts, sprL.mesh, sprL.refl.mesh, doorIM, signMesh); grp.add(...leaves.meshes); freeze(...leaves.meshes);
    const roof = yield* roofsOver(solids, H, { due: over, resume() {}, gentle: true });   // the awnings and lean-tos, for the camera (boom-cover.js)
    freeze(grp, ...lampParts, ...solids, shadowProxy, glass, glowL.mesh, sprL.mesh, sprL.refl.mesh, doorIM, signMesh);
    if (over()) yield 'boats';
    // boats at their moorings in the inlet, riding the swell, each on her own buoy with room to swing: in deep enough water, clear of the channel's
    // buoys and of both berths at the quay with the longest and the widest boat alongside (moorings.js; tests/town/moorings-node.mjs)
    const defs = [['crabber', '#c08a2e', 5], ['netter', '#1f4a72', 2, '#c8402c'], ['punt', '#e8e0cc', 1, '#2f6f8f'], ['gig', '#b8402f', 4], ['punt', '#4f8a78', 3, '#e8d9b0']];
    const spots = [[76, 20], [52, 17], [92, -12], [38, 9], [44, -11], [34, -9], [60, -14], [64, 26], [26, 6]].map(([u, v]) => ({ ...L.W(u, v), u, v })), berths = dockBerths(quaySpec(Q), H);
    const boats = yield* mooredSteps({ defs, spots, wind: get('ocean')?.wind?.dir ?? 0.6, free: (x, z, r) => {
      if (berths.some((B) => !clearOfBerth(B, x, z, r, 11, 26)) || !buoyClear(L, x, z, r + 0.9)) return false;
      const deep = r > 6 ? -1.25 : -0.75; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; for (const k of [1, 0.5]) if (H(x + Math.sin(a) * r * k, z + Math.cos(a) * r * k) > deep) return false; } return true; } });
    for (const q of boats) grp.add(q.m);
    const ashore = P.craft.length ? yield* ashoreSteps(P.craft, { x: L.centre.x, y: 0, z: L.centre.z }) : null; if (ashore) { grp.add(ashore.mesh); freeze(ashore.mesh); } P.craft = null;
    yield 'boats:done';
    // buoys in the channel
    const buoyAt = []; for (let k = 0; k < 4; k++) { const w = L.W(30 + k * 26, (k % 2 ? 1 : -1) * 6); buoyAt.push({ x: w.x, z: w.z, red: k % 2 === 1, ph: k * 1.7 }); }
    const buoys = buoyAt.map((q) => { const m = new THREE.Mesh(buoyGeo(q.red), solid2Plain()); m.castShadow = false; m.position.set(q.x, 0, q.z); m.frustumCulled = false; grp.add(m); return { m, ...q }; });
    // gulls over the harbour and the lookout
    const gu = S.birds(grp, 12, { x: L.centre.x, z: L.centre.z, y: 22, r: 50, spread: 12 }, mulberry(7));
    const gu2 = L.look ? S.birds(grp, 6, { x: L.look.x + L.ax * 40, z: L.look.z + L.az * 40, y: L.look.y + 12, r: 30, spread: 8 }, mulberry(8)) : null;
    KT = null; yield* sendSteps(grp);   // its big arrays go to the card a piece a frame
    // a house with a room stops the walker at its walls and its furniture, not at its front (the lamplight above was baked against the whole house)
    const streetBoxes = boxes.slice(), streetObs = obstacles.slice();   // (what the townsfolk walk round: none of them goes into a room, and to them the house is one block)
    const hall = hallAt >= 0 ? createHall(L.B.market) : null, swap = [...roomed.map((q, i) => [q.from, 2, rooms.rooms[i].solid]), ...(hall ? [[hallAt, 1, hall.solids]] : [])].sort((a, b) => b[0] - a[0]);
    for (const [at, n, solid] of swap) boxes.splice(at, n, ...solid); for (const r of rooms.rooms) obstacles.push(...r.round);
    grp.add(rooms.group); const fronts = createFronts({ B: L.B, hall, rooms, wins: Kt.wins, glass: glassL.geo, lit: (key) => { if (key === 'slipShed') { const h = hrs(); return h > 16 && h < 21.8; } const c = TL.chan.get(key + '|door'); return c != null && TL.valueOf(c) > 0.3; } }); grp.add(fronts.group);
    const indoors = createIndoors({ parent: group, rooms, player, camera, FA, buildCharacterSteps, createAnimator, hour: hrs }); obstacles.push(...indoors.obstacles);
    yield* folkGen();   // the townsfolk, two ledger steps a rig, the first time the town is built (P2-07: they were built at boot)
    return { roof, ashore, lod, leaves, rooms, fronts, hall, stands: standsOf(L.B, rooms.rooms), indoors, streetObs, streetBoxes, lampParts, lampMesh, posts: Kt.posts, doorLamps: Kt.doorLamps, lampTris: lampGeo.tris, benches, grp, buoys, boats, mesh, shadowProxy, glass, glassCols, base: glassL.base, owner: glassL.owner, glassL, glowL, sprL, houses, doorIM, doorGeo, obstacles, boxes, walk, gulls: [gu, gu2].filter(Boolean), tris: allTris, solidTris, specs };
  }
  const hashN = (a, b) => Kit.hash(a, b, 4);
  // The near town's light points (one Points draw): its own lanterns (owner -1, from KT), then the windows and the lift of the far
  // version (Ks, from Kit.buildFar on the same specs; its lamps are the lanterns already), owned by the near house of the same key.
  function nearLights(Kt, Ks, specs) {
    const n0 = Kt.spr.size.length, A = Kt.spr, B = Ks.spr, M = { pos: [], col: [], lit: [], sway: [], size: [], fade: [], kind: [] };
    const near = (id) => (id >= 0 && specs[id] && L.doors[specs[id].key] ? L.doors[specs[id].key].hid : -2);
    const bOwn = Kit.lightsOwner({ idx: B.size.map((_, i) => i) }, Ks.owner.spr, near), aOwn = Kit.lightsOwner({ idx: A.size.map((_, i) => i) }, Kt.owner.spr);
    // each point's channel (town-light.js): its window's, its house's, or the lamps'
    const chA = TL.chans(n0, Kt.owner.spr, Kt.wins, 'spr', (id) => { const D = Object.values(L.doors).find((q) => q.hid === id); return D ? D.key : null; }), chB = TL.chans(B.size.length, Ks.owner.spr, Ks.wins, 'spr', (id) => specs[id]?.key);
    const own = [], ch = [];
    const take = (S0, i, fade, o) => { ch.push((S0 === A ? chA : chB)[i]); for (const k of ['pos', 'lit']) for (let c = 0; c < 3; c++) M[k].push(S0[k][i * 3 + c]); M.col.push(0, 0, 0); M.sway.push(S0.sway[i]); M.size.push(S0.size[i]); M.fade.push(fade); M.kind.push(S0.kind[i]); own.push(o); };
    for (let i = 0; i < n0; i++) take(A, i, 0, aOwn[i]);
    for (let i = 0; i < B.size.length; i++) if (B.kind[i] !== 1 && bOwn[i] >= 0) take(B, i, 1, bOwn[i]);
    const Ly = Kit.lightsLayer(M, 'town-lights'); Ly.owner = Int16Array.from(own); TL.layer(Ly, Int16Array.from(ch));
    // the streaks on the harbour water under the low lights, as the far town has them; they come in from about 50 m, where
    // the sea's own glitter under the borrowed lamp (ocean.js) is no longer enough, and nothing changes where the far town takes over
    const rOwn = Kit.lightsOwner({ idx: B.size.map((_, i) => i) }, Ks.owner.spr, (id) => (id < 0 ? -1 : near(id)));
    const R = Kit.lightsLayer(B, 'town-lights-reflect', { water: true, k: REFL_K, keep: (i) => B.kind[i] !== 2 && B.pos[i * 3 + 1] < 14 && rOwn[i] !== -2, sizeAdd: reflLen, sizeK: 0, fade: () => 0.3 });
    R.owner = Int16Array.from(R.idx, (i) => rOwn[i]); TL.layer(R, Int16Array.from(R.idx, (i) => chB[i]));
    Ly.refl = R;
    return Ly;
  }
  const REFL_K = 0.22, reflLen = (y) => y * 1.5 + 25;   // the streaks: share of the light, length on the water (m) for a light y m up
  // a moored boat swings clear of the channel buoys
  const buoyClear = (Lx, x, z, r) => { for (let k = 0; k < 4; k++) { const q = Lx.W(30 + k * 26, (k % 2 ? 1 : -1) * 6); if (Math.hypot(q.x - x, q.z - z) < r) return false; } return true; };

  // The far version: the same houses as boxes and roofs, the quay as a slab, lit windows and lamp points at night. One solid mesh and one glow mesh.
  let far = null, farBuilding = null;
  function* farGen() {
    if (!L) { const l0 = yield* layoutGen(); if (!L) L = l0; }   // the far and near builds may both start from nothing: the first layout stays
    yield 'layout';
    const H = groundMemo(), Kt = Kit.makeKit(H);
    const specs = houseSpecs(), hs = yield* Kit.buildFarSteps(Kt, L, specs, over), yards = yield* yardsOf(L, H, over);
    yield 'yards:far';
    const green = yield* greenOf(L, H, yards, over); yield 'green:far';
    buildYardsFar(Kt, yards); yield 'yards:built'; buildGreenFar(Kt, green);
    yield 'built';
    const solid = new THREE.Mesh(Kt.solid.geometry(), solid2Tide()); solid.name = 'town-far-shell'; solid.castShadow = false; solid.receiveShadow = false;
    // the lights: soft points (windows, doorways, lamps and the dim lift over each lit house), and under the lights low enough to
    // be seen in the harbour water a dim streak on the sea toward the eye (S-01)
    const glowL = Kit.lightsLayer(Kt.spr, 'town-far-glow'); glowL.owner = Kit.lightsOwner(glowL, Kt.owner.spr);
    const reflL = Kit.lightsLayer(Kt.spr, 'town-far-reflect', { water: true, k: REFL_K, keep: (i) => Kt.spr.kind[i] !== 2 && Kt.spr.pos[i * 3 + 1] < 14, sizeAdd: reflLen, sizeK: 0 });
    reflL.owner = Kit.lightsOwner(reflL, Kt.owner.spr);
    const ch = TL.chans(Kt.spr.size.length, Kt.owner.spr, Kt.wins, 'spr', (id) => hs[id]?.key);   // the same channels as the near town's: nothing jumps where one takes over from the other
    TL.layer(glowL, Int16Array.from(glowL.idx, (i) => ch[i])); TL.layer(reflL, Int16Array.from(reflL.idx, (i) => ch[i]));
    const grp = new THREE.Group(); grp.name = 'town-far'; grp.add(solid, glowL.mesh, reflL.mesh);
    freeze(grp, solid, glowL.mesh, reflL.mesh);
    return { grp, solid, houses: hs, glowL, reflL, tris: Kt.solid.tris + glowL.idx.length + reflL.idx.length };
  }

  // Channel buoys: a painted can with a cone top and a lamp, riding the swell (height and slope from the sea) and bobbing a little.
  const buoyGeos = {};
  function buoyGeo(red) {
    if (buoyGeos[red]) return buoyGeos[red];
    const b = new S.Builder(9), body = C(red ? '#d8452f' : '#f2ecdc'), band = C(red ? '#f2ecdc' : '#d8452f'), steel = C('#3b4249');
    b.add(S.unitCyl, S.mat(0, -0.35, 0, 0, 0, 0, 0.42, 0.55, 0.42), steel);                // the dark foot, mostly under water
    b.add(S.unitCyl, S.mat(0, 0.2, 0, 0, 0, 0, 0.44, 0.38, 0.44), body);
    b.add(S.unitCyl, S.mat(0, 0.58, 0, 0, 0, 0, 0.44, 0.2, 0.44), band);
    b.add(S.unitCyl, S.mat(0, 0.78, 0, 0, 0, 0, 0.44, 0.3, 0.44), body);
    b.add(new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0), S.mat(0, 1.08, 0, 0, 0, 0, 0.36, 0.5, 0.36), body);
    b.add(S.unitCyl, S.mat(0, 1.55, 0, 0, 0, 0, 0.03, 0.55, 0.03), steel);
    b.add(S.unitIco, S.mat(0, 2.15, 0, 0, 0, 0, 0.1), C(red ? '#ffb2a0' : '#fff2c0'));
    b.add(new THREE.TorusGeometry(0.46, 0.04, 4, 10).rotateX(Math.PI / 2), S.mat(0, 0.0, 0, 0, 0, 0), steel);
    return (buoyGeos[red] = b.geometry(false));
  }
  let H = null;   // the sea with the wakes of passing boats
  function updateBuoys(t) {
    const oc = get('ocean'); if (!built || !built.buoys) return;
    for (const q of built.buoys) {
      let y = Math.sin(t * 0.8 + q.ph) * 0.03, rx = 0, rz = 0;
      if (oc && (H = oc.feelAt || oc.heightAt)) {
        const e = 0.6, h0 = H(q.x, q.z, t), hx = H(q.x + e, q.z, t) - H(q.x - e, q.z, t), hz = H(q.x, q.z + e, t) - H(q.x, q.z - e, t);
        y = h0 - 0.12 + y; rz = -Math.atan2(hx, 2 * e) * 0.9; rx = Math.atan2(hz, 2 * e) * 0.9;
      }
      q.m.position.y = y; q.m.rotation.set(rx + Math.sin(t * 0.7 + q.ph) * 0.03, 0, rz + Math.cos(t * 0.6 + q.ph) * 0.03);
    }
  }
  function startBuild() { building = buildGen(); }
  // Prewarm: compile the new materials (the glow's additive program) before the town is first drawn, so nothing hitches when it appears.
  function prewarm(obj) { const Rn = get('renderer'); try { if (Rn && Rn.compile) Rn.compile(obj, camera, scene); } catch (e) { /* best effort */ } }
  function stepBuild(ms = 5) {
    const t0 = performance.now(); stepUntil = t0 + ms;
    while (building && performance.now() - t0 < ms) {
      const a = performance.now(), s = building.next(), k = s.done ? 'done' : s.value || 'step', d = performance.now() - a;
      if (!(stats.steps[k] >= d)) stats.steps[k] = d;   // the longest build step by name (tests/region/town-steps.mjs)
      if (s.done) { building = null; built = s.value; if (built.roof) COVERS.add(built.roof); prewarm(built.grp); group.add(built.grp); onBuilt(); }
      else if (k === NEXT_FRAME) break;
    }
    stepUntil = Infinity;
  }
  function startFar() { farBuilding = farGen(); }
  function stepFar(ms = 3) {
    const t0 = performance.now(); stepUntil = t0 + ms;
    while (farBuilding && performance.now() - t0 < ms) {
      const s = farBuilding.next();
      if (s.done) { farBuilding = null; far = s.value; far.grp.visible = false; prewarm(far.grp); group.add(far.grp); }
    }
    stepUntil = Infinity;
  }
  function disposeFar() {
    if (!far) return; group.remove(far.grp);
    TL.drop(far.glowL); TL.drop(far.reflL); far.solid.geometry.dispose(); far.glowL.geo.dispose(); far.reflL.geo.dispose(); far = null;
  }
  function disposeTown() {
    if (!built) return;
    group.remove(built.grp); COVERS.delete(built.roof);
    if (indoors) { indoors = false; SHARED.indoors.value = 0; get('audio')?.setIndoors?.(false); }   // (carried off from inside a room, as by a loaded game: the rain and the sound come back)
    for (const Ly of [built.glassL, built.glowL, built.sprL, built.sprL.refl]) TL.drop(Ly);
    built.leaves.dispose(); built.indoors.dispose(); built.rooms.dispose(); built.fronts.dispose(); for (const c of built.lod.chunks) c.geo.dispose(); built.lampMesh.geometry.dispose(); built.mesh.geometry.dispose(); built.shadowProxy.geometry.dispose(); built.glassL.geo.dispose(); built.glowL.geo.dispose(); built.sprL.geo.dispose(); built.sprL.refl.geo.dispose(); built.doorGeo.dispose();
    built.grp.traverse((o) => { if (o.isInstancedMesh) o.dispose(); }); disposeMoored(built.boats); built.ashore?.dispose();
    for (const d of disposables) d.dispose(); disposables.length = 0;
    built = null; insideOf = null; DAY.drop(); FCTX.benches = FCTX.lamps = null;
    for (const F of folk) { group.remove(F.rig.root); F.on = false; }
  }

  // ───────────────────────── colliders: the quay is walkable and solid for the boat; buildings block walkers ─────────────────────────
  const inBox = (x, z, pad = 0) => !!L && x > L.quay.x0 - pad && x < L.quay.x1 + pad && z > L.quay.z0 - pad && z < L.quay.z1 + pad;
  function boatGround(x, z) { if (!L || !built) return null; return inBox(x, z, 0.4) ? 2 : null; }
  function install() {
    if (world.__townInstalled) return; world.__townInstalled = true;
    const wh = world.walkHeight.bind(world), on = world.obstaclesNear, bn = world.boxesNear;
    const inTown = (x, z) => !!L && Math.abs(x - L.centre.x) < 420 && Math.abs(z - L.centre.z) < 420, near = (x, z) => !!built && inTown(x, z);
    world.walkHeight = (x, z) => {
      if (built && inTown(x, z)) { const y = built.rooms.walkAt(x, z) ?? (built.hall ? built.hall.walkAt(x, z) : null); if (y != null) return y; }   // the floors, doorsteps and steps of the rooms (town-rooms.js)
      if (inTown(x, z)) for (const s of built ? built.walk : layoutWalk()) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return s.y;   // (the layout's quay until the town is built)
      return wh(x, z) + (inTown(x, z) && onPaving(x, z) ? PAVE_H : 0);   // on the setts, not in them: they stand proud of the ground
    };
    // a save loading on the quay (save-place.js): the layout now, in one go (about 0.4 s), so the quay is there to stand on
    const ens = world.ensureWalkAt;
    world.ensureWalkAt = (x, z) => {
      const n = ens ? ens.call(world, x, z) : 0;
      if (!L && atHome() && Math.hypot(x - GULL.x, z - GULL.z) < GULL.r + 300) L = computeLayout();
      return n;
    };
    // Every walker asks both several times a frame, and the list holds many shapes of object, each number of which came out of the look-up as an
    // object of its own (35 KB a frame): the places and reaches are kept in one array beside the list. (r2: the people indoors, whose r comes and goes, are looked at one by one.)
    const tab = (list, reach) => { const a = list.tab = new Float64Array(list.length * 3); for (let i = 0; i < list.length; i++) { const o = list[i]; a[i * 3] = o.x; a[i * 3 + 1] = o.z; a[i * 3 + 2] = reach(o); } return a; };
    const pick = (list, a, x, z, r, out, r2 = null) => { for (let i = 0, k = 0; i < list.length; i++, k += 3) { const rr = r + a[k + 2]; if ((a[k] - x) ** 2 + (a[k + 1] - z) ** 2 <= rr * rr) { const o = list[i]; if (r2 !== null && r2.includes(o)) { const q = r + o.r; if (!((o.x - x) ** 2 + (o.z - z) ** 2 <= q * q)) continue; } out.push(o); } } };
    const tabOf = (list, reach) => (list.tab && list.tab.length === list.length * 3 ? list.tab : tab(list, reach)), obReach = (o) => (built.indoors.obstacles.includes(o) ? 1e6 : o.r), boxReach = (o) => Math.hypot(o.hw, o.hd);
    if (on) world.obstaclesNear = (x, z, r) => { const out = on(x, z, r); if (near(x, z)) pick(built.obstacles, tabOf(built.obstacles, obReach), x, z, r, out, built.indoors.obstacles); return out; };
    if (bn) world.boxesNear = (x, z, r) => { const out = bn(x, z, r); if (near(x, z)) pick(built.boxes, tabOf(built.boxes, boxReach), x, z, r, out); return out; };
  }

  // ───────────────────────── townsfolk ─────────────────────────
  const FA = folkActs(scene), FCTX = { h: 0, folk: null, benches: null, lamps: null, camX: 0, camZ: 0, ground: (x, z) => (world.walkHeight ? world.walkHeight(x, z) : world.groundAt(x, z)) };
  // Each townsperson's rig is made the first time the town is built, in two ledger steps (character.js buildCharacterSteps, the very
  // rig buildCharacter makes; perf review 2, P2-03 and P2-07: the fourteen rigs were about 0.7 s of boot, 3 km from the start).
  // Until then F.rig, F.anim and F.fa are null; nothing reads them before the town is built.
  const folk = FOLK.map((d, i) => {
    const look = personaOf(d.id, { palette: d.pal, kit: false, ...d.look });
    return { d, wear: look, rig: null,      // (wear, not look: F.look is the turn of the head, town-day.js, and it wiped the clothes before the rig was built)
      anim: null, S: { mode: 'walk', speed: 0, grounded: true, vy: 0, yawRate: 0 }, x: 0, z: 0, y: 0, yaw: 0, path: [], wait: 2 + i * 3, si: i % d.stops.length,
      on: false, inside: false, talkT: 0, planT: 0, it: null, seed: i, st: 'out', hold: false, lead: 0.6, leadT: 0, fa: null };
  });
  function* folkGen() {
    for (const F of folk) {
      if (F.rig) continue;
      const job = buildCharacterSteps(F.wear); while (!job.step()) yield 'folk';   // (its models in slices of about a millisecond)
      const rig = job.finish(); yield 'folk:finish';
      rig.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });   // perf: the island already sits near the triangle budget
      if (F.d.scale) rig.root.scale.setScalar(F.d.scale);   // a child
      F.rig = rig; F.anim = createAnimator(rig);
      F.fa = FA.add(rig, F.anim, { look: F.wear, kind: 'town', id: F.d.id, seed: F.seed, kit: false, S: F.S });
      yield 'folk:acts';
    }
  }
  // Where a folk's home door is (layout.doors); the cottages are the two residents' homes, the rest of the cottages are lit by a family.
  const homeDoor = (F) => L.doors[F.d.home] ?? L.doors.tavern ?? Object.values(L.doors)[0];
  const hrs = () => state.hour();
  const HOURS_PER_S = 24 / DAY_SECONDS;
  // should this person be indoors by now? (They set off early enough to get to the door by their bedtime: F.lead, in hours.)
  const wantIn = (F, h) => h >= F.d.bed - F.lead || h < F.d.rise;
  // town-day.js: the plan of the day, storms, whom they notice and what they make of a big fish or a fine boat (the hooks are in updateFolk)
  /** At their work inside: the place to stand, as a route's target; or null. */
  const workAt = (F) => { const S = standOf(F); if (!S) return null; FA.release(F); F.goal.x = S.at.x; F.goal.z = S.at.z; return { x: S.at.x, z: S.at.z, stand: S }; };
  const DAY = createDay({ state, player, boat, get, FA, folk, ground: (x, z) => (world.walkHeight ? world.walkHeight(x, z) : world.groundAt(x, z)), town: () => ({ L, built }), route: (F, s) => routeTo(F, s) });
  const doorNow = (F) => F.door ?? homeDoor(F);
  const mustIn = (F, h) => wantIn(F, h) || (F.kind === 'in' && DAY.slotDoor(F, homeDoor(F)) === doorNow(F)) || DAY.stormIn(F);
  const lampTime = (F, h) => F.d.night === 'lamps' && (h >= 19.5 || h < 6.5);
  let lastH = -1;
  function enterAt(F) { const D = doorNow(F); F.x = D.x - D.nx * 0.9; F.z = D.z - D.nz * 0.9; F.y = D.y; }
  // everybody where the hour, the day and the weather have them: when the town is built, and when the clock jumps (a night slept)
  let toPlace = -1;        // the next one to place after a build: one a frame (a clear spot to stand is a few ms of looking)
  function placeFolk() {
    lastH = hrs(); toPlace = -1; DAY.frame(1);
    for (const F of folk) { F.goal.x = F.goal.z = 0; F.inside = false; F.path.length = 0; FA.release(F); }
    for (const F of folk) placeOne(F, lastH);
  }
  function placeOne(F, h) {
    F.on = true; F.path.length = 0; F.inside = false; F.via = null;
    F.slot = -1; F.re.on = false; F.st = 'out'; F.hold = false; F.lead = 0.6; F.leadX = NaN; F.door = null; F.stormed = false; F.wait = 4 + (F.seed * 5) % 11;
    DAY.plan(F, h);
    const s = L.spots[F.place] ?? L.spots.head; F.x = s.x; F.z = s.z;
    if (wantIn(F, h)) F.st = 'in';   // already in for the night
    else if (DAY.stormIn(F)) { F.st = 'in'; F.door = DAY.stormDoor(F, homeDoor(F)); }
    else if (F.kind === 'in') { F.st = 'in'; F.door = DAY.slotDoor(F, homeDoor(F)); }
    else { const q = workAt(F) || DAY.target(F, h); F.x = q.x; F.z = q.z; if (q.stand) F.yaw = q.stand.yaw; }
    if (F.st === 'in') { F.inside = true; enterAt(F); }
    F.y = world.groundAt(F.x, F.z); F.rig.root.visible = false;
    if (!F.it) { F.it = { id: 'folk-' + F.d.id, x: F.x, z: F.z, r: 2.2, label: `E talk to ${F.d.name}`, enabled: () => F.on && !F.inside && !!built && (!F.housed || built.rooms.inside === F.housed.room), use: () => { talk(F); if (F.d.id === 'quayle' && F.housed) get('cooking')?.open?.('quay', null, { only: 'register' }); } }; state.addInteractable(F.it); }   // (in his museum Dr Quayle has the catch register before him)
  }
  function onBuilt() {
    for (const F of folk) { group.add(F.rig.root); F.on = false; F.inside = true; F.rig.root.visible = false; F.goal.x = F.goal.z = 0; FA.release(F); }
    for (const F of folk) { const D = homeDoor(F); if (D) D.res = true; }
    toPlace = 0; lastH = -1;   // updateFolk places them
    if (L.boardAt && missions) missions.setBoard('gull', { x: L.boardAt.x, z: L.boardAt.z, moorX: L.quay.moor.x, moorZ: L.quay.moor.z });
  }
  // path along the streets between two spots: the shortest way through the street network (layout.net: the quay street, the combe street,
  // the back lane and its steps, joined where they meet)
  const nearestNode = (x, z) => { const N = L.net.nodes; let bi = 0, bd = Infinity; for (let i = 0; i < N.length; i++) { const d = (N[i].x - x) ** 2 + (N[i].z - z) ** 2; if (d < bd) { bd = d; bi = i; } } return bi; };
  function netPath(a, b) {
    const N = L.net.nodes, n = N.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    dist[a] = 0;
    for (;;) {
      let u = -1, du = Infinity; for (let i = 0; i < n; i++) if (!done[i] && dist[i] < du) { du = dist[i]; u = i; }
      if (u < 0 || u === b) break; done[u] = 1;
      for (const v of L.net.adj[u]) { const d = du + Math.hypot(N[u].x - N[v].x, N[u].z - N[v].z); if (d < dist[v]) { dist[v] = d; prev[v] = u; } }
    }
    const out = []; for (let k = b; k >= 0; k = prev[k]) { out.push(N[k]); if (k === a) break; } return out.reverse();
  }
  let measuring = false;   // only asking how long the way home is (each second of an evening): the street's length will do
  function routeTo(F, s) {
    F.path.length = 0;
    if (F.via) { F.path.push({ x: F.via.x, z: F.via.z, tight: true }); F.via = null; }   // up from a bench the way they sat down
    let x0 = F.x, z0 = F.z; const at = standIn(F), W = s.stand;   // at work in a room or behind the market's counter: out the way they came in
    if (at) { let k = 0, d = 1e9; at.path.forEach((p, i) => { const e = Math.hypot(p.x - x0, p.z - z0); if (e < d) { d = e; k = i; } }); if (at === W) { F.path.push(...at.path.slice(Math.min(k + 1, at.path.length - 1))); return; } if (d < 0.3 && k) k--; for (; k >= 0; k--) F.path.push(at.path[k]); x0 = at.path[0].x; z0 = at.path[0].z; }
    if (W) s = W.path[0];
    lanes(netPath(nearestNode(x0, z0), nearestNode(s.x, s.z)), F.seed, built.streetObs, F.path);   // folk-acts.js: each walks their own side of the street, not in single file
    if (s.via) F.path.push({ ...clearOfProps(s.via), exact: true });   // folk-acts.js: a bench seat is stepped into from its open side
    if (W) F.path.push(...W.path); else F.path.push(s.tight ? s : clearOfProps(s));
    if (!measuring) DAY.round(F.path, F.x, F.z);
  }
  /** The workplace somebody is in or on the way in or out of (work-rooms.js), or null. */
  const standIn = (F) => { if (built.stands) for (const k in built.stands) if (built.stands[k].holds(F.x, F.z)) return built.stands[k]; return null; };
  /** Theirs for this part of the day: they do its work in there. */
  const standOf = (F) => { const S = F.kind === 'work' && built.stands ? built.stands[F.place] : null; return S && S.who === F.d.id ? S : null; };
  // nobody stands inside a table, a barrel, the hull on the slip or a lamp post: move a stop out to the nearest clear ground
  function clearOfProps(s) {
    let x = s.x, z = s.z;
    for (let k = 0; k < 3; k++) for (const o of built.streetObs) {
      if (o.r < 0.2) continue;
      const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), rr = o.r + 0.5;
      if (d < rr) { const m = d > 1e-4 ? 1 / d : 0; x = o.x + (m ? dx * m : 1) * rr; z = o.z + (m ? dz * m : 0) * rr; }
    }
    // Phase 14: nobody stops on the spot a player uses with E (the job board, the chandlery, the telescope). Morwenna's office
    // stop put her 1.65 m from the board's spot and Tegan's chandlery stop on the chandlery's, and then their nearer "E talk to"
    // hid the board's and the shop's. (Piran's slip is his work, and the tavern's benches by its door are seats: there the
    // prompt's hold, state.js NEAR, keeps the door's E steady.)
    if (L) for (const u of [L.boardAt, L.spots.chandlery, L.look && L.look.tel]) {
      if (!u) continue;
      const dx = x - u.x, dz = z - u.z, d = Math.hypot(dx, dz);
      if (d < USE_CLEAR) { const m = d > 1e-4 ? 1 / d : 0; x = u.x + (m ? dx * m : 1) * USE_CLEAR; z = u.z + (m ? dz * m : 0) * USE_CLEAR; }
    }
    return { ...s, x, z };
  }
  // walkers slide round props and each other like the player does (the street polyline cuts across the slip, the tavern tables, lamp posts)
  const room = roomAt(world);
  function slideFolk(F) {
    for (let k = 0, hit = true; k < 3 && hit; k++) {   // again where one prop has pushed them into the next (the hulls, the slip)
      hit = false;
      for (const o of built.streetObs) {
        const dx = F.x - o.x, dz = F.z - o.z, rr = o.r + 0.3;
        if (dx * dx + dz * dz < rr * rr && dx * dx + dz * dz > 1e-8) { const d = Math.sqrt(dx * dx + dz * dz); F.x = o.x + dx / d * rr; F.z = o.z + dz / d * rr; hit = true; }
      }
    }
    apart(F);
  }
  function apart(F) {
    for (const G of folk) {
      if (G === F || !G.on || G.inside) continue;
      const dx = F.x - G.x, dz = F.z - G.z, d2 = dx * dx + dz * dz;
      if (d2 <= 1e-8) { F.x += 0.02 * Math.cos(F.seed * 2.4); F.z += 0.02 * Math.sin(F.seed * 2.4); }   // on the very same spot: any way out
      else if (d2 < 0.55 * 0.55) { const d = Math.sqrt(d2), k = (0.55 - d) * 0.5; F.x += dx / d * k; F.z += dz / d * k; }
    }
  }
  // a walk to a house door: along the street to the step, straight at the door, one stride through it (the wall hides them as they go in)
  function routeDoor(F, D) {
    routeTo(F, { x: D.fx, z: D.fz, tight: true });
    F.path.push({ x: D.x, z: D.z, tight: true }, { x: D.x - D.nx * 0.9, z: D.z - D.nz * 0.9, tight: true, last: true });
  }
  /** Off to a door, and in. */
  function goIn(F, D) { F.door = D === homeDoor(F) ? null : D; F.st = 'toDoor'; F.re.on = false; FA.release(F); routeDoor(F, D); }
  /** Somebody ahead of them at the same door: they wait their turn a step behind (the nearer one goes first, so nobody waits for ever). */
  function queued(F, D) {
    const d = (F.x - D.x) ** 2 + (F.z - D.z) ** 2;
    for (const G of folk) {
      if (G === F || !G.on || G.inside || G.st !== 'toDoor' || doorNow(G) !== D || !G.path.length || !G.path[0].tight || G.path.length > F.path.length) continue;
      const e = (G.x - D.x) ** 2 + (G.z - D.z) ** 2;
      if ((e < d || (e === d && G.seed < F.seed)) && (G.x - F.x) ** 2 + (G.z - F.z) ** 2 < 0.9 * 0.9) return true;
    }
    return false;
  }
  /** Somebody else is on that doorstep on their way out. */
  function stepTaken(F, D) { for (const G of folk) if (G !== F && G.on && !G.inside && G.st !== 'toDoor' && ((G.x - D.fx) ** 2 + (G.z - D.fz) ** 2 < 0.8 * 0.8 || (G.x - D.x) ** 2 + (G.z - D.z) ** 2 < 1)) return true; return false; }
  const pathLen = (F) => { let l = 0, x = F.x, z = F.z; for (const p of F.path) { l += Math.hypot(p.x - x, p.z - z); x = p.x; z = p.z; } return l; };
  function talk(F) {
    const h = state.hour(), night = h >= 21 || h < 6, lines = F.d.lines;
    const said = get('seasons')?.townLine?.(F.d.id, { night }) || get('people')?.townLine?.(F.d.id, { night });   // seasons.js (Phase 8): a festival's line; villagers.js (Phase 6): greetings, gossip, milestones, favours; null keeps these lines
    const line = said || (night && F.d.id !== 'lamp' ? 'It is late. Come to the Gull and Anchor if you want company.' : lines[(state.g.day + Math.floor(h / 3)) % lines.length]);
    say(`<b>${esc(F.d.name)}</b>, ${esc(F.d.job)}<span>${esc(line)}</span>`);
    F.talkT = 4; F.path.length = 0; F.re.on = false; F.slot = -1; if (!F.inside) F.st = 'out';   // (then back to their day: caught on the way to a door they are still in the street)
  }
  const _v = new THREE.Vector3();
  const PAVE_H = 0.055;
  const onPaving = (x, z) => {
    const Sq = L.square, dx = x - Sq.x, dz = z - Sq.z; if (Math.abs(dx * L.ax + dz * L.az) < Sq.hu && Math.abs(dx * L.px + dz * L.pz) < Sq.hv) return true;
    for (const w of L.paving) if (TP.nearestOnLine(w.pts, x, z).d < w.hw) return true; return false;
  };
  const underFoot = (x, z) => (world.walkHeight ? world.walkHeight(x, z) : world.groundAt(x, z));   // what each foot of a person close to the camera stands on (footplant.js)
  let doorsOf = null, doorList = [];
  function updateFolk(dt, t) {
    const h = hrs(), camX = camera.position.x, camZ = camera.position.z, px = player.position.x, pz = player.position.z;
    FCTX.h = h; FCTX.folk = folk; FCTX.benches = built.benches; FCTX.lamps = L.lamps; FCTX.camX = camX; FCTX.camZ = camZ;
    if (lastH >= 0 && Math.abs((h - lastH + 36) % 24 - 12) > 0.75) placeFolk(); lastH = h;   // a night slept, a time skip
    if (toPlace === 0) DAY.frame(1); else DAY.frame(dt);
    if (toPlace >= 0) { placeOne(folk[toPlace], h); if (++toPlace >= folk.length) toPlace = -1; }
    if (doorsOf !== L.doors) { doorsOf = L.doors; doorList = Object.values(L.doors); }   // (every person asks every door every frame)
    for (let i = 0; i < doorList.length; i++) { const D = doorList[i]; D.want = false; D.inside = 0; D.lit = false; }
    for (const F of folk) {
      if (!F.on) continue;
      const S = F.stand = standIn(F); F.housed = S && S.room && F.st === 'out' ? S : null;   // in a room of their work: seen while it is, and out of the weather
      if (S && S.door) { if (F.path.length ? F.path[0].stand && (F.x - S.door.x) ** 2 + (F.z - S.door.z) ** 2 < 2.6 * 2.6 : false) S.door.want = true; if (F.st === 'out') { S.door.inside++; if (h > 15.5 || h < 8 || DAY.storm) S.door.lit = true; } }
      else if (F.path.length && F.path[0].stand && F.path[0].stand.door && (F.x - F.path[0].stand.door.x) ** 2 + (F.z - F.path[0].stand.door.z) ** 2 < 2.6 * 2.6) F.path[0].stand.door.want = true;
      const bed = wantIn(F, h), blow = DAY.stormIn(F) && !F.housed;
      if (bed && F.door && F.st === 'in') { F.door = null; enterAt(F); }   // bedtime behind another door: unseen, they are home
      const HD = doorNow(F);
      // in the evening: how long does the walk home take from here? (checked each second, whatever they are doing) Set off that long before bedtime
      if (F.st === 'out' && h >= F.d.bed - 4 && h < 24 && (F.leadT -= dt) <= 0) {
        F.leadT = 1; if (F.leadX !== F.x || F.leadZ !== F.z) {   // (the same way as a second ago for who has not moved)
        F.leadX = F.x; F.leadZ = F.z; const keep = F.path.slice(); measuring = true; routeDoor(F, homeDoor(F)); measuring = false; F.lead = pathLen(F) / 1.3 * HOURS_PER_S + 0.04; F.path.length = 0; F.path.push(...keep); }
      }
      if (F.st === 'out' && F.path.length && (bed || blow) && !F.path[0].tight) { goIn(F, bed && !blow ? homeDoor(F) : DAY.stormDoor(F, homeDoor(F))); }   // time to go home, or a storm: drop whatever they were doing
      // ---- indoors: wait for the morning, then the door opens and out they come
      if (F.st === 'in') {
        F.inside = true; F.rig.root.visible = false; FA.gone(F); HD.inside++;
        if (DAY.storm) F.stormed = true;
        if (((blow || F.stormed) && h >= F.d.rise && h < F.d.bed + 1.8) || F.kind === 'in') HD.lit = true;   // sitting a storm out, or in for a meal, by lamplight
        if (((h - F.d.bed + 24) % 24) < 1.8 && h >= 16 || (h < F.d.rise + 0.3 && h > F.d.rise - 0.8)) HD.lit = true;   // a lamp in the window for the evening, and again before they come out
        if ((F.planT -= dt) <= 0) { F.planT = 0.5; DAY.plan(F, h); }
        if (!mustIn(F, h)) {
          F.stormed = false; F.st = 'leaving'; F.hold = true; F.inside = true; enterAt(F); F.yaw = Math.atan2(HD.nx, HD.nz); F.path.length = 0;
          F.path.push({ x: HD.x, z: HD.z, tight: true }, { x: HD.fx, z: HD.fz, tight: true, last: true }); F.wait = 1.5 + F.seed * 0.7;
        }
        continue;
      }
      if (F.st === 'leaving' && F.hold) {   // behind the door: it opens first
        HD.want = true; HD.inside++; HD.lit = true; F.inside = true; F.rig.root.visible = false;
        if (HD.open > 0.85 && ((F.holdT = (F.holdT ?? 0) + dt) > 5 || !stepTaken(F, HD))) { F.hold = false; F.inside = false; F.holdT = 0; }   // one at a time
        continue;
      }
      // ---- where to next
      if (!F.path.length) {
        F.moving = false;
        if (F.st === 'leaving') { F.st = 'out'; F.door = null; F.slot = -1; F.planT = 0; F.kind = 'idle'; }
        else if (F.st === 'toDoor') { F.st = 'in'; F.inside = true; F.rig.root.visible = false; HD.inside++; continue; }
        if (F.talkT > 0) { F.talkT -= dt; F.yaw = turnTo(F.yaw, Math.atan2(px - F.x, pz - F.z), dt * 4); }
        else if (F.re.on) { /* looking at your fish, or your boat: town-day.js sees it through */ }
        else {
          const ty = DAY.turnsTo(F); if (ty !== null) F.yaw = turnTo(F.yaw, ty, dt * 1.8); else if (S && standOf(F) === S) F.yaw = turnTo(F.yaw, S.yaw, dt * 3);
          if (bed) goIn(F, homeDoor(F));
          else if (blow) goIn(F, DAY.stormDoor(F, homeDoor(F)));
          else if (lampTime(F, h)) {   // the lamplighter's round
            if ((F.wait -= dt) <= 0) { const lp = L.lamps[(Math.floor(state.g.time / 14) + F.seed) % L.lamps.length]; F.slot = -1; F.kind = null; F.place = null; FA.release(F); F.goal.x = lp.x; F.goal.z = lp.z; routeTo(F, { x: lp.x + 0.9, z: lp.z, y: lp.y }); F.wait = 6 + ((F.seed * 7 + state.g.day) % 9) * 2.5; }
          } else if ((F.planT -= dt) <= 0 && ((F.planT = 0.5), DAY.plan(F, h))) {   // the next thing in their day
            const to = DAY.slotDoor(F, homeDoor(F));
            if (to) { FA.release(F); goIn(F, to); }
            else { const q = workAt(F) || DAY.target(F, h); if (!q.here && Math.hypot(q.x - F.x, q.z - F.z) > (q.stand ? 0.3 : 0.7)) routeTo(F, q); F.wait = 12 + (F.seed * 7 % 9) * 1.5; }
          } else if ((F.wait -= dt) <= 0) F.wait = 16 + ((F.seed * 7 + state.g.day) % 9) * 2.5;   // a breather, then on with it (F.rest: folk-acts.js)
        }
        if (F.S.act !== 'sit' && !F.re.on) makeRoom(F, player.mode === 'walk' && !(F.talkT > 0) ? player.position : null, dt, room);
        F.S.speed += (0 - F.S.speed) * Math.min(1, dt * 6);
      } else {
        F.place0 = null; F.moving = true;
        const p = F.path[0], dx = p.x - F.x, dz = p.z - F.z, d = Math.hypot(dx, dz);
        // politely stop when the player is in the way (not in a doorway)
        // (for three seconds: somebody standing in the middle of the street must not keep a person from going home)
        // (since 24 December they go round: folk-way.js; they only wait where there is no room beside you)
        const you = player.mode === 'walk' ? player.position : null, face = Math.atan2(dx, dz); let by = p.tight || d < 0.3 ? 0 : passing(F, F.x, F.z, face, folk, you);
        if (by) { const s = by < 0 ? -1 : 1, bx = -Math.cos(face) * s * 0.5, bz = Math.sin(face) * s * 0.5; if (!room(F.x + bx, F.z + bz, F.x, F.z)) { by = 0; if (room(F.x - bx, F.z - bz, F.x, F.z)) { by = Math.max(-0.95, Math.min(0.95, F.wayOther)); F.waySide = -s; } } }
        const near = !by && you && (px - F.x) ** 2 + (pz - F.z) ** 2 < (p.tight ? 0.85 : 1.1) ** 2 && (px - F.x) * dx + (pz - F.z) * dz > 0 && Math.abs(-(px - F.x) * dz + (pz - F.z) * dx) < 0.5 * d;
        F.blockT = near ? (F.blockT ?? 0) + dt : 0;
        const queue = p.tight && F.st === 'toDoor' && queued(F, HD), blocked = queue || (near && F.blockT < 3);
        if (F.st === 'toDoor' && p.tight && F.path.length > 1) apart(F);   // round a doorstep they still keep off each other
        const sp = blocked ? 0 : (1.25 + (F.seed % 3) * 0.12) * (F.fa.look.pace ?? 1) * (F.d.scale ? 1.2 : 1) * (blow && F.st === 'toDoor' ? DAY_TUNE.stormHurry : 1);
        if (d < (p.tight ? 0.1 : p.exact ? 0.22 : 0.6)) F.path.shift();
        else { const x0 = F.x, z0 = F.z; F.x += dx / d * Math.min(sp * dt, d) ; F.z += dz / d * Math.min(sp * dt, d); if (by && sp) { const v = Math.max(-0.9, Math.min(0.9, by * 3)) * dt; F.x -= Math.cos(face) * v; F.z += Math.sin(face) * v; } F.yaw = turnTo(F.yaw, face - (sp ? by * 0.35 : 0), dt * (p.tight ? 9 : 5)); if (!p.tight) slideFolk(F);
          { const m = Math.hypot(F.x - x0, F.z - z0), top = sp * dt * 1.05; if (m > top && top > 0) { F.x = x0 + (F.x - x0) * top / m; F.z = z0 + (F.z - z0) * top / m; } }   // eased off a prop at a walk, never flung
          // folk-acts.js lanes: pinned in a pocket between props (the hulls on the slip), they give up this waypoint for the next
          F.stallT = sp > 0 && Math.hypot(F.x - x0, F.z - z0) < sp * dt * 0.1 ? (F.stallT ?? 0) + dt : 0; if (F.stallT > (F.path.length > 1 ? 1.5 : 4)) { F.path.shift(); F.stallT = 0; } }
        F.S.speed += (sp - F.S.speed) * Math.min(1, dt * 6);
        // the door opens as they come up to it (or go out of it)
        if ((F.st === 'toDoor' || F.st === 'leaving') && (F.x - HD.x) ** 2 + (F.z - HD.z) ** 2 < 3.4 * 3.4) HD.want = true;
        // evening plans change if the clock jumps: a long sleep, a time skip
        if (F.st === 'toDoor' && !p.tight && !mustIn(F, h)) { F.st = 'out'; F.door = null; F.slot = -1; F.path.length = 0; }
      }
      F.rig.root.visible = !F.inside && (!F.housed || F.housed.room.mesh.visible);
      if (F.inside) continue;
      F.y = world.walkHeight ? world.walkHeight(F.x, F.z) : world.groundAt(F.x, F.z);
      // the doorstep: stone steps rise to the sill, so climb them (the ground under them is the hillside)
      let step = false;
      for (let i = 0; i < doorList.length; i++) {
        const D = doorList[i], ex = F.x - D.x, ez = F.z - D.z; if (ex * ex + ez * ez > 36) continue;
        const dd = ex * D.nx + ez * D.nz, lat = Math.abs(ex * D.nz - ez * D.nx);
        if (lat < 1.3 && dd < D.stair && dd > -1.2) { const kk = clamp(1 - dd / D.stair, 0, 1); step = true; F.y = Math.max(F.y, F.y + (D.y - F.y) * kk); }
      }
      F.rig.root.position.set(F.x, F.y, F.z); F.rig.root.rotation.y = F.yaw;
      if (F.it) { F.it.x = F.x; F.it.z = F.z; }
      // animate only near the camera (they hold their pose further off)
      const cd = (camX - F.x) ** 2 + (camZ - F.z) ** 2;
      if (cd < 90 * 90) { F.S.mode = 'walk'; F.S.ground = cd < 14 * 14 && !step && F.S.act !== 'sit' ? underFoot : null; F.S.sole = F.S.act === 'sit' && cd < 14 * 14 ? underFoot : null; F.anim.update(dt, t, F.S); }
      DAY.person(F, dt);         // town-day.js: whom they look at, a greeting, a stir
      FA.town(F, dt, t, FCTX);   // folk-acts.js: the act over the animator, props, contact shadow
    }
    updateDoors(dt); if (built) built.indoors.update(dt, t);
  }
  // doors: swing open (outward, about the left-hand hinge) while somebody is coming or going, then shut again
  const _dm = new THREE.Matrix4(), _dq = new THREE.Quaternion(), _de = new THREE.Euler(), _dp = new THREE.Vector3(), _ds = new THREE.Vector3(0.95, 2.0, 0.08), _rs = new THREE.Vector3();
  const DOOR_OPEN = 1.75, _dc = new THREE.Color();
  function setDoorMatrix(im, D) {
    const cs = Math.cos(D.ry), sn = Math.sin(D.ry);
    _de.set(0, D.ry - D.open * DOOR_OPEN, 0); _dq.setFromEuler(_de); _dp.set(D.x - 0.475 * cs, D.y, D.z + 0.475 * sn); _dm.compose(_dp, _dq, _ds); im.setMatrixAt(D.idx, _dm);
    // (a dark door standing open in the lamplight was a black slab: the light on its face is baked where it shuts, so swung out it is given its own)
    if (D.col && im.instanceColor) { const k = 1 + 0.8 * D.open * clamp((SHARED.night.value - 0.15) / 0.5, 0, 1); im.setColorAt(D.idx, _dc.copy(D.col).multiplyScalar(k)); im.instanceColor.needsUpdate = true; }
  }
  // the dark board in the doorway of a house with a room (town-rooms.js), while the room itself is not drawn
  function setRoomBoard(im, rooms, i, on) {
    const r = rooms.rooms[i], D = r.f.door, cs = Math.cos(D.ry), sn = Math.sin(D.ry), back = 0.12; r.board = on;
    _de.set(0, D.ry, 0); _dq.setFromEuler(_de); _dp.set(D.x - 0.52 * cs - back * sn, D.y, D.z + 0.52 * sn - back * cs); _dm.compose(_dp, _dq, on ? _rs.set(1.04, 2.12, 0.02) : _rs.set(1e-4, 1e-4, 1e-4)); im.setMatrixAt(rooms.first + i, _dm);
  }
  let indoors = false, insideOf = null;   // the room or the hall the player is in
  function updateRooms() {
    const R = built.rooms, P = player && player.mode === 'walk' ? player.position : null, dark = clamp((SHARED.night.value - 0.15) / 0.5, 0, 1), room = R.update(player && player.position, dark), now = built.fronts.update(player && player.position, dark) || room; insideOf = now;
    let dirty = false; R.rooms.forEach((r, i) => { if (r.board === r.mesh.visible) { setRoomBoard(built.doorIM, R, i, !r.mesh.visible); dirty = true; } if (P && (r === now || r.near < 2.3)) r.f.door.want = true; });
    const inn = !!(now && P); if (inn !== indoors) { indoors = inn; SHARED.indoors.value = inn ? 1 : 0; get('audio')?.setIndoors?.(inn); }   // no rain in the room, and the sea and the wind through the walls
    return dirty;
  }
  function updateDoors(dt) {
    if (!built || !built.doorIM) return;
    let dirty = updateRooms();
    for (const k in L.doors) {
      const D = L.doors[k]; if (D.idx < 0) continue;
      if (D.want) D.idle = 0.9; else D.idle -= dt;
      const to = D.want || D.idle > 0 ? 1 : 0, o = D.open;
      D.open = clamp(o + Math.sign(to - o) * Math.min(Math.abs(to - o), dt * 2.2), 0, 1);
      if (D.open !== o) { setDoorMatrix(built.doorIM, D); dirty = true; }
    }
    if (dirty) built.doorIM.instanceMatrix.needsUpdate = true;
  }

  const turnTo = (a, b, k) => { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + d * Math.min(1, k); };

  // ───────────────────────── lamps and lit windows ─────────────────────────
  // The hours, the easing and the slots are town-light.js's. A house is lit while somebody is up in it (updateFolk sets D.lit and
  // D.inside), and by its own hours, window by window; every lamp post glows with the dusk. In a storm by day the lamps and a few
  // windows come on too, dimmer (the weather's dark: stormDark).
  const LO = { dt: 0, h: 0, glow: 0, storm: 0, doors: null, dusk: 0, base: 0 }, SO = { dt: 0, glow: 0, camera, lamps: null };
  let stormK = 0;
  /** The lamplight goes out over the last stretch before the far town takes over (the haze is in the materials' own shaders: hazed, town-light.js). */
  function airOf(d) { const v = clamp((NEAR_VIS - 10 - d) / 240, 0, 1); return v * v * (3 - 2 * v); }
  /** The moored fishing boats' riding lights: a point at each one's lamp, and a lamp the slots may borrow. They go with her as she swings (moveRide). */
  function rideLights(B) {
    B.lampsAll = [...B.posts]; B.ride = []; let i = B.sprL.ride0;
    for (const q of B.boats) if (q.big && i < B.sprL.ride0 + 3) { const l = { x: q.x, y: 0.55, z: q.z, wet: 1.5, ph: 0.12, weak: 0.6 }; B.lampsAll.push(l); B.ride.push({ q, l, i: i++, x: 1e9, z: 1e9 }); }
    moveRide(B); B.signs = B.grp.getObjectByName('town-signs'); lampWave(lampMat, L);
  }
  function moveRide(B) {
    const A = B.sprL.geo.attributes.position; let ch = false;
    for (const r of B.ride) { const q = r.q, x = q.x + Math.sin(q.h) * q.light[1], z = q.z + Math.cos(q.h) * q.light[1]; if (Math.abs(x - r.x) + Math.abs(z - r.z) < 0.06) continue; r.x = r.l.x = x; r.z = r.l.z = z; A.setXYZ(r.i, x, q.light[0], z); A.addUpdateRange(r.i * 3, 3); ch = true; }
    if (ch) A.needsUpdate = true;
  }
  function updateLights(dt = 0) {
    if (!built && !far) { TL.doorSlot(dt, null); return; }
    const W = get('weather'), sd = stormDark(W && W.state); stormK += clamp(sd - stormK, -dt * 0.25, dt * 0.25); if (dt === 0 && LO.h === 0) stormK = sd;
    // the lamplighter does not wait for the dark: he starts at sundown, while the sky is still red, and the first windows with him
    const hr = state.hour(), ev = hr > 18.9 && hr < 21 ? clamp((hr - 18.95) / 1.4, 0, 1) : 0, night = Math.max(clamp((SHARED.night.value - 0.15) / 0.5, 0, 1), ev * ev * (3 - 2 * ev)), glow = Math.max(night, stormK);
    LO.dt = dt; LO.h = state.hour(); LO.glow = glow; LO.storm = night > 0.5 ? 0 : stormK; LO.doors = built ? L.doors : null; LO.dusk = night; LO.base = stormK;
    TL.update(LO);
    if (far) far.glowL.mesh.visible = far.reflL.mesh.visible = glow > 0;
    if (!built) { TL.doorSlot(dt, null); return; }
    if (!built.lampsAll) rideLights(built); else if (glow > 0) moveRide(built);
    const U = lampMat.userData.wave; U.x.value = night; U.y.value = stormK; if (built.signs) built.signs.material.color.setScalar(1 - 0.42 * night);   // (the boards take no light: by night they are as bright as a board in lamplight, not as by day)
    // by day none of it is drawn (four draws fewer): the light on the walls, the spill, the points and their streaks
    const cx = camera.position.x, cz = camera.position.z, d = Math.hypot(cx - L.centre.x, cz - L.centre.z);
    built.lampMesh.visible = glow > 0; for (let i = 0; i < built.lampParts.length; i++) built.lampParts[i].visible = glow > 0; built.glowL.mesh.visible = built.sprL.mesh.visible = built.sprL.refl.mesh.visible = glow > 0;
    const air = airOf(d);
    lampMat.color.setScalar(glow * air); glowMat.color.setScalar(air);
    // pools of lamplight on what moves and on the water: borrow the home island's lamp slots (1 to 3) while we are far from home
    if (glow <= 0 || Math.hypot(cx, cz) <= 1200) { TL.doorSlot(dt, null); return; }   // (sky.js puts them out again itself)
    SO.dt = dt; SO.glow = glow; SO.room = !!insideOf; SO.lamps = insideOf ? insideOf.lamps : built.lampsAll; SO.dusk = night; SO.base = stormK; TL.slots(SO);
    TL.doorSlot(dt, insideOf || !player || player.mode !== 'walk' ? null : built.doorLamps, player && player.position);
  }

  // ───────────────────────── trading sails ─────────────────────────
  // A small ketch per route (trader-boat.js): lofted hull, cambered sails that swing to leeward, a lantern pair at night.
  // She rides the real swell (pitch, roll, height from ocean.heightAt) and heels to the wind.
  const sailState = SAILS.map((s, i) => {
    const A = ISLANDS.find((I) => I.id === s.from), B = ISLANDS.find((I) => I.id === s.to);
    const dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d;
    const a0 = { x: A.x + ux * (A.r + 250) + uz * 150, z: A.z + uz * (A.r + 250) - ux * 150 }, b0 = { x: B.x - ux * (B.r + 250) + uz * 150, z: B.z - uz * (B.r + 250) - ux * 150 };
    const T = buildTrader(s.col, s.hull, 31 + i, 1); T.root.name = 'town-sail-' + s.name; T.root.traverse((o) => { if (o.isMesh) o.layers.enable(LAYER.reflect); if (o.isMesh && !o.isInstancedMesh && o.material === S.mats().solid2) o.material = solid2Plain(); }); seaGroup.add(T.root);   // the water mirrors them (reflect.js)
    return { s, a: a0, b: b0, len: Math.hypot(b0.x - a0.x, b0.z - a0.z), x: 0, z: 0, h: 0, ph: i * 0.37, T };
  });
  const _e = new THREE.Euler();
  function updateSails(t) {
    if (get('traders')) { if (seaGroup.visible) seaGroup.visible = false; if (seaGroup.parent) seaGroup.removeFromParent(); return; }   // Phase 7: traders.js sails the real ships; these stand-ins are put away (P2-01: out of the graph, never drawn again)
    // position is a pure function of the game clock (the same in co-op): ping-pong along the route
    const T = ((state.g.day - 1) * 1200 + state.g.time), oc = get('ocean'), wd = oc && oc.wind ? oc.wind.dir : 0, ws = oc && oc.wind ? oc.wind.speed : 8, night = SHARED.night.value;
    for (let i = 0; i < sailState.length; i++) {
      const R = sailState[i], period = R.len / R.s.speed * 2, f = ((T / period + R.ph) % 1 + 1) % 1, out = f < 0.5, k = out ? f * 2 : 2 - f * 2;
      R.x = R.a.x + (R.b.x - R.a.x) * k; R.z = R.a.z + (R.b.z - R.a.z) * k;
      R.h = Math.atan2((R.b.x - R.a.x) * (out ? 1 : -1), (R.b.z - R.a.z) * (out ? 1 : -1));
      R.bound = out ? R.s.to : R.s.from;
      const fx = Math.sin(R.h), fz = Math.cos(R.h), lx = Math.cos(R.h), lz = -Math.sin(R.h);
      let y = Math.sin(t * 0.9 + i) * 0.1, pitch = Math.sin(t * 0.6 + i) * 0.02, roll = 0;
      if (oc && (H = oc.feelAt || oc.heightAt)) {
        const hb = H(R.x + fx * 4, R.z + fz * 4, t), hs = H(R.x - fx * 4, R.z - fz * 4, t), hp = H(R.x + lx * 1.4, R.z + lz * 1.4, t), hq = H(R.x - lx * 1.4, R.z - lz * 1.4, t);
        y = (hb + hs + hp + hq) / 4 - 0.12; pitch = -Math.atan2(hb - hs, 8); roll = Math.atan2(hp - hq, 2.8);
      }
      let twa = wd + Math.PI - R.h; twa = Math.atan2(Math.sin(twa), Math.cos(twa));
      const heel = (twa >= 0 ? 1 : -1) * clamp(0.012 * ws, 0, 0.13) * Math.sin(Math.abs(twa));
      _e.set(pitch, R.h, roll + heel, 'YXZ'); R.T.root.quaternion.setFromEuler(_e); R.T.root.position.set(R.x, y, R.z);
      trimTrader(R.T, twa, ws, night);
    }
  }

  // ───────────────────────── the home dock board ─────────────────────────
  {
    const b = new S.Builder(17), g = new S.Builder(18), D = world.dock;
    if (D) {
      const x = D.x + 2.2, z = D.zroot - 1.2, y = world.groundAt(x, z), ry = Math.PI / 2 + Math.PI;
      noticeBoard(b, g, x, y, z, ry, 3);
      const m = mkMesh(b, S.mats().solid, 'town-home-board'); homeGroup.add(m); freeze(homeGroup, m);
      world.obstacles.push({ x, z, r: 0.55 });
      const front = { x: x - 1.0, z };
      if (missions) missions.setBoard('home', { x: front.x, z: front.z, moorX: D.x, moorZ: (D.zroot + D.zend) / 2 });
      state.addInteractable({ id: 'board-home', x: front.x, z: front.z, r: 2.6, label: 'E read the job board', use: () => missions && missions.openBoard('home') });
    }
  }

  // ───────────────────────── interactables in town ─────────────────────────
  function addTownInteractables() {
    const its = [];
    const add = (o) => its.push(state.addInteractable({ ...o, enabled: () => !!built && (o.enabled ? o.enabled() : true) }));
    const roomOf = (key) => { const r = built && built.rooms.rooms.find((q) => q.key === key); return r ? r.at : null; };   // where one is served in it
    if (L.boardAt) add({ id: 'board-gull', x: L.boardAt.x, z: L.boardAt.z, r: 2.8, label: 'E read the job board', use: () => missions && missions.openBoard('gull') });
    { const at = roomOf('office'); if (at) add({ id: 'board-in', x: at.x, z: at.z, r: 1.4, label: 'E read the job board', use: () => missions && missions.openBoard('gull') }); }   // at Morwenna's desk: the jobs she keeps the board of
    if (L.spots.tavern) { const r = built && built.rooms.rooms.find((q) => q.kind === 'inn' && q.at), at = r ? r.at : L.spots.tavern; add({ id: 'tavern', x: at.x, z: at.z, r: r ? 2 : 3.4, label: 'E go into the Gull and Anchor', use: () => openPanel('tavern') }); }   // at the bar: the door you just walk through (the words are the approved ones)
    if (L.spots.chandlery) add({ id: 'chandlery', x: L.spots.chandlery.x, z: L.spots.chandlery.z, r: 3, label: 'E open the chandlery', use: () => openPanel('chandlery') });
    { const r = built && built.rooms.rooms.find((q) => q.kind === 'shop'); if (r && r.at) add({ id: 'chandlery-in', x: r.at.x, z: r.at.z, r: 1.7, label: 'E open the chandlery', use: () => openPanel('chandlery') }); }   // at Elowen's counter
    if (built && built.hall) add({ id: 'market-in', x: built.hall.at.x, z: built.hall.at.z, r: 1.7, label: 'E open the quay market', enabled: () => !!get('cooking')?.open, use: () => get('cooking').open('quay') });   // at the fish market's counter: the panel of the cart by the quay
    if (L.spots.slip) add({ id: 'shipwright', x: L.spots.slip.x, z: L.spots.slip.z, r: 3.4, label: 'E talk to the shipwright', use: () => openYard() });
    { const at = roomOf('slipShed'); if (at) add({ id: 'shipwright-in', x: at.x, z: at.z, r: 1.8, label: 'E talk to the shipwright', use: () => openYard() }); }   // in his shed, by the boat on the stocks
    if (L.spots.slipShed) add({ id: 'shipwright-shed', x: L.spots.slipShed.x, z: L.spots.slipShed.z, r: 3, label: 'E talk to the shipwright', use: () => openYard() });
    if (L.look) add({ id: 'telescope', x: L.look.tel.x, z: L.look.tel.z, r: 2.2, label: 'E look through the telescope', use: () => scope.enter() });
    return its;
  }
  function openYard() {
    import('./shipyard.js').then((m) => {
      const ok = m.openShipyard && m.openShipyard({ x: L.quay.moor.x, z: L.quay.moor.z, r: 110, name: 'Gullhaven' });
      if (!ok) say('<b>Piran, the shipwright</b><span>The yard is closed today. Come back when the slip is clear.</span>');
    }).catch(() => say('<b>Piran, the shipwright</b><span>The yard is closed today. Come back when the slip is clear.</span>'));
  }

  // ───────────────────────── rumours ─────────────────────────
  // Built from the other modules' data: rumoured landmarks, legendary fish and when they come out, the lost people's sites,
  // the animal guides, eruption nights at the Pillow Fields, wreck stories, and any module's RUMOURS list.
  function rumourPool() {
    const out = [];
    const off = (id, r) => { const g = mulberry(hash(id)); const a = g() * TAU, d = r * (0.3 + g() * 0.7); return [Math.sin(a) * d, Math.cos(a) * d]; };
    if (extra.landmarks) for (const Lm of extra.landmarks) {
      const [ox, oz] = off(Lm.id, 260), text = Lm.rumour?.text ? `${Lm.rumour.text}. ${firstSentence(Lm.note)}` : firstSentence(Lm.note);
      out.push({ id: 'lm-' + Lm.id, src: 'landmark', key: 'lm:' + Lm.id, name: Lm.name, x: Lm.x + ox, z: Lm.z + oz, tx: Lm.x, tz: Lm.z, text: `"${text}" Somewhere ${bearingWord(GULL.x, GULL.z, Lm.x, Lm.z)} of here, about ${kmText(Math.hypot(Lm.x - GULL.x, Lm.z - GULL.z))} off.` });
    }
    for (const Lg of LEGENDS) {
      const P = LEGEND_PLACE[Lg.id];
      out.push({ id: 'legend-' + Lg.id, src: 'legend', name: Lg.name, x: P ? P.x : NaN, z: P ? P.z : NaN, text: `${Lg.name}. ${Lg.facts?.[0] ?? ''} ${Lg.where ? 'They say: ' + Lg.where.charAt(0).toLowerCase() + Lg.where.slice(1) : ''}` });
    }
    if (extra.sites) for (const id in extra.sites) { const s = extra.sites[id]; if (s.rumour) out.push({ id: 'ruin-' + id, src: 'ruins', key: 'ru-site:' + id, name: s.name, x: NaN, z: NaN, text: `${s.rumour} Old stones of the people who lived here before us.` }); }
    if (extra.trails) for (const tr of extra.trails) if (TRAIL_HINTS[tr.id]) out.push({ id: 'trail-' + tr.id, src: 'guides', key: 'place:guide-' + tr.place, name: 'A secret place', x: NaN, z: NaN, text: TRAIL_HINTS[tr.id] });
    if (extra.bench) { const Bn = extra.bench; const bx = Bn.x ?? Bn.cx, bz = Bn.z ?? Bn.cz; if (Number.isFinite(bx) && Number.isFinite(bz)) out.push({ id: 'eruption', src: 'seafloor', name: 'The Pillow Fields', x: bx, z: bz, text: `Off Emberpeak the sea floor still grows. Dive the lava fields ${bearingWord(GULL.x, GULL.z, bx, bz)} of here at night and you may see it glow, if you are lucky and careful. Keep your distance when it does.` }); }
    if (extra.stories) for (const St of extra.stories) if (STORY_HOOKS[St.id]) { const H = STORY_HOOKS[St.id]; out.push({ id: 'wreck-' + St.id, src: 'wrecks', name: St.name, x: H.x, z: H.z, text: H.text.replace('{dir}', Number.isFinite(H.x) && Number.isFinite(H.z) ? bearingWord(GULL.x, GULL.z, H.x, H.z) : 'out')}); }
    for (const list of extra.rumourMods) for (const r of list) if (r && r.id && r.text) out.push({ src: 'module', x: NaN, z: NaN, ...r, id: 'mod-' + r.id });
    for (const F of FAR_RUMOURS) {   // Phase 12 (3.1): the far seas, until the region is on the world chart
      const K = KNOWN.find((k) => k.id === F.region), known = state.g.chart && state.g.chart.regions && state.g.chart.regions[F.region];
      if (!K || (known && (known.state || known.explored)) || (F.from && (state.g.day | 0) < F.from)) continue;
      out.push({ id: 'far-' + F.region, src: 'farsea', region: F.region, name: F.name, x: NaN, z: NaN, timely: (state.g.day | 0) >= (F.from || FAR_DAY),
        text: ((M) => F.text(bearingWord(GULL.x, GULL.z, M.x, M.z), Math.round(Math.hypot(M.x - GULL.x, M.z - GULL.z) / 10000) * 10))(K.mid || K.at) });
    }
    // rumour sources registered by other modules: town.addRumours({ source, list() -> [{ id, text, where?: {x, z}, heard? }], hear(id) })
    for (const P of providers) {
      let list = null; try { list = P.list(); } catch (e) { list = null; }
      if (Array.isArray(list)) for (const r of list) if (r && r.id && r.text) {
        const x = r.where && Number.isFinite(r.where.x) ? r.where.x : Number.isFinite(r.x) ? r.x : NaN, z = r.where && Number.isFinite(r.where.z) ? r.where.z : Number.isFinite(r.z) ? r.z : NaN;
        out.push({ id: `${P.source}-${r.id}`, src: P.source, prov: P, orig: r.id, name: r.name || (P.source === 'lighthouse' ? 'The Lantern Cays light' : 'A rumour'), x, z, text: r.text });
      }
    }
    // fishing events, the contest, sky nights and fishing spots, from events.js (timely: they go first)
    const E = get('events');
    if (E && typeof E.rumours === 'function') {
      let spots = null; try { spots = typeof E.spots === 'function' ? E.spots() : null; } catch (e) { spots = null; }
      try { for (const r of E.rumours(3) || []) if (r && r.id && r.text) { const S = spots && r.spot ? spots.find((q) => q.id === r.spot) : null; out.push({ id: 'ev-' + r.id, src: 'events', ev: r, timely: true, name: S ? S.name : r.kind === 'contest' ? 'The fishing contest' : 'Fishing talk', x: S ? S.x : NaN, z: S ? S.z : NaN, text: r.text }); } } catch (e) { /* events not ready */ }
    }
    return out;
  }
  const providers = [];
  function addRumours(P) { if (P && typeof P.list === 'function' && !providers.some((q) => q.source === P.source)) providers.push({ source: String(P.source || 'module'), list: P.list, hear: P.hear }); }
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const firstSentence = (s) => { const m = String(s || '').match(/^.*?[.!?](\s|$)/); return (m ? m[0] : String(s || '')).trim(); };
  const TD = () => { let t = state.g.town; if (!t || typeof t !== 'object') t = state.g.town = {}; if (!t.r || typeof t.r !== 'object') t.r = { day: 0, heard: [] }; if (!Array.isArray(t.r.heard)) t.r.heard = []; if (!Array.isArray(t.seen)) t.seen = []; return t; };
  function hearRumour() {
    const T = TD(), R = T.r;
    if (R.day === state.g.day) return { ok: false, reason: 'Old Tam has told you all he knows today. Come back tomorrow.' };
    if (state.g.money < RUMOUR_PRICE) return { ok: false, reason: `A drink costs ${RUMOUR_PRICE} coins and you have ${state.g.money}.` };
    const pool = rumourPool(); if (!pool.length) return { ok: false, reason: 'Nobody has anything new to tell tonight.' };
    const fresh = pool.filter((r) => !R.heard.includes(r.id) && !(r.key && state.g.found && state.g.found[r.key]));
    const far = fresh.filter((r) => r.region && r.timely), timely = fresh.filter((r) => r.timely), list = far.length ? far : timely.length ? timely : fresh.length ? fresh : pool, rng = mulberry(hash(`${state.g.day}|${(missions && missions.data().seed) || 0}`));
    const pick = Math.floor(rng() * list.length), r = far.length ? far[0] : list[pick];   // (the far seas in FAR_RUMOURS order, Phase 13 3.1; rng drawn as before)
    state.addMoney(-RUMOUR_PRICE); R.day = state.g.day;
    if (r.prov && typeof r.prov.hear === 'function') { try { r.prov.hear(r.orig); } catch (e) { /* ignore */ } }
    if (r.ev) { const E = get('events'); try { E && E.hear && E.hear(r.ev); } catch (e) { /* ignore */ } }
    if (r.region) state.emit('heardOf', r.region, 'heard');   // Phase 12 (3.1): the world chart puts the far sea on (worldchart.js)
    R.heard.push(r.id); if (R.heard.length > 60) R.heard.shift(); R.last = String(r.text).slice(0, 400);
    if (Number.isFinite(r.x) && Number.isFinite(r.z)) addMapMark('rumour-' + r.id, `Rumour: ${r.name}`, r.x, r.z, 'landmark-rumour');
    state.emit('change'); state.save && state.save();
    return { ok: true, rumour: r };
  }
  function addMapMark(id, name, x, z, kind = 'landmark-rumour') {
    if (!Array.isArray(world.mapPlaces)) world.mapPlaces = [];
    const i = world.mapPlaces.findIndex((m) => m.id === id);
    const e = { id, kind, name, x, z, always: true };
    if (i >= 0) world.mapPlaces[i] = e; else world.mapPlaces.push(e);
  }
  // marks from earlier sessions (rumours heard, landmarks seen through the telescope) come back with the save
  function restoreMarks() {
    const T = TD(), pool = rumourPool();
    for (const id of T.r.heard) { const r = pool.find((q) => q.id === id); if (r && Number.isFinite(r.x)) addMapMark('rumour-' + r.id, `Rumour: ${r.name}`, r.x, r.z); }
    for (const s of T.seen) if (Array.isArray(s) && Number.isFinite(s[1])) addMapMark('scope-' + s[0], s[3], s[1], s[2]);
  }
  state.on('load', () => setTimeout(restoreMarks, 0));

  // ───────────────────────── panels: tavern and chandlery ─────────────────────────
  injectCss();
  const root = document.createElement('div'); root.className = 'twt-root';
  root.innerHTML = '<div class="twt-panel" role="dialog"></div>';
  const panel = root.firstChild;
  let open = null, note = '', noteBad = false, lastRumour = null, chTab = 'tackle', shownTab = '';
  const purse = createPurse(), confirm = createConfirm(), chandUi = { confirm };   // the chandlery's two-press rule for big buys (the scope, the reflector lamp)
  for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev === 'wheel' });
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act, b.dataset); else if (e.target === root) closePanel(); });
  window.addEventListener('keydown', (e) => {
    if (!open) return; if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return;
    if (e.code === 'Escape' || isAction(e, 'interact')) { if (!e.repeat) closePanel(); e.preventDefault(); } else panelKeys(e, panel);
    e.stopImmediatePropagation();
  }, true);
  function openPanel(which) {
    if (open) return; open = which; note = ''; chTab = 'tackle'; pauseHold(state, 'town-panel', () => !!open);
    purse.set(state.g.money); document.body.appendChild(root); render(); focusFirst(panel, '[role="tab"].on') || focusFirst(panel, '.twt-body button') || focusFirst(panel);
    if (which === 'tavern') atTavern = true;
  }
  function closePanel() { if (!open) return; open = null; confirm.clear(); root.remove(); pauseRelease(state, 'town-panel'); }
  function act(a, d) {
    if (a === 'close') return closePanel();
    if (a === 'chtab') { chTab = CH_TABS.some(([id]) => id === d.tab) ? d.tab : 'tackle'; note = ''; confirm.clear(); return render(); }
    if (d && d.price != null && /^(home-buy|fly-buy|bird-buy|lamp-buy|dmgkit|tk-buy|oil|bucket)$/.test(a) && !confirm.ask(d.key, +d.price)) { note = `That costs ${(+d.price).toLocaleString('en-US')} coins. Press the button again to buy it.`; noteBad = false; return render(); }
    if (a === 'tk-buy') { const F = get('fishing'), x = TACKLE_LIST.find((q) => q.id === d.id), r = F && F.tackle ? F.tackle.buy(d.id, 'gull') : { ok: false, reason: 'Elowen has no tackle in today.' }; note = r.ok ? `Bought: ${x.pack > 1 ? x.pack + ' x ' : ''}${x.name.toLowerCase()}. It is in your tackle box: press T while fishing to put it on your line.` : r.reason; noteBad = !r.ok; return render(); }
    if (a === 'rumour') { const r = hearRumour(); if (r.ok) { lastRumour = r.rumour; note = r.rumour.region ? 'It is on your world chart now (M, then World).' : Number.isFinite(r.rumour.x) ? 'Marked on your map as a rumour.' : ''; noteBad = false; } else { note = r.reason; noteBad = true; } return render(); }
    if (a === 'bucket') {
      if (missions && missions.bucket) { note = 'You already have a bait bucket.'; noteBad = true; }
      else if (state.g.money < BUCKET_PRICE) { note = `A bait bucket costs ${BUCKET_PRICE} coins and you have ${state.g.money}.`; noteBad = true; }
      else { state.addMoney(-BUCKET_PRICE); if (missions) missions.bucket = true; note = 'Bought a bait bucket. A small fish you catch on the rod stays alive in it for half a day.'; noteBad = false; state.save && state.save(); }
      return render();
    }
    if (a === 'home-buy') { const r = get('home')?.shopAct?.(a, d); if (r) { note = r.note; noteBad = !!r.bad; } return render(); }   // home: building materials
    if (a === 'fly-buy') { const r = get('fly')?.shopAct?.(a, d); if (r) { note = r.note; noteBad = !!r.bad; } return render(); }   // fly.js: the fly rod, line and flies
    if (a === 'bird-buy') { const r = get('birding')?.shopAct?.(a, d); if (r) { note = r.note; noteBad = !!r.bad; } return render(); }   // birding.js: binoculars and the spotting scope
    if (a === 'lamp-buy') { const r = get('nightfish')?.shopAct?.(a, d); if (r) { note = r.note; noteBad = !!r.bad; } return render(); }   // nightfish.js: lamps for night fishing
    if (a === 'dmgkit') { const r = get('damage')?.chandleryAct?.(a, d); if (r) { note = r.note; noteBad = !!r.bad; } return render(); }
    if (a === 'oil') {
      const LH = get('lighthouse'); const r = LH && typeof LH.buyOil === 'function' ? LH.buyOil() : { ok: false, reason: 'Elowen has no lamp oil in today.' };
      note = r.ok ? 'You bought a can of lamp oil. Take it to the lamp room at Lantern Cays.' : r.reason; noteBad = !r.ok; return render();
    }
    if (a === 'voyage') {
      if (!net || net.mode !== 'host') { note = 'Only the host can set the voyage.'; noteBad = true; return render(); }
      const wp = state.g.waypoint;
      if (d.to === 'clear') { voyage = null; note = 'Voyage cleared.'; }
      else if (d.to === 'waypoint' && wp && Number.isFinite(wp.x)) { voyage = { x: Math.round(wp.x), z: Math.round(wp.z), n: 'Voyage' }; note = 'Everyone now sees the voyage on their compass and map.'; }
      else if (d.to === 'rumour' && lastRumour && Number.isFinite(lastRumour.x)) { voyage = { x: Math.round(lastRumour.x), z: Math.round(lastRumour.z), n: lastRumour.name.slice(0, 24) }; note = 'Everyone now sees the voyage on their compass and map.'; }
      else { note = d.to === 'waypoint' ? 'Place a waypoint on your map first (M, then click).' : 'Hear a rumour with a place in it first.'; noteBad = true; return render(); }
      noteBad = false; return render();
    }
  }
  const CH_TABS = [['tackle', 'Tackle'], ['boat', 'Boat'], ['build', 'Building'], ['fly', 'Fly fishing'], ['birds', 'Birds'], ['lamps', 'Lamps']];
  /** The bait and lures Elowen stocks (tackle.js `sold` has 'gull'): the same items and prices as the Driftwood Key market. */
  function tackleHtml() {
    const F = get('fishing'), T = F && F.tackle; if (!T) return '<section><p class="q">Elowen has no tackle in today.</p></section>';
    const groups = TACKLE_GROUPS.filter(([g]) => TACKLE_LIST.some((x) => x.group === g && x.sold?.includes('gull')));
    let h = jumpBar(groups) + '<section><h3>Bait and lures</h3><p class="q">The basic bait and lures, at the same prices as the market on Driftwood Key. The market has the rest.</p></section>';
    for (const [g, label] of TACKLE_GROUPS) {
      const items = TACKLE_LIST.filter((x) => x.group === g && x.sold?.includes('gull')); if (!items.length) continue;
      h += `<section data-at="${g}"><h3>${esc(label)}</h3><table>`;
      for (const x of items) {
        const n = T.count(x.id), stack = x.pack != null || isConsumable(x), full = !stack && n >= 3;
        h += chandRow({ pic: tacklePic(x), name: x.name, text: x.desc, have: n > 0 ? (stack ? `${n} in the box` : `${n} of 3`) : '', price: x.price, unit: x.pack > 1 ? `coins for ${x.pack}` : 'coins', money: state.g.money, key: `tk-${x.id}`, data: { act: 'tk-buy', id: x.id }, off: full }, chandUi);
      }
      h += '</table></section>';
    }
    return h;
  }
  function lighthouseOil() {
    const LH = get('lighthouse'); if (!LH || typeof LH.buyOil !== 'function') return '';
    const parts = Array.isArray(LH.parts) ? LH.parts : null, oil = parts && parts.find((p) => p.id === 'oil'), have = oil && oil.state > 0;
    if (LH.isLit) return '';
    return `<section><h3>Lamp oil</h3><table>${chandRow({ name: 'Lamp oil', text: 'A sealed can, about ten litres. One can fills the Lantern Cays lamp.', owned: !!have, ownedWord: 'You have a can', price: 45, money: state.g.money, key: 'oil', data: { act: 'oil' } }, chandUi)}</table></section>`;
  }
  function render() {
    if (!open) return;
    let body = '', title = '', tabs = '';
    if (open === 'tavern') {
      title = 'The Gull and Anchor';
      const T = TD(), heardToday = T.r.day === state.g.day;
      const r = heardToday ? (lastRumour ?? (T.r.last ? { text: T.r.last } : null)) : null;
      body += `<section><h3>Old Tam's corner</h3>${r ? `<blockquote>${esc(r.text)}</blockquote>` : `<p class="q">Old Tam knows something about everything. ${heardToday ? 'He has told you his story for today.' : `Buy him a drink (${RUMOUR_PRICE} coins) and he will tell you one thing worth knowing.`}</p>`}
        <button class="${heardToday ? '' : 'go'}" data-act="rumour"${heardToday ? ' disabled' : ''}>Buy Tam a drink</button>${T.r.heard.length ? `<p class="q">${T.r.heard.length === 1 ? 'One rumour' : `${T.r.heard.length} rumours`} heard so far. The ones with a place are on your map.</p>` : ''}</section>`;
      // the co-op meetup board: everyone at the tavern and their best fish
      const rows = meetRows();
      body += `<section><h3>The catch board</h3>${rows.length ? `<table><tr><th>Who</th><th>Best catches</th><th>Jobs</th></tr>${rows.map((p) => `<tr class="${p.me ? 'me' : ''}"><td>${esc(p.name)}${p.at ? '' : ' <small>(not here)</small>'}</td><td>${p.best.length ? p.best.map(([n, kg]) => `${esc(n)} ${kg} kg`).join(', ') : 'nothing yet'}</td><td>${p.jobs}</td></tr>`).join('')}</table>` : ''}
        <p class="q">${net && net.mode !== 'solo' ? 'Friends in your game who come in here show up on the board.' : 'Host or join a game from the menu and meet your friends here: you see each other\'s catches on this board.'}</p></section>`;
      if (net && net.mode !== 'solo') {
        const v = currentVoyage();
        body += `<section><h3>A voyage together</h3><p class="q">${v ? `Set: ${esc(v.n)}, ${kmText(Math.hypot(v.x - player.position.x, v.z - player.position.z))} ${compass && compass.blind ? 'away' : bearingWord(player.position.x, player.position.z, v.x, v.z)}.` : 'No voyage set.'} ${net.mode === 'host' ? 'Mark where you all sail next: everyone sees it on the compass and the map.' : 'The host sets the voyage.'}</p>
          ${net.mode === 'host' ? `<button data-act="voyage" data-to="waypoint">To my waypoint</button> <button data-act="voyage" data-to="rumour">To today's rumour</button> <button data-act="voyage" data-to="clear">Clear</button>` : ''}</section>`;
      }
    } else {
      title = 'Elowen\'s chandlery';
      const tab = CH_TABS.some(([id]) => id === chTab) ? chTab : 'tackle';
      const has = missions && missions.bucket;
      const boat = `<section><h3>Bait bucket</h3><table>${chandRow({ name: 'Bait bucket', text: 'A bucket of sea water with a lid. A small fish (up to 2.5 kg) caught on the rod stays alive in it for half a day: the aquarium jobs want them alive. Speared fish do not count.', owned: !!has, ownedWord: 'You have one', price: BUCKET_PRICE, money: state.g.money, key: 'bucket', data: { act: 'bucket' } }, chandUi)}</table></section>
        ${get('damage')?.chandleryHtml?.('town', chandUi) ?? ''}${lighthouseOil()}
        <section><h3>From the shelves</h3><p class="q">Boat work is done at the shipwright's slip across the inlet. Elowen says the livewell from the shipwright keeps fish alive as long as you like.</p></section>`;
      const parts = { tackle: tackleHtml(), boat, build: get('home')?.shopHtml?.(chandUi) ?? '', fly: get('fly')?.shopHtml?.(chandUi) ?? '', birds: get('birding')?.shopHtml?.(chandUi) ?? '', lamps: get('nightfish')?.shopHtml?.(chandUi) ?? '' };
      tabs = `<div class="twt-tabs" role="tablist">${CH_TABS.map(([id, label]) => `<button role="tab" aria-selected="${tab === id}" class="${tab === id ? 'on' : ''}" data-act="chtab" data-tab="${id}">${label}</button>`).join('')}<small class="twt-keys">${MARKET_TEXT.keysHint}</small></div>`; body = parts[tab] || '';
    }
    const same = shownTab === open + chTab; shownTab = open + chTab;
    redrawPanel(panel, '.twt-body', () => { panel.innerHTML = `<div class="twt-head"><b>${esc(title)}</b><span>${esc(state.clockText())}</span><div class="twt-money">${fmtCoins(state.g.money)} coins</div><button class="twt-x" data-act="close">Esc</button></div>
      ${tabs}<div class="twt-body">${body}</div>${note ? `<div class="twt-note${noteBad ? ' bad' : ''}" role="status">${esc(note)}</div>` : ''}`; }, { same });
    purse.show(panel.querySelector('.twt-money'), state.g.money);
  }

  // ───────────────────────── co-op: who is at the tavern, their best fish, the shared voyage ─────────────────────────
  let atTavern = false, voyage = null, pubSig = '', pubT = 0;
  const lastPeerCatch = new Map();
  function myBest() {
    const best = state.g.stats && state.g.stats.best ? state.g.stats.best : {};
    return Object.entries(best).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, kg]) => [id.slice(0, 24), Math.round(kg * 10) / 10]);
  }
  const nameOf = (id) => { const sp = window.__tw?.life?.speciesById?.(id); return sp ? sp.name : id.charAt(0).toUpperCase() + id.slice(1); };
  function meetRows() {
    const rows = [];
    const jobs = missions ? missions.data().done : 0;
    rows.push({ me: true, name: 'You', at: atTavern, best: myBest().map(([id, kg]) => [speciesName(id), kg]), jobs });
    if (net && net.mode !== 'solo') for (const p of net.peers()) {
      const tw = p.p && p.p.tw; if (!tw || typeof tw !== 'object') continue;
      const best = Array.isArray(tw.b) ? tw.b.filter((e) => Array.isArray(e) && typeof e[0] === 'string').slice(0, 3).map(([id, kg]) => [speciesName(id), clamp(+kg || 0, 0, 5000)]) : [];
      rows.push({ me: false, name: String(p.name || 'Friend').slice(0, 16), at: !!tw.t, best, jobs: clamp(tw.j | 0, 0, 9999) });
    }
    return rows;
  }
  let SPN = null;
  const speciesName = (id) => { if (!SPN) { SPN = new Map(); import('./sealife.js').then((m) => { for (const s of m.ALL_SPECIES) SPN.set(s.id, s.name); }).catch(() => {}); } return SPN.get(id) ?? nameOf(id); };
  speciesName('');
  function currentVoyage() {
    if (!net || net.mode === 'solo') return null;
    if (net.mode === 'host') return voyage;
    const v = net.hostPresence()?.w?.town?.v;
    return v && Number.isFinite(v.x) && Number.isFinite(v.z) ? { x: clamp(v.x, -9000, 9000), z: clamp(v.z, -9000, 9000), n: String(v.n || 'Voyage').slice(0, 24) } : null;
  }
  const catchQ = []; let catchN = 0;
  state.on('catch', (item) => { if (!item) return; catchQ.push([++catchN, String(item.speciesId).slice(0, 24), Math.floor(item.weight * 1000) / 1000]); if (catchQ.length > 3) catchQ.shift(); pubSig = ''; });
  function coopTick(dt) {
    if (!net || net.mode === 'solo') { voyMarks = NO_MARKS; return; }
    pubT -= dt; if (pubT > 0) return; pubT = 0.5;
    // where I am: at the tavern means on its terrace (or with its panel open)
    const tv = L && L.spots.tavern && built ? Math.hypot(player.position.x - L.spots.tavern.x, player.position.z - L.spots.tavern.z) < 9 || open === 'tavern' : false;
    atTavern = tv;
    const me = { t: tv ? 1 : 0, b: myBest(), j: missions ? missions.data().done : 0, c: catchQ };
    const sig = JSON.stringify(me);
    if (sig !== pubSig) { pubSig = sig; net.setPresence({ tw: me }); }
    if (net.mode === 'host' && sharedW) { const T = sharedW.town || (sharedW.town = {}); if (voyage) T.v = voyage; else delete T.v; }
    // friends' catches finish co-op jobs
    for (const p of net.peers()) {
      const c = p.p && p.p.tw && p.p.tw.c; if (!Array.isArray(c)) continue;
      const seen = lastPeerCatch.get(p.peer) ?? 0; let mx = seen;
      for (const e of c) if (Array.isArray(e) && (e[0] | 0) > seen && typeof e[1] === 'string') { mx = Math.max(mx, e[0] | 0); if (seen > 0 && missions) missions.peerCatch(e[1], +e[2] || 0); }
      if (!lastPeerCatch.has(p.peer)) mx = c.reduce((a, e) => Math.max(a, Array.isArray(e) ? e[0] | 0 : 0), 0) || 0.5;
      lastPeerCatch.set(p.peer, mx);
    }
    // the voyage: on the compass and the map for everyone
    const v = currentVoyage();
    voyMarks = v ? [{ id: 'voyage', name: v.n, x: v.x, z: v.z, color: '#9fe3b4', range: 30000 }] : NO_MARKS;
    if (v) addMapMark('voyage', `Voyage: ${v.n}`, v.x, v.z, 'landmark'); else if (Array.isArray(world.mapPlaces)) { const i = world.mapPlaces.findIndex((m) => m.id === 'voyage'); if (i >= 0) world.mapPlaces.splice(i, 1); }
  }
  const NO_MARKS = [];
  let voyMarks = NO_MARKS;
  if (compass && typeof compass.addMarkers === 'function') compass.addMarkers(() => voyMarks);

  // ───────────────────────── the telescope ─────────────────────────
  const scopeUI = document.createElement('div'); scopeUI.className = 'twt-scope';
  scopeUI.innerHTML = '<div class="ring"></div><div class="labels"></div><div class="info"></div><div class="help">Mouse or ' + kbd('W') + '' + kbd('A') + '' + kbd('S') + '' + kbd('D') + ' look · <kbd>Wheel</kbd> zoom · ' + kbd('E') + ' or ' + kbd('Esc') + ' step back</div>';
  const scopeLabels = scopeUI.querySelector('.labels'), scopeInfo = scopeUI.querySelector('.info');
  const scope = {
    on: false, yaw: 0, pitch: -0.02, fov: 9, spotted: new Map(), look: new Map(), keys: new Set(), saveFov: 38, saveFar: 2000, saveStretch: 4.2,
    enter() {
      if (scope.on || !L || !L.look) return;
      scope.on = true; pauseHold(state, 'telescope', () => scope.on);
      scope.yaw = L.look.ry; scope.pitch = -0.03; scope.fov = 9;
      scope.saveFov = camera.fov; scope.saveFar = camera.far; scope.saveStretch = world.viewStretch ?? 4.2;
      world.viewStretch = Math.max(10, scope.saveStretch);
      document.body.appendChild(scopeUI); scope.keys.clear();
    },
    exit() {
      if (!scope.on) return; scope.on = false; pauseRelease(state, 'telescope');
      camera.fov = scope.saveFov; camera.far = scope.saveFar; camera.updateProjectionMatrix(); world.viewStretch = scope.saveStretch;
      scopeUI.remove();
    },
  };
  window.addEventListener('keydown', (e) => {
    if (!scope.on) return;
    if (e.code === 'Escape' || isAction(e, 'interact')) { if (!e.repeat) scope.exit(); e.preventDefault(); e.stopImmediatePropagation(); return; }
    const mv = tokensFor(e.code, SCOPE_MOVE); if (mv.length) { for (const k of mv) scope.keys.add(k); e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  window.addEventListener('keyup', (e) => { for (const k of tokensFor(e.code, SCOPE_MOVE)) scope.keys.delete(k); });
  scopeUI.addEventListener('mousemove', (e) => { if (!scope.on) return; const k = scope.fov / 38 * 0.004 * (cam && Number.isFinite(cam.sensitivity) ? cam.sensitivity : 1); scope.yaw -= e.movementX * k; scope.pitch = clamp(scope.pitch - e.movementY * k * (cam && cam.invertY ? -1 : 1), -0.35, 0.25); });   // the player's look sensitivity and invert Y (camera.js)
  scopeUI.addEventListener('wheel', (e) => { if (!scope.on) return; scope.fov = clamp(scope.fov * (e.deltaY > 0 ? 1.15 : 1 / 1.15), 2.5, 24); e.preventDefault(); }, { passive: false });
  for (const ev of ['pointerdown', 'mousedown', 'click', 'contextmenu']) scopeUI.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); });
  if (cam && typeof cam.update === 'function') {   // the telescope takes the camera after the normal camera has run
    const camUpdate = cam.update; cam.update = (dt) => { camUpdate(dt); if (scope.on) applyScope(dt); };
  }
  const _fwd = new THREE.Vector3(), _to = new THREE.Vector3(), _ndc = new THREE.Vector3();
  function applyScope(dt) {
    const k = dt * scope.fov / 38 * 1.6;
    if (held(scope.keys, 'left')) scope.yaw += k; if (held(scope.keys, 'right')) scope.yaw -= k;
    if (held(scope.keys, 'forward')) scope.pitch = clamp(scope.pitch + k, -0.35, 0.25); if (held(scope.keys, 'back')) scope.pitch = clamp(scope.pitch - k, -0.35, 0.25);
    const T = L.look.tel;
    camera.position.set(T.x, T.y + 1.45, T.z);
    _fwd.set(Math.sin(scope.yaw) * Math.cos(scope.pitch), Math.sin(scope.pitch), Math.cos(scope.yaw) * Math.cos(scope.pitch));
    camera.lookAt(_to.copy(camera.position).add(_fwd));
    if (Math.abs(camera.fov - scope.fov) > 0.01 || camera.far < 9000) { camera.fov = scope.fov; camera.far = 12000; camera.updateProjectionMatrix(); }
  }
  // what the telescope can pick out, refreshed a few times a second
  function scopeTargets() {
    const T = L.look.tel, out = [];
    for (const R of (get('traders') ? get('traders').sails.map((q) => ({ s: q, x: q.x, z: q.z, bound: q.bound })) : sailState)) out.push({ id: 'sail-' + R.s.name, x: R.x, z: R.z, y: 6, range: 9000, name: `${R.s.name}, bound for ${ISLANDS.find((I) => I.id === R.bound)?.name ?? 'somewhere'}`, kind: 'sail' });
    if (extra.landmarks) for (const Lm of extra.landmarks) out.push({ id: 'lm-' + Lm.id, x: Lm.x, z: Lm.z, y: Lm.surface ? 8 : 0, range: Lm.surface ? 9000 : 4500, name: Lm.surface ? Lm.name : `Birds and pale water: ${Lm.name}?`, kind: 'landmark', keep: true });
    for (const bb of BAIT_SITES.baitball || []) if (Number.isFinite(bb.x)) out.push({ id: 'bait-' + Math.round(bb.x / 50) + '-' + Math.round(bb.z / 50), x: bb.x, z: bb.z, y: 4, range: 6000, name: 'Birds diving: a bait ball', kind: 'bait' });
    for (const I of ISLANDS) if (I.id !== 'cliffs') out.push({ id: 'isle-' + I.id, x: I.x, z: I.z, y: 20, range: 9000, name: I.name, kind: 'island' });
    // weather: sample the sky around the lookout for squalls, storms and fog banks
    const W = get('weather');
    if (W && typeof W.at === 'function') for (let k = 0; k < 16; k++) for (const d of [2500, 5000]) {
      const a = k / 16 * TAU, x = T.x + Math.sin(a) * d, z = T.z + Math.cos(a) * d, w = W.at(x, z);
      if (w && (w.sigma > 0.4 || w.fog > 0.5)) { out.push({ id: `wx-${k}-${d}`, x, z, y: 300, range: 9000, name: w.fog > 0.5 ? 'A fog bank' : w.sigma > 0.7 ? 'A storm front' : 'A squall line', kind: 'weather' }); break; }
    }
    return out;
  }
  let scopeT = 0, targets = [];
  const labelEls = new Map();
  function scopeTick(dt) {
    if (!scope.on) return;
    scopeT -= dt;
    if (scopeT <= 0) { scopeT = 0.25; targets = scopeTargets(); }
    const T = L.look.tel, cx = T.x, cz = T.z, seenNow = new Set();
    camera.getWorldDirection(_fwd);
    const half = (scope.fov * Math.PI / 180) * 0.5 * Math.max(1, camera.aspect) * 0.9;
    for (const g of targets) {
      const dx = g.x - cx, dz = g.z - cz, d = Math.hypot(dx, dz); if (d > g.range || d < 40) continue;
      _to.set(dx, g.y - (T.y + 1.45), dz).normalize();
      const ang = Math.acos(clamp(_to.dot(_fwd), -1, 1)); if (ang > half) continue;
      seenNow.add(g.id);
      const tl = (scope.look.get(g.id) ?? 0) + dt; scope.look.set(g.id, tl);
      if (tl > 0.7 && !scope.spotted.has(g.id) && g.kind !== 'island') {
        scope.spotted.set(g.id, { ...g, day: state.g.day });
        const hh = state.clockText().split(', ')[1];
        addMapMark('scope-' + g.id, g.kind === 'sail' ? `Sail: ${g.name.split(',')[0]} (${hh})` : g.kind === 'bait' ? `Bait ball (${hh})` : g.kind === 'weather' ? `${g.name} (${hh})` : g.name, g.x, g.z);
        if (g.keep) { const Td = TD(); if (!Td.seen.some((s) => s[0] === g.id)) Td.seen.push([g.id, Math.round(g.x), Math.round(g.z), g.name]); }
        say(`Spotted: <b>${esc(g.name)}</b><span>${kmText(d)} ${compass && compass.blind ? 'away' : `to the ${bearingWord(cx, cz, g.x, g.z)}`}. Marked on your map.</span>`);   // (a night voyage by the stars gives no compass point)
      }
      // a label on screen
      let el = labelEls.get(g.id); if (!el) { el = document.createElement('div'); el.className = 'lb'; scopeLabels.appendChild(el); labelEls.set(g.id, el); }
      _ndc.set(g.x, g.y, g.z).project(camera);
      el.style.transform = `translate(${((_ndc.x + 1) / 2 * innerWidth).toFixed(0)}px, ${((1 - _ndc.y) / 2 * innerHeight).toFixed(0)}px)`;
      const txt = `${scope.spotted.has(g.id) || g.kind === 'island' ? g.name : 'Something out there'} · ${kmText(d)}`;
      if (el.textContent !== txt) el.textContent = txt;
      el.style.display = '';
    }
    for (const [id, el] of labelEls) if (!seenNow.has(id)) el.style.display = 'none';
    const hd = (Math.round(Math.atan2(_fwd.x, -_fwd.z) * 180 / Math.PI) + 360) % 360;   // rounded first, so 359.6 reads 000 and never 360
    scopeInfo.textContent = compass && compass.blind ? `Zoom ${(38 / scope.fov).toFixed(1)}x · ${scope.spotted.size} spotted`   // a night voyage by the stars: the glass gives no bearing
      : `Bearing ${String(hd).padStart(3, '0')}° · zoom ${(38 / scope.fov).toFixed(1)}x · ${scope.spotted.size} spotted`;
  }

  // ───────────────────────── toast ─────────────────────────
  const toastEl = document.createElement('div'); toastEl.className = 'twt-toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl);
  let toastTimer = 0;
  function say(html) { toastEl.innerHTML = html; toastEl.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), 4800); }

  // ───────────────────────── per frame ─────────────────────────
  let its = null, dist = Infinity, t0 = 0;
  const stats = { tris: 0, built: false, folk: 0, steps: {} };
  function update(dt, t = t0 + dt) {
    t0 = t;
    const f = player.mode === 'helm' || player.mode === 'crew' ? boat.position : player.position;
    dist = Math.hypot(f.x - GULL.x, f.z - GULL.z);
    if (!built && !building && dist < LOAD_R && (L || !farBuilding)) startBuild();
    if (!far && !farBuilding && !building && !built && dist < FAR_R) startFar();
    // lod.js ledger: the town is in view as you come in, so within about 1.1 km of its centre it is a near taker (never
    // refused, ahead of the far builders); further off it shares what is left
    const tk = { d: Math.max(0, dist - 300), seen: true };
    if (building) frameBudget.run('town', 3.1, stepBuild, tk);   // (3.1: its steps overrun the grant less than they did, so a frame does as much of the town as before)
    else if (farBuilding) frameBudget.run('town', 3, stepFar, tk);
    if (built && !its) its = addTownInteractables();
    if (built && dist > UNLOAD_R) disposeTown();
    if (far && dist > FAR_UNLOAD) disposeFar();
    if (far && !far.grp.visible && !built && !building) far.grp.visible = true;
    if (far && built) { const camD2 = Math.hypot(camera.position.x - L.centre.x, camera.position.z - L.centre.z); far.grp.visible = camD2 >= NEAR_VIS && !scope.on; }
    if (built) {
      const camD = Math.hypot(camera.position.x - L.centre.x, camera.position.z - L.centre.z);
      built.grp.visible = camD < NEAR_VIS || scope.on || !far;
      if (built.grp.visible) for (const g of built.gulls) g(dt, t);
      if (built.grp.visible) { updateBuoys(t); updateMoored(built.boats, state.paused ? 0 : dt, t, get('ocean'), camera.position, SHARED.night.value); built.ashore?.update(camera.position); built.leaves.update(camera); const rn = get('renderer'); built.lod.update(camera, (rn && rn.domElement && rn.domElement.height) || 1080); }
      if (!state.paused || scope.on) updateFolk(state.paused ? 0 : dt, t);
    }
    if (built || far) updateLights(state.paused ? 0 : dt);
    if (L && (built || far)) {   // the chimneys' smoke, one draw for the near and the far town
      if (!smoke) { smoke = Dress.makeSmoke(houseSpecs()); prewarm(smoke.mesh); group.add(smoke.mesh); }
      smoke.update(state.paused ? 0 : dt, t, state.hour(), SHARED.night.value, get('ocean')?.wind, Math.hypot(camera.position.x - L.centre.x, camera.position.z - L.centre.z));
    } else if (smoke) { group.remove(smoke.mesh); smoke.dispose(); smoke = null; }
    updateSails(t);
    scopeTick(dt);
    coopTick(dt);
    if (open === 'tavern' && net && net.mode !== 'solo') { tavernRefresh -= dt; if (tavernRefresh <= 0) { tavernRefresh = 1; render(); } }
    stats.built = !!built; stats.tris = built ? built.tris : 0; stats.folk = 0; for (let i = 0; i < folk.length; i++) if (folk[i].on && !folk[i].inside) stats.folk++;
  }
  let tavernRefresh = 0, smoke = null;
  if (Array.isArray(world.mapPlaces) || true) setTimeout(restoreMarks, 500);

  /** Compile the town's own materials (glass, the glow's additive program, the shadow proxy) on tiny stand-ins, so the first sight of the town does not stall on them (prewarm.js). */
  function warm(renderer, cam) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(9).fill(1), 3));
    const tmp = new THREE.Group(); for (const m of [glassMat, glowMat, lampMat, proxyMat]) tmp.add(new THREE.Mesh(g, m));
    for (const m of [Kit.lightsMaterial(), Kit.lightsMaterial(true)]) { const pg = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['color', 3], ['aSize', 1], ['aFade', 1]]) pg.setAttribute(k, new THREE.Float32BufferAttribute(new Array(n).fill(0), n)); tmp.add(new THREE.Points(pg, m)); }
    tmp.add(Dress.smokeStandIn());
    try { const M = S.mats(); tmp.add(new THREE.Mesh(g, M.solid), new THREE.InstancedMesh(g, M.solid2, 1)); } catch (e) { /* the shared kit is optional here */ }   // the houses and the swinging doors (instanced) use the shore kit's materials
    try { renderer.compile(tmp, cam, scene); } catch (e) { /* best effort */ }
    g.dispose();
  }
  return {
    get day() { return DAY; }, warm, update, boatGround, install, addRumours, scope, folk, stats, rumours: rumourPool, hearRumour, openPanel, closePanel,
    get layout() { return L; }, get built() { return !!built; }, get parts() { return built; }, get farBuilt() { return !!far; }, get farVisible() { return !!far && far.grp.visible; }, get isOpen() { return !!open || scope.on; },
    get sails() { const TR = get('traders'); if (TR) return TR.sails; return sailState.map((R) => ({ name: R.s.name, x: R.x, z: R.z, bound: R.bound })); },
    /** The moored boats as solid hulls (hullcontact.js, by way of damage.js). */
    get moored() { return built && built.boats ? built.boats : null; },
    get voyage() { return currentVoyage(); }, setVoyage(v) { voyage = v; },
    /** For the camera boom (index.html): the walls and the ceiling of the room the player stands in (town-rooms.js). */
    solidAt: (x, y, z) => !!built && !!player && (built.rooms.solidAt(player.position, x, y, z) || (!!built.hall && built.hall.solidAt(player.position, x, y, z))), get room() { return built && insideOf ? insideOf.kind || insideOf.key : null; },
    computeLayout: () => (L = computeLayout()), scopeTargets: () => (L ? scopeTargets() : []),
    get lights() { return TL; }, get farParts() { return far; },   // (tests)
  };
}

// where the legends live, for the rumour's map mark (rarity.js PLACES and zones)
const LEGEND_PLACE = { brassjaw: { x: 3250, z: -3240 }, palerider: { x: 700, z: 5000 }, moonfish: { x: 600, z: 6900 }, oldthunder: { x: NaN, z: NaN }, kelpking: { x: -4300, z: -1600 } };
const STORY_HOOKS = {
  steamer: { x: 2870, z: -3090, text: 'The steamer Corrib was bound here when she sank, with a strongbox for the Gullhaven bank in her forepeak. The bank never got it. She lies in the wreck field, {dir} of here.' },
  galleon: { x: 3250, z: -3240, text: 'A treasure galleon struck a bank on no chart and went down in the wreck field. The master locked the silver in his cabin. Something big lives in her hold now, and comes out after dark.' },
  schooner: { x: 3040, z: -3450, text: 'Smugglers ran casks in past the old wrecks at night, in my grandfather\'s day. Their schooner never left the wreck field. Do not open the box behind the boards, they used to say.' },
  sub: { x: NaN, z: NaN, text: 'A submarine went down on the lip of the trench, bow up. The crew got out. Their depth gauge lied, they say, not the sea.' },
};

function injectCss() {
  if (document.getElementById('twt-css')) return;
  const s = document.createElement('style'); s.id = 'twt-css';
  s.textContent = UI_SCALE_CSS + scalePx(`
.twt-root{position:fixed;inset:0;z-index:50;display:flex;align-items:flex-start;justify-content:center;background:rgba(3,14,22,.35);font:13.5px/1.4 system-ui,sans-serif;color:#eaf7ff;
  padding:max(12px,env(safe-area-inset-top),calc(50vh - 320px)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
.twt-panel{box-sizing:border-box;width:min(620px,100%);max-height:min(680px,100%);display:flex;flex-direction:column;background:rgba(8,30,46,.93);border:1px solid rgba(190,230,255,.22);border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.5);overflow:hidden}
.twt-head{display:flex;align-items:center;gap:12px;padding:12px 14px;border-bottom:1px solid rgba(190,230,255,.15)}.twt-head b{font-size:16px;color:#eaf7ff}.twt-head span{color:#a9cbe0;font-size:12.5px;flex:1}
.twt-money{color:#ffd27a;font-weight:600}.twt-body{padding:6px 14px 12px;overflow-y:auto;overflow-x:hidden;flex:1 1 auto;min-height:0;overscroll-behavior:contain}.twt-head,.twt-tabs,.twt-note{flex:none}
.twt-body section{padding:10px 0;border-bottom:1px solid rgba(190,230,255,.1)}.twt-body h3{margin:0 0 6px;font-size:14px;color:#ffd27a}
.twt-body blockquote{margin:6px 0 10px;padding:8px 12px;border-left:3px solid #ffd27a;background:rgba(190,230,255,.07);font-style:italic;color:#eaf7ff}
.twt-body .q{color:#a9cbe0;margin:4px 0 8px}.twt-body table{width:100%;border-collapse:collapse;font-size:12.5px}.twt-body th{text-align:left;color:#a9cbe0;font-weight:500}
.twt-body td,.twt-body th{padding:4px 6px;border-bottom:1px solid rgba(190,230,255,.08)}.twt-body tr.me td{color:#eaf7ff}
.twt-panel button{font:inherit;color:#eaf7ff;background:rgba(190,230,255,.12);border:1px solid rgba(190,230,255,.25);border-radius:8px;padding:6px 11px;cursor:pointer}
.twt-panel button:hover{background:rgba(190,230,255,.22)}.twt-panel button.go:hover{background:#ffe19c}.twt-panel button.go{background:#ffd27a;color:#2a1c00;border-color:#ffd27a;font-weight:600}.twt-panel button[disabled]{opacity:.5;cursor:default}
.twt-panel button:focus-visible{outline:2px solid #ffd27a;outline-offset:1px}.twt-x{padding:4px 9px!important;font-size:12px}
.twt-tabs{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 14px 0;border-bottom:1px solid rgba(190,230,255,.12)}.twt-keys{margin-left:auto;color:#7f9fb4;font-size:11.5px}@media (pointer:coarse){.twt-keys{display:none}}.twt-panel .twt-tabs button{border-radius:8px 8px 0 0;background:transparent}
.twt-panel .twt-tabs button.on{background:rgba(255,210,122,.18);color:#ffd27a;border-color:rgba(255,210,122,.4)}.twt-body td.n{text-align:right;white-space:nowrap;vertical-align:top}
${CH_CSS}
.twt-note{padding:9px 14px;border-top:1px solid rgba(190,230,255,.12);color:#cfe9d8}.twt-note.bad{color:#ffb4a0}
.twt-toast{position:fixed;left:50%;bottom:calc(80px + env(safe-area-inset-bottom,0px));transform:translate(-50%,10px);background:rgba(8,30,46,.9);color:#eaf7ff;padding:10px 16px;border-radius:10px;
  font:14px/1.35 system-ui,sans-serif;opacity:0;transition:opacity .3s,transform .3s;pointer-events:none;text-align:center;max-width:min(560px,calc(100vw - 32px));z-index:22}
.twt-toast.show{opacity:1;transform:translate(-50%,0)}.twt-toast b{color:#ffd27a}.twt-toast span{display:block;color:#cfe3ef;font-size:13px;margin-top:2px}
.twt-scope{position:fixed;inset:0;z-index:40;cursor:crosshair;font:12.5px system-ui,sans-serif;color:#eaf7ff}
.twt-scope .ring{position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,rgba(0,0,0,0) 0,rgba(0,0,0,0) min(44vw,44vh),rgba(0,0,0,.94) calc(min(44vw,44vh) + 2px));pointer-events:none}
.twt-scope .ring::after{content:'';position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;border:1px solid rgba(255,255,255,.4);border-radius:50%}
.twt-scope .labels{position:absolute;inset:0;pointer-events:none;overflow:hidden}.twt-scope .lb{position:absolute;left:0;top:0;white-space:nowrap;padding:2px 7px;margin:-26px 0 0 8px;background:rgba(8,30,46,.7);border-radius:6px;color:#ffe7b0}
.twt-scope .info{position:absolute;left:50%;top:max(14px,env(safe-area-inset-top));transform:translateX(-50%);background:rgba(8,30,46,.7);padding:5px 12px;border-radius:8px}
.twt-scope .help{position:absolute;left:50%;bottom:max(16px,env(safe-area-inset-bottom));transform:translateX(-50%);background:rgba(8,30,46,.7);padding:6px 12px;border-radius:8px;color:#a9cbe0;white-space:nowrap}
.twt-scope kbd{background:rgba(255,255,255,.14);color:#eaf7ff;border-radius:4px;padding:1px 5px;font:inherit;margin:0 1px}
`, /^\.twt-(toast|scope)/);
  document.head.appendChild(s); ensureShopCss();
}

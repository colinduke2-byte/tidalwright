// Tidewright wildlife (Phase 6, agent life): animals beyond catching.
//   const wildlife = createWildlife({ scene, renderer, post, camera, cam, state, player, boat, ocean, world, life, birds, journal,
//                                     market, menu, encounters, net, pet, home?, register? })
//   wildlife.update(dt, t)    once per simulated frame, after the animals and the camera have moved (index.html, end of step)
//   wildlife.camera           the camera mode: open(), close(), toggle(), shoot(), active, zoom, owned, buy(), last (the last photo)
//   wildlife.research         Dr Quayle's requests: open (the ones on offer), done, all
//   wildlife.rescue           spawn(kind, x, z), active (the animal in trouble), act() (what E does there), carrying, pen, log, release(i)
//   wildlife.aquarium         place, fish, addFromBag(), addLive(entry), letGo(i), takings, collect(), visitorsPerDay, cap()
//                             addLive: a live aquarium fish let go from a net or the rod (catch.js addReleased) goes
//                             straight into the tank, if the aquarium is built and has room (home.capacity('aquarium').fish)
//   wildlife.data()           the saved record (state.g.wild)
//
// 1. Photography. Your camera is bought at the market stall (its own tab). It is the third tool (3); a left click raises it
//    (or the pause menu's Camera): photocam.js makes it first person (the view at your eyes, from the helm, the deck, ashore, swimming or diving),
//    a viewfinder over it, the wheel zooms the lens, the left mouse takes the picture, a right click or Esc lowers it. A picture
//    with no animal in it is a landscape (PHOTO_HOOKS.scene, from photocam.js): kept in the album as 'scene:<place>', unpaid. Each picture is scored on framing (centred or on a third, filling the frame, nothing cut off), distance
//    (close for the animal's size, inside the clear water), behaviour (leaping, diving, hunting, a school turning, a bird on
//    the wing ...) and rarity. scorePhoto() below is the whole formula. The best picture of each animal is kept: it fills
//    the encyclopedia (a sighting for journal.js, a seen bird for birds.js), and the journal gets a Photos page with the
//    album (small pictures, kept in this browser) and the scientist's requests.
// 2. Research. Dr Quayle, the naturalist (missions.js), asks for particular pictures: the "Research:" lines of
//    docs/drafts/species-uses-1.md and -2.md (only those that are photographs). Three are open at a time; a picture of that
//    animal with enough stars pays at once. The first good picture of any animal also pays a small record fee. Payment goes
//    through the catch register of cooking.js (agent cook) when it is there: register.payResearch({ speciesId, kind, coins,
//    note }) -> coins paid. Without it the coins are added here (state.addMoney). Numbers: WILD.pay.
// 3. Rescue and care. Now and then an animal in trouble turns up near you: a turtle in a net, a young seal with a strap
//    round its neck, a pelican with a hook in its bill ... (docs/drafts/phase6-animals-fishing.md, section A; the sea snake
//    is left out: there is no sea snake in the game). E beside it helps: some you free on the spot, some you lift into the
//    carrying box and take to the care pen on Driftwood Key, and some need the island's carer, whom you fetch from the pen.
//    The carer tends the animals in the pen for a few days (notes on arrival, a few days later and when it is ready, from
//    section B), then you release it there. Everything goes in the rescue log (a journal page). Rescues pay a small thanks
//    through the same register. Marine mammals, turtles and seabirds are only ever photographed and rescued here.
//    Phase 9: the cold-water rescue (the young seal, only near Stillwater Rock) has its own carer at the seal pen on
//    Stillwater Rock, a short walk along the shore from the Kelp steps landing (sealPenSpot below): you fetch that carer, the seal stays in that pen and
//    is released there. A pen entry there carries w: 'kelp'; an entry without it is in the Driftwood Key pen (older saves).
// 4. The aquarium. Live catches of the aquarium fish (docs/drafts/fishing-behaviour-3.md, "Release: Aquarium", without the
//    two the drafts release because there is no hatchery) go in the tank at home. Visitors come by day and leave coins in
//    the box; the visitors' lines are section C of the animals draft, each shown only when its animal is in the tank.
//    "Live" means caught on a line or in a net within WILD.aquarium.liveHours game hours; a speared fish is not live.
// The care pen and the aquarium are buildings of home.js (agent home). It is not in yet, so this file asks home.plot(id) and home.has(id)
// -> { x, z, r, built } for 'carepen' and 'aquarium' when window.__tw.home (or opts.home) has it, and otherwise stands in a
// small pen and tank shed of its own near the Driftwood Key dock (the stub aquarium is bought here at WILD.aquarium.stubPrice).
//
// Saved in state.g.wild (old saves have none; data() fills the defaults). Co-op: photos, research and the animals in trouble
// are each player's own. The care pen and the aquarium are the host's (agent coophome): the host publishes them (sharedW.wild);
// a guest looks in, hands the animals in its carrying box to the host's carer, puts its live fish in the host's tank (they
// become the host's), and releases a ready animal (the thanks are the releaser's). The takings stay the host's. Randomness uses its own seeded generator, never
// Math.random, so nothing else in the game draws different numbers because of this file. Nothing allocates per frame.
import { isPlainPrompt } from './prompts.js';   // the one list of plain prompts (Phase 14)
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { speciesById, buildSpeciesMesh } from './sealife.js';
import { EXTRA_SPECIES } from './encounters.js';
import { BIRD_BY_ID } from './birds.js';
import { guided, noteHeld } from './hour-flag.js';   // the guided first hour holds random events (firsthour.js)
import { coopHub } from './coophome.js';
import { zoneAt, ISLANDS } from './atlas.js';
import { findSite, SITES as OUTPOST_SITES } from './outposts.js';   // Phase 9: the seal pen stands beside the Kelp steps landing
import { isAction, kbd } from './controls-settings.js';   // the player's chosen keys
import { labNow, labStars, labFee } from './ketch.js';   // the expedition ketch's lab bench: easier requests, better fees near her
import { saveStore } from './save-store.js';   // Phase 9: files with Steam Cloud in the desktop app, localStorage on the web link
import { warmWater } from './region.js';   // Phase 14: warm-water animals (the turtle) are not found in trouble in the cold north
import { careDays } from './home-perks.js';   // a better care pen on the Key: shorter stays
import { homeLayer, atHome } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

// =============================================================================================
// Every number in one table (the economy agent tunes these; docs/PROGRESSION.md has the income they are measured against)
// =============================================================================================
export const WILD = {
  camera: { price: 300, zoomMin: 1, zoomMax: 4, reachAir: 80, reachWater: 24, cooldown: 0.7, thumbW: 160, thumbH: 90, keepThumbs: 90, animalMin: 12 },
  score: {
    weights: { framing: 0.35, distance: 0.25, behaviour: 0.2, rarity: 0.2 },
    fill: [0.12, 0.5],                 // the animal's height as a share of the frame: inside this range is best
    stars: [30, 50, 70, 85],           // score at or above each step: 2, 3, 4 and 5 stars (below the first: 1 star)
  },
  behaviour: { leaping: 1, diving: 1, hunting: 0.85, hovering: 0.8, school: 0.75, landing: 0.7, fast: 0.65, flying: 0.6,
    tangled: 0.6, resting: 0.45, perched: 0.45, swimming: 0.4 },
  rarity: { common: 0.25, uncommon: 0.5, rare: 0.8, legendary: 1 },
  pay: {
    first: [0, 0, 4, 8, 14, 22],       // the first picture of an animal with this many stars (index = stars): coins ...
    rarityMult: { common: 1, uncommon: 1.6, rare: 3, legendary: 5 },   // ... times this
    protectedMult: 1.5,                // ... times this for a protected animal (turtles, rays, dolphins, whales, seals)
    request: { common: 50, uncommon: 80, rare: 140, legendary: 220 },   // a request of Dr Quayle's, done
    requestStars: 3,                   // stars a request needs (2 for a rare animal)
    openRequests: 3,
    rescue: { free: 15, carry: 20, carer: 25 },   // thanks for a rescue, paid when the animal is free or in the pen
    release: 20,                       // thanks when an animal from the pen goes back
  },
  rescue: {
    firstAfterHours: 2,                // game hours into a game (or a load) before the first animal in trouble can turn up
    everyHours: [6, 14],               // then one every so many game hours (a random time in this range), when none is waiting
    expireHours: 20,                   // one you never reach frees itself or is gone after this long (only while you are far off)
    reachBoat: 7, reachFoot: 2.6,      // m from the animal: from the boat, and on foot or swimming
    workSeconds: 3,                    // freeing takes this long (stay close)
    searchR: [40, 160],                // where a new one is placed, m from you
    carryMax: 2,                       // animals in the carrying box at once
  },
  care: { days: { turtle: 4, seal: 4, pelican: 3, cormorant: 3, gull: 2, heron: 3 } },   // game days in the care pen
  // Phase 9: the seal pen on Stillwater Rock (sealPenSpot): its radius, how far from the Kelp steps jetty root it may stand
  // (searched every step m), the most m to the water, the ground it needs (height, flatness), how far it keeps from the
  // outpost's buildings, and the distance its model is drawn within; flatR: the ring the flatness is read on; perM, slopeCost:
  // the search's cost per m from the landing and per unit of slope; shed: the carer's shed (x, z in the pen's frame, radius);
  // wakeR: within this many m of Stillwater Rock the place is searched (and again once the island has loaded)
  sealPen: { r: 3.4, near: 70, step: 1.5, toSea: 18, ground: [0.6, 4.5], flatR: 2.6, maxSlope: 0.22, perM: 0.03, slopeCost: 6, clear: 8,
    shed: [3.9, -3.4, 1.8], wakeR: 1400, drawR: 320 },
  aquarium: { stubPrice: 1800, perVisitor: 2, baseVisitors: 2, perSpecies: 2, perFish: 0.5, maxVisitors: 16, maxFish: 24,
    liveHours: 6, takingsCap: 400 },
};

const DAY_SECONDS = 1200;   // state.js
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lcFirst = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);
const keepCaps = (s) => (/^[A-Z][a-z]+ [A-Z]/.test(s) || /^(Old|Dr) /.test(s) ? s : lcFirst(s));   // "Old Barnacle", "Wilson's storm petrel"
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// =============================================================================================
// 1. The photo score (pure: node tests call it)
// =============================================================================================
/** birding.js sets adjust(best, camera): it may change best.score (stars, total, words) before the picture is kept and paid for. */
export const PHOTO_HOOKS = { adjust: null, extra: null, name: null, scene: null, sceneName: null };   // extra(consider) and name(key): landlife.js offers its land animals ('land:<id>') to the camera
// scene() -> { key, name, score } and sceneName(key): photocam.js, the landscape a picture with no animal in it is of ('scene:<place>')
/**
 * Score one picture of one animal.
 *   s = { cx, cy: where its centre is in the frame (-1..1 each way, 0 the middle), size: its height as a share of the frame
 *         height, cut: the share of it outside the frame (0..1), dist: m, length: its length m, under: the camera is under
 *         water, behaviour: a WILD.behaviour key, rarity: 'common' | 'uncommon' | 'rare' | 'legendary' }
 * Returns { framing, distance, behaviour, rarity (each 0..1), total 0..100, stars 1..5, words } (words: what was good or not).
 */
export function scorePhoto(s) {
  const S = WILD.score, words = [];
  // framing: the animal on the centre or on a third, filling a good share of the frame, none of it cut off
  const cx = Math.abs(s.cx ?? 0), cy = Math.abs(s.cy ?? 0);
  const centre = 1 - clamp(Math.hypot(cx, cy) / 0.75, 0, 1);
  const third = 1 - clamp(Math.hypot(cx - 1 / 3, cy - 1 / 3) / 0.35, 0, 1) * 1;   // (|x|, |y|) near (1/3, 1/3): a third
  const place = Math.max(centre, Math.min(1, Math.max(third, 1 - clamp(Math.hypot(cx - 1 / 3, cy) / 0.3, 0, 1)) * 0.95));
  const size = Math.max(0, s.size ?? 0), [f0, f1] = S.fill;
  const fill = size < f0 ? size / f0 : size <= f1 ? 1 : Math.max(0, 1 - (size - f1) / f1);
  const cut = clamp(s.cut ?? 0, 0, 1);
  const framing = clamp(place * 0.45 + fill * 0.55 - cut * 1.2, 0, 1);
  if (cut > 0.25) words.push('part of it is out of the frame'); else if (fill < 0.4) words.push('small in the frame'); else if (framing > 0.75) words.push('well framed');
  // distance: close for its size, and never past the clear water
  const len = Math.max(0.05, s.length ?? 1), r = (s.dist ?? 10) / len, reach = s.under ? WILD.camera.reachWater : WILD.camera.reachAir;
  let distance = r < 1 ? 0.6 + 0.4 * r : r <= 8 ? 1 : Math.max(0, 1 - (r - 8) / 30);
  if (s.dist > reach * 0.6) distance *= Math.max(0, 1 - (s.dist - reach * 0.6) / (reach * 0.4));   // the water or the haze takes it
  distance = clamp(distance, 0, 1);
  if (distance > 0.85) words.push('close enough'); else if (distance < 0.4) words.push('too far off');
  const behaviour = WILD.behaviour[s.behaviour] ?? WILD.behaviour.swimming;
  if (behaviour >= 0.75) words.push(BEHAVIOUR_WORD[s.behaviour] || 'caught in the act');
  const rarity = WILD.rarity[s.rarity] ?? WILD.rarity.common;
  const w = S.weights;
  const total = Math.round(100 * clamp(w.framing * framing + w.distance * distance + w.behaviour * behaviour + w.rarity * rarity, 0, 1));
  let stars = 1; for (const k of S.stars) if (total >= k) stars++;
  return { framing, distance, behaviour, rarity, total, stars, words };
}
const BEHAVIOUR_WORD = { leaping: 'caught in the air', diving: 'caught as it dived', hunting: 'caught hunting', hovering: 'hanging in the wind',
  school: 'the whole school in it', landing: 'coming in to land' };

/** What a seen animal is doing, for the score. */
export function behaviourOf({ family = '', speed = 0, cruise = 1, y = -2, schoolN = 0, birdState = '' } = {}) {
  if (birdState) {
    if (/^(dive|stoop)$/.test(birdState)) return 'diving';
    if (birdState === 'hover') return 'hovering';
    if (/^(alight|land|runup|takeoff)$/.test(birdState)) return 'landing';
    if (/^(fly|lineup|up)$/.test(birdState)) return 'flying';
    return 'perched';
  }
  if (y > 0.15 && family !== 'turtle') return 'leaping';
  if (schoolN >= 4) return 'school';
  if (speed > cruise * 1.6) return 'fast';
  if (speed < cruise * 0.15) return 'resting';
  return 'swimming';
}

/** Coins for a picture: the record fee for a first picture of the animal (or a better one: the difference). */
export function photoPay(stars, rarity, prot, bestBefore = 0) {
  const P = WILD.pay, k = (P.rarityMult[rarity] ?? 1) * (prot ? P.protectedMult : 1);
  const now = Math.round((P.first[stars] ?? 0) * k), was = Math.round((P.first[bestBefore] ?? 0) * k);
  return Math.max(0, now - was);
}

// =============================================================================================
// 2. Dr Quayle's requests: the photograph lines of the "Research:" field in docs/drafts/species-uses-1.md and -2.md
// =============================================================================================
export const RESEARCH = [
  ['almaco', 'Photograph the high front edge of the second back fin.'],
  ['atlbigeye', 'Photograph the lower jaw and eye in a clear side view.'],
  ['atlanticbluetang', 'Photograph juveniles and adults to record how the colour changes with size.'],
  ['atlbonito', 'Photograph the slanting stripes before they fade.'],
  ['jackmackerel', 'Photograph the hard scales along the rear part of the side.'],
  ['needlefish', 'Photograph the full jaws and note whether the fish was feeding near the surface.'],
  ['porcupinefish', 'Photograph its spine pattern while it is in its usual shape.'],
  ['banggai', 'Photograph a brooding male from the side to record the shape of his mouth.'],
  ['bayscallop', 'Photograph the blue eyes along the open shell margin.'],
  ['blackperch', 'Photograph the lip colour and note the depth of the kelp bed.'],
  ['blackfin', 'Photograph the bronze stripe and dusky finlets before their colour fades.'],
  ['blacktip', 'Photograph the first back fin and record whether the fish was over sand or coral.'],
  ['soldierfish', 'Photograph the upper edge of the back fin and note whether the fish was in shelter or out feeding.'],
  ['bluemussel', 'Photograph the attachment threads and note what surface the mussels have grown on.'],
  ['bluerockfish', 'Photograph the head bars and record how far the school held above the bottom.'],
  ['bluerunner', 'Photograph the hard scales near the tail and note whether the school was around a mooring or over a reef.'],
  ['greenchromis', 'Photograph the school\'s spacing above the coral before it retreats into the branches.'],
  ['blueheadwrasse', 'Photograph fish of different sizes to compare their colour patterns.'],
  ['cornetfish', 'Photograph the snout and tail filament with the fish at full length.'],
  ['ribbontail', 'Photograph the blue lines on the tail and record the kind of shelter it uses.'],
  ['calicobass', 'Photograph the pale side blotches and record how close the fish held to the kelp.'],
  ['caribreef', 'Photograph the first back fin in profile and record where the shark was relative to the reef slope.'],
  ['checkeredpuffer', 'Photograph the back markings while the fish is relaxed and uninflated.'],
  ['clownfish', 'Photograph the fish and its host anemone together to record which host it uses.'],
  ['cuttlefish', 'Photograph the skin pattern against different kinds of seabed.'],
  ['octopus', 'Photograph the den entrance and record which shells or stones the animal moves.'],
  ['commonsole', 'Photograph the roughness and colour of the upper side against the bottom where it was caught.'],
  ['thresher', 'Photograph the whole tail and record how it was used near the bait school.'],
  ['copperrockfish', 'Photograph the pale stripe towards the tail and record the depth of the crevice.'],
  ['coraltrout', 'Photograph the cheek spots and record the depth and reef where the fish was taken.'],
  ['cownose', 'Photograph the notch at the front of the head and record how the group is travelling.'],
  ['seacucumber', 'Photograph the feeding tentacles and record whether it was on sand, rubble or seagrass.'],
  ['frenchangel', 'Photograph a young fish and an adult to show where the yellow bands become scale edges.'],
  ['escolar', 'Photograph the finlets and record the depth and time at which the fish came to the line.'],
  ['flashlightfish', 'Film the light under the eye appearing and disappearing as the fish swims.'],
  ['flyingfish', 'Photograph the tail at take-off to see how it pushes the fish clear of the water.'],
  ['foureyebutterfly', 'Photograph the tail eyespot and the band across the true eye in the same side view.'],
  ['foxface', 'Photograph the head pattern and record what kind of algal growth the fish was grazing.'],
  ['garibaldi', 'Photograph a nest from a distance and note when the guarding fish returns after a patrol.'],
  ['guitarfish', 'Photograph the head and tail in one view and record the sort of bottom it was using.'],
  ['giantmoray', 'Photograph the gill opening while the eel is resting at the mouth of its den.'],
  ['giantseabass', 'Photograph the spot pattern and record the fish\'s length without lifting it aboard.'],
  ['goliath', 'Photograph the fish beside its wreck or ledge and record the depth of the shelter.'],
  ['greatwhite', 'Photograph the back fin from the boat so its outline can be compared with earlier sightings.'],
  ['greenmoray', 'Photograph the colour and record when it leaves its shelter to hunt.'],
  ['guineafowlpuffer', 'Photograph spotted and yellow fish in profile to compare their colour forms.'],
  ['gulfpipefish', 'Photograph the body rings and record the type of grass where the fish holds.'],
  ['halfmoon', 'Photograph the mark near the gill cover and note whether the fish was grazing or schooling.'],
  ['ghostpipefish', 'Photograph the animal beside the feather star or coral it resembles.'],
  ['hornshark', 'Photograph the eye ridges and note which ledges it uses by day.'],
  ['humboldt', 'Film the changes between pale and red as several squid move past the camera.'],
  ['blueparrot', 'Photograph both the forehead and the beak, with the length recorded if known.'],
  ['lizardfish', 'Photograph the spread of the jaw and record the sediment where the fish was waiting.'],
  ['kingmackerel', 'Photograph the sharp drop in the line along the side and record where the fish was feeding.'],
  ['leopardshark', 'Photograph the saddles and record whether the shark was feeding over sand or mud.'],
  ['littletunny', 'Photograph the spots below the side fin and record the baitfish it was chasing.'],
  ['longhorncowfish', 'Photograph the horns and record how it uncovers food in the sand.'],
  ['squirrelfish', 'Photograph the projecting jaw and note whether the fish was under a ledge or out feeding.'],
  ['longnosehawk', 'Photograph the fish on its perch to show what sort of branches it uses.'],
  ['lancetfish', 'Photograph the raised back fin and record the depth of the line.'],
  ['slipperlobster', 'Photograph the flat antennae and note when the lobster left its ledge.'],
  ['muttonsnapper', 'Photograph the blue cheek lines and record whether the fish was over reef or sand.'],
  ['nassaugrouper', 'Photograph the tail-base patch and record the depth and position of the reef shelter.'],
  ['searobin', 'Photograph the free fin rays as the fish walks on the bottom.'],
  ['stargazer', 'Photograph the eyes and mouth against undisturbed sand.'],
  ['mola', 'Photograph the rear edge of the body and note whether it was basking or swimming upright.'],
  ['opaleye', 'Photograph the eye colour and note what sort of algae the fish was grazing.'],
  ['batfish', 'Film a juvenile drifting beside floating leaves and note when it begins to steer.'],
  ['flyinggurnard', 'Photograph the free front rays and the spread side fins in the same frame.'],
  ['paintedcrayfish', 'Photograph the leg bands and record shell length and the depth of the shelter.'],
  ['electricray', 'Photograph the outline of the disc and note the type of bottom it was resting on.'],
  ['pacificoyster', 'Photograph the cupped lower shell and record what it grew on.'],
  ['frogfish', 'Film how it moves the lure while the rest of the body stays still.'],
  ['reef-parrotfish', 'Photograph the beak and record what it was biting from the reef.'],
  ['peacockflounder', 'Photograph the blue rings against pale sand and darker rubble to compare its colour changes.'],
  ['graysby', 'Photograph the spots along the base of the back fin and note the depth of the reef.'],
  ['pinfish', 'Photograph the dark shoulder spot and note the kind of seagrass at the catch site.'],
  ['pollack', 'Photograph the bend in the side line and record how high the fish was above the wreck.'],
  ['pineapplecucumber', 'Photograph the pointed projections and record the bottom type without lifting the animal.'],
  ['reef-puffer', 'Photograph the teeth and body shape while the fish is relaxed and uninflated.'],
  ['queenangel', 'Photograph the forehead ring and record which sponges the fish feeds on.'],
  ['queentrigger', 'Film the fish blowing sand away or turning over an urchin.'],
  ['rainbowrunner', 'Photograph the yellow and blue stripes and record what the school gathered around.'],
  ['shrimpfish', 'Photograph a group of striped razorfish with the seabed in view to record their head-down posture.'],
  ['redlipblenny', 'Photograph its mouth before and after it scrapes an algal patch.'],
  ['rockbeauty', 'Photograph the yellow face and the edge of the dark saddle, and record what it was picking from the reef.'],
  ['bluetang', 'Photograph the side marking and record which coral branches the group uses for cover.'],
  ['remora', 'Photograph the ridges in the head disc and note what the fish was attached to.'],
  ['ribboneel', 'Photograph the nostrils and record colour alongside body length where possible.'],
  ['royalgramma', 'Photograph the fish beneath the ledge to record how it holds its body against the rock.'],
  ['sandtiger', 'Photograph the teeth from a distance and note whether the shark was resting alone or in a group.'],
  ['sergeantmajor', 'Photograph a guarding male and egg patch to record how his colour changes at the nest.'],
  ['sheepshead', 'Photograph the front teeth and record which shellfish or barnacles the fish was feeding on.'],
  ['spearfish', 'Photograph the short bill in profile and measure it against the length of the head.'],
  ['skipjack', 'Photograph the stripes beneath the side and record what the school was chasing.'],
  ['seamoth', 'Film the small pelvic fins against the sand to show how the fish walks.'],
  ['snowflakemoray', 'Photograph the jaw and record whether it was searching for crabs or resting in its hole.'],
  ['southernflounder', 'Photograph the upper side and record whether the fish was buried in sand or mud.'],
  ['stingray', 'Photograph the shape of the disc and record where it disturbed the sand while feeding.'],
  ['eagleray', 'Photograph the spot pattern and note whether the ray was feeding or travelling.'],
  ['moray', 'Photograph the pattern on the cheek and record what sort of crevice it shelters in.'],
  ['ratfish', 'Photograph the spine and spot pattern from alongside without bringing it aboard.'],
  ['scorpionfish', 'Photograph the eye and outline against the rock to show how the fish blends in.'],
  ['seatrout', 'Photograph the spots on the tail and record the depth of the grass bed.'],
  ['trunkfish', 'Photograph the fish as it blows sand aside to uncover prey.'],
  ['reef-stingray', 'Photograph the disc and track left in the sand to show how it fed.'],
  ['stoplightparrot', 'Photograph the tail-base patch and record where it was grazing.'],
  ['stripedmarlin', 'Photograph the side bars before they fade and record the bait school it was following.'],
  ['swordfish', 'Photograph the bill from an angle that shows its width and record the depth of the encounter.'],
  ['wobbegong', 'Photograph the branching fringe and record the sort of shelter it was using.'],
  ['thornback', 'Photograph the rows of thorns and record disc width and bottom type.'],
  ['tigershark', 'Photograph the side markings from the boat and record the depth and habitat of the sighting.'],
  ['trumpetfish', 'Photograph it beside a sea fan or larger fish to show how it uses cover while hunting.'],
  ['vermilionrockfish', 'Photograph the grey mottling and record the depth and shape of the rocky ledge.'],
  ['wahoo', 'Photograph the narrow bars before they fade and note the prey around the bank.'],
  ['whitetip', 'Photograph the pale fin tips and record how many sharks share a daytime shelter.'],
  ['reef-boxfish', 'Photograph fish of different sizes to record how the black spots change with age.'],
  ['yellowgoatfish', 'Photograph the barbels sweeping the bottom and note where the sand gives way to grass.'],
  ['yelloweye', 'Photograph the eye and record the depth and type of reef at capture.'],
  ['mojarra', 'Photograph the mouth extended over the sand and record the tide when it fed.'],
  ['yellowfin', 'Photograph the yellow fins and record length and whether the school was feeding at the surface.'],
  ['yellowtail', 'Photograph the stripe running into the tail and note how far the school held above the bottom.'],
].filter(([id]) => !!speciesById(id));
/** The animals the scientist always wants on file (no draft line: these are the protected animals COOKING-TRADE.md names). */
export const RESEARCH_EXTRA = [
  ['turtle', 'Photograph the scutes on the shell from above so this turtle can be told from others.'],
  ['dolphin', 'Photograph the back fin from the side: its nicks tell one dolphin from another.'],
  ['humpback', 'Photograph the underside of the tail as it lifts to dive: the black and white pattern is different on every whale.'],
  ['manta', 'Photograph the spots on the belly: each manta has its own.'],
  ['whaleshark', 'Photograph the spots behind the gills, from the side.'],
  ['seal', 'Photograph the mottled coat from a distance: the spots differ from seal to seal.'],
].filter(([id]) => !!speciesById(id));
const REQUESTS = [...RESEARCH_EXTRA, ...RESEARCH].map(([s, text]) => ({ id: 'q-' + s, s, text }));

// =============================================================================================
// 3. Rescues (docs/drafts/phase6-animals-fishing.md sections A and B)
// =============================================================================================
// where: 'sea' open water (2 m deep or more), 'near' water close to a shore, 'shore' the beach at the waterline, 'pool' the
// shallows. help: 'free' (E frees it on the spot), 'carry' (E frees it and lifts it into the carrying box: take it to the
// care pen), 'carer' (fetch the island's carer from the pen first). pen: it goes to the care pen afterwards.
export const RESCUES = [
  { id: 'turtle', species: 'turtle', name: 'Sea turtle', where: 'sea', warm: true, help: 'free', tangle: 'net',
    problem: 'A loose panel of net trails from a front flipper.', how: 'Cut the net away and gather the loose mesh into the boat.',
    act: 'E cut the net away', doing: 'You cut the net away and gather the loose mesh into the boat.',
    note: 'It took a breath beside the boat and went off over the reef.' },
  // cold: a cold-water animal, only found in trouble near the cold kelp water round Stillwater Rock (Phase 9: the home sea is
  // Caribbean; seals and sea lions live only in the cold kelp zone). spawnRescue('seal') by name still places it anywhere.
  { id: 'seal', species: 'seal', name: 'Young seal', where: 'shore', cold: true, help: 'carer', pen: true, tangle: 'strap',
    problem: 'A loop of packing strap is caught around its neck.', how: 'Bring the island\'s carer to the beach to remove the strap and check the wound.',
    act: 'E ask the carer to take the strap off', doing: 'The carer gets the strap off and checks the wound. The seal goes to the care pen.',   // (the seal pen on Stillwater Rock: STATIONS)
    note: 'The carer got the strap off. I carried home the bit that had caused all the trouble.' },
  { id: 'pelican', bird: 'pelican', name: 'Pelican', where: 'near', help: 'carry', pen: true, tangle: 'hook',
    problem: 'Fishing line hangs from a hook in the edge of its bill.', how: 'Take it to the care pen so the carer can remove the hook.',
    act: 'E lift the pelican into the carrying box', doing: 'You wrap the pelican in a coat and lift it into the carrying box.',
    note: 'There was more line than bird showing when I first saw it.' },
  { id: 'ray', species: 'stingray', name: 'Ray', where: 'pool', help: 'free', tangle: 'none',
    problem: 'A falling tide has left it in a shallow pool with no way back across the sand.', how: 'Guide it through a shallow runnel into deeper water.',
    act: 'E guide the ray to the runnel', doing: 'You scrape the runnel a little deeper and walk the ray along it.',
    note: 'It waited in the runnel a moment, then went out with the wash.' },
  { id: 'cormorant', bird: 'cormorant', name: 'Cormorant', where: 'near', help: 'carry', pen: true, tangle: 'oil',
    problem: 'Dark oil mats the feathers along its breast.', how: 'Bring it to the care pen for cleaning and recovery.',
    act: 'E lift the cormorant into the carrying box', doing: 'You lift the cormorant into the carrying box. It hardly struggles.',
    note: 'I found it low in the water beside the old landing.' },
  { id: 'gull', bird: 'gull', name: 'Young gull', where: 'shore', help: 'carry', pen: true, tangle: 'line',
    problem: 'A length of fishing line has bound its feet together.', how: 'Cut the line away and bring it to the care pen to rest its sore feet.',
    act: 'E cut the line and lift the gull', doing: 'You cut the line away and lift the gull into the carrying box.',
    note: 'It could stand once the line was off, though it favoured one foot.' },
  { id: 'hermit', critter: 'hermit', name: 'Hermit crab', where: 'shore', help: 'free', tangle: 'basket',
    problem: 'Its borrowed shell is wedged in the wire of a broken bait basket.', how: 'Bend the wire clear and set the basket on deck.',
    act: 'E bend the wire clear', doing: 'You bend the wire clear and take the basket to put on deck.',
    note: 'The shell went off across the sand as soon as the wire let go.' },
  { id: 'octopus', species: 'octopus', name: 'Octopus', where: 'sea', shallow: true, help: 'free', tangle: 'trap',
    problem: 'It is shut inside a discarded fish trap with a bent entrance.', how: 'Open the trap door and wait for it to leave.',
    act: 'E open the trap door', doing: 'You open the trap door and wait.',
    note: 'It went under a stone and turned the same brown as the rock.' },
  { id: 'dolphin', species: 'dolphin', name: 'Young dolphin', where: 'sea', help: 'carer', tangle: 'rope',
    problem: 'A pot rope trails from its tail, and the pot is wedged below the boat.', how: 'Bring the island\'s carer out to cut the rope away, then haul the pot aboard.',
    act: 'E ask the carer to cut the rope', doing: 'The carer cuts the rope away. You haul the pot aboard.',
    note: 'It swam clear and surfaced beside the others. The pot came home empty.' },
  { id: 'seastar', species: 'cushionstar', name: 'Sea star', where: 'pool', help: 'free', tangle: 'stone',
    problem: 'A loose stone has pinned the tip of an arm in a tide pool.', how: 'Lift the stone clear and leave the sea star in the pool.',
    act: 'E lift the stone clear', doing: 'You lift the stone clear.',
    note: 'The arm came free. By the time I left, it had moved into the shade.' },
  { id: 'heron', bird: 'heron', name: 'Young heron', where: 'shore', help: 'carry', pen: true, tangle: 'boards',
    problem: 'Its foot is caught between two loose boards on an old jetty.', how: 'Lift the loose board and bring it to the care pen to rest its leg.',
    act: 'E lift the board and the heron', doing: 'You lift the loose board and set the heron in the carrying box.',
    note: 'It stood in the carrying box all the way home, leaning against the side.' },
].filter((R) => (R.species ? !!speciesById(R.species) : R.bird ? !!BIRD_BY_ID[R.bird] : true));
export const RESCUE_BY_ID = Object.fromEntries(RESCUES.map((R) => [R.id, R]));
/** The rescues that can turn up at (x, z) on their own: cold-water animals only in the cold kelp water. */
export function rescuesFor(x, z) { const cold = zoneAt(x, z).kind === 'kelp', warm = warmWater(); return RESCUES.filter((K) => (!K.cold || cold) && (!K.warm || warm)); }   // Phase 14: a turtle in a net is warm-water trouble: none in the cold north
/** The two pens and their carers: 'home', the care pen on Driftwood Key; 'kelp' (Phase 9), the seal pen on Stillwater Rock. */
export const STATIONS = {
  home: { place: 'carepen', pen: 'care pen', where: 'the care pen on Driftwood Key' },
  kelp: { place: 'sealpen', pen: 'seal pen', where: 'the seal pen on Stillwater Rock' },
};
/**
 * Whose carer and pen an animal in trouble needs: a cold-water one in the cold kelp water goes to the seal pen on Stillwater
 * Rock, everything else (and a seal an older save left somewhere warm) to Driftwood Key. A: where it is ({ x, z }), or null.
 */
export function stationOf(K, A = null) { return K && K.cold && (!A || zoneAt(A.x, A.z).kind === 'kelp') ? 'kelp' : 'home'; }
/** Which pen an entry of state.g.wild.res.pen (or the carrying box) belongs to: w 'kelp', else Driftwood Key (older saves have no w). */
export const penOf = (a) => (a && a.w === 'kelp' ? 'kelp' : 'home');

// ---- the seal pen's place (Phase 9): beside the Kelp steps landing on Stillwater Rock
export const KELP_ISLE = ISLANDS.find((I) => I.id === 'kelprock') || null;
const KELP_STEPS = OUTPOST_SITES.find((S) => S.id === 'kelp-steps') || null;
/**
 * The seal pen's place with the ground function g(x, z) (world.groundAt). Pure and deterministic. It stands on flat dry ground
 * a few metres in from the shore, along the shore from the Kelp steps landing (the same outposts.findSite search the outpost
 * makes, passed as site or found here) and clear of the landing's jetty root, hut, stall, store, smokehouse and beacon (they
 * may be built later). Without a landing it looks round the whole island. Returns { x, z, y, face, r } (face: the bearing out
 * to sea, 0 = +z) or null when no place passes.
 */
export function sealPenSpot(g, site, avoid = null) {
  const I = KELP_ISLE, P = WILD.sealPen; if (!I) return null;
  if (site === undefined) site = KELP_STEPS ? findSite(g, I, KELP_STEPS) : null;
  const keep = site ? [site, site.hut, site.stall, site.store, site.smoke, site.beacon].filter((q) => q && Number.isFinite(q.x)) : [];
  const ring = []; for (let k = 0; k < 8; k++) ring.push([Math.sin(k / 8 * TAU) * P.flatR, Math.cos(k / 8 * TAU) * P.flatR]);
  let best = null, bs = Infinity;
  // the bearing to the nearest water within P.toSea m (the pen opens that way, the seal goes down to it), or null
  const seaward = (x, z) => { for (let r = 2; r <= P.toSea; r += 2) for (let k = 0; k < 16; k++) { const a = k / 16 * TAU; if (g(x + Math.sin(a) * r, z + Math.cos(a) * r) < 0) return a; } return null; };
  const consider = (x, z, cost) => {
    const h = g(x, z); if (h < P.ground[0] || h > P.ground[1]) return;
    if (!keep.every((q) => Math.hypot(x - q.x, z - q.z) >= P.clear)) return;
    let lo = h, hi = h; for (const [px, pz] of ring) { const y = g(x + px, z + pz); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    const slope = (hi - lo) / (2 * P.flatR); if (lo < P.ground[0] - 0.25 || slope > P.maxSlope) return;
    const sc = slope * P.slopeCost + cost; if (sc >= bs) return;
    const face = seaward(x, z); if (face === null || (avoid && avoid(x, z, face))) return;
    bs = sc; best = { x, z, y: h, face, r: P.r };
  };
  // Stillwater Rock is steep granite: the flat low shelves are few, so look over the ground round the landing, nearest best
  if (site) for (let dx = -P.near; dx <= P.near; dx += P.step) for (let dz = -P.near; dz <= P.near; dz += P.step) {
    const d = Math.hypot(dx, dz); if (d <= P.near) consider(site.x + dx, site.z + dz, d * P.perM);
  }
  if (!best) for (let dx = -I.r * 1.4; dx <= I.r * 1.4; dx += P.step * 2) for (let dz = -I.r * 1.4; dz <= I.r * 1.4; dz += P.step * 2) consider(I.x + dx, I.z + dz, 10 + (site ? Math.hypot(I.x + dx - site.x, I.z + dz - site.z) * P.perM : 0));   // no landing, or nothing near it: nearest still best
  return best;
}
/** The ground the seal pen (x, z, facing face) covers: [the ring, the carer's shed], each { x, z, r } (sealPenGeo's layout). */
export function sealPenCircles(x, z, face) {
  const c = Math.cos(face), sn = Math.sin(face), [hx, hz, hr] = WILD.sealPen.shed;
  return [{ x, z, r: WILD.sealPen.r }, { x: x + hx * c + hz * sn, z: z - hx * sn + hz * c, r: hr }];
}
/** avoid(x, z, face) for sealPenSpot from world.obstaclesNear: true when one of the island's props (a seal on its ledge, a
 *  boulder, a rock pool's rim) stands in the ring or the shed. The props are only there once Stillwater Rock has loaded. */
export const sealPenAvoid = (obstaclesNear) => (x, z, face) => {
  for (const q of sealPenCircles(x, z, face)) {
    const L = obstaclesNear(q.x, q.z, q.r + 5) || []; for (let i = 0; i < L.length; i++) { const o = L[i]; if (Math.hypot(o.x - q.x, o.z - q.z) < q.r + (o.r || 0)) return true; }
  }
  return false;
};
// A turtle in a net is sometimes hurt as well: then it goes to the pen like the others (it has care pen lines too).
const TURTLE_HURT = { act: 'E cut the net away and lift it aboard', doing: 'You cut the net away. The flipper is raw where it rubbed, so you lift the turtle aboard for the care pen.',
  note: 'The net had rubbed the flipper raw. I brought it home to the carer.' };

/** Section B: [on arrival, a few days later, ready to go, release] for each animal that goes to the pen. */
export const CARE_LINES = {
  seal: ['The strap is off. It sleeps with its nose towards the water.', 'The mark around the neck is healing. It takes fish readily.',
    'It swims cleanly and hauls itself out without trouble.', 'It went down the beach on its belly and slipped in with the next wave.'],
  pelican: ['The hook is out. It\'s resting with its bill tucked back.', 'It swallowed a small fish this morning.',
    'The bill has healed, and it can catch fish for itself again.', 'It swam out past the landing before it bothered to fly.'],
  cormorant: ['The breast feathers are matted. It\'s resting on a dry perch.', 'The oil is off. It spends much of the morning preening.',
    'The feathers lie smooth again, and the bird dives and feeds well.', 'It dived just past the steps and came up farther out than I expected.'],
  gull: ['The line is off. It keeps its sore foot tucked up.', 'It walks across the pen now and puts both feet down.',
    'It lands evenly and flies the length of the pen.', 'It made a turn over the roof and carried on towards the quay.'],
  heron: ['The foot is free. It stands in the quiet corner.', 'It takes a few steps before it stops to rest.',
    'It walks without limping and can strike at fish in the shallows.', 'It flew to the far bank and stood there until we left.'],
  turtle: ['The net is off. The flipper has a raw patch where it rubbed.', 'The patch is closing. The turtle is using the flipper more.',
    'It swims evenly and dives without favouring either side.', 'It rested in the shallows, then took itself out past the grass.'],
};

/** Game time as a day number with a fraction (day 3 at noon = 3.5). */
export const dayNow = (g) => (g.day | 0) + (g.time || 0) / DAY_SECONDS;
/** Where an animal in the pen is: stage 0 just arrived, 1 a few days later (40% of its stay), 2 ready to go. */
export function careStage(a, now) {
  const days = a.days || WILD.care.days[a.k] || 3, f = (now - a.in) / days;
  return f >= 1 ? 2 : f >= 0.4 ? 1 : 0;
}
/** The care note for an animal in the pen now. */
export function careNote(a, now) { const L = CARE_LINES[a.k]; return L ? L[careStage(a, now)] : ''; }
/** Days (with a fraction) until it is ready, 0 when it is. */
export function careLeft(a, now) { const days = a.days || WILD.care.days[a.k] || 3; return Math.max(0, a.in + days - now); }

/** Add a rescue to the log (newest last), keep at most 80 entries and the count per animal. Returns the entry. */
export function logRescue(D, e) {
  const R = D.res, entry = { k: e.k, d: e.d | 0, o: e.o, n: e.n || '' };
  if (e.r) entry.r = e.r | 0;
  if (e.rel) entry.rel = e.rel;
  if (e.w === 'kelp') entry.w = 'kelp';   // Phase 9: into the seal pen on Stillwater Rock
  R.log.push(entry); while (R.log.length > 80) R.log.shift();
  if (e.o !== 'released') R.n[e.k] = (R.n[e.k] | 0) + 1;
  return entry;
}

// =============================================================================================
// 4. The aquarium (the "Release: Aquarium" fish of docs/drafts/fishing-behaviour-3.md, minus the Banggai cardinalfish and the
//    garibaldi, which the drafts release after a photograph because there is no hatchery)
// =============================================================================================
export const AQUARIUM_SPECIES = ['atlanticbluetang', 'archerfish', 'blacksmith', 'greenchromis', 'blueheadwrasse', 'cleanerwrasse', 'checkeredpuffer',
  'clownfish', 'frenchangel', 'flashlightfish', 'foureyebutterfly', 'giantkelpfish', 'glassysweeper', 'gulfpipefish', 'seahorse', 'longhorncowfish',
  'longnosehawk', 'mandarinfish', 'neongoby', 'batfish', 'frogfish', 'powderbluetang', 'glassfish', 'queenangel', 'raccoonbutterfly', 'shrimpfish',
  'redlipblenny', 'rockbeauty', 'bluetang', 'royalgramma', 'senorita', 'sergeantmajor', 'snowflakemoray', 'trunkfish', 'reef-boxfish', 'yellowtang']
  .filter((id) => !!speciesById(id));
const AQ_SET = new Set(AQUARIUM_SPECIES);
/** Section C: [who, line, what must be in the tank: species ids (any one), or { school: n } for n of one kind]. */
export const VISITOR_LINES = [
  ['Child', 'The octopus went pale when it left the rock.', ['octopus']],
  ['Old fisher', 'The ray\'s settled. You can still see its eyes above the sand.', ['stingray']],
  ['Passing sailor', 'The whole school turned together. I was watching for the first one.', { school: 5 }],
  ['Child', 'The seahorse has its tail round the grass again.', ['seahorse']],
  ['Old fisher', 'That flatfish has covered its back. Watch the eyes.', ['peacockflounder']],
  ['Passing sailor', 'The little wrasse is picking something off that large fish.', ['cleanerwrasse']],
  ['Child', 'The little orange fish went right back into the anemone.', ['clownfish']],
  ['Old fisher', 'That parrotfish makes a fair scrape when it bites the rock.', ['stoplightparrot', 'reef-parrotfish']],
  ['Passing sailor', 'The squid\'s fins are moving all the way along.', ['reefsquid']],
  ['Child', 'The crab picked up a shell, then put it down again.', ['bluecrab']],
  ['Old fisher', 'The moray\'s moving water over its gills. Watch the jaw.', ['snowflakemoray']],
  ['Passing sailor', 'You can see the mullet\'s mouth go down into the sand.', ['stripedmullet']],
  ['Child', 'The scallop shut its shell and swam right off.', ['bayscallop']],
  ['Old fisher', 'See the sand puff up. That goatfish has found something.', ['yellowgoatfish']],
  ['Passing sailor', 'The garden eels go down when my shadow crosses the glass.', ['gardeneel']],
];
/** Whether a caught item can go in the tank now: an aquarium fish, not speared, caught within liveHours. */
export function isLive(item, g) {
  if (!item || item.loot || !AQ_SET.has(item.speciesId) || item.method === 'spear' || item.method === 'found') return false;
  const age = ((g.day | 0) - (item.caughtDay | 0)) * 24 + ((g.time || 0) - (item.caughtTime || 0)) / DAY_SECONDS * 24;
  return age <= WILD.aquarium.liveHours;
}
/** Visitors a day for the fish in the tank ([{ s: speciesId }, ...]). */
export function visitorsPerDay(fish) {
  if (!fish || !fish.length) return 0;
  const A = WILD.aquarium, kinds = new Set(fish.map((f) => f.s)).size;
  return Math.min(A.maxVisitors, Math.round(A.baseVisitors + A.perSpecies * kinds + A.perFish * fish.length));
}
/** The lines visitors can say about this tank (an array of [who, line]). */
export function visitorLinesFor(fish) {
  const count = {}; for (const f of fish || []) count[f.s] = (count[f.s] | 0) + 1;
  const most = Math.max(0, ...Object.values(count));
  return VISITOR_LINES.filter(([, , need]) => (Array.isArray(need) ? need.some((s) => count[s] > 0) : most >= need.school)).map(([w, l]) => [w, l]);
}

// =============================================================================================
// The saved record
// =============================================================================================
/** A valid state.g.wild from anything (an old save has none). Changes and returns g.wild. */
export function wildData(g) {
  let D = g.wild; if (!D || typeof D !== 'object' || Array.isArray(D)) D = g.wild = {};
  D.cam = D.cam ? 1 : 0;
  if (!D.ph || typeof D.ph !== 'object' || Array.isArray(D.ph)) D.ph = {};         // photo key -> [best score, stars, day, pictures taken]
  D.paid = Number.isFinite(D.paid) ? D.paid : 0;                                     // coins earned from pictures and rescues
  if (!D.rq || typeof D.rq !== 'object') D.rq = {};
  if (!Array.isArray(D.rq.open)) D.rq.open = []; if (!Array.isArray(D.rq.done)) D.rq.done = [];
  D.rq.open = D.rq.open.filter((id) => REQUESTS.some((q) => q.id === id)); D.rq.done = D.rq.done.filter((id) => typeof id === 'string');
  let R = D.res; if (!R || typeof R !== 'object') R = D.res = {};
  if (R.active && !(R.active && RESCUE_BY_ID[R.active.k] && Number.isFinite(R.active.x) && Number.isFinite(R.active.z))) R.active = null;
  R.active = R.active || null;
  R.carry = Array.isArray(R.carry) ? R.carry.filter((a) => a && RESCUE_BY_ID[a.k]) : [];
  R.carer = R.carer ? 1 : 0;
  R.pen = Array.isArray(R.pen) ? R.pen.filter((a) => a && CARE_LINES[a.k] && Number.isFinite(a.in)) : [];
  for (const a of R.carry) if ('w' in a && a.w !== 'kelp') delete a.w;   // Phase 9: 'kelp' = the seal pen on Stillwater Rock, else Driftwood Key
  for (const a of R.pen) if ('w' in a && a.w !== 'kelp') delete a.w;
  R.log = Array.isArray(R.log) ? R.log.filter((e) => e && RESCUE_BY_ID[e.k]) : [];
  if (!R.n || typeof R.n !== 'object') R.n = {};
  R.next = Number.isFinite(R.next) ? R.next : null;
  let A = D.aq; if (!A || typeof A !== 'object') A = D.aq = {};
  A.built = A.built ? 1 : 0;
  A.fish = Array.isArray(A.fish) ? A.fish.filter((f) => f && AQ_SET.has(f.s)) : [];
  A.tk = Number.isFinite(A.tk) ? clamp(A.tk, 0, WILD.aquarium.takingsCap) : 0;
  A.day = Number.isFinite(A.day) ? A.day : null;
  return D;
}

// =============================================================================================
// Models: the animals in trouble and what they are caught in, and the stand-in pen and tank shed
// =============================================================================================
const _m4 = new THREE.Matrix4();
function birdModel(id) {
  const B = BIRD_BY_ID[id], pal = (B && B.pal) || ['#ddd', '#aaa', '#333', '#e0b040', '#eee', '#777'];
  const sh = (B && B.sh) || {}, s = (sh.s ?? 1) * (id === 'pelican' ? 1.35 : id === 'heron' ? 1.3 : 1);
  const g = new THREE.Group(), mat = (c) => makeToonMaterial({ color: c });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 7), mat(pal[0])); body.scale.set(1, 0.85, 1.6); body.position.y = 0.16; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), mat(pal[4])); head.position.set(0, 0.34 + (id === 'heron' ? 0.25 : 0), 0.22); g.add(head);
  if (id === 'heron') { const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.3, 6), mat(pal[0])); neck.position.set(0, 0.42, 0.2); neck.rotation.x = 0.25; g.add(neck); }
  const bl = id === 'pelican' ? 0.34 : id === 'heron' ? 0.22 : 0.11;
  const bill = new THREE.Mesh(new THREE.ConeGeometry(0.025 + (id === 'pelican' ? 0.02 : 0), bl, 6), mat(pal[3])); bill.rotation.x = Math.PI / 2; bill.position.set(0, head.position.y - 0.02, 0.27 + bl / 2); g.add(bill);
  for (const sd of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.36), mat(pal[1])); w.position.set(sd * 0.15, 0.2, -0.03); w.rotation.z = sd * 0.25; g.add(w);
    if (id === 'heron' || id === 'gull') { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, id === 'heron' ? 0.4 : 0.12, 4), mat(pal[5])); leg.position.set(sd * 0.05, id === 'heron' ? -0.12 : 0.02, 0); g.add(leg); }
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.16), mat(pal[2])); tail.position.set(0, 0.2, -0.28); g.add(tail);
  if (id === 'heron') g.position.y = 0; // stands on its legs
  g.scale.setScalar(s * 1.4);
  return g;
}
function hermitModel() {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.14, 8), makeToonMaterial({ color: '#d9c2a0' })); shell.rotation.x = -Math.PI / 2.4; shell.position.y = 0.06; g.add(shell);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), makeToonMaterial({ color: '#c84a2c' })); body.position.set(0, 0.04, 0.07); g.add(body);
  return g;
}
function speciesModel(id) {
  const sp = speciesById(id) || EXTRA_SPECIES.find((s) => s.id === id); if (!sp) return null;
  const mesh = buildSpeciesMesh(sp, 1); mesh.castShadow = false; mesh.setMatrixAt(0, _m4.identity()); mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}
/** The net, strap, line, trap ... on the animal: one small line or mesh object, sized to the animal (length m). */
function tangleModel(kind, len) {
  const g = new THREE.Group();
  if (kind === 'net' || kind === 'trap' || kind === 'basket') {
    const pts = [], n = 6, w = kind === 'net' ? len * 0.8 : len * 0.7;
    for (let i = 0; i <= n; i++) { const u = i / n - 0.5; pts.push(u * w, 0, -w / 2, u * w, 0, w / 2, -w / 2, 0, u * w, w / 2, 0, u * w); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: kind === 'net' ? '#3f7f6a' : '#8a8478' }));
    if (kind === 'net') { lines.position.set(len * 0.25, 0.05, len * 0.1); lines.rotation.set(0.3, 0.4, 0.5); }
    else { lines.position.y = w * 0.25; const top = lines.clone(); top.position.y = w * 0.75; g.add(top); }
    g.add(lines);
  } else if (kind === 'strap' || kind === 'line' || kind === 'rope' || kind === 'hook') {
    const col = kind === 'strap' ? '#e8e2d0' : kind === 'rope' ? '#9a8455' : '#d8e8ee';
    const r = kind === 'strap' ? len * 0.13 : kind === 'rope' ? len * 0.06 : len * 0.08;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, kind === 'strap' ? 0.012 : 0.006, 5, 14), makeToonMaterial({ color: col }));
    ring.position.set(0, kind === 'line' ? 0.03 : len * 0.06, kind === 'rope' ? -len * 0.42 : kind === 'hook' ? len * 0.42 : len * 0.32); g.add(ring);
    if (kind === 'rope') { const pot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.5), makeToonMaterial({ color: '#6b5a3a' })); pot.position.set(0.8, -1.6, -len * 0.9); g.add(pot); }
  } else if (kind === 'stone' || kind === 'boards') {
    const m = kind === 'stone' ? new THREE.Mesh(new THREE.DodecahedronGeometry(0.12, 0), makeToonMaterial({ color: '#7d786e' }))
      : new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.22), makeToonMaterial({ color: '#8a6a44' }));
    m.position.set(kind === 'stone' ? len * 0.35 : 0, 0.05, 0); g.add(m);
  }
  return g;
}
/**
 * The seal pen's geometry (Phase 9) for spot S (sealPenSpot) on ground g: placed in the world, each part set on the ground under
 * it and sunk a little so nothing floats on the slope. Local +z faces the sea (S.face). About 40 boxes, one draw call.
 */
export function sealPenGeo(S, g) {
  const parts = [], c = Math.cos(S.face), sn = Math.sin(S.face);
  const put = (w, h, d, lx, lz, col, ry = 0, lift = 0) => parts.push([w, h, d, lx, lz, ry, col, lift]);
  const STONE = ['#8f8a84', '#7a766f', '#9c958c'], WOOD = '#8a6a44', DARK = '#5e4630', STRAW = '#c9b48a', WATER = '#3d7d8c', ROOF = '#6d5f50';
  for (let i = 1; i < 14; i++) { const a = i / 14 * TAU; put(1.42, 0.6 + 0.08 * (i % 3), 0.42, Math.sin(a) * 3.0, Math.cos(a) * 3.0, STONE[i % 3], a); }   // the ring, open to the sea
  for (const sd of [-1, 1]) put(0.5, 0.85, 0.5, sd * 0.72, 2.95, STONE[0]);                                                     // gate stones
  put(1.7, 0.05, 1.2, 1.0, 1.0, WATER);                                                                                          // the wash pool
  put(1.6, 0.14, 1.0, -0.8, -1.6, STRAW);                                                                                        // straw under the shade
  for (const [x, z, h] of [[-1.7, -2.2, 1.35], [0.1, -2.2, 1.35], [-1.7, -1.0, 1.1], [0.1, -1.0, 1.1]]) put(0.1, h, 0.1, x, z, WOOD);
  put(2.1, 0.07, 1.5, -0.8, -1.6, DARK, 0, 1.22);                                                                                // the shade board
  // the carer's shed, behind the ring and to one side, its door towards the pen
  const [hx, hz] = WILD.sealPen.shed;
  put(2.3, 1.9, 0.14, hx, hz - 1.0, WOOD); put(0.14, 1.9, 2.1, hx - 1.1, hz, WOOD); put(0.14, 1.9, 2.1, hx + 1.1, hz, WOOD);
  put(0.7, 1.9, 0.14, hx - 0.8, hz + 1.0, WOOD); put(0.7, 1.9, 0.14, hx + 0.8, hz + 1.0, WOOD); put(0.9, 0.35, 0.14, hx, hz + 1.0, WOOD, 0, 1.55);
  put(2.7, 0.1, 2.5, hx, hz, ROOF, 0, 1.9);
  put(0.5, 0.45, 0.5, hx - 1.6, hz + 1.4, DARK);                                                                                 // a fish bucket by the door
  const pos = [], nor = [], col = [], idx = [], cc = new THREE.Color(); let base = 0;
  for (const [w, h, d, lx, lz, ry, colr, lift] of parts) {
    const wx = S.x + lx * c + lz * sn, wz = S.z - lx * sn + lz * c, gy = g(wx, wz) - S.y + lift, sink = lift ? 0 : 0.35;
    const b = new THREE.BoxGeometry(w, h + sink, d); b.applyMatrix4(_m4.makeRotationY(ry)); b.translate(lx, gy + (h - sink) / 2, lz);
    const P = b.attributes.position, N = b.attributes.normal; cc.set(colr);
    for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); col.push(cc.r, cc.g, cc.b); }
    for (let i = 0; i < b.index.count; i++) idx.push(base + b.index.getX(i));
    base += P.count; b.dispose();
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  G.setIndex(idx); G.applyMatrix4(_m4.makeRotationY(S.face)); G.translate(S.x, S.y, S.z); G.computeBoundingSphere();
  return G;
}
function boxGeo(parts) {   // [w, h, d, x, y, z, rotY] -> one geometry
  const pos = [], nor = [], idx = []; let base = 0;
  for (const [w, h, d, x, y, z, ry = 0] of parts) {
    const b = new THREE.BoxGeometry(w, h, d); b.applyMatrix4(_m4.makeRotationY(ry)); b.translate(x, y, z);
    const P = b.attributes.position, N = b.attributes.normal;
    for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); }
    for (let i = 0; i < b.index.count; i++) idx.push(base + b.index.getX(i));
    base += P.count; b.dispose();
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

// =============================================================================================
// createWildlife
// =============================================================================================
export function createWildlife({ scene, renderer = null, post = null, camera, cam = null, state, player, boat, ocean, world, life = null, birds = null,
  journal = null, market = null, menu = null, encounters = null, net = null, pet = null, home = null, register = null, seed = 7 } = {}) {
  let Dc = null;   // the checked record: checked again only when state.g.wild is a new object (a load, a new game)
  const D = () => { if (!Dc || state.g.wild !== Dc) Dc = wildData(state.g); return Dc; };
  const rng = mulberry((seed * 7919 + 17) >>> 0);
  const rnd = (a, b) => a + rng() * (b - a);
  const mode = () => (net && (net.mode === 'host' || net.mode === 'guest') ? net.mode : 'solo');
  let T = 0;   // sim time, s
  const say = (s) => { if (player && player.say) player.say(s, T); else state.emit('message', s); };
  const nameOf = (key) => {
    if (key.startsWith('bird:')) { const B = BIRD_BY_ID[key.slice(5)]; return B ? B.name : 'A bird'; }
    if (key.startsWith('land:') && PHOTO_HOOKS.name) return PHOTO_HOOKS.name(key) || key;
    if (key.startsWith('scene:')) return (PHOTO_HOOKS.sceneName && PHOTO_HOOKS.sceneName(key)) || 'A view';
    const sp = speciesById(key) || EXTRA_SPECIES.find((s) => s.id === key); return sp ? sp.name : key;
  };
  state.on('load', () => { D(); thumbs.clear(); loadThumbs(); rescueModelKey = ''; timerSet = false; work = null; });

  // ---- payment: the scientist's catch register (cooking.js) when it is there, else straight into the purse
  const reg = () => register || (window.__tw && (window.__tw.cooking || window.__tw.register)) || null;
  function pay(coins, why, speciesId = null, kind = 'photo') {
    coins = Math.round(coins); if (!(coins > 0)) return 0;
    const R = reg(); let paid = coins;
    if (R && typeof R.payResearch === 'function') { const r = R.payResearch({ speciesId, kind, coins, note: why }); if (Number.isFinite(r)) paid = r; }
    else state.addMoney(coins);
    D().paid += paid;
    return paid;
  }

  // ---- the places at home: home.js's buildings when they are there, else stand-ins near the Driftwood Key dock
  const homeApi = () => home || (window.__tw && window.__tw.home) || null;
  let stub = null;
  function stubSpots() {
    if (stub) return stub;
    const dk = world.dock || { x: 0.5, zroot: -10 }, gx = dk.x, gz = dk.zroot;
    const ok = (x, z) => { const h = world.groundAt(x, z); if (h < 0.9 || h > 3.2) return 1e9; let s = 0; for (const [dx, dz] of [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) s += Math.abs(world.groundAt(x + dx, z + dz) - h); return s; };
    const best = (side) => {
      let b = null, bs = 1e9;
      for (let r = 7; r <= 40; r += 1.5) for (let a = 0; a < 24; a++) {
        const ang = a / 24 * TAU, x = gx + Math.sin(ang) * r, z = gz + Math.cos(ang) * r;
        if (Math.sign(x - gx) !== side) continue;
        const c = ok(x, z) + r * 0.05; if (c < bs) { bs = c; b = { x, z }; }
      }
      return b || { x: gx + side * 8, z: gz + 6 };
    };
    stub = { carepen: { ...best(-1), r: 3.6 }, aquarium: { ...best(1), r: 3.2 } };
    return stub;
  }
  /** { x, z, r, built, stub } for 'carepen', 'aquarium' or 'sealpen' (one reused object per place: copy it to keep it). */
  const places = { carepen: { x: 0, z: 0, r: 3, built: false, stub: true }, aquarium: { x: 0, z: 0, r: 3, built: false, stub: true },
    sealpen: { x: 0, z: 0, r: WILD.sealPen.r, built: false, stub: true } };
  // Phase 9: the seal pen on Stillwater Rock, searched once on first use (sealPenSpot); null when no place passed, and then the
  // cold-water rescue goes to Driftwood Key as before. That first search reads the ground only (it says whether there is a
  // seal pen); once Stillwater Rock has loaded, the pen's own place is searched again clear of the island's props (sealFinal),
  // and the pen is built and used there. Host and guest load the same island, so both find the same place.
  let sealSpot, sealFinal, sealRec, sealSite;
  const groundAt = (x, z) => world.groundAt(x, z);
  // the Kelp steps landing: outposts.js has placed it already (the same search), else it is searched here once (about 60 ms)
  const kelpSite = () => {
    if (sealSite === undefined) { const O = window.__tw && window.__tw.outposts, s = O && O.byId && KELP_STEPS && O.byId[KELP_STEPS.id]; sealSite = s && Number.isFinite(s.x) ? s : undefined; }
    if (sealSite === undefined) sealSite = KELP_STEPS ? findSite(groundAt, KELP_ISLE, KELP_STEPS) : null;
    return sealSite;
  };
  function sealPlace() {
    if (sealSpot === undefined) { try { sealSpot = sealPenSpot(groundAt, kelpSite()); } catch (e) { sealSpot = null; console.warn(`wildlife: no seal pen (${e.message})`); } }
    return sealSpot;
  }
  /** The seal pen's place once Stillwater Rock has loaded (or at once where the world has no islands to load), else null. */
  function sealBuilt() {
    if (sealFinal !== undefined) return sealFinal;
    const S = sealPlace(); if (!S) return (sealFinal = null);
    if (Array.isArray(world.islands)) {   // not yet, until Stillwater Rock has loaded
      if (!sealRec) sealRec = world.islands.find((r) => r.id === KELP_ISLE.id) || null;
      if (!(sealRec && sealRec.loaded)) return null;
    }
    try { sealFinal = (typeof world.obstaclesNear === 'function' && sealPenSpot(groundAt, kelpSite(), sealPenAvoid(world.obstaclesNear))) || S; }
    catch (e) { sealFinal = S; console.warn(`wildlife: seal pen kept on the first place (${e.message})`); }
    return sealFinal;
  }
  /** The station ('home' or 'kelp') for rescue K at A (see stationOf), when the seal pen has a place. */
  // (the answer for the animal waiting is kept while it waits, so a label read every frame at a pen makes no garbage)
  let stA = null, stK = null, stV = 'home';
  const stationFor = (K, A = null) => {
    if (A && A === stA && K === stK) return stV;
    const v = stationOf(K, A) === 'kelp' && sealPlace() ? 'kelp' : 'home';
    if (A) { stA = A; stK = K; stV = v; }
    return v;
  };
  // home.js's api has a `building` getter (the build in progress) that hides its building(id), so read plot + has instead
  function homePlace(H, id) {
    if (!H) return null;
    if (typeof H.building === 'function') { const b = H.building(id); if (b && Number.isFinite(b.x)) return b; }
    if (typeof H.plot === 'function' && typeof H.has === 'function') { const p = H.plot(id); if (p && Number.isFinite(p.x)) return { x: p.x, z: p.z, r: Math.max(p.w || 6, p.d || 6) / 2, built: H.has(id) }; }
    return null;
  }
  function placeOf(id) {
    const H = homeApi(), o = places[id];
    if (id === 'sealpen') { const S = sealBuilt() || sealPlace(); if (S) { o.x = S.x; o.z = S.z; o.r = S.r; o.built = !!sealFinal; } return o; }
    const b = homePlace(H, id); if (b) { o.x = b.x; o.z = b.z; o.r = b.r ?? 3.5; o.built = !!b.built; o.stub = false; return o; }
    const s = stubSpots()[id];
    o.x = s.x; o.z = s.z; o.r = s.r; o.built = id === 'carepen' ? true : !!D().aq.built; o.stub = true;
    return o;
  }
  // the stand-in models (only while home.js is not there)
  let stubGroup = null;
  function buildStubs() {
    if (stubGroup || homePlace(homeApi(), 'aquarium')) return;
    stubGroup = new THREE.Group(); stubGroup.name = 'wildlife-stand-ins'; scene.add(stubGroup);
    const S = stubSpots(), wood = makeToonMaterial({ color: '#8a6a44' });
    { const p = S.carepen, y = world.groundAt(p.x, p.z), parts = [];
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; parts.push([0.12, 1.0, 0.12, Math.sin(a) * 2.6, 0.5, Math.cos(a) * 2.6]); }
      for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * TAU, L = 2 * 2.6 * Math.sin(Math.PI / 12); if (i === 0) continue; parts.push([L, 0.08, 0.05, Math.sin(a) * 2.55, 0.75, Math.cos(a) * 2.55, a + Math.PI / 2], [L, 0.08, 0.05, Math.sin(a) * 2.55, 0.35, Math.cos(a) * 2.55, a + Math.PI / 2]); }
      parts.push([1.4, 0.06, 1.0, 1.0, 0.9, -0.6], [0.08, 0.9, 0.08, 0.35, 0.45, -1.05], [0.08, 0.9, 0.08, 1.65, 0.45, -1.05]);   // a shade board on two posts
      const m = new THREE.Mesh(boxGeo(parts), wood); m.position.set(p.x, y, p.z); m.castShadow = true; m.name = 'wildlife-carepen'; stubGroup.add(m); }
    { const p = S.aquarium, y = world.groundAt(p.x, p.z);
      const shed = new THREE.Mesh(boxGeo([[3.2, 0.12, 2.4, 0, 0.06, 0], [0.12, 2.2, 2.4, -1.55, 1.1, 0], [0.12, 2.2, 2.4, 1.55, 1.1, 0], [3.2, 2.2, 0.12, 0, 1.1, -1.15], [3.5, 0.1, 2.8, 0, 2.25, 0], [3.0, 0.7, 1.0, 0, 0.35, -0.5]]), wood);
      shed.position.set(p.x, y, p.z); shed.castShadow = true; shed.name = 'wildlife-tank-shed'; stubGroup.add(shed);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.75, 0.8), new THREE.MeshToonMaterial({ color: '#4fb6c8', transparent: true, opacity: 0.55 }));
      glass.position.set(p.x, y + 1.08, p.z - 0.5); glass.name = 'wildlife-tank'; stubGroup.add(glass);
      stubGroup.userData.glass = glass; }
  }
  // the seal pen on Stillwater Rock: a low dry-stone ring with a gap to the sea, a wash pool, a shade board, straw and the carer's
  // shed; one mesh (vertex colours), made when the camera first comes near and drawn only within WILD.sealPen.drawR
  let sealMesh = null;
  function updateSealPen() {
    if (!sealSpot) { if (sealSpot === undefined && KELP_ISLE && Math.hypot(camera.position.x - KELP_ISLE.x, camera.position.z - KELP_ISLE.z) < WILD.sealPen.wakeR) sealPlace(); return; }
    const S = sealFinal || (Math.hypot(camera.position.x - sealSpot.x, camera.position.z - sealSpot.z) < WILD.sealPen.wakeR ? sealBuilt() : null); if (!S) return;
    const near = Math.hypot(camera.position.x - S.x, camera.position.z - S.z) < WILD.sealPen.drawR;
    if (!sealMesh && near) { sealMesh = new THREE.Mesh(sealPenGeo(S, groundAt), makeToonMaterial({ vertexColors: true })); sealMesh.name = 'wildlife-sealpen'; sealMesh.castShadow = true; sealMesh.receiveShadow = true; scene.add(sealMesh); }
    if (sealMesh) sealMesh.visible = near;
  }
  function updateStubs() {
    updateSealPen();
    if (!stubGroup) return;
    const far = Math.hypot(camera.position.x - (stub ? stub.carepen.x : 0), camera.position.z - (stub ? stub.carepen.z : 0)) > 320;
    stubGroup.visible = !far;
    if (stubGroup.userData.glass) stubGroup.userData.glass.visible = !!D().aq.built;
  }

  // ===========================================================================================
  // 1. The camera
  // ===========================================================================================
  const C = { active: false, zoom: 1, lensBase: null, lastFov: null, cool: 0, last: null, flash: 0, subject: null, frameT: 0 };
  const thumbs = new Map();   // photo key -> data URL (this browser, or the desktop app's save folder: save-store.js)
  const THUMB_KEY = 'tidewright.photos.v1';
  function loadThumbs() { try { const o = JSON.parse(saveStore.getItem(THUMB_KEY) || '{}'); if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if (typeof v === 'string' && v.startsWith('data:image/')) thumbs.set(k, v); } catch (e) { /* storage blocked */ } }
  function saveThumbs() {
    try { const keep = [...thumbs.entries()].slice(-WILD.camera.keepThumbs); saveStore.setItem(THUMB_KEY, JSON.stringify(Object.fromEntries(keep))); } catch (e) { /* storage full or blocked: the album still has them until you leave */ }
  }
  loadThumbs();

  // the viewfinder
  const css = document.createElement('style'); css.textContent = CSS; document.head.appendChild(css);
  const vf = document.createElement('div'); vf.className = 'twl-vf'; vf.setAttribute('aria-hidden', 'true');
  vf.innerHTML = '<i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i><i class="g"></i><b class="sub"></b><span class="zoom"></span><p class="hint"></p><div class="flash"></div>';
  const card = document.createElement('div'); card.className = 'twl-card'; card.setAttribute('role', 'status'); card.setAttribute('aria-live', 'polite');
  document.body.append(vf, card);
  const vfSub = vf.querySelector('.sub'), vfZoom = vf.querySelector('.zoom'), vfHint = vf.querySelector('.hint'), vfFlash = vf.querySelector('.flash');
  let cardT = 0;
  function showCard(html, secs = 6) { card.innerHTML = html; card.classList.add('on'); cardT = secs; }

  function canUseCamera() { return !state.paused && !(player.indoors) && !!player; }
  function openCamera() {
    if (!D().cam) { say('You have no camera yet. The market stall on Driftwood Key sells one.'); return false; }
    if (C.active || !canUseCamera()) return false;
    C.active = true; C.zoom = 1; C.lensBase = camera.fov; C.lastFov = camera.fov; C.cool = 0.25;
    vf.classList.add('on'); vfHint.innerHTML = '' + kbd('Left mouse') + ' take a picture · <kbd>Wheel</kbd> zoom · ' + kbd('Right mouse') + ' or ' + kbd('Esc') + ' lower the camera';
    return true;
  }
  function closeCamera() {
    if (!C.active) return;
    C.active = false; vf.classList.remove('on');
    if (C.lensBase != null && camera.fov === C.lastFov) { camera.fov = C.lensBase; camera.updateProjectionMatrix(); }   // give camera.js its lens back
    C.lensBase = null; C.lastFov = null;
  }
  function applyLens() {
    if (!C.active) return;
    if (camera.fov !== C.lastFov) C.lensBase = camera.fov;   // camera.js changed the lens (going under water): follow it
    const f = C.lensBase / C.zoom;
    if (Math.abs(camera.fov - f) > 1e-6) { camera.fov = f; camera.updateProjectionMatrix(); }
    C.lastFov = camera.fov;
  }
  // input while the camera is up: the left mouse is the shutter, the wheel the lens, Esc puts it away (capture phase: before the game)
  const isGame = (e) => e.target === (renderer && renderer.domElement) || e.target === document.body || e.target === document.documentElement || (e.target && e.target.tagName === 'CANVAS');
  window.addEventListener('pointerdown', (e) => { if (!C.active || e.button !== 0 || !isGame(e)) return; e.stopImmediatePropagation(); e.preventDefault(); shoot(); }, true);
  for (const ev of ['mousedown', 'mouseup', 'pointerup', 'click']) window.addEventListener(ev, (e) => { if (C.active && e.button === 0 && isGame(e)) { e.stopImmediatePropagation(); } }, true);
  window.addEventListener('wheel', (e) => { if (!C.active) return; e.stopImmediatePropagation(); e.preventDefault(); C.zoom = clamp(C.zoom * (e.deltaY > 0 ? 1 / 1.15 : 1.15), WILD.camera.zoomMin, WILD.camera.zoomMax); }, { capture: true, passive: false });
  window.addEventListener('keydown', (e) => { if (C.active && e.code === 'Escape' && !e.repeat) { e.stopImmediatePropagation(); e.preventDefault(); closeCamera(); } }, true);

  // what is in front of the lens
  const _v = new THREE.Vector3(), _f = new THREE.Vector3(), cands = [];
  const sameKind = {};
  function consider(key, name, sp, x, y, z, R, len, beh, rarity, prot, extra = null) {
    _v.set(x, y, z); const dist = _v.distanceTo(camera.position);
    if (dist < 0.3) return;
    if ((x - camera.position.x) * _f.x + (y - camera.position.y) * _f.y + (z - camera.position.z) * _f.z <= 0) return;   // behind the lens
    _v.project(camera);
    if (_v.z > 1 || _v.z < -1) return;
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), ry = R / dist / tanH, rx = ry / camera.aspect;
    if (Math.abs(_v.x) - rx > 1 || Math.abs(_v.y) - ry > 1) return;   // wholly out of the frame
    const over = (c, r) => clamp((Math.abs(c) + r - 1) / (2 * r), 0, 1);
    const cut = Math.max(over(_v.x, rx), over(_v.y, ry));
    const under = camera.position.y < -0.1;
    const sc = scorePhoto({ cx: _v.x, cy: _v.y, size: ry, cut, dist, length: len, under, behaviour: beh, rarity });
    cands.push({ key, name, sp, dist, cx: _v.x, cy: _v.y, size: ry, cut, beh, rarity, prot, score: sc, extra });
  }
  function look() {
    cands.length = 0;
    camera.updateMatrixWorld(); camera.getWorldDirection(_f);
    const cp = camera.position, under = cp.y < -0.1, reach = under ? WILD.camera.reachWater : WILD.camera.reachAir;
    // sea life
    if (life && life.fishNear) {
      for (const k in sameKind) delete sameKind[k];
      const hits = life.fishNear(cp.x + _f.x * reach * 0.45, under ? cp.y : -2, cp.z + _f.z * reach * 0.45, reach * 0.6);
      for (let i = 0; i < hits.length && i < 160; i++) sameKind[hits[i].species.id] = (sameKind[hits[i].species.id] | 0) + 1;
      for (let i = 0; i < hits.length && i < 160; i++) {
        const h = hits[i], sp = h.species;
        if (!under && h.y < -3.5) continue;          // from above the water only what is near the surface
        if (under && h.y > 0.6) continue;
        const sv = Array.isArray(sp.speed) ? (sp.speed[0] + sp.speed[1]) / 2 : 1, v = Math.hypot(h.vx, h.vy, h.vz);
        const beh = behaviourOf({ family: sp.family, speed: v, cruise: sv, y: h.y, schoolN: sp.school ? sameKind[sp.id] : 0 });
        consider(sp.id, sp.name, sp, h.x, h.y, h.z, Math.max(h.radius, h.length * 0.5), h.length, beh, sp.rarity || 'common', !!sp.protect);
      }
    }
    // birds: the nearest bird to a few points along the line of sight (birds.js keeps no list for readers)
    if (birds && birds.nearest && !under) {
      let lastId = '', lastX = 1e9;
      for (const d of [5, 10, 16, 24, 34, 48, 64]) {
        const b = birds.nearest(cp.x + _f.x * d, cp.z + _f.z * d, Math.max(4, d * 0.25));
        if (!b || (b.id === lastId && Math.abs(b.x - lastX) < 0.01)) continue;
        lastId = b.id; lastX = b.x;
        const B = BIRD_BY_ID[b.id]; if (!B || B.hidden) continue;
        const s = (B.sh && B.sh.s) || 1;
        const bd = window.__tw && window.__tw.birding;   // birding.js: an unknown bird is "an unknown tern" until you have seen one
        consider('bird:' + b.id, bd && bd.nameFor ? bd.nameFor(b.id) : B.name, null, b.x, b.y, b.z, 0.45 * s, 0.9 * s, behaviourOf({ birdState: b.st }), B.rarity || (B.kit === 'sea' && /albatross|frigate|tropicbird/.test(b.id) ? 'uncommon' : 'common'), true, { bird: b.id });
      }
    }
    // land animals (landlife.js): photos only
    if (PHOTO_HOOKS.extra && !under && atHome()) PHOTO_HOOKS.extra(consider);   // (landlife.js's animals are the home islands': Phase 12 1.3)
    // the animal in trouble
    const A = D().res.active;
    if (A && rescueObj && rescueObj.visible) {   // (only while it is drawn: away from home regions/home-hide.js hides it, and at home placeModel draws it within 260 m)
      const K = RESCUE_BY_ID[A.k], key = K.bird ? 'bird:' + K.bird : K.species || 'hermitcrab';
      consider(key, K.name, K.species ? speciesById(K.species) : null, rescueObj.position.x, rescueObj.position.y + 0.15, rescueObj.position.z, rescueLen * 0.5, rescueLen, 'tangled',
        K.species ? speciesById(K.species).rarity || 'common' : 'common', true, { rescue: true });
    }
    // Old Barnacle and the other encounter animals that tell where they are
    if (encounters && encounters.get) for (const id0 of encounters.active || []) {
      const E = encounters.get(id0), p = E && E.position; if (!p || !E.species) continue;
      const id = E.species[0], sp = EXTRA_SPECIES.find((s) => s.id === id) || speciesById(id); if (!sp) continue;
      consider(id, sp.name, sp, p.x, p.y, p.z, sp.length * 0.5, sp.length, 'swimming', id === 'oldbarnacle' ? 'legendary' : sp.rarity || 'rare', true);
    }
    let best = null; for (const c of cands) if (!best || c.score.total > best.score.total) best = c;
    return best;
  }

  function grabThumb() {
    if (!renderer) return null;
    try {
      if (post && post.render) post.render(scene, camera); else renderer.render(scene, camera);
      const src = renderer.domElement, W0 = WILD.camera.thumbW, H0 = WILD.camera.thumbH;
      const c = document.createElement('canvas'); c.width = W0; c.height = H0;
      const ctx = c.getContext('2d'), a = src.width / src.height, b = W0 / H0;
      let sw = src.width, sh = src.height, sx = 0, sy = 0;
      if (a > b) { sw = src.height * b; sx = (src.width - sw) / 2; } else { sh = src.width / b; sy = (src.height - sh) / 2; }
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, W0, H0);
      return c.toDataURL('image/jpeg', 0.72);
    } catch (e) { return null; }
  }

  /** Take a picture now. Returns the photo record { key, name, score, stars, paid, request, first, words } or { none: true }. */
  function shoot() {
    if (!C.active || C.cool > 0) return null;
    C.cool = WILD.camera.cooldown; C.flash = 0.18;
    state.emit('shutter');   // photocam.js: the counter, the sound and the viewfinder's blink
    const best = look();
    if (best && PHOTO_HOOKS.adjust) { try { PHOTO_HOOKS.adjust(best, camera); } catch (e) { console.error(e); } }   // birding.js: a picture at a marked nest
    if (!best || best.score.total < WILD.camera.animalMin) {
      const sc = PHOTO_HOOKS.scene ? PHOTO_HOOKS.scene(camera) : null;   // no animal: a landscape (photocam.js)
      if (sc && sc.key) return keepScene(sc);
      C.last = { none: true };
      showCard('<b>Nothing in the picture</b><span>Get closer to an animal and keep it in the frame.</span>', 4);
      return C.last;
    }
    const d = D(), key = best.key, rec = d.ph[key] || null, before = rec ? rec[1] : 0;
    const sc = best.score, day = state.g.day | 0;
    const first = !rec;
    d.ph[key] = [Math.max(rec ? rec[0] : 0, sc.total), Math.max(before, sc.stars), rec && rec[0] >= sc.total ? rec[2] : day, Math.min(9999, (rec ? rec[3] : 0) + 1)];
    // the encyclopedia: a sighting (journal.js) or a seen bird (birds.js format: { id: [first day, times] })
    if (key.startsWith('bird:')) { const id = key.slice(5), g = state.g; if (!g.birds || typeof g.birds !== 'object') g.birds = {}; if (!Array.isArray(g.birds[id])) g.birds[id] = [day, 1]; }
    else if (!key.startsWith('land:')) state.emit('sighting', key);   // (land animals have their own journal page)
    // the album
    if (!rec || sc.total >= rec[0]) { const u = grabThumb(); if (u) { thumbs.delete(key); thumbs.set(key, u); saveThumbs(); } }
    // pay: the record fee for a better picture, and an open request of Dr Quayle's
    let paid = 0, request = null;
    const lab = labNow(), need = labStars(best.rarity === 'rare' || best.rarity === 'legendary' ? WILD.pay.requestStars - 1 : WILD.pay.requestStars, lab);   // (her lab: one star fewer)
    const fee = labFee(photoPay(sc.stars, best.rarity, best.prot, before), lab);
    if (fee > 0) paid += pay(fee, `A ${sc.stars}-star picture of ${keepCaps(best.name)}`, key.startsWith('bird:') ? null : key);
    const q = REQUESTS.find((r) => r.s === key && d.rq.open.includes(r.id));
    if (q && sc.stars >= need) {
      const coins = labFee(WILD.pay.request[best.rarity] ?? WILD.pay.request.common, lab);
      paid += pay(coins, `Dr Quayle's request: ${q.text}`, key);
      d.rq.open = d.rq.open.filter((id) => id !== q.id); d.rq.done.push(q.id); request = q; refillRequests();
    }
    const stars = '★'.repeat(sc.stars) + '☆'.repeat(5 - sc.stars);
    const why = sc.words.length ? sc.words.join(', ') : 'a fair picture';
    let html = `<b>${esc(best.name)}</b><span class="st" aria-label="${sc.stars} of 5 stars">${stars}</span><span>${esc(why[0].toUpperCase() + why.slice(1))}.</span>`;
    if (first) html += '<span>New in your album.</span>';
    if (request) html += `<span class="pay">Dr Quayle wanted this one. ${labFee(WILD.pay.request[best.rarity] ?? WILD.pay.request.common, lab)} coins.</span>`;
    if (lab && paid > 0) html += '<span>Studied at the ketch\'s lab bench: research pays half as much again.</span>';
    if (paid > 0 && (!request || paid > labFee(WILD.pay.request[best.rarity] ?? 0, lab))) html += `<span class="pay">${request ? 'With the record fee' : 'Record fee'}: ${paid} coins in all.</span>`;
    if (!request) { const want = REQUESTS.find((r) => r.s === key && d.rq.open.includes(r.id)); if (want) html += `<span>Dr Quayle wants a picture with ${need} stars or more of this one.</span>`; }
    showCard(html, 6);
    C.last = { key, name: best.name, score: sc.total, stars: sc.stars, words: sc.words, paid, request: request ? request.id : null, first, behaviour: best.beh, dist: best.dist };
    state.emit('photo', C.last); state.emit('change');
    return C.last;
  }
  /** A landscape: kept in the album like an animal (best picture, stars, day, count), never paid, no sighting. */
  function keepScene(v) {
    const d = D(), key = v.key, rec = d.ph[key] || null, sc = v.score, day = state.g.day | 0, first = !rec;
    d.ph[key] = [Math.max(rec ? rec[0] : 0, sc.total), Math.max(rec ? rec[1] : 0, sc.stars), rec && rec[0] >= sc.total ? rec[2] : day, Math.min(9999, (rec ? rec[3] : 0) + 1)];
    if (!rec || sc.total >= rec[0]) { const u = grabThumb(); if (u) { thumbs.delete(key); thumbs.set(key, u); saveThumbs(); } }
    const stars = '★'.repeat(sc.stars) + '☆'.repeat(5 - sc.stars), why = sc.words.length ? sc.words.join(', ') : 'a fair picture';
    showCard(`<b>${esc(v.name)}</b><span class="st" aria-label="${sc.stars} of 5 stars">${stars}</span><span>${esc(why[0].toUpperCase() + why.slice(1))}.</span>${first ? '<span>New in your album.</span>' : ''}`, 5);
    C.last = { key, name: v.name, score: sc.total, stars: sc.stars, words: sc.words, paid: 0, request: null, first, scene: true, dist: v.dist };
    state.emit('photo', C.last); state.emit('change');
    return C.last;
  }
  function buyCamera() {
    const d = D(); if (d.cam) return { ok: false, reason: 'You have a camera already.' };
    const p = WILD.camera.price; if (state.g.money < p) return { ok: false, reason: `Not enough money: it costs ${p} coins and you have ${state.g.money}.` };
    state.g.money -= p; state.emit('money', state.g.money); d.cam = 1; refillRequests(); state.emit('change'); state.save();
    return { ok: true };
  }
  function updateCamera(dt) {
    if (C.cool > 0) C.cool -= dt;
    if (C.flash > 0) { C.flash -= dt; vfFlash.style.opacity = String(clamp(C.flash / 0.18, 0, 1)); } else if (vfFlash.style.opacity !== '0') vfFlash.style.opacity = '0';
    if (!C.active) return;
    if (state.paused || player.indoors) { closeCamera(); return; }
    applyLens();
    if ((C.frameT -= dt) <= 0) {   // name what is in the frame, a few times a second
      C.frameT = 0.25; const b = look(); let t = b && b.score.total >= WILD.camera.animalMin ? `${b.name}, ${Math.round(b.dist)} m` : '';
      if (!t && PHOTO_HOOKS.scene) { const v = PHOTO_HOOKS.scene(camera); if (v) t = v.dist > 30 ? `${v.name}, ${v.dist >= 1000 ? (v.dist / 1000).toFixed(1) + ' km' : Math.round(v.dist) + ' m'}` : v.name; }
      if (vfSub.textContent !== t) vfSub.textContent = t;
      const z = `${C.zoom.toFixed(1)}x`; if (vfZoom.textContent !== z) vfZoom.textContent = z;
    }
  }

  // ---- research requests
  function refillRequests() {
    const d = D(); if (!d.cam) return;
    const known = new Set(journal && journal.known ? journal.known : []);
    while (d.rq.open.length < WILD.pay.openRequests) {
      const done = new Set([...d.rq.done, ...d.rq.open]);
      const pool = REQUESTS.filter((q) => !done.has(q.id));
      if (!pool.length) break;
      const seen = pool.filter((q) => known.has(q.s)), from = seen.length ? seen : pool;
      d.rq.open.push(from[Math.floor(rng() * from.length)].id);
    }
  }

  // ===========================================================================================
  // 3. Rescue and care
  // ===========================================================================================
  let rescueObj = null, rescueModelKey = '', rescueLen = 1, tangleObj = null, swimAttr = null, landAttr = null, work = null, leaving = null;
  const nowDay = () => dayNow(state.g);
  // the first animal in trouble comes a while after the game starts or loads (set on the first frame: the start hour is set after the modules are made)
  let timerSet = false;
  function restartTimer() { const R = D().res; if (!Number.isFinite(R.next) || R.next < nowDay() || R.next > nowDay() + 2) R.next = nowDay() + WILD.rescue.firstAfterHours / 24; timerSet = true; }
  function lenOf(K) { if (K.species) { const sp = speciesById(K.species); return Math.min(2.4, sp ? sp.length : 1); } return K.bird ? 0.7 : 0.2; }
  /** A good spot for this rescue near (x, z), or null. */
  function findSpot(K, x0, z0) {
    const [r0, r1] = WILD.rescue.searchR;
    for (let k = 0; k < 60; k++) {
      const a = rng() * TAU, r = rnd(r0, r1), x = x0 + Math.sin(a) * r, z = z0 + Math.cos(a) * r, g = world.groundAt(x, z);
      if (K.where === 'sea' && (K.shallow ? g < -9 || g > -2.5 : g > -4)) continue;
      if (K.where === 'near' && (g > -0.8 || g < -4 || world.groundAt(x + 12, z) < -6 && world.groundAt(x - 12, z) < -6 && world.groundAt(x, z + 12) < -6 && world.groundAt(x, z - 12) < -6)) continue;
      if (K.where === 'shore' && (g < -0.05 || g > 0.7)) continue;
      if (K.where === 'pool' && (g < -0.7 || g > -0.12)) continue;
      return { x, z };
    }
    return null;
  }
  function spawnRescue(kind = null, x = null, z = null, opts = {}) {
    const R = D().res; if (R.active) return null;
    const p0 = player.mode === 'helm' || player.mode === 'crew' ? boat.position : player.position;
    const list = kind ? [RESCUE_BY_ID[kind]].filter(Boolean) : rescuesFor(p0.x, p0.z);
    if (!list.length) return null;
    for (let k = 0; k < (kind ? 1 : 6); k++) {
      const K = list[Math.floor(rng() * list.length)];
      const at = x != null ? { x, z } : findSpot(K, p0.x, p0.z); if (!at) continue;
      R.active = { k: K.id, x: at.x, z: at.z, t: nowDay(), hurt: K.id === 'turtle' ? (opts.hurt ?? rng() < 0.35) ? 1 : 0 : 0, yaw: rng() * TAU };
      const d = Math.hypot(at.x - p0.x, at.z - p0.z), b = Math.atan2(at.x - p0.x, at.z - p0.z);
      if (!opts.quiet) say(`${K.where === 'shore' || K.where === 'pool' ? 'Something on the shore' : 'Something in the water'} is in trouble, about ${Math.round(d / 10) * 10} m to the ${compassWord(b)}.`);
      rescueModelKey = '';
      return R.active;
    }
    return null;
  }
  const compassWord = (b) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][((Math.round((b < 0 ? b + TAU : b) / (TAU / 8)) % 8) + 8) % 8];
  function dropModel() {
    if (rescueObj) { scene.remove(rescueObj); rescueObj.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { o.material.dispose?.(); } if (o.customDepthMaterial) o.customDepthMaterial.dispose?.(); }); }
    rescueObj = null; tangleObj = null; swimAttr = landAttr = null; rescueModelKey = '';
  }
  let modelFor = null;
  function syncModel() {
    const A = D().res.active;
    if (A === modelFor && rescueModelKey && (rescueObj || !A)) return;
    if (A === modelFor && !A) return;
    dropModel();
    modelFor = A; rescueModelKey = A ? 'on' : ''; if (!A) return;
    const K = RESCUE_BY_ID[A.k]; rescueLen = lenOf(K);
    const g = new THREE.Group(); g.name = 'wildlife-rescue-' + K.id;
    let body = null;
    if (K.species) { body = speciesModel(K.species); if (body) { swimAttr = body.geometry.getAttribute('aSwim'); landAttr = K.where === 'shore' ? body.geometry.getAttribute('aLand') ?? null : null; g.add(body); } }
    else if (K.bird) { body = birdModel(K.bird); g.add(body); if (K.tangle === 'oil') body.traverse((o) => { if (o.material && o.material.color) o.material.color.multiplyScalar(0.45); }); }
    else { body = hermitModel(); g.add(body); }
    tangleObj = tangleModel(K.tangle, rescueLen); g.add(tangleObj);
    g.rotation.y = A.yaw;
    scene.add(g); rescueObj = g;
  }
  function placeModel(t) {
    const A = D().res.active; if (!rescueObj || !A) return;
    const K = RESCUE_BY_ID[A.k], gr = world.groundAt(A.x, A.z);
    let y;
    if (K.where === 'shore') y = Math.max(gr, 0.02) + (landAttr ? rescueLen * 0.115 : 0);   // (a seal lies on the sand, not half in it)
    else if (K.id === 'octopus') y = gr + 0.25;
    else if (K.where === 'pool') y = gr + (K.id === 'seastar' ? 0.02 : 0.08);
    else y = (ocean && ocean.heightAt ? ocean.heightAt(A.x, A.z, t) : 0) - (K.bird ? 0.05 : rescueLen * 0.12);
    const struggle = work ? 0 : Math.sin(t * 5.3) * 0.12 * (K.bird ? 1 : 0.6);
    rescueObj.position.set(A.x, y, A.z);
    rescueObj.rotation.set(K.bird ? 0 : Math.sin(t * 1.7) * 0.06, A.yaw + struggle, K.bird ? struggle * 0.5 : 0);
    if (landAttr) { landAttr.array.set([1, 0.55 * Math.sin(t * 0.37) * Math.sin(t * 0.21 + 1), 0.24 + 0.16 * Math.sin(t * 0.29), 0]); landAttr.needsUpdate = true; }   // a seal lies on its belly and looks round (sealrig.js)
    if (swimAttr) { swimAttr.array[0] = (t * 2.2) % 6283; swimAttr.array[1] = 0.6; swimAttr.needsUpdate = true; }
    rescueObj.visible = Math.hypot(camera.position.x - A.x, camera.position.z - A.z) < 260;
  }
  function updateLeaving(dt, t) {   // a freed animal swims or flies off, then is gone
    if (!leaving) return;
    leaving.t += dt; const o = leaving.obj, a = leaving.yaw;
    o.position.x += Math.sin(a) * leaving.v * dt; o.position.z += Math.cos(a) * leaving.v * dt; o.position.y += leaving.vy * dt;
    if (leaving.swim) { leaving.swim.array[0] = (t * 6) % 6283; leaving.swim.needsUpdate = true; }
    if (leaving.t > 6) { scene.remove(o); o.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose?.(); }); leaving = null; }
  }
  function letGoModel(K) {
    if (!rescueObj) return;
    if (tangleObj) { rescueObj.remove(tangleObj); tangleObj.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose?.(); }); tangleObj = null; }
    if (leaving) { scene.remove(leaving.obj); leaving = null; }
    leaving = { obj: rescueObj, t: 0, yaw: rescueObj.rotation.y, v: K.bird ? 3 : K.id === 'seastar' || K.id === 'hermit' ? 0.08 : 1.4, vy: K.bird ? 0.8 : K.where === 'sea' || K.where === 'pool' ? -0.25 : 0, swim: swimAttr };
    rescueObj = null; swimAttr = landAttr = null; rescueModelKey = '';
  }
  function hideCarried() { if (rescueObj) { scene.remove(rescueObj); rescueObj.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose?.(); }); rescueObj = null; swimAttr = landAttr = null; tangleObj = null; rescueModelKey = ''; } }

  /** How near you are to the animal in trouble (m), and whether from the boat. */
  const _reach = { d: 0, onBoat: false, ok: false };
  function reachTo(A) {
    const onBoat = player.mode === 'helm' || player.mode === 'crew';
    const p = onBoat ? boat.position : player.position;
    _reach.d = Math.hypot(p.x - A.x, p.z - A.z); _reach.onBoat = onBoat; _reach.ok = _reach.d <= (onBoat ? WILD.rescue.reachBoat : WILD.rescue.reachFoot);
    return _reach;
  }
  function promptFor(A) {
    const K = RESCUE_BY_ID[A.k];
    if (K.help === 'carer' && !D().res.carer) return 'E look: the carer is needed';
    if (K.help === 'carry' && D().res.carry.length >= WILD.rescue.carryMax) return 'E look: the carrying box is full';
    if (K.id === 'turtle' && A.hurt) return TURTLE_HURT.act;
    return K.act;
  }
  /** What E does beside the animal in trouble. Returns a short word for tests: 'work' (started), 'need-carer', 'full', or ''. */
  function actRescue() {
    const R = D().res, A = R.active; if (!A || work) return '';
    const K = RESCUE_BY_ID[A.k];
    if (K.help === 'carer' && !R.carer) { say(`${K.problem} ${K.how} The carer is at ${STATIONS[stationFor(K, A)].where}.`); return 'need-carer'; }
    if (K.help === 'carry' && R.carry.length >= WILD.rescue.carryMax) { say('The carrying box is full. Take the animals in it to the care pen first.'); return 'full'; }
    work = { t: 0, k: A.k };
    say(K.help === 'carer' ? 'The carer gets to work. Keep the boat close.' : K.id === 'turtle' && A.hurt ? TURTLE_HURT.doing.split('. ')[0] + '...' : 'Gently does it...');
    return 'work';
  }
  function finishRescue() {
    const R = D().res, A = R.active; if (!A) return;
    const K = RESCUE_BY_ID[A.k], day = state.g.day | 0, hurt = K.id === 'turtle' && A.hurt;
    const toPen = K.pen || hurt, st = stationFor(K, A), ST = STATIONS[st];
    // it counts as seen in the encyclopedia
    if (K.species) state.emit('sighting', K.species);
    else if (K.bird) { const g = state.g; if (!g.birds || typeof g.birds !== 'object') g.birds = {}; if (!Array.isArray(g.birds[K.bird])) g.birds[K.bird] = [day, 1]; }
    if (K.help === 'carry' || hurt) {
      R.carry.push(st === 'kelp' ? { k: K.id, d: day, n: hurt ? TURTLE_HURT.note : K.note, w: 'kelp' } : { k: K.id, d: day, n: hurt ? TURTLE_HURT.note : K.note });
      say(hurt ? TURTLE_HURT.doing : `${K.doing} Take it to ${ST.where}.`);
      const P = pet || (window.__tw && window.__tw.pet); if (K.bird && P && P.react) P.react('birds', true);
      hideCarried();
      pay(WILD.pay.rescue.carry, `Rescue: ${lcFirst(K.name)}`, K.species || null, 'rescue');
    } else if (K.help === 'carer' && toPen) {
      R.pen.push(penEntry(K.id, nowDay(), day, st));
      logRescue(D(), { k: K.id, d: day, o: 'pen', n: K.note, w: st });
      say(K.doing.replace('the care pen', 'the ' + ST.pen)); hideCarried(); R.carer = 0;
      pay(WILD.pay.rescue.carer, `Rescue: ${lcFirst(K.name)}`, K.species || null, 'rescue');
    } else {
      logRescue(D(), { k: K.id, d: day, o: 'freed', n: K.note });
      say(`${K.doing} ${K.note}`);
      if (K.help === 'carer') R.carer = 0;
      letGoModel(K);
      pay(WILD.pay.rescue[K.help] ?? WILD.pay.rescue.free, `Rescue: ${lcFirst(K.name)}`, K.species || null, 'rescue');
    }
    R.active = null; work = null;
    R.next = nowDay() + rnd(WILD.rescue.everyHours[0], WILD.rescue.everyHours[1]) / 24;
    state.emit('rescue', K.id); state.emit('change'); state.save();
  }
  function updateRescue(dt, t) {
    const R = D().res;
    if (!timerSet) restartTimer();
    if (mode() !== 'guest' && !R.active && Number.isFinite(R.next) && nowDay() >= R.next && !(guided() && noteHeld('animal'))) {   // (an animal in trouble waits for the end of the guided first hour)
      if (!spawnRescue()) R.next = nowDay() + 1 / 24;   // nowhere good here: try again in an hour
    }
    const A = R.active;
    if (A && nowDay() - A.t > WILD.rescue.expireHours / 24) {
      const p = player.mode === 'helm' ? boat.position : player.position;
      if (Math.hypot(p.x - A.x, p.z - A.z) > 220) { R.active = null; R.next = nowDay() + rnd(WILD.rescue.everyHours[0], WILD.rescue.everyHours[1]) / 24; work = null; }
    }
    syncModel(); placeModel(t); updateLeaving(dt, t);
    if (work) {
      const A2 = R.active; if (!A2) { work = null; return; }
      if (!reachTo(A2).ok) { work = null; say('You moved away. Come close again and press E.'); return; }
      work.t += dt;
      if (work.t >= WILD.rescue.workSeconds) finishRescue();
    }
  }

  // the care pen and the carrying box. st: which pen, 'home' (Driftwood Key) or 'kelp' (the seal pen on Stillwater Rock)
  const penEntry = (k, inDay, d, st) => (st === 'kelp' ? { k, in: inDay, days: WILD.care.days[k] || 3, d, w: 'kelp' } : { k, in: inDay, days: careDays(state.g, WILD.care.days[k] || 3), d });
  const carriedFor = (R, st) => R.carry.filter((a) => penOf(a) === st);
  /** The rescue waiting for this pen's carer (K), or null. */
  function carerWanted(R, st) { const A = R.active, K = A && RESCUE_BY_ID[A.k]; return K && K.help === 'carer' && !R.carer && stationFor(K, A) === st ? K : null; }
  function penAction(st = 'home') {
    if (mode() === 'guest') return guestPen(st);
    const R = D().res, here = carriedFor(R, st);
    if (here.length) {
      const n = here.length, names = here.map((a) => lcFirst(RESCUE_BY_ID[a.k].name));
      for (const a of here) {
        R.pen.push(penEntry(a.k, nowDay(), a.d, st));
        logRescue(D(), { k: a.k, d: a.d, o: 'pen', n: a.n, w: st });
        R.carry.splice(R.carry.indexOf(a), 1);
      }
      say(`You hand the ${names.join(' and the ')} to the carer. ${CARE_LINES[R.pen[R.pen.length - 1].k][0]}`);
      state.emit('change'); state.save();
      return 'handed:' + n;
    }
    const K = carerWanted(R, st);
    if (K) { R.carer = 1; say(`The carer picks up a bag and comes with you to the ${lcFirst(K.name)}.`); state.emit('change'); return 'carer'; }
    const A = R.active, K2 = A && RESCUE_BY_ID[A.k];
    if (K2 && K2.help === 'carer' && !R.carer) panelNote = `The carer for the ${lcFirst(K2.name)} is at ${STATIONS[stationFor(K2, A)].where}.`;
    openPen(st);
    return 'open';
  }
  function penLabel(st = 'home') {
    const R = D().res, here = carriedFor(R, st), name = STATIONS[st].pen;
    if (mode() === 'guest' && !here.length) return `E look in the ${name}`;
    if (here.length) return `E hand the ${here.map((a) => lcFirst(RESCUE_BY_ID[a.k].name)).join(' and the ')} to the carer`;
    if (carerWanted(R, st)) return 'E ask the carer to come with you';
    const ready = R.pen.filter((a) => penOf(a) === st && careStage(a, nowDay()) === 2).length;
    return ready ? `E the ${name}: ${ready === 1 ? 'one animal is' : ready + ' animals are'} ready to go` : `E look in the ${name}`;
  }
  function releaseFromPen(i) {
    const R = D().res, a = R.pen[i]; if (!a) return { ok: false, reason: 'There is no animal there.' };
    if (careStage(a, nowDay()) < 2) return { ok: false, reason: `The carer says it needs about ${Math.max(1, Math.ceil(careLeft(a, nowDay())))} more ${Math.ceil(careLeft(a, nowDay())) === 1 ? 'day' : 'days'}.` };
    R.pen.splice(i, 1);
    const line = CARE_LINES[a.k][3];
    logRescue(D(), { k: a.k, d: state.g.day | 0, o: 'released', n: line, r: a.d });
    pay(WILD.pay.release, `Released: ${lcFirst(RESCUE_BY_ID[a.k].name)}`, RESCUE_BY_ID[a.k].species || null, 'rescue');
    state.emit('change'); state.save();
    return { ok: true, line };
  }

  // ===========================================================================================
  // 4. The aquarium
  // ===========================================================================================
  /** How many fish the tank holds: home.js's aquarium step (capacity fish), at most WILD.aquarium.maxFish. */
  function aqCap() {
    const P = placeOf('aquarium'), H = homeApi(); let n = WILD.aquarium.maxFish;
    if (!P.stub && H && typeof H.capacity === 'function') { const c = H.capacity('aquarium'); if (c && Number.isFinite(c.fish)) n = Math.min(n, c.fish); }
    return n;
  }
  function aqAddLive(e) {
    if (!e || e.method === 'spear' || !(AQ_SET.has(e.speciesId) || e.rule === 'aquarium')) return false;
    const P = placeOf('aquarium'), A = D().aq; if (!P.built || A.fish.length >= aqCap()) return false;
    A.fish.push({ s: e.speciesId, d: state.g.day | 0, kg: Math.round((e.weight || 0) * 100) / 100 });
    if (A.day == null) A.day = state.g.day | 0;
    state.emit('change'); return true;
  }
  function aqAddFromBag() {
    const P = placeOf('aquarium'), A = D().aq; if (!P.built) return { ok: false, n: 0, reason: 'There is no aquarium yet.' };
    const ids = [], names = [], cap = aqCap();
    for (const k of ['bag', 'hold']) for (const f of state.g[k]) if (isLive(f, state.g) && A.fish.length + ids.length < cap) { ids.push(f.id); names.push(f.name); A.fish.push({ s: f.speciesId, d: state.g.day | 0, kg: Math.round((f.weight || 0) * 100) / 100 }); }
    if (!ids.length) return { ok: false, n: 0, reason: A.fish.length >= cap ? 'The tank is full.' : 'You have no live aquarium fish. Small reef fish caught on a line or in a net in the last few hours will do.' };
    if (A.day == null) A.day = state.g.day | 0;   // visitors start counting from the day the first fish goes in
    state.removeFish(ids); state.emit('change'); state.save();
    return { ok: true, n: ids.length, names };
  }
  function aqLetGo(i) { const A = D().aq; const f = A.fish[i]; if (!f) return false; A.fish.splice(i, 1); state.emit('change'); return true; }
  function aqCollect() { const A = D().aq, n = Math.floor(A.tk); if (n <= 0) return 0; A.tk -= n; state.addMoney(n); state.emit('change'); state.save(); return n; }
  function aqBuild() {
    const P = placeOf('aquarium'); if (!P.stub) return { ok: false, reason: 'Build the aquarium at home.' };
    const A = D().aq; if (A.built) return { ok: false, reason: 'The tank shed is built.' };
    const p = WILD.aquarium.stubPrice; if (state.g.money < p) return { ok: false, reason: `Not enough money: it costs ${p} coins and you have ${state.g.money}.` };
    state.g.money -= p; state.emit('money', state.g.money); A.built = 1; state.emit('change'); state.save();
    return { ok: true };
  }
  /** Visitors by day: once a day (on the first hour past 9 in the morning, or on loading a later day), the takings grow. */
  function aqDay() {
    const A = D().aq, day = state.g.day | 0;
    if (A.day == null) { A.day = day; return; }
    if (day <= A.day) return;
    const days = Math.min(7, day - A.day); A.day = day;
    if (!placeOf('aquarium').built || !A.fish.length) return;
    const add = visitorsPerDay(A.fish) * WILD.aquarium.perVisitor * days;
    A.tk = Math.min(WILD.aquarium.takingsCap, A.tk + add);
  }
  state.on('time', (h) => { if (h >= 9) aqDay(); });
  function liveCount() { let n = 0; for (const f of state.g.bag) if (isLive(f, state.g)) n++; for (const f of state.g.hold) if (isLive(f, state.g)) n++; return n; }
  function aqLabel() {
    if (mode() === 'guest') return liveCount() ? 'E put your live fish in the aquarium' : 'E look at the aquarium';
    const P = placeOf('aquarium'), A = D().aq;
    if (!P.built) return 'E the tank shed: build an aquarium';
    const live = liveCount();
    if (live) return `E put ${live === 1 ? 'the live fish' : live + ' live fish'} in the aquarium`;
    if (A.tk >= 1) return `E the aquarium: ${Math.floor(A.tk)} coins in the box`;
    return 'E look at the aquarium';
  }
  function aqAction() {
    if (mode() === 'guest') return guestAq();
    const P = placeOf('aquarium'); if (!P.built) { openAquarium(); return 'open'; }
    if (liveCount()) { const r = aqAddFromBag(); if (r.ok) say(`${r.n === 1 ? `The ${lcFirst(r.names[0])} goes` : `${r.n} fish go`} into the tank.`); return 'added'; }
    openAquarium(); return 'open';
  }

  // ---- co-op (coophome.js): the host's pen and tank, published; a guest's hand-ins, fish and releases go to the host
  let coopT = 0;
  function coopPublish(dt) {
    const C = coopHub.inst; if (!C || C.mode !== 'host' || (coopT -= dt) > 0) return; coopT = 1;
    const d = D();
    C.publish('wild', { p: d.res.pen.slice(0, 12).map((a) => [a.k, Math.round(a.in * 100), a.days || 0, a.d | 0, penOf(a) === 'kelp' ? 1 : 0]), a: d.aq.fish.slice(0, 30).map((f) => f.s), t: Math.floor(d.aq.tk), c: aqCap() });
  }
  const hostWild = () => { const C = coopHub.inst, w = C && C.hostW('wild'); return w && typeof w === 'object' ? w : { p: [], a: [], t: 0, c: 0 }; };
  // the host's pen entries (index i into its list); e[4] is 1 for the seal pen on Stillwater Rock (Phase 9; older hosts send none)
  const hostPen = () => (Array.isArray(hostWild().p) ? hostWild().p : []).map((e, i) => (Array.isArray(e) && RESCUE_BY_ID[e[0]] ? { k: e[0], in: (+e[1] || 0) / 100, days: +e[2] || 0, d: e[3] | 0, i, ...(e[4] === 1 ? { w: 'kelp' } : {}) } : null)).filter(Boolean);
  const hostFish = () => (Array.isArray(hostWild().a) ? hostWild().a : []).filter((x) => typeof x === 'string');
  function guestPen(st = 'home') {
    const R = D().res, C = coopHub.inst, here = carriedFor(R, st);
    if (here.length && C) {
      const names = [];
      for (const a of here) {
        const keep = { ...a };
        names.push(lcFirst(RESCUE_BY_ID[a.k].name)); logRescue(D(), { k: a.k, d: a.d, o: 'pen', n: a.n, w: st });
        C.send('wild', st === 'kelp' ? { a: 'pen', w: a.k, d: a.d | 0, p: 'kelp' } : { a: 'pen', w: a.k, d: a.d | 0 }, () => { D().res.carry.push(keep); });
        R.carry.splice(R.carry.indexOf(a), 1);
      }
      say(`You hand the ${names.join(' and the ')} to the carer at your friend's ${STATIONS[st].pen}.`); state.emit('change'); state.save();
      return 'handed';
    }
    const K = carerWanted(R, st);
    if (K) { R.carer = 1; say(`The carer picks up a bag and comes with you to the ${lcFirst(K.name)}.`); state.emit('change'); return 'carer'; }
    openPen(st); return 'open';
  }
  function guestAq() {
    const C = coopHub.inst, room = Math.max(0, (+hostWild().c || aqCap()) - hostFish().length);
    if (!liveCount() || !C) { openAquarium(); return 'open'; }
    if (!room) { say('The tank is full.'); return 'full'; }
    const names = []; let n = 0;
    for (const k of ['bag', 'hold']) for (const f of state.g[k].slice()) {
      if (n >= room || !isLive(f, state.g)) continue;
      if (!state.removeFish([f.id])) continue;
      n++; names.push(f.name);
      C.send('wild', { a: 'aq', s: f.speciesId, kg: Math.round((f.weight || 0) * 100) / 100 }, () => { state.g[k].push(f); state.emit('change'); });
    }
    if (n) { say(`${n === 1 ? `The ${lcFirst(names[0])} goes` : `${n} fish go`} into your friend's tank.`); state.emit('change'); state.save(); }
    return 'added';
  }
  coopHub.onGrant('wrel', (coins, k) => { const K = RESCUE_BY_ID[k]; if (!K) return; pay(coins, `Released: ${lcFirst(K.name)}`, K.species || null, 'rescue'); logRescue(D(), { k, d: state.g.day | 0, o: 'released', n: CARE_LINES[k][3] }); say(CARE_LINES[k][3]); state.emit('change'); state.save(); });
  if (net && net.onRequest) net.onRequest((peer, req) => {
    if (!req || req.k !== 'wild' || mode() !== 'host') return;   // the animal is req.w: net.request keeps 'k' and 'id' for itself
    const C = coopHub.inst, who = C ? C.peerName(peer) : 'Your friend', d = D();
    if (req.a === 'pen' && RESCUE_BY_ID[req.w]) {
      const st = req.p === 'kelp' && RESCUE_BY_ID[req.w].cold ? 'kelp' : 'home';
      d.res.pen.push(penEntry(req.w, nowDay(), req.d | 0, st));
      logRescue(d, { k: req.w, d: req.d, o: 'pen', n: `${who} brought it in.`, w: st });
      say(`${who} hands the ${lcFirst(RESCUE_BY_ID[req.w].name)} to the carer.`); state.emit('change'); state.save();
    } else if (req.a === 'aq' && typeof req.s === 'string' && (AQ_SET.has(req.s)) && d.aq.fish.length < aqCap() && placeOf('aquarium').built) {
      d.aq.fish.push({ s: req.s, d: state.g.day | 0, kg: Math.max(0, +req.kg || 0) }); if (d.aq.day == null) d.aq.day = state.g.day | 0;
      say(`${who} puts a ${lcFirst(nameOf(req.s))} in the aquarium.`); state.emit('change');
    } else if (req.a === 'rel') {
      const i = d.res.pen.findIndex((a) => a.k === req.w && careStage(a, nowDay()) === 2 && (!req.p || penOf(a) === req.p)); if (i < 0) return;
      const a = d.res.pen.splice(i, 1)[0];
      logRescue(d, { k: a.k, d: state.g.day | 0, o: 'released', n: CARE_LINES[a.k][3], r: a.d });
      if (C) C.grant(peer, 'wrel', WILD.pay.release, a.k);
      say(`${who} releases the ${lcFirst(RESCUE_BY_ID[a.k].name)}.`); state.emit('change'); state.save();
    }
  });

  // ---- interactables on land (the care pen, the aquarium): built lazily so home.js can come later
  const uses = {};
  function syncUses() {
    for (const id of ['carepen', 'aquarium', 'sealpen']) {
      if (id === 'sealpen' && !sealFinal) continue;   // the seal pen once its place is settled (Stillwater Rock loaded)
      const P = placeOf(id);
      if (!uses[id]) {
        const it = { id: 'wild-' + id, x: P.x, z: P.z, r: P.r + 1.6,
          get label() { return id === 'carepen' ? penLabel('home') : id === 'sealpen' ? penLabel('kelp') : aqLabel(); },
          enabled: () => (mode() === 'guest' ? placeOf(id).built : (id !== 'aquarium' || placeOf(id).built || placeOf(id).stub)),
          use: () => (id === 'carepen' ? penAction('home') : id === 'sealpen' ? penAction('kelp') : aqAction()) };
        state.addInteractable(it); uses[id] = it;
      }
      uses[id].x = P.x; uses[id].z = P.z; uses[id].r = P.r + 1.6;
    }
  }

  // ---- E hooks for the animal in trouble (it may be at sea, so the boat prompts too). Created before the pet and the cabins.
  let otherI = player.onInteract || null, otherN = player.onNear || null, myPrompt = '';
  const mineI = (t) => {
    if (myPrompt && player.prompt === myPrompt) { actRescue(); return true; }
    return otherI ? otherI(t) : false;
  };
  const mineN = () => {
    if (otherN) otherN();
    myPrompt = '';
    const A = D().res.active; if (!A || work || mode() === 'guest' || player.indoors) return;
    if (!reachTo(A).ok) return;
    const p = player.prompt || '';
    if (!isPlainPrompt(p)) return;   // a seat, the hatch or a fitting comes first (the animal beats leaving the helm)
    myPrompt = promptFor(A); player.prompt = myPrompt;
  };
  const homeI = homeLayer(mineI, () => otherI), homeN = homeLayer(mineN, () => otherN);   // Phase 11 (2.2): away from home the layers under ours answer
  Object.defineProperty(player, 'onInteract', { configurable: true, get: () => homeI, set: (f) => { otherI = f; } });
  Object.defineProperty(player, 'onNear', { configurable: true, get: () => homeN, set: (f) => { otherN = f; } });

  // ===========================================================================================
  // Panels: the care pen and the aquarium (pause the game while open; Esc or E closes)
  // ===========================================================================================
  let panel = null, panelKind = '', panelNote = '', panelSt = 'home';   // panelSt: which pen the pen panel shows
  function closePanel() { if (!panel) return; panel.remove(); panel = null; panelKind = ''; panelNote = ''; pauseRelease(state, 'wildlife-panel'); }
  function showPanel(kind) {
    panelKind = kind;
    if (!panel) {
      panel = document.createElement('div'); panel.className = 'twl-pan';
      panel.addEventListener('click', (e) => { const b = e.target.closest('button[data-a]'); if (b) panelAct(b.dataset.a, +b.dataset.i); else if (e.target === panel) closePanel(); });
      for (const ev of ['pointerdown', 'mousedown', 'wheel', 'contextmenu']) panel.addEventListener(ev, (e) => e.stopPropagation());
      document.body.appendChild(panel); pauseHold(state, 'wildlife-panel', () => !!panel);
      try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* no pointer lock */ }
    }
    panel.innerHTML = `<section class="twl-in" role="dialog" aria-modal="true" aria-label="${kind === 'pen' ? (panelSt === 'kelp' ? 'The seal pen' : 'The care pen') : 'The aquarium'}">${kind === 'pen' ? penHTML() : aqHTML()}`
      + `${panelNote ? `<p class="note">${esc(panelNote)}</p>` : ''}<div class="row"><button data-a="close">Close</button></div></section>`;
    const f = panel.querySelector('button'); if (f) f.focus({ preventScroll: true });
  }
  window.addEventListener('keydown', (e) => { if (!panel) return; if ((e.code === 'Escape' || isAction(e, 'interact')) && !e.repeat) { e.stopImmediatePropagation(); e.preventDefault(); closePanel(); } else if (!['Tab', 'Enter', 'Space'].includes(e.code)) e.stopImmediatePropagation(); }, true);   // key-ok: the panel's own keys
  function openPen(st = 'home') { panelSt = st === 'kelp' ? 'kelp' : 'home'; showPanel('pen'); }
  function openAquarium() { showPanel('aq'); }
  function penHTML() {
    const kelp = panelSt === 'kelp';
    if (mode() === 'guest') {
      const pen = hostPen().filter((a) => penOf(a) === panelSt), now = nowDay();
      let h = `<h2>Your friend's ${kelp ? 'seal pen' : 'care pen'}</h2><p class="q">${kelp ? 'The carer here looks after the young seals from the kelp water; you can let a ready one go.' : 'The carer looks after the animals brought in. Hand in the animals in your carrying box here; you can let a ready one go.'}</p>`;
      if (!pen.length) h += '<p>The pen is empty.</p>';
      pen.forEach((a) => { const K = RESCUE_BY_ID[a.k], st = careStage(a, now);
        h += `<div class="it"><b>${esc(K.name)}</b><span>${esc(careNote(a, now))}</span><span class="q">${st === 2 ? 'Ready to go.' : `About ${Math.max(1, Math.ceil(careLeft(a, now)))} more days.`}</span>${st === 2 ? `<button data-a="release" data-i="${a.i}" class="go">Release it</button>` : ''}</div>`; });
      return h;
    }
    const R = D().res, now = nowDay();
    let h = kelp ? '<h2>The seal pen</h2><p class="q">The carer on Stillwater Rock looks after the young seals brought in from the cold water until they are ready to go back.</p>'
      : '<h2>The care pen</h2><p class="q">The island\'s carer looks after the animals you bring in until they are ready to go back.</p>';
    if (!R.pen.some((a) => penOf(a) === panelSt)) h += '<p>The pen is empty.</p>';
    R.pen.forEach((a, i) => {
      if (penOf(a) !== panelSt) return;
      const K = RESCUE_BY_ID[a.k], st = careStage(a, now), left = careLeft(a, now);
      h += `<div class="it"><b>${esc(K.name)}</b><span>${esc(careNote(a, now))}</span><span class="q">${st === 2 ? 'Ready to go.' : `About ${Math.max(1, Math.ceil(left))} more ${Math.ceil(left) <= 1 ? 'day' : 'days'}.`}</span>`
        + `${st === 2 ? `<button data-a="release" data-i="${i}" class="go">Release it</button>` : ''}</div>`;
    });
    return h;
  }
  function aqHTML() {
    if (mode() === 'guest') {
      const F = hostFish(), cap = +hostWild().c || aqCap();
      let h = `<h2>Your friend's aquarium</h2><p class="q">${F.length} of ${cap} fish. The visitors' coins go to the host. Live fish you put in become the host's.</p><div class="row"><button data-a="add"${liveCount() ? '' : ' disabled'}>Put live fish in</button></div>`;
      for (const s2 of F) h += `<div class="it"><b>${esc(nameOf(s2))}</b></div>`;
      return h;
    }
    const P = placeOf('aquarium'), A = D().aq;
    if (!P.built) return `<h2>The tank shed</h2><p>A shed with a long glass tank for live fish. Visitors pay a few coins a day to look in.</p><div class="row"><button data-a="build" class="go">Build it for ${WILD.aquarium.stubPrice} coins</button></div>`;
    const v = visitorsPerDay(A.fish), lines = visitorLinesFor(A.fish);
    let h = `<h2>The aquarium</h2><p class="q">${A.fish.length} of ${aqCap()} fish. About ${v} ${v === 1 ? 'visitor' : 'visitors'} a day, ${v * WILD.aquarium.perVisitor} coins a day.</p>`;
    if (lines.length) { const [who, l] = lines[(state.g.day | 0) % lines.length]; h += `<p class="say">${esc(who)}: "${esc(l)}"</p>`; }
    h += `<div class="row"><button data-a="add">Put live fish in</button><button data-a="collect" ${A.tk >= 1 ? 'class="go"' : 'disabled'}>Take the takings (${Math.floor(A.tk)} coins)</button></div>`;
    A.fish.forEach((f, i) => { h += `<div class="it"><b>${esc(nameOf(f.s))}</b><span class="q">In the tank since day ${f.d}.</span><button data-a="letgo" data-i="${i}">Let it go</button></div>`; });
    return h;
  }
  function panelAct(a, i) {
    if (a === 'close') { closePanel(); return; }
    if (mode() === 'guest') {
      const C = coopHub.inst;
      if (a === 'release') { const e = hostPen().find((x) => x.i === i); if (e && C) { C.send('wild', { a: 'rel', i, w: e.k, p: penOf(e) }); panelNote = 'You open the gate.'; } }
      else if (a === 'add') { guestAq(); }
      showPanel(panelKind); return;
    }
    if (a === 'release') { const r = releaseFromPen(i); panelNote = r.ok ? r.line : r.reason; }
    else if (a === 'build') { const r = aqBuild(); panelNote = r.ok ? 'The tank shed is built. Bring live fish.' : r.reason; }
    else if (a === 'add') { const r = aqAddFromBag(); panelNote = r.ok ? `${r.n} ${r.n === 1 ? 'fish goes' : 'fish go'} into the tank.` : r.reason; }
    else if (a === 'collect') { const n = aqCollect(); panelNote = n ? `${n} coins from the box.` : 'The box is empty.'; }
    else if (a === 'letgo') { const f = D().aq.fish[i]; if (aqLetGo(i) && f) panelNote = `You let the ${lcFirst(nameOf(f.s))} go off the dock.`; }
    showPanel(panelKind);
  }

  // ===========================================================================================
  // The market tab (the camera) and the menu entry
  // ===========================================================================================
  if (market && market.addTab) market.addTab({ id: 'camera', label: 'Camera', render: () => {
    const d = D(), p = WILD.camera.price, can = state.g.money >= p;
    if (d.cam) return `<div class="twl-tab"><p>You have your camera. Press ${kbd('3')} to take it in hand and click to raise it to your eye, anywhere: at the helm, on deck, ashore, swimming or diving. Dr Quayle, the naturalist, pays for good pictures of animals; places go in the album too. The journal (J) has the album and the requests.</p></div>`;
    return `<div class="twl-tab"><div class="twm-row"><div class="twm-name"><b>Camera</b><span>A small camera with a fixed lens and a bright optical viewfinder, sealed for spray and for use under water. Take pictures of animals and places for the journal and for Dr Quayle.</span></div>`
      + `<div class="twm-val${can ? '' : ' dim'}">${p}<small> coins</small></div><button class="${can ? 'go' : ''}" data-act="cam-buy" data-key="cam-buy">Buy</button></div></div>`;
  }, act: (a) => { if (a !== 'cam-buy') return undefined; const r = buyCamera(); return r.ok ? { note: 'The camera is yours. Press 3 to take it in hand, then click to raise it to your eye.' } : { note: r.reason, bad: true }; } });
  const menuEntry = { label: 'Camera', get sub() { return D().cam ? 'Photograph animals and places (tool 3)' : 'Sold at the market stall'; }, run: () => { if (menu && menu.onTitle) return; if (menu && menu.close) menu.close(); setTimeout(() => openCamera(), 0); } };
  function syncMenu() {
    if (!menu || !Array.isArray(menu.extras)) return;
    const want = !menu.onTitle, has = menu.extras.includes(menuEntry);
    if (want && !has) { menu.extras.push(menuEntry); if (menu.refresh) menu.refresh(); }
    else if (!want && has) { menu.extras.splice(menu.extras.indexOf(menuEntry), 1); if (menu.refresh) menu.refresh(); }
  }

  // ===========================================================================================
  // Journal pages: the photo album and requests, and the rescue log
  // ===========================================================================================
  if (journal && journal.addPage) {
    journal.addPage({ id: 'photos', label: 'Photos',
      count: () => [Object.keys(D().ph).length, Object.keys(D().ph).length + 0 || 1],
      html: () => {
        const d = D(), keys = Object.keys(d.ph).sort((a, b) => d.ph[b][0] - d.ph[a][0]);
        const nView = keys.filter((k) => k.startsWith('scene:')).length, nAnim = keys.length - nView;
        const what = `${nAnim} ${nAnim === 1 ? 'animal' : 'animals'}${nView ? ` and ${nView} ${nView === 1 ? 'place' : 'places'}` : ''}`;
        let h = `<div class="twl-j"><p class="q">${d.cam ? `${what} in your album. Pictures and rescues have earned ${Math.round(d.paid)} coins.` : 'Buy a camera at the market stall to take pictures of animals and places.'}</p>`;
        if (d.cam) {
          h += '<h3>Dr Quayle\'s requests</h3>';
          const lab = labNow(); if (lab) h += '<p class="q">You are near the ketch\'s lab bench: each request needs one star fewer, and research pays half as much again.</p>';
          if (!d.rq.open.length) h += '<p class="q">No requests just now.</p>';
          for (const id of d.rq.open) { const q = REQUESTS.find((r) => r.id === id); if (!q) continue; const sp = speciesById(q.s); const rar = (sp && sp.rarity) || 'common';
            h += `<div class="it"><b>${esc(nameOf(q.s))}</b><span>${esc(q.text)}</span><span class="q">${labStars(rar === 'rare' || rar === 'legendary' ? WILD.pay.requestStars - 1 : WILD.pay.requestStars, lab)} stars or more: ${labFee(WILD.pay.request[rar] ?? WILD.pay.request.common, lab)} coins.</span></div>`; }
          if (d.rq.done.length) h += `<p class="q">Requests done: ${d.rq.done.length}.</p>`;
        }
        if (keys.length) {
          h += '<h3>The album</h3><div class="alb">';
          for (const k of keys) { const r = d.ph[k], u = thumbs.get(k);
            h += `<figure>${u ? `<img src="${u}" alt="${esc(nameOf(k))}" width="${WILD.camera.thumbW}" height="${WILD.camera.thumbH}">` : '<div class="ph" aria-hidden="true"></div>'}<figcaption><b>${esc(nameOf(k))}</b><span>${'★'.repeat(r[1])}${'☆'.repeat(5 - r[1])} · day ${r[2]}</span></figcaption></figure>`; }
          h += '</div>';
        }
        return h + '</div>' + J_CSS;
      } });
    journal.addPage({ id: 'rescues', label: 'Rescue log',
      count: () => { const n = Object.values(D().res.n).reduce((a, b) => a + b, 0); return [n, Math.max(n, 1)]; },
      html: () => {
        const R = D().res, now = nowDay();
        let h = '<div class="twl-j">';
        const n = Object.values(R.n).reduce((a, b) => a + b, 0);
        h += `<p class="q">${n ? `${n} ${n === 1 ? 'animal' : 'animals'} helped.` : 'No rescues yet. Animals in trouble turn up now and then: a turtle in a net, a bird with a hook in its bill.'}</p>`;
        if (R.active) { const K = RESCUE_BY_ID[R.active.k], where = K.help === 'carer' && !R.carer ? ` The carer is at ${STATIONS[stationFor(K, R.active)].where}.` : ''; h += `<h3>Waiting for help</h3><div class="it"><b>${esc(K.name)}</b><span>${esc(K.problem)}</span><span class="q">${esc(K.how + where)}</span></div>`; }
        if (R.carry.length) h += `<h3>In the carrying box</h3>${R.carry.map((a) => `<div class="it"><b>${esc(RESCUE_BY_ID[a.k].name)}</b><span class="q">Take it to ${STATIONS[penOf(a)].where}.</span></div>`).join('')}`;
        for (const st of ['home', 'kelp']) { const pen = R.pen.filter((a) => penOf(a) === st); if (pen.length) h += `<h3>In ${st === 'kelp' ? 'the seal pen on Stillwater Rock' : 'the care pen'}</h3>${pen.map((a) => `<div class="it"><b>${esc(RESCUE_BY_ID[a.k].name)}</b><span>${esc(careNote(a, now))}</span></div>`).join('')}`; }
        if (R.log.length) {
          h += '<h3>The notebook</h3>';
          for (let i = R.log.length - 1; i >= 0; i--) { const e = R.log[i], K = RESCUE_BY_ID[e.k];
            const what = e.o === 'released' ? `Released on day ${e.d}${e.r ? `, found on day ${e.r}` : ''}` : e.o === 'pen' ? `Day ${e.d}, to the ${e.w === 'kelp' ? 'seal pen on Stillwater Rock' : 'care pen'}` : `Day ${e.d}, freed`;
            h += `<div class="it"><b>${esc(K.name)}</b><span class="q">${esc(what)}</span><span>"${esc(e.n)}"</span></div>`; }
        }
        return h + '</div>' + J_CSS;
      } });
  }

  // ===========================================================================================
  // Per frame
  // ===========================================================================================
  function update(dt, t) {
    T = state.paused ? T : t ?? T + dt;
    syncMenu();
    if (cardT > 0) { cardT -= dt; if (cardT <= 0) card.classList.remove('on'); }
    updateCamera(dt);
    if (state.paused) return;
    buildStubs(); updateStubs(); syncUses(); coopPublish(dt);
    updateRescue(dt, T);
  }
  D(); refillRequests();

  const api = {
    update,
    camera: { open: openCamera, close: closeCamera, toggle: () => (C.active ? (closeCamera(), false) : openCamera()), shoot, buy: buyCamera, look,
      get active() { return C.active; }, get zoom() { return C.zoom; }, set zoom(z) { C.zoom = clamp(+z || 1, WILD.camera.zoomMin, WILD.camera.zoomMax); },
      get owned() { return !!D().cam; }, get last() { return C.last; }, thumbs,
      tick: updateCamera },   // Phase 12 (1.3): the camera alone (lens, cooldown, subject line), which index.html runs away from home where update() is gated
    research: { get open() { return D().rq.open.map((id) => REQUESTS.find((q) => q.id === id)).filter(Boolean); }, get done() { return D().rq.done.slice(); }, all: REQUESTS, refill: refillRequests },
    rescue: { spawn: spawnRescue, clear() { const R = D().res; R.active = null; work = null; }, get active() { return D().res.active; }, act: actRescue, get working() { return !!work; }, get carrying() { return D().res.carry; },
      get pen() { return D().res.pen; }, get log() { return D().res.log; }, get carer() { return !!D().res.carer; }, penAction, penLabel, release: releaseFromPen,
      /** Phase 9: which pen ('home' or 'kelp') the animal in trouble needs, and the seal pen's spot on Stillwater Rock (searched on first ask). */
      get station() { const A = D().res.active; return A ? stationFor(RESCUE_BY_ID[A.k], A) : null; }, sealPen: () => sealBuilt() || sealPlace(),
      get model() { return rescueObj; }, get prompt() { return myPrompt; }, reachTo: () => (D().res.active ? reachTo(D().res.active) : null) },
    aquarium: { get place() { return placeOf('aquarium'); }, get fish() { return D().aq.fish; }, addFromBag: aqAddFromBag, addLive: aqAddLive, cap: aqCap, letGo: aqLetGo, collect: aqCollect, build: aqBuild,
      get takings() { return D().aq.tk; }, get visitorsPerDay() { return visitorsPerDay(D().aq.fish); }, day: aqDay, action: aqAction },
    place: placeOf, data: D, get panel() { return panelKind; }, closePanel, openPen, openAquarium,
    /** Dr Quayle pays for other work (birding.js surveys) through the same register: coins actually paid. */
    payResearch: (coins, why, speciesId = null, kind = 'survey') => pay(coins, why, speciesId, kind),
  };
  return api;
}

const CSS = `
.twl-vf{position:fixed;inset:6vh 6vw;z-index:30;pointer-events:none;display:none;font:13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eaf7ff}
.twl-vf.on{display:block}
.twl-vf .c{position:absolute;width:34px;height:34px;border:2px solid rgba(255,255,255,.85);filter:drop-shadow(0 0 2px rgba(0,0,0,.6))}
.twl-vf .tl{left:0;top:0;border-right:0;border-bottom:0}.twl-vf .tr{right:0;top:0;border-left:0;border-bottom:0}
.twl-vf .bl{left:0;bottom:0;border-right:0;border-top:0}.twl-vf .br{right:0;bottom:0;border-left:0;border-top:0}
.twl-vf .g{position:absolute;inset:0;background:linear-gradient(rgba(255,255,255,.16),rgba(255,255,255,.16)) 33.33% 0/1px 100% no-repeat,linear-gradient(rgba(255,255,255,.16),rgba(255,255,255,.16)) 66.66% 0/1px 100% no-repeat,linear-gradient(rgba(255,255,255,.16),rgba(255,255,255,.16)) 0 33.33%/100% 1px no-repeat,linear-gradient(rgba(255,255,255,.16),rgba(255,255,255,.16)) 0 66.66%/100% 1px no-repeat}
.twl-vf .sub{position:absolute;left:50%;top:10px;transform:translateX(-50%);font-weight:600;text-shadow:0 1px 3px rgba(0,0,0,.8)}
.twl-vf .zoom{position:absolute;right:12px;top:10px;text-shadow:0 1px 3px rgba(0,0,0,.8);font-variant-numeric:tabular-nums}
.twl-vf .hint{position:absolute;left:50%;bottom:4px;transform:translateX(-50%);margin:0;padding:5px 10px;border-radius:8px;background:rgba(8,30,46,.72);white-space:nowrap}
.twl-vf kbd{font:inherit;font-weight:600;color:#ffd27a}
.twl-vf .flash{position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none}
.twl-card{position:fixed;left:50%;bottom:118px;transform:translateX(-50%);z-index:31;display:none;flex-direction:column;gap:2px;max-width:min(420px,calc(100vw - 32px));padding:10px 14px;border-radius:10px;background:rgba(8,30,46,.88);color:#eaf7ff;font:13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;pointer-events:none}
.twl-card.on{display:flex}.twl-card b{font-size:15px}.twl-card .st{color:#ffd27a;letter-spacing:2px}.twl-card .pay{color:#8fe3b0}
.twl-pan{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;background:rgba(3,14,22,.45);font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eaf7ff}
.twl-in{width:min(460px,calc(100vw - 32px));max-height:calc(100vh - 48px);overflow:auto;box-sizing:border-box;padding:16px;border-radius:10px;background:rgba(8,30,46,.94);border:1px solid rgba(190,230,255,.18);display:flex;flex-direction:column;gap:8px}
.twl-in h2{margin:0;font-size:18px;font-weight:600}.twl-in p{margin:0}.twl-in .q{color:#a9cbe0}.twl-in .say{color:#ffd27a}.twl-in .note{color:#8fe3b0}
.twl-in .it{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.06)}
.twl-in .row{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
.twl-in button{font:inherit;color:#eaf7ff;background:rgba(255,255,255,.1);border:1px solid rgba(190,230,255,.2);border-radius:7px;padding:6px 11px;cursor:pointer;align-self:flex-start}
.twl-in button.go{background:#ffd27a;border-color:#ffd27a;color:#2a1c00;font-weight:600}.twl-in button:disabled{opacity:.5;cursor:default}
.twl-in button:focus-visible{outline:2px solid #ffd27a;outline-offset:2px}
.twl-tab p{margin:0;color:#a9cbe0}
`;
const J_CSS = `<style>.twl-j{display:flex;flex-direction:column;gap:.5em;color:#eaf7ff}.twl-j h3{margin:.6em 0 .1em;font-size:1.05em;font-weight:600}.twl-j .q{color:#a9cbe0;margin:0}
.twl-j .it{display:flex;flex-direction:column;gap:.15em;padding:.5em .7em;border-radius:8px;background:rgba(8,30,46,.6)}
.twl-j .alb{display:grid;grid-template-columns:repeat(auto-fill,minmax(10.5em,1fr));gap:.6em}.twl-j figure{margin:0;background:rgba(8,30,46,.6);border-radius:8px;overflow:hidden}
.twl-j figure img,.twl-j .ph{display:block;width:100%;height:auto;aspect-ratio:16/9;background:#0c2738}.twl-j figcaption{display:flex;flex-direction:column;padding:.35em .55em}.twl-j figcaption span{color:#ffd27a;font-size:.88em}</style>`;

// Tidewright birding (Phase 6 wave 2, agent birding): spotting, the life list, surveys and storm-blown visitors.
//   const birding = createBirding({ state, birds, wildlife, journal, menu, camera, player, boat, world, weather, net, renderer, islandLife })
//   birding.update(dt, t)        once per frame after wildlife.update (also while paused: it puts the glasses away)
//   birding.open(kind) / close() kind 'bino' (binoculars, anywhere) or 'scope' (the spotting scope, on deck only)
//   birding.active / kind / zoom / target    the glasses and what they are on ({ id, name, dist, known, hold })
//   birding.hint(K)              the hint bar's line while the glasses are up ('' otherwise)
//   birding.nameFor(id)          a bird's name, or "an unknown tern" if you have never seen one (the camera's label too)
//   birding.shopHtml() / shopAct(a, d)   Elowen's chandlery at Gullhaven sells the optics (town.js hook)
//   birding.data()               the saved record (state.g.birding)
// Wiring (small hooks): birds.js (setHooks: every call, and the Birds page drawn as the life list; each(); see(); spawnVisitor()),
// wildlife.js (the camera's 'photo' event, nameFor and payResearch; the camera itself is photocam.js's first-person view, tool 3,
// and raising it puts the glasses down: the glasses spot and name, the camera takes the picture), journal.js (addSets: the bird sets on Rewards), town.js
// (the chandlery shelf), map.js (world.mapPlaces with the 'bird' and 'bird-rumour' icons), index.html (create, update, hint bar).
//
// 1. Spotting. Binoculars (8x) or a spotting scope on its deck mount (22x). The wheel zooms. Hold a bird near the middle of the
//    view and keep still: after a short look you know what kind of bird it is ("a tern", "an unknown tern" if you have never
//    seen one); keep looking and you identify it, and it goes on your life list. A bird too small in the glass cannot be told.
//    A call you hear from a bird you cannot see gives a quiet line in the hint stack: "A laughing gull calling to the north-east."
// 2. The life list (state.g.birding.life): first day, place and time of day, and the best picture of each species in up to four
//    poses (perched, in flight, diving or feeding, at the nest; no nest picture for a bird that does not nest here), rated in stars by
//    wildlife.js's scorePhoto. The Birds journal page shows it with the field notes (bird-notes.js): where, best time, how to tell it,
//    its call and Dr Quayle's note.
// 3. Reasons to go out: dawn and dusk (more calling, flights to and from the roosts, the night herons come out), and the thirteen rare
//    visitors of the field notes (storm-blown northern and ocean birds, and an escaped scarlet macaw). After a storm one may turn up for
//    a day or two; a rumour and a dashed ring on the map say where to look.
// 4. Dr Quayle's bird surveys, one per species from the field notes: count birds with the glasses, photograph one (in a pose), or find
//    and name one. Paid through wildlife.js's research payment. The five bird sets of the notes, the whole list and the photographer
//    set are on the journal's Rewards page.
// 5. Co-op: your sightings and pictures are your own. A rare bird a friend identifies shows on your map for a few hours.
// Nothing allocates per frame: the scan over the birds reuses one callback and a few vectors.
import * as THREE from 'three';
import { BIRDS, BIRD_BY_ID, BIRD_LIST, silhouette } from './birds.js';
import { BIRD_NOTES, NOTE_RUMOURS } from './bird-notes.js';
import { ISLANDS } from './atlas.js';
import { saveStore } from './save-store.js';   // Phase 9: files with Steam Cloud in the desktop app, localStorage on the web link
import { chandRow } from './chandlery-ui.js';   // the chandlery's one table row (Buy button, price, what is missing)

// =============================================================================================
// Every number in one table (the economy agent tunes these)
// =============================================================================================
export const BIRDING = {
  optics: {
    bino: { name: 'Binoculars', price: 180, zoom: [2, 8], reach: 450, text: 'A pair of brass binoculars, eight times. Name the birds you see and count a colony from a distance.' },
    scope: { name: 'Spotting scope', price: 650, zoom: [6, 22], reach: 1100, text: 'A long brass scope on a swivel mount for the rail. Twenty-two times: a bird a kilometre off, from the deck of your boat.' },
  },
  look: { glimpse: 0.7, identify: 1.8, steady: 0.3, aim: 0.16, minSize: 0.012, countRing: 0.75, countSteady: 0.4 },
  sight: { res: 16, minShare: 0.3, every: 0.35, gap: 0.25, countGap: 0.12, body: 0.25, skip: 0.4 },   // line of sight: a 16 x 16 look at the bird's body (radius body x size); 30 % must be in view; nothing within skip x size of it counts
  hear: { range: 90, perKind: 25, gap: 7, show: 5 },
  dawn: [5.3, 7.8], dusk: [17.0, 19.8], chorusEvery: 2.2,   // game hours; at dawn and dusk the birds near you call more (s between extra calls)
  vagrant: { dayChance: 0.05, stormChance: 0.5, stormDays: 2, stayDays: [1, 2], near: 2400, rumourJitter: 350 },
  survey: { open: 2, countShare: 0.8, countMin: 3, countReach: 500, pay: { common: 50, uncommon: 80, rare: 120, vagrant: 140 }, stars: { common: 3, uncommon: 3, rare: 2, vagrant: 2 } },
  sets: { sea: 600, shore: 600, land: 600, prey: 400, rare: 1500, all: 3000, photo: 800, photoNeed: 25, photoStars: 3 },
  coop: { showHours: 8 },
  thumb: { w: 120, h: 68, keep: 140 },
};

// =============================================================================================
// Pure rules (node-tested: tests/birding/rules.mjs)
// =============================================================================================
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** What a birder calls a bird before knowing the species. */
export const FAMILY = {
  gull: 'gull', kittiwake: 'gull', laughing: 'gull', tern: 'tern', sooty: 'tern', whitetern: 'tern', royaltern: 'tern', sandwich: 'tern', bridled: 'tern',
  noddy: 'noddy', blacknoddy: 'noddy', tropicbird: 'tropicbird', redtropic: 'tropicbird', shearwater: 'shearwater', audubon: 'shearwater', petrel: 'storm petrel',
  albatross: 'albatross', skua: 'dark seabird', frigate: 'frigatebird', booby: 'booby', redfoot: 'booby', masked: 'booby', gannet: 'booby', cormorant: 'cormorant',
  pelican: 'pelican', puffin: 'auk', guillemot: 'auk', macaw: 'parrot', amazon: 'parrot', hawk: 'hawk', osprey: 'hawk', caracara: 'falcon', peregrine: 'falcon',
  kestrel: 'falcon', swift: 'swift', kingfisher: 'kingfisher', heron: 'heron', egret: 'heron', reddish: 'heron', tricolor: 'heron', littleblue: 'heron',
  greenheron: 'heron', nightheron: 'heron', ibis: 'ibis', spoonbill: 'wading bird', woodstork: 'stork', flamingo: 'flamingo', sanderling: 'sandpiper',
  turnstone: 'sandpiper', whimbrel: 'curlew', plover: 'plover', oystercatcher: 'shorebird', stilt: 'shorebird', hermit: 'hummingbird', emerald: 'hummingbird',
  bananaquit: 'small songbird', warbler: 'warbler', honeycreeper: 'tanager', kiskadee: 'flycatcher', ani: 'cuckoo', cuckoo: 'cuckoo', wcpigeon: 'pigeon',
  zenaida: 'dove', woodpecker: 'woodpecker',
};
export const familyOf = (id) => FAMILY[id] || 'bird';
export const withArticle = (noun) => `${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`;
/** The name for a bird: its species if you have seen one before, else "an unknown tern". */
export function nameFor(id, known) {
  const B = BIRD_BY_ID[id]; if (!B) return 'A bird';
  return known ? B.name : `An unknown ${familyOf(id)}`;
}
/** The life-list group of a species, the journal set of the field notes: 'sea', 'shore', 'land', 'prey' or 'rare' (rare visitors). */
export function groupOf(B) {
  const N = BIRD_NOTES[B.id]; if (N) return N.grp;
  if (B.grp) return B.grp;
  return B.vagrant ? 'rare' : B.kit === 'wader' ? 'shore' : B.kit === 'land' ? 'land' : 'sea';
}
export const GROUPS = ['sea', 'shore', 'land', 'prey', 'rare'];
export const GROUP_NAMES = { sea: 'Seabirds', shore: 'Shore and waders', land: 'Island and forest birds', prey: 'Birds of prey', rare: 'Rare visitors' };
/** The pose of a picture from what the bird was doing: 'perch', 'flight', 'feed' (diving or feeding) or 'nest' (at the nest, or with young). */
export function poseOf(st, atNest = false) {
  if (atNest) return 'nest';
  if (/^(dive|stoop|hover|under|dip|strike|swallow|swim|lineup|probe|stalk|patter|go)$/.test(st || '')) return 'feed';
  if (/^(fly|takeoff|up|land|alight|runup|circle|pull|back|hop|mob|sitdown)$/.test(st || '')) return 'flight';
  return 'perch';
}
export const POSES = [['perch', 'Perched'], ['flight', 'In flight'], ['feed', 'Diving or feeding'], ['nest', 'At the nest']];
/** The poses a species can be pictured in here: no nest pose for a bird that does not nest in these islands (the field notes). */
export function posesFor(id) { const N = BIRD_NOTES[id]; return (N ? !N.nest : BIRD_BY_ID[id]?.region) ? POSES.slice(0, 3) : POSES; }
/** Eight-point compass word for a direction (north is -z, as on the map). */
export function compassWord(dx, dz) {
  const a = (Math.atan2(dx, -dz) / TAU * 8 + 8.5) % 8 | 0;
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][a];
}
/** 'dawn', 'day', 'dusk' or 'night' for a game hour. */
export function partOfDay(h) {
  if (h >= BIRDING.dawn[0] && h < BIRDING.dawn[1]) return 'dawn';
  if (h >= BIRDING.dusk[0] && h < BIRDING.dusk[1]) return 'dusk';
  return h >= BIRDING.dawn[1] && h < BIRDING.dusk[0] ? 'day' : 'night';
}
/** When each bird is best found (the field notes). */
export function whenFor(B) {
  const N = BIRD_NOTES[B.id]; if (N) return N.when;
  return B.vagrant ? 'Only now and then, after a storm.' : 'Dawn and dusk are best, when birds call and move.';
}

/** Where the rare visitors turn up (the field notes' places): the island, how far off its shore (inland: a share of its radius,
 *  over the land), how the bird behaves (birds.js spawnVisitor) and the rumour you hear. kittiwake, petrel and macaw: the notes' own rumours.
 *  The cold-water birds (kittiwake, albatross, skua, gannet, great cormorant, puffin, guillemot) only turn up in the cool green water of
 *  the kelp forest round Stillwater Rock (Phase 9: the home sea is warm; surfacelife-rules.js SURFACE.cold), never off the warm islands. */
export const VAGRANTS = {
  gull: { isle: 'cliffs', off: 120, how: 'dip', rumour: 'A big pale gull with pink legs has been standing on the Gullhaven quay since the northerly. The laughing gulls give it room.' },
  kittiwake: { isle: 'kelprock', off: 300, how: 'dip', rumour: NOTE_RUMOURS.kittiwake },
  whitetern: { isle: 'cays', off: 350, how: 'dip', rumour: 'A small white tern with a black eye has been hovering off the Lantern Cays. Against the sky it looks almost see-through.' },
  shearwater: { isle: 'whalebone', off: 900, how: 'soar', rumour: 'A big shearwater with a wedge-shaped tail has been seen gliding far out beyond Whalebone. It was gone by the next tack.' },
  petrel: { isle: 'whalebone', off: 500, how: 'patter', rumour: NOTE_RUMOURS.petrel },
  albatross: { isle: 'kelprock', off: 520, how: 'soar', rumour: 'Fishermen talk of a huge white bird gliding over the cold water by Stillwater Rock without a wingbeat. The storm must have carried it a very long way.' },
  skua: { isle: 'kelprock', off: 400, how: 'wheel', rumour: 'A heavy brown bird has been chasing the boobies over the kelp at Stillwater Rock until they drop their fish. Nobody here has seen one before.' },
  gannet: { isle: 'kelprock', off: 450, how: 'plunge', rumour: 'There is a big white booby with black wingtips and a yellow head diving in the cool water off Stillwater Rock. The northerly brought it.' },
  cormorant: { isle: 'kelprock', off: 60, how: 'surf', rumour: 'A large dark cormorant with a white chin has been diving below Stillwater Rock, where the water runs cold. The fishermen say it is not one of ours.' },
  puffin: { isle: 'kelprock', off: 350, how: 'surf', rumour: 'A small black and white bird with a striped bill is riding the swell over the kelp beyond Stillwater Rock. It dives when a boat comes near.' },
  guillemot: { isle: 'kelprock', off: 250, how: 'surf', rumour: 'A dark-backed diving bird with a dagger of a bill is sitting on the cold green water below Stillwater Rock. It looks lost.' },
  macaw: { isle: 'volcano', inland: 0.45, how: 'wheel', rumour: NOTE_RUMOURS.macaw + ' Some say a Gullhaven trader lost a macaw last season.' },
  kingfisher: { isle: 'mangrove', off: 40, how: 'hover', rumour: 'A blue and white kingfisher with a white collar has been diving in the Tangle Isles channels. It is a long way from its own islands.' },
};
export const VAGRANT_IDS = Object.keys(VAGRANTS);
/** The visitor of a game day, or null: deterministic from the day (every player in a co-op game gets the same one) and the storm. */
export function vagrantFor(day, stormy) {
  const rng = mulberry((day | 0) * 7919 + 104729);
  const chance = stormy ? BIRDING.vagrant.stormChance : BIRDING.vagrant.dayChance;
  if (rng() >= chance) return null;
  const id = VAGRANT_IDS[(rng() * VAGRANT_IDS.length) | 0], V = VAGRANTS[id], I = ISLANDS.find((q) => q.id === V.isle);
  const a = rng() * TAU, d = V.inland ? I.r * V.inland * (0.8 + rng() * 0.4) : I.r + V.off * (0.8 + rng() * 0.4), [s0, s1] = BIRDING.vagrant.stayDays;
  return { id, day: day | 0, until: (day | 0) + s0 + Math.round(rng() * (s1 - s0)), x: Math.round(I.x + Math.sin(a) * d), z: Math.round(I.z + Math.cos(a) * d),
    rx: Math.round((rng() - 0.5) * 2 * BIRDING.vagrant.rumourJitter), rz: Math.round((rng() - 0.5) * 2 * BIRDING.vagrant.rumourJitter) };
}

/** Dr Quayle's bird surveys, one per species, from the field notes' survey line. kind 'count': count that bird near the island the line
 *  names with the glasses held steady; 'photo': a picture of it with enough stars (in a pose when the line asks for one); 'watch': find
 *  it and name it with the glasses. A rare visitor's survey is offered only while that visitor is here. */
const ISLE_NAMES = [['Driftwood Key', 'home'], ['Palm Ring', 'atoll'], ['Emberpeak', 'volcano'], ['Tangle Isles', 'mangrove'], ['Gullhaven', 'cliffs'], ['Lantern Cays', 'cays'], ['Stillwater Rock', 'kelprock'], ['Whalebone', 'whalebone']];
export function surveyKind(text) { return /\bcount\b/i.test(text) ? 'count' : /\bphotograph\b/i.test(text) ? 'photo' : 'watch'; }
export function surveyPose(text) {
  if (/\bnest\b/i.test(text)) return 'nest';
  if (/\b(feeding|fishing|hunting|lifting|taking a crab|catches)\b/i.test(text)) return 'feed';
  if (/\b(in flight|banking|hovering|landing|circling|crossing|passes|spread wings|open wing)\b/i.test(text)) return 'flight';
  if (/\b(braced|resting|settle)\b/i.test(text)) return 'perch';
  return null;
}
export const SURVEYS = BIRDS.filter((B) => BIRD_NOTES[B.id]).map((B) => {
  const N = BIRD_NOTES[B.id], kind = surveyKind(N.survey), isle = (ISLE_NAMES.find(([n]) => N.survey.includes(n)) || [null, null])[1], S = BIRDING.survey;
  const pose = kind === 'photo' ? surveyPose(N.survey) : null;
  return { id: 'sv-' + B.id, kind, bird: B.id, isle, pose: pose === 'nest' && !N.nest ? null : pose, stars: S.stars[N.rarity] ?? 3, pay: S.pay[N.rarity] ?? 60, text: N.survey, rare: N.grp === 'rare' };
});
/** Does a picture (species id, pose, stars) meet a photo survey? */
export function surveyMet(S, id, pose, stars) {
  if (S.kind !== 'photo' || stars < (S.stars ?? 1)) return false;
  if (S.pose && S.pose !== pose) return false;
  return S.bird === id;
}
/** The bird sets for the journal's Rewards page (the field notes' five groups, the whole list and the photographer), from the life list and best stars. */
export function birdSets(lifeIds, bestStars = {}) {
  const have = new Set(lifeIds), T = BIRDING.sets, out = [];
  const grp = (g) => BIRD_LIST.filter((B) => groupOf(B) === g);
  const add = (id, name, desc, list, money) => out.push({ id, name, desc, have: list.filter((B) => have.has(B.id)).length, need: list.length, money });
  add('b-sea', 'Seabirds', 'See every seabird of these waters.', grp('sea'), T.sea);
  add('b-shore', 'Shore and waders', 'See every wader and shorebird.', grp('shore'), T.shore);
  add('b-land', 'Island and forest birds', 'See every bird of the forests, gardens and mangroves.', grp('land'), T.land);
  add('b-prey', 'Birds of prey', 'See every hawk, falcon and osprey of the islands.', grp('prey'), T.prey);
  add('b-rare', 'Rare visitors', 'See every rare visitor: storm-blown birds and one escaped parrot.', grp('rare'), T.rare);
  add('b-all', 'The whole list', 'See every bird on the list, the rare visitors too.', BIRD_LIST, T.all);
  const good = BIRD_LIST.filter((B) => (bestStars[B.id] | 0) >= T.photoStars).length;
  out.push({ id: 'b-photo', name: 'Bird photographer', desc: `Take a picture with ${T.photoStars} stars or more of ${T.photoNeed} kinds of bird.`, have: Math.min(good, T.photoNeed), need: T.photoNeed, money: T.photo });
  return out;
}
/** A valid state.g.birding (an old save has none). Changes and returns g.birding. */
export function birdingData(g) {
  let D = g.birding; if (!D || typeof D !== 'object' || Array.isArray(D)) D = g.birding = {};
  if (!D.opt || typeof D.opt !== 'object') D.opt = { bino: 0, scope: 0 };
  if (!D.life || typeof D.life !== 'object') D.life = {};
  if (!D.ph || typeof D.ph !== 'object') D.ph = {};
  if (!D.sv || typeof D.sv !== 'object') D.sv = {};
  if (!Array.isArray(D.sv.open)) D.sv.open = []; if (!Array.isArray(D.sv.done)) D.sv.done = [];
  if (!Number.isFinite(D.storm)) D.storm = -99;
  if (!Number.isFinite(D.paid)) D.paid = 0;
  if (!Array.isArray(D.heard)) D.heard = [];   // the days whose visitor rumour you have heard
  return D;
}
const PLACE_OPEN = 'the open sea';
/** The place a bird was seen: the nearest island within 700 m of its shore, else the open sea. Returns an island id or 'sea'. */
export function placeAt(x, z) {
  let best = 'sea', bd = 1e9;
  for (const I of ISLANDS) { const d = Math.hypot(x - I.x, z - I.z) - I.r; if (d < 700 && d < bd) { bd = d; best = I.id; } }
  return best;
}
export const placeName = (id) => (!id ? 'place not noted' : id === 'sea' ? PLACE_OPEN : (ISLANDS.find((I) => I.id === id) || { name: PLACE_OPEN }).name);
/** "First seen on day 3, Palm Ring, at dawn" from a life-list record [day, place, hour] (hour -1: not noted). */
export function firstSeenText(rec) {
  const p = rec[2] >= 0 ? partOfDay(rec[2]) : '';
  return `First seen on day ${rec[0]}, ${placeName(rec[1])}${p === 'day' ? ', by day' : p === 'night' ? ', at night' : p ? `, at ${p}` : ''}`;
}

// =============================================================================================
// The module
// =============================================================================================
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lcFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const THUMB_KEY = 'tidewright.birdposes.v1';

export function createBirding({ state, birds, wildlife = null, journal = null, menu = null, camera, player, boat = null, world = null, weather = null, net = null, renderer = null, islandLife = null } = {}) {
  let Dc = null;
  const D = () => { if (!Dc || state.g.birding !== Dc) Dc = birdingData(state.g); return Dc; };
  const known = (id) => { const g = state.g.birds; return !!(g && Array.isArray(g[id])); };
  let T = 0;
  const hour = () => (state.hour ? state.hour() : 12);
  const day = () => state.g.day | 0;

  // ---------------------------------------------------------------------------------------------
  // Thumbnails of the pose pictures (this browser, or the desktop app's save folder, like the camera's album)
  // ---------------------------------------------------------------------------------------------
  const thumbs = new Map();
  try { const o = JSON.parse(saveStore.getItem(THUMB_KEY) || '{}'); if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if (typeof v === 'string' && v.startsWith('data:image/')) thumbs.set(k, v); } catch (e) { /* storage blocked */ }
  function saveThumbs() { try { saveStore.setItem(THUMB_KEY, JSON.stringify(Object.fromEntries([...thumbs.entries()].slice(-BIRDING.thumb.keep)))); } catch (e) { /* full or blocked */ } }
  function grabThumb() {
    if (!renderer || !renderer.domElement) return null;
    try {
      const src = renderer.domElement, W0 = BIRDING.thumb.w, H0 = BIRDING.thumb.h, c = document.createElement('canvas'); c.width = W0; c.height = H0;
      const a = src.width / src.height, b = W0 / H0; let sw = src.width, sh = src.height, sx = 0, sy = 0;
      if (a > b) { sw = src.height * b; sx = (src.width - sw) / 2; } else { sh = src.width / b; sy = (src.height - sh) / 2; }
      c.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, W0, H0);
      return c.toDataURL('image/jpeg', 0.7);
    } catch (e) { return null; }
  }

  // ---------------------------------------------------------------------------------------------
  // DOM: the glasses' view and the quiet "heard" line
  // ---------------------------------------------------------------------------------------------
  const css = document.createElement('style'); css.textContent = CSS; document.head.appendChild(css);
  const vw = document.createElement('div'); vw.className = 'twbd-view'; vw.setAttribute('aria-hidden', 'true');
  vw.innerHTML = '<i class="mask"></i><i class="ring"></i><i class="cross"></i><b class="id"></b><span class="sub"></span><span class="zoom"></span><span class="count"></span>';
  const heardEl = document.createElement('div'); heardEl.className = 'twbd-heard'; heardEl.setAttribute('role', 'status'); heardEl.setAttribute('aria-live', 'polite');
  document.body.append(vw, heardEl);
  const vId = vw.querySelector('.id'), vSub = vw.querySelector('.sub'), vZoom = vw.querySelector('.zoom'), vCount = vw.querySelector('.count');
  let heardT = 0, idCache = '', subCache = '', zoomCache = '', countCache = '';
  function setText(el, txt, key) { if (txt !== key) el.textContent = txt; return txt; }
  function quiet(text) { heardEl.textContent = text; heardEl.classList.add('on'); heardT = BIRDING.hear.show; }

  // ---------------------------------------------------------------------------------------------
  // 1. The glasses
  // ---------------------------------------------------------------------------------------------
  const G = { active: false, kind: 'bino', zoom: 8, lensBase: null, lastFov: null, target: null, hold: 0, still: 0, lastId: '', fwd: new THREE.Vector3(), fwdOk: false, turn: 0 };
  const tgt = { id: '', name: '', dist: 0, known: false, hold: 0, family: '', identified: false, who: null, x: 0, z: 0 };   // reused (who: the very bird)
  const onDeck = () => !!player && (player.mode === 'helm' || player.mode === 'crew') && !player.indoors;
  function canUse(kind) {
    const d = D();
    if (kind === 'scope') { if (!d.opt.scope) return 'You have no spotting scope. Elowen\'s chandlery in Gullhaven sells one.'; if (!onDeck()) return 'The spotting scope is mounted on the rail: use it on deck.'; }
    else if (!d.opt.bino) return 'You have no binoculars. Elowen\'s chandlery in Gullhaven sells them.';
    if (player && (player.mode === 'dive' || player.mode === 'swim' || player.indoors)) return 'Not here: go up on deck or ashore.';
    if (camera.position.y < -0.1) return 'Not under water.';
    return '';
  }
  function say(s) { if (player && player.say) player.say(s, T); else state.emit('message', s); }
  function open(kind = 'bino') {
    if (G.active) return true;
    const why = canUse(kind); if (why) { say(why); return false; }
    if (wildlife && wildlife.camera && wildlife.camera.active) wildlife.camera.close();
    const O = BIRDING.optics[kind]; G.active = true; G.kind = kind; G.zoom = O.zoom[1]; G.lensBase = camera.fov; G.lastFov = camera.fov; G.hold = 0; G.still = 0; G.lastId = ''; G.target = null; G.fwdOk = false;
    vw.classList.add('on'); vw.classList.toggle('scope', kind === 'scope');
    return true;
  }
  function close() {
    if (!G.active) return;
    G.active = false; vw.classList.remove('on'); G.target = null; tgt.id = '';
    if (G.lensBase != null && camera.fov === G.lastFov) { camera.fov = G.lensBase; camera.updateProjectionMatrix(); }   // camera.js gets its lens back
    G.lensBase = null; G.lastFov = null;
  }
  function applyLens() {
    if (camera.fov !== G.lastFov) G.lensBase = camera.fov;   // camera.js changed the lens: follow it
    const f = G.lensBase / G.zoom; if (Math.abs(camera.fov - f) > 1e-6) { camera.fov = f; camera.updateProjectionMatrix(); }
    G.lastFov = camera.fov;
  }
  window.addEventListener('wheel', (e) => { if (!G.active) return; e.stopImmediatePropagation(); e.preventDefault(); const Z = BIRDING.optics[G.kind].zoom; G.zoom = clamp(G.zoom * (e.deltaY > 0 ? 1 / 1.15 : 1.15), Z[0], Z[1]); }, { capture: true, passive: false });
  window.addEventListener('keydown', (e) => { if (G.active && e.code === 'Escape' && !e.repeat) { e.stopImmediatePropagation(); e.preventDefault(); close(); } }, true);

  // the scan: the bird nearest the middle of the view that is big enough to tell, and the count of a survey colony
  const _v = new THREE.Vector3(), _f = new THREE.Vector3();
  const S = { best: null, bestD: 0, bestR: 0, tanH: 1, reach: 450, count: null, counting: false, cx: 0, cz: 0, cr2: 0 };
  let counted = new Set(), countFor = '', countProbeT = 0; const cands = [];   // cands: [bird, distance, ...] in the count ring this frame, not yet counted
  function scanOne(a, Bc) {
    if (!a.vis || a.B.hidden) return;
    const cp = camera.position, dx = a.x - cp.x, dy = a.y - cp.y, dz = a.z - cp.z;
    const along = dx * _f.x + dy * _f.y + dz * _f.z; if (along <= 0.5 || along > S.reach) return;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > S.reach) return;
    _v.set(a.x, a.y + 0.2 * a.s, a.z).project(camera);
    const nx = _v.x * camera.aspect, ny = _v.y, r = Math.hypot(nx, ny);   // distance from the middle, in frame heights
    if (r > 1.0) return;
    const size = (0.5 * a.s) / (d * S.tanH);   // the bird's size as a share of the frame height
    if (S.counting && a.B.id === S.count && (!S.cr2 || countTotal === 0 || (a.x - S.cx) ** 2 + (a.z - S.cz) ** 2 < S.cr2) && r < BIRDING.look.countRing && size > BIRDING.look.minSize * 0.6 && !counted.has(a)) { if (cands.length < 64) cands.push(a, d); }   // (counted once it is in sight: countLook)
    if (r < BIRDING.look.aim && size > BIRDING.look.minSize * 0.5 && (!S.best || r < S.bestR)) { S.best = a; S.bestR = r; S.bestD = d; }
  }
  // Line of sight. Only for the bird held in the middle, at most a few times a second: render a tiny view (16 x 16) from the eye
  // straight at the bird with the far plane just short of it, birds, sea and sky hidden. Every pixel that something drew is
  // something between you and the bird. A bird half behind a post is still in sight; one wholly behind a hut or a hill is not.
  const SI = { a: null, t: -1e9, last: -1e9, share: 1, rt: null, cam: null, buf: null, hide: null, probes: 0, lastShare: 1 };
  const HIDE = ['tw-water', 'tw-sky', 'tw-sky-dome', 'tw-clouds', 'tw-stars', 'tw-weather', 'tw-spray', 'tw-bluewater', 'schools-spray', 'schools-foam', 'player', 'spear-aim', 'tw-zones', 'tw-spray-fx', 'tw-rainrings-fx'];
  const _cc = new THREE.Color();
  function sightShare(a, d) {
    const scene = birds.group && birds.group.parent; if (!renderer || !scene || !renderer.setRenderTarget) return 1;
    const C = BIRDING.sight, n = C.res;
    if (!SI.rt) { SI.rt = new THREE.WebGLRenderTarget(n, n); SI.cam = new THREE.PerspectiveCamera(10, 1, 0.1, 100); SI.buf = new Uint8Array(n * n * 4); }
    if (!SI.hide || SI.hide.some((o) => o && !o.parent)) SI.hide = HIDE.map((nm) => scene.getObjectByName(nm)).filter(Boolean);
    const r = C.body * a.s, cam = SI.cam;
    cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(r / d)); cam.near = Math.min(0.1, d * 0.05); cam.far = Math.max(cam.near + 0.01, d - C.skip * a.s); cam.updateProjectionMatrix();
    cam.position.copy(camera.position); cam.lookAt(a.x, a.y + 0.2 * a.s, a.z); cam.updateMatrixWorld();   // (the scene's matrices are as the last frame left them)
    const vis = []; for (const o of SI.hide) { vis.push(o.visible); o.visible = false; } const bv = birds.group.visible; birds.group.visible = false;
    const bg = scene.background, prevRT = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate, ca = renderer.getClearAlpha(); renderer.getClearColor(_cc);
    const mwa = scene.matrixWorldAutoUpdate; scene.background = null; scene.matrixWorldAutoUpdate = false; renderer.shadowMap.autoUpdate = false;   // (fog stays: the same shaders as the main view, nothing new to compile)
    try {
      renderer.setRenderTarget(SI.rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, cam);
      renderer.readRenderTargetPixels(SI.rt, 0, 0, n, n, SI.buf);
    } finally {
      renderer.setRenderTarget(prevRT); renderer.setClearColor(_cc, ca); renderer.shadowMap.autoUpdate = auto; scene.background = bg; scene.matrixWorldAutoUpdate = mwa;
      SI.hide.forEach((o, i) => { o.visible = vis[i]; }); birds.group.visible = bv;
    }
    let inside = 0, open = 0; const h = (n - 1) / 2;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if ((x - h) ** 2 + (y - h) ** 2 > (h + 0.5) ** 2) continue; inside++; if (SI.buf[(y * n + x) * 4 + 3] < 128) open++; }
    SI.probes++; return inside ? open / inside : 1;
  }
  function inSight(a, d) {
    const C = BIRDING.sight;
    if (a === SI.a && T - SI.t < C.every) return SI.share >= C.minShare;   // the last look at this bird still holds
    if (T - SI.last < C.gap) return a === SI.a && SI.share >= C.minShare;     // too soon for another look: a new bird waits for it
    SI.a = a; SI.t = SI.last = T; SI.share = SI.lastShare = sightShare(a, d);
    return SI.share >= C.minShare;
  }
  // Counting needs line of sight too (a bird behind a hut or a hill is not counted): one look at one candidate every countGap
  // seconds, the one in the ring that has waited longest (rotating), counted when enough of it is in view.
  let countPick = 0;
  function countLook(dt) {
    if ((countProbeT -= dt) > 0 || !cands.length) return;
    countProbeT = BIRDING.sight.countGap;
    const n = cands.length >> 1, i = countPick++ % n, a = cands[2 * i], d = cands[2 * i + 1];
    if (sightShare(a, d) >= BIRDING.sight.minShare) counted.add(a);
  }
  function countSurvey() {
    const d = D();
    for (const id of d.sv.open) { const Q = SURVEYS.find((s) => s.id === id); if (Q && Q.kind === 'count') return Q; }
    return null;
  }
  function countArea(Q) {   // the island the survey names, with a margin of water round it (S.cr2 0: anywhere)
    const I = Q.isle && ISLANDS.find((q) => q.id === Q.isle);
    if (I) { S.cx = I.x; S.cz = I.z; S.cr2 = (I.r + BIRDING.survey.countReach) ** 2; } else S.cr2 = 0;
  }
  let totalN = 0;
  function totalOne(a) { if (a.B.id === S.count && (!S.cr2 || (a.x - S.cx) ** 2 + (a.z - S.cz) ** 2 < S.cr2)) totalN++; }
  function colonyTotal() { totalN = 0; birds.each(totalOne); return totalN; }
  let countTotal = 0, countTotalT = 0;
  function updateGlasses(dt) {
    if (!G.active) return;
    if (state.paused || canUse(G.kind)) { close(); return; }
    applyLens();
    camera.updateMatrixWorld(); camera.getWorldDirection(_f);
    if (G.fwdOk && dt > 0) { const c = clamp(_f.dot(G.fwd), -1, 1); G.turn = Math.acos(c) / dt; } else G.turn = 0;
    G.fwd.copy(_f); G.fwdOk = true;
    const steady = G.turn < BIRDING.look.steady / Math.max(1, G.zoom / 4);
    G.still = steady ? G.still + dt : 0;
    S.best = null; S.bestR = 1e9; S.tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2); S.reach = BIRDING.optics[G.kind].reach;
    const Q = countSurvey(); S.counting = !!Q && G.still > BIRDING.look.countSteady; S.count = Q ? Q.bird : null; if (Q) countArea(Q);
    if (Q && countFor !== Q.id) { countFor = Q.id; counted = new Set(); countTotal = 0; }
    cands.length = 0; birds.each(scanOne); if (S.counting) countLook(dt);
    // the target (if it is not hidden behind something): hold it steady to know the kind of bird, longer to identify it
    const a = S.best && inSight(S.best, S.bestD) ? S.best : null;
    if (a && a === G.target && steady) G.hold += dt; else { G.target = a; G.hold = 0; }
    let idText = '', subText = '';
    if (a) {
      const B = a.B, size = (0.5 * a.s) / (S.bestD * S.tanH), big = size > BIRDING.look.minSize;
      tgt.who = a; tgt.x = a.x; tgt.z = a.z; tgt.id = B.id; tgt.dist = S.bestD; tgt.hold = G.hold; tgt.family = familyOf(B.id); tgt.known = known(B.id);
      tgt.identified = tgt.known && G.hold >= BIRDING.look.glimpse;
      if (!big) { idText = 'Too far to tell'; subText = `${Math.round(S.bestD)} m. Zoom in or get closer.`; }
      else if (G.hold < BIRDING.look.glimpse) { idText = 'Hold steady…'; subText = `${Math.round(S.bestD)} m`; }
      else if (tgt.known) { idText = B.name; subText = `${Math.round(S.bestD)} m · ${B.latin}`; }
      else if (G.hold < BIRDING.look.identify) { idText = `${withArticle('unknown ' + tgt.family).replace(/^a/, 'A')}`; subText = `${Math.round(S.bestD)} m · keep watching it`; }
      else { birds.see(B.id); noteLife(B.id, a.x, a.z); idText = B.name; subText = 'New on your life list'; tgt.known = true; tgt.identified = true; }
      if (tgt.identified) { watched(B.id); if (G.lastId !== B.id) { G.lastId = B.id; state.emit('bino-id', B.id, groupOf(B), BIRD_LIST.length); } }   // achievements.js
      tgt.name = idText;
    } else tgt.id = '';
    idCache = setText(vId, idText, idCache); subCache = setText(vSub, subText, subCache);
    zoomCache = setText(vZoom, `${G.zoom.toFixed(G.zoom < 10 ? 1 : 0)}x`, zoomCache);
    // the colony count
    let ct = '';
    if (Q) {
      if ((countTotalT -= dt) <= 0) { countTotalT = 1; countTotal = colonyTotal(); }
      // most of the birds there, or a few when none are near yet (a flock that comes and goes)
      const about = Math.max(countTotal, BIRDING.survey.countMin), need = countTotal > 0 ? Math.max(1, Math.ceil(countTotal * BIRDING.survey.countShare)) : BIRDING.survey.countMin;
      if (counted.size || countTotal) ct = `${BIRD_BY_ID[Q.bird].name} counted: ${Math.min(counted.size, about)} of about ${about}`;
      if (counted.size >= need) completeSurvey(Q, `${counted.size} counted`);
    }
    countCache = setText(vCount, ct, countCache);
  }

  // ---------------------------------------------------------------------------------------------
  // Hearing: a call from a bird you cannot see names its direction
  // ---------------------------------------------------------------------------------------------
  const heardAt = {}; let heardAny = -1e9;
  const H = { kind: '', x: 0, y: 0, z: 0, who: null };
  function findCaller(a) { if (H.who || !a.vis) return; if (a.B.call === H.kind && Math.abs(a.x - H.x) < 0.6 && Math.abs(a.z - H.z) < 0.6 && Math.abs(a.y - H.y) < 0.6) H.who = a; }
  function onCall(kind, x, y, z) {
    if (state.paused || G.active || !player) return;
    if (T - heardAny < BIRDING.hear.gap || T - (heardAt[kind] ?? -1e9) < BIRDING.hear.perKind) return;
    const cp = camera.position, dx = x - cp.x, dy = y - cp.y, dz = z - cp.z, d = Math.hypot(dx, dy, dz);
    if (d > BIRDING.hear.range || d < 6 || cp.y < -0.2) return;
    // in view and close enough to see? then you see it rather than hear it
    _v.set(x, y, z).project(camera); camera.getWorldDirection(_f);
    const inView = dx * _f.x + dy * _f.y + dz * _f.z > 0 && Math.abs(_v.x) < 1 && Math.abs(_v.y) < 1;
    if (inView && d < 45) return;
    H.kind = kind; H.x = x; H.y = y; H.z = z; H.who = null; birds.each(findCaller);
    const id = H.who ? H.who.B.id : '';
    if (!id) return;
    heardAt[kind] = T; heardAny = T;
    const dir = compassWord(dx, dz), B = BIRD_BY_ID[id];
    quiet(known(id) ? `${B.name} calling to the ${dir}.` : `An unfamiliar call to the ${dir}, ${d < 40 ? 'close by' : 'not far off'}.`);
    stats.heard++;
  }
  // the dawn and dusk chorus: birds near you call more
  const CH = { n: 0, pick: null, px: 0, pz: 0 };
  function chorusPick(a) { if (!a.vis || !a.B.call || a.B.hidden) return; const d = Math.hypot(a.x - CH.px, a.z - CH.pz); if (d > 80 || d < 8) return; CH.n++; if (Math.random() * CH.n < 1) CH.pick = a; }
  let chorusT = 0;
  function chorus(dt) {
    const part = partOfDay(hour()); if (part !== 'dawn' && part !== 'dusk') return;
    if ((chorusT -= dt) > 0) return; chorusT = BIRDING.chorusEvery * (0.6 + Math.random() * 0.8);
    const p = player.mode === 'helm' && boat ? boat.position : player.position; CH.n = 0; CH.pick = null; CH.px = p.x; CH.pz = p.z; birds.each(chorusPick);
    const a = CH.pick; if (!a) return;
    const snd = islandLife && islandLife.sound; if (snd && snd.call) snd.call(a.B.call, a.x, a.y, a.z, camera);
    onCall(a.B.call, a.x, a.y, a.z); stats.chorus++;
  }

  // ---------------------------------------------------------------------------------------------
  // 2. The life list
  // ---------------------------------------------------------------------------------------------
  let legacy = new Set();   // birds already seen when this save was made, before the life list: their first day is known, the place is not
  const takeLegacy = () => { const g = state.g.birds; legacy = new Set(g && typeof g === 'object' ? Object.keys(g).filter((k) => !Array.isArray(D().life[k])) : []); };
  function noteLife(id, x, z) {
    const L = D().life; if (Array.isArray(L[id])) return false;
    const B = BIRD_BY_ID[id]; if (!B || B.hidden) return false;
    const g = state.g.birds;
    if (legacy.has(id) && g && Array.isArray(g[id])) { L[id] = [g[id][0] | 0, '', -1]; legacy.delete(id); return true; }
    L[id] = [day(), placeAt(x, z), Math.round(hour() * 10) / 10];
    if (B.vagrant || B.rarity === 'rare') shareRare(id, x, z);
    if (journal && journal.recheck) journal.recheck();
    return true;
  }
  let syncT = 0;
  function syncLife() {   // birds birds.js records as seen (close and in view) go on the life list where you are now
    const g = state.g.birds; if (!g) return;
    const p = player ? (player.mode === 'helm' && boat ? boat.position : player.position) : { x: 0, z: 0 };
    for (const B of BIRDS) if (!B.hidden && Array.isArray(g[B.id]) && !Array.isArray(D().life[B.id])) noteLife(B.id, p.x, p.z);
  }
  const P_IDX = { perch: 0, flight: 1, feed: 2, nest: 3 };
  function watched(id) {   // a 'watch' survey is done when you name its bird with the glasses
    const d = D(); for (const sid of d.sv.open) { const Q = SURVEYS.find((q) => q.id === sid); if (Q && Q.kind === 'watch' && Q.bird === id) { completeSurvey(Q, `${BIRD_BY_ID[id].name} found`); return; } }
  }
  // the camera's picture: the pose from what the bird in the middle of the frame was doing
  const PF = { id: '', best: null, bestR: 0 };
  function photoPick(a) {
    if (a.B.id !== PF.id && !(a.B.id === 'chick' && a.nest && a.nest.occ && a.nest.occ.B.id === PF.id)) return;
    _v.set(a.x, a.y, a.z).project(camera); if (_v.z > 1 || _v.z < -1) return;
    const r = Math.hypot(_v.x * camera.aspect, _v.y); if (!PF.best || r < PF.bestR) { PF.best = a; PF.bestR = r; }
  }
  function onPhoto(rec) {
    if (!rec || !rec.key || !rec.key.startsWith('bird:')) return;
    const id = rec.key.slice(5), B = BIRD_BY_ID[id]; if (!B || B.hidden) return;
    camera.updateMatrixWorld(); PF.id = id; PF.best = null; PF.bestR = 1e9; birds.each(photoPick);
    const a = PF.best, nest = !!a && (a.B.id === 'chick' || (a.P && a.P.style === 'nest' && a.st === 'idle' && !!(a.perch && a.perch.chick)));
    let pose = poseOf(a ? a.st : '', nest); const stars = rec.stars | 0;
    if (pose === 'nest' && posesFor(id).length < 4) pose = 'perch';   // a bird that does not nest here has no nest picture
    noteLife(id, a ? a.x : camera.position.x, a ? a.z : camera.position.z);
    const d = D(); let row = d.ph[id]; if (!Array.isArray(row)) row = d.ph[id] = [0, 0, 0, 0];
    const i = P_IDX[pose], better = stars > (row[i] | 0);
    if (better) { row[i] = stars; const u = grabThumb(); if (u) { thumbs.delete(id + ':' + pose); thumbs.set(id + ':' + pose, u); saveThumbs(); } }
    stats.lastPhoto = { id, pose, stars, better };
    // photo surveys
    for (const sid of d.sv.open.slice()) { const Q = SURVEYS.find((s) => s.id === sid); if (Q && surveyMet(Q, id, pose, stars)) completeSurvey(Q, `${POSES.find((p) => p[0] === pose)[1].toLowerCase()}, ${stars} stars`); }
    if (better && journal && journal.recheck) journal.recheck();
  }
  state.on('photo', onPhoto);
  // Nest climbing (nestclimb.js, Phase 7): a bird picture is judged by where you stood before it is kept and paid for (wildlife.js
  // PHOTO_HOOKS): from a marked nest's viewing place the long lens counts as close; from inside its boundary the bird is disturbed.
  let nestHook = null;
  if (typeof window !== 'undefined') import('./wildlife.js').then((m) => { if (m.PHOTO_HOOKS) m.PHOTO_HOOKS.adjust = (best, cam) => (nestHook && best && typeof best.key === 'string' && best.key.startsWith('bird:') ? nestHook(best, cam) : undefined); }).catch(() => {});

  // ---------------------------------------------------------------------------------------------
  // 4. Surveys
  // ---------------------------------------------------------------------------------------------
  function refillSurveys() {
    const d = D(); if (!d.opt.bino && !d.opt.scope) return;
    const rng = mulberry(day() * 131 + d.sv.done.length * 7 + 3), v = currentVisitor();
    d.sv.open = d.sv.open.filter((id) => { const Q = SURVEYS.find((q) => q.id === id); return Q && (!Q.rare || (v && v.id === Q.bird)); });   // a visitor's survey goes with it
    if (v && !d.sv.done.includes('sv-' + v.id) && !d.sv.open.includes('sv-' + v.id)) d.sv.open.unshift('sv-' + v.id);   // and comes with it
    while (d.sv.open.length < BIRDING.survey.open + (v ? 1 : 0)) {
      const pool = SURVEYS.filter((s) => !s.rare && !d.sv.done.includes(s.id) && !d.sv.open.includes(s.id)); if (!pool.length) break;
      d.sv.open.push(pool[(rng() * pool.length) | 0].id);
    }
  }
  function completeSurvey(Q, what) {
    const d = D(); if (!d.sv.open.includes(Q.id)) return;
    d.sv.open = d.sv.open.filter((x) => x !== Q.id); d.sv.done.push(Q.id);
    let paid = 0;
    if (wildlife && wildlife.payResearch) paid = wildlife.payResearch(Q.pay, `Dr Quayle's bird survey: ${BIRD_BY_ID[Q.bird].name}, ${what}`, 'bird:' + Q.bird);
    else { state.addMoney(Q.pay); paid = Q.pay; }
    d.paid += paid; stats.surveys++;
    say(`Survey done for Dr Quayle: ${BIRD_BY_ID[Q.bird].name}, ${what}. ${paid} coins.`);
    if (Q.kind === 'count') { counted = new Set(); countFor = ''; }
    refillSurveys(); state.emit('change');
  }

  // ---------------------------------------------------------------------------------------------
  // 3. Storm-blown visitors
  // ---------------------------------------------------------------------------------------------
  let vg = null, vgDay = -1, vgGroup = null, vgPlace = null;
  function currentVisitor() {
    const dd = day(), d = D();
    if (vgDay !== dd) {
      vgDay = dd; vg = null;
      for (let k = 0; k <= BIRDING.vagrant.stayDays[1]; k++) {   // a visitor that came on an earlier day may still be here
        const v = vagrantFor(dd - k, dd - k - d.storm >= 0 && dd - k - d.storm <= BIRDING.vagrant.stormDays);
        if (v && v.until >= dd) { vg = v; break; }
      }
    }
    return vg;
  }
  function updateVisitor() {
    if (weather && weather.state && weather.state.kind === 'storm') D().storm = day();
    const v = currentVisitor(), d = D();
    // the rumour and its ring on the map
    if (v && !d.heard.includes(v.day)) { d.heard.push(v.day); if (d.heard.length > 30) d.heard.shift(); state.emit('message', VAGRANTS[v.id].rumour); stats.rumours++; }
    setRumour(v && !known(v.id) ? v : null);
    if (!v) { vgGroup = null; return; }
    const p = player.mode === 'helm' && boat ? boat.position : player.position, near = Math.hypot(p.x - v.x, p.z - v.z) < BIRDING.vagrant.near;
    const alive = vgGroup && birds.visitors().includes(vgGroup);
    if (near && !alive) {
      const V = VAGRANTS[v.id], I = ISLANDS.find((q) => q.id === V.isle); let x = v.x, z = v.z, y;
      if (V.how === 'wheel' && V.inland) y = Math.max(0, world ? world.groundAt(x, z) : 0) + 28;   // over the trees
      else if (world && I) {   // a sea bird needs open water: move out from the island until there is some
        const dx = x - I.x, dz = z - I.z, L = Math.hypot(dx, dz) || 1;
        for (let k = 0; k < 16 && world.groundAt(x, z) > (V.how === 'hover' ? -1 : -4); k++) { x += dx / L * 50; z += dz / L * 50; }
      }
      vgGroup = birds.spawnVisitor(v.id, x, z, { life: 6 * 3600, far: BIRDING.vagrant.near + 400, how: V.how, y }); stats.visitorsSpawned++;
      refillSurveys();
    }
  }
  function setRumour(v) {
    if (!world) return; if (!Array.isArray(world.mapPlaces)) world.mapPlaces = [];
    const want = v ? { kind: 'bird-rumour', name: 'A rare bird, by the rumour', x: v.x + v.rx, z: v.z + v.rz, always: true, birding: 'rumour' } : null;
    const i = world.mapPlaces.findIndex((m) => m.birding === 'rumour');
    if (!want) { if (i >= 0) world.mapPlaces.splice(i, 1); vgPlace = null; return; }
    if (i >= 0 && world.mapPlaces[i].x === want.x && world.mapPlaces[i].z === want.z) return;
    if (i >= 0) world.mapPlaces.splice(i, 1); world.mapPlaces.push(want); vgPlace = want;
  }

  // ---------------------------------------------------------------------------------------------
  // 5. Co-op: a rare bird a friend identifies shows on your map for a while
  // ---------------------------------------------------------------------------------------------
  const clockH = () => day() * 24 + hour();
  function shareRare(id, x, z) { if (net && net.mode && net.mode !== 'solo' && net.setPresence) net.setPresence({ bd: [id, Math.round(x), Math.round(z), Math.round(clockH() * 10) / 10] }); }
  const friendSeen = new Map();   // key -> place record on the map
  let coopT = 0;
  function updateCoop() {
    if (!world) return; if (!Array.isArray(world.mapPlaces)) world.mapPlaces = [];
    const peers = net && net.mode && net.mode !== 'solo' && net.peers ? net.peers() : null;
    const now = clockH(), keep = new Set();
    if (peers) for (const pe of peers) {
      if (!pe || pe.isMe) continue;
      const bd = (pe.p && pe.p.bd) || (pe.presence && pe.presence.bd) || pe.bd; if (!Array.isArray(bd) || bd.length < 4) continue;
      const [id, x, z, at] = bd, B = BIRD_BY_ID[id]; if (!B || !Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(at)) continue;
      if (now - at > BIRDING.coop.showHours || now - at < -48) continue;
      const who = String(pe.name ?? (pe.p && pe.p.name) ?? 'A friend').slice(0, 16), key = `${who}:${id}:${at}`; keep.add(key);
      if (!friendSeen.has(key)) {
        const m = { kind: 'bird', name: `${B.name}, seen by ${who}`, x, z, always: true, birding: 'friend' };
        friendSeen.set(key, m); world.mapPlaces.push(m); stats.friendPins++;
        quiet(`${who} has seen ${withArticle(lcFirst(B.name))} ${placeAt(x, z) === 'sea' ? 'out at sea' : 'at ' + placeName(placeAt(x, z))}. It is on your map.`);
      }
    }
    for (const [key, m] of friendSeen) if (!keep.has(key)) { const i = world.mapPlaces.indexOf(m); if (i >= 0) world.mapPlaces.splice(i, 1); friendSeen.delete(key); }
  }

  // ---------------------------------------------------------------------------------------------
  // The chandlery shelf (town.js) and the pause menu
  // ---------------------------------------------------------------------------------------------
  function buy(kind) {
    const d = D(), O = BIRDING.optics[kind]; if (!O) return { ok: false, reason: 'Elowen has no such thing.' };
    if (d.opt[kind]) return { ok: false, reason: `You have ${kind === 'bino' ? 'binoculars' : 'a spotting scope'} already.` };
    if (state.g.money < O.price) return { ok: false, reason: `Not enough money: the ${lcFirst(O.name)} cost${kind === 'bino' ? '' : 's'} ${O.price} coins and you have ${state.g.money}.` };
    state.addMoney(-O.price); d.opt[kind] = 1; refillSurveys(); state.emit('change'); if (state.save) state.save();
    return { ok: true };
  }
  function shopHtml(ui) {
    const d = D();
    let h = '<section><h3>Glasses for birds</h3><p class="q">Dr Quayle, the naturalist, pays for bird surveys. Open the glasses from the pause menu; the journal (J) keeps your life list.</p><table>';
    for (const k of ['bino', 'scope']) { const O = BIRDING.optics[k], has = !!d.opt[k];
      h += chandRow({ name: O.name, text: O.text, owned: has, ownedWord: 'You have them', price: O.price, money: state.g.money, key: `bd-${k}`, data: { act: 'bird-buy', kind: k } }, ui); }
    return h + '</table></section>';
  }
  function shopAct(a, d) { if (a !== 'bird-buy') return undefined; const k = d && (d.kind || (d.dataset && d.dataset.kind)) || 'bino', r = buy(k); return r.ok ? { note: `The ${lcFirst(BIRDING.optics[k].name)} ${k === 'bino' ? 'are' : 'is'} yours. Open ${k === 'bino' ? 'them' : 'it'} from the pause menu.` } : { note: r.reason, bad: true }; }
  const entries = [
    { kind: 'bino', label: 'Binoculars', get sub() { return D().opt.bino ? 'Watch and name birds' : 'Sold at the Gullhaven chandlery'; }, run: () => openFromMenu('bino') },
    { kind: 'scope', label: 'Spotting scope', get sub() { return onDeck() ? 'On its mount at the rail' : 'On deck only'; }, run: () => openFromMenu('scope') },
  ];
  function openFromMenu(kind) { if (menu && menu.onTitle) return; if (menu && menu.close) menu.close(); setTimeout(() => open(kind), 0); }
  function syncMenu() {
    if (!menu || !Array.isArray(menu.extras)) return;
    const d = D();
    for (const e of entries) {
      const want = !menu.onTitle && (e.kind === 'bino' || (d.opt.scope && onDeck())), has = menu.extras.includes(e);
      if (want && !has) { menu.extras.push(e); if (menu.refresh) menu.refresh(); }
      else if (!want && has) { menu.extras.splice(menu.extras.indexOf(e), 1); if (menu.refresh) menu.refresh(); }
    }
  }

  // ---------------------------------------------------------------------------------------------
  // The Birds journal page: the life list
  // ---------------------------------------------------------------------------------------------
  const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
  function bestStarsMap() { const out = {}, ph = D().ph; for (const id in ph) out[id] = Math.max(...ph[id].map((x) => x | 0)); return out; }
  function lifeIds() { const L = D().life; return BIRD_LIST.filter((B) => Array.isArray(L[B.id])).map((B) => B.id); }
  function pageHtml() {
    const d = D(), L = d.life, ids = lifeIds(), total = BIRD_LIST.length;
    let h = `<style>${PAGE_CSS}</style><div class="twbd-page"><p class="twbd-intro">${ids.length} of ${total} birds on your life list. ${d.opt.bino || d.opt.scope ? 'Hold the glasses steady on a bird to name it.' : 'Binoculars from Elowen\'s chandlery in Gullhaven let you name birds from far off.'} Dawn and dusk are the best times: more birds are moving and calling.</p>`;
    const v = currentVisitor();
    if (v && !known(v.id)) h += `<p class="twbd-rumour">${esc(VAGRANTS[v.id].rumour)} The dashed ring on your map marks where it was seen.</p>`;
    if (d.opt.bino || d.opt.scope) {
      h += '<h3>Dr Quayle\'s bird surveys</h3>';
      if (!d.sv.open.length) h += '<p class="q">No surveys just now.</p>';
      for (const sid of d.sv.open) { const Q = SURVEYS.find((s) => s.id === sid); if (Q) h += `<div class="sv"><b>${Q.kind === 'count' ? 'Count' : 'Picture'}</b><span>${esc(Q.text)}</span><span class="q">${Q.pay} coins.</span></div>`; }
      if (d.sv.done.length) h += `<p class="q">Surveys done: ${d.sv.done.length}. Bird work has earned ${Math.round(d.paid)} coins.</p>`;
    }
    for (const g of GROUPS) {
      const list = BIRD_LIST.filter((B) => groupOf(B) === g);
      // a region's own birds (the north's) get their page once seen; they stay out of the counts and the sets
      const extra = BIRDS.filter((B) => B.region && groupOf(B) === g && Array.isArray(L[B.id]));
      if (!list.length) continue;
      const n = list.filter((B) => Array.isArray(L[B.id])).length;
      h += `<h3>${GROUP_NAMES[g]} <small>${n} of ${list.length}</small></h3>`;
      if (g === 'rare') h += '<p class="q">Birds blown here by storms from colder or farther seas, and one escaped parrot. A rumour says when one is about.</p>';
      h += '<div class="grid">';
      for (const B of list.concat(extra)) {
        const rec = L[B.id], k = Array.isArray(rec), ph = d.ph[B.id] || [0, 0, 0, 0];
        h += `<div class="card${k ? '' : ' unk'}" data-bird="${B.id}">${silhouette(B, k)}<div class="tx"><b>${esc(B.name)}</b>${k ? ` <i>${esc(B.latin)}</i>` : ''}`;
        h += `<div class="seen">${k ? esc(firstSeenText(rec)) : 'Not seen yet'}</div>`;
        const N = BIRD_NOTES[B.id] || {};
        h += `<div class="w">${esc(B.where)}</div><div class="w">Best time: ${esc(lcFirst(whenFor(B)))}</div>`;
        if (k && N.tell) h += `<div class="w"><b>How to tell it.</b> ${esc(N.tell)}</div><div class="w"><b>Call.</b> ${esc(N.call)}</div>`;
        if (k) {
          h += '<div class="poses">';
          for (const [p, label] of posesFor(B.id)) { const s = ph[P_IDX[p]] | 0, u = thumbs.get(B.id + ':' + p);
            h += `<figure class="${s ? '' : 'none'}" title="${esc(N[p] || label)}">${u ? `<img src="${u}" alt="${esc(B.name)}, ${label.toLowerCase()}" width="${BIRDING.thumb.w}" height="${BIRDING.thumb.h}">` : '<div class="ph" aria-hidden="true"></div>'}<figcaption>${label}<span>${s ? stars(s) : 'no picture'}</span></figcaption></figure>`; }
          h += '</div>' + B.facts.map((f) => `<p>${esc(f)}</p>`).join('') + (N.quayle ? `<p class="quayle">Dr Quayle: “${esc(N.quayle)}”</p>` : '');
        }
        h += '</div></div>';
      }
      h += '</div>';
    }
    return h + '</div>';
  }

  // ---------------------------------------------------------------------------------------------
  // Wiring and per frame
  // ---------------------------------------------------------------------------------------------
  if (birds && birds.setHooks) birds.setHooks({ call: onCall, page: pageHtml });
  if (journal && journal.addSets) journal.addSets(() => birdSets(lifeIds(), bestStarsMap()));
  state.on('load', () => { Dc = null; vgDay = -1; vg = null; close(); D(); takeLegacy(); refillSurveys(); counted = new Set(); countFor = ''; });
  const stats = { heard: 0, chorus: 0, surveys: 0, rumours: 0, visitorsSpawned: 0, friendPins: 0, lastPhoto: null };
  let slowT = 0;
  function update(dt, t) {
    T = state.paused ? T : t ?? T + dt;
    syncMenu();
    if (heardT > 0 && (heardT -= dt) <= 0) heardEl.classList.remove('on');
    updateGlasses(state.paused ? 0 : dt);
    if (state.paused) return;
    if ((syncT -= dt) <= 0) { syncT = 1; syncLife(); }
    chorus(dt);
    if ((slowT -= dt) <= 0) { slowT = 2; updateVisitor(); updateCoop(); }
  }
  D(); takeLegacy(); refillSurveys();

  const api = {
    update, open, close, nameFor: (id) => nameFor(id, known(id)), shopHtml, shopAct, buy, data: D, stats, thumbs, refillSurveys,
    setNestHook(fn) { nestHook = typeof fn === 'function' ? fn : null; },   // nestclimb.js
    get active() { return G.active; }, get kind() { return G.kind; }, get zoom() { return G.zoom; }, set zoom(z) { const Z = BIRDING.optics[G.kind].zoom; G.zoom = clamp(+z || Z[1], Z[0], Z[1]); },
    get target() { return tgt.id ? tgt : null; }, get sight() { return { share: SI.lastShare, probes: SI.probes }; }, get counted() { return counted.size; }, get countTotal() { return countTotal; },
    hint: (K) => (G.active ? `${K('Wheel')} zoom · hold a bird in the middle and keep still to name it · ${K('3')} take your camera in hand · ${K('Esc')} put the ${G.kind === 'scope' ? 'scope' : 'binoculars'} away` : ''),
    visitor: currentVisitor, sets: () => birdSets(lifeIds(), bestStarsMap()), pageHtml,
    _test: { canUse, sightShare, onCall, onPhoto, completeSurvey, noteLife, setRumour, updateVisitor, updateCoop, friendSeen },
  };
  return api;
}

const CSS = `
.twbd-view{position:fixed;inset:0;pointer-events:none;display:none;z-index:6}
.twbd-view.on{display:block}
.twbd-view .mask{position:absolute;inset:0;background:rgba(0,0,0,.93);
  -webkit-mask-image:radial-gradient(circle at calc(50% - 14vh) 50%,transparent 33vh,#000 33.6vh),radial-gradient(circle at calc(50% + 14vh) 50%,transparent 33vh,#000 33.6vh);-webkit-mask-composite:source-in;
  mask-image:radial-gradient(circle at calc(50% - 14vh) 50%,transparent 33vh,#000 33.6vh),radial-gradient(circle at calc(50% + 14vh) 50%,transparent 33vh,#000 33.6vh);mask-composite:intersect}
.twbd-view.scope .mask{-webkit-mask-image:radial-gradient(circle at 50% 50%,transparent 38vh,#000 38.6vh);mask-image:radial-gradient(circle at 50% 50%,transparent 38vh,#000 38.6vh)}
.twbd-view .ring{position:absolute;left:50%;top:50%;width:9vh;height:9vh;margin:-4.5vh 0 0 -4.5vh;border:1.5px solid rgba(255,255,255,.35);border-radius:50%}
.twbd-view .cross{position:absolute;left:50%;top:50%;width:2vh;height:2vh;margin:-1vh 0 0 -1vh;background:linear-gradient(rgba(255,255,255,.45),rgba(255,255,255,.45)) center/100% 1px no-repeat,linear-gradient(rgba(255,255,255,.45),rgba(255,255,255,.45)) center/1px 100% no-repeat}
.twbd-view .id{position:absolute;left:50%;top:calc(50% + 8vh);transform:translateX(-50%);color:#ffe7a8;font:600 18px/1.3 system-ui,sans-serif;text-shadow:0 1px 3px rgba(0,0,0,.9);white-space:nowrap}
.twbd-view .sub{position:absolute;left:50%;top:calc(50% + 8vh + 26px);transform:translateX(-50%);color:#d6ecf8;font:13px/1.3 system-ui,sans-serif;text-shadow:0 1px 3px rgba(0,0,0,.9);white-space:nowrap}
.twbd-view .zoom{position:absolute;right:calc(50% - 46vh);top:calc(50% - 30vh);color:#d6ecf8;font:13px system-ui,sans-serif;font-variant-numeric:tabular-nums}
.twbd-view .count{position:absolute;left:50%;top:calc(50% - 30vh);transform:translateX(-50%);color:#ffe7a8;font:13px system-ui,sans-serif;text-shadow:0 1px 3px rgba(0,0,0,.9);white-space:nowrap}
.twbd-heard{position:fixed;left:50%;bottom:86px;transform:translateX(-50%);max-width:min(560px,90vw);padding:6px 12px;border-radius:8px;background:rgba(8,30,46,.62);color:#cfe6f3;font:13px/1.35 system-ui,sans-serif;opacity:0;transition:opacity .6s;pointer-events:none;z-index:5}
.twbd-heard.on{opacity:1}
`;
const PAGE_CSS = `.twbd-page{color:#eaf7ff}.twbd-intro{color:#a9cbe0;margin:0 0 .6em}.twbd-rumour{background:rgba(255,210,122,.12);border-left:3px solid #ffd27a;padding:.4em .7em;border-radius:6px;color:#ffe7b8}
.twbd-page h3{margin:.8em 0 .3em;font-size:1.05em;font-weight:600}.twbd-page h3 small{color:#a9cbe0;font-weight:400;margin-left:.4em}.twbd-page .q{color:#a9cbe0;margin:.2em 0}
.twbd-page .sv{display:flex;flex-direction:column;background:rgba(8,30,46,.6);border-radius:8px;padding:.4em .7em;margin:.3em 0}.twbd-page .sv b{color:#ffd27a;font-weight:600}
.twbd-page .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,24em),1fr));gap:.6em}
.twbd-page .card{display:flex;gap:.7em;align-items:flex-start;background:rgba(8,30,46,.6);border-radius:10px;padding:.6em .7em;font-size:.92em;line-height:1.35}
.twbd-page .card.unk{opacity:.78}.twbd-page .card b{font-weight:600}.twbd-page .card i{color:#a9cbe0}.twbd-page .card p{margin:.35em 0 0}
.twbd-page .tx{min-width:0;flex:1}.twbd-page .seen{color:#ffd27a;font-size:.88em;margin-top:.15em}.twbd-page .unk .seen{color:#a9cbe0}.twbd-page .w{color:#a9cbe0;font-size:.88em;margin-top:.2em}.twbd-page .w b{color:#eaf7ff;font-weight:600}.twbd-page .quayle{color:#cfe6c8;font-style:italic}
.twbd-page .poses{display:grid;grid-template-columns:repeat(4,1fr);gap:.3em;margin-top:.45em}.twbd-page figure{margin:0;font-size:.78em;color:#a9cbe0}
.twbd-page figure img,.twbd-page figure .ph{display:block;width:100%;height:auto;aspect-ratio:120/68;border-radius:4px;background:rgba(255,255,255,.06);object-fit:cover}
.twbd-page figure span{display:block;color:#ffd27a}.twbd-page figure.none span{color:#6f8fa3}`;

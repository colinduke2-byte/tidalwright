// The named reference views for tests/ref/shots.mjs. Plain data: the page side (page.mjs) reads it.
// Each view: { name, group, at, ... }. `at` places things, `cam` points the camera. Nothing here may depend on the clock of
// the machine; every view sets its own hour, weather and seed, so the same source gives the same picture.
export const BOATS = ['sloop', 'cutter', 'schooner', 'classic', 'dinghy', 'skiff', 'smack', 'lugger', 'catamaran', 'ketch', 'yacht', 'junk', 'brig', 'barque', 'outrigger', 'fjordboat'];
export const CABINS = [0, 1, 2, 3, 6, 7, 8, 9, 10, 11, 12, 13];   // tiers with a cabin (cabins.js hasCabinFor)
const two = (n) => String(n).padStart(2, '0');
const V = [];
const add = (group, name, o) => V.push({ group, name: `${group}-${name}`, ...o });
const SEA = [900, -900], OPEN = [3000, 1200];

// ---- islands: from the sea 600 m off the shore, and from on land ----
const HOME = [['home', 'driftwood'], ['atoll', 'palmring'], ['volcano', 'emberpeak'], ['mangrove', 'tangle'], ['cliffs', 'gullhaven'], ['cays', 'lantern'], ['kelprock', 'stillwater'], ['whalebone', 'whalebone']];
for (const [id, n] of HOME) {
  add('islands', `${n}-sea`, { kind: 'isleSea', island: id, hour: 11 });
  add('islands', `${n}-land`, { kind: 'isleLand', island: id, hour: 11 });
}
const FAR = [['coral', 'coral-ringwater', 'ringwater'], ['coral', 'coral-shearwater', 'shearwater'], ['north', 'north-longfjord', 'longfjord'], ['north', 'north-skerries', 'skerries']];
for (const [region, id, n] of FAR) {
  add('islands', `${n}-sea`, { kind: 'isleSea', page: region, island: id, hour: 11 });
  add('islands', `${n}-land`, { kind: 'isleLand', page: region, island: id, hour: 11 });
}
for (const [page, town, n] of [['home', 'gullhaven', 'gullhaven'], ['coral', 'brightwater', 'brightwater'], ['north', 'ravenhithe', 'ravenhithe']]) {
  for (const [t, hour] of [['noon', 12], ['dusk', 19], ['night', 23]]) {
    add('islands', `${n}-town-${t}-sea`, { kind: 'town', page, town, side: 'sea', hour });
    add('islands', `${n}-town-${t}-street`, { kind: 'town', page, town, side: 'street', hour });
  }
}

// ---- boats: all 16 hulls, fully fitted ----
BOATS.forEach((id, tier) => {
  const n = `${two(tier)}-${id}`;
  add('boats', `${n}-side`, { kind: 'boat', tier, view: 'side', hour: 11 });
  add('boats', `${n}-helm`, { kind: 'boat', tier, view: 'helm', hour: 11 });
  add('boats', `${n}-deck`, { kind: 'boat', tier, view: 'deck', hour: 11 });
  add('boats', `${n}-night`, { kind: 'boat', tier, view: 'night', hour: 23 });
});

// ---- cabins: two views of each ----
for (const tier of CABINS) {
  const n = `${two(tier)}-${BOATS[tier]}`;
  add('cabins', `${n}-fwd`, { kind: 'cabin', tier, look: 0, hour: 11, ...(tier === 10 ? { pitch: 0.9 } : {}) });   // the yacht's high bunk board fills the lower view
  add('cabins', `${n}-aft`, { kind: 'cabin', tier, look: Math.PI, hour: 11 });
}

// ---- water ----
for (const w of ['calm', 'breezy', 'storm']) add('water', `${w}-helm`, { kind: 'sail', tier: 0, wx: w, hour: 11, spot: OPEN, cam: { t: 'game' } });
for (const w of ['calm', 'breezy', 'storm']) add('water', `${w}-low`, { kind: 'sail', tier: 0, wx: w, hour: 11, spot: OPEN, cam: { t: 'boat', p: [14, 16, 3], q: [0, 0, 2], fov: 50 } });
add('water', 'shallows', { kind: 'spot', x: 1845, z: -1240, hour: 12, wx: 'calm', cam: { t: 'world', p: [1815, 14, -1200], q: [1850, -2, -1250], fov: 55 } });
add('water', 'shallows-flats', { kind: 'spot', x: 1916, z: 2200, hour: 12, wx: 'calm', cam: { t: 'world', p: [1900, 8, 2180], q: [1935, -1, 2220], fov: 55 } });
add('water', 'beach', { kind: 'spot', x: 40, z: -130, hour: 11, wx: 'calm', cam: { t: 'world', p: [-4, 4.5, -62], q: [-28, 0, -36], fov: 55 } });
add('water', 'beach-surf', { kind: 'shore', island: 'home', hour: 11, wx: 'breezy' });
add('water', 'rocks', { kind: 'spot', x: -2700, z: -1105, hour: 11, wx: 'breezy', cam: { t: 'world', p: [-2668, 9, -1112], q: [-2700, 2, -1150], fov: 55 } });
add('water', 'rocks-cliffs', { kind: 'shore', island: 'cliffs', hour: 11, wx: 'breezy' });
for (const [tier, b] of [[8, 'cat'], [0, 'sloop']]) {
  add('water', `wake-${b}-high`, { kind: 'sail', tier, wx: 'breezy', hour: 11, spot: SEA, run: 24, speed: 7, cam: { t: 'astern', back: 62, side: 0, up: 48, aim: -25, fov: 55 } });
  add('water', `wake-${b}-helm`, { kind: 'sail', tier, wx: 'breezy', hour: 11, spot: SEA, run: 24, speed: 7, cam: { t: 'game' } });
}
// the user's note 54: the catamaran from high behind and to port, long lens, breezy
add('water', 'note54', { kind: 'sail', tier: 8, wx: 'breezy', hour: 11, spot: SEA, run: 24, speed: 7, cam: { t: 'boat', p: [-48, 56, 38], q: [-2, 2, 4], fov: 36 } });
add('water', 'horizon', { kind: 'sail', tier: 0, wx: 'breezy', hour: 11, spot: OPEN, cam: { t: 'boat', p: [10, 8, 4], q: [200, 90, 6], fov: 55 } });
add('water', 'dusk', { kind: 'sail', tier: 0, wx: 'breezy', hour: 19, spot: OPEN, cam: { t: 'game' } });
add('water', 'night', { kind: 'sail', tier: 0, wx: 'breezy', hour: 23, spot: OPEN, cam: { t: 'game' } });

// ---- under water ----
const dive = (name, x, z, y, yaw, o = {}) => add('under', name, { kind: 'dive', x, z, y, yaw, hour: 12, ...o });
dive('reef-home', 'reef', 'reef', -5, 0.8, { pitch: 0.3 });
dive('reef-atoll', 1845, -1240, -3, 2.4, { pitch: 0.3 });
dive('reef-cays', 4338, -182, -6, 0.7, { pitch: 0.3 });
dive('kelp', -3924, -1640, -6, 0.4, { pitch: 0.15 });
dive('flats', 1916, 2200, -1.2, 0.5, { pitch: 0.3 });
dive('reef-coral-manta', 'manta', 'manta', null, 0, { page: 'coral', pitch: 0.2 });
dive('wreck-home', 'wreck', 'wreck', null, 0, { pitch: 0.3 });
dive('wreck-galleon', 3224, -3244, -14, 1.6, { pitch: 0.25 });
dive('cave-blackseam', -2916.8, 1406.2, -0.8, 3.1, { pitch: 0.05 });
dive('cave-reef', 'cave', 'cave', null, 0, { pitch: 0.05 });
add('under', 'surface-up', { kind: 'dive', x: 900, z: -900, y: -6, yaw: 0.8, hour: 12, cam: { t: 'up' } });   // open water, nothing overhead
add('under', 'reefview-on', { kind: 'spot', x: 60, z: -84, hour: 12, wx: 'calm', diveView: true, cam: { t: 'game' } });
add('under', 'reefview-off', { kind: 'spot', x: 60, z: -84, hour: 12, wx: 'calm', cam: { t: 'game' } });

// ---- people ----
const P = (name, o) => add('people', name, { hour: 11, wx: 'calm', ...o });
P('closeup', { kind: 'person', act: 'stand', cam: { t: 'player', front: 1.9, side: 0.5, up: 1.55, aimUp: 1.25, fov: 34 } });
P('back', { kind: 'person', act: 'stand', cam: { t: 'player', front: -2.6, side: 1, up: 1.9, aimUp: 1.0, fov: 40 } });
P('walking', { kind: 'person', act: 'walk', cam: { t: 'player', front: 0.6, side: 4.2, up: 1.5, aimUp: 0.9, fov: 38 } });
P('swimming', { kind: 'person', act: 'swim', cam: { t: 'player', front: 1.5, side: 3.6, up: 2.2, aimUp: 0.2, fov: 40 } });
P('fishing-wait', { kind: 'person', act: 'fish', state: 'wait', cam: { t: 'player', front: -2.4, side: 3.8, up: 2.6, aimUp: 0.8, fov: 46 } });
P('fishing-fight', { kind: 'person', act: 'fish', state: 'fight', cam: { t: 'player', front: 1.2, side: 3.6, up: 2.0, aimUp: 1.1, fov: 42 } });
P('spear', { kind: 'person', act: 'spear', cam: { t: 'player', front: 1.0, side: 3.0, up: 0.8, aimUp: 0.2, fov: 42 } });
P('townsfolk', { kind: 'folk', hour: 12, n: 0 });
P('townsfolk-2', { kind: 'folk', hour: 12, n: 1 });
// crew and pets stay aboard once added, so each has a page of its own (page 'home:<tag>')
P('crew', { kind: 'crew', page: 'home:crew', tier: 2, view: 'qtr' });
P('crew-near', { kind: 'crew', page: 'home:crew', tier: 2, view: 'near' });
P('pet-cat', { kind: 'pet', page: 'home:cat', tier: 0, pet: 'cat' });
P('pet-parrot', { kind: 'pet', page: 'home:parrot', tier: 0, pet: 'parrot' });

// ---- screens ----
const U = (name, o) => add('ui', name, { kind: 'ui', page: 'home:ui', hour: 11, wx: 'calm', ...o });   // a page of their own: no leftover fishing or prompts
U('hud-sea', { open: 'sea' });
U('hud-ashore', { open: 'ashore' });
U('pause', { open: 'pause' });
U('map', { open: 'map' });
U('journal', { open: 'journal' });
U('shop', { open: 'shop' });
U('shipyard', { open: 'yard' });
U('cooking', { open: 'cooking' });
U('title', { open: 'title' });   // last: it leaves the game

export const VIEWS = V;

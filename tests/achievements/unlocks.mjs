// Every one of the 61 achievements unlocks once, from the events and samples the game sends it (no browser).
// The other modules are fakes handed in through createAchievements' get (window.__tw in the game).
import assert from 'node:assert/strict';
import { ACHIEVEMENTS, createAchievements } from '../../achievements.js';
import { createGameState } from '../../state.js';

const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => storage.get(key),
  setItem: (key, value) => storage.set(key, value),
};
const state = createGameState();
storage.set(state.saveKey, JSON.stringify({ version: 1, money: 41, day: 7 }));
const notices = [];
const boat = { pointOfSail: 'Beam reach', speed: 2, twa: 1.5 };
const docking = { moored: false };
const tw = {};
let page;
const ach = createAchievements({ state, boat, docking, get: () => tw,
  journal: { addPage: (value) => { page = value; } },
  toast: { show: (entry) => notices.push(entry.number), clear() {} },
});
assert.equal(state.load(), true);
assert.equal(state.g.achievements, undefined);
assert.equal(state.g.money, 41);
assert.match(page.html(), /Hidden achievement/);
assert.doesNotMatch(page.html(), /Reef before rain/);

const not = (id, act) => { if (!ach.dayOf(id)) { act(); assert.equal(ach.dayOf(id), null, `${id} unlocked too early`); } };
const sailing = () => Object.assign(boat, { hoist: 1, anchored: false, speed: 2, gust: 0, reef: 0 });
const player = { mode: 'walk', position: { x: 0, y: 0, z: 0 }, breath: 1, spearApi: { lastHit: null } };
tw.player = player;
tw.corals = { sites: [], solidAt: () => false };
const seren = ['f01', 'f02', 'f03', 'f04', 'f05', 'f06', 'f07'];

const checks = [
  [1, () => { if (!ach.dayOf('wind-across-the-beam')) { ach.update(9); assert.equal(ach.dayOf('wind-across-the-beam'), null); } ach.update(1); }],
  [2, () => { boat.twa = 0.9; ach.update(0.1); boat.twa = 0.1; ach.update(0.1); boat.twa = -0.9; ach.update(0.1); }],
  [3, () => {
    boat.anchorState = 'set';
    not('holding-ground', () => { boat.anchorPoint = { x: 0, z: 0, depth: 4 }; ach.update(10); ach.update(11); });   // on the home reef
    boat.anchorPoint = { x: 300, z: -300, depth: 6 };
    ach.update(10); ach.update(10.5);
    boat.anchorState = 'up';
  }],
  [4, () => {
    not('easy-alongside', () => { docking.moored = true; docking.mooring = { berth: { id: 'home:l' } }; ach.update(0.1); });
    docking.mooring = { berth: { id: 'gull:r' } };
    ach.update(0.1);
    docking.moored = false;
  }],
  [5, () => { state.g.yard = { tier: 0, fleet: [{ up: { cleats: 1 } }] }; state.emit('change'); }],
  [6, () => {
    not('a-varied-fleet', () => {
      state.emit('arrived', { to: 'cliffs', route: null, tier: 8 });   // a guest's arrival, or the travel menu
      for (const tier of [4, 5, 0, 1]) state.emit('arrived', { to: 'cliffs', route: 'home-cliffs', tier });
    });
    state.emit('arrived', { to: 'cliffs', route: 'home-cliffs', tier: 8 });
    state.emit('arrived', { to: 'home', route: 'home-cliffs', tier: 13 });
  }],
  [7, () => {
    sailing();
    tw.weather = { state: { kind: 'squall' } };
    not('reef-before-rain', () => {   // full sail at the first gust
      ach.update(0.1); boat.gust = 0.2; ach.update(0.1); tw.weather.state.kind = 'calm'; ach.update(0.1);
    });
    sailing();
    tw.weather.state.kind = 'squall'; ach.update(0.1);
    boat.reef = 1; boat.gust = 0.2; ach.update(0.1);
    tw.weather.state.kind = 'storm'; ach.update(0.1);
    tw.weather.state.kind = 'breezy'; ach.update(0.1);
    sailing();
  }],
  [8, () => {
    not('time-on-paper', () => state.emit('regatta-finish', { kind: 'sail', won: true, dq: false, el: 90, rows: [{ me: true, el: 90 }, { el: 95 }] }));
    state.emit('regatta-finish', { kind: 'row', won: true, dq: false, el: 100, rows: [{ me: true, el: 100 }, { el: 90 }] });
    state.emit('regatta-finish', { kind: 'sail', won: true, dq: false, el: 100, rows: [{ me: true, el: 100 }, { el: 90 }] });
  }],
  [9, () => state.emit('catch', { method: 'rod' })],
  [10, () => { state.emit('released', { how: 'hand' }, 'aquarium'); state.emit('released', { how: 'hand' }); }],
  [11, () => {
    tw.mangroves = { solidAt: (x, z) => x > 2304 };
    not('clear-of-roots', () => {
      state.emit('net-haul', { how: 'castnet', x: 2300, z: 2500, r: 6, n: 2 });   // its edge lies over roots
      state.emit('net-haul', { how: 'castnet', x: 0, z: 30, r: 2, n: 2 });       // not in the Tangle Isles
    });
    state.emit('net-haul', { how: 'castnet', x: 2300, z: 2500, r: 3, n: 0 });
  }],
  [12, () => {
    not('every-pot-home', () => { state.emit('pot-hauled', { setDay: 3 }, 1); state.emit('pot-hauled', { setDay: 4 }, 1); state.emit('pot-hauled', { setDay: 4 }, 0); });
    state.emit('pot-hauled', { setDay: 4 }, 2);
  }],
  [13, () => {
    not('a-clean-shot', () => {
      player.spearApi.lastHit = { speciesId: 'snapper', x: 0, y: -2, z: 0 };   // over the home reef
      state.emit('catch', { method: 'spear', speciesId: 'snapper' });
    });
    player.spearApi.lastHit = { speciesId: 'snapper', x: 300, y: -4, z: -300 };
    state.emit('catch', { method: 'spear', speciesId: 'snapper' });
  }],
  [14, () => { state.emit('catch', { method: 'net' }); state.emit('catch', { method: 'trap' }); }],
  [15, () => { state.emit('quest', 'q05', 'b'); state.emit('quest', 'q05', 'a'); }],
  [16, () => {
    not('one-last-run', () => {
      state.emit('fishing-note', 'hooked:snapper'); state.emit('fishing-note', 'surge'); state.emit('fishing-note', 'snap');
      state.emit('fishing-note', 'hooked:snapper'); state.emit('catch', { method: 'rod' });
    });
    state.emit('fishing-note', 'hooked:wahoo'); state.emit('fishing-note', 'surge'); state.emit('fishing-note', 'leadered');
    state.emit('catch', { method: 'rod' });
  }],
  [17, () => {
    tw.docking = { berths: () => [{ id: 'gull:r', ox: -1600, oz: -3300 }, { id: 'home:l', ox: 0, oz: 0 }] };
    not('below-the-steps', () => {
      player.mode = 'dive'; player.position = { x: 0, y: -2, z: 5 }; ach.update(0.1);
      player.mode = 'swim'; player.position = { x: -1600, y: 0, z: -3310 }; ach.update(0.1);
    });
    player.mode = 'dive'; player.position = { x: -1610, y: -3, z: -3290 }; ach.update(0.1);
    player.mode = 'swim'; player.position = { x: -1590, y: 0, z: -3300 }; ach.update(0.1);
  }],
  [18, () => {
    not('back-with-breath', () => {
      player.mode = 'dive'; ach.update(0.1); state.emit('photo', { key: 'snapper' }); player.breath = 0.3; ach.update(0.1);
      player.mode = 'swim'; ach.update(0.1);
    });
    player.mode = 'dive'; player.breath = 0.9; ach.update(0.1);
    state.emit('photo', { key: 'scene:wreck-galleon' });   // a view, not an animal
    player.breath = 0.6; ach.update(0.1);
    state.emit('photo', { key: 'snapper' });
    player.mode = 'swim'; ach.update(0.1);
    player.breath = 1;
  }],
  [19, () => {
    tw.wrecks = { darkness: 0.6 };
    not('a-wrecks-outline', () => { for (const id of ['galleon', 'schooner', 'steamer']) state.emit('photo', { key: `scene:wreck-${id}` }); });
    tw.wrecks.darkness = 0;
    for (const id of ['galleon', 'schooner', 'galleon@dusk', 'trawler']) state.emit('photo', { key: `scene:wreck-${id}` });
  }],
  [20, () => {
    tw.corals.sites = [{ id: 'c', x: 900, z: 900, r: 60 }];
    player.position = { x: 910, y: -3, z: 900 };
    not('sand-underfoot', () => {
      player.mode = 'dive'; ach.update(5); tw.corals.solidAt = () => true; ach.update(0.1);
      tw.corals.solidAt = () => false; ach.update(25);
    });
    player.mode = 'swim'; ach.update(0.1);
    player.mode = 'dive'; ach.update(10); ach.update(10.1);
    player.mode = 'walk'; ach.update(0.1);
    tw.corals.sites = [];
  }],
  [21, () => { state.g.wrecks = { salvage: { a: { s: 'surface' } } }; ach.update(0.1); state.g.wrecks.salvage.a.s = 'tow'; ach.update(0.1); }],
  [22, () => { state.g.cliffdive = { all: true }; state.emit('cliffdive', {}); }],
  [23, () => state.emit('photo', { key: 'bird:pelican', paid: 20 })],
  [24, () => {
    const data = { disturbed: 0 };
    tw.nests = { sites: [{ id: 'osprey', nest: { x: 37, z: 4 }, R: 16 }], data: () => data, last: null };
    not('a-careful-visit', () => {
      player.position = { x: 10, y: 6, z: -3 };
      tw.nests.last = { site: 'osprey', where: 'view', atNest: true }; ach.update(0.1);
      data.disturbed++; ach.update(0.1);
      player.position = { x: 200, y: 0, z: 200 }; ach.update(0.1);
      player.position = { x: 10, y: 6, z: -3 };
      tw.nests.last = { site: 'osprey', where: 'close', atNest: true }; ach.update(0.1);
      player.position = { x: 200, y: 0, z: 200 }; ach.update(0.1);
    });
    player.position = { x: 10, y: 6, z: -3 };
    tw.nests.last = { site: 'osprey', where: 'view', atNest: true }; ach.update(0.1);
    player.position = { x: 30, y: 2, z: -20 }; ach.update(0.1);
    player.position = { x: 200, y: 0, z: 200 }; ach.update(0.1);
  }],
  [25, () => { state.g.birding = { ph: { osprey: [2, 3, 2, 1] } }; state.emit('photo', { key: 'bird:osprey' }); }],
  [26, () => {
    not('wings-over-water', () => { for (let i = 0; i < 9; i++) state.emit('bino-id', `sea${i}`, 'sea', 64); state.emit('bino-id', 'heron', 'shore', 64); state.emit('bino-id', 'sea1', 'sea', 64); });
    state.emit('bino-id', 'sea9', 'sea', 64);
  }],
  [27, () => {
    tw.landlife = { animals: [{ A: { id: 'iguana', flee: 'freeze' }, lift: 1 }, { A: { id: 'crab', flee: 'run' }, fast: false }] };
    not('found-on-foot', () => { for (const id of ['iguana', 'crab', 'gecko', 'hermit']) state.emit('photo', { key: `land:${id}` }); ach.update(0.1); state.emit('photo', { key: 'land:iguana' }); });
    tw.landlife.animals[0].lift = 0;
    ach.update(10); state.emit('photo', { key: 'land:iguana' });   // calm again, but it took fright only 10 s ago
    ach.update(25); state.emit('photo', { key: 'land:iguana' }); state.emit('photo', { key: 'land:tortoise' });
  }],
  [28, () => state.emit('photo', { key: 'humpback' })],
  [29, () => { for (let i = 0; i < 64; i++) state.emit('bino-id', `b${i}`, 'land', 64); }],
  [30, () => state.emit('home-built', 'house')],
  [31, () => {
    not('picked-at-home', () => { state.emit('harvest', 'mint', 2, 'herbs', 'shared'); state.emit('harvest', 'chives', 1, 'herbs', 'own'); state.emit('harvest', 'lime', 1, 'lime', 'own'); state.emit('harvest', 'lime', 2, 'lime', 'own'); });
    state.emit('harvest', 'onion', 1, 'onion', 'own');
  }],
  [32, () => { state.emit('smoked', { speciesId: 'snapper' }, 'quay', true); state.emit('smoked', { speciesId: 'snapper' }, 'home', true); }],
  [33, () => {
    not('room-to-settle', () => {
      state.emit('settler-home', { size: 'small', want: 'medium', feature: true, work: true });
      state.emit('settler-home', { size: 'large', want: 'medium', feature: false, work: true });
      state.emit('settler-home', { size: 'large', want: 'medium', feature: true, work: false });
    });
    state.emit('settler-home', { size: 'large', want: 'medium', feature: true, work: true });
  }],
  [34, () => { state.g.wild = { aq: { fish: [{}] } }; state.emit('change'); }],
  [35, () => { state.g.wild.res = { log: [{ o: 'released' }] }; state.emit('change'); }],
  [36, () => state.emit('cooked', { r: 'wahoostew' })],
  [37, () => {
    not('fresh-at-the-quay', () => { state.emit('quay-sold', { speciesId: 'stripedmullet', iceUntil: 8 }, 30, 9); state.emit('quay-sold', { speciesId: 'snapper', iceUntil: 10 }, 30, 9); });
    state.emit('quay-sold', { speciesId: 'stripedmullet', iceUntil: 10 }, 30, 9);
  }],
  [38, () => {
    not('paid-both-ways', () => {
      state.emit('cargo-sold', { market: 'cliffs', from: ['home'], profit: 12 });
      state.emit('cargo-sold', { market: 'home', from: ['cliffs'], profit: -3 });
      state.emit('cargo-sold', { market: 'home', from: ['atoll'], profit: 5 });
    });
    state.emit('cargo-sold', { market: 'home', from: ['cliffs'], profit: 4 });
  }],
  [39, () => state.emit('bartered', { speciesId: 'snapper' }, ['lime'], 1)],
  [40, () => {
    not('the-table-is-laid', () => {
      state.emit('cooked-from', { r: 'x' }, [{ method: 'rod' }], { salt: 1 });               // salt was bought
      state.emit('cooked-from', { r: 'x' }, [{ method: 'rod', from: 'Sam' }], { lime: 1 });  // a friend's fish
      state.emit('cooked-from', { r: 'x' }, [{ loot: true }], { lime: 1 });
    });
    state.emit('cooked-from', { r: 'x' }, [{ method: 'rod' }], { lime: 1 });
  }],
  [41, () => {
    not('everyone-ashore', () => { state.emit('rescue', { kind: 'ship', ref: 'r0', people: 3, taken: 2, wx: 'calm' }); docking.moored = true; ach.update(0.1); ach.update(0.1); docking.moored = false; });
    state.emit('rescue', 'turtle');   // wildlife.js sends a string
    state.emit('rescue', { kind: 'crew', ref: 'ada', people: 1, taken: 1, wx: 'calm' });
    ach.update(0.1); docking.moored = true; ach.update(0.1); ach.update(0.1); docking.moored = false;
  }],
  [42, () => {
    state.emit('rescue', { kind: 'ship', ref: 'r1', people: 2, taken: 2, wx: 'squall' });
    docking.moored = true; ach.update(0.1); ach.update(0.1); docking.moored = false;
  }],
  [43, () => {
    const inc = { towing: true, ref: 'r2' };
    tw.people = { rescues: { incident: inc } };
    tw.damage = { lastHit: null };
    not('home-under-tow', () => { ach.update(0.1); tw.damage.lastHit = { cause: 'rock' }; ach.update(0.1); state.emit('rescue', { kind: 'ship', ref: 'r2', people: 1, taken: 0, tow: true }); });
    inc.ref = 'r3'; ach.update(0.1); ach.update(0.1);
    state.emit('rescue', { kind: 'ship', ref: 'r3', people: 1, taken: 0, tow: true });
    inc.towing = false;
  }],
  [44, () => { state.emit('roster', 'home', { source: 'hired', home: 'house' }); state.emit('roster', 'home', { source: 'rescue', home: 'hut' }); state.emit('roster', 'home', { source: 'rescue', home: 'house' }); }],
  [45, () => {
    tw.net = { mode: 'host', selfPeer: 'h' };
    tw.crew = { seats: { helm: null, sails: null } };
    sailing(); player.mode = 'helm';
    not('one-at-the-helm', () => { ach.update(0.1); state.emit('arrived', { to: 'cliffs', route: 'home-cliffs', tier: 0 }); });
    tw.crew.seats.sails = 'g1'; ach.update(0.1);
    tw.crew.seats.sails = null; ach.update(0.1);
    state.emit('arrived', { to: 'home', route: 'home-cliffs', tier: 0 });
    player.mode = 'walk';
  }],
  [46, () => {
    not('hands-on-deck', () => { state.emit('rescue-aboard', { by: 'h', ref: 'r4' }); state.emit('rescue', { kind: 'ship', ref: 'r4', people: 1, taken: 1 }); });
    tw.crew.seats.helm = 'g1';
    state.emit('rescue-aboard', { by: 'h', ref: 'r5' });
    state.emit('rescue', { kind: 'ship', ref: 'r5', people: 1, taken: 1 });
    tw.crew.seats.helm = null;
  }],
  [47, () => {
    not('a-shared-supper', () => { tw.net.mode = 'solo'; state.emit('cooked-from', { r: 'x' }, [{ method: 'rod', from: 'Sam' }], { lime: 1 }); tw.net.mode = 'host'; });
    state.emit('cooked-from', { r: 'x' }, [{ method: 'rod', from: 'Sam' }], { lime: 1 });
  }],
  [48, () => { state.g.carvings = { test: 7 }; state.emit('change'); }],
  [49, () => {
    state.g.found = { 'ru:f10': 7, 'ru:f11': 7, 'ru:f12': 7 };
    not('where-water-stood', () => state.emit('change'));
    state.g.found['t7:c10'] = 7;
    state.emit('change');
  }],
  [50, () => {
    not('a-coast-remembered', () => { for (const id of seren.slice(0, 6)) state.g.found['ru:' + id] = 7; state.emit('change'); });
    state.g.found['ru:f07'] = 7;
    state.emit('change');
  }],
  // 51 to 61: the far regions, voyages and big boats. voyage.js sends 'landfall' { from, to, tier, stores, km }; the rest are samples.
  [51, () => {
    not('a-far-shore', () => { state.emit('landfall', { from: 'north', to: 'coral', tier: 'sloop', stores: 2, km: 0 }); state.emit('landfall', { from: 'home', to: 'cay', tier: 'sloop', stores: 2, km: 0 }); });
    state.emit('landfall', { from: 'home', to: 'coral', tier: 'sloop', stores: 2, km: 10 });
  }],
  [52, () => { state.emit('landfall', { from: 'home', to: 'north', tier: 'sloop', stores: 2, km: 10 }); }],
  [53, () => {
    not('a-day-by-the-vane', () => state.emit('landfall', { from: 'home', to: 'cay', tier: 'sloop', stores: 2, km: 99.9 }));
    state.emit('landfall', { from: 'home', to: 'cay', tier: 'sloop', stores: 2, km: 100 });
  }],
  [54, () => {
    not('stores-to-spare', () => { state.emit('landfall', { from: 'home', to: 'cay', tier: 'sloop', stores: 0, km: 99 }); state.emit('landfall', { from: 'home', to: 'cay', tier: 'sloop', stores: 1, km: 200 }); });
    state.emit('landfall', { from: 'home', to: 'cay', tier: 'sloop', stores: 0, km: 150 });
  }],
  [55, () => {
    state.g.chart = { regions: { coral: { state: 'charted' }, north: { state: 'heard' } }, log: [] };
    not('every-sea-charted', () => ach.update(0.1));
    state.g.chart.regions.north.state = 'charted';
    ach.update(0.1);
  }],
  [56, () => {
    const was = Object.assign({}, boat);
    sailing();
    tw.tierId = (rec) => rec?.id ?? null;
    tw.regionLoader = { current: { id: 'north' } }; tw.yard = { shown: { id: 'outrigger' }, record: { id: 'outrigger' } };
    not('the-long-paddle', () => { for (let i = 0; i < 1400; i++) ach.update(1); });   // wrong region
    tw.regionLoader = { current: { id: 'coral' } };
    not('the-long-paddle', () => { tw.yard.shown = { id: 'sloop' }; for (let i = 0; i < 1400; i++) ach.update(1); tw.yard.shown = { id: 'outrigger' }; });   // wrong boat
    for (let i = 0; i < 1400 && !ach.dayOf('the-long-paddle'); i++) ach.update(1);
    Object.assign(boat, was);
  }],
  [57, () => {
    sailing(); boat.hoist = 0;
    tw.regionLoader = { current: { id: 'north' } }; tw.yard = { shown: { id: 'fjordboat' }, record: { id: 'fjordboat' } };
    tw.rowing = { out: false };
    not('oars-in-the-fjord', () => { for (let i = 0; i < 1100; i++) ach.update(1); });   // oars not out
    tw.rowing.out = true;
    for (let i = 0; i < 1100 && !ach.dayOf('oars-in-the-fjord'); i++) ach.update(1);
    tw.rowing.out = false;
  }],
  [58, () => {
    tw.cold = { meter: 0, temp: 4, drysuit: false };
    not('warm-again', () => { tw.cold.meter = 0.5; ach.update(0.1); tw.cold.meter = 0.01; ach.update(0.1); });   // never chilled
    tw.cold.meter = 0.9; ach.update(0.1);
    not('warm-again', () => { tw.cold.meter = 0.3; ach.update(0.1); });
    tw.cold.meter = 0.04; ach.update(0.1);
  }],
  [59, () => {
    tw.cold = { meter: 0, temp: 4, drysuit: false };
    player.mode = 'swim';
    not('dry-for-a-morning', () => { for (let i = 0; i < 700; i++) ach.update(1); });   // no suit
    tw.cold.drysuit = true;
    not('dry-for-a-morning', () => { player.mode = 'walk'; for (let i = 0; i < 700; i++) ach.update(1); player.mode = 'swim'; });   // out of the water
    for (let i = 0; i < 700 && !ach.dayOf('dry-for-a-morning'); i++) ach.update(1);
    player.mode = 'walk';
  }],
  [60, () => {
    not('a-ship-of-four-masts', () => state.emit('landfall', { from: 'home', to: 'cay', tier: 'brig', stores: 2, km: 0 }));
    state.emit('landfall', { from: 'home', to: 'cay', tier: 'barque', stores: 2, km: 0 });
  }],
  [61, () => {
    tw.yard = { shown: { id: 'sloop' }, record: { id: 'sloop' } };
    not('down-from-the-davits', () => { state.emit('shipsboat', false); state.emit('shipsboat', true); state.emit('shipsboat', false); });   // another boat's tender
    tw.yard.record = { id: 'barque' };
    not('down-from-the-davits', () => { state.emit('shipsboat', false); state.emit('shipsboat', true); });   // lowered, not yet hoisted
    state.emit('shipsboat', false);
  }],
];
for (const [number, act] of checks) {
  const count = notices.length;
  act();
  act();
  assert.deepEqual(notices.slice(count), [number], `achievement ${number}`);
}
assert.deepEqual(checks.map(([number]) => number), ACHIEVEMENTS.map((entry) => entry.number));
assert.ok(ACHIEVEMENTS.every((entry) => entry.event && typeof entry.test === 'function'), 'every achievement has a rule');
assert.deepEqual(page.count(), [61, 61]);
assert.match(page.html(), /Unlocked on day 7\./);
assert.match(page.html(), /Measured and released/);
assert.equal(state.load(), true);
assert.equal(ach.dayOf('first-fish-aboard'), 7);
assert.equal(ach.dayOf('measured-and-released'), 7);
assert.equal(state.g.money, 41);
assert.deepEqual(state.g.achProg.methods, ['rod', 'spear', 'net', 'trap'], 'progress toward an achievement is saved');
state.g.achProg = 'broken';
state.emit('load');
assert.deepEqual(state.g.achProg, {}, 'a broken progress record is reset on load');
console.log(`PASS: all ${checks.length} achievements unlock once, near misses stay locked, and progress survives loading.`);

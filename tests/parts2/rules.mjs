// parts2.js rules, headless in node (no browser):
//   node --import ./tests/zone/on-index.mjs tests/parts2/rules.mjs
// - the six parts: three levels for sale, each about three times the one before; the two rare levels are dearer and never for sale
// - registered in shipyard.js (UPGRADES, KIND_OF, UP_KEYS after the fifteen older parts, so old co-op strings still read)
// - they fit the boats their lists say (never the dinghy or the skiff), only where she has a slot; the three boats of the second
//   wave take the parts that make sense on them (the racing yacht refuses the pot hauler, the bait tank and the casks; the junk
//   the storm sails)
// - storm sails move ocean.js's gale start and soften the knock on a real boat (applyTune); nothing else in her tune moves
// - the co-op string with every part at its top level still fits in 64 characters and reads back the same
// - the glass's words (forecastText), and createParts2's effects on fakes: chair, hauler, bait tank, casks, the glass,
//   the rare parts going to storage once each (contest win, the chronometer wreck, an older save)
// Prints ok / FAIL rows; exits 1 on any FAIL.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const { P2, PARTS2, P2_KEYS, P2_KIND, p2Fits, p2SaleMax, p2Tune, forecastText, createParts2, PLACE, idOfRig } = await import('../../parts2.js');
const { RIG } = await import('../../ship.js');
const Y = await import('../../shipyard.js');
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');

let fails = 0;
const check = (ok, text, v) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}${v !== undefined ? ' : ' + JSON.stringify(v) : ''}`); if (!ok) fails++; };
const FIRST = ['sloop', 'cutter', 'schooner', 'classic', 'dinghy', 'skiff', 'smack', 'lugger', 'catamaran'];
const SECOND = ['ketch', 'yacht', 'junk'], BIG = ['brig', 'barque'], REGION = ['outrigger', 'fjordboat'], ALL = [...FIRST, ...SECOND, ...BIG, ...REGION];
// what the second wave takes (parts2.js PLACE has where; tests/ship/clip-node.mjs checks each is clear of her)
const WAVE2 = { ketch: ['chair', 'hauler', 'storm', 'chart', 'bait', 'casks'], yacht: ['chair', 'storm', 'chart'], junk: ['chair', 'hauler', 'chart', 'bait', 'casks'] };
const OLD = ['keel', 'rudder', 'copper', 'winch', 'vane', 'sonar', 'rods', 'livewell', 'icebox', 'platform', 'crane', 'lights', 'bunk', 'signal', 'nest'];

// ── the table ──
check(P2_KEYS.length >= 6 && P2_KEYS.length <= 8, 'six to eight new parts', P2_KEYS);
for (const k of P2_KEYS) {
  const L = PARTS2[k].levels, sale = L.filter((l) => !l.rare), rare = L.filter((l) => l.rare);
  check(sale.length === 3 && p2SaleMax(k) === 3, `${k}: basic, good and best for sale`);
  const steps = sale.slice(1).map((l, i) => +(l.price / sale[i].price).toFixed(2));
  check(steps.every((s) => s >= 2.7 && s <= 3.3), `${k}: each level about three times the one before`, steps);
  check(L.slice(0, 3).every((l) => !l.rare) && rare.every((l) => l.price > sale[2].price), `${k}: a rare level comes last and is dearer than the best`, rare.map((l) => l.name));
  check(L.every((l) => /^[A-Z][^A-Z]*$/.test(l.name.replace(/Gullhaven|I\b/g, 'x')) && /\.$/.test(l.text)), `${k}: names in sentence case, texts are sentences`);
  check(['hull', 'rig', 'deck', 'cabin', 'work'].includes(PARTS2[k].kind), `${k}: a slot kind the shipyard knows`, PARTS2[k].kind);
  // every level's effect is in the number table, one value per level
  const n = { chair: P2.chair.tire, hauler: P2.hauler.reach, storm: P2.storm.gale, chart: P2.chart.hours, bait: P2.bait.wait, casks: P2.casks.litres }[k];
  check(n && n.length === L.length + 1, `${k}: one number per level in the table`, n);
}
check(Object.values(PARTS2).filter((p) => p.levels.some((l) => l.rare)).length === 2, 'two rare parts');

// ── registered in shipyard.js ──
check(OLD.every((k, i) => Y.UP_KEYS[i] === k), 'the fifteen older parts keep their order in UP_KEYS (old co-op strings read the same)');
check(P2_KEYS.every((k) => Y.UPGRADES[k] === PARTS2[k] && Y.KIND_OF[k] === P2_KIND[k] && Y.UP_KEYS.includes(k)), 'UPGRADES, KIND_OF and UP_KEYS carry the new parts');
check(Y.TIER_WORDS[3] === 'Rare', 'the shipyard names a fourth level rare');

// ── which boats ──
for (const k of P2_KEYS) {
  const on = ALL.filter((id) => Y.partFits(Y.tierOf(id), k));
  check(on.length >= 2 && on.every((id) => p2Fits(id, k)) && !on.includes('dinghy') && !on.includes('skiff'), `${k} fits ${on.join(', ')}`);
  check(PARTS2[k].boats.every((id) => ALL.includes(id) && Y.tierOf(id) >= 0), `${k}: only boats the game has are in its list`);
  for (const id of on) { const t = Y.tierOf(id); if (Y.slotCap(t, P2_KIND[k]) < 1) check(false, `${k} fits the ${id} but she has no ${P2_KIND[k]} slot`); }
  check(PARTS2[k].boats.every((id) => PLACE[id] && PLACE[id][k]), `${k}: every boat in its list has a place for it`, PARTS2[k].boats.filter((id) => !(PLACE[id] && PLACE[id][k])));
  for (const id of SECOND) { const t = Y.tierOf(id); check(t >= 0 && Y.partFits(t, k) === WAVE2[id].includes(k), `${k} ${WAVE2[id].includes(k) ? 'fits' : 'is refused by'} the ${id}`); }
}

check(ALL.every((id) => idOfRig(RIG[Y.tierOf(id)]) === id), 'idOfRig names every boat by her own id', ALL.map((id) => idOfRig(RIG[Y.tierOf(id)])));

// ── storm sails in the physics tune ──
{
  const T = { gale: 0, knock: 1 }; p2Tune(T, { storm: 3 });
  check(T.gale === 4.5 && Math.abs(T.knock - 0.7) < 1e-9, 'p2Tune at the storm locker: +4.5 m/s before the gale, knock x0.7', T);
  const T0 = { gale: 0, knock: 1 }; p2Tune(T0, {});
  check(T0.gale === 0 && T0.knock === 1, 'p2Tune with no storm sails changes nothing');
  const tuneOf = (tier, up) => { const scene = new THREE.Scene(), ocean = createOcean(scene), b = createBoat(scene, ocean, { groundAt: () => -60, spawn: { x: 0, z: 0, heading: 0 } }); Y.applyTune(b, tier, up); return Object.fromEntries(Object.entries(b.tune).filter(([, v]) => typeof v !== 'object' && typeof v !== 'function')); };   // (numbers and flags; probes is an object)
  const t = Y.tierOf('cutter'), a = tuneOf(t, {}), b = tuneOf(t, { storm: 2 }), c = tuneOf(t, { chair: 3, hauler: 3, chart: 3, bait: 3, casks: 3 });
  check(b.gale - a.gale === 3 && Math.abs(b.knock / a.knock - 0.8) < 1e-9, 'a cutter with storm jib and trysail: gale +3 m/s, knock x0.8', { gale: [a.gale, b.gale], knock: [a.knock, b.knock] });
  const moved = Object.keys(a).filter((key) => key !== 'gale' && key !== 'knock' && a[key] !== b[key]);
  check(moved.length === 0, 'storm sails move nothing else in her tune', moved);
  const moved2 = Object.keys(a).filter((key) => a[key] !== c[key]);
  check(moved2.length === 0, 'the other five parts leave her sailing alone', moved2);
}

// ── the co-op string ──
{
  const y = Y.emptyYard(); y.tier = Y.tierOf('classic'); y.name = 'Sixteen letters!'.slice(0, 16);
  y.up = Object.fromEntries(Y.UP_KEYS.map((k) => [k, Y.UPGRADES[k].levels.length]));
  y.look = Object.fromEntries(Y.LOOK_KEYS.map((k) => [k, 1]));
  const s = Y.encodeYard(y, 3), d = Y.decodeYard(s);
  check(s.length <= 64, 'the co-op string with every part at its top level fits in 64 characters', s.length);
  check(d && P2_KEYS.every((k) => !Y.partFits(y.tier, k) || d.up[k] === PARTS2[k].levels.length), 'it reads back with the new parts at their levels (rare ones too)');
}

// ── the glass ──
{
  const f = (kinds, sig, h, w) => forecastText(kinds, sig || kinds.map(() => 0.1), h, w);
  check(f(['calm', 'calm', 'calm'], null, 3) === 'The glass is steady: fair weather for the next 3 hours.', 'steady', f(['calm', 'calm', 'calm'], null, 3));
  check(f(['calm', 'calm', 'calm', 'calm', 'storm'], [0, 0, 0, 0, 0.9], 6, true) === 'The glass is falling: a storm in about 2 hours with winds near gale force.', 'falling, with the wind', f(['calm', 'calm', 'calm', 'calm', 'storm'], [0, 0, 0, 0, 0.9], 6, true));
  check(f(['squall', 'calm'], null, 3) === 'The glass is rising: clearing within the hour.', 'rising', f(['squall', 'calm'], null, 3));
  check(/^The glass is falling: fog/.test(f(['calm', 'fog'], null, 3)), 'fog is a fall of the glass');
}

// ── createParts2 on fakes ──
{
  const listeners = [], items = [];
  const g = { day: 3, time: 600, money: 0, found: {} };
  const record = { tier: Y.tierOf('cutter'), up: {}, store: [] };
  const yard = { record, shown: record, update: () => {} };
  const boat = { position: { x: 0, z: 0 }, speed: 0, anchored: false, biteQuiet: () => 0.9 };
  const said = [];
  const player = { mode: 'helm', say: (t) => said.push(t) };
  const weather = { at: (x, z, T) => ({ sigma: T > 2 * 1200 + 600 + 120 ? 0.9 : 0.05, kind: T > 2 * 1200 + 600 + 120 ? 'storm' : 'calm' }) };
  const events = { on: (fn) => listeners.push(fn) }, wrecks = { onItem: (fn) => items.push(fn) };
  const modes = { caskExtra: () => 20 };
  const state = { g, emit: () => {} };
  const api = createParts2({ state, boat, yard, player, weather, events, wrecks, modes });

  check(boat.fightTire(20) === 1 && boat.potReach() === 7 && boat.biteQuiet(0, 0) === 0.9 && modes.caskExtra() === 20 && api.reading() === '', 'with no new parts nothing changes');
  record.up = { chair: 2, hauler: 3, bait: 3, casks: 2, chart: 1 };
  check(boat.fightTire(20) === 0.7 && boat.fightTire(3) === 1, 'padded chair: a 20 kg fish tires in 70% of the time, a 3 kg fish as before', [boat.fightTire(20), boat.fightTire(3)]);
  check(boat.potReach() === 20, 'bronze pot hauler: a pot is hauled from 20 m', boat.potReach());
  check(Math.abs(boat.biteQuiet(0, 0) - 0.9 * 0.72) < 1e-9, 'teak bait tank, lying still: the wait x0.72 on top of her own', boat.biteQuiet(0, 0));
  boat.speed = 2;
  check(boat.biteQuiet(0, 0) === 0.9, 'under way at 2 m/s the bait tank does nothing');
  boat.anchored = true;
  check(Math.abs(boat.biteQuiet(0, 0) - 0.648) < 1e-9, 'at anchor it works whatever the speed reads');
  boat.speed = 0; boat.anchored = false;
  player.mode = 'swim';
  check(boat.biteQuiet(0, 0) === 0.9, 'fishing from the water, not aboard: no bait tank');
  player.mode = 'helm';
  check(modes.caskExtra() === 55, 'two casks: 35 litres more, on top of the 20 of a story reward', modes.caskExtra());
  check(/^The glass is falling: a storm in about 3 hours\.$/.test(api.reading()), 'the barometer reads a storm 3 hours out (2.4 h by the clock)', api.reading());
  record.up.chart = 3;
  check(/with winds near gale force\.$/.test(api.reading()), 'the storm glass names the wind it brings', api.reading());

  // someone else's boat in view (co-op): her parts are not yours
  yard.shown = { tier: 0, up: {} };
  check(boat.fightTire(20) === 1 && boat.potReach() === 7, 'aboard a boat that is not your own: no effect from your parts');
  yard.shown = record;

  // rare parts
  for (const fn of listeners) fn('contest', { won: false });
  check(record.store.length === 0, 'losing the contest gives nothing');
  for (const fn of listeners) fn('contest', { won: true, prize: 500 });
  for (const fn of listeners) fn('contest', { won: true, prize: 500 });
  check(record.store.filter((p) => p.k === 'chair' && p.lv === 4).length === 1 && g.parts2.rare.chair === 3, 'winning the contest puts the contest chair in storage, once', record.store);
  for (const fn of items) fn({ id: 'wk-sub-gold', kind: 'loot' });
  check(!record.store.some((p) => p.k === 'chart'), 'any other wreck find gives nothing');
  for (const fn of items) { fn({ id: 'wk-sub-chrono', kind: 'loot' }); fn({ id: 'wk-sub-chrono', kind: 'loot' }); }
  check(record.store.filter((p) => p.k === 'chart' && p.lv === 4).length === 1, 'the chronometer wreck gives the weather station, once', record.store);
  check(said.length === 2 && said.every((t) => /storage/.test(t)), 'the player is told where the part waits', said);
  check(g.money === 0, 'a rare part is a part, not money');
  const y2 = Y.cleanYard({ tier: 1, up: {}, store: record.store, owned: [1], fleet: { 1: { up: {}, look: {} } } });
  check(y2.store.length === 2, 'the shipyard keeps the rare parts in storage through a save', y2.store);

  // a save from before this part, with the chronometer already found
  const g2 = { day: 9, time: 0, found: { 'wk-sub-chrono': 1 } }, r2 = { tier: 1, up: {}, store: [] };
  createParts2({ state: { g: g2 }, boat: { position: { x: 0, z: 0 } }, yard: { record: r2, shown: r2, update: () => {} } });
  check(r2.store.length === 1 && r2.store[0].k === 'chart', 'an older save that found the chronometer gets the weather station on load');
}

console.log(fails ? `${fails} FAILED` : 'all parts2 rules pass');
process.exit(fails ? 1 : 0);

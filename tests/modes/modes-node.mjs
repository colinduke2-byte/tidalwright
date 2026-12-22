// node tests/modes/modes-node.mjs : Wayfinder's signs and the Creative sandbox's unlocks and save slot (no browser).
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const M = await import('../../modes.js');
const W = await import('../../wayfinder.js');
const C = await import('../../creative.js');
const { createGameState, SAVE_KEY, UPGRADES } = await import('../../state.js');
const { TIERS, UPGRADES: PARTS, UP_KEYS, cleanYard } = await import('../../shipyard.js');
const { keyDirAt } = await import('../../sky.js');
const { ISLANDS } = await import('../../atlas.js');
const { CHARTS: SEA_CHARTS } = await import('../../charts.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };
const v = () => ({ x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; }, normalize() { const l = Math.hypot(this.x, this.y, this.z); this.x /= l; this.y /= l; this.z /= l; return this; } });

// ── the modes data and the save
ok('Wayfinder and Creative are modes with a welcome and six tips', ['wayfinder', 'creative'].every((id) => M.MODES[id].welcome.endsWith('.') && M.MODES[id].tips.length === 6 && M.MODES[id].tips.every((t) => t.endsWith('.') && !t.includes('!'))));
ok('a Wayfinder record is a bare id', JSON.stringify(M.migrateMode({ id: 'wayfinder', food: 3 })) === '{"id":"wayfinder"}');
const cr = M.migrateMode({ id: 'creative', wx: 'hurricane', freeze: 'yes', unlocked: 1 });
ok('a damaged Creative record is repaired', cr.id === 'creative' && cr.wx === 'natural' && cr.freeze === 1 && cr.unlocked === 1, cr);
ok('prototype names are not modes', !M.isMode('toString') && !M.isMode('__proto__') && M.isMode('creative'));
ok('only Creative has its own save key', M.saveKeyFor('creative') === M.CREATIVE_SAVE_KEY && M.saveKeyFor('wayfinder') === SAVE_KEY && M.saveKeyFor('normal') === SAVE_KEY && M.MAIN_SAVE_KEY === SAVE_KEY);
{
  const s = createGameState(); s.g.money = 99; s.save();                       // a normal game in the normal slot
  const c = createGameState(); c.newGame(); M.newGameMode(c, 'creative'); c.g.money = 5; c.save();
  ok('a Creative new game saves under its own key', c.saveKey === M.CREATIVE_SAVE_KEY && JSON.parse(store.get(M.CREATIVE_SAVE_KEY)).mode.id === 'creative');
  ok('the normal save is untouched by it', JSON.parse(store.get(SAVE_KEY)).money === 99);
  const n = createGameState(); n.saveKey = M.CREATIVE_SAVE_KEY;
  ok('loading the sandbox slot gives the sandbox', n.load() && n.g.mode.id === 'creative' && n.g.money === 5);
  ok('hasSave reads either slot', n.hasSave(SAVE_KEY) && n.hasSave(M.CREATIVE_SAVE_KEY) && !n.hasSave('tidewright.none'));
  const wf = createGameState(); M.newGameMode(wf, 'wayfinder');
  ok('a Wayfinder new game stays in the normal slot', wf.saveKey === SAVE_KEY && wf.g.mode.id === 'wayfinder');
}
{
  const s = createGameState(); s.g.bag = []; s.g.day = 5; s.g.time = 0;
  const where = s.giveItem({ speciesId: 'snapper', name: 'Snapper', length: 0.4, weight: 1.2, method: 'rod', caughtDay: 4, caughtTime: 600 });
  ok('state.giveItem: a gift goes in the bag with a new id and its own catch day, and is not your catch', where === 'bag' && s.g.bag[0].id > 0 && s.g.bag[0].caughtDay === 4 && s.g.stats.caught === 0);
  for (let i = 0; i < 20; i++) s.giveItem({ speciesId: 'sardine', name: 'Sardine', length: 0.1, weight: 0.1, caughtDay: 5, caughtTime: 0 });
  ok('state.giveItem: refused when the bag is full', s.g.bag.length === s.stat('bagSlots') && s.giveItem({ speciesId: 'x', weight: 1, length: 1 }) === null);
}

// ── Wayfinder: the words
ok('bearingOf: north is -z, east is +x', W.bearingOf(0, -1) === 0 && Math.abs(W.bearingOf(1, 0) - 90) < 1e-9 && Math.abs(W.bearingOf(0, 1) - 180) < 1e-9);
ok('bowBearing matches the shipyard compass (heading 0 sails south)', Math.abs(W.bowBearing(0) - 180) < 1e-9 && Math.abs(W.bowBearing(Math.PI / 2) - 90) < 1e-9);
ok('relWords: ahead, astern, bow, beam, quarter, port and starboard', W.relWords(10, 5) === 'right ahead' && W.relWords(180, 0) === 'astern' && W.relWords(40, 0) === 'off your starboard bow'
  && W.relWords(270, 0) === 'on your port beam' && W.relWords(220, 0) === 'off your port quarter');
ok('swellWords say how it meets the hull', W.swellWords(0, 0) === 'comes from right ahead' && W.swellWords(90, 0) === 'rolls in on your starboard beam' && W.swellWords(175, 0) === 'comes from dead astern' && W.swellWords(200, 0) === 'lifts your port quarter');
// a full day of readings from the open sea and near land: never a compass point, except Polaris showing north
const cards = /\b(north|south|east|west)\w*\b|°|\d{3}/i;
let ok1 = true, polaris = 0, sunSeen = 0, birdsHome = 0, land = 0;
for (let hr = 0; hr < 24; hr += 0.5) for (const [x, z, hd] of [[1500, -800, 0.5], [0, 2600, 2], [-2900, -700, 4], [6000, 6000, 1]]) {
  const L = v(); keyDirAt(hr, L);
  const r = W.readSigns({ x, z, heading: hd, hour: hr, windDir: 4.3, wave: 1, cloud: 0.1, fog: 0, light: L, known: (id) => id === 'home' });
  for (const l of r) {
    if (l.kind === 'stars' && /Polaris/.test(l.text)) { polaris++; if (!/North is that way\./.test(l.text)) ok1 = false; continue; }
    if (cards.test(l.text) || !/\.$/.test(l.text) || /!/.test(l.text)) { ok1 = false; console.log('  bad line:', l.text); }
    if (l.kind === 'sun' && /The sun is/.test(l.text)) sunSeen++;
    if (/going home to land/.test(l.text)) birdsHome++;
    if (l.kind === 'land' && /lies/.test(l.text)) land++;
  }
}
ok('a day of readings never names a compass point (only Polaris shows north)', ok1);
ok('the readings use the sun by day, Polaris by night, birds at dusk and land in sight', sunSeen > 20 && polaris > 10 && birdsHome > 0 && land > 10, { sunSeen, polaris, birdsHome, land });
{
  const L = v(); keyDirAt(12, L);
  const fog = W.readSigns({ x: 6000, z: 6000, heading: 0, hour: 12, fog: 1, cloud: 0.95, wave: 0.1, light: L });
  ok('fog and cloud: no sun, no land, a flat sea', fog.some((l) => l.text === 'The cloud hides the sun.') && fog.some((l) => /too flat/.test(l.text)) && fog.some((l) => /Fog hides any land|No land/.test(l.text)), fog.map((l) => l.text));
  const night = W.readSigns({ x: 0, z: 0, heading: 0, hour: 23, cloud: 0.9, light: null });
  ok('a cloudy night: no stars', night.some((l) => /Cloud hides the stars/.test(l.text)));
  const unknown = W.readSigns({ x: -2700, z: 1500 + 520 + 3000, heading: Math.PI, hour: 12, light: L, known: () => false });
  ok('an island you have not found is not named', unknown.some((l) => /An island you do not know/.test(l.text)) && !unknown.some((l) => /Emberpeak/.test(l.text)), unknown.map((l) => l.text));
  const known = W.readSigns({ x: -2700, z: 1500 + 520 + 3000, heading: Math.PI, hour: 12, light: L, known: (id) => id === 'volcano' });
  ok('a high island you know is named from 3 km and is right ahead', known.some((l) => /^Emberpeak lies right ahead/.test(l.text)), known.map((l) => l.text));
  const far = W.readSigns({ x: -2700, z: 1500 + 520 + 9500, heading: Math.PI, hour: 12, light: L, known: () => true });
  ok('beyond its sight range an island does not show', !far.some((l) => /Emberpeak/.test(l.text)));
}
const F = W.wayfindingFacts();
ok('the journal facts are worked out from the sky and climate', ['rise', 'set', 'noon', 'swell'].every((k) => /^(north|south|east|west)/.test(F[k])) && F.polaris === 20, F);
ok('an old save has no landfalls; damaged ones are dropped', JSON.stringify(W.migrateWayfind(null)) === '{"land":{}}' && JSON.stringify(W.migrateWayfind({ land: { atoll: 3, nowhere: 2, cays: 'x' } })) === '{"land":{"atoll":3}}');
ok('every island has a sight range', ISLANDS.every((I) => W.WAYFINDER.sight[I.kind] > 0));

// ── Creative: everything unlocked
{
  const g = createGameState().g; g.mode = M.emptyMode('creative'); g.money = 10; g.yard = cleanYard({ tier: 0, owned: [0], fleet: { 0: { up: { keel: 1 } } } });
  C.applyUnlocks(g);
  ok('every personal upgrade at its best', Object.entries(UPGRADES).every(([k, u]) => g.upgrades[k] === u.levels.length - 1));
  ok(`all ${TIERS.length} boats owned`, g.yard.owned.length === TIERS.length);
  ok('the best of every part in storage (or fitted)', UP_KEYS.every((k) => g.yard.store.some((p) => p.k === k && p.lv === PARTS[k].levels.length)));
  ok('every sea chart and star chart', g.charts.length === SEA_CHARTS.length && SEA_CHARTS.every((c) => g.charts.includes(c.id)) && Object.keys(g.starnav.c).length === 4);
  ok('money is no object', g.money === M.CREATIVE.money && g.mode.unlocked === 1);
  const clean = cleanYard(g.yard, true);
  ok('the shipyard accepts the record (its own cleaner keeps it all)', clean.owned.length === TIERS.length && clean.store.length >= UP_KEYS.length && clean.fleet[0].up.keel === 1, { owned: clean.owned.length, store: clean.store.length });
  const n = g.yard.store.length; C.applyUnlocks(g);
  ok('unlocking again adds nothing twice', g.yard.store.length === n && g.charts.length === SEA_CHARTS.length);
  g.money = 700000; C.applyUnlocks(g);
  ok('a purse above the floor is left as it is', g.money === 700000);
}
ok('timeOfHour wraps', C.timeOfHour(6) === 300 && C.timeOfHour(30) === 300 && C.timeOfHour(-6) === 900);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

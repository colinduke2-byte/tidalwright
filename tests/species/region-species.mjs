// Phase 12 task 1.4: species by region (docs/PHASE12.md). Node only, a few seconds.
//   node --import ./tests/zone/on-index.mjs tests/species/region-species.mjs [--print]
// 1. Home keeps exactly its list: the species lists, the rod list, the bite tables, the home prices and a seeded run of
//    sealife.js at home (which species wake and where every animal swims, 200 s along a path through five zone kinds, across a
//    roster re-roll) hash to the values pinned from main before the change.
// 2. In the far coral chain (regions/coral, life.species) the far coral species spawn, bite and are listed, and the
//    Caribbean-only ones do not.
// 3. FAR_CORAL resolves in speciesById everywhere; a far coral fish has a price; a save holding far coral fish, records and
//    journal pages keeps them through a save and a load at home (species/legacy.js renames only saves older than version 3).
// --print: print the hashes instead of checking them (to re-pin after a deliberate home change; say so in the report).
import * as THREE from 'three';
import { createHash } from 'node:crypto';
const ROOT = new URL('../../', import.meta.url).href;
const imp = (p) => import(ROOT + p);
const PRINT = process.argv.includes('--print');
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond || !extra ? '' : ' :: ' + extra}`); if (!cond) fails++; };
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 12);
// Pinned on main at 6723ce5, before task 1.4 (the code then had no region species at all).
const PIN = { lists: 'b5f4679a907e', rod: '5a5c6292cbfb', bites: 'd4d884ea52c2', prices: '387ef705bcc7', run: 'b14fd96568ba' };

const SL = await imp('sealife.js');
const F = await imp('fishing.js');
const C = await imp('catch.js');
const R = await imp('region.js');
const D = await imp('species/index.js');
const CORAL = (await imp('regions/coral/region.js')).default;

// ---------------------------------------------------------------- 1. home, hashed
const KINDS = ['reef', 'kelp', 'open', 'deep', 'wreck', 'flats'], LURES = ['bait', 'spoon', 'popper', 'jig', 'plug'], WATERS = [4, 30, 200];
function biteHash() {
  const out = [];
  for (const k of KINDS) for (const l of LURES) for (const w of WATERS) for (const troll of [false, true]) {
    const t = F.biteTable(k, l, w, { trolling: troll, speed: troll ? 3 : 0, alsoOpen: k === 'reef' && w > 10, hour: 10 });
    out.push([k, l, w, troll, t.ids.join(','), t.w.map((x) => x.toFixed(6)).join(','), Number.isFinite(t.mean) ? t.mean.toFixed(6) : 'inf']);
  }
  return hash(out);
}
// A seeded sealife run: a stand-in world (flat floor 25 m down), the fixed placement budget, a path through the home zones.
const PATH = [[60, -84], [1200, 1500], [1920, 2200], [3228, -3244], [-3920, -1640], [2400, 6900]];
function runLife(path, steps = 2000, dt = 0.1) {
  const scene = new THREE.Scene();
  const world = { spawn: { x: path[0][0], z: path[0][1], heading: 0 }, groundAt: () => -25 };
  const life = SL.createSeaLife(scene, world, { keepS: 20 });
  life.fixedBudget = true;
  const per = Math.floor(steps / path.length), woke = new Set();
  let t = 0;
  for (let s = 0; s < steps; s++) {
    const [x, z] = path[Math.min(path.length - 1, Math.floor(s / per))];
    t += dt; life.update(dt, t, { x, y: -4, z });
    for (const id of life.awakeSpecies) woke.add(id);
  }
  const pos = [];
  for (const p of life.populations) if (p.awake) { const a = []; for (let i = 0; i < p.p.length; i++) a.push(Math.round(p.p[i] * 100)); pos.push([p.sp.id, a]); }
  life.offShift?.(); life.offRegion?.();
  return { woke: [...woke].sort(), pos, life };
}
const homeIds = SL.ALL_SPECIES.map((s) => s.id);
const homePrices = Object.fromEntries(homeIds.filter((id) => C.ZONE_PRICES[id]).map((id) => [id, C.ZONE_PRICES[id]]));
const got = {
  lists: hash([SL.SPECIES.map((s) => s.id), homeIds, D.default.map((e) => e.id)]),
  rod: hash(F.rodSpecies().map((s) => s.id)),
  bites: biteHash(),
  prices: hash(homePrices),
};
const home = runLife(PATH);
got.run = hash([home.woke, home.pos]);
console.log(`home run: ${home.woke.length} species woke, ${home.pos.length} awake at the end`);
if (PRINT) console.log(JSON.stringify(got));
else for (const k of Object.keys(PIN)) ok(`home ${k} hash unchanged (${got[k]})`, got[k] === PIN[k], `pinned ${PIN[k]}`);
const farIds = D.FAR_CORAL.map((e) => e.id);
const rodHome = hash(F.rodSpecies().map((s) => s.id));   // (after the run: the legends sealife adds are on the rod list)
ok('home: no far coral species woke on the home path', !home.woke.some((id) => farIds.includes(id)), home.woke.filter((id) => farIds.includes(id)).join());
ok('home: no far coral species bites', KINDS.every((k) => LURES.every((l) => !F.biteTable(k, l, 30).ids.some((id) => farIds.includes(id)))));

// ---------------------------------------------------------------- 2. the far coral chain
ok('the coral package lists its species and every name resolves', Array.isArray(CORAL.life.species) && D.speciesSet(CORAL.life.species).unknown.length === 0, D.speciesSet(CORAL.life.species)?.unknown.join());
const coralSet = D.speciesSet(CORAL.life.species);
ok('every species FAR_CORAL exports is in the coral list', farIds.every((id) => coralSet.has(id)), farIds.filter((id) => !coralSet.has(id)).join());
const CARIB = D.GROUPS.caribbean.map((e) => e.id).concat(['queenangel', 'frenchgrunt', 'snapper', 'stoplightparrot', 'nassaugrouper', 'garibaldi', 'calicobass']);
ok('no Caribbean-only species is in the coral list', !CARIB.some((id) => coralSet.has(id)));
R.setRegion(CORAL);
ok('in coral: listedHere follows the package', SL.listedHere('napoleonwrasse') && SL.listedHere('manta') && !SL.listedHere('queenangel') && !SL.listedHere('graysby'));
const reef = CORAL.atlas.zones.find((z) => z.kind === 'reef');
const rx = reef.x + (reef.r ? reef.r * 0.8 : 0), rz = reef.z;
ok('the coral reef point is in a reef zone', SL.zoneKindAt(rx, rz) === 'reef', SL.zoneKindAt(rx, rz));
const cpath = [[rx, rz], [rx + 40, rz + 20]];
const coral = runLife(cpath, 900);
const farWoke = coral.woke.filter((id) => farIds.includes(id)), caribWoke = coral.woke.filter((id) => CARIB.includes(id));
ok(`in coral: far coral species spawn (${farWoke.length}: ${farWoke.slice(0, 6).join(', ')} ...)`, farWoke.length >= 5);
ok('in coral: nothing unlisted spawns, no Caribbean-only species', coral.woke.every((id) => coralSet.has(id)) && !caribWoke.length, coral.woke.filter((id) => !coralSet.has(id)).join());
const animals = coral.life.populations.filter((p) => p.awake && farIds.includes(p.sp.id));
ok('in coral: far coral animals are in the water near the focus', animals.some((p) => p.groups.some((g) => !g.hidden && Math.hypot(g.hx - rx, g.hz - rz) < 400)));
const bitesHere = new Set(); for (const l of LURES) for (const w of [8, 30]) for (const id of F.biteTable('reef', l, w, { alsoOpen: true }).ids) bitesHere.add(id);
const farBites = [...bitesHere].filter((id) => farIds.includes(id));
ok(`in coral: far coral fish bite on the reef (${farBites.join(', ')})`, farBites.length >= 3);
ok('in coral: every bite is a listed species', [...bitesHere].every((id) => coralSet.has(id)), [...bitesHere].filter((id) => !coralSet.has(id)).join());
const openBites = F.biteTable('open', 'plug', 200, { trolling: true, speed: 3 }).ids;
ok('in coral: the open sea still bites (pelagics on the list)', openBites.length > 0 && openBites.every((id) => coralSet.has(id)), openBites.join());
ok('in coral: the region list holds the far coral species and only listed ones', SL.regionSpecies().every((s) => coralSet.has(s.id)) && farIds.every((id) => SL.regionSpecies().some((s) => s.id === id)));
R.setRegion(R.home());
ok('back home: the rod list is the home one again', hash(F.rodSpecies().map((s) => s.id)) === rodHome && SL.regionSpecies() === SL.ALL_SPECIES);
ok('back home: listedHere is the default list again', SL.listedHere('queenangel') && !SL.listedHere('napoleonwrasse'));

// ---------------------------------------------------------------- 3. far coral everywhere: speciesById, prices, saves
ok('speciesById resolves every FAR_CORAL species at home', farIds.every((id) => SL.speciesById(id)?.id === id), farIds.filter((id) => !SL.speciesById(id)).join());
ok('far coral species are resolved like the home ones (length, depth band, body)', farIds.every((id) => { const s = SL.speciesById(id); return s.length > 0 && Array.isArray(s.depth) && s.body; }));
const priced = farIds.filter((id) => { const e = D.FAR_CORAL.find((x) => x.id === id); return e.price != null && !e.protected; });
ok('a far coral fish has its own price (not the fallback)', priced.length > 0 && priced.every((id) => C.ZONE_PRICES[id]), priced.filter((id) => !C.ZONE_PRICES[id]).join());
const { createGameState } = await imp('state.js');
const store = new Map();
const S = createGameState();
S.store = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, v); }, removeItem: (k) => { store.delete(k); } };
S.newGame();
const far = ['napoleonwrasse', 'emperorangel', 'bluestripesnapper'].filter((id) => farIds.includes(id));
S.g.bag = far.map((id, i) => ({ id: i + 1, speciesId: id, name: SL.speciesById(id).name, length: 0.5, weight: 2, method: 'spear', caughtDay: 3 }));
S.g.stats = { ...(S.g.stats || {}), best: Object.fromEntries(far.map((id) => [id, 2])) };
S.g.journal = { s: [far[0]], e: {}, r: [], p: Object.fromEntries(far.map((id) => [id, [1, 1, 3, 2000, 50, 3]])), h: null };
S.save({ now: true });
const S2 = createGameState(); S2.store = S.store;
ok('a save with far coral fish loads', S2.load() === true);
ok('far coral fish in the bag survive a save and a load', S2.g.bag.map((f) => f.speciesId).join() === far.join(), S2.g.bag.map((f) => f.speciesId).join());
ok('their records and journal pages survive', far.every((id) => S2.g.stats.best[id] === 2 && Array.isArray(S2.g.journal.p[id])) && S2.g.journal.s[0] === far[0]);
const { migrateSave } = await imp('save-migrate.js');
const v1 = migrateSave({ version: 1, money: 5, bag: [{ id: 1, speciesId: 'napoleonwrasse', name: 'Humphead wrasse' }], hold: [] }, JSON.parse(store.values().next().value));
ok('an old save (version 1) still has its old species moved to their stand-ins', v1 && v1.bag[0].speciesId === 'blueparrot');

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

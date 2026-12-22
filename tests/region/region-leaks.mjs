// Phase 13 leak fix: no home species spawns in a region that does not list it (docs/BACKLOG.md "Phase 13: home species in the
// north"). Node only, a few seconds:
//   node --import ./tests/zone/on-index.mjs tests/region/region-leaks.mjs [--print]
// A diver once met a curious Nassau grouper in Kelp Sound ("A curious grouper has decided to follow you.", and the journal logged
// it): critters.js placed its animals by zone kind and never read the region's species list. This test samples every spawn path
// that runs in node, in the north and in the far coral chain, and checks that each species it shows is on the region's list
// (species/index.js speciesSet of the package's life.species, which sealife.js listedHere reads):
//   1. home is as it was: a seeded critters.js run at home (which sites every kind fills along a path, seeded, and which data
//      species are near the diver) and the shark census over the home sea hash to the values pinned on main before the fix
//      (cec246d); a curious grouper still follows the diver at home. (Where an animal swims is not hashed: some behaviours use
//      Math.random.)
//   2. the north: the package lists its species (not null, so not the home catalogue), and the critters (hand-made kinds,
//      friends, the data species), the journal sightings and lines, sealife.js, the shark census and the encounter tables
//      show only listed species, at the bottom and at the surface (no spinner dolphin in Longfjord); the home encounter kinds
//      do not roll; no curious grouper follows the diver;
//   3. the far coral chain: the same checks against the coral list, which pins the Phase 12 fix (sealife.js, fishing) and the
//      critters and sharks too.
// schools.js needs a canvas, so its bait balls and tornados are checked in the browser (tests/region/north-gate.mjs and
// coral-gate.mjs, their Phase 13 leak blocks).
// --print: print the home hashes instead of checking them (to re-pin after a deliberate home change; say so in the report).
import * as THREE from 'three';
import { createHash } from 'node:crypto';
const ROOT = new URL('../../', import.meta.url).href;
const imp = (p) => import(ROOT + p);
const PRINT = process.argv.includes('--print');
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond || !extra ? '' : ' :: ' + extra}`); if (!cond) fails++; };
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 12);
// A test clock for the build ledger (lod.js frameBudget): time stands still inside a frame, so critters.js streams every cell
// near the diver at once and the run does not depend on how busy the machine is.
let clockMs = 0;
performance.now = () => clockMs;
// Pinned on main at cec246d, before the fix.
const PIN = {
  home: { critters: 'fd5e5db75f37', sharks: '2d1007a23cd8', schools: 'd5e74bc5998b' },
  coral: { critters: 'f1dc47317be1', sharks: '58e8a736bd5f', schools: 'c33693236c80', life: '0f8a6bd47d00', rod: '46d7eb2f4824' }   // (critters, schools: seeded by where they are, so new values where the chain lies in the one sea; the kinds are the same)  rod: Phase 14 trade2 made three coral fish aquarium fish (hand net only),
};

// schools.js draws its foam on a canvas: a do-nothing 2D context is enough here (nothing is rendered)
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}) });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
const R = await imp('region.js');
const { frameBudget } = await imp('lod.js');
const SL = await imp('sealife.js');
const CR = await imp('critters.js');
const SH = await imp('sharks.js');
const EN = await imp('encounters.js');
const SC = await imp('schools.js');
const D = await imp('species/index.js');
const NORTH = (await imp('regions/north/region.js')).default;
const CORAL = (await imp('regions/coral/region.js')).default;

// A stand-in seabed: 4 to 26 m deep in long swells, so every kind finds its depth and slope somewhere.
const groundAt = (x, z) => -(4 + 22 * (0.5 + 0.5 * Math.sin(x * 0.013) * Math.cos(z * 0.017)));
const world = { groundAt, spawn: { x: 0, z: 0, heading: 0 } };
// The species each active critter shows (its journal id).
function shown(c) {
  const S = c.systems, out = [];
  const on = (slots) => slots.filter((o) => o.on);
  for (const o of on(S.hermits.slots)) out.push(['hermit', 'hermitcrab', o.site.key]);
  for (const o of on(S.octopus.slots)) out.push(['octopus', 'dayoctopus', o.site.key]);
  for (const o of on(S.seahorses.slots)) out.push(['seahorse', 'seahorse', o.site.key]);
  for (const o of on(S.morays.slots)) out.push(['moray', o.kind.id, o.site.key]);
  for (const o of on(S.rays.slots)) out.push(['ray', 'stingray', o.site.key]);
  for (const o of on(S.cleaners.slots)) out.push(['cleaner', 'cleanerwrasse', o.site.key], ['cleaner', 'cleanershrimp', o.site.key]);
  for (const o of on(S.followers.slots)) out.push([o.kind, o.kind === 'grouper' ? 'nassaugrouper' : 'batfish', o.site.key]);
  for (const g of S.generic.near) out.push(['gen', g.sp.id, g.key]);
  return out.sort((a, b) => (a.join() < b.join() ? -1 : 1));
}
// A seeded critters.js run: the diver swims a slow circle at each point, 3 m above the floor, for `secs` seconds.
function critterRun(points, secs = 8) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 400);
  const sights = [], says = [];
  const state = { g: { day: 1 }, hour: () => 11, emit: (e, id) => { if (e === 'sighting') sights.push(id); }, save() {} };
  const player = { say: (t) => says.push(t), facing: 0, mode: 'dive', position: new THREE.Vector3() };
  const memory = { trust: () => 0, seen() {} };
  const c = CR.createCritters({ scene, world, camera, state, player, memory });
  // the friends at fixed sites, as guides.js puts them (home places: in a region they are that region's water)
  c.spawner.add('grouper', [{ x: 74, z: -60, friend: 'bruno' }], 'friends');
  c.spawner.add('octopus', [{ x: 52, z: -70, friend: 'inka', hab: 'reef' }], 'friends');
  c.spawner.add('batfish', [{ x: 66, z: -96, friend: 'pip' }], 'friends');
  const seen = [], kinds = new Set();
  let t = 0;
  const n = Math.round(secs / 0.1);
  for (const [px, pz] of points) {
    for (let s = 0; s < n; s++) {
      t += 0.1;
      const a = s * 0.02, x = px + Math.sin(a) * 6, z = pz + Math.cos(a) * 6, y = groundAt(x, z) + 3;
      player.position.set(x, y, z); player.facing = a + Math.PI / 2;
      camera.position.set(x, y, z); camera.lookAt(x + Math.cos(a), y - 0.3, z - Math.sin(a)); camera.updateMatrixWorld();
      clockMs += 100; frameBudget.begin(); c.update(0.1, t, player.position, 'dive');
    }
    for (const r of shown(c)) { kinds.add(r[1]); seen.push(r); }
    // then hang still 2 m from each follower that is out (not a friend) for a few seconds: it comes to look and tags along
    for (const o of c.systems.followers.slots.filter((q) => q.on && !q.friend)) {
      const x = o.x + 2, z = o.z, y = o.y;
      for (let s = 0; s < 40; s++) { t += 0.1; player.position.set(x, y, z); camera.position.set(x, y, z); camera.updateMatrixWorld(); clockMs += 100; frameBudget.begin(); c.update(0.1, t, player.position, 'dive'); }
    }
  }
  c.dispose && c.dispose();
  c.offShift && c.offShift();
  return { ids: kinds, seen, sights: [...new Set(sights)].sort(), says: [...new Set(says)].sort() };
}
// A seeded schools.js run: at each point, under water, at dawn, noon and dusk of three days: the bait balls it schedules (and
// their predators) and the tornados it draws, with the species of each.
function schoolsRun(points) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(70, 1.6, 0.1, 600);
  const state = { g: { day: 1, time: 0 } };
  const player = { mode: 'dive', position: new THREE.Vector3() };
  const S = SC.createSchools({ scene, world, ocean: { heightAt: () => 0 }, camera, state, player });
  const out = [], ids = new Set(), near = [];
  let t = 0;
  for (const [px, pz] of points) for (const day of [1, 2, 3]) for (const h of [6.3, 12, 18.8]) {
    state.g.day = day; state.g.time = h / 24 * 1200;
    for (let s = 0; s < 12; s++) {
      t += 0.25; const a = s * 0.5, y = -6;
      player.position.set(px, y, pz); camera.position.set(px, y, pz); camera.lookAt(px + Math.sin(a) * 10, y, pz + Math.cos(a) * 10); camera.updateMatrixWorld();
      S.update(0.25, t, player.position);
      for (const q of S.schoolsNear(px, y, pz, 400, near)) if (q.species) ids.add(q.species);
    }
    const st = S.status();
    out.push([st.live.map((b) => [b.id, b.kind, b.mix]), st.tornados.map((T) => T.id)]);
  }
  S.dispose && S.dispose();
  return { out, ids };
}
// The shark census over a grid round each point: the species (sharks.js sid) of every kind it puts in the water.
function sharkCensus(points) {
  const out = [], ids = new Set(), o = {};
  for (const [px, pz] of points) for (let dx = -300; dx <= 300; dx += 150) for (let dz = -300; dz <= 300; dz += 150) for (const clock of [0, 700, 5000]) {
    SH.census(px + dx, pz + dz, clock, (x, z) => groundAt(x, z) - 30, o);
    const row = [];
    for (const k of ['greyreef', 'tiger', 'hammerhead', 'greatwhite', 'greyreefshark']) if (o[k] > 0) { row.push(`${k}${o[k]}`); ids.add(SH.KINDS[k].sid); }
    out.push(row.join(','));
  }
  return { ids, out };
}
// A seeded sealife.js run (tests/species/region-species.mjs's shape): which species wake on a path.
function lifeRun(points, steps = 900, y = -4) {
  const scene = new THREE.Scene();
  const life = SL.createSeaLife(scene, { spawn: { x: points[0][0], z: points[0][1], heading: 0 }, groundAt: () => -25 }, { keepS: 20 });
  life.fixedBudget = true;
  const per = Math.floor(steps / points.length), woke = new Set();
  let t = 0;
  for (let s = 0; s < steps; s++) { const [x, z] = points[Math.min(points.length - 1, Math.floor(s / per))]; t += 0.1; life.update(0.1, t, { x, y, z }); for (const id of life.awakeSpecies) woke.add(id); }
  life.offShift?.(); life.offRegion?.();
  return woke;
}
const zonePoints = (pkg) => pkg.atlas.zones.flatMap((Z) => { const r = Z.r ?? Math.min(Z.rx, Z.rz); return [[Z.x, Z.z], [Z.x + r * 0.4, Z.z - r * 0.3]]; });
const sitePoints = (pkg) => Object.values(pkg.sites || {}).filter((s) => s && Number.isFinite(s.x) && Number.isFinite(s.z)).map((s) => [s.x, s.z]);
const bad = (ids, set) => [...ids].filter((id) => !set.has(id));

// ---------------------------------------------------------------- 1. home and the far coral chain, hashed
// The same seeded runs at home and in the chain hash to the values pinned on main before the fix: what critters.js, schools.js
// and the shark census put in the water there has not changed (coral lists them: life.critters). In the chain also the sealife.js
// run and the rod list, which life.critters must not reach.
const F = await imp('fishing.js');
const got = {};
R.setRegion(R.home());
const HOME_PTS = [[60, -84], ...zonePoints({ atlas: { zones: R.home().atlas.zones.filter((Z) => !/^(coral|north)-/.test(Z.id)) } })];   // (the home sea's own zones: the far shores stand in the same atlas now)
const home = critterRun(HOME_PTS);
const homeSharks = sharkCensus(HOME_PTS), homeSchools = schoolsRun(HOME_PTS);
got.home = { critters: hash(home.seen), sharks: hash(homeSharks.out), schools: hash(homeSchools.out) };
console.log(`home: ${home.ids.size} critter species shown (${[...home.ids].sort().join(' ')}); sharks ${[...homeSharks.ids].join(' ')}; schools ${[...homeSchools.ids].join(' ')}`);
R.setRegion(CORAL);
const CORAL_PTS = [...zonePoints(CORAL), ...sitePoints(CORAL)];
const coral = critterRun(CORAL_PTS), coralSharks = sharkCensus(CORAL_PTS), coralSchools = schoolsRun(CORAL_PTS);
got.coral = { critters: hash(coral.seen), sharks: hash(coralSharks.out), schools: hash(coralSchools.out), life: hash([...lifeRun(CORAL_PTS)].sort()), rod: hash(F.rodSpecies().map((sp) => sp.id)) };
console.log(`coral: ${coral.ids.size} critter species shown (${[...coral.ids].sort().join(' ')}); sharks ${[...coralSharks.ids].join(' ')}; schools ${[...coralSchools.ids].join(' ')}`);
R.setRegion(R.home());
if (PRINT) console.log(JSON.stringify(got));
else for (const w of Object.keys(PIN)) for (const k of Object.keys(PIN[w])) ok(`${w} ${k} hash unchanged (${got[w][k]})`, got[w][k] === PIN[w][k], `pinned ${PIN[w][k]}`);
ok('home: a curious grouper still follows the diver at home', home.says.includes('A curious grouper has decided to follow you.') && home.sights.includes('nassaugrouper'), home.says.join(' | '));
ok('home: the curious grouper and every hand-made kind still live at home', ['nassaugrouper', 'batfish', 'dayoctopus', 'hermitcrab'].every((id) => home.ids.has(id)), [...home.ids].join(' '));
ok('home: every critters kind is at home', CR.KINDS.every((k) => CR.kindHere(k)));
ok('the chain: a curious grouper still follows the diver there (it is on the chain\'s critters list)', coral.says.includes('A curious grouper has decided to follow you.'), coral.says.join(' | '));

// ---------------------------------------------------------------- 2 and 3. the north and the far coral chain
for (const [pkg, extra] of [[NORTH, 'the north'], [CORAL, 'the far coral chain']]) {
  R.setRegion(pkg);
  const list = D.speciesSet(pkg.life && pkg.life.species);
  ok(`${extra}: the package lists its species (not the home catalogue) and every name resolves`, !!list && list.unknown.length === 0, list ? list.unknown.join() : 'null');
  if (!list) continue;
  // what critters.js, schools.js and the shark census may show: the list, and the package's life.critters (ids of the catalogue
  // or of critters-species.js)
  const shownList = new Set(list), critterIds = new Set(CR.CRITTER_SPECIES.map((e) => e.id)), more = (pkg.life.critters || []);
  const unknownMore = [];
  for (const name of more) { const s1 = D.speciesSet([name]); if (s1.unknown.length && !critterIds.has(name)) unknownMore.push(name); for (const id of s1) shownList.add(id); if (critterIds.has(name)) shownList.add(name); }
  ok(`${extra}: every name in life.critters resolves (${more.length})`, unknownMore.length === 0, unknownMore.join(' '));
  ok(`${extra}: life.critters never reaches sealife.js or fishing (none of its names is listedHere unless in life.species)`, more.every((id) => list.has(id) || !SL.listedHere(id)), more.filter((id) => !list.has(id) && SL.listedHere(id)).join(' '));
  const pts = [...zonePoints(pkg), ...sitePoints(pkg)];
  const C = critterRun(pts);
  console.log(`${extra}: critters shown ${[...C.ids].sort().join(' ') || 'none'}; sightings ${C.sights.join(' ') || 'none'}; lines ${C.says.join(' | ') || 'none'}`);
  ok(`${extra}: every critter shown is listed (${C.ids.size} species, ${C.seen.length} animals at ${pts.length} places)`, bad(C.ids, shownList).length === 0, bad(C.ids, shownList).join(' '));
  ok(`${extra}: every journal sighting from the critters is listed`, bad(C.sights, shownList).length === 0, bad(C.sights, shownList).join(' '));
  const LINES = { grouper: /grouper/, batfish: /batfish/, octopus: /octopus/, seahorse: /seahorse/, moray: /moray/, ray: /A ray /, cleaner: /cleaner shrimp|cleaning station/, hermit: /hermit crab/ };
  const away = CR.KINDS.filter((k) => !CR.kindHere(k)), heard = C.says.filter((s) => away.some((k) => LINES[k].test(s)));
  ok(`${extra}: no line about a kind the region does not have (${away.join(' ') || 'none away'})`, heard.length === 0, heard.join(' | '));
  if (!shownList.has('nassaugrouper')) ok(`${extra}: no Nassau grouper anywhere (critters, friends, sightings, the follow line)`, !C.ids.has('nassaugrouper') && !C.sights.includes('nassaugrouper') && !C.says.some((s) => /grouper/.test(s)), C.says.join(' | '));
  const kinds = CR.KINDS.filter((k) => CR.kindHere(k));
  ok(`${extra}: the kinds that live here are the ones whose species are listed (${kinds.join(' ') || 'none'})`, kinds.every((k) => CR.KIND_SPECIES[k].every((id) => shownList.has(id))) && CR.KINDS.filter((k) => !kinds.includes(k)).every((k) => CR.KIND_SPECIES[k].some((id) => !shownList.has(id))));
  const S = sharkCensus(pts);
  ok(`${extra}: the shark census puts only listed sharks in the water (${[...S.ids].join(' ') || 'none'})`, bad(S.ids, shownList).length === 0, bad(S.ids, shownList).join(' '));
  const Sc = schoolsRun(pts);
  ok(`${extra}: schools.js shows only listed fish (${[...Sc.ids].join(' ') || 'none'})`, bad(Sc.ids, shownList).length === 0, bad(Sc.ids, shownList).join(' '));
  const woke = lifeRun(pts);
  ok(`${extra}: sealife.js wakes only species of life.species (${woke.size})`, bad(woke, list).length === 0, bad(woke, list).join(' '));
  // at the surface too (a boat in Longfjord, by the Ice Wall: the pods, spinner and bottlenose dolphins among them, once leaked)
  const top = lifeRun(pts, 900, -1);
  ok(`${extra}: at the surface sealife.js wakes only species of life.species (${top.size}), no dolphin the region does not list`, bad(top, list).length === 0 && ['spinner', 'dolphin'].every((id) => list.has(id) || !top.has(id)), bad(top, list).join(' '));
  const G = await imp('regiongate.js');
  ok(`${extra}: the home encounter kinds (dolphins on the bow, mantas, whale shark, turtles nesting, sea lions, Old Barnacle) do not roll here`, (await imp('places.js')).ONE ? !R.isHome() && G.here({}) : !G.here({}) && !G.here({ region: 'home' }));   // (one sea: encounters.js seaTable, the open sea's table wherever isHome() is false)
  const enc = [...EN.SEA_ENCOUNTERS, ...Object.keys(EN.regionKindsOf(pkg)).map((id) => EN.ENCOUNTERS.find((e) => e.id === id))].filter((e) => e && e.species);
  ok(`${extra}: the encounters that can roll here show only listed species (${enc.map((e) => e.species).join(' ')})`, enc.every((e) => list.has(e.species)), enc.filter((e) => !list.has(e.species)).map((e) => e.species).join(' '));
}
R.setRegion(R.home());
ok('back home: every critters kind lives here again', CR.KINDS.every((k) => CR.kindHere(k)));

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

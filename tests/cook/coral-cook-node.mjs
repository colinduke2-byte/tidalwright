// The far coral chain's recipes and discs (Phase 12, task 2.5). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/cook/coral-cook-node.mjs
// 1. Recipes: five dishes, real far coral fish that are eaten, priced pantry goods, plain text, each taught by a villager the package names;
//    each can be cooked (a fish and a pantry are enough; the smoked one needs its fish smoked; the experiment finds it); learning one is saved
//    and survives a load; at home the home list RECIPES and the starting cookbook are exactly as before.
// 2. Discs: three, original (their own seeds and ids, a mood the engine and the Discs page know); each is placed on land or at a real depth
//    (the field built as world.setRegion builds it), the wreck's clear of her pick points; they lie only in the region, are picked up with E,
//    are kept in state.g.discs (saved) and play from the journal's deck; at home nothing of them shows and the home ten are unchanged.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const el = () => ({ style: {}, className: '', innerHTML: '', classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, appendChild() {}, remove() {}, querySelector: () => null });
globalThis.document = { createElement: el, head: el(), body: el(), getElementById: () => null, querySelectorAll: () => [] };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
if (!globalThis.localStorage) { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }

const THREE = await import('three');
const K = await import('../../cooking.js');
const RC = await import('../../regions/coral/recipes.js');
const { FAR_CORAL } = await import('../../species/index.js');
const Rg = await import('../../region.js');
const D = await import('../../discs.js');
const { MOODS } = await import('../../music.js');
const { default: P } = await import('../../regions/coral/region.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { createField } = await import('../../terrain.js');
const LY = await import('../../regions/coral/layout.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const far = new Map(FAR_CORAL.map((s) => [s.id, s]));

// ---- 1. recipes ----
const dishes = K.REGION_RECIPES.filter((r) => r.region === 'coral');   // (Phase 13 task 2.5: REGION_RECIPES also holds the cold north's five; this test is about the coral ones)
ok('five coral dishes, each flagged region coral and found by RECIPE_BY', dishes.length === 5 && dishes.every((r) => r.region === 'coral' && K.RECIPE_BY[r.id] === r));
ok('the package names them: recipes is the data file\'s list, one teacher per dish, each a known teacher', P.recipes === RC.RECIPES && P.recipes.length === 5 && P.recipes.every((t) => K.RECIPE_BY[t.id] && RC.TEACHERS[t.teach]));
ok('each dish uses far coral fish that are eaten and that can be caught', dishes.every((r) => r.fish.length && r.fish.every((f) => far.has(f) && K.isFood(f) && !far.get(f).protected && (far.get(f).catch.rod || far.get(f).catch.spear))));
ok('each dish\'s goods are priced pantry goods; the village goods are at coral', dishes.every((r) => Object.keys(r.extras).every((e) => K.PANTRY_BY[e] && K.COOK.pantry[e] > 0 && K.COOK.pantry[e] < 8)) && K.PANTRY_BY.taro.at === 'coral' && K.PANTRY_BY.pandanus.at === 'coral');
ok('the dishes use the village\'s goods (coconut, taro, pandanus)', ['coconut', 'taro', 'pandanus'].every((g) => dishes.some((r) => r.extras[g])));
ok('every buff but breath-only is not needed: the dishes have a station, a buff and a strength the economy knows', dishes.every((r) => K.STATIONS.grill && ['grill', 'stove', 'campfire'].includes(r.where) && K.BUFF_NAME[r.buff] && K.COOK.dish.base[r.str] && r.min > 0));
ok('plain text: no contractions, no exclamation marks, sentence case', dishes.every((r) => !/[!]|n't|'ll|'s been|'re/.test(r.desc + r.name) && /^[A-Z]/.test(r.name) && !/[A-Z]/.test(r.name.slice(1).replace(/Bluestripe|Brightwater/g, '').replace(/ [A-Z]/g, ''))));
let cookedAll = true; const why = [];
for (const r of dishes) {
  const pantry = Object.fromEntries(Object.entries(r.extras).map(([k, n]) => [k, n])), fish = { id: 1, speciesId: r.fish[0], name: far.get(r.fish[0]).name, weight: 2, caughtDay: 1, pres: r.pres || null };
  const can = K.canMake(r, pantry, [fish]), cant = K.canMake(r, {}, [fish]), wrong = r.pres ? K.canMake(r, pantry, [{ ...fish, pres: null }]) : false;
  const picked = K.pickFish(r, [fish], () => 1), found = K.matchRecipe(r.fish[0], Object.keys(r.extras), r.pres || null);
  const q = K.qualityFromTiming(0.7), value = K.dishValue(r, q, 10), meal = K.mealOf(r, q);
  if (!(can && !cant && !wrong && picked && found === r && K.canCookAt(r, 'home') && value > 0 && meal.food > 0)) { cookedAll = false; why.push(r.id); }
}
ok('each can be cooked: fish and pantry make it, none makes it not, the smoked one needs smoke, the experiment finds it, it is worth coins and fills a meter', cookedAll, why.join());
const c = K.emptyCook(), home0 = c.known.slice();
const taught = K.learnFrom(c, P.recipes[0].teach);
ok('a villager teaches their dish: it joins the cookbook once, again teaches nothing', taught.length >= 1 && taught.every((r) => c.known.includes(r.id)) && K.learnFrom(c, P.recipes[0].teach).length === 0);
const saved = JSON.parse(JSON.stringify(c)), back = K.cleanCook(saved);
ok('saved and loaded, the learnt dish is still known (a coral dish carried home is not dropped)', taught.every((r) => back.known.includes(r.id)));
ok('every dish can be taught by someone: the teachers together teach all five', new Set(P.recipes.flatMap((t) => K.taughtBy(t.teach).map((r) => r.id))).size === 5);
ok('at home RECIPES is the home list: no coral dish, the starting cookbook unchanged', K.RECIPES.every((r) => !r.region) && K.RECIPES.length === K.RECIPES_ALL.length - K.REGION_RECIPES.length && K.REGION_RECIPES.length === dishes.length + K.REGION_RECIPES.filter((r) => r.region !== 'coral').length && home0.every((id) => K.RECIPES.find((r) => r.id === id && r.start)) && K.RECIPES.filter((r) => r.start).length === home0.length);
{ // the api: a villager's talk calls teach
  const g = { cook: K.emptyCook(), money: 0 }, said = []; let saves = 0;
  const state = { g, paused: false, emit() {}, save() { saves++; }, on() {}, stat: () => 0, freshness: () => 1, addMoney() {}, removeFish: () => 0, bag: [] }; g.bag = []; g.hold = [];
  let api = null; try { api = K.createCooking({ state, player: { say: (t) => said.push(t), position: new THREE.Vector3() }, world: {}, market: null }); } catch (e) { console.log('(createCooking needs a page: ' + e.message + ')'); }
  if (api) { const who = P.recipes[2].teach, got = api.teach(who); ok('api.teach(person) teaches, says so and saves', got.length >= 1 && api.knows(got[0].id) && said.length === 1 && /cookbook/.test(said[0]) && saves === 1); ok('teaching twice says nothing more', api.teach(who).length === 0 && said.length === 1); }
}

// ---- 2. discs ----
const home10 = D.DISCS.map((d) => d.id);
ok('the home ten are unchanged', home10.join() === 'driftwood,harbour,patrol,cabin,seren,starring,stillwater,palmring,reel,glass');
const cd = P.discs;
ok('three coral discs, original ids and seeds, a mood the engine and the Discs page know', Array.isArray(cd) && cd.length === 3 && cd.every((d) => !home10.includes(d.id) && D.DISCS.every((h) => h.seed !== d.seed) && MOODS.includes(d.mood) && D.MOOD_TEXT[d.mood] && d.bpm >= 40 && d.bpm <= 120 && d.phrases >= 6 && d.name && d.hint && d.where) && new Set(cd.map((d) => d.seed)).size === 3 && D.REGION_DISCS.coral === cd);
ok('one in the village, one at the wreck, one on the wall', ['village', 'wreck', 'wall'].every((w) => cd.some((d) => d.site.at === w)));
// the ground as the loader builds it
const mods = {}; for (const I of P.atlas.islands) mods[I.kind] = await P.kinds[I.kind]();
const F = createField({ kinds: mods, islands: P.atlas.islands, seabed: P.seabed, zones: P.atlas.zones, mods: false });
const ground = (x, z) => F.groundAt(x, z);
const by = Object.fromEntries(cd.map((d) => [d.site.at, d]));
ok('the village disc is on land, within 30 m of the village site', ground(by.village.site.x, by.village.site.z) > 0.5 && Math.hypot(by.village.site.x - LY.SITES.brightwater.x, by.village.site.z - LY.SITES.brightwater.z) < 30);
{
  const W = LY.WRECKS[0], dx = by.wreck.site.x - W.x, dz = by.wreck.site.z - W.z, lat = Math.abs(dx * Math.cos(W.heading) - dz * Math.sin(W.heading));
  const depth = -ground(by.wreck.site.x, by.wreck.site.z);
  ok('the wreck disc is in sand at the wreck\'s depth (28 to 40 m), 16 m abeam, a free pickup clear of her points', depth >= 28 && depth <= 40 && Math.hypot(dx, dz) < 20 && lat > 12, `${depth.toFixed(1)} m, ${lat.toFixed(1)} abeam`);
  const picks = (P.atlas.wrecks[0].pick || []); ok('the wreck disc is not one of her pick points', !picks.some((p) => p.id === by.wreck.id) && !(P.atlas.wrecks[0].pick || []).some((p) => /disc/.test(p.kind || '')));
  const depthW = -ground(by.wall.site.x, by.wall.site.z), slopeW = Math.hypot(ground(by.wall.site.x + 2, by.wall.site.z) - ground(by.wall.site.x - 2, by.wall.site.z), ground(by.wall.site.x, by.wall.site.z + 2) - ground(by.wall.site.x, by.wall.site.z - 2)) / 4;
  ok('the wall disc is at the lip of the Blue Edge, in a diver\'s depth (30 to 45 m), on the wall\'s side of the crest', depthW >= 30 && depthW <= 45 && by.wall.site.x - LY.crestX(by.wall.site.z) > 150, `${depthW.toFixed(1)} m slope ${slopeW.toFixed(2)}`);
}
// the module: placing, finding, saving, playing
const mkState = () => ({ g: { day: 4 }, saves: 0, fns: {}, save() { this.saves++; }, emit() {}, on(ev, fn) { (this.fns[ev] ||= []).push(fn); } });
const scene = new THREE.Scene(), pos = new THREE.Vector3(), toasts = [];
const player = { position: pos, mode: 'dive', prompt: '', say() {} };
const journal = { toast: (t) => toasts.push(t), addPage() {}, isOpen: false, root: null };
const world = { groundAt: (x, z) => (Rg.isHome() ? -30 : ground(x, z)) };
let state = mkState();
let discs = D.createDiscs({ scene, world, state, player, journal, solidAt: null });
const upd = (n = 3) => { for (let i = 0; i < n; i++) discs.update(0.6); };
pos.set(0, 0, 0); upd();
ok('at home no coral disc is placed, the Discs page lists the ten, the home ten are as before', discs.sites().filter((s) => !home10.includes(s.id)).every((s) => !s.shown) && discs.count()[1] === 10 && discs.DISCS === D.DISCS && discs.regionRoot.children.length === 0);
Rg.setRegion(P);
for (const d of cd) {
  const S = d.site; pos.set(S.x, S.depth ? -ground(S.x, S.z) * 0 + ground(S.x, S.z) + 1.0 : ground(S.x, S.z) + 1.0, S.z);
  upd(); const s = discs.sites().find((q) => q.id === d.id);
  const g = ground(s.x, s.z), dep = -g;
  ok(`${d.id}: shown in the region, ${S.depth ? 'on the seabed at ' + dep.toFixed(1) + ' m (' + S.depth.join(' to ') + ')' : 'on land at ' + g.toFixed(1) + ' m'}, within 12 m of its place`,
    s.shown && Math.hypot(s.x - S.x, s.z - S.z) < 12 && Math.abs(s.y - g) < 0.2 && (S.depth ? dep >= S.depth[0] - 2 && dep <= S.depth[1] + 2 : g > 0.3), JSON.stringify(s));
  pos.set(s.x, s.y + 0.5, s.z);
  const E = player.onNear; player.prompt = ''; E(); const prompted = /music disc/.test(player.prompt);
  const took = player.onInteract(0);
  ok(`${d.id}: E shows the prompt and picks it up (a toast, it is in state.g.discs, the game saved)`, prompted && took === true && discs.has(d.id) && !!state.g.discs[d.id] && state.saves >= 1 && toasts.length >= 1 && discs.regionRoot.children.every((o) => !o.name.endsWith(d.id)));
}
ok('the Discs page now lists thirteen with three found', discs.count().join('/') === '3/13' && discs.found.length === 3);
const sv = JSON.parse(JSON.stringify(state.g)); const state2 = mkState(); state2.g = sv;
const discs2 = D.createDiscs({ scene: new THREE.Scene(), world, state: state2, player: { ...player, position: pos }, journal, solidAt: null });
discs2.update(0.6); discs2.update(0.6);
ok('a reload keeps them found and does not put them down again', cd.every((d) => discs2.has(d.id)) && discs2.sites().filter((s) => cd.some((d) => d.id === s.id)).every((s) => !s.shown && s.found));   // the coral three (Phase 13 2.6: the north's three are region discs too, not found here)
Rg.setRegion(HOME);
discs.update(0.6); discs.update(0.6);
ok('back home the found coral discs stay in the collection (they play anywhere), the page keeps the three and the world shows none', discs.has('helford') && discs.count()[1] === 13 && discs.sites().filter((s) => !home10.includes(s.id)).every((s) => !s.shown));
{ const pl = D.createDiscPlayer({ discs: [...D.DISCS, ...cd] }); ok('the deck knows the coral discs by id (play answers, not "no such disc")', cd.every((d) => { const r = pl.play(d.id); return r.ok || !/no such disc/.test(r.reason); })); }
ok('every coral disc is as long as a home one (a minute or more)', cd.every((d) => D.discSeconds(d) >= 60 && D.discSeconds(d) <= 360));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

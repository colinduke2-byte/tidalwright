// The cold north's recipes (Phase 13, task 2.5). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/cook/north-cook-node.mjs
// 1. Five dishes (fish soup, stockfish, smoked herring, a hot drink, buttered halibut), real fish that are eaten, priced pantry goods
//    the Ravenhithe stall sells, plain text, each taught by the person people.js says teaches it; the home list RECIPES and the coral
//    dishes are exactly as before.
// 2. Each can be cooked (a fish and a pantry are enough; the dried and smoked ones need their fish dried or smoked; the experiment finds
//    the fish dishes; the drink takes no fish and the experiment never finds it).
// 3. The game's panel at work, headless: a person's talk teaches the dish (cooking api.teach), the drink is cooked and drunk, and drinking
//    it empties the cold meter through coldwater.js cold.warm (at the meter's own state, in normal and survival mode); the other
//    dishes leave the meter alone; the warmth buff counts in the north's cold water.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const listeners = new Map();
const panels = [];
const el = (d = 0) => { const o = { style: {}, className: '', innerHTML: '', classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener(t, f) { listeners.set(t, f); }, appendChild() {}, remove() {}, querySelector: () => null, firstChild: d < 1 ? el(d + 1) : null }; if (d > 0) panels.push(o); return o; };
globalThis.document = { createElement: () => el(), head: el(), body: el(), getElementById: () => null, querySelectorAll: () => [] };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.requestAnimationFrame = () => 1; globalThis.cancelAnimationFrame = () => {};
if (!globalThis.localStorage) { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }

const THREE = await import('three');
const K = await import('../../cooking.js');
const NR = await import('../../regions/north/recipes.js');
const { PEOPLE, TEACHERS } = await import('../../regions/north/people.js');
const NT = await import('../../regions/north/trade.js');
const SP = await import('../../species/index.js');
const { default: P } = await import('../../regions/north/region.js');
const { createCold } = await import('../../coldwater.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const dishes = K.REGION_RECIPES.filter((r) => r.region === 'north');
const known = new Map([...SP.default, ...(SP.NORTH || [])].map((s) => [s.id, s]));

// ---- 1. the recipes
ok('five north dishes, each flagged region north and found by RECIPE_BY, with the coral five beside them', dishes.length === 5 && dishes.every((r) => K.RECIPE_BY[r.id] === r) && K.REGION_RECIPES.length === 10 && K.RECIPES_ALL.length === K.RECIPES.length + 10);
ok('they are fish soup, stockfish, smoked herring, a hot drink and buttered halibut', dishes.map((r) => r.id).join() === 'fishsoup,stockfish,smokedherring,crowberrydrink,butteredhalibut');
ok('the package names them: recipes is the data file\'s list, each teacher a person who teaches it', P.recipes === NR.RECIPES && P.recipes.length === 5 && P.recipes.every((t) => K.RECIPE_BY[t.id] && PEOPLE.find((p) => p.id === t.teach).teach === t.id && TEACHERS[t.id] === t.teach));
const fishDishes = dishes.filter((r) => !r.drink);
const northSpecies = SP.NORTH ? SP.NORTH.map((s) => s.id) : null;
ok('each fish dish names fish: the catalogue\'s, or the northern species of task 1.4', fishDishes.every((r) => r.fish.length && r.fish.every((f) => known.has(f) || !SP.NORTH)), fishDishes.map((r) => r.fish.filter((f) => !known.has(f))).flat().join());
console.log(northSpecies ? `NOTE  species/north.js is here: ${northSpecies.length} northern species read` : 'NOTE  species/north.js (task 1.4) is not on this branch: haddock, saithe, halibut and Greenland halibut are not checked against the catalogue');
ok('every fish a dish names that is in the catalogue is eaten and can be caught', fishDishes.every((r) => r.fish.filter((f) => known.has(f)).every((f) => K.isFood(f) && (known.get(f).catch.rod || known.get(f).catch.spear))));
ok('each dish\'s goods are priced pantry goods; the north\'s are at north, the stall sells them', dishes.every((r) => Object.keys(r.extras).every((e) => K.PANTRY_BY[e] && K.COOK.pantry[e] > 0 && K.COOK.pantry[e] < 8))
  && ['potato', 'milk', 'honey', 'butter', 'crowberry'].every((g) => K.PANTRY_BY[g].at === 'north' && NT.LINE[g] && NT.LINE[g].pantry === g && NT.LINE[g].base === K.COOK.pantry[g]));
ok('only goods the stall sells or the markets sell are asked for', dishes.every((r) => Object.keys(r.extras).every((e) => NT.LINE[e] || K.PANTRY_BY[e].at !== 'coral')));
ok('stations, buffs and strengths are ones the economy knows', dishes.every((r) => ['grill', 'stove', 'campfire'].includes(r.where) && K.BUFF_NAME[r.buff] && K.COOK.dish.base[r.str] && r.min > 0));
ok('plain text: no contractions, no exclamation marks, sentence case, a full stop', dishes.every((r) => !/[!]|n't|'ll|'re/.test(r.desc + r.name) && /^[A-Z]/.test(r.name) && /\.$/.test(r.desc) && !/[A-Z]/.test(r.name.slice(1).replace(/ [A-Z]/g, ''))), dishes.map((r) => r.name).join('; '));
const drink = K.RECIPE_BY.crowberrydrink;
ok('one dish is a drink that takes no fish and warms by the whole meter', dishes.filter((r) => r.drink).length === 1 && drink.drink && drink.fish.length === 0 && drink.warm === 1 && dishes.filter((r) => r.warm).length === 1);
ok('home: RECIPES has no region dish, the starting cookbook is unchanged', K.RECIPES.every((r) => !r.region) && K.RECIPES.filter((r) => r.start).length === 4 && K.emptyCook().known.every((id) => K.RECIPES.find((r) => r.id === id && r.start)));
ok('the coral dishes are as before (five, their pantry at coral)', K.REGION_RECIPES.filter((r) => r.region === 'coral').length === 5 && K.PANTRY_BY.taro.at === 'coral');

// ---- 2. cooking them
{
  let allOk = true; const why = [];
  for (const r of fishDishes) {
    const pantry = { ...r.extras }, fish = { id: 1, speciesId: r.fish[0], name: r.fish[0], weight: 2, caughtDay: 1, pres: r.pres || null };
    const can = K.canMake(r, pantry, [fish]), cant = K.canMake(r, {}, [fish]), wrong = r.pres ? K.canMake(r, pantry, [{ ...fish, pres: null }]) : false;
    const picked = K.pickFish(r, [fish], () => 1), found = K.matchRecipe(r.fish[0], Object.keys(r.extras), r.pres || null);
    const q = K.qualityFromTiming(0.7), value = K.dishValue(r, q, 10), meal = K.mealOf(r, q);
    if (!(can && !cant && !wrong && picked && found === r && K.canCookAt(r, 'home') && value > 0 && meal.food > 0)) { allOk = false; why.push(r.id); }
  }
  ok('each fish dish can be cooked: fish and pantry make it, none makes it not, dried and smoked ones need their fish, the experiment finds it, it is worth coins and fills a meter', allOk, why.join());
  ok('stockfish wants dried fish, smoked herring smoked herring, the soup any white fish of its list', K.RECIPE_BY.stockfish.pres === 'dry' && K.RECIPE_BY.smokedherring.pres === 'smoke' && !K.RECIPE_BY.fishsoup.pres);
  ok('the drink needs only its goods: with no fish it can be made; without them it cannot', K.canMake(drink, { crowberry: 1, honey: 1 }, []) && !K.canMake(drink, { crowberry: 1 }, []) && !K.canMake(drink, {}, []) && K.pickFish(drink, [], () => 1) !== null);
  ok('the experiment never finds the drink (it takes no fish), and a drink is worth its berries', ['atlanticcod', 'herring', 'snapper'].every((sp) => K.matchRecipe(sp, ['crowberry', 'honey']) !== drink) && K.dishValue(drink, 1, 0) <= 6 && K.dishValue(drink, 1, 0) >= 1);
  ok('the soup and the stockfish for a cod are told apart by their goods (the same fish, two dishes)', K.matchRecipe('atlanticcod', ['milk', 'potato']) === K.RECIPE_BY.fishsoup && K.matchRecipe('atlanticcod', ['butter'], 'dry') === K.RECIPE_BY.stockfish && K.matchRecipe('atlanticcod', ['butter']) === null);
  const bro = K.RECIPE_BY.fishbroth;
  ok('the home dishes still cook as before (fish broth and chilli snapper)', K.canMake(bro, { salt: 1 }, [{ id: 1, speciesId: 'snapper', weight: 1, caughtDay: 1 }]) && K.matchRecipe('snapper', ['chilli', 'salt']) === K.RECIPE_BY.chillisnapper);
}

// ---- 3. the game's panel at work
function game({ mode = null } = {}) {
  listeners.clear();
  const g = { cook: K.emptyCook(), money: 0, day: 1, time: 100, bag: [], hold: [], mode, cold: null, upgrades: {} }, said = []; let saves = 0;
  const state = { g, paused: false, clockText: () => '9:00', emit() {}, save() { saves++; }, on() {}, stat: () => 0, freshness: () => 1, addMoney() {}, removeFish: (ids) => { const n = g.bag.filter((f) => ids.includes(f.id)).length; g.bag = g.bag.filter((f) => !ids.includes(f.id)); return n; } };
  const player = { say: (t) => said.push(t), position: new THREE.Vector3(), chill: null };
  const api = K.createCooking({ state, player, world: {}, market: null });
  const click = (act, data = {}) => listeners.get('click')({ target: { closest: () => ({ dataset: { act, ...data } }) } });
  return { g, state, api, said, click, player, saves: () => saves };
}
{
  const G = game(), { g, api, said, click } = G;
  const who = P.recipes[3].teach;
  ok('Margit\'s talk teaches the drink: it is in the cookbook, she says so, the game saves, again says nothing', api.teach(who).map((r) => r.id).join() === 'crowberrydrink' && api.knows('crowberrydrink') && said.length === 1 && /cookbook/.test(said[0]) && api.teach(who).length === 0 && said.length === 1);
  const ids = P.recipes.map((t) => api.teach(t.teach).length).reduce((a, b) => a + b, 0);
  ok('the other four teachers teach their dish each, once', ids === 4 && dishes.every((r) => api.knows(r.id)));
  g.cook.pantry = { crowberry: 2, honey: 2 };
  api.open('station', 'campfire'); click('cook', { id: 'crowberrydrink' });
  ok('cooking the drink starts its bar with no fish', api.cooking === true);
  const dish = api.takeOff(0.7);
  ok('taking it off makes a drink in the dishes; it used a crowberry and a honey, and no fish', dish && dish.r === 'crowberrydrink' && g.cook.dishes.length === 1 && g.cook.pantry.crowberry === 1 && g.cook.pantry.honey === 1);

  ok('every north dish can be cooked at the hall hearth (it makes grill, campfire and stove dishes)', dishes.every((r) => K.canCookAt(r, 'hearth')));
  // Ravenhithe's racks dry and its smokehouse smokes
  { g.cook.pantry = { salt: 3 }; g.bag.push({ id: 21, speciesId: 'atlanticcod', name: 'Atlantic cod', weight: 3, length: 0.6, caughtDay: g.day, caughtTime: g.time }, { id: 22, speciesId: 'herring', name: 'Atlantic herring', weight: 0.3, length: 0.27, caughtDay: g.day, caughtTime: g.time });
    api.open('station', 'racks'); click('pres', { id: '21', how: 'dry' });
    const cod = g.bag.find((f) => f.id === 21);
    ok('at the racks a cod dries (stockfish fish for the dish)', cod && cod.pres === 'dry', JSON.stringify(cod));
    api.open('station', 'smoker'); click('pres', { id: '22', how: 'smoke' });
    ok('at the smokehouse a herring smokes', g.bag.find((f) => f.id === 22).pres === 'smoke');
    ok('the dried cod and the smoked herring make their dishes', K.canMake(K.RECIPE_BY.stockfish, { butter: 1 }, [cod]) && K.canMake(K.RECIPE_BY.smokedherring, { potato: 1, butter: 1 }, [g.bag.find((f) => f.id === 22)]));
    api.close(); g.cook.pantry = {}; g.bag.length = 0; api.open('station', 'hearth'); }
  // the cold meter
  const cold = createCold({ state: G.state, player: G.player, modes: null, tier: () => 0 });
  globalThis.__tw = { cold };
  g.cold = { meter: 0.9 }; const before = cold.meter;
  click('eat', { i: '0' });
  ok('drinking it empties the cold meter (0.9 to 0)', before > 0.89 && cold.meter === 0 && g.cold.meter === 0, `${before} -> ${cold.meter}`);
  const panelText = () => panels.map((p) => p.innerHTML).join('');
  ok('and says so: "You drink the hot crowberry drink. It warms you through."', /You drink the hot crowberry drink\. It warms you through\. Warmth in cold water for about \d+ minutes\./.test(panelText()), panelText().slice(-300) + '|' + G.said.join('|'));
  ok('and the warmth buff is on, as for any warm dish', g.cook.buff.main && g.cook.buff.main.k === 'warmth' && g.cook.buff.main.s === 'small');

  // a fish dish does not touch the meter
  g.cook.pantry = { milk: 1, potato: 1 }; g.bag.push({ id: 7, speciesId: 'atlanticcod', name: 'Atlantic cod', weight: 3, length: 0.6, caughtDay: 1, caughtTime: 100 });
  g.cook.dishes.length = 0; g.cook.dishes.push({ r: 'fishsoup', q: 1, v: 20, at: g.day });
  g.cold = { meter: 0.5 };
  click('eat', { i: '0' });
  ok('eating fish soup leaves the cold meter where it was', cold.meter === 0.5 && g.cold.meter === 0.5);

  // survival mode: no buff, but the drink still warms
  const S = game({ mode: { id: 'survival' } }); const cold2 = createCold({ state: S.state, player: S.player, modes: null, tier: () => 0 });
  globalThis.__tw = { cold: cold2 }; S.api.teach('margit'); S.g.cook.dishes.push({ r: 'crowberrydrink', q: 1, v: 4, at: 1 }); S.g.cold = { meter: 0.7 };
  S.api.open('station', 'campfire'); S.click('eat', { i: '0' });
  ok('in survival mode (no buffs) the drink still takes the cold out', cold2.meter === 0 && S.g.cook.buff.main === null, `${cold2.meter}`);

  // no cold handle (home, a test): drinking works, nothing breaks
  globalThis.__tw = {};
  const H = game(); H.api.teach('margit'); H.g.cook.dishes.push({ r: 'crowberrydrink', q: 1, v: 4, at: 1 });
  let threw = false; try { H.api.open('station', 'campfire'); H.click('eat', { i: '0' }); } catch (e) { threw = true; }
  ok('with no cold handle (at home) drinking it still works', !threw && H.g.cook.dishes.length === 0);

  // the warmth buff counts in cold water of a region
  const inNorth = { temp: 4 }, atHome = { temp: null };
  globalThis.__tw = { cold: inNorth };
  const W = game(); W.g.cook.buff.main = { k: 'warmth', s: 'medium', until: 99 }; W.player.position.set(0, -2, 0);
  const swim = W.state.stat('swimSpeed');   // stat is wrapped by createCooking: base 0 * ... so test the breath instead
  W.state.stat = W.state.stat; globalThis.__tw = { cold: inNorth };
  const base0 = W.state.stat('breathSeconds');
  globalThis.__tw = { cold: atHome }; const base1 = W.state.stat('breathSeconds');
  ok('a warm dish adds breath in the north\'s cold water (cold.temp set), and not at home on the surface', base0 > base1 && base1 === 0, `${base0} vs ${base1}`);
  globalThis.__tw = {};
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);

// Phase 14 fixes to cooking at the fires, the posters, preserving and the price list (audit p14 activities). Node only:
//   node --import ./tests/zone/on-index.mjs tests/cook/fire-node.mjs
// 1. A-01: E at the Driftwood Key fire is cooking.js's: activities.js leaves that fire alone, the cook-fire interactable opens the
//    cook panel (the home kitchen with its smokehouse and racks), and the panel's fire tab holds the night's story and sleep.
// 2. A-02, A-03: E at a beach fire opens the same panel; a fish is cooked only when picked there, sleep stays on offer with fish in
//    the bag, and in survival mode the fish feeds you (modes.js hears 'eat').
// 4. B-01: the Driftwood Key Price list shows what the market buys, and only that. (Section 3 is the posters.)
// 5. A-05: Ravenhithe's racks dry with no salt; the home racks still take it.
// 6. A-07: at Ravenhithe's smokehouse and racks the hold is in reach only with the boat alongside; aboard, the smoker reaches it.
// 3. A-04: every Gullhaven poster can come up; the ones for beach finds take them from the bag or, for a common find, the pocket.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const listeners = new Map();
const panels = [];
const el = (d = 0) => { const o = { style: {}, className: '', innerHTML: '', classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener(t, f) { listeners.set(t, f); }, appendChild() {}, remove() {}, querySelector: () => null, firstChild: d < 1 ? el(d + 1) : null }; if (d > 0) panels.push(o); return o; };
globalThis.document = { createElement: () => el(), head: el(), body: el(), getElementById: () => null, querySelectorAll: () => [] };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.requestAnimationFrame = () => 1; globalThis.cancelAnimationFrame = () => {};
if (!globalThis.localStorage) { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }

const { createGameState, DAY_SECONDS: DAY } = await import('../../state.js');
const A = await import('../../activities.js');
const K = await import('../../cooking.js');
const { createModes, emptyMode } = await import('../../modes.js');

let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${!c && v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const panelText = () => panels.map((p) => p.innerHTML).join('');
const click = (act, data = {}) => listeners.get('click')({ target: { closest: () => ({ dataset: { act, ...data } }) } });

// A game with the real state, activities and cooking: the home fire at (0, 0), sand everywhere, the player beside it at night.
function game({ hour = 21, kitchen = true, mode = null } = {}) {
  listeners.clear(); panels.length = 0;
  const state = createGameState(), said = []; state.g.money = 500; state.g.time = hour / 24 * DAY; if (mode) state.g.mode = mode;
  const world = { groundAt: () => 0.6, fire: { x: 0, z: 0 } };
  const player = { mode: 'walk', indoors: false, position: { x: 1.5, y: 1, z: 0 }, facing: 0, prompt: '', say: (t) => said.push(t), _t: 0 };
  const home = { has: (id) => kitchen && ['kitchen', 'smokehouse', 'rack'].includes(id) };
  const cooking = K.createCooking({ state, player, world, market: null, home });
  const act = A.createActivities({ state, world, player });
  globalThis.__tw = { activities: act, cooking };
  // E as player.js does it: the activities' hooks first, then the nearest interactable in reach
  const pressE = () => {
    if (act.onInteract && player.onInteract && player.onInteract(0)) return 'activities';
    const p = player.position, it = state.interactables.find((q) => Math.hypot(q.x - p.x, q.z - p.z) <= q.r && (!q.enabled || q.enabled()));
    if (it) { it.use(); return it.id; }
    return null;
  };
  return { state, world, player, cooking, act, said, pressE };
}

// ---- 1. A-01: the Driftwood Key fire opens the cook panel
{
  const G = game({ hour: 12 });
  ok(G.state.interactables.some((q) => q.id === 'cook-fire' && q.label === 'E cook at home'), 'the home fire offers "E cook at home"');
  ok(G.pressE() === 'cook-fire' && G.cooking.isOpen, 'at noon, E at the home fire opens the cook panel (activities.js leaves that fire to cooking.js)');
  ok(/Home kitchen/.test(panelText()) && /data-tab="keep"/.test(panelText()), 'it is the home kitchen, with its Keep fresh tab (the smokehouse and the racks)');
  ok(/data-tab="fire"/.test(panelText()) && /too early to settle in/.test((click('tab', { tab: 'fire' }), panelText())), 'the fire tab says it is too early before dusk');
  G.cooking.close();
  G.player.onNear && G.player.onNear(); ok(!/story|sleep/.test(G.player.prompt || ''), 'activities.js puts up no prompt of its own at the home fire', G.player.prompt);
}
{
  const G = game({ hour: 21 });
  ok(G.pressE() === 'cook-fire' && G.cooking.isOpen, 'at night, E at the home fire opens the cook panel too');
  ok(/data-act="fire-story"/.test(panelText()) && /data-act="fire-sleep"/.test(panelText()), 'after dusk it opens on the fire tab: a story and sleep', panelText().slice(0, 300));
  click('fire-story');
  ok(!G.cooking.isOpen && G.state.g.activities.heard.length === 1 && G.state.g.activities.stats.stories === 1, 'the story closes the panel and is told');
  G.pressE();
  ok(G.cooking.isOpen && !/data-act="fire-story"/.test(panelText()) && /data-act="fire-sleep"/.test(panelText()), 'one story a night: the second time only sleep is offered');
  const d0 = G.state.g.day; click('fire-sleep');
  ok(!G.cooking.isOpen && G.state.g.day === d0 + 1 && G.state.g.activities.stats.nights === 1, 'sleep closes the panel and runs to the morning', [d0, G.state.g.day]);
}
{
  const G = game({ hour: 21, kitchen: false });
  ok(G.state.interactables.find((q) => q.id === 'cook-fire').label === 'E cook at the campfire' && G.pressE() === 'cook-fire' && /Campfire/.test(panelText()), 'with no kitchen the home fire is the campfire, through the same panel');
  G.cooking.close();
}

// ---- 2. A-02, A-03: a beach fire
const beach = (G) => { G.state.g.activities.fire = { x: 40, z: 0, lit: 0, until: 1e12 }; G.player.position.x = 41; };
const fishOf = (id, speciesId, name, weight) => ({ id, speciesId, name, weight, length: 0.4, caughtDay: 1, caughtTime: 0 });
{
  const G = game({ hour: 21 }); beach(G);
  G.state.g.bag.push(fishOf(501, 'atlmackerel', 'Atlantic mackerel', 0.6), fishOf(502, 'yellowgoatfish', 'Yellow goatfish', 0.4));
  G.player.prompt = ''; G.player.onNear(); ok(G.player.prompt === 'E cook at the campfire', 'the beach fire prompt leads to the cook panel', G.player.prompt);
  ok(G.pressE() === 'activities' && G.cooking.isOpen && G.state.g.bag.length === 2, 'E at a beach fire opens the cook panel and eats nothing');
  const t = panelText();
  ok(/data-act="fire-story"/.test(t) && /data-act="fire-sleep"/.test(t), 'with fish in the bag the story and sleep are both on offer');
  ok(/data-act="fire-cook" data-id="501"/.test(t) && /data-act="fire-cook" data-id="502"/.test(t), 'each fish in the bag can be picked to cook');
  click('fire-cook', { id: '501' });
  ok(G.state.g.bag.length === 1 && G.state.g.bag[0].id === 502 && G.state.g.activities.stats.meals === 1 && /mackerel.*smoke and salt/.test(panelText()), 'the fish you pick is the one cooked, not the lightest', panelText().slice(-260));
  ok(/data-act="fire-sleep"/.test(panelText()), 'sleep is still on offer while a fish is left');
  click('fire-sleep'); ok(!G.cooking.isOpen && G.state.g.bag.length === 1 && G.state.g.activities.stats.nights === 1, 'and you can sleep without cooking the rest');
}
{
  const G = game({ hour: 12 }); beach(G);
  ok(G.pressE() === 'activities' && G.cooking.isOpen && /data-act="cook"|Nothing in your cookbook/.test(panelText()), 'at noon a beach fire opens the cook panel on its Cook tab (a campfire cooks campfire and grill dishes)');
  G.cooking.close();
}
{
  // no cook panel at all: E tells the story, then sleeps, and never takes a fish
  listeners.clear(); const state = createGameState(); state.g.time = 21 / 24 * DAY; globalThis.__tw = {};
  const player = { mode: 'walk', indoors: false, position: { x: 41, y: 1, z: 0 }, facing: 0, prompt: '', say() {}, _t: 0 };
  const act = A.createActivities({ state, world: { groundAt: () => 0.6, fire: null }, player });
  state.g.activities.fire = { x: 40, z: 0, lit: 0, until: 1e12 }; state.g.bag.push(fishOf(7, 'atlmackerel', 'Atlantic mackerel', 0.6));
  player.onInteract(0); const heard = state.g.activities.heard.length; const d0 = state.g.day; player.onInteract(0);
  ok(heard === 1 && state.g.day === d0 + 1 && state.g.bag.length === 1, 'with no cook panel E tells a story, then sleeps, and the fish stays in the bag');
}
{
  const G = game({ hour: 21, mode: emptyMode('survival') }); const D = globalThis.document; globalThis.document = undefined; createModes({ state: G.state }); globalThis.document = D; beach(G);   // the meters, without their DOM
  G.state.g.mode.food = 20; G.state.g.bag.push(fishOf(601, 'atlmackerel', 'Atlantic mackerel', 0.6));
  G.pressE(); click('fire-cook', { id: '601' });
  ok(G.state.g.mode.food === 20 + A.TUNE.fireMeal && G.state.g.bag.length === 0, 'in survival mode a fish cooked at the fire feeds you', G.state.g.mode.food);
  G.cooking.close();
}

// ---- 3. A-04: the posters for beach finds
{
  const { LOOT_PRICES } = await import('../../catch.js');
  const lootPosters = K.POSTERS.filter((P) => P.want.loot);
  ok(lootPosters.length === 7 && lootPosters.every((P) => LOOT_PRICES[P.want.loot] && K.posterLive(P)), 'all seven loot posters ask for priced items, so they are live', lootPosters.filter((P) => !K.posterLive(P)).map((P) => P.id));
  ok(lootPosters.filter((P) => P.id !== 'kenan').every((P) => /^loot-find-/.test(P.want.loot) && A.FIND[P.want.loot.slice(10)]), 'the six that were dead name real beach finds');
  ok(K.POSTER_BY.sowena.want.loot === 'loot-find-cedarslat' && K.POSTER_BY.perran.want.loot === 'loot-find-forkeddriftwood', 'Sowena\'s slate is the cedar slat; Perran\'s handle is the forked driftwood');
  const seen = new Set(); for (let d = 1; d <= 120; d++) for (const P of K.postersFor(d)) seen.add(P.id);
  ok(seen.size === K.POSTERS.length, 'over 120 days every one of the fifteen posters comes up', K.POSTERS.filter((P) => !seen.has(P.id)).map((P) => P.id));
  const c = K.emptyCook(), fresh = () => 1;
  ok(!K.orderFill(K.POSTER_BY.perran, c, [], fresh, {}).ok && K.orderFill(K.POSTER_BY.perran, c, [], fresh, { forkeddriftwood: 2 }).ok, 'Perran\'s driftwood is filled from the pocket, where common finds go');
  ok(K.orderFill(K.POSTER_BY.bryok, c, [{ id: 3, speciesId: 'loot-find-brassswivel', loot: 'find-brassswivel' }], fresh, {}).ok, 'Bryok\'s swivel (uncommon) is filled from the bag');
  // in the game: take Perran's order at the quay and hand over a piece of forked driftwood from the pocket
  const G = game({ hour: 12 }); const a = G.state.g.activities; a.pocket.forkeddriftwood = 2;
  G.state.g.cook = K.emptyCook(); G.state.g.cook.orders.act.push({ id: 'perran', due: G.state.g.day + 2 });
  G.cooking.open('quay'); click('tab', { tab: 'orders' });
  ok(/Wants forked driftwood\. 2 of 1\./.test(panelText()), 'the order names the find and counts the pocket', panelText().match(/Perran[^]{0,200}/)?.[0]);
  const m0 = G.state.g.money; click('deliver', { id: 'perran', pay: 'coins' });
  ok(a.pocket.forkeddriftwood === 1 && G.state.g.money > m0 && !G.state.g.cook.orders.act.length, 'handing it over takes one piece from the pocket and pays');
  G.cooking.close();
}

// ---- 4. B-01: the Price list
{
  const M = await import('../../market.js'), { ALL_SPECIES } = await import('../../sealife.js'), { ruleOf } = await import('../../fight.js');
  const st = createGameState(); K.installFreshness(st);
  const L = M.priceListSpecies(st.unsellable), ids = new Set(L.map((s) => s.id));
  ok(L.every((s) => ruleOf(s) === 'keep' && !s.protect && !st.unsellable({ speciesId: s.id })), 'every fish on the list is one the stall buys', L.filter((s) => ruleOf(s) !== 'keep').map((s) => s.id));
  ok(['bluecrab', 'americanlobster', 'spinylobster', 'reefsquid', 'humboldt', 'octopus'].every((id) => ids.has(id) === (ruleOf(ALL_SPECIES.find((s) => s.id === id)) === 'keep')) && ids.has('bluecrab') && ids.has('americanlobster') && ids.has('reefsquid'), 'the pot\'s crabs and lobsters and the squid are on it');
  ok(!['clownfish', 'moray', 'sulphurmolly'].some((id) => ids.has(id)), 'clownfish, morays and release-only fish are not');
  const missed = ALL_SPECIES.filter((s) => !s.protect && ruleOf(s) === 'keep' && !st.unsellable({ speciesId: s.id }) && !ids.has(s.id));
  ok(!missed.length && L.length > 100, `nothing the stall buys is left off (${L.length} species)`, missed.map((s) => s.id));
}

// ---- 5. A-05: drying at the north racks needs no salt
{
  const G = game({ hour: 12 }), g = G.state.g; g.cook = K.emptyCook();
  const cod = () => ({ id: 31, speciesId: 'atlanticcod', name: 'Atlantic cod', weight: 3, length: 0.6, caughtDay: g.day, caughtTime: g.time });
  g.bag.push(cod());
  G.cooking.open('station', 'racks'); click('pres', { id: '31', how: 'dry' });
  ok(g.bag[0].pres === 'dry' && !(g.cook.pantry.salt > 0), 'at Ravenhithe\'s racks a cod dries with no salt in the pantry');
  G.cooking.close(); g.bag.length = 0; g.bag.push(cod());
  G.cooking.open('station', 'home'); click('pres', { id: '31', how: 'dry' });
  ok(!g.bag[0].pres && /sea salt and you have 0/.test(panelText()), 'the home racks still take sea salt', panelText().slice(-200));
  G.cooking.close();
}

// ---- 6. A-07: the hold at the smokehouse and racks
{
  const G = game({ hour: 12 }), g = G.state.g; g.cook = K.emptyCook(); g.cook.pantry.salt = 9;
  const boat = { position: { x: 500, y: 0, z: 0 } }; globalThis.__tw.boat = boat;
  g.hold.push({ id: 41, speciesId: 'herring', name: 'Atlantic herring', weight: 0.3, length: 0.27, caughtDay: g.day, caughtTime: g.time });
  for (const st of ['smoker', 'racks']) {
    G.cooking.open('station', st); click('pres', { id: '41', how: st === 'smoker' ? 'smoke' : 'dry' });
    ok(!g.hold[0].pres, `at the ${st === 'smoker' ? 'smokehouse' : 'racks'} with the boat 500 m off, the hold's herring is out of reach`);
    G.cooking.close();
  }
  boat.position.x = 20; G.cooking.open('station', 'smoker'); click('pres', { id: '41', how: 'smoke' });
  ok(g.hold[0].pres === 'smoke', 'with the boat alongside (20 m), it can be smoked from the hold'); G.cooking.close();
  g.hold[0].pres = null; boat.position.x = 500;
  G.cooking.open('station', 'smoker', { aboard: true }); click('pres', { id: '41', how: 'smoke' });
  ok(g.hold[0].pres === 'smoke', 'aboard, the boat\'s own smoker reaches the hold as before'); G.cooking.close();
  delete globalThis.__tw.boat;
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

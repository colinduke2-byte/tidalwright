// Phase 14 fixes to cooking at the fires, the posters, preserving and the price list (audit p14 activities). Node only:
//   node --import ./tests/zone/on-index.mjs tests/cook/fire-node.mjs
// 1. A-01: E at the Driftwood Key fire is cooking.js's: activities.js leaves that fire alone, the cook-fire interactable opens the
//    cook panel (the home kitchen with its smokehouse and racks), and the panel's fire tab holds the night's story and sleep.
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

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

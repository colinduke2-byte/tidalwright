// Node test: E on deck beside your buoy hauls the pot by hand, press by press or held; the catch is counted when it stands on deck, and sailing off lets it go down.
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/fishing/haul-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const listeners = new Map();
const panels = [];
const el = (d = 0) => { const o = { style: {}, className: '', innerHTML: '', classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener(t, f) { listeners.set(t, f); }, appendChild() {}, remove() {}, querySelector: () => null, firstChild: d < 1 ? el(d + 1) : null }; if (d > 0) panels.push(o); return o; };
globalThis.document = { createElement: () => el(), head: el(), body: el(), getElementById: () => null, querySelectorAll: () => [] };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.requestAnimationFrame = () => 1; globalThis.cancelAnimationFrame = () => {};
if (!globalThis.localStorage) { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }

const { createGameState } = await import('../../state.js'), A = await import('../../activities.js');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
function game() {
  const state = createGameState(), said = [], held = []; state.g.money = 500;
  const boat = { position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 0 }, player = { mode: 'crew', indoors: false, position: { x: 0.8, y: 0.65, z: 1.6 }, facing: 0, prompt: '', say: (t) => said.push(t), _t: 0 };
  const act = A.createActivities({ state, world: { groundAt: () => -10 }, boat, player, view: { potHeld: (id, h) => held.push(h && h.u), update() {} } }); act.keys = new Set();
  const r = act.setPot(4, 1); const pot = state.g.activities.pots[0]; if (pot) pot.catch = [{ speciesId: 'spinylobster', name: 'Spiny lobster', length: 0.3, weight: 0.8 }];
  const near = () => { player.prompt = ''; player.onNear(); return player.prompt; }, run = (s, f = null) => { let t = 0; while (t < s) { act.update(1 / 30, t, player.position); t += 1 / 30; if (f && f()) break; } return t; };
  return { state, boat, player, act, said, held, r, pot, near, run, down: () => state.g.activities.pots.length };
}
{ const g = game(); ok('a pot is down beside her', g.r.ok && g.down() === 1, g.r.reason); g.said.length = 0; ok('E is offered', g.near() === 'E haul the pot', g.player.prompt);
  g.player.onInteract(0); ok('one press does not bring it aboard', g.down() === 1 && g.act.hauling().u === 0); g.run(4); const u = g.act.hauling().u; ok('it gives one pull and hangs there', u > 0 && u < 0.4 && g.down() === 1, u.toFixed(2)); ok('the hands are on the line only while pulling', g.player.using.act === 'haul');
  g.act.keys.add('KeyE'); const t = g.run(20, () => g.down() === 0); ok('held, it comes up and is counted once', g.down() === 0 && t > 2 && t < 8 && g.act.hauling() === null && g.said.length === 1 && /Spiny lobster/.test(g.said[0]), `${t.toFixed(1)} s, ${g.said.join(' | ')}`); }
{ const g = game(); let n = 0; while (g.down() && n < 60) { g.player.onInteract(0); g.run(0.6); n++; } ok('pressing again and again does it too', g.down() === 0 && n > 4 && n < 20, n + ' presses'); }
{ const g = game(); g.said.length = 0; g.player.onInteract(0); g.act.keys.add('KeyE'); g.run(2); g.boat.position.x = -30; g.player.position.x = -29.2; g.run(0.2); ok('sailed off, the line goes and the pot is on the bottom with its catch', g.act.hauling() === null && g.down() === 1 && g.pot.catch.length === 1 && g.held.at(-1) === null && !g.said.length); }
{ const g = game(); g.pot.catch = null; g.said.length = 0; g.player.onInteract(0); ok('a pot that needs longer says so and is left alone', g.act.hauling() === null && g.said.length === 1, g.said[0]); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

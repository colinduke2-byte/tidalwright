// News about a place waits its turn like all news, but is let go when you have left the place (or it has left you) by then.
import { turns } from '../../reward-turns.js';
const store = new Map(); globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { createGameState } = await import('../../state.js'), A = await import('../../activities.js');
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i !== '' ? '  ' + i : ''}`); if (!c) fails++; };
function rig() {
  const state = createGameState(); state.g.day = 5; const said = [];
  const player = { mode: 'helm', position: { x: 0, z: 0 }, message: '', messageAt: -1e9, _t: 100, say(t) { said.push(t); } };
  let balls = [{ id: 'b1', x: 60, z: 0, formed: true, boil: 1 }];
  const act = A.createActivities({ state, world: { groundAt: () => -40 }, boat: { position: { x: 0, y: 0, z: 0 }, heading: 0 }, player, schools: { baitBalls: () => balls } });
  const step = (n, dt = 0.5) => { for (let i = 0; i < n; i++) { player._t += dt; act.update(dt, player._t, { x: 0, y: 0, z: 0 }); } };
  return { act, player, said, step, over: () => { balls = []; }, talk() { player.message = 'x'; player.messageAt = player._t; }, hush() { player.message = ''; } };
}
const frenzies = (s) => s.filter((t) => /frenzy|birds/i.test(t));
{ const r = rig(); r.step(4); ok('with a clear screen a frenzy is told at once', frenzies(r.said).length === 1, JSON.stringify(r.said)); }
turns.drop('activities');
{ const r = rig(); r.talk(); r.step(4); ok('it waits while a line is being read', !frenzies(r.said).length); r.hush(); r.step(12); await new Promise((f) => setTimeout(f, 50)); ok('and is told after, while the frenzy is still there', frenzies(r.said).length === 1, JSON.stringify(r.said)); }
await new Promise((f) => setTimeout(f, 3700));
{ const r = rig(); r.talk(); r.step(4); r.over(); r.step(2); r.hush(); r.step(12); await new Promise((f) => setTimeout(f, 50)); ok('a frenzy that is over by its turn is not told', !frenzies(r.said).length, JSON.stringify(r.said)); }
process.exit(fails ? 1 : (console.log('ALL PASS'), 0));

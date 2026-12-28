// node --import ./tests/zone/on-index.mjs tests/firsthour/quiet-node.mjs
// The guided first hour holds the random world events (hour-flag.js): while it runs no rescue, encounter, event announcement,
// contest start, storm rogue wave or weather waterspout starts, and the shallow-water warning is said at most once per step;
// after the hour (finished, skipped or switched off) they start again. No browser: the real firsthour.js, rescues.js, rogue.js
// and waterspouts.js with plain objects; encounters.js, events.js, contests.js, wildlife.js and activities.js need a page, so for them the check is that each
// consults the flag at the point where it starts something (and play.mjs prints what was held in a real run).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { guided, setGuided, oncePerStep, noteHeld, held } from '../../hour-flag.js';
import { createFirstHour, freshFirstHour } from '../../firsthour.js';
import { createGameState } from '../../state.js';
import { emptyYard } from '../../shipyard.js';
import { createRescues } from '../../rescues.js';
import { createRogue } from '../../rogue.js';
import { createWaterspouts, spoutOf, spoutParents } from '../../waterspouts.js';
import { WET_CELLS, cellAt, weatherSample } from '../../weather.js';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

// ---- the flag itself, driven by the real first hour
const state = createGameState(); state.newGame(); state.g.yard = emptyYard(); state.g.firstHour = freshFirstHour();
const boat = { pointOfSail: 'Close hauled', speed: 0, twa: 0.5, anchorState: 'up', position: { x: 0, y: 0, z: 0 }, heading: 0 };
const player = { tool: 'spear', mode: 'helm', position: { x: 0, y: 0, z: 0 }, say() {} };
const fh = createFirstHour({ state, boat, player, docking: { moored: false }, journal: { isOpen: false }, yard: { isOpen: false }, get: () => ({ fishing: { state: 'idle' } }) });
ok('while the first card is being read the flag is up, and down again when it has not been answered for a while', () => { fh.update(0.1); assert.equal(guided(), true); for (let i = 0; i < 100; i++) fh.update(1); assert.equal(guided(), false); });
ok('an older game, which is not offered the hour, never raises it', () => { const o = createGameState(); o.newGame(); o.g.yard = emptyYard(); delete o.g.firstHour; const f = createFirstHour({ state: o, boat, player, get: () => ({}) }); f.update(0.1); assert.equal(guided(), false); });
ok('"Show me the ropes" raises it', () => { fh.choose('guided'); assert.equal(guided(), true); fh.update(0.1); assert.equal(guided(), true); });
ok('switching the guide off in Settings lowers it, and on raises it again', () => { fh.setGuide(false); assert.equal(guided(), false); fh.setGuide(true); assert.equal(guided(), true); });
{
  const S = createGameState(); S.newGame(); S.g.yard = emptyYard(); S.g.firstHour = freshFirstHour();
  const f = createFirstHour({ state: S, boat, player, get: () => ({}) });
  setGuided(false); f.update(0.1); f.choose('skip'); f.update(0.1);
  ok('"I know my way around" never raises it', () => assert.equal(guided(), false));
}

// ---- "click Gullhaven to mark it": Gullhaven is on the map by name for that step (map.js point), and only then
{
  const S = createGameState(); S.newGame(); S.g.yard = emptyYard(); S.g.firstHour = freshFirstHour();
  let asked = null; const map = { point: (p) => { asked = p; }, blind: false };
  const f = createFirstHour({ state: S, boat, player, get: () => ({ map }) }); f.update(0.1); f.choose('guided'); f.update(0.1);
  ok('the map names no place before that step', () => assert.equal(asked, null));
  ok('at that step it names Gullhaven, and not on a map without a position (Wayfinder)', () => { S.g.firstHour.at = 'mark'; f.update(0.1); assert.equal(asked && asked.name, 'Gullhaven'); map.blind = true; f.update(0.1); assert.equal(asked, null); map.blind = false; f.update(0.1); assert.equal(asked.name, 'Gullhaven'); });
  ok('and lets go when the guide is switched off', () => { f.setGuide(false); f.update(0.1); assert.equal(asked, null); });
  setGuided(false);
}

// ---- a warning once per step
ok('a warning keyed per step is said once in a guided step, again in the next, and always when not guided', () => {
  setGuided(true, 'dock'); assert.equal(oncePerStep('shallow1'), true); assert.equal(oncePerStep('shallow1'), false);
  assert.equal(oncePerStep('shallow2'), true, 'the very-shallow warning has its own key');
  setGuided(true, 'sell'); assert.equal(oncePerStep('shallow1'), true, 'the next step');
  setGuided(false); assert.equal(oncePerStep('shallow1'), true); assert.equal(oncePerStep('shallow1'), true);
});

// ---- a boat in trouble (Nell's Brindle: the first rescue, day 1, by day, a stone's throw from the home reef)
function rescueRig() {
  const S = { g: { day: 1, time: 9 * 50, people: {}, stats: {} }, hour: () => 9, isNight: () => false, emit() {}, on() {} };
  const toasts = [];
  const world = { reef: { x: 60, z: -84, rx: 58, rz: 44 }, groundAt: () => -20 };
  const sc = { add() {} };
  const R = createRescues({ scene: sc, world, state: S, player, boat: { ...boat, position: { x: -1.85, y: 0, z: -95 } }, journal: { toast: (h) => toasts.push(h) } });
  return { R, toasts, S };
}
ok('rescues: while guided no boat in trouble is put out, however many hours pass; the check runs again after', () => {
  const { R, toasts, S } = rescueRig();
  setGuided(true, 'dock');
  for (let h = 0; h < 6; h++) { S.hour = () => 9 + h; R.update(0.1, h); R.update(0.1, h + 0.5); }
  assert.equal(R.incident, null); assert.equal(toasts.length, 0);
  setGuided(false); R.update(0.1, 7);
  assert.ok(R.incident && R.incident.ref === 'nell', 'Nell\'s Brindle is put out once the hour is over');
});

// ---- the storm's rogue wave
ok('rogue: a long gale throws no wave and says nothing while guided, and throws them after', () => {
  const said = []; let R0 = null, seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const clock = { t: 0 };
  const ocean = { setRogue: (r) => { R0 = r; }, rogueAt: () => 0, heightAt: () => 0 };
  const pl = { mode: 'helm', position: { x: 0, y: 0, z: 0 }, say: (t) => said.push(t), knockOverboard: () => true };
  const bt = { position: { x: 0, y: 0, z: 0 }, heading: Math.PI, speed: 0.0001, crewed: true, knock() {} };
  const rogue = createRogue({ ocean, boat: bt, player: pl, net: { mode: 'solo' }, rnd, sea: { sigma: () => 0.9, wave: () => 3.4, shelter: () => 1, windDir: () => 0, time: () => clock.t } });
  const run = (secs) => { let starts = 0; for (let i = 0; i < secs * 30; i++) { clock.t += 1 / 30; const was = rogue.active; rogue.update(1 / 30, clock.t); if (rogue.active && !was) starts++; } return starts; };
  setGuided(true, 'dock'); assert.equal(run(1800), 0); assert.equal(said.length, 0); assert.equal(R0, null);
  setGuided(false); assert.ok(run(3600) >= 1, 'they resume');
});

// ---- the weather's waterspouts
ok('waterspouts: the weather\'s own do not form while guided, and form after; a hand-made one is still the caller\'s', () => {
  const P = { cells: WET_CELLS, cellAt, weatherAt: weatherSample }, NP = spoutParents(WET_CELLS), o = {}; let found = null;
  for (let T = 0; T < 40 * 1200 && !found; T += 10) for (let i = 0; i < NP && !found; i++) { const sp = spoutOf(P, i, T, o); if (sp && sp.age > 60) found = { T, x: sp.x, z: sp.z }; }
  assert.ok(found);
  const clock = { T: found.T }, at = { x: found.x, z: found.z };
  const spouts = createWaterspouts({ ocean: { heightAt: () => 0 }, time: () => clock.T, ...P });
  setGuided(true, 'dock'); spouts.update(0.1, 0, at); assert.equal(spouts.list.length, 0); assert.equal(spouts.glassNote(found.x, found.z), '');
  setGuided(false); spouts.update(0.1, 0.1, at); assert.ok(spouts.list.length >= 1);
});

// ---- encounters, events, contests: the page-only modules consult the flag where they start something
ok('encounters.js, events.js and contests.js hold their starts on the flag', () => {
  const src = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
  assert.match(src('encounters.js'), /checkT = CHECK;\s*\n\s*if \(guided\(\) && noteHeld\('encounter'\)\) return;/);
  assert.match(src('events.js'), /!\(guided\(\) && noteHeld\('event'\)\)\) \{ announce\(G\); updateSpots\(dt, G\); \}/);
  assert.match(src('events.js'), /if \(!guided\(\)\) stepToast\(dt\);/);
  assert.match(src('contests.js'), /function observe\(\) \{\s*\n\s*if \(guided\(\) && noteHeld\('contest'\)\) return;/);
});
ok('wildlife.js (an animal in trouble) and activities.js (frenzies, debris, passing notices) hold on the flag too', () => {
  const src = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
  assert.match(src('wildlife.js'), /nowDay\(\) >= R\.next && !\(guided\(\) && noteHeld\('animal'\)\)/);
  assert.match(src('activities.js'), /const notice = \(text, still = null\) => \{ if \(guided\(\) && noteHeld\('notice'\)\) return;/);
  assert.match(src('activities.js'), /!\(guided\(\) && noteHeld\('debris'\)\) && \(debrisT -= dt\)/);
  assert.match(src('activities.js'), /!\(guided\(\) && noteHeld\('frenzy'\)\) && \(frenzyT -= dt\)/);
});
ok('what was held is counted for the play-through log', () => { assert.ok(held.rescue > 0 && held.rogue > 0 && held.spout > 0); noteHeld('x'); assert.equal(held.x, 1); });
setGuided(false);
console.log(`${n} checks passed`);

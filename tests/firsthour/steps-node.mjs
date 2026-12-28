// node --import ./tests/avoid/register.mjs tests/firsthour/steps-node.mjs
// Every step of the guided first hour, in order, through the real createFirstHour (firsthour.js) and the real state.js,
// with the boat, player, docking, journal, shipyard and fishing as plain objects: for each step the guide waits on a near
// miss, moves on when the action is done, and says the step's line once. Also: the nudge after a long wait, the gifts
// given when the shipwright's step comes up, the finish line, and that nothing here pauses the game. No browser.
import { promptOf, STEPS, STEP_IDS, TUNING, FINISH_LINE, freshFirstHour, createFirstHour } from '../../firsthour.js';
import { emptyYard } from '../../shipyard.js';
import { ISLANDS } from '../../atlas.js';
import { guided } from '../../hour-flag.js';
import { createGameState } from '../../state.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const state = createGameState(); state.newGame();
state.g.yard = emptyYard();
state.g.firstHour = freshFirstHour();
const purse = state.g.money;
const said = [];
state.on('message', (m) => said.push(m));
const boat = { pointOfSail: 'Close hauled', speed: 0, twa: 0.5, anchorState: 'up' };
const player = { tool: 'spear', mode: 'helm' };
const docking = { moored: false, mooring: null };
const journal = { isOpen: false };
const yard = { isOpen: false };
const tw = { fishing: { state: 'idle' } };
const fh = createFirstHour({ state, boat, player, docking, journal, yard, get: () => tw });
const tick = (s = 0.1, n = 1) => { for (let i = 0; i < n; i++) fh.update(s); };
const gull = ISLANDS.find((I) => I.id === 'cliffs'), atoll = ISLANDS.find((I) => I.id === 'atoll');

tick(0.1, 5);
ok('before the choice there is no step', fh.step === null && fh.record.choice === null);
fh.choose('guided');
ok('"Show me the ropes" starts at the first step', fh.step === 'steer' && fh.record.choice === 'guided');

// For each step: [what nearly does it (must not move on), what does it]
const moves = {
  steer: [() => { boat.pointOfSail = 'Close hauled'; boat.speed = 1; boat.twa = 0.5; }, () => { boat.pointOfSail = 'Beam reach'; boat.speed = 1; boat.twa = 1.4; }],
  trim: [() => { boat.speed = 2; tick(0.5, 6); boat.speed = 1; }, () => { boat.speed = 2; tick(0.5, 9); }],   // 3 s at 3.9 knots, then 4.5 s
  tack: [() => { boat.twa = 1.2; }, () => { boat.pointOfSail = 'Close hauled'; boat.twa = -1.2; }],
  anchor: [() => { boat.speed = 0; boat.anchorState = 'dropping'; }, () => { boat.anchorState = 'set'; }],
  rod: [() => { player.tool = 'spear'; }, () => { player.tool = 'rod'; }],
  cast: [() => { tw.fishing.state = 'idle'; }, () => { tw.fishing.state = 'wait'; }],
  catch: [() => { tw.fishing.state = 'fight'; }, () => { state.addCatch({ speciesId: 'frenchgrunt', name: 'French grunt', length: 0.2, weight: 0.3, method: 'rod' }); tw.fishing.state = 'idle'; }],
  dive: [() => { player.mode = 'swim'; }, () => { player.mode = 'dive'; }],
  weigh: [() => { boat.anchorState = 'raising'; }, () => { boat.anchorState = 'up'; }],
  dock: [() => { docking.moored = false; }, () => { docking.moored = true; docking.mooring = { berth: { id: 'home:l' } }; }],
  sell: [() => { docking.moored = false; }, () => { state.g.stats.sold = (state.g.stats.sold | 0) + 1; }],
  work: [() => { journal.isOpen = false; }, () => { journal.isOpen = true; }],
  mark: [() => { state.g.waypoint = { x: atoll.x, z: atoll.z }; }, () => { state.g.waypoint = { x: gull.x + 100, z: gull.z }; }],
  gull: [() => { docking.moored = true; docking.mooring = { berth: { id: 'home:r' } }; }, () => { docking.mooring = { berth: { id: 'gull:r' } }; }],
  yard: [() => { docking.moored = false; yard.isOpen = false; }, () => { yard.isOpen = true; }],
};
ok('every step has a test move', STEP_IDS.every((id) => moves[id]), STEP_IDS.filter((id) => !moves[id]).join());

for (let i = 0; i < STEPS.length; i++) {
  const s = STEPS[i], [near, done] = moves[s.id];
  ok(`step ${i + 1} is ${s.id}`, fh.step === s.id, String(fh.step));
  const line = said.filter((m) => m.startsWith(`${s.who}: "`));
  ok(`step ${s.id}: ${s.who} says the line once`, s.gift === 'store' || s.id === 'work' ? line.some((m) => (s.id === 'work' ? /earned a pair of rod holders/ : /gift/).test(m)) : line.filter((m) => m.includes(s.say)).length === 1);
  near(); tick(0.1, 3);
  ok(`step ${s.id}: a near miss does not move it on`, fh.step === s.id, String(fh.step));
  if (s.id === 'yard') ok('the gifts are given when the shipwright\'s step comes up', fh.record.gifts === 1 && state.g.yard.fleet[0].up.rods === 1 && state.g.yard.store.length === 1);
  if (s.id === 'dive') {   // the one extra line, once, after a long wait
    const before = said.length;
    tick(1, (s.nudgeS || TUNING.nudgeS) + 1);
    ok('a long wait brings the nudge, once', said.slice(before).filter((m) => m.includes(promptOf({ prompt: s.nudge }))).length === 1 && fh.record.nudged.dive === 1);
    tick(1, 20); ok('the nudge is not repeated', said.filter((m) => m.includes(promptOf({ prompt: s.nudge }))).length === 1);
  }
  done(); tick(0.1, 2);
  const next = STEP_IDS[i + 1] ?? null;
  ok(`step ${s.id}: done moves it on to ${next ?? 'the end'}`, fh.step === next && fh.record.seen[s.flag] === 1, String(fh.step));
}
ok('the first hour is done', fh.record.done === true);
ok('the finish line is said once', said.filter((m) => m.includes(FINISH_LINE.say)).length === 1);
ok('the gifts were given once', fh.record.gifts === 1 && state.g.yard.store.length === 1);
ok('nothing paused the game', state.paused === false);
ok('the guide paid and took no coins', state.g.money === purse, `${purse} -> ${state.g.money}`);
ok('no other step\'s line was said twice', STEPS.every((s) => !s.say || said.filter((m) => m.includes(s.say)).length <= 1));

// a step whose action was done earlier completes as it comes up: anchor down and rod out before the tack
{
  const S = createGameState(); S.newGame(); S.g.yard = emptyYard(); S.g.firstHour = freshFirstHour();
  const b = { pointOfSail: 'Beam reach', speed: 2, twa: 1.4, anchorState: 'up' }, p = { tool: 'rod', mode: 'helm' };
  const f = createFirstHour({ state: S, boat: b, player: p, get: () => ({}) });
  f.choose('guided'); for (let i = 0; i < 12; i++) f.update(0.5);
  ok('steer and trim done together', f.step === 'tack', String(f.step));
  b.speed = 0; b.anchorState = 'set'; f.update(0.1); b.anchorState = 'up'; f.update(0.1);
  ok('an anchor dropped and raised early does not skip the tack', f.step === 'tack');
  b.speed = 2; b.twa = -1.2; b.anchorState = 'set'; f.update(0.1);
  ok('the tack, then the anchor and rod already done, land on the cast', f.step === 'cast', String(f.step));
}
// the extra line about the pale sand waits until she is in water shallow enough for it, and is said once
{
  const S = createGameState(); S.newGame(); S.g.yard = emptyYard(); S.g.firstHour = freshFirstHour();
  const heard = []; S.on('message', (m) => heard.push(m));
  const b = { pointOfSail: 'Beam reach', speed: 2, twa: 1.4, anchorState: 'up', position: { x: 0, z: 0 } }; let deep = 55;
  const f = createFirstHour({ state: S, boat: b, player: { tool: 'spear', mode: 'helm' }, get: () => ({ world: { groundAt: () => -deep } }) });
  f.choose('guided'); for (let i = 0; i < 12; i++) f.update(0.5); b.twa = -1.2; f.update(0.1);
  const n = () => heard.filter((m) => m.includes(STEPS.find((s) => s.id === 'anchor').nudge)).length;
  for (let i = 0; i < 200; i++) f.update(1);
  ok('over 55 m of water the pale sand is not named', f.step === 'anchor' && n() === 0, String(f.step));
  deep = 6; for (let i = 0; i < 30; i++) f.update(1);
  ok('in 6 m it is, once', n() === 1);
}
// the pin on Gullhaven leads to the quay, then to the slip, and is gone at the end; the yard opens at the gifts; the last line waits for its panel to shut
{
  const S = createGameState(); S.newGame(); S.g.yard = emptyYard(); S.g.firstHour = { ...freshFirstHour(), choice: 'guided', at: 'mark' };
  const heard = []; S.on('message', (m) => heard.push(m));
  const map = { point() {}, setWaypoint: (x, z) => { S.g.waypoint = { x, z }; }, clearWaypoint: () => { S.g.waypoint = null; } };
  const layout = { quay: { end: { x: gull.x + 86, z: gull.z + 244 } }, spots: { slip: { x: gull.x + 122, z: gull.z + 153 } } };
  const dk = { moored: false, mooring: null }, yd = { isOpen: false, tab: 'boats', show(t) { this.tab = t; } }, at = () => S.g.waypoint && [S.g.waypoint.x - gull.x, S.g.waypoint.z - gull.z].join();
  const f = createFirstHour({ state: S, boat: { pointOfSail: '', speed: 0, twa: 0.5, anchorState: 'up' }, player: { tool: 'spear', mode: 'helm' }, docking: dk, yard: yd, get: () => ({ map, town: { layout } }), busy: () => yd.isOpen });
  f.update(0.1); S.g.waypoint = { x: gull.x, z: gull.z }; f.update(0.1);
  ok('the mark on the island becomes the end of the quay', f.step === 'gull' && at() === '86,244', String(at()));
  dk.moored = true; dk.mooring = { berth: { id: 'gull:r' } }; f.update(0.1);
  ok('made fast, it becomes the slip', f.step === 'yard' && at() === '122,153', String(at()));
  yd.isOpen = true; f.update(0.1); const end = () => heard.filter((m) => m.includes(FINISH_LINE.say)).length;
  ok('the yard opens at the gifts, and the pin is gone', yd.tab === 'fitting' && S.g.waypoint === null && f.record.done);
  for (let i = 0; i < 40; i++) f.update(1);
  ok('the last line waits while the panel is open, and so do the events', end() === 0 && guided());
  yd.isOpen = false; f.update(0.1); ok('it is said when the panel shuts', end() === 1 && guided());
  for (let i = 0; i < TUNING.endHoldS + 1; i++) f.update(1);
  ok('then the events may come', !guided() && end() === 1);
  S.g.firstHour = { ...freshFirstHour(), choice: 'guided', at: 'gull' }; S.g.waypoint = { x: 0, z: 0 }; f.update(0.1);
  ok('a pin somewhere else is left alone', f.step === 'yard' && S.g.waypoint && S.g.waypoint.x === 0);
}
// the fair wind to Gullhaven goes by the steps (what it does to the weather: tests/wx/first-trip-node.mjs)
{
  const S = createGameState(); S.newGame(); S.g.yard = emptyYard(); S.g.firstHour = { ...freshFirstHour(), choice: 'guided', at: 'mark' };
  const dk = { moored: false, mooring: null }, f = createFirstHour({ state: S, boat: { pointOfSail: '', speed: 0, twa: 0.5, anchorState: 'up' }, player: { tool: 'spear', mode: 'helm' }, docking: dk, get: () => ({}) });
  f.update(0.1); ok('no fair wind before the mark', !S.g.firstHour.wind);
  S.g.waypoint = { x: gull.x, z: gull.z }; f.update(0.1); f.update(0.1); const t0 = (S.g.day - 1) * 1200 + S.g.time; ok('it starts when the guide sends her to Gullhaven', f.step === 'gull' && S.g.firstHour.wind.a === t0 && S.g.firstHour.wind.b === undefined);
  S.g.time += 700; dk.moored = true; dk.mooring = { berth: { id: 'gull:r' } }; f.update(0.1); f.update(0.1); ok('and is over when she is made fast there', f.step === 'yard' && S.g.firstHour.wind.b === t0 + 700);
}
// stuck on the bottom: one line about the way off, after some seconds, once in a game; not when she comes free, on a beach, at anchor or in an old game
{
  const S = createGameState(), heard = [], n = () => heard.length;
  const st = { aground: 0, lies: false, metEnd: 1 }, b = { pointOfSail: '', speed: 0, twa: 0.5, anchorState: 'up', position: { x: 0, z: 0 }, debug: { st }, anchored: false }, p = { tool: 'spear', mode: 'helm' }; let panel = false;
  const f = createFirstHour({ state: S, boat: b, player: p, busy: () => panel, get: () => ({}) }), go = (s) => { for (let i = 0; i < s * 10; i++) { const was = f.help; f.update(0.1); if (f.help && f.help !== was) heard.push(f.help); } };
  const fresh = (choice = 'skipped') => { S.newGame(); S.g.yard = emptyYard(); S.g.firstHour = { ...freshFirstHour(), choice, done: choice !== 'guided' }; heard.length = 0; Object.assign(st, { aground: 0, lies: false, metEnd: 1 }); b.anchored = false; p.mode = 'helm'; b.speed = 0; go(2); };
  fresh(); st.aground = 1; go(5); ok('a touch of the bottom says nothing', n() === 0); go(2); ok('held for some seconds, it says the way off', n() === 1 && heard.at(-1) === 'Stuck on the bottom? Hold S to back her off, then turn away with A or D.', heard.at(-1));
  ok('it stays while she works at it', f.help !== ''); b.speed = 1.5; go(0.2); ok('and goes as she sails off', f.help === ''); b.speed = 0; st.aground = 0; go(5); st.aground = 1; go(30); ok('once in a game', n() === 1); { const g = JSON.parse(JSON.stringify(S.g)); ok('and the save knows it', g.firstHour.stuck === 1); }
  fresh(); st.aground = 1; go(7); go(TUNING.stuckShowS); ok('it does not stay for ever', n() === 1 && f.help === '');
  fresh('guided'); st.aground = 1; st.metEnd = -1; for (let i = 0; i < 8; i++) { st.aground = 1; go(0.6); st.aground = 0; go(0.4); } ok('her stern on it, lifted by the swell now and then: the other key', heard.includes('Stuck on the bottom? Hold W to drive her off.'), heard.join('|'));
  fresh(); st.aground = 1; for (let i = 0; i < 20; i++) { b.position.x += 2; go(1); } ok('not while she works along it', n() === 0);
  fresh(); st.aground = 1; st.lies = true; go(20); ok('not on a beach where she was run up', n() === 0); fresh(); st.aground = 1; b.anchored = true; go(20); ok('not at anchor', n() === 0);
  fresh(); st.aground = 1; p.mode = 'walk'; go(20); ok('not from the shore', n() === 0); fresh(); st.aground = 1; panel = true; go(20); panel = false; ok('not under an open panel', n() === 0); fresh('old'); st.aground = 1; go(20); ok('not in a game from before it', n() === 0);
}
// a new game: her sails draw a little until the card is answered or the player steers; a loaded game is never held back
{
  const S = createGameState(), menu = { onNewGame: null }, mk = () => createFirstHour({ state: S, menu, boat: { pointOfSail: '', speed: 0, twa: 0.5, anchorState: 'up' }, player: { tool: 'spear', mode: 'helm' }, get: () => ({}) });
  const f = mk(), fresh = () => { S.newGame(); S.g.yard = emptyYard(); menu.onNewGame(); };
  ok('before any new game her sails draw fully', f.drive(false) === 1);
  fresh(); ok('while the card waits they draw a little', f.drive(false) === TUNING.offerDrive && TUNING.offerDrive < 0.2);
  ok('a touch of the helm and they draw fully, for good', f.drive(true) === 1 && f.drive(false) === 1);
  for (const how of ['guided', 'skip']) { fresh(); f.choose(how); ok(`answered "${how}": fully`, f.drive(false) === 1); }
  fresh(); f.setGuide(false); ok('turned off in Settings: fully', f.drive(false) === 1);
  fresh(); S.emit('load'); ok('a loaded game: fully', f.drive(false) === 1);
}
// on the page a step's line is on the card at the bottom only, not in the passing notice as well
{
  const node = () => { const c = new Set(); return { style: {}, className: '', innerHTML: '', offsetWidth: 300, append() {}, appendChild() {}, setAttribute() {}, addEventListener() {}, get textContent() { return this.innerHTML; }, set textContent(v) { this.innerHTML = v; },
    classList: { add: (k) => c.add(k), remove: (k) => c.delete(k), contains: (k) => c.has(k), toggle: (k, on) => (on ? c.add(k) : c.delete(k)) }, getClientRects: () => [], querySelectorAll: () => [] }; };
  globalThis.document = { createElement: node, head: node(), body: node(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
  const S = createGameState(); S.newGame(); S.g.yard = emptyYard(); S.g.firstHour = freshFirstHour();
  const heard = []; S.on('message', (m) => heard.push(m));
  const f = createFirstHour({ state: S, boat: { pointOfSail: 'Close hauled', speed: 1, twa: 0.5, anchorState: 'up' }, player: { tool: 'spear', mode: 'helm' }, get: () => ({}) });
  f.choose('guided'); f.update(0.1);
  ok('the card says the line and the notice does not', f.hint.includes(STEPS[0].say) && !heard.some((m) => m.includes(STEPS[0].say)), f.hint);
  delete globalThis.document;
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

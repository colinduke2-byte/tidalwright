// node tests/econ/modes-test.mjs : the survival meters and the mode save (no browser).
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const M = await import('../../modes.js');
const { createGameState, DAY_SECONDS, SAVE_KEY } = await import('../../state.js');
const { MODES, SURVIVAL, stepSleep, emptyMode, migrateMode, newGameMode, stepMeters, levelOf, worstLevel, penaltyOf, blackoutDue, blackoutCause, applyRestore, applySleep, createModes } = M;
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// ---- the data
ok('four modes, Normal first (Phase 7 added Wayfinder and Creative)', M.MODE_ORDER.join() === 'normal,survival,wayfinder,creative' && MODES.normal.name === 'Normal' && MODES.survival.name === 'Survival' && MODES.wayfinder.name === 'Wayfinder' && MODES.creative.name === 'Creative');
ok('each mode has a welcome and six tips, plain sentences', Object.values(MODES).every((m) => m.welcome.endsWith('.') && m.tips.length === 6 && m.tips.every((t) => /\.$/.test(t) && !/!/.test(t))));

// ---- the save
ok('an old save with no mode is Normal', migrateMode(undefined).id === 'normal' && migrateMode(null).id === 'normal' && migrateMode('x').id === 'normal');
ok('an unknown mode id is Normal', migrateMode({ id: 'arcade' }).id === 'normal' && migrateMode({ id: 'toString' }).id === 'normal');
const dmg = migrateMode({ id: 'survival', food: 'lots', water: -50, rest: 500, cask: -3, zero: NaN, blackouts: 2.9 });
ok('a damaged survival record is repaired', dmg.id === 'survival' && dmg.food === SURVIVAL.start.food && dmg.water === 0 && dmg.rest === SURVIVAL.max && dmg.cask === 0 && dmg.zero === 0 && dmg.blackouts === 2, dmg);
ok('Normal saves as a bare id', JSON.stringify(migrateMode({ id: 'normal', food: 5 })) === '{"id":"normal"}');
{
  const s = createGameState(); newGameMode(s, 'survival'); s.g.mode.food = 41.5; s.g.mode.cask = 12; s.g.money = 77; s.save();
  const t = createGameState(); const loaded = t.load();
  ok('Survival meters and cask survive a save and load', loaded && migrateMode(t.g.mode).id === 'survival' && near(migrateMode(t.g.mode).food, 41.5) && migrateMode(t.g.mode).cask === 12 && t.g.money === 77, t.g.mode);
  const raw = JSON.parse(store.get(SAVE_KEY)); delete raw.mode; store.set(SAVE_KEY, JSON.stringify(raw));
  const u = createGameState(); u.load(); createModes({ state: u });
  ok('a save from before modes loads as Normal', u.g.mode.id === 'normal', u.g.mode);
}
{
  const s = createGameState(); newGameMode(s, 'nonsense');
  ok('an unknown id at a new game starts Normal', s.g.mode.id === 'normal');
  const w = createGameState(); newGameMode(w, 'survival');
  ok('a Survival new game starts with the start meters and a full cask', w.g.mode.id === 'survival' && w.g.mode.food === 80 && w.g.mode.water === 90 && w.g.mode.rest === 100 && w.g.mode.cask === SURVIVAL.caskLitres.sloop);
}

// ---- the meters
{
  const m = emptyMode('survival'); stepMeters(m, DAY_SECONDS, { activity: 'helm', hour: 12 });
  ok('a day at the helm: food, water and rest fall by about the table', near(m.food, 80 - 30 * 0.8, 1e-9) && near(m.water, 90 - 45 * 0.9, 1e-9) && near(m.rest, 100 - 40 * 0.9, 1e-9), [m.food, m.water, m.rest]);
  const sw = emptyMode('survival'); stepMeters(sw, DAY_SECONDS, { activity: 'swim', hour: 12 });
  ok('swimming tires and dries you faster than sailing', sw.food < m.food && sw.water < m.water && sw.rest < m.rest);
  const nt = emptyMode('survival'); stepMeters(nt, DAY_SECONDS, { activity: 'helm', hour: 23 });
  ok('staying up at night tires you faster', nt.rest < m.rest && nt.food === m.food);
  const full = emptyMode('survival'); stepMeters(full, DAY_SECONDS * 4, { activity: 'helm', hour: 12 });
  ok('nothing goes below zero', full.food === 0 && full.water === 0 && full.rest === 0, [full.food, full.water, full.rest]);
  ok('water runs out first, then rest, then food (the gentle order)', (() => { const q = emptyMode('survival'); const t = {}; for (let i = 1; i <= 4 * 24; i++) { stepMeters(q, DAY_SECONDS / 24, { hour: 12 }); for (const k of ['water', 'rest', 'food']) if (!(k in t) && q[k] <= 0) t[k] = i; } return t.water < t.rest && t.rest < t.food; })());
  ok('Normal never changes', (() => { const n = emptyMode('normal'); stepMeters(n, DAY_SECONDS * 5, { activity: 'swim' }); return JSON.stringify(n) === '{"id":"normal"}'; })());
}
{
  const m = emptyMode('survival');
  ok('levels: fine, low, very low, empty', levelOf(80) === 0 && levelOf(29.9) === 1 && levelOf(11.9) === 2 && levelOf(0) === 3);
  m.food = 50; m.water = 10; m.rest = 25;
  ok('the worst meter counts', worstLevel(m) === 2 && penaltyOf(m, 'swim') === SURVIVAL.penalty.swim[2]);
  for (const k of ['swim', 'breath', 'walk']) ok(`penalty ${k}: 1 when fine, falling, never below half`, SURVIVAL.penalty[k][0] === 1 && SURVIVAL.penalty[k].every((v, i, a) => i === 0 || v < a[i - 1]) && SURVIVAL.penalty[k][3] >= 0.5);
  ok('the blur grows with need', SURVIVAL.blur.every((v, i, a) => i === 0 || v > a[i - 1]) && SURVIVAL.blur[3] < 1);
}
{
  const m = emptyMode('survival'); m.water = 0;
  stepMeters(m, 1.9 / 24 * DAY_SECONDS, {}); ok('under two game hours at empty: no black-out', !blackoutDue(m));
  stepMeters(m, 0.2 / 24 * DAY_SECONDS, {}); ok('two game hours at empty: black-out is due', blackoutDue(m), m.zero);
  ok('the cause names the worst meter', blackoutCause({ food: 50, water: 0, rest: 50 }) === 'Thirst took' && blackoutCause({ food: 0, water: 40, rest: 50 }) === 'Hunger took' && blackoutCause({ food: 50, water: 40, rest: 0 }) === 'Exhaustion took');
  applyRestore(m, { water: 30 }); stepMeters(m, 10, {}); ok('a drink resets the black-out clock', m.zero === 0 && m.water > 0);
}
{
  const m = emptyMode('survival'); m.food = 90; applyRestore(m, { food: 70, water: 10, rest: 0 });
  ok('eating clamps at the top and adds the other meters', m.food === 100 && m.water === 100 && m.rest === 100);
  const q = emptyMode('survival'); q.food = q.water = 50; q.rest = 5; applySleep(q, 23);
  ok('sleeping from 23:00 to 06:00 restores rest; food and water fall at the sleeping rate', q.rest === 100 && near(q.food, 50 - 30 * 0.35 * 7 / 24, 1e-9) && near(q.water, 50 - 45 * 0.35 * 7 / 24, 1e-9), [q.food, q.water]);
  const e = emptyMode('survival'); applyRestore(e, { food: -20, water: NaN, rest: 'x' });
  ok('bad restore values change nothing', e.food === 80 && e.water === 90 && e.rest === 100);
}
{   // properties: random walks stay in range, and a longer step never leaves you better off
  let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  let good = true;
  for (let i = 0; i < 300 && good; i++) {
    const m = emptyMode('survival'); m.food = rnd() * 100; m.water = rnd() * 100; m.rest = rnd() * 100;
    for (let j = 0; j < 30; j++) {
      const before = { ...m }, act = ['helm', 'walk', 'swim', 'dive'][Math.floor(rnd() * 4)];
      stepMeters(m, rnd() * DAY_SECONDS * 0.5, { activity: act, hour: rnd() * 24 });
      if (['food', 'water', 'rest'].some((k) => !(m[k] >= 0 && m[k] <= 100 && m[k] <= before[k] + 1e-9))) good = false;
      if (rnd() < 0.2) applyRestore(m, { food: rnd() * 50, water: rnd() * 50, rest: rnd() * 50 });
      if (['food', 'water', 'rest'].some((k) => !(m[k] >= 0 && m[k] <= 100))) good = false;
    }
  }
  ok('property: 300 random games keep every meter in 0..100 and only restores raise them', good);
}

// ---- the game side, on a real state with a stub danger and no page
async function game(id) {
  const s = createGameState(); s.newGame(); newGameMode(s, id);
  const hurt = []; let woke = null;
  const danger = { blackedOut: false, hurt: (a, c) => { hurt.push([a, c]); danger.blackedOut = true; return true; }, onWake: (fn) => { woke = fn; } };
  const player = { mode: 'helm', position: { x: 0, z: 0 } }, boat = { position: { x: 0, z: 0 } };
  const msgs = []; s.on('message', (t) => msgs.push(t));
  const modes = createModes({ state: s, player, boat, danger });
  return { s, modes, hurt, msgs, danger, wake: () => woke && woke(), player };
}
{
  const n = await game('normal'); const base = createGameState(); base.newGame();
  for (let i = 0; i < 400; i++) n.s.advanceTime(10);
  ok('Normal: a long sail changes no meter, no message, no stat', n.s.g.mode.id === 'normal' && n.msgs.length === 0 && ['swimSpeed', 'breathSeconds', 'castRange', 'holdKg'].every((k) => n.s.stat(k) === base.stat(k)));
  ok('Normal: eating, drinking and the switch do nothing', !n.modes.eat({ food: 50 }) && !n.modes.drink(50) && !n.modes.fillCask() && n.modes.setMode('survival') === false && n.modes.penalty('swim') === 1 && n.modes.meters().food === 100);
  const before = n.s.hour(); n.s.sleep(); ok('Normal: sleep is the old sleep (to 06:00)', n.s.hour() === 6 && before !== undefined && n.s.g.mode.id === 'normal');
  ok('Normal: the time advances exactly as before', (() => { const a = createGameState(), b = createGameState(); a.newGame(); b.newGame(); createModes({ state: b }); for (let i = 0; i < 5000; i++) { a.advanceTime(0.37); b.advanceTime(0.37); } return a.g.time === b.g.time && a.g.day === b.g.day; })());
}
{
  const g = await game('survival');
  for (let i = 0; i < 100; i++) g.s.advanceTime(3);
  ok('Survival: meters fall with game time', g.s.g.mode.water < 90 && g.s.g.mode.food < 80 && g.s.g.mode.rest < 100, g.s.g.mode);
  g.s.g.mode.water = 25; g.s.g.mode.cask = 5; g.player.mode = 'helm'; g.msgs.length = 0; g.s.advanceTime(1);
  ok('Survival: aboard and thirsty, you sip from the cask', g.s.g.mode.water > 25 && g.s.g.mode.cask < 5 && g.msgs.some((t) => /cask/.test(t)), [g.s.g.mode.water, g.s.g.mode.cask, g.msgs]);
  g.s.g.mode.water = 8; g.s.g.mode.cask = 0; g.msgs.length = 0; g.s.advanceTime(1);
  ok('Survival: no water left, no sip, and the swim speed and breath are lower', g.s.stat('swimSpeed') < createGameState().stat('swimSpeed') && g.s.stat('breathSeconds') < createGameState().stat('breathSeconds'));
  g.s.g.mode.water = 0; for (let i = 0; i < 400 && !g.hurt.length; i++) g.s.advanceTime(5);
  ok('Survival: two game hours at empty ask danger.js for a black-out with a plain cause', g.hurt.length === 1 && g.hurt[0][0] === 1 && /took$/.test(g.hurt[0][1].text), g.hurt);
  g.danger.blackedOut = false; g.wake();
  ok('Survival: waking restores the meters to the wake table', g.s.g.mode.water >= SURVIVAL.wake.water && g.s.g.mode.food >= SURVIVAL.wake.food && g.s.g.mode.rest >= SURVIVAL.wake.rest && g.s.g.mode.zero === 0);
  g.s.g.mode.rest = 4; g.s.g.time = 22 / 24 * DAY_SECONDS; g.s.sleep();
  ok('Survival: sleeping through the real state.sleep() fills rest', g.s.g.mode.rest === 100 && g.s.hour() === 6);
  ok('Survival: eat() and the \'eat\' event restore', (() => { g.s.g.mode.food = 10; g.modes.eat({ food: 35, name: 'grilled fish' }); const a = g.s.g.mode.food; g.s.emit('eat', { food: 20 }); return a === 45 && g.s.g.mode.food === 65; })());
  {   // a clock skip behind a card (travel.js): sleep at night, a voyage by day, or what its owner says
    const k = await game('survival'); k.s.g.mode.rest = 10; k.s.g.mode.food = 60; k.s.g.mode.water = 70; k.s.g.time = 22 / 24 * DAY_SECONDS; k.s.paused = true;
    for (let i = 0; i < 8; i++) k.s.advanceTime(DAY_SECONDS / 24);
    ok('Survival: a paused clock skip through the night counts as sleep: rest is back, food and water fell slowly', k.s.g.mode.rest >= 99 && k.s.g.mode.food > 56 && k.s.g.mode.water > 64, [k.s.g.mode.rest, k.s.g.mode.food, k.s.g.mode.water]);
    const d = await game('survival'); d.s.g.mode.rest = 50; d.s.g.time = 10 / 24 * DAY_SECONDS; d.s.paused = true;
    for (let i = 0; i < 4; i++) d.s.advanceTime(DAY_SECONDS / 24);
    ok('Survival: a paused skip by day is a voyage: rest falls', d.s.g.mode.rest < 50, d.s.g.mode.rest);
    d.modes.sleeping(true); d.s.advanceTime(DAY_SECONDS / 24); const r1 = d.s.g.mode.rest; d.modes.sleeping(null);
    ok('modes.sleeping(true) forces sleep at any hour', r1 > 50 - 6 && d.s.g.mode.rest === r1);
    const n = await game('survival'); n.s.g.mode.rest = 10; n.s.g.time = 22 / 24 * DAY_SECONDS; n.s.paused = true; n.modes.sleeping(false);
    n.s.advanceTime(DAY_SECONDS / 24); ok('modes.sleeping(false) says it is a voyage even at night', n.s.g.mode.rest < 10);
    const m2 = emptyMode('survival'); m2.rest = 0; stepSleep(m2, 8 * DAY_SECONDS / 24); ok('stepSleep: eight hours fills rest, never above 100', m2.rest === 100);
    const nn = await game('normal'); nn.s.paused = true; nn.s.advanceTime(1000); ok('Normal: a paused skip changes nothing', nn.s.g.mode.id === 'normal');
  }
  ok('Survival: Normal may be switched to, Survival may not be switched back to', g.modes.setMode('normal') === true && g.s.g.mode.id === 'normal' && g.modes.setMode('survival') === false);
}
{
  const c = M.COOK_STUB;
  ok('the cook stub gives every dish a name and a food value in 1..100, raw fish least', Object.values(c).every((d) => d.name && d.food >= 1 && d.food <= 100) && c.rawFish.food === Math.min(...Object.values(c).map((d) => d.food)));
  ok('boats carry more water the bigger they are', M.litresFor('sloop') < M.litresFor('cutter') && M.litresFor('cutter') < M.litresFor('schooner') && M.litresFor('schooner') <= M.litresFor('classic') && M.litresFor('mystery') === 20);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

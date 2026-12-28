// node --import ./tests/zone/on-index.mjs tests/firsthour/rules.mjs
// The first hour's step logic (firsthour.js), node only: keys from the live Controls table, actions done early,
// skip and finish ending in the same state, the gifts given once, and saves with and without state.g.firstHour.
import { whereOf, giftLine, STEPS, STEP_IDS, KEY_ROWS, keyOf, promptOf, firstHourOf, freshFirstHour, advance, record, sampleFlags, grantGifts, skipFirstHour, giftsFor } from '../../firsthour.js';
import { CONTROLS } from '../../menu.js';
import { emptyYard, cleanYard, UPGRADES, partFits } from '../../shipyard.js';
import { createGameState } from '../../state.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const newGame = () => { const g = { money: 25, stats: { caught: 0, sold: 0 }, yard: emptyYard(), firstHour: freshFirstHour() }; return g; };
const plain = (y) => JSON.parse(JSON.stringify(cleanYard(y)));

// ---- keys come from menu.js CONTROLS, never from the draft
for (const k of Object.keys(KEY_ROWS)) ok(`the Controls table has a key for "${k}"`, Array.isArray(keyOf(k)) && keyOf(k).length > 0, JSON.stringify(keyOf(k)));
ok('the rod is the key the Controls card lists (2), not the draft\'s letter', keyOf('rod').join() === '2');
ok('the anchor key is read from the table', keyOf('anchor').join() === 'X');
const fake = [['Sailing', [['<kbd>Q</kbd>', 'Drop or raise the anchor']]]];
ok('a changed binding changes the prompt', promptOf(STEPS.find((s) => s.id === 'anchor'), { controls: fake }) === 'Press Q to drop the anchor.');
for (const s of STEPS) {
  const t = promptOf(s), words = t.split(/\s+/).filter(Boolean).length;
  ok(`step ${s.id}: prompt has every key filled in and is under 12 words`, !t.includes('{') && !t.includes('?') && words < 12, `${words}: ${t}`);
  ok(`step ${s.id}: sentence case, ends with a full stop`, /^[A-Z]/.test(t) && t.endsWith('.'));
}
const allText = STEPS.map((s) => `${s.say} ${s.prompt} ${s.nudge}`).join(' ');
ok('no "small bream", and the species the game has', !/bream/i.test(allText) && /French grunt|yellowtail snapper/.test(allText));
ok('Dr Quayle\'s lines use no pronoun', STEPS.filter((s) => s.who === 'Dr Quayle').every((s) => !/\b(she|he|her|his|him|they)\b/i.test(s.say + ' ' + s.nudge)));
ok('the html prompt puts keys in <kbd>', promptOf(STEPS[0], { html: true }).includes('<kbd>A</kbd> <kbd>D</kbd>'));

// ---- the gifts: the first rod holders and the cheapest part that fits the sloop
const gifts = giftsFor(0);
const cheapest = Object.keys(UPGRADES).filter((k) => k !== 'rods' && partFits(0, k) && !UPGRADES[k].levels[0].rare).sort((a, b) => UPGRADES[a].levels[0].price - UPGRADES[b].levels[0].price)[0];
ok('the gifts are the rod holders and the cheapest part that fits', gifts.fit === 'rods' && gifts.store === cheapest, JSON.stringify(gifts));

// ---- actions done early: anchored before the guide reached the anchor step
{
  const g = newGame(); g.firstHour.choice = 'guided';
  const f = firstHourOf(g);
  record(f, ['anchored', 'rod']);
  advance(g);
  ok('with nothing done the guide waits on the first step', f.at === 'steer');
  record(f, ['reach']); advance(g); ok('a reach moves it on to trimming', f.at === 'trim');
  record(f, ['speed', 'tack']); const moved = advance(g);
  ok('steps already done (anchor down, rod out) complete as they come up', f.at === 'cast' && moved.includes('anchor') && moved.includes('rod'), `${f.at} ${moved}`);
  // weigh: an earlier raise does not count while she lies at anchor for the fish
  record(f, ['weighed']); record(f, ['cast', 'caught', 'anchored']); advance(g);
  ok('then the first look under the boat, while she lies at anchor', f.at === 'dive');
  record(f, ['dived']); advance(g);
  ok('the weigh step waits while the anchor is down, even after an earlier raise', f.at === 'weigh');
  record(f, ['weighed']); advance(g); ok('raising the anchor completes it', f.at === 'dock');
}

// ---- sampled flags from a live-looking game
{
  const run = {};
  const boat = { pointOfSail: 'Beam reach', speed: 2, twa: 1.4, anchorState: 'up' };
  let fl = [];
  for (let i = 0; i < 50; i++) fl = sampleFlags({ boat }, run, 0.1);
  ok('3 knots on a reach for 4 s is the trim action', fl.includes('reach') && fl.includes('speed'));
  boat.twa = -1.2; fl = sampleFlags({ boat }, run, 0.1); ok('the wind coming over the other side, still moving, is a tack', fl.includes('tack'));
  const r2 = {}; const b2 = { pointOfSail: 'Running', speed: 2, twa: 1.4, anchorState: 'up' };
  sampleFlags({ boat: b2 }, r2, 0.1); b2.twa = 2.8; sampleFlags({ boat: b2 }, r2, 0.1); b2.twa = -1.4; fl = sampleFlags({ boat: b2 }, r2, 0.1);
  ok('a gybe (through the wind astern) is not a tack', !fl.includes('tack'));
  boat.anchorState = 'set'; fl = sampleFlags({ boat }, run); ok('anchor set', fl.includes('anchored') && !fl.includes('weighed'));
  boat.anchorState = 'up'; fl = sampleFlags({ boat }, run); ok('anchor up after it was set: weighed', fl.includes('weighed'));
  fl = sampleFlags({ player: { tool: 'rod', mode: 'dive' }, fishing: { state: 'wait' }, docking: { moored: true, mooring: { berth: { id: 'gull:l' } } }, journal: { isOpen: true }, yard: { isOpen: true },
    g: { stats: { sold: 1, caught: 1 }, waypoint: { x: -1600, z: -3200 } } }, {});
  for (const k of ['rod', 'dived', 'cast', 'moored', 'mooredGull', 'journal', 'yard', 'sold', 'caught', 'marked']) ok(`flag ${k} is sampled`, fl.includes(k));
  fl = sampleFlags({ g: { stats: {}, waypoint: { x: 1900, z: -1300 } } }, {}); ok('a waypoint at Palm Ring is not Gullhaven', !fl.includes('marked'));
}

// ---- skip and finish end in the same state
const ending = (g) => ({ money: g.money, yard: plain(g.yard), done: g.firstHour.done, gifts: g.firstHour.gifts });
{
  const a = newGame(); skipFirstHour(a);
  const b = newGame(); b.firstHour.choice = 'guided';
  const f = firstHourOf(b);
  for (const s of STEPS) { record(f, [s.flag]); advance(b); }
  const c = newGame(); c.firstHour.choice = 'guided'; record(c.firstHour, ['reach', 'speed']); advance(c);
  c.firstHour.off = true; skipFirstHour(c);   // the Settings switch turned off half way (createFirstHour's setGuide gives the gifts the same way)
  ok('the guided route finishes', f.done && f.gifts === 1);
  ok('skip and finish end in the same state', JSON.stringify(ending(a)) === JSON.stringify(ending(b)), JSON.stringify(ending(a)) + ' vs ' + JSON.stringify(ending(b)));
  ok('turning the guide off half way ends in the same state', JSON.stringify(ending(a)) === JSON.stringify(ending(c)));
  ok('the coins are the starting purse: the tutorial pays and takes nothing', a.money === 25 && b.money === 25);
  ok('the rod holders are fitted to the sloop', a.yard.fleet[0].up.rods === 1);
  ok('the cheap part waits in storage', a.yard.store.length === 1 && a.yard.store[0].k === cheapest && a.yard.store[0].lv === 1);
  ok('the gifts are given only once', grantGifts(a) === false && grantGifts(b) === false && a.yard.store.length === 1);
  skipFirstHour(b); ok('skipping after finishing changes nothing', JSON.stringify(ending(b)) === JSON.stringify(ending(a)));
  const d = newGame(); d.yard.fleet[0].up.signal = 1; d.yard.fleet[0].up.lights = 1; skipFirstHour(d);
  { // the guided route: the rod holders come with the first sale, the part at the shipwright's
    const w = newGame(), k = w.firstHour; k.choice = 'guided'; k.at = 'sell';
    advance(w); ok('no rod holders before the first sale', !w.yard.fleet[0].up.rods && !k.rods);
    record(k, ['sold'], 1); advance(w); ok('the first sale brings the rod holders, fitted, and nothing else yet', w.yard.fleet[0].up.rods === 1 && k.rods === 'fitted' && !k.gifts && !w.yard.store.length && k.at === 'work', k.at);
    record(k, ['marked']); advance(w); ok('marking Gullhaven passes the work on offer by', k.at === 'gull', k.at);
    record(k, ['mooredGull']); advance(w); ok('the part waits at the shipwright\'s, the rod holders not given twice', k.gifts === 1 && w.yard.store.length === 1 && w.yard.store[0].k !== 'rods');
    const u = newGame(), q = u.firstHour; q.choice = 'guided'; record(q, ['sold'], 1); record(q, [], 0); ok('a sale taken back at the stall no longer counts', !q.seen.sold);
    const t = newGame(), z = t.firstHour; z.choice = 'guided'; z.at = 'tack'; z.seen.tackLater = 1; advance(t); ok('a tack that never counts is let go', z.at === 'anchor', z.at);
    const o = newGame(); o.firstHour.choice = 'guided'; o.firstHour.at = 'journal'; ok('a save on the old last step waits on the work on offer', firstHourOf(o).at === 'work');
    const dive = newGame(), y = dive.firstHour; y.choice = 'guided'; y.at = 'dive'; record(y, ['weighed']); advance(dive); ok('raising the anchor instead passes the dive by', y.at === 'dock', y.at);
    ok('the words for stored rod holders do not say fitted', /storage/.test(giftLine(0, 'rods', true)) && !/fitted/.test(giftLine(0, 'all', true)));
    const S0 = STEPS.find((s) => s.id === 'sell'); ok('the way ashore is told by where you are', new Set(['helm', 'deck', 'walk', ''].map((where) => promptOf(S0, { where }))).size === 4);
    const PLACES = ['moored', 'anchored', 'rowing', 'helm', 'deck', 'below', 'walk', 'water', ''];
    for (const s of STEPS) for (const where of PLACES) { const t2 = promptOf(s, { where }); ok(`step ${s.id}, ${where || 'nowhere'}: every key filled in, at most 14 words`, !/[{?]/.test(t2) && t2.split(/\s+/).length <= 14, t2); }
    for (const s of STEPS.filter((x) => x.helm)) for (const where of ['water', 'walk', 'deck', 'below']) ok(`step ${s.id}, ${where}: it does not ask for a key that only works at the helm`, promptOf(s, { where }) !== promptOf(s), promptOf(s, { where }));
    ok('the anchor holds her: the sailing steps say to raise it, the weigh step says it anyway', ['steer', 'trim', 'tack', 'dock', 'gull', 'weigh'].every((id) => /raise the anchor/.test(promptOf(STEPS.find((x) => x.id === id), { where: 'anchored' }))));
    ok('made fast: the way to Gullhaven starts by casting off, and the sale by standing up', /cast off/.test(promptOf(STEPS.find((x) => x.id === 'gull'), { where: 'moored' })) && /stand up/.test(promptOf(S0, { where: 'moored' })));
    const P = (mode, indoors = false) => ({ mode, indoors });
    ok('where the player is', whereOf(P('helm'), null, { anchorState: 'up' }, { moored: false }) === 'helm' && whereOf(P('helm'), { out: true }, { anchorState: 'up' }) === 'rowing' && whereOf(P('helm'), null, { anchorState: 'set' }) === 'anchored' && whereOf(P('helm'), null, { anchorState: 'up' }, { moored: true }) === 'moored'
      && whereOf(P('crew')) === 'deck' && whereOf(P('crew', true)) === 'below' && whereOf(P('swim')) === 'water' && whereOf(P('dive')) === 'water' && whereOf(P('walk')) === 'walk');
    for (const s of STEPS) for (const where of Object.keys(s.alt || {})) { const t2 = promptOf(s, { where }); ok(`step ${s.id}, ${where}: every key filled in`, !/[{?]/.test(t2), t2); }
  }
  ok('with the deck slots full, the rod holders go to storage instead', !d.yard.fleet[0].up.rods && d.yard.store.some((p) => p.k === 'rods'));
  const e = newGame(); delete e.yard; ok('no yard yet: the gifts wait (nothing thrown)', grantGifts(e) === false && e.firstHour.gifts === 0);
}

// ---- saves: an old save without firstHour, a damaged record, and a round trip through the real state.js
{
  const old = { money: 900, stats: {} }; const f = firstHourOf(old);
  ok('an old save without firstHour loads as done, never offered, no gifts', f.done && f.choice === 'old' && f.gifts === 0 && old.firstHour === f);
  const bad = { firstHour: { choice: 'maybe', at: 'nowhere', seen: [1], gifts: 'yes', done: 0 } }; const fb = firstHourOf(bad);
  ok('a damaged record is repaired', fb.choice === null && fb.at === STEP_IDS[0] && !Array.isArray(fb.seen) && fb.gifts === 1 && fb.done === false);
  const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const S = createGameState(); S.newGame();
  ok('a new state.js game has no firstHour field until the guide makes one', S.g.firstHour === undefined);
  S.save(); const S2 = createGameState(); ok('a save without firstHour loads', S2.load() === true && firstHourOf(S2.g).done === true);
  S.g.firstHour = freshFirstHour(); S.g.firstHour.choice = 'guided'; S.g.yard = emptyYard();
  record(S.g.firstHour, ['reach', 'speed', 'tack']); advance(S.g); S.save();
  const S3 = createGameState(); S3.load();
  ok('a saved guided game reloads at the same step', firstHourOf(S3.g).at === 'anchor' && firstHourOf(S3.g).choice === 'guided', firstHourOf(S3.g).at);
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

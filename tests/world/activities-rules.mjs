// Rules of the activities (activities.js) and their save, in node, no browser: node --import ./tests/zone/on-index.mjs tests/world/activities-rules.mjs
// Uses the real game state (state.js) and a flat fake world, so it checks the logic and the save, not the drawing.
import { createGameState, DAY_SECONDS } from '../../state.js';
import * as A from '../../activities.js';
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const msgs = [];
const mk = (groundAt = () => -10) => {
  const state = createGameState(); state.on('message', (m) => msgs.push(m)); state.g.money = 500;
  const world = { groundAt, fire: { x: 0, z: 0 } };
  const player = { mode: 'crew', indoors: false, position: { x: 0, z: 0, y: 1 }, prompt: '', say: (t) => msgs.push(t), _t: 0 };
  const boat = { position: { x: 250, y: 0, z: 0 }, heading: 0 };
  const act = A.createActivities({ state, world, boat, player });
  return { state, world, player, boat, act };
};
const slept = (state, days, hour = 8) => { state.g.day += days; state.g.time = hour / 24 * DAY_SECONDS; };

// ---- 1. pots
{
  const species = A.trapSpecies();
  ok(species.length >= 10 && species.includes('americanlobster') && species.includes('bluecrab'), 'trap species come from the data (catch.trap)', species.length);
  const T = A.TUNE;
  // spots
  const groundFor = (h) => () => h;
  ok(!A.potSpot(groundFor(-1.0), 250, 0).ok && /needs at least/.test(A.potSpot(groundFor(-1.0), 250, 0).reason), 'too shallow: refused with the real cause');
  ok(!A.potSpot(groundFor(-80), 250, 0).ok && /too long to haul/.test(A.potSpot(groundFor(-80), 250, 0).reason), 'too deep: refused');
  const steep = (x) => -10 - (x - 250) * 0.6; ok(!A.potSpot(steep, 250, 0).ok && /slopes too steeply/.test(A.potSpot(steep, 250, 0).reason), 'steep bottom: refused');
  ok(A.potSpot(groundFor(-10), 250, 0).ok && A.potSpot(groundFor(-10), 250, 0).zone === 'reef', 'home reef at 10 m: fine', A.potSpot(groundFor(-10), 250, 0).zone);
  ok(!A.potSpot(groundFor(-30), 3000, 3000).ok && /bare sand and open sea/.test(A.potSpot(groundFor(-30), 3000, 3000).reason), 'open sea far from any island: no pot');
  ok(A.potSpot(groundFor(-2.5), 2300, 2500).zone === 'flats', 'Tangle Isles flats zone');
  // tables follow the species' zones and depths
  const reef = A.potTable('reef', 10).map((q) => q.sp.id), flats = A.potTable('flats', 3).map((q) => q.sp.id);
  ok(reef.includes('spinylobster') && !reef.includes('dungeness') && !reef.includes('spidercrab'), 'reef table: spiny lobster yes, Dungeness no, spider crab no', reef.join(','));
  ok(flats.includes('bluecrab') && flats.includes('tigerprawn'), 'flats table', flats.join(','));
  // buy, set, haul
  const { state, act, boat } = mk();
  const a = state.g.activities;
  ok(a && a.potsOwned === T.potStart && a.pots.length === 0, 'new game: one pot, none down');
  let r = act.setPot(250, 0); ok(r.ok && a.pots.length === 1 && a.pots[0].zone === 'reef', 'set a pot', r.text);
  r = act.setPot(255, 0); ok(!r.ok && /no pot|already down/.test(r.reason), 'no second pot until you buy one', r.reason);
  r = act.buyPot(); ok(r.ok && state.g.money === 500 - T.potPrice && a.potsOwned === 2, 'buy a pot');
  r = act.setPot(255, 0); ok(!r.ok && /Keep them 12 m apart/.test(r.reason), 'pots keep their distance', r.reason);
  r = act.setPot(280, 0); ok(r.ok, 'a second pot 30 m away');
  r = act.haulPot(a.pots[0].id); ok(!r.ok && /only a few hours/.test(r.reason), 'too soon: the same day', r.reason);
  { const late = mk(); late.state.g.time = 23 / 24 * DAY_SECONDS; const q = late.act.setPot(250, 0).pot; slept(late.state, 1, 2);
    const rr = late.act.haulPot(q.id); ok(!rr.ok && /more hours/.test(rr.reason), 'set at 23:00, at 02:00 it is a new day but not soaked half a day yet', rr.reason);
    slept(late.state, 0, 12); ok(late.act.haulPot(q.id).ok, 'at 12:00 it is ready'); }
  slept(state, 1, 9);
  const before = state.g.bag.length + state.g.hold.length;
  r = act.haulPot(a.pots[0].id);
  ok(r.ok && state.g.bag.length + state.g.hold.length === before + r.got.length && a.pots.length === 1, 'next day: the pot is hauled and its catch is in the bag', r.got.map((c) => c.name).join(', ') || 'empty');
  for (const c of r.got) ok(state.g.bag.concat(state.g.hold).some((f) => f.speciesId === c.speciesId && f.method === 'trap') && c.weight > 0 && c.length > 0, `catch ${c.name}: trap method, weight ${c.weight} kg`);
  // determinism: the same pot rolls the same catch
  const p = { id: 9, setAbs: 1234, zone: 'reef', depth: 12 };
  ok(JSON.stringify(A.rollPot(p, 1)) === JSON.stringify(A.rollPot(p, 1)), 'a pot rolls the same catch every time');
  // statistics over many pots: counts, species allowed, none from the wrong zone
  const seen = {}; let n = 0, empty = 0;
  for (let i = 1; i <= 400; i++) { const c = A.rollPot({ id: i, setAbs: i * 977, zone: 'reef', depth: 8 }, 1 + (i % 3)); if (!c.length) empty++; if (c.length > T.potCatchMax) fails++; for (const x of c) { seen[x.speciesId] = (seen[x.speciesId] || 0) + 1; n++; } }
  const allowed = new Set(A.potTable('reef', 8).map((q) => q.sp.id));
  ok(Object.keys(seen).every((k) => allowed.has(k)) && Object.keys(seen).length >= 3, 'reef pots catch only reef animals, several kinds', seen);
  ok(empty > 5 && empty < 110, 'some pots come up empty', empty);
  // a full bag: the rest stays in the pot
  const g2 = mk(); g2.state.g.activities.pots.push({ id: 50, x: 250, z: 0, depth: 10, zone: 'reef', setDay: 1, setAbs: 0, catch: [{ speciesId: 'bluecrab', name: 'Blue crab', length: 0.1, weight: 0.3 }, { speciesId: 'bluecrab', name: 'Blue crab', length: 0.1, weight: 0.3 }] });
  g2.state.g.activities.potsOwned = 2; g2.state.g.day = 3;
  for (let i = 0; i < 6; i++) g2.state.g.bag.push({ id: 100 + i, speciesId: 'sardine', name: 'Sardine', length: 0.1, weight: 0.1 });
  g2.state.g.hold.push({ id: 200, speciesId: 'tuna', name: 'Tuna', length: 1, weight: 119.9 });   // hold 120 kg: nothing more fits
  r = g2.act.haulPot(50); ok(r.ok && r.left === 2 && g2.state.g.activities.pots.length === 1, 'bag and hold full: the catch stays in the pot', r.left);
  // save and reload
  const copy = JSON.parse(JSON.stringify(state.g));
  const s2 = createGameState(); s2.g = { ...s2.g, ...copy }; const a2 = A.ensure(s2.g);
  ok(a2.pots.length === a.pots.length && a2.potsOwned === a.potsOwned && a2.pots[0].id === a.pots[0].id, 'the save keeps the pots');
  const old = createGameState(); delete old.g.activities; ok(A.ensure(old.g).potsOwned === T.potStart, 'an old save without activities gets the defaults');
  const bad = { day: 1, time: 0, activities: { pots: [{ x: 'a' }, null, { id: 1, x: 1, z: 2, setAbs: 0 }], potsOwned: 99, stats: { hauls: 'x' } } }; A.ensure(bad);
  ok(bad.activities.pots.length === 1 && bad.activities.potsOwned === T.potMax && bad.activities.stats.hauls === 0, 'a damaged save is repaired');
}

// ---- 2. beachcombing
{
  const T = A.TUNE;
  ok(A.FINDS.length === 40 && new Set(A.FINDS.map((f) => f[0])).size === 40, 'forty finds, every id different');
  const byR = { common: 0, uncommon: 0, rare: 0 }; for (const f of A.FINDS) byR[f[3]]++;
  ok(byR.common === 21 && byR.uncommon === 13 && byR.rare === 6, 'rarity counts as the draft says (21 / 13 / 6)', byR);
  ok(A.FIND.glassnetfloat.price === 75 && A.FIND.corknetfloat.text === 'A groove circles the cork where the line wore into it.' && A.FIND.giantritonshell === undefined && A.FIND.gianttritonshell.price === 55, 'text and prices are the corrected draft');
  ok(A.FIND_PRICES['loot-find-glassnetfloat'].base === 75 && A.FIND_PRICES['loot-find-coconut'].base === T.coconut, 'every find has a market price');
  ok(A.STORIES.length === 15 && A.STORIES.every((s) => s.text && s.teller && !/[!]/.test(s.text) && !/\b(don't|can't|won't|I'm|it's|there's)\b/i.test(s.text)), 'fifteen stories, no exclamation marks, no contractions');
  // storms
  const st = { on: false, max: 0 };
  const seq = [0.1, 0.3, 0.6, 0.9, 0.7, 0.4, 0.15], outs = seq.map((v) => A.stormStep(st, v));
  ok(outs.slice(0, 6).every((v) => v === 0) && outs[6] > 0.7 && outs[6] <= 1, 'a storm ends once, with a power set by its peak', outs);
  ok(A.stormStep(st, 0.1) === 0, 'and not again while it is calm');
  const mild = { on: false, max: 0 }; A.stormStep(mild, 0.56); ok(A.stormStep(mild, 0.1) <= 0.1, 'a storm that barely was gives a small power');
  // a cone island: land above 0.45 m between radius 60 and 100
  const I = { id: 'home', kind: 'home', x: 0, z: 0, r: 170, seed: 1, name: 'Driftwood Key' };
  const cone = (x, z) => { const d = Math.hypot(x, z); return d < 100 ? 3.5 - Math.max(0, d - 60) * 0.075 : 3.5 - 40 * 0.075 - (d - 100) * 0.25; };
  const pts = A.shorePoints(cone, I); ok(pts.length > 200 && pts.every((p) => { const y = cone(p.x, p.z); return y >= T.findHeight[0] && y <= T.findHeight[1]; }), 'wrack line points sit at the right height', pts.length);
  ok(A.isBeach(cone, pts[0].x, pts[0].z) && !A.isBeach(cone, 0, 0) && !A.isBeach(cone, 150, 0), 'isBeach: yes on the sand, no inland and no in the water');
  const f0 = A.findsFor(I, 0, 0, pts), f1 = A.findsFor(I, 1, 0.9, pts), f1b = A.findsFor(I, 1, 0.9, pts), f2 = A.findsFor(I, 2, 0.1, pts);
  ok(f0.length === T.findsBase && f1.length >= T.findsStorm[1] - 1 && f2.length < f1.length, 'more finds after a big storm than a small one', [f0.length, f1.length, f2.length]);
  ok(JSON.stringify(f1) === JSON.stringify(f1b) && JSON.stringify(f1) !== JSON.stringify(A.findsFor(I, 3, 0.9, pts)), 'the same storm always leaves the same finds, a new one new finds');
  ok(f1.every((f) => !['tavari', 'volcanic'].includes(A.FIND[f.id].where)), 'no Tavari pottery or pumice on Driftwood Key');
  const atoll = { id: 'atoll', kind: 'atoll', x: 0, z: 0, r: 170, seed: 2 }; let tav = 0, mang = 0;
  for (let g = 1; g < 60; g++) for (const f of A.findsFor(atoll, g, 1, pts)) { if (A.FIND[f.id].where === 'tavari') tav++; if (A.FIND[f.id].where === 'mangrove') mang++; }
  ok(tav > 0 && mang === 0, 'Tavari pottery can wash up on Palm Ring, mangrove seedlings cannot', { tav, mang });
  // rarity: rare finds are rare, and likelier after a big storm
  const cnt = (power) => { let r = 0, n = 0; for (let g = 1; g < 400; g++) for (const f of A.findsFor(I, g, power, pts)) { n++; if (A.FIND[f.id].rarity === 'rare') r++; } return r / n; };
  const lo = cnt(0), hi = cnt(1); ok(lo < 0.06 && hi > lo * 1.5, 'rare finds are about 1 in 25, and likelier after a big storm', [lo.toFixed(3), hi.toFixed(3)]);
  // taking, pocket and bag, selling, save
  const { state, act } = mk(cone); const a = state.g.activities;
  ok(act.surveyNow(I) > 200, 'the shore is surveyed');
  act.stormEnded('home', 0.9); const list = act.findsOn(I); ok(a.beach.gen.home === 1 && list.length >= T.findsStorm[1] - 1, 'a storm renews the beach', list.length);
  let commons = 0, others = 0;
  for (const f of list) { const r = act.takeFind(I, f); if (r.ok) { if (A.isCommon(f.id)) commons++; else others++; } }
  ok(act.findsOn(I).length === 0 && a.stats.finds === commons + others, 'every find taken is gone from the sand', [commons, others]);
  ok(state.g.bag.length === others && state.g.bag.every((b) => b.loot && /^loot-find-/.test(b.speciesId)), 'uncommon and rare finds are bag items', state.g.bag.map((b) => b.name));
  ok(Object.values(a.pocket).reduce((p, q) => p + q, 0) === commons, 'commons are in the pocket, not the bag');
  const copy = JSON.parse(JSON.stringify(state.g)), s2 = createGameState(); s2.g = { ...s2.g, ...copy };
  A.ensure(s2.g); ok(s2.g.activities.beach.taken.home.ids.length === list.length && s2.g.activities.beach.gen.home === 1, 'the save remembers what you took');
  const act2 = A.createActivities({ state: s2, world: { groundAt: cone }, boat: { position: { x: 0, z: 0 }, heading: 0 }, player: null }); act2.surveyNow(I);
  ok(act2.findsOn(I).length === 0, 'after loading, the taken finds do not come back');
  const money = state.g.money, total = Object.entries(a.pocket).reduce((p, [k, c]) => p + A.FIND[k].price * c, 0), sold = act.sellPocket();
  ok(sold.total === total && state.g.money === money + total && Object.keys(a.pocket).length === 0, 'the pocket sells for the table prices', sold);
  // full pocket
  const g3 = mk(cone); g3.act.surveyNow(I); g3.state.g.activities.pocket = { corknetfloat: T.pocketMax };
  const cm = { id: 'corknetfloat', look: 'cork', i: 99, x: 0, z: 0 }; ok(!g3.act.takeFind(I, cm).ok && /pocket is full/.test(g3.act.takeFind(I, cm).text), 'a full pocket says so');
  // a full bag
  const g4 = mk(cone); for (let i = 0; i < 6; i++) g4.state.g.bag.push({ id: i + 1, speciesId: 'sardine', name: 'Sardine', length: 0.1, weight: 0.1 });
  const r4 = g4.act.takeFind(I, { id: 'glassnetfloat', look: 'glass', i: 1, x: 0, z: 0 }); ok(!r4.ok && /bag is full/.test(r4.text) && !g4.state.g.activities.beach.taken.home, 'a full bag leaves the find on the sand', r4.text);
  // names of Tavari finds
  ok(A.findName(A.FIND.tavarijarrim, { found: {} }) === 'Old clay jar rim' && A.findName(A.FIND.tavarijarrim, { found: { 'frag:f3': 5 } }) === 'Tavari jar rim', 'Tavari finds are plain until a fragment is read');
}

// ---- 3. debris, 4. frenzies, 5. tired seabirds
{
  const T = A.TUNE, DAY = DAY_SECONDS, deep = () => -60;
  // debris: deterministic, only in open water, comes and goes
  let n = 0, kinds = { small: 0, mahi: 0, turtle: 0 };
  for (let cx = 5; cx < 25; cx++) for (let cz = 5; cz < 25; cz++) { const d = A.debrisRecord(deep, cx, cz, 1000); if (d) { n++; kinds[d.kind]++; } }
  ok(n > 400 * 0.2 && n < 400 * 0.5, 'about a third of the open-sea cells hold debris', n);
  ok(kinds.small > kinds.mahi && kinds.mahi > kinds.turtle && kinds.turtle > 0, 'small fish are commonest, then mahi, then a turtle', kinds);
  ok(JSON.stringify(A.debrisRecord(deep, 7, 9, 1234)) === JSON.stringify(A.debrisRecord(deep, 7, 9, 1234)), 'the same cell and time give the same log');
  const any = (g) => { let c = 0; for (let cx = 5; cx < 25; cx++) for (let cz = 5; cz < 25; cz++) if (A.debrisRecord(g, cx, cz, 1000)) c++; return c; };
  ok(any(() => -10) === 0, 'none over shallow water (under 25 m)');
  let near = 0; for (let cx = -3; cx < 3; cx++) for (let cz = -3; cz < 3; cz++) { const d = A.debrisRecord(deep, cx, cz, 5000); if (d && Math.hypot(d.x, d.z) < 170 + T.debrisMinCoast) near++; }
  ok(near === 0, 'none within 300 m of Driftwood Key');
  let moved = 0, gone = 0, dx = 0; const c = (() => { for (let cx = 5; cx < 25; cx++) for (let cz = 5; cz < 25; cz++) if (A.debrisRecord(deep, cx, cz, 1000)) return [cx, cz]; })();
  const d1 = A.debrisRecord(deep, c[0], c[1], 1000), d2 = A.debrisRecord(deep, c[0], c[1], 1100); dx = Math.hypot(d1.x - d2.x, d1.z - d2.z);
  ok(dx > 5 && dx < 25, 'a log drifts about 0.1 m/s', dx.toFixed(1));
  const day = (a) => A.debrisRecord(deep, c[0], c[1], a); let changes = 0, last = day(0)?.id; for (let a = 0; a < 6 * DAY; a += 100) { const r = day(a); const id = r ? r.id : null; if (id !== last) { changes++; last = id; } }
  ok(changes >= 2, 'logs come and go over the days', changes);
  const f0 = (() => { for (let a = 0; a < 3 * DAY; a += 1) { const r = A.debrisRecord(deep, c[0], c[1], a); if (r && r.age < 5) return r; } })(); ok(f0 && f0.fade < 0.4, 'a new log fades in');
  ok(A.DEBRIS_TEXT.mahi.includes('mahi-mahi') && A.DEBRIS_BOOST.mahi < A.DEBRIS_BOOST.small && A.DEBRIS_BOOST.turtle === 1, 'mahi under a log bite fastest');
  // frenzy text
  ok(A.compassWord(0, 0, 100, -100) === 'north-east' && A.compassWord(0, 0, 0, 100) === 'south' && A.compassWord(0, 0, -100, 0) === 'west', 'compass words: -z is north');
  ok(A.roundDist(720) === '700 m' && A.roundDist(1500) === '1.5 km', 'distances in plain words');
  ok(/boiling about 700 m to the north-east/.test(A.frenzyText(0, 0, { x: 500, z: -500 })), 'frenzy text', A.frenzyText(0, 0, { x: 500, z: -500 }));
  // birds
  ok(A.birdChance(100, 12, 10) === 0 && A.birdChance(900, 3, 10) === 0 && A.birdChance(900, 22, 10) === 0, 'no tired bird near land or at night');
  ok(A.birdChance(900, 12, 10) > A.birdChance(900, 12, 3) && A.birdChance(900, 12, 3) > 0, 'a wind tires the birds more');
  const hr = A.birdChance(900, 12, 8) * (DAY / 24); ok(hr > 0.3 && hr < 0.8, 'about one in two chance an hour at the tiring wind', hr.toFixed(2));
  ok(A.birdStay(0) === T.birdStay[0] * DAY / 24 && A.birdStay(1) === T.birdStay[1] * DAY / 24, 'it stays 15 to 54 game minutes', [A.birdStay(0), A.birdStay(1)]);
  // the bird and the frenzy at work in createActivities
  const sm = mk(); const { state, act } = sm; sm.player.mode = 'helm';
  act.landBird(1, -0.5); ok(act.bird.on && act.bird.ph === 'arrive' && state.g.activities.stats.birds === 1 && /tired seabird/.test(msgs.at(-1)), 'a bird lands on the rail and says so', msgs.at(-1));
  act.update(3, 0, { x: 0, z: 0 }); ok(act.bird.ph === 'perch', 'then it perches');
  act.update(1, 0, { x: 0, z: 0 }); ok(act.bird.on, 'and rides along');
  act.update(A.birdStay(0.5) + 1, 0, { x: 0, z: 0 }); ok(act.bird.ph === 'leave' && /rested/.test(msgs.at(-1)), 'until its time is up, then it leaves', msgs.at(-1));
  act.update(4, 0, { x: 0, z: 0 }); ok(!act.bird.on, 'and is gone');
  const sm2 = mk(); sm2.player.mode = 'crew'; sm2.act.landBird(1, 0.5, 9999); sm2.act.update(3, 0, { x: 0, z: 0 });
  sm2.boat.position.x = 0; sm2.player.position.x = 0.95; sm2.player.position.z = 0.5; sm2.act.update(0.2, 0, { x: 0, z: 0 });
  ok(sm2.act.bird.ph === 'leave' && /startles/.test(msgs.at(-1)), 'walk up to it and it flies off', msgs.at(-1));
  // a frenzy
  const balls = [{ id: 3, x: 800, z: -800, boil: 0.9, formed: true }];
  const fs = { baitBalls: () => balls }, fz = mk(); fz.act = A.createActivities({ state: fz.state, world: fz.world, boat: fz.boat, player: fz.player, schools: fs });
  fz.act.update(1, 0, { x: 0, z: 0 }); ok(fz.act.frenzy() && /boiling about 1.1 km to the north-east/.test(msgs.at(-1)), 'a boiling bait ball is announced with its direction', msgs.at(-1));
  const nmsg = msgs.length; fz.act.update(1, 0, { x: 0, z: 0 }); ok(msgs.length === nmsg, 'only once');
  fz.state.g.time += 120; fz.act.update(4, 0, { x: 790, z: -790 }); ok(fz.state.g.activities.stats.frenzies === 1 && /You are in the frenzy, [0-9]+ (h|min)/.test(msgs.at(-1)) && fz.state.g.activities.stats.frenzyBest > 100, 'arriving counts, with the time it took', msgs.at(-1));
  ok(fz.act.biteBoost(790, -790) === 0.3 && fz.act.biteBoost(0, 0) === 1, 'fish bite fast inside a frenzy');
  balls[0].boil = 0.3; fz.act.update(1.1, 0, { x: 0, z: 0 }); ok(!fz.act.frenzy(), 'a ball that settles is no longer a frenzy');
}

// ---- 6. palms and 7. campfire nights
{
  const T = A.TUNE, DAY = DAY_SECONDS;
  const a = A.palmYield('home:10,20', 3), b = A.palmYield('home:10,20', 3);
  ok(JSON.stringify(a) === JSON.stringify(b) && a.length >= T.palmCoconuts[0] && a.length <= T.palmCoconuts[1] && a.every((f) => f === 'coconut' || f === 'greencoconut'), 'a palm drops 1 to 3 nuts, the same on the same day', a);
  ok([1, 2, 3, 4, 5, 6, 7, 8].some((d) => JSON.stringify(A.palmYield('home:10,20', d)) !== JSON.stringify(a)), 'and varies from day to day');
  const tr = { trees: { k: 5 } };
  ok(!A.palmReady(tr, 'k', 6) && A.palmReady(tr, 'k', 5 + T.palmRefresh) && A.palmReady(tr, 'other', 1), 'a palm refills after the refresh days');
  ok(A.palmKey('home', 10.4, 19.6) === 'home:10,20', 'palm keys round to the metre');
  // a beach: sand rising from the sea on the west to a dune on the east
  const beach = (x) => (x < 0 ? -2 : Math.min(3, 0.5 + x * 0.05)), ground = (x, z) => beach(x);
  const mkb = () => {
    const m = mk(ground); m.world.palms = [[40, 5]]; m.world.islands = [{ id: 'home', loaded: true }]; m.player.mode = 'walk';
    m.world.fire = null; m.state.g.time = 21 / 24 * DAY; m.act.update(3, 0, { x: 0, z: 0 }); return m;
  };
  const w = mkb(), p = w.act.palmsOf('home')[0];
  ok(p && p.key === 'home:40,5' && w.act.nearestPalm(40.5, 5) === p && !w.act.nearestPalm(60, 5), 'the home palms are found and the nearest within reach is picked');
  const r1 = w.act.shakePalm(p); ok(r1.ok && /thump/.test(r1.text) && w.state.g.activities.stats.coconuts >= 1, 'shaking drops coconuts into the pocket', r1.text);
  const r2 = w.act.shakePalm(p); ok(!r2.ok && /lately/.test(r2.text), 'a second shake the same day gives nothing, and says why', r2.text);
  w.state.g.day += T.palmRefresh; ok(w.act.shakePalm(p).ok, 'it gives again after the refresh');
  const full = mkb(); full.state.g.activities.pocket.shell = T.pocketMax; ok(!full.act.shakePalm(full.act.palmsOf('home')[0]).ok, 'a full pocket stops it and says so', msgs.at(-1));
  // fire
  ok(A.isEvening(18) && A.isEvening(3) && !A.isEvening(12), 'evening runs from 17:00 to 05:30');
  const g1 = { day: 3, time: 20 / 24 * DAY }, g2 = { day: 4, time: 2 / 24 * DAY }, g3 = { day: 4, time: 8 / 24 * DAY };
  ok(A.nightOf(g1) === A.nightOf(g2) && A.nightOf(g3) !== A.nightOf(g2), 'a night runs from 05:30 to 05:30');
  const seen = new Set(), heard = []; for (let i = 0; i < A.STORIES.length - 1; i++) { const n = A.nextStory(heard, {}); ok(!heard.includes(n), 'no story twice before all are heard', n); heard.push(n); seen.add(n); }
  ok(A.STORIES.length === 15 && seen.size === 14 && !heard.some((i) => A.STORIES[i].n === 10), 'fourteen are told first; the gated one (10) waits for fragment 15', seen.size);
  ok(A.STORIES[A.nextStory(heard, { found: { x_f15: 1 } })].n === 10, 'and is told once fragment 15 is found');
  ok(A.storyLines(A.STORIES[0])[0] === `${A.STORIES[0].teller} tells it by the fire.` && A.storyLines(A.STORIES[0]).length > 2, 'a story is split into short lines after the teller');
  const f = mkb(), X = 10, Z = 0;
  let r = f.act.canLight(X, Z); ok(!r.ok && /needs 2 pieces of driftwood/.test(r.text), 'no fire without driftwood', r.text);
  f.state.g.activities.pocket.forkeddriftwood = 1; f.state.g.activities.pocket.cedarslat = 1;
  r = f.act.canLight(-30, 0); ok(!r.ok && /on a beach/.test(r.text), 'not in the water', r.text);
  f.act.update(1, 0, { x: 0, z: 0 });
  r = f.act.lightFire(X, Z); ok(r.ok && f.state.g.activities.fire && Object.keys(f.state.g.activities.pocket).length === 0, 'two pieces of wood light it and are used up', r.text);
  ok(!f.act.canLight(X + 2, Z).ok && /already/.test(f.act.canLight(X + 2, Z).text), 'one fire at a time');
  ok(f.act.fireAction() === 'story', 'by the fire at night the first thing is a story');
  const st = f.act.tellStory(); ok(f.state.g.activities.heard.length === 1 && f.state.g.activities.stats.stories === 1 && f.act.fireAction() === 'sleep', 'one story a night, then sleep when there is no fish', st.teller);
  f.state.g.bag.push({ id: 91, name: 'Pollock', weight: 2, species: 'pollock' }); ok(f.act.fireAction() === 'cook', 'with a fish in the bag it offers to cook');
  const c = f.act.cookFish(); ok(c.ok && !f.state.g.bag.some((q) => q.id === 91) && f.state.g.activities.stats.meals === 1 && /smoke and salt/.test(c.text), 'cooking takes the fish and eats it', c.text);
  const d0 = f.state.g.day, s1 = f.act.sleepByFire(); ok(s1.ok && f.state.g.day === d0 + 1 && !f.state.g.activities.fire && f.state.g.activities.stats.nights === 1, 'sleeping runs to the morning and the fire is ash', [d0, f.state.g.day]);
  const day = mkb(); day.state.g.time = 12 / 24 * DAY; ok(day.act.fireAction() === null, 'no settling in at midday');
  // rain and storm
  const wx = { state: { rain: 0.8, storm: 0.8, wind: { speed: 3 } }, at: () => ({ storm: 0.8 }) };
  const sm = mk(ground); sm.world.fire = null; sm.state.g.activities.pocket.forkeddriftwood = 2; sm.state.g.time = 21 / 24 * DAY;
  const rw = A.createActivities({ state: sm.state, world: sm.world, boat: sm.boat, player: sm.player, weather: wx });
  r = rw.canLight(10, 0); ok(!r.ok && /rain would put/.test(r.text), 'no lighting in the rain', r.text);
  r = rw.sleepByFire(); ok(!r.ok && /too hard to sleep/.test(r.text), 'no sleeping out in a storm', r.text);
  // the save
  const sv = JSON.parse(JSON.stringify(f.state.g.activities)); ok(sv.stats.nights === 1 && sv.heard.length === 1 && typeof sv.trees === 'object' && Object.keys(sv.trees).length === 0, 'fire, heard stories and trees are in the save');
  const bad = { activities: { fire: 'x', heard: 5, trees: [], fireNight: 3 } }; A.ensure(bad); ok(bad.activities.fire === null && Array.isArray(bad.activities.heard) && !Array.isArray(bad.activities.trees), 'damaged fire and tree saves are repaired', bad.activities);
}

// ---- 8. the fishing bite hook (index.html chains activities.biteBoost into fishing.js BITE_HOOKS.speed) and villagers' favours
{
  const { readFileSync } = await import('fs');
  const base = (x, z) => (x > 0 ? 0.5 : 1);
  ok(A.chainBiteSpeed(base, () => null)(1, 0) === 0.5 && A.chainBiteSpeed(base, () => ({}))(1, 0) === 0.5, 'without activities the bite speed is the base (bait balls, tides) alone');
  ok(A.chainBiteSpeed(base, () => ({ biteBoost: () => 0.7 }))(1, 0) === 0.35 && A.chainBiteSpeed(null, () => ({ biteBoost: () => 0.3 }))(0, 0) === 0.3, 'with activities the boost multiplies the base');
  ok(A.chainBiteSpeed(base, () => ({ biteBoost: () => NaN }))(-1, 0) === 1, 'a broken boost counts as 1');
  // the real biteBoost: a log within 40 m and a frenzy shorten the wait
  const f = mk(() => -60), abs = A.absTime(f.state.g); let d = null;
  for (let i = 0; i < 400 && !d; i++) { const x = 2600 + (i % 20) * 200, z = 800 + Math.floor(i / 20) * 200; const l = A.debrisNear(() => -60, x, z, 150, abs).filter((q) => q.kind !== 'turtle' && q.fade > 0.95); if (l.length) d = l[0]; }
  ok(!!d, 'there is a log with fish under it in open water', d && d.kind);
  if (d) {
    f.boat.position.x = d.x + 20; f.boat.position.z = d.z; f.player.mode = 'helm';
    for (let i = 0; i < 20; i++) f.act.update(0.25, i * 0.25, { x: d.x + 20, z: d.z });
    const hook = A.chainBiteSpeed(() => 1, () => f.act);
    ok(hook(d.x + 5, d.z) === A.DEBRIS_BOOST[d.kind] && hook(d.x + 500, d.z) === 1, 'the bite hook is faster by the log and normal away from it', [hook(d.x + 5, d.z), hook(d.x + 500, d.z)]);
  }
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  ok(/BITE_HOOKS\.speed = chainBiteSpeed\(/.test(html) && /\(\) => activities\)/.test(html), 'index.html wires activities.biteBoost into the bite speed');
  // villagers.js 'have' favours look in state.g.activities.pocket under findId(name): every find they ask for must be a find with that id
  (await import('node:module')).register('../ship/hooks.mjs', import.meta.url);   // three.js for villagers.js in node
  const V = await import('../../villagers.js'), fid = (n) => String(n).toLowerCase().replace(/[^a-z]+/g, '');
  const asked = [...new Set([...Object.values(V.FAVOURS), ...Object.values(V.QUESTS).flat(2)].flat(2).filter((p) => p && p.k === 'have').map((p) => p.item))];
  const byName = Object.values(A.FIND).filter((q) => asked.includes(q.name));
  ok(asked.includes('Cork net float') && byName.every((q) => fid(q.name) === q.id), 'every beach find a favour asks for is kept in the pocket under the id villagers.js looks up', byName.map((q) => q.id));
  ok(A.isCommon('corknetfloat'), 'the Cork net float is a common find, so it goes in the pocket');
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

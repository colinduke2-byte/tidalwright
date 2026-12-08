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

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

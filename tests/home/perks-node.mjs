// What the Key's buildings do in play (home-perks.js): node --import ./tests/zone/on-index.mjs tests/home/perks-node.mjs
import { mkHome } from './stand-in.mjs';
import { W } from '../layout/world-node.mjs';
const P = await import('../../home-perks.js'), H = await import('../../home.js'), C = await import('../../cooking.js'), A = await import('../../activities.js'), CR = await import('../../crafting.js');
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${x !== '' ? `  [${JSON.stringify(x)}]` : ''}`); };
const G = (lv = {}, o = {}) => ({ day: 3, time: 0, money: 1e5, bag: [], hold: [], home: H.migrateHome({ claimed: true, lv }), ...o });
// ---- every building does something, and each step more than the last
const base = G();
ok('no buildings: nothing changes', P.smokeK(base) === 1 && P.repairK(base) === 1 && P.potMaxOf(base) === A.TUNE.potMax && P.careDays(base, 4) === 4);
for (const [id, f, dir] of [['smokehouse', P.smokeK, 1], ['boatshed', P.repairK, -1], ['netloft', P.potMaxOf, 1], ['carepen', (g) => P.careDays(g, 4), -1]]) {
  const v = [1, 2, 3].map((l) => f(G({ [id]: l }))); ok(`${id}: each step does more`, (v[1] - v[0]) * dir > 0 && (v[2] - v[1]) * dir > 0, v);
}
ok('a Key that is not claimed gives nothing', P.potMaxOf({ home: { claimed: false, lv: { netloft: 3 } } }) === 4);
ok('hand-edited levels stay in range', P.potMaxOf({ home: { claimed: true, lv: { netloft: 99 } } }) === 8 && P.potMaxOf({}) === 4 && P.potMaxOf({ home: null }) === 4);
// ---- pots
{ const g = G({ netloft: 3 }); g.activities = { potsOwned: 8, pots: [] }; ok('eight pots stay owned after a load with the best loft', A.ensure(g).potsOwned === 8);
  const g2 = G({}); g2.activities = { potsOwned: 9, pots: [] }; ok('without a loft the old limit of four holds', A.ensure(g2).potsOwned === 4 && CR.LIMITS.potMax === 4); }
// ---- smoked fish
{ const mk = (k) => { const f = { id: 1, speciesId: 'snapper', name: 'Red snapper', weight: 3, caughtDay: 3, caughtTime: 0 }; C.preserveItem(f, 'smoke', 3, 'home'); if (k > 1) f.presK = k; return C.presMult(f, 'gull'); };
  ok('fish from the best smokehouse sells for 12% more, and an edited save cannot go above it', Math.abs(mk(P.smokeK(G({ smokehouse: 3 }))) / mk(1) - 1.12) < 1e-9 && Math.abs(mk(50) / mk(1) - 1.12) < 1e-9); }
// ---- the ice house
{ const g = G({ icehouse: 1 }), fish = (id, kg, x = {}) => ({ id, speciesId: 'snapper', name: 'Red snapper', weight: kg, caughtDay: 3, caughtTime: 0, ...x });
  g.bag = [fish(1, 3), fish(2, 4), { id: 9, speciesId: 'loot-idol', weight: 1, loot: true }]; g.hold = [fish(3, 100), fish(4, 40), fish(5, 5)];
  const take = (id) => { for (const k of ['bag', 'hold']) { const i = g[k].findIndex((f) => f.id === id); if (i >= 0) { g[k].splice(i, 1); return true; } } return false; };
  const n = P.iceStore(g, [...g.bag, ...g.hold], 120, take);
  ok('as much as fits goes on ice; treasure and what does not fit stay', n === 4 && P.iceUsed(g) === 112 && g.bag.length === 1 && g.hold[0].id === 4, [n, P.iceUsed(g)]);
  const fresh0 = C.freshnessAt(P.iceList(g)[0], 3), kept = H.migrateHome(JSON.parse(JSON.stringify(g.home)));
  ok('a save and load keeps every fish on ice', kept.ice.length === 4 && kept.ice[0].id === 1);
  g.day = 9; g.time = 600; const n2 = P.iceTake(g, () => g.bag.length >= 3, (f) => g.bag.push(f));
  ok('they come out as fresh as they went in, up to the room in the bag', n2 === 2 && P.iceList(g).length === 2 && C.freshnessAt(g.bag[1], 9.5) === fresh0, [n2, C.freshnessAt(g.bag[1], 9.5)]);
  const s = fish(7, 2); C.preserveItem(s, 'smoke', 3.25, 'home'); g.day = 4; g.time = 0; g.bag = [s]; P.iceStore(g, [s], 1e3, take); g.day = 60; let out = null; while (P.iceList(g).length) P.iceTake(g, () => false, (f) => { out = f; });
  ok('smoked fish keeps its clock too', Math.abs(out.presAt - 59.25) < 1e-9 && !('storedAt' in out), out.presAt);
  ok('a damaged list loads as an empty one', H.migrateHome({ claimed: true, ice: 'x' }).ice.length === 0 && H.migrateHome({ claimed: true, ice: [null, 4, { id: 'q' }] }).ice.length === 0);
  ok('an old save has no ice list and loads', H.migrateHome({ v: 1, claimed: true, lv: { house: 2 } }).ice.length === 0); }
// ---- repairs
{ const hooks = { repairK: (t, q) => (q === 'hull' ? 0.5 : 1) }, boat = { position: { x: 60, z: 60 } }, g = G({ boatshed: 2 }); P.installRepair(hooks, { g }, boat);
  ok('repairs at the Key: the shed\'s price on top of the sheathing\'s', Math.abs(hooks.repairK(0, 'hull') - 0.275) < 1e-9 && hooks.repairK(0, 'sail') === 0.55);
  boat.position.x = 2500; ok('nothing off anywhere else', hooks.repairK(0, 'sail') === 1); }
// ---- the page
{ const g = G({ icehouse: 2 }); g.bag = [{ id: 1, speciesId: 'snapper', name: 'Red snapper', weight: 3, caughtDay: 3, caughtTime: 0 }];
  const { home, state } = await mkHome(W, { g }); state.removeFish = (ids) => { const b = state.g.bag.length; state.g.bag = state.g.bag.filter((f) => !ids.includes(f.id)); return b - state.g.bag.length; }; state.bagFull = () => state.g.bag.length >= 6;
  const h1 = home.ice.html(2), r = home.ice.act('ice-store'), h2 = home.ice.html(2), t = home.ice.act('ice-take');
  ok('the ice house page stores and gives back', /0 of 300 kg used/.test(h1) && r.ok && /3 of 300 kg used/.test(h2) && /Take all/.test(h2) && t.ok && state.g.bag.length === 1 && state.g.home.ice.length === 0, [r.text, t.text]);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);

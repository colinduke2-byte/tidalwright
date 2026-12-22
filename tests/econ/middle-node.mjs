// node --import ./tests/zone/on-index.mjs tests/econ/middle-node.mjs
// The middle of the game (hours 1 to 20): lower boat prices without taking anything from an old save, a boat with trade goods
// aboard is not sold, couriers to the far islands of the one sea, and a job is paid once.
import { TIERS, cleanYard, emptyYard, sellPrice, OLD_PRICE } from '../../shipyard.js';
import { createEconomy, ECON, GOODS } from '../../economy.js';
import { createMissions } from '../../missions.js';
import { ONE, FAR_ISLANDS } from '../../oneworld.js';
import { ISLANDS } from '../../atlas.js';
import { createGameState } from '../../state.js';
// (missions.js builds its board panel on creation: a stand-in page is enough, nothing here looks at it)
const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : k === Symbol.iterator ? function* () {} : k in t && k !== 'name' ? t[k] : el()), set: () => true, apply: () => el() });
globalThis.document ??= el(); globalThis.window ??= { addEventListener() {}, removeEventListener() {}, innerWidth: 1280, innerHeight: 720, matchMedia: () => ({ matches: false, addEventListener() {} }) };
let fails = 0;
const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i !== '' ? '  ' + i : ''}`); if (!c) fails++; };
const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const T = (id) => TIERS.findIndex((t) => t.id === id);
// prices
ok('no boat costs more than it did, and the catamaran costs the same', Object.keys(OLD_PRICE).every((id) => TIERS[T(id)].price < OLD_PRICE[id]) && TIERS[T('catamaran')].price === 20000);
{ const bq = T('barque'), old = cleanYard({ tier: bq, owned: [0, bq], fleet: { 0: {}, [bq]: {} } });
  ok('a barque bought before keeps her old value for a sale', old.fleet[bq].was === 150000, JSON.stringify(old.fleet[bq].was));
  const again = cleanYard(JSON.parse(JSON.stringify(old))); ok('and still after the next save and load', again.fleet[bq].was === 150000 && again.pv === 2);
  const fresh = emptyYard(); fresh.owned.push(bq); fresh.fleet[bq] = {}; ok('one bought now does not get the old value', cleanYard(fresh).fleet[bq].was === undefined);
  const forged = cleanYard({ pv: 2, tier: bq, owned: [bq], fleet: { [bq]: { was: 9e9 } } }); ok('a wrong value in a save is dropped', forged.fleet[bq].was === undefined); }
// trade
ok('no good can be bought and sold round for a profit on its own island', ECON.role.made.sell * ECON.sellSteps[0] < ECON.role.made.buy);
{ const s = createGameState(); s.newGame(); let id = 'smack'; const E = createEconomy({ state: s, boatId: () => id }); s.g.upgrades && (s.g.upgrades.hold = 3);
  const n = E.addCargo(GOODS[0].id, 2); id = 'sloop'; ok('the goods left in another boat are counted for her sale', n > 0 && E.cargoKgOf('smack') > 0 && E.cargoKgOf('sloop') === 0, `${n} ${E.cargoKgOf('smack')}`); }
{ const s = createGameState(); s.newGame(); s.g.town = { m: { rep: 0 } }; const E = createEconomy({ state: s, boatId: () => 'smack' }), at = (rep) => { s.g.town.m.rep = rep; const u = E.quote('home', 'salt', 40, 'sell').units; return u.filter((v) => v === u[0]).length; };
  ok('a trusted captain sells more at the best price: 12, 18 and 24 sacks of salt', at(0) === 12 && at(35) === 18 && at(80) === 24, [at(0), at(35), at(80)].join()); }
// jobs
{ const s = createGameState(); s.newGame(); s.g.town = { m: { v: 1, seed: 7, act: [], rep: 40, done: 0, earned: 0, got: ['lure', 'chart', 'sail'], tags: {}, hist: [], bucket: false, taken: {} } };
  const boat = { position: { x: 0, y: 0, z: 0 }, speed: 0 }, M = createMissions({ state: s, boat, player: { mode: 'helm', position: { x: 0, y: 0, z: 0 } }, get: () => null });
  const far = new Set(), seen = []; for (let d = 1; d < 400; d++) { s.g.day = d; for (const b of ['gull', 'home']) for (const j of M.offers(b) || []) if (j.k === 'courier') { seen.push(j); if (FAR_ISLANDS.some((I) => I.id === j.to)) far.add(j.to); } }
  ok('couriers go to every far island of the one sea', !ONE || far.size === FAR_ISLANDS.length, [...far].join());
  const near = new Set(ISLANDS.map((I) => I.id)); ok('a newcomer\'s first couriers stay at the home islands', seen.filter((j) => j.tier === 1).every((j) => near.has(j.to)));
  const per = seen.map((j) => [Math.hypot(j.x, j.z) , j.pay, j.tier]).filter((p) => p[2] === 3); ok('a long run pays for its hours: over 400 coins at the hardest', per.every((p) => p[1] >= 400), `${Math.min(...per.map((p) => p[1]))} to ${Math.max(...per.map((p) => p[1]))}`);
  const j = seen.find((q) => q.tier === 1), m0 = s.g.money; s.g.town.m.act.push(j); M.complete(j.id); const m1 = s.g.money; M.complete(j.id); ok('a job is paid once', m1 === m0 + j.pay && s.g.money === m1, `${m0} ${m1} ${s.g.money}`);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

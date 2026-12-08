// Integration rules in node (agent integrate): the Phase 6 modules joined up. One material store (home.js) seen through
// outposts.mats, and an old save's outpost materials moved into it.
//   node --import ./tests/zone/on-index.mjs tests/integrate/node.mjs      (or plain node: it registers its own hook)
// Prints PASS / FAIL rows and ends with ALL PASS or the number of failures (exit 1).
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const OP = await import('../../outposts.js');
const HM = await import('../../home.js');

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ': ' + extra : ''}`); if (!cond) fails++; };
const mkState = (g = {}) => { const fns = {}; return { g: { day: 1, time: 0, money: 0, bag: [], hold: [], ...g }, paused: false,
  on: (e, f) => (fns[e] = fns[e] || []).push(f), emit: (e, ...a) => (fns[e] || []).forEach((f) => f(...a)), addInteractable: () => () => {},
  addMoney(n) { this.g.money += n; }, save: () => true, hour: () => 12 }; };
// home.js's material store as its API gives it (materials / addMaterial over state.g.home.mat), without three.js
const fakeHome = (S) => { const G = () => (S.g.home = S.g.home && S.g.home.v === 1 ? S.g.home : HM.migrateHome(S.g.home));
  return { materials() { const o = {}; for (const m of HM.MATERIAL_IDS) o[m] = G().mat[m] | 0; return o; },
    addMaterial(id, n) { const h = G(); h.mat[id] = Math.max(0, (h.mat[id] | 0) + Math.round(n)); if (!h.mat[id]) delete h.mat[id]; return h.mat[id] | 0; } }; };
const stubWorld = { groundAt: () => -20 };   // all sea: no site is placed, the store still works
const scene = { add() {}, remove() {} };

// ── 2. one material store ──
{
  ok('outposts materials are home.js materials', Object.values(OP.MAT_HOME).every((m) => HM.MATERIALS[m]) && OP.MATERIALS.wood.price === HM.MATERIALS.timber.price);
  const S = mkState({ outposts: { v: 1, sites: {}, mats: { wood: 7, stone: 3, rope: 0 } }, home: { v: 1, claimed: true, lv: {}, mat: { timber: 10 } } });
  const H = fakeHome(S), O = OP.createOutposts({ scene, world: stubWorld, state: S, player: {}, boat: {}, market: null, camera: null, home: H });
  const m = O.mats.get();
  ok('an old save\'s outpost materials move into home\'s store', m.wood === 17 && m.stone === 3 && H.materials().timber === 17 && S.g.outposts.mats.wood === 0, JSON.stringify({ m, home: S.g.home.mat, op: S.g.outposts.mats }));
  O.mats.add({ wood: 5, rope: 2 });
  ok('outposts.mats.add adds to home', H.materials().timber === 22 && H.materials().rope === 2);
  H.addMaterial('stone', 4);
  ok('home.addMaterial is seen by the outposts', O.mats.get().stone === 7);
  ok('take refuses what is not there and takes nothing', !O.mats.take({ wood: 99, stone: 1 }) && H.materials().stone === 7);
  ok('take takes from home', O.mats.take({ wood: 2, stone: 7 }) && H.materials().timber === 20 && H.materials().stone === 0);
  S.g = { day: 1, money: 0, bag: [], hold: [], outposts: { v: 1, sites: {}, mats: { rope: 3 } }, home: { v: 1, claimed: false, mat: {} } }; S.emit('load');
  ok('a loaded save moves its outpost rope too', H.materials().rope === 3 && S.g.outposts.mats.rope === 0);
  const S2 = mkState(), O2 = OP.createOutposts({ scene, world: stubWorld, state: S2, player: {}, boat: {}, market: null, camera: null });
  O2.mats.add({ wood: 4 }); ok('without home.js the outposts keep their own store', O2.mats.get().wood === 4 && S2.g.outposts.mats.wood === 4);
}

// ── 3. villagers.js against the real home.js ──
{
  const V = await import('../../villagers.js');
  const bad = Object.entries(V.JOB_NEED).filter(([, b]) => !HM.BUILDINGS[b]);
  ok('every job\'s building is a home.js building', !bad.length, JSON.stringify(bad));
  const homeJobs = HM.JOBS.map((J) => J.job.toLowerCase().replace(/[^a-z]+/g, ''));
  const allowedHome = V.ALLOWED_JOBS.filter((j) => homeJobs.includes(j.id));
  ok('the villagers\' jobs that home.js offers need its building', allowedHome.length >= 8 && allowedHome.every((j) => V.JOB_NEED[j.id] === HM.JOBS.find((J) => J.job.toLowerCase().replace(/[^a-z]+/g, '') === j.id).building), allowedHome.map((j) => j.id).join());
  ok('a work spot named for every building a job needs', Object.values(V.JOB_NEED).every((b) => V.WORK_SPOT[b]));
  ok('no stub kinds left (cottage, count)', !/H\.count|'cottage'/.test((await import('node:fs')).readFileSync(new URL('../../villagers.js', import.meta.url), 'utf8')));
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

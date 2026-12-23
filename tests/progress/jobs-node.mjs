// Jobs that lead somewhere new, and what the board pays all the same: node --import ./tests/zone/on-index.mjs tests/progress/jobs-node.mjs
const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : k === Symbol.iterator ? function* () {} : k in t && k !== 'name' ? t[k] : el()), set: () => true, apply: () => el(), construct: () => el() });
const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { createMissions, leadOf } = await import('../../missions.js'), { createGameState } = await import('../../state.js'), { ISLANDS } = await import('../../atlas.js'), { FAR_ISLANDS, ONE } = await import('../../oneworld.js');
globalThis.document ??= el(); globalThis.window ??= { addEventListener() {}, removeEventListener() {}, innerWidth: 1280, innerHeight: 720, matchMedia: () => ({ matches: false, addEventListener() {} }) };
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i !== '' ? '  ' + i : ''}`); if (!c) fails++; };
const all = [...ISLANDS, ...(ONE ? FAR_ISLANDS : [])].map((I) => I.id);
function boards({ explored = '', money = 0, own = ['bait'], up = {}, days = 1500, net = null } = {}) {
  const s = createGameState(); s.newGame(); s.g.town = { m: { v: 1, seed: 7, act: [], rep: 40, done: 0, earned: 0, got: [], tags: {}, hist: [], bucket: false, taken: {} } };
  s.g.explored = explored; s.g.money = money; s.g.tackle = { own, n: {} }; s.g.yard = { ...(s.g.yard || {}), up };
  const M = createMissions({ state: s, net, boat: { position: { x: 0, y: 0, z: 0 }, speed: 0 }, player: { mode: 'helm', position: { x: 0, y: 0, z: 0 } }, get: () => null }), out = [];
  for (let d = 1; d < days; d++) { s.g.day = d; for (const b of ['gull', 'home']) out.push(...(M.offers(b) || [])); }
  return out;
}
const sum = (L) => L.reduce((a, j) => a + j.pay, 0), mean = (L) => sum(L) / L.length, share = (L, f) => L.filter(f).length / L.length;
const been = 'x;i=' + all.filter((i) => i !== 'cays').join('.'), allBeen = 'x;i=' + all.join('.');
const A = boards({ explored: allBeen, own: ['bait', 'spoon', 'popper', 'jig', 'plug'], up: { livewell: 1 } });
const B = boards({ explored: been, money: 5000, own: ['bait', 'spoon', 'jig', 'plug'] });
const cays = (L) => { const c = L.filter((j) => j.k === 'courier'); return share(c, (j) => j.to === 'cays'); };
ok('the island you have not been to comes up about twice as often', cays(B) > 1.35 * cays(A), `${cays(A).toFixed(3)} ${cays(B).toFixed(3)}`);
ok('a lure you do not have and can pay for comes up more', share(B.filter((j) => j.t === 'lure'), (j) => j.how === 'rod:popper') > 1.2 * share(A.filter((j) => j.t === 'lure'), (j) => j.how === 'rod:popper'));
ok('live fish, once a tank can be paid for', share(B, (j) => j.k === 'live') > 1.15 * share(A, (j) => j.k === 'live'));
ok('no money, no leaning towards gear', leadOf({ money: 0, tackle: { own: ['bait'] }, explored: '' }).lures(['popper']).length === 1 && leadOf({ money: 10 }).type({ kind: 'live' }) === 1);
ok('a broken save does not break the board', leadOf({}).type({ kind: 'survey' }) > 1 && leadOf(null).been.has('home'));
ok('a job pays within 5 % of what it paid', Math.abs(mean(B) / mean(A) - 1) < 0.05, `${mean(A).toFixed(0)} ${mean(B).toFixed(0)}`);
ok('every kind of job is still there', new Set(B.map((j) => j.t)).size === new Set(A.map((j) => j.t)).size);
{ const { turns } = await import('../../reward-turns.js'), s = createGameState(); s.newGame();
  const M = createMissions({ state: s, net: null, boat: { position: { x: 0, y: 0, z: 0 }, speed: 0 }, player: { mode: 'helm', position: { x: 0, y: 0, z: 0 } }, get: () => null });
  M.toast('one'); M.toast('two'); const w = turns.waiting; s.newGame(); ok('a job notice still waiting is not shown in the next game', w === 1 && turns.waiting === 0, `${w} ${turns.waiting}`); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

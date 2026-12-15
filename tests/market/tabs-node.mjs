// node --import ./tests/zone/on-index.mjs tests/market/tabs-node.mjs
// The fish market's tab unlock rule (market-tabs-rules.js): a new player sees at most 5 tabs, an advanced save sees all, nothing
// the player owns or has pending is hidden, and a tab that has appeared stays.
import { readFileSync } from 'node:fs';
import { ESSENTIAL, TAB_IDS, STAGE_OF, OWNED, visibleTabs, noteVisit, earned, advanced } from '../../market-tabs-rules.js';
import { createGameState } from '../../state.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
// the order market.js builds them in: its own three, then the modules' in the order index.html registers them
const ALL = ['sell', 'upgrades', 'prices', 'boatstores', 'trade', 'spear', 'lamp-oil', 'salvage', 'charts', 'shore', 'dive', 'camera', 'pet', 'lamps', 'pantry', 'register', 'tackle', 'yard'];
const fresh = () => JSON.parse(JSON.stringify(createGameState().g));
const fx = (f) => JSON.parse(readFileSync(new URL('../saves/fixtures/' + f, import.meta.url), 'utf8'));

ok('there are 18 tabs in all, and the rules know each of them', ALL.length === 18 && ALL.every((id) => TAB_IDS.includes(id)) && TAB_IDS.length === 18);

// ---- a new player
{
  const g = fresh(); noteVisit(g);
  const v = visibleTabs(ALL, g, 'sell').ids;
  ok('a fresh save on its first visit sees at most 5 tabs', v.length <= 5 && v.length >= 3, v.join(', '));
  ok('they are Sell, the shop, the price list and the yard', ['sell', 'upgrades', 'prices', 'tackle', 'yard'].every((id) => v.includes(id)));
  ok('the essential list is the same', ESSENTIAL.length === v.length);
  // visits and catches bring the rest
  const seq = [];
  for (let i = 0; i < 4; i++) { noteVisit(g); seq.push(visibleTabs(ALL, g, 'sell').ids.length); }
  ok('each visit shows no fewer tabs than the last, and by the fifth visit all 18', seq.every((n, i) => i === 0 || n >= seq[i - 1]) && seq[3] === 18, seq.join(' '));
  const h = fresh(); noteVisit(h); h.stats.caught = 6;
  ok('catching fish unlocks the first stage on the first visit', visibleTabs(ALL, h, 'sell').ids.length > 5);
}

// ---- tabs stay once they have appeared
{
  const g = fresh(); noteVisit(g); g.pet = { has: true };
  ok('a pet shows the Ship\'s pet tab', visibleTabs(ALL, g, 'sell').ids.includes('pet'));
  delete g.pet;
  ok('and it stays after the pet is gone', visibleTabs(ALL, g, 'sell').ids.includes('pet'));
  const again = JSON.parse(JSON.stringify(g));
  ok('and it stays through a save and load', visibleTabs(ALL, again, 'sell').ids.includes('pet'));
}

// ---- nothing owned or pending is hidden (one probe per tab, on a fresh first visit)
const probes = {
  boatstores: (g) => { g.dmg = { kits: { patch: 2 } }; },
  trade: (g) => { g.economy = { cargo: { sloop: [[1, 2]] }, booked: [], done: [], keeps: [] }; },
  spear: (g) => { g.upgrades.spear = 1; },
  'lamp-oil': (g) => { g.light = { p: { lens: 1 } }; },
  salvage: (g) => { g.wrecks = { bags: 1, salvage: {} }; },
  charts: (g) => { g.charts = ['north']; },
  shore: (g) => { g.activities = { pots: [{ id: 1 }] }; },
  dive: (g) => { g.upgrades.fins = 1; },
  camera: (g) => { g.wild = { cam: 1 }; },
  pet: (g) => { g.pet = { has: true }; },
  lamps: (g) => { g.lamps = { own: { wide: 1 } }; },
  pantry: (g) => { g.cook = { pantry: { salt: 2 } }; },
  register: (g) => { g.cook = { reg: { pend: [{ id: 'x' }] } }; },
};
ok('every tab that can hold something has a probe', Object.keys(STAGE_OF).every((id) => probes[id]), Object.keys(STAGE_OF).filter((id) => !probes[id]).join(','));
for (const [id, set] of Object.entries(probes)) {
  const g = fresh(); noteVisit(g);
  ok(`${id}: hidden on a fresh first visit`, !visibleTabs(ALL, JSON.parse(JSON.stringify(g)), 'sell').ids.includes(id));
  set(g);
  ok(`${id}: shown once the player owns something in it`, visibleTabs(ALL, g, 'sell').ids.includes(id) && OWNED[id](g));
}
{
  const g = fresh(); noteVisit(g);
  ok('the tab being looked at is never hidden', visibleTabs(ALL, g, 'pet').ids.includes('pet'));
  const d = fresh();
  ok('defaults that modules write on a fresh game are not counted as owning something', ALL.every((id) => ESSENTIAL.includes(id) || !(OWNED[id] && OWNED[id](Object.assign(d, { cook: { v: 1, pantry: {}, dishes: [], goods: {}, orders: { act: [], done: [] }, reg: { n: {}, best: {}, day: {}, pend: [], paid: 0, res: 0, rn: 0 } }, lamps: { v: 1, own: {}, cur: null }, wrecks: { bags: 0, salvage: {} }, spearKit: { tips: { flopper: 1 }, float: 0, pressure: {} }, wild: { cam: 0, ph: {}, paid: 0, rq: { open: [], done: [] } }, light: { p: {}, heard: {} }, dmg: { kits: { patch: 0, sail: 0, rope: 0 } }, economy: { cargo: {}, booked: [], done: [], keeps: [], seen: {} }, charts: [] })))));
}

// ---- advanced saves see everything
{
  const m = fx('midgame.json');
  ok('the mid-game fixture counts as advanced', advanced(m));
  const v = visibleTabs(ALL, m, 'sell').ids;
  ok('and sees all 18 tabs on its first visit after the update', v.length === 18, String(v.length));
  const g = fresh(); g.yard = { tier: 1, owned: [0, 1] };
  ok('a boat above the first tier is advanced', advanced(g));
  const fx2 = fx('fresh.json');
  ok('the fresh fixture is not advanced', !advanced(fx2));
  ok('an old save with no market record is read as a first visit', visibleTabs(ALL, fx2, 'sell').ids.length <= 5);
}

// ---- the real game state keeps the record through save and load
{
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); }, key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
  const S = createGameState(); noteVisit(S.g); S.g.pet = { has: true }; visibleTabs(ALL, S.g, 'sell'); S.save();
  const T = createGameState(); T.load && T.load();
  ok('state.g.market is saved and loaded', !!T.g.market && T.g.market.visits === 1 && T.g.market.seen.pet === 1, JSON.stringify(T.g.market));
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

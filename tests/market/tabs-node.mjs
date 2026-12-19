// node --import ./tests/zone/on-index.mjs tests/market/tabs-node.mjs
// The fish market's tab unlock rule (market-tabs-rules.js): a new player sees at most 5 tabs, an advanced save sees all, nothing
// the player owns or has pending is hidden, and a tab that has appeared stays.
import { readFileSync } from 'node:fs';
import { ESSENTIAL, TAB_IDS, STAGE_OF, OWNED, visibleTabs, noteVisit, earned, advanced, GROUPS, GROUP_TABS, groupOf, grouped } from '../../market-tabs-rules.js';
import { createGameState } from '../../state.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
// the order market.js builds them in: its own four, then the modules' in the order index.html registers them
// (Phase 14 SH-03: 19 since the old Upgrades tab was split into Rod and bag, and Sails and hold)
const ALL = ['sell', 'upgrades', 'prices', 'sailhold', 'boatstores', 'trade', 'spear', 'lamp-oil', 'salvage', 'charts', 'shore', 'dive', 'camera', 'pet', 'lamps', 'pantry', 'register', 'tackle', 'yard'];
const fresh = () => JSON.parse(JSON.stringify(createGameState().g));
const fx = (f) => JSON.parse(readFileSync(new URL('../saves/fixtures/' + f, import.meta.url), 'utf8'));

ok('there are 19 tabs in all, and the rules know each of them', ALL.length === 19 && ALL.every((id) => TAB_IDS.includes(id)) && TAB_IDS.length === 19);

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
  ok('each visit shows no fewer tabs than the last, and by the fifth visit all 19', seq.every((n, i) => i === 0 || n >= seq[i - 1]) && seq[3] === 19, seq.join(' '));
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
  sailhold: (g) => { g.upgrades.hold = 1; },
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
  ok('and sees all 19 tabs on its first visit after the update', v.length === 19, String(v.length));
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

// ---- Phase 14 (SH-03): five groups, none holding more than five tabs, every tab in exactly one
{
  const all = Object.values(GROUP_TABS).flat();
  ok('every tab is in exactly one group', ALL.every((id) => all.filter((x) => x === id).length === 1) && all.length === ALL.length, all.length + ' of ' + ALL.length);
  ok('five groups, at most five tabs in each', GROUPS.length === 5 && GROUPS.every((g) => GROUP_TABS[g].length >= 1 && GROUP_TABS[g].length <= 5));
  ok('Sell is the first group and Sell its first tab', GROUPS[0] === 'sell' && GROUP_TABS.sell[0] === 'sell');
  ok('a tab no group names goes to More', groupOf('a-new-module') === 'more');
  const gr = grouped(ALL);
  ok('grouped() keeps every tab, in group order', gr.map(([g]) => g).join() === GROUPS.join() && gr.flatMap(([, ids]) => ids).length === ALL.length);
  const g = fresh(); noteVisit(g);
  const first = grouped(visibleTabs(ALL, g, 'sell').ids);
  ok('a new player sees three groups: Sell, Fishing and Boat', first.map(([k]) => k).join() === 'sell,fishing,boat', JSON.stringify(first));
  ok('upgrades held: buying a better hold shows Sails and hold', (() => { const h = fresh(); noteVisit(h); h.upgrades.sails = 1; return visibleTabs(ALL, h, 'sell').ids.includes('sailhold'); })());
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

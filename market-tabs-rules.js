// Tidewright: which tabs the fish market shows (market.js). Pure rules, no DOM, so node tests can run them.
//
// A new player's first visit used to show every tab at once (18). Now the market shows the essentials, and the rest appear as
// the player earns them. A tab appears when ANY of these is true, and once it has appeared it stays (state.g.market.seen):
//   - it is an essential tab (ESSENTIAL);
//   - the player owns or has something in progress in it (OWNED: gear bought, a quest started, an order or contract pending);
//   - the player has made enough visits or catches for its stage (STAGE: 1, 2 or 3);
//   - the save is already advanced (ADVANCED: an older save with real progress sees every tab at once).
// Saved in state.g.market = { v: 1, visits, seen: { tabId: 1 } }. A save without it is read as a first visit.
export const ESSENTIAL = ['sell', 'upgrades', 'prices', 'tackle', 'yard'];

/** Stage of each other tab: [visits needed, fish caught needed] (either is enough). */
export const STAGE = {
  1: { visits: 2, caught: 5 },
  2: { visits: 3, caught: 12 },
  3: { visits: 4, caught: 25 },
};
export const STAGE_OF = {
  boatstores: 1, spear: 1, pantry: 1, trade: 1, sailhold: 1,
  charts: 2, dive: 2, shore: 2, camera: 2, register: 2,
  pet: 3, lamps: 3, 'lamp-oil': 3, salvage: 3,
};
export const TAB_IDS = [...ESSENTIAL, ...Object.keys(STAGE_OF)];

// Phase 14 (shops review SH-03): the tabs sit in five groups, a row of groups with the group's own tabs beneath, so no strip holds
// more than five. GROUP_OF names each tab's group and its place in it; a tab this file does not know goes at the end of 'more'.
export const GROUPS = ['sell', 'fishing', 'diving', 'boat', 'more'];
export const GROUP_TABS = {
  sell: ['sell', 'prices', 'register', 'trade', 'salvage'],
  fishing: ['upgrades', 'tackle', 'shore'],
  diving: ['dive', 'spear', 'lamps', 'camera'],
  boat: ['sailhold', 'boatstores', 'charts', 'yard'],
  more: ['pantry', 'pet', 'lamp-oil'],
};
export const GROUP_OF = Object.fromEntries(Object.entries(GROUP_TABS).flatMap(([g, ids]) => ids.map((id) => [id, g])));
export const groupOf = (id) => GROUP_OF[id] || 'more';
/** The visible tab ids sorted into their groups: [[group, [ids in the group's order]], ...], empty groups left out. */
export function grouped(ids) {
  const rank = (id) => { const g = groupOf(id), i = (GROUP_TABS[g] || []).indexOf(id); return i < 0 ? 99 : i; };
  const out = [];
  for (const g of GROUPS) {
    const mine = ids.filter((id) => groupOf(id) === g).sort((a, b) => rank(a) - rank(b) || ids.indexOf(a) - ids.indexOf(b));
    if (mine.length) out.push([g, mine]);
  }
  return out;
}

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
/** True when a saved value holds something: a non-zero number, true, text, or a list or object with something in it. */
export function filled(v) {
  if (v == null || v === false || v === 0 || v === '') return false;
  if (Array.isArray(v)) return v.some(filled);
  if (isObj(v)) return Object.values(v).some(filled);
  return true;
}
const upg = (g, k) => (isObj(g.upgrades) ? +g.upgrades[k] || 0 : 0);

/** What the player owns or has under way in each tab (never hidden once true). */
export const OWNED = {
  boatstores: (g) => filled(g.dmg && g.dmg.kits),
  sailhold: (g) => upg(g, 'sails') > 0 || upg(g, 'hold') > 0,
  trade: (g) => !!g.economy && (filled(g.economy.cargo) || filled(g.economy.booked) || filled(g.economy.done) || filled(g.economy.keeps)),
  spear: (g) => upg(g, 'spear') > 0 || (isObj(g.spearKit) && (filled(g.spearKit.float) || Object.keys(isObj(g.spearKit.tips) ? g.spearKit.tips : {}).some((k) => k !== 'flopper' && g.spearKit.tips[k]))),
  'lamp-oil': (g) => !!g.light && (filled(g.light.p) || filled(g.light.door) || filled(g.light.lit) || filled(g.light.paid) || filled(g.light.seen)),
  salvage: (g) => !!g.wrecks && (filled(g.wrecks.bags) || filled(g.wrecks.salvage)),
  charts: (g) => Array.isArray(g.charts) && g.charts.length > 0,
  shore: (g) => !!g.activities && (filled(g.activities.stats) || filled(g.activities.pots) || filled(g.activities.pocket)),
  dive: (g) => upg(g, 'fins') > 0 || Object.keys(isObj(g.upgrades) ? g.upgrades : {}).some((k) => !['rod', 'spear', 'fins', 'sails', 'hold', 'bag'].includes(k) && upg(g, k) > 0),
  camera: (g) => !!g.wild && !!g.wild.cam,
  pet: (g) => !!g.pet,
  lamps: (g) => !!g.lamps && filled(g.lamps.own),
  pantry: (g) => !!g.cook && (filled(g.cook.pantry) || filled(g.cook.dishes) || filled(g.cook.goods) || filled(g.cook.orders && g.cook.orders.act)),
  register: (g) => !!g.cook && !!g.cook.reg && (filled(g.cook.reg.n) || filled(g.cook.reg.pend) || filled(g.cook.reg.paid)),
};

/** A save that already has real progress: every tab shows at once. */
export function advanced(g) {
  const s = isObj(g.stats) ? g.stats : {}, y = isObj(g.yard) ? g.yard : {};
  const ups = Object.values(isObj(g.upgrades) ? g.upgrades : {}).reduce((a, v) => a + (+v || 0), 0);
  return (+s.caught || 0) >= STAGE[3].caught || (+s.earned || 0) >= 600 || (+y.tier || 0) >= 1 || ups >= 3 || (+g.day || 1) >= 8 || (Array.isArray(y.owned) && y.owned.length > 1);
}

const market = (g) => (isObj(g.market) ? g.market : null);
export const visitsOf = (g) => (market(g) ? Math.max(0, market(g).visits | 0) : 0);
/** Count one visit (the market opening). Creates the record. */
export function noteVisit(g) {
  if (!isObj(g.market)) g.market = { v: 1, visits: 0, seen: {} };
  if (!isObj(g.market.seen)) g.market.seen = {};
  g.market.visits = Math.max(0, g.market.visits | 0) + 1;
  return g.market.visits;
}

/** Does this tab show now (without counting what has appeared before)? */
export function earned(id, g) {
  if (ESSENTIAL.includes(id)) return true;
  if (advanced(g)) return true;
  const own = OWNED[id]; if (own && own(g)) return true;
  const st = STAGE[STAGE_OF[id]];
  if (!st) return true;   // a tab this file does not know (a new module's): never hidden
  const caught = isObj(g.stats) ? +g.stats.caught || 0 : 0;
  return visitsOf(g) >= st.visits || caught >= st.caught;
}

/** The ids to show, in the order given. Tabs that have appeared are remembered in g.market.seen (and stay). `current` is never
 *  hidden. Returns { ids, fresh }: fresh is the ids that appeared just now. */
export function visibleTabs(ids, g, current = '') {
  if (!isObj(g.market)) g.market = { v: 1, visits: 0, seen: {} };
  if (!isObj(g.market.seen)) g.market.seen = {};
  const seen = g.market.seen, out = [], fresh = [];
  for (const id of ids) {
    if (seen[id]) { out.push(id); continue; }
    if (id === current || earned(id, g)) {
      out.push(id);
      if (!ESSENTIAL.includes(id)) { seen[id] = 1; fresh.push(id); }
    }
  }
  return { ids: out, fresh };
}

/** Mark every tab as seen (tests, and anyone who wants them all at once). */
export function unlockAllTabs(g, ids) {
  if (!isObj(g.market)) g.market = { v: 1, visits: 0, seen: {} };
  if (!isObj(g.market.seen)) g.market.seen = {};
  for (const id of ids) g.market.seen[id] = 1;
}

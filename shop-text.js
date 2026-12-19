// Tidewright: the words the shared shop helper (shop-ui.js), the fish market and the bag show. Kept in one file so the wording can be
// read, approved or changed in one place. Data only.
export const SHOP_TEXT = {
  // shop-ui.js: a price you cannot pay yet, and the second press on a big purchase
  needMore: (n) => `You need ${n} more`,
  confirmBuy: (price) => `Confirm: ${price} coins`,
  confirmHint: 'Press again to confirm.',
  sellOneTitle: 'Sells the least fresh one first.',
};

// The fish market (market.js): the five groups of tabs, the panel's title in each, and the names of the market's own tabs.
export const MARKET_TEXT = {
  groups: { sell: 'Sell', fishing: 'Fishing', diving: 'Diving', boat: 'Boat', more: 'More' },
  titles: { sell: 'Fish market', fishing: 'Fishing gear', diving: 'Diving gear', boat: 'For the boat', more: 'Fish market' },
  tabs: { upgrades: 'Rod and bag', sailhold: 'Sails and hold', 'lamp-oil': 'Lighthouse oil' },
  keysHint: '[ and ] change tab',
  // the Sell tab
  findsHead: 'Finds and treasure',
  findsHint: 'Finds and treasure are sold one row at a time, never with the fish.',
  sellAllFish: 'Sell all the fish',
  footer: (n, coins) => `${n} fish, ${coins} coins`,
  confirm: (n, coins) => `Sell ${n} fish for <b>${coins} coins</b>?`,
  keptBack: (n) => `${n} kept back for orders and jobs.`,
  findsKept: 'Finds and treasure are not sold.',
  noFishToSell: 'Every fish here is wanted for an order or a job. Sell them one row at a time if you mean to.',
  sold: (n, what, coins) => `Sold ${n} ${what} for ${coins} coins.`,
  undo: 'Undo',
  undone: (coins) => `Sale undone. The ${coins} coins went back and the catch is where it was.`,
  cannotUndo: 'The sale cannot be undone now: the coins have been spent.',
  wantedOrder: (who) => `Wanted: ${who}'s order`,
  wantedJob: (title) => `Wanted for a job: ${title}`,
  plenty: (pct) => `${pct}% off, the market has plenty`,
  // the Price list
  pricesCaught: (n) => `Fish you have caught (${n})`,
  pricesAll: (n) => `Show all ${n}`,
  pricesMine: 'Show only fish you have caught',
  pricesAllHead: (n) => `All ${n} kinds this market buys`,
  today: (pct) => (pct > 0 ? `Up ${pct}% today` : pct < 0 ? `Down ${-pct}% today` : 'The usual price today'),
  formula: (base, perKg) => `${base} coins plus ${perKg} for each kilogram, before freshness and the day's price`,
};

// The bag (inventory-ui.js)
export const BAG_TEXT = {
  sortBy: 'Sort',
  sorts: { caught: 'Caught', value: 'Value', weight: 'Weight', fresh: 'Freshness', kind: 'Kind' },
  worth: (coins) => `worth about ${coins} coins at the Key today`,
  value: (coins) => `${coins} coins`,
  notBought: 'The Key market does not buy this one.',
  throwAway: 'Throw away',
  throwYes: 'Throw it away',
  throwAsk: (name, coins) => `${name} is worth about ${coins} coins at the market. Throw it away?`,
  thrown: (name) => `${name} thrown away.`,
  group: (name, n, kg, coins) => `${name} x${n} · ${kg} · about ${coins} coins`,
};

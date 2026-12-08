// The price and reward table (agent econ), now APPLIED on wip/econ2: the game's files carry these numbers and econ-test.mjs checks the source
// text of each file against them. BEFORE holds the old numbers so the test can still print the "before" snapshot.
// Each row says the file and what changed; docs/PROGRESSION.md section 5 explains why. The test coins button is out of every number.

/** Changes to numbers that exist today. `file` is where today's value lives. */
export const CHANGES = [
  { id: 'lines',   file: 'shipyard.js:593', now: 'bite floor 220 s per rod-holder line', to: '600 s (the clamp becomes 600 to 900)', why: 'Four lines earned more than hand fishing (40% of income at hour 20). A bite every ten minutes a line, the top of the comment at shipyard.js:592, keeps them a helper, a fifth of income.' },
  { id: 'ranks',   file: 'missions.js:43-48', now: 'reputation ranks at 12, 35, 80', to: 'keep, unless play shows more than 6 reputation an hour', conditional: true, why: 'The simulation (12 reputation per job hour, jobs 25 to 45% of play) reaches Known face at hour 4, Trusted hand at 10 and Friend of the harbour at 20: on the map. The first write-up estimated 12 to 24 an hour, which would put Friend at hour 4 to 7; if a measured play agrees, use 40, 120, 260.' },
  { id: 'rare',    file: 'missions.js:51-55', now: 'rare gifts at 15, 45, 90', to: 'keep with the ranks; if the ranks move to 40, 120, 260 make them 45, 135, 280', conditional: true, why: 'Each gift stays just after its rank.' },
  { id: 'sets',    file: 'journal.js:436-448', now: 'zone sets 150 to 300, seas 200, islands 400, moments 500, whole sea 1,000', to: 'zone sets 500 to 1,200, seas 800, islands 1,000, moments 1,500, whole sea 5,000', why: 'A set should be felt: 20 to 40 minutes of income when it is usually finished.' },
  { id: 'contest', file: 'events.js:251,1052', now: '150 + 4 per kg', to: '500 + 8 per kg', why: 'About half an hour of income at hour 10 to 20.' },
  { id: 'idol',    file: 'catch.js LOOT_PRICES loot-idol', now: 1500, to: 1000, why: 'One find should not pay three hours of early fishing.' },
  { id: 'legend',  file: 'journal.js (new set "Legends")', now: 'none', to: 3000, why: 'The first legend caught is marked. The sale price stays so a legend cannot be farmed.' },
];

/** Sim inputs for the proposal (sim.mjs P argument). Money values are coins. */
export const P = {
  lineBiteS: 600,
  sets: [[4, 'reef', 500], [7, 'flats', 500], [10, 'kelp', 700], [14, 'wreck', 700], [20, 'open', 900], [30, 'deep', 1200], [24, 'every sea', 800], [35, 'every island', 1000], [45, 'moments', 1500], [40, 'legends', 3000]],
  treasure: [{ from: 0, to: 5, total: 300 }, { from: 5, to: 20, total: 6300 }, { from: 20, to: 50, total: 8500 }],   // the idol is 500 less
};

export const PROPOSED = { prices: (today) => ({ ...today, 'loot-idol': { base: 1000, perKg: 0 } }), P, tradePerH: 0 };

/** The numbers before this change, for the "before" snapshot. COOK, WILD and RESCUE are applied over the code's tables by sim.mjs. */
export const BEFORE = {
  lineBiteS: 220,
  sets: [[4, 'reef', 150], [7, 'flats', 150], [10, 'kelp', 200], [14, 'wreck', 200], [20, 'open', 250], [30, 'deep', 300], [24, 'every sea', 200], [35, 'every island', 400], [45, 'moments', 500]],
  treasure: [{ from: 0, to: 5, total: 300 }, { from: 5, to: 20, total: 6800 }, { from: 20, to: 50, total: 8500 }],
  edit: { COOK: (c) => { c.dish.base = { small: 14, medium: 30, large: 55 }; c.preserve.away = 1.3; c.register = { ...c.register, common: 20, uncommon: 45, rare: 140, legendary: 300 }; },
    WILD: (w) => { w.pay.request = { common: 30, uncommon: 50, rare: 90, legendary: 150 }; },
    RESCUE: (r) => { r.reward = { crew: 40, tow: 60, pump: 70, cut: 60, dive: 50 }; } },
};

/** Changes to the Phase 6 modules' own number tables (each at the top of its file). */
export const MODULE_CHANGES = [
  { file: 'cooking.js COOK.preserve.away', now: 1.3, to: 2.0, why: 'COOKING-TRADE.md section 6: preserved goods "sell far better far from where they came from". A carried smoked fish is the reason to sail to Gullhaven or an outpost, and it is the main late-game income the map needs (the fish at the rod is flat at 800 to 900 coins an hour after hour 20).' },
  { file: 'cooking.js COOK.dish.base', now: '14, 30, 55', to: '18, 40, 70', why: 'A medium dish was worth 1.5 times a raw fish at hour 5; with the cook time it was barely worth the stop. 40 makes a cooked meal about 1.75 times the raw fish.' },
  { file: 'cooking.js COOK.register', now: '20, 45, 140, 300', to: '30, 70, 200, 400', why: 'The register only pays for release-only and crater species, a few records an hour at most; it should be felt.' },
  { file: 'wildlife.js WILD.pay.request', now: '30, 50, 90, 150', to: '50, 80, 140, 220', why: 'A request is a 5 to 10 minute task; at 30 coins it paid less than fishing for the same time (about 250 coins at hour 5).' },
  { file: 'rescues.js TUNE.reward', now: 'crew 40, tow 60, pump 70, cut 60, dive 50', to: 'crew 120, tow 200, pump 220, cut 200, dive 160', why: 'A boat in trouble is a 10 to 20 minute detour and at most one in four game days: 30 to 90 minutes of income at the hour needs 120 to 220 coins, not 40 to 70.' },
];

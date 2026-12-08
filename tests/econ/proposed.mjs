// The proposed price and reward table (agent econ). Pure data, so sim.mjs can run with it (--proposed). NOTHING here is applied to the game:
// catch.js, market.js, shipyard.js, state.js, missions.js, journal.js and events.js are shared or other agents' files, and the lead decides.
// Each row says the file and what to change; docs/PROGRESSION.md section 5 explains why. The test coins button is out of every number.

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
  sets: [[4, 'reef', 500], [7, 'flats', 500], [10, 'kelp', 700], [14, 'wreck', 700], [20, 'open', 900], [30, 'deep', 1200], [24, 'every sea', 800], [35, 'every island', 1000], [45, 'moments', 1500]],
  treasure: [{ from: 0, to: 5, total: 600 }, { from: 5, to: 20, total: 6000 }, { from: 20, to: 50, total: 8500 }],
  // income the planned modules must add, coins an hour: [from hour, to hour, rate at from, rate at to]. Trade runs, outposts, research pay and homestead goods (see section 4).
  tradeRamp: [10, 50, 100, 2000],
};

export const PROPOSED = { prices: (today) => ({ ...today, 'loot-idol': { base: 1000, perKg: 0 } }), P, tradePerH: 0 };

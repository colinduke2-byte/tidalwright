// Economy simulation (agent econ). Expected-value model of a typical player: no randomness, so it prints the same numbers every run.
//   node tests/econ/sim.mjs                      the hour 1, 5, 20 and 50 snapshot with today's prices
//   node tests/econ/sim.mjs --proposed           the same with the proposed price table (tests/econ/proposed.mjs)
//   node tests/econ/sim.mjs --zones              coins per hour by zone and gear
//   node tests/econ/sim.mjs --timeline           the purchase log
// The test coins button (index.html "Add 100,000 test coins") is never used here: every number is from the starting 25 coins.
// Every assumption is in the ASSUME table below. Fish value, bite tables, fight times, prices and boat data come from the real modules.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const F = await import('../../fishing.js');
const Y = await import('../../shipyard.js');
const C = await import('../../catch.js');
const SL = await import('../../sealife.js');
const ST = await import('../../state.js');
const R = await import('../../rarity.js');
const { PROPOSED } = await import('./proposed.mjs');

// ---------------------------------------------------------------- assumptions (every one of them an estimate; see docs/PROGRESSION.md)
export const ASSUME = {
  castS: 3, hookS: 4, landS: 3,            // cast, nibble and hook, land
  fightRest: 1.4,                          // the fish's rest phases lengthen the steady pressure time by this factor
  escape: 0.15,                            // share of hooked fish that get away
  sellS: 60,                               // selling at the stall, per visit
  baseSpeed: 3.3,                          // m/s sailing, sloop (70% of the 9.1 knot top speed, polars)
  freshness: 0.93,                         // average freshness at the stall
  activeShare: 0.8,                        // share of an hour at the rod (the rest is walking, menus, looking)
  handling: 0.62,                          // fumbled casts, repositioning, line management: the share of the pure cast-wait-fight cycle a person reaches (E2 gave 60 to 70%)
  skillFrom: 0.5, skillHours: 6,           // a new player works at skillFrom of that and reaches full speed after skillHours of play
  swing: 1,                                // daily price swing averages out
  zoneKm: { reef: 0.3, flats: 1.2, kelp: 1.5, wreck: 2.5, open: 4, deep: 6.2 },    // from the dock, atlas.js
  zoneWater: { reef: 8, flats: 2, kelp: 10, wreck: 25, open: 60, deep: 200 },
  spearFishPerH: 45, spearCoinsPerFish: 14,   // spear on the reef: a guess (E3)
  lineBiteS: 220,                          // rod holders: seconds between bites per line: today's floor, shipyard.js:593 (the proposal says 420)
  jobShare: [0.25, 0.3, 0.4, 0.45],        // share of play hours spent on board jobs, by reputation rank
  jobMult: [1.5, 1.5, 1.9, 2.45],          // pay over the market value of the catch, by rank (missions.js MULT)
  repPerJobHour: 12,                       // reputation points an hour of job play earns (5 jobs, 2 to 7 each)
  // one-time treasure from diving, spread over the hours as the diver gets deeper (docs/PROGRESSION.md E6; a lower bound)
  treasure: [{ from: 0, to: 5, total: 600 }, { from: 5, to: 20, total: 6500 }, { from: 20, to: 50, total: 8500 }],
  // set rewards (journal.js sets), paid once at about these hours
  sets: [[4, 'reef', 150], [7, 'flats', 150], [10, 'kelp', 200], [14, 'wreck', 200], [20, 'open', 250], [30, 'deep', 300], [24, 'every sea', 200], [35, 'every island', 400], [45, 'moments', 500]],
  tradeFromHour: 20, tradePerH: 0,         // trade runs are not in the game yet: 0 today, the proposal sets this
};

// ---------------------------------------------------------------- data from the real modules
const rodSp = F.rodSpecies();
const tierW = R.BITE_W;   // bite multipliers by rarity (rarity.js)
const rarityOf = (sp) => sp.rarity || 'common';
export function priceFor(prices, id, kg) { const p = prices[id] ?? { base: 5, perKg: 1 }; return p.base + p.perKg * kg; }

// The price table the market uses (market.js PRICES): the four Phase 1 species, then catch.js ZONE_PRICES and LOOT_PRICES.
export const TODAY = {
  sardine: { base: 2, perKg: 18 }, clownfish: { base: 7, perKg: 60 }, snapper: { base: 12, perKg: 6.5 }, tuna: { base: 30, perKg: 1.0 },
  ...C.ZONE_PRICES, ...C.LOOT_PRICES,
};

/** Per zone and lure: what a fish is worth, how long a catch takes, from the real bite table and fight formula. */
export function fishStats(kind, lureId, prices, { reel = 1, maxKg = Infinity } = {}) {
  const t = F.biteTable(kind, lureId, ASSUME.zoneWater[kind], { hour: 12 });
  if (!(t.W > 0)) return null;
  const lure = F.TACKLE.find((x) => x.id === lureId) || F.TACKLE[0];
  const sizeK = (lure.size[0] + lure.size[1]) / 2;
  let wSum = 0, value = 0, kg = 0, tire = 0, big = 0;
  for (let i = 0; i < t.ids.length; i++) {
    const sp = rodSp.find((s) => s.id === t.ids[i]); if (!sp) continue;
    const w = t.w[i] * (tierW[rarityOf(sp)] ?? 1);   // rare fish bite less (rarity.js BITE_W)
    if (!(w > 0)) continue;
    const L = (sp.length || 0.4) * sizeK, wt = SL.weightOf(sp, L);
    if (wt > maxKg) continue;
    wSum += w; value += w * priceFor(prices, sp.id, wt); kg += w * wt;
    tire += w * (3 + 90 * Math.pow(F.fightK(wt), 1.8)); if (wt >= 12) big += w;
  }
  if (!(wSum > 0)) return null;
  return { value: value / wSum, kg: kg / wSum, tire: tire / wSum, wait: t.mean, bigShare: big / wSum, W: t.W };
}
/** Seconds for one landed fish at the rod. */
export function catchSeconds(s, reel = 1) {
  const A = ASSUME;
  return (A.castS + s.wait + A.hookS + (s.tire / reel) * A.fightRest + A.landS) / (1 - A.escape);
}

// ---------------------------------------------------------------- the player
const KIT = [   // the typical order of buying, with what each does in the model. price from state.js / shipyard.js; [group, name, price, effect]
];
function buildQueue(P) {
  const U = ST.UPGRADES, up = (k, lv) => ({ name: U[k].levels[lv] + ' (' + k + ')', price: P.base?.[k]?.[lv] ?? U[k].price[lv], fx: { [k]: lv } });
  const Ub = Y.UPGRADES, bu = (k, lv) => ({ name: Ub[k].levels[lv - 1].name, price: P.parts?.[k]?.[lv - 1] ?? Ub[k].levels[lv - 1].price, fx: { part: [k, lv] } });
  const boat = (id) => { const i = Y.TIERS.findIndex((t) => t.id === id); return { name: Y.TIERS[i].name, price: P.boats?.[id] ?? Y.TIERS[i].price, fx: { boat: id } }; };
  const gear = (name, price, fx) => ({ name, price: P.gear?.[name] ?? price, fx });
  return [
    up('bag', 1), up('rod', 1), up('hold', 1), gear('Lures and bait for the open sea', 200, { lures: 1 }),
    up('spear', 1), up('fins', 1), up('sails', 1), gear('Dive light', 250, { dive: 1 }), up('bag', 2),
    gear('Breath training 1', 150, { dive: 1 }), up('rod', 2), gear('Charts, first three', 370, {}),
    bu('rods', 1), up('fins', 2), up('spear', 2), up('sails', 2), gear('Breath training 2', 450, { dive: 1 }),
    bu('keel', 1), bu('rudder', 1), up('hold', 2), boat('cutter'), bu('rods', 2), up('bag', 3), gear('Remaining charts', 720, {}),
    bu('livewell', 1), bu('sonar', 1), bu('copper', 1), up('rod', 3), up('spear', 3), up('fins', 3), up('sails', 3), up('hold', 3),
    gear('Air tank', 2400, { dive: 1 }), bu('winch', 1), bu('lights', 1), bu('platform', 1), bu('keel', 2), bu('icebox', 1), bu('sonar', 2),
    boat('schooner'), bu('rods', 3), bu('copper', 2), bu('winch', 2), bu('rudder', 2), bu('crane', 1), bu('vane', 1), bu('nest', 1),
    boat('smack'), bu('livewell', 2), bu('icebox', 2), bu('lights', 2), bu('keel', 3), bu('rudder', 3), bu('platform', 2), bu('nest', 2), bu('sonar', 3),
    boat('classic'), bu('copper', 3), bu('winch', 3), bu('livewell', 3), bu('icebox', 3), bu('lights', 3), bu('nest', 3), bu('platform', 3), bu('vane', 2),
  ];
}
const ZONES = ['reef', 'flats', 'kelp', 'wreck', 'open', 'deep'];
const BOAT_SPEED = Object.fromEntries(Y.TIERS.map((t) => [t.id, t.stats.speed / 9.1]));
const BOAT_LINEK = Object.fromEntries(Y.TIERS.map((t) => [t.id, t.lineK || 1]));   // the smack's lines bite sooner (shipyard.js)
const BOAT_HOLD = Object.fromEntries(Y.TIERS.map((t) => [t.id, t.holdK]));
const RANKS_TODAY = [0, 12, 35, 80];

/** What the player can do right now: best zone by coins per hour at the rod, with trips to sell. */
const skill = (h) => ASSUME.skillFrom + (1 - ASSUME.skillFrom) * Math.min(1, h / ASSUME.skillHours);
function bestRate(p, prices) {
  const A = ASSUME, reel = ST.UPGRADES && [1, 1.15, 1.3, 1.5][p.base.rod], bag = [6, 9, 12, 16][p.base.bag];
  const holdKg = [120, 250, 500, 1000][p.base.hold] * BOAT_HOLD[p.boat] / BOAT_HOLD.sloop;
  const speed = A.baseSpeed * BOAT_SPEED[p.boat] * [1, 1.07, 1.14, 1.22][p.base.sails] / 1;
  const lure = p.lures ? 'jig' : 'bait';
  const ok = { reef: 1, flats: 1, kelp: 1, wreck: 1, open: p.lures || p.base.rod >= 1 ? 1 : 0, deep: (p.lures && p.boat !== 'sloop' && p.boat !== 'dinghy' && p.boat !== 'skiff') ? 1 : 0 };
  let best = { cph: 0, zone: 'reef', fph: 0 };
  for (const z of ZONES) {
    if (!ok[z]) continue;
    const s = fishStats(z, z === 'open' || z === 'deep' ? (p.lures ? 'jig' : 'bait') : (p.lures && z !== 'flats' ? 'bait' : 'bait'), prices, { reel, maxKg: holdKg / 2 }); if (!s) continue;
    const sec = catchSeconds(s, reel);
    const load = Math.max(1, Math.min(bag + Math.floor((holdKg * 0.8) / Math.max(0.2, s.kg)), 40));   // fish per trip to the dock
    const trip = (2 * A.zoneKm[z] * 1000 / speed + A.sellS) / load;                                        // seconds of travel per fish
    const fph = 3600 * A.activeShare * A.handling * skill(p.h) / (sec + trip);
    const cph = fph * s.value * A.freshness;
    if (cph > best.cph) best = { cph, zone: z, fph, avg: s.value };
  }
  return best;
}
function lineRate(p, prices) {
  const n = [0, 2, 4, 4][p.parts.rods || 0]; if (!n) return 0;
  const s = fishStats('reef', 'plug', prices, { maxKg: [0, 12, 12, 20][p.parts.rods || 0] }) || fishStats('open', 'plug', prices, { maxKg: 12 });
  const open = fishStats('open', 'plug', prices, { maxKg: [0, 12, 12, 20][p.parts.rods || 0] });
  const v = Math.max(s ? s.value : 0, open ? open.value : 0);
  return n * (3600 / ((p.lineBiteS || ASSUME.lineBiteS) * BOAT_LINEK[p.boat])) * v * 0.9 * 0.8;     // 80%: the boat is not always moving at trolling speed
}

export function simulate({ prices = TODAY, P = {}, hours = 50, step = 0.1, log = false, trade = 0 } = {}) {
  const A = ASSUME, queue = buildQueue(P);
  const p = { base: { rod: 0, spear: 0, fins: 0, sails: 0, hold: 0, bag: 0 }, parts: {}, boat: 'sloop', lures: 0, dive: 0, owned: ['sloop'], rep: 0 };
  let money = 25, earned = 0, h = 0, next = 0, spentTotal = 0;
  const src = { fish: 0, lines: 0, jobs: 0, treasure: 0, sets: 0, trade: 0 };
  const purchases = [], snaps = {}, want = [1, 5, 10, 15, 20, 35, 50];
  const setLeft = (P.sets || A.sets).map((x) => ({ at: x[0], coins: x[2], paid: false }));
  let incomeNow = {};
  const rankHit = [];   // the hour each reputation rank (Known face, Trusted hand, Friend of the harbour) was reached
  while (h < hours - 1e-9) {
    p.h = h; p.lineBiteS = P.lineBiteS; const rate = bestRate(p, prices);
    const rank = (P.ranks || RANKS_TODAY).filter((r) => p.rep >= r).length - 1;
    const share = A.jobShare[rank], mult = A.jobMult[rank];
    if (rank > rankHit.length) rankHit.push(Math.round(h * 10) / 10);
    const fishCph = rate.cph;                                         // coins per hour of fishing at the market
    const jobsCph = share * fishCph * (mult - 1) ;                    // the extra a job pays over selling the same fish
    const lines = lineRate(p, prices);
    const tr = P.tradeRamp; const tradeCph = tr && h >= tr[0] ? tr[2] + (tr[3] - tr[2]) * Math.min(1, (h - tr[0]) / (tr[1] - tr[0])) : 0;
    const treasureCph = (P.treasure || A.treasure).reduce((a, t) => a + (h >= t.from && h < t.to ? t.total / (t.to - t.from) : 0), 0);
    const gain = (fishCph + jobsCph + lines + treasureCph + tradeCph) * step;
    src.fish += fishCph * step; src.jobs += jobsCph * step; src.lines += lines * step; src.treasure += treasureCph * step; src.trade += tradeCph * step;
    money += gain; earned += gain; p.rep += share * A.repPerJobHour * step;
    for (const s of setLeft) if (!s.paid && h >= s.at) { s.paid = true; money += s.coins; earned += s.coins; src.sets += s.coins; }
    incomeNow = { zone: rate.zone, fph: rate.fph, fishCph, jobsCph, lines, treasureCph, tradeCph, total: fishCph + jobsCph + lines + treasureCph + tradeCph };
    h = Math.round((h + step) * 1e6) / 1e6;
    while (next < queue.length && money >= queue[next].price) {
      const q = queue[next++]; money -= q.price; spentTotal += q.price;
      const fx = q.fx;
      for (const k of Object.keys(ST.UPGRADES)) if (fx[k] != null) p.base[k] = Math.max(p.base[k], fx[k]);
      if (fx.part) p.parts[fx.part[0]] = Math.max(p.parts[fx.part[0]] || 0, fx.part[1]);
      if (fx.boat) { p.boat = fx.boat; p.owned.push(fx.boat); }
      if (fx.lures) p.lures = 1; if (fx.dive) p.dive += fx.dive;
      purchases.push({ h, name: q.name, price: q.price });
    }
    for (const w of want) if (!snaps[w] && h >= w - 1e-9) snaps[w] = { hour: w, money: Math.round(money), earned: Math.round(earned), spent: Math.round(spentTotal), boat: p.boat, base: { ...p.base }, parts: { ...p.parts }, rank, rep: Math.round(p.rep),
      zone: incomeNow.zone, fishPerHour: Math.round(incomeNow.fph), coinsPerHour: Math.round(incomeNow.total), by: { fish: Math.round(incomeNow.fishCph), jobs: Math.round(incomeNow.jobsCph), lines: Math.round(incomeNow.lines), treasure: Math.round(incomeNow.treasureCph), trade: Math.round(incomeNow.tradeCph) },
      next: queue[next] ? `${queue[next].name} ${queue[next].price}` : 'none left', bought: purchases.length };
  }
  return { snaps, purchases, src, queue, rankHit };
}

// ---------------------------------------------------------------- report
const fmt = (n) => Math.round(n).toLocaleString('en-US');
export function printSnapshot(res, title) {
  console.log(`\n== ${title} ==`);
  for (const w of [1, 5, 20, 50]) {
    const s = res.snaps[w];
    console.log(`hour ${String(w).padStart(2)}  earned ${fmt(s.earned).padStart(7)}  spent ${fmt(s.spent).padStart(7)}  money ${fmt(s.money).padStart(6)}  ${String(s.coinsPerHour).padStart(5)} coins/h (fish ${s.by.fish}, jobs ${s.by.jobs}, lines ${s.by.lines}, treasure ${s.by.treasure}${s.by.trade ? ', trade ' + s.by.trade : ''})  zone ${s.zone} ${s.fishPerHour} fish/h  boat ${s.boat}  rep ${s.rep}  ${s.bought} bought  next: ${s.next}`);
  }
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (a) => process.argv.includes(a);
  if (arg('--zones')) {
    for (const [tag, lure] of [['bait', 'bait'], ['jig', 'jig'], ['plug (troll)', 'plug']]) {
      console.log(`\nzone, ${tag}: value per fish, kg, seconds per fish, fish/h at the rod (dock trips excluded), coins/h`);
      for (const z of ZONES) { const s = fishStats(z, lure, TODAY, {}); if (!s) { console.log(z.padEnd(6), 'nothing bites'); continue; } const sec = catchSeconds(s); console.log(z.padEnd(6), s.value.toFixed(1).padStart(6), s.kg.toFixed(1).padStart(6), Math.round(sec).toString().padStart(4), Math.round(3600 * ASSUME.activeShare / sec).toString().padStart(4), Math.round(3600 * ASSUME.activeShare / sec * s.value * ASSUME.freshness).toString().padStart(6)); }
    }
  }
  const useProp = arg('--proposed');
  const res = simulate(useProp ? { prices: PROPOSED.prices(TODAY), P: PROPOSED.P, trade: PROPOSED.tradePerH } : {});
  printSnapshot(res, useProp ? 'proposed prices' : "today's prices");
  if (arg('--timeline')) for (const q of res.purchases) console.log(`  hour ${q.h.toFixed(1).padStart(5)}  ${q.name}  ${fmt(q.price)}`);
}

// Economy simulation (agent econ). Expected-value model of a typical player: no randomness, so it prints the same numbers every run.
//   node tests/econ/sim.mjs                      the hour 1, 5, 20 and 50 snapshot with today's prices
//   node tests/econ/sim.mjs --proposed           the same with the proposed price table (tests/econ/proposed.mjs)
//   node tests/econ/sim.mjs --zones              coins per hour by zone and gear
//   node tests/econ/sim.mjs --timeline           the purchase log
//   node tests/econ/sim.mjs --ladder             also buys the side boats a typical player owns (skiff, lugger, trading junk): the whole ladder of docs/LINEUP.md
//   node tests/econ/sim.mjs --no-pots            without the activities.js crab and lobster pots (MODULES.potsOn)
// The test coins button (index.html "Add 100,000 test coins") is never used here: every number is from the starting 25 coins.
// Every assumption is in the ASSUME table below. Fish value, bite tables, fight times, prices and boat data come from the real modules.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const F = await import('../../fishing.js');
const FT = await import('../../fight.js');   // Phase 6 fight model: seconds to tire = (tireBase + tireK * k^tirePow) * the species' stamina (profileOf)
const Y = await import('../../shipyard.js');
const C = await import('../../catch.js');
const SL = await import('../../sealife.js');
const ST = await import('../../state.js');
const R = await import('../../rarity.js');
const { PROPOSED } = await import('./proposed.mjs');
// Phase 6 modules: their real number tables (home.js, cooking.js, wildlife.js, rescues.js, outposts.js)
const HM = await import('../../home.js');
const CK = await import('../../cooking.js');
const WL = await import('../../wildlife.js');
const RS = await import('../../rescues.js');
const OP = await import('../../outposts.js');
const AC = await import('../../activities.js');
const FLYR = await import('../../fly-rules.js');   // fly fishing on the flats (fly.js): FLY.econ, flyIncome
const SK = await import('../../skills.js');   // char: the fishing skill's strike window (SKILL_TABLE)
const matCoins = (m) => Object.entries(m || {}).reduce((a, [k, n]) => a + (HM.MATERIALS[k] && HM.MATERIALS[k].price ? HM.MATERIALS[k].price * n : 0), 0);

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
  strikeMiss: 0.1,                         // share of bites a new hand strikes too late (part of the handling loss); skills.js widens the window, so fewer are missed
  swing: 1,                                // daily price swing averages out
  zoneKm: { reef: 0.3, flats: 1.2, kelp: 1.5, wreck: 2.5, open: 4, deep: 6.2 },    // from the dock, atlas.js
  zoneWater: { reef: 8, flats: 2, kelp: 10, wreck: 25, open: 60, deep: 200 },
  spearFishPerH: 45, spearCoinsPerFish: 14,   // spear on the reef: a guess (E3)
  lineBiteS: 600,                          // rod holders: seconds between bites per line. The game clamps a line's wait to 600 to 900 s (shipyard.js, the * 24, 600, 900 clamp)
                                           // and the trolling bite table's mean times 24 is under 600 in every zone, so a line bites every 600 s on average
  jobShare: [0.25, 0.3, 0.4, 0.45],        // share of play hours spent on board jobs, by reputation rank
  jobMult: [1.5, 1.5, 1.9, 2.45],          // pay over the market value of the catch, by rank (missions.js MULT)
  repPerJobHour: 12,                       // reputation points an hour of job play earns (5 jobs, 2 to 7 each)
  // one-time treasure from diving, spread over the hours as the diver gets deeper (docs/PROGRESSION.md E6; a lower bound)
  treasure: [{ from: 0, to: 5, total: 300 }, { from: 5, to: 20, total: 6300 }, { from: 20, to: 50, total: 8500 }],   // the ember idol is 1,000 (catch.js)
  // set rewards (journal.js sets), paid once at about these hours: the game's numbers (journal.js), as proposed.mjs P applied them
  sets: [[4, 'reef', 500], [7, 'flats', 500], [10, 'kelp', 700], [14, 'wreck', 700], [20, 'open', 900], [30, 'deep', 1200], [24, 'every sea', 800], [35, 'every island', 1000], [45, 'moments', 1500], [40, 'legends', 3000]],
  tradeFromHour: 20, tradePerH: 0,         // trade runs are not in the game yet: 0 today, the proposal sets this
};

// ---------------------------------------------------------------- data from the real modules
const rodSp = F.rodSpecies();
const tierW = R.BITE_W;   // bite multipliers by rarity (rarity.js)
const rarityOf = (sp) => sp.rarity || 'common';
export function priceFor(prices, id, kg) { const p = prices[id] ?? { base: 5, perKg: 1 }; return p.base + p.perKg * kg; }

// The price table the market uses (market.js PRICES): the four Phase 1 species, then catch.js ZONE_PRICES and LOOT_PRICES.
export const TODAY = {
  sardine: { base: 2, perKg: 18 }, clownfish: { base: 7, perKg: 60 }, snapper: { base: 12, perKg: 6.5 }, tuna: { base: 35, perKg: 1.5 },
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
    if (wt > maxKg || !FT.canBag(sp)) continue;   // release-only fish are not sold
    wSum += w; value += w * priceFor(prices, sp.id, wt); kg += w * wt;
    tire += w * (FT.TUNE.tireBase + FT.TUNE.tireK * Math.pow(FT.fightK(wt), FT.TUNE.tirePow)) * (FT.profileOf(sp).stam || 1); if (wt >= 12) big += w;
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
/** What the Phase 6 modules pay and cost, from their own tables. Every share is an assumption (ASSUME.modules). */
export const MODULES = {
  dishShareMax: 0.45, dishFrom: 2, dishRamp: 30,       // share of the catch cooked into dishes: none before hour 2, 45% from hour 32
  smokeShareMax: 0.45, smokeFrom: 6, smokeRamp: 44,    // share smoked and carried to the quay market (needs the smokehouse), from hour 6, full at hour 50
  supply: 0.85,                                        // average supply factor of the quay market (cooking.js COOK.supply)
  regNew: 0.6, regDecay: 25, regRepeat: 1,             // catch register (release-only and crater species only): new records an hour (falling), repeat records an hour
  requestsPerH: 1.5, photosPerH: 8,                    // Dr Quayle's requests done and first pictures taken an hour, once the camera is bought
  rescueAvailability: 0.75,                            // share of rescue boats the player reaches
  orderShare: 0.1,                                     // share of the catch sold to poster orders at COOK.order.mult
  // Pots (activities.js, TUNE potPerDay 0.8, potDaysCap 2, potPrice 60): set by the home dock and hauled on each trip in to sell, at most
  // once an hour each (three game days, so the catch is at its cap), from a quarter hour in; the start pot plus three bought. A guess.
  // Pots are on: they are part of the game. --no-pots leaves them out to compare.
  potsOn: !process.argv.includes('--no-pots'), potHaulsPerH: 1, potFrom: 0.25,
  potZones: ['flats', 'reef'],                         // pots go down near home: seagrass flats and reef rock
};
// Coins in one haul at the cap, from the real rollPot over 400 fixed pots per zone (no randomness: same numbers every run)
function potHaulCoins(prices) {
  let coins = 0, n = 0;
  for (const z of MODULES.potZones) for (let id = 1; id <= 400; id++) {
    for (const c of AC.rollPot({ id, setAbs: id * 977, zone: z, depth: z === 'flats' ? 3 : 8 }, AC.TUNE.potDaysCap)) coins += priceFor(prices, c.speciesId, c.weight);
    n++;
  }
  return coins / n;
}
const POT_HAUL = potHaulCoins(TODAY);   // about 25 coins at the cap (flats and reef)
function moduleIncome(p, avgFish, fishCph, h, P) {
  const M = MODULES, C = (P.COOK || CK.COOK), W = (P.WILD || WL.WILD), T = (P.RESCUE || RS.TUNE);
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const sd = M.dishShareMax * clamp01((h - M.dishFrom) / M.dishRamp);
  const ss = p.smoke ? M.smokeShareMax * clamp01((h - M.smokeFrom) / M.smokeRamp) : 0;
  const v = Math.max(1, avgFish);
  const mDish = ((C.dish.base.medium + C.dish.fishK * v) * 0.9 * C.taste.gull.dish) / v;      // a medium dish at cooking quality 0.9
  const mSmoke = C.preserve.smoke.mult * C.preserve.away * 1.05;
  const cooked = fishCph * (sd * (mDish - 1) + ss * (mSmoke - 1) + M.orderShare * (C.order.mult - 1)) * M.supply;
  const rg = C.register, avgReg = 0.6 * rg.common + 0.3 * rg.uncommon + 0.1 * rg.rare;     // a first record, by the rarity mix of what is met
  const reg = (M.regNew * Math.exp(-h / M.regDecay) + 0.3) * avgReg + M.regRepeat * rg.repeat * avgReg;
  const rewards = Object.values(T.reward || RS.TUNE.reward); const avgR = rewards.reduce((a, b) => a + b, 0) / rewards.length;
  const rescue = h < 2 ? 0 : avgR / (4 * (20 / 60)) * M.rescueAvailability;                                    // one boat in trouble every four game days at most
  const rq = W.pay.request, avgReq = 0.6 * rq.common + 0.3 * rq.uncommon + 0.1 * rq.rare, rm = W.pay.rarityMult;
  const avgFirst = W.pay.first[3] * (0.6 * rm.common + 0.3 * rm.uncommon + 0.1 * rm.rare);
  const wild = p.camera ? M.requestsPerH * avgReq + M.photosPerH * avgFirst * Math.exp(-h / 40) : 0;
  const pots = !M.potsOn || h < M.potFrom ? 0 : (p.pots || AC.TUNE.potStart) * Math.min(M.potHaulsPerH, p.tripsPerH || 0) * POT_HAUL * ASSUME.freshness;
  return { cooked, reg, rescue, wild, pots, total: cooked + reg + rescue + wild + pots };
}
function buildQueue(P) {
  const U = ST.UPGRADES, up = (k, lv) => ({ name: U[k].levels[lv] + ' (' + k + ')', price: P.base?.[k]?.[lv] ?? U[k].price[lv], fx: { [k]: lv } });
  const Ub = Y.UPGRADES, bu = (k, lv) => ({ name: Ub[k].levels[lv - 1].name, price: P.parts?.[k]?.[lv - 1] ?? Ub[k].levels[lv - 1].price, fx: { part: [k, lv] } });
  const boat = (id) => { const i = Y.TIERS.findIndex((t) => t.id === id); return { name: Y.TIERS[i].name, price: P.boats?.[id] ?? Y.TIERS[i].price, fx: { boat: id } }; };
  // a side boat is bought for its own job (fishing the flats, diving, co-op, cargo, voyages): she is owned but the player's income keeps coming from the main boat (docs/LINEUP.md 3.2)
  const side = (id) => (process.argv.includes('--ladder') ? [(({ ...b }) => ({ ...b, fx: { owned: id } }))(boat(id))] : []);
  const home = (id, lv, fx = {}) => { const L = HM.BUILDINGS[id].levels[lv - 1]; return { name: 'Home: ' + L.name, price: P.home?.[id]?.[lv - 1] ?? L.coins + matCoins(L.mats), fx }; };
  const gear = (name, price, fx) => ({ name, price: P.gear?.[name] ?? price, fx });
  const pot = (n) => (MODULES.potsOn ? Array.from({ length: n }, () => gear('Crab pot', AC.TUNE.potPrice, { pots: 1 })) : []);   // activities.js pots
  return [
    up('bag', 1), up('rod', 1), up('hold', 1), gear('Lures and bait for the open sea', 200, { lures: 1 }),
    up('spear', 1), up('fins', 1), up('sails', 1), gear('Dive light', 250, { dive: 1 }), up('bag', 2),
    gear('Breath training 1', 150, { dive: 1 }), ...pot(1), up('rod', 2), gear('Charts, first three', 370, {}), ...side('skiff'),
    home('house', 1), bu('rods', 1), home('smokehouse', 1, { smoke: 1 }), up('fins', 2), up('spear', 2), up('sails', 2), gear('Breath training 2', 450, { dive: 1 }),
    bu('keel', 1), bu('rudder', 1), ...pot(2), up('hold', 2), gear('Box camera', 300, { camera: 1 }), boat('cutter'), ...side('lugger'),
    gear('Fly rod, line and two packs of flies', FLYR.FLY.kit.rod + FLYR.FLY.kit.line + 2 * FLYR.FLY.kit.flyPrice, { fly: 1 }), home('docks', 1), home('garden', 1), home('workshop', 1), bu('rods', 2), up('bag', 3), gear('Remaining charts', 720, {}),
    bu('livewell', 1), bu('sonar', 1), bu('copper', 1), up('rod', 3), up('spear', 3), up('fins', 3), up('sails', 3), up('hold', 3),
    gear('Air tank', 2400, { dive: 1 }), home('trophy', 1), home('lookout', 1), home('house', 2), bu('winch', 1), bu('lights', 1), bu('platform', 1), bu('keel', 2), bu('icebox', 1), bu('sonar', 2),
    boat('schooner'), home('smokehouse', 2), home('boatshed', 1), home('aquarium', 1), bu('rods', 3), bu('copper', 2), bu('winch', 2), bu('rudder', 2), bu('crane', 1), bu('vane', 1), bu('nest', 1),
    boat('smack'), ...side('junk'), home('docks', 2), home('workshop', 2), boat('classic'), bu('livewell', 2), bu('icebox', 2), bu('lights', 2), bu('keel', 3), bu('rudder', 3), bu('platform', 2), bu('nest', 2), bu('sonar', 3),
    home('house', 3), home('boatshed', 2), bu('copper', 3), bu('winch', 3), bu('livewell', 3), bu('icebox', 3), bu('lights', 3), bu('nest', 3), bu('platform', 3), bu('vane', 2),
  ];
}
const ZONES = ['reef', 'flats', 'kelp', 'wreck', 'open', 'deep'];
const BOAT_SPEED = Object.fromEntries(Y.TIERS.map((t) => [t.id, t.stats.speed / 9.1]));
const BOAT_LINEK = Object.fromEntries(Y.TIERS.map((t) => [t.id, t.lineK || 1]));   // the smack's lines bite sooner (shipyard.js)
const BOAT_HOLD = Object.fromEntries(Y.TIERS.map((t) => [t.id, t.holdK]));
const RANKS_TODAY = [0, 12, 35, 80];

/** What the player can do right now: best zone by coins per hour at the rod, with trips to sell. */
const skill = (h) => ASSUME.skillFrom + (1 - ASSUME.skillFrom) * Math.min(1, h / ASSUME.skillHours);
// The fishing skill (skills.js): practice is the time at the rod; the strike window grows by up to SKILL_TABLE.effect.fishing.strike,
// and the late strikes it saves come back as fish (missed share strikeMiss / window). About 1.4% more fish at full skill.
export const strikeGain = (h) => { const p = Math.min(1, h * ASSUME.activeShare / SK.SKILL_TABLE.hours), w = 1 + SK.SKILL_TABLE.effect.fishing.strike * p; return (1 - ASSUME.strikeMiss / w) / (1 - ASSUME.strikeMiss); };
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
    const fph = 3600 * A.activeShare * A.handling * skill(p.h) * strikeGain(p.h) / (sec + trip);
    const cph = fph * s.value * A.freshness;
    if (cph > best.cph) best = { cph, zone: z, fph, avg: s.value, tripsPerH: fph / load };
  }
  // fly fishing on the flats (fly.js): sight fishing at FLY.econ's pace; food fish sold, tarpon and release-only fish pay a register record
  if (p.fly) {
    const f = flyRate(prices), k = A.activeShare * A.handling * skill(p.h), cph = f.coinsPerH * k * A.freshness;
    if (cph > best.cph) best = { cph, zone: 'flats (fly)', fph: f.fishPerH * k, avg: f.value, tripsPerH: f.fishPerH * k / bag };
  }
  return best;
}
/** Coins an hour with the fly rod (fly-rules.js flyIncome): a typical fish of each flats species at the market price, register pay at the
 *  repeat rate (the first records are counted in moduleIncome's register share). */
export function flyRate(prices) {
  const rg = CK.COOK.register;
  const val = (id) => { const sp = SL.ALL_SPECIES.find((s) => s.id === id); return sp ? priceFor(prices, id, SL.weightOf(sp, sp.length)) : 0; };
  const reg = (id) => { const sp = SL.ALL_SPECIES.find((s) => s.id === id); return sp && CK.onRegister(id) ? (rg[sp.rarity || 'common'] ?? rg.common) * rg.repeat : 0; };
  const r = FLYR.flyIncome(val, reg, 12);
  let W = 0, v = 0; for (const id of FLYR.FLY_SPECIES) { const w = FLYR.showWeight(id, 12, false); W += w; v += w * val(id); }
  return { ...r, value: W > 0 ? v / W : 0 };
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
    p.tripsPerH = rate.tripsPerH;
    const tr = P.tradeRamp; const mod = P.noModules ? { total: 0 } : moduleIncome(p, rate.avg || 0, fishCph, h, P); const tradeCph = mod.total + (tr && h >= tr[0] ? tr[2] + (tr[3] - tr[2]) * Math.min(1, (h - tr[0]) / (tr[1] - tr[0])) : 0);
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
      if (fx.owned) p.owned.push(fx.owned);
      if (fx.smoke) p.smoke = 1; if (fx.camera) p.camera = 1;
      if (fx.lures) p.lures = 1; if (fx.dive) p.dive += fx.dive; if (fx.fly) p.fly = 1;
      if (fx.pots) p.pots = Math.min(AC.TUNE.potMax, (p.pots || AC.TUNE.potStart) + fx.pots);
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

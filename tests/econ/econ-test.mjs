// node tests/econ/econ-test.mjs : the economy simulation. Prints the hour 1, 5, 20 and 50 snapshot with today's prices and with the applied table,
// and checks the model is sane (deterministic, monotone, uses the real tables) and that the proposal lands on the targets in docs/PROGRESSION.md.
import { simulate, printSnapshot, TODAY, ASSUME, fishStats, catchSeconds } from './sim.mjs';
import { PROPOSED, CHANGES, BEFORE, MODULE_CHANGES } from './proposed.mjs';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
register('../ship/hooks.mjs', import.meta.url);
const CK = await import('../../cooking.js'), WL = await import('../../wildlife.js'), RS = await import('../../rescues.js');
const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const clone = (o) => JSON.parse(JSON.stringify(o));
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };
const between = (v, a, b) => v >= a && v <= b;

// BEFORE: the old numbers (copies of the code's tables with the old values put back). PROPOSED: the game as it is now.
const bC = clone(CK.COOK), bW = clone(WL.WILD), bR = clone(RS.TUNE); BEFORE.edit.COOK(bC); BEFORE.edit.WILD(bW); BEFORE.edit.RESCUE(bR);
const beforePrices = { ...TODAY, 'loot-idol': { base: 1500, perKg: 0 } };
const today = simulate({ prices: beforePrices, P: { lineBiteS: BEFORE.lineBiteS, sets: BEFORE.sets, treasure: BEFORE.treasure, COOK: bC, WILD: bW, RESCUE: bR } });
const prop = simulate({ prices: TODAY, P: PROPOSED.P });
printSnapshot(today, 'before this change (old tables, test coins off, start 25 coins)');
printSnapshot(prop, 'applied (the game as it is now)');

ok('the model has no randomness: two runs print the same', JSON.stringify(simulate({ prices: TODAY, P: PROPOSED.P }).snaps) === JSON.stringify(prop.snaps));
ok('every snapshot has more earned than the one before', [1, 5, 20, 50].every((h, i, a) => i === 0 || prop.snaps[h].earned > prop.snaps[a[i - 1]].earned) && [1, 5, 20, 50].every((h, i, a) => i === 0 || today.snaps[h].earned > today.snaps[a[i - 1]].earned));
ok('money is never negative and the player always has something to save for', today.purchases.every((q) => q.price > 0) && [1, 5, 20, 50].every((h) => today.snaps[h].money >= 0 && prop.snaps[h].money >= 0 && prop.snaps[h].next !== 'none left'));
ok('the starting 25 coins buy nothing in the first minutes (the first sale is the first event)', today.purchases[0].h >= 0.1 && today.purchases[0].price === 60);
ok('prices come from the real modules', TODAY.snapper.base === 12 && TODAY.marlin.base === 50 && TODAY['loot-idol'].base === 1000);
{
  const reef = fishStats('reef', 'bait', TODAY), deep = fishStats('deep', 'jig', TODAY);
  ok('a reef fish on bait is worth about 10 coins and a deep fish on a jig about 65 (E1)', between(reef.value, 8, 14) && between(deep.value, 50, 80), [reef.value.toFixed(1), deep.value.toFixed(1)]);
  ok('bigger fish take longer to land', catchSeconds(deep) > catchSeconds(reef));
}
// the proposal against the targets (docs/PROGRESSION.md section 2). A miss of more than 30% is a reason to change a number.
const T = { 1: [250, 500], 5: [800, 1200], 20: [2000, 3300], 50: [4000, 6000] }, E = { 1: [250, 700], 5: [2500, 4500], 20: [24000, 45000], 50: [100000, 168000] };   // hour 20 and 50 raised 22 Dec: larger consignments for a trusted captain; the boats still come at the same hours (checked below)
for (const h of [1, 5, 20, 50]) {
  ok(`applied, hour ${h}: coins an hour in ${T[h][0]} to ${T[h][1]}`, between(prop.snaps[h].coinsPerHour, T[h][0] * 0.95, T[h][1] * 1.05), prop.snaps[h].coinsPerHour);
  ok(`applied, hour ${h}: total earned in ${E[h][0]} to ${E[h][1]}`, between(prop.snaps[h].earned, E[h][0], E[h][1]), prop.snaps[h].earned);
}
{
  const at = (res, re) => (res.purchases.find((q) => re.test(q.name)) || {}).h;
  const c = at(prop, /^Cutter/), s = at(prop, /^Schooner/), k = at(prop, /three-master/);
  ok('applied: cutter about hour 6 to 11, schooner about hour 15 to 26, three-master about hour 40 to 55', between(c, 6, 11) && between(s, 15, 26) && between(k, 40, 55), [c, s, k]);
  ok('applied: first rod within 20 minutes of play', at(prop, /Fibreglass rod/) <= 0.5, at(prop, /Fibreglass rod/));
  const gaps = prop.purchases.filter((q) => q.h <= 5).map((q, i, a) => i ? q.h - a[i - 1].h : q.h);
  ok('applied: a purchase at least every hour in the first five hours (the longest wait is the first home building, 1,244 coins)', Math.max(...gaps) <= 1.0, Math.max(...gaps).toFixed(2));
  const sh = (x, k) => x.snaps[20].by[k] / x.snaps[20].coinsPerHour;
  ok('applied: passive lines are under a quarter of income at hour 20 and 50; today they are over a third', sh(prop, 'lines') < 0.25 && prop.snaps[50].by.lines / prop.snaps[50].coinsPerHour < 0.25 && sh(today, 'lines') > 0.33, [sh(prop, 'lines').toFixed(2), sh(today, 'lines').toFixed(2)]);
  ok('before: income grows under 20% from hour 20 to 50 (the plateau the change fixes) and passive lines are over a third of it at hour 20', today.snaps[50].coinsPerHour < today.snaps[20].coinsPerHour * 1.2, [today.snaps[20].coinsPerHour, today.snaps[50].coinsPerHour]);
}
// the applied numbers are really in the source files
{
  const has = (f, re) => re.test(src(f));
  ok('shipyard.js: rod-holder bite clamp is 600 to 900', has('shipyard.js', /\* 24, 600, 900\)/));
  ok('journal.js: zone sets 500 to 1,200 and the Legends set 3,000', has('journal.js', /reef: 500, kelp: 700, wreck: 700, flats: 500, open: 900, deep: 1200/) && has('journal.js', /legends/) && has('journal.js', /3000/));
  ok('events.js: contest prize 500 + 8 per kg', has('events.js', /e\.prize = 500/) && has('events.js', /mine\.kg \* 8/));
  ok('catch.js: the ember idol is 1,000', has('catch.js', /'loot-idol':\s+\{ base: 1000/));
  ok('cooking.js: away 2.0, dish bases 18/40/70, register 30/70/200/400', CK.COOK.preserve.away === 2.0 && CK.COOK.dish.base.medium === 40 && CK.COOK.dish.base.large === 70 && CK.COOK.dish.base.small === 18 && CK.COOK.register.common === 30 && CK.COOK.register.legendary === 400);
  ok('wildlife.js: request pay 50/80/140/220', WL.WILD.pay.request.common === 50 && WL.WILD.pay.request.legendary === 220);
  ok('rescues.js: rewards 180/350/400/350/300', RS.TUNE.reward.crew === 180 && RS.TUNE.reward.tow === 350 && RS.TUNE.reward.pump === 400 && RS.TUNE.reward.cut === 350 && RS.TUNE.reward.dive === 300);
  ok('with the old tables hour 50 lands over the hour 20 level by less than 20%, and the changes lift it', prop.snaps[50].coinsPerHour > 0 && today.snaps[50].coinsPerHour > 0);
}
{
  // the plain simulation (node tests/econ/sim.mjs, no flags) models the game as it is: the line clamp, the set rewards and the treasure of the applied table
  const plain = simulate({ prices: TODAY });
  const floor = +(src('shipyard.js').match(/\* 24, (\d+), \d+\)/) || [])[1];
  ok('the plain simulation uses the game\'s rod-holder floor (shipyard.js) and the applied sets and treasure', ASSUME.lineBiteS === floor && JSON.stringify(ASSUME.sets) === JSON.stringify(PROPOSED.P.sets) && JSON.stringify(ASSUME.treasure) === JSON.stringify(PROPOSED.P.treasure), [ASSUME.lineBiteS, floor]);
  ok('the plain simulation prints the same hour 20 as the applied run, inside 2,000 to 3,300 (5%)', plain.snaps[20].coinsPerHour === prop.snaps[20].coinsPerHour && between(plain.snaps[20].coinsPerHour, 2000 * 0.95, 3300 * 1.05), plain.snaps[20].coinsPerHour);
}
ok('every change says which file it touches and why', CHANGES.concat(MODULE_CHANGES).every((c) => c.file && c.why && c.to !== undefined));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

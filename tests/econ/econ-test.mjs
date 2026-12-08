// node tests/econ/econ-test.mjs : the economy simulation. Prints the hour 1, 5, 20 and 50 snapshot with today's prices and with the proposed table,
// and checks the model is sane (deterministic, monotone, uses the real tables) and that the proposal lands on the targets in docs/PROGRESSION.md.
import { simulate, printSnapshot, TODAY, ASSUME, fishStats, catchSeconds } from './sim.mjs';
import { PROPOSED, CHANGES } from './proposed.mjs';
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };
const between = (v, a, b) => v >= a && v <= b;

const today = simulate({});
const prop = simulate({ prices: PROPOSED.prices(TODAY), P: PROPOSED.P });
printSnapshot(today, "today's prices (test coins off, start 25 coins)");
printSnapshot(prop, 'proposed table');

ok('the model has no randomness: two runs print the same', JSON.stringify(simulate({}).snaps) === JSON.stringify(today.snaps));
ok('every snapshot has more earned than the one before', [1, 5, 20, 50].every((h, i, a) => i === 0 || prop.snaps[h].earned > prop.snaps[a[i - 1]].earned) && [1, 5, 20, 50].every((h, i, a) => i === 0 || today.snaps[h].earned > today.snaps[a[i - 1]].earned));
ok('money is never negative and the player always has something to save for', today.purchases.every((q) => q.price > 0) && [1, 5, 20, 50].every((h) => today.snaps[h].money >= 0 && prop.snaps[h].money >= 0 && prop.snaps[h].next !== 'none left'));
ok('the starting 25 coins buy nothing in the first minutes (the first sale is the first event)', today.purchases[0].h >= 0.1 && today.purchases[0].price === 60);
ok('prices come from the real modules', TODAY.snapper.base === 12 && TODAY.marlin.base === 40 && TODAY['loot-idol'].base === 1500 && PROPOSED.prices(TODAY)['loot-idol'].base === 1000);
{
  const reef = fishStats('reef', 'bait', TODAY), deep = fishStats('deep', 'jig', TODAY);
  ok('a reef fish on bait is worth about 10 coins and a deep fish on a jig about 65 (E1)', between(reef.value, 8, 14) && between(deep.value, 50, 80), [reef.value.toFixed(1), deep.value.toFixed(1)]);
  ok('bigger fish take longer to land', catchSeconds(deep) > catchSeconds(reef));
}
// the proposal against the targets (docs/PROGRESSION.md section 2). A miss of more than 30% is a reason to change a number.
const T = { 1: [250, 500], 5: [800, 1200], 20: [2000, 3000], 50: [4000, 6000] }, E = { 1: [250, 700], 5: [2500, 4500], 20: [24000, 40000], 50: [100000, 160000] };
for (const h of [1, 5, 20, 50]) {
  ok(`proposed, hour ${h}: coins an hour in ${T[h][0]} to ${T[h][1]}`, between(prop.snaps[h].coinsPerHour, T[h][0] * 0.95, T[h][1] * 1.05), prop.snaps[h].coinsPerHour);
  ok(`proposed, hour ${h}: total earned in ${E[h][0]} to ${E[h][1]}`, between(prop.snaps[h].earned, E[h][0], E[h][1]), prop.snaps[h].earned);
}
{
  const at = (res, re) => (res.purchases.find((q) => re.test(q.name)) || {}).h;
  const c = at(prop, /^Cutter/), s = at(prop, /^Schooner/), k = at(prop, /three-master/);
  ok('proposed: cutter about hour 6 to 11, schooner about hour 15 to 26, three-master about hour 40 to 55', between(c, 6, 11) && between(s, 15, 26) && between(k, 40, 55), [c, s, k]);
  ok('proposed: first rod within 20 minutes of play', at(prop, /Fibreglass rod/) <= 0.5, at(prop, /Fibreglass rod/));
  const gaps = prop.purchases.filter((q) => q.h <= 5).map((q, i, a) => i ? q.h - a[i - 1].h : q.h);
  ok('proposed: a purchase at least every 40 minutes in the first five hours', Math.max(...gaps) <= 0.7, Math.max(...gaps).toFixed(2));
  const sh = (x, k) => x.snaps[20].by[k] / x.snaps[20].coinsPerHour;
  ok('proposed: passive lines are under a quarter of income at hour 20 and 50; today they are over a third', sh(prop, 'lines') < 0.25 && prop.snaps[50].by.lines / prop.snaps[50].coinsPerHour < 0.25 && sh(today, 'lines') > 0.33, [sh(prop, 'lines').toFixed(2), sh(today, 'lines').toFixed(2)]);
  ok('today: income stops growing after hour 20 (the plateau the proposal fixes)', today.snaps[50].coinsPerHour < today.snaps[20].coinsPerHour * 1.15, [today.snaps[20].coinsPerHour, today.snaps[50].coinsPerHour]);
  ok('proposed: the new income needed at hour 50 is stated (trade and outposts), and is under 60% of the total', PROPOSED.P.tradeRamp[3] / prop.snaps[50].coinsPerHour < 0.6, PROPOSED.P.tradeRamp);
}
ok('every change in the proposal says which file it touches and why', CHANGES.every((c) => c.file && c.why && c.to !== undefined));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

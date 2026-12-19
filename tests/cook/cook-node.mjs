// Cooking and trade rules (cooking.js), no browser: recipes, buffs, freshness over time, price movement bounds, orders,
// the catch register and the other uses of a catch.
//   node tests/cook/cook-node.mjs
import * as K from '../../cooking.js';
import SPECIES from '../../species/index.js';
import { ZONE_PRICES } from '../../catch.js';

let fails = 0, n = 0;
const ok = (c, m, extra) => { n++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${extra !== undefined ? '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''}`); if (!c) fails++; };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const ids = new Set(SPECIES.map((s) => s.id));
const fish = (speciesId, weight = 1, at = 1, extra = {}) => ({ id: Math.floor(Math.random() * 1e9), speciesId, name: SPECIES.find((s) => s.id === speciesId)?.name ?? speciesId, weight, length: 0.4, caughtDay: Math.floor(at), caughtTime: (at % 1) * K.DAY_S, ...extra });

// ── data ──
{
  const bad = [];
  for (const r of K.RECIPES) {
    for (const f of [...r.fish, ...(r.fish2 || [])]) if (!ids.has(f)) bad.push(`${r.id}: ${f} is not a species`);
    for (const f of r.fish) if (!K.isFood(f)) bad.push(`${r.id}: ${f} is not eaten`);
    for (const e of Object.keys(r.extras)) if (!K.PANTRY_BY[e] || !(K.COOK.pantry[e] > 0)) bad.push(`${r.id}: ${e} has no pantry price`);
    if (!K.BUFF_NAME[r.buff] || !K.COOK.dish.base[r.str]) bad.push(`${r.id}: buff or strength`);
    if (/[!]|n't|'ll|'s been|'re/.test(r.desc + r.name)) bad.push(`${r.id}: writing`);
  }
  ok(!bad.length, `${K.RECIPES.length} recipes: real species that are eaten, priced ingredients, plain text`, bad.slice(0, 5));
  const byBuff = {}; for (const r of K.RECIPES) byBuff[r.buff] = (byBuff[r.buff] || 0) + 1;
  ok(['breath', 'warmth', 'healing', 'luck'].every((b) => byBuff[b] >= 5), 'every buff (breath, warmth, healing, luck) has at least five dishes', byBuff);
  ok(K.RECIPES.some((r) => r.where === 'grill') && K.RECIPES.some((r) => r.where === 'stove'), 'dishes for the deck grill and the stove');
  ok(K.RECIPES.filter((r) => r.start).every((r) => r.where === 'grill' || r.any), 'the starting cookbook can be cooked on the sloop\'s grill (or is broth)');
  const unknown = Object.keys(K.USES).filter((id) => !ids.has(id));
  ok(!unknown.length, `uses table: ${Object.keys(K.USES).length} species, every id real`, unknown);
  const catchable = SPECIES.filter((s) => !s.protected && s.catch && (s.catch.rod || s.catch.spear || s.catch.hand || s.catch.trap) && s.rarity !== 'legendary');
  const noUse = catchable.filter((s) => !K.USES[s.id]).map((s) => s.id);
  ok(noUse.length <= 70, `most catchable species have uses data from the drafts (${catchable.length - noUse.length} of ${catchable.length})`, noUse.length);
  const groups = new Set(SPECIES.map((s) => K.groupOf(s.id)));
  ok(['white', 'reef', 'oily', 'game', 'ceph', 'shell', 'crust'].every((g) => groups.has(g)), 'every food group is used', [...groups]);
  ok(K.groupOf('atlmackerel') === 'oily' && K.groupOf('bluecrab') === 'crust' && K.groupOf('bluemussel') === 'shell' && K.groupOf('reefsquid') === 'ceph' && K.groupOf('marlin') === 'game', 'food groups: mackerel oily, crab crust, mussel shell, squid ceph, marlin game');
  const live = K.POSTERS.filter(K.posterLive).map((P) => P.id);
  // Phase 14 (A-04): this used to assert perran was NOT live, which locked in a bug: the posters asked for loot-driftwood and the
  // like while the beach finds are priced as loot-find-*. With the ids fixed every poster asks for something the game has.
  ok(live.length === K.POSTERS.length && live.includes('perran'), `orders: ${live.length} of ${K.POSTERS.length} posters ask for things the game has (driftwood and the floats are beach finds)`, K.POSTERS.filter((P) => !K.posterLive(P)).map((P) => P.id));
  ok(Object.values(K.COOK.pantry).every((v) => v > 0 && v < 8), 'pantry prices stay below a pack of bait (8)');
}

// ── recipes and cooking ──
{
  const r = K.RECIPE_BY.bluestripelime, pantry = { lime: 1 };
  const snap = fish('bluestripedgrunt', 0.6), other = fish('yellowgoatfish', 0.5), mack = fish('atlmackerel', 0.8);
  ok(K.canMake(r, pantry, [snap]), 'grilled bluestripe snapper: a bluestripe snapper and a lime are enough');
  ok(!K.canMake(r, {}, [snap]), 'without the lime it cannot be made');
  ok(K.fishFit(r, other) === K.COOK.subQuality, 'a small dish takes another reef fish at lower quality');
  ok(K.fishFit(r, mack) === 0, 'but not an oily open-water fish');
  ok(K.fishFit(K.RECIPE_BY.bigeyelime, fish('tuna', 100)) === 0, 'a large dish takes only its own fish (bigeye, not bluefin)');
  const sm = K.RECIPE_BY.smokedbonito, bon = fish('atlbonito', 2);
  ok(K.fishFit(sm, bon) === 0, 'smoked bonito wants a smoked bonito, not a fresh one');
  K.preserveItem(bon, 'smoke', 1.2);
  ok(K.fishFit(sm, bon) === 1 && /^Smoked Atlantic bonito$/.test(bon.name), 'once smoked it fits, and its name says so', bon.name);
  const two = K.RECIPE_BY.squidmussel, sq = fish('reefsquid', 0.4), mu = fish('bluemussel', 0.05);
  ok(!K.canMake(two, { onion: 1, chilli: 1 }, [sq]) && K.canMake(two, { onion: 1, chilli: 1 }, [sq, mu]), 'a two-catch stew needs both catches');
  const p = K.pickFish(two, [mu, sq], () => 1); ok(p && p.a === sq && p.b === mu, 'pickFish finds the squid and the mussel');
  ok(K.matchRecipe('octopus', ['herbs', 'coconut']) === K.RECIPE_BY.octopuscoconut, 'experiment: octopus, coconut and herbs make octopus in coconut broth');
  ok(K.matchRecipe('octopus', ['lime']) === null, 'experiment: octopus and lime make nothing new');
  ok(K.matchRecipe('reefsquid', ['onion', 'chilli'], null, 'bluemussel') === two, 'experiment with a second catch');
  ok(K.canCookAt(r, 'grill') && !K.canCookAt(K.RECIPE_BY.snapperbroth, 'grill') && K.canCookAt(K.RECIPE_BY.snapperbroth, 'home') && K.canCookAt(K.RECIPE_BY.chillisnapper, 'grill'), 'stations: the grill grills, broth wants a stove or the home kitchen, campfire dishes go on the grill too');
  const T = K.COOK.timing, qs = [0, 0.3, 0.6, T.sweet0, 0.7, T.sweet1, 0.88, T.burn, 1.2].map(K.qualityFromTiming);
  ok(K.qualityFromTiming(0.7) === T.best && qs.every((q) => q >= 0.5 && q <= T.best), 'timing: best in the gold band, every quality in [0.5, best]', qs.map((q) => +q.toFixed(2)));
  ok(K.qualityFromTiming(0.5) < K.qualityFromTiming(0.6) && K.qualityFromTiming(0.85) > K.qualityFromTiming(0.93) && K.qualityFromTiming(0.97) === T.burnt, 'timing: closer is better, past the burn line it is burnt');
  ok(K.dishValue(r, 1, 10) > K.dishValue(r, 0.5, 10) && K.dishValue(K.RECIPE_BY.bigeyelime, 1, 10) > K.dishValue(r, 1, 10), 'a better and a stronger dish is worth more');
}

// ── buffs ──
{
  const c = K.emptyCook(), t = 3.0;
  ok(K.buffAmount(c, 'breath', t) === 0 && K.buffAmount(c, 'luck', t) === 1, 'no dish, no buff');
  K.eatDish(c, K.RECIPE_BY.octopuscoconut, 1, t);
  ok(K.buffAmount(c, 'breath', t) === K.COOK.buff.breath.large, 'octopus in coconut broth: large breath buff', K.buffAmount(c, 'breath', t));
  ok(K.COOK.buff.breath.large <= 20, 'a large breath buff adds less than one fin step (15 to 20 s)');
  const mins = K.buffMinutes(c.buff.main, t); ok(near(mins, 28, 1e-6), 'it lasts the recipe\'s 28 minutes at full quality', mins);
  K.eatDish(c, K.RECIPE_BY.goatfishsalt, 1, t + 0.001);
  ok(c.buff.main.k === 'luck' && c.buff.side && c.buff.side.k === 'breath' && c.buff.side.s === 'small', 'a new dish takes the main place; the old one stays as a small side buff');
  ok(near(K.buffAmount(c, 'breath', t + 0.001), K.COOK.buff.breath.small * K.COOK.buff.side) && K.buffAmount(c, 'luck', t + 0.001) === K.COOK.buff.luck.small, 'side buff at half a small one, main at full');
  ok(K.buffMinutes(c.buff.side, t + 0.001) <= K.COOK.buff.sideMaxMin + 1e-9, 'the side buff is short');
  const later = t + 0.001 + 31 * 60 / K.DAY_S;
  ok(K.buffAmount(c, 'luck', later) === 1 && K.buffAmount(c, 'breath', later) === 0, 'after half an hour both are gone');
  const c2 = K.emptyCook(); K.eatDish(c2, K.RECIPE_BY.lobstercoconut, 0.5, 1); ok(near(K.buffMinutes(c2.buff.main, 1), 27 * 0.5, 1e-6), 'a poor dish lasts half as long');
  const c3 = K.emptyCook(); K.eatDish(c3, K.RECIPE_BY.fishbroth, 1, 1);
  ok(!c3.buff.main && K.buffAmount(c3, 'healing', 1) > 0 && K.buffAmount(c3, 'breath', 1) > 0 && K.buffAmount(c3, 'luck', 1) > 1, 'fish broth: a little of every buff, as a side buff');
  for (const k of ['breath', 'warmth', 'healing', 'luck']) ok(K.COOK.buff[k].small < K.COOK.buff[k].medium && K.COOK.buff[k].medium < K.COOK.buff[k].large, `${k}: small < medium < large`);
}

// ── freshness over time ──
{
  const f = (sp, at) => fish(sp, 1, at);
  const w = f('snapper', 1), shell = f('bluemussel', 1), big = f('marlin', 1);
  const curve = (it) => [0, 0.25, 0.5, 1, 1.5, 2, 3, 5].map((d) => +K.freshnessAt(it, 1 + d).toFixed(3));
  // the old state.js rule for white fish: full for half a day, then -0.3 a day, never under 0.4
  const old = (age) => Math.max(0.4, 1 - Math.max(0, age - 0.5) * 0.3);
  ok([0, 0.3, 0.5, 1, 2, 3].every((d) => near(K.freshnessAt(w, 1 + d), old(d), 1e-9)), 'white and reef fish keep the old curve (full half a day, -30% a day, floor 40%)', curve(w));
  ok(K.freshnessAt(shell, 1.5) < K.freshnessAt(w, 1.5) && K.freshnessAt(big, 2) > K.freshnessAt(w, 2), 'shellfish go off faster, big fish slower', { shell: curve(shell), game: curve(big) });
  let mono = true; for (const it of [w, shell, big]) { let p = 2; for (let d = 0; d <= 10; d += 0.05) { const v = K.freshnessAt(it, 1 + d); if (v > p + 1e-12 || v < K.COOK.spoil.floor - 1e-12) mono = false; p = v; } }
  ok(mono, 'freshness never rises and never drops under the floor');
  const iced = f('snapper', 1); K.packIce([iced], 1);
  ok(K.freshnessAt(iced, 2) > K.freshnessAt(w, 2) && K.freshnessAt(iced, 1.8) === 1, 'ice: a fish packed at once is still full after most of a day', { iced: K.freshnessAt(iced, 2), plain: K.freshnessAt(w, 2) });
  ok(near(K.freshnessAt(iced, 5) - K.freshnessAt(w, 5), 0) || K.freshnessAt(iced, 5) >= K.freshnessAt(w, 5), 'ice never makes a fish worse');
  const late = f('snapper', 1); K.packIce([late], 2); ok(K.freshnessAt(late, 2.5) < 1 && K.freshnessAt(late, 2.5) > K.freshnessAt(w, 2.5), 'ice packed late slows it from then on');
  ok(K.iceFor([fish('tuna', 120)]) === 24 && K.iceFor([f('snapper', 1)]) === 1, 'ice needed: one per 5 kg, at least one');
  const s = f('atlanticcod', 1); ok(K.preserveCheck(s, 'salt', 1.2) === null, 'a fresh cod can be salted');
  K.preserveItem(s, 'salt', 1.2, 'home');
  ok(K.freshnessAt(s, 1.2 + 20) === 1 && K.freshnessAt(s, 1.2 + 40) < 1 && K.freshnessAt(s, 1.2 + 40) >= 0.4, 'salted fish keep three weeks, then slowly go off', [K.freshnessAt(s, 21.2), +K.freshnessAt(s, 41.2).toFixed(3)]);
  const sm = f('atlmackerel', 1); K.preserveItem(sm, 'smoke', 1, 'home'); const dr = f('atlanticcod', 1); K.preserveItem(dr, 'dry', 1, 'home');
  ok(K.freshnessAt(sm, 29) === 1 && K.freshnessAt(dr, 43) === 1, 'smoked keep four weeks, dried six');
  ok(K.preserveCheck(f('bluecrab', 1), 'salt', 1) !== null && K.preserveCheck(f('snapper', 1), 'smoke', 1) !== null, 'crab cannot be salted; a lean reef snapper is not smoked');
  ok(/too far gone/.test(K.preserveCheck(f('snapper', 1), 'salt', 3) || ''), 'a fish too far gone is not worth salting');
  ok(K.preserveCheck(f('marlin', 1), 'salt', 1) !== null && K.keepWays('marlin').length === 0, 'a fish that is not eaten is not kept for food');
  ok(K.presMult(s, 'home') === K.COOK.preserve.salt.mult && near(K.presMult(s, 'gull'), K.COOK.preserve.salt.mult * K.COOK.preserve.away), 'preserved goods sell for more away from where they were made');
  ok(K.saltFor(fish('atlanticcod', 7), 'salt') === 3 && K.saltFor(fish('atlmackerel', 1), 'smoke') === 0, 'salt needed: one per 3 kg; smoking takes none');
}

// ── markets: moving prices, bounds, reputation ──
{
  const S = K.COOK.supply, mk = {};
  ok(K.supplyMult(mk, 'snapper', 1) === 1, 'an untouched line sells at full price');
  K.addSupply(mk, 'snapper', 1, 1); ok(near(K.supplyMult(mk, 'snapper', 1), 1 - S.perItem), 'one sale takes about 3% off');
  for (let i = 0; i < 40; i++) K.addSupply(mk, 'snapper', 1, 1);
  const low = K.supplyMult(mk, 'snapper', 1); ok(near(low, S.min), `40 snapper sold: the price floor holds at ${S.min}`, low);
  const back = [1, 2, 3, 5, 8].map((d) => +K.supplyMult(mk, 'snapper', 1 + d).toFixed(3));
  ok(back.every((v, i) => i === 0 || v >= back[i - 1]) && back[4] > 0.97, 'the price comes back over a few days', back);
  let inBounds = true, rng = 12345; const R = () => ((rng = (Math.imul(rng, 1103515245) + 12345) >>> 0) / 4294967296);
  const mk2 = {}; let t = 1;
  for (let i = 0; i < 3000; i++) { t += R() * 0.3; if (R() < 0.7) K.addSupply(mk2, 'l' + (i % 5), 1 + Math.floor(R() * 6), t); for (let j = 0; j < 5; j++) { const v = K.supplyMult(mk2, 'l' + j, t); if (!(v >= S.min - 1e-12 && v <= S.max + 1e-12)) inBounds = false; } }
  ok(inBounds, 'random sales over 900 days: the supply factor always stays inside its bounds');
  let sw = true; for (let d = 1; d < 400; d++) for (const l of ['snapper', 'dish:muttonlime', 'good:oil']) { const v = K.daySwing(l, d); if (v < 1 - K.COOK.swing || v > 1 + K.COOK.swing) sw = false; }
  ok(sw && K.daySwing('snapper', 5) === K.daySwing('snapper', 5) && K.daySwing('snapper', 5) !== K.daySwing('snapper', 6), 'the quay market\'s daily swing stays within 15% and is the same all day');
  const c = K.emptyCook(), it = fish('snapper', 3);
  const f0 = K.marketFactor(c, it, 'gull', 1);
  ok(near(f0, K.COOK.taste.gull.reef), 'Gullhaven pays its reef-fish rate for a snapper', f0);
  ok(K.marketFactor(c, fish('marlin', 100), 'gull', 1) < K.marketFactor(c, fish('marlin', 100), 'home', 1), 'Gullhaven pays less than home for big game fish');
  K.recordSale(c, 'gull', [['snapper', 10]], 600, 1);
  ok(c.rep.gull === 10 && K.marketFactor(c, it, 'gull', 1) < f0, 'selling 10 snapper for 600 coins: 10 reputation, and the snapper price drops', { rep: c.rep.gull });
  ok(K.marketFactor(c, it, 'home', 1) === 1, 'the other market is not affected');
  ok(K.repTier(0) === 0 && K.repTier(15) === 1 && K.repTier(99) === 2 && K.repTier(1000) === 3, 'reputation tiers');
  let all = true; for (let r = 0; r < 300; r += 7) for (const g of ['white', 'reef', 'oily', 'game', 'shell']) { const cc = K.emptyCook(); cc.rep.gull = r; const v = K.marketFactor(cc, fish({ white: 'atlanticcod', reef: 'snapper', oily: 'atlmackerel', game: 'marlin', shell: 'bluemussel' }[g], 1), 'gull', 1); if (!(v > 0.4 && v < 1.6)) all = false; }
  ok(all, 'fresh fish: the market factor (taste, supply, reputation) stays between 0.4 and 1.6');
}

// ── orders and barter ──
{
  const days = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((d) => K.postersFor(d).map((P) => P.id));
  ok(days.every((l) => l.length === K.COOK.order.offered && new Set(l).size === l.length), 'three different posters a day');
  ok(JSON.stringify(K.postersFor(4)) === JSON.stringify(K.postersFor(4)) && days.some((l, i) => i && l.join() !== days[0].join()), 'the same day gives the same posters; days differ');
  ok(K.postersFor(3, ['tamsin', 'ruth', 'gwen', 'tegen', 'kenan', 'annis']).every((P) => !['tamsin', 'ruth', 'gwen'].includes(P.id)), 'taken and finished posters are not offered again');
  const c = K.emptyCook(), P = K.POSTER_BY.tegen, freshOf = (f) => K.freshnessAt(f, 1.1);
  const m1 = fish('stripedmullet', 0.8, 1), m2 = fish('stripedmullet', 0.9, 1), old = fish('stripedmullet', 0.9, -3);
  ok(!K.orderFill(P, c, [m1, old], freshOf).ok, 'Tegen wants two fresh mullet: one fresh and one old is not enough');
  const F = K.orderFill(P, c, [m1, old, m2], freshOf); ok(F.ok && F.take.items.length === 2 && !F.take.items.includes(old), 'two fresh mullet fill it; the old one stays');
  const salted = fish('stripedmullet', 1, 1); K.preserveItem(salted, 'salt', 1);
  ok(!K.orderFill(P, c, [m1, salted], freshOf).ok, 'a salted mullet is not a fresh one');
  const D = K.POSTER_BY.ruth; c.dishes.push({ r: 'muttonlime', q: 1, v: 40, at: 1 });
  ok(K.orderFill(D, c, [], freshOf).ok, 'Ruth\'s order takes a dish from your kitchen');
  ok(K.orderValue(D) > K.dishValue(K.RECIPE_BY.muttonlime, 1, 0), 'an order pays more than the market would');
  const B = K.orderBarter(D), worth = Object.entries(B).reduce((s, [id, k]) => s + k * K.COOK.pantry[id], 0);
  ok(worth >= K.orderValue(D) * 1.05, 'barter: the goods are worth more than the coins', { coins: K.orderValue(D), goods: worth, B });
  c.goods.shell = 1; ok(K.orderFill(K.POSTER_BY.gwen, c, [], freshOf).ok, 'Gwen\'s scallop shell comes from shell craft');
  ok(K.orderFill(K.POSTER_BY.kenan, c, [{ speciesId: 'loot-seaglass', loot: true }], freshOf).ok, 'Kenan\'s sea glass comes from the bag');
}

// ── the catch register ──
{
  const c = K.emptyCook();
  ok(K.onRegister('marlin') && K.onRegister('barracuda') && K.onRegister('sulphurmolly') && K.onRegister('arrowcichlid') && K.onRegister('nassaugrouper'), 'on the register: marlin, barracuda, the two crater fish, the Nassau grouper');
  ok(!K.onRegister('snapper') && !K.onRegister('cratercichlid') && !K.onRegister('embereel'), 'not on it: fish that are eaten (snapper, crater cichlid, ember eel)');
  ok(ZONE_PRICES.sulphurmolly === undefined && ZONE_PRICES.arrowcichlid === undefined && ZONE_PRICES.cratercichlid && ZONE_PRICES.embereel, 'the sulphur molly and arrow cichlid left the market prices; the two eaten crater fish stay');
  ok(K.RELEASE_ONLY.has('sulphurmolly') && K.RELEASE_ONLY.has('arrowcichlid'), 'the two crater fish are released after the record');
  const a = K.registerRecord(c, 'marlin', 250, 3), b = K.registerRecord(c, 'marlin', 240, 3), d = K.registerRecord(c, 'marlin', 260, 4), e = K.registerRecord(c, 'marlin', 200, 5);
  const first = K.COOK.register[SPECIES.find((s) => s.id === 'marlin').rarity];
  ok(a === first && b === 0, 'the first record pays in full; a second the same day pays nothing', [a, b]);
  ok(d === Math.round(first * K.COOK.register.repeat) + Math.round(first * K.COOK.register.longer) && e === Math.round(first * K.COOK.register.repeat), 'a later day pays a repeat, more for a longer fish', [d, e]);
  ok(K.registerRecord(c, 'snapper', 40, 3) === 0, 'a snapper is not a record');
  const molly = K.registerRecord(c, 'sulphurmolly', 6, 3); ok(molly === K.COOK.register.common, 'a sulphur molly record pays the common rate', molly);
  const pend = c.reg.pend.reduce((s, p) => s + p[3], 0), got = K.registerClaim(c);
  ok(got === pend && got === a + d + e + molly && !c.reg.pend.length && c.reg.paid === got, 'handing in pays every pending record once', got);
  ok(K.registerClaim(c) === 0, 'nothing twice');
}

// ── other uses ──
{
  const y1 = K.trimYield(fish('atlmackerel', 1)); ok(y1.bait >= 1 && y1.oil >= 1, 'a mackerel trims into bait strips and fish oil', y1);
  const y2 = K.trimYield(fish('barramundi', 12)); ok(y2.leather === 2, 'a 12 kg barramundi gives two pieces of leather', y2);
  ok(K.trimYield(fish('bayscallop', 0.05)).shell === 1 && K.trimYield(fish('bluecrab', 0.4)).compost === 1 && K.trimYield(fish('cuttlefish', 1)).bone === 1, 'scallop shell craft, crab compost, cuttlebone');
  ok(K.trimYield(fish('atlanticcod', 8)).oil === 2, 'cod liver oil');
  ok(!K.trimYield(fish('marlin', 100)).bait && Object.keys(K.trimYield(fish('marlin', 100))).length === 0, 'a marlin is not cut up');
  ok(K.trimYield(fish('tuna', 300)).bait === K.COOK.trim.baitMax, 'bait strips are capped');
  const sc = K.scrapYield(fish('atlmackerel', 1)); ok(sc.bait >= 1 && !sc.oil, 'cooking a mackerel leaves a bait strip of trimmings', sc);
}

// ── survival meals (modes.js) ──
{
  const m1 = K.mealOf(K.RECIPE_BY.bluestripelime, 1), m2 = K.mealOf(K.RECIPE_BY.wahoostew, 1), m3 = K.mealOf(K.RECIPE_BY.fishbroth, 1), m4 = K.mealOf(K.RECIPE_BY.wahoostew, 0.5);
  ok(m1.food > 0 && m2.food > m1.food && m3.water > 0 && m4.food < m2.food, 'a meal fills more when the dish is stronger and better cooked; broth gives water', { m1, m2, m3 });
  ok(['food', 'water', 'rest'].every((k) => m2[k] >= 0 && m2[k] <= 100) && typeof m2.name === 'string', 'meal entries fit modes.eat({ food, water, rest, name })');
}

// ── save records ──
{
  const c = K.cleanCook(undefined); ok(c.v === 1 && c.known.length >= 3 && c.mk.gull, 'an old save without cooking starts with the basic cookbook');
  const broken = K.cleanCook({ v: 1, pantry: null, known: ['nope', 'octopuscoconut'], dishes: [{ r: 'gone' }], rep: { gull: 'x' } });
  ok(broken.pantry && broken.known.includes('octopuscoconut') && !broken.known.includes('nope') && !broken.dishes.length && broken.rep.gull === 0, 'a broken record is repaired');
  ok(JSON.stringify(K.cleanCook(JSON.parse(JSON.stringify(c)))) === JSON.stringify(c), 'a clean record survives a save and load unchanged');
}

// ── garden crops and Maud's tin bread ──
{
  for (const crop of ['tomato', 'ginger', 'mango']) {
    const rs = K.RECIPES.filter((r) => r.extras[crop]);
    ok(!!K.PANTRY_BY[crop] && K.COOK.pantry[crop] > 0 && rs.length >= 1, `${crop} is a priced pantry ingredient used by ${rs.map((r) => r.id).join(', ')}`);
    for (const r of rs) {
      const sp = r.fish[0], pantry = Object.fromEntries(Object.entries(r.extras).map(([k, v]) => [k, v]));
      ok(K.canMake(r, pantry, [fish(sp)]) && !K.canMake(r, { ...pantry, [crop]: 0 }, [fish(sp)]), `${r.id} needs the ${crop}`);
      ok(K.matchRecipe(sp, Object.keys(r.extras))?.id === r.id, `${r.id} is found by trying its ingredients`);
    }
  }
  const t = K.RECIPE_BY.tinbread;
  ok(!!t && !t.start && K.canCookAt(t, 'home') && K.canMake(t, { breadfruit: 1, biscuit: 1 }, [fish('commonsole')]) && K.canMake(t, { breadfruit: 1, biscuit: 1 }, [fish('mojarra')]), 'tin bread: breadfruit and biscuit with a sole or a mojarra, at the home kitchen');
  const c = K.cleanCook(null); ok(!c.known.includes('tinbread'), 'tin bread is not known until Maud gives it');
}

console.log(fails ? `${fails} of ${n} FAILED` : `all ${n} passed`);
process.exit(fails ? 1 : 0);

// Phase 14 (trade2): market data and stalls, no browser.
//   node --import ./tests/zone/on-index.mjs tests/trade/p14-trade2.mjs
// B-02 nothing the market never buys keeps a market price; B-03 Ravenhithe buys the north's food fish; B-04 the far coral reef fish are
// aquarium fish; C-03 each regional stall sells bait and tackle at the home price; D-02 the head lamp's price; E-02 the pantry rows the
// bag reads; A-10 the tin bread is a story reward only.
import SPECIES, { FAR_CORAL, NORTH } from '../../species/index.js';
import CRITTERS from '../../critters-species.js';
import { ZONE_PRICES } from '../../catch.js';
import { ruleOf, canBag } from '../../fight.js';
import { TACKLE_BY } from '../../tackle.js';
import * as NT from '../../regions/north/trade.js';
import * as CT from '../../regions/coral/trade.js';
import { LAMP_BY, STD } from '../../divelights.js';
import * as K from '../../cooking.js';
import { pantryRows } from '../../inventory-ui.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`); if (!cond) fails++; };
const ALL = [...SPECIES, ...FAR_CORAL, ...NORTH, ...CRITTERS];

// B-02
{
  const dead = ALL.filter((e) => ZONE_PRICES[e.id] && ruleOf(e) !== 'keep').map((e) => e.id);
  ok('B-02: no species that is let go or kept for the aquarium has a market price', dead.length === 0, dead.join());
  ok('B-02: clownfish, moray, flying fish, goliath and the sharks are gone from the table', ['clownfish', 'moray', 'flyingfish', 'goliath', 'blacktip', 'bluetang'].every((id) => !ZONE_PRICES[id]));
  ok('B-02: the fish the market does buy keep their prices (snapper, swordfish, marlin, cod, king crab)', ['snapper', 'swordfish', 'marlin', 'atlanticcod', 'kingcrab'].every((id) => ZONE_PRICES[id] && ZONE_PRICES[id].base + ZONE_PRICES[id].perKg > 0));
  ok('B-02: every bagged species with a price in its data still has one in the table', ALL.filter((e) => e.price != null && !e.protected && ruleOf(e) === 'keep' && !['sulphurmolly', 'arrowcichlid'].includes(e.id)).every((e) => ZONE_PRICES[e.id]),
    ALL.filter((e) => e.price != null && !e.protected && ruleOf(e) === 'keep' && !ZONE_PRICES[e.id]).map((e) => e.id).join());
}
// B-04
{
  const ids = ['clarkanemone', 'pennantbanner', 'lyretailanthias'];
  ok('B-04: the three small coral reef fish are aquarium fish and never bagged', ids.every((id) => ruleOf(id) === 'aquarium' && !canBag(id)));
  ok('B-04: the peacock hind is a food fish and stays a keeper', ruleOf('peacockgrouper') === 'keep' && canBag('peacockgrouper'));
  const bad = FAR_CORAL.filter((e) => !e.protected && ruleOf(e) === 'keep' && Array.isArray(e.size) && e.size[1] < 0.3).map((e) => e.id);
  ok('B-04: no far coral species under 30 cm is bagged', bad.length === 0, bad.join());
}
// B-03
{
  const food = NORTH.filter((e) => !e.protected && ruleOf(e) === 'keep' && K.isFood(e.id));
  ok('B-03: Brenna buys every north food fish that can be bagged', food.length >= 7 && food.every((e) => NT.isStallFish(e.id) && NT.lineOf('fish:' + e.id)), food.filter((e) => !NT.isStallFish(e.id)).map((e) => e.id).join());
  ok('B-03: she buys pollack and the king crab as well', NT.isStallFish('pollack') && NT.isStallFish('kingcrab'));
  ok('B-03: each pays its home market price by weight', NT.FISH && Object.keys(NT.FISH).every((id) => NT.fishBase({ speciesId: id, weight: 2 }, 1) === ZONE_PRICES[id].base + ZONE_PRICES[id].perKg * 2), Object.keys(NT.FISH).filter((id) => !ZONE_PRICES[id]).join());
  ok('B-03: she does not buy a protected animal or a fish let go', !NT.isStallFish('greenlandshark') && !NT.isStallFish('greyseal') && !NT.isStallFish('snapper'));
}
// C-03
for (const [nm, T] of [['north', NT], ['coral', CT]]) {
  const lines = T.LINES.filter((l) => l.kind === 'tackle');
  ok(`C-03: the ${nm} stall sells bait and tackle`, lines.length >= 3 && lines.some((l) => l.pack) , lines.map((l) => l.id).join());
  ok(`C-03: ${nm}: each line is real tackle sold at home, at the home price, in its home pack`, lines.every((l) => { const x = TACKLE_BY[l.tackle]; return x && x.sold.includes('home') && x.price === l.base && (x.pack ?? null) === (l.pack ?? null) && l.side === 'sell' && l.stock > 0 && T.lineOf(l.id) === l; }));
  ok(`C-03: ${nm}: a quote for a pack is the line's price (swing aside)`, lines.every((l) => { const q = T.RULES ? T.RULES.stallQuote({ v: 1, mk: {} }, l.id, 1, 3, 3) : T.stallQuote({ v: 1, mk: {} }, l.id, 1, 3, 3); return q.ok && q.total >= Math.round(l.base * 0.84) && q.total <= Math.round(l.base * 1.16) + 1; }));
}
// D-02
{
  const H = LAMP_BY.head;
  ok('D-02: the head lamp costs far less than before (960) and no more than 400', H.price < 960 && H.price <= 400, H.price);
  ok('D-02: its reach is unchanged and it is still a head lamp (above water)', H.reach === 8.5 && !H.hand && STD.reach === 24);
}
// E-02
{
  const g = { cook: { v: 1, pantry: { lime: 2, ice: 5, none: 3, herbs: 0 }, dishes: [{ r: K.RECIPES[0].id }, { r: K.RECIPES[0].id }, { r: 'nothing' }], goods: { oil: 2, leather: 0, bogus: 4 }, known: [] }, craft: { stock: { thread: 3, cork: 0, bogus: 2 } } };
  const R = pantryRows(g);
  ok('E-02: dishes are counted by recipe and unknown ones are left out', R.dishes.length === 1 && R.dishes[0].n === 2 && R.dishes[0].name === K.RECIPES[0].name, R.dishes);
  ok('E-02: pantry shows what is held (not ice, not empty, not unknown)', R.pantry.length === 1 && R.pantry[0].id === 'lime' && R.pantry[0].n === 2, R.pantry);
  ok('E-02: goods and crafting supplies are listed with their names', R.goods.length === 1 && R.goods[0].name === 'Fish oil' && R.supplies.length === 1 && R.supplies[0].name === 'Waxed thread' && R.supplies[0].n === 3, [R.goods, R.supplies]);
  const E = pantryRows({}), F = pantryRows(null);
  ok('E-02: an empty or missing record gives empty lists', [E, F].every((x) => x.dishes.length + x.pantry.length + x.goods.length + x.supplies.length === 0));
}
// A-10
{
  const tb = K.RECIPES_ALL ? K.RECIPES_ALL.find((r) => r.id === 'tinbread') : null;
  const r = tb || Object.values(K.RECIPE_BY).find((x) => /tin bread/i.test(x.name));
  ok('A-10: the tin bread is a story reward, not for sale at Gullhaven', r && r.story === true, r && JSON.stringify({ id: r.id, story: r.story }));
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

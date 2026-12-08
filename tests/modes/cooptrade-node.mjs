// node tests/modes/cooptrade-node.mjs : co-op trading rules (no browser): lots on the wire, fair prices, the host's book, deliveries,
// the save. The two-player run over the network is tests/coophome/trade.mjs.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const C = await import('../../cooptrade.js');
const { UPGRADES: PARTS } = await import('../../shipyard.js');
const { createGameState } = await import('../../state.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };
const T = C.COOP_TRADE;

// ── lots
const fish = { id: 9, speciesId: 'bluestripesnapper', name: 'Bluestripe snapper', length: 0.31, weight: 0.456, method: 'spear', caughtDay: 3, caughtTime: 900 };
const lot = C.lotOfItem(fish, 4, 300);
ok('a fish becomes a lot with its age in days', lot[0] === 'f' && lot[1] === 'bluestripesnapper' && lot[2] === 0.46 && Math.abs(lot[4] - 0.5) < 1e-9 && lot[5] === 'spear' && lot[7] === 'Bluestripe snapper', lot);
const back = C.itemOfLot(lot, 10, 600);
ok('a received lot keeps its age against the receiver\'s clock', back.caughtDay === 10 && Math.abs(back.caughtTime) < 1e-6 && back.weight === 0.46 && !('id' in back), back);
{
  const s = createGameState(); s.g.day = 10; s.g.time = 600;
  const it = { ...back, id: 1 };
  const s0 = createGameState(); s0.g.day = 4; s0.g.time = 300;
  ok('so its freshness is the same for both players', Math.abs(s.freshness(it) - s0.freshness(fish)) < 1e-9, [s.freshness(it), s0.freshness(fish)]);
}
const loot = C.lotOfItem({ speciesId: 'loot-find-3', name: 'A brass compass', length: 0.1, weight: 0.1, loot: 'find-3', caughtDay: 1, caughtTime: 0 }, 1, 0);
ok('a find keeps its loot mark', loot[6] === 'find-3' && C.itemOfLot(loot, 1, 0).loot === 'find-3');
for (const L of [lot, loot, C.lotOfPart('keel', 2), C.lotOfItem({ ...fish, name: 'A very long name that goes on and on past any sensible length for a fish' }, 4, 300)]) {
  const s = C.lotToStr(L);
  ok(`on the wire as one string of 64 characters at most (${L[0]} ${L[1]})`, s.length <= 64 && JSON.stringify(C.lotFromStr(s).slice(0, 7)) === JSON.stringify(L.slice(0, 7)), [s.length, s]);
}
ok('bad lots are refused', [null, 'x', ['f'], ['f', 'a b', 1, 1, 0], ['f', 'sardine', -1, 1, 0], ['f', 'sardine', 1e9, 1, 0], ['p', 'nothing', 1], ['p', 'keel', 9], ['p', 'toString', 1], ['z', 'keel', 1]].every((x) => C.cleanLot(x) === null));
ok('a part is checked against the shipyard', JSON.stringify(C.cleanLot(['p', 'keel', 3])) === '["p","keel",3]' && C.lotFromStr('p|keel|4') === null);
ok('labels in plain words', C.lotLabel(lot) === 'Bluestripe snapper, 0.5 kg' && C.lotLabel(['p', 'keel', 2]) === 'Deep keel (keel and ballast)' && C.lotLabel(['f', 'tuna', 120, 2, 0, '', 0, 'Yellowfin tuna']) === 'Yellowfin tuna, 120 kg');

// ── fair prices
const market = { price: (it) => 5 + Math.round(it.weight * 10) };
ok('without economy.js: the market\'s price', C.fairPrice(lot, { market }) === 10);
ok('with economy.js: its price wins', C.fairPrice(lot, { market, economy: { priceOf: (it) => 42.4 } }) === 42 && C.fairPrice(lot, { market, economy: { price: () => 7 } }) === 7);
ok('an economy that has no price for it falls back on the market', C.fairPrice(lot, { market, economy: { priceOf: () => NaN } }) === 10);
ok('a boat part: half its shipyard price', C.fairPrice(['p', 'keel', 2]) === Math.round(PARTS.keel.levels[1].price * T.partResale));
ok('prices are whole coins in range', C.cleanPrice(-5) === 0 && C.cleanPrice('12.6') === 13 && C.cleanPrice(1e12) === T.priceMax && C.cleanPrice('x') === 0);
ok('a Creative sandbox trades only with another', C.canTrade(true, true) && C.canTrade(false, false) && !C.canTrade(true, false) && !C.canTrade(false, 1));

// ── the book
const B = C.emptyBook();
for (let i = 1; i <= T.maxOffers; i++) ok(`offer ${i} goes in`, C.bookOffer(B, { id: i, from: 'pA', to: 'pB', lot, price: 10 + i, name: 'Ana' }).ok);
ok('the book holds a few offers at most (the presence budget)', !C.bookOffer(B, { id: 99, from: 'pA', to: 'pB', lot, price: 1 }).ok);
ok('the same offer sent twice goes in once', C.bookOffer(B, { id: 2, from: 'pA', to: 'pB', lot, price: 1 }).dup && B.offers.length === T.maxOffers);
ok('you cannot sell to yourself', !C.emptyBook().offers.length && !C.bookOffer(C.emptyBook(), { id: 1, from: 'pA', to: 'pA', lot, price: 1 }).ok);
const taken = C.bookTake(B, 'pA', 3);
ok('an offer is taken once', taken && taken.price === 13 && C.bookTake(B, 'pA', 3) === null && B.offers.length === T.maxOffers - 1);
for (let i = 1; i <= T.maxStall; i++) C.bookStallPut(B, { id: 100 + i, owner: i % 2 ? 'pA' : 'pB', lot, price: i, name: i % 2 ? 'Ana' : 'Ben' });
ok('the stall holds a few lots at most', B.stall.length === T.maxStall && !C.bookStallPut(B, { id: 200, owner: 'pA', lot, price: 1 }).ok);
const sold = C.bookStallSell(B);
ok('the stall sells the oldest first and logs it', sold.id === 101 && B.sold[0] === 'Ana: Bluestripe snapper sold for 1 coins.' && B.stall.length === T.maxStall - 1, B.sold);
for (let i = 0; i < 4; i++) C.bookStallSell(B);
ok('the log keeps the last few lines', B.sold.length === T.soldLines);
ok('a lot is taken back by its owner only', C.bookStallTake(B, 'pA', 106) === null && C.bookStallTake(B, 'pB', 106).id === 106 && B.stall.length === 0);
C.bookStallPut(B, { id: 300, owner: 'pB', lot, price: 4, name: 'Ben' }); C.bookOffer(B, { id: 50, from: 'pB', to: 'pA', lot, price: 2, name: 'Ben' });
const dropped = C.bookDropPeer(B, 'pB');
ok('a player who leaves takes their offers and lots, and offers made to them go too', dropped.stall.length === 1 && dropped.offers.length === T.maxOffers && !B.offers.length && !B.stall.length, { o: dropped.offers.length, s: dropped.stall.length });
// on the wire and back
const B2 = C.emptyBook();
C.bookOffer(B2, { id: 1, from: 'peer-aaaaaaaa', to: 'peer-bbbbbbbb', lot, price: 30, name: 'Ana' });
C.bookStallPut(B2, { id: 2, owner: 'peer-bbbbbbbb', lot: C.lotOfPart('keel', 1), price: 300, name: 'Ben' });
B2.sold.push('Ben: Sardine, 0.1 kg sold for 2 coins.');
const w = C.encodeBook(B2, 'peer-aaaaaaaa:1', [['1.1', 'peer-bbbbbbbb', 'item', 0, 0, 'Ana', lot]]);
const B3 = C.decodeBook(JSON.parse(JSON.stringify(w)));
ok('the book survives the wire', JSON.stringify(B3.offers) === JSON.stringify(B2.offers) && JSON.stringify(B3.stall) === JSON.stringify(B2.stall) && B3.sold.length === 1);
ok('a damaged book from the wire is cleaned', C.decodeBook({ p: ['a', 'b'], o: [[1, 0, 1, ['f', 'bad name!', 1, 1, 0], 3], [2, 0, 7, lot, 3]], s: [null, [1, 5, lot, 1], [2, 'a', lot, 1]], l: [3] }).offers.length === 0 && C.decodeBook(null).stall.length === 0);
{   // a full book stays small (the host's presence budget is 3 KiB for everything)
  const F = C.emptyBook(), long = C.lotOfItem({ ...fish, name: 'Bluestripe snapper with a long name' }, 4, 300), pid = 'p'.repeat(36);
  for (let i = 0; i < T.maxOffers; i++) C.bookOffer(F, { id: i + 1, from: pid + 'a', to: pid + 'b', lot: long, price: 99999, name: 'Sixteen letters!' });
  for (let i = 0; i < T.maxStall; i++) C.bookStallPut(F, { id: 100 + i, owner: pid + 'a', lot: long, price: 99999, name: 'Sixteen letters!' });
  for (let i = 0; i < 6; i++) { C.bookStallPut(F, { id: 900 + i, owner: pid + 'a', lot: long, price: 99999, name: 'Sixteen letters!' }); C.bookStallSell(F); }
  ok('a sale line fits a presence string', F.sold.every((l) => l.length <= 64), F.sold);
  const n = JSON.stringify(C.encodeBook(F, pid + ':1', [])).length;
  ok('a full book (long ids and names) is under 1.5 KB', n < 1500, `${n} bytes`);
}
// deliveries
const seen = new Set();
const dd = { d: [['1.1', 'me', 'item', 0, 0, 'Ana', lot], ['1.2', 'other', 'item', 0, 0, 'Ana', lot], ['1.3', 'me', 'paid', 12.6, 4, 'Ben', null], ['1.4', 'me', 'item', 0, 0, 'Ana', ['p', 'nothing', 1]]] };
const got = C.decodeDeliveries(dd, 'me', seen);
ok('deliveries: only mine, each once', got.length === 3 && got[0].lot[1] === 'bluestripesnapper' && got[1].coins === 13 && got[1].ref === 4 && got[2].lot === null && C.decodeDeliveries(dd, 'me', seen).length === 0, got.map((g) => g.gid));
// the save
ok('an old save has an empty gift crate', JSON.stringify(C.migrateTrade(undefined)) === JSON.stringify(C.emptyTrade()));
const mt = C.migrateTrade({ inbox: [{ lot, from: 'Ana', day: 3 }, { lot: ['p', 'bad', 1] }, null], esc: [{ id: 4, w: 's', lot, price: 7 }, { id: 5, w: 'zz', lot: C.lotOfPart('keel', 1), price: -3 }], n: 6 });
ok('a damaged trade record is cleaned', mt.inbox.length === 1 && mt.esc.length === 2 && mt.esc[1].w === 'o' && mt.esc[1].price === 0 && mt.n === 6, mt);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

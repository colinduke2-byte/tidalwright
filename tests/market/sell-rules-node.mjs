// The fish market's sell rules and the bag's sorting, no browser.
//   node --import ./tests/zone/on-index.mjs tests/market/sell-rules-node.mjs
// SH-05 what an order or a job is waiting for, and what counts as a find; SH-09 the bag's sort orders.
import { wantedFor, isFind } from '../../market.js';
import { sortItems, SORTS } from '../../inventory-ui.js';
import { POSTERS } from '../../cooking.js';
import { MARKET_TEXT as MT } from '../../shop-text.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };

// ---- wantedFor
{
  const fishPoster = POSTERS.find((p) => p.want.fish), lootPoster = POSTERS.find((p) => p.want.loot);
  const g = { day: 5, cook: { orders: { act: [{ id: fishPoster.id, due: 6 }], done: [] } } };
  ok('a fish a taken poster asks for is wanted, in the poster\'s name', wantedFor({ speciesId: fishPoster.want.fish }, g) === MT.wantedOrder(fishPoster.who), wantedFor({ speciesId: fishPoster.want.fish }, g));
  ok('another fish is not', wantedFor({ speciesId: 'sardine-not-wanted' }, g) === '');
  ok('a poster past its day no longer holds a fish back', wantedFor({ speciesId: fishPoster.want.fish }, { ...g, day: 7 }) === '');
  ok('a find a poster asks for is wanted too', wantedFor({ speciesId: lootPoster.want.loot }, { day: 1, cook: { orders: { act: [{ id: lootPoster.id, due: 3 }] } } }) !== '');
  const jobs = { day: 2, town: { m: { act: [{ k: 'n', sp: 'snapper', title: 'Bring two snappers.', due: 4 }, { k: 'loot', loot: 'pearl', title: 'Find a pearl', due: 4 }] } } };
  ok('a fish a job asks for is wanted, with the job\'s title', wantedFor({ speciesId: 'snapper' }, jobs) === MT.wantedJob('Bring two snappers'), wantedFor({ speciesId: 'snapper' }, jobs));
  ok('a job\'s find is wanted', wantedFor({ speciesId: 'loot-pearl' }, jobs) !== '');
  ok('no orders and no jobs: nothing is wanted', wantedFor({ speciesId: 'snapper' }, { day: 1 }) === '' && wantedFor(null, jobs) === '');
  ok('a broken record does not throw', wantedFor({ speciesId: 'snapper' }, { day: 1, cook: { orders: { act: [null, { id: 'nobody' }] } }, town: { m: { act: [null] } } }) === '');
}

// ---- isFind
ok('treasure and stall goods are finds, fish are not', isFind({ loot: true }) && isFind({ loot: 'pearl', method: 'found' }) && isFind({ method: 'found' }) && !isFind({ method: 'rod' }) && !isFind(null));

// ---- the bag's sort orders
{
  const it = [
    { id: 1, name: 'Snapper', weight: 3, v: 30, f: 0.9 },
    { id: 2, name: 'Sardine', weight: 0.1, v: 4, f: 0.5 },
    { id: 3, name: 'Tuna', weight: 90, v: 135, f: 1 },
    { id: 4, name: 'Snapper', weight: 2, v: 40, f: 0.7 },
  ];
  const o = (by) => sortItems(it, by, { value: (x) => x.v, fresh: (x) => x.f }).map((x) => x.id).join('');
  ok('five sort orders', SORTS.join() === 'caught,value,weight,fresh,kind');
  ok('caught keeps the order they came in', o('caught') === '1234');
  ok('value: the most valuable first', o('value') === '3412', o('value'));
  ok('weight: the heaviest first', o('weight') === '3142', o('weight'));
  ok('freshness: the least fresh first (sell or eat those first)', o('fresh') === '2413', o('fresh'));
  ok('kind: each species together, the best of each first', o('kind') === '2413', o('kind'));
  ok('sorting never changes the list it was given', it.map((x) => x.id).join('') === '1234');
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

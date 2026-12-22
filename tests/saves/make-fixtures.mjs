// Writes the save fixtures in tests/saves/fixtures/ from base-fresh.json (a real new-game save written by the game).
// Run only to regenerate them: node tests/saves/make-fixtures.mjs   (the fixtures are committed; the tests read them as they are)
import { readFileSync, writeFileSync } from 'node:fs';
const DIR = new URL('./fixtures/', import.meta.url).pathname;
const base = JSON.parse(readFileSync(DIR + 'base-fresh.json', 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const put = (name, v) => writeFileSync(DIR + name, typeof v === 'string' ? v : JSON.stringify(v, null, 1) + '\n');
const fish = (id, speciesId, name, weight, length, day) => ({ id, speciesId, name, length, weight, method: 'rod', caughtDay: day, caughtTime: 400 });

put('fresh.json', base);

// A mid-game save: two boats owned, a full bag and a heavy hold, journal entries, found places, upgrades.
const mid = clone(base);
Object.assign(mid, { money: 1840, day: 12, time: 9.5 / 24 * 1200 });
mid.upgrades = { rod: 2, spear: 1, fins: 1, sails: 1, hold: 2, bag: 1 };
mid.stats = { caught: 41, sold: 29, earned: 2310, best: { greysnapper: 3.4, spanishmackerel: 5.1, bluestripedgrunt: 0.6 } };
mid.bag = Array.from({ length: 9 }, (_, i) => fish(i + 1, ['greysnapper', 'bluestripedgrunt', 'spanishmackerel'][i % 3], ['Grey snapper', 'Bluestriped grunt', 'Spanish mackerel'][i % 3], 0.5 + i * 0.3, 30 + i * 3, 12));
mid.hold = Array.from({ length: 6 }, (_, i) => fish(20 + i, 'spanishmackerel', 'Spanish mackerel', 3 + i * 0.5, 70 + i, 11));
mid.found = { 'place:temple': 5, 'place:bell': 9, 'place:seacave': 11 };
mid.waypoint = { x: 1200, z: -800 };
mid.journal = { s: ['greysnapper'], e: { 'enc-dolphins': 2 }, r: [], p: { greysnapper: [3, 5, 4, 3400, 61, 8], spanishmackerel: [6, 9, 3, 5100, 80, 10], bluestripedgrunt: [2, 2, 6, 600, 28, 7] }, h: null };
mid.yard.tier = 1; mid.yard.owned = [0, 1];
mid.yard.fleet['1'] = { up: {}, look: {}, name: 'Second wind', wear: { hull: 0.1, sail: 0.05 }, hold: [fish(30, 'greysnapper', 'Grey snapper', 1.2, 41, 12)] };
mid.deck.boats['1'] = { look: {}, paid: {} }; mid.own.boats['1'] = { look: {}, paid: {} }; mid.flags.boats['1'] = { look: {}, paid: {} };
mid.dmg.boats['1'] = { water: 0, holes: 0, fray: 0 };
mid.world = { boat: { x: base.world.boat.x, z: base.world.boat.z, heading: 2.0, anchor: 1, reef: 1 }, player: { mode: 'helm', x: base.world.player.x, z: base.world.player.z, facing: 0 } };
mid.skills.p = { sailing: 120, fishing: 340, diving: 60, cooking: 0, spotting: 20 };
mid.contests = { paid: [], wins: 1, played: 2 };
mid.seasons = { v: 1, off: 0, fest: {}, seen: {} };
mid.caves = { finds: { seacave: 11 } };
mid.landlife = { v: 1, seen: { 'land-crab': 4 } };
mid.achievements = { 'first-catch': 1 };
mid.firstHour = { v: 1, step: 3, done: false };
put('midgame.json', mid);

// An old save: no version, no money-era fields, species that later left the home sea, none of the newer systems.
const old = { money: 310, time: 300, day: 4, upgrades: { rod: 1 }, bag: [fish(1, 'napoleonwrasse', 'Humphead wrasse', 9, 90, 3), fish(2, 'bluestripesnapper', 'Bluestripe snapper', 0.7, 28, 4)], hold: [],
  stats: { caught: 6, sold: 4, earned: 150, best: { napoleonwrasse: 9, emperorangel: 0.4 } }, found: {},
  journal: { s: ['regalangel'], e: {}, r: [], p: { napoleonwrasse: [1, 1, 3, 9000, 90, 3] }, h: null } };
put('old-version.json', old);

// A save from before the newer systems: the caves, seasons, contests, land animals, achievements and first-hour fields are all absent.
const miss = clone(mid);
for (const k of ['caves', 'seasons', 'contests', 'landlife', 'achievements', 'firstHour']) delete miss[k];
put('missing-newer.json', miss);

// A save with fields this build has never heard of, at the top and inside known records.
const extra = clone(mid);
extra.futureSystem = { v: 7, list: [1, 2, 3], nested: { a: null } };
extra.upgrades.telescope = 2; extra.stats.hoursPlayed = 12.5; extra.journal.zz = ['x'];
extra.bag[0].colour = 'silver';
put('unknown-extra.json', extra);

// A Creative-mode save (its own key). Money is the sandbox purse; mode.unlocked is set.
const cre = clone(base);
Object.assign(cre, { money: 1000000, day: 5 }); cre.mode = { id: 'creative', wx: 'calm', freeze: 1, unlocked: 1 };
cre.upgrades = { rod: 3, spear: 3, fins: 3, sails: 3, hold: 3, bag: 3 };
put('creative.json', cre);

// Damaged and refused saves, as the raw text that would sit in localStorage.
put('damaged-truncated.json', JSON.stringify(mid).slice(0, 700));
put('damaged-garbage.json', '{"money": 12, "bag": [oops');
put('damaged-null.json', 'null');
put('damaged-bag-null.json', { ...clone(base), money: 99, bag: [null, { id: 4 }] });   // valid JSON, but a fish entry is null
const newer = clone(mid); newer.version = 5;   // one past SAVE_VERSION (4 since the seas are one; it was 2, 3, then 4, when the current version was lower)
newer.money = 4242; newer.brandNew = { x: 1 };
put('newer-version.json', newer);
console.log('fixtures written to ' + DIR);

// Writes the old-save fixtures in tests/saves/fixtures/history/ by running the game's own state.js from git history.
// Run only to regenerate them (needs the repository's git history):  node tests/saves/make-history.mjs
// The fixtures are committed; tests/saves/migrate-node.mjs reads them as they are and never needs git.
//
// Each era is a commit that changed what state.js saves. The save is made by that commit's own createGameState(), filled the
// way the game of that day filled it, so the text is a real save of that format (not a guess at one).
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = new URL('../../', import.meta.url).pathname;
const OUT = new URL('./fixtures/history/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const show = (c, f) => execFileSync('git', ['show', `${c}:${f}`], { cwd: ROOT, encoding: 'utf8' });
const fish = (id, speciesId, name, weight, length, day) => ({ id, speciesId, name, length, weight, method: 'rod', caughtDay: day, caughtTime: 400 });

const ERAS = [
  { file: 'v1-demo1.json', commit: 'c44a069', note: 'Demo 1: money, bag, hold, stats, world',
    fill: (g) => { Object.assign(g, { money: 310, day: 4, time: 400 }); g.upgrades.rod = 1; g.stats = { caught: 6, sold: 4, earned: 150, best: { napoleonwrasse: 9, greysnapper: 2.1 } };
      g.bag = [fish(1, 'napoleonwrasse', 'Humphead wrasse', 9, 90, 3), fish(2, 'greysnapper', 'Grey snapper', 2.1, 41, 4)]; g.world = { boat: { x: 40, z: 120, heading: 1.2 }, player: { mode: 'helm', x: 40, z: 120, facing: 0 } }; } },
  { file: 'v1-map.json', commit: '75afc93', note: 'the map: explored (fog of war) and a waypoint',
    fill: (g) => { Object.assign(g, { money: 620, day: 7 }); g.explored = 'e1:50:0:AAECAwQ='; g.waypoint = { x: 1200, z: -800 }; g.stats.caught = 14; g.hold = [fish(3, 'bluestripesnapper', 'Bluestripe snapper', 0.7, 28, 6)]; g.world = { boat: { x: 900, z: -300, heading: 2.2 }, player: { mode: 'helm', x: 900, z: -300, facing: 0 } }; } },
  { file: 'v1-phase3.json', commit: '4509ec7', note: 'Phase 3: found places and pickups',
    fill: (g) => { Object.assign(g, { money: 1500, day: 11 }); g.explored = 'e1:50:0:AAECAwQFBgc='; g.waypoint = null; g.found = { 'place:temple': 5, 'place:bell': 9 }; g.upgrades = { rod: 2, spear: 1, fins: 1, sails: 1, hold: 1, bag: 1 };
      g.bag = [fish(4, 'emperorangel', 'Emperor angelfish', 0.4, 24, 10), fish(5, 'peacockgrouper', 'Peacock hind', 1.1, 33, 10)]; g.world = { boat: { x: -300, z: 700, heading: 0.4 }, player: { mode: 'walk', x: -290, z: 705, facing: 1 } }; } },
  { file: 'v1-phase4.json', commit: '73553fb', note: 'Phase 4: the boat has its anchor and reef state in world',
    fill: (g) => { Object.assign(g, { money: 2100, day: 15 }); g.found = { 'place:temple': 5, 'place:seacave': 12 }; g.explored = 'e1:50:0:AAECAwQFBgcICQ=='; g.world = { boat: { x: 300, z: 220, heading: 3.0, anchor: 1, reef: 2 }, player: { mode: 'helm', x: 300, z: 220, facing: 0 } }; g.stats = { caught: 33, sold: 20, earned: 1900, best: { regalangel: 3.2 } }; g.hold = [fish(6, 'regalangel', 'Regal angelfish', 3.2, 50, 14)]; } },
  { file: 'v1-phase8.json', commit: '7caf09e', files: ['species/legacy.js'], note: 'Phase 8: the last build before the Steam saves; species lists may still name the Indo-Pacific ids',
    fill: (g) => { Object.assign(g, { money: 5200, day: 31 }); g.found = { 'place:temple': 5, 'place:seacave': 12, 'place:bell': 20 }; g.waypoint = { x: 10, z: 20 }; g.world = { boat: { x: 10, z: 20, heading: 0.1, anchor: 0, reef: 0 }, player: { mode: 'helm', x: 10, z: 20, facing: 0 } };
      g.stats = { caught: 120, sold: 95, earned: 8800, best: { napoleonwrasse: 14, greysnapper: 3 } }; g.bag = [fish(7, 'napoleonwrasse', 'Humphead wrasse', 14, 110, 30)]; g.hold = [fish(8, 'bluestripesnapper', 'Bluestripe snapper', 0.9, 30, 30)];
      g.journal = { s: ['napoleonwrasse', 'greysnapper'], e: {}, r: [], p: { napoleonwrasse: [3, 5, 4, 14000, 110, 30] }, h: null }; } },
];

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
const tmp = join(tmpdir(), 'tw-history-' + process.pid);
for (const era of ERAS) {
  const dir = join(tmp, era.commit);
  mkdirSync(join(dir, 'species'), { recursive: true });
  writeFileSync(join(dir, 'state.js'), show(era.commit, 'state.js'));
  for (const f of era.files ?? []) writeFileSync(join(dir, f), show(era.commit, f));
  const M = await import(pathToFileURL(join(dir, 'state.js')).href);
  store.clear();
  const S = M.createGameState();
  S.newGame(); era.fill(S.g); S.save();
  const text = store.get(M.SAVE_KEY);
  writeFileSync(OUT + era.file, JSON.stringify(JSON.parse(text), null, 1) + '\n');
  console.log(`wrote ${era.file}  (${era.commit}: ${era.note}, version ${JSON.parse(text).version})`);
}
rmSync(tmp, { recursive: true, force: true });

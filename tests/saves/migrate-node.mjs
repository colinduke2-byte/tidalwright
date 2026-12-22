// Save versions, migration and backups (node only): node --import ./tests/zone/on-index.mjs tests/saves/migrate-node.mjs
// Every older save shape the game has written (tests/saves/fixtures/history/*, made from git history by make-history.mjs, plus the
// unversioned old-version.json) is loaded by the real state.js, migrated step by step, and checked. Then the rolling backups.
import { readFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { createGameState, SAVE_KEY, SAVE_VERSION } from '../../state.js';
import { STEPS, migrateSave, versionOf, refusedVersion } from '../../save-migrate.js';
import { readFog } from '../../one-save.js';
import { createSaveStore, BACKUP_KEEP, backupKey, BEFORE_UPDATE_KEY, BACKUP_EVERY_MS } from '../../save-store.js';
const require = createRequire(import.meta.url);

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const fx = (f) => readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8');
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };

ok('the save version is 4 and there is one step for each version before it', SAVE_VERSION === 4 && STEPS.length === SAVE_VERSION);

// ---- every older shape ----
const SHAPES = [
  { file: 'old-version.json', from: 0, what: 'no version at all' },
  { file: 'history/v1-demo1.json', from: 1, what: 'Demo 1' },
  { file: 'history/v1-map.json', from: 1, what: 'the map (explored, waypoint)' },
  { file: 'history/v1-phase3.json', from: 1, what: 'Phase 3 (found places)' },
  { file: 'history/v1-phase4.json', from: 1, what: 'Phase 4 (anchor and reef in world)' },
  { file: 'history/v1-phase8.json', from: 1, what: 'Phase 8 (the last build before Steam saves)' },
  { file: 'history/v2-home.json', from: 2, what: 'Phase 10 (the last build before regions)' },
  { file: 'midgame.json', from: 1, what: 'a recent mid-game save' },
];
const OLD_SPECIES = ['napoleonwrasse', 'emperorangel', 'regalangel', 'peacockgrouper', 'bluestripesnapper'];
for (const sh of SHAPES) {
  const text = fx(sh.file), old = JSON.parse(text);
  const kept = []; const S = createGameState();
  store.clear(); store.set(SAVE_KEY, text); S.store = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, v); }, removeItem: (k) => { store.delete(k); }, keepOriginal: (k, t) => kept.push([k, t]) };
  const loaded = S.load(), g = S.g, tag = `${sh.file} (${sh.what}): `;
  ok(tag + 'the save is at the version it was written at', versionOf(old) === sh.from, String(old.version));
  ok(tag + 'loads', loaded === true);
  ok(tag + 'comes out at the current version', g.version === SAVE_VERSION);
  ok(tag + 'money, day, time and the fish stats are kept', g.money === old.money && g.day === old.day && g.time === old.time && g.stats.caught === old.stats.caught && g.stats.earned === old.stats.earned);
  ok(tag + 'the upgrades are all there', ['rod', 'spear', 'fins', 'sails', 'hold', 'bag'].every((k) => Number.isFinite(g.upgrades[k])) && g.upgrades.rod === (old.upgrades?.rod ?? 0));
  ok(tag + 'every fish in the bag and the hold is kept, with its id', g.bag.length === (old.bag ?? []).length && g.hold.length === (old.hold ?? []).length && g.bag.every((f, i) => f.id === old.bag[i].id));
  ok(tag + 'the map, places and world have the shape the game reads', typeof g.explored === 'string' && (g.waypoint === null || (Number.isFinite(g.waypoint.x) && Number.isFinite(g.waypoint.z))) && g.found && typeof g.found === 'object' && !Array.isArray(g.found) && (g.world === null || typeof g.world === 'object'));
  if (old.found) ok(tag + 'found places are kept', JSON.stringify(g.found) === JSON.stringify(old.found));
  if (old.waypoint) ok(tag + 'the waypoint is kept', g.waypoint.x === old.waypoint.x && g.waypoint.z === old.waypoint.z);
  if (old.world) ok(tag + 'the boat and player place are kept (anchor and reef too, where the save had them)', JSON.stringify(g.world.boat) === JSON.stringify(old.world.boat) && JSON.stringify(g.world.player) === JSON.stringify(old.world.player));
  if (old.world) ok(tag + 'the world is marked as the home sea (region 0) at origin 0, positions unchanged', g.world.region === 'home' && g.world.origin.ix === 0 && g.world.origin.iz === 0);
  ok(tag + 'no voyage, and an empty chart', g.voyage === null && Object.keys(g.chart.regions).length === 0 && g.chart.log.length === 0);
  if (old.waypoint) ok(tag + 'the waypoint is marked home', g.waypoint.region === 'home');
  const allFish = [...g.bag, ...g.hold], names = JSON.stringify([allFish, g.stats.best, g.journal ?? null]);
  ok(tag + 'no Indo-Pacific species id is left (Phase 8 moves)', OLD_SPECIES.every((id) => !names.includes('"' + id + '"')));
  ok(tag + 'a catch after loading gets a new fish id above every old one', (() => { const top = Math.max(0, ...allFish.map((f) => f.id)); const where = S.addCatch({ speciesId: 'wahoo', name: 'Wahoo', length: 0.8, weight: 4, method: 'rod' }, { nearBoat: true }); const n = where === 'hold' ? S.g.hold.at(-1) : S.g.bag.at(-1); return !!where && n.id > top; })());
  ok(tag + 'the older text is kept once, as it was, before any save over it', kept.length === 1 && kept[0][0] === SAVE_KEY && kept[0][1] === text);
  ok(tag + 'loading did not overwrite the stored save', store.get(SAVE_KEY) === text);
  S.save();
  const saved = JSON.parse(store.get(SAVE_KEY));
  ok(tag + 'the next save is written at the current version', saved.version === SAVE_VERSION);
  const T = createGameState(); T.store = S.store; ok(tag + 'and loads again to the same game (no more steps, no more copies)', T.load() && JSON.stringify(T.g) === JSON.stringify(S.g) && kept.length === 1);
  ok(tag + 'migrating twice is the same as once', JSON.stringify(migrateSave(JSON.parse(JSON.stringify(g)), createGameState().g)) === JSON.stringify(g));
}

// ---- step by step ----
{
  const base = createGameState().g, old = JSON.parse(fx('old-version.json'));
  const trail = []; let cur = old;
  for (let v = versionOf(old); v < SAVE_VERSION; v++) { cur = { ...STEPS[v](cur, base), version: v + 1 }; trail.push(v + '->' + (v + 1)); }
  ok('an unversioned save goes 0->1, 1->2, 2->3 then 3->4', trail.join() === '0->1,1->2,2->3,3->4');
  const whole = migrateSave(JSON.parse(fx('old-version.json')), base);
  ok('the steps by hand match migrateSave (apart from the species moves that always run)', whole.version === cur.version && whole.money === cur.money && whole.day === cur.day && Object.keys(whole).sort().join() === Object.keys(cur).sort().join());
  const one = migrateSave(JSON.parse(fx('history/v1-phase3.json')), base);
  ok('a version 1 save takes the last three steps', one.version === 4 && one.found['place:temple'] === 5);
  const two = migrateSave(JSON.parse(fx('history/v2-home.json')), base);
  ok('a version 2 save takes the last two steps', two.version === 4);
}
const sameFog = (a, b) => { const A = readFog(a), B = readFog(b); return a === b || !!A && !!B && A.cells.every(([x, z]) => B.cells.some(([p, q]) => Math.abs(p - x) < 1 && Math.abs(q - z) < 1)) && A.islands.join() === B.islands.join() && A.zones.join() === B.zones.join(); };   // (the one sea's map is a wider square: one-save.js)
// ---- the 2 -> 3 step (regions, docs/PHASE11.md section 7) ----
{
  const base = createGameState().g, v2 = JSON.parse(fx('history/v2-home.json'));
  const g = migrateSave(JSON.parse(fx('history/v2-home.json')), base);
  ok('v2-home: the version is 4', v2.version === 2 && g.version === 4);
  ok('v2-home: the world is region home at origin 0 and the boat, player and rig are unchanged', g.world.region === 'home' && g.world.origin.ix === 0 && g.world.origin.iz === 0 && JSON.stringify(g.world.boat) === JSON.stringify(v2.world.boat) && JSON.stringify(g.world.player) === JSON.stringify(v2.world.player));
  ok('v2-home: the waypoint keeps its place and is marked home', g.waypoint.x === v2.waypoint.x && g.waypoint.z === v2.waypoint.z && g.waypoint.region === 'home');
  ok('v2-home: the ship\'s boat keeps its place and is marked home', g.shipsBoat.region === 'home' && g.shipsBoat.x === v2.shipsBoat.x && g.shipsBoat.z === v2.shipsBoat.z && g.shipsBoat.h === v2.shipsBoat.h && g.shipsBoat.tier === v2.shipsBoat.tier && g.shipsBoat.out === 1);
  ok('v2-home: the trails keep their found marks and positions and are marked home', g.trails.region === 'home' && JSON.stringify(g.trails.pos) === JSON.stringify(v2.trails.pos) && JSON.stringify(g.trails.found) === JSON.stringify(v2.trails.found));
  ok('v2-home: no voyage, an empty chart, every place of the home map still known, and everything else untouched', g.voyage === null && JSON.stringify(g.chart) === '{"regions":{},"log":[]}' && sameFog(v2.explored, g.explored) && JSON.stringify(g.bag) === JSON.stringify(v2.bag) && g.money === v2.money);
  // a save with none of those parts stays without them (nothing is invented)
  const bare = migrateSave({ version: 2, money: 5 }, base);
  ok('a save with no world, waypoint, boat or trails gets none made up', !bare.world && !bare.waypoint && !('shipsBoat' in bare && bare.shipsBoat) && !('trails' in bare && bare.trails));
  // the v3 sea save takes the last step: off the shore she was nearest to in the one sea, the voyage over, and a spare copy kept (every region: tests/oneworld/saves-node.mjs)
  const text = fx('history/v3-sea.json'), s3 = JSON.parse(text), kept = [];
  const S = createGameState(); store.clear(); store.set(SAVE_KEY, text); S.store = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k), keepOriginal: (k, t) => kept.push([k, t]) };
  ok('v3-sea: loads at the current version, and the old text is kept once', S.load() === true && S.g.version === 4 && kept.length === 1 && kept[0][1] === text);
  ok('v3-sea: she lies in the home sea, the voyage over, the log, the money, the day and the trails kept', S.g.world.region === 'home' && S.g.world.origin.ix === 0 && S.g.world.origin.iz === 0 && Math.hypot(S.g.world.boat.x, S.g.world.boat.z) < 21000 && S.g.voyage === null && S.g.chart.log.length === s3.chart.log.length && S.g.money === s3.money && S.g.day === s3.day && S.g.waypoint.region === 'home' && JSON.stringify(S.g.trails) === JSON.stringify(s3.trails));
  S.save(); ok('v3-sea: saving and loading again is the same game', (() => { const T = createGameState(); T.store = S.store; return T.load() && JSON.stringify(T.g) === JSON.stringify(S.g); })());
  ok('v3-sea: migrating again changes nothing', JSON.stringify(migrateSave(JSON.parse(JSON.stringify(S.g)), base)) === JSON.stringify(S.g));
  const bad = migrateSave({ version: 2, world: { boat: { x: 1, z: 2, heading: 0 }, region: 7, origin: { ix: 'a' } }, waypoint: { x: 1, z: 2, region: 4 }, voyage: 'x', chart: { regions: [], log: 'q' } }, base);
  ok('damaged region fields are repaired to the home sea', bad.world.region === 'home' && bad.world.origin.ix === 0 && bad.waypoint.region === 'home' && bad.voyage === null && Array.isArray(bad.chart.log) && !Array.isArray(bad.chart.regions));
}
// ---- repairs in the 1 -> 2 step ----
{
  const base = createGameState().g;
  const bad = migrateSave({ version: 1, money: 'a lot', time: null, day: NaN, upgrades: 5, stats: [1], bag: 'x', hold: null, explored: 12, waypoint: { x: 'n', z: 1 }, found: [1, 2], world: 'sea', achievements: [], achProg: 'x' }, base);
  ok('loose containers become the right shape', bad.money === base.money && bad.time === base.time && bad.day === base.day && bad.upgrades.rod === 0 && Array.isArray(bad.bag) && bad.hold.length === 0 && bad.explored === '' && bad.waypoint === null && !Array.isArray(bad.found) && Object.keys(bad.found).length === 0 && bad.world === null && !Array.isArray(bad.achievements) && !Array.isArray(bad.achProg) && typeof bad.stats.best === 'object' && !Array.isArray(bad.stats.best));
  ok('no version, or a zero or negative one, counts as the oldest', versionOf({}) === 0 && versionOf(null) === 0 && versionOf({ version: 0 }) === 0 && versionOf({ version: -1 }) === 0 && versionOf({ version: 3 }) === 3 && migrateSave({ money: 3 }, base)?.version === SAVE_VERSION && migrateSave({ version: null, money: 3 }, base)?.version === SAVE_VERSION);
  ok('a version that is there but not a whole number is refused', ['1', '2', '3', 'x', 1.5, NaN, Infinity, true, [], {}, ' '].every((v) => migrateSave({ version: v, money: 5 }, base) === null && refusedVersion({ version: v })));
  ok('a version above the game\'s is refused, however it is written', [SAVE_VERSION + 1, 99, 1e9].every((v) => migrateSave({ version: v }, base) === null) && migrateSave({ version: SAVE_VERSION }, base) !== null);
  ok('state.load refuses them and leaves the stored text alone', ['"2"', '"3"', '1.5', 'true', '"x"'].every((v) => { const S = createGameState(); const text = `{"version":${v},"money":9}`; store.set(SAVE_KEY, text); S.store = { getItem: (k) => store.get(k) ?? null, setItem: (k, t) => store.set(k, t), removeItem: (k) => store.delete(k) }; return S.load() === false && store.get(SAVE_KEY) === text; }));
  ok('a save from a newer build is refused', migrateSave({ version: SAVE_VERSION + 1, money: 5 }, base) === null);
  ok('not a save at all is refused', migrateSave(null, base) === null && migrateSave([], base) === null && migrateSave('x', base) === null && migrateSave(7, base) === null);
  const mine = migrateSave({ version: 2, achievements: { 'back-to-water': 3 }, achProg: { sailedM: 90 }, yard: { tier: 4 }, brandNew: { x: 1 } }, base);
  ok('a current save keeps every module key it has, known or not', mine.achievements['back-to-water'] === 3 && mine.achProg.sailedM === 90 && mine.yard.tier === 4 && mine.brandNew.x === 1);
}
// ---- a current save is not copied, a failing copy never stops the load ----
{
  const S = createGameState(); store.clear(); S.newGame(); S.store = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k), keepOriginal: () => { throw new Error('disk'); } };
  S.save(); ok('every new save carries the version', JSON.parse(store.get(SAVE_KEY)).version === SAVE_VERSION);
  ok('a current save loads without a spare copy', createGameState().load !== undefined && (() => { let n = 0; const T = createGameState(); T.store = { ...S.store, keepOriginal: () => { n++; } }; return T.load() && n === 0; })());
  store.set(SAVE_KEY, fx('history/v1-map.json'));
  ok('an older save still loads when the spare copy fails', S.load() === true && S.g.version === SAVE_VERSION);
}

// ---- rolling backups in browser storage ----
function web({ quota = Infinity, now = { t: 1000 } } = {}) {
  const m = new Map();
  const local = { getItem: (k) => (m.has(k) ? m.get(k) : null), removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { const used = [...m].reduce((a, [kk, vv]) => a + (kk === k ? 0 : vv.length), 0); if (used + v.length > quota) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } m.set(k, String(v)); } };
  return { m, now, st: createSaveStore({ desktop: null, local, now: () => now.t }) };
}
{
  const { m, now, st } = web(), K = 'tidewright.save.v1';
  st.setItem(K, 's1');
  ok('the first save has nothing to back up', st.backups(K).every((x) => x === null) && m.get(K) === 's1');
  st.setItem(K, 's2');
  ok('the first save over it of this page load backs the old one up', st.backups(K)[0] === 's1');
  now.t += 60_000; st.setItem(K, 's3');
  ok('a minute later no new backup (the autosave runs every minute)', st.backups(K)[0] === 's1' && m.get(K) === 's3');
  for (const t of ['s4', 's5', 's6', 's7']) { now.t += BACKUP_EVERY_MS; st.setItem(K, t); }
  ok('each ten minutes a backup is rolled in: newest first, the last three kept', JSON.stringify(st.backups(K)) === JSON.stringify(['s6', 's5', 's4']) && BACKUP_KEEP === 3, JSON.stringify(st.backups(K)));
  ok('there is no fourth backup', !m.has(backupKey(K, 4)));
  ok('the save itself is the newest text', st.getItem(K) === 's7');
  st.removeItem(K);
  ok('deleting a save (New game) backs it up first', st.getItem(K) === null && st.backups(K)[0] === 's7');
  st.setItem('tidewright.photos.v1', 'p1'); now.t += BACKUP_EVERY_MS; st.setItem('tidewright.photos.v1', 'p2');
  ok('photo albums are not backed up', ![...m.keys()].some((k) => k.startsWith('tidewright.backup.tidewright.photos')));
  const C = 'tidewright.save.creative.v1'; st.setItem(C, 'c1'); st.setItem(C, 'c2');
  ok('the Creative sandbox save is backed up on its own', st.backups(C)[0] === 'c1' && st.backups(K)[0] === 's7');
  ok('an older-format save is kept as it was, once per save key', st.keepOriginal(K, 'ORIGINAL') === true && m.get(BEFORE_UPDATE_KEY(K)) === 'ORIGINAL' && st.keepOriginal('tidewright.photos.v1', 'x') === false);
}
{
  // space: the save wins over its backups
  const { m, now, st } = web({ quota: 1000 }), K = 'tidewright.save.v1';
  const big = (c) => c.repeat(300);
  st.setItem(K, big('a')); now.t += BACKUP_EVERY_MS; st.setItem(K, big('b')); now.t += BACKUP_EVERY_MS; st.setItem(K, big('c'));
  ok('when there is room for the save and one backup, the save is written and a backup is kept', st.getItem(K) === big('c') && st.backups(K).some((x) => x !== null));
  now.t += BACKUP_EVERY_MS; let threw = null; try { st.setItem(K, big('d')); } catch (e) { threw = e; }
  ok('when the backups do not fit they are dropped, never the save', !threw && st.getItem(K) === big('d'));
  const tooBig = web({ quota: 100 }); let t2 = null; try { tooBig.st.setItem(K, 'z'.repeat(500)); } catch (e) { t2 = e; }
  ok('a save that cannot fit even alone still fails, as before, so the game can say so', !!t2 && t2.name === 'QuotaExceededError');
  const orig = web({ quota: 400 }); orig.st.setItem(K, 'x'.repeat(100));
  ok('the spare copy of an older save is skipped when there is no room (no throw)', orig.st.keepOriginal(K, 'y'.repeat(900)) === false);
}

{
  // quota on ANY key frees backups, oldest first, only as many as needed
  const { m, now, st } = web({ quota: 500 }), K = 'tidewright.save.v1';
  const f = (c, n = 100) => c.repeat(n);
  st.setItem(K, f('a')); now.t += BACKUP_EVERY_MS; st.setItem(K, f('b')); now.t += BACKUP_EVERY_MS; st.setItem(K, f('c')); now.t += BACKUP_EVERY_MS; st.setItem(K, f('d'));
  const before = st.backups(K).filter(Boolean).length;
  ok('setup: three rolling backups and the save fill the space', before === 3 && m.size === 4, String(m.size));
  st.setItem('tidewright.photos.v1', f('p', 150));
  const left = st.backups(K);
  ok('a photo album that does not fit frees the OLDEST backup only, and is written', st.getItem('tidewright.photos.v1') === f('p', 150) && left[2] === null && left[0] !== null && left[1] !== null, JSON.stringify(left.map((x) => x && x[0])));
  st.setItem('tidewright.birdposes.v1', f('q', 150));
  ok('a second album frees the next oldest, not all of them', st.getItem('tidewright.birdposes.v1') !== null && st.backups(K)[0] !== null && st.backups(K)[1] === null);
}
{
  // one failed backup write does not delete the others
  const { m, now, st } = web({ quota: 450 }), K = 'tidewright.save.v1';
  const f = (c) => c.repeat(100);
  st.setItem(K, f('a')); now.t += BACKUP_EVERY_MS; st.setItem(K, f('b')); now.t += BACKUP_EVERY_MS; st.setItem(K, f('c'));
  const had = st.backups(K).filter(Boolean).length;
  now.t += BACKUP_EVERY_MS; st.setItem(K, f('d'));
  const b = st.backups(K);
  ok('a backup that does not fit never deletes the ones already kept', had >= 2 && b.filter(Boolean).length >= 2 && m.get(K) === f('d'), JSON.stringify(b.map((x) => x && x[0])));
}
{
  // the before-update copy is the last thing to go, and keepOriginal says when it failed
  const { m, now, st } = web({ quota: 800 }), K = 'tidewright.save.v1';
  const f = (c) => c.repeat(100);
  st.setItem(K, f('a')); now.t += BACKUP_EVERY_MS; st.setItem(K, f('b')); now.t += BACKUP_EVERY_MS; st.setItem(K, f('c'));
  ok('keepOriginal reports true when kept', st.keepOriginal(K, f('o')) === true && m.get(BEFORE_UPDATE_KEY(K)) === f('o'));
  st.setItem('tidewright.photos.v1', f('p') + f('p') + f('p'));
  ok('room is made from the rolling backups before the before-update copy', m.get(BEFORE_UPDATE_KEY(K)) === f('o') && st.getItem('tidewright.photos.v1') !== null);
  st.setItem('tidewright.birdposes.v1', f('q').repeat(4));
  ok('the before-update copy goes only when nothing else is left to give', st.backups(K).every((x) => x === null) && st.getItem('tidewright.birdposes.v1') !== null);
  const tiny = web({ quota: 150 }); tiny.st.setItem(K, f('a'));
  ok('keepOriginal returns false when the copy cannot be kept, and the save is untouched', tiny.st.keepOriginal(K, f('o')) === false && tiny.m.get(K) === f('a') && !tiny.m.has(BEFORE_UPDATE_KEY(K)));
}
{
  // no storage at all
  const st = createSaveStore({ desktop: null, local: null });
  let threw = null; try { st.removeItem('tidewright.save.v1'); st.backups('tidewright.save.v1'); st.keepOriginal('tidewright.save.v1', 'x'); } catch (e) { threw = e; }
  let setThrew = false; try { st.setItem('tidewright.save.v1', 'x'); } catch (e) { setThrew = true; }
  ok('blocked storage: backups and spare copies do nothing, and a save still fails as before', !threw && setThrew);
}
// ---- the desktop app: files ----
{
  const calls = []; const bridge = { all: () => ({}), writeNow: () => ({ ok: true }), write: async () => ({ ok: true }), delete: async () => ({ ok: true }), deleteNow: () => ({ ok: true }), stash: (k, t, l) => { calls.push([k, t, l]); return { ok: true }; } };
  const st = createSaveStore({ desktop: bridge, local: null });
  ok('desktop: the older text is kept in saves/backups as "before-update"', st.keepOriginal('tidewright.save.v1', 'OLD') === true && calls[0].join() === 'tidewright.save.v1,OLD,before-update' && st.keepOriginal('tidewright.settings', 'x') === false);
  const { createSaveFiles } = require('../../desktop/saves.js');
  const dir = mkdtempSync(join(tmpdir(), 'tw-mig-')); let t = 0;
  try {
    const F = createSaveFiles(dir, { now: () => t, backupEveryMs: 0 });
    for (let i = 1; i <= 6; i++) { t += 1000; F.write('tidewright.save.v1', 's' + i); }
    const files = readdirSync(join(dir, 'backups')).sort();
    ok('desktop: the last three saves are kept as backups, newest first', files.join() === 'tidewright.save.v1.1.json,tidewright.save.v1.2.json,tidewright.save.v1.3.json' && readFileSync(join(dir, 'backups', files[0]), 'utf8') === 's5' && readFileSync(join(dir, 'backups', files[2]), 'utf8') === 's3', files.join());
    const r = F.stash('tidewright.save.v1', 'OLD', 'before-update');
    ok('desktop: a before-update copy sits beside them and never over the save', r.ok && r.file.endsWith('tidewright.save.v1.before-update.json') && F.read('tidewright.save.v1') === 's6' && readFileSync(r.file, 'utf8') === 'OLD');
    ok('desktop: only the two known labels are accepted', F.stash('tidewright.save.v1', 'x', '../../evil').ok === false && F.stash('tidewright.save.v1', 'x', 'anything').ok === false && F.stash('tidewright.save.v1', 'x').ok === true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;

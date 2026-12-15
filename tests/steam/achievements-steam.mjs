// Steam achievements and stats (node only): node --import ./tests/zone/on-index.mjs tests/steam/achievements-steam.mjs
// The table covers all 50 of the game's achievements with unique, valid Steamworks names; an unlock reaches a mocked bridge
// exactly once; the web link (no bridge) and a Steam that is not running do nothing; the stats follow the save.
import { readFileSync } from 'node:fs';
import { ACHIEVEMENTS, createAchievements } from '../../achievements.js';
import { STEAM_NAMES, STEAM_STATS, steamStatValues, steamAchievementName, createSteamAchievements, noSteamLine, showNoSteamNotice, NO_STEAM_LINE } from '../../achievements-steam.js';
import { createGameState } from '../../state.js';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { ACHIEVEMENT_NAMES, STAT_NAMES } = require('../../desktop/steam-names.js');
const NAME_RE = /^TW_[A-Z0-9_]{1,100}$/;

let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---- the table ----
const ids = ACHIEVEMENTS.map((a) => a.id);
ok('the game has 50 achievements', ids.length === 50);
ok('every achievement has a Steam name', ids.every((id) => typeof STEAM_NAMES[id] === 'string'));
ok('the table has no extra entries', Object.keys(STEAM_NAMES).length === ids.length && Object.keys(STEAM_NAMES).every((id) => ids.includes(id)));
const names = Object.values(STEAM_NAMES);
ok('the 50 Steam names are unique', new Set(names).size === 50);
ok('every name is well formed (TW_ and capitals, digits, underscores)', names.every((n) => NAME_RE.test(n) && n.length <= 128));
ok('the name comes from the game id, so it never depends on the display text', ids.every((id) => STEAM_NAMES[id] === 'TW_' + id.toUpperCase().replace(/-/g, '_')));
ok('steamAchievementName looks up, and is null for an unknown id', steamAchievementName('first-fish-aboard') === 'TW_FIRST_FISH_ABOARD' && steamAchievementName('nope') === null);
const statNames = STEAM_STATS.map((s) => s.api);
ok('the desktop app\'s allowlist (desktop/steam-names.js) is exactly the achievement table, in the same order', JSON.stringify(ACHIEVEMENT_NAMES) === JSON.stringify(Object.values(STEAM_NAMES)));
ok('and exactly the stat table', JSON.stringify(STAT_NAMES) === JSON.stringify(STEAM_STATS.map((s) => s.api)));
ok('stat names are unique and valid', new Set(statNames).size === statNames.length && statNames.every((n) => NAME_RE.test(n)));
ok('every achievement a stat backs exists, and the goal matches the game', STEAM_STATS.every((s) => s.of.every((id) => ids.includes(id))));
const doc = readFileSync(new URL('../../docs/STEAM-ACHIEVEMENTS.md', import.meta.url), 'utf8');
ok('docs/STEAM-ACHIEVEMENTS.md lists every achievement with its name, display name and description', ACHIEVEMENTS.every((a) => doc.includes('`' + STEAM_NAMES[a.id] + '`') && doc.includes(a.name) && doc.includes(a.description)));
ok('the doc lists every stat', STEAM_STATS.every((s) => doc.includes('`' + s.api + '`')));
ok('the doc counts the hidden ones the same as the game', (doc.match(/\| Hidden \|/g) || []).length === ACHIEVEMENTS.filter((a) => a.hidden).length);

// ---- a mocked bridge, with the real achievements.js ----
const storage = new Map();
globalThis.localStorage = { getItem: (k) => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
function rig({ status = { available: true }, bridge = true } = {}) {
  const calls = { unlock: [], stat: [], status: 0 };
  const b = bridge ? {
    status: async () => { calls.status++; return status; },
    unlockAchievement: async (n) => { calls.unlock.push(n); return true; },
    setStat: async (n, v) => { calls.stat.push([n, v]); return true; },
  } : null;
  const state = createGameState();
  state.g.day = 5;
  const steam = createSteamAchievements({ state, bridge: b });
  const boat = { pointOfSail: 'Close hauled', speed: 0, twa: 0, hoist: 0 };
  const ach = createAchievements({ state, boat, docking: { moored: false }, get: () => ({}), journal: { addPage() {} }, toast: { show() {}, clear() {} }, onUnlock: (e) => steam.unlock(e.id) });
  return { calls, state, steam, ach, boat };
}

{
  const { calls, state, steam } = rig();
  await steam.start();
  state.emit('catch', { speciesId: 'wahoo', method: 'rod' });      // #9 first-fish-aboard
  await tick();
  ok('an earned achievement reaches the bridge by its Steam name', calls.unlock.includes('TW_FIRST_FISH_ABOARD'), JSON.stringify(calls.unlock));
  ok('and the game recorded it', state.g.achievements['first-fish-aboard'] === 5);
  state.emit('catch', { speciesId: 'wahoo', method: 'rod' });
  ok('a second catch does not send it again', calls.unlock.filter((n) => n === 'TW_FIRST_FISH_ABOARD').length === 1);
  state.emit('catch', { speciesId: 'tuna', method: 'net' });
  ok('a catch with no achievement sends nothing more', calls.unlock.length === 1);
  ok('the bridge was asked about Steam once', calls.status === 1);
}
{
  // an unlock before Steam has answered waits, then goes out
  const { calls, state, steam } = rig();
  state.emit('catch', { speciesId: 'wahoo', method: 'rod' });
  ok('before Steam answers nothing is sent', calls.unlock.length === 0);
  await steam.start();
  ok('after it answers, the waiting unlock goes out', calls.unlock.join() === 'TW_FIRST_FISH_ABOARD', calls.unlock.join());
}
{
  // earned earlier (web link, or before Steam): a load tells Steam, once
  const { calls, state, steam } = rig();
  await steam.start();
  state.g.achievements = { 'first-fish-aboard': 2, 'back-to-water': 3, 'not-a-real-one': 4 };
  state.emit('load', state.g); steam.onLoad(); steam.onLoad();
  await tick();
  ok('a loaded save sends what it has earned (and nothing it has not, or unknown ids)', calls.unlock.slice().sort().join() === 'TW_BACK_TO_WATER,TW_FIRST_FISH_ABOARD', calls.unlock.join());
}
{
  // Steam not running: nothing is sent, nothing throws
  const { calls, state, steam } = rig({ status: { available: false, code: 'not-running', reason: 'Steam is not running' } });
  const on = await steam.start();
  state.emit('catch', { speciesId: 'wahoo', method: 'rod' });
  steam.syncStats();
  ok('with Steam off, the game still records the achievement', state.g.achievements['first-fish-aboard'] === 5);
  ok('with Steam off, nothing is sent and the link is inactive', !on && !steam.active && calls.unlock.length === 0 && calls.stat.length === 0);
}
{
  // the web link: no bridge at all
  const { state, steam } = rig({ bridge: false });
  let threw = null;
  try { await steam.start(); state.emit('catch', { speciesId: 'wahoo', method: 'rod' }); steam.syncStats(); steam.onLoad(); } catch (e) { threw = e; }
  ok('the web link (no bridge) does nothing and throws nothing', !threw && state.g.achievements['first-fish-aboard'] === 5);
}
{
  // a bridge that throws or rejects never stops the game
  const state = createGameState(); state.g.day = 2;
  const steam = createSteamAchievements({ state, bridge: { status: async () => ({ available: true }), unlockAchievement: () => { throw new Error('boom'); }, setStat: () => Promise.reject(new Error('no')) } });
  await steam.start();
  let threw = null; try { steam.unlock('back-to-water'); steam.syncStats(); } catch (e) { threw = e; }
  await tick();
  ok('a bridge that throws or rejects is ignored', !threw);
}


// ---- a call counts as sent only when Steam took it (true), and only the normal game counts ----
{
  const state = createGameState(); state.g.day = 2; state.g.achievements = { 'back-to-water': 2 };
  let answer = false; const calls = [];
  const steam = createSteamAchievements({ state, bridge: { status: async () => ({ available: true }), unlockAchievement: async (n) => { calls.push(n); return answer; }, setStat: async (n, v) => { calls.push(n + '=' + v); return answer; } } });
  await steam.start(); await tick();
  const first = calls.length;
  steam.onLoad(); await tick();
  ok('a refused unlock (false) is tried again at the next load', first >= 1 && calls.filter((c) => c === 'TW_BACK_TO_WATER').length === 2);
  answer = true; steam.onLoad(); await tick();
  const n = calls.length; steam.onLoad(); await tick();
  ok('once Steam says true it is not sent again', calls.length === n && calls.filter((c) => c === 'TW_BACK_TO_WATER').length === 3);
  state.g.stats.caught = 5; steam.syncStats(); await tick(); const m = calls.length;
  state.g.stats.caught = 5; steam.syncStats(); await tick();
  ok('a stat Steam took is not resent; a stat is resent after a refusal', calls.length === m);
  answer = false; state.g.stats.caught = 6; steam.syncStats(); await tick(); answer = true; steam.syncStats(); await tick();
  ok('a refused stat is retried', calls.filter((c) => c === 'TW_STAT_FISH_CAUGHT=6').length === 2);
}
{
  const state = createGameState(); state.g.day = 2; state.g.achievements = { 'back-to-water': 2 }; state.g.stats.caught = 9;
  let ok1 = true; const calls = [];
  const steam = createSteamAchievements({ state, eligible: () => ok1, bridge: { status: async () => ({ available: true }), unlockAchievement: async (n) => { calls.push(n); return true; }, setStat: async (n, v) => { calls.push(n + '=' + v); return true; } } });
  ok1 = false; await steam.start(); steam.unlock('first-fish-aboard'); steam.syncStats(); steam.onLoad(); await tick();
  ok('Creative or a non-normal mode: no achievement and no stat is sent', calls.length === 0);
  ok1 = true; steam.onLoad(); await tick();
  ok('back in the normal game they go out', calls.includes('TW_BACK_TO_WATER') && calls.includes('TW_STAT_FISH_CAUGHT=9'));
}

// ---- stats ----
{
  const { calls, state, steam } = rig();
  await steam.start();
  state.g.stats.caught = 12; state.g.stats.sold = 7; state.g.stats.earned = 340;
  state.g.achProg = { seabirds: ['a', 'b', 'c'], birds: ['x'], methods: ['rod', 'net'], sailedM: 1852 * 3 + 500 };
  steam.syncStats();
  const got = Object.fromEntries(calls.stat);
  ok('the counting stats are sent as whole numbers', got.TW_STAT_FISH_CAUGHT === 12 && got.TW_STAT_FISH_SOLD === 7 && got.TW_STAT_COINS_EARNED === 340 && got.TW_STAT_SEABIRDS_IDENTIFIED === 3 && got.TW_STAT_BIRDS_IDENTIFIED === 1 && got.TW_STAT_FISHING_METHODS === 2, JSON.stringify(got));
  ok('miles sailed are nautical miles, rounded down', got.TW_STAT_MILES_SAILED === 3);
  const n = calls.stat.length;
  steam.syncStats();
  ok('a stat that has not changed is not sent again', calls.stat.length === n);
  state.g.stats.caught = 13; steam.syncStats();
  ok('a stat that changed is sent alone', calls.stat.length === n + 1 && calls.stat.at(-1)[0] === 'TW_STAT_FISH_CAUGHT' && calls.stat.at(-1)[1] === 13);
  ok('every stat value is a non-negative whole number, even for a bare save', Object.values(steamStatValues({ g: {} })).every((v) => Number.isSafeInteger(v) && v >= 0) && Object.values(steamStatValues(null)).every((v) => v === 0));
  state.g.achProg = { birds: 'broken', crops: [1, 2] }; state.g.stats.caught = 'many';
  ok('a damaged save gives zeros, never an error', steamStatValues(state).TW_STAT_FISH_CAUGHT === 0 && steamStatValues(state).TW_STAT_BIRDS_IDENTIFIED === 0 && steamStatValues(state).TW_STAT_CROPS_HARVESTED === 2);
}
{
  // miles sailed: the achievements.js watcher counts distance under sail, and only under sail
  const { state, ach, boat } = rig();
  state.g.achProg = {};
  Object.assign(boat, { hoist: 1, anchored: false, speed: 5 });
  for (let i = 0; i < 10; i++) ach.update(0.5);
  ok('sailing 5 m/s for 5 s counts 25 m', Math.abs(state.g.achProg.sailedM - 25) < 1e-9, String(state.g.achProg.sailedM));
  boat.anchored = true; ach.update(1);
  boat.anchored = false; boat.hoist = 0; ach.update(1);
  ok('at anchor or with no sail up it does not count', Math.abs(state.g.achProg.sailedM - 25) < 1e-9);
  state.paused = true; boat.hoist = 1; ach.update(1); state.paused = false;
  ok('paused time does not count', Math.abs(state.g.achProg.sailedM - 25) < 1e-9);
}

// ---- the one line when Steam is not running ----
ok('no Steam running gives one plain line', noSteamLine({ available: false, code: 'not-running' }) === NO_STEAM_LINE && /not running/.test(NO_STEAM_LINE) && !NO_STEAM_LINE.includes('\n'));
ok('no app ID yet, a running Steam, or no status give no line', noSteamLine({ available: false, code: 'no-app-id' }) === '' && noSteamLine({ available: true }) === '' && noSteamLine(null) === '');
{
  const made = []; const doc = { body: { appendChild: (el) => made.push(el) }, createElement: () => ({ style: {}, setAttribute() {}, addEventListener() {}, remove() {} }) };
  const shown = await showNoSteamNotice({ bridge: { status: async () => ({ available: false, code: 'not-running' }) }, doc, setTimer: () => {} });
  ok('the notice is drawn once, with the line', shown === NO_STEAM_LINE && made.length === 1 && made[0].textContent === NO_STEAM_LINE);
  const none = await showNoSteamNotice({ bridge: { status: async () => ({ available: true }) }, doc, setTimer: () => {} });
  const web = await showNoSteamNotice({ bridge: null, doc, setTimer: () => {} });
  const err = await showNoSteamNotice({ bridge: { status: async () => { throw new Error('x'); } }, doc, setTimer: () => {} });
  ok('no notice when Steam runs, on the web link, or when asking fails', none === '' && web === '' && err === '' && made.length === 1);
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;

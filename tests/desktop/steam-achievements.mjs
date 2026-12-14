// The desktop side of Steam achievements, stats and rich presence (node only): node tests/desktop/steam-achievements.mjs
// The real desktop/steam.js controller over a fake steamworks.js client: only the game's own names get through, repeats and
// unchanged stats are not sent, stats are stored at most every 15 s, and a binding with a missing call never throws. Then the
// game's real createSteamAchievements and createPresence run against that controller, as the page does through preload.js.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url).pathname;
const require = createRequire(join(ROOT, 'desktop', 'package.json'));
const S = require('./steam.js');
const { createSteamAchievements, STEAM_NAMES } = await import('../../achievements-steam.js');
const { createPresence } = await import('../../steam-presence.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info ? `  [${info}]` : ''}`); };

function fakeClient({ achievements = true, stats = true, rp = 'richPresence' } = {}) {
  const log = { activate: [], setInt: [], store: 0, rp: [] };
  const done = new Set(), vals = new Map();
  const c = {
    localplayer: { getSteamId: () => ({ steamId64: 76561198000000001n }), getName: () => 'Tester' },
    matchmaking: {}, networking: { isP2PPacketAvailable: () => 0 },
    callback: { register: () => ({ disconnect() {} }) },
  };
  if (achievements) c.achievement = { activate: (n) => { log.activate.push(n); done.add(n); return true; }, isActivated: (n) => done.has(n) };
  if (stats) c.stats = { setInt: (n, v) => { log.setInt.push([n, v]); vals.set(n, v); return true; }, store: () => { log.store++; return true; } };
  if (rp === 'richPresence') c.richPresence = { set: (k, v) => { log.rp.push([k, v]); } };
  if (rp === 'localplayer') c.localplayer.setRichPresence = (k, v) => { log.rp.push([k, v]); };
  return { c, log };
}
const manual = () => { const t = { fn: null }; return { t, timers: { setInterval: (f) => { t.fn = f; return 1; }, clearInterval() {} } }; };

// ---- achievements ----
{
  const { c, log } = fakeClient(); const m = manual(); let clock = 0;
  const ctl = S.createSteamController({ client: c, timers: m.timers, now: () => clock });
  ok('a game name is unlocked through the binding', ctl.unlockAchievement('TW_FIRST_FISH_ABOARD') === true && log.activate.join() === 'TW_FIRST_FISH_ABOARD');
  ok('one already unlocked is not sent again', ctl.unlockAchievement('TW_FIRST_FISH_ABOARD') === true && log.activate.length === 1);
  const bad = ['', 'first-fish-aboard', 'ACH_FIRST', 'TW_', 'tw_lower', 'TW_A B', 'TW_' + 'A'.repeat(101), null, 7, { x: 1 }, 'TW_A\n'];
  ok('anything that is not one of the game\'s names is refused', bad.every((n) => ctl.unlockAchievement(n) === false) && log.activate.length === 1);
  ok('every name in the game\'s table passes the check', Object.values(STEAM_NAMES).every((n) => S.STEAM_NAME_RE.test(n)));

  // ---- stats ----
  ok('a stat is set as a whole number', ctl.setStat('TW_STAT_FISH_CAUGHT', 12) === true && log.setInt[0].join() === 'TW_STAT_FISH_CAUGHT,12');
  ok('the same value is not set again', ctl.setStat('TW_STAT_FISH_CAUGHT', 12) === true && log.setInt.length === 1);
  ok('bad names and values are refused', [['fish', 1], ['TW_STAT_X', -1], ['TW_STAT_X', 1.5], ['TW_STAT_X', 2 ** 31], ['TW_STAT_X', NaN], ['TW_STAT_X', '3'], [7, 1]].every(([n, v]) => ctl.setStat(n, v) === false) && log.setInt.length === 1);
  ctl.setStat('TW_STAT_FISH_SOLD', 3);
  m.t.fn();
  ok('stats are stored with Steam, once for the batch', log.store === 1, String(log.store));
  clock = 5000; ctl.setStat('TW_STAT_FISH_CAUGHT', 13); m.t.fn();
  ok('and not again within 15 seconds', log.store === 1);
  clock = 16000; m.t.fn();
  ok('after 15 seconds the waiting change is stored', log.store === 2);
  clock = 40000; m.t.fn();
  ok('nothing changed, nothing stored', log.store === 2);
  ctl.setStat('TW_STAT_FISH_CAUGHT', 20);
  ctl.dispose();
  ok('closing the game stores what is waiting', log.store === 3);
  ok('after dispose nothing more is accepted', ctl.unlockAchievement('TW_BACK_TO_WATER') === false && ctl.setStat('TW_STAT_FISH_CAUGHT', 30) === false && ctl.setPresence('Hello') === false);
}
// ---- rich presence ----
{
  const { c, log } = fakeClient(); const ctl = S.createSteamController({ client: c, timers: manual().timers });
  ok('presence sets the status text and the display token', ctl.setPresence('Sailing the brigantine off Gullhaven') === true && JSON.stringify(log.rp) === JSON.stringify([['status', 'Sailing the brigantine off Gullhaven'], ['steam_display', '#Status']]));
  ctl.setPresence('Sailing the brigantine off Gullhaven');
  ok('the same line is not sent twice', log.rp.length === 2);
  ok('empty, huge, non-text lines are refused; control characters are blanked', ctl.setPresence('') === false && ctl.setPresence('x'.repeat(121)) === false && ctl.setPresence(5) === false && ctl.setPresence('Diving\u0000at\nPalm Ring') === true && log.rp.at(-2)[1] === 'Diving at Palm Ring');
  ctl.dispose();
}
{
  const { c, log } = fakeClient({ rp: 'localplayer' }); const ctl = S.createSteamController({ client: c, timers: manual().timers });
  ok('a binding with the setter on localplayer is used too', ctl.setPresence('Diving at Palm Ring') === true && log.rp.length === 2);
  ctl.dispose();
}
{
  // a binding that lacks a call: logged once, never thrown
  const { c } = fakeClient({ achievements: false, stats: false, rp: 'none' }); const lines = [];
  const ctl = S.createSteamController({ client: c, timers: manual().timers, log: (l) => lines.push(l) });
  let threw = null; let r = [];
  try { r = [ctl.unlockAchievement('TW_BACK_TO_WATER'), ctl.unlockAchievement('TW_BACK_TO_WATER'), ctl.setStat('TW_STAT_FISH_CAUGHT', 1), ctl.setPresence('Hello')]; } catch (e) { threw = e; }
  ok('missing achievement, stats and presence calls give false and one log line each, no throw', !threw && r.every((x) => x === false) && lines.length === 3, JSON.stringify(lines));
  ctl.dispose();
}
{
  // a binding whose calls throw
  const { c } = fakeClient(); c.achievement.activate = () => { throw new Error('refused'); }; c.stats.setInt = () => { throw new Error('refused'); }; c.richPresence.set = () => { throw new Error('refused'); };
  const ctl = S.createSteamController({ client: c, timers: manual().timers });
  let threw = null, r = []; try { r = [ctl.unlockAchievement('TW_BACK_TO_WATER'), ctl.setStat('TW_STAT_FISH_CAUGHT', 1), ctl.setPresence('Hi')]; } catch (e) { threw = e; }
  ok('a throwing binding is caught', !threw && r.every((x) => x === false));
  ctl.dispose();
}

// ---- the page's real modules against the controller (what preload.js carries across) ----
{
  const { c, log } = fakeClient(); const ctl = S.createSteamController({ client: c, timers: manual().timers });
  const bridge = { status: async () => ctl.status(), unlockAchievement: async (n) => ctl.unlockAchievement(n), setStat: async (n, v) => ctl.setStat(n, Number(v)), setPresence: async (t) => ctl.setPresence(t) };
  const state = { g: { day: 3, stats: { caught: 4, sold: 1, earned: 20 }, achProg: { methods: ['rod'] }, achievements: { 'back-to-water': 2 } } };
  const ach = createSteamAchievements({ state, bridge }); await ach.start(); ach.unlock('first-fish-aboard');
  const pres = createPresence({ bridge, read: () => ({ mode: 'dive', x: 1900, z: -1300 }) }); await pres.start(); pres.update(0.1);
  await new Promise((r) => setTimeout(r, 0));
  ok('the game\'s achievement code reaches the Steam binding', log.activate.sort().join() === 'TW_BACK_TO_WATER,TW_FIRST_FISH_ABOARD', log.activate.join());
  ok('its stats reach the binding', log.setInt.some(([n, v]) => n === 'TW_STAT_FISH_CAUGHT' && v === 4) && log.setInt.some(([n, v]) => n === 'TW_STAT_FISHING_METHODS' && v === 1));
  ok('its presence reaches the binding', log.rp[0].join() === 'status,Diving at Palm Ring');
  ctl.dispose();
}

// ---- starting Steam: why it is off ----
ok('no app ID: code no-app-id, no line shown to the player', S.initSteam().code === 'no-app-id');
ok('Steam not running: code not-running', S.initSteam({ packaged: false, argv: ['--steam-test-app'], load: () => ({ restartAppIfNecessary: () => false, init: () => { throw new Error('Steam is not running'); } }) }).code === 'not-running');
ok('the binding missing: code binding', S.initSteam({ packaged: false, argv: ['--steam-test-app'], load: () => { throw new Error('missing'); } }).code === 'binding');
// ---- the plumbing (preload, ipc, main) ----
const { CHANNELS } = require('./ipc.js');
const pre = readFileSync(join(ROOT, 'desktop', 'preload.js'), 'utf8'), main = readFileSync(join(ROOT, 'desktop', 'main.js'), 'utf8');
ok('the three channels exist and are no longer reserved', CHANNELS.steamAchievement === 'steam:achievement' && CHANNELS.steamStat === 'steam:stat' && CHANNELS.steamPresence === 'steam:presence' && require('./ipc.js').RESERVED.length === 0);
ok('preload exposes the three calls, sending text only', /unlockAchievement: \(apiName\) => ipcRenderer\.invoke\(CHANNELS\.steamAchievement, str\(apiName\)\)/.test(pre) && /setStat: .*Number\(value\)/.test(pre) && /setPresence: \(text\) => .*str\(text\)/.test(pre));
ok('main answers all three only for the game page, and false without Steam', ['steamAchievement', 'steamStat', 'steamPresence'].every((k) => new RegExp(`ipcMain\\.handle\\(CHANNELS\\.${k}, [^\\n]*fromPage\\(e\\) && steamCtl[^\\n]*: false\\)`).test(main)));

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;

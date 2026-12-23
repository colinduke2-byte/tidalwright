// Save, reload, continue: node --import ./tests/zone/on-index.mjs tests/ui/saveload.mjs
// Plays a little (money, a catch, an upgrade, a waypoint, a mission, a spot on foot at Gullhaven), saves from the pause menu, reloads the page,
// presses Continue and compares what came back. Then starts a new game from the title and checks everything is reset.
import { open } from '../zone/harness.mjs';
const fails = [];
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) { fails.push(m); process.exitCode = 1; } };
const h = await open('index.html', 'mute=1');
h.page.setDefaultTimeout(240000);
const q = (fn, a) => h.page.evaluate(fn, a);
await q(() => { localStorage.clear(); });
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const click = (act) => q((act) => { const b = document.querySelector(`.twm [data-act="${act}"]`); if (!b) return false; b.click(); return true; }, act);
ok(await click('new'), 'title: New game button');
await q(() => document.querySelector('.twk [data-act="done"]')?.click());   // a new game opens the sailor maker (char-ui.js): Set sail
// Settle: the same play after Set sail in both new games, then each is snapshotted. The late-loading modules (people, fishing, fly) must be
// in before the first snapshot, or their save fields are missing in the first game only; 3 s lets every once-a-second ticker run.
// The anchor goes down first: the sailing skill grows with the seconds the boat is under way, and how soon she gathers way depends on the wind,
// which is a function of the clock since the page loaded (and the cat's-paws), so it is a different breeze in the second new game. That is not
// leaked game state, but it would make the skill differ; at anchor both runs practise nothing and everything else is compared as it is.
const settle = () => q(async () => { const T = window.__tw; for (let i = 0; i < 100 && !(T.people && T.fly && T.fishing); i++) await new Promise((r) => setTimeout(r, 100)); T.boat.setAnchor(true); T.advance(3); });
await settle();
const strip = (g) => JSON.stringify({ ...g, time: 0, world: 0, explored: 0 });
const first = await q(() => JSON.stringify(window.__tw.state.g));
const before = await q(() => {
  const T = window.__tw, g = T.state.g; g.money = 777; g.day = 3; g.time = 9.5 / 24 * 1200; g.upgrades.rod = 2; g.waypoint = { x: 1200, z: -800 };
  T.state.addCatch({ speciesId: g.bag.length ? g.bag[0].speciesId : 'mackerel', name: 'Mackerel', length: 30, weight: 0.4, method: 'rod' });
  const L = T.town.computeLayout(); __twTeleport(L.spots.head.x, L.spots.head.z, 'walk'); for (let i = 0; i < 120 && !T.town.built; i++) T.advance(0.5);
  __twTeleport(L.spots.quayRoot.x, L.spots.quayRoot.z, 'walk'); T.advance(1);
  const m = T.missions; let taken = null; try { const o = m.offers('gull'); if (o && o[0]) { const r = m.accept(o[0].id, 'gull'); taken = r.ok ? o[0].id : null; } } catch (e) { taken = 'err ' + e.message; }
  return { money: g.money, day: g.day, rod: g.upgrades.rod, wp: g.waypoint, bag: g.bag.length, pos: [T.player.position.x, T.player.position.z], mode: T.player.mode, taken, hour: T.state.hour() };
});
console.log('before', JSON.stringify(before));
await h.page.keyboard.press('Escape'); await q(() => window.__tw.advance(0.3));
ok(await click('save'), 'pause menu: Save game button');
await q(() => window.__tw.advance(0.3));
const raw = await q(() => localStorage.getItem('tidewright.save.v1'));
ok(!!raw && raw.includes('"money":777'), 'save written to storage');
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const title = await q(() => document.querySelector('.twm [data-act="continue"]')?.textContent ?? null);
console.log('title continue button:', title);
ok(!!title && title.includes('Day 3') && title.includes('777'), 'title: Continue shows day 3 and 777 coins');
await click('continue'); await q(() => { const T = window.__tw; for (let i = 0; i < 60; i++) T.advance(0.5); });
const after = await q(() => { const T = window.__tw, g = T.state.g; return { money: g.money, day: g.day, rod: g.upgrades.rod, wp: g.waypoint, bag: g.bag.length, pos: [T.player.position.x, T.player.position.z], mode: T.player.mode, active: (T.missions.active?.() ?? []).map((j) => j.id), hour: T.state.hour() }; });
console.log('after', JSON.stringify(after));
ok(after.money === 777 && after.day === 3 && after.rod === 2, 'money, day and upgrade came back');
ok(JSON.stringify(after.wp) === JSON.stringify(before.wp), 'waypoint came back');
ok(after.bag === before.bag, 'bag came back');
ok(Math.hypot(after.pos[0] - before.pos[0], after.pos[1] - before.pos[1]) < 3, 'player position came back (on foot at the quay)');
ok(after.mode === 'walk', 'still on foot');
if (before.taken && !String(before.taken).startsWith('err')) ok(after.active.includes(before.taken), 'accepted job came back');
ok(Math.abs(after.hour - before.hour) < 1.2, 'time of day came back');
// new game from the pause menu: everything resets
// A planted journal record: it must not survive the new game. (state.g.birds is what happened to be in view, which depends on how far the
// island and town builds, time-sliced by wall clock, had got: it is not compared as a whole below, it is checked for a reset instead.)
// The birding life list (state.g.birding.life, birding.js) copies the birds in view the same way, so it is treated the same way.
await q(() => { const g = window.__tw.state.g; g.birds = { ...(g.birds || {}), 'test-planted-bird': [3, 9] }; if (g.birding?.life) g.birding.life['test-planted-bird'] = [3, 'home', 9]; g.friends = { ...(g.friends || {}), 'test-planted-friend': [9, 9000] }; });
await h.page.keyboard.press('Escape'); await q(() => window.__tw.advance(0.3));
ok(await click('quit'), 'pause menu: Quit to title'); await q(() => window.__tw.advance(0.3));
ok(await click('quit-now'), 'confirm: Quit without saving'); await q(() => window.__tw.advance(0.3));
const views = await q(() => [window.__tw.menu.view, window.__tw.menu.onTitle]);
console.log('menu after quit', JSON.stringify(views));
ok(await click('new'), 'title: New game with a save asks first'); await q(() => window.__tw.advance(0.2));
ok(await click('new-yes'), 'confirm: Replace it and start over');
await q(() => document.querySelector('.twk [data-act="done"]')?.click());   // a new game opens the sailor maker (char-ui.js): Set sail
await settle();   // same settle as the first new game (the maker pauses play until Set sail, so this must come after it)
const fresh = await q(() => { const T = window.__tw, g = T.state.g; return { money: g.money, day: g.day, rod: g.upgrades.rod, wp: g.waypoint, bag: g.bag.length, mode: T.player.mode, active: (T.missions.active?.() ?? []).length }; });
console.log('fresh', JSON.stringify(fresh));
ok(fresh.money === 25 && fresh.day === 1 && fresh.rod === 0 && !fresh.wp && fresh.bag === 0 && fresh.active === 0 && fresh.mode === 'helm', 'new game: coins, day, upgrades, waypoint, bag, job all reset; at the helm');
const second = await q(() => JSON.stringify(window.__tw.state.g));
const a = JSON.parse(first), b = JSON.parse(second); const birdsNow = b.birds || {}, lifeNow = b.birding?.life || {};
for (const o of [a, b]) { delete o.birds; if (o.birding) delete o.birding.life; }   // checked just below
for (const o of [a, b]) if (o.town?.m) delete o.town.m.seed;   // each new game draws its own job seed
for (const o of [a, b]) if (o.glow) delete o.glow.settle;   // glowbays.js: how settled the bays are drifts with game time since the new game (like time)
for (const o of [a, b]) if (!o.friends || !Object.keys(o.friends).length) delete o.friends;   // guides.js makes the empty record on first use: empty and absent are the same
// savedAt is the wall-clock stamp of the save (state.js, for Restore a backup): the second new game's must be its own, not an older one.
ok(!(b.savedAt < a.savedAt), 'new game: the save stamp is not an older save\'s');
const diff = Object.keys({ ...a, ...b }).filter((k) => !['time', 'world', 'explored', 'savedAt'].includes(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
console.log('state keys that differ from a first new game:', diff.join(', ') || 'none'); for (const k of diff) console.log(k, 'first:', String(JSON.stringify(a[k])).slice(0, 600), 'second:', String(JSON.stringify(b[k])).slice(0, 600));
ok(diff.length === 0, 'new game after playing matches a first new game');
ok(!('test-planted-bird' in birdsNow) && Object.values(birdsNow).every((r) => r[0] === 1), 'new game: the bird journal was reset (no old record; anything in it was first seen on day 1)');
ok(!('test-planted-bird' in lifeNow) && Object.values(lifeNow).every((r) => Array.isArray(r) && r[0] === 1), `new game: the birding life list was reset (no old record; anything on it was first seen on day 1): ${JSON.stringify(lifeNow)}`);
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
console.log(fails.length ? 'FAIL saveload: ' + fails.join('; ') : 'saveload: ALL PASS');
await h.close();

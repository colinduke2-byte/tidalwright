// node --import ./tests/zone/on-index.mjs tests/modes/modes-browser.mjs
// Wayfinder and the Creative sandbox from the title screen. Wayfinder: no compass strip, no position or waypoint on the map, no
// compass course for the vane, no bearing in words; U reads the signs; a night voyage ending does not bring the compass back;
// "Show the compass again" does. Creative: everything unlocked, money no object, time and weather set from the Sandbox panel,
// a stopped clock, and a save kept apart from the normal game (its own Continue button; a normal New game does not replace it).
// Prints ok/FAIL rows and the console errors (must be none).
import { open } from '../zone/harness.mjs';
const fails = [];
const ok = (c, m, info = '') => { console.log((c ? 'ok   ' : 'FAIL ') + m + (info !== '' ? '  [' + (typeof info === 'string' ? info : JSON.stringify(info)) + ']' : '')); if (!c) fails.push(m); };
const h = await open('index.html', 'mute=1');
h.page.setDefaultTimeout(240000);
const q = (fn, a) => h.page.evaluate(fn, a);
const ready = async () => { await h.page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.modes && window.__tw.coopTrade, null, { timeout: 120000 }); await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; }); };
await q(() => { localStorage.clear(); });
await h.page.reload(); await ready();
const click = (act) => q((act) => { const b = document.querySelector(`.twm [data-act="${act}"]`); if (!b) return false; b.click(); return true; }, act);
const label = (act) => q((act) => { const b = document.querySelector(`.twm [data-act="${act}"]`); return b ? b.textContent : null; }, act);
const btnText = (re) => q((src) => { const r = new RegExp(src); const b = [...document.querySelectorAll('.twm .twm-btn')].find((x) => r.test(x.textContent)); return b ? b.textContent : null; }, re.source);
const clickText = (re) => q((src) => { const r = new RegExp(src); const b = [...document.querySelectorAll('.twm .twm-btn')].find((x) => r.test(x.textContent)); if (!b) return false; b.click(); return true; }, re.source);
const pickMode = async (re) => { for (let i = 0; i < 6 && !re.test(await label('mode')); i++) await click('mode'); return re.test(await label('mode')); };
const sailorDone = () => q(() => document.querySelector('.twk [data-act="done"]')?.click());

// ── a normal game first, saved, so we can see the sandbox never replaces it
ok(await pickMode(/Normal/), 'title: Normal');
await click('new'); await sailorDone(); await q(() => window.__tw.advance(0.3));
await q(() => { const T = window.__tw; T.state.g.money = 4321; T.state.g.day = 7; T.state.save(); });
ok(await q(() => !window.__tw.compass.blind && JSON.stringify(window.__tw.state.g.mode) === '{"id":"normal"}'), 'a Normal game: the compass is shown, the mode record is plain');

// ── Wayfinder
await q(() => window.__tw.menu.showTitle());
ok(await pickMode(/Wayfinder/), 'title: the mode button reaches Wayfinder', await label('mode'));
ok(await click('new'), 'title: New game'); ok(await click('new-yes'), 'confirm: start over');
await sailorDone(); await q(() => window.__tw.advance(0.5));
let s = await q(() => { const T = window.__tw; return { id: T.state.g.mode.id, blind: T.compass.blind, mapBlind: T.map.blind, key: T.state.saveKey, off: T.compass.debug.hidden }; });
ok(s.id === 'wayfinder' && s.blind && s.mapBlind && s.key === 'tidewright.save.v1', 'Wayfinder: the compass and your map marker are hidden; it saves in the normal slot', s);
ok(s.off, 'the compass strip is not drawn', s);
ok(await q(() => { window.__tw.map.setWaypoint?.(100, 100); return !window.__tw.state.g.waypoint; }), 'no waypoint can be set on the map');
// the vane's second press: no compass course (the course keeper needs the compass)
await q(() => { const T = window.__tw; T.yard.record.fleet[0].up.vane = 2; window.__twTeleport(T.boat.position.x, T.boat.position.z, 'walk'); T.player.setMode('helm'); T.boat.anchored = false; T.advance(0.3); });
await h.page.keyboard.press('KeyV'); await q(() => window.__tw.advance(0.1)); await h.page.keyboard.press('KeyV'); await q(() => window.__tw.advance(0.1));
s = await q(() => ({ on: window.__tw.yard.pilot.on, compass: window.__tw.yard.pilot.compass }));
ok(!s.compass, 'the vane will not hold a compass course in Wayfinder', s);
// a night voyage that ends asks for the compass back: it stays hidden
await q(() => { window.__tw.compass.setBlind(true); window.__tw.compass.setBlind(false); window.__tw.map.setBlind(true); window.__tw.map.setBlind(false); });
ok(await q(() => window.__tw.compass.blind && window.__tw.map.blind), 'a night voyage ending does not bring the compass back in Wayfinder');
// U at the helm reads the signs, never a compass point except where Polaris shows north
await q(() => { const T = window.__tw; window.__twTeleport(T.boat.position.x, T.boat.position.z, 'walk'); T.player.setMode('helm'); T.state.g.time = 10 / 24 * 1200; T.advance(0.3); });
const signs = await q(() => window.__tw.wayfinder.read().map((l) => l.text));
ok(signs.length >= 3 && signs.some((t) => /sun/.test(t)) && signs.some((t) => /swell|flat/.test(t)), 'U: the sun, the swell, birds and land', signs);
ok(signs.every((t) => !/\b(north|south|east|west)\b|°/.test(t)), 'no reading by day names a compass point', signs);
await h.page.keyboard.press('KeyU'); await q(() => window.__tw.advance(0.2));
ok(/The signs/.test(await q(() => window.__tw.journal.pendingToasts?.().join(' | ') || document.body.innerText)), 'the U key shows the signs');
ok(await q(() => window.__tw.journal && [...document.querySelectorAll('*')].length > 0 && !!window.__tw.wayfinder.page.html().match(/Polaris stands due north/)), 'the Wayfinding page teaches the sky');
// the landfall log
await q(() => { const T = window.__tw; T.boat.position.set(1900, 0, -1300 + 380); T.wayfinder.update(); });
ok(await q(() => !!(window.__tw.state.g.wayfind && window.__tw.state.g.wayfind.land.atoll)), 'sailing into Palm Ring counts a landfall');
// save, reload, Continue: still Wayfinder
await q(() => window.__tw.state.save());
await h.page.reload(); await ready();
ok(/Wayfinder/.test(await label('continue') || ''), 'title after reload: Continue says Wayfinder', await label('continue'));
await click('continue'); await q(() => window.__tw.advance(0.3));
ok(await q(() => window.__tw.compass.blind && window.__tw.map.blind && window.__tw.state.g.mode.id === 'wayfinder'), 'Continue: still Wayfinder, the compass still hidden');
// the pause menu can bring the compass back for good
await q(() => window.__tw.menu.open()); await q(() => window.__tw.advance(0.1));
ok(await clickText(/Show the compass again/), 'pause menu: Show the compass again');
ok(await q(() => !window.__tw.compass.blind && !window.__tw.map.blind && window.__tw.state.g.mode.id === 'normal'), 'now Normal: the compass is back');
await q(() => window.__tw.menu.close());

// ── Creative
await q(() => window.__tw.menu.showTitle());
ok(await pickMode(/Creative/), 'title: the mode button reaches Creative', await label('mode'));
ok(await click('new'), 'title: New game (no sandbox yet: no question)');
await sailorDone(); await q(() => window.__tw.advance(1));
s = await q(() => { const T = window.__tw, g = T.state.g; return { id: g.mode.id, key: T.state.saveKey, money: g.money, up: g.upgrades, owned: T.yard.record.owned.length, store: T.yard.record.store.length, charts: (g.charts || []).length, stars: Object.keys((g.starnav || {}).c || {}).length }; });
ok(s.id === 'creative' && s.key === 'tidewright.save.creative.v1', 'Creative: saved under its own key', s);
ok(s.money >= 500000 && s.up.rod === 3 && s.up.sails === 3 && s.owned === 12 && s.store >= 20 && s.charts === 7 && s.stars === 4, 'everything unlocked: money, upgrades, all twelve boats, parts in storage, every chart', s);
await q(() => window.__tw.state.addMoney(-900000));
ok(await q(() => window.__tw.state.g.money) >= 500000, 'money is no object: the purse fills itself');
// the Sandbox panel from the pause menu
await q(() => window.__tw.menu.open()); await q(() => window.__tw.advance(0.1));
ok(await clickText(/^Sandbox/), 'pause menu: Sandbox');
ok(await q(() => !!document.querySelector('.twcr') && window.__tw.creative.isOpen), 'the Sandbox panel is open');
await q(() => [...document.querySelectorAll('.twcr button')].find((b) => b.textContent === 'Sunset').click());
ok(Math.abs(await q(() => window.__tw.state.hour()) - 19.6) < 0.05, 'Sunset sets the clock', await q(() => window.__tw.state.hour()));
await q(() => [...document.querySelectorAll('.twcr button')].find((b) => b.textContent === 'Storm').click());
ok(await q(() => window.__tw.weather.forced === 'storm' && window.__tw.state.g.mode.wx === 'storm'), 'Storm forces a storm');
await q(() => [...document.querySelectorAll('.twcr button')].find((b) => /Stop the clock/.test(b.textContent)).click());
await q(() => document.querySelector('.twcr [data-act=close]').click());
const h0 = await q(() => window.__tw.state.hour());
await q(() => window.__tw.advance(20));
ok(Math.abs(await q(() => window.__tw.state.hour()) - h0) < 1e-6, 'a stopped clock stands still');
await q(() => window.__tw.creative.setFreeze(false)); await q(() => window.__tw.advance(20));
ok(await q(() => window.__tw.state.hour()) > h0, 'started again, it runs');
await q(() => window.__tw.state.save());
// the normal save is untouched
ok(await q(() => { const g = JSON.parse(localStorage.getItem('tidewright.save.v1')); return g.mode.id === 'normal' && g.money !== undefined; }), 'the normal save is still a normal game');
await h.page.reload(); await ready();
ok(!/Creative/.test(await label('continue') || ''), 'title: Continue is the normal game', await label('continue'));
ok(!!(await btnText(/Continue the Creative sandbox/)), 'title: the sandbox has its own Continue');
ok(await clickText(/Continue the Creative sandbox/), 'Continue the sandbox'); await q(() => window.__tw.advance(0.5));
s = await q(() => ({ id: window.__tw.state.g.mode.id, wx: window.__tw.weather.forced, key: window.__tw.state.saveKey }));
ok(s.id === 'creative' && s.wx === 'storm' && s.key === 'tidewright.save.creative.v1', 'the sandbox loads with its storm', s);
// a normal New game asks about the normal save, never the sandbox, and leaves the sandbox alone
await q(() => window.__tw.menu.showTitle());
await pickMode(/Normal/); await click('new'); await q(() => window.__tw.advance(0.1));
ok(/This replaces your saved game/.test(await q(() => document.querySelector('.twm').innerText)), 'Normal New game: asks about the normal save');
await click('new-yes'); await sailorDone(); await q(() => window.__tw.advance(0.5));
ok(await q(() => window.__tw.weather.forced == null && window.__tw.state.saveKey === 'tidewright.save.v1' && window.__tw.state.g.money === 25), 'the normal game: natural weather, the normal slot, 25 coins');
ok(await q(() => JSON.parse(localStorage.getItem('tidewright.save.creative.v1')).mode.id === 'creative'), 'the sandbox save is still there');
ok(h.errors.length === 0, 'no console errors', h.errors.slice(0, 5).join(' | '));
console.log(fails.length ? `${fails.length} FAILED: ${fails.join('; ')}` : 'ALL PASS');
await h.close();
process.exit(fails.length ? 1 : 0);

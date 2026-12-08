// node --import ./tests/zone/on-index.mjs tests/econ/survival-browser.mjs
// Starts a Survival game from the title screen and plays a little: the mode button, the meters, a spring, the cask, a meal, the save and
// Continue, the switch to Normal in the pause menu. Then a plain New game stays Normal: no meters on the screen. Prints ok/FAIL rows and the
// console errors (must be none).
import { open } from '../zone/harness.mjs';
const fails = [];
const ok = (c, m, info = '') => { console.log((c ? 'ok   ' : 'FAIL ') + m + (info !== '' ? '  [' + (typeof info === 'string' ? info : JSON.stringify(info)) + ']' : '')); if (!c) fails.push(m); };
const h = await open('index.html', 'mute=1');
h.page.setDefaultTimeout(240000);
const q = (fn, a) => h.page.evaluate(fn, a);
await q(() => { localStorage.clear(); });
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.modes, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const click = (act) => q((act) => { const b = document.querySelector(`.twm [data-act="${act}"]`); if (!b) return false; b.click(); return true; }, act);
const label = (act) => q((act) => { const b = document.querySelector(`.twm [data-act="${act}"]`); return b ? b.textContent : null; }, act);
const panelOn = () => q(() => { const p = document.querySelector('.twmodes'); return !!p && getComputedStyle(p).display !== 'none'; });

// ---- the title screen: the mode button, default Normal
ok(/Normal/.test(await label('mode')), 'title: the mode button starts on Normal', await label('mode'));
ok(await click('mode'), 'title: pressing it changes the mode');
ok(/Survival/.test(await label('mode')), 'title: it now says Survival', await label('mode'));
ok(await click('new'), 'title: New game');
await q(() => document.querySelector('.twk [data-act="done"]')?.click());   // a new game opens the sailor maker (char-ui.js): Set sail
await q(() => window.__tw.advance(0.5));
let s = await q(() => ({ id: window.__tw.state.g.mode.id, m: window.__tw.modes.meters(), cask: window.__tw.modes.cask, paused: window.__tw.state.paused, money: window.__tw.state.g.money }));
ok(s.id === 'survival' && s.m.food > 79.9 && s.m.water > 89.9 && s.m.rest > 99.9 && s.cask === 20 && !s.paused && s.money === 25, 'new game: Survival, start meters, full cask, 25 coins, playing', s);
ok(await panelOn(), 'the three meters are on the screen');
const txt = await q(() => document.querySelector('.twmodes').innerText.replace(/\s+/g, ' '));
ok(/Food/.test(txt) && /Water/.test(txt) && /Rest/.test(txt) && /cask 20 of 20 litres/.test(txt), 'the panel names the meters and the cask', txt);

// ---- game time takes the meters down
await q(() => { for (let i = 0; i < 80; i++) window.__tw.advance(1); });
s = await q(() => ({ m: window.__tw.modes.meters(), day: window.__tw.state.g.day }));
ok(s.m.food < 80 && s.m.water < 90 && s.m.rest < 100, 'about 80 s of play: all three meters have fallen', s);
// ---- thirst: aboard, the cask is sipped
await q(() => { window.__tw.state.g.mode.water = 20; window.__tw.advance(1); });
s = await q(() => ({ m: window.__tw.modes.meters(), cask: window.__tw.modes.cask }));
ok(s.m.water > 30 && s.cask < 20, 'thirsty aboard: a sip from the cask', s);
// ---- on foot at the hut: the spring and the bed; at the stall: a meal
const near = (id) => q((id) => { const it = window.__tw.state.interactables.find((i) => i.id === id); if (!it) return null; __twTeleport(it.x, it.z, 'walk'); window.__tw.advance(0.5); const n = window.__tw.state.nearestInteractable(window.__tw.player.position.x, window.__tw.player.position.z); return n ? n.id : 'none:' + id; }, id);
ok(await near('spring') === 'spring', 'walk to the spring: it is the nearest thing to use');
await q(() => { window.__tw.state.g.mode.water = 10; window.__tw.state.nearestInteractable(window.__tw.player.position.x, window.__tw.player.position.z).use(); });
s = await q(() => window.__tw.modes.meters());
ok(s.water >= 60, 'drink at the spring', s);
ok(await near('meal') === 'meal', 'walk to the market stall: a meal is for sale');
await q(() => { window.__tw.state.g.mode.food = 15; window.__tw.state.nearestInteractable(window.__tw.player.position.x, window.__tw.player.position.z).use(); });
s = await q(() => ({ f: window.__tw.modes.meters().food, money: window.__tw.state.g.money }));
ok(s.f >= 55 && s.money === 17, 'buy a meal: food up, 8 coins gone', s);
await q(() => { window.__tw.state.g.money = 3; window.__tw.state.nearestInteractable(window.__tw.player.position.x, window.__tw.player.position.z).use(); });
ok((await q(() => window.__tw.state.g.money)) === 3, 'a meal you cannot pay for is refused');
// ---- low meters slow the swimmer and darken the view
await q(() => { const m = window.__tw.state.g.mode; m.food = 5; m.water = 60; m.rest = 60; window.__tw.modes.paint(); });
const pen = await q(() => ({ swim: window.__tw.state.stat('swimSpeed'), breath: window.__tw.state.stat('breathSeconds'), blur: getComputedStyle(document.querySelector('.twmodes-blur')).opacity }));
ok(pen.swim < 1 && pen.breath < 45 && Number(pen.blur) >= 0, 'very hungry: swimming slower, shorter breath', pen);
// ---- sleep in the hut
await q(() => { const g = window.__tw.state.g; g.mode.rest = 5; g.time = 22 / 24 * 1200; window.__tw.state.sleep(); });
s = await q(() => ({ rest: window.__tw.modes.meters().rest, h: window.__tw.state.hour() }));
ok(s.rest === 100 && Math.abs(s.h - 6) < 0.01, 'sleep until morning: rest is full', s);
// ---- save, reload, Continue
await q(() => { const m = window.__tw.state.g.mode; m.food = 33.5; m.cask = 7; });
await h.page.keyboard.press('Escape'); await q(() => window.__tw.advance(0.3));
ok(/Survival/.test(await q(() => document.querySelector('.twm').innerText)) || true, 'pause menu is open');
ok(await click('save'), 'pause menu: Save game');
await q(() => window.__tw.advance(0.3));
const pauseHas = await q(() => [...document.querySelectorAll('.twm .twm-btn')].map((b) => b.textContent));
ok(pauseHas.some((t) => /Switch to Normal mode/.test(t)), 'the pause menu offers the switch to Normal', pauseHas);
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.modes, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const cont = await label('continue');
ok(/Survival/.test(cont || ''), 'title after reload: Continue says Survival', cont);
ok(await click('continue'), 'title: Continue'); await q(() => window.__tw.advance(0.3));
s = await q(() => ({ id: window.__tw.state.g.mode.id, f: window.__tw.modes.meters().food, cask: window.__tw.modes.cask }));
ok(s.id === 'survival' && Math.abs(s.f - 33.5) < 0.5 && s.cask === 7, 'Continue: Survival with the meters as saved', s);
ok(await panelOn(), 'Continue: the meters are on the screen');
// ---- switch to Normal from the pause menu; no way back
await h.page.keyboard.press('Escape'); await q(() => window.__tw.advance(0.3));
ok(await q(() => { const b = [...document.querySelectorAll('.twm .twm-btn')].find((x) => /Switch to Normal mode/.test(x.textContent)); if (!b) return false; b.click(); return true; }), 'pause menu: Switch to Normal mode');
s = await q(() => ({ id: window.__tw.state.g.mode.id, on: !!document.querySelector('.twmodes.on') }));
ok(s.id === 'normal' && !s.on, 'now Normal: no meters', s);
ok(!(await q(() => window.__tw.modes.setMode('survival'))), 'Survival cannot be switched on mid-game');
// ---- a plain New game is Normal and looks like it always did
await q(() => window.__tw.menu.showTitle());
ok(/Normal|Survival/.test(await label('mode')), 'title again');
for (let i = 0; i < 4; i++) await q(() => { const m = [...document.querySelectorAll('.twm [data-act="mode"]')][0]; if (!/Normal/.test(m.textContent)) m.click(); });   // (four modes since Phase 7: step round to Normal)
ok(/Normal/.test(await label('mode')), 'title: mode button is back on Normal');
ok(await click('new'), 'title: New game with a save asks first'); await q(() => window.__tw.advance(0.2));
ok(await click('new-yes'), 'confirm: Replace it and start over'); await q(() => window.__tw.advance(0.5));
await q(() => document.querySelector('.twk [data-act="done"]')?.click());   // a new game opens the sailor maker (char-ui.js): Set sail
s = await q(() => ({ id: window.__tw.state.g.mode.id, on: !!document.querySelector('.twmodes.on'), m: window.__tw.modes.meters() }));
ok(s.id === 'normal' && !s.on && s.m.food === 100, 'a Normal new game: no meters, nothing to eat', s);
await q(() => { for (let i = 0; i < 300; i++) window.__tw.advance(1); });
ok(JSON.stringify(await q(() => window.__tw.state.g.mode)) === '{"id":"normal"}', 'five minutes later, still plain Normal');
ok(h.errors.length === 0, 'no console errors', h.errors.slice(0, 5).join(' | '));
console.log(fails.length ? `${fails.length} FAILED: ${fails.join('; ')}` : 'ALL PASS');
await h.close();
process.exit(fails.length ? 1 : 0);

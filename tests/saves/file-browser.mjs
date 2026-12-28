// Moving a saved game, in the page with real clicks: to a file, into another browser, a hostile file, and the test tools' switch.
//   bash blane.sh timeout 230 node --import ./tests/zone/on-index.mjs tests/saves/file-browser.mjs <file|tools> [picture folder]   (two runs: each is a few minutes with a software renderer)
import { open } from '../zone/harness.mjs';
import { readFileSync } from 'fs';
import { join } from 'path';
const PART = process.argv[2] || 'file', OUT = process.argv[3], KEY = 'tidewright.save.v1';
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i !== '' ? '  ' + i : '')); if (!c) fails++; };
const h = await open('index.html', 'mute=1'), { page, ev } = h; page.setDefaultTimeout(60000);
const calm = () => ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; localStorage.setItem('tidewright.assist.seen', '1'); });
const reload = async () => { await page.reload(); await page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.fishing, null, { timeout: 120000 }); await calm(); };
const click = (a) => page.locator(`.twm [data-act="${a}"]`).click(), word = () => ev(() => document.querySelector('.twm').innerText.replace(/\s+/g, ' '));
const pic = async (n) => { if (!OUT) return; await ev(() => { window.__tw.noRender = false; }); await page.waitForTimeout(1500); await page.screenshot({ path: join(OUT, n + '.png') }); await ev(() => { window.__tw.noRender = true; }); };
await calm();
const mid = readFileSync(new URL('./fixtures/midgame.json', import.meta.url), 'utf8'), g = JSON.parse(mid);
const pick = async (name, body) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), click('file-pick')]); await fc.setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(body) }); await page.waitForTimeout(400); };
if (PART === 'file') {
ok('title: no test coins', !/test coins/i.test(await word()));
await click('move'); ok('with no saved game there is only loading', !/Save my game/.test(await word()) && /Load a game from a file/.test(await word())); await click('back');
await ev(([k, t, c]) => { localStorage.setItem(k, t); localStorage.setItem('tidewright.save.creative.v1', c); }, [KEY, mid, readFileSync(new URL('./fixtures/creative.json', import.meta.url), 'utf8')]);
await ev(() => window.__tw.menu.refresh()); await pic('file-title');
await click('move'); await pic('file-move');
let [dl] = await Promise.all([page.waitForEvent('download'), click('file-save')]);
const path = await dl.path(), text = readFileSync(path, 'utf8');
ok('the browser gets the file', dl.suggestedFilename() === `tidewright-day-${g.day}.json` && JSON.parse(text).save.day === g.day, dl.suggestedFilename());
ok('and the screen says so, with the text as the other way', /is downloading/.test(await word()) && /Copy the saved game as text/.test(await word())); await pic('file-saved');
// "another computer": the storage emptied, a small game of its own there
await ev(() => localStorage.clear()); await reload();
await ev(([k, t]) => { const o = JSON.parse(t); o.day = 2; o.money = 31; localStorage.setItem(k, JSON.stringify(o)); window.__tw.menu.refresh(); }, [KEY, mid]);
await click('move'); await pick('a.json', '{"game":"Tidewright","sa'); ok('a broken file: said, nothing changed', /cannot be loaded because the file is damaged/.test(await word()) && await ev((k) => JSON.parse(localStorage.getItem(k)).day, KEY) === 2); await pic('file-broken');
await pick('b.txt', '<img src=x onerror=alert(1)>'); ok('a file of another kind: said', /not a Tidewright saved game/.test(await word()));
await pick(dl.suggestedFilename(), text); ok('the file read: what is in it, and what it replaces', new RegExp(`Day ${g.day}, `).test(await word()) && /kept as the newest backup/.test(await word()), await word()); await pic('file-confirm');
await page.keyboard.press('Escape'); ok('Esc: back, nothing changed', await ev((k) => JSON.parse(localStorage.getItem(k)).day, KEY) === 2 && /Move a saved game/.test(await word()));
await pick(dl.suggestedFilename(), text); await click('file-yes'); await page.waitForTimeout(500);
ok('Load this game: it plays', await ev((d) => !window.__tw.menu.isOpen && window.__tw.state.g.day === d, g.day));
ok('the game it replaced is the newest backup', await ev((k) => JSON.parse(localStorage.getItem(`tidewright.backup.${k}.1`)).day, KEY) === 2);
}
if (PART === 'tools') {
await ev(([k, t]) => { localStorage.setItem(k, t); window.__tw.menu.refresh(); }, [KEY, mid]); await click('continue'); await page.waitForTimeout(300);
// the test tools: nothing on the pause menu until Alt+Shift+C, remembered
await page.keyboard.press('Escape'); await page.waitForTimeout(200);
ok('pause menu: no test coins, no hint of them', !/test/i.test(await word()), await word());
await page.keyboard.press('Alt+Shift+KeyC'); ok('Alt+Shift+C on the pause menu: they are there', /Add 100,000 test coins/.test(await word()));
const m0 = await ev(() => window.__tw.state.g.money); await page.locator('.twm button', { hasText: 'Add 100,000 test coins' }).click(); ok('and work', await ev(() => window.__tw.state.g.money) >= m0 + 100000);
await reload(); ok('remembered, but not on the title', await ev(() => localStorage.getItem('tidewright.testtools')) === '1' && !/test coins/i.test(await word()));
await click('continue'); await page.keyboard.press('Escape'); await page.waitForTimeout(200); ok('there again after a reload', /test coins/.test(await word()));
await page.keyboard.press('Alt+Shift+KeyC'); ok('the same keys put them away', !/test coins/.test(await word()));
ok('no frame-rate readout for a new player', !(await ev(() => document.getElementById('twgFps').classList.contains('on'))));
await page.keyboard.press('F3'); ok('F3 shows it', await ev(() => document.getElementById('twgFps').classList.contains('on')));
await ev(() => { const s = JSON.parse(localStorage.getItem('tidewright.graphics.v1') || '{}'); s.fps = true; localStorage.setItem('tidewright.graphics.v1', JSON.stringify(s)); }); await reload();
ok('somebody who has it on keeps it', await ev(() => document.getElementById('twgFps').classList.contains('on')));
// a hostile but well-formed file, played
await click('move'); const bad = JSON.parse(mid), x = '<img src=x onerror="window.__hacked=1">';
bad.bag = [{ id: 1, speciesId: x, name: x, weight: 1, length: 1, caughtDay: 1, caughtTime: 1 }]; bad.found = { ...bad.found, [x]: 1 }; bad.yard = { fleet: x, name: x, names: { skiff: x } }; bad.home = { name: x, b: [x] }; bad.people = [x]; bad.char = { name: x, hat: x }; bad.quests = { [x]: x }; bad.tips = { a: x };
h.errors.length = 0; await pick('bad.json', JSON.stringify(bad)); await click('file-yes'); await page.waitForTimeout(500);
await ev(() => { const T = window.__tw; try { T.advance(3); } catch (e) { console.log(e); } }); for (const k of ['Tab', 'Escape', 'j', 'Escape', 'm', 'Escape', 'Escape']) { await page.keyboard.press(k); await page.waitForTimeout(250); }
ok('a hostile file runs nothing', await ev(() => !window.__hacked && !document.querySelector('img[src="x"]')), `${h.errors.length} errors: ${[...new Set(h.errors)].slice(0, 4).join(' | ').slice(0, 400)}`);
ok('and the page still answers: the pause menu', await ev(() => { if (!window.__tw.menu.isOpen) window.__tw.menu.open(); return window.__tw.menu.isOpen; }));
}
await h.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

// Full screen: the button in the graphics panel and the F9 key use the Fullscreen API; the controls card lists F9.
// In a browser, entering full screen also asks the Keyboard Lock API for Esc, so a short Esc press stays in the game.
// node --import ./tests/zone/on-index.mjs tests/ui/fullscreen.mjs
import { open } from '../zone/harness.mjs';
const fails = [];
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
const h = await open('index.html', 'play=1&mute=1');   // play=1 skips the title menu: the graphics panel hides behind any open menu (settings.js)
h.page.setDefaultTimeout(240000);
const q = (fn, a) => h.page.evaluate(fn, a);
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; window.__tw.settings?.setOpen?.(true); window.__tw.advance(0.3); });
const fs = () => q(() => !!document.fullscreenElement);
const label = () => q(() => document.getElementById('twgFull').textContent);
const settle = async () => { await h.page.waitForTimeout(400); await q(() => window.__tw.advance(0.1)); };
ok(await q(() => !!document.getElementById('twgFull') && !document.getElementById('twgFull').disabled), 'graphics panel has an enabled full screen button');
ok(!(await fs()) && (await label()) === 'Enter full screen', 'starts windowed, button says Enter full screen');
// a spy on the Keyboard Lock API (headless Chromium may not lock for real; what matters is that the game asks for Esc)
await q(() => { window.__kbLocks = []; const kb = navigator.keyboard || {}; kb.lock = (keys) => { window.__kbLocks.push(keys); return Promise.resolve(); };
  if (!navigator.keyboard) Object.defineProperty(navigator, 'keyboard', { value: kb, configurable: true }); });
await h.page.keyboard.press('F9'); await settle();
ok(await fs(), 'F9 enters full screen');
ok(await q(() => window.__kbLocks.length === 1 && JSON.stringify(window.__kbLocks[0]) === '["Escape"]'), 'entering full screen locks Esc (Keyboard Lock API)'); ok((await label()) === 'Leave full screen', 'button now says Leave full screen');
await h.page.keyboard.press('F9'); await settle();
ok(!(await fs()) && (await label()) === 'Enter full screen', 'F9 again leaves full screen');
await h.page.click('#twgFull'); await settle();
ok(await fs(), 'the button enters full screen');
await h.page.click('#twgFull'); await settle();
ok(!(await fs()), 'the button leaves full screen');
const src = await (await import('fs')).promises.readFile(new URL('../../menu.js', import.meta.url), 'utf8');
ok(/kbd\('F9'\), 'Full screen/.test(src), 'the controls card lists F9');
console.log(fails.length ? 'FAILED ' + fails.length : 'ALL OK'); await h.browser?.close?.(); process.exit(fails.length ? 1 : 0);

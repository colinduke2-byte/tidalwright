// node --import ./tests/zone/on-index.mjs tests/firsthour/guided.mjs
// The first hour in the real game with real mouse clicks: New game, Set sail, "Show me the ropes"; the first hint shows the
// live Controls key; the first action (steering onto a reach with the steering keys) moves the hint on; the screen centre is
// still the canvas, and clicks beside the offer card reach the game.
import { open } from '../dive/harness.mjs';
const h = await open('index.html', 'mute=1', { width: 1280, height: 720 });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const { page } = h;
await page.evaluate(() => { window.__tw.freeze = false; window.__tw.noRender = true; });
const realClick = async (sel) => {
  const at = await h.ev((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    const top = document.elementFromPoint(x, y); return { x, y, hit: !!top && (top === e || e.contains(top)), top: top && top.tagName + '.' + String(top.className).slice(0, 40) }; }, sel);
  if (!at) { console.log('  no element ' + sel); return false; }
  if (!at.hit) { console.log('  covered by ' + at.top); return false; }
  await page.mouse.click(at.x, at.y); return true;
};
const waitFor = (fn, ms) => page.waitForFunction(fn, null, { timeout: ms, polling: 200 }).then(() => true, () => false);
try {
  ok('New game takes a real click', await realClick('[data-act="new"]'));
  ok('the character maker opens', await waitFor(() => !!window.__tw.charLooks?.isOpen, 20000));
  ok('the offer waits while the character maker is open', await h.ev(() => !window.__tw.firstHour.offering));
  ok('Set sail takes a real click', await realClick('.twk-panel [data-act="done"]'));
  ok('the guide is offered after Set sail', await waitFor(() => window.__tw.firstHour.offering, 30000));
  const centre = await h.ev(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.tagName);
  ok('while the offer is up the screen centre is the canvas', centre === 'CANVAS', centre);
  const beside = await h.ev(() => { const r = document.querySelector('.twfh-offer').getBoundingClientRect(); return { above: document.elementFromPoint(r.x + r.width / 2, r.y - 12)?.tagName, h: r.height, w: r.width }; });
  ok('the offer card is small and the game is right above it', beside.above === 'CANVAS' && beside.h < 70 && beside.w < 900, JSON.stringify(beside));
  ok('"Show me the ropes" takes a real click', await realClick('.twfh-offer [data-fh="guided"]'));
  ok('the first hint shows', await waitFor(() => !!window.__tw.firstHour.hint, 20000));
  const first = await h.ev(() => ({ hint: window.__tw.firstHour.hint, step: window.__tw.firstHour.step, rec: window.__tw.firstHour.record, offer: window.__tw.firstHour.offering, paused: window.__tw.state.paused,
    pos: window.__tw.boat.pointOfSail }));
  console.log('  first hint: ' + first.hint + '  (' + first.pos + ')');
  ok('the guide is on and the offer has gone', first.rec.choice === 'guided' && !first.offer);
  ok('the game is not paused by the guide', first.paused === false);
  ok('the first hint is the steering step with the live key', first.step === 'steer' && /Steer with A D/.test(first.hint), first.step);
  const cover = await h.ev(() => { const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2); const hint = document.querySelector('.twfh-hint');
    const r = hint.getBoundingClientRect(); const u = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { centre: el && el.tagName, onHint: u && u.tagName + '.' + String(u.className).slice(0, 30), mine: !!u && !!u.closest('.twfh-hint') }; });
  ok('elementFromPoint at the screen centre is the canvas', cover.centre === 'CANVAS', cover.centre);
  ok('the hint itself never takes the mouse', !cover.mine, cover.onHint);
  // the first action, with the real steering keys: hold one side until the wind is on her side
  const steerKey = await h.ev(() => (window.__tw.boat.twa > 0 ? 'KeyD' : 'KeyA'));
  let moved = false;
  for (const key of [steerKey, steerKey === 'KeyA' ? 'KeyD' : 'KeyA']) {
    await page.keyboard.down(key);
    moved = await waitFor(() => window.__tw.firstHour.step !== 'steer', 40000);
    await page.keyboard.up(key);
    if (moved) break;
  }
  const after = await h.ev(() => ({ hint: window.__tw.firstHour.hint, step: window.__tw.firstHour.step, pos: window.__tw.boat.pointOfSail }));
  console.log('  next hint: ' + after.hint + '  (' + after.pos + ')');
  ok('steering onto a reach moves the hint on', moved && after.step !== 'steer' && !/Steer with A D until/.test(after.hint), after.step);
  ok('the screen centre is still the canvas', await h.ev(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.tagName === 'CANVAS'));
  const sw = await h.ev(() => { const s = document.getElementById('twfhOn'); return s ? { on: s.checked } : null; });
  ok('Settings has the guide switch, and it is on', !!sw && sw.on === true);
  ok('no console errors', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
} finally { await h.browser.close(); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

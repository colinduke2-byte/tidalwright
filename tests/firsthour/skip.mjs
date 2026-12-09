// node --import ./tests/zone/on-index.mjs tests/firsthour/skip.mjs
// "I know my way around" in the real game: a real click on the offer gives the same gifts as the guided route (the rod
// holders fitted to the sloop, the cheapest part in storage), takes and pays no coins, shows no hint, and the boat drawn by
// shipyard.js has the rod holders. Then a save and a reload keep it, and an old save without firstHour is never offered the guide.
import { open } from '../dive/harness.mjs';
const h = await open('index.html', 'mute=1', { width: 1280, height: 720 });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const { page } = h;
const waitFor = (fn, ms) => page.waitForFunction(fn, null, { timeout: ms, polling: 200 }).then(() => true, () => false);
try {
  await page.evaluate(() => { window.__tw.freeze = false; window.__tw.noRender = true; window.__tw.menu.act('new'); });
  await waitFor(() => !!window.__tw.charLooks?.isOpen, 20000);
  await page.evaluate(() => document.querySelector('.twk-panel [data-act="done"]')?.click());
  ok('the guide is offered', await waitFor(() => window.__tw.firstHour.offering, 30000));
  const at = await h.ev(() => { const e = document.querySelector('.twfh-offer [data-fh="skip"]'), r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    return { x, y, hit: document.elementFromPoint(x, y) === e }; });
  ok('"I know my way around" is what the mouse hits', at.hit);
  await page.mouse.click(at.x, at.y);
  ok('the offer goes', await waitFor(() => !window.__tw.firstHour.offering, 10000));
  await page.waitForTimeout(1500);
  const r = await h.ev(() => { const T = window.__tw, g = T.state.g; return { fh: g.firstHour, money: g.money, up: g.yard.fleet[g.yard.tier].up, store: g.yard.store, shown: T.yard.spec().up,
    hint: T.firstHour.hint, sw: document.getElementById('twfhOn')?.disabled }; });
  ok('the guide is over, gifts given', r.fh.done && r.fh.choice === 'skipped' && r.fh.gifts === 1, JSON.stringify(r.fh));
  ok('no coins taken or paid', r.money === 25, String(r.money));
  ok('the rod holders are fitted', r.up.rods === 1, JSON.stringify(r.up));
  ok('the cheap part waits in storage', r.store.length === 1 && r.store[0].k === 'signal', JSON.stringify(r.store));
  ok('the boat as drawn has them', (r.shown.rods | 0) === 1, JSON.stringify(r.shown));
  ok('no hint shows', !r.hint);
  ok('the Settings switch is greyed out once the guide is over', r.sw === true);
  ok('the screen centre is the canvas', await h.ev(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.tagName === 'CANVAS'));
  // an old save (no firstHour): Continue loads it, nothing is offered and nothing is given
  await h.ev(() => { const T = window.__tw, g = JSON.parse(JSON.stringify(T.state.g)); delete g.firstHour; g.yard.store = []; delete g.yard.fleet[0].up.rods; g.money = 400;
    localStorage.setItem(T.state.saveKey, JSON.stringify(g)); T.menu.showTitle(); T.menu.act('continue'); });
  await page.waitForTimeout(3000);
  const o = await h.ev(() => { const T = window.__tw, g = T.state.g; return { fh: g.firstHour, offer: T.firstHour.offering, money: g.money, store: g.yard.store.length, rods: g.yard.fleet[0].up.rods | 0, paused: T.state.paused }; });
  ok('an old save loads and plays', o.paused === false && o.money === 400);
  ok('an old save is not offered the guide and gets no gifts', !o.offer && o.fh.done && o.fh.choice === 'old' && o.store === 0 && o.rods === 0, JSON.stringify(o));
  ok('no console errors', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
} finally { await h.browser.close(); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

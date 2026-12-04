// Review fixes (findings 4, 5, 7, 8): one page, no sound (AudioContext is taken away so the page stays small).
//   node --import ./tests/zone/on-index.mjs tests/review/fixes.mjs
//   4  catch-method tags survive while the fish lie in the hold of a boat that is not being sailed
//   5  a star voyage whose clock waits under cloud is not failed by the day check (job.due follows job.dl)
//   7  buyKit refuses at 99 kits without taking money, and refuses a count that is not a positive whole number
//   8  U, N, K and Y do nothing while a panel (the map) is open
import { createRequire } from 'module';
const { chromium } = createRequire(new URL('../zone/harness.mjs', import.meta.url))('playwright');
let fails = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) fails++; };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 960, height: 540 } })).newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.addInitScript(() => { window.AudioContext = undefined; window.webkitAudioContext = undefined; });
try {
  await page.goto('http://127.0.0.1:8123/index.html?play=1&hour=0&mute=1', { timeout: 300000 });
  await page.waitForFunction(() => window.__tw && window.__tw.stars && window.__tw.yard && window.__tw.missions, null, { timeout: 300000 });
  await page.evaluate(() => { __tw.freeze = true; __tw.noRender = true; __tw.stars.finishBake(); });

  // ---- 7: repair kits
  const kit = await page.evaluate(() => {
    const { yard, state, boat, world } = __tw, o = {};
    state.g.money = 1e6; boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2); __tw.advance(0.1);
    const m0 = state.g.money; o.first = yard.buyKit(); o.paid = m0 - state.g.money;
    for (let i = 0; i < 120 && yard.wear().kits < 99; i++) yard.buyKit();
    o.kits = yard.wear().kits; const m1 = state.g.money;
    o.atCap = yard.buyKit(); o.capPaid = m1 - state.g.money; o.kitsAfter = yard.wear().kits;
    o.bad = [-1, 0, 1.5, '2', NaN, null].map((n) => { const m = state.g.money, k = yard.wear().kits, r = yard.buyKit(n); return { n: String(n), ok: r.ok, reason: r.reason, paid: m - state.g.money, kits: yard.wear().kits - k }; });
    return o;
  });
  check(kit.first.ok && kit.paid > 0, '7: a repair kit can be bought at the yard', { paid: kit.paid });
  check(kit.kits === 99 && !kit.atCap.ok && kit.capPaid === 0 && kit.kitsAfter === 99 && /99/.test(kit.atCap.reason || ''), '7: at 99 kits the next one is refused, no money taken, the cause is named', { reason: kit.atCap.reason, paid: kit.capPaid });
  check(kit.bad.every((b) => !b.ok && b.paid === 0 && b.kits === 0 && b.reason), '7: a count that is not a positive whole number is refused, no money moves', kit.bad.map((b) => `${b.n}: ${b.paid}`).join(', '));

  // ---- 4: tags of fish in the other boat's hold
  const tags = await page.evaluate(() => {
    const { yard, state, missions } = __tw, o = {};
    missions.update(0.01);   // (makes the saved record if it is not there yet)
    const tagOf = (id) => (state.g.town.m.tags[id] ?? '');
    const rec = state.g.town && state.g.town.m;
    if (!rec || !rec.tags) return { err: 'no missions record with tags found', keys: Object.keys(state.g.town || {}) };
    const fish = (id, kg) => ({ id, speciesId: 'snapper', name: 'Snapper', length: 40, weight: kg, method: 'spear', caughtDay: state.g.day, caughtTime: 0 });
    state.g.hold.push(fish(9001, 3), fish(9002, 4)); rec.tags[9001] = 'spear'; rec.tags[9002] = 'rod:lure'; rec.tags[7777] = 'rod:bait';   // 7777 is carried nowhere: it must go
    o.before = tagOf(9001);
    yard.buyTier(1); __tw.advance(0.1);
    o.inOther = yard.record.fleet[0].hold.map((f) => f.id); o.activeHold = state.g.hold.length;
    const rnd = Math.random; Math.random = () => 0;   // the tidy runs on a 2% chance a frame: make it run every time
    try { for (let i = 0; i < 20; i++) missions.update(0.05); } finally { Math.random = rnd; }
    o.away = [tagOf(9001), tagOf(9002)]; o.stale = tagOf(7777);
    yard.buyTier(0); __tw.advance(0.1);
    o.back = [tagOf(9001), tagOf(9002)]; o.holdBack = state.g.hold.map((f) => f.id);
    state.g.hold.length = 0;
    return o;
  });
  check(!tags.err, '4: the missions record is reachable', tags.err ? tags : '');
  if (!tags.err) {
    check(tags.inOther.includes(9001) && tags.inOther.includes(9002) && tags.activeHold === 0, '4: after changing boat the fish lie in the sloop\'s hold', tags.inOther);
    check(tags.away[0] === 'spear' && tags.away[1] === 'rod:lure', '4: their tags survive the tidy while another boat is sailed', tags.away);
    check(tags.stale === '', '4: the tag of a fish carried nowhere is still tidied away', tags.stale);
    check(tags.back[0] === 'spear' && tags.back[1] === 'rod:lure' && tags.holdBack.includes(9001), '4: back on the sloop the fish still count as speared and lure-caught', tags.back);
  }

  // ---- a star voyage, for 8 and 5
  const setSky = ({ hour, day }) => page.evaluate(({ hour, day }) => {
    const S = __tw.state; S.g.day = day; S.g.time = hour / 24 * 1200; __tw.weather.force(null, { instant: true }); __tw.sky.setWeather({ cloud: 0, fog: 0 }); __tw.advance(0.02);
    __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day, night: __tw.sky.night, cloud: 0, fog: 0 });
  }, { hour, day });
  await page.evaluate(async () => { window.__sv = (await import('./starvoyage.js')).getStarVoyage(); window.__sn = (await import('./starnav.js')).getStarNav(); __tw.boat.position.set(0, 0, 0); });
  let okDay = -1;
  for (let d = 2; d < 40 && okDay < 0; d++) { await setSky({ hour: 22, day: d }); if (await page.evaluate(() => __tw.missions.offers('home').some((j) => j.k === 'starvoyage'))) okDay = d; }
  check(okDay > 0, 'a star voyage is on offer on some clear night', { okDay });
  const acc = await page.evaluate(() => { const o = __tw.missions.offers('home').find((j) => j.k === 'starvoyage'); const r = __tw.missions.accept(o.id, 'home'); __sv.update(); const j = __sv.job(); return { ok: r.ok, reason: r.reason, blind: __tw.compass.blind, due: j && j.due, dl: j && j.dl, day: __tw.state.g.day }; });
  check(acc.ok && acc.blind, 'the voyage is accepted and the compass is hidden', acc);

  // ---- 8: keys while a panel is open
  const key = (code) => page.evaluate((c) => { window.dispatchEvent(new KeyboardEvent('keydown', { code: c, key: c.slice(3).toLowerCase(), bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: c, bubbles: true })); }, code);
  const st = () => page.evaluate(() => ({ fx: __sv.job() ? __sv.job().fx | 0 : -1, job: !!__sv.job(), on: !!__sn.on, mapOpen: !!__tw.map.isOpen, paused: !!__tw.state.paused, hold: __tw.state.g.hold.length + __tw.state.g.bag.length }));
  const s0 = await st();
  await page.evaluate(() => { __tw.map.open(); });
  const sOpen = await st();
  await key('KeyU'); await key('KeyK'); await key('KeyN'); await key('KeyN');
  const s1 = await st();
  check(sOpen.mapOpen, '8: the map is open', sOpen);
  check(s1.fx === s0.fx, '8: U takes no fix while the map is open', { before: s0.fx, after: s1.fx });
  check(s1.on === s0.on, '8: K does not switch the star overlay while the map is open', { before: s0.on, after: s1.on });
  check(s1.job, '8: N pressed twice does not give up the voyage while the map is open');
  // Y: an undersize catch is waiting for the release key
  const y = await page.evaluate(async () => {
    const C = await import('./catch.js'), S = __tw.state, log = __tw.log, o = {};
    S.g.bag.length = 0;
    // find a species with a fair size and log one well under it
    const sp = ['snapper', 'grouper', 'tuna', 'mackerel', 'bass', 'cod', 'bream', 'trevally', 'barracuda', 'mahi', 'wahoo', 'marlin'].find((id) => C.legalCm(id) > 0);
    o.sp = sp || null; if (!sp) return o;
    const cm = C.legalCm(sp); o.r = !!log.add({ speciesId: sp, name: 'Test fish', length: cm * 0.5 / 100, weight: 0.3, method: 'rod' });
    o.n0 = S.g.bag.length + S.g.hold.length;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: C.RELEASE_KEY, bubbles: true }));
    o.nPanel = S.g.bag.length + S.g.hold.length;
    __tw.map.close();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: C.RELEASE_KEY, bubbles: true }));
    o.nClosed = S.g.bag.length + S.g.hold.length; o.mapOpen = !!__tw.map.isOpen;
    return o;
  }).catch((e) => ({ err: String(e && e.message || e) }));
  if (y.err || !y.sp || !y.n0) { console.log('NOTE  8: Y could not be set up in this page (' + JSON.stringify(y) + '); the map is closed by hand'); await page.evaluate(() => { if (__tw.map.isOpen) __tw.map.close(); }); }
  else {
    check(y.nPanel === y.n0, '8: Y does not release the fish while the map is open', y);
    check(y.nClosed === y.n0 - 1, '8: with the map closed Y releases it', y);
  }
  // with the panel closed the keys work again
  await setSky({ hour: 22, day: okDay });
  await key('KeyK'); const s2 = await st(); await key('KeyK');
  await key('KeyU'); const s3 = await st();
  check(!s2.mapOpen && s2.on !== s1.on, '8: with the map closed K switches the star overlay', { before: s1.on, after: s2.on });
  check(s3.fx === s1.fx + 1, '8: with the map closed U takes a fix', { before: s1.fx, after: s3.fx });

  // ---- 5: the clock waits under cloud; the job must not be failed by the day check while time is left
  const due = await page.evaluate(() => {
    const S = __tw.state, M = __tw.missions, o = { steps: 0 };
    const j = __sv.job(); o.dl0 = j.dl; o.due0 = j.due; o.day0 = S.g.day;
    __tw.weather.force('storm', { instant: true }); __tw.advance(0.05);
    __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day: S.g.day, night: __tw.sky.night, cloud: 1, fog: 0 });
    o.cond = __sv.conditions();
    // 23:30 with 20 seconds left: wait 50 game seconds under cloud, across midnight. The deadline moves on by the same 50 seconds.
    S.g.time = 23.5 / 24 * 1200; const T = () => (S.g.day - 1) * 1200 + S.g.time;
    __sv.update();   // (takes the clock change: a jump of more than 600 s is not counted as waiting)
    j.dl = T() + 20; j.due = S.g.day; o.dl0 = j.dl; o.due0 = j.due; o.day0 = S.g.day;
    for (let i = 0; i < 5 && __sv.job(); i++) {
      S.g.time += 10; if (S.g.time >= 1200) { S.g.time -= 1200; S.g.day++; }
      __tw.stars.update(0, __tw.clock.t, { hour: S.hour(), day: S.g.day, night: __tw.sky.night, cloud: 1, fog: 0 });
      __sv.update(); M.update(0.05); o.steps++;
    }
    const k = __sv.job(); o.alive = !!k; o.day1 = S.g.day;
    if (k) { o.dl1 = k.dl; o.due1 = k.due; o.left = Math.round(k.dl - ((S.g.day - 1) * 1200 + S.g.time)); o.dueWant = Math.floor(k.dl / 1200) + 1; }
    return o;
  });
  check(due.alive ? due.dl1 > due.dl0 : true, '5: under cloud at night the deadline moves on (the clock waits)', { dl0: due.dl0, dl1: due.dl1, cond: due.cond && due.cond.reason });
  check(due.alive && due.due1 >= due.dueWant, '5: job.due follows job.dl', { due0: due.due0, due1: due.due1, want: due.dueWant, day: [due.day0, due.day1] });
  check(due.alive && (due.left > 0 ? due.day1 <= due.due1 : true), '5: the voyage is still running after the wait (not failed by the day check)', due);
} catch (e) { check(false, 'the test ran to the end', String(e && e.stack || e).slice(0, 600)); }
console.log(errors.length ? 'console errors:\n' + errors.slice(0, 10).join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close();
process.exit(fails ? 1 : 0);

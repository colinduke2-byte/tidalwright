// Discovery hints in the real game. node --import ./tests/zone/on-index.mjs tests/discover/play.mjs [shots]   (SHOTS=<dir> for screenshots)
// 1 the helm hint shows V wind vane once a vane is fitted   2 "Slow down to moor" near a berth, too fast; gone when slow and parallel
// 3 outposts: no map mark before you have been near a site, a one-time toast and a mark after   4 the skipper toast once a route is known
// 5 the morning tip card: one tip a morning, the pause menu tips first   6 the townsfolk and bait lines   7 no console errors
import { mkdirSync } from 'fs';
import { open, ROOT } from '../zone/harness.mjs';
const SHOTS = process.argv.includes('shots') ? (process.env.SHOTS || ROOT + 'p4shots/discover/') : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const h = await open('index.html', 'play=1&hour=7&mute=1', { width: 1280, height: 720 });
h.page.setDefaultTimeout(600000);
const ev = (fn, a) => h.page.evaluate(fn, a);
const shot = async (name) => { if (!SHOTS) return; await ev(() => { window.__tw.noRender = false; }); await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: SHOTS + name + '.png' }); await ev(() => { window.__tw.noRender = true; }); };
await ev(() => { localStorage.clear(); const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.weather.force('calm', { instant: true }); tw.state.g.money = 5000; tw.state.paused = false; });
const adv = (s) => ev((s) => { for (let i = 0; i < s * 10; i++) window.__tw.advance(0.1); }, s);
// (these checks are of the hints themselves. Waiting behind other news is tests/ui/news-turns-node.mjs; a new game's first minute is full of
// it, on the real clock, so here the line for news is held open.)
await ev(async () => { (await import('/reward-turns.js')).turns.busy = () => false; });

// ---- 5 the morning card (first, it is the first thing a new day shows)
{
  // (no card on the first day, and a lesson waits until it can be used: a second morning, a sailed route, some practice)
  await ev(() => { const tw = window.__tw, s = tw.state; s.g.day = 2; (s.g.travel ||= { v: 1, routes: {} }).routes['a~b'] = { km: 1, sec: 60, n: 1 }; s.g.skills.p.sailing = 1; ((s.g.tips ||= {}).seen ||= {}).skipper = 1; });   // (the skipper's own toast is checked below)
  await adv(10);
  const r = await ev(() => ({ el: document.querySelector('.tw-tip-card')?.textContent, on: document.querySelector('.tw-tip-card')?.classList.contains('show'), t: JSON.stringify(__tw.state.g.tips) }));
  ok('morning: the first tip is a pause menu tip and shows as a card', r.on && /Travel and crew/.test(r.el), r.el);
  await shot('morning-tip');
  await adv(8);
  ok('morning: the card fades after a few seconds', !(await ev(() => document.querySelector('.tw-tip-card').classList.contains('show'))));
  const seq = [];
  for (let d = 0; d < 3; d++) { await ev(() => { const s = __tw.state; s.g.day++; s.g.time = 7 / 24 * 1200; }); await adv(2.5); seq.push(await ev(() => document.querySelector('.tw-tip-card').textContent)); await adv(8); }
  ok('morning: the next mornings give the next tips (Skills, Camera, then the mode tips)', /Skills/.test(seq[0]) && /Camera/.test(seq[1]) && /sheet before a gust/.test(seq[2]), JSON.stringify(seq));
  const same = await ev(() => { __tw.state.g.time = 8 / 24 * 1200; return 1; }); await adv(3);
  ok('morning: only one tip a morning', !(await ev(() => document.querySelector('.tw-tip-card').classList.contains('show'))));
}
await ev(() => { __tw.state.g.travel.routes = {}; });
// ---- 1 the vane hint, 2 the docking hint
{
  const r = await ev(() => {
    const tw = __tw; tw.yard.record.up.vane = 0; tw.player.setMode('helm'); tw.advance(0.3); tw.advance(0.3);
    const none = document.getElementById('hint').textContent;
    tw.yard.record.up.vane = 1; tw.yard.shown.up.vane = 1; tw.advance(0.5); tw.advance(0.5);
    return { none, vane: document.getElementById('hint').textContent };
  });
  ok('helm hint: no vane, no V wind vane', !/wind vane/.test(r.none), r.none.slice(0, 120));
  ok('helm hint: vane fitted, V wind vane shows', /V wind vane/.test(r.vane), r.vane.slice(0, 160));
  await ev(() => { __tw.yard.record.up.vane = 0; __tw.yard.shown.up.vane = 0; });
  const d = await ev(async () => {
    const tw = __tw, DK = await import('./docking.js'), B = tw.docking.berths().find((x) => x.id === 'home:l'), H = DK.hullFor(0), st = tw.boat.debug.st;
    const th = Math.atan2(B.ax, B.az), al = B.a1 - 6;
    const put = (back, off, spd, yaw) => { const cx = B.ox + B.ax * (al - back) + B.nx * off, cz = B.oz + B.az * (al - back) + B.nz * off; tw.boat.position.set(cx - Math.sin(th + yaw) * H.zm, 0, cz - Math.cos(th + yaw) * H.zm); tw.boat.heading = th + yaw; tw.boat.speed = spd; st.lee = 0; st.yawRate = 0; };
    const out = {}; tw.player.setMode('helm');
    put(0, H.bmax + 1.2, 3.2, 0); tw.docking.update(0.4, 1); tw.docking.update(0.4, 1.4); out.fast = tw.docking.slowHint;
    put(0, H.bmax + 1.2, 0.4, 0); tw.docking.update(0.4, 2); out.slow = tw.docking.slowHint;
    put(0, H.bmax + 1.2, 1.0, 1.1); tw.docking.update(0.4, 3); out.angle = tw.docking.slowHint;
    put(-80, H.bmax + 60, 3.2, 0); tw.docking.update(0.4, 4); out.far = tw.docking.slowHint;
    put(0, H.bmax + 1.2, 3.2, 0); tw.boat.setAnchor(true); tw.docking.update(0.4, 5); out.anch = tw.docking.slowHint; out.anchState = tw.boat.anchorState; tw.boat.setAnchor(false);
    put(0, H.bmax + 1.2, 3.2, 0); tw.docking.update(0.4, 6); for (let i = 0; i < 4; i++) tw.advance(0.2);
    out.line = document.getElementById('sailHint').textContent;
    return out;
  });
  ok('docking: too fast near a berth shows Slow down to moor', d.fast === 'Slow down to moor', JSON.stringify(d));
  ok('docking: slow and parallel shows nothing', d.slow === '');
  ok('docking: a bad angle near the berth, still moving, shows it', d.angle === 'Slow down to moor');
  ok('docking: far from any berth shows nothing', d.far === '');
  ok('docking: anchor down shows nothing', d.anch === '');
  ok('docking: it is in the sail hint line', /Slow down to moor/.test(d.line), d.line);
  await shot('slow-down-to-moor');
  await ev(() => { __tw.boat.speed = 0; __tw.docking.update(0.4, 7); });
}
// ---- 3 outposts, 4 the skipper
{
  const r = await ev(async () => {
    const tw = __tw, O = tw.outposts, s = O.sites[0]; if (!s) return { none: true };
    tw.state.g.tips.outposts = {}; tw.state.g.tips.seen = {}; O.refreshMap();
    const marks = () => tw.world.mapPlaces.filter((m) => m.outpost && /outpost site/.test(m.name)).length;
    const before = marks();
    tw.player.setMode('helm'); tw.boat.position.set(s.x + 900, 0, s.z); tw.boat.speed = 0; tw.boat.anchorState = 'set';
    for (let i = 0; i < 40; i++) tw.advance(0.1);
    const far = marks();
    tw.boat.position.set(s.x + 200, 0, s.z);
    for (let i = 0; i < 40; i++) tw.advance(0.1);
    const t = document.querySelector('.tw-tip-toast');
    return { n: O.sites.length, before, far, near: marks(), always: tw.world.mapPlaces.find((m) => m.outpost && /outpost site/.test(m.name))?.always, toast: t.textContent, on: t.classList.contains('show'), seen: tw.state.g.tips.seen.outpost };
  });
  ok('outposts: sites exist', r.n > 0, JSON.stringify(r));
  ok('outposts: no mark before you have been near one', r.before === 0 && r.far === 0);
  ok('outposts: marked on the map, always shown, once you are near', r.near === 1 && r.always === true);
  ok('outposts: a one-time toast says how to build', r.on && /Outpost site/.test(r.toast) && r.seen === 1, r.toast);
  await shot('outpost-toast');
  const again = await ev(() => { const tw = __tw; for (let i = 0; i < 100; i++) tw.advance(0.1); const e = document.querySelector('.tw-tip-toast'); return e.classList.contains('show'); });
  ok('outposts: the toast fades and does not come back', !again);
  const sk = await ev(() => { const tw = __tw; tw.state.g.travel = tw.state.g.travel || {}; tw.state.g.travel.routes = { 'atoll~home': { km: 2.4, sec: 600, n: 1 } }; for (let i = 0; i < 40; i++) tw.advance(0.1); const e = document.querySelector('.tw-tip-toast'); return { t: e.textContent, on: e.classList.contains('show'), seen: tw.state.g.tips.seen.skipper, routes: tw.travel.routes().length }; });
  ok('skipper: after a route is sailed, one toast points to Travel and crew', sk.on && /skipper/.test(sk.t) && /Travel and crew/.test(sk.t) && sk.seen === 1, JSON.stringify(sk));
  await shot('skipper-toast');
}
// ---- 6 townsfolk, bait, fly
{
  const r = await ev(async () => {
    const tm = await import('./town.js'); const src = await (await fetch('./town.js')).text();
    const tk = await import('./tackle.js');
    return { harbour: /Small camps stand on the islands with no town/.test(src), cam: /Dr Quayle pays for good pictures[^']*pause menu/.test(src), fly: /wade the seagrass flats of the Tangle Isles/.test(src),
      bait: tk.TACKLE.find((x) => x.id === 'sandworm').how };
  });
  ok('town lines: Morwenna on outposts, a townsperson on the camera, Elowen on fly fishing', r.harbour && r.cam && r.fly, JSON.stringify(r));
  ok('bait text names the ground', /wet sand/.test(r.bait) && /rock/.test(r.bait), r.bait);
}
ok('no console errors', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await h.close(); process.exit(fails ? 1 : 0);

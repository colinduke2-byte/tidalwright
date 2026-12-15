// A whole voyage in the real page (Phase 11, task 4.2): home -> the open sea -> Tern Cay (the proving ground) -> the open sea -> home,
// standing a watch (passage mode, 30 times faster) the way the pause menu does, with the region loader and the moving origin as the
// game runs them, and a save at sea with a reload from it in the middle. One headless browser, a few minutes:
//   node --import ./tests/zone/on-index.mjs tests/region/voyage-e2e.mjs
// The flow: a new game at home; the boat is put at the helm 900 m inside the home ring with the course keeper holding the bearing of
// Tern Cay; the waypoint set as the world chart's planner sets it (g.waypoint = { region, x, z, gx, gz }; no g.voyage is set by hand:
// voyage.js makes the voyage when the watch carries her over the home ring, and provisions its stores there); the watch is started through voyage.start() (the call the pause menu's "Stand a watch" makes); the boat sails the watch's own passage
// step (boat.update is the passage, 30 x the polar) one 1/30 s step a frame near a ring and one 0.1 s step (the largest the passage
// takes) between, drawing off. At sea 42 km out, the game is saved, the page reloaded and Continue clicked (a real click): the save
// holds the region and the origin, and the page loads straight into the open sea; then the voyage goes on to the cay's ring, and Tern
// Cay loads. She anchors off the cay and landfall closes the voyage by itself (g.voyage = null); a second voyage, made the same way
// when she leaves the cay's ring with a waypoint at home, sails back (tacking), anchors off the atoll, and home is checked against how it was.
// Checks: no console errors; the region at each stage; the save's region and origin (origin + local = her global place); no frame at
// home after Continue; the stores went down by the crew-days the game clock says; the route log has the legs, one per voyage however
// often the watch is stood again; after the reload the place, the region, the origin, the watch, the stores, the route log and the
// fronts are back, and a save the load itself asked for (an achievement it earned) holds the loaded place; landfall at the cay and
// at home closes the voyage, keeps the log with its leg named for the landfall, and the stores stop; home at the end is as at the
// start (the height field on a grid, the region, the origin, nothing hidden, the atlas arrays, nothing of the test region drawn).
// Prints the frame times at each crossing.
import { open } from '../dive/harness.mjs';

// Gaps in the game that this test found. Each is "check name": it is reported as XGAP while the game lacks the feature, and a gap that
// starts to pass is reported as FIXED and fails the run, so the list cannot go stale.
const EXPECTED_GAPS = [
  // (none now: the save at sea, its load and landfall were fixed on wip/p11-seasave)
];
let fails = 0;
const ok = (name, cond, info = '') => {
  if (EXPECTED_GAPS.includes(name)) { if (cond) { console.log(`FIXED (remove from EXPECTED_GAPS) ${name}`); fails++; } else console.log(`XGAP ${name}${info ? '  ' + info : ''}`); return; }
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++;
};
const URL_Q = 'mute=1';

const h = await open('index.html', 'play=1&hour=12&mute=1', { width: 640, height: 360 });
h.page.setDefaultTimeout(240000);
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });

// ---- in-page helpers (installed again after the reload) ----
const install = () => h.ev(async () => {
  const tw = window.__tw, B = tw.boat, L = tw.regionLoader, W = tw.world, V = window.__twVoyage, g = tw.state.g;
  const O = await import('/origin.js'), Rg = await import('/region.js'), HH = await import('/regions/home-hide.js'), WCR = await import('/worldchart-rules.js');
  const { ringOf } = await import('/regions/loader.js'), TEST = (await import('/regions/test/region.js')).default, HOME = (await import('/regions/home/region.js')).default;
  const STO = await import('/stores-rules.js');
  const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  const E = window.__e2e = { frames: [], marks: [], n: 0, leg: '', whys: [], gameSec0: null, gameSecSum: 0, restarts: 0, stops: {} };
  const gsec = () => (tw.state.g.day | 0) * STO.DAY + (tw.state.g.time || 0);
  const gl = () => [B.position.x + O.ORIGIN.x, B.position.z + O.ORIGIN.z];
  const tick = () => new Promise((res) => setTimeout(res, 0));   // between frames: let the loader's import() settle
  Object.assign(E, { tw, B, L, W, V, O, Rg, HH, WCR, TEST, HOME, STO, gsec, gl, tick, ringOf });
  // one timed step; a change of region is a mark with the frames around it
  E.frame = (h = 1 / 30) => {
    const was = Rg.REGION.id, t0 = performance.now(), s0 = gsec();
    tw.advance(h, h); const ms = performance.now() - t0; E.gameSecSum += gsec() - s0;
    E.n++; E.frames.push([E.n, E.leg, +ms.toFixed(1), L.state]);
    if (Rg.REGION.id !== was) E.marks.push({ n: E.n, from: was, to: Rg.REGION.id, origin: [O.ORIGIN.x, O.ORIGIN.z], ms: +ms.toFixed(1), at: gl().map(Math.round) });
  };
  E.ensureWatch = () => { if (V.on) return true; const c = V.canStart(); if (!c.ok) { E.whys.push(c.text); return false; } const w = V.lastWhy; const r = V.start(); if (r.ok) { E.restarts++; E.stops[w] = (E.stops[w] || 0) + 1; } return r.ok; };
  /** Sail under the watch until `until()` (frames: 1/30 s steps within `near` metres of a ring, else `bigH`), at most `max` steps. */
  E.sail = async (until, max, { h = 1 / 30, batch = 1, to = null } = {}) => {
    for (let i = 0; i < max && !until(); i += batch) {
      if (to && i % 5 === 0) E.steer(to);
      E.ensureWatch();
      for (let k = 0; k < batch; k++) E.frame(h);
      await tick();
    }
    return until();
  };
  E.lastWhy = () => V.lastWhy;
  // a place to anchor off island I: west of it, the first water 4 to 35 m deep (the chain reaches 40 m)
  E.anchorSpot = (I) => { for (let d = (I.r || 0) + 40; d < (I.r || 0) + 1800; d += 20) { const x = I.x - d, depth = -tw.world.groundAt(x, I.z); if (depth >= 4 && depth <= 35) return { x, z: I.z, depth }; } return null; };
  E.fieldHash = () => { let a = 2166136261 >>> 0; for (let i = 0; i < 32; i++) for (let j = 0; j < 32; j++) { const v = Math.round(tw.world.groundAt(-6000 + i * 400, -6000 + j * 400) * 1000); a = Math.imul(a ^ (v & 0xffff), 16777619) >>> 0; a = Math.imul(a ^ ((v >> 16) & 0xffff), 16777619) >>> 0; } return a; };

  // Upwind she cannot hold the course a watch needs (a polar of nothing): the course keeper is set to the nearer tack, as a skipper would,
  // and the watch stood again on each (each is a leg in the route log). Direct when the polar allows it.
  E.side = 0; E.from = null;
  E.steer = (to) => {
    const P = tw.yard.pilot, [x, z] = gl(), dx = to.x - x, dz = to.z - z, d = Math.atan2(dx, dz), ws = tw.ocean.wind.speed;
    const pn = V.polarNow(), wd = wrapPi(pn.twa + B.heading - Math.PI);   // the wind's direction, as voyage.js reads it
    const sp = (h) => V.polar(wrapPi(wd + Math.PI - h), ws).speed;
    let want = d;
    if (E.tackMode ? sp(d) < 2.6 : sp(d) < 1.6) {
      E.tackMode = true;
      const A = 1.15, hs = [wrapPi(wd + Math.PI + A), wrapPi(wd + Math.PI - A)], sideOf = (h) => Math.sign(Math.sin(h - d));
      if (!E.from) E.from = { x, z, d };
      const f = E.from, p = [Math.cos(f.d), -Math.sin(f.d)], xt = (x - f.x) * p[0] + (z - f.z) * p[1];
      if (!E.side) E.side = sideOf(hs[0]) * Math.cos(hs[0] - d) >= sideOf(hs[1]) * Math.cos(hs[1] - d) ? sideOf(hs[0]) : sideOf(hs[1]);
      if (xt * E.side > 7000) E.side = -E.side;
      want = sideOf(hs[0]) === E.side ? hs[0] : hs[1];
    } else { E.from = null; E.side = 0; E.tackMode = false; }
    if (Math.abs(wrapPi(want - P.hdg)) > 0.1) { const was = V.on; if (was) V.stop('key', null); P.on = true; P.compass = true; P.hdg = want; B.heading = want; if (was) E.ensureWatch(); E.tacks = (E.tacks || 0) + 1; }
    return want;
  };
  // the course keeper on the bearing of a global place, and g.voyage for it
  E.setCourse = (to) => { const [x, z] = gl(), hdg = Math.atan2(to.x - x, to.z - z); const P = tw.yard.pilot; P.on = true; P.compass = true; P.hdg = hdg; B.heading = hdg; B.speed = Math.max(B.speed, 3); return hdg; };
  return true;
});
await install();

// ---- 1. a new game at home, a boat fit to stand a watch ----
const r0 = await h.ev(async () => {
  const E = window.__e2e, { tw, B, Rg, O, HOME, ringOf, TEST, STO } = E, g = tw.state.g;
  const out = {};
  E.leg = 'home';
  out.newGame = !tw.menu.onTitle && Rg.REGION.id === 'home' && g.voyage == null;
  out.chart0 = JSON.stringify(g.chart);
  tw.player.setMode('helm');
  tw.yard.record.up = { ...(tw.yard.record.up || {}), vane: 2 };   // a course keeper aboard (shipyard.js up('vane') >= 2)
  // (no 'change' here: the achievement for a fitted boat is earned by the load after the reload, and the save it asks for must
  // wait until the boat is placed, state.js worldApplied; the position check after the reload covers it)
  tw.weather.force('calm', { instant: true });
  for (let i = 0; i < 30; i++) E.frame();
  // the height field of the home sea on a 32 x 32 grid, as it is now (home-same.mjs hashes the same kind of grid in node)
  E.t0 = out.t0 = { day: g.day, time: g.time }; out.field0 = E.fieldHash();   // (the sea floor moves with the game clock, so the end is hashed at the same clock)
  out.ids0 = { islands: Rg.islands() === HOME.atlas.islands, zones: Rg.zones() === HOME.atlas.zones };
  out.homeRing = ringOf(HOME); out.testRing = ringOf(TEST);
  // set sail: the helm 900 m inside the home ring, the cay is the destination (the planner's waypoint: local to its region, and gx, gz global)
  const cay = TEST.atlas.islands[0], to = { x: TEST.at.x + cay.x - 450, z: TEST.at.z + cay.z };   // 450 m west of the cay, the way crossing.mjs arrives
  E.to = to; out.to = to;
  B.position.set(out.homeRing - 900, 0, -1500); B.speed = 3;
  E.hdg = E.setCourse(to);
  tw.cam.reset(E.hdg); tw.cam.settle();
  for (let i = 0; i < 90; i++) E.frame();   // the vane settles her on the course, under sail
  g.waypoint = { x: to.x - TEST.at.x, z: to.z - TEST.at.z, region: 'test', gx: to.x, gz: to.z };   // (worldchart.js setWaypoint; the seed comes from the game clock, the same every run)
  out.noVoyage = g.voyage == null;
  out.can = E.V.canStart();
  return out;
});
ok('a new game starts at home with no voyage', r0.newGame && r0.noVoyage);
ok('the home atlas arrays are the home package\'s', r0.ids0.islands && r0.ids0.zones);
ok('the watch can be stood: the cay is the destination, the vane holds her, open water, no storm', r0.can.ok, r0.can.text);

// ---- 2. stand the watch and sail out of home ----
const L1 = await h.ev(async () => {
  const E = window.__e2e, { V, Rg, O, tw } = E, g = tw.state.g, out = {};
  E.leg = 'on watch at home';
  const r = V.start(); out.started = r.ok && V.on; out.startText = r.text;
  out.watch0 = V.watch && { hdg: V.watch.hdg, compass: V.watch.compass };
  out.gameSecStart = E.gsec();
  out.madeAtHome = !!(g.voyage && g.voyage.watch && g.voyage.watch.made && !g.voyage.stores);   // at home the watch has only its own record
  for (let i = 0; i < 15; i++) E.frame();
  out.fronts = tw.weather.fronts.length; out.wxVoyage = !!tw.weather.voyage;
  out.route = g.voyage.route || null;
  // out of home across its ring: one 1/30 s step a frame
  E.leg = 'leave home'; out.left = await E.sail(() => Rg.REGION.id === 'open', 6000, { h: 1 / 30 });
  out.regionAfterLeave = Rg.REGION.id; out.autoShift = O.AUTO_SHIFT.on; out.hidden = E.HH.hiddenAway().length;
  E.gameSecSum = 0;   // the stores count from here: the voyage was made and provisioned on the step she crossed
  const v = g.voyage; out.voyage = v && { from: v.from, to: v.to, made: !!(v.watch && v.watch.made), sea: v.sea, dest: v.dest, stores: v.stores && { ...v.stores } };
  out.onWatch = V.on; out.at = E.gl();
  return out;
});
ok('standing a watch from voyage.start() (the pause menu\'s call) put her on watch', L1.started, L1.startText);
ok('the watch at home has its own record only (no voyage yet, no stores)', L1.madeAtHome);
ok('the voyage has its weather: route fronts set from the planner\'s waypoint', L1.wxVoyage, `${L1.fronts} fronts`);
{ const v = L1.voyage, st = v && v.stores;
  ok('over the ring the watch\'s record became the voyage: from home to the proving ground, out at sea, bound for the waypoint', v && !v.made && v.from === 'home' && v.to === 'test' && v.sea === 1 && v.dest && v.dest.x === r0.to.x && v.dest.z === r0.to.z, JSON.stringify(v));
  ok('the stores were provisioned as she crossed (the cask full, food aboard)', st && st.full && st.water === st.full.water && st.food > 0, JSON.stringify(st)); }
ok('region at sea: crossed home\'s ring into the open sea on watch, AUTO_SHIFT on, home\'s meshes hidden', L1.left && L1.regionAfterLeave === 'open' && L1.autoShift && L1.hidden >= 15, `${L1.regionAfterLeave} hidden ${L1.hidden}`);
ok('still on watch across the ring', L1.onWatch, JSON.stringify(L1.at));

// ---- 3. the open sea to 30 km, a save, a reload ----
const S1 = await h.ev(async () => {
  const E = window.__e2e, { V, Rg, O, tw, B } = E, g = tw.state.g, out = {};
  E.leg = 'open sea';
  const from = E.gl();
  out.reached = await E.sail(() => E.gl()[0] > 42000, 12000, { h: 0.1, batch: 10 });
  out.region = Rg.REGION.id; out.originAt = [O.ORIGIN.x, O.ORIGIN.z]; out.onWatch = V.on; out.restarts = E.restarts; out.whys = E.whys.slice(-3);
  for (let i = 0; i < 5; i++) E.frame();
  // what the save must bring back
  out.pre = E.snap = (() => ({
    global: E.gl(), region: Rg.REGION.id, origin: [O.ORIGIN.x, O.ORIGIN.z], watch: V.on, wlen: V.watch && V.watch.km,
    stores: { water: g.voyage.stores.water, food: g.voyage.stores.food }, legs: g.chart.log.length, pts: E.WCR.pointCount(g.chart.log), openLeg: !!E.WCR.openLeg(g.chart),
    fronts: JSON.stringify(tw.weather.fronts), route: JSON.stringify(g.voyage.route), seed: g.voyage.seed, dest: g.voyage.dest, kmDr: g.voyage.dr && g.voyage.dr.km,
    day: g.day, time: g.time, hdg: B.heading }))();
  out.saved = tw.state.save();
  { const sv = JSON.parse(localStorage.getItem('tidewright.save.v1') || 'null'); out.inSave = sv && { v: sv.version, watch: sv.voyage && sv.voyage.watch, up: sv.yard && sv.yard.up, keys: sv.yard && Object.keys(sv.yard) }; }
  out.worldSaved = JSON.stringify(g.world || tw.state.writeWorld());
  out.gameSecEnd = E.gsec();
  return out;
});
ok('reached 42 km out under the watch, across the open sea (origin shifts)', S1.reached && S1.region === 'open' && (S1.originAt[0] !== 0 || S1.originAt[1] !== 0), `${S1.region} origin ${S1.originAt} restarts ${S1.restarts} ${S1.whys.join(' | ')}`);
ok('on watch at sea', S1.onWatch);
ok('the route log has a leg with points, open', S1.pre.legs >= 1 && S1.pre.pts > 5 && S1.pre.openLeg, `${S1.pre.legs} legs, ${S1.pre.pts} points`);
ok('the voyage has fronts', S1.pre.fronts.length > 4, S1.pre.fronts.slice(0, 80));
ok('saved at sea', S1.saved);
console.log('  saved world:', S1.worldSaved);
console.log('  in the save:', JSON.stringify(S1.inSave));
{ const w = JSON.parse(S1.worldSaved), o = w.origin || { ix: 0, iz: 0 };
  ok('the save records the region she is in', w.region === S1.pre.region, `saved "${w.region}", she is in "${S1.pre.region}"`);
  ok('the save records the origin, so the saved position is global', Math.hypot(o.ix * 4096 + w.boat.x - S1.pre.global[0], o.iz * 4096 + w.boat.z - S1.pre.global[1]) < 2, `saved boat ${Math.round(w.boat.x)},${Math.round(w.boat.z)} origin ${o.ix},${o.iz} -> ${Math.round(o.ix * 4096 + w.boat.x)},${Math.round(o.iz * 4096 + w.boat.z)}; she is at ${S1.pre.global.map(Math.round)}`); }

// save, reload the page, Continue with a real click
const frames1 = await h.ev(() => ({ frames: window.__e2e.frames, marks: window.__e2e.marks, n: window.__e2e.n, sum: window.__e2e.gameSecSum, restarts: window.__e2e.restarts }));
await h.page.goto(`http://tw.test/index.html?${URL_Q}`);   // (not a reload: ?play=1 would start a new game over the save)
await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 240000 });
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const clickContinue = async () => {
  const at = await h.ev(() => { const e = [...document.querySelectorAll('.twm .twm-btn')].find((b) => b.textContent.trim().startsWith('Continue')); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  if (!at) return false; await h.page.mouse.click(at.x, at.y); return true;
};
// every animation frame from the click on: the region the page is in (loading must not stop at home first)
await h.ev(async () => { const Rg = await import('/region.js'); const rec = window.__regionsSeen = []; const f = () => { if (!window.__tw.menu.onTitle) rec.push(Rg.REGION.id); if (rec.length < 400) requestAnimationFrame(f); }; requestAnimationFrame(f); });
ok('Continue is offered after the reload and takes a real click', await clickContinue());
await h.page.waitForTimeout(2500);
{ const seen = await h.ev(() => window.__regionsSeen.slice());
  ok('after Continue no frame is in the home sea: the save is loaded straight into the open sea', seen.length > 0 && seen.every((r) => r === S1.pre.region), `${seen.length} frames, ${[...new Set(seen)].join(', ')}`); }
await install();
await h.ev((t0) => { window.__e2e.t0 = t0; }, r0.t0);
const A1 = await h.ev(async () => {
  const E = window.__e2e, { V, Rg, O, tw, B } = E, g = tw.state.g, out = {};
  out.fieldLoaded = Rg.REGION.id === 'home' ? E.fieldHash() : null;
  for (let i = 0; i < 3; i++) E.frame();   // a few steps: the load handlers have run and the stores took the voyage up again
  out.post = {
    global: E.gl(), region: Rg.REGION.id, origin: [O.ORIGIN.x, O.ORIGIN.z], watch: V.on,
    stores: g.voyage && g.voyage.stores ? { water: g.voyage.stores.water, food: g.voyage.stores.food } : null,
    legs: g.chart.log.length, pts: E.WCR.pointCount(g.chart.log), fronts: JSON.stringify(tw.weather.fronts), route: g.voyage && JSON.stringify(g.voyage.route),
    seed: g.voyage && g.voyage.seed, dest: g.voyage && g.voyage.dest, day: g.day, time: g.time, vane: tw.yard.pilot.on && tw.yard.pilot.compass, hdg: B.heading, hasVoyage: !!g.voyage };
  out.saved = (() => { const sv = JSON.parse(localStorage.getItem('tidewright.save.v1') || 'null'); return sv && sv.world; })();
  out.lastWhy = V.lastWhy; out.watchSaved = !!(g.voyage && g.voyage.watch); out.vaneUp = tw.yard.record.up && tw.yard.record.up.vane; out.pilot = { ...tw.yard.pilot, steer: undefined };
  return out;
});
const pre = S1.pre, post = A1.post;
ok('after the reload the voyage is back (same seed and destination)', post.hasVoyage && post.seed === pre.seed && JSON.stringify(post.dest) === JSON.stringify(pre.dest));
ok('after the reload the stores are those saved (within the steps run since)', post.stores && Math.abs(post.stores.water - pre.stores.water) < 0.01 && Math.abs(post.stores.food - pre.stores.food) < 0.01, JSON.stringify(post.stores) + ' vs ' + JSON.stringify(pre.stores));
ok('after the reload the route log is back with its leg', post.legs === pre.legs && post.pts >= pre.pts - 1, `${post.legs} legs, ${post.pts} points vs ${pre.pts}`);
ok('after the reload the fronts are the same fronts', post.fronts === pre.fronts, post.fronts.slice(0, 60));
ok('after the reload the region and the origin are the saved ones', post.region === pre.region && Math.abs(post.origin[0] - pre.origin[0]) <= 4096 && Math.abs(post.origin[1] - pre.origin[1]) <= 4096, `${post.region} origin ${post.origin} vs ${pre.region} ${pre.origin}`);
{ const w = A1.saved, o = (w && w.origin) || { ix: 0, iz: 0 };   // a save written by the load (the achievement it earned) holds the loaded place, not the spawn
  ok('no save made while loading put the new game\'s spawn over the loaded place', w && Math.hypot(o.ix * 4096 + w.boat.x - pre.global[0], o.iz * 4096 + w.boat.z - pre.global[1]) < 30, w ? `saved ${w.region} ${Math.round(o.ix * 4096 + w.boat.x)},${Math.round(o.iz * 4096 + w.boat.z)} vs ${pre.global.map(Math.round)}` : 'no save'); }
ok('no console errors up to the reload', h.errors.length === 0, h.errors.slice(0, 4).join(' | '));

const R2 = await h.ev(async ({ pre, to }) => {
  const E = window.__e2e, { V, Rg, O, tw, B, L } = E, g = tw.state.g, out = {};
  E.leg = 'restore'; E.to = to;
  out.global0 = E.gl(); out.region0 = Rg.REGION.id; out.watch0 = V.on; out.vane0 = tw.yard.pilot.on && tw.yard.pilot.compass; out.why0 = V.lastWhy;
  out.arrivedOpen = await E.sail(() => Rg.REGION.id === 'open', 600, { h: 0.1, batch: 3 });
  out.region = Rg.REGION.id; out.origin = [O.ORIGIN.x, O.ORIGIN.z]; out.watch = V.on; out.global = E.gl(); out.state = L.state; out.restarts = E.restarts;
  return out;
}, { pre, to: r0.to });
ok('after the reload she stands where she was (within the steps run since)', Math.hypot(R2.global0[0] - pre.global[0], R2.global0[1] - pre.global[1]) < 30, `${R2.global0.map(Math.round)} vs ${pre.global.map(Math.round)}`);
ok('after the reload the watch is back, with the course keeper holding her (not ended on the first step)', R2.watch0 && R2.vane0, `watch ${R2.watch0} keeper ${R2.vane0} last why ${R2.why0}; saved watch ${A1.watchSaved}, up ${A1.vaneUp}, pilot ${JSON.stringify(A1.pilot)}`);
ok('region at each stage: after the reload she is on the open sea, still on watch', R2.arrivedOpen && R2.region === 'open' && R2.watch, `${R2.region} origin ${R2.origin} state ${R2.state} on watch ${R2.watch}`);

// ---- 4. on to the proving ground: its ring, then Tern Cay ----
const T1 = await h.ev(async () => {
  const E = window.__e2e, { V, Rg, O, tw, B, TEST, W, L } = E, g = tw.state.g, out = {};
  E.leg = 'open sea 2';
  out.toRing = await E.sail(() => Math.hypot(E.gl()[0] - TEST.at.x, E.gl()[1] - TEST.at.z) < E.ringOf(TEST) + 1500 || Rg.REGION.id === 'test', 12000, { h: 0.1, batch: 10 });
  E.leg = 'approach';
  out.arrived = await E.sail(() => Rg.REGION.id === 'test', 4000, { h: 1 / 30 });
  out.region = Rg.REGION.id; out.originAt = [O.ORIGIN.x, O.ORIGIN.z]; out.watchAtArrival = V.on; out.autoShift = O.AUTO_SHIFT.on;
  E.leg = 'test';
  // the watch ends by itself within 3 km of land; she sails on to the cay as the physics has her, the keeper holding the course
  const cay = TEST.atlas.islands[0];
  out.cayLocal = [cay.x, cay.z];
  // the last 2.5 km to the cay's beach are put behind her as crossing.mjs does (the watch is over: she is under the physics, at 3 m/s)
  B.position.set(cay.x - 450, 0, cay.z); B.speed = 0; out.toCay = true;
  for (let i = 0; i < 60; i++) { E.frame(); if (i % 10 === 0) await E.tick(); }
  out.cayLoaded = W._islands.list.some((q) => q.region === 'test' && q.state === 'loaded');
  out.region2 = Rg.REGION.id; out.onWatch = V.on; out.why = V.lastWhy; out.at = [B.position.x, B.position.z];
  out.cayDist = Math.hypot(B.position.x - cay.x, B.position.z - cay.z);
  out.newPrograms = null;
  return out;
});
ok('region at each stage: the open sea on the way to the proving ground', T1.toRing, '');
ok('region at each stage: arrived in the proving ground; the origin is its centre; AUTO_SHIFT off', T1.arrived && T1.region === 'test' && T1.originAt[0] === 98304 && T1.originAt[1] === -40960 && !T1.autoShift, `${T1.region} origin ${T1.originAt}`);
ok('Tern Cay loaded through the usual streaming', T1.cayLoaded, `${Math.round(T1.cayDist)} m from the cay`);
ok('the watch handed her back before the cay (land within 3 km)', !T1.onWatch && T1.why === 'land', `on ${T1.onWatch} why ${T1.why}`);

// ---- 5. the voyage is over at landfall; stores and log so far ----
const M1 = await h.ev(async () => {
  const E = window.__e2e, { V, Rg, O, tw, B, STO, WCR } = E, g = tw.state.g, out = {};
  out.gameDays = E.gameSecSum / STO.DAY; out.stores = g.voyage && g.voyage.stores ? { water: g.voyage.stores.water, food: g.voyage.stores.food, full: g.voyage.stores.full } : null;
  out.crew = V.stores.view() && V.stores.view().crew;
  out.log = g.chart.log.map((l) => ({ open: !!l.open, from: l.from, to: l.to, hrs: l.hrs, pts: l.pts ? l.pts.length >> 1 : 0, stores: l.stores || null }));
  out.legKm = g.voyage && g.voyage.legKm; out.morale = g.voyage && g.voyage.morale;
  out.openBefore = g.voyage != null;   // under way off the cay, not anchored: no landfall yet
  return out;
});
// the page was reloaded once: the game days counted in E before the reload are in `frames1.sum`, those after the reload in M1.gameDays
const totalDays = (frames1.sum) / 1200 + M1.gameDays;
const st0 = L1.voyage.stores, used = M1.stores ? st0.water - M1.stores.water : NaN, usedFood = M1.stores ? st0.food - M1.stores.food : NaN;
console.log(`  game days sailed ${totalDays.toFixed(3)} (${frames1.sum.toFixed(0)} s before the reload, then ${(M1.gameDays * 1200).toFixed(0)} s); crew ${M1.crew}; stores used: water ${used.toFixed(3)}, food ${usedFood.toFixed(3)}; legKm ${M1.legKm}`);
ok('the stores went down by the expected crew-days (game days x crew), water and food', M1.crew >= 1 && Math.abs(used - totalDays * M1.crew) < 0.03 * Math.max(1, totalDays) + 0.02 && Math.abs(usedFood - totalDays * M1.crew) < 0.03 * Math.max(1, totalDays) + 0.02, `${used.toFixed(3)} / ${usedFood.toFixed(3)} vs ${(totalDays * M1.crew).toFixed(3)}`);
ok('a day-long passage: about one game day for the 106 km, not seconds', totalDays > 0.6 && totalDays < 1.6, `${totalDays.toFixed(3)} days`);
ok('the route log has the legs of the passage (the log has a finished leg with points and the stores it used)', M1.log.length >= 1 && M1.log.some((l) => !l.open && l.pts > 5), JSON.stringify(M1.log));
ok('off the cay and not anchored, the voyage is still under way', M1.openBefore);

// landfall: she anchors off the cay, and the voyage closes by itself; the stores stop; the log is kept
const LF = await h.ev(async () => {
  const E = window.__e2e, { tw, B, TEST } = E, g = tw.state.g, out = {};
  E.leg = 'at Tern Cay';
  const legs0 = g.chart.log.length;
  const cay = TEST.atlas.islands[0], spot = out.spot = E.anchorSpot(cay);   // she comes in to anchoring depth off the cay's west side
  if (spot) { B.position.set(spot.x, 0, spot.z); B.speed = 0; for (let i = 0; i < 5; i++) E.frame(); }
  out.anchor = B.setAnchor(true);
  for (let i = 0; i < 30; i++) { E.frame(); if (i % 10 === 0) await E.tick(); }
  out.closed = g.voyage == null; out.legs = g.chart.log.length; out.legs0 = legs0;
  const L = g.chart.log[g.chart.log.length - 1]; out.last = L && { to: L.to, open: !!L.open, vid: L.vid || null };
  out.testName = TEST.name; out.chip = E.V.stores.view();
  out.said = [...document.querySelectorAll('body *')].some((e) => e.children.length === 0 && /Landfall at /.test(e.textContent || ''));
  const s0 = E.gsec(); for (let i = 0; i < 60; i++) E.frame(); out.stillClosed = g.voyage == null && E.gsec() > s0;
  return out;
});
ok('landfall closes the voyage by itself: anchored off Tern Cay inside its ring', LF.closed, JSON.stringify(LF.anchor));
ok('at landfall the route log is kept and its leg is closed and named for the cay', LF.legs === LF.legs0 && LF.last && !LF.last.open && LF.last.to === LF.testName, JSON.stringify(LF));
ok('after landfall the stores stop (no voyage, no stores line) while the clock runs', LF.stillClosed && LF.chip == null);
const memCay = await h.ev(() => { const E = window.__e2e, { tw, W } = E; return { regionGeo: tw.renderer.info.memory.geometries, islands: W._islands.list.filter((q) => q.region === 'test').map((q) => q.state) }; });
console.log('  at the cay:', JSON.stringify(memCay));
ok('no console errors at the cay', h.errors.length === 0, h.errors.slice(0, 4).join(' | '));

// ---- 6. sail home: a new voyage, the home sea as its destination ----
const H1 = await h.ev(async () => {
  const E = window.__e2e, { V, Rg, O, tw, B, TEST, W, L, HOME, STO } = E, g = tw.state.g, out = {};
  const to = { x: 4000, z: -1500 };   // home waters, inside the ring on the east side (global = local at home)
  E.to = to; const before = E.gsec();
  // leave the cay's neighbourhood westward at 1/30 s steps to the cay's ring; the keeper holds the bearing of home
  B.setAnchor(false); B.position.set(-E.ringOf(TEST) + 900, 0, 0); B.speed = 3;   // (the anchor comes up: she anchored for the landfall)
  const hdg = E.setCourse(to); tw.cam.reset(hdg); tw.cam.settle();
  out.noVoyage = g.voyage == null;
  g.waypoint = { x: to.x, z: to.z, region: 'home', gx: to.x, gz: to.z };   // the planner's waypoint at home, set from another region (worldchart.js)
  for (let i = 0; i < 30; i++) E.frame();
  out.enc = JSON.stringify(tw.encounters.active); out.sea = JSON.stringify(tw.encounters.seaActive ? tw.encounters.seaActive() : null);
  for (let i = 0; i < 6000 && !V.on; i++) { E.steer(to); if (E.ensureWatch()) break; E.frame(0.1); if (i % 10 === 0) await E.tick(); }   // (an encounter near the boat holds a watch back until it is over)
  out.can = V.on ? { ok: true, text: '' } : V.canStart(); out.started = V.on; out.waited = E.n;
  E.leg = 'leave test'; out.left = await E.sail(() => Rg.REGION.id === 'open', 6000, { h: 1 / 30, to });
  out.regionLeave = Rg.REGION.id; out.autoShiftLeave = O.AUTO_SHIFT.on;
  E.gameSecSum = 0; { const v = g.voyage; out.stores0 = v && v.stores ? { ...v.stores } : null; out.voyage = v && { from: v.from, to: v.to, made: !!(v.watch && v.watch.made), dest: v.dest }; out.vid = v ? `${v.seed >>> 0}/${v.day0 | 0}/${v.from}` : ''; }
  for (let i = 0; i < 20; i++) { E.frame(); if (i % 5 === 0) await E.tick(); }
  E.leg = 'open sea home'; out.homeBound = await E.sail(() => Math.hypot(...E.gl()) < E.ringOf(HOME) + 2500, 30000, { h: 0.1, batch: 10, to });
  E.leg = 'arrive home'; out.home = await E.sail(() => Rg.isHome(), 6000, { h: 1 / 30, to }); out.tacks = E.tacks || 0;
  out.region = Rg.REGION.id; out.origin = [O.ORIGIN.x, O.ORIGIN.z]; out.autoShift = O.AUTO_SHIFT.on; out.hidden = E.HH.hiddenAway().length;
  out.onWatch = V.on; out.at = E.gl();
  out.days = E.gameSecSum / STO.DAY; out.stores = g.voyage && g.voyage.stores ? { water: g.voyage.stores.water, food: g.voyage.stores.food } : null; out.crew = V.stores.view() ? V.stores.view().crew : 1;
  out.legs = g.chart.log.length; out.voyLegs = g.chart.log.filter((l) => l.vid && l.vid === out.vid).length;
  return out;
});
console.log(`  return: ${H1.days.toFixed(3)} game days, stores ${JSON.stringify(H1.stores0)} -> ${JSON.stringify(H1.stores)}`);
ok('the return voyage started on watch from the proving ground', H1.can.ok && H1.started, `${H1.can.text} (encounters ${H1.enc} sea ${H1.sea})`);
ok('region at each stage: left the proving ground into the open sea, AUTO_SHIFT on', H1.left && H1.regionLeave === 'open' && H1.autoShiftLeave);
ok('the return voyage was made as she left the proving ground: from it, bound home, provisioned (none set by hand)', H1.noVoyage && H1.voyage && !H1.voyage.made && H1.voyage.from === 'test' && H1.voyage.to === 'home' && H1.voyage.dest && H1.voyage.dest.x === 4000 && H1.stores0 && H1.stores0.full, JSON.stringify([H1.voyage, H1.stores0]));
ok('region at each stage: back at home: region home, origin 0, AUTO_SHIFT off, nothing hidden', H1.home && H1.region === 'home' && H1.origin[0] === 0 && H1.origin[1] === 0 && !H1.autoShift && H1.hidden === 0, `${H1.region} origin ${H1.origin} hidden ${H1.hidden}`);
{ const s0 = H1.stores0 || { water: NaN, food: NaN };
  ok('the stores went down on the way home by game days x crew', H1.stores && Math.abs((s0.water - H1.stores.water) - H1.days * H1.crew) < 0.03 * Math.max(1, H1.days) + 0.02 && Math.abs((s0.food - H1.stores.food) - H1.days * H1.crew) < 0.03 * Math.max(1, H1.days) + 0.02, `water -${(s0.water - H1.stores.water).toFixed(3)} food -${(s0.food - H1.stores.food).toFixed(3)} vs ${(H1.days * H1.crew).toFixed(3)}`); }
ok('the route log has the legs of both passages', H1.legs >= 2, `${H1.legs} legs`);
ok('a tacked passage is one leg in the route log (the watches of one voyage carry on one leg)', H1.voyLegs === 1, `${H1.voyLegs} legs for the return voyage, ${H1.tacks} tacks, ${H1.legs} legs in all`);

// ---- 7. home is back to normal ----
const N1 = await h.ev(async () => {
  const E = window.__e2e, { V, Rg, O, tw, B, W, HOME, TEST, L } = E, g = tw.state.g, out = {};
  if (V.on) V.stop('key', null);
  // landfall at home: anchored off the atoll, the voyage closes by itself (as at the cay)
  { const I = HOME.atlas.islands.find((q) => q.id === 'atoll') || HOME.atlas.islands[1], spot = E.anchorSpot(I); out.homeSpot = spot;
    if (spot) { B.position.set(spot.x, 0, spot.z); B.speed = 0; for (let i = 0; i < 5; i++) E.frame(); } out.homeAnchor = B.setAnchor(true); }
  E.leg = 'landfall home';
  for (let i = 0; i < 30; i++) { E.frame(); if (i % 10 === 0) await E.tick(); }
  out.homeLandfall = g.voyage == null;
  B.setAnchor(false);
  E.leg = 'home';
  for (let i = 0; i < 90; i++) { E.frame(); if (i % 10 === 0) await E.tick(); }
  let q = 0; while (W.disposer.pending && q++ < 600) { E.frame(); await E.tick(); }
  out.queue = W.disposer.pending; out.stats = W.disposer.stats;
  out.fieldAtEnd = E.fieldHash(); { const d = g.day, t = g.time; g.day = E.t0.day; g.time = E.t0.time; E.frame(); out.field = E.fieldHash(); g.day = d; g.time = t; }
  out.atlas = { islands: Rg.islands() === HOME.atlas.islands, zones: Rg.zones() === HOME.atlas.zones, wrecks: Rg.wrecks() === HOME.atlas.wrecks, isHome: Rg.isHome(), region: Rg.REGION.id };
  out.state = L.state;
  // nothing of the proving ground is drawn: no loaded test island, no object of the cay in the scene, the map and zones hold home's
  const testIds = new Set([...TEST.atlas.islands, ...TEST.atlas.zones, ...TEST.atlas.wrecks].map((x) => x.id));
  out.testIslands = W._islands.list.filter((q) => q.region === 'test' && (q.state === 'loaded' || (q.res && q.res.group && q.res.group.visible))).length;
  out.testObjects = []; tw.scene.traverse((o) => { if (o.visible && /test-|Tern Cay|Grey Skerry|proving/i.test(o.name || '')) out.testObjects.push(o.name); });
  for (let i = 0; i < 3; i++) tw.map.update(1);
  const ids = (a) => a.map((x) => x.id || x.name);
  out.mapTest = [...ids(tw.map.foundIslands), ...ids(tw.map.features.islands), ...ids(tw.map.seenZones), ...ids(tw.zones.wrecks)].filter((id) => testIds.has(id));
  out.homeIslandsOnMap = tw.map.features.islands.length === HOME.atlas.islands.length;
  out.tiles = W._tiles.group.visible;
  out.homeHidden = E.HH.hiddenAway().length; out.autoShift = O.AUTO_SHIFT.on; out.origin = [O.ORIGIN.x, O.ORIGIN.z];
  out.mem = { geo: tw.renderer.info.memory.geometries, tex: tw.renderer.info.memory.textures };
  out.voyage = g.voyage; out.watch = V.on; out.travelPace = tw.travel ? tw.travel.pace : 1;
  out.stats2 = { loader: L.stats.events.length, failed: L.stats.failed || 0, fetches: L.stats.fetches, arrivals: L.stats.arrivals, leaves: L.stats.leaves };
  return out;
});
const field0 = r0.field0;
ok('home is back: the height field on the grid is the one before the voyage (home-same style)', N1.field === field0, `${N1.field} vs ${field0} before the voyage (${A1.fieldLoaded} just after the reload)`);
ok('home is back: region home, the atlas arrays are the home package\'s, the loader is at home', N1.atlas.isHome && N1.atlas.islands && N1.atlas.zones && N1.atlas.wrecks && N1.state === 'home', JSON.stringify(N1.atlas) + ' ' + N1.state);
ok('landfall at home closes the return voyage by itself (anchored off the atoll)', N1.homeLandfall, JSON.stringify([N1.homeSpot, N1.homeAnchor]));
ok('home is back: origin 0, AUTO_SHIFT off, no home module hidden, no watch, no voyage', N1.origin[0] === 0 && N1.origin[1] === 0 && !N1.autoShift && N1.homeHidden === 0 && !N1.watch && N1.voyage == null);
ok('home is back: the dispose queue emptied and nothing failed', N1.queue === 0 && N1.stats.failed === 0, JSON.stringify(N1.stats));
ok('no test-region objects drawn at home (islands, scene objects, the map\'s and the zones\' lists)', N1.testIslands === 0 && N1.testObjects.length === 0 && N1.mapTest.length === 0 && N1.homeIslandsOnMap, `islands ${N1.testIslands} objects ${N1.testObjects.join(',')} map ${N1.mapTest.join(',')} homeOnMap ${N1.homeIslandsOnMap}`);

// ---- the frame times at each crossing ----
const all = await h.ev(() => ({ frames: window.__e2e.frames, marks: window.__e2e.marks, restarts: window.__e2e.restarts, stops: window.__e2e.stops, whys: window.__e2e.whys.slice(-5) }));
const F = [...frames1.frames, ...all.frames], marks = [...frames1.marks, ...all.marks];
console.log('frame ms (the sim and the loader, one step, SwiftShader page, drawing off); legs after the reload start again at #1:');
for (const l of [...new Set(F.map((f) => f[1]))]) { const fs = F.filter((f) => f[1] === l), w = fs.slice().sort((a, b) => b[2] - a[2]).slice(0, 4), med = fs.map((f) => f[2]).sort((a, b) => a - b)[fs.length >> 1];
  console.log(`  ${l.padEnd(18)} ${String(fs.length).padStart(5)} steps, median ${med} ms, worst ${w.map((f) => `#${f[0]} ${f[2]} ms`).join(', ')}`); }
for (const m of marks) { const pool = m.n <= frames1.n ? frames1.frames : all.frames; const near = pool.filter((f) => f[0] >= m.n - 2 && f[0] <= m.n + 5).map((f) => `#${f[0]} ${f[2]}`).join(' ');
  console.log(`  crossing ${m.from} -> ${m.to} at step #${m.n} (${m.ms} ms; origin ${m.origin}; global ${m.at}): ${near}`); }
console.log(`  watch restarts: ${frames1.restarts} + ${all.restarts} (the watch ended by: ${JSON.stringify(all.stops)}); why a watch could not start: ${all.whys.join(' | ') || 'never'}`);
ok('no console errors in the whole voyage', h.errors.length === 0, h.errors.slice(0, 4).join(' | '));
await h.close();
console.log(fails ? `${fails} FAIL` : 'ALL PASS');
process.exit(fails ? 1 : 0);

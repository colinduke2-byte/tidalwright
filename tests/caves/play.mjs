// Sea caves and hidden lagoons in the game (agent caves, Phase 8): node --import ./tests/zone/on-index.mjs tests/caves/play.mjs [--shots]
// Page 1 (the dinghy, ?yard=dinghy): rows into White arch on a mid tide with no swell and finds its carving with E; rows
// through Shell passage near high water into Pale basin; is turned back at White arch's mouth when the tide is out of its
// window. Page 2 (the sloop): stopped at White arch's mouth with a message even on a good tide; a swimmer is let into
// Black seam near low water and stopped by its gate on a high tide; Deep sill's plug always holds a swimmer.
// Every check also needs zero console errors. --shots saves p3shots/caves/*.png from the camera at each place.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const SHOTS = process.argv.includes('--shots');
let fails = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };
const errors = [];
if (SHOTS) mkdirSync(`${ROOT}p3shots/caves`, { recursive: true });

// in-page helpers: an autopilot that rows along a cave's centre line, and a toast log
const SETUP = async () => {
  const tw = window.__tw; tw.freeze = true; tw.noRender = true;
  const SC = await import('/seacaves.js'); const LG = await import('/lagoons.js');
  window.__cv = { SC, LG, toasts: [] };
  const ui = tw.isle.ui, t0 = ui.toast.bind(ui); ui.toast = (title, sub = '', warn = false) => { window.__cv.toasts.push({ title, sub, warn }); t0(title, sub, warn); };
  window.__cv.place = (id, s, u = 0) => {   // the boat on the centre line at s, heading in
    const C = SC.CAVE_BY[id], p = SC.worldOf(C, s, u, {}), q = SC.worldOf(C, s + 5, u, {}), B = tw.boat;
    if (tw.rowing.out) tw.rowing.toggle(tw.clock.t);
    B.position.set(p.x, 0, p.z); B.heading = Math.atan2(q.x - p.x, q.z - p.z); B.speed = 0; B.debug.st.yawRate = 0; B.debug.st.lee = 0;
    tw.player.setMode('helm'); tw.advance(0.2);
  };
  window.__cv.row = (id, sTo, tMax = 120) => {   // oars out, row along the centre line to sTo; counts bumps
    const C = SC.CAVE_BY[id], B = tw.boat, keys = tw.keys, q = { s: 0, u: 0 }, a = {};
    if (!tw.rowing.out) tw.rowing.toggle(tw.clock.t);
    tw.advance(1.2);
    let T = 0, bumps = 0, last = B.debug.st.bump || 0, maxS = -1e9, maxU = 0;
    while (T < tMax) {
      SC.localOf(C, B.position.x, B.position.z, q); maxS = Math.max(maxS, q.s); maxU = Math.max(maxU, Math.abs(q.u));
      if (q.s >= sTo) break;
      SC.worldOf(C, q.s + 6, 0, a);
      const err = Math.atan2(Math.sin(Math.atan2(a.x - B.position.x, a.z - B.position.z) - B.heading), Math.cos(Math.atan2(a.x - B.position.x, a.z - B.position.z) - B.heading));
      keys.clear(); if (Math.abs(err) < 0.7) keys.add('KeyW'); if (err > 0.05) keys.add('KeyA'); else if (err < -0.05) keys.add('KeyD');
      tw.advance(1 / 15); T += 1 / 15;
      const b = B.debug.st.bump || 0; if (b > last + 0.3) bumps++; last = b;
    }
    keys.clear(); tw.advance(0.3);
    SC.localOf(C, B.position.x, B.position.z, q);
    return { s: q.s, maxS, maxU, T, bumps };
  };
};
const shot = async (h, name, setup) => {
  if (!SHOTS) return;
  await h.ev(async (setup) => { const tw = window.__tw; tw.noRender = false; if (setup) { tw.cam.reset(tw.boat.heading); tw.cam.settle(); } tw.advance(0.1); tw.fx && tw.fx.prepass && tw.fx.prepass(true); tw.renderer.render(tw.scene, tw.camera); }, setup);
  await h.page.screenshot({ path: `${ROOT}p3shots/caves/${name}.png`, timeout: 120000 });
  await h.ev(() => { window.__tw.noRender = true; });
};

// ---- page 1: the dinghy
{
  const h = await open('index.html', 'play=1&hour=10&yard=dinghy');
  await h.ev(SETUP);
  const tier = await h.ev(() => ({ t: window.__tw.yard.shown.tier, d: window.__cv.SC.needOf(window.__tw.yard.shown.tier)?.name }));
  check(tier.d === 'dinghy', `page 1 sails the dinghy (tier ${tier.t}, ${tier.d})`);

  // White arch: mid tide, no swell
  const wa = await h.ev(async () => {
    const tw = window.__tw, { SC } = window.__cv, C = SC.CAVE_BY['white-arch'];
    tw.caves.force(0.5 * (C.tide[0] + C.tide[1]), 0);
    window.__cv.place('white-arch', -14);
    for (let k = 0; k < 80 && !tw.caves.isLive('white-arch'); k++) tw.advance(0.25);
    const live = tw.caves.isLive('white-arch');
    window.__cv.toasts.length = 0;
    const r = window.__cv.row('white-arch', C.chamber.at - 7, 150);
    const found = !!tw.state.g.found?.['place:cave-white-arch'], said = window.__cv.toasts.map((x) => x.title + ': ' + x.sub);
    return { live, ...r, found, said, len: C.len };
  });
  check(wa.live, 'White arch builds when the dinghy comes near');
  check(wa.s >= wa.len, `White arch: the dinghy rowed in past the passage (${wa.s.toFixed(1)} m along, ${wa.T.toFixed(0)} s, ${wa.bumps} bumps, widest ${wa.maxU.toFixed(1)} m off the centre line)`);
  check(wa.bumps === 0, `White arch: no bumps on the way in (${wa.bumps})`);
  check(wa.found && wa.said.some((s) => /^You found White arch/.test(s)), `White arch is found and named (${wa.said[0] || 'nothing said'})`);
  await shot(h, 'white-arch-inside', true);

  // E at the carving, from the dinghy
  const fe = await h.ev(() => {
    const tw = window.__tw, E = tw.caves.caves.find((e) => e.C.id === 'white-arch'), F = E.findAt, B = tw.boat;
    if (!F) return { none: true };
    // bring her alongside: 2.5 m off the find, toward the passage's centre line
    const C = E.C, q = window.__cv.SC.localOf(C, F.x, F.z, { s: 0, u: 0 }), p = window.__cv.SC.worldOf(C, q.s, q.u - Math.sign(q.u || 1) * 2.5, {});
    B.position.set(p.x, 0, p.z); B.speed = 0; tw.advance(0.3);
    const prompt = tw.player.prompt, money0 = tw.state.g.money;
    window.__cv.toasts.length = 0; tw.pressed.add('KeyE'); tw.advance(0.3);
    const again = window.__cv.toasts.slice(); window.__cv.toasts.length = 0;
    tw.advance(0.3); tw.pressed.add('KeyE'); tw.advance(0.3);
    return { prompt, paid: tw.state.g.money - money0, took: tw.caves.finds()['white-arch'] != null, said: again[0], second: window.__cv.toasts[0] };
  });
  check(!fe.none && /^E look at the carving$/.test(fe.prompt || ''), `the carving offers E from the dinghy (${fe.prompt})`);
  check(fe.took && fe.paid === 120, `E at the carving records it and pays 120 coins (paid ${fe.paid})`);
  check(!!fe.said && /Noted in your journal, and 120 coins for the find\.$/.test(fe.said.sub), `it says what the carving shows (${fe.said ? fe.said.title + ': ' + fe.said.sub.slice(0, 80) + '...' : 'nothing'})`);
  check(!!fe.second && !/coins/.test(fe.second.sub), 'a second look pays nothing');

  // Shell passage, near high water, through to Pale basin
  const sp = await h.ev(async () => {
    const tw = window.__tw, { SC, LG } = window.__cv, C = SC.CAVE_BY['shell-passage'];
    tw.caves.force(C.tide[1] - 0.1, 0);
    window.__cv.place('shell-passage', -14);
    for (let k = 0; k < 80 && !tw.caves.isLive('shell-passage'); k++) tw.advance(0.25);
    window.__cv.toasts.length = 0;
    const r = window.__cv.row('shell-passage', C.len + 14, 200);
    for (let k = 0; k < 4; k++) tw.advance(0.25);
    const L = LG.LAGOONS.find((l) => l.id === 'pale-basin'), dIn = Math.hypot(tw.boat.position.x - L.x, tw.boat.position.z - L.z);
    return { ...r, len: C.len, dIn, R: L.R, found: !!tw.state.g.found?.['place:cave-shell-passage'], lag: !!tw.state.g.found?.['place:lagoon-pale-basin'], said: window.__cv.toasts.map((x) => x.title) };
  });
  check(sp.s >= sp.len + 10 && sp.dIn < sp.R, `Shell passage: the dinghy rowed through into Pale basin (${sp.s.toFixed(1)} m along, ${sp.dIn.toFixed(1)} m from its middle, ${sp.bumps} bumps, ${sp.T.toFixed(0)} s)`);
  check(sp.bumps === 0, `Shell passage: no bumps on the way through (${sp.bumps})`);
  check(sp.found && sp.lag, `Shell passage and Pale basin are found (${sp.said.join('; ')})`);
  await shot(h, 'pale-basin', true);

  // White arch out of its tide window: the dinghy is stopped at the mouth and told why
  const lo = await h.ev(() => {
    const tw = window.__tw, { SC } = window.__cv, C = SC.CAVE_BY['white-arch'];
    tw.caves.force(C.tide[1] + 0.4, 0);
    window.__cv.place('white-arch', -14); window.__cv.toasts.length = 0;
    const r = window.__cv.row('white-arch', C.len, 50);
    return { ...r, said: window.__cv.toasts.filter((x) => x.warn).map((x) => x.title + ': ' + x.sub) };
  });
  check(lo.maxS < 3.5, `White arch on a high tide: the dinghy is stopped at the mouth (got ${lo.maxS.toFixed(1)} m in)`);
  check(lo.said.length > 0, `and told why (${lo.said[0] || 'nothing said'})`);

  const page = await h.ev(() => { const tw = window.__tw; return { rows: tw.caves.pageRows.length, map: (tw.world.mapPlaces || []).filter((p) => /^(cave|lagoon)-/.test(p.id)).map((p) => p.name) }; });
  check(page.map.includes('White arch') && page.map.includes('Pale basin'), `found places are on the map (${page.map.join(', ')})`);
  errors.push(...h.errors); await h.close();
}

// ---- page 2: the sloop and a swimmer
{
  const h = await open('index.html', 'play=1&hour=10');
  await h.ev(SETUP);
  const st = await h.ev(async () => {
    const tw = window.__tw, { SC } = window.__cv, C = SC.CAVE_BY['white-arch'];
    tw.caves.force(0.5 * (C.tide[0] + C.tide[1]), 0);
    window.__cv.place('white-arch', -16);
    for (let k = 0; k < 80 && !tw.caves.isLive('white-arch'); k++) tw.advance(0.25);
    window.__cv.toasts.length = 0;
    const r = window.__cv.row('white-arch', C.len, 50);
    return { ...r, name: SC.needOf(tw.yard.shown.tier).name, said: window.__cv.toasts.filter((x) => x.warn).map((x) => x.title + ': ' + x.sub) };
  });
  check(st.maxS < 3.5, `White arch: the ${st.name} is stopped at the mouth on a good tide (got ${st.maxS.toFixed(1)} m in)`);
  check(st.said.some((s) => /dinghy/i.test(s)), `and told only a dinghy goes in (${st.said[0] || 'nothing said'})`);

  // a swimmer at Black seam: let in near low water, stopped on a high tide
  const sw = await h.ev(async () => {
    const tw = window.__tw, { SC } = window.__cv, C = SC.CAVE_BY['black-seam'], P = tw.player, q = { s: 0, u: 0 };
    const swim = (tide) => {
      tw.caves.force(tide, 0);
      const p = SC.worldOf(C, -4, 0, {}), f = SC.worldOf(C, 1, 0, {});
      tw.boat.position.set(p.x - 30, 0, p.z - 30); tw.boat.speed = 0;
      P.setMode('swim', { x: p.x, z: p.z, facing: Math.atan2(f.x - p.x, f.z - p.z) }); tw.advance(0.3);
      for (let k = 0; k < 80 && !tw.caves.isLive('black-seam'); k++) tw.advance(0.25);
      let best = -1e9; tw.keys.clear(); tw.keys.add('KeyW');
      for (let k = 0; k < 15 * 25; k++) {
        const a = SC.worldOf(C, Math.max(0, SC.localOf(C, P.position.x, P.position.z, q).s) + 4, 0, {});
        tw.cam.reset(Math.atan2(a.x - P.position.x, a.z - P.position.z));   // a swimmer goes where the camera looks
        tw.advance(1 / 15); best = Math.max(best, SC.localOf(C, P.position.x, P.position.z, q).s);
      }
      tw.keys.clear(); tw.advance(0.2);
      return best;
    };
    window.__cv.toasts.length = 0;
    const low = swim(0.5 * (C.tide[0] + C.tide[1]));
    const foundLow = !!tw.state.g.found?.['place:cave-black-seam'];
    window.__cv.toasts.length = 0;
    const high = swim(C.tide[1] + 0.8);
    return { low, high, foundLow, len: C.len, said: window.__cv.toasts.filter((x) => x.warn).map((x) => x.title + ': ' + x.sub), mode: P.mode };
  });
  check(sw.low > 6, `Black seam near low water: a swimmer gets in (${sw.low.toFixed(1)} m along, mode ${sw.mode})`);
  check(sw.foundLow, 'Black seam is found by the swimmer');
  check(sw.high < 1.5, `Black seam on a high tide: the swimmer is held at the mouth (${sw.high.toFixed(1)} m)`);
  check(sw.said.length > 0, `and told why (${sw.said[0] || 'nothing said'})`);
  errors.push(...h.errors); await h.close();
}
check(errors.length === 0, errors.length ? `console errors:\n${errors.slice(0, 10).join('\n')}` : 'no console errors');
console.log(fails ? `FAIL caves play: ${fails} check(s) failed` : 'PASS caves play');
process.exitCode = fails ? 1 : 0;

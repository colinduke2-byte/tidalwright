// The voyage north and back in the real page (Phase 13 task 3.1). One headless browser, long (the two passages, about 260 km):
//   node --import ./tests/zone/on-index.mjs tests/region/voyage-north.mjs
// A new game at the tavern: "Buy Tam a drink" (a real click) on day 9 tells of the coral chain, as before, and on day 10 of the cold
// north, which goes on the world chart as heard of. The map (M), its World button, the Destination list and "Set waypoint" (real
// clicks) set the waypoint at Ravenhithe's anchorage; the compass shows it from home. The boat is put at the helm inside the home
// ring on the course keeper, the watch is stood through voyage.start() (the pause menu's call), and she sails the watch's own
// passage out over the ring and across the open sea, the origin shifting under her, steered for Ravenhithe (tacking if the wind
// heads her). About 20 km off, ice drifting from land is called up and must play out with no error; she crosses the north's ring,
// the region loads and is charted, she anchors at Ravenhithe and landfall closes the voyage. Then the way home: the World chart's
// Destination list offers the home sea's harbours from the north (never the north's own islands under the home sea's name),
// "Set waypoint" (real clicks) on Gullhaven, the compass shows it, a watch out over the north's ring makes a voyage from the north
// bound home, she sails home and landfall at home closes it. Home is then as it was: the region, the origin, nothing hidden.
// Checks: each step above, the route log has both voyages, no console errors.
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = Date.now(), mins = () => ((Date.now() - t0) / 60000).toFixed(1);

const h = await open('index.html', 'play=1&hour=10&mute=1', { width: 960, height: 540 });
h.page.setDefaultTimeout(900000);
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const click = async (sel) => { const b = await h.page.$(sel); if (!b) return false; await b.click(); return true; };

// ---- 1. the tavern: Old Tam tells of the chain on day 9 and of the north on day 10 (real clicks) ----
const tam = async (day) => {
  await h.ev((d) => { const g = window.__tw.state.g; g.day = d; g.money = Math.max(g.money, 600); window.__tw.town.openPanel('tavern'); }, day);
  const c = await click('.twt-panel [data-act="rumour"]');
  return h.ev((c0) => { const p = document.querySelector('.twt-panel'), out = { clicked: c0, text: (document.querySelector('.twt-panel blockquote') || {}).textContent || '', note: p ? p.textContent.includes('The far sea is on your world chart now') : false }; window.__tw.town.closePanel(); return out; }, c);
};
const T9 = await tam(9), T10 = await tam(10);
const T = await h.ev(async () => {
  const g = window.__tw.state.g, r = () => (g.chart && g.chart.regions) || {};
  for (let i = 0; i < 100 && !((r().north || {}).approaches || []).length; i++) await new Promise((res) => setTimeout(res, 50));
  return { coral: (r().coral || {}).state, north: (r().north || {}).state, name: (r().north || {}).name, approaches: ((r().north || {}).approaches || []).map((a) => a.id) };
});
console.log(`  [${mins()} min] day 10: ${T10.text}`);
ok('day 9: a real click on "Buy Tam a drink" tells of the coral chain first, as before', T9.clicked && /coral islands about \d+ km south-west of here/.test(T9.text) && T.coral === 'heard', T9.text.slice(0, 80));
ok('day 10: the next click tells of the cold north, about 130 km north', T10.clicked && /we went north once, about 130 km, to a cold coast/.test(T10.text), T10.text.slice(0, 90));
ok('it puts the north on the world chart as heard of, and the tavern says so', T.north === 'heard' && T10.note);
ok('its name and approaches come from the package, Ravenhithe among them', T.name === 'The cold north' && T.approaches.includes('ravenhithe') && T.approaches.length >= 3, T.approaches.join());

// ---- 2. the world chart: plan the voyage to Ravenhithe, set the waypoint (real clicks); the compass shows it ----
const planTo = async (prefix) => {
  await h.ev(() => window.__tw.map.open());
  const opened = await click('.twmap .twwc-open');
  const opts = await h.page.$$eval('.twwc select option', (o) => o.map((x) => ({ v: x.value, t: x.textContent })));
  const key = (opts.find((o) => o.v === prefix) || {}).v;
  if (key) await h.page.selectOption('.twwc select', key);
  const plan = await h.ev(() => (document.querySelector('.twwc .twwc-plan') || {}).textContent || '');
  await click('.twwc [data-a="wp"]');
  const out = await h.ev(() => { const tw = window.__tw, g = tw.state.g; const o = { wp: g.waypoint && { ...g.waypoint } }; tw.map.close(); if (tw.map.isOpen) tw.map.close(); return o; });
  return { opened, opts, key, plan, ...out };
};
const compassNow = () => h.ev(() => { const tw = window.__tw; tw.map.update(0); tw.compass.update(0); const d = tw.compass.debug; return { hidden: d.hidden, wp: d.waypoint && { ...d.waypoint } }; });
const P1 = await planTo('north:ravenhithe');
const RV = await h.ev(async () => { const N = (await import('/regions/north/region.js')).default, a = N.approaches.find((q) => q.id === 'ravenhithe'); return { x: N.at.x + a.x, z: N.at.z + a.z, lx: a.x, lz: a.z, at: N.at }; });
ok('the World button opens the chart and the Destination list offers the north\'s approaches', P1.opened && P1.opts.filter((o) => o.v.startsWith('north:')).length === T.approaches.length && !!P1.key, P1.opts.map((o) => o.t).join(' | '));
ok('the plan for Ravenhithe gives about 130 km and the stores', /Distance\s*1[23]\d km/.test(P1.plan) && P1.plan.includes('Stores needed'), P1.plan.slice(0, 120));
ok('"Set waypoint" sets Ravenhithe as the planner does: its region and its global place', P1.wp && P1.wp.region === 'north' && P1.wp.gx === Math.round(RV.x) && P1.wp.gz === Math.round(RV.z), JSON.stringify(P1.wp));
const C1 = await compassNow();
ok('the compass shows the waypoint at Ravenhithe from home: about 130 km, a little east of north', !C1.hidden && C1.wp && Math.abs(C1.wp.dist - Math.hypot(RV.x, RV.z)) < 300 && C1.wp.bearing > 2 && C1.wp.bearing < 15, JSON.stringify(C1));

// ---- in-page helpers: a watch, frames, steering (tacking when the wind heads her) ----
await h.ev(async () => {
  const tw = window.__tw, B = tw.boat, V = window.__twVoyage, g = tw.state.g;
  const O = await import('/origin.js'), Rg = await import('/region.js'), HH = await import('/regions/home-hide.js'), { ringOf } = await import('/regions/loader.js');
  const HOME = (await import('/regions/home/region.js')).default, NORTH = (await import('/regions/north/region.js')).default;
  const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  const gl = () => [B.position.x + O.ORIGIN.x, B.position.z + O.ORIGIN.z];
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const E = window.__vn = { tw, B, V, g, O, Rg, HH, HOME, NORTH, ringOf, gl, tick, restarts: 0, whys: [], shifts: 0, seaSeen: [], ms: [] };
  E.frame = (dt) => { const seq = O.ORIGIN.seq, t = performance.now(); tw.advance(dt, dt); E.ms.push(performance.now() - t); if (E.ms.length > 4000) E.ms.splice(0, 2000); if (O.ORIGIN.seq !== seq) { E.shifts++; tw.map.update(0); } };
  E.ensureWatch = () => { if (V.on) return true; const c = V.canStart(); if (!c.ok) { E.whys.push(c.text); if (E.whys.length > 20) E.whys.shift(); return false; } const r = V.start(); if (r.ok) E.restarts++; return r.ok; };
  E.side = 0; E.from = null;
  E.steer = (to) => {
    const P = tw.yard.pilot, [x, z] = gl(), d = Math.atan2(to.x - x, to.z - z), ws = tw.ocean.wind.speed;
    const pn = V.polarNow(), wd = wrapPi(pn.twa + B.heading - Math.PI);
    const sp = (hh) => V.polar(wrapPi(wd + Math.PI - hh), ws).speed;
    let want = d;
    if (E.tackMode ? sp(d) < 2.6 : sp(d) < 1.6) {
      E.tackMode = true;
      const A = 1.15, hs = [wrapPi(wd + Math.PI + A), wrapPi(wd + Math.PI - A)], sideOf = (q) => Math.sign(Math.sin(q - d));
      if (!E.from) E.from = { x, z, d };
      const f = E.from, p = [Math.cos(f.d), -Math.sin(f.d)], xt = (x - f.x) * p[0] + (z - f.z) * p[1];
      if (!E.side) E.side = sideOf(hs[0]) * Math.cos(hs[0] - d) >= sideOf(hs[1]) * Math.cos(hs[1] - d) ? sideOf(hs[0]) : sideOf(hs[1]);
      if (xt * E.side > 7000) E.side = -E.side;
      want = sideOf(hs[0]) === E.side ? hs[0] : hs[1];
    } else { E.from = null; E.side = 0; E.tackMode = false; }
    if (Math.abs(wrapPi(want - P.hdg)) > 0.1) { const was = V.on; if (was) V.stop('key', null); P.on = true; P.compass = true; P.hdg = want; B.heading = want; if (was) E.ensureWatch(); E.tacks = (E.tacks || 0) + 1; }
  };
  E.sail = async (until, max, { h = 1 / 30, batch = 1, to = null } = {}) => {
    for (let i = 0; i < max && !until(); i += batch) { if (to && i % 5 === 0) E.steer(to); E.ensureWatch(); for (let k = 0; k < batch; k++) E.frame(h); await tick(); }
    return until();
  };
  /** Start at the helm `inside` metres inside the ring of region R (centre `c`), on the line to `to`, the keeper on its bearing. */
  E.startOut = (c, ring, to) => {
    const dx = to.x - c.x, dz = to.z - c.z, d = Math.hypot(dx, dz), r = ring - 900;
    B.position.set(c.x - O.ORIGIN.x + dx / d * r, 0, c.z - O.ORIGIN.z + dz / d * r); B.speed = 3;
    const [x, z] = gl(), hdg = Math.atan2(to.x - x, to.z - z), P = tw.yard.pilot; P.on = true; P.compass = true; P.hdg = hdg; B.heading = hdg;
    tw.cam.reset(hdg); tw.cam.settle(); E.from = null; E.side = 0; E.tackMode = false;
  };
  E.anchorSpot = (I, ox = 0, oz = 0) => { for (let d = (I.r || 0) + 40; d < (I.r || 0) + 1800; d += 20) for (const [ux, uz] of [[-1, 0], [0, 1], [1, 0], [0, -1]]) { const x = I.x - ox + ux * d, z = I.z - oz + uz * d, depth = -tw.world.groundAt(x, z); if (depth >= 4 && depth <= 35) return { x, z, depth }; } return null; };
  if (tw.encounters.onSea) tw.encounters.onSea((ev) => { if (ev.phase === 'start') E.seaSeen.push(ev.id); });
  tw.player.setMode('helm');
  tw.yard.record.up = { ...(tw.yard.record.up || {}), vane: 2 };   // a course keeper aboard (shipyard.js up('vane') >= 2)
  if (tw.yard.shown && tw.yard.shown !== tw.yard.record) tw.yard.shown.up = { ...(tw.yard.shown.up || {}), vane: 2 };
  tw.weather.force('calm', { instant: true });
  for (let i = 0; i < 30; i++) E.frame(1 / 30);
  return true;
});

// ---- 3. stand a watch and sail out of home toward Ravenhithe ----
const S1 = await h.ev(async () => {
  const E = window.__vn, { tw, V, g, Rg, HOME, ringOf } = E, out = {};
  const to = { x: g.waypoint.gx, z: g.waypoint.gz }; E.to = to;
  E.startOut({ x: 0, z: 0 }, ringOf(HOME), to);
  for (let i = 0; i < 90; i++) E.frame(1 / 30);
  out.can = V.canStart(); const r = V.start(); out.started = r.ok && V.on; out.startText = r.text;
  out.left = await E.sail(() => Rg.REGION.id === 'open', 6000, { to });
  const v = g.voyage; out.voyage = v && { from: v.from, to: v.to, sea: v.sea, dest: v.dest };
  return out;
});
ok('the watch is stood from home toward Ravenhithe', S1.can.ok && S1.started, S1.started ? '' : `${S1.startText || S1.can.text}`);
ok('she crosses the home ring into the open sea on watch', S1.left);
ok('the voyage made over the ring is bound for the north, its destination Ravenhithe\'s global place', S1.voyage && S1.voyage.from === 'home' && S1.voyage.to === 'north' && S1.voyage.sea === 1 && S1.voyage.dest && S1.voyage.dest.x === P1.wp.gx && S1.voyage.dest.z === P1.wp.gz, JSON.stringify(S1.voyage));

// ---- 4. across the open sea; the signs of a cold coast; into the north ----
const S2 = await h.ev(async () => {
  const E = window.__vn, { tw, V, g, Rg, NORTH, ringOf, gl } = E, out = {}, to = E.to;
  const far = () => Math.hypot(gl()[0] - to.x, gl()[1] - to.z);
  out.mid = await E.sail(() => far() < 60000, 40000, { h: 0.1, batch: 10, to });
  tw.map.update(0); tw.compass.update(0); out.compassMid = tw.compass.debug.waypoint && { ...tw.compass.debug.waypoint }; out.farMid = far();
  out.off20 = await E.sail(() => Math.hypot(gl()[0] - NORTH.at.x, gl()[1] - NORTH.at.z) < 26000, 40000, { h: 0.1, batch: 10, to });
  out.region20 = Rg.REGION.id;
  // a sign of the cold coast, called up here, plays out in the real page
  if (V.on) V.stop('key', null);
  tw.encounters.stop(); out.forced = !!tw.encounters.force('bergybits'); out.active = tw.encounters.seaActive().slice();
  for (let i = 0; i < 300 && tw.encounters.seaActive().includes('bergybits'); i++) { E.frame(1 / 30); if (i % 30 === 0) await E.tick(); }
  out.bergyBearing = tw.encounters.get && tw.encounters.get('bergybits') ? tw.encounters.get('bergybits').bearing : null;
  tw.encounters.stop();
  out.arrived = await E.sail(() => Rg.REGION.id === 'north', 30000, { h: 1 / 30, batch: 5, to });
  for (let i = 0; i < 200 && Rg.REGION.id === 'north' && tw.regionLoader && tw.regionLoader.state !== 'north'; i++) { E.frame(1 / 30); await E.tick(); }
  out.charted = g.chart.regions.north && g.chart.regions.north.state;
  out.shifts = E.shifts; out.restarts = E.restarts; out.tacks = E.tacks || 0; out.whys = E.whys.slice(-3); out.sea = E.seaSeen.slice();
  return out;
});
console.log(`  [${mins()} min] out: ${S2.shifts} origin shifts, ${S2.restarts} watches, ${S2.tacks} course changes; open-sea meetings ${S2.sea.join(',') || 'none'}`);
ok('half way the compass still points at Ravenhithe, its distance the real one', S2.mid && S2.compassMid && Math.abs(S2.compassMid.dist - S2.farMid) < 300, JSON.stringify(S2.compassMid));
ok('she comes within about 25 km of the north on the open sea, the origin shifting under her', S2.off20 && S2.region20 === 'open' && S2.shifts >= 8, `${S2.region20}, ${S2.shifts} shifts ${S2.whys.join(' | ')}`);
ok('ice drifting from land plays out there (called up), with no error', S2.forced && S2.active.includes('bergybits'), JSON.stringify(S2.active));
ok('she sails on over the north\'s ring and the region loads', S2.arrived, S2.whys.join(' | '));
ok('coming into the north charts it', S2.charted === 'charted');

// ---- 5. landfall at Ravenhithe ----
const L1 = await h.ev(async () => {
  const E = window.__vn, { tw, V, g, B } = E, out = {};
  if (V.on) V.stop('key', null);
  B.position.set(g.waypoint.x, 0, g.waypoint.z); B.speed = 0; for (let i = 0; i < 5; i++) E.frame(1 / 30);
  out.depth = Math.round(-tw.world.groundAt(B.position.x, B.position.z));
  out.anchor = B.setAnchor(true);
  for (let i = 0; i < 60; i++) { E.frame(1 / 30); if (i % 10 === 0) await E.tick(); }
  out.closed = g.voyage == null; const L = g.chart.log.at(-1); out.last = L && { to: L.to, open: !!L.open, km: L.km };
  return out;
});
ok('anchored at Ravenhithe\'s anchorage, landfall closes the voyage', L1.closed && L1.last && !L1.last.open, JSON.stringify(L1));

// ---- 6. the way home: the planner from the north, the compass, a voyage bound home ----
const P2 = await planTo('home:cliffs');
const NorthIds = await h.ev(async () => (await import('/regions/north/region.js')).default.atlas.islands.map((I) => I.name));
const homeOpts = P2.opts.filter((o) => o.v.startsWith('home:'));
ok('from the north the Destination list offers the home sea\'s harbours, not the north\'s islands', homeOpts.length >= 2 && homeOpts.some((o) => o.t.startsWith('Gullhaven')) && homeOpts.every((o) => !NorthIds.some((n) => o.t.startsWith(n))), homeOpts.map((o) => o.t).join(' | '));
ok('the plan home to Gullhaven gives about 130 km', /Distance\s*1[23]\d km/.test(P2.plan), P2.plan.slice(0, 80));
ok('"Set waypoint" sets Gullhaven: the home sea and its global place', P2.wp && P2.wp.region === 'home' && Number.isFinite(P2.wp.gx) && P2.wp.gx === Math.round(P2.wp.x), JSON.stringify(P2.wp));
const C2 = await compassNow();
const here2 = await h.ev(() => window.__vn.gl());
ok('the compass in the north shows the home waypoint, about 130 km, to the south', !C2.hidden && C2.wp && Math.abs(C2.wp.dist - Math.hypot(P2.wp.gx - here2[0], P2.wp.gz - here2[1])) < 300 && C2.wp.bearing > 170 && C2.wp.bearing < 200, JSON.stringify(C2));

const H1 = await h.ev(async () => {
  const E = window.__vn, { tw, V, g, B, Rg, NORTH, HOME, ringOf, gl } = E, out = {};
  B.setAnchor(false);
  const to = { x: g.waypoint.gx, z: g.waypoint.gz }; E.to = to; E.tacks = 0; E.restarts = 0;
  E.startOut(NORTH.at, ringOf(NORTH), to);
  for (let i = 0; i < 30; i++) E.frame(1 / 30);
  for (let i = 0; i < 6000 && !V.on; i++) { E.steer(to); if (E.ensureWatch()) break; E.frame(0.1); if (i % 10 === 0) await E.tick(); }
  out.started = V.on;
  out.left = await E.sail(() => Rg.REGION.id === 'open', 6000, { to });
  const v = g.voyage; out.voyage = v && { from: v.from, to: v.to, sea: v.sea, dest: v.dest };
  out.homeBound = await E.sail(() => Math.hypot(...gl()) < ringOf(HOME) + 2500, 60000, { h: 0.1, batch: 10, to });
  out.home = await E.sail(() => Rg.isHome(), 8000, { to });
  out.tacks = E.tacks; out.restarts = E.restarts; out.whys = E.whys.slice(-3);
  return out;
});
console.log(`  [${mins()} min] home: ${H1.restarts} watches, ${H1.tacks} course changes`);
ok('the watch is stood from the north toward home', H1.started, H1.whys.join(' | '));
ok('over the north\'s ring a voyage is made from the north, bound home for Gullhaven', H1.left && H1.voyage && H1.voyage.from === 'north' && H1.voyage.to === 'home' && H1.voyage.sea === 1 && H1.voyage.dest && H1.voyage.dest.x === P2.wp.gx && H1.voyage.dest.z === P2.wp.gz, JSON.stringify(H1.voyage));
ok('she sails home across the open sea and the home sea loads', H1.homeBound && H1.home, H1.whys.join(' | '));

// ---- 7. landfall at home, and home as it was ----
const N1 = await h.ev(async () => {
  const E = window.__vn, { tw, V, g, B, Rg, O, HH, HOME } = E, out = {};
  if (V.on) V.stop('key', null);
  for (const id of ['cliffs', 'atoll']) { const I = HOME.atlas.islands.find((q) => q.id === id), s = E.anchorSpot(I); if (s) { out.spot = { id, ...s }; break; } }
  if (out.spot) { B.position.set(out.spot.x, 0, out.spot.z); B.speed = 0; for (let i = 0; i < 5; i++) E.frame(1 / 30); }
  out.anchor = B.setAnchor(true);
  for (let i = 0; i < 60; i++) { E.frame(1 / 30); if (i % 10 === 0) await E.tick(); }
  out.closed = g.voyage == null;
  B.setAnchor(false);
  for (let i = 0; i < 90; i++) { E.frame(1 / 30); if (i % 10 === 0) await E.tick(); }
  out.region = Rg.REGION.id; out.origin = [O.ORIGIN.x, O.ORIGIN.z]; out.hidden = HH.hiddenAway().length;
  out.atlas = Rg.islands() === HOME.atlas.islands && Rg.zones() === HOME.atlas.zones;
  out.voyages = new Set(g.chart.log.filter((L) => L.vid).map((L) => L.vid)).size; out.legs = g.chart.log.map((L) => `${L.from}>${L.to}${L.vid ? ' (voyage)' : ''} ${Math.round(L.km)} km`);
  tw.map.update(0); tw.compass.update(0); out.compass = tw.compass.debug.waypoint && { ...tw.compass.debug.waypoint };
  const ms = E.ms.slice().sort((a, b) => a - b); out.p99 = ms[Math.floor(ms.length * 0.99)];
  return out;
});
ok('anchored off Gullhaven (or the atoll), landfall at home closes the return voyage', N1.closed, JSON.stringify([N1.spot, N1.anchor]));
ok('home is as it was: region home, origin 0, the home atlas, nothing hidden', N1.region === 'home' && N1.origin[0] === 0 && N1.origin[1] === 0 && N1.atlas && N1.hidden === 0, `${N1.region} ${N1.origin} hidden ${N1.hidden}`);
ok('the route log has both voyages', N1.voyages >= 2, `${N1.voyages} voyages; legs ${N1.legs.join(', ')}`);
ok('at home the compass shows the home waypoint as before', N1.compass && N1.compass.region === 'home' && N1.compass.dist < 6000, JSON.stringify(N1.compass));
console.log(`  [${mins()} min] step ms p99 (sim only, drawing off): ${N1.p99 && N1.p99.toFixed(1)}`);

ok('no console errors', h.errors.length === 0, h.errors.slice(0, 4).join(' | '));
await h.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

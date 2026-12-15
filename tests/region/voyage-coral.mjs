// The first voyage toward the far coral chain in the real page (Phase 12 task 3.1). One headless browser:
//   node --import ./tests/zone/on-index.mjs tests/region/voyage-coral.mjs            (to 30 km past the home ring, a few minutes)
//   node --import ./tests/zone/on-index.mjs tests/region/voyage-coral.mjs --full     (on to the chain and landfall off the Gate; long)
// A new game, on its seventh day, at the tavern: "Buy Tam a drink" (a real click) puts the chain on the world chart as heard of.
// The map (M), its World button, the Destination list and "Set waypoint" (real clicks) set the waypoint at Ringwater's Gate. The
// boat is put at the helm inside the home ring on the course keeper, the watch is stood through voyage.start() (the pause menu's
// call) and she sails the watch's own passage out over the ring and across the open sea, the origin shifting under her.
// Checks: the rumour and the chart; the waypoint the planner set is the Gate's global place, and the map's waypoint stays on it
// through every origin shift; the voyage made over the ring is bound for the chain with that destination; a waypoint clicked on
// the map at sea (map.setWaypoint) keeps its water through a later shift; no console errors. With --full: on to the chain's ring,
// the region loads, she anchors off the Gate and landfall closes the voyage.
import { open } from '../dive/harness.mjs';

const FULL = process.argv.includes('--full');
let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };

const h = await open('index.html', 'play=1&hour=10&mute=1', { width: 960, height: 540 });
h.page.setDefaultTimeout(240000);
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const click = async (sel) => { const b = await h.page.$(sel); if (!b) return false; await b.click(); return true; };

// ---- 1. the tavern: Old Tam's rumour (day 7) ----
await h.ev(() => { const g = window.__tw.state.g; g.day = 7; g.money = 500; window.__tw.town.openPanel('tavern'); });
const clicked = await click('.twt-panel [data-act="rumour"]');
const T1 = await h.ev(async () => {
  const tw = window.__tw, g = tw.state.g, out = {};
  out.heard = g.chart && g.chart.regions && g.chart.regions.coral ? g.chart.regions.coral.state : null;
  if (!out.heard) return { ...out, text: (document.querySelector('.twt-panel') || {}).textContent || 'no panel', approaches: [] };
  out.text = (document.querySelector('.twt-panel blockquote') || {}).textContent || '';
  out.note = document.querySelector('.twt-panel') ? document.querySelector('.twt-panel').textContent.includes('The far sea is on your world chart now') : false;
  tw.town.closePanel();
  for (let i = 0; i < 100 && !((g.chart.regions.coral || {}).approaches || []).length; i++) await new Promise((r) => setTimeout(r, 50));
  out.approaches = (g.chart.regions.coral.approaches || []).map((a) => a.id);
  out.name = g.chart.regions.coral.name;
  return out;
});
ok('a real click on "Buy Tam a drink" on day 7 tells of the far coral chain', clicked && /coral islands about \d+ km south-west of here/.test(T1.text), T1.text.slice(0, 90));
ok('it puts the chain on the world chart as heard of, and the tavern says so', T1.heard === 'heard' && T1.note);
ok('its name and approaches come from the package', T1.name === 'The far coral chain' && T1.approaches.length >= 3, T1.approaches.join());

// ---- 2. the world chart: plan the voyage, set the waypoint (real clicks) ----
await h.ev(() => window.__tw.map.open());
const opened = await click('.twmap .twwc-open');
const optVals = await h.page.$$eval('.twwc select option', (o) => o.map((x) => x.value));
const gateKey = optVals.find((v) => v.startsWith('coral:ringwater-gate'));
if (gateKey) await h.page.selectOption('.twwc select', gateKey);
const planText = await h.ev(() => (document.querySelector('.twwc .twwc-plan') || {}).textContent || '');
await click('.twwc [data-a="wp"]');
const W1 = await h.ev(async () => {
  const tw = window.__tw, g = tw.state.g, C = (await import('/regions/coral/region.js')).default;
  const gate = C.approaches.find((a) => a.id === 'ringwater-gate');
  const out = { wp: g.waypoint && { ...g.waypoint }, want: { x: C.at.x + gate.x, z: C.at.z + gate.z }, mapWp: tw.map.waypoint };
  tw.map.close(); if (tw.map.isOpen) tw.map.close();
  return out;
});
ok('the World button opens the chart and the Destination list offers the chain\'s approaches', opened && optVals.filter((v) => v.startsWith('coral:')).length === T1.approaches.length && !!gateKey, optVals.join(' '));
ok('the plan for the Gate gives a distance over 100 km and the stores', /Distance\s*1\d\d km/.test(planText) && planText.includes('Stores needed'), planText.slice(0, 120));
ok('"Set waypoint" sets the Gate as the planner does: its region and its global place', W1.wp && W1.wp.region === 'coral' && W1.wp.gx === Math.round(W1.want.x) && W1.wp.gz === Math.round(W1.want.z), JSON.stringify(W1.wp));
ok('the map shows that waypoint from home, at its global place', W1.mapWp && Math.abs(W1.mapWp.x - W1.wp.gx) < 1 && Math.abs(W1.mapWp.z - W1.wp.gz) < 1, JSON.stringify(W1.mapWp));

// ---- 3. stand a watch and sail out toward the chain ----
const S = await h.ev(async () => {
  const tw = window.__tw, B = tw.boat, V = window.__twVoyage, g = tw.state.g, out = {};
  const O = await import('/origin.js'), Rg = await import('/region.js'), { ringOf } = await import('/regions/loader.js'), HOME = (await import('/regions/home/region.js')).default;
  const gl = () => [B.position.x + O.ORIGIN.x, B.position.z + O.ORIGIN.z];
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const E = window.__vc = { O, Rg, gl, tick, shifts: [], restarts: 0, whys: [] };
  E.frame = (dt) => { const seq = O.ORIGIN.seq; tw.advance(dt, dt); if (O.ORIGIN.seq !== seq) { tw.map.update(0); const w = tw.map.waypoint;   // (the page's frame runs map.update after the step; advance() runs the step alone)
 E.shifts.push({ origin: [O.ORIGIN.x, O.ORIGIN.z], wp: w && [w.x + O.ORIGIN.x, w.z + O.ORIGIN.z] }); } };
  E.ensureWatch = () => { if (V.on) return true; const c = V.canStart(); if (!c.ok) { E.whys.push(c.text); return false; } const r = V.start(); if (r.ok) E.restarts++; return r.ok; };
  E.sail = async (until, max, h = 1 / 30, batch = 1) => { for (let i = 0; i < max && !until(); i += batch) { E.ensureWatch(); for (let k = 0; k < batch; k++) E.frame(h); await tick(); } return until(); };
  tw.player.setMode('helm');
  tw.yard.record.up = { ...(tw.yard.record.up || {}), vane: 2 };   // a course keeper aboard (shipyard.js up('vane') >= 2)
  if (tw.yard.shown && tw.yard.shown !== tw.yard.record) tw.yard.shown.up = { ...(tw.yard.shown.up || {}), vane: 2 };   // (on the boat that is drawn)
  tw.weather.force('calm', { instant: true });
  for (let i = 0; i < 30; i++) E.frame(1 / 30);   // (the yard dresses her again for the new part, which lets go of the vane: set it after)
  const to = { x: g.waypoint.gx, z: g.waypoint.gz }, d = Math.hypot(to.x, to.z), ux = to.x / d, uz = to.z / d, rr = ringOf(HOME) - 900;
  B.position.set(ux * rr, 0, uz * rr); B.speed = 3;
  const hdg = Math.atan2(to.x - B.position.x, to.z - B.position.z), P = tw.yard.pilot; P.on = true; P.compass = true; P.hdg = hdg; B.heading = hdg;
  tw.cam.reset(hdg); tw.cam.settle();
  const msgs = []; tw.state.on('message', (m) => msgs.push(m));
  for (let i = 0; i < 90; i++) E.frame(1 / 30);
  out.diag = { msgs: msgs.slice(0, 4), keys: tw.keys instanceof Set ? [...tw.keys] : Object.keys(tw.keys || {}).filter((k) => tw.keys[k]),  anchored: !!B.anchored, moor: !!(B.moor && B.moor.on), crewed: B.crewed, mode: tw.player.mode, pilot: { ...P }, paused: tw.state.paused, vane: tw.yard.record.up && tw.yard.record.up.vane, shownVane: tw.yard.shown && tw.yard.shown.up && tw.yard.shown.up.vane, same: tw.yard.shown === tw.yard.record };
  out.can = V.canStart(); const r = V.start(); out.started = r.ok && V.on; out.startText = r.text;
  out.left = await E.sail(() => Rg.REGION.id === 'open', 6000);
  const v = g.voyage; out.voyage = v && { from: v.from, to: v.to, sea: v.sea, dest: v.dest };
  const x0 = Math.hypot(...gl());
  out.out30 = await E.sail(() => Math.hypot(...gl()) > x0 + 30000, 12000, 0.1, 10);
  out.region = Rg.REGION.id; out.origin = [O.ORIGIN.x, O.ORIGIN.z]; out.shifts = E.shifts.slice(); out.restarts = E.restarts; out.whys = E.whys.slice(-3);
  out.wp = { ...g.waypoint }; out.mapWp = tw.map.waypoint && { ...tw.map.waypoint };
  out.chartState = g.chart.regions.coral.state;
  return out;
});
ok('the watch is stood from home toward the Gate', S.can.ok && S.started, S.can.ok && S.started ? '' : `${S.startText || S.can.text} ${JSON.stringify(S.diag)}`);
ok('she crosses the home ring into the open sea on watch', S.left);
ok('the voyage made over the ring is bound for the chain, its destination the Gate\'s global place', S.voyage && S.voyage.from === 'home' && S.voyage.to === 'coral' && S.voyage.sea === 1 && S.voyage.dest && S.voyage.dest.x === W1.wp.gx && S.voyage.dest.z === W1.wp.gz, JSON.stringify(S.voyage));
ok('30 km out on the open sea, the origin shifted under her', S.out30 && S.region === 'open' && S.shifts.length >= 3, `${S.shifts.length} shifts, origin ${S.origin}, restarts ${S.restarts} ${S.whys.join(' | ')}`);
ok('through every shift the map\'s waypoint stays on the Gate', S.shifts.every((s) => s.wp && Math.abs(s.wp[0] - W1.wp.gx) < 0.5 && Math.abs(s.wp[1] - W1.wp.gz) < 0.5), JSON.stringify(S.shifts.slice(0, 3)));
ok('the saved waypoint is the planner\'s, untouched', JSON.stringify(S.wp) === JSON.stringify(W1.wp));

// ---- 4. a waypoint clicked on the map at sea keeps its water through a shift ----
const M = await h.ev(async () => {
  const tw = window.__tw, E = window.__vc, g = tw.state.g, B = tw.boat, out = {};
  const keep = { ...g.waypoint };
  const lx = B.position.x + Math.sin(B.heading) * 3000, lz = B.position.z + Math.cos(B.heading) * 3000;
  tw.map.setWaypoint(lx, lz);
  out.set = { ...g.waypoint }; const want = [Math.round(lx * 10) / 10 + E.O.ORIGIN.x, Math.round(lz * 10) / 10 + E.O.ORIGIN.z];
  out.want = want;
  const seq = E.O.ORIGIN.seq;
  out.shifted = await E.sail(() => E.O.ORIGIN.seq > seq, 4000, 0.1, 5);
  tw.map.update(0); const w = tw.map.waypoint; out.after = w && [w.x + E.O.ORIGIN.x, w.z + E.O.ORIGIN.z];
  out.dest = tw.state.g.voyage && tw.state.g.voyage.dest;
  g.waypoint = keep;   // back to the Gate for the rest
  for (let i = 0; i < 3; i++) E.frame(1 / 30);
  tw.map.update(0);
  out.back = tw.map.waypoint && [tw.map.waypoint.x + E.O.ORIGIN.x, tw.map.waypoint.z + E.O.ORIGIN.z];
  return out;
});
ok('a waypoint set on the map at sea carries the open sea and its origin mark', M.set.region === 'open' && Number.isFinite(M.set.ox) && Number.isFinite(M.set.oz) && Math.abs(M.set.gx - M.want[0]) <= 0.5, JSON.stringify(M.set));
ok('after the next shift it marks the same water (it drifted by 4096 m before)', M.shifted && M.after && Math.abs(M.after[0] - M.want[0]) < 0.5 && Math.abs(M.after[1] - M.want[1]) < 0.5, `${JSON.stringify(M.after)} vs ${JSON.stringify(M.want)}`);
ok('a waypoint set back from the save is read again at once (the Gate)', M.back && Math.abs(M.back[0] - W1.wp.gx) < 0.5);

// ---- 5. (--full) on to the chain and landfall ----
if (FULL) {
  const F = await h.ev(async () => {
    const tw = window.__tw, E = window.__vc, g = tw.state.g, B = tw.boat, V = window.__twVoyage, out = {};
    const to = { x: g.waypoint.gx, z: g.waypoint.gz };
    const steer = () => { const [x, z] = E.gl(), hdg = Math.atan2(to.x - x, to.z - z), P = tw.yard.pilot; if (Math.abs(hdg - P.hdg) > 0.05) { const was = V.on; if (was) V.stop('key', null); P.hdg = hdg; B.heading = hdg; } };
    out.arrived = await (async () => { for (let i = 0; i < 40000 && E.Rg.REGION.id !== 'coral'; i += 10) { if (i % 50 === 0) steer(); E.ensureWatch(); for (let k = 0; k < 10; k++) E.frame(E.Rg.REGION.id === 'open' && Math.hypot(E.gl()[0] - to.x, E.gl()[1] - to.z) > 16000 ? 0.1 : 1 / 30); await E.tick(); } return E.Rg.REGION.id === 'coral'; })();
    out.charted = g.chart.regions.coral.state;
    if (V.on) V.stop('key', null);
    // she comes in to the Gate's approach (anchoring depth, the package says) and anchors
    B.position.set(g.waypoint.x, 0, g.waypoint.z); B.speed = 0; for (let i = 0; i < 5; i++) E.frame(1 / 30);
    out.depth = Math.round(-tw.world.groundAt(B.position.x, B.position.z));
    out.anchor = B.setAnchor(true);
    for (let i = 0; i < 30; i++) { E.frame(1 / 30); if (i % 10 === 0) await E.tick(); }
    out.closed = g.voyage == null; out.last = g.chart.log.at(-1) && { to: g.chart.log.at(-1).to, open: !!g.chart.log.at(-1).open };
    return out;
  });
  ok('--full: she sails on into the chain and the region loads', F.arrived, JSON.stringify(F));
  ok('--full: coming into the chain charts it', F.charted === 'charted');
  ok('--full: anchored off the Gate, landfall closes the voyage', F.closed, JSON.stringify(F));
}

ok('no console errors', h.errors.length === 0, h.errors.slice(0, 4).join(' | '));
await h.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

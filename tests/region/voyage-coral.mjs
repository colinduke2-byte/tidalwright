// The first voyage to the far coral chain in the real page, as a player makes it in the one connected sea. One headless browser, some minutes:
//   node --import ./tests/zone/on-index.mjs tests/region/voyage-coral.mjs
// A new game, on its seventh day, at the tavern: "Buy Tam a drink" (a real click) puts the chain on the world chart as heard of, and what he says
// of its bearing and distance is true. The map (M), its World button, the Destination list and "Set waypoint" (real clicks): the plan gives the true
// distance and bearing to the Gate, asks for no stores (a day's sail, not a passage) and the waypoint lies on the Gate. She then sails there from the
// Lantern Cays under her own sails with the course keeper, every step the game's own: the boat is put off the Cays, nothing after that is moved by hand.
// On the way: a standing watch is refused in plain words (it needs land over 3 km off, and there is none that far off on this crossing), the sea
// stays one sea (no crossing, no shift of the origin, no voyage record, no stores), a waypoint clicked on the map at sea stays on its water, the
// chain's people and life are fetched before she is there, its tables rule off the Gate and the chart then says charted. Anchored in the lagoon she
// has made landfall: once, from home to the coral chain, with no log leg and nothing left open. The save keeps it. No console errors.
//
// What the far-off chain of Phase 12 asked for and has no meaning now: a distance over 100 km and the stores for it, the watch that carried her over
// the home ring, the voyage record bound for the chain, the origin's shifts on the way and the waypoint held through them. The open sea outside the
// one sea still has them: tests/region/voyage-e2e.mjs, shift-sail.mjs and tests/voyage/ sail there.
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = Date.now(), secs = () => Math.round((Date.now() - t0) / 1000);

const h = await open('index.html', 'play=1&hour=10&mute=1', { width: 960, height: 540 });
h.page.setDefaultTimeout(900000);
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const click = async (sel) => { const b = await h.page.$(sel); if (!b) return false; await b.click(); return true; };

// ---- 1. the tavern: Old Tam's rumour (day 7) ----
await h.ev(() => { const g = window.__tw.state.g; g.day = 7; g.money = 500; window.__tw.town.openPanel('tavern'); });
const clicked = await click('.twt-panel [data-act="rumour"]');
const T1 = await h.ev(async () => {
  const tw = window.__tw, g = tw.state.g, out = {}, panel = document.querySelector('.twt-panel'), { ISLANDS } = await import('/atlas.js'), { PART_AREA, ONE } = await import('/places.js');
  out.one = ONE; out.heard = g.chart?.regions?.coral?.state ?? null; out.paid = 500 - g.money;
  out.text = (document.querySelector('.twt-panel blockquote') || {}).textContent || '';
  out.note = !!panel && panel.textContent.includes('It is on your world chart now (M, then World).');
  const T = ISLANDS.find((I) => I.id === 'gullhaven') || ISLANDS.find((I) => /gull/i.test(I.name || '')), A = PART_AREA.coral;
  out.from = T && { x: T.x, z: T.z }; out.km = T && Math.hypot(A.x - T.x, A.z - T.z) / 1000; out.brg = T && (Math.atan2(A.x - T.x, -(A.z - T.z)) * 180 / Math.PI + 360) % 360;
  tw.town.closePanel();
  for (let i = 0; i < 200 && !(g.chart?.regions?.coral?.approaches || []).length; i++) await new Promise((r) => setTimeout(r, 50));
  out.approaches = (g.chart?.regions?.coral?.approaches || []).map((a) => a.id); out.name = g.chart?.regions?.coral?.name;
  return out;
});
const said = /coral islands about (\d+) km ([a-z-]+) of here/.exec(T1.text), DIRS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
ok('a real click on "Buy Tam a drink" on day 7 tells of the far coral chain, for the price of a drink', clicked && !!said && T1.paid > 0, T1.text.slice(0, 110));
ok('what he says is true: the distance to the nearest ten kilometres, the bearing to its eighth of the compass', !!said && Math.abs(+said[1] - T1.km) <= 5 && Math.abs(((DIRS.indexOf(said[2]) * 45 - T1.brg + 540) % 360) - 180) <= 23, `${T1.km?.toFixed(1)} km, ${T1.brg?.toFixed(0)} degrees`);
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
  const tw = window.__tw, g = tw.state.g, C = (await import('/regions/coral/region.js')).default, gate = C.approaches.find((a) => a.id === 'ringwater-gate'), B = tw.boat.position;
  const out = { wp: g.waypoint && { ...g.waypoint }, want: { x: C.at.x + gate.x, z: C.at.z + gate.z }, mapWp: tw.map.waypoint && { x: tw.map.waypoint.x, z: tw.map.waypoint.z } };
  out.km = Math.hypot(out.want.x - B.x, out.want.z - B.z) / 1000; out.brg = (Math.atan2(out.want.x - B.x, -(out.want.z - B.z)) * 180 / Math.PI + 360) % 360;
  tw.map.close(); if (tw.map.isOpen) tw.map.close();
  return out;
});
ok('the World button opens the chart and the Destination list offers the chain\'s approaches', opened && optVals.filter((v) => v.startsWith('coral:')).length === T1.approaches.length && !!gateKey, optVals.join(' '));
const pk = /Distance\s*([\d.]+) km/.exec(planText), pb = /Bearing\s*(\d+)/.exec(planText);
ok('the plan for the Gate gives the true distance and bearing, and how long she is at sea', !!pk && Math.abs(+pk[1] - W1.km) < 0.2 && !!pb && Math.abs(+pb[1] - W1.brg) <= 1 && /At sea\s*about/.test(planText), planText.replace(/\s+/g, ' ').slice(0, 160));
ok('and asks for no stores: it is a day\'s sail in the one sea', !!planText && !planText.includes('Stores needed'));
ok('"Set waypoint" sets the Gate, and the map shows it there', !!W1.wp && Math.hypot(W1.wp.x - W1.want.x, W1.wp.z - W1.want.z) < 1 && !!W1.mapWp && Math.hypot(W1.mapWp.x - W1.want.x, W1.mapWp.z - W1.want.z) < 1, JSON.stringify(W1.wp));

// ---- 3. she sails there from the Lantern Cays ----
const S0 = await h.ev(async () => {
  const tw = window.__tw, B = tw.boat, g = tw.state.g, O = await import('/origin.js'), Rg = await import('/region.js'), { HARBOURS } = await import('/oneworld.js'), { SITES } = await import('/regions/coral/layout.js');
  const E = window.__vc = { O, Rg, land: [], seen: new Set(), msgs: [], refused: new Set(), stood: 0, voyage: 0, landfalls: [], seq: O.ORIGIN.seq, far: 0, sys: null, ruled: null };
  tw.state.on('landfall', (a) => E.landfalls.push({ ...a })); tw.state.on('message', (m) => E.msgs.push(String(m)));
  const up = { ...(tw.yard.record.up || {}), vane: 2 }; tw.yard.record.up = up; if (tw.yard.shown && tw.yard.shown !== tw.yard.record) tw.yard.shown.up = { ...(tw.yard.shown.up || {}), vane: 2 };   // a course keeper aboard
  tw.weather.force('calm', { instant: true }); tw.player.setMode('helm');
  const P0 = HARBOURS.cays, wp = { x: g.waypoint.x, z: g.waypoint.z }, gate = SITES.gate;
  E.path = [{ x: 5100, z: 700 }, wp, { x: gate.x, z: gate.z }, { x: gate.x + 450, z: gate.z }]; E.leg = 0;   // round the Cays' shoals, the Gate's waypoint, the pass, the lagoon
  const hd = Math.atan2(E.path[0].x - P0.x, E.path[0].z - P0.z);
  B.setAnchor(false); B.position.set(P0.x, 0, P0.z); B.speed = 2; B.heading = hd; if (B.restoreRig) B.restoreRig({ reef: 0, anchor: 0 });
  for (let i = 0; i < 30; i++) tw.advance(1 / 30, 1 / 30);   // (the yard dresses her again for the new part, which lets go of the vane: set it after)
  const P = tw.yard.pilot; P.on = true; P.compass = true; P.hdg = hd; tw.cam.reset(hd); tw.cam.settle();
  E.from = { x: B.position.x, z: B.position.z }; E.km = 0; E.jump = 0; E.t = 0;
  // one second of the game, steered as a player does: the course keeper's heading put on the next mark
  E.second = async () => {
    const M = E.path[E.leg], p = B.position; if (!P.on) { P.on = true; P.compass = true; }
    P.hdg = Math.atan2(M.x - p.x, M.z - p.z); const x = p.x, z = p.z; tw.advance(1, 1 / 30); E.t++;
    const d = Math.hypot(p.x - x, p.z - z); E.km += d / 1000; E.jump = Math.max(E.jump, d);
    if (Math.hypot(M.x - p.x, M.z - p.z) < (E.leg === E.path.length - 1 ? 60 : 45)) E.leg++;
    if (E.t % 10 === 0) { const c = window.__twVoyage.canStart(); if (c.ok) E.stood++; else E.refused.add(c.text.replace(/[\d.]+ km/, 'N km')); }
    if (g.voyage) E.voyage++; E.seen.add(Rg.REGION.id); if (g.chart.regions.coral.state === 'charted' && !E.ruled) E.ruled = { x: p.x, z: p.z, region: Rg.REGION.id };
    await new Promise((r) => setTimeout(r, 0));
  };
  E.sail = async (until, max) => { for (let i = 0; i < max && E.leg < E.path.length && !until(); i++) await E.second(); return until(); };
  return { from: E.from, wp, chart: g.chart.regions.coral.state, region: Rg.REGION.id };
});
ok('she starts off the Lantern Cays in the home sea, the chain only heard of', S0.chart === 'heard' && S0.region === 'home', JSON.stringify(S0));

// a waypoint clicked on the map at sea stays on its water while she sails on, and the Gate's can be set again
const M = await h.ev(async () => {
  const E = window.__vc, tw = window.__tw, g = tw.state.g, B = tw.boat, keep = { ...g.waypoint }, x = B.position.x + 900, z = B.position.z - 700;
  tw.map.setWaypoint(x, z); const set = { ...g.waypoint }; await E.sail(() => E.t >= 40, 60); tw.map.update(0);
  const after = tw.map.waypoint && { x: tw.map.waypoint.x, z: tw.map.waypoint.z }; g.waypoint = keep; tw.advance(0.1, 1 / 30); tw.map.update(0);
  return { want: { x, z }, set, after, back: tw.map.waypoint && { x: tw.map.waypoint.x, z: tw.map.waypoint.z }, moved: Math.hypot(B.position.x - E.from.x, B.position.z - E.from.z) };
});
ok('a waypoint set on the map at sea stays on its water as she sails on', M.moved > 40 && !!M.after && Math.hypot(M.after.x - M.want.x, M.after.z - M.want.z) < 0.5, `${M.moved.toFixed(0)} m sailed`);
ok('a waypoint set back from the save is read again at once (the Gate)', !!M.back && Math.hypot(M.back.x - W1.want.x, M.back.z - W1.want.z) < 1);

const S = await h.ev(async () => {
  const E = window.__vc, tw = window.__tw, g = tw.state.g, B = tw.boat; await E.sail(() => E.leg >= 2, 2400);
  const near = tw.regionLoader.near ? tw.regionLoader.near.get('coral') : null, p = B.position, wp = g.waypoint;
  return { leg: E.leg, off: Math.hypot(p.x - E.path[1].x, p.z - E.path[1].z), t: E.t, km: E.km, jump: E.jump, origin: [E.O.ORIGIN.x, E.O.ORIGIN.z], shifts: E.O.ORIGIN.seq - E.seq, voyage: E.voyage, stood: E.stood, refused: [...E.refused], seen: [...E.seen], region: E.Rg.REGION.id,
    chart: g.chart.regions.coral.state, ruled: E.ruled, near: near && { status: near.status, shown: near.shown }, loader: tw.regionLoader.state, wp: { ...wp } };
});
ok('she sails to the Gate\'s waypoint under her own sails, by the course keeper', S.leg >= 2 && S.off < 60 && S.jump < 12, `${S.km.toFixed(1)} km in ${Math.round(S.t / 60)} minutes, never more than ${S.jump.toFixed(1)} m in a second (${secs()} s)`);
ok('one sea all the way: no crossing, no shift of the origin, no voyage record', S.shifts === 0 && S.origin[0] === 0 && S.origin[1] === 0 && S.voyage === 0 && !S.seen.includes('open'), S.seen.join(' then '));
ok('a standing watch is refused on this crossing, and the reason given is the land or the shoal water', S.stood === 0 && S.refused.length > 0 && S.refused.every((t) => /^(Land is N km off\.|Shallow water N km ahead\.)/.test(t)), S.refused.join(' | '));
ok('off the Gate the chain\'s own tables rule and the world chart says charted', S.region === 'coral' && S.chart === 'charted' && !!S.ruled && S.ruled.region === 'coral', JSON.stringify(S.ruled));
ok('its people and its life are there before she is', S.loader === 'coral' || (!!S.near && S.near.shown), JSON.stringify([S.loader, S.near]));
ok('the saved waypoint is the one set at home, untouched', JSON.stringify(S.wp) === JSON.stringify(W1.wp), JSON.stringify(S.wp));

// ---- 4. through the pass, the anchor down in the lagoon: landfall ----
const F = await h.ev(async () => {
  const E = window.__vc, tw = window.__tw, g = tw.state.g, B = tw.boat; const before = E.landfalls.length;
  const inn = await E.sail(() => E.leg >= E.path.length, 900), p = B.position, depth = -tw.world.groundAt(p.x, p.z);
  tw.yard.pilot.on = false; const logs = g.chart.log.length; let a = null; for (let i = 0; i < 40 && !B.anchored; i++) { B.speed *= 0.5; a = B.setAnchor(true); tw.advance(0.5, 1 / 30); }
  for (let i = 0; i < 20; i++) { tw.advance(0.5, 1 / 30); await new Promise((r) => setTimeout(r, 0)); }
  tw.state.save(); const raw = Object.values(localStorage).find((v) => /"port":"coral"/.test(v));
  return { inn, before, depth, anchored: !!B.anchored, a, land: E.landfalls, port: g.port ?? null, voyage: g.voyage ?? null, logs: [logs, g.chart.log.length], saved: !!raw };
});
ok('she sails in through the pass and anchors in the lagoon', F.inn && F.anchored && F.depth > 2, `${F.depth.toFixed(1)} m of water, ${JSON.stringify(F.a)}`);
ok('that is landfall: once, from home to the coral chain, and not before the anchor was down', F.before === 0 && F.land.length === 1 && F.land[0].from === 'home' && F.land[0].to === 'coral' && F.port === 'coral', JSON.stringify(F.land));
ok('with no voyage left open and no leg in the log, and the save keeps where she lies', F.voyage === null && F.logs[0] === F.logs[1] && F.saved, JSON.stringify([F.voyage, F.logs, F.saved]));

ok('no console errors', h.errors.length === 0, h.errors.slice(0, 4).join(' | '));
await h.close();
console.log(`${secs()} s`); console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

// A tour of the cold north in the real page (Phase 13 task 3.7). One headless browser, long (the voyage out is about 130 km on a
// watch), run alone:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-tour.mjs
// A new save (index.html?play=1), then, as a player would, in one page:
//   1. get there: Old Tam's rumours at the tavern (real clicks, day 9 then day 10), the World chart's "Set waypoint" on Ravenhithe
//      (real clicks), a watch stood from home over the ring and across the open sea (as tests/region/voyage-north.mjs sails it), the
//      north loads, she anchors at Ravenhithe's anchorage and landfall closes the voyage;
//   2. walk the town: the next morning (the clock is set to 9:30 so the keeper and the teacher are out), ashore on the green, W for two
//      seconds, and E at Old Margit, who teaches the hot crowberry drink;
//   3. buy at the fish quay stall: E at Brenna opens it, and its Buy buttons (real clicks) sell the drysuit (state.g.upgrades.drysuit,
//      coldwater.js) and the drink's crowberries and honey;
//   4. buy the fjord boat at the boat shed: E at its door, the Buy button (the boat lies at its slip);
//   5. sail her in the fjord: a beam reach in a breeze for 20 s over the basin; then up the pack ice's lead, rowed in still air and
//      steered with A and D, slowed by the ice and kept to the lead;
//   6. fish: anchored at Ravenhithe's anchorage, cast, strike and land an Atlantic cod (fishing.js's test switches fix the species and
//      cut the wait for the bite; the cast, strike and fight are real);
//   7. dive Kelp Sound: down among its plants, its forest built round you;
//   8. dive under a berg: below a drifting berg's keel, its near model built and over your head;
//   9. the cold: in the water with the drysuit the meter fills, slowly (about 25 minutes to full at 4 degrees);
//  10. cook the hot drink at the hall hearth (E, the Cook and Take off buttons) and drink it (the Drink button): the meter empties at
//      once and the cold bar goes;
//  11. photograph Puffin Stack with the camera tool: the picture is of the stack (or a bird of its colony) and goes in the album;
//  12. read a cairn: below the thread's first cairn, E reads it: the page card opens, it is saved as read, the journal has its page.
// Each step checks its result in the game's state. Still in the north at the end, and no console errors throughout.
// Test shortcuts, as in the coral tour: the purse is filled before the shopping, the boat is put at the shed's slip and at each
// sailing start, and the player is put (teleported) at each place in the region instead of walking or rowing there.
import { open } from '../dive/harness.mjs';
import { execSync } from 'node:child_process';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = performance.now();
const lapT = () => `${((performance.now() - t0) / 60000).toFixed(1)} min`;
let heap = '';
const lap = () => `${lapT()}${heap}`;
// the page's memory at each lap: its JS heap and the renderer's resident size (run alone under the lock, so the renderer is this page's)
const rendererMB = () => { try { return Math.round(Number(execSync("ps -eo rss,args | grep -- '--type=renderer' | grep -v grep | awk '{s+=$1} END {print s+0}'").toString()) / 1024); } catch (e) { return -1; } };
const mark = async () => { heap = await h.ev(() => (performance.memory ? `, page heap ${(performance.memory.usedJSHeapSize / 1048576).toFixed(0)} MB` : '')).catch(() => ''); heap += `, renderer ${rendererMB()} MB`; console.log(`  (${lap()})`); };
const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const { default: P } = await import('../../regions/north/region.js');
const S = P.sites, T = P.town;

const h = await open('index.html', 'play=1&hour=10&mute=1', { width: 960, height: 540 });
h.page.setDefaultTimeout(900000);
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const click = async (sel) => { const b = await h.page.$(sel); if (!b) return false; await b.click(); return true; };
const NEW = await h.ev(() => { const g = window.__tw.state.g; return { day: g.day, region: (g.chart && g.chart.regions && g.chart.regions.north) || null, drysuit: !!(g.upgrades && g.upgrades.drysuit), bag: g.bag.length }; });
ok('a new save: day 1, the north unheard of, no drysuit', NEW.day === 1 && !NEW.region && !NEW.drysuit, JSON.stringify(NEW));

// ---- 1. get there: the rumour, the waypoint, the voyage, landfall at Ravenhithe ----
const tam = async (day) => {
  await h.ev((d) => { const g = window.__tw.state.g; g.day = d; g.money = Math.max(g.money, 600); window.__tw.town.openPanel('tavern'); }, day);
  const c = await click('.twt-panel [data-act="rumour"]');
  return h.ev((c0) => { const out = { clicked: c0, text: (document.querySelector('.twt-panel blockquote') || {}).textContent || '' }; window.__tw.town.closePanel(); return out; }, c);
};
await tam(9); const T10 = await tam(10);
const heard = await h.ev(async () => { const g = window.__tw.state.g, r = () => (g.chart && g.chart.regions && g.chart.regions.north) || {};
  for (let i = 0; i < 100 && !(r().approaches || []).length; i++) await new Promise((res) => setTimeout(res, 50)); return r().state; });
ok('1. Old Tam tells of the cold north (real clicks) and it goes on the world chart as heard of', T10.clicked && /went north once/.test(T10.text) && heard === 'heard', T10.text.slice(0, 80));
await h.ev(() => window.__tw.map.open());
await click('.twmap .twwc-open');
await h.page.selectOption('.twwc select', 'north:ravenhithe').catch(() => {});
await click('.twwc [data-a="wp"]');
const WP = await h.ev(() => { const tw = window.__tw, w = tw.state.g.waypoint; tw.map.close(); if (tw.map.isOpen) tw.map.close(); return w && { ...w }; });
ok('1. "Set waypoint" on the World chart (real clicks) sets Ravenhithe', WP && WP.region === 'north' && Number.isFinite(WP.gx), JSON.stringify(WP));
// the watch and its steering, as tests/region/voyage-north.mjs sails it (tacking when the wind heads her)
await h.ev(async () => {
  const tw = window.__tw, B = tw.boat, V = window.__twVoyage, g = tw.state.g;
  const O = await import('/origin.js'), Rg = await import('/region.js'), { ringOf } = await import('/regions/loader.js');
  const HOME = (await import('/regions/home/region.js')).default, NORTH = (await import('/regions/north/region.js')).default;
  const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  const gl = () => [B.position.x + O.ORIGIN.x, B.position.z + O.ORIGIN.z];
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const E = window.__vn = { tw, B, V, g, O, Rg, HOME, NORTH, ringOf, gl, tick, whys: [], shifts: 0 };
  E.seen = new Set(); E.frame = (dt) => { const seq = O.ORIGIN.seq; tw.advance(dt, dt); E.seen.add(Rg.REGION.id); if (O.ORIGIN.seq !== seq) { E.shifts++; tw.map.update(0); } };
  E.starts = 0; E.watchFrames = 0;
  E.ensureWatch = () => { if (V.on) { E.watchFrames++; return true; } const c = V.canStart(); if (!c.ok) { E.whys.push(c.text); if (E.whys.length > 20) E.whys.shift(); return false; } const ok = V.start().ok; if (ok) E.starts++; return ok; };
  E.side = 0; E.from = null;
  E.steer = (to) => {
    const Pp = tw.yard.pilot, [x, z] = gl(), d = Math.atan2(to.x - x, to.z - z), ws = tw.ocean.wind.speed;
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
    if (Math.abs(wrapPi(want - Pp.hdg)) > 0.1) { const was = V.on; if (was) V.stop('key', null); Pp.on = true; Pp.compass = true; Pp.hdg = want; B.heading = want; if (was) E.ensureWatch(); }
  };
  E.sail = async (until, max, { h = 1 / 30, batch = 1, to = null } = {}) => {
    for (let i = 0; i < max && !until(); i += batch) { if (to && i % 5 === 0) E.steer(to); E.ensureWatch(); for (let k = 0; k < batch; k++) E.frame(h); await tick(); }
    return until();
  };
  tw.player.setMode('helm');
  tw.yard.record.up = { ...(tw.yard.record.up || {}), vane: 2 };   // a course keeper aboard (shipyard.js up('vane') >= 2)
  if (tw.yard.shown && tw.yard.shown !== tw.yard.record) tw.yard.shown.up = { ...(tw.yard.shown.up || {}), vane: 2 };
  tw.weather.force('calm', { instant: true });
  for (let i = 0; i < 30; i++) E.frame(1 / 30);
  // at the helm inside the home ring on the line to Ravenhithe, the keeper on its bearing
  const to = E.to = { x: g.waypoint.gx, z: g.waypoint.gz }, d = Math.hypot(to.x, to.z), r = ringOf(HOME) - 900;
  B.position.set(to.x / d * r - O.ORIGIN.x, 0, to.z / d * r - O.ORIGIN.z); B.speed = 3;
  const Pp = tw.yard.pilot, hdg = Math.atan2(to.x - gl()[0], to.z - gl()[1]); Pp.on = true; Pp.compass = true; Pp.hdg = hdg; B.heading = hdg;
  tw.cam.reset(hdg); tw.cam.settle(); tw.weather.force(null);
  for (let i = 0; i < 90; i++) E.frame(1 / 30);
  return true;
});
const V1 = await h.ev(async () => {
  const E = window.__vn, { tw, V, g, Rg, B } = E, out = {}, to = E.to;
  out.arrived = await E.sail(() => Rg.REGION.id === 'north', 60000, { h: 0.1, batch: 10, to });
  for (let i = 0; i < 400 && tw.regionLoader.state !== 'north'; i++) { E.frame(1 / 30); await E.tick(); }
  if (V.on) V.stop('key', null);
  B.position.set(g.waypoint.x, 0, g.waypoint.z); B.speed = 0; for (let i = 0; i < 5; i++) E.frame(1 / 30);
  out.anchor = B.setAnchor(true);
  for (let i = 0; i < 60; i++) { E.frame(1 / 30); if (i % 10 === 0) await E.tick(); }
  const L = g.chart.log.at(-1);
  out.closed = g.voyage == null; out.last = L && { from: L.from, to: L.to, open: !!L.open, km: Math.round(L.km) };
  out.seen = [...E.seen]; out.left = E.seen.has('open'); out.starts = E.starts; out.watchFrames = E.watchFrames; out.state = tw.regionLoader.state; out.charted = g.chart.regions.north && g.chart.regions.north.state; out.shifts = E.shifts; out.whys = E.whys.slice(-3);
  out.depth = Math.round(-tw.world.groundAt(B.position.x, B.position.z));
  return out;
});
ok(`1. a watch sails her from home over the ring and across the open sea into the north (${V1.starts} watches stood, ${V1.shifts} origin shifts)`, V1.starts >= 1 && V1.watchFrames > 100 && V1.left && V1.arrived && V1.state === 'north' && V1.charted === 'charted', JSON.stringify(V1));
ok(`1. anchored at Ravenhithe's anchorage (${V1.depth} m), landfall closes the voyage`, V1.anchor !== false && V1.closed && V1.last && !V1.last.open && /cold north/i.test(V1.last.to), JSON.stringify(V1.last));
await mark();

// ---- 2. walk the town; Old Margit teaches the hot drink ----
const g0 = T.centre, ms = T.hall, yaw = Math.atan2(ms.x - g0.x, ms.z - g0.z);
await h.ev(([x, z, yaw]) => {
  const tw = window.__tw, g = tw.state.g; g.day += 1; g.time = 9.5 * 50; g.money = 9000;   // the next morning, 9:30; and a full purse (the drysuit and the fjord boat cost 6600)
  tw.weather.force('calm', { instant: true });
  window.__twTeleport(x, z, 'walk', null, yaw, 0.12);
}, [g0.x, g0.z, yaw]);
await h.adv(1);
const w0 = await h.ev(() => ({ x: window.__tw.player.position.x, z: window.__tw.player.position.z }));
await h.page.keyboard.down('KeyW'); await h.adv(2); await h.page.keyboard.up('KeyW'); await h.adv(0.3);
const W1 = await h.ev(() => { const tw = window.__tw, p = tw.player.position; return { mode: tw.player.mode, x: p.x, z: p.z, y: p.y, region: tw.regionLoader.state }; });
const walked = Math.hypot(W1.x - w0.x, W1.z - w0.z);
ok(`2. you walk on Ravenhithe's green (${walked.toFixed(1)} m in 2 s, ${W1.mode}, ${W1.y.toFixed(1)} m up)`, W1.mode === 'walk' && walked > 2 && W1.y > 0.3 && W1.region === 'north');
// E beside a townsperson: follow them about their day until E finds them (as the coral tour does)
const talkTo = (id) => h.ev((id) => {
  const tw = window.__tw, town = tw.regionLoader.regions.get('north').sys.parts.town, want = `ravenhithe-${id}`;
  let n = null;
  for (let k = 0; k < 40; k++) {
    const q = town.person(id); if (!q) break;
    window.__twTeleport(q.x + 1, q.z, 'walk', null, 0, 0.12); tw.advance(0.1);
    const p = tw.player.position; n = tw.state.nearestInteractable(p.x, p.z);
    if (n && n.id === want && (!n.enabled || n.enabled())) break; n = null; tw.advance(1);
  }
  return n ? { id: n.id, label: n.label } : null;
}, id);
const M1 = await talkTo('margit');
if (M1) await h.page.keyboard.press('KeyE');
await h.adv(0.4);
const M2 = await h.ev(() => ({ knows: window.__tw.cooking.knows('crowberrydrink'), said: window.__tw.player.lastSaid || null }));
ok(`2. E at Old Margit in the town (${M1 ? M1.label : 'not found'}) teaches the hot crowberry drink`, !!M1 && M2.knows, JSON.stringify(M2));

await mark();

// ---- 3. the fish quay stall: the drysuit, crowberries and honey ----
const B1 = await talkTo('brenna');
if (B1) await h.page.keyboard.press('KeyE');
await h.adv(0.3);
const ST = await h.ev(() => {
  const tw = window.__tw, q = (s) => document.querySelector(s), r = { open: tw.trade.isOpen, stall: tw.trade.stall, title: q('.twt-panel .twm-head b')?.textContent, m0: tw.state.g.money, pantry0: { ...tw.cooking.pantry } };
  const buy = (line) => { const b = q(`.twt-panel [data-act="st-buy"][data-line="${line}"][data-n="1"]`); if (b) b.click(); return !!b; };
  r.btn = { drysuit: buy('drysuit') }; r.suit = !!(tw.state.g.upgrades && tw.state.g.upgrades.drysuit); r.coldSuit = tw.cold.drysuit; r.paidSuit = r.m0 - tw.state.g.money;
  r.btn.crowberry = buy('crowberry'); r.btn.honey = buy('honey');
  r.pantry = { crowberry: tw.cooking.pantry.crowberry || 0, honey: tw.cooking.pantry.honey || 0 };
  r.note = q('.twt-panel .twm-note')?.textContent; tw.trade.close(); return r;
});
ok(`3. E at Brenna (${B1 ? B1.label : 'not found'}) opens the fish quay stall`, !!B1 && ST.open && ST.stall === 'north', JSON.stringify({ title: ST.title, stall: ST.stall }));
ok(`3. its Buy button sells the drysuit (${ST.paidSuit} coins): the save has it and coldwater.js reads it`, ST.btn.drysuit && ST.suit && ST.coldSuit && ST.paidSuit > 0, ST.note);
ok('3. and crowberries and honey for the drink go in the pantry', ST.pantry.crowberry >= (ST.pantry0.crowberry || 0) + 1 && ST.pantry.honey >= (ST.pantry0.honey || 0) + 1, JSON.stringify(ST.pantry));

// ---- 4. the boat shed: buy the fjord boat ----
const Y = await h.ev(async ([door, slip]) => {
  const tw = window.__tw, { tierOf } = await import('/shipyard.js'), fi = tierOf('fjordboat');
  tw.boat.setAnchor(false); window.__twTeleport(door.x, door.z, 'walk', null, 0, 0.12); tw.boat.position.set(slip.x, 0, slip.z); tw.boat.speed = 0; tw.advance(0.2);
  const p = tw.player.position, n = tw.state.nearestInteractable(p.x, p.z); if (!n) return { id: null };
  n.use();
  const r = { id: n.id, fi, open: tw.yard.isOpen, title: document.querySelector('.twy-head b')?.textContent, listed: /Fjord boat/i.test(document.querySelector('.twy-body')?.textContent || '') };
  document.querySelector(`.twy-body [data-act="pick"][data-i="${fi}"]`)?.click(); const b = document.querySelector(`.twy-body [data-act="tier"][data-i="${fi}"]`); r.button = !!b; if (b) { b.click(); document.querySelector(`.twy-body [data-act="tier"][data-i="${fi}"]`)?.click(); }   // (a boat asks twice: Phase 14 shops)
  for (let k = 0; k < 40 && b && tw.yard.spec().tier !== r.fi; k++) { await new Promise((q) => setTimeout(q, 250)); tw.advance(0.05); }   // (she is built over the next frames, then she is yours)
  r.tier = tw.yard.spec().tier; r.note = document.querySelector('.twy-note, .twm-note')?.textContent || '';
  tw.yard.close(); tw.advance(0.2); return r;
}, [T.shed.door, T.shed.slip || T.shed.door]);
ok('4. E at the boat shed\'s door opens it, and it sells the fjord boat', Y.id === 'ravenhithe-shed' && Y.open && /boat shed/i.test(Y.title || '') && Y.listed, JSON.stringify(Y));
ok('4. Buy makes her yours and the boat you sail', Y.fi >= 0 && Y.button && Y.tier === Y.fi, JSON.stringify({ tier: Y.tier, fi: Y.fi, note: Y.note }));
await mark();

// ---- 5. sail her in the fjord, then up the pack ice's lead ----
// A beam reach over the basin for 20 s; the helmsman trims as the game asks (ocean.js trimHint): W hauls, S eases.
await h.ev(([b]) => {
  const tw = window.__tw, B = tw.boat;
  tw.weather.force('breezy', { instant: true });
  tw.player.setMode('helm'); B.restoreRig({ reef: 0, anchor: 0 });
  B.position.set(b.x, 0, b.z); B.heading = tw.ocean.wind.dir + Math.PI / 2; B.speed = 0;
  tw.cam.reset(B.heading); tw.cam.settle(); tw.advance(0.5);
  window.__sail = { x0: B.position.x, z0: B.position.z, vmax: 0, shoal: 999, aground: false };
}, [S.basin]);
let held = null;
for (let k = 0; k < 40; k++) {
  const hint = await h.ev(() => window.__tw.boat.trimHint);
  const want = hint > 0 ? 'KeyW' : hint < 0 ? 'KeyS' : null;
  if (want !== held) { if (held) await h.page.keyboard.up(held); if (want) await h.page.keyboard.down(want); held = want; }
  await h.ev(() => { const tw = window.__tw, B = tw.boat, Z = window.__sail; tw.advance(0.5);
    Z.vmax = Math.max(Z.vmax, Math.abs(B.speed)); Z.shoal = Math.min(Z.shoal, -tw.world.groundAt(B.position.x, B.position.z)); if (B.aground) Z.aground = true; });
}
if (held) await h.page.keyboard.up(held);
const SA = await h.ev(async () => { const tw = window.__tw, B = tw.boat, Z = window.__sail, LY = await import('/regions/north/layout.js'), f = LY.FJORD.frame(B.position.x, B.position.z);
  return { run: Math.hypot(B.position.x - Z.x0, B.position.z - Z.z0), vmax: Z.vmax, shoal: Z.shoal, aground: Z.aground, tier: tw.yard.spec().tier, mode: tw.player.mode, wind: tw.ocean.wind.speed, inFjord: f.t < 1 && f.s > 0 && f.s < LY.FJORD.len, point: B.pointOfSail }; });
ok(`5. the fjord boat sails in the fjord: ${SA.run.toFixed(0)} m in 20 s on a ${String(SA.point).toLowerCase()}, up to ${(SA.vmax * 1.944).toFixed(1)} kn in a ${(SA.wind * 1.944).toFixed(0)} kn breeze`, SA.mode === 'helm' && SA.tier === Y.fi && SA.run > 40 && SA.vmax > 1.2 && SA.inFjord && !SA.aground, JSON.stringify(SA));
// up the lead: calm, 60 m below the field's edge on the lead's line, the oars out (O) and pulled (W), steered with A and D at a point
// 35 m ahead on the lead's middle line (as tests/region/north-pack-run.mjs does), for up to 10 game minutes
const L0 = await h.ev(() => {
  const tw = window.__tw, I = tw.regionLoader.regions.get('north').sys.ice, K = I.pack.plan, s0 = K.edgeS(K.leadU(K.K.s)) - 60, F = K.F;
  tw.weather.force('calm', { instant: true });
  const a = F.at(s0, K.leadU(s0)), b = F.at(s0 + 30, K.leadU(s0 + 30)), yaw = Math.atan2(b.x - a.x, b.z - a.z);
  window.__twTeleport(a.x, a.z, 'helm', null, yaw, 0.1); tw.boat.position.set(a.x, 0, a.z); tw.boat.heading = yaw; tw.boat.speed = 0; tw.advance(0.5);
  tw.boat.position.set(a.x, 0, a.z); tw.boat.heading = yaw; tw.boat.speed = 0;
  const h0 = tw.boat.heading; tw.boat.speed = 1.5; tw.keys.add('KeyA'); tw.advance(1.5); tw.keys.delete('KeyA');
  const turn = Math.atan2(Math.sin(tw.boat.heading - h0), Math.cos(tw.boat.heading - h0));
  tw.boat.position.set(a.x, 0, a.z); tw.boat.heading = yaw; tw.boat.speed = 0;
  tw.pressed.add('KeyO'); tw.advance(0.1); tw.pressed.delete('KeyO'); tw.advance(3); tw.keys.add('KeyW');
  return { s0, turn, oars: !!(tw.boat.oars && tw.boat.oars.out) };
});
const LD = await h.ev((turnSign) => {
  const tw = window.__tw, I = tw.regionLoader.regions.get('north').sys.ice, K = I.pack.plan, F = K.F, b = tw.boat;
  const out = { open: [], lead: [], maxGap: -1e9, maxDrag: 0, pack: 0, s1: 0, face: false };
  const tAt = () => (tw.state.g.day - 1) * 1200 + tw.state.g.time;
  let fr = K.frame(b.position.x, b.position.z, tAt()); const s0 = fr.s;
  for (let i = 0; i < 2400; i++) {   // 0.25 s a step: up to 10 game minutes
    const t = tAt(); fr = K.frame(b.position.x, b.position.z, t);
    if (fr.s > K.faceS(fr.u) - 110) { out.face = true; break; }
    if (fr.s > K.edgeS(K.leadU(fr.s)) + 450) break;   // 450 m up the lead is enough for the tour
    const aim = F.at(fr.s + 35, K.leadU(fr.s + 35)), sw = K.sway(t), want = Math.atan2(aim.x + F.d.x * sw - b.position.x, aim.z + F.d.z * sw - b.position.z);
    const err = Math.atan2(Math.sin(want - b.heading), Math.cos(want - b.heading));
    tw.keys.delete('KeyA'); tw.keys.delete('KeyD');
    if (Math.abs(err) > 0.04) tw.keys.add((err > 0) === (turnSign > 0) ? 'KeyA' : 'KeyD');
    tw.advance(0.25);
    const c = K.dragAt(b.position.x, b.position.z, t), g = K.leadGap(fr.s, fr.u);
    if (c === 0) out.open.push(Math.abs(b.speed)); else out.lead.push(Math.abs(b.speed));
    out.maxDrag = Math.max(out.maxDrag, c); if (c > 0) out.maxGap = Math.max(out.maxGap, g); if (c > 0.6) out.pack++;
  }
  tw.keys.delete('KeyA'); tw.keys.delete('KeyD'); tw.keys.delete('KeyW');
  const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  fr = K.frame(b.position.x, b.position.z, tAt());
  return { up: Math.round(fr.s - K.edgeS(K.leadU(fr.s))), went: Math.round(fr.s - s0), face: out.face, openKn: +(avg(out.open.slice(20)) * 1.944).toFixed(2), leadKn: +(avg(out.lead) * 1.944).toFixed(2),
    maxDrag: +out.maxDrag.toFixed(2), maxGap: +out.maxGap.toFixed(1), pack: out.pack, steps: out.lead.length + out.open.length, tier: tw.yard.spec().tier };
}, L0.turn);
ok(`5. rowed up the pack ice's lead: ${LD.up} m past the field's edge (${LD.went} m in all), slowed by the ice (${LD.openKn} kn in open water, ${LD.leadKn} in the lead, most ice ${LD.maxDrag})`,
  L0.oars && LD.tier === Y.fi && (LD.up >= 300 || LD.face) && LD.maxDrag > 0 && LD.leadKn > 0.3 && LD.leadKn < LD.openKn * 0.85, JSON.stringify(LD));
ok(`5. she kept to the lead (never more than 6 m outside its edge: ${LD.maxGap} m; ${LD.pack} quarter-seconds in thick pack)`, LD.maxGap < 6 && LD.pack < 20);
await mark();

// ---- 6. fish: anchored at the anchorage, land an Atlantic cod ----
const FS = await h.ev(([a]) => {
  const tw = window.__tw, B = tw.boat, F = tw.fishing.debug;
  tw.weather.force('calm', { instant: true });
  B.restoreRig({ reef: 0, anchor: 0 }); B.position.set(a.x, 0, a.z); B.heading = tw.ocean.wind.dir + Math.PI; B.speed = 0; B.restoreRig({ reef: 0, anchor: 1 });
  tw.player.setMode('helm'); tw.player.tool = 'rod'; tw.advance(1);
  F.fastBite = true; F.forceSpecies = 'atlanticcod'; F.trueCast = true; F.safeHands = true;
  return { zone: F.zoneAt(B.position.x, B.position.z), depth: -tw.world.groundAt(B.position.x, B.position.z) };
}, [S.harbour]);
for (let i = 0; i < 3; i++) {   // the first click on the game only captures the mouse (camera.js), as for a player
  if (await h.ev(() => { const tw = window.__tw; tw.renderer.domElement.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true, pointerType: 'mouse' })); return tw.player.mouse.held; })) break;
  await h.page.waitForTimeout(300);
  await h.ev(() => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true, pointerType: 'mouse' })));
}
await h.ev(() => { window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true, pointerType: 'mouse' })); window.__tw.advance(0.3); });
const FI = await h.ev(async () => {
  const tw = window.__tw, F = tw.fishing.debug, el = tw.renderer.domElement, log = [];
  const down = () => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true, pointerType: 'mouse' }));
  const up = () => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true, pointerType: 'mouse' }));
  const bag0 = tw.state.g.bag.length;
  for (let attempt = 0; attempt < 4; attempt++) {
    down(); tw.advance(0.9); up(); tw.advance(0.5);
    log.push(`cast ${F.state} ${F.zone}`);
    let t = 0; while (F.state === 'wait' && t < 20) { tw.advance(0.1); t += 0.1; }
    if (F.state !== 'bite' && F.state !== 'fight') { log.push(`no bite: ${F.state}`); continue; }
    if (F.state === 'bite') { tw.advance(0.3); down(); tw.advance(0.05); up(); tw.advance(0.05); }
    if (F.state !== 'fight') { log.push(`missed: ${F.state}`); continue; }
    let held = false; t = 0;
    while (F.state === 'fight' && t < 120) { const want = F.tension < 0.62 && !F.fishRun; if (want && !held) { down(); held = true; } else if (!want && held) { up(); held = false; } tw.advance(1 / 30); t += 1 / 30; }
    if (held) up();
    for (let k = 0; k < 60 && F.state !== 'idle'; k++) tw.advance(0.1);
    log.push(`fight ${t.toFixed(1)} s`);
    if (tw.state.g.bag.length > bag0) break;
  }
  F.fastBite = false; F.forceSpecies = null; F.trueCast = false; F.safeHands = false; tw.player.tool = null;
  tw.boat.restoreRig({ reef: 0, anchor: 0 });
  return { got: tw.state.g.bag.slice(bag0).map((f) => f.speciesId), log };
});
// let the mouse go (Esc, as a player would): while the headless page holds the pointer lock its renderer grows by hundreds of MB a
// minute, with the game's heap and scene flat (seen on this machine; it stops at once on release), and the page is killed for memory
await h.ev(() => { if (document.pointerLockElement) document.exitPointerLock(); });
ok(`6. an Atlantic cod landed at Ravenhithe's anchorage (${FI.got.join(', ') || 'none'}; ${FS.zone} water, ${FS.depth.toFixed(0)} m)`, FI.got.includes('atlanticcod'), FI.log.join(' | '));
await mark();

// ---- 7. dive Kelp Sound ----
const K0 = P.life.kelp.clearings[0];
const KD = await h.ev(([x, z]) => {
  const tw = window.__tw, k = tw.kelp, R = k.region;
  window.__twTeleport(x, z, 'dive', -8.5, -Math.PI / 2, 0.05);
  tw.state.g.cold = { meter: 0 };
  for (let i = 0; i < 40 && !(R && R.stats.ready && R.stats.plants.near > 0); i++) tw.advance(0.25);
  for (let i = 0; i < 20; i++) tw.advance(0.5);
  const p = tw.player.position;
  return { mode: tw.player.mode, under: tw.dive.under, depth: tw.dive.depth, id: R && R.spec.zones[0].id, ready: R && R.stats.ready, near: R ? R.stats.plants.near : 0, root: k.regionRoot.visible, x: p.x, z: p.z, meter: tw.cold.meter, temp: tw.cold.temp };
}, [K0.x + K0.r + 7, K0.z]);
ok(`7. diving in Kelp Sound (${KD.depth != null ? KD.depth.toFixed(1) : '?'} m), its forest built round you (${KD.near} plants near)`, KD.mode === 'dive' && KD.under && KD.id === 'north-kelp' && KD.ready && KD.near > 50 && KD.root, JSON.stringify(KD));

await mark();

// ---- 8. dive under a berg ----
const UB = await h.ev(async () => {
  const tw = window.__tw, THREE = await import('three'), I = tw.regionLoader.regions.get('north').sys.ice;
  const LY = await import('/regions/north/layout.js');
  const cand = I.bergs.filter((b) => !b.grounded && LY.FJORD.frame(b.x, b.z).t < 0.8).sort((a, b) => b.m - a.m)[0];
  if (!cand) return { berg: null };
  window.__twTeleport(cand.x + 60, cand.z, 'swim', null, 0, 0.12);
  let V = null; for (let i = 0; i < 400; i++) { tw.advance(0.1); V = I.bergs.find((b) => b.k === cand.k); if (V && V.built && V.near) break; }
  // the near model of this berg: the visible mesh in the ice group nearest its place
  const grp = tw.scene.getObjectByName('north-ice'), box = new THREE.Box3();
  let mesh = null, best = 1e9;
  for (const o of grp.children) { if (!o.visible || !o.geometry || /slab|splash|wave|pack/.test(o.name)) continue; const d = Math.hypot(o.position.x - V.x, o.position.z - V.z); if (d < best) { best = d; mesh = o; } }
  if (!mesh) return { berg: cand.k, built: V && V.built };
  box.setFromObject(mesh);
  const keel = box.min.y, floor = tw.world.groundAt(V.x, V.z), y = Math.max(keel - 6, floor + 4);
  window.__twTeleport(V.x, V.z, 'dive', y, 0, 0.05);
  for (let i = 0; i < 6; i++) tw.advance(0.25);
  const p = tw.player.position, ray = new THREE.Raycaster(new THREE.Vector3(p.x, p.y, p.z), new THREE.Vector3(0, 1, 0), 0, 400);
  const hit = ray.intersectObject(mesh, false)[0];
  return { berg: cand.k, built: V.built, near: V.near, keel: +keel.toFixed(1), floor: +floor.toFixed(1), y: +p.y.toFixed(1), mode: tw.player.mode, under: tw.dive.under, above: hit ? +(hit.distance).toFixed(1) : null, meter: tw.cold.meter };
});
ok(`8. diving under a drifting berg: ${UB.y} m, its keel at ${UB.keel} m, the ice ${UB.above} m over your head`, UB.berg != null && UB.built && UB.mode === 'dive' && UB.under && UB.y < UB.keel && UB.above != null && UB.above < 80, JSON.stringify(UB));
await mark();

// ---- 9. the cold: in the water with the drysuit, the meter fills, slowly ----
const CO = await h.ev(() => {
  const tw = window.__tw, m0 = tw.cold.meter; let n = 0;
  for (; n < 1200 && tw.cold.meter < 0.15; n++) tw.advance(0.5);   // up to 10 minutes in the water
  const dt = n * 0.5, m1 = tw.cold.meter, bar = document.getElementById('cold');
  return { m0: +m0.toFixed(3), m1: +m1.toFixed(3), secs: dt, rate: (m1 - m0) / Math.max(1, dt), temp: tw.cold.temp, suit: tw.cold.drysuit, bar: !!bar && bar.style.display === 'block', valuenow: bar && bar.getAttribute('aria-valuenow'), mode: tw.player.mode };
});
ok(`9. in the ${CO.temp} degree water the cold meter fills (${CO.m0} to ${CO.m1} in ${CO.secs} s) and the cold bar shows it (${CO.valuenow} %)`, CO.temp === 4 && CO.m1 >= 0.15 && CO.bar, JSON.stringify(CO));
ok(`9. with the drysuit it fills slowly: ${(1 / CO.rate / 60).toFixed(0)} minutes to full at this rate (about 25; 3 without it)`, CO.suit && CO.rate > 0 && 1 / CO.rate > 15 * 60 && 1 / CO.rate < 40 * 60, `${CO.rate}`);

await mark();

// ---- 10. cook the hot drink at the hall hearth and drink it: the meter empties ----
const hearth = T.hall.hearth || T.hall;
const CK = await h.ev(([hx, hz]) => new Promise((res) => {
  const tw = window.__tw, it = tw.state.interactables.find((i) => i.id === 'ravenhithe-hearth');
  window.__twTeleport(it ? it.x + 1.5 : hx + 1.5, it ? it.z : hz, 'walk', null, 0, 0.12); tw.advance(0.1);
  const p = tw.player.position, n = tw.state.nearestInteractable(p.x, p.z), r = { id: n && n.id, label: n && n.label, meter0: +tw.cold.meter.toFixed(3) };
  if (!n || n.id !== 'ravenhithe-hearth') return res(r);
  n.use();
  document.querySelector('[data-act=tab][data-tab=cook]')?.click();
  const btn = document.querySelector('[data-act=cook][data-id=crowberrydrink]');
  r.open = tw.cooking.isOpen; r.title = document.querySelector('.twc-panel .twm-head b')?.textContent; r.can = !!btn && !btn.disabled;
  if (!r.can) { tw.cooking.close(); return res(r); }
  btn.click(); const t1 = performance.now();
  const look = () => { const m = document.querySelector('.twc-mark'), x = m ? parseFloat(m.style.left) : NaN;
    if (!m) { r.gone = Math.round(performance.now() - t1); return done(); }
    if (x >= 66) { document.querySelector('[data-act=take]').click(); r.took = x; return done(); }
    setTimeout(look, 15); };
  const done = () => {
    const c = tw.state.g.cook, i = (c.dishes || []).findIndex((d) => d.r === 'crowberrydrink');
    r.dish = i >= 0; r.meterBefore = +tw.cold.meter.toFixed(3);
    document.querySelector('[data-act=tab][data-tab=dishes]')?.click();
    const eat = document.querySelector(`[data-act=eat][data-i="${i}"]`); r.drinkBtn = eat ? eat.textContent : null;
    if (eat) eat.click();
    r.meterAfter = tw.cold.meter; r.saved = tw.state.g.cold ? tw.state.g.cold.meter : null; r.left = (c.dishes || []).some((d) => d.r === 'crowberrydrink');
    r.note = document.querySelector('.twc-panel .twm-note')?.textContent; tw.cooking.close();
    tw.advance(0.1); const bar = document.getElementById('cold'); r.bar = bar ? bar.style.display : null;
    res(r);
  };
  look();
}), [hearth.x, hearth.z]);
ok(`10. E at the hall hearth (${CK.label}) opens the cook panel and the hot crowberry drink can be cooked`, CK.id === 'ravenhithe-hearth' && CK.open && CK.can, JSON.stringify(CK));
ok(`10. cooked, then drunk with its Drink button: the cold meter goes from ${CK.meterBefore} to ${CK.meterAfter} at once`, CK.dish && CK.drinkBtn === 'Drink' && CK.meterBefore > 0.1 && CK.meterAfter === 0 && CK.saved === 0 && !CK.left, CK.note);
ok('10. and the cold bar goes', CK.bar === 'none', `${CK.bar}`);
await mark();

await mark();

// ---- 11. photograph Puffin Stack with the camera ----
const PH = await h.ev(async () => {
  const tw = window.__tw, Wc = tw.wildlife.camera, pkg = tw.regionLoader.regions.get('north').pkg, st = pkg.sights.find((q) => q.id === 'puffin-stack');
  // on the seaward side, 250 m off: inside the Skerries' own ground (within 0.7 of its radius of their middle) every picture is of
  // the Skerries (photocam.js sceneLook), and the stack stands inside it, so it is photographed from outside
  const I = pkg.atlas.islands.find((q) => q.id === 'north-skerries'), d = Math.hypot(st.x - I.x, st.z - I.z), back = 250, x = st.x + (st.x - I.x) / d * back, z = st.z + (st.z - I.z) / d * back;
  tw.weather.force('calm', { instant: true });
  window.__twTeleport(x, z, 'swim', null, Math.atan2(st.x - x, st.z - z), 0.12);
  for (let k = 0; k < 8; k++) tw.advance(0.5);
  tw.wildlife.data().cam = 1; tw.player.tool = 'camera';
  const r = { raised: tw.photo.raise() }; tw.advance(0.5);
  const p = tw.player.position; tw.photo.look(Math.atan2(st.x - p.x, st.z - p.z), Math.atan2(st.y - p.y, Math.hypot(st.x - p.x, st.z - p.z))); tw.advance(1.2);
  const look = tw.photo.sceneLook(), shot = Wc.shoot();
  tw.photo.lower(); tw.player.tool = null; tw.advance(0.2);
  const birds = new Set((tw.birds._test.regionCols.get('puffin-stack')?.agents || []).map((a) => a.B.id));
  r.look = { place: look.place, name: look.name }; r.shot = shot ? { key: shot.key, name: shot.name, scene: !!shot.scene } : null; r.album = !!(shot && tw.wildlife.data().ph[shot.key]);
  r.colonyBird = !!(shot && !shot.scene && [...birds].some((id) => shot.key.includes(id)));
  return r;
});
ok(`11. the camera tool at Puffin Stack: a picture of ${PH.shot ? PH.shot.name : 'nothing'} goes in the album`, PH.raised && PH.shot && PH.album && (/^scene:north\.puffin-stack(@|$)/.test(PH.shot.key) || PH.colonyBird), JSON.stringify(PH));

await mark();

// ---- 12. read a cairn ----
const CA = await h.ev(async () => {
  const tw = window.__tw, C = tw.regionLoader.regions.get('north').sys.cairns, first = C.thread.order()[0], { shoreAt } = await import('/regions/north/story.js');
  const q = shoreAt(first.s, first.side, -1);
  window.__twTeleport(q.x, q.z, 'swim', null, 0, 0.12); for (let k = 0; k < 4; k++) tw.advance(0.1);
  return { id: first.id, title: first.title, prompt: tw.player.prompt || null, read0: C.thread.isRead(first.id), n0: C.thread.count()[0] };
});
await h.page.keyboard.press('KeyE'); await h.adv(0.4);
const CA2 = await h.ev((id) => {
  const tw = window.__tw, C = tw.regionLoader.regions.get('north').sys.cairns, el = document.querySelector('.rs-card');
  const r = { read: C.thread.isRead(id), card: C.card.open, shown: !!el && el.style.display === 'block', text: el ? el.textContent.slice(0, 90) : '', n: C.thread.count()[0], of: C.thread.count()[1], row: C.thread.journalHTML().includes(`. ${C.thread.order().find((c) => c.id === id).title}</b>`), saved: !!(tw.state.g.found || {})[`${tw.regionLoader.regions.get('north').pkg.story.thread}/${id}`] };
  C.card.hide(); return r;
}, CA.id);
ok(`12. below ${CA.title} you are offered it (${CA.prompt}), and E reads it: the page card opens`, /^E read the [a-z]+ cairn$/.test(CA.prompt || '') && !CA.read0 && CA2.card && CA2.shown, JSON.stringify({ ...CA, ...CA2 }));
// (the notebook's own pages unlock only when every cairn is read; one cairn read shows as its row in the journal's Cairns page)
ok(`12. it is saved as read (${CA2.n} of ${CA2.of} cairns) and the journal's Cairns page lists it`, CA2.read && CA2.saved && CA2.n === CA.n0 + 1 && CA2.row, JSON.stringify({ n: CA2.n, of: CA2.of, row: CA2.row, saved: CA2.saved }));

const END = await h.ev(async () => ({ state: window.__tw.regionLoader.state, region: (await import('/region.js')).REGION.id }));
ok('still in the cold north at the end of the tour', END.state === 'north' && END.region === 'north', JSON.stringify(END));
ok('no console errors', h.errors.length === 0, h.errors.slice(0, 5).join(' | '));
await h.close();
console.log(`(${lap()})`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

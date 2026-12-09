// Night fishing, cliff diving and nest climbing in the browser (agent nights, Phase 7).
//  1. the lamp: at anchor after dark E hangs it; bait gathers, then predators; the bites at the lamp change; the storm lantern
//     from the chandlery widens the dip net's pool; getting under way takes it in.
//  2. the marks: every mark stands on its island's real ground with a clear fall and deep enough water below; climb the steps,
//     dive (a pencil held straight is clean, a tuck opened in time is clean), come up swimming with a score; closed marks say why.
//  3. the nests: each site's bird sits on its nest; walking into the boundary flushes it; a picture from inside loses stars,
//     one from the viewing place is paid; the moulted feather goes in the bag; nothing at the nest can be taken.
// Zero console errors. Screenshots to the shots dir.
//   node --import ./tests/zone/on-index.mjs tests/nights/play.mjs [shots dir]
import { open } from '../zone/harness.mjs';
import { goIsland } from '../birds/lib.mjs';
import { mkdirSync } from 'fs';
const SHOTS = (process.argv[2] || new URL('../../p7shots/nights/', import.meta.url).pathname).replace(/\/?$/, '/');
mkdirSync(SHOTS, { recursive: true });
let h = await open('index.html', 'play=1&hour=22', { width: 1280, height: 720 });
let ev = h.ev;
const errors = [];
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const shot = async (name, setup) => {
  await ev(([setup]) => { const tw = window.__tw; tw.noRender = false; tw.advance(0.05); tw.noRender = true; if (setup) (0, eval)(setup)(tw); tw.renderer.render(tw.scene, tw.camera); }, [setup ? setup.toString() : null]);
  await h.page.screenshot({ path: SHOTS + name + '.png', timeout: 120000 }); console.log('shot', SHOTS + name + '.png');
};
await ev(() => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.advance(1); });

// ============================================================ 1. the lamp
const L1 = await ev(async () => {
  const tw = window.__tw, NF = tw.nightfish, B = tw.boat, P = tw.player, st = tw.state;
  st.g.tackle = st.g.tackle || {}; st.g.tackle.gear = st.g.tackle.gear || {}; st.g.tackle.gear['dip-net'] = true;
  // anchored in open water off home, after dark
  B.position.set(150, 0, -260); B.heading = 0; B.speed = 0; P.setMode('helm'); tw.advance(0.5);
  B.setAnchor(true); for (let k = 0; k < 60 && B.anchorState !== 'set'; k++) tw.advance(0.5);
  NF.debug.dbg.wind = 3; NF.debug.dbg.rain = 0; NF.debug.dbg.night = true;
  // on your feet on deck (at the helm E leaves the helm)
  P.setMode('crew'); tw.advance(1.5); tw.crew.standAt(-1.0, 2.0); tw.advance(0.5); P.tool = 'rod';
  P.prompt = ''; P.onNear(); const prompt = P.prompt; P.onInteract(tw.clock.t);
  const hung = NF.hung, lamp = NF.lamp;
  const { biteTable } = await import('/fishing.js');
  const share = (T, id) => { const i = T.ids.indexOf(id); return i < 0 ? 0 : T.w[i] / T.W; };
  const preds = (await import('/nightfish.js')).NIGHT.predators;
  const sumP = (T) => preds.reduce((s, id) => s + share(T, id), 0);
  const Lx = NF.debug.L.px, Lz = NF.debug.L.pz;
  const t0 = biteTable('open', 'bait', 40, { x: Lx, z: Lz, hour: 23 });
  const lv = []; for (let k = 0; k < 8; k++) { tw.advance(20); lv.push([+NF.level.bait.toFixed(2), +NF.level.pred.toFixed(2)]); }
  const t1 = biteTable('open', 'bait', 40, { x: NF.debug.L.px, z: NF.debug.L.pz, hour: 23 });   // (the boat swings at anchor: the pool moves with her)
  const tFar = biteTable('open', 'bait', 40, { x: NF.debug.L.px + 300, z: NF.debug.L.pz, hour: 23 });
  return { prompt, hung, lamp, lv, p0: sumP(t0), p1: sumP(t1), pFar: sumP(tFar), anchor: B.anchorState, still: NF.hung, hint: NF.hint || '' };
});
ok('lamp: at anchor after dark E offers to hang it, and hangs it', L1.prompt === 'E hang the lamp over the side' && L1.hung && L1.lamp === 'oil', JSON.stringify(L1));
ok('lamp: bait gathers first, the predators after, both up to full', L1.lv[0][0] > 0 && L1.lv[0][1] === 0 && L1.lv.at(-1)[0] === 1 && L1.lv.at(-1)[1] > 0.9, JSON.stringify(L1.lv));
ok('lamp: under a working light the predators are a much larger share of the bites', L1.p1 > L1.p0 * 1.4 && Math.abs(L1.pFar - L1.p0) < 1e-9 && L1.still, `${L1.p0.toFixed(3)} -> ${L1.p1.toFixed(3)} (300 m off: ${L1.pFar.toFixed(3)})`);
await shot('lamp-at-anchor', (tw) => { const B = tw.boat, c = tw.camera; c.position.set(B.position.x + 9, 4.5, B.position.z - 7); c.lookAt(tw.nightfish.debug.L.px, 0, tw.nightfish.debug.L.pz); c.updateMatrixWorld(); });
const L2 = await ev(async () => {
  const tw = window.__tw, NF = tw.nightfish, st = tw.state, { LAMP } = await import('/nets.js');
  st.g.money = 2000; const html = tw.town && tw.town.shopHtml ? '' : NF.shopHtml();
  const r = NF.buy('storm'); NF.debug.sync(); await new Promise((res) => setTimeout(res, 50));
  const out = { html: html.includes('Storm lantern'), ok: r.ok, lamp: NF.lamp, r: LAMP.r, money: st.g.money };
  tw.boat.setAnchor(false); for (let k = 0; k < 40 && tw.boat.anchorState !== 'up'; k++) tw.advance(0.5);
  tw.boat.speed = 2.5; tw.advance(2); out.after = NF.hung; tw.boat.speed = 0;
  return out;
});
ok('lamp: the storm lantern bought, the dip net\'s pool widens to it', L2.ok && L2.lamp === 'storm' && L2.r === 4.3 && L2.money === 2000 - 260, JSON.stringify(L2));
ok('lamp: getting under way takes it in', L2.after === false);

// ============================================================ 2. the marks
await ev(() => { const tw = window.__tw; tw.nightfish.debug.dbg.night = null; });
const M1 = await ev(async () => {
  const tw = window.__tw, CD = tw.cliffdive, W = tw.world, G = W.groundAt, mod = await import('/cliffdive.js');
  CD.debug.dbg.tide = 0; CD.debug.dbg.wind = 2; CD.debug.dbg.wave = 0.2; CD.debug.dbg.rain = 0;
  const res = [];
  for (const M of CD.marks) {
    const s = M.s, k = M.dk, T = mod.flightTime(s.h), r = { id: s.id };
    // the deck stands on its point of real ground (cliff top or shore) and reaches out at most a little
    r.top = +G(s.x, s.z).toFixed(1); r.o = s.o; r.back = +G(k.bx, k.bz).toFixed(1);
    // the fall is clear of the ground all the way down
    let clear = 9; for (let t = 0.02; t < T; t += 0.02) { const x = k.fx + k.dx * 2.4 * t, z = k.fz + k.dz * 2.4 * t, y = s.h + 1.2 * t - 9.81 * t * t / 2; if (y > 0.3) clear = Math.min(clear, y - G(x, z)); }
    r.clear = +clear.toFixed(2);
    r.h = s.h; const c = CD.conditions(M); r.depth = +c.depth.toFixed(1); r.need = mod.needDepth(s.h);
    // the foot of the steps is on dry ground
    r.foot = +G(s.foot.x, s.foot.z).toFixed(1); r.footW = W.walkHeight(s.foot.x, s.foot.z);
    res.push(r);
  }
  return res;
});
const s0 = (r) => r.h;
for (const r of M1) ok(`mark ${r.id}: the deck clear of the ground behind it, a clear fall, deep water below, a dry foot`, r.clear > 0.8 && r.depth >= r.need && r.foot > 0.2 && r.back < s0(r) - 0.3, JSON.stringify(r));

async function dive(id, style, hold) {
  return ev(async ([id, style, hold]) => {
    const tw = window.__tw, CD = tw.cliffdive, P = tw.player, M = CD.marks.find((q) => q.s.id === id);
    P.setMode('walk', { x: M.s.foot.x, z: M.s.foot.z }); tw.advance(0.4);
    P.prompt = ''; P.onNear(); const up = P.prompt; P.onInteract(tw.clock.t); tw.advance(0.3);
    const onDeck = Math.abs(P.position.y - M.s.h) < 0.3, atUp = [+P.position.x.toFixed(1), +P.position.y.toFixed(1), +P.position.z.toFixed(1), P.mode];
    // walk to the front edge
    const k = M.dk; P.setMode('walk', { x: k.fx - k.dx * 0.5, y: M.s.h, z: k.fz - k.dz * 0.5, facing: M.s.a }); tw.advance(0.2);
    P.prompt = ''; P.onNear(); const edge = P.prompt; P.onInteract(tw.clock.t); const picker = CD.picking && !!document.querySelector('.twcd');
    const money = tw.state.g.money;
    CD.debug.dbg.keys = { space: hold > 0 }; CD.debug.startDive(id, style);
    const flying = CD.flying; let t = 0, maxY = -99;
    while (CD.flying && t < 8) { tw.advance(1 / 60, 1 / 60); t += 1 / 60; if (t >= hold) CD.debug.dbg.keys.space = false; maxY = Math.max(maxY, P.position.y); }
    CD.debug.dbg.keys = null;
    return { up, onDeck, atUp, edge, picker, flying, t: +t.toFixed(2), mode: P.mode, last: CD.last, card: document.querySelector('.twcd-score')?.textContent || '', paid: tw.state.g.money - money, y: +P.position.y.toFixed(2) };
  }, [id, style, hold]);
}
const best = await ev(() => window.__tw.cliffdive.data().done.length);
const D1 = await dive('ladder', 'pencil', 99);
ok('ladder: E at the foot climbs to the deck; E at the front opens the dive card', D1.up === 'E climb the steps to The Ladder' && D1.onDeck && /^E dive from The Ladder/.test(D1.edge) && D1.picker, JSON.stringify(D1));
ok('ladder: a pencil held straight goes in clean; you come up swimming, scored and paid', D1.flying && D1.mode === 'swim' && D1.last && D1.last.entry === 'clean' && /points/.test(D1.card) && D1.paid === 25, JSON.stringify(D1));
await ev(() => { const tw = window.__tw, CD = tw.cliffdive, P = tw.player, M = CD.marks.find((q) => q.s.id === 'ladder'), k = M.dk; document.querySelector('.twcd-score')?.remove();
  P.setMode('walk', { x: k.fx - k.dx * 0.5, y: M.s.h, z: k.fz - k.dz * 0.5, facing: M.s.a }); tw.advance(0.3); CD.debug.openPicker('ladder'); });
await shot('dive-card', (tw) => { const P = tw.player.position, c = tw.camera, M = tw.cliffdive.marks.find((q) => q.s.id === 'ladder'), k = M.dk; c.position.set(P.x - k.dx * 6 + k.dz * 4, P.y + 3, P.z - k.dz * 6 - k.dx * 4); c.lookAt(P.x + k.dx * 4, P.y - 2, P.z + k.dz * 4); c.updateMatrixWorld(); });
await ev(() => { window.__tw.cliffdive.debug.closePicker(); });
for (const id of ['chalk', 'bowl', 'black', 'root', 'notch', 'lee', 'long']) {
  const r = await dive(id, 'pencil', 99);
  ok(`${id}: a pencil from the deck lands in the water, clean`, r.onDeck && r.mode === 'swim' && r.last?.entry === 'clean', JSON.stringify({ up: r.up, onDeck: r.onDeck, atUp: r.atUp, mode: r.mode, last: r.last, t: r.t }));
}
const all = await ev(() => window.__tw.cliffdive.data());
ok('all eight marks done: Demelza pays the all-marks purse', all.done.length === 8 && all.all === true, JSON.stringify(all));
// a tuck from Chalk Lip opened in time, and one held to the water
let T1 = null;
for (let hold = 0.40; hold <= 0.80; hold += 0.02) { T1 = await dive('chalk', 'tuck', hold); T1.hold = +hold.toFixed(2); if (T1.last?.entry === 'clean') break; }
ok('chalk: a tuck with one turn, opened at the right moment, is a clean entry', T1.last?.entry === 'clean' && T1.last.turns === 1, JSON.stringify({ hold: T1.hold, last: T1.last }));
const T2 = await dive('chalk', 'tuck', 99);
ok('chalk: a tuck held to the water is not clean', T2.last?.entry !== 'clean', JSON.stringify(T2.last));
// a mid-air picture
await ev(() => { const tw = window.__tw, CD = tw.cliffdive, M = CD.marks.find((q) => q.s.id === 'chalk'); document.querySelector('.twcd-score')?.remove(); CD.debug.dbg.keys = { space: true }; CD.debug.startDive('chalk', 'tuck'); for (let k = 0; k < 40; k++) tw.advance(1 / 60, 1 / 60); });
await shot('dive-in-air', (tw) => { const P = tw.player.position, c = tw.camera, M = tw.cliffdive.marks.find((q) => q.s.id === 'chalk'); c.position.set(P.x + M.dk.dz * 9, P.y + 1, P.z - M.dk.dx * 9); c.lookAt(P.x, P.y, P.z); c.updateMatrixWorld(); });
await ev(() => { const tw = window.__tw; for (let k = 0; k < 300 && tw.cliffdive.flying; k++) tw.advance(1 / 60, 1 / 60); tw.cliffdive.debug.dbg.keys = null; });
const C1 = await ev(() => {
  const tw = window.__tw, CD = tw.cliffdive, P = tw.player, M = CD.marks.find((q) => q.s.id === 'black');
  CD.debug.dbg.wind = 16; CD.debug.climbTo('black', true); const said = [];
  const k = M.dk; P.setMode('walk', { x: k.fx - k.dx * 0.5, y: M.s.h, z: k.fz - k.dz * 0.5 }); tw.advance(0.2); P.prompt = ''; P.onNear(); P.onInteract(tw.clock.t);
  const r = { picking: CD.picking, closed: CD.spots.find((q) => q.id === 'black').closed };
  CD.debug.dbg.wind = 2; return r;
});
ok('a mark closed by the wind says so and opens no dive card', !C1.picking && C1.closed === 'wind', JSON.stringify(C1));

// ============================================================ 3. the nests
// (by day: a fresh page at ten in the morning)
errors.push(...h.errors); await h.close();
h = await open('index.html', 'play=1&hour=10', { width: 1280, height: 720 }); ev = h.ev;
await ev(() => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.advance(1); });
// Timing flake (Phase 8, contests): the birds decide to fly with Math.random, so a run could differ from the last by luck. From here the
// page's Math.random is a seeded generator: the same steps give the same birds, on a busy or an idle machine.
const seedRandom = (seed) => ev((s0) => { let s = s0 >>> 0; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }, seed);
await seedRandom(20261209);
const N1 = await ev(() => { const tw = window.__tw; tw.player.setMode('helm'); return Object.keys(tw.nests.live); });
const nestRes = [];
for (const S of (await ev(async () => (await import('/nestclimb.js')).NESTS.sites.map((s) => ({ id: s.id, isle: s.isle }))))) {
  await goIsland(h, S.isle, 120);
  const r = await ev(([id]) => {
    const tw = window.__tw, NC = tw.nests, P = tw.player, Sx = NC.sites.find((q) => q.id === id), L = NC.live[id];
    if (!L || !L.agent) return { id, err: 'no bird at the nest', live: Object.keys(NC.live) };
    const rest = L.agent.P.restless; L.agent.P.restless = 0;
    for (let k = 0; k < 20; k++) tw.advance(0.5);
    const atNest0 = L.agent.perch === L.nest && L.agent.st === 'idle';
    // stand at the viewing place: the bird stays
    P.setMode('walk', { x: Sx.view.x, z: Sx.view.z }); for (let k = 0; k < 10; k++) tw.advance(0.3);
    const stays = L.agent.perch === L.nest && L.agent.st === 'idle';
    // walk into the boundary, towards the nest: it flushes
    const dx = Sx.nest.x - Sx.view.x, dz = Sx.nest.z - Sx.view.z, d = Math.hypot(dx, dz);
    P.setMode('walk', { x: Sx.nest.x - dx / d * 3, z: Sx.nest.z - dz / d * 3 }); let flushed = false;
    for (let k = 0; k < 10; k++) { tw.advance(0.3); if (L.agent.st !== 'idle' || L.agent.perch !== L.nest) flushed = true; }
    L.agent.P.restless = rest;
    P.setMode('walk', { x: Sx.view.x, z: Sx.view.z }); for (let k = 0; k < 60; k++) tw.advance(1);
    return { id, atNest0, stays, flushed, st: L.agent.st };
  }, [S.id]);
  nestRes.push(r);
  ok(`nest ${S.id}: the bird sits on its nest, stays for you at the viewing place and flushes when you walk in`, !r.err && r.atNest0 && r.stays && r.flushed, JSON.stringify(r));
}
// a real picture at the osprey nest: from the bench, then from inside the boundary
await goIsland(h, 'home', 120);
const P1 = await ev(async () => {
  const tw = window.__tw, NC = tw.nests, P = tw.player, W = tw.wildlife, S = NC.sites.find((q) => q.id === 'osprey'), L = NC.live.osprey;
  for (let k = 0; k < 120 && !(L.agent.perch === L.nest && L.agent.st === 'idle'); k++) tw.advance(1);
  W.data().cam = 1;
  const shootFrom = (x, z) => {
    P.setMode('walk', { x, z }); tw.advance(0.3);
    W.camera.open(); W.camera.zoom = 4; tw.advance(0.3);
    const c = tw.camera, a = L.agent; c.position.set(x, P.position.y + 1.6, z); c.lookAt(a.x, a.y + 0.3, a.z); c.updateMatrixWorld();
    const r = W.camera.shoot(); W.camera.close(); tw.advance(0.5); return r;
  };
  const m0 = tw.state.g.money;
  const a = shootFrom(S.view.x, S.view.z), ja = NC.last && { ...NC.last };
  const m1 = tw.state.g.money;
  for (let k = 0; k < 120 && !(L.agent.perch === L.nest && L.agent.st === 'idle'); k++) tw.advance(1);
  const dx = S.nest.x - S.view.x, dz = S.nest.z - S.view.z, d = Math.hypot(dx, dz);
  const b = shootFrom(S.nest.x - dx / d * 6, S.nest.z - dz / d * 6), jb = NC.last && { ...NC.last };
  return { a: a && { key: a.key, stars: a.score?.stars }, ja, paid: m1 - m0, b: b && { key: b.key, stars: b.score?.stars, words: b.score?.words }, jb, data: NC.data() };
});
ok('nest picture from the bench: judged from the viewing place, the bird at its nest, Dr Quayle pays', P1.ja && P1.ja.site === 'osprey' && P1.ja.where === 'view' && P1.ja.atNest && P1.paid > 0, JSON.stringify(P1));
ok('nest picture from inside the boundary: judged too close, two stars off, a disturbance counted', P1.jb && P1.jb.where === 'close' && P1.jb.after <= Math.max(1, P1.jb.before - 2) && P1.data.disturbed >= 1, JSON.stringify(P1.jb));
const F1 = await ev(() => {
  const tw = window.__tw, NC = tw.nests, P = tw.player, S = NC.sites.find((q) => q.id === 'osprey'), n0 = (tw.state.g.bag || []).length;
  P.setMode('walk', { x: S.feather.x, z: S.feather.z }); tw.advance(0.3); P.prompt = ''; P.onNear(); const pr = P.prompt; P.onInteract(tw.clock.t);
  P.setMode('walk', { x: S.nest.x + 0.5, z: S.nest.z }); tw.advance(0.3); P.prompt = ''; P.onNear(); const atNest = P.prompt;
  return { pr, feathers: NC.data().feathers, atNest };
});
ok('the moulted feather: E picks it up; at the nest nothing can be taken', F1.pr === 'E pick up the moulted feather' && F1.feathers.includes('osprey') && !/egg|chick|take/i.test(F1.atNest), JSON.stringify(F1));
await shot('nest-osprey', (tw) => { const S = tw.nests.sites.find((q) => q.id === 'osprey'), c = tw.camera, L = tw.nests.live.osprey; tw.player.setMode('walk', { x: S.view.x, z: S.view.z }); c.position.set(S.view.x, tw.player.position.y + 4, S.view.z); c.lookAt(L.agent.x, L.agent.y, L.agent.z); c.updateMatrixWorld(); });

errors.push(...h.errors);
ok('no console errors', errors.length === 0, errors.slice(0, 5).join(' | '));
console.log(fails ? `${fails} FAILED` : 'All passed.');
await h.close();
process.exit(fails ? 1 : 0);

// Free look (camera.js UP_MIN): at the helm, on foot ashore, on deck and swimming at the surface the view tilts up to about
// 64 degrees above the horizon. The camera stays above the sea, the ground and the deck, is never "under water" (no underwater
// fog or tint), and rides a storm swell without jumps. Framing: from pitch 0 down to -0.6 rad (UP_FRAME) the subject stays in
// the frame (its point projects at NDC y -0.85 to +0.3: the deck's centre at the helm, the head on deck, ashore and swimming),
// by day and in a storm swell. Screenshots at the old lowest pitch and at the new one, by day and
// on an aurora night, go to p4shots/freelook/. One headless browser, a few minutes on software GL, run alone:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/cam/freelook.mjs [--no-shots] [--frame-only]
import { mkdirSync } from 'fs';
import { open, ROOT } from '../dive/harness.mjs';

const SHOTS = !process.argv.includes('--no-shots'), FRAME_ONLY = process.argv.includes('--frame-only');   // --frame-only: only the framing checks
const OUT = ROOT + 'p4shots/freelook/'; mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const f2 = (x) => (+x).toFixed(2);
const h = await open('index.html', 'play=1', { width: 960, height: 540 });
const ev = h.ev;
const shot = async (name) => { if (!SHOTS) return; await ev(() => { __tw.noRender = false; }); await ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: OUT + name + '.png' }); await ev(() => { __tw.noRender = true; }); console.log('  shot', OUT + name + '.png'); };
await ev(() => { __tw.freeze = true; __tw.noRender = true; __tw.cam.debug.forceCapture(true); });

// limits: the lowest pitch the mouse reaches on foot and at the helm (dragging far up), and that the top is unchanged
const lim = await ev(() => {
  const tw = __tw, c = tw.cam, o = {};
  tw.player.setMode('walk', { x: tw.world.dock.x, z: tw.world.dock.zroot - 2 }); c.reset(0, 0.3); c.settle(); tw.advance(0.2);
  for (let i = 0; i < 40; i++) c.look(0, -150); tw.advance(0.1); o.footMin = c.pitch;
  for (let i = 0; i < 40; i++) c.look(0, 150); tw.advance(0.1); o.footMax = c.pitch;
  c.reset(0, 0.3);
  return o;
});
ok('on foot: the mouse tilts the view up to about 64 degrees', Math.abs(lim.footMin + 1.12) < 1e-6, `lowest pitch ${f2(lim.footMin)} rad`);
ok('on foot: the highest pitch is unchanged', Math.abs(lim.footMax - 1.4) < 1e-6, `highest ${f2(lim.footMax)} rad`);

// one scene: put the player there, tilt the view, step, and measure the lens against the sea, the ground and the deck
const setScene = (o) => ev((o) => {
  const tw = __tw, c = tw.cam, b = tw.boat;
  tw.state.g.time = o.hour / 24 * 1200;
  tw.weather.force(o.wx, { instant: true });
  if (o.mode === 'helm' || o.mode === 'crew') {
    if (tw.player.mode !== 'helm') tw.player.setMode('helm');
    b.position.set(o.x, 0, o.z); b.heading = o.h; b.speed = 0;
    c.reset(o.h); c.settle(); tw.advance(1);
    if (o.mode === 'crew') { tw.pressed.add('KeyE'); tw.advance(0.6); c.reset(o.h); }
  } else {
    __twTeleport(o.x, o.z, o.mode, null, o.h, 0.3); tw.advance(0.5);
  }
  return tw.player.mode;
}, o);
const tilt = (pitch) => ev((pitch) => {
  const tw = __tw, c = tw.cam;
  if (tw.player.mode === 'helm') { c.reset(tw.boat.heading); c.turn(0, pitch == null ? -9 : pitch - 0.185); }
  else c.reset(null, pitch == null ? -9 : pitch);
}, pitch);
const measure = (secs, hold = false) => ev(([secs, hold]) => {
  const tw = __tw, cp = tw.camera.position, d = new cp.constructor();
  let minSea = 1e9, minGround = 1e9, minDeck = 1e9, under = 0, maxStep = 0, py = null, n = 0, elev = 0, ndcLo = 9, ndcHi = -9;
  const head = tw.player.model && tw.player.model.getObjectByName('head'), q = new cp.constructor();
  for (let i = 0; i < Math.max(1, Math.round(secs * 30)); i++) {
    if (hold) tw.cam.turn(0, 0);   // still looking about (at the helm the view drifts back behind her when you stop)
    tw.advance(1 / 30); n++;
    const sea = tw.ocean.heightAt(cp.x, cp.z, tw.clock.t);
    minSea = Math.min(minSea, cp.y - sea); minGround = Math.min(minGround, cp.y - tw.world.groundAt(cp.x, cp.z));
    if (tw.player.mode === 'crew' || tw.player.mode === 'walk') minDeck = Math.min(minDeck, cp.y - tw.player.position.y);
    if (tw.cam.under || tw.dive.under) under++;
    if (py != null) maxStep = Math.max(maxStep, Math.abs(cp.y - py)); py = cp.y;
    if (i >= 15) {   // the subject on screen (after the first half second, while the view eases)
      if (tw.player.mode === 'helm') q.copy(tw.boat.position).setY(tw.boat.position.y + 1); else head.getWorldPosition(q);
      tw.camera.updateMatrixWorld(); q.project(tw.camera); ndcLo = Math.min(ndcLo, q.y); ndcHi = Math.max(ndcHi, q.y);
    }
  }
  tw.camera.getWorldDirection(d); elev = Math.asin(d.y) * 180 / Math.PI;
  return { mode: tw.player.mode, pitch: tw.cam.pitch, elev, minSea, minGround, minDeck, underFrames: under, frames: n, maxStepY: maxStep, dist: tw.cam.distance, uw: tw.dive.under, ndcLo, ndcHi };
}, [secs, hold]);
const show = (r) => `mode ${r.mode}, pitch ${f2(r.pitch)}, view ${f2(r.elev)} deg, subject at NDC y ${f2(r.ndcLo)}..${f2(r.ndcHi)}, lens over sea ${f2(r.minSea)} m, over ground ${f2(r.minGround)} m${r.minDeck < 1e8 ? `, over feet ${f2(r.minDeck)} m` : ''}, under ${r.underFrames}/${r.frames}, boom ${f2(r.dist)} m, max dy/frame ${f2(r.maxStepY)} m`;

// open sea north of home (the aurora test's spot), the dock for a walk ashore
const dock = await ev(() => ({ x: __tw.world.dock.x, z: __tw.world.dock.zroot - 2 }));
const SCENES = [
  { name: 'helm', mode: 'helm', x: -300, z: 2300, h: Math.PI, old: 0.08 },
  { name: 'deck', mode: 'crew', x: -300, z: 2300, h: Math.PI, old: 0.06 },
  { name: 'swim', mode: 'swim', x: -300, z: 2300, h: Math.PI, old: 0.06 },
  { name: 'ashore', mode: 'walk', x: dock.x, z: dock.z, h: Math.PI, old: 0.06 },
];
for (const [sky, hour] of FRAME_ONLY ? [] : [['day', 12.5], ['aurora', 23.2]]) {
  await ev((k) => __tw.events.forceSky(k === 'aurora' ? 'aurora' : null), sky);
  for (const s of SCENES) {
    const m = await setScene({ ...s, hour, wx: 'calm' });
    await tilt(s.old); await measure(1); await shot(`${s.name}-${sky}-old-lowest`);
    await tilt(-0.52); let r = await measure(2, true); await shot(`${s.name}-${sky}-up30`);
    ok(`${s.name} (${sky}): pitch -0.52, the subject in the frame, lens above the water and not under it`, m === r.mode && r.ndcLo >= -0.85 && r.ndcHi <= 0.3 && r.elev > -5 && r.minSea > 0.25 && r.underFrames === 0 && r.minGround > 0.2 && (r.minDeck > 0.25 || r.minDeck > 1e8), show(r));
    await tilt(null); r = await measure(2, true); await shot(`${s.name}-${sky}-new-lowest`);
    ok(`${s.name} (${sky}): looks up steeply, lens above the water and not under it`, m === r.mode && r.elev > 60 && r.minSea > 0.25 && r.underFrames === 0 && r.minGround > 0.2 && (r.minDeck > 0.25 || r.minDeck > 1e8), show(r));
  }
}
await ev(() => __tw.events.forceSky(null));

// a storm swell, swimming and at the helm, at the new lowest pitch: never under, no jumps
for (const s of FRAME_ONLY ? [] : [SCENES[2], SCENES[0]]) {
  await setScene({ ...s, hour: 15, wx: 'storm' }); await ev(() => __tw.advance(6));
  await tilt(null); const r = await measure(10, true); await shot(`${s.name}-storm-new-lowest`);
  ok(`${s.name} in a storm swell: never under water, the lens follows the swell smoothly`, r.underFrames === 0 && r.minSea > 0.25 && r.maxStepY < 0.25 && r.elev > 60, show(r));
}

// framing: the subject stays in the frame from level down to -0.6 rad, by day and in a storm swell
for (const wx of ['calm', 'storm']) {
  for (const s of SCENES) {
    await setScene({ ...s, hour: 12.5, wx }); if (wx === 'storm') await ev(() => __tw.advance(4));
    for (const pitch of [0, -0.3, -0.6]) {
      await tilt(pitch); const r = await measure(1.5, true);
      ok(`${s.name} (${wx}) at pitch ${pitch}: the subject stays in the frame`, r.ndcLo >= -0.85 && r.ndcHi <= 0.3 && r.underFrames === 0, show(r));
    }
  }
}
await ev(() => __tw.weather.force(null));
console.log('console errors:', h.errors.length); for (const e of h.errors.slice(0, 10)) console.log('  ' + e);
ok('no console errors', h.errors.length === 0);
await h.browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

// Free look (camera.js UP_MIN): at the helm, on foot ashore, on deck and swimming at the surface the view tilts up to about
// 64 degrees above the horizon. The camera stays above the sea, the ground and the deck, is never "under water" (no underwater
// fog or tint), and rides a storm swell without jumps. Framing: from pitch 0 down to -0.6 rad (UP_FRAME) the subject stays in
// the frame (its point projects at NDC y -0.85 to +0.3: the deck's centre at the helm, the head on deck, ashore and swimming),
// by day and in a storm swell. Screenshots at the old lowest pitch and at the new one, by day and
// on an aurora night, go to p4shots/freelook/. One headless browser, a few minutes on software GL, run alone:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/cam/freelook.mjs [--no-shots] [--frame-only] [--deck-only] [--ref=<commit>]
// Aboard (the deck clearance, camera.js inDeck): on the sloop, the cutter and the three-master, standing round her deckhouse and
// at her stern, the view at the lowest pitch turned a full circle: the lens is never inside a deck box (ship.js deck.boxes: her
// houses and masts) nor outside her rail below its top. In the same page, two fresh cameras, one from this camera.js and one from
// camera.js at --ref (default d029604, before the clearance), are driven with the same input: the default views (helm, deck,
// ashore, swimming, diving; and the helm, ashore and swimming looking up) give bit-identical camera poses and equal rendered
// hashes; aboard at the lowest pitch the old one does end inside a deck box or outside the rail (the check has teeth).
// --deck-only: only those two.
import { mkdirSync } from 'fs';
import { execFileSync } from 'child_process';
import { open, ROOT } from '../dive/harness.mjs';

const SHOTS = !process.argv.includes('--no-shots'), FRAME_ONLY = process.argv.includes('--frame-only');   // --frame-only: only the framing checks
const DECK_ONLY = process.argv.includes('--deck-only'), REF = (process.argv.find((a) => a.startsWith('--ref=')) || '--ref=d029604').slice(6);
const OUT = ROOT + 'p4shots/freelook/'; mkdirSync(OUT, { recursive: true });
let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const f2 = (x) => (+x).toFixed(2);
const refSrc = execFileSync('git', ['show', `${REF}:camera.js`], { cwd: ROOT, encoding: 'utf8' });   // served at /camera-ref.js: its imports resolve to this page's modules
const h = await open('index.html', 'play=1', { width: 960, height: 540, override: { 'camera-ref.js': refSrc } });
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
for (const [sky, hour] of FRAME_ONLY || DECK_ONLY ? [] : [['day', 12.5], ['aurora', 23.2]]) {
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
for (const s of FRAME_ONLY || DECK_ONLY ? [] : [SCENES[2], SCENES[0]]) {
  await setScene({ ...s, hour: 15, wx: 'storm' }); await ev(() => __tw.advance(6));
  await tilt(null); const r = await measure(10, true); await shot(`${s.name}-storm-new-lowest`);
  ok(`${s.name} in a storm swell: never under water, the lens follows the swell smoothly`, r.underFrames === 0 && r.minSea > 0.25 && r.maxStepY < 0.25 && r.elev > 60, show(r));
}

// framing: the subject stays in the frame from level down to -0.6 rad, by day and in a storm swell
for (const wx of DECK_ONLY ? [] : ['calm', 'storm']) {
  for (const s of SCENES) {
    await setScene({ ...s, hour: 12.5, wx }); if (wx === 'storm') await ev(() => __tw.advance(4));
    for (const pitch of [0, -0.3, -0.6]) {
      await tilt(pitch); const r = await measure(1.5, true);
      ok(`${s.name} (${wx}) at pitch ${pitch}: the subject stays in the frame`, r.ndcLo >= -0.85 && r.ndcHi <= 0.3 && r.underFrames === 0, show(r));
    }
  }
}
await ev(() => __tw.weather.force(null));

// ---- aboard: the deck clearance, and the default views against camera.js at REF, in this one page ----
// Two fresh cameras made now (so they share every bit of history): `cur` from this camera.js, `ref` from REF's. Each frame both
// update before the game's own (the boat they see has no viewFade, so they leave her alone); every input the test gives the
// game's camera is given to both. diff(): the largest difference of their poses since the last call (0 = bit-identical).
await ev(async () => {
  const tw = __tw, { createCamera } = await import('/camera.js'), R = await import('/camera-ref.js');
  const mk = (f) => { const b = Object.create(tw.boat); b.viewFade = null; const c = tw.camera.clone(); return { c, cam: f({ camera: c, renderer: tw.renderer, player: tw.player, boat: b, ocean: tw.ocean, world: tw.world, state: tw.state }) }; };
  const cur = mk(createCamera), ref = mk(R.createCamera), G = tw.cam, both = [cur.cam, ref.cam];
  const real = G.update; let worst = 0;
  G.update = (dt) => {
    for (const k of ['boatScale', 'shipCam', 'solidAt', 'room', 'zoom', 'footZoom']) for (const x of both) x[k] = G[k];
    for (const x of both) x.update(dt);
    const a = cur.c, b = ref.c;
    worst = Math.max(worst, a.position.distanceTo(b.position), Math.abs(a.quaternion.x - b.quaternion.x), Math.abs(a.quaternion.y - b.quaternion.y), Math.abs(a.quaternion.z - b.quaternion.z), Math.abs(a.quaternion.w - b.quaternion.w), Math.abs(a.fov - b.fov), Math.abs(a.near - b.near));
    return real(dt);
  };
  for (const m of ['reset', 'turn', 'look', 'settle', 'addYaw']) { const f = G[m]; G[m] = (...a) => { for (const x of both) x[m](...a); return f(...a); }; }
  // a rendered hash of the scene through each of them (the same target, the same frame)
  const THREE = await import('three'), rt = new THREE.WebGLRenderTarget(240, 135), px = new Uint8Array(240 * 135 * 4);
  const hash = (c) => { c.updateMatrixWorld(); tw.renderer.setRenderTarget(rt); tw.renderer.render(tw.scene, c); tw.renderer.readRenderTargetPixels(rt, 0, 0, 240, 135, px); tw.renderer.setRenderTarget(null); let v = 2166136261; for (let i = 0; i < px.length; i++) v = Math.imul(v ^ px[i], 16777619); return (v >>> 0).toString(16); };
  // The first draw of a view after the test moves the player (the game itself does not draw here: noRender) links that place's
  // programs and uploads its geometry, and on software GL that first frame does not always come out as the next ones do, whatever
  // the camera. So the place is drawn once first through this file's camera (`first`: its hash, and what that draw linked and
  // uploaded), then each camera is hashed, and this file's again: the scene must be steady (a === again), the cameras equal (a === b).
  const info = () => { const i = tw.renderer.info; return [i.programs.length, i.memory.geometries, i.memory.textures]; };
  window.__pair = { cur, ref, diff() { const w = worst; worst = 0; return w; },
    hashes() { const i0 = info(), f = hash(cur.c), i1 = info(), a = hash(cur.c), b = hash(ref.c), again = hash(cur.c);
      return { a, b, again, first: { hash: f, programs: i1[0] - i0[0], geometries: i1[1] - i0[1], textures: i1[2] - i0[2] } }; } };
}).catch((e) => { throw new Error('could not load camera.js at ' + REF + ': ' + e.message); });

const deckBoat = (tier) => ev(async (tier) => {
  const tw = __tw, Y = await import('/shipyard.js');
  tw.state.g.yard = Y.cleanYard({ tier, owned: [0, 1, 2, 3, tier], up: {} }, true);
  tw.yard.preview(null); tw.advance(0.1);
  tw.state.g.time = 12.5 / 24 * 1200; tw.weather.force('calm', { instant: true }); tw.player.setMode('helm');
  tw.boat.position.set(-300, 0, 2300); tw.boat.heading = Math.PI; tw.boat.speed = 0; if (tw.boat.setAnchor) tw.boat.setAnchor(true); tw.advance(1);
  const { RIG } = await import('/ship.js'), G = RIG[tier], hs = G.houses[0], D = tw.boat.deckSolid;
  return { tier, shown: tw.yard.shown.tier | 0, houses: G.houses.length, spots: hs ? [[0, hs.z0 - 0.35, 'aft of her house'], [hs.w + 0.3, (hs.z0 + hs.z1) / 2, 'beside her house'], [0, hs.z1 + 0.5, 'forward of her house'], [0, D.zmin + 0.15, 'at her stern']] : [] };
}, tier);
// stand at (lx, lz), look up as far as it goes and turn a full circle (3 degrees a frame); every frame, where both lenses are
// against her deck boxes and rail in boat space, without the camera's margin ('box', 'rail' or '' when clear)
const sweep = (lx, lz) => ev(([lx, lz]) => {
  const tw = __tw, D = tw.boat.deckSolid, g = tw.boat.group, P = window.__pair;
  const tab = (Z, A, z) => { if (z <= Z[0]) return A[0]; for (let i = 1; i < Z.length; i++) if (z <= Z[i]) return A[i - 1] + (A[i] - A[i - 1]) * (z - Z[i - 1]) / (Z[i] - Z[i - 1]); return A[A.length - 1]; };
  const where = (p) => {
    const l = p.clone().sub(g.position).applyQuaternion(g.quaternion.clone().invert()), dy = tab(D.Z, D.Y, l.z);
    if (l.y < dy - 0.3) return '';
    for (const b of D.boxes) if (Math.abs(l.x) < b.x && l.z > b.z0 && l.z < b.z1 && l.y < (b.top ?? dy + 0.6)) return 'box';
    const R = D.rail, rz = R.map((r) => r[0]);
    if ((Math.abs(l.x) > tab(rz, R.map((r) => r[1]), l.z) || l.z < D.Z[0] || l.z > D.Z[D.Z.length - 1]) && l.y < tab(rz, R.map((r) => r[2]), l.z)) return 'rail';
    return '';
  };
  tw.crew.standAt(lx, lz); tw.advance(0.3);
  tw.cam.reset(tw.boat.heading, -9); tw.cam.settle(); tw.advance(0.2);
  const o = { mode: tw.player.mode, frames: 0, box: 0, rail: 0, refBox: 0, refRail: 0, minBoom: 99, pitch: tw.cam.pitch, worstAt: null };
  for (let i = 0; i < 120; i++) {
    tw.cam.turn(Math.PI / 60, 0); tw.advance(1 / 30); o.frames++;
    const a = where(tw.camera.position), b = where(P.ref.c.position);
    if (a) { o[a]++; if (!o.worstAt) o.worstAt = i; }
    if (b) o[b === 'box' ? 'refBox' : 'refRail']++;
    o.minBoom = Math.min(o.minBoom, tw.camera.position.distanceTo(tw.cam.debug.pivot));
  }
  return o;
}, [lx, lz]);
let refHits = 0;
for (const tier of [0, 1, 3]) {
  const B = await deckBoat(tier);
  ok(`tier ${tier}: the yard shows her, with a deckhouse`, B.shown === tier && B.houses > 0, JSON.stringify({ shown: B.shown, houses: B.houses }));
  for (const [lx, lz, name] of B.spots) {
    const r = await sweep(lx, lz);
    refHits += r.refBox + r.refRail;
    ok(`tier ${tier} on deck ${name}, lowest pitch, a full turn: the lens never inside a deck box or outside her rail below its top`, r.mode === 'crew' && r.box === 0 && r.rail === 0 && r.pitch < -1.1,
      `mode ${r.mode}, pitch ${f2(r.pitch)}, frames ${r.frames}, in a box ${r.box}, past the rail ${r.rail} (camera.js at ${REF}: ${r.refBox} and ${r.refRail}), nearest the look point ${f2(r.minBoom)} m`);
    if (SHOTS && tier === 1 && name === 'aft of her house') {   // before (REF's camera) and after (this one), the same frame
      for (const [pitch, tag] of [[-0.6, 'up35'], [-9, 'lowest']]) {   // facing aft: the boom swings forward over her house
        await ev((pitch) => { const tw = __tw; tw.cam.reset(tw.boat.heading + Math.PI, pitch); tw.advance(1); }, pitch);
        const pose = await ev(() => { const tw = __tw, c = tw.camera, r = window.__pair.ref.c; const s = { p: c.position.toArray(), q: c.quaternion.toArray() }; c.position.copy(r.position); c.quaternion.copy(r.quaternion); return s; });
        await shot(`deck-cutter-${tag}-before`);
        await ev((s) => { const c = __tw.camera; c.position.fromArray(s.p); c.quaternion.fromArray(s.q); }, pose);
        await shot(`deck-cutter-${tag}-after`);
      }
    }
  }
}
ok(`the deck check has teeth: camera.js at ${REF} put the lens in a deck box or past the rail in some of those frames`, refHits > 0, `${refHits} frames`);

// the default views: bit-identical to REF's camera, by pose every frame and by a rendered hash at the end
await deckBoat(0);
const VIEWS = [
  { name: 'helm sailing', mode: 'helm', pitch: undefined }, { name: 'helm looking up', mode: 'helm', pitch: -0.52 }, { name: 'helm lowest', mode: 'helm', pitch: null },
  { name: 'deck', mode: 'crew', pitch: 0.3 }, { name: 'deck level', mode: 'crew', pitch: 0 },
  { name: 'ashore', mode: 'walk', pitch: 0.3 }, { name: 'ashore looking up', mode: 'walk', pitch: -0.52 }, { name: 'ashore lowest', mode: 'walk', pitch: null },
  { name: 'swimming', mode: 'swim', pitch: 0.3 }, { name: 'swimming lowest', mode: 'swim', pitch: null }, { name: 'diving', mode: 'dive', pitch: 0.2 },
];
for (const v of VIEWS) {
  const r = await ev((v) => {
    const tw = __tw, c = tw.cam, b = tw.boat, P = window.__pair;
    if (v.mode === 'helm') { tw.player.setMode('helm'); b.position.set(-300, 0, 2300); b.heading = Math.PI; b.speed = 0; c.reset(b.heading); c.settle(); tw.advance(0.5); if (v.pitch !== undefined) c.turn(0, v.pitch == null ? -9 : v.pitch - 0.185); }
    else if (v.mode === 'crew') { tw.player.setMode('helm'); tw.advance(0.2); tw.crew.standAt(0, -1.6); tw.advance(0.3); c.reset(b.heading + 0.7, v.pitch); c.settle(); }
    else if (v.mode === 'walk') { __twTeleport(tw.world.dock.x, tw.world.dock.zroot - 2, 'walk', null, 0.4, v.pitch == null ? -9 : v.pitch); c.reset(0.4, v.pitch == null ? -9 : v.pitch); }
    else if (v.mode === 'swim') { __twTeleport(-280, 2300, 'swim', null, 0.4, v.pitch == null ? -9 : v.pitch); c.reset(0.4, v.pitch == null ? -9 : v.pitch); }
    else { __twTeleport(1830, -1160, 'dive', -4, 0.4, v.pitch); c.reset(0.4, v.pitch); c.settle(); }
    P.diff();
    for (let i = 0; i < 60; i++) { if (i % 3 === 0) c.turn(0.02, 0); tw.advance(1 / 30); }
    const d = P.diff(), H = P.hashes();
    return { mode: tw.player.mode, d, ...H };
  }, v);
  ok(`${v.name}: the same view as camera.js at ${REF} (pose every frame, rendered hash)`, r.d === 0 && r.a === r.b && r.a === r.again,
    `mode ${r.mode}, largest pose difference ${r.d}, hashes ${r.a} ${r.b} (again ${r.again}; the place's first draw ${r.first.hash}: +${r.first.programs} programs, +${r.first.geometries} geometries, +${r.first.textures} textures)`);
}

console.log('console errors:', h.errors.length); for (const e of h.errors.slice(0, 10)) console.log('  ' + e);
ok('no console errors', h.errors.length === 0);
await h.browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

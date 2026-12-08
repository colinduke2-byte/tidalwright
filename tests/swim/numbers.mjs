// Swim feel in numbers: speeds, accelerations, glide, turn rates, wave riding, camera steadiness, transitions, climbs.
// node tests/swim/numbers.mjs [label] [page]   -> prints the table and writes tests/swim/out/<label>.json
// Run it on the old code (label "before") and the new code (label "after"); node tests/swim/compare.mjs prints both side by side.
import { open, ROOT } from './harness.mjs';
import { writeFileSync, mkdirSync } from 'fs';
// label "before" serves the Demo 3 player.js, character.js and camera.js (kept in tests/swim/before/) in place of the current ones.
import { readFileSync } from 'fs';
const label = process.argv[2] || 'after', pageName = process.argv[3] || 'index.html';
const override = {};
if (label === 'before') for (const f of ['player.js', 'character.js', 'camera.js']) override[f] = readFileSync(ROOT + 'tests/swim/before/' + f);
const h = await open(pageName, 'play=1&hour=11&mute=1', { override });
await h.page.addScriptTag({ path: ROOT + 'tests/swim/lib.js' });
await h.ev(() => { __tw.noRender = true; __tw.freeze = true; });
const M = {};
const sect = async (name, fn) => { try { M[name] = await h.ev(fn); } catch (e) { M[name] = { error: String(e.message).split('\n')[0] }; } console.log(name, JSON.stringify(M[name])); };

// ---------- surface: speed, acceleration, glide ----------
await sect('surface', () => {
  const { place, keys, rec, step, mean, max, min, when, r, deep, H } = SW, D = deep(12), out = { spot: D };
  for (const [name, ks] of [['cruise', ['KeyW']], ['sprint', ['KeyW', 'ShiftLeft']]]) {
    place('swim', D.x, D.z, null, 0); step(60);
    keys(ks); const A = rec(6); const tail = A.slice(-180).map((s) => s.hs), top = mean(tail);
    // stroke rate: count the stroke clock over the last 3 s
    const hz = (A[A.length - 1].ph - A[A.length - 181].ph) / (2 * Math.PI) / 3;
    keys(); const p0 = SW.snap(), G = rec(8);
    const dist = (s) => Math.hypot(s.x - p0.x, s.z - p0.z), iStop = G.findIndex((s) => s.hs < 0.15);
    out[name] = { top: r(top, 2), surgeMin: r(min(tail), 2), surgeMax: r(max(tail), 2), v05: r(A[29].hs, 2), v10: r(A[59].hs, 2), t50: when(A, (s) => s.hs >= 0.5 * top), t90: when(A, (s) => s.hs >= 0.9 * top),
      strokeHz: r(hz, 2), mPerStroke: r(top / Math.max(0.01, hz), 2), glideHalf: when(G, (s) => s.hs < 0.5 * p0.hs), glideStop: when(G, (s) => s.hs < 0.15), glideDist: r(dist(G[iStop < 0 ? G.length - 1 : iStop]), 2),
      breathAfter: r(A[A.length - 1].breath, 2), stamina: __tw.player.stamina != null ? r(__tw.player.stamina, 2) : null, clip: A[A.length - 1].clip };
  }
  // slow: swimming backwards / sideways relative to the camera (S key), and the clip when barely moving
  place('swim', D.x, D.z, null, 0); step(60); keys(['KeyS']); const B = rec(4);
  out.back = { top: r(mean(B.slice(-120).map((s) => s.hs)), 2), yawEnd: r(B[B.length - 1].yaw, 2), clip: B[B.length - 1].clip };
  // sprint until winded, then how long until a sprint is possible again (W held throughout)
  place('swim', D.x, D.z, null, 0); step(60); keys(['KeyW', 'ShiftLeft']); const S1 = rec(40);
  const iW = S1.findIndex((s, i) => i > 120 && s.hs < 2.2), iR = S1.findIndex((s, i) => iW > 0 && i > iW + 30 && s.hs > 2.8);
  out.winded = { sprintFor: iW < 0 ? null : r(iW * H, 1), breathMin: r(min(S1.map((s) => s.breath)), 2), slowSpeed: iW < 0 ? null : r(mean(S1.slice(iW + 60, iW + 150).map((s) => s.hs)), 2), slowClip: iW < 0 ? null : S1[iW + 90].clip, backAfter: iR < 0 || iW < 0 ? null : r((iR - iW) * H, 1) };
  keys(); return out;
});

// ---------- surface: turning ----------
await sect('turn', () => {
  const { place, keys, rec, step, mean, max, min, when, r, deep, wrap, H } = SW, D = deep(12), out = {};
  for (const deg of [90, 180]) {
    place('swim', D.x, D.z, null, 0); keys(['KeyW']); step(300);
    const a = deg * Math.PI / 180; __tw.cam.turn(-a, 0);   // the view (and so W) now points `deg` to the left
    const p0 = SW.snap(), R = rec(5), tgt = wrap(__tw.cam.yaw);
    const yawErr = (s) => Math.abs(wrap(s.yaw - tgt)), velErr = (s) => Math.abs(wrap(Math.atan2(s.vx, s.vz) - tgt));
    let rate = 0, slip = 0; for (let i = 1; i < R.length; i++) { rate = Math.max(rate, Math.abs(wrap(R[i].yaw - R[i - 1].yaw)) / H); if (R[i].hs > 0.3) slip = Math.max(slip, Math.abs(wrap(Math.atan2(R[i].vx, R[i].vz) - R[i].yaw))); }
    // how far the swimmer was carried along the old heading (+z) while turning: the size of the arc
    out['t' + deg] = { yaw10: when(R, (s) => yawErr(s) < 0.175), vel10: when(R, (s) => velErr(s) < 0.175 && s.hs > 0.5), peakRate: r(rate, 2), slipDeg: r(slip * 57.3, 1), minSpeed: r(min(R.map((s) => s.hs)), 2), speed0: r(p0.hs, 2),
      carry: r(max(R.map((s) => s.z - p0.z)), 2), rollPeak: r(max(R.map((s) => Math.abs(s.roll))), 2), rollMean1s: r(mean(R.slice(0, 60).map((s) => s.roll)), 2) };
  }
  keys(); return out;
});

// ---------- wave riding and the surface camera, calm and rough ----------
const ride = (tag) => sect(tag, () => {
  const { place, keys, rec, step, mean, std, max, min, r, deep, H } = SW, D = deep(12), T = __tw, out = { wave: r(T.ocean.weather.wave, 2) };
  const dir = new (T.camera.position.constructor)(), ndc = new (T.camera.position.constructor)();
  for (const [name, ks, pitch] of [['idle', [], 0.3], ['swim', ['KeyW'], 0.3], ['swimLow', ['KeyW'], 0.07]]) {
    place('swim', D.x, D.z, null, 0, pitch); step(120); keys(ks); step(120);
    const cy = [], cp = [], py = [], roll = [];
    // the camera is sampled after each step (it is updated inside the step)
    const R2 = []; for (let i = 0; i < 720; i++) { T.advance(H, H); const s = SW.snap(); R2.push(s); T.camera.getWorldDirection(dir); cy.push(T.camera.position.y); cp.push(Math.asin(dir.y) * 57.3);
      ndc.copy(T.player.position); ndc.y += 0.2; ndc.project(T.camera); py.push(ndc.y); roll.push(T.camera.rotation.z * 57.3); }
    const err = R2.map((s) => s.y - (s.sea - 0.1)), seaR = R2.map((s) => s.sea);
    let dp = 0, dcy = 0, vacc = 0; for (let i = 1; i < cp.length; i++) { dp = Math.max(dp, Math.abs(cp[i] - cp[i - 1])); dcy = Math.max(dcy, Math.abs(cy[i] - cy[i - 1])); }
    for (let i = 2; i < R2.length; i++) vacc = Math.max(vacc, Math.abs(R2[i].y - 2 * R2[i - 1].y + R2[i - 2].y) / (H * H));
    out[name] = { seaRange: r(max(seaR) - min(seaR), 2), rideRms: r(std(err), 3), rideMax: r(max(err.map(Math.abs)), 3), under: r(mean(err.map((e) => (e < -0.25 ? 1 : 0))), 3), bodyAccMax: r(vacc, 1),
      camYstd: r(std(cy), 3), camYrange: r(max(cy) - min(cy), 2), camPitchStd: r(std(cp), 2), camPitchStep: r(dp, 3), camYstep: r(dcy, 4), playerNdcY: r(mean(py), 2), playerNdcYstd: r(std(py), 3), camPitch: r(mean(cp), 1), hs: r(mean(R2.map((s) => s.hs)), 2), modes: SW.modes(R2).map((m) => m[1]).join('>') };
  }
  keys(); return out;
});
await ride('ride_calm');

// ---------- walk -> wade -> swim and back, on the east beach of the home island ----------
await sect('wade', () => {
  const { place, keys, rec, step, mean, max, min, when, r, maxStep, modes, H } = SW, T = __tw, out = {};
  const hip = (s) => s.y + (s.mode === 'walk' ? s.pelvisY : s.pelvisY);   // world height of the pelvis joint: what the eye follows
  // in: from dry sand walking east into the sea
  place('walk', 46, 0, null, Math.PI / 2); step(30); keys(['KeyW']);
  let R = rec(16); const iS = R.findIndex((s) => s.mode === 'swim');
  const W = R.slice(Math.max(0, iS - 90), iS + 150);
  out.in = { modes: modes(R), flips: modes(R).length - 1, hipStep: r(maxStep(W, hip), 3), yStep: r(maxStep(W, (s) => s.y), 3), speedStep: r(maxStep(W, (s) => s.hs), 3), speedBefore: r(R[Math.max(0, iS - 2)].hs, 2), speedAfter05: r(R[Math.min(R.length - 1, iS + 30)].hs, 2),
    speedMin: r(min(W.map((s) => s.hs)), 2), gAtSwim: r(R[Math.max(0, iS)].g, 2), pitchStep: r(maxStep(W, (s) => s.pitch), 3) };
  // out: swimming west back to the beach, keep holding W until on dry sand
  place('swim', 86, 0, null, -Math.PI / 2); step(30); keys(['KeyW']);
  R = rec(22); const iW = R.findIndex((s) => s.mode === 'walk'), W2 = R.slice(Math.max(0, iW - 90), iW + 150);
  out.out = { modes: modes(R), flips: modes(R).length - 1, hipStep: r(maxStep(W2, hip), 3), yStep: r(maxStep(W2, (s) => s.y), 3), speedStep: r(maxStep(W2, (s) => s.hs), 3), speedBefore: r(R[Math.max(0, iW - 2)].hs, 2), speedAfter05: r(R[Math.min(R.length - 1, iW + 30)].hs, 2),
    speedMin: r(min(W2.map((s) => s.hs)), 2), dry: when(R, (s) => s.mode === 'walk' && s.y > 0.3), endX: r(R[R.length - 1].x, 1), endY: r(R[R.length - 1].y, 2), pitchStep: r(maxStep(W2, (s) => s.pitch), 3) };
  // standing still at the swim threshold in a swell must not flip between modes
  place('swim', 66.5, 0, null, Math.PI / 2); R = rec(8); out.edgeIdleFlips = modes(R).length - 1;
  keys(); return out;
});

// ---------- duck-dive and surfacing ----------
await sect('dive', () => {
  const { place, keys, rec, step, mean, max, min, when, r, maxStep, modes, deep, H } = SW, D = deep(12), T = __tw, out = {};
  // duck-dive from a cruise: W held, then C
  place('swim', D.x, D.z, null, 0); keys(['KeyW']); step(240); const hs0 = SW.snap().hs;
  keys(['KeyW', 'KeyC']); let R = rec(4);
  out.duck = { modes: modes(R), d1: when(R, (s) => s.sea - s.y > 1), d2: when(R, (s) => s.sea - s.y > 2), d3: when(R, (s) => s.sea - s.y > 3), vyStep: r(maxStep(R, (s) => s.vy), 3), hsMin: r(min(R.slice(0, 90).map((s) => s.hs)), 2), hs0: r(hs0, 2),
    pitch05: r(R[29].pitch, 2), pitch10: r(R[59].pitch, 2), pitchStep: r(maxStep(R, (s) => s.pitch), 3), vyMax: r(max(R.map((s) => -s.vy)), 2) };
  // duck-dive from rest (C only)
  place('swim', D.x, D.z, null, 0); step(120); keys(['KeyC']); R = rec(4);
  out.duckRest = { d1: when(R, (s) => s.sea - s.y > 1), d2: when(R, (s) => s.sea - s.y > 2), d3: when(R, (s) => s.sea - s.y > 3), vyStep: r(maxStep(R, (s) => s.vy), 3) };
  // a tap of C: where does it leave you?
  place('swim', D.x, D.z, null, 0); step(120); keys(['KeyC']); step(6); keys(); R = rec(5);
  out.duckTap = { depth2s: r(R[119].sea - R[119].y, 2), depth5s: r(R[R.length - 1].sea - R[R.length - 1].y, 2), mode5s: R[R.length - 1].mode, maxDepth: r(max(R.map((s) => s.sea - s.y)), 2) };
  // looking down and swimming forward from the surface (no C): does it take you under?
  place('swim', D.x, D.z, null, 0, 1.0); step(60); keys(['KeyW']); R = rec(4);
  out.lookDown = { modes: modes(R).map((m) => m[1]).join('>'), depthEnd: r(R[R.length - 1].sea - R[R.length - 1].y, 2) };
  // surfacing from 6 m with Space
  place('dive', D.x, D.z, -6, 0); step(30); T.player.breath = 0.5; keys(['Space']); R = rec(6);
  const iS = R.findIndex((s) => s.mode === 'swim'), A = R.slice(Math.max(0, iS));
  out.surface = { t: when(R, (s) => s.mode === 'swim'), vyAt: r(R[Math.max(0, iS - 1)].vy, 2), popMax: r(max(A.map((s) => s.y - (s.sea - 0.1))), 3), dipAfter: r(min(A.slice(20).map((s) => s.y - (s.sea - 0.1))), 3),
    settle: when(A, (s, i) => A.slice(i, i + 30).every((q) => Math.abs(q.y - (q.sea - 0.1)) < 0.06)), yStep: r(maxStep(R, (s) => s.y), 3), vyStep: r(maxStep(R, (s) => s.vy), 3), breathAtSurface: r(R[Math.max(0, iS)].breath, 2), breathFull: when(A, (s) => s.breath >= 0.999) };
  // idle float-up: letting go at 1.5 m
  place('dive', D.x, D.z, -1.5, 0); R = rec(8); out.floatUp = { t: when(R, (s) => s.mode === 'swim') };
  keys(); return out;
});

// ---------- underwater: kick, glide, stop, turn, buoyancy ----------
await sect('under', () => {
  const { place, keys, rec, step, mean, max, min, when, r, maxStep, deep, wrap, H } = SW, D = deep(16), T = __tw, out = { spot: D };
  for (const [name, ks] of [['cruise', ['KeyW']], ['sprint', ['KeyW', 'ShiftLeft']]]) {
    place('dive', D.x, D.z, -8, 0, 0.0); step(30);
    keys(ks); const A = rec(6), tail = A.slice(-180).map((s) => s.hs), top = mean(tail);
    const b0 = A[0].breath, b1 = A[A.length - 1].breath;
    keys(); const p0 = SW.snap(), G = rec(8), iStop = G.findIndex((s) => s.hs < 0.15);
    out[name] = { top: r(top, 2), surgeMin: r(min(tail), 2), surgeMax: r(max(tail), 2), v05: r(A[29].hs, 2), t50: when(A, (s) => s.hs >= 0.5 * top), t90: when(A, (s) => s.hs >= 0.9 * top), glideHalf: when(G, (s) => s.hs < 0.5 * p0.hs), glideStop: when(G, (s) => s.hs < 0.15),
      glideDist: r(Math.hypot(G[iStop < 0 ? G.length - 1 : iStop].x - p0.x, G[iStop < 0 ? G.length - 1 : iStop].z - p0.z), 2), breathPerSec: r((b0 - b1) / 6, 4), depthDrift: r(G[G.length - 1].y - p0.y, 2) };
  }
  // neutral buoyancy: hang at 8 m for 6 s
  place('dive', D.x, D.z, -8, 0, 0.0); let R = rec(6); out.hover = { drift: r(R[R.length - 1].y - R[0].y, 3), bob: r(max(R.map((s) => s.y)) - min(R.map((s) => s.y)), 3) };
  // vertical: C down, Space up; and W while looking 45 degrees down
  place('dive', D.x, D.z, -6, 0, 0.0); keys(['KeyC']); R = rec(3); out.down = { v: r(-mean(R.slice(-60).map((s) => s.vy)), 2), t90: when(R, (s) => -s.vy > 0.9 * 2.1) };
  keys(); R = rec(3); out.downStop = { tStop: when(R, (s) => Math.abs(s.vy) < 0.15), coast: r(R[0].y - R[R.length - 1].y, 2) };
  place('dive', D.x, D.z, -6, 0, 0.785); step(10); keys(['KeyW']); R = rec(4); const e = R[R.length - 1];
  out.lookDown45 = { hs: r(e.hs, 2), vy: r(e.vy, 2), angle: r(Math.atan2(-e.vy, e.hs) * 57.3, 1), speed: r(Math.hypot(e.hs, e.vy), 2) };
  // turn 90 degrees at a cruise
  place('dive', D.x, D.z, -8, 0, 0.0); keys(['KeyW']); step(240); T.cam.turn(-Math.PI / 2, 0); const p0 = SW.snap(); R = rec(4); const tgt = wrap(T.cam.yaw);
  out.turn90 = { yaw10: when(R, (s) => Math.abs(wrap(s.yaw - tgt)) < 0.175), vel10: when(R, (s) => Math.abs(wrap(Math.atan2(s.vx, s.vz) - tgt)) < 0.175 && s.hs > 0.5), minSpeed: r(min(R.map((s) => s.hs)), 2), carry: r(max(R.map((s) => s.z - p0.z)), 2), rollPeak: r(max(R.map((s) => Math.abs(s.roll))), 2) };
  keys(); return out;
});

// ---------- climbing the dock from every side ----------
await sect('dock', () => {
  const { place, keys, press, rec, step, max, when, r, maxStep, modes, H } = SW, T = __tw, w = T.world, segs = w.dockDeck.segments, deckY = w.dockDeck.y, out = { spots: [] };
  const a = segs[0], b = segs[1];
  const spots = [['walkway east', a.x1 + 1.2, -44, -Math.PI / 2], ['walkway west', a.x0 - 1.2, -44, Math.PI / 2], ['end', (b.x0 + b.x1) / 2, b.z0 - 1.2, 0], ['head east', b.x1 + 1.2, (b.z0 + b.z1) / 2, -Math.PI / 2],
    ['head west', b.x0 - 1.2, (b.z0 + b.z1) / 2, Math.PI / 2], ['corner', b.x1 + 0.9, b.z0 - 0.9, -0.78], ['head inner', (a.x1 + b.x1) / 2, b.z1 + 1.2, Math.PI]];
  let okN = 0;
  for (const [name, x, z, yaw] of spots) {
    place('swim', x, z, null, yaw); step(40); const prompt = T.player.prompt; press('KeyE'); const R = rec(4), e = R[R.length - 1];
    const ok = e.mode === 'walk' && Math.abs(e.y - deckY) < 0.05; if (ok) okN++;
    out.spots.push({ name, prompt, ok, t: when(R, (s) => s.mode === 'walk' && !s.transit), posStep: r(maxStep(R, (s) => s.x) + maxStep(R, (s) => s.z), 3), yStep: r(maxStep(R, (s) => s.y), 3), g: r(w.groundAt(x, z), 2) });
  }
  out.ok = okN + '/' + spots.length;
  // how far out the prompt appears, swimming straight at the east side of the walkway
  place('swim', a.x1 + 6, -44, null, -Math.PI / 2); keys(['KeyW']); const R = rec(6); const i = R.findIndex((s) => /dock/.test(s.prompt));
  out.promptAt = i < 0 ? null : r(R[i].x - a.x1, 2);
  // swimming into the dock: do you pass under it / through the piles, or stop at the edge?
  out.endX = r(R[R.length - 1].x - a.x1, 2);
  keys(); return out;
});

// ---------- boarding the boat from every side ----------
await sect('boat', () => {
  const { place, keys, press, rec, step, max, when, r, maxStep, deep, H } = SW, T = __tw, D = deep(12), b = T.boat, out = { spots: [] };
  let okN = 0;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    place('swim', D.x, D.z, null, 0);
    b.position.set(D.x + 30, 0, D.z); b.speed = 0; step(30);
    const hd = b.heading, fx = Math.sin(hd), fz = Math.cos(hd), la = Math.cos(a) * 5.1 + 0.2, lb = Math.sin(a) * 2.5;   // just outside the hull, all round
    const x = b.position.x + fx * la + fz * lb, z = b.position.z + fz * la - fx * lb;
    T.player.setMode('swim', { x, z, facing: Math.atan2(b.position.x - x, b.position.z - z) }); T.cam.reset(Math.atan2(b.position.x - x, b.position.z - z)); T.cam.settle();
    step(40); const prompt = T.player.prompt; press('KeyE'); const R = rec(5), e = R[R.length - 1];
    const ok = e.mode === 'helm' || e.mode === 'crew'; if (ok) okN++;
    out.spots.push({ deg: i * 45, prompt, ok, t: when(R, (s) => (s.mode === 'helm' || s.mode === 'crew') && !s.transit), posStep: r(maxStep(R.filter((s) => s.transit), (s) => s.x) + maxStep(R.filter((s) => s.transit), (s) => s.z), 3), yStep: r(maxStep(R.filter((s) => s.transit), (s) => s.y), 3) });
  }
  out.ok = okN + '/8';
  // overboard from the helm: E, time to be swimming, how deep the plunge goes, and whether you get control back quickly
  T.player.setMode('helm'); step(30); press('KeyE'); const R = rec(5), iS = R.findIndex((s) => s.mode === 'swim' && !s.transit);
  out.overboard = { t: when(R, (s) => s.mode === 'swim' && !s.transit), plunge: r(max(R.slice(Math.max(0, iS)).map((s) => s.sea - s.y)), 2), settle: when(R.slice(Math.max(0, iS)), (s, i, A) => A.slice(i, i + 30).every((q) => Math.abs(q.y - (q.sea - 0.1)) < 0.06)), yStep: r(maxStep(R, (s) => s.y), 3) };
  keys(); return out;
});

// ---------- jumping and running off the dock into the water ----------
await sect('jump', () => {
  const { place, keys, press, rec, step, max, min, when, r, maxStep, modes, H } = SW, T = __tw, w = T.world, b = w.dockDeck.segments[1], out = {};
  const rings = () => { let n = 0; T.scene.traverse((o) => { if (o.visible && o.geometry && o.geometry.type === 'RingGeometry' && o.material.opacity > 0.02) n++; }); return n; };
  for (const [name, ks, jump] of [['walkOff', ['KeyW'], false], ['runJump', ['KeyW', 'ShiftLeft'], true]]) {
    place('walk', (b.x0 + b.x1) / 2, b.z0 + 2.2, null, Math.PI); step(20); keys(ks);
    let ringMax = 0, jumped = false; const R = rec(5, () => { ringMax = Math.max(ringMax, rings()); if (jump && !jumped && T.player.position.z < b.z0 + 0.45) { press('Space'); jumped = true; } });
    const iAir = R.findIndex((s) => s.z < b.z0), iS = R.findIndex((s) => s.mode === 'swim' || s.mode === 'dive'), A = R.slice(Math.max(0, iS));
    out[name] = { modes: modes(R), fall: iS < 0 ? null : r((iS - iAir) * H, 2), entryVy: r(R[Math.max(0, iS - 1)].vy, 2), plunge: r(max(A.map((s) => s.sea - s.y)), 2), reach: r(b.z0 - R[Math.max(0, iS)].z, 2), rings: ringMax,
      settle: when(A, (s, i) => A.slice(i, i + 30).every((q) => Math.abs(q.y - (q.sea - 0.1)) < 0.06)), yStep: r(maxStep(R, (s) => s.y), 3), clipAir: iS > 2 ? R[iS - 2].clip : null, carry: r(R[Math.min(R.length - 1, Math.max(0, iS) + 30)].hs, 2) };
  }
  keys(); return out;
});

// ---------- rough water ----------
// (weather.js builds a storm sea over minutes; here the wave scale is pinned straight on the ocean)
await h.ev(() => { const o = __tw.ocean, set = o.setWeather; o.setWeather = (w) => set.call(o, { ...w, wave: 2.4, chop: 2 }); __tw.advance(1); });
await ride('ride_storm');

// ---------- other players: remote-players.js feeds the same animator only mode, speed, vy and yaw rate ----------
M.remote = await h.ev(async () => {
  const C = await import('./character.js'), rig = C.buildCharacter(), anim = C.createAnimator(rig), out = {};
  const run = (name, S, secs = 2.5) => { let t = 0; const seen = new Set(); for (let i = 0; i < secs * 60; i++) { t += 1 / 60; anim.update(1 / 60, t, S); if (i > secs * 30) seen.add(anim.state); } out[name] = [...seen].join('|'); const c = anim.cur; return Object.values(c).every(Number.isFinite); };
  let finite = true;
  finite = run('still', { mode: 'swim', speed: 0, vy: 0 }) && finite;
  finite = run('slow 1.0', { mode: 'swim', speed: 1.0, vy: 0 }) && finite;
  finite = run('cruise 2.0', { mode: 'swim', speed: 2.0, vy: 0, yawRate: 1.5 }) && finite;
  finite = run('sprint 3.1', { mode: 'swim', speed: 3.1, vy: 0 }) && finite;
  finite = run('dive 2.3', { mode: 'dive', speed: 2.3, vy: -0.5 }) && finite;
  finite = run('hover', { mode: 'dive', speed: 0, vy: 0 }) && finite;
  finite = run('wade out', { mode: 'walk', speed: 1.5, vy: 0, wade: 0.9 }) && finite;
  out.finite = finite;
  return out;
});
console.log('remote', JSON.stringify(M.remote));

// ---------- checks (the new swimming; "before" just prints its numbers) ----------
if (label !== 'before') {
  let fails = 0;
  const ok = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + '  ' + info); if (!cond) { fails++; process.exitCode = 1; } };
  const s = M.surface, t = M.turn, u = M.under, d = M.dive, w = M.wade, j = M.jump;
  const B = (x, lo, hi) => x != null && x >= lo && x <= hi;
  ok('cruise speed 1.9..2.1 m/s', B(s.cruise.top, 1.9, 2.1), s.cruise.top);
  ok('sprint speed 2.9..3.3 m/s', B(s.sprint.top, 2.9, 3.3), s.sprint.top);
  ok('momentum: 90% of cruise in 0.6..1.4 s', B(s.cruise.t90, 0.6, 1.4), s.cruise.t90);
  ok('first stroke bites: over 0.9 m/s after 0.5 s', s.cruise.v05 > 0.9, s.cruise.v05);
  ok('strokes are felt: speed surges 8..30% of the mean', B((s.cruise.surgeMax - s.cruise.surgeMin) / s.cruise.top, 0.08, 0.3), ((s.cruise.surgeMax - s.cruise.surgeMin) / s.cruise.top).toFixed(2));
  ok('glide: speed halves in 0.6..1.5 s and carries 2..4.5 m', B(s.cruise.glideHalf, 0.6, 1.5) && B(s.cruise.glideDist, 2, 4.5), `${s.cruise.glideHalf} s, ${s.cruise.glideDist} m`);
  ok('sprint costs breath', s.sprint.breathAfter < 0.75 && s.cruise.breathAfter > 0.99, s.sprint.breathAfter);
  ok('winded after 10..18 s of sprint, slow breaststroke, sprint back within 6 s', B(s.winded.sprintFor, 10, 18) && s.winded.slowSpeed < 1.5 && /breast/.test(s.winded.slowClip) && B(s.winded.backAfter, 1.5, 6), JSON.stringify(s.winded));
  ok('turn rate at a cruise 2.4..3.6 rad/s', B(t.t90.peakRate, 2.4, 3.6), t.t90.peakRate);
  ok('90 degree turn: body round in 0.4..1.0 s, motion follows within 0.6 s', B(t.t90.yaw10, 0.4, 1.0) && t.t90.vel10 - t.t90.yaw10 < 0.6, `${t.t90.yaw10} s, ${t.t90.vel10} s`);
  ok('180 degree turn is an arc: 0.8..1.8 s, never stops dead', B(t.t180.yaw10, 0.8, 1.8) && t.t180.minSpeed > 0.4, `${t.t180.yaw10} s, min ${t.t180.minSpeed} m/s`);
  ok('rides the waves: within 8 cm rms calm, 12 cm rough, head never under', M.ride_calm.swim.rideRms < 0.08 && M.ride_storm.swim.rideRms < 0.12 && M.ride_storm.idle.under === 0, `${M.ride_calm.swim.rideRms} ${M.ride_storm.swim.rideRms}`);
  ok('camera: horizon never tilts, no jolts in a rough sea', M.ride_storm.swimLow.camPitchStep < 0.12 && M.ride_storm.swim.camPitchStep < 0.05 && M.ride_storm.swimLow.camYstep < 0.03, `${M.ride_storm.swimLow.camPitchStep} deg/frame, ${M.ride_storm.swimLow.camYstep} m/frame`);
  ok('walk to swim: one switch, hips move under 3 cm a frame, no speed jump', w.in.flips === 1 && w.in.hipStep < 0.03 && w.in.speedStep < 0.08, `${w.in.hipStep} m, ${w.in.speedStep} m/s`);
  ok('swim to walk: one switch, hips move under 3 cm a frame, reaches dry sand', w.out.flips === 1 && w.out.hipStep < 0.03 && w.out.dry != null, `${w.out.hipStep} m, dry at ${w.out.dry} s`);
  ok('swim to walk: no speed jump on standing up (under 0.08 m/s a frame)', w.out.speedStep < 0.08, w.out.speedStep);
  ok('duck-dive: 1 m down in 0.5..1.0 s, 3 m in under 2.2 s', B(d.duck.d1, 0.5, 1.0) && d.duck.d3 < 2.2, `${d.duck.d1} s, ${d.duck.d3} s`);
  ok('a tap of C leaves you 2..3.5 m down', B(d.duckTap.depth5s, 2, 3.5) && d.duckTap.mode5s === 'dive', JSON.stringify(d.duckTap));
  ok('surfacing: breaches 10..35 cm, settles within 1.6 s, breath back within 3 s', B(d.surface.popMax, 0.1, 0.35) && d.surface.settle < 1.6 && d.surface.breathFull < 3, `${d.surface.popMax} m, ${d.surface.settle} s, ${d.surface.breathFull} s`);
  ok('under water: cruise 2.2..2.4, sprint 3.4..3.8 m/s', B(u.cruise.top, 2.2, 2.4) && B(u.sprint.top, 3.4, 3.8), `${u.cruise.top} ${u.sprint.top}`);
  ok('kick has weight: 90% in 0.6..1.4 s, glide 2.5..5 m', B(u.cruise.t90, 0.6, 1.4) && B(u.cruise.glideDist, 2.5, 5), `${u.cruise.t90} s, ${u.cruise.glideDist} m`);
  ok('neutral buoyancy: drift under 5 cm in 6 s, a breathing bob of 3..15 cm', Math.abs(u.hover.drift) < 0.05 && B(u.hover.bob, 0.03, 0.15), `${u.hover.drift} ${u.hover.bob}`);
  ok('W swims where you look: 45 degrees down gives 33..50', B(u.lookDown45.angle, 33, 50), u.lookDown45.angle);
  ok('dock: climb from all 7 sides, prompt from at least 1.5 m', M.dock.ok === '7/7' && M.dock.promptAt >= 1.5, `${M.dock.ok}, ${M.dock.promptAt} m`);
  ok('boat: board from all 8 sides in under 3.5 s', M.boat.ok === '8/8' && M.boat.spots.every((x) => x.t < 3.5), M.boat.spots.map((x) => x.t).join(' '));
  ok('jump off the dock: a plunge of 0.5..1.6 m and a splash, back up within 2.5 s', B(j.runJump.plunge, 0.5, 1.6) && j.runJump.rings >= 2 && j.runJump.settle < 2.5 && B(j.walkOff.plunge, 0.4, 1.6), `${j.walkOff.plunge} ${j.runJump.plunge} m, ${j.runJump.settle} s`);
  ok('over the side of the boat: no pop, under and back up within 2 s', M.boat.overboard.yStep < 0.2 && M.boat.overboard.settle < 2, `${M.boat.overboard.yStep} m, ${M.boat.overboard.settle} s`);
  ok('other players: the animator picks tread, breaststroke, crawl and dive from speed alone', /tread/.test(M.remote.still) && /breast/.test(M.remote['slow 1.0']) && M.remote['cruise 2.0'] === 'crawl' && M.remote['sprint 3.1'] === 'crawl' && M.remote['dive 2.3'] === 'dive' && M.remote.finite, JSON.stringify(M.remote));
  ok('no console errors', h.errors.length === 0, h.errors.length);
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
}
M.errors = h.errors.slice(0, 10);
mkdirSync(ROOT + 'tests/swim/out', { recursive: true });
writeFileSync(ROOT + `tests/swim/out/${label}.json`, JSON.stringify(M, null, 1));
await h.close();

// Movement probe (Phase 14, "move"): every frame through the moves between land, water and boat, in node with the real
// player.js and camera.js on the game's whole ground. Prints one JSON line per scene and writes them to the file given.
//   node --import ./tests/zone/on-index.mjs tests/move/probe.mjs [out.json] [scenes]
import { writeFileSync } from 'fs';
const { playerRig } = await import('./node-rig.mjs');
const { makeTracker } = await import('./track.mjs');
const args = process.argv.slice(2), outFile = args.find((a) => a.endsWith('.json')), only = args.find((a) => !a.endsWith('.json'));
const R = await playerRig(), K = makeTracker(R), P = R.player, W = R.world, { THREE } = R;
const M = {};
const want = (n) => !only || only.split(',').includes(n);
const scene = (name, fn) => { if (!want(name)) return; const t0 = Date.now(); try { M[name] = fn(); } catch (e) { M[name] = { error: String(e.stack).split('\n').slice(0, 3).join(' | ') }; } console.log(name, JSON.stringify(M[name]), `(${Date.now() - t0} ms)`); };
const settle = (n = 30) => { for (let i = 0; i < n; i++) R.step(); };
R.moor(200, -300, 0);

scene('beachIn', () => { R.place('walk', 46, 0, Math.PI / 2); settle(); R.keysTo(['KeyW']); return K.sum(K.rec(16)); });
scene('beachOut', () => { R.place('swim', 86, 0, -Math.PI / 2); settle(); R.keysTo(['KeyW']); return K.sum(K.rec(22)); });
scene('beachOutRun', () => { R.place('swim', 86, 0, -Math.PI / 2); settle(); R.keysTo(['KeyW', 'ShiftLeft']); return K.sum(K.rec(18)); });

// every stretch of the home island's shore: swim in from 2 m off deep water (W held 14 s); out on foot, or stuck
function shores(cx, cz, R0, R1, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2 * Math.PI / n, dx = Math.cos(a), dz = Math.sin(a);
    let edge = null; for (let rr = R0; rr < R1; rr += 0.5) if (W.groundAt(cx + dx * rr, cz + dz * rr) < -1.8) { edge = rr; break; }
    if (edge == null) continue;
    let rise = 0; for (let s = 0; s <= 4; s += 0.25) rise = Math.max(rise, W.groundAt(cx + dx * (edge - s), cz + dz * (edge - s)));
    out.push({ a, x: cx + dx * (edge + 2), z: cz + dz * (edge + 2), yaw: Math.atan2(-dx, -dz), rise });
  }
  return out;
}
scene('shoreHome', () => {
  const S = shores(0, 0, 20, 400, 48), res = []; let out = 0, stuckN = 0, worstPel = 0, worstCam = 0;
  for (const s of S) {
    R.place('swim', s.x, s.z, s.yaw); settle(10); R.keysTo(['KeyW']);
    const T = K.rec(14), m = K.sum(T), got = T.some((q) => q.mode === 'walk' && q.y > 0.2);
    if (got) out++; if (m.stuck > 1.5 && !got) stuckN++;
    worstPel = Math.max(worstPel, m.pel.jerk); worstCam = Math.max(worstCam, m.cam.jerk);
    res.push({ a: +s.a.toFixed(2), x: +s.x.toFixed(0), z: +s.z.toFixed(0), rise: +s.rise.toFixed(1), out: got, stuck: m.stuck, end: m.end.mode, endY: m.end.y, pelJerk: m.pel.jerk, camJerk: m.cam.jerk, modes: m.modes.split(' > ').length });
  }
  return { n: S.length, out, stuckN, worstPel, worstCam, notOut: res.filter((q) => !q.out) };
});

// the Key's dock: E from the water at the walkway's side, and swimming under it toward the shore
scene('dockClimb', () => {
  const a = W.dockDeck.segments[0];
  R.place('swim', a.x1 + 1.2, -44, -Math.PI / 2); settle(40); const prompt = P.prompt; R.press('KeyE');
  return { prompt, ...K.sum(K.rec(3)) };
});
scene('underDock', () => {
  const a = W.dockDeck.segments[0], x = (a.x0 + a.x1) / 2;
  R.place('swim', x, a.z0 + 4, 0); settle(10); R.keysTo(['KeyW']);
  const T = K.rec(25), m = K.sum(T), i = T.findIndex((q) => q.mode === 'walk');
  return { ...m, walkAt: i < 0 ? null : { z: +T[i].z.toFixed(1), y: +T[i].y.toFixed(2), g: +T[i].g.toFixed(2), deck: W.dockDeck.y, prevY: +T[i - 1].y.toFixed(2) } };
});
scene('dockRunJump', () => {
  const b = W.dockDeck.segments[1];
  R.place('walk', (b.x0 + b.x1) / 2, b.z0 + 2.2, Math.PI); settle(20); R.keysTo(['KeyW', 'ShiftLeft']); let j = false;
  return K.sum(K.rec(5, () => { if (!j && P.position.z < b.z0 + 0.45) { R.press('Space'); j = true; } }));
});

// piers, jetties and quays on the islands (their walk surfaces, world.walkHeight): from the water beside each, the prompt,
// E, and W held at it
function piers() {
  const out = [];
  for (const rec of W.islands) {
    if (rec.kind === 'home' && rec.id !== 'home') continue;
    W.ensureWalkAt(rec.x, rec.z);
    for (const d of rec.docks || []) {
      // a water spot 1.4 m off the deck's edge: round the dock point, where the walk surface stands > 1 m over the ground
      let best = null;
      for (let r = 0; r <= 14 && !best; r += 1) for (let k = 0; k < 24 && !best; k++) {
        const a = k * Math.PI / 12, x = d.x + Math.cos(a) * r, z = d.z + Math.sin(a) * r;
        if (!(W.walkHeight(x, z) > W.groundAt(x, z) + 1)) continue;
        for (let j = 0; j < 16; j++) {
          const b = j * Math.PI / 8, wx = x + Math.cos(b) * 1.4, wz = z + Math.sin(b) * 1.4;
          if (W.groundAt(wx, wz) < -1.6 && !(W.walkHeight(wx, wz) > W.groundAt(wx, wz) + 0.3)) { best = { id: rec.id, x: wx, z: wz, yaw: Math.atan2(x - wx, z - wz), deckY: W.walkHeight(x, z) }; break; }
        }
      }
      if (best) out.push(best);
    }
  }
  return out;
}
scene('piers', () => {
  const res = [];
  for (const p of piers()) {
    R.place('swim', p.x, p.z, p.yaw); settle(20); const prompt = P.prompt; R.press('KeyE'); const T = K.rec(3), e = T[T.length - 1];
    const climbed = e.mode === 'walk' && e.y > p.deckY - 0.1;
    R.place('swim', p.x, p.z, p.yaw); settle(10); R.keysTo(['KeyW']); const T2 = K.rec(6), m = K.sum(T2);
    res.push({ id: p.id, deckY: +p.deckY.toFixed(2), prompt, climbed, stuckW: m.stuck, endW: m.end.mode, pel: m.pel.jerk });
  }
  return { n: res.length, climbed: res.filter((q) => q.climbed).length, res };
});

// her boarding ladders: from 3 m off the ladder (or her gunwale), E, the climb; the feet on the rungs and the hands on their holds
function ladderScene(id, down = false) {
  const plan = R.setTier(id); R.moor(200, -300, 0.7); if (!plan) return { err: 'no plan' };
  const B = R.boat, Pt = plan.kind === 'roll' ? null : plan.points[0];
  const ax = Pt ? Pt.approach[0] + Pt.out[0] * 3 : -(plan.prof.at(plan.prof.low, (plan.rollZ[0] + plan.rollZ[1]) / 2, 0.5) + 3), az = Pt ? Pt.approach[2] + Pt.out[1] * 3 : (plan.rollZ[0] + plan.rollZ[1]) / 2;
  const v = new THREE.Vector3(ax, 0, az).applyQuaternion(B.group.quaternion).add(B.group.position);
  R.place('swim', v.x, v.z, Math.atan2(B.position.x - v.x, B.position.z - v.z)); settle(12);
  const prompt = P.prompt; R.press('KeyE');
  const T = K.rec(14, (t, i, out) => { if (out.length && !out[out.length - 1].kind && out.length > 5) R.keysTo(); });
  const end = T.findIndex((q, i) => i > 3 && !q.kind); const C = end > 0 ? T.slice(0, end + 30) : T;
  const m = K.sum(C);
  // the feet against the rungs (in the world): on the ladder, how far the lower foot is from the nearest rung
  const rungs = Pt && Pt.ladder && Pt.ladder.rungs ? Pt.ladder.rungs : [];
  const footErr = [], handErr = [];
  for (const s of C) {
    if (!(s.kind === 'ladder' && s.u > 0.3 && s.u < 0.75) || !rungs.length) continue;
    // (boat space, this frame) the lower foot's distance to the nearest rung: one foot always stands on a rung
    const fd = (f) => { let d = 1e9; for (const q of rungs) d = Math.min(d, Math.hypot(f[0] - q[0], f[1] - q[1], f[2] - q[2])); return d; };
    footErr.push(Math.min(fd(s.b.fl), fd(s.b.fr)));
    if (s.b.tl) handErr.push(K.d3(s.b.hl, s.b.tl), K.d3(s.b.hr, s.b.tr));
  }
  const mean = (a) => (a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(3) : null), max = (a) => (a.length ? +Math.max(...a).toFixed(3) : null);
  const dur = end > 0 ? +(end * R.H).toFixed(2) : null;
  const out = { kind: plan.kind, prompt, dur, ...m, footRung: { mean: mean(footErr), max: max(footErr) }, handHold: { mean: mean(handErr), max: max(handErr) } };
  if (down && plan.kind !== 'roll') {
    // back down: stand by the ladder's head on deck, E
    for (let i = 0; i < 90 && P.mode !== 'crew' && P.mode !== 'helm'; i++) R.step();
    if (P.mode === 'helm') { R.press('KeyE'); }
    const hd = new THREE.Vector3(Pt.head[0] - Pt.out[0] * 0.5, Pt.head[1], Pt.head[2] - Pt.out[1] * 0.5);
    if (R.crew.standAt) { R.crew.standAt(hd.x, hd.z); }
    settle(10); const pr = P.prompt; R.press('KeyE'); const D = K.rec(14); const md = K.sum(D);
    out.down = { prompt: pr, ...md };
  }
  return out;
}
for (const id of ['sloop', 'smack', 'barque', 'dinghy']) scene('ladder_' + id, () => ladderScene(id, id === 'barque'));
scene('helmStand', () => { R.setTier('sloop'); R.moor(200, -300, 0.7); P.setMode('helm'); settle(240); R.press('KeyE'); return K.sum(K.rec(5)); });   // (settled at the helm first: the view comes from far astern)
scene('overboard', () => { R.setTier('sloop'); R.moor(200, -300, 0.7); P.setMode('helm'); settle(10); R.press('KeyE'); settle(60); R.press('Space'); return K.sum(K.rec(6)); });
scene('overboardSmack', () => { R.setTier('smack'); R.moor(200, -300, 0.7); P.setMode('helm'); settle(60); R.press('KeyE'); settle(60); R.press('Space'); return K.sum(K.rec(4)); });   // (over her higher rail)

if (outFile) writeFileSync(outFile, JSON.stringify(M, null, 1));

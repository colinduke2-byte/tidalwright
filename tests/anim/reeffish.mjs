// Small reef fish (reef-life.js named schools over the coral heads (Phase 9; the clownfish left with the Caribbean reefs), cleaner wrasse at the manta station, parrotfish grazing the
// coral heads, the anthias swarms milling round them, the puffers and boxfish pottering about) swim like fish: no snap round, no jump to full speed at a new
// target, no sliding sideways or backwards.
//   node --import ./tests/zone/on-index.mjs tests/anim/reeffish.mjs [--secs=12]
// On foot by the Palm Ring lagoon (the atoll scene of tests/anim/survey.mjs). Each fish is followed by its own instance
// (reef-life.js keeps one instance per fish; packed fish confused the survey's nearest-position matching, which saw two
// cleaners swap now and then as a 66 rad/s turn). Per mesh, from the drawn matrices in 1/30 s steps: the worst change of
// turn rate in one step (rad/s^2), the worst change of velocity (m/s^2), and the share of moving samples (over 0.25 m/s)
// that move more than 60 degrees off the way the fish faces. The old code: clownfish 525 rad/s^2, 370 m/s^2 and 21.5%
// sideways, cleaners 302 rad/s^2, 668 m/s^2 and 17.3% sideways, parrotfish 81 rad/s^2 (bang-bang turns; its bite jerk
// shoved it backwards a fixed step each frame), swarms 66.5% sideways (carried round the head by its spin while facing
// into the current): 9 checks failed. New: 129, 120, 25 and 6 rad/s^2; 23, 17, 24 and 34 m/s^2; 3%, 2%, 4% and 1%.
// Puffer and boxfish: bang-bang turns of 48 rad/s^2, and the puffer rose and sank faster than it swam (up to 12% sideways
// in one run); new 8 rad/s^2. Mantas: bang-bang turns of 45 rad/s^2; new 4.
import { open } from '../dive/harness.mjs';
const args = process.argv.slice(2), SECS = +((args.find((a) => a.startsWith('--secs=')) || '').slice(7)) || 12;
const NAMES = ['reeflife-cleaner', 'reeflife-parrotfish', 'reeflife-swarm', 'reeflife-reef-puffer', 'reeflife-reef-boxfish', 'reeflife-manta'];
const h = await open('index.html', 'play=1&hour=10&mute=1', { width: 320, height: 200 });
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; });
await h.ev(() => {
  const T = __tw, P = T.player, W = T.world;
  const land = (x, z) => { for (let d = 0; d < 400; d += 10) for (let k = 0; k < 24; k++) { const a = k / 24 * 6.2832, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, g = W.groundAt(px, pz); if (g > 0.8 && g < 4) return [px, pz]; } return [x, z]; };
  const p = land(1900, -1300 + 380); __twTeleport(p[0], p[1], 'walk', null, 0);
  T.life?.reset?.(P.position); T.advance(4);
});
const rows = await h.ev(([names, secs]) => {
  const T = __tw, meshes = {}, dt = 1 / 30;
  T.scene.traverse((o) => { if (o.isInstancedMesh && names.includes(o.name)) meshes[o.name] = o; });
  const st = {};
  for (const n of names) st[n] = { n: 0, snap: 0, pop: 0, crab: 0, mov: 0, prev: new Map() };
  const rot = (e, o) => { const c = []; for (let j = 0; j < 3; j++) { const l = Math.hypot(e[o + j * 4], e[o + j * 4 + 1], e[o + j * 4 + 2]) || 1; c.push([e[o + j * 4] / l, e[o + j * 4 + 1] / l, e[o + j * 4 + 2] / l]); } return c; };
  const omega = (A, B) => {   // angular velocity (world) from two rotation frames
    const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let c = 0; c < 3; c++) s += B[c][i] * A[c][j]; M[i][j] = s; }
    const tr = M[0][0] + M[1][1] + M[2][2], ang = Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))), ax = [M[2][1] - M[1][2], M[0][2] - M[2][0], M[1][0] - M[0][1]], l = Math.hypot(...ax);
    return l < 1e-9 ? [0, 0, 0] : ax.map((v) => v / l * ang / dt);
  };
  for (let f = 0; f < secs * 30; f++) {
    T.advance(dt);
    for (const name of names) {
      const m = meshes[name], S = st[name]; if (!m) continue;
      let v = m; while (v) { if (!v.visible) break; v = v.parent; }
      const a = m.instanceMatrix.array;
      for (let i = 0; i < m.count; i++) {
        const o = i * 16;
        if (v || a[o + 13] < -9000 || Math.abs(a[o]) + Math.abs(a[o + 5]) + Math.abs(a[o + 10]) < 1e-6) { S.prev.delete(i); continue; }
        const p = [a[o + 12], a[o + 13], a[o + 14]], R = rot(a, o), q = S.prev.get(i);
        if (q) {
          const vel = p.map((x, j) => (x - q.p[j]) / dt), w = omega(q.R, R);
          if (q.v) {
            S.n++;
            S.snap = Math.max(S.snap, Math.hypot(w[0] - q.w[0], w[1] - q.w[1], w[2] - q.w[2]) / dt);
            S.pop = Math.max(S.pop, Math.hypot(vel[0] - q.v[0], vel[1] - q.v[1], vel[2] - q.v[2]) / dt);
            const sp = Math.hypot(...vel); if (sp > 0.25) { S.mov++; if ((vel[0] * R[2][0] + vel[1] * R[2][1] + vel[2] * R[2][2]) / sp < 0.5) S.crab++; }
          }
          S.prev.set(i, { p, R, v: vel, w });
        } else S.prev.set(i, { p, R, v: null, w: null });
      }
    }
  }
  return names.map((name) => { const S = st[name]; return { name, n: S.n, snap: S.snap, pop: S.pop, crab: S.mov > 20 ? S.crab / S.mov : null }; });
}, [NAMES, SECS]);
await h.browser.close();
let fails = 0;
const ok = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + '  ' + info); if (!cond) fails++; };
for (const [name, snapMax, popMax, nMin] of [['reeflife-cleaner', 300, 120, 500], ['reeflife-parrotfish', 60, 45, 200], ['reeflife-swarm', 60, 120, 5000], ['reeflife-reef-puffer', 25, 30, 200], ['reeflife-reef-boxfish', 25, 30, 200], ['reeflife-manta', 20, 30, 500]]) {
  const x = rows.find((q) => q.name === name);
  if (!x || !x.n) { ok(`${name}: seen`, false, 'not drawn in the scene'); continue; }
  const info = `${x.n} samples: snap ${x.snap.toFixed(0)} rad/s^2, pop ${x.pop.toFixed(0)} m/s^2, sideways ${x.crab == null ? '-' : (x.crab * 100).toFixed(1) + '%'}`;
  ok(`${name}: tracked`, x.n > nMin, info);
  ok(`${name}: no snap round (under ${snapMax} rad/s^2)`, x.snap < snapMax, info);
  ok(`${name}: no jump to full speed (under ${popMax} m/s^2)`, x.pop < popMax, info);
  ok(`${name}: swims where it faces (under 8% sideways)`, x.crab == null || x.crab < 0.08, info);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

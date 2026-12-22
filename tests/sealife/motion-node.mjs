// How the fish of the open water move (sealife.js), played out over the home reef and the Cays without a browser.
// Run from the repo root: node --import ./tests/zone/on-index.mjs tests/sealife/motion-node.mjs
//   1. a fish goes where its nose points: hardly any of its way is sideways, none of it backwards
//   2. nothing jumps: no fish moves further in a frame than its top speed allows, none turns faster than its kind can
//   3. none is ever inside the sea bed or out of the water
//   4. a school opens in front of a hunter passing through it and is together again soon after
//   5. nobody grows or shrinks
// TW_ROOT=<another tree> plays the same scenes with that tree's sealife.js, for a comparison.
import * as THREE from 'three';
const R = process.env.TW_ROOT || new URL('../../', import.meta.url).pathname;
const { createWorld } = await import(R + 'world.js'), L = await import(R + 'sealife.js');
let bad = 0; const fail = (m) => { bad++; process.exitCode = 1; console.log('FAIL', m); }, ok = (m) => console.log('ok  ', m);
const scene = new THREE.Scene(), w = createWorld(scene), life = L.createSeaLife(scene, w, {});
life.fixedBudget = true; let hour = 11; life.setEnv({ hour: () => hour });
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
let t = 0;
function play(secs, focus, { dt = 1 / 60, log = null } = {}) {
  const prev = new Map(), st = { side: 0, back: 0, way: 0, jump: 0, jumpBy: '', turn: 0, turnBy: '', sunk: 0, dry: 0, n: 0, ms: 0, scale: 0 };
  for (let f = 0; f < secs / dt; f++) {
    t += dt; const c0 = performance.now(); life.update(dt, t, typeof focus === 'function' ? focus(t) : focus); st.ms += performance.now() - c0;
    for (const p of life.populations) {
      if (!p.awake || !p.mesh || p.B.kind === 'pod' || p.B.leap) continue;
      let q = prev.get(p); if (!q) prev.set(p, q = { p: Float32Array.from(p.p), y: Float32Array.from(p.yaw), g: Float32Array.from(p.gone, (x) => 1), s: Float32Array.from(p.scale), T: t });
      else {
        let moved = false; for (let i = 0; i < p.n && !moved; i++) moved = p.p[i * 3] !== q.p[i * 3];
        if (!moved) continue;   // (a far kind on a frame it is not moved)
        const DT = t - q.T; q.T = t;
        for (let i = 0; i < p.n; i++) {
          const k = i * 3, here = !(p.gone[i] > 0);
          if (here && !q.g[i]) {
            const dx = p.p[k] - q.p[k], dz = p.p[k + 2] - q.p[k + 2], d = Math.hypot(dx, dz), far = Math.hypot(p.p[k] - p.fx, p.p[k + 2] - p.fz) > 58;
            const m = (q.y[i] + wrap(p.yaw[i] - q.y[i]) / 2), fx = Math.sin(m), fz = Math.cos(m), fw = dx * fx + dz * fz, sd = Math.abs(dx * fz - dz * fx);
            if (!(far && d > 3)) {   // (a group moved out of view is placed, not swimming)
              st.n++; st.way += d; st.side += sd; if (fw < -1e-4) st.back += -fw;
              const top = (p.sp.speed[1] * 2.7 + 3) * DT + 0.02; if (d / top > st.jump) { st.jump = d / top; st.jumpBy = p.sp.id; }
              const tr = Math.abs(wrap(p.yaw[i] - q.y[i])) / DT / (p.yawMax * 2.5); if (tr > st.turn) { st.turn = tr; st.turnBy = p.sp.id; }
              const g = w.groundAt(p.p[k], p.p[k + 2]); if (p.p[k + 1] < g - 0.02) { st.sunk++; if (process.env.DIAG && st.sunk < 6) console.log('  sunk', p.sp.id, (g - p.p[k + 1]).toFixed(2)); } if (p.p[k + 1] > -0.05) st.dry++;
            }
          }
          if (p.scale[i] !== q.s[i]) st.scale++;
          q.g[i] = here ? 0 : 1;
        }
        q.p.set(p.p); q.y.set(p.yaw);
      }
    }
    if (log) log(f);
  }
  st.ms /= secs / dt; return st;
}
const reef = w.reef, places = { 'home reef': { x: reef.x, y: -4, z: reef.z }, 'the Cays': { x: 4338, y: -6, z: -182 }, 'open water': { x: 1500, y: -8, z: 2600 } };
for (const [name, F] of Object.entries(places)) {
  life.reset(F); play(4, F);
  const s = play(14, (t) => ({ x: F.x + Math.sin(t * 0.2) * 12, y: F.y, z: F.z + Math.cos(t * 0.2) * 12 }));
  console.log(`${name}: ${(s.n / (14 * 60)).toFixed(0)} fish, way sideways ${(100 * s.side / s.way).toFixed(1)} %, backwards ${(100 * s.back / s.way).toFixed(2)} %, longest step ${s.jump.toFixed(2)} of its top (${s.jumpBy}), fastest turn ${s.turn.toFixed(2)} (${s.turnBy}), in the bed ${s.sunk}, dry ${s.dry}, ${s.ms.toFixed(3)} ms a frame`);
  if (s.side / s.way > 0.12) fail(name + ': fish slide sideways'); if (s.back / s.way > 0.005) fail(name + ': fish go backwards');
  if (s.jump > 1.05) fail(name + ': a fish jumped, ' + s.jumpBy); if (s.turn > 1.05) fail(name + ': a fish spun, ' + s.turnBy);
  if (s.sunk > s.n * 1e-4) fail(`${name}: ${s.sunk} times a fish in the sea bed`); if (s.dry) fail(name + ': a fish out of the water'); if (s.scale) fail(name + ': a fish changed size');
}
// 4. a hunter through a school
if (!process.env.TW_ROOT) {
  const { addHunter } = await import(R + 'lifefloor.js');
  const F = { x: 1500, y: -8, z: 2600 }; let P = null, g = null;
  life.reset(F); play(6, F);
  for (const p of life.populations) if (p.awake && p.big && p.sp.length < 0.6) for (const q of p.groups) if (!q.hidden && (!g || q.minD < g.minD)) { P = p; g = q; }
  if (!g) fail('no school in the open water to try'); else {
    const cen = () => { let x = 0, y = 0, z = 0, n = 0; for (let i = g.i0; i < g.i1; i++) if (!(P.gone[i] > 0)) { x += P.p[i * 3]; y += P.p[i * 3 + 1]; z += P.p[i * 3 + 2]; n++; } return [x / n, y / n, z / n]; };
    const core = () => { const c = cen(), d = []; for (let i = g.i0; i < g.i1; i++) if (!(P.gone[i] > 0)) d.push(Math.hypot(P.p[i * 3] - c[0], P.p[i * 3 + 2] - c[2])); d.sort((a, b) => a - b); return d[d.length >> 1]; };
    const c = cen(), look = () => { const q = cen(); return { x: q[0] + 14, y: -6, z: q[2] }; }, r0 = core(); let least = 1e9, sum = 0, m = 0;
    const T0 = t; play(8, look, { log: () => { const u = (t - T0) - 4, q = cen(), hx = q[0], hz = q[2] + u * 3; addHunter(hx, q[1], hz, 0, 3, 5); if (Math.abs(u) < 0.4) { let near = 1e9, c = 0; for (let i = g.i0; i < g.i1; i++) { const d = Math.hypot(P.p[i * 3] - hx, P.p[i * 3 + 1] - q[1], P.p[i * 3 + 2] - hz); if (d < near) near = d; if (d < 1.2) c++; } least = Math.min(least, near); sum += c; m++; } } });
    const rOpen = core(); play(12, look); const r1 = core();
    console.log(`${P.sp.id}: half the school within ${r0.toFixed(1)} m, ${rOpen.toFixed(1)} m as the hunter leaves, ${r1.toFixed(1)} m 12 s later; ${(sum / m).toFixed(1)} fish within 1.2 m of the hunter in the middle (closest ${least.toFixed(2)} m)`);
    if (sum / m > 2) fail('the school did not open round the hunter'); if (r1 > r0 * 1.6 + 0.5) fail('the school did not close again');
  }
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS');

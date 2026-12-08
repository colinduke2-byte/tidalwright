// Survey of the drawn animal motion in the real game: finds the least natural movers first.
//   node --import ./tests/zone/on-index.mjs tests/anim/survey.mjs [scene,...] [--secs=20] [--json=out.json]
// Scenes: harbour (helm by Driftwood Key), beach (on foot on Driftwood Key), reef (diving the home reef), seals (at the
// surface off Stillwater Rock), kelp (diving the kelp forest), cliffs (helm under Gullhaven), atoll (on foot on Palm Ring).
// Every animal instance of every animal mesh (birds-, fauna-, critter-, reeflife-, pelagic-, encounter-, shark-, sealife)
// is tracked frame to frame (1/30 s steps, matched by nearest position so pools that reorder do not confuse it) and per
// mesh it prints: the turn rate (99th percentile and worst, rad/s), the worst change of turn rate in one step (rad/s^2:
// a snap), the worst change of velocity in one step (m/s^2: a pop), and with a swim or pose phase, how often an animal
// slides (moves over 0.3 m/s while its phase stands still), and how often a moving animal (over 0.25 m/s) moves more than
// 60 degrees off the way it faces (crab: sideways or backwards; the forward axis is the local +Z). Read-only: it changes nothing.
import { open } from '../dive/harness.mjs';
import { writeFileSync } from 'fs';
const args = process.argv.slice(2);
const SECS = +((args.find((a) => a.startsWith('--secs=')) || '').slice(7)) || 20;
const JSON_OUT = (args.find((a) => a.startsWith('--json=')) || '').slice(7);
const ALL = ['harbour', 'beach', 'reef', 'seals', 'kelp', 'cliffs', 'atoll'];
const SCENES = (args.find((a) => !a.startsWith('--')) || ALL.join(',')).split(',');
const h = await open('index.html', 'play=1&hour=10&mute=1', { width: 320, height: 200 });
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; });
const RE = '^(birds-|fauna-|critter-|reeflife-|pelagic-|encounter-|shark-|sealife-|island-)';
const SKIP = /particles|plankton|lightshafts|splash|fireflies|nests|tracks|-fx$|ring|jelly|weed/;
const SAMPLE = `(R, SKIP) => { const out = {}; __tw.scene.traverse((o) => { if (!o.isInstancedMesh || !R.test(o.name) || SKIP.test(o.name)) return; let v = o; while (v) { if (!v.visible) return; v = v.parent; }
  if (o.count > 500) return; const a = o.geometry.attributes, sw = a.aSwim?.array, po = a.aPose?.array, ps = a.aSwim ? a.aSwim.itemSize : a.aPose ? a.aPose.itemSize : 0, L = [];
  for (let i = 0; i < o.count; i++) { const e = o.instanceMatrix.array.slice(i * 16, i * 16 + 16); if (e[13] < -9000 || Math.abs(e[0]) + Math.abs(e[5]) + Math.abs(e[10]) < 1e-5) continue;
    L.push([...e, sw ? sw[i * ps] : po ? po[i * ps] : NaN]); }
  out[o.name] = (out[o.name] || []).concat(L); }); return out; }`;
async function goScene(s) {
  return h.ev((s) => {
    const T = __tw, P = T.player, W = T.world;
    const land = (x, z) => { for (let d = 0; d < 400; d += 10) for (let k = 0; k < 24; k++) { const a = k / 24 * 6.2832, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, g = W.groundAt(px, pz); if (g > 0.8 && g < 4) return [px, pz]; } return [x, z]; };
    const water = (x, z, lo, hi) => { for (let d = 0; d < 900; d += 15) for (let k = 0; k < 24; k++) { const a = k / 24 * 6.2832, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, g = W.groundAt(px, pz); if (g < lo && g > hi) return [px, pz]; } return [x, z]; };
    let p;
    if (s === 'harbour') { p = water(0, 230, -4, -30); __twTeleport(p[0], p[1], 'helm', null, 0); T.boat.position.set(p[0], 0, p[1]); }
    else if (s === 'beach') { p = land(0, 150); __twTeleport(p[0], p[1], 'walk', null, 0); }
    else if (s === 'reef') { p = water(-200, -300, -6, -20); __twTeleport(p[0], p[1], 'dive', -4, 0, 0.1); }
    else if (s === 'seals') { p = water(-4300, -1900 + 230, -6, -40); __twTeleport(p[0], p[1], 'helm', null, 3.14); T.boat.position.set(p[0], 0, p[1]); }
    else if (s === 'kelp') { p = water(-4300, -1900 + 400, -10, -25); __twTeleport(p[0], p[1], 'dive', -5, 0, 0.1); }
    else if (s === 'cliffs') { p = water(-1600, -3300 + 700, -5, -40); __twTeleport(p[0], p[1], 'helm', null, 3.14); T.boat.position.set(p[0], 0, p[1]); }
    else if (s === 'atoll') { p = land(1900, -1300 + 380); __twTeleport(p[0], p[1], 'walk', null, 0); }
    T.life?.reset?.(P.position); T.advance(4);
    return { mode: P.mode, at: [Math.round(P.position.x), Math.round(P.position.z)] };
  }, s);
}
const dt = 1 / 30, TAU = Math.PI * 2;
function rotOf(e) { const n = (c) => { const l = Math.hypot(e[c], e[c + 1], e[c + 2]) || 1; return [e[c] / l, e[c + 1] / l, e[c + 2] / l]; }; return [n(0), n(4), n(8)]; }
// angular velocity vector (world) from two rotation frames: R = Rb Ra^T, axis from the skew part
function omega(ea, eb) {
  const A = rotOf(ea), B = rotOf(eb); const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let c = 0; c < 3; c++) s += B[c][i] * A[c][j]; M[i][j] = s; }
  const tr = M[0][0] + M[1][1] + M[2][2], ang = Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2)));
  const ax = [M[2][1] - M[1][2], M[0][2] - M[2][0], M[1][0] - M[0][1]], l = Math.hypot(...ax);
  if (l < 1e-9) return [0, 0, 0];
  return ax.map((v) => v / l * ang / dt);
}
const report = {};
for (const s of SCENES) {
  const at = await goScene(s);
  const frames = await h.ev(([src, re, skip, secs]) => { const f = eval(src), R = new RegExp(re), S = new RegExp(skip), out = []; for (let k = 0; k < secs * 30; k++) { __tw.advance(1 / 30); out.push(f(R, S)); } return out; }, [SAMPLE, RE, SKIP.source, SECS]);
  const names = new Set(); for (const fr of frames) for (const k in fr) names.add(k);
  const rows = [];
  for (const name of names) {
    const rates = []; let snap = 0, pop = 0, slide = 0, moving = 0, n = 0, worstSnapAt = null, crab = 0, cmov = 0;
    // tracks: per instance in frame k, the nearest instance of frame k-1 (within 0.6 m) and of frame k-2
    for (let k = 2; k < frames.length; k++) {
      const A = frames[k - 2][name], B = frames[k - 1][name], C = frames[k][name]; if (!A || !B || !C) continue;
      // nearest within r, and only when unambiguous (the next nearest is over twice as far): packed small fish are skipped
      const near = (L, p, r) => { let best = null, bd = r * r, b2 = Infinity; for (const q of L) { const d = (q[12] - p[12]) ** 2 + (q[13] - p[13]) ** 2 + (q[14] - p[14]) ** 2; if (d < bd) { b2 = bd; bd = d; best = q; } else if (d < b2) b2 = d; } return best && b2 > bd * 4 ? best : null; };
      for (const c of C) {
        const b = near(B, c, 0.6); if (!b) continue; const a = near(A, b, 0.6); if (!a) continue;
        const w1 = omega(a, b), w2 = omega(b, c), r = Math.hypot(...w2); rates.push(r); n++;
        const acc = Math.hypot(w2[0] - w1[0], w2[1] - w1[1], w2[2] - w1[2]) / dt; if (acc > snap) { snap = acc; worstSnapAt = [k, c[12].toFixed(1), c[13].toFixed(1), c[14].toFixed(1)]; }
        const v1 = [b[12] - a[12], b[13] - a[13], b[14] - a[14]].map((x) => x / dt), v2 = [c[12] - b[12], c[13] - b[13], c[14] - b[14]].map((x) => x / dt);
        pop = Math.max(pop, Math.hypot(v2[0] - v1[0], v2[1] - v1[1], v2[2] - v1[2]) / dt);
        { const sp = Math.hypot(...v2), fl = Math.hypot(c[8], c[9], c[10]) || 1; if (sp > 0.25) { cmov++; if ((v2[0] * c[8] + v2[1] * c[9] + v2[2] * c[10]) / fl / sp < 0.5) crab++; } }
        if (!Number.isNaN(c[16])) { const sp = Math.hypot(...v2); if (sp > 0.3) { moving++; if (c[16] === b[16]) slide++; } }
      }
    }
    if (n < 30) continue;
    rates.sort((x, y) => x - y);
    rows.push({ name, n, p99: rates[Math.floor(rates.length * 0.99)], max: rates[rates.length - 1], snap, pop, slide: moving > 20 ? slide / moving : null, crab: cmov > 20 ? crab / cmov : null, worstSnapAt });
  }
  rows.sort((a, b) => b.snap - a.snap);
  console.log(`\n== ${s} (${at.mode} at ${at.at}) ${SECS} s ==`);
  console.log('mesh'.padEnd(30) + 'pairs'.padStart(7) + '  turn p99/max rad/s   snap rad/s2   pop m/s2   slide   crab');
  for (const r of rows) console.log(r.name.padEnd(30) + String(r.n).padStart(7) + `  ${r.p99.toFixed(2).padStart(6)}/${r.max.toFixed(2).padEnd(8)}   ${r.snap.toFixed(0).padStart(8)}   ${r.pop.toFixed(0).padStart(8)}   ${r.slide == null ? '-' : (r.slide * 100).toFixed(0) + '%'}   ${r.crab == null ? '  -' : ((r.crab * 100).toFixed(0) + '%').padStart(4)}   ${r.worstSnapAt ? 'worst at f' + r.worstSnapAt.join(',') : ''}`);
  report[s] = { at, rows };
}
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(report, null, 1));
await h.close();

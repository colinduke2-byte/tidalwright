// Birds turn smoothly as drawn: no snap round when a bird flushes, takes off, lines up a dive or rolls into one.
//   node --import ./tests/zone/on-index.mjs tests/anim/birdturn.mjs [--secs=30] [--seed=N]
// --seed=N (default 1): Math.random is seeded before the page loads (the birds keep their own reference to it), so a run
// repeats exactly; different seeds give different flushes, takeoffs and dives.
// Scenes: on foot on Driftwood Key (the dock gulls, waders, the lagoon terns), at the helm under Gullhaven (the cliff
// colony), and over a bait ball (a working flock plunge-diving). Every drawn bird is sampled each 1/30 s step: the drawn
// yaw, rx and roll (the brain's value plus birds.js' unsnap offset). Per channel, the turn acceleration (change of the
// turn rate in one step, rad/s^2) must stay under ACC_MAX: the brains set yaw outright on a flush or a dive, which drew
// as a snap of 700 to 1400 rad/s^2. And the drawn body must be back on the way the bird flies: under 4% of the samples
// more than 0.3 rad off it.
import { open } from '../dive/harness.mjs';
const args = process.argv.slice(2);
const SECS = +((args.find((a) => a.startsWith('--secs=')) || '').slice(7)) || 30;
const ACC_MAX = 120;
const SEED = +((args.find((a) => a.startsWith('--seed=')) || '').slice(7)) || 1;
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const init = `{ let a = ${SEED} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }`;
const h = await open('index.html', 'play=1&hour=10&mute=1', { width: 320, height: 200, init });
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; });
for (const scene of ['beach', 'cliffs', 'bait ball']) {
  const r = await h.ev(([scene, SECS]) => {
    const T = __tw, W = T.world, B = T.birds;
    const land = (x, z) => { for (let d = 0; d < 400; d += 10) for (let k = 0; k < 24; k++) { const a = k / 24 * 6.2832, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, g = W.groundAt(px, pz); if (g > 0.8 && g < 4) return [px, pz]; } return [x, z]; };
    const water = (x, z, lo, hi) => { for (let d = 0; d < 900; d += 15) for (let k = 0; k < 24; k++) { const a = k / 24 * 6.2832, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, g = W.groundAt(px, pz); if (g < lo && g > hi) return [px, pz]; } return [x, z]; };
    let p;
    B._test.clearBalls();
    if (scene === 'beach') { p = land(0, 150); __twTeleport(p[0], p[1], 'walk', null, 0); }
    else if (scene === 'cliffs') { p = water(-1600, -3300 + 700, -5, -40); __twTeleport(p[0], p[1], 'helm', null, 3.14); T.boat.position.set(p[0], 0, p[1]); }
    else { p = water(300, 600, -15, -60); __twTeleport(p[0], p[1], 'helm', null, 0); T.boat.position.set(p[0], 0, p[1]); B._test.addBall(p[0], p[1] + 40); }
    T.advance(scene === 'bait ball' ? 25 : 4);
    const list = () => { const L = new Set(); for (const c of B._test.islandCols) for (const a of c.agents) L.add(a); for (const G of B._test.groups) for (const a of G.members) L.add(a); return [...L]; };
    const hist = new Map(), dt = 1 / 30, wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v));
    const worst = [0, 0, 0], at = [null, null, null]; let n = 0, off = 0, birds = new Set();
    for (let k = 0; k < SECS * 30; k++) {
      T.advance(dt);
      for (const a of list()) {
        const u = a.u; if (!a.vis || !u) continue;
        const s = [a.yaw + u[1], a.rx + u[4], a.roll + u[7]], q = hist.get(a) || [];
        q.push({ s, f: u[9], st: a.st }); if (q.length > 3) q.shift(); hist.set(a, q);
        if (q.length < 3 || q[2].f !== q[1].f + 1 || q[1].f !== q[0].f + 1) continue;   // drawn three frames running
        n++; birds.add(a); if (Math.abs(wrap(u[1])) > 0.3) off++;
        for (let c = 0; c < 3; c++) {
          const w1 = wrap(q[1].s[c] - q[0].s[c]) / dt, w2 = wrap(q[2].s[c] - q[1].s[c]) / dt, acc = Math.abs(w2 - w1) / dt;
          if (acc > worst[c]) { worst[c] = acc; at[c] = `${a.B.id} ${q[1].st}>${q[2].st}`; }
        }
      }
    }
    return { n, birds: birds.size, worst, at, off: n ? off / n : 0, dives: B.stats.dives };
  }, [scene, SECS]);
  const info = `${r.birds} birds, ${r.n} samples; worst yaw ${r.worst[0].toFixed(0)} (${r.at[0]}), rx ${r.worst[1].toFixed(0)} (${r.at[1]}), roll ${r.worst[2].toFixed(0)} (${r.at[2]}) rad/s^2; ${(r.off * 100).toFixed(1)}% over 0.3 rad off course; dives so far ${r.dives}`;
  ok(`${scene}: birds were drawn`, r.n > 100, info);
  ok(`${scene}: no bird snaps round (turn acceleration under ${ACC_MAX} rad/s^2)`, Math.max(...r.worst) < ACC_MAX, info);
  ok(`${scene}: drawn birds face the way they fly`, r.off < 0.04, info);
}
await h.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);

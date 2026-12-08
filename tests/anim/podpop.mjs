// Dolphin pods (sealife.js spinner dolphins as avoid.js draws them) swim without jumps: a lift avoid gave a pod is let down
// before a leap goes back in, and a dive is not read as a dive into the floor (which lifted whole pods in shallow water).
//   node --import ./tests/zone/on-index.mjs tests/anim/podpop.mjs [--seed=1] [--secs=15]
// Math.random is seeded before load (the test's own, not the game's). In three scenes (on foot by Driftwood Key, at the helm
// off it, on foot on Palm Ring) every drawn spinner is followed by its instance index for 15 s in 1/30 s steps; a pop is a
// change of drawn velocity over 100 m/s^2 in one step (3.3 m/s in 1/30 s: the body jumps). The script's own motion never
// pops (its worst is about 12 m/s^2). The old code: 151 pops in 8064 samples (1.9%), single jumps of 1-1.8 m.
import { open } from '../dive/harness.mjs';
const args = process.argv.slice(2);
const SEED = +((args.find((a) => a.startsWith('--seed=')) || '').slice(7)) || 1;
const SECS = +((args.find((a) => a.startsWith('--secs=')) || '').slice(7)) || 15;
const init = `(() => { let a = ${SEED}; Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();`;
let fails = 0, total = 0, pops = 0, scriptWorst = 0;
const ok = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + '  ' + info); if (!cond) fails++; };
for (const scene of ['beach', 'harbour', 'atoll']) {
  const h = await open('index.html', 'play=1&hour=10&mute=1', { width: 320, height: 200, init });
  await h.ev(() => { __tw.freeze = true; __tw.noRender = true; });
  await h.ev((s) => {
    const T = __tw, P = T.player, W = T.world;
    const land = (x, z) => { for (let d = 0; d < 400; d += 10) for (let k = 0; k < 24; k++) { const a = k / 24 * 6.2832, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, g = W.groundAt(px, pz); if (g > 0.8 && g < 4) return [px, pz]; } return [x, z]; };
    const water = (x, z, lo, hi) => { for (let d = 0; d < 900; d += 15) for (let k = 0; k < 24; k++) { const a = k / 24 * 6.2832, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, g = W.groundAt(px, pz); if (g < lo && g > hi) return [px, pz]; } return [x, z]; };
    let p;
    if (s === 'harbour') { p = water(0, 230, -4, -30); __twTeleport(p[0], p[1], 'helm', null, 0); T.boat.position.set(p[0], 0, p[1]); }
    else if (s === 'beach') { p = land(0, 150); __twTeleport(p[0], p[1], 'walk', null, 0); }
    else { p = land(1900, -1300 + 380); __twTeleport(p[0], p[1], 'walk', null, 0); }
    T.life?.reset?.(P.position); T.advance(4);
  }, scene);
  const r = await h.ev((secs) => {
    const T = __tw, P = T.player.position;
    let pop = null; for (const q of T.life.fishNear(P.x, P.y, P.z, 400)) if (q.species === 'spinner' || q.species?.id === 'spinner') { pop = q.pop; break; }
    if (!pop || !pop.mesh) return null;
    const last = new Map(); let n = 0, over = 0, worst = 0, worstS = 0;
    for (let f = 0; f < secs * 30; f++) {
      T.advance(1 / 30);
      const M = pop.mesh.instanceMatrix.array;
      for (const g of pop.groups) for (let i = g.i0; i < g.i1; i++) {
        if (pop.gone[i] > 0) { last.delete(i); continue; }
        const k = i * 3, d = [M[i * 16 + 12], M[i * 16 + 13], M[i * 16 + 14]], s = [pop.p[k], pop.p[k + 1], pop.p[k + 2]], L = last.get(i);
        if (L) {
          const v = d.map((x, j) => (x - L.d[j]) * 30), vs = s.map((x, j) => (x - L.s[j]) * 30);
          if (L.v) {
            const a = Math.hypot(v[0] - L.v[0], v[1] - L.v[1], v[2] - L.v[2]) * 30, as = Math.hypot(vs[0] - L.vs[0], vs[1] - L.vs[1], vs[2] - L.vs[2]) * 30;
            n++; if (a > 100) over++; worst = Math.max(worst, a); worstS = Math.max(worstS, as);
          }
          last.set(i, { d, s, v, vs });
        } else last.set(i, { d, s, v: null, vs: null });
      }
    }
    return { n, over, worst, worstS };
  }, SECS);
  await h.browser.close();
  if (!r) { ok(`${scene}: a spinner pod is there`, false, 'none found'); continue; }
  console.log(`  ${scene}: ${r.n} samples, ${r.over} pops over 100 m/s^2 (${(r.over / r.n * 100).toFixed(2)}%), worst drawn ${r.worst.toFixed(0)} m/s^2, worst script ${r.worstS.toFixed(0)} m/s^2`);
  total += r.n; pops += r.over; scriptWorst = Math.max(scriptWorst, r.worstS);
}
ok('the pods were followed', total > 4000, `${total} samples`);
ok('the scripts themselves are smooth (the measure is fair)', scriptWorst < 60, `worst script change ${scriptWorst.toFixed(0)} m/s^2`);
ok('drawn pods rarely jump (under 1.2% of samples pop over 100 m/s^2)', pops / Math.max(total, 1) < 0.012, `${pops} of ${total} (${(pops / Math.max(total, 1) * 100).toFixed(2)}%)`);
console.log(fails ? `${fails} FAILED (seed ${SEED})` : `ALL PASS (seed ${SEED})`);
process.exit(fails ? 1 : 0);

// Way and puffs (heel.js 'way' and 'plane', gusts.js GUST): a heavy boat runs on when her sails come down and a small one stops, none so far
// that a harbour is a misery; the anchor stops them all; light hulls lift and go in a cat's-paw with the wind free, heavy ones do not.
//   node --import ./tests/zone/on-index.mjs tests/ship/carry-node.mjs      (about a minute)
import { make } from './feel-bench.mjs';
const { TIERS } = await import('../../shipyard.js'), { createGusts, GUST } = await import('../../gusts.js'), { FEEL_TABLE } = await import('../../heel.js');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i !== '' ? '  ' + i : '')); if (!c) fails++; };
const tier = (id) => TIERS.findIndex((T) => T.id === id), f = (x) => x.toFixed(1);
const run = (id, v0, how) => {   // metres and hull lengths from v0 m/s to 0.5
  const S = make(tier(id), 7, 0.3, 90, 0, { groundAt: () => -12 }); S.hold(90, 1.6); S.boat.speed = v0; const p = S.boat.position.clone(), t0 = S.t;
  if (how === 'anchor') S.boat.setAnchor(true); while (S.boat.speed > 0.5 && S.t - t0 < 90) S.step(0, how === 'anchor' ? {} : { crewed: false });
  const m = Math.hypot(S.boat.position.x - p.x, S.boat.position.z - p.z); return { m, L: m / S.boat.debug.seaway.len };
};
{ const d = run('dinghy', 3, 'left'), s = run('sloop', 4.5, 'left'), c = run('schooner', 5.5, 'left'), b = run('barque', 5.8, 'left');
  ok('sails down, the heavier the farther she runs on', d.m < s.m && s.m < c.m && c.m < b.m && b.m > 4 * s.m, [d, s, c, b].map((q) => f(q.m)).join(', ') + ' m');
  ok('and never more than about two of her own lengths', [d, s, c, b].every((q) => q.L < 2.5), [d, s, c, b].map((q) => f(q.L)).join(', ')); }
{ const a = run('sloop', 5, 'anchor'), b = run('barque', 5, 'anchor'); ok('the anchor stops the sloop within 10 m, the barque within half her length', a.m < 10 && b.L < 0.6, `${f(a.m)} m, ${f(b.m)} m`); }
{ // a steady strong paw on her, laid in by hand: the same boat with and without the rule
  const go = (id, twa, plane) => { const S = make(tier(id), 9, 0.3, twa); if (!plane) S.boat.tune.plane = 0; const g = S.ocean.gustAt; S.hold(twa, 30); const v0 = S.boat.planing; S.ocean.gustAt = () => 0.3; let top = 0, pl = 0; S.hold(twa, 14, () => { top = Math.max(top, S.boat.speed); pl = Math.max(pl, S.boat.planing); }); S.ocean.gustAt = g; S.hold(twa, 12); return { v0, top, pl, end: S.boat.planing }; };
  const a = go('skiff', 110, 1), b = go('skiff', 110, 0), up = go('skiff', 45, 1);
  ok('in a paw with the wind free the skiff lifts and goes', a.v0 < 0.05 && a.pl > 0.5 && a.top > b.top * 1.06, `${f(a.top * 1.944)} kn against ${f(b.top * 1.944)}`);
  ok('and comes down again after it', a.end < 0.1, a.end.toFixed(2)); ok('not close to the wind', up.pl < 0.1, up.pl.toFixed(2)); ok('a heavy boat never does', ['cutter', 'schooner', 'classic', 'smack', 'ketch', 'junk', 'brig', 'barque'].every((id) => FEEL_TABLE[id].at(-1) === 0)); }
{ let n = 0, T = 0, inn = false; for (let r = 0; r < 12; r++) { const G = createGusts(); let x = r * 777, z = r * 333; for (let t = 0; t < 600; t += 0.5) { x += 3 * Math.sin(2.4); z += 3 * Math.cos(2.4); G.update(t + r * 1000, 0.8, 7, 0.8, x, z); const on = G.at(x, z, t + r * 1000) > 0.06; if (on && !inn) n++; inn = on; T += 0.5; } }
  ok('a boat meets a cat\'s-paw about once a minute', T / n > 35 && T / n < 110, `one every ${f(T / n)} s`); }
process.exit(fails ? 1 : 0);

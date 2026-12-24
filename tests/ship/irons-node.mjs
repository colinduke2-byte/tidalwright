// node tests/ship/irons-node.mjs [--only=1,2]     a missed tack (ocean.js IRONS), every boat but the catamaran, in 7 m/s of wind
// Dead in the wind with the helm held over into it she falls off after a few seconds, gathers way and comes round: she used to lie there for good.
// Letting go of the helm ends the help at once, and a tack made with way on never meets it.
import assert from 'node:assert/strict';
import { make } from './feel-bench.mjs';
const { TIERS } = await import('../../shipyard.js');
const D = Math.PI / 180, w = (a) => Math.atan2(Math.sin(a), Math.cos(a)), cl = (x) => Math.max(-1, Math.min(1, x));
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7), tiers = only ? only.split(',').map(Number) : TIERS.map((_, i) => i).filter((i) => TIERS[i].id !== 'catamaran');
for (const t of tiers) {
  const st = (S) => S.boat.debug.st;
  let S = make(t, 7, 0.6, 10); S.boat.speed = 0; let off = NaN, way = NaN;
  while (S.t < 60 && !(way >= 0)) { S.step(1); const a = Math.abs(w(S.boat.twa)) / D; if (!(off >= 0) && a > 50) off = S.t; if (off >= 0 && S.boat.speed * 1.944 > 1.8) way = S.t; }
  assert.ok(off < 26, `${TIERS[t].id}: off the wind in ${off} s`); assert.ok(way < 34, `${TIERS[t].id}: sailing again in ${way} s`);
  // the helm let go: nothing more is done to her
  S = make(t, 7, 0.6, 10); S.boat.speed = 0; while (S.t < 6) S.step(1); S.step(0); assert.equal(st(S).irons, 0, TIERS[t].id + ': the helm let go');
  // a good tack: sailing full at 60 degrees, helm over
  S = make(t, 7, 0.6, 60); S.hold(60, 80); const s0 = Math.sign(w(S.boat.twa)); let most = 0, done = NaN; const t0 = S.t;
  while (S.t - t0 < 60 && !(done >= 0)) { S.step(s0); most = Math.max(most, st(S).irons); const q = w(S.boat.twa) / D; if (Math.sign(q) !== s0 && Math.abs(q) > 45) done = S.t - t0; }
  assert.ok(most < 5, `${TIERS[t].id}: a good tack never waits for it, ${most} s`);
  console.log(`ok  ${TIERS[t].id.padEnd(10)} off in ${off.toFixed(1)} s, sailing in ${way.toFixed(1)} s | good tack ${done >= 0 ? done.toFixed(1) + ' s' : 'not made'}, ${most.toFixed(1)} s without way`);
}
process.exit(0);

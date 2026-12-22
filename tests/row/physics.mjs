// Rowing the bigger boats, headless in node (agent U, Phase 5): node tests/row/physics.mjs
// The sloop's rowing must be what it always was (same numbers as tests/mangrove/row.mjs reports); the bigger hulls must have more oars
// (2, 4, 6, 8), a slower stroke, slower speed and turn, and more momentum: they carry their way for longer once the oars stop, and take
// longer to get going and to start turning. Also: the copper bottom (a few percent on hull and acc) must not change which tier she is.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { createRowing, ROW_TIERS, rowTier } = await import('../../rowing.js');
const { applyTune } = await import('../../shipyard.js');

let fails = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };
function sim(tier, up = {}) {
  const scene = new THREE.Scene(), ocean = createOcean(scene);
  const boat = createBoat(scene, ocean, { groundAt: () => -30 });
  applyTune(boat, tier, up);
  const row = createRowing({ scene, boat, player: null, ocean });
  let t = 0; const h = 1 / 30;
  const run = (sec, inp, each) => { const out = []; for (let n = 0, N = Math.round(sec / h); n < N; n++) { t += h; SHARED.time.value = t; ocean.update(t, boat.position); boat.update(h, t, inp); row.update(h, t); out.push([boat.speed, boat.heading, row.phase]); if (each) each(); } return out; };
  boat.crewed = true; boat.heading = 2.2;
  return { boat, row, run, ocean, scene, get t() { return t; } };
}
const R = [];
for (const tier of [0, 1, 2, 3]) {
  const { boat, row, run } = sim(tier);
  const r = row.toggle(0);
  check(r.ok, `tier ${tier}: ${r.text}`);
  const a = run(60, { rudder: 0, trim: 1 });
  const tail = a.slice(-450), mean = tail.reduce((s, x) => s + x[0], 0) / tail.length;
  // stroke period: how long between the stroke phase wrapping round
  let wraps = [], last = tail[0][2]; tail.forEach((x, i) => { if (x[2] < last - 0.5) wraps.push(i / 30); last = x[2]; });
  const period = wraps.length > 2 ? (wraps.at(-1) - wraps[0]) / (wraps.length - 1) : NaN;
  // time to 90% of the cruise speed from rest
  const s2 = sim(tier); s2.row.toggle(0); const up = s2.run(80, { rudder: 0, trim: 1 }); let t90 = NaN; for (let i = 0; i < up.length; i++) if (up[i][0] >= 0.9 * mean) { t90 = i / 30; break; }
  // coast: stop rowing at the end of a drive, time for speed to fall to 40% and the distance covered
  const c = a.length; boat.speed = mean;
  const co = run(60, { rudder: 0, trim: 0 }); let t40 = NaN, dist = 0; for (let i = 0; i < co.length; i++) { dist += Math.max(0, co[i][0]) / 30; if (isNaN(t40) && co[i][0] <= 0.4 * mean) t40 = i / 30; }
  // turning in place: steady rate and time to 90% of it
  run(15, { rudder: 0, trim: 0 }); const h0 = boat.heading, tn = run(40, { rudder: 1, trim: 0 }), rates = tn.map((x, i) => i ? (x[1] - tn[i - 1][1]) * 30 : 0);
  const ss = rates.slice(-300).reduce((s, x) => s + x, 0) / 300 * 180 / Math.PI; let tr90 = NaN; for (let i = 0; i < rates.length; i++) if (rates[i] * 180 / Math.PI >= 0.9 * ss) { tr90 = i / 30; break; }
  const vis = row.debug.oars.filter((o) => o.visible).length;
  R.push({ tier, mean, period, t90, t40, dist, ss, tr90, vis });
  console.log(`     tier ${tier}: ${mean.toFixed(2)} m/s, stroke ${period.toFixed(2)} s, to 90% in ${t90.toFixed(1)} s, coast to 40% ${t40.toFixed(1)} s over ${dist.toFixed(1)} m, turn ${ss.toFixed(1)} deg/s (90% after ${tr90.toFixed(1)} s), ${vis} oars out`);
}
const [s0, s1, s2, s3] = R;
check(Math.abs(s0.mean - 1.35) < 0.02 && Math.abs(s0.ss - 21.6) < 0.3 && Math.abs(s0.t40 - 2.0) < 0.1, `sloop unchanged: ${s0.mean.toFixed(2)} m/s (was 1.35), turn ${s0.ss.toFixed(1)} deg/s (was 21.6), coast to 40% ${s0.t40.toFixed(1)} s (was 2.0), measured with the Phase 4 code`);
check(R.map((r) => r.vis).join() === '2,4,6,8', `oars out: ${R.map((r) => r.vis).join(', ')} (2, 4, 6, 8)`);
check(R.every((r, i) => !i || r.period > R[i - 1].period * 1.1) && Math.abs(s0.period - 2.3) < 0.1, `stroke slows with size: ${R.map((r) => r.period.toFixed(1)).join(', ')} s`);
check(R.every((r, i) => !i || r.mean < R[i - 1].mean + 0.0) && s3.mean > 0.55 && s1.mean < 1.3, `speed falls with size: ${R.map((r) => r.mean.toFixed(2)).join(', ')} m/s (the big boats still make 0.6 or more)`);
check(R.every((r, i) => !i || r.ss < R[i - 1].ss * 0.8) && s3.ss > 3, `turn falls with size: ${R.map((r) => r.ss.toFixed(1)).join(', ')} deg/s`);
check(R.every((r, i) => !i || r.dist > R[i - 1].dist * 0.99 || r.t40 > R[i - 1].t40) && s3.t40 > s0.t40 * 1.5, `momentum, coasting from a steady row: time to 40% speed ${R.map((r) => r.t40.toFixed(1)).join(', ')} s; ${R.map((r) => r.dist.toFixed(1)).join(', ')} m`);
check(R.every((r, i) => !i || r.t90 > R[i - 1].t90 * 0.95) && s3.t90 > s0.t90 * 1.3, `momentum, getting going: 90% of cruise after ${R.map((r) => r.t90.toFixed(1)).join(', ')} s`);
check(R.every((r, i) => !i || r.tr90 > R[i - 1].tr90 * 0.95) && s3.tr90 > s0.tr90 * 1.3, `momentum, starting to turn: 90% of the rate after ${R.map((r) => r.tr90.toFixed(1)).join(', ')} s`);
for (const tier of [0, 1, 2, 3]) {   // the copper bottom, a rudder upgrade: still the same tier, a slightly livelier boat
  const { boat } = sim(tier, { copper: 1, rudder: 1 });
  check(rowTier(boat) === tier, `tier ${tier} with a copper bottom and a balanced rudder is still tier ${rowTier(boat)}`);
}
// made fast alongside, the oars come in and cannot be shipped out until she is cast off (docking.js sets boat.moor)
{
  const { boat, row, run } = sim(0);
  row.toggle(0); run(3, { rudder: 0, trim: 0 });
  const out = row.out; boat.moor = { on: true, step() {}, place() {} }; run(3, { rudder: 0, trim: 0 });
  check(out && !row.out, 'mooring with the oars out brings them in');
  const r = row.toggle(0); check(!r.ok && /made fast/.test(r.text) && !row.out, `they stay in while she is fast ("${r.text}")`);
  boat.moor.on = false; check(row.toggle(0).ok && row.out, 'cast off, they go out again');
}

console.log(fails ? `${fails} check(s) failed` : 'all rowing physics checks pass');
process.exitCode = fails ? 1 : 0;

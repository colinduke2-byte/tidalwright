// What a boat's own wake does to her (node only): node tests/ship/ownwake-bench.mjs [--tier=10] [--log]
// Flat water, 7 m/s of wind. straight: 25 s on one course (nothing may be felt); circle: full helm for a circle and a half; back: a wide hook and
// straight across the way she came; eight: a figure of eight. For each: how long she feels it, from when, how rough the water is (m), and what it
// asks of her: roll and pitch in degrees, heave in cm, the way it has cost her. (heel.js HELM_TABLE has the most it may be.)
import { make } from './feel-bench.mjs';
const argv = process.argv.slice(2), opt = (n) => (argv.find((a) => a.startsWith(`--${n}=`)) || '').slice(n.length + 3), h = 1 / 60, D = Math.PI / 180, wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), soft = (x, m) => m * Math.tanh(x / m);
const to = (S, hdg) => Math.max(-1, Math.min(1, 3 * wrap(hdg - S.boat.heading) - 1.5 * S.boat.yawRate));
export const PLANS = {
  straight: () => { let n = 0; return (S, turned, h0) => (n++ < 25 * 60 ? to(S, h0) : null); },
  circle: () => { let n = 0; return (S, turned) => (Math.abs(turned) < 3 * Math.PI ? 1 : n++ < 300 ? 0 : null); },
  back: () => { let k = 0, n = 0; return (S, turned, h0) => { if (k === 0 && n++ < 480) return to(S, h0); if (k === 0) k = 1; if (k === 1 && Math.abs(turned) < 260 * D) return -1; if (k === 1) { k = 2; n = 0; } return n++ < 900 ? to(S, h0 - 270 * D) : null; }; },
  eight: () => { let k = 0, n = 0; return (S, turned) => { if (k === 0) { if (turned < 2 * Math.PI - 0.6) return 1; k = 1; } if (k === 1) { if (turned > -0.3) return -1; k = 2; } return n++ < 120 ? 0 : null; }; },
};
export function sail(tier, name) {
  const S = make(tier, 7, 0.05, 90), F = S.ocean.force, st = S.boat.debug.st, T = S.boat.tune, real = F.ownWake, r = { on: 0, first: NaN, amp: 0, roll: 0, pitch: 0, heave: 0, lost: 0, jolt: 0, log: [] }; let O = null, pr = null, pv = 0;
  F.ownWake = (...a) => (O = real(...a)); S.hold(90, 60); const plan = PLANS[name](), h0 = S.boat.heading; let turned = 0, last = h0, n = 0, c;
  while ((c = plan(S, turned, h0)) !== null && n < 9000) {
    S.step(c); turned += wrap(S.boat.heading - last); last = S.boat.heading; n++;
    const roll = soft(2.2 * O.r * T.waveRoll / D, T.ownRoll), pitch = soft(2.2 * O.p * T.wavePitch / D, T.ownPitch), heave = soft(O.h, T.ownHeave) * 100, v = pr === null ? 0 : (st.roll / D - pr) / h; if (n > 2) r.jolt = Math.max(r.jolt, Math.abs(v - pv)); pv = v; pr = st.roll / D;
    if (O.amp > 0.004) { r.on += h; if (!(r.first >= 0)) r.first = n * h; }
    r.amp = Math.max(r.amp, O.amp); r.roll = Math.max(r.roll, Math.abs(roll)); r.pitch = Math.max(r.pitch, Math.abs(pitch)); r.heave = Math.max(r.heave, Math.abs(heave)); r.lost = Math.max(r.lost, st.ownLost);
    r.log.push({ t: n * h, x: S.boat.position.x, z: S.boat.position.z, hd: S.boat.heading, v: S.boat.speed, turned: turned / D, amp: O.amp, roll, pitch, heave, lee: st.lee });
  }
  r.track = F.track; r.S = S; return r;
}
if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) {
  const tier = +(opt('tier') || 0); for (const name of opt('plan') ? opt('plan').split(',') : Object.keys(PLANS)) { const r = sail(tier, name); console.log(`tier ${String(tier).padStart(2)} ${name.padEnd(9)} felt ${r.on.toFixed(1).padStart(5)} s from ${r.first.toFixed(1)}; rough ${(r.amp * 100).toFixed(1)} cm; roll ${r.roll.toFixed(1)} pitch ${r.pitch.toFixed(1)} deg, heave ${r.heave.toFixed(1)} cm, way lost ${(r.lost * 100).toFixed(1)} %; most change of roll speed in a step ${r.jolt.toFixed(2)} deg/s`);
    if (argv.includes('--log')) for (let i = 0; i < r.log.length; i += 30) { const q = r.log[i]; console.log(`  ${q.t.toFixed(1).padStart(4)} s turned ${q.turned.toFixed(0).padStart(5)} at ${q.x.toFixed(0)} ${q.z.toFixed(0)} v ${q.v.toFixed(2)} amp ${(q.amp * 100).toFixed(1)} roll ${q.roll.toFixed(1)} pitch ${q.pitch.toFixed(1)}`); } }
}

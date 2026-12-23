// How every boat turns, in numbers (node only): node tests/ship/turn-bench.mjs [root folder of another copy] [--tier=0,10] [--json=file]
// Not a test: a table. 7 m/s of wind, flat water. len: hull, m. For slow (1.5 m/s), middle (half of her top on a reach) and full speed, her speed held
// there by hand: the steady rate of turn in degrees a second under full helm, and the circle it makes in hull lengths. Then, sailing freely:
//   half s for half a turn from a beam reach at full speed (downwind side), dia m across it and in lengths, loss % of her speed gone
//   in, out  s from putting the helm over to 63 % of the full rate, and from letting it go to 37 % of it; on: degrees she swings on after it is let go
//   drift    degrees her track lies outside her heading in the steady turn; lean: degrees she leans outward (+) from the turn alone
//   tack s, low m/s: as feel-bench.mjs
import { make, flat } from './feel-bench.mjs';
import fs from 'node:fs';
const argv = process.argv.slice(2), opt = (n) => (argv.find((a) => a.startsWith(`--${n}=`)) || '').slice(n.length + 3), h = 1 / 60, D = Math.PI / 180;
export function turning(tier) {
  const r = {}, S0 = make(tier, 7, 0.3, 90); S0.hold(90, 90); const top = S0.boat.speed, H = S0.ocean.hulls; void H;
  const held = (v) => { const S = make(tier, 7, 0.3, 90); S.hold(90, 3); const go = (rud, secs, f) => { for (let n = 0; n < secs / h; n++) { S.boat.speed = v; S.step(rud); if (f) f(n * h); } };
    const y = [], st = S.boat.debug.st, w0 = S.boat.speed; void w0; const lean0 = st.roll; go(1, 25, (t) => y.push(Math.abs(S.boat.yawRate))); let a = 0, d = 0, n = 0, L = 0;
    go(1, 2 * Math.PI / y[y.length - 1], () => { a += Math.abs(S.boat.yawRate); d += Math.atan2(-Math.sign(S.boat.yawRate) * st.lee, v); L += Math.sign(S.boat.yawRate) * st.roll; n++; }); a /= n; void lean0;   // (a whole circle: the wind's own lean and leeway cancel)
    const hd = S.boat.heading; let out = 0; go(0, 8, (t) => { if (!out && Math.abs(S.boat.yawRate) < 0.37 * a) out = t + h; });
    return { rate: a / D, circle: 2 * v / a, in: (y.findIndex((x) => x > 0.63 * a) + 1) * h, out, on: Math.abs(S.boat.heading - hd) / D, drift: d / n / D, lean: L / n / D }; };
  r.top = top; r.slow = held(1.5); r.mid = held(top / 2); r.full = held(top); return Object.assign(r, flat(tier));
}
const { TIERS } = await import('../../shipyard.js'), { hullMaskProfile } = await import('../../ship.js');
export const lenOf = (i) => { const z = hullMaskProfile(i, new Float32Array(64)); return z.z1 - z.z0; };
if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) {
  const only = opt('tier') ? opt('tier').split(',').map(Number) : TIERS.map((T, i) => i), out = {}, f = (x, d = 1, w = 7) => (Number.isFinite(x) ? x.toFixed(d) : '-').padStart(w);
  console.log('boat       len     kn | deg/s slow    mid   full | circle, lengths |   half   dia  /len   loss |    in    out     on | drift   lean |  tack    low');
  for (const i of only) { const r = out[TIERS[i].id] = turning(i), L = r.len = lenOf(i);
    console.log(TIERS[i].id.padEnd(9) + f(L, 1, 5) + f(r.kn) + ' |' + f(r.slow.rate, 1, 11) + f(r.mid.rate) + f(r.full.rate) + ' |' + f(r.slow.circle / L, 1, 5) + f(r.mid.circle / L, 1, 5) + f(r.full.circle / L, 1, 5) + '  |' + f(r.half) + f(r.dia, 0, 6) + f(r.dia / L, 1, 6) + f(r.loss, 0) + ' |' + f(r.full.in, 2, 6) + f(r.full.out, 2) + f(r.full.on, 0) + ' |' + f(r.full.drift) + f(r.full.lean) + ' |' + f(r.tack, 1, 6) + f(r.low, 2)); }
  if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify(out));
}

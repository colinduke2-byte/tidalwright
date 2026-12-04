// Integration tour (agent Z): node tests/zone/z-tour.mjs [speed m/s = 6]
// Carries the boat (at the helm) home -> atoll -> cays -> wrecks -> Gullhaven -> Emberpeak in 1/30 s steps through __tw.advance
// (no rendering) and times every step: the JS cost of a frame and the worst streaming/build hitch on each leg.
// The boat is placed along the route each step (position, heading, speed), so the route is exact; everything else simulates.
import { open } from './harness.mjs';
const SPEED = Number(process.argv[2] || 6);
const h = await open('index.html', 'play=1&hour=9&mute=1');
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; __tw.advance(1); });
// waypoints stop 250 to 400 m off each island's centre line so the boat stays in water
const ROUTE = [['home', 60, -160], ['atoll', 1900 - 520, -1300 + 380], ['cays', 4300 - 430, -300 + 120], ['wrecks', 3100, -3200], ['gullhaven', -1600 + 760, -3300 + 300], ['emberpeak', -2700 + 640, 1500 - 200]];
const rows = [];
for (let i = 1; i < ROUTE.length; i++) {
  const A = ROUTE[i - 1], B = ROUTE[i], d = Math.hypot(B[1] - A[1], B[2] - A[2]), steps = Math.ceil(d / (SPEED / 30));
  const acc = { n: 0, sum: 0, max: 0, maxAt: null, over8: 0, over16: 0, over33: 0, top: [] };
  for (let s0 = 0; s0 < steps; s0 += 600) {
    const r = await h.ev(([A, B, s0, n, steps, SPEED]) => {
      const T = __tw, out = { n: 0, sum: 0, max: 0, maxAt: null, over8: 0, over16: 0, over33: 0, big: [] };
      const yaw = Math.atan2(B[1] - A[1], B[2] - A[2]);
      for (let s = s0; s < Math.min(steps, s0 + n); s++) {
        const k = s / steps; T.boat.position.x = A[1] + (B[1] - A[1]) * k; T.boat.position.z = A[2] + (B[2] - A[2]) * k; T.boat.heading = yaw; T.boat.speed = SPEED;
        if (T.player.mode !== 'helm') T.player.setMode('helm');
        const t0 = performance.now(); T.advance(1 / 30); const ms = performance.now() - t0;
        out.n++; out.sum += ms; if (ms > 8) out.over8++; if (ms > 16.7) out.over16++; if (ms > 33.3) out.over33++;
        if (ms > out.max) { out.max = ms; out.maxAt = [Math.round(T.boat.position.x), Math.round(T.boat.position.z)]; }
        if (ms > 25) out.big.push([Math.round(ms), Math.round(T.boat.position.x), Math.round(T.boat.position.z)]);
      }
      return out;
    }, [A, B, s0, 600, steps, SPEED]);
    acc.n += r.n; acc.sum += r.sum; acc.over8 += r.over8; acc.over16 += r.over16; acc.over33 += r.over33; if (r.max > acc.max) { acc.max = r.max; acc.maxAt = r.maxAt; }
    acc.top.push(...r.big);
  }
  acc.top.sort((a, b) => b[0] - a[0]);
  const row = { leg: `${A[0]} -> ${B[0]}`, km: +(d / 1000).toFixed(2), steps: acc.n, meanMs: +(acc.sum / acc.n).toFixed(2), maxMs: +acc.max.toFixed(1), maxAt: acc.maxAt,
    over8ms: acc.over8, over16ms: acc.over16, over33ms: acc.over33, worst: acc.top.slice(0, 5) };
  rows.push(row); console.log(JSON.stringify(row));
}
const N = rows.reduce((a, r) => a + r.steps, 0);
console.log(`TOTAL steps ${N}, mean ${(rows.reduce((a, r) => a + r.meanMs * r.steps, 0) / N).toFixed(2)} ms, worst ${Math.max(...rows.map((r) => r.maxMs))} ms, steps over 16.7 ms: ${rows.reduce((a, r) => a + r.over16ms, 0)}, over 33.3 ms: ${rows.reduce((a, r) => a + r.over33ms, 0)}`);
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();

// Smoke test against the real net.js (local BroadcastChannel transport, real time): host + guest, stepped at about 30 Hz of real time.
import { launch, press, hold, lift, sample, wrapPi, rms, max, f, H } from './lib.mjs';
const L = await launch();
const net = 'net=local&lag=120&jit=40';
const A = await L.open(`${net}&rnet=1`, 'A');
const B = await L.open(`${net}&rnet=1`, 'B');
// both loaded and sailing solo; then one hosts and the other joins (the production order)
await A.evaluate(() => { window.__tw.advance(1); });
await B.evaluate(() => { window.__tw.advance(1); window.__tw.boat.position.x += 40; });   // the guest's own boat is somewhere else
console.log('host:', JSON.stringify(await A.evaluate(() => window.__tw.net.host({ name: 'Ana', pal: 'islander', _code: 'K7QF' }))));
console.log('join:', JSON.stringify(await B.evaluate(() => window.__tw.net.join('K7QF', { name: 'Ben', pal: 'coral' }))));
const pages = [A, B];
async function run(seconds, fn) {   // real time: one sim step per page every 1/30 s
  const n = Math.round(seconds / H); let next = Date.now();
  for (let k = 0; k < n; k++) {
    const out = [];
    for (const p of pages) out.push(await p.evaluate(() => { window.__tw.advance(1 / 30); return window.__tw.sample(); }));
    if (fn) fn(k, out);
    next += 1000 * H; const w = next - Date.now(); if (w > 0) await new Promise((r) => setTimeout(r, w)); else next = Date.now();
  }
}
const seatsStr = (s) => Object.entries(s.seats).filter(([, v]) => v).map(([k, v]) => `${k}=${String(v).slice(0, 6)}`).join(' ');
await run(3);
let a = await sample(A), b = await sample(B);
console.log('joined: host', a.net, a.mode, a.seat, '|', seatsStr(a), '| guest', b.net, b.mode, b.seat, '|', seatsStr(b));
const tr = [];
const seg = async (s, keys) => { for (const k of keys) await hold(A, k); await run(s, (k, o) => tr.push(o)); for (const k of keys) await lift(A, k); };
await seg(5, []); await seg(5, ['KeyA']); await seg(4, []); await seg(5, ['KeyD']);
{
  const n = tr.length, host = tr.map((o) => o[0]), gst = tr.map((o) => o[1]);
  const hostAt = (k, key) => { const i = Math.floor(k), u = k - i; if (i < 0 || i + 1 >= n) return null; return key === 'h' ? host[i].h + wrapPi(host[i + 1].h - host[i].h) * u : host[i][key] + (host[i + 1][key] - host[i][key]) * u; };
  let best = null;
  for (let d = 0; d <= 25; d += 0.05) { const e = []; for (let k = 60; k < n; k++) { const x = hostAt(k - d, 'x'), z = hostAt(k - d, 'z'); if (x == null) continue; e.push(Math.hypot(gst[k].x - x, gst[k].z - z)); } const r = rms(e); if (!best || r < best.r) best = { d, r }; }
  const ep = [], eh = [];
  for (let k = 60; k < n; k++) { const x = hostAt(k - best.d, 'x'), z = hostAt(k - best.d, 'z'), h = hostAt(k - best.d, 'h'); ep.push(Math.hypot(gst[k].x - x, gst[k].z - z)); eh.push(wrapPi(gst[k].h - h)); }
  const d2 = (s) => { const o = []; for (let k = 62; k < n; k++) o.push(Math.hypot(s[k].x - s[k - 1].x, s[k].z - s[k - 1].z) - Math.hypot(s[k - 1].x - s[k - 2].x, s[k - 1].z - s[k - 2].z)); return o; };
  console.log(`guest view over ${f(n * H, 1)} s through net.js (lag 120+-40 ms, real time): ${f(best.d * H * 1000, 0)} ms behind | pos error rms ${f(rms(ep) * 100, 2)} cm max ${f(max(ep) * 100, 2)} cm | heading rms ${f(rms(eh) * 1000, 2)} mrad max ${f(max(eh) * 1000, 2)} mrad | per-frame jitter host rms ${f(rms(d2(host)) * 1000, 2)} mm, guest rms ${f(rms(d2(gst)) * 1000, 2)} mm max ${f(max(d2(gst)) * 1000, 2)} mm`);
}
// host leaves the helm, guest takes it and steers
await press(A, 'KeyE'); await run(1);
await B.evaluate(() => { const m = window.__tw.crew.debug.my; m.lx = 0; m.lz = -2.0; }); await run(0.4);
console.log('guest prompt:', JSON.stringify((await sample(B)).prompt));
await press(B, 'KeyE'); await run(1.5);
a = await sample(A); b = await sample(B);
console.log('guest took the helm:', seatsStr(a), '| guest', b.mode, b.seat);
await run(5); const h0 = (await sample(A)).h; await hold(B, 'KeyA'); await run(4); await lift(B, 'KeyA'); a = await sample(A);
console.log(`guest holds A 4 s: host heading change ${f(a.h - h0, 3)} rad, speed ${f(a.spd, 2)}`);
console.log('presence bytes: host', JSON.stringify(await A.evaluate(() => window.__tw.net.stats)), 'guest', JSON.stringify(await B.evaluate(() => window.__tw.net.stats)));
// host leaves
b = await sample(B);
await A.evaluate(() => window.__tw.net.leave()); pages.shift(); await run(1.5);
const b2 = await sample(B);
console.log(`host left: guest ${b2.net} ${b2.mode} seat ${b2.seat}, boat ${f(Math.hypot(b2.x - b.x, b2.z - b.z), 2)} m on in 1.5 s at ${f(b.spd, 2)} m/s, puppet ${await B.evaluate(() => window.__tw.boat.puppet)}`);
console.log('console errors:', L.errors.length, L.errors.slice(0, 5));
await L.browser.close();

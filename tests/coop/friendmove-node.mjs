// How a friend walking or swimming moves on the other's screen over a slow, uneven line (remote-players.js; node only, the same every run):
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/coop/friendmove-node.mjs
// The friend runs in curves at 4 m/s; his places come every 55 ms, late, unevenly and not always. Measured: how much the step of the body drawn
// changes from one frame (1/60 s) to the next, 99 frames in 100 and the worst, and the frames in which he goes backwards.
import { register } from 'node:module';
try { register('../ship/hooks.mjs', import.meta.url); } catch (e) { /* the loader has it */ }
const mk = () => ({ style: {}, className: '', textContent: '', dataset: {}, parentNode: null, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, append() {}, appendChild() {}, removeChild() {}, remove() {}, getContext: () => null });
globalThis.document ??= { createElement: mk, head: mk(), body: mk(), documentElement: mk(), getElementById: () => null, querySelectorAll: () => [], querySelector: () => null, addEventListener() {} };
globalThis.window ??= globalThis; globalThis.addEventListener ??= () => {}; globalThis.innerWidth ??= 900; globalThis.innerHeight ??= 600;
const THREE = await import('three'), R = await import('../../remote-players.js'), { SEA } = await import('../../sealevel.js');
let bad = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS  ' : 'FAIL  ') + n + '  ' + JSON.stringify(i)); if (!c) bad++; };
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), r2 = (v) => Math.round(v * 100) / 100;
function run({ lag, jit, loss, burst = 0, secs = 60, seed = 5 }) {
  let s = seed; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 500); camera.position.set(0, 2, 4);
  const peer = { peer: 'a', name: 'Ana', pal: 'coral', p: { sent: 0, name: 'Ana', pal: 'coral', pl: {}, ev: [] } }, line = [], seen = [];
  const rp = R.createRemotePlayers({ scene, net: { peers: () => [peer] }, ocean: { heightAt: () => SEA.y }, world: { groundAt: () => 1 }, boat: { position: V(200), group: new THREE.Group() }, camera });
  let x = 0, z = 0, last = -1, out = 0, got = -1; const dt = 1 / 60;
  for (let i = 0; i < secs * 60; i++) { const now = i * dt, h = 1.2 * Math.sin(now * 0.7), v = 4; x += Math.sin(h) * v * dt; z += Math.cos(h) * v * dt;
    if (now - last >= 0.055) { last = now; if (burst && rnd() < 0.004) out = now + burst; const pl = { m: 'walk', x: r2(x), y: 1, z: r2(z), f: r2(h), vx: r2(Math.sin(h) * v), vz: r2(Math.cos(h) * v), tool: null, seat: null, a: {} }; if (rnd() >= loss && now >= out) line.push({ at: now + (lag + (rnd() * 2 - 1) * jit) / 1000, sent: Math.round(now * 1000), pl }); }
    line.sort((a, b) => a.at - b.at); while (line.length && line[0].at <= now) { const q = line.shift(); if (q.sent > got) { got = q.sent; peer.p = { ...peer.p, sent: q.sent, pl: q.pl }; } }
    if (got < 0) continue; rp.update(dt); const e = rp.entries[0]; if (i > 600 && e && e.hasDisp) seen.push([e.dx, e.dz, e.fAng]); }
  const d = []; let back = 0; for (let i = 2; i < seen.length; i++) { const [a, b, c] = [seen[i - 2], seen[i - 1], seen[i]], ux = c[0] - b[0], uz = c[1] - b[1]; d.push(100 * Math.hypot(ux - (b[0] - a[0]), uz - (b[1] - a[1]))); if (ux * Math.sin(c[2]) + uz * Math.cos(c[2]) < 0) back++; }
  d.sort((a, b) => a - b); const q = (f) => +d[Math.floor(d.length * f)].toFixed(2); return { p99: q(0.99), worst: q(0.9999), back, frames: d.length, delay: Math.round(1000 * rp.entries[0].delay) };
}
for (const [name, o, p99, worst] of [['100 ms, 20 either way', { lag: 100, jit: 20, loss: 0 }, 1.5, 2.5], ['200 ms, 50 either way, 3 in 100 lost', { lag: 200, jit: 50, loss: 0.03 }, 1.5, 3], ['300 ms, 80 either way, 5 in 100 lost', { lag: 300, jit: 80, loss: 0.05 }, 1.5, 3], ['150 ms with gaps of half a second', { lag: 150, jit: 30, loss: 0.02, burst: 0.5 }, 1.5, 3]]) {
  const r = run(o); ok(`${name}: his step changes by under ${p99} cm 99 times in 100, ${worst} cm at worst, never backwards`, r.p99 < p99 && r.worst < worst && !r.back, r); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);

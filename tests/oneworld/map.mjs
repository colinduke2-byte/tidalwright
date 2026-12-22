// A picture of the one sea from above (headless browser canvas): node tests/oneworld/map.mjs grid.bin runs.json out.jpg   (through blane.sh)
// grid.bin: layout-node.mjs's heights, 820 x 820 cells of 34 m from (-10000, -17000). Tracks: the cutter's, today's wind.
import { createRequire } from 'node:module'; import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { O, A } from './lib.mjs';
const { chromium } = createRequire(import.meta.url)('playwright'), [g, r, out] = process.argv.slice(2);
const J = JSON.parse(readFileSync(new URL('../../layout.json', import.meta.url), 'utf8'));
const runs = existsSync(r) ? JSON.parse(readFileSync(r, 'utf8')).filter((q) => q.boat === 'cutter' && q.wind === 'place' && !q.back).map((q) => ({ name: q.name, min: q.min, t: q.track.map((p) => [p[0], p[1]]) })) : [];
const { COURSES } = await import('../../regatta.js');
const D = { g: readFileSync(g).toString('base64'), runs, isl: [...A.ISLANDS, ...O.FAR_ISLANDS].map((I) => ({ n: I.name, x: I.x, z: I.z, r: I.r })), race: COURSES.map((c) => c.marks.map((m) => [m.x, m.z])), wr: O.FAR_WRECKS.map((w) => [w.x, w.z]), places: J.places.map((p) => [p.x, p.z]) };
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1230, height: 1230 } });
await p.setContent('<body style="margin:0"><canvas id=c width=1230 height=1230></canvas>');
await p.evaluate((D) => {
  const N = 820, f = new Float32Array(Uint8Array.from(atob(D.g), (c) => c.charCodeAt(0)).buffer), c = document.getElementById('c').getContext('2d'), t = document.createElement('canvas'); t.width = t.height = N;
  const q = t.getContext('2d'), im = q.createImageData(N, N), ramp = [[0, [168, 222, 214]], [8, [120, 200, 205]], [35, [66, 150, 180]], [80, [40, 105, 150]], [200, [26, 70, 115]], [600, [17, 45, 82]], [1500, [10, 27, 55]]];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const h = f[j * N + i]; let C; if (h > 0) { const s = Math.max(-1, Math.min(1, ((f[j * N + Math.max(0, i - 1)] ?? h) - (f[j * N + Math.min(N - 1, i + 1)] ?? h)) / 60)), k = Math.min(1, h / 500); C = [130 + 90 * k + 30 * s, 145 + 70 * k + 30 * s, 95 + 125 * k + 30 * s]; }
    else { let a = 0; while (a < ramp.length - 2 && -h > ramp[a + 1][0]) a++; const [u, U] = ramp[a], [v, V] = ramp[a + 1], w = Math.min(1, (-h - u) / (v - u)); C = U.map((e, n) => e + (V[n] - e) * w); } im.data.set([...C, 255], (j * N + i) * 4); }
  q.putImageData(im, 0, 0); c.drawImage(t, 0, 0, 1230, 1230); const X = (x) => (x + 10000) / 34 * 1.5, Z = (z) => (z + 17000) / 34 * 1.5;
  c.fillStyle = 'rgba(255,255,255,.55)'; for (const [x, z] of D.places) c.fillRect(X(x) - 1, Z(z) - 1, 2, 2);
  c.strokeStyle = 'rgba(255,190,90,.8)'; c.lineWidth = 1; for (const m of D.race) { c.beginPath(); m.forEach(([x, z], i) => c[i ? 'lineTo' : 'moveTo'](X(x), Z(z))); c.stroke(); }
  c.font = '600 14px sans-serif'; c.lineJoin = 'round'; const T = (s, x, y) => { c.lineWidth = 4; c.strokeStyle = 'rgba(8,20,40,.85)'; c.strokeText(s, x, y); c.fillText(s, x, y); };
  c.strokeStyle = '#ff5d4a'; c.lineWidth = 2; for (const r of D.runs) { c.beginPath(); r.t.forEach(([x, z], i) => c[i ? 'lineTo' : 'moveTo'](X(x), Z(z))); c.stroke(); c.fillStyle = '#ff5d4a'; for (const [x, z] of r.t) { c.beginPath(); c.arc(X(x), Z(z), 2.6, 0, 7); c.fill(); } }
  for (const r of D.runs) { const m = r.t[Math.floor(r.t.length * 0.45)]; c.fillStyle = '#ffd9d0'; T(`${r.min.toFixed(0)} min`, X(m[0]) + 8, Z(m[1])); }
  c.fillStyle = '#fff'; c.textAlign = 'center'; for (const I of D.isl) T(I.n, X(I.x), Z(I.z + (I.r > 2000 ? 0 : I.r)) + 16);
  c.fillStyle = '#ffe27a'; for (const [x, z] of D.wr) T('wreck', X(x), Z(z) + 5);
  c.textAlign = 'left'; c.fillStyle = '#fff'; T('North is up. Red: the cutter in the rough version\'s wind, a dot each minute, whole trip. Orange: races.', 14, 24); c.lineWidth = 3; c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(14, 1210); c.lineTo(14 + 2000 / 34 * 1.5, 1210); c.stroke(); T('2 km', 20, 1200);
}, D);
await p.screenshot({ path: out, type: 'jpeg', quality: 85 }); await b.close(); process.exit(0);

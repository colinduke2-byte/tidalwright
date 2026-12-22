// A picture of the one sea from above (ImageMagick's convert, no browser): node tests/oneworld/map.mjs grid.bin runs.json out.jpg
// grid.bin: layout-node.mjs's heights, 820 x 820 cells of 34 m from (-10000, -17000). Tracks: the cutter's, the rough version's wind.
import { readFileSync, existsSync, writeFileSync, unlinkSync } from 'node:fs'; import { execFileSync } from 'node:child_process';
import { O, A } from './lib.mjs';
const [g, r, out] = process.argv.slice(2), N = 820, K = 1.5, b = readFileSync(g), f = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
const J = JSON.parse(readFileSync(new URL('../../layout.json', import.meta.url), 'utf8')), { COURSES } = await import('../../regatta.js');
const runs = existsSync(r) ? JSON.parse(readFileSync(r, 'utf8')).filter((q) => q.boat === 'cutter' && q.wind === 'place' && !q.back) : [];
const ramp = [[0, [168, 222, 214]], [8, [120, 200, 205]], [35, [66, 150, 180]], [80, [40, 105, 150]], [200, [26, 70, 115]], [600, [17, 45, 82]], [1500, [10, 27, 55]]], px = Buffer.alloc(N * N * 3);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const h = f[j * N + i]; let C;
  if (h > 0) { const s = Math.max(-1, Math.min(1, ((f[j * N + Math.max(0, i - 1)]) - (f[j * N + Math.min(N - 1, i + 1)])) / 60)), k = Math.min(1, h / 500); C = [130 + 90 * k + 30 * s, 145 + 70 * k + 30 * s, 95 + 125 * k + 30 * s]; }
  else { let a = 0; while (a < ramp.length - 2 && -h > ramp[a + 1][0]) a++; const [u, U] = ramp[a], [v, V] = ramp[a + 1], w = Math.min(1, (-h - u) / (v - u)); C = U.map((e, n) => e + (V[n] - e) * w); }
  for (let c = 0; c < 3; c++) px[(j * N + i) * 3 + c] = Math.max(0, Math.min(255, C[c]));
}
writeFileSync(out + '.ppm', Buffer.concat([Buffer.from(`P6\n${N} ${N}\n255\n`), px]));
const X = (x) => +((x + 10000) / 34 * K).toFixed(1), Z = (z) => +((z + 17000) / 34 * K).toFixed(1), m = [], line = (L) => m.push(`polyline ${L.map(([x, z]) => `${X(x)},${Z(z)}`).join(' ')}`);
const text = (s, x, y, col, mid = false) => { const q = s.replace(/'/g, "\\'"), at = `${(mid ? x - s.length * 3.6 : x).toFixed(0)},${y.toFixed(0)}`; m.push(`stroke '#0a1830' stroke-width 4 fill '#0a1830' text ${at} '${q}'`, `stroke none fill '${col}' text ${at} '${q}'`); };
m.push("fill '#ffffff90' stroke none"); for (const p of J.places) m.push(`rectangle ${X(p.x) - 1},${Z(p.z) - 1} ${X(p.x) + 1},${Z(p.z) + 1}`);
m.push("fill none stroke '#ffbe5acc' stroke-width 1"); for (const c of COURSES) line(c.marks.map((q) => [q.x, q.z]));
for (const q of runs) { m.push("fill none stroke '#ff5d4a' stroke-width 2"); line(q.track); m.push("stroke none fill '#ff5d4a'"); for (const [x, z] of q.track) m.push(`circle ${X(x)},${Z(z)} ${X(x) + 2.6},${Z(z)}`); }
m.push('font-size 14'); for (const q of runs) { const [x, z] = q.track[Math.floor(q.track.length * 0.45)]; text(`${q.min.toFixed(0)} min`, X(x) + 8, Z(z), '#ffd9d0'); }
for (const I of [...A.ISLANDS, ...O.FAR_ISLANDS]) text(I.name, X(I.x), Z(I.z + (I.r > 2000 ? 0 : I.r)) + 16, '#ffffff', true); for (const w of O.FAR_WRECKS) text('wreck', X(w.x) - 14, Z(w.z) + 5, '#ffe27a');
text('North is up. Red: the cutter, a dot each minute, harbour to harbour. Orange: races. White dots: placed things.', 14, 24, '#ffffff'); m.push(`stroke '#ffffff' stroke-width 3 line 14,1210 ${14 + 2000 / 34 * K},1210`); text('2 km', 20, 1200, '#ffffff');
execFileSync('convert', [out + '.ppm', '-resize', `${N * K}x${N * K}`, '-draw', m.join('\n'), '-quality', '86', out]);
unlinkSync(out + '.ppm'); process.exit(0);

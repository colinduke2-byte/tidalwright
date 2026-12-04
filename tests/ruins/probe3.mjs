import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1');
const out = await h.ev(async () => {
  const tw = window.__tw, W = tw.world; tw.freeze = true;
  tw.__twT = window.__twTeleport; window.__twTeleport(-1000, -3400, 'swim');
  for (let i = 0; i < 40; i++) { tw.advance(0.5); const wi = W.islands.find((q) => q.id === 'cliffs'); if (wi && wi.loaded) break; }
  const wi = W.islands.find((q) => q.id === 'cliffs');
  const rows = ['loaded ' + wi.loaded + ' ' + JSON.stringify(Object.keys(wi)), JSON.stringify(wi.anchors && wi.anchors.stacks), JSON.stringify(wi.landmarks)];
  const { N } = await import('/terrain.js'); const I = { x: -1600, z: -3300 };
  const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  const thB = Math.atan2(-I.x, -I.z);
  const coast = (c, s, dB) => 430 + 48 * N(c * 1.2 + 5, s * 1.2 - 3) + 18 * N(c * 3.1 - 2, s * 3.1 + 4) - 235 * Math.exp(-(dB * dB) / (2 * 0.2 * 0.2)) + 34 * Math.exp(-(((Math.abs(dB) - 0.42) / 0.12) ** 2));
  const st = [[1.25, 46], [1.38, 82]].map(([a, off]) => { const th = thB + a, c = Math.cos(th), s = Math.sin(th), R = coast(c, s, angDiff(th, thB)) + off; return { x: I.x + s * R, z: I.z + c * R }; });
  rows.push(JSON.stringify(st));
  const a = st[0], b = st[1];
  const dx = a.x - b.x, dz = a.z - b.z, L = Math.hypot(dx, dz); rows.push('dir b->a ' + (dx / L).toFixed(2) + ',' + (dz / L).toFixed(2));
  for (let t = -200; t <= 400; t += 20) { const x = a.x + dx / L * t, z = a.z + dz / L * t; rows.push('line t' + t + ' ' + x.toFixed(0) + ',' + z.toFixed(0) + ' ' + W.groundAt(x, z).toFixed(1)); }
  return rows.join('\n');
});
console.log(out); console.log(h.errors.join('\n')); await h.close();

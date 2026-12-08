// One-off helper (kept for re-placing the wreck sites): finds sea bed at a wanted depth near each island.
//   node --import ./tests/zone/on-index.mjs tests/gear/probe-sites.mjs
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1&hour=11');
await h.page.waitForFunction(() => window.__tw && window.__tw.world && window.__tw.wrecks, null, { timeout: 180000 });
const want = [['whalebone', 18, 0], ['cays', 14, Math.PI], ['volcano', 16, Math.PI / 2], ['mangrove', 11, -Math.PI / 4], ['mangrove', 8, -Math.PI / 4], ['mangrove', 14, 0]];
const R = await h.ev(async (want) => {
  const { ISLANDS } = await import('/atlas.js');
  const W = window.__tw.world, out = [];
  for (const [id, depth, pref] of want) {
    const I = ISLANDS.find((q) => q.id === id), c = [];
    for (let a = 0; a < 360; a += 3) for (let r = I.r * 0.3; r < I.r + 900; r += 8) {
      const th = a * Math.PI / 180, x = I.x + Math.sin(th) * r, z = I.z + Math.cos(th) * r, d = -W.groundAt(x, z);
      if (Math.abs(d - depth) > 0.6) continue;
      let lo = 1e9, hi = -1e9; for (const [dx, dz] of [[10, 0], [-10, 0], [0, 10], [0, -10], [7, 7], [-7, -7], [7, -7], [-7, 7]]) { const e = -W.groundAt(x + dx, z + dz); lo = Math.min(lo, e); hi = Math.max(hi, e); }
      if (hi - lo > 3) continue;
      let dp = Math.abs(((th - pref + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      c.push({ x: Math.round(x), z: Math.round(z), d: +d.toFixed(2), slope: +(hi - lo).toFixed(2), score: dp + r / 3000 }); break;
    }
    c.sort((p, q) => p.score - q.score);
    out.push({ id, depth, best: c.slice(0, 4) });
  }
  return out;
}, want);
for (const r of R) console.log(r.id, r.depth, JSON.stringify(r.best));
await h.close();

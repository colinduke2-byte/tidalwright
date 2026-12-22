// No sea inside a cabin: the sea's cut (as cabins.js sets it while you are below) covers the whole lining near the waterline (and in a cabin drawn deeper than her bottom, everything in it).
//   node --import ./tests/zone/on-index.mjs tests/cabin/sea-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
await import('../../ocean.js');
const { RIG, HULL_MASK_N: N, hullMaskProfile } = await import('../../ship.js'), CAB = await import('../../cabins.js');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
for (let t = 0; t < RIG.length; t++) {
  const S = CAB.cabinSpec(t); if (!S || RIG[t].cat) continue;
  const P = new Float32Array(N * 4), r = hullMaskProfile(t, P), I = CAB.buildInterior(t, {});
  if (I.plan.deep) CAB.seaCut(P);
  let bad = 0, n = 0, worst = 0;
  I.group.traverse((m) => { const p = m.isMesh && m.geometry.attributes.position; if (!p) return; const L = m.userData.parts || []; let j = 0;
    for (let i = 0; i < p.count; i++) {
      while (j + 1 < L.length && L[j + 1][1] <= i) j++;
      if (!I.plan.deep && !(L[j] && /shell/.test(L[j][0]))) continue;
      const y = p.getY(i), z = p.getZ(i); if (y < -0.4 || y > 0.5) continue;   // where her sea can stand
      if (I.plan.cuts.ports.some((c) => Math.hypot(y - c[1], z - c[2]) < Math.abs(c[3]) + 0.1)) continue;   // (a porthole's ring goes through her side)
      const u = Math.min(1, Math.max(0, (z - r.z0) / (r.z1 - r.z0))) * (N - 1), a = Math.min(N - 2, Math.floor(u)), f = u - a, g = (k) => P[a * 4 + k] * (1 - f) + P[a * 4 + 4 + k] * f;
      const out = Math.abs(p.getX(i)) - g(0) * Math.pow(Math.min(1, Math.max(0, (y - g(2)) / (g(1) - g(2)))), g(3));
      n++; if (out > 0.02) { bad++; worst = Math.max(worst, out); }
    } });
  ok((n > 0 || S.sole > 0.5) && !bad, `tier ${t}: ${bad} of ${n} points in the sea${bad ? `, by up to ${worst.toFixed(3)} m` : ''}`);
}
process.exit(fails ? 1 : 0);

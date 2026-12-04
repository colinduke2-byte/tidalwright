// Quick smoke: build every ruin site now, print stats and errors. node tests/ruins/smoke.mjs
import { open } from '../zone/harness.mjs';
const h = await open('index-ruins.html', 'play=1');
const out = await h.ev(() => {
  const tw = window.__tw, R = tw.ruins; tw.freeze = true;
  const rows = [];
  for (const r of R.defs) {
    const t0 = performance.now(); R.buildNow(r.d.x, r.d.z, 1);
    rows.push(`${r.d.id} at ${r.d.x.toFixed(0)},${r.d.z.toFixed(0)} g=${tw.world.groundAt(r.d.x, r.d.z).toFixed(1)} state=${r.state} tris=${R.stats.tris[r.d.id]} build=${(performance.now() - t0).toFixed(0)}ms prims=${r.res && r.res.solids.p.length} pickups=${r.res && r.res.pickups.length}`);
  }
  return rows.join('\n');
});
console.log(out); console.log(h.errors.length ? h.errors.join('\n') : 'no console errors'); await h.close();

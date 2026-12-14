// The share of a cabin's walkable sole where E is a given spot: cabins.js spotNear()'s rule (the nearest spot within its
// reach; a spot with zr is a band; the bunk only after dark), sampled every 2 cm across the walk. The sink's look-aft swap
// only trades the stove for the sink, so it is left out. Used by tests/cabin/journal-node.mjs and tests/own/own-node.mjs.
export function eShare(plan, id, night, step = 0.02) {
  const W = plan.walk; let hit = 0, n = 0;
  for (let x = -W.x; x <= W.x + 1e-9; x += step) for (let z = W.z0; z <= W.z1 + 1e-9; z += step) {
    let best = null, bd = 1e9;
    for (const sp of plan.spots) {
      if (sp.id === 'bunk' && !night) continue;
      const dz = sp.zr ? Math.max(0, Math.abs(z - sp.z) - sp.zr) : z - sp.z, d = Math.hypot(x - sp.x, dz);
      if (d < sp.r && d < bd) { bd = d; best = sp; }
    }
    n++; if (best && best.id === id) hit++;
  }
  return n ? hit / n : 0;
}

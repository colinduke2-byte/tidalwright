// PLACEHOLDER (Phase 12, task 1.1): a stand-in for task 1.2's Ringwater generator, so that the package's kinds resolve (the region
// loader imports every kind, and tests/desktop/check.mjs fails on an import that finds no file). Task 1.2 replaces this whole file.
// The islands/ contract: shape(I) is a plain reef ring from the layout's numbers (layout.js: rim, rimW, lagoon, gate, gateW, motu);
// build() adds nothing to draw (the terrain tiles draw the ground from the shape) and buildFar() returns null.
import { N, sm, mix, angDiff, edgeBlend } from '../../../islands/common.js';
import { SHELF } from '../seabed.js';

export const PLACEHOLDER = true;

export function shape(I) {
  const R1 = I.r * 1.6, half = I.rimW / 2, lagoon = -(I.lagoon[0] + I.lagoon[1]) / 2;
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z, d = Math.hypot(dx, dz); if (d > R1) return null;
    const a = Math.atan2(dx, dz), s = d - I.rim;   // s: metres out from the rim line
    let h = s < -half ? mix(-1.2, lagoon + 2 * N(x * 0.004, z * 0.004), sm(-half, -half - 260, s)) : s > half ? mix(-1.2, SHELF - 6, sm(half, half + 320, s)) : -1.2;
    for (const m of I.motu) {   // low sand islets on the rim
      const lm = Math.abs(angDiff(a, m.at)) * I.rim;
      if (lm < m.len / 2) h = Math.max(h, mix(-1.2, 2.4, sm(m.len / 2, m.len / 2 - 100, lm) * sm(half * 0.9, half * 0.3, Math.abs(s))));
    }
    const lg = Math.abs(angDiff(a, I.gate)) * I.rim, k = sm(I.gateW, I.gateW * 0.5, lg) * sm(420, 280, Math.abs(s));   // the Gate
    if (k > 0) h = mix(h, -(I.gateDepth[0] + I.gateDepth[1]) / 2 + N(x * 0.02, z * 0.02), k);
    return edgeBlend(h, d, I.r, SHELF);
  }
  return { height };
}

export function* build(I, ctx) {
  yield 'placeholder';
  return { group: new ctx.THREE.Group(), update() {}, dispose() {}, obstacles: [], landmarks: [{ name: I.name, x: I.x, y: 2, z: I.z }] };
}

export function buildFar() { return null; }

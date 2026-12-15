// PLACEHOLDER (Phase 12, task 1.1): a stand-in for task 1.2's Shearwater Isle generator, so that the package's kinds resolve (the
// region loader imports every kind, and tests/desktop/check.mjs fails on an import that finds no file). Task 1.2 replaces this
// whole file. The islands/ contract: shape(I) is a plain cone from the layout's `top`; build() adds nothing to draw (the terrain
// tiles draw the ground from the shape) and buildFar() returns null.
import { N, profile, edgeBlend } from '../../../islands/common.js';
import { SHELF } from '../seabed.js';

export const PLACEHOLDER = true;

export function shape(I) {
  const R1 = I.r * 1.6, r = I.r;
  const cone = profile([[0, I.top], [0.2 * r, I.top * 0.75], [0.5 * r, 6], [0.6 * r, -0.5], [0.75 * r, -12], [1.2 * r, SHELF + 4]]);
  function height(x, z) {
    const d = Math.hypot(x - I.x, z - I.z); if (d > R1) return null;
    return edgeBlend(cone(d * (1 + 0.06 * N(x * 0.01, z * 0.01))), d, I.r, SHELF);
  }
  return { height };
}

export function* build(I, ctx) {
  yield 'placeholder';
  return { group: new ctx.THREE.Group(), update() {}, dispose() {}, obstacles: [], landmarks: [{ name: I.name, x: I.x, y: I.top, z: I.z }] };
}

export function buildFar() { return null; }

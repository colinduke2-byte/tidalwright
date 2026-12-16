// PLACEHOLDER (Phase 13, task 1.1): a stand-in for task 1.2's Skerries generator, so that the package's kinds resolve (the region
// loader imports every kind, and tests/desktop/check.mjs fails on an import that finds no file). Task 1.2 replaces this whole file.
// The islands/ contract: shape(I) is a plain dome for each rock of the plan (islands/plan.js skerryPlan) and a steep one for
// Puffin Stack, standing on seabed.js's bank (the shape returns null away from the rocks, so Kelp Sound is the seabed's).
// build() adds nothing to draw (the terrain tiles draw the ground from the shape) and buildFar() returns null.
import { profile, mix, sm } from '../../../islands/common.js';
import { seabed } from '../seabed.js';
import { skerryPlan } from './plan.js';

export const PLACEHOLDER = true;

export function shape(I) {
  const P = skerryPlan(I);
  const rocks = P.islets.map((q) => ({ ...q, prof: q.stack
    ? profile([[0, q.top], [q.rad * 0.55, q.top * 0.92], [q.rad, 0], [q.rad * 1.6, -8]])
    : profile([[0, q.top], [q.rad * 0.5, q.top * 0.6], [q.rad, 0], [q.rad * 1.6, -4]]) }));
  function height(x, z) {
    let h = null, sb = null;
    for (const q of rocks) {
      const d = Math.hypot(x - q.x, z - q.z); if (d > q.rad * 2.4) continue;
      if (sb === null) sb = seabed(x, z);
      const v = d < q.rad * 1.6 ? q.prof(d) : mix(q.prof(q.rad * 1.6), sb, sm(q.rad * 1.6, q.rad * 2.4, d));
      h = Math.max(h ?? sb, v, sb);
    }
    return h;
  }
  return { height };
}

export function* build(I, ctx) {
  yield 'placeholder';
  return { group: new ctx.THREE.Group(), update() {}, dispose() {}, obstacles: [], landmarks: [{ name: 'Puffin Stack', x: skerryPlan(I).stack.x, y: 55, z: skerryPlan(I).stack.z }] };
}

export function buildFar() { return null; }

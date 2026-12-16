// PLACEHOLDER (Phase 13, task 1.1): a stand-in for task 1.2's Longfjord generator, so that the package's kinds resolve (the region
// loader imports every kind, and tests/desktop/check.mjs fails on an import that finds no file). Task 1.2 replaces this whole file.
// The islands/ contract: shape(I) is the plan's capsule (islands/plan.js fjordPlan) with plain snowless walls at about 56 degrees
// down to the channel, a flat shelf for Ravenhithe and a 40 m ice front at the head; the channel's water is seabed.js's (the
// shape returns null there). build() adds nothing to draw (the terrain tiles draw the ground from the shape) and buildFar()
// returns null.
import { N, profile, mix, sm } from '../../../islands/common.js';
import { seabed } from '../seabed.js';
import { fjordPlan } from './plan.js';

export const PLACEHOLDER = true;

export function shape(I) {
  const P = fjordPlan(I), R1 = I.r * 1.6, top = I.top ? I.top[1] : 650;
  const land = profile([[0, 0], [150, 70], [600, top * 0.5], [1500, top * 0.8], [3000, top]]);   // by metres inside the coast
  const WALL = 1.5;   // rise per metre out from the channel's edge (about 56 degrees)
  function height(x, z) {
    if (Math.hypot(x - I.x, z - I.z) > R1) return null;
    const e = P.coast(x, z);
    if (e > 250) return null;
    const { s, u } = P.frame(x, z), head = s >= P.len, g = Math.abs(u) - P.halfW(Math.min(s, P.len));
    if (!head && g < 0) return null;   // the channel: seabed.js's water
    if (e > 0) return Math.min(0, mix(0, seabed(x, z), sm(0, 250, e)));   // the shore slope outside the coast
    let h = Math.min(land(-e) * (1 + 0.06 * N(x * 0.004, z * 0.004)), Math.max(0, g) * WALL);
    if (head && g < 0) h = Math.max(h, Math.min(land(-e), P.iceFront.height + (s - P.len) * 0.12));   // the glacier, its front at s = len
    const dt = Math.hypot(x - P.town.x, z - P.town.z);   // Ravenhithe's shelf
    if (g > 0 && dt < 260) h = mix(h, Math.min(h, 6), sm(260, 140, dt));
    return h;
  }
  return { height };
}

export function* build(I, ctx) {
  yield 'placeholder';
  return { group: new ctx.THREE.Group(), update() {}, dispose() {}, obstacles: [], landmarks: [{ name: I.name, x: I.x, y: 300, z: I.z }] };
}

export function buildFar() { return null; }

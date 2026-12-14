// Tidewright: Gullhaven's leading marks (Phase 9, the Wayfinder milestone "Stack in the notch").
// Source: docs/drafts/phase7-wayfinder.md (signs 17 and 18, the old fisher's harbour line, the milestone table, and the review
// note "check that the stack and a cliff notch really line up on the harbour approach, and add a leading line if they don't").
// None of Gullhaven's sea stacks stands on the harbour approach (islands/cliffs.js puts them 72 degrees or more off the bay
// axis), and the downs behind the town show no clear notch from the sea (measured: the skyline over the combe is a low dome).
// So this adds a pair of leading marks on the bay axis, the way real harbours mark a leading line: "the white stack", a
// whitewashed stone daymark on the shingle at the bay head, and "the notch", a white board with a black V cut in it on a
// post up the hill behind the town. Coming in from the sea with the stack standing under the notch, you are on the axis, in
// the middle of the inlet, with clear water from 1.8 km out to the beach (tests/wayfinder/milestones-node.mjs walks the line
// on the real ground).
//
//   const lead = createLeadMarks({ scene, world, player });   // nothing else to call but lead.update(dt) once a frame
//   LEAD                       the numbers (one table): where the two marks stand, which way the line runs
//   leadOffset(x, z)           pure: { s, off, deg } s metres out to sea from the stack along the line, off metres to the side
//                              (+ to starboard coming in), deg how far the stack stands out of the notch as you see it
// Each mark is one merged toon mesh (a few hundred triangles), drawn within LEAD.show metres; both are solid (world.boxes).
import * as THREE from 'three';
import * as P from './poi-props.js';
import { makeToonMaterial } from './shared.js';

// The bay axis of Gullhaven (islands/cliffs.js plan: thB = atan2(-I.x, -I.z), the harbour faces home), from the island centre.
const GX = -1600, GZ = -3300, AX = Math.sin(Math.atan2(1600, 3300)), AZ = Math.cos(Math.atan2(1600, 3300));
const onAxis = (t) => ({ x: +(GX + AX * t).toFixed(2), z: +(GZ + AZ * t).toFixed(2) });

// ───────────────────────────── the numbers (one table, for tuning) ─────────────────────────────
export const LEAD = {
  stack: { ...onAxis(175), h: 9, r: 1.05 },   // 175 m out along the axis: on the shingle (its rubble foot is wet at spring high water), seaward of the waterfront street
  notch: { ...onAxis(40), post: 7, w: 3, hb: 2.6 },   // up the hill, 30 m short of the school, on open ground (23 m up)
  ux: AX, uz: AZ,                              // the line's direction, seaward (toward Driftwood Key)
  show: 4000,                                  // m: the stack is drawn this close
};
LEAD.back = Math.hypot(LEAD.stack.x - LEAD.notch.x, LEAD.stack.z - LEAD.notch.z);   // m from the stack back to the notch

const D2R = Math.PI / 180;
/** Where a point stands against the leading line. Pure (node-tested). */
export function leadOffset(x, z) {
  const dx = x - LEAD.stack.x, dz = z - LEAD.stack.z;
  const s = dx * LEAD.ux + dz * LEAD.uz;                 // out to sea from the stack, along the line
  const off = dx * LEAD.uz - dz * LEAD.ux;               // across it
  // the stack and the notch seen from here: the angle between them (they line up when off = 0)
  const deg = s > 1 ? Math.abs(Math.atan2(off, s) - Math.atan2(off, s + LEAD.back)) / D2R : 90;
  return { s, off, deg };
}

// ───────────────────────────── the stack ─────────────────────────────
const WHITE = '#efece4', POST = '#5a4a3a', WHITE_D = '#dcd8cc', BAND = '#2b2b2e', RUBBLE = '#8f8a7e';
/** The daymark in its own frame (y up from its foot). A rubble plinth, a whitewashed tapering shaft, a black band and a cap. */
export function stackBatch(h = LEAD.stack.h, r = LEAD.stack.r) {
  const b = new P.Batch();
  b.add(P.cylG(), 0, 0.2, 0, { sx: r * 3.4, sy: 1.0, sz: r * 3.4, color: RUBBLE, jitter: 0.1 });
  for (const [a, d] of [[0.3, 1.5], [2.1, 1.6], [4.2, 1.45]]) b.add(P.boxG(), Math.cos(a) * r * d, 0.55, Math.sin(a) * r * d, { sx: 0.7, sy: 0.4, sz: 0.55, ry: a, color: RUBBLE, jitter: 0.15 });
  const seg = 3, sh = (h - 1.6) / seg;   // the shaft in three courses, each a little narrower
  for (let i = 0; i < seg; i++) b.add(P.cylG(), 0, 0.7 + sh * (i + 0.5), 0, { sx: r * 2 * (1 - 0.09 * i), sy: sh + 0.02, sz: r * 2 * (1 - 0.09 * i), color: i % 2 ? WHITE_D : WHITE, jitter: 0.02 });
  const top = 0.7 + sh * seg;
  b.add(P.cylG(), 0, top - 1.3, 0, { sx: r * 1.68, sy: 1.0, sz: r * 1.68, color: BAND, jitter: 0.02 });   // the band: easy to pick out against the white houses
  b.add(P.coneG(), 0, top + 0.45, 0, { sx: r * 1.7, sy: 0.9, sz: r * 1.7, color: WHITE, jitter: 0.02 });
  return b;
}
/** The rear mark in its own frame, facing the sea (+z toward Driftwood Key once turned): a post, a white board, a black V. */
export function notchBatch(N = LEAD.notch) {
  const b = new P.Batch(), yb = N.post + N.hb / 2;
  b.add(P.boxG(), 0, 0.35, 0, { sx: 1.2, sy: 0.7, sz: 1.2, color: RUBBLE, jitter: 0.12 });
  b.add(P.boxG(), 0, (N.post + N.hb) / 2, -0.12, { sx: 0.28, sy: N.post + N.hb, sz: 0.28, color: POST, jitter: 0.03 });
  b.add(P.boxG(), 0, yb, 0.05, { sx: N.w, sy: N.hb, sz: 0.12, color: WHITE, jitter: 0.02 });
  // the V: two black bars meeting low in the middle of the board
  const vh = N.hb * 0.75, vw = N.w * 0.32, L = Math.hypot(vw, vh), a = Math.atan2(vh, vw);
  b.add(P.boxG(), -vw / 2, yb + N.hb / 2 - vh / 2 - 0.12, 0.13, { sx: L, sy: 0.34, sz: 0.04, rz: -a, color: BAND, jitter: 0.01 });
  b.add(P.boxG(), vw / 2, yb + N.hb / 2 - vh / 2 - 0.12, 0.13, { sx: L, sy: 0.34, sz: 0.04, rz: a, color: BAND, jitter: 0.01 });
  return b;
}
export function stackMesh(b = stackBatch()) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.setIndex(new THREE.Uint16BufferAttribute(b.idx, 1));
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, makeToonMaterial({ vertexColors: true }));
  m.castShadow = false; m.receiveShadow = true; m.name = 'lead-stack';
  return m;
}
export function notchMesh() { const m = stackMesh(notchBatch()); m.name = 'lead-notch'; return m; }

// ───────────────────────────── in the game ─────────────────────────────
export function createLeadMarks({ scene, world, player = null } = {}) {
  const S = LEAD.stack, N = LEAD.notch;
  const G = (x, z) => { const g = world && world.groundAt ? world.groundAt(x, z) : 0; return Number.isFinite(g) ? g : 0; };
  // each foot sits on the lowest ground under it, so no side floats
  const foot = (x, z, r) => Math.min(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([dx, dz]) => G(x + dx, z + dz))) - 0.15;
  const stack = stackMesh(), notch = notchMesh();
  stack.position.set(S.x, foot(S.x, S.z, 1.6), S.z);
  notch.position.set(N.x, foot(N.x, N.z, 0.6), N.z);
  notch.rotation.y = Math.atan2(LEAD.ux, LEAD.uz);   // the board's face (+z) turned to look down the line, out to sea
  const marks = [stack, notch];
  for (const m of marks) { m.visible = false; if (scene) scene.add(m); }
  // solid for walkers, like the carved stones (boxes over the plinth and the post's foot)
  if (world && Array.isArray(world.boxes) && !world.boxes.some((b) => b.lead)) {
    world.boxes.push({ x: S.x, z: S.z, hw: S.r * 1.5, hd: S.r * 1.5, rot: 0, lead: 'stack' }, { x: N.x, z: N.z, hw: 0.6, hd: 0.6, rot: 0, lead: 'notch' });
  }
  let acc = 1;
  function update(dt) {
    acc += dt || 0; if (acc < 0.5) return; acc = 0;
    const f = player && player.position ? player.position : { x: 0, z: 0 };
    const on = Math.hypot(f.x - S.x, f.z - S.z) < LEAD.show;
    for (const m of marks) m.visible = on;
  }
  return { update, marks, sites: () => marks.map((m) => ({ name: m.name, x: m.position.x, y: m.position.y, z: m.position.z, visible: m.visible })) };
}

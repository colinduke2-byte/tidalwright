// Tidewright: leafy foliage. Trees and bushes used to be built from squashed rock blobs: from a boat 20 m off they read as flat,
// dark green slabs. This module builds them from many small cut-out leaf cards instead, in the toon style of the game:
//   - cards: quads laid over the surface of a leaf mass (cluster) or along a palm frond (frond). A card carries a sprig of leaves,
//     cut out by its alpha, so the outline of a mass is broken and leafy and the sky shows between the leaves.
//   - tone: every card has its own shade, the inside of a mass is darker (cheap ambient occlusion), tops are lighter.
//   - light: the normals of a mass are those of its rounded envelope, not of the single card, so a crown shades like one soft
//     body (toon bands across the whole crown) rather than a pile of flat quads. At night a cool lift keeps it from going black.
//   - sway: the wind bends the masses (weight per vertex, as before) and flutters the cards a little.
//   - level of detail: the leaf textures are mip-mapped and the cut-out threshold falls with distance, so far crowns thicken
//     into soft masses instead of shimmering. No geometry switch, so no popping; the cards cost fewer triangles than the blobs did.
// The sprigs are drawn once, in code, into a small atlas (no image file, no canvas: it also runs in node).
//   foliageMaterial(key, onShader?)  -> { mat, depth }   toon material (double sided) and its shadow-pass twin (leafy shadows)
//   cluster(b, o), frond(b, o), core(...)               add cards to a shore.js Builder; b.geometry(true) then carries aLf
import * as THREE from 'three';
import { SHARED, makeToonMaterial } from './shared.js';
import { mulberry } from './islands/common.js';

const V3 = THREE.Vector3;
const AW = 512, AH = 1024;
/** Atlas cells in pixels: x, y, w, h. Texture v runs with the row index (row 0 is v = 0). */
export const CELLS = {
  twig: [0, 0, 256, 256],        // a branchlet with paired oval leaves (mangrove, trees)
  rosette: [256, 0, 256, 256],   // a round clump of broad leaves
  frond: [0, 256, 128, 256],     // a pinnate palm frond, base at the top row of the cell, tip at the bottom
  frond2: [128, 256, 128, 256],  // a sparser, wider-spaced frond (ferns)
  bushy: [256, 256, 256, 256],   // many small leaves (shrubs, pines)
  // Phase 8 (plants): the Caribbean species (flora.js)
  round: [0, 512, 256, 256],     // big round leathery leaves on a stem (sea grape)
  glossy: [256, 512, 256, 256],  // alternate elliptic leaves, a pale shine down each (manchineel, bay rum, black mangrove)
  paddle: [0, 768, 128, 256],    // one long paddle leaf with a mid rib and a few tears, base at the top row (heliconia)
  fern3: [128, 768, 128, 256],   // a finely cut, twice-divided frond, base at the top row (tree fern)
  notch: [256, 768, 128, 128],   // a runner with notched two-lobed leaves (beach morning glory)
  succ: [384, 768, 128, 128],    // fat little leaves along creeping stems (sea purslane)
  spoon: [256, 896, 128, 128],   // thick spoon-shaped leaves in a rosette (beach naupaka)
  pinnate: [384, 896, 128, 128], // a compound leaf: leaflets in pairs along a stalk (gumbo-limbo)
};
let TEX = null;
function drawLeaf(d, cell, px, py, ang, L, W, tone) {
  const [cx, cy, cw, ch] = cell, ca = Math.cos(ang), sa = Math.sin(ang), pad = 3;
  const x0 = Math.max(cx + pad, Math.floor(Math.min(px, px + ca * L) - W - 1)), x1 = Math.min(cx + cw - pad - 1, Math.ceil(Math.max(px, px + ca * L) + W + 1));
  const y0 = Math.max(cy + pad, Math.floor(Math.min(py, py + sa * L) - W - 1)), y1 = Math.min(cy + ch - pad - 1, Math.ceil(Math.max(py, py + sa * L) + W + 1));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = x + 0.5 - px, dy = y + 0.5 - py, a = dx * ca + dy * sa, b = -dx * sa + dy * ca;
    if (a < 0 || a > L) continue;
    const t = a / L, hw = W * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.8) + 0.4, e = Math.abs(b) / hw;
    if (e > 1) continue;
    let g = tone * (0.9 + 0.12 * t);                       // a little lighter toward the tip
    if (Math.abs(b) < 0.9 && t < 0.92) g *= 1.14;          // mid vein
    else if (e > 0.8) g *= 0.74;                           // dark outline where leaves overlap (the toon look)
    else g *= 1.0 - 0.1 * e;
    const o = (y * AW + x) * 4, v = Math.max(0, Math.min(255, g * 255)) | 0;
    d[o] = v; d[o + 1] = v; d[o + 2] = v; d[o + 3] = 255;
  }
}
function drawLine(d, cell, x0, y0, x1, y1, w, tone) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
  for (let i = 0; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n;
    for (let yy = -w; yy <= w; yy++) for (let xx = -w; xx <= w; xx++) {
      const X = Math.round(x + xx), Y = Math.round(y + yy);
      if (X < cell[0] + 3 || X >= cell[0] + cell[2] - 3 || Y < cell[1] + 3 || Y >= cell[1] + cell[3] - 3) continue;
      const o = (Y * AW + X) * 4, v = (tone * 255) | 0; d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255;
    }
  }
}
/** A round leaf (sea grape): a near-circle, notched at the stalk, with a pale mid vein and a few side veins. */
function drawRound(d, cell, px, py, R, tone) {
  const [cx, cy, cw, ch] = cell, pad = 3;
  for (let y = Math.max(cy + pad, Math.floor(py - R - 1)); y <= Math.min(cy + ch - pad - 1, Math.ceil(py + R + 1)); y++) for (let x = Math.max(cx + pad, Math.floor(px - R - 1)); x <= Math.min(cx + cw - pad - 1, Math.ceil(px + R + 1)); x++) {
    const dx = x + 0.5 - px, dy = y + 0.5 - py, e = Math.hypot(dx, dy) / R, a = Math.atan2(dx, dy);
    if (e > 1 - 0.18 * Math.exp(-a * a * 30)) continue;                  // the notch where the stalk joins (at +y)
    let g = tone * (1.0 - 0.12 * e);
    if (Math.abs(dx) < 1.0 && dy > -R * 0.9) g *= 1.18;                 // mid vein
    else if (Math.abs(Math.abs(dx) * 0.8 - (dy + R * 0.2) * 0.5 - Math.round((Math.abs(dx) * 0.8 - (dy + R * 0.2) * 0.5) / (R * 0.32)) * R * 0.32) < 0.8 && e < 0.85) g *= 1.1;   // side veins
    if (e > 0.9) g *= 0.84;                                             // dark rim (the toon outline)
    const o = (y * AW + x) * 4, v = Math.max(0, Math.min(255, g * 255)) | 0; d[o] = v; d[o + 1] = v; d[o + 2] = v; d[o + 3] = 255;
  }
}
function drawPhase8(d, r) {
  // round: a spray of a dozen round leaves on a forked twig (sea grape; with five big ones a bush looked like a heap of scales)
  { const c = CELLS.round, [cx, cy, cw, ch] = c;
    drawLine(d, c, cx + cw * 0.5, cy + ch * 0.96, cx + cw * 0.5, cy + ch * 0.5, 1, 0.5);
    for (const [u, v] of [[0.2, 0.3], [0.82, 0.28], [0.5, 0.12]]) drawLine(d, c, cx + cw * 0.5, cy + ch * 0.62, cx + cw * u, cy + ch * v, 1, 0.5);
    const L = [[0.5, 0.13, 0.125], [0.27, 0.17, 0.13], [0.74, 0.16, 0.135], [0.13, 0.36, 0.12], [0.88, 0.37, 0.115], [0.38, 0.33, 0.14], [0.65, 0.35, 0.145], [0.2, 0.58, 0.14], [0.82, 0.6, 0.135], [0.5, 0.54, 0.15], [0.34, 0.76, 0.135], [0.68, 0.79, 0.14], [0.13, 0.8, 0.1]];
    for (const [u, v, R] of L) drawRound(d, c, cx + cw * u, cy + ch * v, cw * R * 0.96, 0.7 + r() * 0.42);
  }
  // glossy: a twig with alternate elliptic leaves, each with a pale shine along it
  { const c = CELLS.glossy, [cx, cy, cw, ch] = c, bx = cx + cw * 0.5, by = cy + ch * 0.95, tx = cx + cw * 0.48, ty = cy + ch * 0.12;
    drawLine(d, c, bx, by, tx, ty, 1, 0.45);
    for (let k = 0; k < 9; k++) {
      const s = 0.08 + k / 9 * 0.85, px = bx + (tx - bx) * s, py = by + (ty - by) * s, sd = k & 1 ? 1 : -1, L = cw * (0.36 - 0.12 * s) * (0.9 + r() * 0.2);
      drawLeaf(d, c, px, py, -Math.PI / 2 + sd * (0.75 + r() * 0.35), L, L * 0.27, 0.8 + r() * 0.25);
    }
    drawLeaf(d, c, tx, ty + 6, -Math.PI / 2, cw * 0.3, cw * 0.08, 1.0);
  }
  // paddle: one long leaf, the base at the top; the blade torn into strips at a few places (wind tears, as on heliconia and banana)
  { const c = CELLS.paddle, [cx, cy, cw, ch] = c, mx = cx + cw * 0.5;
    for (let y = cy + 6; y < cy + ch - 4; y++) {
      const t = (y - cy - 6) / (ch - 10), hw = cw * 0.42 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.03)), 0.55);
      const tear = [0.35, 0.52, 0.7, 0.83].some((q, i) => Math.abs(t - q) < 0.006 && ((i + (y & 1)) & 1));
      for (let x = Math.floor(mx - hw); x <= Math.ceil(mx + hw); x++) {
        if (x < cx + 3 || x >= cx + cw - 3) continue;
        const e = Math.abs(x + 0.5 - mx) / Math.max(1, hw); if (e > 1 || (tear && e > 0.2)) continue;
        let g = (0.85 + 0.1 * t) * (1 - 0.12 * e);
        if (Math.abs(x + 0.5 - mx) < 1.5) g *= 1.22; else if (((x - mx) * 0.4 + (y - cy) * 0.6) % 9 < 1) g *= 1.06;   // rib, oblique side veins
        if (e > 0.9) g *= 0.75;
        const o = (y * AW + x) * 4, v = Math.max(0, Math.min(255, g * 255)) | 0; d[o] = v; d[o + 1] = v; d[o + 2] = v; d[o + 3] = 255;
      }
    }
  }
  // fern3: a rachis down the middle, pinnae both sides, each pinna itself cut into little lobes (base at the top)
  { const c = CELLS.fern3, [cx, cy, cw, ch] = c, mx = cx + cw * 0.5, top = cy + 5, bot = cy + ch - 6;
    drawLine(d, c, mx, top, mx, bot, 1, 0.5);
    for (let k = 0; k < 18; k++) {
      const t = k / 18, py = top + 6 + (bot - top - 14) * t, env = Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * t)), 0.7), L = cw * 0.47 * env;
      for (const sd of [-1, 1]) {
        const ang = Math.PI / 2 - sd * (1.2 - 0.35 * t), ca = Math.cos(ang), sa = Math.sin(ang);
        drawLine(d, c, mx, py, mx + ca * L, py + sa * L, 0, 0.55);
        for (let j = 1; j < 7; j++) { const q = j / 7, qx = mx + ca * L * q, qy = py + sa * L * q, ll = L * 0.22 * (1 - q * 0.7); for (const s2 of [-1, 1]) drawLeaf(d, c, qx, qy, ang + s2 * 1.1, ll, ll * 0.42, 0.78 + r() * 0.3); }
      }
    }
  }
  // notch: a runner across the cell with two-lobed leaves on long stalks (beach morning glory)
  { const c = CELLS.notch, [cx, cy, cw, ch] = c;
    drawLine(d, c, cx + 6, cy + ch * 0.62, cx + cw - 6, cy + ch * 0.5, 1, 0.5);
    for (let k = 0; k < 4; k++) {
      const u = 0.15 + k * 0.23, px = cx + cw * u, py = cy + ch * (0.62 - 0.12 * u), sd = k & 1 ? -1 : 1, lx = px + 4, ly = py - sd * ch * 0.22;
      drawLine(d, c, px, py, lx, ly, 0, 0.55);
      for (const s2 of [-1, 1]) drawLeaf(d, c, lx, ly, -Math.PI / 2 * sd + s2 * 0.55, cw * 0.17, cw * 0.09, 0.82 + r() * 0.22);   // the two lobes
    }
  }
  // succ: creeping stems with fat, blunt, paired leaves (sea purslane)
  { const c = CELLS.succ, [cx, cy, cw, ch] = c;
    for (let s = 0; s < 3; s++) {
      const a0 = -0.4 + s * 0.4, x0 = cx + cw * 0.1, y0 = cy + ch * (0.3 + s * 0.22);
      drawLine(d, c, x0, y0, x0 + Math.cos(a0) * cw * 0.8, y0 + Math.sin(a0) * cw * 0.25, 0, 0.6);
      for (let k = 0; k < 7; k++) { const q = (k + 0.5) / 7, px = x0 + Math.cos(a0) * cw * 0.8 * q, py = y0 + Math.sin(a0) * cw * 0.25 * q; for (const sd of [-1, 1]) drawLeaf(d, c, px, py, a0 + sd * 1.2, cw * 0.11, cw * 0.05, 0.85 + r() * 0.25); }
    }
  }
  // spoon: thick spoon-shaped leaves out of one point (beach naupaka)
  { const c = CELLS.spoon, [cx, cy, cw, ch] = c, mx = cx + cw * 0.5, my = cy + ch * 0.5;
    for (let k = 0; k < 11; k++) { const a = k / 11 * 6.283 + r() * 0.3, L = cw * (0.3 + r() * 0.12); drawLeaf(d, c, mx, my, a, L, L * 0.3, 0.75 + (k % 3) * 0.1 + r() * 0.1); }
  }
  // pinnate: a stalk with seven pairs of slim leaflets, light between them, and one at the tip (gumbo-limbo; five broad pairs lay on one another like scales)
  { const c = CELLS.pinnate, [cx, cy, cw, ch] = c, mx = cx + cw * 0.5;
    drawLine(d, c, mx, cy + ch * 0.95, mx, cy + ch * 0.12, 0, 0.5);
    for (let k = 0; k < 7; k++) { const py = cy + ch * (0.86 - k * 0.107); for (const sd of [-1, 1]) drawLeaf(d, c, mx, py, -Math.PI / 2 + sd * 1.1, cw * 0.36, cw * 0.043, 0.8 + r() * 0.25); }
    drawLeaf(d, c, mx, cy + ch * 0.2, -Math.PI / 2, cw * 0.2, cw * 0.05, 1.0);
  }
}
function buildAtlas() {
  const d = new Uint8Array(AW * AH * 4), r = mulberry(8810);
  for (let i = 0; i < AW * AH; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 205; d[i * 4 + 3] = 0; }   // transparent texels keep a leaf grey so mips do not fringe dark
  // twig: a curved stem with paired leaves, a terminal leaf, and a few short ones at the base
  { const c = CELLS.twig, [cx, cy, cw, ch] = c;
    const bx = cx + cw * 0.5, by = cy + ch * 0.93, tx = cx + cw * 0.52, ty = cy + ch * 0.2;
    drawLine(d, c, bx, by, tx, ty, 1, 0.5);
    for (let k = 0; k < 5; k++) {
      const s = k / 5 * 0.85 + 0.05, px = bx + (tx - bx) * s + Math.sin(s * 3) * 6, py = by + (ty - by) * s, L = cw * (0.31 - 0.07 * s) * (0.9 + r() * 0.2), W = L * 0.3;
      for (const sd of [-1, 1]) drawLeaf(d, c, px, py + sd * 5, -Math.PI / 2 + sd * (0.6 + r() * 0.4) , L, W, 0.78 + r() * 0.3);
    }
    drawLeaf(d, c, tx, ty + 8, -Math.PI / 2, cw * 0.26, cw * 0.085, 1.0);
  }
  // rosette: broad leaves out of one point, long ones behind short ones
  { const c = CELLS.rosette, [cx, cy, cw, ch] = c, mx = cx + cw * 0.5, my = cy + ch * 0.55;
    for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2 + r() * 0.5, L = cw * (0.2 + r() * 0.17); drawLeaf(d, c, mx + Math.cos(a) * 6, my + Math.sin(a) * 6, a, L, L * 0.36, 0.7 + (k & 3) * 0.1 + r() * 0.12); }
    for (let k = 0; k < 3; k++) { const a = r() * 6.28, L = cw * 0.16; drawLeaf(d, c, mx, my, a, L, L * 0.4, 1.0); }
  }
  // fronds: a rib down the middle (base at the top of the cell), leaflet pairs sweeping toward the tip
  for (const [c, N, wide, spread] of [[CELLS.frond, 22, 1.0, 0.5], [CELLS.frond2, 11, 1.5, 0.6]]) {
    const [cx, cy, cw, ch] = c, mx = cx + cw * 0.5, top = cy + 5, bot = cy + ch - 6;
    drawLine(d, c, mx, top, mx, bot, 1, 0.55);
    for (let k = 0; k < N; k++) {
      const t = k / N, py = top + 4 + (bot - top - 12) * t, env = Math.pow(Math.sin(Math.PI * (0.12 + 0.88 * t)), 0.6), L = cw * spread * env * (0.9 + r() * 0.2), W = (cw * 0.032 + 0.7) * wide * (1 - 0.3 * t);
      for (const sd of [-1, 1]) drawLeaf(d, c, mx, py, Math.PI / 2 - sd * (1.05 - 0.45 * t + (r() - 0.5) * 0.1), L, W, 0.8 + r() * 0.3);
    }
  }
  // bushy: many small leaves in a loose disc
  { const c = CELLS.bushy, [cx, cy, cw, ch] = c;
    for (let k = 0; k < 90; k++) {
      const a = r() * 6.28, rr = Math.sqrt(r()) * cw * 0.36, px = cx + cw * 0.5 + Math.cos(a) * rr, py = cy + ch * 0.5 + Math.sin(a) * rr, L = cw * (0.1 + r() * 0.07);
      drawLeaf(d, c, px, py, r() * 6.28, L, L * 0.4, 0.62 + r() * 0.5);
    }
  }
  drawPhase8(d, r);
  const t = new THREE.DataTexture(d, AW, AH, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.name = 'tw-leaf-atlas'; t.needsUpdate = true;
  return t;
}
export function leafAtlas() { return TEX || (TEX = buildAtlas()); }

// ───────────────────────── materials ─────────────────────────
/**
 * The wind in the leaves (Phase 8): x, y the direction the wind blows TOWARD (unit, world x and z), z its strength (1 = the fair 7 m/s
 * breeze). The default (0, 0, 1) is the old look exactly. trails.js (the plants runtime) writes it every frame from ocean.wind.
 */
export const FOLIAGE_WIND = { value: new THREE.Vector3(0, 0, 1) };
const SWAY_VS = `#include <begin_vertex>
  #ifdef USE_INSTANCING
    float twPh = uTime * 1.3 + instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.3 + transformed.x * 0.2;
    vec3 twWl = (vec4(uLfWind.x, 0.0, uLfWind.y, 0.0) * instanceMatrix).xyz;   // the wind's direction in the plant's own frame
    float twGx = instanceMatrix[3].x, twGz = instanceMatrix[3].z;
  #else
    float twPh = uTime * 1.3 + transformed.x * 0.35 + transformed.z * 0.3;
    vec3 twWl = (vec4(uLfWind.x, 0.0, uLfWind.y, 0.0) * modelMatrix).xyz;
    float twGx = modelMatrix[3].x + transformed.x, twGz = modelMatrix[3].z + transformed.z;
  #endif
  // more wind, more toss (a calm leaves a slow breathing; a gale shakes the crowns), and a lean down the wind that comes and goes in
  // gusts rolling across the island (the gust front moves with the wind)
  float twK = clamp(uLfWind.z, 0.25, 3.0), twAmp = mix(0.55, 1.0, clamp(twK, 0.0, 1.0)) + max(0.0, twK - 1.0) * 0.45;
  float twGust = 0.6 + 0.4 * sin(uTime * 0.9 - (twGx * uLfWind.x + twGz * uLfWind.y) * 0.045);
  twWl = twWl / max(1e-4, dot(twWl, twWl)) * length(twWl);
  transformed += twWl * aSway * max(0.0, twK - 1.0) * 1.1 * twGust;
  transformed.x += (sin(twPh) * aSway * 0.8 + sin(twPh * 2.3) * aSway * 0.15) * twAmp;
  transformed.z += cos(twPh * 0.9) * aSway * 0.5 * twAmp;
  // leaf flutter: the cards (not the solid core) shiver a little, each at its own pace
  transformed += vec3(sin(uTime * 3.1 + transformed.z * 5.0 + transformed.y * 2.0), cos(uTime * 2.6 + transformed.x * 4.0), sin(uTime * 2.9 + transformed.y * 3.0 + transformed.x * 2.0)) * (aLf.z * (0.012 + aSway * 0.35));`;
/**
 * Plants between the lens and the walker open up: a round window about him, narrower toward the lens, that moves with the two of them (so nothing
 * pops, and a thicket closes again behind him). Worked out at each pixel, and only for what stands nearer than he does: at the corners of the
 * leaves a big leaf close to the lens kept its corners outside the window and hid him whole. The dark hearts of the leaf masses go CORE m before the
 * leaves round them, so none is left hanging in the air. The shadows keep the whole plant.
 * near [a, b]: what is within a metres of the lens is gone as well, and thins out up to b (cards and cores only: aLf; a third entry: everything). solids: open the wood too; sight false: only the lens's own room (the grass).
 */
const CORE = 0.7;
export function openSight(sh, near = null, solids = true, sight = true) {
  const lf = (near && !near[2]) || !solids, n = (k) => near[k].toFixed(2);   // (lf: the geometry says which are leaves, aLf)
  sh.uniforms.uSee = SHARED.see;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vSee;').replace('#include <fog_vertex>', `#include <fog_vertex>\n    vSee = ${lf ? 'aLf.z' : '1.0'};`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uSee;\nvarying float vSee;')
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
    { vec3 sv = vTwWorld - cameraPosition; float s2 = dot(sv, sv);
      if (s2 < 900.0) { float see = 1.0, sc = vSee > 1.5 ? ${CORE.toFixed(2)} : 0.0;
        ${near ? `${near[2] ? '' : 'if (vSee > 0.5) '}see = smoothstep(${n(0)}, ${n(1)}, sqrt(s2) - sc);` : ''}
        ${!sight ? '' : `if (uSee.w > 0.0${solids ? '' : ' && vSee > 0.5'}) { vec3 sx = uSee.xyz - cameraPosition; float sd = max(length(sx), 0.01), su = dot(sv, sx) / sd;
          if (su < sd - 0.1) { float sk = clamp(su / sd, 0.0, 1.0), so = smoothstep(mix(0.5, 1.15, sk), mix(1.2, 1.95, sk), sqrt(max(0.0, s2 - su * su)) - sc);
            see = min(see, max(max(so, smoothstep(sd - 0.9, sd - 0.1, su)), 1.0 - uSee.w)); } }`}
        if (see < 0.99 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) > see * 1.25 - 0.2) discard; } }`);
}
const VS_DECL = '#include <common>\nattribute float aSway;\nattribute vec3 aLf;\nuniform float uTime;\nuniform vec3 uLfWind;\nvarying vec3 vLf;';

/** The shadow-pass twin of a leaf material: the same cut-out and sway, so crowns throw leafy shadows, not card shaped ones. */
function depthTwin() {
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  dm.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = SHARED.time; sh.uniforms.uLeafTex = { value: leafAtlas() }; sh.uniforms.uLfWind = FOLIAGE_WIND;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VS_DECL).replace('#include <begin_vertex>', SWAY_VS + '\nvLf = aLf;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uLeafTex;\nvarying vec3 vLf;')
      .replace('void main() {', 'void main() {\n  if (vLf.z > 0.5 && vLf.z < 1.5 && texture2D(uLeafTex, vLf.xy).a < 0.45) discard;');
  };
  dm.customProgramCacheKey = () => 'tw-leaf-depth';
  return dm;
}
const MATS = new Map();
/**
 * A leaf material. key names it (and the shader program); onShader(sh) adds to the shader (the mangroves' canopy cut-away).
 * nearFade [a, b]: foliage (cards and cores, not other solids) within a metres of the camera is gone, and thins out up to b metres.
 * Geometry must carry color (tone), aSway (wind weight), aLf (atlas uv, leaf flag) and normals (the rounded envelope).
 */
export function foliageMaterial(key, onShader, nearFade = [1.0, 3.0]) {
  let m = MATS.get(key); if (m) return m;
  const mat = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key, onShader: (sh) => {
    sh.uniforms.uLeafTex = { value: leafAtlas() }; sh.uniforms.uNight = SHARED.night; sh.uniforms.uLfWind = FOLIAGE_WIND;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VS_DECL).replace('#include <begin_vertex>', SWAY_VS + '\nvLf = aLf;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uLeafTex;\nuniform float uNight;\nvarying vec3 vLf;')
      // a double sided card must not flip the rounded normal on its back
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''))
      .replace('#include <color_fragment>', `#include <color_fragment>
        float lfLeaf = step(0.5, vLf.z) * step(vLf.z, 1.5);   // 1: a leaf card; 2: the solid core of a leaf mass; 0: any other solid
        if (lfLeaf > 0.5) {
          vec4 lt = texture2D(uLeafTex, vLf.xy);
          float lfD = length(vTwWorld - cameraPosition);
          if (lt.a < mix(0.5, 0.3, smoothstep(25.0, 130.0, lfD))) discard;   // far crowns thicken instead of shimmering

          diffuseColor.rgb *= lt.rgb;
        }
        // the solid heart of a leaf mass, seen from under a tree or between its cards: it carries the leaves' own drawing, and where it turns
        // away from the eye it is cut out along them, so what shows of it is foliage and not a dark slab (not the mangroves': they have their own)
        ${key.startsWith('mangrove-canopy') ? '' : `if (vLf.z > 1.5) { float gz = abs(dot(normalize(vTwNormal), normalize(vTwWorld - cameraPosition))), hd = length(vTwWorld - cameraPosition);
          vec3 an = abs(vTwNormal); vec2 q = (an.y > 0.6 ? vTwWorld.xz : an.x > an.z ? vTwWorld.zy : vTwWorld.xy) * 0.75, hf = fract(q);
          vec4 lt = textureGrad(uLeafTex, vec2(0.5 + 0.5 * hf.x, 0.25 + 0.25 * hf.y), dFdx(q) * vec2(0.5, 0.25), dFdy(q) * vec2(0.5, 0.25));
          if (lt.a < 0.42 && gz < 0.45 * (1.0 - smoothstep(50.0, 90.0, hd))) discard;
          diffuseColor.rgb *= mix(vec3(0.6), lt.rgb * 1.2, smoothstep(0.2, 0.6, lt.a)); }`}`)
      .replace('#include <opaque_fragment>', `
        // night: a cool, faint lift (moon and sky glow on the leaves), stronger on the upper side, so a crown is never a black wall (but no brighter than the ground it stands on: at twice this palms glowed green)
        { float lfUp = clamp(vTwNormal.y * 0.5 + 0.5, 0.0, 1.0);
          outgoingLight += diffuseColor.rgb * vec3(0.08, 0.11, 0.13) * (${key === 'tw-groundlife' ? '0.0' : '0.8'} * uNight * (0.35 + 0.65 * lfUp) * (0.55 + 0.45 * lfLeaf)); }
        // by moonlight the eye loses colour, green first: leaves and grass go towards a grey blue (lamps, added after this, give it back), and the grass, whose
        // every blade is lit as if it lay flat, keeps to the light of the ground it grows from (it shone mint, brighter than the man standing in it)
        outgoingLight = mix(outgoingLight, dot(outgoingLight, vec3(0.25, 0.6, 0.15)) * vec3(0.66, 0.93, 1.3), 0.42 * uNight)${key === 'tw-groundlife' ? ' * (1.0 - 0.38 * uNight)' : ''};
        // by day: sunlight coming through the leaves when you look toward the sun
        { vec3 lfV = normalize(vTwWorld - cameraPosition); float lfB = pow(clamp(dot(lfV, SHARED_SUN), 0.0, 1.0), 4.0) * (1.0 - uNight);
          outgoingLight += diffuseColor.rgb * vec3(0.55, 0.5, 0.12) * lfB * 0.5 * lfLeaf; }
        #include <opaque_fragment>`.replace('SHARED_SUN', 'uLfSun'));
    sh.uniforms.uLfSun = SHARED.sunDir;
    sh.fragmentShader = sh.fragmentShader.replace('uniform float uNight;', 'uniform float uNight;\nuniform vec3 uLfSun;');
    openSight(sh, nearFade, key !== 'tw-props', key !== 'tw-groundlife');   // (tw-props: its solids are the jetty, the boulders and the hut)
    if (onShader) onShader(sh);
  } });
  mat.customProgramCacheKey = () => 'tw-leaf3-' + key;
  const depth = depthTwin();
  MATS.set(key, m = { mat, depth });
  return m;
}

// ───────────────────────── geometry ─────────────────────────
const _c = new THREE.Color(), _a = new V3(), _b = new V3(), _n = new V3(), _u = new V3(), _w = new V3(), _p = new V3();
const lerp = (a, b, t) => a + (b - a) * t;
function pad(b) { const n = b.pos.length / 3; while (b.lf.length < n * 3) b.lf.push(0, 0, 0); while (b.nrm.length < n * 3) b.nrm.push(0, 0, 0); }
function vert(b, p, col, sway, u, v, nx, ny, nz) {
  b.pos.push(p.x, p.y, p.z); b.col.push(col.r, col.g, col.b); b.sway.push(sway); b.lf.push(u, v, 1); b.nrm.push(nx, ny, nz);
}
function cellUV(cell, s, t) { const [x, y, w, h] = cell; return [(x + 2 + s * (w - 4)) / AW, (y + 2 + t * (h - 4)) / AH]; }

/**
 * Cover an ellipsoidal leaf mass with n cards. o: c (V3 centre), rx, ry, rz (radii, m), n, size [min, max] (card edge, m), cells (CELLS keys),
 * col(p, t) -> Color (p: vertex position, t: 0..1 per card), sway(p) -> weight, belly (0..1: how much of the underside is left bare, default 0.5),
 * hole (0..1: share of cards placed deeper inside, default 0.3), reach (default 1; less keeps the outer cards rooted in the mass, none hanging in the air beside it), rng (the builder's).
 */
export function cluster(b, o) {   // at(i) -> [dx, dy, dz, nz]: where card i lies on the unit envelope (nz: how far it faces along z), instead of anywhere (a clipped hedge)
  pad(b);
  const rng = o.rng || b.rng, cells = (o.cells || ['twig', 'rosette']).map((k) => CELLS[k]), belly = o.belly ?? 0.5, deep = o.hole ?? 0.3;
  const { c, rx, ry, rz } = o;
  for (let i = 0; i < o.n; i++) {
    let dy = rng() * 2 - 1; const ph = rng() * Math.PI * 2, rr0 = Math.sqrt(1 - dy * dy);
    if (dy < 0) dy *= 1 - belly;                                         // few cards under the mass
    const dx = Math.cos(ph) * rr0, dz = Math.sin(ph) * rr0, depth = rng() < deep ? 0.35 + 0.35 * rng() : (0.75 + 0.3 * rng()) * (o.reach ?? 1);
    _p.set(c.x + dx * rx * depth, c.y + dy * ry * depth, c.z + dz * rz * depth);
    if (o.at) { const q = o.at(i); _p.set(c.x + q[0] * rx, c.y + q[1] * ry, c.z + q[2] * rz); _n.set(q[0] / rx, q[1] / ry, q[3] || 0).normalize(); } else
    _n.set(dx / rx, dy / ry, dz / rz).normalize();                        // the envelope's normal
    // the card faces mostly outward, with a random tilt
    _a.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(o.tilt ?? 1.7).add(_n).normalize();
    _u.crossVectors(Math.abs(_a.y) > 0.9 ? _w.set(1, 0, 0) : _w.set(0, 1, 0), _a).normalize(); _b.crossVectors(_a, _u);
    const roll = rng() * Math.PI * 2, cr = Math.cos(roll), sr = Math.sin(roll), ux = _u.x * cr + _b.x * sr, uy = _u.y * cr + _b.y * sr, uz = _u.z * cr + _b.z * sr;
    const vx = -_u.x * sr + _b.x * cr, vy = -_u.y * sr + _b.y * cr, vz = -_u.z * sr + _b.z * cr;
    const s = lerp(o.size[0], o.size[1], rng()) * 0.5, t = rng(), cell = cells[(rng() * cells.length) | 0], flip = rng() < 0.5 ? 1 : 0;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]], V = [];
    for (const [sx, sy] of corners) {
      const p = new V3(_p.x + (ux * sx + vx * sy) * s, _p.y + (uy * sx + vy * sy) * s, _p.z + (uz * sx + vz * sy) * s);
      const nv = new V3((p.x - c.x) / (rx * rx), (p.y - c.y) / (ry * ry), (p.z - c.z) / (rz * rz)).normalize();
      const [u, v] = cellUV(cell, flip ? (1 - sx) * 0.5 : (1 + sx) * 0.5, (1 + sy) * 0.5);
      const col = o.col(p, t), k = 0.6 + 0.4 * Math.min(1, Math.hypot((p.x - c.x) / rx, (p.y - c.y) / ry, (p.z - c.z) / rz));   // darker inside the mass
      nv.multiplyScalar(0.85).addScaledVector(_a.y < 0 ? _a.clone().negate() : _a, 0.15).normalize();
      V.push([p, new THREE.Color(col.r * k, col.g * k, col.b * k), o.sway ? o.sway(p) : 0, u, v, nv]);
    }
    for (const q of [0, 1, 2, 0, 2, 3]) { const e = V[q]; vert(b, e[0], e[1], e[2], e[3], e[4], e[5].x, e[5].y, e[5].z); }
  }
}

/**
 * A low solid core inside a mass, so the cards never show the sky through the middle: a squashed octahedron-ish blob, flat shaded
 * (leaf flag 0, so no cut-out). Added with the builder's own add(); g is a colour function.
 */
export function core(b, geo, m, g, o = {}) {
  pad(b); const n0 = b.pos.length / 3; b.add(geo, m, g, o); pad(b);
  for (let i = n0; i < b.pos.length / 3; i++) b.lf[i * 3 + 2] = 2;   // flag 2: foliage, never cut out
  return b;
}

/**
 * A palm frond or fern leaf as a strip of cards along a centre line. cen: array of V3 along the frond, side: array of V3 (across), hw: half
 * widths, cell: 'frond' | 'frond2' | any CELLS key, col(p, s) -> Color (s: 0 at the base to 1 at the tip), sway(p), up: the frond's lighting normal;
 * swap: true for a cell drawn along u (notch, succ: runners), so the strip runs along the cell's width.
 */
export function frond(b, o) {
  pad(b);
  const { cen, side, hw } = o, cell = CELLS[o.cell || 'frond'], n = cen.length, st = [];
  for (let i = 0; i < n; i++) {
    const sv = side[i] || side[0], w = hw[i], s = i / (n - 1);
    _a.copy(cen[Math.min(n - 1, i + 1)]).sub(cen[Math.max(0, i - 1)]).normalize();
    const nrm = new V3().crossVectors(_a, sv).normalize(); if (nrm.y < 0) nrm.negate();
    nrm.multiplyScalar(0.6).add(_w.set(0, 1, 0).multiplyScalar(0.5)).normalize();
    const row = [];
    for (const sd of [-1, 1]) {
      const p = new V3(cen[i].x + sv.x * w * sd, cen[i].y + sv.y * w * sd, cen[i].z + sv.z * w * sd);
      const [u, v] = o.swap ? cellUV(cell, s, (1 + sd) * 0.5) : cellUV(cell, (1 + sd) * 0.5, s);   // swap: a cell drawn along u (a runner)
      row.push([p, o.col(p, s), o.sway ? o.sway(p) : 0, u, v, nrm]);
    }
    st.push(row);
  }
  for (let i = 0; i < n - 1; i++) {
    const a = st[i][0], b2 = st[i][1], c = st[i + 1][0], d = st[i + 1][1];
    for (const e of [a, b2, c, b2, d, c]) vert(b, e[0], e[1], e[2], e[3], e[4], e[5].x, e[5].y, e[5].z);
  }
}

const _core = new THREE.IcosahedronGeometry(1, 0), _cm = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _ce = new THREE.Euler(), _cc = new THREE.Color();
/**
 * A bush or small crown in one call: a dark solid core (so the sky never shows through its middle) and n leaf cards over it.
 * g, hi: dark and light leaf colours (THREE.Color); o: size [min, max], cells, sway(p), belly, coreK (core radius share, default 0.7), tone (0..1 jitter of the colours).
 */
export function leafBlob(b, c, rx, ry, rz, n, g, hi, o = {}) {
  const y0 = c.y - ry, rng = b.rng, k = o.coreK ?? 0.4;
  _ce.set(0, rng() * 6, 0); _cq.setFromEuler(_ce);
  _cm.compose(_p.set(c.x, c.y - ry * 0.05, c.z), _cq, _w.set(rx * k, ry * k * 1.05, rz * k));
  core(b, _core, _cm, (v) => _cc.copy(g).multiplyScalar(0.8).lerp(g, Math.min(1, Math.max(0, (v.y - y0) / (2 * ry)))), { jitter: 0.12, sway: o.sway });
  cluster(b, { c, rx, ry, rz, n, size: o.size || [0.5, 0.9], cells: o.cells || ["bushy", "rosette"], belly: o.belly ?? 0.8, sway: o.sway,
    col: (p, t) => { _cc.copy(g).lerp(hi, Math.min(1, Math.max(0, (p.y - y0) / (2 * ry) * 0.75 + t * 0.35 - 0.1))); return _cc; } });
}

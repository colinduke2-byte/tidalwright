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
const AW = 512, AH = 512;
/** Atlas cells in pixels: x, y, w, h. Texture v runs with the row index (row 0 is v = 0). */
export const CELLS = {
  twig: [0, 0, 256, 256],        // a branchlet with paired oval leaves (mangrove, trees)
  rosette: [256, 0, 256, 256],   // a round clump of broad leaves
  frond: [0, 256, 128, 256],     // a pinnate palm frond, base at the top row of the cell, tip at the bottom
  frond2: [128, 256, 128, 256],  // a sparser, wider-spaced frond (ferns)
  bushy: [256, 256, 256, 256],   // many small leaves (shrubs, pines)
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
  const t = new THREE.DataTexture(d, AW, AH, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.name = 'tw-leaf-atlas'; t.needsUpdate = true;
  return t;
}
export function leafAtlas() { return TEX || (TEX = buildAtlas()); }

// ───────────────────────── materials ─────────────────────────
const SWAY_VS = `#include <begin_vertex>
  #ifdef USE_INSTANCING
    float twPh = uTime * 1.3 + instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.3 + transformed.x * 0.2;
  #else
    float twPh = uTime * 1.3 + transformed.x * 0.35 + transformed.z * 0.3;
  #endif
  transformed.x += sin(twPh) * aSway * 0.8 + sin(twPh * 2.3) * aSway * 0.15;
  transformed.z += cos(twPh * 0.9) * aSway * 0.5;
  // leaf flutter: the cards (not the solid core) shiver a little, each at its own pace
  transformed += vec3(sin(uTime * 3.1 + transformed.z * 5.0 + transformed.y * 2.0), cos(uTime * 2.6 + transformed.x * 4.0), sin(uTime * 2.9 + transformed.y * 3.0 + transformed.x * 2.0)) * (aLf.z * (0.012 + aSway * 0.35));`;
const VS_DECL = '#include <common>\nattribute float aSway;\nattribute vec3 aLf;\nuniform float uTime;\nvarying vec3 vLf;';

/** The shadow-pass twin of a leaf material: the same cut-out and sway, so crowns throw leafy shadows, not card shaped ones. */
function depthTwin() {
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  dm.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = SHARED.time; sh.uniforms.uLeafTex = { value: leafAtlas() };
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
    sh.uniforms.uLeafTex = { value: leafAtlas() }; sh.uniforms.uNight = SHARED.night;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VS_DECL).replace('#include <begin_vertex>', SWAY_VS + '\nvLf = aLf;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uLeafTex;\nuniform float uNight;\nvarying vec3 vLf;')
      // a double sided card must not flip the rounded normal on its back
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''))
      .replace('#include <color_fragment>', `#include <color_fragment>
        float lfLeaf = step(0.5, vLf.z) * step(vLf.z, 1.5);   // 1: a leaf card; 2: the solid core of a leaf mass; 0: any other solid
        // foliage right at the camera dissolves (dithered), so a branch passing the lens is not a screen-filling leaf or slab
        if (vLf.z > 0.5) { float lfN = length(vTwWorld - cameraPosition);
          if (lfN < NF_B && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) > smoothstep(NF_A, NF_B, lfN)) discard; }
        if (lfLeaf > 0.5) {
          vec4 lt = texture2D(uLeafTex, vLf.xy);
          float lfD = length(vTwWorld - cameraPosition);
          if (lt.a < mix(0.5, 0.3, smoothstep(25.0, 130.0, lfD))) discard;   // far crowns thicken instead of shimmering

          diffuseColor.rgb *= lt.rgb;
        }`)
      .replace('#include <opaque_fragment>', `
        // night: a cool, faint lift (moon and sky glow on the leaves), stronger on the upper side, so a crown is never a black wall
        { float lfUp = clamp(vTwNormal.y * 0.5 + 0.5, 0.0, 1.0);
          outgoingLight += diffuseColor.rgb * vec3(0.20, 0.34, 0.30) * uNight * (0.35 + 0.65 * lfUp) * (0.55 + 0.45 * lfLeaf); }
        // by day: sunlight coming through the leaves when you look toward the sun
        { vec3 lfV = normalize(vTwWorld - cameraPosition); float lfB = pow(clamp(dot(lfV, SHARED_SUN), 0.0, 1.0), 4.0) * (1.0 - uNight);
          outgoingLight += diffuseColor.rgb * vec3(0.55, 0.5, 0.12) * lfB * 0.5 * lfLeaf; }
        #include <opaque_fragment>`.replace('SHARED_SUN', 'uLfSun'));
    sh.uniforms.uLfSun = SHARED.sunDir;
    sh.fragmentShader = sh.fragmentShader.replace('uniform float uNight;', 'uniform float uNight;\nuniform vec3 uLfSun;');
    if (onShader) onShader(sh);
    sh.fragmentShader = sh.fragmentShader.replace('NF_A', nearFade[0].toFixed(2)).replace('NF_B', nearFade[1].toFixed(2)).replace('NF_A', nearFade[0].toFixed(2)).replace('NF_B', nearFade[1].toFixed(2));
  } });
  mat.customProgramCacheKey = () => 'tw-leaf-' + key;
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
 * hole (0..1: share of cards placed deeper inside, default 0.3), rng (the builder's).
 */
export function cluster(b, o) {
  pad(b);
  const rng = o.rng || b.rng, cells = (o.cells || ['twig', 'rosette']).map((k) => CELLS[k]), belly = o.belly ?? 0.5, deep = o.hole ?? 0.3;
  const { c, rx, ry, rz } = o;
  for (let i = 0; i < o.n; i++) {
    let dy = rng() * 2 - 1; const ph = rng() * Math.PI * 2, rr0 = Math.sqrt(1 - dy * dy);
    if (dy < 0) dy *= 1 - belly;                                         // few cards under the mass
    const dx = Math.cos(ph) * rr0, dz = Math.sin(ph) * rr0, depth = rng() < deep ? 0.35 + 0.35 * rng() : 0.75 + 0.3 * rng();
    _p.set(c.x + dx * rx * depth, c.y + dy * ry * depth, c.z + dz * rz * depth);
    _n.set(dx / rx, dy / ry, dz / rz).normalize();                        // the envelope's normal
    // the card faces mostly outward, with a random tilt
    _a.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(1.7).add(_n).normalize();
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
 * widths, cell: 'frond' | 'frond2', col(p, s) -> Color (s: 0 at the base to 1 at the tip), sway(p), up: the frond's lighting normal.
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
      const [u, v] = cellUV(cell, (1 + sd) * 0.5, s);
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

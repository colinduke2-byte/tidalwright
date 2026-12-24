// Tidewright: how coral and reef rock are drawn close up, for both coral kits (corals.js and reef.js) and the reef's rock.
//
//   GB              the shape builder both kits use: triangles with colour, tint, sway and glow, ROUND normals (each part is
//                   shaded as one smooth form; o.flat or o.crease keeps an edge), and a surface pattern per part
//   PAT             the patterns: what the shader draws on a part (ridges, star polyps, pores, a fan's net ...)
//   coralLook(sh)   adds the patterns to a toon material's shader; the geometry needs the attribute aK
//   rockLook(sh)    the same for reef rock: ledges, cracks, crusts of colour, turf on top (no attribute needed)
//   wreckLook(sh)  the same for sunken timber and plate: strakes, silt and weed on what lies flat, crusts of growth
//   lookTex()       one 256 x 256 painted texture made at load: R meandering ridges, G star polyps, B pores and grain, A blotches
//
// A pattern is a height as well as a colour: it bends the normal the toon light uses, so ridges and polyps catch the light. All of
// it lies in the coral's own space in real metres (it does not swim when the coral sways or the origin moves) and is gone past
// about 30 m, where nothing of it could be seen. No extra draw calls and no extra triangles.
import * as THREE from 'three';

const TAU = Math.PI * 2, V3 = THREE.Vector3;
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const PAT = {
  none: 0,
  brain: 1,      // meandering ridges with dark, greenish valleys
  star: 2,       // raised star polyps with dark mouths
  branch: 3,     // fine nubs; u = 0 at the base .. 1 at the growing tip, which is pale
  plate: 4,      // ridges out from the middle and growth rings; u, v = metres from the plate's middle
  sheet: 5,      // ridges up a leaf; u = across, v = up, in metres
  sponge: 6,     // pores and upright ribs; u = angle in turns, v = height
  crust: 7,      // knobs and pores
  net: 8,        // a sea fan's lace (holes; sway materials only); u, v = from the holdfast, 1 = the rim
  plume: 9,      // a feather of polyps (holes; sway materials only); u = -1 .. 1 across, v = metres along
  soft: 10,      // smooth flesh, u = 0 .. 1 to a pale tip
  rock: 12,      // reef rock under the reef's own crusts
  patch: 13,     // a patch of coral seen from afar (colour lumps): star coral to a diver, a thicket of colonies from above the water; u = 0 in the middle .. 1 at the rim
  blade: 11,     // a leaf of grass or weed: u = -1 .. 1 across, v = 0 .. 1 to the tip
};

// ---------- each reef's own colours ----------
// Every reef has a scheme, so a diver knows where he is by its colours alone. crust: what grows over its bare rock, drawn by the rock
// shader (coralline algae, living coral tissue, turf, sponge, a rare accent); pal: the colours of its colonies by kind (the names of
// corals.js PAL; a kind that is not named keeps the kit's own colours). at: where it holds (x, z), the nearest wins; the far
// seas go by the region (coral, north). Colours as they are in white light, soft enough that nothing looks lit from inside.
export const REEF_SCHEMES = {
  home: { at: [60, -84], crust: ['#a8708a', '#a08c44', '#7c8248', '#c07840', '#7a6090'], pal: {} },   // gold and violet, orange sponge
  atoll: { at: [1900, -1300], crust: ['#c06a94', '#9678ac', '#869650', '#d6826c', '#48909a'], pal: {   // Palm Ring: rose, lilac and sea green
    star: ['#9a84ac', '#908e5e', '#b08a78', '#86886c', '#a8788e', '#8f86b4'], brain: ['#98915a', '#a8965e', '#9a8ea6', '#87906c'], stag: ['#b8a07e', '#a492b8', '#c0a884', '#9a8ab0'], finger: ['#c09aa6', '#b4a26c', '#a694b0'], lettuce: ['#b07c90', '#938f64', '#a8886a'],
    plate: ['#9a7f98', '#a88a76', '#84907a'], fan: ['#a4528c', '#8a58a0', '#c06a92', '#7a5aa8'], whip: ['#8a6a90', '#a07a86', '#7a7092'], tube: ['#8a62b0', '#c07a9a', '#5f8fa0'], encrust: ['#c47a8e', '#a87aa8', '#d08a7a', '#6f9aa0'], barrel: ['#94606a', '#84586c'], vase: ['#5a94b0', '#8a7ac0'] } },
  cays: { at: [4300, -300], crust: ['#c27c70', '#c29038', '#a0953e', '#cc5f2c', '#b84a48'], pal: {   // Lantern Cays: amber, apricot and rust
    star: ['#b88a44', '#a8803e', '#b06a42', '#97863e', '#c09a56', '#a0603c'], brain: ['#bc9a40', '#b08a3c', '#a89440', '#c48c48'], stag: ['#c8963e', '#bc7f38', '#cfa24e'], elk: ['#c0853a', '#b57732', '#cc9444'], finger: ['#c8a850', '#c08a4a', '#b89a4a'], lettuce: ['#b48a3e', '#a87a3a', '#96863e'],
    fan: ['#c88f34', '#b8562e', '#d0a040', '#a84a3a', '#8e4e86'], whip: ['#b87a38', '#a85a3a', '#c49a48'], tube: ['#d4a82e', '#c8702e', '#d8b84a'], encrust: ['#cc7a34', '#d49a3c', '#c05a3c', '#b8788a'], rope: ['#bc3e30', '#c85a32'], barrel: ['#a05a38', '#94503a'] } },
  volcano: { at: [-2700, 1500], crust: ['#7a3642', '#943c34', '#42443f', '#a44a34', '#4a4442'], pal: {} },   // Emberpeak: black rock, crimson and rust crusts
  kelp: { at: [-4300, -1900], crust: ['#a8486e', '#9a6a3a', '#7a7434', '#c4602e', '#d8cdb4'], pal: {} },   // Stillwater Rock: magenta crusts and rust under the green
  coral: { region: 'coral', crust: ['#c06a9c', '#b89058', '#93a458', '#e0884a', '#a85c8c'], pal: {} },     // the coral chain: every colour, clearest water (its colonies: regions/coral/reefs.js)
  north: { region: 'north', crust: ['#8e4a60', '#7d7a46', '#6a6a34', '#c06a3a', '#d6cbb8'], pal: {} },     // the north: maroon, rust and white
};
for (const k in REEF_SCHEMES) { const Q = REEF_SCHEMES[k]; Q.id = k; for (const p in Q.pal) Q.pal[p] = Q.pal[p].map((h) => new THREE.Color(h)); Q.rgb = new Float32Array(Q.crust.flatMap((h) => new THREE.Color(h).toArray())); }
/** The scheme that holds at (x, z); region: 'coral' or 'north' in the far seas. */
export function reefScheme(x, z, region = null) {
  if (REEF_SCHEMES[region]?.region) return REEF_SCHEMES[region];
  let b = REEF_SCHEMES.home, bd = Infinity; for (const k in REEF_SCHEMES) { const a = REEF_SCHEMES[k].at; if (!a) continue; const d = (a[0] - x) * (a[0] - x) + (a[1] - z) * (a[1] - z); if (d < bd) { bd = d; b = REEF_SCHEMES[k]; } }
  return b;
}
const CRUST = { value: REEF_SCHEMES.home.rgb };
/** Once a frame, where the player is (dive.js): the crusts on every reef rock take that reef's colours. Reefs lie a kilometre apart, so the change is never seen. */
export function setReefScheme(x, z, region = null) { CRUST.value = reefScheme(x, z, region).rgb; }

// ---------- the painted texture ----------
let TEX = null;
export function lookTex() {
  if (TEX) return TEX;
  const S = 256, R = mulberry(60119), D = new Float32Array(S * S * 4), F = new Float32Array(S * S), cs = new Float32Array(S);
  for (let i = 0; i < S; i++) cs[i] = Math.cos(i / S * TAU);
  // R: a sum of waves of one length in every direction has ridges of one width that wander and fork, as a brain coral's do
  const waves = []; for (let k = 0; k < 18; k++) { const a = (k + R() * 0.8) / 18 * Math.PI, r = 8.6 + R() * 1.6; waves.push([Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r), (R() * S) | 0]); }
  for (const [kx, ky, ph] of waves) for (let y = 0, o = 0; y < S; y++) { let i = (ky * y + ph) & 255; for (let x = 0; x < S; x++, o++) { F[o] += cs[i & 255]; i += kx; } }
  for (let o = 0; o < F.length; o++) D[o * 4] = 255 * (0.5 + 0.5 * Math.tanh(F[o] * 0.5));
  // G: polyps on a jittered grid: a raised ring, a dark mouth, flat between; every polyp its own size
  const n = 11, px = [], cell = S / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) px.push([(i + 0.5 + (R() - 0.5) * 0.62 + (j & 1) * 0.4) * cell, (j + 0.5 + (R() - 0.5) * 0.62) * cell, 0.38 + R() * 0.12]);
  const near = new Float32Array(S * S).fill(9), rr = Math.ceil(cell * 1.3);
  for (const [cx, cy, q] of px) for (let y = Math.ceil(cy - rr); y <= cy + rr; y++) for (let x = Math.ceil(cx - rr); x <= cx + rr; x++) { const o = (y & 255) * S + (x & 255), d = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / cell / q; if (d < near[o]) near[o] = d; }
  for (let o = 0; o < near.length; o++) { const d = near[o], e = (d - 0.62) / 0.24; D[o * 4 + 1] = 255 * Math.min(1, Math.max(0, 0.34 + 0.62 * Math.exp(-e * e) - 0.3 * Math.exp(-d * d * 9))); }
  // B: pores and grain; A: soft blotches (both value noise on wrapping grids)
  const noise = (f, amp, out) => { const L = new Float32Array(f * f); for (let i = 0; i < L.length; i++) L[i] = R() * 2 - 1;
    for (let y = 0, o = 0; y < S; y++) { const v = y * f / S, j = Math.floor(v); let t = v - j; t = t * t * (3 - 2 * t); const j1 = (j + 1) % f; for (let x = 0; x < S; x++, o++) { const u = x * f / S, i = Math.floor(u); let s = u - i; s = s * s * (3 - 2 * s); const i1 = (i + 1) % f, p = L[j * f + i] + (L[j * f + i1] - L[j * f + i]) * s, q = L[j1 * f + i] + (L[j1 * f + i1] - L[j1 * f + i]) * s; out[o] += amp * (p + (q - p) * t); } } };
  const B = new Float32Array(S * S), A = new Float32Array(S * S); noise(48, 0.5, B); noise(90, 0.4, B); noise(20, 0.25, B); noise(4, 0.5, A); noise(9, 0.32, A); noise(19, 0.2, A); noise(41, 0.1, A);
  for (let o = 0; o < B.length; o++) { D[o * 4 + 2] = 255 * Math.min(1, Math.max(0, 0.5 + B[o] * 0.62)); D[o * 4 + 3] = 255 * Math.min(1, Math.max(0, 0.5 + A[o] * 0.72)); }
  // half floats, not bytes: a height in 255 steps bends the light in tiny stairs when the lens is a hand's breadth away. The smaller sizes are made here (not every driver makes them for half floats).
  const mips = []; for (let L = D, w = S; ; w >>= 1) {
    const H = new Uint16Array(L.length); for (let i = 0; i < H.length; i++) H[i] = THREE.DataUtils.toHalfFloat(L[i] / 255); mips.push({ data: H, width: w, height: w }); if (w === 1) break;
    const h = w >> 1, M = new Float32Array(h * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) for (let c = 0; c < 4; c++) { const o = (y * 2 * w + x * 2) * 4 + c; M[(y * h + x) * 4 + c] = (L[o] + L[o + 4] + L[o + w * 4] + L[o + w * 4 + 4]) / 4; } L = M;
  }
  TEX = new THREE.DataTexture(mips[0].data, S, S, THREE.RGBAFormat, THREE.HalfFloatType); TEX.mipmaps = mips; TEX.generateMipmaps = false; TEX.wrapS = TEX.wrapT = THREE.RepeatWrapping; TEX.magFilter = THREE.LinearFilter; TEX.minFilter = THREE.LinearMipmapLinearFilter; TEX.anisotropy = 4; TEX.needsUpdate = true;
  return TEX;
}
const texUniform = { get value() { return lookTex(); } };

// ---------- shader ----------
// The texture laid on a form from its three sides, the seams blended; and a height turned into a bend of the view-space normal.
const TRI_GLSL = `
  uniform sampler2D uCoTex;
  vec4 coTri(vec3 p, vec3 w, vec3 dx, vec3 dy, float s) {
    p *= s; dx *= s; dy *= s; vec4 c = vec4(0.0);
    if (w.y > 0.02) c += w.y * textureGrad(uCoTex, p.xz, dx.xz, dy.xz);
    if (w.x > 0.02) c += w.x * textureGrad(uCoTex, p.zy + 0.37, dx.zy, dy.zy);
    if (w.z > 0.02) c += w.z * textureGrad(uCoTex, p.xy + 0.71, dx.xy, dy.xy);
    return c;
  }
  vec3 coW(vec3 n) { vec3 w = n * n; w *= w; w /= (w.x + w.y + w.z); w = max(w - 0.02, 0.0); return w / (w.x + w.y + w.z); }
  vec3 coBend(vec3 n, vec3 vp, float h) {
    vec3 sx = dFdx(vp), sy = dFdy(vp), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1);
    vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize((abs(det) + 1e-15) * n - clamp(length(g) > 0.0 ? 1.0 / length(g) * min(length(g), abs(det) * 1.3) : 0.0, 0.0, 1.0) * g);
  }`;

// ---------- the reef seen from above the water ----------
// From a boat or a hill a reef is not rock with crusts: it is colony beside colony, each a rounded thing with its own colour, pale where
// it grows into the light and dark in the gaps. The close-up patterns are far too fine to be seen from there, and the rock under them
// read as one brown stain. So while the camera is above the water, rock heads and colour patches are drawn as such a canopy: rounded
// colonies half a metre to a metre across (the nearest of 3 x 3 jittered points), coloured in groves from the reef's own scheme, thinning out to
// single colonies on the sand at the foot. Where a colony is smaller than a few pixels only the groves' mottle is left. A diver never
// sees it. The surface also marks itself in the frame's alpha (free: nothing reads it there), so that the sea (ocean.js) knows living
// reef from weed, shadow and fish when it looks down through itself.
// Cost: only on reef pixels seen from above: nine hashes and two texture reads, in place of the close-up look's six to nine reads.
export const CANOPY = { tilt: 0.8, top: 1.35, gap: 0.24, vivid: 1.42, light: 1.2, spread: 1.75 };
const CANOPY_GLSL = `
  float coMask = 0.0;
  vec3 coHue(float t) {   // gold, cream, olive, violet, rose, orange, in the reef's own shades
    vec3 c = t < 0.27 ? uReefC[1] : t < 0.42 ? vec3(0.52, 0.44, 0.27) : t < 0.60 ? uReefC[2] : t < 0.77 ? uReefC[4] : t < 0.90 ? uReefC[0] : uReefC[3];
    return max(mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, ${CANOPY.vivid.toFixed(2)} - 0.7 * (1.0 - min(c.r, min(c.g, c.b)) / max(c.r, max(c.g, c.b)))), 0.0) * ${CANOPY.light.toFixed(2)};
  }
  // rim: 0 where the reef is whole, 1 where it gives way to sand. own: a colour of its own, ownK: how many colonies wear it. Returns colour and how much is grown over.
  vec4 coCanopy(vec3 wp, vec2 dx, vec2 dy, vec3 n, float rim, vec3 own, float ownK, out vec2 tilt) {
    float px = 1.5 * sqrt(max(dot(dx, dx), dot(dy, dy))), near = 1.0 - smoothstep(0.25, 0.85, px);
    vec2 sq = wp.xz + wp.y * vec2(0.37, 0.29); vec4 e = textureGrad(uCoTex, sq * 0.71875, dx * 0.71875, dy * 0.71875);
    vec2 q = sq * 1.5 + (e.ab - 0.5) * 0.42, c = floor(q), f = q - c, r1 = vec2(0.0), h1 = vec2(0.5); float b1 = 9.0, b2 = 9.0;
    if (near > 0.0) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j)), k = mod(c + o, 1024.0); vec3 h = fract(vec3(k.xyx) * vec3(0.1031, 0.1030, 0.0973)); h += dot(h, h.yzx + 33.33); vec2 r2 = fract((h.xx + h.yz) * h.zy);
      vec2 r = o + 0.1 + 0.8 * r2 - f; float d = dot(r, r) / (0.22 + 0.95 * fract(r2.x * 7.31 + r2.y * 3.17));
      if (d < b1) { b2 = b1; b1 = d; r1 = r; h1 = r2; } else if (d < b2) b2 = d;
    }
    // (the grove's colour is read in the middle of the colony, so that a colony is one colour)
    vec4 g = textureGrad(uCoTex, (wp.xz + r1 * near * 0.667) * 0.0615234375, dx * 0.0615234375, dy * 0.0615234375);
    float grove = g.a * 1.7 + g.b * 0.3, id = fract(h1.x * 5.7 + h1.y * 3.3), id2 = fract(h1.x * 3.1 + h1.y * 9.7), gap = near > 0.0 ? smoothstep(0.0, 0.30, sqrt(b2) - sqrt(b1)) : 1.0, dome = max(1.0 - b1, 0.0) * mix(gap, 1.0, 0.25);
    vec3 col = mix(coHue(fract(grove + 0.13)), coHue(fract(grove + (id - 0.5) * 0.65 + 0.13)) * (0.72 + 0.5 * id2), near);
    col = mix(col, own * mix(0.8, 0.55 + 0.5 * id2, near), id < ownK ? 0.85 : ownK * (1.0 - near));
    float up = smoothstep(-0.15, 0.9, n.y), skin = id2 < 0.5 ? e.r : 1.3 * e.g - 0.1;   // some colonies in ridges, some in knobs
    col *= mix(0.54 + 0.5 * (g.r - 0.5) + 0.9 * (g.a - 0.5), mix(${CANOPY.gap.toFixed(2)}, ${CANOPY.top.toFixed(2)}, smoothstep(0.05, 1.0, dome)) * (0.66 + 0.62 * skin), near) * mix(0.36, 1.06, up);
    col = mix(col * vec3(0.70, 0.92, 1.18), col, up * mix(1.0, 0.55 + 0.45 * smoothstep(0.1, 0.5, dome), near));          // the sides and the gaps are in the blue shade of the water
    col += 0.16 * id2 * vec3(1.0, 0.93, 0.74) * smoothstep(0.62, 1.0, dome) * skin * near * up;   // pale growing tips
    tilt = -r1 * near * smoothstep(0.0, 0.3, dome) * ${CANOPY.tilt.toFixed(2)};
    float grown = mix(1.0 - smoothstep(0.45, 0.85, rim + (g.a - 0.5) * 0.7), step(rim, 0.25 + 0.75 * h1.y) * (rim > 0.05 ? smoothstep(0.08, 0.2, dome) : 1.0), near);
    return vec4(col * (1.0 - 0.3 * uDive), grown);   // (the reef view lifts all it shows)
  }`;
// (written once the colour is made: after it only rgb is touched)
const CANOPY_MASK = '#include <opaque_fragment>\n  if (coMask > 0.0 && uTwRefr > 0.5 && vTwWorld.y < uTwSea) gl_FragColor.a = 1.0 - coMask;';

const CORAL_FRAG = (holes) => `#include <normal_fragment_maps>
  {
    float coD = length(vTwWorld - cameraPosition); int coId = int(vCoK.x + 0.5); float coN1 = coId == 12 ? 1.0 - smoothstep(60.0, 140.0, coD) : 1.0 - smoothstep(15.0, 32.0, coD); vec2 coU = vCoK.yz;
    vec3 coN = normalize(vCoN), coDx = dFdx(vCoO), coDy = dFdy(vCoO); vec3 coC = vec3(1.0); float coH = 0.0, coTip = 0.0; vec2 coWx = dFdx(vTwWorld.xz), coWy = dFdy(vTwWorld.xz);
    if (uTwUw.x < 0.5 && uTwRefl < 0.5) coMask = coId == 11 ? 0.0 : 1.0;
    if (coId == 12 || coId == 13) {
      if (coMask > 0.0) {   // from above the water: a canopy of colonies
        vec2 ti; vec3 nw = normalize(vTwNormal); vec4 k = coCanopy(vTwWorld, coWx, coWy, nw, coId == 13 ? mix(smoothstep(0.62, 1.02, coU.x), smoothstep(0.35, 1.0, coU.x), coU.y) : 0.0, coId == 13 ? diffuseColor.rgb * 1.2 : uReefC[1] * 1.2, coId == 13 ? 0.42 : 0.1, ti);
        if (k.a < 0.5) discard;
        diffuseColor.rgb = k.rgb; normal = normalize(normal + (viewMatrix * vec4(ti.x, 0.0, ti.y, 0.0)).xyz); coId = 0;
      } else if (coId == 13) coId = 2;
    }${holes ? `
    if (coId == 8) {   // the fan: veins that fork on their way out, tied by cross threads, and a ragged rim
      float r = length(coU), a = atan(coU.x, coU.y), fw = fwidth(r) * 30.0;
      vec2 q = coU * 1.6 + vCoS; vec4 t = texture2D(uCoTex, q * 0.5);
      a += (t.a - 0.5) * 0.35 * r; float rim = 1.0 - 0.32 * smoothstep(0.2, 0.9, abs(sin(a * 4.3 + vCoS * 9.0))) * 0.55 - (t.b - 0.5) * 0.10;
      if (r > rim) discard;
      float f = r < 0.36 ? 14.0 : r < 0.68 ? 28.0 : 56.0, v = abs(fract(a * f / 3.1416 + 0.5) - 0.5) * 3.1416 / f * r;
      float cr = abs(fract(r * 15.0 + 2.0 * (t.a - 0.5) + 0.5 * step(0.5, fract(a * f / 6.2832))) - 0.5) / 15.0, w = 0.0085 + 0.012 * (1.0 - r);
      float main = abs(sin(a * 3.5 + 0.6 * sin(r * 6.0))) * r / 3.5, net = min(min(v, cr * 1.25), main * 0.45 + 0.006);
      if (net > w && fw < 1.0 && r > 0.1 && fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.2))) * 43758.5) > smoothstep(0.35, 1.0, fw)) discard;
      coC = mix(vec3(1.12, 1.08, 1.12), vec3(0.62, 0.55, 0.62), smoothstep(0.0, w, main)) * (0.72 + 0.5 * r); coH = -net * 0.5; coTip = smoothstep(rim - 0.14, rim, r) * 0.45;
    } else if (coId == 9) {   // the plume: a stem and slanting side branches
      float x = abs(coU.x), y = coU.y * 24.0 - x * 2.6 + 0.5 * step(0.0, coU.x), fw = fwidth(y), p = abs(fract(y) - 0.5) * 2.0;
      if (x > 0.09 && (p > 0.5 - 0.3 * x || x > 0.8 + 0.2 * sin(coU.y * 41.0 + vCoS * 9.0)) && fw < 0.8) discard;
      coC = mix(vec3(0.55, 0.5, 0.5), vec3(1.1), smoothstep(0.02, 0.3, x)); coTip = smoothstep(0.55, 1.0, x) * 0.5;
    } else` : ''}
    if (coId == 11) { coC = vec3(0.86 + 0.24 * smoothstep(0.0, 0.25, abs(coU.x))) * (0.7 + 0.42 * coU.y); coC = mix(coC, vec3(1.15, 0.95, 0.62), 0.55 * smoothstep(0.72, 1.0, coU.y)); }
    else if (coId > 0 && coId < 8 || coId == 10 || coId == 12) {
      vec3 w = coW(coN); float bl = 0.5;
      if (coN1 > 0.0) {
        float sc = coId == 1 ? 2.1 : coId == 2 ? 1.5 : coId == 3 ? 4.6 : coId == 7 ? 1.9 : 2.6;
        vec4 t = coTri(vCoO + vCoS * 3.7, w, coDx, coDy, sc); bl = t.a;
        if (coId == 1) { float g = smoothstep(0.3, 0.72, t.r); coC = mix(vec3(0.50, 0.66, 0.50), vec3(1.16, 1.12, 1.02), g); coH = g * 0.013; }
        else if (coId == 2) { float g = smoothstep(0.3, 0.85, t.g), m = 1.0 - smoothstep(0.02, 0.26, t.g); coC = mix(vec3(0.72, 0.75, 0.66), vec3(1.28, 1.24, 1.08), g) * (1.0 - 0.55 * m); coH = t.g * 0.017; }
        else if (coId == 3) { float g = t.g; coC = vec3(0.84 + 0.34 * g); coH = g * 0.009; coTip = smoothstep(0.66, 1.0, coU.x + (bl - 0.5) * 0.2); }
        else if (coId == 4) { float r = length(coU), a = atan(coU.y, coU.x), k = r < 0.22 ? 22.0 : 44.0, rg = sin(a * k + 5.0 * (t.a - 0.5)), gr = sin(r * 44.0 + 7.0 * (t.a - 0.5)); coC = vec3(0.94 + 0.12 * rg + 0.1 * gr); coH = (rg * 0.35 + gr * 0.4) * 0.008; }
        else if (coId == 5) { float rg = sin(coU.x * 95.0 + 5.0 * (t.a - 0.5)); coC = vec3(0.95 + 0.13 * rg); coH = rg * 0.004; }
        else if (coId == 6) { float rb = sin(coU.x * 6.2832 * 15.0 + 4.0 * (t.a - 0.5)), po = smoothstep(0.38, 0.22, t.b); coC = vec3(1.0 + 0.13 * rb) * (1.0 - 0.5 * po); coH = rb * 0.014 - po * 0.012; }
        else if (coId == 12) {   // reef rock drawn with the corals (the coral chain's heads and outcrops): the reef's own crusts in ragged patches, ledges and pits
          float coNr = 1.0 - smoothstep(26.0, 60.0, coD); vec4 b = coTri(vCoO + vCoS * 9.1, w, coDx, coDy, 0.19); vec4 f = coTri(vCoO + vCoS * 5.3, w, coDx, coDy, 0.8);
          float q = b.a + (b.r - 0.5) * 0.16 + (f.a - 0.5) * 0.34 + (t.b - 0.5) * 0.08; if (coU.y > 0.5) q = 0.49 + (coU.x - 0.5) * 0.34 + (b.a - 0.5) * 0.50 + (f.a - 0.5) * 0.36 + (t.b - 0.5) * 0.10;   // (a cut face says itself where it is good to grow: on its edges)
          float side = 1.0 - smoothstep(0.55, 0.9, coN.y), l = fract(vCoO.y * 1.15 + (b.a - 0.5) * 3.0 + (f.a - 0.5) * 0.5), led = mix(0.9, smoothstep(0.0, 0.18, l) * (1.0 - smoothstep(0.80, 1.0, l)), side * coNr), cr = (1.0 - smoothstep(0.0, 0.10, abs(b.r - 0.5))) * smoothstep(0.46, 0.6, b.a) * smoothstep(0.40, 0.58, f.a) * coNr;   // beds a foot thick, and cracks
          float lum = 0.35 + 1.5 * dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)), po = smoothstep(0.36, 0.22, t.b);
          float p1 = smoothstep(0.50, 0.60, q), p3 = smoothstep(0.47, 0.38, q), p4 = smoothstep(0.58, 0.65, b.b * 0.6 + f.g * 0.4) * (1.0 - p1);
          vec3 c = diffuseColor.rgb * (0.66 + 0.5 * f.a); c = mix(c, uReefC[0] * lum, p1 * 0.72); c = mix(c, uReefC[2] * lum, p3 * 0.62); c = mix(c, uReefC[3] * lum, p4 * 0.6); c = mix(c, uReefC[4] * lum, smoothstep(0.66, 0.72, q) * 0.7);
          float edge = 4.0 * max(p1 * (1.0 - p1), max(p3 * (1.0 - p3), p4 * (1.0 - p4)));   // a crust ends in a raised rim with a thin shadow under it
          c *= (1.0 - 0.45 * (1.0 - led)) * (1.0 - 0.6 * cr) * (1.0 - 0.34 * edge * coNr);
          diffuseColor.rgb = c * (0.74 + 0.4 * t.a) * (1.0 - 0.45 * po); coH = b.a * 0.20 + f.a * 0.07 + t.a * 0.02 + p1 * 0.03 + p4 * 0.03 - po * 0.008 + led * 0.09 * side - cr * 0.06;
          if (coD < 11.0) { vec4 e = coTri(vCoO + 5.1, w, coDx, coDy, 4.3); float k = 1.0 - smoothstep(5.0, 11.0, coD), pit = smoothstep(0.34, 0.2, e.b); diffuseColor.rgb *= mix(1.0, (0.76 + 0.48 * e.a) * (1.0 - 0.45 * pit) * (1.0 + 0.3 * (e.g - 0.5) * p1), k); coH += k * (e.a * 0.012 + e.g * 0.006 * (p1 + p4) - pit * 0.006); }
        }
        else if (coId == 7) { float po = smoothstep(0.36, 0.22, t.b); coC = vec3(0.82 + 0.4 * t.a) * (1.0 - 0.45 * po); coH = t.a * 0.03 + t.r * 0.006 - po * 0.008; }
        else { coC = vec3(0.92 + 0.16 * t.a); coTip = smoothstep(0.72, 1.0, coU.x); }
        coC = mix(vec3(1.0), coC, coN1); coH *= coN1;
        // no colony is one colour: warm and cool parts, and paler where it grows into the light
        coC *= mix(vec3(1.0), mix(vec3(0.84, 1.03, 1.08), vec3(1.16, 0.98, 0.84), smoothstep(0.25, 0.75, bl + 0.35 * sin(vCoO.x * 2.3 + vCoO.z * 1.9 + vCoS * 20.0))), 0.75 * coN1);
      } else if (coId == 3) coTip = smoothstep(0.66, 1.0, coU.x);
      coC *= 0.80 + 0.26 * smoothstep(-0.6, 0.7, coN.y);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb * coC, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))) * 0.7 + diffuseColor.rgb * 0.55 + vec3(0.17, 0.16, 0.14), coTip * 0.75);
    if (coH != 0.0) normal = coBend(normal, -vViewPosition, coH);
    // a soft pale edge: the fuzz of open polyps against the water behind
    float coE = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0); diffuseColor.rgb *= 1.0 + 0.4 * coE * coE * coE * coN1;
  }`;
const CORAL_VERT = `#include <begin_vertex>
  vCoK = aK; vCoN = objectNormal; vCoO = position; vCoS = 0.0;
  #ifdef USE_INSTANCING
    vCoO *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    if (aK.x > 11.5 && aK.x < 12.5) vCoN /= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));   // (a stretched slab of rock: the pattern is laid on by how it leans once stretched)
    if (aK.x > 12.5 && uTwUw.x < 0.5) transformed.xz *= mix(1.0, ${CANOPY.spread.toFixed(2)}, aK.z);   // (from above the water a patch is a loose thicket, its last colonies scattered on the sand)
    if (aK.x > 12.5 && uTwUw.x > 0.5) transformed *= smoothstep(26.0, 42.0, length(instanceMatrix[3].xyz - cameraPosition));   // (to a diver a patch is colour in the distance: near by, where the corals themselves stand, it draws in to nothing)
    vCoS = fract(instanceMatrix[0].x * 3.1 + instanceMatrix[0].z * 1.7 + vCoO.x * 0.0);
  #endif`;
const VARY = 'varying vec3 vCoK; varying vec3 vCoN; varying vec3 vCoO; varying float vCoS;';
/** Adds the surface patterns to a toon material's shader (call it first in onShader). holes: the material draws fans and plumes. */
export function coralLook(sh, holes = false) {
  sh.uniforms.uCoTex = texUniform; sh.uniforms.uReefC = CRUST;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aK; ' + VARY).replace('#include <begin_vertex>', CORAL_VERT);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uReefC[5];\n' + VARY + TRI_GLSL + CANOPY_GLSL).replace('#include <normal_fragment_maps>', CORAL_FRAG(holes)).replace('#include <opaque_fragment>', CANOPY_MASK);
}

// Reef rock. The scales are whole numbers of 1 / 4096 a metre, so the marks would stay put even in world space.
// What grows on it lies in patches with ragged edges, each with its own colour, height and grain, as a living reef is covered: coralline
// algae on the sides, living coral on the tops and shoulders, turf, sponge. The colours are the reef's own (REEF_SCHEMES, uReefC). The
// patches show as far as the reef does (one look-up from each side); beds, cracks and grain end where they could not be seen.
const ABOVE = `if (uTwUw.x < 0.5 && uTwRefl < 0.5 && coWet > 0.0) {   // from above the water: a canopy of colonies, thinning out where sand lies against its foot
      vec2 ti; vec3 nw = normalize(vTwNormal); float rim = smoothstep(0.30, 0.46, dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)));
      vec4 k = coCanopy(vTwWorld, coWx, coWy, nw, rim, vec3(0.0), 0.0, ti); k.a *= coWet;
      diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.78, 0.66, 0.42), rim * coWet), k.rgb, k.a); coMask = k.a; normal = normalize(normal + (viewMatrix * vec4(ti.x, 0.0, ti.y, 0.0)).xyz * k.a);`;
const ROCK_FRAG = (wet) => `#include <normal_fragment_maps>
  {
    float coD = length(vTwWorld - cameraPosition), coW0 = 1.0 - smoothstep(110.0, 190.0, coD)${wet ? ', coWet = smoothstep(0.3, -0.7, vTwWorld.y)' : ', coWet = 1.0'}, coN1 = (1.0 - smoothstep(26.0, 60.0, coD)) * coWet; coW0 *= coWet; vec2 coWx = dFdx(vTwWorld.xz), coWy = dFdy(vTwWorld.xz);
    ${ABOVE}
    } else if (coW0 > 0.0) {
      vec3 n = normalize(vCoN), w = coW(n), dx = dFdx(vCoO), dy = dFdy(vCoO); vec4 b = coTri(vCoO, w, dx, dy, 0.17), s = vec4(0.5); if (coN1 > 0.0) s = mix(s, coTri(vCoO, w, dx, dy, 0.93), coN1);
      float side = 1.0 - smoothstep(0.55, 0.9, n.y), foot = smoothstep(0.54, 0.40, dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)));   // (pale: sand lies against its foot, little grows)
      // ledges: beds that wander, each with a worn lip and a shadow under it
      float y = vCoO.y * 1.25 + (b.a - 0.5) * 2.6 + (b.b - 0.5) * 0.25, l = fract(y), led = mix(0.9, smoothstep(0.0, 0.16, l) * (1.0 - smoothstep(0.80, 1.0, l)), coN1);
      float cr = 1.0 - smoothstep(0.0, 0.10, abs(b.r - 0.5)); cr *= smoothstep(0.5, 0.62, b.a) * smoothstep(0.42, 0.6, s.a) * coN1;           // cracks, in places
      float h = (led * 0.10 * side + b.a * 0.16 - cr * 0.05) + (s.a * 0.045 + s.b * 0.012 + s.g * 0.012);
      vec3 c = diffuseColor.rgb;
      c *= (1.0 - 0.38 * side * (1.0 - led)) * (1.0 - 0.45 * cr) * (0.78 + 0.44 * s.a) * (0.9 + 0.2 * s.b);
      // the patches: bands of one wandering height, moved by a second, so that neighbours differ and every edge is ragged
      float q = b.a + (b.r - 0.5) * 0.16 + (s.a - 0.5) * 0.30 + (s.b - 0.5) * 0.10, e2 = b.b * 0.6 + b.g * 0.4 + (s.a - 0.5) * 0.3, tone = 0.72 + 0.4 * s.a + 0.16 * s.b;
      float p1 = smoothstep(0.46, 0.59, q) * (0.4 + 0.6 * side), p3 = smoothstep(0.53, 0.41, q) * (1.0 - 0.6 * side);
      float p2 = smoothstep(0.585, 0.65, q) * (1.0 - 0.45 * side), p4 = smoothstep(0.59, 0.66, e2) * smoothstep(0.30, 0.42, q) * smoothstep(0.62, 0.54, q), p5 = smoothstep(0.35, 0.29, q);
      float ply = smoothstep(0.3, 0.8, s.g), lum = 0.35 + 1.9 * dot(c, vec3(0.3, 0.55, 0.15)) / tone;   // (a crust takes the light and dark of the rock it lies on)
      c = mix(c, uReefC[0] * tone * lum, p1 * 0.52 * foot);
      c = mix(c, uReefC[2] * tone * lum * (0.75 + 0.5 * s.b), p3 * 0.6 * foot);
      tone *= min(1.0, 0.42 + 0.62 * lum);   // (black basalt: what grows on it is dark too, not a bright patchwork)
      c = mix(c, uReefC[1] * min(1.0, 0.42 + 0.62 * lum) * mix(1.0, 0.84 + 0.28 * ply, coN1) * (0.8 + 0.4 * s.a), p2 * 0.8 * foot);
      c = mix(c, uReefC[3] * tone * (0.8 + 0.4 * s.b), p4 * 0.6 * foot);
      c = mix(c, uReefC[4] * tone * lum, p5 * 0.6 * foot);
      h += p1 * 0.014 + p2 * (0.045 + 0.016 * ply) + p3 * s.b * 0.02 + p4 * 0.028 + p5 * 0.02;
      c *= 1.0 - 0.3 * coN1 * (p2 * (1.0 - p2) + p4 * (1.0 - p4) + p5 * (1.0 - p5)) * 4.0;   // a thin shadow where one grows over another
      if (coD < 9.0) {   // a hand's breadth away: pits, nubs and tufts
        vec4 e = coTri(vCoO + 5.1, w, dx, dy, 4.6); float k = 1.0 - smoothstep(4.0, 9.0, coD), pit = smoothstep(0.36, 0.22, e.b);
        c *= mix(1.0, (0.80 + 0.4 * e.a) * (1.0 - 0.4 * pit), k); h += k * (e.a * 0.010 + e.g * 0.004 * (p1 + p2) - pit * 0.004);
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, max(c, 0.0), coW0);
      if (coN1 > 0.0) normal = coBend(normal, -vViewPosition, h * coN1);
    }
  }`;
const PLACE_V = `#include <begin_vertex>
  vCoN = objectNormal; vCoO = position;
  #ifdef USE_INSTANCING
    vCoO = vCoO * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)) + instanceMatrix[3].zxy * 0.37;
  #endif`;
/** wet: the rock also stands above the water, where it keeps the look it has. */
export function rockLook(sh, wet = false) { sh.uniforms.uReefC = CRUST; surface(sh, ROCK_FRAG(wet === true), 'uniform vec3 uReefC[5];', CANOPY_GLSL, CANOPY_MASK); }
// Cut stone under water (opensea-sunk.js): a wall is a wall first. The stone keeps its own colour, cooled and mottled; turf and silt lie on what is
// flat, weed stains run down the faces, and only here and there has a crust taken hold. All of it is broad: a face a few metres off must not be busy.
const STONE_FRAG = `#include <normal_fragment_maps>
  {
    float coD = length(vTwWorld - cameraPosition), coWet = smoothstep(0.3, -0.7, vTwWorld.y), coW0 = coWet; vec2 coWx = dFdx(vTwWorld.xz), coWy = dFdy(vTwWorld.xz);
    ${ABOVE}
    } else if (coW0 > 0.0) {
      vec3 n = normalize(vCoN), w = coW(n), dx = dFdx(vCoO), dy = dFdy(vCoO); vec4 b = coTri(vCoO, w, dx, dy, 0.11), s = coTri(vCoO + 3.7, w, dx, dy, 0.47);
      float up = smoothstep(0.5, 0.85, n.y), sd = 1.0 - smoothstep(0.2, 0.5, abs(n.y)), fine = 1.0 - smoothstep(18.0, 45.0, coD);
      vec2 q = vec2(dot(vCoO.xz, vec2(n.z, -n.x)) * 0.31, vCoO.y * 0.045); float st = texture2D(uCoTex, q).a;
      vec3 c = diffuseColor.rgb * vec3(0.74, 0.78, 0.70) * (0.72 + 0.5 * s.a) * (0.80 + 0.4 * b.a);
      c = mix(c, c * vec3(0.46, 0.56, 0.40), sd * smoothstep(0.50, 0.66, st + (s.a - 0.5) * 0.15));                              // weed stains, downward
      float p1 = smoothstep(0.585, 0.635, b.a + (s.a - 0.5) * 0.20) * (1.0 - up), p2 = smoothstep(0.625, 0.66, b.b * 0.5 + b.g * 0.2 + s.a * 0.3) * (1.0 - 0.6 * up);
      float lum = 0.45 + 1.3 * dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
      c = mix(c, vec3(0.42, 0.24, 0.25) * lum * (0.75 + 0.5 * s.a), p1 * 0.34); c = mix(c, vec3(0.58, 0.32, 0.12) * lum * (0.75 + 0.5 * s.a), p2 * 0.5);
      float turf = up * smoothstep(0.30, 0.55, s.a * 0.5 + b.a * 0.5);
      c = mix(c, mix(vec3(0.17, 0.17, 0.06), vec3(0.36, 0.33, 0.20), smoothstep(0.42, 0.62, b.a * 0.6 + s.b * 0.2 + s.a * 0.2)) * (0.7 + 0.6 * s.a), turf * 0.8);
      c *= 1.0 - 0.25 * fine * (p1 * (1.0 - p1) + p2 * (1.0 - p2)) * 4.0;
      diffuseColor.rgb = mix(diffuseColor.rgb, max(c, 0.0), coWet);
      // (no bend of the light here: a flat dressed face lies close to the edge of a shade step, and a bend of a few degrees broke that edge into little squares)
    }
  }`;
/** Cut stone, wet and dry: above the water it keeps the look it has, and from above the water what is under it does too. */
export function stoneLook(sh) { sh.uniforms.uReefC = CRUST; surface(sh, STONE_FRAG, 'uniform vec3 uReefC[5];', CANOPY_GLSL, CANOPY_MASK); }
/** The flat patches under a home reef's clusters (corals.js): seen from above a canopy of colonies in the cluster's colour, ragged at the rim (aRim: 0 in the middle, 1 at the edge). */
export function patchLook(sh) {
  sh.uniforms.uReefC = CRUST;
  surface(sh, `#include <normal_fragment_maps>
  if (uTwUw.x < 0.5 && uTwRefl < 0.5) { coMask = 1.0; vec2 ti; vec4 k = coCanopy(vTwWorld, dFdx(vTwWorld.xz), dFdy(vTwWorld.xz), normalize(vTwNormal), smoothstep(0.55, 1.0, vRim), diffuseColor.rgb * 1.2, 0.42, ti);
    if (k.a < 0.5) discard; diffuseColor.rgb = k.rgb; normal = normalize(normal + (viewMatrix * vec4(ti.x, 0.0, ti.y, 0.0)).xyz); }`, 'uniform vec3 uReefC[5]; varying float vRim;', CANOPY_GLSL, CANOPY_MASK);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aRim; varying float vRim;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRim = aRim;');
}
function surface(sh, frag, head = '', tail = '', out = '#include <opaque_fragment>') {
  sh.uniforms.uCoTex = texUniform;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCoN; varying vec3 vCoO;').replace('#include <begin_vertex>', PLACE_V);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCoN; varying vec3 vCoO;' + head + TRI_GLSL + tail).replace('#include <normal_fragment_maps>', frag).replace('#include <opaque_fragment>', out);
}
// A wreck: planks run its length (z), one strake 0.34 m; silt and weed lie on what is flat; crusts and sponge spread from the edges.
const WRECK_FRAG = `#include <normal_fragment_maps>
  {
    float coD = length(vTwWorld - cameraPosition), coN1 = (1.0 - smoothstep(24.0, 55.0, coD)) * smoothstep(0.3, -0.7, vTwWorld.y);
    if (coN1 > 0.0) {
      vec3 n = normalize(vCoN); if (!gl_FrontFacing) n = -n; vec3 w = coW(n), dx = dFdx(vCoO), dy = dFdy(vCoO); vec4 b = coTri(vCoO + 2.3, w, dx, dy, 0.23), s = coTri(vCoO, w, dx, dy, 1.1);
      float up = smoothstep(0.45, 0.8, (vTwNormal * (gl_FrontFacing ? 1.0 : -1.0)).y), q = (abs(n.y) > 0.6 ? vCoO.x : vCoO.y) / 0.34, l = abs(fract(q) - 0.5) * 2.0, fw = fwidth(q);
      float seam = (0.4 + 0.6 * s.b) * smoothstep(0.86, 0.98, l) * (1.0 - smoothstep(0.25, 0.8, fw)), tone = fract(sin(floor(q) * 12.9898) * 43758.5453) - 0.5;
      vec3 c = diffuseColor.rgb * vec3(1.95, 1.08, 0.62); c *= 0.88 * (1.0 + 0.22 * tone * (1.0 - smoothstep(0.25, 0.8, fw))) * (1.0 - 0.42 * seam) * (0.78 + 0.44 * s.a);
      float lum = dot(c, vec3(0.3, 0.55, 0.15)) + 0.02;
      float g1 = smoothstep(0.54, 0.62, b.a + (s.a - 0.5) * 0.45), g2 = smoothstep(0.56, 0.62, 1.0 - b.a + (s.b - 0.5) * 0.4), g3 = smoothstep(0.60, 0.65, b.r * 0.35 + b.g * 0.25 + s.a * 0.45);
      c = mix(c, lum * vec3(1.30, 0.78, 0.84), g1 * 0.6 * (1.0 - up)); c = mix(c, lum * vec3(0.72, 0.90, 0.50), g2 * 0.7); c = mix(c, lum * vec3(1.45, 0.98, 0.45), g3 * 0.5);
      c = mix(c, vec3(0.30, 0.24, 0.15) * (0.75 + 0.5 * s.a), up * (0.35 + 0.45 * smoothstep(0.35, 0.65, b.a)));
      diffuseColor.rgb = mix(diffuseColor.rgb, max(c, 0.0), coN1);
      normal = coBend(normal, -vViewPosition, coN1 * (-seam * 0.02 + g1 * 0.018 + g2 * 0.012 * (0.5 + s.b) + g3 * (0.02 + 0.02 * s.g) + s.a * 0.02 * (1.0 + up)));
    }
  }`;
export function wreckLook(sh) { surface(sh, WRECK_FRAG); }

// ---------- the shape builder ----------
const _v = new V3(), _w = new V3(), NUM = (f, v, d) => (typeof f === 'function' ? f(v) : f ?? d);
export class GB {
  constructor(seed = 1) { this.p = []; this.n = []; this.c = []; this.a = []; this.k = []; this.an = []; this.rng = mulberry(seed); }
  /**
   * geo placed by m, coloured by `color` (a Color or fn(position) -> Color). o: jitter (tone per triangle; keep it for loose bits),
   * tint, sway, glow, writhe (numbers or fn(position)), double (both sides), anim, pat (PAT), uv (fn(position in the part's own
   * space before m) -> [u, v]) or uvs (true: the geometry's own uv; or fn(u, v) -> [u, v]), crease (cosine: faces that meet at a sharper angle keep their edge; default round), flat.
   */
  add(geo, m, color, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, n = P.count, F = n / 3;
    const X = new Float32Array(n * 3), FN = new Float32Array(n), own = o.uvs ? g.attributes.uv : null, UV = o.uv || own ? new Float32Array(n * 2) : null;
    for (let i = 0; i < n; i++) { _v.fromBufferAttribute(P, i); if (own) { const x = own.getX(i), y = own.getY(i), q = o.uvs === true ? null : o.uvs(x, y); UV[i * 2] = q ? q[0] : x; UV[i * 2 + 1] = q ? q[1] : y; } else if (UV) { const q = o.uv(_v); UV[i * 2] = q[0]; UV[i * 2 + 1] = q[1]; } if (m) _v.applyMatrix4(m); X[i * 3] = _v.x; X[i * 3 + 1] = _v.y; X[i * 3 + 2] = _v.z; }
    for (let i = 0; i < n * 3; i += 9) { const ux = X[i + 3] - X[i], uy = X[i + 4] - X[i + 1], uz = X[i + 5] - X[i + 2], vx = X[i + 6] - X[i], vy = X[i + 7] - X[i + 1], vz = X[i + 8] - X[i + 2]; const q = i / 3; FN[q] = uy * vz - uz * vy; FN[q + 1] = uz * vx - ux * vz; FN[q + 2] = ux * vy - uy * vx; }
    const N = new Float32Array(n * 3), cr = o.flat ? 2 : o.crease ?? -2;
    if (cr < 1) {   // corners at one place share their faces' normals, weighed by area
      const at = new Map(), id = new Int32Array(n), x0 = X[0], y0 = X[1], z0 = X[2]; let c = 0;   // (half a millimetre apart is one place; one number per place, not a string: this runs over every coral at load)
      for (let i = 0; i < n; i++) { const key = Math.round((X[i * 3] - x0) * 2048) * 17179869184 + Math.round((X[i * 3 + 1] - y0) * 2048) * 131072 + Math.round((X[i * 3 + 2] - z0) * 2048); let q = at.get(key); if (q === undefined) at.set(key, q = c++); id[i] = q; }
      const put = (i, x, y, z) => { let L = Math.sqrt(x * x + y * y + z * z); const f = i - i % 3; if (L < 1e-9) { x = FN[f]; y = FN[f + 1]; z = FN[f + 2]; L = Math.sqrt(x * x + y * y + z * z) || 1; } N[i * 3] = x / L; N[i * 3 + 1] = y / L; N[i * 3 + 2] = z / L; };
      if (cr < -1) {
        const A = new Float32Array(c * 3); for (let i = 0; i < n; i++) { const f = i - i % 3, q = id[i] * 3; A[q] += FN[f]; A[q + 1] += FN[f + 1]; A[q + 2] += FN[f + 2]; }
        for (let i = 0; i < n; i++) { const q = id[i] * 3; put(i, A[q], A[q + 1], A[q + 2]); }
      } else {
        const L = Array.from({ length: c }, () => []); for (let i = 0; i < n; i++) L[id[i]].push(i - i % 3);
        for (let i = 0; i < n; i++) { const f = i - i % 3, fl = Math.hypot(FN[f], FN[f + 1], FN[f + 2]) || 1; let x = 0, y = 0, z = 0;
          for (const e of L[id[i]]) { if (e !== f && (FN[f] * FN[e] + FN[f + 1] * FN[e + 1] + FN[f + 2] * FN[e + 2]) / fl / (Math.hypot(FN[e], FN[e + 1], FN[e + 2]) || 1) < cr) continue; x += FN[e]; y += FN[e + 1]; z += FN[e + 2]; } put(i, x, y, z); }
      }
    } else for (let i = 0; i < n; i++) { const f = i - i % 3, L = Math.hypot(FN[f], FN[f + 1], FN[f + 2]) || 1; N[i * 3] = FN[f] / L; N[i * 3 + 1] = FN[f + 1] / L; N[i * 3 + 2] = FN[f + 2] / L; }
    const pat = o.pat ?? 0, an = o.anim ?? 0, isF = typeof color === 'function';
    for (let f = 0; f < F; f++) {
      const j = o.jitter ? 1 + (this.rng() - 0.5) * o.jitter : 1;
      for (let s = 0; s < (o.double ? 2 : 1); s++) for (let k = 0; k < 3; k++) {
        const i = f * 3 + (s && k ? 3 - k : k), sg = s ? -1 : 1; _w.set(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]);
        const c = isF ? color(_w) : color;
        this.p.push(_w.x, _w.y, _w.z); this.n.push(N[i * 3] * sg, N[i * 3 + 1] * sg, N[i * 3 + 2] * sg); this.c.push(c.r * j, c.g * j, c.b * j);
        this.a.push(NUM(o.tint, _w, 1), NUM(o.sway, _w, 0), NUM(o.glow, _w, 0), NUM(o.writhe, _w, 0)); this.k.push(pat, UV ? UV[i * 2] : 0, UV ? UV[i * 2 + 1] : 0); this.an.push(an);
      }
    }
    if (g !== geo) g.dispose(); geo.dispose();
    return this;
  }
  /** a triangle from a vertex grid gv (x, y, z, r, g, b, nx, ny, nz per vertex; see gridNormals) */
  tri(gv, a, b, c, k = 1) { for (const o of [a, b, c]) { this.p.push(gv[o], gv[o + 1], gv[o + 2]); this.c.push(gv[o + 3] * k, gv[o + 4] * k, gv[o + 5] * k); this.n.push(gv[o + 6], gv[o + 7], gv[o + 8]); } }
  /** Shrinks the shape, if it must, to stand no taller than h and spread no wider than w: the kinds' sizes, which every colony's scale is worked out from. */
  within(h, w) {
    const p = this.p, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i++) { const k = i % 3; if (p[i] < lo[k]) lo[k] = p[i]; if (p[i] > hi[k]) hi[k] = p[i]; }
    const a = Math.min(1, w / Math.max(hi[0] - lo[0], hi[2] - lo[2])), b = Math.min(1, h / hi[1]); if (a < 1 || b < 1) for (let i = 0; i < p.length; i += 3) { p[i] *= a; p[i + 1] *= b; p[i + 2] *= a; } return this;
  }
  get tris() { return this.p.length / 9; }
  /** The numbers it was built from, let go once the geometry is made (its attributes are copies): functions that live on with the reef would keep them. */
  free() { this.p = []; this.n = []; this.c = []; this.a = []; this.k = []; this.an = []; }
  /** kind 'coral': attributes aC (tint, sway, glow, writhe) and aK; 'reef': aTint, aSway, aAnim and aK; 'plain': neither */
  geometry(kind = 'coral') {
    const g = new THREE.BufferGeometry(), set = (n, A, k) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(A), k));
    set('position', this.p, 3); set('normal', this.n, 3); set('color', this.c, 3);
    if (kind === 'coral') { set('aC', this.a, 4); set('aK', this.k, 3); }
    if (kind === 'reef') { const n = this.p.length / 3, t = new Float32Array(n), s = new Float32Array(n); for (let i = 0; i < n; i++) { t[i] = this.a[i * 4]; s[i] = this.a[i * 4 + 1]; } set('aTint', t, 1); set('aSway', s, 1); set('aAnim', this.an, 1); set('aK', this.k, 3); }
    g.computeBoundingSphere(); return g;
  }
}
/** Round normals of a dome's vertex grid (rows x segs, closed round; stride 9: normals go to 6..8). Row 0 is the top point, repeated. */
export function gridNormals(gv, rows, segs) {
  const O = (i, j) => (i * segs + (j % segs)) * 9; for (let o = 0; o < rows * segs * 9; o += 9) gv[o + 6] = gv[o + 7] = gv[o + 8] = 0;
  const face = (a, b, c) => { const ux = gv[b] - gv[a], uy = gv[b + 1] - gv[a + 1], uz = gv[b + 2] - gv[a + 2], vx = gv[c] - gv[a], vy = gv[c + 1] - gv[a + 1], vz = gv[c + 2] - gv[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const o of [a, b, c]) { gv[o + 6] += x; gv[o + 7] += y; gv[o + 8] += z; } };
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < segs; j++) { const a = O(i, j), b = O(i + 1, j), c = O(i + 1, j + 1), e = O(i, j + 1); face(a, b, c); if (i) face(a, c, e); }
  let x = 0, y = 0, z = 0; for (let j = 0; j < segs; j++) { const o = O(0, j); x += gv[o + 6]; y += gv[o + 7]; z += gv[o + 8]; } for (let j = 0; j < segs; j++) { const o = O(0, j); gv[o + 6] = x; gv[o + 7] = y; gv[o + 8] = z; }
  for (let o = 0; o < rows * segs * 9; o += 9) { const l = Math.hypot(gv[o + 6], gv[o + 7], gv[o + 8]) || 1; gv[o + 6] /= l; gv[o + 7] /= l; gv[o + 8] /= l; }
}

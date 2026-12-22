// Tidewright: what the boat's things are made of, drawn by the shaders the boat already has (no geometry, no texture, no draw call).
// ship.js makeBatch gives every piece of wood, painted canvas and rope that has no flag of its own a surface code in aDeck
// (hundredths, so every rule about flags in ship.js and patina.js reads it as it reads 0; the open boats' inside, flag 0.3, gets
// 0.31 to 0.33): the wood's grain runs along the longest side of each piece, the painted canvas on a deckhouse roof shows its lap
// seams and where the sun and feet have been, and rope shows its lay. Decks are worn pale where people stand and walk.
import * as THREE from 'three';

export const SURF = {
  grainX: 0.01, grainY: 0.02, grainZ: 0.03, canvas: 0.04, rope: 0.05, water: 0.06, metal: 0.07, boards: 0.08,   // boards: painted boarding (a house's walls, the inside of a bulwark), asked for by its builder
  // which vertex colours are wood, as the builders name them (the player's own rail or deck colour is put on later and keeps the grain unless it is a paint: the shader looks at the colour)
  woods: ['#9a6a43', '#d9ad7a', '#b5855a', '#dcae72', '#b98a4a', '#e9dcc4', '#b8804a', '#8a5a2e', '#a8763a', '#c09a58', '#a07d44', '#8f4a2b', '#d6ad74', '#c79a5a', '#8b5e3c', '#7a5230',
    '#7a5233', '#8a6a48', '#b08a5e', '#a87c50', '#9a6c44', '#a77a4b', '#8d6a45', '#6f5a45', '#8a5a34', '#8e6b43', '#8c6238', '#a47a4a', '#a87a4a', '#c39455', '#6c4f31', '#a8743e', '#4a2f1c'],
  ropes: ['#f1e6c8', '#c9b083', '#c9a46a', '#b49a6c', '#c9b48a', '#b59a6a'],
  waters: ['#7fd3e8', '#3fa9c9'],   // the sea water in a livewell, seen through its window
  metals: ['#d0a548', '#b17b3d', '#cfd6da', '#d9b04c', '#dfe6e8', '#e8c25a', '#d6a94c', '#b8743f', '#a8743c', '#c8a24a', '#c9cfd2'],   // brass, bronze, steel, copper: polished
};
const hexOf = (l) => new Set(l.map((c) => new THREE.Color(c).getHex()));
const WOOD = hexOf(SURF.woods), ROPE = hexOf(SURF.ropes), WATER = hexOf(SURF.waters), METAL = hexOf(SURF.metals);
/** The surface code of a piece: its colour's hex and the direction (x, y, z) its length runs in. 0: none of these. */
export function surfCode(hex, x, y, z) {
  if (WOOD.has(hex)) { const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z); return a > b && a > c ? SURF.grainX : b > c ? SURF.grainY : SURF.grainZ; }
  return ROPE.has(hex) ? SURF.rope : WATER.has(hex) ? SURF.water : METAL.has(hex) ? SURF.metal : 0;
}

// surfPaint(colour, boat-frame position, code): colour is changed in place. Every detail fades out before it is finer than a pixel.
export const SURF_GLSL = `
  float sfHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float sfNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sfHash(i), sfHash(i + vec2(1.0, 0.0)), f.x), mix(sfHash(i + vec2(0.0, 1.0)), sfHash(i + vec2(1.0, 1.0)), f.x), f.y); }
  void surfPaint(inout vec3 c, vec3 p, float code) {
    if (code > 5.5) {                                         // water in a tank: deep in the middle of each swirl, the light running over it
      vec2 q = p.xz * 9.0; float t = uTime * 0.7, u = sin(q.x + 1.7 * sin(q.y * 0.8 + t)) * sin(q.y * 1.3 - t * 0.8 + 1.4 * sin(q.x * 0.7 - t * 0.6)), w = 1.0 - smoothstep(0.0, 0.16, abs(u));
      c = mix(vec3(0.03, 0.2, 0.29), vec3(0.09, 0.42, 0.5), 0.5 + 0.5 * u) + w * vec3(0.16, 0.3, 0.3);
    } else if (code > 4.5) {                                         // rope: the turns of its strands
      float s = dot(p, vec3(23.0, 36.0, 30.0)), a = fwidth(s), k = clamp(1.3 - a * 2.2, 0.0, 1.0);
      if (k > 0.0) c *= 1.0 + k * (0.08 - 0.34 * (1.0 - smoothstep(0.1, 0.24 + a, abs(fract(s) - 0.5))));
    } else if (code > 3.5) {                                  // painted canvas over a roof or a hatch
      float s = p.z / 0.7 + 0.5, a = fwidth(s), d = abs(fract(s) - 0.5) - 0.44, k = clamp(1.2 - a * 6.0, 0.0, 1.0);
      float n = sfNoise(p.xz * vec2(2.6, 1.9) + 7.0), m = sfNoise(p.xz * vec2(11.0, 9.0));
      c *= 1.0 + 0.2 * (smoothstep(0.4, 0.75, n) - 0.35) - 0.05 * smoothstep(0.62, 0.8, m) * smoothstep(0.35, 0.6, n);   // faded in patches, scuffed where it is faded
      c *= 1.0 - k * 0.32 * smoothstep(-0.012 - a, 0.0, d) * (1.0 - smoothstep(0.012, 0.024 + a, d));                       // the edge of each lap
      c *= 1.0 + k * 0.09 * smoothstep(0.024, 0.034 + a, d);                                                              // the doubled cloth beside it
    } else {                                                  // wood
      vec3 q = code < 1.5 ? p.xyz : code < 2.5 ? p.yzx : p.zxy;   // q.x along the grain
      float v = q.y + q.z * 1.37, a = fwidth(v), sat = clamp((c.r - c.b) / max(c.r, 1e-3) * 5.0 - 1.0, 0.0, 1.0);   // (paint over the wood hides the grain)
      float k1 = sat * clamp(1.2 - a * 42.0, 0.0, 1.0), k2 = sat * clamp(1.2 - a * 14.0, 0.0, 1.0);
      if (k2 > 0.0) {
        float g = sfNoise(vec2(q.x * 1.6, v * 17.0)), h = k1 > 0.0 ? sfNoise(vec2(q.x * 5.0 + 3.0, v * 62.0)) : 0.5;
        c *= 1.0 + k2 * 0.2 * (g - 0.5) - k1 * 0.17 * smoothstep(0.55, 0.85, h);
        c = mix(c, c * vec3(1.14, 1.15, 1.17) + 0.012, k2 * smoothstep(0.62, 0.86, sfNoise(vec2(q.x * 2.1 + 9.0, v * 6.0))));   // rubbed paler in places
      }
    }
  }
  // Polished metal: the sky lies along the top of it, the sea under it, and a thin bright line between. n, v: the view-space normal and the way to the eye; up: the sky's way.
  void surfMetal(inout vec3 c, vec3 n, vec3 v, vec3 up) {
    if (dot(n, v) < 0.0) n = -n;
    float y = dot(reflect(-v, n), up), e = 1.0 - max(dot(n, v), 0.0);
    c *= 0.78 + 0.3 * smoothstep(-0.5, 0.1, y);
    c += (c * 0.7 + 0.13) * (0.85 * smoothstep(0.5, 0.62, y) * (1.0 - smoothstep(0.8, 0.93, y)) + 0.25 * e * e);
  }
  // The painted inside of an open boat: the laps of her planks showing through the paint, and what boots leave low down.
  void surfInside(inout vec3 c, vec3 p) {
    vec3 n = normalize(cross(dFdx(p), dFdy(p)) + vec3(0.0, 1e-9, 0.0)); float up = abs(n.y);
    if (up > 0.86) return;
    float s = p.y / 0.105 + 0.3, a = fwidth(s), k = clamp(1.2 - a * 2.5, 0.0, 1.0), f = fract(s);
    c *= 1.0 - k * 0.2 * (1.0 - smoothstep(0.02, 0.09 + a, f)) + k * 0.035 * smoothstep(0.75, 1.0, f);
    c *= 1.0 - 0.1 * smoothstep(0.45, 0.8, sfNoise(p.zy * vec2(5.0, 13.0))) * (1.0 - smoothstep(0.1, 0.34, p.y));
  }
  // Painted boarding: the joints of its boards, one a hand's breadth over the other, and the paint thin and dull in places.
  void surfBoards(inout vec3 c, vec3 p) {
    float s = p.y / 0.135, a = fwidth(s), k = clamp(1.15 - a * 2.6, 0.0, 1.0), f = fract(s);
    c *= 1.0 - k * 0.17 * (1.0 - smoothstep(0.02, 0.07 + a, f)) + k * 0.03 * smoothstep(0.8, 1.0, f);
    c *= 1.0 - 0.07 * smoothstep(0.42, 0.8, sfNoise(vec2(p.z + p.x, p.y) * vec2(2.4, 7.0)));
  }
  // Deck planks worn pale where feet go: f = (z at the middle, half its length, half its width, strength) on the centre line.
  float surfWorn(vec3 p, vec4 f) { float e = length(vec2(p.x / f.z, (p.z - f.x) / f.y)); return f.w * (1.0 - smoothstep(0.35, 1.0, e + 0.5 * (sfNoise(p.xz * vec2(9.0, 3.0)) - 0.5))); }`;
/** After the colour is set (fragment, inside main): wood and metal keep their warmth in the shade. Under the toon light a thing in shade is lit by the
 *  sea-coloured sky alone, which turned brass olive and teak grey-green; a little of the sun's light, warm, comes back to them off the deck and the sails (so none at night). f: how much. */
export const surfWarm = (f) => `
  #if NUM_DIR_LIGHTS > 0
    totalEmissiveRadiance += diffuseColor.rgb * vec3(0.3, 0.17, 0.05) * directionalLights[0].color * (${f} * RECIPROCAL_PI);
  #endif
`;   // (ends its line: nothing may follow #endif)
/** For a toon material of the boat's that carries aDeck but not the hull's own shader (the masts and spars). */
export function surfShader(sh) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDeck; varying vec4 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = vec4(position, aDeck);');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vSurf;\n' + SURF_GLSL)
    .replace('#include <color_fragment>', '#include <color_fragment>\nif (vSurf.w > 0.065 && vSurf.w < 0.075) surfMetal(diffuseColor.rgb, normalize(vNormal), normalize(vViewPosition), viewMatrix[1].xyz);\nelse if (vSurf.w > 0.005 && vSurf.w < 0.065) surfPaint(diffuseColor.rgb, vSurf.xyz, floor(vSurf.w * 100.0 + 0.5));\nif (vSurf.w > 0.005 && vSurf.w < 0.075 && abs(vSurf.w - 0.05) > 0.015) {' + surfWarm('0.8') + '}');
}

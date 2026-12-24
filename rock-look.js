// Tidewright: rock on steep ground and weathered high ground, one stone for the streamed ground (terrain.js) and the cliff faces (cliff-kit.js).
//
// twStone() draws the stone, in tones only, so the colour stays the ground's own (chalk on Gullhaven, black on Emberpeak, granite in the
// north): beds that wander, vary in depth and pinch out, each cut into blocks of its own, a worn light edge where a bed stands proud
// of the one above and a shadow where it is overhung, facets in each block. Dark lava gets some beds of upright columns. The picture
// comes from the shared ground texture (ground-tex.js), laid on the face from the side it is seen from most, so nothing stretches;
// each bed changes side at its own place, so the change reads as one more joint. The second read is small facets close by and
// great blocks from afar, so a face has shape at 2 m and at 500 m, and nothing is finer than a pixel can hold. The scales along
// the ground are whole numbers of 1/4096 per metre, so the marks stay put when the origin moves (origin.js).
//
// ROCK_FRAG2 decides, pixel by pixel, whether the ground is turf or bare rock: by slope and by the ground's colour, moved about by the
// stone and by grass strokes, with a sharp ragged edge. Each side then has its own full colour (the vertex colours in between, a grey
// green, are taken apart again), and the turf's edge shades the rock below it.
import { groundTex } from './ground-tex.js';
import { WET_LOOK } from './tide-wet.js';

export const ROCK_LOOK = {
  on: true,                 // false: tiles built from then on draw no rock detail (compile time; for before/after shots)
  v: 2,                     // 1: the look before (evenly spaced beds and joints in lines), exactly the old text; also for the cliff faces
  steep: [0.78, 0.62],      // the normal's up component: no rock at the first (slope 0.8), full at the second (slope 1.27)
  bare: [0.62, 0.5],        // and turf gives way to bare rock between these (slope 1.27 to 1.73), up to `bareMax`
  bareMax: 0.45,            // (v 1 only)
  bed: 2.6,                 // m: the depth of one bed (v 2: of a middling one)
  high: [18, 48],           // m above the sea: high grass weathers in between these
  fine: [0.0035, 0.009],     // v 2: m a pixel covers: within the first the grain, pits and chips are full, past the second they are gone and cost nothing (about 5 m off)
  ragged: 0.55,             // v 2: how far the stone and the tufts move the edge between turf and rock
};
const gf = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
export const rockV2 = () => ROCK_LOOK.on && ROCK_LOOK.v !== 1;
/** The uniforms both materials need (none for v 1). */
export const rockUniforms = () => (rockV2() ? { uTwRockTex: groundTex() } : {});

/** The finest layer, for a stone within arm's reach (one more read, only there): grains, pits and small chips with crisp edges, a repeat of 0.55 m, turned.
 *  u: metres on the face, moved by its facets so that the repeat does not show; g: how much of it; a: patches (-0.5 to 0.5); kind as in twStone. A tone about 0, its mean over the texture
 *  taken off. Chalk keeps smooth with a few pocks, lava is full of small holes with a lit rim, other stone has a speckle of dark and light grains. */
const FINE_GLSL = `
float twStoneFine(vec2 u, vec2 ux, vec2 uy, float g, float a, float kind) {
  const mat2 M = mat2(1.75, 0.5, -0.5, 1.75);
  vec4 t = textureGrad(uTwRockTex, M * u, M * ux, M * uy) - 0.5;
  float deep = clamp(0.75 + 2.2 * t.r, 0.3, 1.3), chip = max(t.b, -0.4), worn = smoothstep(-0.12, 0.1, a + t.a * 0.6);          // no two pits alike; small facets with a crack between, in patches
  float v = kind > 0.5 ? 0.022 - 0.38 * smoothstep(0.12, 0.2, t.g) * deep + 0.15 * smoothstep(0.03, 0.08, t.g) * (1.0 - smoothstep(0.1, 0.14, t.g)) + 0.2 * chip * worn
    : kind < -0.5 ? 0.004 - 0.13 * smoothstep(0.2, 0.27, t.g) * worn * deep + 0.06 * t.g + 0.08 * chip * worn
    : 0.003 + 0.14 * smoothstep(0.09, 0.15, -t.g) - 0.27 * smoothstep(0.13, 0.19, t.g) * deep + 0.3 * t.g + 0.27 * chip * worn + 0.18 * t.r;
  return v * g;
}`;
/** GLSL for the fragment head: twRockMottle(p, dx, dy) and twStone(...). dx, dy: dFdx and dFdy of the world position, taken outside any branch. */
export const STONE_HEAD = () => `
uniform sampler2D uTwRockTex;${FINE_GLSL}
// large soft blotches, 0 to 1 (a repeat of about 40 m), slanted so that a wall does not draw them out into streaks
float twRockMottle(vec3 p, vec3 dx, vec3 dy) {
  return textureGrad(uTwRockTex, (p.xz + p.y * vec2(0.35, -0.6)) * 0.0244140625, (dx.xz + dx.y * vec2(0.35, -0.6)) * 0.0244140625, (dy.xz + dy.y * vec2(0.35, -0.6)) * 0.0244140625).a;
}
// p: world position; n: unit normal; fw: metres a pixel covers; m: twRockMottle; kind: 1 on dark lava, -1 on white chalk, 0 on any other stone.
// Returns x: the tone (1 is the ground's own colour), y: 1 on the worn top edge of a bed, z: grass strokes (-0.5 to 0.5), w: the blocks and their facets (about -0.7 to 0.7), which move an edge about at two scales
float twStGrain = 0.0;   // left by twStone: the pebbly grain of its second read (-0.5 to 0.5), 0 from afar; the barnacles on the cliff faces sit on it
vec4 twStone(vec3 p, vec3 n, vec3 dx, vec3 dy, float fw, float m, float kind) {
  bool lava = kind > 0.5, chalk = kind < -0.5;                                                       // chalk: broad faces, thin level lines of flint, a few clean upright breaks
  float y = p.y + (m - 0.5) * (chalk ? 0.8 : 2.4), q = y / (chalk ? 3.7 : ${gf(ROCK_LOOK.bed)}); q += 0.3 * sin(q * 2.1 + 1.0);      // beds of uneven depth that wander
  float k = floor(q), f = fract(q), up = step(0.5, f);
  vec2 h = fract(sin(vec2(k, k + up * 2.0 - 1.0) * 12.9898 + 4.1) * 43758.5453);                    // this bed's number and the next one's
  vec3 a = abs(n); float j = (m - 0.5) * 0.7;
  bool top = n.y + j * 0.3 > 0.77, side = a.x + j + (h.x - 0.5) * 0.3 > a.z;
  vec2 u = top ? p.xz : vec2(side ? p.z : p.x, y), ux = top ? dx.xz : vec2(side ? dx.z : dx.x, dx.y), uy = top ? dy.xz : vec2(side ? dy.z : dy.x, dy.y);
  if (top) u += 0.7 * sin(u.yx * 0.44945536 + vec2(0.0, 2.0));        // slabs drawn out here, crowded there (whole waves in 4096 m)
  else if (!chalk) u.x += h.x * 23.0;                                                                      // each bed has joints of its own
  bool cols = lava && !top && h.x > 0.3;                                                            // upright columns in most lava flows, rubble between them
  vec2 s = top ? vec2(0.05859375, 0.09765625) : cols ? vec2(0.2197265625, 0.034) : chalk ? vec2(0.0390625, 0.011) : vec2(0.05859375, 0.185);
  float b1 = textureGrad(uTwRockTex, u * s, ux * s, uy * s).b - 0.5; b1 = max(b1, mix(-0.12, top ? -0.26 : cols ? -0.55 : -0.34, smoothstep(0.38, 0.62, m)));   // the joints close up here and there
  bool near = fw < 0.13;
  vec2 s2 = near ? (cols ? vec2(0.439453125, 0.17) : vec2(0.3173828125, 0.439453125)) : cols ? vec2(0.048828125, 0.014) : chalk ? vec2(0.01953125, 0.0146484375) : vec2(0.0146484375, 0.030517578125);
  vec4 t2 = textureGrad(uTwRockTex, u * s2 + u.yx * s2 * 0.2 + 0.37 + b1 * 0.12, ux * s2 + ux.yx * s2 * 0.2, uy * s2 + uy.yx * s2 * 0.2);
  twStGrain = near ? t2.g - 0.5 : 0.0;
  float b2 = max(t2.b - 0.5, mix(-0.06, -0.5, smoothstep(0.4, 0.62, t2.a))), k2 = near ? mix(0.3, 0.75, smoothstep(0.35, 0.65, m)) * (1.0 - smoothstep(0.05, 0.125, fw)) : 0.5 * smoothstep(0.135, 0.4, fw);
  float beds = (1.0 - smoothstep(0.5, 1.5, fw)) * (1.0 - smoothstep(0.78, 0.9, n.y)), fine = beds * (1.0 - smoothstep(0.12, 0.5, fw));
  float e = max(0.0, (up > 0.5 ? 1.0 - f : f) + b1 * 0.07 + (near ? b2 * 0.06 : 0.0));                // to the edge between two beds, chipped
  float proud = (h.x - h.y) * (up * 2.0 - 1.0);                                                       // does the lower one stand out, or the upper?
  fine *= smoothstep(0.34, 0.52, m + (h.x + h.y - 1.0) * 0.12);                                       // the seams pinch out
  float lip = up * smoothstep(0.02, 0.3, proud) * (1.0 - smoothstep(0.03, 0.12, e)) * fine;
  float under = up * smoothstep(0.02, 0.3, -proud) * (1.0 - smoothstep(0.0, 0.3, e)) * fine;
  float seam = (1.0 - smoothstep(0.012, 0.05 + fw * 0.15, e)) * fine;
  float t = 1.0 + 0.3 * beds * (h.x - 0.5) + 0.72 * b1 + k2 * b2 + 0.45 * (m - 0.5);
  t *= (1.0 + 0.2 * lip) * (1.0 - 0.34 * under) * (1.0 - 0.38 * seam);
  if (chalk) t = (1.03 + 0.07 * beds * (h.x - 0.5) + 0.36 * b1 + 0.3 * k2 * b2 + 0.2 * (m - 0.5)) * (1.0 - 0.1 * under) * (1.0 - 0.6 * (1.0 - smoothstep(0.008, 0.028 + fw * 0.15, e)) * fine * smoothstep(-0.12, 0.08, near ? b2 : 0.0));   // (flint lies in nodules)
  else if (lava) t += 0.2 * b1 + (near ? 0.35 * (t2.g - 0.5) * (1.0 - smoothstep(0.02, 0.06, fw)) : 0.0);
  if (fw < ${gf(ROCK_LOOK.fine[1])}) {
    float g = 1.0 - smoothstep(${gf(ROCK_LOOK.fine[0])}, ${gf(ROCK_LOOK.fine[1])}, fw), v = twStoneFine(u + b2 * 0.07, ux, uy, g, t2.a - 0.5, kind);
    t *= (1.0 + v) * (1.0 - (chalk ? 0.0 : 0.2) * g * smoothstep(0.27, 0.34, max(-b1, -b2) - v * 0.4));       // and the joints get a crisp, crumbling core
  }
  return vec4(max(t, 0.3), lip, near ? (t2.r - 0.5) * (1.0 - smoothstep(0.04, 0.125, fw)) : 0.0, b1 + 0.55 * b2);
}
// a stone colour with its tone laid on: shadows a little cooler, lights a little warmer, as they are painted
vec3 twStoneTint(vec3 c, float t) { return c * t * mix(vec3(0.93, 0.98, 1.07), vec3(1.05, 1.0, 0.93), smoothstep(0.6, 1.3, t)); }`;

/** The ground's own part, after its colour is known (terrain.js, after color_fragment). Leaves twRockK: how much of the pixel is bare rock. */
export const ROCK_FRAG2 = () => `
        float twRockK = 0.0;
        vec3 twRdx = twDx, twRdy = twDy;   // (terrain.js: the derivatives and the unit normal are taken once for all the ground's layers)
        if (vTwWorld.y > -0.5 && uTwUw.x < 0.5 && (vTwWorld.y > 0.8 || twNu.y < ${gf(ROCK_LOOK.steep[0])})) {   // low gentle ground has no rock: every term below is 0 there
          vec3 twRn = twNu, twRc = diffuseColor.rgb;
          float twRl = dot(twRc, vec3(0.3, 0.55, 0.15));
          float twRgr = (twRc.g - max(twRc.r, twRc.b)) / max(twRc.g, 0.001), twRg = clamp(twRgr * 2.2, 0.0, 1.0);        // how much of the colour is turf
          float twRgrey = 1.0 - smoothstep(0.36, 0.48, (twRc.r - twRc.b) / max(max(twRc.r, twRc.b), 0.001));   // painted as stone (or stone and turf), not sand or earth
          float twDark = (1.0 - smoothstep(0.075, 0.095, twRl)) * smoothstep(-0.06, 0.0, (twRc.r - twRc.b) / max(max(twRc.r, twRc.b), 0.001));   // (lava is warm; the fjord's dark gneiss is cool and lies in level beds)
          // (black sand counts as lava, and stays sand until it is steeper and higher: the next lines)
          float twRsl = max(1.0 - smoothstep(${gf(ROCK_LOOK.steep[1])}, ${gf(ROCK_LOOK.steep[0])}, twRn.y),
            twRgrey * (1.0 - smoothstep(0.96 - 0.07 * twDark, 0.997 - 0.03 * twDark, twRn.y)) * smoothstep(0.8 + 1.6 * twDark, 2.0 + 2.4 * twDark, vTwWorld.y));
          // snow lies on stone the way turf does: white and not warm (chalk is), it stays on all but the steepest ground and breaks off with an edge
          float twSnow = smoothstep(0.26, 0.42, twRl) * (1.0 - smoothstep(0.05, 0.11, (twRc.r - twRc.b) / max(twRc.r, 0.001)));
          float twRb = max((1.0 - max(smoothstep(0.25, 0.95, twRg), twSnow)) * twRsl, 0.95 * (1.0 - twSnow) * (1.0 - smoothstep(${gf(ROCK_LOOK.bare[1])}, ${gf(ROCK_LOOK.bare[0])}, twRn.y)));
          // where the colour is stone and turf half and half, a grey green: the turf's own colour again (stone is drawn over it below)
          float twEdge = clamp((twRg - 0.02) * 12.0, 0.0, 1.0), twRmix = twEdge * twRgrey * smoothstep(0.8, 2.0, vTwWorld.y), twRp = clamp(twRg * 0.78 + max(0.0, twRgr * 1.72 - 0.78), 0.4, 1.0);
          diffuseColor.rgb = mix(twRc, mix(twRl * vec3(0.84, 1.16, 0.5), max(vec3(0.0), twRl + (twRc - twRl) / twRp), smoothstep(0.5, 1.0, twRg)), twRmix);
          float twHiH = smoothstep(${gf(ROCK_LOOK.high[0])}, ${gf(ROCK_LOOK.high[1])}, vTwWorld.y) * (1.0 - twRb) * (1.0 - smoothstep(0.5, 0.62, twRl)) * (uTwCold > 0.5 ? 1.0 - twSnow : 1.0);   // high ground, not snow
          if (twRb > 0.02 || twHiH > 0.02) {
            float twRm = twMo = twRockMottle(vTwWorld, twRdx, twRdy);                                       // (twMo: terrain.js; ground-detail.js draws with the same read)
            float twFw = sqrt(length(twRdx) * length(twRdy)), twOut = 0.0;                                // metres one pixel covers
            if (twHiH > 0.02) {                                                                           // the downs and the tops: wind-burnt grass, heath, outcrops
              float twN1 = textureGrad(uTwRockTex, vTwWorld.zx * 0.005859375, twRdx.zx * 0.005859375, twRdy.zx * 0.005859375).a, twN2 = twRm - 0.5;
              diffuseColor.rgb *= 1.0 + twHiH * (0.35 * (twN1 - 0.5) + 0.3 * twN2);
              float twHi = twHiH * smoothstep(0.0, 0.06, twRc.g - twRc.r);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(twRl) * vec3(1.25, 1.12, 0.6), twHi * 0.5 * smoothstep(0.52, 0.64, twN1 + twN2 * 0.5));
              diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 0.7, 0.78), twHi * 0.6 * smoothstep(0.54, 0.66, 1.0 - twN1 + twN2 * 0.5));
              twOut = 0.92 * twHi * smoothstep(0.62, 0.86, twN1 * 0.6 + twN2 * 0.7 + 0.2 + 0.5 * (1.0 - twRn.y));   // more where it slopes
              twRb = max(twRb, twOut);
            }
            twEdge = max(twEdge, clamp(twSnow * 8.0, 0.0, 1.0));
            float twEw = 0.05 + min(0.4, twFw * (twOut > 0.001 ? 2.2 : 0.7)) + 0.16 * (1.0 - twEdge) * (1.0 - step(0.001, twOut));      // sand and earth give way more softly
            // the stone is worked out only where it can show: 0.86, 0.35 and 0.275 are the most twS.w and twS.z can add to twT below; an outcrop's thin turf starts at 0.12
            if (twRb > 0.02 && twRb + ${gf(ROCK_LOOK.ragged)} * ((twOut > 0.001 ? 0.86 : 0.35) + (twRm - 0.5) * 0.9 + 0.275 * twEdge) > (twOut > 0.001 ? 0.12 : 0.5 - twEw)) {
              vec4 twS = twStone(uTwCold > 0.5 ? twTurn(vTwWorld) : vTwWorld, uTwCold > 0.5 ? twTurn(twRn) * vec3(0.7071, 1.0, 0.7071) : twRn, uTwCold > 0.5 ? twTurn(twRdx) : twRdx, uTwCold > 0.5 ? twTurn(twRdy) : twRdy, twFw, twRm, twDark > 0.5 ? 1.0 : twRl > 0.5 && twSnow < 0.5 ? -1.0 : 0.0);
              float twT = twRb + ${gf(ROCK_LOOK.ragged)} * (twS.w * (twOut > 0.001 ? 1.1 : 0.45) + (twRm - 0.5) * 0.9 - (twS.z * 0.55 + twS.y * 0.25) * twEdge);   // turf keeps to the ledges
              twRockK = smoothstep(0.5 - twEw, 0.5 + twEw, twT);
              // take the blend of the two apart: the rock without its green, the turf without its grey
              vec3 twRock = vec3(twRc.r, mix(twRc.g, min(twRc.g, mix(twRc.r, twRc.b, 0.25)), step(twRc.r, twRc.g)), twRc.b) * (1.0 + 0.25 * twRg);
              twRock = mix(twRock, vec3(1.12, 1.08, 0.96) * min(twRl * 1.25, 0.26) * (0.8 + 0.5 * twRm), min(1.0, twOut * 8.0));
              float twMoss = (twEdge * 0.5 + 0.35 * smoothstep(0.5, 0.62, twRm)) * twS.y * (1.0 - clamp(twSnow * 8.0, 0.0, 1.0));
              twRock = mix(twStoneTint(twRock, twS.x), twRock * vec3(0.72, 0.92, 0.42), twMoss);
              twRock *= 1.0 - 0.3 * twEdge * (1.0 - smoothstep(0.5, 0.72, twT)) * (1.0 - smoothstep(0.02, 0.09, twFw)) * step(twOut, 0.001);                // under the edge of thick turf, close by; an outcrop on the downs is flush
              float twThin = smoothstep(0.001, 0.05, twOut) * smoothstep(0.12, 0.42, twT) * (0.55 + twS.z);                                   // short dry turf and a little soil where the ground is thin
              diffuseColor.rgb = mix(mix(diffuseColor.rgb, twRl * vec3(1.22, 1.06, 0.6), twThin), twRock, twRockK);
            }
          }
        }`;

/** The weed and the barnacles at the foot of a cliff face, at the levels and in the colours of the bare rock beside it (tide-wet.js wetFrag2), so that no joint shows; from the marks already read. */
const faceTide = () => {
  if (WET_LOOK.v !== 2) return '';
  const L = WET_LOOK, K = L.rock, v3 = (a) => `vec3(${a.map(gf).join(', ')})`;
  return `
        if (vTwWorld.y < ${gf(L.to)} && vTwWorld.y > ${gf(L.from)}) {
          float sWn = 1.0 - smoothstep(${gf(L.near[0])}, ${gf(L.near[1])}, distance(cameraPosition, vTwWorld)), sWl = dot(sR, vec3(0.3, 0.55, 0.15)), sWq = vTwWorld.y + (sM - 0.5) * 0.5 + sS.w * 0.3;
          float sWd = (1.0 - smoothstep(${gf(K.weed[0])}, ${gf(K.weed[1])}, sWq - sS.z * 0.35)) * smoothstep(${gf(L.from)}, ${gf(L.from + 0.55)}, vTwWorld.y);
          sR = mix(sR, ${v3(K.weedCol)} * (min(sWl, 0.3) * 0.6 + 0.03) * (1.0 + sS.z * 1.6), 0.75 * sWd * sWn);
          float sWb = smoothstep(${gf(K.barn[0])}, ${gf(+(K.barn[0] + 0.15).toFixed(4))}, sWq) * (1.0 - smoothstep(${gf(+(K.barn[1] - 0.3).toFixed(4))}, ${gf(K.barn[1])}, sWq)) * smoothstep(0.38, 0.6, sM);
          sR = mix(sR, vec3(0.62, 0.59, 0.52) * (0.4 + 0.9 * min(sWl, 0.6)), 0.36 * sWb * sWn * smoothstep(0.13, 0.2, twStGrain) * smoothstep(0.03, 0.09, abs(sS.z)) * (1.0 - smoothstep(0.03, 0.09, sFw)));
        }`;
};
/** The cliff faces' part (cliff-kit.js strataMaterial), after their vertex colour is known: c = the four band colours and foot = the wet foot, as GLSL. */
export const FACE_FRAG2 = (c, foot) => `
      vec3 sDx = dFdx(vTwWorld), sDy = dFdy(vTwWorld);
      {
        vec3 sC = diffuseColor.rgb;
        float sM = twRockMottle(vTwWorld, sDx, sDy), sFw = sqrt(length(sDx) * length(sDy));
        float sQ = (vTwWorld.y + 2.5 + (sM - 0.5) * 4.0) / 4.5 + 0.8 * sin(vTwWorld.x * 0.031 + vTwWorld.z * 0.027);   // the colour bands, about 4.5 m deep
        float sH = fract(sin(floor(sQ) * 12.9898 + 4.1) * 43758.5453), sL = dot(${c[0]}, vec3(0.3, 0.55, 0.15));
        vec3 sB = sH < 0.25 ? ${c[0]} : sH < 0.5 ? ${c[1]} : sH < 0.75 ? ${c[2]} : ${c[3]};
        vec4 sS = twStone(vTwWorld, normalize(vTwNormal), sDx, sDy, sFw, sM, sL < 0.085 ? 1.0 : sL > 0.5 ? -1.0 : 0.0);
        float sG = clamp(((sC.g - max(sC.r, sC.b)) / max(sC.g, 0.001) - 0.02) * 8.0, 0.0, 1.0), sN = normalize(vTwNormal).y;   // the green lip along the top: turf that hangs over the edge in clumps
        float sT = 1.0 - sG * mix(0.58, 1.0, smoothstep(0.35, 0.75, sN)) + ${gf(ROCK_LOOK.ragged)} * (sS.w * 0.5 + (sM - 0.5) * 0.9 - sS.z * 0.6), sE = 0.06 + min(0.3, sFw * 0.7), sK = smoothstep(0.5 - sE, 0.5 + sE, sT);
        vec3 sR = ${c[0]} * (0.96 + 0.08 * sM) * mix(vec3(1.0), sB / max(vec3(0.01), ${c[0]}), sL > 0.5 ? 0.3 : 0.8);
        sR = mix(sR, min(sC, vec3(1.0)) * mix(vec3(1.0), sB / max(vec3(0.01), ${c[0]}), sL > 0.5 ? 0.3 : 1.0), step(sG, 0.001));      // (where there is no green, the face's own wash)
        sR = mix(twStoneTint(sR, sS.x), sR * vec3(0.72, 0.92, 0.42), 0.35 * sS.y * smoothstep(0.5, 0.62, sM));
        if (sL > 0.5) sR *= vec3(1.05, 1.07, 1.12);                                               // chalk is white, not cream
        sR *= 1.0 - 0.3 * clamp(sG * 12.0, 0.0, 1.0) * (1.0 - smoothstep(0.5, 0.72, sT));     // the shade under the turf
        sR = mix(${foot} * mix(1.0, sS.x, 0.7) * (sL > 0.5 ? 0.72 : 1.0), sR, smoothstep(-0.2, 1.3, vTwWorld.y + (sM - 0.5) * 1.6 + sS.w * 0.8));    // the wet foot, at the tide${faceTide()}
        diffuseColor.rgb = mix(sC, sR, sK);
      }`;

/** Boulders and shore rocks (shore.js mats().rock): facets and cracks a hand or two across, one read (one more within about 5 m), for the fragment head and after the colour.
 *  foot: GLSL for the metres above the rock's own foot (world.js, the boulders inland): moss on top and a damp, earthy foot as well; when: a GLSL test, for a
 *  material that draws other things too. */
export const PROP_HEAD = () => (rockV2() ? 'uniform sampler2D uTwRockTex;' + FINE_GLSL : '');
export const PROP_FRAG = (foot = '', when = '') => (!rockV2() ? '' : `
      {
        vec3 rX = dFdx(vTwWorld), rY = dFdy(vTwWorld);${when && `
        if (${when}) {`}
        vec3 rA = abs(vTwNormal); rA.x += 0.16 * sin(vTwWorld.y * 5.0 + 1.6 * sin(vTwWorld.y * 11.0));   // (where the side it is painted from changes, a crooked joint)
        vec2 rU = rA.y > max(rA.x, rA.z) ? vTwWorld.xz : rA.x > rA.z ? vTwWorld.zy : vTwWorld.xy;
        vec2 rDx = rA.y > max(rA.x, rA.z) ? rX.xz : rA.x > rA.z ? rX.zy : rX.xy, rDy = rA.y > max(rA.x, rA.z) ? rY.xz : rA.x > rA.z ? rY.zy : rY.xy;
        rU += 0.2 * sin(rU.yx * 1.1 + vTwWorld.y * 0.3);                                           // facets of uneven size
        vec4 rT = textureGrad(uTwRockTex, rU * vec2(0.341796875, 0.419921875), rDx * vec2(0.341796875, 0.419921875), rDy * vec2(0.341796875, 0.419921875));
        float rV = 1.0 + 0.6 * max(rT.b - 0.5, mix(-0.08, -0.4, smoothstep(0.42, 0.62, rT.a))) + 0.4 * (rT.a - 0.5), rF = sqrt(length(rX) * length(rY));
        if (rF < ${gf(ROCK_LOOK.fine[1])}) rV *= 1.0 + twStoneFine(rU + (rT.b - 0.5) * 0.07, rDx, rDy, 1.0 - smoothstep(${gf(ROCK_LOOK.fine[0])}, ${gf(ROCK_LOOK.fine[1])}, rF), rT.a - 0.5, 0.0);
        diffuseColor.rgb *= rV * mix(vec3(0.95, 0.99, 1.05), vec3(1.04, 1.0, 0.95), smoothstep(0.7, 1.25, rV));${foot && `
        diffuseColor.rgb *= vec3(1.17, 1.12, 1.03);
        float rL = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)), rE = (rT.r - 0.5) * 0.5 + (rT.a - 0.5) * 1.1, rH = ${foot};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.16, 1.1, 0.8) * (rL * 0.8 + 0.06), 0.55 * smoothstep(0.1, 0.16, rE - 0.06 + 0.3 * (rT.g - 0.5)));      // lichen, in pale crusts
        diffuseColor.rgb *= mix(vec3(0.58, 0.57, 0.5), vec3(1.0), smoothstep(-0.05, 0.32, rH + rE * 0.4));                                       // the damp foot
        float rM = smoothstep(0.86, 0.98, vTwNormal.y + rE * 0.75 + 0.05);                                                                     // moss, where it lies level
        diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.25 * smoothstep(0.76, 0.9, vTwNormal.y + rE * 0.75 + 0.05)), vec3(0.17, 0.27, 0.07) * (0.55 + 0.9 * rT.r), rM * 0.9);`}${when && '\n        }'}
      }`);
/** Worn facets: the corners from vertex n0 on share their facets' mean normal and tone by k, so a rock catches the light as one body with soft arrises. Changes C, returns the normals. */
function worn(P, C, n0, k) {
  const n = P.length / 3, at = new Map(), F = [], out = [];
  const key = (i) => `${Math.round(P[i * 3] * 200)},${Math.round(P[i * 3 + 1] * 200)},${Math.round(P[i * 3 + 2] * 200)}`;
  for (let i = n0; i < n; i++) {
    if ((i - n0) % 3 === 0) {
      const o = i * 3, ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2], bx = P[o + 6] - P[o], by = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2];
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1; F.push([x / l, y / l, z / l]);
    }
    const f = F[F.length - 1], q = key(i); let e = at.get(q); if (!e) at.set(q, (e = [0, 0, 0, 0, 0, 0, 0]));
    for (let c = 0; c < 3; c++) { e[c] += f[c]; e[c + 3] += C[i * 3 + c]; } e[6]++;
  }
  for (let i = n0; i < n; i++) {
    const f = F[((i - n0) / 3) | 0], e = at.get(key(i)), l = Math.hypot(e[0], e[1], e[2]) || 1, v = [0, 1, 2].map((c) => f[c] * (1 - k) + e[c] / l * k), m = Math.hypot(v[0], v[1], v[2]) || 1;
    for (let c = 0; c < 3; c++) { out.push(v[c] / m); C[i * 3 + c] += (e[c + 3] / e[6] - C[i * 3 + c]) * k; }
  }
  return out;
}
/**
 * Wear a boulder just added to a Builder (world.js), from its vertex n0 on. y: the ground at its foot. Its vertices are marked (aLf.y = -1, aLf.x = m above
 * the foot) for the props shader. Colliders, triangles and the random stream stay as they were.
 */
export function wearRock(b, n0, y, k = 0.6) {
  while (b.lf.length < n0 * 3) b.lf.push(0, 0, 0); while (b.nrm.length < n0 * 3) b.nrm.push(0, 0, 0);
  for (const v of worn(b.pos, b.col, n0, k)) b.nrm.push(v);
  for (let i = n0; i < b.pos.length / 3; i++) b.lf.push(b.pos[i * 3 + 1] - y, -1, 0);
}
/** The same for a finished triangle soup (the shore rocks, shore.js). */
export function wearGeo(g, k = 0.6) { if (rockV2()) { g.attributes.normal.array.set(worn(g.attributes.position.array, g.attributes.color.array, 0, k)); } return g; }

// Tidewright: the ground up close. Grass, sand, soil and stone painted per pixel by the ground's own shader (terrain.js).
//
// The ground tiles have one colour per vertex, a metre or more apart, so near the camera the ground was a blurred wash. Here every pixel
// near the camera looks at its own colour (green, tan, grey, white) and at how it lies, and gets that ground's marks from the one painted
// texture (ground-tex.js): tufts of brush strokes on grass, grain and pebbles on sand and soil, cracked slabs on level grey ground, wind
// ripples on a dry flat beach, next to nothing on snow. Where grass meets sand, soil, a footpath or an outcrop, the tufts break the blurred
// edge. The marks multiply the painted colour with a mean of 1, so an island keeps its own colours and its brightness, and they dissolve
// into larger ones, patches of lighter and darker turf, and those into the plain colour with distance. Steep rock is terrain.js ROCK_FRAG's; under water and in the sea's mirror there is nothing.
//
// Cost: two texture reads a pixel near the camera (the mottling, which rock-look.js shares, and the strokes, which ground-ways.js shares), three where one scale gives way to the next, one in the middle distance (the great patches, the strokes' picture 16 times as large), none beyond 450 m;
// nothing on bare rock. The strokes come in two sizes, 1.3 and 5.3 m to a repeat, laid over each other once in a texture of their own (strokeTex), so they are one read. A pixel is
// painted from above or, where the ground is steep, from the side it faces, never blended, so nothing stretches down a slope; the change
// of side only shows as strokes that end. Every read is a textureGrad with derivatives taken outside the branches (terrain.js: twDx, twDy,
// and the unit normal twNu, one set for everything the ground's shader adds). Sand and stone are only worked out where it is not all grass.
// GROUND_DETAIL.setQuality(k), live: how far out it reaches, 1 = all of it (High, Ultra), 0.5 = half as far, 0 = none; Low and Medium can pass less.
// GROUND_DETAIL.on = false before the world is built: the shader text is as it was.
import * as THREE from 'three';
import { groundTex, GROUND_TEX } from './ground-tex.js';
import { rockV2 } from './rock-look.js';

/** Every number of the look. Distances in m; colours are linear multipliers. */
export const GROUND_LOOK = {
  strength: 1,                    // of everything (a uniform: GROUND_DETAIL.uniforms.uTwGdK.x, live; .y is 1 / the reach, setQuality)
  strokes: [622, 468],            // the strokes' scale, as (cos, sin) of 1 / 4096 a metre: a repeat of 5.3 m, turned (the fine ones 1.3 m: strokeTex); the mottling is the rock's, a repeat of 41 m. Whole numbers: the marks keep their place when the origin moves by 4096 m
  near: [24, 62],                 // the strokes and the grain dissolve between these
  alone: [12, 22, 1.2],          // between the first two the fine strokes get finer than a pixel (the mipmaps drop them): the broad ones are then this much stronger, and more so in some of the mottling's blotches than in others, so that their repeat does not show
  mid: [22, 70],                  // between these the mottling gives way to the great patches: the strokes' picture again, 16 times as large: lighter and darker turf 3 to 20 m across, in tussocks of 2 and 7 m
  far: [300, 450],                // which dissolve between these
  great: [38, 29],                // that scale, as `strokes`: a repeat of 86 m
  patch: [0.12, 0.07, 0.015], dab: 0.5, tuss: [0.8, 0.66, 0.52],     // the patches: how much lighter and yellower than the mean (the rest darker by as much), how far the tussocks push their edges about; and the tussocks' own tone
  side: [0.58, 0.12],              // painted from the side below this up component of the normal, the line wandering by this much (until there, strokes painted from above only get longer down the slope, as grass hangs)
  hang: 0.62,                     // on the side the strokes are longer down the fall line (their scale up and down)
  root: [0.5, 0.62, 0.7], tip: [1.5, 1.38, 1.3],            // grass: the tone at the root (cooler) and at the tip (yellower); they average 1
  grassMix: 0.64,                 // how much of the grass is the fine strokes, the rest the broad ones (in the texture)
  grassLift: 1.005,               // evens out what the eye loses to the darker roots
  sand: 0.5, sandMix: 0.68, sandDark: 1.8,    // the grain, how much of it is the fine one (in the texture), and how many times stronger on black sand (the eye sees less of it there)
  ripple: 0.085, rippleLen: 0.19, rippleH: [0.9, 1.5, 4, 7], rippleFlat: [0.965, 0.99],   // wind ripples: how strong, m from crest to crest, on dry sand between these heights, where it lies this flat
  stone: 0.56, stoneMix: [0.5, 0.3, 0.2],       // the slabs of level grey ground: small ones, large ones, blotches (in the texture)
  snow: 0.014,                    // the drift on snow
  mottleTint: [0.26, 0.17, 0.12], // the large blotches: warm where light, cool where dark
  mottleSand: 0.5,                // and how much of that on sand
  edge: 1.1, edgeWander: 0.7, edgeSoft: 0.1,     // how far the tufts push the grass's edge about, how far it wanders between them, and how soft it is up close
  edgeGrass: [0.89, 0.975, 0.84], edgeSand: [1.15, 1.05, 1.04],   // either side of the edge the blurred colour is drawn towards grass and towards sand
};
const f = (v) => { const s = String(+(+v).toFixed(7)); return /[.e]/.test(s) ? s : s + '.0'; };
const v3 = (a) => `vec3(${a.map(f).join(', ')})`;
export const m2 = ([c, s]) => `mat2(${f(c / 4096)}, ${f(s / 4096)}, ${f(-s / 4096)}, ${f(c / 4096)})`;

const HEAD = `
uniform sampler2D uTwGdTex, uTwGsTex; uniform vec2 uTwGdK;`;
/** The mottling, as rock-look.js reads it (the same place, scale and slant, so one read serves both). */
const MOTTLE = () => (rockV2() ? 'twRockMottle(vTwWorld, twDx, twDy)' : (() => { const p = (v) => `(${v}.xz + ${v}.y * vec2(0.35, -0.6)) * 0.0244140625`; return `textureGrad(uTwGdTex, ${p('vTwWorld')}, ${p('twDx')}, ${p('twDy')}).a`; })());
const FRAG = () => { const L = GROUND_LOOK; return `
        vec3 twGq0 = (cameraPosition - vTwWorld) * uTwGdK.y; float twGd = dot(twGq0, twGq0);
        if (vTwWorld.y > uTwSea - 0.05 && twGd < ${f(L.far[1] ** 2)} && uTwUw.x < 0.5 && uTwRefl < 0.5) {
          twGd = sqrt(twGd);
          vec3 twGc = diffuseColor.rgb;
          float twGl = dot(twGc, vec3(0.3, 0.55, 0.15)) + 1e-3, twGm = max(twGc.r, max(twGc.g, twGc.b)) + 1e-3, twGs = 1.0 - min(twGc.r, min(twGc.g, twGc.b)) / twGm;
          float twGn = twNu.y, twGk = uTwGdK.x * smoothstep(-0.05, 0.12, vTwWorld.y - uTwSea);
          // what is it? green (1) to tan or grey (0); snow (the north's is blue in the hollows, and is not slabs of stone)
          float twGg = smoothstep(-0.26, 0.24, (twGc.g - twGc.r) / twGl) * smoothstep(0.18, 0.5, twGs);
          float twGw = (1.0 - smoothstep(0.14, 0.24, twGs * (twGc.b > twGc.g ? 0.4 : 1.0))) * smoothstep(0.42, 0.58, twGl);
          float twGa0 = smoothstep(${f(L.mid[0])}, ${f(L.mid[1])}, twGd), twGo = 0.0, twGa1 = mix(${f(L.mottleSand)}, 1.0, twGg) * (1.0 - 0.8 * twGw);
          vec3 twGt = vec3(1.0);
          if (twGa0 < 1.0) {
            if (twMo < 0.0) twMo = ${MOTTLE()};
            twGo = twMo - 0.5; twGt += ${v3(L.mottleTint)} * (twGo * twGa1 * (1.0 - twGa0));
          }
          twGa1 *= twGa0 * (1.0 - smoothstep(${f(L.far[0])}, ${f(L.far[1])}, twGd))${rockV2() ? ' * (1.0 - twRockK)' : ''};
          if (twGa1 > 0.0) {      // the middle distance: patches with a painted edge, softer the more ground a pixel covers
            vec4 twGp0 = textureGrad(uTwGsTex, ${m2(L.great)} * vTwWorld.xz, ${m2(L.great)} * twDx.xz, ${m2(L.great)} * twDy.xz) - 0.5; float twGp1 = 0.05 + 0.15 * max(length(twDx), length(twDy));
            twGt += twGa1 * (${v3(L.patch)} * (2.0 * smoothstep(-twGp1, twGp1, twGp0.a + twGp0.r * ${f(L.dab)}) - 1.0) + ${v3(L.tuss)} * twGp0.r);
          }
          float twGf = (1.0 - smoothstep(${f(L.near[0])}, ${f(L.near[1])}, twGd))${rockV2() ? ' * (1.0 - twRockK)' : ''};   // (bare rock has its own marks: rock-look.js)
          if (twGf > 0.0) {
            // from above, or from the side the slope faces
            vec2 twGp = vTwWorld.xz, twGa = twDx.xz, twGb = twDy.xz; bool twGh0 = twGn + twGo * ${f(L.side[1])} < ${f(L.side[0])};
            if (twGh0) {
              vec2 twGh = vec2(1.0, ${f(-L.hang)});
              if (abs(vTwNormal.x) > abs(vTwNormal.z)) { twGp = vTwWorld.zy * twGh; twGa = twDx.zy * twGh; twGb = twDy.zy * twGh; }
              else { twGp = vTwWorld.xy * twGh; twGa = twDx.xy * twGh; twGb = twDy.xy * twGh; }
            }
            vec4 twG2 = twBr;                                    // (a footpath near has read it: ground-ways.js)
            if (twGh0 || twBr.a < 0.0) twG2 = textureGrad(uTwGsTex, ${m2(L.strokes)} * twGp, ${m2(L.strokes)} * twGa, ${m2(L.strokes)} * twGb);
            float twGr = 0.5 + (twG2.r - 0.5) * (1.0 + (${f(L.alone[2] - 1)} + 1.4 * twGo) * smoothstep(${f(L.alone[0])}, ${f(L.alone[1])}, twGd));
            // the edge of the grass: tufts, not a blur
            float twGe = 4.0 * twGg * (1.0 - twGg), twGv = twGg, twGy1 = 0.0;
            if (twGe > 0.0) {
              float twGq = ${f(L.edgeSoft)} + 0.38 * (1.0 - twGf);
              twGv = mix(twGg, smoothstep(0.5 - twGq, 0.5 + twGq, twGg + ((twGr - 0.5) * ${f(L.edge)} + (twG2.a - 0.5) * ${f(L.edgeWander)}) * min(1.0, 2.0 * twGe)), twGf);
              twGt *= mix(vec3(1.0), mix(${v3(L.edgeSand)}, ${v3(L.edgeGrass)}, twGv), twGe * smoothstep(0.3, 0.6, twGs));      // (chalk and dust, between green and tan by nature, keep their colour)
            }
            vec3 twGu = mix(${v3(L.root)}, ${v3(L.tip)}, twGr) * ${f(L.grassLift)};
            // bare ground: grain, or slabs where it is grey and not a beach
            if (twGv < 1.0) {
              float twGz = (1.0 - smoothstep(0.24, 0.42, twGs)) * smoothstep(1.5, 3.5, vTwWorld.y) * (1.0 - twGw);
              twGy1 = (twG2.g - 0.5) * ${f(L.sand)}; twGy1 *= mix(${f(L.sandDark)}, 1.0, smoothstep(0.04, 0.3, twGl));
              if (vTwWorld.y > ${f(L.rippleH[0])} && vTwWorld.y < ${f(L.rippleH[3])} && twGn > ${f(L.rippleFlat[0])} && twGs > 0.3) {      // wind ripples
                float twGi = smoothstep(${f(L.rippleFlat[0])}, ${f(L.rippleFlat[1])}, twGn) * smoothstep(${f(L.rippleH[0])}, ${f(L.rippleH[1])}, vTwWorld.y) * (1.0 - smoothstep(${f(L.rippleH[2])}, ${f(L.rippleH[3])}, vTwWorld.y)) * smoothstep(0.3, 0.42, twGs) * (1.0 - twWayK);   // (none where feet go)
                float twGj = max(length(twDx.xz), length(twDy.xz)) / ${f(L.rippleLen)};      // crests a pixel covers
                twGi *= (1.0 - smoothstep(0.12, 0.4, twGj)) * smoothstep(-0.25, 0.2, twGo);
                if (twGi > 0.0) twGy1 += ${f(L.ripple)} * twGi * sin(dot(vTwWorld.xz, vec2(${f(6.28319 * 0.8 / L.rippleLen)}, ${f(6.28319 * 0.6 / L.rippleLen)})) + twGo * 26.0 + (twG2.a - 0.5) * 9.0);
              }
              twGy1 = mix(twGy1, (twG2.b - 0.5) * ${f(L.stone)} * smoothstep(0.62, 0.78, twGn), twGz);
              twGy1 = mix(twGy1, (twG2.a - 0.5) * ${f(L.snow)} * 2.0, twGw);
            }
            twGt *= mix(vec3(1.0), mix(vec3(1.0 + twGy1), twGu, twGv), twGf);
          }
          diffuseColor.rgb *= max(mix(vec3(1.0), twGt, twGk), 0.0);
        }`; };

/** The strokes in both their sizes, from ground-tex.js's picture: 1024 x 1024, a repeat of GROUND_LOOK.strokes. Four fine repeats a side, and one broad one across them, turned over so that the two do not line up.
 *  R grass, G sand, B stone, each fine and broad mixed; A the broad blotches (what an edge wanders by). Means of 0.5. */
export function bakeStrokes(src = groundTex().value.image.data, S = GROUND_TEX.size) {
  const N = S * 4, M = S - 1, L = GROUND_LOOK, out = new Uint8Array(N * N * 4), [s1, s2, s3] = L.stoneMix, g1 = L.grassMix, g2 = 1 - g1, a1 = L.sandMix, a2 = 1 - a1;
  for (let y = 0, o = 0; y < N; y++) {
    const fx = (y + 0.5) / 4 - 0.5, i0 = Math.floor(fx), tx = fx - i0, a = (i0 & M) * 4, b = ((i0 + 1) & M) * 4, row = (y & M) * S * 4;
    strokeRow(out, src, o, N, S, M, a, b, tx, row, g1, g2, a1, a2, s1, s2, s3); o += N * 4;
  }
  return out;
}
function strokeRow(out, src, o, N, S, M, a, b, tx, row, g1, g2, a1, a2, s1, s2, s3) {
  for (let x = 0; x < N; x++, o += 4) {
    const j0 = (x + 2 >> 2) - 1, ty = ((x + 2 & 3) + 0.5) / 4, p = (j0 & M) * S * 4, q = (j0 + 1 & M) * S * 4, w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
    const pa = p + a, pb = p + b, qa = q + a, qb = q + b, k = row + (x & M) * 4;
    const mo = src[pa + 3] * w00 + src[pb + 3] * w10 + src[qa + 3] * w01 + src[qb + 3] * w11;
    out[o] = src[k] * g1 + (src[pa] * w00 + src[pb] * w10 + src[qa] * w01 + src[qb] * w11) * g2 + 0.5;
    out[o + 1] = src[k + 1] * a1 + (src[pa + 1] * w00 + src[pb + 1] * w10 + src[qa + 1] * w01 + src[qb + 1] * w11) * a2 + 0.5;
    out[o + 2] = src[k + 2] * s1 + (src[pa + 2] * w00 + src[pb + 2] * w10 + src[qa + 2] * w01 + src[qb + 2] * w11) * s2 + mo * s3 + 0.5;
    out[o + 3] = mo + 0.5;
  }
}
const strokes = { value: null };
/** The shared uniform of the strokes' texture, made at the first call (about 50 ms). Never dispose it. */
export function strokeTex() {
  if (!strokes.value) {
    const N = GROUND_TEX.size * 4, t = new THREE.DataTexture(bakeStrokes(), N, N, THREE.RGBAFormat, THREE.UnsignedByteType); t.name = 'tw-ground-strokes';
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = GROUND_TEX.anisotropy; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
    strokes.value = t;
  }
  return strokes;
}

const strength = { value: new THREE.Vector2(GROUND_LOOK.strength, 1) };
const uniforms = { get uTwGdTex() { return groundTex(); }, get uTwGsTex() { return strokeTex(); }, uTwGdK: strength };   // (the texture is made when the first ground program is)
export const GROUND_DETAIL = {
  on: true,
  get uniforms() { return GROUND_DETAIL.on ? uniforms : {}; },
  /** Live, no shader is built again: how far out the marks reach, 1 (all of it: near and far in GROUND_LOOK) down to 0 (none, and no reads). */
  setQuality(k) { strength.value.y = 1 / Math.max(1e-4, Math.min(1, k)); },
  fragHead: () => (GROUND_DETAIL.on ? HEAD : ''), frag: () => (GROUND_DETAIL.on ? FRAG() : ''),
};

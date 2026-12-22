// Tidewright: the ground up close. Grass, sand, soil and stone painted per pixel by the ground's own shader (terrain.js).
//
// The ground tiles have one colour per vertex, a metre or more apart, so near the camera the ground was a blurred wash. Here every pixel
// near the camera looks at its own colour (green, tan, grey, white) and at how it lies, and gets that ground's marks from the one painted
// texture (ground-tex.js): tufts of brush strokes on grass, grain and pebbles on sand and soil, cracked slabs on level grey ground, wind
// ripples on a dry flat beach, next to nothing on snow. Where grass meets sand, soil, a footpath or an outcrop, the tufts break the blurred
// edge. The marks multiply the painted colour with a mean of 1, so an island keeps its own colours and its brightness, and they dissolve
// into today's plain colour with distance. Steep rock is terrain.js ROCK_FRAG's; under water and in the sea's mirror there is nothing.
//
// Cost: three texture reads a pixel near the camera, one (the large mottling) further out, none beyond that; on bare rock only the mottling. One read per scale: a pixel is
// painted from above or, where the ground is steep, from the side it faces, never blended, so nothing stretches down a slope; the change
// of side only shows as strokes that end. Every read is a textureGrad with derivatives taken outside the branches (terrain.js: twDx, twDy,
// and the unit normal twNu, one set for everything the ground's shader adds). Sand and stone are only worked out where it is not all grass.
// GROUND_DETAIL.setQuality(k), live: how far out it reaches, 1 = all of it (High, Ultra), 0.5 = half as far, 0 = none; Low and Medium can pass less.
// GROUND_DETAIL.on = false before the world is built: the shader text is as it was.
import * as THREE from 'three';
import { groundTex } from './ground-tex.js';
import { ROCK_LOOK } from './rock-look.js';

/** Every number of the look. Distances in m; colours are linear multipliers. */
export const GROUND_LOOK = {
  strength: 1,                    // of everything (a uniform: GROUND_DETAIL.uniforms.uTwGdK.x, live; .y is 1 / the reach, setQuality)
  fine: [3100, 0], broad: [622, 468], mottle: [137, -50],   // the three scales, as (cos, sin) of 1 / 4096 a metre: repeats of 1.3, 5.3 and 28 m, each turned. Whole numbers: the marks keep their place when the origin moves by 4096 m
  near: [30, 65],                 // the strokes and the grain dissolve between these
  far: [90, 170],                 // and the mottling between these
  side: [0.58, 0.12],              // painted from the side below this up component of the normal, the line wandering by this much (until there, strokes painted from above only get longer down the slope, as grass hangs)
  hang: 0.62,                     // on the side the strokes are longer down the fall line (their scale up and down)
  root: [0.5, 0.62, 0.7], tip: [1.5, 1.38, 1.3],            // grass: the tone at the root (cooler) and at the tip (yellower); they average 1
  grassMix: 0.64,                 // how much of the grass is the fine strokes, the rest the broad ones
  grassLift: 1.005,               // evens out what the eye loses to the darker roots
  sand: 0.34, sandBroad: 0.16, sandDark: 1.8,    // the grain, and how many times stronger on black sand (the eye sees less of it there)
  ripple: 0.085, rippleLen: 0.19, rippleH: [0.9, 1.5, 4, 7], rippleFlat: [0.965, 0.99],   // wind ripples: how strong, m from crest to crest, on dry sand between these heights, where it lies this flat
  stone: 0.56,                    // the slabs of level grey ground
  snow: 0.035,                    // the drift on snow
  mottleTint: [0.26, 0.17, 0.12], // the large blotches: warm where light, cool where dark
  mottleSand: 0.5,                // and how much of that on sand
  edge: 1.1, edgeWander: 0.7, edgeSoft: 0.1,     // how far the tufts push the grass's edge about, how far it wanders between them, and how soft it is up close
  edgeGrass: [0.82, 0.99, 0.84], edgeSand: [1.15, 1.05, 1.04],   // either side of the edge the blurred colour is drawn towards grass and towards sand
};
const f = (v) => { const s = String(+(+v).toFixed(7)); return /[.e]/.test(s) ? s : s + '.0'; };
const v3 = (a) => `vec3(${a.map(f).join(', ')})`;
const m2 = ([c, s]) => `mat2(${f(c / 4096)}, ${f(s / 4096)}, ${f(-s / 4096)}, ${f(c / 4096)})`;

const HEAD = `
uniform sampler2D uTwGdTex; uniform vec2 uTwGdK;`;
const FRAG = () => { const L = GROUND_LOOK; return `
        vec3 twGq0 = (cameraPosition - vTwWorld) * uTwGdK.y; float twGd = dot(twGq0, twGq0);
        if (vTwWorld.y > -0.05 && twGd < ${f(L.far[1] ** 2)} && uTwUw.x < 0.5 && uTwRefl < 0.5) {
          twGd = sqrt(twGd);
          vec3 twGc = diffuseColor.rgb;
          float twGl = dot(twGc, vec3(0.3, 0.55, 0.15)) + 1e-3, twGm = max(twGc.r, max(twGc.g, twGc.b)) + 1e-3, twGs = 1.0 - min(twGc.r, min(twGc.g, twGc.b)) / twGm;
          float twGn = twNu.y, twGk = uTwGdK.x * smoothstep(-0.05, 0.12, vTwWorld.y);
          // what is it? green (1) to tan or grey (0); snow
          float twGg = smoothstep(-0.26, 0.24, (twGc.g - twGc.r) / twGl) * smoothstep(0.18, 0.5, twGs);
          float twGw = smoothstep(0.24, 0.14, twGs) * smoothstep(0.42, 0.58, twGl);
          float twGo = textureGrad(uTwGdTex, ${m2(L.mottle)} * vTwWorld.xz, ${m2(L.mottle)} * twDx.xz, ${m2(L.mottle)} * twDy.xz).a - 0.5;
          vec3 twGt = 1.0 + ${v3(L.mottleTint)} * twGo * mix(${f(L.mottleSand)}, 1.0, twGg) * (1.0 - 0.8 * twGw) * (1.0 - smoothstep(${f(L.far[0])}, ${f(L.far[1])}, twGd));
          float twGf = (1.0 - smoothstep(${f(L.near[0])}, ${f(L.near[1])}, twGd))${ROCK_LOOK.on && ROCK_LOOK.v === 2 ? ' * (1.0 - twRockK)' : ''};   // (bare rock has its own marks: rock-look.js)
          if (twGf > 0.0) {
            // from above, or from the side the slope faces
            vec2 twGp = vTwWorld.xz, twGa = twDx.xz, twGb = twDy.xz;
            if (twGn + twGo * ${f(L.side[1])} < ${f(L.side[0])}) {
              vec2 twGh = vec2(1.0, ${f(-L.hang)});
              if (abs(vTwNormal.x) > abs(vTwNormal.z)) { twGp = vTwWorld.zy * twGh; twGa = twDx.zy * twGh; twGb = twDy.zy * twGh; }
              else { twGp = vTwWorld.xy * twGh; twGa = twDx.xy * twGh; twGb = twDy.xy * twGh; }
            }
            vec4 twG1 = textureGrad(uTwGdTex, ${m2(L.fine)} * twGp, ${m2(L.fine)} * twGa, ${m2(L.fine)} * twGb);
            vec4 twG2 = textureGrad(uTwGdTex, ${m2(L.broad)} * twGp, ${m2(L.broad)} * twGa, ${m2(L.broad)} * twGb);
            float twGr = mix(twG2.r, twG1.r, ${f(L.grassMix)});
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
              float twGz = smoothstep(0.42, 0.24, twGs) * smoothstep(1.5, 3.5, vTwWorld.y) * (1.0 - twGw);
              twGy1 = (twG1.g - 0.5) * ${f(L.sand)} + (twG2.g - 0.5) * ${f(L.sandBroad)}; twGy1 *= mix(${f(L.sandDark)}, 1.0, smoothstep(0.04, 0.3, twGl));
              if (vTwWorld.y > ${f(L.rippleH[0])} && vTwWorld.y < ${f(L.rippleH[3])} && twGn > ${f(L.rippleFlat[0])} && twGs > 0.3) {      // wind ripples
                float twGi = smoothstep(${f(L.rippleFlat[0])}, ${f(L.rippleFlat[1])}, twGn) * smoothstep(${f(L.rippleH[0])}, ${f(L.rippleH[1])}, vTwWorld.y) * (1.0 - smoothstep(${f(L.rippleH[2])}, ${f(L.rippleH[3])}, vTwWorld.y)) * smoothstep(0.3, 0.42, twGs) * (1.0 - twWayK);   // (none where feet go)
                float twGj = max(length(twDx.xz), length(twDy.xz)) / ${f(L.rippleLen)};      // crests a pixel covers
                twGi *= (1.0 - smoothstep(0.12, 0.4, twGj)) * smoothstep(-0.25, 0.2, twGo);
                if (twGi > 0.0) twGy1 += ${f(L.ripple)} * twGi * sin(dot(vTwWorld.xz, vec2(${f(6.28319 * 0.8 / L.rippleLen)}, ${f(6.28319 * 0.6 / L.rippleLen)})) + twGo * 26.0 + (twG2.a - 0.5) * 9.0);
              }
              twGy1 = mix(twGy1, (twG1.b * 0.5 + twG2.b * 0.3 + twG2.a * 0.2 - 0.5) * ${f(L.stone)} * smoothstep(0.62, 0.78, twGn), twGz);
              twGy1 = mix(twGy1, (twG2.a - 0.5) * ${f(L.snow)} * 2.0, twGw);
            }
            twGt *= mix(vec3(1.0), mix(vec3(1.0 + twGy1), twGu, twGv), twGf);
          }
          diffuseColor.rgb *= max(mix(vec3(1.0), twGt, twGk), 0.0);
        }`; };

const strength = { value: new THREE.Vector2(GROUND_LOOK.strength, 1) };
const uniforms = { get uTwGdTex() { return groundTex(); }, uTwGdK: strength };   // (the texture is made when the first ground program is)
export const GROUND_DETAIL = {
  on: true,
  get uniforms() { return GROUND_DETAIL.on ? uniforms : {}; },
  /** Live, no shader is built again: how far out the marks reach, 1 (all of it: near and far in GROUND_LOOK) down to 0 (none, and no reads). */
  setQuality(k) { strength.value.y = 1 / Math.max(1e-4, Math.min(1, k)); },
  fragHead: () => (GROUND_DETAIL.on ? HEAD : ''), frag: () => (GROUND_DETAIL.on ? FRAG() : ''),
};

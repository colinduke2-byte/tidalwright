// Tidewright: the sea floor up close. Sand, rubble, rock and the green floor of the seagrass, painted per pixel by the ground's own shader.
//
// The tiles of the land (terrain.js) are also the sea floor, with one colour per vertex a metre or more apart: a blurred wash to a diver
// half a metre above it. As ground-detail.js does for dry land, every pixel near the camera looks at its own colour, its slope and its
// depth and takes that floor's marks from the one painted texture (ground-tex.js): sand gets wave ripples, grain, and drifts of broken
// shell and pebbles; steep or grey ground gets stone, with facets, pits and a thin crust of colour; green ground gets fibres; deep mud
// stays plain. The marks multiply the painted colour with a mean of 1. They come before all of the water's own work (shared.js: caustics,
// the light lost with depth, the fog), which lies on top of them.
//
// The ripples are the small ones, about 0.35 m from crest to crest, and are painted. The big ones are elsewhere and are not touched: the
// 5 m swells of the home shallows are in the ground's height and colour (world.js ripple()), and these small ones ride over them, their
// crests roughly along the same line; the dune field has a mesh of its own over the ground (seafloor.js), with its own material.
//
// Cost: two texture reads a pixel within LOOK.near of the camera, none beyond, none above water or in the sea's mirror. Reads are
// textureGrad with derivatives from outside the branch. SEABED_DETAIL.on = false before the world is built: the shader text is as it was.
import { groundTex } from './ground-tex.js';
import { GROUND_DETAIL } from './ground-detail.js';
import { rockV2 } from './rock-look.js';

/** Every number of the look. Distances in m; colours are linear multipliers. */
export const SEABED_LOOK = {
  strength: 1,                    // of everything (a uniform: SEABED_DETAIL.uniforms.uTwSdK, live)
  near: [14, 30],                 // the marks dissolve between these (m from the camera)
  top: [0.05, 0.4],               // and start between these depths,
  above: [2.2, 5.5],              // and, seen from above the water, end between these: the water blurs the rest
  fine: [3050, 700], broad: [288, -61],   // the two scales, as (cos, sin) of 1 / 4096 a metre: repeats of 1.3 and 14 m. Whole numbers: the marks keep their place when the origin moves by 4096 m
  side: [0.66, 0.2],              // painted from the side below this up component of the normal, the line wandering by this much
  rock: [0.93, 0.76],             // stone from the first up component to the second
  grey: [0.44, 0.33],             // and on level ground as grey as this (saturation) in the shallows: reef rubble
  green: [0.0, 0.1],             // how far green outweighs red (share of the brightness): the seagrass's floor
  mud: [17, 30], mudKeep: 0.35,   // m deep: from here the floor is mud, and this much of the sand's marks is left
  grain: 0.3, blotch: 0.2,        // sand: the grain, and the soft lumps
  dark: 1.7, pale: 0.62,          // both, and the ripples, that much stronger on black sand, and weaker on the whitest (it is near full brightness as it is)
  darkRock: 1.35,                 // and the marks of black rock
  shell: 0.4, pebble: 0.24,      // broken shell (light) and pebbles (dark), in drifts
  ripple: 0.15, rippleK: [9240, 6580],    // small ripples: how strong, and crests in 4096 m along x and z (0.36 m apart; whole numbers again)
  rippleBend: [4.6, 2.4], rippleWave: [71, 97, -133, 58],   // how the crests swing: two slow waves (whole waves in 4096 m along x, z), in crests of shift
  rippleHug: 4,                   // crests of shift per metre of height: on a slope they turn to run along it
  rippleFlat: [0.94, 0.985], rippleDepth: [14, 24],         // only where it lies this flat, and down to these depths
  knob: [1.7, 1.6], knobAt: 0.13, knobTop: 0.3, knobMean: 0.162,   // rock: rounded knobs with dark creases round them, a metre or two across and a hand across: how strong; the blotches' level the creases follow (near it the mean of the marks and the mark of the mean agree, so nothing darkens as it blurs), where the rounding stops, and the mean, taken off
  stone: [0.22, 0.2], stoneSteep: 1.9,        // its flat facets, the large and the small, that much stronger on a wall
  pit: 0.2, stoneBlotch: 0.3, stoneLift: 0.009,  // pits, blotches, and what evens out the mean
  crust: [[1.28, 0.86, 1.02], [0.90, 1.08, 0.74]], crustK: 0.8,   // the crust on it: pink (coralline) and olive
  foot: 0.16,                     // the shade where sand meets rock
  fibre: [[0.8, 0.84, 0.87], [1.2, 1.16, 1.13]],              // the green floor: the tone between the fibres, and theirs; they average 1
};
const f = (v) => { const s = String(+(+v).toFixed(7)); return /[.e]/.test(s) ? s : s + '.0'; };
const v3 = (a) => `vec3(${a.map(f).join(', ')})`;
const m2 = ([c, s]) => `mat2(${f(c / 4096)}, ${f(s / 4096)}, ${f(-s / 4096)}, ${f(c / 4096)})`;
const k2 = (x, z, m = 1) => `vec2(${f(x * m / 4096)}, ${f(z * m / 4096)})`;
const ss = ([a, b], x) => `smoothstep(${f(a)}, ${f(b)}, ${x})`;                  // rising
const sf = ([a, b], x) => `(1.0 - smoothstep(${f(a)}, ${f(b)}, ${x}))`;          // falling
const dn = ([a, b], x) => `(1.0 - smoothstep(${f(b)}, ${f(a)}, ${x}))`;          // 0 at a, 1 at b, for a > b

const HEAD = () => `
uniform float uTwSdK;${GROUND_DETAIL.on ? '' : ' uniform sampler2D uTwGdTex;'}`;
const FRAG = () => { const L = SEABED_LOOK, W = L.rippleWave; return `
        {
          vec3 sbX = twDx, sbY = twDy;   // (terrain.js)
          float sbH = uTwSea - vTwWorld.y, sbK = uTwSdK * ${ss(L.top, 'sbH')} * ${sf(L.near, 'distance(cameraPosition, vTwWorld)')} * (uTwUw.x > 0.5 ? 1.0 : ${sf(L.above, 'sbH')}${rockV2() ? ' * (1.0 - twRockK)' : ''});
          if (sbK > 0.004 && uTwRefl < 0.5) {
            vec3 sbC = diffuseColor.rgb, sbN = normalize(vTwNormal);
            float sbL = dot(sbC, vec3(0.3, 0.55, 0.15)) + 1e-3, sbM = max(sbC.r, max(sbC.g, sbC.b)) + 1e-3, sbS = 1.0 - min(sbC.r, min(sbC.g, sbC.b)) / sbM;
            vec2 sbW = sin(6.2831853 * vec2(dot(vTwWorld.xz, ${k2(W[0], W[1])}), dot(vTwWorld.xz, ${k2(W[2], W[3])})));   // two slow waves over the floor, for what varies from place to place
            // from above, or from the side a wall faces: never stretched
            vec2 sbP = vTwWorld.xz, sbA = sbX.xz, sbB = sbY.xz; bool sbO1 = sbN.y + sbW.y * ${f(L.side[1] / 2)} < ${f(L.side[0])};
            if (sbO1) {
              if (abs(sbN.x) > abs(sbN.z)) { sbP = vTwWorld.zy; sbA = sbX.zy; sbB = sbY.zy; } else { sbP = vTwWorld.xy; sbA = sbX.xy; sbB = sbY.xy; }
            }
            vec4 sb1 = textureGrad(uTwGdTex, ${m2(L.fine)} * sbP, ${m2(L.fine)} * sbA, ${m2(L.fine)} * sbB) - 0.5;
            vec4 sb2 = textureGrad(uTwGdTex, ${m2(L.broad)} * sbP, ${m2(L.broad)} * sbA, ${m2(L.broad)} * sbB) - 0.5;
            // what is it? rock (steep, or grey in the shallows), green floor, or sand; the edge of the rock follows its own knobs
            float sbR = max(${dn(L.rock, 'sbN.y')}, 0.75 * ${dn(L.grey, 'sbS')} * (1.0 - smoothstep(8.0, 15.0, sbH)) * smoothstep(0.1, 0.16, sbL) * (1.0 - smoothstep(0.42, 0.6, sbL)));
            sbR = smoothstep(0.36, 0.64, sbR + (sb2.b * 0.2 + sb2.a * 0.85 + sb1.b * 0.25 + sb1.a * 0.4) * min(1.0, 5.0 * sbR * (1.0 - sbR)));
            float sbG = ${ss(L.green, '(sbC.g - sbC.r) / sbL')} * (1.0 - sbR);
            // sand
            float sbV = mix(${f(L.dark)}, 1.0, smoothstep(0.04, 0.3, sbL)) * mix(1.0, ${f(L.pale)}, smoothstep(0.55, 1.0, sbL)), sbD = mix(1.0, ${f(L.mudKeep)}, ${ss(L.mud, 'sbH')});
            float sbT = sb1.g * ${f(L.grain)} + (sb2.a + sb2.g * 0.5) * ${f(L.blotch)};
            float sbI = ${ss(L.rippleFlat, 'sbN.y')} * ${sf(L.rippleDepth, 'sbH')} * smoothstep(0.35, 1.0, sbH) * (1.0 - sbG);
            float sbJ = 0.0;
            if (sbI > 0.0) {
              float sbF = length(vec2(dot(sbA, ${k2(...L.rippleK)}), dot(sbB, ${k2(...L.rippleK)}))) + 0.3 * ${f(Math.hypot(...L.rippleK) / 4096)} * max(length(sbA), length(sbB));   // crests a pixel covers
              float sbQ = 3.1415927 * (dot(vTwWorld.xz, ${k2(...L.rippleK)}) + dot(sbW, vec2(${L.rippleBend.map(f).join(', ')})) + vTwWorld.y * ${f(L.rippleHug)} + sb2.a * 1.5 + sb1.a * 0.16);
              float sbZ = smoothstep(-0.2, 0.25, sb2.a + 0.16 * sbW.x);                           // here sharp crested, there worn round
              sbJ = mix(-0.75 * cos(2.0 * sbQ), 1.5 * (0.6366 - abs(cos(sbQ + 1.5707963))), sbZ) + 0.45 * sin(2.0 * sbQ);
              sbI *= (1.0 - smoothstep(0.14, 0.45, sbF)) * (0.3 + 0.7 * smoothstep(-0.75, 0.35, sbW.y + 2.2 * sb2.a));   // stronger in some places than in others
              sbT += ${f(L.ripple)} * sbI * sbJ;
            }
            float sbU = smoothstep(0.02, 0.2, sb2.a - 0.07 * sbJ * sbI) * (1.0 - 0.7 * sbG);                             // drifts of shell and pebbles, thicker in the troughs
            float sbO = smoothstep(0.27, 0.37, sb1.g) * sbU, sbE = smoothstep(0.2, 0.36, -sb1.g) * sbU;
            sbT = sbT * sbV * sbD + (sbO * ${f(L.shell)} * mix(1.6, 0.6, smoothstep(0.1, 0.9, sbL)) - sbE * ${f(L.pebble)}) * sbD;
            vec3 sbQ3 = vec3(1.0 + sbT) + sbO * sbD * vec3(-0.03, 0.0, 0.08);
            // the green floor
            sbQ3 = mix(sbQ3, mix(${v3(L.fibre[0])}, ${v3(L.fibre[1])}, clamp(sb1.r * 0.85 + sb2.a * 0.4 + 0.5, 0.0, 1.0)), sbG);
            // rock
            if (sbR > 0.0) {
              vec2 sbY2 = min(abs(vec2(sb2.a, sb1.a) - ${f(L.knobAt)}), ${f(L.knobTop)}) - ${f(L.knobMean)};
              float sbY1 = ${f(1 + L.stoneLift)} + dot(sbY2, vec2(${L.knob.map(f).join(', ')})) + dot(vec2(max(sb2.b, -0.22), sb1.b), vec2(${L.stone.map(f).join(', ')})) * mix(${f(L.stoneSteep)}, 1.0, smoothstep(0.45, 0.8, sbN.y))
                + (sb2.a + 0.06 * sbW.y) * ${f(L.stoneBlotch)} - ${f(L.pit)} * smoothstep(0.1, 0.3, -sb1.g) * smoothstep(-0.1, 0.15, sb2.a);
              float sbX1 = sb2.a * 0.75 + sb1.a * 0.45 + 0.05 * sbW.x;
              float sbCk = ${f(L.crustK)}${rockV2() ? ' * (uTwCold > 0.5 && uTwUw.x < 0.5 ? 0.18 : 1.0)' : ''};   // (over the north's dark weed the two crusts read from a boat as patches of red and green: hardly any there)
              vec3 sbZ3 = mix(mix(vec3(1.0), ${v3(L.crust[0])}, sbCk * smoothstep(0.05, 0.13, sbX1)), ${v3(L.crust[1])}, sbCk * smoothstep(0.05, 0.13, -sbX1));
              sbQ3 = mix(sbQ3, (1.0 + (sbY1 - 1.0) * mix(${f(L.darkRock)}, 1.0, smoothstep(0.04, 0.2, sbL))) * sbZ3, sbR);
            }
            sbQ3 *= 1.0 - ${f(L.foot)} * 4.0 * sbR * (1.0 - sbR);
            diffuseColor.rgb *= max(mix(vec3(1.0), sbQ3, sbK), 0.0);
          }
        }`; };

const strength = { value: SEABED_LOOK.strength };
const uniforms = { get uTwGdTex() { return groundTex(); }, uTwSdK: strength };   // (the ground's own texture, also when GROUND_DETAIL is off)
export const SEABED_DETAIL = {
  on: true,
  get uniforms() { return SEABED_DETAIL.on ? uniforms : {}; },
  fragHead: () => (SEABED_DETAIL.on ? HEAD() : ''), frag: () => (SEABED_DETAIL.on ? FRAG() : ''),
};

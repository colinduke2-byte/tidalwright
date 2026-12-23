// Tidewright: what the ebb leaves on the flats. Ground the tide has bared and that lies nearly level (the atoll's reef flat, the mud before the
// mangroves, a sandbar) shows ripple marks, thin pools that mirror the sky, runnels where the last of the water drains, and a line of weed at the
// last high water. All of it is text for the ground's own shader (terrain.js puts it after tide-wet.js's wetFrag2, wetSheen2): no draw call, and
// nothing is worked out, and no texture read, unless the sea stands under its mean (`from`) and the pixel is ground below the high-water mark that is
// bare or under a hand's breadth of water (`thin`). A flat is never bare all over: the relief is a few centimetres, and half of it lies under a film that the
// water's own shader draws almost clear. So film and pools are one thing here: whatever is lower than the water standing about it mirrors the sky.
// Plain numbers and text (no three.js), so node tests can import it.
import { WET_LOOK } from './tide-wet.js';
import { TIDE_SEA } from './sealevel.js';

export const FLAT_LOOK = {
  on: true,
  from: [-0.03, -0.16],    // m: the marks come in as the sea falls from the first of these to the second
  thin: [-0.16, -0.07],    // m over the sea: they come in as the water over them gets thinner than this
  slope: [0.035, 0.08],    // rise over run: whole on ground flatter than the first, gone at the second
  far: [170, 330],         // m from the camera: they dissolve between these
  k: [[111, 47], [-173, 219]],   // two reads of the ground texture, (cos, sin) of 1 / 4096 a metre: repeats of 34 m and 15 m, turned; whole numbers, so nothing moves when the origin does
  ripple: 0.17, crest: [9240, 6580],   // ripple marks: how strong, and crests in 4096 m (the sea floor's own, seabed-detail.js: the same ripples, bared)
  bar: 0.10,               // the broad low bars and hollows: how much lighter and darker
  pool: 0.42, poolUp: 0.022, poolDark: [0.76, 0.80, 0.82], mirror: 0.95,   // how deep the small hollows are (m per unit of the noise, about +-0.05 m in all), how much higher ground stands over the water in them (m); the ground seen through the water; how much of the sky
  run: [[97, 31], [-29, 103]], runW: 0.055, runDark: 0.66,   // runnels: channels in 4096 m along x and z (one set each way), half their width as a share of their distance, how dark
  weed: 0.62, weedW: 0.055,        // the last high water's line: how strong, half its height (m)
  weedCol: [0.085, 0.060, 0.022],
};
const f = (v) => { const s = String(+(+v).toFixed(7)); return /[.e]/.test(s) ? s : s + '.0'; };
const v3 = (a) => `vec3(${a.map(f).join(', ')})`, k2 = ([x, z], m = 1) => `vec2(${f(x * m / 4096)}, ${f(z * m / 4096)})`;
const m2 = ([c, s]) => `mat2(${f(c / 4096)}, ${f(s / 4096)}, ${f(-s / 4096)}, ${f(c / 4096)})`;

/** Is the block entered at all for ground at height h (over the mean sea) with the sea at y? The shader's own first test. */
export const flatRuns = (h, y, L = FLAT_LOOK) => TIDE_SEA.on && L.on && y < L.from[0] && h > y + L.thin[0] && h < topOf();
const topOf = () => 1.15 * WET_LOOK.reach + WET_LOOK.runup + 0.3;

/** In: vTwWorld, twDx, twDy, twNu, twWayK, diffuseColor, uTwSea, uWet. Out: twPool (how much of the pixel is standing water). tex: the ground texture's uniform. */
export function flatFrag({ tex }) {
  const L = FLAT_LOOK; if (!L.on || !TIDE_SEA.on) return '        const float twPool = 0.0;';
  return `
        float twPool = 0.0;
        if (uTwSea < ${f(L.from[0])} && vTwWorld.y > uTwSea + ${f(L.thin[0])} && vTwWorld.y < ${f(topOf())} && uTwRefl < 0.5 && uTwUw.x < 0.5) {
          float tfD = distance(cameraPosition, vTwWorld), tfH = vTwWorld.y - uTwSea, tfS = sqrt(max(1.0 - twNu.y * twNu.y, 0.0)) / max(twNu.y, 0.2);
          float tfHigh = max(uWet.x, 0.3) * ${f(WET_LOOK.reach)};                                  // the last high water
          float tfK = smoothstep(${f(L.from[0])}, ${f(L.from[1])}, uTwSea) * smoothstep(${f(L.thin[0])}, ${f(L.thin[1])}, tfH) * (1.0 - smoothstep(${f(L.far[0])}, ${f(L.far[1])}, tfD)) * (1.0 - twWayK);
          tfK *= 1.0 - smoothstep(0.02, 0.09, diffuseColor.g - diffuseColor.r);                     // (not on grass)
          float tfF = tfK * (1.0 - smoothstep(${f(L.slope[0])}, ${f(L.slope[1])}, tfS)) * (1.0 - smoothstep(tfHigh - 0.25, tfHigh, vTwWorld.y));
          float tfW = tfK * (1.0 - smoothstep(0.25, 0.45, tfS)) * (1.0 - smoothstep(${f(L.weedW * 2)}, ${f(L.weedW * 3.2)}, abs(vTwWorld.y - tfHigh - ${f(WET_LOOK.runup)})));
          if (tfF > 0.004 || tfW > 0.004) {
            vec2 tfP = vTwWorld.xz, tfA = twDx.xz, tfB = twDy.xz;
            vec4 tf1 = textureGrad(${tex}, ${m2(L.k[0])} * tfP, ${m2(L.k[0])} * tfA, ${m2(L.k[0])} * tfB) - 0.5;
            vec4 tf2 = textureGrad(${tex}, ${m2(L.k[1])} * tfP, ${m2(L.k[1])} * tfA, ${m2(L.k[1])} * tfB) - 0.5;
            float tfN = tf1.a * 0.62 + tf2.a * 0.38, tfPx = max(length(tfA), length(tfB));          // the hollows; m a pixel covers
            if (tfF > 0.004) {
              // ripple marks: sharp crests that bend with the bars, strong here and worn away there
              float tfQ = 6.2831853 * (dot(tfP, ${k2(L.crest)}) + tf1.a * 5.0 + tf2.a * 2.2), tfR = (abs(sin(tfQ * 0.5)) - 0.6366) * -1.5 + 0.3 * sin(tfQ);
              tfR *= (1.0 - smoothstep(0.05, 0.16, tfPx)) * smoothstep(-0.10, 0.12, tf2.a - tf1.a * 0.6 + 0.02);
              // runnels: one set runs along x, one along z, whichever goes down the slope here; they wander, and come and go
              vec2 tfG = twNu.xz * twNu.xz; float tfX = smoothstep(0.3, 0.7, tfG.x / max(tfG.x + tfG.y, 1e-7));
              vec2 tfC = abs(fract(vec2(dot(tfP, ${k2([L.run[0][1], L.run[0][0]])}), dot(tfP, ${k2([L.run[1][1], L.run[1][0]])})) + tf1.a * 2.4 + tf2.a * 0.5) - 0.5);
              float tfE = tfPx * 0.026, tfV = ${f(L.runW)} * (0.6 + 2.2 * max(tf2.a + 0.1, 0.0));
              vec2 tfU = (1.0 - smoothstep(vec2(tfV * 0.35), vec2(tfV + tfE), tfC)) * (tfV / (tfV + tfE));
              float tfL = mix(tfU.y, tfU.x, tfX) * smoothstep(-0.16, 0.06, tf1.b + tf1.a * 0.5);
              // pools stand in the hollows, their edge broken by the ripples; fewer the longer the ground has been bare
              float tfT = min(tfH, 0.03 + ${f(L.poolUp)} * smoothstep(0.03, 0.5, tfH)) - ${f(L.pool)} * (tf1.a * 0.45 + tf2.a * 0.55) + tfR * 0.012 - tfL * 0.03 + tf2.g * 0.02, tfY = 0.007 + min(tfPx * 0.06, 0.03);   // the ground over the water that stands about it
              float tfO = 1.0 - smoothstep(-tfY, tfY * 1.6, tfT);
              float tfZ = max(tfO, tfL * 0.45);                                                        // (a runnel holds a thread of water)
              float tfM = 1.0 + ${f(L.bar)} * clamp(-tfN * 9.0, -1.0, 1.4) - ${f(L.ripple)} * tfR * (1.0 - tfO) + tf2.g * 0.14;
              vec3 tfV3 = diffuseColor.rgb * mix(tfM, 1.0, tfO * 0.6);
              tfV3 *= mix(vec3(1.0), vec3(${f(L.runDark)}, ${f(L.runDark * 1.02)}, ${f(L.runDark * 1.05)}), tfL * (1.0 - tfO));
              tfV3 *= mix(vec3(1.0), ${v3(L.poolDark)}, tfO);
              diffuseColor.rgb = mix(diffuseColor.rgb, max(tfV3, 0.0), tfF);
              twPool = tfZ * tfF;
            }
            // weed left by the last high water: a broken, wandering line
            float tfJ = abs(vTwWorld.y - tfHigh - ${f(WET_LOOK.runup)} + (tf2.a + tf1.a * 0.5) * 0.12) / ${f(L.weedW)};
            float tfI = tfW * smoothstep(0.42, 0.62, (1.0 - tfJ) * 0.45 + 0.5 + tf2.r * 0.7 + tf2.g * 0.5 - 0.10) * step(tfJ, 1.6) * smoothstep(-0.14, 0.05, tf1.g + tf1.a);
            diffuseColor.rgb = mix(diffuseColor.rgb, ${v3(L.weedCol)} * (0.8 + 1.6 * max(tf2.r + 0.3, 0.0)), ${f(L.weed)} * tfI);
          }
        }`;
}
/** Before opaque_fragment: the pools mirror the sky (horizon.js twSky, which every toon surface has), more of it the flatter you look. */
export const flatSheen = () => (!FLAT_LOOK.on || !TIDE_SEA.on ? '' : `
        if (twPool > 0.004) {
          vec3 tfE1 = normalize(cameraPosition - vTwWorld); float tfC1 = clamp(tfE1.y, 0.0, 1.0), tfR1 = 0.04 + 0.96 * pow(1.0 - tfC1, 3.0);
          outgoingLight = mix(outgoingLight, twSky(normalize(vec3(-tfE1.x, max(tfE1.y, 0.02), -tfE1.z))), twPool * tfR1 * ${f(FLAT_LOOK.mirror)});
        }`);

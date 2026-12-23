// Tidewright: the cold north's rock and snow, pixel by pixel (terrain.js puts this before rock-look.js ROCK_FRAG2 in the ground's shader).
//
// Longfjord's walls are the largest faces in the game and are mostly seen from 200 m to 2 km off, where a tile's vertices stand 8 to 32 m
// apart: snow, scree and turf painted on them ran into one another as a soft grey smear. Here the ground keeps the painter's colours as
// amounts only (how much snow, how much stone) and each pixel decides which it is, with a clean ragged edge that the stone itself draws:
// snow lies in the clefts and along the ledges and breaks off at the ribs. Over the stone go the marks that read from afar: tall blocks
// 20 to 40 m wide between dark clefts, with a paler, cooler lit side, twice over (the second set takes over close by).
//
// The walls run exactly along x - z (the fjord's axis is 45 degrees to the grid), so the picture is laid along x - z or x + z instead of
// x or z: nothing is drawn out along the wall, and the scales stay whole numbers of 1/4096 per metre, so the marks stay put when the origin
// moves (origin.js). On only while the north's climate rules at all where you are (COLD_UNI.uTwCold): at home the ground runs none of it.
import { NOW } from './oneworld.js';

export const COLD_UNI = { uTwCold: { value: 0 } };
/** Once a frame (terrain.js update). */
export function coldTick() { COLD_UNI.uTwCold.value = NOW.w.north > 0.02 ? 1 : 0; }
export const COLD_HEAD = () => `
uniform float uTwCold;
vec3 twTurn(vec3 p) { return vec3(p.x - p.z, p.y, p.x + p.z); }`;
/** After the vertex colour is known: changes diffuseColor.rgb (twDx, twDy, twNu: terrain.js). */
export const COLD_FRAG = () => `
        if (uTwCold > 0.5 && vTwWorld.y > 0.6 && uTwUw.x < 0.5) {
          vec3 cC = diffuseColor.rgb;
          float cL = dot(cC, vec3(0.3, 0.55, 0.15)), cHi = max(cC.r, max(cC.g, cC.b));
          float cCool = 1.0 - smoothstep(0.1, 0.3, (cHi - cC.b) / max(cHi, 0.001));                                  // snow and gneiss are cool; turf, rust and shingle are not
          float cS = smoothstep(0.1, 0.72, cL) * mix(0.55, 1.0, cCool);                                                 // how much snow the painter laid here
          float cR = 1.0 - smoothstep(0.7, 0.88, twNu.y);                                                             // how much of a face it is
          if (cS > 0.004 || cR > 0.0) {
            vec3 cP = twTurn(vTwWorld), cX = twTurn(twDx), cY = twTurn(twDy), cN = abs(twTurn(twNu));
            float cFw = sqrt(length(twDx) * length(twDy));
            bool cF = cN.y > max(cN.x, cN.z) * 1.35, cZ = cN.z > cN.x;                                                 // from above, or the side it is seen from most
            vec2 cu = cF ? vTwWorld.xz : vec2(cZ ? cP.x : cP.z, cP.y), cux = cF ? twDx.xz : vec2(cZ ? cX.x : cX.z, cX.y), cuy = cF ? twDy.xz : vec2(cZ ? cY.x : cY.z, cY.y);
            cu += 5.0 * sin(cu.yx * 0.0368155 + vec2(0.0, 2.0));                                                       // (whole waves in 4096 m)
            vec4 cA = textureGrad(uTwRockTex, cu * vec2(0.00390625, 0.0029296875), cux * vec2(0.00390625, 0.0029296875), cuy * vec2(0.00390625, 0.0029296875));
            vec2 cs = vec2(0.0166015625, 0.01171875); vec4 cB = textureGrad(uTwRockTex, cu * cs + cA.ab * 0.06, cux * cs, cuy * cs);
            float cb = max(cA.b - 0.5, -0.34), cc = max(cB.b - 0.5, -0.4), cM = cA.a - 0.5, cm = cB.a - 0.5;
            // snow or not: it keeps to the clefts and the hollows of the mottling and leaves the blocks' faces
            float cW = 0.05 + min(0.16, cFw * 0.035), cE = cS * 1.5 - 0.25 + (cF ? 0.5 * cm + 0.35 * cM : 0.95 * cm + 0.5 * cM - 0.7 * cb - 0.35 * cc) * (1.0 - 0.75 * smoothstep(0.75, 1.0, cS));
            float cK = smoothstep(0.5 - cW, 0.5 + cW, cE) * smoothstep(0.02, 0.12, cS);
            vec3 cG = mix(cC, vec3(0.066, 0.076, 0.089) * (1.0 + 0.5 * cM), cCool * smoothstep(0.06, 0.24, cS));          // the stone without the snow in it
            float cT = 1.0 + 1.15 * cb + 0.75 * cc + 0.4 * cM;                                                          // the great blocks and the clefts between them
            cG *= mix(1.0, clamp(cT, 0.34, 1.7), cR) * mix(vec3(1.0), mix(vec3(0.9, 0.98, 1.1), vec3(1.05, 1.0, 0.95), smoothstep(0.7, 1.3, cT)), cR);
            vec3 cSn = mix(vec3(0.60, 0.70, 0.84), vec3(0.86, 0.91, 0.97), clamp(0.45 + 1.1 * cM + 0.5 * cm + 0.5 * (twNu.y - 0.7), 0.0, 1.0));   // blue-grey in the hollows, never glaring
            diffuseColor.rgb = mix(cG, cSn * mix(0.86, 1.0, smoothstep(0.5, 0.8, cE)), cK);
          }
        }`;

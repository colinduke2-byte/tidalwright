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
import { SNOW } from './wet.js';

export const COLD_UNI = { uTwCold: { value: 0 } };
/** Once a frame (terrain.js update). */
export function coldTick() { COLD_UNI.uTwCold.value = NOW.w.north > 0.02 ? 1 : 0; }
/** Is there snow underfoot at height y (m)? A shower's, lying, or the plateau's own above the snow line. */
export const snowUnder = (y) => (y > SNOW.value.y + 0.9 && SNOW.value.x > 0.5) || (y > 240 && NOW.w.north > 0.5);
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
          cS = max(cS, smoothstep(230.0, 330.0, vTwWorld.y) * smoothstep(0.52, 0.86, twNu.y) * 0.54);                   // on the tops nothing level is quite bare: the hollows of the stone hold snow
          // low bare rock lying level (the skerries' backs, the seals' ledges): the ice's pavement, joints a few metres apart, damp hollows, a crust of pale lichen
          float cPw = smoothstep(0.80, 0.93, twNu.y) * (1.0 - smoothstep(3.5, 6.0, vTwWorld.y)) * smoothstep(0.06, 0.1, cL) * (1.0 - smoothstep(0.48, 0.58, cL)) * smoothstep(-0.05, 0.0, (cC.b - cC.r) / max(cHi, 0.001));
          cS *= 1.0 - cPw;                                                                                            // (pale stone, not snow: the painter lays no snow so low)
          float cPv = cPw * (1.0 - smoothstep(35.0, 90.0, distance(cameraPosition, vTwWorld)));
          if (cPv > 0.01) {
            vec2 pU = twTurn(vTwWorld).xz, pX = twTurn(twDx).xz, pY = twTurn(twDy).xz;
            vec4 pA = textureGrad(uTwRockTex, pU * vec2(0.05859375, 0.08984375), pX * vec2(0.05859375, 0.08984375), pY * vec2(0.05859375, 0.08984375)), pB = textureGrad(uTwRockTex, pU * 0.2890625 + pA.ab * 0.1, pX * 0.2890625, pY * 0.2890625);
            float pj = max(pA.b - 0.5, -0.4), pk = max(pB.b - 0.5, -0.4), pm = pA.a - 0.5, pn = pB.a - 0.5;
            vec3 pC = cC * clamp(1.0 + 0.95 * pj + 0.5 * pk + 0.35 * pm + 0.3 * pn, 0.35, 1.5);
            pC = mix(pC, vec3(0.34, 0.345, 0.33), 0.35 * smoothstep(0.10, 0.17, pn + 0.4 * pm));                          // lichen
            pC *= mix(vec3(1.0), vec3(0.60, 0.64, 0.68), smoothstep(0.10, 0.26, -pm - 0.35 * pn));                           // damp
            cC = diffuseColor.rgb = mix(cC, pC, cPv);
          }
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

/** The same ground under water, for a diver: what grows flat on every rock in cold clear water, so no wall is bare between the bigger animals: pink
 *  lime crust in plates, low rust and olive turf where the light reaches, orange and cream sponge deeper, white tube worms and barnacles close to. */
export const COLD_DEEP = (much = '1.0 - smoothstep(0.80, 0.955, twNu.y)') => `
        if (uTwCold > 0.5 && uTwUw.x > 0.5 && vTwWorld.y < -0.8) {
          float dR = ${much}, dL = length(vTwWorld - cameraPosition);                       // how much of a rock it is; flat sand and mud keep none
          if (dR > 0.01 && dL < 60.0) {
            vec3 dP = twTurn(vTwWorld), dX = twTurn(twDx), dY = twTurn(twDy), dN = abs(twTurn(twNu)); bool dF = dN.y > max(dN.x, dN.z) * 1.35, dZ = dN.z > dN.x;
            vec2 du = dF ? vTwWorld.xz : vec2(dZ ? dP.x : dP.z, dP.y), dux = dF ? twDx.xz : vec2(dZ ? dX.x : dX.z, dX.y), duy = dF ? twDy.xz : vec2(dZ ? dY.x : dY.z, dY.y);
            vec4 dA = textureGrad(uTwRockTex, du * 0.03515625, dux * 0.03515625, duy * 0.03515625), dB = textureGrad(uTwRockTex, du * 0.140625 + dA.ab * 0.09, dux * 0.140625, duy * 0.140625), dC = textureGrad(uTwRockTex, du * 0.609375 + dB.ab * 0.05, dux * 0.609375, duy * 0.609375);
            float dm = dA.a - 0.5, dn = dB.a - 0.5, dk = dC.a - 0.5, dDeep = smoothstep(-9.0, -19.0, vTwWorld.y), dn2 = dB.b - 0.5;
            float dCr = smoothstep(0.0, 0.17, dn + 0.7 * dm + 0.2 * dk + 0.04), dTu = smoothstep(0.0, 0.2, -dn - 0.6 * dm + 0.25 * dk - 0.02) * (1.0 - 0.75 * dDeep), dSp = smoothstep(0.15, 0.21, dn2 * 0.95 + 0.22 * dk - 0.5 * dm - 0.03 + 0.05 * dDeep);
            vec3 dc = diffuseColor.rgb;
            dc = mix(dc, mix(vec3(0.22, 0.085, 0.115), vec3(0.40, 0.19, 0.225), clamp(0.5 + 1.6 * dk + dm, 0.0, 1.0)), 0.66 * dCr);
            dc = mix(dc, mix(vec3(0.115, 0.095, 0.035), vec3(0.22, 0.085, 0.045), smoothstep(-0.1, 0.15, dm + dk)) * (0.8 + 1.2 * dC.b), 0.62 * dTu);
            dc = mix(dc, mix(vec3(0.52, 0.17, 0.035), vec3(0.40, 0.27, 0.12), smoothstep(-0.05, 0.05, dm + 0.4 * dn)) * (0.7 + dC.b * 0.6), 0.8 * dSp);
            float dSpk = smoothstep(0.20, 0.27, dC.b - 0.5 + 0.3 * dn) * (1.0 - smoothstep(7.0, 16.0, dL)); dc = mix(dc, dc * 1.5 + vec3(0.07, 0.065, 0.05), 0.55 * dSpk);
            diffuseColor.rgb = mix(diffuseColor.rgb, dc, dR * (1.0 - smoothstep(38.0, 60.0, dL) * 0.4));
          }
        }`;

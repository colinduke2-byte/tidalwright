// Pure tide-wetness maths (no three.js, so tests can import it): the JS mirror of the shader code in terrain.js, the pool
// fill used by tide-pools.js, and the text of the shore's look up close (WET_LOOK.v 2), which terrain.js puts in the ground's shader.
import { TIDE_SEA } from './sealevel.js';
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Pool fill 0..1 for a tide level (-1 low .. 1 high, as a fraction of the range): full at low water, drained at high. */
export function poolFill(level) { return 1 - sm(0.2, 0.95, level); }
/** The same by the tide's phase (0 low water, 0.5 high), for a sea that really rises: the flood tops the pools up, and they sink a little until it is back. */
export function poolTide(phase) { const s = (phase + 0.5) % 1; return s > 0.8 ? 0.62 + 0.38 * sm(0.8, 0.97, s) : 1 - 0.38 * sm(0, 0.8, s); }

/**
 * The wet sand's numbers, one table for this file and the shader (terrain.js builds its GLSL from it).
 * The wet line stands `runup` over the sea itself, which rises and falls by TIDE_SEA.share of the tide table (sealevel.js), with a soft top
 * `edge` m deep, and the sand dries in `dryH` hours. (With the tide switched off the sea stays put and the band alone climbs, 0.6 of the table.)
 */
export const WET_LOOK = {
  v: 2,                // 2: the look below (wetFrag2, wetSheen2); 1: the text before (one soft band, a grey sheen), exactly. Set it before the world is built
  runup: 0.2,          // m the waves run up beyond the wet line's tide
  reach: TIDE_SEA.on ? TIDE_SEA.share : 0.6,          // share of the tide amplitude the wet line climbs
  edge: 0.25,          // m: the top of the band fades out over this height (no hard scalloped edge)
  dryH: 1.6,           // hours: drying time constant once the water has left
  seaDamp: [0.08, 0.4],   // m: the sand right at the sea stays damp from the groundwater, fading out between these heights
  damp: [0.7, 0.66, 0.6],  // colour factor of fully wet sand: darker and a little warmer, not grey (shader only)
  // v 2, shader only. The marks of the shore, near the camera only and between `from` and `to`; distances along the ground are in m
  near: [34, 60],      // they dissolve between these (m from the camera) into the plain soft band
  from: TIDE_SEA.on ? -1.25 : -0.75, to: 1.55,  // m above the sea: no marks, and no texture read, outside this
  tex: [2080, 610],    // the one read, as (cos, sin) of 1 / 4096 a metre: a repeat of 1.9 m, turned. Whole numbers: the marks stay put when the origin moves by 4096 m
  wander: 0.95,        // m along the sand by which the edges leave their level line (grain, lobes),
  wanderH: 0.07,       // and never more than this in height (m), so the band keeps the height wetAt gives it
  rich: 1.2,           // the saturation of wet sand (its own colour, deeper)
  line: 0.2, lineW: 0.07,   // the dark line where the last wave stopped: how dark, and half its width (m)
  pebble: 0.4,         // how much darker a wet pebble is
  sheen: [0.42, 0.3], // the sky (at a grazing look) and the sun on wet sand, where a film of water still stands
  wrack: 0.52, wrackUp: 0.09, wrackW: 0.36,   // the high-water mark: how strong, how far above the wet line's top (m), half its width (m)
  weed: '#5a431c', shell: '#efe3cf',
  rock: { damp: 0.6, top: [0.75, 1.35], weed: [0.12, 0.5], weedCol: [0.5, 0.5, 0.24], barn: [0.3, 0.95] },   // bare rock: the damp band's tone and where it ends, the weed's top and colour, the barnacles' band (m)
  shallow: 0.1, ripple: 0.075,   // the first half metre of sea floor: how much lighter, and its ripples (they pass into seabed-detail.js's)
};

/**
 * JS mirror of terrain.js twWetAt (for tests and for anything that wants to know whether the sand at height h above the sea
 * is wet): 0..1 for amplitude R (m) and tide phase p. Keep it in step with the shader.
 * Ground the wet line never reaches is never wet (p14 review I-01: it used to count as just uncovered at every high water, so
 * every bare surface at any height went dark and glossy twice a day).
 */
export function wetAt(h, R, p) {
  const L = WET_LOOK, Rv = Math.max(R, 0.3) * L.reach, hm = h - L.runup;
  const y = TIDE_SEA.on ? -R * TIDE_SEA.share * Math.cos(p * Math.PI * 2) : 0, sea = sm(0.12, 0.8, 0.92 * (1 - sm(L.seaDamp[0], L.seaDamp[1], h - y)));   // y: the sea now (the shader's uTwSea)
  if (hm >= Rv) return sea;                                          // the wet line never gets up here
  const c = Math.min(1, Math.max(-1, -hm / Rv)), pa = Math.acos(c) * 0.15915494;   // covered for phase in [pa, 1 - pa]
  const since = (p >= pa && p <= 1 - pa) ? 0 : (p < pa ? p + pa : p - (1 - pa));
  return Math.max(sea, sm(0.12, 0.8, Math.exp(-since * 12.42 / L.dryH)) * (1 - sm(-L.edge, 0, hm - Rv)));
}

// ---------- the shore up close (v 2): text for the ground's shader, terrain.js patchWetSand puts it after the ground's own detail ----------
// In: vTwWorld, twDx, twDy, twNu (unit normal), diffuseColor, twWayK, twWetAt(h), uWet. twWetK (0 so far). Out: twWetK (how wet, as before) and twFilm
// (how much of the pixel is under a film of water, for the sheen). One texture read, only near the camera and near the sea's level.
// tex: the name of the shared ground texture's uniform (ground-tex.js); rock: rock-look.js v 2 is on and has left twRockK;
// reach: GLSL for 1 / the reach of the close marks (ground-detail.js setQuality: shorter on Low and Medium).
const gf = (v) => { const s = String(+(+v).toFixed(7)); return /[.e]/.test(s) ? s : s + '.0'; };
const lin = (hex) => `vec3(${[1, 3, 5].map((i) => gf((parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2)).join(', ')})`;
const v3 = (a) => `vec3(${a.map(gf).join(', ')})`;
export function wetFrag2({ tex, rock, reach = '1.0' }) {
  const L = WET_LOOK, K = L.rock, M = `mat2(${gf(L.tex[0] / 4096)}, ${gf(L.tex[1] / 4096)}, ${gf(-L.tex[1] / 4096)}, ${gf(L.tex[0] / 4096)})`, w = (x, z) => `vec2(${gf(x * 6.2831853 / 4096)}, ${gf(z * 6.2831853 / 4096)})`;
  return `
        float twFilm = 0.0;
        if (uWet.z > 0.0 && vTwWorld.y > ${gf(L.from)} && vTwWorld.y < ${gf(L.to)} && uTwRefl < 0.5) {
          vec3 twWc = diffuseColor.rgb;
          float twWh = vTwWorld.y, twWl = dot(twWc, vec3(0.3, 0.55, 0.15)), twWn = 1.0 - smoothstep(${gf(L.near[0])}, ${gf(L.near[1])}, distance(cameraPosition, vTwWorld) * ${reach});
          float twLand = 1.0 - smoothstep(0.0, 0.07, twWc.g - twWc.r);        // not on grass
          float twWr = ${rock ? 'twRockK' : '0.0'}, twWs = clamp(sqrt(max(1.0 - twNu.y * twNu.y, 0.0)) / max(twNu.y, 0.2), 0.02, 0.6);   // bare rock; the slope, rise over run
          vec4 twWt = vec4(0.0); vec2 twWo = vec2(0.0);
          float twWv = max(uWet.x, 0.3) * ${gf(L.reach)};                                                                      // how high the band can climb
          if (twWh > ${gf(L.runup + L.wrackUp)} + twWv + 1.7 * twWs || twLand < 0.01) twWn *= step(0.02, twWr);                     // dry sand above the high-water mark, and grass: nothing to draw
          if (twWn > 0.0) {
            vec2 twWp = vTwWorld.xz, twWa = twDx.xz, twWb = twDy.xz;
            if (twNu.y < 0.66) { if (abs(twNu.x) > abs(twNu.z)) { twWp = vTwWorld.zy; twWa = twDx.zy; twWb = twDy.zy; } else { twWp = vTwWorld.xy; twWa = twDx.xy; twWb = twDy.xy; } }
            twWt = (textureGrad(${tex}, ${M} * twWp, ${M} * twWa, ${M} * twWb) - 0.5) * twWn;
            // the lobes the waves leave (whole waves in 4096 m), and a slower swing for what comes and goes along the beach
            twWo = sin(vec2(dot(vTwWorld.xz, ${w(1130, 743)}) + 1.7 * sin(dot(vTwWorld.xz, ${w(-411, 607)})), dot(vTwWorld.xz, ${w(-239, 197)}) + 1.3 * sin(dot(vTwWorld.xz, ${w(131, 263)})))) * twWn;
          }
          float twWm = ${gf(L.wander)} * (twWt.a * 1.1 + (abs(twWo.x) - 0.6366 * twWn) * 0.6 + twWo.y * 0.3);                 // m along the sand the edges are off their level line
          float twWq = twWh + clamp(twWm * twWs, ${gf(-L.wanderH)}, ${gf(L.wanderH)}) * twWn;
          float twWy = max(${gf(L.runup)} - twWv * cos(6.2831853 * uWet.y), uTwSea + 0.13);   // where the waves stop now
          float twWk = twWetAt(twWq);
          float twWe = 4.0 * twWk * (1.0 - twWk);                                                                              // half dry: in patches, the coarse grain first
          twWk = mix(twWk, smoothstep(0.34, 0.66, twWk + (twWt.a * 1.2 + twWt.g * 0.5) * twWe), 0.7 * twWn);
          twWetK = twWk * twLand * uWet.z * smoothstep(-0.12, 0.04, twWh - uTwSea) * (1.0 - twWr);
          diffuseColor.rgb = mix(twWc, max(mix(vec3(twWl), twWc, ${gf(L.rich)}), 0.0) * ${v3(L.damp)}, twWetK);
          twFilm = smoothstep(0.8, 1.0, twWk) * (1.0 - smoothstep(-0.02, 0.17, twWh + (twWq - twWh) * 0.7 - twWy)) * smoothstep(0.93, 0.985, twNu.y) * twWetK;
          twFilm *= (0.62 + 0.9 * twWt.a + 0.5 * twWt.g + 0.12 * twWo.x) * (0.4 + 0.6 * smoothstep(0.02, 0.35, twWl));                             // the film stands in the hollows
          if (twWn > 0.0) {
            float twWf = max(length(twDx.xz), length(twDy.xz)), twSand = twLand * (1.0 - twWr) * smoothstep(0.9, 0.96, twNu.y), twWg = 1.0;
            // pebbles in drifts, darker when wet
            float twWb1 = smoothstep(0.24, 0.36, abs(twWt.g)) * smoothstep(-0.05, 0.12, twWt.a + 0.1 * twWo.y) * twSand;
            twWg -= ${gf(L.pebble)} * twWb1 * twWetK;
            // the line where the last wave stopped, and a fainter one above it
            float twWd = (twWq - twWy) / twWs, twWw = ${gf(L.lineW)} + 0.7 * twWf;
            twWg -= ${gf(L.line)} * twSand * smoothstep(-0.1, 0.25, twWo.y + twWt.a + 0.35) * ${gf(L.lineW)} / twWw * (1.0 - smoothstep(0.0, twWw, abs(twWd + (twWd > 0.0 ? 0.0 : twWd * -0.6)))) * smoothstep(0.02, 0.1, twWh - uTwSea);
            // the sea floor's first half metre: a little lighter, rippled along the shore
            float twWi = twSand * (1.0 - smoothstep(0.06, 0.24, twWh - uTwSea)) * (1.0 - smoothstep(0.33, 0.75, uTwSea - twWh));
            if (twWi > 0.0) {
              float twWu = dot(vTwWorld.xz, ${w(9240, 6580)}) + (vTwWorld.y * 4.0 + twWt.a * 1.1 + 0.5 * twWo.y) * 6.2831853;
              float twWz = 1.0 - smoothstep(0.1, 0.4, twWf * 2.8);
              twWg += twWi * (${gf(L.ripple)} * twWz * (sin(twWu) + 0.35 * sin(2.0 * twWu + 1.0)) * (0.55 + 0.45 * twWo.y) * smoothstep(0.93, 0.985, twNu.y) + twWt.g * 0.22 + ${gf(L.shallow)} * (1.0 - smoothstep(-0.14, 0.02, twWh - uTwSea)));
            }
            diffuseColor.rgb *= max(twWg, 0.0);
            // the high-water mark: weed, bits of shell, dried foam. On real beaches: sand, gentle but not level, no mud, no path
            float twWx = (twWh - ${gf(L.runup)} - twWv - ${gf(L.wrackUp)}) / twWs + twWm * 0.9 + 0.35 * twWo.x;
            float twWj = twSand * (1.0 - smoothstep(0.3, 0.45, twWs)) * smoothstep(0.022, 0.04, twWs) * (1.0 - twWayK) * (1.0 - (1.0 - smoothstep(0.24, 0.3, twWl)) * max(smoothstep(0.1, 0.13, twWl), smoothstep(0.35, 0.5, (twWc.r - twWc.b) / max(twWc.r, 0.001))));   // (black sand is grey, mud is brown)
            if (abs(twWx) < 1.1 && twWj > 0.0) {
              float twWn2 = 1.0 - abs(twWx) / ${gf(L.wrackW)}, twWc2 = smoothstep(-0.55, 0.35, twWo.y + twWt.a * 1.4);
              float twWeed = smoothstep(-0.05, 0.3, twWn2 * 0.5 + twWt.r * 0.8 + twWt.a * 0.5 + twWt.g * 0.25 - 0.27) * step(-1.6, twWn2) * twWc2;
              float twFoam = (1.0 - smoothstep(0.02, 0.12, abs(twWx + 0.5 + twWt.g * 0.5))) * smoothstep(-0.1, 0.15, twWt.a) * 0.3 * twWc2;
              float twShell = smoothstep(0.29, 0.4, twWt.g) * smoothstep(-1.6, 0.2, twWn2);
              vec3 twWs3 = mix(diffuseColor.rgb, max(diffuseColor.rgb, (0.2 + 0.8 * smoothstep(0.03, 0.4, twWl)) * ${lin(L.shell)}), max(twFoam, twShell * 0.55) * twWj);
              float twWs4 = abs(fract(twWt.r * 5.0 + twWt.g * 1.5) - 0.5) * 2.0;                                                // strands: the levels of the brush strokes
              diffuseColor.rgb = mix(twWs3, ${lin(L.weed)} * mix(1.0, 0.35 + 1.5 * twWs4, twWn) * (0.35 + 0.65 * smoothstep(0.03, 0.3, twWl)), ${gf(L.wrack)} * twWeed * (0.55 + 0.45 * twWs4) * twWj);
            }
            ${rock ? `// bare rock: a dark damp band, weed low down, pale barnacles above the weed. The levels are the tide's own and do not dry
            if (twWr > 0.02) {
              float twRq = twWh + twWt.a * 0.5 + twWt.b * 0.22 + 0.05 * twWo.x;
              float twRd = 1.0 - smoothstep(${gf(K.top[0])}, ${gf(K.top[1])}, twRq);
              vec3 twRo = diffuseColor.rgb * mix(vec3(1.0), ${v3([K.damp, K.damp * 0.98, K.damp * 0.94])}, twRd);
              float twRw = (1.0 - smoothstep(${gf(K.weed[0])}, ${gf(K.weed[1])}, twRq - twWt.r * 0.35)) * smoothstep(${gf(L.from)}, ${gf(L.from + 0.55)}, twWh);
              twRo = mix(twRo, ${v3(K.weedCol)} * (min(twWl, 0.3) * 0.6 + 0.03) * (1.0 + twWt.r * 1.6), 0.75 * twRw);
              float twRb2 = smoothstep(${gf(K.barn[0])}, ${gf(K.barn[0] + 0.15)}, twRq) * (1.0 - smoothstep(${gf(K.barn[1] - 0.3)}, ${gf(K.barn[1])}, twRq)) * smoothstep(-0.12, 0.1, twWt.a);
              twRo = mix(twRo, vec3(0.62, 0.59, 0.52) * (0.4 + 0.9 * min(twWl, 0.6)), mix(0.32, 0.6, smoothstep(0.04, 0.14, twWl)) * twRb2 * smoothstep(0.02, 0.16, twWt.g) * smoothstep(0.3, 0.6, abs(fract(twWt.b * 4.0 + twWt.r * 6.0) - 0.5) * 2.0));
              diffuseColor.rgb = mix(diffuseColor.rgb, twRo, twWr * twWn);
            }` : ''}
          }
        }`;
}
/** The sheen (v 2), before opaque_fragment: the sky at a grazing look and the sun, only where a film of water stands (twFilm). */
export const wetSheen2 = () => `
        if (twFilm > 0.01 && uTwUw.x < 0.5) {
          vec3 twV = normalize(cameraPosition - vTwWorld), twR = reflect(-normalize(uWetSun), twNu);
          vec3 twSky = vec3(0.62, 0.78, 0.9) * (1.0 - 0.85 * uWetNight);
          #ifdef USE_FOG
            twSky = mix(twSky, fogColor, 0.5);                                                  // the air near the horizon is what the sand mirrors: it goes with the weather and the hour
          #endif
          float twFr = pow(clamp(1.0 - dot(twNu, twV), 0.0, 1.0), 3.0), twSp = pow(max(dot(twR, twV), 0.0), 40.0);
          twSky = mix(twSky, outgoingLight * 1.5, 0.25);
          outgoingLight = mix(outgoingLight, twSky, min(${gf(WET_LOOK.sheen[0])} * twFr * twFilm, 0.6)) + vec3(1.0, 0.94, 0.82) * ${gf(WET_LOOK.sheen[1])} * twSp * twFilm * (1.0 - 0.8 * uWetNight);
        }`;

// ---------- what stands in the sea: quay walls, piles, ladders, rocks ----------
// Between low and high springs they show where the tide has been: dark and wet below the last high water (it dries a little toward the top as the
// sea goes down), a thin line of barnacles about the middle, green weed from there down. It goes by world height alone, so it is right on
// anything that stays put, and only that: a material has it when shared.js TIDAL knows its key and tideOn() was called on it (boats and
// all else that floats never have it). One comparison a pixel away from the shore, no texture, no draw call. SEA.high: sealevel.js.
export const BAND = {
  runup: 0.12,                  // m the lap of the waves wets above the high water
  damp: [0.5, 0.52, 0.5],       // colour factor of the wet part
  dry: 0.3,                     // how much of the damp has gone at the top of the band by low water
  weed: [0.06, -0.24],          // m: the weed begins (its first tufts) and is whole, over the mean sea
  weedCol: [0.062, 0.1, 0.045],
  end: [-0.9, -1.9], endRock: [-0.35, -0.65],   // m: below this the weed goes over into what grows under water (a quay; the shore's rocks and coral heads have their own look down there)
  barn: [0.17, 0.045],          // m: the middle of the barnacles' line and half its width
  barnCol: [0.5, 0.47, 0.4],
};
export const BAND_GLSL = `
        uniform float uTwTide, uTwHigh;
        float twBandN(vec3 p) { return sin(p.x * 2.3 + 1.7 * sin(p.z * 1.9)) * 0.5 + sin(p.z * 5.1 + 1.3 * sin(p.x * 4.3) + p.y * 2.0) * 0.3 + sin((p.x + p.z) * 11.0 + p.y * 7.0) * 0.2; }`;
/** The band, once the pixel's own colour is known (linear; before alphamap_fragment). rock: a shore rock. */
export const bandFrag = (rock) => { const B = BAND, e = rock ? B.endRock : B.end; return `
        if (uTwTide > 0.5 && vTwWorld.y < uTwHigh + ${gf(B.runup + 0.12)} && vTwWorld.y > ${gf(e[1])}) {
          float twBn = twBandN(vTwWorld), twBh = vTwWorld.y + 0.045 * twBn, twBl = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)), twBu = abs(normalize(vTwNormal).y);
          float twBw = (1.0 - smoothstep(uTwHigh + ${gf(B.runup - 0.07)}, uTwHigh + ${gf(B.runup + 0.05)}, twBh)) * (1.0 - ${gf(B.dry)} * smoothstep(0.15, 1.0, twBh - uTwSea)) * smoothstep(${gf(e[1])}, ${gf(e[0])}, vTwWorld.y);
          float twBd = distance(cameraPosition, vTwWorld), twBf = 1.0 - smoothstep(10.0, 34.0, twBd);
          vec2 twBq = (twBu > 0.7 ? vTwWorld.xz : vec2(abs(vTwNormal.x) > abs(vTwNormal.z) ? vTwWorld.z : vTwWorld.x, vTwWorld.y)) * vec2(17.0, 21.0);
          float twBs = mix(0.5, twWetN(twBq), twBf), twBt = mix(0.5, twWetN(twBq * vec2(0.35, 0.09) + 7.0), 1.0 - smoothstep(30.0, 90.0, twBd));   // grains; strands hanging down
          vec3 twBc = diffuseColor.rgb * mix(vec3(1.0), ${v3(B.damp)}, twBw);
          float twBg = smoothstep(${gf(B.weed[1])}, ${gf(B.weed[0])}, twBh);
          twBg = smoothstep(twBg - 0.12, twBg + 0.22, 0.12 + 0.76 * twBt) * step(twBg, 0.999) * smoothstep(${gf(e[1])}, ${gf(e[0])}, vTwWorld.y);
          twBc = mix(twBc, ${v3(B.weedCol)} * (0.55 + 0.9 * twBs) * (0.55 + 1.1 * min(twBl, 0.6)), 0.88 * twBg);
          float twBb = (1.0 - smoothstep(${gf(B.barn[1] * 0.5)}, ${gf(B.barn[1] * 1.6)}, abs(twBh + 0.03 * twBn - ${gf(B.barn[0])}))) * (1.0 - smoothstep(0.6, 0.85, twBu)) * smoothstep(-0.55, 0.1, twBn + 0.35);
          twBc = mix(twBc, ${v3(B.barnCol)} * (0.5 + 0.7 * min(twBl, 0.7)), twBb * mix(0.42, smoothstep(0.42, 0.62, twBs), twBf) * 0.85);
          diffuseColor.rgb = twBc;
        }`; };

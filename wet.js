// Tidewright: rain on things. While it rains every deck, dock, street, roof, sail and rock goes dark and takes a sheen of the sky,
// drops ring on what lies flat, water runs down what stands steep, puddles gather on level ground, and lamps shine in it; when
// the rain has passed it all dries off in patches over some minutes. One set of uniforms and one piece of shader that shared.js
// puts into every toon surface. Dry, it costs one comparison a pixel; no texture, no draw call, no pass.
//   WET                      the uniforms: k (wetness 0..1, rain falling 0..1, time, how much of it is on land), inv (world to the boat
//                            you sail: ocean.js HULL.uHullInv) and hull (half her width, stern z, bow z; width 0: none): marks on her keep their place on her
//   WET_GLSL, WET_APPLY      the GLSL: the functions, and the lines that go in just before the haze (colour already encoded)
//   stepWet(w, dt, rain, sun, wind) -> the new wetness (pure): soaked in about 12 s of rain, dry in 3 to 6 minutes
import * as THREE from 'three';

export const WET = {
  k: { value: new THREE.Vector4(0, 0, 0, 0) },
  wash: { value: new THREE.Vector4(0, 0, 0, 0) },           // the sea over your boat's deck: how wet it has left her 0..1, water running off her now 0..1, how far it has run (m), her heel (rad, + port down)
  foam: { value: new THREE.Color(0.93, 0.97, 1) },          // white water in the light of the hour (spray.js; weather.js hands it over)
  inv: { value: new THREE.Matrix4() }, hull: { value: new THREE.Vector4(0, 0, 0, 1.1) },
};
// Snow lying on things: x how much lies 0..1, y the height of the sea (m, the swell smoothed out: what the wash reaches keeps no snow).
export const SNOW = { value: new THREE.Vector4(0, 0, 0, 0) };
export const SNOW_LOOK = { settle: 42, melt: 300, gone: 70, frost: 0.34 };
/** One step of the snow that lies (pure). falling 0..1; air: degrees C, null where the climate has no cold air; sun 0..1. In a shower the
 *  ground is white in about a minute; it thaws in a few minutes above freezing and stays below it, where a clear night leaves a thin rime. */
export function stepSnow(v, dt, falling, air, sun = 0.5) {
  if (!(dt > 0)) return v;
  if (falling > 0.02) return v + (1 - v) * (1 - Math.exp(-dt * (0.35 + falling) / SNOW_LOOK.settle));
  if (air === null || air === undefined) return Math.max(0, v - dt / SNOW_LOOK.gone);
  const rime = snowRime(air); if (v <= rime) return Math.min(rime, v + dt / 400);
  return Math.max(rime, v - dt * (0.12 + 0.28 * Math.max(0, air) + 0.5 * sun * Math.max(0, Math.min(1, (air + 2) / 3))) / SNOW_LOOK.melt);
}
export const snowRime = (air) => { if (air === null || air === undefined) return 0; const u = Math.max(0, Math.min(1, (0.5 - air) / 2)); return SNOW_LOOK.frost * u * u * (3 - 2 * u); };
export const WET_LOOK = { soak: 12, dry: [360, 170], dark: 0.72, sheen: 0.8, ringFar: 26, streakFar: 60 };

export function stepWet(w, dt, rain, sun = 0.5, wind = 7) {
  if (!(dt > 0)) return w;
  if (rain > 0.02) return w + (Math.max(w, Math.min(1, 0.35 + rain * 1.3)) - w) * (1 - Math.exp(-dt * (0.3 + rain) / WET_LOOK.soak));
  const T = WET_LOOK.dry[0] + (WET_LOOK.dry[1] - WET_LOOK.dry[0]) * Math.min(1, 0.7 * sun + 0.03 * wind);
  return Math.max(0, w - dt / T);
}

/** The sea over the deck (WET.wash). water: boat.wetness, 0..1, how much is coming over her; heel: rad, + port down. It is wet at once, runs off
 *  in a few seconds and dries in about a minute and a half, sooner than rain, which lies everywhere. */
export function stepWash(v, dt, water, heel = 0, indoors = false) {
  if (!(dt > 0)) return v; const w = Math.max(0, Math.min(1, water || 0));
  v.x = Math.max(Math.min(1, w * 1.5), v.x - dt / 90); v.y += (Math.min(1, w * 1.25) - v.y) * Math.min(1, dt * (w * 1.25 > v.y ? 9 : 1.1)); if (v.y < 0.004) v.y = 0;
  v.z = v.y > 0 ? (v.z + dt * (0.5 + 1.4 * Math.min(1, Math.abs(heel) * 3))) % 512 : 0; v.w = heel; if (indoors) v.x = v.y = 0;
  return v;
}

// The shade of the clouds on the land (not on the sea: dark patches there read as faults): soft, a few hundred metres across, drifting
// with the wind. It dims the key light alone. SHADE.value: drift x, z (m), strength 0..1 (sky.js: none by night or under a closed sky), near (1 ashore; 0 afloat: then it shows only on land well off,
// or your boat would darken on a sea that does not).
export const SHADE = { value: new THREE.Vector4(0, 0, 0, 0) };
export const SHADE_GLSL = /* glsl */`
  uniform vec4 uTwShade;
  float twCloudShade(vec2 p) {
    if (uTwShade.z < 0.01) return 1.0;
    float k = max(uTwShade.w, smoothstep(60.0, 200.0, distance(p, cameraPosition.xz))); if (k <= 0.0) return 1.0;
    vec2 q = (p + uTwShade.xy) * 0.00476;
    float v = sin(q.x + 1.6 * sin(q.y * 0.73 + 0.4)) + sin(q.y * 1.21 + 1.4 * sin(q.x * 0.61 + 2.0)) + 0.35 * sin(q.x * 3.1 + 2.0 * sin(q.y * 2.3));
    return 1.0 - 0.40 * k * uTwShade.z * smoothstep(0.35, 1.15, v);
  }
`;
export const WET_GLSL = /* glsl */`
  uniform vec4 uTwSnow; uniform vec4 uTwWet, uTwWash; uniform vec3 uTwFoam; uniform mat4 uTwWetB; uniform vec4 uTwWetH;
  float twWetH2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float twWetN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(twWetH2(i), twWetH2(i + vec2(1.0, 0.0)), f.x), mix(twWetH2(i + vec2(0.0, 1.0)), twWetH2(i + 1.0), f.x), f.y); }
  // Rings where drops land: one drop a cell a cycle, its ring growing and fading. fp: a pixel's size (m)
  float twWetRings(vec2 p, float t, float fp) {
    float a = 0.0;
    for (int k = 0; k < 2; k++) {
      vec2 q = p * (k == 0 ? 4.2 : 6.7) + float(k) * 7.3, c = floor(q); float h = twWetH2(c), u = t * (1.5 + h) + h * 9.0, n = floor(u), f = u - n;
      vec2 o = 0.28 + 0.44 * vec2(twWetH2(c + n * 1.7), twWetH2(c - n * 2.3 + 5.0)); float r = length(q - c - o), w = 0.05 + fp * 5.0;
      a += (1.0 - smoothstep(0.0, w, abs(r - f * 0.27))) * (1.0 - f) * (1.0 - f) * step(0.3, twWetH2(c + n));
    }
    return a;
  }
`;
// What of the snow a surface takes, by its material's key: none on water, on what swims, flies or burns; a dusting on hats and shoulders.
const BARE = /water|pool|fauna|bird|critter|sealife|encounter|enc-|reef|coral|north-weed|glow|lamp|fx-|fly-|fish|sail|flap|isle-sway|weed/;
/** The snow, laid on the surface's own colour before the light falls on it, so the lamps, the sun and the shade are on it as on all else. */
export const SNOW_LAY = (key = '') => (BARE.test(key) ? '' : /* glsl */`
        if (uTwSnow.x > 0.004 && uTwUw.x < 0.5) {
          vec3 twSn = normalize(vTwNormal), twSp = vTwWorld, twSq = (uTwWetB * vec4(vTwWorld, 1.0)).xyz; bool twSo = abs(twSq.x) < uTwWetH.x && twSq.z > uTwWetH.y && twSq.z < uTwWetH.z;
          if (twSo) twSp = twSq;                                                                                  // aboard: it lies where it lies and sails with her
          if (twSn.y > ${key === 'character' ? '0.55' : '0.2'}) {
            float twSa = twWetN(twSp.xz * 0.23 + twSp.y * 0.11) * 0.35 + twWetN(twSp.xz * 1.1 - twSp.y * 0.7) * 0.4 + twWetN(twSp.xz * 4.3 + twSp.y * 2.9) * 0.25;   // drifts, patches, grain
            float twSk = smoothstep(0.0, 0.30, uTwSnow.x * 1.3 - twSa * 0.85) * smoothstep(${key === 'character' ? '0.62, 0.92' : '0.34, 0.74'}, twSn.y + (twSa - 0.5) * 0.35);
            if (!twSo) twSk *= smoothstep(0.35, 1.5, vTwWorld.y - uTwSnow.y + (twSa - 0.5) * 1.2);                 // the wash keeps the shore's foot bare
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.62, 0.71, 0.84), vec3(0.87, 0.915, 0.97), clamp(0.25 + twSa * 0.9 + uTwSnow.x * 0.25, 0.0, 1.0)), twSk * ${key === 'character' ? '0.8' : '0.96'});
          }
        }
`);
// How each surface takes the wet, by its material's key. Decks, roofs, stone and paving are the mirror it was made for. Leaves, grass and
// earth are not: a leaf is small, rough and turned every way, and turf drinks, so they go darker and deeper in colour and hold only a breath of
// the sky. (With the full sheen a meadow at eye level turned frost white.) No puddle lies on turf, nor on sand (it drains), only on bare earth and stone. soft: how much of that, 0..1.
const PLANTY = /^(isle-(leaf|sway)|tw-(town-leaves|groundlife)|mangrove-canopy)/, EARTH = /^tw-(terrain|trail)$/;
const softOf = (key) => (PLANTY.test(key) ? '1.0' : key === 'tw-props' ? 'step(0.5, vLf.z)'
  : key === 'isle-solid' ? 'smoothstep(0.08, 0.2, (diffuseColor.g - diffuseColor.r) / max(twWmx, 0.001)) * smoothstep(0.3, 0.5, (diffuseColor.g - diffuseColor.b) / max(twWmx, 0.001))'   // (what is green in a village's one mesh is turf, clover and leaves)
  : EARTH.test(key) ? '1.0 - smoothstep(0.30, 0.12, twWsat) * smoothstep(0.93, 0.78, twWu)' : '');   // (bare rock on a slope still shines)
/** The lines for a material of this key. */
export const wetApply = (key = '') => { const soft = softOf(key); return !soft ? WET_APPLY : (EARTH.test(key) ? /* glsl */`
        if (uTwWet.w > 0.01 && uTwUw.x < 0.5) gl_FragColor.rgb = mix(gl_FragColor.rgb, dot(gl_FragColor.rgb, vec3(0.25, 0.6, 0.15)) * vec3(0.66, 0.93, 1.3), 0.42 * uTwWet.w * uTwWet.w);   // the ground loses its green by moonlight as the grass on it does (foliage.js)
` : '') + WET_APPLY.replace('float twWl = smooth', `float twWmx = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), twWsat = 1.0 - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)) / max(twWmx, 0.001);
            float twWsoft = ${soft}, twWturf = ${EARTH.test(key) ? 'max(smoothstep(-0.02, 0.10, (diffuseColor.g - diffuseColor.r) / max(twWmx, 0.001)), smoothstep(0.26, 0.42, twWmx) * smoothstep(0.2, 0.32, twWsat))' : 'twWsoft'};
            float twWl = smooth`)
  .replace('twWpud = twWo ? 0.0 : ', 'twWpud = twWo ? 0.0 : (1.0 - twWturf) * ')
  .replace('float twWfr = 1.0', 'gl_FragColor.rgb = max(mix(vec3(dot(gl_FragColor.rgb, vec3(0.3, 0.6, 0.1))), gl_FragColor.rgb, 1.0 + 0.16 * twWsoft * twWk), 0.0);\n            float twWfr = 1.0')
  .replace('            twWg = mix(twWg, clamp(twWfr', '            twWg *= mix(1.0, 0.16, twWsoft); twWr *= 1.0 - mix(0.6, 0.94, twWturf) * twWsoft; twWs *= 1.0 - 0.9 * twWsoft;\n            twWg = mix(twWg, clamp(twWfr'); };
export const WET_APPLY = /* glsl */`
        if (uTwWet.w > 0.01 && uTwUw.x < 0.5) {   // dusk and night: tarred walls and dark roofs keep a breath of the sky, or they are black holes (sky.js sets how much)
          float twDk = 1.0 - smoothstep(0.02, 0.22, dot(gl_FragColor.rgb, vec3(0.3, 0.6, 0.1)));
          gl_FragColor.rgb += vec3(0.075, 0.088, 0.125) * (uTwWet.w * twDk * (0.75 + 0.35 * normalize(vTwNormal).y));
        }
        if (uTwWet.x + uTwWash.x > 0.004 && uTwUw.x < 0.5 && uTwRefl < 0.5 && vTwWorld.y > uTwSea - 0.05) {
          vec3 twWn = normalize(vTwNormal), twWv = cameraPosition - vTwWorld; float twWd = length(twWv); twWv /= max(twWd, 0.001);
          vec3 twWp = vTwWorld, twWm = twWn, twWq = (uTwWetB * vec4(vTwWorld, 1.0)).xyz; bool twWo = abs(twWq.x) < uTwWetH.x && twWq.z > uTwWetH.y && twWq.z < uTwWetH.z;
          if (twWo) { twWp = twWq; twWm = mat3(uTwWetB) * twWn; }                                                 // aboard: in her own frame, so the marks sail with her
          float twWu = twWn.y, twWf = twWd * 0.0011;                                                             // (a pixel at that distance, m, about)
          float twWa = twWetN(twWp.xz * 0.9 + twWp.y * 0.7) * 0.6 + twWetN(twWp.xz * 2.7 - twWp.y * 1.9) * 0.4;   // where it dries first
          float twWk = smoothstep(twWa * 0.72, twWa * 0.72 + 0.28, twWo ? max(uTwWet.x, uTwWash.x * (1.0 - smoothstep(1.4, 3.2, twWq.y))) : uTwWet.x) * smoothstep(-0.45, 0.15, twWu);     // (what faces down stays dry)
          if (twWk > 0.003) {
            float twWl = smoothstep(0.86, 0.985, twWu), twWpud = twWo ? 0.0 : twWl * smoothstep(0.985, 0.999, twWu) * smoothstep(0.60, 0.70, twWetN(twWp.xz * 0.37 + 9.0)) * smoothstep(0.25, 0.7, uTwWet.x) * (1.0 - smoothstep(45.0, 90.0, twWd));
            float twWr = 0.0, twWs = 0.0;
            if (uTwWet.y > 0.02) {
              if (twWu > 0.55 && twWd < ${WET_LOOK.ringFar.toFixed(1)}) twWr = twWetRings(twWp.xz, uTwWet.z, twWf) * smoothstep(0.55, 0.9, twWu) * (1.0 - smoothstep(${(WET_LOOK.ringFar * 0.5).toFixed(1)}, ${WET_LOOK.ringFar.toFixed(1)}, twWd)) * min(1.0, uTwWet.y * 1.6);
              if (twWu < 0.9 && twWd < ${WET_LOOK.streakFar.toFixed(1)}) {   // runs down a sail, a wall, a roof
                float twWh = dot(twWp.xz, normalize(vec2(-twWm.z, twWm.x) + 1e-4)) * 5.0, twWc = floor(twWh), twWe = twWetH2(vec2(twWc, 3.0));
                float twWy = twWp.y * (0.55 + 0.5 * twWe) + uTwWet.z * (0.9 + 0.8 * twWe) + twWe * 20.0, twWz = fract(twWy);
                float twWx = abs(fract(twWh) - 0.5 - 0.22 * sin(twWp.y * 2.3 + twWe * 6.0)), twWw = 0.05 + twWf * 5.0;
                twWs = (1.0 - smoothstep(twWw * 0.4, twWw, twWx)) * smoothstep(0.0, 0.08, twWz) * pow(1.0 - twWz, 1.5) * step(0.45, twWetH2(vec2(twWc, floor(twWy)))) * (1.0 - smoothstep(0.75, 0.9, twWu)) * smoothstep(-0.2, 0.1, twWu) * (1.0 - smoothstep(${(WET_LOOK.streakFar * 0.4).toFixed(1)}, ${WET_LOOK.streakFar.toFixed(1)}, twWd)) * min(1.0, uTwWet.y * 1.5);
              }
            }
            gl_FragColor.rgb *= 1.0 - ${(1 - WET_LOOK.dark).toFixed(2)} * twWk * (0.70 + 0.30 * twWl) * (1.0 - 0.55 * smoothstep(0.35, 0.85, dot(gl_FragColor.rgb, vec3(0.3, 0.6, 0.1))));   // (wood and earth go dark, white paint and sailcloth hardly)
            float twWfr = 1.0 - clamp(dot(twWn, twWv), 0.0, 1.0); twWfr *= twWfr; twWfr = 0.035 + 0.965 * twWfr * twWfr * (1.0 - 0.3 * twWfr);
            vec3 twWrf = reflect(-twWv, twWn); twWrf.y = abs(twWrf.y) + 0.02;
            vec3 twWsk = twSky(normalize(twWrf));
            for (int i = 0; i < 6; i++) {                                                                          // lamps shine in it
              vec4 L = uTwLampPos[i]; if (L.w <= 0.0) continue;
              vec3 d = L.xyz - vTwWorld; float q = length(d), fl = 1.0 - clamp(q / (L.w * 1.8), 0.0, 1.0);
              if (fl > 0.0) { d /= max(q, 0.01); float s = max(dot(normalize(vec3(twWrf.x, twWrf.y * 0.45, twWrf.z)), normalize(vec3(d.x, d.y * 0.45, d.z))), 0.0); twWsk += uTwLampCol[i] * fl * pow(s, 30.0) * 3.0; }
            }
            float twWg = twWk * twWfr * mix(0.45, 1.0, twWl) * ${WET_LOOK.sheen.toFixed(2)};
            twWg = mix(twWg, clamp(twWfr * 1.5 + 0.16, 0.0, 0.85), twWpud);
            twWg = clamp(twWg + (twWr * 0.75 + twWs * 0.42) * twWk, 0.0, 0.9);
            float twWf2 = 0.0;
            if (twWo && uTwWash.y > 0.004 && twWu > 0.6 && twWq.y < uTwWetH.w + 0.4 && twWd < 45.0) {   // the sea running off her deck: a thin sheet with lace on it, deepest along the low side
              float twWlo = clamp(0.5 + 0.5 * twWq.x / uTwWetH.x * clamp(uTwWash.w * 7.0, -1.0, 1.0), 0.0, 1.0);
              vec2 twWq2 = twWq.xz * vec2(3.4, 2.1) + vec2(-clamp(uTwWash.w * 5.0, -1.0, 1.0), 0.8) * uTwWash.z;
              float twWn1 = twWetN(twWq2) * 0.55 + twWetN(twWq2 * 2.7 + 3.1) * 0.3 + twWetN(twWq2 * 6.1 - 1.7) * 0.15, twWv1 = uTwWash.y * mix(0.45, 1.0, twWlo);
              float twWln = 1.0 - smoothstep(0.012 + twWf, 0.05 + twWf * 2.0, abs(twWn1 - 0.52 + 0.1 * (1.0 - twWv1)));
              twWf2 = (twWln * 0.42 + 0.3 * smoothstep(0.62, 0.8, twWn1) * smoothstep(0.35, 0.6, twWetN(twWq2 * 11.0 + 5.0))) * (1.0 - smoothstep(uTwWetH.w, uTwWetH.w + 0.4, twWq.y)) * smoothstep(0.05, 0.45, twWv1) * smoothstep(0.6, 0.85, twWu);
              twWg = clamp(twWg + 0.16 * twWv1 * twWk, 0.0, 0.9);
            }
            vec3 twWc3 = linearToOutputTexel(vec4(twWsk, 1.0)).rgb;
            gl_FragColor.rgb = mix(gl_FragColor.rgb, max(twWc3, gl_FragColor.rgb * (0.9 + 0.5 * (twWr + twWs))), twWg);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, uTwFoam, twWf2);
          }
        }
`;
// Sailcloth soaks the water up: wet, it goes a shade darker and hardly shines. (With the sheen of planks and paint a wet tanned sail stood grey-pink,
// the colour of the sky it mirrored, with orange blots where it had dried first.)
export const WET_CLOTH = WET_APPLY.replace('float twWg = twWk', 'float twWg = 0.12 * twWk');

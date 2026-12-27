// Shared look for the Tidewright top-down 3D demo. Owned by the lead; modules import from here.
// Conventions: y is up, sea level is y = 0, 1 unit = 1 metre.
// Headings and directions use forward = (sin(a), 0, cos(a)).
import * as THREE from 'three';
import { HAZE, SKY_GLSL, HAZE_GLSL, FlatVector4, FlatVector3, FlatColor, flatUniform } from './horizon.js';
import { BAND_GLSL, bandFrag } from './tide-wet.js';
import { SEA } from './sealevel.js';   // the tide: heights under the sea are measured from where it stands (uTwSea)
import { BODY_WET } from './bodywater.js';   // how high a person is wet
import { WET, WET_GLSL, wetApply, WET_CLOTH, SHADE, SHADE_GLSL, SNOW, SNOW_LAY } from './wet.js';
export { FlatVector4, FlatVector3, FlatColor, flatUniform };

// A region's water under the surface (Phase 13, task 1.3). A region package's `look.water` may set:
//   vis     metres you see under water (dive.js waterVis, Phase 12 task 1.3; home 105)
//   colour  '#rrggbb', its water seen level, standing where home's is PALETTE.mid. dive.js scales the three water colours under
//           water (SHARED.uwFog: looking up, level, down; the water volume, the fog every toon surface fades into, scene.fog and
//           the background) channel by channel by colour / PALETTE.mid (waterTint), so day, night, depth and the weather's
//           clarity still change it as they do at home
//   absorb  [r, g, b]: sunlight lost per metre of depth (SHARED.uwAbs; home UW_ABS_HOME). dive.js writes it every frame under
//           water (waterAbsorb), before its own low-sun boost, so a region change takes effect at once
//   glow    how much brighter than home its water is by day from about 40 m down (0.9: nearly twice); none means no more than home
//   temp    the water's temperature in degrees C, read by coldwater.js (task 1.6) and by nothing here; none means no chill
// A missing or bad colour or absorb gives home's numbers exactly, so home, the open sea and the proving ground look as before.
export const UW_ABS_HOME = Object.freeze([0.14, 0.05, 0.016]);   // = SHARED.uwAbs's starting numbers (tests/region/water-look.mjs checks)
/** out (a Vector3) = the look's look.water.absorb, else UW_ABS_HOME. Pure; nothing allocated. */
export function waterAbsorb(look, out) {
  const a = look && look.water ? look.water.absorb : null;
  const ok = Array.isArray(a) && a.length === 3 && a.every((v) => Number.isFinite(v) && v >= 0 && v < 5);
  const s = ok ? a : UW_ABS_HOME;
  return out.set(s[0], s[1], s[2]);
}
const TINT_MAX = 8, TINT_RE = /^#[0-9a-f]{6}$/i, _tint = { key: null, c: null }, _tc = new THREE.Color(), _tm = new THREE.Color();
/** The look's water colour as a multiplier on home's water colours (colour / PALETTE.mid, each channel at most TINT_MAX), written
 *  to out (a Color); null when the look sets no valid colour (home: nothing is scaled). The last colour parsed is kept. */
export function waterTint(look, out) {
  const k = look && look.water ? look.water.colour : null;
  if (typeof k !== 'string') return null;
  if (k !== _tint.key) {
    if (!TINT_RE.test(k)) return null;
    _tc.set(k); _tm.set(PALETTE.mid);
    _tint.key = k; _tint.c = [_tc.r / _tm.r, _tc.g / _tm.g, _tc.b / _tm.b].map((v) => Math.min(TINT_MAX, v));
  }
  return out.setRGB(_tint.c[0], _tint.c[1], _tint.c[2]);
}

export const PALETTE = {
  background: '#0d3550',
  shallow: '#38c9c0',
  mid: '#1b8fb2',
  deep: '#0d3550',
  foam: '#f4fbff',
  caustic: '#e2fcff',
  sand: '#f1d9a2',
  wetSand: '#cdb07a',
  grass: '#7cc06a',
  rock: '#8a8f99',
  wood: '#9a6a43',
  sail: '#fff4e0',
  sun: '#fff1d6',
  sky: '#bfe6ff',
};

// The sea's colour (Phase 9 wave 2, sea colour): the numbers the water shaders take from here (shared.js under water,
// ocean.js refraction). Water scatters light as well as soaking it up, so with more water between the eye and a surface
// its own colour gives way to its plain brightness, which the water then tints: pale sand turns aqua and blue, not the
// mint a yellow sand makes when only its red is taken away; dark reef and grass stay dark.
export const SEA_LOOK = {
  washUw: 0.62,      // seen by a diver: at most this share of a surface's colour is washed to its brightness,
  washUwK: 0.15,     //   per metre of light path: the depth of the surface plus washUwDist of the distance from the lens
  washUwDist: 0.5,
  washUwSatKeep: 0.95, //   saturated colours (coral, fish) keep more of their own: the share is scaled by (1 - this * saturation)
  washTop: 0.85,     // seen from above through the water (refraction): at most this share,
  washTopK: 0.7,     //   per metre of water the light crosses
  reefDark: 0.42, sandLight: 1.10, reefLo: 0.07, reefHi: 0.36,   // seen from above: how much darker coral and rock and lighter sand are drawn, between these brightnesses (at noon)
  kelpKeep: 0.35, kelpClear: 0.55,   // kelp near the surface seen from a boat: the share of the light the water takes from it, and how much of the surface's own colour is left off
  darkNear: [0.62, 0.86, 1.0],   // seen from a boat close by: what is dark on the bottom and no living reef (a shadow on the sand, rock, grass) keeps this much of its red, green and blue
  canopyKeep: [0.30, 0.62, 0.75], canopyGain: [1.25, 1.12, 1.08], canopyClear: 0.55, canopySoft: 0.016,   // the living reef seen from above (coral-look.js CANOPY): this share of the red, green and blue the water takes close by, its brightness, how much of the surface's own colour is left off, how far its edge is blurred per metre of water
  shadeUp: 1.7, shade: 0.55,       // the shadow of a head on the sand: looked for this many metres over the bottom, how dark
  deepLiftG: 0.12,   // dive.js: green and blue added to the deep-water fog by day, so deep water stays a full blue,
  deepLiftB: 0.15,   //   not indigo, as the water takes the red and green away
  hazeK: 0.4,        // dive.js: how far the water's colour is drawn from pure blue toward the pale blue-green of light scattered in it (by day),
  haze: [0.30, 0.74, 0.92],   //   that colour, as shares of the water's strongest channel
  hazeDeep: 0.6,     //   and this much further at 30 m, where the light has crossed the most water
  deepFill: 1.0,     // how much more of the water's own blue lights a surface from 5 to 20 m down (more: a glowing blue floor)
  vividUw: 0.26,     // coral and fish near the lens: this much more colour than the water leaves them
  // A diver's eye gets used to the blue and sees the reef beside him in nearly its own colours; what is further off stays blue.
  // Within eyeNear metres of the lens a surface loses only eyeKeep of the red, green and blue the depth would take; the rest comes
  // back by eyeFar metres (the lens follows some 5 m behind him, so what he can touch is 6 to 8 m from it), and with the depth of the surface between eyeTop and eyeDeep, down to eyeLow of it. Sides and
  // undersides keep more of the blue (tops warm, hollows cool), bare sand most of it.
  eyeNear: 12, eyeFar: 36, eyeTop: 13, eyeDeep: 34, eyeLow: 0.3, eyeKeep: [0.18, 0.46, 0.95], eyeSand: 0.42, eyeKelp: 0.55,
  eyeLowWreck: 0.85, eyeNearWreck: 26, eyeKeepWreck: [0.05, 0.36, 0.9], // and from deeper down, or the timber of a galleon at 20 m goes blue
  purityK: 0.42, purityMax: 0.58,   // under water: how far a colour's strongest and weakest channel may stand apart (display values) before it is eased, and at most
  eyeWreck: 64,      // a wreck is one big thing, looked at whole: her planks and growth keep their colour from further off
  fogFallMid: 0.22,  // dive.js: how fast the level (straight ahead) fog darkens with depth
};
export const glf = (x) => x.toFixed(3);   // a number written as a GLSL float

// Live uniforms shared by every material. The lead updates them each frame.
/** What a flame casts on the things round it (its own glow is oranger): added to the night's blue light, a deep orange came out as pink sand. */
export const FLAMELIGHT = new THREE.Color('#ffc569');
export const SHARED = {
  time: { value: 0 },
  seaKey: { value: 1 },           // how brightly the sky lights the sea bed, 1 at noon .. about 0.1 on a dark night (sky.js)
  diveMix: { value: 0 },          // 0 = surface view, 1 = dive view (water surface nearly clear)
  // post.js: the copy of the scene under the water, made just before the sea is drawn (the water bends and tints it).
  // tex: colour (sRGB-encoded, as drawn), depth: depth buffer, px: 1 / buffer size, info: (copy made this frame 0 / 1, camera near, far, projection y scale)
  // on: 1 while the main pass that will refract is drawn (the water then does the colour of the water seen through itself, so the
  // toon surfaces under the sea leave out their own water tint: see applyWaterTint)
  grab: { tex: { value: null }, depth: { value: null }, px: { value: new THREE.Vector2(1, 1) }, info: { value: new THREE.Vector4(0, 0.5, 2000, 0) }, on: { value: 0 }, fn: null },
  bodyNear: { value: new THREE.Vector3(0, 0.5, 1.15) },   // x 0..1: the walking camera is close in on him in a tight place (camera.js tight): what of a person is within y .. z m of the lens (BODY_NEAR) thins out
  see: { value: new THREE.Vector4(0, -999, 0, 0) },   // the walker's chest (x, y, z), w 0..1: how far the plants between him and the lens stand open (camera.js writes it; foliage.js openSight)
  sunDir: { value: new THREE.Vector3(0.45, 0.8, 0.35).normalize() },   // key light: the sun by day, the moon at night

  // Day and night. sky.js drives these every frame; the defaults are the daytime look.
  night: { value: 0 },
  indoors: { value: 0 },                                    // 1 while the camera is below deck in a cabin (cabins.js): no rain inside                                      // 0 day .. 1 full night (for anything that wants to react)
  waterShallow: { value: new THREE.Color(PALETTE.shallow) }, // underwater tint, shallow end
  waterDeep: { value: new THREE.Color(PALETTE.deep) },       // underwater tint, deep end
  caustic: { value: new THREE.Color(PALETTE.caustic) },      // caustic colour times strength
  clarity: { value: 1 },                                    // underwater visibility scale (1 by day, less at night)
  // Cheap fake lamps (lanterns, campfire, the diver's lamp) shared by every toon material and the water.
  // lampPos.vec[i] = (x, y, z, reach in m; 0 = off), lampCol.vec[i] = linear colour times strength. Flat array uniforms: write
  // through .vec, .value is the Float32Array three sends (horizon.js flatUniform).
  lampPos: flatUniform(Array.from({ length: 6 }, () => new FlatVector4(0, -999, 0, 0))),
  lampCol: flatUniform(Array.from({ length: 6 }, () => new FlatVector3())),
  roomLamp: { value: 0 },                                   // 1 while the player is in a lit room (town-rooms.js): the lamps then show a thing's own colour, not the deep red-brown they make of skin and wood out in the night
  lampHold: [],                                             // lampHold[i] true: a module other than sky.js owns slot i right now (activities-view.js: a beach fire takes slot 3) and sky.js leaves it alone
  anchorLamp: null,                                         // the anchored ship's lantern while you row her boat: { pos, k } (shipsboat.js writes it, sky.js lights slot 5 from it)
  lamp: { value: 0 },                                       // how lit the lanterns are, 0 by day to 1 at night (sky.js: the palette's lamp), for modules that drive a slot themselves

  // Underwater camera (camera.js sets uw.x; dive.js drives the rest). Only used while the camera itself is below the
  // surface: toon surfaces then lose sunlight with depth (reds first), fade into the water by distance from the camera,
  // sway a little as if seen through water, and take the dive light's cone.
  uw: { value: new THREE.Vector4(0, 0.03, 0, 1) },          // x: camera under water (0 or 1), y: fog density per metre, z: sway amount, w: caustic gain
  uwFog: flatUniform([new FlatColor(PALETTE.shallow), new FlatColor(PALETTE.mid), new FlatColor(PALETTE.deep)]),   // water colour looking up, level, down (.vec[i]; flat, as lampPos)
  uwEye: { value: 1 },                                      // how far the eye makes up for the water near the lens (SEA_LOOK.eye...): 1 by day, less at night (dive.js)
  kelpK: { value: 0 },                                      // 1 while a kelp zone is within sight of the player (zones.js): only there does the sea look for kelp in what it shows (ocean.js)
  uwBal: { value: new THREE.Vector3(1, 1, 1) },              // a low sun's orange, partly taken back out of what a diver sees, or coral, fins and skin are all one orange (dive.js: 1, 1, 1 by day)
  uwAbs: { value: new THREE.Vector3(0.14, 0.05, 0.016) },   // sunlight lost per metre of depth (r, g, b): red goes first, so the reef turns blue, not green (= UW_ABS_HOME; tests/water read these numbers as text)
  spotPos: { value: new THREE.Vector4(0, -999, 0, 0) },     // dive light: position, reach in m (0 = off)
  spotDir: { value: new THREE.Vector4(0, 0, 1, 0.9) },      // dive light: direction, cosine of the cone's outer edge
  spotCol: { value: new THREE.Vector3() },                  // dive light: linear colour times strength
  spotFl: { value: 0 },                                     // dive light: fluorescence 0..1 (divelights.js, the blue-glass reef lamp): coloured surfaces in the cone glow their own colour

  // Drop-off veil (terrain.js bakes and sets both): a map around the focus of where the seabed steps down. Seen from
  // above the water, looking out over a step at a low angle, the bottom near it fades into the water's colour so shallow
  // and deep do not meet in a hard line.
  // veilRect = (centre x, centre z, size in m; 0 = no map). Texel: r the deepest seabed nearby as 1 - exp(-depth / 11),
  // g and a the veil 0..1 times the downhill direction (0.5 + 0.5 v), b the shallowest seabed nearby as sqrt(depth / 40).
  veilTex: { value: (() => { const t = new THREE.DataTexture(new Uint8Array([0, 128, 0, 128]), 1, 1, THREE.RGBAFormat); t.needsUpdate = true; return t; })() },
  veilRect: { value: new THREE.Vector3(0, 0, 0) },

  // Light and water (reflect.js, farshadow.js).
  reflPass: { value: 0 },                                    // 1 while the mirrored pass for the water's reflections draws (toon surfaces then drop what is under the sea)
  // The far shadow layer: the islands' shadows over a wide box round the focus (farshadow.js renders it; every toon
  // surface and the water read it). farInfo = (1 / map size, strength 0..1 (0 = off), depth bias, offset along the normal in m).
  farTex: { value: null },
  farMat: { value: new THREE.Matrix4() },
  farInfo: { value: new THREE.Vector4(1 / 2048, 0, 0.0006, 1.6) },
};
export const LAMP_COUNT = 6;
// Render layers: what the water's mirrored pass draws (big shapes only: land, hulls, sails), and what casts into the far
// shadow layer. Layer 0 stays the normal view.
export const LAYER = { reflect: 20, farShadow: 21 };
// Which pass is being drawn right now: 'main', 'reflect' or 'far' (tests/perf/views.mjs counts each).
export const PASS = { name: 'main' };

// The far shadow layer as GLSL (uniform names as bound below): twFarShadow(world position, world normal) -> 1 lit .. 0 shaded.
// Four bilinear taps, so the edge is a soft ramp about two texels wide; it fades out at the edge of the layer's box.
export const FAR_SHADOW_GLSL = /* glsl */`
  uniform sampler2D uTwFarTex; uniform mat4 uTwFarMat; uniform vec4 uTwFarInfo;
  float twFarTap(vec2 uv, float z) {
    return step(z, dot(texture2D(uTwFarTex, uv), vec4(5.9371814e-8, 1.5199184e-5, 3.8909912e-3, 0.99609375)));
  }
  float twFarLerp(vec2 uv, float z) {
    float t = uTwFarInfo.x; vec2 q = uv / t - 0.5, f = fract(q), c = (floor(q) + 0.5) * t;
    return mix(mix(twFarTap(c, z), twFarTap(c + vec2(t, 0.0), z), f.x), mix(twFarTap(c + vec2(0.0, t), z), twFarTap(c + vec2(t, t), z), f.x), f.y);
  }
  float twFarShadow(vec3 wp, vec3 n) {
    if (uTwFarInfo.y <= 0.0) return 1.0;
    vec3 q = (uTwFarMat * vec4(wp + n * uTwFarInfo.w, 1.0)).xyz;
    vec2 e = abs(q.xy - 0.5);
    float edge = 1.0 - smoothstep(0.43, 0.485, max(e.x, e.y));
    if (edge <= 0.0 || q.z >= 1.0 || q.z <= 0.0) return 1.0;
    float z = q.z - uTwFarInfo.z, t = uTwFarInfo.x * 0.75;
    float s = 0.25 * (twFarLerp(q.xy + vec2(-t, -t), z) + twFarLerp(q.xy + vec2(t, -t), z) + twFarLerp(q.xy + vec2(-t, t), z) + twFarLerp(q.xy + vec2(t, t), z));
    return mix(1.0, s, edge * uTwFarInfo.y);
  }
`;

let gradientMap = null;
function toonGradient() {
  if (gradientMap) return gradientMap;
  const data = new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 235, 235, 235, 255, 255, 255, 255, 255]);
  gradientMap = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  gradientMap.minFilter = gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.needsUpdate = true;
  return gradientMap;
}

/**
 * Toon material with the underwater look built in: below sea level, colour fades toward the
 * shallow/deep water colour by depth, and animated caustics play on surfaces facing up.
 * opts: { color, vertexColors, side, onShader(shader), key }
 *   key: a short unique string per distinct onShader, so three.js caches programs correctly.
 *   onShader runs first and may edit shader.vertexShader (for example, swimming in
 *   '#include <begin_vertex>' by changing `transformed`) and add uniforms.
 * Works with InstancedMesh.
 */
export function makeToonMaterial(opts = {}) {
  const mat = new THREE.MeshToonMaterial({
    color: opts.color ?? 0xffffff,
    vertexColors: !!opts.vertexColors,
    gradientMap: toonGradient(),
    side: opts.side ?? THREE.FrontSide,
  });
  applyWaterTint(mat, opts.onShader, opts.key);
  return mat;
}

// What the tint adds for some kinds of surface (chosen by the material's key when it is made: no other program pays for it).
// Coral and reef rock looked down on in the reef view. (Without it they are drawn as a canopy of colonies: coral-look.js CANOPY. Until then they were
// made one dark brown patch past 16 to 55 m, tops as dark as sides, which read as a stain on the water.)
const REEF_AFAR = /^(reef-(rock|static|sway|solid|coral)|coral-)/, FISHY = /^(sealife-|reef-swarm)/, SANDY = /^tw-terrain$/;
// What stands in the sea and stays put: the tide's band on it, wet, weed and barnacles (tide-wet.js BAND), where tideOn(material) was called.
const TIDAL = /^(isle-(solid2?|rock)|tw-props|lighthouse|cd-deck)$/, TIDE_ON = { value: 1 }, TIDE_OFF = { value: 0 };
export const tideOn = (m) => { m.userData.twTide = 1; return m; };
// People by a lamp out in the night: the ground and the walls in its light throw some of it back, so the side of a face turned away is dim and not black, and skin keeps
// its own colour (the lamps' light is laid on in screen colours, where the skin's linear colour is a dark red-brown). Right beside a flame it is eased, so nobody glows. (In a room and under water: as everything.)
export const BODY_NEAR = [0.5, 1.15];   // m from the lens: gone .. whole
const THINS = /^(character|player|fx-rod|fx-reel)$/;   // people, the spear and the rod in the hand
const BODY_LAMP = '(mix(0.55, 0.3, max(uTwRoom, step(0.5, uTwUw.x))) + mix(0.45, 0.7, max(uTwRoom, step(0.5, uTwUw.x))) * max(dot(n, d / max(dist, 0.001)), 0.0))';
// Who stands in the sea is wet up to it and a little over: darker, fuller in colour, with the sky on it at a glancing angle (bodywater.js).
const BODY_FRAG = `if (uTwBodyS.w > 0.5 && uTwUw.x < 0.5) { vec2 twBs = vTwWorld.xz - uTwBody.xy; float twBq = uTwBodyS.x + dot(twBs, uTwBodyS.yz) - vTwWorld.y;   // the part of him under water, seen from above: the red goes first
          if (twBq > 0.0 && dot(twBs, twBs) < 4.0) gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.78, 0.86), smoothstep(0.0, 0.025, twBq) * (0.34 + 0.46 * (1.0 - exp(-2.0 * twBq)))); }
        if (uTwBody.w > 0.004 && uTwUw.x < 0.5) { vec2 twBd = vTwWorld.xz - uTwBody.xy; if (dot(twBd, twBd) < 1.4) {
          float twBn = twWetN(vTwWorld.xz * 17.0 + vTwWorld.y * 9.0) - 0.5, twBh = uTwBody.z - vTwWorld.y + twBn * 0.07, twBk = smoothstep(-0.035, 0.03, twBh) * smoothstep(0.0, 0.35, uTwBody.w - 0.25 * (twBn + 0.5));
          if (twBk > 0.0) { vec3 twBv = normalize(cameraPosition - vTwWorld); float twBf = 1.0 - abs(dot(normalize(vTwNormal), twBv)), twBl = dot(gl_FragColor.rgb, vec3(0.3, 0.6, 0.1));
            gl_FragColor.rgb = mix(gl_FragColor.rgb, max(mix(vec3(twBl), gl_FragColor.rgb, 1.12), 0.0) * 0.74 + twBl * vec3(0.16, 0.2, 0.22) * twBf * twBf, twBk); } } }
        `;
export function applyWaterTint(mat, onShader, key = '') {
  const afar = !REEF_AFAR.test(key) ? '' : `
          if (uDive > 0.0 && cameraPosition.y > uTwSea) {   // reef view: looked down on from the boat, the living rock keeps the light and the colour it has for a diver
            float twRv = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)); gl_FragColor.rgb = mix(gl_FragColor.rgb, max(mix(vec3(twRv), gl_FragColor.rgb, 1.2), 0.0) * vec3(1.20, 1.24, 1.20), uDive * smoothstep(0.0, 1.5, cameraPosition.y - uTwSea) * smoothstep(0.2, 1.2, depth)); }`;
  // Fish in the dive view, looked down on: their backs are made to match the bottom, so there they get a pale edge and more light.
  const fishy = !FISHY.test(key) ? '' : `
          if (uDive > 0.0) { float twRim = 1.0 - abs(dot(normalize(vTwNormal), normalize(cameraPosition - vTwWorld)));
            gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 1.35 * 1.25 + vec3(0.13, 0.16, 0.17) + vec3(0.7, 0.85, 0.9) * twRim * twRim, uDive * 0.85); }`;
  // Sand close to a diver: the small ripples and grain the floor's mesh is too coarse for.
  // Living things and coral close to a diver keep their colour: the few metres between take little of it.
  const vivid = !(REEF_AFAR.test(key) || FISHY.test(key)) ? '' : `
          { float twL = dot(twBase, vec3(0.2126, 0.7152, 0.0722)); twBase = max(mix(vec3(twL), twBase, 1.0 + ${glf(SEA_LOOK.vividUw)} * exp(-twDist * 0.06)), 0.0); }`;
  const sandy = !SANDY.test(key) ? '' : `
          { float twSd = length(vTwWorld - cameraPosition), twSk = (1.0 - smoothstep(9.0, 26.0, twSd)) * smoothstep(0.72, 0.93, vTwNormal.y);
            if (twSk > 0.0) {
              vec2 twQ = vTwWorld.xz; float twW = sin(twQ.x * 0.61 + 1.7 * sin(twQ.y * 0.37)) + sin(twQ.y * 0.83 + 1.3 * sin(twQ.x * 0.43));
              float twPh = dot(twQ, vec2(0.86, 0.51)) * 15.0 + twW * 1.9, twFw = 1.0 - smoothstep(0.6, 2.4, fwidth(twPh));
              float twG = fract(sin(dot(floor(twQ * 26.0), vec2(12.99, 78.23))) * 43758.5);
              gl_FragColor.rgb *= 1.0 + twSk * (twFw * (0.13 * sin(twPh) + 0.05 * sin(twPh * 2.0 + 1.0)) * (0.55 + 0.45 * sin(twW * 1.4)) + (twG - 0.5) * 0.02 * (1.0 - smoothstep(3.0, 9.0, twSd)));
            } }`;
  mat.onBeforeCompile = function (shader) {   // (`this`: the material, or its twin)
    if (onShader) onShader(shader);
    if (TIDAL.test(key)) {
      shader.uniforms.uTwTide = this.userData.twTide ? TIDE_ON : TIDE_OFF; shader.uniforms.uTwHigh = SEA.high;
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', BAND_GLSL + '\nvoid main() {').replace('#include <alphamap_fragment>', bandFrag(key === 'isle-rock') + '\n#include <alphamap_fragment>');
    }
    shader.uniforms.uTime = SHARED.time;
    shader.uniforms.uDive = SHARED.diveMix;
    shader.uniforms.uShallow = SHARED.waterShallow;
    shader.uniforms.uDeep = SHARED.waterDeep;
    shader.uniforms.uCaustic = SHARED.caustic;
    shader.uniforms.uTwClarity = SHARED.clarity;
    shader.uniforms.uTwLampPos = SHARED.lampPos;
    shader.uniforms.uTwLampCol = SHARED.lampCol; shader.uniforms.uTwRoom = SHARED.roomLamp;
    shader.uniforms.uTwUw = SHARED.uw;
    shader.uniforms.uTwT = SHARED.time;
    shader.uniforms.uTwUwFog = SHARED.uwFog;
    shader.uniforms.uTwUwAbs = SHARED.uwAbs; shader.uniforms.uTwUwEye = SHARED.uwEye; shader.uniforms.uTwUwBal = SHARED.uwBal;
    shader.uniforms.uTwSpotPos = SHARED.spotPos;
    shader.uniforms.uTwSpotDir = SHARED.spotDir;
    shader.uniforms.uTwSpotCol = SHARED.spotCol;
    shader.uniforms.uTwSpotFl = SHARED.spotFl;
    shader.uniforms.uTwVeilTex = SHARED.veilTex;
    shader.uniforms.uTwVeilRect = SHARED.veilRect;
    shader.uniforms.uTwRefl = SHARED.reflPass; shader.uniforms.uTwSea = SEA.u;
    shader.uniforms.uTwWet = WET.k; shader.uniforms.uTwWash = WET.wash; shader.uniforms.uTwFoam = WET.foam; shader.uniforms.uTwWetB = WET.inv; shader.uniforms.uTwWetH = WET.hull; shader.uniforms.uTwShade = SHADE; shader.uniforms.uTwSnow = SNOW;   // rain on things (wet.js)
    if (key === 'character') { const b = this.userData.body || BODY_WET; shader.uniforms.uTwBody = b; shader.uniforms.uTwBodyS = b.sea; }
    if (THINS.test(key)) shader.uniforms.uTwBodyNear = SHARED.bodyNear;
    shader.uniforms.uTwRefr = SHARED.grab.on;
    shader.uniforms.uTwFarTex = SHARED.farTex;
    shader.uniforms.uTwFarMat = SHARED.farMat;
    shader.uniforms.uTwFarInfo = SHARED.farInfo;
    shader.uniforms.uHzCol = HAZE.hz; shader.uniforms.uZenCol = HAZE.zen; shader.uniforms.uGlowCol = HAZE.glow; shader.uniforms.uGlowK = HAZE.glowK;
    shader.uniforms.uBandK = HAZE.bandK; shader.uniforms.uSkySun = SHARED.sunDir; shader.uniforms.uHazeP = HAZE.p;
    shader.uniforms.uStormHz = HAZE.storm; shader.uniforms.uStormCol = HAZE.stormCol;
    shader.uniforms.uTwHzNear = HAZE.near; shader.uniforms.uTwHzFar = HAZE.far;
    shader.uniforms.uIsleAir = HAZE.isle; shader.uniforms.uIsleTint = HAZE.isleTint;   // each island's own air from afar (horizon.js ISLE_AIR)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTwWorld;\nvarying vec3 vTwNormal;\nuniform float uTwT;\nuniform vec4 uTwUw;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 twWp = vec4(transformed, 1.0);
        vec3 twN = objectNormal;
        #ifdef USE_INSTANCING
          twWp = instanceMatrix * twWp;
          twN = mat3(instanceMatrix) * twN;
        #endif
        twWp = modelMatrix * twWp;
        vTwWorld = twWp.xyz;
        vTwNormal = normalize(mat3(modelMatrix) * twN);
        if (uTwUw.z > 0.0) {   // seen from under water: far things sway gently (no cracks: it is a smooth function of world position)
          float twSw = uTwUw.z * smoothstep(1.5, 16.0, gl_Position.w) * gl_Position.w;
          gl_Position.xy += twSw * vec2(sin(twWp.y * 0.7 + twWp.x * 0.31 + uTwT * 1.1), cos(twWp.x * 0.53 + twWp.z * 0.47 + uTwT * 0.9));
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vTwWorld;
        varying vec3 vTwNormal;
        uniform float uTime;
        uniform float uDive;
        uniform vec3 uShallow;
        uniform vec3 uDeep;
        uniform vec3 uCaustic;
        uniform float uTwClarity;
        uniform vec4 uTwLampPos[${LAMP_COUNT}];
        uniform vec3 uTwLampCol[${LAMP_COUNT}]; uniform float uTwRoom;
        uniform vec4 uTwUw;
        uniform vec3 uTwUwFog[3];
        uniform vec3 uTwUwAbs, uTwUwBal; uniform float uTwUwEye;
        uniform vec4 uTwSpotPos;
        uniform vec4 uTwSpotDir;
        uniform vec3 uTwSpotCol;
        uniform float uTwSpotFl;
        uniform sampler2D uTwVeilTex;
        uniform vec3 uTwVeilRect;
        uniform float uTwRefl;
        #ifndef TW_SEA
        #define TW_SEA
        uniform float uTwSea;
        #endif
        uniform float uTwRefr;
        uniform float uTwHzNear, uTwHzFar, uTwT;
        ${SKY_GLSL}
        ${HAZE_GLSL}
        ${FAR_SHADOW_GLSL}
        ${key === 'character' ? 'uniform vec4 uTwBody, uTwBodyS;' : ''}${THINS.test(key) ? 'uniform vec3 uTwBodyNear;' : ''}${WET_GLSL}${SHADE_GLSL}
        vec3 twSpot(vec3 p, vec3 n) {
          if (uTwSpotPos.w <= 0.0) return vec3(0.0);
          vec3 d = p - uTwSpotPos.xyz; float dist = length(d); d /= max(dist, 0.001);
          float c = dot(d, uTwSpotDir.xyz);
          // A bell across the cone (u: 0 on the axis, 1 at the outer edge): brightest in the middle, fading all the way out and
          // reaching zero with zero slope at the edge, so the pool on the seabed has no rim. Same peak (1.2) as before.
          float u = clamp((1.0 - c) / max(1.0 - uTwSpotDir.w, 0.0001), 0.0, 1.0), u2 = u * u, win = 1.0 - u2 * u2;
          float cone = 1.2 * exp(-1.6 * u2) * win * win;
          float fall = 1.0 - clamp(dist / uTwSpotPos.w, 0.0, 1.0);
          float s = 2.6 * cone * fall * (0.4 + 0.6 * max(dot(n, -d), 0.0)) * smoothstep(-1.2, 3.0, dist); // (evened out below, from an arm's length to ten metres: a pillar beside him is not burnt white)
          float sp = max(1.0 - dist / 13.0, 0.0);                                                        // what the water round the lamp throws back: the reef at his side shows too
          s += 0.8 * sp * sp * (0.55 + 0.45 * dot(n, -d)); return uTwSpotCol * (s / (1.0 + 1.3 * s));
        }
        vec3 twLamps(vec3 p, vec3 n) {
          vec3 acc = vec3(0.0);
          for (int i = 0; i < ${LAMP_COUNT}; i++) {
            vec4 L = uTwLampPos[i];
            if (L.w <= 0.0) continue;
            vec3 d = L.xyz - p; float dist = length(d);
            float fall = 1.0 - clamp(dist / L.w, 0.0, 1.0);
            acc += uTwLampCol[i] * fall * fall * ${key === 'character' ? BODY_LAMP : '(0.3 + 0.7 * max(dot(n, d / max(dist, 0.001)), 0.0))'};
          }
          return acc;
        }
        float twCaustic(vec2 p, float t) {
          vec2 q = p * 0.5;
          q += 0.42 * vec2(sin(q.y * 2.9 + t * 0.62), cos(q.x * 2.5 - t * 0.53));   // (a finer sway first: some of the net's lines lay ruler-straight across the sand)
          float c = 0.0;
          for (int i = 0; i < 3; i++) {
            q += vec2(sin(q.y * 1.7 + t * 0.55), cos(q.x * 1.3 - t * 0.45));
            c += 1.0 / (1.0 + 7.0 * abs(sin(q.x) + cos(q.y)));
          }
          c /= 3.0;
          return min(pow(c, 2.6) * 2.2, 0.35 + pow(c, 2.6) * 0.5);   // (the knots were burnt-out white bands)
        }
        // Caustics seen from under water (the view from the boat keeps twCaustic). Two moving nets of bright lines at a
        // diver's scale (cells of one to two metres in the shallows) laid across each other: where they cross the light
        // gathers into sharp knots that flicker as the swell passes, the way sunlight focused by waves looks on sand. With
        // depth the focus spreads: the cells grow and soften toward an even glow. Mean about 0.12, like twCaustic.
        float twCausNet(vec2 q, float t) {
          q += 0.55 * vec2(sin(q.y * 1.27 + t), cos(q.x * 1.13 - t * 0.83));
          q += 0.3 * vec2(sin(q.y * 2.31 - t * 1.31), cos(q.x * 2.07 + t * 1.07));
          return 1.0 / (1.0 + 4.5 * abs(sin(q.x) + cos(q.y)));
        }
        float twCausticUw(vec2 p, float t, float depth) {
          float sc = mix(3.4, 1.5, smoothstep(2.0, 26.0, depth));         // radians per metre: cells about 1.8 m shallow, 4 m deep
          vec2 q = p * sc;
          // far off or at a grazing angle the lines get thinner than a pixel and would sparkle: there they melt into the
          // even glow too (how far the pattern moves from one pixel to the next)
          float fw = length(fwidth(q));
          float soft = max(smoothstep(5.0, 36.0, depth), smoothstep(0.25, 1.1, fw));
          if (soft > 0.999) return 0.12;
          float a = twCausNet(q, t * 1.1), b = twCausNet(mat2(0.8, -0.6, 0.6, 0.8) * q * 1.31 + 17.3, t * 1.37 + 2.0);
          float c = a * b * 1.8 + (a + b) * 0.3;
          return mix(min(c * c * 0.5, 2.2), 0.12, soft);
        }`)
      // the water's mirrored pass: nothing from under the sea shows in a reflection
      .replace('#include <clipping_planes_fragment>', 'if (uTwRefl > 0.5 && vTwWorld.y < uTwSea - 0.12) discard;\n'
        + (THINS.test(key) ? `if (uTwBodyNear.x > 0.01) { float twBn = distance(vTwWorld, cameraPosition); if (twBn < uTwBodyNear.z && 1.0 - uTwBodyNear.x * (1.0 - smoothstep(uTwBodyNear.y, uTwBodyNear.z, twBn)) < fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))) discard; }\n` : '') + '#include <clipping_planes_fragment>')
      // the far shadow layer dims the key light (the sun or moon) exactly as the near shadow map does
      .replace('#include <lights_toon_fragment>', SNOW_LAY(key) + '#include <lights_toon_fragment>')
      .replace('#include <lights_fragment_begin>', 'float twFarSh = twFarShadow(vTwWorld, inverseTransformDirection(normal, viewMatrix));\n'
        + THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= twFarSh * twCloudShade(vTwWorld.xz);'))
      .replace('#include <fog_fragment>', (key === 'character' ? BODY_FRAG : '') + (/^ship-sails?$/.test(key) ? WET_CLOTH : wetApply(key)) + `if (uTwUw.x < 0.5) {
        #ifdef USE_FOG
        // Distance haze (replaces three's linear fog): thicker low over the water and thinner up a hill, in the colour of the
        // sky at the horizon that way (so it takes the sun's glow, the dusk, the moon), never quite total so a far island
        // keeps a faint shape of its own. The same terms as the water's (ocean.js), so sea, land and sky agree.
        vec3 twHr = vTwWorld - cameraPosition; float twHd = length(twHr);
        float twHb = twHd * twHazeScale(cameraPosition.y, vTwWorld.y);
        if (uHazeP.z > 0.955) {   // fog over land is not one even grey: it lies deep on the low ground and in the hollows, the tops stand out of it, and paler banks drift through
          float twFy = vTwWorld.y - uTwSea; vec2 twFq = vTwWorld.xz * 0.031 + uTwT * vec2(0.021, 0.013);
          float twFn = twWetN(twFq) * 0.6 + twWetN(twFq * 2.3 + vTwWorld.y * 0.08 - uTwT * 0.017) * 0.4;
          twHb *= 1.0 + smoothstep(0.955, 0.985, uHazeP.z) * smoothstep(0.2, 2.5, twFy) * (0.7 * exp(-twFy / 9.0) - 0.12 + 1.3 * (twFn - 0.48));
        }
        float twHk = twAirK(uTwHzNear, uTwHzFar, twHb);
        float twFh = twFarHaze(twHd, -twHr.y / max(twHd, 0.001), twAirK(uTwHzNear, uTwHzFar, twHd * twHazeScale(cameraPosition.y, 0.0)));   // the melt of the sea at its foot, for land and sails
        twHk = max(twHk * uHazeP.z, twFh);
        vec4 twIa = twIsleAir(vTwWorld, twHd); twHk = 1.0 - (1.0 - twHk) * (1.0 - twIa.a);   // the island's own tint and low mist, from afar (no tint where the foot melts into the sea)
        if (twHk > 0.002) gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(twHazeCol(twHr / max(twHd, 0.001)) * mix(twIa.rgb, vec3(1.0), twFh), 1.0)).rgb, twHk);
        #endif
        }`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        vec3 twNn = normalize(vTwNormal);
        vec3 twLamp = twLamps(vTwWorld, twNn);
        float twLampK = clamp(dot(twLamp, vec3(0.4)), 0.0, 1.0);
        if (uTwUw.x > 0.5) {
          // The camera is under water: sunlight fades with depth (reds first), caustics play near the surface, lamps and
          // the dive light give the true colours back, and everything fades into the water with distance.
          float depth = max(uTwSea - vTwWorld.y, 0.0);${sandy}
          float up = clamp(vTwNormal.y * 0.7 + 0.3, 0.0, 1.0);
          vec3 twTo = vTwWorld - cameraPosition; float twDist = length(twTo);
          // near the lens the eye makes up for part of what the water takes (SEA_LOOK.eyeNear)
          float twEye = uTwUwEye * (1.0 - smoothstep(${glf(/wreck/.test(key) ? SEA_LOOK.eyeNearWreck : SEA_LOOK.eyeNear)}, ${glf(/wreck/.test(key) ? SEA_LOOK.eyeWreck : SEA_LOOK.eyeFar)}, twDist / (1.0 + 0.7 * clamp(uTwUwEye - 1.0, 0.0, 1.0)))) * mix(1.0, ${glf(/wreck/.test(key) ? SEA_LOOK.eyeLowWreck : SEA_LOOK.eyeLow)}, smoothstep(${glf(SEA_LOOK.eyeTop)}, ${glf(SEA_LOOK.eyeDeep)}, depth)) * (0.72 + 0.28 * up)${SANDY.test(key) ? ' * ' + glf(SEA_LOOK.eyeSand) : /-kelp$/.test(key) ? ' * ' + glf(SEA_LOOK.eyeKelp) : ''}; twEye = min(twEye, 0.88);
          vec3 att = max(exp(-depth * uTwUwAbs * mix(vec3(1.0), vec3(${(/wreck/.test(key) ? SEA_LOOK.eyeKeepWreck : SEA_LOOK.eyeKeep).map(glf).join(', ')}), twEye)), vec3(0.012, 0.03, 0.05));
          float caus = twCausticUw(vTwWorld.xz, uTime, depth) * up * exp(-depth / 11.0) * step(0.001, depth) * uTwUw.w;
          // (the water between washes the surface's own colour toward its brightness before the water tints it: SEA_LOOK)
          // (never from a negative colour: with antialiasing on, a sample just off the edge of a thin triangle gets its
          //  vertex colour carried past the triangle, sometimes below zero. The saturation below then came out far above 1
          //  and the wash pushed the colour out to hundreds: one such pixel overflowed the bloom into a solid bright square.)
          vec3 twPre = max(gl_FragColor.rgb, 0.0) * uTwUwBal;
          float twBMx = max(twPre.r, max(twPre.g, twPre.b));
          float twBSat = clamp((twBMx - min(twPre.r, min(twPre.g, twPre.b))) / max(twBMx, 0.001), 0.0, 1.0);
          vec3 twBase = mix(twPre, vec3(dot(twPre, vec3(0.2126, 0.7152, 0.0722))),
            ${glf(SEA_LOOK.washUw)} * (1.0 - 0.85 * twEye) * (1.0 - ${glf(SEA_LOOK.washUwSatKeep)} * twBSat)
            * (1.0 - exp(-(depth + twDist * ${glf(SEA_LOOK.washUwDist)}) * ${glf(SEA_LOOK.washUwK)})));${vivid}
          // the blue of the water all round fills the sides the sun does not reach, so shapes turn from sunlit to blue, not to grey
          vec3 lit = twBase * att * (1.0 + ${SANDY.test(key) ? '0.02' : '0.22'} * up) + twBase * mix(uTwUwFog[1], vec3(dot(uTwUwFog[1], vec3(0.2126, 0.7152, 0.0722))) * vec3(0.85, 1.0, 1.15), 0.88 * twEye) * (0.75 - 0.6 * up + ${glf(SEA_LOOK.deepFill)} * smoothstep(5.0, 20.0, depth)) * (1.0 - exp(-depth * 0.35)) + uCaustic * caus * 0.6 * att.g;
          vec3 twSp = twSpot(vTwWorld, twNn); lit += diffuseColor.rgb * (twLamp + twSp * (1.9 - 1.25 * min(max(diffuseColor.r, diffuseColor.g), 1.0))); float twLitK = 1.0 - 0.7 * min(twSp.g * 1.6, 1.0);   // (what the torch lights cuts through the dark water)
          { // Nothing under water is one pure colour: the water between always lends the channels a surface lacks. Past purityK the spread between the strongest and the
            // weakest channel is eased toward purityMax, so a blue fish, a yellow fin or a red fan by the lens stays rich and never glares (tests/coral/squares.mjs).
            float twHi = max(lit.r, max(lit.g, lit.b)), twSpr = twHi - min(lit.r, min(lit.g, lit.b));
            if (twSpr > ${glf(SEA_LOOK.purityK)}) { float twSp2 = ${glf(SEA_LOOK.purityMax)} - ${glf(SEA_LOOK.purityMax - SEA_LOOK.purityK)} * exp((${glf(SEA_LOOK.purityK)} - twSpr) / ${glf(SEA_LOOK.purityMax - SEA_LOOK.purityK)}); lit.rgb = twHi - 0.4 * (twSpr - twSp2) - (twHi - lit.rgb) * (twSp2 / twSpr); } }
          if (uTwSpotFl > 0.0) {   // the blue-glass lamp (divelights.js): saturated colours glow their own hue in its cone, sand and rock stay dark
            float twMn = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)), twSat = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - twMn;
            vec3 twHue = (diffuseColor.rgb - twMn) / max(twSat, 0.001);
            lit += twHue * vec3(1.0, 1.0, 0.35) * smoothstep(0.06, 0.3, twSat) * dot(twSp, vec3(0.6)) * uTwSpotFl;
          }
          float twUp = twTo.y / max(twDist, 0.001);
          vec3 twFogC = twUp > 0.0 ? mix(uTwUwFog[1], uTwUwFog[0], smoothstep(0.0, 1.0, twUp)) : mix(uTwUwFog[1], uTwUwFog[2], smoothstep(0.0, 1.0, -twUp));
          // with distance the water takes red first, then green: far things go blue-green before they are lost in it
          gl_FragColor.rgb = mix(lit, twFogC, twLitK - twLitK * exp(-twDist * (1.0 + twDist * 0.012) * mix(0.36, 1.0, smoothstep(${/wreck/.test(key) ? '14.0, 64.0' : '8.0, 36.0'}, twDist)) * uTwUw.y * vec3(${/wreck/.test(key) ? '1.05, 0.95, 0.9' : '1.5, 1.0, 0.84'})));   // (more than in step with the distance: clear near by, and no edge where the far floor ends)
        } else {
        if (vTwWorld.y < uTwSea) {
          float depth = uTwSea - vTwWorld.y;
          float up = clamp(vTwNormal.y, 0.0, 1.0);
          float caus = twCaustic(vTwWorld.xz, uTime) * up * exp(-depth / 9.0) * smoothstep(0.02, 0.25, depth);
          gl_FragColor.rgb += uCaustic * caus * 0.55 * (1.0 - 0.7 * uDive);${afar}${fishy}
          // The water the light really crosses: down to here from the surface along the bent sunbeam, and back up along the
          // bent line of sight. Light bends toward the vertical as it enters, so each leg is at most about 1.5 times the depth
          // (Snell, water 1.33); straight down with the sun overhead it is the depth itself (the old tuning).
          vec3 twUpV = normalize(cameraPosition - vTwWorld);
          float twCv = sqrt(1.0 - (1.0 - twUpV.y * twUpV.y) * 0.5625), twCs = sqrt(1.0 - (1.0 - uSkySun.y * uSkySun.y) * 0.5625);
          float twPath = depth * 0.5 * (1.0 / twCv + 1.0 / twCs);
          float d = 1.0 - exp(-twPath / (11.0 * uTwClarity));
          // Drop-off veil: looking out over a step in the seabed at a low angle, the bottom near the step fades into the
          // water colour of the deep side, so the bright rim and the deep floor behind it do not meet in a line.
          // Not while the water refracts: the seabed is drawn bare then and the water tints it by the water really crossed,
          // easing a step over the blurred depth itself (ocean.js), so a veil laid on here was a second tint on top: a band
          // along the reef wall a tenth darker than the water round it (tests/water/seam.mjs).
          float twVeil = 0.0, twDepthC = depth;
          if (uTwVeilRect.z > 0.0 && uTwRefr < 0.5) {
            vec2 twVuv = (vTwWorld.xz - uTwVeilRect.xy) / uTwVeilRect.z + 0.5;
            vec2 twVe = abs(twVuv - 0.5);
            vec4 twV = textureLod(uTwVeilTex, twVuv, 0.0);
            vec2 twVg = twV.ga * 2.0 - 1.0;                          // veil strength times the downhill direction
            float twVm = length(twVg), twTop = twV.b * twV.b * 40.0;
            vec3 twVto = vTwWorld - cameraPosition;
            float twVface = dot(twVto.xz, twVg) / max(length(twVto.xz) * twVm, 0.0001);   // 1: looking straight down the slope
            float twVel = -twVto.y / max(length(twVto), 0.001);                             // sine of the angle the view dips
            twVeil = smoothstep(0.04, 1.0, twVm) * smoothstep(-0.15, 0.5, twVface) * (1.0 - smoothstep(0.3, 0.62, twVel))
              * (1.0 - smoothstep(0.40, 0.49, max(twVe.x, twVe.y))) * smoothstep(twTop - 3.5, twTop - 0.5, depth) * smoothstep(0.3, 2.0, depth) * (1.0 - uDive);
            twDepthC = mix(depth, -11.0 * log(max(1.0 - twV.r, 0.02)), twVeil);
          }
          vec3 waterCol = mix(uShallow, uDeep, smoothstep(0.0, 1.0, twDepthC / (28.0 * uTwClarity)));
          float clarity = mix(1.0, 0.6, uDive) * (1.0 - 0.75 * twLampK);
          // (when the water refracts this frame it tints what it shows by the water really crossed itself, post.js and
          //  ocean.js: then only the drop-off veil is laid on here)
          gl_FragColor.rgb = mix(gl_FragColor.rgb, waterCol, clamp(mix((0.1 + d * 0.8) * (1.0 - uTwRefr), 0.96, twVeil) * clarity, 0.0, 0.96));
          // Murky water (night) also dims what is down there, except inside a lamp's pool.
          gl_FragColor.rgb *= 1.0 - clamp((1.0 - uTwClarity) * 0.8, 0.0, 0.6) * (1.0 - twLampK) * smoothstep(0.0, 2.0, depth);
        }
        ${key === 'character' ? 'twLamp /= 1.0 + 0.6 * (1.0 - uTwRoom) * twLamp.r;' : ''}gl_FragColor.rgb += mix(diffuseColor.rgb, sqrt(max(diffuseColor.rgb, vec3(0.0))), ${key === 'character' ? 'max(uTwRoom, 0.6)' : 'uTwRoom'}) * twLamp;   // (the picture is in screen colours by now, the thing's own colour is not)
        }`);
  };
  mat.customProgramCacheKey = () => 'tw-' + key + '-' + mat.type;
}

// One material drawn by plain meshes and by instanced ones (or by instanced ones with and without their own colours) makes three
// choose its program again at every switch between the kinds in the draw list (getProgram: parameters and cache key rebuilt, a
// few microseconds and some garbage each time). twinMaterial(m, kind) is a second instance of the same material for one kind of
// user: the same settings, the same shader hook and cache key, so three's program cache hands it the very program m has (no new
// compile, nothing drawn changes). One twin per (material, kind). Only for a material that is not changed after it is made and
// whose onBeforeCompile hook keeps no state of its own (the toon materials' hook only binds the SHARED uniforms).
const TWINS = new WeakMap(), TWIN_OF = new WeakMap();
export function twinMaterial(m, kind) {
  let byKind = TWINS.get(m); if (!byKind) TWINS.set(m, byKind = {});
  if (byKind[kind]) return byKind[kind];
  const t = m.clone(); t.onBeforeCompile = m.onBeforeCompile; t.customProgramCacheKey = m.customProgramCacheKey;
  TWIN_OF.set(t, m);
  return (byKind[kind] = t);
}
/** The material a twin was made from (null for one that is not a twin): tests put it back to compare the two. */
export const twinBase = (t) => TWIN_OF.get(t) ?? null;

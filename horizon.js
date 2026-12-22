// Tidewright: the sky above the sea. One gradient shared by the sky dome and by the water's reflection, so the two
// meet at the horizon without a line.
//   SKY_GLSL        GLSL chunk: uniforms + `vec3 twSky(vec3 dir)` (dir = unit view direction, y up). Colour at the horizon is
//                   uHzCol, which is also the haze colour of the water and of scene.fog; overhead it is uZenCol; around the
//                   sun (or moon) the glow colour uGlowCol spreads, strongest low down at the sun's azimuth.
//   createSkyDome(scene, shared?) -> { mesh, uniforms, clouds }   (shared: { hz, zen, glow, glowK, disc, discK, sun } uniform objects)
//   clouds: { mesh, uniforms } painted cumulus on a second pass of the same sphere (see createClouds below)
// The dome is one small sphere that follows the camera's rotation only, drawn first, no depth: nothing allocates per frame.
import * as THREE from 'three';
import { islands as regionIslands, look as regionLook, isHome, onWorldChange } from './region.js';
import { FAR_AIR } from './oneworld.js';   // Phase 11 (2.5): the current region's islands and look

// The air between the camera and everything far off (one set of uniform objects, read by the sky dome, the water and every toon
// material, so they all haze to the very same colour):
//   hz     horizon colour (also scene.fog's colour)      zen    colour overhead              glow, glowK   the glow round the sun or moon
//   bandK  the lighter band just above the horizon       near, far   where the haze starts and where it is full (m from the camera)
//   p      (thickness, scale height m, most an object is hazed, where the sea is gone m or 0): sky.js sets the first three from the time,
//          weather and the washed air after rain (and the last to 0), world.js extendView the last (seaGone, LOW_LAND below; its fraction carries the lens)
// Flat array uniforms. three sends an array uniform whose value is already a Float32Array as it is; for an array of vectors it
// copies every element into a flat array again each time a material that uses it is bound (hundreds of times a frame for the
// shared lamp, island air and underwater fog arrays). So those uniforms hold the Float32Array as `value`, and `vec[i]` is a
// Vector4, Vector3 or Color standing for element i: it keeps its own numbers (reads give back exactly what was written) and
// writes every change through to its place in the array, rounded to float32 there just as three's copy rounded it. The bytes
// sent are the same; only the copy is gone. Write through `vec`, never `value[i]`.
//   flatUniform([new FlatVector4(...), ...]) -> { value: Float32Array, vec: [...] }
export class FlatVector4 extends THREE.Vector4 {
  get x() { return this._x; } set x(v) { this._x = v; if (this._f !== undefined) this._f[this._o] = v; }
  get y() { return this._y; } set y(v) { this._y = v; if (this._f !== undefined) this._f[this._o + 1] = v; }
  get z() { return this._z; } set z(v) { this._z = v; if (this._f !== undefined) this._f[this._o + 2] = v; }
  get w() { return this._w; } set w(v) { this._w = v; if (this._f !== undefined) this._f[this._o + 3] = v; }
}
export class FlatVector3 extends THREE.Vector3 {
  get x() { return this._x; } set x(v) { this._x = v; if (this._f !== undefined) this._f[this._o] = v; }
  get y() { return this._y; } set y(v) { this._y = v; if (this._f !== undefined) this._f[this._o + 1] = v; }
  get z() { return this._z; } set z(v) { this._z = v; if (this._f !== undefined) this._f[this._o + 2] = v; }
}
export class FlatColor extends THREE.Color {
  get r() { return this._r; } set r(v) { this._r = v; if (this._f !== undefined) this._f[this._o] = v; }
  get g() { return this._g; } set g(v) { this._g = v; if (this._f !== undefined) this._f[this._o + 1] = v; }
  get b() { return this._b; } set b(v) { this._b = v; if (this._f !== undefined) this._f[this._o + 2] = v; }
}
export function flatUniform(vec) {
  const size = vec[0].isVector4 ? 4 : 3, f = new Float32Array(vec.length * size);
  vec.forEach((v, i) => { v._o = i * size; v._f = f; v.toArray(f, i * size); });
  return { value: f, vec };
}

export const HAZE = {
  hz: { value: new THREE.Color('#8cc8dc') }, zen: { value: new THREE.Color('#4a9cc8') }, glow: { value: new THREE.Color('#fff1d6') },
  glowK: { value: 0.2 }, bandK: { value: 0.2 }, near: { value: 1e5 }, far: { value: 2e5 }, p: { value: new THREE.Vector4(1, 150, 0.9, 0) },
};

// Each island's own air, as it shows from afar (Phase 8, shores): one table.
//   tint    the haze over that island is multiplied by this colour, so each far silhouette has a hue of its own
//   mist    0..1: mist lying low over the island (most at the water, thinning with `height`, its scale height in m)
// Nothing of it shows within ISLE_AIR_RANGE[0] m; it is full from ISLE_AIR_RANGE[1] m. reach: how far out from the island's
// centre it holds, in island radii (atlas r), fading over the outer part.
export const ISLE_AIR = {
  home:      { tint: '#ffffff', mist: 0.00, height: 10 },
  atoll:     { tint: '#fffaec', mist: 0.16, height: 6 },    // Palm Ring: bright salt haze off the reef
  volcano:   { tint: '#e2dae4', mist: 0.20, height: 55 },   // Emberpeak: a thin volcanic haze on the slopes; a darker, faintly violet cone
  mangrove:  { tint: '#edf6e2', mist: 0.36, height: 7 },    // Tangle Isles: damp air lying in the channels
  cliffs:    { tint: '#fffaf0', mist: 0.18, height: 18 },   // Gullhaven: spray at the foot of the chalk
  cays:      { tint: '#fffbe8', mist: 0.14, height: 5 },    // Lantern Cays: bright and clear
  kelprock:  { tint: '#e2ebf2', mist: 0.38, height: 14 },   // Stillwater Rock: a cold fog bank
  whalebone: { tint: '#dde4ea', mist: 0.42, height: 22 },   // Whalebone: grey sea fog
};
export const ISLE_AIR_RANGE = [300, 1600], ISLE_AIR_REACH = 1.5;
const ISLANDS = regionIslands();   // (the home atlas at load)
{
  const isle = ISLANDS.slice(0, 8).map((I) => new FlatVector4(I.x, I.z, I.r * ISLE_AIR_REACH, (ISLE_AIR[I.id] || ISLE_AIR.home).mist));
  const tint = ISLANDS.slice(0, 8).map((I) => { const A = ISLE_AIR[I.id] || ISLE_AIR.home, c = new THREE.Color(A.tint); return new FlatVector4(c.r, c.g, c.b, A.height); });
  while (isle.length < 8) { isle.push(new FlatVector4(0, 0, 0, 0)); tint.push(new FlatVector4(1, 1, 1, 10)); }
  HAZE.isle = flatUniform(isle); HAZE.isleTint = flatUniform(tint);   // vec4 uIsleAir[8], uIsleTint[8] (flat: see flatUniform)
}
// Another region (2.5): its first 8 islands, with the air of its look.haze (by island id, the ISLE_AIR shape; plain air where it
// names none); the rest of the slots empty. At home the table is ISLE_AIR, as at load. The vectors are rewritten in place.
const _ac = new THREE.Color();
onWorldChange(() => {
  const L = regionIslands().slice(0, 8), table = isHome() ? ISLE_AIR : ((regionLook() && regionLook().haze) || {}), plain = ISLE_AIR.home;
  for (let i = 0; i < 8; i++) {
    const I = L[i], A = I ? table[I.id] || plain : null;
    if (!I) { HAZE.isle.vec[i].set(0, 0, 0, 0); HAZE.isleTint.vec[i].set(1, 1, 1, 10); continue; }
    HAZE.isle.vec[i].set(I.x, I.z, I.r * ISLE_AIR_REACH, A.mist); _ac.set(A.tint); HAZE.isleTint.vec[i].set(_ac.r, _ac.g, _ac.b, A.height);
  }
});
// More than eight islands (the one connected sea has twelve): the eight whose shores are nearest (x, z). world.js asks twice a second.
const AIR_OF = (I) => ISLE_AIR[I.id] || FAR_AIR[I.id] || ISLE_AIR.home;
export function nearestAir(x, z) {
  const IL = regionIslands(); if (IL.length <= 8) return;
  const L = IL.map((I) => ({ I, d: Math.hypot(I.x - x, I.z - z) - I.r })).sort((a, b) => a.d - b.d);
  for (let i = 0; i < 8; i++) {
    const I = L[i].I, A = AIR_OF(I), k = 1 - ssAir(L[8].d - 600, L[8].d, L[i].d);   // (the last to be let in comes in softly)
    HAZE.isle.vec[i].set(I.x, I.z, I.r * ISLE_AIR_REACH, A.mist * k); _ac.set(A.tint).lerp(_aw, 1 - k); HAZE.isleTint.vec[i].set(_ac.r, _ac.g, _ac.b, A.height);
  }
}
const _aw = new THREE.Color(1, 1, 1);
/** The same in JS (tests): { r, g, b, a } for a thing at (x, y, z), dist m from the eye. */
export function isleAir(x, y, z, dist) {
  const o = { r: 1, g: 1, b: 1, a: 0 }, far = ssAir(ISLE_AIR_RANGE[0], ISLE_AIR_RANGE[1], dist);
  if (far <= 0) return o;
  for (let i = 0; i < 8; i++) {
    const A = HAZE.isle.vec[i], T = HAZE.isleTint.vec[i], q = Math.hypot(x - A.x, z - A.y); if (q >= A.z) continue;
    const w = (1 - ssAir(0.55, 1, q / A.z)) * far;
    o.r += (T.x - o.r) * w; o.g += (T.y - o.g) * w; o.b += (T.z - o.b) * w; o.a = Math.max(o.a, A.w * w * Math.exp(-Math.max(y, 0) / T.w));
  }
  return o;
}
function ssAir(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

export const SKY_GLSL = /* glsl */`
  uniform vec3 uHzCol, uZenCol, uGlowCol, uSkySun;
  uniform float uGlowK, uBandK;
  vec3 twSky(vec3 d) {
    float el = max(d.y, 0.0);
    float k = 1.0 - exp(-el * 3.8);                                     // fast rise out of the haze, slow towards the zenith
    vec3 c = mix(uHzCol, uZenCol, pow(k, 1.15));
    float sd = max(dot(d, uSkySun), 0.0);
    float az = max(dot(normalize(d.xz + 1e-5), normalize(uSkySun.xz + 1e-5)), 0.0);
    float low = exp(-el * 4.5);                                          // hugs the horizon
    float g = pow(sd, 4.0) * 0.30 + pow(sd, 20.0) * 0.42 + pow(sd, 160.0) * 0.5 + az * az * az * low * 0.50;
    c = mix(c, uGlowCol, clamp(g * uGlowK, 0.0, 0.92));
    // in-scattering: the air away from the sun is a little cooler and bluer, hugging the horizon like the glow does
    c *= mix(vec3(1.0), vec3(0.95, 0.985, 1.045), (1.0 - az) * low * 0.7);
    // a lighter band of haze just above the horizon: the sea's haze reaches the horizon colour exactly, and the sky climbs
    // out of it through this soft glow, so the two part without a line (and still part at night)
    float band = exp(-el * 9.0);
    return c + uGlowCol * (band * uBandK * 0.35);
  }
  vec3 twHorizon(vec3 v) { return twSky(normalize(vec3(-v.x, 0.0, -v.z) + vec3(1e-4, 0.0, 0.0))); }   // the sky at the horizon, seen through the line of sight v (from the sea to the camera)
`;

// Haze as GLSL (needs SKY_GLSL). twHazeScale: how much air a straight line from height h0 to h1 crosses, per metre of its length
// (the air thins away exponentially with height, so it is thick low over the water and thin on a hill); twHazeCol: the colour
// of the air in the direction d, which is the sky at the horizon that way (warmer and brighter towards the sun, cooler away,
// moonlit at night): far land that melts into it meets the sky behind it with no edge.
// How low land comes out of the sea mist from afar (Phase 14, I-06). Where the sea at a far island's foot has itself gone into the
// haze, that foot melts too (twFootMelt below). The melt used to climb 12% of the range as soon as the sea was gone, so an island
// a few metres high went from 40% of its colour at 2 km to 8% at 2.5 km and 2% at 3 km, while the plain distance haze still
// leaves it 20% and 12%: the melt, not the air, wiped out Palm Ring and its like. That tall soft foot is there for an island that
// would stand a long way above the last water you can see, a cut-out over a pale band. How far that is on the screen is known: the sea
// goes at uHazeP.w m (seaGone below; world.js extendView sets it each frame), and between that line and the island's foot lie
// eye * (1 / w - 1 / dist) radians. Within a few rows of the screen the foot stands on the sea as well as it does nearer in, and
// the melt stays low; past that, far out and in thick weather it is the tall melt as before.
//   on     false: uHazeP.w is left 0 and the melt is exactly as before
//   from   m: nothing changes nearer than from[0]; all of it from from[1]
//   ramp   m: the tall melt comes back in between these with distance (faint by 4 km, as before at the end)
//   gap    rad: ... and as the pale band under the foot grows between these (0.00096 is a row of a 720-row screen at the helm)
//   lens   1 / tan(half the field of view) of the game's own 38 degree lens, which gap is made for. A longer one (photo mode) shows
//          the same band over more rows, so gap shrinks with it and stays the same number of rows; a wider one changes nothing.
//          The share of gap (0..1) travels in the fraction of uHazeP.w: whole metres + share / 2 (seaGone packs it, twFootMelt and farHaze unpack it)
//   thick  ... and as the air thickens (uHazeP.z, the most a thing is hazed: 0.88 on a dry day, 0.95 in rain, 0.985 in fog)
export const LOW_LAND = { on: true, from: [1100, 1600], ramp: [2600, 5000], gap: [0.0055, 0.0095], lens: 2.9042, thick: [0.885, 0.94] };
/** Where the sea is all but gone in the haze (m; about an eighth of its colour left), for HAZE.p.w: 0 with LOW_LAND off.
 *  zoom: the camera's 1 / tan(half its field of view), projectionMatrix.elements[5] (0: not known, the game's own lens). */
export function seaGone(near, far, density, zoom = 0) {
  if (!LOW_LAND.on) return 0;
  const share = zoom > LOW_LAND.lens ? LOW_LAND.lens / zoom : 1;
  return Math.max(1, Math.floor((near + 0.713 * (far - near)) / Math.max(density, 0.1))) + share / 2;
}
const gl2 = ([a, b]) => `${a.toFixed(4)}, ${b.toFixed(4)}`;

// MELT_GLSL: the part that needs no sky and no camera (landproxy.js draws the mirrored land with it too).
export const MELT_GLSL = /* glsl */`
  uniform vec4 uHazeP;
  float twHazeScale(float h0, float h1) {
    float H = uHazeP.y, a = max(h0, 0.0) / H, b = max(h1, 0.0) / H, d = b - a;
    float m = abs(d) < 0.002 ? exp(-0.5 * (a + b)) : (exp(-a) - exp(-b)) / d;
    return m * uHazeP.x;
  }
  // The horizon band: the sea within a few degrees below the horizon melts into the sky's horizon colour so the two meet
  // without a line. twHorizonBand(s) is how much of that melt applies at a sight line s = sin(angle below the horizon).
  float twHorizonBand(float s) { return 1.0 - smoothstep(0.003, 0.018, s); }
  // The band as the sea takes it at distance dist (Phase 8, shores). It used to be the same at every range, so with the eye
  // a few metres up the sea was almost pure haze from 1 km on and an island 2 km off had no water to stand in. Now it
  // comes in with range: a third of it out to 1.5 km, all of it from 4.5 km (by then the distance haze has taken the
  // sea anyway), so the water runs up to a far island's beach and still meets the sky without a line.
  float twSeaBand(float dist, float s) {
    return smoothstep(150.0, 900.0, dist) * twHorizonBand(s) * (0.35 + 0.65 * smoothstep(1500.0, 4500.0, dist));
  }
  // The same melt for a thing standing in that sea (land, a sail): dist along sight line s (sin of the angle below the
  // horizon, negative above). At sea level it is exactly what the water at its foot gets (twSeaBand along the line to
  // that foot), so far land never stands on the sea as a cut-out; above the water it thins away with the height above
  // the SEA (e-folding 1.5 m close by, 13 m at 2 km: about five screen rows), so the foot of a far island
  // fades softly into the sea mist. (It used to hang on the eye's own level: everything within a degree of the horizon
  // was wiped out, which cut every far island off along a straight line and hid its beach.)
  // Where the sea at the island's foot has itself gone into the haze (seaFog: the distance haze of the water there, which
  // the caller knows; with the band, 85% gone and more) there is no water left for the island to stand in: there the foot
  // melts right away and the land comes out of the mist slowly, over many rows (e-folding 12% of the range), so a faint
  // far silhouette has no bottom edge at all.
  // (LOW_LAND above: in clear air the far foot's melt stays low out to about 3 km)
  float twFootMelt(float dist, float y, float eye, float seaFog) {      // y, eye: heights above the sea
    float sea = twSeaBand(dist, max(eye, 0.3) / max(dist, 1.0)) * 0.97;
    float gone = smoothstep(0.85, 0.98, 1.0 - (1.0 - seaFog) * (1.0 - sea)) * smoothstep(900.0, 2200.0, dist), tall = gone;
    if (gone > 0.0 && uHazeP.w > 0.0) tall *= 1.0 - smoothstep(${gl2(LOW_LAND.from)}, dist) * (1.0 - smoothstep(${gl2(LOW_LAND.ramp)}, dist))
      * (1.0 - smoothstep(${gl2(LOW_LAND.gap)}, max(eye, 0.3) * (1.0 / floor(uHazeP.w) - 1.0 / dist) / max(2.0 * fract(uHazeP.w), 0.01))) * (1.0 - smoothstep(${gl2(LOW_LAND.thick)}, uHazeP.z));
    return mix(sea, 1.0, gone) * exp(-max(y, 0.0) / (1.5 + dist * (0.006 + 0.12 * tall)));
  }
`;
export const HAZE_GLSL = /* glsl */`${MELT_GLSL}
  float twFarHaze(float dist, float s, float seaFog) { return twFootMelt(dist, cameraPosition.y - s * dist, cameraPosition.y, seaFog); }
  float twFarHaze(float dist, float s) { return twFarHaze(dist, s, 0.0); }
  // The air of the island a far thing stands on (ISLE_AIR above): rgb multiplies the haze colour there, a is its low mist.
  uniform vec4 uIsleAir[8];    // x, z, reach (m), mist
  uniform vec4 uIsleTint[8];   // tint, the mist's scale height (m)
  vec4 twIsleAir(vec3 p, float dist) {
    vec4 o = vec4(1.0, 1.0, 1.0, 0.0);
    float far = smoothstep(${ISLE_AIR_RANGE[0].toFixed(1)}, ${ISLE_AIR_RANGE[1].toFixed(1)}, dist);
    if (far <= 0.0) return o;
    for (int i = 0; i < 8; i++) {
      vec4 A = uIsleAir[i]; vec2 d = p.xz - A.xy; float q = dot(d, d);
      if (q >= A.z * A.z) continue;
      float w = (1.0 - smoothstep(0.55, 1.0, sqrt(q) / A.z)) * far;
      o.rgb = mix(o.rgb, uIsleTint[i].rgb, w);
      o.a = max(o.a, A.w * w * exp(-max(p.y, 0.0) / uIsleTint[i].a));
    }
    return o;
  }
  vec3 twHazeCol(vec3 d) { return twSky(normalize(vec3(d.x, clamp(d.y, 0.0, 0.1), d.z) + vec3(1e-5, 0.0, 0.0))); }
`;

// The same numbers in JS, for tests (tests/shore/far-shore.mjs): keep them in step with twHorizonBand, twSeaBand and twFarHaze above.
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The sea's horizon melt 0..1 at distance dist (m) along a sight line s (sin of the angle below the horizon). */
export function seaBand(dist, s) { return ss(150, 900, dist) * (1 - ss(0.003, 0.018, s)) * (0.35 + 0.65 * ss(1500, 4500, dist)); }
/** The melt a thing y m above the sea takes, dist m off, seen from camY m above the sea; seaFog: the distance haze of the sea at its foot
 *  (0..1). Reads the air (thickest haze z, seaGone w) from HAZE.p, as the shader does. */
export function farHaze(dist, y, camY, seaFog = 0) {
  const sea = seaBand(dist, Math.max(camY, 0.3) / Math.max(dist, 1)) * 0.97, gone = ss(0.85, 0.98, 1 - (1 - seaFog) * (1 - sea)) * ss(900, 2200, dist), L = LOW_LAND, P = HAZE.p.value;
  const tall = P.w > 0 ? gone * (1 - ss(...L.from, dist) * (1 - ss(...L.ramp, dist)) * (1 - ss(...L.gap, Math.max(camY, 0.3) * (1 / Math.floor(P.w) - 1 / dist) / Math.max(2 * (P.w % 1), 0.01))) * (1 - ss(...L.thick, P.z))) : gone;
  return (sea + (1 - sea) * gone) * Math.exp(-Math.max(y, 0) / (1.5 + dist * (0.006 + 0.12 * tall)));
}

// The cloud deck as GLSL, shared by the cloud pass below and by the water (ocean.js), which mirrors the same clouds along
// its reflected ray. Needs uSkySun, uHzCol, uGlowCol and uGlowK from the includer (SKY_GLSL has them).
export const CLOUD_GLSL = /* glsl */`
  uniform sampler2D uCloudTex; uniform vec2 uCloudOff; uniform float uCloudCov, uCloudK; uniform vec3 uCloudLit, uCloudShade;
  float twCloudBody(vec2 p) {                                         // the big shapes (and the light tap)
    float b = texture2D(uCloudTex, p * 0.05 + uCloudOff).r;
    float d = texture2D(uCloudTex, p * 0.19 + uCloudOff * 1.7).g;
    return (b - 0.5) * 1.9 + 0.5 + (d - 0.5) * 0.36;
  }
  vec2 twCloudUv(vec3 d) {
    vec2 p = d.xz / (d.y + 0.16);                                     // a curved deck: clouds crowd and flatten towards the horizon, not too thin
    p.x += p.y * 0.25;                                                // skew the field so no row of the noise lattice lines up with the view
    return p;
  }
  // Colour and cover along the direction d: n is the density at p (twCloudBody plus the caller's fine detail, nFine),
  // w the half width of the painted edge.
  vec4 twCloudCol(vec3 d, vec2 p, float n, float nFine, float w) {
    float th = 1.0 - uCloudCov;
    float a = smoothstep(th - w, th + w, n);                          // opaque inside: the sun's disc never shows through
    float fade = smoothstep(0.03, 0.1, d.y);                          // thinned into the haze a few degrees above the horizon
    a *= fade * uCloudK;
    if (a < 0.003) return vec4(0.0);
    vec2 sdir = normalize(uSkySun.xz + 1e-4);
    float n2 = twCloudBody(p + sdir * 0.7) + nFine;                   // denser towards the sun = this side is in shade
    float lit = clamp(0.7 + (n - n2) * 3.0 - (n - th) * 0.9, 0.0, 1.0);
    lit = mix(lit, smoothstep(0.4, 0.6, lit), 0.6);                   // soft toon bands
    vec3 c = mix(uCloudShade, uCloudLit, lit);
    float sd = max(dot(d, uSkySun), 0.0);
    c += uGlowCol * (pow(sd, 6.0) * (1.0 - a * 0.6) * uGlowK * 0.9);  // silver lining round the sun, strongest on thin edges
    c = mix(c, uHzCol, (1.0 - fade) * 0.6 + 0.3 * exp(-d.y * 9.0));   // aerial haze low down
    return vec4(c, a);
  }
  // The deck as the water mirrors it: the big shapes, soft-edged (the ripples break the picture up anyway).
  vec4 twCloudRefl(vec3 d) {
    if (d.y < 0.03 || uCloudK < 0.004) return vec4(0.0);
    vec2 p = twCloudUv(d);
    return twCloudCol(d, p, twCloudBody(p), 0.0, 0.13);
  }
`;
/** The cloud deck's uniforms (sky.js drives them). ocean.js keeps one set in LOOK.cloud so the water and the sky share it. */
export function cloudUniforms() {
  return { uCloudTex: { value: null }, uCloudOff: { value: new THREE.Vector2() }, uCloudCov: { value: 0.4 }, uCloudK: { value: 1 },
    uCloudLit: { value: new THREE.Color('#ffffff') }, uCloudShade: { value: new THREE.Color('#a9c4dc') } };
}

export function createSkyDome(scene, shared = {}) {
  // `shared` may hold the water's own uniform objects (ocean.look): the dome and the sea then read the very same values.
  const u = {
    uHzCol: shared.hz || { value: new THREE.Color('#8cc8dc') }, uZenCol: shared.zen || { value: new THREE.Color('#4a9cc8') },
    uGlowCol: shared.glow || { value: new THREE.Color('#fff1d6') }, uSkySun: shared.sun || { value: new THREE.Vector3(0, 1, 0) },
    uGlowK: shared.glowK || { value: 0.2 }, uBandK: shared.bandK || { value: 0.2 }, uDiscCol: shared.disc || { value: new THREE.Color('#fff1d6') }, uDiscK: shared.discK || { value: 0 }, uSunHdr: { value: 1.6 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false,
    vertexShader: /* glsl */`varying vec3 vDir;
      void main() { vDir = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww; }`,
    fragmentShader: /* glsl */`${SKY_GLSL}
      uniform vec3 uDiscCol; uniform float uDiscK, uSunHdr; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = twSky(d);
        float sd = dot(d, uSkySun);
        float disc = smoothstep(0.99935, 0.99965, sd) * uDiscK;       // a soft stylised disc, about 2 degrees across
        c = mix(c, uDiscCol, disc);
        c += uDiscCol * (disc * disc * uSunHdr);                      // above 1 in the core: only the sun feeds the bloom (post.js); clipped as before without it
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -101; mesh.name = 'tw-sky-dome'; scene.add(mesh);
  const clouds = createClouds(scene, mesh.geometry, u, shared.cloud);
  return { mesh, uniforms: u, clouds };
}

// ───────────────────────── Clouds ─────────────────────────
// Painted cumulus on the dome: a tiling noise texture (made once) projected onto a flat cloud deck, two scales for body and
// detail, lit with one extra tap towards the sun so the sunward edges catch the light and the far sides fall into the
// shade colour (two soft toon bands). They thin out into the haze before the horizon, so the sea and sky still meet as
// horizon.js draws them. Drawn just after the dome and before the stars and the moon (renderOrder -100.5, no depth): the
// night sky (stars.js) is drawn over them unchanged, which is why the night cover is kept light.
// One draw call, three texture taps a pixel. sky.js sets the colours, cover and drift (uCloud* uniforms).
function cloudTexture() {
  const N = 256, G = 16, data = new Uint8Array(N * N * 4);
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const lat = (g) => { const a = new Float32Array(g * g); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
  const oct = [[G, 0.5, lat(G)], [G * 2, 0.25, lat(G * 2)], [G * 4, 0.14, lat(G * 4)], [G * 8, 0.07, lat(G * 8)], [G * 16, 0.04, lat(G * 16)]];
  const sm = (t) => t * t * (3 - 2 * t);
  const val = (x, y, g, a) => {   // tiling value noise, x, y in 0..1
    const fx = x * g, fy = y * g, ix = Math.floor(fx), iy = Math.floor(fy), tx = sm(fx - ix), ty = sm(fy - iy);
    const i0 = ix % g, i1 = (ix + 1) % g, j0 = iy % g, j1 = (iy + 1) % g;
    const a0 = a[j0 * g + i0] + (a[j0 * g + i1] - a[j0 * g + i0]) * tx, a1 = a[j1 * g + i0] + (a[j1 * g + i1] - a[j1 * g + i0]) * tx;
    return a0 + (a1 - a0) * ty;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let r = 0, g2 = 0;
    for (let o = 0; o < oct.length; o++) {
      const [g, w, a] = oct[o];
      r += val(x / N, y / N, g, a) * w;
      g2 += val(((x + 97) % N) / N, ((y + 53) % N) / N, g, a) * (o < 2 ? w * 0.6 : w * 1.5);   // a second, busier field for the detail
    }
    const i = (y * N + x) * 4;
    data[i] = Math.min(255, r * 255); data[i + 1] = Math.min(255, g2 * 255); data[i + 2] = 0; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

function createClouds(scene, geo, sky, shared = null) {
  const u = {
    ...(shared || cloudUniforms()),
    uHzCol: sky.uHzCol, uGlowCol: sky.uGlowCol, uSkySun: sky.uSkySun, uGlowK: sky.uGlowK,
  };
  u.uCloudTex.value = cloudTexture();
  const mat = new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, transparent: false,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */`varying vec3 vDir;
      void main() { vDir = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww; }`,
    fragmentShader: /* glsl */`uniform float uGlowK; uniform vec3 uHzCol, uGlowCol, uSkySun; varying vec3 vDir;
      ${CLOUD_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        if (d.y < 0.03 || uCloudK < 0.004) discard;
        vec2 p = twCloudUv(d);
        // crisp billows on the edges. Overhead the deck is close and the big shapes are stretched over the whole view, so a
        // finer layer joins in there (the texture's mipmaps melt it away towards the horizon, where it would only shimmer).
        float fine = (texture2D(uCloudTex, p * 0.7 + uCloudOff * 2.3).g - 0.5) * 0.12
          + (texture2D(uCloudTex, p * 2.3 + uCloudOff * 4.1).r - 0.5) * 0.07;
        float n = twCloudBody(p) + fine;
        float w = clamp(fwidth(n) * 1.2, 0.004, 0.06);                 // painted edge: crisp, but never aliased
        vec4 c = twCloudCol(d, p, n, fine, w);
        if (c.a < 0.003) discard;
        gl_FragColor = c;
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = -100.5; mesh.name = 'tw-clouds'; scene.add(mesh);
  return { mesh, uniforms: u };
}

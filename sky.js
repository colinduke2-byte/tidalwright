// Tidewright: day and night. One day = 20 real minutes (state.hour()).
// createSky({ scene, renderer, camera, sun, hemi, ocean, world, state, boat?, player? }) -> { update(dt, focus), ... }
// Drives the key light (the sun by day, the moon at night), the hemisphere light, background, distance fog,
// the water and underwater colours, the lanterns (hut, dock end, boat stern), the campfire glow, a diver's lamp
// and bioluminescence. Everything is uniforms and light values: nothing recompiles while time passes.
import { cutAir } from './hullcut.js';   // nothing of the sea inside a hull
import { SEA } from './sealevel.js';   // the tide: SEA.y, the level of the sea now
import * as THREE from 'three';
import { SHARED, FLAMELIGHT, LAMP_COUNT, makeToonMaterial } from './shared.js';
import { createSkyDome, HAZE } from './horizon.js';
import { SHADE, WET } from './wet.js';
import { onShift, shiftXZ, shiftArray, shiftObjects } from './origin.js';   // Phase 11: the moving origin (places here are local metres)
import { atHome } from './regiongate.js';   // Phase 11 (2.2): the Key's lanterns light only the home sea
import { NOW } from './oneworld.js';   // how much of the cold north's climate rules here (coldLight below)

const { clamp, lerp } = THREE.MathUtils;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

export const SUNRISE = 5.5, SUNSET = 20.0;           // hours
const ARC_C = Math.cos(0.913), ARC_S = Math.sin(0.913);   // turns the arcs so midday matches the original sun azimuth
const MOON_UP = 20.3, MOON_DOWN = 5.35;               // the key light swaps between sun and moon at these hours (when it is dim)

// ───────────────────────── Hand-tuned palette per time of day ─────────────────────────
// Colours: bg (background and fog), hemiSky, hemiGround, key (sun or moon colour), shallow, mid, deep (water surface),
// foam, glint, sky (reflected at grazing angles), uwShallow, uwDeep (underwater tint), caustic, zenith (the sky overhead; bg is the
// sky and the haze at the horizon), glow (the glow round the sun or moon).
// Numbers: hemiI, keyI, skyK, causticK, clarity (underwater visibility), sail (sail self-light), lamp (lanterns 0..1),
// bio (bioluminescence 0..1), stars (reflected stars 0..1), fogNear (m beyond the focus), fogRange (m), glowK (sun glow 0..1),
// discK (sun disc 0..1), bandK (the lighter haze band just above the horizon 0..1).
// Grade (post.js, the filmic pass): gLift (added to the shadows), gGain (multiplies the highlights), gSat (saturation),
// gCon (contrast round mid grey), gExp (exposure), gBloom (bloom strength), gVig (vignette 0..1).
// Clouds (horizon.js createClouds): cLit (sunward side), cShade (the far side), cCov (fair-weather cover 0..1).
const DAY = {
  gLift: '#020408', gGain: '#fffcf6', gSat: 1.08, gCon: 1.05, gExp: 1, gBloom: 0.3, gVig: 0.1,
  cLit: '#ffffff', cShade: '#bccfe4', cCov: 0.42,
  bg: '#8cc8dc', hemiSky: '#bfe6ff', hemiGround: '#2a6f86', key: '#fff1d6', shallow: '#38c9c0', mid: '#1b8fb2', deep: '#0d3550',
  foam: '#f4fbff', glint: '#f4fbff', sky: '#bfe6ff', uwShallow: '#34bce0', uwDeep: '#062c66', caustic: '#e2fcff',
  hemiI: 1.1, keyI: 2.2, skyK: 0, causticK: 1, clarity: 1, sail: 0.62, lamp: 0, bio: 0, stars: 0, fogNear: 90, fogRange: 700,
  zenith: '#3f8ccc', glow: '#fff1d6', glowK: 0.22, discK: 1, bandK: 0.12, hazeK: 1.0,
};
const MORNING = { ...DAY,
  gLift: '#03040a', gGain: '#fffaf0', gSat: 1.08, gCon: 1.04, gBloom: 0.34,
  cLit: '#fff6ec', cShade: '#bcc6de',
  bg: '#a9d3e4', hemiSky: '#d8ecff', hemiGround: '#2f6a86', key: '#ffe6c4', shallow: '#3cc5c0', mid: '#1e88b0', deep: '#10375a',
  foam: '#fbfaf4', glint: '#fff3dc', sky: '#ffe2c6', hemiI: 1.02, keyI: 1.9, skyK: 0.06, causticK: 0.9, sail: 0.6,
  fogNear: 80, fogRange: 650,
  zenith: '#5a9cd2', glow: '#ffe2c0', glowK: 0.4, discK: 1, bandK: 0.15, hazeK: 1.12,
};
const PREDAWN = {
  gLift: '#04030e', gGain: '#f6f2ff', gSat: 1.04, gCon: 1.04, gExp: 1, gBloom: 0.7, gVig: 0.16,
  cLit: '#9c88c4', cShade: '#34346a', cCov: 0.36,
  bg: '#3c3c72', hemiSky: '#7c7cbc', hemiGround: '#2a3860', key: '#b4bcff', shallow: '#2a6c8c', mid: '#1c4874', deep: '#0c1d42',
  foam: '#8e90c0', glint: '#d6d0ff', sky: '#8c7cc4', uwShallow: '#1a4a74', uwDeep: '#061438', caustic: '#7c8cbc',
  hemiI: 0.95, keyI: 0.55, skyK: 0.2, causticK: 0.3, clarity: 0.65, sail: 0.24, lamp: 0.9, bio: 0.7, stars: 0.5, fogNear: 30, fogRange: 420,
  zenith: '#121536', glow: '#a07cc8', glowK: 0.4, discK: 0, bandK: 0.4, hazeK: 1.05,
};
const DAWN = {
  gLift: '#080410', gGain: '#fff4ec', gSat: 1.1, gCon: 1.04, gExp: 1, gBloom: 0.6, gVig: 0.14,
  cLit: '#ffc8a8', cShade: '#8a7aa8', cCov: 0.42,
  bg: '#f0b2a4', hemiSky: '#ffc6b6', hemiGround: '#485a80', key: '#ffb27e', shallow: '#4cb4b8', mid: '#2c78a2', deep: '#1a305e',
  foam: '#ffeee6', glint: '#ffcc94', sky: '#ffb2a0', uwShallow: '#32a0c6', uwDeep: '#08264e', caustic: '#ffd8b8',
  hemiI: 1.05, keyI: 1.25, skyK: 0.1, causticK: 0.55, clarity: 0.85, sail: 0.46, lamp: 0.35, bio: 0.12, stars: 0.04, fogNear: 50, fogRange: 520,
  zenith: '#4c62a4', glow: '#ff9a6c', glowK: 0.85, discK: 1, bandK: 0.3, hazeK: 1.05,
};
const GOLDEN = { ...DAY,
  gLift: '#06040c', gGain: '#fff4e4', gSat: 1.1, gCon: 1.05, gBloom: 0.55, gVig: 0.12,
  cLit: '#ffe6bc', cShade: '#a2a2be',
  bg: '#efc896', hemiSky: '#ffdcae', hemiGround: '#2e6a7a', key: '#ffc88e', shallow: '#3ccab4', mid: '#1b80ac', deep: '#163c56',
  foam: '#fff4dc', glint: '#ffd486', sky: '#ffcc80', uwShallow: '#30b6d8', uwDeep: '#082e62', caustic: '#ffe8cc',
  hemiI: 1.0, keyI: 2.0, skyK: 0.06, sail: 0.6, fogNear: 70, fogRange: 600,
  zenith: '#4a88c0', glow: '#ffc068', glowK: 0.68, discK: 1, bandK: 0.2, hazeK: 0.95,
};
const SUNSET_P = {
  gLift: '#0a0414', gGain: '#fff4ec', gSat: 1.08, gCon: 1.05, gExp: 1, gBloom: 0.75, gVig: 0.15,
  cLit: '#ffc093', cShade: '#6a6294', cCov: 0.45,
  bg: '#c59ca0', hemiSky: '#b3a9cc', hemiGround: '#36506e', key: '#ff9a58', shallow: '#3a9aa8', mid: '#2a6890', deep: '#1a2c56',
  foam: '#ffe2d4', glint: '#ffa070', sky: '#d8a29c', uwShallow: '#2a88b0', uwDeep: '#0a2652', caustic: '#ffc8a0',
  hemiI: 0.9, keyI: 1.3, skyK: 0.12, causticK: 0.7, clarity: 0.9, sail: 0.46, lamp: 0.3, bio: 0.05, stars: 0, fogNear: 50, fogRange: 520,
  zenith: '#345a9e', glow: '#ff7f3e', glowK: 1, discK: 1, bandK: 0.24, hazeK: 0.9,
};
const DUSK = {
  gLift: '#050414', gGain: '#f6f2ff', gSat: 1.06, gCon: 1.05, gExp: 1, gBloom: 0.85, gVig: 0.18,
  cLit: '#d6a2ac', cShade: '#3c4070', cCov: 0.4,
  bg: '#566494', hemiSky: '#8796cc', hemiGround: '#2f3f60', key: '#d8a8a8', shallow: '#2c7898', mid: '#22487a', deep: '#0e1840',
  foam: '#a496c8', glint: '#ecb4e2', sky: '#7e88c4', uwShallow: '#1c4e7a', uwDeep: '#08163e', caustic: '#9a88c8',
  hemiI: 1.05, keyI: 0.45, skyK: 0.2, causticK: 0.35, clarity: 0.7, sail: 0.26, lamp: 0.9, bio: 0.6, stars: 0.3, fogNear: 30, fogRange: 420,
  zenith: '#182a5e', glow: '#ec8c80', glowK: 0.75, discK: 0, bandK: 0.3, hazeK: 0.9,
};
const NIGHT = {
  gLift: '#02040c', gGain: '#f0f4ff', gSat: 1.0, gCon: 1.06, gExp: 1, gBloom: 0.95, gVig: 0.2,
  cLit: '#5a6c98', cShade: '#1c2644', cCov: 0.2,
  bg: '#0e1d3c', hemiSky: '#6480c0', hemiGround: '#1a3450', key: '#a8c2ff', shallow: '#22607e', mid: '#143f66', deep: '#081c3a',
  foam: '#7088b4', glint: '#b8cdf2', sky: '#2e4880', uwShallow: '#0e3458', uwDeep: '#030a22', caustic: '#7090c0',
  hemiI: 0.76, keyI: 0.72, skyK: 0.16, causticK: 0.25, clarity: 0.4, sail: 0.2, lamp: 1, bio: 1, stars: 1, fogNear: 25, fogRange: 380,
  zenith: '#040a1e', glow: '#6c8cd6', glowK: 0.35, discK: 0, bandK: 0.55, hazeK: 0.95,
};
const SCHEDULE = [
  [0, NIGHT], [4.6, NIGHT], [5.2, PREDAWN], [5.85, DAWN], [7.2, MORNING], [9, DAY], [16.2, DAY], [18.2, GOLDEN],
  [19.45, SUNSET_P], [20.15, DUSK], [21.3, NIGHT], [24, NIGHT],
];
const COLOR_KEYS = ['bg', 'hemiSky', 'hemiGround', 'key', 'shallow', 'mid', 'deep', 'foam', 'glint', 'sky', 'uwShallow', 'uwDeep', 'caustic', 'zenith', 'glow', 'gLift', 'gGain', 'cLit', 'cShade'];
const NUM_KEYS = ['hemiI', 'keyI', 'skyK', 'causticK', 'clarity', 'sail', 'lamp', 'bio', 'stars', 'fogNear', 'fogRange', 'glowK', 'discK', 'bandK', 'gSat', 'gCon', 'gExp', 'gBloom', 'gVig', 'cCov', 'hazeK'];
const KEYS = SCHEDULE.map(([h, p]) => {
  const k = { h };
  for (const c of COLOR_KEYS) k[c] = new THREE.Color(p[c]);
  for (const n of NUM_KEYS) k[n] = p[n];
  return k;
});

/** Palette at an hour (0..24) into `out` (Colors are reused, nothing is allocated). */
export function paletteAt(hour, out) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = sstep(0, 1, (h - a.h) / Math.max(1e-6, b.h - a.h));
  for (const c of COLOR_KEYS) out[c].copy(a[c]).lerp(b[c], t);
  for (const n of NUM_KEYS) out[n] = lerp(a[n], b[n], t);
  return out;
}
export function newPalette() {
  const o = {};
  for (const c of COLOR_KEYS) o[c] = new THREE.Color();
  for (const n of NUM_KEYS) o[n] = 0;
  return o;
}

/** 0 by day, 1 at full night; smooth through dusk and dawn. */
export function nightAt(hour) {
  const h = ((hour % 24) + 24) % 24;
  return 1 - sstep(5.0, 6.4, h) * (1 - sstep(19.6, 21.0, h));
}

/** Key light direction (towards the light) for an hour: the sun from SUNRISE to MOON_UP, otherwise the moon. */
export function keyDirAt(hour, out) {
  const h = ((hour % 24) + 24) % 24;
  const moon = h >= MOON_UP || h < MOON_DOWN;
  let x, y, z;
  if (!moon) {
    // Sun: rises on one side, sets on the other, never lower than about 11° (low light leaves the seabed murky), about 57° high around 13:00 where it matches the old fixed sun
    // (the water's toon bands are tuned to that azimuth).
    const phi = Math.PI * clamp((h - SUNRISE) / (SUNSET - SUNRISE), -0.03, 1.03);
    x = Math.cos(phi); y = 0.2 + Math.max(0, Math.sin(phi)) * 0.7; z = 0.18 + Math.sin(phi) * 0.4;
  } else {
    // Moon: crosses the night sky, never lower than about 20° so moonlit shadows stay short and readable.
    const len = 24 - MOON_UP + MOON_DOWN, u = ((h - MOON_UP + 24) % 24) / len, phi = Math.PI * u;
    x = Math.cos(phi) * 0.85; y = 0.38 + 0.52 * Math.sin(phi); z = 0.12 + 0.3 * Math.sin(phi);
  }
  return out.set(x * ARC_C + z * ARC_S, y, -x * ARC_S + z * ARC_C).normalize();
}

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.75)');
  gr.addColorStop(0.45, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Lamp slots in SHARED.lampPos / lampCol.
const SLOT = { boat: 0, hut: 1, dock: 2, fire: 3, diver: 4, ship: 5 };   // slot 5 is shared: the anchored ship's light (below) takes it
// only when it is free, as boatlooks.js and shipyard.js do
const LANTERN = new THREE.Color('#ffcf98'), WARM = new THREE.Color('#ffb45e'), FIRE = new THREE.Color('#ff8a3a'), COOL = new THREE.Color('#d6ecff');
const GLASS_OFF = new THREE.Color('#5a4a32'), GLASS_ON = new THREE.Color('#ffd98a');

// Weather (weather.js, through sky.setWeather): overcast greys and darkens the palette, fog and rain pull the haze in,
// a lightning flash lights the sky for an instant. With everything at 0 the palette is untouched.
const WX_SKY = ['bg', 'hemiSky', 'sky', 'zenith'], WX_WATER = ['shallow', 'mid', 'deep'], WX_SEA = ['shallow', 'mid', 'deep', 'uwShallow', 'uwDeep', 'hemiGround'];
const WX_FLASH = new THREE.Color('#dfe8ff'), WX_COOL = new THREE.Color('#eef2f8'), WX_FOGLIFT = new THREE.Color('#0c0e12');
function overcast(c, grey, dark) {
  const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
  c.r += (l * 0.93 - c.r) * grey; c.g += (l * 0.98 - c.g) * grey; c.b += (l * 1.07 - c.b) * grey;
  c.multiplyScalar(1 - dark);
}
// A slow day-to-day change of the air, 0.8 (cold, dry and very clear) to 1.2 (hazy): a fixed hash of the day number.
const airMass = (day) => { const x = Math.sin(day * 12.9898 + 4.1414) * 43758.5453; return 0.8 + 0.4 * (x - Math.floor(x)); };
// The cold north's own light (the one connected sea: k is how much of its climate rules where you are, oneworld.js): a paler, greyer
// sky with a steel zenith, a whiter sun, slate in the light off the sea, and dusks that go rose and violet rather than orange. At 0
// (home and the coral chain) nothing here runs.
function cool(c, k, r, g, b) { const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; c.r += (l * r - c.r) * k; c.g += (l * g - c.g) * k; c.b += (l * b - c.b) * k; }
export function coldLight(P, k) {
  const low = Math.min(1, Math.max(0, (P.key.r - P.key.b) / Math.max(P.key.r, 1e-3) - 0.4) * 2.2) * k;   // how low and golden the sun is
  cool(P.bg, 0.5 * k, 0.98, 1.0, 1.06); cool(P.zenith, 0.4 * k, 0.88, 1.0, 1.2); cool(P.sky, 0.45 * k, 0.94, 1.0, 1.1);
  cool(P.hemiSky, 0.5 * k, 0.95, 1.0, 1.1); cool(P.hemiGround, 0.6 * k, 0.88, 1.0, 1.16); cool(P.key, (0.62 - 0.3 * low) * k, 0.99, 1.0 + 0.16 * low, 1.03 - 0.12 * low);
  cool(P.glow, 0.4 * k, 1.05, 0.98, 1.0); cool(P.cLit, 0.4 * k, 0.99, 1.0, 1.03); cool(P.cShade, 0.4 * k, 0.94, 1.0, 1.08); for (const c of [P.uwShallow, P.uwDeep]) { c.r *= 1 - 0.2 * k; c.g *= 1 - 0.2 * k; c.b *= 1 + 0.36 * k; }   // (a slate teal under water, not a bottle green)
  // under the high walls a low sun leaves most of what you see to the sky alone: more of it then, and cool, so the rock stays slate and not brown
  cool(P.hemiSky, 0.55 * low, 0.8, 1.03, 1.16); cool(P.hemiGround, 0.6 * low, 0.84, 1.0, 1.16);
  P.hemiI *= (1 + 0.24 * k) * (1 + 0.9 * low); P.gGain.lerp(WX_COOL, 0.35 * k); P.gSat *= 1 - 0.05 * k;
}
// Under a closed sky nothing is violet: the dusk's and dawn's own rose and lilac, greyed, turned the storm sea (and the haze over it) purple.
// Green is brought up to slate where the colour is cool, to a warm grey where it is warm, at the same brightness. Day and night hardly move.
const WX_SLATE = ['bg', 'sky', 'zenith', 'hemiSky', 'hemiGround', 'shallow', 'mid', 'deep', 'foam', 'glint', 'glow', 'key', 'cLit', 'cShade', 'gLift', 'gGain'];
function slate(c, k) {
  const t = c.b > c.r ? (c.r + c.b) / 2 : c.b + 0.35 * (c.r - c.b); if (c.g >= t) return;
  const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; c.g += (t - c.g) * k; c.multiplyScalar(l / Math.max(1e-6, c.r * 0.3 + c.g * 0.59 + c.b * 0.11));
}
export function applyWeather(P, W) {
  const c = W.cloud, f = W.fog, r = W.rain;
  if (c > 0) {
    for (const k of WX_SKY) overcast(P[k], 0.85 * c, 0.4 * c);
    for (const k of WX_SEA) overcast(P[k], 0.62 * c, 0.36 * c);
    for (const k of WX_WATER) cool(P[k], 0.8 * sstep(0.12, 0.55, c), 0.62, 1.05, 0.98);   // the sea itself goes slate green, not plain grey
    overcast(P.key, 0.7 * c, 0); overcast(P.foam, 0.4 * c, 0.14 * c); overcast(P.glint, 0.6 * c, 0.3 * c); overcast(P.caustic, 0.5 * c, 0);
    P.keyI *= 1 - 0.72 * c; P.hemiI *= 1 - 0.22 * c; P.causticK *= 1 - 0.8 * c; P.clarity *= 1 - 0.3 * c;
    P.sail *= 1 - 0.3 * c; P.stars *= 1 - c; P.skyK = lerp(P.skyK, Math.max(P.skyK, 0.3), c);
    P.lamp = Math.max(P.lamp, 0.5 * sstep(0.6, 1, c));
    P.glowK *= 1 - 0.75 * c; P.discK *= 1 - c; P.bandK *= 1 - 0.4 * c; overcast(P.glow, 0.6 * c, 0);
    // grade: an overcast day is cooler and softer, with less bloom; storm cloud closes in at the edges
    P.gGain.lerp(WX_COOL, 0.6 * c); P.gSat *= 1 - 0.1 * c; P.gBloom *= 1 - 0.55 * c; P.gVig += 0.08 * c;
    // clouds: the cover closes to a heavy grey deck, lit only on its tops
    P.cCov = lerp(P.cCov, 1.08, sstep(0.05, 0.9, c)); P.cLit.lerp(P.bg, 0.8 * c).multiplyScalar(1 + 0.08 * c); overcast(P.cShade, 0.75 * c, 0.62 * c);   // (bg is already overcast here)
  }
  if (c > 0.12) { const k = 0.9 * sstep(0.12, 0.55, c); for (const n of WX_SLATE) slate(P[n], k); }
  if (f > 0 || r > 0) {
    const l = P.bg.r * 0.3 + P.bg.g * 0.59 + P.bg.b * 0.11, m = 0.55 * f, v = Math.min(1, l * 1.12 + 0.05);   // fog is a paler, flatter grey
    P.bg.r += (v - P.bg.r) * m; P.bg.g += (v * 1.02 - P.bg.g) * m; P.bg.b += (v * 1.05 - P.bg.b) * m;
    const k = Math.max(f, 0.8 * r);
    P.zenith.lerp(P.bg, 0.62 * f); P.glowK *= 1 - 0.55 * f; P.discK *= 1 - 0.8 * f; P.bandK *= 1 - 0.5 * f;
    P.fogNear = lerp(P.fogNear, 4, k); P.fogRange = lerp(P.fogRange, lerp(230, 75, f), k);
    // grade: fog lifts the blacks and flattens contrast a little; rain cools it
    P.gLift.lerp(WX_FOGLIFT, 0.7 * f); P.gCon = lerp(P.gCon, 0.98, f); P.gSat *= 1 - 0.12 * f - 0.06 * r; P.gVig *= 1 - 0.4 * f;
    P.gGain.lerp(WX_COOL, 0.3 * r);
  }
  // The sun's light itself: scattered by fog, and by a closed deck or rain in part, it comes from the whole sky and no longer from one
  // side. So the key fades (and the hard shadows with it) and a share of it returns as sky light. Inside a storm (cloud near 1) it is as it was.
  const soft = Math.max(0.8 * f, Math.max(0.68 * sstep(0.28, 0.58, c), 0.4 * r) * (1 - sstep(0.62, 0.9, c)));
  if (soft > 0) { const lost = P.keyI * soft; P.keyI -= lost; P.hemiI += 0.78 * lost; }
  if (W.flash > 0) { P.bg.lerp(WX_FLASH, 0.55 * W.flash); P.hemiI += 1.6 * W.flash; P.hemiSky.lerp(WX_FLASH, 0.6 * W.flash); P.zenith.lerp(WX_FLASH, 0.5 * W.flash); P.foam.lerp(WX_FLASH, 0.3 * W.flash);
    P.shallow.lerp(WX_FLASH, 0.3 * W.flash); P.mid.lerp(WX_FLASH, 0.3 * W.flash); P.deep.lerp(WX_FLASH, 0.22 * W.flash); }
}

export function createSky({ scene, renderer, camera, sun, hemi, ocean, world, state, boat = null, player = null }) {
  const P = newPalette();
  const wx = { cloud: 0, rain: 0, fog: 0, flash: 0 };
  let wetMem = 0;                                      // how recently it rained, 0..1 (fades over a few game hours): the air is washed clear after rain
  const look = ocean?.look, ou = ocean?.uniforms;
  scene.fog = new THREE.Fog(DAY.bg, 200, 900);        // created once: materials compile with fog from the first frame
  if (!(scene.background instanceof THREE.Color)) scene.background = new THREE.Color(DAY.bg);
  const glowTex = glowTexture();
  const group = new THREE.Group(); group.name = 'tw-sky'; scene.add(group);
  // The sky dome (horizon.js): one gradient from the horizon colour (scene.fog, the water's haze) up to the zenith, with the
  // sun's glow and disc. It shares its uniforms with the water so the sea mirrors exactly this sky. Underwater (dive.js draws
  // its own backdrop) it is hidden.
  const dome = createSkyDome(scene, look ? { hz: look.fogCol, zen: look.zenith, glow: look.glowCol, glowK: look.glowK, disc: look.discCol, discK: look.discK, bandK: look.bandK, sun: SHARED.sunDir, cloud: look.cloud } : {});
  const cu = dome.clouds.uniforms;
  dome.mesh.onBeforeRender = () => {   // after events and the eruption have tinted the haze: the zenith follows the same shift
    if (!look) return;
    const z = look.zenith.value, f = look.fogCol.value;
    z.r = Math.max(0, P.zenith.r + f.r - P.bg.r); z.g = Math.max(0, P.zenith.g + f.g - P.bg.g); z.b = Math.max(0, P.zenith.b + f.b - P.bg.b);
  };

  // ---- lanterns on land: hut porch and the end of the dock
  const lanternMats = [];
  const mDark = makeToonMaterial({ color: '#3b3631', key: 'tw-lantern' });
  const capGeo = new THREE.CylinderGeometry(0.04, 0.2, 0.14, 6), baseGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.06, 6);
  const glassGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.36, 6);
  function makeLantern(x, y, z) {
    const g = new THREE.Group(); g.position.set(x, y, z);
    const glass = new THREE.MeshBasicMaterial({ color: GLASS_OFF.clone() }); lanternMats.push(glass);
    const cap = new THREE.Mesh(capGeo, mDark); cap.position.y = 0.46; cap.castShadow = true;
    const base = new THREE.Mesh(baseGeo, mDark); base.position.y = 0.03; base.castShadow = true;
    const gl = new THREE.Mesh(glassGeo, glass); gl.position.y = 0.21;
    g.add(cap, base, gl); group.add(g); keyProps.push(g);
    return new THREE.Vector3(x, y + 0.22, z);
  }
  // The lantern halos below (hut, dock, fire, your boat) were never on screen: the line that added them to the scene had
  // slipped into a comment. They stay off (HALOS) until they have been looked at by night; the anchored ship's has its own.
  const HALOS = false;
  const sprites = [];
  function makeGlow(size, color, show = HALOS) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    s.scale.setScalar(size); s.renderOrder = 5;   // always visible (opacity 0 by day) so it never compiles mid-game
    if (show) { group.add(s); sprites.push(s); }
    return s;
  }

  const gnd = (x, z) => (world?.groundAt ? world.groundAt(x, z) : 0);
  const lamps = {};   // name -> { pos: Vector3, glow: Sprite, size }
  const keyProps = [];   // the Key's lanterns and lit windows: hidden away from home
  if (world?.hut && world?.dock) {
    // Same layout maths as world.js addHut: the hut faces the dock root; floor 1.5 m above the highest ground around it.
    const hx = world.hut.x, hz = world.hut.z, ry = Math.atan2(world.dock.x - hx, world.dock.zroot - hz);
    const fl = Math.max(gnd(hx, hz), gnd(hx + 2, hz), gnd(hx - 2, hz), gnd(hx, hz + 2), gnd(hx, hz - 2)) + 1.5;
    const R = (lx, lz) => [hx + lx * Math.cos(ry) + lz * Math.sin(ry), hz - lx * Math.sin(ry) + lz * Math.cos(ry)];
    const [px, pz] = R(1.4, 3.0);                                  // on top of the right porch post
    lamps.hut = { pos: makeLantern(px, fl + 1.05, pz), glow: makeGlow(2.4, WARM), reach: 9, col: WARM, k: 1.5 };
    // Warm windows (thin glowing panes just outside the two side windows).
    const winMat = new THREE.MeshBasicMaterial({ color: GLASS_OFF.clone() }); lanternMats.push(winMat);
    const winGeo = new THREE.PlaneGeometry(0.78, 0.66).rotateY(Math.PI / 2);
    for (const sx of [-1.84, 1.84]) {
      const [wx, wz] = R(sx, 0); const w = new THREE.Mesh(winGeo, winMat);
      w.position.set(wx, fl + 1.4, wz); w.rotation.y = ry; w.material.side = THREE.DoubleSide; group.add(w); keyProps.push(w);
    }
    // Dock end: on the outer end post (world.js addDock: x0 + 2.35, zend - 0.1, top at deck top + 0.84).
    const deckY = world.dockDeck?.y ?? world.dock.y + 0.06;
    lamps.dock = { pos: makeLantern(world.dock.x + 2.35, deckY + 0.84, world.dock.zend - 0.1), glow: makeGlow(2.4, WARM), reach: 8.5, col: WARM, k: 1.5 };
  }
  if (world?.fire) {
    const fy = gnd(world.fire.x, world.fire.z);
    lamps.fire = { pos: new THREE.Vector3(world.fire.x, fy + 0.9, world.fire.z), glow: makeGlow(4.2, FIRE), reach: 11, col: FIRE, k: 1.7 };
  }
  const boatGlow = boat?.lantern ? makeGlow(1.9, WARM) : null;
  const boatPos = new THREE.Vector3();
  // the ship left at anchor while you row her boat (shipsboat.js writes SHARED.anchorLamp: where her lantern is, how lit):
  // her own halo and a pool of light on the water and her deck, in the shared slot 5 while nobody else has it
  const shipGlow = makeGlow(2.2, WARM, false); group.add(shipGlow);   // (not in sprites: its opacity follows her lantern, not the sky's lamp level)
  let shipMine = false;

  // ---- bioluminescent sparks around a swimmer or diver (a small fixed pool of points)
  const SPARKS = 48;
  const spPos = new Float32Array(SPARKS * 3), spLife = new Float32Array(SPARKS), spAttr = new THREE.BufferAttribute(spLife, 1);
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3)); spGeo.setAttribute('aLife', spAttr);
  const spMat = new THREE.ShaderMaterial({
    uniforms: { uCol: look ? look.bioCol : { value: new THREE.Color('#5cffd8') }, uK: { value: 0 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`attribute float aLife; varying float vL; uniform float uK;
      void main() { vL = aLife; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = aLife > 0.0 ? min((4.0 + 7.0 * aLife) * uK * 60.0 / -mv.z, 20.0) : 0.0; }   // capped: the dive camera is close (and a wading swimmer's sparks are near the helm camera: no big glowing balls)`,
    fragmentShader: /* glsl */`uniform vec3 uCol; uniform float uK; varying float vL;
      void main() { float d = length(gl_PointCoord - 0.5); if (vL <= 0.0 || d > 0.5) discard;
        float k = 1.0 - d * 2.0; gl_FragColor = vec4(uCol * 1.1, k * k * vL * uK);   // a small bright point with a short soft falloff
        #include <colorspace_fragment>
      }`,
  });
  cutAir(spMat, '(modelMatrix * vec4(position, 1.0)).xyz');
  const sparks = new THREE.Points(spGeo, spMat); sparks.frustumCulled = false; sparks.renderOrder = 6; group.add(sparks);
  let spNext = 0, spDebt = 0, seed = 987;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const lastFocus = new THREE.Vector3(), diverPos = new THREE.Vector3();
  let firstFrame = true, focusSpeed = 0;
  // The origin moved (origin.js, Phase 11): the last focus (or the focus speed would see a 4 km jump and spray sparks), the
  // sparks, the glows and the shared lamp slots (a holder rewrites its own each frame), the bioluminescence points. The Key's
  // own lamps (hut, dock, fire) stay: they belong to the home sea, which the region gate handles.
  const offShift = onShift((dx, dz) => {
    SHADE.value.x += dx; SHADE.value.y += dz;
    shiftXZ(dx, dz, lastFocus, diverPos, boatPos);
    shiftArray(spPos, dx, dz); spGeo.attributes.position.needsUpdate = true;
    shiftObjects(dx, dz, boatGlow, shipGlow);
    for (const p of SHARED.lampPos.vec) if (p.w > 0) { p.x -= dx; p.z -= dz; }
    if (look) for (const b of look.bioPts.value) { b.x -= dx; b.y -= dz; }
  }, 'sky');

  function setLamp(slot, pos, reach, col, k) {
    if (SHARED.lampHold && SHARED.lampHold[slot]) return;   // a module that has taken the slot (activities-view.js: a beach fire)
    const p = SHARED.lampPos.vec[slot], c = SHARED.lampCol.vec[slot];
    if (k <= 0.001) { p.w = 0; c.set(0, 0, 0); return; }
    p.set(pos.x, pos.y, pos.z, reach); c.set(col.r * k, col.g * k, col.b * k);
  }

  const sky = {
    offShift,
    moonLit: 1,   // 0..1 lit fraction of the moon (stars.js), dims the night glow round a thin moon
    hour: 0, night: 0, isNight: false, lamp: 0, palette: P,
    weather: wx,
    /** Weather look: cloud 0..1 (overcast), rain 0..1, fog 0..1, flash 0..1 (lightning). Fields are optional. */
    setWeather(o) { for (const k in wx) if (Number.isFinite(o[k])) wx[k] = clamp(o[k], 0, 1); },
    update(dt, focus) {
      const hour = state ? state.hour() : 13;
      const t = SHARED.time.value;
      sky.hour = hour;
      paletteAt(hour, P);
      if (NOW.w.north > 0 && atHome()) coldLight(P, NOW.w.north);
      if (wx.cloud > 0 || wx.fog > 0 || wx.rain > 0 || wx.flash > 0) applyWeather(P, wx);
      const night = nightAt(hour);
      sky.night = night; sky.isNight = state?.isNight ? state.isNight() : night > 0.5; sky.lamp = P.lamp;
      SHARED.night.value = night;
      SHARED.lamp.value = P.lamp; WET.k.value.w = SHARED.indoors?.value > 0.5 ? 0 : sstep(0.2, 0.8, P.lamp);

      // Key light: direction follows the sun or moon (a full moon lights the night, a thin one hardly); it fades to almost nothing where the two swap.
      keyDirAt(hour, SHARED.sunDir.value);
      const h = ((hour % 24) + 24) % 24;
      const swap = Math.min(sstep(0, 0.3, Math.abs(h - MOON_UP)), sstep(0, 0.3, Math.abs(h - MOON_DOWN)));
      if (sun) { sun.color.copy(P.key); sun.intensity = P.keyI * (0.06 + 0.94 * swap) * lerp(1, 0.75 + 0.5 * sky.moonLit, night); }
      if (hemi) { hemi.color.copy(P.hemiSky); hemi.groundColor.copy(P.hemiGround); hemi.intensity = P.hemiI; }
      SHARED.seaKey.value = Math.min(1.1, (lum(P.key) * P.keyI * (0.06 + 0.94 * swap) * Math.max(0.1, SHARED.sunDir.value.y) + lum(P.hemiSky) * P.hemiI) / 2.55);   // how brightly the sea bed is lit (ocean.js: the dive view and the reefs' dark)

      // Background and fog: the haze starts just beyond the focus, wherever the camera is.
      if (scene.background?.isColor) scene.background.copy(P.bg);
      dome.mesh.visible = !camera || camera.position.y > SEA.y - 0.5;
      // Clouds: colours and cover from the palette, fading out in fog; they drift with the wind.
      dome.clouds.mesh.visible = dome.mesh.visible;
      cu.uCloudLit.value.copy(P.cLit); cu.uCloudShade.value.copy(P.cShade); cu.uCloudCov.value = P.cCov; cu.uCloudNight.value = night; cu.uCloudK.value = 1 - 0.92 * wx.fog;
      if (wx.flash > 0) { cu.uCloudLit.value.lerp(WX_FLASH, 0.7 * wx.flash); cu.uCloudShade.value.lerp(WX_FLASH, 0.4 * wx.flash); }
      { const w = ocean?.wind, sp = (w ? 2 + w.speed : 6) * 0.00004 * dt, dir = w ? w.dir : 0.8;
const o = cu.uCloudOff.value;
        o.x = (o.x - Math.sin(dir) * sp) % 10; o.y = (o.y - Math.cos(dir) * sp * 2) % 10; o.z = (o.z + sp * 0.35) % 10; o.w = (o.w + sp * 0.5) % 10;   // all wrap at 10: clouds.js reads them at multiples that are whole tiles there
        // their shade on the land (wet.js SHADE): with the wind at the clouds' height, by day, while there are gaps for the sun
        const sh = SHADE.value, v = (w ? 3 + 0.8 * w.speed : 8) * dt; sh.x -= Math.sin(dir) * v; sh.y -= Math.cos(dir) * v;
        sh.z = (1 - night) * (1 - sstep(0.25, 0.8, wx.cloud)) * (1 - wx.fog) * sstep(0.12, 0.5, SHARED.sunDir.value.y) * Math.min(1, P.cCov * 2.2); sh.w += ((player?.mode === 'walk' ? 1 : 0) - sh.w) * Math.min(1, dt / 3);
        const n = Math.floor((state?.g?.day || 1) + hour / 24 + 0.5), hi = (q) => { const v = Math.sin(q * 91.7) * 43758.5453; return sstep(0.25, 0.9, v - Math.floor(v)); };   // high thin streaks: some days, not others; they change over about midnight
        const k = sstep(0.35, 0.65, (hour / 24 + 0.5) % 1); cu.uCloudHigh.value = lerp(hi(n - 1), hi(n), k) * (1 - 0.7 * night); }
      const camDist = camera && focus ? camera.position.distanceTo(focus) : 100;
      scene.fog.color.copy(P.bg); scene.fog.near = camDist + P.fogNear; scene.fog.far = camDist + P.fogNear + P.fogRange;

      // The air (horizon.js HAZE, read by the sky, the water and the toon materials): how thick it is is the palette's own
      // (damp and thick at dawn and dusk, clearest at noon), times a slow change from day to day (some days are clear and dry,
      // some hazy), thicker in rain and much thicker in fog, and washed clear for a while after rain has passed.
      { const r = wx.rain, f = wx.fog;
        if (r > wetMem) wetMem += (r - wetMem) * Math.min(1, dt / 5); else wetMem = Math.max(0, wetMem - dt / 240);
        const d0 = state?.g?.day ?? 0, k = sstep(20, 24, ((hour % 24) + 24) % 24), air = lerp(airMass(d0), airMass(d0 + 1), k);
        const dens = clamp(P.hazeK * air * (1 + 0.7 * r) * (1 + 1.2 * f) * (1 - 0.3 * wetMem * (1 - r)) * (1 + 0.12 * wx.cloud), 0.5, 3.2);
        // A rainbow: the sun out again behind you (under 42 degrees), and the rain that has just gone over still in the air ahead; it goes in a few minutes.
        const sy = SHARED.sunDir.value.y; cu.uBow.value = 0.95 * sstep(0.3, 0.75, wetMem) * (1 - sstep(0.12, 0.5, r)) * (1 - sstep(0.35, 0.8, wx.cloud)) * (1 - f) * (1 - sstep(0.52, 0.66, sy)) * (1 - sstep(0.05, 0.4, night));
        HAZE.p.value.set(dens, lerp(150, 70, f) * (1 + 0.4 * r), lerp(0.88 - 0.09 * Math.min(1, 2.5 * P.lamp), 0.985, Math.max(f, 0.7 * r)), 0); }

      // Water.
      if (ou) { ou.uShallow.value.copy(P.shallow); ou.uMid.value.copy(P.mid); ou.uDeep.value.copy(P.deep); }
      if (look) {
        look.foam.value.copy(P.foam); look.glint.value.copy(P.glint); look.skyCol.value.copy(P.sky); look.skyK.value = P.skyK;
        look.fogCol.value.copy(P.bg); look.fogNear.value = scene.fog.near; look.fogFar.value = scene.fog.far;
        look.zenith.value.copy(P.zenith); look.glowCol.value.copy(P.glow); look.bandK.value = P.bandK;
        // at night the glow sits round the moon: scale it by how much of the moon is lit (index.html copies stars.stats.moon.fraction into sky.moonLit)
        look.glowK.value = P.glowK * swap * (h >= MOON_UP || h < MOON_DOWN ? 0.2 + 0.8 * sky.moonLit : 1); look.discCol.value.copy(P.key);
        look.discK.value = P.discK * (h >= MOON_UP || h < MOON_DOWN ? 0 : swap);   // the sun's disc (the moon is drawn elsewhere)
        look.stars.value = P.stars; look.bio.value = P.bio; look.sailGlow.value = P.sail;
        if (look.keyK) look.keyK.value = swap;   // the water's glitter path fades out while sun and moon swap
        look.spray.copy(P.foam).lerp(look.bioCol.value, P.bio * 0.35).multiplyScalar(1 - 0.45 * P.bio);   // a faint teal tint at night, not a glowing ball
      }
      SHARED.waterShallow.value.copy(P.uwShallow); SHARED.waterDeep.value.copy(P.uwDeep);
      SHARED.caustic.value.copy(P.caustic).multiplyScalar(P.causticK);
      SHARED.clarity.value = P.clarity;

      // Lanterns: glass glows, a halo sprite, and a fake light pool (SHARED lamps) on everything nearby.
      const L = P.lamp, flick = 0.92 + 0.05 * Math.sin(t * 9.1) + 0.03 * Math.sin(t * 23.7);
      const keyOn = atHome(), KL = keyOn ? L : 0;   // the Key's lamps (hut, dock, fire): dark and hidden away from home
      if (keyProps.length && keyProps[0].visible !== keyOn) for (const o of keyProps) o.visible = keyOn;
      for (const m of lanternMats) m.color.copy(GLASS_OFF).lerp(GLASS_ON, L);
      for (const s of sprites) s.material.opacity = L * 0.85;
      if (lamps.hut) setLamp(SLOT.hut, lamps.hut.pos, lamps.hut.reach, FLAMELIGHT, lamps.hut.k * KL * flick), lamps.hut.glow.position.copy(lamps.hut.pos);
      if (lamps.dock) setLamp(SLOT.dock, lamps.dock.pos, lamps.dock.reach, FLAMELIGHT, lamps.dock.k * KL * flick), lamps.dock.glow.position.copy(lamps.dock.pos);
      if (lamps.fire) {
        const ff = 0.8 + 0.12 * Math.sin(t * 13) + 0.08 * Math.sin(t * 7.3 + 1.0);
        setLamp(SLOT.fire, lamps.fire.pos, lamps.fire.reach, FLAMELIGHT, lamps.fire.k * KL * ff);
        lamps.fire.glow.position.copy(lamps.fire.pos); lamps.fire.glow.material.opacity = KL * 0.7 * ff;
      }
      if (boat?.lantern) {
        boat.lantern.anchor.getWorldPosition(boatPos);
        boat.lantern.glass.color.copy(GLASS_OFF).lerp(GLASS_ON, L);
        setLamp(SLOT.boat, boatPos, 6.5, LANTERN, 1.35 * L * flick);   // (paler than the lamps ashore: a deep orange light turned every wooden deck red)
        boatGlow.position.copy(boatPos);
      }
      {
        const A = SHARED.anchorLamp, k = A && A.k > 0.01 ? A.k : 0, P5 = SHARED.lampPos.vec[SLOT.ship];
        shipGlow.material.opacity = k * 0.85;
        if (k) shipGlow.position.copy(A.pos);
        const free = !(SHARED.lampHold && SHARED.lampHold[SLOT.ship]) && (shipMine || P5.w === 0);
        if (k && free) { setLamp(SLOT.ship, A.pos, 8, LANTERN, 1.35 * k * flick); shipMine = true; }
        else if (shipMine && !free) shipMine = false;   // (someone else took it)
        else if (shipMine) { setLamp(SLOT.ship, boatPos, 0, WARM, 0); shipMine = false; }
      }

      // Diver's lamp: underwater at night, a soft cool pool around the diver.
      const under = player ? (player.mode === 'dive' || player.underwater) : false;
      const dk = (under ? 1 : 0) * L * SHARED.diveMix.value;
      if (dk > 0.01 && player) {
        diverPos.copy(player.position); diverPos.y += 2.4;
        setLamp(SLOT.diver, diverPos, 9.5, COOL, 0.85 * dk);
      } else setLamp(SLOT.diver, diverPos, 0, COOL, 0);

      // Bioluminescence: the boat stirs the sea up with speed; a swimmer or diver too.
      if (look) {
        const B = look.bioPts.value;
        if (boat) B[0].set(boat.position.x, boat.position.z, 5.5, P.bio > 0 ? sstep(0.4, 2.6, Math.abs(boat.speed)) : 0);
        else B[0].w = 0;
        const swimmer = player && (player.mode === 'swim' || player.mode === 'dive');
        const v = swimmer && player.velocity ? Math.hypot(player.velocity.x, player.velocity.z) : 0;
        if (swimmer && player.mode === 'swim') B[1].set(player.position.x, player.position.z, 2.6, P.bio > 0 ? 0.35 + 0.65 * sstep(0.2, 2.0, v) : 0);
        else B[1].w = 0;
      }
      // Sparks drift off a moving swimmer or diver.
      if (focus) {
        if (firstFrame) { lastFocus.copy(focus); firstFrame = false; }
        focusSpeed += ((dt > 0 ? lastFocus.distanceTo(focus) / dt : 0) - focusSpeed) * Math.min(1, dt * 4);
        lastFocus.copy(focus);
      }
      const swimming = player && (player.mode === 'swim' || player.mode === 'dive');
      spMat.uniforms.uK.value = P.bio;
      if (swimming && P.bio > 0.02) {
        spDebt += dt * (4 + 26 * sstep(0.3, 2.5, focusSpeed)) * P.bio;
        const pp = player.position, top = player.mode === 'swim';
        while (spDebt >= 1) {
          spDebt -= 1;
          const i = spNext; spNext = (spNext + 1) % SPARKS;
          const a = rnd() * Math.PI * 2, r = 0.3 + rnd() * 1.1;
          spPos[i * 3] = pp.x + Math.cos(a) * r; spPos[i * 3 + 1] = (top ? -0.05 - rnd() * 0.4 : pp.y + (rnd() - 0.5) * 1.2); spPos[i * 3 + 2] = pp.z + Math.sin(a) * r;
          spLife[i] = 1;
        }
      }
      let alive = false;
      for (let i = 0; i < SPARKS; i++) if (spLife[i] > 0) { spLife[i] = Math.max(0, spLife[i] - dt * 0.8); spPos[i * 3 + 1] += dt * 0.15; alive = true; }
      if (alive) { spGeo.attributes.position.needsUpdate = true; spAttr.needsUpdate = true; }

    },
  };
  sky.update(0, null);
  return sky;
}

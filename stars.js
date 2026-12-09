// Tidewright: the night sky. Real stars (2,871 of them, from a real catalogue), the Milky Way, the constellations
// (off until asked), a moon with its phase, and the four bright planets (Venus, Mars, Jupiter, Saturn) wandering along
// the ecliptic.
//
//   const stars = createStars({ scene, camera, sky, state });
//   stars.update(dt, t, { hour, day, night, cloud, fog, viewW, viewH });   // once a frame, after sky.update (viewW/H: the drawing buffer in pixels)
//   stars.setConstellations(true);                                // faint lines, for a journal or sextant page
//
// Star data: stars-data.js (HYG database v4.1, CC BY-SA 4.0: credit "Star data from the HYG database"; the lines are
// from d3-celestial, BSD-3). The sky is the real one for LATITUDE_DEG north, J2000 positions, turning with the
// sidereal day, so Polaris stands due north (game north is -z, east is +x, as in compass.js and map.js) at the height of the latitude.
//
// How it is drawn: five draw calls at most, all in the opaque pass with renderOrder -100..-97: just after the sky dome (horizon.js, -101), before everything else (so the sea, the land and
// the boat paint over them) and depth test and write off. Everything sits on a dome that follows the camera, so there is no
// parallax. The stars are point sprites with a soft Gaussian profile (no hard pixels), tinted by B-V colour, sized and
// dimmed by magnitude, twinkling gently low down, extinguished near the horizon, brought in by dusk (bright ones first) and
// hidden by cloud and fog (faint ones first). The planets are four more points drawn with the stars' own material (one
// extra draw call), so day, cloud, fog and the horizon hide them exactly as they hide a star of the same brightness; they
// do not twinkle. No allocation per frame.
import * as THREE from 'three';
import { STARS, STAR_COUNT, NAMED, LINES } from './stars-data.js';
import { keyDirAt } from './sky.js';

export const LATITUDE_DEG = 20;                 // the game world sits at 20 degrees north (tropical)
export const SYNODIC_MONTH = 29.530588;         // days between new moons
export const MOON_AGE_AT_START = 7.5;           // days since new moon at midnight starting day 1 (first quarter on the first evening)
const MOON_UP = 20.3, MOON_DOWN = 5.35;         // hours the moon is the key light: keep equal to MOON_UP / MOON_DOWN in sky.js
const MOON_DIAMETER_DEG = 3.8;                  // the real moon is 0.52 degrees: drawn about seven times larger so the phase reads
const YEAR_DAYS = 365.2422;
const SUN_LONGITUDE_AT_START = 252;             // ecliptic longitude of the sun on game day 1 (early December)
const OBLIQUITY = THREE.MathUtils.degToRad(23.4393);
const NGP = { ra: 192.85948, dec: 27.12825 }, GC = { ra: 266.40499, dec: -28.93617 };   // galactic pole and centre, J2000

export const CONSTELLATION_NAMES = {
  And: 'Andromeda', Ant: 'Antlia', Aps: 'Apus', Aqr: 'Aquarius', Aql: 'Aquila', Ara: 'Ara', Ari: 'Aries', Aur: 'Auriga', Boo: 'Bootes', Cae: 'Caelum',
  Cam: 'Camelopardalis', Cnc: 'Cancer', CVn: 'Canes Venatici', CMa: 'Canis Major', CMi: 'Canis Minor', Cap: 'Capricornus', Car: 'Carina', Cas: 'Cassiopeia',
  Cen: 'Centaurus', Cep: 'Cepheus', Cet: 'Cetus', Cha: 'Chamaeleon', Cir: 'Circinus', Col: 'Columba', Com: 'Coma Berenices', CrA: 'Corona Australis',
  CrB: 'Corona Borealis', Crv: 'Corvus', Crt: 'Crater', Cru: 'Crux (Southern Cross)', Cyg: 'Cygnus', Del: 'Delphinus', Dor: 'Dorado', Dra: 'Draco',
  Equ: 'Equuleus', Eri: 'Eridanus', For: 'Fornax', Gem: 'Gemini', Gru: 'Grus', Her: 'Hercules', Hor: 'Horologium', Hya: 'Hydra', Hyi: 'Hydrus', Ind: 'Indus',
  Lac: 'Lacerta', Leo: 'Leo', LMi: 'Leo Minor', Lep: 'Lepus', Lib: 'Libra', Lup: 'Lupus', Lyn: 'Lynx', Lyr: 'Lyra', Men: 'Mensa', Mic: 'Microscopium',
  Mon: 'Monoceros', Mus: 'Musca', Nor: 'Norma', Oct: 'Octans', Oph: 'Ophiuchus', Ori: 'Orion', Pav: 'Pavo', Peg: 'Pegasus', Per: 'Perseus', Phe: 'Phoenix',
  Pic: 'Pictor', Psc: 'Pisces', PsA: 'Piscis Austrinus', Pup: 'Puppis', Pyx: 'Pyxis', Ret: 'Reticulum', Sge: 'Sagitta', Sgr: 'Sagittarius', Sco: 'Scorpius',
  Scl: 'Sculptor', Sct: 'Scutum', Ser: 'Serpens', Sex: 'Sextans', Tau: 'Taurus', Tel: 'Telescopium', Tri: 'Triangulum', TrA: 'Triangulum Australe',
  Tuc: 'Tucana', UMa: 'Ursa Major', UMi: 'Ursa Minor (Little Bear, with Polaris)', Vel: 'Vela', Vir: 'Virgo', Vol: 'Volans', Vul: 'Vulpecula',
};

const D2R = Math.PI / 180, TAU = Math.PI * 2;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- the astronomy (pure functions, also used by the tests) -----------------------------------------------------------

/** Local sidereal time (radians) for a game hour (0..24) and day count (day 1 is the first day). The game clock is mean solar time, so this uses
 *  the mean sun (it moves one turn a year along the equator): the sky then turns at the true, constant sidereal rate of 360.9856 degrees a day. */
export function siderealAt(hour, day) {
  const meanSunRa = (SUN_LONGITUDE_AT_START + (day - 1 + hour / 24) * 360 / YEAR_DAYS) * D2R;
  return meanSunRa + (hour - 12) * 15 * D2R;                                                  // at noon the mean sun is on the meridian
}

/** Fills a Matrix3 with the rotation from equatorial (x to the equinox, z to the pole) to world (x east, y up, -z north). */
export function equatorialToWorld(theta, out = new THREE.Matrix3(), latDeg = LATITUDE_DEG) {
  const st = Math.sin(theta), ct = Math.cos(theta), sp = Math.sin(latDeg * D2R), cp = Math.cos(latDeg * D2R);
  // east = (-st, ct, 0); north = (-sp ct, -sp st, cp); up = (cp ct, cp st, sp); world = (east, up, -north)
  return out.set(-st, ct, 0,
                 cp * ct, cp * st, sp,
                 sp * ct, sp * st, -cp);
}

/** Moon age (days since new) at a game hour and day, and the lit fraction 0..1. */
export function moonPhaseAt(hour, day) {
  const age = (((MOON_AGE_AT_START + (day - 1) + hour / 24) % SYNODIC_MONTH) + SYNODIC_MONTH) % SYNODIC_MONTH;
  return { age, fraction: (1 - Math.cos(TAU * age / SYNODIC_MONTH)) / 2, waxing: age < SYNODIC_MONTH / 2 };
}

// ---- planets ----------------------------------------------------------------------------------------------------------
// Low-precision places from mean orbital elements (the JPL "approximate positions of the planets" table for 1800-2050,
// J2000 ecliptic: a [au], e, inclination, mean longitude, longitude of perihelion, longitude of the node [degrees], then
// the same six per Julian century). Good to a few arc minutes for the inner planets and about a tenth of a degree for
// Jupiter and Saturn: far finer than anyone can see here. Kepler's equation is solved for each planet and for the earth,
// the difference is the planet seen from the earth, and the ecliptic is tilted into the stars' own J2000 equatorial frame.
// The calendar: game day 1, 00:00 is 4 December 2026, 12:00 UT, when the real sun stands at ecliptic longitude 252
// degrees (SUN_LONGITUDE_AT_START), and one game day is one real day, so the planets keep step with the game's seasons
// and sidereal clock. On the first night Saturn is high at dusk, Jupiter and Mars rise together before midnight and
// Venus is the morning star.
export const PLANET_EPOCH_JD = 2461379.0;
const J2000_JD = 2451545.0;
const EARTH_EL = [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0.0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0.0];
// name, elements, absolute magnitude V(1,0), phase coefficients (magnitudes per degree, per degree^2, per degree^3), sRGB tint
const PLANET_DEFS = [
  { name: 'Venus', el: [0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255, 0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418],
    v0: -4.40, ph: [0.0009, 0.000239, -0.00000065], tint: [1.0, 0.99, 0.95] },      // brilliant white
  { name: 'Mars', el: [1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
    v0: -1.52, ph: [0.016, 0, 0], tint: [1.0, 0.66, 0.46] },                         // reddish
  { name: 'Jupiter', el: [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
    v0: -9.40, ph: [0.005, 0, 0], tint: [1.0, 0.94, 0.80] },                         // cream
  { name: 'Saturn', el: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
    v0: -8.88, ph: [0.044, 0, 0], tint: [1.0, 0.88, 0.64] },                         // pale gold (the rings' own light is left out: up to 0.9 magnitudes brighter when they are wide open)
];
export const PLANET_NAMES = PLANET_DEFS.map((P) => P.name);
const _he = [0, 0, 0], _hp = [0, 0, 0];
/** Heliocentric J2000 ecliptic position [au] from mean elements at T Julian centuries from J2000. */
function heliocentric(E, T, out) {
  const a = E[0] + E[6] * T, e = E[1] + E[7] * T, inc = (E[2] + E[8] * T) * D2R, L = E[3] + E[9] * T, peri = E[4] + E[10] * T, node = E[5] + E[11] * T;
  const Mn = ((((L - peri) % 360) + 540) % 360 - 180) * D2R, w = (peri - node) * D2R, O = node * D2R;
  let Ec = Mn + e * Math.sin(Mn);
  for (let k = 0; k < 6; k++) Ec -= (Ec - e * Math.sin(Ec) - Mn) / (1 - e * Math.cos(Ec));   // Kepler's equation (Newton; e < 0.1, so this is exact after 3 rounds)
  const xp = a * (Math.cos(Ec) - e), yp = a * Math.sqrt(1 - e * e) * Math.sin(Ec);
  const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), ci = Math.cos(inc), si = Math.sin(inc);
  out[0] = (cw * cO - sw * sO * ci) * xp + (-sw * cO - cw * sO * ci) * yp;
  out[1] = (cw * sO + sw * cO * ci) * xp + (-sw * sO + cw * cO * ci) * yp;
  out[2] = sw * si * xp + cw * si * yp;
  return out;
}
/** The four planets as seen from the earth at a game hour (0..24) and day (day 1 is the first day). Fills and returns `out`
 *  (an array of 4 records, made on the first call): name, lon and lat (ecliptic, degrees), ra and dec (J2000, degrees),
 *  eq (unit vector in the stars' equatorial frame), dist (au), mag (visual magnitude), elong (degrees from the sun along
 *  the ecliptic: positive = east of the sun, an evening star; negative = west, a morning star) and sunLon (the sun's
 *  ecliptic longitude, degrees). */
export function planetsAt(hour, day, out = []) {
  const T = (PLANET_EPOCH_JD + (day - 1) + hour / 24 - J2000_JD) / 36525;
  const E = heliocentric(EARTH_EL, T, _he), R = Math.hypot(E[0], E[1], E[2]);
  const sunLon = ((Math.atan2(-E[1], -E[0]) / D2R) + 360) % 360, ce = Math.cos(OBLIQUITY), se = Math.sin(OBLIQUITY);
  for (let i = 0; i < PLANET_DEFS.length; i++) {
    const P = PLANET_DEFS[i], H = heliocentric(P.el, T, _hp), o = out[i] || (out[i] = { name: P.name, eq: [0, 0, 0] });
    const x = H[0] - E[0], y = H[1] - E[1], z = H[2] - E[2], r = Math.hypot(H[0], H[1], H[2]), dist = Math.hypot(x, y, z);
    o.lon = ((Math.atan2(y, x) / D2R) + 360) % 360; o.lat = Math.asin(z / dist) / D2R; o.dist = dist; o.sunLon = sunLon;
    o.elong = ((o.lon - sunLon + 540) % 360) - 180;
    const ex = x / dist, ey = (y * ce - z * se) / dist, ez = (y * se + z * ce) / dist;       // ecliptic -> equatorial
    o.eq[0] = ex; o.eq[1] = ey; o.eq[2] = ez;
    o.ra = ((Math.atan2(ey, ex) / D2R) + 360) % 360; o.dec = Math.asin(ez) / D2R;
    const ph = Math.acos(Math.max(-1, Math.min(1, (r * r + dist * dist - R * R) / (2 * r * dist)))) / D2R;   // sun-planet-earth angle
    o.mag = P.v0 + 5 * Math.log10(r * dist) + ph * (P.ph[0] + ph * (P.ph[1] + ph * P.ph[2]));
  }
  return out;
}

// ---- colour ---------------------------------------------------------------------------------------------------------

/** B-V colour index -> linear RGB of a black body (Ballesteros temperature, then Tanner Helland's fit), partly desaturated. */
function bvToRgb(bv, out) {
  const b = Math.min(2.0, Math.max(-0.4, bv));
  const T = 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62)), t = T / 100;
  let r, g, bl;
  r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  bl = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const c = [r, g, bl].map((v) => Math.min(1, Math.max(0, v / 255)));
  const k = 0.62;                                           // eyes at night see little colour: keep a tint, not a rainbow
  const srgb = c.map((v) => 1 + (v - 1) * k);
  const lin = srgb.map((v) => Math.pow(v, 2.2));            // sRGB -> linear (the shader works in linear)
  const m = Math.max(lin[0], lin[1], lin[2]);
  return out.set(lin[0] / m, lin[1] / m, lin[2] / m);
}

// ---- Milky Way texture ----------------------------------------------------------------------------------------------
// A smooth band in galactic coordinates (u = galactic longitude, v = latitude -40..+40 degrees), baked once on the CPU
// (under 0.3 s once). It brightens toward the galactic centre (Sagittarius), has the Cygnus and Scutum star clouds, a dark rift
// and soft clumps from seamless 3D noise. The shader finds each pixel's galactic longitude and latitude from the real plane.
const MW_W = 1024, MW_H = 256, MW_BMAX = 40 * D2R;
function hash3(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  // the same sums as before, written without two closures per call (this runs 130 000 times a frame while the band bakes)
  const c000 = hash3(ix, iy, iz), c100 = hash3(ix + 1, iy, iz), c010 = hash3(ix, iy + 1, iz), c110 = hash3(ix + 1, iy + 1, iz);
  const c001 = hash3(ix, iy, iz + 1), c101 = hash3(ix + 1, iy, iz + 1), c011 = hash3(ix, iy + 1, iz + 1), c111 = hash3(ix + 1, iy + 1, iz + 1);
  return lerp3(lerp3(lerp3(c000, c100, ux), lerp3(c010, c110, ux), uy), lerp3(lerp3(c001, c101, ux), lerp3(c011, c111, ux), uy), uz);
}
function lerp3(a, b, t) { return a + (b - a) * t; }
function fbm(x, y, z) { return 0.5 * vnoise(x, y, z) + 0.25 * vnoise(x * 2.03, y * 2.03, z * 2.03) + 0.125 * vnoise(x * 4.01, y * 4.01, z * 4.01) + 0.0625 * vnoise(x * 8.07, y * 8.07, z * 8.07); }

/** The texture is baked a few rows per frame (about 1 ms each), so the load never hitches. bake(rows) returns true when done. */
function milkyWayBaker() {
  const data = new Uint8Array(MW_W * MW_H * 4), val = new Float32Array(MW_W * MW_H * 3);
  const g = (x, w) => Math.exp(-(x / w) * (x / w));
  const tex = new THREE.DataTexture(data, MW_W, MW_H, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.NoColorSpace;
  let row = 0, peak = 0, done = false;
  function bake(rows) {
    if (done) return true;
    const end = Math.min(MW_H, row + rows);
    for (let j = row; j < end; j++) {
      const b = ((j + 0.5) / MW_H - 0.5) * 2 * MW_BMAX;
      for (let i = 0; i < MW_W; i++) {
        const l = ((i + 0.5) / MW_W - 0.5) * TAU, cb = Math.cos(b);
        const x = Math.cos(l) * cb, y = Math.sin(l) * cb, z = Math.sin(b);
        const wS = 1 + 0.75 * g(l, 0.6);                                          // the bulge is thicker
        const core = g(b, 0.07 * wS) + 0.4 * g(b, 0.17 * wS) + 0.1 * g(b, 0.36);
        const lon = 0.2 + 0.85 * Math.pow(0.5 + 0.5 * Math.cos(l), 2.2) + 0.75 * g(l, 0.32) + 0.38 * g(l - 0.5, 0.2) + 0.3 * g(l - 1.4, 0.3) + 0.22 * g(l + 1.25, 0.3);
        const clump = 0.35 + 1.25 * fbm(x * 3.4 + 11, y * 3.4, z * 3.4), fine = 0.6 + 0.8 * fbm(x * 13 + 5, y * 13 + 2, z * 13 + 9);
        // The Great Rift: a dark lane just off the plane from Cygnus down to Sagittarius, broken by noise.
        const lane = g(b - 0.03 - 0.025 * Math.sin(l * 3.2), 0.05 + 0.03 * g(l, 0.6)) * sstep(-0.5, 0.0, l) * (1 - sstep(1.3, 1.9, l)) * (0.65 + 0.5 * fbm(x * 6 + 3, y * 6, z * 6 + 1));
        const dust = sstep(0.55, 0.78, fbm(x * 4.5 + 21, y * 4.5 + 4, z * 4.5)) * g(b, 0.2) * 0.45;
        let v = (core * lon * clump * fine) * (1 - 0.88 * Math.min(1, lane)) * (1 - dust);
        v *= 1 - sstep(MW_BMAX * 0.62, MW_BMAX, Math.abs(b));                       // taper to nothing at the texture edge
        const warm = 0.85 * g(l, 1.0);                                              // yellower toward the centre, bluer away
        const o = (j * MW_W + i) * 3;
        val[o] = v * (0.72 + 0.28 * warm); val[o + 1] = v * (0.82 + 0.06 * warm); val[o + 2] = v * (1.0 - 0.3 * warm);
        peak = Math.max(peak, v);
      }
    }
    row = end;
    if (row < MW_H) return false;
    for (let k = 0; k < MW_W * MW_H; k++) { for (let c = 0; c < 3; c++) data[k * 4 + c] = Math.round(Math.min(1, val[k * 3 + c] / peak) * 255); data[k * 4 + 3] = 255; }
    tex.needsUpdate = true; done = true;
    return true;
  }
  return { tex, bake, get done() { return done; } };
}

// ---- shaders --------------------------------------------------------------------------------------------------------

const COMMON_FRAG = /* glsl */`
  float tw_hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
`;

const STAR_VERT = /* glsl */`
  attribute vec4 aCol;     // rgb tint (linear), luminosity relative to a magnitude-2 star
  attribute vec2 aPh;      // twinkle phase and rate
  uniform mat3 uM; uniform float uR, uPx, uTime, uNight, uCloud, uFog, uGlare, uMaxPt;
  varying vec3 vCol; varying float vSig, vSize, vHalo, vPeak;
  void main() {
    vec3 w = uM * position;                              // unit vector in world space (x east, y up, -z north)
    float up = w.y, lum = aCol.a, faint = 1.0 - clamp(lum / 3.0, 0.0, 1.0);
    float horizon = smoothstep(-0.004, 0.2, up);         // atmospheric extinction: a star at the horizon is gone
    float nightK = smoothstep(0.12 + 0.6 * faint, 0.42 + 0.6 * faint, uNight);   // bright stars come out first at dusk
    float cloudK = clamp(1.0 - uCloud * (1.0 + 0.8 * faint), 0.0, 1.0);
    float fogK = clamp(1.0 - uFog * (1.1 + 0.7 * faint), 0.0, 1.0);
    float glare = 1.0 - uGlare * (0.15 + 0.7 * faint);   // a bright moon drowns the faint stars
    float amp = 0.04 + 0.42 * smoothstep(0.6, 0.0, up);  // twinkle grows toward the horizon
    float tw = 1.0 + amp * (0.6 * sin(uTime * aPh.y + aPh.x) + 0.4 * sin(uTime * aPh.y * 2.31 + aPh.x * 1.7));
    float vis = horizon * nightK * cloudK * fogK * glare * max(tw, 0.0);
    float sig = (0.78 + 0.5 * log2(1.0 + lum * 1.2)) * uPx;
    vPeak = clamp(lum * 0.3, 0.0, 1.0) * vis;
    vHalo = smoothstep(1.2, 4.0, lum) * 0.14;
    vSig = sig; vCol = aCol.rgb;
    float size = min(2.0 * 3.0 * sig * (1.0 + 2.2 * vHalo) + 2.0, uMaxPt);
    vSize = size;
    gl_PointSize = vPeak > 0.0015 ? size : 0.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(w * uR, 1.0);
  }`;
const STAR_FRAG = /* glsl */`
  varying vec3 vCol; varying float vSig, vSize, vHalo, vPeak;
  ${COMMON_FRAG}
  void main() {
    vec2 p = (gl_PointCoord - 0.5) * vSize;
    float r2 = dot(p, p);
    float core = exp(-r2 / (2.0 * vSig * vSig));
    float halo = vHalo * exp(-r2 / (2.0 * 9.0 * vSig * vSig));
    float edge = 1.0 - smoothstep(0.7, 1.0, length(p) / (0.5 * vSize));
    vec3 c = vCol * (core + halo) * vPeak * edge;
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

const MW_VERT = /* glsl */`
  varying vec3 vDir;
  void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const MW_FRAG = /* glsl */`
  uniform sampler2D uTex; uniform mat3 uM; uniform vec3 uGX, uGY, uGZ; uniform float uK, uBMax;
  varying vec3 vDir;
  ${COMMON_FRAG}
  void main() {
    vec3 d = normalize(vDir);
    vec3 e = d * uM;                                     // world -> equatorial (the rotation is orthonormal)
    float b = asin(clamp(dot(e, uGZ), -1.0, 1.0)), l = atan(dot(e, uGY), dot(e, uGX));
    vec2 uv = vec2(l / 6.28318530718 + 0.5, b / (2.0 * uBMax) + 0.5);
    vec3 c = texture2D(uTex, uv).rgb * uK * smoothstep(0.0, 0.3, d.y);
    c = max(c, 0.0);
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
    gl_FragColor.rgb += (tw_hash(gl_FragCoord.xy) - 0.5) / 255.0;
  }`;

const LINE_VERT = /* glsl */`
  attribute vec3 aB; attribute vec2 aE;                  // other end (equatorial unit vector); x: 0 at the start, 1 at the end; y: side -1/+1
  uniform mat3 uM; uniform float uR, uHalf, uGap, uK; uniform vec2 uRes;
  varying float vSide, vA;
  void main() {
    vec3 wa = uM * position, wb = uM * aB;
    vec4 ca = projectionMatrix * modelViewMatrix * vec4(wa * uR, 1.0), cb = projectionMatrix * modelViewMatrix * vec4(wb * uR, 1.0);
    float vis = mix(smoothstep(0.0, 0.2, wa.y), smoothstep(0.0, 0.2, wb.y), aE.x);
    float eps = 0.2;
    vA = 0.0; vSide = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    if (ca.w < eps && cb.w < eps) return;
    if (ca.w < eps) ca = mix(ca, cb, (eps - ca.w) / (cb.w - ca.w)); else if (cb.w < eps) cb = mix(cb, ca, (eps - cb.w) / (ca.w - cb.w));
    vec2 sa = ca.xy / ca.w * 0.5 * uRes, sb = cb.xy / cb.w * 0.5 * uRes;
    vec2 dv = sb - sa; float len = length(dv);
    if (len < 2.0 * uGap + 3.0 || len > 8.0 * max(uRes.x, uRes.y)) return;    // too short to show without touching its stars
    dv /= len;
    sa += dv * uGap; sb -= dv * uGap;
    vec2 pos = mix(sa, sb, aE.x) + vec2(-dv.y, dv.x) * aE.y * (uHalf + 1.0);
    gl_Position = vec4(pos / (0.5 * uRes), 0.0, 1.0);
    vSide = aE.y * (uHalf + 1.0); vA = vis * uK;
  }`;
const LINE_FRAG = /* glsl */`
  uniform float uHalf; uniform vec3 uCol;
  varying float vSide, vA;
  void main() {
    float a = clamp(uHalf + 0.5 - abs(vSide), 0.0, 1.0) * vA;
    if (a <= 0.001) discard;
    gl_FragColor = vec4(uCol * a, 1.0);
    #include <colorspace_fragment>
  }`;

const MOON_VERT = /* glsl */`
  uniform vec3 uDir, uRight, uUp; uniform float uR, uExtent, uHalfSize;
  varying vec2 vP;
  void main() {
    vP = position.xy * uExtent;                              // in disc radii
    vec3 w = uDir * uR + (uRight * position.x + uUp * position.y) * uExtent * uR * uHalfSize;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0);
  }`;
const MOON_FRAG = /* glsl */`
  uniform vec3 uLit; uniform float uK, uFrac, uCloud, uExtent;
  varying vec2 vP;
  ${COMMON_FRAG}
  float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vn(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  // Maria at their real selenographic places (east longitude, latitude, radius, darkness), north up, east right.
  const vec4 MARIA[13] = vec4[13](
    vec4(-17.0, 33.0, 0.30, 0.80), vec4(-3.0, 55.0, 0.17, 0.45), vec4(18.0, 28.0, 0.15, 0.80), vec4(31.0, 8.0, 0.2, 0.78), vec4(52.0, -4.0, 0.17, 0.62),
    vec4(59.0, 17.0, 0.1, 0.85), vec4(-16.0, -21.0, 0.17, 0.7), vec4(-39.0, -24.0, 0.12, 0.75), vec4(-55.0, 14.0, 0.42, 0.62), vec4(35.0, -15.0, 0.1, 0.55),
    vec4(3.0, 13.0, 0.1, 0.6), vec4(-33.0, 0.0, 0.2, 0.5), vec4(-6.0, 8.0, 0.1, 0.55));
  const vec4 BRIGHT[4] = vec4[4](vec4(-11.0, -43.0, 0.045, 0.7), vec4(-20.0, 10.0, 0.04, 0.55), vec4(-47.0, 23.0, 0.04, 0.6), vec4(-9.0, -3.0, 0.03, 0.2));
  vec3 sel(float lon, float lat) { lon *= 0.0174533; lat *= 0.0174533; return vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon)); }
  void main() {
    float r = length(vP);
    float w = max(fwidth(r), 1e-4);
    float cover = 1.0 - smoothstep(1.0 - w, 1.0 + w, r);
    vec3 cD = vec3(0.0); float aD = 0.0;
    if (cover > 0.0) {
      vec3 n = vec3(vP, sqrt(max(0.0, 1.0 - r * r)));
      float albedo = 0.9;
      for (int i = 0; i < 13; i++) { float d = acos(clamp(dot(n, sel(MARIA[i].x, MARIA[i].y)), -1.0, 1.0)); float q = d / MARIA[i].z; albedo -= MARIA[i].w * 0.6 * exp(-q * q * q * q); }
      for (int i = 0; i < 4; i++) { float d = acos(clamp(dot(n, sel(BRIGHT[i].x, BRIGHT[i].y)), -1.0, 1.0)); albedo += BRIGHT[i].w * 0.25 * exp(-(d / BRIGHT[i].z) * (d / BRIGHT[i].z)); }
      albedo *= 0.88 + 0.24 * vn(n * 7.0) + 0.1 * (vn(n * 19.0) - 0.5);
      albedo = clamp(albedo, 0.18, 1.0);
      float lit = smoothstep(-0.03, 0.2, dot(n, uLit));        // soft terminator
      // Straight (not premultiplied) colour with an alpha: the dark side is nearly see-through, with a hint of earthshine.
      vec3 cLit = vec3(1.0, 0.97, 0.9) * albedo * 1.05, cEarth = vec3(0.5, 0.62, 0.9) * albedo * 0.16 * (1.0 - 0.6 * uFrac);
      cD = mix(cEarth, cLit, lit); aD = mix(0.05, 1.0, lit) * cover;
    }
    // Halo: a soft glow that grows with the lit fraction and with thin cloud.
    float rr = max(r - 1.0, 0.0);
    float aH = uFrac * (0.16 * exp(-rr * 3.4) + 0.07 * exp(-rr * 0.9)) * (1.0 + 1.6 * uCloud) * (1.0 - smoothstep(uExtent * 0.55, uExtent, r)) * (1.0 - cover);
    float a = (aD + aH) * uK;
    if (a < 0.002) discard;
    vec3 c = (cD * aD + vec3(0.9, 0.93, 1.0) * aH) / max(aD + aH, 1e-4);
    gl_FragColor = vec4(c, a);
    #include <colorspace_fragment>
    gl_FragColor.rgb += (tw_hash(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor.a = a;
  }`;

// ---- the module -------------------------------------------------------------------------------------------------------

export function createStars({ scene, camera, sky = null, state = null } = {}) {
  const group = new THREE.Group(); group.name = 'tw-stars'; group.frustumCulled = false;
  const stats = { stars: STAR_COUNT, visible: 0, planets: 0, drawCalls: 5, constellations: Object.keys(LINES).length, theta: 0, starK: 0, moon: { age: 0, fraction: 0, up: false, alt: 0 } };

  // Star points: position attribute = equatorial unit vector.
  const N = STAR_COUNT;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 4), ph = new Float32Array(N * 2);
  const tmpC = new THREE.Color(), eqv = new Float32Array(N * 3);
  let seed = 12345;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < N; i++) {
    const ra = STARS[i * 4] * D2R, dec = STARS[i * 4 + 1] * D2R, mag = STARS[i * 4 + 2], bv = STARS[i * 4 + 3];
    pos[i * 3] = eqv[i * 3] = Math.cos(dec) * Math.cos(ra); pos[i * 3 + 1] = eqv[i * 3 + 1] = Math.cos(dec) * Math.sin(ra); pos[i * 3 + 2] = eqv[i * 3 + 2] = Math.sin(dec);
    bvToRgb(bv, tmpC); col[i * 4] = tmpC.r; col[i * 4 + 1] = tmpC.g; col[i * 4 + 2] = tmpC.b;
    col[i * 4 + 3] = Math.pow(10, -0.24 * (mag - 2.0));            // compressed luminosity: a magnitude-2 star is 1
    ph[i * 2] = rnd() * TAU; ph[i * 2 + 1] = 3.0 + rnd() * 4.0;
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sGeo.setAttribute('aCol', new THREE.BufferAttribute(col, 4));
  sGeo.setAttribute('aPh', new THREE.BufferAttribute(ph, 2));
  sGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);

  const M = new THREE.Matrix3();
  const U = {   // shared uniform objects
    M: { value: M }, R: { value: 900 }, time: { value: 0 }, night: { value: 0 }, cloud: { value: 0 }, fog: { value: 0 }, glare: { value: 0 },
    px: { value: 1 }, res: { value: new THREE.Vector2(1280, 720) },
  };
  const sMat = new THREE.ShaderMaterial({
    uniforms: { uM: U.M, uR: U.R, uPx: U.px, uTime: U.time, uNight: U.night, uCloud: U.cloud, uFog: U.fog, uGlare: U.glare, uMaxPt: { value: 64 } },
    vertexShader: STAR_VERT, fragmentShader: STAR_FRAG,
    transparent: false, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const points = new THREE.Points(sGeo, sMat); points.frustumCulled = false; points.renderOrder = -99; points.name = 'stars';

  // Planets: four more points for the stars' material (so they are hidden and extinguished exactly like stars). Their
  // equatorial places and brightness are refreshed when the game clock has moved on a little; no twinkle (aPh = 0).
  const PN = PLANET_DEFS.length, pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 4);
  for (let i = 0; i < PN; i++) {
    const c = PLANET_DEFS[i].tint.map((v) => Math.pow(v, 2.2)), m = Math.max(c[0], c[1], c[2]);   // sRGB -> linear, like the stars
    pCol[i * 4] = c[0] / m; pCol[i * 4 + 1] = c[1] / m; pCol[i * 4 + 2] = c[2] / m; pPos[i * 3] = 1;
  }
  const pGeo = new THREE.BufferGeometry();
  const pPosA = new THREE.BufferAttribute(pPos, 3), pColA = new THREE.BufferAttribute(pCol, 4);
  pPosA.setUsage(THREE.DynamicDrawUsage); pColA.setUsage(THREE.DynamicDrawUsage);
  pGeo.setAttribute('position', pPosA); pGeo.setAttribute('aCol', pColA); pGeo.setAttribute('aPh', new THREE.BufferAttribute(new Float32Array(PN * 2), 2));
  pGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const planetPoints = new THREE.Points(pGeo, sMat); planetPoints.frustumCulled = false; planetPoints.renderOrder = -99; planetPoints.name = 'planets';
  const planets = planetsAt(0, 1).map((p) => ({ ...p, eq: p.eq.slice(), dir: new THREE.Vector3(), alt: 0, az: 0 }));
  let planetClock = NaN;
  function updatePlanets(h24, day) {
    const d = day + h24 / 24;
    if (!(Math.abs(d - planetClock) < 0.002)) {            // about 3 game minutes: Venus moves 0.003 degrees in that time
      planetClock = d; planetsAt(h24, day, planets);
      for (let i = 0; i < PN; i++) {
        const p = planets[i];
        pPos[i * 3] = p.eq[0]; pPos[i * 3 + 1] = p.eq[1]; pPos[i * 3 + 2] = p.eq[2];
        pCol[i * 4 + 3] = Math.pow(10, -0.24 * (p.mag - 2.0));                     // the stars' own brightness scale
      }
      pPosA.needsUpdate = true; pColA.needsUpdate = true;
    }
    for (let i = 0; i < PN; i++) {
      const p = planets[i], v = p.dir.set(p.eq[0], p.eq[1], p.eq[2]).applyMatrix3(M);
      p.alt = Math.asin(Math.max(-1, Math.min(1, v.y))) / D2R; p.az = ((Math.atan2(v.x, -v.z) / D2R) + 360) % 360;
    }
  }

  // Milky Way: an inside-out sphere around the camera.
  const eq2v = (ra, dec) => new THREE.Vector3(Math.cos(dec * D2R) * Math.cos(ra * D2R), Math.cos(dec * D2R) * Math.sin(ra * D2R), Math.sin(dec * D2R));
  const gz = eq2v(NGP.ra, NGP.dec), gx = eq2v(GC.ra, GC.dec);
  gx.addScaledVector(gz, -gx.dot(gz)).normalize();            // the centre is 0.0 latitude to the pole; remove rounding
  const gy = new THREE.Vector3().crossVectors(gz, gx);
  const mw = milkyWayBaker(), mwTex = mw.tex;
  const mwMat = new THREE.ShaderMaterial({
    uniforms: { uTex: { value: mwTex }, uM: U.M, uGX: { value: gx }, uGY: { value: gy }, uGZ: { value: gz }, uK: { value: 0 }, uBMax: { value: MW_BMAX } },
    vertexShader: MW_VERT, fragmentShader: MW_FRAG,
    transparent: false, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide, fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mwMat); dome.frustumCulled = false; dome.renderOrder = -100; dome.name = 'milky-way';

  // Constellation lines: screen-space ribbons (soft edge, trimmed at both stars), off by default.
  let segN = 0; for (const k in LINES) segN += LINES[k].length / 2;
  const lA = new Float32Array(segN * 4 * 3), lB = new Float32Array(segN * 4 * 3), lE = new Float32Array(segN * 4 * 2), lIdx = new Uint32Array(segN * 6);
  let s = 0;
  const lRange = {};   // constellation -> [first segment, segment count] (for setConstellationFilter)
  for (const k in LINES) {
    const L = LINES[k]; lRange[k] = [s, L.length / 2];
    for (let q = 0; q < L.length; q += 2, s++) {
      const a = L[q], b = L[q + 1];
      for (let v = 0; v < 4; v++) {
        const o = (s * 4 + v);
        lA.set(eqv.subarray(a * 3, a * 3 + 3), o * 3); lB.set(eqv.subarray(b * 3, b * 3 + 3), o * 3);
        lE[o * 2] = v >> 1; lE[o * 2 + 1] = (v & 1) ? 1 : -1;
      }
      const base = s * 4; lIdx.set([base, base + 1, base + 2, base + 1, base + 3, base + 2], s * 6);
    }
  }
  const lGeo = new THREE.BufferGeometry();
  lGeo.setAttribute('position', new THREE.BufferAttribute(lA, 3)); lGeo.setAttribute('aB', new THREE.BufferAttribute(lB, 3)); lGeo.setAttribute('aE', new THREE.BufferAttribute(lE, 2));
  const lIdxAll = lIdx.slice(), lIdxA = new THREE.BufferAttribute(lIdx, 1);
  lGeo.setIndex(lIdxA); lGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const lineMat = new THREE.ShaderMaterial({
    uniforms: { uM: U.M, uR: U.R, uRes: U.res, uHalf: { value: 0.7 }, uGap: { value: 7 }, uK: { value: 0 }, uCol: { value: new THREE.Color(0.2, 0.34, 0.6) } },
    vertexShader: LINE_VERT, fragmentShader: LINE_FRAG,
    transparent: false, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  const lines = new THREE.Mesh(lGeo, lineMat); lines.frustumCulled = false; lines.renderOrder = -98; lines.name = 'constellations'; lines.visible = false;

  // Moon: a camera-facing quad in the direction of the scene's moon light, with the disc, phase, maria and halo in the shader.
  const moonDir = new THREE.Vector3(0, 1, 0), moonRight = new THREE.Vector3(1, 0, 0), moonUp = new THREE.Vector3(0, 1, 0);
  const sunDirW = new THREE.Vector3(), northW = new THREE.Vector3(), litDir = new THREE.Vector3();
  const EXTENT = 6;
  const mU = {
    uDir: { value: moonDir }, uRight: { value: moonRight }, uUp: { value: moonUp }, uR: U.R, uExtent: { value: EXTENT },
    uHalfSize: { value: Math.tan(MOON_DIAMETER_DEG * D2R / 2) }, uLit: { value: litDir }, uK: { value: 0 }, uFrac: { value: 0 }, uCloud: U.cloud,
  };
  const moonMat = new THREE.ShaderMaterial({
    uniforms: mU, vertexShader: MOON_VERT, fragmentShader: MOON_FRAG,
    transparent: false, depthTest: false, depthWrite: false, fog: false,   // opaque pass (so the sea and boat draw over it) with explicit alpha blending
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), moonMat); moon.frustumCulled = false; moon.renderOrder = -97; moon.name = 'moon'; moon.visible = false;

  group.add(dome, points, planetPoints, lines, moon);
  scene.add(group);

  let lineOn = false, lineFade = 0, viewW = 0, viewH = 0;
  const tmpV = new THREE.Vector3();

  function setViewport(w, h) { viewW = w; viewH = h; }

  function update(dt, t, info = {}) {
    const hour = info.hour ?? (state ? state.hour() : 0), day = info.day ?? (state?.g?.day ?? 1);
    const night = info.night ?? (sky ? sky.night : 1);
    const cloud = Math.min(1, Math.max(0, info.cloud ?? sky?.weather?.cloud ?? 0)), fog = Math.min(1, Math.max(0, info.fog ?? sky?.weather?.fog ?? 0));
    const under = info.under ?? (camera.position.y < -0.35);
    const h24 = ((hour % 24) + 24) % 24;

    const theta = siderealAt(h24, day); stats.theta = theta;
    equatorialToWorld(theta, M);
    const far = camera.far || 2000;
    U.R.value = Math.min(900, far * 0.8);
    const vw = info.viewW || viewW || (typeof window !== 'undefined' ? window.innerWidth : 1280), vh = info.viewH || viewH || (typeof window !== 'undefined' ? window.innerHeight : 720);   // drawing-buffer size in pixels
    U.res.value.set(vw, vh); U.px.value = Math.min(2.2, Math.max(0.8, vh / 1000));
    U.time.value = t; U.night.value = night; U.cloud.value = cloud; U.fog.value = fog;

    // The moon: it is where the key light is, only while the key light is the moon (the night hours in sky.js).
    const ph = moonPhaseAt(h24, day);
    const moonWin = Math.min(sstep(MOON_UP - 0.1, MOON_UP + 0.5, h24 < 12 ? h24 + 24 : h24), 1 - sstep(MOON_DOWN + 24 - 0.5, MOON_DOWN + 24 + 0.1, h24 < 12 ? h24 + 24 : h24));
    keyDirAt(h24, moonDir);
    const clearK = Math.max(0, 1 - 0.9 * cloud) * (1 - 0.8 * fog), moonK = moonWin * sstep(0.15, 0.6, night) * clearK * (under ? 0 : 1);
    U.glare.value = ph.fraction * moonWin * sstep(0.1, 0.5, moonDir.y) * clearK * 0.85;
    stats.moon.age = ph.age; stats.moon.fraction = ph.fraction; stats.moon.up = moonWin > 0.5; stats.moon.alt = Math.asin(moonDir.y) / D2R;

    // Moon disc orientation: north of the moon toward the celestial pole; lit side toward the sun's direction in the disc plane.
    northW.set(M.elements[6], M.elements[7], M.elements[8]);            // world = M * (0,0,1): the celestial pole's world direction
    northW.addScaledVector(moonDir, -northW.dot(moonDir)).normalize();
    moonUp.copy(northW); moonRight.crossVectors(moonDir, moonUp);
    // The sun (equator-plane approximation of its place): equatorial direction from its right ascension.
    const lam = (SUN_LONGITUDE_AT_START + (day - 1 + h24 / 24) * 360 / YEAR_DAYS) * D2R;
    const sra = Math.atan2(Math.cos(OBLIQUITY) * Math.sin(lam), Math.cos(lam)), sdec = Math.asin(Math.sin(OBLIQUITY) * Math.sin(lam));
    tmpV.set(Math.cos(sdec) * Math.cos(sra), Math.cos(sdec) * Math.sin(sra), Math.sin(sdec)).applyMatrix3(M);
    sunDirW.copy(tmpV);
    let dx = sunDirW.dot(moonRight), dy = sunDirW.dot(moonUp); const dl = Math.hypot(dx, dy);
    if (dl > 1e-4) { dx /= dl; dy /= dl; } else { dx = 0; dy = -1; }
    const pa = Math.acos(Math.max(-1, Math.min(1, 2 * ph.fraction - 1)));   // phase angle 0..pi: 0 at full, pi at new (the lit side always faces the sun)
    litDir.set(Math.sin(pa) * dx, Math.sin(pa) * dy, Math.cos(pa));
    mU.uFrac.value = ph.fraction; mU.uK.value = moonK;
    moon.visible = moonK > 0.003;

    // Stars and the Milky Way. The band's texture is baked 8 rows a frame; until it is done the band is simply not drawn.
    if (!mw.done) mw.bake(8);
    const nightK = sstep(0.1, 1.0, night);
    const coverK = Math.max(0, 1 - cloud) * Math.max(0, 1 - fog * 1.1);
    const mwK = sstep(0.55, 1.0, night) * Math.pow(coverK, 1.5) * (1 - 0.75 * U.glare.value) * 0.06;
    mwMat.uniforms.uK.value = mwK;
    stats.starK = nightK * Math.max(0, 1 - cloud * 1.8) * Math.max(0, 1 - fog * 1.8);
    const showStars = !under && nightK > 0.01 && cloud < 0.995 && fog < 0.95;
    points.visible = showStars; dome.visible = showStars && mwK > 0.002 && mw.done;
    updatePlanets(h24, day); planetPoints.visible = showStars;
    // Constellation lines fade in and out.
    lineFade += ((lineOn && showStars ? 1 : 0) - lineFade) * Math.min(1, dt * 4);
    lineMat.uniforms.uK.value = lineFade * 0.4 * stats.starK * (1 - 0.6 * U.glare.value);
    lines.visible = lineFade > 0.01 && lineMat.uniforms.uK.value > 0.002;
    stats.visible = showStars ? N : 0; stats.planets = showStars ? PN : 0;
    stats.drawCalls = (points.visible ? 1 : 0) + (planetPoints.visible ? 1 : 0) + (dome.visible ? 1 : 0) + (lines.visible ? 1 : 0) + (moon.visible ? 1 : 0);
    dome.scale.setScalar(U.R.value);
    group.position.copy(camera.position);
  }

  // ---- helpers for other features (journal, sextant) and the tests ----
  const indexOfName = (n) => (typeof n === 'number' ? n : NAMED[n]);
  /** World direction (unit vector, x east, y up, -z north) of a catalogue star by index or proper name, at the sky as of the last update. */
  function dirOf(star, out = new THREE.Vector3()) {
    const i = indexOfName(star); if (i === undefined) return null;
    return out.set(eqv[i * 3], eqv[i * 3 + 1], eqv[i * 3 + 2]).applyMatrix3(M);
  }
  /** Altitude and azimuth in degrees (azimuth 0 north, 90 east, like compass.js) of a star at the last update. */
  function altAz(star, out = {}) {
    const d = dirOf(star, tmpV); if (!d) return null;
    out.alt = Math.asin(Math.max(-1, Math.min(1, d.y))) / D2R; out.az = ((Math.atan2(d.x, -d.z) / D2R) + 360) % 360;
    return out;
  }

  return {
    update, group, stats, setViewport,
    setConstellations(on) { lineOn = !!on; if (on) lines.visible = true; },
    get constellations() { return lineOn; },
    /** Draw only these constellations' lines (IAU abbreviations, as in stars-data.js LINES), or all of them with null. Returns the number of line segments now drawn. */
    setConstellationFilter(ids) {
      let n = 0;
      if (!ids) { lIdx.set(lIdxAll); n = segN; }
      else for (const id of ids) { const r = lRange[id]; if (!r) continue; lIdx.set(lIdxAll.subarray(r[0] * 6, (r[0] + r[1]) * 6), n * 6); n += r[1]; }
      lIdxA.needsUpdate = true; lGeo.setDrawRange(0, n * 6);
      return n;
    },
    dirOf, altAz, moonDir,
    /** The four planets at the last update: [{ name, dir (world unit vector), alt, az (degrees, like altAz), mag, elong, lon, lat, ra, dec, dist }]. Live records: read, do not keep. */
    planets,
    /** One planet's record by name ('Venus', 'Mars', 'Jupiter', 'Saturn'), or null. */
    planet(name) { return planets.find((p) => p.name === name) || null; },
    /** Bake the rest of the Milky Way texture now (tests, screenshots). */
    finishBake() { while (!mw.bake(64)); },
    get ready() { return mw.done; },
    names: NAMED, constellationNames: CONSTELLATION_NAMES,
    get starCount() { return N; },
    latitude: LATITUDE_DEG,
  };
}

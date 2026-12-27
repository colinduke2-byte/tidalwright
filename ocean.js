// Tidewright: ocean surface, wind and the sailing boat.
// Conventions (shared.js): y up, sea level y = 0, metres, direction angle a = (sin a, 0, cos a).
import { SKYLINE } from './skyline.js';
import * as THREE from 'three';
import { PALETTE, SHARED, LAMP_COUNT, makeToonMaterial, FAR_SHADOW_GLSL, SEA_LOOK, glf } from './shared.js';
import { SKY_GLSL, HAZE_GLSL, CLOUD_GLSL, cloudUniforms, HAZE } from './horizon.js';
import { DUCK } from './character.js';   // the helmsman's duck under the boom (his seated pose)
import { buildBoatModel, flagGlow, flogBoom, BOOM_HELD, shapeSail, sailNormals, rigLines, footBundle, stayFurl, TOPPED, SAIL_ROWS as SAIL_ROWS_, SAIL_COLS as SAIL_COLS_, shapeStreamer, shapeTelltales, makeAnchorGear, makeChainSound, C as SHIP_C,
  MAST_Z, BOOM_Y, BOOM_LEN, MAST_TOP, BOW_Z, ROLLER, SHEET_BLOCK, SHEET_BOOM, REEF_LUFF, HULL_MASK_N, hullMaskProfile, HULL_WET, HULL_WET_N, makeHullWet } from './ship.js';
import { createRigFade, clothBetween } from './rigfade.js';   // the lanterns, ladder rungs and coils on her masts, see-through with them
import { cutAir } from './hullcut.js';   // (imports this file back: used inside functions only)
import { createSprayFx, sprayLight } from './spray.js';   // Phase 7: spray off the bow and the wake of every boat, and rain rings near the camera
import { heelTune, drawnHeel, bowLift, waveRollOf } from './heel.js';
import { surfWaterGlsl } from './surf.js';   // Phase 9 surf: the numbers of the beach surf drawn in WATER_FRAG's shoreline block   // the heel pass: how much of the wind's pressure and the waves' motion each boat is drawn with
import { createGusts, GUST_GLSL, GUST_STREAK } from './gusts.js';   // seaway: the gust field (cat's-paws), shared by the sailing model and the water
import { AURORA_SEA_GLSL } from './auroraglsl.js';   // the northern lights in the water
import { SEA_DETAIL, SEA_DETAIL_GLSL, makeSeaDetailTexture, seaDetailUniforms } from './seadetail.js';   // the sea surface pass: chop, lace, streaks (look only)
import { ORIGIN, onShift, wrapPhase, wrapMod, nzPeriod, nzWrap } from './origin.js';   // Phase 11: the moving origin (positions here stay local metres)
import { groundDirtySince } from './terrain.js';   // P2-02: the ground-mod boxes the depth maps' reused cells must rebake
import { REGION, islands as regionIslands } from './region.js';
import { SEA as TIDE, TIDE_SEA } from './sealevel.js';   // the tide: the level the sea stands at now
import { TURN, turnAt } from './oneworld.js';
import { createRockBursts } from './rockburst.js';   // the swell bursting on rock
import { bottomOf, sound as soundBottom, press as pressBottom, SMALL } from './grounding.js';   // sand, mud, gravel and rock under her keel
import { answer as hullAnswer, TOUCH } from './hullcontact.js';   // what a touch does to her
import { createWindField } from './windfield.js';   // lee, funnels and bends of the wind round the land
import { STREAM } from './tidestream.js';
import { createSeaForce, FORCE } from './seaforce.js';   // shelter, surf, currents and wakes at a place
import { foamTexture, FOAM_GLSL } from './foamtex.js';   // what everything white on the water is made of
import { NUM } from './regs.js';   // numbers handed over without garbage
import { createWaveField, broke, brokeIn, breaking, hills, FIELD_WAVES, WAVEFIELD_GLSL } from './wavefield.js';   // what depth and shelter do to the waves near land (read by the water and by heightAt alike)

const TAU = Math.PI * 2;
const { clamp, lerp } = THREE.MathUtils;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ───────────────────────────── Time-of-day look ─────────────────────────────
// Uniforms shared by the water, wake, spray and sails. sky.js drives them; the defaults are the daytime look.
export const LOOK = {
  foam: { value: new THREE.Color(PALETTE.foam) },      // crest, shore and wake foam
  glint: { value: new THREE.Color(PALETTE.foam) },     // sun (or moon) glint colour
  skyCol: { value: new THREE.Color(PALETTE.sky) },     // sky colour reflected at grazing angles
  skyK: { value: 0 },                                   // how much sky reflection (0 by day)
  fogCol: HAZE.hz,   // the horizon colour: haze on the water, scene.fog and the bottom of the sky dome (horizon.js)
  zenith: HAZE.zen,        // sky colour overhead (the dome grades from fogCol up to this)
  glowCol: HAZE.glow,       // colour of the glow round the sun (or moon)
  glowK: HAZE.glowK, bandK: HAZE.bandK,                                // how strong that glow is, 0..1
  discCol: { value: new THREE.Color('#fff1d6') }, discK: { value: 0 },   // the sun's disc (0 = not drawn)
  fogNear: HAZE.near, fogFar: HAZE.far, hazeP: HAZE.p,      // distance fog on the water (matches scene.fog)
  aurora: { value: new THREE.Vector4() },               // the northern lights in the water (events.js): strength (0 = none), 1 = the north's curtains, seed, time
  stars: { value: 0 },                                  // stars reflected in the water, 0..1
  bio: { value: 0 },                                    // bioluminescence, 0..1 (night)
  wetK: { value: 0 },                                   // rain or storm water 0..1 (ocean.setWeather): the bow spray loses its teal tint in it at night
  windK: { value: 1 },                                  // wind strength as the water's uWind (1 = the fair 7 m/s breeze): a rough sea breaks the wake up
  bioCol: { value: new THREE.Color('#5cffd8') },
  bioPts: { value: [new THREE.Vector4(), new THREE.Vector4()] },   // (x, z, radius, strength): the boat and a swimmer
  keyK: { value: 1 },                                   // key light strength 0..1 (sky.js: 0 while sun and moon swap): glitter path, lit crests
  sailGlow: { value: 0.62 },                            // how self-lit the sail cloth is (low at night)
  spray: new THREE.Color(PALETTE.foam),                 // bow spray colour (the spray material uses this Color)
  cloud: cloudUniforms(),                               // the cloud deck (horizon.js): the sky draws it and the water mirrors it from the same values
};

// ───────────────────────────── Wind ─────────────────────────────
const WIND_DIR = 0.8, WIND_SPEED = 7;
// Weather inputs (weather.js sets them through ocean.setWeather); the defaults are the fair-weather sea.
const WX = { windDir: WIND_DIR, windSpeed: WIND_SPEED, wave: 1, chop: 1, gust: null };   // gust: cat's-paw strength (null: from the wind)
// Seaway: how strong the cat's-paws are when the weather does not say (gusts.js): none in a flat calm, most of their
// strength in a fair breeze, all of it in a blow.
const gustAuto = (ws) => 0.8 * sstep(2.5, 7, ws) + 0.2 * sstep(9, 15, ws);
// Pure function of time: slow direction drift (about ±8°) and gusts (within ±25%).
// land (windfield.js): what the land round the player makes of it, { k, turn }; the same wind for the sails, the flags, the smoke and the compass.
function windAt(t, out, land = null) {
  out.dir = WX.windDir + 0.09 * Math.sin(t * TAU / 71) + 0.05 * Math.sin(t * TAU / 37 + 1.3);
  out.speed = WX.windSpeed * (1 + 0.14 * Math.sin(t * TAU / 53 + 0.6) + 0.07 * Math.sin(t * TAU / 17 + 2.1)
    + 0.04 * Math.sin(t * TAU / 6.1 + 4.0));
  if (land) { out.dir += land.turn; out.speed *= land.k; }
  return out;
}

// The player's boat's levels of detail (viewFade): the helm level shows out to HELM_LOD_OUT metres (and comes back inside
// HELM_LOD_IN), so the default helm camera sees sheets and small gear; ropes are drawn at least ROPE_MIN_K x distance thick.
const HELM_LOD_OUT = 250, HELM_LOD_IN = 230, ROPE_MIN_K = 0.00035;

// ───────────────────────────── Waves ─────────────────────────────
// One Gerstner set, used by both the shader and the CPU. [wavelength m, amplitude m, direction offset rad]
const SHARPNESS = 2.2;   // horizontal orbit radius / amplitude (stylised, pointier crests)
const WAVES = [[58, 0.34, 0.05], [37, 0.22, -0.26], [21, 0.14, 0.32], [12, 0.085, -0.12], [6.5, 0.045, 0.55]]
  .map(([L, A, off]) => {
    const k = TAU / L, a = WIND_DIR + off;
    return { dx: Math.sin(a), dz: Math.cos(a), k, A, w: Math.sqrt(9.81 * k), Ah: A * SHARPNESS, ph: 0 };
  });
// Weather sea state. The fair-weather set above grows with WX.wave (long waves most), and three long storm swells
// (amplitude 0 in fair weather) join in above wave 1.3. SEA is the set the CPU samples: just WAVES until a storm builds.
// How the sea bends what lies under it (WATER_FRAG bendS): the most metres of shift, the share of folding one wave may make, and how much of the
// waves' and the ripples' slope counts.
const BEND = { max: 1.7, fold: 0.26, waves: 1.8, ripples: 3.6 };
const WAVE_GAIN = [0.55, 0.5, 0.4, 0.3, 0.2];
WAVES.forEach((w, i) => { w.A0 = w.A; w.gain = WAVE_GAIN[i]; w.small = i >= 3; });
const STORM_WAVES = [[150, 1.5, 0.18], [96, 1.0, -0.4], [70, 0.6, 0.62]].map(([L, A, off]) => {
  const k = TAU / L, a = WIND_DIR + off;
  return { dx: Math.sin(a), dz: Math.cos(a), k, A: 0, w: Math.sqrt(9.81 * k), Ah: 0, A0: A, storm: true, ph: 0 };
});
// The hills of a full storm: two swells about three times as long as the ship, that join in above wave HILL_AT[0] (a storm that has had
// time to build) and are all there at HILL_AT[1]. So long that their own slopes stay under four degrees: she climbs and sinks, and the sea
// gets hardly steeper. They live in deep open water alone (wavefield.js hills): over a shoal, in a lee or a harbour there is nothing of them, so SWELL,
// which says what breaks on the shores, does not count them.
const HILL_AT = [2.4, 3.2];
const GHOST = 0.09;   // how much of the rig is left when it stands between the camera and the player (at 0.16 the sails hung there as a pale veil)
const HILL_WAVES = [[178, 1.6, 0.04], [139, 1.45, 0.16]].map(([L, A, off]) => {
  const k = TAU / L, a = WIND_DIR + off;
  return { dx: Math.sin(a), dz: Math.cos(a), k, A: 0, w: Math.sqrt(9.81 * k), Ah: 0, A0: A, hill: true, ph: 0 };
});
const ROUGH_WAVES = [...WAVES, ...STORM_WAVES], ALL_WAVES = [...ROUGH_WAVES, ...HILL_WAVES];
// The north's seas run with its own steady wind (oneworld.js TURN, about 60 degrees round from home's). On the way in the waves change
// over one after the other, the short wind sea first and the long swell last: each dies away, takes its new direction and rises again
// (TURN_AT: at what share of the way), so half way there are cross seas, as where two winds meet. The share of the way is a function of
// the place alone, so two boats side by side ride the same sea. At share 0 (home, the coral chain) every number is what it was.
const TURN_AT = [0.66, 0.54, 0.42, 0.3, 0.2, 0.8, 0.74, 0.6, 0.87, 0.48], TURN_W = 0.07;
let TURNED = 0;
ALL_WAVES.forEach((w) => { const a = Math.atan2(w.dx, w.dz) + TURN; w.home = [w.dx, w.dz]; w.north = [Math.sin(a), Math.cos(a)]; });
/** The first eight waves (FIELD_WAVES) as they run at a place's own shores (the wave field solves each island with its own sea). */
const NORTH_WAVES = ROUGH_WAVES.map((w) => ({ ...w, dx: w.north[0], dz: w.north[1] }));
const HOME_WAVES = ROUGH_WAVES.map((w) => ({ ...w }));
const wavesAt = (I) => (turnAt(I.x, I.z) > TURN / 2 ? NORTH_WAVES : HOME_WAVES);
function turnSeas() {
  let a = 0, b = 0;
  ALL_WAVES.forEach((w, i) => {
    const d = TURNED < TURN_AT[i] ? w.home : w.north, m = TURNED > 0 ? sstep(0, TURN_W, Math.abs(TURNED - TURN_AT[i])) : 1;
    w.dx = d[0]; w.dz = d[1]; a += w.A * w.A; w.A *= m; w.Ah *= m; b += w.A * w.A;
  });
  if (b < a) { const g = Math.min(1.25, Math.sqrt(a / b)); for (const w of ALL_WAVES) { w.A *= g; w.Ah *= g; } }   // (the others stand up a little for the one that is down)
  setWavePhases();
}
// The moving origin (origin.js): a wave's phase is k (d . global) - w t. Positions here are local (global - ORIGIN), so each
// wave carries the phase it has gained at local zero, w.ph = (k (d . ORIGIN)) mod 2 pi in float64, added as a separate last
// term on the CPU and as uWavePh in every shader that rides the swell (here, dive.js, surf.js). At the home origin it is
// exactly 0, so the home sea computes what it always did, bit for bit (tests/ship/trace.mjs).
const WAVE_PH = { value: ALL_WAVES.map(() => 0) };
function setWavePhases() { ALL_WAVES.forEach((w, i) => { w.ph = wrapPhase(w.k, w.dx, w.dz); WAVE_PH.value[i] = w.ph; }); }
setWavePhases();
onShift(setWavePhases, 'ocean waves');
let SEA = WAVES;
const SWELL_U = { value: 0 };   // the shader's uFldS
let SWELL = 0;                   // the swell's amplitude (m) out at sea: the same number
function applySea() {
  const s = WX.wave, u = clamp((s - 1.3) / 2.5, 0, 1), sharp = SHARPNESS * (1 - 0.4 * u), small = 1 + 0.25 * (WX.chop - 1), hill = sstep(HILL_AT[0], HILL_AT[1], s);
  for (const w of ALL_WAVES) {
    w.A = w.hill ? w.A0 * hill : w.storm ? w.A0 * u : w.A0 * (s < 1 ? s : 1 + (s - 1) * w.gain) * (w.small ? small : 1);
    w.Ah = w.A * (w.storm || w.hill ? 1.1 : sharp);
  }
  if (TURNED > 0 || WAVES[4].dx !== WAVES[4].home[0]) turnSeas();
  SEA = hill > 0 ? ALL_WAVES : u > 0 ? ROUGH_WAVES : WAVES;
  let a2 = 0; for (const w of SEA) if (!w.hill) a2 += w.A * w.A;
  SWELL = SWELL_U.value = 1.4 * Math.sqrt(a2);   // (half the swell's height: 2.8 times the rms amplitude, as surf.js has it)
}
applySea();   // (the same fair-weather numbers; it works out SWELL)
// One travelling rogue wave (weather.js, through ocean.setRogue): a steep-faced ridge that builds, runs and fades.
// Its shape (rogue.js chooses it): front and back are the half lengths of the face and the back, width the half length of
// the crest, trough the depth of the hollow that runs ahead of a wall of water, as a share of its height (0 = none).
const ROGUE_FRONT = 7, ROGUE_BACK = 14, ROGUE_WIDTH = 45, ROGUE_RISE = 6, ROGUE_FALL = 4;
const ROGUE_TROUGH_AT = 2.3, ROGUE_TROUGH_LEN = 1.5;   // the hollow: how far ahead of the crest and how long, in face lengths
const ROGUE = { amp: 0, x: 0, z: 0, dx: 0, dz: 1, t0: 0, speed: 10, life: 20, front: ROGUE_FRONT, back: ROGUE_BACK, width: ROGUE_WIDTH, trough: 0 };
function rogueAt(x, z, t) {
  const R = ROGUE, tau = t - R.t0;
  if (tau <= 0 || tau >= R.life) return 0;
  const rx = x - R.x, rz = z - R.z, s = rx * R.dx + rz * R.dz - R.speed * tau, l = rx * R.dz - rz * R.dx;
  const w = s > 0 ? R.front : R.back;
  let along = Math.exp(-(s * s) / (w * w));
  if (R.trough > 0) { const u = (s - ROGUE_TROUGH_AT * R.front) / (ROGUE_TROUGH_LEN * R.front); along -= R.trough * Math.exp(-u * u); }
  return R.amp * sstep(0, ROGUE_RISE, tau) * (1 - sstep(R.life - ROGUE_FALL, R.life, tau)) * along * Math.exp(-(l * l) / (R.width * R.width));
}

// The waves near land (wavefield.js): each wave's lead (rad) and strength at a place. FLD is null until an ocean with a world is
// made; where the field says the sea is open sea, none of it runs and the numbers are what they always were, bit for bit.
let FLD = null;
const LEAD = new Float64Array(ALL_WAVES.length), GAIN = new Float64Array(ALL_WAVES.length);
function fieldIn() {            // fills LEAD and GAIN for the local (x, z) in NUM[0] and NUM[1]
  const f = FLD.atIn(); NUM[0] = f[9]; NUM[1] = SWELL * f[3]; brokeIn(); const b = NUM[0], L = f[3] * b, S = f[8] * b;
  LEAD[0] = f[0]; LEAD[1] = f[1]; LEAD[2] = f[2]; LEAD[5] = f[4]; LEAD[6] = f[5]; LEAD[7] = f[6];
  GAIN[0] = GAIN[1] = GAIN[5] = GAIN[6] = GAIN[7] = L; GAIN[2] = f[7] * b; GAIN[3] = GAIN[4] = S; if (SEA === ALL_WAVES) GAIN[FIELD_WAVES] = GAIN[FIELD_WAVES + 1] = L * hills(f[9], f[3]);   // (nobody asks for the hills' strength while there are none)
  return f;
}
// Find the undisplaced grid point that ends up above world (x, z). Returns it in SRC (and true where the waves are changed by land:
// LEAD and GAIN then hold their numbers at that point).
const SRC = new Float64Array(2);
function solveSource(x, z, t) { NUM[0] = x; NUM[1] = z; NUM[2] = t; return solveIn(); }
function solveIn() {
  const x = NUM[0], z = NUM[1], t = NUM[2];
  let px = x, pz = z; const near = FLD !== null && FLD.nearIn(), n = SEA.length;
  for (let it = 0; it < 3; it++) {
    let ox = 0, oz = 0;
    if (near) {
      NUM[0] = px; NUM[1] = pz; fieldIn();
      for (let i = 0; i < n; i++) {
        const w = SEA[i], c = Math.cos(w.k * (w.dx * px + w.dz * pz) - w.w * t + w.ph + LEAD[i]) * w.Ah * GAIN[i];
        ox += w.dx * c; oz += w.dz * c;
      }
    } else for (const w of SEA) {
      const c = Math.cos(w.k * (w.dx * px + w.dz * pz) - w.w * t + w.ph) * w.Ah;
      ox += w.dx * c; oz += w.dz * c;
    }
    px = x - ox; pz = z - oz;
  }
  SRC[0] = px; SRC[1] = pz;
  if (near) { NUM[0] = px; NUM[1] = pz; fieldIn(); }
  return near;
}
function heightAt(x, z, t) { return waveAt(x, z, t) + TIDE.y; }   // the sea as it is: the tide's level and the waves on it
function waveAt(x, z, t) { NUM[0] = x; NUM[1] = z; NUM[2] = t; waveIn(); return NUM[0]; }
function heightIn() { waveIn(); NUM[0] += TIDE.y; }   // heightAt with its numbers in NUM (regs.js)
function waveIn() {
  const x = NUM[0], z = NUM[1], t = NUM[2], near = solveIn();
  let y = 0;
  if (near) for (let i = 0; i < SEA.length; i++) { const w = SEA[i]; y += w.A * GAIN[i] * Math.sin(w.k * (w.dx * SRC[0] + w.dz * SRC[1]) - w.w * t + w.ph + LEAD[i]); }
  else for (const w of SEA) y += w.A * Math.sin(w.k * (w.dx * SRC[0] + w.dz * SRC[1]) - w.w * t + w.ph);
  NUM[0] = ROGUE.amp > 0 ? y + rogueAt(x, z, t) : y;
}
function normalAt(x, z, t, out = new THREE.Vector3()) {
  if (FLD !== null && FLD.near(x, z)) {   // near land: the slope of the water that is there (its waves turn, so no one formula has it)
    const e = 0.4, dx = (waveAt(x + e, z, t) - waveAt(x - e, z, t)) / (2 * e), dz = (waveAt(x, z + e, t) - waveAt(x, z - e, t)) / (2 * e);
    return out.set(-dx, 1, -dz).normalize();
  }
  solveSource(x, z, t);
  let jxx = 1, jzz = 1, jxz = 0, sx = 0, sz = 0;
  for (const w of SEA) {
    const f = w.k * (w.dx * SRC[0] + w.dz * SRC[1]) - w.w * t + w.ph, s = Math.sin(f), c = Math.cos(f), q = w.k * w.Ah * s;
    jxx -= w.dx * w.dx * q; jzz -= w.dz * w.dz * q; jxz -= w.dx * w.dz * q;
    sx += w.dx * w.k * w.A * c; sz += w.dz * w.k * w.A * c;
  }
  // cross(dP/dz0, dP/dx0)
  return out.set(sz * jxz - jzz * sx, jzz * jxx - jxz * jxz, jxz * sx - sz * jxx).normalize();
}

// the field (wavefield.js) and the swell's amplitude join every program that has WAVE_GLSL
const WAVE_GLSL = /* glsl */`
  ${WAVEFIELD_GLSL}
  #define NW ${ALL_WAVES.length}
  uniform vec4 uWaveA[NW];   // dir.x, dir.z, k, amplitude
  uniform vec2 uWaveB[NW];   // omega, horizontal amplitude
  uniform float uWavePh[NW]; // the phase each wave has gained at local zero (origin.js; 0 at home): the last term of the phase
  uniform float uT;
  uniform vec4 uRogueA;      // rogue wave: start x, start z, dir.x, dir.z
  uniform vec4 uRogueB;      // start time, speed, amplitude (0 = none), life
  uniform vec4 uRogueC;      // shape: face length, back length, crest half length, trough share (rogue.js)
  #ifdef TW_ZONE_TINT
  uniform int uWaveN;        // waves in use: the storm swells (last in the list, amplitude 0 in fair weather) are skipped until they build
  #define TW_WAVE_END if (i >= uWaveN) break;
  #else
  #define TW_WAVE_END
  #endif
`;

// ───────────────────────────── The hull in the water ─────────────────────────────
// The player's boat as the water sees it (createBoat fills these every frame): the world-to-boat matrix, the hull's
// stations (ship.js hullMaskProfile) and her motion. The sea, its foam and glow, the wake and the night sparks are never
// drawn inside the hull (any tier, any camera: on deck, in the cockpit, below deck); where hull and water meet there is a
// thin foam ring; and the hull makes her own waves: the bow wave, the pressure wave along her sides that grows with
// speed (crest at the bow, trough amidships, a crest again at the stern), the stern wave and the churn behind her.
export const HULL = {
  uHullInv: { value: new THREE.Matrix4() },
  uHull: { value: Array.from({ length: HULL_MASK_N }, () => new THREE.Vector4()) },
  uHullZ: { value: new THREE.Vector4(0, 1, 0, 0) },      // stern z, bow z, on (0 / 1), speed m/s (signed)
  uHullM: { value: new THREE.Vector4(0, 0, 1, 0) },      // heel (rad, + = port down), bow slam 0..1, size (1 = the sloop), how fast she turns (rad/s, + = to port)
};
// Other boats in the water (ocean.hulls, createHulls below): up to HULLX_N hulls near the focus get the same mask, the
// same foam where hull and water meet, and their own bow, side and stern waves. Their stations live in one small texture
// (a row per hull, read with linear filtering), so each costs four uniforms; water further than a hull's reach from its
// middle (uHullXC) skips it after one distance test.
const WAKE_FELT = 220;   // m from the focus: nearer than this another boat's track is kept, so that her wake can be crossed
export const HULLX_N = 3, HULLX_RANGE = 350;   // how many, and how far from the focus (m)
export const HULLX = {
  uHullXN: { value: 0 },                                                                    // slots in use (the highest + 1)
  uHullXInv: { value: Array.from({ length: HULLX_N }, () => new THREE.Matrix4()) },
  uHullXZ: { value: Array.from({ length: HULLX_N }, () => new THREE.Vector4(0, 1, 0, 0)) },   // as uHullZ
  uHullXM: { value: Array.from({ length: HULLX_N }, () => new THREE.Vector4(0, 0, 1, 0)) },   // as uHullM
  uHullXC: { value: Array.from({ length: HULLX_N }, () => new THREE.Vector4()) },             // middle x, z, reach squared (m2), glow 0..1 (night sparks, from her speed)
  uHullXTex: { value: null },                                                               // HULL_MASK_N x HULLX_N stations
};
{
  const tex = new THREE.DataTexture(new Uint16Array(HULL_MASK_N * HULLX_N * 4), HULL_MASK_N, HULLX_N, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  HULLX.uHullXTex.value = tex;
}
// How far above her sheer (m) a point still counts as inside her: the sea is never drawn over her deck, not even where a heeled
// or pitching hull has put the low rail under water (a cap of 0.35 m let it show over the deck from about 40 degrees of heel).
const HULL_TOP = 4.0;
export const HULL_GLSL = /* glsl */`
  #define HULL_TOP ${HULL_TOP.toFixed(1)}
  uniform mat4 uHullInv; uniform vec4 uHull[${HULL_MASK_N}]; uniform vec4 uHullZ, uHullM;
  #define NHX ${HULLX_N}
  uniform int uHullXN; uniform mat4 uHullXInv[NHX]; uniform vec4 uHullXZ[NHX], uHullXM[NHX], uHullXC[NHX]; uniform highp sampler2D uHullXTex;
  vec3 twHullLocal(vec3 w) { return (uHullInv * vec4(w, 1.0)).xyz; }
  // The hull station at boat-frame z: (half beam, sheer, keel, section power).
  vec4 twHullSt(float z) {
    float u = clamp((z - uHullZ.x) / (uHullZ.y - uHullZ.x), 0.0, 1.0) * ${(HULL_MASK_N - 1).toFixed(1)};
    int i = int(min(floor(u), ${(HULL_MASK_N - 2).toFixed(1)}));
    return mix(uHull[i], uHull[i + 1], u - float(i));
  }
  // The same for another boat (slot k): her row of the station texture.
  vec4 twHullXSt(int k, float z) {
    vec4 Z = uHullXZ[k];
    float u = clamp((z - Z.x) / (Z.y - Z.x), 0.0, 1.0);
    return texture2D(uHullXTex, vec2((u * ${(HULL_MASK_N - 1).toFixed(1)} + 0.5) / ${HULL_MASK_N.toFixed(1)}, (float(k) + 0.5) / ${HULLX_N.toFixed(1)}));
  }
  // Horizontal distance from the hull's side at this height (m): < 0 inside her. .y: the sheer there.
  // (st: her station at b.z; Z: stern z, bow z, on, speed.)
  vec2 twGapOf(vec3 b, vec4 st, vec4 Z) {
    float hb = st.x * pow(clamp((b.y - st.z) / max(st.y - st.z, 1e-3), 0.0, 1.0), st.w);
    float e = abs(b.x) - hb, ez = max(Z.x - b.z, b.z - Z.y);
    return vec2(ez > 0.0 ? max(e, ez) : e, st.y);
  }
  vec2 twHullGap(vec3 b) { return twGapOf(b, twHullSt(b.z), uHullZ); }
  // Her own waves: height (m) at boat-frame point b, whose gap from the hull side is g. A bow wave standing off the stem,
  // and the hull's transverse wave (wavelength 2 pi V^2 / g) along her sides, dying away from the hull and astern.
  float twWaveOf(vec3 b, float g, vec4 Z, vec4 M) {
    float V = max(Z.w, 0.0), K = M.z;
    if (V < 0.2 || g > 6.0 * K + 0.3 * V * V) return 0.0;
    float L = Z.y - Z.x, along = Z.y - b.z;                               // metres aft of the stem
    float lam = max(6.2832 * V * V / 9.81, 1.0);
    float A = min(0.018 * V * V, 0.32 * K) * smoothstep(0.2, 1.5, V);     // the size of her wave system
    float off = max(g, 0.0), fall = exp(-off / (0.35 * K + 0.12 * lam));
    float ship = smoothstep(12.2, 13.2, L);                               // 1 for a vessel over about 13 m (the schooner and up): she heaps up more water
    float ahead = smoothstep(-1.2 * K - 1.0, 0.35, along);                // nothing ahead of the stem (it rises over 2 m and more: over less than the sea's 1 m grid it stood up as one hard-edged glassy facet at her stem)
    float aft = 1.0 - smoothstep(L + 0.4 * lam, L + 1.4 * lam, along);    // and it runs out astern
    float side = 1.0 + clamp(M.x * clamp(b.x / (0.7 * K), -1.0, 1.0), -0.6, 0.6) * 1.4;   // the low side heaps up more water (eased across her middle line: a jump there drew a straight crease ahead of her stem and far astern)
    float tw = cos(6.2832 * along / lam) * fall * ahead * aft;
    // the bow wave proper: a ridge peeling off the stem at a little under the Kelvin angle
    float ridge = off - along * 0.42, bw = (1.0 + 0.3 * ship) * exp(-ridge * ridge / (0.08 * K + 0.02 * V + 0.34)) * exp(-along / (0.25 * L + 0.4)) * ahead;
    return A * side * (0.55 * tw + 0.9 * bw);
  }
  float twHullWave(vec3 b, float g) { return twWaveOf(b, g, uHullZ, uHullM); }
  // True when world point w is inside one of the other boats, below her deck (the sea, its foam and a wake are never drawn there).
  bool twInHullX(vec3 w) {
    for (int k = 0; k < NHX; k++) {
      if (k >= uHullXN) break;
      vec4 C = uHullXC[k], Z = uHullXZ[k]; vec2 d = w.xz - C.xy;
      if (Z.z < 0.5 || dot(d, d) > C.z) continue;
      vec3 b = (uHullXInv[k] * vec4(w, 1.0)).xyz; vec2 g = twGapOf(b, twHullXSt(k, b.z), Z);
      if (g.x < -0.015 && b.y < g.y + HULL_TOP) return true;
    }
    return false;
  }
  // The same for your own boat and the others together, up to top (m) over the sheer (hullcut.js, and the wakes below).
  bool twCut(vec3 w, float top) {
    if (uHullZ.z > 0.5) { vec3 b = twHullLocal(w); vec2 g = twHullGap(b); if (g.x < -0.015 && b.y < g.y + top) return true; }
    for (int k = 0; k < NHX; k++) {
      if (k >= uHullXN) break;
      vec4 C = uHullXC[k], Z = uHullXZ[k]; vec2 d = w.xz - C.xy; if (Z.z < 0.5 || dot(d, d) > C.z) continue;
      vec3 b = (uHullXInv[k] * vec4(w, 1.0)).xyz; vec2 g = twGapOf(b, twHullXSt(k, b.z), Z); if (g.x < -0.015 && b.y < g.y + top) return true;
    }
    return false;
  }
`;

const WATER_VERT = /* glsl */`
  ${WAVE_GLSL}
  ${HULL_GLSL}
  uniform vec3 uFocus;
  varying vec2 vP0;
  varying vec3 vWorld;
  varying vec3 vRogue;       // rogue wave: height 0..1, slope x, slope z
  varying vec4 vFA, vFB, vFC, vFG;   // the waves near land (wavefield.js), and the turn of the two longest
  varying vec3 vFlow; uniform sampler2D uFldP;        // the tidal stream (m/s), and which of its streamlines runs here
  #ifdef TW_ZONE_TINT
  uniform sampler2D uZoneS, uZoneM, uZoneD;   // colour multipliers by sea zone over the whole world (setZoneTint)
  uniform vec3 uZoneRect;                     // centre x, centre z, 1 / size
  uniform vec2 uOrgZone;                      // the wobble's phases at local zero (origin.js; 0 at home)
  varying vec3 vTintS, vTintM, vTintD; uniform float uMurk;
  #endif
  void main() {
    vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
    vec2 p0 = wp.xz;
    #ifdef TW_ZONE_TINT
    vec2 zuv = (p0 + vec2(sin(p0.y * 0.0043 + uOrgZone.x), sin(p0.x * 0.0037 + uOrgZone.y)) * 70.0 - uZoneRect.xy) * uZoneRect.z + 0.5;   // a slow wobble so zone edges are not ruler-drawn circles
    vTintS = texture2D(uZoneS, zuv).rgb; vTintM = texture2D(uZoneM, zuv).rgb; vTintD = texture2D(uZoneD, zuv).rgb;
    // (the tint multiplies the day's blue. Under cloud the sea is slate already, and the same numbers turned slate purple: there it only darkens)
    { const vec3 tw_g = vec3(0.02, 0.75, 0.23); float g = 0.95 * smoothstep(0.12, 0.5, sqrt(uMurk * 1.25)); vTintS = mix(vTintS, vec3(dot(vTintS, tw_g)), g); vTintM = mix(vTintM, vec3(dot(vTintM, tw_g)), g); vTintD = mix(vTintD, vec3(dot(vTintD, tw_g)), g); }
    #endif
    float dist = length(p0 - uFocus.xz);
    twField(p0); vFA = fldA; vFB = fldB; vFC = fldC; vFG = vec4(0.0); vFlow = vec3(fldW, uFldR.w > 0.5 && uTwFlow.x != 0.0 ? texture2D(uFldP, (p0 - uFldR.xy) * uFldR.z + 0.5).r : 0.0);
    if (abs(fldA.x) + abs(fldA.y) > 0.01) {   // how the leads of the two longest fair-weather waves change along x and z: their crests' turn
      vec4 k = fldA, kb = fldB, kc = fldC; vec2 e = vec2(6.0, 0.0);
      twField(p0 + e.xy); vec2 x1 = fldA.xy; twField(p0 - e.xy); vec2 x0 = fldA.xy; twField(p0 + e.yx); vec2 z1 = fldA.xy; twField(p0 - e.yx); vec2 z0 = fldA.xy;
      vFG = vec4(x1.x - x0.x, z1.x - z0.x, x1.y - x0.y, z1.y - z0.y) / 12.0; fldA = k; fldB = kb; fldC = kc;
    }
    for (int i = 0; i < NW; i++) {
      TW_WAVE_END
      vec4 a = uWaveA[i]; vec2 b = uWaveB[i];
      // Short waves fade out of the geometry where the grid gets coarse (shading keeps them).
      float fade = (1.0 - smoothstep(10.0, 22.0, dist * a.z / 6.2832)) * (1.0 - smoothstep(2600.0, 4200.0, dist));   // and everything flattens towards the horizon, where the haze has taken over
      float f = a.z * dot(a.xy, p0) - b.x * uT + uWavePh[i] + twPh(i); fade *= twAm(i);
      wp.xz += a.xy * (b.y * cos(f) * fade);
      wp.y += a.w * sin(f) * fade;
    }
    vRogue = vec3(0.0);
    float rTau = uT - uRogueB.x;
    if (uRogueB.z > 0.0 && rTau > 0.0 && rTau < uRogueB.w) {
      vec2 rr = wp.xz - uRogueA.xy;
      float rs = dot(rr, uRogueA.zw) - uRogueB.y * rTau, rl = rr.x * uRogueA.w - rr.y * uRogueA.z;
      vec4 rc = uRogueC.x > 0.0 ? uRogueC : vec4(${ROGUE_FRONT.toFixed(1)}, ${ROGUE_BACK.toFixed(1)}, ${ROGUE_WIDTH.toFixed(1)}, 0.0);   // (a material without the uniform draws the plain shape)
      float rw = rs > 0.0 ? rc.x : rc.y, rw2 = rc.z * rc.z;
      float rt = smoothstep(0.0, ${ROGUE_RISE.toFixed(1)}, rTau) * (1.0 - smoothstep(uRogueB.w - ${ROGUE_FALL.toFixed(1)}, uRogueB.w, rTau)) * exp(-rl * rl / rw2);
      float rg = rt * exp(-rs * rs / (rw * rw));
      float rh = uRogueB.z * rg;
      vec2 rSlope = (uRogueA.zw * (-2.0 * rs / (rw * rw)) + vec2(uRogueA.w, -uRogueA.z) * (-2.0 * rl / rw2)) * rh;
      if (rc.w > 0.0) {   // a wall of water: the hollow that runs ahead of it
        float tl = ${ROGUE_TROUGH_LEN.toFixed(1)} * rc.x, tu = (rs - ${ROGUE_TROUGH_AT.toFixed(1)} * rc.x) / tl, th = -uRogueB.z * rc.w * rt * exp(-tu * tu);
        rh += th;
        rSlope += (uRogueA.zw * (-2.0 * tu / tl) + vec2(uRogueA.w, -uRogueA.z) * (-2.0 * rl / rw2)) * th;
      }
      wp.y += rh;
      vRogue = vec3(rg, rSlope);
    }
    if (uHullZ.z > 0.5 && uHullZ.w > 0.2) {   // the boat's own waves (look only: the sailing reads heightAt, which has none of this)
      vec3 hb = twHullLocal(wp);
      wp.y += twHullWave(hb, twHullGap(hb).x);
    }
    for (int k = 0; k < NHX; k++) {   // and the other boats' (ocean.hulls)
      if (k >= uHullXN) break;
      vec4 XC = uHullXC[k], XZ = uHullXZ[k]; vec2 xd = wp.xz - XC.xy;
      if (XZ.z < 0.5 || XZ.w < 0.2 || dot(xd, xd) > XC.z) continue;
      vec3 xb = (uHullXInv[k] * vec4(wp, 1.0)).xyz;
      wp.y += twWaveOf(xb, twGapOf(xb, twHullXSt(k, xb.z), XZ).x, XZ, uHullXM[k]);
    }
    vP0 = p0; vWorld = wp;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }`;

// Look-only patterns that a shift of the origin cannot move, and that are exactly what they always were at home (origin.js,
// Phase 11). Every noise, texture or ripple read at a place on the water keeps its frequency and is read at local p plus an
// offset uNzO[i] the CPU works out from the origin in float64: the origin times the frequency, wrapped into one period of the
// pattern (nzWrap; exactly 0 at home). A noise lattice has no period, so it is read on one that wraps every nzPeriod(s)
// cells centred on 0 (twNoiseW): across the home sea (NZ_REACH m either way) the wrap does nothing and twNoiseW is twNoise.
//   nz('p', 0.11, '+ uWindDir * uT * 0.35')  ->  twNoiseW((p) * 0.11 + uWindDir * uT * 0.35 + uNzO[0], vec2(3606.0, 3606.0))
//   nz('wq', [3.4, 0.9], '', 'wind')          ->  per-axis frequencies, read in the wind's frame (across, along the wind)
//   nzAt(a, b, Pa, Pb, frame)                 ->  'uNzO[i]': the offset of a pattern of period Pa, Pb at frequencies a, b
//                                                 (a texture: P = 1; a cos(): P = 2 pi)
// Sites are shared by every shader that reads the same pattern; NZ_DECL declares the array (once per program).
const g1 = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
const NZ_MAX = 64;
const NZ_SITES = [], NZ_KEY = new Map();
export const NZ_O = { value: new Float32Array(NZ_MAX * 2) };   // the uNzO uniform: every shader that reads a site shares it
const NZ_WX = Math.fround(Math.sin(WIND_DIR)), NZ_WZ = Math.fround(Math.cos(WIND_DIR));   // uWindDir, as the GPU has it
function nzSet(i) {
  const s = NZ_SITES[i], OX = ORIGIN.x, OZ = ORIGIN.z;
  const qx = s.frame === 'wind' ? OX * NZ_WZ - OZ * NZ_WX : OX, qz = s.frame === 'wind' ? OX * NZ_WX + OZ * NZ_WZ : OZ;
  NZ_O.value[i * 2] = nzWrap(Math.fround(s.a) * qx, s.Pa); NZ_O.value[i * 2 + 1] = nzWrap(Math.fround(s.b) * qz, s.Pb);
}
/** The registered sites, read only (tests/region/origin-trace.mjs): { a, b, Pa, Pb, frame }, index i is uNzO[i]. */
export const nzSites = () => NZ_SITES.map((x) => ({ ...x }));
export function nzAt(a, b, Pa, Pb, frame = 'xz') {
  const key = [a, b, Pa, Pb, frame].join();
  let i = NZ_KEY.get(key);
  if (i === undefined) {
    i = NZ_SITES.length;
    if (i >= NZ_MAX) throw new Error(`More than ${NZ_MAX} look-only patterns read on the water: raise NZ_MAX in ocean.js.`);
    NZ_SITES.push({ a, b, Pa, Pb, frame }); NZ_KEY.set(key, i); nzSet(i);
  }
  return `uNzO[${i}]`;
}
export function nz(p, s, off = '', frame = 'xz', fn = 'twNoiseW') {
  const arr = Array.isArray(s), [a, b] = arr ? s : [s, s], Pa = nzPeriod(a), Pb = nzPeriod(b);
  return `${fn}((${p}) * ${arr ? `vec2(${g1(a)}, ${g1(b)})` : g1(a)}${off ? ' ' + off : ''} + ${nzAt(a, b, Pa, Pb, frame)}, vec2(${g1(Pa)}, ${g1(Pb)}))`;
}
const CAU2 = Math.fround(0.036) * Math.fround(1.31);   // the caustics' second texture scale, as the GPU forms it
export const NZ_DECL = `
#ifndef TW_NZO
#define TW_NZO
uniform vec2 uNzO[${NZ_MAX}];
#endif
`;
onShift(() => { for (let i = 0; i < NZ_SITES.length; i++) nzSet(i); }, 'ocean noise');
const NOISE_GLSL = /* glsl */`
  // (scaled down before the fract, so it stays random far from the origin: the old form lost its low bits beyond a few km and the sparkles
  //  lined up in vertical streaks)
  float twHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float twNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(twHash(i), twHash(i + vec2(1, 0)), f.x), mix(twHash(i + vec2(0, 1)), twHash(i + vec2(1, 1)), f.x), f.y);
  }
  // twNoise on a lattice that wraps every P cells (P whole and even), centred on 0: for cells in [-P/2, P/2) it is twNoise
  // exactly, and with nz()'s offset a shift of the origin leaves it as it was (nz() above writes these calls).
  float twNoiseW(vec2 p, vec2 P) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    i -= P * floor((i + 0.5 * P) / P);
    vec2 j = i + 1.0; j -= P * step(0.5 * P, j);
    return mix(mix(twHash(i), twHash(vec2(j.x, i.y)), f.x), mix(twHash(vec2(i.x, j.y)), twHash(j), f.x), f.y);
  }
  ${NZ_DECL}`;

// Rain on the sea (the surface from above here, and from below in dive.js). A few jittered grids of cells; each cell takes
// a drop now and then (more cells as the rain gets harder), at a new spot every time, and the drop throws up a splash and
// two rings that widen and die. Nothing is simulated or stored: it is a pure function of place and time, one drop per
// cell and layer, so its cost does not grow with the rain.
//   twRain(q, t, k, fp): q world xz (m), t time, k 0..1 how hard it rains, fp the pixel's footprint on the water (m).
//   Returns xy: the slope of the rings (add it to the surface slope), z: their crests 0..1, w: the splashes 0..1.
//   Rings finer than a pixel are drawn a pixel wide and fainter, and fade out before they could shimmer.
export const RAIN_GLSL = /* glsl */`${NZ_DECL}
  vec3 twRainHash(vec2 c) { vec3 q = fract(vec3(c.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
  vec4 twRain(vec2 q, float t, float k, float fp) {
    vec4 acc = vec4(0.0);
    for (int i = 0; i < 3; i++) {
      // cells of 0.8, 1.25 and 0.45 m: the fine layer joins in as the rain gets heavy
      float sc = i == 0 ? 1.25 : (i == 1 ? 0.8 : 2.2);
      // (the origin's offset for this layer, and its cells wrap far out: a shift of the origin moves no drop; origin.js)
      vec2 rO = i == 0 ? ${nzAt(1.25, 1.25, nzPeriod(1.25), nzPeriod(1.25))} : (i == 1 ? ${nzAt(0.8, 0.8, nzPeriod(0.8), nzPeriod(0.8))} : ${nzAt(2.2, 2.2, nzPeriod(2.2), nzPeriod(2.2))});
      float RP = i == 0 ? ${g1(nzPeriod(1.25))} : (i == 1 ? ${g1(nzPeriod(0.8))} : ${g1(nzPeriod(2.2))});
      float dens = i == 2 ? smoothstep(0.35, 1.0, k) * 0.9 : 0.15 + 0.85 * k;
      float fine = fp * sc;                                       // the pixel in cell units
      if (dens <= 0.0 || fine > 0.3) continue;
      vec2 rp = q * sc + float(i) * 17.3 + rO, rc = floor(rp);
      rc -= RP * floor((rc + 0.5 * RP) / RP);
      vec3 h0 = twRainHash(rc + float(i) * 5.1);
      float tt = t * (1.35 + 0.6 * h0.x) + h0.y * 9.0, n = floor(tt), ph = tt - n;
      vec3 h1 = twRainHash(rc + n * vec2(7.13, 3.71) + 11.0);   // this drop: where in the cell, and whether it falls at all
      if (h1.z > dens) continue;
      vec2 dv = fract(rp) - (0.31 + 0.38 * h1.xy);
      float d = length(dv), R = 0.02 + 0.16 * ph * (1.6 - 0.6 * ph);   // small rings (at most about 0.2 m)
      float w0 = 0.009 + 0.01 * ph, w = max(w0, 0.8 * fine);            // and thin
      float keep = (w0 / w) * (1.0 - smoothstep(0.12, 0.3, fine)), fade = (1.0 - ph) * (1.0 - ph) * keep;
      float x1 = (d - R) / w, g1 = exp(-x1 * x1);
      float x2 = (d - R * 0.52) / w, g2 = exp(-x2 * x2) * 0.55 * smoothstep(0.12, 0.3, ph);   // the second ring follows the first
      acc.xy -= dv / max(d, 1e-3) * ((x1 * g1 + x2 * g2) * 2.0 * fade);
      acc.z += (g1 + g2) * fade;
      // the splash: a bright point for the first tenth of the drop's life, and the small crown standing round it
      float born = 1.0 - smoothstep(0.0, 0.16, ph);
      acc.w += ((1.0 - smoothstep(0.0, max(0.025, fine), d)) + 0.6 * exp(-x1 * x1 * 0.5) * step(ph, 0.16)) * born * keep;
    }
    return acc;
  }
`;

const WATER_FRAG = /* glsl */`
  #define TW_FIELD_VARYING
  ${WAVE_GLSL}
  ${surfWaterGlsl()}
  ${NOISE_GLSL}
  ${SEA_DETAIL_GLSL}
  ${FOAM_GLSL}
  ${HULL_GLSL}
  ${RAIN_GLSL}
  ${SKY_GLSL}
  ${HAZE_GLSL}
  ${GUST_GLSL}
  ${CLOUD_GLSL}
  ${FAR_SHADOW_GLSL}
  uniform vec4 uAurora;
  ${AURORA_SEA_GLSL}
  // What the water mirrors besides the sky (reflect.js): the mirrored pass's picture, the matrix that finds a point of
  // the flat sea in it, and its strength (0 = none: off, or the camera is under water).
  uniform sampler2D uReflTex; uniform mat4 uReflMat; uniform float uReflK;
  // What lies under the water (post.js, SHARED.grab): the scene as drawn before the sea, colour and depth, so the water can
  // show it bent by the waves and tinted by the real depth of water along each ray. uGrabInfo.x 0: no copy (see-through as before).
  uniform sampler2D uGrabTex; uniform highp sampler2D uGrabDepth; uniform float uTwClarity; uniform vec3 uUwShallow, uUwDeep; uniform vec2 uGrabPx; uniform vec4 uGrabInfo;
  float twViewZ(float d) { return uGrabInfo.y * uGrabInfo.z / (uGrabInfo.z - d * (uGrabInfo.z - uGrabInfo.y)); }
  vec3 twToSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
  // The key light's own shadow map (farshadow.js hands it over): the boat's and the shore's shadows lie on the water too.
  uniform sampler2D uShTex; uniform mat4 uShMat; uniform vec3 uShInfo;   // 1 / map size, map there (0 / 1), how strong shadows on the water are (follows the key light)
  vec3 twToLin(vec3 c) { c = max(c, 0.0); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
  float twShTap(vec2 uv, float z) { return step(z, dot(texture2D(uShTex, uv), vec4(5.9371814e-8, 1.5199184e-5, 3.8909912e-3, 0.99609375))); }
  float twShLerp(vec2 uv, float z) {
    float t = uShInfo.x; vec2 q = uv / t - 0.5, f = fract(q), c = (floor(q) + 0.5) * t;
    return mix(mix(twShTap(c, z), twShTap(c + vec2(t, 0.0), z), f.x), mix(twShTap(c + vec2(0.0, t), z), twShTap(c + vec2(t, t), z), f.x), f.y);
  }
  // 1 lit .. 0 shaded; four soft taps. wide (in texels) > 0: a shadow cast from far off, soft-edged; eight plain taps on a turned
  // spiral (half the reads), turned from place to place by a (rad), so its edge breaks up into flecks and never shows as a second edge
  float twNearShadow(vec3 wp, float wide, float a) {
    if (uShInfo.y < 0.5) return 1.0;
    vec4 q4 = uShMat * vec4(wp, 1.0); vec3 q = q4.xyz / q4.w;
    vec2 e = abs(q.xy - 0.5);
    if (max(e.x, e.y) > 0.495 || q.z >= 1.0 || q.z <= 0.0) return 1.0;
    float z = q.z - 0.0009, t = uShInfo.x * 1.25;
    if (wide > 1.5) {
      // (every other tap of the spiral first: where those four agree, all in the light or all in shade as on nearly all of the sea, the other four are left out)
      const mat2 G = mat2(-0.7374, 0.6755, -0.6755, -0.7374), G2 = G * G; float s = 0.0; vec2 d0 = vec2(cos(a), sin(a)) * uShInfo.x * wide, d = G * d0;   // (the golden angle)
      for (int i = 0; i < 4; i++) { s += twShTap(q.xy + d * sqrt((float(i) * 2.0 + 1.5) * 0.125), z); d = G2 * d; }
      if (s < 0.5 || s > 3.5) return s * 0.25;
      d = d0; for (int i = 0; i < 4; i++) { s += twShTap(q.xy + d * sqrt((float(i) * 2.0 + 0.5) * 0.125), z); d = G2 * d; }
      return s * 0.125;
    }
    return 0.25 * (twShLerp(q.xy + vec2(-t, -t), z) + twShLerp(q.xy + vec2(t, -t), z) + twShLerp(q.xy + vec2(-t, t), z) + twShLerp(q.xy + vec2(t, t), z));
  }
  uniform vec3 uSun, uShallow, uMid, uDeep, uFoam;
  uniform vec4 uStormSea, uStormSea2;   // the nearest squall (stormsky.js, squalls.js)
  uniform float uDive, uChop, uRain, uCap, uMurk;   // weather: ripple strength (1), rain rings (0), extra whitecaps (0), opaque storm water (0)
  uniform float uKelp;               // 1 where kelp may be in sight (SHARED.kelpK)
  uniform float uWarm;               // 0..1: warm, cloudy water (after an eruption; ocean.setWarmCloudy)
  uniform float uNight;              // 0 day .. 1 night (the key light is the moon)
  uniform float uSeaKey;             // how brightly sun, moon and sky light the bottom, 1 at noon (sky brightness; the dive view and the reefs' dark read by it)
  uniform float uWind, uKeyK;        // wind strength (1 = the fair 7 m/s breeze); key light strength 0..1 (0 where sun and moon swap)
  uniform vec3 uCaustic;             // caustic light colour times strength (shared with the seabed)
  uniform sampler2D uNoiseTex;       // tiling smooth noise: r, g two noises; b, a the slope of r (mipmapped, so it calms with distance)
  uniform sampler2D uDepthTex;
  uniform vec3 uDepthRect;   // centre x, centre z, size (0 = no depth data yet)
  uniform sampler2D uDepthTex2;
  uniform vec3 uDepthRect2;  // the coarse far map, used outside the near one
  uniform sampler2D uDepthSoft;   // the far map again, blurred about 150 m wide: what the water is coloured by
  float depthDecode(float v) { return v * v * 82.0 - 2.0; }   // matches DEPTH_RANGE in the baker
  uniform vec2 uWindDir;
  // The origin (origin.js) as the patterns turned off the axes see it, from the CPU in float64 (all 0 at home): uOrgRip the
  // three ripples' phases at local zero, uSdLace the offsets of the sea surface pass's lace (xy, mod its tile) and streaks (zw).
  // (The noises and textures read at a place take uNzO: nz() above.)
  uniform vec3 uOrgRip; uniform vec4 uSdLace;
  uniform vec3 uGlint, uSkyCol, uFogCol, uBioCol;
  uniform float uSkyK, uFogNear, uFogFar, uStars, uBio;
  uniform vec4 uBioPts[2];
  uniform vec4 uTwLampPos[${LAMP_COUNT}];
  uniform vec3 uTwLampCol[${LAMP_COUNT}];
  varying vec2 vP0;
  varying vec3 vWorld;
  varying vec3 vRogue;
  varying vec4 vFA, vFB, vFC, vFG; varying vec3 vFlow;
  uniform vec4 uSpout, uSpoutB;   // waterspout marks: x, z, spot radius, darkness; spin, streaks, spray ring
  #ifdef TW_ZONE_TINT
  varying vec3 vTintS, vTintM, vTintD;
  #endif
  // One wave's whitecaps: wave c with the two it runs with, o1 and o2. x: how much of the water here is white now; y: how old the
  // foam is, 0 (just broken) .. 1 (gone). thr: how high (against the swell) a crest must stand to break; life: seconds it lasts;
  // surf: how readily this wave breaks on the bottom (the field knows where the depth is breaking the swell). bow: how far (rad) the
  // breaking edge runs ahead of the crest or lags it here, so it is never the ruled line the crest itself is.
  float twWaveAt(int i, vec2 p, float t) { vec4 a = uWaveA[i]; return a.w * twAm(i) * sin(a.z * dot(a.xy, p) - uWaveB[i].x * t + uWavePh[i] + twPh(i)); }
  vec2 twCap(int c, int o1, int o2, vec2 p, float thr, float life, float surf, float fp, float bow) {
    vec4 a = uWaveA[c]; float w = uWaveB[c].x, T = 6.2831853 / w;
    float ag = mod(1.85 + bow - (a.z * dot(a.xy, p) - w * uT + uWavePh[c] + twPh(c)), 6.2831853) / w, tc = uT - ag;   // (1.85: it spills a little ahead of the very top)
    float u = ag / T; surf *= step(0.05, fldC.w);
    if (u > 0.97 || ag > life * 5.0) return vec2(0.0, u);                                     // its foam is gone
    float hi = (a.w * twAm(c) + twWaveAt(o1, p, tc) + twWaveAt(o2, p, tc)) / max(uFldS, 0.12);
    if (hi * 0.5 + 0.8 < thr && surf == 0.0) return vec2(0.0, u);                            // too low to break: most of the sea
    float pt = textureLod(uFoamTex, (p + uWindDir * (3.7 * tc)) * 0.00390625, log2(max(fp, 1.0))).r;              // which stretch of the crest breaks
    float on = smoothstep(thr, thr + 0.28, hi * 0.5 + pt * 0.8);
    on = max(on, surf * smoothstep(0.25, 0.8, fldC.w + (pt - 0.5) * 0.3));
    return vec2(on * smoothstep(0.0, 0.07, u) * exp(-ag / life) * (1.0 - smoothstep(0.6, 0.97, u)), u);
  }
  // The foam a hull makes (her own boat frame b, gap g from her side; Z, M as uHullZ, uHullM; st0: the half breadth of her
  // transom; st1: her half breadth 12 % aft of the stem; fc: the foam pattern here, fp the pixel's size). Returns x: solid foam, y: lace, z: all of it (for the night glow),
  // w: how much the water right against her side is darkened. rag: large patches of the foam pattern, about -1 .. 1.
  vec4 twHullFoam(vec3 b, float g, vec4 Z, vec4 M, float st0, float st1, float fc, float rag, float fp) {
    float V = abs(Z.w), K = M.z, L = Z.y - Z.x, along = Z.y - b.z, in0 = step(-0.05, g), go = max(g, 0.0);
    // along her side: a soft skirt of broken water, none when she lies still, thinning toward the stern
    float shp = smoothstep(12.2, 13.2, L), sideW = (0.10 + 0.10 * V) * sqrt(K) * (1.0 + 0.7 * shp * (K - 1.0)), sideK = (smoothstep(1.2, 5.0, V) * (1.0 - 0.6 * smoothstep(0.3 * L, L, along)) + 0.5 * M.y) * exp(-go / (sideW + 0.02))
      * smoothstep(-0.6, 0.3, along);
    // turning hard: her quarter is swept sideways through the water, and shoves it up white on that side; it closes in swirls on the other
    float sweep = M.w * b.z * clamp(b.x / (0.3 * K), -1.0, 1.0), sw = smoothstep(0.35, 1.5, abs(sweep));
    sideK = max(sideK, sw * (sweep > 0.0 ? 0.95 * exp(-go / (0.12 + 0.35 * sw)) : 0.62 * exp(-go / (0.3 + 0.7 * sw))) * smoothstep(-0.6, 0.3, along) * smoothstep(-0.8, 0.2, b.z - Z.x));
    // the bow wave's breaking edge: a plume that starts at the stem and leaves her side as it goes aft, with the water it has
    // torn up lying between it and her. How much is by her speed for her length (a brig ghosting along makes none) and by how
    // full her bow is (st1: her half breadth an eighth of the way aft): a sharp bow slices, a bluff one shoves.
    float full = clamp(st1 / (0.055 * L), 0.6, 1.7), ship = smoothstep(12.2, 13.2, L), run = smoothstep(0.10 - 0.03 * ship, 0.42 - 0.11 * ship, V / sqrt(9.81 * L)) * full * smoothstep(-0.2, 0.3, Z.w), aftK = max(along, 0.0);
    // (its line bends aft as it leaves her and wanders with the water's own patches, never a ruled V)
    float ridge = go - along * 0.42 / (1.0 + 0.6 * aftK / L) + rag * (0.5 * K + 0.22 * aftK) * smoothstep(0.0, 1.5, aftK), rw = (0.05 * K + 0.035 * V) * (1.0 + 2.2 * ship * (K - 0.6)) + 0.012 * aftK * aftK / (1.0 + 1.5 * ship * (K - 1.0));
    float bowK = exp(-ridge * ridge / rw) * exp(-aftK / ((0.22 + 0.08 * ship) * L * (0.5 + 0.5 * run) + 0.4)) * min(run * (1.25 + 0.35 * ship), 1.1) * smoothstep(-0.45, 0.1, along);
    bowK = max(bowK, (0.52 + 0.16 * ship) * run * smoothstep(0.3, -0.3 - 0.12 * aftK, ridge) * exp(-aftK / (0.30 * L)) * exp(-go / (0.35 * K + 0.25 * V)) * smoothstep(-0.2, 0.3, along));
    bowK = max(bowK, M.y * exp(-max(along, 0.0) / (0.16 * L + 0.3)) * exp(-go / (0.8 * K + 0.1)) * smoothstep(-0.9, 0.25, along));
    if (ship > 0.0) {   // a ship's length: the wave along her side breaks where it crests, and a second roll of white peels off her quarter
      float lam = max(0.64 * V * V, 1.0), cr = 0.5 + 0.5 * cos(6.2832 * along / lam), qa = along - 0.84 * L, rq = go - max(qa, 0.0) * 0.40 + rag * (0.3 * K + 0.12 * max(qa, 0.0));
      bowK = max(bowK, ship * run * 0.62 * cr * cr * cr * exp(-go / (0.30 * K + 0.12 * V)) * smoothstep(0.3 * lam, 0.75 * lam, along) * smoothstep(-0.5, 0.5, b.z - Z.x));
      bowK = max(bowK, ship * min(run * 1.3, 1.0) * 0.85 * exp(-rq * rq / (0.12 * K + 0.05 * V)) * smoothstep(-0.02 * L, 0.05 * L, qa) * (1.0 - smoothstep(0.0, 0.10 * L, Z.x - b.z)));
    }
    float aftD = Z.x - b.z;                                                           // behind the transom
    float churnK = smoothstep(0.8, 3.5, V) * smoothstep(-1.5 * K, 0.35 * K, aftD) * exp(-max(aftD, 0.0) / (1.2 * K + 0.6 * V))
      * (1.0 - smoothstep(st0 * 0.7 + aftD * 0.18, st0 * 1.35 + aftD * 0.32 + 0.35, abs(b.x)));
    float solid = twFoam(fc, clamp(max(bowK * 0.9, sideK * 0.62), 0.0, 0.86) * in0, 0.14, fp), churn = twFoam(fc, clamp(churnK * 0.72, 0.0, 0.8), 0.20, fp);
    // her shadow side: the water right against the hull is a little darker (no sky reflection under the flare)
    float shade = 0.18 * (1.0 - smoothstep(0.0, 0.25 * K, g)) * in0;
    return vec4(solid * 0.95, churn * 0.85, max(solid, churn), shade);
  }
  void main() {
    vec2 p = vP0;
    // The hull: nothing of the sea inside her. hullG: how far this water is from her side (m); hullB: boat frame.
    float hullG = 1e3; vec3 hullB = vec3(0.0);
    if (uHullZ.z > 0.5) {
      hullB = twHullLocal(vWorld);
      vec2 hg = twHullGap(hullB);
      if (hg.x < -0.015 && hullB.y < hg.y + HULL_TOP) discard;
      hullG = hg.x;
    }
    // The other boats (ocean.hulls): the same mask; the nearest one in reach is kept for her waves' slope and her foam.
    float hullXG = 1e3; vec3 hullXB = vec3(0.0); int hullXK = -1;
    for (int k = 0; k < NHX; k++) {
      if (k >= uHullXN) break;
      vec4 XC = uHullXC[k], XZ = uHullXZ[k]; vec2 xd = vWorld.xz - XC.xy;
      if (XZ.z < 0.5 || dot(xd, xd) > XC.z) continue;
      vec3 xb = (uHullXInv[k] * vec4(vWorld, 1.0)).xyz;
      vec2 xg = twGapOf(xb, twHullXSt(k, xb.z), XZ);
      if (xg.x < -0.015 && xb.y < xg.y + HULL_TOP) discard;
      if (xg.x < hullXG) { hullXG = xg.x; hullXB = xb; hullXK = k; }
    }
    // Water colours, tinted by the sea zone under this very pixel (kelp green, trench blue...), so zones fade into each other in space.
    #ifdef TW_ZONE_TINT
    vec3 cShallow = uShallow * vTintS, cMid = uMid * vTintM, cDeep = uDeep * vTintD;
    #else
    vec3 cShallow = uShallow, cMid = uMid, cDeep = uDeep;
    #endif
    vec3 toCam = cameraPosition - vWorld;
    float camDist = length(toCam);
    vec3 V = toCam / camDist;
    float nearK = 1.0 - smoothstep(70.0, 260.0, camDist);

    float jxx = 1.0, jzz = 1.0, jxz = 0.0, sx = 0.0, sz = 0.0, h = 0.0;
    fldA = vFA; fldB = vFB; fldC = vFC;
    vec3 hillL = vec3(0.0);   // the hills of a full storm alone: their height here (m) and their slope
    vec2 sS = vec2(0.0);   // the slope of the short waves only (21 m and shorter): what the toon bands read
    // bendS: the slope the picture under the water is bent by. Each wave gives its share, held down where it would turn that picture back on
    // itself: how far one wave shifts it from one pixel to the next is its steepness x its wave number x the metres of shift, stretched by the
    // flat angle the sea is looked at (bendQ). Under BEND.fold for every wave, the look-up stays one to one: no loops, no contour lines.
    vec2 bendS = vec2(0.0); float bendQ = ${glf(BEND.max / BEND.fold)} * length(vWorld - cameraPosition) / max(cameraPosition.y - max(uTwSea, vWorld.y), 0.35);
    for (int i = 0; i < NW; i++) {
      TW_WAVE_END
      vec4 a = uWaveA[i]; vec2 b = uWaveB[i];
      float g = twAm(i), f = a.z * dot(a.xy, p) - b.x * uT + uWavePh[i] + twPh(i), s = sin(f), c = cos(f), q = a.z * b.y * g * s;
      jxx -= a.x * a.x * q; jzz -= a.y * a.y * q; jxz -= a.x * a.y * q;
      // the way the crest really runs here: the open sea's wave vector plus the turn of its lead (the longer waves near land)
      vec2 kv = a.z * a.xy + (i == 1 ? vFG.zw : i == 0 ? vFG.xy : i > 4 ? vFG.xy * (a.z / uWaveA[0].z) : vec2(0.0));
      float sl = a.w * g * c;
      sx += kv.x * sl; sz += kv.y * sl; h += a.w * g * s;
      if (i >= ${FIELD_WAVES}) hillL += vec3(a.w * g * s, kv * sl);
      bendS += kv * (sl / (${glf(1 / BEND.waves)} + bendQ * a.z * a.z * a.w * g));
      sS += a.xy * (a.z * sl * smoothstep(0.15, 0.45, a.z));
    }
    float pinch = 1.0 - (jxx * jzz - jxz * jxz);          // > 0 where the surface bunches up into crests

    // Fragment-only ripples: cat's-paw detail that gives the toon bands and glints something to bite on.
    float n1 = ${nz('p', 0.11, '+ uWindDir * uT * 0.35')};
    float gustN = ${nz('p', 0.018, '- uWindDir * uT * 0.12')};
    float gust = smoothstep(0.25, 0.75, gustN);
    // A squall on its way over: x the dark of the cloud on the sea, y the ruffled front that runs ahead of it, z the sea beaten by its rain.
    vec3 sqs = vec3(0.0);
    if (uStormSea.w > 0.0) {
      vec2 sq = vWorld.xz - uStormSea.xy; sq = vec2(dot(sq, uStormSea2.xy), dot(sq, vec2(uStormSea2.y, -uStormSea2.x)) / uStormSea2.w);
      float sr = length(sq), st = sr / uStormSea.z + (gustN - 0.5) * 0.10 + (n1 - 0.5) * 0.03;
      sqs = vec3(1.0 - smoothstep(0.80, 1.80, st), smoothstep(1.30, 1.02, st) * smoothstep(0.55, 0.95, st) * smoothstep(-0.35, 0.35, sq.x / max(sr, 1.0)), 1.0 - smoothstep(0.86, 1.02, sr / uStormSea2.z + (gustN - 0.5) * 0.12)) * uStormSea.w;
      sqs.y *= 0.45 + 0.55 * smoothstep(0.42, 0.60, gustN);   // (in paws, not a painted band)
    }
    // Seaway: the cat's-paws the boat feels (gusts.js). Inside one the water is ruffled (no glassy sheen, stronger ripples)
    // and darker (further down); the edge is broken up into blotches carried downwind, so a paw never reads as a stain.
    float paw = 0.0;
    if (uGustDir.z > 0.0 && camDist < 400.0) {   // (told from the deck only near by: far off a paw was a flat dark patch)
      // (the outline is warped by up to 25 m with slow noise, so a paw is lobed and ragged, never a clean ellipse, and inside
      //  it the ripples lie in darker streaks down the wind)
      vec2 gq = vWorld.xz - uGustDir.xy * uGustT * 0.6;   // (the paws' own clock: a co-op guest draws the host's outlines)
      vec2 gw = vWorld.xz + (vec2(${nz('gq', 0.009)}, ${nz('gq', 0.009, '+ 31.7')}) - 0.5) * 50.0;
      float pg = twGust(gw);
      if (pg > 0.0) {
        float pe = ${nz('gq', 0.045)} * 0.65 + ${nz('vWorld.xz', 0.13, '- uGustDir.xy * uGustT * 0.7')} * 0.35;
        vec2 ga = vec2(dot(gq, vec2(uGustDir.y, -uGustDir.x)), dot(gq, uGustDir.xy));   // across, along the wind
        float streak = twNoiseW(ga * vec2(${g1(GUST_STREAK[0])}, ${g1(GUST_STREAK[1])}) + uGustQ, vec2(${g1(nzPeriod(GUST_STREAK[0]))}, ${g1(nzPeriod(GUST_STREAK[1]))}));   // (+ uGustQ: the origin's offset in this frame, gusts.js)
        paw = smoothstep(0.03, 0.32, pg + (pe - 0.5) * 0.36 * (1.0 - 0.5 * pg)) * (0.7 + 0.3 * smoothstep(0.2, 0.8, streak));
        paw *= min(uGustDir.z, 1.0) * (1.0 - uDive) * (1.0 - smoothstep(100.0, 380.0, camDist));
      }
    }
    // The tidal stream (tidestream.js) shows as the water itself does: long smooth lanes lie along its streamlines between ruffled
    // water, part round an island and close again behind it, with broken threads of old foam gathered in them. What breaks them up
    // moves with the stream (two layers that take over from each other).
    float lane = 0.0, thread = 0.0, flowK = 0.0, rainFp = length(fwidth(vWorld.xz)), psiFp = fwidth(vFlow.z);   // (outside the branch: derivatives need every pixel)
    if (dot(vFlow.xy, vFlow.xy) > 0.0049 && camDist < 700.0) {   // (open sea, slack water: nothing more than this test)
      flowK = smoothstep(0.07, 0.26, length(vFlow.xy)) * (1.0 - smoothstep(300.0, 700.0, camDist)) * (1.0 - uDive);
      vec2 br = vec2(0.5); psiFp = min(psiFp / 480.0, 1.0);
      float brK = 1.0 - smoothstep(130.0, 200.0, camDist);      // (what breaks them up is too fine to tell further off)
      if (brK > 0.0) {
        float lod = log2(max(rainFp, 0.125)) + 2.0, ph = fract(uT / 28.0), w = 1.0 - abs(2.0 * ph - 1.0); vec2 q = p * 0.015625, d = vFlow.xy * 0.4375;
        br = mix(textureLod(uFoamTex, q - d * (fract(ph + 0.5) - 0.5) + vec2(0.296875, 0.578125), lod).ar, textureLod(uFoamTex, q - d * (ph - 0.5), lod).ar, w);
        br = mix(vec2(0.5), br, brK);
      }
      vec2 ln = textureLod(uFoamTex, vec2(vFlow.z / 480.0, 0.37), log2(max(psiFp * 256.0, 1.0))).ba;   // (two draws of one pattern: the lanes, and where the threads lie)
      lane = smoothstep(0.38, 0.70, ln.x * 0.7 + br.x * 0.3) * flowK;
      if (brK > 0.0) {
        float tq = abs(ln.y - 0.5 + (br.y - 0.5) * 0.10), tw = 0.05 + 0.07 * br.x;
        thread = (1.0 - smoothstep(tw * 0.4, tw + 6.0 * psiFp, tq)) * smoothstep(0.38, 0.62, br.y) * smoothstep(0.35, 0.65, br.x) * flowK * brK;
      }
    }
    // Light airs leave glassy patches between the cat's-paws; from a fair breeze up the whole sea is ruffled.
    float glassy = (1.0 - smoothstep(0.35, 0.85, uWind)) * (1.0 - smoothstep(0.24, 0.68, gustN + (n1 - 0.5) * 0.3)) * (1.0 - paw);
    glassy = max(glassy, lane * 0.9);
    float ruffle = (0.5 + 0.8 * gust + 0.9 * paw + 0.3 * flowK) * uChop * (1.0 - 0.88 * glassy);
    float ruffleK = 0.3 + 0.7 * smoothstep(0.35, 0.85, uWind) - 0.3 * glassy;   // sparkles need ripples (1 from a fair breeze up)
    vec2 w1 = uWindDir, w2 = vec2(uWindDir.x * 0.6 - uWindDir.y * 0.8, uWindDir.y * 0.6 + uWindDir.x * 0.8);
    vec2 w3 = vec2(uWindDir.x * 0.75 + uWindDir.y * 0.66, uWindDir.y * 0.75 - uWindDir.x * 0.66);
    // (+ uOrgRip: the phase each has gained at local zero, worked out from the origin by the CPU in float64; 0 at home)
    vec3 ripC = cos(vec3(dot(w1, p) * 2.1 - uT * 2.6 + n1 * 5.0 + uOrgRip.x, dot(w2, p) * 3.3 - uT * 3.4 + n1 * 7.0 + uOrgRip.y, dot(w3, p) * 1.25 - uT * 1.9 + n1 * 4.0 + uOrgRip.z)) * vec3(1.0, 0.7, 1.2);
    vec2 rip = w1 * ripC.x + w2 * ripC.y + w3 * ripC.z;
    { float s = 0.02 * min(ruffle, 1.6); vec3 b = ripC * s / (${glf(1 / BEND.ripples)} + bendQ * s * vec3(2.5, 2.8, 1.8)); bendS += w1 * b.x + w2 * b.y + w3 * b.z; }
    // Poor light (pk: 0 in fair weather, 1 under a closed sky): with no sun to draw the chop, the three plain ripples showed as one ruled
    // weave out to the horizon. They, and the two short waves of the set, come and go with the gusts there, and give out with distance.
    float pk = smoothstep(0.03, 0.26, uMurk), pkG = 0.0, pkB = 1.0;   // (pkB: and in patches some nine metres across, so no train of ripples runs on unbroken)
    if (pk > 0.0) { pkG = smoothstep(0.2, 0.8, gustN * 0.7 + n1 * 0.3); pkB = 0.35 + 1.3 * smoothstep(0.32, 0.68, n1); rip *= mix(1.0, (0.10 + 0.25 * pkG * pkG) * pkB * (1.0 - smoothstep(25.0, 170.0, camDist)), pk);
      vec2 off = sS * ((1.0 - (0.18 + 0.36 * pkG) * pkB * (1.0 - 0.7 * smoothstep(50.0, 260.0, camDist))) * pk); sS -= off; sx -= off.x; sz -= off.y; }
    rip *= 0.02 * ruffle;
    // Rain: rings and splashes on the water round the camera. Their slope joins the ripples, so the bands and the
    // reflections wobble with them; they fade out where a ring gets finer than a pixel.
    vec4 rain = vec4(0.0);   // (rainFp: worked out with the stream, above)
    if (uRain > 0.0 && camDist < 75.0) {
      rain = twRain(vWorld.xz, uT, uRain, rainFp) * (1.0 - smoothstep(30.0, 75.0, camDist));
      rip += rain.xy * 0.07;
    }
    sx += vRogue.y; sz += vRogue.z;
    // The slope of her own waves (bow wave, pressure wave): finite differences in the boat frame, turned to the world.
    if (hullG < 6.0 * uHullM.z + 0.3 * uHullZ.w * uHullZ.w && uHullZ.w > 0.2) {
      float e = 0.12 * sqrt(uHullM.z), h0 = twHullWave(hullB, hullG);
      vec3 bx = hullB + vec3(e, 0.0, 0.0), bz = hullB + vec3(0.0, 0.0, e);
      vec3 gb = vec3(twHullWave(bx, twHullGap(bx).x) - h0, 0.0, twHullWave(bz, twHullGap(bz).x) - h0) / e;
      vec3 gw = transpose(mat3(uHullInv)) * gb;
      sx += gw.x; sz += gw.z; bendS += gw.xz / (1.0 + bendQ * 0.3);
    }
    if (hullXK >= 0) {   // the same for the other boat in reach
      vec4 XZ = uHullXZ[hullXK], XM = uHullXM[hullXK];
      if (XZ.w > 0.2 && hullXG < 6.0 * XM.z + 0.3 * XZ.w * XZ.w) {
        float e = 0.12 * sqrt(XM.z), h0 = twWaveOf(hullXB, hullXG, XZ, XM);
        vec3 bx = hullXB + vec3(e, 0.0, 0.0), bz = hullXB + vec3(0.0, 0.0, e);
        vec3 gb = vec3(twWaveOf(bx, twGapOf(bx, twHullXSt(hullXK, bx.z), XZ).x, XZ, XM) - h0, 0.0, twWaveOf(bz, twGapOf(bz, twHullXSt(hullXK, bz.z), XZ).x, XZ, XM) - h0) / e;
        vec3 gw = transpose(mat3(uHullXInv[hullXK])) * gb;
        sx += gw.x; sz += gw.z;
      }
    }
    vec3 N = normalize(vec3(-(sx + rip.x), 1.0, -(sz + rip.y)));
    // Capillary detail (the scrolling noise texture's slope). Only the reflections and the glitter read it: the toon
    // bands stay clean.
    vec4 d1 = texture2D(uNoiseTex, p * 0.071 + uWindDir * (uT * 0.034) + ${nzAt(0.071, 0.071, 1, 1)});   // (+ the origin: origin.js)
    vec2 det = (d1.ba - 0.5) * (0.24 * ruffle);
    vec3 Nd = normalize(vec3(-(sx + rip.x) - det.x, 1.0, -(sz + rip.y) - det.y));
    // The sea surface pass (seadetail.js): the wind's chop, a slope field from a texture made in code, read at two scales
    // that never line up. It sets the glitter, the sky in the water and (in part) the light bands, so the sea is no longer
    // the smooth lattice of the few long waves. It follows the wind and the ripples' strength (none in the glassy patches of
    // light airs) and fades out with distance, where its mipmaps already calm it. Off (uDetailK 0) on Low quality.
    vec2 chop = vec2(0.0); float chopK = 0.0;
    vec2 wq = vec2(dot(p, vec2(uWindDir.y, -uWindDir.x)), dot(p, uWindDir));                // across, along the wind
    // Close to the eye (whole within a dozen metres, gone at thirty: past the foot of the helm's picture) the sea has its finest ripples too, a hand's breadth and less: the same slope field read
    // small, twice. (Without them the water next to the boat was a soft blur beside her crisp planks.)
    float closeK = uDetailK * (1.0 - smoothstep(11.0, 34.0, camDist)), riplA = 0.0, lensK = 0.0; vec2 ripl = vec2(0.0);
    if (uDetailK > 0.0) {
      chopK = uDetailK * (1.0 - smoothstep(${SEA_DETAIL.farFade[0].toFixed(1)}, ${SEA_DETAIL.farFade[1].toFixed(1)}, camDist));
      vec4 sdt = twSeaDetail(p + vec2(n1 - 0.5, 0.5 - n1) * (2.6 * pk) + vec2(gustN - 0.5, 0.5 - gustN) * (17.0 * pk), uWindDir, uT);   // (pk: its lines bend and bunch, so the tile's repeat is not told in flat light)
      float chopA = twChopRms(uWind) * clamp(0.15 + 0.95 * ruffle, 0.15, 1.8) * (1.0 - 0.85 * lane);
      if (closeK > 0.0) {
        vec2 ra = texture2D(uSeaDetail, wq * 0.78125 + sdt.xy * 0.035 - vec2(0.0, uT * 0.31) + ${nzAt(0.78125, 0.78125, 1, 1, 'wind')}).rg - 0.5, rb = texture2D(uSeaDetail, p * 1.40625 - uWindDir * (uT * 0.42) + ${nzAt(1.40625, 1.40625, 1, 1)}).rg - 0.5;
        riplA = min(chopA * 14.0, 1.0) * closeK; ripl = (vec2(uWindDir.y, -uWindDir.x) * ra.x + uWindDir * ra.y + rb * 0.7) * 5.2;   // (about unit rms)
        // With the eye down in the water itself (a swimmer's; from any deck it is higher) even those are long soft smears within a few metres: there they carry
        // finer ones still, a finger's breadth and two, which break the painted light up (below).
        lensK = closeK * (1.0 - smoothstep(4.0, 11.0, camDist)) * (1.0 - smoothstep(1.8, 2.5, cameraPosition.y - vWorld.y)) * step(0.0, V.y);
        if (lensK > 0.0) {
          vec2 rc = texture2D(uSeaDetail, wq * 2.96875 + ra * 0.10 - vec2(0.0, uT * 0.62) + ${nzAt(2.96875, 2.96875, 1, 1, 'wind')}).rg - 0.5, rd = texture2D(uSeaDetail, p * 5.15625 + rb * 0.12 + uT * vec2(0.5, 0.31) + ${nzAt(5.15625, 5.15625, 1, 1)}).rg - 0.5;
          ripl = mix(ripl, ripl * 0.62 + (vec2(uWindDir.y, -uWindDir.x) * rc.x + uWindDir * rc.y + rd * 0.7) * 4.6, lensK);
        }
      }
      chop = sdt.xy * chopA * chopK * mix(1.0, (0.34 + 0.52 * pkG) * pkB * (1.0 - 0.45 * smoothstep(60.0, 220.0, camDist)), pk);
      Nd = normalize(Nd + vec3(-chop.x - ripl.x * riplA * 0.075, 0.0, -chop.y - ripl.y * riplA * 0.075));
    }

    // Depth of the seabed from the baked maps (near map inside the far one; open sea beyond both).
    float depth = 60.0, fine = 0.0, soft = 60.0, steep = 0.0;
    if (uDepthRect2.z > 0.0) {
      vec2 uv2 = (vWorld.xz - uDepthRect2.xy) / uDepthRect2.z + 0.5;
      vec2 e2 = abs(uv2 - 0.5);
      float in2 = 1.0 - smoothstep(0.30, 0.5, max(e2.x, e2.y));
      depth = mix(60.0, depthDecode(texture2D(uDepthTex2, uv2).r), in2);
      vec4 sv = texture2D(uDepthSoft, uv2);
      soft = mix(60.0, depthDecode(sv.r), in2); steep = sv.g * in2;
    }
    if (uDepthRect.z > 0.0) {
      vec2 uv = (vWorld.xz - uDepthRect.xy) / uDepthRect.z + 0.5;
      vec2 e = abs(uv - 0.5);
      float inside = 1.0 - smoothstep(0.32, 0.5, max(e.x, e.y));   // wide seam into the coarse map
      depth = mix(depth, depthDecode(texture2D(uDepthTex, uv).r), inside);
      fine = inside;
    }
    depth += uTwSea; soft += uTwSea;   // (the maps hold the seabed below the mean sea: the tide stands over it)
    // Colour by depth over a wide, eased range so shallows fade into blue water instead of ending at a line.
    // The colour follows a blurred depth, so a shelf that ends in a cliff (the flats, a sandbar, a reef wall) still
    // fades over a wide band, and where the true seabed differs much from it the water thickens to veil the step.
    float dC = mix(depth, soft, 0.8), step_ = abs(soft - depth);
    float shallow = 1.0 - smoothstep(0.0, 16.0, dC);
    shallow *= shallow * (2.0 - shallow);
    float deepK = smoothstep(14.0, 70.0, dC);
    // Shadows on the water: the boat's, the dock's and the shore's from the key light's own map, the islands' long ones
    // from the far layer. The water is looked up a little way along its own slope, so the edge of a shadow wobbles with
    // the waves. In shadow the lit faces, the sparkle and the light in the water go; the mirrored sky stays.
    // Over the sand of the shallows a shadow lies whole. On open water there is little for it to lie on but the light in the
    // water itself: it is fainter, and the farther from her side the softer, the more torn by the waves and the thinner.
    vec4 ft = twFoamTex(p); float froth = 0.5;
    if (closeK > 0.0) { vec2 ff = texture2D(uFoamTex, vec2(-p.y, p.x) * 0.8125 + ripl * 0.012).rg - 0.5; ft.x = clamp(ft.x + ff.x * 0.36 * closeK, 0.0, 1.0); ft.y = clamp(mix(ft.y, ft.y * 0.55 + 0.225 + ff.y * 0.8, closeK), 0.0, 1.0); froth += (ff.y * 0.6 + ff.x * 0.4) * closeK; }   // (close by: the bubbles the foam is made of)
    float fn = mix(0.5, ft.x, 0.55), n2 = ft.x;   // (the foam's pattern, below)
    float shade = 0.0;
    if (uShInfo.z > 0.0 && (uShInfo.y > 0.5 || uTwFarInfo.y > 0.0)) {
      float open = smoothstep(2.0, 12.0, dC), off = open * clamp(min(hullG, hullXG), 0.0, 40.0);
      vec3 sp = vWorld + vec3(sx + rip.x * 4.0 + chop.x * 3.0 * open, 0.0, sz + rip.y * 4.0 + chop.y * 3.0 * open) * (1.6 + 0.12 * off);
      float near = 1.0 - twNearShadow(sp, off * 0.9, (ft.x + ft.y) * 12.566);
      near *= mix(1.0, mix(0.72, 0.22, smoothstep(1.0, 30.0, off)), open);
      shade = max(near, 1.0 - twFarShadow(sp, vec3(0.0, 1.0, 0.0))) * uShInfo.z;
    }
    float lit = 1.0 - shade;

    // The water really standing over the seabed here: the waterline rides the swell up and down the beach (inside the
    // near map; the far one is too coarse for that).
    float thick = depth + (vWorld.y - uTwSea) * fine;
    float wet = step(-1.5, depth);            // not under the land

    // Light and shade on the water, from the same slopes the waves have. Three soft tones, never cut out: the faces turned to the
    // light, the few that catch it full, the faces turned away. The bands read the short waves and the wind's chop (a natural
    // sea of many small waves, seadetail.js); the plain sines of the ripples, which draw a weave from above, count for little
    // once the chop is there. The long swell is told by its own height and slope: clear and green up in the crests, deep in the
    // hollows. Edges widen with the pixel's footprint, so far water settles to its mean colour.
    vec2 sunH0 = normalize(uSun.xz);
    float tiltL = dot(-vec2(sx, sz) + sS, sunH0);                    // the long waves' slope toward the light
    tiltL *= 1.0 + 0.8 * pk;   // (the long waves carry the picture there)
    vec2 fineS = det * 0.4 + rip * mix(1.0, 0.25, uDetailK) + chop * 0.9;
    float tilt = (dot(-(sS + fineS), sunH0) + 0.35 * tiltL) * 1.25 / (0.55 + 0.7 * clamp(uWind, 0.5, 2.6));   // (a steeper sea has a longer scale of tones, or every facet would be one flat colour or the other)
    float tw_ = fwidth(tilt) * 0.7;
    float b2t = 0.13 + (d1.r - 0.5) * 0.05;
    float b1 = smoothstep(-0.03 - tw_, 0.18 + tw_, tilt), b2 = smoothstep(b2t - 0.03 - tw_, b2t + 0.22 + tw_, tilt), bd = smoothstep(0.0 - tw_, 0.16 + tw_, -tilt);
    { float q = 1.0 - 0.8 * lane; b1 *= q; b2 *= q; bd *= q; }   // (a lane of the stream lies smooth: no facets of light and dark on it)
    // Under the moon in a stiff breeze the lit faces of the chop lie in a regular lattice of pale stripes across the whole sea:
    // fainter there, and broken into patches by a slow noise.
    // Far off by night the same waves drew an even weave all the way to the horizon: there the light bands and the mirrored sky settle to their mean, more in some places than others.
    float nf = uNight > 0.9 ? smoothstep(0.9, 1.0, uNight) * smoothstep(90.0, 420.0, camDist) * (0.62 + 0.38 * smoothstep(0.3, 0.7, n1)) : 0.0;
    if (nf > 0.0) { float q = 1.0 - 0.8 * nf; b1 *= q; b2 *= q; bd *= q; }
    float bandN = uNight * smoothstep(0.8, 1.5, uWind);
    if (bandN > 0.0) { float bg = smoothstep(0.35, 0.7, ${nz('p', 0.035, '+ vec2(5.1, -uT * 0.03)')}); b1 *= 1.0 - bandN * (0.85 - 0.5 * bg); b2 *= 1.0 - bandN * (0.9 - 0.5 * bg); }
    // with a low sun the lit faces take the warm light, not the shallow-water teal
    float lowLight = (1.0 - smoothstep(0.25, 0.65, uSun.y)) * uKeyK;
    vec3 cShB = mix(cShallow, cMid * 1.35, deepK * 0.55);   // in deep water the lit faces are a brighter blue-green, not the shallows' teal
    vec3 hi1 = mix(mix(cShB, uFoam, 0.05), mix(cMid, uGlint, 0.26), lowLight * 0.8);
    vec3 hi2 = mix(mix(cShB * 1.08, uFoam, 0.26), mix(cMid, uGlint, 0.50), lowLight * 0.8);
    if (pk > 0.0) { const vec3 lm = vec3(0.3, 0.59, 0.11), gy = vec3(0.92, 1.03, 1.02); hi1 = mix(hi1, gy * dot(hi1, lm), 0.75 * pk); hi2 = mix(hi2, gy * dot(hi2, lm), 0.75 * pk); }   // (no rose of the dawn in the lit faces under a closed sky)
    float hN = clamp(h / max(uFldS, 0.25), -1.3, 1.3), crestK = smoothstep(0.1, 1.2, hN + pinch * 0.6), hollow = smoothstep(0.1, -1.1, hN);
    vec3 col = mix(cMid, cShallow, clamp(0.16 + 0.6 * shallow + 0.22 * crestK * uKeyK, 0.0, 1.0));
    col = mix(col, mix(cMid, cDeep, 0.35), deepK * (0.42 - 0.25 * crestK));
    col = mix(col, cDeep, hollow * 0.22);
    col *= 1.0 + 0.16 * clamp(tiltL * 7.0, -1.0, 1.0) * uKeyK;        // soft light and shade of the long swell
    col *= 1.0 + pk * (0.20 * (0.5 - pkG));                           // (a gust lies dark on the grey water)
    if (lensK > 0.0) { float k = -dot(ripl, sunH0) * 0.55, q = lensK * 0.85; b1 *= mix(1.0, smoothstep(-0.55, 0.75, k), q); b2 *= mix(1.0, smoothstep(-0.4, 0.8, k), q); bd *= mix(1.0, smoothstep(-0.55, 0.75, -k), q); }   // (right at the lens the broad tones are cut up by the ripples)
    col = mix(col, hi1, b1 * 0.50 * lit);   // highlight bands take the time-of-day foam colour (white by day)
    col = mix(col, hi2, b2 * 0.55 * lit);
    col = mix(col, mix(cDeep, cMid, 0.40), bd * 0.50);
    col = mix(col, mix(cDeep, cMid, 0.4), paw * 0.7);   // seaway: a cat's-paw has no light swell bands, only ripples
    if (lane > 0.0) col = mix(col, mix(cMid, cShallow, 0.45 + 0.4 * shallow), lane * 0.28 * lit);   // and pale, with the sky in it
    if (riplA > 0.0) {   // the finest ripples, painted: a thin light stroke on the side toward the sun, a thin dark one behind it
      float rl = -dot(ripl, sunH0) * 0.8;
      float lens = 1.0 - smoothstep(2.5, 8.0, camDist);   // (right at the lens, seen from the water itself, the strokes have firmer edges)
      col = mix(col, hi1, smoothstep(0.15 + 0.25 * lens, 1.7 - 0.35 * lens, rl) * 0.42 * riplA * lit); col = mix(col, mix(cDeep, cMid, 0.25), smoothstep(0.15 + 0.25 * lens, 1.8 - 0.4 * lens, -rl) * 0.34 * riplA);
    }
    col *= 1.0 - 0.42 * shade;
    float alpha = 0.40 + b1 * 0.05 + b2 * 0.07 + bd * 0.08 - shallow * 0.12 + smoothstep(3.0, 30.0, dC) * 0.22   // the seabed fades out gradually with depth
      + max(smoothstep(3.0, 16.0, step_) * 0.30, smoothstep(0.02, 0.14, steep) * smoothstep(3.0, 9.0, dC) * 0.45);

    // Dive view (looking down from the helm): the surface thins and what shows is the water column itself, clear over
    // sand and reef and closing to deep blue as the seabed drops away. Low, warm light (dawn, dusk) is taken up by the
    // water, so the seabed never shows through brown.
    float aDive = 0.0;
    if (uDive > 0.0) {
      float dD = max(mix(depth, dC, 0.35), 0.0);
      vec3 wcol = mix(cShallow, cMid, smoothstep(0.5, 15.0, dD));
      wcol = mix(wcol, mix(cMid, cDeep, 0.72), smoothstep(12.0, 52.0, dD));
      float lowSun_ = 1.0 - smoothstep(0.10, 0.50, uSun.y);
      aDive = uGrabInfo.x > 0.5 ? 0.02 + 0.30 * smoothstep(28.0, 90.0, dD)   // (what lies under is drawn through the clear water below: the surface itself nearly vanishes)
        : clamp(0.10 + lowSun_ * 0.23 + (0.84 - lowSun_ * 0.17) * (1.0 - exp(-dD / mix(15.0, 7.5, lowSun_))), 0.0, 0.95);
      col = mix(col, mix(wcol, col, 0.16 + 0.10 * shallow), uDive);
    }
    if (uWarm > 0.0) {   // ash and warm water: an ochre-green cast, and the seabed lost in the cloud
      col = mix(col, col * vec3(1.25, 1.02, 0.62) + vec3(0.07, 0.05, 0.01), uWarm * 0.6);
      alpha = mix(alpha, 0.9, uWarm * 0.8);
    }
    // Light through the crests: looking toward the sun (or moon), the thin top of a wave's shaded face glows green-blue.
    float clear = (1.0 - uMurk) * uKeyK;
    vec2 sunH = normalize(uSun.xz);
    float back = max(dot(-V.xz, sunH), 0.0) * (1.2 - uSun.y);
    float sss = back * smoothstep(0.0, 0.09, -tilt) * smoothstep(0.0, 0.22, pinch + h * 0.15) * clear * lit;
    // (in deep water the light through a crest is blue-green, not the shallows' teal: a lone cyan patch over 40 m of water)
    // (one soft ramp: two hard steps drew flat grey scraps with an outline on the backs of the waves)
    col = mix(col, mix(mix(cShallow, cMid * vec3(1.0, 1.7, 1.45), deepK * 0.5), uGlint, 0.12) * 1.1, smoothstep(0.03, 0.55, sss) * 0.62);

    // Caustic sparkle over sand and reef in the shallows: drifting bright threads, broken where they cross (the mid-level lines of two noise fields).
    float net = 0.0, cz = smoothstep(0.25, 1.2, thick) * (1.0 - smoothstep(2.5, 9.0, depth)) * nearK * (1.0 - uMurk);
    if (cz > 0.003) {
      vec2 cO = ${nzAt(0.036, 0.036, 1, 1)};   // (the origin's offset in each texture, origin.js: 0 at home)
      vec2 cp = p * 0.036 + rip * 0.5 + cO;
      float ca = texture2D(uNoiseTex, cp + vec2(uT * 0.011, uT * 0.007)).r, cb = texture2D(uNoiseTex, (cp - cO) * 1.31 + ${nzAt(CAU2, CAU2, 1, 1)} + vec2(0.5 - uT * 0.009, 0.2 + uT * 0.012)).g;
      float r1 = 1.0 - abs(2.0 * ca - 1.0), r2 = 1.0 - abs(2.0 * cb - 1.0);
      float thr = (smoothstep(0.80, 0.98, r1) * r2 + smoothstep(0.80, 0.98, r2) * r1) * cz; net = thr;
      col += uCaustic * (thr * 0.14 * lit);   // (none over the dive view: they hid the fish and the bottom under them)
    }

    // Stylised sun glint: hard-edged sparkles in a patch between the view reflection and the sun.
    vec3 L = normalize(mix(reflect(-V, vec3(0.0, 1.0, 0.0)), uSun, 0.3));
    float lobe = pow(max(dot(N, normalize(V + L)), 0.0), 500.0);
    float tw = 0.36;   // (the sparkles' own twinkle: worked out below, only where it is used)
    #define TW_TWINKLE tw = ${nz('p', 2.3, '+ uWindDir * uT * 0.8')} * ${nz('p', 3.9, '- uT * 0.6')}
    if (uDetailK < 0.999) TW_TWINKLE;
    float glintC = smoothstep(0.49, 0.52, tw * (0.5 + 0.7 * lobe * ruffleK)) * (1.0 - 0.85 * uNight);   // (the moon lights no scatter of sparkles over the whole sea: only its path)
    // The glitter path: the true mirror of the sun or moon in the ripples, a road of sparkles that grows long when the
    // light is low, with a soft sheen under it.
    float sp = max(dot(Nd, normalize(V + uSun)), 0.0);
    float lowSun = 1.0 - smoothstep(0.30, 0.80, uSun.y);
    float sp2 = sp * sp; sp2 *= sp2; sp2 *= sp2; sp2 *= sp2; sp2 *= sp2;           // sp^32
    // Under the moon the path is the light on the water at night: wider and brighter for its height than the sun's.
    float pathK = mix(0.30 + 0.70 * lowSun, 0.9, uNight);
    float sheen = sp2 * mix(sp2, 1.0, 0.35 * uNight) * mix(0.35 + 0.65 * lowSun, 1.4, uNight) * clear * lit;   // sp^64 (wider under the moon)
    float road = sp2 * mix(sp2, sp, 0.5 * uNight); road *= road * pathK * clear;    // sp^128 (wider under the moon)
    float roadT = 0.75 - 0.45 * road;
    if (uDetailK > 0.999 && (uNight > 0.02 || (road > 0.03 && chopK < 0.999))) TW_TWINKLE;
    // (sparkles only on the road itself: off it a lone one still got through here and there, hard white dots strewn over all the far sea)
    float roadG = smoothstep(roadT, roadT + 0.03, tw) * mix(1.0, smoothstep(0.03, 0.16, road), uDetailK);
    float glint = max(glintC, roadG);   // the plain look (Low quality): scattered sparkles and the road
    float hot = 0.0;
    if (uDetailK > 0.0) {
      // The sea surface pass: the glitter is the sun (or moon) mirrored in the facets of the chop, so it falls only where the
      // water can mirror it: a broad patch under a high sun, a long road under a low one, the moon's road at night, and next to
      // nothing in a flat calm. The facets see the chop a little steeper (the finest ripples the texture cannot hold). Far off,
      // where the chop has faded, the old road's sparkles carry on. Each is a point of light with a soft fall-off, broken small by
      // the finest bubbles' pattern, and hottest where the flat sea itself would mirror the sun: there they run together into a path.
      vec3 Ng = normalize(Nd + vec3(-chop.x, 0.0, -chop.y) * ${(SEA_DETAIL.glintGain - 1).toFixed(2)});
      float hv = dot(Ng, normalize(V + uSun));
      float cut = mix(${SEA_DETAIL.glintCut.toFixed(5)}, ${SEA_DETAIL.glintCutNight.toFixed(5)}, uNight);
      float e = (1.0 - hv) / (1.0 - cut), path = normalize(V + uSun).y; path = mix(smoothstep(0.80, 0.985, path), 0.35, uNight);
      e += (0.5 - ft.y) * 0.9 * (1.0 - uNight) + min(fwidth(e), 1.0) * 0.15;
      hot = exp(-max(e, 0.0) * max(e, 0.0) * 5.0) * (0.35 + 0.65 * path);
      float facet = (exp(-max(e, 0.0) * 1.7) * mix(0.22, 0.62, path) + hot * 0.5) * clear * smoothstep(-0.02, 0.06, uSun.y);
      facet *= smoothstep(0.0, 0.5, chopK);   // (no chop, no facets: never a lone ring round the mirror point)
      hot *= smoothstep(0.0, 0.5, chopK) * clear * uKeyK * lit; glint = mix(glint, clamp(max(facet, roadG * (1.0 - chopK)), 0.0, 1.0), uDetailK);
    }
    glint *= lit;

    // Foam (foamtex.js). Everything white on the water is cut from one pattern, read once here: how much of the water is
    // white (0..1) is worked out below for each cause, and the pattern turns that into a sheet with holes, ragged patches or loose flecks.
    float fcH = clamp(0.5 + (ft.x - 0.5) * 0.42 + (ft.y - 0.5) * 0.68, 0.0, 1.0);   // (small bubbles: the foam at a hull, a rock and a beach is made a hand's breadth at a time, not in the sea's big patches)
    vec2 fdx = dFdx(p), fdy = dFdy(p); float fp = sqrt(length(fdx) * length(fdy));          // the pixel's size on the water (m)
    float capPatch = smoothstep(0.35, 0.65, ft.z);
    // Whitecaps: a wave breaks as its crest goes by, and what it leaves lives and dies in the seconds after: white in a moment,
    // spreading and thinning to lace, gone before the next crest. No state is kept: the time since the last crest passed this
    // water, and how high the sea stood there then, both follow from the waves themselves (twCap). None in light airs, a few
    // horses in fair weather, plainly more once it breezes up (so you can tell the two from the helm), many in a blow, and none in a lee, where the waves are small.
    float capK = smoothstep(0.35, 2.0, uWind);                                               // 0 at 5 kn, 1 at about 25 kn
    float capT = mix(1.16, 0.60, capK) + 0.07 * (1.0 - smoothstep(0.95, 1.12, uWind)) - 0.13 * smoothstep(1.12, 1.3, uWind) * (1.0 - smoothstep(1.7, 2.1, uWind)) - 0.10 * smoothstep(1.4, 1.95, uWind) + smoothstep(0.75, 0.35, uWind) * 0.5 - uCap - 0.34 * max(sqs.x, sqs.y);
    float bow = (ft.z - 0.5) * 1.5 + (ft.w - 0.5) * 0.9;   // (the breaking edge bows and frays: not ruled along the crest)
    vec2 cap = twCap(1, 0, 2, p, capT, mix(1.3, 2.0, capK), 0.0, fp, bow);
    #ifdef TW_ZONE_TINT
    vec2 cap2 = uWaveN > 5 ? twCap(7, 5, 6, p, capT + 0.02, 2.1, 0.6, fp, bow * 0.7) : twCap(0, 1, 2, p, capT + 0.04, 1.6, 0.6, fp, bow * 0.7);
    #else
    vec2 cap2 = twCap(0, 1, 2, p, capT + 0.04, 1.6, 0.6, fp, bow * 0.7);
    #endif
    if (cap2.x > cap.x) cap = cap2;
    float capFade = 1.0 - 0.5 * smoothstep(150.0, 900.0, camDist);   // far off the caps thin out, so their rows do not run on to the horizon
    cap.x *= capFade;
    // (on dark water old foam stood out as loose white scraps: under cloud it is white where the crest breaks, torn into bubbles, and thins fast behind it)
    float foam = twFoam(clamp(ft.x + (ft.y - 0.5) * 0.34 * pk, 0.0, 1.0), cap.x, (0.09 + 0.18 * cap.y) * (1.0 - 0.35 * closeK), fp) * mix(1.0, 0.5, cap.y) * mix(1.0, 0.24 + 0.86 * exp(-cap.y * 6.0), pk);
    float milk = cap.x * (1.0 - 0.4 * cap.y);                       // the water under and round it is full of air: paler and greener
    float lace = 0.0;
    // In a strong wind old foam is drawn out in long soft streaks down the wind.
    float sk = smoothstep(1.05, 2.1, uWind) * (1.0 - smoothstep(90.0, 320.0, camDist)) * min(fldA.w, 1.0);
    if (sk > 0.0) {
      vec2 st = vec2(wq.x + (d1.r - 0.5) * 1.2, wq.y * 0.08) * 0.125 + ${nzAt(0.125, 0.125 * 0.08, 1, 1, 'wind')};
      float sv = texture2D(uFoamTex, st).r * 0.75 + ft.y * 0.25;
      lace = smoothstep(0.86 - 0.22 * sk, 1.04 - 0.18 * sk, sv) * (0.10 + 0.20 * sk);
    }
    if (thread > 0.004) lace = max(lace, twFoam(ft.x, thread * 0.40, 0.25, fp) * 0.40);   // the stream's threads of foam
    float breaking = max(foam, lace);         // open-sea foam only (for the night glow)
    // The rogue wave: dark steep faces, a breaking crest, lace streaming down its back.
    col = mix(col, cDeep, smoothstep(0.06, 0.4, length(vRogue.yz)) * 0.55);
    foam = max(foam, smoothstep(0.82, 0.88, vRogue.x + (fn - 0.5) * 0.22));
    lace = max(lace, smoothstep(0.5, 0.62, vRogue.x * (0.55 + 0.6 * n2)) * 0.5);
    // Under a waterspout (waterspouts.js): a dark spot, pale and dark streaks spiralling round it, then a ring of spray.
    float spoutDark = 0.0;
    if (uSpout.w > 0.0 || uSpoutB.z > 0.0) {
      vec2 sd = vWorld.xz - uSpout.xy; float sr = length(sd) / uSpout.z;
      if (sr < 3.2) {
        float arms = sin(atan(sd.y, sd.x) * 3.0 + log(sr + 0.06) * 5.5 - uSpoutB.x + (n2 - 0.5) * 1.6);
        float reach = (1.0 - smoothstep(1.2, 3.2, sr)) * smoothstep(0.12, 0.5, sr) * uSpoutB.y;
        spoutDark = max((1.0 - smoothstep(0.5, 1.05, sr)) * uSpout.w * 0.6, smoothstep(0.25, 0.9, -arms) * reach * 0.4);   // (applied after the sky's reflection, below)
        lace = max(lace, smoothstep(0.3, 0.9, arms) * reach * 0.8);
        float sring = exp(-(sr - 0.36) * (sr - 0.36) / 0.02) * uSpoutB.z;
        foam = max(foam, smoothstep(0.4, 0.75, sring + (fn - 0.5) * 0.5));
        lace = max(lace, smoothstep(0.15, 0.6, sring * (0.6 + 0.6 * n2)) * 0.7);
      }
    }
    // rain: the ring crests catch the light and each splash is a white point
    lace = max(lace, clamp(smoothstep(0.15, 0.9, rain.z) * 0.3 + rain.w * 0.7, 0.0, 1.0));   // faint: never bright outlines

    // Shoreline (Phase 9 surf, surf.js has the numbers): the swell breaks where the water is about as shallow as the
    // swell is high, and from there a bore of whitewater runs in to the beach once every swell period: a bright rolling
    // front with a trail of lace that thins behind it, bigger in a set, a ripple in a calm. The bores follow the depth
    // contours (the swell turns to meet the shore) and slow as the water shoals. Only where the seabed slopes up to the
    // beach: a flat (a reef flat, a sandbank) has no contours to run along. Then the foam lip that washes up and back
    // with the swell, lace left on the thin water behind it, and that thin sheet lying clear and dark on the wet sand.
    float sfHs = 2.0 * uFldS;                                         // swell height (m), as surf.js reads it
    float sfDb = clamp(sfHs * SF_BREAK, SF_DB_MIN, SF_DB_MAX);        // the depth it breaks at
    float sfBase = wet * mix(SF_SHELTER, 1.0, smoothstep(1.5, 8.0, soft)) * smoothstep(0.05, 0.45, sfHs);
    float sfBig = smoothstep(1.7, 3.0, sfHs) * smoothstep(0.55, 0.9, fldA.w);   // a storm's seas coming home on an open shore: 0 in any fair weather and in every lee
    float sfK = (1.0 - smoothstep(sfDb * 0.8, sfDb * 1.2, depth)) * sfBase;
    float sfW = uWaveB[0].x;
    // (near land the bores are the drawn swell's own crests: the time since the last one went by, from the wave field, whose
    //  12 m cells the near depth map sharpens)
    float sfPh = uT * sfW / 6.2831853 + sqrt(max(depth, 0.0)) * SF_SPACE;
    if (uFldR.w > 0.5) sfPh = (1.75 - (uWaveA[0].z * dot(uWaveA[0].xy, p) - sfW * uT + uWavePh[0] + fldA.x)) / 6.2831853 + (sqrt(max(depth, 0.0)) - sqrt(max(fldC.y, 0.0))) * SF_SPACE * 0.6 * step(fldC.y, 20.0);
    float sfRg = 1.0 - smoothstep(0.35, 1.1, depth);                  // (under a metre the wave field's cells are wider than the shoal they tell of: a front ran straight along the edge of one. There it breaks up)
    sfPh += ((ft.z - 0.5) * 0.2 + (ft.w - 0.5) * 0.12) * (1.0 + 1.5 * sfRg) + (ft.y - 0.5) * 0.35 * sfRg;   // (the front bows and frays: it is not ruled along a depth contour)
    float sfLw = min(fwidth(sfPh), 0.25);                             // (outside the branch: derivatives need every pixel)
    float zW = twViewZ(gl_FragCoord.z), cosT = sqrt(1.0 - (1.0 - V.y * V.y) / 1.78), toPath = max(V.y, 0.0) / cosT * camDist / zW, thick0 = 1e3;
    vec2 suv = gl_FragCoord.xy * uGrabPx;
    if (uGrabInfo.x > 0.5) thick0 = max(twViewZ(texture2D(uGrabDepth, suv).r) - zW, 0.0) * toPath;        // metres of water the light crosses
    float shore = 0.0, sfSlope = SF_FAR_SLOPE, lipW = 0.36;                         // the seabed's slope (near map; the far one is too coarse)
    if (sfBase * (1.0 - smoothstep(sfDb * 0.8, sfDb * 1.6, depth)) > 0.002 || (thick < 0.5 && wet > 0.5)) {   // (wide enough for the face band too)
      if (uDepthRect.z > 0.0 && fine > 0.5) {
        vec2 uvS = (vWorld.xz - uDepthRect.xy) / uDepthRect.z + 0.5, hS = vec2(SF_PROBE / uDepthRect.z, 0.0);
        float gx = depthDecode(texture2D(uDepthTex, uvS + hS.xy).r) - depthDecode(texture2D(uDepthTex, uvS - hS.xy).r);
        float gz = depthDecode(texture2D(uDepthTex, uvS + hS.yx).r) - depthDecode(texture2D(uDepthTex, uvS - hS.yx).r);
        sfSlope = length(vec2(gx, gz)) / (2.0 * SF_PROBE); lipW = clamp(sfSlope * 2.4, 0.07, 0.36);   // (the lip is about as wide along the ground on any slope: on a flat the ebb is baring, 0.36 m of depth were a white field)
      }
      float sfSlopeK = smoothstep(SF_SLOPE.x, SF_SLOPE.y, sfSlope);
      sfK *= sfSlopeK;
      float sfX = fract(sfPh);
      float sfSet = mix(SF_SET_LOW, 1.0, smoothstep(-0.35, 0.55, sin(uT * sfW / SF_SET + n2 * 1.2)));
      float sfOn = sfK * sfSet * smoothstep(0.03, 0.45, thick0 * cosT);   // (by the real sand under it, which can lie higher than the baked map: there the front was cut off square, a white tile)
      // how much is white: all of the front as it passes, then less and less, opening into lace, until the next one
      float sfC = smoothstep(0.0, 0.03 + sfLw, sfX) * mix(1.0, 0.55, smoothstep(0.03, 0.16, sfX)) * exp(-sfX * mix(2.6, 1.15, sfBig)) * (1.0 - smoothstep(0.7, 0.98, sfX));
      shore = twFoam(ft.x, min(sfC * (1.7 + 0.8 * sfBig) * sfOn, 0.97 - 0.1 * sfBig), 0.06 + 0.16 * sfX, fp) * (1.0 - 0.45 * sfX);   // (in a storm a wide thick roller that is still white when the next comes)
      milk = max(milk, sfC * sfOn);
      shore = mix(shore, sfOn * 0.4, smoothstep(0.08, 0.3, sfLw));    // far off: a plain band, not shimmering lines
      // the face standing up just before it breaks: a darker band seaward of the break line
      float sfPre = exp(-pow(abs((depth - sfDb * 1.05) / (0.22 * sfDb)), 2.0)) * smoothstep(0.72, 0.98, sfX) * sfSet;
      col = mix(col, cDeep, sfPre * SF_FACE * sfBase * sfSlopeK);   // (fades on its own: the band ends well inside the branch)
    }
    // the lip that washes up and back, and lace on the thin water behind it. Only where the water moves over a slope: a bank
    // just awash takes its white from the waves that break on it, never a slab. It runs up as one line of fresh foam behind the
    // wave that threw it, and slides back torn into holes and threads, until the next.
    float lipS = smoothstep(0.012, 0.05, sfSlope), sfB = fract(sfPh), drain = smoothstep(0.06, 0.4, sfB) * (1.0 - smoothstep(0.72, 0.95, sfB)) * (1.0 - smoothstep(0.1, 0.3, sfLw));
    float edge = smoothstep(0.0, 0.05, thick) * (1.0 - smoothstep(0.14 * lipW, lipW * (1.0 - 0.28 * drain), thick));
    shore = max(shore, twFoam(fcH, edge * wet * lipS * (0.96 - 0.38 * drain), 0.2, fp) * 0.95);
    lace = max(lace, twFoam(ft.x, (1.0 - smoothstep(0.10, 0.80, thick)) * wet * (0.50 + 0.12 * drain) * mix(0.35, 1.0, lipS), 0.2, fp) * 0.6);
    // Whatever else stands in the water: a sea stack's foot, a cliff, a rock, the legs of a jetty. The picture of the
    // scene under the water says how much of it lies in front of them (thick0, above); where that is next to nothing
    // while the seabed is well down, the sea laps white, wider the bigger the waves and as each crest comes by.
    // (only where it stands up out of the water: a swimmer's back or a flat ledge just awash is not painted white all over)
    vec3 sP = vWorld - V * (min(thick0, 50.0) / max(toPath, 0.02) * camDist / zW), sN = cross(dFdx(sP), dFdy(sP)); float upK = 1.0 - smoothstep(0.35, 0.7, abs(sN.y) / max(length(sN), 1e-9));
    if (thick0 < 3.0 && min(hullG, hullXG) > 1.0) {
      float lap = uFldS * fldA.w * fldC.z * (0.65 + 0.35 * clamp(h / max(uFldS, 0.2), -1.0, 1.0)), cw = 0.06 + 0.5 * min(lap, 1.4);
      float stands = upK * smoothstep(0.3, 0.9, thick - thick0 * cosT) * smoothstep(5.5, 9.0, camDist) * (1.0 - smoothstep(160.0, 420.0, camDist)) * (1.0 - uDive);   // (none right before the eye: there it lay as white paint on the swimmer you are)
      foam = max(foam, twFoam(fcH, (1.0 - smoothstep(cw * 0.1, cw, thick0)) * (0.55 + 0.32 * min(lap, 1.0)) * stands, 0.22, fp) * 0.95);
      milk = max(milk, (1.0 - smoothstep(0.0, cw * 2.6, thick0)) * stands * min(0.35 + lap, 0.9));
    }
    float film = (1.0 - smoothstep(0.05, 0.55, thick)) * wet;
    col = mix(col, mix(cDeep, cMid, 0.3), film * 0.45);
    alpha = mix(alpha, 0.2 * (uGrabInfo.x > 0.5 ? smoothstep(0.0, 0.07, thick0 * cosT) : 1.0), film);   // (to nothing at its very edge)
    foam = max(foam, shore);
    col = mix(col, mix(cShallow, uFoam, 0.30), clamp(milk, 0.0, 1.0) * 0.38 * lit);

    alpha = mix(alpha, 0.93, uMurk);
    alpha = mix(alpha, max(alpha * mix(0.2, 0.05, step(0.5, uGrabInfo.x)), min(aDive, 0.95) * mix(1.0, 0.35, film)), uDive);

    // Sky reflection: fresnel by day (far water pales toward the horizon, glassy patches mirror the sky), and the
    // dawn, dusk and night sky colouring the whole sea.
    vec3 R = reflect(-V, Nd);
    // (near by, a face of the chop that leans away from the eye still shows some water: taken as a mirror it was a flat pale scrap of sky)
    float ndv = min(dot(Nd, V), 1.0); ndv = mix(max(ndv, 0.0), 0.5 + 0.5 * ndv, 0.36 * nearK * smoothstep(0.4, 1.4, uWind));
    vec3 Rn = R; if (nf > 0.0) { ndv = mix(ndv, max(V.y, 0.0), nf); Rn = reflect(-V, normalize(mix(Nd, vec3(0.0, 1.0, 0.0), nf))); }
    float fres = pow(1.0 - ndv, 3.0);
    // The sky itself, as the sea mirrors it (the same gradient and glow as the sky dome): at grazing angles the far sea
    // takes the horizon and sunset colours, and a low sun lays a broad glow road across it.
    vec3 Rs = normalize(vec3(Rn.x, max(Rn.y, 0.02), Rn.z));
    vec3 skyRef = twSky(Rs);
    // The clouds in it too (the same deck the sky draws), looked up along a calmer ray than the sky's: without the
    // capillary detail, and flatter with distance, so far water shows the clouds' shapes instead of a shimmer.
    float farK = smoothstep(60.0, 420.0, camDist);
    // (a small tilt of the water swings the ray a long way across a deck that high: with the full wave normal every crest
    // would show a different cloud and the picture would fall into stripes, so only a third of the tilt is used.) Looking
    // steeply down the clouds show less: the eye is on what lies in the water there.
    float calm = 0.34 - 0.2 * farK;
    vec3 Rq = reflect(-V, normalize(vec3((N.x - chop.x * 0.5) * calm, N.y, (N.z - chop.y * 0.5) * calm)));   // (the chop breaks the clouds' shapes near the camera)
    vec4 cloudRef = twCloudRefl(normalize(vec3(Rq.x, max(Rq.y, 0.02), Rq.z)));
    cloudRef.a *= 0.56 * mix(1.0, 0.45, smoothstep(0.18, 0.6, V.y));
    cloudRef.a *= 1.0 - 0.8 * smoothstep(0.55, 1.3, uWind);   // a whitecapped chop mirrors no cloud shapes (they read as pale smeared sheets)
    skyRef = mix(skyRef, cloudRef.rgb, cloudRef.a);
    skyRef = mix(skyRef, mix(skyRef, vec3(dot(skyRef, vec3(0.3, 0.59, 0.11))), 0.6) * vec3(0.85, 1.0, 0.94), pk);   // (a grey sky in green water is not lilac)
    float graze = pow(1.0 - ndv, 4.0);
    float skyAmt = clamp(uSkyK * (0.45 + 1.5 * fres) + fres * (1.0 - ndv) * (1.0 - ndv) * 0.6 + glassy * (0.08 + 0.38 * fres) + graze * 0.8, 0.0, 0.92);
    skyAmt *= 1.0 + pk * 0.45 * (0.5 - pkG);   // (smooth water between the gusts takes more of the grey sky)
    skyAmt *= 1.0 - 0.75 * uDive;   // looking down into the water, not at the sky on it
    skyAmt *= 1.0 - 0.5 * paw;      // the ruffled water of a cat's-paw mirrors less of the bright low sky
    col = mix(col, skyRef * (1.0 + 0.12 * graze), skyAmt);
    // Islands, hulls and sails in the water (reflect.js): the flat sea's point in the mirrored picture, pushed to where this
    // facet's own reflected ray points (more for far water, where what is mirrored is far beyond it), so the picture
    // breaks up on the waves and stretches towards the eye. Strongest at low angles; rough water and rain wear it away.
    float occl = 0.0; vec3 reflCol = vec3(0.0);
    if (uReflK > 0.0) {
      vec4 rc = uReflMat * vec4(vWorld.x, 0.0, vWorld.z, 1.0);
      if (rc.w > 1e-3) {
        vec2 ruv = rc.xy / rc.w;
        vec2 rsm = fwidth(ruv);   // (the picture as a flat sea would show it)
        // (close by, each small ripple covers many pixels: bent by it in full the picture was folded over and over, and drew thin contour loops.
        //  There it is bent by the broad waves and only stirred by the small ones: whole, with a wobbling edge)
        float whole = 1.0 - smoothstep(10.0, 45.0, camDist);
        float own = (1.0 - smoothstep(2.0, 13.0, hullG)) * smoothstep(6.0, 16.0, camDist) * uHullZ.z * (1.0 - uDive);   // (the water close beside her own side)
        vec3 Nr = normalize(mix(N, Nd, 0.5 - 0.36 * whole));
        vec3 Rw = reflect(-V, Nr);
        vec4 rd = uReflMat * vec4(Rw, 0.0);
        if (rd.w > 1e-3 && Rw.y > 0.01) {
          // (far water bends the picture less: what it mirrors stands close behind it, and with a full bend the sea beyond
          // an island would pick up that island's picture from this side of it)
          float bendFar = 1.0 - 0.88 * smoothstep(160.0, 620.0, camDist);
          vec2 duv = (rd.xy / rd.w - ruv) * (0.30 + 0.40 * smoothstep(8.0, 140.0, camDist)) * bendFar * (1.0 - 0.6 * own);
          ruv += clamp(duv, vec2(-0.045, -0.10 * bendFar), vec2(0.045, 0.10));
        }
        // The ripples tear the picture: a thin tall shape (a red jib) would otherwise stretch into one long clean streak.
        // A fine jitter, longer up and down, breaks it into the wobbling dashes real ripples make, and weaker with distance.
        float chopK = max(smoothstep(0.55, 1.6, uWind), smoothstep(1.0, 1.9, uChop));   // 0 in a calm, 1 in a 20 kn chop
        vec4 rn = texture2D(uNoiseTex, p * 0.25 + vec2(uT * 0.035, -uT * 0.03) + ${nzAt(0.25, 0.25, 1, 1)});
        vec2 rj = rn.rg - 0.5;
        ruv += rj * vec2(0.07, 0.10) * (1.0 + 2.2 * chopK) * (1.0 - 0.6 * smoothstep(40.0, 300.0, camDist)) * (1.0 - 0.80 * whole) * (1.0 - uDive);
        vec2 ed = min(ruv, 1.0 - ruv);
        vec4 rf = texture2D(uReflTex, clamp(ruv, 0.002, 0.998));
        float rough = clamp((uChop - 1.0) * 0.45 + max(uWind - 1.15, 0.0) * 0.5 + uRain * 0.7, 0.0, 1.0);
        rough = max(rough, chopK * 0.85);
        rough *= 1.0 - 0.75 * own;   // (beside her own side the picture is short and strong whatever the sea: her red, her sails, joined to her at the waterline)
        float rfres = 1.0 - mix(max(V.y, 0.0), ndv, 0.5);
        float ramt = clamp(0.18 + 0.78 * rfres * rfres * rfres + 0.2 * glassy, 0.0, 0.94) * (1.0 - 0.72 * rough) * (1.0 - 0.8 * uDive);
        ramt = mix(ramt, max(ramt, 0.74 * (1.0 - smoothstep(0.35, 0.75, V.y))), own);   // (seen slantwise, that is)
        // and the far end of a long reflection gives out in patches (a facet turned away from the object shows sky, not it)
        float rbreak = smoothstep(0.30, 0.62, d1.g * 0.5 + rn.r * 0.3 + rn.b * 0.2);
        // In a chop, where the ripples squeeze the picture many times over, only a hair of it shows: threads, not patches. Those are left out
        // near the camera (a ratio, so the same at every screen size). Calm water and far water keep the picture whole.
        float rthin = 1.0 - smoothstep(2.0, 7.0, length(fwidth(ruv)) / max(length(rsm), 1e-4)) * max(chopK, whole) * (1.0 - smoothstep(50.0, 120.0, camDist));
        rthin = mix(rthin, 1.0, 0.7 * own);
        occl = rf.a * rthin * smoothstep(0.0, 0.035, min(ed.x, ed.y)) * uReflK * mix(1.0, 0.2 + 0.8 * rbreak, 0.9 * (1.0 - uDive) * (1.0 - 0.6 * own));
        // In a chop a boat's reflection is short: it gives out within about a hull length of her.
        float dBoat = length(vWorld.xz - uBioPts[0].xy);
        occl *= mix(1.0, mix(1.0, 1.0 - smoothstep(3.0, 16.0, dBoat), chopK), (1.0 - smoothstep(30.0, 60.0, dBoat)) * step(0.0, uBioPts[0].w));
        reflCol = twToLin(rf.rgb) * 0.86;   // (water gives back a little less than it is shown)
        col = mix(col, reflCol, occl * ramt);
        alpha = max(alpha, occl * ramt * 0.95); alpha = max(alpha, occl * own * 0.92);
        occl *= 1.0 - 0.72 * rough;
      }
    }
    col += uGlint * (sheen * 0.16 * (1.0 - 0.85 * occl));
    glint *= 1.0 - 0.85 * occl;   // no sparkle where an island or a sail stands between the water and the light
    // Stars reflected in the swell: sparse twinkling points looked up along the reflected ray.
    // (only where a pixel takes in less than a star: in a chop the ray turns so much from one pixel to the next that each star was a lone white speck)
    if (uStars > 0.0) {
      vec2 sq = R.xz / max(R.y, 0.05) * 34.0, cell = floor(sq); float sqp = length(fwidth(sq));
      float hs = twHash(cell), star = step(0.05, R.y) * (1.0 - smoothstep(0.10, 0.32, sqp)) * step(0.988, hs) * (1.0 - smoothstep(0.08, 0.26, length(fract(sq) - 0.5)));
      col += vec3(0.85, 0.9, 1.0) * star * uStars * 0.6 * (0.55 + 0.45 * sin(uT * 3.0 + hs * 60.0)) * (1.0 - uDive * 0.7) * (1.0 - occl) * (1.0 - cloudRef.a);
    }

    // The northern lights in the water: each facet mirrors its own piece of the curtains, so the ripples break them up, and at a low angle a
    // small tilt swings the ray far up and down the sky, which draws them out toward the eye. Far off, where the facets are finer than a
    // pixel, the ray holds still, stands a little higher (the faces seen there lean toward the eye) and takes in a wider, softer piece.
    if (uAurora.x > 0.0) {
      float far = smoothstep(60.0, 500.0, camDist), rough = smoothstep(0.4, 2.2, uWind);
      vec3 Ra = reflect(-V, normalize(vec3(Nd.xz * mix(0.55, 0.12, far), Nd.y).xzy));
      Ra.y = sqrt(Ra.y * Ra.y + mix(0.001, 0.012, max(rough, far * 0.5)));
      float lean = dot(Nd.xz, V.xz) / max(length(V.xz), 0.05); lean /= 0.07 + 0.05 * uWind + 1.5 * fwidth(lean);   // a face that leans away from the eye gives back the sky, one turned to it shows the water (faces finer than a pixel even out: no glitter far off)
      col += twAuroraSea(normalize(Ra), uAurora, 0.22 + 0.2 * rough + 0.15 * far)
        * (uAurora.x * 3.2 * (0.08 + 0.92 * fres) * (1.0 - 0.8 * clamp(lean, -1.0, 1.0)) * (1.0 - occl) * (1.0 - 0.75 * uDive) / max(alpha, 0.35));   // (over alpha: thin water by the shore mirrors as much)
    }

    // Where the hull meets the water: a thin foam ring hugging her at the waterline (it rides every wave: the gap is
    // measured at the water's own height), lace streaming along her sides and a bow wave that grow with speed, the
    // churned water under her stern, and spray-white water round the bow when she slams.
    float hullFoam = 0.0, hullFoamX = 0.0;
    if (hullG < 8.0 * uHullM.z + 2.0) {
      vec4 hf = twHullFoam(hullB, hullG, uHullZ, uHullM, twHullSt(uHullZ.x).x, twHullSt(mix(uHullZ.y, uHullZ.x, 0.12)).x, fcH, bow, fp);
      col = mix(col, mix(cShallow, uFoam, 0.30), clamp(hf.z, 0.0, 1.0) * 0.4 * lit);
      foam = max(foam, hf.x); lace = max(lace, hf.y); hullFoam = hf.z;
      col *= 1.0 - hf.w;
    }
    if (hullXK >= 0 && hullXG < 8.0 * uHullXM[hullXK].z + 2.0) {   // another boat's
      vec4 hf = twHullFoam(hullXB, hullXG, uHullXZ[hullXK], uHullXM[hullXK], twHullXSt(hullXK, uHullXZ[hullXK].x).x, twHullXSt(hullXK, mix(uHullXZ[hullXK].y, uHullXZ[hullXK].x, 0.12)).x, fcH, bow, fp);
      foam = max(foam, hf.x); lace = max(lace, hf.y); hullFoamX = hf.z * uHullXC[hullXK].w;
      col *= 1.0 - hf.w;
    }
    if (paw > 0.0) {   // seaway: the cat's-paw darkens the water (less sky in the ruffled surface), speckled by its ripples
      float pd = 0.36 * paw * (0.75 + 0.5 * n2);
      col *= 1.0 - pd;
      alpha = mix(alpha, max(alpha, 0.85), pd);
    }
    if (uStormSea.w > 0.0) {   // under the squall: the front lies near black on the water, the sea in its shade a slate green, and where the rain comes down it is beaten pale
      col *= 1.0 - min(0.62, 0.46 * sqs.x + 0.34 * sqs.y); col = mix(col, vec3(0.74, 1.04, 1.10) * dot(col, vec3(0.3, 0.5, 0.2)), 0.5 * sqs.x); col = mix(col, mix(uStormCol, uFoam, 0.30), sqs.z * (0.16 + 0.22 * n1) * smoothstep(120.0, 500.0, camDist));
      alpha = max(alpha, 0.9 * max(sqs.x, sqs.y));
    }
    float white = max(foam, lace);
    vec3 foamC = uFoam * (1.0 - 0.6 * uNight);
    if (uNight > 0.0 && white > 0.0) {   // by night a sheet of foam is not one even grey: its bubbles hold the moon in places and lie dark in others, thin foam is hardly seen, and it is torn at its edges
      float nt = uNight * uDetailK, mo = clamp(0.55 * ft.y + 0.45 * ft.z + 0.9 * (dot(Nd, uSun) - uSun.y), 0.0, 1.0);
      white *= mix(1.0, smoothstep(0.05, 0.62, white + (ft.y - 0.5) * 0.55), 0.8 * nt); foamC *= mix(1.0, 0.42 + 1.05 * smoothstep(0.25, 0.75, mo), nt);
    }
    if (uDetailK > 0.0) {
      // Foam is lit like anything else: brighter on the faces turned to the light, greyer in shade, and it takes some of the
      // sky over it (warm at sunset, blue-grey under cloud), so it is never one flat white.
      float fl = clamp(dot(Nd, uSun) * 1.25, 0.0, 1.0) * uKeyK * lit;
      vec3 lf = foamC * (0.70 + 0.30 * fl) + skyRef * 0.12;
      foamC = mix(foamC, lf * (0.76 + 0.48 * froth), uDetailK);   // (froth: 0.5 but close by)
    }
    foamC *= mix(vec3(1.0), vec3(0.76, 0.81, 0.81) + 0.30 * ft.y, pk);
    // (thin foam lets the lit water through: it is pale sea green, not the lilac that white over deep blue makes)
    col = mix(col, mix(mix(cMid, cShallow, 0.65), foamC * mix(vec3(0.84, 1.0, 0.95), vec3(1.0), smoothstep(0.35, 0.9, white)), smoothstep(0.0, 0.55, white)), white);   // (at night foam is only as bright as the moon and the lanterns make it: the lamps' own light is added below)
    col = mix(col, uGlint, glint * 0.9);
    col += (uGlint * 0.55 + 0.25) * (hot * (1.0 - 0.75 * uNight));   // (the heart of a sparkle is brighter than white paper)
    white = max(white, glint * 0.9);
    col *= 1.0 - spoutDark * (1.0 - white);   // the dark spot and dark streaks under a waterspout
    alpha = max(alpha, white * mix(0.95, 0.32, uDive));

    // Lantern light: a soft pool under each lamp and a wobbly reflection streak toward the camera.
    vec3 lampAdd = vec3(0.0);
    for (int i = 0; i < ${LAMP_COUNT}; i++) {
      vec4 Lp = uTwLampPos[i];
      if (Lp.w <= 0.0) continue;
      vec3 d = Lp.xyz - vWorld; float dist = length(d);
      // a soft pool that fades out gently and breaks up on the ripples (the faces turned to the lamp catch more of it)
      if (dist > Lp.w * 3.0 && length(d.xz) > Lp.w * 0.6) continue;   // (beyond both the pool and the glitter: they are 0 there)
      float pr = clamp(length(d.xz) / (Lp.w * 0.6), 0.0, 1.0), pool = (1.0 - pr * pr) * (1.0 - pr * pr);
      float face = max(dot(Nd, d / dist), 0.0);
      pool *= 0.45 + 0.75 * smoothstep(0.80, 0.99, face) + 0.25 * (n2 - 0.5);
      float spec = pow(max(dot(R, d / dist), 0.0), 110.0) * (1.0 - smoothstep(Lp.w, Lp.w * 3.0, dist));   // a glitter path, not a wash
      lampAdd += uTwLampCol[i] * (vec3(0.42, 0.95, 1.05) * pool * 0.2 + spec * (0.35 + 0.8 * tw));   // (the sea takes the red out of the pool: lamplit water is dim green gold, not brown; the glitter keeps the lamp's own colour)
    }
    lampAdd *= 0.55 / (0.55 + max(lampAdd.r, max(lampAdd.g, lampAdd.b)));   // soft ceiling: a warm pool, never a white blowout
    col += lampAdd;
    alpha = max(alpha, clamp(dot(lampAdd, vec3(0.4)), 0.0, 0.85));

    // Bioluminescence: sparkles stirred up around the moving boat and swimmers, a glow in the shore break, and
    // sparks where the whitecaps break.
    if (uBio > 0.0) {
      float spN = ${nz('p', 2.4, '+ vec2(uT * 0.9, -uT * 0.6)')} * ${nz('p', 5.3, '- uT * 1.1')}, spk = smoothstep(0.30, 0.42, spN) * smoothstep(0.35, 0.75, ft.y);   // (sparks among the bubbles, never one bright blob)
      // (the whitecaps glow only in scattered patches and faintly: whole crest lines lit at once read as regular stripes)
      float spkS = smoothstep(0.22, 0.5, spN);   // softer-edged patches for the glow round a swimmer or hull
      float bio = shore * 0.06 * (0.4 + spk) + breaking * capPatch * (0.02 + 0.85 * spk * spk) * 0.3 * (1.0 - 0.6 * uDetailK);   // (a faint base and a few bright sparks)
      bio += (hullFoam * uBioPts[0].w + hullFoamX) * (0.25 + 1.2 * spk);   // the boat (and any other boat): light where she breaks the water, nowhere else
      for (int i = 0; i < 2; i++) {
        vec4 B = uBioPts[i];
        if (B.w <= 0.0 || (i == 0 && uHullZ.z > 0.5)) continue;
        float f = 1.0 - smoothstep(B.z * 0.35, B.z, length(vWorld.xz - B.xy));
        bio += f * B.w * (spkS * 1.0 + 0.10);
      }
      bio *= uBio * (1.0 - 0.93 * (1.0 - smoothstep(0.5, 6.0, depth)) * wet);   // wading water over a pale seabed glows less: it was a bright teal pool
      col += uBioCol * bio;
      alpha = max(alpha, clamp(bio, 0.0, 0.9));
    }

    col *= 1.0 + (1.0 - uDive) * clamp(${glf(0.26 / HILL_WAVES.reduce((a, w) => a + w.A0, 0))} * hillL.x - 1.5 * dot(hillL.yz, sunH0), -0.34, 0.34);   // (a storm's hills are wide: from a height only light on their tops and dark in the valleys shows them)
    // Distance haze, matching scene.fog.
    // and a horizon haze band: the flatter the view along the sea, the more the water melts into the horizon colour, so
    // the sea and the sky above it meet with no edge (perspective squeezes the far sea into a few pixels, which a
    // distance-only haze leaves as a dark strip).
    // (thicker or thinner with the weather and the washed air, and thinner when the camera is up a hill: twHazeScale)
    float hzDist = camDist * mix(twHazeScale(cameraPosition.y, vWorld.y), 1.0, uDive);
    float fogK = twAirK(uFogNear, uFogFar, hzDist);
    float hz = twSeaBand(camDist, V.y) * (1.0 - uDive);   // (horizon.js: the band comes in with range, so far shores keep their water)
    fogK = 1.0 - (1.0 - fogK) * (1.0 - 0.97 * hz);
    // (far haze is the sky's own horizon colour, glow included; but the horizon band is the far sea mirroring what stands
    //  beyond it, so where an island or a sail is mirrored the band takes that instead of the sky, under the distance haze)
    col = mix(col, mix(mix(uFogCol, twHorizon(V), fogK), reflCol, occl * 0.9 * (1.0 - twAirK(uFogNear, uFogFar, hzDist))), fogK);
    alpha = mix(alpha, 1.0, fogK);
    // Looking into the water (refraction): what lies under it, from the copy of the scene made just before the sea was
    // drawn, looked up a little way along the waves' slope (more through deeper water, none at the waterline) and tinted by
    // the water it is seen through: clear over sand at the edge, turquoise over the shallows, deep blue as it deepens.
    // A sample that lands on something in front of the water (a hull above it, the shore) is not used: the straight-through
    // one is, so nothing standing in the water gets a halo. The surface's own colour then goes over it as before.
    vec3 under = vec3(0.0); float underK = 0.0, clearK = 0.0;
    if (uGrabInfo.x > 0.5 && alpha < 0.999) {
      // (suv, zW, thick0: the shoreline block above. The depth buffer gives the straight line of sight; light bends down into the
      //  water, so the path it really takes is the depth of the point seen over the cosine of the bent ray: never more than about
      //  1.5 times the depth)
      // The picture is shifted over the water by the smooth waves' slope alone (bendS), as many metres as the seabed there is deep, up to
      // BEND.max: the depth map's own smooth depth, not the distance to whatever stands in this pixel, which jumps at every edge and cut copies out of it.
      vec3 sh = (viewMatrix * vec4(-bendS.x, 0.0, -bendS.y, 0.0)).xyz * (${glf(BEND.max / 4)} * clamp(dC, 0.0, 4.0) * (1.0 - smoothstep(0.0, 0.4, uDive) * 0.5) / zW);
      vec2 dv = sh.xy * vec2(uGrabPx.x / uGrabPx.y, 1.0) * (0.5 * uGrabInfo.w) + (suv - 0.5) * sh.z, eg = mix(suv, 1.0 - suv, step(0.0, dv));
      vec2 ruv = suv + dv * eg / sqrt(eg * eg + 6.0 * dv * dv + 1e-9);   // (nothing to look up beyond the edge of the picture. The shift comes to nothing there over a way in keeping with its size, so what lies there is drawn at most some 1.7 times as large: over a fixed narrow border it was pulled into long stripes)
      float thick1 = (twViewZ(texture2D(uGrabDepth, ruv).r) - zW) * toPath;
      // What is close under the surface is hardly shifted (a pile runs on unbroken at the waterline), and neither is a look-up that would land on it from beside it (or it is seen twice).
      float shF = clamp(min(thick0, max(thick1, 0.0)) * cosT * 2.8, 0.0, 1.0);
      if (shF < 1.0) { ruv = suv + (ruv - suv) * shF; thick1 = (twViewZ(texture2D(uGrabDepth, ruv).r) - zW) * toPath; }
      // (the smoothed rim of a pile or a hull above the water is a pixel wide and has the depth of what is behind it: it drew a dotted ghost of that edge. Close by, a pixel either side is looked at too)
      if (camDist < 40.0) {
        vec2 e = vec2(1.5 * uGrabPx.x, 0.0);
        float zl = twViewZ(texture2D(uGrabDepth, ruv - e).r), zr = twViewZ(texture2D(uGrabDepth, ruv + e).r), nb = (min(zl, zr) - zW) * toPath;
        if (thick1 - nb > 0.4) { if (nb * cosT < 0.36) ruv += (zl < zr ? 1.4 : -1.4) * e; }   // (that edge is in the air, or so close under the surface that it is not shifted itself: a step aside, onto what is behind it)
        else if (nb < 0.0) thick1 = min(thick1, 0.0);
      }
      float ok = smoothstep(0.0, 0.05, thick1);                                            // behind the water there: usable
      vec4 seen4 = texture2D(uGrabTex, ruv); if (ok < 1.0) seen4 = mix(texture2D(uGrabTex, suv), seen4, ok);   // (the straight one is only read where it is used)
      if (seen4.a < 0.985 && ok > 0.99 && thick1 < 24.0 && camDist < 160.0) {   // a reef is softened by the water over it, more the deeper it lies  (two more looks at the picture, taken only on the reef itself)
        vec2 so = vec2(uGrabPx.x / uGrabPx.y, 1.0) * min((0.02 + ${glf(SEA_LOOK.canopySoft)} * thick1) * uGrabInfo.w / (2.0 * zW), 0.0018);
        vec4 s1 = texture2D(uGrabTex, ruv + so * vec2(0.9, 0.45)), s2 = texture2D(uGrabTex, ruv - so * vec2(0.9, 0.45));
        seen4 = 0.5 * (s1 + s2);
      }
      vec3 seen = twToLin(seen4.rgb);
      float reef = (1.0 - clamp(seen4.a, 0.0, 1.0)) * (1.0 - uDive);   // living reef marks itself in the alpha (coral-look.js CANOPY)
      float th = mix(thick0, max(thick1, 0.0), ok);
      // (red goes first and fast, blue last: clear tropical water, so white sand a few metres down reads saturated turquoise)
      vec3 sigma = vec3(0.26, 0.052, 0.03) * (1.0 + 4.0 * uMurk * (1.0 - 0.7 * uDive) + 2.0 * uWarm) / uTwClarity * (1.0 - 0.74 * uDive);
      // Where the real seabed falls away in a step the baked depth map does not show (a shelf edge, a reef wall), the true
      // thickness jumps and the water colour with it, drawing a hard teal-to-blue line. Where the two disagree a lot the
      // thickness follows the blurred depth instead, over the same wide band the surface colour uses.
      // Kelp: a full yellow-brown (hardly any blue in it, which sand has) that hangs clear of the seabed. It is seen through the water over
      // it, not through the depth below it, and is neither sand to be paled nor reef to be warmed: brown and olive blades.
      float kelp = uKelp > 0.0 ? smoothstep(0.45, 0.68, 1.0 - seen.b / max(max(seen.r, seen.g), 1e-3)) * smoothstep(1.2, 3.0, dC - th * cosT) * (1.0 - uDive) : 0.0;
      float kelpN = kelp * (1.0 - smoothstep(0.7, 2.6, th * cosT) * smoothstep(12.0, 45.0, camDist));   // (its stalks, deeper down, are lost in the water from a way off: only the blades near the top show there)
      // Over deep water, what lies clear of the bottom is a whale, a fish, a swimmer or a hull. It keeps its own colour, light and shade (its sides
      // darker than its back), and the deep blue closes over it quickly: near the top clear, a few metres down a shape, then nothing.
      // cover: how much of it is in this pixel, from four looks round it (taken only on the thing itself), so its outline is no staircase.
      float swim = (1.0 - reef) * (1.0 - uDive) * (1.0 - kelp) * smoothstep(18.0, 26.0, dC) * smoothstep(14.0, 22.0, depth) * (1.0 - smoothstep(0.50, 0.72, th * cosT / max(depth, 1.0))), cover = 1.0;
      if (swim > 0.01) {
        vec2 e = uGrabPx * 1.5, q = e * 0.3; float zb = zW + (th + 6.0) / toPath;
        cover = 0.25 * (step(twViewZ(texture2D(uGrabDepth, ruv + vec2(e.x, q.y)).r), zb) + step(twViewZ(texture2D(uGrabDepth, ruv + vec2(-q.x, e.y)).r), zb) + step(twViewZ(texture2D(uGrabDepth, ruv + vec2(-e.x, -q.y)).r), zb) + step(twViewZ(texture2D(uGrabDepth, ruv + vec2(q.x, -e.y)).r), zb));
        cover = mix(1.0, 0.15 + 0.85 * cover, swim * smoothstep(0.1, 0.5, th));
        seen *= mix(1.0, 0.95 - 0.60 * (1.0 - min(abs(sN.y) / max(length(sN), 1e-9) * 1.3, 1.0)) * smoothstep(5.0, 12.0, camDist), swim * smoothstep(0.1, 0.8, th));
      }
      // (in a bay the blurred depth is the land's, next to nothing: there the plain one is followed. And looking out over the edge of a shelf the eye
      //  meets no seabed at all: that counts as 14 m more and not as a mile of water, or the sea is ink there beside turquoise: Gullhaven)
      float dR = mix(max(depth, dC), dC, smoothstep(1.0, 3.0, dC)), dX = th * cosT - dR;
      // (only where the bottom lies deeper than the blurred depth. What stands above it, a coral head, a wreck, a fish, is seen through its own water, or it fades out)
      // (nor does that begin at the shelf's lip, which drew the lip as a straight hard line, pale on one side and dark on the other: the depth under the surface runs on across it,
      //  so the water takes its colour from that, over the shelf's own pale sand, and goes down to the deep as the depth does)
      float over = smoothstep(2.5, 9.0, dX) * max(smoothstep(1.0, 3.0, dR), smoothstep(14.0, 40.0, dX)) * (1.0 - uDive) * (1.0 - swim) * (1.0 - kelp);
      th = mix(th, (max(dR, 0.0) + 0.1 * min(dX, 14.0) * smoothstep(6.0, 16.0, dC)) / cosT, over);   // (over deep water a thing near the surface is a swimmer or a hull, not the seabed: it is seen through its own water)
      seen = mix(seen, vec3(0.70, 0.64, 0.54) * uSeaKey, 0.85 * over * (1.0 - reef) * (1.0 - smoothstep(7.0, 17.0, dC)));
      // The light crosses the water twice: down from the surface to the seabed along the sunbeam (about the depth there),
      // then back up to the eye (th). The seabed's own colour is washed toward its plain brightness by the water between
      // (scattering), and that brightness the water then colours: pale sand turns turquoise, dark reef and grass stay dark.
      // Looking far along shallow water the eye does not see down into it: what stands on the bottom (piles, boulders, coral) dissolves into the
      // colour the water has over plain sand there. Not near the boat, nor from a masthead or a hill, and a living reef keeps some of itself.
      float gz = (1.0 - smoothstep(0.035, 0.13, V.y)) * smoothstep(30.0, 110.0, camDist) * (1.0 - uDive) * (1.0 - kelp) * (1.0 - 0.45 * reef * smoothstep(0.03, 0.08, V.y));
      if (gz > 0.0) {
        float gd = max(depth, 0.0) / cosT;
        th = mix(th, max(th, min(gd, th + 12.0)), gz); seen = mix(seen, vec3(0.62, 0.56, 0.44) * uSeaKey, 0.93 * gz * smoothstep(0.3, 1.2, gd));
      }
      float seenL = dot(seen, vec3(0.2126, 0.7152, 0.0722)), pale = smoothstep(${glf(SEA_LOOK.reefLo)}, ${glf(SEA_LOOK.reefHi)}, seenL / max(uSeaKey, 0.03));
      // reefK: what is dark near by under clear water and is no living reef: a shadow on the sand, bare rock, grass. It keeps its own light (sand in
      // a boat's shadow is dark enough), cooled a little: the blue of the sky and the water is all that still reaches it.
      float reefK = (1.0 - smoothstep(0.20, 0.40, seenL / max(uSeaKey, 0.03))) * (1.0 - smoothstep(3.0, 14.0, th * cosT)) * (1.0 - smoothstep(60.0, 190.0, camDist)) * smoothstep(0.01, 0.20, V.y) * (1.0 - smoothstep(14.0, 24.0, dC)) * (1.0 - uDive) * (1.0 - uMurk) * (1.0 - 0.9 * uNight) * (1.0 - kelp) * (1.0 - reef);
      // hueK: of these, what has a strong colour of its own (a fish, grass, a tarred pile) and is no shaded sand keeps it. (By a low sun all sand is that yellow: not then.)
      float hueK = reefK * smoothstep(0.64, 0.86, 1.0 - min(seen.r, min(seen.g, seen.b)) / max(max(seen.r, max(seen.g, seen.b)), 1e-3)) * smoothstep(0.2, 0.5, uSun.y);
      // A quay's face goes straight down: it is no reef, and the light the water sends back stands before it as it does before the sand. (Kept clear and dark it met the turquoise beside it along a hard line.)
      float face = (1.0 - smoothstep(0.06, 0.22, abs(sN.y) / max(length(sN), 1e-9))) * smoothstep(1.5, 4.0, th) * (1.0 - uDive) * (1.0 - kelp) * (1.0 - reef) * (1.0 - hueK / max(reefK, 1e-3)); reefK *= 1.0 - face;
      // The living reef, drawn as a canopy of colonies: its own light, dark and colour are kept as they are (no darkening, hardly any wash), and the
      // water takes them slowly close by and at its full rate far off and deep down, so a reef dissolves into the blue instead of ending at a line.
      float reefN = reef * (1.0 - 0.9 * gz) * (1.0 - 0.5 * smoothstep(80.0, 500.0, camDist)) * (1.0 - 0.7 * smoothstep(4.0, 16.0, th * cosT)) * (1.0 - 0.8 * uMurk);
      kelp *= 1.0 - reef; kelpN *= 1.0 - reef; sigma *= mix(vec3(1.0), vec3(${SEA_LOOK.canopyKeep.map(glf).join(', ')}), reefN);
      sigma *= mix(vec3(1.0), vec3(0.2, 0.6, 0.7), hueK) * mix(1.0, ${glf(SEA_LOOK.kelpKeep)}, kelpN);
      sigma = mix(sigma, max(sigma, vec3(0.34, 0.11, 0.06)), swim);
      // Her own keel, seen slantwise from off her side: a deep fin was a flat grey-green patch under her, taken for a reflection that did not fit her. At that angle the water gives back
      // the light above it more than it shows what is under it: only the top of it is left, going down into the blue. (Not looking down at her, nor from close by)
      float fin = swim * smoothstep(9.0, 18.0, camDist) * (1.0 - smoothstep(0.42, 0.75, V.y)) * (1.0 - smoothstep(4.0, 9.0, hullG)) * uHullZ.z;
      cover *= mix(1.0, 0.34 * exp(-0.55 * th * cosT), clamp(fin, 0.0, 1.0));
      vec3 T = exp(-sigma * (th + 1.1 * th * cosT)) * cover;
      // Reefs to steer by: under a metre or more of water the dark of coral, rock and grass goes darker and pale sand paler, so
      // a reef is a dark patch on the turquoise from far off and not a thing of thin outlines.
      seen *= mix(vec3(1.0), mix(mix(vec3(${glf(SEA_LOOK.reefDark)}), mix(vec3(${SEA_LOOK.darkNear.map(glf).join(', ')}), vec3(1.5, 1.4, 1.4), hueK), reefK), vec3(${glf(SEA_LOOK.sandLight)}), pale), smoothstep(0.7, 2.6, th) * (1.0 - uDive) * (1.0 - kelp) * (1.0 - reef) * (1.0 - face) * (1.0 - swim));
      if (reef > 0.0) seen *= mix(vec3(1.0), vec3(${SEA_LOOK.canopyGain.map(glf).join(', ')}) * mix(vec3(0.52, 1.0, 1.65), vec3(1.0), max(smoothstep(0.12, 0.5, uSun.y), uNight)) * (1.0 + 1.1 * net), reef);
      // A head's shadow on the sand beside it: is anything standing on the way to the sun, a man's height over the bottom? (one look at the depth picture)
      float shK = (1.0 - reef) * smoothstep(0.8, 2.0, thick1) * (1.0 - smoothstep(9.0, 16.0, th * cosT)) * (1.0 - smoothstep(110.0, 220.0, camDist)) * smoothstep(0.2, 0.5, uSun.y) * (1.0 - uMurk) * (1.0 - uDive) * (1.0 - uNight);
      if (shK > 0.01) {
        float zs = thick1 / toPath + zW; vec3 sq = (viewMatrix * vec4(cameraPosition + (vWorld - cameraPosition) * (zs / zW) + uSun * (${glf(SEA_LOOK.shadeUp)} / max(uSun.y, 0.35)), 1.0)).xyz;
        float dz = -sq.z - twViewZ(texture2D(uGrabDepth, 0.5 + 0.5 * sq.xy * uGrabInfo.w * vec2(uGrabPx.x / uGrabPx.y, 1.0) / max(-sq.z, 0.1)).r);
        seen *= 1.0 - ${glf(SEA_LOOK.shade)} * shK * smoothstep(0.1, 0.9, dz) * (1.0 - smoothstep(4.0, 7.0, dz));
      }
      if (uDive > 0.0) {
        // The dive view: the bottom drawn as a chart of itself. Its slopes are lit from the upper left by their own shape (from the
        // depth picture), high ground warm and pale, low ground cool and blue, its colours full, and as bright at dusk as by day.
        vec3 Pw = vWorld - V * (max(twViewZ(texture2D(uGrabDepth, suv).r) - zW, 0.0) * camDist / zW);   // (straight through: the ripples' bending would show as a hatching)
        vec3 nw = cross(dFdy(Pw), dFdx(Pw)); nw *= (nw.y < 0.0 ? -1.0 : 1.0) / max(length(nw), 1e-6);
        float rel = clamp(dot(nw, vec3(-0.46, 0.78, -0.42)) / 0.78, 0.0, 1.35), dn = max(uTwSea - Pw.y, 0.0);
        // (a low sun is orange: most of that is taken out, or the whole bottom turns yellow)
        float lowS = 1.0 - smoothstep(0.15, 0.55, uSun.y);
        vec3 ds = seen * mix(vec3(1.0), vec3(0.72, 1.0, 1.55), lowS * (1.0 - uNight));
        float dl = dot(ds, vec3(0.2126, 0.7152, 0.0722)) / max(uSeaKey, 0.12);
        // the water over it: sunlit turquoise over the shallows, a full blue in the deep, and light where it is light, so what lies there keeps its own colour
        vec3 tint = mix(vec3(0.44, 0.96, 1.0), vec3(0.20, 0.60, 1.05), smoothstep(1.0, 22.0, dn));
        float chroma = smoothstep(0.25, 0.8, (max(ds.r, max(ds.g, ds.b)) - min(ds.r, min(ds.g, ds.b))) / max(max(ds.r, max(ds.g, ds.b)), 0.02)) * (1.0 - 0.8 * smoothstep(0.28, 0.6, dl));   // coral, weed and fish, not pale sand
        ds = mix(vec3(dl), ds / max(uSeaKey, 0.12), mix(0.3, 1.35, chroma));
        if (dl > 0.38) ds *= (0.38 + 0.26 * (1.0 - exp((0.38 - dl) / 0.26))) / dl;   // white sand under a metre or two of water is held back, or it glares and hides its own shape
        vec3 dv = ds * mix(tint, vec3(0.95, 1.0, 1.0), 0.65 * chroma) * (0.58 + 0.46 * rel);
        dv *= 1.12 * mix(1.0, 0.62, uNight);
        seen = mix(seen, max(dv, 0.0), uDive);
      }
      seen = mix(seen, vec3(dot(seen, vec3(0.2126, 0.7152, 0.0722))), (1.0 - 0.75 * uDive) * mix(${glf(SEA_LOOK.washTop)}, -0.2, max(hueK, swim)) * (1.0 - kelp) * (1.0 - reef) * (1.0 - exp(-th * ${glf(SEA_LOOK.washTopK)})));   // (below 0: a little more colour than it has, to be read through the glitter)
      seen = max(seen, 0.0);
      // the light the water itself sends back: the colour of the water seen from inside it (sky.js uwShallow, uwDeep, as the
      //  toon tint used before), cyan over the shallows to cobalt, carrying the sea zone's tint; dimmer in murky or dark water.
      //  (most of it only where the water is deep enough to send much back: over a shallow reef the reef's dark shows)
      vec3 zs = cShallow / max(uShallow, vec3(1e-3)), zd = cDeep / max(uDeep, vec3(1e-3));
      vec3 body = mix(uUwShallow * zs, uUwDeep * zd, max(smoothstep(0.0, 1.0, th / (28.0 * uTwClarity)), swim));
      body *= (1.0 - clamp((1.0 - uTwClarity) * 0.8, 0.0, 0.6)) * mix(0.55, 1.0, smoothstep(1.0, 8.0, th));
      under = seen * T + body * mix(1.0, 0.8 / max(uSeaKey, 0.3), 0.6 * uDive) * (1.0 - T) * (1.0 - 0.42 * shade);
      underK = 1.0; clearK = ${glf(SEA_LOOK.kelpClear)} * kelpN + ${glf(SEA_LOOK.canopyClear)} * reefN + 0.55 * swim * cover * exp(-0.22 * th) * (1.0 - smoothstep(0.0, 0.3, white));   // (never the foam)
    }
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    if (underK > 0.0) gl_FragColor = vec4(mix(twToSrgb(under), gl_FragColor.rgb, alpha * (1.0 - clearK)), 1.0);   // (mixed as the blend did: in display values)
#ifdef TW_DEBUG_FLAT
    gl_FragColor = vec4(0.0, 1.0, 0.0, 1.0);   // tests/water/hullmask.mjs: every water pixel flat green, to count where the sea is drawn
#endif
  }`;

// Water mesh: a uniform 1 m grid over the middle 160 m, then square rings whose spacing doubles outward (2, 4, 8 m) out
// to 704 m, each ring stitched edge to edge to the next (no T-junctions, so no cracks under the waves). Every spacing
// divides the 8 m snap step. (Performance pass: the earlier rectilinear grid carried its 1 m rows all the way to the edge,
// about 346k triangles; this has the same spacing at every distance from the focus for about half of that.)
const GRID_SNAP = 8;
function squareLoop(a, s) { // points around the square of half-size a, spacing s, the same order buildWaterSkirt stitches
  const n = (2 * a) / s, pts = [];
  for (let k = 0; k < n; k++) pts.push(-a + k * s, -a); for (let k = 0; k < n; k++) pts.push(a, -a + k * s);
  for (let k = 0; k < n; k++) pts.push(a - k * s, a); for (let k = 0; k < n; k++) pts.push(-a, a - k * s);
  return pts;
}
function stitchLoops(pos, idx, inner, innerBase, outer) { // appends `outer` and the band of triangles between the two loops
  const outerBase = pos.length / 3, nI = inner.length / 2, nO = outer.length / 2;
  for (let i = 0; i < outer.length; i += 2) pos.push(outer[i], 0, outer[i + 1]);
  let i = 0, o = 0;
  while (i < nI || o < nO) {
    const I0 = innerBase + (i % nI), O0 = outerBase + (o % nO);
    if (o < nO && (i >= nI || (o + 1) / nO <= (i + 1) / nI)) { idx.push(I0, outerBase + ((o + 1) % nO), O0); o++; }
    else { idx.push(I0, innerBase + ((i + 1) % nI), O0); i++; }
  }
  return outerBase;
}
function buildWaterGeometry() {
  const H = 80, pos = [], idx = [], n = 2 * H + 1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) pos.push(-H + i, 0, -H + j);
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
    idx.push(a, d, b, b, d, e);
  }
  let inner = squareLoop(H, 1), innerBase = pos.length / 3;
  for (let k = 0; k < inner.length; k += 2) pos.push(inner[k], 0, inner[k + 1]);   // the grid's edge again, in loop order
  let a = H;
  for (const [s, end] of [[2, 160], [4, 320], [8, 704]]) {
    while (a < end) { a += s; const outer = squareLoop(a, s); innerBase = stitchLoops(pos, idx, inner, innerBase, outer); inner = outer; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

// The water grid split into pieces for frustum culling: the middle +-40 m square (always in view: the camera is near
// the focus) and 12 angular sectors in three rings (40-160, 160-320, 320-704 m) for the rest. They share the full grid's vertex buffer; each has its own index and a
// bounding sphere padded for the wave displacement.
function splitWater(full, R0 = 40, NS = 12, RINGS = [160, 320]) {
  const P = full.attributes.position, I = full.index.array, NR = RINGS.length + 1, parts = Array.from({ length: NS * NR + 1 }, () => []);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const cx = (P.getX(a) + P.getX(b) + P.getX(c)) / 3, cz = (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3, r = Math.max(Math.abs(cx), Math.abs(cz));
    let ring = 0; while (ring < RINGS.length && r > RINGS[ring]) ring++;
    const k = r < R0 ? NS * NR : ring * NS + Math.min(NS - 1, Math.floor((Math.atan2(cz, cx) / (2 * Math.PI) + 0.5) * NS));
    parts[k].push(a, b, c);
  }
  return parts.filter((idx) => idx.length).map((idx) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', P); g.setIndex(idx);
    const box = new THREE.Box3(), v = new THREE.Vector3();   // over this piece's vertices only (not the shared buffer's)
    for (let i = 0; i < idx.length; i++) box.expandByPoint(v.fromBufferAttribute(P, idx[i]));
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 30;   // waves (and a rogue wave) move vertices a few metres
    return g;
  });
}

// Far water (Phase 3 world): square rings from the grid's edge (704 m, 8 m spacing) out to 8 km, the spacing doubling
// ring by ring and stitched edge to edge, so the sea reaches the horizon for a few thousand triangles.
function buildWaterSkirt() {
  const rings = [[704, 8], [800, 16], [1024, 32], [1408, 64], [2048, 128], [3072, 256], [4608, 512], [8192, 1024]];
  const loop = (a, s) => { const n = (2 * a) / s, pts = [];
    for (let k = 0; k < n; k++) pts.push(-a + k * s, -a); for (let k = 0; k < n; k++) pts.push(a, -a + k * s);
    for (let k = 0; k < n; k++) pts.push(a - k * s, a); for (let k = 0; k < n; k++) pts.push(-a, a - k * s);
    return pts; };
  const pos = [], idx = [];
  let inner = loop(...rings[0]), innerBase = 0;
  for (let i = 0; i < inner.length; i += 2) pos.push(inner[i], 0, inner[i + 1]);
  for (let r = 1; r < rings.length; r++) {
    const outer = loop(...rings[r]), outerBase = pos.length / 3, nI = inner.length / 2, nO = outer.length / 2;
    for (let i = 0; i < outer.length; i += 2) pos.push(outer[i], 0, outer[i + 1]);
    let i = 0, o = 0;
    while (i < nI || o < nO) {
      const I0 = innerBase + (i % nI), O0 = outerBase + (o % nO);
      if (o < nO && (i >= nI || (o + 1) / nO <= (i + 1) / nI)) { idx.push(I0, outerBase + ((o + 1) % nO), O0); o++; }
      else { idx.push(I0, innerBase + ((i + 1) % nI), O0); i++; }
    }
    inner = outer; innerBase = outerBase;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

// Depth map: world.groundAt baked into a small texture around the boat, refreshed a few rows per frame.
const DEPTH_RANGE = 82;   // depth map covers -2 .. 80 m; the shader decodes with depthDecode
const DEPTH_N0 = 192, DEPTH_CELL0 = 3, DEPTH_REBAKE0 = 60, DEPTH_ROWS0 = 12;
// Far depth map (Phase 3 world): 24 m cells over 4.6 km so distant islands get their shallows and surf too.
const FAR_N = 192, FAR_CELL = 24, FAR_REBAKE = 600, FAR_ROWS = 6;
export function createDepthMap(uniforms, DEPTH_N = DEPTH_N0, DEPTH_CELL = DEPTH_CELL0, DEPTH_REBAKE = DEPTH_REBAKE0, DEPTH_ROWS = DEPTH_ROWS0, key = '', softKey = '') {
  const DEPTH_SIZE = DEPTH_N * DEPTH_CELL;
  // Optional soft copy (softKey): the same map at a quarter of the resolution and blurred, about 150 m wide (r), and
  // how much of the seabed around is cliff (g: the share of cells steeper than about 1 in 2, blurred the same way). The
  // shader colours the water by the soft depth, so a shelf that ends in a cliff still fades into deep water over a wide
  // band, and thickens the water over the cliff itself.
  const SN = DEPTH_N / 4, softA = softKey ? new Float32Array(SN * SN) : null, softD = softKey ? new Float32Array(SN * SN) : null;
  const metres = softKey ? new Float32Array(256) : null;
  if (softKey) for (let v = 0; v < 256; v++) metres[v] = (v / 255) * (v / 255) * DEPTH_RANGE - 2;
  const blur3 = (A, i, j) => {   // 3 x 3 binomial
    const i0 = Math.max(0, i - 1), i1 = Math.min(SN - 1, i + 1), j0 = Math.max(0, j - 1) * SN, j1 = Math.min(SN - 1, j + 1) * SN, jc = j * SN;
    return (A[j0 + i0] + A[j0 + i1] + A[j1 + i0] + A[j1 + i1] + 2 * (A[j0 + i] + A[j1 + i] + A[jc + i0] + A[jc + i1]) + 4 * A[jc + i]) / 16;
  };
  const softB = softKey ? new Uint8Array(SN * SN * 4).fill(255) : null;
  let softTex = null;
  if (softKey) {
    softB.fill(0); for (let i = 0; i < SN * SN; i++) softB[i * 4] = 255;
    softTex = new THREE.DataTexture(softB, SN, SN, THREE.RGBAFormat);
    softTex.minFilter = softTex.magFilter = THREE.LinearFilter; softTex.needsUpdate = true;
    uniforms[softKey].value = softTex;
  }
  let softRow = 0;   // rows of the soft copy worked out for the map being baked
  const softRows = (src, done) => {   // the rows of it that the first `done` rows of the map settle (each needs one more row of cells below)
    const N = DEPTH_N;
    for (; softRow < SN && (softRow * 4 + 4 < done || done >= N); softRow++) for (let i = 0, j = softRow; i < SN; i++) {   // 4 x 4 box: mean depth (as encoded), share of cliff cells
      let a = 0, c = 0;
      for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) {
        const x = i * 4 + u, y = j * 4 + v, x0 = Math.max(0, x - 1), x1 = Math.min(N - 1, x + 1), y0 = Math.max(0, y - 1), y1 = Math.min(N - 1, y + 1);
        a += src[y * N + x];
        const gx = (metres[src[y * N + x1]] - metres[src[y * N + x0]]) / ((x1 - x0) * DEPTH_CELL), gz = (metres[src[y1 * N + x]] - metres[src[y0 * N + x]]) / ((y1 - y0) * DEPTH_CELL);
        c += sstep(0.25, 0.7, Math.hypot(gx, gz));
      }
      softA[j * SN + i] = a / 16; softD[j * SN + i] = c / 16;
    }
  };
  const bakeSoft = () => {
    for (let j = 0, o = 0; j < SN; j++) for (let i = 0; i < SN; i++, o += 4) { softB[o] = blur3(softA, i, j); softB[o + 1] = clamp(blur3(softD, i, j), 0, 1) * 255; }
    softTex.needsUpdate = true;
  };
  const tex = new THREE.DataTexture(new Uint8Array(DEPTH_N * DEPTH_N).fill(255), DEPTH_N, DEPTH_N, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  uniforms['uDepthTex' + key].value = tex;
  const back = new Uint8Array(DEPTH_N * DEPTH_N);
  let world = null, cx = 0, cz = 0, nx = 0, nz = 0, row = -1, baked = false;
  // Performance (P2-02): both maps sit on a world lattice (the centre is rounded to the cell), so after a move most new
  // cells sample exactly the points the published map sampled. Those cells copy its byte instead of calling groundAt again:
  // the same point gives the same height, so the texture is byte-equal to a full bake (tests/water/depthmap-reuse-node.mjs).
  // A cell is reused only while nothing could have changed its height since it was computed: prevOk / backOk flag the
  // cells of the published map and of the map being baked; a ground-mod box (terrain.js groundModsChanged) clears the
  // cells inside it, and a new world, an origin shift or a region change clears them all.
  const pub = tex.image.data, prevOk = new Uint8Array(DEPTH_N * DEPTH_N), backOk = new Uint8Array(DEPTH_N * DEPTH_N);
  const colSrc = new Int32Array(DEPTH_N), rowSrc = new Int32Array(DEPTH_N);
  let groundSeen = groundDirtySince(Infinity).seq, regionSeen = REGION.pkg.atlas;
  const stats = { groundAt: 0, reused: 0 };
  const xAt = (c, i) => c + (i + 0.5 - DEPTH_N / 2) * DEPTH_CELL;   // (the exact expressions the bake samples at)
  const forget = () => { prevOk.fill(0); backOk.fill(0); };
  const dirtyCells = (ok, c0x, c0z, rows, D) => {   // clear the flags of the cells whose sample point lies in box D (padded a cell)
    const p = DEPTH_CELL;
    for (let j = 0; j < rows; j++) {
      const z = xAt(c0z, j); if (z < D.z0 - p || z > D.z1 + p) continue;
      for (let i = 0; i < DEPTH_N; i++) { const x = xAt(c0x, i); if (x >= D.x0 - p && x <= D.x1 + p) ok[j * DEPTH_N + i] = 0; }
    }
  };
  const checkChanges = () => {
    if (REGION.pkg.atlas !== regionSeen) { regionSeen = REGION.pkg.atlas; forget(); if (row >= 0) countFresh(); }
    const g = groundDirtySince(groundSeen);
    if (g.seq === groundSeen) return;
    if (g.boxes.length < g.seq - groundSeen) forget();   // some boxes already fell off terrain.js's list: trust nothing
    else for (const D of g.boxes) {
      if (!(Number.isFinite(D.x0) && Number.isFinite(D.z0) && Number.isFinite(D.x1) && Number.isFinite(D.z1))) { forget(); break; }
      if (baked) dirtyCells(prevOk, cx, cz, DEPTH_N, D);
      if (row >= 0) dirtyCells(backOk, nx, nz, Math.min(DEPTH_N, row + 1), D);
    }
    groundSeen = g.seq; if (row >= 0) countFresh();
  };
  const startBake = () => {   // map the new map's columns and rows onto the published map's (exact float equality of the sample points)
    for (let i = 0; i < DEPTH_N; i++) { colSrc[i] = -1; rowSrc[i] = -1; }
    if (!baked) return;
    const di = Math.round((nx - cx) / DEPTH_CELL), dj = Math.round((nz - cz) / DEPTH_CELL);
    for (let i = 0; i < DEPTH_N; i++) {
      const s = i + di; if (s >= 0 && s < DEPTH_N && xAt(cx, s) === xAt(nx, i)) colSrc[i] = s;
      const t = i + dj; if (t >= 0 && t < DEPTH_N && xAt(cz, t) === xAt(nz, i)) rowSrc[i] = t;
    }
  };
  // A bake takes as many frames as it has always taken (a row count each), but the ground calls, which are what it costs, are shared out
  // evenly: sailing north or south the new cells lie together in a few rows, and a frame used to take twelve rows of them at once.
  let col = 0, framesLeft = 0, fresh = 0;   // where the bake stands in its row; frames it has left; ground calls it still needs (counted)
  const isKept = (i) => rowSrc[row] >= 0 && colSrc[i] >= 0 && prevOk[rowSrc[row] * DEPTH_N + colSrc[i]] === 1;
  const countFresh = () => {
    const r = row, c = col; fresh = 0;
    for (; row < DEPTH_N; row++, col = 0) for (let i = col; i < DEPTH_N; i++) if (!isKept(i)) fresh++;
    row = r; col = c;
  };
  const bakeSome = () => {   // one frame of it
    let calls = framesLeft > 1 ? Math.ceil(fresh / framesLeft) : Infinity; framesLeft--;
    for (; row < DEPTH_N; row++, col = 0) {
      const z = nz + (row + 0.5 - DEPTH_N / 2) * DEPTH_CELL, t = rowSrc[row], o = row * DEPTH_N;
      for (; col < DEPTH_N; col++) {
        const i = col, s = colSrc[i];
        if (t >= 0 && s >= 0 && prevOk[t * DEPTH_N + s]) { back[o + i] = pub[t * DEPTH_N + s]; backOk[o + i] = 1; stats.reused++; continue; }
        if (calls-- <= 0) { if (softTex) softRows(back, row); return; }
        const d = -world.groundAt(nx + (i + 0.5 - DEPTH_N / 2) * DEPTH_CELL, z); stats.groundAt++; fresh--;
        back[o + i] = Math.sqrt(clamp((d + 2) / DEPTH_RANGE, 0, 1)) * 255;   // sqrt: fine near the shore, reaches 80 m
        backOk[o + i] = 1;
      }
    }
    if (softTex) softRows(back, row);
    if (framesLeft > 0) return;   // (all sampled before its last frame: it is still shown in the frame it always was)
    tex.image.data.set(back); tex.needsUpdate = true;   // finished: publish
    prevOk.set(backOk);
    if (softTex) bakeSoft();
    cx = nx; cz = nz; row = -1; baked = true;
    uniforms['uDepthRect' + key].value.set(cx, cz, DEPTH_SIZE);
  };
  return {
    attach(w) { if (w !== world) forget(); world = w; },
    // The origin moved (origin.js): the baked map stays where it was in the world, so only its rectangle moves.
    shift(dx, dz) {
      cx -= dx; cz -= dz; nx -= dx; nz -= dz;
      forget(); if (row >= 0) countFresh();   // (the lattice moves off the cells: 4096 m is not a whole number of them)
      if (baked) uniforms['uDepthRect' + key].value.set(cx, cz, DEPTH_SIZE);
    },
    update(focus) {
      if (!world || typeof world.groundAt !== 'function') return;
      checkChanges();
      if (row >= 0) { bakeSome(); return; }
      if (!baked || Math.abs(focus.x - cx) > DEPTH_REBAKE || Math.abs(focus.z - cz) > DEPTH_REBAKE) {
        nx = Math.round(focus.x / DEPTH_CELL) * DEPTH_CELL; nz = Math.round(focus.z / DEPTH_CELL) * DEPTH_CELL; row = col = softRow = 0;
        startBake(); framesLeft = baked ? Math.ceil(DEPTH_N / DEPTH_ROWS) : 1;   // the first bake is done in one go
        if (baked) countFresh(); bakeSome();
      }
    },
    stats, tex, busy: () => row >= 0,
  };
}

// Tiling smooth noise for the surface shader (256 px, 32 cells): r, g = two value noises, b, a = the slope of r.
// Mipmapped, so everything read from it settles down with distance instead of shimmering.
function makeNoiseTexture() {
  const N = 256, C = 32, S = N / C, data = new Uint8Array(N * N * 4);
  let seed = 90210; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const lat = [0, 1].map(() => { const a = new Float32Array(C * C); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; });
  const val = (L, x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % C) + C) % C, x1 = (x0 + 1) % C, y0 = ((yi % C) + C) % C, y1 = (y0 + 1) % C;
    return lerp(lerp(L[y0 * C + x0], L[y0 * C + x1], fx), lerp(L[y1 * C + x0], L[y1 * C + x1], fx), fy);
  };
  for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o += 4) {
    const x = (i + 0.5) / S, y = (j + 0.5) / S, e = 0.5 / S;
    data[o] = val(lat[0], x, y) * 255; data[o + 1] = val(lat[1], x, y) * 255;
    data[o + 2] = clamp(0.5 + (val(lat[0], x + e, y) - val(lat[0], x - e, y)) * S * 0.33, 0, 1) * 255;
    data[o + 3] = clamp(0.5 + (val(lat[0], x, y + e) - val(lat[0], x, y - e)) * S * 0.33, 0, 1) * 255;
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.needsUpdate = true;
  return tex;
}
// Zone tint: colour multipliers for the shallow, mid and deep water colours over the whole world, read per vertex, so
// each stretch of sea has its zone's colour and zones fade into each other in space. Neutral (1, 1, 1) until
// ocean.setZoneTint(fn) bakes it; fn(x, z) returns { shallow, mid, deep } (Colors used as multipliers).
const ZONE_N = 128, ZONE_SIZE = 17000;
function createZoneTint(uniforms) {
  const one = THREE.DataUtils.toHalfFloat(1);
  const texs = ['uZoneS', 'uZoneM', 'uZoneD'].map((key) => {
    const tex = new THREE.DataTexture(new Uint16Array(4).fill(one), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
    uniforms[key] = { value: tex };
    return tex;
  });
  uniforms.uZoneRect = { value: new THREE.Vector3(0, 0, 1 / ZONE_SIZE) };
  uniforms.uOrgZone = { value: new THREE.Vector2() };   // (the moving origin: createOcean keeps it)
  return (fn, centre = null) => {   // centre {x, z}: bake round this local place (a region change, Phase 11 2.5); else where R is
    const N = centre && centre.n || ZONE_N, SIZE = ZONE_SIZE * N / ZONE_N;   // centre.n: a wider map (the one connected sea), its cells the same size
    const keys = ['shallow', 'mid', 'deep'], data = keys.map(() => new Uint16Array(N * N * 4)), R = uniforms.uZoneRect.value;
    R.z = 1 / SIZE;
    if (centre && Number.isFinite(centre.x) && Number.isFinite(centre.z)) { R.x = centre.x; R.y = centre.z; }
    for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o += 4) {
      const t = fn(R.x + ((i + 0.5) / N - 0.5) * SIZE, R.y + ((j + 0.5) / N - 0.5) * SIZE);   // (R: home, or where a shift left it)
      for (let k = 0; k < 3; k++) {
        const c = t[keys[k]], d = data[k];
        d[o] = THREE.DataUtils.toHalfFloat(c.r); d[o + 1] = THREE.DataUtils.toHalfFloat(c.g); d[o + 2] = THREE.DataUtils.toHalfFloat(c.b); d[o + 3] = one;
      }
    }
    texs.forEach((tex, k) => { tex.image = { data: data[k], width: N, height: N }; if (tex.image.width !== tex.userData.n) { tex.dispose(); tex.userData.n = N; } tex.needsUpdate = true; });
  };
}

// The wet line on a hull's sides (ship.js HULL_WET): the water's height at HULL_WET_N stations on both sides, in the boat
// frame, with a high mark that falls back slowly. W: the uWet vectors; mat, inv: the boat's matrix and its inverse; halfAt(zb):
// the hull's half breadth just above her keel at boat-frame z. (Look only: the same for the player's boat and every other.)
const _wv = new THREE.Vector3();
function profHalf(P, zb, y) {   // a hull profile's (hullMaskProfile or ocean.hulls.box) half breadth at height y, boat-frame z
  const N = HULL_MASK_N, d = P.data, u = clamp((zb - P.z0) / (P.z1 - P.z0), 0, 1) * (N - 1), i = Math.min(Math.floor(u), N - 2), f = u - i, a = i * 4, b = a + 4;
  const L = (k) => d[a + k] + (d[b + k] - d[a + k]) * f, sh = L(1), kl = L(2);
  return L(0) * Math.pow(clamp((y - kl) / Math.max(sh - kl, 1e-3), 0, 1), L(3));
}
function stepWetLine(W, dt, t, mat, inv, halfAt, z0, z1) {
  const m = mat.elements, dry = Math.exp(-dt / 2.5);
  for (let i = 0; i < HULL_WET_N; i++) {
    const zb = z0 + (z1 - z0) * i / (HULL_WET_N - 1), w = W[i];
    for (let side = 0; side < 2; side++) {
      const xb = (side ? -1 : 1) * (halfAt(zb) + 0.03);
      const wx = m[0] * xb + m[8] * zb + m[12], wz = m[2] * xb + m[10] * zb + m[14];
      const y = _wv.set(wx, heightAt(wx, wz, t), wz).applyMatrix4(inv).y;
      if (side) { w.y = y; w.w = Math.max(y, w.w > -5 ? w.y + (w.w - w.y) * dry : y); }
      else { w.x = y; w.z = Math.max(y, w.z > -5 ? w.x + (w.z - w.x) * dry : y); }
    }
  }
}

// Other boats in the water: ocean.hulls. Whoever draws a boat that is not the player's (a friend's boat in co-op, a
// trader, a tender) registers her here, and the sea treats her as it treats the player's boat: no water inside her
// hull (from above or below), the foam ring at her waterline, her bow wave, side lace, stern churn and night sparks,
// and, if asked, a wake. Only the HULLX_N boats nearest the focus, within HULLX_RANGE, are drawn this way; the rest cost nothing.
//   const h = ocean.hulls.add({ object, tier = 0, profile = null, wake = false })
//     object   the boat's Object3D, in the boat frame of ship.js (+z bow, +x port, y up, origin at the waterline)
//     tier     the ship.js boat tier her hull is (its stations come from hullMaskProfile), or
//     profile  { z0, z1, data: Float32Array(HULL_MASK_N * 4) of (half beam, sheer, keel, section power) } for any other hull
//              (ocean.hulls.box(halfBeam, sheer, keel, z0, z1) makes one for a straight-sided hull)
//     wake     true: she also leaves a wake (one more draw call while she is among the nearest)
//     wet      { uWet, uWetZ } from ship.js makeHullWet(), the same one her model was built with (buildBoatModel(LOOK, { wet })):
//              the hull's wet line (dark damp band, glossy edge) then follows the waves on her sides as it does on the player's boat
//   h.speed (m/s, signed), h.heel (rad, + = port down), h.slam (0..1), h.on: set them as she sails. h.remove() when she goes.
//   ocean.update() refreshes the set; call ocean.hulls.sync() again after moving the boats if that happens later in the frame.
function createHulls(scene, sprayFx = null) {
  const U = HULLX, tex = U.uHullXTex.value, texData = tex.image.data, list = [], slots = new Array(HULLX_N).fill(null);
  const pick = new Array(HULLX_N).fill(null), pickD = new Float32Array(HULLX_N), tiers = new Map(), sea = { heightAt };
  const fx = new THREE.Vector3(0, 0, 0), half = THREE.DataUtils.toHalfFloat;
  let lastT = 0, used = false, wetT = -1;
  const profileOf = (h) => {
    if (h.profile) return h.profile;
    let P = tiers.get(h.tier);
    if (!P) { const data = new Float32Array(HULL_MASK_N * 4), z = hullMaskProfile(h.tier, data); P = { z0: z.z0, z1: z.z1, data }; tiers.set(h.tier, P); }
    return P;
  };
  const fill = (k, h) => {   // slot k takes hull h: her stations go into row k of the texture
    const P = profileOf(h); h._p = P; h._tier = h.tier; h._prof = h.profile;
    for (let i = 0; i < HULL_MASK_N * 4; i++) texData[k * HULL_MASK_N * 4 + i] = half(P.data[i]);
    tex.needsUpdate = true;
  };
  const drop = (k) => { const h = slots[k]; if (h && h._wake) h._wake.clear(); if (h && h.wet) h.wet.uWetZ.value.z = 0; slots[k] = null; U.uHullXZ.value[k].z = 0; };
  const api = {
    max: HULLX_N, list, slots,
    shift(dx, dz) { for (const h of list) if (h._wake) h._wake.shift(dx, dz); },   // the other boats' wakes (origin.js); the boats move themselves
    // A profile for a simple straight-sided hull (a barge, a placeholder trader): the same section from z0 to z1.
    box(halfBeam, sheer, keel, z0, z1) {
      const data = new Float32Array(HULL_MASK_N * 4);
      for (let i = 0; i < HULL_MASK_N; i++) { data[i * 4] = halfBeam; data[i * 4 + 1] = sheer; data[i * 4 + 2] = keel; data[i * 4 + 3] = 0.02; }
      return { z0, z1, data };
    },
    add({ object, tier = 0, profile = null, wake = false, wet = null } = {}) {
      const h = { object, tier: tier | 0, profile, wake: !!wake, wet, speed: 0, heel: 0, slam: 0, on: true, _p: null, _tier: -1, _prof: null, _wake: null,
        remove() {
          const i = list.indexOf(h); if (i >= 0) list.splice(i, 1);
          const k = slots.indexOf(h); if (k >= 0) drop(k);
          if (h._wake) { scene.remove(h._wake.mesh); h._wake.mesh.geometry.dispose(); h._wake.mesh.material.dispose(); h._wake = null; }
          api.sync();
        } };
      list.push(h);
      return h;
    },
    // Choose the nearest hulls to the focus and hand them to the shaders. No allocation; nothing at all while no hull is registered.
    sync(t = lastT, focus = fx) {
      lastT = t; if (focus !== fx) fx.copy(focus);
      if (!list.length && !used) return;
      for (let k = 0; k < HULLX_N; k++) pick[k] = null;
      for (let i = 0; i < list.length; i++) {
        const h = list[i], o = h.object;
        if (!h.on || !o || !o.visible) continue;
        o.updateWorldMatrix(true, false);
        const e = o.matrixWorld.elements;
        let d = (e[12] - fx.x) * (e[12] - fx.x) + (e[14] - fx.z) * (e[14] - fx.z), c = h;
        if (d > HULLX_RANGE * HULLX_RANGE) continue;   // too far for her foam to be seen
        if (!h.noBow && d < WAKE_FELT * WAKE_FELT && api.follow) api.follow(h, t, profileOf(h));   // (seaforce.js: the way she came, for whoever crosses it)
        if (slots.indexOf(h) >= 0) d *= 0.8;   // (a boat already drawn this way is not swapped out for one a hair nearer)
        for (let k = 0; k < HULLX_N; k++) {     // insertion into the short sorted list
          if (!pick[k] || d < pickD[k]) { const p0 = pick[k], d0 = pickD[k]; pick[k] = c; pickD[k] = d; c = p0; d = d0; if (!c) break; }
        }
      }
      for (let k = 0; k < HULLX_N; k++) if (slots[k] && pick.indexOf(slots[k]) < 0) drop(k);
      for (let j = 0; j < HULLX_N; j++) {
        const h = pick[j];
        if (h && slots.indexOf(h) < 0) { const k = slots.indexOf(null); slots[k] = h; fill(k, h); }
      }
      let n = 0;
      for (let k = 0; k < HULLX_N; k++) {
        const h = slots[k];
        if (!h) continue;
        n = k + 1;
        if (h._tier !== h.tier || h._prof !== h.profile) fill(k, h);
        const P = h._p, e = h.object.matrixWorld.elements, V = Number.isFinite(h.speed) ? h.speed : 0, K = Math.sqrt((P.z1 - P.z0) / 7);
        U.uHullXInv.value[k].copy(h.object.matrixWorld).invert();
        U.uHullXZ.value[k].set(P.z0, P.z1, 1, V);
        U.uHullXM.value[k].set(h.heel || 0, clamp(h.slam || 0, 0, 1), K, 0);
        const zm = (P.z0 + P.z1) / 2, reach = (P.z1 - P.z0) / 2 + Math.max(8 * K + 2, 6 * K + 0.3 * V * V) + 0.5;
        if (h.wet) {   // the wet line on her sides, as on the player's boat (the hull material was built with this `wet`)
          const wdt = wetT < 0 ? 0 : clamp(t - wetT, 0, 0.25), Wz = h.wet.uWetZ.value;
          stepWetLine(h.wet.uWet.value, wdt, t, h.object.matrixWorld, U.uHullXInv.value[k], (zb) => profHalf(P, zb, 0.1), P.z0, P.z1);
          Wz.set(P.z0, P.z1, 1, 0.28 * K);
        }
        U.uHullXC.value[k].set(e[12] + e[8] * zm, e[14] + e[10] * zm, reach * reach, sstep(0.4, 2.6, Math.abs(V)));
        if (h.wake) {
          if (!h._wake) h._wake = createWake(scene, sea, h.noBow ? 150 : 84, h.noBow ? 1 : 0);
          const fl = Math.hypot(e[8], e[10]) || 1, pl = Math.hypot(e[0], e[2]) || 1;
          h._wake.update(t, e[12] + e[8] * P.z1, e[14] + e[10] * P.z1, e[0] / pl, e[2] / pl, sstep(0.3, 3.2, Math.abs(V)) * (fl > 0 ? 1 : 0));
        } else if (h._wake) h._wake.clear();
        if (sprayFx) sprayFx.hull(h, P, e, t);   // spray off her bow and wake (spray.js)
      }
      U.uHullXN.value = n; used = n > 0; wetT = t;
    },
  };
  return api;
}

export function createOcean(scene, world = null) {
  const wind = windAt(SHARED.time.value, { dir: WIND_DIR, speed: WIND_SPEED });
  const landWind = createWindField({ origin: ORIGIN, region: () => REGION.pkg.atlas }), seaW = { dir: WIND_DIR, speed: WIND_SPEED }; let windT = null, flowT = null;
  const gusts = createGusts();   // seaway: cat's-paws (gusts.js)
  gusts.land = (x, z, dir) => landWind.near(x, z, dir);   // (few in a lee, strong ones where the wind is squeezed)
  let gustShift = 0;             // s added to the clock for the paws (a co-op guest takes the host's, index.html)
  const uniforms = {
    uWaveA: { value: ALL_WAVES.map((w) => new THREE.Vector4(w.dx, w.dz, w.k, w.A)) },
    uWaveB: { value: ALL_WAVES.map((w) => new THREE.Vector2(w.w, w.Ah)) },
    uWavePh: WAVE_PH, uNzO: NZ_O, uOrgRip: { value: new THREE.Vector3() }, uSdLace: { value: new THREE.Vector4() },   // the moving origin (origin.js)
    uT: { value: 0 }, uFocus: { value: new THREE.Vector3() },
    uRogueA: { value: new THREE.Vector4(0, 0, 0, 1) }, uRogueB: { value: new THREE.Vector4(0, 10, 0, 20) },
    uRogueC: { value: new THREE.Vector4(ROGUE_FRONT, ROGUE_BACK, ROGUE_WIDTH, 0) },
    uSpout: { value: new THREE.Vector4(0, 0, 20, 0) }, uSpoutB: { value: new THREE.Vector4(0, 0, 0, 0) },   // waterspouts.js: the marks one leaves on the water
    uChop: { value: 1 }, uRain: { value: 0 }, uCap: { value: 0 }, uMurk: { value: 0 },
    uSun: SHARED.sunDir, uDive: SHARED.diveMix,
    uShallow: { value: new THREE.Color(PALETTE.shallow) }, uMid: { value: new THREE.Color(PALETTE.mid) },
    uDeep: { value: new THREE.Color(PALETTE.deep) }, uFoam: LOOK.foam,
    uDepthTex: { value: null }, uDepthRect: { value: new THREE.Vector3(0, 0, 0) },
    uDepthTex2: { value: null }, uDepthRect2: { value: new THREE.Vector3(0, 0, 0) }, uDepthSoft: { value: null },
    uWindDir: { value: new THREE.Vector2(Math.sin(WIND_DIR), Math.cos(WIND_DIR)) },
    uGlint: LOOK.glint, uSkyCol: LOOK.skyCol, uSkyK: LOOK.skyK, uFogCol: LOOK.fogCol, uHzCol: LOOK.fogCol, uZenCol: LOOK.zenith, uGlowCol: LOOK.glowCol, uGlowK: LOOK.glowK, uBandK: LOOK.bandK, uStormHz: HAZE.storm, uStormCol: HAZE.stormCol, uSkySun: SHARED.sunDir, uFogNear: LOOK.fogNear, uFogFar: LOOK.fogFar, uHazeP: LOOK.hazeP,
    uNight: SHARED.night, uStars: LOOK.stars, uAurora: LOOK.aurora, uBio: LOOK.bio, uBioCol: LOOK.bioCol, uBioPts: LOOK.bioPts,
    uTwLampPos: SHARED.lampPos, uTwLampCol: SHARED.lampCol,
    ...HULL, ...HULLX, ...gusts.uniforms,
    ...LOOK.cloud,
    uReflTex: { value: null }, uReflMat: { value: new THREE.Matrix4() }, uReflK: { value: 0 },
    uShTex: { value: null }, uShMat: { value: new THREE.Matrix4() }, uShInfo: { value: new THREE.Vector3(1 / 2048, 0, 0) },
    uTwFarTex: SHARED.farTex, uTwFarMat: SHARED.farMat, uTwFarInfo: SHARED.farInfo,
    uGrabTex: SHARED.grab.tex, uGrabDepth: SHARED.grab.depth, uGrabPx: SHARED.grab.px, uGrabInfo: SHARED.grab.info, uTwClarity: SHARED.clarity, uUwShallow: SHARED.waterShallow, uUwDeep: SHARED.waterDeep,
    uWarm: { value: 0 }, uWaveN: { value: WAVES.length }, uWind: { value: 1 }, uKelp: SHARED.kelpK, uKeyK: LOOK.keyK, uSeaKey: SHARED.seaKey, uCaustic: SHARED.caustic, uNoiseTex: { value: makeNoiseTexture() }, uFoamTex: { value: foamTexture() },
    ...seaDetailUniforms(makeSeaDetailTexture()),
  };
  const bakeZoneTint = createZoneTint(uniforms);
  const field = createWaveField({ waves: HOME_WAVES, wavesAt, islands: regionIslands });   // the waves near land (wavefield.js)
  Object.assign(uniforms, field.uniforms, { uFldS: SWELL_U }); FLD = field;
  const depthMap = createDepthMap(uniforms), farDepth = createDepthMap(uniforms, FAR_N, FAR_CELL, FAR_REBAKE, FAR_ROWS, '2', 'uDepthSoft');
  if (world) { depthMap.attach(world); farDepth.attach(world); field.attach(world); }
  const mesh = new THREE.Mesh(buildWaterGeometry(), new THREE.ShaderMaterial({
    uniforms, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, transparent: true, depthWrite: false,
    defines: { TW_ZONE_TINT: 1 }, extensions: { derivatives: true },
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.name = 'tw-water';
  // Performance: the full grid stays on ocean.mesh (dive.js draws its underside from mesh.geometry) but is not drawn
  // itself (layer 31); it is drawn as an always-on middle square plus 36 pieces that frustum culling can skip.
  for (const t of splitWater(mesh.geometry)) { const m = new THREE.Mesh(t, mesh.material); m.renderOrder = 1; m.name = 'tw-water-part'; mesh.add(m); }
  mesh.layers.set(31);
  const waterParts = mesh.children.slice(); SKYLINE.watch(() => { for (let i = 0; i < waterParts.length; i++) { const m = waterParts[i], q = m.geometry.boundingSphere; m.visible = !SKYLINE.hides(mesh.position.x + q.center.x, mesh.position.z + q.center.z, q.radius - 26, mesh.position.y + 12); } });   // (the sea behind a hill; 12 m: over any wave, a rogue one too; q has 30 m to spare)
  { const skirt = new THREE.Mesh(buildWaterSkirt(), mesh.material); skirt.frustumCulled = false; skirt.renderOrder = 1; skirt.name = 'tw-water-far'; mesh.add(skirt); }
  // (post.js copies the scene under the water just before the first piece of the sea is drawn: SHARED.grab)
  const grabFirst = (r) => { if (r) field.checkCard(r); if (SHARED.grab.fn && SHARED.uw.value.x < 0.5) SHARED.grab.fn(); };
  for (const c of mesh.children) c.onBeforeRender = grabFirst;
  scene.add(mesh);
  const sprayFx = createSprayFx(scene, { heightAt, profHalf: (P, zb) => profHalf(P, zb, 0.1), wave: () => WX.wave }, LOOK);
  const hulls = createHulls(scene, sprayFx);
  // The moving origin (origin.js). The patterns turned off the axes (the wind's frame) take the origin as small offsets worked
  // out here in float64; everything this ocean keeps at a place moves by (-dx, -dz). (The waves' phases are module-wide:
  // setWavePhases above.) All of it is exactly 0 at the home origin.
  const D = SEA_DETAIL, cbD = +Math.cos(D.rotB).toFixed(5), sbD = +Math.sin(D.rotB).toFixed(5);   // (as SEA_DETAIL_GLSL writes them)
  function originUniforms() {
    const wd = uniforms.uWindDir.value, wx = Math.fround(wd.x), wz = Math.fround(wd.y), OX = ORIGIN.x, OZ = ORIGIN.z;
    const qx = OX * wz - OZ * wx, qz = OX * wx + OZ * wz;   // the origin across and down the wind (the shader's wq)
    const d2 = (ax, az) => OX * ax + OZ * az;
    uniforms.uOrgRip.value.set(wrapMod(d2(wx, wz) * 2.1, TAU), wrapMod(d2(wx * 0.6 - wz * 0.8, wz * 0.6 + wx * 0.8) * 3.3, TAU),
      wrapMod(d2(wx * 0.75 + wz * 0.66, wz * 0.75 - wx * 0.66) * 1.25, TAU));
    uniforms.uSdOrg.value.set(wrapMod(qx, D.tileA), wrapMod(qz, D.tileA), wrapMod(cbD * qx - sbD * qz, D.tileB), wrapMod(sbD * qx + cbD * qz, D.tileB));
    uniforms.uSdLace.value.set(wrapMod(qx, D.laceTile), wrapMod(qz, D.laceTile), wrapMod(qx, D.streakTile[0]), wrapMod(qz, D.streakTile[1]));
    uniforms.uOrgZone.value.set(wrapMod(OZ * 0.0043, TAU), wrapMod(OX * 0.0037, TAU));
  }
  originUniforms();
  const offOcean = onShift((dx, dz) => {
    originUniforms();
    mesh.position.x -= dx; mesh.position.z -= dz;   // (4096 is a whole number of GRID_SNAP steps: the grid lands where update puts it)
    uniforms.uFocus.value.x -= dx; uniforms.uFocus.value.z -= dz;
    depthMap.shift(dx, dz); farDepth.shift(dx, dz); field.shift();
    uniforms.uZoneRect.value.x -= dx; uniforms.uZoneRect.value.y -= dz;   // the zones' tint stays where it is in the world
    if (ROGUE.amp > 0) { ROGUE.x -= dx; ROGUE.z -= dz; uniforms.uRogueA.value.x = ROGUE.x; uniforms.uRogueA.value.y = ROGUE.z; }
    if (uniforms.uSpout.value.w > 0) { uniforms.uSpout.value.x -= dx; uniforms.uSpout.value.y -= dz; }
    hulls.shift(dx, dz); force.shift(dx, dz); sprayFx.shift?.(dx, dz); rocks.shift(dx, dz);
  }, 'ocean');
  const { force, feelAt, feelWave } = createSeaForce({ field, waveAt, swell: () => SWELL, main: () => WAVES[0], hulls, broke, breaking, heightAt, wake: LONG_WAKE, windK: () => LOOK.windK.value }); hulls.follow = force.follow;
  const rocks = createRockBursts({ sea: { heightAt, shelterAt: force.shelterAt, swell: () => SWELL }, spray: sprayFx }); let rockT = null; if (world) rocks.attach(world);
  const offShift = () => { offOcean(); gusts.offShift(); };
  mesh.userData.twOrigin = true;   // re-centred by its own subscriber (tests/region: what is not marked, a test moves by hand)
  return {
    offShift,                                  // unregister this ocean from origin shifts (tests that build many)
    get hills() { return SEA === ALL_WAVES; },   // the long hills of a full storm are in the sea
    wind, mesh, heightAt, heightIn, waveAt, normalAt, hulls, sprayFx,   // waveAt: heightAt without the tide's level
    /** No crest is higher than this now (m): the sum of the wave amplitudes the CPU samples, plus a rogue wave's. */
    crestMax: () => { let a = 0; for (const w of SEA) a += Math.abs(w.A); return a + Math.max(0, ROGUE.amp); },
    // gustAt(x, z, t): the cat's-paw field (gusts.js) as the boat feels it, the relative extra wind there (0 = none, 0.3 =
    // 30% more); the water draws the same field as dark patches. Valid for the t of the last update().
    gustAt: (x, z, t) => gusts.at(x, z, t + gustShift), gusts,
    get gustShift() { return gustShift; }, set gustShift(v) { if (Number.isFinite(v)) gustShift = v; },
    // The sea surface pass (seadetail.js): settings.js turns it off with the reflections on Low quality (the plain look).
    seaDetail: { get enabled() { return uniforms.uDetailK.value > 0; }, set enabled(v) { uniforms.uDetailK.value = v ? 1 : 0; } },
    uniforms, look: LOOK,                      // sky.js drives uShallow / uMid / uDeep and LOOK through these
    windAt: (t) => windAt(t, wind, landWind),  // also refreshes ocean.wind: the wind where the player is (the focus of the last update)
    seaWind: (t, out = seaW) => windAt(t, out),   // the wind clear of any land (ships far from the player)
    landWind,                                  // windfield.js: .k and .turn where the player is, .at(x, z, dir) anywhere
    attachWorld: (w) => { landWind.attach(w); depthMap.attach(w); farDepth.attach(w); field.attach(w); rocks.attach(w); },   // createBoat calls this so shoreline foam knows the seabed
    depthStats: () => ({ near: depthMap.stats, far: farDepth.stats }),   // (perf probes: groundAt calls and cells copied by the two depth maps)
    // setZoneTint(fn): zones.js hands over its tint function, fn(x, z) -> { shallow, mid, deep } colour multipliers; the
    // surface then takes each zone's colour where that zone is, instead of one tint for the whole sea. setZoneTint(fn, { x, z })
    // bakes it round that local place (zones.js on a region change: the new region's zones round local zero).
    setZoneTint: bakeZoneTint,
    // setWarmCloudy(k): 0..1, the sea around the focus turned warm and cloudy (after an eruption). Look only; the whole
    // visible sea takes it, so feed it a value that changes slowly with the place.
    setWarmCloudy(k) { uniforms.uWarm.value = Number.isFinite(k) ? clamp(k, 0, 1) : 0; },
    // Weather hooks (weather.js). setWeather: wind base direction (rad, blowing TOWARD, as wind.dir) and speed (m/s; the gusts of windAt
    // stay on top), wave (1 = fair-weather swell; scales the Gerstner set on GPU and CPU alike, so the boat and swimmers
    // ride it), chop (1 = normal ripples), rain 0..1 (rain rings), cap (extra whitecaps, 0), murk 0..1 (grey, opaque
    // storm water). Every field is optional.
    weather: WX,
    setWeather(o) {
      if (Number.isFinite(o.windDir)) WX.windDir = o.windDir;
      if (Number.isFinite(o.windSpeed)) WX.windSpeed = Math.max(0, o.windSpeed);
      if (Number.isFinite(o.rain)) uniforms.uRain.value = clamp(o.rain, 0, 1);
      if (Number.isFinite(o.cap)) uniforms.uCap.value = clamp(o.cap, -0.3, 0.3);
      if (Number.isFinite(o.murk)) uniforms.uMurk.value = clamp(o.murk, 0, 1);
      if (o.gust === null || Number.isFinite(o.gust)) WX.gust = o.gust === null ? null : clamp(o.gust, 0, 2);   // seaway: cat's-paws (null: from the wind)
      LOOK.wetK.value = Math.max(uniforms.uRain.value, uniforms.uMurk.value);
      uniforms.uWind.value = WX.windSpeed / WIND_SPEED;   // look only: whitecaps, wind streaks, glassy patches
      LOOK.windK.value = uniforms.uWind.value;
      const wave = Number.isFinite(o.wave) ? clamp(o.wave, 0.3, 4) : WX.wave, chop = Number.isFinite(o.chop) ? clamp(o.chop, 0, 4) : WX.chop;
      const turned = Number.isFinite(o.turned) ? clamp(o.turned, 0, 1) : TURNED;   // how far the seas have turned with the wind (weather.js): 0 home's way, 1 the north's
      if (wave === WX.wave && chop === WX.chop && turned === TURNED) return;
      if (turned !== TURNED) {   // the ripples and streaks change over at half way, in a slick of smooth water where the two seas meet
        const a = WIND_DIR + (turned > 0.5 ? TURN : 0); uniforms.uWindDir.value.set(Math.sin(a), Math.cos(a)); TURNED = turned;
      }
      WX.wave = wave; WX.chop = chop; uniforms.uChop.value = turned > 0 && turned < 1 ? chop * (0.2 + 0.8 * sstep(0.01, 0.07, Math.abs(turned - 0.5))) : chop;
      applySea();
      for (let i = 0; i < ALL_WAVES.length; i++) { const A = uniforms.uWaveA.value[i]; A.x = ALL_WAVES[i].dx; A.y = ALL_WAVES[i].dz; A.w = ALL_WAVES[i].A; uniforms.uWaveB.value[i].y = ALL_WAVES[i].Ah; }
      uniforms.uWaveN.value = SEA.length;
    },
    // setRogue({ x, z, dx, dz, t0, speed, amp, life }): one big wave starting at (x, z) at time t0, running along (dx, dz).
    // setRogue(null) clears it. heightAt includes it.
    rogue: ROGUE,
    setRogue(r) {
      if (!r) { ROGUE.amp = 0; uniforms.uRogueB.value.z = 0; return; }
      const l = Math.hypot(r.dx, r.dz) || 1;
      ROGUE.x = r.x; ROGUE.z = r.z; ROGUE.dx = r.dx / l; ROGUE.dz = r.dz / l; ROGUE.t0 = r.t0;
      ROGUE.speed = r.speed ?? 10; ROGUE.amp = Math.max(0, r.amp); ROGUE.life = r.life ?? 20;
      ROGUE.front = r.front > 0 ? r.front : ROGUE_FRONT; ROGUE.back = r.back > 0 ? r.back : ROGUE_BACK; ROGUE.width = r.width > 0 ? r.width : ROGUE_WIDTH; ROGUE.trough = clamp(+r.trough || 0, 0, 0.6);
      uniforms.uRogueA.value.set(ROGUE.x, ROGUE.z, ROGUE.dx, ROGUE.dz); uniforms.uRogueB.value.set(ROGUE.t0, ROGUE.speed, ROGUE.amp, ROGUE.life);
      uniforms.uRogueC.value.set(ROGUE.front, ROGUE.back, ROGUE.width, ROGUE.trough);
    },
    // setSpout({ x, z, r, dark, spin, streaks, ring }) (waterspouts.js): the marks a waterspout leaves on the water at (x, z).
    // r: radius of the dark spot (m); dark, streaks, ring 0..1: the spot, the spiral streaks round it, the ring of spray;
    // spin: the streaks' turn (rad). setSpout(null) clears them. Look only.
    setSpout(o) {
      if (!o) { uniforms.uSpout.value.w = 0; uniforms.uSpoutB.value.set(0, 0, 0, 0); return; }
      uniforms.uSpout.value.set(o.x, o.z, Math.max(1, o.r || 20), clamp(+o.dark || 0, 0, 1));
      uniforms.uSpoutB.value.set(+o.spin || 0, clamp(+o.streaks || 0, 0, 1), clamp(+o.ring || 0, 0, 1), 0);
    },
    rogueAt, field,
    // force: shelterAt, depthAt, surfAt, currentAt, wakeAt; feelAt(x, z, t, except): heightAt with the wakes of other boats (seaforce.js)
    force, feelAt, feelWave,   // (feelWave: feelAt without the tide's level)
    update(t, focus) {
      landWind.update(windT === null ? NaN : t - windT, focus.x, focus.z, WX.windDir); windT = t;
      windAt(t, wind, landWind);
      gusts.update(t + gustShift, WX.windDir, WX.windSpeed, WX.gust ?? gustAuto(WX.windSpeed), focus.x, focus.z);   // seaway: cat's-paws
      uniforms.uT.value = t;
      uniforms.uFocus.value.copy(focus);
      mesh.position.set(Math.round(focus.x / GRID_SNAP) * GRID_SNAP, TIDE.y, Math.round(focus.z / GRID_SNAP) * GRID_SNAP);
      if (TIDE.live) {   // the stream now, for the shader and the waves (wavefield.js), with the wind it runs with or against
        force.slack = clamp(force.slack + (force.hush ? -0.3 : 0.15) * clamp(t - flowT || 0, 0, 0.1), 0, 1); flowT = t;
        const k = Math.min(uniforms.uWind.value, 1.4) / STREAM.chopAt; uniforms.uTwFlow.value.set(force.flow(t), Math.sin(WX.windDir) * k, Math.cos(WX.windDir) * k, 0);
      }
      depthMap.update(focus); farDepth.update(focus); field.update(focus);
      hulls.sync(t, focus);
      rocks.update(rockT === null ? 0 : Math.min(0.1, t - rockT), t, focus); rockT = t;
      sprayFx.update(t, focus, uniforms.uRain.value);   // spray.js: steps its drops and rain rings
    },
  };
}

// ───────────────────────────── Boat model ─────────────────────────────
// The hull, deck, rig, sails, anchor gear and the chain sound are built in ship.js. createBoat below sails her.
const REEF_AREA = [1, 0.8, 0.6, 0.38];     // sail area left at each reef (0 = full sail)
const JIB_ROLL = [1, 1, 0.6, 0];           // how much of the jib is unrolled at each reef

// ───────────────────────────── Wake + spray ─────────────────────────────
const WAKE_LIFE = 13, WAKE_ARMS = 7, WAKE_STEP = 0.5, WAKE_PAD = 1.35;   // the V arms fade in 7 s, the foam trail lingers for 13; PAD: the strip is so much wider than the wake drawn on it, so the foam's ragged edge ends by itself and is never cut
// A wake lies on the sea as a coarse strip, straight between its corners, and the sea there is finer and is lifted by her own waves:
// wherever a wave stood higher than the strip it was hidden, cut off along a dead straight line. So its depth is drawn a little nearer
// to the eye (its place on the screen stays the same): the water under it never hides it, a hull or a rock in front still does.
// (Never more than 0.4 m of height: seen from above it would show through a low deck, the catamaran's between her hulls.)
// Where it is drawn it must not come up inside a hull either: with her narrow stern lifted the water runs under her keel, outside her,
// and drawn so much nearer it stood on her bottom boards (the outrigger at 12 knots). So the wakes ask twLaidIn as well.
const WAKE_NEAR = 'min(min((0.5 + 0.02 * l) / l, 0.4), 0.4 / max(abs(cameraPosition.y - w.y), 0.01))';
const LAID_IN = /* glsl */`
      bool twLaidIn(vec3 w) { vec3 e = cameraPosition - w; float l = length(e); e *= ${WAKE_NEAR}; return twCut(w + e, 0.0) || twCut(w + e * 0.5, 0.0); }`;
const WAKE_LAY = /* glsl */`
      vec4 twLay(vec3 w) { vec3 e = (viewMatrix * vec4(w, 1.0)).xyz; float l = length(e); return projectionMatrix * vec4(e * (1.0 - ${WAKE_NEAR}), 1.0); }`;
/** What lies ahead of her bow is no wake: she has backed off, or been put back, over it. (The strip doubled back on itself there: a pale slab across her stem.) */
function backOver(trail, pool, x, z, lx, lz) { while (trail.length && (trail[0].x - x) * -lz + (trail[0].z - z) * lx > 0.05) pool.push(trail.shift()); }
/** The way along a trail from (x, z), m. */
function trailLength(trail, x, z) { let D = 0; for (let i = 0; i < trail.length; i++) { const s = trail[i]; D += Math.hypot(s.x - x, s.z - z); x = s.x; z = s.z; } return D; }
/** How tightly she was turning (1/m, + toward port) when she laid the newest sample at (x, z), port (lx, lz): the change of her heading since the one some 3 m back. */
function bendOf(trail, x, z, lx, lz) { let i = 0; while (i < trail.length - 1 && i < 7 && Math.hypot(trail[i].x - x, trail[i].z - z) < 2.8) i++; const b = trail[i]; if (!b) return 0; const d = Math.hypot(b.x - x, b.z - z); return d < 0.4 ? b.k || 0 : clamp(Math.asin(clamp(lx * b.lz - lz * b.lx, -1, 1)) / d, -0.3, 0.3); }
/** The inner side of a tight turn: a wake is no wider there than the circle she makes. (The strip crossed over itself at the middle of the turn: a star of pale spokes.) */
const innerWidth = (w, k, side) => (k * side > 0.004 ? Math.min(w, 0.88 / Math.abs(k)) : w);
// (the ribbons' samples are handed over as numbers in an array: as arguments they were eight objects each, some 200 samples a frame)
const PT = new Float64Array(8), seaIn = (ocean) => ocean.heightIn ?? (() => { NUM[0] = ocean.heightAt(NUM[0], NUM[1], NUM[2]); });
export function createWake(scene, ocean, WAKE_MAX = 150, rim = 0) {   // (WAKE_MAX: samples kept; another boat's wake keeps fewer. rim 1: one of a catamaran's two, whose arms fade outward: each stood alone as a thin line beside her)
  const pos = new Float32Array(WAKE_MAX * 6), dat = new Float32Array(WAKE_MAX * 8), idx = [];
  for (let i = 0; i < WAKE_MAX - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aData', new THREE.BufferAttribute(dat, 4));   // across (-1..1), age (0..1), strength, distance from bow
  g.setAttribute('aRim', new THREE.BufferAttribute(Float32Array.from({ length: WAKE_MAX * 4 }, (_, i) => (i % 2 ? 0 : i % 4 ? -1 : 1)), 2));   // the strip's own two borders (on the inside of a turn it ends before `across` gets to 1), and how much of the foam is cut short there, + on the port side
  g.setIndex(idx); const rm = g.attributes.aRim.array;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uFoam: LOOK.foam, uDive: SHARED.diveMix, uT: SHARED.time, uBio: LOOK.bio, uBioCol: LOOK.bioCol, uWindK: LOOK.windK, uRim: { value: rim }, uNzO: NZ_O, uFoamTex: { value: foamTexture() }, uGrain: { value: 1 }, uShallow: ocean.uniforms?.uShallow ?? { value: new THREE.Color('#4fc3cf') }, ...HULL, ...HULLX },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${HULL_GLSL}
      attribute vec4 aData; attribute vec2 aRim; varying vec4 vData; varying vec2 vW; varying vec3 vP; varying vec2 vRimC;${WAKE_LAY}
      void main() {   // (it rides her own bow wave too: left at the sea's height it showed through that wave as a hard white wedge at her stem)
        vData = aData; vRimC = aRim; vW = position.xz; vP = position;
        if (uHullZ.z > 0.5) { vec3 b = twHullLocal(vP); vP.y += twHullWave(b, max(twHullGap(b).x, 0.0)); }
        gl_Position = twLay(vP);
      }`,
    fragmentShader: /* glsl */`
      ${NOISE_GLSL}
      ${HULL_GLSL}
      ${FOAM_GLSL}
      uniform vec3 uFoam, uBioCol, uShallow; uniform float uDive, uT, uBio, uWindK, uRim, uGrain; varying vec4 vData; varying vec2 vW; varying vec3 vP; varying vec2 vRimC;${LAID_IN}
      void main() {
        if (uHullZ.z > 0.5) { vec3 b = twHullLocal(vP); vec2 g = twHullGap(b); if (g.x < 0.0 && b.y < g.y + HULL_TOP) discard; }   // never inside her
        if (twInHullX(vP) || twLaidIn(vP)) discard;                                                         // nor inside another boat
        float u = abs(vData.x), life = vData.y, d = vData.w;
        float age = min(1.0, life * ${(WAKE_LIFE / WAKE_ARMS).toFixed(3)});              // the arms and the churn keep their old timing
        // How much of the water is white (0..1), the same foam the whitecaps are cut from (foamtex.js): the two arms of the V
        // and the churn astern start as one sheet, open into holes and patches as they age, and end as loose flecks.
        vec4 ft = twFoamTex(vW); vec2 fdx = dFdx(vW), fdy = dFdy(vW); float fp = sqrt(length(fdx) * length(fdy));
        ft.x = clamp(0.5 + (texture2D(uFoamTex, vW * 0.25 * uGrain).r - 0.5) * 0.50 + (texture2D(uFoamTex, vec2(vW.y, -vW.x) * 0.61 * uGrain).r - 0.5) * 0.46 + (ft.x - 0.5) * 0.16, 0.0, 1.0);   // much smaller holes than the open sea's: fine broken foam, never scraps as wide as the wake
        float ue = u + (ft.z - 0.5) * (0.24 + 0.42 * smoothstep(1.0, 4.0, d) * exp(-0.1 * d)) + 0.16 * exp(-0.14 * d);   // ragged, not ruled, edges (most of all beside her, where the strip is narrow and its rim runs dead straight from the bow)
        ue += 0.26 * smoothstep(3.0, 9.0, d) * smoothstep(0.40, 0.68, texture2D(uFoamTex, vec2(vW.y, -vW.x) * 0.055 * uGrain).g);   // (and bitten into, a boat's length apart: seen from the side after she has turned off, the border ran straight)
        float edge = smoothstep(0.28, 0.72, ue) * (1.0 - smoothstep(0.76, 1.0, ue));      // the two arms of the V
        if (uRim > 0.5) edge = smoothstep(0.02, 0.45, ue) * (1.0 - smoothstep(0.30, 0.95, ue)) * (0.45 + 0.75 * smoothstep(0.30, 0.70, texture2D(uFoamTex, vW * 0.07).r));   // (wider inward, thinning outward, and in tufts along her: no ruled rim)
        float rw = smoothstep(1.0, 1.6, uWindK);                                          // a rough sea tears the wake up sooner
        float left = max(1.0 - age, 0.0), stern = 1.0 + 0.5 * exp(-max(d - 6.4, 0.0) / 5.0);        // churned hardest right behind the stern
        float arms = edge * pow(left, 1.3 + 0.5 * rw);
        float churn = smoothstep(5.0, 7.4, d) * (1.0 - smoothstep(0.30, 0.80, ue)) * left * sqrt(left) * stern;
        float tr = (1.0 - smoothstep(0.10, 0.36 + 0.3 * vData.z, ue)) * smoothstep(5.5, 10.0, d) * (1.0 - life) * (1.0 - life);   // the track down the middle outlives them
        float m = clamp(max(max(arms * 0.92, churn * 0.86), tr * 0.5) * vData.z, 0.0, 0.80);
        float vRim = vRimC.x, cut = max(vRimC.y * sign(vRim), 0.0);
        m *= smoothstep(0.0, 0.16, 1.0 - abs(vRim) - 0.34 * clamp(ft.x * 0.7 + ft.z * 0.5 - 0.35, 0.0, 1.0));   // always nothing at the strip's own border, by a ragged line (where the patches pushed an arm outward it was cut there, ruler-straight, from her quarter on)
        m *= mix(1.0, smoothstep(0.0, 0.75, 1.0 - abs(vRim) - 0.55 * clamp(ft.x * 0.7 + ft.z * 0.5 - 0.35, 0.0, 1.0)), cut);   // on the inside of a turn the churn thins out over most of that side, in tufts: no straight edge across her quarter
        float soft = 0.13 + 0.20 * age, foamA = twFoam(ft.x, m, soft, fp) * mix(1.0, 0.5, age);
        float milk = m * (1.0 - 0.35 * age) * 0.58 * (1.0 - uBio) * (1.0 - smoothstep(0.42, 0.95, u + (ft.z - 0.5) * 0.7 + (ft.x - 0.5) * 0.25));                         // the air in the water between the patches: one soft wake, not scraps
        float a = max(foamA * 0.92, milk) * smoothstep(0.15, 1.6, d); a = mix(a, a * 0.4, uDive);   // (nothing of it at the very stem: her bow wave is there)
        vec3 col = mix(mix(uShallow, uFoam, 0.45), uFoam, smoothstep(0.0, 0.5, foamA));
        if (uBio > 0.0) {
          // At night the churned water glows where the foam is (the arms, the churn and the trail, not the whole V), with
          // brighter sparks in it, and the light dies away softly as the foam ages.
          float spk = smoothstep(0.35, 0.75, ft.y) * smoothstep(0.30, 0.42, ${nz('vW', 3.1, '+ uT * 0.8')} * ${nz('vW', 6.7, '- uT * 1.4')});
          float glow = twFoam(ft.x, m, soft + 0.2, fp) * (1.0 - life) * (1.0 - life) * (0.2 + 0.8 * spk) * 0.5;
          col = mix(uFoam, uBioCol * (0.75 + 0.9 * spk), uBio * (0.1 + 0.8 * spk) * smoothstep(0.3, 0.9, foamA));   // the foam keeps its own colour, the sparks in it glow
          a = max(a * (1.0 - 0.45 * uBio), uBio * glow * 0.85);
        }
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh);

  const trail = [];   // newest first: { x, z, lx, lz, t, s }
  const pool = [];    // recycled samples, so a moving boat allocates nothing
  const width = (d) => 1.05 * (1 - Math.exp(-d / 1.4)) + 0.13 * Math.max(0, d - 4);
  const S = new Float64Array(5), heightIn = seaIn(ocean);   // the ribbon as it is laid: d (m from the bow), px, pz (the sample before), aft (the age at her stern), D (the trail's length)
  let n = 0, wk = 1, wl = 1;   // wk, wl: the wake's width and length for a hull smaller than the sloop's (1 = hers)
  function put() {   // (PT: t, x, z, kx, kz, age, s, k)
    const t = PT[0], x = PT[1], z = PT[2], kx = PT[3], kz = PT[4], s = PT[6], k = PT[7]; let age = PT[5];
      // (cut short on the inside of a turn, it fades out there: no straight edge)
    const d = S[0] += Math.hypot(x - S[1], z - S[2]); S[1] = x; S[2] = z;
    if (d <= 6 * wl) S[3] = age; age = Math.max(0, age - S[3] * (1 - 1 / Math.max(1, wl)));   // a long ship's foam is young at her stern, not where her bow cut that water (at 2 m/s a brig's had faded before it was clear of her)
    const hard = sstep(0.018, 0.085, Math.abs(k) * Math.max(1, wl));   // hard over, her quarter skids: she churns a broader, whiter road, whitest outside, and it lasts
    const w = (1 + 0.35 * hard) * (wk === 1 && wl === 1 ? width(d) : wk * width(d / wl)) * (1 + 0.15 * s);   // a little wider at speed
    const tail = sstep(0, 12 * wl, S[4] - d);   // it thins out to nothing at its end, wherever that is: a young wake (she has just appeared under way) was cut straight across the sea
    const ci = innerWidth(w * WAKE_PAD, k, k < 0 ? -1 : 1) / Math.max(w, 1e-6), cut = (k < 0 ? -1 : 1) * Math.max(1 - sstep(0.62, 1.12, ci), 0.85 * hard); rm[n * 4 + 1] = rm[n * 4 + 3] = cut;
    for (let side = 1; side >= -1; side -= 2) {
      const o = n * 2 + (side > 0 ? 0 : 1), wi = innerWidth(w * WAKE_PAD, k, side), vx = x + kx * wi * side, vz = z + kz * wi * side;
      pos[o * 3] = vx; NUM[0] = vx; NUM[1] = vz; NUM[2] = t; heightIn(); pos[o * 3 + 1] = NUM[0] + 0.05; pos[o * 3 + 2] = vz;
      dat[o * 4] = w > 0 ? side * wi / w : side * WAKE_PAD; dat[o * 4 + 1] = age * (1 - 0.3 * hard); dat[o * 4 + 2] = s * tail * (1 + (k * side < 0 ? 0.6 : -0.2) * hard) * (wi < w ? sstep(0.55, 1, wi / w) : 1); dat[o * 4 + 3] = wl === 1 ? d : d / wl;
    }
    n++;
  }
  function putAll(t, life) { for (let i = 0; i < trail.length; i++) { const s = trail[i], a = (t - s.t) / life; PT[0] = t; PT[1] = s.x; PT[2] = s.z; PT[3] = s.lx; PT[4] = s.lz; PT[5] = a < 0 ? 0 : a > 1 ? 1 : a; PT[6] = s.s; PT[7] = s.k; put(); } }
  mesh.name = mesh.name || 'tw-wake'; mesh.userData.twOrigin = true; mesh.material.userData.hullCut = true;   // (tests/water/hullcut.mjs)
  return {
    mesh,
    clear() { while (trail.length) pool.push(trail.pop()); g.setDrawRange(0, 0); },
    shift(dx, dz) {   // the origin moved (origin.js): the trail and the ribbon drawn from it
      for (const s of trail) { s.x -= dx; s.z -= dz; }
      for (let i = 0; i < pos.length; i += 3) { pos[i] -= dx; pos[i + 2] -= dz; }
      S[1] -= dx; S[2] -= dz; g.attributes.position.needsUpdate = true;
    },
    // (bx, bz): bow; (lx, lz): unit vector to port; strength 0..1 from boat speed.
    update(t, bx, bz, lx, lz, strength, widthK = 1, lengthK = 1) {
      wk = widthK; wl = lengthK; mesh.material.uniforms.uGrain.value = 1 / Math.max(1, wl) ** 0.75;   // (a wider wake is torn into larger pieces: at the sloop's grain a ship's showed the pattern's repeat)
      const last = trail[0];
      if (last && (t < last.t || Math.hypot(bx - last.x, bz - last.z) > 30)) { while (trail.length) pool.push(trail.pop()); }   // clock or boat jumped
      backOver(trail, pool, bx, bz, lx, lz);
      const big = Math.max(1, lengthK), step = WAKE_STEP * big, life = WAKE_LIFE * Math.sqrt(big);   // (a ship longer than the sloop: samples further apart, kept longer, so her wake reaches well astern of her)
      if (!trail[0] || Math.hypot(bx - trail[0].x, bz - trail[0].z) > step) {
        const s = pool.pop() || { x: 0, z: 0, lx: 0, lz: 0, t: 0, s: 0, k: 0 };
        s.k = bendOf(trail, bx, bz, lx, lz); s.x = bx; s.z = bz; s.lx = lx; s.lz = lz; s.t = t; s.s = strength;
        trail.unshift(s);
      }
      while (trail.length && (t - trail[trail.length - 1].t > life || trail.length > WAKE_MAX - 1)) pool.push(trail.pop());
      S[4] = trailLength(trail, bx, bz);
      n = 0; S[0] = 0; S[3] = 0; S[1] = bx; S[2] = bz;
      PT[0] = t; PT[1] = bx; PT[2] = bz; PT[3] = lx; PT[4] = lz; PT[5] = 0; PT[6] = strength; PT[7] = trail[0]?.k ?? 0; put();   // live head pinned to the bow
      putAll(t, life);
      g.attributes.position.needsUpdate = g.attributes.aData.needsUpdate = g.attributes.aRim.needsUpdate = true;
      g.setDrawRange(0, Math.max(0, n - 1) * 6);
    },
  };
}

// The long wake (the sea surface pass, the player's boat only): what a moving hull leaves on the sea after the foam has gone.
// The Kelvin wedge (19.5 deg each side of her track) with long, low, broken swells lying along its edges, and down the middle a darker, smoother slick with soft drifts of old foam that
// lasts long after the white wake. One ribbon of 3 vertices across (the middle rides the waves too), one draw call, samples
// pooled (nothing allocated as she sails). Look only: nothing reads it.
//   const lw = createLongWake(scene, ocean); lw.update(t, sternX, sternZ, portX, portZ, speed, widthK, lengthK); lw.clear()
export const LONG_WAKE = {
  step: 3,          // m between samples along her track
  max: 130,         // samples kept (so about 390 m of track: 40 s at 9.7 m/s before the tail is cut)
  life: 40,         // s a sample lasts
  halfAngle: 19.47, // deg, the Kelvin wedge's half angle
  widthMax: 22,     // m, the wedge stops widening here (its edges have faded by then anyway)
  speedMin: 0.6,    // m/s: slower than this she leaves no wake waves
  speedFull: 3.0,   // m/s: from here the waves are at full strength
  fadeFar: [150, 420],   // m from the camera: the ribbon fades out here (so it never draws over the haze)
};
export function kelvinWidth(d, widthK = 1) {   // half width of the wedge d m astern of her bow
  return Math.min(d * Math.tan(LONG_WAKE.halfAngle * Math.PI / 180), LONG_WAKE.widthMax * widthK);
}
export function createLongWake(scene, ocean) {
  const W = LONG_WAKE, M = W.max;
  const pos = new Float32Array(M * 9), dat = new Float32Array(M * 12), idx = [];
  for (let i = 0; i < M - 1; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j, b = a + 3; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aData', new THREE.BufferAttribute(dat, 4));   // across (-1..1), age (0..1), strength, distance from bow (m)
  g.setAttribute('aRim', new THREE.BufferAttribute(Float32Array.from({ length: M * 3 }, (_, i) => i % 3 - 1), 1));   // its own borders, as the white wake's
  g.setIndex(idx);
  const U = ocean.uniforms;
  const uniforms = {
    uFoam: LOOK.foam, uMid: U.uMid, uDeep: U.uDeep, uDive: SHARED.diveMix, uT: SHARED.time, uNight: SHARED.night, uWindK: LOOK.windK,
    uSeaDetail: U.uSeaDetail, uDetailK: U.uDetailK, uSdOrg: U.uSdOrg, uNzO: NZ_O, uWidthK: { value: 1 }, ...HULL, ...HULLX,
  };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute vec4 aData; attribute float aRim; varying vec4 vData; varying vec3 vP; varying float vRim;${WAKE_LAY}
      void main() { vData = aData; vRim = aRim; vP = position; gl_Position = twLay(position); }`,
    fragmentShader: /* glsl */`
      ${NOISE_GLSL}
      ${HULL_GLSL}
      ${SEA_DETAIL_GLSL}
      uniform vec3 uFoam, uMid, uDeep; uniform float uDive, uT, uNight, uWindK, uWidthK; varying vec4 vData; varying vec3 vP; varying float vRim;${LAID_IN}
      void main() {
        if (uHullZ.z > 0.5) { vec3 b = twHullLocal(vP); vec2 g = twHullGap(b); if (g.x < 0.0 && b.y < g.y + HULL_TOP) discard; }   // never inside her
        if (twInHullX(vP) || twLaidIn(vP)) discard;
        float u = abs(vData.x), age = vData.y, s = vData.z, d = vData.w;
        float hw = min(d * ${Math.tan(W.halfAngle * Math.PI / 180).toFixed(4)}, ${W.widthMax.toFixed(1)} * uWidthK), w = hw * u;   // half the wedge's width, and m out from her track (hw was worked back from w / u: at the very middle that came to nothing, and the edge's crest was drawn there as a thin line)
        float n = ${nz('vP.xz', 0.35, '+ 3.0')} * 0.6 + ${nz('vP.xz', 1.1, '- uT * 0.05')} * 0.4;
        float rough = smoothstep(1.0, 1.8, uWindK);                       // a rough sea hides her waves sooner
        float fadeAge = (1.0 - smoothstep(0.35 - 0.2 * rough, 0.85 - 0.3 * rough, age));
        float fadeFar = 1.0 - smoothstep(${W.fadeFar[0].toFixed(1)}, ${W.fadeFar[1].toFixed(1)}, distance(cameraPosition, vP));
        // The two arms: long low swells she pushes out, lying along the edges of the wedge and following each other in. Measured in
        // metres from the edge, so they never bunch up when she slows or stretch as the wedge widens, and broken along their length by
        // the noise. (Not the short crests across the arms that a real wake has: from above those read as a comb of dark bars.)
        float q = hw - w + (n - 0.5) * 1.5;        // m in from the edge
        float brk = smoothstep(0.36, 0.68, ${nz('vP.xz', 0.12, '+ 7.0')} * 0.62 + n * 0.38);
        float wd = 0.55 + 0.035 * hw, q1 = (q - 1.4 * wd) / wd, q2 = (q - 5.4 * wd) / (wd * 1.25), qt = (q - 3.4 * wd) / (wd * 1.2);
        float crest = exp(-q1 * q1) * (0.25 + 0.75 * brk) + exp(-q2 * q2) * 0.5 * brk, trough = exp(-qt * qt) * (0.35 + 0.65 * brk);
        crest *= 1.0 - smoothstep(0.9, 1.0, u); trough *= smoothstep(0.15, 0.4, u);
        float waveK = s * smoothstep(5.0, 16.0, d) * pow(8.0 / max(d, 8.0), 0.33) * fadeAge * (1.0 - 0.6 * rough);
        // The slick down the middle: darker, glassy water where she smoothed the chop, with threads of old foam on it.
        float slick = (1.0 - smoothstep(0.18, 0.45, u + (n - 0.5) * 0.15)) * smoothstep(6.0, 14.0, d) * s * (1.0 - smoothstep(0.5, 1.0, age));
        // (soft drifts of old bubbles that break up and sink: no threads, they read as a net from above)
        float lace = 0.0;
        if (uDetailK > 0.0) {
          float big = ${nz('vP.xz', 0.35, '+ 11.0')}, fine = ${nz('vP.xz', 1.1, '+ 5.0')}, old = smoothstep(0.0, 0.42, age);
          float drift = smoothstep(0.50 + 0.12 * old, 0.86, big * 0.62 + fine * 0.38);
          lace = drift * slick * (1.0 - old) * uDetailK;
        }
        vec3 pale = mix(uMid * 1.25, uFoam, 0.3), dark = mix(uDeep, uMid, 0.2);
        vec3 col = dark; float a = 0.0;
        a = trough * waveK * 0.13; col = dark;
        float ac = crest * waveK * 0.26; col = mix(col, pale, ac / max(a + ac, 1e-4)); a = max(a, ac);
        float asl = slick * 0.18; col = mix(col, mix(uDeep, uMid, 0.5), asl / max(a + asl, 1e-4)); a = max(a, asl);
        float al = lace * 0.30; col = mix(col, mix(uMid, uFoam, 0.6) * (1.0 - 0.6 * uNight), al / max(a + al, 1e-4)); a = max(a, al);
        a *= fadeFar * (1.0 - uDive) * (1.0 - smoothstep(0.75, 1.0, abs(vRim)));
        if (a < 0.006) discard;
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 1.5; mesh.name = 'tw-long-wake'; scene.add(mesh);   // after the water (1), under the white wake (2)
  const trail = [], pool = [];   // newest first: { x, z, lx, lz, t, s }
  const S = new Float64Array(5), heightIn = seaIn(ocean); let n = 0, wk = 1, wl = 1;   // (S: d, px, pz, -, D, as in createWake)
  function put() {   // (PT: t, x, z, kx, kz, age, s, k)
    const t = PT[0], x = PT[1], z = PT[2], kx = PT[3], kz = PT[4], age = PT[5], s = PT[6], k = PT[7];
    const d = S[0] += Math.hypot(x - S[1], z - S[2]); S[1] = x; S[2] = z;
    const w = kelvinWidth(d / wl, wk), tail = sstep(0, 30 * wl, S[4] - d);
    for (let j = 0; j < 3; j++) {
      const side = j - 1, o = n * 3 + j, wi = innerWidth(w, k, side), vx = x + kx * wi * side, vz = z + kz * wi * side;
      pos[o * 3] = vx; NUM[0] = vx; NUM[1] = vz; NUM[2] = t; heightIn(); pos[o * 3 + 1] = NUM[0] + 0.03; pos[o * 3 + 2] = vz;
      dat[o * 4] = w > 0 ? side * wi / w : side; dat[o * 4 + 1] = age; dat[o * 4 + 2] = s * tail * (wi < w ? sstep(0.55, 1, wi / w) : 1); dat[o * 4 + 3] = d / wl;
    }
    n++;
  }
  function putAll(t) { for (let i = 0; i < trail.length; i++) { const e = trail[i], a = (t - e.t) / W.life; PT[0] = t; PT[1] = e.x; PT[2] = e.z; PT[3] = e.lx; PT[4] = e.lz; PT[5] = a < 0 ? 0 : a > 1 ? 1 : a; PT[6] = e.s; PT[7] = e.k; put(); } }
  mesh.userData.twOrigin = true;
  return {
    mesh, uniforms,
    get samples() { return trail.length; },
    clear() { while (trail.length) pool.push(trail.pop()); g.setDrawRange(0, 0); },
    shift(dx, dz) {   // the origin moved (origin.js)
      for (const e of trail) { e.x -= dx; e.z -= dz; }
      for (let i = 0; i < pos.length; i += 3) { pos[i] -= dx; pos[i + 2] -= dz; }
      S[1] -= dx; S[2] -= dz; g.attributes.position.needsUpdate = true;
    },
    // (bx, bz): her bow; (lx, lz): unit vector to port; speed in m/s; widthK, lengthK as createWake's (the small boats).
    update(t, bx, bz, lx, lz, speed, widthK = 1, lengthK = 1) {
      mesh.visible = U.uDetailK.value > 0;   // Low quality: no long wake (and no work), the water as before
      if (!mesh.visible) { if (trail.length) this.clear(); return; }
      wk = widthK; wl = lengthK; uniforms.uWidthK.value = widthK;
      const s = sstep(W.speedMin, W.speedFull, speed);
      const head = trail[0];
      if (head && (t < head.t || Math.hypot(bx - head.x, bz - head.z) > 40)) { while (trail.length) pool.push(trail.pop()); }   // clock or boat jumped
      backOver(trail, pool, bx, bz, lx, lz);
      if (!trail[0] || Math.hypot(bx - trail[0].x, bz - trail[0].z) > W.step) {
        const e = pool.pop() || { x: 0, z: 0, lx: 0, lz: 0, t: 0, s: 0, k: 0 };
        e.k = bendOf(trail, bx, bz, lx, lz); e.x = bx; e.z = bz; e.lx = lx; e.lz = lz; e.t = t; e.s = s;
        trail.unshift(e);
      }
      while (trail.length && (t - trail[trail.length - 1].t > W.life || trail.length > M - 1)) pool.push(trail.pop());
      S[4] = trailLength(trail, bx, bz);
      n = 0; S[0] = 0; S[1] = bx; S[2] = bz;
      PT[0] = t; PT[1] = bx; PT[2] = bz; PT[3] = lx; PT[4] = lz; PT[5] = 0; PT[6] = s; PT[7] = trail[0]?.k ?? 0; put();
      putAll(t);
      g.attributes.position.needsUpdate = g.attributes.aData.needsUpdate = true;
      g.setDrawRange(0, Math.max(0, n - 1) * 12);
    },
  };
}

// Spray: fine drops and mist. Each particle is a small camera-facing quad that shows a handful of fine drops flying apart
// in a thin haze, drawn out along its path while it is fast, and turning to a faint drifting mist as it ages. Mist
// particles (kind 1) are haze from the start: the veil over the bow wave, and the spume a strong wind tears off the
// breaking edge of the bow wave and the wake. Far off (from 30 m, full at 130 m) a particle grows a little and
// keeps its fine drops, so a bow wave still reads as flying spray, never a cloud, from a chase camera far back. A droplet sinks into the water as it reaches
// the surface and is gone below it. One draw call, two triangles a particle, live ones only.
const SPRAY_MAX = 320;
const { uniforms: SPRAY_LIGHT, vert: SPRAY_LIGHT_VERT, frag: SPRAY_LIGHT_FRAG } = sprayLight(LOOK);   // (spray.js: the sun and the lamps on the drops)
function createSpray(scene) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const aA = new THREE.InstancedBufferAttribute(new Float32Array(SPRAY_MAX * 4), 4);   // x, y, z, radius (m)
  const aB = new THREE.InstancedBufferAttribute(new Float32Array(SPRAY_MAX * 4), 4);   // velocity, age 0..1
  const aC = new THREE.InstancedBufferAttribute(new Float32Array(SPRAY_MAX * 2), 2);   // seed 0..1, kind (0 drops .. 1 mist)
  aA.setUsage(THREE.DynamicDrawUsage); aB.setUsage(THREE.DynamicDrawUsage); aC.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aA', aA); geo.setAttribute('aB', aB); geo.setAttribute('aC', aC);
  geo.instanceCount = 0; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: LOOK.spray }, uWet: LOOK.wetK, uBio: LOOK.bio, ...SPRAY_LIGHT },   // sky.js tints it (bioluminescent at night)
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec4 aA, aB; attribute vec2 aC; ${SPRAY_LIGHT_VERT}
      varying vec2 vUv; varying vec4 vK; varying float vSw, vFar, vEl;   // age, seed, kind, thinness; how far the puff has swollen; far-off 0..1
      void main() {
        float age = aB.w, kind = aC.y;
        vec4 c = viewMatrix * vec4(aA.xyz, 1.0);
        vSw = 1.0 + mix(3.2, 2.2, kind) * age * sqrt(age);                         // the drops fly apart; mist swells
        float r = aA.w * vSw;
        // far off a drop is a sub-pixel speck that perspective shrinks to nothing: grow it with distance (x1 at 30 m, x1.5 at 130 m and beyond; mist hardly at all, or it reads as a cloud)
        vFar = smoothstep(30.0, 130.0, -c.z);
        r *= 1.0 + mix(0.5, 0.2, kind) * vFar;
        r = min(r, 0.012 - 0.045 * c.z);                                           // never more than a small part of the view, however near the camera
        // a fast drop is drawn out along its path (about 1 / 45 s of it), less as it slows into mist and far off
        vec3 vv = (viewMatrix * vec4(aB.xyz, 0.0)).xyz; float sp = length(vv.xy);
        vec2 dir = sp > 1e-3 ? vv.xy / sp : vec2(0.0, 1.0);
        float st = min(sp * 0.022 * (1.0 - kind) * (1.0 - age) * (1.0 - vFar), r * 2.5);
        c.xy += dir * (position.y * (r + st)) + vec2(dir.y, -dir.x) * (position.x * r);
        vEl = 1.0 / (1.0 + min(sp * 0.42 * (1.0 - 0.7 * age), 2.6) * (1.0 - kind) * (1.0 - 0.6 * vFar));   // a flying drop is a short streak along its path, a slow one a bead
        sprayLight(aA.xyz, c.xyz, dir);
        vUv = position.xy; vK = vec4(age, aC.x, kind, r / max(r + st, 1e-5));       // (drawn out, it is thinner)
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uCol; uniform float uWet, uBio; varying vec2 vUv; varying vec4 vK; varying float vSw, vFar, vEl; ${SPRAY_LIGHT_FRAG}
      vec2 sprHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
      void main() {
        float r2 = dot(vUv, vUv);
        if (r2 > 1.0) discard;
        float age = vK.x, kind = vK.z, edge = 1.0 - smoothstep(0.55, 1.0, r2);
        // the haze: a soft body, thin while the drops are young
        float haze = (exp(-r2 * 3.2) - 0.04) * edge;
        // the drops: one to a cell of a jittered grid whose cells lie along the path, coarser in one puff than in the next, a few
        // big drops among many fine ones, some cells empty; they tear into finer ones as they fly, and the last of them is mist
        float fine = mix(1.5, 2.9, fract(vK.y * 7.13));
        vec2 g = vUv * vec2(fine * 1.35, fine * 0.75) + vK.y * 37.0, id = floor(g), h = sprHash(id);
        float big = fract(h.x * 7.3 + h.y); big *= big * big;                        // (one drop in ten is large)
        float rad = (0.055 + 0.20 * big) * (1.35 - 0.75 * age) / (fine * vSw);       // in the puff's own radius (they keep their size as it spreads)
        float re = max(rad, fwidth(vUv.x) * 1.1);                                    // never finer than a pixel: fainter instead
        vec2 q = (fract(g) - 0.5 - (h - 0.5) * vec2(0.55, 0.3)) / vec2(fine * 1.35, fine * 0.75); q.y *= vEl;
        float ql = length(q), drop = (1.0 - smoothstep(re * 0.35, re, ql)) * (rad * rad) / (re * re) * step(0.25, fract(h.x * 3.7 + h.y * 5.1)) * edge;
        vec3 li = sprayLit(ql > 1e-4 ? q / max(re, 1e-4) : vec2(0.0), drop);
        float young = 1.0 - smoothstep(0.25, 0.85, age);
        float near = mix(drop * (0.35 + 0.6 * young) + haze * (0.035 + 0.05 * age), haze * 0.10, kind);
        // far off the puff is its brighter drops in a thin haze
        float puff = drop * (0.4 + 0.6 * young) + haze * mix(0.16, 0.04, sqrt(age));   // (never a solid round body: from a high camera those read as white balls)
        puff = mix(puff, haze * 0.10, kind);
        float a = mix(near, puff, vFar);
        a *= (1.0 - smoothstep(0.6, 1.0, age)) * smoothstep(0.0, 0.06 + 0.2 * kind, age + 0.03) * vK.w;   // mist fades in; everything fades out
        a = min(1.0, a);
        if (a <= 0.004) discard;
        // in rain and storms at night the spray is grey-white spume, not a teal glow
        float wk = uWet * uBio;
        vec3 sc = uCol * (1.04 - 0.14 * max(age, kind)) * li.x + li.y * uGlint + vLamp * li.z;
        sc = mix(sc, vec3(dot(sc, vec3(0.3, 0.59, 0.11))) * (1.0 - 0.3 * wk), 0.65 * wk);
        gl_FragColor = vec4(sc, a * (1.0 - 0.25 * wk));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  cutAir(mat, 'aA.xyz'); mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.name = 'tw-spray'; scene.add(mesh);
  // kind: 0 drops .. 1 mist; drag (1/s): how fast the wind takes it; g: how fast it falls (m/s2)
  const parts = Array.from({ length: SPRAY_MAX }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 1, size: 0.1, kind: 0, drag: 0, g: 9, seed: 0 }));
  let seed = 12345, next = 0, debt = 0, mistDebt = 0, windX = 0, windZ = 0, windy = 0, vfx = 0, vfz = 0;   // (vfx, vfz: half her own way, taken off a drop's streak: from her side and her deck it is drawn along the path it is seen to take)
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };   // deterministic
  const take = () => { const s = parts[next]; next = (next + 1) % SPRAY_MAX; s.kind = 0; s.g = 9; s.drag = 0.9 * windy; s.seed = rnd(); return s; };
  mesh.userData.twOrigin = true;
  return {
    mesh,
    shift(dx, dz) {   // the origin moved (origin.js): the drops in flight, and what is drawn of them now
      for (const s of parts) { s.p.x -= dx; s.p.z -= dz; }
      const A = aA.array; for (let k = 0; k < geo.instanceCount; k++) { A[k * 4] -= dx; A[k * 4 + 2] -= dz; }
      if (geo.instanceCount) aA.needsUpdate = true;
    },
    // The true wind (m/s, the way it blows). Up to a fresh breeze it leaves the spray alone (windy 0); above that it
    // carries the drops off more and more, and mist always drifts with it.
    setWind(wx, wz) { windX = wx; windZ = wz; windy = sstep(8.8, 15, Math.hypot(wx, wz)); },
    get windy() { return windy; },
    // Emit `rate` droplets per second at the bow, thrown out to both sides. `big` scales the droplets and the throw (sea state).
    // half: the hull's half breadth where the droplets leave her (they start just outside her side); inside(p): true when a
    // world point is inside the hull (those droplets are dropped: spray never shows through her).
    // sea, t: the ocean and its time; a droplet sinks into the water (shrinks away) as it reaches the surface, and is gone below it.
    update(dt, bow, fx, fz, lx, lz, speed, rate, big = 1, half = 0.2, inside = null, sea = null, t = 0, ship = null) {
      const S = ship ? ship.k : 1, S5 = Math.sqrt(S), run = ship ? ship.run : 0.9; if (ship) rate *= 0.45 + 1.1 * Math.max(0, Math.sin(t * 1.9 + 0.8 * Math.sin(t * 0.7))) ** 2;   // (a ship shoves her water up in heaves, not in one steady fountain)
      vfx = fx * speed * 0.5; vfz = fz * speed * 0.5;
      debt = Math.min(debt + rate * dt, 40);
      while (debt >= 1) {
        debt -= 1;
        const s = take();
        const side = rnd() < (ship ? 0.5 + 0.16 * ship.lee : 0.5) ? 1 : -1, j = rnd(), out = (0.8 + rnd() * 1.4) * big * S5, up = (1.4 + j * 1.6) * big * S5, fw = speed * (0.35 + rnd() * 0.3);   // (ship.lee: the lee bow shoves up more)
        const back = rnd() * (ship ? rnd() : 1) * run, w = (ship ? ship.half(back) : half) + 0.08 + back * 0.12;
        s.p.set(bow.x + lx * side * w - fx * back, bow.y + 0.1, bow.z + lz * side * w - fz * back); if (ship && sea) s.p.y = sea.heightAt(s.p.x, s.p.z, t) + ship.crest(back, speed);   // (off the top of her bow wave)
        const o = ship ? out * 0.7 + ship.clear(back, up, speed) : out;
        s.v.set(lx * side * o + fx * fw, up, lz * side * o + fz * fw);
        s.max = s.life = (0.45 + rnd() * 0.35) * (0.7 + 0.3 * big); s.size = (0.055 + 0.15 * rnd() * rnd()) * (0.75 + 0.25 * big) * S; if (ship) { s.life = s.max *= 0.5 + 0.5 * S5; s.kind = 0.25 * rnd(); }
      }
      // the veil of mist that hangs over the bow wave and is left astern
      mistDebt = Math.min(mistDebt + rate * 0.07 * dt, 12);
      while (mistDebt >= 1) {
        mistDebt -= 1;
        const s = take();
        const side = rnd() < 0.5 ? -1 : 1, back = rnd() * 1.6 * run, w = (ship ? ship.half(back) : half) + 0.15 + back * 0.3;
        s.p.set(bow.x + lx * side * w - fx * back, bow.y + 0.15 + rnd() * 0.25, bow.z + lz * side * w - fz * back);
        s.v.set(lx * side * (0.3 + rnd() * 0.5) * big + fx * speed * 0.3, 0.5 + rnd() * 0.7 * big, lz * side * (0.3 + rnd() * 0.5) * big + fz * speed * 0.3);
        s.kind = 1; s.g = 2.2; s.drag = 0.7 + 0.9 * windy;
        s.max = s.life = (0.9 + rnd() * 0.7) * (0.8 + 0.2 * big); s.size = (0.16 + rnd() * 0.16) * (0.7 + 0.3 * big) * S5;
      }
      const A = aA.array, B = aB.array, C = aC.array;
      let n = 0;
      for (let i = 0; i < SPRAY_MAX; i++) {
        const s = parts[i];
        if (s.life <= 0) continue;
        s.life -= dt; s.v.y -= s.g * dt;
        if (s.drag > 0) {   // the wind takes it (mist is taken by still air too: it stops and hangs)
          const k = Math.min(1, s.drag * dt), w = s.kind > 0.5 ? Math.max(windy, 0.35) : 1;
          s.v.x += (windX * w - s.v.x) * k; s.v.z += (windZ * w - s.v.z) * k; s.v.y -= s.v.y * k * s.kind;
        }
        s.p.addScaledVector(s.v, dt);
        if (s.life <= 0 || (inside && inside(s.p))) { s.life = 0; continue; }
        let sink = 1;
        if (sea) {   // it sinks into the water (shrinks away) as it reaches the surface, and is gone below it
          const above = s.p.y - sea.heightAt(s.p.x, s.p.z, t);
          if (above < -0.05) { s.life = 0; continue; }
          sink = s.kind > 0.5 ? 1 : sstep(-0.05, 0.35, above);   // (mist hangs over the water, it does not sink)
        }
        A[n * 4] = s.p.x; A[n * 4 + 1] = s.p.y; A[n * 4 + 2] = s.p.z; A[n * 4 + 3] = s.size * (s.kind > 0.5 ? 1 : 1.5) * sink;
        B[n * 4] = s.v.x - vfx; B[n * 4 + 1] = s.v.y; B[n * 4 + 2] = s.v.z - vfz; B[n * 4 + 3] = 1 - s.life / s.max;
        C[n * 2] = s.seed; C[n * 2 + 1] = s.kind;
        n++;
      }
      geo.instanceCount = n;
      if (n) aA.needsUpdate = aB.needsUpdate = aC.needsUpdate = true;
    },
    // A sheet of spray: n droplets from the line (x, z) ± (ex, ez), thrown along (vx, vz) and up.
    burst(n, x, y, z, ex, ez, vx, vz, up, size = 1) {
      for (let k = 0; k < n; k++) {
        const s = take();
        const a = rnd() * 2 - 1, j = 0.5 + rnd();
        s.p.set(x + ex * a, y + rnd() * 0.3, z + ez * a);
        s.v.set(vx * j + (rnd() - 0.5) * 1.5, up * (0.5 + rnd()), vz * j + (rnd() - 0.5) * 1.5);
        s.max = s.life = 0.6 + rnd() * 0.6; s.size = (0.08 + rnd() * 0.12) * size;
      }
    },
    // One puff of spume torn off a breaking edge at (x, y, z), moving with (vx, vz): the wind does the rest.
    tear(x, y, z, vx, vz, size = 1, mistShare = 0.7) {
      const s = take();
      s.p.set(x + (rnd() - 0.5) * 0.3, y + rnd() * 0.12, z + (rnd() - 0.5) * 0.3);
      s.v.set(vx + windX * 0.18 + (rnd() - 0.5) * 0.8, 0.5 + rnd() * 1.3, vz + windZ * 0.18 + (rnd() - 0.5) * 0.8);
      const mist = rnd() < mistShare;
      s.kind = mist ? 1 : 0; s.g = mist ? 2.0 : 7; s.drag = mist ? 1.5 : 0.8;
      s.max = s.life = mist ? 0.8 + rnd() * 0.8 : 0.4 + rnd() * 0.4; s.size = (mist ? 0.14 + rnd() * 0.2 : 0.06 + rnd() * 0.07) * size;
    },
  };
}

// ───────────────────────────── Sailing model ─────────────────────────────
// Tuning constants (accelerations, i.e. forces per unit mass).
const SAIL_K = 0.016;                                  // sail force per (m/s)² of apparent wind
const DRAG_LIN = 0.04, DRAG_QUAD = 0.008, DRAG_WALL = 0.05, HULL_SPEED = 3.2;   // drag rises steeply past hull speed
const SHEET_MIN = 0.13, SHEET_MAX = 1.5, SHEET_RATE = 0.7;
export const IRONS = { wait: 5, most: 16, off: 1.0, way: 1.4, rate: 0.36 };   // a missed tack: s before she falls off by herself, s it may last, rad off the wind and m/s of way that end it, share of her full turn
const TURN_RATE = 0.66, NO_GO_IN = 0.5, NO_GO_OUT = 0.8;   // radians off the true wind: dead below IN, full power above OUT
const wrapPi = (a) => a - TAU * Math.round(a / TAU);
const TRIM_SCAN = 14, HOIST_TIME = 1.4, ANCHOR_DRAG = 0.9;
// Upper bound of each point of sail, in radians off the true wind.
const POINTS_OF_SAIL = [[0.62, 'In irons'], [1.1, 'Close hauled'], [1.9, 'Beam reach'], [2.7, 'Broad reach'], [9, 'Running']];
// Heavy weather. Everything below is exactly zero in fair weather (the wind there never passes 9 m/s), so a calm-day
// sail is the Phase 1 sail to the last bit: tests/ship/trace.mjs checks that against the old code.
const GALE_IN = 11, GALE_FULL = 17;        // true wind, m/s: where sails start to overpower her, and where it is a full gale
const HEEL_FAIR = 0.44, HEEL_GALE = 0.5;   // fair-weather heel limit (rad), and how much more a gale can add
const BROACH_HEEL = 0.74, ROLL_MAX = 1.3;  // lying over this far she broaches (rad); a knockdown never goes past ROLL_MAX
// Anchor.
// Weighing anchor: the rode draws her up over it gently, so the pull is capped (m/s^2); with the full set-anchor pull she surged to 8 kn.
const RAISE_PULL = 1.1;
const ANCHOR_DEPTH = 40, ANCHOR_DROP = 5, ANCHOR_HAUL = 3, ANCHOR_SPEED = 5.5;   // deepest water (m), fall and haul rates (m/s), fastest to let go (m/s)
const REEF_TEXT = ['Reefs shaken out. Full sail.', 'First reef in.', 'Second reef in.', 'Third reef in. Storm canvas.'];
const moveTo = (x, target, step) => (x < target ? Math.min(target, x + step) : Math.max(target, x - step));

// Sail forces for an apparent wind (speed aws, angle awa off the bow) and a boom angle off the centreline.
// Returns [drive, side]: forward push and sideways (leeward) push. Lift/drag of a soft sail, with stall.
function sailForces(aws, awa, boomAngle, power, out) {
  const A = Math.abs(awa), raw = Math.max(0, A - boomAngle), alpha = Math.min(raw, Math.PI / 2);
  const fill = sstep(0.05, 0.22, alpha) * power;                    // too little angle of attack: the sail luffs
  const cl = 1.5 * Math.sin(2 * alpha) * (1 - 0.32 * sstep(0.55, 1.0, alpha)) * fill;
  const cd = 0.1 + (1.4 * Math.sin(raw) ** 2 + 0.45 * sstep(1.0, 1.5, raw) * Math.sin(raw)) * fill;   // square to the wind: a parachute
  const q = SAIL_K * aws * aws;
  out.drive = q * (cl * Math.sin(A) - cd * Math.cos(A));
  out.side = q * (cl * Math.cos(A) + cd * Math.sin(A));
  out.luff = 1 - fill;
  return out;
}

// ───────────────────────────── Seaway: the water moves the boat ─────────────────────────────
// In a fair-weather sea (ocean.weather.wave <= SEA_IN) none of this runs and she sails exactly as before
// (tests/ship/trace.mjs). As the sea gets up (fully in at SEA_FULL) the hull stops following five probe points with a
// little exaggeration and instead rides the real surface: the wave height is sampled on her own waterline, port and
// starboard, at SEAWAY_N stations from stern to bow, and the plane that fits them best (heave, pitch, roll) is where
// she floats. tests/ship/seaway.mjs measures how well she follows, every boat size.
const SEA_IN = 1.0, SEA_FULL = 1.4;            // sea state (weather wave): where the seaway starts to matter, and where it is all in
const SEAWAY_N = 5;                             // stations along the waterline (each sampled on both sides)
const SEAWAY_U = [0.05, 0.27, 0.5, 0.73, 0.95]; // where they are, as a fraction of her length from the stern
const RIDE = { heaveW: 7.5, heaveZ: 0.8, pitchW: 7.0, pitchZ: 0.75, rollW: 6.0, rollZ: 0.85, lead: 0.7, ends: 0.8 };   // lead < 1: she does not answer every short sea in full (a kinder motion)
// Step 2, surfing and head seas (seaPush in createBoat). All of it is read off the fitted surface under her:
//   slope    along her heading (+ = uphill ahead)
//   rise     how fast that surface is lifting her (m/s, in her own moving frame) = slope x (her speed - the wave's speed)
// A following wave's face slopes down ahead of her and lifts her (it is overtaking, or keeping pace): gravity pulls her
// down it and, while she is carried, the wall of drag past hull speed eases (she surfs). When she outruns the wave she
// drops off the face (rise < 0) and the wall comes back. A wave on the bow rises up ahead and comes at her: the faster
// the bow is forced up, the harder it checks her.
const SURF = { g: 9.81, s0: 0.03, s1: 0.11, r0: -0.9, r1: -0.15, plane: 0.72, planeMax: 0.9, rate: 2.5, min: 2.0, up: 0.6, lag: 1.2 };
// planeMax: a light hull eases more of the wall on a face (plane x her acc tune), but never all of it, or a dinghy
// (acc 1.5) would lose more drag than the wall gives and run away down every storm sea. Tiers 0-3 stay under it.
const HEAD = { s0: 0.03, s1: 0.09, r0: 0.4, k: 3.0, max: 2.0, rate: 3 };   // rate: 1/s, how fast a check builds and fades
// Step 3, gusts (feelGust in createBoat): the cat's-paw field of gusts.js, felt over her length.
const GUST_LAG = 0.07;   // s per metre of hull: a sloop feels a paw in about half a second, a three-master in about 1.2 s
const GUST_HEEL = 1.5;   // a paw lays her over past the fair-weather heel limit: +30% wind lets her heel 45% further
function createSeaway(ocean) {
  const zs = new Float64Array(SEAWAY_N), xs = new Float64Array(SEAWAY_N), ws = new Float64Array(SEAWAY_N);
  const mask = new Float32Array(HULL_MASK_N * 4);
  let tier = -1, zbar = 0, szz = 1, sxx = 1, lastT = -1e9, wide0 = 1;
  const W = {
    k: 0,                                       // 0 fair weather .. 1 a real seaway
    heave: 0, pitch: 0, roll: 0,                // where the fitted surface puts her (m at her origin, rad bow up, rad port up)
    heaveV: 0, pitchV: 0, rollV: 0,             // and how fast that is changing
    twist: 0,                                   // how much more her port side is lifted at the bow than at the stern (slope across her, bow less stern)
    slope: 0, slopeV: 0,                        // the fitted surface's slope along her heading (+ = uphill ahead), and its rate
    z0: 0, z1: 1, len: 7, ride: RIDE, surf: SURF, head: HEAD,
    /** How far into a seaway she is, for a sea state: exactly 0 up to SEA_IN. */
    gate(sea) { return (W.k = sea > SEA_IN ? sstep(SEA_IN, SEA_FULL, sea) : 0); },
    /** The stations of the hull she is now (tier 0..3). */
    shape(t) {
      if (t === tier) return;
      tier = t;
      const Z = hullMaskProfile(t, mask), L = Z.z1 - Z.z0;
      let wide = 0, sw = 0;
      for (let i = 0; i < SEAWAY_N; i++) {
        const u = SEAWAY_U[i] * (HULL_MASK_N - 1), j = Math.min(Math.floor(u), HULL_MASK_N - 2), f = u - j;
        const g = (k) => mask[j * 4 + k] + (mask[j * 4 + 4 + k] - mask[j * 4 + k]) * f;
        zs[i] = Z.z0 + L * SEAWAY_U[i];
        xs[i] = g(0) * Math.pow(clamp(-g(2) / Math.max(g(1) - g(2), 1e-3), 0, 1), g(3));   // half beam on the waterline
        wide = Math.max(wide, xs[i]);
      }
      // Wide sections carry more of her than fine ends, but the ends still count (RIDE.ends).
      for (let i = 0; i < SEAWAY_N; i++) { ws[i] = RIDE.ends * wide + (1 - RIDE.ends) * xs[i]; sw += ws[i]; }
      zbar = 0; szz = 0; sxx = 0; wide0 = Math.max(wide, 0.1);
      for (let i = 0; i < SEAWAY_N; i++) { ws[i] /= sw; zbar += ws[i] * zs[i]; }
      for (let i = 0; i < SEAWAY_N; i++) { szz += ws[i] * (zs[i] - zbar) * (zs[i] - zbar); sxx += xs[i] * xs[i]; }
      W.z0 = Z.z0; W.z1 = Z.z1; W.len = L;
    },
    /** Fit the surface under her: position (px, pz), forward (fx, fz), port (lx, lz). */
    fit(px, pz, fx, fz, lx, lz, t, own = null, fair = false) {   // fair: a fair-weather sea, six points do (her middle line, and both sides amidships)
      let sm = 0, smz = 0, sd = 0, tw = 0; const h = ocean.feelWave ?? ocean.feelAt ?? ocean.heightAt;   // (with the wakes of other boats)
      for (let i = 0; i < SEAWAY_N; i++) {
        const zb = zs[i], xb = xs[i], cx = px + fx * zb, cz = pz + fz * zb;
        if (fair && i !== 2) { const m = h(cx, cz, t, own); sm += ws[i] * m; smz += ws[i] * m * (zb - zbar); continue; }
        const hp = h(cx + lx * xb, cz + lz * xb, t, own), hs = h(cx - lx * xb, cz - lz * xb, t, own), m = 0.5 * (hp + hs);
        sm += ws[i] * m; smz += ws[i] * m * (zb - zbar); sd += xb * (hp - hs);
        if (i !== 2) tw += (i > 2 ? 1 : -1) * (hp - hs) / (4 * Math.max(xb, 0.2 * wide0));
      }
      W.twist = tw;
      const b = smz / szz, heave = sm - b * zbar, pitch = Math.atan(b), roll = Math.atan(sd / (2 * (fair ? xs[2] * xs[2] : sxx)));
      const el = t - lastT;
      if (el > 1e-4 && el < 0.2) { W.heaveV = (heave - W.heave) / el; W.pitchV = (pitch - W.pitch) / el; W.rollV = (roll - W.roll) / el; W.slopeV = (b - W.slope) / el; }
      else if (el !== 0) W.heaveV = W.pitchV = W.rollV = W.slopeV = 0;
      lastT = t; W.heave = heave; W.pitch = pitch; W.roll = roll; W.slope = b;
    },
  };
  return W;
}

// ───────────────────────────── Mainsail clearance ─────────────────────────────
// What you see only: the sailing above never reads any of this. A real mainsail cannot swing through its shrouds: the
// boom stops against them on a run and the cloth lies pressed on the wires. createMainClearance(lines, mastZ, boomY)
// takes the standing rig of one mast ([from, to, r0, r1, name] in the boat frame, as ship.js rigLines() gives them;
// any line named 'mast' is skipped) and returns
//   boom(a)            the boom angle to draw for the sailing model's angle a (rad): eases into a stop short of the shrouds
//   fit(mesh, pivot)   moves the cloth that shapeSail drew (the mesh is a child of pivot: the gooseneck, rotated about y by
//                      the boom angle then about x by the boom lift, rotation.z = 0) so that every point lies aft of the
//                      mast and shrouds at its height, keeps the luff on the mast when the boom lifts, keeps the leech
//                      clear of a backstay in the centre plane, and recomputes the normals.
// Angles are measured round the mast from straight aft, positive toward -x (the boom side for a positive boom angle).
const CLEAR = { gap: 0.06, maxMargin: 0.15, open: Math.PI / 2 - 0.12, bin: 0.04, soft: 0.18, up: 0.055, press: 0.14, boomR: 0.06, row: 0.35, near: 0.5 };
export function createMainClearance(lines, mastZ, boomY, { backstay = null } = {}) {
  const rig = lines.filter((l) => l[4] !== 'mast').map(([a, b, r0, r1]) => ({ a, b, r: Math.max(r0, r1) }));
  // The mast itself: the cloth aft of the luff keeps at least this far off its axis (a short row near the head would
  // otherwise have its first points inside it).
  const ml = lines.find((l) => l[4] === 'mast'), mastN = ml ? Float64Array.of(ml[2], ml[3], ml[0].y, ml[1].y - ml[0].y || 1) : null;   // (its radius below and above, its foot, its height)
  let y0 = Infinity, y1 = -Infinity;
  for (const l of rig) { y0 = Math.min(y0, l.a.y, l.b.y); y1 = Math.max(y1, l.a.y, l.b.y); }
  const nb = Math.max(1, Math.ceil((y1 - y0) / CLEAR.bin)), lim = [new Float32Array(nb + 1), new Float32Array(nb + 1)];   // [−x side, +x side]
  lim[0].fill(CLEAR.open); lim[1].fill(CLEAR.open);
  // Close to the mast the margin above is capped (maxMargin), so where a wire comes in to its tang on the mast it would
  // leave the cloth by the luff less than its clearance: the cloth there swung out with the boom ran through the lower
  // shrouds under the spreaders and the cap shrouds under the hounds. near[side][k]: the wire points within CLEAR.near of
  // the axis at that height, as rho, angle from aft and clearance, flat; fit keeps the cloth by the luff clear of each
  // (the luff lies back toward the mast's after side there, the rest of the row as before).
  const near = [[], []]; for (let k = 0; k <= nb; k++) { near[0].push([]); near[1].push([]); }
  const pt = new THREE.Vector3();
  for (let k = 0; k <= nb; k++) {
    const ya = y0 + (k - 0.5) * CLEAR.bin, yb = ya + CLEAR.bin;
    for (const l of rig) {
      const ly0 = Math.min(l.a.y, l.b.y), ly1 = Math.max(l.a.y, l.b.y);
      if (ly1 < ya || ly0 > yb) continue;
      for (let m = 0; m <= 4; m++) {   // a few points of the line inside this height band
        const y = clamp(ya + (yb - ya) * m / 4, ly0, ly1), f = ly1 - ly0 > 1e-6 ? (y - l.a.y) / (l.b.y - l.a.y) : m / 4;
        pt.lerpVectors(l.a, l.b, clamp(f, 0, 1));
        const X = pt.x, Z = pt.z - mastZ, rho = Math.hypot(X, Z);
        if (Math.abs(X) < 1e-4) continue;
        if (rho < CLEAR.near && rho > 1e-3) near[X < 0 ? 0 : 1][k].push(rho, Math.atan2(Math.abs(X), -Z), CLEAR.gap + l.r);
        if (rho < 0.02) continue;
        const ang = Math.atan2(Math.abs(X), -Z) - Math.min(CLEAR.maxMargin, (CLEAR.gap + l.r) / rho), side = X < 0 ? 0 : 1;
        if (ang < lim[side][k]) lim[side][k] = ang;
      }
    }
  }
  // Cloth is one piece: free of the wires above them it still cannot spring forward in a step. The limit opens at most CLEAR.up
  // rad for each metre away from a tighter one (it only ever gets tighter by this, so nothing new comes near a wire).
  for (const L of lim) { const d = CLEAR.up * CLEAR.bin; for (let k = 1; k <= nb; k++) L[k] = Math.min(L[k], L[k - 1] + d); for (let k = nb - 1; k >= 0; k--) L[k] = Math.min(L[k], L[k + 1] + d); }
  const topLim = [lim[0][nb], lim[1][nb]];
  // (fit asks these for every point of the cloth, every frame: height, and distance off the axis for the last, come in NUM[0] and NUM[1], the answers go back in NUM: regs.js)
  // lim3In: the tightest limit at a height and within half a row above and below it, for the -x side (NUM[0]) and the +x side (NUM[1]).
  const lim3In = () => {
    const y = NUM[0]; let a0 = Infinity, a1 = Infinity;
    for (let q = 0; q < 3; q++) {
      const k = Math.round(((q === 0 ? y : q === 1 ? y + CLEAR.row : y - CLEAR.row) - y0) / CLEAR.bin);
      const v0 = k < 0 ? CLEAR.open : k > nb ? Math.min(CLEAR.open, topLim[0] + (k - nb) * CLEAR.bin * CLEAR.up) : lim[0][k], v1 = k < 0 ? CLEAR.open : k > nb ? Math.min(CLEAR.open, topLim[1] + (k - nb) * CLEAR.bin * CLEAR.up) : lim[1][k];
      a0 = Math.min(a0, v0); a1 = Math.min(a1, v1);
    }
    NUM[0] = a0; NUM[1] = a1;
  };
  // The widest angle from aft at which a point of cloth rho off the axis at height y keeps clear of every wire point near
  // the axis within a row above or below (measured across, at its own height); 0 (straight aft) where none does.
  const nearLimIn = (side) => {
    const y = NUM[0], rho = NUM[1]; let best = CLEAR.open; const k0 = Math.max(0, Math.round((y - CLEAR.row - y0) / CLEAR.bin)), k1 = Math.min(nb, Math.round((y + CLEAR.row - y0) / CLEAR.bin));
    for (let k = k0; k <= k1; k++) { const L = near[side][k];
      for (let q = 0; q < L.length; q += 3) {
        const rw = L[q], D = L[q + 2], c = (rho * rho + rw * rw - D * D) / (2 * rho * rw); if (c >= 1) continue;
        const a = Math.max(0, L[q + 1] - (c <= -1 ? Math.PI : Math.acos(c))); if (a < best) best = a;
      } }
    NUM[0] = best;
  };
  // The boom stop: the boom (and the luff above it, which turns with it) must clear every wire from the gooseneck up.
  const stop = [CLEAR.open, CLEAR.open];
  for (let side = 0; side < 2; side++) for (let k = 0; k <= nb; k++) if (y0 + k * CLEAR.bin >= boomY - 0.1) stop[side] = Math.min(stop[side], lim[side][k]);
  { // the boom itself is a thick spar: more room where it passes the wires
    for (const l of rig) for (let m = 0; m <= 20; m++) {
      pt.lerpVectors(l.a, l.b, m / 20);
      if (Math.abs(pt.y - boomY) > 0.15) continue;
      const X = pt.x, Z = pt.z - mastZ, rho = Math.hypot(X, Z); if (rho < 0.05) continue;
      const side = X < 0 ? 0 : 1; stop[side] = Math.min(stop[side], Math.atan2(Math.abs(X), -Z) - (CLEAR.gap + CLEAR.boomR + l.r) / rho);
    }
  }
  const bs = backstay ? { top: backstay[0], bot: backstay[1] } : null;
  const ease = (a, s) => { const s0 = s - CLEAR.soft; return a <= s0 ? a : s0 + CLEAR.soft * Math.tanh((a - s0) / CLEAR.soft); };
  const C = {
    stop,
    boom(a) { return a >= 0 ? ease(a, stop[0]) : -ease(-a, stop[1]); },
    fit(mesh, pivot) {
      const g = mesh.geometry, P = g.attributes.position.array, W = SAIL_COLS_ + 1;
      const by = pivot.rotation.y, bx = pivot.rotation.x, cyw = Math.cos(by), syw = Math.sin(by);
      // The cloth is in the pivot's frame, the clearance's frame with the gooseneck at boomY (a bigger boat's pivot stands at
      // her own gooseneck in the boat, scaled from the sloop's frame: its height there is not this one). Its scale may be
      // taller than wide (ship.js unitMatrix): the lift then turns the cloth as that scale draws it, k = sy / s.
      const py = boomY, boomSide = by >= 0 ? 1 : -1, k = pivot.scale ? pivot.scale.y / pivot.scale.x : 1;
      for (let i = 0, o = 0; i <= SAIL_ROWS_; i++) for (let j = 0; j <= SAIL_COLS_; j++, o += 3) {
        // To the boat frame: yaw, then the boom lift only partly: none at the luff, which stays in the mast track, and none
        // at the head, which stays at the masthead; the clew rises with the boom end.
        const r = j / SAIL_COLS_, th = bx * r * (1 - i / SAIL_ROWS_), ct = Math.cos(th), stt = Math.sin(th);
        const x0 = P[o], y0_ = P[o + 1], z0 = P[o + 2];
        const xa = x0 * cyw + z0 * syw, za = -x0 * syw + z0 * cyw;
        let X = xa, Y = y0_ * ct - za * stt / k, Z = k * y0_ * stt + za * ct;   // relative to the gooseneck
        const yb = Y + py; let rho = Math.hypot(X, Z);
        if (rho > 1e-4) {
          if (j > 0 && mastN !== null) { const f = Math.max(0, Math.min(1, (yb - mastN[2]) / mastN[3])); rho = Math.max(rho, (1 - f) * mastN[0] + f * mastN[1] + 0.012); }
          let ang = Math.atan2(-X, -Z);
          // the tightest stop within half a row above and below: an edge of cloth between two rows cannot cut across
          // a wire that ends between them (a lower shroud at its tang, where a deep reef puts the head)
          NUM[0] = yb; lim3In(); const hi = NUM[0], lo = -NUM[1];
          // pressed on the rig it eases into the stop, so its belly rounds off against the wires and does not crease along a line
          if (ang > hi - CLEAR.press) ang = hi - CLEAR.press + CLEAR.press * Math.tanh((ang - hi + CLEAR.press) / CLEAR.press); else if (ang < lo + CLEAR.press) ang = lo + CLEAR.press - CLEAR.press * Math.tanh((lo + CLEAR.press - ang) / CLEAR.press);
          if (rho < CLEAR.near + CLEAR.gap + 0.03) { NUM[0] = yb; NUM[1] = rho; nearLimIn(ang >= 0 ? 0 : 1); const n = NUM[0]; if (ang > n) ang = n; else if (ang < -n) ang = -n; }
          if (bs && j > 0 && yb < bs.top.y && yb > bs.bot.y) {   // the backstay, straight aft of the mast at this height
            const f = (yb - bs.top.y) / (bs.bot.y - bs.top.y), rb = (mastZ - (bs.top.z + (bs.bot.z - bs.top.z) * f));
            const need = (CLEAR.gap + 0.02) / Math.max(rho, 0.3);
            if (rho > rb - 0.35 && ang * boomSide < need) ang = boomSide * need;   // near it, all the cloth stays on the boom's side
          }
          X = -rho * Math.sin(ang); Z = -rho * Math.cos(ang);
        }
        // Back to the pivot frame: undo the full lift, then the yaw.
        const ycl = Y * Math.cos(bx) + Z * Math.sin(bx) / k, zcl = -k * Y * Math.sin(bx) + Z * Math.cos(bx);
        P[o] = X * cyw - zcl * syw; P[o + 1] = ycl; P[o + 2] = X * syw + zcl * cyw;
      }
      g.attributes.position.needsUpdate = true;
      sailNormals(mesh);
    },
  };
  return C;
}

// Her own wake where she meets it again (seaforce.js ownWake): tilt, how much steeper than drawn its short ridges
// feel to a hull; g, how hard its slopes push her (m/s^2; a hull bridges most of a short
// ridge); lag, 1/s; hold, what broken water costs her in way (1/s for each metre of it); swing, how a ridge met askew turns her bow;
// heap, how much less she slides once the water has heaped up outside her
const OWN = { tilt: 2.2, g: 3, lag: 4, hold: 1, swing: 0.5, heap: 0.35 }, RAD1 = Math.PI / 180, soft = (x, m) => (x === 0 ? 0 : m * Math.tanh(x / m)), OWN0 = { h: 0, p: 0, r: 0, twist: 0, on: false, amp: 0 };
export function createBoat(scene, ocean, world) {
  const seaCur = { x: 0, z: 0 }, surfIn = { k: 0, x: 0, z: 0, r: 0 }, SEA_CARRY = 0.6;   // (seaforce.js: how much of the water's own movement a keel boat takes)
  if (ocean.attachWorld) ocean.attachWorld(world);
  const model = buildBoatModel(LOOK);
  const rigFade = createRigFade(model);
  // The mainsail and boom are drawn clear of the mast, shrouds and backstay (ship.js buildRig: the backstay runs from the
  // masthead to its split over the stern).
  const mainClear = createMainClearance(rigLines(), MAST_Z, BOOM_Y, { backstay: [new THREE.Vector3(0, MAST_TOP - 0.02, MAST_Z), new THREE.Vector3(0, 2.75, -2.62)] });
  model.main.userData.deferNormals = true;
  const group = new THREE.Group(); group.add(model.root); group.rotation.order = 'YXZ'; scene.add(group);
  const longWake = createLongWake(scene, ocean);   // the sea surface pass: her Kelvin wedge and slick, long after the foam
  const wake = createWake(scene, ocean), spray = createSpray(scene), sprayFx = ocean.sprayFx || null, spraySrc = sprayFx ? sprayFx.source({ bow: false }) : null;   // (her bow throws its drops from createSpray: one source at the bow)
  const seaway = createSeaway(ocean);   // the water moves the boat (nothing of it runs in a fair-weather sea)
  const gear = makeAnchorGear(scene), sound = makeChainSound();
  const groundAt = (x, z) => (world && world.groundAt ? world.groundAt(x, z) - TIDE.y : -30);   // the ground over the sea as it stands now (the tide): she floats, touches and anchors by the water that is there
  // The wind where SHE is: ocean.windAt is the player's, and he may be ashore behind a hill while she lies out in it (or the other way round).
  const windOf = (t) => {
    const w = ocean.windAt ? ocean.windAt(t) : ocean.wind, f = ocean.uniforms && ocean.uniforms.uFocus.value, p = group.position;
    if (!f || !ocean.landWind || !ocean.seaWind || (f.x - p.x) ** 2 + (f.z - p.z) ** 2 < 1600) return w;
    ocean.seaWind(t, herWind); ocean.landWind.fill(p.x, p.z); ocean.landWind.at(p.x, p.z, ocean.weather.windDir, herLand); herWind.dir += herLand.turn; herWind.speed *= herLand.k; return herWind;
  };
  const herWind = { dir: 0, speed: 0 }, herLand = { k: 1, turn: 0 };
  const seaOf = () => (ocean.weather && Number.isFinite(ocean.weather.wave) ? ocean.weather.wave : 1);   // 1 = fair-weather swell

  // Dynamic state besides the public fields.
  const st = { lee: 0, yawRate: 0, sheet: -1, boom: 0, side: 0, luff: 0, hoist: 1, jib: 0, wing: 0, fillM: 0, fillJ: 0,
    twa: 0, awa: 0, aws: 0, ideal: 0.5, quality: 1, point: 'Beam reach', hint: '', trimHint: 0,
    heave: 0, heaveV: 0, pitch: 0, pitchV: 0, roll: 0, rollV: 0, heel: 0, press: 0, bump: 0, capX: 0,
    reef: 0, reefA: 1, reefF: 0, jibK: 1, far: false, fine: true, ropeMin: 0, gale: 0, broach: 0, kick: 0, wet: 0, fade: 1, fadeSet: 1, irons: 0, slam: 0, surf: 0, punch: 0, seaA: 0, gust: 0, gustT: 0, plane: 0, dig: 0, yo: 0, swing: 0, heap: 0, sit: 0, sitP: 0, list: 0, ownA: 0, ownU: 0, ownL: 0, ownLost: 0 };
  const anc = { state: 'up', x: 0, z: 0, y: 0, depth: 0, bed: 0, rode: 0, scope: 0, t: 0, lie: 0, yaw: 0 };
  const kn = { s: 0, dx: 0, dz: 0 };
  let duck = 0;   // the helmsman ducking under the boom as it comes across (0 to 1; drawing only)
  const sh = { on: false, x: 0, z: 0, yaw: 0 };   // boat.shove: an outside force for the next step (waterspouts.js)
  const F = { drive: 0, side: 0, luff: 0 }, G = { drive: 0, side: 0, luff: 0 }, bow = new THREE.Vector3();
  const tA = new THREE.Vector3(), tB = new THREE.Vector3(), tC = new THREE.Vector3();
  const roller = new THREE.Vector3(), ancAt = new THREE.Vector3(), stowQ = new THREE.Quaternion(), tiltQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.45, 0, 0.3));
  const GLASS_OFF = new THREE.Color(SHIP_C.glassOff), GLASS_ON = new THREE.Color(SHIP_C.glassOn);
  const spring = (x, v, target, w, z, dt) => v + ((target - x) * w * w - 2 * z * w * v) * dt;
  // The hull as the water sees it (HULL uniforms): her stations for the tier she is now, and the world-to-boat matrix.
  const maskData = new Float32Array(HULL_MASK_N * 4), maskZ = { z0: 0, z1: 1 }, hullInv = HULL.uHullInv.value, hb_ = new THREE.Vector3();
  let maskTier = -1, slamK = 0;
  const hullSt = (zb, k) => {   // station value k (0 half beam, 1 sheer, 2 keel, 3 power) at boat-frame z
    const u = clamp((zb - maskZ.z0) / (maskZ.z1 - maskZ.z0), 0, 1) * (HULL_MASK_N - 1), i = Math.min(Math.floor(u), HULL_MASK_N - 2), f = u - i;
    return maskData[i * 4 + k] + (maskData[i * 4 + 4 + k] - maskData[i * 4 + k]) * f;
  };
  const hullHalf = (zb, yb) => { const sh = hullSt(zb, 1), kl = hullSt(zb, 2); return hullSt(zb, 0) * Math.pow(clamp((yb - kl) / Math.max(sh - kl, 1e-3), 0, 1), hullSt(zb, 3)); };
  // Things that stand out of the water (a quay, a jetty, a sea stack: the ground there reads over WALL) meet her hull and not only her middle line:
  // she is pushed off, her bow falls off along the face and she slides clear (hullcontact.js, as with other boats). A shelving shore is not
  // this: there she grounds, below. Her sides are felt a point at a time until something is near.
  const GB = { over: 0, end: 0, x: 0, z: 0 }, GC = { v: 0, lee: 0, slide: 0, hard: false, lies: false, q: 0 };
  let WALL = 0.5; const WALL_U = [0.72, 0.4, 0.05, -0.35, -0.75], wallMe = { h: 0, x: 0, z: 0, z0: 0, z1: 1, cz: 0 }, wallM = { v: 0, lee: 0, yaw: 0 }, wallT = { pen: 0, nx: 0, nz: 0, px: 0, pz: 0 }, still = { x: 0, z: 0 };
  let wallTurn = 0, wallCd = 0; const wallOut = { x: 0, z: 0 };
  function wallPoint(x, z, dt, helm) {   // her point (x, z) is in it: the way out from the ground round about, and what it does to her
    let nx = 0, nz = 0;
    for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, s = Math.sin(a), c = Math.cos(a); for (const r of [0.6, 1.5]) if (!(groundAt(x + s * r, z + c * r) > WALL)) { nx += s; nz += c; } }
    let n = Math.hypot(nx, nz); if (n < 0.5) { nx = group.position.x - x; nz = group.position.z - z; n = Math.hypot(nx, nz) || 1; }
    wallT.pen = 0.6; wallT.nx = nx / n; wallT.nz = nz / n; wallT.px = x; wallT.pz = z;
    st.wallX = x; st.wallZ = z; st.wallNX = wallT.nx; st.wallNZ = wallT.nz;   // (where: damage.js says what it was)
    wallM.v = boat.speed; wallM.lee = st.lee; wallM.yaw = st.yawRate;
    const A = hullAnswer(wallMe, wallM, wallT, still, 0, dt, helm);
    boat.speed = wallM.v; st.lee = wallM.lee; st.yawRate = wallM.yaw;
    if (Math.abs(A.dx) > Math.abs(wallOut.x)) wallOut.x = A.dx; if (Math.abs(A.dz) > Math.abs(wallOut.z)) wallOut.z = A.dz;
    return A.closing;
  }
  st.wallNear = st.fend = 0;
  function metAt(e) { st.metEnd = e; st.metT = 90; st.metX = boat.position.x; st.metZ = boat.position.z; }   // what stopped her lies at this end of her (1 bow, -1 stern)
  const OUT = { x: 0, z: 0 }, castAt = (x, z, fx, fz) => { let s = 0; const tw = TU.twin || 0; for (const o of TU.probes) for (let sd = tw ? -1 : 0; sd <= 1; sd += 2) { const g = groundAt(x + fx * o + fz * sd * tw, z + fz * o - fx * sd * tw); s += Math.min(6, Math.max(0, g + TU.ground)); } return s; };
  /** The way that floats most of a hull held on the ground: a look twice a second along her keel, over her sides and between, near first, then farther. */
  function wayOut(x, z, fx, fz, dt) {
    if ((st.outT = (st.outT || 0) - dt) > 0) return OUT;
    st.outT = 0.5; const now = castAt(x, z, fx, fz); let best = now - 0.02, any = false;
    for (const d of [2, 6, 14, 30]) {
      for (let k = 0; k < 8; k++) { const c = Math.cos(k * Math.PI / 4), s = Math.sin(k * Math.PI / 4), dx = fx * c + fz * s, dz = fz * c - fx * s, v = castAt(x + dx * d, z + dz * d, fx, fz) + 0.01 * (k & 1 || k === 2 || k === 6 ? 1 : 0); if (v < best) { best = v; OUT.x = dx; OUT.z = dz; any = true; } }
      if (any) return OUT;
    }
    OUT.x = -fx * (st.metEnd || 1); OUT.z = -fz * (st.metEnd || 1); return OUT;
  }
  function meetWall(pos, fx, fz, lx, lz, dt, helm) {
    st.wallNear = Math.max(0, st.wallNear - dt); wallCd = Math.max(0, wallCd - dt); wallOut.x = wallOut.z = 0;
    wallMe.h = boat.heading; wallMe.x = pos.x; wallMe.z = pos.z; wallMe.z0 = maskZ.z0; wallMe.z1 = maskZ.z1; wallMe.cz = TU.cz || 0;
    let hard = 0, any = false; const near = st.wallNear > 0, z1 = Math.min(maskZ.z1, (TU.probes[0] ?? maskZ.z1) + 0.2);
    const at = (u, v) => { const x = pos.x + fx * u + lx * v, z = pos.z + fz * u + lz * v; if (groundAt(x, z) > WALL) { any = true; hard = Math.max(hard, wallPoint(x, z, dt, helm)); } };
    if (near || boat.speed >= 0) { const u = TU.probes[0] ?? maskZ.z1; if (TU.twin) { at(u, TU.twin); at(u, -TU.twin); } else at(u, 0); if (TU.spar) at(TU.spar, 0); }
    if (near || boat.speed < 0) { if (TU.twin) { at(maskZ.z0, TU.twin); at(maskZ.z0, -TU.twin); } else at(maskZ.z0, 0); }
    if (near) for (let i = 0; i < WALL_U.length; i++) { const u = WALL_U[i] * (WALL_U[i] > 0 ? z1 : -maskZ.z0), b = (TU.twin ? Math.max(TU.twin, hullSt(u, 0)) : hullSt(u, 0)) * 0.92; at(u, b); at(u, -b); }
    else { wallTurn = (wallTurn + 1) % (WALL_U.length * 2); const u = WALL_U[wallTurn >> 1] * (wallTurn >> 1 < 3 ? z1 : -maskZ.z0), b = (TU.twin ? Math.max(TU.twin, hullSt(u, 0)) : hullSt(u, 0)) * 0.92; at(u, wallTurn & 1 ? b : -b); }
    if (any) { st.wallNear = 2; st.fend = TOUCH.fend; if (hard > 0.3 && wallCd <= 0) { wallCd = 0.8; st.wallHit = hard; st.pitchV -= Math.min(0.8, hard * 0.3); st.heaveV += 0.4 * Math.min(1, hard); } }
    return any;
  }
  /**
   * The tide has left her: she takes the ground where she lies, leans over on her bilge (a small boat, a catamaran and one made fast sit up), and
   * comes up again as the water does. In: pos.y as the waves have her. st.sit: m she stands above her own waterline.
   */
  function takeGround(pos, fx, fz, lx, lz, dt, moored) {
    const P = TU.probes, tw = TU.twin || 0, b = TU.bw || 1; let top = -1e9, gb = -30, gs = -30;
    for (let i = 0; i < P.length; i++) { const o = P[i], g = Math.min(WALL, tw ? Math.max(groundAt(pos.x + fx * o + fz * tw, pos.z + fz * o - fx * tw), groundAt(pos.x + fx * o - fz * tw, pos.z + fz * o + fx * tw)) : groundAt(pos.x + fx * o, pos.z + fz * o)); if (i === 0) gb = g; gs = g; if (g > top) top = g; }
    const want = Math.max(0, top + TU.ground - TIDE_SEA.sink - pos.y), k0 = st.sit;
    if (want === 0 && k0 < 1e-4) { st.sit = st.sitP = st.list = 0; return; }
    st.sit += (want - k0) * (TIDE.jump ? 1 : Math.min(1, dt * (want > k0 ? 2.5 : 1.6)));   // (a night slept through, a save loaded: she lies there already)
    const k = sstep(0.02, 0.3, st.sit), len = Math.max(2, P[0] - P[P.length - 1]), side = st.listSide || (st.listSide = groundAt(pos.x + lx * b * 2, pos.z + lz * b * 2) < groundAt(pos.x - lx * b * 2, pos.z - lz * b * 2) ? 1 : -1);
    if (k0 < 0.01) st.listSide = 0;
    const lean = -side * (tw || TU.ama > 0 ? 0 : (moored ? 0.03 : TU.ground <= SMALL ? 0.07 : 0.24) * sstep(0.06, 0.6, st.sit));   // (toward the lower side: + is port up)
    st.sitP += (clamp(Math.atan2(gb - gs, len), -0.1, 0.1) * k - st.sitP) * Math.min(1, dt * 1.2); st.list += (lean - st.list) * Math.min(1, dt * 0.8);
    pos.y += st.sit; const calm = 1 - 0.95 * k; st.heave *= 1 - Math.min(1, dt * 3) * (1 - calm); st.pitch *= 1 - Math.min(1, dt * 3) * (1 - calm); st.roll *= 1 - Math.min(1, dt * 3) * (1 - calm);   // (no swell moves her there)
  }
  const insideHull = (p) => {   // world point inside her, below the deck (spray that would show through the hull)
    hb_.copy(p).applyMatrix4(hullInv);
    if (hb_.z < maskZ.z0 || hb_.z > maskZ.z1 || hb_.y > hullSt(hb_.z, 1) - 0.03) return false;
    return Math.abs(hb_.x) < hullHalf(hb_.z, hb_.y);
  };
  // A vessel over about 13 m throws her bow wave from further aft along her shoulders, higher, and more of it to leeward (createSpray update).
  const shipS = { k: 1, run: 1, lee: 1, crest: (back, V) => 0.05 + 0.7 * Math.min(0.018 * V * V, 0.32 * shipS.k) * Math.exp(-back / (3.3 * shipS.run)), half: (back) => hullHalf(TU.bow - 0.45 - back, 0.1),
    clear: (back, up, V) => { const z = TU.bow - 0.45 - back, a = hullHalf(z, 0.1); return Math.max(0, hullHalf(z, 1.9) - a) / 1.8 * up + Math.max(0, hullHalf(z - 2, 0.6) - hullHalf(z, 0.6)) / 2 * 0.6 * Math.abs(V); } };   // (how fast out a drop must go to follow the flare of her bow and stay clear of it as she comes on)
  const shipSpray = (lee) => { const L = maskZ.z1 - maskZ.z0; shipS.k = Math.sqrt(L / 7); shipS.run = 0.075 * L; shipS.lee = lee; return shipS; };
  // A strong wind tears spume off the breaking edge of her bow wave and of the wake's two arms astern, and carries it
  // off downwind (look only; none of that below a fresh breeze). Driven hard, past her hull speed, the same edges smoke
  // a little in any wind: a thin mist over the bow wave and the churn.
  let tearDebt = 0, tearSeed = 4711;
  const tearRnd = () => { tearSeed = (tearSeed * 1664525 + 1013904223) >>> 0; return tearSeed / 4294967296; };
  function tearSpray(dt, t, fx, fz, lx, lz, sp, rough) {
    const k = spray.windy * sstep(1.2, 3.6, sp), fast = sstep(3.3, 5.6, sp);
    if (k <= 0 && fast <= 0) { tearDebt = 0; return; }
    tearDebt = Math.min(tearDebt + ((26 + 60 * k) * k * (1 + 0.4 * Math.min(2, rough)) + 9 * fast) * dt, 30);
    const pos = group.position, K = HULL.uHullM.value.z, L = maskZ.z1 - maskZ.z0, V = boat.speed;
    while (tearDebt >= 1) {
      tearDebt -= 1;
      const side = tearRnd() < 0.5 ? -1 : 1;
      let zb, xb;
      if (tearRnd() < 0.55) {   // the bow wave's ridge, peeling off the stem (the shader's ridge: 0.42 m out per metre aft)
        const along = (0.3 + tearRnd() * tearRnd() * 0.75) * (0.5 * L + 1);
        zb = maskZ.z1 - along; xb = side * (hullHalf(Math.max(zb, maskZ.z0), 0.1) + along * 0.42 + (tearRnd() - 0.5) * 0.3 * K);
      } else { tearRnd(); tearRnd(); continue; }   // (none off the wake astern: from behind they read as bobbing dots)
      const x = pos.x + lx * xb + fx * zb, z = pos.z + lz * xb + fz * zb;
      spray.tear(x, ocean.heightAt(x, z, t) + 0.12, z, fx * V * 0.25 + lx * side * 0.5, fz * V * 0.25 + lz * side * 0.5, 0.8 + 0.35 * k + 0.15 * Math.min(2, rough), k > 0 ? 0.7 : 1);
    }
  }
  function syncHull() {
    const tier = model.geom ? model.geom.tier | 0 : 0;
    if (tier !== maskTier) {
      maskTier = tier; Object.assign(maskZ, hullMaskProfile(tier, maskData));
      for (let i = 0; i < HULL_MASK_N; i++) HULL.uHull.value[i].fromArray(maskData, i * 4);
      HULL.uHullZ.value.x = maskZ.z0; HULL.uHullZ.value.y = maskZ.z1; HULL.uHullM.value.z = Math.sqrt((maskZ.z1 - maskZ.z0) / 7);
    }
    group.updateMatrix(); hullInv.copy(group.matrix).invert();
    HULL.uHullZ.value.z = group.visible && !TU.twin ? 1 : 0;
    if (TU.twin || twins) syncTwins();
  }
  // A boat with two hulls (tune.twin: each hull's centre line off hers, m; tune.twinProfile: one hull's stations, as
  // ocean.hulls takes them): the sea is cut round each hull, not round her envelope, and each makes its own waves and wake.
  let twins = null, twinSide = 1;
  function syncTwins() {
    if (!twins) twins = [1, -1].map((sx) => { const o = new THREE.Object3D(); group.add(o); const h = ocean.hulls.add({ object: o, profile: TU.twinProfile, wake: true }); h.noBow = true; return { o, sx, h }; });   // (noBow: createSpray throws her bows' drops, spray.js only the wakes)
    for (const w of twins) { w.o.position.x = w.sx * TU.twin; w.h.on = TU.twin > 0 && group.visible; if (TU.twin) w.h.profile = TU.twinProfile; w.h.speed = boat.speed; w.h.heel = -st.roll; w.h.slam = slamK; }
    ocean.hulls.sync();
  }
  // Seaway, step 1: heave, pitch and roll from the surface fitted under her own waterline (createSeaway), blended in from
  // the fair-weather five-probe ride by k (0..1]. The springs follow the moving target (RIDE.lead) instead of lagging it.
  // A long hull (TU.fit, heel.js) rides the fitted surface in every sea; each boat answers it at her own pace (TU.heaveK, pitchK, rollK,
  // calmK, leadK). st.heave is the height of her middle (TU.cz ahead of her origin; the sloop's is her origin).
  const PR = { h: 0, p: 0, r: 0 };   // the five-point ride: height, pitch, roll
  function rideSeaway(k, swellK, squat, lean, fx, fz, lx, lz, t, dt, up) {
    const pos = group.position, cz = TU.cz;
    seaway.shape(model.geom ? model.geom.tier | 0 : 0);
    seaway.fit(pos.x, pos.z, fx, fz, lx, lz, t, group, swellK <= 0);
    const lead = RIDE.lead * k * TU.leadK, ama = TU.ama > 0;
    const hT = lerp(PR.h, seaway.heave + cz * seaway.slope, k) + up;
    const pT = lerp(PR.p, seaway.pitch, k) * TU.wavePitch + squat;
    const rT = lerp(PR.r, ama ? PR.r / 1.3 : seaway.roll, k) * waveRollOf(seaOf(), TU) + lean;
    const wh = lerp(5.0, RIDE.heaveW, k) * TU.heaveK, wp = lerp(4.5, RIDE.pitchW, k) * TU.pitchK, wr = lerp(4.0, RIDE.rollW, k) * TU.rollK;
    st.heaveV += ((hT - st.heave) * wh * wh - 2 * (lerp(0.55, RIDE.heaveZ, k) + TU.calmK) * wh * (st.heaveV - lead * (seaway.heaveV + cz * seaway.slopeV))) * dt;
    st.pitchV += ((pT - st.pitch) * wp * wp - 2 * (lerp(0.5, RIDE.pitchZ, k) + TU.calmK) * wp * (st.pitchV - lead * seaway.pitchV)) * dt;
    st.rollV += ((rT - st.roll) * wr * wr - 2 * (lerp(0.5, RIDE.rollZ, k) + TU.calmK) * wr * (st.rollV - (ama ? 0 : lead * seaway.rollV))) * dt;
  }
  // Seaway, step 2: what the waves do to her way (m/s^2 along her heading), from the surface fitted in the last step.
  // k: 0..1 how far into a seaway. v: her speed. over: how far past hull speed she is (m/s).
  function seaPush(k, v, over, dt) {
    const b = seaway.slope, rise = seaway.heaveV, fwd = v > 0 ? 1 : 0;
    const mid = 0.5 * (seaway.z0 + seaway.z1);
    // surfing: a face that slopes away ahead and carries her
    const carried = sstep(SURF.s0, SURF.s1, -b) * sstep(SURF.r0, SURF.r1, rise + mid * seaway.slopeV) * sstep(SURF.min * 0.6, SURF.min, v);
    st.surf += (carried - st.surf) * Math.min(1, dt * SURF.rate);
    let a = -SURF.g * b / Math.sqrt(1 + b * b);                                           // gravity along the slope
    if (b > 0) a *= SURF.up * (v < SURF.min ? clamp(v / SURF.min, 0, 1) : 1);                            // with no way on she is not washed astern: she lifts over it
    a += st.surf * Math.min(SURF.plane * TU.acc * TU.surfK, SURF.planeMax) * DRAG_WALL * over * over * v * TU.acc * fwd;   // carried on a face, the wall eases
    // a head sea: the bow is forced up by a face that rises ahead of her
    const bowRise = rise + (seaway.z1 - 0.1 * seaway.len) * seaway.slopeV, hit = Math.max(0, bowRise - HEAD.r0);
    const punch = fwd * sstep(HEAD.s0, HEAD.s1, b) * Math.min(HEAD.max, HEAD.k * hit);
    st.punch += (punch - st.punch) * Math.min(1, dt * HEAD.rate);                                  // the check builds over a moment: no jolt
    a -= st.punch * clamp((v - 1) / 2, 0, 1) * Math.pow(TU.acc, 0.3) * TU.punch;                             // a heavy hull carries her way through it better
    // bows that dig (TU.dig: the catamaran, the outrigger): running fast she catches the back of the next sea, her bows go in and it holds
    // her; they come up again as she slows
    if (TU.dig > 0) {
      const zb = seaway.z1 - 0.12 * seaway.len, under = seaway.heave + b * zb - (st.heave - TU.cz * st.pitch + st.pitch * zb), dig = fwd * sstep(0.02, 0.17, under) * sstep(3.8, 6.5, v);
      st.dig += (dig - st.dig) * Math.min(1, dt * 3); a -= st.dig * TU.dig * 1.6;
    }
    // her own weight and the water she carries with her (added mass) take the edge off each wave: the push builds over a
    // moment, so a short steep sea is a surge and a check, not a jolt (SURF.lag, 1/s)
    st.seaA += (a * k - st.seaA) * Math.min(1, dt * SURF.lag);
    return st.seaA;
  }
  // Seaway, step 3: the cat's-paw she is in (ocean.gustAt, the field the water draws), as the relative extra wind on her
  // sails, into st.gust. A paw takes a moment to cover her whole rig: the longer the hull, the slower she feels it
  // (GUST_LAG s per metre). Exactly 0 while no paw is over her, so a day without gusts sails exactly as before.
  function feelGust(x, z, t, dt) {
    const g = ocean.gustAt ? ocean.gustAt(x, z, t) : 0;
    if (g === 0 && st.gust < 1e-5) return (st.gust = st.gustT = 0);
    seaway.shape(model.geom ? model.geom.tier | 0 : 0);
    const e = Math.min(1, dt / (GUST_LAG * seaway.len)); st.gust += (g - st.gust) * e;
    st.gustT += ((g > 0 && ocean.gusts ? ocean.gusts.turn : 0) - st.gustT) * e;   // (gusts.js: a paw fans out, so it lifts her or heads her as she sails through)
    return st.gust;
  }
  const bowX = () => group.position.x + Math.sin(boat.heading) * ROLLER.z, bowZ = () => group.position.z + Math.cos(boat.heading) * ROLLER.z;

  function letGo(quiet = false) {   // start the anchor down from the bow roller
    const x = bowX(), z = bowZ();
    anc.depth = clamp(-groundAt(x, z), 1.5, ANCHOR_DEPTH + 5);
    anc.bed = TIDE.y - anc.depth;   // (the bottom does not move with the tide)
    anc.x = x; anc.z = z; anc.y = group.position.y + ROLLER.y - 0.5; anc.lie = 0; anc.t = 0; anc.yaw = boat.heading;
    anc.rode = clamp(anc.depth * 1.5 + 7, 9, 75);
    anc.scope = Math.sqrt(Math.max(1, anc.rode * anc.rode - (anc.depth + 1) * (anc.depth + 1)));
    anc.state = 'dropping';
    if (!quiet) { sound.splash(0.4); sound.rattle(anc.depth / (ANCHOR_DROP * TU.anchorK) + 0.5, 24, 0.5); }
  }
  function weigh() {
    if (anc.state === 'dropping') anc.scope = 0.4;
    anc.state = 'raising'; anc.t = 0;
    sound.rattle(anc.scope / (ANCHOR_HAUL * TU.anchorK) + anc.depth / (4 * TU.anchorK), 9, 0.42);
  }

  const pennantEmissive = model.pennant.material.emissive.clone(), ensignEmissive = model.ensign.material.emissive.clone(), burgeeEmissive = model.burgee.material.emissive.clone();
  // Per-tier handling (shipyard.js). These are the sloop's own numbers: with them every line below computes exactly what it
  // did before the hook existed (x * 1 and x + 0 are exact), which tests/ship/trace.mjs checks. A larger hull or an upgrade
  // changes the values, never the code.
  const TU = { hull: 1, acc: 1, turn: 1, turnLag: 1, flow: 2.6, heel: 1, lee: 1, knock: 1, gale: 0, point: 0, sheetRate: 1, sea: 1, ground: 0.8, anchorK: 1, reefArea: null, reefRate: 1, twin: 0, punch: 1,
    cz: 0, b0: 3.0, b1: 2.8, bl: 5.8, bw: 1.0, bwid: 2.0, bow: 3.6, probes: [3.5, 0, -3.1], ...heelTune('sloop') };
  const boat = {
    syncHull,   // (for whoever moves her after update() in the same frame: shipyard.js)
    group, position: group.position, heading: 0, speed: 0,
    towLoad: 0,                                    // what she has in tow (wrecks.js): drag it adds, 1/s; 0 = nothing
    driveMult: 1,                                  // multiplies the sails' driving force (sails upgrade); 1 = stock
    tune: TU,                                      // handling numbers of the hull she is now (shipyard.js sets them per tier)
    sailPlan: null,                                // shipyard.js: (F, aws, awa, boomAngle, power, sailForces, st) adds the other sails of a larger rig to F
    lantern: { anchor: model.lantern, glass: model.lanternMat },   // stern lantern: world position + glass material (sky.js)
    // crewed: false = nobody at the helm. The sails come down, input is ignored and she drifts to a stop
    // (update's input.crewed === false does the same for one call). autoTrim: true = the sheet trims itself
    // whenever W/S are not held.
    crewed: true, autoTrim: false,
    // puppet (crew.js, co-op guests): null, or { x, z, h, spd, sheet, hoist, yawRate, reef?, anchor?, kick?, awa?, aws? }. While set,
    // the host sails her: update() takes position, heading, speed and sheet from it instead of sailing, and still draws rig, heel,
    // swell and wake. reef (0..3) and anchor (0 | 1) are the host's reef and anchor, when the snapshot carries them; awa/aws
    // (finite) the host's apparent wind, so the booms and sails swing exactly as the host's (NaN: worked out here).
    puppet: null,
    get yawRate() { return st.yawRate; },         // rad/s, for the host's snapshot of the boat
    get duck() { return duck; },                  // 0..1: the helmsman ducks while the boom comes across (player.js passes it to his seated pose)
    get sheet() { return st.sheet; }, set sheet(v) { st.sheet = clamp(+v || 0, SHEET_MIN, SHEET_MAX); },   // boom limit, rad
    get heel() { return st.heel; },     // the lean the wind draws on her (rad): heel.js makes it from the pressure
    get press() { return st.press; },   // the wind's pressure on her rig as an angle (rad): what the broach rule, the reef hint and the sound read
    get luffing() { return st.luff; },            // 0..1, how hard the sails are flapping
    get trimQuality() { return st.quality; },     // 0..1, drive now / drive at the best sheet for this wind angle
    get idealSheet() { return st.ideal; },        // boom angle (rad) that gives the most drive right now
    get trimHint() { return st.trimHint; },       // +1 haul in (W), -1 ease out (S), 0 fine or nothing to trim
    get pointOfSail() { return st.point; },       // 'In irons' | 'Close hauled' | 'Beam reach' | 'Broad reach' | 'Running'
    get sailHint() { return st.hint; },           // short sentence for the HUD, '' when all is well
    get twa() { return st.twa; }, get awa() { return st.awa; }, get aws() { return st.aws; },   // rad off the bow (+ port), m/s
    get boomAngle() { return st.boom; }, get hoist() { return st.hoist; },                     // rad (+ = boom to starboard), 0..1

    // ── Anchor ── setAnchor(true) lets go, setAnchor(false) weighs; both return { ok, text } with a sentence for the player.
    get anchored() { return anc.state === 'dropping' || anc.state === 'set'; },   // the anchor is down, or on its way down
    get anchorState() { return anc.state; },      // 'up' | 'dropping' | 'set' | 'raising'
    get anchorPoint() { return anc; },            // { x, z, depth, rode, scope } of the anchor on the bottom (read only)
    setAnchor(on) {
      if (on) {
        if (anc.state === 'dropping' || anc.state === 'set') return { ok: true, text: '' };
        const depth = -groundAt(bowX(), bowZ());
        if (depth > ANCHOR_DEPTH) return { ok: false, text: `Too deep to anchor here. The chain reaches ${ANCHOR_DEPTH} m and the bottom is at ${Math.round(depth)} m.` };
        if (Math.abs(boat.speed) > ANCHOR_SPEED) return { ok: false, text: 'Too fast to anchor. Slow down first.' };
        letGo();
        return { ok: true, text: `Anchor down in ${Math.max(1, Math.round(anc.depth))} m of water.` };
      }
      if (anc.state === 'up' || anc.state === 'raising') return { ok: true, text: '' };
      weigh();
      return { ok: true, text: 'Weighing anchor.' };
    },
    toggleAnchor() { return boat.setAnchor(anc.state === 'up' || anc.state === 'raising'); },
    // ── Reefing ── 0 = full sail, 1..3 = reefs tied in: less sail, less power, less heel.
    get reef() { return st.reef; }, set reef(v) { st.reef = clamp(Math.round(+v || 0), 0, 3); },
    cycleReef() { st.reef = (st.reef + 1) % 4; return { ok: true, text: REEF_TEXT[st.reef] }; },
    // ── Saved games ── restoreRig({ reef, anchor }) puts the reef and the anchor back as they were saved, already done:
    // the reef tied in, and (anchor 1) the anchor on the bottom under the bow with the sails furled, without the drop sounds;
    // anchor 0 stows it at once.
    // Values that are missing or out of range are ignored. Returns { reef, anchored }.
    restoreRig({ reef, anchor } = {}) {
      if (Number.isFinite(reef) && reef >= 0 && reef <= 3) {
        st.reef = Math.round(reef); st.reefA = (TU.reefArea || REEF_AREA)[st.reef]; st.reefF = REEF_LUFF[st.reef]; st.jibK = JIB_ROLL[st.reef];
      }
      if (anchor === 1 && anc.state === 'up' && -groundAt(bowX(), bowZ()) <= ANCHOR_DEPTH) {
        letGo(true); anc.y = anc.bed + 0.1; anc.state = 'set'; anc.lie = 1; st.hoist = 0;
      }
      else if (anchor === 0 && anc.state !== 'up') { anc.state = 'up'; anc.lie = 0; anc.scope = 0; }   // stowed at once (a new game)
      return { reef: st.reef, anchored: boat.anchored };
    },
    // Short state for the HUD: '' | 'At anchor' | 'Anchor coming up' | 'Reef 2 of 3' ...
    get status() {
      return anc.state === 'raising' ? 'Weighing anchor' : anc.state !== 'up' ? 'At anchor' : st.reef ? `Reef ${st.reef} of 3` : '';
    },
    // ── Heavy weather ── knock(dx, dz, strength): a breaking wave travelling along (dx, dz) hits her. strength 0..1.5
    // (1 = a wave that lays her on her beam ends under full sail). She heels away from it, slews, loses way and takes
    // spray over the deck; she always comes back up.
    knock(dx, dz, strength = 1) {
      const n = Math.hypot(dx, dz), k = clamp(+strength || 0, 0, 1.5);
      if (!(n > 1e-6) || k <= 0) return;
      kn.dx = dx / n; kn.dz = dz / n; kn.s = Math.max(kn.s, k);
    },
    // shove(vx, vz, yaw): something outside carries her (vx, vz) m/s over the ground and turns her yaw rad/s, for the next
    // step only (a waterspout's whirl). She still stops at land; a guest's copy of the host's boat and a moored boat ignore it.
    shove(vx, vz, yaw = 0) { sh.x = +vx || 0; sh.z = +vz || 0; sh.yaw = +yaw || 0; sh.on = true; },
    get broaching() { return st.broach > 0.5; },
    get kick() { return st.kick; },               // the lean a knockdown has left her with, rad (crew.js sends it to guests)
    get wetness() { return st.wet; },             // 0..1: how much water is coming over the deck (fades in a few seconds)
    get gale() { return st.gale; },               // 0..1: how far into heavy weather the wind is
    get surfing() { return st.surf; },            // 0..1: carried down the face of a following sea
    get planing() { return st.plane; },           // 0..1: a light hull up and going in a puff
    get gust() { return st.gust; },               // the cat's-paw she is in: relative extra wind on her sails (0 = none)
    // ── Camera ── fade the rig when it hides the player from the camera. cam, target: world points; on: false at the helm.
    viewFade(cam, target, on, dt) {
      let want = 1;
      if (cam) {   // levels of detail (each switch has a few metres of hysteresis so it does not flicker):
        //   near, inside about 60 m: everything; telltales, sheets and flags cast shadows.
        //   helm, out to about 250 m (the default helm camera is 80 to 190 m off, by the boat's size): the small gear,
        //     sheets, running rigging and the burgee still show, the ropes drawn at least a fraction of a pixel thick;
        //     no telltales, and the ropes and flags cast no shadows.
        //   far, beyond: the hull, the rig and the sails only.
        const d2 = cam.distanceToSquared(group.position), far = st.far ? d2 > HELM_LOD_IN * HELM_LOD_IN : d2 > HELM_LOD_OUT * HELM_LOD_OUT;
        const fine = st.fine ? d2 < 64 * 64 : d2 < 56 * 56;
        if (far !== st.far) { st.far = far; model.detail.visible = model.burgee.visible = model.ropes.mesh.visible = !far; }
        st.fine = fine; st.ropeMin = Math.sqrt(d2) * ROPE_MIN_K;
        model.ropes.mesh.castShadow = model.pennant.castShadow = model.ensign.castShadow = fine;
        if (model.bundles) model.bundles.mesh.castShadow = fine;
      }
      if (on && cam && target) {
        const c = Math.cos(boat.heading), s = Math.sin(boat.heading), p = group.position;
        const tx = (target.x - p.x) * c - (target.z - p.z) * s, tz = (target.x - p.x) * s + (target.z - p.z) * c, ty = target.y - p.y;
        if (tx * tx + tz * tz < 18 * 18) {
          const cx = (cam.x - p.x) * c - (cam.z - p.z) * s, cz = (cam.x - p.x) * s + (cam.z - p.z) * c, cy = cam.y - p.y;
          if (crosses(cx, cy, cz, tx, ty, tz, 0, MAST_Z - 0.45, 0, MAST_Z + 0.45, MAST_TOP + 0.5, MAST_TOP + 0.5)       // the mast
            || crosses(cx, cy, cz, tx, ty, tz, 0.45, MAST_Z, -0.45, MAST_Z, MAST_TOP + 0.5, MAST_TOP + 0.5)) want = GHOST;
        }
        // the sails, cloth by cloth: tried eight times a second, and held a little so that a luffing edge does not make it flicker
        if (want === 1 && tz > -18 && tz < ((model.geom && model.geom.bow) || BOW_Z) + 6 && tx * tx < 144) { if ((st.clothT = (st.clothT || 0) - (dt || 0.016)) <= 0) { st.clothT = 0.125; if (clothBetween(model, cam, target)) st.clothOn = 4; else if (st.clothOn) st.clothOn--; } if (st.clothOn) want = GHOST; }
      }
      st.fade += (want - st.fade) * Math.min(1, (dt || 0.016) * 7);
      if (Math.abs(st.fade - st.fadeSet) > 0.004 || (want === 1 && st.fade > 0.996 && st.fadeSet !== 1)) {
        st.fadeSet = st.fade > 0.996 ? 1 : st.fade;
        for (let i = 0; i < model.fadeMats.length; i++) model.fadeMats[i].opacity = st.fadeSet;
        rigFade.set(st.fadeSet);   // what hangs on her masts goes with them (rigfade.js)
        // Faded, they are drawn after the sea and its wakes (renderOrder 1 to 2): drawn before it, as they are while solid, they hid the
        // sea behind them, and the sea bed showed through the sail.
        const over = st.fadeSet !== 1;
        if (over !== !!st.fadeOver) { st.fadeOver = over; const F = new Set(model.fadeMats); group.traverse((o) => { if (o.isMesh && F.has(o.material)) { if (over) { o.userData.solidOrder = o.renderOrder; o.renderOrder = Math.max(2.5, o.renderOrder); } else o.renderOrder = o.userData.solidOrder || 0; } }); }
      } else if (st.fadeOver && rigFade.hold()) rigFade.mesh.renderOrder = 2.5;
    },
    get rigFade() { return st.fadeSet; },
    // Triangles of the boat's own meshes with the anchor stowed (the helm sailor is character.js's): far = beyond about
    // 250 m, where the small gear is hidden; near = everything (the helm level is near less the telltales).
    triangles: { far: model.triangles.far + gear.triangles, near: model.triangles.near + gear.triangles },
    get detailShown() { return !st.far; },
    // ── The moving origin (origin.js, Phase 11) ── shift(dx, dz): the origin moved by (dx, dz), so everything she keeps at a
    // place moves by (-dx, -dz): her position, the anchor on the bottom, her wakes and her spray. Heading, speed, the seaway
    // and the springs are relative and stay as they are, so she sails on as if nothing happened (tests/region/origin-trace.mjs).
    // createBoat registers it with origin.onShift; boat.offShift() unregisters her.
    shift(dx, dz) {
      group.position.x -= dx; group.position.z -= dz;
      anc.x -= dx; anc.z -= dz;
      wake.shift(dx, dz); longWake.shift(dx, dz); spray.shift(dx, dz);
      group.updateMatrix(); hullInv.copy(group.matrix).invert();   // (the water's hull mask, before the next update redoes it)
    },
    offShift: null,
    debug: { st, anc, roller: () => roller, model, gear, sound, wake, spray, mainClear, seaway },
    update(dtIn, t, input) {
      const dt = clamp(dtIn || 0, 0, 0.05), pos = group.position;
      WALL = 0.5 - Math.min(0, TIDE.y);   // (what is wall at the mean tide is wall at any; a beach the tide has left is not)
      const crewed = boat.crewed && input?.crewed !== false;
      const rudder = crewed ? clamp(input?.rudder || 0, -1, 1) : 0, trim = crewed ? clamp(input?.trim || 0, -1, 1) : 0;
      const pup = boat.puppet;
      if (pup) {   // the host's reef and anchor, when its snapshot carries them
        if (pup.reef >= 0) st.reef = clamp(pup.reef | 0, 0, 3);
        if (Number.isFinite(pup.kick)) st.kick = clamp(pup.kick, -1.05, 1.05);
        if (pup.anchor === 1 && (anc.state === 'up' || anc.state === 'raising')) letGo();
        else if (pup.anchor === 0 && (anc.state === 'dropping' || anc.state === 'set')) weigh();
      }
      const riding = anc.state !== 'up';            // the anchor is down or on its way: sails stay furled
      const rowOut = !pup && !!(boat.oars && boat.oars.out);   // rowing.js: oars out, sails furled, the sheet left as it was
      const moored = !pup && !!(boat.moor && boat.moor.on);    // docking.js: made fast alongside, sails furled; its lines and fenders move her
      st.hoist = clamp(st.hoist + (crewed && !riding && !rowOut && !moored ? dt : -dt) / HOIST_TIME, 0, 1);
      if (pup) { boat.heading = pup.h; boat.speed = pup.spd; st.yawRate = pup.yawRate || 0; if (pup.hoist >= 0) st.hoist = clamp(pup.hoist, 0, 1); }
      const hoist = st.hoist * st.hoist * (3 - 2 * st.hoist);
      const wind = windOf(t);
      // Over a shoal the swell stands up, shorter and steeper, and on a bar it breaks: there she is in a seaway whatever the weather. She
      // rides the real surface, and it checks her, lifts her and carries her. (Nothing of it behind land, and exactly 0 in open water.)
      let shore = 0;
      if (ocean.force && !moored) {
        const dp = ocean.force.depthAt(pos.x, pos.z);
        if (FORCE.shoal > 0 && dp < FORCE.shoalDepth[1]) { shore = FORCE.shoal * (1 - sstep(FORCE.shoalDepth[0], FORCE.shoalDepth[1], dp)) * sstep(0.35, 0.9, ocean.force.shelterAt(pos.x, pos.z)); surfIn.r = 0; ocean.force.surfAt(pos.x, pos.z, t, surfIn); shore = Math.max(shore, sstep(0.08, 0.45, surfIn.r)); }
      }
      const swRide = Math.max(seaway.gate(seaOf()), shore), sw = pup || riding || rowOut ? 0 : swRide;   // 0 in a fair-weather sea
      const fx = Math.sin(boat.heading), fz = Math.cos(boat.heading), lx = fz, lz = -fx;   // forward, port

      // Apparent wind = true wind minus boat velocity; (px, pz) is where it comes from, in the boat frame.
      const wsp = feelGust(pos.x, pos.z, t, dt) > 0 ? wind.speed * (1 + st.gust) : wind.speed;   // seaway: a cat's-paw over her
      const wdir = wind.dir + st.gustT, wx = Math.sin(wdir) * wsp, wz = Math.cos(wdir) * wsp;
      const ax = wx - (fx * boat.speed + lx * st.lee), az = wz - (fz * boat.speed + lz * st.lee);
      let aws = Math.hypot(ax, az), awa = Math.atan2(-(ax * lx + az * lz), -(ax * fx + az * fz));   // + = from port
      const pupWind = !!pup && Number.isFinite(pup.awa) && Number.isFinite(pup.aws);   // co-op guest: the host's apparent wind, so every sail sets as the host's
      if (pupWind) { awa = pup.awa; aws = pup.aws; }
      const twa = wrapPi(wdir + Math.PI - boat.heading);                                        // true wind angle
      const windward = awa >= 0 ? 1 : -1;

      // Sheet: W hauls in, S eases. The boom goes as far to leeward as the sheet and the wind allow.
      if (st.sheet < 0) st.sheet = clamp((Math.abs(twa) - 0.75) * 0.62, 0.18, 1.35);   // start with a sensible trim
      if (!rowOut) st.sheet = clamp(st.sheet - trim * SHEET_RATE * TU.sheetRate * dt, SHEET_MIN, SHEET_MAX);
      const power = sstep(NO_GO_IN - TU.point, NO_GO_OUT - TU.point, Math.abs(twa)), reach = Math.min(SHEET_MAX, Math.abs(awa));

      // Best sheet for this apparent wind (a short scan of the same force model): trim quality and hints.
      let best = -1e9, ideal = st.sheet;
      for (let k = 0; k <= TRIM_SCAN; k++) {
        const b = lerp(SHEET_MIN, Math.max(SHEET_MIN, reach), k / TRIM_SCAN);
        if (sailForces(aws, awa, b, power, G).drive > best + 1e-5) { best = G.drive; ideal = b; }
      }
      st.ideal += (ideal - st.ideal) * Math.min(1, dt * 6);
      if (boat.autoTrim && crewed && trim === 0 && !rowOut) st.sheet += clamp(st.ideal - st.sheet, -0.5 * SHEET_RATE * dt, 0.5 * SHEET_RATE * dt);
      if (pup) st.sheet = clamp(+pup.sheet || SHEET_MIN, SHEET_MIN, SHEET_MAX);
      const boomAngle = Math.min(st.sheet, Math.abs(awa));
      sailForces(aws, awa, boomAngle, power * hoist, F);
      if (boat.sailPlan) boat.sailPlan(F, aws, awa, boomAngle, power * hoist, sailForces, st);
      // Reefs: tying them in or shaking them out takes a few seconds. Full sail is a factor of exactly 1.
      st.reefA = moveTo(st.reefA, (TU.reefArea || REEF_AREA)[st.reef], dt * 0.22 * TU.reefRate);   // (TU.reefArea, reefRate: the junk's battened sails reef in one pull and lose little, junk.js; null and 1 on every other boat)
      st.reefF = moveTo(st.reefF, REEF_LUFF[st.reef], dt * 0.16 * TU.reefRate);
      st.jibK = moveTo(st.jibK, JIB_ROLL[st.reef], dt * 0.4);
      const sideF = F.side * st.reefA;                                        // sideways push of the sail that is set
      st.gale = sstep(GALE_IN + TU.gale, GALE_FULL + TU.gale, wsp);                        // 0 in fair weather
      let drive = F.drive * st.reefA * (Number.isFinite(boat.driveMult) ? boat.driveMult : 1);
      if (st.broach > 0) drive *= 1 - 0.7 * st.broach;                        // on her ear the sails spill
      const irons = power < 0.3, sailing = hoist > 0.99;
      const quality = !sailing || irons || best < 0.02 ? (sailing && !irons ? 1 : 0) : clamp(F.drive / best, 0, 1);
      st.quality += (quality - st.quality) * Math.min(1, dt * 4);
      st.twa = twa; st.awa = awa; st.aws = aws;
      const A = Math.abs(twa);
      // Labels switch with a little hysteresis so they do not flicker on a boundary.
      for (let k = 0, lo = 0; k < POINTS_OF_SAIL.length; lo = POINTS_OF_SAIL[k++][0]) {
        const own = POINTS_OF_SAIL[k][1] === st.point ? 0.04 : 0;
        if (A < POINTS_OF_SAIL[k][0] + own && A >= lo - own) { st.point = POINTS_OF_SAIL[k][1]; break; }
      }
      const off = st.sheet - st.ideal;
      st.trimHint = !sailing || irons || st.quality > 0.85 || Math.abs(off) < 0.1 ? 0 : off > 0 ? 1 : -1;
      st.hint = riding || !sailing ? '' : st.broach > 0.5 ? (st.reef < 3 ? 'Broaching: reef the sails (R)' : 'Broaching: ease the sail and bear away')
        : st.gale > 0 && Math.abs(st.press) > 0.58 && st.reef < 3 ? 'Overpowered: reef the sails (R)'
        : irons ? 'Turn away from the wind'
        : F.luff > 0.4 ? 'Sail is luffing: haul in or bear away'
        : st.trimHint > 0 ? 'Haul in the sail' : st.trimHint < 0 ? 'Ease the sail out' : '';

      const v = boat.speed;
      let drag = 0;
      if (moored) boat.moor.step(dt, t, st, boat, TU, wx, wz, wsp);   // docking.js: lines and fenders in place of sails, oars or anchor
      else if (riding && !pup) {
        // At anchor: the wind pushes her back until the rode comes taut, the rode holds her bow, and she swings head to wind.
        const wk = 0.022 * Math.min(wsp, 10);   // windage on hull and bare rig
        let au = wk * (wx * fx + wz * fz), al = wk * (wx * lx + wz * lz), yawAcc = 0;
        const rx = anc.x - (pos.x + fx * ROLLER.z), rz = anc.z - (pos.z + fz * ROLLER.z), rd = Math.hypot(rx, rz);
        // The chain's weight takes the load first: it lifts off the bottom link by link, so the pull grows softly and never snatches (`soft` m each side of taut).
        const soft = anc.state === 'set' ? 0.14 * anc.scope : 0, over = rd - anc.scope + soft;
        if (anc.state !== 'dropping' && over > 0) {
          const T = Math.min(anc.state === 'raising' ? RAISE_PULL : 7, 2.2 * (over < 2 * soft ? over * over / (4 * soft) : over - soft)) / rd, tl = T * (rx * lx + rz * lz);
          au += T * (rx * fx + rz * fz); al += tl; yawAcc = tl * 0.9;
        }
        if (ocean.force) { ocean.force.currentAt(pos.x, pos.z, t, seaCur); au += 0.5 * (seaCur.x * fx + seaCur.z * fz); al += 0.7 * (seaCur.x * lx + seaCur.z * lz); }   // the stream and the wash of the surf pull at her; her cable holds (0 in open water)
        boat.speed = (boat.speed + au * dt) * Math.exp(-(riding && anc.state === 'dropping' ? 0.6 * TU.wayK : Math.min(1, 0.35 + 0.73 * TU.wayK)) * dt);
        st.lee = (st.lee + al * dt) * Math.exp(-1.6 * dt);
        st.yawRate = (st.yawRate + yawAcc * dt) * Math.exp(-1.4 * dt);
        boat.heading += st.yawRate * dt;
      } else if (rowOut) {
        boat.oars.step(dt, crewed ? input : null, st, boat, TU);   // rowing.js: W/S row, A/D turn
      } else {
        // Forward motion: drive against hull drag (plus the cost of turning hard).
        // A puff with the wind free lifts a light hull onto her own bow wave and she goes (TU.plane, heel.js): only in a cat's-paw, so it comes to
        // whoever sails for the dark water, and it leaves her a little after the paw has.
        if (TU.plane > 0) {
          const want = st.gust > 0 && v > 0 ? sstep(0.03, 0.14, st.gust) * sstep(5.5, 8, wsp) * sstep(1, 1.4, Math.abs(twa)) * sstep(0.65, 0.9, v / (HULL_SPEED * TU.hull)) * hoist * st.reefA : 0;
          st.plane += (want - st.plane) * Math.min(1, dt * (want > st.plane ? 1.8 : 0.4)); if (want === 0 && st.plane < 1e-4) st.plane = 0;
        }
        const over = Math.max(0, Math.abs(v) - HULL_SPEED * TU.hull * (boat.driveMult ?? 1) * (1 + TU.plane * st.plane));   // better sails also raise the speed where drag bites
        drag = v * (DRAG_LIN + DRAG_QUAD * Math.abs(v) + DRAG_WALL * over * over + TU.turnDrag * Math.abs(st.yawRate) + boat.towLoad) * (v < 0 ? 6 : 1);   // hulls hate going astern
        boat.speed += (drive - drag) * TU.acc * dt;
        if (sw > 0) boat.speed += seaPush(sw, v, over, dt) * dt;   // a seaway: surfing down following seas, checked by head seas
        else if (st.surf !== 0 || st.seaA !== 0) st.surf = st.punch = st.seaA = st.dig = 0;
        if (hoist < 1) boat.speed *= Math.exp(-ANCHOR_DRAG * TU.wayK * (1 - hoist) * dt);   // nobody aboard: she drifts to a stop
        let leeTarget = -windward * sideF * 0.22 * TU.lee - st.yawRate * v * TU.skid * (1 - OWN.heap * st.heap);   // (skid: she slides outward in a turn, less as the water heaps up on her outer quarter)
        if (st.gale > 0 && hoist < 1 && !pup) {   // in a gale a boat left to herself is blown downwind: anchor her
          const vd = 0.03 * st.gale * (1 - hoist);
          boat.speed += vd * (wx * fx + wz * fz) * ANCHOR_DRAG * dt; leeTarget += vd * (wx * lx + wz * lz);
        }
        if (st.broach > 0) boat.speed *= Math.exp(-0.45 * st.broach * dt);     // and a broach kills her way
        st.lee += (leeTarget - st.lee) * Math.min(1, dt * 2);   // the keel resists, a little leeway remains

        // Rudder needs water flow; a becalmed bow slowly falls off the wind so nobody gets stuck in irons.
        const off = st.fend > 0 ? Math.min(1, st.fend) : 0;   // (being borne off a quay or a boat she is as handy as she can be)
        const flow = clamp(Math.abs(v) / (TU.flow * lerp(TU.flowK, Math.min(1, TU.flowK), off)), 0, 1), steer = (0.16 + 0.84 * flow) * (v < -0.2 ? -0.6 : 1);
        let yawTarget = rudder * TURN_RATE * TU.turn * lerp(TU.rateK, 1, off) * steer;   // (rateK, lagK, flowK, turnDrag, skid, turnLean: how a hull of her size turns, heel.js HELM_TABLE)
        if (Math.abs(twa) < NO_GO_IN + 0.1 - TU.point && Math.abs(v) < 0.7) yawTarget -= (twa >= 0 ? 1 : -1) * 0.07;
        // A missed tack with the helm still held into the wind: she lay there for good, head to wind and drifting astern, the helm and the falling off
        // in balance. After IRONS.wait s without way her bow is let go off the way it came, until her sails draw and she has steerage way again.
        // Letting go of the helm, or putting it the other way, ends it at once. (Not the catamaran: her handling is as it was.)
        if (!(TU.twin > 0)) {
          const away = twa >= 0 ? -1 : 1, A = Math.abs(twa), held = rudder * away < -0.3 && hoist > 0.5 && st.fend <= 0 && st.broach <= 0;
          if (!held || (A > IRONS.off - TU.point && Math.abs(v) > IRONS.way) || st.irons > IRONS.wait + IRONS.most) st.irons = 0;
          else if (st.irons >= IRONS.wait || (Math.abs(v) < 0.7 && A < NO_GO_OUT - TU.point + 0.08)) st.irons += dt;
          if (st.irons > IRONS.wait) yawTarget = lerp(yawTarget, away * Math.max(0.07, IRONS.rate * TURN_RATE * TU.turn * TU.rateK) * (1 - sstep(IRONS.off - TU.point - 0.1, IRONS.off - TU.point + 0.15, A)), sstep(0, 1.5, st.irons - IRONS.wait));
        }
        if (st.fend > 0) {   // just off a quay or another boat, with hardly any way on: her bow is borne off the way the helm says, also in irons
          st.fend -= dt; const k = 1 - sstep(0.5 * TOUCH.fendV, TOUCH.fendV, Math.abs(v)), way = Math.abs(rudder) > 0.3 ? Math.sign(rudder) : Math.abs(twa) < NO_GO_OUT - TU.point ? (twa >= 0 ? -1 : 1) : 0;
          if (k > 0 && way) yawTarget += (way * Math.max(TOUCH.fendYaw * clamp(15 / (maskZ.z1 - maskZ.z0), 0.5, 1), Math.abs(yawTarget)) - yawTarget) * k;
          if (Math.abs(twa) < NO_GO_OUT - TU.point) st.fend = Math.max(st.fend, 0.5);   // (until her sails can draw)
        }
        if (st.broach > 0) yawTarget = yawTarget * (1 - 0.8 * st.broach) + (twa >= 0 ? 1 : -1) * 0.5 * st.broach;   // she rounds up, the rudder barely bites
        else if (st.gale > 0 && Math.abs(twa) < NO_GO_OUT - TU.point) yawTarget -= (twa >= 0 ? 1 : -1) * 0.22 * st.gale;      // a gale blows the bow off: no lying in irons
        // A face that carries her too fast under too much sail (TU.broachK, the racing yacht): her stern lifts, the rudder loses its bite and
        // she swings up toward the wind. Helm the other way, less sail or a course dead before the sea holds her. It ends by itself.
        if (TU.broachK > 0) {
          const up = twa >= 0 ? 1 : -1, load = sw > 0 ? sw * st.surf * sstep(1.3, 1.6, v / (HULL_SPEED * TU.hull)) * st.reefA * sstep(8, 13, wsp) * sstep(0.12, 0.4, Math.PI - Math.abs(twa)) : 0;
          st.swing += (load - st.swing) * Math.min(1, dt * 1.5);
          if (st.swing > 1e-4) yawTarget = yawTarget * (1 - 0.35 * st.swing) + up * 0.38 * TU.broachK * st.swing;
        }
        st.yawRate += (yawTarget - st.yawRate) * Math.min(1, dt * 3.5 * TU.turnLag * lerp(TU.lagK, 1, off));
        st.heap += (sstep(0.35, 1.5, Math.abs(st.yawRate) * TU.b1) - st.heap) * Math.min(1, dt * 0.8);   // (as the foam drawn along that side)
        boat.heading += st.yawRate * dt;
        // A paw turns her bow a little to the wind and lets it back as it goes by; a sea on her quarter swings her and swings her back
        // (TU.gripe, TU.quarter). It is a swing about her course, never a turn of its own.
        if (TU.gripe > 0 || TU.quarter > 0) {
          const want = clamp((twa >= 0 ? 1 : -1) * TU.gripe * st.gust * sstep(0.08, 0.3, Math.abs(st.press)) - (sw > 0 ? TU.quarter * sw * clamp(seaway.twist, -0.3, 0.3) : 0), -0.2, 0.2);
          const y0 = st.yo; st.yo += (want - st.yo) * Math.min(1, dt * 1.6 * TU.turnLag); boat.heading += st.yo - y0;
        }
      }
      // A breaking wave (boat.knock): heel away from it, slew, lose way, take spray across the deck.
      if (kn.s > 0) {
        const k = kn.s * TU.knock, beam = kn.dx * lx + kn.dz * lz, along = kn.dx * fx + kn.dz * fz, canvas = 0.55 + 0.45 * st.reefA * hoist;
        st.rollV -= beam * k * 2.4 * canvas; st.kick = clamp(st.kick - beam * k * 0.72 * canvas, -1.05, 1.05);
        st.heaveV += 1.1 * k; st.pitchV -= along * k * 0.5;
        if (!pup) {
          st.yawRate -= clamp(along * 2, -1, 1) * beam * k * 0.45;
          st.lee += beam * k * 1.1;
          boat.speed *= 1 - Math.min(0.7, k * (0.12 + 0.3 * Math.abs(beam) + 0.25 * Math.max(0, -along)));
        }
        spray.burst(Math.round(26 + 34 * Math.min(1, k)), pos.x - kn.dx * 1.1, pos.y + Math.max(0.7, hullSt(0, 1) + 0.15), pos.z - kn.dz * 1.1, fx * 3, fz * 3, kn.dx * 4.5, kn.dz * 4.5, 3.2 + 2 * k, 1.2 + 0.5 * k);
        st.wet = Math.min(1, st.wet + 0.6 * k);
        kn.s = 0;
      }
      if (pup) { boat.heading = pup.h; boat.speed = pup.spd; st.yawRate = pup.yawRate || 0; st.lee = 0; }

      st.helm = rudder;
      if (!pup && !moored && meetWall(pos, fx, fz, lx, lz, dt, rudder)) { pos.x += wallOut.x; pos.z += wallOut.z; const a = wallOut.x * fx + wallOut.z * fz; if (Math.abs(a) > 1e-5 && Math.abs(boat.speed) < 0.9) metAt(a > 0 ? -1 : 1); }
      // Something stopped her, and the helm asks her away from it (S when it is ahead of her, W when it is astern): she backs her sails and her
      // people pole her off. A ship without oars has no other way out of a creek. It is over once she is clear or sailing again.
      if (st.metT > 0) {
        const e = st.metEnd, far = Math.hypot(pos.x - st.metX, pos.z - st.metZ); st.metT -= dt;
        if (boat.speed * e > 0.9 || far > 8 + 0.6 * TU.bow || moored || pup) st.metT = 0;
        else if (trim * e < 0 && !riding && !rowOut) { if (drive * e > 0) boat.speed -= drive * TU.acc * dt * Math.min(1, 0.3 + Math.abs(trim)); boat.speed = moveTo(boat.speed, -e * 0.75, (boat.speed * e > 0 ? 1.5 : 0.35) * dt); }
      }
      // Move, unless that would put the hull on land: then bounce off and nudge toward deeper water.
      let nx = pos.x + (fx * boat.speed + lx * st.lee) * dt, nz = pos.z + (fz * boat.speed + lz * st.lee) * dt;
      if (sh.on) { sh.on = false; if (!pup && !moored) { nx += sh.x * dt; nz += sh.z * dt; boat.heading += sh.yaw * dt; } }   // boat.shove
      if (ocean.force && !pup && !moored && !riding && st.bump <= 0 && (!TIDE.live || crewed)) { ocean.force.currentAt(pos.x, pos.z, t, seaCur); nx += seaCur.x * SEA_CARRY * dt; nz += seaCur.z * SEA_CARRY * dt; }   // seaforce.js: a coastal stream, a breaking wave (0 in open water; none while she is hard on the ground)
      st.bump = Math.max(0, st.bump - dt);
      let hit = 0;
      // a bowsprit (TU.spar, shipyard.js) overhangs the water: it stops her only at what stands at the surface or above (roots read -0.2)
      const low = (x, z, top) => { const g = groundAt(x, z); return g > top && !(g > WALL); };   // (what stands out of the water she has met already)
      if (TU.spar && !pup && !moored && boat.speed >= 0 && low(nx + fx * TU.spar, nz + fz * TU.spar, -0.25)) hit = 1;
      // (a probe at one end does not stop her going the other way: she backs off what her bow touched, or rows off what her stern did)
      // Soft ground takes her way off her as her keel goes into it (grounding.js); only stone stops her at once.
      if (!pup && !moored) {
        soundBottom(GB, groundAt, WALL, TU, nx, nz, fx, fz, boat.speed);   // (the catamaran: each hull for itself)
        if (GB.over > 0 || hit) {
          const small = TU.ground <= SMALL, first = !(st.aground > 0), v0 = boat.speed; metAt(hit || GB.end);
          if (first) { st.heldT = 0; st.heldX = pos.x; st.heldZ = pos.z; } else if (Math.hypot(pos.x - st.heldX, pos.z - st.heldZ) > 1.5) { st.heldT = 0; st.heldX = pos.x; st.heldZ = pos.z; } else st.heldT += dt;
          if (first) { st.bed = hit ? bottomOf(groundAt, nx, nz, 'rock') : bottomOf(groundAt, GB.x, GB.z, world.bottomAt ? world.bottomAt(GB.x, GB.z) : ''); st.bump = 0.6; }
          const lift = Math.max(0, (ocean.feelWave ?? ocean.feelAt ?? ocean.heightAt)(pos.x, pos.z, t, group)) * 0.7;   // (a wave under her takes her weight off it)
          pressBottom(GC, st.bed, hit ? 9 : Math.max(0.01, GB.over - lift), boat.speed, st.lee, dt, small, Math.abs(rudder) > 0.2 || Math.abs(trim) > 0.2 || rowOut);
          if (GC.hard && st.aground !== 2 && Math.abs(v0) > 0.3) { const e = hit || GB.end, k = st.bed.rest > 0 ? 1 : 0.5; st.pitchV -= e * k * Math.min(1.2, Math.abs(v0) * 0.4); st.heaveV += 0.5 * k; st.bump = 0.6; }
          if ((GC.hard || first) && Math.abs(v0) > 0.3 && !(small && st.bed.beach)) st.groundHit = Math.max(st.groundHit || 0, Math.abs(v0));   // (damage.js: what it does to her planks)
          boat.speed = GC.v; st.lee = GC.lee; st.aground = GC.hard ? 2 : 1; st.lies = GC.lies; st.bump = Math.max(st.bump, 0.3);   // (she is held: no stream carries her)
          if (GC.hard) { nx = pos.x; nz = pos.z; } else if (GC.lies && GC.v === 0) { nx = pos.x; nz = pos.z; }
          if (TIDE.live && (riding || !crewed || st.sit > 0.12) && Math.abs(rudder) < 0.2 && Math.abs(trim) < 0.2 && !rowOut) GC.slide = 0;   // nobody works her, or the ebb has set her down: she lies where she is, and the flood lifts her
          if (GC.slide > 0) {
            const e = 4, gx = groundAt(pos.x + e, pos.z) - groundAt(pos.x - e, pos.z), gz = groundAt(pos.x, pos.z + e) - groundAt(pos.x, pos.z - e), gl = Math.hypot(gx, gz), en = hit || GB.end;
            // (downhill: away from the shore. Where that has not freed her in a few seconds, as when a long hull lies over the lip of a creek, the lead
            // is cast all round her and she is worked toward the water that floats most of her.)
            const w = !GC.lies && st.heldT > 3 ? wayOut(nx, nz, fx, fz, dt) : (st.outT = 0, null);
            if (w) { nx += w.x * GC.slide * dt; nz += w.z * GC.slide * dt; } else { nx += (gl > 1e-4 ? -gx / gl : -fx * en) * GC.slide * dt; nz += (gl > 1e-4 ? -gz / gl : -fz * en) * GC.slide * dt; }
          }
          if (GB.side && Math.abs(GC.v) > 0.3) boat.heading += GB.side * Math.sign(boat.speed) * 0.05 * GC.q * Math.min(1.5, Math.abs(GC.v)) * dt;   // one of two hulls held: she swings round it
          if (Math.abs(rudder) > 0.2) boat.heading += rudder * 0.14 * Math.min(1, 1 / TU.hull) * dt;   // poled round on her heel, the way the helm says
          hit = 0;
        } else { st.aground = 0; st.lies = false; }
      }
      if (hit && boat.speed * hit > 0) boat.speed = 0;   // (made fast or towed, and against something)
      pos.x = nx; pos.z = nz;
      if (pup) { pos.x = pup.x; pos.z = pup.z; }
      else if (moored) boat.moor.place(pos);   // docking.js: exactly where her lines and fenders hold her

      // Buoyancy: sample the swell under the hull and spring toward it.
      const feel = ocean.feelWave ?? ocean.feelAt ?? ocean.heightAt;   // (with the wakes of other boats: seaforce.js; without the tide's level, which is added to her place below: a spring never chases the tide)
      const ride = TU.fit ? 1 : swRide;
      if (ride < 1 || TU.ama > 0) {   // (riding the fitted surface alone needs none of the five points)
        const hB = feel(pos.x + fx * TU.b0, pos.z + fz * TU.b0, t, group), hS = feel(pos.x - fx * TU.b1, pos.z - fz * TU.b1, t, group);
        const hP = feel(pos.x + lx * TU.bw, pos.z + lz * TU.bw, t, group), hR = feel(pos.x - lx * TU.bw, pos.z - lz * TU.bw, t, group);
        const hC = feel(pos.x, pos.z, t, group);
        PR.h = (hB + hS + hP + hR + 2 * hC) / 6; PR.p = Math.atan2(hB - hS, TU.bl) * 1.5;
        PR.r = Math.atan2(TU.ama > 0 ? feel(pos.x + lx * TU.ama, pos.z + lz * TU.ama, t, group) - hC : hP - hR, TU.ama > 0 ? TU.ama : TU.bwid) * 1.3;   // (a float: she lies between her hull and it)
      }
      ocean.force?.own(group, pos.x + fx * TU.bow, pos.z + fz * TU.bow, fx, fz, Math.abs(boat.speed), maskZ ? maskZ.z1 - maskZ.z0 : 7, t, TU.wakeL > 1 ? TU.longW ?? 1 : TU.wakeW ?? 1, TU.wakeL > 1 ? 1 : TU.wakeL ?? 1);   // (as longWake.update below)
      // The water she has churned up herself (seaforce.js): exactly 0 on a straight course; in a tight turn, or crossing where she has been,
      // she rides its ridges, gives a little way to them, and slides down their slopes.
      const own = !moored && ocean.force?.ownWake && (st.ownA > 0 || Math.abs(boat.speed) > 0.5) ? ocean.force.ownWake(pos.x, pos.z, fx, fz, lx, lz, t, TU.b0, TU.b1, TU.bw, TU.twin > 0) : OWN0;
      st.ownA = own.amp;
      const ownP = soft(own.p * OWN.tilt * TU.wavePitch, TU.ownPitch * RAD1), ownR = soft(own.r * OWN.tilt * waveRollOf(seaOf(), TU), TU.ownRoll * RAD1), ownH = soft(own.h, TU.ownHeave);
      st.ownLost *= Math.exp(-0.12 * dt);   // (what this crossing has cost her so far: soon forgotten, so the next one counts again)
      if (own.amp > 0 && !pup && !riding) {
        const e = Math.min(1, dt * OWN.lag), k = OWN.hold * own.amp * Math.max(0, 1 - st.ownLost / TU.ownLoss) * dt;
        st.ownU += (-OWN.g * ownP - st.ownU) * e; st.ownL += (-OWN.g * ownR - st.ownL) * e; st.ownLost += k;
        boat.speed = (boat.speed + st.ownU * dt) * Math.exp(-k); st.lee += st.ownL * dt; st.yawRate -= OWN.swing * clamp(own.twist, -0.12, 0.12) * dt * Math.min(1, 7 / (TU.b0 + TU.b1));
      } else st.ownU = st.ownL = 0;
      // Wind lays the boat over to leeward. In fair weather the heel stops at HEEL_FAIR; a gale pushes her past it.
      const press = sideF * 0.2;
      const heelTarget = windward * (Math.min(st.gust > 0 ? HEEL_FAIR * (1 + GUST_HEEL * st.gust) : HEEL_FAIR, press) + st.gale * Math.min(HEEL_GALE, Math.max(0, press - HEEL_FAIR) * 0.45)) * TU.heel;
      st.press += (heelTarget - st.press) * Math.min(1, dt * 2.2);
      st.heel = drawnHeel(st.press, TU);
      const lean = st.heel, squat = clamp((drive - drag) * 0.02, -0.03, 0.03) + bowLift(v, TU) - 0.03 * TU.dig * st.dig + 0.1 * TU.plane * st.plane + ownP;   // heel.js: drawn, never read back by the sailing
      const rollIn = lean + st.yawRate * v * TU.turnLean + st.kick + ownR;
      if (ride > 0) rideSeaway(ride, swRide, squat, rollIn, fx, fz, lx, lz, t, dt, ownH);   // a seaway: she rides the real surface
      else {
        const z = TU.calmK;
        st.heaveV = spring(st.heave, st.heaveV, PR.h + ownH, 5.0 * TU.heaveK, 0.55 + z, dt);
        st.pitchV = spring(st.pitch, st.pitchV, PR.p * TU.wavePitch + squat, 4.5 * TU.pitchK, 0.5 + z, dt);
        st.rollV = spring(st.roll, st.rollV, PR.r * waveRollOf(seaOf(), TU) + rollIn, 4.0 * TU.rollK, 0.5 + z, dt);
      }
      st.heave += st.heaveV * dt; st.pitch += st.pitchV * dt; st.roll += st.rollV * dt;
      if (st.kick !== 0) { st.kick *= Math.exp(-dt / 1.2); if (Math.abs(st.kick) < 1e-3) st.kick = 0; }
      if (Math.abs(st.roll) > ROLL_MAX) { st.roll = Math.sign(st.roll) * ROLL_MAX; if (st.rollV * st.roll > 0) st.rollV = 0; }   // never past her beam ends
      // Broach: lying over too far in heavy weather she stops answering the helm until she comes back up.
      const heavy = st.gale > 0 || st.kick !== 0 || st.broach > 0;
      if (heavy) {
        const lean = Math.abs(st.press + st.kick);   // the wind's pressure and the knockdown, not the roll of each wave (nor the drawn lean: heel.js)
        st.broach = moveTo(st.broach, lean > BROACH_HEEL && !riding ? 1 : 0, dt * (lean > BROACH_HEEL ? 1.6 : 0.7));
        if (Math.abs(st.roll) > 0.6) st.wet = Math.min(1, st.wet + dt * 0.8);
      }
      if (st.wet > 0) st.wet = Math.max(0, st.wet - dt * 0.3);
      pos.y = st.heave - 0.03 * Math.abs(st.press); if (TU.cz) pos.y -= TU.cz * Math.sin(st.pitch);   // (a long hull pitches about her middle; in here, so the hole in the sea, the foam and the wet line go with her)
      if (TIDE.live) takeGround(pos, fx, fz, lx, lz, dt, moored);
      pos.y += TIDE.y;
      group.rotation.set(-st.pitch - st.sitP, boat.heading, st.roll + st.list);

      // Rig: boom swings to leeward and slams about when luffing; sails fill to leeward or flap.
      const gust = clamp(aws / 7, 0.4, 1.3);
      st.luff += (F.luff * hoist - st.luff) * Math.min(1, dt * 5);
      st.side += (windward - st.side) * Math.min(1, dt * 4);
      st.boom += (windward * boomAngle * hoist - st.boom) * Math.min(1, dt * 5);
      const shake = st.luff * gust * (0.2 * Math.sin(t * 6.3) + 0.1 * Math.sin(t * 10.7 + 1.0) + 0.04 * Math.sin(t * 17.9));
      model.boomPivot.rotation.y = mainClear.boom(flogBoom(st.boom, shake));   // drawn: the boom stops against the shrouds (and its sheet: flogBoom)
      model.boomPivot.rotation.x = st.luff * gust * 0.0175 * (1 + Math.sin(t * 12.7))   // the boom lifts as the leech flogs and drops back, never below its rest (it came down on the helmsman's head),
        + (model.main.parent === model.hidden ? 0 : TOPPED * (1 - hoist));       // and is topped up on its lift with the sail down
      const ease = Math.abs(st.boom) / SHEET_MAX;
      const camber = (0.13 + 0.11 * ease) * clamp(aws / 5, 0.6, 1.2) * (1 - 0.8 * st.luff) * hoist;
      // Wind direction (blowing to) in the boat frame, then in the boom frame: which face of each sail it presses on.
      const wxl = pupWind ? -Math.sin(awa) : (ax * lx + az * lz) / (aws + 1e-6), wzl = pupWind ? -Math.cos(awa) : (ax * fx + az * fz) / (aws + 1e-6);
      const cb = Math.cos(st.boom), sb = Math.sin(st.boom), kf = Math.min(1, dt * 5);
      st.fillM += (clamp((wxl * cb - wzl * sb) * -6, -1, 1) - st.fillM) * kf;   // main lies in the boom frame's x = 0 plane, normal -x
      const headY = lerp(0.32, MAST_TOP - BOOM_Y - 0.3, hoist);
      shapeSail(model.main, tA.set(0, 0.12, -0.08), tB.set(0, headY, -0.05), tC.set(0, 0.1, -BOOM_LEN + 0.1),
        st.fillM * camber, st.luff, t, 0, st.side * (0.07 + 0.16 * ease) * hoist, st.reefF * hoist, (model.extra && model.extra.crankL ? 0.2 : 0.1) * hoist);   // (the catamaran's main has a fuller leech)
      mainClear.fit(model.main, model.boomPivot);   // the cloth lies against the rig instead of through it
      // Cloth that is down (ship.js makeBundles): a reef tied along the boom, or the sail lowered and flaked on it. The sail
      // itself is drawn while some of it is up. (On a gaff rig drawExtraRig draws every sail and this main is a stand-in.)
      const Bn = model.bundles, standIn = model.main.parent === model.hidden;
      if (Bn) Bn.begin(!st.far, st.fine);
      if (!standIn) model.main.visible = footBundle(Bn, model.main, model.root, 1 - hoist * (1 - st.reefF), hoist < 0.5, 0.4);
      const flutter = Math.max(st.luff, (1 - st.quality) * 0.45);
      model.tellMain.visible = hoist > 0.6 && st.fine;
      if (model.tellMain.visible) shapeTelltales(model.tellMain, model.main, flutter, t);

      // Jib: sheeted to leeward, or goosewinged out to windward on a run so both sails show from above. Reefs roll it up.
      const wing = Math.abs(awa) > 2.5 && boomAngle > 0.9 ? 1 : 0;
      st.wing += (wing - st.wing) * Math.min(1, dt * 2);
      st.jib += ((wing ? windward : -windward) - st.jib) * Math.min(1, dt * (wing || st.wing > 0.3 ? 2 : 4));
      tA.set(0, 1.3, BOW_Z - 0.217);   // on a short tack pennant up the stay, so the foot rides over the bow lifelines when eased
      // It is never lowered: it rolls up round its stay, some of it for a reef and all of it with the sails down.
      const jibOut = st.jibK * hoist;
      tB.set(0, 7.3, MAST_Z + 0.12);
      tC.set(st.jib * (0.3 + 0.75 * ease + 0.75 * st.wing), 1.75, MAST_Z - 0.65 + 0.5 * ease + 0.45 * st.wing);
      if (jibOut < 1) { tC.x = tA.x + (tC.x - tA.x) * jibOut; tC.y = tA.y + (tC.y - tA.y) * (0.25 + 0.75 * jibOut); tC.z = tA.z + (tC.z - tA.z) * jibOut; }
      const jx = (tB.y - tA.y) * (tC.z - tA.z) - (tB.z - tA.z) * (tC.y - tA.y), jz = -(tB.y - tA.y) * (tC.x - tA.x);   // normal (x, z), head and tack on the centreline
      st.fillJ += (clamp((jx * wxl + jz * wzl) / (Math.hypot(jx, jz) + 1e-6) * 6, -1, 1) - st.fillJ) * kf;
      model.jib.visible = jibOut > 0.04;
      shapeSail(model.jib, tA, tB, tC, st.fillJ * camber * 1.15, st.luff, t, 1.7);
      if (model.jib.parent !== model.hidden) stayFurl(Bn, model.jib, tA, tB, jibOut, model.jib.userData.furlR || 0.066, 2, 3.1);
      model.tellJibP.visible = model.tellJibS.visible = model.jib.visible && hoist > 0.6 && st.jibK > 0.5 && st.fine;
      if (model.tellJibP.visible) { shapeTelltales(model.tellJibP, model.jib, flutter, t); shapeTelltales(model.tellJibS, model.jib, flutter, t + 0.7); }

      // Sheets (boat frame): the mainsheet from the boom to the horse on the cabin top, the jib sheets to their winches.
      const R = model.ropes, bang = model.boomPivot.rotation.y;
      if (!st.far) {
      R.minR = st.ropeMin; R.begin();
      { const sxb = -SHEET_BOOM * Math.sin(bang), szb = MAST_Z - SHEET_BOOM * Math.cos(bang), yb = BOOM_Y - 0.13 + SHEET_BOOM * Math.sin(model.boomPivot.rotation.x);   // (the boom's block, up with the boom when it is topped)
        R.seg(sxb - 0.025, yb, szb, SHEET_BLOCK.x - 0.03, SHEET_BLOCK.y, SHEET_BLOCK.z, 0.011); R.seg(sxb + 0.025, yb, szb, SHEET_BLOCK.x + 0.03, SHEET_BLOCK.y, SHEET_BLOCK.z, 0.011); }
      if (model.jib.visible) {
        const act = tC.x >= 0 ? 1 : -1;
        R.seg(tC.x, tC.y, tC.z, act * 0.84, 0.82, 0.35, 0.01); R.seg(act * 0.84, 0.82, 0.35, act * 0.72, 0.93, -0.95, 0.01);
        R.sag(tC.x, tC.y, tC.z, -act * 0.12, 1.75, MAST_Z + 0.2, 0.12, 0.01, 2); R.sag(-act * 0.12, 1.75, MAST_Z + 0.2, -act * 0.84, 0.82, 0.35, 0.22, 0.01, 3);
        R.seg(-act * 0.84, 0.82, 0.35, -act * 0.72, 0.93, -0.95, 0.01);
      }
      R.end();
      }

      model.pennant.material.emissive.copy(pennantEmissive).multiplyScalar(flagGlow(LOOK.sailGlow.value));
      model.ensign.material.emissive.copy(ensignEmissive).multiplyScalar(flagGlow(LOOK.sailGlow.value)); model.burgee.material.emissive.copy(burgeeEmissive).multiplyScalar(flagGlow(LOOK.sailGlow.value));
      if (!st.far) { model.burgee.rotation.y = Math.atan2(wxl, wzl) + 0.2 * Math.sin(t * 6.1 + 2) * gust; shapeStreamer(model.burgee, t + 2.7, clamp(aws / 7, 0.1, 1)); }
      model.pennant.rotation.y = Math.atan2(wxl, wzl) + 0.1 * Math.sin(t * 7.1) * gust;
      shapeStreamer(model.pennant, t, clamp(aws / 6, 0.15, 1));
      model.ensign.rotation.y = Math.atan2(wxl, wzl) + 0.14 * Math.sin(t * 5.3 + 1) * gust;
      shapeStreamer(model.ensign, t + 1.3, clamp(aws / 7, 0.1, 1));
      model.tiller.rotation.y += (-rudder * 0.45 - model.tiller.rotation.y) * Math.min(1, dt * 8);
      st.capX += (windward * (model.capMax ?? 0.38) * clamp(Math.abs(st.press) * 4, model.capMin ?? 0.25, 1) - st.capX) * Math.min(1, dt * 2);   // sits to windward
      model.captain.position.x = st.capX; model.captain.rotation.z = -st.roll * (model.capLean ?? 0.7);   // (helmseats.js: capMin, capLean)
      if (model.capFoot) { const th = model.captain.rotation.z, [fx, fd, y0] = model.capFoot, px = th > 0 ? -fx : fx, c1 = 1 - Math.cos(th), s1 = Math.sin(th);   // a small boat: the lean pivots on the outboard foot (on the sole), not the group origin, so the foot stays on the floor
        model.captain.position.x += px * c1 - fd * s1; model.captain.position.y = y0 - fd * c1 - px * s1; }
      // In a tack or a gybe the boom comes across over the cockpit while he moves across under it: he ducks, bending forward
      // over his knees, from the moment it is on the wrong side (the wind has crossed) or inside the hardest sheet, and sits up
      // once it is out on its new side. The bend is the seated pose's (character.js seat: S.duck; DUCK here, for when no animator
      // poses him: the node clip tests), never the boom's swing or the sail.
      { const across = model.capDuck && hoist > 0.3 && (Math.sign(st.boom) !== windward || Math.abs(st.boom) < BOOM_HELD * 0.9 * hoist);
        duck += ((across ? 1 : 0) - duck) * Math.min(1, dt * (across ? 14 : 3));
        const rig = model.captain.children[0]?.userData?.rig;
        if (rig && rig.chest && (duck > 1e-3 || rig.ducked)) { rig.chest.rotation.x = DUCK.chest0 + duck * DUCK.chest; rig.neck.rotation.x = duck * DUCK.neck; rig.ducked = duck > 1e-3; } }
      // Side lights and portholes follow the stern lantern, which sky.js lights at dusk.
      const lampL = clamp((model.lanternMat.color.r - GLASS_OFF.r) / (GLASS_ON.r - GLASS_OFF.r), 0, 1);
      model.navMat.color.setScalar(0.22 + 0.78 * lampL);

      // Anchor: falling, holding or coming home; the chain runs from the bow roller.
      roller.set(ROLLER.x, ROLLER.y, ROLLER.z).applyEuler(group.rotation).add(pos);
      { const X = model.extra; if (X && X.crankL && dt > 0) {   // the lee winch's handle turns while the sheet comes in or runs out
        const d = st.sheet - (st.sheetWas ?? st.sheet); st.sheetWas = st.sheet; const w = Math.abs(d) < 0.5 ? clamp(-d / dt * 13, -8, 8) : 0;
        st.crankW = (st.crankW || 0) + (w - (st.crankW || 0)) * Math.min(1, dt * 8);
        if (Math.abs(st.crankW) > 0.05) { const b = windward > 0 ? X.crankR : X.crankL; b.rotation.y = (b.rotation.y + st.crankW * dt) % (2 * Math.PI); } } }
      { const wd = model.extra && model.extra.wind; if (wd) { const w = anc.state === 'dropping' ? 13 : anc.state === 'raising' ? -4.5 : 0; anc.w = (anc.w || 0) + (w - (anc.w || 0)) * Math.min(1, dt * 6); if (Math.abs(anc.w) > 0.02) wd.rotation.x = (wd.rotation.x + anc.w * dt) % (2 * Math.PI); } }   // the windlass's drum turns with the chain
      if (anc.state === 'up') gear.stow(roller, stowQ.copy(group.quaternion).multiply(tiltQ));
      else {
        const floor = anc.bed + 0.1;
        if (anc.state === 'dropping') {
          anc.y -= ANCHOR_DROP * TU.anchorK * dt;   // (TU.anchorK: the pearl lugger's quick anchor, shipyard.js; 1 on every other boat)
          if (anc.y <= floor) { anc.y = floor; anc.state = 'set'; sound.clunk(0.3); }
        } else if (anc.state === 'raising') {
          anc.t += dt;
          if (anc.scope > 0.45 && anc.t < anc.rode / (ANCHOR_HAUL * TU.anchorK) + 5) anc.scope = Math.max(0.4, anc.scope - ANCHOR_HAUL * TU.anchorK * dt);   // hauling in: she is drawn up over the anchor
          else {
            anc.y += 4 * TU.anchorK * dt; anc.x += (roller.x - anc.x) * Math.min(1, dt * 2.5); anc.z += (roller.z - anc.z) * Math.min(1, dt * 2.5);
            if (anc.y >= roller.y - 0.6) { anc.state = 'up'; sound.clunk(0.5); }
          }
        }
        const onBottom = anc.y <= floor + 0.05 ? 1 : 0;
        anc.lie += (onBottom - anc.lie) * Math.min(1, dt * 4);
        ancAt.set(anc.x, anc.y, anc.z);
        const straight = roller.distanceTo(ancAt), paid = anc.state === 'dropping' ? straight : Math.hypot(anc.scope, anc.depth + 1) + 0.6;
        gear.deploy(roller, ancAt, anc.lie, clamp((paid - straight) / Math.max(1, paid), 0, 1) * anc.lie, floor - 0.04, anc.yaw);
      }

      // Wake and bow spray: more of both with speed, and bigger, wetter spray as the sea gets up.
      bow.set(pos.x + fx * TU.bow, pos.y, pos.z + fz * TU.bow);
      if (TU.twin) { twinSide = -twinSide; bow.x += lx * twinSide * TU.twin; bow.z += lz * twinSide * TU.twin; }   // two bows: the spray comes off each in turn
      const sp = Math.abs(boat.speed), sea = seaOf(), rough = Math.max(0, sea - 1);
      wake.update(t, bow.x, bow.z, lx, lz, TU.twin ? 0 : sstep(0.3, 3.2, sp), TU.wakeW, TU.wakeL);   // (shipyard.js sets wakeW / wakeL for the small boats)
      if (TU.wakeL > 1) longWake.update(t, pos.x + fx * TU.bow, pos.z + fz * TU.bow, lx, lz, sp, TU.longW ?? 1, 1);   // (a ship: her Kelvin wedge is the sea's, only wider before it fades; barque.js)
      else longWake.update(t, pos.x + fx * TU.bow, pos.z + fz * TU.bow, lx, lz, sp, TU.wakeW, TU.wakeL);
      const slam = Math.max(0, -st.pitchV);
      // The hull in the water (look only): mask, her own waves, the slam foam round the bow.
      syncHull();
      // The wet line on her sides (ship.js HULL_WET): the water's height at each station on both sides, in the boat frame.
      {
        stepWetLine(HULL_WET.uWet.value, dt, t, group.matrix, hullInv, (zb) => hullHalf(zb, 0.1), maskZ.z0, maskZ.z1);
        HULL_WET.uWetZ.value.set(maskZ.z0, maskZ.z1, 1, 0.28 * HULL.uHullM.value.z);
      }
      slamK = Math.max(slamK * Math.exp(-dt * 2.5), clamp((slam - 0.25) * 1.2, 0, 1));
      HULL.uHullZ.value.w = boat.speed; HULL.uHullM.value.set(-st.roll, slamK, HULL.uHullM.value.z, st.yawRate);
      let rate = boat.speed > 1.6 ? ((boat.speed - 1.6) * 16 + slam * 60) * (1 + 0.7 * rough) * (1 + 3 * TU.plane * st.plane) : 0;   // (and more as a light hull lifts and goes)
      if (maskZ.z1 - maskZ.z0 > 12.5 && !TU.twin) rate *= Math.min(2.2, 0.55 + 0.6 * HULL.uHullM.value.z);   // (a ship pushes more water aside)
      if (rough > 0 && slam > 0.35) rate += slam * 50 * rough;          // in a seaway the bow throws water even when she is slow
      if (st.broach > 0) rate += 40 * st.broach;
      spray.setWind(wx, wz);
      tearSpray(dt, t, fx, fz, lx, lz, sp, rough);
      spray.update(dt, bow, fx, fz, lx, lz, boat.speed, rate, 1 + 0.25 * sstep(2.6, 5, sp) + 0.45 * Math.min(2.5, rough), TU.twin ? 0.3 : hullHalf(TU.bow - 0.45, 0.1), insideHull, ocean, t, maskZ.z1 - maskZ.z0 > 12.5 && !TU.twin ? shipSpray(-Math.sign(st.awa || 1)) : null);
      if (sprayFx && !TU.twin) sprayFx.boat(spraySrc, dt, t, bow.x, bow.z, pos.x + fx * maskZ.z0, pos.z + fz * maskZ.z0, fx, fz, lx, lz, boat.speed, slamK, ocean.weather.wave, maskZ.z1 - maskZ.z0, hullHalf(TU.bow - 0.45, 0.1));   // Phase 7 spray.js: size-scaled drops off the bow and the wake
      if (rough > 0.3 && slam > 0.9 && st.slam <= 0) {                  // green water over the bow (thrown from above her deck)
        spray.burst(18 + Math.round(10 * Math.min(2, rough)), bow.x - fx * 0.6, pos.y + Math.max(0.6, hullSt(TU.bow - 0.6, 1) + 0.1), bow.z - fz * 0.6, lx * 0.6, lz * 0.6, -fx * 2.5 + fx * boat.speed, -fz * 2.5 + fz * boat.speed, 3.4, 1.3);
        st.wet = Math.min(1, st.wet + 0.35); st.slam = 1.2;
      }
      if (st.slam > 0) st.slam -= dt;
    },
  };
  // True when the sight line from the camera c to the target t passes through the upright panel standing on the ground
  // line (ax, az)-(bx, bz), whose top is ha above the boat's origin at a and hb at b (boat space, heel ignored).
  function crosses(cx, cy, cz, tx, ty, tz, ax, az, bx, bz, ha, hb) {
    const rx = tx - cx, rz = tz - cz, sx = bx - ax, sz = bz - az, den = rx * sz - rz * sx;
    if (Math.abs(den) < 1e-6) return false;
    const u = ((ax - cx) * sz - (az - cz) * sx) / den, w = ((ax - cx) * rz - (az - cz) * rx) / den;
    if (u < 0.02 || u > 0.98 || w < 0 || w > 1) return false;
    const y = cy + (ty - cy) * u;
    return y > 0.2 && y < ha + (hb - ha) * w;
  }
  if (world && world.spawn) { group.position.set(world.spawn.x, 0, world.spawn.z); boat.heading = world.spawn.heading || 0; }
  boat.offShift = onShift((dx, dz) => boat.shift(dx, dz), 'boat');
  group.userData.twOrigin = true;
  return boat;
}

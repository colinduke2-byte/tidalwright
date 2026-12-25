// Tidewright folk acts (Phase 9, character wave): what the people around you do with their hands and bodies.
// The Gullhaven townsfolk (town.js), the villagers and settlers on Driftwood Key (villagers.js, settlers.js) and the
// rescued crew aboard (villagers.js updateAboard) are posed by the shared animator (character.js); this module adds:
//   - work at a stop: mending a net on a stool, coiling rope, sawing at a trestle, sweeping, gutting at a fish box,
//     writing in a ledger, kneading, hammering, hoeing, hauling a line, watching the sea, lighting a lamp from a ladder;
//   - sitting on the tavern benches of an evening (a mug in hand), a pipe, talking with the hands while a line is on
//     screen, two people stopped near each other turning to talk, the lamplighter's ladder;
//   - who they are (A5): a height, an age (an old person stoops and walks slower), a build, and signature pieces
//     (spectacles, a pipe, an apron, a shawl, a cane, a satchel) drawn as instanced props on their bones;
//   - weather and light (B10): oilskins and a sou'wester in a storm (the same rig restyled, one person at a time),
//     a lantern carried after dark, a hunch in the rain;
//   - a soft contact shadow under every person (one instanced mesh for all of them: people cast no shadow-map shadow).
// Poses are laid over the animator after anim.update, as rowing.js does, and blend in and out. The act name is also
// written to S.act ('sit', 'carry', 'haul', 'work:<kind>', 'talk', 'lantern') so the animator can take an act over
// once it has its own clip for it: an act the animator reports it plays (anim.plays?.(name)) is not overlaid here.
//
// folkActs(scene) -> sys (one per scene)
//   sys.add(rig, anim, { look, kind, id, seed }) -> person;  sys.remove(person)
//   sys.town(F, dt, t, ctx)       townsfolk (town.js updateFolk, after anim.update). ctx = { h, folk, benches, lamps, camX, camZ, ground }
//   sys.villager(V, job, dt, t, plan, moving, talking, gy, dist) and sys.settler(W, id, ...the same): Driftwood Key
//   sys.aboard(person, dt, t, visible): crew on deck (oilskins in a storm; the pose is crew-stations.js's)
//   sys.seat(F, h, benches, lurk, stop) -> a bench seat to walk to ({ x, z, tight, via, seat }) or null
//   sys.benchSeat(F, benches, x, z) -> the same on a bench of the square
//   sys.lookOf(id, base) -> a look with this person's signature fields
// Every number is in TUNE at the top. No allocations per frame.
import * as THREE from 'three';
import { makeToonMaterial, SHARED } from './shared.js';
import { PALETTES } from './character.js';
import { upTo } from './instup.js';   // perf review 2 (P2-05, P2-15): only the instances in use go to the GPU; nothing while none are

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export const TUNE = {
  poseR: 90,          // m: acts are posed within this distance of the camera (the animator's own range)
  propR: 60,          // m: props, pieces and contact shadows are drawn within this distance
  fadeIn: 3.2, fadeOut: 4.5,   // 1/s: an act blends in and out
  shadowR: 0.44, shadowA: 0.36, shadowNight: 0.55,   // the contact shadow: radius (m), darkness, how much of it stays at night
  rainOn: 0.5, rainOff: 0.2,   // weather.state.rain: into oilskins above rainOn, out again below rainOff
  stormGear: 0.55,             // weather.state.storm above this also means oilskins
  restyleGap: 0.6,             // s between two restyles (each remakes a mesh, about 70 ms)
  hunchRain: 0.25,             // rain above this and no oilskin yet: a hunch
  lanternNight: 0.55,          // SHARED.night above this: lanterns
  talkPairR: 2.6,              // m: two people stopped this close turn and talk
  slowOld: 0.8,                // an old person's walking pace (town.js multiplies by look.pace)
  maxPeople: 64,               // instances of each prop kind (and contact shadows)
  seatH: 0.475,                // the top of a tavern bench (town-kit bench)
  laneStep: 0.35,              // m between the five street lanes (-0.7..0.7 m)
  laneClear: 0.45,             // m a lane keeps from an obstacle's edge, or the walker keeps to the street (town.js slides walkers off at 0.3)
  seatVia: 0.7,                // m behind a bench seat: the walker steps in from there, straight at the table, not across it
  stoolH: 0.4,                 // the work stool
};

// ───────────────────────── who does what ─────────────────────────
// Gullhaven townsfolk (town.js FOLK ids): the act at each of their stops. A stop not listed is a plain stand.
export const TOWN_WORK = {
  morwenna: { office: 'write', quayEnd: 'watch', quayRoot: 'write' },
  tam: { tavern: 'pipe', head: 'pipe' },
  jory: { loft1: 'mend', loft2: 'mend', quayRoot: 'coil' },
  elowen: { chandlery: 'sweep', quayRoot: 'coil' },
  piran: { slip: 'saw', slipShed: 'hammer' },
  demelza: { quayEnd: 'gut', quayRoot: 'haul' },
  lamp: { quayRoot: 'sweep', office: 'write' },
  tegan: { market: 'gut', quayEnd: 'gut', chandlery: 'carry' },
  loveday: { market: 'knead', square: 'carry' },
  pasco: { icehouse: 'haul', slip: 'hammer', market: 'carry' },
  cador: { quayEnd: 'haul', quayRoot: 'coil' },
  treve: { slip: 'watch', quayEnd: 'pipe' },
  nance: { quayEnd: 'watch', school: 'write', square: 'listen' },
  quayle: { aquarium: 'sketch', museum: 'write', quayEnd: 'watch', head: 'sketch' },
};
// What a townsperson carries as they walk between stops by day (a layer over the walk).
export const TOWN_CARRY = { loveday: 'basket', tegan: 'basket', pasco: 'bucket', elowen: 'coilL' };
// Villagers on Driftwood Key, by job id (villagers.js JOBS), and settlers by id (settlers.js SETTLERS).
export const JOB_ACT = { netmender: 'mend', sailmaker: 'mend', basketmaker: 'mend', ropemaker: 'coil', boatwright: 'saw', gardener: 'hoe',
  landingkeeper: 'haul', ferryhand: 'haul', smokehousekeeper: 'gut', cook: 'knead', lookout: 'watch', waterkeeper: 'carry', cooper: 'hammer' };
export const SETTLER_ACT = { endellion: 'knead', sennen: 'saw', wilmet: 'write', beatriz: 'knead', osei: 'coil', dorcas: 'gut', merrick: 'hammer',
  salome: 'hoe', jonah: 'carry', esther: 'write' };

// Who they are (A5): height (0.92..1.06 of the standard 1.79 m), build, age ('young' | 'adult' | 'old') and signature
// pieces. Townsfolk by FOLK id, rescued crew by LOOKS id, settlers by id. Ages follow people-data.js and settlers.js.
export const PERSONA = {
  // Gullhaven
  morwenna: { height: 1.03, build: 'average', age: 'adult', pieces: ['satchel'] },
  tam: { height: 0.95, build: 'sturdy', age: 'old', pieces: ['pipe', 'cane'] },
  jory: { height: 0.97, build: 'sturdy', age: 'adult', pieces: ['apron'] },
  elowen: { height: 1.05, build: 'slight', age: 'adult', pieces: ['apron', 'specs'] },
  piran: { height: 1.04, build: 'sturdy', age: 'adult', pieces: ['apron'] },
  demelza: { height: 0.96, build: 'average', age: 'adult', pieces: [] },
  lamp: { height: 1.06, build: 'slight', age: 'adult', pieces: ['satchel'] },
  tegan: { height: 0.98, build: 'sturdy', age: 'adult', pieces: ['apron'] },
  loveday: { height: 0.94, build: 'average', age: 'adult', pieces: ['shawl'] },
  pasco: { height: 1.02, build: 'sturdy', age: 'adult', pieces: ['apron'] },
  cador: { height: 1.0, build: 'slight', age: 'young', pieces: [] },
  treve: { height: 0.97, build: 'average', age: 'old', pieces: ['pipe'] },
  nance: { height: 1.0, build: 'slight', age: 'young', pieces: [] },
  quayle: { height: 1.01, build: 'slight', age: 'adult', pieces: ['specs', 'satchel'] },
  // rescued crew (people-data.js CREW ages)
  hedra: { height: 0.97, build: 'slight', age: 'young', pieces: [] },
  agnes: { height: 0.93, build: 'average', age: 'old', pieces: ['shawl'] },
  bram: { height: 1.05, build: 'sturdy', age: 'adult', pieces: [] },
  maud: { height: 0.96, build: 'sturdy', age: 'adult', pieces: ['apron'] },
  ansel: { height: 1.02, build: 'slight', age: 'young', pieces: [] },
  cadan: { height: 0.95, build: 'average', age: 'old', pieces: ['specs', 'apron'] },
  hester: { height: 1.0, build: 'sturdy', age: 'adult', pieces: [] },
  iwan: { height: 1.04, build: 'slight', age: 'adult', pieces: [] },
  nell: { height: 0.98, build: 'average', age: 'adult', pieces: ['shawl'] },
  tilda: { height: 0.95, build: 'average', age: 'adult', pieces: ['apron'] },
  peter: { height: 0.99, build: 'sturdy', age: 'old', pieces: ['pipe'] },
  rosa: { height: 1.01, build: 'sturdy', age: 'adult', pieces: ['apron'] },
  // settlers (settlers.js ages)
  endellion: { height: 0.97, build: 'average', age: 'adult', pieces: ['apron'] },
  sennen: { height: 1.03, build: 'slight', age: 'young', pieces: [] },
  wilmet: { height: 1.02, build: 'slight', age: 'adult', pieces: ['specs', 'satchel'] },
  beatriz: { height: 0.94, build: 'sturdy', age: 'adult', pieces: ['apron'] },
  osei: { height: 1.06, build: 'sturdy', age: 'adult', pieces: [] },
  dorcas: { height: 0.96, build: 'average', age: 'adult', pieces: ['apron', 'shawl'] },
  merrick: { height: 1.05, build: 'sturdy', age: 'young', pieces: ['apron'] },
  salome: { height: 0.99, build: 'average', age: 'adult', pieces: [] },
  jonah: { height: 1.0, build: 'slight', age: 'young', pieces: ['satchel'] },
  esther: { height: 0.94, build: 'slight', age: 'old', pieces: ['shawl', 'specs', 'cane'] },
};
// The shape of each face and nose (character.js face.shape, face.nose), where the look does not say. Others: from their colours.
const FACES = {
  morwenna: ['long', 'straight'], tam: ['square', 'broad'], jory: ['round', 'broad'], elowen: ['heart', 'long'], piran: ['square', 'straight'], demelza: ['oval', 'button'], lamp: ['long', 'hook'],
  tegan: ['round', 'button'], loveday: ['heart', 'straight'], pasco: ['square', 'broad'], cador: ['oval', 'long'], treve: ['long', 'hook'], nance: ['round', 'button'], quayle: ['heart', 'long'],
  hedra: ['heart', 'button'], agnes: ['round', 'straight'], bram: ['square', 'straight'], maud: ['round', 'button'], ansel: ['long', 'long'], cadan: ['oval', 'broad'], hester: ['square', 'broad'],
  iwan: ['long', 'hook'], nell: ['oval', 'straight'], tilda: ['heart', 'button'], peter: ['round', 'broad'], rosa: ['oval', 'long'],
  endellion: ['oval', 'button'], sennen: ['long', 'straight'], wilmet: ['heart', 'long'], beatriz: ['round', 'broad'], osei: ['square', 'broad'], dorcas: ['long', 'hook'], merrick: ['square', 'long'],
  salome: ['oval', 'straight'], jonah: ['round', 'button'], esther: ['heart', 'hook'],
};
/** A look with this person's height, build and age fields added (the base look's own fields win where it sets them).
 *  base.tint: colour overrides laid over a named palette (town.js FOLK: pal 'coral' plus their own hair, shirt, ...). */
export function lookOf(id, base = {}) {
  const P = PERSONA[id];
  let look = base;
  if (base.tint) { const { tint, ...rest } = base; look = { ...rest, palette: { ...(typeof rest.palette === 'object' ? rest.palette : PALETTES[rest.palette] ?? {}), ...tint } }; }
  if (!P) return look;
  if (FACES[id]) look = { ...look, face: { shape: FACES[id][0], nose: FACES[id][1], ...(look.face ?? {}) } };
  const pieces = look.pieces ?? P.pieces ?? [], ap = pieces.includes('apron');      // the apron is cloth on the body (character.js), not a board on the hips
  return { kit: false, build: P.build, height: P.height, age: P.age, pace: P.age === 'old' ? TUNE.slowOld : 1, ...(ap ? { apron: PROP_COL.canvas } : null), ...look, pieces: ap ? pieces.filter((k) => k !== 'apron') : pieces };
}

// The oilskin a person puts on in a storm: the same look with a long oilskin coat, a sou'wester and boots.
const OILSKIN = ['#e0b53a', '#d9a62e', '#c99a34', '#3f5a48', '#2f3f4a'];
export function rainLook(look, seed = 0) {
  const pal = typeof look.palette === 'object' ? look.palette : { ...(PALETTES[look.palette] ?? {}) };
  const o = OILSKIN[seed % OILSKIN.length];
  return { ...look, top: 'jacket', sleeve: 'long', hat: 'souwester', feet: 'boot', scarf: false,
    palette: { ...pal, shirt: o, stripe: '#2a2a26', trim: '#2a2a26', hat: o, hatLight: o, hatEdge: '#5a4a20', boot: '#2a2c30' } };
}

// ───────────────────────── poses ─────────────────────────
// The animator's channels (character.js KEYS): the overlay blends from the animator's pose (anim.cur) to the act's.
const KEYS = ['pelvisY', 'pelvisX', 'pitch', 'twist', 'roll', 'spin', 'chX', 'chY', 'chZ', 'nkX', 'nkY', 'nkZ',
  'aLx', 'aLy', 'aLz', 'eL', 'aRx', 'aRy', 'aRz', 'eR', 'lLx', 'lLz', 'kL', 'fL', 'lRx', 'lRz', 'kR', 'fR', 'gL', 'gR'];
const UPPER = new Set(['chX', 'chY', 'chZ', 'nkX', 'nkY', 'nkZ', 'aLx', 'aLy', 'aLz', 'eL', 'aRx', 'aRy', 'aRz', 'eR', 'gL', 'gR']);
const ARM_L = new Set(['aLx', 'aLy', 'aLz', 'eL', 'gL']), ARM_R = new Set(['aRx', 'aRy', 'aRz', 'eR', 'gR']);
const REST = { pelvisY: 0.86, pelvisX: 0, pitch: 0.02, twist: 0, roll: 0, spin: 0, chX: 0.03, chY: 0, chZ: 0, nkX: -0.03, nkY: 0, nkZ: 0,
  aLx: 0.02, aLy: 0, aLz: 0.15, eL: -0.2, aRx: 0.02, aRy: 0, aRz: -0.15, eR: -0.2, lLx: 0, lLz: 0.03, kL: 0.06, fL: -0.02, lRx: 0, lRz: -0.03, kR: 0.06, fR: -0.02, gL: 0, gR: 0 };
const KI = Object.fromEntries(KEYS.map((k, i) => [k, i]));
const rest = (P) => { for (let i = 0; i < KEYS.length; i++) P[i] = REST[KEYS[i]]; return P; };
// sitting with the hips at height y (m above the feet), thighs a little down to the knee, shins to the ground
function sitAt(P, y, s) {
  const hy = y / s;     // the rig is scaled by its height
  P[KI.pelvisY] = hy; P[KI.pitch] = -0.08; P[KI.chX] = 0.12; P[KI.nkX] = -0.02;
  const drop = clamp(hy - 0.4 - 0.07, -0.3, 0.3), th = Math.asin(clamp(drop / 0.4, -0.9, 0.9)) || 0;   // thigh angle below level so the shin stands upright
  P[KI.lLx] = P[KI.lRx] = -(Math.PI / 2 - th); P[KI.kL] = P[KI.kR] = Math.PI / 2 - th; P[KI.fL] = P[KI.fR] = 0.02;
  P[KI.lLz] = 0.14; P[KI.lRz] = -0.14;
  P[KI.aLx] = -0.45; P[KI.aRx] = -0.45; P[KI.eL] = -0.85; P[KI.eR] = -0.85; P[KI.aLz] = 0.12; P[KI.aRz] = -0.12;   // hands on the thighs
}
// Each act: (P, u, p) writes the target channels (P starts at the rest pose); u is the act's own clock in seconds.
// mask: which channels it owns ('full' | 'upper'); props: what it holds or stands at.
export const ACTS = {
  sit: { mask: 'full', props: ['mug'], pose(P, u, p) {
    sitAt(P, TUNE.seatH + 0.08, p.s);
    const sip = sstep((Math.sin(u * 0.55 + p.seed) - 0.75) * 5);       // a sip now and then
    P[KI.aRx] = -0.55 - 0.85 * sip; P[KI.eR] = -1.35 - 0.6 * sip; P[KI.aRz] = -0.05 + 0.25 * sip; P[KI.gR] = 1; P[KI.nkX] = -0.02 - 0.12 * sip;
    P[KI.nkY] = 0.35 * Math.sin(u * 0.21 + p.seed);
  } },
  mend: { mask: 'full', props: ['stool', 'net'], pose(P, u, p) {
    sitAt(P, TUNE.stoolH + 0.08, p.s);
    const k = Math.sin(u * 2.4 + p.seed), pull = Math.max(0, Math.sin(u * 1.2 + p.seed));
    P[KI.pitch] = 0.06; P[KI.chX] = 0.22; P[KI.nkX] = 0.28;
    P[KI.aLx] = -0.75; P[KI.eL] = -1.25; P[KI.aLz] = 0.22; P[KI.gL] = 0.8;
    P[KI.aRx] = -0.7 - 0.12 * k; P[KI.eR] = -1.2 + 0.35 * pull; P[KI.aRz] = -0.25 - 0.15 * pull; P[KI.gR] = 0.9;
  } },
  coil: { mask: 'upper', props: ['coilL'], pose(P, u, p) {
    const a = u * 2.2 + p.seed, k = Math.sin(a);
    P[KI.chX] = 0.12; P[KI.nkX] = 0.3;
    P[KI.aLx] = -0.55; P[KI.eL] = -1.35; P[KI.aLz] = 0.1; P[KI.gL] = 1;
    P[KI.aRx] = -0.5 - 0.45 * (0.5 + 0.5 * k); P[KI.eR] = -1.0 - 0.5 * (0.5 - 0.5 * k); P[KI.aRz] = -0.35 + 0.25 * Math.cos(a); P[KI.gR] = 0.7;
  } },
  saw: { mask: 'full', props: ['trestle', 'saw'], pose(P, u, p) {
    const k = Math.sin(u * 3.3 + p.seed);
    P[KI.pitch] = 0.38; P[KI.chX] = 0.12; P[KI.nkX] = 0.05; P[KI.twist] = -0.12; P[KI.chY] = 0.1;
    P[KI.lLx] = -0.45; P[KI.kL] = 0.55; P[KI.fL] = 0.05; P[KI.lRx] = 0.25; P[KI.kR] = 0.25; P[KI.pelvisY] = 0.8;
    P[KI.aRx] = -0.55 - 0.3 * k; P[KI.eR] = -0.75 + 0.55 * k; P[KI.aRz] = -0.08; P[KI.gR] = 1;
    P[KI.aLx] = -0.95; P[KI.eL] = -0.35; P[KI.aLz] = 0.32; P[KI.gL] = 0.3;
  } },
  sweep: { mask: 'upper', props: ['broom'], pose(P, u, p) {
    const k = Math.sin(u * 1.9 + p.seed);
    P[KI.chX] = 0.2; P[KI.nkX] = 0.18; P[KI.chY] = 0.3 * k;
    P[KI.aRx] = -0.35 - 0.15 * k; P[KI.eR] = -0.9; P[KI.aRz] = -0.05 + 0.15 * k; P[KI.gR] = 1;
    P[KI.aLx] = -0.75 + 0.1 * k; P[KI.eL] = -1.35; P[KI.aLz] = 0.05; P[KI.gL] = 1;
  } },
  gut: { mask: 'full', props: ['fishbox', 'knife', 'fishL'], pose(P, u, p) {
    const k = Math.max(0, Math.sin(u * 2.6 + p.seed));
    P[KI.pitch] = 0.45; P[KI.chX] = 0.18; P[KI.nkX] = 0.1; P[KI.pelvisY] = 0.82;
    P[KI.lLx] = -0.2; P[KI.lRx] = -0.2; P[KI.kL] = 0.3; P[KI.kR] = 0.3; P[KI.fL] = -0.12; P[KI.fR] = -0.12; P[KI.lLz] = 0.12; P[KI.lRz] = -0.12;
    P[KI.aLx] = -0.85; P[KI.eL] = -0.6; P[KI.aLz] = 0.25; P[KI.gL] = 0.9;
    P[KI.aRx] = -0.8 + 0.12 * k; P[KI.eR] = -0.55 - 0.45 * k; P[KI.aRz] = -0.2; P[KI.gR] = 1;
  } },
  write: { mask: 'upper', props: ['book'], pose(P, u, p) {
    const k = Math.sin(u * 7 + p.seed) * 0.5 + 0.5, look = sstep(Math.sin(u * 0.4 + p.seed) * 3);
    P[KI.chX] = 0.08; P[KI.nkX] = 0.42 - 0.45 * look; P[KI.nkY] = 0.25 * look;
    P[KI.aLx] = -0.6; P[KI.eL] = -1.45; P[KI.aLz] = 0.05; P[KI.aLy] = 0.3; P[KI.gL] = 0.6;
    P[KI.aRx] = -0.55 - 0.05 * k; P[KI.eR] = -1.55 + 0.1 * k; P[KI.aRz] = 0.05 + 0.05 * k; P[KI.gR] = 0.9;
  } },
  sketch: { mask: 'upper', props: ['book'], pose(P, u, p) { ACTS.write.pose(P, u * 0.6, p); P[KI.nkX] -= 0.2 * sstep(Math.sin(u * 0.7 + p.seed) * 2); } },
  knead: { mask: 'full', props: ['trestle'], pose(P, u, p) {
    const k = Math.sin(u * 2.4 + p.seed);
    P[KI.pitch] = 0.3 + 0.08 * k; P[KI.chX] = 0.2; P[KI.nkX] = 0.12; P[KI.pelvisY] = 0.84;
    P[KI.lLx] = -0.12; P[KI.kL] = 0.12; P[KI.lRx] = 0.1; P[KI.kR] = 0.1;
    P[KI.aLx] = -0.9 - 0.15 * k; P[KI.eL] = -0.55 + 0.25 * k; P[KI.aLz] = 0.18;
    P[KI.aRx] = -0.9 - 0.15 * k; P[KI.eR] = -0.55 + 0.25 * k; P[KI.aRz] = -0.18;
  } },
  hammer: { mask: 'full', props: ['trestle', 'mallet'], pose(P, u, p) {
    const c = (u * 1.4 + p.seed * 0.3) % 1, up = c < 0.6 ? sstep(c / 0.6) : 1 - sstep((c - 0.6) / 0.1);
    P[KI.pitch] = 0.32; P[KI.chX] = 0.12; P[KI.nkX] = 0.15; P[KI.pelvisY] = 0.83;
    P[KI.lLx] = -0.3; P[KI.kL] = 0.35; P[KI.lRx] = 0.15; P[KI.kR] = 0.2;
    P[KI.aRx] = -0.5 - 1.3 * up; P[KI.eR] = -0.4 - 1.2 * up; P[KI.aRz] = -0.15; P[KI.gR] = 1;
    P[KI.aLx] = -0.9; P[KI.eL] = -0.45; P[KI.aLz] = 0.28; P[KI.gL] = 0.7;
  } },
  hoe: { mask: 'full', props: ['hoe'], pose(P, u, p) {
    const c = (u * 0.9 + p.seed * 0.3) % 1, up = c < 0.55 ? sstep(c / 0.55) : 1 - sstep((c - 0.55) / 0.15);
    P[KI.pitch] = 0.28 - 0.12 * up; P[KI.chX] = 0.15; P[KI.nkX] = 0.2; P[KI.pelvisY] = 0.83;
    P[KI.lLx] = -0.35; P[KI.kL] = 0.35; P[KI.lRx] = 0.2; P[KI.kR] = 0.2;
    P[KI.aRx] = -0.5 - 0.9 * up; P[KI.eR] = -0.8 - 0.4 * up; P[KI.aRz] = -0.05; P[KI.gR] = 1;
    P[KI.aLx] = -0.35 - 0.7 * up; P[KI.eL] = -0.9 - 0.3 * up; P[KI.aLz] = 0.08; P[KI.gL] = 1;
  } },
  haul: { mask: 'full', props: ['line'], pose(P, u, p) {
    const k = Math.sin(u * 2.0 + p.seed), c = Math.cos(u * 2.0 + p.seed);
    P[KI.pitch] = -0.12 + 0.05 * k; P[KI.chX] = 0.0; P[KI.nkX] = -0.05; P[KI.pelvisY] = 0.83;
    P[KI.lLx] = -0.45; P[KI.kL] = 0.35; P[KI.fL] = 0.1; P[KI.lRx] = 0.35; P[KI.kR] = 0.3;
    P[KI.aLx] = -1.2 - 0.35 * k; P[KI.eL] = -0.35 - 0.4 * Math.max(0, c); P[KI.aLz] = 0.05; P[KI.gL] = 1;
    P[KI.aRx] = -1.2 + 0.35 * k; P[KI.eR] = -0.35 - 0.4 * Math.max(0, -c); P[KI.aRz] = -0.05; P[KI.gR] = 1;
  } },
  watch: { mask: 'upper', props: [], pose(P, u, p) {
    const k = sstep(Math.sin(u * 0.3 + p.seed) * 2 + 0.5);
    P[KI.nkX] = -0.08; P[KI.nkY] = 0.5 * Math.sin(u * 0.17 + p.seed); P[KI.chY] = 0.1 * Math.sin(u * 0.17 + p.seed);
    P[KI.aRx] = -2.35 * k + 0.02 * (1 - k); P[KI.eR] = -1.95 * k - 0.2 * (1 - k); P[KI.aRz] = -0.15 + 0.25 * k; P[KI.gR] = 0;   // a hand to shade the eyes
    P[KI.aLx] = 0.25; P[KI.eL] = -0.25; P[KI.aLz] = 0.05; P[KI.aLy] = -0.4;   // the other behind the back
  } },
  pipe: { mask: 'upper', props: ['pipeHand'], pose(P, u, p) {
    const puff = sstep((Math.sin(u * 0.45 + p.seed) - 0.3) * 3);
    P[KI.chX] = 0.0; P[KI.nkX] = -0.06 - 0.06 * puff; P[KI.nkY] = 0.3 * Math.sin(u * 0.13 + p.seed);
    P[KI.aRx] = -0.45 - 0.55 * puff; P[KI.eR] = -1.2 - 0.85 * puff; P[KI.aRz] = 0.05 + 0.25 * puff; P[KI.gR] = 0.8;
    P[KI.aLx] = 0.2; P[KI.eL] = -0.3; P[KI.aLy] = -0.4; P[KI.aLz] = 0.05;
  } },
  lamp: { mask: 'full', props: ['ladderUp', 'taper'], pose(P, u, p) {
    const k = Math.sin(u * 1.1 + p.seed);
    P[KI.pitch] = -0.08; P[KI.chX] = -0.12; P[KI.nkX] = -0.45;
    P[KI.aRx] = -2.55 - 0.08 * k; P[KI.eR] = -0.35; P[KI.aRz] = -0.08; P[KI.gR] = 1;
    P[KI.aLx] = -2.25 + 0.06 * k; P[KI.eL] = -0.55; P[KI.aLz] = 0.1; P[KI.gL] = 1;
  } },
  talk: { mask: 'upper', props: [], pose(P, u, p) {
    // talking with the hands: one hand and then the other comes up and opens, a nod on the beat
    const a = u * 1.6 + p.seed, L = sstep(Math.sin(a) * 1.6), R = sstep(Math.sin(a * 0.8 + 2.1) * 1.6), nod = Math.sin(u * 4.1) * 0.5 + 0.5;
    P[KI.nkX] = -0.02 + 0.06 * nod; P[KI.nkY] = 0.12 * Math.sin(u * 0.9);
    P[KI.chY] = 0.08 * (R - L);
    P[KI.aRx] = -0.25 - 0.55 * R; P[KI.eR] = -0.4 - 1.0 * R; P[KI.aRz] = -0.25 - 0.15 * R; P[KI.aRy] = 0.4 * R;
    P[KI.aLx] = -0.2 - 0.4 * L; P[KI.eL] = -0.35 - 0.9 * L; P[KI.aLz] = 0.25 + 0.12 * L; P[KI.aLy] = -0.4 * L;
  } },
  listen: { mask: 'upper', props: [], pose(P, u, p) {
    const nod = sstep((Math.sin(u * 0.9 + p.seed) - 0.6) * 4);
    P[KI.nkX] = 0.02 + 0.12 * nod; P[KI.nkZ] = 0.08 * Math.sin(u * 0.3 + p.seed);
    P[KI.aLx] = 0.18; P[KI.aRx] = 0.18; P[KI.eL] = -0.45; P[KI.eR] = -0.45; P[KI.aLy] = -0.45; P[KI.aRy] = 0.45; P[KI.aLz] = 0.08; P[KI.aRz] = -0.08;   // hands clasped behind
  } },
  carry: { mask: 'upper', props: ['basket'], pose(P, u, p) { ACTS.basket.pose(P, u, p); } },
  // the town's day (town-day.js): a midday bowl on a bench, a hand raised in greeting, and what people do over a big fish or a fine boat
  eat: { mask: 'full', props: ['bowl', 'spoon'], pose(P, u, p) {
    sitAt(P, TUNE.seatH + 0.08, p.s);
    const c = (u * 0.42 + p.seed * 0.3) % 1, up = sstep(c < 0.3 ? c / 0.3 : c < 0.45 ? 1 : 1 - (c - 0.45) / 0.3);   // the spoon to the mouth, held there, down again
    P[KI.chX] = 0.2; P[KI.nkX] = 0.24 - 0.12 * up;
    P[KI.aLx] = -0.4; P[KI.aLy] = -0.6; P[KI.eL] = -1.3; P[KI.aLz] = 0.2; P[KI.gL] = 0.7;                       // the bowl in the left hand, over the lap
    P[KI.aRx] = -0.45 - 0.5 * up; P[KI.aRy] = 0.55 - 0.2 * up; P[KI.eR] = -1.35 - 0.8 * up; P[KI.aRz] = -0.2; P[KI.gR] = 0.9;
  } },
  // behind a stall's counter (island-stalls.js): setting the goods straight from one end to the other, and a rest with both hands on the board
  tend: { mask: 'upper', props: [], pose(P, u, p) {
    const a = u * 0.62 + p.seed, x = Math.sin(a), k = Math.sin(u * 2.7 + p.seed), pick = sstep(Math.sin(u * 1.35 + p.seed) * 2);
    P[KI.chX] = 0.2; P[KI.chY] = 0.34 * x; P[KI.nkX] = 0.24; P[KI.nkY] = 0.22 * x; P[KI.chZ] = -0.04 * x;
    P[KI.aRx] = -0.6 - 0.16 * k * (1 - pick) - 0.12 * pick; P[KI.eR] = -0.78 - 0.3 * pick; P[KI.aRz] = -0.12 - 0.14 * Math.max(0, -x); P[KI.gR] = 0.35 + 0.5 * pick;
    P[KI.aLx] = -0.58 + 0.14 * k * pick; P[KI.eL] = -0.8 - 0.12 * k; P[KI.aLz] = 0.12 + 0.14 * Math.max(0, x); P[KI.gL] = 0.4 + 0.3 * (1 - pick);
  } },
  lean: { mask: 'upper', props: [], pose(P, u, p) {
    const b = Math.sin(u * 0.5 + p.seed);
    P[KI.chX] = 0.24; P[KI.chZ] = 0.05 * b; P[KI.nkX] = -0.1; P[KI.nkY] = 0.4 * Math.sin(u * 0.27 + p.seed); P[KI.nkZ] = -0.04 * b;
    P[KI.aRx] = P[KI.aLx] = -0.62; P[KI.eR] = P[KI.eL] = -0.42; P[KI.aRz] = -0.3 - 0.02 * b; P[KI.aLz] = 0.3 - 0.02 * b; P[KI.gR] = P[KI.gL] = 0.25;
  } },
  wave: { mask: 'upper', props: [], pose(P, u, p) {
    const k = Math.sin(u * 8.5);
    P[KI.chX] = -0.02; P[KI.nkX] = -0.06; P[KI.nkZ] = 0.06; P[KI.chZ] = 0.04;
    P[KI.aRx] = -0.2; P[KI.aRy] = -1.6; P[KI.aRz] = -1.6; P[KI.eR] = -1.6 + 0.3 * k; P[KI.gR] = 0;      // the elbow out to the side, the forearm up and swinging
  } },
  point: { mask: 'upper', props: [], pose(P, u, p) {
    const k = sstep(Math.sin(u * 0.9 + p.seed) * 2 + 1.2);      // the arm out, dropped and out again
    P[KI.chX] = 0.06; P[KI.chY] = 0.18 * k; P[KI.nkX] = 0.04;
    P[KI.aRx] = -0.35 - 0.95 * k; P[KI.eR] = -0.5 + 0.42 * k; P[KI.aRz] = -0.12; P[KI.gR] = 0.55;
    P[KI.aLx] = 0.02; P[KI.eL] = -0.3; P[KI.aLz] = 0.16;
  } },
  clap: { mask: 'upper', props: [], pose(P, u, p) {
    const k = Math.abs(Math.sin(u * 8 + p.seed));
    P[KI.chX] = 0.02; P[KI.nkX] = -0.04 + 0.04 * Math.sin(u * 2.1);
    P[KI.aLx] = P[KI.aRx] = -0.85; P[KI.eL] = P[KI.eR] = -1.15; P[KI.aLz] = 0.02 + 0.3 * k; P[KI.aRz] = -0.02 - 0.3 * k; P[KI.aLy] = -0.42 + 0.45 * k; P[KI.aRy] = 0.42 - 0.45 * k;
  } },
  cheer: { mask: 'upper', props: [], pose(P, u, p) {
    const k = 0.5 + 0.5 * Math.sin(u * 6 + p.seed);
    P[KI.chX] = -0.1; P[KI.nkX] = -0.14;
    P[KI.aLx] = P[KI.aRx] = 0; P[KI.aLy] = 1.6; P[KI.aRy] = -1.6; P[KI.aLz] = 2.3 + 0.3 * k; P[KI.aRz] = -2.3 - 0.3 * k; P[KI.eL] = P[KI.eR] = -0.4 - 0.5 * (1 - k); P[KI.gL] = P[KI.gR] = 0.8;
  } },
};
// Layers over the walk and the stand (one arm, or an added lean): what is carried, a lantern, a stoop, a hunch in the rain.
const LAYERS = {
  lantern: { arm: 'L', props: ['lantern', 'glow'], pose(P) { P[KI.aLx] = -0.32; P[KI.eL] = -1.05; P[KI.aLz] = 0.16; P[KI.aLy] = 0; P[KI.gL] = 1; } },
  basket: { arm: 'L', props: ['basket'], pose(P) { P[KI.aLx] = -0.05; P[KI.eL] = -1.5; P[KI.aLz] = 0.42; P[KI.aLy] = 0.2; P[KI.gL] = 0.7; } },
  bucket: { arm: 'R', props: ['bucket'], pose(P) { P[KI.aRx] = 0.0; P[KI.eR] = -0.12; P[KI.aRz] = -0.32; P[KI.gR] = 1; } },
  coilL: { arm: 'L', props: ['coilShoulder'], pose(P) { P[KI.aLx] = -0.25; P[KI.eL] = -1.9; P[KI.aLz] = 0.3; P[KI.gL] = 1; } },
  ladder: { arm: 'R', props: ['ladderCarry'], pose(P) { P[KI.aRx] = -0.55; P[KI.eR] = -2.15; P[KI.aRz] = -0.2; P[KI.gR] = 1; } },
  cane: { arm: 'R', props: ['cane'], pose(P, u) { P[KI.aRx] = -0.3 - 0.05 * Math.sin(u); P[KI.eR] = -0.35; P[KI.aRz] = -0.18; P[KI.gR] = 1; } },
};
ACTS.basket = { mask: 'upper', props: ['basket'], pose(P, u, p) { LAYERS.basket.pose(P, u, p); } };

// ───────────────────────── props ─────────────────────────
// Each kind is one InstancedMesh for every person in the scene (one draw call, drawn only while one is in use).
// at: 'R' / 'L' (the grip point of that hand), 'head', 'chest', 'pelvis': fixed to that bone; 'hangR' / 'hangL': hangs
// upright from that hand (a lantern, a basket, a bucket, a cane); 'ground': stands on the ground in front of the person.
const C = (h) => new THREE.Color(h);
const PROP_COL = { wood: '#8a6440', woodD: '#5b4030', woodL: '#b48a5a', rope: '#d2bf8a', net: '#6f7a5a', cork: '#d9a23a', iron: '#3a3c40', brass: '#c9a14a',
  glass: '#ffd58a', fish: '#a9c6cf', canvas: '#e6dcc4', leather: '#6b4a32', straw: '#d8b46a', tin: '#9aa4a8', clay: '#b8734a', blade: '#c7ccd0', paper: '#efe6cc' };
function solid(list) {
  // list of [geometry, colour, matrix]: one non-indexed geometry with vertex colours
  let n = 0; const parts = list.map(([g, col, m]) => { const q = g.index ? g.toNonIndexed() : g; q.applyMatrix4(m); n += q.attributes.position.count; return [q, C(PROP_COL[col] ?? col)]; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), cl = new Float32Array(n * 3); let o = 0;
  for (const [q, c] of parts) {
    const P = q.attributes.position.array, N = q.attributes.normal.array, k = q.attributes.position.count;
    pos.set(P, o * 3); nor.set(N, o * 3);
    for (let i = 0; i < k; i++) { cl[(o + i) * 3] = c.r; cl[(o + i) * 3 + 1] = c.g; cl[(o + i) * 3 + 2] = c.b; }
    o += k; q.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
  g.computeBoundingSphere();
  return g;
}
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0, r1, h, n = 6) => new THREE.CylinderGeometry(r0, r1, h, n, 1);
const PROPS = {
  // in the hands
  net: { at: 'L', geo: () => solid([[box(0.5, 0.02, 0.36), 'net', M(-0.12, -0.08, 0.08, 0.2, 0, 0.35)], [box(0.36, 0.05, 0.08), 'net', M(-0.3, -0.18, 0.1, 0, 0, 0.9)], [box(0.05, 0.05, 0.05), 'cork', M(0.1, -0.02, 0.2)], [box(0.05, 0.05, 0.05), 'cork', M(-0.3, -0.1, 0.22)]]) },
  coilL: { at: 'L', geo: () => solid([[new THREE.TorusGeometry(0.13, 0.03, 4, 10), 'rope', M(0, -0.04, 0.0, 0, Math.PI / 2, 0)], [new THREE.TorusGeometry(0.11, 0.025, 4, 10), 'rope', M(0.03, -0.04, 0.0, 0, Math.PI / 2, 0.1)]]) },
  coilShoulder: { at: 'chest', geo: () => solid([[new THREE.TorusGeometry(0.19, 0.035, 4, 12), 'rope', M(0.17, 0.2, 0.0, 0, Math.PI / 2, 0.35)]]) },
  saw: { at: 'R', geo: () => solid([[box(0.05, 0.11, 0.1), 'wood', M(0, 0, 0)], [box(0.008, 0.55, 0.12), 'blade', M(0, -0.34, 0.03)]]) },
  broom: { at: 'R', geo: () => solid([[cyl(0.017, 0.017, 1.5), 'woodL', M(0, -0.55, 0)], [cyl(0.05, 0.11, 0.26, 7), 'straw', M(0, -1.38, 0)]]) },
  hoe: { at: 'R', geo: () => solid([[cyl(0.017, 0.017, 1.45), 'woodL', M(0, -0.5, -0.12, -0.25, 0, 0)], [box(0.18, 0.012, 0.13), 'iron', M(0, -1.2, -0.36, -0.25, 0, 0)]]) },
  knife: { at: 'R', geo: () => solid([[box(0.025, 0.1, 0.025), 'wood', M(0, -0.02, 0)], [box(0.006, 0.13, 0.03), 'blade', M(0, -0.13, 0)]]) },
  fishL: { at: 'L', geo: () => solid([[new THREE.SphereGeometry(0.06, 6, 4), 'fish', M(0, -0.14, 0).multiply(new THREE.Matrix4().makeScale(0.6, 2.6, 0.8))], [box(0.005, 0.06, 0.07), 'fish', M(0, 0.02, 0)]]) },
  mallet: { at: 'R', geo: () => solid([[cyl(0.016, 0.016, 0.32), 'woodL', M(0, 0, 0.08, Math.PI / 2, 0, 0)], [cyl(0.05, 0.05, 0.16, 7), 'wood', M(0, 0, 0.25, 0, 0, Math.PI / 2)]]) },
  book: { at: 'L', geo: () => solid([[box(0.2, 0.035, 0.27), 'leather', M(-0.05, 0.03, 0.04, 0, 0, 0.2)], [box(0.19, 0.04, 0.25), 'paper', M(-0.05, 0.05, 0.04, 0, 0, 0.2)]]) },
  taper: { at: 'R', geo: () => solid([[cyl(0.015, 0.012, 1.5), 'woodL', M(0, -0.55, 0)], [box(0.03, 0.06, 0.03), 'brass', M(0, -1.3, 0.02)]]) },
  mug: { at: 'R', geo: () => solid([[cyl(0.04, 0.036, 0.1, 7), 'tin', M(0.0, 0.0, 0.0, Math.PI / 2, 0, 0)], [box(0.015, 0.015, 0.05), 'tin', M(0.05, 0, 0)]]) },
  bowl: { at: 'hangL', geo: () => solid([[cyl(0.085, 0.045, 0.06, 9), 'canvas', M(-0.02, 0.05, 0.02)], [cyl(0.074, 0.074, 0.008, 9), 'clay', M(-0.02, 0.079, 0.02)]]) },
  spoon: { at: 'R', geo: () => solid([[box(0.012, 0.012, 0.17), 'woodL', M(0, 0, 0.08)], [box(0.03, 0.012, 0.045), 'woodL', M(0, 0, 0.17)]]) },
  pipeHand: { at: 'R', geo: () => solid([[cyl(0.006, 0.006, 0.16, 4), 'woodD', M(0, 0, 0.06, Math.PI / 2, 0, 0)], [cyl(0.018, 0.014, 0.04, 6), 'woodD', M(0, 0.02, 0.14)]]) },
  line: { at: 'R', geo: () => solid([[cyl(0.012, 0.012, 1.4, 4), 'rope', M(0, -0.45, 0.6, 0.85, 0, 0)]]) },
  // hanging upright from a hand
  lantern: { at: 'hangL', geo: () => solid([[new THREE.TorusGeometry(0.05, 0.006, 3, 8, Math.PI), 'iron', M(0, -0.02, 0, 0, 0, Math.PI)], [cyl(0.06, 0.065, 0.03, 6), 'iron', M(0, -0.08, 0)], [cyl(0.05, 0.05, 0.13, 6), 'glass', M(0, -0.16, 0)], [cyl(0.07, 0.07, 0.025, 6), 'iron', M(0, -0.235, 0)]]) },
  glow: { at: 'hangL', glow: true, geo: () => new THREE.SphereGeometry(0.075, 8, 6).translate(0, -0.16, 0) },
  basketR: { at: 'hangR', geo: (...a) => PROPS.basket.geo(...a) },
  basket: { at: 'hangL', geo: () => solid([[cyl(0.17, 0.13, 0.18, 8), 'straw', M(0, -0.2, 0.0)], [new THREE.TorusGeometry(0.15, 0.012, 3, 8, Math.PI), 'straw', M(0, -0.12, 0, 0, Math.PI / 2, 0)], [cyl(0.15, 0.15, 0.02, 8), 'fish', M(0, -0.1, 0)]]) },
  bucket: { at: 'hangR', geo: () => solid([[cyl(0.14, 0.11, 0.24, 8), 'wood', M(0, -0.2, 0.0)], [new THREE.TorusGeometry(0.13, 0.008, 3, 8, Math.PI), 'iron', M(0, -0.08, 0)], [cyl(0.13, 0.13, 0.01, 8), '#4a7a8a', M(0, -0.1, 0)]]) },
  cane: { at: 'hangR', geo: () => solid([[cyl(0.014, 0.012, 0.9, 5), 'woodD', M(0.0, -0.42, 0.04, 0.08, 0, 0)], [cyl(0.02, 0.02, 0.09, 5), 'woodD', M(0, 0.02, 0.02, Math.PI / 2, 0, 0)]]) },
  ladderCarry: { at: 'chest', geo: () => solid([[box(0.04, 0.05, 2.4), 'woodL', M(-0.25, 0.36, 0.25, 0.25, 0, 0)], [box(0.04, 0.05, 2.4), 'woodL', M(-0.25, 0.47, 0.22, 0.25, 0, 0)], ...[-0.9, -0.5, -0.1, 0.3, 0.7, 1.1].map((z) => [box(0.03, 0.13, 0.03), 'wood', M(-0.25, 0.42 - z * 0.25, 0.24 + z)])]) },
  // worn
  specs: { at: 'eyes', geo: () => solid([[new THREE.TorusGeometry(0.022, 0.004, 3, 8), 'brass', M(0.045, 0, 0)], [new THREE.TorusGeometry(0.022, 0.004, 3, 8), 'brass', M(-0.045, 0, 0)], [box(0.03, 0.004, 0.004), 'brass', M(0, 0.004, 0)]]) },
  pipe: { at: 'mouth', geo: () => solid([[cyl(0.006, 0.006, 0.13, 4), 'woodD', M(-0.03, -0.02, 0.06, Math.PI / 2 + 0.35, 0, 0)], [cyl(0.02, 0.015, 0.045, 6), 'woodD', M(-0.03, -0.035, 0.13)]]) },
  apron: { at: 'pelvis', geo: () => solid([[box(0.3, 0.56, 0.02), 'canvas', M(0, -0.2, 0.15, -0.08, 0, 0)], [box(0.34, 0.03, 0.03), 'leather', M(0, 0.07, 0.14)]]) },
  shawl: { at: 'chest', geo: () => solid([[box(0.46, 0.05, 0.3), '#7a5a6a', M(0, 0.3, -0.02, 0.1, 0, 0)], [box(0.42, 0.3, 0.03), '#7a5a6a', M(0, 0.15, -0.14, -0.1, 0, 0)], [box(0.12, 0.2, 0.03), '#6a4a5a', M(0, 0.2, 0.15, 0.1, 0, 0)]]) },
  satchel: { at: 'pelvis', geo: () => solid([[box(0.07, 0.22, 0.2), 'leather', M(0.2, -0.02, -0.02)], [box(0.075, 0.08, 0.2), '#5a3a26', M(0.2, 0.07, -0.02)]]) },
  // on the ground in front of the person
  stool: { at: 'ground', geo: () => solid([[cyl(0.17, 0.17, 0.05, 8), 'wood', M(0, TUNE.stoolH - 0.025, -0.05)], ...[0, 1, 2].map((i) => [cyl(0.02, 0.025, TUNE.stoolH, 4), 'woodD', M(Math.sin(i * 2.1) * 0.11, TUNE.stoolH / 2, -0.05 + Math.cos(i * 2.1) * 0.11)])]) },
  trestle: { at: 'ground', geo: () => solid([[box(0.9, 0.05, 0.3), 'woodL', M(0, 0.72, 0.62)], ...[-1, 1].flatMap((sx) => [[box(0.05, 0.72, 0.05), 'woodD', M(sx * 0.35, 0.36, 0.52, 0.12, 0, 0)], [box(0.05, 0.72, 0.05), 'woodD', M(sx * 0.35, 0.36, 0.72, -0.12, 0, 0)]])]) },
  fishbox: { at: 'ground', geo: () => solid([[box(0.6, 0.5, 0.4), 'wood', M(0, 0.25, 0.55)], [box(0.56, 0.02, 0.36), '#8aa8b0', M(0, 0.5, 0.55)], [box(0.22, 0.05, 0.08), 'fish', M(0.1, 0.53, 0.55, 0, 0.3, 0)]]) },
  ladderUp: { at: 'ground', geo: () => solid([[box(0.04, 3.1, 0.05), 'woodL', M(0.2, 1.5, 0.55, -0.2, 0, 0)], [box(0.04, 3.1, 0.05), 'woodL', M(-0.2, 1.5, 0.55, -0.2, 0, 0)], ...[0.3, 0.7, 1.1, 1.5, 1.9, 2.3, 2.7].map((y) => [box(0.4, 0.03, 0.03), 'wood', M(0, y, 0.55 + 0.2 * (y - 1.5))])]) },
};
export const PROP_KINDS = Object.keys(PROPS);
for (const k in ACTS) ACTS[k].ground = ACTS[k].props.some((q) => PROPS[q].at === 'ground');   // it stands at something on the ground
const LAYER_NAMES = Object.keys(LAYERS);
// the options of one step, reused (no allocations per frame): see step()
const OPT = { near: true, dist: 0, gy: 0, carry: null, hasGround: false, gx: 0, gz: 0, gyaw: 0, outdoors: true, visible: true, noLantern: false };
function opt(dist, gy, visible) { OPT.near = true; OPT.dist = dist; OPT.gy = gy; OPT.carry = null; OPT.hasGround = false; OPT.outdoors = true; OPT.visible = visible; OPT.noLantern = false; return OPT; }
const towardL = (L, k, on, dt) => { L[k] += ((on ? 1 : 0) - L[k]) * Math.min(1, dt * 4); if (L[k] < 0.002) L[k] = 0; };

// ───────────────────────── the system ─────────────────────────
const systems = new WeakMap();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const env = () => { const w = globalThis.__tw?.weather?.state; return { rain: w ? +w.rain || 0 : 0, storm: w ? (w.kind === 'storm' ? 1 : +w.storm || 0) : 0, night: SHARED.night ? SHARED.night.value : 0 }; };
const ENV = { rain: 0, storm: 0, night: 0, at: -1 };   // read once a frame

export function folkActs(scene) {
  let sys = systems.get(scene);
  if (!sys) { sys = createSystem(scene); systems.set(scene, sys); }
  return sys;
}

function createSystem(scene) {
  const people = new Set();
  const meshes = {};
  let restyleAt = 0, frame = 1, stepped = false;
  const now = () => (globalThis.performance ? performance.now() : Date.now()) / 1000;
  const mat = makeToonMaterial({ vertexColors: true, key: 'folk-props' });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffc46a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
  function kindMesh(kind) {
    let K = meshes[kind]; if (K) return K;
    const def = PROPS[kind], geo = def.geo();
    const im = new THREE.InstancedMesh(geo, def.glow ? glowMat : mat, TUNE.maxPeople);
    im.name = 'folk-' + kind; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; im.count = 0; im.visible = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < TUNE.maxPeople; i++) im.setMatrixAt(i, ZERO);
    scene.add(im);
    K = meshes[kind] = { im, free: [], used: 0, shown: 0, dirty: false, tris: (geo.attributes.position.count / 3) | 0 };
    for (let i = TUNE.maxPeople - 1; i >= 0; i--) K.free.push(i);
    return K;
  }
  // contact shadows: a disc darkest in the middle, one instanced mesh for everybody
  const shadowGeo = (() => {
    const n = 14, pos = [], cl = [];
    for (let i = 0; i < n; i++) {
      const a0 = i / n * TAU, a1 = (i + 1) / n * TAU;
      pos.push(0, 0, 0, Math.sin(a0), 0, Math.cos(a0), Math.sin(a1), 0, Math.cos(a1));   // (wound to face up: the other way round nobody ever saw one)
      cl.push(0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 4));
    g.computeBoundingSphere(); return g;
  })();
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x1a1410, vertexColors: true, transparent: true, depthWrite: false, opacity: TUNE.shadowA, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  shadowMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.a = opacity * vColor.a * vColor.a;\n diffuseColor.rgb = vec3(0.1, 0.08, 0.07);'); };
  const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, TUNE.maxPeople);
  shadows.name = 'folk-shadows'; shadows.frustumCulled = false; shadows.castShadow = false; shadows.receiveShadow = false; shadows.renderOrder = 1; shadows.count = 0;
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const shFree = []; for (let i = TUNE.maxPeople - 1; i >= 0; i--) shFree.push(i);
  for (let i = 0; i < TUNE.maxPeople; i++) shadows.setMatrixAt(i, ZERO);
  scene.add(shadows);
  // Anybody not stepped since the last picture (their island unloaded, their module dropped them) loses props and shadow.
  // Nothing is hidden while nobody at all is stepped (the game frozen for a photo or a test).
  // (its count follows the highest slot drawn, see draw(): it stood at 0, so nothing was ever sent (upTo) or drawn. It is in the draw
  // list, not culled, while anybody is drawn, so the frame's hook below runs; hidden, and no call at all, when nobody is near.)
  shadows.visible = false;
  shadows.onBeforeRender = () => {
    if (stepped) { for (const p of people) if (p.drawn && p.mark !== frame) hide(p); frame++; stepped = false; }
    let any = false; for (const p of people) if (p.drawn) { any = true; break; }
    if (!any) shadows.visible = false;
    shadowMat.opacity = TUNE.shadowA * (1 - (1 - TUNE.shadowNight) * ENV.night);
  };

  function add(rig, anim, o = {}) {
    const look = o.look ?? {}, persona = PERSONA[o.id] ?? null;
    const s0 = rig.root.scale.x;
    const height = look.height ?? persona?.height ?? 1;
    if (rig.height == null && height !== 1) rig.root.scale.multiplyScalar(height);   // until the rig carries a height of its own
    const p = {
      rig, anim, look, kind: o.kind ?? 'town', id: o.id ?? '', seed: (o.seed ?? 0) * 1.7 + 0.3, s: rig.root.scale.x,
      age: look.age ?? persona?.age ?? 'adult', pieces: (look.pieces ?? persona?.pieces ?? []).slice(), child: s0 < 0.8,
      act: null, want: null, w: 0, u: 0, layers: { lantern: 0, basket: 0, bucket: 0, coilL: 0, ladder: 0, cane: 0 }, stoop: 0, hunch: 0,
      slots: {}, sh: shFree.length ? shFree.pop() : -1, drawn: false, lastT: 0, gear: false, gearWant: false, ground: null, groundBuf: { x: 0, y: 0, z: 0, yaw: 0 }, on: {},
      gx: 0, gz: 0, tx: Infinity, tz: 0,   // the town only: the ground's slope under them (the shadow lies on it), and where it was read
      lookY: 0, nod: 0,     // the town only (town-day.js): the head turned to somebody (rad), a nod (0..1)
      P: new Float32Array(KEYS.length), A: new Float32Array(KEYS.length), S: o.S ?? null, native: animatorActs(anim) && !!o.S,
    };
    if (p.pieces.includes('cane')) p.cane = true;
    // the townsfolk do not wear the player's fishing kit: the creel goes (its bone scales away; the strap and knife are charbody's)
    p.noKit = o.kit === false || look.kit === false;
    if (p.noKit && rig.parts?.creel) rig.parts.creel.scale.setScalar(1e-5);
    p.eyesOff = rig.parts?.eyes ? rig.parts.eyes.position.clone().add(new THREE.Vector3(0, 0.017, 0.035)) : new THREE.Vector3(0, 0.142, 0.135);
    p.mouthOff = rig.parts?.mouth ? rig.parts.mouth.position.clone().add(new THREE.Vector3(0, 0, 0.01)) : new THREE.Vector3(0, 0.06, 0.13);
    people.add(p);
    return p;
  }
  function remove(p) {
    if (!p || !people.has(p)) return;
    hide(p);
    for (const k in p.slots) { const K = meshes[k]; K.free.push(p.slots[k]); K.used--; }
    if (p.sh >= 0) shFree.push(p.sh);
    people.delete(p);
  }
  function hide(p) {
    for (const k in p.slots) { const K = meshes[k]; if (p.on?.[k]) { K.im.setMatrixAt(p.slots[k], ZERO); upTo(K.im.instanceMatrix, K.im.count); K.shown--; p.on[k] = false; if (K.shown <= 0) { K.shown = 0; K.im.visible = false; } } }
    if (p.sh >= 0 && p.drawn) { shadows.setMatrixAt(p.sh, ZERO); upTo(shadows.instanceMatrix, shadows.count); }
    p.drawn = false;
  }
  const slot = (p, kind) => {
    let i = p.slots[kind]; if (i != null) return i;
    const K = kindMesh(kind); if (!K.free.length) return -1;
    i = p.slots[kind] = K.free.pop(); K.used++; K.im.count = Math.max(K.im.count, i + 1);
    return i;
  };
  function envNow() {
    if (ENV.at !== frame) { const e = env(); ENV.rain = e.rain; ENV.storm = e.storm; ENV.night = e.night; ENV.at = frame; }
    return ENV;
  }

  // ---- the overlay: blend the animator's pose toward the act and the layers, then write the bones (character.js mapping)
  function pose(p, dt) {
    const rig = p.rig, cur = p.anim?.cur; if (!cur || p.noPose) return;   // noPose: the body belongs to someone else (crew-stations.js aboard)
    let busy = p.stoop > 0.001 || p.hunch > 0.001 || (p.act && p.w > 0.001); for (let i = 0; i < LAYER_NAMES.length; i++) if (p.layers[LAYER_NAMES[i]] > 0.001) busy = true;
    if (!busy) return;     // nothing to add: the animator's pose stands (and whatever the caller set after it)
    const A = p.A, P = p.P;
    for (let i = 0; i < KEYS.length; i++) A[i] = cur[KEYS[i]] ?? REST[KEYS[i]];
    const act = p.act && ACTS[p.act], own = act && p.w > 0.001 && !(p.native && NATIVE[p.act]), full = own && act.mask === 'full';
    if (own) {
      rest(P); act.pose(P, p.u, p);
      const w = sstep(p.w);
      for (let i = 0; i < KEYS.length; i++) { const k = KEYS[i]; if (act.mask === 'full' || UPPER.has(k)) A[i] += (P[i] - A[i]) * w; }
    }
    for (let li = 0; li < LAYER_NAMES.length; li++) {
      const name = LAYER_NAMES[li], lw = p.layers[name]; if (lw < 0.001 || (p.native && NATIVE_LAYER[name])) continue;
      const L = LAYERS[name], set = L.arm === 'L' ? ARM_L : ARM_R;
      rest(P); L.pose(P, p.u, p);
      const w = sstep(lw) * (act && p.w > 0.5 ? 0 : 1);
      for (let i = 0; i < KEYS.length; i++) if (set.has(KEYS[i])) A[i] += (P[i] - A[i]) * w;
    }
    if (p.stoop > 0.001) { const w = p.stoop * (act && act.mask === 'full' ? 0.4 : 1); if (full) { A[KI.chX] += 0.2 * w; A[KI.pitch] += 0.08 * w; } else A[KI.chX] += 0.28 * w; A[KI.nkX] -= 0.2 * w; }
    if (p.hunch > 0.001 && !p.native) { const w = p.hunch; A[KI.chX] += 0.14 * w; A[KI.nkX] += 0.12 * w; A[KI.aLz] -= 0.08 * w; A[KI.aRz] += 0.08 * w; A[KI.eL] -= 0.4 * w; A[KI.eR] -= 0.4 * w; }
    if (full) {   // (an act of the arms alone leaves the hips and legs as the animator planted them, footplant.js)
      rig.pelvis.position.set(A[KI.pelvisX], A[KI.pelvisY], 0); rig.pelvis.rotation.set(A[KI.pitch], A[KI.twist], A[KI.roll]);
      if (A[KI.spin] !== 0) rig.pelvis.rotateY(A[KI.spin]);
    }
    rig.chest.rotation.set(A[KI.chX], A[KI.chY], A[KI.chZ]);
    rig.neck.rotation.set(A[KI.nkX] * 0.4, A[KI.nkY] * 0.4, A[KI.nkZ] * 0.4); rig.head.rotation.set(A[KI.nkX] * 0.6, A[KI.nkY] * 0.6, A[KI.nkZ] * 0.6);
    rig.L.sh.rotation.set(A[KI.aLx], A[KI.aLy], A[KI.aLz]); rig.R.sh.rotation.set(A[KI.aRx], A[KI.aRy], A[KI.aRz]);
    rig.L.el.rotation.x = A[KI.eL]; rig.R.el.rotation.x = A[KI.eR];
    if (full) {
      rig.LL.hip.rotation.set(A[KI.lLx], 0, A[KI.lLz]); rig.RL.hip.rotation.set(A[KI.lRx], 0, A[KI.lRz]);
      rig.LL.knee.rotation.x = A[KI.kL]; rig.RL.knee.rotation.x = A[KI.kR];
      rig.LL.foot.rotation.set(A[KI.fL], 0, 0); rig.RL.foot.rotation.set(A[KI.fR], 0, 0);
      plantLegs(rig, p.S);
    }
    if (rig.setGrip) { rig.setGrip('L', A[KI.gL]); rig.setGrip('R', A[KI.gR]); }
    if (rig.face) rig.face.talk = p.act === 'talk' ? p.w : 0;     // the talk loop (charanim's B4) reads this when it lands
  }

  // Both soles flat on what is under them (S.ground, or the level of the root), the hips and the feet's places as the act has them.
  const _f = new THREE.Vector3(), _pq = new THREE.Quaternion(), _pe = new THREE.Euler();
  function plantLegs(rig, S) {
    const root = rig.root, k = root.scale.y || 1, D = rig.dims, ground = S && (S.ground || S.sole), base = root.position.y; root.updateWorldMatrix(true, false); rig.pelvis.updateWorldMatrix(false, false);
    for (let i = 0; i < 2; i++) {
      const leg = i ? rig.RL : rig.LL; leg.foot.updateWorldMatrix(true, false); _f.setFromMatrixPosition(leg.foot.matrixWorld);
      const e = root.matrixWorld.elements, fx = e[8] / k, fz = e[10] / k, g = ground ? ground(_f.x, _f.z) : base, sl = ground ? clamp((ground(_f.x + fx * 0.12, _f.z + fz * 0.12) - ground(_f.x - fx * 0.06, _f.z - fz * 0.06)) / 0.18, -0.4, 0.4) : 0;
      if (Math.abs(g - base) > 0.35) continue;
      _f.y = g + 0.062 * k; rig.pelvis.worldToLocal(_f).sub(leg.hip.position);
      const d = clamp(_f.length(), 0.3, D.thigh + D.shin - 0.004), kn = Math.acos(clamp((d * d - D.thigh * D.thigh - D.shin * D.shin) / (2 * D.thigh * D.shin), -1, 1)), a = Math.atan2(-_f.z, Math.hypot(_f.x, _f.y)) - Math.atan2(D.shin * Math.sin(kn), D.thigh + D.shin * Math.cos(kn));
      leg.hip.rotation.x = a; leg.knee.rotation.x = kn; leg.foot.rotation.set(0, 0, 0); leg.foot.updateWorldMatrix(true, false);
      _pe.setFromQuaternion(_pq.setFromRotationMatrix(_pm.copy(root.matrixWorld).invert().multiply(leg.foot.matrixWorld)), 'YXZ'); leg.foot.rotation.x = -_pe.x - Math.atan(sl);
    }
  }
  const _pm = new THREE.Matrix4();

  // the head (and a little of the neck and chest) turned to somebody, and a nod: added to whatever pose the frame has written
  function turnHead(p) {
    const rig = p.rig, y = p.lookY;
    rig.chest.rotation.y += y * 0.16; rig.neck.rotation.y += y * 0.32; rig.head.rotation.y += y * 0.46;
    if (p.nod !== 0) { rig.neck.rotation.x += p.nod * 0.12; rig.head.rotation.x += p.nod * 0.2; }
  }

  // ---- props, pieces and the contact shadow
  const want = []; let wantN = 0;
  const has = (k) => { for (let i = 0; i < wantN; i++) if (want[i] === k) return true; return false; };
  const put = (k) => { if (!has(k)) want[wantN++] = k; };
  const putAll = (list) => { for (let i = 0; i < list.length; i++) put(list[i]); };
  function draw(p, gy) {
    const rig = p.rig;
    wantN = 0;
    const act = p.act && ACTS[p.act];
    if (act && p.w > 0.5) putAll(act.props);
    for (let li = 0; li < LAYER_NAMES.length; li++) if (p.layers[LAYER_NAMES[li]] > 0.5 && !(act && p.w > 0.5)) putAll(LAYERS[LAYER_NAMES[li]].props);
    for (let i = 0; i < p.pieces.length; i++) { const k = p.pieces[i]; if (PROPS[k] && k !== 'cane' && !(k === 'pipe' && (has('pipeHand') || has('bowl')))) put(k); }
    if (p.layers.lantern > 0.5 && act && p.w > 0.5 && act.mask !== 'full' && !ARMS_BUSY[p.act]) { put('lantern'); put('glow'); }
    rig.root.updateWorldMatrix(true, true);
    const e = rig.root.matrixWorld.elements, yaw = Math.atan2(e[8], e[10]), s = p.s;
    if (p.S?.act === 'carry:side') for (let i = 0; i < wantN; i++) if (want[i] === 'basket') want[i] = 'basketR';   // the animator carries at the side in the right hand
    for (let wi = 0; wi < wantN; wi++) {
      const k = want[wi], i = slot(p, k); if (i < 0) continue;
      const def = PROPS[k], K = meshes[k];
      if (def.at === 'R' || def.at === 'L') _m.copy((def.at === 'R' ? rig.hand : rig.handL).matrixWorld);
      else if (def.at === 'head' || def.at === 'eyes' || def.at === 'mouth') { _m.copy(rig.head.matrixWorld).multiply(_m2.makeTranslation(def.at === 'eyes' ? p.eyesOff : def.at === 'mouth' ? p.mouthOff : _p.set(0, 0, 0))); }
      else if (def.at === 'chest') _m.copy(rig.chest.matrixWorld);
      else if (def.at === 'pelvis') _m.copy(rig.pelvis.matrixWorld);
      else if (def.at === 'hangR' || def.at === 'hangL') { (def.at === 'hangR' ? rig.hand : rig.handL).getWorldPosition(_p); _m.compose(_p, _q.setFromAxisAngle(_y, yaw), _s.set(s, s, s)); }
      else { const g = p.ground ?? _p.set(e[12], gy, e[14]); _m.compose(_p.set(g.x, g.y, g.z), _q.setFromAxisAngle(_y, p.ground ? p.ground.yaw : yaw), _s.set(s, s, s)); }
      K.im.setMatrixAt(i, _m); upTo(K.im.instanceMatrix, K.im.count);
      if (!p.on[k]) { p.on[k] = true; K.shown++; K.im.visible = true; }
    }
    for (const k in p.on) if (p.on[k] && !has(k)) { const K = meshes[k]; K.im.setMatrixAt(p.slots[k], ZERO); upTo(K.im.instanceMatrix, K.im.count); p.on[k] = false; if (--K.shown <= 0) { K.shown = 0; K.im.visible = false; } }
    if (p.sh >= 0 && !p.noShadow) {
      const r = TUNE.shadowR * s * (p.act && ACTS[p.act]?.mask === 'full' ? 1.25 : 1);
      _m.compose(_p.set(e[12], gy + 0.03, e[14]), p.gx || p.gz ? _q.setFromUnitVectors(_y, _n.set(-p.gx, 1, -p.gz).normalize()) : _q.identity(), _s.set(r, 1, r)); if (p.sh >= shadows.count) shadows.count = p.sh + 1; shadows.setMatrixAt(p.sh, _m); upTo(shadows.instanceMatrix, shadows.count); shadows.visible = true;
    }
    p.drawn = true;
  }
  const ARMS_BUSY = { mend: 1, saw: 1, gut: 1, write: 1, sketch: 1, knead: 1, hammer: 1, hoe: 1, haul: 1, lamp: 1, sweep: 1, coil: 1 };

  // ---- the shared step: blend weights, rain gear, the pose and the props
  function step(p, dt, t, o) {
    p.mark = frame; stepped = true;
    const E = envNow();
    // the act: fade the old one out, then the new one in
    if (p.want !== p.act) { p.w -= dt * TUNE.fadeOut; if (p.w <= 0 || !p.act) { p.w = 0; p.act = p.want; p.u = 0; p.ground = null; if (p.act && o.hasGround) { const G = p.groundBuf; G.x = o.gx; G.y = o.gy; G.z = o.gz; G.yaw = o.gyaw; p.ground = G; } } }
    else if (p.act) p.w = Math.min(1, p.w + dt * TUNE.fadeIn);
    p.u += dt;
    // layers
    const night = E.night > TUNE.lanternNight && !o.noLantern;
    const L = p.layers;
    towardL(L, 'lantern', night && !p.child && o.outdoors !== false && !(o.carry === 'ladder'), dt);
    towardL(L, 'basket', o.carry === 'basket' && !night, dt);
    towardL(L, 'bucket', o.carry === 'bucket', dt);
    towardL(L, 'coilL', o.carry === 'coilL' && !night, dt);
    towardL(L, 'ladder', o.carry === 'ladder', dt);
    towardL(L, 'cane', !!p.cane && !(o.carry === 'bucket' || o.carry === 'ladder'), dt);
    p.stoop += ((p.age === 'old' ? 1 : 0) - p.stoop) * Math.min(1, dt * 2);
    // what the animator is asked to play (S.act, S.seat): its own clip where it has one, else nothing (the overlay poses)
    if (p.S) {
      let a = null, seat = null;
      if (p.want) { const N = p.native ? NATIVE[p.want] : null; a = N ? N[0] : null; seat = N ? N[1] ?? null : null; if (!p.native) a = actName(p.want); }
      else if (p.native) { for (const k in NATIVE_LAYER) if (L[k] > 0.5) { a = NATIVE_LAYER[k]; break; } }
      p.S.act = a; p.S.seat = seat === 'bench' ? TUNE.seatH : seat === 'stool' ? TUNE.stoolH : 0;
    }
    const rainy = E.rain > TUNE.hunchRain && o.outdoors !== false;
    p.hunch += ((rainy && !p.gear ? 1 : 0) - p.hunch) * Math.min(1, dt * 2);
    // oilskins in a storm: one restyle at a time, people out of sight first
    const wantGear = E.rain > TUNE.rainOn || E.storm > TUNE.stormGear ? true : E.rain < TUNE.rainOff && E.storm < TUNE.stormGear * 0.7 ? false : p.gearWant;
    p.gearWant = wantGear;
    if (p.gear !== wantGear && p.rig.restyle && !p.child && !p.sheltered && now() >= restyleAt) {
      restyleAt = now() + TUNE.restyleGap;
      try { p.rig.restyle(wantGear ? rainLook(p.look, p.id.length + (p.seed | 0)) : p.look); p.gear = wantGear; if (p.rig.parts?.creel && p.noKit) p.rig.parts.creel.scale.setScalar(1e-5); } catch (err) { p.gear = wantGear; }
    }
    if (o.near !== false && (o.dist ?? 0) < TUNE.poseR) { pose(p, dt); if (p.lookY !== 0 || p.nod !== 0) turnHead(p); }
    if (o.visible === false || (o.dist ?? 0) > TUNE.propR) { if (p.drawn) hide(p); return; }
    draw(p, o.gy ?? p.rig.root.position.y);
  }

  // ───────── the townsfolk of Gullhaven (town.js) ─────────
  const seats = [];       // tavern bench seats: { x, z, y, ry, who }
  let seatsFrom = null;
  function buildSeats(benches) {
    seats.length = 0; seatsFrom = benches;
    if (!Array.isArray(benches)) return;
    const used = new Set();
    // a bench on its own (the square's): the way it faces comes with it (face); nobody is sent there but by benchSeat
    for (const B of benches) if (B.face != null) for (const sd of [-0.4, 0.4]) {
      const x = B.x + Math.cos(B.face) * sd, z = B.z - Math.sin(B.face) * sd, r = 1.35;
      seats.push({ x, z, y: B.y, ry: B.face, who: null, single: true, via: { x: x + Math.sin(B.face) * r, z: z + Math.cos(B.face) * r } });
    }
    for (let i = 0; i < benches.length; i++) {
      const a = benches[i]; if (a.platform || a.face != null || used.has(i)) continue;
      let j = -1, bd = 2.2;
      for (let k = 0; k < benches.length; k++) { if (k === i || used.has(k) || benches[k].platform || benches[k].face != null) continue; const d = Math.hypot(benches[k].x - a.x, benches[k].z - a.z); if (d < bd) { bd = d; j = k; } }
      if (j < 0) continue;
      used.add(i); used.add(j);
      const b = benches[j], cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2;
      for (const B of [a, b]) {
        const ry = Math.atan2(cx - B.x, cz - B.z), ax = Math.cos(ry), az = -Math.sin(ry);   // facing the table; along the bench
        for (const sd of [-0.32, 0.32]) { const x = B.x + ax * sd, z = B.z + az * sd; seats.push({ x, z, y: B.y, ry, who: null, via: { x: x - Math.sin(ry) * TUNE.seatVia, z: z - Math.cos(ry) * TUNE.seatVia } }); }
      }
    }
  }
  /** Once the town is built: the seats of its benches, less those whose way in ok(via) says is shut (a bench hard against a wall). */
  function readySeats(benches, ok) { buildSeats(benches); for (let i = seats.length - 1; i >= 0; i--) if (!ok(seats[i].via)) seats.splice(i, 1); }
  /** A bench seat for this townsperson (evenings at the tavern), as a tight route target, or null. */
  function seat(F, h, benches, lurk, stop) {
    if (benches !== seatsFrom) buildSeats(benches);
    if (!seats.length || F.d.scale) return null;
    if (!(lurk || (stop === 'tavern' && h >= 17))) { release(F); return null; }
    let S = seats.find((q) => q.who === F && !q.single);
    if (!S) { release(F); const free = seats.filter((q) => !q.who && !q.single); if (!free.length) return null; S = free[(F.seed * 3) % free.length]; S.who = F; }
    return { x: S.x, z: S.z, tight: true, via: S.via, seat: S, here: Math.hypot(F.x - S.x, F.z - S.z) < 0.3 };   // via: the open side of the bench, walked to round the tables first
  }
  /** A seat on a bench that stands on its own (the square's), the nearest free one to (x, z) within 25 m, or null. */
  function benchSeat(F, benches, x, z) {
    if (benches !== seatsFrom) buildSeats(benches);
    if (F.d.scale) return null;
    let S = null, bd = 25;
    for (const q of seats) { if (!q.single) continue; if (q.who === F) { S = q; break; } const d = Math.hypot(q.x - x, q.z - z); if (!q.who && d < bd) { bd = d; S = q; } }
    if (!S) return null;
    if (S.who !== F) { release(F); S.who = F; }
    return { x: S.x, z: S.z, tight: true, via: S.via, seat: S, here: Math.hypot(F.x - S.x, F.z - S.z) < 0.3 };
  }
  const release = (F) => { for (const q of seats) if (q.who === F) { q.who = null; F.via = Math.hypot(F.x - q.x, F.z - q.z) < 0.5 ? q.via : null; } };   // F.via: the way off the bench (town.js routeTo)
  const seatOf = (F) => { for (const q of seats) if (q.who === F) return q; return null; };

  function town(F, dt, t, ctx) {
    const p = F.fa; if (!p) return;
    const h = ctx.h, rig = F.rig;
    const moving = F.path.length > 0 && F.S.speed > 0.25, stopName = F.place ?? F.d.stops[F.si];   // F.place, F.kind, F.re, F.waveT, F.look: town-day.js
    const night = h >= 19.5 || h < 6.5;
    let want = null, carry = null, gyaw = null;
    const re = F.re && F.re.on ? F.re : null;
    let S = seatOf(F);
    if (S && (F.st !== 'out' || F.inside)) { release(F); S = null; }     // off home: the seat is free again
    const onSeat = S && !moving && Math.hypot(F.x - S.x, F.z - S.z) < 0.3;
    if (onSeat) { want = F.kind === 'eat' ? 'eat' : 'sit'; F.yaw = S.ry; rig.root.rotation.y = S.ry; rig.root.position.y = S.y; } else if (!moving && F.talkT > 0) want = 'talk';
    else if (re) want = moving ? null : re.act;
    else if (!moving && F.d.night === 'lamps' && night) {
      want = 'lamp';
      const lp = nearestLamp(ctx.lamps, F.x, F.z);
      if (lp) { const ry = Math.atan2(lp.x - F.x, lp.z - F.z); F.yaw = ry; rig.root.rotation.y = ry; gyaw = ry; }
    } else if (!moving) {
      const w = F.kind && F.kind !== 'work' ? null : TOWN_WORK[F.d.id]?.[stopName];
      const partner = !w || w === 'watch' || w === 'pipe' ? pairOf(F, ctx.folk) : null;
      if (partner) {
        want = ((t / 4 + F.seed * 0.5) | 0) % 2 === (F.seed < partner.seed ? 0 : 1) ? 'talk' : 'listen';
        const ry = Math.atan2(partner.x - F.x, partner.z - F.z); F.yaw += wrapPi(ry - F.yaw) * Math.min(1, dt * 3); rig.root.rotation.y = F.yaw;
      } else if (w && !F.path.length && F.wait > (F.rest ?? 0.5)) { want = w; gyaw = F.yaw; }
    } else {
      carry = F.d.night === 'lamps' && night ? 'ladder' : TOWN_CARRY[F.d.id] ?? null;
    }
    // a hand raised to you: standing idle, or walking with both hands free (somebody at work or carrying nods)
    if (F.waveT > 0 && !onSeat && !carry && (!want || want === 'watch' || want === 'listen' || want === 'pipe')) want = 'wave';
    if (F.look !== undefined) {
      p.lookY += (F.look - p.lookY) * Math.min(1, dt * 4.5); if (F.look === 0 && Math.abs(p.lookY) < 0.004) p.lookY = 0;
      p.nod = F.nodT > 0 ? Math.max(0, Math.sin(F.nodT * 7.5)) : 0;
    }
    p.want = want;
    const cd = Math.hypot(ctx.camX - F.x, ctx.camZ - F.z);
    if (ctx.ground && cd < TUNE.propR && (F.x - p.tx) ** 2 + (F.z - p.tz) ** 2 > 0.16) {   // up the steps and streets the shadow lies along the ground (not over the quay's edge)
      p.tx = F.x; p.tz = F.z;
      p.gx = (ctx.ground(F.x + 0.35, F.z) - ctx.ground(F.x - 0.35, F.z)) / 0.7; p.gz = (ctx.ground(F.x, F.z + 0.35) - ctx.ground(F.x, F.z - 0.35)) / 0.7;
      if (p.gx * p.gx + p.gz * p.gz > 0.5) p.gx = p.gz = 0;
    }
    const o = opt(cd, onSeat ? S.y : F.y, rig.root.visible && !F.inside);
    o.carry = carry; o.outdoors = !F.inside && !(F.housed && F.housed.room);
    if (gyaw !== null) { o.hasGround = true; o.gx = F.x; o.gz = F.z; o.gyaw = gyaw; }
    step(p, dt, t, o);
  }
  function nearestLamp(lamps, x, z) { let b = null, bd = 9; if (!lamps) return null; for (const l of lamps) { const d = Math.hypot(l.x - x, l.z - z); if (d < bd) { bd = d; b = l; } } return b; }
  function pairOf(F, folk) {
    if (!folk || F.d.scale) return null;
    let best = null, bd = TUNE.talkPairR;
    for (const G of folk) {
      if (G === F || !G.on || G.inside || G.path.length || G.d.scale || G.talkT > 0) continue;
      if (G.re && G.re.on || F.kind === 'chat' && G.kind !== 'chat') continue;
      const wG = G.kind && G.kind !== 'work' ? null : TOWN_WORK[G.d.id]?.[G.place ?? G.d.stops[G.si]]; if (wG && wG !== 'watch' && wG !== 'pipe') continue;
      const d = Math.hypot(G.x - F.x, G.z - F.z); if (d < bd) { bd = d; best = G; }
    }
    return best;
  }

  // ───────── villagers and settlers on Driftwood Key ─────────
  // plan: villagers.js dayPlan ('work' | 'fire' | 'home' | 'inside'); moving, talking: this frame; gy: the ground; dist: from the camera
  function key(V, act, dt, t, plan, moving, talking, gy, dist) {
    const p = V.pr?.fa; if (!p) return;   // the record add() gave (villagers.js and settlers.js keep it on the person, pr.fa)
    p.want = talking ? 'talk' : plan === 'work' && !moving ? act ?? null : plan === 'fire' && !moving ? 'listen' : null;
    const o = opt(dist, gy, true);
    o.carry = moving && act === 'carry' ? 'basket' : null;
    if (p.want && ACTS[p.want].ground) { o.hasGround = true; o.gx = V.x; o.gz = V.z; o.gyaw = V.yaw; }
    step(p, dt, t, o);
  }
  const villager = (V, job, dt, t, plan, moving, talking, gy, dist) => key(V, JOB_ACT[job] ?? null, dt, t, plan, moving, talking, gy, dist);
  const settler = (W, id, dt, t, plan, moving, talking, gy, dist) => key(W, SETTLER_ACT[id] ?? null, dt, t, plan, moving, talking, gy, dist);
  // aboard: oilskins in a storm, nothing else. No props, no shadow on deck, no lantern (the crew hold on to the boat), and no
  // pose: crew-stations.js driveCrewman sets the body at the station after the animator, and an overlay here would undo it.
  function aboard(p, dt, t, visible = true) { p.want = null; p.noShadow = true; p.noPose = true; const o = opt(0, 0, visible); o.noLantern = true; step(p, dt, t, o); }

  /** Somebody behind a counter under a roof (island-stalls.js): the act asked for, the head turned `look` rad to whoever came up. */
  function keeper(p, act, look, dt, t, dist, gy, visible = true) {
    p.want = act; p.sheltered = true; p.lookY += (look - p.lookY) * Math.min(1, dt * 4.5); if (look === 0 && Math.abs(p.lookY) < 0.004) p.lookY = 0;
    const o = opt(dist, gy, visible); o.noLantern = true; o.outdoors = false; step(p, dt, t, o);
  }

  return { add, remove, step, town, villager, settler, aboard, keeper, seat, benchSeat, readySeats, release, seatOf, people, meshes, shadows, seats,
    /** Gone indoors: what they carry goes with them, also when nobody is left in the street to be stepped. */
    gone(F) { if (F.fa && F.fa.drawn) hide(F.fa); },
    get stats() { let calls = shadows.visible ? 1 : 0, tris = shadows.visible ? shadows.count * 14 : 0; for (const k in meshes) { const K = meshes[k]; if (K.im.visible) { calls++; tris += K.tris * K.shown; } } return { calls, tris, people: people.size, kinds: Object.keys(meshes).length }; } };
}
/** A street point moved sideways for this walker (a lane of its own, -0.7..0.7 m), so the town does not walk in single file. */
/** A street point moved sideways for this walker (a lane of its own, -0.7..0.7 m), so the town does not walk in single file. */
export function laneOf(street, i, seed) {
  const p = street[i], a = street[Math.max(0, i - 1)], b = street[Math.min(street.length - 1, i + 1)];
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1, off = (((seed * 7) % 5) - 2) * TUNE.laneStep;
  return { ...p, x: p.x - dz / d * off, z: p.z + dx / d * off };
}
// the least clearance (distance less radius) of a leg a-b from any obstacle
function legClear(ax, az, bx, bz, obstacles) {
  let m = Infinity; const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
  for (const o of obstacles) { const u = Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.z - az) * dz) / L2)), c = Math.hypot(ax + dx * u - o.x, az + dz * u - o.z) - o.r; if (c < m) m = c; }
  return m;
}
/** The route along street points P for this walker, pushed onto out: in their own lane, unless that brings a leg closer to a
 *  prop than the street itself goes and inside the walkers' slide radius (they would stall against it), then on the street. */
export function lanes(P, seed, obstacles, out) {
  const n0 = out.length;
  for (let i = 0; i < P.length; i++) out.push(laneOf(P, i, seed));
  if (obstacles && obstacles.length) for (let i = 1; i < P.length; i++) {
    const a = out[n0 + i - 1], b = out[n0 + i], c = legClear(a.x, a.z, b.x, b.z, obstacles);
    if (c < TUNE.laneClear && c < legClear(P[i - 1].x, P[i - 1].z, P[i].x, P[i].z, obstacles) - 1e-6) { out.length = n0; for (const q of P) out.push(q); break; }
  }
  return out;
}
// The acts the animator plays itself once it has named action clips (charanim's S.act and S.seat): the overlay then
// leaves the body to it and only draws the props. Acts not listed (write, sketch, watch, listen, knead) stay overlays.
export const NATIVE = { mend: ['work:mend', 'stool'], coil: ['work:coil'], saw: ['work:saw'], sweep: ['work:sweep'], gut: ['work:gut'], hammer: ['work:hammer'],
  lamp: ['work:lamp'], hoe: ['work:dig'], haul: ['haul'], talk: ['talk'], pipe: ['pipe'], sit: [null, 'bench'] };
const NATIVE_LAYER = { lantern: 'lantern', basket: 'carry:side', bucket: 'carry:side', ladder: 'carry:shoulder' };
/** Does this animator play named action clips (S.act) itself? */
export const animatorActs = (anim) => !!(anim && anim.st && 'actRaw' in anim.st);
/** The act as the animator's S.act names it ('sit', 'carry', 'haul', 'talk', 'lantern', 'work:<kind>'). */
export function actName(a) { return !a ? null : a === 'sit' || a === 'carry' || a === 'haul' || a === 'talk' ? a : 'work:' + a; }

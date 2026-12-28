// Tidewright sea life. Every creature is generated from the species table below:
//   1. species data  2. mesh generator (lofted body, fins, tail, eyes)  3. swim + pattern shaders
//   4. behaviour (seeded boids, patrols, pods)  5. createSeaLife()
// Local model space: nose toward +z, y up, x to the animal's left. Spine coordinate s: 0 nose -> 1 tail tip.
import { newSwimmer, swimStep, poseSwim } from './sealswim.js';   // how seals and sea lions live in the water
import { SEA as TIDE } from './sealevel.js';   // the tide: TIDE.y, the level of the sea now
import * as THREE from 'three';
import { PALETTE, SHARED, makeToonMaterial } from './shared.js';
import { worldOf } from './oneworld.js';
import { HY, hypot2In } from './hypot.js';
import { NUM } from './regs.js';   // numbers handed over without garbage
import { isHome, zones as regionZones, inShapeIn, onRegionChange, life as regionLife } from './region.js';   // Phase 11 (2.5): the current region's zones (the atlas itself at home)
import { buildSpeciesGeometry, buildSpeciesMesh, resolveAll, SEALIFE_BEHAVIOURS } from './fishrig.js';
import { REACH_K } from './lod.js';
import { VIEW } from './skyline.js';   // where the camera is, for the plainer far bodies
import { bendAttr, bendParams } from './swimbend.js';   // turn bend attribute for the far (cheap) fish geometry
import { POSE, poseGroup, beatHz, tailDriven } from './swimpose.js';   // per-species drawn pitch rate cap (whales pitch slowly)
import { SEA, shapeOf } from './animalwater.js';   // the sea round the big ones: their wakes, splashes and breath
import SPECIES_DATA, { FAR_CORAL, NORTH, speciesSet } from './species/index.js';
import CRITTER_DATA from './critters-species.js';   // (Phase 13: life.critters may name critters.js's own animals)
const CRITTER_IDS = new Set(CRITTER_DATA.map((e) => e.id));
import { spawnWeight, restsAtNight, risesAtNight, timeFit, tierOf, legendEntries, indexSpecies, dayness, setPlace } from './rarity.js';
import { floorGrid, turnHunters, addHunter, huntersNear, huntPush, HP3 } from './lifefloor.js';   // the kept sea floor, and the hunters small fish part round
import { onShift, shiftArray, shiftInstances } from './origin.js';   // Phase 11: the moving origin (places here are local metres)
// Upload only the used part of an instance buffer (three r160 update ranges); nothing when none is used.
const upTo = (a, n) => { if (n > 0) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } };

// ---------------------------------------------------------------------------------------------
// 1-3. Species data, mesh generator and shaders. The species live in species/*.js (format: species/README.md) and
// fishrig.js turns them into rigs, meshes and the swim and pattern shaders.
//   SPECIES      the species sealife simulates (behaviour school, reef, patrol, cruise or pod), in the old order
//   ALL_SPECIES  every species in the data, including ones drawn or handled by other modules (reef-life.js, and the
//                crawl / sessile / drift / hover / den / burrow behaviours other Phase 4 modules take on)
// ---------------------------------------------------------------------------------------------
export const ALL_SPECIES = resolveAll(SPECIES_DATA);
export const SPECIES = ALL_SPECIES.filter((sp) => SEALIFE_BEHAVIOURS.includes(sp.behaviour));
const BY_ID = new Map(ALL_SPECIES.map((sp) => [sp.id, sp]));
/** Any species by id (sealife's own, reef-life visitors, invertebrates), or null. */
export function speciesById(id) { return BY_ID.get(id) ?? null; }
// Phase 12 (task 1.4): species by region. FAR_SPECIES are the far coral chain's (species/farcoral.js), resolved like the rest (a `like`
// may name a home species) but kept out of SPECIES and ALL_SPECIES, so every home list stays as it was. speciesById finds them
// everywhere, so a far coral fish in a save, the journal or the market is known at home too.
export const FAR_SPECIES = resolveAll([...SPECIES_DATA, ...FAR_CORAL, ...NORTH]).slice(SPECIES_DATA.length);   // Phase 13 (1.4): the northern species (species/north.js) are kept out the same way, after the far coral ones
for (const sp of FAR_SPECIES) if (!BY_ID.has(sp.id)) BY_ID.set(sp.id, sp);
// The reef's middle sizes (0.3 to 0.7 m) were too few between the small shoals and the big hunters: one more animal in the pairs and
// loners, fuller groups of parrotfish, snappers and spadefish. [groups, animals in a group]
const MID = { queenangel: [2, 2], frenchangel: [2, 2], nassaugrouper: [3, 1], hogfish: [3, 1], queentrigger: [3, 1], stoplightparrot: [3, 5], blueparrot: [2, 5], muttonsnapper: [3, 4],
  schoolmaster: [3, 9], greysnapper: [3, 8], spadefish: [2, 14], unicornfish: [2, 6], sweetlips: [2, 3], coraltrout: [3, 1] };
for (const id in MID) { const sp = BY_ID.get(id); if (sp && sp.beh) [sp.beh.groups, sp.beh.count] = MID[id]; }
const FAR_IDS = new Set(FAR_SPECIES.map((sp) => sp.id));
// The current region's species (its package's life.species, species/index.js speciesSet): null is the home rules (every species
// but the far coral ones). key counts the changes, for the caches of other modules (fishing.js rodSpecies).
// Phase 13 leak fix: `extra` is the package's life.critters, more species that only the bottom animals, the schools and the shark
// census show there (critters.js, schools.js, sharks.js: livesHere); sealife.js, fishing and the prices never read it.
const HERE = { set: null, extra: null, key: 0, list: null };
function readRegionSpecies() {
  const L = regionLife(), set = speciesSet(L && L.species != null ? L.species : null), extra = set && L.critters ? speciesSet(L.critters) : null;
  if (extra) extra.unknown = extra.unknown.filter((id) => !(CRITTER_IDS.has(id) && extra.add(id)));   // critters.js's own animals (critters-species.js) count too
  if (set && set.unknown.length) console.warn(`Sea life: this region lists species that do not exist (${set.unknown.join(', ')}); they are left out.`);
  if (extra && extra.unknown.length) console.warn(`Sea life: this region lists bottom animals that do not exist (${extra.unknown.join(', ')}); they are left out.`);
  HERE.set = set; HERE.extra = extra; HERE.list = null; HERE.key++;
}
onRegionChange(() => readRegionSpecies());
readRegionSpecies();
/** True when a species (or id) lives in the current region: it spawns, bites, sells and is listed here. */
export function listedHere(sp) { const id = typeof sp === 'string' ? sp : sp && sp.id; return HERE.set ? HERE.set.has(id) : !FAR_IDS.has(id); }
/** True when the bottom animals, the schools or the shark census may show a species (or id) here: listedHere, or the package's
 *  life.critters (Phase 13: a reef's critters that are not in its fish list). */
export function livesHere(sp) { if (listedHere(sp)) return true; const id = typeof sp === 'string' ? sp : sp && sp.id; return !!(HERE.extra && HERE.extra.has(id)); }
/** Changes whenever the region's species list does (for caches). */
export const regionSpeciesKey = () => HERE.key;
/** Every species of the current region: ALL_SPECIES itself at home, else the listed ones of ALL_SPECIES and FAR_SPECIES. */
export function regionSpecies() {
  if (!HERE.set) return ALL_SPECIES;
  if (!HERE.list) HERE.list = [...ALL_SPECIES, ...FAR_SPECIES].filter((sp) => HERE.set.has(sp.id));
  return HERE.list;
}
export { buildSpeciesGeometry, buildSpeciesMesh };

// ---------------------------------------------------------------------------------------------
// 4. Behaviour
// ---------------------------------------------------------------------------------------------
function mulberry32(a) {
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function gaussian(r) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
// Same formula as the catch system: clamp(1 + 0.13 g, 0.62, 1.38), 4% trophies at 1.4-1.65.
export function sizeRatio(r, sd = 0.13) {
  if (r() < 0.04) return 1.4 + r() * 0.25;
  return Math.min(1.38, Math.max(0.62, 1 + sd * gaussian(r)));
}
const wrap = (a) => a - 6.283185307179586 * Math.round(a / 6.283185307179586);   // to [-pi, pi]
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// The matrix of an animal (yaw, then pitch with the nose up positive, then roll, one scale), straight into an instance array:
// the same numbers as an Euler 'YXZ' through a quaternion and compose, without the objects.
function writePose(a, o, x, y, z, yaw, pitch, roll, s) {
  const A = Math.cos(pitch), B = -Math.sin(pitch), C = Math.cos(yaw), D = Math.sin(yaw), E = Math.cos(roll), F = Math.sin(roll);
  const ce = C * E, cf = C * F, de = D * E, df = D * F;
  a[o] = (ce + df * B) * s; a[o + 1] = A * F * s; a[o + 2] = (cf * B - de) * s; a[o + 3] = 0;
  a[o + 4] = (de * B - cf) * s; a[o + 5] = A * E * s; a[o + 6] = (df + ce * B) * s; a[o + 7] = 0;
  a[o + 8] = A * D * s; a[o + 9] = -B * s; a[o + 10] = A * C * s; a[o + 11] = 0;
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}
const VIEW_R = 60;        // m: nothing appears, vanishes or jumps closer than this to the focus (horizontal)
const LOD_D = 26;         // m: small fish (detail 0) beyond this from the focus are drawn with the far geometry
// Bigger fish too go over to a plainer body with distance, a whole species at once by its nearest one (the instances stay as they are): from EASE1 times its
// length off to the rings, fins and eyes of a small fish, from EASE2 on to that one's far shape. There what is left out is under half a pixel on 2160 lines.
const EASE1 = 75, EASE2 = 170, easeN = { t: 0 };
const _off = [0, 0, 0];
let drawnOff = null;   // avoid.js: (mesh, slot, out3) -> true when that drawn animal is displaced from its scripted pose (hit tests use where it is drawn)
const BIG_SPAWN_L = 6;   // m: animals this long are not placed inside one another (Population.crowded)
const SEG = { d: 0, x: 0, y: 0, z: 0 };   // segDist(): distance and the vector from the second segment's closest point to the first's
function segDist(p0x, p0y, p0z, p1x, p1y, p1z, q0x, q0y, q0z, q1x, q1y, q1z) {
  const d1x = p1x - p0x, d1y = p1y - p0y, d1z = p1z - p0z, d2x = q1x - q0x, d2y = q1y - q0y, d2z = q1z - q0z, rx = p0x - q0x, ry = p0y - q0y, rz = p0z - q0z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz, c = d1x * rx + d1y * ry + d1z * rz;
  let s = 0, t = 0;
  if (a > 1e-9 && e > 1e-9) {
    const b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b;
    s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0; t = (b * s + f) / e;
    if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
  } else if (a > 1e-9) s = clamp(-c / a, 0, 1); else if (e > 1e-9) t = clamp(f / e, 0, 1);
  SEG.x = rx + d1x * s - d2x * t; SEG.y = ry + d1y * s - d2y * t; SEG.z = rz + d1z * s - d2z * t;
  SEG.d = Math.sqrt(SEG.x * SEG.x + SEG.y * SEG.y + SEG.z * SEG.z); return SEG.d;
}
// The player's boat, as life animals keep off her (life.setHull): her planform is an ellipse from the stem to the transom
// (shipyard.js hullShape, as avoid.js, camera.js and the overlap meter see it), keel (dr) to deck (top), and her velocity. (Steering
// treats her as reaching up from her keel: a dolphin in the air above her may come down on her.)
// Scripts used to ride, roam and turn through her: a bow-riding pod's home sat a metre or two ahead of her stem, measured from
// the player at the helm, with the pod spread round it, so most of the pod swam inside her bow; a roaming pod or whale never
// knew she was there. Now a group's home keeps clear of her, bow riders ride beyond her stem, and every body steers off her
// and is slid out past her side if it still touches (hullBody).
const HULL = { on: false, x: 0, z: 0, fx: 0, fz: 1, mid: 0, hl: 5, hb: 1.5, dr: 1.7, top: 1, vx: 0, vz: 0, sp: 0, slides: 0, maxSlide: 0 };   // (slides, maxSlide: tests)
const OR = new Float64Array(7);   // orient()'s numbers
const OK = new Float64Array(10);   // and what is the same for the whole species this frame (update): yawMax, how much fear adds, k12, k3, kP, the pitch's most, archW, length, beat, the arc's time
const HP = { x: -0, z: -0, d: -0 };   // hullPush() / hullBody(): the way out (world x, z, m) and how deep
// How deep the sphere (x, y, z, r) is inside her planform grown by m; HP gets the shorter way out: past her side, or ahead of
// her stem (behind her transom). 0 when clear.
const PU = new Float64Array(5);   // hullPushIn()'s place, radius and margin
function hullPush(x, y, z, r, m, sg = 1, ahead = false) { PU[0] = x; PU[1] = y; PU[2] = z; PU[3] = r; PU[4] = m; hullPushIn(sg, ahead); return HP.d; }
function hullPushIn(sg, ahead) {   // (ahead: only the way out past her stem counts)
  const x = PU[0], y = PU[1], z = PU[2], r = PU[3], m = PU[4]; HP.d = 0;   // (HP.d: how deep; 0 when clear)
  if (y - r > HULL.top || y + r < -HULL.dr) return;
  const dx = x - HULL.x, dz = z - HULL.z, lz = dx * HULL.fx + dz * HULL.fz - HULL.mid, lx = dx * HULL.fz - dz * HULL.fx;
  const A = HULL.hl + r + m, Bm = HULL.hb + r + m, u = lz / A, w = lx / Bm;
  if (u * u + w * w >= 1) return;
  const dl = Bm * Math.sqrt(1 - u * u) - Math.abs(lx), da = A * Math.sqrt(1 - w * w) - Math.abs(lz);
  let px = 0, pz = 0;
  if (ahead) { const q = A * Math.sqrt(1 - w * w) - lz; HP.x = HULL.fx * q; HP.z = HULL.fz * q; HP.d = q; return; }
  if (dl <= da) px = (lx > 0 ? 1 : lx < 0 ? -1 : sg) * dl; else pz = (lz >= 0 ? 1 : -1) * da;
  HP.x = px * HULL.fz + pz * HULL.fx; HP.z = -px * HULL.fx + pz * HULL.fz; HP.d = dl <= da ? dl : da;
}
const SWIMMERS = new Set(['seal', 'greyseal', 'sealion', 'monkseal', 'elephantseal']), SF = { x: 0, z: 0 }, SG = { x: 0, y: 0, z: 0 }, SE = { hx: 0, hz: 0, hy: 0, R: 6, floor: null, who: null, goal: null, fear: null };   // swimSeal()'s surroundings
const BIG_SEP = [0, 0, 0, 0, 0, 0, 0];   // spaceBody(): push x y z, the near bodies' mean velocity x y z, their total weight
const RELOC_MIN = 78;     // m: a relocated group lands at least this far from the focus
const FLEE_DECAY = 1.6;   // 1/s: a scare() push fades over ~1.5 s
const lerpK = (rate, dt) => 1 - Math.exp(-rate * dt);   // frame-rate independent smoothing factor
// Zone kind at a point without allocating (same rule as atlas zoneAt: later zones win, 'open' elsewhere).
export function zoneKindAt(x, z) { NUM[0] = x; NUM[1] = z; return zoneKindIn(); }
function zoneKindIn() {   // (the place in NUM: regs.js)
  let kind = 'open';
  const ZONES = regionZones();
  for (let i = 0; i < ZONES.length; i++) if (inShapeIn(ZONES[i])) kind = ZONES[i].kind;
  return kind;
}
// Homes that zones.js registers for species with beh.site (e.g. 'wreck': [{x, z, r}]); zones.js fills these.
// 'baitball': live bait balls, kept up to date by schools.js ({x, z, r, y}).
export const SITES = { wreck: [], kelp: [], baitball: [], bommie: [] };   // bommie: coral heads on sand (corals.spearSpots(), filled by index.html)
// Phase 11 (2.5): the kelp clearings (kelpforest.js) and the coral heads (corals.js) are the home sea's: away from home the lists
// are emptied in place (whoever holds them sees the change) and filled again from the kept copy back home. The wrecks are the
// current region's (zones.js refills SITES.wreck); the bait balls follow the focus (schools.js).
// Phase 13 (2.1): a region with a kelp forest of its own (its package's life.kelp, kelpforest.js section 6) lists that forest's
// clearings as its kelp sites instead, from the package's data, so they are there from the region's first frame.
// The cold north's wreck stood empty: no species there lives in a 'wreck' zone. These gather round it too, as round any rock
// (away from home only: in home waters they keep to the kelp).
const WRECK_TOO = new Set(['pollack', 'saithe', 'atlanticcod', 'haddock', 'wolffish', 'lingcod']);
const HOME_ONLY_SITES = ['kelp', 'bommie'], keptSites = {};
/** The kelp sites of a region's own forest: its clearings ({ x, z, r, id }), none for home or a region without one. */
export function regionKelpSites(pkg) {
  const K = pkg && pkg.id !== 'home' && pkg.life ? pkg.life.kelp : null;
  return K && Array.isArray(K.clearings) ? K.clearings.map((c) => ({ x: c.x, z: c.z, r: c.r, id: `kelp-${pkg.id}-${c.id}` })) : [];
}
onRegionChange((pkg, prev) => {
  if (prev && worldOf(pkg.id) === worldOf(prev.id)) {   // another shore of the one connected sea: the home sites stay, a forest of its own joins them
    for (let i = SITES.kelp.length - 1; i >= 0; i--) if (SITES.kelp[i].far) SITES.kelp.splice(i, 1);
    for (const s of regionKelpSites(pkg)) SITES.kelp.push({ ...s, far: true });
    return;
  }
  const home = pkg.id === 'home', was = !prev || prev.id === 'home';
  if (was && !home) for (const k of HOME_ONLY_SITES) { keptSites[k] = SITES[k].slice(); SITES[k].length = 0; }
  else if (home && !was) for (const k of HOME_ONLY_SITES) if (keptSites[k]) { SITES[k].length = 0; SITES[k].push(...keptSites[k]); delete keptSites[k]; }
  if (!home) { SITES.kelp.length = 0; SITES.kelp.push(...regionKelpSites(pkg)); }
});
// Sharks that sharks.js runs (stalking, warnings, bites): they stay in the species table but never swim as ambient life.
const NO_AMBIENT = new Set(['caribreef', 'tigershark', 'hammerhead', 'greatwhite']);
function siteNear(list, x, z, maxD, id = null) {
  let best = null, bd = maxD;
  for (const s of list) { if (id && s.id !== id) continue; const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } }
  return best;
}
// Time of day and rarity (agent C, Phase 4). createSeaLife().setEnv() connects rarity.js; without it the hour is noon
// and only the species' own tier and time decide. sleep: 0 by day .. 1 at night (day reef fish rest on the reef);
// night: the same for deep fish rising toward the surface.
const ENV = { ctx: null, onPlace: null, hour: 12, sleep: 0, night: 0 };
const _ctx0 = { zone: 'open', depth: 30, hour: 12, weather: 'calm', storm: 0, fog: 0, moon: 0, x: 0, z: 0, place: null, baitBall: null };
function envCtx(x, z) {
  if (ENV.ctx) return ENV.ctx(x, z);
  _ctx0.x = x; _ctx0.z = z; _ctx0.zone = zoneKindAt(x, z); _ctx0.hour = ENV.hour; return _ctx0;
}
// Performance: moving groups that are out of view to a new spot searches the seabed (up to a few ms each when the focus is
// on land). At most PLACE_MS of it per frame, over all species; createSeaLife().update() resets the count.
const PLACE = { ms: 0, n: 0, fixed: false }, PLACE_MS = 2;   // fixed (tests): count placements instead of timing them, so two runs stream the same animals
const hashCell = (x, y, z) => Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);   // & mask before use

class Population {
  constructor(scene, world, sp, seed, F) {
    const B = sp.beh, n = B.groups * B.count, r = mulberry32(seed);
    Object.assign(this, { sp, B, n, r, world, scene }); this.grid = floorGrid(world);
    // Every field there will ever be, for every species in the same order: with a dozen kinds of population each reading of a number in
    // the frame's loops went through a look-up that hands it over in an object of its own.
    this.arcP = this.archAttr = this.cap = this.wasUp = this.slot = this.floorFn = this.hStart = this.hIdx = this.hCell = null; this.hMask = 0; this.owed = 0; this.bigBody = false; this.bigIdx = 0;
    this.num = Float64Array.of(-(B.minWater ?? 2), sp.length, sp.show ?? 1, B.radius ?? 1, B.turn ?? 1, B.leash ?? 40, B.pull ?? NaN, B.above ?? NaN, sp.speed[0], sp.speed[1], sp.depth[0], sp.depth[1]);   // (and the species' own numbers, whose objects come in many shapes: need, length, show, radius, turn, leash, pull, above)
    // Meshes are built lazily (build()) when the species can turn up near the player and disposed a while after it
    // cannot (createSeaLife streams them), so 260 species cost only what the zones around the player need.
    this.mesh = null; this.far = null; this.swimAttr = null; this.farSwim = null; this.bendAttr = null; this.farBend = null; this.idle = 0; this.queued = false;
    // Alive budget (createSeaLife roster): triangles per animal (an estimate until the mesh is built), the roster key,
    // and benched = not on the roster now (its groups leave once out of view and do not come back until it is).
    this.triEach = [150, 700, 1800][sp.detail ?? 1] ?? 700; this.key = 0; this.benched = false;
    this.fx = 0; this.fy = 0; this.fz = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3);
    this.fl = new Float32Array(n * 3);   // flee velocity from scare(): added to the steering, decays
    this.hd = new Float32Array(n * 3); this.hT = new Float32Array(n);   // hideAt(): a spot to hold (behind a rock) and the seconds left
    this.yaw = new Float32Array(n); this.pitch = new Float32Array(n); this.roll = new Float32Array(n);
    this.yr = new Float32Array(n);       // yaw rate, rad/s
    this.bend = new Float32Array(n);     // -1..1: how far the body curves into its turn (aBend, swimbend.js)
    this.arch = new Float32Array(n);     // -1..1: the body's arch in a pull-up or push-down (aArch, from the pitch rate)
    this.phase = new Float32Array(n); this.amp = new Float32Array(n).fill(1); this.scale = new Float32Array(n);
    this.gone = new Float32Array(n);   // seconds until a caught animal reappears (0 = present)
    this.arcT = new Float32Array(n).fill(-1); this.arcNext = new Float32Array(n); this.arcBase = new Float32Array(n);
    this.halfH = Math.max(...sp.body.depth) * sp.length * 0.5;
    if (B.kind === 'pod') {   // how one comes up for air: a dolphin in a second and a half, a whale in six, only its back out (a species' beh.arc says otherwise)
      const L = sp.length * (sp.show ?? 1), k = Math.max(1, Math.sqrt(L / 2.6)), A = B.arc;
      this.arcP = { T: A?.T ?? 1.6 * k * (L > 4 ? 1.25 : 1), top: A?.top ?? (L > 4 ? 0.06 * L - this.halfH : 0.12), base: A?.base ?? (L > 4 ? -0.32 * L : -2.4), every: A?.every ?? [2 * k, 7 * k] };
    }
    this.wet = B.kind === 'pod' || sp.length > 1.2 ? { G: shapeOf(sp), b: Array.from({ length: n }, () => ({})), up: new Float32Array(n), air: new Uint8Array(n) } : null;   // moves the water at the surface (animalwater.js)
    this.sw = SWIMMERS.has(sp.id) ? Array.from({ length: n }, (_, i) => newSwimmer(seed + i * 101, sp.length * (sp.show ?? 1), sp.speed[0], sp.speed[1], sp.id === 'sealion')) : null;   // seals and sea lions: a mind and body of their own (sealswim.js)
    this.tail = tailDriven(sp); this.archW = this.tail && sp.swim.mode === 'vertical' ? bendParams(sp)[3] : 0; this.dtw = 0;
    this.halfW = Math.max(...sp.body.width) * sp.length * 0.5;
    this.yawMax = clamp(4.5 / Math.sqrt(sp.length * (sp.show ?? 1)), 0.6, 7);   // rad/s: big animals turn slowly
    this.pitchMax = POSE[poseGroup(sp)]?.pitch ?? 99;   // rad/s: the drawn pitch (render only; pitch does not steer)
    this.vr = Math.max(0.8, sp.speed[1] * 0.35);   // m/s: how fast depth-band corrections move an animal
    this.bTop = 0; this.bBot = 0; this.k12 = this.k3 = this.kP = 0;
    this.gy = new Float32Array(n).fill(NaN);   // seabed height under each animal (NaN = not sampled yet)
    this.zones = new Set(sp.zones ?? ['reef', 'open']);
    this.wreckToo = WRECK_TOO.has(sp.id);
    // A fish swims where its nose points: only this much of a sideways velocity moves it (fins sculling, a body slipping out of
    // a turn). Small fish scull a little, big ones hardly.
    this.slip = clamp(0.42 - sp.length * 0.2, 0.12, 0.38);
    this.small = sp.family === 'bony' && sp.length < 0.75 && B.kind !== 'pod';                       // minds hunters
    this.hunter = (sp.family === 'shark' || (sp.family === 'bony' && sp.length >= 0.8)) && sp.length < 5 && (B.kind === 'patrol' || B.kind === 'cruise' || B.kind === 'school') && B.count < 24 && sp.id !== 'mola';
    this.skip = 0;
    this.awake = false; this.present = 0;   // asleep: no zone of this species near the focus and nobody in the water
    this.rests = restsAtNight(sp); this.rises = risesAtNight(sp); this.sl = 0; this.offTime = false;   // time of day (rarity.js)
    // Big schools: cohesion and alignment use whole-school averages, separation uses a hash grid, so the
    // cost stays linear in the school size. Small groups use exact neighbour sums.
    this.big = B.count > 32;
    if (this.big) { this.hMask = B.count > 220 ? 1023 : B.count > 90 ? 511 : 255; this.hStart = new Int32Array(this.hMask + 2); this.hIdx = new Int32Array(B.count); this.hCell = new Int32Array(B.count); }
    let maxS = 1;
    for (let i = 0; i < n; i++) {
      this.scale[i] = sizeRatio(r, sp.sizeVar) * (sp.show ?? 1); if (this.scale[i] > maxS) maxS = this.scale[i];
      this.phase[i] = r() * 100; this.arcNext[i] = 1 + r() * 5;
    }
    this.reach = Math.max(sp.length, this.halfW * 2, this.halfH * 2) * maxS * 1.2 + 1;   // m: how far a body (with its swimming bend) reaches from the animal's position; for bound()
    this.len = sp.length * maxS; this.plain = [null, null, null]; this.easeAt = 0;
    this.groups = [];
    for (let g = 0; g < B.groups; g++) {
      const i0 = g * B.count, members = []; for (let k = 0; k < B.count; k++) members.push(i0 + k);
      const grp = { members, i0, i1: i0 + B.count, seed: r() * 100, head: r() * 6.28, hx: 0, hy: -3, hz: 0, hvx: 0, hvy: 0, hvz: 0,
        ty: -3, tyT: 0, avoid: 0, mode: 'bow', modeT: 25, cx: 0, cz: 0, R: 25, ang: 0, dir: r() < 0.5 ? 1 : -1,
        minD: 0, ext: 10, retry: 0, hidden: false, offZone: false, site: null, cut: 0 };
      this.groups.push(grp);
      this.hide(grp, F, 0);   // out of the water until the mesh is built and the group placed
    }
  }
  get built() { return !!this.mesh; }
  /** Build the instanced mesh (and the far mesh for small fish). Returns the time it took (ms). */
  build() {
    if (this.mesh) return 0;
    const t0 = performance.now(), sp = this.sp, n = this.n;
    this.mesh = buildSpeciesMesh(sp, n);
    this.mesh.visible = false;
    this.scene.add(this.mesh);
    this.swimAttr = this.mesh.geometry.getAttribute('aSwim'); this.bendAttr = this.mesh.geometry.getAttribute('aBend'); this.archAttr = this.mesh.geometry.getAttribute('aArch');
    // Performance: small fish (detail 0: sardine schools, flying fish) beyond LOD_D of the focus are drawn with a cheaper
    // geometry in a second instanced mesh; write() packs each animal into the near or the far mesh (absent ones into neither).
    if ((sp.detail ?? 1) === 0) {
      const geo = buildSpeciesGeometry(sp, true), swim = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
      swim.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aSwim', swim); this.farBend = bendAttr(n); geo.setAttribute('aBend', this.farBend); geo.setAttribute('aArch', bendAttr(n));
      const fm = new THREE.InstancedMesh(geo, this.mesh.material, n);
      fm.customDepthMaterial = this.mesh.customDepthMaterial; fm.castShadow = this.mesh.castShadow;
      fm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); fm.frustumCulled = false; fm.name = this.mesh.name + '-far'; fm.count = 0; fm.visible = false;
      this.scene.add(fm); this.far = fm; this.farSwim = swim;
    }
    this.idle = 0;
    const tri = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
    this.plain[0] = this.mesh.userData.fine = this.mesh.geometry; this.easeAt = 0;
    this.triEach = this.far ? tri(this.far.geometry) * 0.7 + tri(this.mesh.geometry) * 0.3 : tri(this.mesh.geometry);
    return performance.now() - t0;
  }
  /** Dispose the meshes (geometry, material, depth material); every group leaves the water. */
  unbuild(F) {
    if (!this.mesh) return;
    for (const g of this.groups) this.hide(g, F, 0);
    const m = this.mesh;
    m.geometry = this.plain[0]; for (let i = 1; i < 3; i++) { this.plain[i]?.dispose(); this.plain[i] = null; } this.easeAt = 0;
    m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); m.customDepthMaterial?.dispose(); m.dispose?.();
    if (this.far) { this.far.removeFromParent(); this.far.geometry.dispose(); this.far.dispose?.(); }
    this.mesh = this.far = this.swimAttr = this.farSwim = this.bendAttr = this.farBend = null;
    this.present = 0; this.awake = false;
  }
  /** Bytes of GPU buffers this population holds (geometry and instance data), for memory reports. */
  bytes() {
    let b = 0;
    for (const m of [this.mesh, this.far]) if (m) {
      for (const k in m.geometry.attributes) b += m.geometry.attributes[k].array.byteLength;
      if (m.geometry.index) b += m.geometry.index.array.byteLength;
      b += m.instanceMatrix.array.byteLength;
    }
    return b;
  }

  inZone(x, z) { NUM[0] = x; NUM[1] = z; return this.inZoneIn(); }
  inZoneIn() { const k = zoneKindIn(); return this.zones.has(k) || (this.wreckToo && k === 'wreck' && !isHome()); }
  wants(kinds) { for (const k of this.zones) if (kinds.has(k)) return true; return this.wreckToo && kinds.has('wreck') && !isHome() && listedHere(this.sp); }
  // Take a group out of the water until a later relocation finds a place for it.
  hide(g, F, retry) {
    for (let i = g.i0; i < g.i1; i++) this.gone[i] = 1e9;
    g.hx = g.cx = F.x + 1e4; g.hz = g.cz = F.z;   // far away, so the next relocation check moves it
    g.minD = 1e4; g.retry = retry; g.hidden = true;
    return false;
  }
  floor(x, z) { return this.grid.q(x, z); }
  /** floor and floorNear with their numbers in NUM (regs.js): place, and for floorNear the animal's height; the floor comes back in NUM[0]. */
  floorNearIn() { const x = NUM[0], z = NUM[1], y = NUM[2]; this.grid.qIn(); const g = NUM[0]; if (this.grid.steep && y < g + 0.7) NUM[0] = this.ground(x, z); }
  floorNear(x, z, y) { const g = this.grid.q(x, z); return this.grid.steep && y < g + 0.7 ? this.ground(x, z) : g; }   // exact beside a rock
    // the kept lattice (lifefloor.js): what a swimming animal asks every frame
  ground(x, z) { const g = this.world.groundAt ? this.world.groundAt(x, z) : -30; return Number.isFinite(g) ? g : -30; }
  // Vertical band available to this species above seabed height gy, for an animal of scale sc.
  // Sets this.bTop / this.bBot (no allocation); returns true when the water is deep enough for it.
  bandAt(gy, sc) {
    this.bTop = -0.6 - this.halfH * sc;
    this.bBot = gy + 0.4 + this.halfH * sc * 1.6;
    return this.bBot <= this.bTop - 0.1;
  }
  floorAt(gy, sc) { return gy + this.halfH * sc * 0.9 + 0.08; }   // hard limit: the body never touches the seabed
  // A step onto seabed gy is refused when the water there is too shallow (and no deeper than here),
  // or when the seabed rises faster than the animal can climb this frame.
  blocked(gy, gHere, sc, y, climb) { return (!this.bandAt(gy, sc) && gy > gHere - 0.005) || this.floorAt(gy, sc) > y + climb; }
  pickDepth(x, z) { NUM[0] = x; NUM[1] = z; this.pickDepthIn(); return NUM[0]; }
  pickDepthIn() {   // (the place, and the answer, in NUM: regs.js)
    this.grid.qIn(); const gy = NUM[0], hh = this.halfH * this.num[2]; this.bTop = -0.6 - hh; this.bBot = gy + 0.4 + hh * 1.6;   // (bandAt)
    const top = this.bTop, bottom = this.bBot;
    let d0 = this.num[10], d1 = this.num[11];
    if (this.rises && ENV.night > 0.5) { d0 = Math.max(-1.5, d0 * 0.25); d1 = Math.min(d0 - 1, d1 * 0.35); }   // deep fish come up at night
    const above = this.num[7], y = above === above ? gy + above * (1 - 0.55 * this.sl) : d0 + (d1 - d0) * this.r();
    NUM[0] = bottom > top ? top : Math.min(top, Math.max(bottom, y));
  }

  /** True when a big animal (a whale, a large shark) of length L put at (x, z) would sit inside another big one already present. */
  crowded(x, z, L, skip) {
    const all = Population.all; if (!all) return false;
    for (const o of all) {
      if (!o.mesh || !o.awake || o.benched || o.sp.length < BIG_SPAWN_L) continue;
      for (const og of o.groups) {
        if (og === skip || og.hidden) continue;
        const gx = og.hx - x, gz = og.hz - z, rr = og.ext + L + 40; if (gx * gx + gz * gz > rr * rr) continue;
        for (let i = og.i0; i < og.i1; i++) {
          if (o.gone[i] > 0) continue;
          const dx = o.p[i * 3] - x, dz = o.p[i * 3 + 2] - z, lim = 0.5 * (L + o.sp.length * o.scale[i] / (o.sp.show ?? 1)) + 6;
          if (dx * dx + dz * dz < lim * lim) return true;
        }
      }
    }
    return false;
  }

  // Put a group somewhere sensible: around the focus at the start, or later out of view (ahead of a
  // moving focus, anywhere around a slow one). Returns false when no hidden spot was found.
  place(g, F, initial) {
    const r = this.r, B = this.B, spread = B.radius ?? 1, need = -(B.minWater ?? 2);
    const keep = initial ? 0 : RELOC_MIN + spread * 2;
    // None of this species' zones near the focus: stay out of the water (cheap, no search).
    if (F.kinds && !this.wants(F.kinds)) return this.hide(g, F, 2);
    if (this.benched) return this.hide(g, F, 10 + r() * 10);   // not on the roster (alive budget): later
    const sites = B.site ? SITES[B.site] : null;
    if (sites && !sites.length) return this.hide(g, F, 2);
    let x = F.x, z = F.z, ok = false, site = null;
    const bigL = this.sp.length * Math.max(...this.scale.slice(g.i0, g.i1)) / (this.sp.show ?? 1), big = this.sp.length >= BIG_SPAWN_L;
    for (let tries = 0; tries < 12 && !ok; tries++) {
      const a = initial ? r() * 6.283 : F.moving ? F.ang + (r() - 0.5) * 2.0 : r() * 6.283;
      const d = initial ? B.near[0] + (B.near[1] - B.near[0]) * r() : F.moving ? 88 + r() * 40 : 100 + r() * 40;
      x = F.x + Math.sin(a) * d; z = F.z + Math.cos(a) * d;
      if (sites) {   // home is a registered site (a wreck): a spot beside it
        site = siteNear(sites, x, z, 260, B.siteId); if (!site) continue;
        const sa = r() * 6.283, sd = (site.r ?? 8) * (B.siteId ? 0.25 : 0.6 + 0.8 * r());   // a named home: out of the wreck itself
        x = site.x + Math.sin(sa) * sd; z = site.z + Math.cos(sa) * sd;
        if (B.site === 'baitball') {   // hunters arrive from out of view and swim in to the ball
          const ax = site.x - F.x, az = site.z - F.z, ad = Math.hypot(ax, az) || 1;
          x = site.x + ax / ad * (VIEW_R + 8) + Math.sin(sa) * 6; z = site.z + az / ad * (VIEW_R + 8) + Math.cos(sa) * 6;
        }
      } else if (B.kind === 'reef') { const s = findShallow(this.world, x, z, r, B.floor); x = s.x; z = s.z; }
      const dF = Math.hypot(x - F.x, z - F.z);
      const keepHere = site && B.siteId ? 0 : site && B.site === 'baitball' ? Math.min(keep, VIEW_R) : keep;
      ok = this.ground(x, z) < need && dF >= keepHere && this.inZone(x, z) && (!site || dF < 140) && !(big && this.crowded(x, z, bigL, g));   // (a site too far off would be relocated at once)
    }
    // All tries hit land or shallows (e.g. the focus is a player on the island): search rings outward.
    for (let rad = 12; !ok && !sites && rad <= 320; rad += 10) {
      const a0 = r() * 6.283, n = Math.ceil(rad / 6);
      for (let j = 0; j < n && !ok; j++) {
        const a = a0 + 6.283 * j / n;
        x = F.x + Math.sin(a) * rad; z = F.z + Math.cos(a) * rad;
        ok = this.ground(x, z) < need && rad >= keep && this.inZone(x, z) && !(big && this.crowded(x, z, bigL, g));
      }
    }
    if (!ok) return this.hide(g, F, 2);   // no water of the right kind near: hide the group until a later relocation finds some
    // rarity.js: tier, time of day and (for legends) place, weather and moon decide whether the group is there at all.
    // Rolled only once a spot is found, so failed searches do not add rolls.
    const w = spawnWeight(this.sp, envCtx(F.x, F.z));
    if (w < 1 && r() >= w) { if (ENV.onPlace) ENV.onPlace(this.sp, false); return this.hide(g, F, (this.sp.legend ? 12 : 40) + r() * (this.sp.legend ? 18 : 60)); }
    if (g.hidden) { for (let i = g.i0; i < g.i1; i++) this.gone[i] = 0; g.hidden = false; }
    g.site = site; g.offZone = false;
    g.hx = g.cx = x; g.hz = g.cz = z; g.hy = g.ty = this.pickDepth(x, z); g.hvx = g.hvy = g.hvz = 0;
    g.R = 18 + r() * 18; g.ang = r() * 6.283; g.head = initial && F.moving ? F.ang + (r() - 0.5) : r() * 6.283;
    const cruise = this.sp.speed[0];
    for (let i = g.i0; i < g.i1; i++) {
      const k = i * 3;
      let px = x + gaussian(r) * spread, pz = z + gaussian(r) * spread, gy = this.ground(px, pz);
      if (big) {   // pod members start a body length apart, not inside one another
        for (let t = 0; t < 8; t++) {
          let hit = false;
          for (let j = g.i0; j < i && !hit; j++) { const dx = this.p[j * 3] - px, dz = this.p[j * 3 + 2] - pz, lim = 0.55 * this.sp.length * (this.scale[i] + this.scale[j]) / (this.sp.show ?? 1) + 2; hit = dx * dx + dz * dz < lim * lim; }
          if (!hit) break;
          px = x + gaussian(r) * spread * (1.5 + t * 0.5); pz = z + gaussian(r) * spread * (1.5 + t * 0.5);
        }
        gy = this.ground(px, pz);
      }
      if (!(gy < need)) { px = x; pz = z; gy = this.ground(x, z); }   // scatter landed on a shoal: start at the centre
      this.bandAt(gy, this.scale[i]);
      this.p[k] = px; this.p[k + 2] = pz;
      this.p[k + 1] = Math.max(this.floorAt(gy, this.scale[i]), Math.min(this.bTop, g.hy + gaussian(r) * spread * 0.3));
      this.v[k] = Math.sin(g.head) * cruise; this.v[k + 1] = 0; this.v[k + 2] = Math.cos(g.head) * cruise;
      this.fl[k] = this.fl[k + 1] = this.fl[k + 2] = 0;
      this.yaw[i] = g.head; this.yr[i] = 0; this.pitch[i] = 0; this.roll[i] = 0; this.arcT[i] = -1; this.gy[i] = NaN;
    }
    g.ext = spread * 4 + 1; g.minD = Math.hypot(x - F.x, z - F.z) - g.ext;
    if (ENV.onPlace) ENV.onPlace(this.sp, true);
    return true;
  }

  // A caught animal comes back: at its group when that is out of view, otherwise from just beyond the
  // edge of view, from where it swims back to the group.
  revive(g, i, F) {
    const B = this.B, k = i * 3, sc = this.scale[i], spread = B.radius ?? 1;
    let x = g.hx, z = g.hz;
    const dh = Math.hypot(x - F.x, z - F.z);
    if (dh < VIEW_R + spread * 2 + 4 || !(this.ground(x, z) < -(B.minWater ?? 2))) {
      const base = dh > 1e-3 ? Math.atan2(x - F.x, z - F.z) : this.r() * 6.283;
      let ok = false;
      for (let tr = 0; tr < 9 && !ok; tr++) {
        const a = base + ((tr + 1) >> 1) * 0.45 * (tr & 1 ? 1 : -1);
        x = F.x + Math.sin(a) * (VIEW_R + 8); z = F.z + Math.cos(a) * (VIEW_R + 8);
        ok = this.ground(x, z) < -(B.minWater ?? 2);
      }
      if (!ok) { this.gone[i] = 1; return; }   // no hidden water to come from: try again in a second
    }
    const gy = this.ground(x, z), valid = this.bandAt(gy, sc);
    const y = valid ? clamp(g.hy, this.bBot, this.bTop) : this.bTop;
    this.p[k] = x; this.p[k + 1] = Math.max(y, this.floorAt(gy, sc)); this.p[k + 2] = z;
    const hx = g.hx - x, hz = g.hz - z, hd = Math.hypot(hx, hz), c = this.sp.speed[0];
    const a = hd > 1 ? Math.atan2(hx, hz) : g.head;
    this.v[k] = Math.sin(a) * c; this.v[k + 1] = 0; this.v[k + 2] = Math.cos(a) * c;
    this.fl[k] = this.fl[k + 1] = this.fl[k + 2] = 0;
    this.yaw[i] = a; this.yr[i] = 0; this.pitch[i] = 0; this.roll[i] = 0; this.arcT[i] = -1;
    this.gone[i] = 0; this.gy[i] = NaN;
  }

  // Move the group's home point (the thing members follow). Vertical moves are rate limited and the
  // home velocity is capped so members never get a sudden kick.
  moveHome(g, t, F) {   // (dt: this.dtw)
    const dt = this.dtw, B = this.B, sp = this.sp, ox = g.hx, oy = g.hy, oz = g.hz, M = this.num, show = M[2], len = M[1], rad = M[3];
    const need = M[0], vr = this.vr * 0.6;
    let ty;
    if (B.kind === 'reef') {
      g.hx = g.cx + Math.sin(t * 0.07 + g.seed) * 1.5; g.hz = g.cz + Math.cos(t * 0.05 + g.seed) * 1.5;
      NUM[0] = g.hx; NUM[1] = g.hz; this.pickDepthIn(); ty = NUM[0];
    } else if (B.kind === 'patrol') {
      g.ang += dt * M[8] / g.R * g.dir;
      const R = g.R * (1 + 0.3 * Math.sin(g.ang * 2 + g.seed));
      g.hx = g.cx + Math.sin(g.ang) * R; g.hz = g.cz + Math.cos(g.ang) * R;
      NUM[0] = g.hx; NUM[1] = g.hz; this.grid.qIn(); if (NUM[0] > need) { g.cx += (g.cx - g.hx) * 0.4 * dt; g.cz += (g.cz - g.hz) * 0.4 * dt; }
      NUM[0] = g.hx; NUM[1] = g.hz; this.grid.qIn(); this.bTop = -0.6 - this.halfH * show; this.bBot = NUM[0] + 0.4 + this.halfH * show * 1.6;   // (bandAt)
      const y = Math.min(M[10], Math.max(M[11], -4.5 + 2.5 * Math.sin(t * 0.09 + g.seed)));
      ty = this.bBot > this.bTop ? this.bTop : Math.min(this.bTop, Math.max(this.bBot, y));
    } else {
      let speed = M[8] * (1 - 0.7 * this.sl), bow = false;
      if (B.kind === 'pod') {
        g.modeT -= dt;
        if (g.modeT < 0) { g.mode = g.mode === 'bow' ? 'roam' : 'bow'; const q = this.r(); g.modeT = g.mode === 'bow' ? 25 + q * 15 : 20 + q * 25; const e = q * 13.7 % 1; g.cut = 32 * e * e; }   // (cut: they may lose interest this many seconds early: sometimes a short look, sometimes a long ride)
        bow = g.mode === 'bow' && g.modeT > (g.cut ?? 0) && F.speed > 2 && B.bow !== false && !this.sw;   // only a boat under way has a bow wave to ride
      }
      if (bow) {   // ride ahead of the bow: the pod's home beyond her stem by part of its spread and half a body (a member that drops back is steered off her)
        let tx, tz, ang = F.ang;
        if (HULL.on) { const s = HULL.mid + HULL.hl + 0.3 * Math.min(rad, 6) + 0.5 * len * show + 1; tx = HULL.x + HULL.fx * s; tz = HULL.z + HULL.fz * s; ang = Math.atan2(HULL.fx, HULL.fz); }
        else { const ride = 7 + Math.max(0, (F.bow ?? 3.5) - 3.5) * 1.4; tx = F.x + F.fx * ride; tz = F.z + F.fz * ride; }
        const dx = tx - g.hx, dz = tz - g.hz, d = Math.hypot(dx, dz);
        const step = Math.min(d, Math.max(M[8], F.speed + 1.5) * (d > 12 ? 1.6 : 1) * dt);
        if (d > 1e-3) { g.hx += dx / d * step; g.hz += dz / d * step; g.head = Math.atan2(dx, dz); }
        if (d < 4) g.head = ang;
      } else {
        g.head += dt * (Math.sin(t * 0.11 + g.seed) * 0.25 + Math.sin(t * 0.047 + g.seed * 2) * 0.2) * M[4];
        if (g.site) {   // keep near its wreck
          const sx = g.site.x - g.hx, sz = g.site.z - g.hz;
          if (sx * sx + sz * sz > M[5] ** 2) g.head += Math.min(1, Math.max(-1, wrap(Math.atan2(sx, sz) - g.head))) * dt * 0.8;
        }
        if (len >= BIG_SPAWN_L) this.spaceHome(g, dt, speed);   // big animals' groups steer their paths apart (see spaceHome)
        const la = 10 + speed * 3, ax = g.hx + Math.sin(g.head) * la, az = g.hz + Math.cos(g.head) * la;
        NUM[0] = ax; NUM[1] = az; this.grid.qIn(); let shoal = NUM[0] > need; if (!shoal) { NUM[0] = ax; NUM[1] = az; shoal = !this.inZoneIn(); }
        if (shoal) {     // shallows (or the edge of its zone) ahead: turn toward the deeper side
          if (!g.avoid) {
            const gl = this.floor(g.hx + Math.sin(g.head + 0.9) * la, g.hz + Math.cos(g.head + 0.9) * la);
            const gr = this.floor(g.hx + Math.sin(g.head - 0.9) * la, g.hz + Math.cos(g.head - 0.9) * la);
            g.avoid = gl < gr ? 1 : -1;
          }
          g.head += g.avoid * 1.4 * dt; speed *= 0.6;
        } else g.avoid = 0;
        g.hx += Math.sin(g.head) * speed * dt; g.hz += Math.cos(g.head) * speed * dt;
      }
      g.tyT -= dt;
      if (g.tyT < 0) { g.tyT = 8 + this.r() * 12; NUM[0] = g.hx; NUM[1] = g.hz; this.pickDepthIn(); g.ty = NUM[0]; }
      if (B.above != null) { NUM[0] = g.hx; NUM[1] = g.hz; this.pickDepthIn(); g.ty = NUM[0]; }
      NUM[0] = g.hx; NUM[1] = g.hz; this.grid.qIn(); this.bTop = -0.6 - this.halfH * show; this.bBot = NUM[0] + 0.4 + this.halfH * show * 1.6;   // (bandAt)
      ty = this.bBot > this.bTop ? this.bTop : Math.min(this.bTop, Math.max(this.bBot, g.ty));
    }
    if (HULL.on && B.kind !== 'reef' && g.hy + this.halfH * show + 1.5 > -HULL.dr) {   // the home of a group at her depth goes round the player's boat, not through her (a school deeper than her keel may still pass under her)
      const clr = 0.5 * len * show + Math.min(rad, 6);
      if (hullPush(g.hx, -0.5, g.hz, clr, 0.5, g.dir) > 0) { g.hx += HP.x; g.hz += HP.z; }
    }
    g.hy += Math.min(vr * dt, Math.max(-vr * dt, (ty - g.hy) * (1 - Math.exp(-0.5 * dt))));
    const k = 1 / Math.max(dt, 1e-4), cap = M[9] * 1.6;
    g.hvx = (g.hx - ox) * k; g.hvy = Math.min(vr, Math.max(-vr, (g.hy - oy) * k)); g.hvz = (g.hz - oz) * k;
    HY[0] = g.hvx; HY[1] = g.hvz; hypot2In(); const hs = HY[0];
    if (hs > cap) { g.hvx *= cap / hs; g.hvz *= cap / hs; }
  }

  update(dt0, t, F) {
    let dt = dt0; this.fx = F.x; this.fy = F.y ?? 0; this.fz = F.z;
    if (!(dt > 0)) { this.write(); return; }
    // A species none of whose animals is near the eye is moved every second or third frame, by that much more: at that range the
    // step is under a pixel or two. (Never for whales and dolphins, nor when frames are long.)
    if (dt < 0.025 && !this.bigBody && this.B.kind !== 'pod' && !this.B.leap) {
      let near = Infinity; for (const g of this.groups) if (!g.hidden && g.minD < near) near = g.minD;
      const every = near > 70 ? 3 : near > (this.sp.speed[0] > 1.2 ? 45 : 28) ? 2 : 1;
      this.owed = (this.owed ?? 0) + dt;
      if (every > 1 && ++this.skip % every) return;   // (its matrices stand as they are)
      dt = this.owed; this.owed = 0;
    }
    this.sl = this.rests ? ENV.sleep : 0;   // resting at night: slow, low, close to the reef
    const sp = this.sp, B = this.B, p = this.p, v = this.v, fl = this.fl, cruise = sp.speed[0] * (1 - 0.7 * this.sl), vmax = sp.speed[1] * (1 - 0.5 * this.sl);
    const pod = B.kind === 'pod', need = -(B.minWater ?? 2);
    const diver = F.y < -1 && sp.family === 'bony' && sp.length < 1;   // reef fish keep a little away from a diver
    const kFlee = Math.exp(-FLEE_DECAY * dt), vmin = cruise * (B.kind === 'reef' ? 0.25 : 0.45);
    const R2 = (B.radius ?? 1) ** 2, rs2 = (B.sep ?? 1) ** 2, sk = (B.sepK ?? 1) * (B.sep ?? 1) * cruise * 0.3;
    const climb = (vmax * 0.7 + 0.5) * dt + 0.02, kAg = (1 - Math.exp(-B.agility * dt));
    this.dtw = dt; this.k12 = (1 - Math.exp(-12 * dt)); this.k3 = (1 - Math.exp(-3 * dt)); this.kP = (1 - Math.exp(-(pod ? 6 : 3) * dt));   // per-frame smoothing factors for orient()
    OK[0] = this.yawMax; OK[1] = this.small ? 1.4 : 0.6; OK[2] = this.k12; OK[3] = this.k3; OK[4] = this.kP; OK[5] = Math.min(pod ? 2.5 : 1.2, this.pitchMax); OK[6] = this.archW; OK[7] = sp.length; OK[8] = this.tail ? 0 : sp.swim.freq; OK[9] = this.arcP ? this.arcP.T : 1.6;
    const pull = this.num[6]; let present = 0;
    const slip = this.slip;
    for (const g of this.groups) {
      // Relocate a group only when every member is well out of view: far away, or left behind a boat.
      const ox = g.hx - F.x, oz = g.hz - F.z, od = (HY[0] = ox, HY[1] = oz, hypot2In(), HY[0]);
      g.retry -= dt;
      const far = od > 150 && g.minD > VIEW_R + 10;
      const behind = F.speed > Math.max(2.5, cruise) && B.kind !== 'reef' && g.minD > VIEW_R + 12 && od > 70 && ox * F.fx + oz * F.fz < -0.3 * od;
      const off = g.offZone && g.minD > VIEW_R + 10;   // wandered out of its zone, out of view: move it somewhere right
      if ((far || behind || off) && g.retry <= 0 && (PLACE.fixed ? PLACE.n++ < 4 : PLACE.ms < PLACE_MS)) {   // (over the frame's placement budget: next frame; the group is out of view)
        const tp = performance.now(), placed = this.place(g, F, false);
        PLACE.ms += performance.now() - tp;
        if (!placed) g.retry = Math.max(g.retry, 2);
        // Performance: with the focus far inland (a summit) the only water is past 150 m, so the new spot counts as "far"
        // again and the group was searched for a new one every frame (about 10 ms a step on Emberpeak). Look again in 4 s.
        else if ((g.hx - F.x) ** 2 + (g.hz - F.z) ** 2 > 150 * 150) g.retry = 4;
      }
      this.moveHome(g, t, F);
      const nearHull = HULL.on && (HY[0] = g.hx - HULL.x, HY[1] = g.hz - HULL.z, hypot2In(), HY[0]) < g.ext + this.reach + HULL.hl + Math.abs(HULL.mid) + 6 + HULL.sp * 1.5;   // (bodies of this group can reach her this frame or in the next 1.5 s)
      const hunts = this.small ? huntersNear(g.hx, g.hz, g.ext) : null, hunted = hunts !== null && hunts.length > 0;
      const multi = g.i1 - g.i0 > 1 && !this.big;
      let mcx = 0, mcy = 0, mcz = 0, mvx = 0, mvy = 0, mvz = 0, mn = 0, cs = 1;
      if (this.big) {   // school sums and a separation grid, both from the start-of-frame positions
        const H = this.hStart, idx = this.hIdx, cell = this.hCell, mask = this.hMask;
        cs = Math.sqrt(rs2) + 0.06; H.fill(0);   // cell ~ separation radius: the 3 x 3 x 3 block around an animal covers it
        for (let i = g.i0; i < g.i1; i++) {
          const k = i * 3, c = i - g.i0;
          if (this.gone[i] > 0) { cell[c] = -1; continue; }
          mcx += p[k]; mcy += p[k + 1]; mcz += p[k + 2]; mvx += v[k]; mvy += v[k + 1]; mvz += v[k + 2]; mn++;
          cell[c] = hashCell(Math.floor(p[k] / cs), Math.floor(p[k + 1] / cs), Math.floor(p[k + 2] / cs)) & mask;
          H[cell[c] + 1]++;
        }
        for (let h = 0; h < mask + 1; h++) H[h + 1] += H[h];
        for (let c = 0; c < g.i1 - g.i0; c++) if (cell[c] >= 0) idx[H[cell[c]]++] = c + g.i0;
        for (let h = mask; h > 0; h--) H[h] = H[h - 1];   // restore bucket starts
        H[0] = 0;
      }
      let minD2 = Infinity, ext2 = 0;
      for (let i = g.i0; i < g.i1; i++) {
        const k = i * 3;
        if (this.gone[i] > 0) {
          this.gone[i] -= dt;
          if (this.gone[i] > 0) continue;
          this.revive(g, i, F);
          if (this.gone[i] > 0) continue;
        }
        present++;
        if (this.sw) { this.swimSeal(i, g, dt, F, nearHull); const fx = p[k] - F.x, fz = p[k + 2] - F.z, hx = p[k] - g.hx, hz = p[k + 2] - g.hz; minD2 = Math.min(minD2, fx * fx + fz * fz); ext2 = Math.max(ext2, hx * hx + hz * hz); continue; }
        const px = p[k], py = p[k + 1], pz = p[k + 2], sc = this.scale[i];
        // desired velocity = group motion + spring to home + boids + wander + diver avoidance + flee
        let dx = g.hvx + (g.hx - px) * pull, dy = g.hvy + (g.hy - py) * pull, dz = g.hvz + (g.hz - pz) * pull;
        if (multi) {
          let cx = 0, cy = 0, cz = 0, ax = 0, ay = 0, az = 0, sx = 0, sy = 0, sz = 0, nc = 0;
          for (let j = g.i0; j < g.i1; j++) {
            if (j === i) continue;
            const q = j * 3, ex = p[q] - px, ey = p[q + 1] - py, ez = p[q + 2] - pz, d2 = ex * ex + ey * ey + ez * ez;
            if (d2 > R2 || this.gone[j] > 0) continue;
            nc++; cx += ex; cy += ey; cz += ez; ax += v[q]; ay += v[q + 1]; az += v[q + 2];
            if (d2 < rs2) { const w = 1 / (d2 + 0.01); sx -= ex * w; sy -= ey * w; sz -= ez * w; }
          }
          if (nc) {
            dx += cx / nc * 0.4 + (ax / nc - v[k]) * 0.5 + sx * sk;
            dy += cy / nc * 0.4 + (ay / nc - v[k + 1]) * 0.5 + sy * sk * 0.5;
            dz += cz / nc * 0.4 + (az / nc - v[k + 2]) * 0.5 + sz * sk;
          }
        }
        if (this.big && mn > 1) {
          const m1 = 1 / (mn - 1), ccx = (mcx - px) * m1 - px, ccy = (mcy - py) * m1 - py, ccz = (mcz - pz) * m1 - pz;
          if (ccx * ccx + ccy * ccy + ccz * ccz < R2 * 4) {   // stragglers far from the school just follow home
            dx += ccx * 0.4 + ((mvx - v[k]) * m1 - v[k]) * 0.5;
            dy += ccy * 0.4 + ((mvy - v[k + 1]) * m1 - v[k + 1]) * 0.5;
            dz += ccz * 0.4 + ((mvz - v[k + 2]) * m1 - v[k + 2]) * 0.5;
          }
          // (a rare hash collision between two of the 27 cells only counts a close neighbour twice)
          let sx = 0, sy = 0, sz = 0;
          const H = this.hStart, idx = this.hIdx, mask = this.hMask;
          const cx0 = Math.floor(px / cs) - 1, cy0 = Math.floor(py / cs) - 1, cz0 = Math.floor(pz / cs) - 1;
          for (let a = 0; a < 3; a++) {
            const ha = Math.imul(cx0 + a, 73856093);
            for (let b = 0; b < 3; b++) {
              const hb = ha ^ Math.imul(cy0 + b, 19349663);
              for (let c = 0; c < 3; c++) {
                const h = (hb ^ Math.imul(cz0 + c, 83492791)) & mask;
                for (let e = H[h], e1 = H[h + 1]; e < e1; e++) {
                  const j = idx[e];
                  if (j === i) continue;
                  const q = j * 3, ex = p[q] - px, ey = p[q + 1] - py, ez = p[q + 2] - pz, d2 = ex * ex + ey * ey + ez * ez;
                  if (d2 < rs2) { const w = 1 / (d2 + 0.01); sx -= ex * w; sy -= ey * w; sz -= ez * w; }
                }
              }
            }
          }
          dx += sx * sk; dy += sy * sk * 0.5; dz += sz * sk;
        }
        const spaced = this.bigBody && this.spaceBody(i, g, px, py, pz, BIG_SEP);
        if (spaced) {   // a body that would touch another big animal's is pushed off it (pods only sideways) and swims along with it, not across it
          const f = Math.max(cruise, 0.8) * 3, al = Math.min(1, BIG_SEP[6]) * 0.4, wv = BIG_SEP[6] > 1e-6 ? 1 / BIG_SEP[6] : 0;
          dx += (BIG_SEP[3] * wv - dx) * al + BIG_SEP[0] * f; dz += (BIG_SEP[5] * wv - dz) * al + BIG_SEP[2] * f; if (!pod) dy += BIG_SEP[1] * f * 0.5;
        }
        if (nearHull) {   // steer off the player's boat: where this body will be in 1.2 s relative to her (she may be sailing at it)
          const tau = 1.2, d0 = (PU[0] = px + (v[k] - HULL.vx) * tau, PU[1] = Math.min(py, 0), PU[2] = pz + (v[k + 2] - HULL.vz) * tau, PU[4] = 1.0, this.hullBodyIn(i, false), HP.d);   // (one in the air now may come down on her: her side reaches up to it)
          if (d0 > 0) { const f = (Math.max(cruise, 1) + HULL.sp) * 1.5 * Math.min(1, d0 / 1.5) / d0; dx += HP.x * f; dz += HP.z * f; }
        }
        const wa = t * 0.6 + i * 2.39;   // per-animal wander
        dx += Math.sin(wa) * cruise * 0.25; dz += Math.cos(wa * 0.83) * cruise * 0.25; dy += Math.sin(wa * 0.7) * cruise * 0.05;
        const hiding = this.hT[i] > 0;
        if (hiding) {   // ducking behind cover (hideAt): ease to the spot and hold it; a close diver still drives it off below
          this.hT[i] -= dt;
          const hx = this.hd[k] - px, hy = this.hd[k + 1] - py, hz = this.hd[k + 2] - pz, hl = Math.sqrt(hx * hx + hy * hy + hz * hz);
          const hs = Math.min(cruise * 1.8 + 0.4, hl * 2.2), f = hl > 1e-4 ? hs / hl : 0;
          dx = hx * f; dy = hy * f * 0.6; dz = hz * f;
        }
        if (diver) {
          const ex = px - F.x, ey = py - F.y, ez = pz - F.z, d2 = ex * ex + ey * ey + ez * ez;
          if (d2 < 9 && d2 > 1e-6) {
            const d = Math.sqrt(d2), f = Math.max(cruise, 0.5) * 1.5 * (1 - d / 3) / d;
            dx += ex * f; dy += ey * f * 0.4; dz += ez * f;
          }
        }
        let dread = 0;
        if (hunted && huntPush(hunts, px, py, pz) > 0) {   // a hunter near: aside, out of its way, and back together behind it
          dread = HP3[3]; const f = vmax * 1.6; dx += HP3[0] * f; dy += HP3[1] * f; dz += HP3[2] * f;
        }
        const fm = Math.sqrt(fl[k] * fl[k] + fl[k + 1] * fl[k + 1] + fl[k + 2] * fl[k + 2]);
        let fear = dread;
        if (fm > 0.02) {
          dx += fl[k]; dy += fl[k + 1]; dz += fl[k + 2];
          fear = Math.max(fear, Math.min(1, fm / Math.max(cruise, 0.5)));
          fl[k] *= kFlee; fl[k + 1] *= kFlee; fl[k + 2] *= kFlee;
        } else if (fm > 0) fl[k] = fl[k + 1] = fl[k + 2] = 0;
        const a = fear > 0 ? (1 - Math.exp(-(B.agility + 8 * fear) * dt)) : kAg;
        let vx = v[k] + (dx - v[k]) * a, vy = v[k + 1] + (dy - v[k + 1]) * a, vz = v[k + 2] + (dz - v[k + 2]) * a;
        let s;
        if (pod) { vy = 0; s = Math.sqrt(vx * vx + vz * vz); }   // a dolphin's depth comes from porpoise()
        else {
          const hs = Math.sqrt(vx * vx + vz * vz);
          vy = Math.min(hs * 0.45 + 0.1 + fm * 0.3, Math.max(-hs * 0.45 - 0.1 - fm * 0.3, vy));   // no steep climbs
          s = Math.sqrt(vx * vx + vy * vy + vz * vz);
        }
        const cap = vmax * (1 + dread) + fm;
        if (s > cap) { const f = cap / s; vx *= f; vy *= f; vz *= f; s = cap; }
        else if (s < vmin) {
          const fx = Math.sin(this.yaw[i]), fz = Math.cos(this.yaw[i]);
          vx += fx * (vmin - s); vz += fz * (vmin - s); s = vmin;
        }
        // Horizontal step. Never step into water too shallow for the species, or onto seabed rising
        // faster than the animal can climb: turn down the slope instead (smoothly) and hold position.
        let gP = this.gy[i];
        if (gP !== gP) { NUM[0] = px; NUM[1] = pz; this.grid.qIn(); gP = NUM[0]; }
        // (positions are stored as float32: test the terrain at exactly the stored point)
        let sdx = 0, sdz = 0;
        if (spaced) {   // and at once, not only through the smoothed steering: a sideways slide of up to 0.8 m/s off the other body, growing with the overlap (the heading is left alone)
          const ax = BIG_SEP[0], az = BIG_SEP[2], am = Math.sqrt(ax * ax + az * az), lim = Math.min(0.8, am * 1.5) * dt;
          if (am > 1e-6) { sdx = ax / am * lim; sdz = az / am * lim; }
        }
        // it swims where it points: the forward part of its velocity in full, the sideways part as slip, never backwards
        let mx = vx, mz = vz;
        if (!pod) {
          const fx = Math.sin(this.yaw[i]), fz = Math.cos(this.yaw[i]), fw = Math.max(vx * fx + vz * fz, 0), sd = Math.min(0.5, Math.max(-0.5, (vx * fz - vz * fx) * slip));
          mx = fx * fw + fz * sd; mz = fz * fw - fx * sd;
        }
        let nx = Math.fround(px + mx * dt + sdx), nz = Math.fround(pz + mz * dt + sdz), gN; NUM[0] = nx; NUM[1] = nz; NUM[2] = py; this.floorNearIn(); gN = NUM[0];
        // (blocked(), bandAt() and floorAt() written out here: as calls their numbers were a dozen objects for every animal, every frame)
        const hSc = this.halfH * sc, hiB = -0.6 - hSc;
        if (!hiding && ((!(gN + 0.4 + hSc * 1.6 <= hiB - 0.1) && gN > gP - 0.005) || gN + hSc * 0.9 + 0.08 > py + climb)) {   // (a fish ducking behind a head skims up its flank: the floor limit below keeps it off the rock)
          const gx = this.floor(nx + 1, nz) - this.floor(nx - 1, nz), gz = this.floor(nx, nz + 1) - this.floor(nx, nz - 1);
          const gl = Math.hypot(gx, gz), b = (1 - Math.exp(-5 * dt));
          if (gl > 1e-6) { vx += (-gx / gl * cruise - vx) * b; vz += (-gz / gl * cruise - vz) * b; }
          else { const c = Math.cos(2 * dt), sn = Math.sin(2 * dt), tx = vx * c - vz * sn; vz = vx * sn + vz * c; vx = tx; }
          fl[k] *= 0.5; fl[k + 2] *= 0.5;
          nx = Math.fround(px + vx * dt); nz = Math.fround(pz + vz * dt); NUM[0] = nx; NUM[1] = nz; NUM[2] = py; this.floorNearIn(); gN = NUM[0];
          if (this.blocked(gN, gP, sc, py, climb)) { nx = px; nz = pz; gN = gP; }
        }
        const loB = gN + 0.4 + hSc * 1.6, valid = loB <= hiB - 0.1, floor = gN + hSc * 0.9 + 0.08;
        let ny, vyO;
        if (pod) {
          ny = Math.max(floor, this.porpoise(i, dt, py, loB, spaced));
          vyO = (ny - py) / dt;
        } else {
          // soft depth band: an animal outside it is eased back at a limited rate, never snapped
          let lo = loB, hi = hiB;
          if (!valid) lo = hi = Math.max(floor, (lo + hi) * 0.5);
          ny = py + vy * dt;
          const lim = this.vr * dt, damp = 1 - (1 - Math.exp(-4 * dt));
          if (ny > hi) { ny = py > hi ? Math.max(hi, Math.min(ny, py) - lim) : hi; if (vy > 0) vy *= damp; }
          else if (ny < lo) { ny = py < lo ? Math.min(lo, Math.max(ny, py) + lim) : lo; if (vy < 0) vy *= damp; }
          // hard limits: just under the surface, never into the seabed
          const ceil = -0.25 - this.halfH * sc * 0.5;
          if (ny > ceil) { ny = Math.max(floor, ceil); if (vy > 0) vy = 0; }
          if (ny < floor) { ny = floor; if (vy < 0) vy = 0; }
          vyO = vy;
          if (B.leap) {   // flying fish: burst out of the water, glide a few metres, drop back in
            const Lp = B.leap;
            if (this.arcT[i] >= 0) {
              this.arcT[i] += dt;
              const u = this.arcT[i] / Lp.T;
              if (u >= 1) { this.arcT[i] = -1; this.arcNext[i] = Lp.every[0] + this.r() * (Lp.every[1] - Lp.every[0]); }
              else {
                const b = this.arcBase[i];
                ny = b + (Lp.h - b) * Math.pow(Math.sin(Math.PI * u), 0.4); vyO = (ny - py) / dt; vy = 0;
                const fx = Math.sin(this.yaw[i]), fz = Math.cos(this.yaw[i]);
                vx = fx * Lp.speed; vz = fz * Lp.speed; s = Lp.speed;
                nx = Math.fround(px + vx * dt); nz = Math.fround(pz + vz * dt); NUM[0] = nx; NUM[1] = nz; NUM[2] = py; this.floorNearIn(); gN = NUM[0];
                if (gN > -0.3) { nx = px; nz = pz; gN = gP; }
              }
            } else if ((this.arcNext[i] -= dt) < 0 && py > -1.2 && fear < 0.5) { this.arcT[i] = 0; this.arcBase[i] = py; }
          }
        }
        this.gy[i] = gN;
        p[k] = nx; p[k + 1] = ny; p[k + 2] = nz; v[k] = vx; v[k + 1] = pod ? 0 : vy; v[k + 2] = vz;
        OR[0] = dt; OR[1] = vx; OR[2] = vyO; OR[3] = vz; OR[4] = s; OR[5] = cruise; OR[6] = fear; this.orient(i);
        if (nearHull && this.slideOut(i)) { nx = p[k]; nz = p[k + 2]; this.gy[i] = this.floorNear(nx, nz, ny); }
        if (B.leap && this.arcT[i] >= 0) this.amp[i] = this.arcT[i] < 0.2 ? 1.5 : 0.12;   // a few hard beats, then a glide
        if (this.hunter && (i - g.i0) % 5 === 0 && this.scale[i] > 0 && (nx - F.x) ** 2 + (nz - F.z) ** 2 < 4900) addHunter(nx, ny, nz, mx, mz, 2.2 + sp.length * 2.4);   // (one in five of a hunting school, near enough to be seen: the table holds 24, and two tuna schools filled it)
        const fx = nx - F.x, fz = nz - F.z, hx = nx - g.hx, hz = nz - g.hz;
        minD2 = Math.min(minD2, fx * fx + fz * fz); ext2 = Math.max(ext2, hx * hx + hz * hz);
      }
      g.minD = Math.sqrt(minD2); g.ext = Math.sqrt(ext2) + 1;
    }
    this.present = present;
    if (this.mesh) this.mesh.visible = present > 0;
    this.write();
  }

  /** A seal's or sea lion's frame (sealswim.js), kept in water deep enough, off the others of its pod and off the player's hull. */
  swimSeal(i, g, dt, F, nearHull) {
    const k = i * 3, p = this.p, v = this.v, b = this.sw[i], L = this.sp.length * this.scale[i], fl = this.fl;
    if (!b.on || Math.abs(b.x - p[k]) + Math.abs(b.z - p[k + 2]) > 0.5) { b.on = true; b.L = L; b.yaw = this.yaw[i]; b.pitch = b.roll = b.yr = b.pr = 0; b.v = b.cruise; b.act = 'swim'; b.at = 0; b.y = p[k + 1]; }   // (it was just put here)
    b.x = p[k]; b.y = p[k + 1]; b.z = p[k + 2];
    SE.hx = g.hx; SE.hz = g.hz; SE.hy = g.hy; SE.R = 4 + (this.B.radius ?? 2); SE.who = F.y < -0.25 && Math.abs(F.x - b.x) < 22 && Math.abs(F.z - b.z) < 22 ? F : null; SE.goal = SE.fear = null;
    const fm = Math.hypot(fl[k], fl[k + 2]); if (fm > 0.35) { SF.x = fl[k] / fm; SF.z = fl[k + 2] / fm; SE.fear = SF; fl[k] = fl[k + 1] = fl[k + 2] = 0; }   // scare(): away from it
    if (this.hT[i] > 0) { this.hT[i] -= dt; SG.x = this.hd[k]; SG.y = this.hd[k + 1]; SG.z = this.hd[k + 2]; SE.goal = SG; }
    SE.floor = this.floorFn ??= (x, z) => this.floor(x, z);
    const x0 = b.x, y0 = b.y, z0 = b.z; swimStep(b, dt, SE);
    for (let j = g.i0; j < g.i1; j++) {   // not through one another
      if (j === i || this.gone[j] > 0) continue; const q = j * 3, dx = b.x - p[q], dy = b.y - p[q + 1], dz = b.z - p[q + 2], d = Math.hypot(dx, dy, dz), need = 0.62 * L;
      if (d < need && d > 1e-3) { const f = Math.min(0.9, (need - d) * 2.5) * dt / d; b.x += dx * f; b.z += dz * f; b.y += dy * f * 0.5; b.yr += Math.sign(dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw)) * 1.6 * dt; }
    }
    const gH = this.floor(x0, z0); let gN = this.floorNear(b.x, b.z, b.y);
    if (gN > -1.1 && gN > gH - 0.005 || gN + 0.2 * L > b.y + 0.12) {   // too shallow, or a wall of rock: it does not go there, and turns down the slope
      const gx = this.floor(b.x + 1, b.z) - this.floor(b.x - 1, b.z), gz = this.floor(b.x, b.z + 1) - this.floor(b.x, b.z - 1), gl = Math.hypot(gx, gz) || 1;
      b.x = x0; b.z = z0; gN = gH; b.v *= Math.exp(-3 * dt); b.tx = x0 - gx / gl * 9; b.tz = z0 - gz / gl * 9; if (b.act !== 'swim' && b.act !== 'breath') { b.act = 'swim'; b.at = 2.5; } b.yr += clamp(wrap(Math.atan2(-gx, -gz) - b.yaw) * 3, -2, 2) * dt * 4;
    }
    b.y = Math.max(b.y, Math.min(gN + 0.2 * L + 0.08, -0.2));
    p[k] = b.x; p[k + 1] = b.y; p[k + 2] = b.z; v[k] = (b.x - x0) / dt; v[k + 1] = (b.y - y0) / dt; v[k + 2] = (b.z - z0) / dt; this.gy[i] = gN;
    this.yaw[i] = b.yaw; this.pitch[i] = b.pitch; this.roll[i] = b.roll; this.yr[i] = b.yr; this.phase[i] = b.ph; this.amp[i] = b.amp;
    this.bend[i] = clamp(b.yr / 2.2, -1, 1); this.arch[i] += (clamp(b.pr * 0.5, -1, 1) - this.arch[i]) * this.k3;
    if (b.blow && this.wet) this.wet.air[i] = 1;
    if (nearHull && this.slideOut(i)) { b.x = p[k]; b.z = p[k + 2]; this.gy[i] = this.floorNear(b.x, b.z, b.y); }
    b.x = p[k]; b.z = p[k + 2];
    const A = this.mesh?.geometry.attributes; if (A?.aLand) poseSwim(b, A.aLand.array, A.aGait.array, i * 4), A.aLand.needsUpdate = A.aGait.needsUpdate = true;
  }

  // Dolphins: cruise at a shallow depth, then arc up so the back and fin break the surface, then dive.
  // The arc is base + h * sin^2(pi u): it leaves and rejoins the cruise depth with zero vertical speed.
  porpoise(i, dt, y, bottom, hold = false) {   // hold: touching another big body, so no new arc starts (it would rise or dive through it)
    const A = this.arcP, T = A.T, peak = A.top, ev = A.every;
    const top = -0.6 - this.halfH, base = Math.min(Math.max(A.base, bottom), top);
    if (this.arcT[i] >= 0) {
      this.arcT[i] += dt;
      const u = this.arcT[i] / T;
      if (u >= 1) { this.arcT[i] = -1; this.arcNext[i] = ev[0] + this.r() * (ev[1] - ev[0]); return this.arcBase[i]; }
      if (u > 0.4 && this.wet && this.wet.air[i] === 0) this.wet.air[i] = 1;   // its blowhole is clear: it breathes out (write)
      const sn = Math.sin(Math.PI * u);
      return this.arcBase[i] + (peak - this.arcBase[i]) * sn * sn;
    }
    this.arcNext[i] -= dt;
    const yy = y + Math.min(this.vr * dt, Math.max(-this.vr * dt, (base - y) * (1 - Math.exp(-1.5 * dt))));
    if (this.arcNext[i] < 0 && !hold && Math.abs(yy - base) < 0.4) { this.arcT[i] = 0; this.arcBase[i] = yy; if (this.wet) this.wet.air[i] = 0; }
    return yy;
  }

  // Heading follows the velocity through a rate-limited, smoothed yaw rate (no snaps, no flip-flopping
  // when the velocity reverses); pitch is rate limited too.
  orient(i) {   // (dt, vx, vy, vz, speed, cruise, fear come in OR: seven numbers handed over were seven objects an animal a frame)
    const dt = OR[0], vx = OR[1], vy = OR[2], vz = OR[3], s = OR[4], cruise = OR[5], fear = OR[6], yawMax = OK[0], k3 = OK[3], archW = OK[6], len = OK[7];
    const hs = Math.sqrt(vx * vx + vz * vz), pod = this.B.kind === 'pod';
    let dyaw = 0;
    if (hs > Math.max(0.03, cruise * 0.08)) {
      dyaw = Math.atan2(vx, vz) - this.yaw[i]; dyaw -= 6.283185307179586 * Math.round(dyaw / 6.283185307179586);   // (wrap)
      if (Math.abs(dyaw) > 2.6 && this.yr[i] * dyaw < 0) dyaw -= Math.sign(dyaw) * 6.2832;   // keep turning the same way
    }
    const maxR = yawMax * (1 + OK[1] * fear);
    this.yr[i] += (Math.min(maxR, Math.max(-maxR, dyaw * 6)) - this.yr[i]) * OK[2];
    { const a = this.yaw[i] + this.yr[i] * dt; this.yaw[i] = a - 6.283185307179586 * Math.round(a / 6.283185307179586); }
    const rate = this.yr[i];
    const pt = Math.min(pod ? 1 : 0.5, Math.max(pod ? -1 : -0.5, Math.atan2(vy, Math.max(hs, 0.05)))), pmax = OK[5] * dt;
    const dp = Math.min(pmax, Math.max(-pmax, (pt - this.pitch[i]) * OK[4]));
    this.pitch[i] += dp;
    if (dt > 1e-4) this.arch[i] += ((archW ? Math.min(3.2, Math.max(-3.2, 0.7 * dp / dt / Math.max(Math.sqrt(s * s + vy * vy), 0.5) * len * this.scale[i] / (2 * archW))) : Math.min(1, Math.max(-1, dp / dt * 0.8))) - this.arch[i]) * k3;   // render only: the body arches with its pitch rate
    const rt = Math.min(0.6, Math.max(-0.6, -rate * (this.sp.family === 'ray' ? 0.9 : 0.35)));
    this.roll[i] += (rt - this.roll[i]) * k3;
    const rel = s / cruise, u = this.arcT[i] / OK[9];
    const glide = pod && u > 0.35 && u < 0.9 ? 0.35 : 1;
    this.phase[i] += dt * 6.2832 * (this.tail ? beatHz(len * this.scale[i], pod ? Math.sqrt(s * s + vy * vy) : s) * (0.35 + 0.65 * glide) : OK[8] * Math.min(2, Math.max(0.4, 0.55 + 0.45 * rel)));   // big swimmers: the beat follows from speed over length (swimpose.js)
    this.amp[i] += (Math.min(1.5, Math.max(0.5, 0.75 + 0.3 * (rel - 1) + Math.abs(rate) * 0.5)) * glide - this.amp[i]) * k3;
    this.bend[i] += (Math.min(1, Math.max(-1, rate / (yawMax * 0.65))) - this.bend[i]) * k3;   // the body curves into the turn
  }

  // Big animals (BIG_SPAWN_L and longer) of different groups used to wander into one another (their groups' homes are each
  // pulled by its own wander, site leash and shallows turn, which can converge). Both of these read only the simulation's own
  // state (positions, headings, seeded scales), never the clock, so a co-op guest's replay stays the same as the host's.
  // spaceHome: a group's home turns away from, and drifts off, any other big group's home that is close enough for the bodies to meet.
  spaceHome(g, dt, speed) {
    const L = this.sp.length * (this.sp.show ?? 1);
    for (const o of Population.bigAll) {
      if (!o.mesh || !o.awake) continue;
      for (const og of o.groups) {
        if (og === g || og.hidden) continue;
        const dx = g.hx - og.hx, dz = g.hz - og.hz, R = g.ext + og.ext + 0.5 * (L + o.sp.length * (o.sp.show ?? 1)) + 10, d2 = dx * dx + dz * dz;
        if (d2 > R * R) continue;
        const d = Math.sqrt(d2), w = 1 - d / R, ux = d > 1e-3 ? dx / d : Math.sin(g.seed), uz = d > 1e-3 ? dz / d : Math.cos(g.seed);
        g.head += clamp(wrap(Math.atan2(ux, uz) - g.head), -1, 1) * dt * 1.2 * w;
        const push = Math.max(speed, 0.6) * 0.8 * w * dt; g.hx += ux * push; g.hz += uz * push;
      }
    }
  }
  // spaceBody: the unit push (scaled by how deep) that keeps animal i's body (a capsule along its heading) off every other big
  // animal's body near it, its own pod's included. Written to out; false when nothing is near.
  // (the body capsule per unit scale, from the model's own bounding box as avoid.js and its meter see it)
  capsule() {
    if (this.cap || !this.mesh) return this.cap;
    const g = this.mesh.geometry; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox;
    const r = Math.max((b.max.y - b.min.y) / 2, 0.3 * (b.max.x - b.min.x) / 2);
    return (this.cap = { r, h: Math.max((b.max.z - b.min.z) / 2 - r, 0), cy: (b.max.y + b.min.y) / 2, cz: (b.max.z + b.min.z) / 2 });
  }
  // hullBody: how deep animal i's body (its capsule along its heading and pitch, centred at x y z) is inside the player's hull
  // grown by m; HP gets the way out of the deepest point. 0 when clear.
  hullBody(i, x, y, z, m, ahead = false) { PU[0] = x; PU[1] = y; PU[2] = z; PU[4] = m; this.hullBodyIn(i, ahead); return HP.d; }
  hullBodyIn(i, ahead) {   // (the numbers in PU)
    const x = PU[0], y = PU[1], z = PU[2], m = PU[4], C = this.capsule(), sc = this.scale[i], r = C ? C.r * sc : Math.max(this.halfW, this.halfH) * sc, h = C ? C.h * sc : Math.max(0.5 * this.sp.length * sc - r, 0);
    const oz = C ? C.cz * sc : 0, oy = C ? C.cy * sc : 0, cp = Math.cos(this.pitch[i]), fx = Math.sin(this.yaw[i]) * cp, fy = Math.sin(this.pitch[i]), fz = Math.cos(this.yaw[i]) * cp;
    const n = h > 0.8 ? 7 : h > 0.3 ? 5 : 1, sg = (i & 1) ? 1 : -1, mm = m + 0.15 * r;   // (mm: a sphere swept round an ellipse reaches a little past the grown ellipse)
    let best = 0, bx = 0, bz = 0;
    for (let s = 0; s < n; s++) {
      const q = oz + (n === 1 ? 0 : (2 * s / (n - 1) - 1) * h), d = (PU[0] = x + fx * q, PU[1] = y + oy + fy * q, PU[2] = z + fz * q, PU[3] = r, PU[4] = mm, hullPushIn(sg, ahead), HP.d);
      if (d > best) { best = d; bx = HP.x; bz = HP.z; }
    }
    HP.x = bx; HP.z = bz; HP.d = best;
  }
  // slideOut: animal i still touches her with this frame's heading and pitch: it slides out past her side (or ahead of her stem) and
  // keeps no velocity left into her. At her stem one end may slide back in as the other comes clear, so a few goes; lying athwart it, head
  // to one side and tail to the other, the two ways out undo each other, so then on ahead of her, by as much as the deepest part needs to be
  // past her stem (by the shorter way's length, the last go could leave it a few centimetres in). True when it was moved.
  slideOut(i) {
    const p = this.p, v = this.v, k = i * 3; let moved = false;
    for (let it = 0; it < 6; it++) {
      const x = p[k], z = p[k + 2], ahead = it > 2 && (x - HULL.x) * HULL.fx + (z - HULL.z) * HULL.fz - HULL.mid > 0.5 * HULL.hl;
      const d = this.hullBody(i, x, p[k + 1], z, 0.2, ahead); if (d <= 0) break;
      const ux = HP.x / d, uz = HP.z / d, e = d + 0.02; HULL.slides++; if (e > HULL.maxSlide) HULL.maxSlide = e; moved = true;
      p[k] = x + ux * e; p[k + 2] = z + uz * e;
      const vn = (v[k] - HULL.vx) * ux + (v[k + 2] - HULL.vz) * uz; if (vn < 0) { v[k] -= ux * vn; v[k + 2] -= uz * vn; }
    }
    return moved;
  }
  spaceBody(i, g, px, py, pz, out) {
    const C = this.capsule(); if (!C) return false;
    const sc = this.scale[i], r = C.r * sc, h = C.h * sc, cp = Math.cos(this.pitch[i]), fx = Math.sin(this.yaw[i]) * cp, fy = Math.sin(this.pitch[i]), fz = Math.cos(this.yaw[i]) * cp;
    const cx = px + fx * C.cz * sc, cy = py + fy * C.cz * sc + C.cy * sc, cz = pz + fz * C.cz * sc, ux = fx * h, uy = fy * h, uz = fz * h;
    let sx = 0, sy = 0, sz = 0, vxs = 0, vys = 0, vzs = 0, ws = 0, hit = false;
    const pod = this.B.kind === 'pod';
    for (const o of Population.bigAll) {
      if (!o.mesh || !o.awake) continue;
      const D = o.capsule(); if (!D) continue;
      const op = o.p, reach = h + r + o.reach + 3;
      for (const og of o.groups) {
        if (og.hidden) continue;
        const gx = og.hx - px, gz = og.hz - pz, rr = og.ext + reach + 4; if (gx * gx + gz * gz > rr * rr) continue;
        for (let j = og.i0; j < og.i1; j++) {
          if ((o === this && j === i) || o.gone[j] > 0) continue;
          const q = j * 3, ex = op[q] - px, ey = op[q + 1] - py, ez = op[q + 2] - pz;
          if (Math.abs(ex) > reach || Math.abs(ez) > reach || Math.abs(ey) > reach) continue;
          const so = o.scale[j], rj = D.r * so, hj = D.h * so, cq = Math.cos(o.pitch[j]), gx2 = Math.sin(o.yaw[j]) * cq, gy2 = Math.sin(o.pitch[j]), gz2 = Math.cos(o.yaw[j]) * cq;
          const qx = op[q] + gx2 * D.cz * so, qy = op[q + 1] + gy2 * D.cz * so + D.cy * so, qz = op[q + 2] + gz2 * D.cz * so;
          const need = r + rj + (og === g ? 0.6 : 1.5);
          const d = segDist(cx - ux, cy - uy, cz - uz, cx + ux, cy + uy, cz + uz, qx - gx2 * hj, qy - gy2 * hj, qz - gz2 * hj, qx + gx2 * hj, qy + gy2 * hj, qz + gz2 * hj);
          if (d >= need) continue;
          let nx = SEG.x, ny = SEG.y, nz = SEG.z, nl = d;
          if (nl < 0.05) { nx = -ex; ny = -ey; nz = -ez; nl = Math.sqrt(nx * nx + ny * ny + nz * nz); if (nl < 0.05) { const ka = this.bigIdx * 131 + i, kb = o.bigIdx * 131 + j, a = (ka < kb ? 0 : Math.PI) + (Math.min(ka, kb) % 628) / 100; nx = Math.sin(a); ny = 0; nz = Math.cos(a); nl = 1; } }   // (coincident: opposite ways, from their indices, not random)
          if (pod) { const hl = Math.sqrt(nx * nx + nz * nz); if (hl < 0.3 * nl) { nx = -ex; nz = -ez; const l2 = Math.sqrt(nx * nx + nz * nz); if (l2 > 0.05) { nx *= nl / l2; nz *= nl / l2; } else { const a = ((this.bigIdx * 131 + i) < (o.bigIdx * 131 + j) ? 0 : Math.PI) + (Math.min(this.bigIdx * 131 + i, o.bigIdx * 131 + j) % 628) / 100; nx = Math.sin(a) * nl; nz = Math.cos(a) * nl; } } ny = 0; }   // (a pod's depth is its own: push sideways)
          const w = (need - d) / need; sx += nx / nl * w; sy += ny / nl * w; sz += nz / nl * w; hit = true;
          const ov = o.v; vxs += ov[q] * w; vys += ov[q + 1] * w; vzs += ov[q + 2] * w; ws += w;
        }
      }
    }
    out[0] = sx; out[1] = sy; out[2] = sz; out[3] = vxs; out[4] = vys; out[5] = vzs; out[6] = ws; return hit;
  }

  /** Where animal i is drawn relative to its scripted pose (avoid.js), written to out[0..2]; false when it is not displaced. */
  drawnOffset(i, out) {
    if (!drawnOff || !this.mesh) return false;
    if (this.far) { const s = this.slot ? this.slot[i] : 0; return s >= 0 ? drawnOff(this.mesh, s, out) : drawnOff(this.far, ~s, out); }
    return drawnOff(this.mesh, i, out);
  }

  /** Render side: animal i near the surface rides the real sea (the simulation's is flat; in the air it keeps the height it left at),
   *  and its body, fin and breath move the water. Returns the height to draw it at. */
  onSea(i, here, x, y, z) {
    const Q = this.wet, dt = this.dtw, b = Q.b[i]; if (!SEA || !here) { b.on = false; return y; }
    const L = this.sp.length * this.scale[i]; if (y < -0.62 * L - 5) { b.on = false; Q.up[i] = 0; return y; }
    if (y < 0.2) { const w = SEA.lift(x, z, y, L); Q.up[i] += (w - Q.up[i]) * Math.min(1, dt * (L > 6 ? 1.6 : 5)); }
    y += Q.up[i];
    if (this.gy[i] === this.gy[i]) y = Math.max(y, Math.min(this.gy[i] + this.halfH * this.scale[i], this.p[i * 3 + 1]));   // a trough never sets it on the bottom
    SEA.touch(b, Q.G, x, y, z, this.yaw[i], this.pitch[i], this.roll[i], this.scale[i], dt);
    if (Q.air[i] === 1) { Q.air[i] = this.sw ? 0 : 2; SEA.blow(b, Q.G, x, y, z, this.yaw[i], this.pitch[i], this.scale[i]); }
    return y;
  }

  /** Render side: flying fish glide over the sea as it is drawn, clear of its crests, with a trace of the tail where they leave and a small entry. */
  overSea(i, x, y, z) {
    const up = SEA.lift(x, z, y, this.sp.length), air = y > 0.05 ? 1 : 0, W = this.wasUp || (this.wasUp = new Uint8Array(this.n));
    if (air !== W[i]) { W[i] = air; const fx = Math.sin(this.yaw[i]), fz = Math.cos(this.yaw[i]); if (air) for (let q = 0; q < 5; q++) SEA.foamAt(x - fx * q * 0.35, z - fz * q * 0.35, 0.05, 0.11, 1.4, 0.7, 0.05); else SEA.plunge(x, z, 0.05, 4, fx * 5, fz * 5); }
    return y + up + (air ? Math.min(0.3, y * 0.8) : 0);
  }

  write() {
    if (!this.mesh) return;
    const sw = this.swimAttr.array, bd = this.bendAttr.array, arr = this.mesh.instanceMatrix.array;
    if (this.far) return this.writeLod();
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < this.n; i++) {
      const k = i * 3, here = !(this.gone[i] > 0);
      const x = this.p[k], z = this.p[k + 2]; let y = this.p[k + 1];
      if (this.wet) y = this.onSea(i, here, x, y, z); else if (this.B.leap && here && SEA && y > -5) y = this.overSea(i, x, y, z); else if (here) { const m = 0.15 + this.halfH * this.scale[i]; if (TIDE.y < 0) y = Math.min(y, TIDE.y - m); if (SEA && SEA.hills) y = SEA.under(x, z, y, m); }   // (at low water the shallows are shallower: none swims in the air)
      writePose(arr, i * 16, x, y, z, this.yaw[i], this.pitch[i], this.roll[i], here ? this.scale[i] : 0);
      sw[i * 2] = this.phase[i]; sw[i * 2 + 1] = this.amp[i]; bd[i] = this.bend[i]; if (this.archAttr) this.archAttr.array[i] = this.arch[i];
      if (here) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    }
    this.bound(this.mesh, x0, y0, z0, x1, y1, z1);
    if (!this.mesh.visible) return;   // nobody present: not drawn, so nothing to upload (the arrays above stay current for avoid.js)
    if (VIEW.on && (this.sp.detail ?? 1) > 0 && this.sp.family !== 'seal') this.ease(Math.hypot(Math.max(x0 - VIEW.x, 0, VIEW.x - x1), Math.max(y0 - VIEW.y, 0, VIEW.y - y1), Math.max(z0 - VIEW.z, 0, VIEW.z - z1)) / (VIEW.lens * REACH_K.k));
    this.mesh.instanceMatrix.needsUpdate = true;
    this.swimAttr.needsUpdate = true; this.bendAttr.needsUpdate = true; if (this.archAttr) this.archAttr.needsUpdate = true;
  }
  /** Its body for the nearest one d metres off (EASE1, EASE2). The plainer ones are made when first asked for, one a frame of all species. */
  ease(d) {
    const D = Math.max(30, EASE1 * this.len), E = Math.max(70, EASE2 * this.len), at = this.easeAt, to = d > E * (at > 1 ? 0.97 : 1.03) ? 2 : d > D * (at > 0 ? 0.97 : 1.03) ? 1 : 0;
    if (to === at) return;
    if (!this.plain[to]) {
      const t = performance.now(); if (t - easeN.t < 6) return; easeN.t = t;
      const G = this.plain[0], g = this.plain[to] = to === 1 ? buildSpeciesGeometry(Object.assign(Object.create(this.sp), { detail: 0 })) : buildSpeciesGeometry(this.sp, true);
      for (const k of ['aSwim', 'aBend', 'aArch', 'aLand', 'aGait']) if (G.attributes[k]) g.setAttribute(k, G.attributes[k]);
      if (!G.boundingBox) G.computeBoundingBox(); g.boundingBox = G.boundingBox; if (!G.boundingSphere) G.computeBoundingSphere(); g.boundingSphere = G.boundingSphere;   // (who asks how big it is hears the same)
    }
    this.easeAt = to; this.mesh.geometry = this.plain[to];
  }
  // Performance: a sphere around the animals that are present, so the mesh is skipped when the school is behind the camera
  // and in the sun's shadow pass when it is outside the shadow box (the meshes used to be drawn always).
  bound(mesh, x0, y0, z0, x1, y1, z1) {
    if (!(x1 >= x0)) return;   // nobody present: the mesh is hidden anyway
    const S = mesh.boundingSphere || (mesh.boundingSphere = new THREE.Sphere()), hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, hz = (z1 - z0) / 2;
    S.center.set(x0 + hx, y0 + hy, z0 + hz); S.radius = Math.sqrt(hx * hx + hy * hy + hz * hz) + this.reach;
    mesh.frustumCulled = true;
  }
  // Small fish: present animals packed into the near mesh (within LOD_D of the focus) or the far mesh.
  writeLod() {
    const leap = this.B.leap && SEA;
    const near = this.mesh, far = this.far, sw = this.swimAttr.array, fw = this.farSwim.array, nb = this.bendAttr.array, fb = this.farBend.array, na = near.instanceMatrix.array, fa = far.instanceMatrix.array, D2 = (LOD_D * REACH_K.k) ** 2;
    let a = 0, b = 0;
    if (!this.slot || this.slot.length < this.n) this.slot = new Int32Array(this.n);
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < this.n; i++) {
      if (this.gone[i] > 0) continue;
      const k = i * 3, x = this.p[k], z = this.p[k + 2]; let y = this.p[k + 1]; if (leap && y > -5) y = this.overSea(i, x, y, z); else { const m = 0.15 + this.halfH * this.scale[i]; if (TIDE.y < 0) y = Math.min(y, TIDE.y - m); if (SEA && SEA.hills) y = SEA.under(x, z, y, m); }
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      const dx = x - this.fx, dy = y - this.fy, dz = z - this.fz, isNear = dx * dx + dy * dy + dz * dz < D2;
      writePose(isNear ? na : fa, (isNear ? a : b) * 16, x, y, z, this.yaw[i], this.pitch[i], this.roll[i], this.scale[i]);
      this.slot[i] = isNear ? a : ~b;
      if (isNear) { sw[a * 2] = this.phase[i]; sw[a * 2 + 1] = this.amp[i]; nb[a] = this.bend[i]; a++; }
      else { fw[b * 2] = this.phase[i]; fw[b * 2 + 1] = this.amp[i]; fb[b] = this.bend[i]; b++; }
    }
    const shown = near.visible;   // update() set it: anyone present
    near.count = a; far.count = b; far.visible = shown && b > 0; near.visible = shown && a > 0;   // no empty draw calls
    this.bound(near, x0, y0, z0, x1, y1, z1); this.bound(far, x0, y0, z0, x1, y1, z1);
    upTo(near.instanceMatrix, a); upTo(this.swimAttr, a); upTo(this.bendAttr, a);   // only the packed part
    upTo(far.instanceMatrix, b); upTo(this.farSwim, b); upTo(this.farBend, b);
  }
}

// Reef fish home: world.reef ({x, z} or an array; null away from home, regiongate.js) when one is in range, else the nearest shallow seabed.
function findShallow(world, x, z, r, floor) {
  const f0 = floor ? floor[0] : -2.2, f1 = floor ? floor[1] : -12;
  const reefs = world.reef ? (Array.isArray(world.reef) ? world.reef : [world.reef]) : [];
  let best = null, bd = 150;
  for (const e of reefs) { const d = Math.hypot(e.x - x, e.z - z); if (d < bd) { bd = d; best = e; } }
  for (let k = 0; best && k < 24; k++) {   // a spot on or beside the reef with room to swim
    const rad = (best.radius ?? 10) * (0.3 + 0.12 * k) * Math.sqrt(r()), a = r() * 6.283;
    const gx = best.x + Math.sin(a) * rad, gz = best.z + Math.cos(a) * rad;
    if (world.groundAt(gx, gz) < -2.2) return { x: gx, z: gz };
  }
  for (let k = 0; k < 80; k++) {
    const a = k * 2.4, d = k * 2;
    const gx = x + Math.sin(a) * d, gz = z + Math.cos(a) * d, gy = world.groundAt ? world.groundAt(gx, gz) : -8;
    if (gy < f0 && gy > f1) return { x: gx, z: gz };
  }
  return { x, z };
}

// ---------------------------------------------------------------------------------------------
// 5. Public API
// ---------------------------------------------------------------------------------------------
// Rough weight from length (kg): w = a * L^3 with a per body family.
const WEIGHT_K = { bony: 13, shark: 6.5, cetacean: 14, turtle: 120, ray: 12, seal: 18, squid: 11 };
export function weightOf(sp, L) {
  const a = sp.wk ?? WEIGHT_K[sp.family] ?? 12;   // per-species factor (sp.wk) for shapes far from the family norm
  return a * L * L * L;
}
const byDist = (a, b) => a.dist - b.dist;

/**
 * opts.eager: build every species' mesh at the start (the Phase 3 behaviour; tests and before/after measurements).
 * opts.buildMs: time budget per frame for building meshes of species that come into range (default 4 ms; at least one).
 * opts.keepS: seconds a species out of range keeps its mesh before it is disposed (default 60).
 */
export function createSeaLife(scene, world, opts = {}) {
  const t0 = performance.now();
  const S = world.spawn ?? { x: 0, z: 0, heading: 0 }, GRID = floorGrid(world);
  const F = { x: S.x, y: 0, z: S.z, fx: Math.sin(S.heading ?? 0), fz: Math.cos(S.heading ?? 0), ang: S.heading ?? 0,
    speed: 0, moving: false, vx: 0, vz: 0, lx: S.x, lz: S.z, kinds: new Set() };
  // Zone kinds at the focus and on a ring where groups get placed: a species with none of them nearby sleeps
  // (no simulation, no draw call) until the player gets near one of its zones.
  const RING = 140;
  const scanKinds = () => {
    F.kinds.clear(); F.kinds.add(zoneKindAt(F.x, F.z));
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; F.kinds.add(zoneKindAt(F.x + Math.sin(a) * RING, F.z + Math.cos(a) * RING)); }
  };
  scanKinds();
  // Legendary fish (rarity.js) join the table as species of their own, data entries `like` a base species; rarity needs the
  // count of rare species per zone; the galleon's true position comes from the wreck sites zones.js registered.
  const legendData = legendEntries(SPECIES_DATA);
  if (legendData.length) for (const sp of resolveAll([...SPECIES_DATA, ...legendData]).slice(SPECIES_DATA.length)) {
    if (BY_ID.has(sp.id)) continue;
    SPECIES.push(sp); ALL_SPECIES.push(sp); BY_ID.set(sp.id, sp);
  }
  indexSpecies(SPECIES);
  for (const w of SITES.wreck) if (w.id) setPlace(w.id, w.x, w.z);
  const pops = SPECIES.map((sp, i) => new Population(scene, world, sp, 1000 + i * 7919, F));
  // Phase 12 (1.4): the far coral swimmers get populations of their own after every home one (so the home seeds stay as they
  // were); applyRegion() gives a species its zones only where the region lists it, so the rest never wake, build or draw.
  for (const sp of FAR_SPECIES) if (SEALIFE_BEHAVIOURS.includes(sp.behaviour)) pops.push(new Population(scene, world, sp, 1000 + pops.length * 7919, F));
  Population.all = pops; Population.bigAll = pops.filter((p) => p.sp.length >= BIG_SPAWN_L);
  Population.bigAll.forEach((p, k) => { p.bigBody = true; p.bigIdx = k; });
  const NO_ZONES = new Set();
  function applyRegion() {
    for (const p of pops) {
      p.listed = listedHere(p.sp);
      p.zones = p.listed && !NO_AMBIENT.has(p.sp.id) ? new Set(p.sp.zones ?? ['reef', 'open']) : NO_ZONES;   // NO_AMBIENT: no zone wants them: they never wake, build or draw
    }
    indexSpecies(HERE.set ? pops.filter((p) => p.listed).map((p) => p.sp) : SPECIES);   // rarity's rare counts: the region's own species (home: SPECIES, as before)
  }
  applyRegion();
  // Mesh streaming: a species gets its mesh when one of its zones is near the focus (a few per frame within a time
  // budget), and loses it after keepS seconds out of range. Its groups are placed when the mesh is ready.
  const BUILD_MS = opts.buildMs ?? 4, KEEP_S = opts.keepS ?? 60, queue = [];
  const stats = { species: pops.filter((p) => p.listed).length, built: 0, builds: 0, disposals: 0, buildMs: 0, maxFrameMs: 0, startMs: 0, queued: 0, bytes: 0 };
  const countBuilt = () => { let n = 0, b = 0; for (const p of pops) if (p.mesh) { n++; b += p.bytes(); } stats.built = n; stats.bytes = b; };
  function buildNow(p, initial) {
    const ms = p.build(); stats.builds++; stats.buildMs += ms;
    p.queued = false; p.awake = true; p.present = 1;
    for (const g of p.groups) p.place(g, F, initial);
    return ms;
  }
  function want(p) { return p.wants(F.kinds); }
  if (opts.eager) for (const p of pops) if (p.listed) p.build();  let envHour = null;
  const readEnv = () => { if (envHour) { const h = envHour(); if (Number.isFinite(h)) ENV.hour = h; } ENV.night = 1 - dayness(ENV.hour); ENV.sleep = clamp((ENV.night - 0.2) / 0.6, 0, 1); };
  let started = false, zoneT = 0;
  // The species that can be here when the sea life starts (or restarts after a region change) are built a few milliseconds a
  // frame, each placed round the focus as at once (buildNow initial), nearest the start of the list first (perf review 2, P2-03:
  // the start built them all in one frame, 50 to 130 ms at New game). Under a fixed budget (seeded tests) they are built at once.
  let startQ = null;
  function queueStart(list) {
    if (PLACE.fixed) { for (const p of list) buildNow(p, true); return; }
    for (const p of list) p.queued = true;   // (zoneCheck leaves them to this list, which places them round the focus)
    startQ = (startQ || []).concat(list.filter((p) => !startQ || !startQ.includes(p)));
  }
  function stepStart() {
    const ts = performance.now();
    while (startQ.length) {
      const p = startQ.shift();
      if (p.mesh || p.benched || !want(p)) { p.queued = false; continue; }
      buildNow(p, true);
      if (performance.now() - ts >= BUILD_MS) break;
    }
    stats.startMs += performance.now() - ts; stats.maxFrameMs = Math.max(stats.maxFrameMs, performance.now() - ts);
    if (!startQ.length) startQ = null;
  }
  stats.ctorMs = performance.now() - t0;
  // Alive budget: of the species that can be here, a varied subset fits a triangle budget. Keys are weighted random
  // (common species more often than uncommon ones) and re-rolled every ROSTER_S seconds, so over time every species
  // gets its turn; rare and legendary species (few animals, gated by rarity.js) are always on the roster. A benched
  // species leaves only once out of view, so nothing vanishes in front of the player.
  const TRI_BUDGET = opts.triBudget ?? 300000, ROSTER_S = opts.rosterS ?? 150, rrng = mulberry32(4242), cand = [];
  let rosterT = 0;
  const TIER_K = { common: 1, uncommon: 0.6 };
  const always = (p) => { const t = tierOf(p.sp); return t === 'rare' || t === 'legendary'; };
  function roster(dt) {
    if ((rosterT -= dt) <= 0) { rosterT = ROSTER_S; for (const p of pops) if (p.listed) p.key = Math.pow(rrng(), 1 / (TIER_K[tierOf(p.sp)] ?? 1)); }   // (only the region's species draw: home draws as before)
    cand.length = 0;
    for (const p of pops) { p.benched = false; if (want(p) && !always(p)) cand.push(p); }
    cand.sort((a, b) => (b.key + (b.present > 0 ? 0.35 : 0)) - (a.key + (a.present > 0 ? 0.35 : 0)));
    let used = 0;
    for (const p of pops) if (want(p) && always(p)) used += p.triEach * p.n;
    let nb = 0;
    for (const p of cand) {
      const c = p.triEach * p.n;
      if (used + c <= TRI_BUDGET) used += c; else { p.benched = true; nb++; }
    }
    stats.rosterTris = Math.round(used); stats.benched = nb; stats.candidates = cand.length;
  }
  function zoneCheck(dt) {
    readEnv();
    scanKinds();
    if (!opts.noBudget) roster(dt);
    for (const p of pops) {
      const w = want(p) && !p.benched;
      if (w && !p.mesh) { if (!p.queued) { p.queued = true; queue.push(p); } }
      p.idle = w ? 0 : p.idle + dt;
      p.awake = !!p.mesh && (w || p.present > 0);
      if (!p.awake) {
        if (p.mesh) { p.mesh.visible = false; if (p.far) p.far.visible = false; if (p.idle > KEEP_S && !opts.eager) { p.unbuild(F); stats.disposals++; } }
        continue;
      }
      p.offTime = p.benched || (!p.rests && timeFit(p.sp, ENV.hour) < 0.3);   // not its time of day (or benched): leave once out of view
      for (const g of p.groups) g.offZone = !g.hidden && (p.offTime || !p.inZone(g.hx, g.hz));
    }
  }
  // The origin moved (origin.js, Phase 11): every animal (place, hiding spot), every group (centre and head, also of the
  // groups parked far off), the focus and its last place (or the focus speed would see a jump), the hull, and the drawn
  // matrices of every built mesh (a hidden group's are not rewritten until it is placed again).
  const offShift = onShift((dx, dz) => {
    for (const p of pops) {
      shiftArray(p.p, dx, dz); shiftArray(p.hd, dx, dz);
      p.fx -= dx; p.fz -= dz;
      for (const g of p.groups) { g.hx -= dx; g.hz -= dz; g.cx -= dx; g.cz -= dz; }
      if (p.mesh) shiftInstances(p.mesh, dx, dz, p.mesh.instanceMatrix.count);
      if (p.far) shiftInstances(p.far, dx, dz, p.far.instanceMatrix.count);
    }
    F.x -= dx; F.z -= dz; F.lx -= dx; F.lz -= dz; HULL.x -= dx; HULL.z -= dz;
  }, 'sealife');
  // A region change (2.5): the zones round the focus are another sea's, so every group starts afresh at the next update
  // (as after a teleport: reset), in the zones that suit it there.
  let regionReset = false;
  const offRegion = onRegionChange((pkg, prev) => { applyRegion(); if (!prev || worldOf(pkg.id) !== worldOf(prev.id)) regionReset = true; });   // (1.4: the region's species first; readRegionSpecies ran before, at import)
  const api = {
    populations: pops, offShift, offRegion,
    /** Zone kinds near the focus (from the last check) and the species currently awake, for debugging and HUDs. */
    get zoneKinds() { return [...F.kinds]; },
    get awakeSpecies() { return pops.filter((p) => p.awake).map((p) => p.sp.id); },
    /** Mesh streaming numbers: { species, built, builds, disposals, buildMs (total), maxFrameMs, startMs, queued, bytes }. */
    get stats() { countBuilt(); stats.queued = queue.length; return { ...stats }; },
    /**
     * Connect time of day and rarity (rarity.js createRarity): env = { hour(): 0..24, ctx(x, z): rarity context,
     * onPlace(sp, shown) }. Every field is optional. Groups out of their time of day leave once out of view.
     */
    setEnv(env = {}) {
      envHour = env.hour ?? null; ENV.ctx = env.ctx ?? null; ENV.onPlace = env.onPlace ?? null;
      readEnv(); zoneT = 0;
    },
    /** Current time-of-day state: { hour, night, sleep }. */
    /** avoid.js registers how far an animal is drawn from its scripted pose, so fishNear hits are where the animal is drawn. */
    setDrawnOffset(fn) { drawnOff = fn; },
    /** How far forward the player's boat reaches (boat.hullBow): bow riders keep ahead of her stem. */
    setBow(m) { F.bow = m; },
    /** The player's boat, every frame (before update): her animals keep off her hull. draught: her keel below the waterline (m). Null: no boat. */
    /** Tests: how many times a body was slid out of the player's hull (its own steering was not enough) and the longest slide (m) since the last reset. */
    get hullSlides() { return { n: HULL.slides, max: HULL.maxSlide }; },
    resetHullSlides() { HULL.slides = 0; HULL.maxSlide = 0; },
    setHull(boat, draught = 1.7) {
      if (!boat || !boat.position) { HULL.on = false; return; }
      const hs = boat.hullShape, h = Number.isFinite(boat.heading) ? boat.heading : 0, s = Number.isFinite(boat.speed) ? boat.speed : 0;
      HULL.on = Number.isFinite(boat.position.x + boat.position.z); HULL.x = boat.position.x; HULL.z = boat.position.z; HULL.fx = Math.sin(h); HULL.fz = Math.cos(h);
      if (hs) { HULL.mid = hs.c; HULL.hl = hs.a; HULL.hb = hs.b; }
      else { const bw = boat.hullBow ?? 3.5; HULL.mid = (bw - 3.3) / 2; HULL.hl = (bw + 3.3) / 2 * 1.1; HULL.hb = 1.4; }   // (no planform: the small boat's box, a little fuller)
      HULL.dr = Number.isFinite(draught) ? draught : 1.7; HULL.vx = HULL.fx * s; HULL.vz = HULL.fz * s; HULL.sp = Math.abs(s);
    },
    /** Tests: true streams a fixed number of species and placements per frame instead of a time budget, so two runs (avoid off and on) see the same animals. */
    set fixedBudget(v) { PLACE.fixed = !!v; },
    get env() { return { hour: ENV.hour, night: ENV.night, sleep: ENV.sleep }; },
    /**
     * Animals within radius r of (x, y, z), nearest first. Each hit:
     * { species, pop, index, x, y, z, vx, vy, vz, dist, length (real metres), weight (kg), radius (visible body radius, m) }
     * opts.families: optional array of families to include (e.g. ['bony']).
     */
    fishNear(x, y, z, r, opts = {}) {
      const out = [], r2 = r * r, fam = opts && opts.families;
      if (!(r > 0)) return out;
      for (const pop of pops) {
        if (!pop.awake || (fam && !fam.includes(pop.sp.family))) continue;
        for (const g of pop.groups) {
          const gr = r + g.ext + 2, gx = g.hx - x, gz = g.hz - z;
          if (gx * gx + gz * gz > gr * gr) continue;   // whole group out of range
          for (let i = g.i0; i < g.i1; i++) {
            if (pop.gone[i] > 0) continue;
            const k = i * 3; let px = pop.p[k], py = pop.p[k + 1], pz = pop.p[k + 2], dx = px - x, dy = py - y, dz = pz - z, d2 = dx * dx + dy * dy + dz * dz;
            const mg = r + (pop.sp.length >= 0.7 ? 80 : 1);
            if (d2 > mg * mg) continue;
            if (drawnOff && pop.drawnOffset(i, _off)) { px += _off[0]; py += _off[1]; pz += _off[2]; dx = px - x; dy = py - y; dz = pz - z; d2 = dx * dx + dy * dy + dz * dz; }   // what is drawn is what a spear, a hook or a sonar sees
            if (d2 > r2) continue;
            const real = pop.scale[i] / (pop.sp.show ?? 1), length = pop.sp.length * real;
            out.push({ species: pop.sp, pop, index: i, x: px, y: py, z: pz,
              vx: pop.v[k], vy: pop.v[k + 1], vz: pop.v[k + 2], dist: Math.sqrt(d2), length,
              weight: weightOf(pop.sp, length), radius: Math.max(pop.halfW, pop.halfH) * pop.scale[i] * 1.3 });
          }
        }
      }
      if (out.length > 1) out.sort(byDist);
      return out;
    },
    /**
     * Make an animal (a fishNear hit) swim to (x, y, z) and hold there for `seconds` (renew it to keep it there): a fish
     * ducking behind a rock. It ignores its school and its home meanwhile; scare() and a diver close by still drive it off.
     */
    hideAt(hit, x, y, z, seconds = 0.6) {
      const pop = hit && hit.pop, i = hit ? hit.index : -1;
      if (!pop || !(i >= 0 && i < pop.n) || !Number.isFinite(x + y + z)) return;
      pop.hd[i * 3] = x; pop.hd[i * 3 + 1] = y; pop.hd[i * 3 + 2] = z; pop.hT[i] = seconds;
    },
    /** Remove a caught animal (a fishNear hit); it reappears with its group after `seconds` (never in view). */
    take(hit, seconds = 45) {
      const pop = hit && hit.pop, i = hit ? hit.index : -1;
      if (!pop || !(i >= 0 && i < pop.n)) return;
      const s = Number.isFinite(seconds) ? Math.max(seconds, 1e-3) : 45;
      pop.gone[i] = Math.max(pop.gone[i], s);
      pop.fl[i * 3] = pop.fl[i * 3 + 1] = pop.fl[i * 3 + 2] = 0; pop.hT[i] = 0;
      pop.write();
    },
    /**
     * Push animals within radius r away from (x, y, z): a scared reaction, strength in m/s. The push is a
     * flee velocity that the integrator steers with: the animal turns and darts away, then calms down
     * over ~1.5 s. Repeated calls (e.g. every frame) do not stack beyond the strongest single push.
     */
    scare(x, y, z, r, strength = 3) {
      if (!(r > 0) || !Number.isFinite(x + y + z + strength)) return;
      const r2 = r * r;
      for (const pop of pops) {
        if (!pop.awake) continue;
        const fl = pop.fl, P = pop.p, capP = pop.sp.speed[1] * 2 + 3;
        for (const g of pop.groups) {
          const gr = r + g.ext + 2, gx = g.hx - x, gz = g.hz - z;
          if (gx * gx + gz * gz > gr * gr) continue;
          for (let i = g.i0; i < g.i1; i++) {
            if (pop.gone[i] > 0) continue;
            const k = i * 3, dx = P[k] - x, dy = P[k + 1] - y, dz = P[k + 2] - z, d2 = dx * dx + dy * dy + dz * dz;
            if (d2 > r2) continue;
            let d = Math.sqrt(d2), ux, uy, uz;
            if (d < 1e-3) { ux = Math.sin(pop.yaw[i]); uy = 0; uz = Math.cos(pop.yaw[i]); d = 0; }
            else { ux = dx / d; uy = dy / d; uz = dz / d; }
            const m = strength * (1 - d / r);
            const old = Math.hypot(fl[k], fl[k + 1], fl[k + 2]);
            let fx = fl[k] + ux * m, fy = fl[k + 1] + uy * m * 0.3, fz = fl[k + 2] + uz * m;
            const nm = Math.hypot(fx, fy, fz), lim = Math.min(capP, Math.max(old, Math.abs(m)));
            if (nm > lim) { const f = lim / nm; fx *= f; fy *= f; fz *= f; }
            fl[k] = fx; fl[k + 1] = fy; fl[k + 2] = fz;
          }
        }
      }
    },
    /**
     * Start every group afresh around a new focus {x, z} (after a respawn, loading a save far from home, or a
     * teleport): groups land 10 to 60 m away in the zones that suit them, as at the start of the game.
     */
    reset(focus) {
      if (focus && Number.isFinite(focus.x) && Number.isFinite(focus.z)) { F.x = F.lx = focus.x; F.z = F.lz = focus.z; }
      F.vx = F.vz = 0; F.speed = 0; F.moving = false; started = true;
      scanKinds(); queue.length = 0; if (!opts.noBudget) roster(0);
      startQ = null; const build = [];
      for (const p of pops) {
        p.queued = false;
        if (want(p) && !p.benched) { if (p.mesh) { for (const g of p.groups) p.place(g, F, true); p.present = 1; p.awake = true; } else build.push(p); }
        else { for (const g of p.groups) p.hide(g, F, 0); p.present = 0; p.awake = false; }
      }
      queueStart(build);
      zoneT = 0;
    },
    /** focus: {x, z, y?}: the boat or the player. y < -1 means a diver is underwater. */
    update(dt, t, focus) {
      dt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;
      if (regionReset && started && focus && Number.isFinite(focus.x) && Number.isFinite(focus.z)) { regionReset = false; api.reset(focus); }
      if (focus && Number.isFinite(focus.x) && Number.isFinite(focus.z)) {
        F.y = Number.isFinite(focus.y) ? focus.y : 0;
        if (started && dt > 0) {
          const mx = focus.x - F.lx, mz = focus.z - F.lz;
          if (mx * mx + mz * mz > 400) { F.vx = 0; F.vz = 0; }   // a jump (respawn, boarding) is not motion
          else { const k = lerpK(2, dt); F.vx += (mx / dt - F.vx) * k; F.vz += (mz / dt - F.vz) * k; }
        }
        F.x = focus.x; F.z = focus.z; F.lx = focus.x; F.lz = focus.z;
        if (!started) {   // start around the real focus: build what can be here now, at once
          started = true; scanKinds(); if (!opts.noBudget) roster(0);
          const ts = performance.now();
          queueStart(pops.filter((p) => want(p) && !p.benched));
          stats.startMs = performance.now() - ts + stats.ctorMs;
          zoneT = 0;
        }
        F.speed = Math.hypot(F.vx, F.vz); F.moving = F.speed > 0.4;
        if (F.moving) { F.ang = Math.atan2(F.vx, F.vz); F.fx = F.vx / F.speed; F.fz = F.vz / F.speed; }
      }
      PLACE.ms = 0; PLACE.n = 0;
      if (startQ) stepStart();
      if ((zoneT -= dt) <= 0) { zoneT = 1.5; zoneCheck(1.5); }
      if (queue.length) {   // species coming into range: build a few per frame, then place their groups out of view
        const tq = performance.now(); let nb = 0;
        do {
          const p = queue.shift();
          if (!want(p) || p.benched || p.mesh) { p.queued = false; continue; }
          buildNow(p, false);
        } while (queue.length && (PLACE.fixed ? ++nb < 3 : performance.now() - tq < BUILD_MS));
        stats.maxFrameMs = Math.max(stats.maxFrameMs, performance.now() - tq);
      }
      if (dt > 0) turnHunters(); GRID.tick();
      for (const p of pops) if (p.awake) p.update(dt, t, F);
    },
  };
  return api;
}

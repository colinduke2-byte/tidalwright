// Tidewright encounters: rare scripted wildlife moments that happen near the player under the right conditions.
//   createEncounters({ scene, world, ocean, camera, player, boat, state, life? }) -> encounters
//     encounters.update(dt, t)        once per simulated frame (it does nothing while state.paused)
//     encounters.force(kind)          debug and tests: start one now, here, whatever the conditions ('whale', ...)
//     encounters.active               ids of the running encounters; encounters.list = ENCOUNTERS
//     encounters.stop(kind?)          end one (or all) at once, disposing everything
// Events on state: 'encounter' (id) when the player first gets a proper look at it, 'sighting' (speciesId) for the
// animals involved (the journal records both). The first time each one happens the player gets a short message.
//
// Kinds (conditions in KINDS below): a humpback and her calf passing and breaching, a dolphin pod on the bow wave,
// mantas feeding in slow loops at dusk, a green turtle nesting on a beach at night, a whale shark gliding past a diver,
// the sea lion colony at Stillwater Rock playing with divers, and Old Barnacle, an ancient turtle that leads you
// somewhere (an underwater place from window.__tw.discoveries if there is one, else a wreck, kelp site or an island).
//
// Cost: every encounter is one InstancedMesh per kind of animal (sealife.js geometry and swim shader, shared programs),
// one particle mesh for sand; all water is animalwater.js. Built when it starts, disposed when it ends.
// Nothing is allocated per frame. Co-op: the host's encounters are shared (share() into the presence world block, follow()
// on guests): same kind, seed, start conditions and age, so everyone sees the same whale breach at the same place.
// Conventions: y up, sea level 0, metres, forward = (sin a, 0, cos a). Model nose toward +z.
//
// Phase 11 (3.4), the open sea. Away from home (regiongate.js atHome() false: a voyage's open water or another region), or on a
// voyage (state.g.voyage) outside the home square, the checks roll SEA_KINDS instead of KINDS: a whale pod, a becalmed trader
// selling water, a derelict with salvage, a castaway raft, a squall line (sometimes with a waterspout), land birds pointing to
// land, a bottle with a note. At home nothing changes: the same table, the same random numbers, the same odds. The guided
// first hour holds these too. Each table entry answers only where regiongate.js here() says (KINDS untagged: the home sea's;
// SEA_KINDS region '*'). E and the prompt (buy water, take a castaway aboard, lift the salvage, fish out the bottle) are one
// layer in front of player.onInteract / onNear that answers only while one of these applies.
//   encounters.seaActive()       ids of the running open-sea encounters. voyage.js (task 3.1) polls this each frame: passage
//                                mode ends when it is not empty (or listen to onSea / state event 'seaEncounter')
//   encounters.onSea(fn)         fn({ id, name, phase: 'start' | 'act' | 'end', outcome, x, z }); returns the unsubscribe
//   encounters.isAway()          true while the open-sea table is the one rolled
//   encounters.seaSeed(n)        seed the open-sea rolls (default: g.voyage.seed, else a random one): same seed, same
//                                conditions and steps, same encounters with the same animals, places and outcomes
//   encounters.setLand(fn)       fn(x, z) -> { x, z, name } | null: where land lies, for the birds (default: the nearest island
//                                of region.js within 30 km). voyage.js can point it at the destination's approach.
// Phase 12 (3.1), signs of land at the end of a passage: the open sea's package has no islands, so out there the land is the known
// regions' (regions/loader.js KNOWN, not the dev ones), their islands put in local metres through the origin (landIslands below).
// Within LAND_SIGNS of a shore, the last few hours of a watch, land birds (at dawn and dusk) and drifting coconuts (by day, on a
// voyage) point the way. Mid-ocean there is no land within reach and neither comes.
// Phase 13 (3.1), a cold coast's signs: land whose package sets a cold sea (look.water.temp under COLD_LAND, the cold north) sends no
// coconuts. Its birds are puffins carrying fish home; bergy bits drift out from it by day; and once, on a voyage bound for it, the
// water over the side turns cold. The new kinds answer only within LAND_SIGNS of a cold shore, so near any other land and mid-ocean
// they roll no number and the open-sea rolls are as they were.
// The voyage's stores (g.voyage.stores = { water, food } in crew-days, task 3.3) are read and written only through
// voyageStores() and addStores() below, which tolerate a voyage with no stores yet; with no voyage the trader has nothing to sell.
import { newSwimmer, swimStep, poseSwim } from './sealswim.js';   // how seals and sea lions live in the water
import { SEA as TIDE } from './sealevel.js';   // the tide: TIDE.y, the level of the sea now
import { isPlainPrompt } from './prompts.js';   // the one list of plain prompts (Phase 14)
import * as THREE from 'three';
import { audio } from './audio.js';
import { guided, noteHeld } from './hour-flag.js';   // the guided first hour holds random events (firsthour.js)
import { voyageStores, addStores } from './stores-rules.js';   // the voyage's stores (Phase 11 3.3)
import { atHome, here, EVERYWHERE } from './regiongate.js';   // Phase 11 (3.4): the open-sea table only away from home
import { ONE, partOf } from './oneworld.js';
import { homeOut } from './oneworld-land.js';
import { OPEN_WATER_ODDS } from './opensea-rules.js';   // the open-sea encounters, in the one sea's own open water
import { onRegionChange, islands as regionIslands, worldHalf, current as regionPkg } from './region.js';   // (current: Phase 12 2.2, a region's own kinds)
import { traderSteps, becalmTrader, dismastTrader, traderProfile } from './trader-boat.js';
import { raftGeo, ragGeo } from './tradeboats.js'; import { craftMaterial } from './npcboats.js';   // the castaway's raft   // the voyage trader and the derelict
import { floatOn } from './boatride.js';
import { buildPersonSteps, pickCastaway, takeCastaway } from './rescues.js';      // the castaway on the raft
import { frameBudget } from './lod.js';
import { bearingOf, bowBearing, relWords } from './wayfinder.js';            // the birds' line said against the bow
import { LIFT_BAG, SALVAGE } from './wrecks.js';                             // the derelict's salvage
import { SHARED, makeToonMaterial } from './shared.js';
import { bodyFrame } from './fishrig.js'; import { sealGround } from './sealrig.js';
import { SPECIES, SITES, buildSpeciesMesh, speciesById } from './sealife.js';
import { sharedDay } from './net.js';           // Phase 13 (2.3): the north's schedules run on the host's day in co-op
import { BALL_SOURCES, flockOf } from './birds.js';      // Phase 13 (2.3): a bubble net is a bait ball for the sea birds
import { zoneAt, isHome, home as homeRegion, warmWater } from './region.js';   // Phase 11 (2.5): the current region's layout (the atlas itself at home)
import { BendTracker, turnRef } from './swimbend.js';   // bodies curve into turns
import { PoseFilter } from './swimpose.js';
import { WaterFx, WK, shapeOf, createAnimalWater } from './animalwater.js';   // what the big animals do to the sea
import { KNOWN } from './regions/loader.js';   // Phase 12 (3.1): the regions whose land a voyage can sight
import { ORIGIN, onShift, shiftXZ, shiftArray, shiftObjects, shiftInstances } from './origin.js';   // the moving origin (PHASE11.md)   // drawn pose: capped turn, pitch and roll rates, banking, arch, a beat that follows speed

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const wrapA = (a) => a - TAU * Math.round(a / TAU);
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const turnTo = (a, target, maxStep) => a + clamp(wrapA(target - a), -maxStep, maxStep);
// Randomness goes through RAND, which is the running encounter's own seeded generator while it is made and updated, so a
// co-op guest replaying the host's encounter (same kind, seed and start conditions) gets the same animals on the same paths.
let RAND = Math.random;
const rand = () => RAND();
const rnd = (a, b) => a + rand() * (b - a);
const vrnd = (a, b) => a + Math.random() * (b - a);   // looks and sounds only (spray, pitch): never the animals' paths
function seeded(seed) {   // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let r = Math.imul(a ^ (a >>> 15), a | 1); r ^= r + Math.imul(r ^ (r >>> 7), r | 61); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------------------------------------
// The encounters (the journal lists these, in this order)
// ---------------------------------------------------------------------------------------------
export const ENCOUNTERS = [
  { id: 'whale', name: 'A humpback passing', species: 'humpback',
    hint: 'Something huge breathes out on the open sea by day.',
    first: 'A humpback whale and her calf are passing. Hold your course and watch.' },
  { id: 'dolphins', name: 'Dolphins on the bow', species: 'dolphin',
    hint: 'Sail fast across open water and you may have company.',
    first: 'Dolphins are riding your bow wave. Keep her moving.' },
  { id: 'mantas', name: 'Mantas feeding at dusk', species: 'manta',
    hint: 'At dusk, near the reefs, something wide turns slow circles.',
    first: 'Manta rays are feeding on plankton, looping slowly below you.' },
  { id: 'nesting', name: 'A turtle nesting', species: 'turtle',
    hint: 'Walk a quiet beach late at night.',
    first: 'A green turtle is hauling herself up the beach to nest. Keep still and keep your distance.' },
  { id: 'whaleshark', name: 'A whale shark gliding by', species: 'whaleshark',
    hint: 'Dive in open water and look out into the blue.',
    first: 'A whale shark glides out of the blue. It is harmless; swim alongside it.' },
  { id: 'sealions', name: 'Sea lions at Stillwater Rock', species: 'sealion',
    hint: 'Swim near the bare granite islet in the cold kelp to the west.',
    first: 'Sea lions slide off the rocks to look at you. They want to play.' },
  { id: 'barnacle', name: 'Old Barnacle', species: 'oldbarnacle',
    hint: 'Divers tell of an ancient turtle crusted with barnacles. It never stays long.',
    first: 'An ancient turtle crusted with barnacles drifts past and looks back at you. It seems to want you to follow.' },
];

// Two animals that only appear in encounters. Built from sealife.js species data so the journal can draw them too.
const baseOf = (id) => SPECIES.find((s) => s.id === id);
function derive(id, over) { const b = baseOf(id); return b ? { ...b, ...over, color: { ...b.color, ...(over.color || {}) } } : null; }
export const EXTRA_SPECIES = [
  derive('sealion', { length: 2.0, zones: ['kelp'], encounter: true }),
  derive('turtle', { id: 'oldbarnacle', name: 'Old Barnacle', length: 2.7, zones: [], encounter: true, family: 'turtle',
    fins: (baseOf('turtle')?.fins ?? []).map((f) => ({ ...f, col: '#55604a' })),
    color: { dorsal: '#4b4a3a', flank: '#5c5a46', belly: '#cfc49a', fin: '#55604a', tip: ['#7d876a', 0.7],
      skin: { col: '#5f6a52', head: 0.21, tail: 0.86 },
      spots: { cell: 0.17, r: 0.1, h: [-0.05, 1.1], s: [0.23, 0.84], col: '#8a866a', scutes: true } },
    swim: { mode: 'flipper', freq: 0.38, amp: 0, waves: 0, head: 0, start: 0, pow: 1, flap: [0.7, 0.25, 1.4, 1] } }),
].filter(Boolean);
const specOf = (id) => SPECIES.find((s) => s.id === id) ?? EXTRA_SPECIES.find((s) => s.id === id) ?? null;
const anySpec = (id) => specOf(id) ?? speciesById(id);   // Phase 13 (2.3): also a region's own species (the grey seal)

// ---------------------------------------------------------------------------------------------
// Small kit: matrix writer, a herd of animals in one instanced mesh, particles, splash rings, sound
// ---------------------------------------------------------------------------------------------
/** TRS straight into an instance matrix array. Euler YXZ: pitch > 0 lifts the nose, roll turns about the body axis. */
function writeTRS(a, o, x, y, z, yaw, pitch, roll, s) {
  const rx = -pitch, A = Math.cos(rx), B = Math.sin(rx), C = Math.cos(yaw), D = Math.sin(yaw), E = Math.cos(roll), F = Math.sin(roll);
  const ce = C * E, cf = C * F, de = D * E, df = D * F;
  a[o] = (ce + df * B) * s; a[o + 1] = A * F * s; a[o + 2] = (cf * B - de) * s; a[o + 3] = 0;
  a[o + 4] = (de * B - cf) * s; a[o + 5] = A * E * s; a[o + 6] = (df + ce * B) * s; a[o + 7] = 0;
  a[o + 8] = A * D * s; a[o + 9] = -B * s; a[o + 10] = A * C * s; a[o + 11] = 0;
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}
function writeHidden(a, o) { for (let k = 0; k < 16; k++) a[o + k] = 0; a[o + 13] = -9999; a[o + 15] = 1; }

/** n animals of one species in one draw call; the sealife.js swim shader animates them from a CPU stroke phase. */
let WATER = null;   // the sea round the animals (animalwater.js), set by createEncounters
class Herd {
  constructor(scene, sp, n, opts = {}) {
    this.shape = shapeOf(sp); this.touch = Array.from({ length: n }, () => ({})); this.up = new Float32Array(n); this.archAdd = new Float32Array(n); this.tilt = new Float32Array(n); this.dry = new Uint8Array(n); this.sc = new Float32Array(n).fill(1);
    this.sp = sp; this.n = n; this.scene = scene;
    this.mesh = buildSpeciesMesh(sp, n); this.mesh.name = 'encounter-' + sp.id; this.mesh.userData.dry = this.dry;
    this.mesh.castShadow = sp.length >= 1.5;
    this.swim = this.mesh.geometry.getAttribute('aSwim');
    this.m = this.mesh.instanceMatrix.array;
    this.ph = new Float32Array(n); this.amp = new Float32Array(n).fill(1);
    this.bendAttr = this.mesh.geometry.getAttribute('aBend'); this.bt = new BendTracker(n); this.dt = new Float32Array(n); this.ref = turnRef(sp.length);
    this.archAttr = this.mesh.geometry.getAttribute('aArch'); this.land = this.mesh.geometry.getAttribute('aLand') || null; this.gait = this.mesh.geometry.getAttribute('aGait') || null;   // (seals: sealrig.js)
    for (let i = 0; i < n; i++) { this.ph[i] = rand() * TAU; writeHidden(this.m, i * 16); }
    // Render side only (swimpose.js): the drawn pose is the script's, filtered; this.ph stays the script's own stroke
    // (the nesting turtle's crawl reads it). opts.beat: the drawn beat follows the measured speed (else the script's rate).
    this.pose = opts.pose === false ? null : new PoseFilter(n, sp); if (this.pose && !this.pose.C) this.pose = null;
    this.autoBeat = !!(this.pose && (opts.beat || this.pose.tail) && opts.beat !== false); this.rate = new Float32Array(n).fill(1);
    if (this.pose) for (let i = 0; i < n; i++) this.pose.ph[i] = this.ph[i];
    scene.add(this.mesh);
  }
  /** A seal or sea lion in the water (sealswim.js): its own mind moved it, smoothly, so nothing is filtered. */
  swimmer(i, b, dt, s = 1) {
    this.dt[i] = dt; this.dry[i] = 0; this.archAdd[i] = 0; if (this.pose) { this.pose.reset(i); this.pose.ph[i] = b.ph; this.pose.amp[i] = 1; } this.ph[i] = b.ph; this.amp[i] = b.amp; poseSwim(b, this.land.array, this.gait.array, i * 4);
    this.set(i, b.x, b.y, b.z, b.yaw, b.pitch, b.roll, s, true); this.archAttr.array[i] += (clamp(b.pr * 0.5, -1, 1) - this.archAttr.array[i]) * Math.min(1, dt * 3); if (b.blow) this.blow(i);
  }
  set(i, x, y, z, yaw, pitch, roll, s = 1, own = false) {
    const P = this.pose;
    if (!own && P && P.step(i, this.dt[i], x, y, z, yaw, pitch, roll)) {
      yaw = P.yaw[i]; pitch = P.pitch[i]; roll = P.roll[i]; this.archAttr.array[i] = P.arch[i];
      // a whale at the surface to breathe glides on slow, gentle strokes
      if (this.autoBeat) P.beat(i, this.dt[i], this.rate[i], P.group === 'whale' && y > -2.4 ? 0.6 : 1, s); else P.ph[i] = this.ph[i];
      if (this.archAdd[i]) this.archAttr.array[i] += this.archAdd[i];
    }
    if (this.dry[i]) { this.up[i] = TIDE.y; this.tilt[i] = 0; this.touch[i].on = false; }   // (on land: no wave lifts it)
    else if (WATER) {   // the script knows a flat sea: near the surface the animal rides the real one, in the air it keeps the height it left at
      const dt = this.dt[i], L = this.sp.length * s;
      if (y < 0.3 || !(dt > 0)) { const w = WATER.lift(x, z, y, L); this.up[i] = dt > 0 && (own || this.pose?.seen[i]) ? this.up[i] + (w - this.up[i]) * Math.min(1, dt * (L > 6 ? 1.6 : 5)) : w; }
      if (L < 7 && y < 0.1 && y > -1.6 && dt > 0) { const e = L * 0.35, fx = Math.sin(yaw) * e, fz = Math.cos(yaw) * e, w = Math.atan2(WATER.surf(x + fx, z + fz) - WATER.surf(x - fx, z - fz), 2 * e) * (1 + Math.min(0, y) / 1.6); this.tilt[i] += (w - this.tilt[i]) * Math.min(1, dt * 6); } else this.tilt[i] *= Math.exp(-dt * 3);
      pitch += this.tilt[i];   // it lies along the wave's slope
      y += this.up[i]; WATER.touch(this.touch[i], this.shape, x, y, z, yaw, pitch, roll, s, dt);
    }
    this.sc[i] = s;
    writeTRS(this.m, i * 16, x, y, z, yaw, pitch, roll, s); this.bendAttr.array[i] = this.bt.step(i, yaw, this.dt[i], this.ref);
  }
  /** Animal i breathes out, from its blowhole as it is drawn now. */
  blow(i) { if (!WATER) return; const e = this.m, o = i * 16, s = this.sc[i]; WATER.blow(this.touch[i], this.shape, e[o + 12], e[o + 13], e[o + 14], Math.atan2(e[o + 8], e[o + 10]), Math.asin(clamp(e[o + 9] / (s || 1), -1, 1)), s); }
  hide(i) { writeHidden(this.m, i * 16); this.bt.reset(i); this.pose?.reset(i); this.touch[i].on = false; }
  /** The origin moved (origin.js): the drawn instances and the pose filter's last positions. */
  shift(dx, dz) {
    shiftInstances(this.mesh, dx, dz, this.n);
    if (this.pose) for (let i = 0; i < this.n; i++) { this.pose.px[i] -= dx; this.pose.pz[i] -= dz; }
    for (const b of this.touch) if (b.on) { b.x -= dx; b.z -= dz; }
  }
  stroke(i, dt, rate = 1) { this.dt[i] = dt; this.rate[i] = rate; this.ph[i] = (this.ph[i] + dt * TAU * this.sp.swim.freq * rate) % 6283.1853; }
  flush() {
    const a = this.swim.array, P = this.autoBeat ? this.pose : null;
    for (let i = 0; i < this.n; i++) { a[i * 2] = P ? P.ph[i] : this.ph[i]; a[i * 2 + 1] = this.amp[i] * (P ? P.amp[i] : 1); }
    this.swim.needsUpdate = true; this.bendAttr.needsUpdate = true; this.archAttr.needsUpdate = true; this.mesh.instanceMatrix.needsUpdate = true; if (this.land) this.land.needsUpdate = this.gait.needsUpdate = true;
  }
  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.customDepthMaterial?.dispose(); this.mesh.dispose?.();
  }
}

/** Spray, sand puffs and bubbles: low-poly blobs in one instanced mesh with per-instance colour. */
// Spray glows a little so it reads white against the sea; less so at night. The glow takes each blob's own colour.
function fxMaterial(opts = null) {
  const m = makeToonMaterial({ color: 0xffffff, key: 'encounter-fx', ...opts, onShader: (sh) => {
    sh.uniforms.uEncNight = SHARED.night;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uEncNight;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )\ntotalEmissiveRadiance *= vColor.rgb * (1.0 - 0.75 * uEncNight);\n#endif');
  } });
  m.emissive.setRGB(0.55, 0.55, 0.55);
  return m;
}
/** The prewarm (performance package E): the spray and splash blobs as Particles draws them (instanced, instance colours), so the
 *  first encounter links nothing. Made once and kept (a disposed material would release its program). */
let FX_WARM = null;
export function encounterWarm() {
  if (FX_WARM) return FX_WARM;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  const im = new THREE.InstancedMesh(g, fxMaterial(), 1); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.castShadow = false; im.name = 'encounter-fx-warm';
  const W = new WaterFx({ add() {}, remove() {} }, 1); W.mesh.name = 'animal-water-warm';   // the sea round the big animals (animalwater.js)
  return (FX_WARM = [im, W.mesh]);
}
class Particles {
  constructor(scene, n = 300) {
    this.n = n; this.scene = scene;
    const geo = new THREE.IcosahedronGeometry(1, 1);
    this.mat = fxMaterial();
    this.mesh = new THREE.InstancedMesh(geo, this.mat, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.name = 'encounter-fx';
    this.m = this.mesh.instanceMatrix.array;
    for (let i = 0; i < n; i++) { writeHidden(this.m, i * 16); this.mesh.setColorAt(i, _c.setRGB(1, 1, 1)); }
    this.mesh.count = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3);
    this.age = new Float32Array(n); this.life = new Float32Array(n); this.size = new Float32Array(n); this.grav = new Float32Array(n); this.drag = new Float32Array(n);
    this.next = 0; this.live = 0;
    scene.add(this.mesh);
  }
  spawn(x, y, z, vx, vy, vz, size, life, col, grav = 9.8, drag = 0.6) {
    const i = this.next; this.next = (this.next + 1) % this.n;
    const k = i * 3; this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z; this.v[k] = vx; this.v[k + 1] = vy; this.v[k + 2] = vz;
    this.age[i] = 0; this.life[i] = life; this.size[i] = size; this.grav[i] = grav; this.drag[i] = drag;
    this.mesh.setColorAt(i, col); this.mesh.instanceColor.needsUpdate = true;
    if (i + 1 > this.mesh.count) this.mesh.count = i + 1;
  }
  /** A burst of `n` blobs around (x, y, z): speed up vy, spread sideways, colour col. */
  burst(n, x, y, z, vy, spread, size, life, col, grav = 9.8, drag = 0.6, r = 0.4) {
    for (let j = 0; j < n; j++) {
      const a = Math.random() * TAU, s = Math.sqrt(Math.random());
      this.spawn(x + Math.sin(a) * r * s, y, z + Math.cos(a) * r * s, Math.sin(a) * spread * s, vy * vrnd(0.55, 1.1), Math.cos(a) * spread * s,
        size * vrnd(0.6, 1.2), life * vrnd(0.7, 1.15), col, grav, drag);
    }
  }
  update(dt) {
    let live = 0;
    const cnt = this.mesh.count;
    for (let i = 0; i < cnt; i++) {
      if (this.life[i] <= 0) continue;
      this.age[i] += dt;
      const u = this.age[i] / this.life[i];
      if (u >= 1) { this.life[i] = 0; writeHidden(this.m, i * 16); continue; }
      live++;
      const k = i * 3, dr = Math.exp(-this.drag[i] * dt);
      this.v[k] *= dr; this.v[k + 2] *= dr; this.v[k + 1] = this.v[k + 1] * dr - this.grav[i] * dt;
      this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt;
      const s = this.size[i] * (u < 0.15 ? 0.5 + u / 0.3 : 1) * (1 - u * u);
      writeTRS(this.m, i * 16, this.p[k], this.p[k + 1], this.p[k + 2], i * 1.7, i * 0.9, 0, s);
    }
    this.live = live;
    if (cnt) this.mesh.instanceMatrix.needsUpdate = true;
  }
  shift(dx, dz) { shiftArray(this.p, dx, dz, 3, this.mesh.count); shiftInstances(this.mesh, dx, dz); }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mat.dispose(); this.mesh.dispose?.(); }
}
const _c = new THREE.Color();
const SAND = new THREE.Color('#d9bf8a');

/** Procedural sounds (WebAudio, started on the first key or click like weather.js). All quiet, all optional. */
function createSound() {
  let ctx = null, master = null, noise = null, failed = false, nextSplash = 0;
  function start() {
    if (ctx || failed) return;
    try {
      ctx = audio.ctx; if (!ctx) { failed = true; return; }   // the shared context (audio.js)
      master = ctx.createGain(); master.gain.value = 0.55; master.connect(audio.out);
      const len = ctx.sampleRate * 2, d = new Float32Array(len); let s = 12345;
      for (let i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
      noise = ctx.createBuffer(1, len, ctx.sampleRate); noise.copyToChannel(d, 0);
    } catch (e) { failed = true; ctx = null; }
  }
  audio.onReady(start);
  const ok = () => ctx && ctx.state === 'running' && !audio.muted;
  const env = (g, t0, a, peak, dur) => { g.gain.value = 0; g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); };
  function hiss(vol, dur, freq, type = 'lowpass', rate = 1) {
    const t0 = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = noise; src.playbackRate.value = rate;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = 0.7;
    const g = ctx.createGain(); env(g, t0, Math.min(0.15, dur * 0.2), vol, dur);
    src.connect(f); f.connect(g); g.connect(master); src.start(t0); src.stop(t0 + dur + 0.05);
  }
  return {
    /** The deep moan of a humpback: a slow gliding tone with a wobble, muffled. */
    whaleCall(vol) {
      if (!ok() || vol < 0.02) return;
      const t0 = ctx.currentTime, dur = 4.2;
      const o = ctx.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(95, t0); o.frequency.linearRampToValueAtTime(190, t0 + 1.4); o.frequency.linearRampToValueAtTime(150, t0 + 2.4);
      o.frequency.exponentialRampToValueAtTime(70, t0 + dur);
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5.5; lg.gain.value = 6; lfo.connect(lg); lg.connect(o.frequency);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520;
      const g = ctx.createGain(); env(g, t0, 0.8, 0.35 * vol, dur);
      // a quiet octave above, riding the same glide, gives the moan some body (a lone triangle is thin)
      const o2 = ctx.createOscillator(), g2 = ctx.createGain(); o2.type = 'sine'; o2.frequency.setValueAtTime(190, t0); o2.frequency.linearRampToValueAtTime(380, t0 + 1.4); o2.frequency.linearRampToValueAtTime(300, t0 + 2.4); o2.frequency.exponentialRampToValueAtTime(140, t0 + dur);
      g2.gain.value = 0.3; lg.connect(o2.frequency); o2.connect(g2); g2.connect(f);
      o.connect(f); f.connect(g); g.connect(master); o.start(t0); o2.start(t0); lfo.start(t0); o.stop(t0 + dur + 0.1); o2.stop(t0 + dur + 0.1); lfo.stop(t0 + dur + 0.1);
    },
    blow(vol) { if (ok() && vol > 0.02) hiss(0.5 * vol, 1.3, 900, 'bandpass', 0.8); },
    // A short wet slap: a soft low thump plus a burst of water whose brightness falls away fast. Rate-limited so a pod of
    // dolphins leaping together makes a patter of small splashes, not a wall of hiss.
    splash(vol) {
      if (!ok() || vol < 0.02) return;
      const t0 = ctx.currentTime; if (t0 < nextSplash) return; nextSplash = t0 + 0.18 + Math.random() * 0.12;
      const v = Math.min(1, vol) * (0.75 + Math.random() * 0.5);
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(140 + Math.random() * 40, t0); o.frequency.exponentialRampToValueAtTime(55, t0 + 0.12);
      const og = ctx.createGain(); env(og, t0, 0.005, 0.22 * v, 0.16); o.connect(og); og.connect(master); o.start(t0); o.stop(t0 + 0.2);
      const src = ctx.createBufferSource(); src.buffer = noise; src.playbackRate.value = 0.9 + Math.random() * 0.2;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.setValueAtTime(2400, t0); const dur = 0.5 + 1.1 * Math.max(0, vol - 0.7);   // a whale's breach is a long heavy crash; a dolphin's re-entry is a quick slap
      f.frequency.exponentialRampToValueAtTime(380, t0 + dur * 0.85);
      const g = ctx.createGain(); env(g, t0, 0.01, 0.3 * v, dur);
      src.connect(f); f.connect(g); g.connect(master); src.start(t0, Math.random() * 0.4); src.stop(t0 + dur + 0.05);
    },
    whistle(vol) {
      if (!ok() || vol < 0.02) return;
      const t0 = ctx.currentTime, o = ctx.createOscillator(); o.type = 'sine';
      const f0 = vrnd(2600, 3500); o.frequency.setValueAtTime(f0, t0); o.frequency.linearRampToValueAtTime(f0 * 1.45, t0 + 0.25); o.frequency.linearRampToValueAtTime(f0 * 0.9, t0 + 0.5);   // lower and rounder than before: a pure 4 kHz tone is shrill
      const g = ctx.createGain(); env(g, t0, 0.09, 0.024 * vol, 0.55); const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 4800; wf.Q.value = 0.4; o.connect(wf); wf.connect(g); g.connect(master); o.start(t0); o.stop(t0 + 0.6);
    },
    bark(vol) {
      if (!ok() || vol < 0.02) return;
      for (let k = 0; k < 2; k++) {
        const t0 = ctx.currentTime + k * 0.32, o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(320, t0); o.frequency.exponentialRampToValueAtTime(180, t0 + 0.22);
        const pre = ctx.createBiquadFilter(); pre.type = 'lowpass'; pre.frequency.value = 1100; pre.Q.value = 0.5;   // the saw's buzzing top taken off before the throat formant
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.9;
        const g = ctx.createGain(); env(g, t0, 0.035, 0.16 * vol, 0.28); o.connect(pre); pre.connect(f); f.connect(g); g.connect(master); o.start(t0); o.stop(t0 + 0.34);
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Encounter conditions. c = { x, z, mode, onBoat, inWater, diving, water (depth of sea at focus), hour, zone, storm,
// boatSpeed, playerY }. chance is per check (one check every CHECK seconds); cooldown is per kind, in game seconds.
// ---------------------------------------------------------------------------------------------
const CHECK = 4, GAP = 150;
const FAR_FROM_HOST = 500;   // m: a co-op guest further than this from the host also gets encounters of its own
const STILLWATER = homeRegion().atlas.islands.find((I) => I.id === 'kelprock') ?? { x: -4300, z: -1900, r: 200 };   // the home sea's sea lion rock (home only)
const day = (h) => h > 6.5 && h < 18.5;
const KINDS = {
  whale: { chance: 0.012, cooldown: 1500, cond: (c) => (c.zone === 'open' || c.zone === 'deep') && c.water > 25 && day(c.hour) && c.storm < 0.6 && (c.onBoat || c.inWater) },
  dolphins: { chance: 0.03, cooldown: 900, cond: (c) => c.onBoat && c.boatSpeed > 2.2 && c.zone !== 'flats' && c.zone !== 'kelp' && c.water > 6 && c.hour > 6 && c.hour < 19.5 && c.storm < 0.7 },
  mantas: { chance: 0.05, cooldown: 1200, cond: (c) => warmWater() && (c.zone === 'reef' || c.zone === 'open') && c.hour > 17.6 && c.hour < 20.6 && c.water > 7 && c.storm < 0.5 && (c.inWater || (c.onBoat && c.boatSpeed < 1.5)) },
  nesting: { chance: 0.06, cooldown: 1800, cond: (c) => warmWater() && c.mode === 'walk' && (c.hour > 21 || c.hour < 4.5) && c.storm < 0.6 },
  whaleshark: { chance: 0.02, cooldown: 1500, cond: (c) => warmWater() && c.diving && (c.zone === 'open' || c.zone === 'deep' || c.zone === 'reef') && c.water > 14 && c.hour > 7 && c.hour < 18 },
  sealions: { chance: 1, cooldown: 60, colony: true, cond: (c) => isHome() && Math.hypot(c.x - STILLWATER.x, c.z - STILLWATER.z) < STILLWATER.r + 220 && c.hour > 5.5 && c.hour < 20.5 },
  barnacle: { chance: 0.006, cooldown: 2400, cond: (c) => warmWater() && c.inWater && c.water > 5 && Math.hypot(c.x, c.z) > 260 && c.storm < 0.6 },
};

// ---------------------------------------------------------------------------------------------
// Phase 11 (3.4): the open-sea table, rolled instead of KINDS away from home (see the header). The conditions add
// c.land (metres to the nearest shore of the current region, Infinity when none) and c.voyage (a voyage is under way).
// Odds are per check, as above: together about one encounter per 100 km leg sailed in real time, more in passage mode,
// where the clock (and so the checks) run faster.
// ---------------------------------------------------------------------------------------------
export const SEA_ENCOUNTERS = [
  { id: 'pod', name: 'A whale pod on the open sea', species: 'humpback',
    hint: 'Far from land, whales travel together.',
    first: 'A pod of whales is crossing ahead of you. Ease her off and let them pass.' },
  { id: 'seatrader', name: 'A becalmed trader', species: null,
    hint: 'Ships lie becalmed out on the open sea, and some will sell what they carry.',
    first: 'A trading ketch lies becalmed with her sails hanging. Come alongside slowly and she will sell you water.' },
  { id: 'derelict', name: 'A derelict', species: null,
    hint: 'Not every ship out there still has a crew.',
    first: 'A dismasted hull is drifting with nobody aboard. Come alongside to see what is left on her.' },
  { id: 'castaway', name: 'A castaway raft', species: null,
    hint: 'Look out for a rag on a pole far from any land.',
    first: 'Someone on a raft is waving a shirt at you. Come alongside slowly to take them aboard.' },
  { id: 'squall', name: 'A squall line', species: null,
    hint: 'A dark line on the horizon moves faster than you think.',
    first: 'A squall line is coming down on you. Shorten sail or run off before it.' },
  { id: 'landbirds', name: 'Birds pointing to land', species: null,
    hint: 'Birds that sleep ashore fly a straight line home at dusk and out at dawn.',
    first: '' },   // the birds say their own line: where they are going, against the bow
  { id: 'coconuts', name: 'Coconuts drifting from land', species: null,
    hint: 'A coconut floats for months, but a green one has not been long off the tree.',
    first: '' },   // they say their own line, against the bow, as the birds do (Phase 12 3.1)
  { id: 'bottle', name: 'A bottle with a note', species: null,
    hint: 'Something glints on the swell now and then.',
    first: 'A corked bottle is bobbing on the swell. Bring her alongside and fish it out.' },
  // Phase 13 (3.1): the signs of a cold coast (see the header); they say their own lines
  { id: 'bergybits', name: 'Ice drifting from land', species: null,
    hint: 'Ice that breaks off a glacier drifts out to sea and melts as it goes.',
    first: '' },
  { id: 'seacold', name: 'The sea turning cold', species: null,
    hint: 'Near a cold coast the water over the side chills your hand.',
    first: '' },
];
export const SEA_KINDS = {
  pod: { region: EVERYWHERE, chance: 0.006, cooldown: 2400, cond: (c) => day(c.hour) && c.storm < 0.6 && c.water > 40 && (c.onBoat || c.inWater) },
  seatrader: { region: EVERYWHERE, chance: 0.003, cooldown: 6000, cond: (c) => c.hour > 6 && c.hour < 19 && c.storm < 0.3 && c.onBoat && c.land > 3000 },
  derelict: { region: EVERYWHERE, chance: 0.003, cooldown: 6000, cond: (c) => day(c.hour) && c.storm < 0.5 && c.onBoat && c.land > 3000 },
  castaway: { region: EVERYWHERE, chance: 0.003, cooldown: 7200, cond: (c) => c.hour > 6 && c.hour < 19 && c.storm < 0.5 && c.onBoat && c.land > 3000 },
  squall: { region: EVERYWHERE, chance: 0.004, cooldown: 3000, cond: (c) => c.storm < 0.8 && c.onBoat },
  landbirds: { region: EVERYWHERE, chance: 0.01, cooldown: 1800, cond: (c) => ((c.hour > 5.5 && c.hour < 9) || (c.hour > 16.5 && c.hour < 19.5)) && c.storm < 0.6 && c.land > 3000 && c.land < LAND_SIGNS },
  coconuts: { region: EVERYWHERE, chance: 0.04, cooldown: 2400, cond: (c) => c.voyage && day(c.hour) && c.storm < 0.7 && c.onBoat && c.land > 3000 && c.land < LAND_SIGNS && !c.landCold },
  bottle: { region: EVERYWHERE, chance: 0.004, cooldown: 3600, cond: (c) => c.storm < 0.7 && (c.onBoat || c.inWater) },
  // Phase 13 (3.1): only near a cold shore (c.landCold), so elsewhere they roll nothing
  bergybits: { region: EVERYWHERE, chance: 0.04, cooldown: 2400, cond: (c) => c.landCold && c.voyage && day(c.hour) && c.storm < 0.7 && c.onBoat && c.land > 3000 && c.land < LAND_SIGNS },
  seacold: { region: EVERYWHERE, chance: 0.05, cooldown: 20000, cond: (c) => c.landCold && c.voyage && c.bound === c.landRegion && c.storm < 0.8 && c.onBoat && c.land > 6000 && c.land < LAND_SIGNS },
};
// ---------------------------------------------------------------------------------------------
// Phase 12 (2.2): a region's own kinds, from its package's life table, rolled beside SEA_KINDS while that region is current
// (each entry is tagged with the region's id, so here() answers only there; at home nothing here is ever rolled).
//   life.whaleSharks = { hours: [from, to] (game hours), chance (per check), cooldown (s), grounds: [{ id, name, x, z, r }] }
//   -> a whale shark for a diver or swimmer inside a ground in those hours (the whale shark maker, shared in co-op as any other)
// ---------------------------------------------------------------------------------------------
/** The ground of a region's whale shark table that holds (x, z), or null. */
export function whaleSharkGround(W, x, z) {
  if (!W || !Array.isArray(W.grounds)) return null;
  for (const G of W.grounds) if (Math.hypot(x - G.x, z - G.z) <= G.r) return G;
  return null;
}
/** The kinds table a region package adds ({} for a package with none, and for home). */
export function regionKindsOf(pkg) {
  const out = {}, W = pkg && pkg.id !== 'home' && pkg.life ? pkg.life.whaleSharks : null;
  if (W && Array.isArray(W.hours) && W.grounds && W.grounds.length) {
    const [h0, h1] = W.hours;
    out.whaleshark = { region: pkg.id, chance: W.chance ?? 0.05, cooldown: W.cooldown ?? 900, ground: W,
      cond: (c) => (c.diving || c.inWater) && c.hour >= h0 && c.hour < h1 && c.storm < 0.6 && c.water > 6 && !!whaleSharkGround(W, c.x, c.z) };
  }
  // Phase 13 (2.3): the north's big animals (see the block below)
  const L = pkg && pkg.id !== 'home' && pkg.life ? pkg.life : null, B = L && L.bubbleNet, O = L && L.orcaPass, H = L && L.haulouts;
  if (B && Array.isArray(B.hours)) {
    out.bubblenet = { region: pkg.id, chance: 1, cooldown: 100, ground: B,
      cond: (c) => (c.onBoat || c.inWater) && c.storm < 0.7 && !!bubbleNear(B, c), seedOf: (c) => bubbleNear(B, c).seed };
  }
  if (O && Array.isArray(O.path) && O.path.length > 1) {
    out.orcas = { region: pkg.id, chance: 1, cooldown: 60, pass: O,
      cond: (c) => c.storm < 0.85 && !!orcasNear(O, c), seedOf: (c) => orcasNear(O, c).seed };
  }
  if (H && Array.isArray(H.ledges) && H.ledges.length) {
    out.seals = { region: pkg.id, chance: 1, cooldown: 30, colony: true, haulouts: H,
      cond: (c) => c.hour >= H.hours[0] && c.hour < H.hours[1] && c.storm < 0.8 && !!ledgeNear(H, c.x, c.z, H.reach ?? 380),
      seedOf: (c) => 7001 + H.ledges.indexOf(ledgeNear(H, c.x, c.z, H.reach ?? 380)) };
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Phase 13 (2.3): the cold north's big animals, from its life table (regions/north/life.js has the shapes):
//   life.bubbleNet  humpbacks bubble-net feeding on a seeded timetable of bouts at the Herring Grounds by day
//   life.orcaPass   an orca pod passing through the fjord on some days, where it is a function of the clock
//   life.haulouts   harbour and grey seals hauled out on the seal ledges by day
// The timetables are pure functions of the game day and hour (the day is the host's in co-op, net.js sharedDay), and each sight's
// seed comes from its bout, pass or ledge, so two players far apart who each start their own see the same animals; a guest near
// the host follows the host's as for every encounter (share / follow). Drawn positions come from the clock (K.clock()), so a
// late joiner sees the show where it has got to.
// ---------------------------------------------------------------------------------------------
const DAY_S = 20 * 60;   // state.js DAY_SECONDS (tests check they agree)
const netOf = () => (typeof window !== 'undefined' && window.__tw && window.__tw.net) || null;
/** A number in [0, 1) from small integers (the timetables' dice: the same for every player). */
export function hash01(...n) {
  let h = 0x2545f491;
  for (const v of n) { h = Math.imul(h ^ (v | 0), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; }
  return (h >>> 0) / 4294967296;
}
const SLOT = 16;   // bouts a day at most (the bout's seed carries its slot)
/** The bubble-net bout of slot k on `day`, or null when none: { day, k, start (game hour), x, z, yaw, n (whales), seed }. */
export function bubbleBout(B, day, k) {
  if (!B || !Array.isArray(B.hours) || !(k >= 0) || k >= SLOT) return null;
  const every = B.every ?? 1.5, start = B.hours[0] + (k + hash01(day, k, B.seed, 1) * (B.jitter ?? 0.3)) * every;
  if (start >= B.hours[1] || hash01(day, k, B.seed, 2) >= (B.chance ?? 0.7)) return null;
  const a = hash01(day, k, B.seed, 3) * TAU, r = B.r * (B.spot ?? 0.75) * Math.sqrt(hash01(day, k, B.seed, 4)), W = B.whales || [3, 5];
  return { day, k, start, x: B.x + Math.sin(a) * r, z: B.z + Math.cos(a) * r, yaw: hash01(day, k, B.seed, 5) * TAU,
    n: W[0] + Math.floor(hash01(day, k, B.seed, 6) * (W[1] - W[0] + 1)), seed: ((day % 50000) + 50000) % 50000 * SLOT + k };
}
/** The bout starting near `hour` (from `lead` hours before its start to `late` after), or null. */
export function bubbleBoutAt(B, day, hour, lead = 0.05, late = 0.45) {
  if (!B || !Array.isArray(B.hours)) return null;
  const k = Math.floor((hour - B.hours[0]) / (B.every ?? 1.5));
  for (const kk of [k, k - 1, k + 1]) { const b = bubbleBout(B, day, kk); if (b && hour >= b.start - lead && hour <= b.start + late) return b; }
  return null;
}
const bubbleNear = (B, c) => { const b = bubbleBoutAt(B, c.day, c.hour); return b && Math.hypot(c.x - b.x, c.z - b.z) <= (B.reach ?? 700) ? b : null; };
const clockOf = (c) => c.day * DAY_S + c.hour / 24 * DAY_S;
const pathCache = new WeakMap();
/** A path's cumulative lengths (cached on the path array). */
function pathLens(P) {
  let L = pathCache.get(P); if (L) return L;
  L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
  pathCache.set(P, L); return L;
}
/** The point `u` metres along a path (clamped to its ends), with the way along it: { x, z, dx, dz }. */
export function pathPoint(P, u) {
  const L = pathLens(P), n = P.length; u = clamp(u, 0, L[n - 1]);
  let i = 1; while (i < n - 1 && L[i] < u) i++;
  const a = P[i - 1], b = P[i], seg = L[i] - L[i - 1] || 1, f = (u - L[i - 1]) / seg;
  return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, dx: (b.x - a.x) / seg, dz: (b.z - a.z) / seg };
}
/** The orca pass of `day`, or null: { day, start (clock seconds), inward, len (m), seed }. */
export function orcaPassOn(O, day) {
  if (!O || !Array.isArray(O.path) || hash01(day, O.seed, 1) >= (O.chance ?? 0.6)) return null;
  const H = O.hours || [5, 19], h = H[0] + hash01(day, O.seed, 2) * (H[1] - H[0]), L = pathLens(O.path);
  return { day, start: (day + h / 24) * DAY_S, inward: hash01(day, O.seed, 3) < 0.5, len: L[L.length - 1], seed: ((day % 50000) + 50000) % 50000 * SLOT + 1 };
}
/** Where a passing pod is at `clock` (game seconds: day * DAY_SECONDS + time), or null: { pass, u (m along the path from the mouth
 *  end), x, z, dx, dz (the way the pod swims), seed }. A pass may run past midnight, so the two days before are asked too. */
export function orcaPassAt(O, clock) {
  const d0 = Math.floor(clock / DAY_S);
  for (const d of [d0, d0 - 1, d0 - 2]) {
    const P = orcaPassOn(O, d); if (!P) continue;
    const run = (clock - P.start) * (O.speed ?? 3.4); if (run < 0 || run > P.len) continue;
    const u = P.inward ? run : P.len - run, q = pathPoint(O.path, u), sg = P.inward ? 1 : -1;
    return { pass: P, u, x: q.x, z: q.z, dx: q.dx * sg, dz: q.dz * sg, seed: P.seed };
  }
  return null;
}
const orcasNear = (O, c) => { const p = orcaPassAt(O, clockOf(c)); return p && Math.hypot(c.x - p.x, c.z - p.z) <= (O.reach ?? 650) ? p : null; };
/** The nearest seal ledge within `r` m of (x, z), or null. */
export function ledgeNear(H, x, z, r) {
  let best = null, bd = r;
  for (const L of (H && H.ledges) || []) { const d = Math.hypot(x - L.x, z - L.z); if (d <= bd) { bd = d; best = L; } }
  return best;
}
/** The region's own encounter records (names and first lines, life.encounters), or null. */
const regionEncDef = (id) => { const p = regionPkg(), L = p && p.id !== 'home' && p.life && Array.isArray(p.life.encounters) ? p.life.encounters : null; return L ? L.find((d) => d.id === id) || null : null; };
let regionKindsFor = null, regionKindsCache = {};
const regionKinds = () => { const p = regionPkg(); if (p !== regionKindsFor) { regionKindsFor = p; regionKindsCache = regionKindsOf(p); } return regionKindsCache; };
const kindOf = (id) => KINDS[id] || SEA_KINDS[id] || regionKinds()[id];
const encDef = (id) => ENCOUNTERS.find((d) => d.id === id) || SEA_ENCOUNTERS.find((d) => d.id === id) || regionEncDef(id);
const SEA_WATER = { lot: 4, price: 60, lots: 2 };   // the becalmed trader: crew-days of water a lot, coins a lot, lots she can spare

// The voyage's stores, g.voyage.stores = { water, food } in crew-days: voyageStores(g) and addStores(g, kind, n) are stores-rules.js's
// (task 3.3 owns them; voyage.js createStores keeps them), re-exported here as before.
export { voyageStores, addStores };
/** Metres from (x, z) to the nearest shore of the current region (region.js islands), Infinity with none; on the open sea, of the
 *  known regions (landIslands). */
export function landDistance(x, z) {
  let d = Infinity; for (const I of landIslands(x, z)) d = Math.min(d, Math.hypot(x - I.x, z - I.z) - (I.r || 0));
  return Math.max(0, d);
}
// ---- Phase 12 (3.1): land seen from the open sea (see the header) ----
export const LAND_SIGNS = 30000;   // metres from a shore within which birds and coconuts point to it
const FAR_ASK = 60000;             // a known region's package is asked for (import(), no frame cost) once its centre is this close
const farPkgs = new Map();         // id -> package, or null while it is on its way
const farRegions = () => KNOWN.filter((K) => !K.dev);
export const COLD_LAND = 8;        // degrees C: a package whose look.water.temp is under this is a cold coast (Phase 13 3.1)
/** Does this package set a cold sea (the cold north)? Home, the open sea and the coral chain set no temperature. */
export const coldPkg = (p) => !!(p && p.look && p.look.water && Number.isFinite(p.look.water.temp) && p.look.water.temp < COLD_LAND);
function askFar(K) {
  if (farPkgs.has(K.id)) return;
  farPkgs.set(K.id, null);
  Promise.resolve(K.load()).then((p) => { farPkgs.set(K.id, p || null); }, () => {});
}
/** Every known region's package, fetched now (for tests and a loaded save). */
export const loadFarLand = () => Promise.all(farRegions().map((K) => { askFar(K); return Promise.resolve(K.load()).then((p) => { farPkgs.set(K.id, p || null); }); }));
/** The islands that count as land at local (x, z): the current region's, or on the open sea the known regions' within reach, in
 *  local metres ({ x, z, r, name }). */
export function landIslands(x, z) {
  const P = regionPkg();
  if (!P || !P.open) return regionIslands();
  const out = [];
  for (const K of farRegions()) {
    const cx = K.at.x - ORIGIN.x, cz = K.at.z - ORIGIN.z;
    if (Math.hypot(cx - x, cz - z) > FAR_ASK + 8000) continue;
    const p = farPkgs.get(K.id);
    if (p === undefined) { askFar(K); continue; }
    if (!p || !p.atlas) continue;
    const cold = coldPkg(p);
    for (const I of p.atlas.islands) out.push({ x: cx + I.x, z: cz + I.z, r: I.r || 0, name: I.name || I.id, cold, region: K.id });
  }
  return out;
}
/** The nearest shore from local (x, z): { d } metres (as landDistance), whether it is a cold coast and the region it belongs to. */
export function landNear(x, z) {
  const P = regionPkg(), inRegion = !P || !P.open;
  let d = Infinity, best = null;
  for (const I of landIslands(x, z)) { const e = Math.hypot(x - I.x, z - I.z) - (I.r || 0); if (e < d) { d = e; best = I; } }
  if (!best) return { d: Infinity, cold: false, region: null };
  if (ONE && atHome()) return { d: Math.max(0, d), cold: partOf(best.id) === 'north', region: partOf(best.id) };
  return { d: Math.max(0, d), cold: inRegion ? coldPkg(P) : !!best.cold, region: inRegion ? (P ? P.id : null) : best.region || null };
}

// ---------------------------------------------------------------------------------------------
// createEncounters
// ---------------------------------------------------------------------------------------------
export function createEncounters({ scene, world, ocean, camera, player, boat, state, life = null }) {
  const sound = createSound(); (globalThis.__twAudio ??= {}).encounters = sound;   // (the offline audio test)
  const active = new Map();   // id -> running encounter
  const last = {};            // id -> t it last started
  let checkT = 2, lastAny = -1e9, simT = 0;
  const ground = (x, z) => { const g = world.groundAt(x, z); return Number.isFinite(g) ? g : -30; };
  const surf = (x, z) => ocean.heightAt(x, z, simT);
  const fx = { parts: null };
  const getFx = () => { if (!fx.parts) fx.parts = new Particles(scene); return fx; };   // (sand and bubbles; the animals' water is animalwater.js)
  const water = WATER = createAnimalWater({ scene, ocean, camera, ground });
  water.onBig = (x, z, big, L) => { if (life && life.scare) life.scare(x, -0.8, z, 5 + L * 1.3, 2 + 2 * big); };   // what swims near a leap's or a breach's landing darts off
  const focus = { x: 0, z: 0 };
  const onBoat = () => player.mode === 'helm' || player.mode === 'crew';
  function updFocus() { const p = onBoat() ? boat.position : player.position; focus.x = p.x; focus.z = p.z; return focus; }
  /** Loudness for a sound at (x, z): 1 close, fading out by `far` metres; muffled a little underwater. */
  const vol = (x, z, far = 260) => clamp(1 - Math.hypot(x - camera.position.x, z - camera.position.z) / far, 0, 1) * (camera.position.y < 0 ? 0.6 : 1);
  const camFwd = { x: 0, z: 1 };
  function updCam() { camera.getWorldDirection(_v); const l = Math.hypot(_v.x, _v.z) || 1; camFwd.x = _v.x / l; camFwd.z = _v.z / l; }

  // Conditions. The start fields (x, z focus; px, py, pz player; fx, fz view; h boat heading; onBoat, inWater, mode) are
  // all a maker reads to place an encounter; they are rounded as net.js sends them, so a co-op guest replays exactly what the host started.
  const r2 = (v) => Math.round(v * 100) / 100;   // net.js sends numbers to 2 decimals and within ±1e6
  function snapshot() {
    const F = updFocus(), m = player.mode, wx = window.__tw && window.__tw.weather, P = player.position; updCam();
    return {
      x: r2(F.x), z: r2(F.z), mode: m, onBoat: onBoat(), inWater: m === 'swim' || m === 'dive', diving: m === 'dive' || (m === 'swim' && P.y < -0.5),
      water: -ground(F.x, F.z), hour: state.hour(), zone: zoneAt(F.x, F.z).kind,
      day: sharedDay(netOf(), state.g.day, state.g.time, DAY_S),   // Phase 13 (2.3): the host's day in co-op (the north's timetables)
      storm: wx && wx.state && Number.isFinite(wx.state.storm) ? wx.state.storm : 0,
      boatSpeed: Math.abs(boat.speed || 0), playerY: P.y,
      px: r2(P.x), py: r2(P.y), pz: r2(P.z), fx: r2(camFwd.x), fz: r2(camFwd.z), h: r2(boat.heading || 0),
    };
  }
  const START_KEYS = ['x', 'z', 'px', 'py', 'pz', 'fx', 'fz', 'h'];

  const seenFirst = (id) => !!(state.g.journal && state.g.journal.e && state.g.journal.e[id]);
  /** The moment the player gets a proper look: message (first time only), journal events. */
  let current = null;   // the encounter being updated (makers call K.witness() from inside their update)
  function witness(E = current) {
    if (!E || E.witnessed) return; E.witnessed = true;
    const D = encDef(E.id);
    const first = !seenFirst(E.id);
    if (first && D && D.first) player.say(D.first, simT);
    for (const s of E.species) state.emit('sighting', s);
    state.emit('encounter', E.id);
  }

  /** Start `id` here and now; or, with `replay` ({ s seed, c start conditions, f forced }), the host's one (co-op guest). */
  function start(id, forced = false, replay = null, seedIn = null) {
    if (active.has(id)) return active.get(id);
    const make = MAKERS[id]; if (!make) return null;
    const c = snapshot();
    if (replay) { for (const k of START_KEYS) c[k] = replay.c[k]; c.onBoat = !!replay.c.ob; c.inWater = !!replay.c.iw; c.mode = String(replay.c.m || 'helm'); forced = !!replay.f; }
    const seed = replay ? replay.s >>> 0 : seedIn != null ? seedIn >>> 0 : Math.floor(Math.random() * 1e6), rng = seeded(seed);   // under 1e6: it travels in presence
    let E = null;
    RAND = rng; c.seed = seed;
    try { E = make(K, c, forced); } catch (e) { console.error(e); E = null; }
    RAND = Math.random;
    if (!E) return null;
    E.id = id; E.t = 0; E.witnessed = false; E.species = E.species || [];
    E.seed = seed; E.rng = rng; E.t0 = simT; E.forced = !!forced; E.replay = !!replay; E.target = 0; E.targetAt = simT;
    E.c0 = { x: c.x, z: c.z, px: c.px, py: c.py, pz: c.pz, fx: c.fx, fz: c.fz, h: c.h, ob: c.onBoat ? 1 : 0, iw: c.inWater ? 1 : 0, m: c.mode };
    current = E;
    active.set(id, E); last[id] = simT; if (!kindOf(id).colony) lastAny = simT;
    if (SEA_KINDS[id]) seaStarted(id, E);
    return E;
  }
  /** One step of a running encounter, with its own random numbers and its own clock (start time + age). */
  function stepE(id, E, dt) {
    E.t += dt;
    let alive = false;
    current = E; RAND = E.rng;
    try { alive = E.update(dt, E.t0 + E.t); } catch (e) { console.error(e); alive = false; }
    RAND = Math.random; current = null;
    if (!alive) end(id);
    return alive;
  }
  const SILENT = new Proxy({}, { get: () => () => false });
  /** Run a replayed encounter forward to the host's age (joining late, or after a stall), without its sounds. */
  function catchUp(id, E, age, maxSteps) {
    K.sound = SILENT; water.quiet = true;
    for (let n = 0; n < maxSteps && E.t < age - 1 / 60 && active.get(id) === E; n++) stepE(id, E, 1 / 30);
    K.sound = sound; water.quiet = false;
  }
  const shareOut = { x: 0, z: 0, e: [] };
  let followAt = -1e9, hostAt = null;   // co-op guest: when the host's list was last read, and where the host is
  const following = (c = focus) => simT - followAt < 3 && (!hostAt || Math.hypot(c.x - hostAt[0], c.z - hostAt[1]) < FAR_FROM_HOST);
  function end(id) {
    const E = active.get(id); if (!E) return;
    active.delete(id);
    try { E.dispose(); } catch (e) { console.error(e); }
    if (!active.size && fx.parts) { fx.parts.dispose(); fx.parts = null; }
  }

  // The origin moved (origin.js): every running encounter moves its own places (its maker's shift); one without
  // a shift (the nesting turtle on a beach, the sea lions at Stillwater: tied to the land, never on the open sea
  // where the origin moves) ends instead.
  const offShift = onShift((dx, dz) => {
    shiftXZ(dx, dz, focus, shareOut);
    if (hostAt) { hostAt[0] -= dx; hostAt[1] -= dz; }
    if (fx.parts) fx.parts.shift(dx, dz);
    water.shift(dx, dz);
    for (const [id, E] of [...active]) {
      if (typeof E.shift !== 'function') { end(id); continue; }
      E.shift(dx, dz);
      if (E.c0) { E.c0.x -= dx; E.c0.z -= dz; E.c0.px -= dx; E.c0.pz -= dz; }
    }
  }, 'encounters');

  // Everything an encounter maker needs.
  const K = { scene, world, ocean, camera, player, boat, state, life, sound, ground, surf, vol, getFx, focus, camFwd, witness, water,
    get t() { return simT; }, onBoat,
    /** Phase 13 (2.3): the game clock in seconds (day * DAY_SECONDS + time), on the host's day for a co-op guest. */
    clock: () => sharedDay(netOf(), state.g.day, state.g.time, DAY_S) * DAY_S + state.g.time };

  const api = {
    water,   // the sea round the big animals: the pods, the sharks and the pelagic animals use it too
    list: ENCOUNTERS, kinds: KINDS,
    /** Phase 12 (2.2): the current region's own kinds (rolled beside the open-sea table there; {} at home). */
    get regionKinds() { return regionKinds(); },
    get active() { return [...active.keys()]; },
    get(id) { return active.get(id) ?? null; },
    /** May this player's game start one now? Not in the guided first hour, and not a co-op guest near the host, who is shown the host's. */
    mayStart() { return !guided() && !following(); },
    /** Debug: start `kind` now near the player whatever the conditions. Returns true if it started. */
    force(kind) { if (!MAKERS[kind]) return false; end(kind); return !!start(kind, true); },
    /** A side quest's whales (quest-parts.js): `kind` passes (x, z), heading h, for somebody watching from the shore. A guest sees it as any other. */
    pass(kind, x, z, h) { return active.has(kind) ? false : !!start(kind, true, { s: Math.floor(Math.random() * 1e6), f: 1, c: { x: r2(x), z: r2(z), px: r2(x), py: 0, pz: r2(z), fx: r2(Math.sin(h)), fz: r2(Math.cos(h)), h: r2(h), ob: 1, iw: 0, m: 'helm' } }); },
    stop(kind) { if (kind) end(kind); else for (const id of [...active.keys()]) end(id); },
    conditions() { return snapshot(); },
    // Phase 11 (3.4), the open sea (see the header)
    seaActive() { const o = []; for (const [id, E] of active) if (E.sea) o.push(id); return o; },
    onSea(fn) { seaFns.add(fn); return () => seaFns.delete(fn); },
    isAway() { updFocus(); return seaTable(focus); },
    seaSeed(n) { seaRng = seeded(n >>> 0); seaFrom = 'x'; },
    setLand(fn) { landAt = typeof fn === 'function' ? fn : null; },
    /** Co-op, host: the running encounters for the presence world block, w.enc (a few hundred bytes at most):
     *  { x, z (where the host is), e: [{ k kind, s seed, f forced, t0 start time, a age (s), c start conditions }] }. */
    share() {   // reuses its objects: called every frame
      updFocus();
      const e = shareOut.e; e.length = 0;
      for (const [id, E] of active) {
        if (e.length >= 3) break;
        const o = E.shared || (E.shared = { k: id, s: E.seed, f: E.forced ? 1 : 0, t0: r2(E.t0), a: 0, c: E.c0 });
        o.a = r2(E.t); e.push(o);
      }
      shareOut.x = Math.round(focus.x); shareOut.z = Math.round(focus.z);
      return shareOut;
    },
    /** Co-op, guest: follow the host's w.enc each frame (anything malformed is ignored). The host's encounters start here
     *  with the same seed and start conditions and run at the host's age; ones the host has ended end here too. */
    follow(w) {
      if (!w || typeof w !== 'object' || !Array.isArray(w.e)) return;
      followAt = simT; hostAt = Number.isFinite(w.x) && Number.isFinite(w.z) ? [w.x, w.z] : null;
      const want = new Set();
      for (const r of w.e.slice(0, 3)) {
        if (!r || typeof r !== 'object' || !MAKERS[r.k] || !Number.isFinite(r.s) || !Number.isFinite(r.a) || !Number.isFinite(r.t0) || !r.c || typeof r.c !== 'object') continue;
        if (!START_KEYS.every((k) => Number.isFinite(r.c[k]) && Math.abs(r.c[k]) < 1e6)) continue;
        want.add(r.k);
        let E = active.get(r.k);
        if (E && (!E.replay || E.seed !== (r.s >>> 0))) { end(r.k); E = null; }
        const age = clamp(r.a, 0, 600);
        if (!E) {
          E = start(r.k, false, { s: r.s, c: r.c, f: r.f });
          if (!E) continue;
          E.t0 = r.t0; catchUp(r.k, E, age, 30 * 120);
        }
        if (active.get(r.k) === E) { E.target = age; E.targetAt = simT; }
      }
      for (const [id, E] of active) if (E.replay && !want.has(id)) end(id);
    },
    get stats() {
      let tris = 0, draws = 0;
      scene.traverse((o) => { if (o.visible && o.name && o.name.startsWith('encounter') && o.geometry) {
        const ix = o.geometry.index, n = (ix ? ix.count : o.geometry.attributes.position.count) / 3, cnt = o.isInstancedMesh ? o.count : 1;
        tris += n * cnt; draws++; } });
      return { active: api.active, tris: Math.round(tris), draws, particles: fx.parts ? fx.parts.live : 0 };
    },
    update(dt, t) {
      simT = t;
      if (state.paused || !(dt > 0)) return;
      updFocus(); updCam();
      for (const [id, E] of active) {
        if (E.replay) {   // keep pace with the host's encounter: hold back when ahead, catch up when behind
          const want = E.target + (simT - E.targetAt);
          if (E.t > want + 0.25) continue;
          if (E.t < want - 0.4) { catchUp(id, E, want, 60); continue; }
        }
        stepE(id, E, dt);
      }
      if (fx.parts) fx.parts.update(dt);
      water.update(dt, t);
      if ((checkT -= dt) > 0) return;
      checkT = CHECK;
      if (guided() && noteHeld('encounter')) return;   // none starts during the guided first hour (hour-flag.js)
      const c = snapshot();
      // A co-op guest sees the host's encounters; its own only when it is far from the host (the host does not see those).
      if (following(c)) return;
      const away = seaTable(c);   // Phase 11 (3.4): the open-sea table away from home; at home exactly as before
      if (away) {
        const L = landNear(c.x, c.z), v = state.g.voyage;
        c.land = L.d; c.landCold = L.cold; c.landRegion = L.region; c.voyage = !!(v && typeof v === 'object'); c.bound = c.voyage ? v.to || null : null;   // (landCold, landRegion, bound: Phase 13 3.1)
      }
      const table = away ? SEA_KINDS : KINDS, roll = away ? seaRoll : rand;
      const RK = away ? regionKinds() : null, ids = RK ? Object.keys(table).concat(Object.keys(RK)) : Object.keys(table);   // Phase 12 (2.2)
      for (const id of ids) {
        const k = table[id] || RK[id];
        if (!here(k)) continue;
        if (active.has(id) || (last[id] != null && t - last[id] < k.cooldown)) continue;
        if (!k.colony && (t - lastAny < GAP || [...active.keys()].some((a) => !kindOf(a).colony))) continue;
        if (!k.cond(c) || roll() >= k.chance) continue;
        if (away) start(id, false, null, k.seedOf ? k.seedOf(c) : Math.floor(seaRoll() * 1e6)); else start(id);   // (seedOf: Phase 13 2.3, the timetable's seed)
      }
      if (ONE && atHome() && c.onBoat && c.storm < 0.5 && !(t - lastAny < GAP) && ![...active.keys()].some((a) => !kindOf(a).colony)) {   // (their own conditions asked for land 3 km off, which the one sea hardly has)
        const o = { h: c.hour, dep: c.water, out: homeOut(c.x, c.z) > 0, land: landNear(c.x, c.z).d };
        for (const k of OPEN_WATER_ODDS) if (!(last[k.id] != null && t - last[k.id] < k.cooldown) && !active.has(k.id) && k.ok(o) && seaRoll() < k.chance) { start(k.id, false, null, Math.floor(seaRoll() * 1e6)); break; }
      }
    },
    dispose() { api.stop(); offRegion(); },
  };

  state.on?.('load', () => api.stop());   // New game or a loaded save: nothing that was running carries over

  // ---- Phase 11 (3.4): the open sea ------------------------------------------------------------------------------------------
  const seaFns = new Set();
  let seaRng = null, seaFrom = '', landAt = null, seaN = 0, seaAct = null;
  /** Roll the open-sea table? Away from home; or on a voyage outside the home square (before a loader switches the region). */
  function seaTable(c) {
    if (!isHome()) return true;   // (in the one connected sea: off a far shore, whose own kinds are rolled with the sea's)
    const v = state.g && state.g.voyage, h = worldHalf();
    return !!(v && typeof v === 'object') && (Math.abs(c.x) > h || Math.abs(c.z) > h);
  }
  /** The open-sea rolls: seeded by seaSeed(n), else by the voyage's seed (re-seeded when the voyage changes), else at random. */
  function seaRoll() {
    if (seaFrom !== 'x') {
      const v = state.g && state.g.voyage, vs = v && typeof v === 'object' && Number.isFinite(v.seed) ? v.seed >>> 0 : null;
      if (vs != null && seaFrom !== 'v' + vs) { seaRng = seeded((vs ^ 0x5ea11) >>> 0); seaFrom = 'v' + vs; }
      else if (!seaRng) { seaRng = seeded(Math.floor(Math.random() * 4294967296)); seaFrom = 'r'; }
    }
    return seaRng();
  }
  function seaNote(id, phase, E) {
    const D = encDef(id), at = E.at || focus;
    const ev = { id, name: D ? D.name : id, phase, outcome: E.outcome || null, x: r2(at.x), z: r2(at.z) };
    for (const fn of [...seaFns]) { try { fn(ev); } catch (e) { console.error(e); } }
    state.emit('seaEncounter', ev);
  }
  function seaStarted(id, E) {
    E.sea = true; seaN++;
    const d = E.dispose;
    E.dispose = () => { seaN--; if (seaAct && seaAct.E === E) seaAct = null; try { d.call(E); } finally { seaNote(id, 'end', E); } };
    seaNote(id, 'start', E);
  }
  K.seaNote = (E, phase) => seaNote(E.id, phase, E);
  K.landAt = (x, z) => {
    if (landAt) return landAt(x, z);
    let best = null, bd = LAND_SIGNS;
    const P = regionPkg(), here = !P || !P.open ? coldPkg(P) : null;   // (in a region its own sea says; on the open sea each island's)
    for (const I of landIslands(x, z)) { const d = Math.hypot(x - I.x, z - I.z) - (I.r || 0); if (d < bd) { bd = d; best = { x: I.x, z: I.z, name: I.name || I.id, cold: ONE && atHome() ? partOf(I.id) === 'north' : here ?? !!I.cold }; } }
    return best;
  };
  // E and the prompt: one layer in front of the others, answering only while an open-sea encounter offers something here.
  hookE(player, {
    interact: (t) => {
      if (!seaAct || player.prompt !== seaAct.prompt || !active.has(seaAct.E.id)) return false;
      const a = seaAct; seaAct = null; a.run(Number.isFinite(t) ? t : simT); return true;
    },
    near: () => {
      seaAct = null; if (!seaN) return;
      for (const E of active.values()) {
        if (!E.sea || !E.act) continue;
        const a = E.act(); if (!a) continue;
        const p = player.prompt;
        if (isPlainPrompt(p, a.prompt)) { player.prompt = a.prompt; seaAct = { ...a, E }; }
        break;
      }
    },
  });
  // Leaving home: what was tied to the home sea (the beach, the sea lions' rock, a guide to a home place) ends.
  const offRegion = onRegionChange((pkg) => { if (ONE && atHome()) { for (const id of [...active.keys()]) if (!kindOf(id)) end(id); } else if (pkg.id !== 'home') for (const id of [...active.keys()]) if (!SEA_KINDS[id]) end(id); });   // (inside the one connected sea only a far shore's own kinds end as it is left)
  return api;
}
const _v = new THREE.Vector3();

/** player.onInteract / onNear, chained in front of whatever answers already (critters.js hookInteract, copied so this module
 *  needs no island module). interact(t) -> true when it used the key; near() runs after the layers under it. */
function hookE(player, { interact, near }) {
  if (!player) return;
  for (const [key, mine] of [['onInteract', interact], ['onNear', near]]) {
    const prev = Object.getOwnPropertyDescriptor(player, key);
    let other = prev && !prev.get ? prev.value : null;
    const inner = () => (prev && prev.get ? prev.get() : other);
    const fn = key === 'onInteract'
      ? (t) => mine(t) || (inner() ? inner()(t) : false)
      : () => { const f = inner(); if (f) f(); mine(); };
    Object.defineProperty(player, key, { configurable: true, get: () => fn, set: (f) => { if (prev && prev.set) prev.set(f); else other = f; } });
  }
}

// ---------------------------------------------------------------------------------------------
// The encounters themselves. Each maker returns { species, update(dt, t) -> alive, dispose() } or null if it cannot
// happen here (no water, no beach). K is the kit above; c the conditions snapshot.
// ---------------------------------------------------------------------------------------------
const MAKERS = { whale: makeWhale, dolphins: makeDolphins, mantas: makeMantas, nesting: makeNesting, whaleshark: makeWhaleShark,
  sealions: makeSeaLions, barnacle: makeBarnacle };   // (the open-sea makers and the north's join below)

/** How a big animal at (x, z) takes the boats about it (the player's and every other in the water, so in co-op all see much the same):
 *  o.fear 0..1 (one under way and bearing down on it), o.lure 0..1 (one lying quiet near by), and (o.ax, o.az) the way off from the one
 *  that matters most. reach: metres within which it minds one. Reads places only: it takes no random number. */
function boatsAbout(K, x, z, reach, o) {
  o.fear = o.lure = 0; o.ax = o.az = 0; let best = 0;
  const mind = (bx, bz, vx, vz) => {
    const dx = x - bx, dz = z - bz, d = Math.hypot(dx, dz); if (d > reach || d < 1e-3) return;
    const v = Math.hypot(vx, vz), close = (vx * dx + vz * dz) / d, near = 1 - sstep(0.35, 1, d / reach), f = near * sstep(1.2, 4.5, close), l = near * (1 - sstep(0.8, 2.2, v)), m = Math.max(f, l * 0.6);
    o.fear = Math.max(o.fear, f); o.lure = Math.max(o.lure, l);
    if (m > best) { best = m; const s = v > 0.5 ? Math.sign(dx * vz - dz * vx) || 1 : 0; if (s && f > l) { o.ax = vz / v * s; o.az = -vx / v * s; } else { o.ax = dx / d; o.az = dz / d; } }   // (off a moving boat: straight out from her line)
  };
  const B = K.boat, v = B.speed || 0, h = B.heading || 0; mind(B.position.x, B.position.z, Math.sin(h) * v, Math.cos(h) * v);
  const H = K.ocean && K.ocean.hulls && K.ocean.hulls.list; if (H) for (const q of H) if (q.on && q.object && q.object.visible) { const e = q.object.matrixWorld.elements, V = q.speed || 0; mind(e[12], e[14], e[8] * V, e[10] * V); }
  return o;
}

// ---- humpback whale and calf: pass the boat, blow, breach once, show the flukes and sound ----
function makeWhale(K, c, forced) {
  const sp = specOf('humpback'); if (!sp) return null;
  const F = c, h = c.h ?? 0;   // start conditions from the snapshot (the host's, for a co-op guest)
  // Travel against the boat's heading (or across the view) on a line ~40 m to one side, where the water is deep.
  let dx = -Math.sin(h), dz = -Math.cos(h);
  if (!c.onBoat) { dx = -c.fz; dz = c.fx; }
  let best = null;
  for (const side of rand() < 0.5 ? [1, -1] : [-1, 1]) for (const lat of [42, 60, 80]) {
    const px = F.x + dz * side * lat, pz = F.z - dx * side * lat;
    let worst = -Infinity; for (const u of [-90, -45, 0, 45, 100]) worst = Math.max(worst, K.ground(px + dx * u, pz + dz * u));
    if (worst < -14) { best = { px, pz }; break; }
    if (!best && forced) best = { px, pz };
  }
  if (!best) return null;
  const L = sp.length, herd = new Herd(K.scene, sp, 2, { beat: true });
  const W = { x: best.px - dx * 95, z: best.pz - dz * 95, y: -8, yaw: Math.atan2(dx, dz), pitch: 0, roll: 0, v: 2.6, fy: -8 };
  const calf = { x: 0, y: -8, z: 0, vy: 0, lag: [], blew: true }, G = shapeOf(sp), TOP = backOut(G, 1, 0.75), TAIL = -G.z[5], SW = { y: 0, pitch: 0, arch: 0 };   // SW: the dive with the tail up (sounding)
  // Script: [phase, seconds]
  const plan = [['swim', 5], ['surface', 10], ['swim', 5], ['surface', 10], ['breach', 9], ['swim', 4], ['surface', 10], ['fluke', 10]];
  // no two alike: its pace, how high and which way round it breaches, and some lie head down and beat the sea with their flukes on the way out
  const pace = rnd(2.1, 3.1), up0 = rnd(17, 18.7), turn = rand() < 0.5 ? 1 : -1, slaps = rand() < 0.4 ? 2 + Math.floor(rand() * 3) : 0, N = { fear: 0, lure: 0, ax: 0, az: 0 }; let duck = 0, ox = 0, oz = 0, slapped = -1;
  if (slaps) plan[6] = ['slap', 5 + slaps * 1.7];
  // Some whales spy-hop (stand up in the water, look around, sink back) instead of the second ordinary surfacing; some
  // roll onto a flank at the first one. Same total time, so the breach still comes near the closest point.
  const spyHop = rand() < 0.5, rollOver = rand() < 0.5, rollSide = rand() < 0.5 ? 1 : -1;
  if (spyHop) plan[3] = ['spyhop', 10];
  // Breach as it comes alongside: stretch the swim before it so the breach is near the closest point.
  W.v = pace; const total = 95 / W.v; let before = 0; for (let i = 0; i < 4; i++) before += plan[i][1];
  plan[2][1] = Math.max(2, plan[2][1] + (total - before - 2));
  let yawOff = 0, pi = 0, pt = 0, blew = false, exitSplash = false, entrySplash = false, called = false;
  const blow = () => { herd.blow(0); K.sound.blow(K.vol(W.x, W.z)); };
  return {
    species: ['humpback'],
    get position() { return W.y > -5 ? W : null; },   // up: the camera can find her (wildlife.js)
    update(dt, t) {
      const [phase, dur] = plan[pi]; pt += dt; const p = clamp(pt / dur, 0, 1);
      const fwdX = Math.sin(W.yaw), fwdZ = Math.cos(W.yaw);
      let v = W.v, ty = -8, tp = 0, tr = 0, direct = false;
      let arch = 0;
      if (phase === 'swim') ty = pi === 0 ? -6 : -4.8;   // between breaths it stays just under
      if (phase === 'surface') {
        const low = pi === 1 ? -6 : -4.8, up = whaleRise(p), d = (whaleRise(p + 0.01) - whaleRise(p - 0.01)) / 0.02 * (TOP - low) / dur;
        ty = lerp(low, TOP, up); tp = clamp(Math.atan2(d, v) * 0.9, -0.5, 0.4);
        // a boat close by: it leans over a little to bring an eye to bear on her
        { const bx = K.boat.position.x - W.x, bz = K.boat.position.z - W.z, bd = Math.hypot(bx, bz); if (bd < 45) tr = 0.18 * Math.sign(bx * fwdZ - bz * fwdX) * (1 - sstep(25, 45, bd)) * up; }
        if (rollOver && pi === 1) tr = rollSide * 1.35 * Math.sin(Math.PI * clamp((p - 0.25) / 0.6, 0, 1));   // rolls onto its side as it comes up, flipper in the air
        if (!blew && p > 0.36) { blew = true; blow(); K.witness(); }   // the moment its blowhole clears the water
      } else if (phase === 'spyhop') {
        direct = true; v = 0.3;
        const up = sstep(0, 0.28, p) * (1 - sstep(0.72, 1, p));   // rises head first, hangs, sinks back
        W.y = lerp(W.fy, -4.4, up); W.pitch = 1.3 * up; W.roll = lerp(W.roll, 0, damp(3, dt));
        yawOff = 0.7 * Math.sin(p * TAU) * up;                    // turns slowly on the spot, looking around
        if (!blew && p > 0.38) { blew = true; blow(); K.witness(); }
      } else if (phase === 'breach') {
        direct = true; v = 1.6;
        if (pt < 1.6) {        // sound down and gather
          const u = pt / 1.6; W.y = lerp(W.y, -12, damp(3, dt)); W.pitch = lerp(W.pitch, 1.2 * u, damp(4, dt)); W.roll = lerp(W.roll, 0, damp(3, dt));
          if (!called) { called = true; K.sound.whaleCall(K.vol(W.x, W.z, 400)); }
        } else {
          const tau = pt - 1.6, vy0 = up0;
          if (!entrySplash) W.y = -12 + vy0 * tau - 4.9 * tau * tau;
          else { W.vy = (W.vy ?? -10) * Math.exp(-2.6 * dt) - 0.4 * dt; W.y = Math.max(W.y + W.vy * dt, -8.5); }   // the water stops it: it settles under its own foam
          W.pitch = clamp(1.25 - 0.42 * tau, -0.2, 1.3); W.roll = turn * Math.min(1.7, 0.55 * tau * tau);
          arch = 1.2 * sstep(0.7, 1.4, tau) * (1 - sstep(2.6, 3.2, tau));   // the back hollows as it hangs in the air
          if (!exitSplash && W.y > -4) { exitSplash = true; K.sound.splash(K.vol(W.x, W.z) * 0.6); K.witness(); }
          if (!entrySplash && tau > 2.2 && W.y < 0.6) {   // flat on its side: the sheets come from the body itself (animalwater.js), this is the haze and the white water it leaves
            entrySplash = true; W.vy = vy0 - 9.8 * tau; K.sound.splash(K.vol(W.x, W.z));
            const y = K.surf(W.x, W.z); K.water.mist(12, W.x, y + 0.6, W.z, 5, 3.4, 1.9, 2.4, 0.4);
            for (let q = 0; q < 26; q++) K.water.foamAt(W.x + fwdX * vrnd(-6, 6), W.z + fwdZ * vrnd(-6, 6), 3.6, 1.5, 9, 0.85, 0.7);
          }
        }
        if (pt > 5.6) { direct = false; ty = -4.8; }
      } else if (phase === 'slap') {   // it hangs head down with its flukes in the air and brings them down flat, again and again
        direct = true; v = 0.5; const in1 = sstep(0, 2.6, pt), out = 1 - sstep(dur - 2, dur, pt), c = (pt - 3) / 1.7, b = c > 0 && c < slaps ? c % 1 : -1;
        const beat = b < 0 ? 0 : b < 0.62 ? sstep(0, 0.62, b) : 1 - sstep(0.62, 0.8, b);   // up slowly, down hard
        const rootY = lerp(-0.7, 2.5, beat); W.pitch = lerp(W.pitch, -(0.3 + 0.22 * beat) * in1 * out, damp(9, dt)); arch = (0.5 - 1.3 * beat) * in1 * out;
        W.y = lerp(lerp(W.fy, rootY + TAIL * Math.sin(W.pitch), in1), -4.8, 1 - out); W.roll = lerp(W.roll, 0, damp(3, dt));
        if (b > 0.74 && slapped !== Math.floor(c)) { slapped = Math.floor(c); const e = -TAIL * 1.15, hx = W.x + fwdX * e, hz = W.z + fwdZ * e; K.water.slam(hx, hz, 1.5, 9); K.sound.splash(K.vol(hx, hz, 400) * 0.8); K.witness(); }
      } else if (phase === 'fluke') {
        direct = true; sounding(SW, pt, W.fy, TOP, TAIL); W.y = SW.y; W.pitch = SW.pitch; arch = SW.arch; W.roll = lerp(W.roll, 0, damp(2, dt));
        v = 2.4 * (1 - 0.6 * sstep(3.5, 6, pt));
        if (!blew && pt > 1.5) { blew = true; blow(); }
      }
      if (!direct) {
        W.y += (ty - W.y) * damp(phase === 'surface' ? 4 : 1.2, dt);
        W.pitch += (tp - W.pitch) * damp(2.5, dt); W.roll += (tr - W.roll) * damp(rollOver && pi === 1 ? 3.5 : 1.5, dt);
      }
      herd.archAdd[0] += (arch - herd.archAdd[0]) * damp(5, dt);
      W.x += fwdX * v * dt; W.z += fwdZ * v * dt;
      // a boat bearing down on it: it leans away from her line and keeps lower in the water till she is past; one lying quiet: it comes a little closer
      boatsAbout(K, W.x + ox, W.z + oz, 62, N); { const air = phase === 'breach' ? 0 : 1; duck += (N.fear * air - duck) * damp(0.6, dt); const g = 14 * N.fear - 7 * N.lure; ox += (N.ax * g - ox) * damp(0.22, dt) * air; oz += (N.az * g - oz) * damp(0.22, dt) * air; }
      // Keep off the seabed.
      const sp1 = Math.sin(W.pitch), cp1 = Math.cos(W.pitch), end = sp1 < 0 ? G.z[0] : G.z[6];   // the end of it that hangs lowest, nose or flukes
      const floor = Math.max(K.ground(W.x, W.z) + 3.5, K.ground(W.x + fwdX * cp1 * end, W.z + fwdZ * cp1 * end) - sp1 * end + 1.6); if (W.y < floor) W.y = floor;
      herd.stroke(0, dt, phase === 'breach' && pt > 1.6 && W.y > -1 ? 0.1 : phase === 'fluke' ? 1 - 0.85 * sstep(2.4, 3.6, pt) : phase === 'spyhop' ? 0.5 : phase === 'slap' ? 0.12 : 1);   // no beat in the air, and the flukes go up still
      if (phase !== 'spyhop') yawOff *= 1 - damp(4, dt);
      herd.set(0, W.x + ox, Math.max(W.y - 3.2 * duck, Math.min(W.y, floor)), W.z + oz, W.yaw + yawOff, W.pitch, W.roll, 1);
      // The calf: half size, off the mother's flank. It comes up a moment after her, takes its own small breath, and never breaches
      // or lifts its tail: it slips under where she went down.
      calf.lag.push(this.t, W.y); while (calf.lag.length > 4 && calf.lag[2] < this.t - 1.5) calf.lag.splice(0, 2);
      const mu = clamp((calf.lag[1] + 4.8) / (TOP + 4.8), 0, 1), ctop = backOut(G, 0.42, 0.22);
      const cy = phase === 'breach' ? -5 : phase === 'fluke' ? lerp(lerp(-4, ctop, sstep(0.8, 2.8, pt)), -16, sstep(3.4, 11, pt)) : phase === 'spyhop' || phase === 'slap' ? -3 : lerp(-4.2, ctop, mu);
      const oy = calf.y; calf.y += (cy - calf.y) * damp(2, dt); calf.vy += ((calf.y - oy) / Math.max(dt, 1e-3) - calf.vy) * damp(4, dt);
      const cx = W.x + ox - fwdX * 5 + fwdZ * 7, cz = W.z + oz - fwdZ * 5 - fwdX * 7;
      if (calf.y > ctop - 0.35) { if (!calf.blew) { calf.blew = true; herd.blow(1); } } else if (calf.y < -2) calf.blew = false;
      herd.stroke(1, dt, 1);
      herd.set(1, cx, Math.max(calf.y - 2 * duck, K.ground(cx, cz) + 2), cz, W.yaw + 0.05 * Math.sin(t * 0.4), clamp(Math.atan2(calf.vy, 2.4), -0.6, 0.5), 0, 0.42);
      herd.flush();
      if (pt >= dur) { pi++; pt = 0; blew = false; W.fy = W.y; if (pi >= plan.length) return false; }
      return true;
    },
    shift(dx, dz) { shiftXZ(dx, dz, W, calf); herd.shift(dx, dz); },
    dispose() { herd.dispose(); },
  };
}

/** A great whale at the surface, p 0..1 through one breath: how far it is up (0 at its travelling depth .. 1 with its back out). It comes
 *  up on a slant, its blowhole first, rolls its back over the top and slides under: quicker up than down. The body's curve and pitch
 *  follow from the path (swimpose.js). */
const whaleRise = (p) => sstep(0, 0.4, p) * (1 - sstep(0.52, 1, p));
/** Where the middle of a whale of shape G, drawn s times its size, lies with `out` metres of back in the air. */
const backOut = (G, s, out) => out - G.up[2] * s;
/** A whale sounding, t seconds in: it comes up for a last breath, bows its back high, and as its head goes down the tail comes up,
 *  streams, stands and slides under. from: its height at t = 0. Writes o.y, o.pitch and o.arch (extra body curve). */
function sounding(o, t, from, top, tail) {
  o.pitch = 0.16 * sstep(0, 1, t) * (1 - sstep(1.4, 2.5, t)) - 1.2 * sstep(2.3, 6.2, t);
  o.arch = -1.6 * sstep(1.6, 3.2, t) * (1 - sstep(4.6, 6.2, t)) + 0.9 * sstep(5.4, 6.6, t);   // the high bow of the back; then the stock straight and the fluke tips hanging
  const h = lerp(top - 0.5, 0.2 * tail, sstep(3, 5.6, t)) - 1.5 * Math.max(0, t - 6.1) ** 2;       // how high the root of the flukes stands
  o.y = lerp(lerp(from, top, sstep(0, 1.9, t)), h - tail * Math.sin(-Math.min(0, o.pitch)), sstep(2.5, 4.2, t));
}

// ---- dolphins: ride the bow wave, leap ahead of the boat; circle a still boat; then peel away ----
function makeDolphins(K, c, forced) {
  const sp = specOf('dolphin'); if (!sp) return null;
  if (!forced) for (let k = 0; k < 20; k++) { const a = k / 10 * TAU, r = k < 10 ? 20 : 45; if (K.ground(c.x + Math.sin(a) * r, c.z + Math.cos(a) * r) > -3) return null; }   // (none come in beside a quay or a beach)
  // no two meetings alike: how many come, how long they stay and what they are in the mood for. Playful ones leap often and high, some
  // spin; steady ones sit on the bow wave and hardly leave it; ones passing by take a look, a short ride, and lose interest.
  const N = 3 + Math.floor(rand() * 4), mq = rand(), M = mq < 0.45 ? { leap: [4, 12], high: [1.2, 2.1], spin: 0.4, side: 0.35, ride: [48, 72] } : mq < 0.75 ? { leap: [9, 18], high: [0.9, 1.5], spin: 0.15, side: 0.2, ride: [58, 85] } : { leap: [6, 13], high: [1.0, 1.7], spin: 0.25, side: 0.5, ride: [28, 42] };
  const herd = new Herd(K.scene, sp, N), B = K.boat, from = rnd(0, TAU), D = [];
  for (let i = 0; i < N; i++) {
    const side = i % 2 ? 1 : -1, a = from + rnd(-0.5, 0.5);   // (they come up together, from one side)
    D.push({ x: B.position.x + Math.sin(a) * 45, z: B.position.z + Math.cos(a) * 45, y: -3, yaw: 0, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0,
      ahead: 5.2 + (i >> 1) * 1.7 + rnd(-0.4, 0.4), lat: side * (0.9 + (i >> 1) * 0.8), depth: rnd(0.7, 1.4), leap: null, next: rnd(...M.leap), out: 0, turn: rnd(6, 20), sd: side, go: rnd(0, 5), way: from + Math.PI + rnd(-0.5, 0.5), ang: i / N * TAU, ph: rnd(0, TAU) });
  }
  // Open water is theirs: near a shore or a quay (water under 3 m within 45 m of the boat) they turn back to sea, by the deepest way out, and none ever swims into a hull.
  const deepWay = (x, z) => { let best = 0, g0 = 1e9; for (let k = 0; k < 12; k++) { const a = k / 12 * TAU, g = Math.max(K.ground(x + Math.sin(a) * 15, z + Math.cos(a) * 15), K.ground(x + Math.sin(a) * 35, z + Math.cos(a) * 35), K.ground(x + Math.sin(a) * 60, z + Math.cos(a) * 60)); if (g < g0 - 0.5) { g0 = g; best = a; } } return best; };
  const shoreBy = (r, top) => { for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; if (K.ground(B.position.x + Math.sin(a) * r, B.position.z + Math.cos(a) * r) > top) return true; } return false; };
  const inHull = (x, z, m) => { const H = B.hullShape, a = (H ? H.a : 3.55) + m, b = (H ? H.b : 1.25) + m, c = H ? H.c : 0.1, s = Math.sin(B.heading), k = Math.cos(B.heading), u = (x - B.position.x) * s + (z - B.position.z) * k - c, v = (x - B.position.x) * k - (z - B.position.z) * s, w = b * Math.sqrt(Math.max(0, 1 - (u / a) ** 2)); return Math.abs(u) < a && Math.abs(v) < w ? { out: (w - Math.abs(v)) * (v < 0 ? -1 : 1), s, k } : null; };
  let shoreT = 0, shore = shoreBy(20, -3) || shoreBy(45, -3); if (shore) { const w = deepWay(B.position.x, B.position.z); for (const d of D) { const a = w + rnd(-0.4, 0.4); d.x = B.position.x + Math.sin(a) * 45; d.z = B.position.z + Math.cos(a) * 45; d.way = w; } }
  const RIDE = rnd(...M.ride); let bored = 0;   // (bored: seconds the boat has lain still: they lose interest in one that does nothing)
  let whistleT = 2;
  return {
    species: ['dolphin'],
    update(dt, t) {
      const E = this, h = B.heading, bfx = Math.sin(h), bfz = Math.cos(h), bs = Math.abs(B.speed || 0), still = bs < 1.2, Dv = K.player.position, inW = still && (K.player.mode === 'swim' || K.player.mode === 'dive') && Math.hypot(Dv.x - B.position.x, Dv.z - B.position.z) < 45; bored = still ? bored + (inW ? 0.35 : 1) * dt : Math.max(0, bored - dt); if ((shoreT -= dt) <= 0) { shoreT = 0.5; shore = shore || shoreBy(20, -3) || shoreBy(45, -3); if (shore && !E.sea) { E.sea = true; for (const d of D) { d.way = deepWay(d.x, d.z); d.go = Math.min(d.go, 1.2); } } } const leaving = E.t > RIDE || bored > 26 || shore; if (leaving && E.left === undefined) E.left = E.t;
      if ((whistleT -= dt) <= 0) { whistleT = vrnd(2.5, 6); if (!leaving) K.sound.whistle(K.vol(B.position.x, B.position.z, 80)); }
      let anyNear = false;
      for (let i = 0; i < N; i++) {
        const d = D[i], gone = leaving && E.t - E.left > d.go, off = d.out > 0;   // (they go one after another, not at a word)
        if (d.breath === undefined) { d.breath = rnd(2, 9); d.puffed = true; }
        d.breath -= dt;
        // where it wants to be
        let tx, tz, ty;
        if (gone) { const w = d.way + 0.25 * Math.sin(t * 0.4 + d.ph); tx = d.x + Math.sin(w) * 30; tz = d.z + Math.cos(w) * 30; ty = E.t - E.left < d.go + 9 ? -0.9 : -6;   // away together, porpoising low and fast, then down
          const rx = (d.x - B.position.x) * bfz - (d.z - B.position.z) * bfx, rz = (d.x - B.position.x) * bfx + (d.z - B.position.z) * bfz, hb = (B.hullBow ?? 3.5) + 3; if (Math.abs(rx) < 4 + hb * 0.15 && Math.abs(rz) < hb + 2) { const sd = rx >= 0 ? 1 : -1; tx = d.x + bfz * sd * 12 + bfx * 6; tz = d.z - bfx * sd * 12 + bfz * 6; } }   // (never across her)
        else if (inW && i % 3 !== 2) {   // someone in the water by a boat at rest is worth a look: most of them come round the diver, each on its own ring, in close and out again, at the diver's own depth
          d.ang += dt * (0.5 + 0.08 * i) * d.sd; const r = 4.6 + (i >> 1) * 1.1 + 1.6 * Math.sin(t * 0.31 + d.ph); tx = Dv.x + Math.sin(d.ang) * r; tz = Dv.z + Math.cos(d.ang) * r; ty = clamp(Dv.y + 0.4 + 1.3 * Math.sin(t * 0.43 + d.ph), -14, -0.8); }
        else if (still) { d.ang += dt * 0.35; const r = 7 + (i % 3) * 1.5 + Math.max(0, (B.hullBow ?? 3.5) - 3.5) * 1.3; tx = B.position.x + Math.sin(d.ang) * r; tz = B.position.z + Math.cos(d.ang) * r; ty = -d.depth - 0.4; }
        else { const ah = d.ahead + Math.max(0, (B.hullBow ?? 3.5) - 3.5) * 1.1 + ((B.hullBow ?? 3.5) > 3.6 ? 1.3 : 0);   // a longer hull (shipyard.js hullBow): ride beyond her stem, not inside it
          // now and then one peels off the bow, runs out abeam where the helm can see it, leaps there, and comes back to the wave
          if ((d.turn -= dt) <= 0) { d.turn = rnd(9, 24); if (!off && rand() < M.side + 0.3) { d.out = rnd(5, 9); d.sd = d.lat < 0 ? -1 : 1; d.next = Math.min(d.next, 1.8); } }
          if (off) d.out -= dt;
          const wide1 = off ? d.sd * (11 + 5 * Math.sin(d.ph)) : 0; tx = B.position.x + bfx * (ah + (off ? 5 : 0)) + bfz * (d.lat + wide1); tz = B.position.z + bfz * (ah + (off ? 5 : 0)) - bfx * (d.lat + wide1);
          // not yet abreast of her stem: swim up her side, never through her (the hull is in the way of a straight line to the bow)
          const rz = (d.x - B.position.x) * bfx + (d.z - B.position.z) * bfz, rx = (d.x - B.position.x) * bfz - (d.z - B.position.z) * bfx, hb = (B.hullBow ?? 3.5) + 0.5, wide = 3 + Math.max(0, hb - 4) * 0.12;
          if (rz < ah - 1 && Math.abs(rx) < wide + 3 && rz > -hb - 10) { const sd = rx >= 0 ? 1 : -1; tx = B.position.x + bfx * (rz + 7) + bfz * sd * (wide + 2.5); tz = B.position.z + bfz * (rz + 7) - bfx * sd * (wide + 2.5); } ty = -d.depth + 0.25 * Math.sin(t * 1.3 + d.ph); }
        if (!d.leap && !gone && d.breath < 0.9) ty = -0.3;   // comes up to breathe (most of her stays in the water: only the back and the fin roll through, below)
        if (d.leap) {
          const L = d.leap; L.t += dt;
          d.vy -= 9.8 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
          if (!L.out && d.y > 0) L.out = true;   // (the water it throws up and the hole it goes in by: animalwater.js, from its body)
          if (L.out && !L.in && d.y < 0 && d.vy < 0) { L.in = true; K.sound.splash(K.vol(d.x, d.z, 90) * clamp((0.05 - 0.04 * d.vy) * (L.spin ? 1.9 : 1), 0.12, 0.6)); }   // the harder and the flatter, the louder
          if (L.out && d.y < -0.8) d.leap = null;
          const sp2 = Math.hypot(d.vx, d.vz);
          d.pitch = Math.atan2(d.vy, sp2) * (L.spin && d.vy < 0 ? 0.3 : 1); d.yaw = Math.atan2(d.vx, d.vz);
        } else {
          const ex = tx - d.x, ez = tz - d.z, ey = ty - d.y, dist = Math.hypot(ex, ez);
          const want = (still ? 2.6 : bs) + clamp(dist * 0.9, 0, 6) + (gone ? 3.5 : 0);
          const ux = dist > 0.01 ? ex / dist : bfx, uz = dist > 0.01 ? ez / dist : bfz;
          // ride: match the boat's velocity and close the gap
          const gx = still || gone ? ux * want : bfx * bs + ex * 1.2, gz = still || gone ? uz * want : bfz * bs + ez * 1.2;
          const k = damp(2.2, dt); d.vx += (gx - d.vx) * k; d.vz += (gz - d.vz) * k; d.vy += (clamp(ey * 1.5, -2, 2) - d.vy) * damp(3, dt);
          d.x += d.vx * dt; d.z += d.vz * dt; d.y += d.vy * dt;
          const hs = Math.hypot(d.vx, d.vz);
          if (hs > 0.3) d.yaw = turnTo(d.yaw, Math.atan2(d.vx, d.vz), dt * 3);
          d.pitch = lerp(d.pitch, Math.atan2(d.vy, Math.max(1, hs)), damp(4, dt));
          // a leap now and then, from close to the surface
          d.next -= dt;
          if (d.next <= 0 && (gone ? ty > -2 : dist < (off ? 9 : 4)) && d.y > -2.2 && [0.4, 0.8, 1.2].every((q) => { const s = (Math.max(hs, 4) + 1.5) * q, x = d.x + Math.sin(d.yaw) * s, z = d.z + Math.cos(d.yaw) * s; return K.ground(x, z) < -2.5 && !inHull(x - bfx * bs * q, z - bfz * bs * q, 1); })) {   // (never over a hull or on to a shoal)
            d.next = gone ? rnd(1.6, 3.2) : rnd(...M.leap); const s = Math.max(hs, 4) + 1.5;
            d.leap = { t: 0, out: false, spin: ((q) => (gone ? 0 : q < M.spin / 2 ? 1 : q < M.spin ? -1 : 0))(rand()) }; d.vy = Math.sqrt(2 * 9.8 * ((gone ? rnd(0.35, 0.7) : rnd(...M.high)) - d.y)); d.vx = Math.sin(d.yaw) * s; d.vz = Math.cos(d.yaw) * s;
            if (!E.witnessed) K.witness();
            if (!gone && rand() < 0.35) { const m = D[(i + 2) % N]; if (m !== d && !m.leap && m.y > -2) m.next = Math.min(m.next, rnd(0.12, 0.4)); }   // often a second one goes up with it
          }
        }
        if (!d.leap) { const q = inHull(d.x, d.z, 0.7); if (q) { const o = clamp(q.out, -4 * dt, 4 * dt); d.x += q.k * o; d.z -= q.s * o; } }   // (out at her side, never through her)
        const floor = K.ground(d.x, d.z) + 1; if (!d.leap && d.y < floor) d.y = floor;
        if (!d.leap && d.breath <= 0 && d.y > -0.6) {   // the blow, then a few more seconds under water
          d.breath = rnd(5, 12); herd.blow(i);
          K.sound.blow(K.vol(d.x, d.z, 60) * 0.25);
        } else if (d.leap) d.breath = Math.max(d.breath, 3);
        if (d.leap && d.leap.spin && d.leap.out) d.roll = d.leap.spin * (d.leap.t - 0.1) * 8;   // a spinning leap: a full turn or two about its own axis
        else d.roll = lerp(d.roll - Math.round(d.roll / TAU) * TAU * (d.leap ? 0 : 1), d.leap ? 0.4 * Math.sin(d.leap.t * 3) : 0.15 * Math.sin(t * 0.8 + d.ph) + (still ? 0.7 : 1.1) * (d.lat > 0 ? -1 : 1) * sstep(0.8, 0.97, Math.sin(t * 0.31 + d.ph * 5)), damp(3, dt));   // now and then it rolls over on its side to look up at the boat
        herd.stroke(i, dt, d.leap && d.y > 0 ? 0.1 : d.leap || gone || still || Math.hypot(tx - d.x, tz - d.z) > 3 ? 1 : 0.35 + 0.25 * Math.sin(t * 0.7 + d.ph * 3));   // on the bow wave it is carried: a lazy beat now and then
        // the roll of a breath, drawn over the script's level swim: head up, the back humped and rolling through behind it, head down
        if (d.leap) d.rl = 0; else if (!(d.rl > 0) && d.breath < 0.55 && d.breath > 0 && d.y > -0.75) d.rl = 1e-6;
        if (d.rl > 0) d.rl = (d.rl += dt / 1.45) >= 1 ? 0 : d.rl;
        const rq = d.rl > 0 ? d.rl : 0, rs = Math.sin(Math.PI * rq);
        herd.archAdd[i] = (d.leap ? 0 : -0.9 * rs * rs);
        herd.set(i, d.x, d.y + 0.2 * rs, d.z, d.yaw, d.pitch + (rq ? 0.3 * Math.cos(Math.PI * rq) * Math.min(1, 6 * rs) : 0), rq ? d.roll * (1 - rs) : d.roll, 1);
        if (Math.hypot(d.x - B.position.x, d.z - B.position.z) < 120 && (!gone || d.y > -5.5)) anyNear = true;
      }
      if (!E.witnessed && E.t > 6) K.witness();
      herd.flush();
      return !(leaving && (!anyNear || E.t > E.left + 22));
    },
    shift(dx, dz) { shiftXZ(dx, dz, ...D); herd.shift(dx, dz); },
    dispose() { herd.dispose(); },
  };
}

// ---- mantas: three rays looping slowly through a plankton cloud at dusk ----
function makeMantas(K, c, forced) {
  const sp = specOf('manta'); if (!sp) return null;
  const F = c, inW = c.inWater;
  // Feeding spot: ahead of the view, 14 m off for a diver, 18 m off the boat.
  const d0 = (inW ? 13 : 16) + (inW ? 0 : Math.max(0, (K.boat?.hullBow ?? 3.5) - 3.5) * 1.4);   // off a longer hull (shipyard.js hullBow): beyond her stem, not over her deck
  let cx = F.x + c.fx * d0, cz = F.z + c.fz * d0;
  if (K.ground(cx, cz) > -6 && !forced) { cx = F.x; cz = F.z; if (K.ground(cx, cz) > -6) return null; }
  const g = K.ground(cx, cz), cy = clamp(Math.min(-3.6, (inW ? c.py : -3.6)), g + 3.2, -3.2);
  const N = 3, herd = new Herd(K.scene, sp, N, { beat: true }), M = [];
  for (let i = 0; i < N; i++) M.push({ th: i * 2.1, w: rnd(0.42, 0.55), R: rnd(2.0, 2.6), psi: rnd(0, TAU), dpsi: rnd(-0.08, 0.08), ox: rnd(-4, 4), oz: rnd(-4, 4), oy: rnd(-0.6, 0.6),
    ex: 0, ez: 0, s: rnd(0.9, 1.15), x: 0, y: 0, z: 0, yaw: 0, pitch: 0 });
  // Plankton: a cloud of pale specks that drifts and slowly turns.
  const n = 420, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = rand() * TAU, r = 7 * Math.cbrt(rand()); pos[i * 3] = Math.sin(a) * r; pos[i * 3 + 1] = rnd(-2.6, 2.6); pos[i * 3 + 2] = Math.cos(a) * r; }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pm = new THREE.PointsMaterial({ color: 0xdff7c8, size: 0.07, transparent: true, opacity: 0.75, depthWrite: false });
  const pts = new THREE.Points(pg, pm); pts.position.set(cx, cy, cz); pts.name = 'encounter-plankton'; K.scene.add(pts);
  const FEED = 95;
  return {
    species: ['manta'],
    update(dt, t) {
      const E = this, leave = E.t > FEED;
      pts.rotation.y += dt * 0.03; pm.opacity = 0.75 * (1 - sstep(FEED, FEED + 12, E.t));
      let away = 0;
      for (let i = 0; i < N; i++) {
        const m = M[i];
        if (!leave) {
          m.th += m.w * dt; m.psi += m.dpsi * dt;
          const px = Math.sin(m.psi), pz = Math.cos(m.psi), ox = m.ox + Math.sin(t * 0.07 + i) * 2.5, oz = m.oz + Math.cos(t * 0.06 + i * 2) * 2.5;
          m.x = cx + ox + px * m.R * Math.sin(m.th); m.z = cz + oz + pz * m.R * Math.sin(m.th); m.y = cy + m.oy - m.R * Math.cos(m.th);
          m.yaw = m.psi; m.pitch = m.th;   // a full somersault: the nose follows the loop
          m.ex = px; m.ez = pz;
        } else {
          // finish the loop the right way up, then glide off
          m.pitch = lerp(wrapA(m.pitch), 0, damp(1.2, dt)); m.x += m.ex * 1.6 * dt; m.z += m.ez * 1.6 * dt; m.y -= 0.25 * dt;
          if (Math.hypot(m.x - cx, m.z - cz) > 40) away++;
        }
        m.y = Math.max(m.y, K.ground(m.x, m.z) + 1.2); m.y = Math.min(m.y, -0.9);
        herd.stroke(i, dt, 0.9);
        herd.set(i, m.x, m.y, m.z, m.yaw, m.pitch, 0, m.s);
      }
      if (!E.witnessed && Math.hypot(cx - K.focus.x, cz - K.focus.z) < 40) K.witness();
      herd.flush();
      return !(leave && (away === N || E.t > FEED + 30));
    },
    shift(dx, dz) { cx -= dx; cz -= dz; shiftXZ(dx, dz, ...M); shiftObjects(dx, dz, pts); herd.shift(dx, dz); },
    dispose() { herd.dispose(); K.scene.remove(pts); pg.dispose(); pm.dispose(); },
  };
}

// ---- a green turtle nesting: crawls up a beach at night, digs, lays, covers, crawls back ----
/** A beach near (x, z): a waterline point S, the uphill direction and a nest point N on dry sand, with a gentle slope. */
function findBeach(K, x, z) {
  let best = null, bs = Infinity;
  const busy = [K.world.fire, K.world.hut].filter((q) => q && Number.isFinite(q.x) && Number.isFinite(q.z));
  const D = K.world.dock, dock = D && Number.isFinite(D.x) ? { x: D.x, z0: D.zroot ?? D.z ?? 0, z1: D.zend ?? (D.zroot ?? D.z ?? 0) - 30 } : null;
  for (let r = 6; r <= 60; r += 4) {
    for (let k = 0; k < 28; k++) {
      const a = k / 28 * TAU + r * 0.1, sx = x + Math.sin(a) * r, sz = z + Math.cos(a) * r, g = K.ground(sx, sz);
      if (g < TIDE.y - 0.25 || g > TIDE.y + 0.15) continue;
      if (dock && Math.abs(sx - dock.x) < 22 && sz < dock.z0 + 18 && sz > dock.z1 - 18) continue;   // not by the dock
      const gx = K.ground(sx + 1, sz) - K.ground(sx - 1, sz), gz = K.ground(sx, sz + 1) - K.ground(sx, sz - 1), gl = Math.hypot(gx, gz);
      if (gl < 0.02 || gl > 0.9) continue;
      const ux = gx / gl, uz = gz / gl;
      // walk inland until dry sand (about 1 m up), max 14 m (more at low water); reject steep or blocked paths
      let ok = true, nx = sx, nz = sz, prev = g, len = 0;
      for (let s = 1; s <= 14 + Math.max(0, -16 * TIDE.y); s++) {
        const px = sx + ux * s, pz = sz + uz * s, h = K.ground(px, pz);
        if (h - prev > 0.45 || h < prev - 0.3) { ok = false; break; }
        prev = h; nx = px; nz = pz; len = s;
        if (h > Math.max(0.9, TIDE.y + 0.6) && s >= 6) break;
      }
      if (!ok || prev < Math.max(0.5, TIDE.y + 0.3) || len < 6) continue;
      if (busy.some((q) => Math.hypot(q.x - nx, q.z - nz) < 14)) continue;   // not by the campfire or the hut
      const wx = sx - ux * 7, wz = sz - uz * 7; if (K.ground(wx, wz) > TIDE.y - 0.45) continue;
      if (K.world.obstaclesNear) { const obs = K.world.obstaclesNear((sx + nx) / 2, (sz + nz) / 2, 6); if (obs && obs.length > 2) continue; }
      const score = Math.abs(Math.hypot(sx - x, sz - z) - 16) + len * 0.2;
      if (score < bs) { bs = score; best = { sx, sz, ux, uz, nx, nz, wx, wz }; }
    }
    if (best && r > 24) break;
  }
  return best;
}
function makeNesting(K, c, forced) {
  const sp = specOf('turtle'); if (!sp) return null;
  let B = findBeach(K, c.px, c.pz);
  if (!B && forced) {   // try the home island's beaches, nearest side first
    const a = Math.atan2(c.px, c.pz);
    for (let k = 0; k < 8 && !B; k++) { const aa = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.6; B = findBeach(K, Math.sin(aa) * 120, Math.cos(aa) * 120); }
  }
  if (!B) return null;
  const herd = new Herd(K.scene, sp, 1), fx = K.getFx();
  // Tracks: pairs of flipper scuffs left in the sand.
  const TN = 160, tg = new THREE.CircleGeometry(0.11, 7).rotateX(-Math.PI / 2);
  const tmat = makeToonMaterial({ color: '#a98d5f', key: 'encounter-track' });
  const tracks = new THREE.InstancedMesh(tg, tmat, TN); tracks.count = 0; tracks.name = 'encounter-tracks'; tracks.frustumCulled = false; tracks.receiveShadow = true;
  K.scene.add(tracks);
  const tm = tracks.instanceMatrix.array;
  let lastMark = 0, marks = 0, odo = 0;
  const T = { x: B.wx, z: B.wz, y: -0.4, yaw: Math.atan2(B.ux, B.uz), pitch: 0, roll: 0 };
  const halfH = 0.09 * sp.length / 1.05;
  let phase = 'swim', pt = 0, said = false;
  const S = (x, z) => K.ground(x, z);
  /** A scuff in the sand: side -1 / 1 beside the body (flipper marks, stretched along the track), 0 the nest pit. */
  function mark(side, size = 1) {
    if (marks >= TN) return;
    const fx2 = Math.sin(T.yaw), fz2 = Math.cos(T.yaw), px = T.x + fz2 * side * 0.4 - fx2 * 0.1, pz = T.z - fx2 * side * 0.4 + fz2 * 0.1, o = marks * 16;
    writeTRS(tm, o, px, S(px, pz) + 0.012 + marks * 0.0001, pz, T.yaw + side * 0.35, 0, 0, size);
    if (side) for (let k = 0; k < 3; k++) { tm[o + 8 + k] *= 2.2; tm[o + 4 + k] *= 0.2; }   // stretch along z, flatten y
    else for (let k = 0; k < 3; k++) tm[o + 4 + k] *= 0.1;
    marks++; tracks.count = marks; tracks.instanceMatrix.needsUpdate = true;
  }
  return {
    species: ['turtle'],
    update(dt, t) {
      const E = this; pt += dt;
      const P = K.player.position, pd = Math.hypot(P.x - T.x, P.z - T.z);
      let v = 0, rate = 0.7, targetYaw = T.yaw;
      if (phase === 'swim') {              // in from the sea along the bottom, to the waterline
        const ex = B.sx - T.x, ez = B.sz - T.z, d = Math.hypot(ex, ez); targetYaw = Math.atan2(ex, ez); v = 0.55; rate = 1;
        T.y = Math.max(S(T.x, T.z) - TIDE.y + halfH + 0.05, Math.min(-0.3, T.y));
        if (d < 0.6) { phase = 'up'; pt = 0; }
      } else if (phase === 'up' || phase === 'down') {
        const tx = phase === 'up' ? B.nx : B.wx, tz = phase === 'up' ? B.nz : B.wz, ex = tx - T.x, ez = tz - T.z, d = Math.hypot(ex, ez);
        targetYaw = Math.atan2(ex, ez);
        if (Math.abs(wrapA(targetYaw - T.yaw)) > 0.4) { v = 0.04; rate = 0.55; }      // turning on the spot
        else { const st = Math.max(0, Math.sin(herd.ph[0] * sp.swim.flap[3])); v = (phase === 'up' ? 0.32 : 0.4) * (0.25 + 1.2 * st); rate = 0.55; }
        if (!said && phase === 'up' && pd < 45) { said = true; K.witness(); }
        if (phase === 'up' && pd < 2.2 && pt > 3) { phase = 'down'; pt = 0; K.player.say('You came too close. She turned back to the sea.', K.t); }
        if (phase === 'up' && d < 0.4) { phase = 'dig'; pt = 0; mark(0, 5.5); }
        if (phase === 'down' && d < 0.8) { phase = 'gone'; pt = 0; }
        odo += v * dt; if (odo - lastMark > 0.26 && S(T.x, T.z) > TIDE.y - 0.2) { lastMark = odo; mark(marks % 2 ? 1 : -1); }
      } else if (phase === 'dig' || phase === 'cover') {
        rate = phase === 'dig' ? 1.2 : 0.9;
        if (Math.random() < dt * 9) {
          const bx = T.x - Math.sin(T.yaw) * 0.55, bz = T.z - Math.cos(T.yaw) * 0.55, s = phase === 'dig' ? -1 : 1;
          fx.parts.spawn(bx + vrnd(-0.3, 0.3), S(bx, bz) + 0.1, bz + vrnd(-0.3, 0.3), Math.sin(T.yaw) * s * vrnd(0.2, 0.8) + vrnd(-0.6, 0.6), vrnd(1.4, 2.6), Math.cos(T.yaw) * s * vrnd(0.2, 0.8) + vrnd(-0.6, 0.6), vrnd(0.07, 0.12), vrnd(0.6, 1), SAND, 9.8, 0.5);
        }
        if (pt > (phase === 'dig' ? 18 : 10)) { phase = phase === 'dig' ? 'lay' : 'down'; pt = 0; }
      } else if (phase === 'lay') {
        rate = 0.05;
        if (pt > 9) { phase = 'cover'; pt = 0; }
      } else if (phase === 'gone') {     // back into the sea, down and away
        targetYaw = Math.atan2(B.wx - B.sx, B.wz - B.sz); v = 0.7; rate = 1; T.y -= dt * 0.35;
        if (pt > 9) return false;
      }
      T.yaw = turnTo(T.yaw, targetYaw, dt * 0.45);
      T.x += Math.sin(T.yaw) * v * dt; T.z += Math.cos(T.yaw) * v * dt;
      if (phase !== 'swim' && phase !== 'gone') {
        const g = S(T.x, T.z), f1 = S(T.x + Math.sin(T.yaw) * 0.5, T.z + Math.cos(T.yaw) * 0.5), b1 = S(T.x - Math.sin(T.yaw) * 0.5, T.z - Math.cos(T.yaw) * 0.5);
        const heave = (phase === 'up' || phase === 'down') ? 0.03 * Math.max(0, Math.sin(herd.ph[0] * sp.swim.flap[3])) : 0;
        const sink = phase === 'lay' || phase === 'cover' || phase === 'dig' ? -0.05 * Math.min(1, pt / 4) : 0;
        herd.dry[0] = g > TIDE.y ? 1 : 0; T.y = (herd.dry[0] ? g : Math.max(g - TIDE.y, -0.2)) + halfH + heave + sink;   // (afloat: over the sea, whose level Herd.set adds)
        T.pitch = lerp(T.pitch, Math.atan2(f1 - b1, 1), damp(4, dt));
        T.roll = (phase === 'up' || phase === 'down') ? 0.05 * Math.sin(herd.ph[0] * 0.5) : 0;
      }
      herd.stroke(0, dt, rate); herd.set(0, T.x, T.y, T.z, T.yaw, T.pitch, T.roll, 1); herd.flush();
      if (E.t > 400) return false;
      return true;
    },
    dispose() { herd.dispose(); K.scene.remove(tracks); tg.dispose(); tmat.dispose(); tracks.dispose?.(); },
    beach: B,
    get phase() { return phase; },
  };
}

// ---- whale shark: glides slowly across the diver's view, pilot fish under its chin ----
function makeWhaleShark(K, c, forced) {
  const sp = specOf('whaleshark'), small = specOf('sardine'); if (!sp) return null;
  const P = K.player.position, fx0 = c.fx, fz0 = c.fz, rx = fz0, rz = -fx0;   // right of the view
  const side = rand() < 0.5 ? 1 : -1, dirx = rx * side, dirz = rz * side;
  const px = c.px + fx0 * 8, pz = c.pz + fz0 * 8;
  const S = { x: px - dirx * 42, z: pz - dirz * 42, y: 0, yaw: Math.atan2(dirx, dirz), pitch: 0 };
  const wantY = (x, z) => clamp(Math.min(c.py - 1.2, -3), K.ground(x, z) + 3.5, -2.5);   // at the diver's depth when it began
  S.y = wantY(S.x, S.z);
  if (K.ground(px, pz) > -6 && !forced) return null;
  const herd = new Herd(K.scene, sp, 1, { beat: true }), NP = small ? 9 : 0, pilots = small ? new Herd(K.scene, small, NP) : null;
  const off = []; for (let i = 0; i < NP; i++) off.push({ a: rnd(-0.6, 0.6), b: rnd(-1.1, -0.6), f: rnd(0.15, 0.4), ph: rnd(0, TAU) });
  const v = 1.35, L = sp.length, SY = { near: 0, sd: 1 };
  return {
    species: ['whaleshark'],
    update(dt, t) {
      const E = this;
      S.yaw += 0.04 * Math.sin(t * 0.13) * dt;
      S.x += Math.sin(S.yaw) * v * dt; S.z += Math.cos(S.yaw) * v * dt;
      const ty = wantY(S.x, S.z); S.y += (ty - S.y) * damp(0.4, dt); S.pitch = lerp(S.pitch, clamp((ty - S.y) * 0.08, -0.15, 0.15), damp(1, dt));
      // a swimmer close alongside: it leans its back to them, bears off and sinks a little, then comes level again
      { const rx = (P.x - S.x) * Math.cos(S.yaw) - (P.z - S.z) * Math.sin(S.yaw), d = Math.hypot(P.x - S.x, P.y - S.y, P.z - S.z), w = 1 - sstep(4, 8.5, d); if (SY.near < 0.05) SY.sd = rx >= 0 ? 1 : -1; SY.near += (w - SY.near) * damp(0.7, dt); S.yaw -= SY.sd * SY.near * 0.06 * dt; }
      herd.stroke(0, dt, 1 + 0.5 * SY.near); herd.set(0, S.x, Math.max(S.y - 0.9 * SY.near, Math.min(S.y, K.ground(S.x, S.z) + 2)), S.z, S.yaw, S.pitch - 0.08 * SY.near, SY.sd * 0.32 * SY.near, 1); herd.flush();
      if (pilots) {
        const fx2 = Math.sin(S.yaw), fz2 = Math.cos(S.yaw);
        for (let i = 0; i < NP; i++) {
          const o = off[i], al = L * (0.42 - o.f) + 0.2 * Math.sin(t * 0.9 + o.ph);
          const x = S.x + fx2 * al + fz2 * o.a, z = S.z + fz2 * al - fx2 * o.a, y = S.y + o.b + 0.1 * Math.sin(t * 1.3 + o.ph);
          pilots.stroke(i, dt, 1.4); pilots.set(i, x, y, z, S.yaw + 0.15 * Math.sin(t * 1.7 + o.ph), 0, 0, 1.9);
        }
        pilots.flush();
      }
      if (!E.witnessed && Math.hypot(S.x - P.x, S.z - P.z) < 26) K.witness();
      return E.t < 84 / v;
    },
    shift(dx, dz) { shiftXZ(dx, dz, S); herd.shift(dx, dz); pilots?.shift(dx, dz); },
    dispose() { herd.dispose(); pilots?.dispose(); },
  };
}

// ---- seals and sea lions on land: what each does with its time there, and how it is set down on the rock (the pose itself: sealrig.js) ----
const restHash = (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
const REST = [['look', 0.3], ['doze', 0.27], ['scratch', 0.15], ['yawn', 0.1], ['shuffle', 0.18]];
/** One animal's rest: up (chest and head raised), yaw (head turned), nod, act (+ yawn, - scratch), gait and its phase; what it is at, and until when. */
const newRest = (ph) => ({ ph, n: 0, what: 'doze', side: restHash(ph, 2) < 0.5 ? -1 : 1, tm: 2 + 6 * restHash(ph, 0), T: 8, up: 0.2, yaw: 0, nod: 0, act: 0, roll: 0, gp: ph, gait: 0, k: 0, look: 0, lookT: 0, wary: 0 });
/** A step of it. ears: a sea lion. watch: the bearing of someone close, relative to its body, or null. go: m/s it is moving over the rock. */
function restStep(r, ears, L, dt, watch, go) {
  r.wary = watch != null ? Math.min(1, r.wary + dt * 2) : Math.max(0, r.wary - dt * 0.4);
  if (go <= 0 && (r.tm -= dt) <= 0) {
    r.n++; let q = restHash(r.ph, r.n), k = 0; while (k < REST.length - 1 && q > REST[k][1]) q -= REST[k++][1];
    r.what = REST[k][0]; const h = restHash(r.ph + 3, r.n); r.T = r.tm = { look: 5 + 7 * h, doze: 9 + 16 * h, scratch: 3 + 3 * h, yawn: 2.6, shuffle: 1.6 + 1.8 * h }[r.what]; r.side = h < 0.5 ? -1 : 1;
  }
  const u = 1 - r.tm / r.T, env = sstep(0, 0.2, u) * (1 - sstep(0.8, 1, u));
  let up = 0.12, yaw = 0.25 * r.side || 0, nod = -0.06, act = 0, roll = 0, gait = 0; r.step = 0; r.turn = 0;
  if (go > 0) { up = ears ? 0.8 : 0.35; yaw = ears ? 0.18 * Math.sin(r.gp) : 0; nod = 0.05; gait = 1; }
  else if (watch != null || r.wary > 0.5 && r.what !== 'shuffle') { up = 1; yaw = clamp(watch ?? r.yaw, -1.35, 1.35); nod = 0.04; }
  else if (r.what === 'look') { up = ears ? 0.92 : 0.8; if ((r.lookT -= dt) <= 0) { r.k++; r.lookT = 0.9 + 1.8 * restHash(r.ph + 5, r.k); r.look = 2.3 * (restHash(r.ph + 7, r.k) - 0.5); } yaw = r.look; nod = 0.12 * Math.sin(r.k * 2.3); }
  else if (r.what === 'scratch') { up = ears ? 0.5 : 0.3; act = -env; yaw = (ears ? 1.25 : 0.5) * env; nod = ears ? -0.25 * env : 0; roll = (ears ? 0.1 : 0.55) * env; }
  else if (r.what === 'yawn') { up = 0.75; act = Math.sin(Math.PI * clamp((u - 0.15) / 0.7, 0, 1)); nod = 0.35 * act; yaw = 0.2; }
  else if (r.what === 'shuffle') { up = ears ? 0.65 : 0.4; gait = env; r.step = 0.3 * env; r.turn = 0.35 * r.side * env; yaw = 0.5 * r.side * env; }
  else roll = ears ? 0 : 0.22 * r.side;
  const v = go > 0 ? go : r.step; r.gp = (r.gp + dt * (v > 0 ? Math.max(3, v * Math.PI / ((ears ? 0.15 : 0.1) * L)) * (ears ? 1 : 0.55) : act < 0 ? 5 : 0)) % 6283.185;
  const k = damp(gait || act ? 7 : 3.2, dt), ky = damp(5, dt); r.up += (up - r.up) * k; r.yaw += (yaw - r.yaw) * ky; r.nod += (nod - r.nod) * k; r.act += (act - r.act) * damp(9, dt); r.gait += (gait - r.gait) * damp(6, dt); r.roll += (roll - r.roll) * damp(2.5, dt);
  r.push = ears ? 1 : 0.35 + 1.5 * Math.max(0, Math.sin(r.gp));   // (a seal goes by heaves: forward only while its flippers pull)
}
/** Animal i of Herd h set down on the rock at s (or let go of it, afloat). Sets s.y, s.pitch and s.roll. */
function restOn(K, h, i, s, dt, r, z = 1) {
  const L = h.sp.length * z, e = 0.28 * L, fx = Math.sin(s.yaw) * e, fz = Math.cos(s.yaw) * e, a = K.ground(s.x + fx, s.z + fz), b = K.ground(s.x - fx, s.z - fz);
  const wet = Math.max(K.ground(s.x, s.z), (a + b) / 2), afloat = wet - TIDE.y < -0.3, G = (h.sealG ??= sealGround(h.sp, bodyFrame(h.sp))) * z; h.dry[i] = afloat ? 0 : 1; h.archAdd[i] = 0;
  s.pitch = afloat ? -0.1 : clamp(Math.atan2(a - b, 2 * e), -0.6, 0.6); s.roll = afloat ? 0 : r.roll; s.y = wet + G * (1 + 0.25 * Math.abs(r.roll)) - 0.012 * z; if (afloat) s.y = Math.max(s.y - TIDE.y, -0.35);   // (afloat its height is over the sea, which Herd.set adds)
  landPose(h, i, dt, afloat ? 0 : 1, r);
}
function landPose(h, i, dt, on, r) {
  const A = h.land.array, B = h.gait.array, k = i * 4; A[k] += (on - A[k]) * (dt > 0 ? damp(3.5, dt) : 1); if (!on && A[k] < 0.004) A[k] = 0;
  if (r) { A[k + 1] = r.yaw; A[k + 2] = r.up; A[k + 3] = r.act; B[k] = r.gp; B[k + 1] = r.gait; B[k + 2] = r.nod; }
}
/** Where someone stands, as a sea lion or seal at s sees it: the bearing relative to its body. */
const bearing = (s, F) => wrapA(Math.atan2(F.x - s.x, F.z - s.z) - s.yaw);
// ---- sea lions at Stillwater Rock: some hauled out on the granite, some in the water playing with a diver ----
function makeSeaLions(K, c, forced) {
  const sp = specOf('sealion'); if (!sp) return null;
  const I = STILLWATER, P = K.player.position;
  // Haul-out spots: low dry rock near the waterline, on the side nearest the player first.
  const spots = [], clearOf = (x, z, m) => { for (const o of K.world.obstaclesNear?.(x, z, m) || []) if (!o.bush && Math.hypot(o.x - x, o.z - z) < o.r + m) return false; return true; };   // (no boulder where it would lie or go)
  /** Down to the water: the way the rock falls, over no ridge and down no face. */
  const toSea = (s) => { let best = null; const g0 = K.ground(s.x, s.z); for (let k = 0; k < 24; k++) { const a = k * TAU / 24; let gp = g0; for (let d = 1; d < 26; d++) { if (best && d >= best.d) break; const x = s.x + Math.sin(a) * d, z = s.z + Math.cos(a) * d, g = K.ground(x, z); if (!clearOf(x, z, 0.35) || g > g0 + 0.4 || Math.abs(g - gp) > 0.75) break; gp = g; if (g < TIDE.y - 0.7) { best = { d, x, z }; break; } } } return best; };
  const a0 = Math.atan2(c.px - I.x, c.pz - I.z);
  for (let k = 0; k < 64 && spots.length < 5; k++) {
    const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.09;
    for (let r = I.r * 1.3; r > 6; r -= 3) {
      const x = I.x + Math.sin(a) * r, z = I.z + Math.cos(a) * r, g = K.ground(x, z);
      if (g < 0.6) continue;   // (over the highest springs: it stays dry while they lie there)
      if (g > 3.5) break;
      const s = Math.hypot(K.ground(x + 1, z) - K.ground(x - 1, z), K.ground(x, z + 1) - K.ground(x, z - 1)) / 2;
      if (s < 0.5 && clearOf(x, z, 1.15) && toSea({ x, z }) && spots.every((q) => Math.hypot(q.x - x, q.z - z) > 4)) spots.push({ x, z, y: g, yaw: a + Math.PI + rnd(-0.8, 0.8), ph: rnd(0, TAU), look: 0 });
      break;
    }
  }
  const NW = 4, NH = spots.length, herd = new Herd(K.scene, sp, NW + NH);
  // on the rock: a big dark bull, cows, and a pup close by its mother
  spots.forEach((s, j) => { s.home = { x: s.x, z: s.z }; s.r = newRest(s.ph); s.k = j === 0 ? 1.28 : j === 2 ? 0.55 : 0.88 + 0.16 * restHash(s.ph, 9); s.st = 'out'; s.calm = 0; s.w = null; s.shy = (j === 0 ? 0.55 : 1) * (0.75 + 0.5 * restHash(s.ph, 4)); });
  if (NH > 2) { const m = spots[1], p = spots[2], x = m.x + Math.cos(m.yaw) * 1.3, z = m.z - Math.sin(m.yaw) * 1.3, g = K.ground(x, z); if (g > 0.55 && Math.abs(g - m.y) < 0.6 && clearOf(x, z, 0.6)) { p.x = p.home.x = x; p.z = p.home.z = z; p.y = g; p.yaw = m.yaw + 0.5; } }
  const W = [], swimmer = (i, k, x, z, yaw) => Object.assign(newSwimmer(1 + Math.floor(rand() * 1e6), sp.length * k, 1.9, 6, true), { i, k, x, z, y: -0.5, yaw, ang: rnd(0, TAU), dir: rand() < 0.5 ? 1 : -1, home: null });
  for (let i = 0; i < NW; i++) { const a = a0 + rnd(-0.8, 0.8), r = I.r + rnd(10, 30), w = swimmer(i, 0.94 + 0.04 * i, I.x + Math.sin(a) * r, I.z + Math.cos(a) * r, a + Math.PI / 2); w.y = -1.5; W.push(w); }
  const floorY = (x, z) => K.ground(x, z) - TIDE.y, env = { hx: 0, hz: 0, hy: -2, R: 9, floor: floorY, who: null, goal: null, fear: null }, goal = { x: 0, y: -0.5, z: 0, v: 2.4 };
  let barkT = 3, playing = false;
  return {
    species: ['sealion'],
    update(dt, t) {
      const E = this, Pp = K.player.position, inW = K.player.mode === 'swim' || K.player.mode === 'dive';
      const dI = Math.hypot(K.focus.x - I.x, K.focus.z - I.z);
      if (dI > I.r + 420) return false;
      if (!E.witnessed && dI < I.r + 90) K.witness();
      // hauled out: sitting up or asleep on the warm rock; when someone comes close they look, then waddle down one after another and slip in to play
      const F = K.onBoat() ? K.boat.position : Pp, scare0 = K.onBoat() ? 26 : inW ? 16 : 12;
      for (let j = 0; j < NH; j++) {
        const s = spots[j], i = NW + j, dP = Math.hypot(F.x - s.x, F.z - s.z), L = sp.length * s.k;
        if (s.st === 'sea') {
          s.x = s.w.x; s.z = s.w.z; s.calm = Math.hypot(F.x - s.home.x, F.z - s.home.z) > 60 ? s.calm + dt : 0;
          if (s.calm > 22 + 8 * j) { s.goal ??= toSea({ ...s.home }) || s.home; s.w.home = s.goal; if (Math.hypot(s.w.x - s.goal.x, s.w.z - s.goal.z) < 2.2) { s.st = 'climb'; s.yaw = s.w.yaw; W.splice(W.indexOf(s.w), 1); s.w = null; } } else s.w.home = null;
          continue;
        }
        let go = 0, to = null;
        if (s.st === 'down') { go = 1.5; to = s.goal; } else if (s.st === 'climb') { go = 0.9; to = s.home; }
        restStep(s.r, true, L, dt, s.st === 'out' && dP < scare0 * 2.4 ? bearing(s, F) : null, go);
        if (to) {
          const a = Math.atan2(to.x - s.x, to.z - s.z), v = go * sstep(1.5, 0.4, Math.abs(wrapA(a - s.yaw))) * dt; s.yaw = turnTo(s.yaw, a, dt * 2.4); s.x += Math.sin(s.yaw) * v; s.z += Math.cos(s.yaw) * v;
          if (s.st === 'down' && (K.ground(s.x, s.z) < TIDE.y - 0.6 || Math.hypot(to.x - s.x, to.z - s.z) < 0.5)) { s.st = 'sea'; s.calm = 0; s.goal = null; s.w = swimmer(i, s.k, s.x, s.z, s.yaw); W.push(s.w); K.water.splash(s.x, s.z, 0.34 * s.k, 3.4); K.sound.splash(K.vol(s.x, s.z, 160) * 0.6); continue; }
          if (s.st === 'climb' && Math.hypot(to.x - s.x, to.z - s.z) < 0.5) { s.st = 'out'; s.goal = null; }
        } else {
          const v = s.r.step * dt; s.yaw = v > 0 && Math.hypot(s.x - s.home.x, s.z - s.home.z) > 0.9 ? turnTo(s.yaw, Math.atan2(s.home.x - s.x, s.home.z - s.z), dt) : s.yaw + s.r.turn * dt; s.x += Math.sin(s.yaw) * v; s.z += Math.cos(s.yaw) * v;
        }
        if (s.st !== 'down' && dP < scare0 * s.shy) { s.goal = toSea(s); if (s.goal) s.st = 'down'; }
        herd.amp[i] = 0.15; herd.stroke(i, dt, 0.15); restOn(K, herd, i, s, dt, s.r, s.k);
        herd.set(i, s.x, s.y, s.z, s.yaw, s.pitch, s.roll, s.k);
      }
      if ((barkT -= dt) <= 0) { barkT = vrnd(3, 9); if (NH) { const s = spots[(Math.random() * NH) | 0]; K.sound.bark(K.vol(s.x, s.z, 140)); } }
      // in the water: play around a diver who is close, else porpoise along the rock
      const near = inW && Math.hypot(Pp.x - I.x, Pp.z - I.z) < I.r + 160;
      if (near && !playing) playing = true;
      for (const w of W) {   // each lives its own way (sealswim.js): round a diver who is close, else along the rock
        const i = w.i; landPose(herd, i, dt, 0, null); env.goal = env.who = null;
        if (w.home) { goal.x = w.home.x; goal.z = w.home.z; env.goal = goal; }
        else if (near) { env.who = Pp; env.hx = Pp.x; env.hz = Pp.z; env.hy = clamp(Pp.y, -12, -1.2); env.R = 8; }
        else { w.ang += dt * 0.05 * w.dir; const r = I.r + 16 + 6 * Math.sin(i * 2.1); env.hx = I.x + Math.sin(w.ang) * r; env.hz = I.z + Math.cos(w.ang) * r; env.hy = -2.2; env.R = 9; }
        const x0 = w.x, z0 = w.z; swimStep(w, dt, env);
        for (const o of W) if (o !== w) { const dx = w.x - o.x, dy = w.y - o.y, dz = w.z - o.z, d = Math.hypot(dx, dy, dz); if (d < 1.3 && d > 1e-3) { const f = Math.min(0.9, (1.3 - d) * 2.5) * dt / d; w.x += dx * f; w.z += dz * f; w.y += dy * f * 0.5; } }
        const least = w.home ? 0.3 : 0.6, floor = floorY(w.x, w.z) + least; if (floor > -0.35 && !w.home) { w.x = x0; w.z = z0; w.v *= Math.exp(-3 * dt); w.tx = I.x + (x0 - I.x) * 1.4; w.tz = I.z + (z0 - I.z) * 1.4; if (w.act === 'circle') { w.act = 'swim'; w.at = 2; } } if (w.y < floor) w.y = Math.min(floor, 0);
        herd.swimmer(i, w, dt, w.k);
      }
      herd.flush();
      return true;
    },
    dispose() { herd.dispose(); },
    get playing() { return playing; },
    spots,
  };
}

// ---- Old Barnacle: an ancient turtle that leads you somewhere and leaves ----
function barnacleGeometry(sp) {
  // Barnacles and weed tufts on the carapace, in the turtle's model space (nose +z). One merged geometry.
  const L = sp.length, B = sp.body, at = B.at, interp = (arr, b) => { let i = 0; while (i < at.length - 2 && at[i + 1] < b) i++; const u = clamp((b - at[i]) / (at[i + 1] - at[i]), 0, 1); return arr[i] + (arr[i + 1] - arr[i]) * u; };
  const pos = [], col = [], idx = [];
  const bc = [new THREE.Color('#d8d2bf'), new THREE.Color('#bdb59c'), new THREE.Color('#e8e3d2')], weed = new THREE.Color('#5f7a3a'), weed2 = new THREE.Color('#7d9446');
  const cone = (x, y, z, r, h, c, seg, nx, ny, nz, tipR = 0.35) => {
    // a short truncated cone standing on the surface normal
    const base = pos.length / 3, up = new THREE.Vector3(nx, ny, nz).normalize(), t1 = new THREE.Vector3(1, 0, 0);
    if (Math.abs(up.x) > 0.9) t1.set(0, 0, 1);
    const t2 = new THREE.Vector3().crossVectors(up, t1).normalize(); t1.crossVectors(t2, up).normalize();
    for (let k = 0; k < seg; k++) {
      const a = k / seg * TAU, ca = Math.cos(a), sa = Math.sin(a);
      pos.push(x + (t1.x * ca + t2.x * sa) * r, y + (t1.y * ca + t2.y * sa) * r, z + (t1.z * ca + t2.z * sa) * r); col.push(c.r * 0.85, c.g * 0.85, c.b * 0.85);
      pos.push(x + up.x * h + (t1.x * ca + t2.x * sa) * r * tipR, y + up.y * h + (t1.y * ca + t2.y * sa) * r * tipR, z + up.z * h + (t1.z * ca + t2.z * sa) * r * tipR); col.push(c.r, c.g, c.b);
    }
    pos.push(x + up.x * h * 0.9, y + up.y * h * 0.9, z + up.z * h * 0.9); col.push(c.r * 0.55, c.g * 0.55, c.b * 0.55);
    const top = base + seg * 2;
    for (let k = 0; k < seg; k++) { const a = base + k * 2, b = base + ((k + 1) % seg) * 2; idx.push(a, b, a + 1, b, b + 1, a + 1, a + 1, b + 1, top); }
  };
  let s = 7;
  const r01 = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 58; i++) {
    const b = 0.34 + r01() * 0.44, w = interp(B.width, b) * L * 0.5, d = interp(B.depth, b) * L, top = d * (1 - (B.belly ?? 0.5)), cy = B.centre ? interp(B.centre, b) * L : 0;
    const u = (r01() * 2 - 1) * 0.82, x = u * w, y = cy + top * Math.pow(Math.max(0, 1 - Math.abs(u) ** 2.5), 1 / 2.5) - 0.006, z = L * (0.42 - b);
    const nx = u * 0.9, ny = 1, nz = 0, cl = r01() < 0.5 ? 2 + Math.floor(r01() * 3) : 1;
    for (let k = 0; k < cl; k++) {
      const r = 0.022 + r01() * 0.035, ox = (r01() - 0.5) * 0.12, oz = (r01() - 0.5) * 0.12;
      cone(x + ox, y, z + oz, r, r * (0.8 + r01() * 0.7), bc[(r01() * 3) | 0], 6, nx, ny, nz);
    }
  }
  for (let i = 0; i < 14; i++) {   // weed tufts near the rim and the back of the shell
    const b = 0.5 + r01() * 0.32, w = interp(B.width, b) * L * 0.5, d = interp(B.depth, b) * L, top = d * (1 - (B.belly ?? 0.5)), u = (r01() < 0.5 ? -1 : 1) * (0.55 + r01() * 0.35);
    const x = u * w, y = top * Math.pow(Math.max(0, 1 - Math.abs(u) ** 2.5), 1 / 2.5) - 0.01, z = L * (0.42 - b);
    cone(x, y, z, 0.035, 0.16 + r01() * 0.12, r01() < 0.5 ? weed : weed2, 4, u * 0.6, 1, -0.9, 0.1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** Where Old Barnacle goes: an underwater place (agent K's discoveries), else a wreck or kelp site, else toward an island. */
function barnacleTarget(K, x, z) {
  const D = window.__tw && window.__tw.discoveries, pl = D && Array.isArray(D.places) ? D.places : [];
  const isFound = (p) => !!(p.found || (D.isFound && D.isFound(p.id)));
  let best = null, bd = Infinity;
  for (const p of pl) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    const d = Math.hypot(p.x - x, p.z - z) + (isFound(p) ? 600 : 0);
    if (d < 1100 && d < bd) { bd = d; best = { x: p.x, z: p.z, y: Number.isFinite(p.y) ? p.y : null, name: p.name || 'a hidden place', kind: 'place', id: p.id }; }
  }
  if (best) return best;
  for (const k of ['wreck', 'kelp']) for (const s of SITES[k] || []) {
    const d = Math.hypot(s.x - x, s.z - z);
    if (d > 30 && d < 900 && d < bd) { bd = d; best = { x: s.x, z: s.z, y: null, name: k === 'wreck' ? 'an old wreck' : 'a kelp grove', kind: k }; }
  }
  if (best) return best;
  // Point the way toward the nearest island you have not found (from the map's save string), else the nearest island.
  const found = new Set(['home']); const ex = String(K.state.g.explored || ''); const m = ex.match(/;i=([^;]*)/); if (m) for (const id of m[1].split('.')) found.add(id);
  let isl = null; bd = Infinity;
  const IL = regionIslands();
  for (const I of IL) { const d = Math.hypot(I.x - x, I.z - z) + (found.has(I.id) ? 4000 : 0); if (I.id !== 'home' && d < bd) { bd = d; isl = I; } }
  if (!isl) isl = IL[1] ?? IL[0];
  if (!isl) return { x, z: z - 320, y: null, name: 'the open sea', kind: 'sea' };   // a region with no islands (the open sea)
  const d = Math.hypot(isl.x - x, isl.z - z) || 1, go = Math.min(320, Math.max(0, d - isl.r * 1.1));
  return { x: x + (isl.x - x) / d * go, z: z + (isl.z - z) / d * go, y: null, name: isl.name, kind: 'island', id: isl.id };
}
function makeBarnacle(K, c, forced) {
  const sp = specOf('oldbarnacle'); if (!sp) return null;
  const P = K.player.position, F = K.focus;
  const herd = new Herd(K.scene, sp, 1);
  const bg = barnacleGeometry(sp), bm = makeToonMaterial({ vertexColors: true, key: 'encounter-barnacle' });
  const crust = new THREE.Mesh(bg, bm); crust.name = 'encounter-barnacles'; crust.castShadow = true; crust.matrixAutoUpdate = false; K.scene.add(crust);
  const T = { x: c.x + c.fx * 20, z: c.z + c.fz * 20, y: -3, yaw: 0, pitch: 0, roll: 0, v: 0 };
  T.yaw = Math.atan2(c.x - T.x, c.z - T.z) + 0.6;
  const tgt = barnacleTarget(K, T.x, T.z);
  let phase = 'meet', pt = 0, lost = 0, circ = 0, breathe = rnd(40, 70), waitSaid = false;
  const depthAt = (x, z) => { const g = K.ground(x, z); return clamp(Math.min(-2.8, K.player.mode === 'dive' ? P.y : -2.8), g + 1.6, -1.2); };
  T.y = depthAt(T.x, T.z);
  const E0 = {
    species: ['oldbarnacle'], target: tgt,
    get phase() { return phase; },
    update(dt, t) {
      const E = this; pt += dt;
      const fx2 = K.focus.x, fz2 = K.focus.z, pd = Math.hypot(fx2 - T.x, fz2 - T.z);
      let ty = depthAt(T.x, T.z), tyaw = T.yaw, v = 0.9;
      if (phase === 'meet') {            // swim close, look at you, circle once
        const a = t * 0.35; tyaw = Math.atan2(fx2 + Math.sin(a) * 6 - T.x, fz2 + Math.cos(a) * 6 - T.z); v = 1.0;
        if (pd < 18 && !E.witnessed) K.witness();
        if (pt > 14) { phase = 'lead'; pt = 0; }
      } else if (phase === 'lead') {
        const ex = tgt.x - T.x, ez = tgt.z - T.z, d = Math.hypot(ex, ez);
        tyaw = Math.atan2(ex, ez);
        if (pd < 14) { v = K.onBoat() ? clamp(Math.abs(K.boat.speed) + 0.8, 1.3, 3.2) : 1.5; lost = 0; waitSaid = false; }
        else if (pd < 32) { v = 0.9; lost = 0; }
        else {                                     // waits, turning back toward you
          v = 0.35; tyaw = Math.atan2(fx2 - T.x, fz2 - T.z); lost += dt;
          if (!waitSaid && lost > 4) { waitSaid = true; K.player.say('Old Barnacle turns and waits for you.', K.t); }
          if (pd > 110 || lost > 45) { phase = 'leave'; pt = 0; K.player.say('Old Barnacle loses interest and glides away into the blue.', K.t); }
        }
        if ((breathe -= dt) <= 0 && phase === 'lead') { phase = 'breathe'; pt = 0; }
        if (d < 14) { phase = 'arrive'; pt = 0; circ = Math.atan2(T.x - tgt.x, T.z - tgt.z); }
      } else if (phase === 'breathe') {           // up for a breath, then down again
        ty = -0.35; v = 0.8; const ex = tgt.x - T.x, ez = tgt.z - T.z; tyaw = Math.atan2(ex, ez);
        if (pt > 3 && pt < 3.1) { const bx = T.x + Math.sin(T.yaw) * 1.1, bz = T.z + Math.cos(T.yaw) * 1.1, y = K.surf(bx, bz); K.water.mist(1, bx, y + 0.1, bz, 0.05, 0.9, 0.16, 0.9, 0.4); K.water.crown(3, bx, y, bz, 0.1, 1.1, 0.4, 0.025); }
        if (pt > 6) { phase = 'lead'; pt = 0; breathe = rnd(50, 80); }
      } else if (phase === 'arrive') {            // circle over the place, settle lower, then leave
        circ += dt * 0.22; v = 1.1;
        const tx = tgt.x + Math.sin(circ) * 7, tz = tgt.z + Math.cos(circ) * 7; tyaw = Math.atan2(tx - T.x, tz - T.z);
        ty = Math.max(K.ground(T.x, T.z) + 2.2, tgt.y != null ? tgt.y + 3 : -6);
        if (pt > 26) {
          phase = 'leave'; pt = 0;
          K.player.say(tgt.kind === 'island' ? `Old Barnacle turns toward ${tgt.name} and swims on alone. Perhaps that is where to go.`
            : `Old Barnacle circles once over ${tgt.name} and slips away into the blue.`, K.t);
          K.state.emit('barnacle', { kind: tgt.kind, id: tgt.id ?? null, name: tgt.name, x: tgt.x, z: tgt.z });
        }
      } else if (phase === 'leave') {
        v = 1.4; ty = K.ground(T.x, T.z) + 1.5; if (tgt.kind === 'island') tyaw = Math.atan2(tgt.x - T.x, tgt.z - T.z);
        if (pt > 22) return false;
      }
      T.yaw = turnTo(T.yaw, tyaw, dt * 0.5);
      T.v += (v - T.v) * damp(1.2, dt);
      T.x += Math.sin(T.yaw) * T.v * dt; T.z += Math.cos(T.yaw) * T.v * dt;
      const dy = ty - T.y; T.y += dy * damp(0.6, dt); T.y = Math.max(T.y, K.ground(T.x, T.z) + 0.8); T.y = Math.min(T.y, -0.3);
      T.pitch = lerp(T.pitch, clamp(dy * 0.25, -0.35, 0.35), damp(1.5, dt));
      T.roll = lerp(T.roll, clamp(wrapA(tyaw - T.yaw) * 0.6, -0.3, 0.3), damp(1.5, dt));
      // a few long rows of the front flippers, then a glide on them (looks only: its way and pace are the script's)
      const row = sstep(-0.35, 0.3, Math.sin(t * 0.5) + 0.35 * Math.sin(t * 0.19 + 1) + (T.v > 1.6 ? 0.8 : 0)); T.row = (T.row ?? row) + (row - (T.row ?? row)) * damp(2, dt); herd.amp[0] = 0.3 + 0.85 * T.row;
      herd.stroke(0, dt, (0.5 + T.v * 0.5) * (0.3 + 0.9 * T.row)); herd.set(0, T.x, T.y, T.z, T.yaw, T.pitch, T.roll, 1); herd.flush();
      // the barnacle crust rides the shell (where the turtle is drawn: on the real sea, its pose eased)
      for (let q = 0; q < 16; q++) crust.matrix.elements[q] = herd.m[q]; crust.matrixWorldNeedsUpdate = true;
      return E.t < 900;
    },
    shift(dx, dz) {
      shiftXZ(dx, dz, T, tgt); herd.shift(dx, dz);
      const e = crust.matrix.elements; e[12] -= dx; e[14] -= dz; crust.matrixWorldNeedsUpdate = true;
    },
    dispose() { herd.dispose(); K.scene.remove(crust); bg.dispose(); bm.dispose(); },
    get position() { return T; },
  };
  return E0;
}

// ---------------------------------------------------------------------------------------------
// Phase 11 (3.4): the open-sea encounters. Same contract as the makers above ({ species, update, dispose }), plus:
//   at { x, z }      where it is (the onSea events carry it)
//   act()            -> { prompt, run(t) } while E does something here, else null (the E layer in createEncounters)
//   outcome          what came of it: set as it happens, read when it ends ('watched', 'bought', 'salvaged', 'aboard' ...)
//   shift(dx, dz)    the moving origin (origin.js): every place it holds moves by -dx, -dz
// Placement and every choice use rand() (the encounter's own seeded generator), so a seed replays the same encounter.
// ---------------------------------------------------------------------------------------------
const nearBoat = (K, x, z, r, slow = 1.5) => K.onBoat() && Math.hypot(K.boat.position.x - x, K.boat.position.z - z) < r && Math.abs(K.boat.speed || 0) < slow;
const nearSwim = (K, x, z, r) => (K.player.mode === 'swim' || K.player.mode === 'dive') && Math.hypot(K.player.position.x - x, K.player.position.z - z) < r;
const fromFocus = (K, x, z) => Math.hypot(K.focus.x - x, K.focus.z - z);
const headingOf = (c) => (c.onBoat ? c.h ?? 0 : Math.atan2(c.fx ?? 0, c.fz ?? 1));
/** A point `ahead` metres along the heading and `lat` to one side of the start focus. */
function seaPoint(c, ahead, lat) { const h = headingOf(c), fx = Math.sin(h), fz = Math.cos(h); return { x: c.x + fx * ahead + fz * lat, z: c.z + fz * ahead - fx * lat }; }
const say = (K, text) => K.player.say(text, K.t);
const gOf = (K) => K.state.g;
/** A drawn boat put in the sea's list (ocean.hulls): foam along her sides, no water inside her, and solid to your own boat (damage.js). */
const inSea = (K, object, profile, o = {}) => (K.ocean && K.ocean.hulls && K.ocean.hulls.add ? Object.assign(K.ocean.hulls.add({ object, profile }), o) : null);
function disposeTree(root) { root.traverse((o) => { if (o.isMesh || o.isInstancedMesh) { o.geometry.dispose(); } }); if (root.parent) root.parent.remove(root); }

// ---- a whale pod crossing ahead: three to five humpbacks (a calf with the bigger pods), surfacing and blowing in turn ----
function makePod(K, c, forced) {
  const sp = specOf('humpback'); if (!sp) return null;
  const n = 3 + Math.floor(rand() * 3), herd = new Herd(K.scene, sp, n, { beat: true });
  const h = headingOf(c), side = rand() < 0.5 ? 1 : -1, ahead = rnd(110, 190);
  const fx = Math.sin(h), fz = Math.cos(h), dx = fz * side, dz = -fx * side, yaw = Math.atan2(dx, dz);
  const P = { x: c.x + fx * ahead - dx * 240, z: c.z + fz * ahead - dz * 240 }, v = rnd(2.0, 2.8);
  const W = Array.from({ length: n }, (_, i) => ({ lat: (i - (n - 1) / 2) * rnd(9, 14), lag: rnd(-12, 12), ph: rand(), per: rnd(22, 30),
    s: n > 3 && i === n - 1 ? 0.55 : rnd(0.85, 1.05), x: 0, y: -8, z: 0, pitch: 0, blew: false }));
  const G = shapeOf(sp);
  let run = 0; const N = { fear: 0, lure: 0, ax: 0, az: 0 };
  const E = {
    species: ['humpback'], at: P, outcome: null,
    update(dt) {
      run += v * dt; P.x += dx * v * dt; P.z += dz * v * dt;
      let seen = false;
      for (let i = 0; i < n; i++) {
        const w = W[i], u = (E.t / w.per + w.ph) % 1;
        // three breaths, the back rolled over each time, then a long dive (some lift the tail as they go)
        const q = u / 0.24, k = Math.floor(q), f = q - k, top = backOut(G, w.s, 0.6 * w.s), y = k < 3 ? lerp(k ? -3.6 : -8, top, sstep(0, 0.4, f)) + (f > 0.5 ? (-3.6 - top) * sstep(0.5, 1, f) : 0) : lerp(-3.6, -8, sstep(0, 0.12, u - 0.72));
        const vy = (y - w.y) / Math.max(dt, 1e-3); if (Math.abs(vy) < 8) w.pitch = lerp(w.pitch, clamp(Math.atan2(vy, v), -0.45, 0.45), damp(3, dt)); w.y = y;
        w.x = P.x + dx * w.lag + dz * w.lat; w.z = P.z + dz * w.lag - dx * w.lat;
        // a boat bearing down on one: it bears away and stays lower till she is by; the others keep their own pace
        boatsAbout(K, w.x + (w.ox || 0), w.z + (w.oz || 0), 55, N); w.ox = lerp(w.ox || 0, N.ax * 13 * N.fear, damp(0.25, dt)); w.oz = lerp(w.oz || 0, N.az * 13 * N.fear, damp(0.25, dt)); w.duck = lerp(w.duck || 0, N.fear, damp(0.6, dt)); w.x += w.ox; w.z += w.oz;
        if (k < 3 && f > 0.36 && f < 0.6 && w.blew !== k && !(w.duck > 0.35)) { w.blew = k; herd.blow(i); K.sound.blow(K.vol(w.x, w.z)); }
        if (k > 2) w.blew = false;
        herd.stroke(i, dt, 1); herd.set(i, w.x, w.y - 3 * w.duck, w.z, yaw, w.pitch, 0, w.s);
        if (w.y > -2.5 && fromFocus(K, w.x, w.z) < 260) seen = true;
      }
      herd.flush();
      if (seen) { K.witness(); E.outcome = 'watched'; }
      return run < 520 && E.t < 240;
    },
    shift(sx, sz) { P.x -= sx; P.z -= sz; for (const w of W) { w.x -= sx; w.z -= sz; } if (herd.shift) herd.shift(sx, sz); },
    dispose() { herd.dispose(); if (!E.outcome) E.outcome = 'missed'; },
  };
  return E;
}

/** What an encounter is drawn with, made in slices of the frame's build ledger while it lies far off (a hull or a person was one long frame).
 *  gen: a generator that returns it; put(it): it is ready. forced (tests, joining a friend's): made at once. Returns a step for update(). */
function madeSoon(gen, put, forced) {
  let done = false; const go = (ms) => { const t0 = performance.now(); do { sliceMs = ms - (performance.now() - t0); const q = gen.next(); if (q.done) { done = true; put(q.value); } } while (!done && performance.now() - t0 < ms); };
  if (forced) go(1e9); return (d) => { if (!done) frameBudget.run('encounters', 1.5, go, { d }); return done; };
}
let sliceMs = 1e9;
function* personSteps(look) { const job = buildPersonSteps(look); while (!job.step(sliceMs)) yield; yield; return job.finish(); }

// ---- a becalmed trader: a ketch with her sails hanging, who sells water to a ship on a voyage (two lots at most) ----
function makeSeaTrader(K, c, forced) {
  let T = null, sea = null; const soon = madeSoon(traderSteps('#e9dfc6', rand() < 0.5 ? '#7a4a32' : '#3f5a6e', 1 + Math.floor(rand() * 999)), (q) => { T = q; T.root.name = 'encounter-seatrader'; K.scene.add(T.root); sea = inSea(K, T.root, traderProfile()); }, forced);
  const at = seaPoint(c, rnd(170, 240), (rand() < 0.5 ? 1 : -1) * rnd(40, 90)), yaw = rand() * TAU, ph = rand() * TAU;
  let lots = SEA_WATER.lots, hailed = false;
  const E = {
    species: [], at, outcome: null,
    act() {
      if (lots <= 0 || !voyageStores(gOf(K))) return null;
      if (!nearBoat(K, at.x, at.z, 20) && !nearSwim(K, at.x, at.z, 8)) return null;
      return { prompt: `E buy ${SEA_WATER.lot} days of water for ${SEA_WATER.price} coins`, run() {
        const g = gOf(K);
        if ((g.money | 0) < SEA_WATER.price) { say(K, `Not enough money: the water costs ${SEA_WATER.price} coins and you have ${g.money | 0}.`); return; }
        if (typeof K.state.addMoney === 'function') K.state.addMoney(-SEA_WATER.price); else g.money -= SEA_WATER.price;
        addStores(g, 'water', SEA_WATER.lot); lots--;
        E.outcome = 'bought';
        say(K, `You buy ${SEA_WATER.lot} days of water for ${SEA_WATER.price} coins. You now carry ${voyageStores(g).water} days of water.`);
        K.seaNote(E, 'act');
      } };
    },
    update(dt, t) {
      const d = fromFocus(K, at.x, at.z);
      if (d < 400) {
        K.witness();
        if (!hailed && d < 120) { hailed = true; if (!voyageStores(gOf(K))) say(K, 'Her skipper calls across that they have water to spare for a ship on a voyage.'); }
      }
      if (soon(d)) { T.root.position.set(at.x, 0, at.z); floatOn(T.root, K.ocean, K.t, at.x, at.z, yaw + 0.02 * Math.sin(E.t * 0.3 + ph), FLOATS.trader); becalmTrader(T, E.t, K.state.isNight && K.state.isNight() ? 1 : 0); }
      if (!E.outcome && E.witnessed) E.outcome = 'passed';
      return !(E.t > 30 && d > 700) && E.t < 900;
    },
    shift(sx, sz) { at.x -= sx; at.z -= sz; },
    dispose() { if (sea) sea.remove(); if (T) { disposeTree(T.root); T.lampMat.dispose(); } if (!E.outcome) E.outcome = 'missed'; },
  };
  return E;
}

// ---- a derelict: a dismasted hull drifting, heeled and low, with a strongbox and a heavy piece to lift (wrecks.js lift bags) ----
function makeDerelict(K, c, forced) {
  let T = null, sea = null; const soon = madeSoon(traderSteps('#8a8070', '#4b3d31', 1 + Math.floor(rand() * 999)), (q) => { T = q; dismastTrader(T); T.root.name = 'encounter-derelict'; K.scene.add(T.root); sea = inSea(K, T.root, traderProfile()); }, forced);
  const at = seaPoint(c, rnd(180, 260), (rand() < 0.5 ? 1 : -1) * rnd(30, 80)), yaw = rand() * TAU, drift = rand() * TAU;
  const kind = rand() < 0.6 ? 'swivel' : 'cannon', coins = 40 + Math.floor(rand() * 80);
  let searched = false, lifted = false;
  const W = () => { const g = gOf(K); if (!g.wrecks || typeof g.wrecks !== 'object') g.wrecks = { bags: 0, salvage: {} }; if (!g.wrecks.salvage) g.wrecks.salvage = {}; return g.wrecks; };
  const piece = SALVAGE[kind].name.toLowerCase();
  const E = {
    species: [], at, outcome: null,
    act() {
      if (lifted || !(nearBoat(K, at.x, at.z, 20) || nearSwim(K, at.x, at.z, 8))) return null;
      const bags = W().bags | 0;
      if (bags > 0) return { prompt: `E fix a lift bag to her ${piece}`, run() {
        const w = W(); w.bags = Math.max(0, (w.bags | 0) - 1);
        const p = K.onBoat() ? K.boat.position : K.player.position;
        w.salvage['sea-' + E.seed] = { s: 'tow', kind, x: Math.round(p.x), z: Math.round(p.z) };
        lifted = true; E.outcome = 'salvaged';
        let text = `The lift bag floats her ${piece} clear and you take it in tow. Sell it at the market's Salvage tab when you are home.`;
        if (!searched) { searched = true; K.state.addMoney(coins); text += ` Her strongbox held ${coins} coins.`; }
        say(K, text); K.state.emit('salvage', { id: 'sea-' + E.seed, kind }); K.state.emit('change');
        K.seaNote(E, 'act');
      } };
      if (searched) return null;
      return { prompt: 'E search the derelict', run() {
        searched = true; K.state.addMoney(coins); E.outcome = 'searched';
        say(K, `Her strongbox held ${coins} coins. Her ${piece} is too heavy to lift without a lift bag (${LIFT_BAG.price} coins at the market).`);
        K.seaNote(E, 'act');
      } };
    },
    update(dt) {
      at.x += Math.sin(drift) * 0.15 * dt; at.z += Math.cos(drift) * 0.15 * dt;
      const d = fromFocus(K, at.x, at.z);
      if (d < 400) K.witness();
      if (soon(d)) { T.root.position.set(at.x, 0, at.z); floatOn(T.root, K.ocean, K.t, at.x, at.z, yaw, FLOATS.derelict); }   // (waterlogged: slow and heavy, lying over)
      if (!E.outcome && E.witnessed) E.outcome = 'passed';
      return !(E.t > 30 && d > 700) && E.t < 900;
    },
    shift(sx, sz) { at.x -= sx; at.z -= sz; },
    dispose() { if (sea) sea.remove(); if (T) { disposeTree(T.root); T.lampMat.dispose(); } if (!E.outcome) E.outcome = 'missed'; },
  };
  return E;
}

// How each lies on the sea (boatride.js floatOn): a trader hove to, a hull full of water, a raft that lies flat on every wave.
const FLOATS = { trader: { half: 4, beam: 1.4, sink: 0.12, share: 0.7, lag: 0.25 }, derelict: { half: 4, beam: 1.4, sink: 0.55, share: 0.5, lag: 0.6, list: 0.32 }, raft: { half: 1.2, beam: 0.9, sink: 0.05, share: 1, lag: 0.08 } };
// ---- a castaway raft: lashed planks, a pole with a rag, and someone waving (rescues.js CASTAWAYS) ----
function makeCastaway(K, c, forced) {
  const who = pickCastaway(rand, gOf(K));
  const root = new THREE.Group(); root.name = 'encounter-castaway';
  const deck = new THREE.Mesh(raftGeo(), craftMaterial()); deck.receiveShadow = true; root.add(deck);   // (tradeboats.js)
  const flag = new THREE.Mesh(ragGeo(), craftMaterial()); flag.position.set(0.92, 2.12, -0.62); root.add(flag); const sea = inSea(K, root, K.ocean && K.ocean.hulls && K.ocean.hulls.box ? K.ocean.hulls.box(1.4, 0.16, -0.2, -1.4, 1.4) : null);
  let person = null; const soon = madeSoon(personSteps(who.look), (q) => { person = q; person.rig.root.position.set(-0.3, 0.2, 0.2); person.rig.root.scale.setScalar(0.95); root.add(person.rig.root); }, forced);
  K.scene.add(root);
  const at = seaPoint(c, rnd(160, 260), (rand() < 0.5 ? 1 : -1) * rnd(20, 70)), yaw = rand() * TAU, ph = rand() * TAU;
  let aboardT = -1;
  const E = {
    species: [], at, outcome: null, who: who.id,
    act() {
      if (aboardT >= 0 || !(nearBoat(K, at.x, at.z, 14) || nearSwim(K, at.x, at.z, 5))) return null;
      return { prompt: `E take ${who.name} aboard`, run() {
        const r = takeCastaway(K.state, who.id); if (!r) return;
        aboardT = E.t; if (person) person.rig.root.visible = false; E.outcome = 'aboard';
        say(K, `${r.name} comes aboard. "${r.story}" ${r.thanks} (${r.reward} coins)`);
        K.seaNote(E, 'act');
      } };
    },
    update(dt) {
      const d = fromFocus(K, at.x, at.z);
      if (d < 450) K.witness();
      root.position.set(at.x, 0, at.z); floatOn(root, K.ocean, K.t, at.x, at.z, yaw + 0.05 * Math.sin(E.t * 0.4 + ph), FLOATS.raft);
      flag.rotation.y = 0.4 * Math.sin(E.t * 2.1); if (soon(d)) person.rig.root.rotation.y = 0.5 * Math.sin(E.t * 1.4);
      if (aboardT >= 0) return E.t - aboardT < 20;
      if (!E.outcome && E.witnessed) E.outcome = 'passed';
      return !(E.t > 30 && d > 900) && E.t < 1200;
    },
    shift(sx, sz) { at.x -= sx; at.z -= sz; },
    dispose() {
      if (person && person.rig.root.parent) person.rig.root.parent.remove(person.rig.root);
      for (const m of [deck, flag]) m.geometry.dispose(); if (sea) sea.remove();
      if (root.parent) root.parent.remove(root);
      if (!E.outcome) E.outcome = 'missed';
    },
  };
  return E;
}

// ---- a squall line: a dark bank of cloud and a curtain of rain running down on you, sometimes with a waterspout under it ----
// The bank is painted on the sky by squalls.js, as every other squall is (Q.guest), so hills stand before it and the sea mirrors it. (It was a
// plain box three kilometres long at 380 m: over a fjord it hung beside the summits as a grey plank, sharp in the thickest fog.)
export const SQUALL_LINE = { len: 3000, high: 440, r: 700, sigma: 0.52, id: 900, alpha: 0.34, near: [25, 260], far: [700, 1380] };   // (near, far: m off, where the sheet of rain thins away)
/** The rain under it: a sheet whose ends and top thin away to nothing, in streaks (alpha in the vertex colours; no hard edge anywhere). */
export function squallRain() {
  const Q = SQUALL_LINE, nx = 60, ny = 6, g = new THREE.PlaneGeometry(Q.len, Q.high, nx, ny), p = g.attributes.position, c = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const u = (i % (nx + 1)) / nx, v = 1 - Math.floor(i / (nx + 1)) / ny, e = Math.min(1, Math.min(u, 1 - u) * 4), w = 0.72 + 0.28 * Math.sin(u * 61) * Math.sin(u * 23 + 1);
    c[i * 4] = c[i * 4 + 1] = c[i * 4 + 2] = 1; c[i * 4 + 3] = e * e * (3 - 2 * e) * Math.min(1, (1 - v) * 1.6) * w;
    p.setX(i, p.getX(i) + (1 - v) * 40);   // (it leans back from the wind a little)
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 4)); return g;
}
function makeSquall(K, c, forced) {
  const h = headingOf(c) + Math.PI + rnd(-1.1, 1.1);   // its course: toward the boat, so it comes from forward of the beam
  const ux = Math.sin(h), uz = Math.cos(h), Q = SQUALL_LINE;
  const yaw = Math.atan2(ux, uz), v = rnd(9, 12), wantSpout = rand() < 0.35;
  const S = { x: c.x - ux * 1400, z: c.z - uz * 1400 }, bank = { id: Q.id, x: S.x, z: S.z, r: Q.r, sigma: Q.sigma, long: 2.6, snow: 0 };
  const sky = () => (typeof window !== 'undefined' && window.__tw?.weather?.squalls) || K.squalls || null;
  const root = new THREE.Group(); root.name = 'encounter-squall'; root.rotation.y = yaw;
  const rainM = new THREE.MeshBasicMaterial({ color: '#7c8790', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, vertexColors: true });
  const rain = new THREE.Mesh(squallRain(), rainM); rain.position.y = Q.high / 2 - 10; rain.name = 'encounter-squall-rain'; root.add(rain);
  K.scene.add(root);
  let spouted = false, onUs = false;
  const E = {
    species: [], at: S, outcome: null,
    update(dt) {
      S.x += ux * v * dt; S.z += uz * v * dt;
      const along = (S.x - K.focus.x) * ux + (S.z - K.focus.z) * uz;   // < 0: still coming; > 0: gone past
      if (along > -1300) K.witness();
      if (!onUs && along > -40) { onUs = true; say(K, 'The squall is on you: driving rain and a hard gust. Hold on.'); }
      if (wantSpout && !spouted && along > -600) {
        const sp = typeof window !== 'undefined' && window.__tw && window.__tw.weather && window.__tw.weather.spouts;
        if (sp && typeof sp.spawn === 'function') { sp.spawn({ x: S.x + ux * 80, z: S.z + uz * 80, dir: yaw, speed: v, life: 170 }); spouted = true; E.outcome = 'spout'; }
      }
      root.position.set(S.x, 0, S.z); const off = Math.abs(along), t = (a, b) => { const q = Math.min(1, Math.max(0, (off - a) / (b - a))); return q * q * (3 - 2 * q); };
      rainM.opacity = Q.alpha * t(Q.near[0], Q.near[1]) * (1 - t(Q.far[0], Q.far[1])); rain.visible = rainM.opacity > 0.004;   // (never a wall before the eye, nor a sheet far off)
      bank.x = S.x; bank.z = S.z; bank.over = 1 - t(250, 950); const Y = sky(); if (Y) Y.guest = bank;
      if (!E.outcome && onUs) E.outcome = 'passed';
      return along < 1500 && E.t < 600;
    },
    shift(sx, sz) { S.x -= sx; S.z -= sz; },
    dispose() { disposeTree(root); rainM.dispose(); const Y = sky(); if (Y && Y.guest === bank) Y.guest = null; if (!E.outcome) E.outcome = 'missed'; },
  };
  return E;
}

// ---- birds pointing to land: a line of land birds flying low and straight past the boat toward the nearest shore ----
// Said against the bow (wayfinder.js relWords), never as a compass point, so it is a fair sign in Wayfinder mode too.
function makeLandBirds(K, c, forced) {
  const land = K.landAt(c.x, c.z); if (!land) return null;
  const vx = land.x - c.x, vz = land.z - c.z, l = Math.hypot(vx, vz) || 1, ux = vx / l, uz = vz / l, yaw = Math.atan2(ux, uz);
  const brg = bearingOf(ux, uz), n = 6 + Math.floor(rand() * 5);
  const F = flockOf(land.cold ? 'puffin' : 'wcpigeon', n), mesh = F.mesh; mesh.name = 'encounter-landbirds'; K.scene.add(mesh);   // (birds.js's own birds: they pass close over the boat)
  const C0 = { x: c.x - ux * 90 + uz * rnd(-30, 30), z: c.z - uz * 90 - ux * rnd(-30, 30) }, v = rnd(11, 14);
  const B = Array.from({ length: n }, (_, i) => ({ dl: -i * rnd(3, 5), lat: rnd(-6, 6), y: rnd(6, 14), ph: rand() * TAU, f: rnd(land.cold ? 5.5 : 4, land.cold ? 7 : 5) * TAU * 0.62 }));
  let said = false;
  const E = {
    species: [], at: C0, outcome: null, bearing: Math.round(brg), land: land.name || null,
    update(dt) {
      C0.x += ux * v * dt; C0.z += uz * v * dt;
      F.begin();
      for (let i = 0; i < n; i++) {
        const b = B[i], x = C0.x + ux * b.dl + uz * b.lat, z = C0.z + uz * b.dl - ux * b.lat, y = b.y + Math.sin(E.t * 0.7 + b.ph) * 0.8;
        F.fly({ x, y, z, yaw, rx: -0.12 * Math.cos(E.t * 0.7 + b.ph), roll: 0.12 * Math.sin(E.t * 0.9 + b.ph), s: F.size, ph: E.t * b.f + b.ph, amp: F.flap });
      }
      F.end();
      if (!said) {
        said = true; K.witness();
        const rel = relWords(brg, bowBearing(K.boat.heading || 0));
        say(K, land.cold ? `Puffins are flying low and straight ${rel}, their beaks full of fish. Land lies that way.` : `Land birds are flying low and straight ${rel}. Land lies that way.`);
        E.outcome = 'pointed';
      }
      return fromFocus(K, C0.x, C0.z) < 700 && E.t < 90;
    },
    shift(sx, sz) { C0.x -= sx; C0.z -= sz; },
    dispose() { K.scene.remove(mesh); F.dispose(); mesh.dispose?.(); if (!E.outcome) E.outcome = 'missed'; },
  };
  return E;
}

// ---- coconuts drifting from land (Phase 12 3.1): a loose raft of green nuts across the bow, carried out from the nearest shore ----
// Said against the bow, as the birds are. A few nuts in one draw; they bob past and are left astern.
function makeCoconuts(K, c, forced) {
  const land = K.landAt(c.x, c.z); if (!land) return null;
  const vx = land.x - c.x, vz = land.z - c.z, l = Math.hypot(vx, vz) || 1, ux = vx / l, uz = vz / l;
  const brg = bearingOf(ux, uz), n = 4 + Math.floor(rand() * 4);
  const geo = new THREE.IcosahedronGeometry(0.16, 1), mat = makeToonMaterial({ color: '#6f8a3a', key: 'enc-coconut' });
  const mesh = new THREE.InstancedMesh(geo, mat, n); mesh.name = 'encounter-coconuts'; mesh.frustumCulled = false; K.scene.add(mesh);
  const at = seaPoint(c, rnd(35, 70), rnd(-10, 10));
  const N = Array.from({ length: n }, () => ({ dx: rnd(-9, 9), dz: rnd(-9, 9), ph: rand() * TAU, s: rnd(0.85, 1.15) }));
  let said = false;
  const E = {
    species: [], at, outcome: null, bearing: Math.round(brg), land: land.name || null,
    update(dt) {
      at.x -= ux * 0.25 * dt; at.z -= uz * 0.25 * dt;   // carried out from the land
      const a = mesh.instanceMatrix.array;
      for (let i = 0; i < n; i++) {
        const q = N[i], x = at.x + q.dx, z = at.z + q.dz;
        writeTRS(a, i * 16, x, K.surf(x, z) + 0.05, z, q.ph + E.t * 0.05, 0.3 * Math.sin(E.t * 1.2 + q.ph), 0.25 * Math.sin(E.t * 0.9 + q.ph), q.s);
      }
      mesh.instanceMatrix.needsUpdate = true;
      const d = fromFocus(K, at.x, at.z);
      if (!said && d < 160) {
        said = true; K.witness();
        say(K, `Green coconuts are drifting past, not long in the water. Land lies ${relWords(brg, bowBearing(K.boat.heading || 0))}.`);
        E.outcome = 'pointed';
      }
      return !(E.t > 20 && d > 400) && E.t < 240;
    },
    shift(sx, sz) { at.x -= sx; at.z -= sz; },
    dispose() { K.scene.remove(mesh); geo.dispose(); mat.dispose(); mesh.dispose?.(); if (!E.outcome) E.outcome = 'missed'; },
  };
  return E;
}

// ---- a bottle with a note: fished out alongside, read, and kept (state.g.bottles { noteId: day }) ----
export const BOTTLE_NOTES = [
  { id: 'b-chart', text: 'Whoever finds this: the reef north of the twin hills dries at low water. We learned it the hard way. Keep east of it.' },
  { id: 'b-promise', text: 'Day forty out. I promised Ada I would write every week, so here is the week. The sea is very large and I miss her.' },
  { id: 'b-wager', text: 'This bottle is a wager. If you find it, write where on the back and send it to the harbour master. I bet it went south.' },
  { id: 'b-recipe', text: 'Salt the fish the day you catch it, dry it in the wind, never in the sun. That is all my grandmother knew and she lived to ninety.' },
  { id: 'b-sorry', text: 'To the crew of the brig that pulled us out last spring: we never thanked you properly. Thank you.' },
  { id: 'b-stars', text: 'When the two bright stars of the Twins stand one above the other, you are on the line home. Trust them over the swell.' },
];
function makeBottle(K, c, forced) {
  const found = gOf(K).bottles && typeof gOf(K).bottles === 'object' ? gOf(K).bottles : {};
  const left = BOTTLE_NOTES.filter((b) => !found[b.id]), from = left.length ? left : BOTTLE_NOTES;
  const note = from[Math.min(from.length - 1, Math.floor(rand() * from.length))];
  const glass = makeToonMaterial({ color: '#3f7a52', key: 'enc-bottle' }), cork = makeToonMaterial({ color: '#b08a5a', key: 'enc-cork' });
  const root = new THREE.Group(); root.name = 'encounter-bottle';
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.24, 8), glass); body.rotation.z = Math.PI / 2 - 0.25; root.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 6), cork); neck.position.set(0.16, 0.04, 0); neck.rotation.z = Math.PI / 2 - 0.25; root.add(neck);
  root.scale.setScalar(1.6); K.scene.add(root);
  const at = seaPoint(c, rnd(50, 90), rnd(-12, 12)), drift = rand() * TAU, ph = rand() * TAU;
  let got = false;
  const E = {
    species: [], at, outcome: null, note: note.id,
    act() {
      if (got || !(nearBoat(K, at.x, at.z, 8, 2.5) || nearSwim(K, at.x, at.z, 2.5))) return null;
      return { prompt: 'E fish out the bottle', run() {
        got = true; E.outcome = 'found';
        const g = gOf(K); if (!g.bottles || typeof g.bottles !== 'object') g.bottles = {}; g.bottles[note.id] = g.day | 0 || 1;
        say(K, `There is a note in the bottle: "${note.text}"`);
        K.state.emit('bottleNote', { id: note.id, text: note.text }); K.state.emit('change');
        K.seaNote(E, 'act');
      } };
    },
    update(dt) {
      at.x += Math.sin(drift) * 0.2 * dt; at.z += Math.cos(drift) * 0.2 * dt;
      const d = fromFocus(K, at.x, at.z);
      if (d < 120) K.witness();
      root.position.set(at.x, K.surf(at.x, at.z) + 0.03, at.z); root.rotation.set(0.2 * Math.sin(E.t * 1.3 + ph), E.t * 0.1, 0.15 * Math.sin(E.t * 1.1));
      if (got) return false;
      if (!E.outcome && E.witnessed) E.outcome = 'passed';
      return !(E.t > 20 && d > 500) && E.t < 900;
    },
    shift(sx, sz) { at.x -= sx; at.z -= sz; },
    dispose() { disposeTree(root); glass.dispose(); cork.dispose(); if (!E.outcome) E.outcome = 'missed'; },
  };
  return E;
}

// ---- ice drifting from a cold coast (Phase 13 3.1): a few lumps of glacier ice across the bow, carried out from the nearest shore ----
// Said against the bow, as the coconuts are. Most of each lump is under the water; one draw for all of them.
function makeBergyBits(K, c, forced) {
  const land = K.landAt(c.x, c.z); if (!land) return null;
  const vx = land.x - c.x, vz = land.z - c.z, l = Math.hypot(vx, vz) || 1, ux = vx / l, uz = vz / l;
  const brg = bearingOf(ux, uz), n = 3 + Math.floor(rand() * 4);
  const geo = new THREE.IcosahedronGeometry(1, 0); geo.scale(1.3, 0.8, 1); geo.computeVertexNormals();
  const mat = makeToonMaterial({ color: '#dceef2', key: 'enc-bergybits' });
  const mesh = new THREE.InstancedMesh(geo, mat, n); mesh.name = 'encounter-bergybits'; mesh.frustumCulled = false; K.scene.add(mesh);
  const at = seaPoint(c, rnd(45, 90), rnd(-14, 14));
  const N = Array.from({ length: n }, () => ({ dx: rnd(-14, 14), dz: rnd(-14, 14), ph: rand() * TAU, s: rnd(0.8, 2.2), yaw: rand() * TAU }));
  let said = false;
  const E = {
    species: [], at, outcome: null, bearing: Math.round(brg), land: land.name || null,
    update(dt) {
      at.x -= ux * 0.15 * dt; at.z -= uz * 0.15 * dt;   // carried out from the land
      const a = mesh.instanceMatrix.array;
      for (let i = 0; i < n; i++) {
        const q = N[i], x = at.x + q.dx, z = at.z + q.dz;
        writeTRS(a, i * 16, x, K.surf(x, z) - 0.35 * q.s, z, q.yaw, 0.12 * Math.sin(E.t * 0.5 + q.ph), 0.1 * Math.sin(E.t * 0.4 + q.ph), q.s);
      }
      mesh.instanceMatrix.needsUpdate = true;
      const d = fromFocus(K, at.x, at.z);
      if (!said && d < 200) {
        said = true; K.witness();
        say(K, `Bergy bits are drifting past, lumps of glacier ice riding low in the water. Land lies ${relWords(brg, bowBearing(K.boat.heading || 0))}.`);
        E.outcome = 'pointed';
      }
      return !(E.t > 20 && d > 450) && E.t < 240;
    },
    shift(sx, sz) { at.x -= sx; at.z -= sz; },
    dispose() { K.scene.remove(mesh); geo.dispose(); mat.dispose(); mesh.dispose?.(); if (!E.outcome) E.outcome = 'missed'; },
  };
  return E;
}

// ---- the sea turning cold (Phase 13 3.1): once, on a voyage bound for a cold coast. Nothing to see; a line to read ----
function makeSeaCold(K, c, forced) {
  const at = { x: c.x, z: c.z };
  let said = false;
  const E = {
    species: [], at, outcome: null,
    update() {
      if (!said) { said = true; K.witness(); say(K, 'The water over the side has turned cold enough to ache, and the air with it. A cold coast is not far off.'); E.outcome = 'felt'; }
      return E.t < 3;
    },
    shift(sx, sz) { at.x -= sx; at.z -= sz; },
    dispose() { if (!E.outcome) E.outcome = 'missed'; },
  };
  return E;
}

Object.assign(MAKERS, { pod: makePod, seatrader: makeSeaTrader, derelict: makeDerelict, castaway: makeCastaway, squall: makeSquall,
  landbirds: makeLandBirds, coconuts: makeCoconuts, bottle: makeBottle, bergybits: makeBergyBits, seacold: makeSeaCold });

// ---------------------------------------------------------------------------------------------
// Phase 13 (2.3): the cold north's makers (the timetables and kinds are above, by regionKindsOf)
// ---------------------------------------------------------------------------------------------
const SILVER = new THREE.Color('#d6e0e8');
const nlife = () => { const p = regionPkg(); return p && p.id !== 'home' && p.life ? p.life : null; };

/** A small mesh builder for the lunging humpback, with a colour per vertex (col(hex) sets it for the points added after; a grid's
 *  pt(i, j) may set it as it goes): triangles are turned to face away from (or, `inward`, toward) a reference point given per
 *  triangle, so the normals light the outside of each shell; a sheet (no reference) is one face. The material is two-sided (the
 *  species models are too), so a jaw or flipper seen from behind still draws. */
function meshBits() {
  const P = [], Q = [], I = []; let cr = 1, cg = 1, cb = 1;
  const col = (c, d = null, k = 0) => { _c.set(c); if (d) _c.lerp(_c2.set(d), k); cr = _c.r; cg = _c.g; cb = _c.b; };
  const add = (x, y, z) => { P.push(x, y, z); Q.push(cr, cg, cb); return P.length / 3 - 1; };
  const tri = (a, b, c, ref, inward = false) => {
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az, vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (!ref) { I.push(a, b, c); return; }
    const cx = (ax + P[b * 3] + P[c * 3]) / 3 - ref[0], cy = (ay + P[b * 3 + 1] + P[c * 3 + 1]) / 3 - ref[1], cz = (az + P[b * 3 + 2] + P[c * 3 + 2]) / 3 - ref[2];
    const out = nx * cx + ny * cy + nz * cz >= 0;
    if (out !== inward) I.push(a, b, c); else I.push(a, c, b);
  };
  /** a grid of points rows x cols (pt(i, j) -> [x, y, z]), its quads made into triangles; ref(i) the reference point for row i */
  const grid = (rows, cols, pt, ref, inward = false, wrap = false) => {
    const id = [];
    for (let i = 0; i < rows; i++) { const r = []; for (let j = 0; j < cols; j++) { const p = pt(i, j); r.push(add(p[0], p[1], p[2])); } id.push(r); }
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < (wrap ? cols : cols - 1); j++) {
      const j1 = (j + 1) % cols, a = id[i][j], b = id[i + 1][j], c = id[i + 1][j1], d = id[i][j1], R = ref ? ref(i) : null;
      tri(a, b, c, R, inward); tri(a, c, d, R, inward);
    }
  };
  const blob = (x, y, z, r, sy = 1) => { const g = new THREE.IcosahedronGeometry(r, 0), p = g.getAttribute('position').array, b = P.length / 3; for (let k = 0; k < p.length; k += 3) add(p[k] + x, p[k + 1] * sy + y, p[k + 2] + z); for (let k = 0; k < p.length / 3; k += 3) tri(b + k, b + k + 1, b + k + 2, [x, y, z]); g.dispose(); };
  const done = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Q, 3)); g.setIndex(I); g.computeVertexNormals(); return g; };
  return { add, tri, grid, blob, done, col, get verts() { return P.length / 3; }, get tris() { return I.length / 3; } };
}
const _c2 = new THREE.Color(), _c3 = new THREE.Color();

/** The humpback as it lunges, made to its length L in the species model's frame (nose +z at 0.42 L, back +y; u is the way along it,
 *  0 at the nose and 1 at the flukes; the mouth line is y = 0). Three rigid pieces, coloured per vertex, one material:
 *    body     the upper jaw (a flat, tapering plank with its knobs, the pink palate and the dark baleen hanging from its edge), the
 *             dark back and tail, the chest under it ballooned and pale with its pleat grooves, the gullet closing the mouth's back
 *    jaw      the lower jaw: a wide bowed scoop wider than the upper jaw, dark along its lip, the pale pleated throat ballooned
 *             under it, pink inside. It turns about the hinge (z = HINGE L, y = 0) and deepens as the throat fills.
 *    flipper  one long pale flipper (near a third of the length) with its knobbly leading edge, made along +x from its root at
 *             the origin; each whale draws two, set at `shoulder(side)` (inside the body's skin, so they are attached)
 *  Also the points the water and the fish come from, in the model's frame. */
const UH = 0.30, HINGE = 0.42 - UH;
const LCOL = { dark: '#1d2128', dark2: '#2a2f37', belly: '#474c55', pale: '#e6e2d4', mottle: '#b4b6b4', pink: '#b37378', gullet: '#45202a',
  baleen: '#d2c9a6', baleen2: '#a89f80', flip: '#ebe9e0', flipEdge: '#b9bcbc', sea: '#5f97a6', froth: '#d5e6e6', fish: '#dfe6ea', gape: '#2a1218' };
export function lungeGeometry(L) {
  const prof = (X, Y, u) => { for (let k = 1; k < X.length; k++) if (u <= X[k]) return lerp(Y[k - 1], Y[k], clamp((u - X[k - 1]) / (X[k] - X[k - 1]), 0, 1)); return Y[Y.length - 1]; };
  const Z = (u) => (0.42 - u) * L, sU = (u) => clamp(u / UH, 0, 1);
  // the upper jaw from above: a long taper to a rounded tip, flat (low) all the way
  const Wr = (u) => { const s = sU(u); return 0.09 * L * (0.15 * s ** 0.4 + 0.85 * s ** 0.85); };
  const Tr = (u) => L * (0.011 + 0.054 * sU(u) ** 1.15);
  // the body behind the hinge: half width, height above the mouth line, depth below it (the chest ballooned out to u = 0.58)
  const BU = [0.30, 0.4, 0.5, 0.58, 0.7, 0.85, 0.95];
  const Wb = (u) => L * prof(BU, [0.09, 0.1, 0.098, 0.09, 0.068, 0.032, 0.014], u);
  const Tb = (u) => L * prof(BU, [0.065, 0.08, 0.082, 0.078, 0.06, 0.03, 0.012], u);
  const Bb = (u) => L * prof(BU, [0.172, 0.165, 0.13, 0.09, 0.062, 0.03, 0.012], u);
  const bal = (u) => 0.3 * (1 - sstep(0.3, 0.58, u));
  const ring = (u, t, k = 1) => { const c = Math.cos(t), s = Math.sin(t); return c >= 0 ? [Wb(u) * s * k, Tb(u) * c * k, Z(u)] : [Wb(u) * s * (1 + bal(u) * 2 * -c * Math.abs(s)) * k, Bb(u) * c * k, Z(u)]; };
  // the lower jaw: its rim a blunt U a little past the nose and wider than the upper jaw, the throat's depth under it
  const sJ = (u) => clamp((u + 0.012) / (UH + 0.012), 0, 1);
  const Wj = (u) => 0.112 * L * (1 - (1 - sJ(u)) ** 2.2) ** 0.55;
  const Dj = (u) => L * (0.05 + 0.108 * Math.sin(Math.PI / 2 * sJ(u)) ** 0.55);
  const pj = (u, t, k = 1) => [Wj(u) * (Math.sin(t) + 0.36 * Math.sin(2 * t)) * k, -Dj(u) * Math.cos(t) * k, Z(u)];
  /** pleats: one smooth skin between t0 and t1, pale cream with a little grey mottling, the `n` grooves fine lines a shade darker
   *  (`fine(u)` thins them out, toward the jaw's tip); `dark(t, u)` blends it into the back's dark skin */
  const pleats = (B, rows, uOf, t0, t1, n, pt, dark = () => 0, fine = () => 1) => {
    const cols = 3 * n + 1, w = (t1 - t0) / n;
    B.grid(rows, cols, (i, j) => {
      const u = uOf(i), k = Math.floor(j / 3), m = j % 3, t = t0 + w * (k + (m === 0 ? 0 : m === 1 ? 0.09 : 0.91));
      const h = Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1, d = dark(t, u);
      _c2.set(LCOL.pale).lerp(_c3.set(LCOL.mottle), h * h * 0.55);
      if (m === 0 && j > 0 && j < cols - 1) _c2.lerp(_c3.set(LCOL.dark), 0.14 * fine(u));
      _c2.lerp(_c3.set(m === 0 ? LCOL.dark : LCOL.dark2), d); B.col(_c2);
      return pt(u, t, 1);
    }, (i) => [0, 0, Z(uOf(i))]);
  };
  const body = meshBits();
  // the upper jaw's top: flat across, steep at the edges, rounding to the body's section at the hinge
  const NU = 18, NT = 11, uU = (i) => 0.003 + (UH - 0.003) * i / (NU - 1);
  body.grid(NU, NT, (i, j) => { const u = uU(i), t = -Math.PI / 2 + Math.PI * j / (NT - 1), e = lerp(0.5, 1, sU(u) ** 3); body.col(LCOL.dark, LCOL.dark2, Math.abs(Math.sin(t)) ** 4 * 0.8); return [Wr(u) * Math.sin(t), Tr(u) * Math.max(0, Math.cos(t)) ** e, Z(u)]; }, (i) => [0, -L, Z(uU(i))]);
  // the palate, arched up inside it (pink), and the baleen hanging from its edge, longer toward the back
  body.grid(NU, 7, (i, j) => { const u = uU(i), t = -Math.PI / 2 + Math.PI * j / 6; body.col(LCOL.pink, LCOL.gape, clamp(0.35 + sU(u) ** 1.5 * 0.65, 0, 1)); return [Wr(u) * 0.96 * Math.sin(t), Tr(u) * 0.38 * Math.cos(t), Z(u)]; }, (i) => [0, L, Z(uU(i))]);
  for (const sd of [-1, 1]) body.grid(22, 2, (i, j) => { const u = 0.03 + 0.265 * i / 21, h = L * (0.012 + 0.05 * Math.sin(Math.PI * Math.min(1, sU(u) * 0.8)) ); body.col(i % 2 ? LCOL.baleen : LCOL.baleen2); return [sd * Wr(u) * (j ? 0.86 : 0.97), j ? -h : 0.002 * L, Z(u)]; }, null);
  // the knobs (tubercles): a row down the middle of the rostrum and one along each edge, and the blowholes' low mound
  body.col(LCOL.dark2);
  for (let u = 0.03; u < 0.27; u += 0.042) for (const f of [0, -0.9, 0.9]) {
    const e = lerp(0.5, 1, sU(u) ** 3), t = Math.asin(f); body.blob(Wr(u) * f, Tr(u) * Math.cos(t) ** e, Z(u + (f ? 0.017 : 0)), L * (0.0075 + 0.0015 * Math.abs(f)), 0.75);
  }
  body.col(LCOL.dark); body.blob(0, Tr(0.24), Z(0.24), L * 0.02, 0.45);
  // the back and sides over the ballooned chest, then the whole trunk to the tail; the small fin; the flukes
  const NA = 9, uA = (i) => UH + (0.58 - UH) * i / (NA - 1), TS = 1.78;
  body.grid(NA, 13, (i, j) => { const t = -TS + 2 * TS * j / 12; body.col(LCOL.dark, LCOL.dark2, Math.abs(Math.sin(t / 2)) * 0.9); return ring(uA(i), t); }, (i) => [0, 0, Z(uA(i))]);
  const NB = 10, NR = 18, uB = (i) => 0.58 + 0.37 * i / (NB - 1);
  body.grid(NB, NR, (i, j) => { const t = TAU * j / NR; body.col(LCOL.dark, LCOL.belly, sstep(0.1, -0.7, Math.cos(t))); return ring(uB(i), t); }, (i) => [0, 0, Z(uB(i))], false, true);
  body.col(LCOL.dark);
  body.grid(2, 3, (i, j) => [0, Tb(0.66 + 0.03 * j) + (i && j === 1 ? 0.028 * L : i ? 0.004 * L : -0.01 * L), Z(0.66 + 0.03 * j + (i && j === 1 ? 0.018 : 0))], null);
  body.grid(9, 2, (i, j) => { const s = -1 + 2 * i / 8, le = Z(0.9) - 0.035 * L * s * s, te = lerp(Z(1.0) + 0.02 * L * (1 - Math.abs(s)), le, Math.abs(s) ** 4); return [s * 0.16 * L, 0, j ? te : le]; }, null);
  // the chest: pale pleats under the trunk from the hinge to the navel, ballooned
  pleats(body, NA, uA, TS, TAU - TS, 22, ring);
  // the gullet: the back of the mouth, closing the trunk's front (the lower jaw's throat tucks in under it as the jaw drops)
  body.grid(2, 19, (i, j) => { const t = TAU * j / 18; body.col(i ? LCOL.pink : LCOL.gullet, LCOL.gullet, i ? 0.35 : 0); return i ? ring(UH, t, 0.985) : [0, -0.03 * L, Z(UH) - 0.03 * L]; }, () => [0, 0, Z(UH) - L]);

  // the lower jaw (closed; the instance turns it about the hinge)
  const jaw = meshBits(), NJ = 15, uJ = (i) => -0.012 + (UH + 0.012) * (1 - (1 - i / (NJ - 1)) ** 1.5);
  // (dark like the back along the lip and round the chin, paling down the sides to the white throat under it)
  pleats(jaw, NJ, uJ, -Math.PI / 2, Math.PI / 2, 26, pj, (t, u) => Math.max(sstep(1.05, 1.42, Math.abs(t)), 0.85 * (1 - sstep(0.04, 0.3, sJ(u)))), (u) => sstep(0.05, 0.5, sJ(u)));
  // inside: a pink band under the lip, then the scoop brim-full of the sea it has taken, frothing, with herring in it
  jaw.grid(NJ, 9, (i, j) => { const u = uJ(i), t = -Math.PI / 2 + Math.PI * j / 8, c = Math.cos(t), wet = sstep(0.3, 0.6, c);
    _c2.set(LCOL.pink).lerp(_c3.set(LCOL.gape), 0.7).lerp(_c3.set((i * 5 + j * 3) % 4 === 0 ? LCOL.froth : LCOL.sea), wet * (1 - sstep(0.62, 0.9, sJ(u)))).lerp(_c3.set(LCOL.gape), sstep(0.7, 1, sJ(u))); jaw.col(_c2);
    return [Wj(u) * 0.95 * (Math.sin(t) + 0.2 * Math.sin(2 * t)), -Dj(u) * Math.min(0.82 * c, 0.24 + 0.03 * ((i * 7 + j * 3) % 3)), Z(u)]; }, (i) => [0, -L, Z(uJ(i))], true);
  jaw.col(LCOL.fish);
  for (let k = 0; k < 18; k++) { const u = 0.03 + 0.17 * ((k * 0.618) % 1), f = ((k * 0.381) % 1) * 1.2 - 0.6; jaw.blob(Wj(u) * f, -Dj(u) * 0.2, Z(u), L * 0.012, 0.45); }
  // the lip: a rounded dark roll along the rim, so the jaw's edge has thickness
  for (const sd of [-1, 1]) jaw.grid(NJ, 6, (i, j) => { const u = uJ(i), a = TAU * j / 6, r = L * 0.011 * Math.min(1, 0.35 + sJ(u) * 3); jaw.col(LCOL.dark, LCOL.dark2, 0.5 + 0.5 * Math.sin(a)); return [sd * (Wj(u) * 0.985 + r * Math.cos(a)), r * Math.sin(a), Z(u)]; }, (i) => [0, 0, Z(uJ(i))], false, true);
  jaw.col(LCOL.dark2);
  for (let u = 0.0; u < 0.28; u += 0.055) for (const sd of [-1, 1]) jaw.blob(sd * Wj(u) * 1.01, -0.004 * L, Z(u), L * 0.007, 0.8);
  for (const f of [-0.5, 0, 0.5]) jaw.blob(Wj(-0.004) * f, -Dj(-0.004) * 0.6, Z(-0.008), L * 0.007);

  // one flipper, along +x from its root: a long paddle, widest a third of the way out, knobbly along its leading (+z) edge
  const flip = meshBits(), FL = 0.31 * L, NS = 24, NC = 8;
  const fs = (i) => Math.max(0, -0.06 + 1.06 * i / (NS - 1)), fzc = (s) => -0.055 * L * s * s;
  flip.grid(NS, NC, (i, j) => {
    const s = fs(i), x = (-0.06 + 1.06 * i / (NS - 1)) * FL, k = Math.sqrt(Math.max(0, 1 - s ** 5)), ph = TAU * j / NC, cp = Math.cos(ph);
    const ch = 0.027 * L * (0.8 + 1.0 * s * (1 - s)) * k + 0.0015 * L, th = 0.0065 * L * (1 - 0.5 * s) * k + 0.0008 * L;
    flip.col(cp > 0.5 ? LCOL.flipEdge : LCOL.flip, LCOL.dark2, 1 - sstep(0.0, 0.12, s));
    return [x, th * Math.sin(ph), fzc(s) + ch * cp * (cp > 0 ? 1 + 0.13 * Math.sin(s * 24) : 1)];
  }, (i) => [(-0.06 + 1.06 * i / (NS - 1)) * FL, 0, fzc(fs(i))], false, true);

  const shoulder = (sd) => { const p = ring(0.335, sd * 1.86); return [p[0] * 0.86, p[1], p[2]]; };
  return { body: body.done(), jaw: jaw.done(), flipper: flip.done(), flipLen: FL, shoulder,
    /** the body's half width, height and depth at u (tests), and its surface */
    section: (u) => (u < UH ? { w: Wr(u), up: Tr(u), down: 0 } : { w: Wb(u) * (1 + bal(u)), up: Tb(u), down: Bb(u) }), ring,
    /** points in the model frame for the water and the fish: the upper jaw's edge and top, the lower jaw's rim, the mouth */
    edge: (u, sd) => [sd * Wr(u), 0.004 * L, Z(u)], top: (u, f) => [Wr(u) * f, Tr(u) * Math.sqrt(Math.max(0, 1 - f * f)), Z(u)],
    rim: (u, sd) => [sd * Wj(u), 0, Z(u)], mouth: (u, f) => [Wj(u) * 0.7 * f, -Dj(u) * 0.3, Z(u)] };
}
/** The lunge model's material (vertex colours, two-sided) and the water's; made once and kept (a disposed material would release
 *  its program), so the region's warm list (encounterNorthWarm) links the very programs a bout draws with. */
let LUNGE_MAT = null;
function lungeMaterial() { if (!LUNGE_MAT) { LUNGE_MAT = fxMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'encounter-lunge' }); LUNGE_MAT.emissive.setRGB(0.26, 0.26, 0.26); } return LUNGE_MAT; }
function lungeMesh(geo, n, name) {
  const m = new THREE.InstancedMesh(geo, lungeMaterial(), n);
  m.name = name; m.frustumCulled = false; m.castShadow = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < n; i++) writeHidden(m.instanceMatrix.array, i * 16);
  return m;
}

/** The north's warm list (regions/north/region.js): the lunge model's program and the water's, drawn as a bout draws them. */
let NORTH_WARM = null;
export function encounterNorthWarm() {
  if (NORTH_WARM) return NORTH_WARM;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(9).fill(1), 3));
  const body = lungeMesh(g, 1, 'encounter-lunge-warm'), W = new WaterFx({ add() {}, remove() {} }, 1); W.mesh.name = 'encounter-water-warm';
  return (NORTH_WARM = [body, W.mesh]);
}
const _mA = new THREE.Matrix4(), _mB = new THREE.Matrix4(), _mC = new THREE.Matrix4(), _mD = new THREE.Matrix4(), _mE = new THREE.Matrix4(), _arr16 = new Float32Array(16), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3();

// ---- humpbacks bubble-net feeding: a ring of bubbles rises, the herring boil inside it, the whales lunge up through it with their
// mouths open, gulls and kittiwakes pour in, then the whales blow, rest at the surface and sound. About 52 s from the bout's start.
const BN = { spiral: [0.5, 11.5], rise: 11.5, lunge: 14.8, open: [14.5, 17.5], fall: 18.6, rest: 22, dive: 40, end: 52, birds: [6, 38] };
function makeBubbleNet(K, c, forced) {
  const sp = anySpec('humpback'); if (!sp) return null;
  const L0 = nlife(), B = L0 && L0.bubbleNet;
  let bout = B ? bubbleBout(B, c.day, (c.seed >>> 0) % SLOT) : null, startClock;
  if (bout && !forced) startClock = (bout.day + bout.start / 24) * DAY_S;
  else {   // forced (debug, tests): a bout here and now, 70 m ahead
    const dx = c.onBoat ? Math.sin(c.h) : c.fx, dz = c.onBoat ? Math.cos(c.h) : c.fz;
    bout = { x: c.x + dx * 70, z: c.z + dz * 70, yaw: rand() * TAU, n: 4, start: c.hour }; startClock = K.clock() - 0.5;
  }
  const C = { x: bout.x, z: bout.z }, RR = rnd(9, 12), n = bout.n, L = sp.length;
  const herd = new Herd(K.scene, sp, n, { pose: false });
  const fx = new WaterFx(K.scene, 2600);
  // the lunging whale is its own model (lungeGeometry) from the rise to the fall; the species model swims the spiral, rests and dives
  const geo = lungeGeometry(L);
  const M = { body: lungeMesh(geo.body, n, 'encounter-lunge-body'), jaw: lungeMesh(geo.jaw, n, 'encounter-lunge-jaw'), flip: lungeMesh(geo.flipper, n * 2, 'encounter-lunge-flippers') };
  for (const k in M) K.scene.add(M[k]);
  const SH = [geo.shoulder(-1), geo.shoulder(1)];
  // each whale: where it breaks the surface, which way it faces, upright or on its side, how it holds its flippers, where it rests
  const W = [];
  for (let i = 0; i < n; i++) {
    const a = bout.yaw + i / n * TAU + rnd(-0.4, 0.4), d = RR * rnd(0.28, 0.52);   // round the net, heads out like a flower
    const side = i > 0 && rand() < 0.3;   // a lateral lunge: leaning well over on one flank as it comes up
    // each breaks the surface at its own moment and angle (30 to 60 degrees; a lateral one lower), its front third out of the water
    const pa = side ? rnd(0.72, 0.9) : rnd(0.8, 1.04), out = side ? rnd(0.44, 0.5) : rnd(0.46, 0.54);   // the jaw's hinge and the throat clear of the water
    const hi = rand() < 0.5 ? 0 : 1;   // the flipper held higher: one is raised clear of the water, the other held out low
    W.push({ lx: C.x + Math.sin(a) * d, lz: C.z + Math.cos(a) * d, yaw: a + rnd(-0.5, 0.5), side, rs: rand() < 0.5 ? 1 : -1, lean: rnd(0.45, 0.75), gape: rnd(0.54, 0.68), pa, peak: -Math.sin(pa) * (0.42 - out) * L,
      delay: i === 0 ? 0 : 0.25 + (i - 1) * 0.42 + rnd(0, 0.3), away: a, blowAt: rnd(1, 4), x: C.x + Math.sin(bout.yaw) * RR, y: -24, z: C.z + Math.cos(bout.yaw) * RR, pitch: 0, roll: 0, open: 0, puff: 0,
      raise: [0, 1].map((k) => (k === hi ? rnd(0.55, 1.05) : rnd(0.05, 0.4))), sweep: [rnd(0.05, 0.45), rnd(0.05, 0.45)], fr: [-0.3, -0.3], sh: [[0, 0, 0], [0, 0, 0]], tip: [[0, 0, 0], [0, 0, 0]],
      acc: new Float32Array(8), splashed: false, fell: false, lunging: false });
  }
  const queue = [];   // bubbles on their way up: [x, z, clock they reach the surface]
  let lastT = -1e9, emitT = 0, called = 0, lungeHeard = false, ballOn = false, accR = 0, accH = 0;
  const ball = { x: C.x, z: C.z, formed: true, boil: 1 };
  const ballSrc = (fx0, fz0, out) => { if (ballOn && out.length < 12) out.push(ball); };
  BALL_SOURCES.add(ballSrc);
  // the water's own random numbers (looks only; never the whales' paths, which stay on the bout's seeded generator)
  let cs = ((Math.round(C.x * 31) ^ Math.round(C.z * 17) ^ 0x9e3779b9) >>> 0) || 1;
  const cr = () => { cs = (cs * 1664525 + 1013904223) >>> 0; return cs / 4294967296; }, crr = (a, b) => a + cr() * (b - a);
  /** how many to make this frame at `rate` a second (the fraction is carried in the whale's or the net's counter) */
  const due = (A, k, rate, dt) => { A[k] += rate * dt; const m = Math.floor(A[k]); A[k] -= m; return m; };
  const NA = new Float32Array(4);
  const foamAt = (x, z, r, size, life, alpha = 0.85, drift = 0.5) => { const a = crr(0, TAU), q = r * Math.sqrt(cr()), px = x + Math.sin(a) * q, pz = z + Math.cos(a) * q; fx.spawn(WK.foam, px, K.surf(px, pz) + 0.07, pz, Math.sin(a) * drift * cr(), 0, Math.cos(a) * drift * cr(), size * crr(0.7, 1.25), life * crr(0.75, 1.2), alpha, 0, 0.7); };
  /** drops thrown up and out from round (x, z) */
  const crown = (m, x, y, z, r, up, outV, size = 0.06, fx0 = 0, fz0 = 0) => { for (let k = 0; k < m; k++) { const a = crr(0, TAU), o = outV * crr(0.3, 1), q = r * crr(0.6, 1.1); fx.spawn(WK.drop, x + Math.sin(a) * q, y + 0.1, z + Math.cos(a) * q, Math.sin(a) * o + fx0, up * crr(0.45, 1.1), Math.cos(a) * o + fz0, size * crr(0.6, 1.3), crr(0.7, 1.2), crr(0.5, 0.85), 9.8, 0.5, y - 0.15); } };
  const mist = (m, x, y, z, r, up, size, life, alpha = 0.5) => { for (let k = 0; k < m; k++) { const a = crr(0, TAU), q = r * cr(); fx.spawn(WK.mist, x + Math.sin(a) * q, y + crr(0, 0.6), z + Math.cos(a) * q, Math.sin(a) * crr(0, 0.8), up * crr(0.5, 1.1), Math.cos(a) * crr(0, 0.8), size * crr(0.7, 1.3), life * crr(0.7, 1.2), alpha, 1.6, 1.4); } };
  const blow = (x, z) => { const y = K.surf(x, z); mist(16, x, y + 0.5, z, 0.3, 9, 0.75, 1.7, 0.55); crown(26, x, y + 0.4, z, 0.25, 9, 0.9, 0.06); K.sound.blow(K.vol(x, z, 400)); };
  const splash = (x, z, big) => { const y = K.surf(x, z); crown(big ? 90 : 50, x, y, z, big ? 2.2 : 1.6, big ? 7 : 5, big ? 4 : 3); for (let k = 0; k < (big ? 16 : 10); k++) foamAt(x, z, big ? 3.2 : 2.4, 1.5, 3.4, 0.85, 1.2); mist(big ? 8 : 4, x, y + 0.3, z, 1.5, 2.2, 1.3, 1.5, 0.3); K.sound.splash(K.vol(x, z, 500) * (big ? 1 : 0.6)); };
  /** the water a lunging whale makes this frame: white water where its body breaks the surface, the crown of spray as it bursts
   *  up, the sheets pouring off the upper jaw's edges and the lower jaw's rim, herring spilling out of the gape */
  const water = (w, Ti, dt) => {
    const e = _mA.elements, fxx = e[8], fy = e[9], fzz = e[10], sea = K.surf(w.x, w.z);
    const zc = clamp(fy > 0.12 ? (sea - w.y) / fy : 0, -0.25 * L, 0.42 * L), wx = w.x + fxx * zc, wz = w.z + fzz * zc, outLen = 0.42 * L - zc;
    const u = (Ti - BN.lunge) / (BN.fall - BN.lunge), rising = u >= 0 && u < 0.24, up = outLen > 0.4, R = 0.11 * L;
    if (Ti < BN.lunge) { for (let m = due(w.acc, 0, 10, dt); m > 0; m--) foamAt(w.lx, w.lz, R * 1.4, 1.2, 2.6, 0.6, 0.3); return; }   // the water humps and whitens over it
    if (Ti >= BN.fall) { if (Ti < BN.fall + 1.6) for (let m = due(w.acc, 0, 14, dt); m > 0; m--) foamAt(w.x, w.z, R * 2, 1.5, 3.2, 0.75, 0.8); return; }
    for (let m = due(w.acc, 0, rising ? 36 : u < 0.6 ? 13 : 26, dt); m > 0; m--) foamAt(wx, wz, R * (rising ? 1.5 : 1.9), rising ? 1.2 : 1.5, 3, 0.85, rising ? 1.4 : 0.6);
    if (rising) { crown(due(w.acc, 1, 320, dt), wx, sea, wz, R, 8, 3.6, 0.06, fxx * 2.5, fzz * 2.5); mist(due(w.acc, 2, 22, dt), wx, sea + 0.3, wz, R * 1.2, 4.2, 1.7, 1.7, 0.34); }
    if (!up) return;
    // the sheets: off the upper jaw's two edges and its top, and off the lower jaw's rim
    const wet = 1 - sstep(0.35, 0.95, u);
    for (let m = due(w.acc, 3, 220 * wet + 14, dt); m > 0; m--) {
      const top = cr() < 0.25, uu = crr(0.02, 0.3), sd = cr() < 0.5 ? -1 : 1, p = _v3.fromArray(top ? geo.top(uu, crr(-0.9, 0.9)) : geo.edge(uu, sd)).applyMatrix4(_mA);
      if (p.y > sea + 0.25) fx.spawn(WK.drop, p.x, p.y, p.z, e[0] * sd * crr(0.1, 0.9) + crr(-0.2, 0.2), crr(-0.8, 0.3), e[2] * sd * crr(0.1, 0.9) + crr(-0.2, 0.2), crr(0.03, 0.06), crr(0.6, 1.1), crr(0.4, 0.75), 9.8, 0.25, sea - 0.1);
    }
    if (w.open > 0.15) {
      const j = _mE.elements;
      for (let m = due(w.acc, 4, 200 * wet + 16, dt); m > 0; m--) {
        const sd = cr() < 0.5 ? -1 : 1, p = _v3.fromArray(geo.rim(crr(0.0, 0.29), sd)).applyMatrix4(_mE);
        if (p.y > sea + 0.2) fx.spawn(WK.drop, p.x, p.y, p.z, j[0] * sd * crr(0.2, 1.1) + crr(-0.2, 0.2), crr(-0.6, 0.4), j[2] * sd * crr(0.2, 1.1) + crr(-0.2, 0.2), crr(0.03, 0.06), crr(0.6, 1.1), crr(0.4, 0.75), 9.8, 0.25, sea - 0.1);
      }
      // herring flicking out of the mouth
      for (let m = due(w.acc, 5, w.open > 0.4 ? 34 : 10, dt); m > 0; m--) {
        const p = _v3.fromArray(geo.mouth(crr(0.03, 0.26), crr(-1, 1))).applyMatrix4(_mE), a = crr(0, TAU), o = crr(0.8, 3.6);
        if (p.y > sea - 0.3) fx.spawn(WK.fish, p.x, Math.max(p.y, sea + 0.15), p.z, Math.sin(a) * o + fxx * 1.5, crr(2.4, 6), Math.cos(a) * o + fzz * 1.5, crr(0.04, 0.055), crr(0.8, 1.15), 1, 9.8, 0.12, sea - 0.05);
      }
    }
  };
  const E = {
    species: ['humpback', 'herring'], at: C,
    update(dt, t) {
      const T = K.clock() - startClock, first = T > lastT;
      if (T > BN.end) return false;
      ballOn = T > BN.birds[0] && T < BN.birds[1];
      const fd = Math.hypot(K.focus.x - C.x, K.focus.z - C.z);
      if (fd > 1600) return false;
      // the bubbler swims one turn of a rising spiral round the shoal, breathing out bubbles as it goes
      if (T > BN.spiral[0] && T < BN.spiral[1] + 0.2) {
        const u = clamp((T - BN.spiral[0]) / (BN.spiral[1] - BN.spiral[0]), 0, 1), a = bout.yaw + u * TAU * 1.05, y = lerp(-15, -7, u);
        const w = W[0]; w.x = C.x + Math.sin(a) * RR; w.z = C.z + Math.cos(a) * RR; w.y = y; w.yaw = a + Math.PI / 2; w.pitch = 0.08; w.roll = -0.5;
        if (first && (emitT -= dt) <= 0 && T < BN.spiral[1]) {
          emitT = 0.09;
          for (let k = 0; k < 4; k++) fx.spawn(WK.bubble, w.x + crr(-1.1, 1.1), w.y + 1 + crr(-0.4, 0.4), w.z + crr(-1.1, 1.1), crr(-0.15, 0.15), 3.2 * crr(0.85, 1.1), crr(-0.15, 0.15), crr(0.09, 0.2), -w.y / 3.2, 0.8, 0, 0.02);
          queue.push([w.x, w.z, K.clock() + -w.y / 3.2]);
        }
      }
      // bubbles reaching the surface: a lacy line of foam along the ring, with a little fizz
      const now = K.clock();
      while (queue.length && queue[0][2] <= now) { const [x, z] = queue.shift(); for (let k = 0; k < 3; k++) foamAt(x, z, 1.3, 0.85, 7, 0.8, 0.25); crown(3, x, K.surf(x, z), z, 0.8, 1.6, 0.5, 0.05); }
      // then the whole ring boils white at once, the moment before the lunge
      if (first && T > 10.5 && T < BN.lunge) for (let m = due(NA, 0, 34, dt); m > 0; m--) { const a = crr(0, TAU), r = RR + crr(-0.9, 0.9), x = C.x + Math.sin(a) * r, z = C.z + Math.cos(a) * r; foamAt(x, z, 0.5, 0.9, 2.8, 0.85, 0.4); if (m % 2) crown(2, x, K.surf(x, z), z, 0.5, 2.2, 0.6, 0.05); }
      // the herring, trapped, flick at the surface inside the ring
      if (first && T > 8 && T < BN.lunge + 0.3) for (let m = due(NA, 1, 40, dt); m > 0; m--) { const a = crr(0, TAU), r = RR * 0.78 * Math.sqrt(cr()), x = C.x + Math.sin(a) * r, z = C.z + Math.cos(a) * r, y = K.surf(x, z), b = crr(0, TAU); fx.spawn(WK.fish, x, y + 0.05, z, Math.sin(b) * crr(0.4, 1.6), crr(1.4, 3.2), Math.cos(b) * crr(0.4, 1.6), crr(0.04, 0.055), crr(0.35, 0.65), 1, 9.8, 0.1, y - 0.05); }
      if (first && called < 2 && T > (called ? 10 : 4)) { called++; K.sound.whaleCall(K.vol(C.x, C.z, 600)); }   // the feeding call
      for (let i = 0; i < n; i++) {
        const w = W[i], Ti = T - w.delay;
        if (i > 0 && Ti < BN.rise) {   // the others wait under the shoal
          const a = t * 0.15 + i * 2.1; w.x = C.x + Math.sin(a) * 6; w.z = C.z + Math.cos(a) * 6; w.y = -24; w.yaw = a + Math.PI / 2; w.pitch = 0; w.roll = 0;
        } else if (Ti >= BN.rise && Ti < BN.lunge) {   // up from below at its slant, mouth opening as it comes
          const u = (Ti - BN.rise) / (BN.lunge - BN.rise), k = u * u;
          const bx = w.lx - Math.sin(w.yaw) * 6, bz = w.lz - Math.cos(w.yaw) * 6;   // it comes up along its heading
          w.x = lerp(w.x, lerp(bx, w.lx, k), damp(3, dt)); w.z = lerp(w.z, lerp(bz, w.lz, k), damp(3, dt)); w.y = lerp(-24, w.peak - 6, k);
          w.pitch = lerp(w.pitch, w.pa, damp(3, dt)); w.roll = lerp(w.roll, w.side ? w.rs * w.lean : 0, damp(3, dt));
        } else if (Ti >= BN.lunge && Ti < BN.fall) {   // the lunge: the head and front third out, the jaw hanging open, the throat filling
          const u = (Ti - BN.lunge) / (BN.fall - BN.lunge), v = (Ti - BN.lunge) * 1.6 * Math.cos(w.pa);
          w.y = w.peak - 6 * (1 - sstep(0, 0.22, u)) - 3.5 * sstep(0.62, 1, u); w.x = w.lx + Math.sin(w.yaw) * v; w.z = w.lz + Math.cos(w.yaw) * v;
          w.pitch = w.pa * (1 - 0.35 * sstep(0.62, 1, u)); w.roll = w.side ? w.rs * w.lean : 0;
          if (!w.splashed) { w.splashed = true; if (first) for (let q = 0; q < 14; q++) foamAt(w.x, w.z, 5.5, 1.3, 7, 0.8, 1.2); if (first) K.sound.splash(K.vol(w.x, w.z, 500)); K.witness(E); }
        } else if (Ti >= BN.fall && Ti < BN.rest) {   // falling back, often onto a flank, under the foam
          const u = (Ti - BN.fall) / (BN.rest - BN.fall);
          w.y = lerp(w.y, -4.5, damp(2.5, dt)); w.pitch = lerp(w.pitch, 0.05, damp(2.2, dt)); w.roll = lerp(w.roll, w.rs * 0.9 * Math.sin(Math.PI * u), damp(3, dt));
          if (!w.fell && u > 0.15) { w.fell = true; if (first) splash(w.x + Math.sin(w.yaw) * L * 0.15, w.z + Math.cos(w.yaw) * L * 0.15, false); }
        } else if (Ti >= BN.rest && Ti < BN.dive) {   // resting at the surface, drifting apart, blowing
          const u = (Ti - BN.rest) / (BN.dive - BN.rest), bt = (Ti - BN.rest - w.blowAt) % 7.5;
          w.x += Math.sin(w.away) * 0.9 * dt; w.z += Math.cos(w.away) * 0.9 * dt; w.yaw = turnTo(w.yaw, w.away, dt * 0.4);
          w.y = lerp(w.y, -1.7 + 0.7 * Math.sin(Ti * 0.5 + i), damp(1.5, dt)); w.pitch = lerp(w.pitch, 0.05 * Math.cos(Ti * 0.5 + i), damp(2, dt)); w.roll = lerp(w.roll, 0, damp(1.5, dt));
          if (first && bt >= 0 && bt < dt * 1.01 && Ti - BN.rest > w.blowAt) blow(w.x + Math.sin(w.yaw) * L * 0.3, w.z + Math.cos(w.yaw) * L * 0.3);
          if (!E.witnessed && u < 0.9) K.witness(E);   // a late arrival still sees them at the surface
        } else if (Ti >= BN.dive) {   // flukes up and down, one by one
          const u = clamp((Ti - BN.dive - i * 1.2) / 7, 0, 1);
          w.x += Math.sin(w.yaw) * 1.6 * dt; w.z += Math.cos(w.yaw) * 1.6 * dt;
          w.y = lerp(-1.5, -26, u * u); w.pitch = -1.1 * sstep(0.05, 0.45, u);
        }
        const fl = K.ground(w.x, w.z) + 3; if (w.y < fl) w.y = fl;
        // the jaw and throat: open from just before it breaks the surface to the end of the lunge, the throat filling as it hangs
        const tO = clamp((Ti - BN.open[0]) / 0.6, 0, 1) * (1 - clamp((Ti - BN.open[1]) / 1.1, 0, 1));
        w.open = tO; w.puff = clamp((Ti - BN.lunge + 0.3) / 1.4, 0, 1) * (1 - clamp((Ti - BN.rest) / 10, 0, 1));
        herd.amp[i] = Ti >= BN.rise && Ti < BN.rest ? 0.15 : 1;
        herd.stroke(i, dt, Ti >= BN.rise && Ti < BN.rest ? 0.3 : 0.8);
        const o = i * 16;
        w.lunging = Ti >= BN.rise && Ti < BN.rest;
        if (w.lunging) {
          herd.hide(i);
          writeTRS(_arr16, 0, w.x, w.y + (WATER ? WATER.lift(w.x, w.z, w.y, L) : 0), w.z, w.yaw, w.pitch, w.roll, 1); _mA.fromArray(_arr16); _mA.toArray(M.body.instanceMatrix.array, o);
          // the jaw drops about its hinge (31 to 39 degrees: both jaws still point up out of the water) and the throat under it deepens and widens as it fills
          _mB.makeTranslation(0, 0, HINGE * L); _mC.makeRotationX(w.gape * w.open); _mB.multiply(_mC); _mC.makeScale(0.86 + 0.14 * w.puff, 0.5 + 0.5 * w.puff, 1); _mB.multiply(_mC);
          _mD.makeTranslation(0, 0, -HINGE * L); _mE.copy(_mA).multiply(_mB).multiply(_mD); _mE.toArray(M.jaw.instanceMatrix.array, o);
          // the flippers: from hanging by the flanks, out and up as it breaks the surface (one raised clear, one held out), waving a little
          const lift = sstep(BN.lunge - 0.5, BN.lunge + 0.7, Ti) * (1 - sstep(BN.fall - 0.4, BN.fall + 1.2, Ti));
          for (let s = 0; s < 2; s++) {
            const sd = s ? 1 : -1, ra = lerp(-0.35, w.raise[s] + 0.1 * Math.sin(Ti * 1.7 + s * 2 + i), lift), sw = lerp(0.9, w.sweep[s], lift); w.fr[s] = ra;
            const X = _v4.set(sd * Math.cos(ra) * Math.cos(sw), Math.sin(ra) * Math.cos(sw), -Math.sin(sw)), Zc = _v5.set(0, 0, 1); Zc.addScaledVector(X, -Zc.dot(X)).normalize();
            const Y = _v6.crossVectors(Zc, X), q = SH[s];
            _mC.set(X.x, Y.x, Zc.x, q[0], X.y, Y.y, Zc.y, q[1], X.z, Y.z, Zc.z, q[2], 0, 0, 0, 1); _mD.copy(_mA).multiply(_mC); _mD.toArray(M.flip.instanceMatrix.array, (i * 2 + s) * 16);
            const d = _mD.elements; w.sh[s][0] = d[12]; w.sh[s][1] = d[13]; w.sh[s][2] = d[14];
            w.tip[s][0] = d[12] + d[0] * geo.flipLen; w.tip[s][1] = d[13] + d[1] * geo.flipLen; w.tip[s][2] = d[14] + d[2] * geo.flipLen;
          }
          if (first && Ti > BN.lunge - 1.1 && Ti < BN.fall + 1.6) water(w, Ti, dt);
        } else {
          herd.set(i, w.x, w.y, w.z, w.yaw, w.pitch, w.roll, 1);
          writeHidden(M.body.instanceMatrix.array, o); writeHidden(M.jaw.instanceMatrix.array, o); writeHidden(M.flip.instanceMatrix.array, i * 32); writeHidden(M.flip.instanceMatrix.array, i * 32 + 16);
        }
      }
      if (T >= BN.lunge && !lungeHeard) { lungeHeard = true; K.sound.whaleCall(K.vol(C.x, C.z, 500) * 0.6); }
      for (const k in M) M[k].instanceMatrix.needsUpdate = true;
      herd.flush(); fx.update(dt, K.surf);
      if (first) lastT = T;
      return true;
    },
    dispose() {
      BALL_SOURCES.delete(ballSrc); herd.dispose(); fx.dispose();
      for (const k in M) { K.scene.remove(M[k]); M[k].dispose?.(); } geo.body.dispose(); geo.jaw.dispose(); geo.flipper.dispose();
    },
    /** Tests and the north gate: where the show is, how far on, and each whale's height, jaw and flippers (sh: each flipper's root,
     *  tip: its tip, in the world), and how much water is drawn (parts: every quad; foam: the patches lying on the sea). */
    get debug() { return { x: C.x, z: C.z, RR, n, L, T: K.clock() - startClock, ball: ballOn, whales: W.map((w) => ({ x: +w.x.toFixed(2), z: +w.z.toFixed(2), yaw: +w.yaw.toFixed(3), y: +w.y.toFixed(2), open: +w.open.toFixed(2), puff: +w.puff.toFixed(2), pitch: +w.pitch.toFixed(3), roll: +w.roll.toFixed(3), pa: +w.pa.toFixed(3), delay: +w.delay.toFixed(2), lunging: w.lunging, side: w.side,
      sh: w.sh.map((p) => p.map((v) => +v.toFixed(2))), tip: w.tip.map((p) => p.map((v) => +v.toFixed(2))) })), parts: fx.live, foam: fx.foam }; },
  };
  return E;
}

// ---- an orca pod passing through the fjord: the bull's tall fin, the cows and a calf, surfacing in turns to breathe, where the
// timetable says the pod is (the clock), so everyone sees them at the same place.
function makeOrcas(K, c, forced) {
  const sp = anySpec('orca'); if (!sp) return null;
  const L0 = nlife(), O = L0 && L0.orcaPass;
  let at = O ? orcaPassAt(O, K.clock()) : null, fake = null;
  if (!at || forced) {   // forced: a short pass from 250 m off, across the view
    const dx = c.onBoat ? Math.sin(c.h) : c.fx, dz = c.onBoat ? Math.cos(c.h) : c.fz, a = { x: c.x + dx * 120 - dz * 250, z: c.z + dz * 120 + dx * 250 };
    fake = { path: [a, { x: a.x + dz * 1400, z: a.z - dx * 1400 }], t0: K.clock() };
  }
  const where = () => {
    if (fake) { const u = (K.clock() - fake.t0) * 3.4; if (u > 1400) return null; const q = pathPoint(fake.path, u); return { x: q.x, z: q.z, dx: q.dx, dz: q.dz }; }
    return orcaPassAt(O, K.clock());
  };
  const N = (O && O.pod) || 5, herd = new Herd(K.scene, sp, N), G = shapeOf(sp);
  const A = [];
  for (let i = 0; i < N; i++) {
    const calf = i === N - 1, bull = i === 0;
    A.push({ s: bull ? 1.25 : calf ? 0.55 : rnd(0.9, 1.0), lat: calf ? 0 : rnd(-28, 28), back: bull ? rnd(0, 8) : calf ? -6 : rnd(-30, 6),
      off: calf ? 0.02 : rnd(0, 1), period: rnd(34, 42), x: 0, y: -6, z: 0, yaw: 0, pitch: 0, blown: -1, ox: 0, oz: 0, duck: 0, hop: 0 });
  }
  if (N > 2) A[N - 1].lat = A[1].lat + 3.5;   // the calf keeps to its mother's flank
  let gone = 0; const M = { fear: 0, lure: 0, ax: 0, az: 0 };
  return {
    species: ['orca'], at: { x: c.x, z: c.z },
    update(dt, t) {
      const p = where(); if (!p) return false;
      const clk = K.clock(), fd = Math.hypot(K.focus.x - p.x, K.focus.z - p.z);
      if (fd > ((O && O.reach) || 650) * 1.8) { if ((gone += dt) > 3) return false; } else gone = 0;
      this.at.x = p.x; this.at.z = p.z;
      const nx = p.dz, nz = -p.dx, yaw = Math.atan2(p.dx, p.dz);
      let up = 0;
      for (let i = 0; i < N; i++) {
        const a = A[i], ph = (clk / a.period + a.off) % 1, sway = 3 * Math.sin(clk * 0.05 + i * 1.7);
        const tx = p.x + p.dx * a.back + nx * (a.lat + sway), tz = p.z + p.dz * a.back + nz * (a.lat + sway);
        a.x = lerp(a.x || tx, tx, damp(2, dt)); a.z = lerp(a.z || tz, tz, damp(2, dt)); a.yaw = yaw + 0.05 * Math.sin(clk * 0.2 + i);
        if (ph < 0.42) {   // three breaths in a row, back and fin out, then a long dive
          const sub = ph / 0.42 * 3, f = sub % 1, k = Math.floor(sub);
          const u = 0.5 - 0.5 * Math.cos(TAU * f);   // up on a slant, the tall fin first to show and last to go, and under again, on one curve
          const y = lerp(-3, backOut(G, a.s, 0.34 * a.s), u), vy = (y - a.y) / Math.max(dt, 1e-3); a.y = lerp(a.y, y, damp(6, dt)); a.pitch = lerp(a.pitch, clamp(Math.atan2(clamp(vy, -3, 3), 3), -0.5, 0.5), damp(5, dt));
          const n3 = k + Math.floor(clk / a.period) * 3; if (f > 0.4 && f < 0.6 && a.blown !== n3 && !(a.duck > 0.35)) { a.blown = n3; herd.blow(i); K.sound.blow(K.vol(a.x, a.z, 350) * 0.5); }
          if (a.y > -1.3) up++;
        } else { a.y = lerp(a.y, -6, damp(1, dt)); a.pitch = lerp(a.pitch, 0, damp(2, dt)); }
        // a boat lying quiet draws them: they pass closer, and now and then one stands up in the water for a look at her; one bearing down makes them bear away and stay lower
        boatsAbout(K, a.x + a.ox, a.z + a.oz, 140, M); { const g = 14 * M.fear - 26 * M.lure * sstep(9, 26, Math.hypot(a.x + a.ox - K.boat.position.x, a.z + a.oz - K.boat.position.z)); a.ox = lerp(a.ox, M.ax * g, damp(0.2, dt)); a.oz = lerp(a.oz, M.az * g, damp(0.2, dt)); a.duck = lerp(a.duck, M.fear, damp(0.6, dt)); }
        const turn = Math.floor(clk / a.period + a.off), hw = i < N - 1 && a.s < 1.2 && hash01(turn, i, 77) < 0.5 && M.lure > 0.15 ? sstep(0.52, 0.62, ph) * (1 - sstep(0.74, 0.84, ph)) : 0; a.hop = lerp(a.hop, hw, damp(4, dt));
        const fl = K.ground(a.x, a.z) + 2; if (a.y < fl) a.y = fl;
        const px = a.x + a.ox, pz = a.z + a.oz, hopY = -0.42 * G.z[0] * a.s; let hy = a.yaw; if (a.hop > 0.01) hy += wrapA(Math.atan2(K.boat.position.x - px, K.boat.position.z - pz) - a.yaw) * a.hop;
        herd.stroke(i, dt, 1 - 0.6 * a.hop); herd.set(i, px, Math.max(lerp(a.y - 2.2 * a.duck, hopY, a.hop), Math.min(a.y, fl)), pz, hy, lerp(a.pitch, 1.35, a.hop), 0, a.s);
      }
      if (up && fd < 400) K.witness();
      if (K.camera.position.y < -1 && fd < 120 && rand() < dt / 6) K.sound.whistle(0.5);
      herd.flush();
      return true;
    },
    dispose() { herd.dispose(); },
    get debug() { const p = where(); return { pod: p ? { x: p.x, z: p.z } : null, animals: A.map((a) => ({ x: +a.x.toFixed(1), y: +a.y.toFixed(2), z: +a.z.toFixed(1), s: a.s })) }; },
  };
}

// ---- harbour and grey seals hauled out on the Skerries' ledges: lying on the rock, heads up now and then; they slip into the water
// when someone comes close, bob upright watching from the water ("bottling"), circle a diver, and haul out again when left alone.
function makeSeals(K, c, forced) {
  const L0 = nlife(), H = L0 && L0.haulouts; if (!H) return null;
  const reach = (H.reach ?? 380) + 250;
  let ledges = H.ledges.filter((q) => Math.hypot(q.x - c.x, q.z - c.z) < reach);
  if (!ledges.length && forced) { const q = ledgeNear(H, c.x, c.z, 1e9); if (q) ledges = [q]; }
  if (!ledges.length) return null;
  const hs = anySpec('seal'), gs = anySpec('greyseal') || hs; if (!hs) return null;
  const seals = [];
  for (const q of ledges) {
    // haul-out spots: low dry rock on and round the ledge, nearest the ledge first
    const spots = [];
    for (const lo of [0.6, 0.25]) for (let k = 0; k < 400 && spots.length < 10; k++) {   // (over the highest springs first)
      const a = k * 2.39996, r = Math.sqrt(k) * 1.1; if (r > q.r + 10) break;
      const x = q.x + Math.sin(a) * r, z = q.z + Math.cos(a) * r, g = K.ground(x, z);
      if (g < lo || g > 3.2) continue;
      const sl = Math.hypot(K.ground(x + 1, z) - K.ground(x - 1, z), K.ground(x, z + 1) - K.ground(x, z - 1)) / 2;
      if (sl < 0.6 && spots.every((s) => Math.hypot(s.x - x, s.z - z) > 2.6)) spots.push({ x, y: g, z });
    }
    const kinds = [...Array(q.harbour || 0).fill(0), ...Array(q.grey || 0).fill(1)];
    kinds.forEach((g, j) => {
      const s = spots[j] || null, a = q.heading + rnd(-0.9, 0.9), off = { x: q.x + Math.sin(a) * (q.r + rnd(10, 22)), z: q.z + Math.cos(a) * (q.r + rnd(10, 22)) };
      seals.push({ grey: !!g, q, home: s, water: off, st: s ? 'out' : 'bottle', x: s ? s.x : off.x, y: s ? s.y + 0.15 : -0.5, z: s ? s.z : off.z,
        yaw: s ? q.heading + Math.PI + rnd(-0.8, 0.8) : rnd(0, TAU), pitch: 0, roll: 0, ph: rnd(0, TAU), tm: rnd(4, 12), calm: 0, path: null });
    });
  }
  const env = { hx: 0, hz: 0, hy: -2, R: 6, floor: (x, z) => K.ground(x, z) - TIDE.y, who: null, goal: null, fear: null }, goal = { x: 0, y: -0.4, z: 0, v: 1.6 };
  const nH = seals.filter((s) => !s.grey).length, nG = seals.length - nH;
  const herdH = nH ? new Herd(K.scene, hs, nH) : null, herdG = nG ? new Herd(K.scene, gs, nG) : null;
  seals.forEach((s) => { s.herd = s.grey ? herdG : herdH; });
  { let ih = 0, ig = 0; for (const s of seals) s.i = s.grey ? ig++ : ih++; }
  let barkT = 4;
  for (const s of seals) { s.r = newRest(s.ph); s.z0 = s.grey ? 0.92 + 0.2 * restHash(s.ph, 9) : 0.86 + 0.26 * restHash(s.ph, 9); }   // (no two the same size)
  const lie = (s, dt, go, watch = null) => { restStep(s.r, false, s.herd.sp.length * s.z0, dt, watch, go); restOn(K, s.herd, s.i, s, dt, s.r, s.z0); };
  /** The way from a spot down to the water: along the ledge's lee bearing until the ground is under water (or 25 m). */
  const toWater = (s) => { for (let d = 2; d < 25; d += 1) { const x = s.x + Math.sin(s.q.heading) * d, z = s.z + Math.cos(s.q.heading) * d; if (K.ground(x, z) < TIDE.y - 0.6) return { x, z }; } return { x: s.water.x, z: s.water.z }; };
  return {
    species: nG ? ['seal', 'greyseal'] : ['seal'], at: { x: ledges[0].x, z: ledges[0].z },
    update(dt, t) {
      const P = K.player.position, aboard = K.onBoat(), F = aboard ? K.boat.position : P, inW = K.player.mode === 'swim' || K.player.mode === 'dive';
      let dMin = Infinity; for (const q of ledges) dMin = Math.min(dMin, Math.hypot(K.focus.x - q.x, K.focus.z - q.z));
      if (dMin > reach + 150) return false;
      if (dMin < 170) K.witness();
      const scare0 = aboard ? 30 : inW ? 18 : 15;   // a boat, a swimmer, someone walking on the rocks
      for (const s of seals) {
        const dP = Math.hypot(F.x - s.x, F.z - s.z), scare = scare0 * (0.7 + 0.55 * (s.ph * 7.7 % 1));   // (some are bolder: they go one after another, not all at a word)
        s.tm -= dt;
        if (s.st === 'out') {
          lie(s, dt, 0, dP < scare * 2.2 ? bearing(s, F) : null); { const v = s.r.step * s.r.push, back = Math.hypot(s.x - s.home.x, s.z - s.home.z) > 0.9; s.yaw = back && v > 0 ? turnTo(s.yaw, Math.atan2(s.home.x - s.x, s.home.z - s.z), dt * 0.8) : s.yaw + s.r.turn * dt; s.x += Math.sin(s.yaw) * v * dt; s.z += Math.cos(s.yaw) * v * dt; }
          s.herd.amp[s.i] = 0.12; s.herd.stroke(s.i, dt, 0.12);
          if (dP < scare) { s.st = 'slide'; s.path = toWater(s); s.calm = 0; }
        } else if (s.st === 'slide') {   // galumph down to the water and slip in
          const ex = s.path.x - s.x, ez = s.path.z - s.z, d = Math.hypot(ex, ez);
          s.yaw = turnTo(s.yaw, Math.atan2(ex, ez), dt * 2.2); { const v = 1.7 * s.r.push * dt * sstep(1.6, 0.5, Math.abs(wrapA(Math.atan2(ex, ez) - s.yaw))); s.x += ex / (d || 1) * v; s.z += ez / (d || 1) * v; }
          lie(s, dt, 1.7);   // a heave: chest up and flippers forward, then the hind end drawn after it
          s.herd.amp[s.i] = 0.5; s.herd.stroke(s.i, dt, 1.5);
          if (d < 1 || K.ground(s.x, s.z) < TIDE.y - 0.8) { s.st = 'swim'; s.tm = rnd(3, 6); K.water.splash(s.x, s.z, 0.32, 3.6); K.sound.splash(K.vol(s.x, s.z, 160) * 0.6); }
        } else if (s.st === 'swim' || s.st === 'bottle' || s.st === 'home') {
          // in the water it lives its own way (sealswim.js); off the ledges it mostly hangs upright, head out, watching whoever is about
          const near = inW && dP < 30; landPose(s.herd, s.i, dt, 0, null); let b = s.b;
          if (!b) { b = s.b = newSwimmer(1 + Math.floor(s.ph * 1e5) + s.i, s.herd.sp.length * s.z0, 1.3, 4.6, false); b.y = -0.5; b.yaw = s.yaw; b.act = 'swim'; b.at = s.st === 'bottle' ? 0 : 3; } b.x = s.x; b.z = s.z;
          env.goal = env.who = null; env.hx = near ? P.x : s.water.x; env.hz = near ? P.z : s.water.z; env.hy = near ? clamp(P.y, -10, -1.2) : -2; env.R = near ? 7 : 5;
          if (s.st === 'home') { const w = s.way ??= toWater({ ...s.home, q: s.q, water: s.water }); goal.x = w.x; goal.z = w.z; env.goal = goal; if (Math.hypot(w.x - s.x, w.z - s.z) < 1.5) { s.st = 'climb'; s.way = null; } }
          else if (near) { env.who = P; s.watch = 6; if (b.up) { b.up = 0; b.at = 0; } }
          else if ((s.watch = (s.watch ?? rnd(2, 9)) - dt) <= 0) {   // up it comes, and looks at whoever it is
            if (s.watch < -14 - 8 * s.z0) { s.watch = rnd(6, 14); const a = rnd(0, TAU), wx = s.q.x + Math.sin(a) * (s.q.r + rnd(10, 24)), wz = s.q.z + Math.cos(a) * (s.q.r + rnd(10, 24)); if (K.ground(wx, wz) < TIDE.y - 2) s.water = { x: wx, z: wz }; }
            else if (b.act !== 'breath') { if (!b.up || b.act !== 'bottle') { b.act = 'bottle'; b.shy = 1; b.t = 0; b.up = 1; } b.at = 40; b.air = Math.max(b.air, 20); b.see = dP < 160 ? F : null; }
          } else if (b.up) { b.up = 0; b.see = null; b.at = 0; }
          const x0 = s.x, z0 = s.z; swimStep(b, dt, env); s.st = s.st === 'home' || s.st === 'climb' ? s.st : b.act === 'bottle' ? 'bottle' : 'swim';
          { const fl = K.ground(b.x, b.z) - TIDE.y + 0.35; if (fl > -0.5 && s.st !== 'home' && s.st !== 'climb') { b.x = x0; b.z = z0; b.v *= Math.exp(-3 * dt); b.tx = s.water.x; b.tz = s.water.z; if (b.act === 'circle') { b.act = 'swim'; b.at = 2; } } if (b.y < fl) b.y = Math.min(fl, 0); }
          s.x = b.x; s.y = b.y; s.z = b.z; s.yaw = b.yaw; s.pitch = b.pitch; s.roll = b.roll;
          s.calm = dP > 70 ? s.calm + dt : 0;
          if (s.home && (s.st === 'swim' || s.st === 'bottle') && s.calm > 25 && !near) s.st = 'home';
          if (s.st !== 'climb') { s.herd.swimmer(s.i, b, dt, s.z0); continue; }
          s.b = null;
        } else if (s.st === 'climb') {   // hauling out: up the rock to its own spot
          const ex = s.home.x - s.x, ez = s.home.z - s.z, d = Math.hypot(ex, ez);
          s.yaw = turnTo(s.yaw, Math.atan2(ex, ez), dt * 2.5); s.x += ex / (d || 1) * 0.9 * s.r.push * dt; s.z += ez / (d || 1) * 0.9 * s.r.push * dt;
          lie(s, dt, 0.9);
          s.herd.amp[s.i] = 0.5; s.herd.stroke(s.i, dt, 1.2);
          if (d < 0.6) { s.st = 'out'; s.yaw = s.q.heading + Math.PI + rnd(-0.6, 0.6); }
          if (dP < scare) { s.st = 'slide'; s.path = toWater(s); }
        }
        s.herd.set(s.i, s.x, s.y, s.z, s.yaw, s.pitch, s.roll, s.z0);
      }
      if ((barkT -= dt) <= 0) { barkT = vrnd(5, 12); const s = seals[(Math.random() * seals.length) | 0]; K.sound.bark(K.vol(s.x, s.z, 160) * 0.45); }
      herdH?.flush(); herdG?.flush();
      return true;
    },
    dispose() { herdH?.dispose(); herdG?.dispose(); },
    get debug() { return { ledges: ledges.map((q) => q.id), seals: seals.map((s) => ({ grey: s.grey, st: s.st, x: +s.x.toFixed(1), y: +s.y.toFixed(2), z: +s.z.toFixed(1) })) }; },
  };
}
Object.assign(MAKERS, { bubblenet: makeBubbleNet, orcas: makeOrcas, seals: makeSeals });

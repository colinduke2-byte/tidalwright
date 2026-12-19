// Tidewright sea caves (Phase 8, agent caves): White arch (Gullhaven), Shell passage (Palm Ring), Black seam (Emberpeak) and
// Deep sill (Whalebone). Text, animals, finds, tide windows and dangers are from docs/drafts/phase8-caves-bays-storms.md section 1
// and the lead's notes on it.
//
//   const caves = createSeaCaves({ scene, world, state, player, boat, yard, weather, ui, journal });   // after places.js (ui = isle.ui)
//   caves.update(dt, t, focus)       once per frame: streams the rock in and out, the animals, drips and light, the gates and messages
//   caves.boatGround(x, z)           chained into the boat's groundAt: the rock, and the mouth of a cave the boat may not enter now
//   caves.collide(p, r)              chained into player.collide and world.reefCollide: the rock, and a swimmer's mouth gate
//   caves.solidAt(x, y, z)           chained into cam.solidAt
//   caves.places                     [{ id, name, kind, x, z, found }] for the map and the journal; caves.onFind(fn)
//   fitOf(C, tier)                   pure: can this boat ever go in? { ok, why: 'swim' | 'width' | 'head' | 'sill' | null, text }
//   gateOf(C, tier, tide, swell)     pure: may she (or a swimmer: tier -1) go in now? { open, why, text }
//   clearAt(C, u)                    pure: the roof's height above mean sea, u m from the centre line (the profile every check uses)
//   caveGround(x, z, h)              the cave floors, put into the ground at import (terrain.js addGroundMod)
//
// How a cave is built. Each cave is a rock buttress standing in the shallow water at the foot of the island's shore: a rounded
// mass of pale limestone or black basalt (a signed distance field meshed by poi-sdf.js), with a passage hollowed out of it along
// the shore and a chamber at its end (Shell passage runs right through into Pale basin, lagoons.js). The passage has one
// profile: upright walls W m either side of the centre line up to `spring`, then a half ellipse `rise` m high. The hollow in the
// rock is that profile made a little larger with noise (never smaller), so every headroom and width check made on the profile
// holds for the rock you see. The water does not rise with the tide (tides.js), so the tide rules are rules: a boat whose mast
// would meet the roof at the top of the window, or whose keel would touch the sill at its bottom, is never let in, and the mouth
// stops a boat outside the window. The boat feels the walls through boatGround (the rock at the waterline, with her half beam
// to spare) and the mouth gate; a swimmer feels the rock through collide.
// Save: state.g.caves = { finds: { id: day } }; the places found go in state.g.found ('place:cave-<id>'), like places.js.
import { isPlainPrompt } from './prompts.js';   // the one list of plain prompts (Phase 14)
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { addGroundMod } from './terrain.js';
import { meshSDF, pushOut, noise3, fbm3, sdEllipsoid, sdCapsule, smin, ssub, rockMaterial } from './poi-sdf.js';
import * as PP from './poi-props.js';
import { TIERS, tierOf } from './shipyard.js';
import { BOATS as ROOMS } from './mangroves.js';
import { tideHeight, gameHours, hoursUntilBelow } from './tides.js';
import { speciesById, buildSpeciesMesh, ALL_SPECIES } from './sealife.js';
import { sfx } from './sfx.js';
import { audio } from './audio.js';
import { hookInteract } from './nightfish.js';
import { homeHooks } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// =============================================================================================
// Every number in one table (the economy agent tunes the rewards)
// =============================================================================================
export const CAVES_TUNING = {
  show: 650, drop: 800,        // m: a cave's rock is built when the focus comes this close and dropped past `drop`
  cell: 0.7,                   // m: the rock mesh's cell
  heelDeg: 8,                  // the most a boat leans while she is rowed in: her mast top swings out by mastH x sin(this)
  head: 0.5,                   // m kept between the mast top and the roof (the swell allowance shipyard.js gives with mastH)
  side: 0.35,                  // m kept clear each side of the water a boat needs rowed (her room, mangroves.js BOATS)
  keel: 0.2,                   // m of water kept under her keel over the sill
  swellPerWave: 1.0,           // weather.state.wave is 1 on a flat sea; the swell at a mouth is (wave - 1) x this, in metres
  swimHead: 0.7,               // m of air a swimmer needs under a roof
  boatPad: 1.0,                // m: the boat's centre line keeps this far off the rock (about half the dinghy's beam and her oar blades)
  reward: { 'white-arch': 120, 'shell-passage': 120, 'black-seam': 180, 'deep-sill': 150 },   // coins for a find, once
  reach: 3.0,                  // m: how close E works at a find
  echo: { delay: 0.3, repeats: 3, fall: 0.45, gain: 0.35 },   // the far wall answering an oar or a stroke
  drip: [2.2, 5.5],            // s between drips in a chamber
};

// =============================================================================================
// The caves (the draft, section 1)
// =============================================================================================
// x, z: the middle of the mouth at the waterline; a: the bearing of the passage going in (radians, 0 = +z, as boat.heading);
// land: +1 when the island is on the right of someone looking in (u > 0), -1 on the left. Placed on the islands' real
// coast with tests/caves/probe.mjs site mode and checked in the game (tests/caves/play.mjs).
// len: the passage, mouth to chamber (or to the far opening, through: true). W, spring, rise: the profile. floor: the
// passage floor, m. sill: { at, top } the sill `at` m in, its crest `top` m from mean sea (the tide rule; the floor under it is
// floor, so the water never really strands a boat). chamber: { at, rx, ry, rz, cy } an ellipsoid hall, `at` m in.
// tide: [lo, hi] the window the draft gives (m, tides.js heights). swell: the most swell (m) at which it is open.
// top: the rock's height; sea, back: its wall thickness on the sea side and against the island.
export const CAVES = [
  { id: 'white-arch', name: 'White arch', isle: 'cliffs', by: 'boat', rock: 'lime',
    x: -2045.9, z: -3303.3, a: 3.1, land: -1,
    len: 22, W: 3.6, spring: 3.4, rise: 3.2, floor: -2.2, sill: { at: 3, top: -0.9 },
    chamber: { at: 30, rx: 8.5, ry: 6.5, rz: 10, cy: 1.5 }, tide: [-0.3, 0.5], swell: 0.1, top: 15, sea: 6, back: 14,
    crack: { at: 32, u: 2 },
    entry: 'A dinghy fits at mid-tide, when there is water over the sill and no swell at the mouth.',
    inside: 'The pale limestone walls turn grey where the water reaches them. Each oar stroke comes back from the far wall a moment later.',
    animals: 'Glassy sweepers hang in the shade, squirrelfish shelter under a ledge, and a Caribbean spiny lobster shows its antennae from a crack.',
    danger: 'Swell can lift the dinghy into the roof, so wait outside if the water is rising and falling against the sill.',
    find: { s: 33, u: 1, side: -1, y: 1.6, title: 'A Tavari tide marker', text: 'A shallow cut beside the outline of an oar blade.', carve: 'tide-oar' },
    life: [{ ids: ['glassysweeper'], n: 16, kind: 'school', s: 31, u: -2, y: -1.0, r: 2.2 },
      { ids: ['squirrelfish'], n: 3, kind: 'hover', s: 27, u: 2.6, y: -1.4, r: 0.8 },
      { ids: ['spinylobster'], n: 1, kind: 'den', s: 24, u: -2.9, y: -1.9, r: 0 }] },
  { id: 'shell-passage', name: 'Shell passage', isle: 'atoll', by: 'boat', rock: 'lime', through: true, lagoon: 'pale-basin',
    x: 2131.2, z: -1118.5, a: -2.414, land: 0,
    len: 30, W: 3.5, spring: 3.4, rise: 3.95, floor: -1.6, sill: { at: 15, top: -0.6 },
    chamber: null, tide: [0.45, 1.2], swell: 0.25, top: 9, sea: 7, back: 7, crack: null,
    entry: 'A shallow dinghy fits near high water once the flow through the arch has eased. The far opening is visible from the mouth.',
    inside: 'Sand shows pale beneath the boat, and light from the lagoon shifts across the low limestone roof. The wash hisses softly over the sand.',
    animals: 'A royal gramma holds beneath the roof, a banded coral shrimp stands at a crack, and a spotted moray rests with its head in view.',
    danger: 'The falling tide can leave the dinghy on the sill, so turn back while the sill is still covered.',
    find: { s: 12, u: 1, side: 1, y: 1.3, title: 'A carving of a dinghy', text: 'A shallow carving of a dinghy with its oars laid lengthways across the thwarts.', carve: 'dinghy' },
    life: [{ ids: ['royalgramma'], n: 3, kind: 'hover', s: 18, u: 1.8, y: -0.5, r: 0.5 },
      { ids: ['bandedshrimp'], n: 2, kind: 'den', s: 10, u: -2.8, y: -0.8, r: 0 },
      { ids: ['moray'], n: 1, kind: 'den', s: 22, u: 2.9, y: -1.2, r: 0 }] },
  { id: 'black-seam', name: 'Black seam', isle: 'volcano', by: 'swim', rock: 'basalt',
    x: -2917.3, z: 1414.6, a: 3.085, land: -1,
    len: 14, W: 1.3, spring: 0.55, rise: 0.75, floor: -2.6, sill: null,
    chamber: { at: 20, rx: 3.2, ry: 4.0, rz: 6.5, cy: 0.4 }, tide: [-1.3, -0.35], swell: 0.08, top: 13, sea: 5, back: 12,
    pool: { at: 22, r: 2.0 },   // the daylight pool: the chamber's roof is open to the sky here
    entry: 'Swim in near low water on a calm day, when the mouth stays open above the surface. No room for a dinghy; the route ends at a daylight pool.',
    inside: 'A seam in the dark volcanic rock opens into a narrow chamber. Water drips from a joint overhead and rings against the still pool.',
    animals: 'Atlantic bigeyes hold in the deeper shade, a green moray watches from a hole, and a sculptured slipper lobster rests flat beneath a shelf.',
    danger: 'Swell can drive a swimmer against the narrow walls, so leave the cave for another day if wash pulses through the mouth.',
    noBoat: 'Black seam has no room for a dinghy. Swim in near low water on a calm day.',
    find: { s: 18, u: 0, side: 1, y: 1.4, title: 'Tavari bone net needles', text: 'A clay jar wedged above the usual wash holds a bundle of Tavari bone net needles.', jar: true },
    life: [{ ids: ['atlbigeye'], n: 4, kind: 'hover', s: 21, u: -1.2, y: -1.4, r: 1.0 },
      { ids: ['greenmoray'], n: 1, kind: 'den', s: 11, u: 1.5, y: -1.3, r: 0 },
      { ids: ['Sculptured slipper lobster', 'slipperlobster'], n: 1, kind: 'den', s: 19, u: 2.4, y: -2.4, r: 0 }] },
  { id: 'deep-sill', name: 'Deep sill', isle: 'whalebone', by: 'swim', rock: 'lime', grey: true,
    x: 540.7, z: 5890.9, a: -2.993, land: -1,
    len: 4, W: 2.6, spring: 1.4, rise: 1.6, floor: -5.5, sill: { at: 0, top: -2.0 },
    chamber: { at: 9, rx: 4.5, ry: 3.2, rz: 5.5, cy: -0.4 }, tide: [-0.4, 0.4], swell: 0.08, top: 12, sea: 6, back: 12,
    rocks: { from: -26, to: -16, half: 16 },   // the outer rocks across the approach: no way through for a boat
    plug: 1.5,                                  // m in from the mouth: a swimmer goes no further (the lead's note)
    entry: 'A dinghy cannot get past the outer rocks. Swim to the mouth near mid-tide on a swell-free day, then dive briefly to see the submerged sill from the seaward side.',
    inside: 'The roof stays above water at the entrance, but the floor drops into a shaded pocket. Even a little wash knocks hollowly against the back wall.',
    animals: 'A blackbar soldierfish holds beside the shaded wall, a Caribbean spiny lobster backs into rubble, and a long-spined sea urchin fills a crack near the lip.',
    danger: 'Surge can stir up sand and hide the way out, so inspect the carving from open water without passing beneath the submerged rock.',
    noBoat: 'A dinghy cannot get past the outer rocks. Swim to the mouth of Deep sill instead.',
    find: { s: -0.6, u: 0, side: 0, y: -2.6, title: 'A turning knot', text: 'The seaward face of the sill carries a small turning knot beside three worn tide cuts.', carve: 'knot', under: true },
    life: [{ ids: ['Blackbar soldierfish'], n: 2, kind: 'hover', s: 3, u: -2.0, y: -2.2, r: 0.6 },
      { ids: ['spinylobster'], n: 1, kind: 'den', s: -1.5, u: 2.2, y: -4.4, r: 0 },
      { ids: ['longspineurchin'], n: 2, kind: 'den', s: -0.4, u: -1.6, y: -2.3, r: 0 }] },
];
export const CAVE_BY = Object.fromEntries(CAVES.map((C) => [C.id, C]));
export const SWIM = -1;   // gateOf's tier for a swimmer
/** The first of these the game has (an id, or a species' name as the field guide shows it), or null. A species the species agent
 *  adds later (the Schoolmaster, a Blackbar soldierfish) shows up here by its name as soon as it is in species/. */
export function speciesFor(list) {
  for (const k of list) {
    const a = speciesById(k); if (a) return a;
    const n = String(k).toLowerCase(), b = ALL_SPECIES.find((sp) => String(sp.name).toLowerCase() === n); if (b) return b;
  }
  return null;
}

// =============================================================================================
// Pure rules (node tests read these)
// =============================================================================================
/** The local frame: s along the passage (0 at the mouth, + going in), u across it (+ to the right looking in). */
export function frameOf(C) { return { fx: Math.sin(C.a), fz: Math.cos(C.a), rx: Math.cos(C.a), rz: -Math.sin(C.a) }; }
export function localOf(C, x, z, out = { s: 0, u: 0 }) {
  const dx = x - C.x, dz = z - C.z, sa = Math.sin(C.a), ca = Math.cos(C.a);
  out.s = dx * sa + dz * ca; out.u = dx * ca - dz * sa; return out;
}
export function worldOf(C, s, u, out = { x: 0, z: 0 }) {
  const sa = Math.sin(C.a), ca = Math.cos(C.a);
  out.x = C.x + sa * s + ca * u; out.z = C.z + ca * s - sa * u; return out;
}
/** The roof's height above mean sea u m off the centre line (-Infinity outside the walls). */
export function clearAt(C, u) { const k = Math.abs(u) / C.W; return k >= 1 ? -Infinity : C.spring + C.rise * Math.sqrt(1 - k * k); }
/** What a boat needs: the water she is rowed in (room), her mast top, her keel. */
export function needOf(tier) {
  const T = TIERS[tier]; if (!T) return null;
  const R = ROOMS[tier], ground = T.tune && T.tune.ground != null ? T.tune.ground : T.draught;
  return { name: T.name.toLowerCase(), room: R ? R.room : T.beam + 2, beam: T.beam, mastH: T.mastH, ground };
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** How far off the centre line her centre may go in the passage: her room (oars out) and the margin inside the walls. */
export function laneOf(C, tier) { const N = needOf(tier); return N ? Math.max(0, C.W - N.room / 2 - CAVES_TUNING.side) : 0; }
/** What she keeps off the rock with her centre line (boatGround): her room in a passage, her half beam elsewhere. */
export function padOf(tier, inPassage) { const N = needOf(tier); if (!N) return CAVES_TUNING.boatPad; return inPassage ? N.room / 2 + CAVES_TUNING.side : Math.max(CAVES_TUNING.boatPad, N.beam / 2 + 0.4); }
/** Can this boat ever enter? Checked against the profile at the worst tide in the window. */
export function fitOf(C, tier) {
  const N = needOf(tier), K = CAVES_TUNING;
  if (!N) return { ok: false, why: 'swim', text: 'No boat.' };
  if (C.by === 'swim') return { ok: false, why: 'swim', text: C.noBoat };
  if (N.room + 2 * K.side > 2 * C.W) return { ok: false, why: 'width', text: `${C.name} is ${(2 * C.W).toFixed(1)} m wide at the water and the ${N.name} needs ${N.room.toFixed(1)} m with her oars out. Take the dinghy.` };
  // the mast top, heeled, from the edge of the lane her centre line may use (laneOf) at the top of the tide window
  const heel = K.heelDeg * Math.PI / 180, top = N.mastH * Math.cos(heel) + K.head, off = laneOf(C, tier) + N.mastH * Math.sin(heel);
  if (clearAt(C, off) - C.tide[1] < top) return { ok: false, why: 'head', text: `The roof of ${C.name} is too low for the ${N.name}'s mast. Take the dinghy.` };
  if (C.sill && C.tide[0] - C.sill.top < N.ground + K.keel) return { ok: false, why: 'sill', text: `The ${N.name} draws too much water for the sill of ${C.name}. Take the dinghy.` };
  return { ok: true, why: null, text: '' };
}
/** The swell at a mouth from the weather (metres). */
export function swellOf(weather) { const w = weather && weather.state ? weather.state.wave : 1; return Math.max(0, ((w ?? 1) - 1) * CAVES_TUNING.swellPerWave); }
/** May this boat (tier) or a swimmer (SWIM) go in now? */
export function gateOf(C, tier, tide, swell) {
  if (tier !== SWIM) { const f = fitOf(C, tier); if (!f.ok) return { open: false, why: f.why, text: f.text }; }
  else if (C.plug != null) { /* Deep sill: the mouth is for looking, never for passing (the lead's note) */ }
  if (swell > C.swell) return { open: false, why: 'swell', text: tier === SWIM ? `Wash is pulsing through the mouth of ${C.name}. Leave it for a calmer day.` : `Swell is rising and falling against the sill of ${C.name}. Wait outside until it settles.` };
  if (tide < C.tide[0]) return { open: false, why: 'low', text: tier === SWIM ? `The tide is too low at ${C.name}.` : `There is not enough water over the sill of ${C.name} yet. Come back nearer ${C.tide[0] > 0.3 ? 'high water' : 'mid-tide'}.` };
  if (tide > C.tide[1]) return { open: false, why: 'high', text: tier === SWIM ? `The sea fills the mouth of ${C.name}. Come back nearer low water.` : `The tide is too high for the roof of ${C.name}. Come back when it has fallen.` };
  return { open: true, why: null, text: '' };
}

// =============================================================================================
// The rock (signed distance: < 0 inside the rock)
// =============================================================================================
const _l = { s: 0, u: 0 };
/** The hollow's distance in the (u, y) profile, before the noise that only enlarges it. */
function profD(C, u, y) {
  const au = Math.abs(u);
  if (y <= C.spring) return au - C.W;
  return (Math.hypot(au / C.W, (y - C.spring) / C.rise) - 1) * Math.min(C.W, C.rise);
}
function hollowOf(C, s, u, y, x, z) {
  // the passage runs on into the chamber until the chamber is wide, so there is no waist where they meet
  const sEnd = C.through ? C.len + 6 : Math.max(C.len + 1, C.chamber ? C.chamber.at - 0.3 * C.chamber.rz : 0);
  let h = Math.max(profD(C, u, y), -(s + 6), s - sEnd);
  const H = C.chamber;
  if (H) h = smin(h, (Math.hypot(u / H.rx, (y - H.cy) / H.ry, (s - H.at) / H.rz) - 1) * Math.min(H.rx, H.ry, H.rz), 2.2);
  if (C.pool) h = Math.min(h, Math.hypot(s - C.pool.at, u) - C.pool.r - 0.6 * Math.max(0, y - 1) * 0.15);
  if (C.crack) h = smin(h, Math.max(Math.hypot(s - C.crack.at, u - C.crack.u) - 0.55, -y), 0.8);
  // the noise only widens the hollow, so the profile stays a promise
  return h - 0.18 - 0.22 * (0.5 + 0.5 * noise3(x * 0.4, y * 0.4, z * 0.4));
}
function bodyOf(C, s, u, y, x, z) {
  const sEnd = C.through ? C.len : (C.chamber ? C.chamber.at + C.chamber.rz + 3 : C.len + 3);
  const uR = C.land > 0 ? C.W + C.back : C.W + C.sea, uL = C.land > 0 ? C.W + C.sea : C.W + C.back;
  const yTop = C.top + 2.5 * fbm3(x * 0.05, 0, z * 0.05);
  // a rounded box from below the sea floor to its top, the corners worn round
  const r = 4, qs = Math.max(-1 - s, s - sEnd, 0), qu = Math.max(-uL - u, u - uR, 0);
  const inS = Math.max(-1 - s, s - sEnd), inU = Math.max(-uL - u, u - uR);
  const ys = y - yTop;
  const box = Math.max(inS, inU) < 0 && ys < 0 ? Math.max(inS, inU, ys) : Math.hypot(qs, qu, Math.max(ys, 0));
  // round the top edges a little
  const edge = Math.max(0, r - Math.min(-inS, -inU)) * Math.max(0, (y - (yTop - r)) / r) * 0.6;
  return box + edge + 1.1 * fbm3(x * 0.13, y * 0.11, z * 0.13);
}
export function rockSdf(C, x, y, z) {
  localOf(C, x, z, _l);
  const b = bodyOf(C, _l.s, _l.u, y, x, z);
  if (b > 3) return b;
  return ssub(b, hollowOf(C, _l.s, _l.u, y, x, z), 0.8);
}
/** The box the rock fills, in world x, z (for quick rejects and the mesh). */
export function boxOf(C) {
  const sEnd = C.through ? C.len : (C.chamber ? C.chamber.at + C.chamber.rz + 3 : C.len + 3), uM = C.W + Math.max(C.sea, C.back) + 4;
  const pts = [[-6, -uM], [-6, uM], [sEnd + 6, -uM], [sEnd + 6, uM]].map(([s, u]) => worldOf(C, s, u, { x: 0, z: 0 }));
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  if (C.rocks) { const p = worldOf(C, C.rocks.from - 4, 0, { x: 0, z: 0 }); const R = C.rocks.half + 4; x0 = Math.min(x0, p.x - R); x1 = Math.max(x1, p.x + R); z0 = Math.min(z0, p.z - R); z1 = Math.max(z1, p.z + R); }
  return { x0, x1, z0, z1, y0: Math.min(C.floor - 5, -9), y1: C.top + 5 };
}

// =============================================================================================
// The floors, in the ground (terrain.js addGroundMod at import: tiles, the boat's keel and the swimmer all see the same water)
// =============================================================================================
const _g = { s: 0, u: 0 };
/** The outer rocks of Deep sill: awash boulders across the approach (u, s in the cave frame). */
export function outerRocks(C) {
  if (!C.rocks) return [];
  const out = [], R = C.rocks;
  let k = 0;
  for (let u = -R.half; u <= R.half; u += 2.6) { const s = mix(R.from, R.to, ((k * 0.618) % 1)); out.push({ s, u: u + ((k * 0.37) % 1 - 0.5), r: 1.3 + ((k * 0.73) % 1) * 0.6 }); k++; }
  return out;
}
const ROCKS = new Map(CAVES.map((C) => [C.id, outerRocks(C)]));
export function caveGround(C, x, z, h) {
  if (h == null) return h;
  localOf(C, x, z, _g);
  const s = _g.s, u = _g.u;
  const sEnd = C.through ? C.len + 8 : C.len + 1;
  // the passage floor
  let w = (1 - sm(C.W - 0.3, C.W + 1.6, Math.abs(u))) * sm(-8, -4, s) * (1 - sm(sEnd, sEnd + 4, s));
  let f = C.floor + 0.25 * Math.sin(s * 0.7 + u);
  // the chamber floor: a little beach at the back of White arch, a pool in the others
  const H = C.chamber;
  if (H) {
    const q = Math.hypot(u / (H.rx - 0.4), (s - H.at) / (H.rz - 0.4));
    if (q < 1.25) {
      const wc = 1 - sm(0.95, 1.25, q), fc = C.id === 'white-arch' ? mix(C.floor, 0.5, sm(0.25, 0.9, (s - H.at) / H.rz)) : C.floor - 0.6 * (1 - q);
      if (wc > 0) { f = mix(f, fc, w > 0 ? wc : 1); w = Math.max(w, wc); }
    }
  }
  if (C.id === 'deep-sill') {   // the sill: a lip at the mouth (its crest `sill.top`), the pocket dropping behind it
    const lip = Math.exp(-((s - 0.3) ** 2) / 1.2) * (1 - sm(C.W, C.W + 1.4, Math.abs(u)));
    f = mix(f, C.sill.top - 0.2, lip);
  }
  let out = w > 0 ? mix(h, f, w) : h;
  // outer rocks: awash boulders (boats are stopped in the band anyway, boatGround)
  for (const B of ROCKS.get(C.id)) { const d = Math.hypot(s - B.s, u - B.u); if (d < B.r) out = Math.max(out, mix(-1.5, 0.5, Math.sqrt(1 - (d / B.r) ** 2))); }
  return out;
}
const SAND = new THREE.Color('#d8cfb2'), GRAVEL = new THREE.Color('#3a3634');
for (const C of CAVES) {
  const B = boxOf(C);
  addGroundMod((x, z, h) => caveGround(C, x, z, h), {
    box: [B.x0, B.z0, B.x1, B.z1],
    paint: (x, z, h, ny, out) => { localOf(C, x, z, _g); if (Math.abs(_g.u) < C.W + 1 && _g.s > -3 && _g.s < (C.chamber ? C.chamber.at + C.chamber.rz : C.len + 4)) out.lerp(C.rock === 'basalt' ? GRAVEL : SAND, 0.75); },
  });
}

// =============================================================================================
// Carvings: a shallow cut on a flat face of the rock, as dark grooves on a small slab
// =============================================================================================
const CARVES = {
  // segments [u0, v0, u1, v1] on a 1 x 1 face
  'tide-oar': [[-0.3, -0.35, -0.3, 0.35], [-0.38, 0.0, -0.22, 0.0], [-0.38, 0.2, -0.22, 0.2], [-0.38, -0.2, -0.22, -0.2],   // a cut with tide ticks
    [0.05, -0.4, 0.15, 0.15], [0.15, 0.15, 0.05, 0.38], [0.05, 0.38, 0.25, 0.42], [0.25, 0.42, 0.32, 0.2], [0.32, 0.2, 0.15, 0.15]],   // an oar blade
  dinghy: [[-0.4, -0.05, 0.4, -0.05], [-0.4, -0.05, -0.3, -0.22], [0.4, -0.05, 0.28, -0.22], [-0.3, -0.22, 0.28, -0.22],   // the hull
    [-0.12, -0.05, -0.12, -0.2], [0.12, -0.05, 0.12, -0.2], [-0.42, 0.05, 0.42, 0.05], [-0.42, 0.11, 0.42, 0.11]],          // thwarts, two oars along her
  knot: [[-0.15, 0.1, 0.0, 0.25], [0.0, 0.25, 0.15, 0.1], [0.15, 0.1, 0.0, -0.05], [0.0, -0.05, -0.15, 0.1], [0.0, -0.05, 0.0, -0.3],   // a small turning knot
    [0.28, -0.3, 0.28, 0.3], [0.36, -0.3, 0.36, 0.3], [0.44, -0.3, 0.44, 0.3]],                                                    // three tide cuts
};
function carving(b, kind, x, y, z, ry, rockCol, s = 0.9) {
  const box = PP.boxG();
  b.add(box, x, y, z, { ry, sx: 1.1 * s, sy: 1.0 * s, sz: 0.16, color: rockCol, jitter: 0.04 });
  const nx = Math.sin(ry), nz = Math.cos(ry), rx = Math.cos(ry), rz = -Math.sin(ry), groove = new THREE.Color(rockCol).multiplyScalar(0.45);
  for (const [u0, v0, u1, v1] of CARVES[kind] || []) {
    const um = (u0 + u1) / 2 * s, vm = (v0 + v1) / 2 * s, L = Math.hypot(u1 - u0, v1 - v0) * s + 0.04, ang = Math.atan2(v1 - v0, u1 - u0);
    b.add(box, x + rx * um + nx * 0.085, y + vm, z + rz * um + nz * 0.085, { ry, rz: ang, order: 'YXZ', sx: L, sy: 0.045, sz: 0.02, color: groove, jitter: 0 });
  }
}

// =============================================================================================
// The game side
// =============================================================================================
const LIME = { dry: ['#ece6d4', '#d4cdb9'], wet: ['#a9a89c', '#8c8d84'], weed: ['#5d6b49', '#44583c'], top: ['#86ad62', '#9cbc72'], deep: ['#bcb6a4', '#958f80'] };
const GREY = { dry: ['#c9c6bc', '#a9a69c'], wet: ['#8b8c86', '#6f716c'], weed: ['#566246', '#3f523a'], top: ['#7aa05c', '#8eb06a'], deep: ['#9d9a90', '#7d7a72'] };
const BASALT = { dry: ['#3d3836', '#2a2625'], wet: ['#24211f', '#1b1918'], weed: ['#3c4632', '#2d3628'], top: ['#55703f', '#62804a'], deep: ['#302c2a', '#232020'] };
const setMix = (out, a, b, t) => { const A = PP.C(a), B = PP.C(b), k = clamp(t, 0, 1); out[0] = A.r + (B.r - A.r) * k; out[1] = A.g + (B.g - A.g) * k; out[2] = A.b + (B.b - A.b) * k; };

export function createSeaCaves({ scene, world, state, player = null, boat = null, yard = null, weather = null, ui = null, journal = null } = {}) {
  const root = new THREE.Group(); root.name = 'seacaves'; scene.add(root);
  const K = CAVES_TUNING;
  const findFns = [];
  const G = () => { const g = state.g; if (!g.caves || typeof g.caves !== 'object') g.caves = {}; if (!g.caves.finds || typeof g.caves.finds !== 'object') g.caves.finds = {}; return g.caves; };
  const foundMap = () => { if (!state.g.found || typeof state.g.found !== 'object') state.g.found = {}; return state.g.found; };
  const isFound = (C) => !!(state.g.found && state.g.found['place:cave-' + C.id]);
  const toast = (title, sub = '', warn = false) => { if (ui && ui.toast) ui.toast(title, sub, warn); else if (player && player.say) player.say(sub ? `${title}. ${sub}` : title, 0); };
  const tideNow = () => (dbg.tide != null ? dbg.tide : tideHeight(gameHours(state)));
  const swellNow = () => (dbg.swell != null ? dbg.swell : swellOf(weather));
  const tierNow = () => { const y = yard && yard.shown ? yard.shown.tier : state.g.yard ? state.g.yard.tier : 0; return Number.isFinite(y) ? y : 0; };
  const dbg = { tide: null, swell: null };
  const clock = { t0: 0, ms: 4, over() { return performance.now() - this.t0 > this.ms; } };
  const L = CAVES.map((C) => ({ C, B: boxOf(C), st: 'far', gen: null, group: null, life: [], drips: null, lightAt: null, findMesh: null, said: {}, inside: false }));

  // ---- building one cave (streamed over frames)
  function* build(E) {
    const C = E.C, B = E.B, P = C.rock === 'basalt' ? BASALT : C.grey ? GREY : LIME;
    const sdf = (x, y, z) => rockSdf(C, x, y, z);
    const color = (x, y, z, nx, ny, nz, Lt, out) => {
      const n = noise3(x * 0.3, y * 0.3, z * 0.3) + 0.5;
      if (y > C.top - 3.5 && ny > 0.55) setMix(out, P.top[0], P.top[1], n);
      else if (y > 1.3) setMix(out, P.dry[0], P.dry[1], n);
      else if (y > -0.45) setMix(out, P.weed[0], P.weed[1], n);   // the tide line: weed and wet rock
      else if (y > -2.5) setMix(out, P.wet[0], P.wet[1], n);
      else setMix(out, P.deep[0], P.deep[1], n);
      if (Lt < 0.6 && y > 1.3) { out[0] *= 0.82; out[1] *= 0.82; out[2] *= 0.8; }   // the walls go grey in the shade
    };
    const res = yield* meshSDF({ sdf, x0: B.x0, y0: B.y0, z0: B.z0, x1: B.x1, y1: B.y1, z1: B.z1, h: K.cell, color, clock, decay: 0.84 });
    const group = new THREE.Group(); group.name = 'cave-' + C.id;
    const m = new THREE.Mesh(res.geometry, rockMaterial()); m.matrixAutoUpdate = false; m.updateMatrix(); m.receiveShadow = true; m.castShadow = true; m.name = 'cave-rock-' + C.id; group.add(m);
    E.lightAt = res.lightAt;
    // props: the carving or the jar, the outer rocks
    const b = new PP.Batch(), F = C.find, fw = worldOf(C, F.s, 0, { x: 0, z: 0 }), rockCol = P.dry[0];
    // the find sits against the wall on its side (side 0: across the passage, facing the sea)
    const ff = frameOf(C), fp = worldOf(C, F.s, F.side === 0 ? F.u : 0, { x: 0, z: 0 });
    const fry = F.side === 0 ? C.a + Math.PI : C.a + (F.side > 0 ? -Math.PI / 2 : Math.PI / 2);
    // from the middle of the hollow, out toward its wall until the rock is a hand away: the slab stands against it
    if (F.side !== 0) for (let k = 0; k < 160 && sdf(fp.x, F.y, fp.z) > 0.2; k++) { fp.x += ff.rx * F.side * 0.1; fp.z += ff.rz * F.side * 0.1; }
    if (F.jar) { PP.amphora(b, fp.x, F.y - 0.25, fp.z, C.a, false, 0.7, '#8a5a3c'); }
    else carving(b, F.carve, fp.x, F.y, fp.z, fry, rockCol);
    E.findAt = { x: fp.x, y: F.y, z: fp.z, ry: fry };
    for (const R of ROCKS.get(C.id)) { const p = worldOf(C, R.s, R.u, { x: 0, z: 0 }); b.add(PP.boxG(), p.x, -0.2, p.z, { ry: R.s, rx: 0.3, sx: R.r * 1.5, sy: 1.6, sz: R.r * 1.3, color: P.wet[0], jitter: 0.12 }); PP.rocks(b, p.x, -0.6, p.z, R.r * 0.9, Math.random, P.wet[1]); }
    yield;
    const pm = b.mesh(res.lightAt); pm.name = 'cave-props-' + C.id; group.add(pm);
    E.findMesh = F.jar ? pm : null;
    // light: a shaft through the crack or the daylight pool
    if (C.crack) { const p = worldOf(C, C.crack.at, C.crack.u, { x: 0, z: 0 }); group.add(PP.lightShaft(p.x, C.chamber.cy + C.chamber.ry + 3, p.z, -1.5, 0.45, 1.6, '#fff4d6', 0.3)); }
    if (C.pool) { const p = worldOf(C, C.pool.at, 0, { x: 0, z: 0 }); group.add(PP.lightShaft(p.x, C.top, p.z, -2, C.pool.r * 0.8, C.pool.r * 1.2, '#f8f2dc', 0.42)); }
    if (C.through) { const p = worldOf(C, C.len * 0.6, 0, { x: 0, z: 0 }); group.add(PP.lightShaft(p.x, C.spring + C.rise - 0.2, p.z, -1.4, C.W * 0.5, C.W * 0.9, '#bff6ee', 0.18)); }
    // drips: a few points falling from the roof of the chamber
    if (C.chamber) {
      const n = 10, g = new THREE.BufferGeometry(), arr = new Float32Array(n * 3);
      g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: '#dff4ff', size: 0.09, transparent: true, opacity: 0.8, depthWrite: false }));
      pts.frustumCulled = false; pts.name = 'cave-drips-' + C.id; group.add(pts);
      const src = [];
      for (let i = 0; i < n; i++) {
        const a = i * 2.39, r = Math.sqrt((i + 0.5) / n) * 0.7, s = C.chamber.at + Math.cos(a) * r * C.chamber.rz, u = Math.sin(a) * r * C.chamber.rx;
        const p = worldOf(C, s, u, { x: 0, z: 0 }); let y = 0.5; for (let k = 0; k < 60 && sdf(p.x, y, p.z) > 0.05; k++) y += 0.15;
        src.push({ x: p.x, z: p.z, top: y - 0.1, ph: (i * 0.37) % 1 });
      }
      E.drips = { pts, arr, src };
    }
    yield;
    // the animals (the game's own species models; a species another agent has not added yet falls back to the next id)
    for (const A of C.life) {
      const sp = speciesFor(A.ids); if (!sp) continue;
      const mesh = buildSpeciesMesh(sp, A.n); mesh.castShadow = false; mesh.name = 'cave-life-' + sp.id; group.add(mesh);
      const sw = mesh.geometry.getAttribute('aSwim');
      const items = [];
      for (let i = 0; i < A.n; i++) {
        const ph = i / A.n * TAU, base = worldOf(C, A.s + Math.cos(ph) * A.r * 0.5, A.u + Math.sin(ph) * A.r, { x: 0, z: 0 });
        items.push({ x: base.x, y: A.y + ((i * 0.31) % 1 - 0.5) * 0.6, z: base.z, ph, sc: 0.85 + ((i * 0.53) % 1) * 0.3 });
        sw.array[i * 2] = ph; sw.array[i * 2 + 1] = A.kind === 'den' ? 0.2 : 1;
      }
      sw.needsUpdate = true;
      E.life.push({ A, mesh, items, sw, yaw0: C.a + (A.u > 0 ? -Math.PI / 2 : Math.PI / 2) });
    }
    return group;
  }
  function dispose(E) {
    if (E.group) { root.remove(E.group); E.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== rockMaterial() && !(o.material.userData && o.material.userData.shared)) { if (o.isInstancedMesh) { /* species materials are shared per species */ } else o.material.dispose(); } if (o.isInstancedMesh) o.dispose(); }); }
    E.group = null; E.gen = null; E.st = 'far'; E.life = []; E.drips = null; E.lightAt = null; E.findMesh = null;
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  function animate(E, t) {
    for (const Lf of E.life) {
      const { A, mesh, items, sw } = Lf;
      for (let i = 0; i < items.length; i++) {
        const it = items[i]; let x = it.x, y = it.y, z = it.z, yaw = Lf.yaw0;
        if (A.kind === 'school') { const a = it.ph + t * 0.35, c = worldOf(E.C, A.s, A.u, _w); x = c.x + Math.sin(a) * A.r; z = c.z + Math.cos(a) * A.r; y = it.y + Math.sin(t * 0.7 + it.ph) * 0.15; yaw = a + Math.PI / 2; }
        else if (A.kind === 'hover') { x += Math.sin(t * 0.4 + it.ph) * A.r * 0.4; z += Math.cos(t * 0.33 + it.ph) * A.r * 0.4; y += Math.sin(t * 0.5 + it.ph) * 0.1; yaw = Lf.yaw0 + Math.sin(t * 0.2 + it.ph) * 0.6; }
        else { yaw = Lf.yaw0 + Math.sin(t * 0.3 + it.ph) * 0.15; }
        _e.set(0, yaw, 0, 'YXZ'); _q.setFromEuler(_e); _m.compose(_p.set(x, y, z), _q, _s.setScalar(it.sc));
        mesh.setMatrixAt(i, _m); sw.array[i * 2] = it.ph + t * (A.kind === 'den' ? 0.8 : 3);
      }
      mesh.instanceMatrix.needsUpdate = true; sw.needsUpdate = true;
    }
    if (E.drips) {
      const { arr, src, pts } = E.drips;
      for (let i = 0; i < src.length; i++) {
        const S = src[i], per = mix(K.drip[0], K.drip[1], S.ph), f = ((t / per + S.ph) % 1), fall = f < 0.7 ? 0 : (f - 0.7) / 0.3;
        arr[i * 3] = S.x; arr[i * 3 + 1] = S.top - fall * fall * (S.top + 0.05) - (f < 0.7 ? 0 : 0); arr[i * 3 + 2] = S.z;
        if (fall > 0.97 && !S.rang && E.inside) { S.rang = true; drip(S.x, S.z); } else if (fall < 0.5) S.rang = false;
      }
      pts.geometry.attributes.position.needsUpdate = true;
    }
    E.group.traverse((o) => { if (o.userData.tick) o.userData.tick(t); });
  }
  const _w = { x: 0, z: 0 };

  // ---- sound: the far wall answers (an oar, a stroke), a drip rings against the still pool
  let echoOn = null;
  function echo(kind) {
    const c = audio.ctx; if (!c || c.state !== 'running' || audio.muted || !echoOn) return;
    const E = K.echo, t0 = c.currentTime;
    for (let k = 1; k <= E.repeats; k++) {
      const at = t0 + E.delay * k, g = E.gain * Math.pow(E.fall, k - 1) * (kind === 'oar' ? 1 : 0.7);
      const n = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain(), len = 0.18;
      const buf = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
      n.buffer = buf; f.type = 'bandpass'; f.frequency.value = (kind === 'oar' ? 900 : 700) / k; f.Q.value = 1.4;
      v.gain.value = g; n.connect(f); f.connect(v); v.connect(audio.out); n.start(at);
    }
  }
  function drip() {
    const c = audio.ctx; if (!c || c.state !== 'running' || audio.muted) return;
    const t0 = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(1500 + Math.random() * 600, t0); o.frequency.exponentialRampToValueAtTime(700, t0 + 0.25);
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.06, t0 + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
    o.connect(g); g.connect(audio.out); o.start(t0); o.stop(t0 + 0.55);
    for (let k = 1; k <= 2; k++) { const o2 = c.createOscillator(), g2 = c.createGain(); o2.frequency.value = 900; g2.gain.setValueAtTime(0.0001, t0 + 0.3 * k); g2.gain.linearRampToValueAtTime(0.02 / k, t0 + 0.3 * k + 0.01); g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3 * k + 0.4); o2.connect(g2); g2.connect(audio.out); o2.start(t0 + 0.3 * k); o2.stop(t0 + 0.3 * k + 0.45); }
  }
  // wrap the oar and the swimming stroke (sfx.js) once: inside a cave they come back from the walls
  if (!sfx.__caves) {
    sfx.__caves = true;
    const oar = sfx.oar, stroke = sfx.stroke;
    sfx.oar = function (wet, back) { const r = oar.call(this, wet, back); if (wet) echo('oar'); return r; };
    sfx.stroke = function (kind) { const r = stroke.call(this, kind); echo('stroke'); return r; };
  }

  // ---- the gates
  const _b = { s: 0, u: 0 };
  /** In the passage of C (between the walls, from the mouth in)? */
  const inPassage = (C, s, u, pad = 0) => Math.abs(u) < C.W + pad && s > -2 && s < (C.through ? C.len + 2 : (C.chamber ? C.chamber.at + C.chamber.rz : C.len + 2));
  let toldT = -99, toldWhy = '';
  function tell(text, t, warn = true) { if (text === toldWhy && t - toldT < 9) return; toldT = t; toldWhy = text; toast(text.split('. ')[0].replace(/\.$/, ''), text.split('. ').slice(1).join('. '), warn); }
  const api = {
    caves: L, dbg,
    places: CAVES.map((C) => ({ id: 'cave-' + C.id, name: C.name, kind: 'cave', x: C.x, z: C.z, get found() { return isFound(C); } })),
    onFind(fn) { findFns.push(fn); return () => { const i = findFns.indexOf(fn); if (i >= 0) findFns.splice(i, 1); }; },
    /** Tests: the tide and swell the gates read (null: the real ones). */
    force(tide = null, swell = null) { dbg.tide = tide; dbg.swell = swell; },
    isLive: (id) => L.some((E) => E.C.id === id && E.st === 'live'),
    buildNow(id) { for (const E of L) if (!id || E.C.id === id) { if (E.st === 'live') continue; const g = build(E); clock.ms = 1e9; clock.t0 = performance.now(); let s; do { s = g.next(); } while (!s.done); clock.ms = 4; finish(E, s.value); } },
    boatGround(x, z) {
      for (let i = 0; i < L.length; i++) {
        const E = L[i], B = E.B; if (x < B.x0 || x > B.x1 || z < B.z0 || z > B.z1) continue;
        const C = E.C;
        localOf(C, x, z, _b);
        const tier = tierNow(), inP = inPassage(C, _b.s, _b.u, 0);
        if (rockSdf(C, x, 0.3, z) < padOf(tier, inP)) return 2;   // the rock at the waterline: her room in the passage, her half beam outside
        if (C.rocks && _b.s > C.rocks.from - 2 && _b.s < C.rocks.to + 2 && Math.abs(_b.u) < C.rocks.half + 2) return 1;   // the outer rocks
        if (inPassage(C, _b.s, _b.u, 1)) {
          // the mouth: a boat outside her window is stopped here (a boat already inside is not shut in: she can always back out)
          if (_b.s < 3 && !E.boatIn && !gateOf(C, tierNow(), tideNow(), swellNow()).open) return 1;
          // Shell passage's sill on a falling tide: the dinghy sits on it until the water comes back
          if (C.sill && C.id === 'shell-passage' && Math.abs(_b.s - C.sill.at) < 1.5 && tideNow() - C.sill.top < (needOf(tier)?.ground ?? 0.3) + K.keel * 0.5) return 0.2;
        }
      }
      return null;
    },
    collide(p, r) {
      let hit = false;
      for (let i = 0; i < L.length; i++) {
        const E = L[i], B = E.B; if (p.x < B.x0 - r || p.x > B.x1 + r || p.z < B.z0 - r || p.z > B.z1 + r || p.y > B.y1) continue;
        const C = E.C;
        if (pushOut((x, y, z) => rockSdf(C, x, y, z), p, r)) hit = true;
        if (C.by !== 'swim') continue;
        localOf(C, p.x, p.z, _b);
        // a swimmer's gate: Deep sill's mouth is for looking only; Black seam shuts with the tide or the wash
        const g = C.plug != null ? { open: false, text: C.danger } : gateOf(C, SWIM, tideNow(), swellNow());
        const edge = C.plug != null ? C.plug : 1.0;
        if (!g.open && !E.swimIn && Math.abs(_b.u) < C.W + 0.6 && _b.s > edge - r && _b.s < edge + 3) {
          const d = edge - r - _b.s, f = frameOf(C); p.x += f.fx * d; p.z += f.fz * d; hit = true;
          tell(g.text, performance.now() / 1000);
        }
      }
      return hit;
    },
    solidAt(x, y, z) {
      for (let i = 0; i < L.length; i++) { const E = L[i], B = E.B; if (x < B.x0 || x > B.x1 || z < B.z0 || z > B.z1 || y < B.y0 || y > B.y1) continue; if (rockSdf(E.C, x, y, z) < 0.3) return true; }
      return false;
    },
    /** The find's E: what it says and pays. Tests call it too. */
    take(id) {
      const C = CAVE_BY[id]; if (!C) return null; const D = G();
      if (D.finds[id]) return { first: false, title: C.find.title, text: C.find.text };
      D.finds[id] = state.g.day || 1;
      const coins = K.reward[id] ?? 0; if (coins && state.addMoney) state.addMoney(coins);
      const E = L.find((e) => e.C.id === id); if (E && C.find.jar && E.st === 'live') { /* the jar stays: the needles go in your journal */ }
      state.emit && state.emit('change'); state.save && state.save();
      return { first: true, coins, title: C.find.title, text: C.find.text };
    },
    finds: () => ({ ...G().finds }),
    update(dt, t, focus) {
      const atHelm = !player || player.mode === 'helm' || player.mode === 'crew';
      const fp = atHelm && boat ? boat.position : (player ? player.position : focus);
      echoOn = null;
      for (const E of L) {
        const C = E.C, d = Math.hypot(focus.x - C.x, focus.z - C.z);
        if (E.st === 'far' && d < K.show) { E.st = 'building'; E.gen = build(E); }
        else if (E.st !== 'far' && d > K.drop) dispose(E);
        if (E.st === 'building') {
          clock.t0 = performance.now(); let s;
          try { s = E.gen.next(); } catch (e) { console.error(`${C.name}: the cave could not be built:`, e); E.st = 'failed'; continue; }
          if (s.done) finish(E, s.value);
        }
        // who is inside (a boat already in, or a swimmer, is never shut in by the gate)
        localOf(C, fp.x, fp.z, _b);
        const inside = inPassage(C, _b.s, _b.u, 0.5) && _b.s > 2.5;
        E.inside = inside;
        if (boat) { const q = localOf(C, boat.position.x, boat.position.z, { s: 0, u: 0 }); E.boatIn = inPassage(C, q.s, q.u, 0.5) && q.s > 1.5; }
        if (player) { const q = localOf(C, player.position.x, player.position.z, { s: 0, u: 0 }); E.swimIn = (player.mode === 'swim' || player.mode === 'dive') && inPassage(C, q.s, q.u, 0.5) && q.s > (C.plug ?? 1) + 0.2; }
        if (inside) echoOn = C;
        if (E.st !== 'live') continue;
        if (d < 160) animate(E, t);
        // found: the first time you are inside (Deep sill: at its mouth, or diving at the sill)
        const atMouth = Math.hypot(fp.x - C.x, fp.z - C.z) < 9;
        if (!isFound(C) && (inside || (C.plug != null && atMouth))) {
          foundMap()['place:cave-' + C.id] = state.g.day || 1; state.save && state.save();
          toast(`You found ${C.name}`, C.inside);
          for (const fn of findFns) { try { fn(api.places.find((p) => p.id === 'cave-' + C.id)); } catch (e) { console.error(e); } }
          E.said.found = t;
        } else if (inside && !E.said.in) { E.said.in = t; if (E.said.found == null || t - E.said.found > 6) toast(C.name, C.animals); }
        if (!inside) E.said.in = 0;
        // dangers while inside
        if (inside) {
          const tier = atHelm ? tierNow() : SWIM, g = gateOf(C, tier, tideNow(), swellNow());
          if (!g.open && (g.why === 'swell' || g.why === 'low' || g.why === 'high')) tell(C.danger, t);
        }
        // a boat stopped at the mouth: say why, once in a while
        if (boat && atHelm && !E.boatIn) {
          const ahead = localOf(C, boat.position.x + Math.sin(boat.heading) * 8, boat.position.z + Math.cos(boat.heading) * 8, { s: 0, u: 0 });
          if (inPassage(C, ahead.s, ahead.u, 2) || (C.rocks && Math.abs(ahead.u) < C.rocks.half && ahead.s > C.rocks.from - 4 && ahead.s < 2)) {
            const g = gateOf(C, tierNow(), tideNow(), swellNow()); if (!g.open) tell(g.text, t);
          }
        }
      }
    },
  };
  function finish(E, group) { E.group = group; E.st = 'live'; E.gen = null; root.add(group); }

  // ---- E at a find: from the dinghy (at the helm), swimming, or diving at Deep sill's sill
  let claimed = null;
  function near() {
    claimed = null;
    if (!player) return;
    const m = player.mode, p = m === 'helm' || m === 'crew' ? (boat ? boat.position : player.position) : player.position;
    if (!isPlainPrompt(player.prompt)) return;   // the plain ways off the boat give way to the find
    for (const E of L) {
      if (E.st !== 'live' || !E.findAt) continue;
      const F = E.findAt, reach = (m === 'helm' ? K.reach + 2.2 : K.reach) + (E.C.find.under ? 0.5 : 0);
      const dh = Math.hypot(p.x - F.x, p.z - F.z); if (dh > reach) continue;
      if (E.C.find.under && m !== 'dive' && m !== 'swim') continue;
      if (E.C.find.under && Math.abs(player.position.y - F.y) > 3.2) continue;
      const done = !!G().finds[E.C.id];
      player.prompt = done ? `E look at ${E.C.find.title.replace(/^A /, 'the ').replace(/^Tavari/, 'the Tavari')}` : (E.C.find.jar ? 'E look in the clay jar' : 'E look at the carving');
      claimed = E; return;
    }
  }
  function interact() {
    if (!claimed) return false;
    const E = claimed; claimed = null;
    const r = api.take(E.C.id);
    if (r) toast(r.title, r.first && r.coins ? `${r.text} Noted in your journal, and ${r.coins} coins for the find.` : r.text);
    return true;
  }
  if (player) hookInteract(player, homeHooks({ interact, near }));
  // ---- the journal: one page for the caves and the hidden lagoons (lagoons.js adds its rows to api.pageRows)
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  api.pageRows = [() => CAVES.map((C) => {
    const f = isFound(C), took = !!G().finds[C.id];
    return { found: f, extra: took, html: f ? `<h4>${esc(C.name)}</h4><p>${esc(C.inside)}</p><p>${esc(C.animals)}</p><p><i>${esc(C.danger)}</i></p>${took ? `<p><b>${esc(C.find.title)}.</b> ${esc(C.find.text)}</p>` : ''}`
      : `<h4>A sea cave not yet found</h4><p>${esc(C.entry)}</p>` };
  })];
  if (journal && journal.addPage) journal.addPage({ id: 'caves', label: 'Caves and lagoons',
    count: () => { let a = 0, n = 0; for (const fn of api.pageRows) for (const r of fn()) { n++; if (r.found) a++; } return [a, n]; },
    html: () => api.pageRows.map((fn) => fn().map((r) => `<div class="tw-cave-row">${r.html}</div>`).join('')).join('') });
  if (state.on) state.on('load', () => { for (const E of L) E.said = {}; });
  return api;
}

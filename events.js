// Tidewright events (Phase 4, agent W): named fishing spots, fishing events and sky events.
//
//   createEvents({ scene, camera, state, sky, ocean, world, weather?, boat?, player?, sun?, hemi?, compass?, net? })
//     -> { update(dt, focus), snapshot(), apply(snap), active(), upcoming(days), rumours(max), hear(id), spots(),
//          spotAt(x, z), biteMul(sp, x, z), biteSpeed(x, z), spawnMul(sp, ctx), ballMul(x, z, gameSec), contest(),
//          on(fn), force(kind, opts), forceSky(kind), status(), dispose() }
//
// Everything is scheduled from the day count (and a fixed world seed), so the same days bring the same events in every
// save and every co-op player sees the same thing. In co-op the host's day decides: the host publishes snapshot()
// (about 20 to 50 bytes of JSON) and guests apply() it; forced test events travel the same way.
//
// Fishing spots (SPOTS, 22 of them): reef points, current seams, drop-off ledges, a weed line, wreck marks, mangrove
// outflows, sand flats, a kelp edge and a seamount top. Each has a fish bonus and a best tide and time; it is "on",
// "fair" or "slow" as the tide and the hour turn. A spot is found by sailing over it (or catching a fish there) and
// heard of through rumours; both show on the map (world.mapPlaces).
//
// Fishing events (a few per in-game week, each with signs before it): a tuna run with birds working, a sardine run with
// a predator frenzy, squid night (the lantern draws squid to the boat), a full-moon grouper or snapper spawning
// aggregation, the tarpon migration on the flats, mahi under a drifting log, a red tide or a jellyfish bloom (fishing
// slows), and the Gullhaven fishing contest (biggest fish in Gullhaven waters by sundown wins a prize).
// Effects go through small hooks: fishing.js BITE_HOOKS (chained here, self-healing if someone rewires them),
// rarity.js SPAWN_HOOKS (sea life spawn weights) and schools.js BALL_HOOKS (bait balls). Without those modules the
// events still run and show.
//
// Sky events: aurora nights (curtains of green and violet to the north, best from open sea away from islands, mirrored
// in calm water), meteor-shower nights (streaks from a radiant, a rare fireball with a wish), and a rare total lunar
// eclipse on a full-moon night. Drawn by one sky-dome mesh and one reflection disc, both hidden on ordinary nights.
// They never touch sailing physics.
//
// The sky split (Phase 13 task 3.2; docs/PHASE13.md section 5): the sky part runs in every region, the rest of this module only at
// home. index.html gates events.update to home (regiongate.js homeBound; regions/home-hide.js hides `group`); the dome and the
// reflection live in their own group (`skyGroup`, which home-hide leaves drawn), and away from home the sky alone is stepped right after sky.update (the same place in the frame as
// at home) by a wrapper this module puts round the sky it is given. A region whose look sets `sky.aurora` (the odds of the lights
// on a night, 0..1) has its own aurora nights (regionSkyNight) and the northern curtains (twAuroraN, slow green folds with a violet
// hem, mirrored faintly in calm water); every other place (the open sea, the coral chain) keeps home's nights and home's curtains.
// Home is exactly as before: the same nights (skyNight), the same shader path and the same uniforms.
//
// For the town (agent V): rumours(max) gives plain sentences for the tavern; hear(id) marks what a rumour names as
// heard (it shows on the map and the compass). For missions: active(), upcoming(days), inEvent(x, z, kind), on(fn).
import { cutFlat } from './hullcut.js';   // nothing of the sea inside a hull
import { SEA as TIDE } from './sealevel.js';   // the tide: TIDE.y, the level of the sea now
import * as THREE from 'three';
import { ISLANDS, islandNear, zoneAt } from './atlas.js';
import { moonPhase, MOON_DAYS, SPAWN_HOOKS } from './rarity.js';
import { keyDirAt } from './sky.js';
import { guided, noteHeld } from './hour-flag.js';   // the guided first hour holds random events (firsthour.js)
import { SHARED, makeToonMaterial } from './shared.js';
import { floatOn } from './boatride.js';
const LOG_FLOAT = { half: 0.4, beam: 1.6, sink: 0.1, share: 0.9, lag: 0.3 };
import { atHome } from './regiongate.js';               // the sky split (task 3.2): away from home the sky part steps alone
import { look as regionLook, isHome } from './region.js';       // the current region's look.sky (task 3.2)

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const SEED = 0x7d3a;
export const DAY_H = 24;
export function hash(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul((c | 0) ^ SEED, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hhmm = (h) => { h = ((h % 24) + 24) % 24; const H = Math.floor(h), M = Math.floor((h - H) * 60); return `${String(H).padStart(2, '0')}:${String(M).padStart(2, '0')}`; };
const dayOf = (G) => Math.floor(G / 24) + 1;
export const whenText = (G) => `day ${dayOf(G)}, ${hhmm(G % 24)}`;

// ------------------------------------------------------------------ species groups (by id; species data, agent A)
export const GROUPS = {
  tuna: /^(tuna|yellowfin|skipjack|albacore|bigeye|littletunny|blackfin|atlbonito|bonito)$/,
  mackerel: /mackerel|kingfish|narrowbarred|wahoo|cutlassfish|bluefish/,
  jacks: /trevally|amberjack|almaco|rainbowrunner|bluerunner|^jack/,
  grouper: /grouper|goliath|coraltrout|giantseabass/,
  snapper: /snapper|yellowtail|grunt|sweetlips/,
  billfish: /marlin|sailfish|swordfish|spearfish/,
  mahi: /^mahi$/,
  squid: /squid|humboldt/,
  tarpon: /^(tarpon|snook)$/,
  flats: /bonefish|permit|redfish|seatrout|snook|tarpon|barramundi|blackdrum|flounder|mojarra/,
  kelp: /calicobass|sheephead|rockfish|lingcod|cabezon|greenling|europeanbass|pollack|atlanticcod|halibut|opaleye/,
  wreck: /goliath|amberjack|cobia|barracuda|spadefish|sheepshead|almaco/,
  bait: /^(sardine|herring|anchovy|scad|atlmackerel|jackmackerel|flyingfish|stripedmullet|milkfish)$/,
  jelly: /jelly|lionsmane/,
  deep: /swordfish|escolar|opah|^bigeye$|oarfish/,
  reef: /grouper|snapper|coraltrout|trevally|barracuda|grunt|sweetlips|triggerfish/,
};
const inGroup = (g, id) => GROUPS[g] ? GROUPS[g].test(id) : false;
const PREDATOR_GROUPS = ['tuna', 'mackerel', 'jacks', 'billfish', 'mahi'];

// ------------------------------------------------------------------ fishing spots
// tide: 'rising' | 'falling' | 'moving' (either way, not slack) | 'slack' | 'high' | 'low' | null
// time: 'dawn' | 'dusk' | 'low' (dawn and dusk) | 'night' | 'day' | 'morning' | null.  ev: fishing events held here.
export const SPOTS = [
  { id: 'sunrise-point', name: 'Sunrise Point', kind: 'reef point', x: 180, z: -80, r: 60, tide: 'rising', time: 'dawn',
    bonus: { snapper: 1.6, jacks: 1.8, grouper: 1.4 }, ev: ['squidnight'],
    desc: 'The reef runs out to a point east of Driftwood Key. The rising tide pushes bait over it at first light.' },
  { id: 'gannet-ledge', name: 'Gannet Ledge', kind: 'drop-off ledge', x: 430, z: 330, r: 90, tide: 'falling', time: 'low',
    bonus: { grouper: 1.7, jacks: 2, mackerel: 1.8, snapper: 1.4 }, ev: ['spawning', 'sardinerun'],
    desc: 'The home reef falls off a ledge from 12 to 40 m. Gannets sit here when the falling tide pulls bait over the edge.' },
  { id: 'the-seam', name: 'The Seam', kind: 'current seam', x: 950, z: -700, r: 170, tide: 'moving', time: null,
    bonus: { tuna: 2, mahi: 2, mackerel: 1.6, billfish: 1.5 }, ev: ['tunarun', 'mahilog', 'sardinerun'],
    desc: 'Two currents meet between Driftwood Key and Palm Ring. A line of foam and weed marks it while the tide runs.' },
  { id: 'palm-pass', name: 'Palm Ring Pass', kind: 'pass outflow', x: 1666, z: -1021, r: 90, tide: 'falling', time: 'dusk',
    bonus: { jacks: 2.2, snapper: 1.5, wreck: 1.4 }, ev: ['squidnight', 'sardinerun'],
    desc: 'The lagoon drains through the pass on the falling tide, and the jacks wait outside for whatever it brings.' },
  { id: 'coral-heads', name: 'The Coral Heads', kind: 'reef point', x: 2210, z: -1530, r: 90, tide: 'rising', time: 'dusk',
    bonus: { grouper: 1.8, snapper: 1.5 }, ev: ['spawning', 'squidnight'],
    desc: 'Big coral heads on the outer reef of Palm Ring. Groupers hold in the caves and feed at dusk.' },
  { id: 'ember-drop', name: 'Ember Drop', kind: 'drop-off ledge', x: -3350, z: 1450, r: 140, tide: 'falling', time: 'night',
    bonus: { tuna: 1.6, jacks: 1.8, deep: 2.2, billfish: 1.3 }, ev: ['tunarun', 'squidnight'],
    desc: 'Black rock falls straight into deep water off Emberpeak. Swordfish come up the wall at night.' },
  { id: 'vent-reef', name: 'Warm Vent Reef', kind: 'reef point', x: -2460, z: 1660, r: 90, tide: 'high', time: 'day',
    bonus: { grouper: 1.6, snapper: 1.5, reef: 1.3 }, ev: ['spawning'],
    desc: 'Warm water seeps from the rock here, and the reef grows thick. Best on a high tide in daylight.' },
  { id: 'muddy-mouth', name: 'Muddy Mouth', kind: 'mangrove outflow', x: 2000, z: 2150, r: 80, tide: 'falling', time: 'dusk',
    bonus: { tarpon: 2.2, flats: 1.6 }, ev: ['tarpon'],
    desc: 'Brown water pours out of the Tangle channels on the falling tide, carrying shrimp to the waiting snook and tarpon.' },
  { id: 'heron-creek', name: 'Heron Creek', kind: 'mangrove outflow', x: 2620, z: 2860, r: 80, tide: 'falling', time: 'night',
    bonus: { tarpon: 2, flats: 1.5 }, ev: ['tarpon', 'squidnight'],
    desc: 'A narrow creek mouth where the herons fish by day. At night the big fish take their turn.' },
  { id: 'silver-flats', name: 'The Silver Flats', kind: 'sand flat', x: 2750, z: 2350, r: 140, tide: 'rising', time: 'morning',
    bonus: { flats: 2.1, tarpon: 1.4 }, ev: ['tarpon'],
    desc: 'Clear water over white sand. Bonefish and permit push up onto the flat with the morning flood.' },
  { id: 'stack-point', name: 'Stack Point', kind: 'reef point', x: -2030, z: -3590, r: 90, tide: 'rising', time: null,
    bonus: { snapper: 1.5, kelp: 1.4, jacks: 1.4 }, ev: ['squidnight', 'spawning'],
    desc: 'Surge wraps around the sea stacks of Gullhaven. Fish hold in the white water when the tide comes in.' },
  { id: 'gull-shelf', name: 'Gullhaven Shelf', kind: 'drop-off ledge', x: -850, z: -3900, r: 140, tide: 'moving', time: 'dawn',
    bonus: { mackerel: 1.8, jacks: 1.6, tuna: 1.3 }, ev: ['tunarun', 'sardinerun'],
    desc: 'The shelf edge north-east of Gullhaven. The town boats troll it at dawn for kingfish.' },
  { id: 'shark-edge', name: 'Shark Edge', kind: 'drop-off ledge', x: 4750, z: -100, r: 120, tide: 'rising', time: 'day',
    bonus: { jacks: 2, wreck: 1.4, flats: 1.3 }, ev: ['sardinerun'],
    desc: 'The sandbar of the Lantern Cays drops away here. Trevally and sharks patrol the edge on the rising tide.' },
  { id: 'lighthouse-reef', name: 'Lighthouse Reef', kind: 'reef point', x: 3850, z: -600, r: 90, tide: null, time: 'dusk',
    bonus: { snapper: 1.7, grouper: 1.5 }, ev: ['spawning', 'squidnight'],
    desc: 'Under the old lighthouse ruin the reef is cut by gullies full of snapper. They bite best as the light goes.' },
  { id: 'kelp-edge', name: 'Kelp Edge', kind: 'kelp edge', x: -3550, z: -1730, r: 140, tide: 'high', time: 'dusk',
    bonus: { kelp: 1.8, jacks: 1.3 }, ev: ['sardinerun'],
    desc: 'Where the Stillwater kelp ends, bass and sheephead hunt the open edge. Fish it on a high tide at dusk.' },
  { id: 'galleon-mark', name: 'Galleon Mark', kind: 'wreck mark', x: 3250, z: -3240, r: 80, tide: 'slack', time: 'night',
    bonus: { wreck: 2, grouper: 1.6, snapper: 1.3 }, ev: ['spawning'],
    desc: 'The galleon lies 25 m down. Fish the slack tide at night, when the big groupers leave the hold.' },
  { id: 'the-boilers', name: 'The Boilers', kind: 'wreck mark', x: 2870, z: -3090, r: 70, tide: 'moving', time: null,
    bonus: { wreck: 1.8, jacks: 1.6 }, ev: ['sardinerun'],
    desc: 'The steamer\'s boilers stand up off the sand. Amberjack circle them whenever the current runs.' },
  { id: 'crown-bank', name: 'Crown Bank', kind: 'seamount top', x: 1600, z: 4100, r: 160, tide: 'moving', time: 'dawn',
    bonus: { tuna: 2, jacks: 2, billfish: 1.6, mahi: 1.3 }, ev: ['tunarun', 'sardinerun', 'mahilog'],
    desc: 'Over the Crown the seabed climbs from 60 m almost to the surface. The current over the top lights it up at dawn.' },
  { id: 'golden-line', name: 'The Golden Line', kind: 'weed line', x: 3200, z: 1100, r: 260, tide: null, time: 'day',
    bonus: { mahi: 2.4, tuna: 1.3, mackerel: 1.3 }, ev: ['mahilog', 'tunarun'],
    desc: 'A long line of golden weed drifts here east of home. Mahi hide under it by day.' },
  { id: 'trench-lip', name: 'Trench Lip', kind: 'drop-off ledge', x: 900, z: 6250, r: 200, tide: null, time: 'night',
    bonus: { deep: 2, billfish: 1.8, tuna: 1.5, squid: 1.5 }, ev: ['squidnight', 'tunarun'],
    desc: 'The seabed falls into the trench south of Whalebone. At night things come up from the deep.' },
  { id: 'breaker-point', name: 'Breaker Point', kind: 'reef point', x: 330, z: -2240, r: 100, tide: 'falling', time: 'low',
    bonus: { jacks: 1.8, snapper: 1.4, mackerel: 1.3 }, ev: ['sardinerun'],
    desc: 'Beside the White Horses the falling tide stands up in breakers. Jacks hunt in the foam.' },
  { id: 'turning-seam', name: 'Turning Seam', kind: 'current seam', x: -1550, z: 800, r: 150, tide: 'moving', time: null,
    bonus: { tuna: 1.7, jacks: 1.5, mahi: 1.4 }, ev: ['tunarun', 'mahilog'],
    desc: 'The current that feeds the Turning leaves a seam of slick water. Pelagic fish run along it.' },
];
const SPOT_BY = Object.fromEntries(SPOTS.map((s) => [s.id, s]));
const GULLHAVEN = ISLANDS.find((I) => I.id === 'cliffs') ?? { x: -1600, z: -3300, r: 650 };
const CONTEST_R = 2600;   // m from Gullhaven: the contest waters

// ------------------------------------------------------------------ tide (tides.js by agent T can replace it)
const TIDE_P = 12.42;   // hours: two tides a day
/** Default tide at absolute game hour G: { level -1..1, rising }. */
export function tideAt(G) { const a = TAU * (G - 2) / TIDE_P; return { level: Math.cos(a), rising: Math.sin(a) < 0 }; }
export function tideState(t) { return t.level > 0.72 ? 'high' : t.level < -0.72 ? 'low' : t.rising ? 'rising' : 'falling'; }
function tideFit(want, t) {
  if (!want) return 1;
  const s = tideState(t), slack = Math.abs(t.level) > 0.85;
  if (want === 'moving') return slack ? 0.3 : 1;
  if (want === 'slack') return slack ? 1 : 0.35;
  if (want === 'rising' || want === 'falling') return want === (t.rising ? 'rising' : 'falling') ? (slack ? 0.6 : 1) : 0.3;
  return want === s ? 1 : 0.35;
}
function timeFitH(want, h) {
  if (!want) return 1;
  const dawn = Math.max(0, 1 - Math.abs(h - 6.2) / 1.8), dusk = Math.max(0, 1 - Math.abs(h - 19.3) / 1.8);
  const day = h > 8 && h < 17.5 ? 1 : 0, night = h > 21 || h < 4.5 ? 1 : 0;
  const v = { dawn, dusk, low: Math.max(dawn, dusk), night: Math.max(night, 0.5 * Math.max(dawn, dusk)), day, morning: Math.max(dawn, h > 6 && h < 10.5 ? 1 : 0) }[want];
  return 0.3 + 0.7 * (v ?? 1);
}
/** How good a spot is now, 0.1..1, and a word for it. */
export function spotQuality(S, G, tide = tideAt(G)) {
  const q = tideFit(S.tide, tide) * timeFitH(S.time, ((G % 24) + 24) % 24);
  return q;
}
export const qualityWord = (q) => (q > 0.7 ? 'on' : q > 0.3 ? 'fair' : 'slow');
export function bestText(S) {
  const t = { rising: 'a rising tide', falling: 'a falling tide', moving: 'a running tide', slack: 'slack water', high: 'high tide', low: 'low tide' }[S.tide];
  const h = { dawn: 'at dawn', dusk: 'at dusk', low: 'at dawn and dusk', night: 'at night', day: 'by day', morning: 'in the morning' }[S.time];
  if (t && h) return `Best on ${t} ${h}.`;
  if (t) return `Best on ${t}.`;
  if (h) return `Best ${h}.`;
  return 'Good at any time.';
}

// ------------------------------------------------------------------ fishing events
// lead: hours of signs before the start; dur: hours; r: radius (m); fx: effects
export const KINDS = {
  tunarun:    { name: 'Tuna run', lead: 2, dur: 4.5, r: 520, notice: 3500, boost: { tuna: 3.2, mackerel: 1.5 }, speed: 0.55, spawn: { tuna: 4 }, others: 0.7, balls: 2.5, birds: true, boils: 'tuna',
    lead1: (S) => `Terns are gathering high over ${S}.`, start: (S) => `Birds are working off ${S}: tuna are busting bait at the surface.`, sub: 'Troll a plug or cast a popper under the birds.' },
  sardinerun: { name: 'Sardine run', lead: 3, dur: 5, r: 800, notice: 3000, boost: { bait: 2, tuna: 2, mackerel: 2, jacks: 2, billfish: 1.8, mahi: 1.6 }, speed: 0.6, spawn: { bait: 3, tuna: 2, jacks: 2 }, others: 0.8, balls: 6, birds: true, boils: 'bait',
    lead1: (S) => `The water off ${S} has gone dark and nervous.`, start: (S) => `A sardine run off ${S}: the bait is balled up and the predators are in.`, sub: 'Every hunter in the sea is here. Drop a jig under the ball.' },
  squidnight: { name: 'Squid night', lead: 3, dur: 7, r: 900, notice: 1800, boost: { squid: 5 }, speed: 0.7, spawn: { squid: 5 }, others: 1, glow: 'squid', night: true,
    lead1: (S) => `The Gullhaven squid boats are heading for ${S} tonight.`, start: (S) => `Squid night at ${S}: keep your lantern lit and the squid come to the light.`, sub: 'Jig under the boat. Squid love a jig at night.' },
  spawning:   { name: 'Spawning aggregation', lead: 30, dur: 8, r: 260, notice: 1200, boost: { grouper: 3, snapper: 2.5 }, speed: 0.75, spawn: { grouper: 5, snapper: 4 }, others: 1, glow: 'spawn', night: true,
    lead1: (S) => `Two nights to the full moon. Groupers are gathering at ${S}.`, start: (S) => `Full moon over ${S}: the groupers and snappers are spawning.`, sub: 'An old rule here: take one and leave the rest to spawn.' },
  tarpon:     { name: 'Tarpon migration', lead: 14, dur: 46, r: 900, notice: 2000, boost: { tarpon: 4, flats: 1.3 }, speed: 0.75, spawn: { tarpon: 5 }, others: 1, boils: 'tarpon', lowLight: true,
    lead1: () => 'Fishers on the Tangle flats saw silver backs rolling at dawn.', start: (S) => `The tarpon have come to ${S}. They roll at dawn and dusk.`, sub: 'A popper or a live bait at first or last light. Bow to them when they jump.' },
  mahilog:    { name: 'Drifting log', lead: 1.5, dur: 10, r: 140, notice: 900, boost: { mahi: 5, jacks: 1.4 }, speed: 0.6, spawn: { mahi: 6 }, others: 0.9, log: true,
    lead1: (S) => `A drifting log was sighted near ${S}.`, start: (S) => `A log with a weed mat is drifting near ${S}: mahi hold under it.`, sub: 'Cast past the log and work a popper back along it.' },
  redtide:    { name: 'Red tide', lead: 20, dur: 34, r: 1300, notice: 2500, boost: {}, all: 0.35, speed: 2.2, spawn: {}, others: 0.45, tint: true,
    lead1: (S) => `The water off ${S} is turning a rusty colour.`, start: (S) => `A red tide near ${S}: the fish have gone off the bite.`, sub: 'It will pass in a day or two. Fish somewhere else.' },
  jellybloom: { name: 'Jellyfish bloom', lead: 16, dur: 30, r: 1000, notice: 1500, boost: {}, all: 0.5, speed: 1.8, spawn: { jelly: 6 }, others: 0.6, glow: 'jelly',
    lead1: (S) => `Moon jellies are washing up on the beaches near ${S}.`, start: (S) => `A jellyfish bloom off ${S}: few fish bite, but dive in and look.`, sub: 'Thousands of jellies drift by. The fish have moved off.' },
  contest:    { name: 'Gullhaven fishing contest', lead: 30, dur: 14, r: CONTEST_R, notice: 1e9, boost: {}, speed: 1, spawn: {}, others: 1, contest: true,
    lead1: () => 'The Gullhaven fishing contest is tomorrow. Biggest fish caught in Gullhaven waters by sundown wins.', start: () => 'The Gullhaven fishing contest is on until sundown. Biggest fish in Gullhaven waters wins.', sub: 'Every fish you catch within a couple of kilometres of Gullhaven is entered.' },
};
export const KIND_LIST = Object.keys(KINDS);
const POOL = [['tunarun', 1.2], ['sardinerun', 0.9], ['squidnight', 1], ['tarpon', 0.7], ['mahilog', 1], ['redtide', 0.3], ['jellybloom', 0.4]];
const START_H = { tunarun: [6, 16.5], sardinerun: [7, 8.5], squidnight: [20.5, 20.5], tarpon: [5, 5], mahilog: [7, 9], redtide: [0, 4], jellybloom: [9, 11], contest: [6, 6] };
const RIVALS = ['Marta Hale', 'old Ferris', 'Ines Calder', 'Tobin Rook', 'the Gannet sisters', 'Pell the ferryman'];
const RIVAL_FISH = [['amberjack', 'an amberjack'], ['yellowfin', 'a yellowfin tuna'], ['kingmackerel', 'a king mackerel'], ['cobia', 'a cobia'], ['gianttrevally', 'a giant trevally']];

/** Full-moon night starting on the evening of `day` (the moon is fullest at the turn of the next day). */
export function isFullMoonEve(day) { return Math.abs(moonPhase(day + 1, 0) - 0.5) < 0.5 / MOON_DAYS; }
// red tides and jelly blooms are named after the nearest spot people know
const AREA_EV = { redtide: ['vent-reef', 'kelp-edge', 'silver-flats', 'breaker-point'], jellybloom: ['the-seam', 'golden-line', 'sunrise-point', 'coral-heads'] };
/** "this evening", "tomorrow morning", "on day 9": when G is, seen from now. */
export function whenRel(G, now) {
  const h = ((G % 24) + 24) % 24, part = h < 12 ? 'morning' : h < 17.5 ? 'afternoon' : h < 21 ? 'evening' : 'night';
  const dd = dayOf(G) - dayOf(now);
  if (dd === 0) return part === 'night' ? 'tonight' : `this ${part}`;
  if (dd === 1) return part === 'night' ? 'tomorrow night' : `tomorrow ${part}`;
  return `on day ${dayOf(G)}`;
}
// What the tavern says before an event (agent V reads these through rumours()).
export const RUMOUR = {
  tunarun: (S, w) => `An old hand reckons the tuna will run off ${S} ${w}. Watch for the birds.`,
  sardinerun: (S, w) => `The sardines are moving. They say there will be a run off ${S} ${w}, and every hunter in the sea will follow.`,
  squidnight: (S, w) => `The squid boats are going out to ${S} ${w}. Bring a lantern and a jig.`,
  spawning: (S, w) => `On the full moon the groupers gather at ${S} to spawn. That is ${w}.`,
  tarpon: (S, w) => `The tarpon are coming to ${S} ${w}. Fish them at dawn and dusk.`,
  mahilog: (S, w) => `Someone saw a drifting log with weed on it near ${S}. Mahi will be under it ${w}.`,
  redtide: (S, w) => `The water near ${S} is turning rusty. A red tide ${w}: fish somewhere else.`,
  jellybloom: (S, w) => `Jellies are drifting toward ${S}. There will be a bloom ${w}.`,
  contest: (S, w, e) => `The Gullhaven fishing contest is ${w}. Biggest fish in Gullhaven waters by sundown wins ${e?.prize ?? 500} coins and more.`,
};
const spotsFor = (kind) => (AREA_EV[kind] ? AREA_EV[kind].map((id) => SPOT_BY[id]) : SPOTS.filter((s) => s.ev.includes(kind)));

function makeEvent(kind, day, r, spot, opts = {}) {
  const K = KINDS[kind], sh = START_H[kind];
  const h0 = opts.h0 ?? (sh[0] + (sh[1] - sh[0]) * (r() < 0.5 ? 0 : 1) + (kind === 'tunarun' || kind === 'mahilog' ? r() * 1.2 : 0));
  const start = (day - 1) * 24 + h0;
  let x = spot.x, z = spot.z;
  if (kind === 'contest') { x = GULLHAVEN.x; z = GULLHAVEN.z; }
  const e = { id: `${kind}-${day}-${spot.id}`, kind, name: K.name, day, start, end: start + (opts.dur ?? K.dur), lead: start - K.lead,
    spot: spot.id, place: spot.name, x, z, r: K.r, seed: Math.floor(r() * 1e9), sky: false };
  if (kind === 'mahilog') { const a = r() * TAU; e.dir = a; e.drift = 0.12 + r() * 0.08; e.x = spot.x + Math.sin(a) * spot.r * 0.4; e.z = spot.z + Math.cos(a) * spot.r * 0.4; }
  if (kind === 'contest') {
    const [fid, fname] = RIVAL_FISH[Math.floor(r() * RIVAL_FISH.length)];
    e.rival = { name: RIVALS[Math.floor(r() * RIVALS.length)], fish: fid, fishName: fname, kg: Math.round((14 + r() * 22) * 10) / 10 };
    e.prize = 500;   // econ: 500 plus 8 a kg (docs/PROGRESSION.md 5.6)
  }
  return e;
}

const _weeks = new Map();
/** Fishing events of in-game week w (days 7w+1 .. 7w+7), sorted by start. Pure and deterministic. */
export function weekEvents(w) {
  if (_weeks.has(w)) return _weeks.get(w);
  const r = rng(Math.floor(hash(w, 77, 5) * 4294967296)), out = [], d0 = w * 7 + 1;
  const busy = new Set();   // days with a daytime or night fishing event already
  for (let d = d0; d < d0 + 7; d++) if (isFullMoonEve(d)) {
    const n = Math.floor((d + 4) / MOON_DAYS), list = spotsFor('spawning'), pick = SEASON_HOOKS.spawning ? SEASON_HOOKS.spawning(d) : null;   // seasons.js: the dry months' Nassau groupers
    const S = (pick && SPOT_BY[pick.spot]) || list[Math.floor(hash(n, 21) * list.length)];
    const e = makeEvent('spawning', d, r, S, { h0: 19 }); e.species = pick ? pick.species : n % 2 ? 'snapper' : 'grouper'; out.push(e);
  }
  if (w % 2 === 0) { out.push(makeEvent('contest', d0 + 5, r, SPOT_BY['gull-shelf'])); busy.add(d0 + 5); }
  const want = 2 + (r() < 0.45 ? 1 : 0), used = new Set();
  const pw = (k) => (SEASON_HOOKS.pool ? SEASON_HOOKS.pool(k, d0) : 1);   // seasons.js: the season weights the pool
  if (w === 0) {   // the first week starts with a tuna run close to home, so a new player meets one early
    out.push(makeEvent('tunarun', 2, r, SPOT_BY['the-seam'], { h0: 7 })); busy.add(2); used.add('tunarun');
  }
  let tries = 0;
  while (used.size < want + (w === 0 ? 1 : 0) && tries++ < 40) {
    let tot = 0; for (const [k, p] of POOL) if (!used.has(k)) tot += p * pw(k);
    let x = r() * tot, kind = POOL[0][0];
    for (const [k, p] of POOL) { if (used.has(k)) continue; x -= p * pw(k); if (x <= 0) { kind = k; break; } }
    const K = KINDS[kind], days = Math.ceil((START_H[kind][1] + K.dur) / 24);
    let day = -1;
    for (let k = 0; k < 7; k++) {
      const d = d0 + Math.floor(r() * 7);
      let ok = d + days - 1 < d0 + 7 + 1;
      for (let j = 0; j < days && ok; j++) if (busy.has(d + j)) ok = false;
      if (w === 0 && d === 1) ok = false;   // day one is a quiet first day
      if (ok) { day = d; break; }
    }
    used.add(kind);
    if (day < 0) continue;
    const list = spotsFor(kind);
    const e = makeEvent(kind, day, r, list[Math.floor(r() * list.length)]);
    out.push(e); for (let j = 0; j < days; j++) busy.add(day + j);
  }
  out.sort((a, b) => a.start - b.start);
  _weeks.set(w, out);
  if (_weeks.size > 40) _weeks.delete(_weeks.keys().next().value);
  return out;
}
// seasons.js (Phase 8): pool(kind, day) weights the event pool, spawning(day) -> { species, spot } | null picks a full moon's
// aggregation, bite(sp, x, z) and spawn(sp, ctx) are the season's and the water temperature's factors. Null: no change.
export const SEASON_HOOKS = { pool: null, spawning: null, bite: null, spawn: null };
/** Forget the cached weeks (seasons.js calls it when the season calendar changes: a save loaded, the host's year). */
export function clearSchedule() { _weeks.clear(); }
/** Fishing events overlapping game hours [G0, G1] (including their lead-up when withLead). */
export function fishEventsBetween(G0, G1, withLead = true, out = []) {
  out.length = 0;
  const w0 = Math.max(0, Math.floor((dayOf(G0 - 72) - 1) / 7)), w1 = Math.max(0, Math.floor((dayOf(G1) - 1) / 7));
  for (let w = w0; w <= w1; w++) for (const e of weekEvents(w)) if ((withLead ? e.lead : e.start) <= G1 && e.end >= G0) out.push(e);
  return out;
}

// ------------------------------------------------------------------ sky events (one night = evening of `day` to the next morning)
const _nights = new Map();
/** Sky of the night starting on `day`: { aurora, meteors, eclipse, fireballs: [hours], ... } or null. Pure. */
export function skyNight(day) {
  if (day < 1) return null;
  if (_nights.has(day)) return _nights.get(day);
  const full = isFullMoonEve(day), nearFull = Math.abs(moonPhase(day + 1, 0) - 0.5) < 1.6 / MOON_DAYS;
  const n = Math.floor((day + 4) / MOON_DAYS);
  const eclipse = full && (n === 3 || (n > 3 && hash(n, 91) < 0.16));
  const shower = (d) => d > 3 && d % 13 === 5 && hash(Math.floor(d / 13), 17) < 0.85;   // a shower about every 13 days
  const meteorsPeak = shower(day), meteors = meteorsPeak || shower(day - 1);           // the peak night and a weaker night after
  const aurora = (!nearFull && day > 2 && hash(day, 33) < 0.07) || day === 8;           // night 8 is dark (new moon): the first aurora
  const r = rng(Math.floor(hash(day, 55) * 4294967296));
  const fireballs = [];
  if (meteors) { fireballs.push(24 + 0.5 + r() * 3.2); if (meteorsPeak && r() < 0.45) fireballs.push(24 + 0.3 + r() * 3.8); }
  const res = (aurora || meteors || eclipse || full) ? { day, aurora, meteors, peak: meteorsPeak, eclipse, full, fireballs,
    auroraSeed: r() * 100, auroraStart: 21 + r() * 1.2, auroraEnd: 24 + 3.2 + r() * 1.2 } : null;
  _nights.set(day, res);
  if (_nights.size > 80) _nights.delete(_nights.keys().next().value);
  return res;
}
/** The sky of the night starting on `day` in a region whose look sets the aurora's odds (0..1; task 3.2): home's moon, meteors
 *  and eclipses, with the region's own aurora nights. Without odds (home, the open sea, the coral chain) it is skyNight(day). Pure. */
export function regionSkyNight(day, odds = null) {
  if (!Number.isFinite(odds)) return skyNight(day);
  if (day < 1) return null;
  const H = skyNight(day), aurora = hash(day, 34, 5) < clamp(odds, 0, 1);
  if (!aurora && !H) return null;
  const r = rng(Math.floor(hash(day, 57) * 4294967296));
  const own = { auroraSeed: r() * 100, auroraStart: 19.5 + r() * 1.5, auroraEnd: 24 + 4 + r() * 1.5 };   // the north's nights are long
  if (!H) return { day, aurora, meteors: false, peak: false, eclipse: false, full: false, fireballs: [], ...own };
  return { ...H, aurora, ...own };
}
const ECL = { p0: 22.5, p1: 26.15 };   // partial eclipse from 22:30 to 02:09 next day; totality about 23:42 to 00:55

// ------------------------------------------------------------------ GLSL: aurora, meteors, moon, stars
const GLSL_COMMON = /* glsl */`
  float twH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float twH3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float twN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(twH(i), twH(i + vec2(1.0, 0.0)), f.x), mix(twH(i + vec2(0.0, 1.0)), twH(i + vec2(1.0, 1.0)), f.x), f.y); }
  uniform float uT, uSeed;
  // Curtains hanging over the northern sky (-z): a few layers between heights 1 and 2.6 (arbitrary units) seen from the
  // camera; green at the lower edge, violet above. d: unit view direction.
  vec3 twAurora(vec3 d) {
    if (d.y < 0.015) return vec3(0.0);
    vec3 col = vec3(0.0);
    float t = uT;
    for (int i = 0; i < 9; i++) {
      float h = 1.0 + float(i) * 0.19;
      vec2 p = d.xz / d.y * h;
      float x = p.x + uSeed;
      float wav = 1.4 * sin(x * 0.33 + t * 0.021) + 0.9 * twN(vec2(x * 0.22 + t * 0.012, 3.7)) + 0.5 * sin(x * 0.9 - t * 0.05);
      float z1 = p.y + 5.2 + wav, z2 = p.y + 8.0 + 0.7 * wav + 0.8 * sin(x * 0.18 + 1.7 + t * 0.017);
      float band = exp(-z1 * z1 * 1.7) + 0.55 * exp(-z2 * z2 * 1.2);
      float rn = twN(vec2(x * 4.2 + wav * 2.2, t * 0.12 + float(i) * 0.07)); float rays = 0.15 + 1.2 * rn * rn;
      float top = 1.0 - (h - 1.0) / 1.75;
      vec3 c = mix(vec3(0.12, 1.0, 0.42), vec3(0.62, 0.22, 0.95), smoothstep(1.25, 2.3, h));
      col += c * band * rays * top * top;
    }
    float pulse = 0.7 + 0.3 * sin(t * 0.07 + twN(vec2(d.x * 3.0, t * 0.02)) * 3.0);
    return col * 0.16 * pulse * smoothstep(0.015, 0.14, d.y);
  }
  // The cold north's lights (task 3.2): curtains standing in the sky, a near one about 40 degrees up in the north that can swing
  // overhead and a fainter one low in the north. Each is a sheet hanging from a line across the sky that folds slowly and ripples
  // as it drifts (twFold): a view ray crosses it at one height (found in a few steps), so the curtain has a sharp violet hem along
  // its foot, green rays rising from it and fading up into a hint of violet; it glows brightest where it is seen edge-on, in folds.
  uniform float uNorth;
  float twFold(float x, float t) { return 1.5 * sin(x * 0.21 + t * 0.006) + 0.8 * sin(x * 0.53 - t * 0.016 + 1.3) + 0.3 * sin(x * 1.6 + t * 0.04)
    + 0.6 * twN(vec2(x * 0.35 + t * 0.004, 7.1)); }
  float twFoldD(float x, float t) { return 0.315 * cos(x * 0.21 + t * 0.006) + 0.424 * cos(x * 0.53 - t * 0.016 + 1.3) + 0.48 * cos(x * 1.6 + t * 0.04); }
  vec3 twCurtain(vec2 q, float Z, float seed, float top, float t) {
    if (abs(q.y) < 1e-4) return vec3(0.0);
    float h = 1.6;
    for (int k = 0; k < 5; k++) { float xk = 0.6 * q.x * h + seed; h = mix(h, (-Z - twFold(xk, t)) / q.y, 0.7); }
    float x = 0.6 * q.x * h + seed, miss = abs(q.y * h + Z + twFold(x, t));
    if (h < 0.9 || h > top + 0.3 || miss > 0.35) return vec3(0.0);
    vec2 tg = normalize(vec2(1.0, -0.6 * twFoldD(x, t)));
    float graze = abs(q.x * tg.y - q.y * tg.x) / length(q);   // 0 edge-on .. 1 face-on
    float up = (h - 1.0) / (top - 1.0);
    float rn = twN(vec2(x * 9.0, t * 0.05 + 3.0)), rays = 0.25 + 1.5 * rn * rn;
    float lum = smoothstep(-0.03, 0.01, up) * exp(-max(0.0, up) * 2.2) * (1.0 - smoothstep(0.85, 1.05, up)) * (1.0 - smoothstep(0.2, 0.35, miss));
    vec3 c = mix(vec3(0.62, 0.3, 1.0), vec3(0.16, 1.0, 0.5), smoothstep(0.0, 0.07, up));   // the violet hem, then green
    c = mix(c, vec3(0.48, 0.3, 0.95), 0.6 * smoothstep(0.45, 1.0, up));                    // a hint of violet high up
    return c * rays * lum / (0.35 + graze);
  }
  vec3 twAuroraN(vec3 d) {
    if (d.y < 0.015) return vec3(0.0);
    vec2 q = d.xz / d.y; float t = uT;
    vec3 col = twCurtain(q, 1.2, uSeed + 3.72, 3.2, t) + 0.5 * twCurtain(q, 4.5, uSeed + 13.95, 2.6, t);
    col *= 0.45 * (0.75 + 0.25 * sin(t * 0.045 + twN(vec2(d.x * 2.0, t * 0.01)) * 4.0)) * smoothstep(0.015, 0.12, d.y);
    return col / (1.0 + 0.6 * col.g);   // where folds crowd it glows but does not burn out
  }
`;
const DOME_FRAG = /* glsl */`
  ${GLSL_COMMON}
  uniform float uAur, uMet, uStars, uMoon, uEclK, uFireK;
  uniform vec3 uMoonDir, uShadow, uRad, uFireA, uFireB;
  varying vec3 vDir;
  vec3 streak(vec3 d, vec3 a, vec3 b, float w, float k) {
    vec3 ab = b - a; float tt = clamp(dot(d - a, ab) / max(1e-6, dot(ab, ab)), 0.0, 1.0);
    vec3 q = d - (a + ab * tt); float dist2 = dot(q, q);
    return vec3(exp(-dist2 / (w * w)) * tt * tt);
  }
  void main() {
    vec3 d = normalize(vDir);
    vec3 col = vec3(0.0);
    float hor = smoothstep(-0.01, 0.06, d.y);
    // moon (full, or in eclipse)
    float md = 1.0 - dot(d, uMoonDir), R = 0.028;
    float th = sqrt(max(0.0, 2.0 * md));
    float disk = uMoon * (1.0 - smoothstep(R * 0.93, R, th));
    // stars, hidden behind the moon
    if (uStars > 0.0) {
      vec3 q = d * 300.0, cell = floor(q);
      float h = twH3(cell);
      if (h > 0.982) {
        vec3 f = fract(q) - 0.5 - (vec3(twH3(cell + 1.3), twH3(cell + 2.7), twH3(cell + 4.1)) - 0.5) * 0.5;
        float tw = 0.75 + 0.25 * sin(uT * (1.5 + 3.0 * h) + h * 50.0);
        col += vec3(0.85, 0.9, 1.0) * exp(-dot(f, f) * 70.0) * (h - 0.982) / 0.018 * tw * uStars * 0.9;
      }
    }
    col *= 1.0 - disk;
    if (uAur > 0.0) col += (uNorth > 0.5 ? twAuroraN(d) : twAurora(d)) * uAur;
    if (uMoon > 0.0) {
      vec2 mp = vec2(dot(d, cross(uMoonDir, vec3(0.0, 1.0, 0.0))), d.y - uMoonDir.y) / R;
      float mare = 0.82 + 0.18 * twN(mp * 2.3 + 4.0) - 0.12 * smoothstep(0.45, 0.6, twN(mp * 1.4 + 9.0));
      vec3 lit = vec3(1.0, 0.97, 0.88) * mare * 1.15;
      // the earth's shadow: umbra (copper) with a soft penumbra edge
      float sd = sqrt(max(0.0, 2.0 * (1.0 - dot(d, uShadow))));
      float umb = 1.0 - smoothstep(R * 1.85, R * 2.15, sd);
      float pen = 1.0 - smoothstep(R * 2.0, R * 3.2, sd);
      vec3 red = vec3(0.62, 0.2, 0.07) * mare * (0.55 + 0.45 * smoothstep(R * 0.3, R * 1.9, sd));
      vec3 mc = mix(lit * (1.0 - 0.45 * pen * uEclK), red, umb * uEclK);
      col += mc * disk;
      float lum = mix(1.0, 0.22, uEclK * umb);
      col += mix(vec3(0.75, 0.8, 0.95), vec3(0.6, 0.25, 0.12), uEclK * umb) * exp(-th / 0.06) * 0.18 * uMoon * lum * (1.0 - disk);
    }
    // meteors from a radiant
    if (uMet > 0.0) {
      vec3 t1 = normalize(cross(uRad, vec3(0.0, 1.0, 0.0))), t2 = cross(uRad, t1);
      for (int i = 0; i < 4; i++) {
        float fi = float(i), P = 6.0 + fi * 1.9, tt = uT + fi * 13.1;
        float c = floor(tt / P), u = tt - c * P;
        if (twH(vec2(c, fi)) > uMet) continue;
        float dur = 0.45 + 0.55 * twH(vec2(c, fi + 7.0));
        if (u > dur) continue;
        float a = twH(vec2(c, fi + 3.0)) * 6.2832, spread = 0.2 + 0.5 * twH(vec2(c, fi + 5.0));
        vec3 s = normalize(uRad + (t1 * cos(a) + t2 * sin(a)) * spread);
        vec3 mv = normalize(s - uRad);
        float len = 0.16 + 0.16 * twH(vec2(c, fi + 9.0)), k = u / dur;
        vec3 head = normalize(s + mv * len * k), tail = normalize(s + mv * len * max(0.0, k - 0.4));
        col += vec3(0.85, 0.92, 1.0) * streak(d, tail, head, 0.0011, k).x * sin(k * 3.1416) * 1.6 * step(0.04, head.y);
      }
    }
    if (uFireK > 0.0 && uFireK < 1.0) {
      vec3 head = normalize(mix(uFireA, uFireB, uFireK)), tail = normalize(mix(uFireA, uFireB, max(0.0, uFireK - 0.45)));
      float b = sin(uFireK * 3.1416);
      col += vec3(1.0, 0.85, 0.55) * streak(d, tail, head, 0.0035, uFireK).x * b * 2.4;
      float hd = length(d - head);
      col += vec3(0.6, 1.0, 0.7) * exp(-hd * hd / 0.00004) * b * 2.0 + vec3(1.0, 0.75, 0.45) * exp(-hd / 0.05) * b * 0.25;
    }
    gl_FragColor = vec4(col * hor, 1.0);
    #include <colorspace_fragment>
  }
`;
const DOME_VERT = /* glsl */`varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.9999; }`;
const REFL_VERT = /* glsl */`varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const REFL_FRAG = /* glsl */`
  ${GLSL_COMMON}
  uniform float uAur, uRough;
  uniform vec3 uCam;
  varying vec3 vW;
  void main() {
    vec3 v = vW - uCam; float dist = length(v); v /= dist;
    vec2 n = vec2(twN(vW.xz * 0.11 + uT * 0.35) - 0.5, twN(vW.zx * 0.13 - uT * 0.3 + 5.0) - 0.5) * uRough;
    vec3 r = normalize(vec3(v.x + n.x, -v.y, v.z + n.y));
    float fres = 0.18 + 0.82 * pow(max(1.0 - abs(v.y), 0.0), 5.0);
    float fade = smoothstep(12.0, 70.0, dist) * (1.0 - smoothstep(600.0, 900.0, dist));
    vec3 c = (uNorth > 0.5 ? twAuroraN(r) * 0.8 : twAurora(r)) * uAur * fres * fade * 1.2;
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`;

// ------------------------------------------------------------------ small visual helpers
function gullGeometry() {
  // nose +z; wings flap through aWing (0 body .. 1 tip)
  const P = [], W = [];
  const tri = (a, b, c, wa, wb, wc) => { P.push(...a, ...b, ...c); W.push(wa, wb, wc); };
  tri([0, 0, 0.34], [0.07, 0, -0.18], [-0.07, 0, -0.18], 0, 0, 0);
  tri([0.07, 0, -0.18], [0, 0, -0.42], [-0.07, 0, -0.18], 0, 0, 0);
  for (const s of [1, -1]) {
    const inF = [0.05 * s, 0, 0.1], inB = [0.05 * s, 0, -0.1], el = [0.36 * s, 0.05, 0.03], tip = [0.72 * s, 0, -0.16];
    tri(inF, el, inB, 0.07, 0.5, 0.07); tri(el, tip, inB, 0.5, 1, 0.07);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aWing', new THREE.Float32BufferAttribute(W, 1));
  return g;
}
function logGeometry() {
  // a weathered log and a ragged mat of golden weed, merged with vertex colours (one draw call)
  const parts = [];
  const log = new THREE.CylinderGeometry(0.32, 0.38, 4.6, 9, 1).rotateZ(Math.PI / 2).toNonIndexed();
  const lc = new Float32Array(log.attributes.position.count * 3);
  for (let i = 0; i < log.attributes.position.count; i++) { const k = 0.85 + 0.15 * Math.sin(i * 1.7); lc[i * 3] = 0.42 * k; lc[i * 3 + 1] = 0.31 * k; lc[i * 3 + 2] = 0.2 * k; }
  log.setAttribute('color', new THREE.BufferAttribute(lc, 3)); parts.push(log);
  const N = 26, pos = [], col = [];
  for (let i = 0; i < N; i++) {
    const a0 = i / N * TAU, a1 = (i + 1) / N * TAU, r0 = 3.2 + 1.3 * Math.sin(a0 * 3 + 1) + 0.6 * Math.sin(a0 * 7), r1 = 3.2 + 1.3 * Math.sin(a1 * 3 + 1) + 0.6 * Math.sin(a1 * 7);
    pos.push(0, 0.02, 0, Math.cos(a1) * r1 * 1.3, -0.06, Math.sin(a1) * r1, Math.cos(a0) * r0 * 1.3, -0.06, Math.sin(a0) * r0);
    const k = 0.85 + 0.15 * Math.sin(i * 2.3);
    col.push(0.78 * k, 0.6 * k, 0.2 * k, 0.6 * k, 0.45 * k, 0.14 * k, 0.6 * k, 0.45 * k, 0.14 * k);
  }
  const mat = new THREE.BufferGeometry();
  mat.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); mat.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  mat.computeVertexNormals(); parts.push(mat);
  // merge (both non-indexed)
  let n = 0; for (const p of parts) n += p.attributes.position.count;
  const P = new Float32Array(n * 3), C = new Float32Array(n * 3), Nn = new Float32Array(n * 3); let o = 0;
  for (const p of parts) {
    if (!p.attributes.normal) p.computeVertexNormals();
    P.set(p.attributes.position.array, o * 3); C.set(p.attributes.color.array, o * 3); Nn.set(p.attributes.normal.array, o * 3); o += p.attributes.position.count; p.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
  return g;
}
const POINT_VERT = /* glsl */`attribute float aA; attribute float aS; attribute vec3 aC; varying float vA; varying vec3 vC; uniform float uPx;
  void main() { vA = aA; vC = aC; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
    gl_PointSize = aA > 0.0 ? clamp(aS * uPx / -mv.z, 1.5, 48.0) : 0.0; }`;
const POINT_FRAG = /* glsl */`varying float vA; varying vec3 vC; uniform float uK;
  void main() { float d = length(gl_PointCoord - 0.5); if (vA <= 0.0 || d > 0.5) discard;
    gl_FragColor = vec4(vC, (1.0 - d * 2.0) * vA * uK);
    #include <colorspace_fragment>
  }`;
function makePoints(n, blending, renderOrder) {
  const pos = new Float32Array(n * 3), a = new Float32Array(n), s = new Float32Array(n), c = new Float32Array(n * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aA', new THREE.BufferAttribute(a, 1));
  g.setAttribute('aS', new THREE.BufferAttribute(s, 1)); g.setAttribute('aC', new THREE.BufferAttribute(c, 3));
  const m = new THREE.ShaderMaterial({ uniforms: { uPx: { value: 600 }, uK: { value: 1 } }, vertexShader: POINT_VERT, fragmentShader: POINT_FRAG,
    transparent: true, depthWrite: false, blending });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = renderOrder; p.visible = false;
  return { mesh: p, pos, a, s, c, vel: new Float32Array(n * 3), life: new Float32Array(n), n, next: 0,
    dirty() { g.attributes.position.needsUpdate = true; g.attributes.aA.needsUpdate = true; g.attributes.aS.needsUpdate = true; g.attributes.aC.needsUpdate = true; } };
}

const CSS = `
.twev { position: fixed; left: 50%; top: calc(146px + env(safe-area-inset-top, 0px)); transform: translateX(-50%); z-index: 9; pointer-events: none;
  max-width: min(460px, calc(100vw - 32px)); padding: 9px 14px; background: rgba(8,30,46,0.72); border-radius: 10px; backdrop-filter: blur(4px);
  color: #eaf7ff; font: 13px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: center; opacity: 0; transition: opacity .35s; }
.twev.show { opacity: 1; }
.twev b { display: block; font-size: 14px; color: #ffd27a; font-weight: 600; }
.twev span { display: block; color: #a9cbe0; font-size: 12.5px; margin-top: 2px; }
`;

// ------------------------------------------------------------------ runtime
export function createEvents({ scene, camera, state, sky = null, ocean = null, world = null, weather = null, boat = null, player = null,
  sun = null, hemi = null, compass = null, net = null, tide = null } = {}) {
  const listeners = [];
  const emit = (type, e) => { for (const fn of listeners) { try { fn(type, e); } catch (err) { console.error(err); } } state?.emit?.('fishEvent', type, e); };
  const found = () => (state.g.found = state.g.found || {});
  let guestDay = null, forcedFish = null, forcedSky = null, hostForced = false;
  const dayNow = () => guestDay ?? state.g.day;
  const Gnow = () => (dayNow() - 1) * 24 + state.hour();
  const gameSec = () => (dayNow() - 1) * 1200 + state.g.time;
  const tideNow = (G) => { if (tide) { const t = tide(G); if (t && Number.isFinite(t.level)) return t; } return tideAt(G); };

  // ---- toast
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const toastEl = document.createElement('div'); toastEl.className = 'twev'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl);
  const queue = []; let toastT = 0;
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function toast(title, sub = '') { if (queue.length < 6 && !queue.some((q) => q.title === title)) queue.push({ title, sub }); }
  function stepToast(dt) {
    if (toastT > 0) { toastT -= dt; if (toastT <= 0.4 && toastEl.classList.contains('show')) toastEl.classList.remove('show'); if (toastT > 0) return; }
    const q = queue.shift(); if (!q) return;
    toastEl.innerHTML = `<b>${esc(q.title)}</b>${q.sub ? `<span>${esc(q.sub)}</span>` : ''}`; toastEl.classList.add('show'); toastT = 6.5;
  }

  // ---- visuals
  const group = new THREE.Group(); group.name = 'tw-events'; scene.add(group);
  // The sky split: its own group, marked as this module's sky part so regions/home-hide.js does not hide it away from home (it hides
  // what a home-bound file added to the scene; the mark is the 'added by' name it reads, and it is not a home-bound file's).
  const skyGroup = new THREE.Group(); skyGroup.name = 'tw-events-skygroup'; skyGroup.userData.twAddedBy = 'events.js (sky)'; scene.add(skyGroup);
  const domeMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uSeed: { value: 0 }, uAur: { value: 0 }, uNorth: { value: 0 }, uMet: { value: 0 }, uStars: { value: 0 }, uMoon: { value: 0 }, uEclK: { value: 0 },
      uFireK: { value: -1 }, uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uShadow: { value: new THREE.Vector3(0, 1, 0) }, uRad: { value: new THREE.Vector3(0.45, 0.72, -0.53).normalize() },
      uFireA: { value: new THREE.Vector3() }, uFireB: { value: new THREE.Vector3() } },
    vertexShader: DOME_VERT, fragmentShader: DOME_FRAG, side: THREE.BackSide, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, transparent: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), domeMat);
  dome.frustumCulled = false; dome.renderOrder = -100.7; dome.visible = false; dome.name = 'tw-events-sky'; skyGroup.add(dome);
  const reflMat = new THREE.ShaderMaterial({
    uniforms: { uT: domeMat.uniforms.uT, uSeed: domeMat.uniforms.uSeed, uNorth: domeMat.uniforms.uNorth, uAur: { value: 0 }, uRough: { value: 0.05 }, uCam: { value: new THREE.Vector3() } },
    vertexShader: REFL_VERT, fragmentShader: REFL_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const refl = new THREE.Mesh(new THREE.CircleGeometry(900, 48).rotateX(-Math.PI / 2), cutFlat(reflMat, 'vW'));
  refl.frustumCulled = false; refl.renderOrder = 2; refl.visible = false; refl.name = 'tw-events-reflection'; skyGroup.add(refl);

  // birds working (tuna and sardine runs)
  const BIRDS = 28;
  const birdMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uLight: { value: 1 }, uFogCol: { value: new THREE.Color() }, uFogNear: { value: 100 }, uFogFar: { value: 900 } },
    vertexShader: /* glsl */`attribute float aWing; uniform float uT; varying float vW; varying float vFog; uniform float uFogNear, uFogFar;
      void main() { float id = float(gl_InstanceID); vW = aWing;
        float glide = smoothstep(-0.2, 0.4, sin(uT * 0.6 + id * 2.1));
        vec3 p = position; p.y += aWing * sin(uT * 8.0 + id * 1.7) * 0.42 * (1.0 - 0.8 * glide);
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        vFog = smoothstep(uFogNear, uFogFar, -mv.z); }`,
    fragmentShader: /* glsl */`uniform vec3 uFogCol; uniform float uLight; varying float vW; varying float vFog;
      void main() { vec3 c = mix(vec3(0.95, 0.95, 0.92), vec3(0.32, 0.34, 0.36), smoothstep(0.7, 1.0, vW)) * uLight;
        gl_FragColor = vec4(mix(c, uFogCol, vFog), 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.DoubleSide,
  });
  const birds = new THREE.InstancedMesh(gullGeometry(), birdMat, BIRDS);
  birds.frustumCulled = false; birds.visible = false; birds.name = 'tw-events-birds'; group.add(birds);
  const spray = makePoints(220, THREE.NormalBlending, 3); spray.mesh.name = 'tw-events-spray'; group.add(spray.mesh);
  const glow = makePoints(150, THREE.AdditiveBlending, 0); glow.mesh.name = 'tw-events-glow'; group.add(glow.mesh);
  const logMesh = new THREE.Mesh(logGeometry(), makeToonMaterial({ vertexColors: true, key: 'tw-event-log', side: THREE.DoubleSide }));
  logMesh.name = 'tw-events-log'; logMesh.visible = false; group.add(logMesh);
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
  const tmpCol = new THREE.Color(), AUR_GREEN = new THREE.Color('#3fe08a'), RUST = { s: new THREE.Color('#9a5a34'), m: new THREE.Color('#6e3e24'), d: new THREE.Color('#3a2418'), uw: new THREE.Color('#5a3a22') };

  // ---- spots on the map (world.mapPlaces) and found/heard state
  const spotKey = (id) => 'spot:' + id, heardKey = (id) => 'spot?:' + id;
  const isFound = (S) => !!found()[spotKey(S.id)];
  const isHeard = (S) => !!found()[heardKey(S.id)];
  let mapSig = '';
  function syncMap(actives) {
    if (!world) return;
    if (!Array.isArray(world.mapPlaces)) world.mapPlaces = [];
    let sig = '';
    for (const S of SPOTS) sig += isFound(S) ? 'F' : isHeard(S) ? 'H' : '-';
    for (const e of actives) if (known(e)) sig += e.id;
    if (sig === mapSig) return;
    mapSig = sig;
    const L = world.mapPlaces;
    for (let i = L.length - 1; i >= 0; i--) if (String(L[i].id || '').startsWith('ev-')) L.splice(i, 1);
    for (const S of SPOTS) {
      if (isFound(S)) L.push({ id: 'ev-' + S.id, kind: 'fishspot', name: S.name, x: S.x, z: S.z, always: true });
      else if (isHeard(S)) L.push({ id: 'ev-' + S.id, kind: 'fishspot-rumour', name: S.name + '?', x: S.x, z: S.z, always: true });
    }
    for (const e of actives) if (known(e) && !e.sky && e.kind !== 'contest') L.push({ id: 'ev-now-' + e.id, kind: 'fishevent', name: e.name, x: Math.round(e.x), z: Math.round(e.z), always: true });
  }
  function discover(S, how = 'sail') {
    if (isFound(S)) return false;
    found()[spotKey(S.id)] = dayNow();
    toast(`Fishing spot: ${S.name}`, `${S.desc} ${bestText(S)}`);
    emit('spot', { spot: S.id, how }); state.emit?.('change');
    return true;
  }

  // ---- event bookkeeping
  const seenLead = new Set(), seenStart = new Set(), seenEnd = new Set();
  const heardEv = new Set();   // event ids heard of this session (rumours)
  const known = (e) => e.sky || e.kind === 'contest' || heardEv.has(e.id) || near(e, e.r + 400);
  let fx = 0, fz = 0;
  const near = (e, R) => Math.hypot(e.x - fx, e.z - fz) < R;
  const _evs = [];
  let actives = [], leads = [];
  let forcedList = [];

  function forcedEvent(G) {
    if (!forcedFish) return null;
    if (G > forcedFish.end + 6) { forcedFish = null; return null; }
    return forcedFish;
  }
  function refreshLists(G) {
    fishEventsBetween(G - 6, G + 0.01, true, _evs);   // (6 h back: ends are announced, e.g. the contest result)
    actives = []; leads = [];
    for (const e of _evs) { if (G >= e.start && G < e.end) actives.push(e); else if (G >= e.lead && G < e.start) leads.push(e); }
    const f = forcedEvent(G);
    if (f) { if (G < f.end) actives.push(f); if (!_evs.includes(f)) _evs.push(f); }
  }
  function logPos(e, G, out) {
    const secs = Math.max(0, G - e.start) * 50;   // game seconds (one game hour is 50 real seconds)
    out.x = e.x + Math.sin(e.dir) * e.drift * secs; out.z = e.z + Math.cos(e.dir) * e.drift * secs; return out;
  }
  const _lp = { x: 0, z: 0 };
  function centreOf(e, G) { if (e.kind === 'mahilog') return logPos(e, G, _lp); _lp.x = e.x; _lp.z = e.z; return _lp; }

  // ---- sky state for the current night
  const skyNow = { night: null, aurora: 0, meteors: 0, ecl: 0, moon: 0, cover: 0, fireAt: -1, fireIdx: -1, aurVis: 0 };
  /** The region's aurora odds (look.sky.aurora), or null for home's nights (home itself, the open sea, the coral chain). */
  const auroraOdds = () => { if (isHome()) return null; const a = regionLook()?.sky?.aurora; return Number.isFinite(a) ? a : null; };
  function nightFor(G) {
    const h = ((G % 24) + 24) % 24, d = dayOf(G);
    const nd = h < 12 ? d - 1 : d;   // a night belongs to the day it started on
    const odds = auroraOdds();
    let N = odds === null ? skyNight(nd) : regionSkyNight(nd, odds);
    if (forcedSky && forcedSky.day === nd) N = { ...(N ?? { day: nd, fireballs: [], auroraSeed: 3, auroraStart: 21, auroraEnd: 28.5 }), ...forcedSky.set };
    return { N, hn: h < 12 ? h + 24 : h, nd };
  }

  // ---- contest
  const contest = { id: null, best: null, entries: 0, result: null };
  state.on?.('catch', (item) => {
    const G = Gnow();
    // a catch inside a spot finds it
    for (const S of SPOTS) if (Math.hypot(S.x - fx, S.z - fz) < S.r + 20) discover(S, 'catch');
    const e = actives.find((a) => a.kind === 'contest');
    if (!e || G >= e.end || Math.hypot(fx - e.x, fz - e.z) > e.r) return;
    if (contest.id !== e.id) { contest.id = e.id; contest.best = null; contest.entries = 0; contest.result = null; }
    contest.entries++;
    const kg = Math.round(item.weight * 10) / 10;
    const rivalNow = rivalAt(e, G);
    if (!contest.best || kg > contest.best.kg) {
      contest.best = { kg, name: item.name };
      toast(`Contest entry: ${kg} kg ${String(item.name).toLowerCase()}`, kg > rivalNow ? 'That tops the board in Gullhaven. Hold on to the lead until sundown.' : `The board's best is ${rivalNow} kg, by ${e.rival.name}.`);
    }
  });
  const rivalAt = (e, G) => Math.round(e.rival.kg * (0.55 + 0.45 * sstep(e.start, e.end - 2, G)) * 10) / 10;

  // ---- hooks: bites (fishing.js), spawns (rarity.js), bait balls (schools.js)
  const _near = [];
  function effectsNear(x, z, out) {
    out.length = 0;
    const G = gNow;
    for (const e of actives) {
      const K = KINDS[e.kind]; if (K.contest) continue;
      const c = centreOf(e, G), d = Math.hypot(x - c.x, z - c.z); if (d > e.r) continue;
      let k = 1 - sstep(e.r * 0.6, e.r, d);
      if (K.lowLight) { const h = ((G % 24) + 24) % 24; k *= 0.35 + 0.65 * Math.max(0, 1 - Math.abs(h - 6.2) / 2.2, 1 - Math.abs(h - 19.2) / 2.2); }
      if (e.kind === 'squidnight') k *= squidLight;
      if (k > 0.01) out.push(e, k);
    }
    return out;
  }
  let gNow = 0, squidLight = 0, wishUntil = -1;
  const api = {
    SPOTS, KINDS, GROUPS,
    /** Multiplier on a species' rod bite weight at (x, z): spots, events and the wish. */
    biteMul(sp, x, z) {
      const id = sp?.id ?? ''; let m = 1;
      for (const S of SPOTS) {
        const d = Math.hypot(x - S.x, z - S.z); if (d > S.r) continue;
        const q = spotQuality(S, gNow, tideNow(gNow)) * (1 - sstep(S.r * 0.7, S.r, d));
        let b = 1.15; for (const g in S.bonus) if (inGroup(g, id)) b = Math.max(b, S.bonus[g]);
        m *= 1 + (b - 1) * q;
      }
      effectsNear(x, z, _near);
      for (let i = 0; i < _near.length; i += 2) {
        const e = _near[i], k = _near[i + 1], K = KINDS[e.kind];
        let b = K.all ?? 1;
        for (const g in K.boost) if (inGroup(g, id)) b = Math.max(b, K.boost[g]);
        if (e.kind === 'spawning') b = inGroup(e.species, id) ? K.boost[e.species] : 1;
        m *= 1 + (b - 1) * k;
      }
      return SEASON_HOOKS.bite ? m * SEASON_HOOKS.bite(sp, x, z) : m;
    },
    /** Multiplier on the mean wait for a bite at (x, z): below 1 bites faster (a good spot, a run), above 1 slower. */
    biteSpeed(x, z) {
      let m = 1;
      for (const S of SPOTS) { const d = Math.hypot(x - S.x, z - S.z); if (d < S.r) m *= 1 - 0.28 * spotQuality(S, gNow, tideNow(gNow)) * (1 - sstep(S.r * 0.7, S.r, d)); }
      effectsNear(x, z, _near);
      for (let i = 0; i < _near.length; i += 2) m *= 1 + (KINDS[_near[i].kind].speed - 1) * _near[i + 1];
      if (gNow < wishUntil) m *= 0.85;
      return m;
    },
    /** Multiplier on a species' spawn weight near the focus (rarity.js spawnWeight; ctx has x, z). */
    spawnMul(sp, ctx) {
      if (!ctx || !Number.isFinite(ctx.x)) return 1;
      effectsNear(ctx.x, ctx.z, _near);
      const sea = SEASON_HOOKS.spawn ? SEASON_HOOKS.spawn(sp, ctx) : 1;
      if (!_near.length) return sea;
      const id = sp?.id ?? ''; let m = 1;
      for (let i = 0; i < _near.length; i += 2) {
        const e = _near[i], k = _near[i + 1], K = KINDS[e.kind];
        let b = 0;
        for (const g in K.spawn) if (inGroup(g, id)) b = Math.max(b, K.spawn[g]);
        if (e.kind === 'spawning') b = inGroup(e.species, id) ? K.spawn[e.species] : 0;
        m *= 1 + ((b || K.others) - 1) * k;
      }
      return m * sea;
    },
    /** Multiplier on the chance of a bait ball in a schools.js cell at (x, z) and game second gs. Deterministic. */
    ballMul(x, z, gs) {
      const G = gs / 50;
      let m = 1;
      fishEventsBetween(G, G + 1.5, false, _ballEvs);
      for (const e of _ballEvs) { const K = KINDS[e.kind]; if (!K.balls) continue; if (Math.hypot(x - e.x, z - e.z) < e.r * 1.2) m = Math.max(m, K.balls); }
      if (forcedFish && KINDS[forcedFish.kind].balls && G < forcedFish.end && Math.hypot(x - forcedFish.x, z - forcedFish.z) < forcedFish.r * 1.2) m = Math.max(m, KINDS[forcedFish.kind].balls);
      return m;
    },
  };
  const _ballEvs = [];

  // self-healing hook chains: if another module rewires a hook slot later, ours wraps the new one again
  let biteHooks = null;
  const myWeight = (sp, x, z, water) => (myWeight.inner ? myWeight.inner(sp, x, z, water) : 1) * api.biteMul(sp, x, z);
  const mySpeed = (x, z) => (mySpeed.inner ? mySpeed.inner(x, z) : 1) * api.biteSpeed(x, z);
  const mySpawn = (sp, ctx) => (mySpawn.inner ? mySpawn.inner(sp, ctx) : 1) * api.spawnMul(sp, ctx);
  const myBall = (x, z, gs) => (myBall.inner ? myBall.inner(x, z, gs) : 1) * api.ballMul(x, z, gs);
  let ballHooks = null;
  function chain() {
    if (biteHooks) {
      if (biteHooks.weight !== myWeight) { myWeight.inner = biteHooks.weight; biteHooks.weight = myWeight; }
      if (biteHooks.speed !== mySpeed) { mySpeed.inner = biteHooks.speed; biteHooks.speed = mySpeed; }
    }
    if (SPAWN_HOOKS && SPAWN_HOOKS.mul !== mySpawn) { mySpawn.inner = SPAWN_HOOKS.mul; SPAWN_HOOKS.mul = mySpawn; }
    if (ballHooks && ballHooks.p !== myBall) { myBall.inner = ballHooks.p; ballHooks.p = myBall; }
  }
  import('./fishing.js').then((m) => { if (m.BITE_HOOKS) { biteHooks = m.BITE_HOOKS; chain(); } }).catch(() => {});
  import('./schools.js').then((m) => { if (m.BALL_HOOKS) { ballHooks = m.BALL_HOOKS; chain(); } }).catch(() => {});

  // ---- rumours (tavern, dock talk)
  function rumours(max = 3) {
    const G = Gnow(), out = [];
    fishEventsBetween(G, G + 48, true, _rum);
    for (const e of _rum) {
      if (e.end < G) continue;
      const K = KINDS[e.kind], live = G >= e.start;
      out.push({ id: e.id, kind: e.kind, text: live ? K.start(e.place) : RUMOUR[e.kind](e.place, whenRel(e.start, G), e), event: e.id, spot: e.spot, start: e.start });
      if (out.length >= max) break;
    }
    // sky tonight
    const N = nightFor(G).N, h = ((G % 24) + 24) % 24;
    if (N && h > 12 && out.length < max) {
      if (N.eclipse) out.push({ id: 'sky-eclipse-' + N.day, kind: 'eclipse', text: 'The almanac says the full moon goes dark tonight, around midnight.' });
      else if (N.meteors) out.push({ id: 'sky-meteors-' + N.day, kind: 'meteors', text: 'Shooting stars tonight, they say. Look up after midnight.' });
    }
    // a spot tip for somewhere you have not been
    if (out.length < max) {
      const list = SPOTS.filter((S) => !isFound(S));
      if (list.length) { const S = list[Math.floor(hash(dayNow(), 404) * list.length)]; out.push({ id: 'spot-' + S.id, kind: 'spot', spot: S.id, text: `${S.name}: ${S.desc}` }); }
    }
    return out.slice(0, max);
  }
  const _rum = [];
  function hear(id) {
    const r = typeof id === 'object' ? id : null; const key = r ? r.id : id;
    let spotId = r?.spot ?? null;
    if (String(key).startsWith('spot-')) spotId = String(key).slice(5);
    const G = Gnow(); fishEventsBetween(G - 24, G + 72, true, _rum);
    for (const e of _rum) if (e.id === key || e.id === r?.event) { heardEv.add(e.id); spotId = e.spot; }
    const S = SPOT_BY[spotId];
    if (S && !isFound(S) && !isHeard(S)) { found()[heardKey(S.id)] = dayNow(); state.emit?.('change'); }
    return !!S;
  }

  // ---- compass markers (compass.addMarkers, if the compass has it)
  const marks = [];
  if (compass && typeof compass.addMarkers === 'function') compass.addMarkers(() => {
    marks.length = 0;
    for (const e of actives) if (!e.sky && known(e)) { const c = centreOf(e, gNow); marks.push({ id: 'ev-' + e.id, name: e.kind === 'contest' ? 'Contest' : e.name, x: c.x, z: c.z, color: '#8fe3ff' }); }
    for (const e of leads) if (heardEv.has(e.id)) marks.push({ id: 'ev-' + e.id, name: e.name + ' soon', x: e.x, z: e.z, color: '#a9cbe0' });
    return marks;
  });

  // ---- per-frame visuals
  let simT = 0, lastHour = -1, spotT = 0, spotIn = null, aurToast = -1, metToast = -1, eclToast = -1, eclTot = -1;
  const visit = new Map();   // spot id -> game hour of the last "is on" note
  function updateSky(dt, G, under, away = false) {
    const { N, hn, nd } = nightFor(G);
    const night = sky ? sky.night : (hn > 21 || hn < 29 ? 1 : 0);
    const W = sky?.weather ?? { cloud: 0, fog: 0, rain: 0 };
    const clear = clamp(1 - W.cloud * 0.92 - W.fog * 0.8 - W.rain * 0.5, 0, 1);
    const U = domeMat.uniforms;
    U.uT.value = gameSec() % 20000; U.uSeed.value = N ? N.auroraSeed : 0;
    U.uNorth.value = auroraOdds() !== null ? 1 : 0;   // the region's own curtains (task 3.2), also in the one sea, where the north counts as home; home and the rest keep twAurora
    // Drawn just after horizon.js's sky dome (renderOrder -101, opaque, which paints over anything drawn before it) and before its
    // clouds (-100.5), at home and away alike. Home used -1000 (before the sky dome), so the sky dome painted over it and the
    // aurora, meteors and eclipsed moon were never seen there; the dome is hidden on ordinary nights, so those are unchanged.
    dome.renderOrder = -100.7;
    let aur = 0, met = 0, moon = 0, ecl = 0, stars = 0;
    if (N && night > 0.05) {
      if (N.aurora) aur = sstep(N.auroraStart, N.auroraStart + 1, hn) * (1 - sstep(N.auroraEnd - 1, N.auroraEnd, hn));
      if (N.meteors) met = (N.peak ? 0.95 : 0.45) * (0.3 + 0.7 * sstep(21, 25.5, hn)) * (1 - sstep(28.5, 29.4, hn));
      if (N.full || N.eclipse) {
        keyDirAt(hn % 24, U.uMoonDir.value);
        const mh = hn % 24, up = mh >= 20.3 || mh < 5.35;
        moon = up ? 1 : 0;
        if (N.eclipse) {
          const e = -1.6 + 3.2 * clamp((hn - ECL.p0) / (ECL.p1 - ECL.p0), 0, 1);
          ecl = hn > ECL.p0 - 0.2 && hn < ECL.p1 + 0.2 ? 1 : 0;
          const m = U.uMoonDir.value; _v.set(0, 1, 0).cross(m).normalize();   // a direction across the sky
          U.uShadow.value.copy(m).addScaledVector(_v, e * 2.6 * 0.028).normalize();
          skyNow.cover = ecl ? clamp(1 - (Math.abs(e) * 2.6 - 1) / 2.0, 0, 1) : 0;
        } else skyNow.cover = 0;
      }
      stars = Math.max(aur ? 0.8 : 0, met ? 1 : 0, ecl * 0.6 + skyNow.cover * 0.4) * night;
    } else skyNow.cover = 0;
    // fireball
    let fk = -1;
    if (N && met > 0) for (let i = 0; i < N.fireballs.length; i++) {
      const t0 = N.fireballs[i], k = (hn - t0) * 3600 / 72 / 3.5;   // game hours -> seconds: one game hour is 50 s
      if (k >= 0 && k < 1) {
        fk = k;
        if (skyNow.fireIdx !== nd * 10 + i) {
          skyNow.fireIdx = nd * 10 + i;
          const a = hash(nd, i, 7) * TAU, el = 0.5 + 0.3 * hash(nd, i, 8);
          U.uFireA.value.set(Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el));
          U.uFireB.value.set(Math.sin(a + 0.55) * Math.cos(el - 0.38), Math.sin(el - 0.38), Math.cos(a + 0.55) * Math.cos(el - 0.38));
          if (!under && clear > 0.3) { toast('A fireball splits the sky', 'Make a wish. Luck is with you until sunrise.'); wishUntil = (nd - 1) * 24 + 30; emit('fireball', { day: nd }); }
        }
      }
    }
    // aurora is best from open sea: islands and their lights wash it out
    // (away from home there are no town lights to wash it out, and the home islands are not there: task 3.2)
    const open = away ? 1 : 0.3 + 0.7 * sstep(150, 1400, islandNear(fx, fz, 0).dist);
    const k = night * clear;
    U.uAur.value = aur * k * open; U.uMet.value = met * k; U.uMoon.value = moon * clamp(night * 1.5, 0, 1) * clamp(clear * 1.3, 0, 1);
    U.uEclK.value = ecl; U.uStars.value = stars * clear; U.uFireK.value = fk;
    skyNow.aurora = U.uAur.value; skyNow.meteors = U.uMet.value; skyNow.moon = U.uMoon.value; skyNow.ecl = ecl; skyNow.night = N; skyNow.fireAt = fk;
    const on = !under && (U.uAur.value > 0.005 || U.uMet.value > 0.005 || U.uMoon.value > 0.005 || U.uStars.value > 0.01 || fk >= 0);
    dome.visible = on;
    if (on) { dome.position.copy(camera.position); dome.scale.setScalar(Math.min(1500, camera.far * 0.9)); }
    // reflection in calm water
    const Ws = weather?.state, calm = clamp(1.35 - (Ws?.wave ?? 1) * 0.35 - (ocean?.wind?.speed ?? 7) / 16 - (Ws?.storm ?? 0), 0, 1);
    reflMat.uniforms.uAur.value = U.uAur.value * calm; reflMat.uniforms.uRough.value = 0.03 + 0.12 * (1 - calm);
    refl.visible = !under && reflMat.uniforms.uAur.value > 0.01;
    if (refl.visible) { refl.position.set(camera.position.x, 0.32, camera.position.z); reflMat.uniforms.uCam.value.copy(camera.position); }
    // light: aurora tints the night green; the eclipse darkens the moonlight
    if (U.uAur.value > 0.01) {
      if (hemi) hemi.color.lerp(AUR_GREEN, 0.18 * U.uAur.value);
      const L = ocean?.look; if (L?.skyCol) { L.skyCol.value.lerp(AUR_GREEN, 0.4 * U.uAur.value * calm); L.skyK.value = Math.max(L.skyK.value, 0.3 * U.uAur.value * calm); }
    }
    if (skyNow.cover > 0.01) {
      const c = skyNow.cover * moon;
      if (sun && (hn % 24 >= 20.3 || hn % 24 < 5.35)) { sun.intensity *= 1 - 0.8 * c; sun.color.lerp(tmpCol.set('#c86a40'), 0.5 * c); }
      if (hemi) hemi.intensity *= 1 - 0.3 * c;
      const L = ocean?.look; if (L?.glint) L.glint.value.lerp(tmpCol.set('#d07040'), 0.7 * c);
    }
    // toasts, once per night
    if (N && !under) {
      if (N.aurora && aur > 0.3 && aurToast !== nd && clear > 0.3) { aurToast = nd; toast('Lights in the northern sky: an aurora', open > 0.7 ? 'Curtains of green and violet. Look how the calm water holds them.' : 'It shows best from open water, away from the islands.'); emit('sky', { kind: 'aurora', day: nd }); }
      if (N.meteors && met > 0.2 && metToast !== nd && clear > 0.3) { metToast = nd; toast(N.peak ? 'A meteor shower tonight' : 'Shooting stars tonight', 'They fall from high in the north-east. More after midnight.'); emit('sky', { kind: 'meteors', day: nd }); }
      if (N.eclipse && hn > ECL.p0 && hn < ECL.p0 + 0.6 && eclToast !== nd) { eclToast = nd; toast('The full moon is going dark', 'A total lunar eclipse. In an hour the moon will glow copper red.'); emit('sky', { kind: 'eclipse', day: nd }); }
      if (N.eclipse && skyNow.cover > 0.98 && eclTot !== nd) { eclTot = nd; toast('Totality: the moon glows copper red', 'The sea goes dark. Even the fish seem to wait.'); }
    }
  }

  const rnd = (() => { let s = 1234567; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
  function emitSpray(x, y, z, n, up, spread, col, size, life = 1) {
    const P = spray;
    for (let i = 0; i < n; i++) {
      const j = P.next; P.next = (P.next + 1) % P.n;
      const a = rnd() * TAU, r = rnd() * spread;
      P.pos[j * 3] = x + Math.sin(a) * r; P.pos[j * 3 + 1] = y; P.pos[j * 3 + 2] = z + Math.cos(a) * r;
      P.vel[j * 3] = Math.sin(a) * (0.5 + rnd()) * up * 0.4; P.vel[j * 3 + 1] = up * (0.6 + rnd() * 0.6); P.vel[j * 3 + 2] = Math.cos(a) * (0.5 + rnd()) * up * 0.4;
      P.life[j] = life * (0.6 + rnd() * 0.5); P.a[j] = 1; P.s[j] = size * (0.6 + rnd() * 0.8);
      P.c[j * 3] = col.r; P.c[j * 3 + 1] = col.g; P.c[j * 3 + 2] = col.b;
    }
  }
  const WHITE = new THREE.Color('#f4fbff'), SILVER = new THREE.Color('#cfe3ee'), SQUIDC = new THREE.Color('#bfffe6'), JELLYC = new THREE.Color('#ff9ad8'), SPAWNC = new THREE.Color('#fff4d8');
  let boilT = 0, birdCentre = null;
  const bc = { x: 0, z: 0 };
  function updateFishFx(dt, t, G, under) {
    const h = ((G % 24) + 24) % 24, light = sky ? 1 - 0.78 * sky.night : 1;
    // which event is drawn (the nearest live one within its drawing range)
    let boilE = null, bd = 1e9, glowE = null, gd = 1e9, logE = null;
    for (const e of actives) {
      const K = KINDS[e.kind], c = centreOf(e, G), d = Math.hypot(c.x - fx, c.z - fz);
      if ((K.birds || K.boils) && d < 1400 && d < bd) { boilE = e; bd = d; }
      if (K.glow && d < e.r + 200 && d < gd) { glowE = e; gd = d; }
      if (K.log && d < 1500) logE = e;
    }
    // birds working: circling and plunging over the boil (they do not work at night)
    const birdsOn = !!boilE && KINDS[boilE.kind].birds && h > 5.5 && h < 20 && !under;
    birds.visible = birdsOn;
    if (birdsOn) {
      const c = centreOf(boilE, G); bc.x = c.x + Math.sin(t * 0.013) * 30; bc.z = c.z + Math.cos(t * 0.011) * 30; birdCentre = bc;
      birdMat.uniforms.uT.value = t; birdMat.uniforms.uLight.value = light;
      if (scene.fog) { birdMat.uniforms.uFogCol.value.copy(scene.fog.color); birdMat.uniforms.uFogNear.value = scene.fog.near; birdMat.uniforms.uFogFar.value = scene.fog.far; }
      const dCam = Math.hypot(bc.x - camera.position.x, bc.z - camera.position.z), show = 1 + sstep(150, 900, dCam) * 2.2;   // readable from far off
      for (let i = 0; i < BIRDS; i++) {
        const ph = hash(i, 3) * TAU, R = 12 + hash(i, 4) * 38, w = (0.18 + hash(i, 5) * 0.2) * (i % 2 ? 1 : -1);
        const a = ph + t * w, cyc = (t * 0.09 + hash(i, 6) * 7) % 7;
        let y = 9 + hash(i, 7) * 14, pitch = 0;
        if (cyc < 0.9) { const k = cyc / 0.9; y = y * (1 - Math.sin(k * Math.PI) * 0.97); pitch = k < 0.5 ? 1.1 : -0.8; }   // a plunge-dive into the boil
        _p.set(bc.x + Math.sin(a) * R, y, bc.z + Math.cos(a) * R);
        const yaw = a + (w > 0 ? Math.PI / 2 : -Math.PI / 2);
        _e.set(pitch, yaw, -Math.sign(w) * 0.35, 'YXZ'); _q.setFromEuler(_e); _s.setScalar(show);
        _m4.compose(_p, _q, _s); birds.setMatrixAt(i, _m4);
      }
      birds.instanceMatrix.needsUpdate = true;
    } else birdCentre = null;
    // surface boils: tuna busting, bait flicking, tarpon rolling
    if (boilE && KINDS[boilE.kind].boils && bd < 900 && !under && ocean) {
      const K = KINDS[boilE.kind], c = centreOf(boilE, G);
      const kk = K.lowLight ? Math.max(0.15, 1 - Math.abs(h - 6.2) / 2.2, 1 - Math.abs(h - 19.2) / 2.2) : 1;
      boilT -= dt * kk;
      if (boilT <= 0) {
        const a = rnd() * TAU, r = rnd() * (K.boils === 'tarpon' ? 300 : 40);
        const x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r, y = ocean.heightAt(x, z, t);
        if (K.boils === 'tuna') { emitSpray(x, y, z, 14, 4.2, 1.6, WHITE, 0.5); boilT = 0.25 + rnd() * 0.6; }
        else if (K.boils === 'bait') { emitSpray(x, y, z, 22, 1.6, 4, SILVER, 0.22, 0.6); boilT = 0.15 + rnd() * 0.3; }
        else { emitSpray(x, y, z, 18, 3.2, 1.2, WHITE, 0.55, 1.2); boilT = 1.2 + rnd() * 2.5; }
      }
    }
    // squid at the lantern, jellies in the bloom, spawn clouds at the aggregation
    const G2 = glow;
    let gOn = false;
    if (glowE) {
      const K = KINDS[glowE.kind];
      let ax = fx, az = fz, depth = [1, 6], ring = [3, 28], col = JELLYC, k = 1, n = 110;
      if (K.glow === 'squid') {
        k = squidLight; col = SQUIDC; n = 70; depth = [0.8, 5]; ring = [1.5, 9];
        if (boat) { ax = boat.position.x - Math.sin(boat.heading) * 2.5; az = boat.position.z - Math.cos(boat.heading) * 2.5; }
      } else if (K.glow === 'spawn') {
        const c = centreOf(glowE, G); ax = c.x; az = c.z; col = SPAWNC; depth = [3, 14]; ring = [0, 26]; n = 130;
        k = (Math.hypot(ax - fx, az - fz) < 120 ? 1 : 0) * sstep(18, 21, h < 12 ? h + 24 : h) * (h > 4 && h < 12 ? 0 : 1);
      } else k = 0.8 * (sky ? 0.4 + 0.6 * sky.night : 1);
      if (k > 0.01) {
        gOn = true;
        for (let i = 0; i < n; i++) {
          const r1 = hash(i, 11), r2 = hash(i, 12), r3 = hash(i, 13);
          let x, z, y;
          if (K.glow === 'jelly') {   // jellies drift on a slow current through a grid around the focus (wrapped, so they stay put in the world)
            const cell = 60, gx = Math.floor(fx / cell), gz = Math.floor(fz / cell);
            const ox = (r1 * cell * 3 + t * 0.15) % (cell * 3), oz = (r2 * cell * 3 + t * 0.05) % (cell * 3);
            x = (gx - 1) * cell + ox; z = (gz - 1) * cell + oz; y = -(depth[0] + r3 * (depth[1] - depth[0])) + 0.3 * Math.sin(t * 0.6 + i);
          } else {
            const a = r1 * TAU + t * (K.glow === 'squid' ? 0.25 + 0.2 * r3 : 0.02), rr = ring[0] + r2 * (ring[1] - ring[0]);
            x = ax + Math.sin(a) * rr; z = az + Math.cos(a) * rr;
            y = K.glow === 'spawn' ? -depth[1] + ((r3 * 40 + t * 0.4) % (depth[1] - depth[0])) : -(depth[0] + r3 * (depth[1] - depth[0])) + 0.4 * Math.sin(t * 1.3 + i);
          }
          G2.pos[i * 3] = x; G2.pos[i * 3 + 1] = y; G2.pos[i * 3 + 2] = z;
          const flick = K.glow === 'squid' ? (Math.sin(t * (2 + r3 * 5) + i) > 0.2 ? 1 : 0.15) : K.glow === 'jelly' ? 0.6 + 0.4 * Math.sin(t * 1.7 + i) : 0.7;
          G2.a[i] = k * flick; G2.s[i] = K.glow === 'jelly' ? 0.5 : K.glow === 'spawn' ? 0.16 : 0.32;
          G2.c[i * 3] = col.r; G2.c[i * 3 + 1] = col.g; G2.c[i * 3 + 2] = col.b;
        }
        for (let i = n; i < G2.n; i++) G2.a[i] = 0;
        G2.dirty();
      }
    }
    G2.mesh.visible = gOn;
    G2.mesh.material.uniforms.uPx.value = window.innerHeight * 0.75 / Math.tan(camera.fov * Math.PI / 360);
    // spray particles
    let alive = false;
    const P = spray;
    for (let i = 0; i < P.n; i++) {
      if (P.life[i] <= 0) { P.a[i] = 0; continue; }
      P.life[i] -= dt; P.vel[i * 3 + 1] -= 9.8 * dt;
      P.pos[i * 3] += P.vel[i * 3] * dt; P.pos[i * 3 + 1] += P.vel[i * 3 + 1] * dt; P.pos[i * 3 + 2] += P.vel[i * 3 + 2] * dt;
      P.a[i] = clamp(P.life[i] * 2, 0, 1) * light; alive = true;
    }
    P.mesh.visible = alive && !under;
    if (alive) { P.dirty(); P.mesh.material.uniforms.uPx.value = G2.mesh.material.uniforms.uPx.value; }
    // the drifting log
    if (logE) {
      const c = centreOf(logE, G);
      logMesh.visible = true; logMesh.position.set(c.x, 0, c.z); floatOn(logMesh, ocean, t, c.x, c.z, logE.dir + 0.2 * Math.sin(t * 0.03), LOG_FLOAT);
    } else logMesh.visible = false;
  }
  function tintWater(G) {
    let k = 0;
    for (const e of actives) if (KINDS[e.kind].tint) { const d = Math.hypot(e.x - fx, e.z - fz); k = Math.max(k, 1 - sstep(e.r * 0.5, e.r * 1.1, d)); }
    if (k < 0.01) return;
    k *= 0.55;
    const ou = ocean?.uniforms;
    if (ou?.uShallow) { ou.uShallow.value.lerp(RUST.s, k); ou.uMid.value.lerp(RUST.m, k); ou.uDeep.value.lerp(RUST.d, k * 0.7); }
    SHARED.waterShallow.value.lerp(RUST.uw, k * 0.6); SHARED.waterDeep.value.lerp(RUST.d, k * 0.4);
  }

  // ---- announcements: lead-up signs, starts, ends, dawn dock talk
  function announce(G) {
    for (const e of leads) {
      if (seenLead.has(e.id)) continue;
      const K = KINDS[e.kind];
      if (heardEv.has(e.id) || near(e, Math.min(K.notice, 3000)) || e.kind === 'contest' || e.kind === 'spawning' && near(e, 2500)) {
        if (e.kind === 'contest' && G < e.start - 26) continue;   // the contest is announced the day before
        seenLead.add(e.id); toast(K.lead1(e.place), e.kind === 'contest' ? `It runs from 06:00 to sundown on ${whenText(e.start).replace(/, \d\d:\d\d$/, '')}.` : '');
        emit('lead', e);
      }
    }
    for (const e of actives) {
      if (seenStart.has(e.id)) continue;
      const K = KINDS[e.kind];
      if (known(e) || near(e, K.notice)) {
        seenStart.add(e.id); heardEv.add(e.id); toast(K.start(e.place), K.sub); emit('start', e);
        const S = SPOT_BY[e.spot]; if (S && e.kind !== 'contest' && !isFound(S) && !isHeard(S)) { found()[heardKey(S.id)] = dayNow(); }
      }
    }
    // ends (the contest result at sundown)
    for (const e of _evs) {
      if (G < e.end || seenEnd.has(e.id) || G > e.end + 6) continue;
      seenEnd.add(e.id);
      if (e.kind === 'contest') contestResult(e);
      else if (seenStart.has(e.id)) emit('end', e);
    }
    // dawn talk at the dock: on a home or Gullhaven quay at 06:00 you hear the day's rumour
    const h = Math.floor(((G % 24) + 24) % 24);
    if (h !== lastHour) {
      if (h === 6 && lastHour >= 0) {   // (also after a night's sleep, which jumps the clock to 06:00)
        const atQuay = Math.hypot(fx, fz) < 700 || Math.hypot(fx - GULLHAVEN.x, fz - GULLHAVEN.z) < 1200;
        if (atQuay) { const r = rumours(1)[0]; if (r && r.kind !== 'spot') { hear(r); toast('Talk on the dock this morning', r.text); } }
      }
      lastHour = h;
    }
  }
  function contestResult(e) {
    const key = 'contest:' + e.day; if (found()[key]) return;
    const mine = contest.id === e.id ? contest.best : null, rival = e.rival;
    if (mine && mine.kg > rival.kg) {
      const prize = e.prize + Math.round(mine.kg * 8);
      found()[key] = 'won'; state.addMoney?.(prize);
      toast(`You won the Gullhaven contest: ${mine.kg} kg ${String(mine.name).toLowerCase()}`, `${prize} coins and a round of cheers on the quay. ${rival.name} came second with ${rival.kg} kg.`);
      emit('contest', { event: e, won: true, prize, kg: mine.kg });
    } else {
      found()[key] = mine ? 'lost' : 'missed';
      if (mine) toast('The Gullhaven contest is over', `${rival.name} won with ${rival.fishName} of ${rival.kg} kg. Your best was ${mine.kg} kg.`);
      else if (seenLead.has(e.id) || seenStart.has(e.id)) toast('The Gullhaven contest is over', `${rival.name} won with ${rival.fishName} of ${rival.kg} kg.`);
      emit('contest', { event: e, won: false, kg: mine?.kg ?? 0 });
    }
    state.emit?.('change');
  }

  function updateSpots(dt, G) {
    if ((spotT -= dt) > 0) return; spotT = 0.5;
    let inS = null;
    for (const S of SPOTS) if (Math.hypot(S.x - fx, S.z - fz) < S.r + 30) { inS = S; break; }
    if (inS && inS !== spotIn) {
      if (!discover(inS)) {
        const q = spotQuality(inS, G, tideNow(G)), last = visit.get(inS.id) ?? -99;
        if (G - last > 3) {
          visit.set(inS.id, G);
          const t = tideNow(G), ts = tideState(t);
          toast(`${inS.name}: ${qualityWord(q) === 'on' ? 'the fish are on' : qualityWord(q) === 'fair' ? 'fair fishing' : 'slow just now'}`, `${ts === 'high' ? 'High tide' : ts === 'low' ? 'Low tide' : `The tide is ${ts}`}. ${bestText(inS)}`);
        }
      }
    }
    spotIn = inS;
  }

  let chainT = 0, listT = 0;
  Object.assign(api, {
    on(fn) { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
    /** Called every frame after sky.update (it adjusts the night light and the water colour). focus: {x, z} of the player or boat. */
    update(dt, focus) {
      if (!Number.isFinite(dt) || dt < 0) dt = 0;
      simT += dt;
      if (focus) { fx = focus.x; fz = focus.z; }
      const G = Gnow(); gNow = G;
      if ((listT -= dt) <= 0) { listT = 0.25; refreshLists(G); syncMap(actives); }
      if ((chainT -= dt) <= 0) { chainT = 1; chain(); }
      const under = camera.position.y < TIDE.y - 0.05 || SHARED.diveMix.value > 0.5;
      // the squid come to light: the boat's lantern at night, with someone near the boat
      const lamp = sky ? sky.lamp : 0, nearB = boat && player ? Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z) < 40 || player.mode === 'helm' || player.mode === 'crew' : true;
      squidLight = clamp((lamp - 0.3) / 0.5, 0, 1) * (nearB ? 1 : 0.2);
      updateSky(dt, G, under);
      updateFishFx(dt, SHARED.time.value || simT, G, under);
      tintWater(G);
      if (!state.paused && !(guided() && noteHeld('event'))) { announce(G); updateSpots(dt, G); }   // the guided first hour holds the announcements (hour-flag.js)
      if (!guided()) stepToast(dt);   // (queued toasts wait and show after the hour)
    },
    /** Co-op host: compact snapshot for presence w.ev (well under 120 bytes as JSON). */
    snapshot() {
      snap.d = state.g.day;
      snap.f = forcedFish ? [KIND_LIST.indexOf(forcedFish.kind), Math.round(forcedFish.x), Math.round(forcedFish.z), Math.round(forcedFish.start * 10)] : 0;
      snap.s = forcedSky ? [forcedSky.day, forcedSky.code] : 0;
      return snap;
    },
    /** Co-op guest: follow the host's day (and any forced event). Bad data is ignored. */
    apply(s) {
      if (!s || typeof s !== 'object') return;
      if (Number.isInteger(s.d) && s.d > 0 && s.d < 1e6) guestDay = s.d;
      const f = s.f;
      if (Array.isArray(f) && f.length === 4 && f.every(Number.isFinite) && KIND_LIST[f[0]]) {
        const id = `${KIND_LIST[f[0]]}-forced-${f[3]}`;
        if (!forcedFish || forcedFish.id !== id) forcedFish = forcedRecord(KIND_LIST[f[0]], clamp(f[1], -9000, 9000), clamp(f[2], -9000, 9000), f[3] / 10);
        hostForced = true;
      } else if (hostForced) { forcedFish = null; hostForced = false; }
      const k = s.s;
      if (Array.isArray(k) && k.length === 2 && k.every(Number.isInteger)) { if (!forcedSky || forcedSky.day !== k[0] || forcedSky.code !== k[1]) forcedSky = skyForce(k[1], k[0]); }
      else if (k === 0 && forcedSky) forcedSky = null;
    },
    /** Leave co-op: back to your own day. */
    leaveCoop() { guestDay = null; if (hostForced) forcedFish = null; hostForced = false; },
    /** Live events right now (fishing and sky), for missions and the town. */
    active() {
      const out = actives.map(pub);
      const { N, hn } = nightFor(gNow);
      if (N) for (const k of ['aurora', 'meteors', 'eclipse']) if (N[k]) {
        const s = k === 'aurora' ? N.auroraStart : k === 'meteors' ? 21 : ECL.p0, e = k === 'aurora' ? N.auroraEnd : k === 'meteors' ? 29.4 : ECL.p1;
        if (hn >= s && hn < e) out.push({ id: `${k}-${N.day}`, kind: k, name: SKY_NAME[k], sky: true, start: (N.day - 1) * 24 + s, end: (N.day - 1) * 24 + e, x: null, z: null, r: null, known: true });
      }
      return out;
    },
    /** Events starting within the next `days` game days (fishing and sky), soonest first. */
    upcoming(days = 3) {
      const G = gNow, out = [];
      fishEventsBetween(G, G + days * 24, false, _up);
      for (const e of _up) if (e.start > G) out.push(pub(e));
      for (let d = dayOf(G) - 1; d <= dayOf(G) + days; d++) {
        const N = skyNight(d); if (!N) continue;
        for (const k of ['aurora', 'meteors', 'eclipse']) if (N[k]) {
          const s = (d - 1) * 24 + (k === 'aurora' ? N.auroraStart : k === 'meteors' ? 21 : ECL.p0);
          if (s > G && s < G + days * 24) out.push({ id: `${k}-${d}`, kind: k, name: SKY_NAME[k], sky: true, start: s, end: s + 6, x: null, z: null, r: null, known: true, when: whenText(s) });
        }
      }
      return out.sort((a, b) => a.start - b.start);
    },
    /** Is (x, z) inside a live event (of this kind)? Returns the event or null. */
    inEvent(x, z, kind = null) {
      for (const e of actives) { if (kind && e.kind !== kind) continue; const c = centreOf(e, gNow); if (Math.hypot(x - c.x, z - c.z) < e.r) return pub(e); }
      return null;
    },
    rumours, hear,
    spots() { const G = gNow, t = tideNow(G); return SPOTS.map((S) => ({ id: S.id, name: S.name, kind: S.kind, x: S.x, z: S.z, r: S.r, desc: S.desc, best: bestText(S), found: isFound(S), heard: isHeard(S), quality: +spotQuality(S, G, t).toFixed(2) })); },
    spotAt(x, z) { for (const S of SPOTS) if (Math.hypot(S.x - x, S.z - z) < S.r) return S; return null; },
    contest() { const e = actives.find((a) => a.kind === 'contest') ?? null; return { live: !!e, event: e ? pub(e) : null, best: contest.id === e?.id ? contest.best : null, rival: e ? { ...e.rival, now: rivalAt(e, gNow) } : null }; },
    tide() { const t = tideNow(gNow); return { level: +t.level.toFixed(3), rising: t.rising, state: tideState(t) }; },
    /** Tests and debugging: start a fishing event of `kind` now ({ x, z, spot } optional). force(null) ends it. Synced to guests. */
    force(kind, o = {}) {
      if (!kind) { forcedFish = null; listT = 0; return null; }
      const S = SPOT_BY[o.spot] ?? spotsFor(kind)[0] ?? SPOTS[0];
      forcedFish = forcedRecord(kind, o.x ?? S.x, o.z ?? S.z, Gnow() - 0.01, S);
      heardEv.add(forcedFish.id); listT = 0;
      return pub(forcedFish);
    },
    /** Tests: make tonight an aurora, meteors or eclipse night ('aurora' | 'meteors' | 'eclipse' | null). Synced to guests. */
    forceSky(kind) {
      if (!kind) { forcedSky = null; return; }
      const G = Gnow(), h = ((G % 24) + 24) % 24, nd = h < 12 ? dayOf(G) - 1 : dayOf(G);
      forcedSky = skyForce(SKY_CODE[kind] ?? 0, nd);
    },
    status() {
      return { day: dayNow(), hour: +state.hour().toFixed(2), G: +gNow.toFixed(2), guestDay, tide: api.tide(), active: actives.map((e) => e.id), leads: leads.map((e) => e.id),
        sky: { aurora: +skyNow.aurora.toFixed(3), meteors: +skyNow.meteors.toFixed(3), moon: +skyNow.moon.toFixed(3), eclipse: skyNow.ecl, cover: +skyNow.cover.toFixed(3), fire: +skyNow.fireAt.toFixed(2),
          dome: dome.visible, refl: refl.visible },
        draws: [dome, refl, birds, spray.mesh, glow.mesh, logMesh].filter((m) => m && m.visible).length, squidLight: +squidLight.toFixed(2), wish: gNow < wishUntil,
        found: SPOTS.filter(isFound).map((s) => s.id), heard: SPOTS.filter(isHeard).map((s) => s.id), contest: api.contest(), queue: queue.map((q) => q.title) };
    },
    dispose() {
      for (const m of [dome, refl, birds, spray.mesh, glow.mesh, logMesh]) if (m) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); }
      group.removeFromParent(); skyGroup.removeFromParent(); toastEl.remove(); style.remove();
      if (sky && sky.update && sky.update.__twEventsSky === wrappedSky) sky.update = sky.update.__twBase;
      if (biteHooks) { if (biteHooks.weight === myWeight) biteHooks.weight = myWeight.inner ?? null; if (biteHooks.speed === mySpeed) biteHooks.speed = mySpeed.inner ?? null; }
      if (SPAWN_HOOKS.mul === mySpawn) SPAWN_HOOKS.mul = mySpawn.inner ?? null;
      if (ballHooks && ballHooks.p === myBall) ballHooks.p = myBall.inner ?? null;
    },
    get toasts() { return queue; },
    /** Compile the sky dome, reflection, birds and particles once at start (no hitch the first aurora night). */
    prewarm(renderer) {
      const was = [dome, refl, birds, spray.mesh, glow.mesh, logMesh].map((m) => m.visible);
      for (const m of [dome, refl, birds, spray.mesh, glow.mesh, logMesh]) m.visible = true;
      try { renderer.compile(scene, camera); } catch (e) { /* compile is best effort */ }
      [dome, refl, birds, spray.mesh, glow.mesh, logMesh].forEach((m, i) => { m.visible = was[i]; });
    },
    /** The sky split (task 3.2): away from home, the sky part alone (the aurora, meteors, the moon and their toasts); at home it
     *  does nothing (update runs the whole). Called right after sky.update by the wrapper below. */
    stepSky(dt, focus) {
      if (atHome()) return;
      if (!Number.isFinite(dt) || dt < 0) dt = 0;
      if (focus) { fx = focus.x; fz = focus.z; }
      updateSky(dt, Gnow(), camera.position.y < TIDE.y - 0.05 || SHARED.diveMix.value > 0.5, true);
      if (!guided()) stepToast(dt);
    },
    debug: { skyNow, get actives() { return actives; }, get leads() { return leads; } },
  });
  // The sky split (task 3.2): index.html steps events.update only at home, right after sky.update. Away, the sky part is stepped at
  // the same place in the frame: this wraps the sky's own update once (at home the wrapper only calls through).
  let wrappedSky = null;
  if (sky && typeof sky.update === 'function' && !sky.update.__twEventsSky) {
    const base = sky.update;
    wrappedSky = function (dt, focus, ...rest) { const r = base.call(this, dt, focus, ...rest); if (!atHome()) api.stepSky(dt, focus); return r; };
    wrappedSky.__twEventsSky = wrappedSky; wrappedSky.__twBase = base; sky.update = wrappedSky;
  }
  const _up = [];
  const snap = { d: 1, f: 0, s: 0 };
  const SKY_NAME = { aurora: 'Aurora', meteors: 'Meteor shower', eclipse: 'Lunar eclipse' };
  const SKY_CODE = { aurora: 1, meteors: 2, eclipse: 3 };
  function skyForce(code, day) {
    const set = code === 1 ? { aurora: true } : code === 2 ? { meteors: true, peak: true, fireballs: [24 + 0.05, 24 + 1.5] } : code === 3 ? { eclipse: true, full: true } : {};
    return { day, code, set };
  }
  function forcedRecord(kind, x, z, start, S = null) {
    const K = KINDS[kind];
    const e = { id: `${kind}-forced-${Math.round(start * 10)}`, kind, name: K.name, day: dayOf(start), start, end: start + K.dur, lead: start - K.lead,
      spot: S?.id ?? null, place: S?.name ?? 'here', x, z, r: K.r, seed: 7, sky: false, forced: true };
    if (kind === 'mahilog') { e.dir = 0.8; e.drift = 0.15; }
    if (kind === 'spawning') e.species = 'grouper';
    if (kind === 'contest') { e.rival = { name: RIVALS[0], fish: 'amberjack', fishName: 'an amberjack', kg: 21.5 }; e.prize = 500; e.x = GULLHAVEN.x; e.z = GULLHAVEN.z; e.place = 'Gullhaven';
      e.end = (e.day - 1) * 24 + 20; if (e.end <= start + 0.5) e.end += 24; }   // sundown
    return e;
  }
  function pub(e) { return { id: e.id, kind: e.kind, name: e.name, sky: false, start: e.start, end: e.end, lead: e.lead, x: Math.round(centreOf(e, gNow).x), z: Math.round(centreOf(e, gNow).z), r: e.r,
    spot: e.spot, place: e.place, known: known(e), when: whenText(e.start), species: e.kind === 'spawning' ? e.species : Object.keys(KINDS[e.kind].boost) }; }
  return api;
}

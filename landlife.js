// Tidewright land life (Phase 8, agent critters): land animals for photos only. The sixteen animals of
// docs/drafts/phase8-land.md section 1: iguana, anole, ground lizard, gecko, Antiguan racer, blue land crab, land hermit crab,
// tortoise, fruit bat, agouti, whistling frog, mountain chicken frog, Julia and monarch butterflies, carpenter bee, stick insect.
//   const landlife = createLandlife({ scene, world, camera, state, player, weather, journal, wildlife })
//   landlife.update(dt, t)         once per frame (after wildlife.update is fine)
//   landlife.animals               the live animals { A, x, y, z, vis, ... } (tests and the lead read these)
//   landlife.stats                 { islands, live, drawn, drawCalls, tris, spawnMs }
//   landlife.noticed(id)           the day you first looked at one for a moment, or 0
//   landlife.dispose()
// Nothing here can be caught, hurt or fed. The only way to "get" one is the camera (wildlife.js): this module hands the camera
// its animals through wildlife.js's PHOTO_HOOKS.extra (a callback that receives the camera's own `consider`), and its names
// through PHOTO_HOOKS.name. Photo keys are 'land:<id>'; the best picture of each is kept in wildlife's album as for any animal.
//
// How it works. An island that has loaded (world.islands[i].loaded) and is within `LAND.spawnNear` of the player gets its animals,
// one species per frame, at seeded places (the same every visit; the two rare ones turn up on some days only). Places come from the
// island's own ground (world.groundAt): scrub, forest, damp ground above the tide line, beach scrub, gardens and posts near the
// island's landmarks. Beyond `LAND.dropFar` they are dropped. Each species is one InstancedMesh (plus one for wings) holding only
// the animals within `LAND.show` of the camera, so a typical view is a handful of draw calls and a few hundred triangles.
// Worked land (farmland.js): on an island with a plan the walls, buildings, trees and crop rows are solid to these animals, and some take to
// the new places (FARM_USE: sheds, wells, garden plots, footpaths). farmOf() is that knowledge, shared with island-life.js. An island
// without a plan is as it always was.
// Animals keep to their hours (night animals are out at dusk and after dark; the damp-ground ones come out by day in the rain too)
// and they react to you: lizards run, the crab and the frog go down their holes, the hermit crab pulls into its shell, the iguana
// flattens and turns an eye. No per-frame allocation: every animal's state is made once at spawn.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
// Upload only the used part of an instance buffer, and only when it changed (instup.js, perf review 2 P2-05): every item below
// the count is rewritten before each upload call, which upChanged needs.
import { upChanged } from './instup.js';
import { LANDS, CROPS, BUILD, inLand, inPoly } from './farmland.js';   // the islands' worked land (plans only; nothing here changes them)

// =============================================================================================
// Every number in one table (the economy agent tunes these). Payment is wildlife.js's own (WILD.pay by rarity and stars).
// =============================================================================================
export const LAND = {
  spawnNear: 330,      // m from the island's shore: animals are made
  dropFar: 800,        // m from the island's shore: animals are dropped
  show: 130,           // m from the camera: drawn and photographable
  perIsland: 60,       // most animals one island holds
  tries: 70,           // ground samples per animal when looking for a place
  rareChance: 0.55,    // chance on a given day that a rare animal is out at all (seeded by island and day)
  noticeRange: 14, noticeTime: 1.6,   // m and s of looking at one before it counts as seen
  fade: 1.6,           // s to appear or leave when its hours change
  hideBack: 4.5,       // s a hidden crab, frog or hermit waits after you have gone before it comes out
  wetHours: 0.9,       // game hours after rain that the damp-ground animals stay out by day (see rainWait)
  shotLen: 0.5,        // the shortest "length" the camera scores an animal by (so the small ones can be framed from a few metres)
};

// atlas island ids: home Driftwood Key, atoll Palm Ring, volcano Emberpeak, mangrove Tangle Isles, cliffs Gullhaven,
// cays Lantern Cays, whalebone Whalebone, kelprock Stillwater Rock.
// hab: where it lives (see SITES). act: [from, to] game hours it is out (wraps past midnight). wet: also out by day in rain.
// len: body length m (the model is built 1 long and scaled to this). mode: how it moves. n: [min, max] per island.
// flee: 'run' away, 'freeze' (turns an eye, flattens), 'hide' (down the hole or into the shell), 'none' (flying ones).
// The text fields are the draft's table, kept word for word where they are plain sentences.
export const ANIMALS = [
  { id: 'iguana', name: 'Lesser Antillean iguana', islands: ['volcano', 'whalebone'], hab: 'scrub', act: [7, 17], len: 0.5, n: [2, 3], mode: 'wander', speed: 0.25, idle: [6, 14], move: [1, 3], shy: 5, flee: 'freeze', rarity: 'uncommon',
    seen: 'Flattens along a branch and turns one eye to the path.', fact: 'Eats mainly leaves, flowers and fruit.', handling: 'Leave it. A cornered iguana bites or tail-strikes.', pal: ['#6d7d5a', '#8a9a6a', '#4f5b42'] },
  { id: 'anole', name: 'Dominican anole', islands: ['volcano'], hab: 'forest', act: [6.5, 17.5], len: 0.16, n: [3, 5], mode: 'wander', speed: 0.2, idle: [3, 8], move: [0.4, 1], shy: 2.5, flee: 'run', rarity: 'common',
    seen: 'Stops on a trunk and fans the skin under its throat.', fact: 'Colour and pattern vary between habitats.', handling: 'Leave it. Watch through the lens.', pal: ['#7a8a3a', '#a8b050', '#d86a2a'] },
  { id: 'groundlizard', name: 'Red-headed ground lizard', islands: ['whalebone', 'cliffs'], hab: 'scrub', act: [8.5, 17], len: 0.17, n: [3, 5], mode: 'wander', speed: 0.9, idle: [1, 4], move: [0.5, 1.2], shy: 3.2, flee: 'run', rarity: 'common',
    seen: 'Noses through dry leaves, then runs across with its tail held clear.', fact: 'Native to the St Kitts and Nevis group.', handling: 'Leave it. There is no need to lift the litter.', pal: ['#6a5238', '#8a6a48', '#b84a30'] },
  { id: 'gecko', name: 'Turnip-tailed gecko', islands: ['cliffs', 'home'], hab: 'post', act: [19, 5.5], len: 0.2, n: [2, 3], mode: 'wander', speed: 0.5, idle: [2, 6], move: [0.3, 0.8], shy: 2.2, flee: 'run', rarity: 'common', lamp: true,
    seen: 'Waits beside a lamp, then darts at a moth.', fact: 'Hunts insects, even inside houses.', handling: 'Leave it on the wall.', pal: ['#8c7a68', '#a89480', '#5a4a3c'] },
  { id: 'racer', name: 'Antiguan racer', islands: ['atoll'], hab: 'dryscrub', act: [8, 16.5], len: 0.8, n: [1, 1], mode: 'wander', speed: 0.45, idle: [5, 12], move: [1.5, 3], shy: 6, flee: 'run', rarity: 'rare', rare: true, prot: true,
    seen: 'A grey-brown snake slides from under a shrub and pauses in the sun.', fact: 'Nonvenomous; hunts small lizards.', handling: 'Harmless left alone. Give it room.', pal: ['#6a645a', '#8c8272', '#4a443c'],
    research: 'A critically endangered snake, once down to about fifty. Dr Quayle wants no one near the shrub it came from.' },
  { id: 'landcrab', name: 'Blue land crab', islands: ['mangrove', 'home'], hab: 'damp', act: [17, 5.5], wet: true, len: 0.2, n: [2, 4], mode: 'wander', speed: 0.35, idle: [4, 10], move: [0.5, 1.2], shy: 3.6, flee: 'hide', rarity: 'common', mound: true,
    seen: 'Stands by a mound of fresh mud with one claw raised.', fact: 'Its burrow can reach the water table.', handling: 'Keep fingers clear of the claws.', pal: ['#5a7aa8', '#c8c0d8', '#e08a40'] },
  { id: 'hermitcrab', name: 'Caribbean land hermit crab', islands: ['cays', 'atoll'], hab: 'beachscrub', act: [17, 6], len: 0.1, n: [4, 7], mode: 'wander', speed: 0.12, idle: [3, 9], move: [1, 3], shy: 2.2, flee: 'hide', rarity: 'common',
    seen: 'A snail shell crosses the sand, purple claws at the opening.', fact: 'Changes shells as it grows.', handling: 'Leave the shell down. It pinches.', pal: ['#d8c8a8', '#7a4a9a', '#c05a40'] },
  { id: 'tortoise', name: 'Red-footed tortoise', islands: ['home', 'volcano'], hab: 'garden', act: [6, 15.5], len: 0.4, n: [1, 2], mode: 'wander', speed: 0.07, idle: [6, 16], move: [3, 8], shy: 2.4, flee: 'freeze', rarity: 'uncommon',
    seen: 'A dark shell moves through leaves, red scales on the front legs.', fact: 'Some island populations were brought by people.', handling: 'Leave it walking. Tortoises can carry Salmonella.', pal: ['#3a3430', '#5a5048', '#c8503a'] },
  { id: 'bat', name: 'Lesser Antillean fruit bat', islands: ['cliffs', 'volcano'], hab: 'roost', act: [17.8, 5.3], len: 0.3, n: [3, 5], mode: 'orbit', speed: 4.2, shy: 0, flee: 'none', rarity: 'uncommon', wings: true,
    seen: 'Leaves the cliff opening and turns towards the trees.', fact: 'Roosts in caves, eats fruit and flowers.', handling: 'Never handle one.', pal: ['#5a4a3e', '#3a2e28', '#8a7a6a'] },
  { id: 'agouti', name: 'Red-rumped agouti', islands: ['volcano'], hab: 'forest', act: [5.5, 17.5], len: 0.5, n: [1, 2], mode: 'wander', speed: 0.5, idle: [4, 10], move: [1, 3], shy: 7, flee: 'run', rarity: 'uncommon',
    seen: 'Sits up and turns a seed in its front paws.', fact: 'Buries seeds; forgotten ones grow.', handling: 'Give it room. Do not offer food.', pal: ['#6a4a2e', '#b8602e', '#3a2c20'] },
  { id: 'whistler', name: "Johnstone's whistling frog", islands: ['cliffs', 'home'], hab: 'post', act: [18, 5.5], wet: true, len: 0.06, n: [2, 4], mode: 'hop', speed: 0.5, idle: [3, 8], move: [0.4, 0.8], shy: 2.2, flee: 'hide', rarity: 'common',
    seen: 'Calls from under a leaf by the garden wall.', fact: 'Eggs hatch as little frogs, no tadpoles.', handling: 'Photograph from the path.', pal: ['#7a6a48', '#a09068', '#3a3020'] },
  { id: 'mountainchicken', name: 'Mountain chicken frog', islands: ['volcano'], hab: 'ravine', act: [19.5, 4.8], len: 0.2, n: [1, 1], mode: 'hop', speed: 0.18, idle: [8, 18], move: [0.4, 0.8], shy: 5, flee: 'hide', rarity: 'rare', rare: true, prot: true,
    seen: 'A broad brown frog by a root, eyes just above the leaves.', fact: 'Foam nest in a burrow; the female feeds tadpoles unfertilised eggs.', handling: 'Leave it undisturbed. Flash off.', pal: ['#6a4e30', '#8e6c44', '#3a2a18'],
    research: 'A critically endangered frog. Dr Quayle asks for one picture, taken from the path, and no more.' },
  { id: 'julia', name: 'Julia butterfly', islands: ['volcano', 'home'], hab: 'path', act: [7, 17], len: 0.09, n: [2, 3], mode: 'flutter', speed: 1.1, shy: 0, flee: 'none', rarity: 'common', wings: true,
    seen: 'A long-winged orange butterfly settles on a flower.', fact: 'Caterpillars eat passionflower.', handling: 'Leave it on the flower.', pal: ['#e8802a', '#5a3a1e', '#f0c050'] },
  { id: 'monarch', name: 'Monarch butterfly', islands: ['home', 'cliffs'], hab: 'path', act: [7.5, 16.5], len: 0.1, n: [2, 3], mode: 'flutter', speed: 0.9, shy: 0, flee: 'none', rarity: 'uncommon', wings: true,
    seen: 'Black-veined orange wings open and close on a flower head.', fact: 'Caterpillars depend on milkweed.', handling: 'Wait to photograph both wing sides.', pal: ['#e07a1e', '#1e1a18', '#f4f0e8'] },
  { id: 'bee', name: 'Caribbean carpenter bee', islands: ['home', 'volcano'], hab: 'path', act: [7, 17], len: 0.045, n: [2, 3], mode: 'flutter', speed: 1.6, shy: 0, flee: 'none', rarity: 'common', wings: true,
    seen: 'A heavy bee leaves a flower nodding.', fact: 'Females tunnel nests in wood.', handling: 'Leave it. Females can sting.', pal: ['#1e1a2a', '#c8a030', '#8aa0b8'] },
  { id: 'stickinsect', name: 'Giant stick insect', islands: ['volcano'], hab: 'forest', act: [19.5, 4.8], len: 0.18, n: [1, 2], mode: 'wander', speed: 0.02, idle: [10, 25], move: [2, 4], shy: 1.2, flee: 'freeze', rarity: 'uncommon', branch: true,
    seen: 'What looks like a twig takes a slow step.', fact: 'Big green females have short wings and cannot fly.', handling: 'Let it move on its own.', pal: ['#6a8a3a', '#8aa84a', '#5a4a30'] },
];
export const ANIMAL_BY_ID = Object.fromEntries(ANIMALS.map((A) => [A.id, A]));
/** Whether this module puts animal `id` on island `island` (by id). island-life.js leaves out its own animal of the same kind there
 *  (its marine iguanas, hut-wall geckos and hermit crabs), so no island has the same animal twice. */
export const landHas = (id, island) => !!ANIMAL_BY_ID[id] && ANIMAL_BY_ID[id].islands.includes(island);
export const KEY = (id) => 'land:' + id;
export const idOfKey = (k) => (typeof k === 'string' && k.startsWith('land:') ? k.slice(5) : '');

// =============================================================================================
// Pure rules (node-tested: tests/landlife/rules.mjs)
// =============================================================================================
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const wrapA = (a) => a - TAU * Math.round(a / TAU);

/** Is an hour (0..24) inside a window [from, to] that may wrap past midnight? */
export function inHours(h, [from, to]) { return from <= to ? h >= from && h < to : h >= from || h < to; }
/** Is this animal out? hour: game hour; wet: it has rained lately (the damp-ground animals come out by day then). */
export function isOut(A, hour, wet) { return inHours(hour, A.act) || (!!A.wet && !!wet && hour > 6 && hour < 19); }
/** Places an animal may be on: ground height h (m), slope (rise per metre). */
export const SITES = {
  scrub: (h, s) => h > 1.4 && h < 16 && s < 0.45,
  dryscrub: (h, s) => h > 0.9 && h < 8 && s < 0.4,
  forest: (h, s) => h > 3 && h < 70 && s < 0.7,
  ravine: (h, s) => h > 4 && h < 60 && s < 0.9,
  damp: (h, s) => h > 0.35 && h < 1.2 && s < 0.25,
  beachscrub: (h, s) => h > 0.7 && h < 2.2 && s < 0.3,
  garden: (h, s) => h > 1.2 && h < 25 && s < 0.35,
  path: (h, s) => h > 1.2 && h < 40 && s < 0.5,
  post: (h, s) => h > 0.8 && h < 40 && s < 0.5,
  roost: (h, s) => h > 6 && s < 5,
};
/** How many of an animal an island holds on a given day (rare ones are out on some days only). Seeded: the same every visit. */
export function countFor(A, island, day, seed = 0) {
  const r = mulberry(hashStr(A.id + ':' + island) ^ (seed >>> 0) ^ Math.imul(A.rare ? day | 0 : 0, 2654435761));
  if (A.rare && r() > LAND.rareChance) return 0;
  return A.n[0] + Math.floor(r() * (A.n[1] - A.n[0] + 1));
}
/** The name the camera shows for a land photo key. */
export const nameOfKey = (k) => { const A = ANIMAL_BY_ID[idOfKey(k)]; return A ? A.name : ''; };
/** The line for a camera key: what the picture is called, and the habit it was caught in (words for the album). */
export const behaviourFor = (moving, fast, mode) => (mode === 'orbit' || mode === 'flutter' ? (moving ? 'flying' : 'perched') : fast ? 'hunting' : moving ? 'swimming' : 'perched');

// =============================================================================================
// The worked land, as the animals know it (also used by island-life.js)
// =============================================================================================
/** Which animals use the fields' places, how often a place is looked for there first (else the old ground), and which places (farm.spots). */
export const FARM_USE = {
  gecko: [0.6, 'build', 'build', 'well'], whistler: [0.6, 'garden', 'garden', 'well', 'trough'], tortoise: [0.55, 'garden', 'path'], anole: [0.5, 'build', 'garden', 'path'],
  julia: [0.65, 'flutter', 'flutter', 'path'], monarch: [0.65, 'flutter', 'flutter', 'path'], bee: [0.65, 'skep', 'flutter'],
};
const GRID = 8, HEAD = 1.0;   // m: the grid's squares; how far in from its edge a tilled plot is headland, not crop
const GRASS = new Set(['pasture', 'hay', 'fallow']);
/** Flat outlines [x, z, x, z, ...] for the per-frame tests: inside?, and the distance to the nearest side. No allocation. */
function inFlat(P, x, z) { let c = false; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) if ((P[i + 1] > z) !== (P[j + 1] > z) && x < (P[j] - P[i]) * (z - P[i + 1]) / (P[j + 1] - P[i + 1]) + P[i]) c = !c; return c; }
function sideDist(P, x, z) {
  let best = Infinity;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) { const dx = P[i] - P[j], dz = P[i + 1] - P[j + 1], t = clamp(((x - P[j]) * dx + (z - P[j + 1]) * dz) / (dx * dx + dz * dz || 1), 0, 1), ex = x - P[j] - dx * t, ez = z - P[j + 1] - dz * t, d = ex * ex + ez * ez; if (d < best) best = d; }
  return Math.sqrt(best);
}
/** Distance from (x, z) to box k of a flat list [x, z, cos, sin, half w, half d, ...]; 0 inside. */
function boxDist(B, k, x, z) { const dx = x - B[k], dz = z - B[k + 1], a = Math.abs(dx * B[k + 2] - dz * B[k + 3]) - B[k + 4], b = Math.abs(dx * B[k + 3] + dz * B[k + 2]) - B[k + 5]; return a > 0 ? (b > 0 ? Math.sqrt(a * a + b * b) : a) : b > 0 ? b : 0; }
/**
 * An island's worked land for its animals, from its plan and the colliders the island was built with (so a wall is open exactly where it is
 * built open). Everything is put in a grid of GRID m squares once; the tests then read one square: no loop over the plots, no allocation.
 *   hit(x, z, r)    is a body of r m there in a wall, a gate, a building, a tree or among a crop's rows (a plot's outer HEAD m is headland)?
 *   over(x, z)      how much higher a butterfly flies there to clear a wall (m)
 *   built(x, z, r)  is there a building within r m (up to 3.2)?
 *   stay(p, x, z, r) may a grazing animal of r m stand there and still be in its plot p?
 *   plots           [{ id, f, P (outline), tilled, graze, garden, area, trough }]; spots: { build, well, garden, path, flutter, skep, trough } lists of { x, z }
 * A generator: it yields when `pace` says this frame has had enough.
 */
export function* makeFarm(plan, boxes = [], obstacles = [], pace = null) {
  const rest = function* () { if (pace && pace.due()) { yield 'farm'; pace.resume(); } };
  const plots = (plan.fields || []).map((f) => {
    const ground = f.ground || CROPS[f.crop]?.ground || 'pasture', trees = !!CROPS[f.crop]?.r, P = Float64Array.from(f.pts.flat()); let area = 0; for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) area += P[j] * P[i + 1] - P[i] * P[j + 1];
    const tilled = f.crop ? !trees : /soil/.test(ground);
    return { id: f.id, f, P, area: Math.abs(area) / 2, tilled, graze: !tilled && (f.crop === 'hay' || (!f.crop && GRASS.has(ground))), garden: !!f.crop && f.crop !== 'hay' && f.crop !== 'cane', trough: null };
  });
  const W = Float64Array.from(boxes.flatMap((b) => [b.x, b.z, Math.cos(b.rot || 0), Math.sin(b.rot || 0), b.hw, b.hd])), blds = plan.buildings || [];
  const B = Float64Array.from(blds.flatMap((b) => { const [w, d] = b.size || BUILD[b.kind].size; return [b.x, b.z, Math.cos(b.ry || 0), Math.sin(b.ry || 0), w / 2, d / 2]; }));
  const trunks = []; for (let i = 0; i < obstacles.length; i++) { if (inLand(plan, obstacles[i].x, obstacles[i].z, 2)) trunks.push(obstacles[i]); if ((i & 63) === 63) yield* rest(); } const O = Float64Array.from(trunks.flatMap((o) => [o.x, o.z, o.r || 0.5]));
  // the grid: each square lists what can touch it (walls and buildings with the room the widest test needs)
  let X0 = Infinity, Z0 = Infinity, X1 = -Infinity, Z1 = -Infinity; const grow = (x, z, r) => { X0 = Math.min(X0, x - r); X1 = Math.max(X1, x + r); Z0 = Math.min(Z0, z - r); Z1 = Math.max(Z1, z + r); };
  for (let k = 0; k < W.length; k += 6) grow(W[k], W[k + 1], Math.hypot(W[k + 4], W[k + 5]) + 2); for (let k = 0; k < B.length; k += 6) grow(B[k], B[k + 1], 9); for (const p of plots) for (let i = 0; i < p.P.length; i += 2) grow(p.P[i], p.P[i + 1], 1); for (let k = 0; k < O.length; k += 3) grow(O[k], O[k + 1], O[k + 2] + 1);
  const nx = X1 > X0 ? Math.floor((X1 - X0) / GRID) + 1 : 0, nz = nx ? Math.floor((Z1 - Z0) / GRID) + 1 : 0, cells = new Array(nx * nz).fill(null);
  const each = (x0, x1, z0, z1, fn) => { for (let j = Math.max(0, Math.floor((z0 - Z0) / GRID)); j <= Math.min(nz - 1, Math.floor((z1 - Z0) / GRID)); j++) for (let i = Math.max(0, Math.floor((x0 - X0) / GRID)); i <= Math.min(nx - 1, Math.floor((x1 - X0) / GRID)); i++) fn(j * nx + i, X0 + (i + 0.5) * GRID, Z0 + (j + 0.5) * GRID); };
  const HALF = GRID * Math.SQRT1_2, sq = (id) => (cells[id] ||= { w: [], b: [], o: [], t: [] });
  const lay = function* (L, key, pad) { for (let k = 0; k < L.length; k += 6) { if (k % 48 === 0) yield* rest(); const r = Math.hypot(L[k + 4], L[k + 5]) + pad; each(L[k] - r, L[k] + r, L[k + 1] - r, L[k + 1] + r, (id, cx, cz) => { if (boxDist(L, k, cx, cz) < HALF + pad) sq(id)[key].push(k); }); } };
  yield* lay(W, 'w', 1.3); yield* lay(B, 'b', 3.3); for (let k = 0; k < O.length; k += 3) { if (k % 96 === 0) yield* rest(); const r = O[k + 2] + 0.6; each(O[k] - r, O[k] + r, O[k + 1] - r, O[k + 1] + r, (id) => sq(id).o.push(k)); }
  for (const p of plots) if (p.tilled) { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < p.P.length; i += 2) { x0 = Math.min(x0, p.P[i]); x1 = Math.max(x1, p.P[i]); z0 = Math.min(z0, p.P[i + 1]); z1 = Math.max(z1, p.P[i + 1]); } each(x0, x1, z0, z1, (id) => sq(id).t.push(p)); }
  const at = (x, z) => (x >= X0 && x < X1 && z >= Z0 && z < Z1 ? cells[Math.floor((z - Z0) / GRID) * nx + Math.floor((x - X0) / GRID)] : null);
  function hit(x, z, r) {
    const c = at(x, z); if (!c) return false;
    for (let i = 0; i < c.w.length; i++) if (boxDist(W, c.w[i], x, z) < r) return true;
    for (let i = 0; i < c.b.length; i++) if (boxDist(B, c.b[i], x, z) < r) return true;
    for (let i = 0; i < c.o.length; i++) { const k = c.o[i], dx = x - O[k], dz = z - O[k + 1], q = O[k + 2] + r; if (dx * dx + dz * dz < q * q) return true; }
    for (let i = 0; i < c.t.length; i++) { const P = c.t[i].P; if (inFlat(P, x, z) && sideDist(P, x, z) > HEAD) return true; }
    return false;
  }
  function wall(x, z) { const c = at(x, z); let d = 9; if (c) for (let i = 0; i < c.w.length; i++) d = Math.min(d, boxDist(W, c.w[i], x, z)); return d; }
  const farm = {
    plan, plots, blds, hit, wall, at, B, O,
    over(x, z) { const d = wall(x, z); return d < 1.2 ? 1.05 * (1 - d / 1.2) : 0; },
    built(x, z, r) { const c = at(x, z); if (c) for (let i = 0; i < c.b.length; i++) if (boxDist(B, c.b[i], x, z) < r) return true; return false; },
    stay: (p, x, z, r) => inFlat(p.P, x, z) && sideDist(p.P, x, z) > r + 0.35 && !hit(x, z, r),
    spots: { build: [], well: [], garden: [], path: [], flutter: [], skep: [], trough: [] },
  };
  yield* rest();
  // the places, in order round the plan (each clear of everything by a small body's width)
  const S = farm.spots, put = (x, z, ...lists) => { if (!hit(x, z, 0.35)) for (const l of lists) l.push({ x, z }); }, ring = (x, z, r, n, ...lists) => { for (let i = 0; i < n; i++) { const a = (i + 0.3) / n * TAU; put(x + Math.sin(a) * r, z + Math.cos(a) * r, ...lists); } };
  blds.forEach((b, k) => {
    k *= 6; if (b.kind === 'well') return ring(b.x, b.z, 1.75, 6, S.well); if (b.kind === 'dryrack') return;
    const w = B[k + 4], d = B[k + 5], q = 0.75; for (const [lx, lz] of [[-w * 0.6, d + q], [w * 0.75, d + q], [-w * 0.6, -d - q], [w * 0.5, -d - q], [w + q, -d * 0.5], [w + q, d * 0.5], [-w - q, -d * 0.5], [-w - q, d * 0.5]]) put(b.x + lx * B[k + 2] + lz * B[k + 3], b.z - lx * B[k + 3] + lz * B[k + 2], S.build);
  });
  for (const p of plan.props || []) if (p.key === 'trough') { ring(p.x, p.z, 1.5, 6, S.trough); const q = plots.find((o) => o.graze && inPoly(o.f.pts, p.x, p.z)); if (q) q.trough = p; } else if (p.key === 'skep') ring(p.x, p.z, 1.3, 5, S.skep, S.flutter);
  for (const p of plots) {
    yield* rest(); const n = p.f.pts.length, trees = p.garden && !p.tilled;
    for (let e = 0; e < n; e++) {
      const a = p.f.pts[e], b = p.f.pts[(e + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, kind = Array.isArray(p.f.edge) ? p.f.edge[e] : p.f.edge; if (!p.garden && kind !== 'hedge') continue;
      const sd = inFlat(p.P, a[0] + ux * L / 2 + uz * 0.4, a[1] + uz * L / 2 - ux * 0.4) ? 1 : -1;
      for (let s = 1.6; s < L - 1; s += 3.6) for (const o of [0.9, -1.1]) { const x = a[0] + ux * s + uz * sd * o, z = a[1] + uz * s - ux * sd * o; if (p.garden) put(x, z, S.garden, S.flutter); else put(x, z, S.flutter); }
    }
    if (trees) { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of p.f.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } for (let x = x0 + 2; x < x1; x += 4.3) for (let z = z0 + 2; z < z1; z += 4.3) if (farm.stay(p, x, z, 0.6)) put(x, z, S.garden, S.flutter); }
  }
  for (const p of plan.paths || []) for (let i = 0, sd = 1; i + 1 < p.pts.length; i++) { const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1], L = Math.hypot(bx - ax, bz - az) || 1; for (let s = 2; s < L; s += 7, sd = -sd) put(ax + (bx - ax) * s / L + (bz - az) / L * 1.7 * sd, az + (bz - az) * s / L - (bx - ax) / L * 1.7 * sd, S.path); }
  return farm;
}
const farms = new WeakMap();   // world -> Map(island id -> { n, farm })
/** Generator: the farm of island I ({ id, x, z, r }), or null when it has no plan. Made once, and again when the island's colliders have come or gone. */
export function* farmSteps(world, I, pace = null) {
  const plan = LANDS.get(I.id); if (!plan || !(plan.fields?.length || plan.buildings?.length || plan.paths?.length)) return null;
  const R = I.r * 1.5, bs = world.boxesNear ? world.boxesNear(I.x, I.z, R) : [], n = bs.length; let M = farms.get(world); if (!M) farms.set(world, M = new Map());
  const have = M.get(I.id); if (have && have.n === n && have.farm.plan === plan) return have.farm;
  const farm = yield* makeFarm(plan, bs.slice(), world.obstaclesNear ? world.obstaclesNear(I.x, I.z, R).slice() : [], pace); M.set(I.id, { n, farm }); return farm;
}
/** The same, all at once (tests). */
export function farmOf(world, I) { const it = farmSteps(world, I); let r; do r = it.next(); while (!r.done); return r.value; }

// =============================================================================================
// Models: small merged meshes with vertex colours, built 1 m long facing +z, y up
// =============================================================================================
const _sph = new THREE.SphereGeometry(1, 8, 6), _box = new THREE.BoxGeometry(1, 1, 1), _cone = new THREE.ConeGeometry(1, 1, 6);
_cone.rotateX(Math.PI / 2);   // the cone's tip points to +z
const _v = new THREE.Vector3(), _c = new THREE.Color(), _mm = new THREE.Matrix4(), _qq = new THREE.Quaternion(), _ee = new THREE.Euler(), _sc = new THREE.Vector3(), _pp = new THREE.Vector3();
class Model {
  constructor() { this.pos = []; this.col = []; this.idx = []; }
  /** kind 's' ellipsoid, 'b' box, 'c' cone (tip to +z); centre x y z, half sizes sx sy sz (a cone: radius sx, sy, length sz), colour, rotation rx ry rz */
  p(kind, x, y, z, sx, sy, sz, hex, rx = 0, ry = 0, rz = 0) {
    const g = kind === 's' ? _sph : kind === 'b' ? _box : _cone, P = g.attributes.position;
    _ee.set(rx, ry, rz, 'YXZ'); _qq.setFromEuler(_ee); _mm.compose(_pp.set(x, y, z), _qq, _sc.set(kind === 'b' ? sx * 2 : sx, kind === 'b' ? sy * 2 : sy, kind === 'b' ? sz * 2 : sz));
    _c.set(hex); const base = this.pos.length / 3;
    for (let i = 0; i < P.count; i++) { _v.fromBufferAttribute(P, i).applyMatrix4(_mm); this.pos.push(_v.x, _v.y, _v.z); this.col.push(_c.r, _c.g, _c.b); }
    for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}
/** Four legs on a body: (x offset, z offset, size). */
function legs4(m, w, zs, sz, col) { for (const z of zs) for (const s of [-1, 1]) m.p('b', s * w, 0.04, z, sz * 0.5, 0.05, sz * 0.8, col, 0, 0, s * 0.4); }
function lizard(pal, o = {}) {
  const [b, bl, ac] = pal, m = new Model(), w = o.w ?? 0.07, tl = o.tail ?? 0.4;
  m.p('s', 0, 0.09, 0.05, w, w * 0.9, 0.24, b).p('s', 0, 0.075, 0.07, w * 0.8, w * 0.5, 0.2, bl, 0.1, 0, 0);
  m.p('s', 0, 0.115, 0.32, w * 0.8, w * 0.7, 0.12, b).p('c', 0, 0.09, -0.15, w * 0.85, w * 0.7, -tl, b, 0, Math.PI, 0);
  m.p('s', 0.05, 0.14, 0.38, 0.018, 0.018, 0.02, '#14120e').p('s', -0.05, 0.14, 0.38, 0.018, 0.018, 0.02, '#14120e');
  if (o.crest) for (let i = 0; i < 6; i++) m.p('c', 0, 0.17 + w * 0.2, 0.2 - i * 0.08, 0.02, 0.04, 0.05, ac, -0.2, 0, 0);
  if (o.dewlap) m.p('s', 0, 0.075, 0.38, 0.03, 0.06, 0.07, ac, 0.3, 0, 0);
  if (o.head) m.p('s', 0, 0.12, 0.34, w * 0.65, w * 0.55, 0.1, ac);
  legs4(m, w * 1.05, [0.2, -0.08], 0.06, b);
  return m.build();
}
function snake(pal) {
  const [b, bl] = pal, m = new Model();
  for (let i = 0; i < 12; i++) { const z = 0.45 - i * 0.08, x = Math.sin(i * 0.9) * 0.05, r = 0.035 * (1 - Math.abs(i - 3) * 0.05); m.p('s', x, r, z, r, r, 0.06, i % 2 ? b : bl); }
  m.p('s', Math.sin(-0.9) * 0.05, 0.035, 0.5, 0.034, 0.03, 0.06, b).p('s', 0.015, 0.05, 0.53, 0.008, 0.008, 0.008, '#14120e').p('s', -0.015, 0.05, 0.53, 0.008, 0.008, 0.008, '#14120e');
  return m.build();
}
function crab(pal, o = {}) {
  const [b, lg, cl] = pal, m = new Model();
  m.p('s', 0, 0.2, 0, 0.42, 0.2, 0.34, b).p('s', 0.18, 0.37, 0.28, 0.05, 0.08, 0.05, '#14120e').p('s', -0.18, 0.37, 0.28, 0.05, 0.08, 0.05, '#14120e');
  m.p('s', 0.45, 0.22, 0.4, 0.17, 0.12, 0.26, cl, 0.2, 0.3, 0).p('s', -0.4, 0.2, 0.36, 0.1, 0.08, 0.16, cl);
  if (o.raised) m.p('s', 0.45, 0.4, 0.45, 0.14, 0.2, 0.12, cl, 0, 0, 0.4);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) m.p('b', s * 0.55, 0.1, -0.2 + i * 0.16, 0.2, 0.025, 0.04, lg, 0, 0, s * 0.5);
  return m.build();
}
function hermit(pal) {
  const [sh, cl, ac] = pal, m = new Model();
  m.p('s', 0, 0.3, -0.12, 0.34, 0.3, 0.4, sh).p('c', 0, 0.38, -0.36, 0.2, 0.2, -0.35, ac, 0, Math.PI, 0).p('s', 0, 0.08, 0.3, 0.2, 0.1, 0.22, '#a8704a');
  m.p('s', 0.22, 0.12, 0.42, 0.1, 0.07, 0.12, cl).p('s', -0.17, 0.1, 0.4, 0.07, 0.05, 0.09, cl).p('s', 0.06, 0.22, 0.46, 0.03, 0.05, 0.03, '#14120e').p('s', -0.06, 0.22, 0.46, 0.03, 0.05, 0.03, '#14120e');
  return m.build();
}
function tortoise(pal) {
  const [sh, sk, red] = pal, m = new Model();
  m.p('s', 0, 0.28, 0, 0.33, 0.24, 0.45, sh).p('s', 0, 0.12, 0, 0.36, 0.08, 0.46, '#8a7c60').p('s', 0, 0.2, 0.55, 0.1, 0.09, 0.14, sk).p('s', 0.05, 0.25, 0.64, 0.02, 0.02, 0.02, '#14120e').p('s', -0.05, 0.25, 0.64, 0.02, 0.02, 0.02, '#14120e');
  for (const [x, z] of [[0.26, 0.28], [-0.26, 0.28], [0.26, -0.3], [-0.26, -0.3]]) m.p('b', x, 0.07, z, 0.08, 0.08, 0.1, sk);
  m.p('b', 0.26, 0.12, 0.3, 0.09, 0.03, 0.04, red).p('b', -0.26, 0.12, 0.3, 0.09, 0.03, 0.04, red);
  return m.build();
}
function bat(pal) {
  const [b, d, l] = pal, m = new Model();
  m.p('s', 0, 0, 0, 0.1, 0.09, 0.22, b).p('s', 0, 0.04, 0.22, 0.08, 0.07, 0.1, d).p('c', 0.05, 0.12, 0.22, 0.03, 0.03, 0.07, l, -0.2, 0, 0).p('c', -0.05, 0.12, 0.22, 0.03, 0.03, 0.07, l, -0.2, 0, 0);
  return m.build();
}
function wing(pal, kind) {   // the right wing, hinged at the origin along +x; a left one is the same mirrored
  const [a, b, c] = pal, m = new Model();
  if (kind === 'bat') m.p('b', 0.3, 0, -0.05, 0.3, 0.01, 0.15, a).p('b', 0.65, 0, -0.1, 0.1, 0.01, 0.12, b);
  else if (kind === 'butterfly') m.p('s', 0.3, 0, 0.1, 0.34, 0.01, 0.34, a).p('s', 0.22, 0, -0.28, 0.2, 0.01, 0.24, a).p('s', 0.45, 0.002, 0.12, 0.14, 0.01, 0.12, c);
  else m.p('s', 0.3, 0, -0.08, 0.3, 0.01, 0.13, c);
  return m.build();
}
function butterfly(pal) { const m = new Model(); m.p('s', 0, 0, 0, 0.05, 0.05, 0.22, pal[1]); m.p('s', 0, 0.01, 0.2, 0.06, 0.06, 0.06, pal[1]); return m.build(); }
function bee(pal) { const m = new Model(); m.p('s', 0, 0, -0.12, 0.2, 0.2, 0.3, pal[0]).p('s', 0, 0, 0.18, 0.18, 0.18, 0.18, pal[1]).p('s', 0, 0.01, 0.34, 0.14, 0.14, 0.12, pal[0]); return m.build(); }
function agouti(pal) {
  const [b, rump, d] = pal, m = new Model();
  m.p('s', 0, 0.2, -0.05, 0.16, 0.18, 0.34, b).p('s', 0, 0.2, -0.34, 0.15, 0.17, 0.14, rump).p('s', 0, 0.26, 0.3, 0.1, 0.11, 0.17, b).p('s', 0, 0.22, 0.45, 0.05, 0.05, 0.05, d)
   .p('s', 0.04, 0.3, 0.38, 0.015, 0.02, 0.015, '#14120e').p('s', -0.04, 0.3, 0.38, 0.015, 0.02, 0.015, '#14120e').p('s', 0.06, 0.35, 0.24, 0.025, 0.05, 0.015, d).p('s', -0.06, 0.35, 0.24, 0.025, 0.05, 0.015, d);
  for (const [x, z] of [[0.09, 0.2], [-0.09, 0.2], [0.09, -0.25], [-0.09, -0.25]]) m.p('b', x, 0.06, z, 0.03, 0.07, 0.04, d);
  return m.build();
}
function frog(pal, big) {
  const [b, l, d] = pal, m = new Model();
  m.p('s', 0, 0.22, 0, 0.34, 0.22, 0.4, b).p('s', 0, 0.32, 0.3, 0.3, 0.14, 0.2, l).p('s', 0.18, 0.46, 0.3, 0.08, 0.08, 0.08, '#c8b060').p('s', -0.18, 0.46, 0.3, 0.08, 0.08, 0.08, '#c8b060')
   .p('s', 0.18, 0.5, 0.33, 0.035, 0.035, 0.035, '#14120e').p('s', -0.18, 0.5, 0.33, 0.035, 0.035, 0.035, '#14120e');
  m.p('s', 0.3, 0.1, -0.25, 0.1, 0.1, 0.3, d, 0, 0, 0.3).p('s', -0.3, 0.1, -0.25, 0.1, 0.1, 0.3, d, 0, 0, -0.3).p('b', 0.2, 0.06, 0.28, 0.06, 0.06, 0.1, d).p('b', -0.2, 0.06, 0.28, 0.06, 0.06, 0.1, d);
  if (big) m.p('s', 0, 0.3, -0.05, 0.28, 0.1, 0.2, d);
  return m.build();
}
function stick(pal) {
  const [g, l, br] = pal, m = new Model();
  m.p('b', 0, 0.02, 0, 0.012, 0.012, 0.5, br).p('b', 0.01, 0.0, 0.2, 0.012, 0.012, 0.26, br, 0, 0.3, 0);   // the twig it rests on
  m.p('b', 0, 0.06, 0, 0.012, 0.012, 0.36, g);
  for (let i = 0; i < 6; i++) { const z = 0.28 - i * 0.12, s = i % 2 ? 1 : -1; m.p('b', s * 0.08, 0.035, z, 0.1, 0.006, 0.006, l, 0, 0, s * -0.4); }
  m.p('s', 0, 0.07, 0.38, 0.016, 0.016, 0.03, l).p('b', 0.02, 0.1, 0.46, 0.003, 0.003, 0.12, l).p('b', -0.02, 0.1, 0.46, 0.003, 0.003, 0.12, l);
  return m.build();
}
const MODELS = {
  iguana: (p) => lizard(p, { w: 0.09, tail: 0.85, crest: true }),
  anole: (p) => lizard(p, { w: 0.05, tail: 0.7, dewlap: true }),
  groundlizard: (p) => lizard(p, { w: 0.05, tail: 0.75, head: true }),
  gecko: (p) => lizard(p, { w: 0.075, tail: 0.3 }),
  racer: snake, landcrab: (p) => crab(p, { raised: true }), hermitcrab: hermit, tortoise, bat, agouti,
  whistler: (p) => frog(p, false), mountainchicken: (p) => frog(p, true),
  julia: butterfly, monarch: butterfly, bee, stickinsect: stick,
};
const WING_KIND = { bat: 'bat', julia: 'butterfly', monarch: 'butterfly', bee: 'bee' };
const WING_PAL = { bat: ['#3a2e28', '#5a4a3e', '#5a4a3e'], julia: ['#e8802a', '#5a3a1e', '#f0c050'], monarch: ['#e07a1e', '#1e1a18', '#f4f0e8'], bee: ['#8aa0b8', '#8aa0b8', '#b8c8d8'] };
const WING_SPAN = { bat: 0.5, julia: 0.05, monarch: 0.055, bee: 0.025 };   // metres from the body to a wing tip, at the animal's scale
/** A little post with a lamp (the gecko waits beside it) or a wall stone; drawn once per gecko / frog site, so the animal is not on thin air. */
/** Geometries for tests and contact sheets: the animal's body, and its wings if it has them (right wing only). */
export function buildModel(id) { const A = ANIMAL_BY_ID[id]; return { body: MODELS[id](A.pal), wing: A.wings ? wing(WING_PAL[id], WING_KIND[id]) : null }; }
function postModel() { const m = new Model(); m.p('b', 0, 0.45, 0, 0.05, 0.45, 0.05, '#6a5238').p('s', 0, 0.95, 0, 0.1, 0.1, 0.1, '#f0d890'); return m.build(); }
function stoneModel() { const m = new Model(); m.p('b', 0, 0.09, 0, 0.2, 0.09, 0.12, '#8a8478').p('b', 0.2, 0.06, 0.07, 0.12, 0.06, 0.1, '#7a7468'); return m.build(); }

// =============================================================================================
// The module
// =============================================================================================
const ZERO = { x: 0, z: 0 };
export function createLandlife({ scene, world, camera, state, player, weather = null, journal = null, wildlife = null } = {}) {
  const group = new THREE.Group(); group.name = 'landlife'; if (scene) scene.add(group);
  const mats = new Map(), geos = [], meshes = new Map(), wingMeshes = new Map();
  const cap = (A) => A.n[1] * 8 + 2;   // most one species can be drawn at once (all islands share the mesh)
  const solid = makeToonMaterial({ vertexColors: true }), two = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mats.set('solid', solid); mats.set('two', two);
  const propMesh = { post: null, stone: null };
  function mk(geo, mat, n) { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.count = 0; m.visible = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); geos.push(geo); group.add(m); return m; }
  for (const A of ANIMALS) {
    meshes.set(A.id, mk(MODELS[A.id](A.pal), solid, cap(A)));
    if (A.wings) wingMeshes.set(A.id, mk(wing(WING_PAL[A.id], WING_KIND[A.id]), two, cap(A) * 2));
  }
  propMesh.post = mk(postModel(), solid, 24); propMesh.stone = mk(stoneModel(), solid, 24);

  // ---- save field: state.g.landlife = { v: 1, seen: { id: first day looked at } }; old saves have none
  function D() {
    const g = state && state.g; if (!g) return { v: 1, seen: {} };
    let d = g.landlife; if (!d || typeof d !== 'object') d = g.landlife = { v: 1, seen: {} };
    if (!d.seen || typeof d.seen !== 'object') d.seen = {};
    return d;
  }
  const noticed = (id) => D().seen[id] | 0;

  // ---- the animals
  const animals = [];          // live ones
  const islands = new Map();   // island id -> { rec, queue: [...animal ids to place], placed, day }
  const stats = { islands: 0, live: 0, drawn: 0, drawCalls: 0, tris: 0, spawnMs: 0 };
  const props = [];            // { kind, x, y, z, ry, isle }
  const hourNow = () => (state && state.hour ? state.hour() : 12);
  let wetLeft = 0;             // game hours of "it has rained lately" left
  let lastHour = hourNow(), simT = 0;
  const gA = (x, z) => world.groundAt(x, z);
  const slopeAt = (x, z) => Math.hypot(gA(x + 1.2, z) - gA(x - 1.2, z), gA(x, z + 1.2) - gA(x, z - 1.2)) / 2.4;
  function blocked(x, z, farm) {   // (a farm's own walls and buildings are tested by their true shape, farm.hit: a wall is long and thin)
    if (world.obstaclesNear) { const os = world.obstaclesNear(x, z, 2); for (let i = 0; i < os.length; i++) if (Math.hypot(os[i].x - x, os[i].z - z) < (os[i].r || 0.5) + 0.35) return true; }
    if (world.boxesNear) { const bs = world.boxesNear(x, z, 5); for (let i = 0; i < bs.length; i++) if (Math.hypot(bs[i].x - x, bs[i].z - z) < Math.hypot(bs[i].hw, bs[i].hd) + 0.5 && !(farm && bs[i].land)) return true; }
    return false;
  }
  const bodyR = (A) => Math.min(0.3, 0.1 + A.len * 0.3);   // m: how near a wall a walking animal goes
  function place(A, rec, rng, taken, farm = null) {
    const use = farm && FARM_USE[A.id], fly = A.mode === 'flutter', pad = Math.max(0.35, bodyR(A) + 0.1);
    const test = SITES[A.hab] || SITES.scrub, near = A.hab === 'post' || A.hab === 'path' || A.hab === 'garden', lm = rec.landmarks && rec.landmarks.length ? rec.landmarks : null;
    const first = !!use && rng() < use[0];   // this one looks among the fields first, or on the old ground first; then in the other
    for (let k = 0; k < LAND.tries; k++) {
      let x, z;
      if (use && first === k < LAND.tries * 0.8) { const l = farm.spots[use[1 + Math.floor(rng() * (use.length - 1))]]; if (!l.length) continue; const s = l[Math.floor(rng() * l.length)]; x = s.x + (rng() - 0.5) * 0.4; z = s.z + (rng() - 0.5) * 0.4; }
      else if (lm && (near || (A.hab === 'scrub' && k > LAND.tries * 0.8))) { const L = lm[Math.floor(rng() * lm.length)], a = rng() * TAU, r = 5 + rng() * 26; x = L.x + Math.sin(a) * r; z = L.z + Math.cos(a) * r; }
      else { const a = rng() * TAU, r = Math.sqrt(rng()) * Math.min(rec.r, 900); x = rec.x + Math.sin(a) * r; z = rec.z + Math.cos(a) * r; }
      const h = gA(x, z); if (!test(h, slopeAt(x, z))) continue;
      if (blocked(x, z, farm) || (farm && (farm.hit(x, z, pad) || (fly && farm.built(x, z, 3.2))))) continue;
      let ok = true; for (const t of taken) if (Math.hypot(t.x - x, t.z - z) < 2.2) { ok = false; break; }
      if (ok) return { x, z, h };
    }
    return null;
  }
  function make(A, rec, rng, p, i, farm = null) {
    const a = {
      A, isle: rec.id, i, x: p.x, y: p.h, z: p.z, hx: p.x, hz: p.z, ry: rng() * TAU, vis: 0, want: 0, hide: 0, st: 'idle', tt: A.idle ? A.idle[0] + rng() * (A.idle[1] - A.idle[0]) : 0, tx: p.x, tz: p.z,
      ph: rng() * TAU, seen: 0, moving: false, fast: false, flap: 0, pitch: 0, sc: A.len, hop: 0, orbit: { r: 9 + rng() * 14, h: 5 + rng() * 6, w: (rng() < 0.5 ? -1 : 1) * (0.25 + rng() * 0.2) },
      range: A.mode === 'flutter' ? 3 : 6 + rng() * 5, lift: 0, farm, br: bodyR(A), side: i & 1 ? 1 : -1,
    };
    if (A.mode === 'orbit') { a.y = p.h + a.orbit.h; }
    if (A.mode === 'flutter') { a.fx = rng() * TAU; a.fy = rng() * TAU; }
    if (A.hab === 'post' && (A.id === 'gecko' || A.id === 'whistler')) props.push({ kind: A.id === 'gecko' ? 'post' : 'stone', x: p.x, y: p.h, z: p.z, ry: rng() * TAU, isle: rec.id, owner: a });
    return a;
  }
  function spawnOne(isle, A) {
    const t0 = performance.now(), rec = isle.rec, farm = isle.farm, day = state && state.g ? state.g.day | 0 : 0;
    const n = countFor(A, rec.id, day);
    const rng = mulberry(hashStr(A.id + ':' + rec.id) ^ (A.rare ? Math.imul(day, 2654435761) : 0));
    const taken = animals.filter((a) => a.isle === rec.id);
    for (let i = 0; i < n && taken.length < LAND.perIsland; i++) {
      const p = place(A, rec, rng, taken, farm); if (!p) break;
      const a = make(A, rec, rng, p, i, farm); animals.push(a); taken.push(a);
    }
    stats.spawnMs = Math.max(stats.spawnMs, performance.now() - t0);
  }
  function drop(id) {
    for (let i = animals.length - 1; i >= 0; i--) if (animals[i].isle === id) animals.splice(i, 1);
    for (let i = props.length - 1; i >= 0; i--) if (props[i].isle === id) props.splice(i, 1);
    islands.delete(id);
  }
  if (world && world.onIslandUnload) world.onIslandUnload((rec) => drop(rec.id));

  // ---- the player's place (the helm: the boat) and the camera for photos
  function focus() { return player && player.position ? player.position : ZERO; }

  // ---- behaviour
  function rainWait(dt) {   // the damp-ground animals stay out by day for `wetHours` game hours after rain
    const h = hourNow(); let dh = h - lastHour; if (dh < -12) dh += 24; lastHour = h;
    if (weather && weather.state && weather.state.rain > 0.15) wetLeft = LAND.wetHours; else if (dh > 0) wetLeft = Math.max(0, wetLeft - dh);
  }
  const DAMP_TOP = 1.35;       // m: on worked land the land crab stays down on the damp ground
  /** The way to run from heading fa: straight on, or along the wall when one is in the way (the same way round each time, so it does not dither). */
  function wayOut(a, fa) {
    for (let q = 0; q < 7; q++) { const r = fa + (q & 1 ? 1 : -1) * a.side * Math.ceil(q / 2) * 0.75, s = Math.sin(r), c = Math.cos(r); if (!a.farm.hit(a.x + s * 0.5, a.z + c * 0.5, a.br) && !a.farm.hit(a.x + s * 1.3, a.z + c * 1.3, a.br)) return r; }
    return fa;
  }
  function think(a, dt, px, pz, hour) {
    const A = a.A, out = isOut(A, hour, wetLeft > 0);
    const dx = a.x - px, dz = a.z - pz, d = Math.hypot(dx, dz);
    a.want = out ? 1 : 0;
    if (A.flee === 'hide') { if (d < A.shy * 0.8) a.hide = LAND.hideBack; else if (a.hide > 0) a.hide -= dt; if (a.hide > 0) a.want = 0; }
    a.vis += clamp(a.want - a.vis, -dt / LAND.fade, dt / LAND.fade);
    a.moving = false; a.fast = false;
    if (a.vis < 0.02) return;
    if (d < LAND.noticeRange && a.vis > 0.6) { a.seen += dt; if (a.seen > LAND.noticeTime && state && state.g) { const s = D().seen; if (!s[A.id]) { s[A.id] = (state.g.day | 0) || 1; if (state.emit) state.emit('change'); } } } else a.seen = Math.max(0, a.seen - dt);
    a.ph += dt;
    if (A.mode === 'orbit') {   // a bat leaves its roost and circles over the trees
      const o = a.orbit, ang = a.ph * o.w * 0.7;
      a.x = a.hx + Math.sin(ang) * o.r; a.z = a.hz + Math.cos(ang) * o.r; a.ry = Math.atan2(Math.cos(ang) * o.w, -Math.sin(ang) * o.w);
      a.y = Math.max(gA(a.x, a.z), gA(a.hx, a.hz)) + o.h + Math.sin(a.ph * 2) * 0.8; a.moving = true; a.flap = a.ph * 14; return;
    }
    if (A.mode === 'flutter') {   // a butterfly or bee works round a flower patch, and settles now and then
      const s = A.speed, cyc = a.ph + a.fx, rest = A.id !== 'bee' && Math.sin(cyc * 0.23) > 0.55;
      const nx = a.hx + Math.sin(cyc * 0.5 * s) * a.range * 0.8 + Math.sin(cyc * 1.3) * 0.6, nz = a.hz + Math.cos(cyc * 0.37 * s + a.fy) * a.range * 0.8;
      if (rest) { a.moving = false; a.flap = a.ph * 2.5; a.y = gA(a.x, a.z) + (a.farm && a.farm.wall(a.x, a.z) < 0.25 ? 1.12 : 0.35); return; }   // (on the wall, not in it)
      a.ry = Math.atan2(nx - a.x, nz - a.z); a.x += (nx - a.x) * Math.min(1, dt * 2); a.z += (nz - a.z) * Math.min(1, dt * 2);
      a.y = gA(a.x, a.z) + 0.7 + Math.sin(cyc * 3 + a.fy) * 0.35 + (A.id === 'bee' ? 0.3 : 0) + (a.farm ? a.farm.over(a.x, a.z) : 0); a.moving = true; a.flap = a.ph * (A.id === 'bee' ? 60 : 20); return;
    }
    // walking and hopping animals: idle, then a short walk to a new spot near home; run, freeze or hide from you
    const g0 = gA(a.x, a.z);
    if (d < A.shy && A.flee === 'run') { a.st = 'move'; a.tt = 0.8; let fa = Math.atan2(dx, dz); if (a.farm) fa = wayOut(a, fa); a.tx = a.x + Math.sin(fa) * 5; a.tz = a.z + Math.cos(fa) * 5; a.fast = true; }
    else if (d < A.shy && A.flee === 'freeze') { a.st = 'idle'; a.tt = Math.max(a.tt, 1); a.ry += wrapA(Math.atan2(-dx, -dz) - a.ry) * Math.min(1, dt * 0.8); a.lift = Math.min(1, a.lift + dt * 2); }
    else a.lift = Math.max(0, a.lift - dt);
    a.tt -= dt;
    if (a.tt <= 0 && a.st === 'idle') {
      const r = a.range, ang = a.ph * 7.3 + a.i * 2.1 + a.hx * 0.37; a.st = 'move'; a.tt = A.move[0] + ((Math.sin(ang * 3.1) + 1) * 0.5) * (A.move[1] - A.move[0]);
      a.tx = a.hx + Math.sin(ang) * r; a.tz = a.hz + Math.cos(ang) * r;
      if (a.farm) for (let q = 1; q < 5 && (a.farm.hit(a.tx, a.tz, a.br) || a.farm.hit((a.x + a.tx) / 2, (a.z + a.tz) / 2, a.br)); q++) { a.tx = a.hx + Math.sin(ang + q * 1.3) * r * (1 - q * 0.15); a.tz = a.hz + Math.cos(ang + q * 1.3) * r * (1 - q * 0.15); }   // not into a wall or a crop, if there is anywhere else
    } else if (a.tt <= 0 && a.st === 'move') { a.st = 'idle'; a.tt = A.idle[0] + ((Math.sin(a.ph * 5.3 + a.i) + 1) * 0.5) * (A.idle[1] - A.idle[0]); }
    if (a.st === 'move') {
      const mx = a.tx - a.x, mz = a.tz - a.z, md = Math.hypot(mx, mz);
      if (md < 0.15) { a.st = 'idle'; a.tt = A.idle[0]; }
      else {
        a.ry += wrapA(Math.atan2(mx, mz) - a.ry) * Math.min(1, dt * (a.fast ? 12 : 4));
        const sp = A.speed * (a.fast ? 3.4 : 1) * dt, nx = a.x + Math.sin(a.ry) * sp, nz = a.z + Math.cos(a.ry) * sp, ng = gA(nx, nz);
        if (ng > 0.25 && Math.abs(ng - g0) < 0.6 * sp + 0.05 && !(a.farm && (a.farm.hit(nx, nz, a.br) || (A.hab === 'damp' && ng > DAMP_TOP && ng > g0)))) { a.x = nx; a.z = nz; a.moving = true; } else { a.st = 'idle'; a.tt = 1.5; a.tx = a.hx; a.tz = a.hz; }
      }
    }
    a.y = gA(a.x, a.z);
    if (A.mode === 'hop') a.hop = a.moving ? Math.abs(Math.sin(a.ph * 7)) * 0.08 : 0;
  }

  // ---- drawing: compact the visible animals into the instance buffers
  const counts = new Map(), wcounts = new Map();
  const fp = new THREE.Vector3();
  function put(arr, o, x, y, z, yaw, rx, roll, sx, sy, sz) {
    const A = Math.cos(rx), B = Math.sin(rx), C0 = Math.cos(yaw), D0 = Math.sin(yaw), E = Math.cos(roll), F = Math.sin(roll), ce = C0 * E, cf = C0 * F, de = D0 * E, df = D0 * F;
    arr[o] = (ce + df * B) * sx; arr[o + 1] = A * F * sx; arr[o + 2] = (cf * B - de) * sx; arr[o + 3] = 0;
    arr[o + 4] = (de * B - cf) * sy; arr[o + 5] = A * E * sy; arr[o + 6] = (df + ce * B) * sy; arr[o + 7] = 0;
    arr[o + 8] = A * D0 * sz; arr[o + 9] = -B * sz; arr[o + 10] = A * C0 * sz; arr[o + 11] = 0;
    arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
  }
  function draw(px, py, pz) {
    for (const A of ANIMALS) { counts.set(A.id, 0); wcounts.set(A.id, 0); }
    let drawn = 0;
    for (let i = 0; i < animals.length; i++) {
      const a = animals[i], A = a.A; if (a.vis < 0.02) continue;
      if (Math.hypot(a.x - px, a.z - pz) > LAND.show) continue;
      const mesh = meshes.get(A.id), k = counts.get(A.id); if (k >= mesh.instanceMatrix.count) continue;
      let pitch = 0, roll = 0;
      if (A.mode === 'wander' || A.mode === 'hop') { const gf = gA(a.x + Math.sin(a.ry) * 0.12 * A.len * 2, a.z + Math.cos(a.ry) * 0.12 * A.len * 2); pitch = -Math.atan2(gf - a.y, A.len * 0.24 + 0.02); pitch = clamp(pitch, -0.6, 0.6); }
      const s = a.sc * (0.2 + 0.8 * a.vis) * (a.vis < 1 && A.flee === 'hide' ? a.vis : 1);
      let y = a.y + a.hop, up = 0;
      if (A.id === 'iguana') up = a.lift * 0.01;
      if (A.id === 'agouti' && a.st === 'idle' && Math.sin(a.ph * 0.4) > 0.2) pitch -= 0.5;   // sits up and turns a seed
      if (A.id === 'gecko' || A.id === 'whistler') y += 0.04;
      if (A.mode === 'flutter' || A.mode === 'orbit') roll = Math.sin(a.ph * 3) * 0.2;
      if (a.moving && (A.id === 'iguana' || A.id === 'groundlizard' || A.id === 'racer')) roll = Math.sin(a.ph * 12) * 0.1;
      put(mesh.instanceMatrix.array, k * 16, a.x, y + up, a.z, a.ry, pitch, roll, s, s * (A.id === 'iguana' && a.lift > 0 ? 1 - 0.25 * a.lift : 1), s);
      counts.set(A.id, k + 1); drawn++;
      if (A.wings) {   // two wings per animal: scale x through zero as it beats; the left is the mirror (the material is double sided)
        const wm = wingMeshes.get(A.id), wk = wcounts.get(A.id), span = WING_SPAN[A.id] / 0.5;
        if (wk + 1 < wm.instanceMatrix.count) {
          const beat = a.moving || A.mode === 'orbit' || (A.mode === 'flutter') ? Math.sin(a.flap) : Math.sin(a.flap) * 0.3 + 0.7, ws = s * span * (A.id === 'bat' ? 1 : 1.9);
          const flap = 0.15 + 0.85 * Math.abs(beat), tilt = beat * 0.9;
          put(wm.instanceMatrix.array, wk * 16, a.x, y + up, a.z, a.ry, pitch, tilt, ws * flap, ws, ws * 1.2);
          put(wm.instanceMatrix.array, (wk + 1) * 16, a.x, y + up, a.z, a.ry, pitch, -tilt, -ws * flap, ws, ws * 1.2);
          wcounts.set(A.id, wk + 2);
        }
      }
    }
    let calls = 0, tris = 0;
    for (const A of ANIMALS) {
      const m = meshes.get(A.id), n = counts.get(A.id); m.count = n; m.visible = n > 0; if (n) { upChanged(m.instanceMatrix, n); calls++; tris += n * (m.geometry.index.count / 3); }
      const w = wingMeshes.get(A.id); if (w) { const wn = wcounts.get(A.id); w.count = wn; w.visible = wn > 0; if (wn) { upChanged(w.instanceMatrix, wn); calls++; tris += wn * (w.geometry.index.count / 3); } }
    }
    // the posts and stones the gecko and the frog sit on
    const pm = propMesh.post, sm = propMesh.stone; let np = 0, ns = 0;
    for (let i = 0; i < props.length; i++) {
      const p = props[i]; if (Math.hypot(p.x - px, p.z - pz) > LAND.show) continue;
      if (p.kind === 'post') { if (np < 24) put(pm.instanceMatrix.array, np++ * 16, p.x, p.y, p.z, p.ry, 0, 0, 1, 1, 1); }
      else if (ns < 24) put(sm.instanceMatrix.array, ns++ * 16, p.x, p.y - 0.02, p.z, p.ry, 0, 0, 1, 1, 1);
    }
    pm.count = np; sm.count = ns; pm.visible = np > 0; sm.visible = ns > 0; if (np) { upChanged(pm.instanceMatrix, np); calls++; tris += np * pm.geometry.index.count / 3; } if (ns) { upChanged(sm.instanceMatrix, ns); calls++; tris += ns * sm.geometry.index.count / 3; }
    stats.drawn = drawn; stats.drawCalls = calls; stats.tris = Math.round(tris);
  }

  // ---- streaming
  let pendingIsle = null;
  function stream(px, pz) {
    const recs = world && world.islands ? world.islands : [];
    for (const rec of recs) {
      const de = Math.hypot(px - rec.x, pz - rec.z) - rec.r, have = islands.get(rec.id);
      if (have && (de > LAND.dropFar || !rec.loaded)) { drop(rec.id); continue; }
      if (!have && rec.loaded && de < LAND.spawnNear && !pendingIsle) {
        const list = ANIMALS.filter((A) => A.islands.includes(rec.id)); if (!list.length) continue;
        islands.set(rec.id, { rec, queue: list.slice(), day: state && state.g ? state.g.day | 0 : 0 }); stats.islands = islands.size;
      }
    }
    for (const isle of islands.values()) if (isle.queue.length) {
      if (isle.farm === undefined) {   // its worked land first, a couple of milliseconds a frame (no plan: none, and no wait)
        const pace = { t: performance.now(), due() { return performance.now() - this.t > 2; }, resume() {} }; isle.job ||= { it: farmSteps(world, isle.rec, { due: () => isle.job.pace.due(), resume() {} }), pace }; isle.job.pace = pace;
        const r = isle.job.it.next(); if (!r.done) break; isle.farm = r.value; isle.job = null;
      }
      spawnOne(isle, isle.queue.shift()); break;   // one species a frame
    }
    stats.islands = islands.size; stats.live = animals.length;
  }

  // ---- the camera's hooks (wildlife.js PHOTO_HOOKS)
  function extra(consider) {
    const p = camera.position;
    for (let i = 0; i < animals.length; i++) {
      const a = animals[i]; if (a.vis < 0.6) continue;
      const dx = a.x - p.x, dz = a.z - p.z; if (dx * dx + dz * dz > LAND.show * LAND.show) continue;
      const A = a.A, len = Math.max(A.len, LAND.shotLen), s = a.sc, h = A.mode === 'wander' || A.mode === 'hop' ? 0.35 * s : 0;
      const beh = behaviourFor(a.moving, a.fast, A.mode);
      consider(KEY(A.id), A.name, null, a.x, a.y + h, a.z, Math.max(s * 0.7, len * 0.4), len, beh, A.rarity, !!A.prot);
    }
  }
  function hookWildlife() {
    import('./wildlife.js').then((m) => { if (m.PHOTO_HOOKS) { m.PHOTO_HOOKS.extra = extra; m.PHOTO_HOOKS.name = nameOfKey; } }).catch(() => {});
  }
  if (typeof window !== 'undefined') hookWildlife();

  // ---- the journal page: the animals you have looked at or photographed, with the field notes
  function photoRec(id) { const w = state && state.g && state.g.wild, r = w && w.ph && w.ph[KEY(id)]; return Array.isArray(r) ? r : null; }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function pageCounts() { let n = 0; for (const A of ANIMALS) if (photoRec(A.id) || noticed(A.id)) n++; return [n, ANIMALS.length]; }
  function pageHtml() {
    const [n, tot] = pageCounts();
    let h = `<div class="twl-j"><p class="q">${n} of ${tot} land animals found. They are for pictures only: watch from the path and they will stay.</p>`;
    for (const A of ANIMALS) {
      const r = photoRec(A.id), seen = noticed(A.id);
      if (!r && !seen) { h += `<div class="it"><b>Not found yet</b><span class="q">${esc(A.islands.map(islandName).join(' or '))}, ${esc(hoursWord(A))}.</span></div>`; continue; }
      h += `<div class="it"><b>${esc(A.name)}</b><span class="q">${esc(A.islands.map(islandName).join(', '))}. ${esc(hoursWord(A, true))}</span><span>${esc(A.seen)} ${esc(A.fact)}</span><span class="q">${esc(A.handling)}</span>`;
      if (A.research && r) h += `<span class="q">${esc(A.research)}</span>`;
      h += `<span>${r ? `Best picture: ${'★'.repeat(r[1])}${'☆'.repeat(5 - r[1])}, day ${r[2]}.` : 'No picture yet.'}</span></div>`;
    }
    return h + '</div>';
  }
  const islandName = (id) => ({ home: 'Driftwood Key', atoll: 'Palm Ring', volcano: 'Emberpeak', mangrove: 'Tangle Isles', cliffs: 'Gullhaven', cays: 'Lantern Cays', whalebone: 'Whalebone', kelprock: 'Stillwater Rock' }[id] || id);
  const hoursWord = (A, full) => { const [a, b] = A.act; const night = a >= 17 || a < 5, dusk = a >= 17 && a <= 18; return (full ? '' : 'out ') + (night ? (dusk ? 'at dusk and at night' : 'at night') : 'by day') + (A.wet ? ', and after rain' : '') + '.'; };
  if (journal && journal.addPage) journal.addPage({ id: 'landlife', label: 'Land animals', count: pageCounts, html: pageHtml });

  // ---- per frame
  function update(dt, t) {
    if (!world || !world.groundAt) return;
    if (state && state.paused) dt = 0;
    simT += dt;
    const f = focus(), px = f.x, pz = f.z;
    stream(px, pz); rainWait(dt);
    const hour = hourNow();
    if (dt > 0) for (let i = 0; i < animals.length; i++) { const a = animals[i]; if (Math.hypot(a.x - px, a.z - pz) < LAND.show + 40) think(a, Math.min(dt, 0.1), px, pz, hour); }
    group.visible = !(camera && camera.position.y < -0.5);
    draw(px, f.y || 0, pz);
  }
  function dispose() {
    for (const m of [...meshes.values(), ...wingMeshes.values(), propMesh.post, propMesh.stone]) { if (m) group.remove(m); }
    for (const g of geos) g.dispose(); for (const m of mats.values()) m.dispose();
    if (scene) scene.remove(group);
    import('./wildlife.js').then((m) => { if (m.PHOTO_HOOKS && m.PHOTO_HOOKS.extra === extra) { m.PHOTO_HOOKS.extra = null; m.PHOTO_HOOKS.name = null; } }).catch(() => {});
  }
  return { update, animals, props, stats, group, noticed, dispose, extra, think, spawn: (isleId) => { const rec = (world.islands || []).find((r) => r.id === isleId); if (rec) { islands.set(rec.id, { rec, queue: ANIMALS.filter((A) => A.islands.includes(rec.id)) }); } }, data: D, pageHtml };
}

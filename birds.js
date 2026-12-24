// Tidewright birds (Phase 4, agent S): native birds on every island and seabirds at sea, as clues and company.
//   const birds = createBirds({ scene, world, ocean, camera, state, weather, boat, player, islandLife, getFishing })
//   birds.setSources({ schools, pelagic })   bait balls to work (schools.js baitBalls, pelagic.js baitBalls); pelagic's own
//                                            gulls are switched off (pelagic.setBirds(false)) and its resting rafts read
//   birds.update(dt, t, focus, mode)         once per frame, after islandLife.update (also while paused)
//   birds.journalPage()                      { id: 'birds', label, count(), html() } for journal.addPage
//   birds.prewarm(renderer), birds.stats, birds.dispose()
//   export BIRDS                             the species data (names, latin names, facts, where seen) for any reader
// Island birds are placed through island-life.js (islandLife.setBirds(hook)): its survey of each island (beaches, wet sand,
// shallows, cliffs, ledges, palms, mangroves) is reused, and they stream in and out with that island's other animals.
// Sea birds belong to this file: gulls, boobies and frigatebirds following the boat (diving on the lure when you troll),
// mixed flocks working every bait ball (visible from far away: a reason to sail there), shearwaters skimming the swell,
// storm petrels pattering on the water, rafts resting on the sea, and strings of birds flying home to land at dusk.
// Seen birds are recorded in state.g.birds: { id: [first day seen, times seen] } (a few hundred bytes at most).
//
// Layout: 1. helpers  2. species data  3. bodies, shader and kits  4. flight and behaviours  5. island recipes
//         6. sea birds  7. calls  8. encyclopedia page  9. createBirds
// Performance: one InstancedMesh per body plan (four near kits, one cheap far kit shared by every species, one for nests),
// instances compacted every frame (only visible birds in the view are drawn), far birds use about 20 triangles, behaviour
// runs only near the player, nothing allocates per frame.
import { turns } from './reward-turns.js';   // one notice at a time
import { SEA as TIDE } from './sealevel.js';   // the tide: TIDE.y, the level of the sea now
import * as THREE from 'three';
import { SHARED, makeToonMaterial } from './shared.js';
import { islands as regionIslands, climate as regionClimate, islandNear, isHome, worldId, onRegionChange, life as regionLife } from './region.js';
import { ONE } from './places.js';   // Phase 11 (2.5): the current region's layout (the atlas itself at home)
import { Body, M, segM, quad, sph, cyl, cone, harvestPropsTop, seaward, pickSpread, nearList, writeTRS, PAL_SLOTS } from './island-life.js';
import { GULL } from './shore.js';
import { BIRD_NOTES } from './bird-notes.js';
import { SURFACE } from './surfacelife-rules.js';   // Phase 9 G: water rings round wading birds
import { onShift } from './origin.js';   // Phase 11: the moving origin (places here are local metres)
// Upload only the used part of an instance buffer, and only when it changed (instup.js, perf review 2 P2-05): every item below
// the count is rewritten before each upload call, which upChanged needs.
import { upChanged } from './instup.js';

// ---------------------------------------------------------------------------------------------
// 1. Helpers
// ---------------------------------------------------------------------------------------------
const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrapA = (a) => a - TAU * Math.round(a / TAU);
const lerpK = (rate, dt) => 1 - Math.exp(-rate * dt);
const turnTo = (a, target, maxStep) => { const d = wrapA(target - a); return a + clamp(d, -maxStep, maxStep); };
// turn a bird's yaw toward a target at up to `max` rad/s, easing the turn rate in and out (a.yw, at most 30 rad/s^2), so a
// bird on the ground or the water starts and ends a turn smoothly instead of at full rate at once
const turnSmooth = (a, target, max, dt) => {
  const want = clamp(wrapA(target - a.yaw) * 6, -max, max), w = a.yw === a.yw ? a.yw : 0;
  a.yw = w + clamp(want - w, -30 * dt, 30 * dt); a.yaw += a.yw * dt;
};
const hyp = Math.hypot;
const R = Math.random;   // behaviour randomness (placement uses the island's seeded rng)
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------------------------------------
// 2. Species
// ---------------------------------------------------------------------------------------------
// pal: body, wing, wing tip, beak, head, legs. sh: span, beak, neck (multipliers), s (scale: 1 = gull), fat (body width),
// tail (length), fork (0 square .. 1 deeply forked), leg (length), chord (wing width), droop (down-curved bill), depth (bill
// height), spoon (spatulate tip), streamer (tail streamers). F: flight (speed m/s, hz wingbeats, flapAmp, glide 0..1, bend
// (gliding wing bend), turn rate, runup s of running before lift-off). stand: nose-up tilt when standing (negative = upright).
const FL = (speed, hz, flapAmp, glide, bend, turn, runup = 0) => ({ speed, hz, flapAmp, glide, bend, turn, runup });
export const BIRDS = [
  // ---- long-winged seabirds (kit 'sea')
  { id: 'gull', kit: 'sea', name: 'Herring gull', latin: 'Larus argentatus', call: 'gull', pal: ['#f4f4f0', '#a9b4bd', '#2a2a2e', '#f2c230', '#f8f8f4', '#e8b07a'],
    sh: { s: 1 }, F: FL(9, 2.6, 0.75, 0.5, 0.6, 1.3), stand: -0.12, where: 'On the home dock, in Gullhaven harbour, and following boats near land.',
    facts: ['Gulls eat almost anything and follow fishing boats for scraps.', 'Young gulls are mottled brown and take four years to turn grey and white.'] },
  { id: 'kittiwake', kit: 'sea', name: 'Black-legged kittiwake', latin: 'Rissa tridactyla', call: 'kittiwake', pal: ['#f6f6f3', '#b4bec6', '#111114', '#e8d040', '#f8f8f6', '#1a1a1a'],
    sh: { s: 0.8, span: 1.05, beak: 0.8, leg: 0.6, fork: 0.25 }, F: FL(9, 3, 0.8, 0.45, 0.5, 1.5), stand: -0.15, vagrant: true, rarity: 'rare', where: 'A cold-water gull. Now and then a winter storm blows one south, and it keeps to the cool water round Stillwater Rock.',
    facts: ['Its name is its call: kitti-waake.', 'Kittiwakes build mud and grass nests on ledges barely wider than the nest.'] },
  { id: 'tern', kit: 'sea', name: 'Common tern', latin: 'Sterna hirundo', call: 'tern', pal: ['#f6f6f2', '#cfd8de', '#6b7278', '#e0402a', '#26262a', '#e0402a'],
    sh: { s: 0.72, span: 1.1, beak: 1.05, neck: 0.9, leg: 0.5, tail: 1.4, fork: 0.7 }, F: FL(8, 3.2, 0.85, 0.25, 0.4, 1.8), stand: -0.1, where: 'Hovering and diving over the Palm Ring lagoon and the home reef.',
    facts: ['Terns hover on fluttering wings, then drop head first onto small fish.', 'Some terns fly from pole to pole and back every year.'] },
  { id: 'sooty', kit: 'sea', name: 'Sooty tern', latin: 'Onychoprion fuscatus', call: 'sooty', pal: ['#f8f8f6', '#24262c', '#18191c', '#121214', '#1c1d20', '#1a1a1a'],
    sh: { s: 0.78, span: 1.2, beak: 1, neck: 0.9, leg: 0.5, tail: 1.6, fork: 0.85 }, F: FL(9, 2.8, 0.8, 0.45, 0.45, 1.6), stand: -0.1, where: 'The noisy nesting colony on Lantern Cays.',
    facts: ['Sooty terns can stay aloft for years, sleeping on the wing, and never land on the sea.', 'Sailors called them wide-awakes after their call.'] },
  { id: 'noddy', kit: 'sea', name: 'Brown noddy', latin: 'Anous stolidus', call: 'noddy', pal: ['#4a3a30', '#3e3028', '#2a201a', '#141414', '#d8d4cc', '#1a1a1a'],
    sh: { s: 0.8, span: 1.1, tail: 1.35, fork: 0.15, leg: 0.5 }, F: FL(8.5, 2.9, 0.8, 0.4, 0.4, 1.6), stand: -0.12, where: 'Roosting on the rocks of Lantern Cays and Stillwater Rock, nesting on the cliffs of Gullhaven; feeding over bait at sea.',
    facts: ['Noddies nod to each other in courtship, which gave them their name.', 'They pick small fish from the surface without diving in.'] },
  { id: 'whitetern', kit: 'sea', name: 'White tern', latin: 'Gygis alba', call: 'whitetern', pal: ['#fdfdfb', '#f6f6f2', '#e6e6e0', '#1a2a4a', '#fdfdfb', '#3a4a6a'],
    sh: { s: 0.62, span: 1.1, tail: 1.1, fork: 0.4, leg: 0.45 }, F: FL(7, 3, 0.85, 0.3, 0.4, 1.9), stand: -0.1, where: 'Fluttering in pairs around the palms of Palm Ring.',
    facts: ['White terns lay their single egg on a bare branch, with no nest at all.', 'The chick is born with big feet to grip the branch.'] },
  { id: 'tropicbird', kit: 'sea', name: 'White-tailed tropicbird', latin: 'Phaethon lepturus', call: 'tropic', pal: ['#fbfbf8', '#f4f4f0', '#1c1c1e', '#f0b020', '#fbfbf8', '#b0b8c0'],
    sh: { s: 0.8, span: 1.05, fat: 1.08, streamer: 1 }, F: FL(8, 3.4, 0.7, 0.3, 0.3, 1.2), stand: -0.1, where: 'High over Palm Ring, trailing their long white tail streamers.',
    facts: ['The two tail streamers can be longer than the rest of the bird.', 'Pairs court in the air, one gliding above the other.'] },
  { id: 'shearwater', kit: 'sea', name: 'Wedge-tailed shearwater', latin: 'Ardenna pacifica', call: null, pal: ['#5a524a', '#4a443e', '#2e2a26', '#6a6a70', '#524a42', '#c8a8a0'],
    sh: { s: 0.8, span: 1.2, chord: 0.8, tail: 1.1, fork: -0.3 }, F: FL(11, 3.2, 0.55, 0.85, 0.15, 1.2), stand: -0.05, where: 'Skimming low over the open sea, gliding round Whalebone, and rafting on calm water.',
    facts: ['Shearwaters glide so close to the waves that a wingtip seems to cut the water.', 'They come ashore only at night, to burrows, to escape gulls.'] },
  { id: 'petrel', kit: 'sea', name: "Wilson's storm petrel", latin: 'Oceanites oceanicus', call: null, pal: ['#28252a', '#2a272c', '#1c1a1e', '#111111', '#28252a', '#111111'],
    sh: { s: 0.36, span: 0.95, leg: 1.3, tail: 0.9 }, F: FL(6, 6, 0.7, 0.35, 0.2, 2.4), stand: -0.05, where: 'Pattering on the water in open sea, often in a boat\'s wake.',
    facts: ['Storm petrels hover with their feet pattering on the water, as if walking on it.', 'One of the most numerous birds on Earth, and smaller than a sparrow in weight.'] },
  { id: 'albatross', kit: 'sea', name: 'Wandering albatross', latin: 'Diomedea exulans', call: null, pal: ['#f8f8f6', '#ecece8', '#2e2e34', '#f0b0a0', '#f8f8f6', '#e8b0a8'],
    sh: { s: 1.85, span: 1.75, chord: 0.7, beak: 1.35 }, F: FL(13, 1.2, 0.35, 1, 0.25, 0.45, 2.6), stand: -0.1, vagrant: true, rarity: 'rare', where: 'A bird of the cold southern ocean. A great gale can carry one north, to glide over the cool water round Stillwater Rock.',
    facts: ['The widest wings of any living bird: over three metres tip to tip.', 'Albatross ride the wind over the waves for hours without a single wingbeat.', 'They need a running start into the wind to take off.'] },
  { id: 'skua', kit: 'sea', name: 'Great skua', latin: 'Stercorarius skua', call: 'skua', pal: ['#6b5440', '#5a4534', '#3a2c22', '#2a2a2a', '#5e4a38', '#2a2a2a'],
    sh: { s: 1.1, span: 0.95, beak: 0.9, neck: 0.9 }, F: FL(10, 2.8, 0.7, 0.4, 0.4, 1.4), stand: -0.15, vagrant: true, rarity: 'rare', where: 'A northern bird that wanders far. After a storm one may turn up chasing the boobies over the cool water at Stillwater Rock.',
    facts: ['Skuas chase other seabirds until they drop or cough up their fish.', 'They dive at the heads of anyone who walks near their nest.'] },
  { id: 'frigate', kit: 'sea', name: 'Magnificent frigatebird', latin: 'Fregata magnificens', call: null, pal: ['#1d1d24', '#26262e', '#141418', '#8a8e96', '#1d1d24', '#2a2a30'],
    sh: { s: 1.35, span: 1.6, chord: 0.75, beak: 1.5, neck: 0.8, tail: 1.8, fork: 0.9, droop: 0.35, leg: 0.6 }, F: FL(9, 1.4, 0.5, 0.99, 0.9, 0.5), stand: -0.1, where: 'High over the boat at sea, over Palm Ring and Emberpeak, and patrolling round Whalebone.',
    facts: ['Frigatebirds cannot swim or take off from water; they steal food from other birds or snatch it from the surface.', 'They can stay in the air for weeks, gliding on thermals.'] },
  // ---- heavy-bodied divers (kit 'dive')
  { id: 'booby', kit: 'dive', name: 'Brown booby', latin: 'Sula leucogaster', call: null, pal: ['#f2efe6', '#6b4a32', '#4b3424', '#d9c24a', '#6b4a32', '#d9c24a'],
    sh: { s: 1.15, span: 1.05, beak: 1.2, tail: 1.3 }, F: FL(11, 3, 0.7, 0.45, 0.3, 1.1), stand: -0.3, where: 'Following the bow of your boat at sea; nesting on the ledges of Stillwater Rock and diving off Emberpeak.',
    facts: ['Boobies ride the air beside a boat\'s bow and dive on the flying fish it scares up.', 'Sailors named them for how tame they were on land.'] },
  { id: 'gannet', kit: 'dive', name: 'Northern gannet', latin: 'Morus bassanus', call: 'gannet', pal: ['#f7f6f0', '#f1efe8', '#1c1c20', '#9fb2c0', '#efd890', '#3a3a40'],
    sh: { s: 1.3, span: 1.08, beak: 1.15, tail: 1.2 }, F: FL(12, 2.8, 0.7, 0.55, 0.25, 1.0), stand: -0.35, vagrant: true, rarity: 'rare', where: 'A cold-water cousin of the boobies. Storm-blown birds sometimes plunge-dive off Stillwater Rock.',
    facts: ['Gannets hit the water at nearly 90 km/h, wings folded back like an arrow.', 'Air sacs under the skin cushion the impact.'] },
  { id: 'cormorant', kit: 'dive', name: 'Great cormorant', latin: 'Phalacrocorax carbo', call: null, pal: ['#1c1d22', '#2b2a24', '#15161a', '#c8a050', '#1c1d22', '#1c1d22'],
    sh: { s: 1.15, span: 0.9, neck: 1.45, leg: 0.6, droop: 0.25 }, F: FL(11, 4, 0.7, 0.1, 0.1, 1.2, 1.2), stand: -0.75, where: 'A cold-water bird. A storm-blown one dries its wings on the rocks of Stillwater Rock and dives in the cool water below it.',
    facts: ['Cormorant feathers soak through, so they sink easily to hunt; afterwards they hang their wings out to dry.', 'They chase fish underwater with their feet.'] },
  { id: 'pelican', kit: 'dive', name: 'Brown pelican', latin: 'Pelecanus occidentalis', call: null, pal: ['#8d8a82', '#7b7368', '#3a3632', '#d9a55a', '#f1e6c0', '#3a3632'],
    sh: { s: 1.6, span: 1.15, beak: 3.2, neck: 1.25, leg: 0.75, depth: 1.6 }, F: FL(8, 1.6, 0.6, 0.7, 0.3, 0.8, 1.0), stand: -0.3, where: 'On the lighthouse ruin of Lantern Cays, and diving along its sandbar.',
    facts: ['The pouch can hold three times as much as the stomach.', 'Pelicans glide in lines just above the waves, riding the air the swell pushes up.'] },
  { id: 'puffin', kit: 'dive', name: 'Atlantic puffin', latin: 'Fratercula arctica', call: 'puffin', pal: ['#f6f4f0', '#18181c', '#121214', '#e8602a', '#e8e6e2', '#f08a3a'],
    sh: { s: 0.55, span: 0.62, chord: 0.9, beak: 1.05, depth: 2.6, fat: 1.35, leg: 0.55, neck: 0.7 }, F: FL(14, 7, 0.75, 0.05, 0.05, 1.6, 0.9), stand: -0.95, north: true, where: 'Not in the warm home sea: puffins nest on cold northern coasts. A storm-blown one rides the cool water round Stillwater Rock.',
    facts: ['A puffin can carry a dozen small fish crosswise in its bill.', 'They beat their wings up to 400 times a minute.'] },
  { id: 'guillemot', kit: 'dive', name: 'Common guillemot', latin: 'Uria aalge', call: 'guillemot', pal: ['#f4f2ee', '#3a3630', '#2a2622', '#1a1a1a', '#3a3630', '#2a2622'],
    sh: { s: 0.75, span: 0.68, chord: 0.9, beak: 1.2, fat: 1.25, leg: 0.5, neck: 0.85 }, F: FL(14, 6, 0.7, 0.05, 0.05, 1.4, 0.9), stand: -0.95, north: true, where: 'Not in the warm home sea: guillemots nest on cold northern cliffs. A storm-blown one sits on the cool water round Stillwater Rock.',
    facts: ['Guillemots nest on bare rock ledges; their pointed eggs roll in a circle instead of off the edge.', 'The chicks jump off the cliff before they can fly.'] },
  // ---- land birds (kit 'land')
  { id: 'macaw', kit: 'land', name: 'Scarlet macaw', latin: 'Ara macao', call: 'macaw', pal: ['#d82a20', '#2a6ad8', '#1e3a9a', '#f2eee6', '#d82a20', '#5a5a5a'],
    sh: { s: 0.95, tail: 2.6, beak: 1.2, depth: 1.8, droop: 0.7, fork: -0.4 }, F: FL(11, 4, 0.75, 0.1, 0.1, 1.3), stand: -0.6, where: 'In noisy pairs over the forests of Emberpeak.',
    facts: ['Macaws pair for life and fly wingtip to wingtip with their mate.', 'They eat clay from riverbanks to settle their stomachs.'] },
  { id: 'amazon', kit: 'land', name: 'Orange-winged amazon', latin: 'Amazona amazonica', call: 'parrot', pal: ['#3aa03a', '#2e8a30', '#1e5a9a', '#d8c8a0', '#e8d040', '#7a7a6a'],
    sh: { s: 0.62, tail: 1.1, beak: 1, depth: 1.6, droop: 0.5 }, F: FL(12, 5, 0.6, 0.05, 0.05, 1.5), stand: -0.6, where: 'In chattering flocks in the palms of Emberpeak.',
    facts: ['Amazon parrots fly with quick shallow wingbeats, never gliding.', 'Flocks roost together and call loudly at dawn and dusk.'] },
  { id: 'hawk', kit: 'land', name: 'Red-tailed hawk', latin: 'Buteo jamaicensis', call: 'hawk', pal: ['#e8dcc0', '#7a5a3a', '#3e2c1e', '#3a3a3a', '#8a6a4a', '#e8c040'],
    sh: { s: 1.15, span: 1.05, chord: 1.2, beak: 0.7, neck: 0.8, tail: 1.1 }, F: FL(8, 2.4, 0.7, 0.92, 0.15, 0.8), stand: -0.5, where: 'Circling on the warm air rising off the slopes of Emberpeak.',
    facts: ['Hawks circle inside rising columns of warm air to climb without flapping.', 'Its scream is the sound films use for every bird of prey.'] },
  { id: 'peregrine', kit: 'land', name: 'Peregrine falcon', latin: 'Falco peregrinus', call: 'falcon', pal: ['#e8e4dc', '#4a5260', '#2a2e36', '#f0c040', '#2a2e36', '#f0c040'],
    sh: { s: 0.9, span: 1, chord: 0.8, beak: 0.6, neck: 0.75, tail: 1 }, F: FL(13, 3.6, 0.65, 0.6, 0.2, 1.1), stand: -0.55, where: 'High over the cliffs of Gullhaven, stooping on the kittiwakes.',
    facts: ['In a stoop the peregrine is the fastest animal alive, over 300 km/h.', 'It strikes other birds in mid-air.'] },
  { id: 'swift', kit: 'land', name: 'White-collared swift', latin: 'Streptoprocne zonaris', call: 'swift', pal: ['#1e1e22', '#24242a', '#18181c', '#111111', '#1e1e22', '#111111'],
    sh: { s: 0.5, span: 1.3, chord: 0.55, beak: 0.3, neck: 0.5, tail: 0.8, fork: 0.6, leg: 0.4 }, F: FL(17, 7, 0.5, 0.55, 0.1, 2.6), stand: -0.3, where: 'Racing in screaming flocks round the cone of Emberpeak.',
    facts: ['Swifts eat, drink and even sleep on the wing.', 'They nest behind waterfalls and in cracks of volcanic rock.'] },
  { id: 'kingfisher', kit: 'land', name: 'Collared kingfisher', latin: 'Todiramphus chloris', call: 'kingfisher', pal: ['#f4f2ea', '#2aa0c8', '#1a6a9a', '#202020', '#2a90c0', '#3a3a3a'],
    sh: { s: 0.45, span: 0.75, beak: 1.8, depth: 1.3, fat: 1.15, neck: 0.6, tail: 0.8 }, F: FL(10, 9, 0.7, 0.05, 0.05, 2.2), stand: -0.5, where: 'Watching the channels from mangrove branches in the Tangle Isles.',
    facts: ['A kingfisher hovers, then dives and comes back to its perch to beat the fish on a branch.', 'Its call is a loud rattling laugh.'] },
  // ---- waders (kit 'wader', heron scale)
  { id: 'heron', kit: 'wader', name: 'Great blue heron', latin: 'Ardea herodias', call: 'heron', pal: ['#8a96a6', '#6f7c8e', '#2e3440', '#e0b840', '#dfe3e6', '#6b6450'],
    sh: { s: 1.05 }, F: FL(6, 1.6, 0.85, 0.2, 0.1, 1.0), stand: 0, where: 'Stalking the shallows of Driftwood Key and the Tangle Isles.',
    facts: ['Herons stand still for minutes, then stab faster than you can see.', 'They fly with the neck folded back in an S.'] },
  { id: 'egret', kit: 'wader', name: 'Great egret', latin: 'Ardea alba', call: 'heron', pal: ['#fbfbf8', '#f3f3ee', '#eaeae4', '#f2c230', '#fbfbf8', '#1c1c1c'],
    sh: { s: 0.82 }, F: FL(6.5, 1.9, 0.85, 0.2, 0.1, 1.1), stand: 0, where: 'In the mangrove shallows of the Tangle Isles; roosting in the trees at dusk.',
    facts: ['Egrets were nearly hunted out for their lace-like breeding plumes.', 'At dusk they gather in white crowds in the treetops.'] },
  { id: 'ibis', kit: 'wader', name: 'Scarlet ibis', latin: 'Eudocimus ruber', call: null, pal: ['#e8402a', '#e04a30', '#1a1a1a', '#3a2a2a', '#e8402a', '#d84a3a'],
    sh: { s: 0.62, beak: 1.2, neck: 0.7, leg: 0.7, droop: 1.1 }, F: FL(9, 3, 0.8, 0.3, 0.2, 1.4), stand: 0, where: 'Probing the mud in flocks in the Tangle Isles.',
    facts: ['The red comes from the shrimp and crabs it eats.', 'Its long curved bill feels for food deep in the mud.'] },
  { id: 'spoonbill', kit: 'wader', name: 'Roseate spoonbill', latin: 'Platalea ajaja', call: null, pal: ['#f4a8b8', '#e87090', '#c0405a', '#b8b090', '#f2ece6', '#a04050'],
    sh: { s: 0.75, beak: 1.1, neck: 0.8, leg: 0.8, spoon: 1, depth: 0.8 }, F: FL(8, 2.4, 0.8, 0.3, 0.2, 1.2), stand: 0, where: 'Sweeping the shallows of the Tangle Isles.',
    facts: ['A spoonbill sweeps its open bill from side to side and snaps it shut on anything it touches.', 'Like the ibis, it gets its pink from what it eats.'] },
  { id: 'sanderling', kit: 'wader', name: 'Sanderling', latin: 'Calidris alba', call: 'peep', pal: ['#f6f4ee', '#b8b0a2', '#4a4440', '#1a1a1a', '#d8d2c6', '#1a1a1a'],
    sh: { s: 0.22, leg: 0.38, neck: 0.35, beak: 0.9 }, F: FL(9, 6, 0.9, 0.1, 0.1, 3), stand: 0, where: 'Running the waterline on the beaches of Driftwood Key.',
    facts: ['Sanderlings chase each wave out and run back up the beach ahead of the next.', 'They breed in the high Arctic and winter on tropical beaches.'] },
  { id: 'plover', kit: 'wader', name: "Wilson's plover", latin: 'Charadrius wilsonia', call: 'peep', pal: ['#f6f2e6', '#cbb48c', '#7a6a52', '#1a1a1a', '#e2d6ba', '#d8b890'],
    sh: { s: 0.24, leg: 0.3, neck: 0.35, beak: 0.55, depth: 1.3 }, F: FL(9, 6, 0.9, 0.1, 0.1, 3), stand: 0, where: 'On the sand of Lantern Cays.',
    facts: ['Plovers run, stop, and look: they hunt by sight, not by feel.', 'A parent fakes a broken wing to lead you away from its eggs.'] },
  { id: 'oystercatcher', kit: 'wader', name: 'American oystercatcher', latin: 'Haematopus palliatus', call: 'piper', pal: ['#f6f4ee', '#4a3e34', '#1c1a18', '#e8502a', '#1c1a18', '#e8c8a8'],
    sh: { s: 0.4, leg: 0.45, neck: 0.45, beak: 1.4, depth: 1.25 }, F: FL(10, 4.5, 0.85, 0.15, 0.1, 2), stand: 0, where: 'In loud pairs on the wet sand of Lantern Cays.',
    facts: ['Its blade-like bill snips open mussels and oysters.', 'Pairs pipe loudly together, heads down, to defend their beach.'] },
  // ---- warm-sea birds added for birding (Phase 6 wave 2, agent birding): the same kits, new shapes and palettes
  { id: 'redfoot', kit: 'dive', name: 'Red-footed booby', latin: 'Sula sula', call: null, pal: ['#f4f2ec', '#efede6', '#1e1e22', '#9fb8d0', '#f4f2ec', '#e8302a'],
    sh: { s: 1.0, span: 1.05, beak: 1.1, tail: 1.3 }, F: FL(11, 3, 0.7, 0.5, 0.3, 1.1), stand: -0.3, where: 'Roosting in the palms of Palm Ring; riding beside boats far out at sea.',
    facts: ['The smallest booby, and the only one that nests in trees, gripping the branches with its red webbed feet.', 'Red-footed boobies often land on a ship\'s rigging and ride along, sometimes for days.'] },
  { id: 'masked', kit: 'dive', name: 'Masked booby', latin: 'Sula dactylatra', call: null, pal: ['#fbfbf8', '#f4f4f0', '#1a1a1c', '#f0d040', '#fbfbf8', '#6a6a5a'],
    sh: { s: 1.25, span: 1.1, beak: 1.2, tail: 1.2 }, F: FL(12, 2.8, 0.7, 0.55, 0.3, 1.0), stand: -0.3, where: 'Nesting on the open ground of Whalebone and the sand of Lantern Cays; plunge-diving over bait at sea.',
    facts: ['The largest booby: white, with black flight feathers and a dark mask round the eyes and bill.', 'It lays two eggs, but the first chick to hatch pushes the other out of the nest.'] },
  { id: 'redtropic', kit: 'sea', name: 'Red-billed tropicbird', latin: 'Phaethon aethereus', call: 'tropic', rarity: 'uncommon', pal: ['#fbfbf8', '#e6e6e0', '#1c1c1e', '#e02a1a', '#fbfbf8', '#b0b8c0'],
    sh: { s: 0.9, span: 1.05, fat: 1.08, streamer: 1.2 }, F: FL(8, 3.4, 0.7, 0.3, 0.3, 1.2), stand: -0.1, where: 'Wheeling off the cliffs of Gullhaven and Emberpeak, where it nests in cracks in the rock.',
    facts: ['Its back is finely barred black and white, and its bill is bright red.', 'Its legs are set so far back that it cannot walk: it shuffles to its nest on its belly.'] },
  { id: 'laughing', kit: 'sea', name: 'Laughing gull', latin: 'Leucophaeus atricilla', call: 'laugh', pal: ['#f4f4f0', '#5a6068', '#18181a', '#9a2a2a', '#1c1c20', '#7a2a2a'],
    sh: { s: 0.85, span: 1.05, beak: 0.9 }, F: FL(9, 2.8, 0.75, 0.5, 0.55, 1.4), stand: -0.12, where: 'Round Gullhaven harbour and the boats coming in; on the beaches of Driftwood Key.',
    facts: ['Named for its call, a long laughing ha-ha-ha-ha.', 'It waits beside a diving pelican and snatches fish from the pouch as it surfaces.', 'The black hood is worn only in the nesting season.'] },
  { id: 'royaltern', kit: 'sea', name: 'Royal tern', latin: 'Thalasseus maximus', call: 'royal', pal: ['#f8f8f4', '#c8d0d6', '#6b7278', '#f07a20', '#1e1e22', '#1a1a1a'],
    sh: { s: 0.95, span: 1.1, beak: 1.25, neck: 0.9, leg: 0.5, tail: 1.2, fork: 0.55 }, F: FL(8.5, 2.8, 0.8, 0.3, 0.4, 1.6), stand: -0.1, where: 'Resting in crowds on the sandbar of Lantern Cays; diving along the beaches.',
    facts: ['A big tern with a shaggy black crest and a bill the colour of a carrot.', 'Royal terns nest so close together that each pair has only a bill\'s reach of sand.'] },
  { id: 'bridled', kit: 'sea', name: 'Bridled tern', latin: 'Onychoprion anaethetus', call: 'sooty', rarity: 'uncommon', pal: ['#f6f6f2', '#5a5e66', '#2a2c30', '#141414', '#1c1d20', '#1a1a1a'],
    sh: { s: 0.7, span: 1.15, beak: 1, neck: 0.9, leg: 0.5, tail: 1.5, fork: 0.8 }, F: FL(8.5, 2.9, 0.8, 0.4, 0.45, 1.6), stand: -0.1, where: 'Over bait fish far out at sea, and resting on floating weed and driftwood.',
    facts: ['Like the sooty tern but smaller and paler on the back, with a white line over the eye like a bridle.', 'It rests on floating wood and weed far from any land.'] },
  { id: 'audubon', kit: 'sea', name: "Audubon's shearwater", latin: 'Puffinus lherminieri', call: null, pal: ['#f2f0ec', '#2c2c32', '#1e1e22', '#3a3a40', '#2c2c32', '#d8c8c8'],
    sh: { s: 0.6, span: 1.1, chord: 0.8, tail: 0.9 }, F: FL(10, 4.5, 0.6, 0.6, 0.15, 1.4), stand: -0.05, where: 'In rafts on calm water out at sea, and flying fast and low between the islands.',
    facts: ['A small black-and-white shearwater that flaps more than it glides.', 'It nests in rock crevices and comes and goes only in the dark.'] },
  { id: 'flamingo', kit: 'wader', name: 'American flamingo', latin: 'Phoenicopterus ruber', call: 'flamingo', rarity: 'uncommon', pal: ['#f4907e', '#f06e5e', '#151515', '#3a2a2a', '#f4907e', '#e86a70'],
    sh: { s: 1.2, leg: 1.4, neck: 1.35, beak: 0.7, droop: 1.3, depth: 1.7 }, F: FL(12, 2.6, 0.8, 0.15, 0.1, 1.0, 1.4), stand: 0, where: 'In pink crowds in the shallow lagoon of Palm Ring and on the salt flats of the Tangle Isles.',
    facts: ['A flamingo feeds with its head upside down, sieving shrimp and algae through its bill.', 'The pink comes from what it eats: the chicks are grey.', 'It runs across the water to take off, then flies with neck and legs stretched out.'] },
  { id: 'reddish', kit: 'wader', name: 'Reddish egret', latin: 'Egretta rufescens', call: 'heron', rarity: 'uncommon', pal: ['#7a8a9a', '#6e7e8e', '#4a5866', '#e890a0', '#b8704e', '#2a3a4a'],
    sh: { s: 0.8, beak: 1.05 }, F: FL(6.5, 2, 0.85, 0.2, 0.1, 1.1), stand: 0, where: 'Dashing about the shallows of Lantern Cays and Driftwood Key.',
    facts: ['It hunts like a dancer: running, stumbling and spinning, with its wings raised to shade the water.', 'Its shaggy head and neck are rust red.'] },
  { id: 'tricolor', kit: 'wader', name: 'Tricolored heron', latin: 'Egretta tricolor', call: 'heron', pal: ['#f2efe8', '#4e5e7a', '#2e3a50', '#e0c060', '#4e5e7a', '#d8c050'],
    sh: { s: 0.72, beak: 1.15, neck: 1.1 }, F: FL(6.5, 2, 0.85, 0.2, 0.1, 1.1), stand: 0, where: 'Wading the mangrove channels of the Tangle Isles.',
    facts: ['A slender slate-blue heron with a white belly.', 'It often wades belly deep, deeper than other herons its size.'] },
  { id: 'greenheron', kit: 'wader', name: 'Green heron', latin: 'Butorides virescens', call: 'skeow', pal: ['#7a4a3a', '#3e5a48', '#24342a', '#3a3a30', '#2a3a30', '#e8b030'],
    sh: { s: 0.45, beak: 1.05, neck: 0.55, leg: 0.55 }, F: FL(7, 3, 0.85, 0.15, 0.1, 1.4), stand: 0, where: 'Crouched on the mangrove roots over the water in the Tangle Isles.',
    facts: ['One of the few birds that uses bait: it drops an insect or a crumb on the water and waits for a fish to rise.', 'It hunches with its neck pulled in and looks much smaller than it is.'] },
  { id: 'nightheron', kit: 'wader', name: 'Yellow-crowned night heron', latin: 'Nyctanassa violacea', call: 'quok', rarity: 'uncommon', pal: ['#8a96a6', '#5e6a78', '#2e3440', '#1e1e22', '#ecece4', '#d8c050'],
    sh: { s: 0.7, beak: 0.85, neck: 0.7, leg: 0.75, depth: 1.4 }, F: FL(6, 2, 0.85, 0.2, 0.1, 1.0), stand: 0, where: 'Hunting crabs on the mud of the Tangle Isles and Driftwood Key from dusk through the night.',
    facts: ['It hunts mostly at night and spends the day hunched in the mangroves.', 'Crabs are nearly all it eats; small ones go down whole.'] },
  { id: 'stilt', kit: 'wader', name: 'Black-necked stilt', latin: 'Himantopus mexicanus', call: 'yip', pal: ['#fbfbf8', '#18181c', '#111114', '#141414', '#18181c', '#f06a8a'],
    sh: { s: 0.42, leg: 1.35, neck: 0.7, beak: 1.1 }, F: FL(9, 4, 0.85, 0.15, 0.1, 2), stand: 0, where: 'In noisy groups at the edges of the Palm Ring lagoon.',
    facts: ['For its size it has longer legs than any other bird but the flamingo.', 'A pair yaps and circles over anyone who comes near the nest.'] },
  { id: 'turnstone', kit: 'wader', name: 'Ruddy turnstone', latin: 'Arenaria interpres', call: 'rattle', pal: ['#f4f2ec', '#a85a30', '#2a2420', '#1a1a1a', '#f0ece4', '#f08a30'],
    sh: { s: 0.25, leg: 0.3, neck: 0.35, beak: 0.6, depth: 1.1 }, F: FL(9, 6, 0.9, 0.1, 0.1, 3), stand: 0, where: 'Flipping stones and weed on the rocky shores of Driftwood Key and Lantern Cays.',
    facts: ['It flips over pebbles, shells and seaweed with its short bill to find what hides beneath.', 'Turnstones fly here from the Arctic and wander the tideline all winter.'] },
  { id: 'whimbrel', kit: 'wader', name: 'Whimbrel', latin: 'Numenius phaeopus', call: 'whimbrel', pal: ['#c8b496', '#8a7458', '#4a3a2a', '#2a2420', '#b8a488', '#5a6a6a'],
    sh: { s: 0.48, leg: 0.6, neck: 0.55, beak: 1.5, droop: 1.0 }, F: FL(11, 4, 0.85, 0.15, 0.1, 1.8), stand: 0, where: 'Probing the beaches and mud of Lantern Cays and the Tangle Isles.',
    facts: ['Its long down-curved bill pulls crabs out of their burrows.', 'Its call is a quick run of seven whistles, all on one note.'] },
  { id: 'osprey', kit: 'land', name: 'Osprey', latin: 'Pandion haliaetus', call: 'osprey', rarity: 'uncommon', pal: ['#f6f4ee', '#4a3a2c', '#2a2018', '#1e1e22', '#f6f4ee', '#b8c0c0'],
    sh: { s: 1.25, span: 1.25, chord: 0.9, beak: 0.7, neck: 0.8 }, F: FL(9, 2.4, 0.7, 0.6, 0.55, 1.0), stand: -0.5, where: 'Hovering over the Palm Ring lagoon and the channels of the Tangle Isles: anywhere it can fish.',
    facts: ['The osprey dives feet first and grips the fish with spiny soles and a toe that turns backwards.', 'It carries a fish head first, to cut through the air.'] },
  { id: 'kestrel', kit: 'land', name: 'American kestrel', latin: 'Falco sparverius', call: 'killy', pal: ['#e8d8c0', '#b05a30', '#3a4a6a', '#e8c040', '#c8c0b8', '#e8c040'],
    sh: { s: 0.55, span: 1.0, chord: 0.8, beak: 0.55, neck: 0.7, tail: 1.2 }, F: FL(10, 4, 0.7, 0.3, 0.2, 1.6), stand: -0.5, where: 'Hovering over the grass of Driftwood Key and the lower slopes of Emberpeak.',
    facts: ['The smallest falcon: it hangs on quick wingbeats in one spot, watching the grass below.', 'It eats lizards, grasshoppers and the odd mouse.'] },
  { id: 'hermit', kit: 'land', name: 'Rufous-breasted hermit', latin: 'Glaucis hirsutus', call: 'hum', pal: ['#b8683a', '#4a6a40', '#2a3a28', '#1a1a1a', '#5a6a48', '#3a2a20'],
    sh: { s: 0.15, span: 0.9, chord: 0.8, beak: 1.8, droop: 0.6, depth: 0.6, neck: 0.6, tail: 1.0 }, F: FL(9, 28, 0.8, 0, 0, 3), stand: -0.4, where: '', facts: [] },
  { id: 'emerald', kit: 'land', name: 'Puerto Rican emerald', latin: 'Riccordia maugaeus', call: 'hum', pal: ['#2e9a5a', '#2a7a48', '#1a3a2a', '#1a1a1a', '#34a060', '#2a2a2a'],
    sh: { s: 0.12, span: 0.9, chord: 0.8, beak: 1.2, depth: 0.6, neck: 0.6, tail: 1.0, fork: 0.5 }, F: FL(9, 32, 0.8, 0, 0, 3), stand: -0.4, where: '', facts: [] },
  { id: 'bananaquit', kit: 'land', name: 'Bananaquit', latin: 'Coereba flaveola', call: 'quit', pal: ['#f0d020', '#3a3a3e', '#2a2a2e', '#1a1a1a', '#2a2a2e', '#4a4a4a'],
    sh: { s: 0.2, span: 0.85, beak: 0.9, droop: 0.4, tail: 0.8 }, F: FL(8, 14, 0.75, 0.05, 0.05, 2.4), stand: -0.45, where: 'In the gardens of Gullhaven and the scrub of Emberpeak, wherever there are flowers.',
    facts: ['It pierces the base of a flower to take the nectar without carrying any pollen away.', 'Bold and quick, it will come to a dish of sugar on a table.'] },
  { id: 'warbler', kit: 'land', name: 'Yellow warbler', latin: 'Setophaga petechia', call: 'sweet', pal: ['#f2e040', '#d8c830', '#8a8a30', '#3a3a30', '#c0602a', '#9a8a6a'],
    sh: { s: 0.19, span: 0.85, beak: 0.6, tail: 0.9 }, F: FL(8, 15, 0.75, 0.05, 0.05, 2.4), stand: -0.45, where: 'Flitting through the mangroves of the Tangle Isles and the shrubs of Driftwood Key.',
    facts: ['The warblers of the mangroves have a rust-red head on a bright yellow body.', 'Its song is a quick sweet-sweet-sweet, little more sweet.'] },
  { id: 'kiskadee', kit: 'land', name: 'Great kiskadee', latin: 'Pitangus sulphuratus', call: 'kiskadee', pal: ['#f2d020', '#8a6a3a', '#5a4a2a', '#1a1a1a', '#f4f2ec', '#3a3a3a'],
    sh: { s: 0.42, span: 0.9, beak: 1.3, depth: 1.1, fat: 1.1 }, F: FL(9, 8, 0.7, 0.1, 0.05, 2), stand: -0.5, where: 'On branches over the water in the Tangle Isles and round Gullhaven harbour.',
    facts: ['It shouts its own name: kis-ka-dee.', 'A flycatcher that also dives into the water for small fish, like a kingfisher.'] },
  { id: 'ani', kit: 'land', name: 'Smooth-billed ani', latin: 'Crotophaga ani', call: 'ani', pal: ['#141418', '#18181c', '#101014', '#141414', '#141418', '#202020'],
    sh: { s: 0.65, span: 0.85, beak: 1.2, depth: 2.2, tail: 1.8, fork: -0.3 }, F: FL(7, 5, 0.7, 0.35, 0.1, 1.2), stand: -0.45, where: 'In straggling black flocks in the scrub of Driftwood Key and Emberpeak.',
    facts: ['A cuckoo that lives in groups: several females lay in one shared nest and all of them raise the young.', 'It has a tall arched bill and a long floppy tail.'] },
  { id: 'wcpigeon', kit: 'land', name: 'White-crowned pigeon', latin: 'Patagioenas leucocephala', call: 'coo', pal: ['#4a5060', '#3e4454', '#2a2e38', '#b84a5a', '#f4f4f0', '#b84a5a'],
    sh: { s: 0.75, span: 1.0, beak: 0.6, fat: 1.1 }, F: FL(15, 5, 0.6, 0.15, 0.1, 1.4), stand: -0.4, where: 'Roosting in the mangroves of the Tangle Isles; flying out at dawn to the fruit trees of the other islands.',
    facts: ['It nests in mangroves and flies far each day to fruiting trees, fast and low over the sea.', 'Its call is a deep who-took-two.'] },
  { id: 'zenaida', kit: 'land', name: 'Zenaida dove', latin: 'Zenaida aurita', call: 'coo', pal: ['#b08a70', '#8a6a52', '#3a3a3e', '#1a1a1a', '#a07e68', '#c04a5a'],
    sh: { s: 0.55, span: 0.95, beak: 0.55, fat: 1.1, tail: 1.0 }, F: FL(13, 6, 0.6, 0.15, 0.1, 1.5), stand: -0.4, where: '', facts: [] },
  { id: 'cuckoo', kit: 'land', name: 'Mangrove cuckoo', latin: 'Coccyzus minor', call: 'gawk', pal: ['#e0c49a', '#7a6a52', '#4a3e30', '#2a2a2a', '#6a5e4a', '#4a4a4a'],
    sh: { s: 0.5, span: 0.85, beak: 1.0, droop: 0.3, tail: 2.0, fork: -0.3 }, F: FL(8, 6, 0.7, 0.2, 0.1, 1.3), stand: -0.45, where: '', facts: [] },
  { id: 'honeycreeper', kit: 'land', name: 'Green honeycreeper', latin: 'Chlorophanes spiza', call: 'chip', pal: ['#3ab07a', '#2e9a6a', '#1e5a40', '#e8c020', '#141418', '#3a3a3a'],
    sh: { s: 0.22, span: 0.85, beak: 0.8, droop: 0.2, tail: 0.85 }, F: FL(8, 13, 0.75, 0.05, 0.05, 2.4), stand: -0.45, where: '', facts: [] },
  { id: 'woodpecker', kit: 'land', name: 'Puerto Rican woodpecker', latin: 'Melanerpes portoricensis', call: 'churr', pal: ['#c03a3a', '#18181c', '#101014', '#2a2a2a', '#1c1c20', '#3a3a3a'],
    sh: { s: 0.45, span: 0.9, beak: 1.0, depth: 1.0, tail: 0.9, fork: -0.2 }, F: FL(8, 7, 0.75, 0.25, 0.1, 1.4), stand: -0.45, where: '', facts: [] },
  { id: 'caracara', kit: 'land', name: 'Crested caracara', latin: 'Caracara plancus', call: 'caracara', pal: ['#f0ebe0', '#2a2420', '#18140f', '#e07a30', '#f0ebe0', '#e8c040'],
    sh: { s: 1.1, span: 1.05, chord: 1.1, beak: 0.85, neck: 1.0, tail: 1.1 }, F: FL(9, 2.6, 0.7, 0.7, 0.2, 0.9), stand: -0.5, where: '', facts: [] },
  { id: 'sandwich', kit: 'sea', name: 'Sandwich tern', latin: 'Thalasseus sandvicensis', call: 'tern', pal: ['#f8f8f4', '#d0d8de', '#6b7278', '#1e1e22', '#1e1e22', '#1a1a1a'],
    sh: { s: 0.82, span: 1.12, beak: 1.2, neck: 0.9, leg: 0.5, tail: 1.2, fork: 0.5 }, F: FL(8.5, 2.9, 0.82, 0.28, 0.4, 1.7), stand: -0.1, where: '', facts: [] },
  { id: 'blacknoddy', kit: 'sea', name: 'Black noddy', latin: 'Anous minutus', call: 'noddy', pal: ['#26201c', '#1e1a16', '#141210', '#141414', '#e8e6e0', '#1a1a1a'],
    sh: { s: 0.7, span: 1.08, beak: 1.15, tail: 1.3, fork: 0.15, leg: 0.5 }, F: FL(8.5, 3.0, 0.8, 0.4, 0.4, 1.6), stand: -0.12, where: '', facts: [] },
  { id: 'littleblue', kit: 'wader', name: 'Little blue heron', latin: 'Egretta caerulea', call: 'heron', pal: ['#3e4a6a', '#34405e', '#232c44', '#7a8ab0', '#5a3e5a', '#3e4a3a'],
    sh: { s: 0.66, beak: 1.05, neck: 1.05 }, F: FL(6.5, 2.1, 0.85, 0.2, 0.1, 1.1), stand: 0, where: '', facts: [] },
  { id: 'woodstork', kit: 'wader', name: 'Wood stork', latin: 'Mycteria americana', call: 'clatter', pal: ['#f4f2ec', '#f0eee8', '#16161a', '#4a4038', '#5a5450', '#3a3632'],
    sh: { s: 1.15, beak: 1.3, depth: 1.4, droop: 0.3, neck: 0.95 }, F: FL(8, 1.8, 0.75, 0.6, 0.15, 0.9), stand: 0, where: '', facts: [] },
  // not listed in the encyclopedia
  { id: 'chick', kit: 'dive', hidden: true, name: 'Chick', latin: '', call: null, pal: ['#c8c4bc', '#b8b4ac', '#a8a49c', '#3a3a3a', '#d4d0c8', '#6a6660'],
    sh: { s: 0.34, span: 0.35, fat: 1.5, neck: 0.6, beak: 0.7, tail: 0.3 }, F: FL(4, 4, 0.5, 0, 0, 1), stand: -0.4, where: '', facts: [] },
  // ---- Phase 13 task 2.3: birds of the cold north only (`region`: placed by that region's life table, regions/north/life.js; kept
  // off BIRD_LIST, so the totals, the birding sets and the field notes are as before; one you have seen gets a page in the
  // life list, birding.js).
  // Appended after the chick so every other bird keeps its index (g) in the kits.
  { id: 'eider', kit: 'dive', region: 'north', grp: 'sea', name: 'Common eider', latin: 'Somateria mollissima', call: null, pal: ['#1e1f22', '#f0ede4', '#1a1a1c', '#8f9a7e', '#ece8dc', '#6e6c58'],
    sh: { s: 0.85, span: 0.72, chord: 0.95, beak: 0.95, depth: 1.7, fat: 1.45, leg: 0.42, neck: 0.72, tail: 0.7 }, F: FL(17, 5, 0.65, 0.05, 0.05, 1.1, 1.2), stand: -0.6,
    where: 'Rafting on the sea round the Skerries and off the fjord mouth in the cold north.',
    facts: ['The drake is black and white with a pale green nape; the duck is brown, barred like the weed.', 'Eiders dive for mussels and crabs and swallow them whole, shell and all.'] },
  { id: 'seaeagle', kit: 'land', region: 'north', grp: 'prey', name: 'White-tailed eagle', latin: 'Haliaeetus albicilla', call: null, pal: ['#5e4a36', '#4a3a2a', '#1e1a16', '#e8c040', '#c8b898', '#e8c040'],
    sh: { s: 2.0, span: 1.45, chord: 1.25, beak: 1.1, depth: 1.5, neck: 0.9, tail: 0.75, fork: -0.3 }, F: FL(10, 1.6, 0.5, 0.85, 0.3, 0.6, 1.5), stand: -0.5,
    where: 'Soaring over the walls of Longfjord in the cold north.',
    facts: ['Its broad, square wings are over two metres across; sailors call it the flying barn door.', 'It takes fish from the surface with its feet and will rob an otter or a gull of its catch.'] },
];
// The field notes (bird-notes.js, agent birding) give each species its name, Latin name, facts, where it lives and its rarity.
// The rare visitors (journal group 'rare') are storm-blown or escaped birds: never part of the regular island and sea flocks.
for (const b of BIRDS) {
  const N = BIRD_NOTES[b.id]; if (!N) continue;
  Object.assign(b, { name: N.name, latin: N.latin, facts: N.facts, where: N.where, rarity: N.rarity === 'vagrant' ? 'rare' : N.rarity, vagrant: N.grp === 'rare' });
  delete b.north;
}
const BY = Object.fromEntries(BIRDS.map((b, i) => [b.id, Object.assign(b, { g: i })]));
export const BIRD_BY_ID = BY;
/** Species shown in the encyclopedia. */
export const BIRD_LIST = BIRDS.filter((b) => !b.hidden && !b.region);   // (a region's own birds are not listed yet: Phase 13 task 2.3)

// ---------------------------------------------------------------------------------------------
// 3. Bodies, shader and kits
// ---------------------------------------------------------------------------------------------
// Roles (aP.z): 0 body, 1 wing (aP.y = position along the span 0..1), 2 neck, 3 head, 4 tail (aP.y = 1 at the fork notch),
// 5 leg (aP.y = gait phase), 6 the skin of body, neck and head in one (aP.y = how much it goes with the head), 7 foot, 8 beak, 9 tail streamer. Per instance: iA = (wing beat phase, beat amplitude, fold, glide
// bend), iB = (span, beak, neck, species), iC = (head pitch, leg phase, leg swing, tail yaw), iD = (leg tuck, landing flare,
// tail fan, spare). Per species (uniform arrays): uSA = (body width, tail length, fork, leg length), uSB = (wing chord,
// bill droop, bill depth, spoon), uSC = (streamer length, -, -, -).
const BIRD_GLSL = (far) => /* glsl */`
vec2 bdRot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
void bdAnim(inout vec3 p, inout vec3 n) {
  int sp = int(iB.w + 0.5);
  vec4 SA = uSA[sp];
  ${far ? 'vec4 SB = vec4(1.0, 0.0, 1.0, 0.0); vec4 SC = vec4(0.0);' : 'vec4 SB = uSB[sp]; vec4 SC = uSC[sp];'}
  float side = aP.x, k = aP.y; int role = int(aP.z + 0.5);
  if (role == 0) { vec3 q = p - uBodyC; q.xy *= SA.x; p = uBodyC + q; }
  else if (role == 1) {
    vec3 q = p - aQ; vec3 m = n;
    q.x *= iB.x; q.z *= SB.x;
    float ax = abs(q.x);
    ${far ? `q.y += iA.w * (0.2 * min(ax, 0.22) - 0.7 * max(ax - 0.22, 0.0));
    float fa = side * sin(iA.x - k * 0.9) * iA.y;` : `float wr = uWrist * iB.x, dn = sin(iA.x), up = max(cos(iA.x - 0.3), 0.0) * min(iA.y, 1.0), hand = smoothstep(-0.03, 0.05, ax - wr);
    q.y += iA.w * (0.2 * min(ax, wr) - 0.62 * max(ax - wr, 0.0));
    if (hand > 0.0) {   // the hand: it lags the arm, and on the way up it bends and draws back at the wrist
      vec3 w = vec3(side * wr, 0.0, 0.0), h = q - w, hn = m; float ha = side * ((sin(iA.x - 0.8) - dn) * 0.6 * iA.y - up * 0.55), hs = side * (up * 0.7 + iA.w * 0.22 + iA.z * 0.35);
      h.xy = bdRot(h.xy, ha); hn.xy = bdRot(hn.xy, ha); h.zx = bdRot(h.zx, hs); hn.zx = bdRot(hn.zx, hs); q = mix(q, w + h, hand); m = mix(m, hn, hand);
    }
    { float tw = (-cos(iA.x) * iA.y * 0.32 - iD.y * 0.35) * k; q.yz = bdRot(q.yz, tw); m.yz = bdRot(m.yz, tw); }   // the leading edge goes first; braking, the wing is cupped
    float fa = side * dn * iA.y;`}
    q.xy = bdRot(q.xy, fa); m.xy = bdRot(m.xy, fa);
    float fo = iA.z;
    float ya = side * (fo * 1.45 - iD.y * 0.45);
    q.zx = bdRot(q.zx, ya); m.zx = bdRot(m.zx, ya);
    q *= 1.0 - 0.42 * fo; q.y += fo * 0.02;
    p = aQ + q; n = m;
  } else if (role == 6) {   // one skin from the rump to the bill
    vec3 q = p - uBodyC; q.xy *= mix(SA.x, 1.0, k); p = uBodyC + q;
    q = p - uNeck + (iB.z - 1.0) * uHeadOff * k; float a = (iC.x + uDrop * iD.x) * k; q.yz = bdRot(q.yz, a); n.yz = bdRot(n.yz, a); p = uNeck + q;
  } else if (role == 2 || role == 3 || role == 8) {
    if (role == 8) {
      vec3 b = p - aQ; float t = clamp(b.z / uBeakL, 0.0, 1.0), th = mix(1.0, iB.y, 0.3);
      b.x *= th * mix(1.0, SB.z, 0.5) * (1.0 + SB.w * smoothstep(0.55, 1.0, t) * 3.0);
      b.y *= th * SB.z; b.z *= iB.y; b.y -= SB.y * t * t * uBeakL * iB.y * 0.8;
      p = aQ + b;
    }
    vec3 q = p - uNeck;
    if (role == 2) q.yz *= iB.z; else q += (iB.z - 1.0) * uHeadOff;
    float a = iC.x${far ? '' : ' + uDrop * iD.x'}; q.yz = bdRot(q.yz, a); n.yz = bdRot(n.yz, a);
    p = uNeck + q;
  } else if (role == 4 || role == 9) {
    vec3 q = p - aQ;
    if (role == 4) { q.z *= SA.y * (1.0 - SA.z * k); q.x *= 1.0 + iD.z * 0.9; }
    else { q.z *= SC.x; q.x *= step(0.01, SC.x); q.y *= step(0.01, SC.x); }
    q.zx = bdRot(q.zx, iC.w); n.zx = bdRot(n.zx, iC.w);
    p = aQ + q;
  } else if (role == 5 || role == 7) {
    vec3 q = p - aQ;
    if (role == 7) { vec2 an = vec2(-uHipY + 0.012, 0.02), f = bdRot(q.yz - an, 1.45 * iD.x + 0.5 * iD.y); q.yz = an + f; n.yz = bdRot(n.yz, 1.45 * iD.x); }   // the foot folds back along the leg in flight
    float a = sin(iC.y + k) * iC.z + iD.x * ${far ? '1.3' : '1.62'} - iD.y * 0.6;
    q.yz = bdRot(q.yz, a); n.yz = bdRot(n.yz, a);
    q.y *= SA.w;
    p = aQ + q;
  }
  p.y -= (1.0 - SA.w) * uHipY;
}`;

/** Bird body plans: 'sea' (gull-like, long wings), 'dive' (chunky, short wings), 'land' (compact, broad fingered wings),
 *  'wader' (heron: long legs and neck), 'far' (about 20 triangles, every species, for distant birds). */
function tailGeo(y, z0, w, len) {   // root left, root right, tip right, notch (k = 1), tip left
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, y, z0, w / 2, y, z0, w * 0.75, y, z0 - len, 0, y, z0 - len, -w * 0.75, y, z0 - len], 3));
  g.setIndex([0, 1, 3, 1, 2, 3, 0, 3, 4]);
  return g;
}
const WHITE_TAIL = new Set(['gull', 'kittiwake', 'laughing', 'gannet', 'seaeagle', 'tropicbird', 'redtropic', 'whitetern', 'tern', 'redfoot']);
const notchK = (z0, len) => (v) => (Math.abs(v.x) < 1e-4 && v.z < z0 - len * 0.5 ? 1 : 0);
function addWings(b, W, y, sh, fingers = 0) {
  const span = W[W.length - 1][0];
  for (const s of [-1, 1]) {
    for (let i = 0; i < W.length - 1; i++) {
      const [x0, l0, t0] = W[i], [x1, l1, t1] = W[i + 1];
      b.add(quad([s * x0, y, l0], [s * x1, y, l1], [s * x1, y, t1], [s * x0, y, t0]), null, { slot: i === W.length - 2 ? 2 : 1, role: 1, side: s, pivot: [s * sh[0], y, sh[1]], k: (v) => Math.abs(v.x) / span });
    }
    for (let f = 0; f < fingers; f++) {   // slotted primaries (hawks)
      const [x1, l1, t1] = W[W.length - 1], z = l1 - (l1 - t1) * (f + 0.5) / fingers, w = (l1 - t1) / fingers * 0.38;
      b.add(quad([s * x1, y, z + w], [s * (x1 + 0.1 - f * 0.012), y - 0.01, z + w * 0.6 - 0.01 * f], [s * (x1 + 0.1 - f * 0.012), y - 0.01, z - w * 0.6 - 0.01 * f], [s * x1, y, z - w]), null,
        { slot: 2, role: 1, side: s, pivot: [s * sh[0], y, sh[1]], k: 1 });
    }
  }
}

// ---- bodies up close: a skin from rump to bill, and wings with an arm, a wrist and a hand ----
/** One skin through stations [z, y, half width, up, down, k (0 body .. 1 head), z tilt of the ring], across the path they make. slot(k, up, z) */
function skin(b, S, slot, M = 10) {
  const pos = [], ks = new Map(), idx = [], n = S.length, key = (v) => `${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)}`, info = [];
  S.forEach(([z, y, w, up, dn, k], i) => {
    const a = S[Math.max(0, i - 1)], c = S[Math.min(n - 1, i + 1)], tz = c[0] - a[0], ty = c[1] - a[1], l = Math.hypot(tz, ty) || 1, ny = tz / l, nz = -ty / l;
    for (let j = 0; j < M; j++) { const t = TAU * j / M, s = Math.sin(t), e = s > 0 ? up : dn; pos.push(w * Math.cos(t), y + ny * e * s, z + nz * e * s); info.push([k, s, z, i]); }
  });
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j < M; j++) { const q = (j + 1) % M, A = i * M; idx.push(A + j, A + M + j, A + q, A + q, A + M + j, A + M + q); }
  for (const [i, d] of [[0, 0], [n - 1, 1]]) { const c = pos.length / 3; pos.push(0, S[i][1], S[i][0] + (d ? 0.4 : -0.4) * S[i][3]); info.push([S[i][5], 0, S[i][0], i]); for (let j = 0; j < M; j++) { const q = (j + 1) % M; if (d) idx.push(i * M + j, c, i * M + q); else idx.push(i * M + q, c, i * M + j); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  for (let i = 0; i < info.length; i++) ks.set(key({ x: Math.fround(pos[i * 3]), y: Math.fround(pos[i * 3 + 1]), z: Math.fround(pos[i * 3 + 2]) }), info[i]);
  const at = (v) => ks.get(key(v)) ?? [0, 0, 0, 0];
  b.add(g, null, { role: 6, k: (v) => at(v)[0], slot: (v) => slot(...at(v)), shade: (v) => 1.04 - 0.06 * at(v)[1] });
}
/** A bill: stations [z, y, half width, up, down], flat below. */
function bill(b, S, o) {
  const pos = [], idx = [], n = S.length; for (const [z, y, w, up, dn] of S) pos.push(0, y + up, z, w, y + up * 0.1, z, w * 0.7, y - dn, z, -w * 0.7, y - dn, z, -w, y + up * 0.1, z);
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j < 5; j++) { const q = (j + 1) % 5, A = i * 5; idx.push(A + j, A + q, A + 5 + j, A + q, A + 5 + q, A + 5 + j); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); b.add(g, null, { slot: 3, role: 8, ...o });
}
/** A tail of overlapping feathers, rounded at its end; k: how near the middle (the fork's notch). */
function fanTail(b, y, z0, w, len, slot = 1, n = 6) {
  const pos = [], idx = [];
  for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1, e = 1 - Math.abs(t); pos.push(t * w * 0.42, y - 0.004 * t * t, z0 + 0.03, t * w * 0.62, y + 0.003 * (i % 2) - 0.007 * t * t, z0 - len * 0.55, t * w * 0.78, y + 0.003 * (i % 2) - 0.01 * t * t, z0 - len * (0.93 + 0.07 * Math.sqrt(e))); }
  for (let i = 0; i < n; i++) for (const r of [0, 1]) { const A = i * 3 + r; idx.push(A, A + 3, A + 1, A + 3, A + 4, A + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  b.add(g, null, { slot, role: 4, pivot: [0, y, z0], k: (v) => (v.z < z0 - len * 0.8 ? Math.max(0, 1 - Math.abs(v.x) / (w * 0.78)) : 0), shade: (v) => (v.z < z0 - len * 0.8 ? 0.94 : 1) });
}
/** Two wings. W: stations [x, leading edge z, trailing edge z, thickness], from inside the body to the tip; sh: the shoulder [x, z]; tip: where the dark hand
 *  feathers begin; F: feathers along the trailing edge a metre; fingers: slotted primaries. */
function wing(b, W, y, sh, { tip = 0.46, F = 26, fingers = 0, under = null } = {}) {
  const span = W[W.length - 1][0], x0 = W[0][0], N = Math.round((span - x0) * F), at = (x) => { let i = 0; while (i < W.length - 2 && W[i + 1][0] < x) i++; const u = (x - W[i][0]) / (W[i + 1][0] - W[i][0]), c = u * u * (3 - 2 * u); return [1, 2, 3].map((k) => W[i][k] + (W[i + 1][k] - W[i][k]) * (k === 3 ? u : (u + c) / 2)); };
  for (const s of [-1, 1]) {
    const pos = [], idx = [];
    for (let i = 0; i <= N; i++) { const x = x0 + (span - x0) * i / N, [l, t, h] = at(x), c = l - t, e = i % 2 ? -0.05 * c - 0.002 : 0.012 * c;   // (every other point out: the tips of the feathers)
      pos.push(s * x, y - h * 0.1, l, s * x, y + h, l - c * 0.24, s * x, y + h * 0.45, l - c * 0.6, s * x, y + 0.001 * (i % 2), t + e, s * x, y - h * 0.32, l - c * 0.4); }
    for (let i = 0; i < N; i++) for (let j = 0; j < 5; j++) { const q = (j + 1) % 5, A = i * 5, B = A + 5; if (s > 0) idx.push(A + j, A + q, B + j, A + q, B + q, B + j); else idx.push(A + j, B + j, A + q, A + q, B + j, B + q); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    b.add(g, null, { slot: (v) => (Math.abs(v.x) > tip + 0.3 * (v.z > at(Math.abs(v.x))[0] - 0.02 ? 0.12 : 0) ? 2 : 1), role: 1, side: s, pivot: [s * sh[0], y, sh[1]], k: (v) => Math.abs(v.x) / span, shade: (v) => { const [l, t] = at(Math.abs(v.x)), u = (l - v.z) / (l - t); return v.y < y - 1e-5 && u > 0.1 ? 1.12 : u > 0.9 ? 0.86 : 1; } });
    for (let f = 0; f < fingers; f++) {   // the slotted hand of a bird that soars
      const [l, t] = at(span), z = l - (l - t) * (f + 0.4) / fingers, w = (l - t) / fingers * 0.42, L = 0.15 - 0.018 * f, a = 0.15 + 0.26 * f, dx = Math.cos(a) * L, dz = -Math.sin(a) * L, yy = y + 0.004 * (fingers - f);
      const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute([s * (span - 0.03), yy, z + w, s * (span + dx * 0.7), yy, z + dz * 0.7 + w * 0.9, s * (span + dx), yy, z + dz, s * (span + dx * 0.7), yy, z + dz * 0.7 - w * 0.9, s * (span - 0.03), yy, z - w], 3)); g2.setIndex([0, 1, 4, 1, 3, 4, 1, 2, 3]);
      b.add(g2, null, { slot: 2, role: 1, side: s, pivot: [s * sh[0], y, sh[1]], k: 1 });
    }
  }
}
/** Two legs with feet: webbed, or toes. */
function legs(b, x, hip, z, r, web = true, L = 0.06) {
  b.pair((s) => [cyl(5, r * 1.5, r), segM([s * x, hip, z], [s * x, 0.012, z + 0.02]), { slot: 5, role: 5, pivot: [s * x, hip, z], k: s > 0 ? Math.PI : 0 }]);
  b.pair((s) => { const g = new THREE.BufferGeometry(), p = [0, 0.012, -0.012], tz = L, q = z + 0.02; const P = [p[0], 0.014, q - 0.006, -L * 0.52, 0.004, q + tz * 0.82, 0, 0.005, q + tz, L * 0.52, 0.004, q + tz * 0.82, -L * 0.2, 0.004, q + tz * (web ? 0.84 : 0.3), L * 0.2, 0.004, q + tz * (web ? 0.84 : 0.3), 0, 0.001, q]; for (let i = 0; i < P.length; i += 3) P[i] += s * x;
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex([0, 4, 1, 0, 2, 4, 0, 5, 2, 0, 3, 5, 6, 1, 4, 6, 4, 2, 6, 2, 5, 6, 5, 3]); return [g, null, { slot: 5, role: 7, pivot: [s * x, hip, z], k: s > 0 ? Math.PI : 0 }]; });
}
const eyes = (b, x, y, z, r) => b.pair((s) => [sph(6, 4), M(s * x, y, z, 0, 0, 0, r * 0.6, r, r), { slot: 5, role: 3, shade: 0.12 }]);
const coat = (z1, back = 0.3) => (k, s, z) => (k > 0.6 ? 4 : s > back && z < z1 ? 1 : 0);
const streamers = (b, y, z) => b.add(quad([-0.008, y, z], [0.008, y, z], [0.004, y - 0.005, z - 0.5], [-0.004, y - 0.005, z - 0.5]), null, { slot: 0, role: 9, pivot: [0, y, z] });
const PLAN = {
  sea() {   // gulls, terns, tubenoses: a spindle that runs on into neck, head and bill; long wings with the wrist well out
    const b = new Body();
    skin(b, [[-0.25, 0.208, 0.016, 0.008, 0.01, 0], [-0.18, 0.206, 0.042, 0.024, 0.03, 0], [-0.1, 0.203, 0.066, 0.042, 0.052, 0], [-0.02, 0.2, 0.08, 0.054, 0.068, 0], [0.06, 0.202, 0.079, 0.055, 0.069, 0], [0.12, 0.213, 0.065, 0.05, 0.058, 0.12], [0.162, 0.233, 0.051, 0.045, 0.049, 0.42], [0.196, 0.257, 0.044, 0.041, 0.043, 0.78], [0.224, 0.274, 0.043, 0.041, 0.041, 1], [0.25, 0.28, 0.039, 0.037, 0.036, 1], [0.272, 0.279, 0.029, 0.027, 0.028, 1], [0.286, 0.276, 0.019, 0.017, 0.019, 1]], coat(0.17));
    eyes(b, 0.0375, 0.287, 0.252, 0.0085);
    bill(b, [[0.274, 0.277, 0.016, 0.014, 0.016], [0.305, 0.277, 0.011, 0.011, 0.012], [0.335, 0.275, 0.008, 0.01, 0.011], [0.356, 0.271, 0.0055, 0.0095, 0.006], [0.372, 0.264, 0.002, 0.005, 0.002]], { pivot: [0, 0.277, 0.274] });
    fanTail(b, 0.207, -0.19, 0.11, 0.15); streamers(b, 0.205, -0.25); legs(b, 0.032, 0.15, 0, 0.0065);
    wing(b, [[0.03, 0.07, -0.1, 0.018], [0.1, 0.078, -0.105, 0.02], [0.2, 0.098, -0.1, 0.017], [0.275, 0.112, -0.088, 0.014], [0.35, 0.094, -0.082, 0.011], [0.45, 0.047, -0.088, 0.008], [0.55, -0.012, -0.108, 0.005], [0.62, -0.062, -0.126, 0.003], [0.665, -0.105, -0.137, 0.0015]], 0.232, [0.05, 0.04]);
    return { body: b, o: { bodyC: [0, 0.2, 0], neck: [0, 0.225, 0.13], headOff: [0, 0.05, 0.09], hipY: 0.15, beakL: 0.1, radius: 0.7, wrist: 0.225, drop: 0.2 } };
  },
  dive() {   // boobies, cormorants, pelicans, auks, ducks: heavier, a thicker neck, narrow stiff wings
    const b = new Body();
    skin(b, [[-0.26, 0.2, 0.018, 0.01, 0.012, 0], [-0.19, 0.2, 0.05, 0.03, 0.036, 0], [-0.1, 0.199, 0.081, 0.052, 0.064, 0], [-0.01, 0.198, 0.098, 0.066, 0.083, 0], [0.075, 0.2, 0.094, 0.066, 0.081, 0], [0.13, 0.214, 0.074, 0.057, 0.066, 0.12], [0.168, 0.236, 0.056, 0.049, 0.053, 0.42], [0.2, 0.259, 0.048, 0.044, 0.046, 0.78], [0.228, 0.275, 0.046, 0.044, 0.044, 1], [0.256, 0.281, 0.041, 0.039, 0.039, 1], [0.278, 0.279, 0.031, 0.029, 0.03, 1], [0.291, 0.276, 0.021, 0.019, 0.021, 1]], coat(0.17));
    eyes(b, 0.04, 0.288, 0.256, 0.0088);
    bill(b, [[0.277, 0.277, 0.02, 0.019, 0.02], [0.305, 0.276, 0.015, 0.015, 0.016], [0.34, 0.273, 0.01, 0.012, 0.013], [0.366, 0.269, 0.006, 0.009, 0.008], [0.38, 0.262, 0.002, 0.005, 0.002]], { pivot: [0, 0.277, 0.277] });
    fanTail(b, 0.201, -0.21, 0.1, 0.12); legs(b, 0.038, 0.14, -0.04, 0.0085, true, 0.066);
    wing(b, [[0.03, 0.075, -0.09, 0.022], [0.1, 0.08, -0.1, 0.023], [0.18, 0.096, -0.094, 0.019], [0.245, 0.106, -0.08, 0.015], [0.32, 0.084, -0.072, 0.012], [0.41, 0.036, -0.074, 0.008], [0.49, -0.018, -0.09, 0.005], [0.535, -0.058, -0.1, 0.003], [0.565, -0.09, -0.108, 0.0015]], 0.234, [0.05, 0.04], { tip: 0.38 });
    return { body: b, o: { bodyC: [0, 0.2, 0], neck: [0, 0.225, 0.135], headOff: [0, 0.05, 0.09], hipY: 0.14, beakL: 0.1, radius: 0.7, wrist: 0.195, drop: 0.24 } };
  },
  land() {   // hawks, parrots, songbirds: a round head on a short neck, a hooked bill, broad wings with slotted hands
    const b = new Body();
    skin(b, [[-0.19, 0.19, 0.018, 0.01, 0.012, 0], [-0.14, 0.192, 0.045, 0.028, 0.034, 0], [-0.07, 0.195, 0.071, 0.05, 0.06, 0], [0, 0.2, 0.084, 0.063, 0.075, 0], [0.06, 0.21, 0.08, 0.062, 0.07, 0.05], [0.1, 0.228, 0.066, 0.056, 0.06, 0.35], [0.13, 0.25, 0.056, 0.052, 0.053, 0.75], [0.156, 0.271, 0.054, 0.051, 0.05, 1], [0.182, 0.281, 0.05, 0.046, 0.046, 1], [0.204, 0.281, 0.039, 0.034, 0.036, 1], [0.219, 0.278, 0.025, 0.02, 0.023, 1]], coat(0.13, 0.25));
    eyes(b, 0.046, 0.29, 0.182, 0.0095);
    bill(b, [[0.208, 0.279, 0.019, 0.018, 0.018], [0.234, 0.279, 0.014, 0.016, 0.014], [0.256, 0.273, 0.008, 0.013, 0.007], [0.27, 0.262, 0.0025, 0.007, 0.004]], { pivot: [0, 0.279, 0.208] });
    fanTail(b, 0.191, -0.15, 0.12, 0.17); legs(b, 0.034, 0.14, 0, 0.0075, false, 0.05);
    wing(b, [[0.03, 0.065, -0.1, 0.018], [0.1, 0.078, -0.128, 0.02], [0.17, 0.094, -0.132, 0.016], [0.23, 0.1, -0.124, 0.013], [0.32, 0.086, -0.12, 0.009], [0.42, 0.05, -0.112, 0.004]], 0.226, [0.045, 0.035], { tip: 0.34, fingers: 5 });
    return { body: b, o: { bodyC: [0, 0.2, 0], neck: [0, 0.225, 0.1], headOff: [0, 0.04, 0.05], hipY: 0.14, beakL: 0.07, radius: 0.7, wrist: 0.185, drop: 0.12 } };
  },
  wader() {   // herons, ibises, waders: stilts, an S of a neck, a dagger of a bill
    const b = new Body();
    skin(b, [[-0.28, 0.6, 0.02, 0.014, 0.016, 0], [-0.21, 0.622, 0.055, 0.04, 0.045, 0], [-0.11, 0.652, 0.09, 0.066, 0.078, 0], [0, 0.683, 0.104, 0.078, 0.094, 0], [0.09, 0.708, 0.09, 0.07, 0.082, 0], [0.15, 0.733, 0.058, 0.05, 0.056, 0.12], [0.19, 0.775, 0.04, 0.036, 0.038, 0.35], [0.205, 0.83, 0.032, 0.03, 0.031, 0.6], [0.193, 0.89, 0.028, 0.027, 0.027, 0.75], [0.172, 0.945, 0.026, 0.025, 0.025, 0.86], [0.168, 0.995, 0.026, 0.025, 0.025, 0.93], [0.185, 1.04, 0.029, 0.028, 0.027, 1], [0.218, 1.063, 0.034, 0.03, 0.03, 1], [0.25, 1.067, 0.031, 0.026, 0.027, 1], [0.274, 1.064, 0.02, 0.016, 0.018, 1]], (k, s, z) => (k > 0.2 ? 4 : s > 0.25 && z < 0.14 ? 1 : 0));
    eyes(b, 0.0305, 1.073, 0.25, 0.0078);
    bill(b, [[0.262, 1.064, 0.016, 0.014, 0.015], [0.31, 1.062, 0.011, 0.01, 0.011], [0.37, 1.059, 0.007, 0.007, 0.008], [0.436, 1.055, 0.0015, 0.003, 0.002]], { pivot: [0, 1.064, 0.262] });
    fanTail(b, 0.612, -0.23, 0.12, 0.13); legs(b, 0.045, 0.6, 0, 0.0085, false, 0.1);
    wing(b, [[0.04, 0.12, -0.12, 0.024], [0.14, 0.126, -0.16, 0.026], [0.26, 0.142, -0.165, 0.022], [0.35, 0.15, -0.15, 0.018], [0.46, 0.13, -0.145, 0.013], [0.6, 0.08, -0.145, 0.009], [0.72, 0.02, -0.15, 0.006], [0.81, -0.05, -0.155, 0.003], [0.87, -0.115, -0.16, 0.0015]], 0.735, [0.06, 0.07], { tip: 0.6, F: 20 });
    return { body: b, o: { bodyC: [0, 0.68, -0.02], neck: [0, 0.73, 0.16], headOff: [0, 0.34, 0.07], hipY: 0.6, beakL: 0.17, radius: 1.2, wrist: 0.29, drop: 0 } };
  },
  far() {
    const b = new Body();
    b.add(new THREE.OctahedronGeometry(1, 0), M(0, 0.2, 0, 0, 0, 0, 0.09, 0.08, 0.25), { slot: 0 });
    b.add(tailGeo(0.2, -0.2, 0.1, 0.13), null, { slot: 1, role: 4, pivot: [0, 0.2, -0.2], k: notchK(-0.2, 0.13) });
    addWings(b, [[0.05, 0.08, -0.1], [0.34, 0.07, -0.12], [0.66, -0.05, -0.08]], 0.24, [0.05, 0.04]);
    return { body: b, o: { bodyC: [0, 0.2, 0], neck: [0, 0.24, 0.13], headOff: [0, 0, 0], hipY: 0.15, beakL: 0.1, radius: 0.7 } };
  },
};

/** The drawn turn of a bird. The brains set yaw (and now and then rx and roll) outright when a bird flushes, takes off,
 *  lines up a dive or rolls into one; drawn as is, the body snaps round in one frame. Any step faster than a bird turns
 *  (UNSNAP_LIM rad/s) goes into an offset instead, so the drawn body keeps its turn rate, and the offset eases out with
 *  a bounded turn acceleration (UNSNAP_ACC) and rate (UNSNAP_V). Smooth turns pass through untouched. Draw-only: the
 *  brain's own yaw (where it flies) is never changed. A step in the turn rate itself (over UNSNAP_STEP rad/s^2: a turn
 *  started or stopped at full rate) goes into the offset's rate the same way, so the drawn turn rate ramps instead.
 *  u = [last yaw, offset, offset rate] for yaw, rx and roll, frame, then the last turn rate of each. */
const UNSNAP_LIM = [6, 5, 5], UNSNAP_STEP = 40, UNSNAP_ACC = 70, UNSNAP_V = 14, UNSNAP_W = 10;
function unsnap(a, dt, frame) {
  let u = a.u;
  if (u && u[9] === frame - 1 && !(dt > 0)) { u[9] = frame; return; }   // paused: hold the drawn turn as it is
  const fresh = !u || u[9] !== frame - 1;
  if (!u) u = a.u = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  u[9] = frame;
  for (let c = 0; c < 3; c++) {
    const raw = c === 0 ? a.yaw : c === 1 ? a.rx : a.roll, o = c * 3;
    if (fresh) { u[o] = raw; u[o + 1] = 0; u[o + 2] = 0; u[10 + c] = 0; continue; }
    const d = wrapA(raw - u[o]), w = d / dt, wr = u[10 + c]; u[o] = raw;
    let off = u[o + 1], v = u[o + 2];
    if (Math.abs(d) > UNSNAP_LIM[c] * dt) off = wrapA(off - d + wr * dt);   // a jump: the drawn body carries on at its turn rate
    else {
      if (Math.abs(w - wr) > UNSNAP_STEP * dt) v += wr - w;   // a step in the turn rate (a turn begun or ended at full rate): eased
      u[10 + c] = w;
    }
    if (off === 0 && v === 0) continue;
    const acc = clamp(-UNSNAP_W * UNSNAP_W * off - 2 * UNSNAP_W * v, -UNSNAP_ACC, UNSNAP_ACC);
    v = clamp(v + acc * dt, -UNSNAP_V, UNSNAP_V); off += v * dt;
    if (Math.abs(off) < 1e-4 && Math.abs(v) < 1e-3) { off = 0; v = 0; }
    u[o + 1] = off; u[o + 2] = v;
  }
}

/** One InstancedMesh per body plan; instances are compacted each frame (begin, push..., end). */
class BirdKit {
  constructor(name, species, cap) {
    const P = PLAN[name](), far = name === 'far', slots = far ? 2 : PAL_SLOTS;
    this.name = name; this.cap = cap; this.n = 0; this.far = far; this.radius = P.o.radius;
    const pal = [], SA = [], SB = [], SC = [];
    species.forEach((B, i) => {
      if (!far) B.idx = i;
      for (let k = 0; k < slots; k++) pal.push(new THREE.Color(B.pal[k] ?? B.pal[0]));
      const h = B.sh;
      SA.push(new THREE.Vector4(h.fat ?? 1, h.tail ?? 1, h.fork ?? 0, h.leg ?? 1));
      SB.push(new THREE.Vector4(h.chord ?? 1, h.droop ?? 0, h.depth ?? 1, h.spoon ?? 0));
      SC.push(new THREE.Vector4(h.streamer ?? 0, h.rump ?? (WHITE_TAIL.has(B.id) ? 1 : 0), 0, 0));   // (rump: the tail is as pale as the breast)
    });
    const v3 = (a) => new THREE.Vector3(...a);
    this.uniforms = { uPal: { value: pal }, uSA: { value: SA }, uBodyC: { value: v3(P.o.bodyC) }, uNeck: { value: v3(P.o.neck) }, uHeadOff: { value: v3(P.o.headOff) },
      uHipY: { value: P.o.hipY }, uBeakL: { value: P.o.beakL }, uWrist: { value: P.o.wrist ?? 0.22 }, uDrop: { value: P.o.drop ?? 0 } };
    if (!far) { this.uniforms.uSB = { value: SB }; this.uniforms.uSC = { value: SC }; }
    const geo = P.body.build();
    this.tris = geo.index.count / 3;
    for (const k of ['iA', 'iB', 'iC', 'iD']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); this[k] = a; }
    const U = this.uniforms, N = species.length;
    this.mat = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'bird-' + name,
      onShader: (sh) => {
        Object.assign(sh.uniforms, U);
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>
attribute vec4 aP; attribute vec3 aQ; attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec4 iD;
uniform vec3 uPal[${pal.length}]; uniform vec4 uSA[${N}]; ${far ? '' : `uniform vec4 uSB[${N}]; uniform vec4 uSC[${N}];`}
uniform vec3 uBodyC; uniform vec3 uNeck; uniform vec3 uHeadOff; uniform float uHipY; uniform float uWrist; uniform float uDrop; uniform float uBeakL;
${BIRD_GLSL(far)}`)
          .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 bdP = position; bdAnim(bdP, objectNormal);')
          .replace('#include <begin_vertex>', 'vec3 transformed = bdP;')
          .replace('#include <color_vertex>', `#include <color_vertex>\nvColor.xyz *= uPal[int(iB.w + 0.5) * ${slots} + ${far ? 'min(int(aP.w + 0.5), 1)' : '(aP.z > 3.5 && aP.z < 4.5 && uSC[int(iB.w + 0.5)].y > 0.5 ? 0 : int(aP.w + 0.5))'}];`);
      } });
    const m = new THREE.InstancedMesh(geo, this.mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false;
    m.frustumCulled = false; m.castShadow = false; m.receiveShadow = !far; m.name = 'birds-' + name;
    this.mesh = m;
  }
  begin() { this.n = 0; }
  push(a) {
    if (this.n >= this.cap) return false;
    const i = this.n++, k = i * 4;
    const u = a.u;   // the drawn turn (unsnap): the brain's yaw, rx and roll plus the offsets that ease out their jumps
    writeTRS(this.mesh.instanceMatrix.array, i * 16, a.x, a.y, a.z, u ? a.yaw + u[1] : a.yaw, u ? a.rx + u[4] : a.rx, u ? a.roll + u[7] : a.roll, a.s);
    const A = this.iA.array, B = this.iB.array, C = this.iC.array, D = this.iD.array;
    A[k] = a.ph; A[k + 1] = a.amp; A[k + 2] = a.fold; A[k + 3] = a.sweep;
    B[k] = a.span; B[k + 1] = a.beak; B[k + 2] = a.neck; B[k + 3] = this.far ? a.B.g : a.B.idx;
    C[k] = a.hp; C[k + 1] = a.lph; C[k + 2] = a.lamp; C[k + 3] = a.tail;
    D[k] = a.tuck; D[k + 1] = a.flare; D[k + 2] = a.fan; D[k + 3] = 0;
    return true;
  }
  end() {
    const m = this.mesh; m.count = this.n; m.visible = this.n > 0;
    upChanged(m.instanceMatrix, this.n); upChanged(this.iA, this.n); upChanged(this.iB, this.n); upChanged(this.iC, this.n); upChanged(this.iD, this.n);
  }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); this.mesh.removeFromParent(); }
}

/**
 * A few real birds of one species for another module (one mesh, the near kit's own model and program): the birds that point to land, those working over a
 * run, the one that rests on the rail. { mesh, begin(), fly(o), end(), dispose() }; o: x y z yaw rx roll s ph amp fold tuck flare fan.
 */
export function flockOf(id, cap) {
  const B = BIRD_BY_ID[id], K = new BirdKit(B.kit, BIRDS.filter((b) => b.kit === B.kit), cap), h = B.sh; K.mesh.visible = true;
  const A = { B, x: 0, y: 0, z: 0, yaw: 0, rx: 0, roll: 0, s: 1, ph: 0, amp: 0, fold: 0, sweep: B.F.bend ?? 0.2, span: h.span ?? 1, beak: h.beak ?? 1, neck: h.neck ?? 1, hp: 0, lph: 0, lamp: 0, tail: 0, tuck: 1, flare: 0, fan: 0 };
  return { mesh: K.mesh, size: h.s ?? 1, flap: B.F.flapAmp, begin() { K.begin(); }, fly(o) { Object.assign(A, o); K.push(A); }, end() { const v = K.mesh.visible; K.end(); K.mesh.visible = v; }, dispose() { K.dispose(); } };
}
/** A gull as a plain coloured mesh, bill to +z: standing with its wings folded, feet at y = 0, or (fly) on the wing about its own middle, s times as large, aSway its wings' beat. */
export function perchedGull(id = 'gull', fly = 0) {
  const B = BIRD_BY_ID[id], P = PLAN.sea(), b = P.body, wr = P.o.wrist, rot = (u, v, a) => { const c = Math.cos(a), s = Math.sin(a); return [c * u - s * v, s * u + c * v]; }, pos = [], col = [], idx = [], sway = [], c = new THREE.Color(), map = [];
  for (let i = 0; i < b.pos.length / 3; i++) {
    const [side, , role, slot] = b.ap.slice(i * 4, i * 4 + 4); if (role === 9 || (fly && (role === 5 || role === 7))) { map.push(-1); continue; }
    let [x, y, z] = b.pos.slice(i * 3, i * 3 + 3); const q = b.aq.slice(i * 3, i * 3 + 3);
    if (fly) { const ax = Math.abs(x); if (role === 1) y += 0.12 * Math.min(ax, wr) - 0.36 * Math.max(ax - wr, 0); sway.push(role === 1 ? fly * 0.3 * Math.pow(ax / 0.665, 1.5) : 0); x *= fly; y = (y - 0.2) * fly; z *= fly; }
    else if (role === 1) {   // (the fold of BIRD_GLSL)
      x -= q[0]; y -= q[1]; z -= q[2]; const h = clamp((Math.abs(x) - wr + 0.03) / 0.08, 0, 1), e = h * h * (3 - 2 * h), [hz, hx] = rot(z, x - side * wr, side * 0.35); x += (side * wr + hx - x) * e; z += (hz - z) * e;
      [z, x] = rot(z, x, side * 1.45); x = x * 0.58 + q[0]; y = y * 0.58 + 0.02 + q[1]; z = z * 0.58 + q[2];
    }
    map.push(pos.length / 3); pos.push(x, y, z); c.set(B.pal[role === 4 ? 0 : slot] ?? B.pal[0]).multiplyScalar(b.col[i * 3]); col.push(c.r, c.g, c.b);
  }
  for (let i = 0; i < b.idx.length; i += 3) if (map[b.idx[i]] >= 0) idx.push(map[b.idx[i]], map[b.idx[i + 1]], map[b.idx[i + 2]]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); if (fly) g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
GULL.make = () => perchedGull('gull', 1.3);   // the gulls wheeling over the towns and islands

/** Nests: a shallow cup of twigs or mud (one instanced mesh for every colony). */
function createNests(cap = 160) {
  const pts = [[0.02, 0.0], [0.17, 0.005], [0.24, 0.05], [0.25, 0.09], [0.2, 0.075], [0.12, 0.05], [0.0, 0.04]].map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, 9);
  const P = geo.attributes.position, col = [];
  for (let i = 0; i < P.count; i++) { const s = 0.8 + 0.25 * Math.sin(P.getX(i) * 61 + P.getZ(i) * 47) * Math.sin(P.getY(i) * 90); col.push(s, s, s); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = makeToonMaterial({ vertexColors: true, key: 'bird-nest' });
  const mesh = new THREE.InstancedMesh(geo, mat, cap); mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.name = 'birds-nests';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.receiveShadow = true;
  mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  const c = new THREE.Color();
  return { mesh, n: 0, tris: geo.index ? geo.index.count / 3 : P.count / 3,
    begin() { this.n = 0; },
    push(N) {
      if (this.n >= cap) return; const i = this.n++, a = mesh.instanceMatrix.array, o = i * 16, s = N.s;
      a.fill(0, o, o + 16); const C = Math.cos(N.yaw), S = Math.sin(N.yaw);
      a[o] = C * s; a[o + 2] = -S * s; a[o + 5] = s; a[o + 8] = S * s; a[o + 10] = C * s; a[o + 12] = N.x; a[o + 13] = N.y; a[o + 14] = N.z; a[o + 15] = 1;
      mesh.setColorAt(i, c.set(N.col));
    },
    end() { mesh.count = this.n; mesh.visible = this.n > 0; upChanged(mesh.instanceMatrix, this.n); upChanged(mesh.instanceColor, this.n); },
    dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}

// ---------------------------------------------------------------------------------------------
// 4. Flight and behaviours
// ---------------------------------------------------------------------------------------------
// Every bird is a plain object with a brain(a, dt, E). E is the shared per-frame environment: player position and fear
// scale, time of day, ground and sea height, splash and call hooks, counters for tests.
function makeBird(B, brain, x, y, z, o) {
  const sh = B.sh;
  return Object.assign({
    B, brain, x, y, z, yaw: 0, rx: 0, roll: 0, s: sh.s ?? 1, pitch: 0, ph: R() * TAU, amp: 0, fold: 1, sweep: 0,
    span: sh.span ?? 1, beak: sh.beak ?? 1, neck: sh.neck ?? 1, hp: 0, lph: 0, lamp: 0, tail: 0, tuck: 0, flare: 0, fan: 0,
    vis: true, st: 'idle', tm: 0, tx: x, ty: y, tz: z, v: 0, dp: 1e9, d3: 1e9, dc: 1e9, flapT: 0, flapping: false, oa: R() * TAU,
    P: null, F: B.F, always: false, standRx: B.stand ?? -0.1, legsDown: false, flareT: 0, next: null, nextTm: 0, hy: R() * 9, gx: NaN, gz: NaN, gy: NaN, gh: 0, neck0: sh.neck ?? 1,
    // what a brain sets later, named here so that all birds are one shape of object (with a shape for every history, each number read or written
    // in fly() was an object of its own); NaN: not yet turned, banked or tipped
    yw: NaN, bank: NaN, dpt: NaN, u: undefined, orR: undefined, orY: undefined, ow: undefined, flyNeck: undefined, flyHp: undefined, stride: undefined, legAmp: undefined, roostH: undefined, wakeH: undefined, roostI: undefined, noct: undefined,
    preen: undefined, ht: undefined, perch: undefined, prey: undefined, calm: undefined, beg: undefined, aim: undefined, thz: undefined, thx: undefined, splashed: undefined, rt: undefined, rpz: undefined, rpx: undefined, roosting: undefined,
    lookYaw: undefined, fl: undefined, feed: undefined, back: undefined, visits: undefined, onWater: undefined, flk: undefined, drying: undefined,
  }, o);
}

/** Fly toward a target: turn-rate limit, bank into turns, flap in bursts or glide by species, lower the legs and flare to
 *  land. `clear` keeps that many metres above the land ahead. Returns the distance to the target. */
function fly(a, tx, ty, tz, spd, dt, E, flapK = 0, clear = 0) {
  let climb = false;
  if (clear > 0) {
    // the ground on the way ahead, asked for again when it has flown half a metre or turned a few degrees (every frame, birds were a third of all
    // questions about the ground at a harbour)
    if (!(Math.abs(a.x - a.gx) + Math.abs(a.z - a.gz) < 0.5 && Math.abs(a.yaw - a.gy) < 0.05)) {
    const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw), la = Math.max(8, a.v * 1.5); a.gx = a.x; a.gz = a.z; a.gy = a.yaw;
    a.gh = Math.max(E.g(a.x, a.z), E.g(a.x + sy * la, a.z + cy * la), E.g(a.x + sy * la * 2, a.z + cy * la * 2), E.g(a.x + sy * la * 3.5, a.z + cy * la * 3.5));
    }
    const gh = a.gh;
    if (gh > 0 && ty < gh + clear) { ty = gh + clear; climb = true; }
  }
  let dx = tx - a.x, dz = tz - a.z; const dy = ty - a.y, dh = Math.hypot(dx, dz) || 1e-3, F = a.F;
  const rep = E.rep;
  if (rep) for (let i = 0; i < rep.length; i++) {   // steam columns over the volcano
    const r = rep[i]; if (a.y > r.top) continue;
    const rx = a.x - r.x, rz = a.z - r.z, d = Math.hypot(rx, rz) || 1, reach = r.r + 14;
    if (d < reach) { const k = (reach - d) / reach * 3 * dh; dx += rx / d * k; dz += rz / d * k; }
  }
  // (from here on clamp, wrapA and lerpK are written out: this is too large for the browser to fold them all in, and each call left out makes a garbage object of every number)
  const k3 = 1 - Math.exp(-3 * dt), k4 = 1 - Math.exp(-4 * dt), k5 = 1 - Math.exp(-5 * dt), k6 = 1 - Math.exp(-6 * dt), turn = F.turn;
  const off = Math.atan2(dx, dz) - a.yaw, tw = (off - TAU * Math.round(off / TAU)) * 2.2, dyaw = tw < -turn ? -turn : tw > turn ? turn : tw;
  { const y0 = a.yw, w = y0 === y0 ? y0 : dyaw, dw = dyaw - w, mw = 30 * dt, y1 = w + (dw < -mw ? -mw : dw > mw ? mw : dw); a.yw = y1; a.yaw += y1 * dt; }   // the turn rate eases in and out (as turnSmooth)
  { const p = Math.atan2(dy, climb && dh > 12 ? 12 : Math.max(dh, 3)); a.pitch += ((p < -0.8 ? -0.8 : p > 0.6 ? 0.6 : p) - a.pitch) * k3; } a.dpt = a.pitch;
  a.v += (spd - a.v) * (1 - Math.exp(-1.2 * dt));
  const cp = Math.cos(a.pitch);
  a.x += Math.sin(a.yaw) * cp * a.v * dt; a.z += Math.cos(a.yaw) * cp * a.v * dt; a.y += Math.sin(a.pitch) * a.v * dt;
  const floor = Math.max(E.g(a.x, a.z), E.sea(a.x, a.z)) + 0.5 * a.s + 0.15;
  if (a.y < floor) a.y = floor;
  // bank into the turn through two lags, so the roll eases in when the turn starts instead of starting at full rate
  { const b0 = a.bank, b = b0 === b0 ? b0 : a.roll, g = -a.yw * 0.5; a.bank = b + ((g < -0.95 ? -0.95 : g > 0.95 ? 0.95 : g) - b) * k5; }
  a.roll += (a.bank - a.roll) * k4;
  a.flare += (a.flareT - a.flare) * k6; a.fan += (a.flareT - a.fan) * k6;
  a.tuck += ((a.legsDown ? 0 : 1) - a.tuck) * k4;
  a.rx += (-a.pitch * 0.8 - a.flare * 0.75 - a.rx) * k5;
  a.flapT -= dt;
  if (a.flapT <= 0) { a.flapping = !a.flapping; a.flapT = a.flapping ? 0.5 + R() * 1.4 : (0.4 + R() * 2.5) * (0.3 + F.glide * 3); }
  const flap = flapK > 0 || a.pitch > 0.18 || a.v < spd * 0.75 || a.flare > 0.4 || (a.flapping && F.glide < 0.95);
  a.amp += ((flap ? F.flapAmp * (a.flapping && flapK <= 0 && a.pitch < 0.18 ? 0.8 : 1) * (1 + flapK * 0.4) : 0.03) - a.amp) * (flap ? k5 : k3);   // (a glide is not quite still)
  a.ph += dt * TAU * F.hz * (1 + flapK * 0.4) * (a.flare > 0.4 ? 1.3 : 1);
  a.sweep += ((flap ? 0.1 : F.bend) - a.sweep) * k3;
  a.fold += (0 - a.fold) * k6;
  a.hp += ((a.flyHp ?? 0) - a.hp) * k4; a.neck += ((a.flyNeck ?? a.neck0) - a.neck) * k4;
  a.lamp = 0; a.tail = a.roll * 0.3;
  return Math.hypot(dh, dy);
}
/** Stand (or sit) at a spot: wings folded, legs straight, no flare. */
function settle(a, dt, x, y, z, yaw, rate = 10) {
  a.x += (x - a.x) * lerpK(rate, dt); a.y += (y - a.y) * lerpK(rate, dt); a.z += (z - a.z) * lerpK(rate, dt);
  a.fold += (1 - a.fold) * lerpK(5, dt); a.amp += (0 - a.amp) * lerpK(5, dt); a.sweep *= 0.9; a.tuck *= 0.85; a.flare *= 0.85; a.fan *= 0.85;
  a.roll += (0 - a.roll) * lerpK(6, dt); a.rx += (a.standRx - a.rx) * lerpK(6, dt); turnSmooth(a, yaw, 3, dt); a.tail *= 0.9; a.lamp *= 0.8;
  a.neck += ((a.B.sh.neck ?? 1) - a.neck) * lerpK(4, dt);
}
/** Approach a landing spot: aim a little above it, lower the legs, flare (pitch up, wings forward, tail fanned). */
function approach(a, dt, E, x, y, z, maxSpd) {
  const d = hyp(x - a.x, y - a.y, z - a.z);
  a.legsDown = d < 10; a.flareT = d < 5 ? clamp(1.15 - d / 5, 0, 1) : 0;
  fly(a, x, y + 0.25 + Math.min(1, d / 14) * 3, z, clamp(d * 0.55, 2.2, maxSpd), dt, E, d < 6 ? 1 : 0);
  if (d < 2.2) { const k = lerpK(3, dt); a.x += (x - a.x) * k; a.y += (y - a.y) * k; a.z += (z - a.z) * k; }
  return d;
}
function orbitTarget(a, O, dt, out) {
  a.oa += dt * (a.ow || 0.1);
  out.x = O.x + Math.sin(a.oa) * a.orR; out.z = O.z + Math.cos(a.oa) * a.orR; out.y = a.orY + Math.sin(a.oa * 2.3 + a.hy) * (O.dy ?? 3);
  return out;
}
const _T = { x: 0, y: 0, z: 0 };

/** Leave the ground: away from the player when scared. Big birds on water or flat ground run first (albatross, puffins). */
function startTakeoff(a, E, scared, next = 'fly', nextTm = 12) {
  if (scared) { const dx = a.x - E.px, dz = a.z - E.pz; a.yaw = Math.atan2(dx, dz) + (R() - 0.5) * 0.6; E.stats.flushes++; }
  a.next = next; a.nextTm = nextTm; a.legsDown = false; a.flareT = 0;
  const onWater = E.sea(a.x, a.z) > E.g(a.x, a.z) + 0.3;
  if (a.F.runup && (onWater || E.g(a.x + Math.sin(a.yaw) * 8, a.z + Math.cos(a.yaw) * 8) > E.g(a.x, a.z) - 1.5)) { a.st = 'runup'; a.tm = a.F.runup * (0.8 + R() * 0.4); a.v = 0.8; a.onWater = onWater; return; }
  a.st = 'takeoff'; a.tm = 1.3; a.v = 2; a.pitch = 0.5; a.flapT = 2; a.flapping = true;
  a.tx = a.x + Math.sin(a.yaw) * 10; a.tz = a.z + Math.cos(a.yaw) * 10; a.ty = a.y + 6;
}
/** Shared states: 'runup' (running or pattering along the water to lift off) and 'takeoff'. True when handled. */
function common(a, dt, E) {
  if (a.st === 'runup') {
    const F = a.F; a.tm -= dt;
    a.v += (F.speed * 0.7 - a.v) * lerpK(0.9, dt);
    a.x += Math.sin(a.yaw) * a.v * dt; a.z += Math.cos(a.yaw) * a.v * dt;
    const gy = Math.max(E.g(a.x, a.z), E.sea(a.x, a.z) - (a.onWater ? 0.05 * a.s : 0)); a.y += (gy - a.y) * lerpK(12, dt);
    a.fold += (0 - a.fold) * lerpK(8, dt); a.amp += (Math.min(1.1, F.flapAmp * 1.6) - a.amp) * lerpK(6, dt); a.ph += dt * TAU * Math.max(F.hz, 2) * 1.3; a.sweep *= 0.9;
    a.lph += a.v * dt * 6 / Math.max(0.3, a.s); a.lamp += (1.0 - a.lamp) * lerpK(8, dt); a.tuck = 0; a.flare *= 0.9; a.fan *= 0.9;
    a.rx += (-0.15 - a.rx) * lerpK(5, dt); a.roll *= 0.9; a.pitch = 0; a.hp += (0.1 - a.hp) * lerpK(5, dt);
    if (a.onWater && R() < dt * 10) E.splash(a.x, E.sea(a.x, a.z), a.z, 0.1 * a.s);
    if (a.tm <= 0 || E.g(a.x + Math.sin(a.yaw) * 4, a.z + Math.cos(a.yaw) * 4) > a.y + 0.8) {
      a.st = 'takeoff'; a.tm = 1.6; a.pitch = 0.2; a.flapT = 2; a.flapping = true; a.lamp = 0;
      a.tx = a.x + Math.sin(a.yaw) * 40; a.tz = a.z + Math.cos(a.yaw) * 40; a.ty = a.y + 8;
    }
    return true;
  }
  if (a.st === 'takeoff') {
    a.tm -= dt; fly(a, a.tx, a.ty, a.tz, a.F.speed * 0.75, dt, E, 1);
    if (a.tm <= 0) { a.st = a.next || 'fly'; a.tm = a.nextTm; if (a.P && a.P.orbit) a.oa = Math.atan2(a.x - a.P.orbit.x, a.z - a.P.orbit.z); }
    return true;
  }
  return false;
}
/** Plunge or dip onto the water from the air: 'dive' (folded, straight down), 'dip' (touch and go), 'under', 'up'. */
function plunge(a, dt, E) {
  const P = a.P;
  switch (a.st) {
    case 'hover':
      a.ht -= dt; turnSmooth(a, a.aim ?? a.yaw, 3, dt); a.pitch = -a.rx; a.dpt = a.pitch; a.v += (0.3 - a.v) * lerpK(4, dt); a.x += Math.sin(a.yaw) * a.v * dt; a.z += Math.cos(a.yaw) * a.v * dt;
      a.amp += (0.8 - a.amp) * lerpK(6, dt); a.ph += dt * TAU * 6.5; a.rx += (-0.6 - a.rx) * lerpK(4, dt); a.roll *= 0.9; a.hp = 0.75; a.fold = 0; a.tuck = 1; a.fan = 0.6;
      if (a.ht <= 0) a.st = 'dive';
      return true;
    case 'dive': {
      // tip over into the plunge through two lags (a.dpt leads), so the nose goes down smoothly instead of at full rate at once
      { const p = a.dpt === a.dpt ? a.dpt : a.pitch; a.dpt = p + (-1.35 - p) * lerpK(5, dt); }
      turnSmooth(a, a.aim ?? a.yaw, 4, dt); a.v += (18 - a.v) * lerpK(2, dt); a.pitch += (a.dpt - a.pitch) * lerpK(6, dt);
      const cp = Math.cos(a.pitch); a.x += Math.sin(a.yaw) * cp * a.v * dt; a.z += Math.cos(a.yaw) * cp * a.v * dt; a.y += Math.sin(a.pitch) * a.v * dt;
      a.rx += (-a.pitch - a.rx) * lerpK(10, dt); a.roll *= 0.9; a.fold += (0.62 - a.fold) * lerpK(6, dt); a.amp *= 0.85; a.sweep = 0; a.hp = 0.1; a.tuck = 1; a.flare = 0; a.fan = 0;
      const sea = E.sea(a.x, a.z);
      if (a.y <= sea + 0.1) { E.splash(a.x, sea, a.z, 0.5 * a.s); E.stats.dives++; a.st = 'under'; a.tm = 0.7 + R() * 0.8; a.vis = false; if (P && P.call && R() < 0.3) E.call(P.call, a.x, a.y, a.z); }
      return true;
    }
    case 'dip': {   // gulls, noddies, frigatebirds: swoop down, touch, lift (frigates never get wet)
      const sea = E.sea(a.x, a.z), d = fly(a, a.tx, sea + (a.B.id === 'frigate' ? 0.9 : 0.3), a.tz, a.F.speed * 0.9, dt, E, 0);
      a.legsDown = a.B.id !== 'frigate' && d < 6; a.flareT = 0;
      if (d < 2.2 || a.y < sea + 1.0 && hyp(a.tx - a.x, a.tz - a.z) < 3) { if (a.B.id !== 'frigate') E.splash(a.x, sea, a.z, 0.22 * a.s); E.stats.dives++; a.st = 'up'; a.tm = 1.4; a.legsDown = false; }
      return true;
    }
    case 'under': a.tm -= dt; a.vis = false; a.aim = null; if (a.tm <= 0) { a.vis = true; a.y = E.sea(a.x, a.z); a.pitch = 0; a.rx = 0; if (P && P.float) { a.st = 'float'; a.tm = 4 + R() * 6; } else { a.st = 'up'; a.tm = 1.5; a.v = 3; } } return true;
    case 'float':
      a.tm -= dt; a.y = E.sea(a.x, a.z) - 0.12 * a.s; a.fold += (1 - a.fold) * lerpK(6, dt); a.amp *= 0.9; a.rx = 0.05; a.roll = 0.08 * Math.sin(E.t * 1.3 + a.oa); a.hp = -0.2; a.tuck = 0; a.flare = 0;
      a.yaw += dt * 0.1;
      if (a.tm <= 0 || a.dp < (P ? P.shy : 8) * E.fearK) { if (a.F.runup) startTakeoff(a, E, a.dp < (P ? P.shy : 8) * E.fearK, 'fly', P ? P.every : 8); else { a.st = 'up'; a.tm = 2; a.v = 2; } }
      return true;
    case 'up':
      a.tm -= dt; fly(a, a.x + Math.sin(a.yaw) * 20, a.y + 8, a.z + Math.cos(a.yaw) * 20, a.F.speed * 0.8, dt, E, 1);
      if (a.tm <= 0) { a.st = a.back || 'fly'; a.tm = P && P.every ? P.every * (0.5 + R()) : 6; if (P && P.orbit) a.oa = Math.atan2(a.x - P.orbit.x, a.z - P.orbit.z); }
      return true;
  }
  return false;
}

// ---- perching birds (gulls on the dock, pelicans on the ruin, cormorants drying, skuas, nesting colonies)
// P: { perches, orbit {x, z, r, y, dy}, shy, restless (take-offs per second), style: 'dry'|'nest'|'', mob (dive at intruders), call, callEvery }
function percher(a, dt, E) {
  if (common(a, dt, E)) return;
  const P = a.P, pr = a.perch, fear = P.shy * E.fearK, nest = P.style === 'nest';
  switch (a.st) {
    case 'idle': {
      settle(a, dt, pr.x, pr.y, pr.z, a.lookYaw ?? pr.yaw);
      if (R() < dt / 5) a.lookYaw = pr.yaw + (R() - 0.5) * 1.6;
      if (P.style === 'dry' && a.drying) { a.fold = 0.3; a.amp = 0.75; a.ph = Math.PI / 2 + 0.18 * Math.sin(E.t * 1.4 + a.oa); a.sweep = 0.8; }
      if (a.preen > 0) { a.preen -= dt; a.hp += (1.1 - a.hp) * lerpK(8, dt); }
      else { a.hp += (0.05 * Math.sin(E.t * 0.6 + a.oa) - a.hp) * lerpK(4, dt); if (R() < dt / 14) a.preen = 0.8 + R(); }
      if (a.feed > 0) { a.feed -= dt; a.hp += (0.8 - a.hp) * lerpK(10, dt); }
      if (P.call && R() < dt / (P.callEvery ?? 20)) E.call(P.call, a.x, a.y, a.z);
      if (P.style === 'dry' && R() < dt / 40) a.drying = !a.drying;
      const restless = (P.restless ?? 0) * (E.night > 0.5 ? 0.05 : 1);
      if (a.d3 < fear || R() < dt * restless) {
        const scared = a.d3 < fear;
        if (!nest) pr.occ = null;
        if (scared && P.call) E.call(P.call, a.x, a.y, a.z);
        startTakeoff(a, E, scared, scared && P.mob ? 'mob' : 'fly', scared ? 10 + R() * 10 : 12 + R() * 25);
        a.calm = 0;
      }
      return;
    }
    case 'fly': {
      a.tm -= dt; orbitTarget(a, P.orbit, dt, _T); fly(a, _T.x, _T.y, _T.z, a.F.speed, dt, E, 0, 6);
      if (a.tm <= 0) {
        let best = null; const free = P.perches;
        if ((nest || !pr.occ) && hyp(pr.x - E.px, pr.y - E.py, pr.z - E.pz) > fear * 2) best = pr;
        else if (!nest) for (let i = 0; i < 6 && free.length; i++) { const p = free[(R() * free.length) | 0]; if (!p.occ && hyp(p.x - E.px, p.y - E.py, p.z - E.pz) > fear * 2) { best = p; break; } }
        if (best) { a.perch = best; best.occ = a; a.st = 'land'; } else a.tm = 6 + R() * 8;
      }
      return;
    }
    case 'mob': {   // terns and skuas: circle low over the intruder's head, calling, until they leave
      a.oa += dt * 1.3; const r = 6 + (a.hy % 3);
      fly(a, E.px + Math.sin(a.oa) * r, E.py + 6 + Math.sin(a.oa * 2 + a.hy) * 1.5, E.pz + Math.cos(a.oa) * r, a.F.speed * 0.8, dt, E, 0);
      if (P.call && R() < dt / 2.5) E.call(P.call, a.x, a.y, a.z);
      if (hyp(pr.x - E.px, pr.z - E.pz) > fear * 1.6) { a.calm += dt; if (a.calm > 3) { a.st = 'fly'; a.tm = 1 + R() * 3; } } else a.calm = 0;
      return;
    }
    case 'land': {
      const d = approach(a, dt, E, pr.x, pr.y, pr.z, a.F.speed);
      if (d < 0.7) { a.st = 'idle'; a.preen = 0; a.legsDown = false; a.flareT = 0; if (nest && pr.chick) a.feed = 1.2; }
      if (hyp(pr.x - E.px, pr.y - E.py, pr.z - E.pz) < fear * 1.2) { if (!nest) pr.occ = null; a.st = 'fly'; a.tm = 8 + R() * 10; a.legsDown = false; a.flareT = 0; }
      return;
    }
  }
}

// ---- chicks on a nest: beg when a parent lands, crouch when someone comes close
function chick(a, dt, E) {
  const N = a.nest, par = N.occ, fear = a.P.shy * E.fearK;
  settle(a, dt, N.x + Math.sin(N.yaw) * 0.12 * N.s, N.y + 0.03, N.z + Math.cos(N.yaw) * 0.12 * N.s, N.yaw + 0.6, 6);
  if (a.dp < fear) { a.hp += (-0.6 - a.hp) * lerpK(6, dt); a.rx += (0.1 - a.rx) * lerpK(4, dt); a.beg = 0; return; }
  if (par && par.st === 'idle' && par.perch === N && (a.beg > 0 || par.feed > 0 || R() < dt / 8)) {
    if (!(a.beg > 0)) a.beg = 1.8; a.beg -= dt;
    a.hp = 0.9 + 0.25 * Math.sin(E.t * 13 + a.oa); a.fold = 0.45; a.amp = 0.35; a.ph += dt * TAU * 7; a.sweep = 0.4;
    if (R() < dt / 3) E.call(a.P.call, a.x, a.y, a.z);
  } else { a.hp += (0.1 * Math.sin(E.t * 0.8 + a.oa) - a.hp) * lerpK(3, dt); }
}

// ---- wheeling and soaring birds (frigatebirds, albatross, hawk, peregrine, tropicbirds)
// P: { orbit, mode: 'soar' (dynamic soaring low over the waves) | 'hover' | 'thermal' | 'stoop' | '', sit (land on the water now and then), prey (an air flock) }
function wheeler(a, dt, E) {
  if (common(a, dt, E)) return;
  const P = a.P, F = a.F;
  switch (a.st) {
    case 'hover':
      a.tm -= dt; a.v += (0.5 - a.v) * lerpK(2, dt);
      a.x += Math.sin(a.yaw) * a.v * dt; a.z += Math.cos(a.yaw) * a.v * dt; a.y += Math.sin(E.t * 2 + a.oa) * 0.2 * dt;
      a.amp += (0.7 - a.amp) * lerpK(5, dt); a.ph += dt * TAU * 5; a.rx += (-0.45 - a.rx) * lerpK(3, dt); a.roll *= 0.95; a.fold = 0; a.sweep = 0; a.hp = 0.5; a.fan = 0.8;
      if (a.tm <= 0) { a.st = 'fly'; a.fan = 0; if (P.call) E.call(P.call, a.x, a.y, a.z); }
      return;
    case 'sitdown': {   // glide down onto the sea, feet forward
      const sea = E.sea(a.tx, a.tz), d = hyp(a.tx - a.x, a.tz - a.z);
      a.legsDown = d < 25; a.flareT = d < 8 ? 1 - d / 8 : 0;
      fly(a, a.tx, sea + 0.3, a.tz, clamp(d * 0.4, F.speed * 0.45, F.speed), dt, E, 0);
      if (d < 2 || (a.y < sea + 0.7 && d < 10)) { a.st = 'sit'; a.tm = 15 + R() * 25; E.splash(a.x, sea, a.z, 0.3 * a.s); a.legsDown = false; a.flareT = 0; }
      return;
    }
    case 'sit':
      a.tm -= dt; a.y = E.sea(a.x, a.z) - 0.08 * a.s; a.fold += (1 - a.fold) * lerpK(4, dt); a.amp *= 0.9; a.rx += (0.05 - a.rx) * lerpK(3, dt); a.roll = 0.06 * Math.sin(E.t * 1.2 + a.oa);
      a.tuck = 0; a.flare *= 0.9; a.fan *= 0.9; a.hp += (0.1 - a.hp) * lerpK(3, dt); a.yaw += dt * 0.05;
      if (a.tm <= 0 || a.dp < 30 * E.fearK) { if (a.dp >= 30 * E.fearK) a.yaw = (regionClimate().prevailingDir ?? 0) + Math.PI + (R() - 0.5) * 0.8; startTakeoff(a, E, a.dp < 30 * E.fearK, 'fly', 30 + R() * 40); }
      return;
    case 'stoop': {   // the peregrine folds and drops on the flock
      const T = P.prey; a.tm -= dt;
      const d = fly(a, T.x, T.y, T.z, 34, dt, E, 0);
      a.fold = 0.55; a.amp *= 0.8; a.sweep = 0; a.v += (34 - a.v) * lerpK(1.5, dt);
      if (d < 6 || a.tm <= 0) { T.alarm = 3; T.scatter = 1; a.st = 'pull'; a.tm = 6; if (P.call) E.call(P.call, a.x, a.y, a.z); }
      return;
    }
    case 'pull': a.tm -= dt; fly(a, a.x + Math.sin(a.yaw) * 30, P.orbit.y, a.z + Math.cos(a.yaw) * 30, F.speed, dt, E, 1); if (a.tm <= 0) { a.st = 'fly'; a.oa = Math.atan2(a.x - P.orbit.x, a.z - P.orbit.z); } return;
    case 'chase': {   // piracy (Phase 9 G): a frigatebird drops on a booby climbing away with a fish and harries it until it lets go
      const T = a.prey; a.tm -= dt;
      if (!T || T.vis === false || a.tm <= 0 || (T.st !== 'up' && T.st !== 'fly')) { a.st = 'pull'; a.tm = 4; a.prey = null; return; }   // it got away, sat down or dived
      const d = fly(a, T.x - Math.sin(T.yaw) * 1.5, T.y + 1.2, T.z - Math.cos(T.yaw) * 1.5, F.speed * 1.5, dt, E, 1);
      a.roll = clamp(a.roll * 1.4, -1.1, 1.1); a.fan = 0.7;
      if (d < 3) {   // the booby jinks and gives up its fish; the frigatebird swoops after it and climbs away
        T.yaw += (R() < 0.5 ? -1 : 1) * (0.8 + R() * 0.8); T.tm = Math.max(T.tm || 0, 1.2); E.stats.piracy = (E.stats.piracy || 0) + 1;
        a.st = 'pull'; a.tm = 4; a.prey = null;
      }
      return;
    }
  }
  if (P.mode === 'thermal') {   // circle up inside a thermal, then glide off to the next one
    if (a.thx == null) { a.thx = P.orbit.x; a.thz = P.orbit.z; a.orY = P.orbit.y; }
    const d = hyp(a.thx - a.x, a.thz - a.z);
    if (d > 45) fly(a, a.thx, a.orY, a.thz, F.speed * 1.2, dt, E, 0, 12);
    else {
      a.oa += dt * F.speed / 24 * (a.ow > 0 ? 1 : -1); a.orY += dt * 1.1;
      fly(a, a.thx + Math.sin(a.oa) * 24, a.orY, a.thz + Math.cos(a.oa) * 24, F.speed, dt, E, 0, 12);
      if (a.orY > P.orbit.y + 55) { const th = R() * TAU, r = P.orbit.r * (0.4 + R() * 0.6); a.thx = P.orbit.x + Math.sin(th) * r; a.thz = P.orbit.z + Math.cos(th) * r; a.orY = P.orbit.y + R() * 10; }
    }
    a.flapping = false; a.amp *= 0.97;
  } else {
    orbitTarget(a, P.orbit, dt, _T);
    if (P.mode === 'soar') _T.y = Math.max(E.sea(a.x, a.z) + 1.6, P.orbit.y + Math.sin(a.oa * 3 + a.hy) * P.orbit.dy);   // dynamic soaring: up into the wind, down along the waves
    fly(a, _T.x, _T.y, _T.z, F.speed, dt, E, 0, P.mode === 'soar' ? 14 : 10);
    if (P.mode === 'soar') a.roll = clamp(a.roll * 1.6 + Math.sin(a.oa * 3 + a.hy + 1.2) * 0.55, -1.25, 1.25);
  }
  if (P.mode === 'hover' && R() < dt / 25) { a.st = 'hover'; a.tm = 2.5 + R() * 3; }
  if (P.sit && R() < dt / 70 && E.g(a.x, a.z) < -3 && a.dp > 40) { a.st = 'sitdown'; a.tx = a.x + Math.sin(a.yaw) * 45; a.tz = a.z + Math.cos(a.yaw) * 45; }
  if (P.mode === 'stoop' && P.prey && P.prey.st === 'fly' && R() < dt / 40 && a.y > P.prey.y + 20) { a.st = 'stoop'; a.tm = 8; }
  if (P.pirate && a.G && R() < dt / SURFACE.piracy.every) for (const b of a.G.members) if (b !== a && b.st === 'up' && b.B.id !== 'frigate' && b.vis !== false && hyp(b.x - a.x, b.z - a.z) < SURFACE.piracy.reach) { a.st = 'chase'; a.prey = b; a.tm = SURFACE.piracy.chase; break; }
  if (P.call && R() < dt / (P.callEvery ?? 30)) E.call(P.call, a.x, a.y, a.z);
}

// ---- plunge and surface divers (terns, boobies, gannets, pelicans; puffins and guillemots rest and dive from the surface)
// P: { orbit (patrol), hover (terns), float (rest on the water after a dive), every (s between dives), style: 'plunge'|'dip'|'surf', ball (only dive near the orbit centre) }
function diver(a, dt, E) {
  const P = a.P;
  if (a.st === 'float' && P.style === 'surf' && a.dp > P.shy * E.fearK && R() < dt / 6) { a.st = 'swim'; a.tm = 6 + R() * 10; a.yaw = R() * TAU; }
  if (common(a, dt, E) || plunge(a, dt, E)) return;
  switch (a.st) {
    case 'alight': {   // surface divers settle on the water
      const sea = E.sea(a.tx, a.tz), d = hyp(a.tx - a.x, a.tz - a.z);
      a.legsDown = d < 10; a.flareT = d < 5 ? 1 - d / 5 : 0;
      fly(a, a.tx, sea + 0.25, a.tz, clamp(d * 0.6, 4, a.F.speed), dt, E, d < 8 ? 1 : 0);
      if (d < 2.5 && a.y < sea + 0.8) { a.st = 'float'; a.tm = 5 + R() * 10; E.splash(a.x, sea, a.z, 0.2 * a.s); a.legsDown = false; a.flareT = 0; }
      return;
    }
    case 'swim': {   // under the surface (puffins, guillemots, cormorants): out of sight, travelling a little
      a.tm -= dt; a.vis = false; a.x += Math.sin(a.yaw) * 0.9 * dt; a.z += Math.cos(a.yaw) * 0.9 * dt; a.y = E.sea(a.x, a.z) - 1;
      if (a.tm <= 0) { a.vis = true; a.st = 'float'; a.tm = 4 + R() * 8; a.y = E.sea(a.x, a.z); }
      return;
    }
  }
  a.st = 'fly'; a.tm -= dt;
  orbitTarget(a, P.orbit, dt, _T); fly(a, _T.x, _T.y, _T.z, a.F.speed, dt, E, 0, 6);
  if (a.tm <= 0) {
    a.tm = P.every * (0.5 + R());
    const deep = E.g(a.x, a.z) < -1.2, near = !P.ball || hyp(a.x - P.orbit.x, a.z - P.orbit.z) < 14 + a.y * 0.3;
    if (deep && a.dp > 8 && near) {
      if (P.style === 'surf') { const th = R() * TAU, r = R() * P.orbit.r * 0.6; a.tx = P.orbit.x + Math.sin(th) * r; a.tz = P.orbit.z + Math.cos(th) * r; if (E.g(a.tx, a.tz) < -1.5) a.st = 'alight'; }
      else if (P.style === 'dip') { a.st = 'dip'; a.tx = a.x + Math.sin(a.yaw) * 14; a.tz = a.z + Math.cos(a.yaw) * 14; }
      else if (a.y > 5) { a.st = P.hover ? 'hover' : 'dive'; a.ht = 0.6 + R() * 0.8; a.v = Math.min(a.v, 12); a.aim = P.ball ? Math.atan2(P.orbit.x - a.x + (R() - 0.5) * 6, P.orbit.z - a.z + (R() - 0.5) * 6) : null; }   // hover and dive turn onto the aim
    }
  }
}

/** Rings round the legs of a wading bird standing in water (Phase 9 G): often while it walks, now and then while it stands. */
function wadeRings(a, dt, E) {
  const gy = E.g(a.x, a.z);
  if (a.vis === false || a.st === 'fly' || a.st === 'takeoff' || a.st === 'roost' || a.st === 'runup' || a.y > gy + 0.3) { a.rpx = a.x; a.rpz = a.z; return; }
  const w = E.sea(a.x, a.z) - gy;
  const moved = hyp(a.x - (a.rpx ?? a.x), a.z - (a.rpz ?? a.z)); a.rpx = a.x; a.rpz = a.z;
  if (w < 0.04 || w > 1.4) return;
  a.rt = (a.rt ?? R() * 2) - dt;
  if (a.rt <= 0) { const walk = moved > dt * 0.05, W = SURFACE.ripples.wadeEvery; a.rt = walk ? W[0] * (0.7 + R() * 0.6) : W[1] * (0.6 + R() * 0.8); E.ripple(a.x, a.z, (walk ? 0.8 : 0.55) * a.s, 'wade'); }
}

// ---- herons, egrets and spoonbills: stalk the shallows, freeze, stab (spoonbills sweep); egrets roost in the mangroves at dusk
/** The place a wading spot p has moved to with the tide: up or down the shore to where the water stands as it does at p at the mean level (at most 14 m off: a wide flat is simply bare, and they walk out on it). */
export function atTide(p, E) {
  if (!TIDE.live || !p || Math.abs(TIDE.y) < 0.04) return p;
  let x = p.x, z = p.z; const want = (p.h ?? E.g(x, z)) + TIDE.y;
  for (let k = 0; k < 3; k++) { const e = 1.5, d = want - E.g(x, z), gx = (E.g(x + e, z) - E.g(x - e, z)) / (2 * e), gz = (E.g(x, z + e) - E.g(x, z - e)) / (2 * e), s = Math.max(gx * gx + gz * gz, 9e-4), l = Math.min(1, 7 * Math.sqrt(s) / Math.max(Math.abs(d), 1e-6)); x += gx * d / s * l; z += gz * d / s * l; }
  const m = Math.hypot(x - p.x, z - p.z), q = m > 14 ? 14 / m : 1; return { x: p.x + (x - p.x) * q, z: p.z + (z - p.z) * q };
}
function pickNear(a, list, r) {
  if (!list || !list.length) return null;
  for (let i = 0; i < 10; i++) { const p = list[(R() * list.length) | 0]; if (hyp(p.x - a.x, p.z - a.z) < r) return p; }
  return null;
}
function wader(a, dt, E) {
  if (common(a, dt, E)) return;
  const P = a.P, fear = P.shy * E.fearK * (E.boat ? 1.4 : 1), wantRoost = P.roosts && P.roosts.length && (a.noct ? E.hour > a.roostH && E.hour < a.wakeH : E.hour > a.roostH || E.hour < a.wakeH);   // noct: night herons roost by day
  const ground = (k = 8) => { a.y += (E.g(a.x, a.z) - a.y) * lerpK(k, dt); };
  const standPose = (hp, neck) => { a.hp += (hp - a.hp) * lerpK(10, dt); a.neck += (neck - a.neck) * lerpK(8, dt); a.fold += (1 - a.fold) * lerpK(6, dt); a.amp *= 0.85; a.roll *= 0.9; a.rx *= 0.9; a.sweep *= 0.9; a.tuck *= 0.8; a.flare *= 0.8; a.fan *= 0.8; };
  const nk = a.B.sh.neck ?? 1;
  switch (a.st) {
    case 'idle': case 'freeze':
      a.st = 'freeze'; a.tm -= dt; standPose(0.45, 0.82 * nk); a.lamp *= 0.85; ground();
      if (P.sweep) { a.st = 'stalk'; a.tm = 4 + R() * 4; const p = atTide(pickNear(a, P.spots, 10), E); if (p) { a.tx = p.x; a.tz = p.z; } break; }
      if (a.tm <= 0) { if (R() < 0.45) { a.st = 'strike'; a.tm = 0.55; } else { const p = atTide(pickNear(a, P.spots, 14 + (TIDE.live ? 12 : 0)), E); if (p && E.g((p.x + a.x) / 2, (p.z + a.z) / 2) > TIDE.y - 0.35) { a.tx = p.x; a.tz = p.z; a.st = 'stalk'; } a.tm = 2 + R() * 5; } }
      break;
    case 'stalk':
      if (P.sweep) {   // head down, bill swinging side to side, walking slowly
        a.tm -= dt; standPose(1.0, 0.95 * nk); a.yaw += Math.sin(E.t * 2.6 + a.oa) * 1.6 * dt;
        if (stepTo(a, a.tx, a.tz, P.speed, dt) || a.tm <= 0) { const p = atTide(pickNear(a, P.spots, 10), E); if (p && E.g((p.x + a.x) / 2, (p.z + a.z) / 2) > TIDE.y - 0.35) { a.tx = p.x; a.tz = p.z; } a.tm = 4 + R() * 4; }
      } else { standPose(0.25, 1.08 * nk); if (stepTo(a, a.tx, a.tz, P.speed, dt)) { a.st = 'freeze'; a.tm = 2 + R() * 5; } }
      ground(); break;
    case 'strike': {
      a.tm -= dt; const k = 0.55 - a.tm;
      if (k < 0.18) { a.hp += (1.35 - a.hp) * lerpK(30, dt); a.neck += (1.7 * nk - a.neck) * lerpK(30, dt); }
      else { a.hp += (0.2 - a.hp) * lerpK(8, dt); a.neck += (1.0 * nk - a.neck) * lerpK(8, dt); }
      if (k > 0.16 && !a.splashed) { a.splashed = true; const f = 0.55 * a.s; E.splash(a.x + Math.sin(a.yaw) * f, E.sea(a.x, a.z), a.z + Math.cos(a.yaw) * f, 0.12 * a.s); }
      if (a.tm <= 0) { a.splashed = false; a.st = R() < 0.35 ? 'swallow' : 'freeze'; a.tm = R() < 0.35 ? 0.9 : 2 + R() * 3; }
      ground(); break;
    }
    case 'swallow': a.tm -= dt; standPose(-0.7, 1.15 * nk); if (a.tm <= 0) { a.st = 'freeze'; a.tm = 3 + R() * 4; } ground(); break;
    case 'fly': {
      const dd = hyp(a.tx - a.x, a.tz - a.z);
      a.legsDown = dd < 12; a.flareT = dd < 5 ? 1 - dd / 5 : 0;
      const d = fly(a, a.tx, a.ty + Math.min(6, dd * 0.15), a.tz, clamp(dd * 0.6, 2, a.F.speed), dt, E, dd < 6 ? 1 : 0);
      if (d < 1.2) { a.st = a.roosting ? 'roost' : 'freeze'; a.tm = 2 + R() * 3; a.y = a.ty; a.legsDown = false; a.flareT = 0; }
      break;
    }
    case 'roost':
      settle(a, dt, a.tx, a.ty, a.tz, a.yaw); a.hp += (0.15 - a.hp) * lerpK(4, dt); a.neck += (0.6 * nk - a.neck) * lerpK(4, dt);
      if (!wantRoost && a.dp > fear) { const p = atTide(pickNear(a, P.spots, 120), E); if (p) { a.roosting = false; a.tx = p.x; a.tz = p.z; a.ty = E.g(p.x, p.z); a.yaw = Math.atan2(p.x - a.x, p.z - a.z); startTakeoff(a, E, false, 'fly', 0); } }
      return;
  }
  if (a.st !== 'takeoff' && a.st !== 'fly' && a.st !== 'roost') {
    if (wantRoost && !a.roosting) {
      const r = P.roosts[a.roostI % P.roosts.length]; a.roosting = true; a.tx = r.x; a.ty = r.y; a.tz = r.z; a.yaw = Math.atan2(r.x - a.x, r.z - a.z); startTakeoff(a, E, false, 'fly', 0);
    } else if (a.d3 < fear) {
      const dx = a.x - E.px, dz = a.z - E.pz; let best = null, bs = -1e9;
      for (let i = 0; i < 8 && P.spots.length; i++) { const p = P.spots[(R() * P.spots.length) | 0], s = (p.x - a.x) * dx + (p.z - a.z) * dz - Math.abs(hyp(p.x - a.x, p.z - a.z) - 50) * 3; if (s > bs) { bs = s; best = p; } }
      if (best) { best = atTide(best, E); a.tx = best.x; a.tz = best.z; a.ty = E.g(best.x, best.z); startTakeoff(a, E, true, 'fly', 0); if (P.call) E.call(P.call, a.x, a.y, a.z); }
    }
  }
}
/** Walk toward (tx, tz) on the ground. True on arrival. */
function stepTo(a, tx, tz, spd, dt) {
  const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
  if (d < 0.04) { a.lamp += (0 - a.lamp) * lerpK(8, dt); return true; }
  const st = Math.min(d, spd * dt), ux = dx / d, uz = dz / d;
  a.x += ux * st; a.z += uz * st;
  turnSmooth(a, Math.atan2(ux, uz), 5, dt);
  a.lph += st / (a.stride * a.s) * Math.PI; a.lamp += (a.legAmp - a.lamp) * lerpK(10, dt);
  return d - st < 0.04;
}

// ---- shorebirds running at the waterline, and ibis probing the mud, in a ground flock F = { x, z, spots, t, gen, alarm }
function shorebird(a, dt, E) {
  const P = a.P, F = a.G;
  if (a.st === 'takeoff' || a.st === 'fly') {
    const dd = hyp(a.tx - a.x, a.tz - a.z);
    a.legsDown = dd < 4; a.flareT = dd < 2.5 ? 1 - dd / 2.5 : 0;
    const d = fly(a, a.tx, E.g(a.tx, a.tz) + 0.4 + Math.min(3, dd * 0.2), a.tz, clamp(dd, 2, a.F.speed), dt, E, a.st === 'takeoff' ? 1 : 0);
    a.tm -= dt; if (a.tm <= 0) a.st = 'fly';
    if (d < 0.8) { a.st = 'probe'; a.tm = 0.5; a.legsDown = false; a.flareT = 0; }
    return;
  }
  a.fold += (1 - a.fold) * lerpK(10, dt); a.amp *= 0.8; a.roll *= 0.8; a.rx *= 0.8; a.sweep = 0; a.tuck *= 0.8; a.flare *= 0.8; a.fan *= 0.8;
  if (a.st === 'run') {
    if (stepTo(a, a.tx, a.tz, P.speed, dt)) { a.st = 'probe'; a.tm = 0.4 + R() * 1.6; }
    a.hp += (0.1 - a.hp) * lerpK(10, dt);
  } else {
    a.tm -= dt; a.hp = 0.2 + 0.9 * Math.max(0, Math.sin(E.t * (P.peck ?? 13) + a.oa)) ** 2; a.lamp *= 0.7; turnSmooth(a, a.yaw, 5, dt);   // a turn in hand runs out
    if (a.tm <= 0) { for (let k = 0; k < 5; k++) { a.tx = F.x + (R() - 0.5) * F.spread; a.tz = F.z + (R() - 0.5) * F.spread; const h = E.g(a.tx, a.tz) - TIDE.y; if (h > F.lo && h < F.hi) break; a.tx = F.x; a.tz = F.z; } a.st = 'run'; }
  }
  if (a.dp < P.shy * E.fearK && !F.alarm) {   // the whole flock moves off together
    F.alarm = 2; E.stats.flushes++; const dx = F.x - E.px, dz = F.z - E.pz; let best = null, bs = -1e9;
    for (let i = 0; i < 10; i++) { const p = F.spots[(R() * F.spots.length) | 0], dd = hyp(p.x - F.x, p.z - F.z); const s = (p.x - F.x) * dx + (p.z - F.z) * dz - Math.abs(dd - 35) * 4; if (s > bs) { bs = s; best = p; } }
    if (best) { best = atTide(best, E); F.x = best.x; F.z = best.z; F.gen++; if (P.call) E.call(P.call, a.x, a.y, a.z); }
  }
  if (a.flk !== F.gen) {
    a.flk = F.gen; a.tx = F.x + (R() - 0.5) * F.spread * 0.7; a.tz = F.z + (R() - 0.5) * F.spread * 0.7;
    if (hyp(a.tx - a.x, a.tz - a.z) > 7) { a.st = 'takeoff'; a.tm = 0.6; a.v = 2; a.pitch = 0.4; }   // (fly() banks round toward the new spot) else a.st = 'run';
  }
  a.y += (E.g(a.x, a.z) - a.y) * lerpK(10, dt);
}
function groundFlockTick(F, dt, E) {
  if (F.alarm) F.alarm = Math.max(0, F.alarm - dt);
  F.t -= dt; if (TIDE.jump) F.t = 0;
  if (F.t <= 0 && F.spots.length) { for (let i = 0; i < 6; i++) { const p = atTide(F.spots[(R() * F.spots.length) | 0], E); if (hyp(p.x - F.x, p.z - F.z) < (TIDE.live ? 22 : 14)) { F.x = p.x; F.z = p.z; F.gen++; break; } } F.t = 15 + R() * 25; }
}

// ---- air flocks: parrots between groves, swifts round the peak, kittiwakes and sooty terns wheeling over the colony.
// F = { x, y, z, yaw, v, st: 'fly'|'land'|'perch', orbit, oa, ow, perches, members, tm, perchT [a, b], flyT [a, b], spread, shy, call }
// Each member keeps an offset from the moving centre (rotated with the flock's heading), so the flock turns together.
function airFlockTick(F, dt, E) {
  if (F.alarm > 0) F.alarm -= dt;
  if (F.scatter > 0) F.scatter = Math.max(0, F.scatter - dt * 0.4);
  if (F.st === 'perch' || F.st === 'land') {
    F.tm -= dt;
    if (F.st === 'land') { let n = 0; for (const a of F.members) if (a.st === 'idle') n++; if (n === F.members.length || F.tm < -25) { F.st = 'perch'; F.tm = F.perchT[0] + R() * (F.perchT[1] - F.perchT[0]); } }
    if (F.flush || (F.st === 'perch' && F.tm <= 0 && E.night < 0.5)) {
      if (F.flush) E.stats.flushes++;
      F.flush = false; F.st = 'fly'; F.tm = F.flyT[0] + R() * (F.flyT[1] - F.flyT[0]); F.gen++;
      for (const a of F.members) if (a.perch) a.perch.occ = null;
      if (F.call) E.call(F.call, F.x, F.y, F.z);
      let cx = 0, cz = 0, cy = 0; for (const a of F.members) { cx += a.x; cy += a.y; cz += a.z; } const n = F.members.length || 1;
      F.x = cx / n; F.y = cy / n + 2; F.z = cz / n; F.oa = Math.atan2(F.x - F.orbit.x, F.z - F.orbit.z);
    }
    if (F.st !== 'fly') return;
  }
  F.oa += F.ow * dt;
  const O = F.orbit, r = O.r * (1 + 0.25 * Math.sin(F.oa * 1.7 + F.ph));
  const nx = O.x + Math.sin(F.oa) * r, nz = O.z + Math.cos(F.oa) * r, ny = O.y + Math.sin(F.oa * 2.3 + F.ph) * (O.dy ?? 3);
  const k = lerpK(2, dt), mx = (nx - F.x) * k, mz = (nz - F.z) * k;
  if (Math.abs(mx) + Math.abs(mz) > 1e-5) F.yaw = Math.atan2(mx, mz);
  F.x += mx; F.y += (ny - F.y) * k; F.z += mz;
  F.v = Math.abs(F.ow) * r;
  if (F.perches.length) {
    F.tm -= dt * (E.night > 0.5 ? 4 : 1);   // at night they go to roost
    if (F.tm <= 0) {   // settle as a group on a free cluster of perches the player is not standing next to
      const fear = F.shy * E.fearK * 2.2, c = F.perches[(R() * F.perches.length) | 0];
      if (hyp(c.x - E.px, c.z - E.pz) > fear) {
        const near = F.perches.filter((p) => !p.occ && hyp(p.x - c.x, p.z - c.z) < 30);
        if (near.length >= F.members.length) { F.members.forEach((a, i) => { a.perch = near[i]; near[i].occ = a; a.st = 'land'; }); F.st = 'land'; F.tm = 0; return; }
      }
      F.tm = 6 + R() * 6;
    }
  }
}
function flocker(a, dt, E) {
  if (common(a, dt, E)) return;
  const F = a.G, fear = F.shy * E.fearK;
  if (F.st === 'fly' || !a.perch) {
    if (a.st === 'idle') { startTakeoff(a, E, false, 'fly', 0); a.tm = 0.5 + R() * 0.6; return; }
    a.st = 'fly';
    const c = Math.cos(F.yaw), s = Math.sin(F.yaw), sc = 1 + F.scatter * 4;
    const ox = a.fox * sc + Math.sin(E.t * 0.9 + a.oa) * F.spread * 0.15, oz = a.foz * sc;
    const tx = F.x + c * ox + s * oz, tz = F.z - s * ox + c * oz, ty = F.y + a.foy * sc + Math.sin(E.t * 1.3 + a.hy) * 0.6;
    const d = hyp(tx - a.x, tz - a.z, ty - a.y);
    a.legsDown = false; a.flareT = 0;
    fly(a, tx, ty, tz, clamp(F.v + d * 0.9 - 1.5, a.F.speed * 0.6, a.F.speed * 1.6), dt, E, d > 10 ? 1 : 0, 3);
    if (F.call && R() < dt / (F.callEvery ?? 12)) E.call(F.call, a.x, a.y, a.z);
    return;
  }
  const pr = a.perch;
  if (a.st !== 'idle') {
    const d = approach(a, dt, E, pr.x, pr.y, pr.z, a.F.speed);
    if (d < 0.7) { a.st = 'idle'; a.legsDown = false; a.flareT = 0; }
    return;
  }
  settle(a, dt, pr.x, pr.y, pr.z, pr.yaw);
  if (a.preen > 0) { a.preen -= dt; a.hp += (1.0 - a.hp) * lerpK(8, dt); } else { a.hp += (0.1 * Math.sin(E.t * 0.7 + a.oa) - a.hp) * lerpK(4, dt); if (R() < dt / 12) a.preen = 0.8 + R(); }
  if (F.call && R() < dt / ((F.callEvery ?? 12) * 2)) E.call(F.call, a.x, a.y, a.z);
  if (a.d3 < fear) F.flush = true;
}

// ---- hummingbirds, bananaquits and warblers: wait on a twig, then dart to flowers or leaves round it and hover at each
// P: { perches, spots (flower points { x, y, z }), shy, call, callEvery }. Short hops are flown straight (no turning circle).
function dartTo(a, tx, ty, tz, dt, E) {
  const dx = tx - a.x, dy = ty - a.y, dz = tz - a.z, d = Math.hypot(dx, dy, dz);
  if (d > 1e-4) { const v = Math.min(a.F.speed, d * 3 + 0.4) * dt, k = Math.min(1, v / d); a.x += dx * k; a.y += dy * k; a.z += dz * k; if (dx * dx + dz * dz > 1e-6) turnSmooth(a, Math.atan2(dx, dz), 9, dt); }
  a.fold += (0 - a.fold) * lerpK(12, dt); a.amp += (a.F.flapAmp - a.amp) * lerpK(10, dt); a.ph += dt * TAU * a.F.hz; a.sweep *= 0.8;
  a.rx += (-0.35 - a.rx) * lerpK(8, dt); a.roll *= 0.85; a.tuck += (1 - a.tuck) * lerpK(8, dt); a.lamp = 0; a.legsDown = false;
  return d;
}
function nectar(a, dt, E) {
  if (common(a, dt, E)) return;
  const P = a.P, fear = P.shy * E.fearK, pr = a.perch;
  switch (a.st) {
    case 'idle': {
      settle(a, dt, pr.x, pr.y, pr.z, a.lookYaw ?? pr.yaw, 14); a.tm -= dt;
      if (R() < dt / 1.5) a.lookYaw = pr.yaw + (R() - 0.5) * 2.6;   // quick looks about
      a.hp += (0.15 * Math.sin(E.t * 4 + a.oa) - a.hp) * lerpK(8, dt);
      if (P.call && R() < dt / (P.callEvery ?? 25)) E.call(P.call, a.x, a.y, a.z);
      if (a.d3 < fear) { let best = pr, bd = 0; for (let i = 0; i < 6; i++) { const p = P.perches[(R() * P.perches.length) | 0], d = hyp(p.x - E.px, p.z - E.pz); if (d > bd) { bd = d; best = p; } } a.perch = best; a.st = 'back'; E.stats.flushes++; }
      else if (a.tm <= 0 && E.night < 0.5 && P.spots.length) { a.visits = 2 + ((R() * 4) | 0); a.st = 'go'; a.fl = pickNear(a, P.spots, 12) || P.spots[(R() * P.spots.length) | 0]; }
      return;
    }
    case 'go': { const f = a.fl; if (dartTo(a, f.x, f.y, f.z, dt, E) < 0.12) { a.st = 'hover'; a.ht = 0.8 + R() * 1.8; } return; }
    case 'hover': {   // at the flower: wings a blur, body tipped up, bill in
      const f = a.fl; a.ht -= dt; dartTo(a, f.x + Math.sin(E.t * 5 + a.oa) * 0.03, f.y, f.z, dt, E); a.rx += (-0.85 - a.rx) * lerpK(8, dt); a.hp += (0.5 - a.hp) * lerpK(8, dt);
      if (a.ht <= 0) { if (--a.visits > 0) { a.fl = pickNear(a, P.spots, 6) || a.fl; a.st = 'go'; } else a.st = 'back'; }
      if (a.d3 < fear * 0.6) a.st = 'back';
      return;
    }
    default: {   // 'back' to the perch
      const p = a.perch; if (dartTo(a, p.x, p.y, p.z, dt, E) < 0.08) { a.st = 'idle'; a.tm = 2 + R() * 7; }
    }
  }
}

// ---- kingfishers: watch from a branch, hover over the channel, dive, carry the fish back to the branch
function kingfisher(a, dt, E) {
  if (common(a, dt, E)) return;
  const P = a.P, fear = P.shy * E.fearK;
  switch (a.st) {
    case 'idle': {
      const pr = a.perch; settle(a, dt, pr.x, pr.y, pr.z, pr.yaw); a.tm -= dt;
      a.hp += (0.35 + 0.1 * Math.sin(E.t * 0.9 + a.oa) - a.hp) * lerpK(4, dt);
      if (a.d3 < fear) {   // move to another branch away from the player
        let best = null, bs = -1e9; for (let i = 0; i < 8; i++) { const p = P.perches[(R() * P.perches.length) | 0], s = hyp(p.x - E.px, p.z - E.pz) - Math.abs(hyp(p.x - a.x, p.z - a.z) - 30); if (s > bs) { bs = s; best = p; } }
        if (best) { a.perch = best; startTakeoff(a, E, true, 'back', 0); if (P.call) E.call(P.call, a.x, a.y, a.z); }
      } else if (a.tm <= 0) {
        const w = pickNear(a, P.water, 18);
        if (w && E.night < 0.5) { a.tx = w.x; a.tz = w.z; startTakeoff(a, E, false, 'go', 0); } a.tm = 8 + R() * 14;
        if (P.call && R() < 0.4) E.call(P.call, a.x, a.y, a.z);
      }
      return;
    }
    case 'go': { const d = fly(a, a.tx, E.sea(a.tx, a.tz) + 3.5, a.tz, clamp(hyp(a.tx - a.x, a.tz - a.z) * 0.8, 3, a.F.speed), dt, E, 0); if (d < 1.6) { a.st = 'hover'; a.ht = 1 + R() * 1.6; a.back = 'back'; } return; }
    case 'back': {
      const pr = a.perch, d = approach(a, dt, E, pr.x, pr.y, pr.z, a.F.speed);
      if (d < 0.6) { a.st = 'idle'; a.tm = 6 + R() * 10; a.legsDown = false; a.flareT = 0; }
      return;
    }
  }
  if (plunge(a, dt, E)) return;
  a.st = 'back';
}

// ---------------------------------------------------------------------------------------------
// 5. Island recipes: who lives where. Run from island-life.js's survey of each island (S: wet, beach, shallow, water, rock,
//    grass, cliff, edge points { x, z, h, sl, dx, dz } (dx, dz downhill); veg, palms, rocks, mangroves props { x, y, z, top, r }).
// ---------------------------------------------------------------------------------------------
class BirdColony {
  constructor(I, world, rng, C) {
    this.I = I; this.world = world; this.rng = rng; this.C = C; this.rep = C ? C.rep : null;
    this.agents = []; this.air = []; this.ground = []; this.nests = [];
  }
  rand(a, b) { return a + (b - a) * this.rng(); }
  add(id, brain, x, y, z, o = {}) {
    const B = BY[id], a = makeBird(B, brain, x, y, z, o);
    if (o.s == null) a.s = (B.sh.s ?? 1) * this.rand(0.92, 1.08);
    this.agents.push(a); return a;
  }
  perchers(id, perches, n, o) {
    const rng = this.rng, list = [];
    const plist = perches.map((p) => ({ x: p.x, y: p.y, z: p.z, yaw: p.yaw ?? rng() * TAU, occ: null }));
    for (const pr of pickSpread(rng, plist, n, o.gap ?? 0.8)) {
      const a = this.add(id, percher, pr.x, pr.y, pr.z, { perch: pr, drying: o.style === 'dry' && rng() < 0.6, fold: 1, yaw: pr.yaw,
        P: { perches: plist, orbit: o.orbit, shy: o.shy, restless: o.restless, style: o.style, call: o.call, callEvery: o.callEvery, mob: o.mob },
        orR: o.orbit.r * this.rand(0.6, 1.2), orY: o.orbit.y + this.rand(-3, 6), ow: (rng() < 0.5 ? -1 : 1) * this.rand(0.12, 0.22) * 22 / Math.max(10, o.orbit.r) });
      pr.occ = a; list.push(a);
    }
    return list;
  }
  flyers(id, brain, n, o) {
    const rng = this.rng, O = o.orbit, B = BY[id], list = [];
    for (let i = 0; i < n; i++) {
      const oa = rng() * TAU, r = O.r * this.rand(0.55, 1.15), y = O.y + this.rand(-(O.spread ?? 4), O.spread ?? 4), dir = rng() < 0.5 ? -1 : 1;
      list.push(this.add(id, brain, O.x + Math.sin(oa) * r, y, O.z + Math.cos(oa) * r, { P: o, st: 'fly', always: true, fold: 0,
        orR: r, orY: y, oa, ow: dir * B.F.speed / r * this.rand(0.8, 1.1), yaw: oa + dir * Math.PI / 2, v: B.F.speed, tm: rng() * (o.every ?? 10), flyNeck: o.flyNeck, flyHp: o.flyHp }));
    }
    return list;
  }
  /** A flock in the air that turns together, and (with perches) settles together and flushes together. */
  airFlock(id, n, o) {
    const rng = this.rng, O = o.orbit, sp = o.spread ?? 6;
    const F = { id, x: O.x + O.r, y: O.y, z: O.z, yaw: 0, v: o.speed, st: 'fly', orbit: O, oa: rng() * TAU, ow: (rng() < 0.5 ? -1 : 1) * o.speed / Math.max(8, O.r), ph: rng() * 9,
      perches: (o.perches || []).map((p) => ({ x: p.x, y: p.y, z: p.z, yaw: p.yaw ?? rng() * TAU, occ: null })), members: [], tm: this.rand(5, 20),
      perchT: o.perchT ?? [20, 50], flyT: o.flyT ?? [15, 30], spread: sp, shy: o.shy ?? 8, call: o.call, callEvery: o.callEvery, gen: 0, alarm: 0, scatter: 0, flush: false };
    F.x = O.x + Math.sin(F.oa) * O.r; F.z = O.z + Math.cos(F.oa) * O.r;
    for (let i = 0; i < n; i++) {
      let fox = (rng() - 0.5) * 2 * sp, foz = (rng() - 0.5) * 1.6 * sp, foy = (rng() - 0.5) * 0.6 * sp;
      if (o.pairs) { const k = i >> 1; fox = (k - n / 4) * sp * 0.9 + (i & 1) * 1.4; foz = -k * 2.5 + (i & 1) * 0.4; foy = (i & 1) * 0.3; }   // macaws fly in pairs, wingtip to wingtip
      const a = this.add(id, flocker, F.x + fox, F.y + foy, F.z + foz, { G: F, fox, foy, foz, st: 'fly', always: true, fold: 0, v: o.speed, yaw: F.oa + (F.ow > 0 ? 1 : -1) * Math.PI / 2 });
      F.members.push(a);
    }
    this.air.push(F);
    return F;
  }
  /** A flock walking the sand or mud (sanderlings, plovers, ibis, oystercatchers). */
  groundFlock(id, n, c, o) {
    const g = this.world.groundAt, rng = this.rng, B = BY[id];
    const F = { id, x: c.x, z: c.z, spots: o.spots, t: 20, gen: 0, alarm: 0, spread: o.spread ?? 7, lo: o.lo ?? -0.06, hi: o.hi ?? 0.7, members: [] };
    for (let i = 0; i < n; i++) {
      const x = c.x + (rng() - 0.5) * F.spread * 0.7, z = c.z + (rng() - 0.5) * F.spread * 0.7;
      F.members.push(this.add(id, shorebird, x, g(x, z), z, { G: F, fold: 1, P: { shy: o.shy, speed: o.speed, call: i === 0 ? o.call : null, peck: o.peck }, st: 'probe', tm: rng(), yaw: rng() * TAU,
        stride: 0.55 * (B.sh.s ?? 1), legAmp: 0.8, flk: 0 }));
    }
    this.ground.push(F);
    return F;
  }
  /** A nesting colony: one adult per nest (it always comes back to its own), chicks on some nests. */
  colony(id, sites, o) {
    const rng = this.rng, list = [];
    for (const p of sites) {
      const N = { x: p.x, y: p.y, z: p.z, yaw: p.yaw ?? rng() * TAU, s: (o.nestS ?? 0.7) * this.rand(0.85, 1.15), col: o.nest ?? null, occ: null, chick: null };
      const a = this.add(id, percher, N.x, N.y, N.z, { perch: N, fold: 1, yaw: N.yaw,
        P: { perches: null, orbit: o.orbit, shy: o.shy, restless: o.restless, style: 'nest', call: o.call, callEvery: o.callEvery, mob: o.mob },
        orR: o.orbit.r * this.rand(0.6, 1.2), orY: o.orbit.y + this.rand(-2, 6), ow: (rng() < 0.5 ? -1 : 1) * this.rand(0.3, 0.5) * 9 / Math.max(10, o.orbit.r) });
      N.occ = a; this.nests.push(N); list.push(a);
      if (rng() < (o.chick ?? 0.5)) N.chick = this.add('chick', chick, N.x, N.y, N.z, { nest: N, s: 0.34 * Math.sqrt(a.s), yaw: N.yaw + 0.6, P: { shy: o.shy * 0.6, call: o.chickCall ?? 'chick' }, standRx: -0.3 });
    }
    return list;
  }
  /** Nectar birds (hummingbirds, bananaquits, warblers) round a few bushes: each keeps its own twig. */
  nectar(id, n, fl, o) {
    const rng = this.rng, list = [];
    if (!fl.perches.length || !fl.spots.length) return list;
    for (let i = 0; i < n; i++) { const pr = fl.perches[i % fl.perches.length]; list.push(this.add(id, nectar, pr.x, pr.y, pr.z, { perch: pr, yaw: pr.yaw, fold: 1, P: { perches: fl.perches, spots: fl.spots, shy: o.shy ?? 4, call: o.call, callEvery: o.callEvery }, tm: rng() * 6 })); }
    return list;
  }
  due(ctx) { return ctx.pace && ctx.pace.due(); }
}
const flat = (p) => ({ x: p.x, y: p.h, z: p.z, yaw: Math.atan2(p.dx || 0, p.dz || 1) });
const treeTops = (list, rng) => list.map((p) => { const a = rng() * TAU, r = (p.r || 1) * 0.35; return { x: p.x + Math.sin(a) * r, y: p.top - 0.15, z: p.z + Math.cos(a) * r, yaw: rng() * TAU }; });

/** Twigs to wait on and flowers or leaves to visit round a few bushes or trees near (x, z): for the nectar birds. */
function flowersNear(list, rng, x, z, r, n = 12) {
  const near = nearList(list, x, z, r, n), perches = [], spots = [];
  for (const p of near) {
    const top = p.top ?? p.y ?? 2, rr = Math.max(0.6, (p.r || 1) * 0.55);
    perches.push({ x: p.x + (rng() - 0.5) * rr * 0.6, y: top - 0.2 - rng() * 0.5, z: p.z + (rng() - 0.5) * rr * 0.6, yaw: rng() * TAU });
    for (let k = 0; k < 4; k++) { const a = rng() * TAU; spots.push({ x: p.x + Math.sin(a) * rr, y: top - 0.3 - rng() * Math.min(1.6, top * 0.4), z: p.z + Math.cos(a) * rr }); }
  }
  return { perches, spots };
}
const NOON = { roostH: 7.2, wakeH: 18.3 };   // night herons: in the trees from early morning to dusk
const RECIPES = {
  *home(Bc, S, ctx) {
    const { world, rng, I } = Bc, g = world.groundAt;
    const D = world.dock;
    if (D) {   // laughing gulls on the dock posts (the field notes: the common harbour gull)
      const x0 = D.x, y = D.y ?? 1.15, perches = [];
      for (let z = D.zroot - 1; z > D.zend + 0.2; z -= 3.4) for (const sx of [-1.1, 1.1]) perches.push({ x: x0 + sx + (z < D.zend + 3.6 ? Math.max(0, sx) * 1.6 : 0), y: y + 0.44, z, yaw: sx > 0 ? Math.PI / 2 : -Math.PI / 2 });
      perches.push({ x: x0 + 2.35, y: y + 0.9, z: D.zend - 0.1, yaw: Math.PI }, { x: x0 - 1.1, y: y + 0.9, z: D.zend - 0.1, yaw: Math.PI });
      Bc.perchers('laughing', perches.slice(0, -2), 5, { orbit: { x: x0, z: D.zend - 10, r: 22, y: 12, dy: 3 }, shy: 5, restless: 1 / 150, call: 'laugh', callEvery: 45, gap: 3 });
      Bc.perchers('pelican', perches.slice(-2), 2, { orbit: { x: x0, z: D.zend - 20, r: 30, y: 9, dy: 2 }, shy: 7, restless: 1 / 200, gap: 1 });   // pelicans on the dock end (the field notes)
    }
    // a little blue heron in the quiet pools
    const shallows = S.shallow.concat(S.wet).filter((p) => p.h > -0.3 && p.h < 0.02);
    for (const p of pickSpread(rng, shallows, 1, 30)) Bc.add('littleblue', wader, p.x, g(p.x, p.z), p.z, { yaw: rng() * TAU, P: { spots: shallows, shy: 14, speed: 0.22, call: 'heron' }, st: 'freeze', tm: rng() * 4, flyNeck: 0.5, flyHp: -0.3, stride: 0.45, legAmp: 0.5 });
    yield 'birds-home';
    // terns fishing over the reef
    const reef = world.reef || { x: 30, z: 60 };   // the home recipe runs at home, where world.reef answers; null away (regiongate.js)
    Bc.flyers('tern', diver, 3, { orbit: { x: reef.x, z: reef.z, r: 40, y: 10, spread: 3, dy: 2 }, hover: true, every: 10, call: 'tern', shy: 6 });
    yield 'birds-home-2';
    // birds of Driftwood Key from the field notes (agent birding): a green heron in the pools, an osprey over the bay, a kiskadee on the dock
    for (const p of pickSpread(rng, shallows, 1, 30)) Bc.add('greenheron', wader, p.x, g(p.x, p.z), p.z, { yaw: rng() * TAU, P: { spots: shallows, shy: 8, speed: 0.12, call: 'skeow' }, st: 'freeze', tm: rng() * 4, flyNeck: 0.5, flyHp: -0.3, stride: 0.4, legAmp: 0.5 });
    Bc.flyers('osprey', diver, 1, { orbit: { x: reef.x, z: reef.z, r: 90, y: 24, spread: 3, dy: 3 }, hover: true, every: 18, call: 'osprey', shy: 8 });
    if (D) { const posts = [{ x: D.x + 1.1, y: (D.y ?? 1.15) + 0.44, z: D.zroot - 4, yaw: Math.PI / 2 }, { x: D.x - 1.1, y: (D.y ?? 1.15) + 0.44, z: D.zroot - 8, yaw: -Math.PI / 2 }];
      const water = S.shallow.concat(S.water).filter((p) => p.h < -0.4 && hyp(p.x - D.x, p.z - (D.zroot + D.zend) / 2) < 60);
      if (water.length) Bc.add('kiskadee', kingfisher, posts[0].x, posts[0].y, posts[0].z, { perch: posts[0], yaw: posts[0].yaw, P: { perches: posts, water, shy: 6, call: 'kiskadee' }, tm: rng() * 8 }); }
    const crowns = S.palms.concat(S.veg).filter((p) => (p.top ?? 0) > 1.5);
    const roosts = treeTops(crowns.slice(0, 40), rng);
    // a kestrel hovering over the grass, anis in the scrub
    Bc.flyers('kestrel', wheeler, 1, { orbit: { x: I.x, z: I.z, r: Math.min(90, I.r * 0.5), y: 16, spread: 3, dy: 2 }, mode: 'hover', call: 'killy', callEvery: 50 });
    const scrub = treeTops(S.veg.concat(S.palms), rng).filter((p) => p.y > 1);
    if (scrub.length > 10) { const c = scrub[(rng() * scrub.length) | 0]; Bc.airFlock('ani', 6, { orbit: { x: c.x, z: c.z, r: 30, y: c.y + 6, dy: 2 }, perches: nearList(scrub, c.x, c.z, 70, 24), speed: 7, spread: 4, shy: 9, call: 'ani', callEvery: 10, perchT: [25, 60], flyT: [8, 16] }); }
    // emeralds and bananaquits in the garden by the hut, zenaida doves and a woodpecker in the trees
    const hut = world.hut || { x: I.x, z: I.z };
    Bc.nectar('emerald', 2, flowersNear(S.veg.concat(S.palms), rng, hut.x, hut.z, 70, 6), { shy: 3, call: 'hum', callEvery: 18 });
    Bc.nectar('bananaquit', 2, flowersNear(S.veg, rng, hut.x + 30, hut.z - 20, 90, 8), { shy: 3, call: 'quit', callEvery: 12 });
    if (roosts.length) { Bc.perchers('zenaida', roosts, 3, { orbit: { x: hut.x, z: hut.z, r: 40, y: 10, dy: 2 }, shy: 6, restless: 1 / 70, call: 'coo', callEvery: 30, gap: 4 });
      Bc.perchers('woodpecker', roosts, 1, { orbit: { x: hut.x, z: hut.z, r: 50, y: 10, dy: 2 }, shy: 7, restless: 1 / 60, call: 'churr', callEvery: 35 }); }
  },
  *atoll(Bc, S, ctx) {
    const { I, rng } = Bc, A = ctx.anchors || {};
    const lag = A.lagoon || { x: I.x, z: I.z, r: I.r * 0.5 };
    Bc.flyers('frigate', wheeler, 4, { orbit: { x: I.x, z: I.z, r: 120, y: 70, spread: 15, dy: 4 } });
    for (const id of ['royaltern', 'sandwich']) Bc.flyers(id, diver, 3, { orbit: { x: lag.x, z: lag.z, r: (lag.r || 200) * 0.6, y: 11, spread: 3, dy: 2 }, hover: true, every: 9, call: id === 'royaltern' ? 'royal' : 'tern', shy: 6 });
    const tops = treeTops(S.palms, rng);
    yield 'birds-atoll';
    yield 'birds-atoll-2';
    // flamingos sieving the lagoon shallows, stilts at the edges (agent birding)
    const lr = (lag.r || 200) * 1.1, inLag = (p) => hyp(p.x - lag.x, p.z - lag.z) < lr;
    const flats = S.shallow.concat(S.wet).filter((p) => p.h > -0.45 && p.h < 0.05 && inLag(p));
    const edge = S.wet.filter((p) => p.h > -0.15 && p.h < 0.25 && inLag(p));
    const fl = flats.length > 20 ? flats : S.shallow.concat(S.wet).filter((p) => p.h > -0.45 && p.h < 0.05);
    for (const c of pickSpread(rng, fl, 1, 80)) Bc.groundFlock('flamingo', 12, c, { spots: fl, shy: 22, speed: 0.35, spread: 12, lo: -0.5, hi: 0.08, call: 'flamingo', peck: 3 });
    const ed = edge.length > 10 ? edge : S.wet;
    for (const c of pickSpread(rng, ed, 1, 60)) Bc.groundFlock('stilt', 6, c, { spots: ed, shy: 12, speed: 0.9, spread: 6, lo: -0.2, hi: 0.3, call: 'yip', peck: 8 });
    Bc.flyers('osprey', diver, 1, { orbit: { x: lag.x, z: lag.z, r: (lag.r || 200) * 0.5, y: 24, spread: 3, dy: 3 }, hover: true, every: 16, call: 'osprey', shy: 8 });
    // the lagoon's herons, spoonbills, wood storks and shorebirds, pelicans fishing, a cuckoo in the scrub (the field notes)
    const lw = fl.filter((p) => p.h > -0.3);
    for (const [id, n, call] of [['heron', 1, 'heron'], ['egret', 3, 'heron'], ['tricolor', 2, 'heron'], ['reddish', 1, 'heron'], ['spoonbill', 2, null], ['woodstork', 2, 'clatter']])
      for (const p of pickSpread(rng, lw.length > 10 ? lw : fl, n, 25)) Bc.add(id, wader, p.x, Bc.world.groundAt(p.x, p.z), p.z, { yaw: rng() * TAU, P: { spots: lw.length > 10 ? lw : fl, shy: 13, speed: id === 'reddish' ? 0.75 : 0.3, sweep: id === 'spoonbill', call }, st: id === 'spoonbill' ? 'stalk' : 'freeze', tm: rng() * 4, flyNeck: id === 'spoonbill' || id === 'woodstork' ? 0.9 : 0.5, flyHp: id === 'spoonbill' || id === 'woodstork' ? 0 : -0.3, stride: 0.45, legAmp: 0.5 });
    for (const c of pickSpread(rng, ed, 1, 60)) Bc.groundFlock('whimbrel', 3, c, { spots: ed, shy: 13, speed: 0.8, spread: 6, call: 'whimbrel', peck: 5 });
    for (const c of pickSpread(rng, S.wet, 1, 60)) Bc.groundFlock('plover', 5, c, { spots: S.wet, shy: 7, speed: 1.9, spread: 7, call: 'peep' });
    for (const c of pickSpread(rng, S.wet, 1, 70)) Bc.groundFlock('oystercatcher', 2, c, { spots: S.wet, shy: 10, speed: 1.2, spread: 3, call: 'piper', peck: 9 });
    Bc.flyers('pelican', diver, 3, { orbit: { x: lag.x, z: lag.z, r: (lag.r || 200) * 0.45, y: 9, spread: 2, dy: 2 }, every: 12, float: true, shy: 7 });
    const scrubA = treeTops(S.veg.length ? S.veg : S.palms, rng);
    if (scrubA.length) Bc.perchers('cuckoo', scrubA, 1, { orbit: { x: I.x, z: I.z, r: 40, y: 8, dy: 2 }, shy: 8, restless: 1 / 90, call: 'gawk', callEvery: 40 });
  },
  *volcano(Bc, S, ctx) {
    const { I, rng, world } = Bc, g = world.groundAt;
    const crater = (ctx.landmarks || []).find((l) => /crater/i.test(l.name)), peak = crater ? crater.y : 150;
    // a hawk circling up the thermals off the slopes
    Bc.flyers('hawk', wheeler, 2, { orbit: { x: I.x + 60, z: I.z - 40, r: 170, y: Math.max(40, peak * 0.4), spread: 5 }, mode: 'thermal', call: 'hawk', callEvery: 45 });
    // swifts racing round the cone
    Bc.airFlock('swift', 14, { orbit: { x: I.x, z: I.z, r: 75, y: peak + 6, dy: 12 }, speed: 17, spread: 9, shy: 0, call: 'swift', callEvery: 5 });
    yield 'birds-volcano';
    // parrots: flocks that leave one grove, wheel over the forest, and settle in another
    const trees = treeTops(S.palms.length ? S.palms : S.veg, rng).filter((p) => p.y > 2.5 && p.y < peak * 0.7);
    for (const [id, n, call, speed] of [['amazon', 8, 'parrot', 12]]) {   // (the scarlet macaw is a rare escaped visitor here: birding.js)
      let c = null, bn = 0;   // the grove with the most trees round it (palms on Emberpeak are spread thin)
      for (let i = 0; i < 24 && trees.length; i++) { const p = trees[(rng() * trees.length) | 0]; let k = 0; for (const q of trees) if (hyp(q.x - p.x, q.z - p.z) < 110) k++; if (k > bn) { bn = k; c = p; } }
      if (!c) continue;
      const near = nearList(trees, c.x, c.z, 110, 40); if (near.length < n + 2) continue;
      Bc.airFlock(id, n, { orbit: { x: c.x, z: c.z, r: 55, y: c.y + 14, dy: 4 }, perches: near, speed, spread: 5, shy: 10, call, callEvery: 6, perchT: [25, 60], flyT: [12, 25] });
    }
    yield 'birds-volcano-2';
    // a caracara over the open lower slopes; hermits, honeycreepers and a woodpecker in the forest edge (the field notes, agent birding)
    Bc.flyers('caracara', wheeler, 1, { orbit: { x: I.x - I.r * 0.45, z: I.z + I.r * 0.3, r: 90, y: 34, spread: 4, dy: 3 }, call: 'caracara', callEvery: 60 });
    const low = trees.filter((p) => p.y < peak * 0.35);
    if (low.length > 10) { const c = low[(rng() * low.length) | 0]; Bc.airFlock('ani', 6, { orbit: { x: c.x, z: c.z, r: 35, y: c.y + 6, dy: 2 }, perches: nearList(low, c.x, c.z, 80, 24), speed: 7, spread: 4, shy: 9, call: 'ani', callEvery: 10, perchT: [25, 60], flyT: [8, 16] });
      Bc.nectar('bananaquit', 3, flowersNear(S.veg.length ? S.veg : S.palms, rng, c.x, c.z, 90, 8), { shy: 3, call: 'quit', callEvery: 12 });
      Bc.nectar('hermit', 2, flowersNear(S.veg.length ? S.veg : S.palms, rng, c.x + 40, c.z - 30, 90, 6), { shy: 3, call: 'hum', callEvery: 20 });
      Bc.nectar('emerald', 2, flowersNear(S.veg.length ? S.veg : S.palms, rng, c.x - 40, c.z + 20, 90, 6), { shy: 3, call: 'hum', callEvery: 20 });
      Bc.nectar('honeycreeper', 2, flowersNear(S.veg.length ? S.veg : S.palms, rng, c.x, c.z + 50, 90, 6), { shy: 4, call: 'chip', callEvery: 16 });
      Bc.perchers('woodpecker', low, 2, { orbit: { x: c.x, z: c.z, r: 50, y: c.y + 8, dy: 2 }, shy: 7, restless: 1 / 60, call: 'churr', callEvery: 30, gap: 20 }); }
  },
  *mangrove(Bc, S, ctx) {
    const { rng, world } = Bc, g = world.groundAt;   // (the later species: agent birding)
    const shallows = S.shallow.concat(S.wet).filter((p) => p.h > -0.28 && p.h < 0.05);
    const roosts = S.mangroves.map((m) => ({ x: m.x + (rng() - 0.5) * m.r * 0.6, y: m.top - 0.35, z: m.z + (rng() - 0.5) * m.r * 0.6 }));
    for (const p of pickSpread(rng, shallows, 3, 30)) Bc.add('heron', wader, p.x, g(p.x, p.z), p.z, { yaw: rng() * TAU, P: { spots: shallows, shy: 16, speed: 0.22, call: 'heron' }, st: 'freeze', tm: rng() * 4, flyNeck: 0.5, flyHp: -0.3, stride: 0.45, legAmp: 0.5 });
    for (const p of pickSpread(rng, shallows, 7, 12)) Bc.add('egret', wader, p.x, g(p.x, p.z), p.z, { yaw: rng() * TAU, P: { spots: shallows, shy: 11, speed: 0.3, roosts }, st: 'freeze', tm: rng() * 4, flyNeck: 0.55, flyHp: -0.3, roostH: Bc.rand(18.2, 19.2), wakeH: Bc.rand(5.9, 6.6), roostI: (rng() * 999) | 0, stride: 0.45, legAmp: 0.5 });
    for (const p of pickSpread(rng, shallows, 4, 20)) Bc.add('spoonbill', wader, p.x, g(p.x, p.z), p.z, { yaw: rng() * TAU, P: { spots: shallows, shy: 12, speed: 0.35, sweep: true }, st: 'stalk', tm: rng() * 4, flyNeck: 0.9, flyHp: 0, stride: 0.4, legAmp: 0.5 });
    yield 'birds-mangrove';
    // scarlet ibis probing the mud in flocks
    const mud = S.wet.concat(S.beach.filter((p) => p.h < 0.9));
    for (const c of pickSpread(rng, mud, 2, 70)) Bc.groundFlock('ibis', 6, c, { spots: mud, shy: 11, speed: 0.7, spread: 10, lo: -0.25, hi: 0.9, peck: 6 });
    // the channel edges (the collared kingfisher is a rare visitor here: birding.js); little blue herons on the mudbanks
    const water = S.shallow.concat(S.water).filter((p) => p.h < -0.4);
    const edge = S.mangroves.filter((m) => nearList(water, m.x, m.z, 14, 1).length).map((m) => ({ x: m.x, y: m.top - 0.25, z: m.z, yaw: rng() * TAU }));
    for (const p of pickSpread(rng, mud, 3, 30)) Bc.add('littleblue', wader, p.x, g(p.x, p.z), p.z, { yaw: rng() * TAU, P: { spots: mud, shy: 11, speed: 0.3, call: 'heron' }, st: 'freeze', tm: rng() * 4, flyNeck: 0.5, flyHp: -0.3, stride: 0.45, legAmp: 0.5 });
    yield 'birds-mangrove-2';
    // more herons of the channels: tricolored, green and night herons (agent birding)
    for (const p of pickSpread(rng, shallows, 3, 25)) Bc.add('tricolor', wader, p.x, g(p.x, p.z), p.z, { yaw: rng() * TAU, P: { spots: shallows, shy: 12, speed: 0.3, call: 'heron' }, st: 'freeze', tm: rng() * 4, flyNeck: 0.5, flyHp: -0.3, stride: 0.45, legAmp: 0.5 });
    const roots = shallows.filter((p) => nearList(S.mangroves, p.x, p.z, 6, 1).length);
    for (const p of pickSpread(rng, roots.length > 6 ? roots : shallows, 3, 30)) Bc.add('greenheron', wader, p.x, g(p.x, p.z), p.z, { yaw: rng() * TAU, P: { spots: roots.length > 6 ? roots : shallows, shy: 8, speed: 0.12, call: 'skeow' }, st: 'freeze', tm: rng() * 6, flyNeck: 0.45, flyHp: -0.2, stride: 0.35, legAmp: 0.4 });
    for (const p of pickSpread(rng, mud, 2, 30)) Bc.add('nightheron', wader, p.x, g(p.x, p.z), p.z, { yaw: rng() * TAU, P: { spots: mud, shy: 10, speed: 0.2, call: 'quok', roosts }, st: 'freeze', tm: rng() * 4, flyNeck: 0.5, flyHp: -0.3, noct: true, ...NOON, roostI: (rng() * 999) | 0, stride: 0.4, legAmp: 0.5 });
    for (const c of pickSpread(rng, mud, 1, 70)) Bc.groundFlock('whimbrel', 3, c, { spots: mud, shy: 13, speed: 0.8, spread: 6, lo: -0.15, hi: 0.9, call: 'whimbrel', peck: 5 });
    // wood storks on the open feeding pools
    const salt = S.wet.concat(S.shallow).filter((p) => p.h > -0.4 && p.h < 0.05 && !nearList(S.mangroves, p.x, p.z, 12, 1).length);
    for (const p of pickSpread(rng, salt.length > 6 ? salt : shallows, 3, 20)) Bc.add('woodstork', wader, p.x, g(p.x, p.z), p.z, { yaw: rng() * TAU, P: { spots: salt.length > 6 ? salt : shallows, shy: 14, speed: 0.3, call: 'clatter' }, st: 'stalk', tm: rng() * 4, flyNeck: 0.9, flyHp: 0, stride: 0.45, legAmp: 0.5 });
    yield 'birds-mangrove-3';
    // an osprey over the channels, kiskadees on the branches, warblers in the leaves, white-crowned pigeons roosting in the mangroves
    const ch = water.length ? water[(rng() * water.length) | 0] : { x: Bc.I.x, z: Bc.I.z };
    Bc.flyers('osprey', diver, 1, { orbit: { x: ch.x, z: ch.z, r: 110, y: 22, spread: 3, dy: 3 }, hover: true, every: 18, call: 'osprey', shy: 8 });
    for (const pr of pickSpread(rng, edge, 2, 40)) Bc.add('kiskadee', kingfisher, pr.x, pr.y, pr.z, { perch: pr, yaw: pr.yaw, P: { perches: edge, water, shy: 7, call: 'kiskadee' }, tm: rng() * 8 });
    const mg = S.mangroves.map((m) => ({ x: m.x, z: m.z, top: m.top, r: m.r }));
    if (mg.length) { const c = mg[(rng() * mg.length) | 0]; Bc.nectar('warbler', 3, flowersNear(mg, rng, c.x, c.z, 60, 8), { shy: 4, call: 'sweet', callEvery: 12 }); }
    // red-footed boobies in the outer mangroves, frigatebirds overhead, a hermit at the edge, a mangrove cuckoo
    const outer = S.mangroves.slice().sort((a, b) => hyp(b.x - Bc.I.x, b.z - Bc.I.z) - hyp(a.x - Bc.I.x, a.z - Bc.I.z)).slice(0, 40).map((m) => ({ x: m.x, y: m.top - 0.2, z: m.z }));
    if (outer.length > 6) Bc.perchers('redfoot', outer, 8, { orbit: { x: outer[0].x, z: outer[0].z, r: 60, y: 22, dy: 4 }, shy: 7, restless: 1 / 90, gap: 5 });
    Bc.flyers('frigate', wheeler, 4, { orbit: { x: Bc.I.x, z: Bc.I.z, r: 140, y: 60, spread: 12, dy: 4 } });
    if (edge.length) { const c = edge[(rng() * edge.length) | 0]; Bc.nectar('hermit', 2, flowersNear(mg, rng, c.x, c.z, 60, 6), { shy: 3, call: 'hum', callEvery: 20 });
      Bc.perchers('cuckoo', roosts, 2, { orbit: { x: c.x, z: c.z, r: 40, y: 8, dy: 2 }, shy: 8, restless: 1 / 90, call: 'gawk', callEvery: 40, gap: 30 }); }
    if (roosts.length > 12) { const c = roosts[(rng() * roosts.length) | 0]; Bc.airFlock('wcpigeon', 8, { orbit: { x: c.x, z: c.z, r: 60, y: c.y + 10, dy: 3 }, perches: nearList(roosts, c.x, c.z, 90, 30).map((p) => ({ x: p.x, y: p.y, z: p.z })), speed: 13, spread: 5, shy: 12, call: 'coo', callEvery: 20, perchT: [40, 90], flyT: [10, 20] }); }
  },
  *cays(Bc, S, ctx) {
    const { I, rng, world, C } = Bc, g = world.groundAt, A = ctx.anchors || {};
    const L = A.lighthouse;
    if (L) {   // laughing gulls on the lighthouse ruin
      const cand = [];
      for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + 0.2; cand.push({ x: L.x + Math.sin(a) * 1.85, z: L.z + Math.cos(a) * 1.85, y0: L.y + 30, min: L.y + 8, yaw: a }); }
      const cx = L.x + 8.5, cz = L.z + 2;
      for (let k = 0; k < 5; k++) cand.push({ x: cx - 2.5 + k * 1.2, z: cz - 2.5, y0: L.y + 8, min: L.y + 0.4, yaw: Math.PI });
      for (let k = 0; k < 3; k++) cand.push({ x: cx - 3, z: cz - 1.6 + k * 1.4, y0: L.y + 8, min: L.y + 0.4, yaw: -Math.PI / 2 });
      const perches = yield* harvestPropsTop(ctx.res, cand, ctx.pace); yield 'birds-perches';
      if (perches.length) Bc.perchers('laughing', perches, 6, { orbit: { x: L.x, z: L.z, r: 40, y: L.y + 20, dy: 3 }, shy: 8, restless: 1 / 120, call: 'laugh', callEvery: 40, gap: 1.2 });
    }
    const bar = A.bar;
    const edge = bar ? { x: bar.x + Math.sin(bar.rot ?? 0) * (bar.halfWidth + 25), z: bar.z + Math.cos(bar.rot ?? 0) * (bar.halfWidth + 25) } : { x: I.x, z: I.z + I.r * 0.6 };
    Bc.flyers('tern', diver, 4, { orbit: { x: edge.x, z: edge.z, r: 70, y: 10, spread: 3, dy: 2 }, hover: true, every: 10, call: 'tern', shy: 6 });
    yield 'birds-cays';
    // the sooty tern colony: nests on open sand, chicks, adults coming and going and mobbing anyone who walks in
    const sand = S.beach.filter((p) => p.h > 0.45 && p.h < 2.4 && p.sl < 0.22 && (!C || C.clear(p.x, p.z, 0.5)));
    let best = null, bn = 0;
    for (const c of pickSpread(rng, sand, 8, 20)) { const n = nearList(sand, c.x, c.z, 14, 400).length; if (n > bn) { bn = n; best = c; } }
    if (best) {
      const sites = pickSpread(rng, nearList(sand, best.x, best.z, 15, 400), 26, 1.25).map((p) => ({ x: p.x, y: g(p.x, p.z), z: p.z, yaw: rng() * TAU }));
      const orbit = { x: best.x, z: best.z, r: 24, y: 13, dy: 4 };
      Bc.colony('sooty', sites, { chick: 0.6, nest: '#cdb98f', nestS: 0.6, shy: 9, mob: true, call: 'sooty', callEvery: 9, restless: 1 / 50, orbit });
      Bc.airFlock('sooty', 14, { orbit: { x: best.x, z: best.z, r: 30, y: 17, dy: 5 }, speed: 9, spread: 14, shy: 0, call: 'sooty', callEvery: 4 });
      Bc.colonyCentre = { x: best.x, z: best.z };
    }
    yield 'birds-colony';
    // noddies on the rocks
    const rk = S.rocks.filter((r) => r.top < 4).map((r) => ({ x: r.x, y: r.top, z: r.z }));
    const np = rk.length > 6 ? rk : S.beach.map(flat);
    Bc.perchers('noddy', np, 8, { orbit: { x: I.x, z: I.z, r: I.r * 0.5, y: 10, dy: 3 }, shy: 6, restless: 1 / 80, call: 'noddy', callEvery: 30, gap: 1.5 });
    Bc.perchers('blacknoddy', np, 2, { orbit: { x: I.x, z: I.z, r: I.r * 0.5, y: 10, dy: 3 }, shy: 6, restless: 1 / 80, gap: 3 });   // a scarce black noddy among them
    // a plover flock and sanderlings on the wet sand
    for (const c of pickSpread(rng, S.wet, 2, 50)) Bc.groundFlock('sanderling', 7, c, { spots: S.wet, shy: 7, speed: 1.9, spread: 7, call: 'peep' });
    for (const c of pickSpread(rng, S.wet, 1, 60)) Bc.groundFlock('plover', 6, c, { spots: S.wet, shy: 7, speed: 1.9, spread: 7, call: 'peep' });
    yield 'birds-cays-2';
    // royal terns crowded on the sand and diving along the beach (agent birding)
    const low = S.beach.filter((p) => p.h > 0.15 && p.h < 1.2 && p.sl < 0.25).map(flat);
    if (low.length) { const c = low[(rng() * low.length) | 0]; Bc.perchers('royaltern', nearList(low, c.x, c.z, 30, 200), 10, { orbit: { x: c.x, z: c.z, r: 40, y: 10, dy: 2 }, shy: 9, restless: 1 / 60, call: 'royal', callEvery: 20, gap: 0.9 }); }
    Bc.flyers('royaltern', diver, 3, { orbit: { x: edge.x, z: edge.z, r: 60, y: 11, spread: 3, dy: 2 }, hover: true, every: 11, call: 'royal', shy: 7 });
    if (low.length) { const c = low[(rng() * low.length) | 0]; Bc.perchers('sandwich', nearList(low, c.x, c.z, 30, 200), 4, { orbit: { x: c.x, z: c.z, r: 40, y: 10, dy: 2 }, shy: 9, restless: 1 / 60, call: 'tern', callEvery: 25, gap: 0.9 }); }
    const wetS = S.wet.filter((p) => p.h > -0.25);
    for (const p of pickSpread(rng, wetS, 2, 60)) Bc.add('reddish', wader, p.x, g(p.x, p.z), p.z, { yaw: rng() * TAU, P: { spots: wetS, shy: 13, speed: 0.75, call: 'heron' }, st: 'freeze', tm: rng() * 4, flyNeck: 0.55, flyHp: -0.3, stride: 0.45, legAmp: 0.6 });
  },
  *kelprock(Bc, S, ctx) {
    const { I, rng, world } = Bc, g = world.groundAt;
    // brown boobies resting on the high rocks (the great cormorant is a rare visitor: birding.js)
    const high = S.rocks.filter((r) => r.top > 1.2).map((r) => ({ x: r.x, y: r.top, z: r.z })).concat(S.rock.concat(S.grass).filter((p) => p.h > 2 && p.h < 9 && p.sl < 0.6).map(flat));
    Bc.perchers('booby', high, 5, { orbit: { x: I.x, z: I.z, r: I.r * 0.9, y: 8, dy: 2 }, shy: 9, restless: 1 / 100, gap: 2.5 });
    // brown boobies nesting on the steep ledges, with chicks (guillemots belong to the cold north)
    const ledges = S.rock.concat(S.cliff).filter((p) => p.h > 3 && p.sl > 0.35).map((p) => ({ x: p.x + p.dx * 0.15, y: p.h, z: p.z + p.dz * 0.15, yaw: Math.atan2(p.dx, p.dz) }));
    const lc = ledges.length ? ledges[(rng() * ledges.length) | 0] : null;
    if (lc) Bc.colony('booby', pickSpread(rng, nearList(ledges, lc.x, lc.z, 20, 300), 12, 1.2), { chick: 0.45, nest: null, shy: 10, restless: 1 / 90,
      orbit: { x: lc.x + Math.sin(lc.yaw) * 40, z: lc.z + Math.cos(lc.yaw) * 40, r: 30, y: lc.y + 2, dy: 4 } });
    yield 'birds-kelprock';
    // brown noddies (and a black noddy) roosting on the top, masked boobies on the bare ground, oystercatchers and turnstones on the shell beds
    const tops = S.grass.concat(S.rock).filter((p) => p.h > 3 && p.sl < 0.45).map(flat);
    Bc.perchers('noddy', tops, 12, { orbit: { x: I.x, z: I.z, r: I.r * 0.85, y: 9, dy: 2 }, shy: 7, restless: 1 / 60, call: 'noddy', callEvery: 30, gap: 1.2 });
    Bc.perchers('blacknoddy', tops, 2, { orbit: { x: I.x, z: I.z, r: I.r * 0.85, y: 9, dy: 2 }, shy: 7, restless: 1 / 60, gap: 3 });
    const bare = S.grass.concat(S.rock).filter((p) => p.h > 2 && p.sl < 0.3);
    if (bare.length > 10) { const c = bare[(rng() * bare.length) | 0];
      Bc.colony('masked', pickSpread(rng, nearList(bare, c.x, c.z, 30, 200), 6, 3).map((p) => ({ x: p.x, y: g(p.x, p.z), z: p.z, yaw: rng() * TAU })), { chick: 0.5, nest: null, shy: 7, restless: 1 / 90, orbit: { x: c.x, z: c.z, r: 40, y: 18, dy: 4 } }); }
    const shore = S.wet.concat(S.rock.filter((p) => p.h < 1.2));
    for (const c of pickSpread(rng, shore, 1, 60)) Bc.groundFlock('turnstone', 5, c, { spots: shore, shy: 6, speed: 1.4, spread: 5, call: 'rattle', peck: 10 });
    for (const c of pickSpread(rng, shore, 1, 60)) Bc.groundFlock('oystercatcher', 2, c, { spots: shore, shy: 10, speed: 1.2, spread: 3, call: 'piper', peck: 9 });
    const off = seaward(g, I.x, I.z, Math.sin(regionClimate().prevailingDir), Math.cos(regionClimate().prevailingDir), -12, 400) || { x: I.x + I.r * 1.4, z: I.z };
    Bc.flyers('booby', diver, 6, { orbit: { x: off.x, z: off.z, r: 50, y: 18, spread: 5, dy: 3 }, every: 6, shy: 8 });
  },
  *cliffs(Bc, S, ctx) {
    const { I, rng, world } = Bc, A = ctx.anchors || {};
    // white-tailed tropicbirds nesting in the cliff holes, a wheeling crowd off the face, and a peregrine above them (the field notes)
    const ledges = S.cliff.filter((p) => p.h > 10).map((p) => ({ x: p.x + p.dx * 0.25, y: p.h, z: p.z + p.dz * 0.25, yaw: Math.atan2(p.dx, p.dz) }));
    let prey = null;
    for (const c of pickSpread(rng, ledges, 2, 90)) {
      const sites = pickSpread(rng, nearList(ledges, c.x, c.z, 22, 300), 16, 1.0);
      const orbit = { x: c.x + Math.sin(c.yaw) * 30, z: c.z + Math.cos(c.yaw) * 30, r: 24, y: c.y, dy: 6 };
      Bc.colony('tropicbird', sites.slice(0, 8), { chick: 0.5, nest: null, shy: 8, restless: 1 / 50, call: 'tropic', callEvery: 20, orbit });
      const F = Bc.airFlock('tropicbird', 6, { orbit, speed: 9, spread: 14, shy: 0, call: 'tropic', callEvery: 10 });
      prey = prey || F;
    }
    yield 'birds-cliffs';
    const po = prey ? prey.orbit : { x: I.x, z: I.z, y: 40 };
    Bc.flyers('peregrine', wheeler, 1, { orbit: { x: po.x, z: po.z, r: 70, y: po.y + 45, spread: 5, dy: 4 }, mode: prey ? 'stoop' : '', prey, call: 'falcon', callEvery: 60 });
    // the harbour (the herring gull is a rare storm visitor here: birding.js)
    const hb = A.harbour || { x: I.x, z: I.z + I.r * 0.6, r: 90 };
    const hr = S.rocks.filter((r) => hyp(r.x - hb.x, r.z - hb.z) < (hb.r || 90) * 1.4 && r.top < 4).map((r) => ({ x: r.x, y: r.top, z: r.z }));
    yield 'birds-cliffs-2';
    // laughing gulls round the harbour, red-billed tropicbirds off the cliffs, a kiskadee, hummingbirds and bananaquits in the town gardens (agent birding)
    Bc.flyers('laughing', diver, 4, { orbit: { x: hb.x, z: hb.z, r: (hb.r || 90) * 0.5, y: 10, spread: 3, dy: 2 }, style: 'dip', every: 9, shy: 6, call: 'laugh', callEvery: 30 });
    if (hr.length) Bc.perchers('laughing', hr, 5, { orbit: { x: hb.x, z: hb.z, r: 30, y: 11, dy: 3 }, shy: 6, restless: 1 / 80, call: 'laugh', callEvery: 40, gap: 2 });
    Bc.flyers('redtropic', wheeler, 3, { orbit: { x: po.x, z: po.z, r: 55, y: po.y + 8, spread: 6, dy: 5 }, call: 'tropic', callEvery: 30 });
    // a kestrel over the slopes above the town and a red-tailed hawk along the cliff tops
    Bc.flyers('kestrel', wheeler, 1, { orbit: { x: I.x, z: I.z, r: Math.min(110, I.r * 0.5), y: 40, spread: 3, dy: 2 }, mode: 'hover', call: 'killy', callEvery: 50 });
    Bc.flyers('hawk', wheeler, 1, { orbit: { x: po.x, z: po.z, r: 120, y: po.y + 30, spread: 5 }, mode: 'thermal', call: 'hawk', callEvery: 50 });
    void rng; void world;
  },
  *whalebone(Bc, S, ctx) {
    const { I, rng } = Bc, A = ctx.anchors || {};
    const wd = regionClimate().prevailingDir, wx = Math.sin(wd), wz = Math.cos(wd);
    // Audubon's shearwaters gliding low over the waves on the windward side, settling on the sea now and then (the field notes)
    Bc.flyers('audubon', wheeler, 5, { orbit: { x: I.x + wx * I.r * 1.2, z: I.z + wz * I.r * 1.2, r: 160, y: 4, spread: 2, dy: 3 }, mode: 'soar', sit: true });
    // masked boobies nesting on the open moor near the skeleton, brown boobies fishing on the seaward side, tropicbirds off the sea cliffs
    const sk = A.skeleton || { x: I.x, z: I.z };
    const C = Bc.C, moor = S.grass.filter((p) => { const d = hyp(p.x - sk.x, p.z - sk.z); return d < 90 && d > 18 && p.sl < 0.4 && (!C || C.clear(p.x, p.z, 0.6)); }).map(flat);
    Bc.perchers('masked', moor, 6, { orbit: { x: sk.x, z: sk.z, r: 50, y: 16, dy: 4 }, shy: 8, restless: 1 / 70, gap: 5 });
    Bc.flyers('booby', diver, 4, { orbit: { x: I.x + wx * I.r * 0.9, z: I.z + wz * I.r * 0.9, r: 60, y: 16, spread: 4, dy: 3 }, every: 7, shy: 8 });
    for (const id of ['tropicbird', 'redtropic']) Bc.flyers(id, wheeler, 2, { orbit: { x: I.x - wz * I.r * 0.9, z: I.z + wx * I.r * 0.9, r: 70, y: 30, spread: 6, dy: 5 }, call: 'tropic', callEvery: 30 });
    // sanderlings and turnstones on the beach, zenaida doves in the scrub, a caracara on the short grass
    for (const c of pickSpread(rng, S.wet, 1, 60)) Bc.groundFlock('sanderling', 6, c, { spots: S.wet, shy: 7, speed: 1.9, spread: 7, call: 'peep' });
    for (const c of pickSpread(rng, S.wet, 1, 60)) Bc.groundFlock('turnstone', 4, c, { spots: S.wet, shy: 6, speed: 1.4, spread: 5, call: 'rattle', peck: 10 });
    const scrubW = S.veg.length ? treeTops(S.veg, rng) : S.grass.map(flat);
    if (scrubW.length) Bc.perchers('zenaida', scrubW, 3, { orbit: { x: I.x, z: I.z, r: 50, y: 10, dy: 2 }, shy: 6, restless: 1 / 70, call: 'coo', callEvery: 30, gap: 4 });
    if (moor.length) Bc.perchers('caracara', moor, 1, { orbit: { x: sk.x, z: sk.z, r: 70, y: 25, dy: 3 }, shy: 12, restless: 1 / 120, call: 'caracara', callEvery: 60 });
  },
};

// ---------------------------------------------------------------------------------------------
// 6. Sea birds: brains (the groups are managed in createBirds)
// ---------------------------------------------------------------------------------------------
// Boat followers. G = { x, z, h (heading), speed, lure ({x, z} while trolling) }. Roles: 'stern' (gulls hanging over the
// wake), 'bow' (boobies riding the air ahead of the bow, diving on flying fish), 'high' (a frigatebird circling far above).
function follower(a, dt, E) {
  if (common(a, dt, E) || plunge(a, dt, E)) return;
  const G = a.G;
  if (G.leaving) { a.st = 'fly'; fly(a, a.x + Math.sin(a.yaw) * 60, 25, a.z + Math.cos(a.yaw) * 60, a.F.speed, dt, E, 0); return; }
  if (a.st === 'lineup') {   // climb to diving height over the target, then plunge
    a.tm -= dt; fly(a, a.tx, E.sea(a.tx, a.tz) + 9, a.tz, a.F.speed * 1.1, dt, E, 0);
    if (hyp(a.tx - a.x, a.tz - a.z) < 6 && a.y > 6) { a.st = 'dive'; a.aim = Math.atan2(a.tx - a.x, a.tz - a.z); a.back = 'fly'; if (G.lure) E.stats.lureDives++; }
    else if (a.tm <= 0) a.st = 'fly';
    return;
  }
  a.st = 'fly';
  const h = G.h, c = Math.cos(h), s = Math.sin(h);
  let ox, oz, oy;
  if (a.role === 'high') { a.oa += dt * 0.22 * a.dir; ox = Math.sin(a.oa) * 30; oz = Math.cos(a.oa) * 30; oy = 36 + Math.sin(a.oa * 1.7) * 5; }
  else if (G.speed < 2.5) { a.oa += dt * a.F.speed / 18 * a.dir; ox = Math.sin(a.oa) * 18; oz = Math.cos(a.oa) * 18; oy = a.oy; }   // the boat is stopped: circle it
  else { ox = a.ox + Math.sin(E.t * 0.45 + a.hy) * 3.5; oz = a.oz + Math.sin(E.t * 0.3 + a.hy * 2) * 3; oy = a.oy + Math.sin(E.t * 0.6 + a.hy) * 1.2; }
  const tx = G.x + s * oz + c * ox, tz = G.z + c * oz - s * ox, ty = E.sea(tx, tz) + oy, d = hyp(tx - a.x, tz - a.z);
  const gale = clamp(((E.wind ?? 0) - 11) / 9, 0, 1);   // in a hard wind it is thrown about, and beats to hold its place
  fly(a, tx + gale * 1.6 * Math.sin(E.t * 1.9 + a.hy * 3), ty + gale * 0.9 * Math.sin(E.t * 2.6 + a.hy), tz, clamp(G.speed + d * 0.7 - 1, a.F.speed * 0.7, a.F.speed * 2.4), dt, E, d > 25 ? 1 : gale > 0.3 && Math.sin(E.t * 0.8 + a.hy * 2) > 0.7 - gale ? 0.6 : 0);
  if (a.role !== 'high') { a.roll += gale * 0.5 * Math.sin(E.t * 2.3 + a.hy * 5) * dt; if (d < 5 && G.speed > 2.5) a.hp += (0.3 + 0.25 * Math.sin(E.t * 0.7 + a.hy) - a.hp) * lerpK(2.5, dt); }   // hanging over the wake it looks down into it
  if (a.role === 'high') { a.flapping = false; return; }
  if (G.lure && R() < dt / 7) { a.st = 'lineup'; a.tx = G.lure.x + (R() - 0.5) * 3; a.tz = G.lure.z + (R() - 0.5) * 3; a.tm = 10; }
  else if (a.role === 'bow' && G.fish && G.fish.length && R() < dt / 3) {   // flying fish up off the bow (pelagic.js): dive where one will land
    const f = G.fish[(R() * G.fish.length) | 0], lead = 1.2;
    a.st = 'lineup'; a.tx = f.x + Math.sin(f.yaw) * f.v * lead; a.tz = f.z + Math.cos(f.yaw) * f.v * lead; a.tm = 6; E.stats.fishDives = (E.stats.fishDives || 0) + 1;
  }
  else if (a.role === 'bow' && G.speed > 3 && R() < dt / 14) { a.st = 'lineup'; a.tx = G.x + s * 28 + c * (R() - 0.5) * 12; a.tz = G.z + c * 28 - s * (R() - 0.5) * 12; a.tm = 6; }
}
// Shearwaters skimming the swell in a loose line. G = { x, z, hx, hz (unit heading), v }.
function skimmer(a, dt, E) {
  if (common(a, dt, E)) return;
  const G = a.G, arc = Math.sin(E.t * 0.9 + a.oa);
  const tx = G.x + G.hx * a.oz + G.hz * a.ox, tz = G.z + G.hz * a.oz - G.hx * a.ox;
  const ty = E.sea(tx, tz) + 1.0 + 2.4 * (0.5 + 0.5 * arc), d = hyp(tx - a.x, tz - a.z);
  a.st = 'fly';
  fly(a, tx + G.hz * arc * 6, ty, tz - G.hx * arc * 6, clamp(G.v + d * 0.6 - 1, 7, 18), dt, E, d > 20 ? 1 : 0);
  a.roll = clamp(-1.05 * Math.cos(E.t * 0.9 + a.oa), -1.2, 1.2);   // stiff wings, banking so a wingtip nearly cuts the water
}
// Storm petrels pattering on the surface, wings raised, feet dancing. G = { x, z }.
function patterer(a, dt, E) {
  if (common(a, dt, E)) return;
  const G = a.G;
  if (a.st === 'hop') { const d = fly(a, a.tx, E.sea(a.tx, a.tz) + 1.4, a.tz, 6, dt, E, 1); if (d < 1.6) a.st = 'patter'; return; }
  a.st = 'patter'; a.tm -= dt;
  if (a.tm <= 0) { a.tx = G.x + (R() - 0.5) * 14; a.tz = G.z + (R() - 0.5) * 14; a.tm = 2 + R() * 4; }
  const dx = a.tx - a.x, dz = a.tz - a.z, d = hyp(dx, dz) || 1;
  turnSmooth(a, Math.atan2(dx, dz), 2.5, dt);
  const v = Math.min(1.4, d); a.x += Math.sin(a.yaw) * v * dt; a.z += Math.cos(a.yaw) * v * dt;
  a.y += (E.sea(a.x, a.z) + 0.01 - a.y) * lerpK(10, dt);
  a.fold = 0; a.amp = 0.5 + 0.15 * Math.sin(E.t * 3 + a.oa); a.ph += dt * TAU * 7; a.sweep = -0.45; a.rx = -0.5; a.roll = 0.15 * Math.sin(E.t * 2 + a.oa);
  a.tuck = 0; a.flare = 0.3; a.fan = 0.6; a.lamp = 0.9; a.lph += dt * 18; a.hp = 0.6; a.pitch = 0;
  if (a.dp < 9 * E.fearK && R() < dt * 3) { a.st = 'hop'; const k = 10 / (a.dp || 1); a.tx = a.x + (a.x - E.px) * k; a.tz = a.z + (a.z - E.pz) * k; }
}
// A raft resting on the sea. G = { x, z, shy, flushT }. Flushed, they take off, circle, and settle again further on.
function rester(a, dt, E) {
  if (common(a, dt, E)) return;
  const G = a.G;
  if (a.st === 'sit' || a.st === 'idle') {
    a.st = 'sit';
    const tx = G.x + a.ox, tz = G.z + a.oz, k = lerpK(0.4, dt); a.x += (tx - a.x) * k; a.z += (tz - a.z) * k;
    a.y = E.sea(a.x, a.z) - 0.1 * a.s; a.fold += (1 - a.fold) * lerpK(5, dt); a.amp *= 0.9; a.rx += (0.05 - a.rx) * lerpK(3, dt); a.roll = 0.07 * Math.sin(E.t * 1.3 + a.oa);
    a.tuck = 0; a.flare *= 0.9; a.fan *= 0.9; a.hp += (0.05 * Math.sin(E.t * 0.5 + a.oa) - a.hp) * lerpK(3, dt); a.yaw += dt * 0.03 * Math.sin(a.oa);
    if (a.dp < G.shy * E.fearK || (G.flushT > 0 && R() < dt * 5)) {
      if (!(G.flushT > 0)) { G.flushT = 4; const dx = G.x - E.px, dz = G.z - E.pz, l = hyp(dx, dz) || 1; G.nx = G.x + dx / l * 80; G.nz = G.z + dz / l * 80; }
      startTakeoff(a, E, a.dp < G.shy * E.fearK * 1.5, 'circle', 10 + R() * 10);
    }
    return;
  }
  if (a.st === 'circle') { a.tm -= dt; a.oa += dt * 0.5; fly(a, G.nx + Math.sin(a.oa) * 30, E.sea(a.x, a.z) + 7, G.nz + Math.cos(a.oa) * 30, a.F.speed, dt, E, 0); if (a.tm <= 0) a.st = 'alight'; return; }
  if (a.st === 'alight') {
    const tx = G.nx + a.ox, tz = G.nz + a.oz, sea = E.sea(tx, tz), d = hyp(tx - a.x, tz - a.z);
    a.legsDown = d < 10; a.flareT = d < 5 ? 1 - d / 5 : 0;
    fly(a, tx, sea + 0.2, tz, clamp(d * 0.6, 4, a.F.speed), dt, E, d < 8 ? 1 : 0);
    if (d < 2 && a.y < sea + 0.8) { a.st = 'sit'; a.legsDown = false; a.flareT = 0; E.splash(a.x, sea, a.z, 0.15 * a.s); G.x = G.nx; G.z = G.nz; }
  }
}
// Strings of birds flying home at dusk (or out at dawn) in a V. G = { x, y, z, h, v }.
function commuter(a, dt, E) {
  if (common(a, dt, E)) return;
  const G = a.G, c = Math.cos(G.h), s = Math.sin(G.h);
  const back = a.rank * 3.4, lat = a.side * a.rank * 2.8;
  const tx = G.x - s * back + c * lat, tz = G.z - c * back - s * lat, ty = G.y + a.rank * 0.3 + Math.sin(E.t * 0.7 + a.hy) * 0.4, d = hyp(tx - a.x, tz - a.z, ty - a.y);
  a.st = 'fly';
  fly(a, tx, ty, tz, clamp(G.v + d * 0.8 - 1, G.v * 0.7, G.v * 1.7), dt, E, d > 8 ? 1 : 0, 10);
}

// ---------------------------------------------------------------------------------------------
// 7. Calls: added to island-life's procedural sound (quiet, from where the bird is, after a user gesture)
// ---------------------------------------------------------------------------------------------
function defineCalls(sound) {
  if (!sound || !sound.define) return false;
  const v = sound.voice;
  sound.define('parrot', (o, t) => { const n = 1 + ((Math.random() * 2) | 0); for (let i = 0; i < n; i++) v(o, t + i * 0.24, { type: 'sawtooth', f: [[0, 1400], [0.05, 2300], [0.16, 1500]], dur: 0.18, filt: ['bandpass', 2000, 1.8], vib: [32, 90], gain: 0.2 }); });
  sound.define('macaw', (o, t) => { v(o, t, { type: 'sawtooth', f: [[0, 900], [0.1, 1300], [0.4, 800]], dur: 0.45, filt: ['bandpass', 1300, 1.4], am: [44, 0.5], gain: 0.28 }); v(o, t, { noise: 0.8, dur: 0.4, filt: ['bandpass', 1500, 2], am: [44, 0.6], gain: 0.12 }); });
  sound.define('kittiwake', (o, t) => { const f = [[2000, 2400], [2100, 2500], [1500, 1900]]; f.forEach(([a, b], i) => v(o, t + i * 0.16, { type: 'sawtooth', f: [[0, a], [0.06, b], [i === 2 ? 0.32 : 0.12, a * 0.8]], dur: i === 2 ? 0.34 : 0.13, filt: ['bandpass', 2100, 2.5], gain: 0.15 })); });
  sound.define('sooty', (o, t) => { [[3000, 3600], [3300, 2700], [3500, 2600]].forEach(([a, b], i) => v(o, t + i * 0.11, { type: 'square', f: [[0, a], [0.08, b]], dur: 0.09, filt: ['bandpass', 3000, 3], gain: 0.07 })); });
  sound.define('noddy', (o, t) => v(o, t, { type: 'sawtooth', f: [[0, 700], [0.25, 500]], dur: 0.3, filt: ['bandpass', 900, 2], am: [60, 0.5], gain: 0.15 }));
  sound.define('whitetern', (o, t) => { for (let i = 0; i < 3; i++) v(o, t + i * 0.08, { type: 'square', f: [[0, 1700], [0.05, 1500]], dur: 0.06, filt: ['bandpass', 1700, 3], gain: 0.06 }); });
  sound.define('tropic', (o, t) => { for (let i = 0; i < 4; i++) v(o, t + i * 0.09, { type: 'sine', f: [[0, 3200], [0.06, 3500]], dur: 0.07, gain: 0.07 }); });
  sound.define('piper', (o, t) => { for (let i = 0; i < 4; i++) v(o, t + i * 0.15, { type: 'sine', f: [[0, 2900], [0.05, 3300], [0.12, 2600]], dur: 0.13, gain: 0.1 }); });
  sound.define('kingfisher', (o, t) => { v(o, t, { type: 'square', f: [[0, 2500], [0.6, 2100]], dur: 0.65, filt: ['bandpass', 2300, 2], am: [22, 0.9], gain: 0.1 }); });
  sound.define('swift', (o, t) => v(o, t, { type: 'sawtooth', f: [[0, 5200], [0.3, 4600]], dur: 0.35, filt: ['highpass', 3500, 1], am: [70, 0.6], gain: 0.05 }));
  sound.define('puffin', (o, t) => v(o, t, { type: 'sawtooth', f: [[0, 210], [0.6, 150]], dur: 0.65, filt: ['bandpass', 500, 1.5], am: [30, 0.5], gain: 0.2 }));
  sound.define('guillemot', (o, t) => v(o, t, { type: 'sawtooth', f: [[0, 320], [0.4, 260]], dur: 0.45, filt: ['bandpass', 700, 1.4], am: [25, 0.5], gain: 0.16 }));
  sound.define('falcon', (o, t) => { for (let i = 0; i < 4; i++) v(o, t + i * 0.12, { type: 'sawtooth', f: [[0, 2300], [0.08, 2000]], dur: 0.1, filt: ['bandpass', 2300, 2], gain: 0.1 }); });
  sound.define('chick', (o, t) => { for (let i = 0; i < 2; i++) v(o, t + i * 0.1, { type: 'sine', f: [[0, 4200], [0.05, 3800]], dur: 0.06, gain: 0.05 }); });
  // warm-sea birds (agent birding)
  sound.define('laugh', (o, t) => { const n = 4 + ((Math.random() * 3) | 0); for (let i = 0; i < n; i++) v(o, t + i * 0.2, { type: 'sawtooth', f: [[0, 1200], [0.05, 1500], [0.16, 1000]], dur: 0.17, filt: ['bandpass', 1400, 2.5], gain: 0.16 - i * 0.012 }); });
  sound.define('royal', (o, t) => v(o, t, { type: 'sawtooth', f: [[0, 1900], [0.12, 2300], [0.4, 1500]], dur: 0.42, filt: ['bandpass', 2000, 2], gain: 0.12 }));
  sound.define('flamingo', (o, t) => { for (let i = 0; i < 2; i++) v(o, t + i * 0.3, { type: 'sawtooth', f: [[0, 420], [0.1, 520], [0.24, 380]], dur: 0.26, filt: ['bandpass', 700, 1.6], am: [40, 0.4], gain: 0.2 }); });
  sound.define('skeow', (o, t) => v(o, t, { type: 'sawtooth', f: [[0, 1100], [0.05, 1500], [0.22, 700]], dur: 0.24, filt: ['bandpass', 1200, 2], gain: 0.16 }));
  sound.define('quok', (o, t) => v(o, t, { type: 'sawtooth', f: [[0, 520], [0.12, 380]], dur: 0.14, filt: ['bandpass', 700, 2], am: [70, 0.4], gain: 0.2 }));
  sound.define('yip', (o, t) => { for (let i = 0; i < 3; i++) v(o, t + i * 0.13, { type: 'square', f: [[0, 2400], [0.05, 2100]], dur: 0.07, filt: ['bandpass', 2300, 3], gain: 0.08 }); });
  sound.define('rattle', (o, t) => v(o, t, { type: 'square', f: [[0, 2700], [0.35, 2300]], dur: 0.4, filt: ['bandpass', 2500, 3], am: [26, 0.9], gain: 0.07 }));
  sound.define('whimbrel', (o, t) => { for (let i = 0; i < 7; i++) v(o, t + i * 0.085, { type: 'sine', f: [[0, 2300], [0.04, 2450]], dur: 0.06, gain: 0.09 }); });
  sound.define('osprey', (o, t) => { for (let i = 0; i < 5; i++) v(o, t + i * 0.17, { type: 'sine', f: [[0, 2600 + i * 60], [0.1, 3000 + i * 60]], dur: 0.12, gain: 0.08 }); });
  sound.define('killy', (o, t) => { for (let i = 0; i < 4; i++) v(o, t + i * 0.11, { type: 'sawtooth', f: [[0, 3100], [0.05, 3400], [0.08, 3000]], dur: 0.08, filt: ['bandpass', 3200, 3], gain: 0.07 }); });
  sound.define('hum', (o, t) => { v(o, t, { type: 'sawtooth', f: [[0, 180], [0.6, 190]], dur: 0.6, filt: ['bandpass', 400, 1.5], gain: 0.05 }); v(o, t + 0.2, { type: 'sine', f: [[0, 6000], [0.03, 5600]], dur: 0.04, gain: 0.03 }); });
  sound.define('quit', (o, t) => v(o, t, { type: 'square', f: [[0, 5200], [0.5, 4600]], dur: 0.5, filt: ['bandpass', 5000, 3], am: [45, 0.8], gain: 0.04 }));
  sound.define('sweet', (o, t) => { [5000, 5000, 5000, 4400, 5600].forEach((f, i) => v(o, t + i * 0.12, { type: 'sine', f: [[0, f], [0.06, f * 0.85]], dur: 0.08, gain: 0.05 })); });
  sound.define('kiskadee', (o, t) => { [[1800, 2200], [2400, 2600], [2600, 1900]].forEach(([a, b], i) => v(o, t + i * 0.16, { type: 'sawtooth', f: [[0, a], [0.1, b]], dur: i === 2 ? 0.22 : 0.12, filt: ['bandpass', 2200, 2], gain: 0.12 })); });
  sound.define('ani', (o, t) => v(o, t, { type: 'sine', f: [[0, 900], [0.35, 1500]], dur: 0.4, vib: [8, 30], gain: 0.1 }));
  sound.define('coo', (o, t) => { [[0, 0.3], [0.45, 0.2], [0.75, 0.35]].forEach(([d, l]) => v(o, t + d, { type: 'sine', f: [[0, 380], [l, 330]], dur: l, am: [12, 0.3], gain: 0.16 })); });
  sound.define('gawk', (o, t) => { for (let i = 0; i < 5; i++) v(o, t + i * 0.2, { type: 'sawtooth', f: [[0, 520], [0.12, 470]], dur: 0.13, filt: ['bandpass', 800, 1.6], am: [30, 0.5], gain: 0.08 }); });
  sound.define('chip', (o, t) => { for (let i = 0; i < 2; i++) v(o, t + i * 0.14, { type: 'square', f: [[0, 6000], [0.04, 5200]], dur: 0.05, filt: ['bandpass', 5600, 3], gain: 0.04 }); });
  sound.define('churr', (o, t) => { for (let i = 0; i < 6; i++) v(o, t + i * 0.11, { type: 'square', f: [[0, 1500], [0.07, 1250]], dur: 0.08, filt: ['bandpass', 1400, 2], gain: 0.07 }); });
  sound.define('clatter', (o, t) => v(o, t, { noise: 1, dur: 0.6, filt: ['bandpass', 1800, 2], am: [18, 1], gain: 0.07 }));
  sound.define('caracara', (o, t) => v(o, t, { type: 'sawtooth', f: [[0, 700], [0.6, 520]], dur: 0.65, filt: ['bandpass', 900, 1.4], am: [16, 0.9], gain: 0.12 }));
  return true;
}

// ---------------------------------------------------------------------------------------------
// 8. Encyclopedia page (journal.addPage): every bird, its silhouette, where to find it, and whether you have seen it
// ---------------------------------------------------------------------------------------------
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KIT_SIL = { sea: [0.66, 0.11, 0.16], dive: [0.56, 0.1, 0.15], land: [0.6, 0.12, 0.15], wader: [0.86, 0.14, 0.27] };   // wing reach, chord, body half length
/** A top-down silhouette from the species' shape numbers (unknown birds are drawn in one quiet colour). */
export function silhouette(B, known) {
  const sh = B.sh, [reach, chord, bl] = KIT_SIL[B.kit], span = reach * (sh.span ?? 1), c = chord * (sh.chord ?? 1), fat = 0.1 * (sh.fat ?? 1);
  const tl = 0.13 * (sh.tail ?? 1), fork = clamp(sh.fork ?? 0, -0.5, 1), st = (sh.streamer ?? 0) * 0.5, beak = (B.kit === 'wader' ? 0.17 : 0.09) * (sh.beak ?? 1);
  const k = 0.9 / Math.max(span, bl + tl + st + beak + 0.12), P = (x, y) => `${(x * k * 50 + 50).toFixed(1)},${(y * k * 50 + 50).toFixed(1)}`;
  const body = known ? B.pal[0] : '#4d6577', wing = known ? B.pal[1] : '#4d6577', tip = known ? B.pal[2] : '#4d6577', head = known ? B.pal[4] : '#4d6577', bill = known ? B.pal[3] : '#4d6577';
  const y0 = -0.02;
  const wingL = [P(0.04, y0 - 0.02), P(span * 0.45, y0 - c * 0.15), P(span, y0 + c * 0.35), P(span * 0.6, y0 + c * 0.9), P(0.04, y0 + c * 0.75)].join(' ');
  const wingR = wingL.split(' ').map((p) => { const [x, y] = p.split(',').map(Number); return `${(100 - x).toFixed(1)},${y}`; }).join(' ');
  const tipL = [P(span * 0.72, y0 + c * 0.05), P(span, y0 + c * 0.35), P(span * 0.72, y0 + c * 0.72)].join(' ');
  const tipR = tipL.split(' ').map((p) => { const [x, y] = p.split(',').map(Number); return `${(100 - x).toFixed(1)},${y}`; }).join(' ');
  const tb = bl * 0.85, tail = [P(-0.05, tb), P(0.05, tb), P(0.07, tb + tl), P(0, tb + tl * (1 - fork)), P(-0.07, tb + tl)].join(' ');
  const strm = st > 0 ? `<polygon points="${[P(-0.008, tb + tl), P(0.008, tb + tl), P(0, tb + tl + st)].join(' ')}" fill="${body}"/>` : '';
  return `<svg viewBox="0 0 100 100" width="64" height="64" aria-hidden="true" style="flex:none">`
    + `<polygon points="${wingL}" fill="${wing}"/><polygon points="${wingR}" fill="${wing}"/><polygon points="${tipL}" fill="${tip}"/><polygon points="${tipR}" fill="${tip}"/>`
    + `<polygon points="${tail}" fill="${wing}"/>${strm}`
    + `<ellipse cx="50" cy="${(y0 * k * 50 + 50).toFixed(1)}" rx="${(fat * k * 50).toFixed(1)}" ry="${(bl * k * 50).toFixed(1)}" fill="${body}"/>`
    + `<circle cx="50" cy="${((y0 - bl) * k * 50 + 50).toFixed(1)}" r="${(fat * 0.7 * k * 50).toFixed(1)}" fill="${head}"/>`
    + `<polygon points="${[P(-0.015, y0 - bl - fat * 0.5), P(0.015, y0 - bl - fat * 0.5), P(0, y0 - bl - fat * 0.5 - beak)].join(' ')}" fill="${bill}"/></svg>`;
}

// ---------------------------------------------------------------------------------------------
// 9. createBirds
// ---------------------------------------------------------------------------------------------
const CAPS = { sea: 300, dive: 200, land: 120, wader: 120 };
const SIM_R = 280;                       // m: island birds nearer than this think (flyers always do)
const NEAR_BASE = 90, NEAR_PER_S = 60;   // m: full body nearer than NEAR_BASE + NEAR_PER_S * scale, the 20-triangle body beyond
const ISLE_DRAW = 800, SEA_DRAW = 1800, WADER_DRAW = 320, NEST_DRAW = 140;
const SEEN_BASE = 25, SEEN_PER_S = 45;   // m: a bird this close and in view counts as seen
// Sea mixes by region: the warm sea, the windy south round Whalebone and the trench, the west by Gullhaven and Stillwater. The whole sea is
// tropical (the field notes, bird-notes.js): the laughing gull is the harbour gull, and the herring gull, the cold-water birds and the
// out-of-range ones (kittiwake, white tern, wedge-tailed shearwater, storm petrel, albatross, skua, gannet, great cormorant, puffin,
// guillemot, collared kingfisher, the escaped scarlet macaw) come only as rare visitors (birding.js spawns them with spawnVisitor).
const MIX = {
  warm: { work: ['booby', 'booby', 'noddy', 'noddy', 'sooty', 'sooty', 'tern', 'audubon', 'masked', 'bridled'], high: 'frigate',
    follow: [['booby', 'bow'], ['redfoot', 'bow'], ['frigate', 'high']], raft: ['noddy', 'audubon', 'audubon'] },
  cold: { work: ['audubon', 'audubon', 'masked', 'sooty', 'booby', 'bridled'], high: 'frigate',
    follow: [['redfoot', 'bow'], ['laughing', 'stern'], ['laughing', 'stern']], raft: ['audubon', 'audubon'] },
  west: { work: ['booby', 'booby', 'noddy', 'noddy', 'laughing', 'royaltern'], high: 'frigate',
    follow: [['booby', 'bow'], ['laughing', 'stern'], ['laughing', 'stern']], raft: ['audubon', 'noddy'] },
  // Phase 9 G: fry close to the beaches (pelagic.js 'fry' balls): brown pelicans plunging, laughing gulls waiting round them
  // to snatch what spills from the pouch, a royal tern or two
  inshore: { work: ['pelican', 'laughing', 'pelican', 'laughing', 'pelican', 'royaltern'], high: 'frigate' },
};
/** The mix of birds that works a bait ball: inshore fry draw pelicans, open-sea balls the region's birds. */
export const workMixFor = (b) => (regionMix() ? 'region' : b && b.inshore ? 'inshore' : regionAt(b.x, b.z));
const regionAt = (x, z) => (!isHome() ? (regionMix() ? 'region' : 'warm') : z > 3600 || hyp(x - 700, z - 5700) < 2400 ? 'cold' : x < -1000 && z < -300 ? 'west' : 'warm');   // (the home sea's areas; elsewhere warm water, 2.5)
// Phase 13 task 2.3: a region's own sea birds (region.js life().seaBirds, MIX's shape plus near: the followers near land, skim: the
// skimmers' bird or null for none, commute: the dusk and dawn flights), so the cold north has no boobies or frigatebirds. A region
// without one (the far coral chain) keeps the warm mix as before; at home this is never read.
const regionMix = () => { if (isHome()) return null; const L = regionLife(); return L && L.seaBirds && typeof L.seaBirds === 'object' ? L.seaBirds : null; };
const mixOf = (k) => (k === 'region' ? regionMix() || MIX.warm : MIX[k]);
const DIP = new Set(['noddy', 'sooty', 'gull', 'kittiwake', 'skua', 'laughing', 'bridled']);
const HOME_FLIGHT = { home: ['laughing'], atoll: ['frigate', 'pelican', 'royaltern'], volcano: ['wcpigeon'], mangrove: ['ibis', 'egret', 'wcpigeon'], cliffs: ['tropicbird', 'laughing'], cays: ['noddy', 'laughing', 'royaltern'], kelprock: ['booby', 'noddy'], whalebone: ['audubon', 'masked'] };

// ---- Phase 13 task 2.3 (visual pass): a seabird colony's crowd -------------------------------------------------------------------
// The colony's own birds above (BirdColony) are a few dozen, drawn close to. A seabird cliff reads from the sea by its numbers: lines
// of dark-backed, white-fronted auks along every ledge, white kittiwakes on their nests, white-washed rock under them, puffins on
// the turf by their burrows, and birds wheeling round the rock and whirring out to sea and back. A colony with `crowd` (region
// life: colonies[].crowd = { rad, top, tiers: [heights], shelf, out, guillemot, kittiwake, puffin, air }) gets:
//   colony-crowd      ONE mesh, vertex colours, built once: the ledges themselves (a rock shelf where the birds stand, a
//                     white-streaked face under it), the sitting birds on them and the puffins and burrow mouths on the turf rim
//   colony-crowd-air  ONE mesh: the birds in the air, flown in its vertex shader (nothing to do each frame but the clock)
// The places come from the ground itself (g(x, z)) and the colony's seed, so they are the same for every player. colonyCrowd is
// plain data and geometry (no scene), so the tests can ask where every bird stands.
const CROWD = { rock: '#6f7274', rock2: '#55585b', guano: '#e9e7dd', guano2: '#cfcdc2', auk: '#27221f', white: '#f2f1ea', grey: '#98a2ac', black: '#17171a',
  straw: '#b3a273', beakY: '#d9c24a', beakO: '#e8702a', hole: '#15120f', turf: '#4d6b3a', face: '#dcdad0' };
for (const k in CROWD) CROWD[k] = new THREE.Color(CROWD[k]);   // (linear, as vertex colours are)
/** Where the colony's crowd stands. Returns { sites, ledges, build(skip) -> BufferGeometry, air() -> rows }: sites [{ id, x, y, z,
 *  yaw, a (bearing from the middle), r, ledge (index, or -1 on the turf) }], ledges [{ y, a0, a1, id, pts: [[a, r]] }]. */
export function colonyCrowd(C, g) { const it = colonyCrowdSteps(C, g); for (;;) { const r = it.next(); if (r.done) return r.value; } }
/** The same in steps (a generator that yields between ledges, so the caller can spread it over frames); returns the crowd. */
export function* colonyCrowdSteps(C, g) {
  const K = C.crowd, rng = mulberry((C.seed || 1) * 104729 + 71), rnd = (a, b) => a + (b - a) * rng();
  const OUT = K.out ?? 0.5, SH = K.shelf ?? 1.4, S = K.scale ?? 1.25;
  const at = (a, r) => g(C.x + Math.sin(a) * r, C.z + Math.cos(a) * r);
  /** the rock's radius at height y on bearing a (the ground falls outward): bisection, from the last answer when there is one */
  const surfR = (a, y, r0) => {
    let lo = K.rad * 0.3, hi = K.rad * 0.95;
    if (r0 != null && at(a, r0 - 3) > y && at(a, r0 + 3) <= y) { lo = r0 - 3; hi = r0 + 3; }
    for (let k = 0; k < (r0 != null ? 6 : 9); k++) { const m = (lo + hi) / 2; if (at(a, m) > y) lo = m; else hi = m; }
    return (lo + hi) / 2;
  };
  const ledges = [], sites = [];
  const want = { guillemot: K.guillemot ?? 0, kittiwake: K.kittiwake ?? 0 };
  // the ledges: on each tier, runs of shelf with gaps between, most of them the guillemots', some the kittiwakes'
  const plan = [];
  for (const y of K.tiers) {
    let a = rnd(0, 0.5);
    while (a < TAU - 0.12) {
      const len = rnd(7, 19), r = K.rad * 0.62, da = len / r, id = rng() < (K.kittiwakeShare ?? 0.3) ? 'kittiwake' : 'guillemot';
      if (a + da > TAU) break;
      plan.push({ y: y + rnd(-1.2, 1.2), a0: a, a1: a + da, id, len }); a += da + rnd(2.5, 8) / r;
    }
  }
  const total = { guillemot: 0, kittiwake: 0 }; for (const P of plan) total[P.id] += P.len;
  for (const P of plan) {
    const n = Math.max(3, Math.round((P.a1 - P.a0) * K.rad * 0.62 / 2)), pts = []; let r0 = null;
    for (let k = 0; k <= n; k++) { const a = P.a0 + (P.a1 - P.a0) * k / n; r0 = surfR(a, P.y, r0); pts.push([a, r0]); }
    const L = { y: P.y, a0: P.a0, a1: P.a1, id: P.id, pts, w: SH * rnd(0.85, 1.15) }, li = ledges.length; ledges.push(L);
    yield;
    // the birds along it: guillemots shoulder to shoulder in clumps near the lip, kittiwakes a nest's width apart
    const gap = (P.id === 'kittiwake' ? 1.05 : 0.4) * S, m = Math.round(want[P.id] * P.len / Math.max(1, total[P.id]));
    const slots = Math.floor(P.len / gap), pick = Math.min(m, slots); let s0 = rnd(0, 1);
    for (let k = 0; k < slots; k++) {
      if ((k + 0.5) / slots * pick < sites.length - (L.first ?? (L.first = sites.length))) continue;   // spread the tier's share along it
      const f = (k + 0.5 + rnd(-0.25, 0.25)) / slots, q = f * n, i = Math.min(n - 1, Math.floor(q)), t = q - i;
      const a = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, rr = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t;
      const r = rr + OUT + L.w * (P.id === 'kittiwake' ? rnd(0.45, 0.7) : rnd(0.5, 0.86)), out = rng() < 0.7;
      sites.push({ id: P.id, x: C.x + Math.sin(a) * r, y: L.y, z: C.z + Math.cos(a) * r, yaw: a + (out ? rnd(-0.5, 0.5) : Math.PI + rnd(-0.8, 0.8)), a, r, ledge: li, s: S * rnd(0.9, 1.1), s0 });
    }
  }
  // the puffins: on the turf where the cap rolls over into the cliff (the skyline from a boat), each by a burrow's mouth
  const burrows = [];
  for (let k = 0; k < (K.puffin ?? 0); k++) {
    const a = rnd(0, TAU), y = K.top - rnd(0.3, 4.5), r = surfR(a, y, null), h = at(a, r);
    sites.push({ id: 'puffin', x: C.x + Math.sin(a) * r, y: h, z: C.z + Math.cos(a) * r, yaw: a + rnd(-1.1, 1.1), a, r, ledge: -1, s: S * rnd(0.9, 1.1) });
    if (rng() < 0.7) { const b = a + rnd(-0.02, 0.02), rb = r + rnd(0.5, 1.1); burrows.push({ a: b, r: rb, y: at(b, rb) }); }
    if (k % 8 === 7) yield;
  }
  /** One mesh of it all; `skip` (a Set of sites) are left out (the colony's own animated birds stand there). In steps, as above. */
  const build = (skip = null) => { const it = buildSteps(skip); for (;;) { const r = it.next(); if (r.done) return r.value; } };
  function* buildSteps(skip = null) {
    const P = [], Q = [], I = [];
    let cr = 1, cg = 1, cb = 1, made = 0;
    const col = (h, h2 = null, k = 0) => { cr = h.r; cg = h.g; cb = h.b; if (h2) { cr += (h2.r - cr) * k; cg += (h2.g - cg) * k; cb += (h2.b - cb) * k; } };
    const v = (x, y, z) => { P.push(x, y, z); Q.push(cr, cg, cb); return P.length / 3 - 1; };
    const pol = (a, r, y) => v(C.x + Math.sin(a) * r, y, C.z + Math.cos(a) * r);
    const quad = (a, b, d, e) => { I.push(a, b, d, a, d, e); };
    for (const L of ledges) {
      const n = L.pts.length - 1;
      for (let k = 0; k < n; k++) {
        const [a0, r0] = L.pts[k], [a1, r1] = L.pts[k + 1], e0 = k === 0 ? 0.35 : 1, e1 = k === n - 1 ? 0.35 : 1;   // the ends taper into the rock
        const w0 = L.w * e0, w1 = L.w * e1, g0 = rng(), streak = g0 < 0.62, drop = streak ? 2.6 + 3.4 * rng() : 2.2;   // (a streak: the whitewash running well down the cliff)
        // the shelf's top: rock, white with droppings toward the lip
        col(CROWD.rock, CROWD.guano, 0.35); const i0 = pol(a0, r0 + OUT - 0.7, L.y), i1 = pol(a1, r1 + OUT - 0.7, L.y);
        col(CROWD.guano, CROWD.rock, 0.25 * g0); const o1 = pol(a1, r1 + OUT + w1, L.y), o0 = pol(a0, r0 + OUT + w0, L.y); quad(i0, o0, o1, i1);
        // the face under it: white-washed below the lip, streaked, darkening to bare rock where it meets the cliff
        col(streak ? CROWD.guano : CROWD.guano2, CROWD.rock, streak ? 0.05 : 0.5); const t0 = pol(a0, r0 + OUT + w0, L.y), t1 = pol(a1, r1 + OUT + w1, L.y);
        const yu = L.y - 1.1, u0 = surfR(a0, yu, r0) + 0.5, u1 = surfR(a1, yu, r1) + 0.5;   // the shelf's underside meets the cliff here
        col(streak ? CROWD.guano : CROWD.guano2, CROWD.rock, streak ? 0.15 : 0.6); const m0 = pol(a0, u0, yu), m1 = pol(a1, u1, yu); quad(t0, m0, m1, t1);
        if (streak) {   // and the wash runs on down the rock, lying on it, thinning to a ragged end
          const y0 = L.y - drop * (0.75 + 0.5 * rng()), y1 = L.y - drop * (0.75 + 0.5 * rng()), ym = (yu + Math.min(y0, y1)) / 2;
          const c0 = pol(a0, surfR(a0, ym, u0) + 0.5, ym), c1 = pol(a1, surfR(a1, ym, u1) + 0.5, ym); quad(m0, c0, c1, m1);
          col(CROWD.guano2, CROWD.rock, 0.35); const b0 = pol(a0, surfR(a0, y0, u0) + 0.42, y0), b1 = pol(a1, surfR(a1, y1, u1) + 0.42, y1); quad(c0, b0, b1, c1);
        }
      }
      if (++made % 12 === 0) yield;
    }
    // a bird: a lathe of 5 sides up its body (rows of [height, radius]), coloured by which way each side faces, with a beak
    const SIDES = 5, lathe = (x, y, z, yaw, s, rows, paint, lz = 1) => {
      const base = P.length / 3, cy = Math.cos(yaw), sy = Math.sin(yaw);
      for (let i = 0; i < rows.length; i++) for (let j = 0; j < SIDES; j++) {
        const ph = TAU * j / SIDES, fz = Math.cos(ph) * rows[i][1] * lz * s + (rows[i][2] || 0) * s, fx = Math.sin(ph) * rows[i][1] * s;   // fz: toward its front
        paint(i, Math.cos(ph)); v(x + fx * cy + fz * sy, y + rows[i][0] * s, z - fx * sy + fz * cy);
      }
      for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < SIDES; j++) { const j1 = (j + 1) % SIDES, a = base + i * SIDES + j, b = base + i * SIDES + j1, d = base + (i + 1) * SIDES + j1, e = base + (i + 1) * SIDES + j; I.push(a, b, d, a, d, e); }
    };
    const beak = (x, y, z, yaw, s, h, f, len, w, hex) => {   // a small wedge pointing forward from (f ahead, h up)
      const cy = Math.cos(yaw), sy = Math.sin(yaw), px = (fx, fy, fz) => v(x + fx * s * cy + fz * s * sy, y + fy * s, z - fx * s * sy + fz * s * cy);
      col(hex); const a = px(0, h + w, f), b = px(-w * 0.6, h - w, f), d = px(w * 0.6, h - w, f), t = px(0, h - w * 0.3, f + len); I.push(a, b, t, a, t, d, b, d, t);
    };
    const AUK = [[0, 0.055], [0.11, 0.092], [0.26, 0.07], [0.35, 0.052, 0.015], [0.42, 0.012, 0.02]];
    const KIT = [[0.03, 0.08], [0.1, 0.125], [0.2, 0.1, 0.02], [0.27, 0.05, 0.07], [0.31, 0.01, 0.08]];
    const PUF = [[0, 0.05], [0.09, 0.088], [0.2, 0.072], [0.27, 0.062, 0.012], [0.32, 0.012, 0.015]];
    for (const q of sites) {
      if (skip && skip.has(q)) continue;
      if (++made % 24 === 0) yield;
      if (q.id === 'guillemot') {
        lathe(q.x, q.y, q.z, q.yaw, q.s, AUK, (i, f) => { if (i <= 2 && f > 0.2) col(CROWD.white); else col(CROWD.auk); });
        beak(q.x, q.y, q.z, q.yaw, q.s, 0.385, 0.05, 0.075, 0.014, CROWD.black);
      } else if (q.id === 'kittiwake') {
        lathe(q.x, q.y, q.z, q.yaw, q.s * 1.5, [[-0.03, 0.2], [0.035, 0.13]], () => col(CROWD.straw, CROWD.guano, 0.35));   // the nest
        lathe(q.x, q.y, q.z, q.yaw, q.s, KIT, (i, f) => { if (i >= 1 && i <= 2 && f < 0.35) col(i === 1 && f < -0.7 ? CROWD.black : CROWD.grey); else col(CROWD.white); }, 1.45);
        beak(q.x, q.y, q.z, q.yaw, q.s, 0.285, 0.13, 0.05, 0.012, CROWD.beakY);
      } else {
        lathe(q.x, q.y, q.z, q.yaw, q.s, PUF, (i, f) => { if (f > 0.2 && i <= 3) col(i === 3 ? CROWD.face : CROWD.white); else col(CROWD.black); });
        beak(q.x, q.y, q.z, q.yaw, q.s, 0.265, 0.055, 0.075, 0.034, CROWD.beakO);
      }
    }
    // the burrows' mouths: dark half rounds in the turf just under the rim, facing out
    for (const b of burrows) {
      const x = C.x + Math.sin(b.a) * b.r, z = C.z + Math.cos(b.a) * b.r, tx = Math.cos(b.a), tz = -Math.sin(b.a), ox = Math.sin(b.a) * 0.05, oz = Math.cos(b.a) * 0.05, R = 0.2 * S;
      col(CROWD.hole); const m = v(x + ox, b.y + 0.02, z + oz); let last = null;
      for (let k = 0; k <= 4; k++) { const t = Math.PI * k / 4, p = v(x + ox + tx * Math.cos(t) * R, b.y + 0.02 + Math.sin(t) * R * 0.9, z + oz + tz * Math.cos(t) * R); if (last != null) I.push(m, last, p); last = p; }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(Q, 3)); geo.setIndex(I);
    yield; geo.computeVertexNormals(); geo.computeBoundingSphere();
    return geo;
  }
  /** The birds in the air, one row each: [kind (0 wheeling, 1 to sea and back), radius or reach, height, phase, rad/s, size, bearing, dark (0 white, 1 auk)]. */
  function air() {
    const rows = [], n = K.air ?? 0;
    for (let k = 0; k < n; k++) {
      const far = rng() < 0.34, dark = far ? (rng() < 0.75 ? 1 : 0) : (rng() < 0.3 ? 1 : 0);
      if (far) rows.push([1, rnd(120, 300), rnd(10, K.top - 8), rnd(0, TAU), rnd(0.16, 0.3) * (rng() < 0.5 ? 1 : -1), S * rnd(0.3, 0.38), C.th + rnd(-1.5, 1.5), dark]);
      else { const high = rng() < 0.3, r = high ? rnd(15, K.rad * 0.75) : rnd(K.rad * 0.92, K.rad * 1.5); rows.push([0, r, high ? K.top + rnd(5, 24) : rnd(6, K.top + 4), rnd(0, TAU), rnd(8, 11) / r * (rng() < 0.5 ? 1 : -1), S * rnd(0.42, 0.52), 0, dark]); }
    }
    return rows;
  }
  return { sites, ledges, burrows, build, buildSteps, air, surfR, out: OUT };
}
/** The crowd's two materials, made once and kept (so a region's warm list links the programs the colony draws with). */
let CROWD_MAT = null, CROWD_AIR_MAT = null;
function crowdMaterial() { return CROWD_MAT || (CROWD_MAT = makeToonMaterial({ vertexColors: true, key: 'isle-solid' })); }
function crowdAirMaterial() {
  if (CROWD_AIR_MAT) return CROWD_AIR_MAT;
  CROWD_AIR_MAT = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uNight: SHARED.night || { value: 0 } },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute vec4 aO, aK; attribute vec3 color; uniform float uT, uNight; uniform vec3 uC; varying vec3 vCol; varying float vUp;
      vec3 path(float th) {
        if (aK.x < 0.5) { float r = aO.x * (1.0 + 0.16 * sin(th * 2.0 + aO.z * 5.0)); return vec3(sin(th) * r, aO.y + 2.5 * sin(th * 1.7 + aO.z * 3.0), cos(th) * r); }
        // out to sea low and fast, back up to the ledge: a long thin loop on its own bearing
        float u = 0.5 - 0.5 * cos(th), along = 52.0 + u * aO.x, across = sin(th) * aO.x * 0.13, h = mix(aO.y, 2.5 + 2.0 * aK.z, smoothstep(0.08, 0.55, u));
        float sb = sin(aK.w), cb = cos(aK.w);
        return vec3(sb * along + cb * across, h, cb * along - sb * across);
      }
      void main() {
        float th = aO.z + uT * aO.w, sg = sign(aO.w);
        vec3 p = path(th), f = normalize(path(th + 0.02 * sg) - p + vec3(0.0, 0.0, 1e-5)), r = normalize(cross(vec3(0.0, 1.0, 0.0), f)), up = cross(f, r);
        float bank = aK.x < 0.5 ? 0.45 * sg : 0.0; r = normalize(r * cos(bank) + up * sin(bank)); up = cross(f, r);
        float flapRate = aK.x < 0.5 ? mix(4.5, 9.0, aK.z) : 10.0, glide = aK.x < 0.5 ? smoothstep(-0.2, 0.5, sin(uT * 0.6 + aO.z * 7.0)) : 1.0;
        float flap = sin(uT * flapRate + aO.z * 11.0) * mix(0.25, 0.75, glide), s = aK.y * (1.0 - smoothstep(0.55, 0.8, uNight));
        s *= smoothstep(9.0, 30.0, distance(cameraPosition, uC + p));   // six flat triangles: only ever a speck far off (those heading out to sea fly at eye height, and one passing a boat was a dark beam across the view)
        vec3 w = uC + p + (r * position.x + f * position.z + up * (position.y + abs(position.x) * flap)) * s;
        vCol = color; vUp = up.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uNight; varying vec3 vCol; varying float vUp;
      void main() {
        gl_FragColor = vec4(vCol * (gl_FrontFacing == (vUp > 0.0) ? 1.0 : 0.72) * (1.0 - 0.8 * uNight), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  CROWD_AIR_MAT.name = 'colony-crowd-air';
  return CROWD_AIR_MAT;
}
/** The mesh of the birds in the air from colonyCrowd(...).air(): each a body and two wings (6 triangles), flown by the shader. */
function crowdAirMesh(C, rows) {
  const P = [], Q = [], O = [], Kk = [], I = [], c = new THREE.Color();
  const WHITE = CROWD.white, GREY = CROWD.grey, BLACK = CROWD.black, AUK = CROWD.auk;
  for (const [kind, r, y, ph, w, s, bear, dark] of rows) {
    const b = P.length / 3, body = dark ? AUK : WHITE, wing = dark ? AUK : GREY, tip = dark ? AUK : BLACK, span = dark ? 0.8 : 1.15, ch = dark ? 0.2 : 0.24;
    const V = [[0, 0, 0.42, body], [0.1, 0, 0, body], [0, 0, -0.5, dark ? AUK : WHITE], [-0.1, 0, 0, body],     // the body: a slim diamond, nose to tail
      [0.08, 0, 0.16, wing], [span * 0.55, 0, 0.2, wing], [span, 0, -0.04, tip], [0.08, 0, -ch, wing],          // the right wing
      [-0.08, 0, 0.16, wing], [-span * 0.55, 0, 0.2, wing], [-span, 0, -0.04, tip], [-0.08, 0, -ch, wing]];     // the left
    for (const q of V) { P.push(q[0], q[1], q[2]); c.copy(q[3]); Q.push(c.r, c.g, c.b); O.push(r, y, ph, w); Kk.push(kind, s, dark, bear); }
    I.push(b, b + 1, b + 2, b, b + 2, b + 3, b + 4, b + 5, b + 6, b + 4, b + 6, b + 7, b + 8, b + 10, b + 9, b + 8, b + 11, b + 10);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(Q, 3));
  geo.setAttribute('aO', new THREE.Float32BufferAttribute(O, 4)); geo.setAttribute('aK', new THREE.Float32BufferAttribute(Kk, 4)); geo.setIndex(I);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(C.x, 20, C.z), 500);
  const m = new THREE.Mesh(geo, crowdAirMaterial()); m.name = 'colony-crowd-air'; m.frustumCulled = false; m.castShadow = false;
  m.onBeforeRender = () => { m.material.uniforms.uC.value.set(m.userData.cx, 0, m.userData.cz); };
  m.userData.cx = C.x; m.userData.cz = C.z;
  return m;
}
/** A region's warm list (regions/north/region.js): the crowd's materials as the colony draws them. */
let COLONY_WARM = null;
export function colonyWarm() {
  if (COLONY_WARM) return COLONY_WARM;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(9).fill(1), 3));
  const a = new THREE.Mesh(g, crowdMaterial()); a.receiveShadow = true; a.name = 'colony-crowd-warm';
  const b = crowdAirMesh({ x: 0, z: 0 }, [[0, 10, 5, 0, 1, 0.4, 0, 0]]); b.name = 'colony-crowd-air-warm';
  return (COLONY_WARM = [a, b]);
}

/** More birds for an island once its own are placed: fn(Bc, I) with Bc.colony(id, sites, opts) and friends (nestclimb.js adds its nest sites). */
export const ISLAND_HOOKS = [];
/** Phase 13 task 2.3: more bait balls for the sea birds to work: fn(fx, fz, out) pushes { x, z, formed: true } records into out
 *  (encounters.js adds one for a humpbacks' bubble net while it runs, so gulls and kittiwakes come to dive on the herring). Empty
 *  unless an encounter runs; read with the other sources every half second. */
export const BALL_SOURCES = new Set();
// In the one connected sea: sea birds work the outer edge of Ringwater's reef by day, where a boat from Lantern Cays raises it.
const REEF_EDGE = ONE ? [{ x: 7254, z: -86 }, { x: 7309, z: 1411 }] : [];
export function createBirds({ scene, world, ocean = null, camera, state = null, weather = null, boat = null, player = null, islandLife = null, getFishing = null, schools = null, pelagic = null } = {}) {
  const root = new THREE.Group(); root.name = 'birds'; scene.add(root);
  const kits = {};
  for (const name of ['sea', 'dive', 'land', 'wader']) { kits[name] = new BirdKit(name, BIRDS.filter((b) => b.kit === name), CAPS[name]); root.add(kits[name].mesh); }
  const far = new BirdKit('far', BIRDS, 420); root.add(far.mesh);
  const nests = createNests(); root.add(nests.mesh);
  const sound = islandLife && islandLife.sound ? islandLife.sound : null;
  const callsOk = defineCalls(sound);
  const frustum = new THREE.Frustum(), _m = new THREE.Matrix4(), _s = new THREE.Sphere();
  const lastP = { x: 0, z: 0, ok: false };
  const stats = { agents: 0, drawn: 0, near: 0, far: 0, nests: 0, tris: 0, drawCalls: 0, flushes: 0, dives: 0, lureDives: 0, splashes: 0, groups: {}, colonies: [], seen: 0, calls: callsOk, lastNew: null };
  const E = {
    px: 0, py: 0, pz: 0, mode: 'walk', boat: false, fearK: 1, night: 0, hour: 12, t: 0, rep: null, under: false, stats,
    g: (x, z) => world.groundAt(x, z),
    sea: (x, z) => (ocean && ocean.heightAt ? ocean.heightAt(x, z, E.t) : 0),
    splash: (x, y, z, s) => { stats.splashes++; const L = islandLife && islandLife._E; if (L && L.splash) L.splash(x, y, z, s); },
    ripple: (x, z, s, mode) => { const r = pelagic && pelagic.ripples; if (r) { stats.ripples = (stats.ripples || 0) + 1; r.add(x, z, s, mode); } },   // water rings (pelagic.js, ripples.js)
    call: (kind, x, y, z) => { if (sound && kind) sound.call(kind, x, y, z, camera); if (hooks.call && kind) hooks.call(kind, x, y, z); },
  };
  const hooks = { call: null, page: null };   // birding.js: hears every call (to name its direction) and draws the Birds page as the life list

  // ---- island birds, placed through island-life's survey
  const islandCols = new Set();
  const hook = {
    *island(I, S, ctx) {
      const Bc = new BirdColony(I, world, mulberry(I.seed * 7919 + 13), ctx.C);
      const recipe = RECIPES[I.kind];
      if (recipe) yield* recipe(Bc, S, ctx);
      for (const f of ISLAND_HOOKS) { try { f(Bc, I); } catch (e) { console.error(e); } }   // nestclimb.js: the marked nest sites
      Bc.away = !regionIslands().includes(I);
      islandCols.add(Bc);
      return Bc;
    },
    drop(Bc) { islandCols.delete(Bc); },
  };
  // Phase 11 (2.5): a colony belongs to its island's region. island-life.js (home-bound) does not drop the home colonies when
  // the boat leaves, so away from home they rest: not stepped, drawn or found, until their region is current again.
  const offRegion = onRegionChange(() => { const IL = regionIslands(); for (const Bc of islandCols) Bc.away = !IL.includes(Bc.I); dropRegionColonies(); });

  // ---- Phase 12 (2.2): a region's seabird colonies (region.js life().colonies: [{ id, island, x, z, th, cx, cz, seed, birds:
  // [{ id, how: 'nest' | 'ledge' | 'perch' | 'flock' | 'fish', n, chick, call }] }]). island-life.js (home-bound) places no
  // birds away from home, so these are placed here from the ground itself when the focus comes within 1500 m, and dropped when
  // the region changes. Seeded by the colony's seed: the same nests for every player.
  const regionCols = new Map();   // colony id -> BirdColony
  const dropCrowd = (Bc) => { const W = Bc.crowd; if (!W) return; Bc.crowd = null; for (const m of [W.mesh, W.airMesh]) if (m) { m.removeFromParent(); m.geometry.dispose(); } };
  function dropRegionColonies() { for (const Bc of regionCols.values()) { islandCols.delete(Bc); dropCrowd(Bc); } regionCols.clear(); crowdJobs.clear(); }
  // A colony with a crowd is placed over a few frames (crowdJobs: its ledges are found from the ground, then its mesh is made, in
  // slices of a few milliseconds from update); one without is placed at once, as before.
  const crowdJobs = new Map();   // colony id -> generator
  function runCrowdJobs(ms = 4) {
    if (!crowdJobs.size) return;
    const t0 = performance.now();
    for (const [id, job] of crowdJobs) {
      for (;;) { let r; try { r = job.next(); } catch (e) { console.warn(`The ${id} colony could not be placed (${e.message})`); r = { done: true }; } if (r.done) { crowdJobs.delete(id); break; } if (performance.now() - t0 > ms) return; }
    }
  }
  function regionColonies(fx, fz) {
    const L = isHome() ? null : regionLife();
    if (!L || !Array.isArray(L.colonies)) return;
    for (const C of L.colonies) {
      if (regionCols.has(C.id) || crowdJobs.has(C.id) || hyp(fx - C.x, fz - C.z) > 1500) continue;
      const I = regionIslands().find((q) => q.id === C.island); if (!I) continue;
      const job = placeColony(C, I);
      if (C.crowd) crowdJobs.set(C.id, job); else for (;;) if (job.next().done) break;
    }
  }
  function* placeColony(C, I) {
      const g = (x, z) => world.groundAt(x, z), pkg0 = regionLife();
      // the crowd (Phase 13 visual pass): its ledges are where the colony's own ledge birds stand, its turf rim where the puffins do
      const W = C.crowd ? yield* colonyCrowdSteps(C, g) : null, used = new Set();
      if (regionLife() !== pkg0 || regionCols.has(C.id)) return;   // the region changed while the ledges were being found
      const Bc = new BirdColony(I, world, mulberry((C.seed || 1) * 7919 + 13), null);
      const rng = Bc.rng, cand = [];
      for (let i = 0; i < 260; i++) {   // the ground round the colony: height, slope and the way the slope faces
        const a = rng() * TAU, r = 75 * Math.sqrt(rng()), x = C.x + Math.sin(a) * r, z = C.z + Math.cos(a) * r, h = g(x, z);
        if (!(h > 2)) continue;
        const gx = (g(x + 1, z) - g(x - 1, z)) / 2, gz = (g(x, z + 1) - g(x, z - 1)) / 2, sl = Math.hypot(gx, gz);
        cand.push({ x, y: h, z, sl, yaw: sl > 0.01 ? Math.atan2(-gx, -gz) : rng() * TAU });
      }
      const out = { x: C.x + Math.sin(C.th) * 45, z: C.z + Math.cos(C.th) * 45 }, top = cand.reduce((m, p) => Math.max(m, p.y), 0);
      const own = (id, n, gap) => { const list = pickSpread(rng, W.sites.filter((q) => q.id === id), n, gap); for (const q of list) used.add(q); return list; };
      for (const b of C.birds || []) {
        if (!BY[b.id]) continue;
        const n = b.n || 6, opt = { chick: b.chick ?? 0.4, nest: null, shy: 9, restless: 1 / 70, call: b.call, callEvery: 20, orbit: { x: out.x, z: out.z, r: 30, y: top + 6, dy: 4 } };
        if (W && (b.how === 'nest' || b.how === 'ledge') && W.sites.some((q) => q.id === b.id)) Bc.colony(b.id, own(b.id, n, b.how === 'nest' ? 2.5 : 1.5), opt);
        else if (b.how === 'nest') Bc.colony(b.id, pickSpread(rng, cand.filter((p) => p.sl < 0.45 && p.y > 6), n, 2.5), opt);
        else if (b.how === 'ledge') Bc.colony(b.id, pickSpread(rng, cand.filter((p) => p.sl > 0.6 && p.y > 8), n, 1.5), opt);
        else if (b.how === 'perch') Bc.perchers(b.id, cand.filter((p) => p.y > 3), n, { ...opt, gap: 1.5 });
        else if (b.how === 'flock') Bc.airFlock(b.id, n, { orbit: { x: out.x, z: out.z, r: 35, y: top + 10, dy: 5 }, speed: 9, spread: 14, shy: 0, call: b.call, callEvery: 6 });
        else if (b.how === 'fish') Bc.flyers(b.id, diver, n, { orbit: { x: C.x + Math.sin(C.th) * 260, z: C.z + Math.cos(C.th) * 260, r: 70, y: 16, spread: 4, dy: 3 }, every: 7, shy: 8 });
        // Phase 13 task 2.3: a bird of prey soaring over high ground, circling up in thermals from `above` m over the ground at the
        // colony's point and gliding on to the next within `r` m (the north's white-tailed eagles along Longfjord's walls)
        else if (b.how === 'soar') Bc.flyers(b.id, wheeler, n, { orbit: { x: C.x, z: C.z, r: b.r ?? 260, y: Math.max(0, g(C.x, C.z)) + (b.above ?? 80), spread: 10, dy: 6 }, mode: 'thermal', call: b.call, callEvery: 40, shy: 0 });
      }
      Bc.away = false; Bc.region = C.id;
      regionCols.set(C.id, Bc); islandCols.add(Bc);
      if (W) {
        const geo = yield* W.buildSteps(used);
        if (regionCols.get(C.id) !== Bc) { geo.dispose(); return; }   // dropped meanwhile
        const mesh = new THREE.Mesh(geo, crowdMaterial()); mesh.name = 'colony-crowd'; mesh.receiveShadow = true; mesh.castShadow = false; mesh.matrixAutoUpdate = false; root.add(mesh);
        const rows = W.air(), airMesh = rows.length ? crowdAirMesh(C, rows) : null; if (airMesh) root.add(airMesh);
        Bc.crowd = { ...W, mesh, airMesh, used, C };
      }
  }
  if (islandLife && islandLife.setBirds) islandLife.setBirds(hook);

  // ---- sea birds in groups around the player
  const groups = [];
  let seaT = 0, restT = 0, commuteT = 5;
  const _balls = [], _pb = [], _sb = [];
  function newGroup(kind, o) { const G = Object.assign({ kind, members: [], age: 0, x: 0, y: 0, z: 0, leaving: false }, o); groups.push(G); return G; }
  function addSea(G, id, brain, x, y, z, o) {
    const B = BY[id];
    const a = makeBird(B, brain, x, y, z, Object.assign({ G, always: true, fold: 0, st: 'fly', v: B.F.speed, yaw: R() * TAU }, o));
    a.s = (B.sh.s ?? 1) * (0.92 + R() * 0.16); G.members.push(a); return a;
  }
  const count = (kind) => { let n = 0; for (const G of groups) if (G.kind === kind) n++; return n; };
  const countWork = (inshore) => { let n = 0; for (const G of groups) if (G.kind === 'work' && !!G.inshore === inshore) n++; return n; };
  function spawnFollow(reg, nearLand) {
    const M = mixOf(reg), h = boat.heading, list = nearLand ? (reg === 'region' ? M.near || M.follow : [['laughing', 'stern'], ['laughing', 'stern'], ['laughing', 'stern']]) : M.follow;
    const G = newGroup('follow', { x: boat.position.x, z: boat.position.z, h, speed: 0, lure: null, lureP: { x: 0, z: 0 }, leaveT: 0, fish: null, fishL: [] });
    list.forEach(([id, role], i) => {
      const th = h + Math.PI + (R() - 0.5) * 1.2, d = 70 + R() * 60;
      addSea(G, id, follower, G.x + Math.sin(th) * d, 18 + R() * 8, G.z + Math.cos(th) * d, { role, dir: R() < 0.5 ? -1 : 1, yaw: h,
        ox: role === 'bow' ? (i % 2 ? 4 : -4) : (i - 1) * 5, oz: role === 'bow' ? 12 + i * 5 : -9 - i * 4, oy: role === 'bow' ? 3.2 + R() : 6 + i * 1.5 });
    });
  }
  function spawnWork(b) {
    const mix = workMixFor(b), M = mixOf(mix), n = mix === 'inshore' ? 6 + ((R() * 3) | 0) : 8 + ((R() * 5) | 0);
    const G = newGroup('work', { inshore: mix === 'inshore', x: b.x, z: b.z, orbit: { x: b.x, z: b.z, r: 14, y: 13, dy: 3 }, high: { x: b.x, z: b.z, r: 35, y: 34, dy: 5 }, lostT: 0, ldx: 0, ldz: 0 });
    for (let k = 0; k < n; k++) {
      const id = M.work[k % M.work.length], B = BY[id], th = R() * TAU, d = 120 + R() * 220, orR = 8 + R() * 12, dir = R() < 0.5 ? -1 : 1;
      const style = DIP.has(id) ? 'dip' : 'plunge', pel = id === 'pelican';   // pelicans dive from lower, sit a while after each dive
      addSea(G, id, diver, b.x + Math.sin(th) * d, 22 + R() * 10, b.z + Math.cos(th) * d, { P: { orbit: G.orbit, every: pel ? 6 + R() * 5 : 2.5 + R() * 3, shy: 3, ball: true, style, float: pel, hover: id === 'tern' || id === 'royaltern', call: id === 'tern' || id === 'sooty' || id === 'royaltern' || id === 'laughing' ? B.call : null },
        orR, orY: pel ? 8 + R() * 4 : (B.kit === 'dive' ? 17 : 11) + R() * 6, ow: dir * B.F.speed / orR * 0.9, oa: R() * TAU, tm: R() * 4, yaw: th + Math.PI });
    }
    const nh = 1 + (R() < 0.5 ? 1 : 0);
    for (let k = 0; k < nh; k++) {
      const B = BY[M.high], th = R() * TAU, orR = 25 + R() * 20, dir = R() < 0.5 ? -1 : 1;
      addSea(G, M.high, wheeler, b.x + Math.sin(th) * 250, 45, b.z + Math.cos(th) * 250, { P: { orbit: G.high, pirate: true }, orR, orY: 30 + R() * 12, ow: dir * B.F.speed / orR, oa: th });
    }
    stats.workSpawned = (stats.workSpawned || 0) + 1;
    return G;
  }
  function spawnSkim(fx, fz, reg) {
    const sk = reg === 'region' ? mixOf(reg).skim : 'audubon'; if (!sk || !BY[sk]) return;
    const th = R() * TAU, d = 250 + R() * 350, h = R() * TAU, n = 5 + ((R() * 5) | 0);
    const G = newGroup('skim', { x: fx + Math.sin(th) * d, z: fz + Math.cos(th) * d, hx: Math.sin(h), hz: Math.cos(h), v: 10 });
    for (let k = 0; k < n; k++) { const ox = (R() - 0.5) * 30, oz = -k * 7 - R() * 6; addSea(G, sk, skimmer, G.x + G.hz * ox + G.hx * oz, 2, G.z - G.hx * ox + G.hz * oz, { ox, oz, yaw: h, oa: R() * TAU }); }
  }
  function spawnRaft(x, z, reg, src) {
    const M = mixOf(reg), n = 6 + ((R() * 7) | 0);
    const G = newGroup('rest', { x, z, nx: x, nz: z, shy: 32, flushT: 0, src });
    for (let k = 0; k < n; k++) { const th = R() * TAU, r = 2 + R() * 12; addSea(G, M.raft[k % M.raft.length], rester, x + Math.sin(th) * r, 0, z + Math.cos(th) * r, { st: 'sit', fold: 1, ox: Math.sin(th) * r, oz: Math.cos(th) * r }); }
  }
  function spawnCommute(fx, fz, dusk) {
    const { island: I, dist } = islandNear(fx, fz);
    if (!I || dist > 2600) return;
    let ux = fx - I.x, uz = fz - I.z; const l = hyp(ux, uz); if (l < 40) { const a = R() * TAU; ux = Math.sin(a); uz = Math.cos(a); } else { ux /= l; uz /= l; }
    const lat = (R() - 0.5) * 500, out = 380 + R() * 260;
    let sx, sz, h;
    if (dusk) { sx = fx + ux * out + uz * lat; sz = fz + uz * out - ux * lat; h = Math.atan2(I.x - sx, I.z - sz); }
    else { sx = I.x + ux * (I.r * 0.8) + uz * lat * 0.5; sz = I.z + uz * (I.r * 0.8) - ux * lat * 0.5; if (hyp(sx - fx, sz - fz) > 900) { sx = fx - ux * out + uz * lat; sz = fz - uz * out - ux * lat; } h = Math.atan2(sx - I.x, sz - I.z) + (R() - 0.5) * 0.5; }
    const RM = regionMix(), ids = (RM && RM.commute) || HOME_FLIGHT[I.id] || ['laughing'], id = ids[(R() * ids.length) | 0], B = BY[id], n = 5 + ((R() * 5) | 0);
    const G = newGroup('commute', { x: sx, y: 18 + R() * 14, z: sz, h, v: B.F.speed, I, dusk, start: hyp(sx - I.x, sz - I.z) });
    for (let k = 0; k < n; k++) { const rank = (k + 1) >> 1, side = k % 2 ? 1 : -1; addSea(G, id, commuter, sx - Math.sin(h) * rank * 3.4, G.y, sz - Math.cos(h) * rank * 3.4, { rank, side, yaw: h, fold: 0 }); }
    stats.commuteSpawned = (stats.commuteSpawned || 0) + 1;
  }
  /** A storm-blown visitor (birding.js): one or two birds of a species at sea near (x, z), until `life` seconds pass or the player is far. */
  /** A rare visitor (birding.js) round (x, z). o.how: 'soar' (albatross, shearwaters), 'wheel' (skua, macaw over the trees), 'dip', 'plunge',
   *  'surf' (sits on the sea and dives: puffin, guillemot, cormorant), 'patter' (storm petrel), 'hover' (kingfisher); o.y: the orbit height. */
  function spawnVisitor(id, x, z, o = {}) {
    const B = BY[id]; if (!B) return null;
    const how = o.how || (DIP.has(id) ? 'dip' : 'plunge');
    const G = newGroup('visit', { x, z, id, life: o.life ?? 900, far: o.far ?? 2600 });
    const n = o.n ?? 1, oy = o.y ?? (how === 'soar' ? 5 : how === 'wheel' ? 20 : how === 'surf' ? 4 : how === 'hover' ? 8 : 16);
    const orbit = { x, z, r: o.r ?? (how === 'soar' ? 140 : how === 'hover' ? 25 : 45), y: oy, dy: how === 'soar' ? 4 : 3, spread: 3 };
    for (let k = 0; k < n; k++) {
      const th = R() * TAU, orR = orbit.r * (0.7 + R() * 0.5), dir = R() < 0.5 ? -1 : 1;
      if (how === 'patter') { addSea(G, id, patterer, x + (R() - 0.5) * 10, 0.2, z + (R() - 0.5) * 10, { st: 'patter', fold: 0, tm: R() * 3 }); continue; }
      const brain = how === 'soar' || how === 'wheel' ? wheeler : diver;
      const P = how === 'soar' ? { orbit, mode: 'soar', sit: true, call: B.call, callEvery: 60 } : how === 'wheel' ? { orbit, call: B.call, callEvery: 30 }
        : { orbit, every: 6 + R() * 4, shy: 7, style: how === 'hover' ? undefined : how, hover: how === 'hover', call: B.call, callEvery: 40 };
      addSea(G, id, brain, x + Math.sin(th) * orR, orbit.y, z + Math.cos(th) * orR, { P, orR, orY: orbit.y + (R() - 0.5) * 3, ow: dir * B.F.speed / orR * 0.9, oa: th, tm: R() * 5 });
    }
    return G;
  }
  /** Bait balls near (fx, fz) from schools.js and pelagic.js, as { x, z, ok } (reused records). */
  const testBalls = [];
  function readBalls(fx, fz) {
    _balls.length = 0;
    for (const b of testBalls) _balls.push(b);
    if (worldId() === 'home' && E.hour > 6.5 && E.hour < 18.5) for (const b of REEF_EDGE) if (hyp(b.x - fx, b.z - fz) < 1700) _balls.push(b);
    for (const f of BALL_SOURCES) { try { f(fx, fz, _balls); } catch (e) { console.error(e); } }   // Phase 13 task 2.3
    if (schools && schools.baitBalls) { const L = schools.baitBalls(fx, fz, 1700, _sb); for (let i = 0; i < L.length && _balls.length < 8; i++) { const b = L[i]; if ((b.boil ?? (b.formed ? 1 : 0)) > 0.3) _balls.push(b); } }   // schools.js: birds work a ball while it boils (> 0.3)
    if (pelagic && pelagic.baitBalls) { const L = pelagic.baitBalls(_pb); for (let i = 0; i < L.length && _balls.length < 12; i++) { const b = L[i]; if (hyp(b.x - fx, b.z - fz) < 1700) _balls.push(b); } }
    return _balls;
  }
  // The origin moved (origin.js, Phase 11): the sea birds (each group's centre, rest spot, orbits and the lure's last place;
  // each bird, its target, its orbit point and its last place on the ground), the player's place and the test bait balls.
  // Island colonies belong to their islands (the region loader drops them before the open sea shifts); the bait balls, fish
  // and lures the birds follow are other modules' records, which move themselves.
  const offShift = onShift((dx, dz) => {
    const done = new Set();
    const mv = (o, kx = 'x', kz = 'z') => { if (o && !done.has(o) && typeof o[kx] === 'number') { o[kx] -= dx; o[kz] -= dz; } };
    for (const G of groups) {
      mv(G); if (typeof G.nx === 'number') { G.nx -= dx; G.nz -= dz; }
      mv(G.lureP); mv(G.orbit); done.add(G.orbit); mv(G.high); done.add(G.high);
      for (const a of G.members) {
        a.x -= dx; a.z -= dz; a.tx -= dx; a.tz -= dz;
        if (typeof a.thx === 'number') { a.thx -= dx; a.thz -= dz; }
        if (typeof a.rpx === 'number') { a.rpx -= dx; a.rpz -= dz; }
        const O = a.P && a.P.orbit; if (O && !done.has(O)) { mv(O); done.add(O); }
      }
    }
    E.px -= dx; E.pz -= dz; lastP.x -= dx; lastP.z -= dz;
    for (const b of testBalls) mv(b);
  }, 'birds');
  function manageSea(fx, fz, aboard) {
    const day = E.hour > 5.5 && E.hour < 19.6;
    const nearL = islandNear(fx, fz), reg = regionAt(fx, fz), openSea = world.groundAt(fx, fz) < -12 && nearL.dist > 350;
    // the boat's followers
    let fol = null; for (const G of groups) if (G.kind === 'follow') fol = G;
    if (boat && aboard && day && !fol && world.groundAt(boat.position.x, boat.position.z) < -4) spawnFollow(reg, islandNear(boat.position.x, boat.position.z).dist < 1200);
    if (fol && (!aboard || !day)) fol.leaving = true; else if (fol && aboard) { fol.leaving = false; fol.leaveT = 0; }
    // working flocks over bait balls (one per ball, the four nearest)
    const balls = readBalls(fx, fz);
    for (const b of balls) {
      let has = false; for (const G of groups) if (G.kind === 'work' && !G.leaving && hyp(G.orbit.x - b.x, G.orbit.z - b.z) < 60) { has = true; break; }
      if (!has && !b.inshore && countWork(false) >= 4) {   // all four places taken: the furthest flock goes if this ball is much nearer (they are the four nearest, not the first four)
        let w = null, wd = Math.max(700, 2.2 * hyp(b.x - fx, b.z - fz)); for (const G of groups) { const d = hyp(G.x - fx, G.z - fz); if (G.kind === 'work' && !G.inshore && d > wd) { wd = d; w = G; } } if (w) { w.leaving = true; w.lostT = 61; }   // (gone at once: past 700 m a gull is under two pixels)
      }
      if (!has && (b.inshore ? countWork(true) < 2 : countWork(false) < 4)) spawnWork(b);   // inshore fry flocks have their own two places
    }
    // open water: shearwaters skimming, storm petrels pattering, rafts resting
    if (openSea && day) {
      if (count('skim') < 2 && R() < 0.2) spawnSkim(fx, fz, reg);
      // (Wilson's storm petrels patter only as a rare visitor now: birding.js spawns one with spawnVisitor)
      if (count('rest') < 1 && R() < 0.04) { const th = R() * TAU, d = 200 + R() * 300, x = fx + Math.sin(th) * d, z = fz + Math.cos(th) * d; if (world.groundAt(x, z) < -10) spawnRaft(x, z, reg, null); }
    }
    restT -= 0.5;
    if (pelagic && pelagic.groups && restT <= 0) {   // pelagic.js's resting rafts (over places you cannot see from the boat)
      restT = 2;
      for (const q of pelagic.groups()) {
        if (q.kind !== 'resting' || hyp(q.x - fx, q.z - fz) > 900) continue;
        let has = false; for (const G of groups) if (G.kind === 'rest' && G.src && hyp(G.src.x - q.x, G.src.z - q.z) < 40) { has = true; break; }
        if (!has && count('rest') < 3) spawnRaft(q.x, q.z, regionAt(q.x, q.z), { x: q.x, z: q.z });
      }
    }
    // flights home at dusk, out at dawn
    commuteT -= 0.5;
    const dusk = E.hour > 17.2 && E.hour < 19.8, dawn = E.hour > 5.4 && E.hour < 7.2;
    if ((dusk || dawn) && commuteT <= 0 && count('commute') < 3) { spawnCommute(fx, fz, dusk); commuteT = 14 + R() * 16; }
  }
  function tickGroup(G, dt, fx, fz) {
    G.age += dt;
    switch (G.kind) {
      case 'follow':
        if (hyp(boat.position.x - G.x, boat.position.z - G.z) > 150) return false;   // the boat jumped (respawn, fast travel): a fresh group spawns next to it
        G.x = boat.position.x; G.z = boat.position.z; G.h = boat.heading; G.speed = Math.abs(boat.speed);
        G.lure = null;
        G.fish = !G.leaving && pelagic && pelagic.flyingFish ? pelagic.flyingFish(G.fishL) : null;
        if (!G.leaving && getFishing) { const f = getFishing(), L = f && f.lookAt; if (L && G.speed > 1.0) { G.lureP.x = L.x; G.lureP.z = L.z; G.lure = G.lureP; } }
        if (G.leaving) { G.leaveT += dt; return G.leaveT < 25; }
        return true;
      case 'work': {
        let best = null, bd = 60;
        for (const b of _balls) { const d = hyp(b.x - G.orbit.x, b.z - G.orbit.z); if (d < bd) { bd = d; best = b; } }
        if (best && !G.leaving) { G.lostT = 0; G.orbit.x += (best.x - G.orbit.x) * lerpK(1, dt); G.orbit.z += (best.z - G.orbit.z) * lerpK(1, dt); }
        else { G.lostT += dt; if (G.lostT > 5 && !G.leaving) { G.leaving = true; const a = R() * TAU; G.ldx = Math.sin(a); G.ldz = Math.cos(a); } }
        if (G.leaving) { G.orbit.x += G.ldx * 9 * dt; G.orbit.z += G.ldz * 9 * dt; G.orbit.y += 2 * dt; for (const a of G.members) if (a.P) a.P.ball = false; if (G.lostT > 60) return false; }
        G.x = G.orbit.x; G.z = G.orbit.z; G.high.x = G.orbit.x; G.high.z = G.orbit.z;
        return hyp(G.x - fx, G.z - fz) < SEA_DRAW;
      }
      case 'skim': G.x += G.hx * G.v * dt; G.z += G.hz * G.v * dt; return hyp(G.x - fx, G.z - fz) < 1000;
      case 'patter': return hyp(G.x - fx, G.z - fz) < 650;
      case 'rest': if (G.flushT > 0) G.flushT -= dt; return hyp(G.x - fx, G.z - fz) < 1000;
      case 'visit': return G.age < G.life && hyp(G.x - fx, G.z - fz) < G.far;
      case 'commute': {
        G.x += Math.sin(G.h) * G.v * dt; G.z += Math.cos(G.h) * G.v * dt;
        const dI = hyp(G.x - G.I.x, G.z - G.I.z);
        if (G.dusk && dI < G.I.r * 0.6) return false;
        return hyp(G.x - fx, G.z - fz) < 1400 && G.age < 240;
      }
    }
    return true;
  }

  // ---- seen birds: state.g.birds = { id: [first day seen, times seen] }
  const localRecs = {}, seenT = {}, countT = {};
  const recs = () => { if (!state || !state.g) return localRecs; if (!state.g.birds || typeof state.g.birds !== 'object') state.g.birds = {}; return state.g.birds; };
  function markSeen(B) {
    if (E.t - (seenT[B.id] ?? -1e9) < 20) return;
    seenT[B.id] = E.t;
    const r = recs(), rec = r[B.id];
    if (!Array.isArray(rec)) {
      r[B.id] = [state && state.g ? state.g.day | 0 : 1, 1]; countT[B.id] = E.t; stats.lastNew = B.id;
      if (state && state.emit) turns.take(() => state.emit('message', `New bird in your journal: ${B.name}`), 2800, 'birds');
    } else if (E.t - (countT[B.id] ?? -1e9) > 120) { rec[1] = (rec[1] | 0) + 1; countT[B.id] = E.t; }
  }
  if (state && state.on) state.on('load', () => { turns.drop('birds'); for (const k in seenT) delete seenT[k]; for (const k in countT) delete countT[k]; });

  // ---- per frame
  let nNear = 0, nFar = 0, drawFrame = 0;
  function stepAgent(a, dt) {
    const dx = a.x - E.px, dz = a.z - E.pz;
    a.dp = Math.sqrt(dx * dx + dz * dz); a.d3 = Math.sqrt(a.dp * a.dp + (a.y - E.py) * (a.y - E.py));
    if (a.d3 < SIM_R || a.always) { a.brain(a, dt, E); if (a.B.kit === 'wader') wadeRings(a, dt, E); }
    if (a.vis) unsnap(a, dt, drawFrame);   // every frame, drawn or not, so a bird panned into view mid-turn is still smooth
  }
  function drawAgent(a, cp, maxD) {
    if (!a.vis) return;
    const wader = a.B.kit === 'wader', m = wader ? WADER_DRAW : maxD;
    const cx = a.x - cp.x, cy = a.y - cp.y, cz = a.z - cp.z, d2 = cx * cx + cy * cy + cz * cz;
    if (d2 > m * m) return;
    _s.center.set(a.x, a.y + 0.3 * a.s, a.z); _s.radius = a.s * (1 + a.span * 0.7) + 0.3;
    if (!frustum.intersectsSphere(_s)) return;
    const d = Math.sqrt(d2);
    a.dc = d;
    if (wader || d < NEAR_BASE + NEAR_PER_S * a.s) { if (kits[a.B.kit].push(a)) nNear++; } else if (far.push(a)) nFar++;
    if (!E.under && !a.B.hidden && d < SEEN_BASE + SEEN_PER_S * a.s) markSeen(a.B);
  }

  function update(dt, t, focus, mode = 'walk') {
    dt = Math.min(Math.max(dt, 0), 0.1); E.t = t; drawFrame++;
    const fx = focus ? focus.x : 0, fz = focus ? focus.z : 0, fy = focus ? focus.y ?? 0 : 0;
    const spd = lastP.ok && dt > 0 ? hyp(fx - lastP.x, fz - lastP.z) / dt : 0; lastP.x = fx; lastP.z = fz; lastP.ok = true;
    E.px = fx; E.py = fy; E.pz = fz; E.mode = mode; E.boat = mode === 'helm' || mode === 'crew';
    E.wind = ocean?.wind?.speed ?? 6;
    E.fearK = mode === 'dive' ? (fy < -0.8 ? 0.15 : 0.7) : mode === 'swim' ? 0.75 : 1;
    if (!E.boat && mode === 'walk' && spd > 4.2 && spd < 30) E.fearK *= 1.4;
    E.night = SHARED.night ? SHARED.night.value : 0; E.hour = state && state.hour ? state.hour() : 12;
    E.under = camera.position.y < TIDE.y - 0.2;
    seaT -= dt;
    if (seaT <= 0) { seaT = 0.5; manageSea(fx, fz, E.boat); regionColonies(fx, fz); }
    runCrowdJobs();
    for (const Bc of regionCols.values()) if (Bc.crowd) {   // the crowd: drawn within 1.2 km; the birds in the air fly on the clock
      const W = Bc.crowd, near = hyp(fx - W.C.x, fz - W.C.z) < 1200; W.mesh.visible = near; stats.crowd = near ? W.sites.length - W.used.size : 0;
      if (W.airMesh) { W.airMesh.visible = near; W.airMesh.material.uniforms.uT.value = t % 3600; }
    }
    camera.updateMatrixWorld(); _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(_m);
    const cp = camera.position;
    for (const k in kits) kits[k].begin();
    far.begin(); nests.begin(); nNear = 0; nFar = 0;
    let agents = 0;
    for (const Bc of islandCols) {
      if (Bc.away) continue;
      E.rep = Bc.rep;
      for (const F of Bc.air) airFlockTick(F, dt, E);
      for (const F of Bc.ground) groundFlockTick(F, dt, E);
      const A = Bc.agents; agents += A.length;
      for (let i = 0; i < A.length; i++) { stepAgent(A[i], dt); drawAgent(A[i], cp, ISLE_DRAW); }
      for (const N of Bc.nests) {
        if (!N.col) continue;
        const cx = N.x - cp.x, cz = N.z - cp.z; if (cx * cx + cz * cz > NEST_DRAW * NEST_DRAW) continue;
        _s.center.set(N.x, N.y, N.z); _s.radius = 0.4; if (frustum.intersectsSphere(_s)) nests.push(N);
      }
    }
    E.rep = null;
    for (const k in stats.groups) stats.groups[k] = 0;
    for (let i = groups.length - 1; i >= 0; i--) {
      const G = groups[i];
      if (!tickGroup(G, dt, fx, fz)) { groups[i] = groups[groups.length - 1]; groups.pop(); continue; }
      stats.groups[G.kind] = (stats.groups[G.kind] || 0) + 1;
      const A = G.members; agents += A.length;
      for (let k = 0; k < A.length; k++) { stepAgent(A[k], dt); drawAgent(A[k], cp, SEA_DRAW); }
    }
    let tris = 0, draws = 0;
    for (const k in kits) { const K = kits[k]; K.end(); tris += K.n * K.tris; if (K.n) draws++; }
    far.end(); tris += far.n * far.tris; if (far.n) draws++;
    nests.end(); tris += nests.n * nests.tris; if (nests.n) draws++;
    stats.agents = agents; stats.near = nNear; stats.far = nFar; stats.drawn = nNear + nFar; stats.nests = nests.n;
    stats.tris = Math.round(tris); stats.drawCalls = draws; stats.colonies = [...islandCols].map((c) => c.I.id);
    let seen = 0; const r = recs(); for (const B of BIRD_LIST) if (Array.isArray(r[B.id])) seen++; stats.seen = seen;
  }

  function journalPage() {
    const day = (d) => (d ? `day ${d}` : 'a while ago');
    return {
      id: 'birds', label: 'Birds',
      count: () => { const r = recs(); let n = 0; for (const B of BIRD_LIST) if (Array.isArray(r[B.id])) n++; return [n, BIRD_LIST.length]; },
      html: () => {
        if (hooks.page) return hooks.page();   // birding.js: the life list
        const r = recs(); let n = 0; for (const B of BIRD_LIST) if (Array.isArray(r[B.id])) n++;
        const cards = BIRD_LIST.map((B) => {
          const rec = r[B.id], known = Array.isArray(rec);
          return `<div class="twb-card${known ? '' : ' unk'}" data-bird="${B.id}">${silhouette(B, known)}<div><b>${esc(B.name)}</b>${known ? ` <i>${esc(B.latin)}</i>` : ''}`
            + `<div class="twb-q">${known ? `Seen ${rec[1]} ${rec[1] === 1 ? 'time' : 'times'}, first on ${day(rec[0])}` : 'Not seen yet'}</div>`
            + `<div class="twb-w">${esc(B.where)}</div>${known ? B.facts.map((f) => `<p>${esc(f)}</p>`).join('') : ''}</div></div>`;
        }).join('');
        return `<style>.twb-intro{color:#a9cbe0;margin:0 0 .8em}.twb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,19em),1fr));gap:.6em}`
          + `.twb-card{display:flex;gap:.7em;align-items:flex-start;background:rgba(8,30,46,0.6);border-radius:10px;padding:.6em .7em;color:#eaf7ff;font-size:.92em;line-height:1.35}`
          + `.twb-card b{font-weight:600}.twb-card i{color:#a9cbe0}.twb-card p{margin:.35em 0 0}.twb-q{color:#ffd27a;font-size:.88em;margin-top:.15em}.twb-w{color:#a9cbe0;font-size:.88em;margin-top:.2em}`
          + `.twb-card.unk{opacity:.78}.twb-card.unk .twb-q{color:#a9cbe0}</style>`
          + `<p class="twb-intro">${n} of ${BIRD_LIST.length} birds seen. A bird counts as seen when it is close and in view. Birds working the water often mean bait fish below.</p>`
          + `<div class="twb-grid">${cards}</div>`;
      },
    };
  }

  // The nearest bird within r metres of (x, z) and under 40 m up, as { d, x, y, z, id, st, air } (one reused record), or null. It reads
  // only: the ship's pet (pet.js) watches the birds that come near the boat. air: still on the wing (landing counts until its feet are down).
  const _near = { d: 0, x: 0, y: 0, z: 0, id: '', st: '', air: false };
  const AIRBORNE = /^(fly|lineup|dive|hover|takeoff|up|stoop|alight|land|runup)$/;
  function nearest(x, z, r) {
    let best = null, bd = r * r;
    const scan = (A) => { for (let i = 0; i < A.length; i++) { const a = A[i], dx = a.x - x, dz = a.z - z, d2 = dx * dx + dz * dz; if (d2 < bd && a.y < 40) { bd = d2; best = a; } } };
    for (const Bc of islandCols) if (!Bc.away) scan(Bc.agents);
    for (const G of groups) scan(G.members);
    if (!best) return null;
    _near.d = Math.sqrt(bd); _near.x = best.x; _near.y = best.y; _near.z = best.z; _near.id = best.B ? best.B.id : ''; _near.st = best.st || ''; _near.air = AIRBORNE.test(best.st || 'fly');
    return _near;
  }
  /** Every bird now in the world, drawn or not, as the brain's own record (read only): fn(a) for each. a.B is the species,
   *  a.st the state, a.vis false while under water; a.dc is the camera distance when it was last drawn. No allocation. */
  function each(fn) {
    for (const Bc of islandCols) { if (Bc.away) continue; const A = Bc.agents; for (let i = 0; i < A.length; i++) fn(A[i], Bc); }
    for (let g = 0; g < groups.length; g++) { const A = groups[g].members; for (let i = 0; i < A.length; i++) fn(A[i], null); }
  }
  return {
    update, stats, group: root, journalPage, nearest, each, spawnVisitor, offShift,
    /** birding.js: hooks.call(kind, x, y, z) on every call, hooks.page() -> the Birds page html. */
    setHooks(o = {}) { if ('call' in o) hooks.call = o.call; if ('page' in o) hooks.page = o.page; },
    /** Record a species as seen now (birding.js: a long look through the binoculars). */
    see(id) { const B = BY[id]; if (!B || B.hidden) return; if (!Array.isArray(recs()[id])) delete seenT[id]; markSeen(B); },
    visitors: () => groups.filter((G) => G.kind === 'visit'),
    /** Bait ball sources: schools.js (baitBalls(x, z, r, out)) and pelagic.js (baitBalls(out), groups()); pelagic's own gulls are switched off. */
    setSources(o = {}) {
      if (o.schools !== undefined) schools = o.schools;
      if (o.pelagic !== undefined) { pelagic = o.pelagic; if (pelagic && pelagic.setBirds) pelagic.setBirds(false); }
    },
    /** Compile every bird shader now (while a menu is up) so the first flock does not hitch. */
    prewarm(renderer) {
      const ms = [...Object.values(kits).map((k) => k.mesh), far.mesh, nests.mesh], was = ms.map((m) => [m.visible, m.count]);
      for (const m of ms) { m.visible = true; m.count = 1; }
      try { renderer.compile(root, camera); } catch (e) { console.warn(`Birds prewarm failed (${e.message})`); }
      ms.forEach((m, i) => { m.visible = was[i][0]; m.count = was[i][1]; });
    },
    seenRecords: () => recs(),
    dispose() {
      if (islandLife && islandLife.setBirds) islandLife.setBirds(null);
      if (pelagic && pelagic.setBirds) pelagic.setBirds(true);
      dropRegionColonies(); for (const k in kits) kits[k].dispose(); far.dispose(); nests.dispose(); root.removeFromParent(); groups.length = 0; islandCols.clear(); offRegion();
    },
    // tests
    _test: { wadeRings, groups, islandCols, regionCols, crowdJobs, kits, far, E, BY, addBall: (x, z) => { const b = { x, z, formed: true }; testBalls.push(b); return b; }, clearBalls: () => { testBalls.length = 0; }, spawnCommute: (dusk = true) => spawnCommute(E.px, E.pz, dusk), markSeen },
  };
}

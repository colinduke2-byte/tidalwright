// Tidewright tackle (Phase 4, agent R): every bait and lure as data, and the pure maths of how each one fishes.
// Pure module: no three.js, no DOM, safe to import from node (tests, species/validate.mjs, journal.js).
// The looks (3D models, in-water action), the tackle box picker, the chum slick and bait gathering are in tackle-look.js;
// fishing.js uses both.
//
// FAMILIES are the five broad styles that species data names in `catch.lures` (bait, spoon, popper, jig, plug). Every
// item fishes as a mix of families (`fam`), then its own `targets`, `prefers` and `avoid` tags, its depth band, its
// zones, the time of day and the way it is retrieved move the bite odds species by species. Species data may also name
// a tackle id directly in `catch.lures` (e.g. { bait: 0.8, spoon: 1.6 } or ['spoon', 'bait']) to mark a favourite.
//
// Save shape (state.g.tackle): { own: [ids with at least one], cur: id, n: { id: count }, teaser: bool, v: 2,
//   gear: { net, gaff, cast-net, dip-net, hand-net } (Phase 6: landing gear and nets), net: id of the net in hand or null }.
// Saves from Phase 3 ({ own, cur } with ids bait, spoon, popper, jig, plug) load unchanged: those five ids still exist.
// 'bait' (scraps under a float) is free and never runs out.

export const FAMILIES = ['bait', 'spoon', 'popper', 'jig', 'plug'];

// how each item is fished (fishing.js):
//   float    hook and bait under a float; wait, click when the float goes under
//   bottom   bait on a sinker on the bottom; wait, click when the rod tip knocks
//   cast     cast and retrieve: hold to reel steadily, tap to twitch
//   surface  a surface lure: tap to pop or walk it, hold for a steady skim
//   jig      sinks to the bottom: hold to hop it, tap for a short lift, click when it is taken
//   troll    let it out behind a moving boat (it can still be cast)
//   sabiki   a string of tiny flies: catches small bait fish, which go live into the bait well
//   teaser   not on the line: a flasher dragged from the stern while trolling (toggle in the tackle box)
//   chum     not on the line: thrown in, draws fish (and sharks) to the spot for a while
export const MODES = ['float', 'bottom', 'cast', 'surface', 'jig', 'troll', 'sabiki', 'teaser', 'chum'];

// Targeted fish (Phase 9): a fish you set out to catch with the right bait, a chum slick and the right hour, rather than meet by
// chance. Each number multiplies the species' bite weight (biteWeight): baits by item id, chum by the slick's strength (0..1),
// time by part of the day (dayPart). The tiger shark is catch-and-release (fight.js): it is landed alongside on the leader,
// measured, photographed and let go, and the scientist's register pays for the record.
//   tiger shark, fish head on the bottom by a wreck at dusk with chum out: about a quarter of the bites (5% at midday, no chum)
export const TARGETED = {
  tigershark: { baits: { 'fish-head': 1.6, 'chum-strip': 1.4, 'live-squid': 1.2 }, chum: 1.2, time: { dawn: 1.2, day: 0.7, dusk: 1.8, night: 1.5 } },
};
export const GROUPS = [
  ['basic', 'Basic'], ['live', 'Live bait'], ['cut', 'Cut bait'], ['gathered', 'Bait you gather'], ['soft', 'Soft plastics and jigs'],
  ['hard', 'Hard lures'], ['metal', 'Metals'], ['troll', 'Trolling'], ['special', 'Specials'],
];
export const RETRIEVE_TEXT = { still: 'leave it still', steady: 'hold to reel it steadily', twitch: 'tap to twitch it', jig: 'hold to hop it off the bottom', troll: 'troll it behind the boat' };

// retrieve style multipliers on the bite clock: how much fish like each way of working it
const R = (still, steady, twitch, jig = 0.6) => ({ still, steady, twitch, jig });
const T_FLAT = { dawn: 1, day: 1, dusk: 1, night: 1 };

/** Every bait and lure. Prices in coins; `pack` comes per purchase (null: bought once, kept until lost). */
export const TACKLE = [
  // ---- basic
  { id: 'bait', name: 'Bait and float', short: 'Bait', group: 'basic', mode: 'float', fam: { bait: 1 }, run: 'mid', band: [0.3, 3],
    retrieve: R(1, 0, 0), best: 'still', time: T_FLAT, size: [0.5, 1.0], price: 0, pack: null, sold: ['home'],
    desc: 'Galley scraps on a hook under a float. Most fish take it, small ones most of all. It never runs out.',
    how: 'Wait for the float to go under, then click.' },

  // ---- live bait (used up: one per fish, and nibblers can steal it)
  { id: 'live-sardine', name: 'Live sardine', short: 'Sardine', group: 'live', mode: 'float', fam: { bait: 0.45, plug: 0.55 }, run: 'mid', band: [0.5, 6],
    retrieve: R(1, 0, 0), best: 'still', time: { dawn: 1.25, day: 1, dusk: 1.25, night: 0.8 }, size: [0.85, 1.2], uses: true, price: 14, pack: 6, sold: ['home', 'gull'],
    targets: ['tuna', 'amberjack', 'mahi', 'sailfish', 'barracuda', 'tarpon', 'wahoo', 'marlin'], prefers: ['predator', 'pelagic'], avoid: ['small'],
    desc: 'A lively sardine swimming under a float. Every big predator wants it; small fish cannot swallow it.',
    how: 'Wait for the float to go under, then click. Catch your own on a sabiki rig.' },
  { id: 'live-squid', name: 'Live squid', short: 'Squid', group: 'live', mode: 'float', fam: { bait: 0.6, jig: 0.4 }, run: 'mid', band: [2, 25],
    retrieve: R(1, 0, 0), best: 'still', time: { dawn: 1.1, day: 0.85, dusk: 1.2, night: 1.5 }, size: [0.9, 1.25], uses: true, price: 24, pack: 3, sold: ['home', 'gull'],
    targets: ['swordfish', 'tuna', 'amberjack', 'goliath', 'opah', 'snapper', 'marlin'], prefers: ['big', 'deepish'], avoid: ['small'],
    desc: 'A small squid fished deep under a big float. Swordfish and tuna at night, big snappers by day.',
    how: 'Fish it in deep water and wait. Best after dark.' },
  { id: 'live-shrimp', name: 'Live shrimp', short: 'Shrimp', group: 'live', mode: 'float', fam: { bait: 1 }, run: 'mid', band: [0.3, 3],
    retrieve: R(1, 0, 0), best: 'still', time: T_FLAT, size: [0.7, 1.05], uses: true, price: 10, pack: 8, sold: ['home', 'gull'],
    targets: ['bonefish', 'permit', 'snapper', 'sheephead', 'calicobass', 'peacockflounder', 'tarpon'], prefers: ['mid', 'flats'], avoid: ['big'],
    desc: 'A kicking shrimp under a small float. Bonefish, snappers and almost anything on the flats.',
    how: 'Wait for the float to go under, then click.' },
  { id: 'live-crab', name: 'Live crab', short: 'Crab', group: 'live', mode: 'bottom', fam: { bait: 0.8, jig: 0.2 }, run: 'bottom', band: null,
    retrieve: R(1, 0, 0), best: 'still', time: T_FLAT, size: [0.85, 1.2], uses: true, price: 16, pack: 4, sold: ['home', 'gull'],
    targets: ['permit', 'sheephead', 'goliath', 'bonefish', 'snapper', 'moray'], prefers: ['bottom', 'flats'], avoid: ['small', 'pelagic'],
    desc: 'A small crab on a sinker. Permit cannot resist one, and the big bottom fish crunch them.',
    how: 'It sits on the bottom. Click when the rod tip knocks.' },
  { id: 'sand-eel', name: 'Sand eel', short: 'Sand eel', group: 'live', mode: 'float', fam: { bait: 0.6, spoon: 0.4 }, run: 'mid', band: [1, 8],
    retrieve: R(1, 0, 0), best: 'still', time: { dawn: 1.2, day: 1, dusk: 1.2, night: 0.9 }, size: [0.8, 1.15], uses: true, price: 12, pack: 6, sold: ['home', 'gull'],
    targets: ['calicobass', 'barracuda', 'snapper', 'amberjack', 'bonefish'], prefers: ['mid', 'kelpy'], avoid: ['small'],
    desc: 'A thin silver eel drifted in mid water. Bass in the kelp and barracuda love it.',
    how: 'Wait for the float to go under, then click.' },

  // ---- cut bait
  { id: 'chum-strip', name: 'Cut bait strips', short: 'Strips', group: 'cut', mode: 'float', fam: { bait: 1 }, run: 'mid', band: [1, 10],
    retrieve: R(1, 0, 0), best: 'still', time: T_FLAT, size: [0.65, 1.1], uses: true, scent: 0.8, price: 8, pack: 10, sold: ['home', 'gull'],
    prefers: ['predator'],
    desc: 'Oily strips of fish. The scent brings fish in faster, and most of them eat it.',
    how: 'Wait for the float to go under, then click.' },
  { id: 'fish-head', name: 'Fish head', short: 'Fish head', group: 'cut', mode: 'bottom', fam: { bait: 1 }, run: 'bottom', band: null,
    retrieve: R(1, 0, 0), best: 'still', time: { dawn: 1, day: 0.9, dusk: 1.1, night: 1.3 }, size: [0.95, 1.3], uses: true, scent: 0.85, price: 9, pack: 3, sold: ['home', 'gull'], minL: 0.9,
    targets: ['goliath', 'moray', 'snapper', 'amberjack'], prefers: ['big', 'bottom'], avoid: ['small', 'mid'],
    desc: 'A big bait for big fish on the bottom. Small fish pick at it; only the giants swallow it. By a wreck at dusk with chum out, it is the tiger shark bait.',
    how: 'It sits on the bottom. Click when the rod tip knocks.' },

  // ---- natural bait you gather yourself
  { id: 'sandworm', name: 'Sandworm', short: 'Worm', group: 'gathered', mode: 'bottom', fam: { bait: 1 }, run: 'bottom', band: null,
    retrieve: R(1, 0, 0), best: 'still', time: T_FLAT, size: [0.6, 1.0], uses: true, price: 0, pack: null, sold: [], gather: 'dig',
    targets: ['bonefish', 'peacockflounder', 'sheephead', 'calicobass', 'sardine'], prefers: ['small', 'mid', 'flats'], avoid: ['big', 'pelagic'],
    desc: 'A fat worm dug from wet sand. Flatfish, bonefish and the small bottom fish take it.',
    how: 'Dig them on foot, on the wet sand where the waves wash at the water\'s edge (E when the prompt shows). Not on rock or from the boat. It sits on the bottom.' },
  { id: 'hermit-crab', name: 'Hermit crab', short: 'Hermit', group: 'gathered', mode: 'bottom', fam: { bait: 0.85, jig: 0.15 }, run: 'bottom', band: null,
    retrieve: R(1, 0, 0), best: 'still', time: T_FLAT, size: [0.8, 1.15], uses: true, price: 0, pack: null, sold: [], gather: 'dig',
    targets: ['permit', 'bonefish', 'sheephead', 'snapper', 'peacockflounder'], prefers: ['flats', 'bottom'], avoid: ['pelagic', 'small'],
    desc: 'A hermit crab out of its shell. Permit and sheephead go mad for it.',
    how: 'Found now and then while digging at the water\'s edge (E). It sits on the bottom.' },
  { id: 'sabiki', name: 'Sabiki rig', short: 'Sabiki', group: 'gathered', mode: 'sabiki', fam: { bait: 0.7, spoon: 0.3 }, run: 'mid', band: [0.5, 6],
    retrieve: R(0.4, 1, 0.9, 1.1), best: 'jig', time: T_FLAT, size: [0.7, 1.0], price: 25, pack: null, sold: ['home', 'gull'], lose: { snag: 0.05 }, maxL: 0.4,
    prefers: ['small'], avoid: ['mid', 'big'],
    desc: 'Six tiny flies on one line. Catches sardines and other small fish, which go live into your bait well.',
    how: 'Hold to jig it slowly. Small fish you catch become live bait.' },

  // ---- soft plastics
  { id: 'paddle-tail', name: 'Paddle tail', short: 'Paddle tail', group: 'soft', mode: 'cast', fam: { spoon: 0.55, jig: 0.45 }, run: 'mid', band: [0.5, 5],
    retrieve: R(0.3, 1.35, 0.7), best: 'steady', time: T_FLAT, size: [0.7, 1.1], price: 30, pack: 3, sold: ['home', 'gull'], lose: { bite: 0.35, snag: 0.04 }, soft: true,
    targets: ['calicobass', 'snapper', 'barracuda', 'bonefish', 'tarpon'], prefers: ['mid'], avoid: ['big'],
    desc: 'A soft rubber fish whose tail thumps as it swims. Reel it steadily through mid water.',
    how: 'Hold to reel steadily. Toothy fish bite through it.' },
  { id: 'grub', name: 'Curly grub', short: 'Grub', group: 'soft', mode: 'jig', fam: { jig: 0.7, bait: 0.3 }, run: 'bottom', band: null, hop: { h: 1.6, dur: 0.6 },
    retrieve: R(0.5, 0.7, 1.35, 1.2), best: 'twitch', time: T_FLAT, size: [0.65, 1.05], price: 20, pack: 4, sold: ['home', 'gull'], lose: { bite: 0.25, snag: 0.08 }, soft: true,
    targets: ['peacockflounder', 'snapper', 'sheephead', 'calicobass', 'lionfish', 'bonefish'], prefers: ['bottom', 'mid'], avoid: ['big', 'pelagic'],
    desc: 'A small soft grub on a jig head with a curly tail. Twitch it along the bottom for flatfish and snappers.',
    how: 'It sinks. Tap to twitch it along the bottom, or hold to hop it.' },

  { id: 'bucktail', name: 'Bucktail jig', short: 'Bucktail', group: 'soft', mode: 'jig', fam: { jig: 0.8, spoon: 0.2 }, run: 'bottom', band: null, hop: { h: 2.2, dur: 0.7 }, action: 'jig',
    retrieve: R(0.5, 0.8, 1.2, 1.35), best: 'jig', time: T_FLAT, size: [0.75, 1.15], price: 35, pack: null, sold: ['home', 'gull'], lose: { bite: 0.06, snag: 0.07 },
    targets: ['permit', 'bonefish', 'snapper', 'peacockflounder', 'barracuda', 'tarpon', 'calicobass'], prefers: ['flats', 'mid'], avoid: ['pelagic'],
    desc: 'A round lead head with a skirt of deer hair that breathes in the water. Bounce it over sand and reef.',
    how: 'It sinks. Hold to hop it along the bottom, or tap to twitch it.' },

  // ---- hard lures
  { id: 'popper', name: 'Popper', short: 'Popper', group: 'hard', mode: 'surface', fam: { popper: 1 }, run: 'surface', band: [0, 4], action: 'pop',
    retrieve: R(0.15, 0.6, 1.4), best: 'twitch', time: { dawn: 1.5, day: 0.85, dusk: 1.5, night: 0.6 }, size: [0.7, 1.1], price: 70, pack: null, sold: ['home'], lose: { bite: 0.04 },
    desc: 'Pops and splashes on the surface. Tuna, mahi-mahi and tarpon smash it at dawn and dusk; small fish ignore it.',
    how: 'Tap to pop it, pause, pop again. Hold to skim it.' },
  { id: 'stickbait', name: 'Stickbait', short: 'Stickbait', group: 'hard', mode: 'surface', fam: { popper: 0.6, plug: 0.4 }, run: 'surface', band: [0, 3], action: 'walk',
    retrieve: R(0.1, 0.5, 1.5), best: 'twitch', time: { dawn: 1.35, day: 0.95, dusk: 1.35, night: 0.6 }, size: [0.85, 1.2], price: 110, pack: null, sold: ['home'], lose: { bite: 0.04 },
    targets: ['tuna', 'mahi', 'amberjack', 'barracuda', 'tarpon', 'wahoo'], prefers: ['big', 'pelagic'], avoid: ['small', 'mid'],
    desc: 'A long floating lure that zigzags across the surface like a fleeing fish. For the biggest surface feeders.',
    how: 'Tap again and again to walk it side to side.' },
  { id: 'minnow', name: 'Diving minnow', short: 'Minnow', group: 'hard', mode: 'cast', fam: { spoon: 0.5, plug: 0.5 }, run: 'mid', band: [0.8, 2.5], action: 'wobble', dive: 1.6,
    retrieve: R(0.2, 1.15, 1.2), best: 'twitch', time: { dawn: 1.15, day: 1, dusk: 1.15, night: 0.8 }, troll: [1.5, 4], size: [0.7, 1.1], price: 55, pack: null, sold: ['home', 'gull'], lose: { bite: 0.06, snag: 0.03 },
    targets: ['barracuda', 'snapper', 'calicobass', 'tarpon', 'mahi'], prefers: ['mid'],
    desc: 'A slim hard minnow with a small lip that dives a metre or two and wobbles. Twitch it to make it dart.',
    how: 'Hold to reel; tap to make it dart. It also trolls slowly.' },
  { id: 'deep-diver', name: 'Deep diver', short: 'Deep diver', group: 'hard', mode: 'cast', fam: { plug: 0.6, jig: 0.4 }, run: 'mid', band: [3, 8], action: 'wobble', dive: 5,
    retrieve: R(0.2, 1.3, 0.6), best: 'steady', time: T_FLAT, troll: [1.5, 3.5], size: [0.8, 1.15], price: 85, pack: null, sold: ['home'], lose: { bite: 0.04, snag: 0.1 },
    targets: ['amberjack', 'snapper', 'wahoo', 'tuna', 'barracuda'], prefers: ['deepish'], avoid: ['small'],
    desc: 'A big-lipped plug that digs down five metres or more. Reel it steadily, or troll it slowly over reefs and wrecks.',
    how: 'Hold to reel steadily; it dives as you reel. Trolls at 3 to 7 knots.' },
  { id: 'rattler', name: 'Lipless rattler', short: 'Rattler', group: 'hard', mode: 'cast', fam: { spoon: 0.7, plug: 0.3 }, run: 'mid', band: [0.8, 6], action: 'shimmy', dive: 2,
    retrieve: R(0.3, 1.25, 0.9), best: 'steady', time: { dawn: 1.1, day: 0.95, dusk: 1.15, night: 1.3 }, rattle: true, size: [0.7, 1.1], price: 45, pack: null, sold: ['home'], lose: { bite: 0.05, snag: 0.05 },
    targets: ['snapper', 'calicobass', 'barracuda', 'tarpon', 'sheephead'], prefers: ['mid'],
    desc: 'A flat lure full of steel balls that rattle. Fish find it by sound, in rough or murky water and after dark.',
    how: 'Hold to reel steadily. Best in a storm or at night.' },
  { id: 'plug', name: 'Trolling plug', short: 'Plug', group: 'troll', mode: 'troll', fam: { plug: 1 }, run: 'mid', band: [0.5, 6], action: 'wobble', dive: 1.4,
    retrieve: R(0.1, 0.9, 0.6), best: 'troll', time: T_FLAT, troll: [1.5, 4.5], size: [0.72, 1.12], price: 150, pack: null, sold: ['home'], lose: { bite: 0.03 },
    desc: 'Dives and wobbles behind a moving boat. Tuna, marlin, sailfish and mahi-mahi.',
    how: 'Let it out behind a moving boat.' },

  // ---- metals
  { id: 'spoon', name: 'Spoon', short: 'Spoon', group: 'metal', mode: 'cast', fam: { spoon: 1 }, run: 'mid', band: [0.8, 8], action: 'flutter', dive: 1.8,
    retrieve: R(0.25, 1.2, 0.8), best: 'steady', time: { dawn: 0.95, day: 1.15, dusk: 0.95, night: 0.6 }, size: [0.65, 1.05], price: 45, pack: null, sold: ['home', 'gull'], lose: { bite: 0.03, snag: 0.04 },
    desc: 'A flashing metal spoon for mid water. Snappers, bass and jacks chase it, best in bright sun.',
    how: 'Hold to retrieve. Fish strike a moving spoon.' },
  { id: 'jig', name: 'Metal jig', short: 'Jig', group: 'metal', mode: 'jig', fam: { jig: 1 }, run: 'bottom', band: null, hop: { h: 3.5, dur: 0.9 }, action: 'jig',
    retrieve: R(0.6, 0.8, 0.9, 1.5), best: 'jig', time: T_FLAT, size: [0.8, 1.2], price: 90, pack: null, sold: ['home'], lose: { snag: 0.06 },
    desc: 'A heavy chrome jig that fishes the bottom. Big snappers, groupers and amberjacks in deep water.',
    how: 'It sinks to the bottom. Hold to hop it, click when it is taken.' },
  { id: 'slow-pitch', name: 'Slow-pitch jig', short: 'Slow pitch', group: 'metal', mode: 'jig', fam: { jig: 1 }, run: 'bottom', band: null, hop: { h: 1.8, dur: 1.3, flutter: true }, action: 'flutter',
    retrieve: R(0.7, 0.6, 1.1, 1.4), best: 'jig', time: { dawn: 1.1, day: 1, dusk: 1.1, night: 1.1 }, size: [0.85, 1.25], price: 120, pack: null, sold: ['home', 'cays'], lose: { snag: 0.07 },
    targets: ['goliath', 'amberjack', 'snapper', 'opah', 'swordfish'], prefers: ['bottom', 'deepish', 'big'], avoid: ['small'],
    desc: 'A leaf-shaped jig that flutters down slowly on every fall. Deep wrecks and drop-offs; the big fish eat it on the drop.',
    how: 'It sinks. Hold for a long slow lift and let it flutter back down.' },
  { id: 'casting-metal', name: 'Casting metal', short: 'Metal', group: 'metal', mode: 'cast', fam: { spoon: 0.7, popper: 0.3 }, run: 'mid', band: [0, 4], action: 'dart', dive: 1, castK: 1.2, speedK: 1.6,
    retrieve: R(0.2, 1.3, 0.9), best: 'steady', time: { dawn: 1.2, day: 1.05, dusk: 1.2, night: 0.6 }, size: [0.7, 1.1], price: 60, pack: null, sold: ['home', 'gull'], lose: { bite: 0.08 },
    targets: ['tuna', 'mahi', 'wahoo', 'barracuda', 'sardine'], prefers: ['pelagic'],
    desc: 'A slim heavy bar that casts a long way. Reel it fast through a feeding school of tuna.',
    how: 'Casts farther. Hold to reel it fast.' },

  // ---- trolling
  { id: 'skirt', name: 'Skirted trolling lure', short: 'Skirt', group: 'troll', mode: 'troll', fam: { plug: 1 }, run: 'surface', band: [0, 2], action: 'pulse',
    retrieve: R(0.05, 0.4, 0.3), best: 'troll', time: { dawn: 1.15, day: 1.1, dusk: 1.15, night: 0.6 }, troll: [3, 5.5], trollK: 1.1, size: [0.9, 1.25], price: 260, pack: null, sold: ['home', 'cays'], lose: { bite: 0.02 }, minL: 1.6,
    targets: ['marlin', 'sailfish', 'tuna', 'swordfish'], prefers: ['big', 'pelagic'], avoid: ['small', 'mid'],
    desc: 'A heavy head with a long rubber skirt that smokes and bubbles on the surface. The marlin lure; troll it fast.',
    how: 'Troll it at 6 to 11 knots.' },
  { id: 'feather', name: 'Trolling feather', short: 'Feather', group: 'troll', mode: 'troll', fam: { plug: 0.7, spoon: 0.3 }, run: 'surface', band: [0, 2], action: 'pulse',
    retrieve: R(0.1, 0.7, 0.4), best: 'troll', time: { dawn: 1.25, day: 1, dusk: 1.25, night: 0.6 }, troll: [1.5, 3.5], size: [0.7, 1.05], price: 40, pack: null, sold: ['home', 'gull'], lose: { bite: 0.06 }, maxL: 1.7,
    targets: ['tuna', 'mahi', 'wahoo', 'flyingfish'], prefers: ['pelagic'], avoid: ['bottom'],
    desc: 'A chrome head with a tuft of feathers. Cheap and deadly on small tuna and mahi-mahi.',
    how: 'Troll it at 3 to 7 knots.' },
  { id: 'teaser', name: 'Flasher teaser', short: 'Teaser', group: 'troll', mode: 'teaser', fam: {}, run: 'surface', band: [0, 1],
    retrieve: R(0, 0, 0), best: 'troll', time: T_FLAT, price: 180, pack: null, sold: ['home'],
    desc: 'A chain of mirror flashers dragged from the stern with no hook. It raises fish from far off to your trolled lure.',
    how: 'Turn it on in the tackle box (hold T). Trolling bites come faster while it is out.' },
  { id: 'octopus-skirt', name: 'Octopus skirt', short: 'Octopus', group: 'troll', mode: 'jig', fam: { plug: 0.5, jig: 0.5 }, run: 'bottom', band: null, hop: { h: 2.6, dur: 1.0 }, action: 'pulse',
    retrieve: R(0.6, 0.9, 1.0, 1.3), best: 'jig', time: { dawn: 1.1, day: 1, dusk: 1.1, night: 1.25 }, troll: [1.5, 4.5], size: [0.8, 1.15], price: 35, pack: null, sold: ['home'], lose: { bite: 0.1, snag: 0.05 },
    targets: ['tuna', 'swordfish', 'mahi', 'amberjack', 'opah', 'snapper'], prefers: ['pelagic', 'deepish'], avoid: ['small'],
    desc: 'A hollow rubber squid with waving tentacles. Jig it deep or troll it; tuna and swordfish take it for a squid.',
    how: 'Hold to hop it, or let it out behind a moving boat.' },

  // ---- specials
  { id: 'glow', name: 'Glow squid jig', short: 'Glow jig', group: 'special', mode: 'jig', fam: { jig: 0.8, bait: 0.2 }, run: 'bottom', band: null, hop: { h: 2.4, dur: 1.0 }, action: 'jig', glow: true,
    retrieve: R(0.7, 0.7, 1.0, 1.3), best: 'jig', time: { dawn: 0.8, day: 0.45, dusk: 1.2, night: 2.2 }, size: [0.85, 1.25], price: 70, pack: null, sold: ['home', 'cays'], lose: { snag: 0.05 },
    targets: ['swordfish', 'opah', 'tuna', 'snapper', 'moray'], prefers: ['night', 'deepish'], avoid: ['small'],
    desc: 'A squid jig that glows green in the dark. Weak by day; at night it brings up swordfish from the deep.',
    how: 'Fish it after dark. Hold to hop it.' },

  // ---- chum (not on the line)
  { id: 'chum', name: 'Chum bucket', short: 'Chum', group: 'special', mode: 'chum', fam: {}, run: 'surface', band: [0, 1],
    retrieve: R(0, 0, 0), best: 'still', time: T_FLAT, uses: true, price: 20, pack: 1, sold: ['home', 'gull'],
    desc: 'A bucket of minced fish. Thrown in, it draws fish to the spot for about two minutes, and sometimes sharks.',
    how: 'Choose it in the tackle box (hold T) to throw it where your line is.' },
];
export const TACKLE_BY = Object.fromEntries(TACKLE.map((x) => [x.id, x]));
/** Items that go on the line (not the teaser or the chum). */
export const LINE_ITEMS = TACKLE.filter((x) => x.mode !== 'teaser' && x.mode !== 'chum');
/** Every id species data may name in catch.lures: the five families and every item on the line. */
export const LURE_IDS = [...new Set([...FAMILIES, ...LINE_ITEMS.map((x) => x.id)])];
// ids from older saves or test pages that were renamed (none of the Phase 3 ids changed)
export const LEGACY_IDS = { float: 'bait', 'trolling-plug': 'plug', trollplug: 'plug', sardine: 'live-sardine', squid: 'live-squid', shrimp: 'live-shrimp', worm: 'sandworm' };
export const isConsumable = (it) => !!it && it.uses === true;
export const isLineItem = (it) => !!it && it.mode !== 'teaser' && it.mode !== 'chum';

// ------------------------------------------------------------------ nets and landing gear (Phase 6)
// Not on the line: a net is held instead of the rod (state.g.tackle.net is the one in hand, or null), and landing gear is used
// when a fish comes to hand. Owned gear is state.g.tackle.gear = { net: 1 | 2, gaff: bool, 'cast-net': bool, 'dip-net': bool,
// 'hand-net': bool }. Every price and size is here for the economy agent. What each net catches is in fight.js (netCatchable).
/** Nets you fish with. mode: castnet | dipnet | handnet. */
export const NETS = [
  { id: 'cast-net', name: 'Cast net', short: 'Cast net', group: 'nets', mode: 'castnet', best: 'net', price: 90, sold: ['home'],
    range: [4, 11], open: 2.3, sink: 1.3, haul: 1.6, max: 9,   // throw distance (m), open radius (m), seconds to sink and to haul, most fish in one throw
    desc: 'A round weighted net thrown from the shoulder. It opens flat, sinks over a school and draws shut: mullet, sardines and other bait fish.',
    how: 'Hold to wind up and let go to throw. A throw let go near full power opens the net wide. Stand close to a school in the shallows. Look for nervous water and throw over it.' },
  { id: 'dip-net', name: 'Dip net and lamp', short: 'Dip net', group: 'nets', mode: 'dipnet', best: 'net', price: 140, sold: ['home'],
    reach: 2.6, gather: [7, 16], pass: [1.1, 2.2], night: [19.5, 5],   // reach of the net (m), seconds before the first animal comes to the light, seconds each one stays in reach, hours it works
    desc: 'A long-handled net and an oil lamp to hang over the side after dark. Flying fish and squid gather in the pool of light.',
    how: 'Use it at night from the boat or a dock. Wait for an animal to swim into the light, then click to dip it out.' },
  { id: 'hand-net', name: 'Aquarium hand net', short: 'Hand net', group: 'nets', mode: 'handnet', best: 'net', price: 60, sold: ['home'],
    reach: 4.2, water: 3.2, settle: 1.6,   // reach (m), deepest water it works in (m), seconds the fish struggles in the mesh
    desc: 'A soft, fine net on a short handle for taking small reef fish alive and unharmed. They are measured, photographed and let go, or kept for an aquarium.',
    how: 'Wade or stand over shallow reef, aim at a small fish and click to sweep the net under it. Come up slowly and sweep in behind it.' },
];
export const NET_BY = Object.fromEntries(NETS.map((x) => [x.id, x]));
/** Landing gear. The hand net and the gaff come with the rod; the boat net is bought once. Sizes are fight.js TUNE.netKg and netLen. */
export const GEAR = [
  { id: 'net-hand', name: 'Landing net', price: 0, own: true, desc: 'A small hooped net. Takes fish to 4 kg and 60 cm; bigger ones must be played right out and swung in on the line.' },
  { id: 'net-boat', name: 'Boat net', price: 120, sold: ['home'], desc: 'A wide net on a long pole. Takes fish to 15 kg and 1.3 m as soon as they tire.' },
  { id: 'gaff', name: 'Gaff', price: 0, own: true, desc: 'A hook on a pole for heaving big keepers aboard. Fish that must be released are freed on the leader instead.' },
];
export const isNet = (it) => !!it && (it.mode === 'castnet' || it.mode === 'dipnet' || it.mode === 'handnet');
/** The gear record of a tackle store, with defaults so old saves load. */
export function gearOf(t) {
  if (!t.gear || typeof t.gear !== 'object') t.gear = {};
  if (t.gear.net !== 2) t.gear.net = 1;
  if (t.gear.gaff !== false) t.gear.gaff = true;
  return t.gear;
}

// ------------------------------------------------------------------ family likes (Phase 3 table; species data now carries these)
const AFF = {
  sardine: { bait: 1, spoon: 0.12, popper: 0, jig: 0.04, plug: 0 }, clownfish: { bait: 0.8, spoon: 0.04, popper: 0, jig: 0, plug: 0 },
  garibaldi: { bait: 0.6, spoon: 0.05, popper: 0, jig: 0.1, plug: 0 }, flyingfish: { bait: 0.6, spoon: 0.1, popper: 0, jig: 0, plug: 0 },
  snapper: { bait: 1, spoon: 0.9, popper: 0.2, jig: 1.3, plug: 0.25 }, calicobass: { bait: 0.9, spoon: 0.9, popper: 0.3, jig: 1.0, plug: 0.2 },
  sheephead: { bait: 1, spoon: 0.3, popper: 0, jig: 0.9, plug: 0 }, bonefish: { bait: 1, spoon: 0.3, popper: 0, jig: 0.7, plug: 0 },
  permit: { bait: 0.8, spoon: 0.2, popper: 0.1, jig: 0.9, plug: 0 }, moray: { bait: 0.7, spoon: 0.05, popper: 0, jig: 0.5, plug: 0 },
  goliath: { bait: 0.8, spoon: 0.1, popper: 0, jig: 1.2, plug: 0 }, amberjack: { bait: 0.6, spoon: 0.9, popper: 0.7, jig: 1.4, plug: 0.6 },
  tuna: { bait: 0.3, spoon: 0.7, popper: 1.0, jig: 0.45, plug: 1.3 }, mahi: { bait: 0.4, spoon: 0.8, popper: 1.4, jig: 0.2, plug: 1.2 },
  tarpon: { bait: 0.7, spoon: 0.8, popper: 1.2, jig: 0.3, plug: 0.6 }, sailfish: { bait: 0.12, spoon: 0.3, popper: 0.6, jig: 0.05, plug: 1.4 },
  marlin: { bait: 0.08, spoon: 0.15, popper: 0.35, jig: 0.05, plug: 1.5 }, swordfish: { bait: 0.15, spoon: 0.1, popper: 0.05, jig: 0.6, plug: 0.5 },
};
const JUMPERS = new Set(['marlin', 'sailfish', 'mahi', 'tarpon', 'swordfish']);
const TOOTHY = new Set(['barracuda', 'wahoo', 'moray', 'kingmackerel', 'mackerel', 'bluefish', 'lionfish', 'shark']);
const isJumper = (sp) => sp.jumps ?? JUMPERS.has(sp.id);
function traitAff(sp, fam) {
  const L = sp.length, vmax = sp.speed?.[1] ?? 1.5, deepest = -(sp.depth?.[1] ?? -10), shallow = -(sp.depth?.[0] ?? -1);
  const small = L < 0.3, big = L > 1.1, fast = vmax >= 3.5, bottom = deepest >= 25;
  const surf = isJumper(sp) || (fast && shallow < 5);
  switch (fam) {
    case 'bait': return small ? 1 : big ? 0.35 : 0.85;
    case 'spoon': return small ? 0.12 : fast ? 0.8 : 0.7;
    case 'popper': return small ? 0 : surf ? 1.2 : fast ? 0.6 : 0.15;
    case 'jig': return small ? 0.05 : bottom ? 1.3 : 0.4;
    case 'plug': return small ? 0 : fast || big ? 1.2 : 0.25;
    default: return 0.5;
  }
}
/** How much a species likes one family (0 never .. 2 loves it): species data, then the Phase 3 table, then its traits.
 *  A tackle id the species names directly also lifts its family a little. */
export function familyAffinity(sp, fam) {
  const a = sp.lures ?? AFF[sp.id];
  let v = a && a[fam] != null ? a[fam] : traitAff(sp, fam);
  if (a) for (const k in a) { const it = TACKLE_BY[k]; if (it && it.fam[fam]) v = Math.max(v, a[k] * 0.7 * it.fam[fam]); }
  return v;
}

// ------------------------------------------------------------------ species tags the items prefer or avoid
/** The tags of a species (cached on the species object). */
export function tagsOf(sp) {
  if (sp._tk && sp._tk.n === sp.length) return sp._tk.t;
  const L = sp.length ?? 0.5, vmax = sp.speed?.[1] ?? 1.5, deepest = sp.depthM ? sp.depthM[1] : -(sp.depth?.[1] ?? -10);
  const zones = sp.zones ?? [];
  const t = new Set();
  t.add(L < 0.3 ? 'small' : L > 1.1 ? 'big' : 'mid');
  if (L >= 0.3) t.add('predator');
  if ((vmax >= 3.5 || isJumper(sp)) && (zones.includes('open') || zones.includes('deep') || !zones.length) && L >= 0.6) t.add('pelagic');
  if (deepest >= 20 || sp.behaviour === 'reef' || sp.beh?.kind === 'reef') t.add('bottom');
  if (deepest >= 18) t.add('deepish');
  if (zones.includes('flats')) t.add('flats');
  if (zones.includes('kelp')) t.add('kelpy');
  if (sp.time === 'night') t.add('night');
  if (sp.time === 'dusk') t.add('dusk');
  if (sp.toothy || TOOTHY.has(sp.id)) t.add('toothy');
  sp._tk = { n: sp.length, t };
  return t;
}

/** Item-specific liking: named targets, tags it prefers or avoids. 0.05 .. ~3. */
export function itemMatch(sp, it) {
  let m = 1;
  const tags = tagsOf(sp);
  if (it.targets && it.targets.includes(sp.id)) m *= 1.7;
  if (it.prefers) for (const p of it.prefers) if (tags.has(p)) m *= 1.28;
  if (it.avoid) for (const p of it.avoid) if (tags.has(p)) m *= 0.22;
  const L = sp.length ?? 0.5;
  if (it.minL && L < it.minL) m *= 0.3;                     // too small to take it
  if (it.maxL && L > it.maxL) m *= 0.3;                     // too big to bother with it
  return m;
}

/** How much a species likes this bait or lure (0 .. ~3). Species data naming the item directly wins. */
export function tackleAffinity(sp, id) {
  const it = TACKLE_BY[id] ?? TACKLE_BY[LEGACY_IDS[id]];
  if (!it) return FAMILIES.includes(id) ? familyAffinity(sp, id) : 0;
  const a = sp.lures;
  if (a && a[it.id] != null && !FAMILIES.includes(it.id)) return a[it.id] * itemMatch(sp, it) / (it.targets?.includes(sp.id) ? 1.7 : 1);
  let f = 0;
  for (const k in it.fam) f += it.fam[k] * familyAffinity(sp, k);
  return f * (FAMILIES.includes(it.id) ? 1 : itemMatch(sp, it));
}

/** The depth band (m below the surface) the item fishes in this much water. Bottom items fish the last metres above the
 *  seabed, down to 45 m. */
export function depthBand(it, water) {
  if (!it || !it.band) { const hi = Math.min(water, 45); return [Math.max(0, hi - (it?.mode === 'bottom' ? 6 : 25)), hi]; }
  return [it.band[0], Math.max(it.band[0], Math.min(it.band[1], water))];
}
/** 0..1: how well the item's depth band overlaps the species' depth range. */
export function depthFit(sp, it, water) {
  const a = -(sp.depth?.[0] ?? -1), b = -(sp.depth?.[1] ?? -30);
  if (water < a * 0.5 + 0.5) return 0.1;                       // too shallow for it
  const [lo, hi] = depthBand(it, water);
  const gap = lo > b ? lo - b : hi < a ? a - hi : 0;
  return Math.exp(-gap / 7);
}

/** Part of the day for an in-game hour: dawn 5-8, day 8-17, dusk 17-20, night. */
export function dayPart(hour) { const h = ((hour % 24) + 24) % 24; return h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 17 ? 'day' : h >= 17 && h < 20.5 ? 'dusk' : 'night'; }
/** Time-of-day multiplier for the item (glow at night, poppers at dawn and dusk). */
export function timeFactor(it, hour) { if (hour == null || !it?.time) return 1; return it.time[dayPart(hour)] ?? 1; }
/** Zone multiplier: items made for one zone (the fly) are weak elsewhere. */
export function zoneFactor(it, kind) { if (!it?.zonesOnly) return 1; return it.zonesOnly.includes(kind) ? 1.35 : 0.3; }
/** Weather: rattlers call fish in a storm or fog. storm 0..1. */
export function weatherFactor(it, storm = 0) { return it?.rattle ? 1 + 0.4 * Math.min(1, storm) : 1; }

/** Knots from m/s. */
export const knots = (v) => Math.abs(v) * 1.944;
/** Trolling speed factor for an item (0 .. 1). Each trolling item has its own speed window (m/s); outside it fades. */
export function trollSpeedFactor(it, v) {
  v = Math.abs(v);
  const w = it?.troll ?? [1.5, 4.5];
  const lo = w[0] - 0.7, hi = w[1];
  if (v < 0.8 || v < lo) return 0;
  if (v < w[0]) return (v - lo) / 0.7;
  if (v <= hi) return 1;
  if (v < hi + 2.5) return 1 - 0.8 * (v - hi) / 2.5;
  return 0.2;
}
/** How well an item trolls at all (multiplies the bite rate while trolling). */
export function trollK(it) {
  if (!it) return 0.25;
  if (it.mode === 'troll') return it.trollK ?? 1;
  if (it.troll) return 0.75;                 // a cast lure that also trolls (minnow, deep diver, octopus skirt)
  return { surface: 0.45, cast: 0.55, jig: 0.1, float: 0.25, bottom: 0.05, sabiki: 0.1 }[it.mode] ?? 0.25;
}
/** Retrieve style multiplier on the bite clock. style: still | steady | twitch | jig | troll. */
export function retrieveK(it, style) { if (!it) return 1; if (style === 'troll') return 1; return it.retrieve?.[style] ?? 0.5; }

/** Bite weight multiplier for one species on one item in one place (everything but abundance and zone).
 *  ctx: { kind, water, hour, trolling, storm, chum (0..1) } */
export function biteWeight(sp, id, ctx) {
  const it = TACKLE_BY[id]; if (!it) return 0;
  let w = tackleAffinity(sp, id) * depthFit(sp, ctx.trolling && it.mode !== 'troll' && !it.troll ? TACKLE_BY.plug : it, ctx.water);
  w *= zoneFactor(it, ctx.kind) * timeFactor(it, ctx.hour) * weatherFactor(it, ctx.storm);
  if (ctx.chum) w *= 1 + 0.6 * ctx.chum * (tagsOf(sp).has('predator') ? 1 : 0.5);
  return w * targetFactor(sp, id, ctx);
}
/** The extra pull of the right bait, slick and hour on a targeted fish (TARGETED); 1 for every other species. */
export function targetFactor(sp, id, ctx = {}) {
  const T = TARGETED[sp?.id]; if (!T) return 1;
  let k = T.baits[id] ?? 1;
  if (ctx.chum > 0) k *= 1 + T.chum * Math.min(1, ctx.chum);
  if (ctx.hour != null) k *= T.time[dayPart(ctx.hour)] ?? 1;
  return k;
}

/** Bite speed multiplier on the mean wait from the item and helpers (scented baits, chum, the teaser). Below 1 is faster. */
export function waitFactor(it, { chum = 0, teaser = false, trolling = false } = {}) {
  let k = it?.scent ?? 1;
  if (chum) k *= 1 - 0.45 * chum;
  if (teaser && trolling) k *= 0.62;
  return k;
}

/** Size window (fraction of the species' typical length) a fish caught on this item comes in. */
export function sizeRange(it) { return it?.size ?? [0.7, 1.1]; }

/** Chance per hooked fish that it bites through or busts off the item. */
export function biteOffChance(it, sp, kg) {
  if (!it || !it.lose || isConsumable(it)) return 0;
  const tags = tagsOf(sp);
  let p = (it.lose.bite ?? 0) * (tags.has('toothy') ? 1 : it.soft ? 0.25 : 0.1);
  if (it.soft && kg > 25) p += 0.15;
  return Math.min(0.6, p);
}
/** Chance per hop on the bottom that a bottom lure snags, by zone. */
export function snagChance(it, kind) {
  if (!it?.lose?.snag) return 0;
  return it.lose.snag * ({ wreck: 1, reef: 0.7, kelp: 0.6, deep: 0.25, open: 0.25, flats: 0.15 }[kind] ?? 0.3);
}
/** Chance that a missed or early strike strips the bait off the hook. */
export const BAIT_STEAL = 0.45;

// ------------------------------------------------------------------ the tackle store (state.g.tackle)
/** Bring a tackle record of any age to the current shape (in place). Phase 3: { own, cur } with lures kept forever. */
export function normalizeTackle(t) {
  if (!t || typeof t !== 'object') t = {};
  if (!Array.isArray(t.own)) t.own = ['bait'];
  if (!t.n || typeof t.n !== 'object') t.n = {};
  // The old "Flats fly" lure is retired: fly fishing is its own kit now (fly.js, state.g.fly). Any the player held go to t.flyCarry,
  // and fly.js puts them in the fly box as thread shrimp flies (the same tiny shrimp fly of hair and bead eyes) the next time it reads its record.
  { const old = t.n.fly > 0 ? Math.floor(t.n.fly) : t.own.includes('fly') ? 2 : 0; if (old > 0) t.flyCarry = (t.flyCarry | 0) + old; delete t.n.fly; t.own = t.own.filter((id) => id !== 'fly'); }
  const own = [];
  for (let id of t.own) {
    if (typeof id !== 'string') continue;
    if (!TACKLE_BY[id] && LEGACY_IDS[id]) id = LEGACY_IDS[id];
    if (!TACKLE_BY[id]) continue;
    if (!(t.n[id] > 0)) t.n[id] = TACKLE_BY[id].pack ?? 1;   // a Phase 3 lure: one of it (baits: a pack)
    if (!own.includes(id)) own.push(id);
  }
  for (const id in t.n) {
    const nid = TACKLE_BY[id] ? id : LEGACY_IDS[id];
    if (!nid || !TACKLE_BY[nid]) { delete t.n[id]; continue; }
    if (nid !== id) { t.n[nid] = (t.n[nid] ?? 0) + t.n[id]; delete t.n[id]; }
    if (t.n[nid] > 0 && !own.includes(nid)) own.push(nid);
  }
  delete t.n.bait;
  for (const id in t.n) if (!(t.n[id] > 0)) delete t.n[id];
  if (!own.includes('bait')) own.unshift('bait');
  t.own = own.filter((id) => id === 'bait' || t.n[id] > 0);
  if (typeof t.cur === 'string' && !TACKLE_BY[t.cur] && LEGACY_IDS[t.cur]) t.cur = LEGACY_IDS[t.cur];
  if (!TACKLE_BY[t.cur] || !t.own.includes(t.cur) || !isLineItem(TACKLE_BY[t.cur])) t.cur = 'bait';
  t.teaser = !!t.teaser && t.own.includes('teaser');
  const gear = gearOf(t);
  if (!NET_BY[t.net] || !gear[t.net]) t.net = null;
  t.v = 2;
  return t;
}
/** Is the record already in the current shape? (cheap check, run every frame) */
export function tackleOk(t) { return !!t && t.v === 2 && Array.isArray(t.own) && !!t.n && typeof t.n === 'object'; }
export function countOf(t, id) { return id === 'bait' ? Infinity : (t.n[id] ?? 0); }
/** Add n of an item (bought, gathered or caught). Returns the new count. */
export function addItem(t, id, n = 1) {
  if (!TACKLE_BY[id] || id === 'bait') return Infinity;
  t.n[id] = (t.n[id] ?? 0) + n;
  if (t.n[id] > 0 && !t.own.includes(id)) t.own.push(id);
  return t.n[id];
}
/** Use up or lose one. Returns what is left; at 0 the item leaves the box (and the line falls back to bait). */
export function useItem(t, id) {
  if (id === 'bait' || !TACKLE_BY[id]) return Infinity;
  t.n[id] = Math.max(0, (t.n[id] ?? 0) - 1);
  if (!t.n[id]) { delete t.n[id]; t.own = t.own.filter((x) => x !== id); if (t.cur === id) t.cur = 'bait'; if (id === 'teaser') t.teaser = false; }
  return t.n[id] ?? 0;
}

/** The likeliest items for a species, best first (for the encyclopedia: "Caught on ..."). */
export function bestTackleFor(sp, n = 3) {
  return LINE_ITEMS.filter((it) => it.id !== 'sabiki' || tagsOf(sp).has('small'))
    .map((it) => ({ it, a: tackleAffinity(sp, it.id) * zoneFactor(it, (sp.zones ?? [])[0]) }))
    .filter((x) => x.a > 0.15).sort((a, b) => b.a - a.a).slice(0, n).map((x) => x.it);
}

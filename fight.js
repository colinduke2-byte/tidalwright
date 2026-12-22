// Tidewright fight model (Phase 6, agent fish): what a hooked fish does and what the line, drag, rod and hook make of it.
// Pure module: no three.js, no DOM, safe to import from node. fishing.js drives it once per frame; nets.js reads the rules.
//
//   BEHAVIOUR[id]            one row per species, written from docs/drafts/fishing-behaviour-1..3.md: catch rule, methods,
//                            how it takes a bait, its fight as numbers, how it is landed, its landing hazard, its fight line
//   behaviourOf(sp)          the row for a species (its own, or its family's when the drafts have none)
//   ruleOf(sp)               'keep' | 'release' (measured, photographed, let go) | 'aquarium' (live for the aquarium, else let go)
//   canBag(sp)               false for release and aquarium species: they never enter the bag or the hold
//   rodCatchable(sp)         can it be hooked on a rod at all
//   profileOf(sp)            the fight numbers the model uses
//   newFight(f, wt, x, z, ox, oz, rnd, profile?, opts?), stepFight(f, held, dt, env) -> '' or an event   (events: run sound cover jump shake tell rest sulk lifted ... and the ends land snap thrown pulled cut)
//   biteProfile(sp), hookQuality(profile, t)     how the bite reads and how well a strike at time t sets the hook
//   landingFor(sp, wt, len, gear, ctx)           net, gaff, leader or beach, and how tired the fish must be
//   hazardOf(sp), castSolve(...)                 landing hazards; the cast's wind drift and scatter
//
// The fight in words. The fish alternates rest -> tell (a short warning) -> a burst. A burst is a run (it takes line), a
// sounding dive (the line ends up pointing straight down), or a dive for cover (reef, wreck or kelp). Between bursts it
// shakes its head, and some species circle under the boat late on or surge once more when they see it. Jumpers leave
// the water at the start of a run. The angler holds to reel and lets go to give line. Tension is a fraction of the
// line's breaking strain: the reel's drag slips at env.drag, the rod cushions a sudden surge until it is fully loaded,
// and above FIGHT.snapT the line parts. A frayed line (cover, a twisting eel) parts sooner. The hook has its own hold:
// a poor strike, slack line in a head shake, a hard pull on a soft mouth or holding through a jump work it loose.
// A fish that reaches cover sits there: steady pressure may drag it out, slack line lets it swim out by itself, and a
// tight line sawing on rock frays until it is cut.
//
// stepFight runs in fixed steps of TUNE.step seconds whatever the frame time, so a fight plays the same at any frame rate.

/** Every number of the fight, bite, landing and cast in one place (the economy agent tunes prices in tackle.js GEAR). */
export const TUNE = {
  step: 1 / 120,            // fixed simulation step (s)
  // fish
  tireBase: 3, tireK: 90, tirePow: 1.8,      // seconds of steady pressure to tire a fish: tireBase + tireK * k^tirePow, times the species' length of fight
  runSpeed: [2.2, 4.5],     // m/s of a run: [0] + [1] * k
  firstRun: 1.35,           // the first run is this much longer
  jumpChance: [0.45, 0.4],  // chance of a leap at the start of a run: species jump * ([0] + [1] * stamina)
  rejump: 1.4,              // seconds between leaps inside one run for the repeat jumpers (species jump >= 0.7)
  shakeGap: [1.1, 2.4],     // seconds between head shakes at shake = 1 (rarer below)
  soundDepth: [6, 60],      // how deep a sounding fish goes: [0] + [1] * k metres, never below the seabed
  circlePeriod: 3.6,        // seconds per circle under the boat
  surgeAt: 2.5,             // a boat-shy fish surges once inside this many landing radii
  // cover
  coverDist: 8,             // metres of line a fish must gain to reach cover (the game passes its own by zone and depth)
  turnT: 0.66, turnHold: [0.5, 0.9],   // hold this tension for [0] + [1] * k seconds to turn a fish from cover
  frayRate: 0.09, frayTwist: 1.6, frayIdle: 0.1,   // line wear per second in cover under tension; twisting fish; slack line
  fraySnap: 0.35,           // a fully frayed line parts at this much less tension
  pryChance: [0.07, 0.25],  // share of the way out of cover steady pressure wins per second: [0] + [1] * (1 - k)
  slackOut: [3.5, 5.5],     // seconds of slack line before it swims out of cover by itself
  coverStay: [6, 14],       // it leaves cover by itself after this long whatever the angler does
  coverAgain: 0.6,          // each time it is got out of cover it is this much less keen to go back
  // line, drag, rod, hook
  dragDefault: 0.8, dragMin: 0.45, dragMax: 1.1, dragStep: 0.05,
  dragSlip: 0.35,           // share of the pull above the drag setting that still reaches the line while the drag slips
  dragGive: [1.25, 0.875, 0.3, 0.9],   // share of a run's speed the fish keeps against a held reel: clamp([0] - drag * [1], [2], [3])
  surge: [0.1, 0.22],       // tension spike at the start of a run, as a share of the pull: later runs, first run
  rodCushion: 0.7,          // share of a spike an unloaded rod soaks up
  hookSlackShake: 0.06, hookTightShake: 0.05, hookShake: 0.004,   // hook hold lost per head shake: slack, over-tight, fair
  hookLoose: [0.5, 0.1],    // below a hold of [0] each head shake works it looser still: (that - hold) * [1], doubled on a slack line; at 0 it is out
  hookSoft: 1.8,            // soft mouths lose it this much faster
  hookTear: [0.02, 0.12],   // hold lost per second above 0.8 tension: firm mouth, soft mouth
  // the rod's angle (env.side -1..1 across the line, env.lift -1..1 down or up; both 0 when the angler leaves the rod alone, and
  // then nothing below changes the fight). side works against the way the fish is heading, or with it if the rod is on the wrong side.
  rod: {
    work: [1.1, 0.35],      // side pressure tires the fish this much faster (against it), slower (with it)
    breath: 0.25,           // a big fish left to swim as it likes gets its breath back: this share off what tires it (none under 8 kg, all of it at 100 kg)
    hold: 0.35,             // and takes this share off a run against a held reel
    turn: 0.6,              // radians a second it swings a running fish's head round (a small fish; half that for the biggest)
    load: 0.1,              // tension it adds in a run
    cover: [1.6, 0.12],     // a fish bolting for its hole turns this much sooner, and at this much less tension
    pry: 2.2,               // working the rod from side to side frees a holed fish this much faster
    lift: 0.35,             // a high rod stops a sounding fish by this share; a low one lets it go
    pump: 1.3,              // metres of line a full lift of the rod (low to high) wins from a big fish that is not running (then reel as it comes down)
    keepDown: 0.6,          // a low rod keeps a jumper in the water: share off (or, held high, on) its leaps
    bow: [0.3, 1.4],        // what a held leap costs the hook with the rod bowed to the fish, and with it held high (1 = left level)
    cushion: 0.35,          // a high rod soaks up more of a surge, one pointed at the fish less
  },
  // a heavy fish that has gone down and will not budge (profile sulk): the reel wins nothing and it gets its breath back until it is moved.
  // Three things move it: easing off and heaving again (the button alone), a lift of the rod, the rod swung over to the other side.
  sulk: { from: 0.5, all: 0.75, most: 2, heave: 0.38, lift: 0.34, swing: 0.24, stay: [7, 20], breath: 0.9, back: 0.16, tire: 0.05, short: 0.13 },   // (short: such a fish is spent this much sooner for it, so a fight lasts as long as before)
  grip: [7, 0.012, 0.6],    // a reel never let go of works the hook of a big fish loose: s of holding without a break before it starts, wear a second, from which size (fightK)
  wind: 0.55,               // a big fish on a light strain hardly tires: this share off, all of it at the lightest drag
  // a giant on line too light for it: [kilograms a plain line is made for, wear a second at a full strain when the fish is twice that]. The
  // strain it is fought on wears it, so an even hand and a short fight are what bring a marlin in on a beginner's rod, now and then.
  over: [90, 0.0165],
  weed: [0.2, 2.4, 1.7],    // weed instead of rock: how fast the line wears there, how fast steady pressure clears it, how much longer slack takes
  airGrace: 0.34,           // seconds of a leap before a held rod counts: nobody lets go before they have seen it
  jumpCost: 0.42,            // hook hold a leap costs when it is held hard all the way (more on a poor hook), rod level
  leapLoose: 0.15,          // a hook with no more hold than this left comes out in the next leap it is held through
  chafe: 0.06,              // line wear per second when it drags under the boat (env.chafe 0..1)
  // landing (fishing.js)
  bigKg: 12,                // fish this heavy are brought alongside a boat and gaffed (keep) or released on the leader
  netKg: [4, 15], netLen: [0.6, 1.3],   // what the hand net and the boat net hold: kilograms and metres
  greenLift: 0.12,          // a fish too big for the net must be this tired before it is swung in on the line
  calmNet: 0.15,            // a spiny, venomous or electric fish netted above this stamina gets you
  instantSecs: [5, 9],      // an incidental giant (great white, sunfish) is cut loose after this many seconds
  // cast (castSolve)
  castSweet: [0.72, 1.0],   // power band of a clean cast
  castOver: 0.9,            // seconds at full power before the wind-up starts to wobble
  castShort: 0.55, castSway: 0.13,   // castTiming: share of the distance lost by letting go at once; swing to the side of a cast held far too long
  scatter: [0.012, 0.06],   // landing scatter as a share of the distance: clean cast, worst cast
  floatDrift: 0.02,         // m/s a float drifts downwind per m/s of wind
  windDrift: 0.3,           // metres of drift per m/s of cross wind per second of flight, for a light lure
};

export const FIGHT = { slackT: 0.2, warnT: 0.85, snapT: 0.95, snapHold: 0.5, slackHold: 2.4, tell: 0.5, tired: 0.3, maxLine: 75 };
/** Easier fish fights (assist.js, a difficulty helper). Every factor is 1 with the helper off, so nothing changes then.
 *  line: the line acts this much stronger (lower tension from a pull, smaller surges, slower fraying); tire: a fish tires in this
 *  share of the time; hook: the hook works loose this much as fast; snap: this many times longer over the limit before it parts. */
export const EASE = { line: 1, tire: 1, hook: 1, snap: 1 };
/** The same helper for a big fish on the spear line (spear.js kit.fight): its stamina drains drain times as fast, a taut line tows
 *  you tow times as hard, the barb works loose when it has tear times as much fight left (so it tears free less often), and a
 *  monster must stay taut hold times as long before it takes the spear. All 1 with the helper off. */
export function spearEase(E = EASE) {
  const tire = E.tire > 0 ? E.tire : 1, line = E.line > 0 ? E.line : 1;
  return { drain: 1 / tire, tow: 1 / line, tear: E.hook, hold: E.snap };
}

// One row per species. R(rule, methods, bite, [length of fight, run, jump, head shakes, sounding, cover], flags, landing, hazard, mouth, fight line)
//   methods: r rod, h aquarium hand net, c cast net, d night dip net, s spear; after '+': i incidental (a rare bite on baits meant for
//            other fish), x cut loose at once without a full fight
//   bite: take | peck | mouth | run | hit | slash | gulp | pull | grab | bill
//   length of fight 0.5 short .. 1.8 very long; run 0.55 a heavy lean .. 1.5 strips line; jump 0 never .. 0.85 again and again;
//   head shakes 0.25 .. 1; sounding 0 .. 1; cover 0 open water .. 1 straight into the rocks
//   flags: c circles under the boat, b surges again at the boat, w heavy dead weight, j jets in pulses, t twists (frays line),
//          s fights at the surface, p puffs up, k ink
//   landing: net | fine (fine-mesh net) | leader (released alongside on the leader) | hand; hazard: spines | venom | shock | teeth | bill | tail
const R = (rule, via, bite, f, flags, tool, hazard, mouth, line) => {
  const [m, x = ''] = via.split('+');
  return { rule, via: m, incidental: x.includes('i'), instant: x.includes('x'), bite, dur: f[0], run: f[1], jump: f[2], shake: f[3], sound: f[4], cover: f[5], flags, tool, hazard, mouth, line };
};
export const BEHAVIOUR = {
  albacore: R('keep', 'r', 'run', [1.3, 1.2, 0, 0.25, 0.6, 0], 'c', 'net', 'tail', 'firm', 'The first run carries straight out from the boat.'),
  almaco: R('keep', 'r', 'hit', [1.3, 0.8, 0, 0.25, 0, 1], '', 'net', 'spines', 'firm', 'It drives straight for the wreck.'),
  atlbigeye: R('keep', 'r', 'take', [0.5, 0.75, 0, 0.6, 0, 0.35], '', 'net', 'spines', 'firm', 'A quick shake from the mouth of the ledge.'),
  atlanticbluetang: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.6, 0, 0], 't', 'net', 'spines', 'firm', 'The blue flank twists against the mesh.'),
  atlbonito: R('keep', 'r', 'hit', [0.85, 1.5, 0.4, 0.25, 0, 0], 's', 'net', 'teeth', 'teeth', 'It cuts across the school and keeps going.'),
  lumpfish: R('keep', 'rh', 'take', [0.7, 0.55, 0, 0.25, 0, 0.35], 'w', 'net', '', 'soft', 'It clings to the kelp and pulls with a slow, heavy weight.'),
  atlanticcod: R('keep', 'r', 'pull', [0.85, 0.55, 0, 1, 0, 0], 'w', 'net', '', 'firm', 'A slow knock comes up from the bottom.'),
  herring: R('keep', 'rcd', 'peck', [0.5, 0.75, 0, 0.6, 0, 0], 's', 'fine', '', 'soft', 'The line flickers with small, quick shakes.'),
  jackmackerel: R('keep', 'r', 'hit', [0.5, 0.75, 0, 0.6, 0, 0], '', 'net', 'spines', 'firm', 'It pulls sideways in quick, even beats.'),
  atlmackerel: R('keep', 'rc', 'hit', [0.5, 0.75, 0.12, 0.25, 0, 0], 's', 'net', '', 'firm', 'The line cuts a quick zigzag under the bow.'),
  needlefish: R('keep', 'r', 'hit', [0.5, 0.75, 0.4, 0.25, 0, 0.35], 's', 'net', 'teeth', 'teeth', 'It skips across the surface with its jaws clear.'),
  spadefish: R('keep', 'r', 'peck', [0.85, 0.8, 0, 0.25, 0, 0.35], '', 'net', 'spines', 'firm', 'It turns broadside and pulls towards the piles.'),
  ballanwrasse: R('keep', 'r', 'pull', [0.85, 0.8, 0, 0.25, 0, 1], '', 'net', 'teeth', 'teeth', 'The line comes hard against the edge of the kelp.'),
  porcupinefish: R('release', 'r', 'take', [0.5, 0.8, 0, 0.25, 0, 0.35], 'p', 'net', 'spines', 'firm', 'The body swells and the spines stand out.'),
  archerfish: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'Dark bars flick past the rim.'),
  banggai: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'It backs into the deepest fold.'),
  barramundi: R('keep', 'r', 'hit', [1.3, 1.2, 0.4, 1, 0, 0.35], '', 'net', 'spines', 'firm', 'It clears the water and shakes from head to tail.'),
  bigeye: R('keep', 'r', 'pull', [1.8, 0.55, 0, 0.25, 1, 0], 'cw', 'net', 'tail', 'firm', 'The run deepens until the line hangs nearly straight.'),
  reefsquid: R('keep', 'rd', 'grab', [0.5, 0.8, 0, 0.25, 0, 0], 'bjsk', 'fine', '', 'firm', 'The pull comes in pulses, then the water darkens.'),
  blackdrum: R('keep', 'r', 'mouth', [1.3, 0.55, 0, 0.25, 0, 0.35], 'w', 'net', 'tail', 'firm', 'It bears down and keeps the same slow pace.'),
  blackperch: R('keep', 'r', 'peck', [0.5, 0.75, 0, 0.25, 0, 0.7], '', 'net', 'spines', 'firm', 'Small taps turn into a pull through the weed.'),
  blackfin: R('keep', 'r', 'hit', [1.3, 1.2, 0, 0.25, 0.6, 0], 'c', 'net', 'tail', 'firm', 'It makes tight circles under the stern.'),
  blacksmith: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'One dark fish breaks from the school.'),
  blacktip: R('release', 'r', 'run', [1.3, 1.2, 0.4, 0.25, 0, 0.35], 's', 'leader', 'teeth', 'teeth', 'The black tip skims towards the channel.'),
  soldierfish: R('keep', 'r', 'hit', [0.5, 0.75, 0, 0.6, 0, 0.7], '', 'net', 'spines', 'firm', 'It flicks back towards the dark under the rock.'),
  marlin: R('keep', 'r', 'run', [1.8, 1.5, 0.85, 0.25, 0, 0], 's', 'leader', 'bill', 'firm', 'The bill breaks clear before the rest follows.'),
  bluerockfish: R('keep', 'r', 'take', [0.85, 0.75, 0, 0.6, 0, 0.35], '', 'net', 'spines', 'firm', 'Quick beats pull the line back towards the reef.'),
  bluerunner: R('keep', 'r', 'hit', [0.85, 0.75, 0.12, 0.25, 0, 0], 'cs', 'net', 'spines', 'firm', 'It doubles back towards the buoy line.'),
  greenchromis: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'A green flash turns back towards the coral.'),
  bluefintrevally: R('keep', 'r', 'hit', [1.3, 1.2, 0.12, 0.25, 0.6, 0.35], 'bs', 'net', 'spines', 'firm', 'The blue fins turn down towards the coral.'),
  tuna: R('keep', 'r', 'hit', [1.8, 1.5, 0, 0.25, 1, 0], 'cw', 'leader', 'tail', 'firm', 'The circles widen again just below the boat.'),
  bluefish: R('keep', 'r', 'slash', [0.85, 1.2, 0.4, 1, 0, 0], '', 'net', 'teeth', 'teeth', 'It jumps with its jaws still working.'),
  blueheadwrasse: R('aquarium', 'h', 'take', [0.7, 0.55, 0, 0.25, 0, 0], 'w', 'net', '', 'firm', 'The blue head noses into a fold.'),
  unicornfish: R('keep', 's', 'take', [0.85, 0.8, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'The horn dips as it turns downreef.'),
  cornetfish: R('keep', 'r', 'hit', [0.5, 0.75, 0, 0.6, 0, 0], 't', 'net', 'tail', 'firm', 'The long body draws a curve over sand.'),
  ribbontail: R('release', 'r', 'pull', [0.85, 0.55, 0, 0.25, 0, 0.35], 'w', 'leader', 'venom', 'firm', 'Blue spots lift out of the sand.'),
  cleanerwrasse: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'The dark stripe bends through the mesh.'),
  bluestripesnapper: R('keep', 'rc', 'take', [0.85, 0.8, 0, 0.25, 0, 0.35], '', 'net', 'spines', 'firm', 'It pulls down along the face of the reef.'),
  bonefish: R('keep', 'r', 'run', [1.3, 1.5, 0, 0.25, 0, 0.35], '', 'hand', '', 'firm', 'The line streaks across the flat towards the channel.'),
  cabezon: R('keep', 'r', 'gulp', [0.85, 0.55, 0, 0.25, 0, 0.7], 'w', 'net', 'spines', 'firm', 'A heavy pull hangs low against the rocks.'),
  calicobass: R('keep', 'r', 'hit', [0.85, 0.8, 0, 0.25, 0, 1], '', 'net', 'spines', 'firm', 'It turns through the first gap in the kelp.'),
  californiahalibut: R('keep', 'r', 'mouth', [0.85, 1.2, 0, 0.25, 0, 0], 'bws', 'net', 'teeth', 'teeth', 'The flat back turns and dives from the net.'),
  sheephead: R('keep', 'r', 'pull', [0.85, 0.8, 0, 1, 0, 1], '', 'net', 'teeth', 'teeth', 'A hard shake leads straight back to the rocks.'),
  caribreef: R('release', 'r', 'run', [1.3, 1.2, 0.12, 0.25, 0.6, 0.35], '', 'leader', 'teeth', 'teeth', 'It runs parallel to the reef wall.'),
  checkeredpuffer: R('aquarium', 'rh', 'peck', [0.5, 0.8, 0, 0.6, 0, 0.35], 'p', 'net', 'teeth', 'teeth', 'Small nips turn into a short pull.'),
  clownfish: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], 'c', 'net', '', 'firm', 'It turns back towards the tentacles.'),
  cobia: R('keep', 'r', 'gulp', [1.3, 1.2, 0.12, 0.25, 0.6, 0], 'bs', 'net', 'spines', 'firm', 'It looks spent until it reaches the boat.'),
  cuttlefish: R('keep', 'r', 'grab', [0.5, 0.75, 0, 0.25, 0, 0], 'bwjk', 'fine', '', 'firm', 'The weight holds, then moves backwards in pulses.'),
  snook: R('keep', 'r', 'hit', [1.3, 1.2, 0.4, 1, 0, 1], 'bs', 'net', 'spines', 'firm', 'It comes up shaking beside the piling.'),
  commonsole: R('keep', 'r', 'peck', [0.5, 0.55, 0, 0.25, 0, 0], 'w', 'net', '', 'firm', 'A faint tapping turns into a flat, steady weight.'),
  thresher: R('release', 'r', 'slash', [1.8, 1.5, 0.4, 0.25, 0, 0], 's', 'leader', 'tail', 'firm', 'The long tail cuts across the wake.'),
  copperrockfish: R('keep', 'r', 'hit', [0.85, 0.8, 0, 0.6, 0, 0.7], '', 'net', 'venom', 'firm', 'Short shakes come from just inside the crack.'),
  coraltrout: R('keep', 'r', 'hit', [0.85, 0.8, 0, 0.25, 0, 1], '', 'net', 'spines', 'teeth', 'It takes the lure back under the coral lip.'),
  cownose: R('release', 'r', 'take', [1.3, 1.2, 0, 0.25, 0, 0], '', 'leader', 'venom', 'firm', 'Broad wings pull the line across the bay.'),
  emperorangel: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'The striped flank turns broadside.'),
  // Phase 14 (B-04): the far coral chain's small reef fish are aquarium fish like their home cousins (clownfish, the butterflyfish, the chromis)
  clarkanemone: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'It turns back towards the anemone.'),
  pennantbanner: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'The long white fin streams behind it in the mesh.'),
  lyretailanthias: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'fine', '', 'firm', 'Orange flickers through the fine mesh.'),
  escolar: R('keep', 'r', 'pull', [0.85, 0.55, 0, 0.25, 0.6, 0], 'w', 'leader', 'teeth', 'teeth', 'The weight stays down beyond the reach of the light.'),
  conger: R('keep', 'r', 'run', [1.3, 0.8, 0, 0.6, 0, 1], 't', 'net', 'teeth', 'teeth', 'It winds against the line and pulls for the hole.'),
  europeanbass: R('keep', 'r', 'hit', [0.85, 1.2, 0, 1, 0, 0.35], 's', 'net', 'spines', 'firm', 'It shakes its head just inside the wash.'),
  flashlightfish: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'A pair of lights blinks inside the net.'),
  flyingfish: R('release', 'dhc', 'take', [0.7, 0.8, 0, 0.6, 0, 0], '', 'net', '', 'firm', 'Long fins spread against the mesh.'),
  foureyebutterfly: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'The false eye swings into view.'),
  foxface: R('keep', 's', 'take', [0.85, 0.8, 0, 0.25, 0, 0.7], '', 'net', 'venom', 'firm', 'The spines rise as it turns for rock.'),
  frenchgrunt: R('keep', 'r', 'peck', [0.5, 0.75, 0, 0.25, 0, 0.35], '', 'net', 'spines', 'firm', 'The little taps give way to a firm tug.'),
  garibaldi: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'Orange flashes from one corner to the next.'),
  guitarfish: R('release', 'r', 'take', [1.8, 1.2, 0, 0.25, 0, 0], 'w', 'leader', 'tail', 'firm', 'The wedge lifts and the heavy tail drives on.'),
  giantkelpfish: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'The blade of green bends inside the net.'),
  giantmoray: R('release', 'r', 'run', [1.3, 0.55, 0, 0.6, 0, 0.7], 'wt', 'leader', 'teeth', 'teeth', 'The eel backs into the hole and twists.'),
  giantseabass: R('release', 'r+i', 'gulp', [1.8, 0.55, 0, 0.25, 0.6, 0.7], 'w', 'leader', 'tail', 'firm', 'A broad spotted flank turns below the kelp.'),
  gianttrevally: R('keep', 'r', 'hit', [1.8, 1.5, 0, 0.25, 0, 0.7], 'bw', 'net', 'spines', 'firm', 'The first surge heads straight for the reef edge.'),
  glassysweeper: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'Silver flickers along the dark mesh.'),
  deepredfish: R('keep', 'r', 'take', [0.5, 0.8, 0, 0.6, 0, 0], 'w', 'net', 'spines', 'firm', 'Small shakes give way to weight from deep water.'),
  goliath: R('release', 'r+i', 'gulp', [1.8, 0.8, 0, 0.25, 0, 1], 'w', 'leader', 'spines', 'firm', 'The load doubles and heads under the wreck.'),
  barracuda: R('keep', 'r', 'hit', [0.85, 1.2, 0.4, 1, 0, 0], 'b', 'net', 'teeth', 'teeth', 'It follows quietly, then takes line in a rush.'),
  greatwhite: R('release', 'r+ix', 'take', [1.8, 1.2, 0.4, 0.25, 0, 0], '', 'leader', 'teeth', 'teeth', 'A pale flank turns beneath the hooked fish.'),
  amberjack: R('keep', 'r', 'hit', [1.8, 0.75, 0, 0.25, 1, 0.8], '', 'net', 'tail', 'firm', 'It drives below the wreck’s highest beam.'),
  greenmoray: R('release', 'r', 'run', [1.3, 0.55, 0, 0.6, 0, 0.7], 'wt', 'leader', 'teeth', 'teeth', 'The green head disappears and the line holds.'),
  guineafowlpuffer: R('release', 'rh', 'hit', [0.7, 0.75, 0, 0.25, 0, 0.35], 'p', 'net', 'teeth', 'teeth', 'The small fins beat as the body rounds.'),
  gulfpipefish: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'The little snout points through the grass.'),
  halfmoon: R('keep', 'r', 'peck', [0.5, 0.75, 0, 0.6, 0, 0.7], '', 'net', 'spines', 'firm', 'It turns broadside in the gap between kelp stems.'),
  ghostpipefish: R('release', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'It hangs head down against the net.'),
  sweetlips: R('keep', 'rh', 'take', [0.85, 0.8, 0, 0.25, 0, 0.7], '', 'net', 'spines', 'firm', 'The spotted body sweeps across the net.'),
  hornshark: R('release', 'r', 'mouth', [0.85, 0.55, 0, 0.25, 0, 0.7], 'w', 'leader', 'spines', 'firm', 'The shark bears down against the ledge.'),
  humboldt: R('keep', 'r', 'grab', [1.3, 0.8, 0, 0.25, 0.6, 0], 'bwjs', 'net', 'teeth', 'teeth', 'Heavy jets pulse through the line beneath the boat.'),
  napoleonwrasse: R('release', 'r+i', 'gulp', [1.3, 1.2, 0, 0.25, 0, 0.7], 'w', 'leader', 'teeth', 'teeth', 'The broad head turns down into the reef.'),
  lizardfish: R('keep', 'r', 'hit', [0.5, 0.75, 0, 1, 0, 0], '', 'net', 'teeth', 'firm', 'A quick shake breaks the stillness over the sand.'),
  kelpgreenling: R('keep', 'r', 'take', [0.5, 0.75, 0, 0.6, 0, 0.7], '', 'net', 'spines', 'firm', 'It darts under a blade and shakes there.'),
  kingmackerel: R('keep', 'r', 'slash', [1.3, 1.5, 0.4, 0.25, 0, 0.2], 'bs', 'net', 'teeth', 'teeth', 'It clears the water at the end of the run.'),
  cutlassfish: R('keep', 'r', 'hit', [0.85, 0.8, 0, 1, 0, 0], 't', 'net', 'teeth', 'teeth', 'The silver body twists beneath the line.'),
  lemonshark: R('release', 'r', 'run', [1.8, 1.2, 0.12, 0.25, 0.6, 0.35], '', 'leader', 'teeth', 'teeth', 'Both back fins run along the channel edge.'),
  leopardshark: R('release', 'r', 'run', [1.3, 1.5, 0, 0.25, 0, 0], '', 'leader', 'tail', 'firm', 'The dark saddles slide along the bottom.'),
  seahorse: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], 'w', 'net', 'tail', 'firm', 'The tail curls round the mesh.'),
  lingcod: R('keep', 'r', 'gulp', [0.85, 0.8, 0, 1, 0, 0.35], 'bw', 'net', 'teeth', 'teeth', 'The head shakes hard beneath the boat.'),
  littletunny: R('keep', 'r', 'hit', [1.3, 1.2, 0, 0.25, 0.6, 0], 'c', 'net', 'tail', 'firm', 'The surface settles while the fish circles below.'),
  longhorncowfish: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'The body stays stiff as the fins beat.'),
  squirrelfish: R('keep', 'r', 'hit', [0.5, 0.75, 0, 0.6, 0, 0], '', 'net', 'spines', 'firm', 'It darts back under the ledge.'),
  longnosehawk: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0.7], '', 'net', '', 'firm', 'It darts once, then settles in the net.'),
  lancetfish: R('keep', 'r', 'hit', [0.85, 0.8, 0, 0.6, 0, 0], 't', 'leader', 'teeth', 'teeth', 'It twists, and the tall back fin folds.'),
  mahi: R('keep', 'r', 'hit', [1.3, 1.2, 0.85, 0.25, 0, 0], 'bs', 'net', 'tail', 'firm', 'Green shows as it jumps clear of the weed.'),
  mandarinfish: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'Orange and blue settle low in the mesh.'),
  milkfish: R('keep', 'r', 'mouth', [1.3, 1.5, 0.4, 0.25, 0, 0.35], '', 'net', '', 'soft', 'The run carries across the lagoon without slowing.'),
  moorishidol: R('release', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'The long filament trails after the turn.'),
  muttonsnapper: R('keep', 'r', 'run', [1.3, 1.2, 0, 0.25, 0, 0.35], '', 'net', 'spines', 'firm', 'It crosses the sand low and heads for cover.'),
  narrowbarred: R('keep', 'r', 'hit', [1.3, 1.5, 0.4, 0.25, 0, 0], 'bs', 'net', 'teeth', 'teeth', 'The line slices past the stern in one run.'),
  nassaugrouper: R('release', 'r+i', 'gulp', [1.3, 0.8, 0, 0.25, 0, 1], '', 'leader', 'spines', 'firm', 'The bars vanish as it heads for the cave.'),
  neongoby: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], '', 'fine', '', 'firm', 'The blue line settles at the bottom.'),
  searobin: R('keep', 'r', 'peck', [0.5, 0.8, 0, 0.6, 0, 0], '', 'net', 'spines', 'firm', 'Broad fins drag against the lift.'),
  stargazer: R('release', 'r', 'gulp', [0.5, 0.55, 0, 0.25, 0, 0], 'w', 'leader', 'shock', 'firm', 'The buried head rises and pulls straight down.'),
  'reef-nurse': R('release', 'r', 'gulp', [1.3, 0.55, 0, 0.25, 0, 0.35], 'w', 'leader', 'teeth', 'firm', 'The line holds low as the shark settles.'),
  mola: R('release', 'r+ix', 'take', [0.5, 0.8, 0, 0.6, 0, 0], '', 'leader', '', 'firm', 'The round flank tilts away from the boat.'),
  opah: R('keep', 'r', 'take', [1.3, 0.55, 0, 0.25, 0.6, 0], 'w', 'net', 'tail', 'firm', 'The round body turns and holds against the line.'),
  opaleye: R('keep', 'r', 'peck', [0.5, 0.75, 0, 0.25, 0, 0.35], '', 'net', 'spines', 'firm', 'It slips sideways for the weed.'),
  batfish: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'The leaf turns and shows a fin.'),
  flyinggurnard: R('keep', 'r', 'take', [0.5, 0.8, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'The blue-edged fins open against the pull.'),
  electricray: R('release', 'r+i', 'gulp', [0.85, 0.8, 0, 0.25, 0, 0], 'w', 'leader', 'shock', 'firm', 'A round disc lifts from the sand.'),
  frogfish: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'The little lure folds against its head.'),
  'reef-parrotfish': R('keep', 's', 'take', [0.85, 0.8, 0, 0.25, 0, 0.7], '', 'net', 'teeth', 'teeth', 'The fish dives back along the grazing scar.'),
  peacockflounder: R('keep', 's', 'take', [0.5, 0.75, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'Blue rings flutter just above the sand.'),
  peacockgrouper: R('keep', 'r', 'hit', [0.85, 0.8, 0, 0.25, 0, 1], '', 'net', 'spines', 'firm', 'It swings back into the shade with the bait.'),
  permit: R('keep', 'r', 'run', [1.3, 1.5, 0, 0.25, 0.6, 0.35], '', 'net', 'tail', 'firm', 'The tail drops and the line runs seaward.'),
  pilotfish: R('release', 'r', 'take', [0.5, 0.75, 0, 0.25, 0, 0.35], 's', 'net', '', 'firm', 'The barred fish darts out from the shade.'),
  pinfish: R('keep', 'r', 'peck', [0.5, 0.75, 0, 0.6, 0, 0.7], '', 'net', 'spines', 'firm', 'Quick pecks turn into a dash through the grass.'),
  midshipman: R('release', 'r', 'take', [0.5, 0.8, 0, 0.6, 0, 0.7], '', 'net', '', 'firm', 'A dull shake comes off the mud.'),
  pollack: R('keep', 'r', 'take', [0.85, 0.8, 0, 0.25, 0, 1], '', 'net', '', 'firm', 'The rise ends in a dive for the wreck.'),
  powderbluetang: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'The white throat flashes as it turns.'),
  'reef-puffer': R('release', 'rh', 'peck', [0.7, 0.8, 0, 0.25, 0, 0.35], 'p', 'net', 'teeth', 'teeth', 'The bites stop and the body swells.'),
  glassfish: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], '', 'fine', '', 'firm', 'A clear flank flickers in the shade.'),
  queenangel: R('aquarium', 'h', 'run', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'The blue ring turns away from the rock.'),
  queentrigger: R('keep', 'r', 'take', [0.85, 0.8, 0, 0.25, 0, 0.35], '', 'net', 'teeth', 'teeth', 'It wedges into the rock and holds there.'),
  raccoonbutterfly: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'The dark eye band flickers at the edge.'),
  rainbowrunner: R('keep', 'r', 'take', [0.85, 0.75, 0.12, 0.25, 0, 0.2], 's', 'net', 'tail', 'firm', 'The striped flank flashes across the wake.'),
  shrimpfish: R('aquarium', 'h', 'run', [0.7, 0.75, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'It turns without lifting its head.'),
  redfish: R('keep', 'r', 'run', [1.3, 1.2, 0, 0.25, 0, 0], '', 'net', 'tail', 'firm', 'The tail spot dips as the fish heads deep.'),
  lionfish: R('keep', 'hs', 'take', [0.5, 0.8, 0, 0.25, 0, 0.35], '', 'net', 'venom', 'firm', 'The fins fan wide at the ledge.'),
  snapper: R('keep', 'r', 'hit', [0.85, 0.8, 0, 1, 0, 0.7], '', 'net', 'spines', 'teeth', 'It knocks twice against the lift, then dives again.'),
  redlipblenny: R('aquarium', 'h', 'take', [0.7, 0.55, 0, 0.25, 0, 0], 'w', 'fine', '', 'firm', 'The red mouth comes to rest low down.'),
  regalangel: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'Pale stripes slip into the darkest fold.'),
  bluetang: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.6, 0, 0], 't', 'net', 'spines', 'firm', 'The yellow tail flicks down towards coral.'),
  remora: R('release', 'r', 'take', [0.85, 0.75, 0, 0.25, 0, 0], 'b', 'net', '', 'firm', 'The disc takes hold against the hull.'),
  ribboneel: R('release', 'h', 'take', [0.7, 0.8, 0, 0.6, 0, 0], 't', 'net', 'teeth', 'firm', 'The ribbon twists along the net seam.'),
  grenadier: R('keep', 'r', 'take', [0.5, 0.8, 0, 0.6, 0, 0], 'w', 'net', 'tail', 'firm', 'A faint tremor comes up from deep water.'),
  royalgramma: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], 's', 'fine', 'spines', 'firm', 'It turns belly-up against the mesh.'),
  sailfish: R('keep', 'r', 'slash', [1.3, 1.2, 0.85, 0.25, 0, 0], '', 'leader', 'bill', 'firm', 'The tall fin opens as it breaks the surface.'),
  sandtiger: R('release', 'r+i', 'take', [1.3, 0.8, 0, 0.25, 0, 0], '', 'leader', 'teeth', 'teeth', 'A slow, heavy turn carries it past the wreck.'),
  sardine: R('keep', 'rc', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'The whole net flashes silver.'),
  senorita: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], '', 'fine', '', 'firm', 'The tail spot runs the length of the mesh.'),
  sergeantmajor: R('aquarium', 'rh', 'peck', [0.5, 0.75, 0, 0.25, 0, 0.7], '', 'net', 'spines', 'firm', 'The barred side turns and stiffens.'),
  sheepshead: R('keep', 'r', 'peck', [0.85, 0.8, 0, 0.25, 0, 0.7], '', 'net', 'spines', 'teeth', 'The line slips towards the barnacles.'),
  spearfish: R('keep', 'r', 'take', [1.3, 1.2, 0.4, 0.25, 0, 0], 'bs', 'leader', 'bill', 'firm', 'The short bill shows through the spray.'),
  skipjack: R('keep', 'r', 'hit', [0.85, 1.2, 0, 0.6, 1, 0], 'c', 'net', 'tail', 'firm', 'Fast tailbeats tighten into a circle under the bow.'),
  seamoth: R('release', 'h', 'take', [0.7, 0.55, 0, 0.25, 0, 0], 'w', 'net', '', 'firm', 'It takes a few steps before the fins open.'),
  snowflakemoray: R('release', 'rh', 'take', [0.85, 0.8, 0, 0.6, 0, 0.7], 't', 'net', 'teeth', 'teeth', 'The mottled body coils against the pull.'),
  southernflounder: R('keep', 'r', 'mouth', [0.85, 0.55, 0, 0.6, 0, 0], 'bws', 'net', 'teeth', 'teeth', 'The dead weight lifts, shakes and pulls low.'),
  stingray: R('release', 'r', 'pull', [1.3, 0.55, 0, 0.25, 0, 0], 'w', 'leader', 'venom', 'firm', 'It holds until sand lifts from the disc.'),
  eagleray: R('release', 'r+i', 'take', [1.8, 1.2, 0.4, 0.25, 0, 0], 's', 'leader', 'venom', 'firm', 'White spots show as the ray banks away.'),
  gardeneel: R('release', 'h', 'take', [0.7, 0.55, 0, 0.25, 0, 0], 'w', 'fine', '', 'firm', 'It wriggles straight down towards sand.'),
  moray: R('release', 'r', 'run', [0.85, 0.8, 0, 0.6, 0, 0.35], 't', 'leader', 'teeth', 'teeth', 'The spotted head turns back into the crack.'),
  ratfish: R('keep', 'r', 'take', [0.85, 0.8, 0, 0.25, 0, 0], '', 'leader', 'venom', 'firm', 'Broad fins turn slowly above the mud.'),
  scorpionfish: R('release', 'r', 'gulp', [0.5, 0.8, 0, 0.6, 0, 0.35], '', 'net', 'venom', 'firm', 'The mottled fish shakes once against the rock.'),
  seatrout: R('keep', 'r', 'hit', [0.85, 0.8, 0.4, 1, 0, 0.35], 'bs', 'net', '', 'soft', 'It shakes at the surface above the grass.'),
  trunkfish: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'The spotted box backs away in little strokes.'),
  starryflounder: R('keep', 'r', 'take', [0.5, 0.55, 0, 0.25, 0, 0], 'w', 'net', '', 'firm', 'The barred fins flutter just clear of the mud.'),
  'reef-stingray': R('release', 'r', 'pull', [1.3, 0.55, 0, 0.6, 0, 0], 'w', 'leader', 'venom', 'firm', 'Slow wingbeats replace the dead weight.'),
  stoplightparrot: R('keep', 's', 'take', [0.85, 1.2, 0, 0.25, 0, 0.7], '', 'net', 'teeth', 'teeth', 'The yellow tail patch drops below the coral lip.'),
  stripedmarlin: R('keep', 'r', 'run', [1.8, 1.2, 0.85, 0.25, 0, 0], 's', 'leader', 'bill', 'firm', 'Blue bars flash above the spray.'),
  stripedmullet: R('keep', 'rc', 'mouth', [0.85, 1.5, 0.4, 0.25, 0, 0.35], '', 'net', '', 'soft', 'The striped fish jumps across the flat.'),
  swordfish: R('keep', 'r', 'bill', [1.8, 0.75, 0.4, 0.25, 0.6, 0], '', 'leader', 'bill', 'firm', 'The weight rises so fast the line slackens.'),
  tarpon: R('keep', 'r', 'run', [1.8, 0.8, 0.85, 1, 0, 0.35], 's', 'leader', '', 'firm', 'The whole fish clears the water and shakes.'),
  wobbegong: R('release', 'r+i', 'take', [0.85, 0.55, 0, 0.25, 0, 0.7], 'w', 'leader', 'teeth', 'teeth', 'The fringed head pulls back into shadow.'),
  thornback: R('release', 'r', 'pull', [1.3, 0.55, 0, 0.25, 0, 0], 'w', 'net', 'spines', 'firm', 'The weight lifts from the sand and glides away.'),
  tigershark: R('release', 'r', 'take', [1.8, 1.2, 0.12, 0.25, 0.6, 0], 'w', 'leader', 'teeth', 'teeth', 'The line draws out in a long pull.'),
  trumpetfish: R('release', 'r', 'gulp', [0.5, 0.75, 0, 0.25, 0, 0.35], '', 'net', '', 'soft', 'The long body straightens away from the fan.'),
  vermilionrockfish: R('keep', 'r', 'take', [0.85, 0.8, 0, 0.25, 0, 0.35], '', 'net', 'venom', 'firm', 'The pull eases as the fish clears the ledge.'),
  wahoo: R('keep', 'r', 'slash', [1.3, 1.5, 0.4, 0.25, 0, 0.2], 's', 'net', 'teeth', 'teeth', 'The first run goes straight out without a turn.'),
  whitetip: R('release', 'r+i', 'take', [1.3, 0.75, 0, 0.25, 0, 0.35], '', 'leader', 'teeth', 'teeth', 'The white tip drops along the reef face.'),
  'reef-boxfish': R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], '', 'net', '', 'firm', 'The yellow box backs away without bending.'),
  yellowgoatfish: R('keep', 'r', 'take', [0.5, 0.75, 0, 0.6, 0, 0.35], '', 'net', 'spines', 'firm', 'Short darts carry it just above the sand.'),
  yellowtang: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'The white tail spine flashes in the turn.'),
  yelloweye: R('release', 'r+i', 'take', [0.85, 0.75, 0, 0.25, 0, 0.35], '', 'leader', 'venom', 'firm', 'Short pulls fade as the fish rises.'),
  mojarra: R('keep', 'r', 'take', [0.5, 0.75, 0, 0.25, 0, 0], '', 'net', '', 'soft', 'It darts sideways through the falling sand.'),
  yellowfin: R('keep', 'r', 'run', [1.8, 1.2, 0, 0.25, 0.6, 0], 'cw', 'net', 'tail', 'firm', 'The yellow finlets come round beneath the hull.'),
  yellowtail: R('keep', 'r', 'take', [0.85, 0.75, 0, 0.6, 0, 0.35], '', 'net', 'spines', 'firm', 'The yellow tail beats down across the current.'),
  zebrashark: R('release', 'r+i', 'take', [1.3, 0.8, 0.12, 0.25, 0, 0.35], 'b', 'leader', 'tail', 'firm', 'The long tail sweeps slowly above the sand.'),
  // ---- Phase 8: the Caribbean batch (docs/drafts/phase8-caribbean-species.md, "Rod fight" column) ----
  frenchangel: R('aquarium', 'h', 'take', [0.7, 0.8, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'The yellow edges turn together along the reef face.'),
  rockbeauty: R('aquarium', 'h', 'take', [0.7, 0.75, 0, 0.25, 0, 0], '', 'net', 'spines', 'firm', 'The yellow face slips behind the rock first.'),
  graysby: R('keep', 'r', 'hit', [0.85, 0.8, 0, 0.25, 0, 1], '', 'net', 'spines', 'firm', 'A short, sharp pull towards the crevice, then a shake.'),
  bluestripedgrunt: R('keep', 'r', 'take', [0.5, 0.75, 0, 0.25, 0, 0.5], '', 'net', 'spines', 'firm', 'A quick sideways run, then short bursts towards the reef.'),
  whitegrunt: R('keep', 'r', 'peck', [0.5, 0.75, 0, 0.6, 0, 0.7], '', 'net', 'spines', 'firm', 'It shakes quickly and makes a short pull for the nearest cover.'),
  lanesnapper: R('keep', 'r', 'take', [0.5, 0.75, 0, 0.25, 0, 0.35], '', 'net', 'spines', 'firm', 'It darts sideways first, then pulls down near the boat.'),
  greysnapper: R('keep', 'r', 'hit', [0.85, 1, 0, 0.6, 0, 1], '', 'net', 'teeth', 'teeth', 'A hard first run towards the roots, then shakes as it comes clear.'),
  schoolmaster: R('keep', 'r', 'take', [0.85, 0.8, 0, 0.25, 0, 1], '', 'net', 'spines', 'firm', 'It turns down for the ledge, then pulls in shorter bursts.'),
  hogfish: R('keep', 's', 'take', [0.85, 0.8, 0, 0.25, 0, 0.35], '', 'net', 'spines', 'firm', 'It lifts its snout from the sand and turns away.'),
  redhind: R('keep', 'r', 'take', [0.85, 0.9, 0, 0.25, 0, 1], '', 'net', 'spines', 'firm', 'A brief hard dive towards rock, then shorter pulls off the bottom.'),
  coney: R('keep', 'r', 'take', [0.5, 0.75, 0, 0.6, 0, 1], '', 'net', 'spines', 'firm', 'A quick shake, then it backs towards its hole.'),
  spanishmackerel: R('keep', 'r', 'slash', [0.85, 1.2, 0.4, 0.25, 0, 0], 's', 'net', 'teeth', 'teeth', 'It cuts across the surface after the bait.'),
};

const FAMILY = {   // species the drafts do not cover (legends, later batches) take the fight of their kind
  small: R('keep', 'r', 'peck', [0.5, 0.75, 0, 0.6, 0, 0.5], '', 'net', '', 'firm', 'It darts for the nearest cover.'),
  eel: R('keep', 'r', 'run', [1.3, 0.55, 0, 0.6, 0, 1], 'wt', 'net', 'teeth', 'teeth', 'It backs towards its hole.'),
  shark: R('release', 'r', 'run', [1.8, 1.2, 0.12, 0.25, 0.6, 0], 'w', 'leader', 'teeth', 'teeth', 'The line draws out in a long pull.'),
  ray: R('release', 'r', 'pull', [1.3, 0.55, 0, 0.25, 0, 0], 'w', 'leader', 'venom', 'firm', 'It lifts from the sand and glides off low.'),
  squid: R('keep', 'rd', 'grab', [0.5, 0.8, 0, 0.25, 0, 0], 'jk', 'fine', '', 'firm', 'It jets backwards in short pulses.'),
  jumper: R('keep', 'r', 'hit', [1.3, 1.2, 0.85, 0.6, 0, 0], 's', 'net', '', 'firm', 'The fish jumps and shakes its head.'),
  pelagic: R('keep', 'r', 'hit', [1.3, 1.2, 0, 0.25, 0.6, 0], 'c', 'net', 'tail', 'firm', 'The first run takes line well past the bow.'),
  bottom: R('keep', 'r', 'take', [0.85, 0.8, 0, 0.6, 0, 0.7], '', 'net', 'spines', 'firm', 'It pulls back towards the rock.'),
  plain: R('keep', 'r', 'take', [0.85, 0.9, 0, 0.5, 0, 0.3], '', 'net', '', 'firm', 'The rod tip knocks as the fish shakes.'),
};
const LEGACY_JUMPERS = new Set(['marlin', 'sailfish', 'mahi', 'tarpon', 'swordfish']);
/** The behaviour row of a species: its own, or its family's. Never null. */
export function behaviourOf(sp) {
  if (!sp) return FAMILY.plain;
  const own = BEHAVIOUR[sp.id]; if (own) return own;
  if (sp._fb) return sp._fb;
  const L = sp.length ?? 0.5, fam = sp.family ?? 'bony', deepest = -(sp.depth?.[1] ?? -10), vmax = sp.speed?.[1] ?? 1.5;
  let b = FAMILY.plain;
  if (fam === 'shark') b = FAMILY.shark; else if (fam === 'ray') b = FAMILY.ray; else if (fam === 'squid' || fam === 'cephalopod') b = FAMILY.squid;
  else if (/moray|eel|conger/.test(sp.id)) b = FAMILY.eel;
  else if (sp.jumps ?? LEGACY_JUMPERS.has(sp.id)) b = FAMILY.jumper;
  else if (L < 0.3) b = FAMILY.small;
  else if (vmax >= 3.5 && L >= 0.6) b = FAMILY.pelagic;
  else if (deepest >= 20 || sp.behaviour === 'reef') b = FAMILY.bottom;
  if (sp.protect && b.rule === 'keep') b = { ...b, rule: 'release' };
  try { sp._fb = b; } catch (e) { /* frozen species data */ }
  return b;
}
const spOf = (x) => (typeof x === 'string' ? { id: x } : x);
// Endangered species are catch-and-release whatever the method (docs/drafts/fishing-behaviour-1 and 2, species-uses-2): landed or
// picked up, measured, photographed and let go, and the scientist's register pays for the record (cooking.js). Never sold.
// The scalloped hammerhead is in the list for its journal page, but it never takes a bait (sharks.js keeps it a trench school to watch).
export const ENDANGERED = new Set(['goliath', 'guitarfish', 'nassaugrouper', 'yelloweye', 'giantseabass', 'zebrashark', 'hammerhead', 'pineapplecucumber']);
export const isEndangered = (sp) => ENDANGERED.has(typeof sp === 'string' ? sp : sp?.id);
/** 'keep', 'release' (measure, photograph, let go) or 'aquarium' (kept alive for the aquarium when there is one, else let go). */
export function ruleOf(sp) { sp = spOf(sp); if (ENDANGERED.has(sp?.id)) return 'release'; const b = BEHAVIOUR[sp?.id]; return b ? b.rule : sp?.protect ? 'release' : behaviourOf(sp).rule; }
/** False for release-only and aquarium species: they never go into the bag or the hold. */
export function canBag(sp) { return ruleOf(sp) === 'keep'; }
/** Can it be hooked on a rod: the species data says so (bony fish, or rod: true), or the drafts give it a rod fight. Never the crater lake fish. */
// True for an aquarium fish that only the hand net takes (no rod, no spear): the spear lets it be.
export function handNetOnly(sp) {
  const b = BEHAVIOUR[sp?.id];
  return !!b && b.via.includes('h') && !b.via.includes('r') && !b.via.includes('s');
}
export function rodCatchable(sp) {
  if (!sp || sp.lake) return false;
  const b = BEHAVIOUR[sp.id];
  if (b) return b.via.includes('r');   // the drafts say how each of these is taken: a fish they give to the hand net or the spear takes no hook
  return sp.rod !== false && !sp.protect && (sp.family === 'bony' || sp.rod === true);
}
/** Is it taken with this net: 'c' cast net, 'd' night dip net, 'h' aquarium hand net. */
export function netCatchable(sp, kind) {
  if (!sp || sp.lake) return false;
  const b = BEHAVIOUR[sp.id];
  if (b) return b.via.includes(kind);
  if (kind === 'c') return !sp.protect && sp.family === 'bony' && (sp.length ?? 1) < 0.3 && !!sp.school;   // any small schooling bait fish
  if (kind === 'd') return sp.family === 'squid' && (sp.length ?? 1) < 0.7;
  return false;
}
/** The landing hazard of a species: '' | 'spines' | 'venom' | 'shock' | 'teeth' | 'bill' | 'tail'. Only the first three hurt. */
export function hazardOf(sp) { return behaviourOf(sp).hazard; }
export const HAZARD = {   // hurt: health lost (danger.js, 0..1); numb: seconds of a slow reel hand; text for the catch card
  spines: { hurt: 0, numb: 15, slow: 0.85, card: 'Spines', hit: 'Its spines went into your hand', tip: 'Tire a spiny fish right out before you net it.' },
  venom: { hurt: 0.14, numb: 60, slow: 0.65, card: 'Venomous spines', hit: 'A venomous spine caught your hand', tip: 'Your hand will be slow for a minute. Tire it right out before you net it.' },
  shock: { hurt: 0.1, numb: 10, slow: 0.5, card: 'Electric shock', hit: 'It gave you an electric shock', tip: 'Never touch it. Play it out and free it on the leader.' },
  teeth: { card: 'Teeth' }, bill: { card: 'Bill' }, tail: { card: 'Heavy tail' },
};

// ------------------------------------------------------------------ bites
// style -> taps: nibbles before the take [min, max]; lead: seconds the take shows before a strike can hook; window: seconds the
// strike can be made; sweet: the part of the window that sets the hook solidly; steal: chance a missed strike strips the bait;
// self: chance a strike on a moving lure hooks the fish by itself; cue: what the angler sees; tip: the lesson after a miss.
const BITES = {
  take:  { taps: [1, 2], lead: 0, window: 0.95, sweet: [0, 0.6], steal: 0.45, self: 0.8, cue: 'Bite! Click now', tip: 'Click as soon as it is pulled right under.' },
  peck:  { taps: [2, 5], lead: 0, window: 0.8, sweet: [0, 0.45], steal: 0.7, self: 0.55, cue: 'It has it at last. Click now', tip: 'It pecks at a bait. Wait through the taps and strike the pull.' },
  mouth: { taps: [1, 1], lead: 0, window: 1.7, sweet: [0.55, 1.3], steal: 0.4, self: 0.5, cue: 'It is mouthing the bait. Wait, then click', tip: 'It mouths a bait first. Give it a moment before you strike.' },
  run:   { taps: [0, 1], lead: 0, window: 2.3, sweet: [0.7, 1.7], steal: 0.3, self: 0.8, cue: 'It is running with the bait. Let it go, then click', tip: 'It runs with the bait. Let it turn before you strike.' },
  hit:   { taps: [0, 0], lead: 0, window: 0.62, sweet: [0, 0.36], steal: 0.3, self: 0.85, cue: 'A hard hit! Click now', tip: 'It hits hard and lets go fast. Strike at once.' },
  slash: { taps: [0, 0], lead: 0, window: 0.58, sweet: [0, 0.32], steal: 0.6, self: 0.5, cue: 'It is back. Click now', tip: 'It slashes at a bait and often misses the first time.', pass: 0.6 },
  gulp:  { taps: [0, 0], lead: 0, window: 1.5, sweet: [0.2, 1.1], steal: 0.15, self: 0.9, cue: 'It has swallowed it. Click now', tip: 'It gulps the bait down. A firm strike a moment later holds best.' },
  pull:  { taps: [0, 1], lead: 0, window: 1.1, sweet: [0.15, 0.75], steal: 0.3, self: 0.8, cue: 'A steady pull. Click now', tip: 'It pulls down steadily. Strike into the weight.' },
  grab:  { taps: [0, 0], lead: 0, window: 1.4, sweet: [0.3, 1.0], steal: 0.1, self: 0.9, cue: 'Weight on the jig. Lift now', tip: 'It holds the jig with its arms. Lift steadily, do not jerk.' },
  bill:  { taps: [1, 1], lead: 0, window: 1.0, sweet: [0.1, 0.7], steal: 0.3, self: 0.6, cue: 'It has taken it. Click now', tip: 'It knocks the bait with its bill first, then takes it.', pause: 1.2 },
};
/** How a species takes a bait. Returns the row of BITES for its style, with `style` set. */
export function biteProfile(sp) { const st = behaviourOf(sp).bite; const p = BITES[st] ?? BITES.take; if (!p.style) p.style = st in BITES ? st : 'take'; return p; }
/** How well a strike t seconds into the window sets the hook: 1 solid (in the sweet part), 0.55 fair, 0.3 barely (the very start of a long take). */
export function hookQuality(p, t) {
  if (t >= p.sweet[0] && t <= p.sweet[1]) return 1;
  if (t < p.sweet[0]) return p.sweet[0] > 0.25 && t < p.sweet[0] * 0.45 ? 0.3 : 0.55;   // only the slow takers can be struck far too soon
  return 0.55;
}

// ------------------------------------------------------------------ landing
/** How a fish is landed. gear: { net: 1 hand net | 2 boat net, gaff: bool }. ctx: { nearBoat, aboard }.
 *  Returns { tool: 'lift' | 'net' | 'gaff' | 'leader' | 'beach', alongside (bool: wait beside the boat for F), stam (how tired it must be), keep (bool) }. */
export function landingFor(sp, wt, len, gear = DEF_GEAR, ctx = NO_CTX, out = {}) {
  const b = behaviourOf(sp), keep = b.rule === 'keep' && !b.instant, tier = gear.net === 2 ? 1 : 0;
  const fits = wt <= TUNE.netKg[tier] && len <= TUNE.netLen[tier];
  out.keep = keep; out.alongside = false; out.stam = FIGHT.tired;
  if (wt >= TUNE.bigKg && ctx.nearBoat) { out.tool = keep && gear.gaff !== false ? 'gaff' : 'leader'; out.alongside = true; }
  else if (fits) out.tool = wt < 0.4 ? 'lift' : 'net';
  else if (!ctx.nearBoat && !ctx.aboard) { out.tool = 'beach'; out.stam = wt >= TUNE.bigKg ? FIGHT.tired : TUNE.greenLift; }
  else { out.tool = 'lift'; out.stam = TUNE.greenLift; }   // too big for the net: swung in on the line once it is played right out
  return out;
}
const DEF_GEAR = { net: 1, gaff: true }, NO_CTX = {};

// ------------------------------------------------------------------ the cast
/** Where a cast really lands. power 0..1, over: seconds held past full power, d: aimed distance (m), yaw: aimed direction,
 *  wind: { speed m/s, dir (the air moves toward sin dir, cos dir) }, light: 0 heavy lure .. 1 a fly, rnd.
 *  Returns out = { dx, dz (offset from the aim point, m), clean (0..1), dur (s of flight), apex (m), drift (m), scatter (m) }. */
export function castSolve(power, over, d, yaw, wind, light, rnd, out = {}) {
  const [s0, s1] = TUNE.castSweet;
  let clean = power >= s0 ? 1 : Math.max(0, power / s0);
  if (over > TUNE.castOver) clean *= Math.max(0.35, 1 - 0.5 * (over - TUNE.castOver));
  if (power > s1) clean = Math.min(clean, 1);
  // a hard cast flies flat and fast; a soft one is a lob that hangs in the wind
  const dur = (0.5 + d * 0.025) * (1.25 - 0.4 * power), apex = (1.2 + d * 0.13) * (1.3 - 0.5 * power);
  const ws = wind?.speed ?? 0, wd = wind?.dir ?? 0, k = TUNE.windDrift * (0.35 + 0.65 * light) * dur * ws;
  const wx = Math.sin(wd) * k, wz = Math.cos(wd) * k;
  const sc = d * (TUNE.scatter[0] + (TUNE.scatter[1] - TUNE.scatter[0]) * (1 - clean)), a = rnd() * 6.2832, r = Math.sqrt(rnd()) * sc;
  out.dx = wx + Math.sin(a) * r; out.dz = wz + Math.cos(a) * r; out.wx = wx; out.wz = wz;
  out.clean = clean; out.dur = dur; out.apex = apex; out.drift = Math.hypot(wx, wz); out.scatter = sc;
  return out;
}
/** Where the moment of letting go sends a cast that is aimed at a point d metres off (maxD: as far as this rod casts). A short lob needs
 *  less of a wind-up than a long throw. Let go too soon and it drops short; hold the loaded rod too long and it starts to sway, so the
 *  lure goes off to whichever side it was on. In between it lands on the mark, every time. Returns { along, side (m), need, power (as castSolve wants it) }. */
export function castTiming(power, over, d, maxD, out = {}) {
  const need = 0.3 + (TUNE.castSweet[0] - 0.3) * Math.min(1, Math.max(0, d / Math.max(1, maxD))), rel = Math.min(1, power / need), late = Math.max(0, over - TUNE.castOver);
  out.need = need; out.along = -d * TUNE.castShort * (1 - rel); out.side = d * TUNE.castSway * Math.min(1, late / 1.6) * Math.sin(late * 3.4);
  out.power = rel < 1 ? rel * TUNE.castSweet[0] : Math.max(power, TUNE.castSweet[0]);
  return out;
}
/** How light an item is in the air, 0 (a heavy jig) .. 1 (a fly), from its tackle.js entry. */
export function lureLight(it) {
  if (!it) return 0.5;
  if (it.id === 'fly') return 1;
  if (it.mode === 'jig' || it.mode === 'bottom' || it.castK > 1) return 0.1;
  if (it.mode === 'float' || it.mode === 'sabiki') return 0.7;
  if (it.mode === 'surface') return 0.5;
  return 0.35;
}

// ------------------------------------------------------------------ the fight model
const NEUTRAL = { stam: 1, run: 1, jump: null, shake: 0.5, sound: 0, cover: 0, circle: false, boat: false, weight: false, jet: false, twist: false, surface: false, soft: false, way: { kind: 'plain', turn: 2.8, across: 0.6, knock: 0.5, beat: 3.6, jink: 0 } };
/** The fight numbers of a species (cached on its behaviour row). */
export function profileOf(sp) {
  const b = behaviourOf(sp);
  return b._p ?? (b._p = { stam: b.dur, run: b.run, jump: b.jump, shake: b.shake, sound: b.sound, cover: b.cover, circle: b.flags.includes('c'), boat: b.flags.includes('b'),
    weight: b.flags.includes('w'), jet: b.flags.includes('j'), twist: b.flags.includes('t'), surface: b.flags.includes('s'), soft: b.mouth === 'soft', way: wayOf(b), sulk: sulkOf(b) });
}
// How a fish swims between its runs, so that each kind is known by the line and the rod tip: [seconds between turns, m/s across, knock of
// the tip, knocks a second, jinks inside a run]. A mackerel darts from side to side, a jack leans one way in long sweeps, a ray hardly
// moves and never knocks, an eel winds, a squid pulses.
const WAY = { jet: [2.2, 0.35, 0.5, 1.1, 0], wind: [2.6, 0.3, 0.55, 2.2, 0], heavy: [6, 0.3, 0.12, 0.7, 0], sweep: [4.4, 1.15, 0.25, 1.6, 0], leap: [2.4, 0.9, 0.7, 4.2, 1], dart: [1.2, 0.85, 0.5, 6.5, 1], bore: [5.2, 0.55, 0.6, 2.8, 0], plain: [2.8, 0.6, 0.5, 3.6, 0] };
function wayOf(b) {
  const f = b.flags, w = f.includes('j') ? 'jet' : f.includes('t') ? 'wind' : f.includes('w') ? 'heavy' : b.jump >= 0.6 ? 'leap' : f.includes('c') ? 'sweep' : b.cover >= 0.7 ? 'bore' : b.run >= 1 || b.dur <= 0.5 ? 'dart' : 'plain';
  return { kind: w, turn: WAY[w][0], across: WAY[w][1], knock: WAY[w][2] * (0.6 + 0.5 * b.shake), beat: WAY[w][3], jink: WAY[w][4] };
}
/** How readily it goes down and sulks (0..1): the dead weights most, the deep runners and the hole dwellers next, the leapers hardly at all. */
function sulkOf(b) { return b.jump >= 0.6 ? 0.12 : b.flags.includes('w') ? 0.85 : b.sound >= 0.6 ? 0.6 : b.cover >= 0.7 ? 0.5 : b.flags.includes('j') ? 0 : b.sound > 0 ? 0.4 : 0.2; }
export function fightK(wt) { return Math.min(1, Math.max(0, Math.log10(1 + wt * 10) / Math.log10(1201))); }
/** Start a fight. profile: profileOf(sp) (without it the fish is a plain one, as in Phase 3). opts: { hook 0..1 (how well it was struck), dep (m) }. */
export function newFight(f, wt, x, z, ox, oz, rnd, profile = null, opts = null) {
  const k = fightK(wt), P = profile ?? NEUTRAL;
  f.P = P; f.k = k; f.kg = wt; f.worn = 0; f.stam = 1; f.phase = 'rest'; f.act = ''; f.pt = 0.7 + 0.6 * rnd(); f.x = x; f.z = z; f.T = 0.35; f.over = 0; f.slack = 0;
  f.rdx = 0; f.rdz = 1; f.runPow = 0; f.notYet = 0; f.spool = false; f.outV = 0; f.inV = 0;
  f.tire = (TUNE.tireBase + TUNE.tireK * Math.pow(k, TUNE.tirePow)) * P.stam * EASE.tire * (1 - TUNE.sulk.short * Math.min(1, Math.max(0, k - 0.55) * 5) * Math.min(1, (P.sulk ?? 0) * 2));   // seconds of steady pressure to tire it out
  f.d = Math.hypot(x - ox, z - oz);
  f.jump = -1; f.jumpDur = 0; f.jumpH = 0; f.jumpHeld = false; f.jumps = 0; f.shake = 1 + rnd(); f.slip = 0;
  f.acc = 0; f.t = 0; f.first = true; f.dep = opts?.dep ?? 0.6; f.cov = 0; f.inCover = false; f.covT = 0; f.covOut = 0; f.covWait = 0; f.fray = 0; f.turn = 0;
  f.urge = 1; f.hook = opts?.hook ?? 0.8; f.rod = 0.3; f.surge = 0; f.circ = 0; f.circling = false; f.surged = false; f.rejump = 0; f.L = f.d; f.towT = 0;
  f.sulk = 0; f.sulks = 0; f.sulkT = 0; f.low = false;
  f.heldT = 0; f.wornAt = 0.7 + 0.6 * rnd(); f.face = rnd() < 0.5 ? -1 : 1; f.faceT = P.way.turn * (0.6 + 0.6 * rnd()); f.opp = 0; f.pry = 0; f.pryRef = 0; f.side = 0; f.lift = 0; f.airHeld = 0; f.jinkT = 1;
  return f;
}
function runDir(f, ux, uz, env, outward) {
  const rnd = env.rnd;
  let a = Math.atan2(ux, uz);
  if (!outward) a += (rnd() < 0.5 ? -1 : 1) * (0.35 + 0.95 * rnd());
  // surf: a fish in shallow water runs along the beach, not up it
  const dep = env.depthAt(f.x, f.z);
  if (dep < 1.6 && !outward) {
    const gx = env.depthAt(f.x + 1, f.z) - env.depthAt(f.x - 1, f.z), gz = env.depthAt(f.x, f.z + 1) - env.depthAt(f.x, f.z - 1);
    if (gx * gx + gz * gz > 1e-6) { const s = rnd() < 0.5 ? -1 : 1; a = Math.atan2(-gz * s, gx * s); }
  }
  for (let i = 0; i < 4; i++) {                       // avoid running aground
    const tx = f.x + Math.sin(a) * 4, tz = f.z + Math.cos(a) * 4;
    if (env.depthAt(tx, tz) > 0.6) break;
    a = i === 0 ? a + Math.PI : i === 1 ? Math.atan2(ux, uz) + 0.6 : Math.atan2(ux, uz) - 0.6;
  }
  f.rdx = Math.sin(a); f.rdz = Math.cos(a);
}
export function startJump(f, rnd) {
  f.jump = 0; f.jumpDur = 0.75 + 0.55 * f.k; f.jumpH = (0.9 + 2.1 * f.k) * (0.55 + 0.45 * f.stam) * (0.8 + 0.4 * rnd()); f.jumpHeld = false; f.jumps++;
}
const TERMINAL = { snap: 1, thrown: 1, pulled: 1, cut: 1, land: 1 };
/** One frame. env: { ox, oz, rnd, lineStrength, reelSpeed, depthAt(x,z), landR, drag?, jumper?, awayV?, maxLine?, cover? ('reef' | 'wreck' | 'kelp' | ''),
 *  coverDist? (m), landStam?, side? and lift? (the rod's angle, TUNE.rod; side is positive to the right seen from the angler), chafe? }. Returns '' or an event: tell, run, sound, cover, incover, turned, free, jump, splash, shake, circle, surge, rest,
 *  tired, notyet, and the endings land, snap (line parted), cut (frayed through in cover), thrown (slack line or a leap), pulled (the hook tore out). */
export function stepFight(f, held, dt, env) {
  const h = TUNE.step;
  f.acc = Math.min((f.acc ?? 0) + dt, 0.25);
  let ev = '';
  while (f.acc >= h - 1e-9) {
    f.acc -= h;
    const e = tick(f, held, h, env);
    if (e) { if (TERMINAL[e]) { f.acc = 0; return e; } if (!ev || e === 'jump' || (e !== 'shake' && e !== 'splash' && (ev === 'shake' || ev === 'splash'))) ev = e; }
  }
  return ev;
}
function tick(f, held, dt, env) {
  const P = f.P, k = f.k, rnd = env.rnd, maxLine = env.maxLine ?? FIGHT.maxLine, away = env.awayV > 0 ? env.awayV : 0;
  const LS = env.lineStrength * EASE.line, HK = EASE.hook;   // (EASE: the easier-fights helper; both 1 with it off)
  let ev = '';
  let dx = f.x - env.ox, dz = f.z - env.oz, d = Math.hypot(dx, dz);
  const ux = d > 1e-4 ? dx / d : 0, uz = d > 1e-4 ? dz / d : 1;
  const water = env.depthAt(f.x, f.z), hasCover = !!env.cover && P.cover > 0 && water > 1.5;
  f.pt -= dt; f.notYet -= dt; f.t += dt;
  // the rod: how far it is laid over against the fish's own heading (f.opp, -1 with it .. 1 against it), and how high it is held
  const RD = TUNE.rod, W = P.way;
  const lv = Math.max(-3.5, Math.min(3.5, ((env.lift || 0) - f.lift) * 9)); f.lift += lv * dt; const sv = Math.max(-4, Math.min(4, ((env.side || 0) - f.side) * 9)); f.side += sv * dt;   // a rod takes a moment to swing
  const side = f.side, lift = f.lift;
  const px = -uz, pz = ux;                                            // to the right, seen from the angler (forward is sin yaw, cos yaw with y up, so right of +z is -x)
  const across = f.phase === 'run' ? f.rdx * px + f.rdz * pz : f.face * 0.8;
  const opp = f.opp = f.inCover || f.jump >= 0 ? 0 : Math.max(-1, Math.min(1, -side * across * 1.25)), on = Math.max(0, opp);
  const weed = env.cover === 'kelp', WD = TUNE.weed, SK = TUNE.sulk;
  if (f.inCover) {
    // holed up: steady pressure may drag it out, slack lets it swim out, a tight line saws on the rock. In weed it is the other way about: nothing
    // there cuts, a steady heave tears it clear, and slack only lets it wind itself in deeper
    f.covT += dt;
    if (held) { f.covWait = 0; f.fray += dt * TUNE.frayRate * (P.twist ? TUNE.frayTwist : 1) * (weed ? WD[0] : 1) / LS; }
    else { f.covWait += dt; f.fray += dt * TUNE.frayRate * TUNE.frayIdle / LS; }
    if (f.fray >= 1) return 'cut';
    f.pryRef += (side - f.pryRef) * Math.min(1, dt / 0.9);
    if (held) f.pry += (TUNE.pryChance[0] + TUNE.pryChance[1] * (1 - k)) * (1 + RD.pry * Math.min(1, Math.abs(side - f.pryRef))) * (weed ? WD[1] : 1) * dt;
    const pry = f.pry >= 1;
    if (pry || f.covWait > f.covOut * (weed ? WD[2] : 1) || f.covT > f.covStay) {
      f.inCover = false; f.pry = 0; f.cov = pry ? 0 : 0.15; f.urge *= TUNE.coverAgain; f.phase = 'rest'; f.act = ''; f.pt = 1.2 + rnd(); f.stam = Math.max(0, f.stam - (pry ? 0.08 : 0.03));
      ev = 'free';
    }
  } else if (f.sulk > 0) {
    // down and sulking: a dead weight. Each heave, lift or swing loosens it; a steady strain only holds the two of you where you are
    f.sulkT += dt;
    if (f.T < 0.3) f.low = true; else if (held && f.low && f.T > 0.46) { f.low = false; f.sulk -= SK.heave; f.nudged = 1; }
    if (held && lv > 0.4) { f.sulk -= SK.lift * lv * dt; f.nudged = Math.max(f.nudged, 0.4); }
    if (held && Math.abs(sv) > 0.8) { f.sulk -= SK.swing * Math.abs(sv) * dt; f.nudged = Math.max(f.nudged, 0.4); }
    f.nudged = Math.max(0, f.nudged - dt * 0.7);
    if (f.nudged <= 0) { f.stam = Math.max(f.stam, Math.min(1, f.sulkAt + SK.back * k, f.stam + SK.breath * dt / f.tire)); }
    if (f.sulk <= 0 || f.sulkT > SK.stay[0] + SK.stay[1] * (k - SK.from)) {
      const moved = f.sulk <= 0; f.sulk = 0; f.act = ''; f.pt = moved ? 2.4 + 1.6 * rnd() : 0.2; if (moved) f.stam = Math.max(0, f.stam - SK.tire); ev = moved ? 'lifted' : '';
    }
  } else if (f.pt <= 0) {
    if (f.phase === 'rest') {
      if (f.stam > 0.08) {
        // what it does next: its first move is its signature; later it picks by its nature and how much it has left
        let act = 'run';
        if (hasCover && (f.first ? P.cover >= 0.9 : rnd() < P.cover * f.urge * (0.35 + 0.5 * f.stam))) act = 'cover';
        else if (water > 6 && (f.first ? P.sound >= 0.9 : rnd() < P.sound * (0.3 + 0.4 * f.stam))) act = 'sound';
        f.act = act; f.turn = 0;
        // big fish, and fish bolting for cover, sometimes go with almost no warning
        f.phase = 'tell'; f.pt = (k > 0.6 && rnd() < 0.25) || (act === 'cover' && P.cover >= 0.9) ? 0.22 : FIGHT.tell * (1.1 - 0.4 * k);
        runDir(f, ux, uz, env, false); ev = 'tell';
      } else f.pt = 1;
    } else if (f.phase === 'tell') {
      const len = Math.min(1.6, Math.max(0.6, P.run)) * (f.first ? TUNE.firstRun : 1);
      f.phase = 'run'; f.pt = (0.8 + 0.6 * rnd()) * (0.7 + 1.5 * k) * (0.45 + 0.55 * f.stam) * len;
      f.runPow = (0.4 + 0.6 * f.stam) * (0.85 + 0.15 * rnd());
      f.surge = TUNE.surge[f.first ? 1 : 0] * (0.35 + 0.65 * k) * f.runPow * P.run / LS;
      ev = f.act === 'run' || !f.act ? 'run' : f.act; f.rejump = TUNE.rejump;
      const pj = P.jump ?? (env.jumper ? 0.6 : 0);
      const across0 = f.rdx * px + f.rdz * pz; if (Math.abs(across0) > 0.15) f.face = Math.sign(across0);   // it goes on the way it was heading
      f.faceT = W.turn * (0.7 + 0.6 * rnd()); f.jinkT = 0.55 + 0.5 * rnd();
      if (pj > 0 && f.act !== 'sound' && f.act !== 'cover' && f.stam > 0.2 && rnd() < pj * (1 + RD.keepDown * lift) * (TUNE.jumpChance[0] + TUNE.jumpChance[1] * f.stam)) { startJump(f, rnd); ev = 'jump'; }
      f.first = false;
    } else {
      f.phase = 'rest'; f.act = ''; f.pt = (1.6 + 1.6 * rnd()) * (1.3 - 0.5 * k) * (1 + 0.8 * (1 - f.stam));
      ev = f.stam < FIGHT.tired ? 'tired' : 'rest';
      // a heavy one may stay down there
      if ((P.sulk ?? 0) > 0 && f.sulks < Math.ceil(SK.most * (k - SK.from) / 0.36) && k > SK.from && f.stam > 0.14 && water > 2 && !f.circling && rnd() < P.sulk * Math.min(1, (k - SK.from) / (SK.all - SK.from))) {
        f.sulk = 1; f.sulks++; f.sulkT = 0; f.sulkAt = f.stam; f.low = false; f.nudged = 0; f.act = 'sulk'; ev = 'sulk';
      }
    }
  }
  // the repeat jumpers leave the water again and again inside one run
  if (f.phase === 'run' && f.jump < 0 && f.act === 'run' && (P.jump ?? 0) >= 0.7 && f.stam > 0.25) {
    f.rejump -= dt;
    if (f.rejump <= 0) { f.rejump = TUNE.rejump * (0.8 + 0.6 * rnd()); if (rnd() < (0.55 * f.stam + 0.1) * (1 + RD.keepDown * lift)) { startJump(f, rnd); ev = 'jump'; } }
  }
  // a leap: holding hard while it is in the air can pull the hook out when it lands
  if (f.jump >= 0) {
    f.jump += dt; if (held && f.jump > TUNE.airGrace) { f.jumpHeld = true; f.airHeld += dt * (lift < 0 ? 1 + (1 - RD.bow[0]) * lift : 1 + (RD.bow[1] - 1) * lift); }
    if (f.jump >= f.jumpDur) {
      f.jump = -1;
      // every leap that is held hard costs the hook some of its hold; when that is gone, it is thrown
      if (f.airHeld > 0) { f.hook -= TUNE.jumpCost * (1.9 - f.hook) * Math.min(1.2, f.airHeld / (f.jumpDur - TUNE.airGrace)) * HK; f.airHeld = 0; if (f.hook <= TUNE.leapLoose) return 'thrown'; }
      f.hook -= 0.012 * (P.soft ? TUNE.hookSoft : 1) * HK;
      if (!ev) ev = 'splash';
    }
  }
  // head shakes between runs: a knock on the rod tip, and the moment a poor hook hold lets go
  if (f.phase !== 'run' && f.jump < 0 && !f.inCover && !(f.sulk > 0) && f.stam > FIGHT.tired * 0.5) {
    f.shake -= dt * (0.35 + 0.65 * Math.min(1.2, P.shake * 1.3));
    if (f.shake <= 0) {
      f.shake = TUNE.shakeGap[0] + TUNE.shakeGap[1] * rnd(); f.T += held ? 0.05 + 0.05 * P.shake : 0.03;
      f.hook -= (f.T < 0.25 ? TUNE.hookSlackShake : f.T > 0.85 ? TUNE.hookTightShake : TUNE.hookShake) * (P.soft ? TUNE.hookSoft : 1) * (0.5 + P.shake) * HK;
      if (f.hook < TUNE.hookLoose[0]) f.hook -= (TUNE.hookLoose[0] - f.hook) * TUNE.hookLoose[1] * (f.T < 0.25 ? 2 : 1) * (0.5 + P.shake) * HK;
      if (f.hook <= 0) return 'pulled';
      if (!ev) ev = 'shake';
    }
  }
  if (f.T > 0.8 && f.jump < 0) f.hook -= TUNE.hookTear[P.soft ? 1 : 0] * dt * HK;
  if (f.hook <= 0) return 'pulled';
  // circling under the boat late in the fight: line comes only on the near side of each circle
  let circ = 0;
  f.circling = P.circle && f.stam < 0.55 && d < 26 && f.phase === 'rest' && !f.inCover && f.jump < 0;
  if (f.circling) { if (f.circ === 0 && !ev) ev = 'circle'; f.circ += dt * 6.2832 / TUNE.circlePeriod; circ = Math.sin(f.circ); }
  // movement: a run carries the fish along its heading (or down); reeling pulls it straight in
  const L0 = Math.hypot(d, f.dep), steep = L0 > 0.5 ? f.dep / L0 : 0;
  const reelV = 2.6 * env.reelSpeed * (1 - 0.55 * k * f.stam) * (1 - 0.45 * steep) * (f.circling ? 0.25 + 0.75 * Math.max(0, circ) : 1);
  let outV = 0, inV = 0;
  if (f.inCover) { outV = 0; inV = 0; }
  else if (f.sulk > 0) f.dep = Math.min(Math.max(f.dep, water - 0.5), f.dep + 1.4 * dt);
  else if (f.phase === 'run') {
    let rs = (TUNE.runSpeed[0] + TUNE.runSpeed[1] * k) * f.runPow * (0.7 + 0.3 * P.run) * (P.weight ? 0.78 : 1);
    if (P.jet) rs *= Math.sin(f.t * 7) > 0 ? 1.6 : 0.3;
    const give = env.drag != null ? Math.min(TUNE.dragGive[3], Math.max(TUNE.dragGive[2], TUNE.dragGive[0] - env.drag * TUNE.dragGive[1])) : 0.3;
    outV = held ? rs * give * (1 - RD.hold * on) : rs;
    if (f.act === 'sound' && held) outV *= 1 - RD.lift * lift;
    // held over against it, the rod swings its head round; the darting kinds turn by themselves in the middle of a run
    if (held && on > 0) { const s = Math.sign(side) * RD.turn * (1 - 0.5 * k) * on * dt, x = f.rdx + px * s, z = f.rdz + pz * s, l = Math.hypot(x, z) || 1; f.rdx = x / l; f.rdz = z / l; }
    if (W.jink && f.act === 'run' && f.jump < 0) { f.jinkT -= dt; if (f.jinkT <= 0) { f.jinkT = 0.7 + 0.6 * rnd(); const a = f.rdx * ux + f.rdz * uz, b = f.rdx * px + f.rdz * pz; const nx = a * ux - b * px, nz = a * uz - b * pz; if (env.depthAt(f.x + nx * 3, f.z + nz * 3) > 0.6) { f.rdx = nx; f.rdz = nz; f.face = -f.face; } } }
  } else if (held) inV = reelV * (f.phase === 'tell' ? 0.5 : 1);
  else outV = 0.25 * f.stam;
  if (lv > 0.05 && held && !f.inCover && f.phase !== 'run' && f.jump < 0 && f.T > FIGHT.slackT) inV += (f.sulk > 0 ? 0.35 : 1) * lv * RD.pump * 0.5 * (0.35 + 0.65 * k);   // the pump: the lift itself brings the fish, reel or no reel
  f.outV = outV; f.inV = inV;
  if (outV > 0) {
    if (f.phase === 'run' && f.act === 'sound') {
      const maxDep = Math.max(0.6, Math.min(water - 0.6, TUNE.soundDepth[0] + TUNE.soundDepth[1] * k));
      f.dep = Math.min(maxDep, f.dep + outV * 0.85 * dt);
      const nx = f.x + f.rdx * outV * 0.25 * dt, nz = f.z + f.rdz * outV * 0.25 * dt;
      if (env.depthAt(nx, nz) > 0.25) { f.x = nx; f.z = nz; }
    } else {
      const mx = f.phase === 'rest' ? ux : f.rdx, mz = f.phase === 'rest' ? uz : f.rdz;
      const nx = f.x + mx * outV * dt, nz = f.z + mz * outV * dt;
      if (env.depthAt(nx, nz) > 0.25) { f.x = nx; f.z = nz; }
      else if (f.phase === 'run') runDir(f, ux, uz, env, true);
      if (f.phase === 'run' && f.act === 'cover') {
        f.dep = Math.min(Math.max(0.6, water - 0.4), f.dep + outV * 0.5 * dt);
        f.cov += outV * dt / (env.coverDist ?? TUNE.coverDist);
        if (f.cov >= 1) {
          f.cov = 1; f.inCover = true; f.covT = 0; f.covWait = 0; f.covOut = TUNE.slackOut[0] + (TUNE.slackOut[1] - TUNE.slackOut[0]) * rnd();
          f.covStay = TUNE.coverStay[0] + (TUNE.coverStay[1] - TUNE.coverStay[0]) * rnd(); f.phase = 'rest'; f.act = 'hole'; f.pt = 99; ev = 'incover';
        }
      }
    }
  }
  // between runs it swims across, first one way and then the other; side pressure holds it back and brings the turn sooner
  if (f.phase !== 'run' && !f.inCover && !(f.sulk > 0) && f.jump < 0 && !f.circling) {
    f.faceT -= dt * (1 + 0.8 * on * (held ? 1 : 0.3));
    if (f.faceT <= 0) { f.faceT = W.turn * (0.7 + 0.6 * rnd()); f.face = -f.face; }
    const s = f.face * W.across * (0.25 + 0.75 * f.stam) * Math.min(1, d / 6) * (1 - 0.5 * on) * dt, nx = f.x + px * s, nz = f.z + pz * s;
    if (env.depthAt(nx, nz) > 0.4) { f.x = nx; f.z = nz; } else f.face = -f.face;
  }
  if (f.circling) { const s = 1.4 * (0.4 + f.stam) * dt; const nx = f.x - uz * s, nz = f.z + ux * s; if (env.depthAt(nx, nz) > 0.6) { f.x = nx; f.z = nz; } }
  if (inV > 0) {
    const hs = inV * dt * (L0 > 0.5 ? d / L0 : 1), s = Math.min(hs, Math.max(0, d - 0.3)); f.x -= ux * s; f.z -= uz * s;
    f.dep = Math.max(0.3, f.dep - inV * dt * steep * 1.3 - (d < env.landR * 1.5 ? 1.5 * dt : 0));
    if (f.cov > 0) f.cov = Math.max(0, f.cov - 0.5 * inV * dt / (env.coverDist ?? TUNE.coverDist));   // every metre won back is a metre farther from its hole
  }
  if (f.phase !== 'run' && !f.inCover && !(f.sulk > 0)) f.dep = Math.max(0.3, f.dep - 0.6 * (1 - f.stam) * dt);   // a tired fish comes up
  if (f.dep > water - 0.2) f.dep = Math.max(0.3, water - 0.2);
  if (away > 0) { const s = Math.min(away * Math.min(1, f.T * 1.4) * 0.8 * dt, Math.max(0, d - 0.3)); f.x -= ux * s; f.z -= uz * s; }   // towed by the boat
  dx = f.x - env.ox; dz = f.z - env.oz; d = Math.hypot(dx, dz);
  let L = Math.hypot(d, f.dep);
  f.spool = L > maxLine;
  if (f.spool) { const dm = Math.sqrt(Math.max(1, maxLine * maxLine - f.dep * f.dep)); if (d > dm) { f.x = env.ox + dx / d * dm; f.z = env.oz + dz / d * dm; d = dm; } L = maxLine; }
  f.d = d; f.L = L;
  // tension
  const pull = (0.35 + 0.65 * k) * f.runPow * (P.weight ? 1.12 : 1) / LS;
  let tgt;
  if (f.inCover) tgt = held ? 0.72 : 0.12;
  else if (f.sulk > 0) tgt = held ? 0.56 + 0.12 * k + 0.02 * Math.sin(f.t * 5) : 0.24;   // (the rod doubled over, and slow heavy thumps)
  else if (f.jump >= 0) tgt = held ? 0.8 : 0.3;
  else if (f.phase === 'run') tgt = held ? 0.55 + 0.75 * pull : 0.32 + 0.38 * pull;
  else if (f.phase === 'tell') tgt = held ? 0.62 + 0.1 * k : 0.3;
  else tgt = held ? 0.4 + 0.18 * k * f.stam + 0.12 * steep * (0.5 + k) : 0.08 + 0.06 * f.stam;
  if (f.circling) tgt += 0.14 * Math.max(0, -circ) * (held ? 1 : 0.3);
  f.surge *= Math.exp(-5 * dt);
  if (held && f.phase === 'run' && f.jump < 0) tgt += f.surge * (1 - TUNE.rodCushion * (1 + RD.cushion * lift) * (1 - f.rod));
  if (held && on > 0 && f.phase === 'run' && f.jump < 0) tgt += RD.load * on;
  if (lv > 0.05 && held && !f.inCover && f.jump < 0) tgt += 0.06 * lv; else if (lv < -0.05 && !held && f.jump < 0) tgt = Math.max(0.05, tgt + 0.04 * lv);   // the lift loads the rod, dropping it lets the line fall slack
  f.towT = away > 2 ? (f.towT || 0) + dt : Math.max(0, (f.towT || 0) - 2 * dt);   // grace after a strike at speed, while the boat slows
  if (away > 1.5) tgt += 0.45 * Math.min(1.5, (away - 1.5) / 2) * (0.4 + 0.6 * k) * Math.min(1, Math.max(0.15, (f.towT - 6) / 8));
  if (f.spool) tgt += 0.45;
  if (env.drag != null && tgt > env.drag && !f.spool && !f.inCover) { f.slip = tgt - env.drag; tgt = env.drag + f.slip * TUNE.dragSlip; } else f.slip = 0;
  f.T += (tgt - f.T) * Math.min(1, dt * (tgt > f.T ? 7 : 5));
  f.rod += (Math.min(1, f.T / FIGHT.snapT) - f.rod) * Math.min(1, dt * 6);
  // turning a fish from cover: enough pressure, held long enough, swings its head
  if (f.phase === 'run' && f.act === 'cover') {
    if (held && f.T >= TUNE.turnT - RD.cover[1] * on) { f.turn += dt * (1 + (opp > 0 ? RD.cover[0] : 0.5) * opp); if (f.turn > TUNE.turnHold[0] + TUNE.turnHold[1] * k) { f.phase = 'rest'; f.act = ''; f.pt = 1 + rnd(); f.stam = Math.max(0, f.stam - 0.04); ev = 'turned'; } }
    else f.turn = Math.max(0, f.turn - dt * 0.5);
  }
  // stamina: pressure tires it, runs tire it more, a tighter line tires it faster
  const work = (f.phase === 'run' ? 1.6 : f.phase === 'tell' || held ? 1 : 0.2) * (0.6 + 0.6 * f.T) * (held ? 1 + (opp > 0 ? RD.work[0] : RD.work[1]) * opp : 1) * (1 - RD.breath * Math.min(1, Math.max(0, k - 0.62) * 2.6) * (1 - Math.min(1, on * 2.5)));
  if (env.chafe > 0 && f.T > 0.3) f.fray = Math.min(0.99, f.fray + dt * TUNE.chafe * env.chafe / LS);   // dragged under the hull
  const light = Math.min(1, Math.max(0, k - 0.6) * 4) * TUNE.wind * Math.min(1, Math.max(0, 0.56 - f.T) / 0.14);
  if (f.T >= FIGHT.slackT && !f.inCover && !(f.sulk > 0)) f.stam = Math.max(0, f.stam - work * (held ? 1 - light : 1) * dt / f.tire);
  if (f.T > 0.4) { const ov = Math.min(1.05, f.kg / (TUNE.over[0] * Math.pow(LS, 1.5)) - 1); if (ov > 0) { f.worn += dt * TUNE.over[1] * ov * Math.min(1, (f.T - 0.4) / 0.2); if (f.worn >= f.wornAt) return 'snap'; } }
  f.heldT = held ? f.heldT + dt : 0;
  if (f.heldT > TUNE.grip[0] && k > TUNE.grip[2]) { f.hook -= TUNE.grip[1] * Math.min(1, (k - TUNE.grip[2]) * 5) * dt * HK; if (f.hook <= 0) return 'pulled'; }
  // snap and slack (no slack count while it is in the air or in cover)
  if (f.T > FIGHT.snapT * (1 - TUNE.fraySnap * f.fray)) f.over += dt; else f.over = Math.max(0, f.over - dt * 2);
  if (f.T < FIGHT.slackT && f.jump < 0 && !f.inCover) f.slack += dt; else f.slack = Math.max(0, f.slack - dt * 2);
  if (f.over > FIGHT.snapHold * (1 - 0.4 * k) * EASE.snap) return f.inCover || f.fray > 0.5 ? 'cut' : 'snap';   // big fish break a tight line sooner; a frayed one is cut
  if (f.slack > FIGHT.slackHold * (0.7 + 0.4 * f.hook)) return 'thrown';
  // one more drive when it sees the boat or the net
  if (P.boat && !f.surged && f.jump < 0 && !f.inCover && d < env.landR * TUNE.surgeAt && f.stam > 0.1 && f.stam < 0.6 && k >= 0.3 && f.phase === 'rest') {
    f.surged = true; f.phase = 'tell'; f.act = 'run'; f.pt = 0.3; f.stam = Math.max(f.stam, 0.22); runDir(f, ux, uz, env, true); f.notYet = 4; return 'surge';
  }
  // landing: close in and up (or slid into the shallows) and tired; small fish come in any time
  if (f.jump < 0 && !f.inCover && ((d < env.landR && f.dep < 2.4) || (water < 0.2 && d < 8))) {
    const need = env.landStam ?? FIGHT.tired;
    if (f.stam <= need || (k < 0.3 && need >= FIGHT.tired)) return 'land';
    if (f.phase === 'rest' && f.notYet <= 0) { f.phase = 'tell'; f.act = 'run'; f.pt = FIGHT.tell; runDir(f, ux, uz, env, true); f.notYet = 4; return 'notyet'; }
  }
  return ev;
}

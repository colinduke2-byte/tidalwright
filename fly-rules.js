// Tidewright fly fishing: the rules and every number (Phase 6, agent fly). Pure module: no three.js, no DOM, safe to import
// from node (tests/fly/*.mjs, tests/econ/sim.mjs). fly.js draws it and runs it in the game.
//
// Fly fishing is a mode of the rod-and-line fishing (fishing.js): the same fight model (fight.js stepFight, profileOf, behaviourOf,
// ruleOf), the same species (species/*.js), the same catch log and release path (catch.js add / addReleased) and the same
// catch register (cooking.js, through the 'released' event). What it adds:
//   * the kit: a split-cane fly rod and brass reel (with backing), a dressed silk line and four flies, sold by Elowen at the
//     Gullhaven chandlery;
//   * wading: you fish standing in the water of the flats and the mouths of the Tangle Isles channels, up to your waist;
//   * the cast: false casts load the line (each one carries more), the release on the forward stroke shoots it, and the loop
//     unrolls and lays the fly down. Release timing decides how cleanly it lands and how far;
//   * sight fishing: bonefish, permit, redfish and black drum tail on the flat, tarpon roll, snook and needlefish cruise. A cast
//     that leads the fish is seen; one on its head, a line across its back, a heavy splash, false casting over it or wading at
//     it fast spooks it;
//   * the strip retrieve and the strip strike: short pulls make the fly dart; when the fish eats, hold the button to strip-strike;
//   * the fight: fight.js with fly tackle: a slow single-action reel, a light gut leader, the reel's drag, 27 m of fly line and
//     the backing behind it;
//   * landing by hand in the shallows: release-only and not-eaten species (tarpon) are measured and let go for the register,
//     the rest you may keep or let go.
//
// Every number is in FLY (the economy agent tunes the kit prices there; docs/PROGRESSION.md gives the flies: 50 for 2).
import { ruleOf, behaviourOf } from './fight.js';
import { onRegister } from './cooking.js';

export const FLY = {
  // ---- the kit, from Elowen's chandlery at Gullhaven. Rod: between the fibreglass rod (120) and the carbon rod (400) of the base
  //      kit (docs/PROGRESSION.md section 3); line: about a pack of good lures; flies: "fly 50 for 2" (PROGRESSION.md, tackle).
  kit: { rod: 300, line: 60, flyPack: 2, flyPrice: 50 },
  // ---- the rod and the casting stroke
  rod: { len: 2.75, fwd: 0.62, back: 1.92, rest: 0.95 },   // m; elevation of the rod (rad above the forward horizontal): forward stop, back stop, at rest
  // the camera backs off while you false cast (the high back cast is cropped by the close walking view); it eases out in `in` s and home in `out` s.
  // `zoom` is the walking-view zoom to reach (camera.js footZoom scale; a player already zoomed further out is left alone); `raw` the casting states.
  cam: { zoom: 2.2, in: 0.4, out: 1.3, raw: ['false', 'shoot', 'lay'] },
  tool: { label: 'Fly rod', sub: 'Split-cane' },   // what the tool slot of the hotbar reads while the fly rod is up (inventory-ui.js)
  stroke: 1.15,                                            // s for one back cast and one forward cast
  // phase of a stroke: 0 .. 0.5 the back cast, 0.5 .. 1 the forward cast. A release in `good` shoots a clean loop.
  timing: { good: [0.6, 0.86], early: 0.5 },
  line: {
    len: 27, backing: 90,                   // m of fly line, m of backing on the reel behind it
    start: 5,                               // m of line outside the tip when you start false casting
    gain: 2.8, carry: 19,                   // m each false cast adds, most a false cast holds in the air
    shoot: 0.42,                            // the shoot adds this share of the carried line
    minCast: 5,                             // m: a cast shorter than this is just a flick
    lay: 0.45,                              // s for the unrolled line to fall onto the water
  },
  // how each kind of release lands: splash (0 a whisper .. 1 a slap), distance (share of the reach) and the line it leaves
  release: {
    clean: { splash: 0.12, reach: 1, scatter: 0.03 },
    early: { splash: 0.35, reach: 0.8, scatter: 0.07 },     // let go too soon on the forward cast: a wide, weak loop
    late: { splash: 0.75, reach: 1, scatter: 0.05 },        // too late: the tip drops and the line slaps down
    pile: { splash: 0.6, reach: 0.35, scatter: 0.1 },       // let go on the back cast: it piles up in front of you
    over: 0.3,                                              // extra splash when the shoot is stretched to its limit
  },
  // ---- wading
  wade: { maxCast: 1.0, beach: 3, push: 1.5, pushR: 9, pushK: 0.6 },   // m of water at the angler above which the line drags (waist deep); m from the water's edge you can fish from the sand; m/s wading pace that pushes a bow wave; how far it carries; chance it spooks a fish in reach (times wary)
  // ---- seeing and spooking
  see: { tail: 7, cruise: 10, roll: 12 },   // m: how far a fish notices a fly, by how it shows
  spook: {
    hitR: 0.7,                              // a fly landing this close to the fish's head lands on it
    lineR: 0.6,                             // the line falling this close across the fish's back
    splashR: 6.5,                           // a splash of 1 spooks fish this far off (scaled by splash and wariness)
    falseR: 12, falseK: 0.06,               // false casting in view of a fish this close: chance a cast spooks it (times wary)
  },
  lead: { side: 1.5, far: 2.6, near: 0.3 },   // the fly must land within `side` m of the fish's path, between near and far times its best lead ahead
  // ---- the retrieve and the take
  strip: {
    len: 0.3,                               // m one strip moves the fly
    gap: [0.45, 1.7],                       // s between strips a fish likes (faster looks wrong, slower lets it lose interest unless the fly likes to sit)
    gain: 0.3,                              // interest a well-timed strip adds, times the fly's match
    fast: 0.12,                             // interest a hurried strip takes away
    fade: 0.16,                             // interest lost each second the fly sits, for a fly that should move (times 1 - still)
    give: 0.25,                             // a fish whose interest falls below this turns away
    seen: 0.35,                             // interest of a fish that has just seen a well-placed fly (times the lead quality)
    eatAt: 1,                               // it eats at this
  },
  take: { window: 0.85, sweet: [0.08, 0.55], hold: 0.2 },   // s the fly is in its mouth; part of it where a strike holds solidly; s the button must be held to be a strip strike
  // ---- the fight (fight.js) with fly tackle
  fight: { reel: 0.8, strength: 0.85, landR: 1.8, drag: 0.7 },   // single-action reel speed, gut leader strength (share of the rod's line), hand-landing reach (m), starting drag
  // ---- the fish of the flats: how they show and how wary they are
  spawn: { max: 3, every: [4, 9], near: 9, far: 24, life: [40, 80], mouthR: 25 },
  species: {
    bonefish:   { show: 'tail', w: 1.0, wary: 0.6, lead: 1.6, depth: [0.35, 1.3], speed: 0.45 },
    permit:     { show: 'tail', w: 0.4, wary: 0.92, lead: 1.1, depth: [0.6, 1.9], speed: 0.4 },
    redfish:    { show: 'tail', w: 0.7, wary: 0.35, lead: 0.9, depth: [0.35, 1.3], speed: 0.35 },
    blackdrum:  { show: 'tail', w: 0.35, wary: 0.3, lead: 0.8, depth: [0.5, 1.9], speed: 0.3 },
    tarpon:     { show: 'roll', w: 0.35, wary: 0.5, lead: 3, depth: [1.2, 2.5], speed: 0.9, mouth: 2, time: { dawn: 1.6, day: 0.6, dusk: 2.4, night: 0.3 } },
    snook:      { show: 'cruise', w: 0.4, wary: 0.6, lead: 1.5, depth: [0.4, 1.7], speed: 0.6, mouth: 3, time: { dawn: 1.3, day: 0.8, dusk: 1.6, night: 0.6 } },
    needlefish: { show: 'cruise', w: 0.45, wary: 0.3, lead: 1.2, depth: [0.3, 1.6], speed: 0.8, time: { dawn: 1, day: 1.2, dusk: 0.8, night: 0.2 } },
  },
  match: { target: 1, also: 0.55, other: 0.12 },   // how much a fish likes a fly made for it, one it also takes, any other
  // ---- income model (tests/econ/sim.mjs): a sight-fishing cycle
  econ: { cycleS: 150, hookShare: 0.45, landShare: 0.8, keepShare: 0.5 },   // s to find, stalk and cast to one fish; share of good casts that hook; share of hooked fish landed; share of keepable fish kept
};

// The flies: the four patterns of docs/drafts/phase6-animals-fishing.md D 15 to 18, with the fish each was tied for.
//   sink: how fast it settles (m/s); still: 0 it must keep moving .. 1 fish eat it sitting on the bottom.
export const FLIES = [
  { id: 'fly-shrimp', name: 'Thread shrimp fly', short: 'Shrimp fly', color: '#e8d8b0', targets: ['bonefish'], also: ['redfish', 'permit'], sink: 0.25, still: 0.35,
    desc: 'Pale thread legs trail behind a slim body that dips towards the sand between pulls. Tempts bonefish on shallow flats.' },
  { id: 'fly-crab', name: 'Wool crab fly', short: 'Crab fly', color: '#7a5a38', targets: ['permit'], also: ['redfish', 'bonefish', 'blackdrum'], sink: 0.35, still: 1,
    desc: 'A flat tuft of brown wool sinks slowly, its short fibres stirred by the tide. Tempts permit where sand meets seagrass on the flats.' },
  { id: 'fly-minnow', name: 'Sparse minnow fly', short: 'Minnow fly', color: '#f2f2ea', targets: ['tarpon', 'snook', 'needlefish'], also: ['redfish'], sink: 0.12, still: 0.05,
    desc: 'A few white fibres lie close on each pull and flare when the fly pauses. Tempts fish chasing fry across flooded flats.' },
  { id: 'fly-worm', name: 'Dark worm fly', short: 'Worm fly', color: '#4a3424', targets: ['blackdrum'], also: ['redfish', 'bonefish'], sink: 0.3, still: 0.6,
    desc: 'A narrow twist of brown wool bends and straightens just above the bottom. Tempts black drum in muddy channels along the edges of the flats.' },
];
export const FLY_BY = Object.fromEntries(FLIES.map((f) => [f.id, f]));
export const FLY_SPECIES = Object.keys(FLY.species);

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ------------------------------------------------------------------ the save (state.g.fly)
/** The fly kit record, in place, with defaults so old saves load: { v, rod, line, n: { flyId: count }, cur, landed, released, kept }. */
export function normalizeFly(g) {
  if (!g || typeof g !== 'object') g = {};
  g.v = 1; g.rod = !!g.rod; g.line = !!g.line;
  if (!g.n || typeof g.n !== 'object') g.n = {};
  for (const k of Object.keys(g.n)) if (!FLY_BY[k] || !(g.n[k] > 0)) delete g.n[k]; else g.n[k] = Math.floor(g.n[k]);
  if (!FLY_BY[g.cur] || !(g.n[g.cur] > 0)) g.cur = FLIES.find((f) => g.n[f.id] > 0)?.id ?? null;
  for (const k of ['landed', 'released', 'kept', 'casts', 'spooked']) g[k] = Number.isFinite(g[k]) ? g[k] | 0 : 0;
  return g;
}
/** Can this kit fish: rod, line and at least one fly. Returns '' or the reason in a sentence. */
export function kitReady(g) {
  if (!g || !g.rod) return 'You have no fly rod. Elowen sells one at the Gullhaven chandlery.';
  if (!g.line) return 'The fly rod has no line on it. Elowen sells a dressed silk line at the Gullhaven chandlery.';
  if (!g.cur) return 'You have no flies left. Elowen sells them at the Gullhaven chandlery.';
  return '';
}
/** The next fly in the box after the one on the line (null when there is no other). */
export function nextFly(g) {
  // no arrays made: it runs every frame for the E prompt and the fly chip
  const N = FLIES.length; let at = -1, own = 0;
  for (let i = 0; i < N; i++) if (g.n[FLIES[i].id] > 0) { own++; if (FLIES[i].id === g.cur) at = i; }
  if (own < 2) return null;
  for (let k = 1; k <= N; k++) { const f = FLIES[(at + k + N) % N]; if (g.n[f.id] > 0 && f.id !== g.cur) return f.id; }
  return null;
}

// ------------------------------------------------------------------ which fly for which fish
/** How much a species likes a fly: FLY.match.target for the fish it was tied for, .also for the others it takes, .other else. */
export function flyMatch(speciesId, flyId) {
  const f = FLY_BY[flyId]; if (!f) return 0;
  if (f.targets.includes(speciesId)) return FLY.match.target;
  if (f.also.includes(speciesId)) return FLY.match.also;
  return FLY.match.other;
}
/** The fly to tie on for a species (the one tied for it, else the best match). */
export function bestFlyFor(speciesId) {
  let best = null, bm = -1;
  for (const f of FLIES) { const m = flyMatch(speciesId, f.id); if (m > bm) { bm = m; best = f; } }
  return best;
}

// ------------------------------------------------------------------ the cast
/** Phase of the stroke (0 .. 1) at time t since false casting began. */
export const strokePhase = (t) => ((t / FLY.stroke) % 1 + 1) % 1;
/** Elevation of the rod (rad above the forward horizontal) through a stroke: up and back on the back cast, forward on the forward cast,
 *  with a short pause at each stop while the loop unrolls. */
export function rodElevation(u) {
  const { fwd, back } = FLY.rod;
  const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  if (u < 0.5) return fwd + (back - fwd) * ease((u - 0.02) / 0.3);          // the back cast: a quick lift, then the stop while the line goes out behind
  return back + (fwd - back) * ease((u - 0.52) / 0.3);                        // the forward cast
}
/** How far the loop has unrolled in the direction of the current stroke (0 at the start of the stroke .. 1 straight). */
export function loopProgress(u) { const s = u < 0.5 ? u / 0.5 : (u - 0.5) / 0.5; return clamp((s - 0.12) / 0.7, 0, 1); }
/** What a release at stroke phase u makes of the cast: { kind: clean | early | late | pile, splash, reach, scatter }. */
export function releaseKind(u) {
  const [a, b] = FLY.timing.good;
  const kind = u < FLY.timing.early ? 'pile' : u < a ? 'early' : u <= b ? 'clean' : 'late';
  return { kind, ...FLY.release[kind] };
}
/** Line carried after n false casts. */
export function carriedAfter(n) { return Math.min(FLY.line.carry, FLY.line.start + FLY.line.gain * Math.max(0, n)); }
/** How far a cast can reach with this much line carried (the shoot adds to it, never past the fly line). */
export function castReach(carried) { return Math.min(FLY.line.len, carried * (1 + FLY.line.shoot)); }
/** Where the fly goes for an aimed distance d with `carried` line in the air and a release at phase u.
 *  Returns { kind, dist (m), splash (0..1), scatter (m), short (bool: it fell short of the aim) }. */
export function presentCast(d, carried, u) {
  const R = releaseKind(u), reach = castReach(carried) * R.reach;
  const want = Math.max(FLY.line.minCast, d), dist = Math.min(want, reach);
  const stretch = d > 0 ? clamp((Math.min(d, castReach(carried)) / castReach(carried) - 0.85) / 0.15, 0, 1) : 0;   // shooting it all out costs a little control
  const splash = clamp(R.splash + (R.kind === 'pile' ? 0 : FLY.release.over * stretch), 0, 1);
  return { kind: R.kind, dist, splash, scatter: dist * R.scatter, short: dist < want - 0.5 };
}

// ------------------------------------------------------------------ spooking and the lead
// A fish: { x, z, hx, hz (unit heading), show ('tail' | 'cruise' | 'roll'), wary (0..1), lead (m) }.
/** Where a point sits in the fish's frame: { ahead (m along its heading), side (m off its path), dist }. */
export function fishFrame(f, x, z, out = {}) {
  const dx = x - f.x, dz = z - f.z;
  out.ahead = dx * f.hx + dz * f.hz; out.side = Math.abs(dx * f.hz - dz * f.hx); out.dist = Math.hypot(dx, dz);
  return out;
}
const _fr = {};
/** Distance from point (px, pz) to the segment a-b. */
export function segDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz;
  const t = L2 > 1e-9 ? clamp(((px - ax) * vx + (pz - az) * vz) / L2, 0, 1) : 0;
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}
/** How a fish takes a fly landing at (x, z) with this splash, the line running back to the angler at (ax, az).
 *  Returns { res, q }: res 'spooked' (on its head, or the splash), 'lined' (the line fell across it), 'seen' (it noticed and comes;
 *  q 0..1 how good the lead was), 'unseen' (too far, or behind it). */
export function judgeCast(f, x, z, splash, ax, az, out = { res: 'unseen', q: 0 }) {
  const S = FLY.spook, fr = fishFrame(f, x, z, _fr), wary = f.wary ?? 0.5;
  out.q = 0;
  if (fr.dist < S.hitR) { out.res = 'spooked'; return out; }
  // the line falls between the angler and the fly: across the fish if the fish is between them and close to the line
  const beyond = Math.hypot(x - ax, z - az) > Math.hypot(f.x - ax, f.z - az) - 0.3;
  if (beyond && segDist(f.x, f.z, ax, az, x, z) < S.lineR) { out.res = 'lined'; return out; }
  if (fr.dist < S.splashR * splash * (0.5 + wary)) { out.res = 'spooked'; return out; }
  const see = FLY.see[f.show] ?? FLY.see.tail;
  if (fr.dist > see || fr.ahead < -0.5) { out.res = 'unseen'; return out; }
  // the lead: on its path, far enough ahead not to land on it, near enough that it sees it come past
  const L = f.lead ?? 1.5, side = clamp(1 - fr.side / FLY.lead.side, 0, 1);
  const a = fr.ahead / L;
  const along = a < FLY.lead.near ? 0.35 : a <= 1 ? 0.6 + 0.4 * a : a <= FLY.lead.far ? 1 - 0.6 * (a - 1) / (FLY.lead.far - 1) : 0.2;
  out.q = clamp(side * along, 0, 1);
  // a tailing fish has its head down: it only sees what lands near its nose; a cruiser sees a fly well ahead
  if (f.show === 'tail' && fr.dist > see * 0.7) out.q *= 0.6;
  out.res = out.q > 0.12 ? 'seen' : 'unseen';
  return out;
}
/** Chance that one false cast spooks a fish that can see it (the angler at ax, az facing along hx, hz). */
export function falseCastSpook(f, ax, az, hx, hz) {
  const dx = f.x - ax, dz = f.z - az, d = Math.hypot(dx, dz);
  if (d > FLY.spook.falseR) return 0;
  const inFront = d > 1e-6 ? (dx * hx + dz * hz) / d : 1;   // the line flashes over the water in front of you
  const lowShow = f.show === 'tail' ? 0.6 : 1;               // head down, it sees less of the sky
  return FLY.spook.falseK * (f.wary ?? 0.5) * lowShow * clamp(0.3 + 0.7 * inFront, 0, 1) * (1 - d / FLY.spook.falseR * 0.5);
}
/** Chance per second that wading at `speed` m/s spooks a fish d metres off. */
export function wadeSpook(f, d, speed) {
  const W = FLY.wade;
  if (speed <= W.push || d > W.pushR) return 0;
  return W.pushK * (f.wary ?? 0.5) * clamp((speed - W.push) / 1.2, 0, 1) * (1 - d / W.pushR);
}

// ------------------------------------------------------------------ the retrieve
/** One strip (or none) on a following fish. I: interest; gap: s since the last strip; match: flyMatch; still: the fly's liking for
 *  sitting. Returns the new interest. A strip at a good gap adds, a hurried strip takes away, a long sit loses a fish that wants it
 *  moving (a crab fly may sit: permit eat it still). */
export function interestOnStrip(I, gap, match) {
  const [lo, hi] = FLY.strip.gap;
  if (gap < lo * 0.6) return I - FLY.strip.fast;
  if (gap < lo) return I + FLY.strip.gain * match * 0.4;
  if (gap <= hi) return I + FLY.strip.gain * match;
  return I + FLY.strip.gain * match * 0.6;   // a strip after a pause still catches its eye
}
/** Interest while the fly sits for dt seconds (s since the last strip). A fly that should move loses the fish; one fish may eat on the drop. */
export function interestSitting(I, sinceStrip, dt, match, still) {
  const hi = FLY.strip.gap[1];
  if (sinceStrip <= hi) return I + (still >= 0.9 && sinceStrip > 0.6 ? FLY.strip.gain * 0.5 * match * dt : 0);
  return I - FLY.strip.fade * (1 - still) * dt + (still >= 0.9 ? FLY.strip.gain * 0.35 * match * dt : 0);
}
/** The strip strike: the button pressed `t` s into the take and held `held` s. Returns 0 (missed) or the hook hold for fight.js (0.5 .. 1). */
export function strikeHold(t, held) {
  const T = FLY.take;
  if (t > T.window || held < T.hold) return 0;                // too late, or a quick twitch that pulls the fly out of its mouth
  if (t >= T.sweet[0] && t <= T.sweet[1]) return 1;
  return t < T.sweet[0] ? 0.55 : 0.7;
}

// ------------------------------------------------------------------ what happens to a landed fish
/** 'release': it is measured, photographed and let go (the data says release only, or it is not eaten: the register pays for it);
 *  'choice': you may keep it or let it go. */
export function flyRule(sp) {
  const id = typeof sp === 'string' ? sp : sp?.id;
  if (ruleOf(typeof sp === 'string' ? { id } : sp) !== 'keep') return 'release';
  if (onRegister(id)) return 'release';
  return 'choice';
}

// ------------------------------------------------------------------ the fish that show on a flat
/** Weight of a species showing at this hour (in-game) near a channel mouth (bool). */
export function showWeight(id, hour, mouth) {
  const S = FLY.species[id]; if (!S) return 0;
  const h = ((hour % 24) + 24) % 24, part = h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 17 ? 'day' : h >= 17 && h < 20.5 ? 'dusk' : 'night';
  let w = S.w * (S.time ? S.time[part] ?? 1 : part === 'night' ? 0.25 : 1);
  if (mouth && S.mouth) w *= S.mouth;
  return w;
}
/** Pick a species to show (rnd 0..1). Returns an id or null. */
export function pickShow(hour, mouth, rnd) {
  let W = 0; for (const id of FLY_SPECIES) W += showWeight(id, hour, mouth);
  if (!(W > 0)) return null;
  let r = rnd * W;
  for (const id of FLY_SPECIES) { r -= showWeight(id, hour, mouth); if (r <= 0) return id; }
  return FLY_SPECIES[FLY_SPECIES.length - 1];
}
/** Can the angler cast from here: water depth at the feet (m; 0 or less is dry land) and distance to the water (m). '' or the reason. */
export function standCheck(depth, toWater) {
  if (depth > FLY.wade.maxCast) return 'Too deep to cast. Wade back until the water is below your waist.';
  if (depth <= 0 && toWater > FLY.wade.beach) return 'Walk down to the water to fish with the fly.';
  return '';
}
/** For the encyclopedia and tests: the behaviour row's fight line for a fly fish. */
export const fightLine = (sp) => behaviourOf(sp).line;

// ------------------------------------------------------------------ income (tests/econ/sim.mjs)
/** Expected coins an hour of fly fishing on the flats, for a price table and a value function value(id) -> coins of a typical fish.
 *  Released fish pay only through the register (regPay(id) -> coins of a record, 0 if not a register species). */
export function flyIncome(value, regPay = () => 0, hour = 12) {
  const E = FLY.econ, perH = 3600 / E.cycleS * E.hookShare * E.landShare;
  let W = 0, coins = 0;
  for (const id of FLY_SPECIES) {
    const w = showWeight(id, hour, false); if (!(w > 0)) continue;
    W += w;
    coins += w * (flyRule(id) === 'release' ? regPay(id) : value(id) * E.keepShare);
  }
  return { fishPerH: perH, coinsPerH: W > 0 ? perH * coins / W : 0 };
}

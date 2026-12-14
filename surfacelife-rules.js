// Tidewright life at the surface (Phase 9, wave 2 G): the numbers and the pure rules for what a sailor sees from the deck.
// No three.js and no page: pelagic.js, ripples.js and birds.js read these, and tests/surface/rules.mjs checks them in node.
//
// What it adds to the sea (docs/SHOWCASE-REVIEW.md L7, L8, L9):
//   flying fish     bursts from the bow wave that fan out ahead of a boat under way, glide 25 to 75 m, some touch down and
//                   beat their tails on the water for a second glide; boobies at the bow dive on them
//   turtles         green turtles come up to breathe with the head out of the water and a ring on the sea, in open water
//                   and now also grazing the shallows near the islands
//   rays            southern stingrays resting and gliding over the sand in 1 to 6 m, spotted eagle rays cruising in ones,
//                   twos and threes, and now and then an eagle ray leaping clear of the water near the boat
//   tuna strikes    little tunny leaping out of the bait balls that the birds work
//   inshore fry     small fry close to the beaches, where brown pelicans plunge with laughing gulls round them
//   water rings     rings on the water where an animal breaks the surface, and round the legs of wading birds
//   cold water      the cold-water birds (puffin, guillemot, kittiwake, skua, albatross, gannet, great cormorant) only turn up
//                   in the cool green water of the Stillwater Rock kelp forest, never in the warm home sea
//
// Every number lives in SURFACE below, so it can be tuned in one place.

export const SURFACE = {
  // what the whole workstream may add to any view (docs/SHOWCASE-REVIEW.md, build plan G)
  budget: { tris: 15000, calls: 4 },

  // flying fish scared up by a boat under way (pelagic.js FLY)
  flying: {
    minSpeed: 3.2,          // m/s of boat speed before the bow scares any up
    minDepth: -8,           // m: only over water deeper than this
    every: [2.5, 7],        // s between bursts at 5 m/s (faster boat, more often)
    burst: [4, 9],          // fish in a burst
    ahead: [6, 24],         // m ahead of the bow where a burst comes up
    side: [2, 9],           // m off the boat's line
    fan: [0.3, 0.85],       // rad: each fish's heading turns away from the bow by this much
    speed: [12, 17],        // m/s in the air
    glide: [2.0, 4.2],      // s of the first glide
    height: [0.35, 1.2],    // m: top of the glide over the sea
    taxi: 0.35,             // share of fish that touch down and beat the tail for a second glide
    taxiT: [0.35, 0.7],     // s on the water, tail beating
    second: [0.45, 0.7],    // second glide, as a share of the first
    ringEvery: 0.11,        // s between rings while taxiing
  },

  // the shallows near the islands (pelagic.js shallow cells): what lives in a cell is fixed by its place
  shallow: {
    cell: 90,               // m
    r: 1,                   // cells each way round the focus (3 x 3: about as far as the animals are drawn)
    depth: [-9, -0.9],      // m of water a cell may have at its centre
    p: { turtle: 0.13, stingray: 0.13, eagleray: 0.09, fry: 0.09 },   // chance per cell, in this order
    stingDepth: -5.5,       // m: stingrays only in water shallower than this
    fryDepth: [-5, -1.6],   // m: inshore fry only in this depth band
    maxTurtles: 4,          // shallow turtles at once (the open-water ones have their own)
  },

  turtle: {
    every: [35, 85],        // s between breaths, open water (the shallow ones: every [20, 50])
    everyShallow: [20, 50],
    breathe: [4.5, 8],      // s at the surface
    dip: 0.13,              // m: the turtle's middle under the sea surface while it breathes, so the head is out
    pitch: 0.26,            // rad: nose up while breathing
    leash: 24,              // m: a shallow turtle stays this near its place
  },

  stingray: { glide: 0.45, rest: [6, 22], move: [5, 12], lift: 0.35, lie: 0.1 },   // m/s, s, s, m over the sand gliding, m lying

  eagleray: {
    group: [1, 3],          // rays cruising together
    speed: 1.1,             // m/s
    mid: 0.5,               // share of the water depth they cruise at (never deeper than 6 m, never shallower than 0.8 m)
    leash: 45,              // m
    leapEvery: [40, 130],   // s between leaps of one ray (only near the boat and by day)
    leapNear: 170,          // m from the camera
    rise: 2.2,              // s to come up from cruising depth to just under the surface
    leapT: [0.9, 1.3],      // s in the air
    leapH: [0.7, 1.6],      // m clear of the water
    leapV: 5.5,             // m/s across the water in the leap
  },

  tunny: {
    near: 420,              // m: tuna strike only at bait balls this near the camera
    strikeEvery: [0.8, 3.2],// s between leaps at one ball
    leapT: [0.45, 0.85],    // s in the air
    leapH: [0.3, 1.4],      // m
    leapV: [5, 9],          // m/s
  },

  fry: { n: 30, depth: -0.8, r: [0.6, 2.2] },   // a patch of fry: fish, metres under the surface, ring radius

  ripples: {
    cap: 128,               // rings alive at once (one draw call)
    ring: { life: 2.6, size: 1.6 },
    splash: { life: 1.3, size: 1.1 },
    wade: { life: 2.2, size: 0.7 },
    wadeEvery: [0.55, 3.5], // s between rings round a wading bird's legs: walking, standing still
    near: 260,              // m: rings farther than this from the camera are not made at all
  },

  piracy: { every: 8, reach: 90, chase: 7 },   // a working flock's frigatebird: how often (s) it looks for a booby coming up with a fish, how near, how long it chases
  // The cool water: the kelp forest round Stillwater Rock (atlas.js zone 'kelp'). Cold-water birds are only seen here.
  cold: { x: -4300, z: -1900, r: 950 },
  coldBirds: ['kittiwake', 'albatross', 'skua', 'gannet', 'cormorant', 'puffin', 'guillemot'],
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** A value inside [lo, hi] at u in 0..1. */
export const span = (r, u) => r[0] + (r[1] - r[0]) * u;

/** Inside the cool water of the Stillwater Rock kelp forest. */
export function isColdWater(x, z) { const C = SURFACE.cold; return (x - C.x) ** 2 + (z - C.z) ** 2 <= C.r * C.r; }

/** Height over the sea of a flying fish's glide at u (0 leaving the water, 1 back in), top h. A short steep climb, a long
 *  flat glide sinking a little, and a gentle drop at the end. */
export function glideY(u, h) {
  u = clamp(u, 0, 1);
  return h * sstep(0, 0.16, u) * (1 - 0.18 * u) * (1 - sstep(0.78, 1, u));
}
/** Pitch (rad, + nose down) of a flying fish at u, from the slope of glideY. */
export function glidePitch(u, h, len) {
  const e = 0.01, dy = glideY(Math.min(1, u + e), h) - glideY(Math.max(0, u - e), h);
  return clamp(-Math.atan2(dy, 2 * e * len), -0.6, 0.6);
}

/** A leap clear of the water: height at u (0 out, 1 back in) for top h, and the pitch (+ nose down) for horizontal speed v
 *  and time T in the air. */
export function leapY(u, h) { u = clamp(u, 0, 1); return 4 * h * u * (1 - u); }
export function leapPitch(u, h, v, T) { const vy = 4 * h * (1 - 2 * clamp(u, 0, 1)) / T; return clamp(-Math.atan2(vy, Math.max(0.5, v)), -1.1, 1.1); }

/** What lives in a shallow cell of seabed height gy, from the cell's own number h (0..1), or null. */
export function shallowKind(gy, h) {
  const S = SURFACE.shallow;
  if (!(gy < S.depth[1] && gy > S.depth[0])) return null;
  let acc = 0;
  acc += S.p.turtle; if (h < acc) return 'turtle';
  acc += S.p.stingray; if (h < acc) return gy > S.stingDepth ? 'stingray' : null;
  acc += S.p.eagleray; if (h < acc) return 'eagleray';
  acc += S.p.fry; if (h < acc) return gy < S.fryDepth[1] && gy > S.fryDepth[0] ? 'fry' : null;
  return null;
}

/** Cruising depth (y) of an eagle ray over a seabed at gy. */
export function eagleDepth(gy) { return clamp(gy * SURFACE.eagleray.mid, -6, -0.8); }

/** Where a turtle's middle sits while it breathes, for the sea surface at sea: the head out, the shell just awash. */
export function breathY(sea) { return sea - SURFACE.turtle.dip; }

/** Worst case triangles and draw calls the workstream adds, from the pools' caps and triangles per animal. */
export function worstCase(pools) {
  let tris = 0, calls = 0;
  for (const p of pools) { tris += p.cap * p.tris; calls += p.calls ?? 1; }
  return { tris, calls };
}

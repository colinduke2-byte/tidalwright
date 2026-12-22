// Tidewright: the wind as the land shapes it. The weather gives one wind for the whole sea (ocean.js windAt); near land it is not the
// same everywhere, and here is by how much:
//   lee        behind an island or a cliff the wind is light (down to WINDF.lee of it), out to eight or ten times the land's height
//   funnel     between two shores the wind is squeezed and blows harder; round the end of a headland a little harder too
//   cushion    close under a cliff the wind blows onto, it is a little lighter
//   bend       it turns to go round what stands ahead of it, and closes in again behind
// How: round a place the land is sounded once in WINDF.dirs directions: how high it stands above the sea for how far off it is (its
// slope as seen from there). That does not depend on the wind, so the places are kept (a grid of WINDF.cell metres, asked for as they are
// needed, a slice a frame) and any wind reads them. Out of reach of land every number is exactly 1 and 0. Pure of three.js.
//   const F = createWindField({ origin });   F.attach(world)
//   F.at(x, z, dir) -> { k, turn }   local place (m), the wind's direction (rad, blowing toward): its factor and its turn (rad)
//   F.update(dt, x, z, dir)          once a frame: sounds what was asked for, eases F.k and F.turn (the wind where the player is)
export const WINDF = {
  cell: 60, dirs: 16, dist: [30, 55, 90, 140, 210, 310, 450, 640],   // m
  sea: 0.6, canopy: 6,        // m: land counts above this; what grows and stands on it adds this much
  s0: 0.03, s1: 0.2,          // the slope where land starts to count, and where it counts in full
  lee: 0.5,                   // the least wind behind land, as a share
  funnel: 0.3, corner: 0.16, cushion: 0.15, ahead: 0.26, behind: 0.12,   // most a funnel and a corner add, a cliff ahead takes; most turn, rad
  ease: 1.5, keep: 4000,      // s: how fast the wind follows as you sail in and out; places kept
};
const TAU = Math.PI * 2, sm = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };
const N = WINDF.dirs, SIN = Array.from({ length: N }, (_, i) => Math.sin(i / N * TAU)), COS = Array.from({ length: N }, (_, i) => Math.cos(i / N * TAU));
const OPEN = new Float32Array(N);   // no land in reach
/** The slope of the land round (x, z) in every direction: ground(x, z) in m, the sea at 0. */
export function sound(ground, x, z, from = 0, to = N, r = null) {
  for (let i = from; i < to; i++) {
    let m = 0;
    for (const d of WINDF.dist) { const h = ground(x + SIN[i] * d, z + COS[i] * d); if (h > WINDF.sea) m = Math.max(m, (h + WINDF.canopy) / d); }
    if (m > 0) (r ||= new Float32Array(N))[i] = m;
  }
  return r;   // (null: no land in reach)
}
// how much the land in direction a (rad) counts, 0..1: a slope taken over about 45 degrees
const S4 = new Float64Array(N);
function side(a) {
  const u = ((a / TAU * N) % N + N) % N, i = Math.floor(u), f = u - i;
  return 0.25 * (1 - f) * S4[(i + N - 1) % N] + (0.25 + 0.25 * (1 - f)) * S4[i] + (0.25 + 0.25 * f) * S4[(i + 1) % N] + 0.25 * f * S4[(i + 2) % N];
}
/** What land of these slopes does to a wind blowing toward dir. */
export function shape(slopes, dir, out = { k: 1, turn: 0 }) {
  out.k = 1; out.turn = 0; if (!slopes || slopes === OPEN) return out;
  for (let i = 0; i < N; i++) S4[i] = sm(WINDF.s0, WINDF.s1, slopes[i]);
  const q = TAU / 8, up = side(dir + 4 * q), on = side(dir), l = side(dir + 2 * q), r = side(dir - 2 * q), free = (1 - up) * (1 - on), both = Math.min(l, r), one = Math.max(l, r) - both;
  out.k = (1 - (1 - WINDF.lee) * up) * (1 - WINDF.cushion * on * (1 - up)) * (1 + free * (WINDF.funnel * both + WINDF.corner * one));
  out.turn = WINDF.ahead * (side(dir - q) - side(dir + q)) + WINDF.behind * (side(dir + 3 * q) - side(dir - 3 * q));
  return out;
}
export function createWindField({ origin = { x: 0, z: 0 }, region = () => null } = {}) {
  const places = new Map(), want = new Set(), C = WINDF.cell; let world = null, land = null, mine = false, first = -1, job = null;
  const a = { k: 1, turn: 0 }, now = { k: 1, turn: 0 }, key = (i, j) => (i + 40000) * 100000 + (j + 40000), ground = (x, z) => world.groundAt(x, z);
  const get = (i, j) => { const n = key(i, j), p = places.get(n); if (p === undefined) { if (mine) { if (first < 0) first = n; } else if (want.size < 96) want.add(n); } return p; };
  const forget = () => { places.clear(); want.clear(); job = null; first = -1; };
  const keep = (n, r) => { if (places.size > WINDF.keep) for (const k of places.keys()) { places.delete(k); if (places.size < WINDF.keep * 0.8) break; } places.set(n, r || OPEN); };
  const px = (n) => (Math.floor(n / 100000) - 40000) * C - origin.x, pz = (n) => (n % 100000 - 40000) * C - origin.z;
  function slice() {   // two directions of one place: where the player is before anything else
    if (!job) { let n = first; if (n < 0) for (n of want) break; if (n < 0) return; want.delete(n); if (places.has(n)) return; job = { n, i: 0, r: null }; }
    job.r = sound(ground, px(job.n), pz(job.n), job.i, job.i + 2, job.r); job.i += 2;
    if (job.i >= N) { keep(job.n, job.r); job = null; }
  }
  const F = {
    /** The land at the one place nearest (x, z): the factor alone (a cat's-paw's cell). 1 until it has been sounded. */
    near(x, z, dir) { if (!world) return 1; const p = get(Math.round((x + origin.x) / C), Math.round((z + origin.z) / C)); return p === undefined || p === OPEN ? 1 : shape(p, dir, a).k; },
    k: 1, turn: 0, get size() { return places.size; },
    attach(w) { if (w === world || !w || !w.groundAt) return; world = w; forget(); },
    /** Sound the places round (x, z) now (a start, a test); nothing is asked of a sea without a world. */
    fill(x, z) { if (!world) return; const i = Math.floor((x + origin.x) / C), j = Math.floor((z + origin.z) / C); for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) { const n = key(i + b, j + c); if (!places.has(n)) keep(n, sound(ground, px(n), pz(n))); } },
    at(x, z, dir, out = { k: 1, turn: 0 }) {
      out.k = 1; out.turn = 0; if (!world) return out;
      const u = (x + origin.x) / C, v = (z + origin.z) / C, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
      let k = 0, t = 0, n = 0, any = false;
      for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) {
        const p = get(i + b, j + c); if (p === undefined) continue;
        const w = (b ? f : 1 - f) * (c ? g : 1 - g); n += w; if (p === OPEN) { k += w; continue; }
        any = true; shape(p, dir, a); k += w * a.k; t += w * a.turn;
      }
      if (any && n > 1e-6) { out.k = k / n; out.turn = t / n; }
      return out;
    },
    update(dt, x, z, dir) {
      const r = region(); if (r !== land) { land = r; forget(); }   // (other land)
      if (!world) return F;
      const jump = !(dt >= 0 && dt < 1); if (jump) F.fill(x, z);
      mine = true; first = -1; F.at(x, z, dir, now); mine = false;
      if (jump) { F.k = now.k; F.turn = now.turn; }
      else if (F.k !== now.k || F.turn !== now.turn) {
        const e = Math.min(1, dt / WINDF.ease); F.k += (now.k - F.k) * e; F.turn += (now.turn - F.turn) * e;
        if (now.k === 1 && now.turn === 0 && Math.abs(F.k - 1) < 1e-4 && Math.abs(F.turn) < 1e-4) { F.k = 1; F.turn = 0; }   // clear of the land: exactly the weather's wind
      }
      slice();
      return F;
    },
  };
  return F;
}

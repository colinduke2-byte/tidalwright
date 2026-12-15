// Tidewright trailer mode: the set camera moves as a small data table, and the plain maths that plays them (docs/PHASE10.md,
// wave 3). No DOM and no game state here, so node can test it (tests/store/store-node.mjs). trailer.js puts the camera there.
//
// Positions are in the boat's own frame, in metres at the sloop's size: x to port, y up, z to the bow. They are scaled by the
// boat's size (cam.boatScale), so the same table frames a dinghy and the barque. Each move runs `secs` seconds, eases in and
// out (the camera is still at both ends, so the moves can be cut together in an editor), and the next move cuts in.
//
// A move is one of:
//   { id, secs, fov: [from, to], from: { p: [x,y,z], at: [x,y,z] }, to: { p, at } }                a straight run
//   { id, secs, fov, orbit: { r, a0, a1, y0, y1 }, at: [x,y,z] | { from, to } }                    an arc round the boat (angle 0 is the bow, radians, + to port)
// `at` is the point the lens looks at. Add a line to change the trailer; nothing else needs to change.

export const MOVES = [
  { id: 'quarter-sweep', secs: 10, fov: [42, 38], orbit: { r: 17, a0: 2.7, a1: 0.7, y0: 4.2, y1: 2.8 }, at: [0, 3.2, 0] },
  { id: 'wake-low', secs: 8, fov: [58, 50], from: { p: [-7, 0.9, -15], at: [0, 1.7, -2] }, to: { p: [-7, 0.9, 14], at: [0, 2.2, 4] } },
  { id: 'bow-rise', secs: 7, fov: [52, 46], from: { p: [1.5, 1.1, 11], at: [0, 2.4, 1] }, to: { p: [2, 6.5, 13], at: [0, 3, -1] } },
  { id: 'masthead-pass', secs: 8, fov: [46, 44], from: { p: [-4, 1.8, -5], at: [0, 6.5, 2] }, to: { p: [-5, 11, -6], at: [0, 4.5, 4] } },
  { id: 'helm-drift', secs: 8, fov: [62, 58], from: { p: [0.5, 2.1, -3], at: [0, 1.8, 14] }, to: { p: [-0.5, 2.2, -3], at: [3, 2, 14] } },
  { id: 'high-above', secs: 10, fov: [40, 40], from: { p: [0, 42, -42], at: [0, 0, 4] }, to: { p: [32, 26, 30], at: [0, 0, 0] } },
];
export const TRAILER = { startDelay: 2.5, loop: true, minAboveSea: 0.4 };

/** Smooth start and stop: 0 to 1 with zero speed at both ends (smootherstep). */
export const ease = (u) => { const t = Math.min(1, Math.max(0, u)); return t * t * t * (t * (t * 6 - 15) + 10); };
const lerp = (a, b, u) => a + (b - a) * u;
const lerp3 = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];

/** The camera in the boat's frame at progress u (0..1, already eased) of a move: { p, at, fov }. */
export function poseAt(move, u) {
  const fov = lerp(move.fov[0], move.fov[1], u);
  if (move.orbit) {
    const o = move.orbit, a = lerp(o.a0, o.a1, u);
    const at = Array.isArray(move.at) ? move.at : lerp3(move.at.from, move.at.to, u);
    return { p: [o.r * Math.sin(a), lerp(o.y0, o.y1, u), o.r * Math.cos(a)], at, fov };
  }
  return { p: lerp3(move.from.p, move.to.p, u), at: lerp3(move.from.at, move.to.at, u), fov };
}

/** A point in the boat's frame as a world point: the boat at (bx, by, bz) with heading h, scaled by k. +z is the bow, +x to port. */
export function toWorld(v, { x, y, z, h }, k = 1) {
  const c = Math.cos(h), s = Math.sin(h);
  return [x + (v[0] * c + v[2] * s) * k, y + v[1] * k, z + (-v[0] * s + v[2] * c) * k];
}

/** Total length of the list in seconds. */
export const totalSecs = (moves = MOVES) => moves.reduce((a, m) => a + m.secs, 0);

/**
 * The player of the table. step(dt) moves on by dt seconds and returns { index, move, u, pose, wait, ended } where `pose`
 * is null while waiting for the start delay. With loop on it starts over after the last move; with it off `ended` is true.
 */
export function createSequence({ moves = MOVES, delay = TRAILER.startDelay, loop = TRAILER.loop } = {}) {
  let i = 0, t = 0, wait = delay, ended = false;
  const api = {
    get index() { return i; }, get ended() { return ended; },
    restart() { i = 0; t = 0; wait = delay; ended = false; },
    step(dt) {
      if (ended) return { index: i, move: moves[i], u: 1, pose: poseAt(moves[i], 1), wait: false, ended: true };
      if (wait > 0) { wait -= dt; if (wait > 0) return { index: 0, move: moves[0], u: 0, pose: null, wait: true, ended: false }; dt = -wait; wait = 0; }
      t += dt;
      while (t >= moves[i].secs) {
        t -= moves[i].secs;
        if (i + 1 < moves.length) i++;
        else if (loop) i = 0;
        else { ended = true; t = 0; return { index: i, move: moves[i], u: 1, pose: poseAt(moves[i], 1), wait: false, ended: true }; }
      }
      const u = ease(t / moves[i].secs);
      return { index: i, move: moves[i], u, pose: poseAt(moves[i], u), wait: false, ended: false };
    },
  };
  return api;
}

/** Whether the page asks for trailer mode (?trailer=1). Hidden: it is in no menu. */
export const trailerWanted = (search = '') => new URLSearchParams(search).get('trailer') === '1';

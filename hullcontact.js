// Tidewright: hulls against hulls (the sailing pass, 22 December 2026). Other boats are solid: the player's boat meets their sides, is
// pushed off, turned by where she was touched, and slides along. Pure of three.js and of the page; damage.js runs it every frame and
// turns the harder touches into wear and words. Never a trap and never a launch:
//   - the push out of an overlap is slow (TOUCH.ease) however deep the overlap is, and it never puts her on the ground;
//   - a touch takes away the speed INTO the other hull and gives back little (TOUCH.bounce); the speed along it stays;
//   - nose on to a side, she is turned along it, so the sails can always carry her away.
//
// Shapes are lying in the water: { x, z, h, z0, z1, half(z) } (origin, heading, stations from z0 aft to z1 forward, half breadth there),
// or a circle { x, z, r } (ice). The player's boat is me = { x, z, h, z0, z1, half, cz, mass, ama }: cz is the middle she turns about, ama a
// float to port (0: none).
export const TOUCH = {
  stations: 13,        // points along each hull that are tried against the other
  ease: 0.9,           // m/s: how fast an overlap is eased apart on top of the closing speed (up to three times that when it is deep: a gale)
  bounce: 0.12,        // of the closing speed given back by a hard touch (bounceAt[1] m/s and over); a soft one (under bounceAt[0]) just stops her
  bounceAt: [0.7, 2],
  rub: 0.12,           // how hard the sides drag along each other, times the push
  along: 0.6,          // rad/s^2: nose on, she is turned along the other side ...
  alongMax: 0.2,       // rad/s: ... no faster than this (half of it for a ship of 30 m and more)
  fend: 8, fendYaw: 0.16, fendV: 1.2,   // s, rad/s, m/s: after a touch, while she has less way than this, her people bear her bow off the way the helm says
  turnMax: 0.5,        // rad/s: the most turn one touch may leave her with (less for a ship)
  back: 1.2,           // m/s: the most sternway a touch may leave her with
  sunk: 0.9,           // m: an overlap deeper than this is no touch at a side but one boat in the other
  give: 1.5,           // m/s: the fastest another boat is pushed, unless I come on faster myself
};
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const H = { pen: 0, nx: 0, nz: 0, px: 0, pz: 0 };   // the deepest touch: how deep, the way out for me, and where

/** The point (x, z) with radius r against a lying hull: depth, and the way out for the point, into o { pen, nx, nz }. */
export function pointInHull(S, x, z, r, o) {
  const s = Math.sin(S.h), c = Math.cos(S.h), dx = x - S.x, dz = z - S.z, u = dx * s + dz * c, v = dx * c - dz * s;   // along, to port
  o.pen = 0;
  if (u < S.z0 - r || u > S.z1 + r) return o;
  const k = clamp(u, S.z0, S.z1), b = S.half(k), sg = v >= 0 ? 1 : -1;
  // the side's slant there: the way out leans forward at the bow and aft at the stern
  const e = 0.05 * (S.z1 - S.z0), k0 = Math.max(S.z0, k - e), k1 = Math.min(S.z1, k + e), sl = clamp((S.half(k1) - S.half(k0)) / Math.max(1e-3, k1 - k0), -2, 2);
  let nu = -sl, nv = sg; const n = Math.hypot(nu, nv); nu /= n; nv /= n;
  let pen = (b - Math.abs(v)) / n + r;
  const over = u > S.z1 ? u - S.z1 : u < S.z0 ? S.z0 - u : 0;
  if (over > 0) {   // past an end: out from the end's own edge
    const w = v - clamp(v, -b, b), d = Math.hypot(over, w); pen = r - d;
    if (d > 1e-6) { nu = (u > S.z1 ? over : -over) / d; nv = w / d; } else { nu = u > S.z1 ? 1 : -1; nv = 0; }
  } else {
    const end = Math.min(u - S.z0, S.z1 - u) + r;                    // (a square stern: the short way may be out over the end)
    if (end < pen) { pen = end; nu = u - S.z0 < S.z1 - u ? -1 : 1; nv = 0; }
  }
  if (!(pen > 0)) return o;
  o.pen = pen; o.nx = nu * s + nv * c; o.nz = nu * c - nv * s;
  return o;
}
const P = { pen: 0, nx: 0, nz: 0 };
/** The deepest touch between me and another shape, or null. The result is reused: read it before the next call. */
export function touch(me, o) {
  H.pen = 0;
  const N = TOUCH.stations, s = Math.sin(me.h), c = Math.cos(me.h), L = me.z1 - me.z0;
  const reach = Math.hypot(me.x + s * (me.z0 + me.z1) / 2 - o.x, me.z + c * (me.z0 + me.z1) / 2 - o.z);
  const other = o.r != null && !o.half ? o.r : Math.max(Math.abs(o.z0), Math.abs(o.z1)) + 1;
  if (reach > L / 2 + other + 3 + (me.ama || 0)) return null;
  const take = (x, z, sg) => { if (P.pen > H.pen) { H.pen = P.pen; H.nx = P.nx * sg; H.nz = P.nz * sg; H.px = x; H.pz = z; } };
  if (!o.half) {   // a circle: its middle against my hull
    pointInHull(me, o.x, o.z, o.r, P);
    if (P.pen > 0) take(o.x - P.nx * (o.r - P.pen), o.z - P.nz * (o.r - P.pen), -1);
    if (me.ama) { const ax = me.x + c * me.ama, az = me.z - s * me.ama, dx = ax - o.x, dz = az - o.z, d = Math.hypot(dx, dz) || 1; P.pen = o.r + 0.2 - d; P.nx = dx / d; P.nz = dz / d; take(ax, az, 1); }
    return H.pen > 0 ? H : null;
  }
  for (let i = 0; i < N; i++) {   // my middle line and breadth against her
    const u = me.z0 + L * i / (N - 1), x = me.x + s * u, z = me.z + c * u; pointInHull(o, x, z, me.half(u), P); take(x - P.nx * me.half(u), z - P.nz * me.half(u), 1);
  }
  if (me.ama) for (const u of [-1.4, 0.7, 2.8]) { const x = me.x + s * u + c * me.ama, z = me.z + c * u - s * me.ama; pointInHull(o, x, z, 0.2, P); take(x, z, 1); }
  const os = Math.sin(o.h), oc = Math.cos(o.h), oL = o.z1 - o.z0;
  for (let i = 0; i < N; i++) {   // and hers against me
    const u = o.z0 + oL * i / (N - 1), x = o.x + os * u, z = o.z + oc * u; pointInHull(me, x, z, o.half(u), P); take(x, z, -1);
  }
  if (H.pen > TOUCH.sunk) {
    // One lies right in the other (put down there, or run on to in one frame): the deepest place jumps from side to side and she would tremble
    // there for good. Out, then, by one way that does not change its mind: off the longer one's middle line, on the side my middle is, no turning.
    const long = oL >= L, ls = long ? os : s, lc = long ? oc : c, mx = me.x + s * (me.z0 + me.z1) / 2, mz = me.z + c * (me.z0 + me.z1) / 2, hx = o.x + os * (o.z0 + o.z1) / 2, hz = o.z + oc * (o.z0 + o.z1) / 2;
    const side = (mx - hx) * lc - (mz - hz) * ls >= 0 ? 1 : -1; H.nx = lc * side; H.nz = -ls * side; H.px = me.x + s * me.cz; H.pz = me.z + c * me.cz;
  }
  return H.pen > 0 ? H : null;
}
/**
 * What a touch does to me. m = { v, lee, yaw } my speed along my heading, to port, and my turn; T a touch; ov = { x, z } the other's own
 * speed over the ground; helm: -1..1, the rudder (nose on, she turns the way it says); give: 0 the other does not move .. 1 she weighs nothing. Changes m, and returns
 * { closing, rub, dx, dz, ox, oz }: the closing speed and the speed along her side before it, how far I move this step, and how far she does.
 */
const R = { closing: 0, rub: 0, dx: 0, dz: 0, ox: 0, oz: 0, turned: 0 };
export function answer(me, m, T, ov, give, dt, helm = 0) {
  const s = Math.sin(me.h), c = Math.cos(me.h), mx = me.x + s * me.cz, mz = me.z + c * me.cz;
  const rx = T.px - mx, rz = T.pz - mz, a = rx * s + rz * c, b = rx * c - rz * s;               // the touch from my middle: ahead, to port
  const nf = T.nx * s + T.nz * c, nl = T.nx * c - T.nz * s, of = ov.x * s + ov.z * c, ol = ov.x * c - ov.z * s;
  const arm = a * nl - b * nf, L = me.z1 - me.z0, kk = 0.07 * L * L;                            // her turning weight, as a length squared
  const vf = m.v - m.yaw * b - of, vl = m.lee + m.yaw * a - ol, vn = vf * nf + vl * nl;          // my side's speed there against hers, out along n
  const yaw0 = m.yaw;
  R.closing = Math.max(0, -vn); R.rub = Math.abs(vf * -nl + vl * nf); R.ox = R.oz = 0;
  if (vn < 0) {
    const J = -vn * (1 + TOUCH.bounce * clamp((-vn - TOUCH.bounceAt[0]) / (TOUCH.bounceAt[1] - TOUCH.bounceAt[0]), 0, 1)) * (1 - give) / (1 + arm * arm / kk), v0 = m.v, y0 = m.yaw;
    const vt = vf * -nl + vl * nf, F = -Math.sign(vt) * Math.min(TOUCH.rub * J, Math.abs(vt));
    m.v += J * nf - F * nl; m.lee += J * nl + F * nf; m.yaw += J * arm / kk;
    if (m.v < -TOUCH.back && v0 >= -TOUCH.back) m.v = -TOUCH.back;
    if (R.closing < TOUCH.bounceAt[0] && m.v * v0 <= 0 && v0 >= 0 && of > -0.05) m.v = 0;     // a soft touch on a thing that lies still stops her, no more
    const tm = TOUCH.turnMax * clamp(15 / L, 0.3, 1); m.yaw = clamp(m.yaw, Math.min(y0, -tm), Math.max(y0, tm));
  }
  // nose on, her bow falls off along the side: the shorter way, or the way her helm says when she is near square to it
  // (no touch takes that turn from her again: square to a face, both bows of a catamaran would hold each other)
  if (nf < -0.35 && a > 0) {
    const way = Math.abs(helm) > 0.3 && Math.abs(nl) < 0.6 ? Math.sign(helm) : nl >= 0 ? 1 : -1, most = TOUCH.alongMax * clamp(15 / L, 0.5, 1), had = Math.min(most, yaw0 * way);
    m.yaw = way * Math.max(m.yaw * way, had, Math.min(most, m.yaw * way + TOUCH.along * dt));
  }
  else if (Math.abs(helm) > 0.3 && a > 0 && Math.abs(m.v) < 1.5) {   // her bow lies against it: her helm still turns her, the push off makes the room
    const way = Math.sign(helm), had = Math.min(TOUCH.alongMax * clamp(15 / L, 0.5, 1), yaw0 * way); if (m.yaw * way < had) m.yaw = way * had;
  }
  // (a boat that gives way moves only as I shove her, so her speed is my own work: it does not count as getting out of my way, or a ship would run over her)
  const shove = give > 0 ? Math.max(0, -((m.v - m.yaw * b) * nf + (m.lee + m.yaw * a) * nl)) : 0;
  const out = Math.min(T.pen, (Math.max(R.closing, shove) + TOUCH.ease * clamp(1 + 2 * (T.pen - 0.6), 1, 3)) * dt), g = Math.min(out * give, Math.max(TOUCH.give, shove) * dt);
  R.dx = T.nx * (out - g); R.dz = T.nz * (out - g); R.ox = -T.nx * g; R.oz = -T.nz * g;
  return R;
}
/** A hull's half breadth at any station from the table ship.js hullMaskProfile fills: P { z0, z1, data }, n stations of four numbers. */
export const halfOf = (Q, n) => (z) => { const u = clamp((z - Q.z0) / (Q.z1 - Q.z0), 0, 1) * (n - 1), i = Math.min(n - 2, Math.floor(u)), f = u - i; return Q.data[i * 4] * (1 - f) + Q.data[i * 4 + 4] * f; };

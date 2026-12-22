// Tidewright: what the ground does to a hull (ocean.js asks it in place of the old bounce, which threw every boat back at 35 % of her speed).
// The keel ploughs into soft ground and is held by it: the further in, the harder. Stone stops her short. The swell lifts her weight off it,
// so a boat that sits on a bank works free as the waves come; the helm pushes her off; a small open boat run up a beach stays there.
//   bottomOf(groundAt, x, z, kind)          which ground it is: by its slope, and what the map says of it ('mud', 'gravel', 'rock')
//   sound(out, groundAt, wall, TU, x, z, fx, fz, v)   how far over her draught the ground stands under her, at the end she moves toward
//   press(c, M, over, v, lee, dt, small, asked)       one step on it: c { v, lee, slide, hard, q }
// Pure: no state but what the caller keeps.
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), G = 9.81;
/** give: m the keel goes in before it holds her fast; mu: how hard it drags with all her weight on it; plough: 1/s, thick stuff; rest: the share
 *  of her speed a hard stop gives back; keep: how much of a sideways slide it leaves her in a second; beach: a small boat may lie on it. */
export const BOTTOM = {
  sand: { give: 0.34, mu: 0.42, plough: 0.5, rest: 0, keep: 0.45, beach: true },
  mud: { give: 0.46, mu: 0.34, plough: 1.5, rest: 0, keep: 0.25, beach: true },
  gravel: { give: 0.2, mu: 0.5, plough: 0.4, rest: 0.05, keep: 0.35, beach: true },
  rock: { give: 0.05, mu: 0.5, plough: 0, rest: 0.12, keep: 0.3, beach: false },
};
export const SMALL = 0.35;   // m: a boat that floats in this little water is one you run up a beach (the dinghy, the skiff, the outrigger)
export function bottomOf(groundAt, x, z, kind = '') {
  const e = 1.5, gx = groundAt(x + e, z) - groundAt(x - e, z), gz = groundAt(x, z + e) - groundAt(x, z - e), s = Math.hypot(gx, gz) / (2 * e);
  if (kind === 'rock' || s > 0.6) return BOTTOM.rock;
  return BOTTOM[kind] || (s > 0.42 ? BOTTOM.gravel : BOTTOM.sand);
}
/** out: { over (m, <= 0: afloat), end (1 her bow, -1 her stern), side (a catamaran on one hull: +1 port, -1 starboard), x, z }. Going one way she feels only the ground on that side: she backs off what her bow has met. */
export function sound(out, groundAt, wall, TU, x, z, fx, fz, v) {
  out.over = -1e9; out.end = 0; out.side = 0; const tw = TU.twin || 0; let a = -1e9, b = -1e9;
  for (const o of TU.probes) for (let sd = tw ? -1 : 0; sd <= 1; sd += 2) {
    if (o * v < 0) continue; const px = x + fx * o + fz * sd * tw, pz = z + fz * o - fx * sd * tw, g = groundAt(px, pz); if (g > wall) continue;   // (what stands out of the water she has met already: meetWall)
    const over = g + TU.ground; if (sd > 0) a = Math.max(a, over); else if (sd < 0) b = Math.max(b, over); if (over > out.over) { out.over = over; out.end = o === 0 ? (v >= 0 ? 1 : -1) : Math.sign(o); out.x = px; out.z = pz; }
  }
  if (tw && out.over > 0 && Math.min(a, b) <= 0) out.side = a > b ? 1 : -1;   // one of her two hulls alone: +1 port
  return out;
}
export function press(c, M, over, v, lee, dt, small, asked) {
  const give = M.give * clamp(0.35 + 0.8 * (small ? 0.4 : 1), 0, 1), q = c.q = clamp(over / give, 0, 1);
  c.hard = over >= give; c.v = v; c.lee = lee;
  if (c.hard) c.v = -v * M.rest;
  else { const a = (M.mu * G * q + M.plough * q * Math.abs(v)) * dt; c.v = Math.abs(v) <= a ? 0 : v - Math.sign(v) * a; }
  c.lee = lee * Math.pow(M.keep, dt * (1 + 3 * q));
  // off it again: pushed when the helm asks; else she slips back slowly, unless she is a small boat on a beach, who lies where she was run up
  const lies = small && M.beach && !asked && Math.abs(c.v) < 0.25; c.lies = lies;
  if (lies) c.lee = 0;
  c.slide = lies ? 0 : (asked ? 0.75 : 0.35) * (0.35 + 0.65 * q) * (c.hard ? 1.3 : 1);
  return c;
}

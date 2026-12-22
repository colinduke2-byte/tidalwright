// Tidewright: what a bite looks and feels like, so that it can be read from the float, the rod tip, the line and the sound. Pure numbers.
// Every style of bite (fight.js BITES) has its own way with the float while it only tries the bait (biteTap) and once it has it (biteTake).
// One rule holds for all of them: the float goes right under, and the tip right down, exactly when a strike will hold (the sweet part of the
// strike window), and both begin to come back as the fish starts to let go.
//   out: dip 0..1 how far under the float is; lay 0..1 how flat it lies over; tow m/s it is carried off; load 0..1 pull on the rod tip;
//        shiver how much it trembles; line -1..1 slack thrown to line drawn tight; pay clicks a second of line leaving the reel
const S = (a, b, v) => { const u = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a); return u * u * (3 - 2 * u); };
const zero = (o) => { o.dip = 0; o.lay = 0; o.tow = 0; o.load = 0; o.shiver = 0; o.line = 0; o.pay = 0; return o; };

// taps: [how far it dips, seconds it takes to come back, lay, shiver, tip load, m/s carried off]
export const TAP = {
  take:  [0.5, 0.45, 0, 0, 0.25, 0],           // one honest bob
  peck:  [0.28, 0.2, 0, 1, 0.16, 0],           // a rattle of little knocks
  mouth: [0.3, 1.5, 0.35, 0, 0.1, 0.22],       // it leans, sits low and slides
  run:   [0.15, 1.1, 0.25, 0, 0.08, 0.5],      // it is moved, not pulled
  pull:  [0.4, 1.0, 0, 0, 0.3, 0],             // it settles slowly, as if the bait grew heavy
  bill:  [0.2, 0.7, 1, 0, 0.4, 0],             // knocked flat with one blow
};
/** tap: seconds since the last tap (or more than a second or two: nothing). */
export function biteTap(style, tap, out = {}) {
  zero(out);
  const p = TAP[style] ?? TAP.take; if (!(tap >= 0) || tap > p[1] * 1.6) return out;
  const u = tap / p[1], a = u < 0.18 ? u / 0.18 : Math.max(0, 1 - (u - 0.18) / 0.82), e = a * a * (3 - 2 * a);
  out.dip = p[0] * e; out.lay = p[2] * e; out.shiver = p[3] * e; out.load = p[4] * e; out.tow = p[5] * e;
  return out;
}

// takes before the strike will hold: [dip, lay, tow m/s, load, shiver, line, pay]
export const TAKE = {
  take: [0.3, 0, 0.5, 0.35, 0, 0.3, 0], peck: [0.4, 0, 0.3, 0.3, 1, 0.2, 0], hit: [0.5, 0, 0.6, 0.6, 0, 1, 0], slash: [0.3, 0.6, 1.4, 0.5, 0, 0.8, 0],
  mouth: [0.38, 0.5, 0.35, 0.14, 0, 0, 0],     // leaning over, half under, slow: not yet
  run: [0.12, 0.7, 3.2, 0.12, 0, 0.2, 14],     // lying flat and skating off, the reel ticking: not yet
  gulp: [0.62, 0, 0.1, 0.1, 0, 0, 0], pull: [0.45, 0, 0.15, 0.35, 0, 0.6, 0], grab: [0.12, 0, 0, 0.45, 0, 0.5, 0], bill: [0.2, 1, 0.4, 0.2, 0, -0.4, 0],
};
const HELD = { hit: 1, gulp: 0.9, grab: 0.75, pull: 0.8, run: 0.75, bill: 0.8, take: 0.65, slash: 0.7, peck: 0.5, mouth: 0.6 };   // the rod tip's load once it is on
/** t: seconds since it took the bait; sweet: [from, to] of the strike that holds; W: how long the chance lasts. ready 0..1: how right the moment is. */
export function biteTake(style, t, sweet, W, out = {}) {
  zero(out);
  const p = TAKE[style] ?? TAKE.take, lead = Math.min(0.3, sweet[0] * 0.5), on = sweet[0] > 0.02 ? S(sweet[0] - lead, sweet[0], t) : S(-0.09, 0.09, t), off = S(sweet[1] - 0.02, sweet[1] + 0.2, t);
  const k = on * (1 - 0.6 * off), early = (1 - on) * Math.min(1, t / 0.18);
  out.ready = on * (1 - off);
  out.dip = p[0] * early + k; out.lay = p[1] * early; out.tow = p[2] * (style === 'run' ? 1 - 0.7 * on : 0.4 + 0.6 * (1 - off));
  out.load = p[3] * early + (HELD[style] ?? 0.65) * k; out.shiver = p[4] * (1 - off); out.line = p[5] * early + on * (1 - 0.9 * off); out.pay = p[6] * (1 - 0.6 * on);
  return out;
}

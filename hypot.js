// Math.hypot, made cheap. The browser's own takes its numbers through a call that puts every argument and the answer in a small
// object of its own: about 14,000 calls a frame at the home reef were 600 KB of garbage a frame. This one is written in
// JavaScript, so the compiler can fold it into the loop that asks. It does the same sums in the same order as V8 (scale by the
// largest, add the squares with the lost digits carried, take the root), so two and three numbers give the same answer to the
// last bit (tests/perf2/hypot-node.mjs); anything else (one number, four or more, no number, infinity) goes to the browser's own.
// index.html imports this first; without it nothing changes but the cost.
const own = Math.hypot;
export const nativeHypot = own;
export function hypot(a, b, c) {
  const n = arguments.length;
  if (n === 2) {
    a = Math.abs(a); b = Math.abs(b);
    const m = a > b ? a : b;
    if (m > 0 && m < Infinity) { const p = a / m, q = b / m, s = Math.sqrt(p * p + q * q) * m; if (s === s) return s; }
  } else if (n === 3) {
    a = Math.abs(a); b = Math.abs(b); c = Math.abs(c);
    let m = a > b ? a : b; if (c > m) m = c;
    if (m > 0 && m < Infinity) {
      const p = a / m, q = b / m, r = c / m, s0 = p * p, t1 = q * q, s1 = s0 + t1, t2 = r * r - ((s1 - s0) - t1), s = Math.sqrt(s1 + t2) * m;
      if (s === s) return s;
    }
  }
  return own.apply(Math, arguments);
}
if (Math.hypot === own) Math.hypot = hypot;

/** The length of three numbers, given in and left in HY: for loops that ask so often that even the numbers of a call are too much. */
export const HY = new Float64Array(3);
export function hypot3In() {
  const a = Math.abs(HY[0]), b = Math.abs(HY[1]), c = Math.abs(HY[2]); let m = a > b ? a : b; if (c > m) m = c;
  if (m > 0 && m < Infinity) {
    const p = a / m, q = b / m, r = c / m, s0 = p * p, t1 = q * q, s1 = s0 + t1, t2 = r * r - ((s1 - s0) - t1), s = Math.sqrt(s1 + t2) * m;
    if (s === s) { HY[0] = s; return; }
  }
  HY[0] = own(HY[0], HY[1], HY[2]);
}
/** The same for two numbers: in HY[0] and HY[1], the length in HY[0]. */
export function hypot2In() {
  const a = Math.abs(HY[0]), b = Math.abs(HY[1]), m = a > b ? a : b;
  if (m > 0 && m < Infinity) { const p = a / m, q = b / m, s = Math.sqrt(p * p + q * q) * m; if (s === s) { HY[0] = s; return; } }
  HY[0] = own(HY[0], HY[1]);
}

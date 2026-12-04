// Pure tide-wetness maths (no three.js, so tests can import it): the JS mirror of the shader code in terrain.js and the pool
// fill used by tide-pools.js.
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Pool fill 0..1 for a tide level (-1 low .. 1 high, as a fraction of the range): full at low water, drained at high. */
export function poolFill(level) { return 1 - sm(0.2, 0.95, level); }

/**
 * JS mirror of terrain.js twWetAt (for tests and for anything that wants to know whether the sand at height h above the sea
 * is wet): 0..1 for amplitude R (m) and tide phase p. Keep it in step with the shader.
 */
export function wetAt(h, R, p) {
  const hm = h - 0.38, c = Math.min(1, Math.max(-1, -hm / Math.max(R, 0.3))), pa = Math.acos(c) * 0.15915494;
  const since = (p >= pa && p <= 1 - pa) ? 0 : (p < pa ? p + pa : p - (1 - pa));
  const w = Math.max(Math.exp(-since * 12.42 / 3.6), 0.92 * (1 - sm(0.2, 0.9, h)));
  return sm(0.12, 0.8, w);
}

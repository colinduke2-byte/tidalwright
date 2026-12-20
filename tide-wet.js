// Pure tide-wetness maths (no three.js, so tests can import it): the JS mirror of the shader code in terrain.js and the pool
// fill used by tide-pools.js.
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Pool fill 0..1 for a tide level (-1 low .. 1 high, as a fraction of the range): full at low water, drained at high. */
export function poolFill(level) { return 1 - sm(0.2, 0.95, level); }

/**
 * The wet sand's numbers, one table for this file and the shader (terrain.js builds its GLSL from it).
 * The sea itself does not rise with the tide (tides.js), so the band the tide wets is the only sign of it; drawn at the tide's
 * full height it covered half of a low cay at high water and read as wet concrete (p14 review I-07). So the wet line climbs only
 * `reach` of the tide's amplitude (about 0.9 m at springs, 0.55 m at neaps), with a soft top `edge` m deep, and dries in `dryH` hours.
 */
export const WET_LOOK = {
  runup: 0.2,          // m the waves run up beyond the wet line's tide
  reach: 0.6,          // share of the tide amplitude the wet line climbs
  edge: 0.25,          // m: the top of the band fades out over this height (no hard scalloped edge)
  dryH: 1.6,           // hours: drying time constant once the water has left
  seaDamp: [0.08, 0.4],   // m: the sand right at the sea stays damp from the groundwater, fading out between these heights
  damp: [0.7, 0.66, 0.6],  // colour factor of fully wet sand: darker and a little warmer, not grey (shader only)
};

/**
 * JS mirror of terrain.js twWetAt (for tests and for anything that wants to know whether the sand at height h above the sea
 * is wet): 0..1 for amplitude R (m) and tide phase p. Keep it in step with the shader.
 * Ground the wet line never reaches is never wet (p14 review I-01: it used to count as just uncovered at every high water, so
 * every bare surface at any height went dark and glossy twice a day).
 */
export function wetAt(h, R, p) {
  const L = WET_LOOK, Rv = Math.max(R, 0.3) * L.reach, hm = h - L.runup;
  const sea = sm(0.12, 0.8, 0.92 * (1 - sm(L.seaDamp[0], L.seaDamp[1], h)));
  if (hm >= Rv) return sea;                                          // the wet line never gets up here
  const c = Math.min(1, Math.max(-1, -hm / Rv)), pa = Math.acos(c) * 0.15915494;   // covered for phase in [pa, 1 - pa]
  const since = (p >= pa && p <= 1 - pa) ? 0 : (p < pa ? p + pa : p - (1 - pa));
  return Math.max(sea, sm(0.12, 0.8, Math.exp(-since * 12.42 / L.dryH)) * (1 - sm(-L.edge, 0, hm - Rv)));
}

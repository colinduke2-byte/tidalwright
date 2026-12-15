// Tidewright first-launch graphics benchmark: the plain rules (docs/PHASE10.md, wave 1). No DOM here; bench.js is the part on screen.
// The game draws a few seconds behind a card at the "high" preset; the frame times measured then choose the preset.

/** Frame-time limits for each preset, tried from the best down: the median and the slowest 5% must both fit. Milliseconds. */
export const LADDER = [
  { preset: 'ultra', median: 8.8, p95: 11 },     // a display well over 100 Hz holding every frame
  { preset: 'high', median: 17.5, p95: 26 },     // a steady 60 frames per second (the common case)
  { preset: 'medium', median: 34, p95: 50 },     // 30 or better
];
export const FALLBACK = 'low';
export const BENCH = { seconds: 3, skip: 30, minFrames: 20, maxFrameMs: 400 };

/** Median and 95th percentile of a list of frame times (ms). Frames over maxFrameMs (a hidden tab, a stall) are dropped. */
export function summarize(frames, maxFrameMs = BENCH.maxFrameMs) {
  const a = frames.filter((x) => Number.isFinite(x) && x > 0 && x <= maxFrameMs).sort((p, q) => p - q);
  if (!a.length) return null;
  return { n: a.length, median: a[Math.floor((a.length - 1) / 2)], p95: a[Math.min(a.length - 1, Math.floor(a.length * 0.95))] };
}

/**
 * The preset for a run of measured frame times, or null when there were too few good frames to decide
 * (the caller then keeps the default). `frames` start after the warm-up frames have been dropped.
 */
export function pickPreset(frames, { ladder = LADDER, minFrames = BENCH.minFrames } = {}) {
  const s = summarize(frames);
  if (!s || s.n < minFrames) return null;
  for (const r of ladder) if (s.median <= r.median && s.p95 <= r.p95) return r.preset;
  return FALLBACK;
}

/** Whether to run the benchmark: only on a first launch (no saved graphics choice), not in automated browsers, not when switched off. */
export function shouldBench({ saved, webdriver = false, search = '' } = {}) {
  const q = new URLSearchParams(search).get('bench');
  if (q === '0') return false;
  if (q === '1') return true;
  return !saved && !webdriver;
}

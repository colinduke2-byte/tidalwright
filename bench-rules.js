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

// ───────────────────────── a start for this computer, and a gentle step down (start9) ─────────────────────────
// Only for a player who has never chosen a graphics setting (settings.js `auto`). A fast graphics card on a fast screen still starts at Ultra, as before.
export const ORDER = ['low', 'medium', 'high', 'ultra'];
const lower = (a, b) => ORDER[Math.min(ORDER.indexOf(a), ORDER.indexOf(b))];

/** What draws the page, from the name the browser gives: 'software' (no graphics card in use), 'shared' (graphics built into the processor) or 'card' (anything else: it is measured). */
export function cardKind(name = '') {
  const s = String(name);
  if (/swiftshader|llvmpipe|softpipe|swrast|software|basic render/i.test(s)) return 'software';
  if (/intel/i.test(s) && !/\barc\b/i.test(s)) return 'shared';
  if (/mali|adreno|powervr|videocore/i.test(s)) return 'shared';
  if (/radeon(\(tm\)|™)?\s+(graphics|vega \d+ graphics|6[1-8]0m|7[4-8]0m|8[4-9]0m|r[2-7] graphics)/i.test(s)) return 'shared';
  return 'card';
}
/** The best start allowed for that kind on a screen of `pixels` (device pixels): shared graphics start at Medium from about 1080p up. */
export function startCap(kind, pixels = 0) { return kind === 'software' ? 'low' : kind === 'shared' ? (pixels > 1.6e6 ? 'medium' : 'high') : 'ultra'; }

/** The start from the measured frames and the cap, or null to keep the default. A picture too slow to give enough good frames is a slow one, not an unknown one. */
export function pickStart(frames, cap = 'ultra') {
  let p = pickPreset(frames);
  if (!p) { const a = frames.filter((x) => x > 0 && x < 5000).sort((x, y) => x - y); if (a.length >= 5 && a[a.length >> 1] > 120) p = 'low'; }
  return p ? lower(p, cap) : cap === 'medium' || cap === 'low' ? cap : null;
}

// The step down: `windowS` seconds of real play are one window; a window is slow when 60% of its frames are over the limit of the setting in use.
// `windows` slow ones in a row step down once, then it waits `coolS`. Menus, loading, a hidden tab and photo mode do not count, and play has to run
// `settleS` again after each. One long frame changes nothing (it is one frame in hundreds). A steady 30 a second is a browser saving power, or a
// screen in step, and is left alone. It never goes up, and stops for good when a step did not help (then the picture is not what is slow).
export const WATCH = { windowS: 12, windows: 3, settleS: 4, coolS: 30, minFrames: 12, gapMs: 1500, limit: { ultra: 26, high: 26, medium: 36 }, gain: 0.08 };
export function createStepDown(W = WATCH) {
  const s = { preset: 'high', slow: 0, done: false };
  let wait = W.settleS * 1000, t = 0, before = 0, fr = [];
  const at = (a, q) => a[Math.min(a.length - 1, Math.floor(a.length * q))];
  const rest = (sec) => { fr = []; t = 0; wait = Math.max(wait, sec * 1000); };
  /** One frame of `ms`; `playing` false while it must not count. Returns the setting to step down to, or null. */
  s.sample = (ms, playing, preset) => {
    s.preset = preset; const limit = W.limit[preset];
    if (s.done || !limit) return null;
    if (!playing || !(ms > 0) || ms > W.gapMs) { rest(W.settleS); return null; }
    if (wait > 0) { wait -= ms; return null; }
    fr.push(ms); t += ms;
    if (t < W.windowS * 1000) return null;
    const a = fr.sort((x, y) => x - y), typical = at(a, 0.4), mid = at(a, 0.5), steady30 = at(a, 0.1) > 31.5 && at(a, 0.9) < 35.5, n = a.length; fr = []; t = 0;
    if (n < W.minFrames) return null;
    if (before) { const b = before; before = 0; if (mid > b * (1 - W.gain)) { s.done = true; return null; } }
    s.slow = typical > limit && !steady30 ? s.slow + 1 : 0;
    if (s.slow < W.windows) return null;
    s.slow = 0; before = preset === 'ultra' ? 0 : mid;   // (Ultra to High saves too little to judge by)
    wait = W.coolS * 1000;
    return ORDER[ORDER.indexOf(preset) - 1] ?? null;
  };
  return s;
}

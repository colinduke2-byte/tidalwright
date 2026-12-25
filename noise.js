// Tidewright: noise that loops without a click. A bed of filtered noise is a few seconds of samples played round and round; if the last
// sample does not lead into the first there is a tick every time it comes round. seamless() blends the end of the take into its
// beginning and drops that end, so the sample after the last one is, exactly, the first.
/** data: Float32Array of n samples; join: how many to blend. Returns a new Float32Array of n - join samples that loops clean. */
export function seamless(data, join = 4096) {
  const n = data.length - (join = Math.min(join, data.length >> 1)), out = data.slice(0, n);
  for (let i = 0; i < join; i++) { const u = (i + 0.5) / join; out[i] = data[i] * Math.sqrt(u) + data[n + i] * Math.sqrt(1 - u); }   // (equal power: two stretches of noise do not add up like one)
  return out;
}

// ---- recordings (recordings.js) played by the modules that own the code-made sounds they stand in for.
// rec: { buffer, gain, loop: [start, end] in seconds, takes: [[start, length], ...] }

/** Start a recorded loop into `out`, rising to its own level over `fade` s. Returns { src, g }. */
export function playLoop(ctx, rec, out, fade = 1.5, gain = rec.gain ?? 1) {
  const src = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime;
  src.buffer = rec.buffer; src.loop = true; if (rec.loop) { src.loopStart = rec.loop[0]; src.loopEnd = rec.loop[1]; }
  g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + fade);
  src.connect(g); g.connect(out); src.start(t, rec.loop ? rec.loop[0] : 0);
  return { src, g };
}
/** Let a playing noise source go: `from` (the last node before `to`) fades over `fade` s, and the source stops. */
export function fadeOff(ctx, src, from, to, fade = 1.5) {
  const g = ctx.createGain(), t = ctx.currentTime;
  g.gain.value = 1; g.gain.setValueAtTime(1, t); g.gain.linearRampToValueAtTime(0, t + fade);
  from.disconnect(); from.connect(g); g.connect(to); src.stop(t + fade + 0.05);
}
/** Play one take of a recording, never the same one twice running. Returns its length in seconds. */
export function playTake(ctx, rec, out, t, { gain = 1, rate = 1, rng = Math.random, take = -1 } = {}) {
  const T = rec.takes || [[0, rec.buffer.duration]]; let i = take;
  if (i < 0) { i = Math.floor(rng() * T.length) % T.length; if (T.length > 1 && i === rec.last) i = (i + 1) % T.length; } rec.last = i;
  const src = ctx.createBufferSource(), g = ctx.createGain(), [at, len] = T[i];
  src.buffer = rec.buffer; src.playbackRate.value = rate; g.gain.value = gain * (rec.gain ?? 1);
  src.connect(g); g.connect(out); src.start(t, at, len);
  return len / rate;
}

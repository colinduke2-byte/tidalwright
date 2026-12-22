// Tidewright: noise that loops without a click. A bed of filtered noise is a few seconds of samples played round and round; if the last
// sample does not lead into the first there is a tick every time it comes round. seamless() blends the end of the take into its
// beginning and drops that end, so the sample after the last one is, exactly, the first.
/** data: Float32Array of n samples; join: how many to blend. Returns a new Float32Array of n - join samples that loops clean. */
export function seamless(data, join = 4096) {
  const n = data.length - (join = Math.min(join, data.length >> 1)), out = data.slice(0, n);
  for (let i = 0; i < join; i++) { const u = (i + 0.5) / join; out[i] = data[i] * Math.sqrt(u) + data[n + i] * Math.sqrt(1 - u); }   // (equal power: two stretches of noise do not add up like one)
  return out;
}

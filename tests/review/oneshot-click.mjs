// Review test: does a one-shot whose GainNode is left at its default gain (1) until the first setValueAtTime leak a loud sample?
// A blank page, an OfflineAudioContext, the same node chain as sfx.js burst() (noise -> biquad -> gain) and music.js pluck()/shaker()
// (source -> gain), started on a sample frame and between frames, with and without `gain.value = 0` first.
// Light: no game page is loaded.   node tests/review/oneshot-click.mjs
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
const res = await page.evaluate(async () => {
  const SR = 48000, out = {};
  async function run(kind, zeroFirst, mode, N = 400) {
    const c = new OfflineAudioContext(1, SR * 4, SR);
    const noise = c.createBuffer(1, SR * 2, SR), d = noise.getChannelData(0); let s = 12345;
    for (let i = 0; i < d.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
    const starts = [];
    for (let k = 0; k < N; k++) {
      // 'frame': the start falls exactly on a sample frame, the way sfx.js schedules (currentTime is a multiple of 128 frames, plus 0.005 s
      // = 240 frames at 48 kHz); 'off': it never does
      const q = 128 * (20 + k * 4) / SR, at = mode === 'frame' ? q + 0.005 : 0.05 + k * 0.009 + (((k * 7919) % 1000) / 1000 + 0.2) / SR;
      starts.push(at);
      const src = c.createBufferSource(), g = c.createGain(); src.buffer = noise;
      if (zeroFirst) g.gain.value = 0;
      if (kind === 'sfx-burst') {          // sfx.js burst(): lowpass, peak 0.07, 10 ms attack
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.7; f.frequency.setValueAtTime(2400, at); f.frequency.exponentialRampToValueAtTime(1200, at + 0.03);
        g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.0007, at + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.004);   // peak kept tiny so a leak stands out
        src.connect(f); f.connect(g);
      } else if (kind === 'sfx-bandpass') {  // sfx.js burst() as step('wood') / oar() call it: bandpass, frequency set by an event at the start time
        const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(780, at); f.frequency.exponentialRampToValueAtTime(520, at + 0.07);
        g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.0007, at + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.004);
        src.connect(f); f.connect(g);
      } else if (kind === 'spear-hiss') {    // spear.js hiss() / encounters.js hiss(): bandpass with frequency.value set directly
        const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 1;
        g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.0007, at + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.004);
        src.connect(f); f.connect(g);
      } else {                              // music.js pluck()/shaker(): gain.setValueAtTime(0, t) then a ramp
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.0007, at + 0.003); g.gain.linearRampToValueAtTime(0, at + 0.004);
        src.connect(g);
      }
      g.connect(c.destination); src.start(at, (k * 0.0137) % 1.5, 0.006);
    }
    const buf = await c.startRendering(), x = buf.getChannelData(0);
    let peak = 0, at = 0, loud = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > peak) { peak = a; at = i; } if (a > 0.002) loud++; }
    return { peak: +peak.toFixed(4), peakDb: +(20 * Math.log10(Math.max(peak, 1e-9))).toFixed(1), samplesOver_0_002: loud, expectedPeakBelow: 0.001 };
  }
  for (const mode of ['frame', 'off']) for (const kind of ['sfx-burst', 'sfx-bandpass', 'spear-hiss', 'music-pluck']) { out[`${kind}, start ${mode === 'frame' ? 'on a frame' : 'between frames'} (default gain, as in sfx.js / music.js)`] = await run(kind, false, mode); out[`${kind}, start ${mode === 'frame' ? 'on a frame' : 'between frames'} (gain.value = 0 first, as in boatsound.js)`] = await run(kind, true, mode); }
  return out;
});
for (const [k, v] of Object.entries(res)) console.log(`${v.peak > 0.002 ? 'LEAK' : 'ok  '}  peak ${String(v.peak).padEnd(6)} (${v.peakDb} dBFS), ${v.samplesOver_0_002} samples over 0.002 in 400 one-shots whose own peak is 0.0007: ${k}`);
const bad = Object.entries(res).filter(([k, v]) => k.includes('default') && v.peak > 0.002);
console.log(bad.length ? `LEAK CONFIRMED in ${bad.length} of 8 cases: a sample far above the envelope's peak gets through.` : 'No leak seen in this Chromium build with these timings.');
await browser.close();

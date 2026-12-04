// Tidewright music: calm acoustic sea music, composed live from rules and made entirely in code (Web Audio). No samples, no files,
// nothing borrowed from any existing piece.
//
//   import { music } from './music.js';
//   music.update(dt, hour, storm, rain, windSpeed, under, nearTown)   once per frame (numbers and booleans only: no allocation)
//   music.enabled / music.volume (0..1) / music.setEnabled(b) / music.setVolume(v) / music.subscribe(fn)   (kept in localStorage)
//   music.mood      'day' | 'night' | 'storm' | 'under' | 'town' (what is playing now, or null before the first click)
//
// It plays through the shared master bus of audio.js (so the master volume and mute apply) and has its own volume on top.
//
// HOW IT IS MADE
//   Voices.  Plucked strings are Karplus-Strong: a short noise burst (shaped by a pick-position comb and a one-pole lowpass) circulating in a
//            tuned, damped delay loop, rendered once per pitch into a small cached buffer (22.05 kHz) and played with a quick envelope.
//            Four string timbres: nylon (day), ukulele (town, brighter and shorter), soft (night) and dark (storm, underwater).
//            Pads are sines plus a slightly detuned quiet triangle with a slow attack and a long release. Underwater there is also an airy
//            band of noise that follows the chord root. Percussion is a quiet shaker (bandpassed noise) and a soft low thump.
//            Everything goes through a per-mood bus (gain and lowpass), then a shared generated reverb, a gentle compressor and the master.
//   Rules.   One seed (random each visit; ?musicseed=N repeats a run) picks the key. Each mood has a mode (major, lydian, aeolian or dorian)
//            and every pitch is a scale degree of that mode, so nothing can leave the key. Every four bars a new phrase is made: a chord
//            progression from a small table of allowed moves, and a melody (strong beats on chord tones, stepwise motion between, rests,
//            an answer to the first two bars that often repeats the shape, a last note that settles on a chord tone, and phrases where
//            the melody stays out altogether). Accompaniment patterns are picked per bar from a few variants (picking, strums, sparse notes).
//   Moods.   day: warm nylon picking at 84 bpm. town: livelier ukulele strums, shaker and thump at 104. night: sparse, slow (58),
//            soft and dark with a long pad. storm: low, slow, open fifths over a drone and a distant thump. under: muted and airy, very
//            slow, long notes through a closed lowpass and a lot of reverb.
//   Changes. The mood follows the game (underwater, then storm, then night, then town, otherwise day), after a short debounce. The
//            composer changes mood on a bar line (at once for underwater); the old mood's bus fades out over about five seconds while
//            the new one fades in, so the two overlap.
//   Timing.  Notes are scheduled about half a second ahead on the audio clock (never from the frame time), so frame hitches do not
//            make the music stutter.

import { audio } from './audio.js';

const KEY = 'tidewright.music.v1';
export const MOODS = ['day', 'night', 'storm', 'under', 'town'];
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], lydian: [0, 2, 4, 6, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10] };
// which chord roots (scale degrees, 0 = tonic) may follow which
const MOVES = {
  major: { 0: [3, 4, 5, 1, 2], 1: [4, 3, 0], 2: [5, 3], 3: [0, 4, 1, 5], 4: [0, 5, 3], 5: [3, 1, 4, 0] },
  lydian: { 0: [1, 4, 5, 2], 1: [0, 4, 5], 2: [5, 1, 4], 4: [0, 5, 1], 5: [1, 4, 0, 2] },
  aeolian: { 0: [5, 6, 3, 2], 2: [6, 5, 3], 3: [0, 6, 5], 4: [0, 5], 5: [6, 2, 3, 0], 6: [0, 2, 5] },
  dorian: { 0: [3, 6, 2, 4], 2: [6, 3, 0], 3: [0, 6, 2], 4: [0, 3], 6: [0, 3, 2] },
};
const SR = 22050;   // the plucks are rendered at 22.05 kHz: warm instruments have nothing above 11 kHz, and it halves memory and work
// string timbres: buffer seconds, loop loss, excitation lowpass (0..1, lower is darker), pick position (fraction of the string), gain
export const STRINGS = [
  { dur: 2.6, loss: 0.9962, lp: 0.42, pick: 0.2, gain: 1.0 },    // 0 nylon
  { dur: 1.3, loss: 0.9925, lp: 0.62, pick: 0.14, gain: 0.9 },   // 1 ukulele
  { dur: 3.2, loss: 0.9972, lp: 0.24, pick: 0.25, gain: 0.95 },  // 2 soft
  { dur: 3.2, loss: 0.9968, lp: 0.16, pick: 0.3, gain: 1.0 },    // 3 dark
];
// per-mood settings. mel: [lowest, highest] melody degree; the others are described in the header
const MD = {
  day: { mode: 'major', bpm: 84, str: 0, cut: 5200, trim: 0.30, send: 0.2, pat: 'pick', pad: 0.5, padBars: 2, flavor: ['triad', 'triad', 'add9'], mel: [10, 17], melP: 0.55, restPhrase: 0.22, copy: 0.6, vel: 0.85, perc: 'day' },
  town: { mode: 'major', bpm: 104, str: 1, cut: 6500, trim: 0.39, send: 0.14, pat: 'strum', pad: 0.18, padBars: 2, flavor: ['triad', 'triad', 'add9'], mel: [11, 18], melP: 0.5, restPhrase: 0.3, copy: 0.7, vel: 0.9, perc: 'town' },
  night: { mode: 'lydian', bpm: 58, str: 2, cut: 2600, trim: 0.285, send: 0.4, pat: 'sparse', pad: 1.0, padBars: 1, flavor: ['add9', 'sus2', 'triad'], mel: [12, 19], melP: 0.3, restPhrase: 0.4, copy: 0.4, vel: 0.7, perc: 'none' },
  storm: { mode: 'aeolian', bpm: 64, str: 3, cut: 1500, trim: 0.23, send: 0.32, pat: 'low', pad: 1.0, padBars: 1, flavor: ['open', 'sus2', 'open'], mel: [7, 13], melP: 0.26, restPhrase: 0.5, copy: 0.5, vel: 0.8, perc: 'storm' },
  under: { mode: 'lydian', bpm: 48, str: 3, cut: 700, trim: 0.28, send: 0.7, pat: 'drift', pad: 1.0, padBars: 1, flavor: ['sus2', 'sus2', 'add9'], mel: [11, 17], melP: 0.22, restPhrase: 0.45, copy: 0.3, vel: 0.75, perc: 'none' },
};
// accompaniment patterns: 9 = bass note, 8 = bass fifth, 0..3 = chord tones of the arpeggio register, 20 = strum down, 21 = strum up, -1 = rest
const PATS = {
  pick: [[9, 2, 1, 3, 8, 2, 1, 3], [9, -1, 1, 2, 8, -1, 2, 3], [9, 2, 3, 2, 8, 1, 2, 1], [9, 0, 1, 2, 3, 2, 1, 0]],
  strum: [[20, -1, 20, 21, -1, 21, 20, 21], [20, -1, -1, 21, 20, -1, 20, 21], [20, 21, -1, 21, 20, -1, 21, -1]],
  sparse: [[9, -1, -1, 1, -1, -1, 2, -1], [9, -1, -1, -1, 2, -1, -1, 3], [9, -1, 1, -1, -1, -1, -1, -1], [9, -1, -1, 2, -1, 1, -1, -1]],
  low: [[9, -1, -1, -1, 8, -1, 1, -1], [9, -1, -1, 1, -1, -1, 8, -1], [9, -1, -1, -1, -1, -1, 8, -1]],
  drift: [[-1, 0, -1, -1, 2, -1, -1, -1], [9, -1, -1, 1, -1, -1, -1, 3], [-1, -1, 1, -1, -1, 2, -1, -1]],
};
const STEP_W = [1, 0.25, 0.55, 0.3, 0.9, 0.25, 0.5, 0.3];   // how likely a melody note is on each eighth of the bar

const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mod7 = (d) => ((d % 7) + 7) % 7;
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** One Karplus-Strong pluck, rendered into a mono AudioBuffer. */
export function ksRender(ctx, midi, P) {
  const f = hz(midi), len = Math.floor(SR * P.dur), y = new Float32Array(len);
  const D = SR / f - 0.5, L = Math.max(2, Math.floor(D)), frac = D - L;   // 0.5: the two-point average in the loop delays by half a sample
  const r = mulberry(midi * 977 + 13), n = L + 1, e = new Float32Array(n);
  let lp = 0, mean = 0;
  for (let i = 0; i < n; i++) { lp += P.lp * (r() * 2 - 1 - lp); e[i] = lp; mean += lp; }
  mean /= n;
  const k = Math.max(1, Math.round(L * P.pick));
  for (let i = 0; i < n; i++) y[i] = (e[i] - mean) - (i >= k ? (e[i - k] - mean) * 0.8 : 0);   // pick-position comb
  for (let i = n; i < len; i++) y[i] = P.loss * 0.5 * ((y[i - L] * (1 - frac) + y[i - L - 1] * frac) + (y[i - L - 1] * (1 - frac) + (i - L - 2 >= 0 ? y[i - L - 2] : 0) * frac));
  let pk = 1e-6; for (let i = 0; i < len; i++) { const a = Math.abs(y[i]); if (a > pk) pk = a; }
  const g = 0.9 / pk, fadeFrom = Math.floor(len * 0.8);
  for (let i = 0; i < len; i++) { let v = y[i] * g; if (i > fadeFrom) v *= 0.5 + 0.5 * Math.cos(Math.PI * (i - fadeFrom) / (len - fadeFrom)); y[i] = v; }
  const buf = ctx.createBuffer(1, len, SR); buf.copyToChannel(y, 0); return buf;
}

/**
 * The composer and the synthesis. ctx is an AudioContext (or an OfflineAudioContext, for the tests); out is the node it plays into.
 * opts: { seed, record: true keeps every note in engine.log }.
 */
export function createMusicEngine(ctx, out, opts = {}) {
  const seed = (opts.seed ?? 1) | 0, R = mulberry(seed * 2654435761 + 7), H = mulberry(seed * 40503 + 99);   // R composes, H only humanizes
  const pcs = [0, 2, 4, 5, 7, 9], pc = pcs[Math.floor(R() * pcs.length)], base = 48 + pc - (pc > 5 ? 12 : 0);
  const stormMode = R() < 0.5 ? 'aeolian' : 'dorian';
  const modeOf = (m) => (m === 'storm' ? stormMode : MD[m].mode);
  const log = opts.record ? [] : null;

  // ---------- the bus ----------
  const mix = ctx.createGain(); mix.gain.value = 0;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.02; comp.release.value = 0.4;
  mix.connect(comp); comp.connect(out);
  const verb = ctx.createConvolver(), irLen = Math.floor(ctx.sampleRate * 2.6), ir = ctx.createBuffer(2, irLen, ctx.sampleRate), ri = mulberry(seed + 5);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c); let lpv = 0;
    for (let i = 0; i < irLen; i++) { const t = i / ctx.sampleRate; lpv += 0.35 * (ri() * 2 - 1 - lpv); d[i] = lpv * Math.exp(-t / 0.62) * Math.min(1, t / 0.03) * 0.55; }
  }
  verb.buffer = ir; const verbOut = ctx.createGain(); verbOut.gain.value = 0.9; verb.connect(verbOut); verbOut.connect(mix);
  const bus = {};
  for (const m of MOODS) {
    const input = ctx.createGain(); input.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = MD[m].cut; lp.Q.value = 0.5;
    const dry = ctx.createGain(); dry.gain.value = 1; const send = ctx.createGain(); send.gain.value = MD[m].send;
    input.connect(lp); lp.connect(dry); dry.connect(mix); lp.connect(send); send.connect(verb);
    bus[m] = { input, lp };
  }
  // noise: one second, shared by the shaker and the airy band
  const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), nd = nb.getChannelData(0), rn = mulberry(seed + 77);
  for (let i = 0; i < nd.length; i++) nd[i] = rn() * 2 - 1;
  const air = ctx.createBufferSource(); air.buffer = nb; air.loop = true;
  const airBp = ctx.createBiquadFilter(); airBp.type = 'bandpass'; airBp.Q.value = 7; airBp.frequency.value = 400;
  const airG = ctx.createGain(); airG.gain.value = 0.2;
  const airLfo = ctx.createOscillator(), airLfoG = ctx.createGain(); airLfo.frequency.value = 0.11; airLfoG.gain.value = 0.12; airLfo.connect(airLfoG); airLfoG.connect(airG.gain);
  air.connect(airBp); airBp.connect(airG); airG.connect(bus.under.input); air.start(0); airLfo.start(0);

  // ---------- plucks ----------
  const cache = new Map();
  const bufFor = (midi, k) => {
    const key = midi * 8 + k; let b = cache.get(key);
    if (!b) { if (cache.size > 120) cache.delete(cache.keys().next().value); b = ksRender(ctx, midi, STRINGS[k]); cache.set(key, b); }
    return b;
  };
  const noteLog = (t, voice, midi) => { if (log) log.push({ t, mood, voice, midi }); };
  function pluck(t, midi, vel, k) {
    midi = Math.min(88, midi); const P = STRINGS[k], s = ctx.createBufferSource(); s.buffer = bufFor(midi, k);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * P.gain, t + 0.003);
    s.connect(g); g.connect(bus[mood].input); s.start(t); s.stop(t + P.dur + 0.05); noteLog(t, 'string', midi);
  }
  function shaker(t, vel) {
    const s = ctx.createBufferSource(); s.buffer = nb; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 5200 + H() * 1200; bp.Q.value = 0.9;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.5, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.11);
    s.connect(bp); bp.connect(g); g.connect(bus[mood].input); s.start(t, H() * 0.8, 0.13);
  }
  function thump(t, vel, f0) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f0 * 1.6, t); o.frequency.exponentialRampToValueAtTime(f0, t + 0.09);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.9, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g); g.connect(bus[mood].input); o.start(t); o.stop(t + 0.55);
  }
  function padVoice(t, midi, dur, vel, atk) {
    const f = hz(midi), g = ctx.createGain(), o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g2 = ctx.createGain(), rel = Math.min(4, 1.4 + dur * 0.5);
    o1.type = 'sine'; o1.frequency.value = f; o2.type = 'triangle'; o2.frequency.value = f; o2.detune.value = 4 + H() * 4; g2.gain.value = 0.28;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + atk); g.gain.setValueAtTime(vel, t + Math.max(atk, dur - 0.3)); g.gain.setTargetAtTime(0, t + dur, rel / 3);
    o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(bus[mood].input);
    o1.start(t); o2.start(t); const end = t + dur + rel * 1.9 + 0.2; o1.stop(end); o2.stop(end); noteLog(t, 'pad', midi);
  }

  // ---------- the composer ----------
  let fresh = false, mood = null, want = null, active = false, nextT = 0, stepDur = 0.3, stepInBar = 0, bar = 0, phraseN = 0, variant = 0, level = 0, restPhrase = false;
  const prog = new Int8Array(4), md = new Int16Array(32), mv = new Float32Array(32), scale = () => SCALES[modeOf(mood)];
  const noteAt = (d) => base + 12 * Math.floor(d / 7) + scale()[mod7(d)];
  const isTone = (d, r) => { const x = mod7(d - r); return x === 0 || x === 2 || x === 4; };
  const nearTone = (d, r, avoid) => { for (let k = 0; k < 4; k++) { for (const s of (R() < 0.5 ? [1, -1] : [-1, 1])) { const c = d + s * k; if (isTone(c, r) && c !== avoid) return c; } } return d; };
  const flavorTone = (r, i, fl) => (fl === 'sus2' ? [r, r + 1, r + 4, r + 7][i] : fl === 'open' ? [r, r + 4, r + 7, r + 9][i] : fl === 'add9' ? [r, r + 2, r + 4, r + 8][i] : [r, r + 2, r + 4, r + 7][i]);
  let flavor = 'triad';

  function newPhrase() {
    const M = MD[mood], moves = MOVES[modeOf(mood)];
    prog[0] = (phraseN === 0 || R() < 0.6) ? 0 : (R() < 0.5 ? 5 : 3); if (!moves[prog[0]]) prog[0] = 0;
    for (let i = 1; i < 4; i++) { const o = moves[prog[i - 1]] || moves[0]; prog[i] = o[Math.floor(R() * o.length)]; }
    restPhrase = R() < M.restPhrase; md.fill(-99); phraseN++;
    if (restPhrase) return;
    const [lo, hi] = M.mel; let cur = nearTone(Math.round((lo + hi) / 2), prog[0], -99), prev = -99;
    for (let b = 0; b < 4; b++) {
      const r = prog[b];
      if (b >= 2 && R() < M.copy) {   // answer: the first two bars again (a step off), strong beats pulled onto this bar's chord
        for (let s = 0; s < 8; s++) { const d = md[(b - 2) * 8 + s]; if (d === -99) continue; let x = d + (b === 3 && R() < 0.4 ? 1 : 0); if (s % 4 === 0 && !isTone(x, r)) x = nearTone(x, r, -99); md[b * 8 + s] = Math.max(lo, Math.min(hi, x)); mv[b * 8 + s] = mv[(b - 2) * 8 + s]; }
        continue;
      }
      let count = 0;
      for (let s = 0; s < 8; s++) {
        let p = M.melP * STEP_W[s] * (b === 3 ? 0.6 : 1) * (b === 0 && s === 0 ? 1.6 : 1);
        if (count >= 4 || R() >= p) continue;
        let d;
        if (s % 4 === 0 || prev === -99) d = nearTone(cur, r, cur);
        else { const stp = [-2, -1, -1, 1, 1, 2][Math.floor(R() * 6)]; d = cur + stp + (cur > hi - 1 ? -1 : cur < lo + 1 ? 1 : 0); }
        d = Math.max(lo, Math.min(hi, d)); md[b * 8 + s] = d; mv[b * 8 + s] = (s % 4 === 0 ? 1 : 0.8) * (0.9 + R() * 0.2); cur = d; prev = d; count++;
      }
    }
    for (let i = 31; i >= 0; i--) if (md[i] !== -99) { if (!isTone(md[i], prog[3])) md[i] = nearTone(md[i], prog[3], -99); break; }   // the last note settles
  }

  function switchMood(t, now) {
    const old = mood; mood = want; fresh = true; const M = MD[mood];
    stepDur = 60 / (M.bpm * (1 + (R() - 0.5) * 0.06)) / 2; stepInBar = 0; bar = 0; phraseN = 0;
    if (old && old !== mood) bus[old].input.gain.setTargetAtTime(0, Math.max(now, t - 0.05), 2.4);
    if (old) bus[mood].input.gain.setTargetAtTime(M.trim, Math.max(now, t - 0.05), 1.3); else bus[mood].input.gain.setValueAtTime(M.trim, t);
  }
  function doPad(t, r) {
    const M = MD[mood]; if (M.pad <= 0) return;
    if (M.padBars === 2 && (bar & 1)) return;
    const barDur = stepDur * 8, dur = barDur * M.padBars, atk = Math.min(phraseN === 1 && bar === 0 ? 1.4 : 2.4, dur * 0.5);
    const fl = flavor, v = 0.05 * M.pad; r = r > 3 ? r - 7 : r;   // roots 4..6 sit an octave lower, so no voice climbs out of the register
    if (mood === 'storm') { padVoice(t, noteAt(r), dur, v * 1.4, atk); padVoice(t, noteAt(r + 4), dur, v, atk); padVoice(t, noteAt(r + 7), dur, v * 0.6, atk); return; }
    padVoice(t, noteAt(r), dur, v * 0.7, atk);
    for (let i = 0; i < 3; i++) padVoice(t, noteAt(flavorTone(r, i === 0 ? 1 : i === 1 ? 2 : 3, fl) + 7), dur, v, atk);
    if (mood === 'under') airBp.frequency.setTargetAtTime(Math.min(900, hz(noteAt(r + 7))), t, 1.8);
  }
  function strum(t, r, down) {
    const M = MD[mood], b = r > 3 ? r - 7 : r, vel = M.vel * (down ? 0.7 : 0.45), k = M.str;
    if (down) { pluck(t, noteAt(b), vel * 0.9, k); for (let i = 0; i < 3; i++) pluck(t + 0.016 * (i + 1) + H() * 0.004, noteAt(flavorTone(b, i + 1, flavor) + 7), vel * (0.85 - i * 0.08), k); }
    else for (let i = 0; i < 3; i++) pluck(t + 0.013 * i + H() * 0.004, noteAt(flavorTone(b, 3 - i, flavor) + 7), vel * (0.7 + i * 0.1), k);
  }
  function step(t, now) {
    if (want !== mood && (mood === null || stepInBar === 0 || mood === 'under' || want === 'under')) switchMood(t, now);
    const M = MD[mood];
    if (stepInBar === 0) {
      if (bar === 0) { newPhrase(); }
      const rr = prog[bar]; flavor = M.flavor[Math.floor(R() * M.flavor.length)]; variant = Math.floor(R() * PATS[M.pat].length); doPad(t, rr);
    }
    let pat = PATS[M.pat][variant][stepInBar]; if (fresh && stepInBar === 0) { fresh = false; if (pat < 0) pat = 9; }   // a new mood opens with a note
    const th = t + (H() - 0.3) * 0.014, vel = M.vel * (0.88 + H() * 0.24) * (stepInBar % 4 === 0 ? 1 : 0.82);
    const rb0 = prog[bar], rb = rb0 > 3 ? rb0 - 7 : rb0;
    if (pat >= 0 && (M.pat === 'pick' || M.pat === 'strum' || R() < 0.88)) {
      if (pat === 20) strum(th, rb0, true); else if (pat === 21) strum(th, rb0, false);
      else if (pat === 9) pluck(th, noteAt(rb), vel * 0.95, M.str);
      else if (pat === 8) pluck(th, noteAt(rb + 4), vel * 0.7, M.str);
      else pluck(th, noteAt(flavorTone(rb, pat, flavor) + 7), vel * 0.8, M.str);
    }
    const d = md[bar * 8 + stepInBar];
    if (d !== -99) pluck(t + (H() - 0.2) * 0.02, noteAt(d), Math.min(1, mv[bar * 8 + stepInBar] * M.vel * 1.15), M.str);
    // percussion (the pattern comes from the mood)
    const pr = M.perc;
    if (pr === 'day') { if (stepInBar === 0 && H() < 0.5) thump(th, 0.1, 62); if ((stepInBar === 2 || stepInBar === 6) && H() < 0.55) shaker(th, 0.1 + H() * 0.05); }
    else if (pr === 'town') { if ((stepInBar === 0 || stepInBar === 4) && H() < 0.8) thump(th, stepInBar ? 0.07 : 0.12, 66); if (stepInBar % 2 === 0 ? H() < 0.8 : H() < 0.3) shaker(th, stepInBar % 4 === 0 ? 0.14 : 0.09); }
    else if (pr === 'storm') { if (stepInBar === 0 && H() < 0.75) thump(th, 0.2, 48); else if (stepInBar === 6 && H() < 0.3) thump(th, 0.1, 44); }
    stepInBar++; if (stepInBar === 8) { stepInBar = 0; bar = (bar + 1) & 3; }
  }

  const api = {
    seed, log, key: { pc, base }, modeOf, scaleOf: (m) => SCALES[modeOf(m)],
    get mood() { return mood; }, get active() { return active; }, get cacheSize() { return cache.size; },
    setMood(m, now, immediate) { if (!MD[m]) return; want = m; if (immediate) { mood = null; nextT = now; for (const k of MOODS) bus[k].input.gain.setValueAtTime(0, now); } },
    /** level 0..1+ (the music volume after its curve); on/off fades over about 0.7 s */
    setLevel(v, now, immediate) { level = v; if (immediate) mix.gain.setValueAtTime(v, now); else mix.gain.setTargetAtTime(v, now, 0.25); },
    setActive(a, now) { if (a && !active) nextT = now + 0.05; active = !!a; },
    tick(now) {
      if (!active || want === null) return;
      if (nextT < now - 0.3) nextT = now + 0.05;
      while (nextT < now + 0.6) { step(nextT, now); nextT += stepDur; }
    },
    get level() { return level; },
  };
  return api;
}

// ---------- the player-facing part: settings, the game's mood rules, the shared audio bus ----------
function loadPrefs() {
  try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && typeof o === 'object') return { on: o.on !== false, volume: Math.min(1, Math.max(0, Number(o.volume ?? 0.5) || 0)) }; } catch (e) { /* storage blocked */ }
  return { on: true, volume: 0.5 };
}
const prefs = loadPrefs(), subs = new Set();
const LEVEL = 1;   // the moods' own trims are set from the offline renders (about -24 dBFS RMS at volume 100%): see docs/AUDIO.md
let engine = null, wantMood = 'day', cand = 'day', candT = 0, stormOn = false;
const seed = (() => { try { const s = new URLSearchParams(globalThis.location?.search || '').get('musicseed'); if (s !== null && s !== '' && Number.isFinite(Number(s))) return Number(s) | 0; } catch (e) { /* no address */ } return (Math.random() * 1e9) | 0; })();
const levelNow = () => (prefs.on && !audio.muted ? prefs.volume * prefs.volume * LEVEL : 0);
function applyLevel() { if (engine) { const l = levelNow(); engine.setLevel(l, audio.ctx.currentTime); engine.setActive(l > 0.0005, audio.ctx.currentTime); } for (const fn of subs) { try { fn(); } catch (e) { /* a listener must not break the others */ } } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* blocked */ } }
audio.onReady((ctx) => {
  try { engine = createMusicEngine(ctx, audio.out, { seed }); engine.setMood(wantMood, ctx.currentTime); engine.setLevel(levelNow(), ctx.currentTime, true); engine.setActive(levelNow() > 0.0005, ctx.currentTime); } catch (e) { engine = null; /* music is a nicety */ }
});
audio.subscribe(applyLevel);

export const music = {
  get enabled() { return prefs.on; },
  get volume() { return prefs.volume; },
  get mood() { return engine ? engine.mood : null; },
  get wanted() { return wantMood; },
  get seed() { return seed; },
  get engine() { return engine; },
  setEnabled(b) { prefs.on = !!b; save(); applyLevel(); },
  setVolume(v) { prefs.volume = Math.min(1, Math.max(0, Number(v) || 0)); save(); applyLevel(); },
  subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  /** The game's rules for the mood. Pure numbers in, no allocation. */
  moodFor(hour, storm, rain, wind, under, town) {
    if (under) return 'under';
    stormOn = storm > (stormOn ? 0.3 : 0.42) || (rain > 0.75 && wind > 14);
    if (stormOn) return 'storm';
    if (hour < 5.5 || hour >= 20.5) return 'night';
    return town ? 'town' : 'day';
  },
  /** Once per frame. */
  update(dt, hour, storm, rain, wind, under, town) {
    if (!engine) return;
    const m = music.moodFor(hour, storm, rain, wind, under, town);
    if (m !== cand) { cand = m; candT = 0; } else if (candT < 10) candT += dt;
    if (cand !== wantMood && candT >= (cand === 'under' || wantMood === 'under' ? 0.4 : 1.5)) { wantMood = cand; engine.setMood(wantMood, audio.ctx.currentTime); }
    engine.tick(audio.ctx.currentTime);
  },
};

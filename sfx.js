// Tidewright small sound effects on the shared audio bus (audio.js): footsteps, swimming, splashes in and out of the water, oars,
// the cast and the bite. Made in code (filtered noise and short sine thumps); footsteps take recordings once loaded. Each call is cheap, rate-limited, and
// does nothing before the first click or key, while muted, or without Web Audio.
//
//   sfx.step(kind, k, far)   kind 'wood' (boat deck, dock), 'sand' (beach), 'snow', 'ground' (grass, rock) or 'water' (wading); k 0..1 loudness.
//                            far: a friend's footstep, { who, near } (near 1 beside you to 0 out of earshot), limited apart from your own
//   sfx.click()              a small quiet tick for a button in a shop or a menu (every button clicked in the page, below)
//   sfx.stroke(kind)         a swimming stroke at the surface: 'crawl', 'breast' or 'tread'
//   sfx.splash(s, under)     a body or a hand into the water, s 0 (slap) .. 1 (jump from the dock)
//   sfx.oar(inWater, back)   an oar blade going in (with the knock of the oarlock) or coming out (a drip)
//   sfx.cast(p)              a rod cast, p 0..1 the power
//   sfx.nibble(), sfx.bite(), sfx.hook()   the tug on the line, the strike, the fish taking the hook
//   sfx.leaf()               your camera's soft leaf shutter (photocam.js)
//   sfx.pet(kind, k)         the ship's pet: 'meow' | 'mew' | 'purr' | 'chatter' | 'squawk' | 'whistle' | 'chirp'; k 0..1 how near
//   sfx.coins(gain)          a few coins counted onto the counter (gain true: a sale or a reward) or one let go (false: a purchase)
//   sfx.chime(k)             a soft two-note chime for news (a journal entry, a skill's new title); k 1: three notes (an achievement)
import { audio } from './audio.js';
import { playTake } from './noise.js';

let noiseCtx = null, noise = null;
const lastAt = {}, takes = {};   // takes: recorded footsteps by kind (recordings.js)
function ready() { const c = audio.ctx; return c && c.state === 'running' && !audio.muted ? c : null; }
function noiseOf(c) {
  if (noiseCtx !== c) {
    const n = c.sampleRate * 2; noise = c.createBuffer(1, n, c.sampleRate); const d = noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    noiseCtx = c;
  }
  return noise;
}
const gate = (c, key, gap) => { const t = c.currentTime; if (t - (lastAt[key] ?? -9) < gap) return false; lastAt[key] = t; return true; };
const vary = (x, r = 0.12) => x * (1 + (Math.random() * 2 - 1) * r);

/** A burst of filtered noise: `type` filter swept f0 to f1 over dur, a linear start of att seconds, then an exponential tail. */
function burst(c, at, { type = 'lowpass', f0, f1 = f0, q = 0.7, dur, att = 0.01, gain, under = false }) {
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseOf(c); s.playbackRate.value = vary(1, 0.15);
  f.type = type; f.Q.value = q;
  const top = under ? 650 : 1e9; f.frequency.setValueAtTime(Math.min(f0, top), at); f.frequency.exponentialRampToValueAtTime(Math.max(60, Math.min(f1, top)), at + dur);
  g.gain.value = 0; g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(gain * (under ? 0.8 : 1), at + att); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f); f.connect(g); g.connect(audio.out); s.start(at, Math.random() * 1.5, dur + 0.05);
}
/** A short sine thump gliding down. */
function thump(c, at, f0, f1, dur, gain, type = 'sine') {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + dur);
  g.gain.value = 0; g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(gain, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g); g.connect(audio.out); o.start(at); o.stop(at + dur + 0.03);
}

export const sfx = {
  /** Recorded takes for a kind of footstep ('wood', 'sand', 'snow', 'ground'); the rest stay code-made. */
  useRecording(kind, rec) { if (!rec?.buffer) return false; takes[kind] = rec; return true; },
  step(kind = 'ground', k = 1, far = null) {
    const c = ready(); if (!c || !gate(c, far ? 'step:' + far.who : 'step', 0.1)) return;
    const t = c.currentTime + 0.005, v = Math.min(1, Math.max(0.2, k)) * (far ? Math.min(1, Math.max(0, far.near)) : 1);
    if (!(v > 0.01)) return;
    try {
      if (takes[kind]) { playTake(c, takes[kind], audio.out, t, { gain: v, rate: vary(1, 0.06) }); return; }
      if (kind === 'wood') {
        thump(c, t, vary(125), 70, 0.09, 0.045 * v);
        burst(c, t, { type: 'bandpass', f0: vary(780), f1: 520, q: 1.1, dur: 0.07, att: 0.003, gain: 0.07 * v });
        burst(c, t, { type: 'lowpass', f0: 2400, f1: 1200, dur: 0.03, att: 0.002, gain: 0.025 * v });
      } else if (kind === 'sand') {
        burst(c, t, { type: 'lowpass', f0: vary(1200), f1: 450, dur: 0.14, att: 0.02, gain: 0.10 * v });
        burst(c, t + 0.035, { type: 'bandpass', f0: 2200, q: 0.8, dur: 0.05, att: 0.01, gain: 0.04 * v });
      } else if (kind === 'snow') {   // the crust gives, then the dry snow packs under the sole: two soft crunches close together
        burst(c, t, { type: 'lowpass', f0: vary(900), f1: 380, dur: 0.12, att: 0.015, gain: 0.07 * v });
        burst(c, t + 0.02, { type: 'bandpass', f0: vary(2700, 0.12), f1: 1500, q: 1.4, dur: 0.09, att: 0.012, gain: 0.045 * v });
        burst(c, t + 0.075, { type: 'bandpass', f0: vary(1900, 0.15), f1: 1100, q: 1.8, dur: 0.07, att: 0.01, gain: 0.032 * v });
      } else if (kind === 'water') {
        burst(c, t, { type: 'bandpass', f0: vary(600), f1: 1500, q: 0.8, dur: 0.22, att: 0.03, gain: 0.12 * v });
        burst(c, t + 0.04, { type: 'lowpass', f0: 2000, f1: 800, dur: 0.13, att: 0.01, gain: 0.06 * v });
      } else {
        burst(c, t, { type: 'lowpass', f0: vary(850), f1: 350, dur: 0.1, att: 0.01, gain: 0.09 * v });
        thump(c, t, vary(95), 60, 0.07, 0.04 * v);
      }
    } catch (e) { /* sound is a nicety */ }
  },
  click() {
    const c = ready(); if (!c || !gate(c, 'click', 0.05)) return;
    const t = c.currentTime + 0.005;
    try { thump(c, t, vary(520, 0.06), 300, 0.03, 0.022, 'triangle'); burst(c, t, { type: 'bandpass', f0: 2600, q: 1.6, dur: 0.018, att: 0.002, gain: 0.018 }); } catch (e) { /* sound is a nicety */ }
  },
  stroke(kind = 'crawl') {
    const c = ready(); if (!c || !gate(c, 'stroke', 0.25)) return;
    const t = c.currentTime + 0.005;
    try {
      if (kind === 'tread') { thump(c, t, vary(190), 300, 0.08, 0.03); burst(c, t, { f0: 750, f1: 350, dur: 0.22, att: 0.04, gain: 0.07 }); }
      else if (kind === 'breast') burst(c, t, { type: 'bandpass', f0: 450, f1: 1300, q: 0.8, dur: 0.4, att: 0.1, gain: 0.10 });
      else { burst(c, t, { type: 'bandpass', f0: vary(550), f1: 1700, q: 0.9, dur: 0.26, att: 0.05, gain: 0.10 }); thump(c, t + 0.02, vary(210), 120, 0.05, 0.025); }
    } catch (e) { /* sound is a nicety */ }
  },
  splash(s = 0.5, under = false) {
    const c = ready(); if (!c || !gate(c, 'splash', 0.1)) return;
    const t = c.currentTime + 0.005, v = Math.min(1, Math.max(0.1, s)), dur = 0.25 + 0.65 * v;
    try {
      thump(c, t, vary(150), 55, 0.14, 0.08 * v);
      burst(c, t, { f0: 1100 + 1500 * v, f1: 260, dur, att: 0.012, gain: 0.19 * v, under });
      if (v > 0.5 && !under) for (let i = 0; i < 3; i++) thump(c, t + 0.12 + i * 0.06 + Math.random() * 0.04, vary(380), 700, 0.07, 0.025 * v);   // the bubbles that follow a big one
    } catch (e) { /* sound is a nicety */ }
  },
  oar(inWater, back = false) {
    const c = ready(); if (!c || !gate(c, inWater ? 'oarIn' : 'oarOut', 0.2)) return;
    const t = c.currentTime + 0.005;
    try {
      if (inWater) {
        burst(c, t, { type: 'bandpass', f0: back ? 700 : 950, f1: 600, q: 0.9, dur: 0.12, att: 0.008, gain: 0.14 });
        burst(c, t + 0.01, { f0: 2000, f1: 500, dur: 0.22, att: 0.01, gain: 0.07 });
        thump(c, t, vary(320), 210, 0.05, 0.05, 'triangle'); burst(c, t, { type: 'bandpass', f0: 1800, q: 1.4, dur: 0.02, att: 0.002, gain: 0.03 });   // the knock of the oarlock
      } else {
        burst(c, t, { type: 'bandpass', f0: 1400, q: 1, dur: 0.09, att: 0.01, gain: 0.05 });
        for (let i = 0; i < 2; i++) thump(c, t + 0.05 + i * 0.07, vary(520), 850, 0.05, 0.015);   // drips
      }
    } catch (e) { /* sound is a nicety */ }
  },
  cast(p = 0.5) {
    const c = ready(); if (!c || !gate(c, 'cast', 0.4)) return;
    const t = c.currentTime + 0.005, v = Math.min(1, Math.max(0, p));
    try {
      burst(c, t, { type: 'bandpass', f0: 350, f1: 2400, q: 1.1, dur: 0.22 + 0.2 * v, att: 0.06, gain: 0.10 + 0.08 * v });
      burst(c, t + 0.05, { type: 'bandpass', f0: 3200, f1: 2600, q: 3, dur: 0.14, att: 0.02, gain: 0.015 + 0.015 * v });   // the thin sing of the line
    } catch (e) { /* sound is a nicety */ }
  },
  nibble() {
    const c = ready(); if (!c || !gate(c, 'nibble', 0.15)) return;
    const t = c.currentTime + 0.005;
    try { thump(c, t, vary(210), 120, 0.05, 0.05); burst(c, t, { type: 'bandpass', f0: 1100, q: 1.2, dur: 0.05, att: 0.004, gain: 0.09 }); } catch (e) { /* sound is a nicety */ }
  },
  bite() {
    const c = ready(); if (!c || !gate(c, 'bite', 0.3)) return;
    const t = c.currentTime + 0.005;
    try {
      thump(c, t, 190, 80, 0.1, 0.12); burst(c, t, { type: 'bandpass', f0: 1200, q: 1, dur: 0.09, att: 0.005, gain: 0.10 });
      thump(c, t + 0.07, 660, 640, 0.22, 0.04, 'triangle');   // a soft bright note under the tug so it cannot be missed
    } catch (e) { /* sound is a nicety */ }
  },
  hook(q = 0.8) {   // q: how well the hook went in (fight.js); a solid strike thumps, a poor one only ticks
    const c = ready(); if (!c || !gate(c, 'hook', 0.3)) return;
    const t = c.currentTime + 0.005, v = Math.min(1, Math.max(0.3, q));
    try { thump(c, t, 200, 90, 0.14, 0.10 * v); burst(c, t, { type: 'bandpass', f0: 2600, f1: 1800, q: 2.5, dur: 0.16, att: 0.01, gain: 0.07 }); } catch (e) { /* sound is a nicety */ }
  },
  // ---- fishing (Phase 6): the reel's drag knob, the lure going in, the rod, nets, the gaff, a parted line
  drag(up = true) {
    const c = ready(); if (!c || !gate(c, 'drag', 0.03)) return;
    try { burst(c, c.currentTime + 0.003, { type: 'bandpass', f0: up ? 3400 : 2600, q: 6, dur: 0.025, att: 0.002, gain: 0.06 }); } catch (e) { /* sound is a nicety */ }
  },
  plop(k = 0.6) {
    const c = ready(); if (!c || !gate(c, 'plop', 0.2)) return;
    const t = c.currentTime + 0.005;
    try { thump(c, t, vary(260 - 110 * k), 70, 0.07 + 0.06 * k, 0.04 + 0.07 * k); burst(c, t + 0.01, { type: 'bandpass', f0: 1800, f1: 900, q: 0.9, dur: 0.12 + 0.1 * k, att: 0.008, gain: 0.03 + 0.05 * k }); } catch (e) { /* sound is a nicety */ }
  },
  creak(k = 0.5) {   // a loaded rod: a short dry groan of cork and cane
    const c = ready(); if (!c || !gate(c, 'creak', 0.5)) return;
    const t = c.currentTime + 0.005;
    try { burst(c, t, { type: 'bandpass', f0: vary(520), f1: vary(380), q: 9, dur: 0.16 + 0.1 * k, att: 0.03, gain: 0.03 + 0.05 * k }); burst(c, t + 0.07, { type: 'bandpass', f0: vary(760), f1: vary(610), q: 11, dur: 0.1, att: 0.02, gain: 0.02 + 0.03 * k }); } catch (e) { /* sound is a nicety */ }
  },
  lineSnap() {
    const c = ready(); if (!c || !gate(c, 'lineSnap', 0.5)) return;
    const t = c.currentTime + 0.005;
    try { burst(c, t, { type: 'highpass', f0: 3800, q: 0.8, dur: 0.03, att: 0.001, gain: 0.16 }); thump(c, t, 1900, 500, 0.09, 0.06, 'triangle'); } catch (e) { /* sound is a nicety */ }
  },
  netScoop() {
    const c = ready(); if (!c || !gate(c, 'netScoop', 0.3)) return;
    const t = c.currentTime + 0.005;
    try { burst(c, t, { type: 'bandpass', f0: 500, f1: 1600, q: 0.8, dur: 0.3, att: 0.08, gain: 0.07 }); burst(c, t + 0.22, { type: 'highpass', f0: 2600, q: 0.7, dur: 0.35, att: 0.02, gain: 0.03 }); } catch (e) { /* sound is a nicety */ }
  },
  netThrow(k = 0.6) {   // a cast net opening in the air, then its lead line hitting the water all round
    const c = ready(); if (!c || !gate(c, 'netThrow', 0.5)) return;
    const t = c.currentTime + 0.005;
    try { burst(c, t, { type: 'bandpass', f0: 300, f1: 1500, q: 0.9, dur: 0.4, att: 0.12, gain: 0.05 + 0.05 * k }); } catch (e) { /* sound is a nicety */ }
  },
  gaff() {
    const c = ready(); if (!c || !gate(c, 'gaff', 0.4)) return;
    const t = c.currentTime + 0.005;
    try { burst(c, t, { type: 'bandpass', f0: 900, f1: 2200, q: 1.2, dur: 0.14, att: 0.05, gain: 0.06 }); thump(c, t + 0.3, 150, 60, 0.12, 0.12); } catch (e) { /* sound is a nicety */ }
  },
  leaf() {   // your camera (photocam.js): a small leaf shutter, one soft click with a faint second
    const c = ready(); if (!c || !gate(c, 'leaf', 0.15)) return;
    const t = c.currentTime + 0.005;
    try { burst(c, t, { type: 'bandpass', f0: 3400, q: 3, dur: 0.018, att: 0.001, gain: 0.05 }); burst(c, t + 0.035, { type: 'bandpass', f0: 2600, q: 3, dur: 0.02, att: 0.001, gain: 0.025 }); } catch (e) { /* sound is a nicety */ }
  },
  shutter() {   // the photograph: a plate camera's leaf shutter, two dry clicks
    const c = ready(); if (!c || !gate(c, 'shutter', 0.4)) return;
    const t = c.currentTime + 0.005;
    try { burst(c, t, { type: 'bandpass', f0: 2900, q: 4, dur: 0.02, att: 0.001, gain: 0.09 }); burst(c, t + 0.09, { type: 'bandpass', f0: 2100, q: 4, dur: 0.03, att: 0.001, gain: 0.07 }); } catch (e) { /* sound is a nicety */ }
  },
  sting(kind = 'spines') {
    const c = ready(); if (!c || !gate(c, 'sting', 0.5)) return;
    const t = c.currentTime + 0.005;
    try {
      if (kind === 'shock') { for (let i = 0; i < 5; i++) burst(c, t + i * 0.035, { type: 'bandpass', f0: vary(2400, 0.3), q: 3, dur: 0.02, att: 0.001, gain: 0.07 }); }
      else thump(c, t, 420, 180, 0.09, 0.08, 'triangle');
    } catch (e) { /* sound is a nicety */ }
  },
  /** A hull striking rock, reef or the bottom: a dull wooden knock and a grind, k 0..1 by how hard (about 3 to 12 knots). Gentle. */
  hit(k = 0.5) {
    const c = ready(); if (!c || !gate(c, 'hullhit', 0.25)) return;
    const t = c.currentTime + 0.005, v = Math.min(1, Math.max(0.15, k));
    try {
      thump(c, t, vary(95), 48, 0.18 + 0.12 * v, 0.10 + 0.10 * v);
      burst(c, t, { type: 'lowpass', f0: 900 + 600 * v, f1: 260, q: 0.8, dur: 0.14 + 0.22 * v, att: 0.004, gain: 0.07 + 0.08 * v });
      burst(c, t + 0.03, { type: 'bandpass', f0: vary(520), f1: 300, q: 1.2, dur: 0.18 + 0.3 * v, att: 0.04, gain: 0.03 + 0.04 * v });   // the grind
    } catch (e) { /* sound is a nicety */ }
  },
  /** Canvas tearing: a short dry rasp rising in pitch. */
  rip() {
    const c = ready(); if (!c || !gate(c, 'rip', 0.8)) return;
    const t = c.currentTime + 0.005;
    try {
      burst(c, t, { type: 'bandpass', f0: 1500, f1: 3600, q: 1.6, dur: 0.38, att: 0.03, gain: 0.07 });
      burst(c, t + 0.06, { type: 'highpass', f0: 2600, f1: 4200, q: 0.7, dur: 0.22, att: 0.02, gain: 0.03 });
    } catch (e) { /* sound is a nicety */ }
  },
  /** The ship's pet (pet.js): kind 'meow' | 'mew' | 'purr' | 'chatter' | 'squawk' | 'whistle' | 'chirp'; k 0..1 how near (the volume). All soft. */
  pet(kind = 'meow', k = 1) {
    const c = ready(); if (!c || !gate(c, 'pet-' + kind, kind === 'purr' ? 0.8 : 0.25)) return;
    const t = c.currentTime + 0.005, v = Math.min(1, Math.max(0.05, k));
    try {
      if (kind === 'meow' || kind === 'mew') {
        const long = kind === 'meow', f = vary(long ? 520 : 760, 0.1), dur = long ? 0.55 : 0.26;
        // a glide up and down through a vowel-ish band: two detuned triangles under a moving bandpass, a breath of noise at the start
        for (const d of [1, 1.012]) {
          const o = c.createOscillator(), g = c.createGain(), bp = c.createBiquadFilter();
          o.type = 'triangle'; o.frequency.setValueAtTime(f * d * 0.85, t); o.frequency.linearRampToValueAtTime(f * d * 1.25, t + dur * 0.35); o.frequency.linearRampToValueAtTime(f * d * 0.8, t + dur);
          bp.type = 'bandpass'; bp.Q.value = 2.2; bp.frequency.setValueAtTime(900, t); bp.frequency.linearRampToValueAtTime(1700, t + dur * 0.4); bp.frequency.linearRampToValueAtTime(1000, t + dur);
          g.gain.value = 0; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05 * v, t + 0.06); g.gain.setValueAtTime(0.05 * v, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          o.connect(bp); bp.connect(g); g.connect(audio.out); o.start(t); o.stop(t + dur + 0.03);
        }
        burst(c, t, { type: 'bandpass', f0: 2400, q: 1.5, dur: 0.07, att: 0.01, gain: 0.012 * v });
      } else if (kind === 'purr') {
        // filtered noise whose loudness pulses about 25 times a second, for a second and a half
        const dur = 1.6, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), depth = c.createGain();
        s.buffer = noiseOf(c); s.loop = true; f.type = 'lowpass'; f.frequency.value = 260; f.Q.value = 0.8;
        g.gain.value = 0; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.03 * v, t + 0.25); g.gain.setValueAtTime(0.03 * v, t + dur - 0.4); g.gain.linearRampToValueAtTime(0.0001, t + dur);
        lfo.frequency.value = vary(25, 0.06); depth.gain.value = 0.02 * v; lfo.connect(depth); depth.connect(g.gain);
        s.connect(f); f.connect(g); g.connect(audio.out); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05); lfo.start(t); lfo.stop(t + dur + 0.05);
      } else if (kind === 'chatter') {
        // the quick clicking cats make at birds
        for (let i = 0; i < 6; i++) thump(c, t + i * 0.055, vary(1500, 0.1), 900, 0.03, 0.02 * v, 'square');
      } else if (kind === 'squawk') {
        const f = vary(820, 0.1), dur = 0.34;
        for (const d of [1, 1.5]) {
          const o = c.createOscillator(), g = c.createGain(), bp = c.createBiquadFilter();
          o.type = 'sawtooth'; o.frequency.setValueAtTime(f * d, t); o.frequency.linearRampToValueAtTime(f * d * 1.5, t + 0.07); o.frequency.exponentialRampToValueAtTime(f * d * 0.7, t + dur);
          bp.type = 'bandpass'; bp.Q.value = 1.6; bp.frequency.setValueAtTime(1600, t); bp.frequency.linearRampToValueAtTime(2600, t + 0.08); bp.frequency.linearRampToValueAtTime(1500, t + dur);
          g.gain.value = 0; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.045 * v / d, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          o.connect(bp); bp.connect(g); g.connect(audio.out); o.start(t); o.stop(t + dur + 0.03);
        }
      } else if (kind === 'whistle') {
        for (const [dt, f0, f1] of [[0, 1500, 2300], [0.2, 2200, 1600]]) thump(c, t + dt, vary(f0, 0.04), f1, 0.18, 0.03 * v, 'sine');
      } else {
        for (let i = 0; i < 3; i++) thump(c, t + i * 0.09, vary(2400, 0.08), 3000, 0.05, 0.02 * v, 'sine');
      }
    } catch (e) { /* sound is a nicety */ }
  },
  /** Coins (feel.js): gain true, three or four small clinks counted out, a little brighter each; false, a single softer one. */
  coins(gain = true) {
    const c = ready(); if (!c || !gate(c, 'coins', 0.12)) return;
    const t = c.currentTime + 0.005;
    try {
      const n = gain ? 3 + (Math.random() < 0.5 ? 1 : 0) : 1;
      for (let i = 0; i < n; i++) {
        const at = t + i * vary(0.065, 0.2), f = vary(gain ? 2900 + i * 180 : 2500, 0.05), g = gain ? 0.022 : 0.016;
        thump(c, at, f, f * 0.97, 0.07, g, 'triangle'); thump(c, at, f * 2.76, f * 2.7, 0.04, g * 0.35, 'sine');   // the ring and its bright overtone
        burst(c, at, { type: 'bandpass', f0: 5200, q: 2.5, dur: 0.012, att: 0.001, gain: g * 0.8 });   // the tick of metal on wood
      }
    } catch (e) { /* sound is a nicety */ }
  },
  /** A soft chime (feel.js): two bell-like notes a fifth apart, k 1 adds the octave (an achievement). Short and low in the mix. */
  chime(k = 0.5) {
    const c = ready(); if (!c || !gate(c, 'chime', 0.5)) return;
    const t = c.currentTime + 0.01, g = 0.018 + 0.01 * Math.min(1, Math.max(0, k)), notes = k >= 1 ? [784, 1175, 1568] : [784, 1175];
    try {
      notes.forEach((f, i) => { const at = t + i * 0.11; thump(c, at, f, f * 0.995, 0.55, g, 'sine'); thump(c, at, f * 2, f * 1.99, 0.25, g * 0.25, 'sine'); });
    } catch (e) { /* sound is a nicety */ }
  },
  /** One stroke of the hand bilge pump (call about twice a second while pumping): a wheeze of the leather, then water in a gush. */
  pump() {
    const c = ready(); if (!c || !gate(c, 'pump', 0.3)) return;
    const t = c.currentTime + 0.005;
    try {
      burst(c, t, { type: 'bandpass', f0: vary(420), f1: 300, q: 1.8, dur: 0.16, att: 0.02, gain: 0.05 });
      burst(c, t + 0.12, { type: 'lowpass', f0: vary(1100), f1: 380, dur: 0.24, att: 0.03, gain: 0.07 });
      thump(c, t + 0.15, vary(180), 120, 0.1, 0.025, 'triangle');
    } catch (e) { /* sound is a nicety */ }
  },
};
// (the offline audio test reaches the cues from here)
(globalThis.__twAudio ??= {}).sfx = sfx;

// Every button in a shop or a menu ticks as it is pressed (mouse, touch, keys or controller: all end in a click). Caught on the way
// down, since the panels stop the event from travelling back up.
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('click', (e) => { const b = e.target && e.target.closest && e.target.closest('button'); if (b && !b.disabled) sfx.click(); }, true);
}

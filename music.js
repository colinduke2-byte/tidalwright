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
import { CUES, CUE_IDS } from './cues.js';
import { glideFor, restGain, newRest, REST } from './mix.js';

const KEY = 'tidewright.music.v1';
export const MOODS = ['day', 'night', 'storm', 'under', 'town', ...CUE_IDS];   // the five first moods, then the cues of the Phase 9 draft (cues.js)
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], lydian: [0, 2, 4, 6, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10] };
// which chord roots (scale degrees, 0 = tonic) may follow which
const MOVES = {
  major: { 0: [3, 4, 5, 1, 2], 1: [4, 3, 0], 2: [5, 3], 3: [0, 4, 1, 5], 4: [0, 5, 3], 5: [3, 1, 4, 0] },
  lydian: { 0: [1, 4, 5, 2], 1: [0, 4, 5], 2: [5, 1, 4], 4: [0, 5, 1], 5: [1, 4, 0, 2] },
  aeolian: { 0: [5, 6, 3, 2], 2: [6, 5, 3], 3: [0, 6, 5], 4: [0, 5], 5: [6, 2, 3, 0], 6: [0, 2, 5] },
  dorian: { 0: [3, 6, 2, 4], 2: [6, 3, 0], 3: [0, 6, 2], 4: [0, 3], 6: [0, 3, 2] },
};
const SR = 22050;   // the plucks are rendered at 22.05 kHz: warm instruments have nothing above 11 kHz, and it halves memory and work
// Two instruments, both plucked nylon strings: a classical guitar and a ukulele. (Night, storm and underwater are the same guitar, played softly or low
// and heard through the mood's lowpass: fewer instruments, each one recognisable.)
//   t60/tilt: seconds for the string to fall 60 dB at f0 and how much faster higher notes die (T60 = t60 * (f0/f)^tilt, clamped to tmin..tmax)
//   lp: pluck brightness, [soft, hard] (excitation lowpass, 0..1). disp: string stiffness (negative: upper partials slightly sharp).
//   body: [Hz, Q, gain] resonances of the body that ring after the pluck; thump: top-plate knock (Hz, level); click: finger and string noise at the attack.
export const STRINGS = [
  { name: 'guitar', t60: 3.0, f0: 110, tilt: 0.75, tmin: 0.5, tmax: 3.4, lp: [0.16, 0.5], pick: 0.2, disp: -0.07, shelf: 0.3, gain: 1.0,
    body: [[98, 9, 0.55], [205, 9, 0.5], [410, 10, 0.32], [1250, 8, 0.12]], thump: [104, 0.28], click: 0.1 },
  { name: 'ukulele', t60: 1.3, f0: 262, tilt: 0.7, tmin: 0.3, tmax: 1.5, lp: [0.3, 0.62], pick: 0.14, disp: -0.05, shelf: 0.15, gain: 0.95,
    body: [[290, 9, 0.5], [530, 9, 0.38], [1080, 8, 0.2]], thump: [270, 0.2], click: 0.09 },
  // Phase 9: a five-string banjo: steel strings over a drum head, so a bright, short note with a hard knock (the head) and a ring near 2 kHz
  { name: 'banjo', t60: 0.9, f0: 196, tilt: 0.8, tmin: 0.22, tmax: 1.1, lp: [0.42, 0.75], pick: 0.1, disp: -0.04, shelf: 0.08, gain: 0.8,
    body: [[420, 6, 0.45], [980, 7, 0.4], [2100, 6, 0.3]], thump: [330, 0.35], click: 0.14 },
];
const STR = { guitar: 0, ukulele: 1, banjo: 2 };

// per-mood settings. mel: [lowest, highest] melody degree; the others are described in the header
const MD = {
  day: { mode: 'major', bpm: 84, str: 0, cut: 5200, trim: 0.30, send: 0.2, pat: 'pick', pad: 0.25, padBars: 2, flavor: ['triad', 'triad', 'add9'], mel: [10, 17], melP: 0.55, restPhrase: 0.22, copy: 0.6, vel: 0.85, perc: 'day' },
  town: { mode: 'major', bpm: 104, str: 1, cut: 6500, trim: 0.39, send: 0.14, pat: 'strum', pad: 0.1, padBars: 2, flavor: ['triad', 'triad', 'add9'], mel: [11, 18], melP: 0.5, restPhrase: 0.3, copy: 0.7, vel: 0.9, perc: 'town' },
  night: { mode: 'lydian', bpm: 58, str: 0, cut: 2600, trim: 0.285, send: 0.4, pat: 'sparse', pad: 0.6, padBars: 1, flavor: ['add9', 'sus2', 'triad'], mel: [12, 19], melP: 0.3, restPhrase: 0.4, copy: 0.4, vel: 0.7, perc: 'none' },
  storm: { mode: 'aeolian', bpm: 64, str: 0, cut: 1500, trim: 0.23, send: 0.32, pat: 'low', pad: 0.6, padBars: 1, flavor: ['open', 'sus2', 'open'], mel: [7, 13], melP: 0.26, restPhrase: 0.5, copy: 0.5, vel: 0.8, perc: 'storm' },
  under: { mode: 'lydian', bpm: 48, str: 0, cut: 700, trim: 0.28, send: 0.7, pat: 'drift', pad: 0.6, padBars: 1, flavor: ['sus2', 'sus2', 'add9'], mel: [11, 17], melP: 0.22, restPhrase: 0.45, copy: 0.3, vel: 0.75, perc: 'none' },
  // Phase 9 cues (cues.js CUES: name, tempo, metre and instruments come from docs/drafts/phase9-music-sound.md section 1). Extra fields:
  //   spb steps (eighths) in a bar, beat eighths in a beat (3 in 6/8, where the tempo counts dotted quarters), strong steps that take
  //   chord tones, w how likely a melody note is on each step; lead / lead2 the melody voices (lead2 answers in bars 3 and 4: call
  //   and answer), bass 'rumba' for the rumba box; thinKeep what still plays when the cue is thinned ('comp' or 'perc').
  fair: { mode: 'major', bpm: CUES.fair.bpm, str: 0, cut: 5600, trim: 0.27, send: 0.18, pat: 'strum', pad: 0, padBars: 2, flavor: ['triad', 'triad', 'add9'], mel: [11, 18], melP: 0.6, restPhrase: 0.18, copy: 0.65, vel: 0.85, perc: 'calypso', lead: 'fiddle', thinKeep: 'comp' },
  squall: { mode: 'aeolian', bpm: CUES.squall.bpm, beat: 3, spb: 6, strong: [0, 3], w: [1, 0.3, 0.45, 0.85, 0.3, 0.45], str: 0, cut: 4200, trim: 0.26, send: 0.22, pat: 'none', pad: 0, padBars: 1, flavor: ['open', 'sus2', 'open'], mel: [9, 15], melP: 0.5, restPhrase: 0.25, copy: 0.6, vel: 0.9, perc: 'bele', lead: 'fiddle', thinKeep: 'perc' },
  nightsea: { mode: 'lydian', bpm: CUES.nightsea.bpm, spb: 6, strong: [0], w: [1, 0.25, 0.7, 0.3, 0.75, 0.3], str: 0, cut: 3000, trim: 0.27, send: 0.38, pat: 'waltz', pad: 0.25, padBars: 1, flavor: ['add9', 'sus2', 'triad'], mel: [11, 18], melP: 0.45, restPhrase: 0.45, copy: 0.5, vel: 0.7, perc: 'none', lead: 'fiddle', lead2: 'flute', thinKeep: 'comp' },
  quay: { mode: 'major', bpm: CUES.quay.bpm, spb: 4, strong: [0, 2], w: [1, 0.45, 0.85, 0.5], str: 2, cut: 6200, trim: 0.27, send: 0.15, pat: 'twofour', pad: 0, padBars: 2, flavor: ['triad', 'triad', 'add9'], mel: [9, 16], melP: 0.7, restPhrase: 0.15, copy: 0.6, vel: 0.85, perc: 'biguine', lead: 'clarinet', lead2: 'trombone', thinKeep: 'comp' },
  tavern: { mode: 'major', bpm: CUES.tavern.bpm, str: 2, cut: 5200, trim: 0.23, send: 0.25, pat: 'pick', pad: 0, padBars: 2, flavor: ['triad', 'triad', 'add9'], mel: [14, 21], melP: 0.62, restPhrase: 0.15, copy: 0.65, vel: 0.85, perc: 'quelbe', lead: 'flute', thinKeep: 'comp' },
  reefdive: { mode: 'lydian', bpm: CUES.reefdive.bpm, spb: 4, strong: [0, 2], w: [1, 0.3, 0.7, 0.35], str: 0, cut: 2600, trim: 0.27, send: 0.5, pat: 'reef', pad: 0.3, padBars: 1, flavor: ['add9', 'sus2', 'triad'], mel: [14, 20], melP: 0.5, restPhrase: 0.35, copy: 0.5, vel: 0.7, perc: 'jingping', lead: 'flute', thinKeep: 'comp' },
  ruins: { mode: 'dorian', bpm: CUES.ruins.bpm, str: 0, cut: 2400, trim: 0.28, send: 0.55, pat: 'none', pad: 0.35, padBars: 1, flavor: ['sus2', 'open', 'sus2'], mel: [11, 17], melP: 0.4, restPhrase: 0.4, copy: 0.8, vel: 0.7, perc: 'muted', lead: 'flute', lead2: 'fiddle', thinKeep: 'perc' },
  bigfish: { mode: 'dorian', bpm: CUES.bigfish.bpm, spb: 4, strong: [0, 2], w: [1, 0.5, 0.9, 0.5], str: 0, cut: 5000, trim: 0.25, send: 0.12, pat: 'none', pad: 0, padBars: 1, flavor: ['triad', 'open', 'triad'], mel: [10, 17], melP: 0.75, restPhrase: 0.1, copy: 0.55, vel: 0.95, perc: 'haul', lead: 'fiddle', thinKeep: 'perc' },
  home: { mode: 'major', bpm: CUES.home.bpm, str: 0, cut: 5000, trim: 0.28, send: 0.2, pat: 'mento', pad: 0, padBars: 2, flavor: ['triad', 'triad', 'add9'], mel: [11, 18], melP: 0.55, restPhrase: 0.25, copy: 0.6, vel: 0.85, perc: 'mento', lead: 'banjo', bass: 'rumba', thinKeep: 'comp' },
  festival: { mode: 'dorian', bpm: CUES.festival.bpm, str: 0, cut: 5200, trim: 0.27, send: 0.2, pat: 'none', pad: 0, padBars: 1, flavor: ['triad', 'triad', 'open'], mel: [10, 16], melP: 0.6, restPhrase: 0.05, copy: 0.9, vel: 0.9, perc: 'gwoka', lead: 'voice', lead2: 'chorus', thinKeep: 'perc' },
};
// Phase 9: the other instruments, made in code. Sustained voices (an oscillator through filters, a breath or bow envelope, vibrato that
// comes in after the note starts): wave, atk/rel (s), vib [Hz, cents, delay s], oct (semitones added), gain; per voice:
//   fiddle    a bowed string: sawtooth, a lowpass that follows the note, a bridge hill near 2.8 kHz
//   flute     wooden or bamboo flute: a sine with a little triangle and a breath (noise at the note's pitch)
//   clarinet  odd harmonics (square) through a lowpass at a few times the note
//   trombone  sawtooth whose lowpass opens as the note speaks (the brass bloom), a scoop up into the note, an octave down
//   voice     a sung 'ah': sawtooth through three vowel formants; chorus = two answering voices, one an octave below
export const INSTR = {
  fiddle: { wave: 'sawtooth', atk: 0.07, rel: 0.16, vib: [5.6, 14, 0.22], oct: 0, gain: 0.16, lp: 7, lpMax: 5200, hill: [2800, 1.2, 5] },
  flute: { wave: 'sine', atk: 0.06, rel: 0.12, vib: [5.0, 10, 0.25], oct: 0, gain: 0.34, tri: 0.12, breath: [6, 0.05] },
  clarinet: { wave: 'square', atk: 0.04, rel: 0.1, vib: [4.5, 6, 0.3], oct: 0, gain: 0.12, lp: 4, lpMax: 4200 },
  trombone: { wave: 'sawtooth', atk: 0.05, rel: 0.15, vib: [5.0, 8, 0.3], oct: -12, gain: 0.15, bloom: [1.3, 4.5, 3.2], scoop: -40 },
  voice: { wave: 'sawtooth', atk: 0.09, rel: 0.2, vib: [5.5, 22, 0.2], oct: 0, gain: 0.22, formants: [[750, 8, 1], [1150, 10, 0.5], [2800, 12, 0.22]] },
  chorus: { wave: 'sawtooth', atk: 0.12, rel: 0.24, vib: [5.2, 18, 0.15], oct: 0, gain: 0.15, formants: [[700, 7, 1], [1100, 9, 0.5], [2700, 11, 0.2]], spread: 9, low: 0.6 },
};
// Percussion (levels and pitches): drum [Hz, decay s], slap [Hz, Q, decay]; sticks (the tibwa); triangle partials [Hz] and decays; rasp the
// gourd or the gwaj scraper [Hz, Q, strokes per second]; clap the wooden clappers; rumba the rumba box (a low plucked tongue).
export const PERC = {
  drumLo: [92, 0.28], drumHi: [176, 0.16], boula: [78, 0.34], make: [215, 0.13], slap: [1150, 1.4, 0.045],
  sticks: [2600, 5, 0.025, 1900], tri: [[1720, 4650, 7900], [0.9, 0.55, 0.35], 0.06], rasp: [3200, 2.2, 38], clap: [1150, 3, 0.03, 720],
  rumba: [0.45, 0.22, 0.5],   // decay (s), the second partial's level, the knock's level
};
// accompaniment patterns: 9 = bass note, 8 = bass fifth, 0..3 = chord tones of the arpeggio register, 20 = strum down, 21 = strum up, -1 = rest
const PATS = {
  pick: [[9, 2, 1, 3, 8, 2, 1, 3], [9, -1, 1, 2, 8, -1, 2, 3], [9, 2, 3, 2, 8, 1, 2, 1], [9, 0, 1, 2, 3, 2, 1, 0]],
  strum: [[20, -1, 20, 21, -1, 21, 20, 21], [20, -1, -1, 21, 20, -1, 20, 21], [20, 21, -1, 21, 20, -1, 21, -1]],
  sparse: [[9, -1, -1, 1, -1, -1, 2, -1], [9, -1, -1, -1, 2, -1, -1, 3], [9, -1, 1, -1, -1, -1, -1, -1], [9, -1, -1, 2, -1, 1, -1, -1]],
  low: [[9, -1, -1, -1, 8, -1, 1, -1], [9, -1, -1, 1, -1, -1, 8, -1], [9, -1, -1, -1, -1, -1, 8, -1]],
  drift: [[-1, 0, -1, -1, 2, -1, -1, -1], [9, -1, -1, 1, -1, -1, -1, 3], [-1, -1, 1, -1, -1, 2, -1, -1]],
  // Phase 9 (30 = rumba box root, 31 = rumba box fifth)
  none: [[-1, -1, -1, -1, -1, -1, -1, -1]],
  waltz: [[9, -1, 1, 2, 3, 2], [9, -1, 2, -1, 2, -1], [9, -1, -1, 1, -1, 3]],
  twofour: [[9, 1, 8, 2], [9, -1, 8, 1], [9, 2, 3, 2]],
  reef: [[9, -1, 2, -1], [9, 1, -1, 2], [-1, 2, 1, -1]],
  mento: [[30, -1, 20, -1, 31, -1, 20, 21], [30, -1, 20, 30, 31, -1, 20, -1], [30, -1, 20, -1, 31, 31, 20, -1]],
};
const STEP_W = [1, 0.25, 0.55, 0.3, 0.9, 0.25, 0.5, 0.3];   // how likely a melody note is on each eighth of the bar

const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const mod7 = (d) => ((d % 7) + 7) % 7;
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// phase delay (in samples) of the first-order allpass (a + z^-1) / (1 + a z^-1) at angular frequency w
const apDelay = (a, w) => {
  const arg = Math.atan2(-Math.sin(w), a + Math.cos(w)) - Math.atan2(-a * Math.sin(w), 1 + a * Math.cos(w));
  return -arg / w;
};
// add the band-passed copy of x (a resonator at f0 with quality q) into out
function bandAdd(x, out, f0, q, g) {
  const w = 2 * Math.PI * f0 / SR, al = Math.sin(w) / (2 * q), a0 = 1 + al, b0 = al / a0, b2 = -al / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; out[i] += g * v; }
}

/**
 * One plucked note, rendered into a mono AudioBuffer: Karplus-Strong string (tuned delay, frequency-dependent loss from a measured T60,
 * stiffness allpass), then the instrument: body resonances, a top-plate knock, finger and string noise at the attack, a soft high cut.
 * bright 0 = played softly, 1 = played hard (a harder pluck is brighter).
 */
export function ksRender(ctx, midi, P, bright = 1) {
  const f = hz(midi), t60 = Math.min(P.tmax, Math.max(P.tmin, P.t60 * Math.pow(P.f0 / f, P.tilt))), dur = Math.min(P.tmax, Math.max(0.45, t60 * 0.9)), len = Math.floor(SR * dur), y = new Float32Array(len);
  const w0 = 2 * Math.PI * f / SR, loss = Math.pow(10, -3 / (t60 * f)), a = P.disp, D = SR / f - 0.5 - apDelay(a, w0), L = Math.max(2, Math.floor(D)), target = D - L;
  // the fractional delay is a linear interpolation, whose phase delay at the pitch is a little under its coefficient: solve for the coefficient that gives exactly the wanted delay
  const liDelay = (c) => -(Math.atan2(-c * Math.sin(w0), 1 - c + c * Math.cos(w0))) / w0;
  let lo0 = 0, hi0 = 1; for (let it = 0; it < 24; it++) { const mid = (lo0 + hi0) / 2; if (liDelay(mid) < target) lo0 = mid; else hi0 = mid; }
  const frac = (lo0 + hi0) / 2;
  const r = mulberry(midi * 977 + 13 + bright * 31), n = L + 2, e = new Float32Array(n), lpc = P.lp[bright];
  let lp = 0, mean = 0;
  for (let i = 0; i < n; i++) { lp += lpc * (r() * 2 - 1 - lp); e[i] = lp; mean += lp; }
  mean /= n;
  const k = Math.max(1, Math.round(L * P.pick));
  for (let i = 0; i < n; i++) y[i] = (e[i] - mean) - (i >= k ? (e[i - k] - mean) * 0.8 : 0);   // pick-position comb
  let sp = 0;
  for (let i = n; i < len; i++) {
    const d0 = y[i - L] * (1 - frac) + y[i - L - 1] * frac, d1 = y[i - L - 1] * (1 - frac) + y[i - L - 2] * frac, sn = loss * 0.5 * (d0 + d1);
    y[i] = a * sn + sp - a * y[i - 1]; sp = sn;
  }
  // the instrument
  const out = new Float32Array(len); for (let i = 0; i < len; i++) out[i] = y[i];
  for (const [bf, q, g] of P.body) bandAdd(y, out, bf, q, g * (bright ? 1 : 0.8));
  const nth = Math.min(len, Math.floor(SR * 0.06));
  let pk0 = 1e-6; for (let i = 0; i < len; i++) { const v = Math.abs(y[i]); if (v > pk0) pk0 = v; }
  for (let i = 0; i < nth; i++) { const t = i / SR; out[i] += pk0 * P.thump[1] * Math.sin(2 * Math.PI * P.thump[0] * t) * Math.exp(-t / 0.014); }   // the knock of the top plate
  const ncl = Math.min(len, Math.floor(SR * 0.03)); let prev = 0, lo = 0;
  for (let i = 0; i < ncl; i++) { const t = i / SR, w = r() * 2 - 1, hp = w - prev; prev = w; lo += 0.2 * (w - lo); out[i] += pk0 * P.click * (hp * 0.5 * Math.exp(-t / 0.004) + lo * 0.9 * Math.exp(-t / 0.01)) * (bright ? 1 : 0.6); }   // string scrape and finger
  let hs = 0; const sh = P.shelf * (bright ? 0.7 : 1);
  for (let i = 0; i < len; i++) { hs += 0.45 * (out[i] - hs); out[i] = out[i] * (1 - sh) + hs * sh; }   // a soft high cut
  let pk = 1e-6; for (let i = 0; i < len; i++) { const v = Math.abs(out[i]); if (v > pk) pk = v; }
  const g = 0.9 / pk, fadeFrom = Math.floor(len * 0.8);
  for (let i = 0; i < len; i++) { let v = out[i] * g; if (i > fadeFrom) v *= 0.5 + 0.5 * Math.cos(Math.PI * (i - fadeFrom) / (len - fadeFrom)); out[i] = v; }
  const buf = ctx.createBuffer(1, len, SR); buf.copyToChannel(out, 0); return buf;
}

/**
 * The composer and the synthesis. ctx is an AudioContext (or an OfflineAudioContext, for the tests); out is the node it plays into.
 * opts: { seed, record: true keeps every note in engine.log, bpm: a fixed tempo for every mood (music discs; without it each mood has its own) }.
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
  const duck = ctx.createGain(); duck.gain.value = 1;   // Phase 9: the mix rules (mix.js) duck the whole score here
  mix.connect(duck); duck.connect(comp); comp.connect(out);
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
  const bufFor = (midi, k, br) => {
    const key = midi * 8 + k * 2 + br; let b = cache.get(key);
    if (!b) { if (cache.size > 160) cache.delete(cache.keys().next().value); b = ksRender(ctx, midi, STRINGS[k], br); cache.set(key, b); }
    return b;
  };
  const noteLog = (t, voice, midi) => { if (log) log.push({ t, mood, voice, midi }); };
  function pluck(t, midi, vel, k) {
    midi = Math.min(88, midi); const P = STRINGS[k], s = ctx.createBufferSource(); s.buffer = bufFor(midi, k, vel > 0.62 ? 1 : 0);
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * P.gain, t + 0.003);
    s.connect(g); g.connect(bus[mood].input); s.start(t); s.stop(t + P.tmax + 0.05); noteLog(t, 'string', midi);
  }
  function shaker(t, vel) {
    const s = ctx.createBufferSource(); s.buffer = nb; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 5200 + H() * 1200; bp.Q.value = 0.9;
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.5, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.11);
    s.connect(bp); bp.connect(g); g.connect(bus[mood].input); s.start(t, H() * 0.8, 0.13);
  }
  function thump(t, vel, f0) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f0 * 1.6, t); o.frequency.exponentialRampToValueAtTime(f0, t + 0.09);
    g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.9, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g); g.connect(bus[mood].input); o.start(t); o.stop(t + 0.55);
  }
  function padVoice(t, midi, dur, vel, atk) {
    const f = hz(midi), g = ctx.createGain(), o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g2 = ctx.createGain(), rel = Math.min(4, 1.4 + dur * 0.5);
    o1.type = 'sine'; o1.frequency.value = f; o2.type = 'triangle'; o2.frequency.value = f; o2.detune.value = 4 + H() * 4; g2.gain.value = 0.28;
    g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + atk); g.gain.setValueAtTime(vel, t + Math.max(atk, dur - 0.3)); g.gain.setTargetAtTime(0, t + dur, rel / 3);
    o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(bus[mood].input);
    o1.start(t); o2.start(t); const end = t + dur + rel * 1.9 + 0.2; o1.stop(end); o2.stop(end); noteLog(t, 'pad', midi);
  }

  // ---------- Phase 9 voices: sustained melody instruments, hand percussion, the rumba box ----------
  const nodeOut = () => bus[mood].input;
  function vibrato(o, t, V) {   // a slow sine on the detune (cents), coming in after the note has started
    const l = ctx.createOscillator(), g = ctx.createGain(); l.frequency.value = V[0] * (0.95 + H() * 0.1); g.gain.value = 0;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(V[1], t + V[2] + 0.3); l.connect(g); g.connect(o.detune); l.start(t); return l;
  }
  function blow(t, midi, dur, vel, kind) {
    const I = INSTR[kind]; if (!I) return; midi = Math.max(36, Math.min(96, midi + I.oct)); const f = hz(midi);
    const env = ctx.createGain(), end = t + dur + I.rel * 4 + 0.05, peak = vel * I.gain, srcs = [], live = [];   // srcs start at t; live are already started
    env.gain.value = 0; env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(peak, t + I.atk); env.gain.setValueAtTime(peak * 0.85, t + Math.max(I.atk, dur * 0.6));
    env.gain.setTargetAtTime(0, t + dur, I.rel); env.connect(nodeOut());
    const tone = (detune, level) => {
      const o = ctx.createOscillator(); o.type = I.wave; o.frequency.value = f; o.detune.value = detune;
      if (I.scoop) { o.detune.setValueAtTime(detune + I.scoop, t); o.detune.linearRampToValueAtTime(detune, t + 0.07); }
      srcs.push(o); live.push(vibrato(o, t, I.vib)); const g = ctx.createGain(); g.gain.value = level; o.connect(g); return g;
    };
    if (I.formants) {   // sung: one source (or the chorus's three) through the vowel's formants
      const sum = ctx.createGain(); sum.gain.value = 1;
      const add = (src) => { for (const [ff, q, gg] of I.formants) { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = ff; b.Q.value = q; const g = ctx.createGain(); g.gain.value = gg * 4; src.connect(b); b.connect(g); g.connect(sum); } };
      if (I.spread) { const mixv = ctx.createGain(); tone(-I.spread, 0.5).connect(mixv); tone(I.spread, 0.5).connect(mixv); const lo = tone(-1200 + 3, I.low * 0.5); lo.connect(mixv); add(mixv); }
      else add(tone(0, 1));
      sum.connect(env);
    } else if (I.wave === 'sine') {   // the flute: sine, a little triangle, and a breath at the note's pitch
      tone(0, 1).connect(env); const tr = ctx.createOscillator(); tr.type = 'triangle'; tr.frequency.value = f * 2; const tg = ctx.createGain(); tg.gain.value = I.tri; tr.connect(tg); tg.connect(env); srcs.push(tr);
      const n = ctx.createBufferSource(); n.buffer = nb; n.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = I.breath[0];
      const ng = ctx.createGain(); ng.gain.value = I.breath[1] * 6; n.connect(bp); bp.connect(ng); ng.connect(env); n.start(t, H() * 0.5); live.push(n);
    } else {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7;
      if (I.bloom) { lp.frequency.setValueAtTime(f * I.bloom[0], t); lp.frequency.linearRampToValueAtTime(Math.min(6000, f * I.bloom[1]), t + 0.08); lp.frequency.setTargetAtTime(Math.min(5000, f * I.bloom[2]), t + 0.1, 0.2); }
      else lp.frequency.value = Math.min(I.lpMax, f * I.lp);
      tone(0, 1).connect(lp);
      if (I.hill) { const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = I.hill[0]; pk.Q.value = I.hill[1]; pk.gain.value = I.hill[2]; lp.connect(pk); pk.connect(env); } else lp.connect(env);
    }
    for (const o of srcs) { o.start(t); o.stop(end); }
    for (const o of live) o.stop(end);
    noteLog(t, kind, midi);
  }
  function hit(t, f0, decay, vel, slap) {   // a hand drum: a pitched body that falls a little, and the slap of the hand
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f0 * 1.45, t); o.frequency.exponentialRampToValueAtTime(f0, t + 0.05);
    g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + decay);
    o.connect(g); g.connect(nodeOut()); o.start(t); o.stop(t + decay + 0.05);
    if (slap > 0) noiseHit(t, PERC.slap[0] * (0.9 + H() * 0.2), PERC.slap[1], PERC.slap[2], vel * slap);
    noteLog(t, 'drum', Math.round(12 * Math.log2(f0 / 440) + 69));
  }
  function noiseHit(t, f, q, decay, vel) {
    const s = ctx.createBufferSource(); s.buffer = nb; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0005, t + decay);
    s.connect(bp); bp.connect(g); g.connect(nodeOut()); s.start(t, H() * 0.8, decay + 0.03);
  }
  function sticks(t, vel) { noteLog(t, 'sticks', 0); noiseHit(t, PERC.sticks[0], PERC.sticks[1], PERC.sticks[2], vel); const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = PERC.sticks[3]; g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.4, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.02); o.connect(g); g.connect(nodeOut()); o.start(t); o.stop(t + 0.04); }
  function clap(t, vel) { noteLog(t, 'clap', 0); noiseHit(t, PERC.clap[0], PERC.clap[1], PERC.clap[2], vel); const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = PERC.clap[3]; g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.5, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.018); o.connect(g); g.connect(nodeOut()); o.start(t); o.stop(t + 0.04); }
  function triangle(t, vel) {
    const [fs, ds, lv] = PERC.tri; noteLog(t, 'triangle', 0);
    for (let i = 0; i < 3; i++) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = fs[i]; g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * lv * (1 - i * 0.25), t + 0.002); g.gain.exponentialRampToValueAtTime(0.0003, t + ds[i]); o.connect(g); g.connect(nodeOut()); o.start(t); o.stop(t + ds[i] + 0.05); }
  }
  function rasp(t, vel, len) {   // a gourd or a scraper: a quick train of ticks (noise chopped by a square wave)
    noteLog(t, 'rasp', 0);
    const s = ctx.createBufferSource(); s.buffer = nb; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = PERC.rasp[0]; bp.Q.value = PERC.rasp[1];
    const am = ctx.createGain(); am.gain.value = 0.5; const sq = ctx.createOscillator(); sq.type = 'square'; sq.frequency.value = PERC.rasp[2] * (0.9 + H() * 0.2); const sqg = ctx.createGain(); sqg.gain.value = 0.5; sq.connect(sqg); sqg.connect(am.gain);
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + len * 0.3); g.gain.linearRampToValueAtTime(0, t + len);
    s.connect(bp); bp.connect(am); am.connect(g); g.connect(nodeOut()); s.start(t, H() * 0.8, len + 0.02); sq.start(t); sq.stop(t + len + 0.02);
  }
  function rumba(t, midi, vel) {   // the rumba box: a low plucked metal tongue on a wooden box (dry, short)
    const f = hz(Math.max(28, midi)), [dec, p2, kn] = PERC.rumba, end = t + dec + 0.05;
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), g2 = ctx.createGain(); o.type = 'triangle'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f * 2.76;
    g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.5, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0006, t + dec);
    g2.gain.value = 0; g2.gain.setValueAtTime(0, t); g2.gain.linearRampToValueAtTime(vel * 0.5 * p2, t + 0.003); g2.gain.exponentialRampToValueAtTime(0.0004, t + dec * 0.4);
    o.connect(g); o2.connect(g2); g.connect(nodeOut()); g2.connect(nodeOut()); o.start(t); o2.start(t); o.stop(end); o2.stop(end);
    noiseHit(t, 420, 1.2, 0.03, vel * kn); noteLog(t, 'rumba', midi);
  }
  // the hand percussion of each cue, one step at a time (spb steps in the bar; thin: only the part the cue keeps)
  function percStep(pr, s, th, thinNow) {
    const v = (x) => x * (0.85 + H() * 0.3);
    switch (pr) {
      case 'calypso': if (s % 2 === 0 || H() < 0.6) shaker(th, v(s % 2 ? 0.07 : 0.11)); if (s === 0) hit(th, PERC.drumLo[0], PERC.drumLo[1], v(0.17), 0.2); else if (s === 3 || (s === 6 && H() < 0.7)) hit(th, PERC.drumHi[0], PERC.drumHi[1], v(0.1), 0.6); break;
      case 'bele': sticks(th, v([0.14, 0.07, 0.1, 0.13, 0.07, 0.1][s])); if (thinNow) break; if (s === 0 || (s === 3 && H() < 0.8)) hit(th, PERC.drumLo[0], PERC.drumLo[1], v(0.2), 0.35); if ((s === 2 || s === 5) && H() < 0.55) hit(th, PERC.drumHi[0], PERC.drumHi[1], v(0.13), 0.7); break;
      case 'biguine': if (s === 0) hit(th, PERC.drumLo[0], PERC.drumLo[1], v(0.15), 0.2); else if (s === 2) hit(th, PERC.drumHi[0], PERC.drumHi[1], v(0.1), 0.7); if (s % 2 === 1) shaker(th, v(0.08)); break;
      case 'quelbe': if (s % 2 === 1) triangle(th, v(0.9)); else rasp(th, v(0.07), stepDur * 0.9); if (s === 0 || s === 4) hit(th, PERC.drumLo[0], PERC.drumLo[1], v(0.1), 0.15); break;
      case 'jingping': rasp(th, v(s === 0 ? 0.05 : 0.03), stepDur * (s === 0 ? 0.9 : 0.45)); break;
      case 'muted': if (s === 0 && (bar === 0 || bar === 2)) hit(th, PERC.drumLo[0] * 0.85, PERC.drumLo[1] * 1.4, v(0.09), 0); else if (s === 4 && bar === 3 && H() < 0.5) hit(th, PERC.drumLo[0], PERC.drumLo[1], v(0.05), 0); break;
      case 'haul': if (s === 0 || s === 2) clap(th, v(s ? 0.1 : 0.14)); if (thinNow) break; if (s === 0) hit(th, PERC.drumLo[0], PERC.drumLo[1], v(0.2), 0.25); else if (s === 2) hit(th, PERC.drumLo[0] * 1.1, PERC.drumLo[1], v(0.12), 0.2); break;
      case 'mento': if (s % 2 === 0 || H() < 0.5) shaker(th, v(s % 4 === 2 ? 0.1 : 0.07)); break;
      case 'gwoka': if (s === 0 || s === 3 || s === 4 || s === 6) hit(th, PERC.boula[0], PERC.boula[1], v(s === 0 ? 0.2 : 0.14), 0.3); if (!thinNow && H() < (s % 2 ? 0.28 : 0.4)) hit(th + (H() - 0.5) * 0.01, PERC.make[0] * (0.95 + H() * 0.12), PERC.make[1], v(0.12), 0.9); break;
      default: break;
    }
  }

  // ---------- the composer ----------
  let thin = false, fresh = false, mood = null, want = null, active = false, nextT = 0, stepDur = 0.3, stepInBar = 0, bar = 0, phraseN = 0, variant = 0, level = 0, restPhrase = false;
  const prog = new Int8Array(4), md = new Int16Array(32), mv = new Float32Array(32), scale = () => SCALES[modeOf(mood)];
  const noteAt = (d) => base + 12 * Math.floor(d / 7) + scale()[mod7(d)];
  const isTone = (d, r) => { const x = mod7(d - r); return x === 0 || x === 2 || x === 4; };
  const nearTone = (d, r, avoid) => { for (let k = 0; k < 4; k++) { for (const s of (R() < 0.5 ? [1, -1] : [-1, 1])) { const c = d + s * k; if (isTone(c, r) && c !== avoid) return c; } } return d; };
  const flavorTone = (r, i, fl) => (fl === 'sus2' ? [r, r + 1, r + 4, r + 7][i] : fl === 'open' ? [r, r + 4, r + 7, r + 9][i] : fl === 'add9' ? [r, r + 2, r + 4, r + 8][i] : [r, r + 2, r + 4, r + 7][i]);
  let flavor = 'triad';

  function newPhrase() {
    const M = MD[mood], moves = MOVES[modeOf(mood)], spb = M.spb || 8, W = M.w || STEP_W, strong = (s) => (M.strong ? M.strong.includes(s) : s % 4 === 0);
    prog[0] = (phraseN === 0 || R() < 0.6) ? 0 : (R() < 0.5 ? 5 : 3); if (!moves[prog[0]]) prog[0] = 0;
    for (let i = 1; i < 4; i++) { const o = moves[prog[i - 1]] || moves[0]; prog[i] = o[Math.floor(R() * o.length)]; }
    restPhrase = R() < M.restPhrase; md.fill(-99); phraseN++;
    if (restPhrase) return;
    const [lo, hi] = M.mel; let cur = nearTone(Math.round((lo + hi) / 2), prog[0], -99), prev = -99;
    for (let b = 0; b < 4; b++) {
      const r = prog[b];
      if (b >= 2 && R() < M.copy) {   // answer: the first two bars again (a step off), strong beats pulled onto this bar's chord
        for (let s = 0; s < spb; s++) { const d = md[(b - 2) * spb + s]; if (d === -99) continue; let x = d + (b === 3 && R() < 0.4 ? 1 : 0); if (strong(s) && !isTone(x, r)) x = nearTone(x, r, -99); md[b * spb + s] = Math.max(lo, Math.min(hi, x)); mv[b * spb + s] = mv[(b - 2) * spb + s]; }
        continue;
      }
      let count = 0;
      for (let s = 0; s < spb; s++) {
        let p = M.melP * W[s] * (b === 3 ? 0.6 : 1) * (b === 0 && s === 0 ? 1.6 : 1);
        if (count >= 4 || R() >= p) continue;
        let d;
        if (strong(s) || prev === -99) d = nearTone(cur, r, cur);
        else { const stp = [-2, -1, -1, 1, 1, 2][Math.floor(R() * 6)]; d = cur + stp + (cur > hi - 1 ? -1 : cur < lo + 1 ? 1 : 0); }
        d = Math.max(lo, Math.min(hi, d)); md[b * spb + s] = d; mv[b * spb + s] = (strong(s) ? 1 : 0.8) * (0.9 + R() * 0.2); cur = d; prev = d; count++;
      }
    }
    for (let i = 4 * spb - 1; i >= 0; i--) if (md[i] !== -99) { if (!isTone(md[i], prog[3])) md[i] = nearTone(md[i], prog[3], -99); break; }   // the last note settles
  }

  function switchMood(t, now) {
    const old = mood; mood = want; fresh = true; const M = MD[mood];
    const drift = 1 + (R() - 0.5) * 0.06;   // (always drawn, so a fixed tempo does not change what a seed composes)
    stepDur = 60 / (opts.bpm > 0 ? opts.bpm : M.bpm * drift) / (M.beat || 2); stepInBar = 0; bar = 0; phraseN = 0;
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
  // a ukulele strum: four strings, re-entrant (the fifth is struck first and sits above the root, as the high G does on a GCEA ukulele), the
  // strings 18 to 28 ms apart from the first struck to the last; an up-stroke goes the other way, with the three high strings only
  function strum(t, r, down) {
    const M = MD[mood], b = r > 3 ? r - 7 : r, vel = M.vel * (down ? 0.78 : 0.5), k = M.str;
    let d0 = b + 7; while (noteAt(d0) < 60) d0 += 7;   // the root on the C string or above: no note below middle C
    const gap = down ? 0.018 + H() * 0.01 : 0.014 + H() * 0.008;
    const v0 = noteAt(d0 + 4), v1 = noteAt(d0), v2 = noteAt(flavorTone(d0, 1, flavor)), v3 = noteAt(d0 + 7);
    if (down) { pluck(t, v0, vel * 0.85, k); pluck(t + gap, v1, vel * 0.95, k); pluck(t + gap * 2 + H() * 0.003, v2, vel * 0.9, k); pluck(t + gap * 3 + H() * 0.004, v3, vel, k); }
    else { pluck(t, v3, vel * 0.9, k); pluck(t + gap, v2, vel * 0.85, k); pluck(t + gap * 2 + H() * 0.003, v0, vel * 0.8, k); }
  }
  function step(t, now) {
    if (want !== mood && (mood === null || stepInBar === 0 || mood === 'under' || want === 'under')) switchMood(t, now);
    const M = MD[mood], spb = M.spb || 8, thinNow = thin && !!M.thinKeep;
    if (stepInBar === 0) {
      if (bar === 0) { newPhrase(); }
      const rr = prog[bar]; flavor = M.flavor[Math.floor(R() * M.flavor.length)]; variant = Math.floor(R() * PATS[M.pat].length); doPad(t, rr);
    }
    let pat = PATS[M.pat][variant][stepInBar]; if (fresh && stepInBar === 0) { fresh = false; if (pat < 0 && M.pat !== 'none') pat = 9; }   // a new mood opens with a note
    if (thinNow && M.thinKeep !== 'comp') pat = -1;
    const th = t + (H() - 0.3) * 0.014, vel = M.vel * (0.88 + H() * 0.24) * (stepInBar % 4 === 0 ? 1 : 0.82);
    const rb0 = prog[bar], rb = rb0 > 3 ? rb0 - 7 : rb0;
    if (pat >= 0 && (M.pat === 'pick' || M.pat === 'strum' || R() < 0.88)) {
      if (pat === 20) strum(th, rb0, true); else if (pat === 21) strum(th, rb0, false);
      else if (pat === 30 || pat === 31) rumba(th, noteAt(rb + (pat === 31 ? 4 : 0)) - 12, vel * 0.95);
      else if (pat === 9) pluck(th, noteAt(rb), vel * 0.95, M.str);
      else if (pat === 8) pluck(th, noteAt(rb + 4), vel * 0.7, M.str);
      else pluck(th, noteAt(flavorTone(rb, pat, flavor) + 7), vel * 0.8, M.str);
    }
    const d = md[bar * spb + stepInBar];
    if (d !== -99 && !thinNow) {
      const voice = bar >= 2 && M.lead2 ? M.lead2 : M.lead, mvel = Math.min(1, mv[bar * spb + stepInBar] * M.vel * 1.15);
      if (!voice) pluck(t + (H() - 0.2) * 0.02, noteAt(d), mvel, M.str);
      else if (STR[voice] !== undefined) pluck(t + (H() - 0.2) * 0.02, noteAt(d), mvel, STR[voice]);
      else { let n = 1; while (n < 4 && stepInBar + n < spb && md[bar * spb + stepInBar + n] === -99) n++; blow(t + (H() - 0.2) * 0.015, noteAt(d), n * stepDur * 0.92, mvel, voice); }
    }
    // percussion (the pattern comes from the mood)
    const pr = M.perc;
    if (pr === 'day') { if (stepInBar === 0 && H() < 0.5) thump(th, 0.1, 62); if ((stepInBar === 2 || stepInBar === 6) && H() < 0.55) shaker(th, 0.1 + H() * 0.05); }
    else if (pr === 'town') { if ((stepInBar === 0 || stepInBar === 4) && H() < 0.8) thump(th, stepInBar ? 0.07 : 0.12, 66); if (stepInBar % 2 === 0 ? H() < 0.8 : H() < 0.3) shaker(th, stepInBar % 4 === 0 ? 0.14 : 0.09); }
    else if (pr === 'storm') { if (stepInBar === 0 && H() < 0.75) thump(th, 0.2, 48); else if (stepInBar === 6 && H() < 0.3) thump(th, 0.1, 44); }
    else if (pr !== 'none' && (!thinNow || M.thinKeep === 'perc')) percStep(pr, stepInBar, th, thinNow);
    stepInBar++; if (stepInBar === spb) { stepInBar = 0; bar = (bar + 1) & 3; }
  }

  const api = {
    seed, log, key: { pc, base }, modeOf, scaleOf: (m) => SCALES[modeOf(m)],
    get mood() { return mood; }, get active() { return active; }, get cacheSize() { return cache.size; },
    setMood(m, now, immediate) { if (!MD[m]) return; want = m; if (immediate) { mood = null; nextT = now; for (const k of MOODS) bus[k].input.gain.setValueAtTime(0, now); } },
    /** level 0..1+ (the music volume after its curve); on/off fades over about 0.7 s */
    /** Phase 9: the mix rules' duck (0..1, glide time constant tc s) and the thinned cue (cues.js: guitar only, clappers only). */
    setDuck(g, now, tc = 0.3) { duck.gain.setTargetAtTime(Math.max(0, Math.min(1, g)), now, tc); },
    setThin(b) { thin = !!b; },
    get thin() { return thin; },
    setLevel(v, now, immediate) { level = v; if (immediate) mix.gain.setValueAtTime(v, now); else mix.gain.setTargetAtTime(v, now, 0.25); },
    setActive(a, now) { if (a && !active) nextT = now + 0.05; active = !!a; },
    tick(now) {
      if (!active || want === null) return;
      if (nextT < now - 0.3) nextT = now + 0.05;
      while (nextT < now + 0.6) { step(nextT, now); nextT += stepDur; }
    },
    get level() { return level; },
    /** Stop the two endless sources and leave the graph (discs.js makes one engine per play and drops it afterwards). */
    dispose() { active = false; try { air.stop(); airLfo.stop(); } catch (e) { /* already stopped */ } try { comp.disconnect(); } catch (e) { /* not connected */ } },
  };
  return api;
}

// ---------- the player-facing part: settings, the game's mood rules, the shared audio bus ----------
function loadPrefs() {
  try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && typeof o === 'object') return { on: o.on !== false, volume: Math.min(1, Math.max(0, Number(o.volume ?? 0.45) || 0)) }; } catch (e) { /* storage blocked */ }
  return { on: true, volume: 0.45 };
}
const prefs = loadPrefs(), subs = new Set();
const LEVEL = 1;   // the moods' own trims are set from the offline renders (about -24 dBFS RMS at volume 100%): see docs/AUDIO.md
let engine = null, wantMood = 'day', cand = 'day', candT = 0, stormOn = false, held = false;
// Phase 9: the cue soundwire.js last gave (cues.js; it outranks moodFor while fresh), the thinning, the silence and the mix rules' duck
let cueWant = null, cueAge = 1e9, thinWant = false, silentWant = false, duckWant = 1, duckNow = 1;
const rest = newRest(); let playing = 1;
const CUE_FRESH = 2;   // s a cue stays in charge after soundwire.js last gave one (then the older rules of moodFor take over again)   // held: a music disc is playing instead (discs.js)
const seed = (() => { try { const s = new URLSearchParams(globalThis.location?.search || '').get('musicseed'); if (s !== null && s !== '' && Number.isFinite(Number(s))) return Number(s) | 0; } catch (e) { /* no address */ } return (Math.random() * 1e9) | 0; })();
const levelNow = () => (prefs.on && !audio.muted && !held ? prefs.volume * prefs.volume * LEVEL : 0);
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
  get held() { return held; },
  /** discs.js: true while a music disc plays. The place and weather music fades out and stops composing; false brings it back. */
  hold(b) { b = !!b; if (b === held) return; held = b; applyLevel(); },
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
  /** Phase 9 (soundwire.js, a few times a second): the cue from cues.js (already held for its dwell there), thinned, or the score silent. */
  cue(c, thin = false, silent = false) { cueWant = MD[c] ? c : null; cueAge = 0; thinWant = !!thin; silentWant = !!silent; },
  /** Phase 9: the mix rules' level for the score (mix.js duckFor, 0..1). */
  setDuck(g) { duckWant = Math.min(1, Math.max(0, Number(g) || 0)); },
  get cueNow() { return cueWant && cueAge < CUE_FRESH ? cueWant : null; },
  get duck() { return duckNow; },
  /** Tests: the rest counter (mix.js restGain). */
  get resting() { return rest; },
  /** Once per frame. */
  update(dt, hour, storm, rain, wind, under, town) {
    if (!engine) return;
    const m = music.moodFor(hour, storm, rain, wind, under, town);
    if (cueAge < 1e8) cueAge += dt;
    const c = cueWant && cueAge < CUE_FRESH ? cueWant : null;
    if (c) { cand = c; candT = 0; if (c !== wantMood) { wantMood = c; engine.setMood(wantMood, audio.ctx.currentTime); } }
    else {
      if (m !== cand) { cand = m; candT = 0; } else if (candT < 10) candT += dt;
      if (cand !== wantMood && candT >= (cand === 'under' || wantMood === 'under' ? 0.4 : 1.5)) { wantMood = cand; engine.setMood(wantMood, audio.ctx.currentTime); }
    }
    engine.setThin(!!c && thinWant);
    const play = restGain(rest, dt, wantMood), turn = play !== playing; playing = play;   // it comes and goes (mix.js REST)
    const g = (c && silentWant ? 0 : duckWant) * play;
    if (Math.abs(g - duckNow) > 0.005) { engine.setDuck(g, audio.ctx.currentTime, turn ? (play ? REST.in : REST.out) : glideFor(duckNow, g)); duckNow = g; }
    engine.tick(audio.ctx.currentTime);
  },
};

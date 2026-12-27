// Tidewright boat sound: the water, hull, rig and sails of the player's boat, made in code (filtered noise, resonant bodies), on the
// shared audio bus (audio.js). The water along the hull, the lap at anchor, the cloth and the rig's creaks take recordings once loaded.
//
//   import { boatsound } from './boatsound.js';
//   boatsound.update(dt, boat, { aboard, camera, wave })    once a frame (index.html); cheap, nothing before the first click or key
//
// Continuous layers (smooth, set ~20 times a second, no allocation per frame):
//   rush     water along the hull: a dark body plus a hiss; both louder and brighter with speed, and in a hard turn (and a slow swell in the level)
//   rustle   a very low band-limited cloth rustle under the flaps (luffing)
//   lap      a quiet lap of water on the hull when she is at anchor or barely moving
//   whine    a thin hum in the rigging in a hard wind (very quiet)
// One-shots (rate limited, at most MAXV voices at once):
//   slap     a wave on the hull, once per pitch cycle (bow dropping) and on a hard roll
//   slam     the bow falling into a head sea: thump, a burst of water and spray
//   lap      a small slap at anchor, on each rise of the heave
//   creak    hull groans and rig squeaks (stick-slip, a buzzing saw through a resonance) at a rate set by heel, wind and sea
//   crack    the sails flogging when they do not draw: flaps of cloth (low fwump, some with a papery crack, thwap-thwap pairs, leech rattle), 2 to 6 a second; tap: a slack line against the mast
//   line     blocks, a winch ratchet when hauling the sheet or hoisting, rope running out when easing
// The whole bus is scaled by distance when the player is off the boat (silent beyond 80 m, darker as it goes), and closed to a
// lowpass when the camera is under water.
import { audio } from './audio.js';
import { seamless, playLoop, playTake, fadeOff } from './noise.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const MAXV = 14;
const GAP = { slap: 0.16, slam: 0.7, lap: 0.45, creakH: 1.1, creakR: 1.6, crack: 0.07, tap: 0.4, line: 0.065 };
// Levels (linear, before the bus). Tuned in tests/audio/boat.mjs against the sea and wind beds of weather.js.
const K = { rushLo: 0.06, rushHi: 0.02, turn: 0.011, flap: 0.006, lap: 0.012, whine: 0.0045, slap: 0.085, slam: 0.1, creak: 0.16, crack: 0.085, line: 0.07, bus: 1 };

/** Build the engine on `ctx`, output to `out`. opts: { rand (seeded in tests), log (array: every one-shot is pushed as {t, kind, k}) }. */
export function createBoatSound(ctx, out, opts = {}) {
  const rand = opts.rand || Math.random, log = opts.log || null;
  const sr = ctx.sampleRate;
  const mkBuf = (brown) => {
    const n = Math.floor(sr * 3), d = new Float32Array(n); let l = 0;
    for (let i = 0; i < n; i++) { const w = rand() * 2 - 1; if (brown) { l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; }
    const o = brown ? seamless(d) : d, b = ctx.createBuffer(1, o.length, sr); b.copyToChannel(o, 0);   // loops without a click or a dip (noise.js)
    return b;
  };
  const white = mkBuf(false), brown = mkBuf(true);
  const bus = ctx.createGain(); bus.gain.value = 0;
  const busLp = ctx.createBiquadFilter(); busLp.type = 'lowpass'; busLp.frequency.value = 9000; busLp.Q.value = 0.5;
  bus.connect(busLp); busLp.connect(out);

  const loop = (buf, type, f, q) => {
    const src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf; src.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0;
    src.connect(fl); fl.connect(g); g.connect(bus); src.start(0, rand() * 2);
    return { src, f: fl, g };
  };
  const lfo = (type, freq) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.start(); return o; };
  const rushLo = loop(brown, 'lowpass', 300, 0.6), rushHi = loop(white, 'bandpass', 1200, 0.7);
  const swell = lfo('sine', 0.11), swellG = ctx.createGain(); swellG.gain.value = 0; swell.connect(swellG); swellG.connect(rushLo.g.gain); swellG.connect(rushHi.g.gain);
  const lapL = loop(brown, 'bandpass', 380, 0.8), lapLfo = lfo('sine', 0.23), lapLg = ctx.createGain(); lapLg.gain.value = 0; lapLfo.connect(lapLg); lapLg.connect(lapL.g.gain);
  const whine = loop(white, 'bandpass', 600, 18);
  // a very low, band-limited cloth rustle under the flaps (the flaps themselves are one-shots)
  const rustle = loop(brown, 'bandpass', 190, 0.9);

  // ---- recordings in place of the noise (recordings.js): 'lap' and 'flog' (cloth in the wind, for the rustle) loop straight into their
  // layer; 'rush' feeds both halves of the water along the hull, through the same filters; 'creak' has takes for the rig's creaks
  const R = {};
  const useRecording = (kind, rec) => {
    if (!rec?.buffer || R[kind]) return false;
    if (kind === 'lap') { fadeOff(ctx, lapL.src, lapL.f, lapL.g); playLoop(ctx, rec, lapL.g); }
    else if (kind === 'flog') { fadeOff(ctx, rustle.src, rustle.f, rustle.g); playLoop(ctx, rec, rustle.g); }
    else if (kind === 'rush') { for (const [L, k] of [[rushLo, rec.gain ?? 1], [rushHi, rec.gainHi ?? 1]]) { fadeOff(ctx, L.src, L.src, L.f); playLoop(ctx, rec, L.f, 1.5, k); } }
    else if (kind !== 'creak') return false;
    R[kind] = rec; return true;
  };

  // ---- voices
  const ends = new Float64Array(MAXV);
  const voice = (at, dur) => { let free = -1; for (let i = 0; i < MAXV; i++) if (ends[i] <= at) { free = i; break; } if (free < 0) return false; ends[free] = at + dur + 0.05; return true; };
  // Every one-shot gain starts at 0: a source and its gain event can land on neighbouring sample frames, and a gain of 1 (the default) for
  // that one frame lets a full-scale noise sample through (a click up to -9 dBFS, found by the offline test).
  const burst = (at, { type = 'lowpass', f0, f1 = f0, q = 0.7, dur, att = 0.01, gain }) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    g.gain.value = 0; s.buffer = white; s.playbackRate.value = 1 + (rand() * 2 - 1) * 0.12; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), at + dur);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(gain, at + att); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    s.connect(f); f.connect(g); g.connect(bus); s.start(at, rand() * 2.4, dur + 0.05);
  };
  const tone = (at, f0, f1, dur, gain, type = 'sine') => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    g.gain.value = 0; o.type = type; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + dur);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(gain, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(bus); o.start(at); o.stop(at + dur + 0.03);
  };
  let big = 1, deep = 1;   // from S.size: big, how much heavier her sounds are; deep, how much lower
  const vary = (x, r = 0.12) => x * (1 + (rand() * 2 - 1) * r);
  const st = { slap: -9, slam: -9, lap: -9, creakH: -9, creakR: -9, crack: -9, tap: -9, line: -9 };
  const stats = { slap: 0, slam: 0, lap: 0, creak: 0, crack: 0, tap: 0, line: 0 };
  const gate = (kind, now, dur) => { if (now - st[kind] < GAP[kind]) return false; if (!voice(now, dur)) return false; st[kind] = now; return true; };
  const note = (now, kind, k) => { if (log) log.push({ t: now, kind, k }); };

  const slap = (now, k) => {
    if (!gate('slap', now, 0.2)) return; const t = now + 0.004; stats.slap++; note(now, 'slap', k);
    burst(t, { type: 'bandpass', f0: vary(820) * deep, f1: 380 * deep, q: 0.9, dur: 0.11 * big, att: 0.004, gain: K.slap * k });
    tone(t, vary(150) * deep, 70 * deep, 0.13 * big, K.slap * 0.5 * k);
  };
  const lap = (now, k) => {
    if (!gate('lap', now, 0.35)) return; const t = now + 0.004; stats.lap++; note(now, 'lap', k);
    burst(t, { type: 'lowpass', f0: vary(700), f1: 260, q: 0.6, dur: 0.28, att: 0.06, gain: K.slap * 0.45 * k });
  };
  const slam = (now, k) => {
    if (!gate('slam', now, 0.7)) return; const t = now + 0.004; stats.slam++; note(now, 'slam', k);
    tone(t, vary(100) * deep, Math.max(24, 38 * deep), 0.45 * big, K.slam * k * big);
    burst(t, { type: 'lowpass', f0: vary(1500) * deep, f1: 180 * deep, q: 0.7, dur: 0.6 * big, att: 0.012, gain: K.slam * 0.9 * k });
    burst(t + 0.03, { type: 'highpass', f0: 2600, f1: 1400, q: 0.6, dur: 0.5, att: 0.05, gain: K.slam * 0.16 * k });   // spray
  };
  const creak = (now, rig, k) => {
    const kind = rig ? 'creakR' : 'creakH', dur = (rig ? 0.25 + rand() * 0.35 : 0.35 + rand() * 0.55) * big;
    if (!gate(kind, now, dur)) return; stats.creak++; note(now, kind, k);
    if (rig && R.creak) { playTake(ctx, R.creak, bus, now + 0.005, { gain: K.creak * 0.55 * k, rate: vary(0.85) * Math.sqrt(deep), rng: rand }); return; }
    const t = now + 0.005, f0 = (rig ? 210 + rand() * 160 : 70 + rand() * 60) * (rig ? Math.sqrt(deep) : deep);
    const o = ctx.createOscillator(), vib = ctx.createOscillator(), vg = ctx.createGain(), lp = ctx.createBiquadFilter(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    g.gain.value = 0; o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (0.8 + rand() * 0.5), t + dur);
    vib.frequency.value = 16 + rand() * 16; vg.gain.value = f0 * 0.07; vib.connect(vg); vg.connect(o.frequency);
    lp.type = 'lowpass'; lp.frequency.value = rig ? 3200 : 1500; lp.Q.value = 0.5;
    bp.type = 'bandpass'; bp.frequency.value = (rig ? 900 + rand() * 500 : 300 + rand() * 180) * Math.sqrt(deep); bp.Q.value = 6;
    const peak = K.creak * (rig ? 0.55 : 1) * k;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); lp.connect(bp); bp.connect(g); g.connect(bus);
    o.start(t); vib.start(t); o.stop(t + dur + 0.03); vib.stop(t + dur + 0.03);
  };
  // One flap of cloth: low-to-mid "fwump" (noise through a resonant lowpass dropping from ~600 to 140 Hz, a 4 ms attack, 70 to 150 ms decay),
  // a soft body thump, and for the big ones a papery crack (band 700 to 2500 Hz, nothing above ~3 kHz). Some flaps end in a quick low leech rattle.
  const flap = (now, k, big) => {
    if (!gate('crack', now, 0.2)) return; const t = now + 0.004, d = 0.07 + 0.08 * k; stats.crack++; note(now, 'crack', k);
    burst(t, { type: 'lowpass', f0: vary(520 + 260 * k, 0.15), f1: 140, q: 5, dur: d, att: 0.004, gain: K.crack * 0.75 * k });
    burst(t, { type: 'bandpass', f0: vary(260), f1: 150, q: 1.2, dur: d * 1.3, att: 0.006, gain: K.crack * 0.5 * k });
    tone(t, vary(105), 58, 0.12, K.crack * 0.35 * k);
    if (big) burst(t, { type: 'bandpass', f0: vary(1300, 0.2), f1: 800, q: 0.9, dur: 0.045, att: 0.002, gain: K.crack * 0.28 * k });
    if (rand() < 0.3) for (let i = 1; i <= 3 + (rand() * 3 | 0); i++) burst(t + d * 0.7 + i * 0.026, { type: 'bandpass', f0: vary(330, 0.2), f1: 260, q: 2, dur: 0.03, att: 0.003, gain: K.crack * 0.16 * k * (1 - i * 0.12) });
  };
  const tap = (now, k) => {   // a slack line or sheet slatting against the mast
    if (!gate('tap', now, 0.4)) return; const t = now + 0.004; stats.tap++; note(now, 'tap', k);
    burst(t, { type: 'bandpass', f0: vary(720, 0.2), f1: 520, q: 4, dur: 0.035, att: 0.002, gain: K.crack * 0.2 * k });
    tone(t, vary(420), 260, 0.04, K.crack * 0.12 * k);
  };
  let tick = 0;
  const line = (now, haul, k) => {
    if (!gate('line', now, 0.05)) return; const t = now + 0.003; stats.line++; note(now, haul ? 'ratchet' : 'run', k); tick++;
    if (haul) {   // winch ratchet: a dry tick and a small wooden knock
      burst(t, { type: 'bandpass', f0: vary(1700, 0.1), f1: 1300, q: 3, dur: 0.03, att: 0.002, gain: K.line * 0.5 * k });
      tone(t, vary(640), 420, 0.035, K.line * 0.3 * k);
    } else {      // rope running out through a block: soft hiss, a knock now and then
      burst(t, { type: 'bandpass', f0: vary(2100), f1: 1600, q: 0.8, dur: 0.14, att: 0.03, gain: K.line * 0.28 * k });
      if (tick % 3 === 0) tone(t, vary(480), 300, 0.04, K.line * 0.3 * k);
    }
  };

  // ---- per-frame state (all numbers: nothing is allocated in update)
  const m = { first: true, pitch: 0, roll: 0, heave: 0, sheet: 0, hoist: 0, pv: 0, rv: 0, hv: 0, sr: 0, hr: 0, armP: true, pk: 0, armR: true, armH: true,
    acc: 1, flapNext: 0, lineT: 0, lineOn: false, flapJ: 0, flapT: 0 };

  /** S: { speed (m/s, >= 0), heel, pitch, roll (rad, + bow up), heave (m, boat height), luff 0..1, hoist 0..1, sheet (rad), aws (m/s),
   *  wave (sea state, 1 = fair), anchored, dist (m, listener to boat; 0 aboard), under (camera under water),
   *  size (her length in sloops: 1 = the 7 m sloop; a bigger hull groans, thumps and runs deeper) }. now: the audio clock. */
  function update(now, dt, S) {
    if (!(dt > 0)) return;
    { const z = clamp(S.size > 0 ? S.size : 1, 0.4, 8); deep = Math.pow(z, -0.38); big = Math.pow(z, 0.22); }
    const v = clamp(S.speed / 7, 0, 1), heelA = Math.abs(S.heel), wave = S.wave > 0 ? S.wave : 1;
    if (m.first || dt > 0.25) { m.first = false; m.pitch = S.pitch; m.roll = S.roll; m.heave = S.heave; m.sheet = S.sheet; m.hoist = S.hoist; m.pv = m.rv = m.hv = m.sr = m.hr = 0; m.armP = m.armR = m.armH = true; }
    const a = 1 - Math.exp(-dt / 0.05), a2 = 1 - Math.exp(-dt / 0.15);
    m.pv += (clamp((S.pitch - m.pitch) / dt, -3, 3) - m.pv) * a; m.pitch = S.pitch;
    m.rv += (clamp((S.roll - m.roll) / dt, -3, 3) - m.rv) * a; m.roll = S.roll;
    m.hv += (clamp((S.heave - m.heave) / dt, -6, 6) - m.hv) * a; m.heave = S.heave;
    m.sr += (clamp((S.sheet - m.sheet) / dt, -3, 3) - m.sr) * a2; m.sheet = S.sheet;
    m.hr += (clamp((S.hoist - m.hoist) / dt, -3, 3) - m.hr) * a2; m.hoist = S.hoist;
    const dd = clamp((S.dist - 8) / 72, 0, 1), near = (1 - dd) * (1 - dd);
    const audible = near > 0.02;

    // events (edge triggered, so one per wave however the frame rate goes)
    if (audible) {
      const pdn = -m.pv;                                              // bow falling
      // the bow falls (pitch rate < 0): the cue comes when the fall passes its fastest, which is when it hits the water
      if (pdn > 0.05 && m.armP) { if (pdn > m.pk) m.pk = pdn; else if (pdn < m.pk * 0.85 && S.speed > 0.5) {
        const pk = m.pk; m.armP = false;
        if (pk > 0.2 && S.speed > 1.5) { slam(now, clamp((pk - 0.1) / 0.4, 0.25, 1) * (0.6 + 0.4 * v)); if (rand() < 0.5) creak(now + 0.12, false, 0.9); }
        else slap(now, clamp(pk / 0.25, 0.2, 1) * (0.4 + 0.6 * v));
      } } else if (pdn < 0.01) { m.armP = true; m.pk = 0; }
      const ar = Math.abs(m.rv);
      if (m.armR && ar > 0.045 && S.speed > 0.5) { m.armR = false; slap(now, clamp(ar / 0.15, 0.15, 0.7) * (0.4 + 0.6 * v)); } else if (ar < 0.015) m.armR = true;
      if (S.speed < 1.5) {                                            // at anchor or drifting: a lap on each rise of the water
        if (m.armH && m.hv > 0.08) { m.armH = false; lap(now, clamp(m.hv / 0.4, 0.15, 1) * (0.4 + 0.3 * Math.min(2, wave))); } else if (m.hv < 0) m.armH = true;
      }
      // creaks: a chance each frame, at a rate set by the load
      const rigLoad = clamp(heelA / 0.5 + 0.6 * sstep(6, 16, S.aws), 0, 1) * clamp(S.hoist, 0, 1) * (1 - 0.7 * clamp(S.luff, 0, 1));
      const hullLoad = clamp(0.6 * sstep(0.03, 0.4, heelA) + 0.5 * sstep(1.1, 3, wave) + 0.3 * v, 0, 1);
      if (hullLoad > 0.04 && rand() < dt / lerp(16, 2.4, hullLoad)) creak(now, false, 0.4 + 0.6 * hullLoad);
      if (rigLoad > 0.05 && rand() < dt / lerp(18, 3.0, rigLoad)) creak(now, true, 0.4 + 0.6 * rigLoad);
      // sails flogging: the rate follows luff and wind (about 2 to 6 flaps a second), uneven in timing and strength, a few big cracks among softer ones
      const lf = clamp(S.luff, 0, 1) * clamp(S.hoist, 0, 1);
      if (lf > 0.12) {
        if (now >= m.flapNext) {
          const rate = lerp(1.6, 6, lf) * (0.65 + 0.35 * sstep(3, 12, S.aws)), big = rand() < 0.15 + 0.2 * lf;
          const k = clamp((big ? 0.8 + 0.2 * rand() : 0.3 + 0.35 * rand()) * (0.45 + 0.55 * lf), 0.1, 1);
          flap(now, k, big); if (rand() < 0.35) flap(now + 0.09 + rand() * 0.06, k * 0.7, false);   // thwap-thwap
          m.flapNext = now + (0.6 + 0.8 * rand()) / rate;
        }
        if (lf > 0.3 && rand() < dt * 0.5 * lf) tap(now, 0.4 + 0.6 * rand());
      }
      // lines: the sheet (haul = boom coming in) and the halyard (haul = sail going up)
      const act = Math.max(Math.abs(m.sr) / 0.35, Math.abs(m.hr) / 0.3);
      if (act > 0.15) {
        const haul = Math.abs(m.hr) / 0.3 > Math.abs(m.sr) / 0.35 ? m.hr > 0 : m.sr < 0;
        if (!m.lineOn) { m.lineOn = true; m.lineT = now; burst(now + 0.003, { type: 'bandpass', f0: 800, f1: 500, q: 2, dur: 0.05, att: 0.002, gain: K.line * 0.35 }); }   // the block clacks as the line comes taut
        if (now >= m.lineT) { line(now, haul, clamp(0.4 + 0.5 * act, 0, 1)); m.lineT = now + lerp(0.14, 0.07, clamp(act, 0, 1)) * (haul ? 1 : 1.6); }
      } else if (act < 0.08) m.lineOn = false;
    }

    // continuous layers, about 20 times a second
    if (opts.layers === false) return;   // tests: one-shots only
    m.acc += dt; if (m.acc < 0.05) return; m.acc = 0;
    const T = (p, x, tc = 0.12) => p.setTargetAtTime(x, now, tc);
    const sea = 1 + 0.35 * clamp(wave - 1, 0, 3);
    const sw = sstep(0.35, 1.5, S.sweep || 0) * Math.sqrt(v), lo = K.rushLo * (Math.pow(v, 1.3) + 0.3 * sw) * sea, hi = (K.rushHi * Math.pow(v, 2.4) + K.turn * sw) * sea;   // (sw: a hard turn, the water shoved aside by her quarter)
    T(rushLo.g.gain, lo * big); T(rushLo.f.frequency, (220 + 900 * v) * deep); T(rushHi.g.gain, hi); T(rushHi.f.frequency, 900 + 3200 * v); T(swellG.gain, 0.22 * (lo + hi), 0.3);
    T(rustle.g.gain, K.flap * Math.pow(clamp(S.luff, 0, 1), 1.5) * clamp(S.hoist, 0, 1), 0.2);
    const still = 1 - sstep(0.4, 2.5, S.speed);
    T(lapL.g.gain, K.lap * still * (0.6 + 0.2 * Math.min(2, wave)), 0.4); T(lapLg.gain, K.lap * still * 0.4, 0.4);
    T(whine.g.gain, K.whine * sstep(9, 20, S.aws) * clamp(S.hoist + 0.3, 0, 1), 0.5); T(whine.f.frequency, (520 + 7 * S.aws) * Math.sqrt(deep), 0.3);
    T(busLp.frequency, S.under ? 520 : lerp(9000, 900, dd), 0.15);
    T(bus.gain, K.bus * near * (S.under ? 0.6 : 1), 0.15);
  }
  return { update, useRecording, stats, K, nodes: { bus, busLp }, fire: { slap, lap, slam, creak, flap, tap, line, burst, tone } };   // fire: one cue by hand (tests)
}

// ---- the game's instance: built on the shared bus once the context exists
let eng = null;
const S = { speed: 0, heel: 0, pitch: 0, roll: 0, heave: 0, luff: 0, hoist: 1, sheet: 0, aws: 0, wave: 1, anchored: false, dist: 0, under: false, size: 1, sweep: 0 };
audio.onReady((ctx) => { try { eng = createBoatSound(ctx, audio.outside || audio.out); } catch (e) { eng = null; /* sound is a nicety */ } });

export const boatsound = {
  get engine() { return eng; },
  useRecording(kind, rec) { return !!eng && eng.useRecording(kind, rec); },
  /** Once a frame. boat: the boat from ocean.js; env: { aboard, camera, wave, size } (size: her length in sloops; aboard: the player is on or within 6 m of it). */
  update(dt, boat, env = {}) {
    const c = audio.ctx;
    if (!eng || !c || c.state !== 'running' || audio.muted || !boat) return;
    const g = boat.group, r = g && g.rotation, p = boat.position, cam = env.camera && env.camera.position;
    S.speed = Math.abs(boat.speed) || 0; S.heel = boat.press ?? boat.heel ?? 0; S.pitch = r ? -r.x : 0; S.roll = r ? r.z : 0; S.heave = p ? p.y : 0;
    S.luff = boat.luffing || 0; S.hoist = boat.hoist ?? 1; S.sheet = boat.sheet || 0; S.aws = boat.aws || 0; S.wave = env.wave > 0 ? env.wave : 1;
    S.sweep = Math.abs(boat.yawRate || 0) * (boat.tune?.b1 || 2.8);
    S.anchored = !!boat.anchored; S.under = audio.underwater; S.size = env.size > 0 ? env.size : 1;
    S.dist = env.aboard || !cam || !p ? 0 : Math.hypot(cam.x - p.x, cam.y - p.y, cam.z - p.z);
    try { const sp = boat.plan && boat.plan.spin; if (sp && sp.pop) { eng.fire.flap(c.currentTime, sp.pop, false); sp.pop = 0; } eng.update(c.currentTime, dt, S); }   // (sp.pop: the racing yacht's spinnaker fills)
    catch (e) { /* sound is a nicety */ }
  },
};

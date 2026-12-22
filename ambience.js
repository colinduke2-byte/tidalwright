// Tidewright ambient beds (Phase 9, docs/drafts/phase9-music-sound.md section 2): the five ambient sounds the game did not have yet.
// Rigging, halyard and hull (boatsound.js), rain on deck (weather.js), frogs, insects and birds (island-life.js, birds.js) stay
// where they are. This module adds:
//   sailcloth   rain on the sail overhead: broad soft patter while you are aboard under sail; a dull flap when she loses way
//   quay        Gullhaven quay: talk at the stalls, rope on posts and boxes on boards; from the water the knocks carry after the words blur
//   surf        surf on the reef: a low hiss across the lagoon, single crashes near the reef, louder with the swell even in light wind
//   reef        under water near living reef: shrimp snaps and fish grunts, fewer over sand
//   palms       wind in palms: a dry rustle as the breeze rises and taps from loose fronds, while you are ashore
// Each bed is code-made: filtered noise for the steady part and short scheduled hits for the separate sounds. recordings.js can hand
// a bed a licensed recording (ambience.useRecording(id, buffer)); the recording then loops in place of the noise and the hits stay.
// soundwire.js feeds the scene a few times a second: ambience.scene(scene, tw, dt). No allocation per frame; at most HIT.max hits
// per second across all beds.
import { audio } from './audio.js';

// Every number in one table. Gains are linear, before the master; 0.05 is about -26 dB.
export const AMB = {
  tc: 0.8,                                                      // s, how fast a bed follows its target level
  sailcloth: { gain: 0.05, lo: 900, hi: 5200, flap: 0.6, flapRate: 0.5, slack: 1.2 },   // flap: gain of a flap hit, flapRate per s when slack (speed < slack m/s)
  quay: { gain: 0.045, r: 380, near: 120, murmurLo: 280, murmurHi: 1400, knockRate: 0.9, knock: 0.5, ropeRate: 0.35, rope: 0.35 },
  surf: { gain: 0.06, crashRate: 0.25, crash: 0.55, reefW: 0.15, swellMin: 0.25 },   // reefW: zones.js reef weight at the camera for "near a reef"
  reef: { snapRate: 9, snap: 0.22, gruntRate: 0.25, grunt: 0.35, reefW: 0.3, sandK: 0.25 }, // rates at full reef weight; over sand x sandK
  palms: { gain: 0.04, windFrom: 3, windFull: 11, tapRate: 0.6, tap: 0.3, ground: 0.4 },  // ground: m above sea level that counts as ashore
  HIT: { max: 14 },                                             // hits per second over all beds
};
export const AMB_IDS = ['sailcloth', 'quay', 'surf', 'reef', 'palms'];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The level each bed wants (0..1) and its hit rates, from the sound wire's scene. Pure, writes into out. */
export function ambTargets(s, tw, out) {
  const A = AMB, aboard = s.sailing || tw?.player?.mode === 'helm';
  const zw = tw?.zones?.weights?.reef ?? 0, wave = tw?.weather?.state?.wave ?? 1;
  out.sailcloth = aboard && !s.under ? clamp01(s.rain * 1.4) : 0;
  out.flap = aboard && !s.under && s.speed < A.sailcloth.slack && (tw?.boat?.anchorState === 'up') ? A.sailcloth.flapRate * clamp01(s.wind / 6) : 0;
  const q = s.quayDist < A.quay.r ? clamp01((A.quay.r - s.quayDist) / (A.quay.r - A.quay.near)) : 0;
  const onWater = tw?.player?.mode === 'helm' || tw?.player?.mode === 'swim';
  out.quay = s.under ? 0 : q * (onWater ? 0.35 : 1) * (s.hour > 6 && s.hour < 21 ? 1 : 0.25);   // the words blur from the water; quiet at night
  out.knock = s.under ? 0 : q * A.quay.knockRate; out.rope = s.under ? 0 : q * A.quay.ropeRate;
  const swell = clamp01((wave - A.surf.swellMin) / 1.5 + 0.35);
  out.surf = !s.under && zw > A.surf.reefW ? clamp01(zw) * swell : 0;
  out.crash = out.surf * A.surf.crashRate * (0.5 + swell);
  const reefK = s.under ? (zw > A.reef.reefW ? zw : zw * A.reef.sandK) : 0;
  out.snap = reefK * A.reef.snapRate; out.grunt = reefK * A.reef.gruntRate;
  const p = tw?.player, ashore = p && p.mode === 'walk' && !s.under && !(tw?.docking?.moored && aboard) &&
    (typeof tw?.world?.groundAt === 'function' ? tw.world.groundAt(p.position.x, p.position.z) > A.palms.ground : false);
  const w = clamp01((s.wind - A.palms.windFrom) / (A.palms.windFull - A.palms.windFrom));
  out.palms = ashore ? w : 0; out.tap = ashore ? w * A.palms.tapRate : 0;
  return out;
}
export const newAmbTargets = () => ({ sailcloth: 0, flap: 0, quay: 0, knock: 0, rope: 0, surf: 0, crash: 0, snap: 0, grunt: 0, palms: 0, tap: 0 });

/** The engine on a context (exported for tests with a fake context). */
export function createAmbience(ctx, out, rng = Math.random) {
  const sr = ctx.sampleRate, A = AMB;
  const noise = ctx.createBuffer(1, Math.round(sr * 2), sr), nd = noise.getChannelData(0);
  for (let i = 0, b = 0; i < nd.length; i++) { const w = rng() * 2 - 1; b = 0.97 * b + 0.03 * w; nd[i] = w * 0.6 + b * 2.2; }   // a little weight below
  const bus = ctx.createGain(); bus.gain.value = 1; bus.connect(out);
  const beds = {};
  function bed(id, lo, hi, gain) {
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = lo;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = hi;
    const g = ctx.createGain(); g.gain.value = 0; src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(bus);
    src.start(ctx.currentTime);
    beds[id] = { src, hp, g, gain, lvl: 0, rec: null };
  }
  bed('sailcloth', A.sailcloth.lo, A.sailcloth.hi, A.sailcloth.gain);
  bed('quay', A.quay.murmurLo, A.quay.murmurHi, A.quay.gain);
  bed('surf', 160, 2600, A.surf.gain);
  bed('palms', 1800, 7000, A.palms.gain);
  let hitsThisSec = 0, secT = 0, hitsAll = 0;
  const rate = { flap: 0, knock: 0, rope: 0, crash: 0, snap: 0, grunt: 0, tap: 0 };
  function hit(t, f, q, dur, gain, type = 'bandpass', tone = 0) {   // a short noise hit, or a tone (grunt) when tone > 0
    if (hitsThisSec >= A.HIT.max) return; hitsThisSec++; hitsAll++;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.min(0.01, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur); g.connect(bus);
    let src;
    if (tone > 0) { src = ctx.createOscillator(); src.type = 'triangle'; src.frequency.setValueAtTime(tone, t); src.frequency.exponentialRampToValueAtTime(tone * 0.7, t + dur); }
    else { src = ctx.createBufferSource(); src.buffer = noise; }
    const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q;
    src.connect(flt); flt.connect(g); src.start(t, tone > 0 ? undefined : rng() * 1.5); src.stop(t + dur + 0.02);
  }
  const play = {
    flap: (t) => hit(t, 180, 0.8, 0.22, A.sailcloth.flap * A.sailcloth.gain * 6),
    knock: (t) => hit(t, 420 + rng() * 380, 3, 0.08, A.quay.knock * A.quay.gain * 6),
    rope: (t) => hit(t, 900 + rng() * 500, 1.5, 0.35, A.quay.rope * A.quay.gain * 5),
    crash: (t) => hit(t, 500 + rng() * 300, 0.6, 1.6 + rng(), A.surf.crash * A.surf.gain * 6, 'lowpass'),
    snap: (t) => hit(t, 3500 + rng() * 3000, 2, 0.012, A.reef.snap * (0.4 + rng() * 0.6), 'highpass'),
    grunt: (t) => hit(t, 260, 1, 0.18 + rng() * 0.15, A.reef.grunt, 'lowpass', 90 + rng() * 60),
    tap: (t) => hit(t, 2400 + rng() * 1200, 2.5, 0.05, A.palms.tap * A.palms.gain * 6),
  };
  return {
    beds,
    get hits() { return hitsAll; },
    /** Set targets (from ambTargets) and schedule the next dt of hits. */
    update(T, dt) {
      const t = ctx.currentTime;
      secT += dt; if (secT >= 1) { secT = 0; hitsThisSec = 0; }
      for (const id in beds) {
        const B = beds[id], want = (T[id] || 0) * B.gain;
        if (Math.abs(want - B.lvl) > 1e-4) { B.lvl = want; B.g.gain.setTargetAtTime(want, t, A.tc); }
      }
      for (const k in rate) {
        const r = T[k] || 0; if (r <= 0) continue;
        let n = 0; const p = r * dt;   // Poisson-ish: whole hits plus a chance of one more
        n = Math.floor(p); if (rng() < p - n) n++;
        for (let i = 0; i < n; i++) play[k](t + 0.05 + rng() * dt);
      }
    },
    /** Swap a bed's noise for a licensed recording that loops (recordings.js). The recording goes straight to the bed's level
     *  (its filters were for shaping noise); the bed's hits stay. Only the four beds take one (false for any other id). */
    useRecording(id, buffer) {
      const B = beds[id]; if (!B || !buffer) return false;
      const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true;
      src.connect(B.g); B.hp.disconnect(); B.src.stop(ctx.currentTime); src.start(ctx.currentTime); B.src = src; B.rec = buffer; return true;
    },
  };
}

/** The game's ambience: built after the first click or key, fed by soundwire.js. */
export const ambience = (() => {
  let eng = null, pending = [];
  const T = newAmbTargets();
  audio.onReady?.((ctx) => { try { eng = createAmbience(ctx, audio.outside || audio.out); for (const [id, b] of pending) eng.useRecording(id, b); pending = []; } catch (e) { eng = null; } });
  return {
    get engine() { return eng; },
    targets: T,
    scene(s, tw, dt) { ambTargets(s, tw, T); if (eng) eng.update(T, dt); },
    useRecording(id, buffer) { if (eng) return eng.useRecording(id, buffer); pending.push([id, buffer]); return true; },
  };
})();

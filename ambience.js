// Tidewright ambient beds (Phase 9, docs/drafts/phase9-music-sound.md section 2): the five ambient sounds the game did not have yet.
// Rigging, halyard and hull (boatsound.js), rain on deck (weather.js), frogs, insects and birds (island-life.js, birds.js) stay
// where they are. This module adds:
//   sailcloth   rain on the sail overhead: broad soft patter while you are aboard under sail; a dull flap when she loses way
//   quay        Gullhaven quay: talk at the stalls, rope on posts and boxes on boards; from the water the knocks carry after the words blur
//   surf        surf on the reef: a low hiss across the lagoon, single crashes near the reef, louder with the swell even in light wind
//   reef        under water near living reef: shrimp snaps and fish grunts, fewer over sand
//   shore       waves on the nearest beach or rocks, one after another: near and loud at the water's edge, gone a hundred metres off
//   deckrain, leafrain, roofrain   what the rain falls on where you stand: planks, leaves, or roofs and stones (weather.js has the rain in the air)
//   coldwind, falls, ice   the cold north's own: wind over bare rock and snow, a fall's roar as you near it, and pack ice (creaks, pops, drips; no palms there)
//   palms       wind in palms: a dry rustle as the breeze rises and taps from loose fronds, while you are ashore
//   insects, fire   crickets at night and a camp fire near by: recordings only (recordings.js), silent until theirs has loaded. The
//               insects follow island-life.js's own night chorus: each cricket it would have made in code calls ambience.chorus()
// Each bed is code-made: filtered noise for the steady part and short scheduled hits for the separate sounds. recordings.js can hand
// a bed a licensed recording (ambience.useRecording(id, buffer)); the recording then loops in place of the noise and the hits stay.
// soundwire.js feeds the scene a few times a second: ambience.scene(scene, tw, dt). No allocation per frame; at most HIT.max hits
// per second across all beds.
import { audio } from './audio.js';
import { seamless, playLoop, fadeOff } from './noise.js';

// Every number in one table. Gains are linear, before the master; 0.05 is about -26 dB.
export const AMB = {
  tc: 0.8,                                                      // s, how fast a bed follows its target level
  sailcloth: { gain: 0.05, lo: 900, hi: 5200, flap: 0.6, flapRate: 0.5, slack: 1.2 },   // flap: gain of a flap hit, flapRate per s when slack (speed < slack m/s)
  quay: { gain: 0.045, r: 380, near: 120, murmurLo: 280, murmurHi: 1400, knockRate: 0.9, knock: 0.5, ropeRate: 0.35, rope: 0.35 },
  surf: { gain: 0.06, crashRate: 0.25, crash: 0.55, reefW: 0.15, swellMin: 0.25 },   // reefW: zones.js reef weight at the camera for "near a reef"
  reef: { snapRate: 9, snap: 0.22, gruntRate: 0.25, grunt: 0.35, reefW: 0.3, sandK: 0.25 }, // rates at full reef weight; over sand x sandK
  palms: { gain: 0.04, windFrom: 3, windFull: 11, tapRate: 0.6, tap: 0.3, ground: 0.4 },  // ground: m above sea level that counts as ashore
  shore: { gain: 0.115, hiss: 0.045, period: 7.6, fall: 14 },   // the waves on the nearest beach or rock: a wash and the hiss that follows it, one every `period` s; half as loud `fall` m off
  deckrain: { gain: 0.085, dripRate: 5, drip: 0.32 },           // rain on planks underfoot: hollow, with single fat drops
  leafrain: { gain: 0.060, dripRate: 2, drip: 0.20 },           // rain in the trees, ashore
  roofrain: { gain: 0.055, dripRate: 3, drip: 0.28 },           // rain on roofs and stones, in a town, and the gutters
  coldwind: { gain: 0.05, from: 1.5, full: 11 },                // the wind over rock and snow: low and hollow, in slow gusts
  falls: { gain: 0.085, near: 45, r: 700 },                     // a waterfall: its roar at `near` m is half of what it is at the foot; nothing past r
  ice: { gain: 0.022, popRate: 2.4, pop: 0.16, creakRate: 0.16, creak: 0.3, r: [1500, 2500] },   // loose ice: water lapping under the floes, old air popping out, a floe grinding on another now and then
  insects: { gain: 0.05, hold: 5, rise: 2.5 },                  // hold: s the chorus goes on after the last cricket island-life called
  fire: { gain: 0.05, near: 3, r: 28 },                         // a camp fire: half as loud at `near` m, nothing past r
  HIT: { max: 14 },                                             // hits per second over all beds
};
export const AMB_IDS = ['sailcloth', 'quay', 'surf', 'reef', 'palms', 'shore', 'deckrain', 'leafrain', 'roofrain', 'coldwind', 'falls', 'ice', 'insects', 'fire'];
const REC_ONLY = new Set(['insects', 'fire']);
const OWN_HITS = { surf: ['crash'], leafrain: ['dripL'], roofrain: ['dripR'] };   // separate sounds a recording already has in it

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The level each bed wants (0..1) and its hit rates, from the sound wire's scene. Pure, writes into out. */
export function ambTargets(s, tw, out) {
  const A = AMB, aboard = s.sailing || tw?.player?.mode === 'helm';
  const zw = tw?.zones?.weights?.reef ?? 0, wave = tw?.weather?.state?.wave ?? 1;
  out.sailcloth = aboard && !s.under ? clamp01(s.rain * 1.4) : 0;
  out.flap = aboard && !s.under && s.speed < A.sailcloth.slack && (tw?.boat?.anchorState === 'up') ? A.sailcloth.flapRate * clamp01(s.wind / 6) : 0;
  const cold = clamp01(s.cold || 0), qd = Math.min(s.quayDist, s.quayN ?? 1e9);   // (quayN: Ravenhithe's quay; the music keeps to Gullhaven's)
  const q = qd < A.quay.r ? clamp01((A.quay.r - qd) / (A.quay.r - A.quay.near)) : 0;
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
  out.palms = ashore ? w * (1 - cold) : 0; out.tap = out.palms * A.palms.tapRate;
  out.coldwind = s.under ? 0 : cold * (ashore ? 1 : 0.55) * (0.12 + 0.88 * clamp01((s.wind - A.coldwind.from) / (A.coldwind.full - A.coldwind.from)));
  const fd = s.fallD ?? 1e9; out.falls = fd < A.falls.r ? (s.under ? 0.25 : 1) * (1 - fd / A.falls.r) / (1 + fd / A.falls.near) : 0;
  const ik = clamp01(s.iceK || 0); out.ice = s.under ? 0 : ik; out.pop = ik * A.ice.popRate * (s.under ? 2 : 1); out.creak = ik * A.ice.creakRate;
  const fr = s.fireD ?? 1e9; out.fire = s.under || fr > A.fire.r ? 0 : (1 - fr / A.fire.r) / (1 + fr / A.fire.near);
  const near = s.under || !(s.shoreD < 400) ? 0 : 1 / (1 + s.shoreD / A.shore.fall);
  out.shore = clamp01(near * near * 1.6) * clamp01(0.35 + 0.4 * wave);
  const rain = s.under ? 0 : clamp01(s.rain * 1.3), deck = p && (p.mode === 'helm' || p.mode === 'crew'), town = qd < 260 || s.tavernDist < 200;
  out.deckrain = deck ? rain : 0; out.dripD = out.deckrain * A.deckrain.dripRate;
  out.roofrain = !deck && town ? rain : 0; out.dripR = out.roofrain * A.roofrain.dripRate;
  out.leafrain = ashore && !town ? rain * (1 - 0.6 * cold) : 0;   // (turf and rock there, no trees)
  out.dripL = out.leafrain * A.leafrain.dripRate;
  return out;
}
export const newAmbTargets = () => ({ sailcloth: 0, flap: 0, quay: 0, knock: 0, rope: 0, surf: 0, crash: 0, snap: 0, grunt: 0, palms: 0, tap: 0, shore: 0, deckrain: 0, dripD: 0, leafrain: 0, dripL: 0, roofrain: 0, dripR: 0, coldwind: 0, falls: 0, ice: 0, pop: 0, creak: 0, insects: 0, fire: 0 });

/** The engine on a context (exported for tests with a fake context). */
export function createAmbience(ctx, out, rng = Math.random) {
  const sr = ctx.sampleRate, A = AMB;
  const raw = new Float32Array(Math.round(sr * 3.2));
  for (let i = 0, b = 0; i < raw.length; i++) { const w = rng() * 2 - 1; b = 0.97 * b + 0.03 * w; raw[i] = w * 0.6 + b * 2.2; }   // a little weight below
  const nd = seamless(raw), noise = ctx.createBuffer(1, nd.length, sr); noise.copyToChannel(nd, 0);
  const bus = ctx.createGain(); bus.gain.value = 1; bus.connect(out);
  const beds = {};
  function bed(id, lo, hi, gain) {
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = lo;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = hi;
    const g = ctx.createGain(); g.gain.value = 0; src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(bus);
    src.start(ctx.currentTime, rng() * 2);   // (each bed from its own place in the noise: two that play together do not beat)
    beds[id] = { src, hp, lp, g, gain, lvl: 0, rec: null };
  }
  bed('sailcloth', A.sailcloth.lo, A.sailcloth.hi, A.sailcloth.gain);
  bed('quay', A.quay.murmurLo, A.quay.murmurHi, A.quay.gain);
  bed('surf', 160, 2600, A.surf.gain);
  bed('palms', 1800, 7000, A.palms.gain);
  bed('shore', 110, 850, A.shore.gain); bed('shoreHiss', 1400, 6500, A.shore.hiss);
  bed('deckrain', 220, 1500, A.deckrain.gain); bed('leafrain', 600, 3800, A.leafrain.gain); bed('roofrain', 1100, 6000, A.roofrain.gain);
  bed('coldwind', 170, 620, A.coldwind.gain); bed('falls', 130, 3200, A.falls.gain); bed('ice', 500, 2200, A.ice.gain);
  const quiet = new Set();   // hits left to a bed's recording
  let hitsThisSec = 0, secT = 0, hitsAll = 0;
  const rate = { flap: 0, knock: 0, rope: 0, crash: 0, snap: 0, grunt: 0, tap: 0, dripD: 0, dripL: 0, dripR: 0, pop: 0, creak: 0 };
  function hit(t, f, q, dur, gain, type = 'bandpass', tone = 0) {   // a short noise hit, or a tone (grunt) when tone > 0
    if (hitsThisSec >= A.HIT.max) return; hitsThisSec++; hitsAll++;
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.min(0.01, dur * 0.2));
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
    dripD: (t) => hit(t, 340 + rng() * 420, 5, 0.06, A.deckrain.drip * A.deckrain.gain * (0.4 + 0.6 * rng()) * 6),
    dripL: (t) => hit(t, 900 + rng() * 900, 4, 0.04, A.leafrain.drip * A.leafrain.gain * (0.4 + 0.6 * rng()) * 6),
    dripR: (t) => hit(t, 1300 + rng() * 1500, 7, 0.05, A.roofrain.drip * A.roofrain.gain * (0.4 + 0.6 * rng()) * 6),
    pop: (t) => hit(t, 1900 + rng() * 2600, 6, 0.018 + rng() * 0.02, A.ice.pop * (0.3 + 0.7 * rng())),
    creak: (t) => hit(t, 420 + rng() * 260, 2, 0.35 + rng() * 0.5, A.ice.creak * (0.4 + 0.6 * rng()), 'bandpass', 130 + rng() * 110),
    tap: (t) => hit(t, 2400 + rng() * 1200, 2.5, 0.05, A.palms.tap * A.palms.gain * 6),
  };
  return {
    beds,
    get hits() { return hitsAll; },
    /** Set targets (from ambTargets) and schedule the next dt of hits. */
    update(T, dt) {
      const t = ctx.currentTime;
      secT += dt; if (secT >= 1) { secT = 0; hitsThisSec = 0; }
      // the waves on the shore: each comes in with a rising wash, breaks, and draws back with a hiss; no two alike
      const ph = t / A.shore.period + 0.11 * Math.sin(t * 0.23), n = Math.floor(ph), u = ph - n, h = Math.sin(n * 91.7) * 43758.5453, size = 0.55 + 0.45 * (h - Math.floor(h));
      const wash = size * (u < 0.34 ? 0.25 + 0.75 * Math.pow(u / 0.34, 2) : 0.25 + 0.75 * Math.pow(1 - (u - 0.34) / 0.66, 2.2)), draw = size * (u < 0.30 ? 0.12 : 0.12 + 0.88 * Math.sin(Math.PI * Math.min(1, (u - 0.30) / 0.55)) ** 2);
      for (const id in beds) {
        const B = beds[id], sh = id === 'shore' ? (B.rec ? 1 : wash) : id === 'shoreHiss' ? (beds.shore.rec ? 0 : draw) : id === 'coldwind' ? 0.62 + 0.26 * Math.sin(t * 0.41) + 0.12 * Math.sin(t * 1.07 + 2) : 1, want = (id === 'shoreHiss' ? T.shore || 0 : T[id] || 0) * B.gain * sh;
        if (Math.abs(want - B.lvl) > 1e-4) { B.lvl = want; B.g.gain.setTargetAtTime(want, t, sh === 1 ? A.tc : id === 'coldwind' ? 0.6 : 0.3); }
      }
      for (const k in rate) {
        const r = quiet.has(k) ? 0 : T[k] || 0; if (r <= 0) continue;
        let n = 0; const p = r * dt;   // Poisson-ish: whole hits plus a chance of one more
        n = Math.floor(p); if (rng() < p - n) n++;
        for (let i = 0; i < n; i++) play[k](t + 0.05 + rng() * dt);
      }
    },
    /** Swap a bed's noise for a licensed recording that loops (recordings.js). The recording goes straight to the bed's level
     *  (its filters were for shaping noise), one fading into the other; the bed's hits stay, but for those the recording has in
     *  it (OWN_HITS). opts: { gain, loop: [start, end] }. False for a bed there is not. */
    useRecording(id, buffer, opts = {}) {
      if (!buffer) return false;
      let B = beds[id];
      if (!B) { if (!REC_ONLY.has(id)) return false; const g = ctx.createGain(); g.gain.value = 0; g.connect(bus); B = beds[id] = { g, gain: A[id].gain, lvl: 0, rec: null }; }
      if (B.rec) { B.src.stop(ctx.currentTime); B.src.disconnect(); } else if (B.src) fadeOff(ctx, B.src, B.lp, B.g);
      B.src = playLoop(ctx, { buffer, ...opts }, B.g).src; B.rec = buffer; for (const k of OWN_HITS[id] || []) quiet.add(k); return true;
    },
  };
}

/** The game's ambience: built after the first click or key, fed by soundwire.js. */
export const ambience = (() => {
  let eng = null, pending = [];
  const T = newAmbTargets(); let chorusT = 0;
  audio.onReady?.((ctx) => { try { eng = createAmbience(ctx, audio.outside || audio.out); for (const p of pending) eng.useRecording(...p); pending = []; } catch (e) { eng = null; } });
  return {
    get engine() { return eng; },
    targets: T,
    /** The night chorus is singing: island-life.js called a cricket (recordings.js hooks that call). */
    chorus() { chorusT = AMB.insects.hold; },
    scene(s, tw, dt) {
      ambTargets(s, tw, T);
      chorusT = Math.max(0, chorusT - dt); T.insects += ((s.under || !chorusT ? 0 : 1) - T.insects) * Math.min(1, dt / AMB.insects.rise);
      if (eng) eng.update(T, dt);
    },
    useRecording(id, buffer, opts) { if (eng) return eng.useRecording(id, buffer, opts); pending.push([id, buffer, opts]); return true; },
  };
})();

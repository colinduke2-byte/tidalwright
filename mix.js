// Tidewright: the rules for the mix (docs/drafts/phase9-music-sound.md section 4). Pure numbers, no Web Audio: soundwire.js asks
// duckFor() a few times a second and hands the result to music.js (music.setDuck), which glides its own duck gain to it.
//
//   import { MIX, duckFor, newMixScene } from './mix.js';
//   const s = newMixScene(); ... fill s ...; const g = duckFor(s);   // 0..1, multiplies the score's level
//
// 1. The score ducks before a storm warning sounds and stays down until the warning ends.
// 2. The score (and the tavern's own playing, which is a cue of the score) drops while someone speaks; it comes back after the last line.
// 3. While the glasses are up the cue fades so the bird's call and its direction stay clear.
// 4. A running reel, a strained line and a boat knock sit in front of the fishing cue.
// 5. On a dive, breath and surface cues come forward as air runs low, and the music falls away.
// 6. Audible crew singing or tavern playing takes the foreground: the score fades rather than run two tunes together.
// The lowest rule wins (they multiply only through min), so two rules at once never push the score to nothing by accident.

export const MIX = {
  warn: 0.12,        // 1. the score under a storm warning (the warning toast and the glass's fall are heard over it)
  speech: 0.45,      // 2. while a line is spoken near you
  glasses: 0.3,      // 3. binoculars or the spotting scope up
  reel: 0.55,        // 4. while the reel runs or the line strains (tension above reelT)
  reelT: 0.6,
  airFrom: 0.4,      // 5. air (0..1) at which the music starts to fall away under water ...
  airZero: 0.12,     //    ... and the air at which it has gone (linear between)
  song: 0,           // 6. someone else's tune is audible (crew singing): the score goes
  down: 0.25, up: 1.4,   // glide time constants (s): ducking is quick, coming back is slow
};

export function newMixScene() {
  return { stormWarn: false, speaking: false, glasses: false, reeling: false, tension: 0, under: false, air: 1, singing: false };
}

/** The score's level multiplier for this moment (0..1). */
export function duckFor(s) {
  let g = 1;
  if (s.stormWarn) g = Math.min(g, MIX.warn);
  if (s.speaking) g = Math.min(g, MIX.speech);
  if (s.glasses) g = Math.min(g, MIX.glasses);
  if (s.reeling || s.tension > MIX.reelT) g = Math.min(g, MIX.reel);
  if (s.under && s.air < MIX.airFrom) g = Math.min(g, Math.max(0, (s.air - MIX.airZero) / (MIX.airFrom - MIX.airZero)));
  if (s.singing) g = Math.min(g, MIX.song);
  return g;
}

/** The glide time constant toward a target: quick when the score must make room, slow when it comes back. */
export const glideFor = (from, to) => (to < from ? MIX.down : MIX.up);

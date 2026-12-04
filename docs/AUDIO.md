# Audio review

Every sound in the game, where it plays, how it is made, and a frank rating. **Part 1 of the Phase 5 audio review**
(survey, plus fixes in the files the lead allowed). Part 2 is listed at the end.

## Read this first

- **Nothing here was heard.** Headless Chromium has no speakers. The ratings (harsh, ok, good) come from reading the synthesis
  code and from measuring each cue offline (see "How it was measured"). "Harsh" means a raw sawtooth, square or pure tone, an
  unfiltered noise burst, a very high-Q filter, or a bright narrow spectrum. Whether a cue is actually pleasant or annoying is a
  job for the player's ears: the list is at the end.
- All sound is made in code with WebAudio (oscillators, looped noise, filters, gain envelopes). There are no audio files anywhere.
  A search for AudioContext, createOscillator, createBufferSource and createBiquadFilter finds audio code in only ten files:
  dive.js, encounters.js, fishing.js, island-life.js (and birds.js through it), kelpforest.js, landmarks.js, sharks.js, ship.js,
  spear.js and weather.js.
- "Before to after" figures in the tables are measured at the speakers' input, with each module at its own volume setting, in
  dBFS (0 is the clipping point) and as the spectral centroid (the "centre of gravity" of the sound: higher is brighter and more
  piercing). Only changes bigger than 1 dB or 60 Hz are shown as a pair. Cues that were not touched (all of dive.js, ship.js, the blow and the splashes) still differ by a dB or two between runs, because their content is random; that is noise in the measurement, not a change.
- Ratings: "harsh to ok" means harsh before the change and ok after. "new" means the sound did not exist before.

## Cross-cutting problems (not fixable inside one file)

1. **Up to nine separate AudioContexts**: dive, weather, encounters, island-life, spear, landmarks, fishing, ship (and sharks, if
   dive has no context). Some browsers (Safari and some mobile browsers) allow only a handful. One shared context and one master
   bus would fix this, and would let the next point be fixed.
2. **The player cannot turn sound down.** There is no volume or mute control in the interface. The only switch is `?mute=1` in
   the URL, and it reaches only the dive module's own sounds, sharks, spear and landmarks (they read `dive.audio`). Weather,
   encounters, island-life, fishing, ship and the kelp rustle do not read it (from reading the code).
3. **Under-water treatment is inconsistent.** dive.js closes a lowpass; spear (1.7 kHz) and landmarks (700 Hz) do too; island-life
   now does; weather cuts the rain and wind gain to 25% and nothing else; encounters only lowers its volume a little; ship and sharks do nothing special.
4. **Levels are not planned as a mix.** From the offline renders: thunder, a shark bite and a spear thunk peak at -5 to -10 dBFS;
   most calls, clicks and the reel sit at -25 to -40 dBFS. That is a 30 dB range, so quiet cues vanish under the beds.
5. **Low-frequency cues are inaudible on small speakers**: the shark notice and pulse (under 100 Hz), the heartbeat (52 Hz) and
   the dive rumble (70 Hz) have almost all their energy below 150 Hz. (The shark cues now carry an octave above.)
6. **Gaps: things that make no sound at all.** Boat hull, rigging and sails; waves slapping the hull; oars and rowlocks; footsteps
   and swimming strokes; the cast, the bite and the landing in fishing (the splash is new); fish and coins at the market and
   other UI (the only UI sound is a faint dive click); town ambience; music. There is no separate drag sound: the reel scream is
   the drag.

## dive.js (not edited: another agent owns it)

The underwater bed and the diver's own sounds. One AudioContext, master gain 0.5, everything heard under water goes through a lowpass that closes with depth (1100 to 520 Hz).

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Water bed | Whenever the lens is under water | Looped 4 s brown noise through a lowpass (340 Hz, drifting with a 0.09 Hz LFO), louder with depth | good | not measured | Continuous, so not in the offline table. The loop is cross-faded so it does not click. |
| Rumble | Deeper than 4 m | Same noise through a 70 Hz bandpass, gain by depth | ok | not measured | Almost all of it sits under 100 Hz: it is felt on headphones and lost on laptop and phone speakers. |
| Exhale (bubbles) | Diver lets out a breath | Lowpass hiss plus 5 to 11 short rising sine blips, 260 to 680 Hz, random | ok | -31.1 to -29.7 dB; 546 to 529 Hz | Believable, a little cartoon-like. Quiet. |
| Plunge | Lens goes under | Hiss sweeping 2600 to 240 Hz plus nine rising blips | ok | -23.8 dB, 1024 Hz | Fine. The blips repeat the same shape every time. |
| Surface and gasp | Lens breaks the surface | Two bandpass hisses (water falling away, a breath in at Q 2.2) | ok | -30.5 dB, 2120 Hz | The breath in is a narrow hiss; reads as air, not as a breath. |
| Heartbeat | Air is short | Two sine thumps, 62 to 40 Hz and 54 to 38 Hz | ok | -22.0 dB, 52 Hz | Pure low sine: effectively silent on small speakers. Needs an octave above (like the shark cues now have). |
| Distant call | Rare, deep water | Sine starting at 120 to 180 Hz, gliding up a third and back down, with vibrato, lowpass 420, feedback delay 0.43 s | good | -34.2 to -33.6 dB; 168 to 229 Hz | Atmospheric. Quiet (about -32 dBFS), which suits it. |
| UI click | Menu click | 30 ms sine blip 1500 to 900 Hz | ok | -32.6 dB, 1275 Hz | Very faint (-33 dBFS peak): the only UI sound in the game, and almost inaudible. |

## sharks.js

Cues for the shark state machine. They use the dive context when it exists, otherwise their own. Now routed through one bus per context (lowpass 2.2 kHz, gain 0.7, soft limiter), and one shared noise buffer instead of a new buffer per cue.

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Notice | A shark takes an interest | Two sines, 98 and 104 Hz, 0.9 s | ok | -21.1 to -17.8 dB; 99 to 112 Hz | Below 120 Hz, so inaudible on small speakers; an octave sine is now added. |
| Warning pulse | Threat above 0.5; quicker as it nears | Two sine thumps, 58 to 44 Hz | ok | -10.9 to -8.4 dB; 53 to 61 Hz | Same: an octave above is now added so it can be heard without headphones. |
| Rush / strike | Charge or strike starts | WAS a raw sawtooth 70 to 240 Hz plus an unfiltered white-noise burst; NOW the saw goes through a lowpass that follows its pitch, noise is darkened with a soft start | harsh to ok | -15.5 to -15.8 dB; 369 to 139 Hz | The old version buzzed. Not heard by me. |
| Bump | Shark bumps the diver or steals a fish | Sine 90 to 38 Hz plus a short 300 Hz noise | ok | -8.5 to -7.3 dB; 76 to 81 Hz | Good weight; the loudest-feeling short cue after the bite. |
| Bite | A bite lands | Sine thump 120 to 34 Hz plus two filtered noise bursts | harsh to ok | -4.8 to -4.5 dB; 348 to 143 Hz | Was white-noise bursts with a linear fade straight to the speakers, the loudest cue in the game (-4.6 dBFS). Now limited and softened, still the loudest, as it should be. |
| Flinch | The diver jabs a shark | Triangle 220 to 120 Hz plus a 1.8 kHz noise burst | harsh to ok | -17.5 to -13.4 dB; 789 to 320 Hz | The old noise burst was a dry "tsk". Now darker. |

## encounters.js

Whales, dolphins and sea lions. One context, master gain 0.55, shared noise buffer, rate-limited splashes.

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Whale call | A whale within earshot | Triangle 95 to 190 to 70 Hz glide, 5.5 Hz wobble, lowpass 520; now an octave sine above it | ok | -14.5 to -11.9 dB; 152 to 173 Hz | The lone triangle was thin; the octave gives it body. Needs ears: does it sound like a whale or like a foghorn? |
| Blow | Whale and dolphin surfacing | 1.3 s bandpass noise at 900 Hz | ok | -15.4 dB, 1721 Hz | Unchanged. Simple and fine. |
| Splash (dolphin re-entry) | Leaps | Sine thump 140 to 55 Hz plus lowpass noise sweeping 2400 to 380 Hz, rate-limited | good | -21.1 to -21.7 dB; 1083 to 1144 Hz | Already softened in an earlier round. |
| Splash (whale breach) | Breaches | Same, longer (up to 1.6 s) | good | -16.3 to -12.7 dB; 1314 to 1350 Hz |  |
| Dolphin whistle | Dolphins at the boat | WAS a pure sine 3.4 to 4.6 kHz; NOW 2.6 to 3.5 kHz, slower start, lowpass 4.8 kHz | harsh to ok | -34.1 to -36.2 dB; 4476 to 4109 Hz | A pure 4 kHz sine is the most piercing thing you can make. Now lower and rounder, still a whistle. |
| Sea lion bark | Sea lions near an island | Raw sawtooth 320 to 180 Hz, bandpass 700 Hz Q 1.2; now a lowpass before the formant, slower start | harsh to ok | -26.5 to -22.1 dB; 619 to 570 Hz |  |

## island-life.js and birds.js (shared synth)

Bird, seal and insect calls on one context (master 0.35). Each call is positional: gain falls off as (1 - d/maxD)^2 with a stereo pan, rate-limited, at most 8 at once. birds.js adds 9 species through the same voice function. NOW every sawtooth or square voice gets a gentle lowpass (about three times its top pitch), a softer start, and the whole bus closes to 600 Hz under water (before: only a gain cut).

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Gull | Near its colony or habitat, within 90 m | saw 900 to 2100 Hz, bandpass 1.7 kHz, 2 to 4 cries | harsh to ok | -29.2 dB, 1754 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Tern | Near its colony or habitat, within 90 m | square 1.7 to 2.6 kHz, bandpass 2.4 kHz | harsh to ok | -30.0 dB, 2224 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Gannet | Near its colony or habitat, within 90 m | saw 330 Hz with 38 Hz AM plus noise | ok | -25.5 to -24.7 dB; 982 to 891 Hz | Low and breathy; fine. |
| Seal | Near its colony or habitat, within 90 m | saw 250 to 170 Hz plus noise, 1 to 3 calls | ok | -21.0 to -19.8 dB; 532 to 525 Hz | Low and breathy; fine. |
| Goat | Near its colony or habitat, within 90 m | saw 430 Hz, bandpass 1.1 kHz Q 3, vibrato | harsh to ok | -32.8 dB, 981 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Hawk | Near its colony or habitat, within 90 m | sine 2.9 to 3.1 kHz falling to 2.1 kHz, vibrato | ok | -28.4 dB, 2784 Hz | A pure tone in the 3 to 5 kHz band, the ear's most sensitive: unchanged, quiet, short. Needs ears. |
| Skua | Near its colony or habitat, within 90 m | three square pulses around 1 kHz | harsh to ok | -29.8 dB, 1067 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Heron | Near its colony or habitat, within 90 m | saw 190 to 130 Hz with AM plus noise | ok | -22.8 to -24.1 dB; 774 to 727 Hz | Low and breathy; fine. |
| Peep | Near its colony or habitat, within 90 m | two sine peeps near 4 kHz | ok | -34.5 dB, 4117 Hz | A pure tone in the 3 to 5 kHz band, the ear's most sensitive: unchanged, quiet, short. Needs ears. |
| Cricket | Near its colony or habitat, within 90 m | sine 4.5 to 5.1 kHz with 28 to 36 Hz AM | ok | -38.5 to -38.5 dB; 5013 to 4578 Hz | A pure tone in the 3 to 5 kHz band, the ear's most sensitive: unchanged, quiet, short. Needs ears. |
| Frog | Near its colony or habitat, within 90 m | two square croaks 340 to 260 Hz, bandpass Q 4, AM | harsh to ok | -43.1 dB, 483 Hz | Almost inaudible (-43 dBFS at 10 m): a frog you cannot hear. |
| Parrot | Near its colony or habitat, within 90 m | saw 1.4 to 2.3 kHz with fast vibrato | harsh to ok | -29.7 dB, 2094 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Macaw | Near its colony or habitat, within 90 m | saw 0.8 to 1.3 kHz with AM plus noise | ok | -25.0 dB, 1278 Hz | Low and breathy; fine. |
| Kittiwake | Near its colony or habitat, within 90 m | three saw cries around 2 kHz | harsh to ok | -33.3 dB, 2104 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Sooty | Near its colony or habitat, within 90 m | square chatter near 3 kHz | harsh to ok | -33.9 dB, 3095 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Noddy | Near its colony or habitat, within 90 m | saw 700 to 500 Hz with AM | ok | -34.6 dB, 841 Hz | Low and breathy; fine. |
| Whitetern | Near its colony or habitat, within 90 m | three short square chirps near 1.7 kHz | harsh to ok | -36.4 dB, 1606 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Tropic | Near its colony or habitat, within 90 m | four sine chirps near 3.3 kHz | ok | -35.6 dB, 3363 Hz | A pure tone in the 3 to 5 kHz band, the ear's most sensitive: unchanged, quiet, short. Needs ears. |
| Piper | Near its colony or habitat, within 90 m | four sine peeps 2.6 to 3.3 kHz | ok | -32.5 dB, 3103 Hz | A pure tone in the 3 to 5 kHz band, the ear's most sensitive: unchanged, quiet, short. Needs ears. |
| Kingfisher | Near its colony or habitat, within 90 m | square 2.5 to 2.1 kHz rattle (22 Hz AM) | harsh to ok | -31.0 dB, 2334 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |

## spear.js (sound only)

The spear gun. Own context, output gain follows the dive volume (x1.3), lowpass 9 kHz in air and 1.7 kHz under water.

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Band creak | Drawing the band | Triangle 140 to 400 Hz plus a Q 4 hiss | ok | -30.9 to -27.3 dB; 331 to 336 Hz | Quiet. |
| Release (pneumatic) | Firing the pneumatic | Hiss 700 Hz plus sine 220 to 60 Hz | good | -15.8 dB, 782 Hz |  |
| Release (band gun) | Firing the band gun | Triangle 420 to 110 Hz plus a 2.4 kHz hiss | ok | -16.3 dB, 354 Hz |  |
| Release (sling) | Firing the sling | Same as the band gun | ok | -16.6 dB, 343 Hz |  |
| Thunk | A hit lands (pitch falls with weight) | Sine 150 to 70 Hz plus a short hiss | good | -11.0 dB, 99 Hz | The loudest spear cue, the right one to be loudest. |
| Sand | A miss kicks up sand | Lowpass noise 520 Hz | ok | -30.0 dB, 400 Hz |  |
| Band loaded | A band clicks into the gun | Triangle 300 to 520 Hz plus a Q 3 hiss at 3 kHz; now Q 1.6 at 2.3 kHz | ok | -24.9 to -25.6 dB; 2654 to 2420 Hz | The old "tink" was bright. |
| Pump | Pumping the pneumatic | Hiss plus a rising sine | ok | -23.5 dB, 155 Hz |  |
| Rock scratch | G scratches the rock to draw fish | Four hiss ticks at Q 4 and 2.6 to 3.5 kHz; now Q 1.8 at 1.9 to 2.6 kHz | harsh to ok | -29.0 to -25.6 dB; 3370 to 2784 Hz | Was thin and shrill. |
| Line zip | A big fish runs with the line | Hiss at Q 9 (a whistle), 1.8 to 3.4 kHz; now Q 3.5, 1.5 to 2.8 kHz | harsh to ok | -35.8 to -29.6 dB; 2734 to 2419 Hz | Was both whistly and very quiet (-34 dBFS); now 10 dB louder and rounder. |
| Tear free | A fish tears off or the line is lost | Hiss plus a raw sawtooth 260 to 90 Hz; now a triangle | harsh to ok | -18.7 to -17.3 dB; 1804 to 1276 Hz |  |
| Personal best | A new record fish | Triangle 660 Hz then 990 Hz | ok | -22.7 dB, 1019 Hz | A little jingle. Fine. |
| Click | Menu or gear click | Triangle 520 to 380 Hz, 50 ms | ok | -24.7 dB, 484 Hz |  |

## landmarks.js

The bell buoy (Mareth Bank). Own context; louder the nearer, quieter under water (lowpass 700 Hz).

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Bell buoy | Within 420 m of the buoy; rings with the swell | Five sine partials of 410 Hz (1, 1, 2.76, 5.4, 8.93), decays 3.2 to 0.45 s, lowpass 4.2 kHz; now a 12 ms strike (was 5 ms) and the fundamental doubled 1.7 Hz apart so it beats | ok to good | -19.2 dB, 613 Hz | Needs ears: the beating should read as a cast bell, not as a tremolo. |
| Bell buoy (diver) | Same, diving | Same, quieter and dull | ok | -30.9 dB, 435 Hz |  |

## fishing.js

The reel, and (new) splashes. Own context, started on the first trusted click or key. The reel was the only sound in fishing.js: there was no splash, no cast, no bite or landing sound at all.

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Splash (new) | Every visible fishing splash: lure lands, nibble, bite, fish jumps, landing, gaff | Dark noise through a lowpass sweeping down, plus a 150 to 60 Hz thump for the larger ones; level by drop count, falloff with distance from the camera, rate-limited to about 8 per second | new, ok | -35.4 dB, 565 Hz (new) | Hooked into the existing splash() particle function, so it needs no gameplay change. Needs ears. |
| Splash, big fish | A big fish jumping | Same, longer and louder | new, ok | -8.9 dB, 968 Hz (new) |  |
| Reel clicks | Line going out, slow | 18 ms click buffer: 330 Hz wooden knock under a 1.9 kHz ping, 1.5 ms start; was a 2.6 kHz plus 5.3 kHz ping | ok to good | -33.2 to -30.6 dB; 2842 to 751 Hz | Before: 89% of its energy at 2 to 5 kHz, a bright tick. Now mostly 150 to 600 Hz. |
| Reel, running | Line going out faster | Same, 24 clicks a second | ok | -33.0 to -30.6 dB; 2840 to 762 Hz |  |
| Reel scream (the drag) | A fish takes line fast (above 26 clicks a second, clicks blur into a buzz) | Looped smoothed noise through a bandpass (Q 3.5 before, 1.4 now) that rises with the speed | ok | -37.4 to -24.9 dB; 2173 to 1635 Hz | A weakness in the original: the scream was barely louder than the clicks it replaces (RMS only 2.6 dB above the running clicks, and its peak 4 dB below the slow clicks), when it is the moment a fish runs. Now it is about 12 dB louder in RMS than the running clicks. There is no separate drag sound: the scream is the drag. |

## weather.js

Rain, wind, sea and thunder. Own context, master 0.6, one shared 4 s brown noise loop; the rain and wind beds are cut to 25% when the camera is under water.

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Sea wash (new) | Always, above water | Brown noise through a lowpass (380 to 900 Hz with sea state and wind), slow swell in the level (about 9 s), off under water (dive.js has its own bed) | new, ok | silent to -24.6 dB; 0 to 212 Hz | The roadmap asked for a sea: there was none. It is quiet (-39 dBFS RMS). Needs ears: is it too constant? |
| Sea, rough | Big waves | Same, louder and brighter | new, ok | -32.4 to -19.5 dB; 316 to 254 Hz |  |
| Rain, light | Rain | WAS brown noise through a 1.4 kHz highpass (a thin even hiss, the same shape at light and heavy); NOW a 3 s buffer of soft hiss with about 190 drops a second pattering on it, band 0.7 to 7.5 kHz | ok to good | -28.0 to -22.0 dB; 2915 to 719 Hz | The measured row includes the sea wash underneath. Needs ears: the 3 s loop could be noticeable as a repeat. |
| Rain, heavy | Heavy rain | Same, louder | ok to good | -20.1 to -17.6 dB; 2915 to 1871 Hz |  |
| Wind | Wind above 9 m/s | Brown noise through a moving bandpass 220 to 480 Hz, gusting | good | -18.9 to -16.3 dB; 432 to 340 Hz | Unchanged; the extra 2 dB is the sea wash, which is now always under it. |
| Storm (all beds) | Storm | All three together | ok to good | -18.8 to -15.1 dB; 1018 to 1000 Hz | Peak about -15 dBFS: no clipping with everything on. The beds now include the sea wash. |
| Thunder, overhead | Lightning (delay = distance / 230 m/s) | Noise at 0.55 to 0.8 speed, lowpass sweeping down to 70 Hz, rolling envelope | good | -10.6 dB, 201 Hz | Unchanged. |
| Thunder, distant | Far lightning | Same, darker and quieter | good | -16.4 dB, 159 Hz |  |

## ship.js chain sounds (not edited: another agent owns it)

The anchor chain and windlass. Own context, master 0.5.

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Chain rattle | Anchor goes down or comes up | A noise hit per link: bandpass at 1.7 to 4.3 kHz, Q 9, plus a 260 to 500 Hz thud every third link | harsh | -22.5 dB, 2837 Hz | 77% of the energy between 2 and 5 kHz, and Q 9 makes each hit ring like a small bell. Wants Q around 3 and a lower centre. Left alone: not my file. |
| Chain, hauling | Hauling | Same, slow | harsh | -25.4 dB, 2670 Hz | Same. |
| Anchor splash | Anchor hits the water | Two bandpass noise hits, 700 and 2400 Hz | ok | -18.3 dB, 2364 Hz |  |
| Clunk | Anchor seats | Bandpass 180 Hz plus a Q 8 tick at 2.1 kHz | ok | -26.7 dB, 604 Hz |  |

## kelpforest.js (not measured)

Kelp rustle, read from the code only.

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Kelp rustle | Inside the kelp forest (on dive's context) | Looped white noise with a 37 Hz wobble through bandpass 1.3 kHz and lowpass 1.8 kHz, gain by kelp density | ok | not measured | Connects straight to the destination, so it skips the dive master and wet lowpass: it ignores the dive volume and `?mute=1`. |

## What was changed (part 1)

| File | Change |
|---|---|
| sharks.js | One bus per context (lowpass, gain, soft limiter) instead of straight to the speakers; one shared noise buffer instead of one per cue; filtered noise with a 20 ms start and a falling filter; saw and square tones lowpassed; an octave above every sine under 140 Hz so the cues survive small speakers. |
| island-life.js | Voices: softer start (no 30 ms linear ramp), lowpass on every saw and square, a bus lowpass that closes to 600 Hz under water. birds.js benefits through the shared voice. |
| encounters.js | Whale call thickened with a quiet octave; whistle lower, rounder and slower to start; sea lion bark lowpassed before the formant. |
| spear.js | Sound only: noise starts 12 ms instead of 6 ms, scratch, zip, band and tear softened (lower Q, lower centre, no sawtooth), zip and creak levelled. gun and spear-main tests still pass. |
| landmarks.js | Bell: 12 ms strike, lowpass 4.2 kHz, the fundamental doubled for a slow beat. |
| fishing.js | Reel click rebuilt (low knock plus softer ping), buzz smoother and now louder than the clicks, reel level up, and a new splash sound hooked into the existing splash() function. |
| weather.js | Rain rebuilt as a patter, a new sea wash, `audio.update` takes an optional fifth argument (sea state; the one call site passes `cur.wave`). |
| tests/audio/render.mjs | The offline renderer and measurements (below). |

Test hooks: four one-line registrations `(globalThis.__twAudio ??= {}).x = ...` (fishing, encounters, landmarks, spear), which
let the offline test reach each module's sound object. They do nothing else.

## How it was measured

`node --import ./tests/zone/on-index.mjs tests/audio/render.mjs [--old] [--json]`

The page is loaded in headless Chromium with AudioContext replaced by a subclass of OfflineAudioContext whose clock is set by the
test and whose state is always "running". The test then calls each module's own cue code (the real game, unchanged), renders every
context, and measures each cue: peak and RMS in dBFS, count of clipped samples, spectral centroid, and the share of energy in five
bands (under 150 Hz, 150 to 600, 600 to 2k, 2 to 5k, over 5k) from an averaged FFT of the loud part of the cue. The run passes when
nothing clips, nothing is non-finite, nothing is nearly silent and the page has no console errors. `--old` renders the same cues from
the committed sources of the changed files, for the before columns. Reports go to p4shots/audio/report-new.json and report-old.json.

Limits of the test: it proves "present, not clipping, not shrill by the numbers, sensible level". It cannot say whether a cue is
pleasant, whether it sounds like the thing it is meant to be, or whether a loop is noticeable. It does not render the dive bed and
rumble (continuous), the kelp rustle (needs a forest), or what happens when many cues overlap in a real session.

## What needs the player's ears

1. **Shark rush, bite and flinch**: was the buzz and the dry "tsk" the problem, and does the new version still frighten?
2. **Whale call**: whale or foghorn? Is the octave too much?
3. **Dolphin whistle and sea lion bark**: is the lower whistle still a whistle? Does the bark sound like a bark?
4. **Island birds**: gull, tern, skua, goat and frog. The spectra barely moved; the softer start is the real change. Are they still piercing? Is the frog audible at all?
5. **Rain**: the 3 s patter loop (is the repeat audible?) and the new sea wash (is it too constant or too loud with wind and rain on?).
6. **Fishing**: the reel click (a wooden knock now), the scream (about 12 dB louder than before relative to the clicks: too loud?), and the new splashes (too many when a fish runs?).
7. **Bell buoy**: slow beating, or tremolo?
8. **Spear scratch, zip and tear**: softer, but still believable?
9. **Chain rattle** (not changed): the Q 9 ringing.

## Part 2 (suggested, not done)

1. One shared AudioContext with a master bus, a master volume and a mute in the settings, a common under-water lowpass and a duck for loud events (bite, thunder).
2. A level map: pick a target loudness for beds, calls, UI and events, and set each cue to it.
3. Fix the chain rattle (ship.js), the heartbeat and rumble (dive.js), the kelp rustle's routing (kelpforest.js).
4. Fill the gaps: hull and rigging creaks, wave slaps, oars, footsteps, swimming, the cast and the bite, market and UI sounds.
5. Vary repeated calls (pitch and timing jitter) so a colony does not repeat one gull.

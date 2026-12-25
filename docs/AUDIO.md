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

1. **One shared AudioContext (part 2, audio.js)** carries every module except two: weather, encounters, island-life and birds,
   sharks, spear, landmarks, fishing, the kelp rustle and the new sfx.js all connect to one master bus. **Still on their own
   contexts, bypassing the master:** dive.js (its bed, bubbles, plunge, heartbeat and so on; it is another agent's file) and the
   ship.js chain sounds (anchor, windlass, chain). dive.js is kept in step: `audio.attachDive` copies the master mute and volume onto
   `dive.audio` (volume 0.5 times the master level), so mute and volume reach it too. The ship.js chain sounds ignore the master.
2. **The player can turn sound down (part 2).** The settings panel (gear button) has a Sound section: a volume slider and a
   "Mute sound" switch, kept in localStorage (`tidewright.audio.v1`). The master gain is the volume squared, so the slider feels
   even. `?mute=1` in the address still wins: the panel then shows the controls disabled with a note. Before part 2 the only
   switch was `?mute=1`, and it reached only dive, sharks, spear and landmarks.
3. **Under-water treatment: one shared stage, plus older per-module filters that stack with it.** audio.js now ends every shared sound in a
   lowpass (16 kHz at rest, 1.8 kHz under water) and a gain of 0.8, gliding with a 0.18 s time constant. It reads the camera height from
   `window.__tw.camera.position.y` ten times a second (under below -0.1 m, back above at +0.1 m; no hook is needed beyond that existing export);
   `audio.setUnderwater(true|false|null)` overrides it. Measured: the rain bed goes from a 1750 Hz to a 680 Hz centroid and 2.8 dB quieter.
   dive.js and ship.js keep their own contexts and are not behind it (dive.js has its own lowpass). Still stacking a second filter on top: island-life
   (600 Hz), spear (1.7 kHz) and landmarks (700 Hz) are filtered twice and so are a little duller than intended; weather still cuts the rain and
   wind gain to 25%. Suggested: remove those module filters once a person has listened.
4. **Levels are not planned as a mix.** From the offline renders: thunder, a shark bite and a spear thunk peak at -5 to -10 dBFS;
   most calls, clicks and the reel sit at -25 to -40 dBFS. That is a 30 dB range, so quiet cues vanish under the beds.
5. **Low-frequency cues are inaudible on small speakers**: the shark notice and pulse (under 100 Hz), the heartbeat (52 Hz) and
   the dive rumble (70 Hz) have almost all their energy below 150 Hz. (The shark cues now carry an octave above.)
6. **Gaps.** Part 2 filled footsteps (deck, dock, sand, ground, shallows), swimming strokes, splashes in the water, oars, the cast,
   the nibble and the bite (section sfx.js). Still silent: the boat's hull, rigging and sails; waves slapping the hull; the player
   under water (strokes and kicks); fish and coins at the market and all other UI (the only UI sound is a faint dive click);
   the other players' footsteps and splashes (remote-players.js was not to be edited); town ambience; music. There is no separate
   drag sound: the reel scream is the drag.
## dive.js (not edited: another agent owns it)

The underwater bed and the diver's own sounds. One AudioContext, master gain 0.5, everything heard under water goes through a lowpass that closes with depth (1100 to 520 Hz).

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Water bed | Whenever the lens is under water | Looped 4 s brown noise through a lowpass (340 Hz, drifting with a 0.09 Hz LFO), louder with depth | good | not measured | Continuous, so not in the offline table. The loop is cross-faded so it does not click. |
| Rumble | Deeper than 4 m | Same noise through a 70 Hz bandpass, gain by depth | ok | not measured | Almost all of it sits under 100 Hz: it is felt on headphones and lost on laptop and phone speakers. |
| Exhale (bubbles) | Diver lets out a breath | Lowpass hiss plus 5 to 11 short rising sine blips, 260 to 680 Hz, random | ok | -31.1 to -21.8 dB; 546 to 753 Hz | Believable, a little cartoon-like. Quiet. |
| Plunge | Lens goes under | Hiss sweeping 2600 to 240 Hz plus nine rising blips | ok | -23.3 to -22.7 dB; 1047 to 921 Hz | Fine. The blips repeat the same shape every time. |
| Surface and gasp | Lens breaks the surface | Two bandpass hisses (water falling away, a breath in at Q 2.2) | ok | -29.8 to -28.9 dB; 2096 to 1506 Hz | The breath in is a narrow hiss; reads as air, not as a breath. |
| Heartbeat | Air is short | Two sine thumps, 62 to 40 Hz and 54 to 38 Hz | ok | -21.8 dB, 54 Hz | Pure low sine: effectively silent on small speakers. Needs an octave above (like the shark cues now have). |
| Distant call | Rare, deep water | Sine starting at 120 to 180 Hz, gliding up a third and back down, with vibrato, lowpass 420, feedback delay 0.43 s | good | -33.3 dB, 205 Hz | Atmospheric. Quiet (about -32 dBFS), which suits it. |
| UI click | Menu click | 30 ms sine blip 1500 to 900 Hz | ok | -32.6 to -21.0 dB; 1275 to 861 Hz | Very faint (-33 dBFS peak): the only UI sound in the game, and almost inaudible. |

## sharks.js

Cues for the shark state machine. They use the dive context when it exists, otherwise their own. Now routed through one bus per context (lowpass 2.2 kHz, gain 0.7, soft limiter), and one shared noise buffer instead of a new buffer per cue.

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Notice | A shark takes an interest | Two sines, 98 and 104 Hz, 0.9 s | ok | -21.1 to -17.3 dB; 99 to 174 Hz | Below 120 Hz, so inaudible on small speakers; an octave sine is now added. |
| Warning pulse | Threat above 0.5; quicker as it nears | Two sine thumps, 58 to 44 Hz | ok | -10.0 dB, 58 Hz | Same: an octave above is now added so it can be heard without headphones. |
| Rush / strike | Charge or strike starts | WAS a raw sawtooth 70 to 240 Hz plus an unfiltered white-noise burst; NOW the saw goes through a lowpass that follows its pitch, noise is darkened with a soft start | harsh to ok | -15.5 to -15.9 dB; 369 to 134 Hz | The old version buzzed. Not heard by me. |
| Bump | Shark bumps the diver or steals a fish | Sine 90 to 38 Hz plus a short 300 Hz noise | ok | -7.6 dB, 80 Hz | Good weight; the loudest-feeling short cue after the bite. |
| Bite | A bite lands | Sine thump 120 to 34 Hz plus two filtered noise bursts | harsh to ok | -4.8 to -4.0 dB; 348 to 139 Hz | Was white-noise bursts with a linear fade straight to the speakers, the loudest cue in the game (-4.6 dBFS). Now limited and softened, still the loudest, as it should be. |
| Flinch | The diver jabs a shark | Triangle 220 to 120 Hz plus a 1.8 kHz noise burst | harsh to ok | -17.5 to -14.4 dB; 789 to 385 Hz | The old noise burst was a dry "tsk". Now darker. |

## encounters.js

Whales, dolphins and sea lions. One context, master gain 0.55, shared noise buffer, rate-limited splashes.

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Whale call | A whale within earshot | Triangle 95 to 190 to 70 Hz glide, 5.5 Hz wobble, lowpass 520; now an octave sine above it | ok | -14.5 to -11.9 dB; 152 to 174 Hz | The lone triangle was thin; the octave gives it body. Needs ears: does it sound like a whale or like a foghorn? |
| Blow | Whale and dolphin surfacing | 1.3 s bandpass noise at 900 Hz | ok | -15.4 to -13.6 dB; 1721 to 1458 Hz | Unchanged. Simple and fine. |
| Splash (dolphin re-entry) | Leaps | Sine thump 140 to 55 Hz plus lowpass noise sweeping 2400 to 380 Hz, rate-limited | good | -21.1 to -17.7 dB; 1083 to 1165 Hz | Already softened in an earlier round. |
| Splash (whale breach) | Breaches | Same, longer (up to 1.6 s) | good | -16.3 to -14.6 dB; 1314 to 1189 Hz |  |
| Dolphin whistle | Dolphins at the boat | WAS a pure sine 3.4 to 4.6 kHz; NOW 2.6 to 3.5 kHz, slower start, lowpass 4.8 kHz | harsh to ok | -34.1 to -36.3 dB; 4476 to 3289 Hz | A pure 4 kHz sine is the most piercing thing you can make. Now lower and rounder, still a whistle. |
| Sea lion bark | Sea lions near an island | Raw sawtooth 320 to 180 Hz, bandpass 700 Hz Q 1.2; now a lowpass before the formant, slower start | harsh to ok | -26.5 to -22.1 dB; 619 to 563 Hz |  |

## island-life.js and birds.js (shared synth)

Bird, seal and insect calls on one context (master 0.35). Each call is positional: gain falls off as (1 - d/maxD)^2 with a stereo pan, rate-limited, at most 8 at once. birds.js adds 9 species through the same voice function. NOW every sawtooth or square voice gets a gentle lowpass (about three times its top pitch), a softer start, and the whole bus closes to 600 Hz under water (before: only a gain cut).

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Gull | Near its colony or habitat, within 90 m | saw 900 to 2100 Hz, bandpass 1.7 kHz, 2 to 4 cries | harsh to ok | -29.3 dB, 1733 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Tern | Near its colony or habitat, within 90 m | square 1.7 to 2.6 kHz, bandpass 2.4 kHz | harsh to ok | -30.1 to -30.6 dB; 2242 to 2175 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Gannet | Near its colony or habitat, within 90 m | saw 330 Hz with 38 Hz AM plus noise | ok | -25.5 to -27.0 dB; 982 to 878 Hz | Low and breathy; fine. |
| Seal | Near its colony or habitat, within 90 m | saw 250 to 170 Hz plus noise, 1 to 3 calls | ok | -20.8 dB, 521 Hz | Low and breathy; fine. |
| Goat | Near its colony or habitat, within 90 m | saw 430 Hz, bandpass 1.1 kHz Q 3, vibrato | harsh to ok | -32.4 to -32.5 dB; 1034 to 968 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Hawk | Near its colony or habitat, within 90 m | sine 2.9 to 3.1 kHz falling to 2.1 kHz, vibrato | ok | -28.4 to -27.9 dB; 2788 to 2867 Hz | A pure tone in the 3 to 5 kHz band, the ear's most sensitive: unchanged, quiet, short. Needs ears. |
| Skua | Near its colony or habitat, within 90 m | three square pulses around 1 kHz | harsh to ok | -29.5 dB, 1048 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Heron | Near its colony or habitat, within 90 m | saw 190 to 130 Hz with AM plus noise | ok | -23.0 dB, 726 Hz | Low and breathy; fine. |
| Peep | Near its colony or habitat, within 90 m | two sine peeps near 4 kHz | ok | -33.9 dB, 4080 Hz | A pure tone in the 3 to 5 kHz band, the ear's most sensitive: unchanged, quiet, short. Needs ears. |
| Cricket | Near its colony or habitat, within 90 m | sine 4.5 to 5.1 kHz with 28 to 36 Hz AM | ok | -38.5 to -36.3 dB; 5013 to 4565 Hz | A pure tone in the 3 to 5 kHz band, the ear's most sensitive: unchanged, quiet, short. Needs ears. |
| Frog | Near its colony or habitat, within 90 m | two square croaks 340 to 260 Hz, bandpass Q 4, AM | harsh to ok | -43.1 to -41.9 dB; 480 to 347 Hz | Almost inaudible (-43 dBFS at 10 m): a frog you cannot hear. |
| Parrot | Near its colony or habitat, within 90 m | saw 1.4 to 2.3 kHz with fast vibrato | harsh to ok | -30.5 to -30.1 dB; 2107 to 2032 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Macaw | Near its colony or habitat, within 90 m | saw 0.8 to 1.3 kHz with AM plus noise | ok | -25.1 dB, 1282 Hz | Low and breathy; fine. |
| Kittiwake | Near its colony or habitat, within 90 m | three saw cries around 2 kHz | harsh to ok | -33.9 dB, 2062 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Sooty | Near its colony or habitat, within 90 m | square chatter near 3 kHz | harsh to ok | -34.8 to -33.2 dB; 3097 to 3097 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Noddy | Near its colony or habitat, within 90 m | saw 700 to 500 Hz with AM | ok | -34.3 dB, 810 Hz | Low and breathy; fine. |
| Whitetern | Near its colony or habitat, within 90 m | three short square chirps near 1.7 kHz | harsh to ok | -35.2 dB, 1569 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |
| Tropic | Near its colony or habitat, within 90 m | four sine chirps near 3.3 kHz | ok | -35.3 to -35.1 dB; 3359 to 3242 Hz | A pure tone in the 3 to 5 kHz band, the ear's most sensitive: unchanged, quiet, short. Needs ears. |
| Piper | Near its colony or habitat, within 90 m | four sine peeps 2.6 to 3.3 kHz | ok | -32.1 to -31.7 dB; 3110 to 3038 Hz | A pure tone in the 3 to 5 kHz band, the ear's most sensitive: unchanged, quiet, short. Needs ears. |
| Kingfisher | Near its colony or habitat, within 90 m | square 2.5 to 2.1 kHz rattle (22 Hz AM) | harsh to ok | -31.7 to -31.0 dB; 2343 to 2246 Hz | Raw saw or square before; the spectrum barely moved because each call already had a bandpass, so the gain is mostly the softer start and top-end. Needs ears. |

## spear.js (sound only)

The spear gun. Own context, output gain follows the dive volume (x1.3), lowpass 9 kHz in air and 1.7 kHz under water.

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Band creak | Drawing the band | Triangle 140 to 400 Hz plus a Q 4 hiss | ok | -30.9 to -21.2 dB; 331 to 917 Hz | Quiet. |
| Release (pneumatic) | Firing the pneumatic | Hiss 700 Hz plus sine 220 to 60 Hz | good | -15.6 to -14.3 dB; 822 to 662 Hz |  |
| Release (band gun) | Firing the band gun | Triangle 420 to 110 Hz plus a 2.4 kHz hiss | ok | -15.9 dB, 393 Hz |  |
| Release (sling) | Firing the sling | Same as the band gun | ok | -16.4 dB, 347 Hz |  |
| Thunk | A hit lands (pitch falls with weight) | Sine 150 to 70 Hz plus a short hiss | good | -10.3 to -11.5 dB; 99 to 99 Hz | The loudest spear cue, the right one to be loudest. |
| Sand | A miss kicks up sand | Lowpass noise 520 Hz | ok | -30.0 to -32.0 dB; 396 to 296 Hz |  |
| Band loaded | A band clicks into the gun | Triangle 300 to 520 Hz plus a Q 3 hiss at 3 kHz; now Q 1.6 at 2.3 kHz | ok | -24.9 to -25.8 dB; 2654 to 2107 Hz | The old "tink" was bright. |
| Pump | Pumping the pneumatic | Hiss plus a rising sine | ok | -23.5 dB, 170 Hz |  |
| Rock scratch | G scratches the rock to draw fish | Four hiss ticks at Q 4 and 2.6 to 3.5 kHz; now Q 1.8 at 1.9 to 2.6 kHz | harsh to ok | -29.0 to -27.4 dB; 3370 to 2476 Hz | Was thin and shrill. |
| Line zip | A big fish runs with the line | Hiss at Q 9 (a whistle), 1.8 to 3.4 kHz; now Q 3.5, 1.5 to 2.8 kHz | harsh to ok | -35.8 to -28.4 dB; 2734 to 372 Hz | Was both whistly and very quiet (-34 dBFS); now 10 dB louder and rounder. |
| Tear free | A fish tears off or the line is lost | Hiss plus a raw sawtooth 260 to 90 Hz; now a triangle | harsh to ok | -18.7 to -18.5 dB; 1804 to 1251 Hz |  |
| Personal best | A new record fish | Triangle 660 Hz then 990 Hz | ok | -22.7 dB, 1014 Hz | A little jingle. Fine. |
| Click | Menu or gear click | Triangle 520 to 380 Hz, 50 ms | ok | -24.6 to -24.4 dB; 488 to 813 Hz |  |

## landmarks.js

The bell buoy (Mareth Bank). Own context; louder the nearer, quieter under water (lowpass 700 Hz).

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Bell buoy | Within 420 m of the buoy; rings with the swell | Five sine partials of 410 Hz (1, 1, 2.76, 5.4, 8.93), decays 3.2 to 0.45 s, lowpass 4.2 kHz; now a 12 ms strike (was 5 ms) and the fundamental doubled 1.7 Hz apart so it beats | ok to good | -19.3 dB, 605 Hz | Needs ears: the beating should read as a cast bell, not as a tremolo. |
| Bell buoy (diver) | Same, diving | Same, quieter and dull | ok | -30.8 dB, 431 Hz |  |

## fishing.js

The reel, and (new) splashes. Own context, started on the first trusted click or key. The reel was the only sound in fishing.js: there was no splash, no cast, no bite or landing sound at all.

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Splash (new) | Every visible fishing splash: lure lands, nibble, bite, fish jumps, landing, gaff | Dark noise through a lowpass sweeping down, plus a 150 to 60 Hz thump for the larger ones; level by drop count, falloff with distance from the camera, rate-limited to about 8 per second | new, ok | -32.5 dB, 323 Hz (new) | Hooked into the existing splash() particle function, so it needs no gameplay change. Needs ears. |
| Splash, big fish | A big fish jumping | Same, longer and louder | new, ok | -8.7 dB, 830 Hz (new) |  |
| Reel clicks | Line going out, slow | 18 ms click buffer: 330 Hz wooden knock under a 1.9 kHz ping, 1.5 ms start; was a 2.6 kHz plus 5.3 kHz ping | ok to good | -33.2 to -30.3 dB; 2842 to 659 Hz | Before: 89% of its energy at 2 to 5 kHz, a bright tick. Now mostly 150 to 600 Hz. |
| Reel, running | Line going out faster | Same, 24 clicks a second | ok | -33.0 to -30.3 dB; 2840 to 708 Hz |  |
| Reel scream (the drag) | A fish takes line fast (above 26 clicks a second, clicks blur into a buzz) | Looped smoothed noise through a bandpass (Q 3.5 before, 1.4 now) that rises with the speed | ok | -37.4 to -25.8 dB; 2173 to 1523 Hz | A weakness in the original: the scream was barely louder than the clicks it replaces (RMS only 2.6 dB above the running clicks, and its peak 4 dB below the slow clicks), when it is the moment a fish runs. Now it is about 12 dB louder in RMS than the running clicks. There is no separate drag sound: the scream is the drag. |

## weather.js

Rain, wind, sea and thunder. Own context, master 0.6, one shared 4 s brown noise loop; the rain and wind beds are cut to 25% when the camera is under water.

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Sea wash (new) | Always, above water | Brown noise through a lowpass (380 to 900 Hz with sea state and wind), slow swell in the level (about 9 s), off under water (dive.js has its own bed) | new, ok | silent to -24.2 dB; 0 to 170 Hz | The roadmap asked for a sea: there was none. It is quiet (-39 dBFS RMS). Needs ears: is it too constant? |
| Sea, rough | Big waves | Same, louder and brighter | new, ok | -32.4 to -19.5 dB; 316 to 196 Hz |  |
| Rain, light | Rain | WAS brown noise through a 1.4 kHz highpass (a thin even hiss, the same shape at light and heavy); NOW a 3 s buffer of soft hiss with about 190 drops a second pattering on it, band 0.7 to 7.5 kHz | ok to good | -28.0 to -21.1 dB; 2915 to 609 Hz | The measured row includes the sea wash underneath. Needs ears: the 3 s loop could be noticeable as a repeat. |
| Rain, heavy | Heavy rain | Same, louder | ok to good | -20.1 to -16.7 dB; 2915 to 1627 Hz |  |
| Wind | Wind above 9 m/s | Brown noise through a moving bandpass 220 to 480 Hz, gusting | good | -18.9 to -16.0 dB; 432 to 272 Hz | Unchanged; the extra 2 dB is the sea wash, which is now always under it. |
| Storm (all beds) | Storm | All three together | ok to good | -18.8 to -14.3 dB; 1018 to 884 Hz | Peak about -15 dBFS: no clipping with everything on. The beds now include the sea wash. |
| Thunder, overhead | Lightning (delay = distance / 230 m/s) | Noise at 0.55 to 0.8 speed, lowpass sweeping down to 70 Hz, rolling envelope | good | -10.5 to -9.4 dB; 209 to 157 Hz | Unchanged. |
| Thunder, distant | Far lightning | Same, darker and quieter | good | -16.2 dB, 156 Hz |  |

## ship.js chain sounds (not edited: another agent owns it)

The anchor chain and windlass. Own context, master 0.5.

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Chain rattle | Anchor goes down or comes up | A noise hit per link: bandpass at 1.7 to 4.3 kHz, Q 9, plus a 260 to 500 Hz thud every third link | harsh | -22.5 to -23.5 dB; 2837 to 2378 Hz | 77% of the energy between 2 and 5 kHz, and Q 9 makes each hit ring like a small bell. Wants Q around 3 and a lower centre. Left alone: not my file. |
| Chain, hauling | Hauling | Same, slow | harsh | -25.4 to -24.8 dB; 2670 to 2121 Hz | Same. |
| Anchor splash | Anchor hits the water | Two bandpass noise hits, 700 and 2400 Hz | ok | -18.3 to -14.9 dB; 2364 to 2100 Hz |  |
| Clunk | Anchor seats | Bandpass 180 Hz plus a Q 8 tick at 2.1 kHz | ok | -26.7 to -23.9 dB; 604 to 360 Hz |  |

## sfx.js (new in part 2)

Footsteps, swimming, splashes, oars, the cast and the bite: filtered noise and short sine thumps on the shared bus, each rate-limited, nothing before the first click or key, nothing while muted. Called from player.js (steps, strokes, splashes), rowing.js (oars) and fishing.js (cast, nibble, bite, hook).

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Step on wood | Walking on the boat deck or a dock (each footfall of the walk cycle) | A 125 Hz thump, a 780 Hz bandpass knock and a faint tick | new, ok | -24.6 dB, 1159 Hz (new) | Pitch varies a little per step. |
| Step on sand | Walking on a beach (ground lower than 1.6 m) | Lowpass noise sweeping 1200 to 450 Hz, a grain of 2.2 kHz noise after it | new, ok | -24.3 dB, 397 Hz (new) |  |
| Step on ground | Walking on grass or rock | Lowpass noise 850 to 350 Hz plus a 95 Hz thump | new, ok | -27.4 dB, 369 Hz (new) |  |
| Step in shallows | Wading (water above the ankles) | Bandpass noise 600 to 1500 Hz plus a lowpass splosh, louder the deeper | new, ok | -26.5 dB, 807 Hz (new) |  |
| Crawl stroke | Each hand entering when swimming at the surface | Bandpass noise 550 to 1700 Hz with a slow start, a small gloop under it | new, ok | -24.5 dB, 1225 Hz (new) |  |
| Breaststroke | Each sweep of the arms | Slower bandpass noise 450 to 1300 Hz | new, ok | -26.1 dB, 1062 Hz (new) |  |
| Treading water | Idle in the water | A soft gloop and a dark swish | new, ok | -28.5 dB, 434 Hz (new) |  |
| Splash, small | Small splashes (the player's splash function) | A 150 to 55 Hz thump plus lowpass noise sweeping down, length by size | new, ok | -36.9 dB, 317 Hz (new) |  |
| Splash, big | Falling or jumping in; breaching up (small) | Same, longer, with three bubble blips after it | new, ok | -12.4 dB, 1290 Hz (new) | Previously silent: the player made no sound entering the water. |
| Splash, from under water | Not wired yet (the lens-crossing sounds are in dive.js) | Same, filter capped at 650 Hz | new, ok | -23.3 dB, 421 Hz (new) | Offered by the module; no caller uses it yet. |
| Oar in | Rowing: each blade entering (at the helm) | Bandpass splash, lowpass tail, and the knock of the oarlock (330 Hz triangle plus a tick) | new, ok | -21.9 dB, 1007 Hz (new) | Replaces the anchor-chain splash (ship.js, its own context) that rowing.js used to borrow at gain 0.07. |
| Oar out | Each blade leaving the water | A short bandpass hiss and two drips | new, ok | -33.1 dB, 391 Hz (new) |  |
| Cast | The rod cast leaves the hand (fishing state "flight") | Bandpass whoosh sweeping 350 to 2400 Hz, longer and louder with power, plus a thin 3 kHz sing of the line | new, ok | -24.6 dB, 1020 Hz (new) | The landing splash is the fishing splash from part 1. |
| Cast, full power | Same | Same, longer and louder | new, ok | -21.1 dB, 908 Hz (new) |  |
| Nibble | Each nibble before the bite | A 210 Hz tick and a 1.1 kHz tap | new, ok | -24.5 dB, 293 Hz (new) | Quiet on purpose. |
| Bite | The strike (state "bite") | A 190 Hz thump, a 1.2 kHz knock, then a soft 660 Hz triangle note | new, ok | -16.2 dB, 661 Hz (new) | The note is there so the bite cannot be missed; it is a cue, not a change to the game. |
| Hook set | The fight begins | A 200 Hz thump and a 2 to 2.6 kHz tick | new, ok | -19.0 dB, 349 Hz (new) |  |

## kelpforest.js (not measured)

Kelp rustle, read from the code only (it needs a kelp forest around the diver).

| Sound | Where it plays | How it is made | Rating | Measured (peak, centroid) | Notes |
|---|---|---|---|---|---|
| Kelp rustle | Inside the kelp forest | Looped white noise with a 37 Hz wobble through bandpass 1.3 kHz and lowpass 1.8 kHz, gain by kelp density | ok | not measured | Part 2: now on the shared context and master bus, so volume and mute reach it (it used to connect straight to the destination). |

## Level map

Every measured cue, grouped by job, with a suggested target level for the group. Levels are dBFS at the speakers' input with the master volume at 100%: **peak** is the loudest sample, **RMS** the average over the loud part. Cues were played at a typical distance: birds 10 m from the camera (full range 90 m), fishing and sfx splashes 3 m, everything else at its own default gain. The shared master is volume squared, so the player's slider moves every row below by the same amount, and under water the master adds a lowpass (1.8 kHz) and -2 dB.

How to use it: the "to target" column says how many dB each cue would move to land inside its group's range (blank when it is already inside). The groups' ranges are suggestions, set so that beds sit about 20 dB under events and calls sit between: change a range here and in the code together. Cue gains are in the module that plays the cue (the "Where it plays" tables above name them).

### Beds (continuous): target RMS -36 to -28 dBFS

Always on or on for a long time, so it sits well under everything else. Judged by RMS.

| Cue | Peak dBFS | RMS dBFS | To target |
|---|---|---|---|
| weather: storm (rain, gale, big sea) | -14.3 | -28.6 |  |
| weather: wind, gale | -16.0 | -28.9 |  |
| weather: rain, heavy | -16.7 | -32.3 |  |
| weather: sea, rough | -19.5 | -33.1 |  |
| weather: rain, light | -21.1 | -35.1 |  |
| weather: sea, calm | -24.2 | -38.7 | +3 dB |

### Big events: target peak -12 to -6 dBFS

Rare, physical, should be felt: thunder, a shark bite, a spear hit, a big splash.

| Cue | Peak dBFS | RMS dBFS | To target |
|---|---|---|---|
| sharks: bite | -4.0 | -30.0 | -2 dB |
| sharks: thud | -7.6 | -32.7 |  |
| fishing: splash, big fish jumps (60) | -8.7 | -34.9 |  |
| weather: thunder, overhead | -9.4 | -29.6 |  |
| spear: thunk (8 kg) | -11.5 | -35.7 |  |
| sfx: splash, jump from the dock | -12.4 | -37.1 | +0 dB |
| spear: release (pneumatic) | -14.3 | -43.0 | +2 dB |
| encounters: splash (breach) | -14.6 | -42.0 | +3 dB |
| sharks: rush | -15.9 | -39.3 | +4 dB |
| weather: thunder, distant | -16.2 | -35.4 | +4 dB |

### Warnings and alerts: target peak -22 to -12 dBFS

Must be heard over the beds but not startle: shark warnings, the bite and nibble, a record fish.

| Cue | Peak dBFS | RMS dBFS | To target |
|---|---|---|---|
| sharks: pulse | -10.0 | -34.0 | -2 dB |
| sharks: flinch | -14.4 | -44.6 |  |
| sfx: bite | -16.2 | -44.1 |  |
| sharks: notice | -17.3 | -35.0 |  |
| sfx: fish takes the hook | -19.0 | -45.0 |  |
| dive: click | -21.0 | -43.8 |  |
| dive: heart | -21.8 | -44.3 |  |
| spear: best | -22.7 | -44.9 | +1 dB |
| sfx: line nibble | -24.5 | -53.5 | +2 dB |

### Animal calls (at 10 m): target peak -32 to -22 dBFS

Positional, fade with distance (island-life: (1 - d/90)^2).

| Cue | Peak dBFS | RMS dBFS | To target |
|---|---|---|---|
| encounters: whaleCall | -11.9 | -29.0 | -10 dB |
| encounters: blow | -13.6 | -36.9 | -8 dB |
| island-life: seal | -20.8 | -43.3 | -1 dB |
| encounters: bark | -22.1 | -48.0 |  |
| island-life: heron | -23.0 | -48.7 |  |
| island-life: macaw | -25.1 | -47.3 |  |
| island-life: gannet | -27.0 | -51.9 |  |
| island-life: hawk | -27.9 | -39.2 |  |
| island-life: gull | -29.3 | -44.0 |  |
| island-life: skua | -29.5 | -47.8 |  |
| island-life: parrot | -30.1 | -50.9 |  |
| island-life: tern | -30.6 | -48.9 |  |
| island-life: kingfisher | -31.0 | -47.8 |  |
| island-life: piper | -31.7 | -47.0 |  |
| island-life: goat | -32.5 | -49.6 | +0 dB |
| island-life: sooty | -33.2 | -52.0 | +1 dB |
| island-life: peep | -33.9 | -54.2 | +2 dB |
| island-life: kittiwake | -33.9 | -49.8 | +2 dB |
| island-life: noddy | -34.3 | -57.1 | +2 dB |
| island-life: tropic | -35.1 | -52.3 | +3 dB |
| island-life: whitetern | -35.2 | -54.7 | +3 dB |
| island-life: cricket | -36.3 | -54.3 | +4 dB |
| encounters: whistle | -36.3 | -53.1 | +4 dB |
| island-life: frog | -41.9 | -59.7 | +10 dB |

### Foley (the player and the gear): target peak -30 to -18 dBFS

Frequent, so quiet: footsteps, strokes, oars, the cast, the reel, the spear gun.

| Cue | Peak dBFS | RMS dBFS | To target |
|---|---|---|---|
| ship: splash | -14.9 | -39.6 | -3 dB |
| spear: release (band gun) | -15.9 | -43.5 | -2 dB |
| spear: release (sling) | -16.4 | -44.1 | -2 dB |
| encounters: splash (dolphin) | -17.7 | -45.8 | -0 dB |
| spear: tear | -18.5 | -44.9 |  |
| fishing: splash, cast lands (16) | -20.2 | -45.6 |  |
| sfx: cast, full power | -21.1 | -47.0 |  |
| spear: creak | -21.2 | -43.8 |  |
| sfx: oar, blade goes in | -21.9 | -49.0 |  |
| sfx: splash, heard under water | -23.3 | -47.7 |  |
| spear: pump | -23.5 | -45.5 |  |
| ship: chain rattle (dropping, 12 links/s) | -23.5 | -46.2 |  |
| ship: clunk | -23.9 | -53.9 |  |
| sfx: step, sand | -24.3 | -50.0 |  |
| spear: click | -24.4 | -46.8 |  |
| sfx: stroke, crawl | -24.5 | -50.5 |  |
| sfx: step, wood (deck, dock) | -24.6 | -44.7 |  |
| sfx: cast, light | -24.6 | -51.3 |  |
| ship: chain rattle (hauling, 3 links/s) | -24.8 | -51.7 |  |
| fishing: reel, scream (80/s) | -25.8 | -37.5 |  |
| spear: band | -25.8 | -53.3 |  |
| sfx: stroke, breast | -26.1 | -49.5 |  |
| sfx: step, wading | -26.5 | -50.8 |  |
| sfx: step, ground | -27.4 | -50.4 |  |
| spear: scratch | -27.4 | -54.0 |  |
| spear: zip | -28.4 | -55.8 |  |
| sfx: stroke, treading water | -28.5 | -51.9 |  |
| fishing: reel, slow clicks (8/s) | -30.3 | -52.2 | +0 dB |
| fishing: reel, running (24/s) | -30.3 | -48.1 | +0 dB |
| spear: sand | -32.0 | -56.4 | +2 dB |
| fishing: splash, nibble (6 drops) | -32.5 | -57.6 | +3 dB |
| sfx: oar, blade comes out | -33.1 | -56.2 | +3 dB |
| sfx: splash, hand slap | -36.9 | -58.6 | +7 dB |

### Ambience one-shots: target peak -28 to -16 dBFS

Single moments of atmosphere: the bell buoy, bubbles, a breath, a far call.

| Cue | Peak dBFS | RMS dBFS | To target |
|---|---|---|---|
| landmarks: bell (air) | -19.3 | -41.8 |  |
| dive: exhale | -21.8 | -44.8 |  |
| dive: plunge | -22.7 | -45.9 |  |
| dive: surface | -28.9 | -53.6 | +1 dB |
| landmarks: bell (under water) | -30.8 | -49.7 | +3 dB |
| dive: call (far thing) | -33.3 | -49.7 | +5 dB |

Reading the map: the spread inside a group is the thing to fix first (for example the animal calls run from -12 to -42 dBFS (peak) at the same 10 m, so the frog and the cricket are lost under the wind and sea beds), then the distance between groups. The first-order fix is a per-cue gain trim in each module; a per-group trim on the master bus (one gain node per group) is the way to let the player's sound settings offer "effects" and "ambience" sliders later.

## What was changed (part 1, then part 2 below)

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

## What was changed (part 2)

| File | Change |
|---|---|
| audio.js (new) | The shared context, the master bus, volume (saved), mute (saved, and `?mute=1`), `onReady`, and `attachDive`. One listener on the first click or key makes the context and resumes it. |
| settings.js | A Sound section in the settings panel: volume slider, mute switch, a note that says why when `?mute=1` is in force. |
| sharks.js, island-life.js (birds.js through it), encounters.js, spear.js, landmarks.js, fishing.js, weather.js, kelpforest.js | Use the shared context and connect to the master bus instead of making their own context and listeners. Levels are unchanged (the old dive-volume factors became constants: spear 0.65, landmarks 0.11, sharks 1). |
| sfx.js (new) | Footsteps, strokes, splashes, oars, cast, nibble, bite and hook cues. |
| player.js | Hooks only: a step on each walk-cycle footfall (wood, sand, ground or wading), a stroke at each swim stroke, a splash in `splash()` and on breaching. |
| rowing.js | The oar blade goes in (with the oarlock knock) and comes out; the old borrowed anchor-chain splash is gone. |
| fishing.js | Also: cast (when the cast leaves the hand), nibble, bite and hook, from `setState` and the nibble tick. |
| tests/audio/settings.mjs (new) | Drives the Sound section in the real page: the slider sets and saves the volume, mute mutes the master and dive.js, `?mute=1` disables the controls. |
| tests/audio/render.mjs | One shared context now; a master-bus check (half volume must be 12 dB down, muted must be silent); the sfx cues; two runs (`--part=sfx`). |

Test hooks: four one-line registrations `(globalThis.__twAudio ??= {}).x = ...` (fishing, encounters, landmarks, spear) and one in sfx.js, which
let the offline test reach each module's sound object. They do nothing else.

## How it was measured

`node --import ./tests/zone/on-index.mjs tests/audio/render.mjs [--part=sfx] [--json]` (run it twice: the default part renders everything but sfx.js and `--part=sfx` renders sfx.js, so that each page render stays small; `--old` renders the part 1 committed sources and is only valid for them)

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

## Next (suggested, not done)

1. Set each cue to its group's target in the level map above (the "to target" column shows how far each is).
2. Fix the chain rattle (ship.js, still harsh and on its own context), the heartbeat and rumble (dive.js), and move dive.js onto audio.js.
3. Remove the per-module under-water filters now that the master has one (island-life, spear, landmarks), after listening.
4. Fill the remaining gaps: hull and rigging creaks, wave slaps, market and UI sounds, other players' steps.
5. (done) Bird calls now vary in pitch (about 3.5 percent) and timing (up to 30 ms).

## Phase 9: music cues, the mix, ambient beds and recorded calls (wip/p9-sound, 14 December 2026)

From docs/drafts/phase9-music-sound.md. Nothing here was heard either: the checks are offline (a fake AudioContext in
tests/audio/fakectx.mjs), and the listen-through is owed on Colin's PC (docs/BACKLOG.md).

- **cues.js** (pure): the ten cues of the draft (name, tempo, metre, instruments, what each draws on) and the rules that pick
  one from what the game knows, with hysteresis on every edge and a short dwell so nothing flickers. Every number sits in
  CUE_RULES at the top. Priority: under water (ruins, big fish, reef, plain under), the storm (from the storm warning), a big
  fish (when the drag first gives line on a run), the ruins (silent while an inscription is read), the festival, the tavern
  (from dusk), the quay (by day), home (when the bow line is made fast at the Key or on the garden path; it ends on its own
  and comes again after you have been away), fair wind or night at sea once the sail has drawn steadily (thinned when she
  loses way, gone after 30 s becalmed), then the old night, town and day moods.
- **mix.js** (pure): the six mix rules as one level for the score (storm warning, speech, glasses up, a running reel or
  strained line, air running low under water, someone else's tune). The lowest wins; the score ducks fast and comes back
  slowly.
- **music.js**: plays the ten cues as new moods on the same engine. New: a banjo string, wind and reed voices (fiddle, flute,
  clarinet, trombone, a sung voice and an answering chorus) and percussion (low and high hand drums, the boula and makè ka
  drums, sticks, triangle, rasp or scraper, clappers, a rumba box bass). The five old moods compose note for note as before
  (checked by fingerprint against main for three seeds). music.cue(cue, thin, silent) and music.setDuck(level) are the two
  hooks; music.update keeps its old arguments and its old rules when no cue is given.
- **ambience.js**: the five ambient sounds the game did not have: rain on the sail overhead (and a flap when she loses way),
  the Gullhaven quay (murmur, knocks, rope), surf on the reef (hiss and single crashes, louder with the swell), snapping shrimp
  and fish grunts near living reef (fewer over sand), and palms rustling and fronds tapping ashore in a breeze. Code-made
  (looped filtered noise and short hits, at most 14 hits a second over all beds). A bed can take a looped recording later
  (ambience.useRecording). Palms are a proxy: ashore on ground above 0.4 m, not the nearest tree (tree positions are not
  exported).
- **soundwire.js**: reads window.__tw five times a second (clock, dive, breath, zone weights, weather, the season's storm
  warning and festival, the boat, the town layout, ruins, the fishing fight, home, barks, birding) and feeds cues, mix and
  ambience. It only reads, and a missing module leaves the last scene in place. index.html makes it and calls
  soundWire.update(dt) right after music.update.
- **recordings.js** and **docs/SOUND-CREDITS.md**: the list of shipped recordings with source, author and licence (CC0, public
  domain, CC BY 3.0 or 4.0 only), a loader that fetches them one by one after sound starts and hands each to the module that makes that sound
  in code (ambience.js, weather.js, boatsound.js, sfx.js, or island-life's call table), and a "Sound credits" fold under Settings >
  Sound. A recording goes through the same level, filter and distance as the noise it fades in over, so it follows wind, sea, rain
  and being under water as before; if its file fails, the code-made sound plays on. The crickets are a bed that lasts as long as
  island-life's night chorus keeps calling them, and the camp fire's bed is silent without its file. MP3, as every browser decodes
  it. tests/audio/recordings-node.mjs checks the credits, tests/audio/recordings.mjs (browser) decodes, loops and measures each file
  (--samples=<dir> writes five places before and after).

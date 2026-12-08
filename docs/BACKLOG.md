# Tidewright backlog for the next phase

## From the player (after Demo 3)
- **Swimming needs work.** Surface swimming and diving should feel as good as sailing: stroke rhythm, speed and turning,
  getting in and out of the water, and the swim camera.
- **The shore has an edge you often cannot walk up.** Walking out of the water onto a beach or bank, the player gets
  stuck on a lip at the waterline. Coming ashore should be smooth everywhere a beach looks walkable (step-up height and
  slope limits in player.js, the shore profiles in islands/*.js and shore.js, and the home terrain in world.js).

## Known issues carried over from Demo 3
- Mainsail cloth can poke through the shrouds on a dead run and when flogging (ocean.js sail shape).
- Anchor and reef settings are not saved.
- Encounters and lightning are local to each player in co-op.
- Bushes on the home island now block walking (they got colliders so the market stall avoids them).
- Not yet checked: real 4K frame rate on a GPU, co-op between real players on the published link, pointer lock in the
  published page, and how the new sounds actually sound.

## Phase 6 notes (from the Demo 6.1 playtest)
Seen in the player's screenshots:
- **Night foam reads as stripes.** In stronger wind the foam-by-wind patches form regular teal bands across the whole
  sea at night. They should be faint and broken up (ocean.js foam, tests/water/foamwind.mjs).
- **Shallows glow too teal at night.** Wading water near a beach is bright teal in the foreground. Related to the
  "teal edge" work on `wip/water3` (unchecked).
- **Bow spray glow.** Toned down in 84c2dc4 (sky.js spray tint). The player liked the result; keep an eye on it in rain
  and storms.
- **Swimmer's free arm.** With the speargun raised the other arm trails stiffly behind and the hand looks detached; it
  should scull. Sent to the movement agent (`wip/swim3`).
- **Fish against the hull.** A fish sat right against the hull by a fender; check that animals avoid hulls.
- **Spotted shark near the surface.** Check swim curve and depth for wobbegong / zebra shark types.

Known from the checks:
- Fixed in f4a74ba: row/clear passes on every tier; the smack grounds at her forefoot, with a bowsprit probe for roots.
  Still failing as before: clip-node (tier 3 stowed sails, 1 triangle) and small-clip-node (tier 4 boom against pennant).
- Real-GPU load time with the new prewarm is not measured (`?prewarm=0` turns it off).
- Flaky tests: fixed in the tests (whale encounters seeded; hullmask waits for islands to finish loading; saveload now
  checks the bird journal reset with a planted record instead of comparing the whole bird list). Root cause still open:
  island and town building is sliced by wall-clock time (world.js, island-life.js), so anything that depends on what is
  in view can vary with machine speed. The whale calf turn cap in the motion check is with the swim agent.
- Three commits on main before 75e28af carry the wrong co-author trailer (left as they are).

Unfinished work saved on GitHub, to review and merge:
- `wip/avoid4` animal clipping (8 commits, not fully tested); `wip/swim3` the movement agent's ongoing work.
- `wip/isles` islands (has fixup and WIP commits); `wip/pet` the ship's pet (in testing).
- `wip/far` far islands and clouds, `wip/water3` water fixes, `wip/smack2` smack slot-check test fix: each ends in an
  unchecked snapshot of uncommitted files.
- `wip/drafts` the ChatGPT field guide for all 260 species: batches 1 to 9 drafted, not all checked against the game.

- Daytime rough sea (screenshot at 19 kn wind, broad reach, light rain): the reflection of the hull and sails is
  almost a mirror in a whitecapped chop. It should break up and fade within a hull length as wind rises. Whitecaps
  look like large flat smeared sheets with a repeating streak pattern spread evenly. They should be smaller, sit on the
  crests, with thin wind streaks between them, and less visible tiling. Sent to the water agent (wip/water4).
- Rough sea from astern (21 kn, broad reach): the wake is a hard-edged flat white V that looks painted on and is too
  wide; the bottom quarter of the screen near the camera goes almost solid white; whitecaps form regular horizontal rows
  across the screen to the horizon; a dark grey smoke-like smudge off the starboard quarter at the stern; a small cyan patch
  in 46 m of water; the distant Lantern Cays float on a pale band above the horizon with a vertical reflection. Sent to the water agent.
- New gear the fishing drafts need (not in the catch data yet): a night dip net with a lamp (flying fish), a cast net
  (striped mullet), an aquarium hand net (Banggai cardinalfish, garibaldi, release only). Cuttlefish now has rod in the
  data, but the rod bite tables only draw swimming sea life, so rod cuttlefish needs a code change too. Tiger shark as
  targeted catch-and-release and the endangered-fish release rules are still to build. Sulphur molly and Arrow cichlid
  should move from the market to the catch register (crater-species.md).
- Old branches triaged (wip/merge). Left out on purpose: isles M2 (softer far mangrove crowns, put mangrove-300m
  over 1.5 M triangles), the far cloud edge feathering and lit rim (untested), water3's shelf-edge thickness blend
  (the snapshot left a debug colour in the water shader), drafts batch 8 (the remark rewrite corrupted 51 remarks;
  redo it from fieldguide.md batches 1-7), water2's foam.mjs (water4's foamwind covers it).
- Horizon: the far-land haze fix leaves the noon step at 5.42 against a 5.5 limit. Little margin left for sky work.
- Clipping (clip-node and small-clip-node now pass on every tier). Still open: full clip run, three-master ensign
  streams forward along the gaff on a dead run with the sheet hard in (needs a wind-aware hoist); clip --lv=2 tier 0
  captain x livewell; on the dinghy the helmsman's outboard foot goes through the hull past a 0.2 rad lean, because
  his lean pivots at the group origin (ocean.js).
- Performance: home-helm with the fully upgraded boat is 1,477k triangles, only 23k under budget (seagrass seen
  through the water 237k, reef fish swarm 109k). Next savings: a far version of the limestone rocks (about 25k at
  Gullhaven) and the home seagrass. Far island bushes and grass switch detail at 170 m (lod.js lodSplit).
- Swimming (swim3 done): small reef fish still dart sideways in shallow water at the beach scene. Drawn sideways
  share against the script: sergeant major 18%, green chromis 14%, blue tang 12%, reef squid 32-39%. One fish's
  avoid offset jumps about 0.9 m/s in a frame; the source was not found (logging in run() and safe() never fired).
  Dolphins: single 1000-1250 m/s^2 pops remain when safe() scales one back off a podmate. safe.mjs "pod riding in
  her bow" is near its margin.
- shore.js and cliff-kit.js import each other (used only at call time). Untangle if load order ever bites.
- Economy: the world pots are set to potPerDay 0.8, potDaysCap 2, potPrice 60 (hour 1 499/h, was 530). Hour 50 is
  4,812/h in tests/econ/sim.mjs; hour 20 (3,893/h) is above its 2,000 to 3,000 target. Measure in real play. Home buildings total about 128,000 coins, a second big sink beside the boats.
- Tests failing on main before co-op home: tests/pet/pet.mjs (5 checks: the cat's out-of-water samples, and the
  feed prompt is taken by "E set a pot over the side"); tests/crew/stations.mjs "per-sail sync" (16-18 mrad against
  15) and "Q on the lookout" (a frenzy message can overwrite the call).
- Co-op home leftovers: the cabins' own bunk UI has no co-op card (sleep still goes through the gated
  travel.sleep); a garden pick in progress is lost if the host leaves; guests see other players' pots but cannot haul them.
- Night deck lanterns now pool at LAMP_POOL 0.85 on lamp slot 5; check in play that nights are not too dark aboard.
- The catamaran's deckhouse is 1.2 m tall for a sitting saloon and looks boxier; the lugger's stove pipe runs
  diagonally aft through her cabin. Revisit if they read badly in play.
- Catch data (checked): rod cuttlefish, the molly and cichlid on the register, and the three nets already work. Still to
  build (Phase 7): tiger shark catch-and-release (a rod fight row, a leader-release landing with measure and photo, a
  register entry) and the endangered-fish release rules (release rows, the journal's catchable flag, the register
  payout); the journal shows garibaldi as not catchable although the hand net takes it.

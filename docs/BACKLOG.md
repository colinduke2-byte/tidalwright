# Tidewright backlog for the next phase

## Phase 11: state at close (15 December 2026)

Every task of docs/PHASE11.md has merged (the commits are in its table). The sailing trace prints IDENTICAL and the home sea
behaves as before, apart from the few home changes listed at the end of this section. The per-agent sections below stay as the detail.

### What shipped
- **A bigger world.** Region packages (`region.js`, `regions/home/` as region 0, `regions/test/` as the proving ground with Tern
  Cay and Grey Skerry, `regions/open/` for the sea between) with a module table and lints; a region loader with a dispose queue and
  a warm-up list; the region gate for everything home-bound; the 24 generic modules reading region.js.
- **A moving origin.** `origin.js` in 4096 m steps, the waves' phase and every look-only pattern made exact at home, and a shift
  subscriber for every system that keeps a world position.
- **One frame-build ledger** (`lod.js frameBudget`) for every time-sliced builder, and Gullhaven's near build split into shorter steps.
- **The open-sea voyage.** Stand a watch (`voyage.js`, polars in `voyage-polars.json`, the game clock at normal speed), route
  fronts and the ocean swell, the barometer's front warning, stores, the sea anchor, log line, chronometer and long-voyage hold
  (drawn on the boats), seven open-sea encounters and the voyage trader, the World chart with the route log, the planner and its
  forecast row, landfall that closes a voyage.
- **Co-op across regions.** One presence origin converted in net.js for every world-metre key, the fleet rule, a watch that friends
  agree to, Join the fleet.
- **Save version 3.** Region and origin in a save, a save at sea that loads where it was made, the load order fix, the ship's boat
  saved with its region and origin.
- **Measured.** Per-region frame budgets and a memory run of five crossings; a headless voyage end to end; the WebGPU spike page.
- **Also.** `tests/lint/modules-lint.mjs` (duplicate bindings), market tabs that unlock as earned, a quiet guided first hour,
  moored-helm E (tap stands up, hold casts off), moored hulls held off the dock, the clip sweep at twa 38 and 45, the crow's
  nest on a raked mast and the tack phase of the clip test, panel fit fixes, the player guide page and the test map.

### Known open issues
- **Fixed after the test map was written** (a3a37a9, e7ac205): the co-op fleet's `update` lost to a duplicate key in
  voyage.js `createVoyage` (fleet-node failed 13 checks), `shipsboat-rules.js` missing from `regions/modules.js`, and the
  desktop build not shipping `regions/loader.js`, `dispose.js`, `home-hide.js` and `regions/open/`. modules-lint now fails on
  duplicate object keys, which would have caught the first.
- **Four tack and gybe clashes remain (five rows), found with `tests/ship/big-clip-node.mjs --turns --fine`** (all 14 tiers, 15 minutes):
  the classic's and the smack's ensign against the topsail at 43 % of a gybe; the dinghy's boom against the masthead light ("glass")
  at 75 % of a tack; the ketch's main sail and boom against the stay between her masts at 55 to 57 % of a tack (two rows, one
  clash). Each is one or two moments of one to three cases. The plain, `--quick` and `--turns` runs do not reach them.
- **Texture creep to check over 20 trips.** `tests/perf/region-memory.mjs` showed textures rising by about one a trip over the
  first four trips (29 at home, 33 to 34 after five) and then holding; geometries and programs come back and the heap flattens near
  86 MB. Five trips are too few to rule out a slow leak: run it with 20 (`region-memory.mjs 20`).
- **The waypoint has no origin mark.** `waypoint` carries a region (so one set away from home reads as that region) but no origin,
  so a waypoint set at sea is not carried across an origin shift. map.js `setWaypoint` still writes local `{ x, z }`.
- **The open sea is not far cheaper than home.** About 0.65 M triangles at the helm against home's 1.33 M, but no cheaper than
  home's mid-sea (0.64 M): the water (134 k) and the open-water shoals and bait (about 300 k) are the same there.
- **Regions.** A content region assumes ORIGIN equals its `at` (zones.js drops its wrecks and reefs on a shift); the map's fog
  grid is a fixed 16 km; the zones' weed instances are placed again one frame after a shift; the home field to open floor step at the
  ring (about -60 m to -1500 m) would jump a sounding; a `?region=` dev start is not wired; photocam.js stays home-bound.
- **Voyage.** `travel.js` `pace` counts a route stood on watch in boat seconds (30 a real second), so a skipper prices it like a
  route sailed by hand (to confirm). A guest has no voyage record, so Join the fleet charges nothing when no stores are under way.
  Not drawn: the sloop's log line and the yacht's chronometer (the parts still work). Not done: the world chart showing the
  reckoned position, a sea anchor drift while asleep, skippers buying stores. The keel's pointing below 50 degrees and the
  wind's slow swings are not in the polars. Above 13 m/s a watch does not run.
- **Encounters.** Co-op guests replay the host's sea encounters but buy and take aboard for themselves.
- **Small.** Two `<small>` lines of a rare part in the shipyard run together without a space ("Whalebone.Sheets laid...");
  the dock.mjs clearance checks still depend on the swell's phase in principle (the moored-hull fix removed the known failures);
  the lava delta now runs to within 5 to 10 m of the Ember Drop's lip.

### Left for Colin's PC (all Phase 11 sections, once each)
**Hardware and feel**
- The WebGPU spike (`tools/webgpu-spike/`) on the desktop and the MacBook; save the JSON to `tests/perf/out/webgpu-*.json` and write the verdict into TECH.md section 5.
- A real sail out of home with AUTO_SHIFT on to the proving ground and back, watching for hitches at the rings and for anything of the home sea drawn away; on the MacBook, a crossing with no hitch at arrival (1% low above 45).
- Trolling, a fly cast and dolphins riding the bow across an origin shift.
- Frame hitches at arrival (the ledger's hitch path).
- The feel of a watch, its banner and the pause-menu entry; the HUD chip's look and a voyage played through.
- How the four voyage parts look in play, and whether the chronometer should move into the cabins' interiors.
- Two-PC co-op through a voyage: out of home with a friend aboard, a watch they agree to, Join the fleet.

**Looks**
- At the proving ground: its reef, kelp and wreck, the map there and back home, and the island air over Tern Cay.
- Save at Tern Cay, quit, Continue (the cover shows briefly and the cay is there); lower the ship's boat at sea in the test region, save, quit, Continue; and Continue from a save made at home with the boat left at sea.
- The nest ladder (sloop) and the barque's deck tanks after the clip fixes; the Organ Pipes at their new place and the Ember Drop's short drop from dry land.
- Moored-helm E: the look of the fill on a real screen and the feel of the 0.6 s hold on a controller.

**Choices (docs/PHASE11.md, Needs Colin)**
- The fleet rule as built (the host leads; a guest crosses only toward the host); fast travel between regions after a first crossing (proposed: no); the passage speed (30 times); where Phase 12's coral chain sits on the world chart.

### Home changes beyond the plan
The plan says the home sea behaves exactly as today. These changed on purpose, each with its own section below: the Organ Pipes moved
(dd2c40d) and the Ember Drop's push-out repeats until clear; one more rock pool on the home island (9dccc9d, the rock kit had thinned
them); the humpback depth check now starts from `-Infinity`, so a seeded 5 x 30,000 s run at home has 70 whale starts where it had none
(9d97205); moored hulls are held off the dock by their drawn shape (074dc59); market tabs unlock as earned (1647e2a); the guided
first hour holds random events (e23dd9e).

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
  (Done 14 December 2026: batches 1 to 8 are on main; batch 9's draft was never committed. See "Field guide batches 8 and 9" below. The branch can be deleted.)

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
  redone 14 December 2026, see below), water2's foam.mjs (water4's foamwind covers it).
- Horizon: the far-land haze fix leaves the noon step at 5.42 against a 5.5 limit. Little margin left for sky work.
- Clipping (clip-node and small-clip-node now pass on every tier). Still open: full clip run; clip --lv=2 tier 0
  captain x livewell. Fixed on wip/clip2: the three-master's ensign rides above the gaff peak when the wind would stream
  it back at the gaff (ship.js drawGaffBooms), and the small boats' helmsman leans about his outboard foot (ocean.js, model.capFoot).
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

### Phase 6 notes: fleet wave 2 and the sea (8 December 2026)
- Sea: the pale band under the Lantern Cays is the sea's own horizon haze (it stays with the land hidden). Fixing it
  means changing `twHorizonBand` in horizon.js or the land haze; the noon step is 5.27 against a 5.5 limit.
- Sea: the grey smoke-like smudge off the starboard quarter and the cyan patch in 46 m of water did not show in the sea
  agent's scenes. The deep-water crest light is now blue-green (the likely cause of the cyan patch), unconfirmed.
- Sea: at 18–25 kn the thin wind-streak lines read as fine scratches; may need taste tuning. The shader does about six
  more noise lookups per pixel; frame time on a real GPU is unmeasured.
- Birding: counting birds for a survey does not check line of sight (naming one does) (fixed in Phase 7: a count now
  looks at one bird in the ring every 0.12 s, birding.js countLook; tests/birding/play.mjs "counting"). Glass and thick
  leaves count as cover in the sight check (a design call: left as it is).
- Racing yacht: under full sail on a beam reach in 21 kn she broaches in a strong gust (a third reef stops it). No
  spinnaker (built since for the racing yacht: spinnaker.js); a big jib rather than a genoa (a genoa fouls the shrouds).
- Expedition ketch: the general skipper text still says 20 coins per km; her 25% discount shows only in the quote (fixed in
  Phase 7: travel.js skipperRateText names her 15 coins a kilometre). Her tender rows now (wip/p9-tender,
  14 December 2026: see "The ketch's tender" below).
- Co-op: encodeYard wrote the tier as a decimal, so tier 10 and up reached the guest as tier 1. Fixed (one character,
  tests/yard/code-node.mjs). Watch for other one-character tier fields in net code as the fleet grows past 36.
- Fitting pass still to do: parts2's six parts and the ownership items on the yacht, junk and ketch
  (tests/fleet/ketch.mjs checks only the first parts set until then).
- Ketch (found by the fit pass, already on main): the ensign touches the boom while sailing (full `clip-node.mjs 9`,
  2 triangles); the string lights at anchor float free near (0.5, 6.5, 7.5) (`own-clip-node.mjs 9`). (Both fixed in
  Phase 7. The ensign rides 0.25 m higher over the peak on a dead run, ship.js drawGaffBooms. The lights' forward lines
  started 0.6 m ahead of her raked main: ownership.js mastAxes had no mast ring within 12 cm of that height on the tall
  tapered mast, so it fell back to the unraked axis; it now interpolates between the rings above and below.)
- Yacht: no wall shelf or trophies (only 0.17 m of doghouse wall); confirm with the player.
- Ketch: the bait tank and casks sit close under the mizzen shrouds (no contact, but crowded).

## From the Phase 7 fix round (9 December 2026)
- Trader prices now follow economy.js: sailcloth from a trading ship is 37 to 57 instead of about 14. Tune the trader goods against PROGRESSION.md. DONE in Phase 8 (contests): a unit is a whole parcel, so a good's daily stock is `TRADE.stockValue` (160 coins) of parcels, 4 to 20 units (`dailyStock` in traders.js); sailcloth is 4 a day, coarse salt 16. Job pay and the fallback prices are unchanged.
- Co-op trade still prices fish from market.js and parts from the shipyard: economy.js needs a `priceOf(item)` for fish and parts. DONE in Phase 8 (contests): `economy.priceOf(item)` (fish through market.js, parts through the shipyard at `ECON.partResale`), asked first by `cooptrade.js` `fairPrice`.
- Trader sales do not move economy supply (economy.js has no public `traded()` hook).
- Paint tab has both "Deck and lights" (boatlooks.js) and "Deck lights" (ownership.js): merge into one group.
- Black Step cliff dive is 10 m, the draft says 22 m; Emberpeak's lava coast only reaches about 9 m. Decide on a taller sea stack or keep 10 m.
- Root Bridge dive deck: the bank under its front is dry at low tide.
- Star-path stones have no collision (you can walk through them) (DONE in Phase 8, contests: each stone is a box in `world.boxes`); no Wayfinder milestones or old-fisher lines for them yet; Gullhaven "stack in the notch" line-up unchecked (DONE in Phase 9, wip/p9-wayfinder: Gullhaven had no stack and no notch on the approach, so leadmarks.js adds both; see the Wayfinder milestones section below).
- The racing yacht is kept out of the Grandmother spur by 0.07 m (spur narrowed from 4.9 to 4.86 m half width).
- tests/spray/shots.mjs "rain-rings-light: the rings show in the frame (0 px)" fails, also before the fix round. DONE in Phase 8 (contests): the rain rings now favour the way the camera looks (`rainAngle` in spray-rules.js), so a light rain still shows rings in the frame; it passed again on a rerun before the change, so the 0 px was luck of the ring placement.
- Creative/normal coin rule in co-op is tested only as a pure function; no two-peer browser test. (Still open: contests pay no coins in Creative, tested only as a pure rule.)
- Flaky under load (passed on rerun): nights/play "nest osprey ... stays at the viewing place", birding/play "survey: finding the kiskadee". Make both timing-proof. DONE in Phase 8 (contests): both tests now seed the page's Math.random (the birds choose to fly with it), and the survey gets 60 steps instead of 30. The flake was not reproduced, so this is a hardening, not a proven cause.
- Land animals (landlife.js): only Driftwood Key tested in the browser; no animal sounds; behaviour not synced in co-op.
- Catamaran pitch: the user notes the bows dig in a lot at speed (about 18 kn on a beam reach in 22 kn). Real cruising cats ride flatter and lift their bows; a pressed racing cat can bury the lee bow in gusts. Review the cat's pitch only with the user's go-ahead, since it changes the sailing trace. DONE in the heel pass (9 December 2026, with the user's go-ahead): see below.

## Heel pass (9 December 2026)
- Every boat is drawn leaning less: `heel.js` `HEEL_TABLE` holds one row per boat (how much of the wind's pressure is drawn, the most the wind may lean her, how much of the waves' roll and pitch she takes, how far her bows lift at speed). The monohulls lean 30 to 38 % less; the catamaran is leaned 2.6 degrees at most by the wind, takes under a quarter of the waves' roll (0.7 of it in a storm sea, so that her sides follow big waves and stay dry) and half of their pitch, and lifts her bows 1.2 degrees at speed.
- Speed is untouched: the sailing model still works from the wind's pressure (`boat.press`, what `boat.heel` used to return); `boat.heel` is now the drawn lean. Position, heading, speed, pitch and heave of tests/ship/trace.mjs are bit for bit what they were; only its heel and roll columns moved, and trace-old.json was rewritten for them.
- The broach rule and the "Overpowered: reef the sails (R)" hint still read the pressure, so they come in the same wind as before; drawn, a boat now rounds up from about 27 degrees of lean instead of 42. A knockdown's kick (a breaking wave, a rogue wave) is drawn in full as before.
- Open: the lean while broaching could be drawn harder than the steady lean if a broach should look more violent; the trading ships and rescue wrecks have their own small heel (traders.js, rescues.js) and were left alone.
- Measure with `node --import ./tests/zone/on-index.mjs tests/ship/heel.mjs [--check]` (lean, pitch, rail and bow freeboard per boat and wind) and picture with `tests/ship/heel-shots.mjs`.

## Boat rebuild and Demo 9 merges (9 December 2026)
- Hull shape: freeboard, sheer and real counter or lute overhangs were not built. ocean.js `seaway.shape()` reads the
  same hull profile (`hullMaskProfile`) the boats are drawn from, so changing the drawn lines changes the ride. Split the
  profile the sailing reads from the one that is drawn, then rebuild the lines (Opus; the trace must stay IDENTICAL).
- The ketch now shares the shaped rudder blade with the other keelboats; check it looks right on her.
- Dark hull paints read olive in shade under the toon lighting; rust and scuffs are faint at normal wear.
- Sail cloth wear (makeSail) is not done.
- Camera (photocam.js): the arms don't lift it to the eye; mouse sensitivity and invert-Y don't apply in the viewfinder;
  a place hidden behind a hill can still be named in a landscape shot.
- The classic carries three topsail meshes (+3 draws). The junk's drawn sails are bigger than the cloth she sails on
  (on purpose).
- One clip run showed a 1-triangle clash between the tier 6 staysail and the smack davit; two reruns were clean (flaky
  under load?).
- tests/caves/dens.mjs: the moray lunge check failed once on a rerun under heavy load (lunges 0); it passed for the agent.
- Wider cockpits on the bigger boats (follow-up to the decks wave).
- tests/review/hulls-view.mjs needs tests/review/boat-view.html, which is only on wip/p8-boatreview.

## After the GPT tasks (9 December 2026)
- Done in wip/p9-controls (14 December 2026): every module reads the player's keys through `isAction`/`held`, the remap
  layer is gone, and hints show the chosen key; the journal and bark bubbles follow Larger text; the town telescope
  follows sensitivity and invert-Y (binoculars already did, through camera.js).
- First hour: the Settings switch is added to #twgPanel from outside.
- tests/ui/hud-scale.mjs: 3 failures about birding `.twbd-heard` at 2560 and 3840 wide (also on main before these merges).

## Performance on real hardware (9 December 2026)
- The user's 24 GB MacBook Air (M5), in the Claude app's browser (the artifact page, inside claude.ai's frame): medium
  60 fps (the screen's cap), 1% low 45 fps; high about 55 fps, so high is just past what the Air's GPU holds at 60.
  The user is happy with this: do not change the graphics settings or their presets for now. The user's desktop:
  120 to 160 fps. Baseline for the Phase 9 technology review.
- Hitch pass: the 1% low points at short stalls, not low throughput. Likely causes: first-use shader compiles (warm
  them up behind the title screen), garbage from per-frame allocations, and island content building in. Measure with a
  frame-time trace, fix, and re-check on the MacBook. Re-check after the island, character and big-ship waves land.
- Graphics panel (added at the user's request): resolution stops at 720p, 1080p, 1440p and 4K (plus Native), and a frame
  limiter (off by default, 30 to 240 fps). Presets and defaults unchanged. tests/ui/graphics-stops.mjs.
- Hitch pass merged (wip/p9-hitch): the loading card links 86 programs instead of 282, the Milky Way bake makes no
  garbage. Still open, in order: about 13 shaders compile in play (most at Set sail: the player, the boat and their
  shadow variants; then Palm Ring and Gullhaven), to be warmed behind the loading card with stand-ins once the boat,
  character and island waves are in (tests/perf/hitch-path.mjs --check is the gate); the builders' per-frame budgets add
  up on arrival (a shared per-frame build budget); garbage from avoid.js threats(); the sea-life burst at New game; the
  60 s autosave's JSON.stringify.

## Phase 9 merges (9 December 2026)
- Merged: Driftwood Key layout (keyplan.js), Gullhaven port town (town-plan.js), outer islands and docks, real hull
  shapes (hulls.js SHAPES), crew characters, the character maker, the approved prices.
- Hull shapes: fittings forward of z -0.45 must read the drawn deck (`deckHeight` with `HL = G.lines`) or `G.deck.Y`.
- Driftwood Key: The Ladder's stage still shows a few posts in the
  water from the east; p7 and p8 sit low on the lee sand; settler favourite spots tuned by hand need a look in play.
- Gullhaven: the town is 750 triangles under its 90,000 cap; anything added needs a trim elsewhere.
- Tests failing on main before these merges (each checked against an untouched archive of main), to fix:
  crew/stations "guest sees the schooner's stations" (TypeError reading '0'); crew/coop times out; charlook/look-browser
  "back in the pause menu"; charlook/look-coop 6 lobby-colour and look-code checks read null; flags/flags-node 2
  (classic bow scrolls, catamaran transom carving); row/canals-node "BOATS agree with shipyard TIERS beams";
  layout/checks-node and collect-node "guide grotto/lagoon: Cannot read properties of undefined".

## Demo 9.3 (10 December 2026)
- Merged: brig round 3 (93478d9: shroud/boom clashes, boat chocks, lowering hint, anchor light, ship camera) and the four-masted barque (11955f5: tier 13, barque.js, tow.js harbour tug, far sail grid, closer ship camera). Published as artifact version 25.
- Open: the barque's fully fitted far triangles sit 524 under the 45 k cap, so any new part for her needs a budget check. Her cabin ceiling reads high. The tug ignores land between depth samples every 8 m. The anchored ship's light has no light pool or halo (needs a lamp slot in sky.js). tests/swim/out/body-after.json was committed by accident in 90e8fcc (a regenerated test output, harmless).
- Next: warm the in-play shaders (the Set sail hitch), and the pre-existing test failures listed above.

## Test fixes (wip/p9-testfix, 14 December 2026)
- Node checks fixed: flags-node (catamaran carving, brig and barque badge, burgee, no bow scrolls), canals-node and row/fit's beam check (the catamaran's beam 5.99), modes-node and parts2/rules (fourteen boats), fleet/ketch (her claims leave out the square-riggers; her shop text now says so), regatta/rules (the barque's polars measured), dock/physics (the barque moors nowhere), ground-node (the barque starts clear of the test shores), geo/field-test (an island's own shore steps), seaway-check gust (the three-master sails the port reach when her starboard track meets no paw). layout/checks-node and collect-node pass on main now.
- Still failing, to decide: dock/physics, the brig at a short jetty head in a 1.2 and 2.5 m swell (drifts off her berth, lines stretch 13%); own-node, the barque's journal spot (z 2.87) lies past her cabin walk (walkZ1 1.0, as the brig's), so E read the journal cannot be reached; coop/hold-node, a full spear draw and rod wind-up touch the straw hats by 0.1 to 0.3 cm; row/fit, Heron Run pinches to 12.78 m, so the catamaran (12.5) and the junk get in, and the lugger, yacht and sloop have under 0.5 m to spare somewhere.
- Not run here (no browser on that machine): every browser test, demo-check, the perf budgets, eloop, the co-op tests, crew/stations, crew/coop, charlook, pet, ui/hud-scale, mangrove/canal.

## Far island shores (wip/p8-shores, merged 14 December 2026)
- Landed: no haze cut at a far island's foot, surf line and beach band drawn on far tiles at any range (terrain.js `FAR_SHORE`, `shoreAt`), each island's own tint and low mist from afar (horizon.js `ISLE_AIR`). Notes in docs/HANDOFF-shores.md.
- Checked without a browser on the merged head: far-shore.mjs all pass; sailing trace IDENTICAL; the ground the player walks on (`meshHeight` around every island's shore, 52,800 samples) and every streamed tile's positions, normals, colours and index are byte for byte the same as main, so shore walking should be unchanged; tile build time the same within noise. The other node checks (lint, geo, layout, seacolour, wetwork, lod, coral and reef sites, grounding, mangroves, flags, refit, part tiers, hulls, decks, small boats, canals) match main. Fable review: no blocking bugs.
- Still owed on Colin's PC (browser): `tests/shore/walk.mjs` and `survey.mjs` (shore walking), `tests/water/horizon.mjs` (noon step must stay under 5.5; was 5.08 before the last two haze commits), a full `tests/water/farland.mjs` run, the `tests/perf/views.mjs` table, `tests/perf/hitch.mjs` and hitch-path, eloop console errors (the new shader code has only been read, never compiled), and the before and after shots (`tests/shore/far-shots.mjs`).
- To look at: the mirrored pass hazes reflected far land with a 0.3 m eye (`twFarHaze` uses `max(cameraPosition.y, 0.3)`; `abs()` would match the direct view); the isle mist also falls on the island you stand on when you look across it from over 300 m (about 0.18 extra haze at Whalebone from 900 m); every toon material gains 16 vec4 uniforms (check low-end limits); low islands 2.5 to 5 km off still melt away; the mirrored pass (landproxy.js) shows no shore band.

## Field guide batches 8 and 9 (wip/p9-fieldguide, 14 December 2026)
- docs/drafts/fieldguide.md now has a section for all 278 species (272 in the home sea, 6 kept for the far coral chain).
- Batch 8: the 31 sections the draft on `wip/drafts` added (Sardine to Razorfish) now use the draft's own text and its
  source links, which the 8 December rewrite had dropped. The draft's rewrite of 51 remarks in batches 1 to 7 was left out;
  its doubled remarks were repaired. Batch 9's draft was never committed, so those 32 sections stay as written on 8 December.
- Added the 14 Caribbean species from 9 December (blacktip shark to Spanish mackerel), written from the species facts and
  field journal entries; each carries a Check line because the draft gave no sources.
- Every "In the game" line now comes from the game's modules (journal.js speciesInfo, fight.js rodCatchable, netCatchable,
  ruleOf): sharks on the rod, release-only and aquarium catches, and the nets. The far coral six say they are out of the home sea.
  The danger table now lists the landing hazards (fight.js HAZARD in fishing.js: a lively rod catch, and 35% in the aquarium hand net).
- Game questions the guide found, not fixed: Thornback skate is protected in journal.js (rays) but fight.js ruleOf keeps
  it, so a rod catch is bagged and sold. The spear checks catch.spear only for critters.js bottom animals; sealife.js
  fishNear does not, so hand-net-only aquarium fish (yellow boxfish, neon goby, mandarinfish ...) look spearable (not tried in play).
- The checker covers the data lines and the section layout, not the danger table or the Check lines.
- New check: `node tests/species/fieldguide-node.mjs` (node only). Rerun it after species or catch-rule changes; the
  gameplay leftovers task (tiger shark release, endangered-fish rules) will need a data-line refresh if it changes catch rules.
- No browser checks apply to this change (documentation and a node check only).

## The hammerhead bites (wip/p9-hammerhead, 14 December 2026)
- Colin's call (14 December 2026): the scalloped hammerhead bites, the same way as the other biting sharks. Before, sharks.js marked it
  harmless, gave it no bite (biteDmg 0, nine bumps, a 9 s display) and let a school shark leave the column only for blood.
- Landed: sharks.js NERVOUS, one table of the grey reef shark's warning and bite numbers (unchanged), now used by both the reef shark and the
  hammerhead, so it displays for 3.4 s, bumps twice, then bites for 28 per cent of health; a look breaks it off and a jab sends it away.
  Without blood in the water one shark of the school at a time (SCHOOL_PEEL) leaves the column to circle a diver; the next waits until that
  one is back and its wary time is over (about 40 s apart when a diver keeps staring them down). With blood all seven may come in, as before.
  Its own patience is kept (interestT 40, escTime 60), so with no blood the first bite comes after a few minutes of being ignored.
- Open design calls: with blood, all seven circle until a bite, a truce or the diver leaves the water (the reef sharks do the same, but seven
  2.8 m sharks are a bigger scene); staring a hammerhead down during its display sets the shared 45 s cool-down for every species nearby.
  The older line under "Gameplay leftovers" saying the hammerhead stays look-only is out of date.
- Checked without a browser: new tests/shark/hammerhead-node.mjs (18 checks; 10 of them fail on main), sailing trace IDENTICAL,
  tests-lint, species (caribbean, catch-data, fieldguide-node), cold-node, release-rules, fight-model and assist-node match main
  (species/inzone fails the same way on main). Fable review: nothing blocking.
- Browser checks owed on Colin's PC: tests/shark/checks.mjs (now runs the look and jab checks on the hammerhead too, and no longer checks
  it as harmless; the cays site is only about 8 m deep, the hammerhead's limit, so if the hammerhead cases veer off as too shallow, move
  them to the trench), one dive in the trench to watch a hammerhead leave the school, warn and bite, perf/views with the school in view,
  and zone/eloop for console errors.

## Gameplay leftovers (wip/p9-gameplay, 14 December 2026)
- Landed: endangered fish are catch and release only (fight.js ENDANGERED; the prickly redfish was a keeper before), with "Endangered" and "Not for sale" lines in the journal; the tiger shark bites best on a fish head with chum out at dusk (tackle.js TARGETED); a trader's sale or purchase moves that island's market supply (economy.js traded); the plain economy sim now models the game's line waits and the applied tables (hour 20: 3,029, inside the 5% band; hour 50: 3,860); Wayfinder star paths (read a stone, sail its leg within 2 days, landfall at the island cut on it; the first by night is "A line through dark"); co-op: a garden pick that never reached the guest goes back in the garden, anyone may haul a friend's ready pot (the owner's game hauls it and keeps the catch), the bunk's prompt says you wait for the others.
- Choices made where the design was open: hammerhead stays look-only (it never bites); star paths count only in Wayfinder mode, like landfalls; a friend's hauled catch goes to the owner's bag, then hold; the other draft Wayfinder milestones (Home by the sun, Swell under cloud, Stack in the notch, Two signs agree) are not stone paths and are still open (DONE in Phase 9, wip/p9-wayfinder).
- Browser checks owed on Colin's PC: tests/coophome/coop.mjs (two players: garden pick, a friend's pot, the bunk card below deck), tests/wayfinder/carvings-browser.mjs plus one star path sailed by night, tests/traders/ (browser), tests/pet/pet.mjs (5 checks failing on main before this branch), the journal page view, demo-check, perf and eloop.

## Rogue waves and waterspouts (wip/p9-storms, from wip/p8-storms, merged 14 December 2026, for Demo 9.4)
- Landed: rogue.js (the old big sea and the wall of water, the bow-on rule, warnings held on screen, co-op as 8 numbers) and waterspouts.js (spouts reckoned from the weather clock, stages, funnel and spray, marks on the water, push and one throw per pass, a hand-made spout shared in co-op), hooked into weather.js, ocean.js, dive.js and parts2.js (the barometer notes both). Notes in docs/HANDOFF-storms.md.
- Review fixes on top: `setSpout(null)` clears the streaks and ring too (they stayed drawn after a time skip or sailing away); the weather's own spouts stay away while the weather is forced calm, breezy or fog (Creative's buttons, most sailing tests), and `spouts.auto = false` switches them off for tests; `SPOUT.draw` was in the table twice, so the pull is now stated as the 2 the tests were tuned to and the look count is `SPOUT.drawn`.
- Checked without a browser: wx/rogue-rules (14) and wx/spout-rules (14, one new check for forced weather) pass; sailing trace IDENTICAL; tests-lint clean; 88 node checks match main (same failures only: coop/hold-node, dock/physics brig, own-node barque journal, spray/rules heap growth, heads and jib time out on this machine). Two Fable reviews: the second found no blocking bugs.
- Still owed on Colin's PC (browser): `tests/wx/coop-storms.mjs` (has never passed; it now gathers warnings while waiting, allows 2 s of clock difference and switches the weather's own spouts off on both pages; on a loaded machine a page busy over 5 s drops the guest), `tests/wx/storms-play.mjs` (rerun after the review fixes), `tests/wx/storm-shots.mjs <outDir> spout` (spout pictures never re-shot after the last look changes), `tests/perf/views.mjs` (budget with a wall and a spout in view), `tests/zone/eloop.mjs` (console errors; the shader edits have only been read, never compiled here).
- Left for later: season weighting for spouts (one line, item 4 in HANDOFF-storms.md); traders are not moved by a spout; after a spout throw the damage line still names a breaking wave; a guest who drops to solo keeps the host's hand-made spout until its life ends; two held warnings at once can flicker; forcing calm removes a live spout in one frame.

## World fixes (wip/p9-world, 14 December 2026)
- Landed: Driftwood Key's shore terraces no longer leave 1 to 2 m sand faces at the waterline (keyplan.js: a terrace's pull fades
  out over the last 5 m to the coast; the hut and the market keep their bank, so the jetty, its water and the camp are as before).
  The strand palms fall in new places because of it; the hammock's palm is now planted where it stood, and the Key's props keep
  3.4 m off the star-path stones. Under the counters the bottom paint and boot top now run in a straight line (ship.js
  paintBands). island-life.js leaves out its marine iguanas (Emberpeak), hut-wall geckos (Driftwood Key) and hermit crabs (Palm
  Ring, the Lantern Cays) where landlife.js has that animal; by day those islands now have none of them, since landlife.js's
  geckos and hermit crabs come out at dusk. Stillwater Rock's floating rocks were already fixed (dropOverCuts, 9 December); the
  new node test tests/layout/float-node.mjs keeps it so, and key-node checks the waterline.
- Browser checks owed on Colin's PC: Driftwood Key from the west and the north at low sun (no cut faces at the waterline, the
  palms and the hammock look right); a counter stern (schooner, three-master and the tier 6, 7 and 9 boats) from a low quarter
  view, with the copper bottom too; Emberpeak, Palm Ring and the Lantern Cays by day and at dusk (one kind of iguana, gecko and
  hermit crab each); demo-check.
- Found on the way, not fixed: on Gullhaven a few pebbles and limestone rocks by the arches and the Chalk Lip stand 2 to 8 m up
  (around (-1213, -3655), (-2090, -3381), (-2060, -3133), (-1128, -3431), (-1566, -3713)); float-node leaves Gullhaven out
  until they are dropped. Under a counter the boot top runs up to 10 cm wider aft than amidships (as before).

## Difficulty helpers (wip/p9-assist, 14 December 2026)
- Landed: four helpers, all off by default, in a Helpers section of their own in Settings (assist.js, after the graphics and
  sound rows, ahead of Accessibility and Keys) and behind a "Helpers for a new game" button on the title screen that opens that section. They are the
  player's choice on this computer (localStorage tidewright.assist.v1), so they hold for every game and each co-op player
  keeps their own. Aim assist: the spear locks on within 15 degrees or 1.6 m of the aim (7.5 degrees and 0.9 m without it)
  and a locked fish is hit 15 cm wider (player.js reads player.aimAssist). Easier fish fights: fight.js EASE, the line acts
  1.2 times as strong, a fish tires in 75% of the time, the hook works loose at 60% of the rate and a line over the limit
  holds 1.3 times as long; in the node sim an angler who just holds the reel lands every 25 kg fish instead of 1 in 25, and
  a 60 kg fish still gets away about half the time. Longer breath: player.breathSeconds times 1.5, so the free-dive depth
  gauge agrees. Auto-trim: sailing alone the sheets trim themselves as with the best winch (shipyard.js reads
  boat.assistTrim); hand trimming still works, and in co-op crew.js's rules apply as before. With every helper off nothing
  changes (the fight model plays bit for bit as before; tests/assist/assist-node.mjs).
- Browser checks owed on Colin's PC: the Helpers section in Settings (fits the panel, the switches save and apply at once,
  "Turn all helpers off", keyboard focus goes back to the game); the title button opens Settings at Helpers and its line
  says what is on; the spear lock ring reaching farther with aim assist, from the deck and diving; the breath bar and the
  depth gauge with longer breath; a solo sail with auto-trim and no winch, and trimming by hand over it; hosting co-op with
  auto-trim on; demo-check (zero console errors, perf budget unchanged).
- Not covered: big fish fought on the spear line (spear.js kit.fight) are not eased (fly fishing shares the rod fight, so it
  is); the Dive gear page's "Breath now" still shows the breath without the helper; the helpers do not change achievements.

## Ship fixes (wip/p9-shipfix, 14 December 2026)
- Landed: the barque's saloon has a deckhead 2.55 m over the sole (cabin spec `head`; it was 3 m up to the chart house roof), the companionway and skylight in wells to the roof, the chart still on the step forward. The tug now plans by the same steps it tows (towStep), sounds her whole length along that track (every 2 m, 0.3 m deeper and 0.5 m wider than it sounds as she goes), picks an anchorage she can lie at on the heading she arrives at, swings her about her middle, and stops short at anchor if the water ahead shoals (fee back in the first 10 s). At the home dock (96 approaches on the real world, node) no tow stops short or crosses shallow ground; 6 tows in and 9 tows out are refused before any fee. The anchored ship's lantern has a halo and a pool of light on the water and deck (sky.js slot 5, only when free; shipsboat.js writes SHARED.anchorLamp).
- Found: sky.js's lantern halos (hut, dock, fire, your boat) were never in the scene: `group.add` had slipped into a comment in the first commit. They stay off (HALOS = false in sky.js) until someone looks at them by night; the player's boat halo sits right by the helm camera.
- Browser checks owed (Colin's PC): the barque's saloon walk and below-deck shots (the deckhead, the wells, the 0.5 m companionway opening in the aft bulkhead, daylight in at the roof); the anchored ship's halo and light pool at night, alone and beside the tender's deck lights; views.mjs far budget and draw calls with the barque out (the halo adds one sprite); a tow in and out at the home dock and a town quay, including the press of O (plan() sounds up to about 77 k points, about 0.1 s); demo-check and console errors.
- Left: the tug model slides sideways while it swings her round in place and can sit over the shallows for those seconds (visual only); the stern behind her origin (3.3 m) is not sounded; "Sail clear first" also shows when it is the anchorage that does not fit.

## Achievements and the first hour (wip/p9-achieve, 14 December 2026)
- All 50 achievements can now be earned (#15 "Measured and released" was missing). The rules are in achievements.js;
  the hooks are one line each in travel, regatta, fishing, integrate, cooking, settlers, economy, rescues, cooptrade,
  activities and birding. Progress that has to last is kept in state.g.achProg.
- 32 descriptions were reworded to match what the game has (the old and new wording are in
  docs/drafts/phase9-achievements.md, "What shipped"). Calls for Colin: the four fleet types for #6 (the 20,000-coin
  catamaran is the only multihull), and #45 and #46 count on the host's game only (a guest gets them when they host).
- Browser checks owed on Colin's PC (none were run in the cloud, which has no browser):
  - `node --import ./tests/zone/on-index.mjs tests/achievements/hooks.mjs`: the rules read the real game (anchor, catch, quest).
  - `node --import ./tests/zone/on-index.mjs tests/achievements/toast.mjs`: the toast still leaves the canvas clickable.
  - `node --import ./tests/zone/on-index.mjs tests/firsthour/steps.mjs`: the whole guided first hour, all 15 steps, with
    the game's keys and clicks (new; the catch step waits up to 4 minutes for a bite; the first run may need its
    placements tuned).
  - `node --import ./tests/zone/on-index.mjs tests/firsthour/guided.mjs` and `tests/firsthour/skip.mjs`.
  - The standing rules: `node tests/demo-check.mjs --quick` (trace IDENTICAL, eloop, clip, perf within 1.7 M triangles
    and 400 draw calls, co-op host and guest, gear, HUD), and zero console errors.
  - In play: earn a few of the new ones by hand (a squall reefed early for #7, a cast net in the Tangle Isles for #11,
    a co-op crossing for #45) and check that each toast shows once.
- Node checks that run in the cloud: `node tests/achievements/unlocks.mjs` (all 50, near misses stay locked) and
  `node --import ./tests/avoid/register.mjs tests/firsthour/steps-node.mjs` (every first-hour step through the real
  createFirstHour).

## Caribbean coral kit (wip/p9-corals, wave 2 workstream E, 14 December 2026)
- Landed: every coral now grows to its real Caribbean size (corals.js `KIT_SIZE`, tallest and widest in metres, with
  `KIT_BIG` for the grand brain and giant star signatures). Each kind's `h` and `w` are its measured shape with the most
  stretch, so the height caps hold; brain, plate, elkhorn, star, vase, sea fan and sun anemone no longer outgrow real
  colonies, and only pillar coral, sea rods and plumes, black coral and barrel sponges stand taller than a diver. Reef
  recipes now follow the habitat (`HABITAT_DOMINANT`, `HABITAT_SIGNATURE`): elkhorn, fire and star on the fringe and
  crest, fans, rods, barrels and black coral on the pinnacles and deep reef, cup corals and sponges in the cave. Sea grass
  is olive (turtle grass), not lime. reef.js (the home reef) uses the same sizes and no longer builds table, mushroom,
  bubble, leather or tree soft corals or giant clams (they were always swapped for Caribbean kinds). Footprints grow a
  little as corals shrink, so reefs hold about as many colonies as before; the home reef views draw fewer triangles
  than on main in node (about 247k, 247k and 211k against 281k, 253k and 229k). New node test tests/coral/kit-node.mjs.
- Browser checks owed on Colin's PC: `node tests/perf/views.mjs corals` against main (every view at most 1.7 M triangles
  and 400 calls, the reef views no higher than before); `node tests/coral/shots.mjs` (lineup, every reef type under
  water and from the boat, night with the dive light) and the showcase shots r05, r07 and r08 from docs/SHOWCASE-REVIEW.md,
  looking for corals that now read too small or too sparse, and sea grass colour; zero console errors on index.html and
  index-coral.html; demo-check.
- For the reef layout work (workstream D): reef.js `place()` and the corals.js placer still stretch a coral up to 40
  percent taller than its scale (`sy`); the kit's `h` now includes that stretch, so the caps hold, but width is held only
  by the scale ranges (D's `place()` has no width cap). The old brain's collider (r 3.1 m) and head anchor assume scale
  3.3 while `place()` caps it at about 1.77 (as on main). `colorFor()` still gives shallow fire-flagged kinds the mustard
  fire palette 60 percent of the time. Once D switches the home reef to the shared kit, the rest of reef.js's coral
  builders can go.
- Also for D, from the review: the signature stands (elkhornStand, pillarField, barrelGrove, staghornMaze, fanGate, the
  great plates) ask for scales above each kind's cap, so every colony in a stand now lands on the same scale; give them
  scales inside the range, or `big: true` with a KIT_BIG entry. Under-ledge cup corals use `free: true` at scale 0.8 to
  1.4 (about 0.30 m tall and 1.1 m wide, a little over the real 0.25 and 1.0). reef.js `put()` in buildSiteGen still drops
  corals below scale 0.15 (some brains and anemones now); corals.js's placer now allows down to half a kind's smallest
  scale. The grand brain signature (now 3.6 m across) can land on the home fringe near the bigger old brain (4.9 m).
- Coral sites now hold about 8 percent fewer colonies than on main (the new recipes grow fewer sea rods and rope
  sponges) and fewer host anemones on the ring crest (7, was 21). Corals smaller than about 0.75 m get no collider, as
  before, so divers now pass through more of them. The clam material and palette entry in reef.js are unused leftovers.

## Sea colour, second pass (wip/p9-seacolour, 14 December 2026)
- The first pass (blue-led underwater palettes, red-first refraction, Snell's window) was already on main from 9 December;
  the contact sheets in docs/SHOWCASE-REVIEW.md were taken before it. This pass tunes what was still off when the shader
  numbers are worked through: under water, pale sand now turns aqua and then blue with depth instead of grey-green from 2 to
  6 m, while grass and reef stay dark and bright coral and fish keep more of their own colour; from a boat, sand under 2 to 8 m
  reads turquoise to aqua instead of sage; the water straight ahead at 25 m is a full blue (#01256d) instead of indigo-navy
  (#001261); the daytime caustic light is a touch bluer. All the new numbers are in `SEA_LOOK` at the top of shared.js.
- New node check: `node tests/water/seacolour-look.mjs` works the look out from the shader numbers (it fails if any of the
  new numbers go back). No new triangles or draw calls; the shader cost is one length, one exp and a saturation per pixel
  under water.
- Browser checks owed on Colin's PC: the showcase shots before and after (`tests/showcase/shots.mjs --only=w07,w08,w10,w11`
  and the reef shots r01 to r08; compare with sheet-water.jpg and sheet-reef.jpg), `tests/perf/views.mjs` (expect no change),
  `tests/zone/eloop.mjs` (console errors: the shader edits have only been read and assembled here, never compiled),
  `tests/dive/shots.mjs` and `tests/dive/under5-shots.mjs`, and a look at a reef at 10 to 15 m to judge whether coral and fish
  still read colourful enough, and at a hull from below (things above the surface get the same wash with distance).
- Not covered: the low-quality setting (no refraction copy) keeps main's look from above; zone tints and clarity other than 1
  were not modelled.

## Photo mode (wip/p9-photo, 14 December 2026)
- Landed: photomode.js and photomode-rules.js. F2 (a new key in the controls list, rebindable) or Photo mode in the pause menu
  stops the game, hides the display and gives a free camera kept within 80 m of where you were and out of the ground. The
  panel: time of day (for the picture only, put back on leaving), still the sea (the world gets a sliver of time, so waves,
  clouds and rain stand still), field of view, tilt, exposure, aperture and focus (depth of field), seven filters, vignette,
  Save picture (a PNG download named by date and time). post.js has one hook (post.photo): while photo mode is open and
  something needs it, the grade draws into photo mode's own picture and one last pass adds the blur and the filter; the
  scene's depth is copied once a frame for the blur. Nothing changes when photo mode is closed. Saved: state.g.photoMode
  (the panel's last look and the count of pictures saved). Photo mode turns the full graphics (post.js) on while open if the
  graphics setting had them off, and puts the setting back on leaving.
- Co-op: photo mode is like the pause menu. Your game pauses, the shared boat sails on, the sea, weather and the host's
  clock keep going, so "still the sea" and the time of day are greyed out with a line saying why.
- Checked without a browser: tests/photo/mode-rules.mjs (the rules, the module on a stand-in page, the hooks); photo/rules,
  ui/keybinds, tests-lint; sailing trace IDENTICAL.
- Browser checks owed on Colin's PC: open and leave photo mode from F2 and from the pause menu, at the helm, ashore and
  diving (the game camera comes back where it was, the pause menu comes back when opened from it); fly under the water and
  back (the underwater look switches with the camera); depth of field on a boat at 10 m with f/1.4 and f/8 (sharp boat, soft
  sea behind, no halo round the hull), every filter, exposure and vignette; Save picture gives a PNG with no panel or display
  in it; the time slider at dawn, noon, dusk and night; `tests/zone/eloop.mjs` with photo mode open (zero console errors:
  the new shader has never been compiled here); `tests/perf/views.mjs` with photo mode open and f/1.4 (budget: one extra draw
  call and triangle); co-op host and guest with one of them in photo mode (the other plays on, the shared boat keeps
  sailing, nothing breaks on leaving); a rebound photo mode key.
- Left for later: controller support in photo mode (for the controls task: the panel works with Tab and the arrows, the
  camera does not yet move from a pad); 3D markers that are part of the scene (a spear's aim line, name tags drawn in 3D, if
  any) are not hidden, only the page's display is; the free camera does not stop at walls or hulls, only at the ground and
  the sea floor; no lens with a long reach (zoom stops at 15 degrees).

## Life at the sea surface (wip/p9-surfacelife, wave 2 workstream G, 14 December 2026)
- Landed: surfacelife-rules.js (every number in one table, and the pure rules) and ripples.js (water rings: one instanced
  mesh, 2 triangles a ring, drawn after the sea, riding the waves, hidden under water). pelagic.js: flying fish come up off
  the bow wave and fan out away from the boat's line, a third of them touch down and beat the tail on the water for a second
  glide, with rings where they leave and enter the water; turtles breathe with the shell awash and the head out, nose up,
  with rings; a new layer of 90 m cells over the shallows (0.9 to 9 m) with grazing green turtles, southern stingrays lying
  on and gliding over the sand, spotted eagle rays cruising in ones to threes (by day, near you, one now and then leaps
  clear), and patches of inshore fry; little tunny leap out of the bait balls near you. birds.js: inshore fry are worked by
  brown pelicans (dive from lower, sit after each dive) with laughing gulls and a royal tern; the frigatebird over a working
  flock chases a booby climbing away with a fish until it gives it up; boobies at the bow dive where the real flying fish
  will land; wading birds standing in water (flamingos, herons, stilts) leave rings round their legs.
- Cold water: the cold-water birds (kittiwake, albatross, skua, northern gannet, great cormorant, puffin, guillemot) now only
  turn up as storm visitors in the cool green water of the Stillwater Rock kelp forest (birding.js VAGRANTS), and their
  field notes, rumours and bird-book lines say so. The cold-water sea animals are the reef fish task's (wip/p9-reeffish).
- Budget: worst case 13 620 triangles and 4 draw calls added (stingray and little tunny use the low-detail bodies, 4 more
  turtles, 5 eagle rays, 128 rings). In node the pelagic update costs about 0.012 ms more a frame.
- Shared files: none. birds.js, birding.js, bird-notes.js and pelagic.js are this workstream's or the birds' own.
- Checked without a browser: tests/surface/rules.mjs (47 checks, including the birds run on a made-up sea), tests/birding/rules.mjs, sailing trace IDENTICAL.
- Browser checks owed on Colin's PC: `tests/zone/eloop.mjs` (zero console errors: the ring shader has never been compiled
  here); `tests/perf/views.mjs` against main (every view at most 1.7 M triangles and 400 draw calls); `tests/anim/turtlebreath.mjs`
  (the turtle now comes higher, head out, with a second lag on its pitch); `tests/mark/pelagic.mjs` sailing shots by day and
  night (flying fish fanning off the bow, rings on the water); a look from the deck over the shallows by an island (stingrays,
  eagle rays, a leap, fry with pelicans diving), from a flamingo lagoon (rings round the legs), and at a working flock
  (frigatebird piracy, tuna leaping); the rings seen from under water must not show; co-op host and guest sailing together
  (nothing here is shared, so each sees their own flying fish and rings).
- Left for later: flamingo reflections in the lagoon (reflect.js belongs to the sea surface task); the rings do not yet bend
  round a hull or show in reflections; tuna leap only at pelagic.js's bait balls (schools.js balls have their own tuna).

## Reef zones (wip/p9-reefzones, 14 December 2026)
Done: sand halos round the home lagoon heads and patch reefs (no turtle grass on them); no more straight step in the
20 m floor south-west of the home reef (the fore-reef shaping box was too small); `reefApi.crestLine()` for the surf
work; the west fringe ends raggedly instead of in a rectangle. Home kelp was already gone (Dec 9). Node tests:
tests/reef/zones-node.mjs, tests/coral/fringe-node.mjs. Numbers: REEFZONE (reef.js), FRINGE (corals.js).
Browser checks owed on Colin's PC:
- tests/perf/views.mjs: every view within 1.7 M triangles and 400 draw calls (home reef triangles went down, 1.31 M to 1.24 M).
- Zero console errors on a normal start, and a co-op host plus join near the home reef.
- Look from the boat and on a dive: halos read as soft pale rings, not stencilled circles; the west fringe outline from
  the surface (its flat colour patches still show from the boat); re-shoot the home reef showcase shots.
Left as it was, on purpose: the home crest stays about 1.3 m down (not "just awash"), because the reef box keeps boats
off ground shallower than 1.15 m; the wall foot stays at 15 m because the cave is built on it. Zoning the atoll and the
cays (R1 in docs/SHOWCASE-REVIEW.md) is not done.

## Sea surface (wip/p9-seasurface, 14 December 2026)
- Landed: seadetail.js makes a 256 px chop, lace and patch texture in code (seeded, tiles; numbers in `SEA_DETAIL`). The water
  reads it in two drifting layers: chop scaled by the wind (`chopRms`) that fades out from 90 to 420 m; glint now comes from the
  chop's facets (no more confetti dots), so the sun lays a glitter road at sunset and the moon a broader road at night; old foam
  leaves lace on the back of a wave; in strong wind foam streaks run downwind; foam is lit by the sun and takes a little sky.
  The player's boat has a long wake (ocean.js `createLongWake`, `LONG_WAKE`): a Kelvin wedge (19.47 degrees) with diverging
  crests spaced by her speed (2 pi v^2 / g cos^2 35 degrees) and a slick down the middle with threads of lace, one more draw call.
  Reflections off (Low quality) turns the detail off (`ocean.seaDetail.enabled`) and the water is as before. Waves, physics and
  the sailing trace are unchanged (IDENTICAL).
- Checked without a browser: tests/water/seasurface-node.mjs (texture tiles, unit rms, few clipped texels, Low quality switch,
  Kelvin numbers, wake pooled and bounded, only the player's boat has one); both shaders compile and link on Mesa GLES 3;
  pictures from an approximate software render (no browser).
- Browser checks owed on Colin's PC: `tests/perf/views.mjs` before and after (the long wake adds one draw call and up to 516
  triangles; frame time of the water pass, target under 0.3 ms more); the showcase shots w01 to w16; glitter road by day and at
  sunset, moon road at night (no sparkle confetti, no flicker as the camera moves); the wake astern from the helm and the chase
  camera at 3 and 6 m/s (the V of crests should show but stay quiet; tune `LONG_WAKE` and the alphas in createLongWake if not);
  storm streaks and lace in a gale; Low quality looks as before; demo-check and `tests/zone/eloop.mjs` (zero console errors).
- Left: the air view still shows the wave set's lattice a little (the chop breaks it up near the boat only); the long wake is
  the player's only, not other boats'; the slope texture has a faint diagonal grain from its few long waves.

## Reef fish (wip/p9-reeffish, wave 2 workstream F, 14 December 2026)
Done: the generic tiny-fish clouds over the coral heads are now seven named Caribbean fish from the field guide, all in
one mesh (one draw call), each with its own pattern: bluehead wrasse (a cloud close over each head, under the sand at
night, a few big blue-headed males), sergeant majors (higher up, one dashes at a diver who hangs close), French and
bluestriped grunts (a still school under a ledge or on the lee side by day, out over the sand at night), yellowtail
snapper (mid-water, come to look at a slow diver), blue tang (herds that graze from head to head, yellow young) and
squirrelfish (only out at night). A diver who looks at a school logs the species as seen in the journal (once per 90 s
per species). No clownfish on any reef (they are Indo-Pacific); the young seal rescue only turns up near the cold kelp
water at Stillwater Rock; sea lions live only in the kelp zone (they were also listed for reefs); the chart and the
finding line call the kelp forest "cold water". Numbers: REEF_FISH (reef-life.js). Node tests: tests/reeffish/schools-node.mjs,
tests/reeffish/cold-node.mjs (run with --import ./tests/reef/register.mjs). The shader compiles and links on Mesa.
Triangles on the home reef: 1,899 school fish at 62 triangles (118k) in place of 1,820 swarm fish (109k) plus the
clownfish (about 90 at 746 each, about 67k), so about 58k fewer.
Browser checks owed on Colin's PC:
- tests/perf/views.mjs: every view within 1.7 M triangles and 400 draw calls.
- tests/anim/reeffish.mjs (clownfish taken out of its list), tests/life/reactions.mjs, tests/life/closeups.mjs.
- Zero console errors on a normal start and a co-op host plus join near the home reef.
- Look on a dive by day and at night: each species' pattern reads (bars, stripes, the yellowtail's stripe and forked
  tail, the blue tang's colour), no fish inside the coral or the sand, the grunts move out over the sand at dusk, the
  squirrelfish come out at night, nothing pops from the boat; re-shoot showcase r05, r07 and r11.
Left, for Colin or a later species pass:
- (Done in wip/p9-coldspecies, see "Cold-water species" below.) Cold-water species were still listed outside the kelp
  zone: Atlantic mackerel, herring, jack mackerel and lion's mane jelly (open sea); Dungeness crab, blue mussel,
  Pacific oyster, bay scallop, cuttlefish and European bass (flats); American lobster and giant Pacific octopus (deep).
- Indo-Pacific species still on the home reefs in the field guide: clownfish, regal, yellow and powder blue tang,
  Banggai cardinalfish, blue-ringed octopus, ornate rock lobster, green chromis, Hawaiian monk seal; Mediterranean
  slipper lobster. Moving them changes catch tables, requests and save mapping (species/legacy.js), so it needs its own pass.
- Showcase L2 (resident mid-sized fish: hamlets, hogfish, a resident grouper, trumpetfish) is not done.
- Done (wip/p9-sealcarer): the young seal rescue's carer now has a seal pen on Stillwater Rock (see below).
- At dusk and dawn the wrasse and squirrelfish shrink and grow where they are rather than swimming down into the sand or
  out of their holes; worth a look on the night check.

## Seal carer on Stillwater Rock (wip/p9-sealcarer, 14 December 2026)
- Landed (Colin's call, 14 December 2026: move the carer nearer Stillwater Rock): a seal pen with its own carer on a flat
  low shelf on Stillwater Rock, about 50 m along the shore north of the Kelp steps landing, 6 m from the water (wildlife.js:
  STATIONS, stationOf, sealPenSpot, sealPenGeo; the numbers in WILD.sealPen). A young seal in the kelp water now needs that
  carer and goes to that pen, is cared for and released there. Every other rescue, and a seal an older save left somewhere
  warm, still uses the Driftwood Key care pen. Old saves load as they were: a pen entry without a place stays at Driftwood Key,
  and a save mid-rescue with the Driftwood Key carer already along finishes as before. Co-op: the host publishes each pen
  entry's place; a guest looks in, hands in and releases at either pen. The pen's place is searched on the ground first (so
  the texts can name it from far off) and again, clear of the island's seals and boulders, once Stillwater Rock has loaded;
  host and guest find the same place. Achievement 35 now reads "in a care pen".
- Checked without a browser: tests/sealpen/sealpen-node.mjs (the place on the game's own ground: on the island, in the kelp
  water, dry and flat, near the water, clear of the outpost and of the island's props, the same twice; which carer a rescue
  needs; old saves; the model; the whole rescue on a stand-in game, also mid-rescue and before the island loads; co-op),
  tests/wildlife/node.mjs, tests/reeffish/cold-node.mjs; sailing trace IDENTICAL.
- Browser checks owed on Colin's PC: sail to Stillwater Rock and walk from the Kelp steps landing to the seal pen (is the walk
  easy, does the pen sit well on the shelf, nothing floating or buried, no seal or boulder inside, the opening faces the
  water); a young seal rescue near Stillwater Rock end to end (fetch the carer from the seal pen, the seal in that pen, release
  it there days later; the journal and the pen panel read right); `tests/wildlife/play.mjs` (the Driftwood Key rescues
  unchanged); `tests/zone/eloop.mjs` (zero console errors); `tests/perf/views.mjs` plus a look at the frame time when you
  first come within about 1.2 km of Stillwater Rock (a one-off search of under 10 ms there, and again when the island loads);
  co-op with a guest at the seal pen (look in, hand a seal in, release one).
- Left for later (from the review): the pens have no walls to bump into (neither has the Driftwood Key stand-in); a carer
  you fetched stays with you if the animal frees itself or is gone before you get back (as before, but now there are two
  carers); a dolphin in the kelp water still needs Driftwood Key's carer; the host shares only the first 12 animals across
  both pens with a guest.

## Cold-water species (wip/p9-coldspecies, 14 December 2026)
Done, from Colin's ask that cold-water animals live only in the cold region and that lobster has a warm and a cold kind:
26 cold or cool-temperate coastal species now live only in the kelp zone at Stillwater Rock (the one cold-water zone):
Atlantic mackerel, herring, Atlantic horse mackerel, lion's mane jelly, Dungeness crab, blue mussel, Pacific oyster, bay
scallop, common cuttlefish, European sea bass, American lobster, giant Pacific octopus, leopard shark, thornback skate,
Pacific electric ray, conger eel (its lost-wreck anchor taken off, as no wreck is in the kelp), gray whale, harbour
porpoise, northern elephant seal, plainfin midshipman, northern sea robin, northern stargazer, California halibut, common sole, starry
flounder and horn shark. The Caribbean spiny lobster stays the warm-sea lobster (reefs and wrecks, trap and hand); the
American lobster is the cold one. Pots, rod bites, spawning and fishing requests follow the zones, so nothing else needed
moving. Data only in species/batch2-6.js; the field guide's "In the game" lines updated to match.
Switches, so warm-sea asks still have a fish to give: Demelza's bait favour takes any small mackerel (Spanish in the warm
sea, Atlantic in the kelp); Tamsin's poster wants 2 queen conch (was 4 blue mussels); Dunstan's poster wants a lane
snapper (was an Atlantic mackerel); the salt mackerel recipe takes Spanish or Atlantic mackerel. The lost pots in the kelp
forest now hold an American lobster, re-modelled as one (green-brown, one big crusher claw); old saves keep the item as
it was named. Saves keep only species ids and poster ids, so old saves load as before.
Shared files touched (small edits): villagers.js (Demelza's favour and its hint), cooking.js (two posters, one recipe),
kelpforest.js (lost-pot lobster model, name and toast). Node test: tests/coldspecies/cold-node.mjs (run with
--import ./tests/zone/on-index.mjs). Zone load: reef 562k (564k), open 597k (694k), flats 412k (439k), kelp unchanged.
Browser checks owed on Colin's PC:
- tests/perf/views.mjs: every view within 1.7 M triangles and 400 draw calls.
- Zero console errors on a normal start and a co-op host plus join.
- Dive the kelp at Stillwater Rock: the moved animals show there and nothing swims inside the kelp or rock; open a lost
  pot and look at the American lobster.
- Dive a warm reef, the flats and a wreck: no cold animals.
Left, for Colin to decide:
- Sardine (European pilchard) is temperate but still on warm reefs, open sea and flats.
- Deep-sea animals from cold seas stay in the deep, since deep water is cold everywhere: golden redfish, roundnose
  grenadier, spotted ratfish (deep and kelp), Japanese spider crab. The great white stays in open sea and kelp.
- The Mediterranean slipper lobster and the Indo-Pacific reef species (see Reef fish above) are still on the home reefs.
- The whale fall in the deep still shows a conger eel as decoration and says so in its text.
- Squid and mussel stew and coral trout and scallop broth still need mussels or scallops, now only from Stillwater Rock.
- Demelza's 0.6 kg limit was set for Atlantic mackerel; few Spanish mackerel are that small (bait and float works best),
  so the favour is slower in the warm sea. Raise the limit for Spanish if it feels like a grind. Horse mackerel counts too.
- Posters taken before this update now want queen conch or a lane snapper (saves keep only the poster id).
- Job boards are not zone-filtered, so a board can still ask for a moved fish and send you to Stillwater Rock (already
  true for other kelp fish). Anim tests tests/anim/depth.mjs, motion.mjs and tests/critter/generic.mjs name moved species;
  check their scenes still find them.

## Surf on the reef crests and beaches (wip/p9-surf, wave 2 workstream C, 14 December 2026)
- Landed: new surf.js draws breakers on every reef crest it can find: the home reef's crest from the reef layout's
  `world.reefApi.crestLine()` (once wip/p9-reefzones is in main) and the crests of the fringing and barrier coral sites
  (corals.js). Each break is timed by the longest swell running, rolls along the reef in sets, grows with the sea (a soft
  line in the quietest weather, a wide white band in a storm) and skips the surge channels. One mesh per island group
  (2 to 3 draw calls, about 1,600 triangles on main and 2,100 with the reef layout). In the water shader (ocean.js
  WATER_FRAG shoreline block) the old sine-wave shore lines are now bores timed by the swell: they start where the depth
  is about 1.25 times the swell height, run in and thin to lace, come in sets, stay off wide flat lagoons, and the face
  darkens just before it breaks. Its numbers live in surf.js `SURF.water`. New node test tests/surf/surf-node.mjs.
- Browser checks owed on Colin's PC: `node tests/perf/views.mjs surf` against main (every view at most 1.7 M triangles
  and 400 calls, surf adds at most 3 calls); showcase shots r02, r04, w07, w08 and w09 from docs/SHOWCASE-REVIEW.md, and a
  look at the home reef and Palm Ring from the boat in calm, fair and storm weather, at night and from under water (the
  surf should be faint from below); zero console errors on index.html (eloop); `tests/perf/hitch-path.mjs --check` (the
  surf's one shader program should compile behind the loading card); demo-check. The shaders were only compiled on Mesa
  here (they compile and link), not drawn.
- Not covered yet: the cays' spur-and-groove reefs and the reef sites that are neither fringing nor barrier get no
  breakers; a mangrove or very gentle shore may still show beach bores where the seabed rises steeply enough; the swash
  ribbons in shore.js keep their own timing (not tied to the bores).

## Controller support and key rebinding (wip/p9-controls, wave 3 workstream, 14 December 2026)
- Every module reads keys through controls-settings.js (`isAction(e, id)`, `held(set, id)`, `tokensFor`); index.html's
  held-key sets hold action tokens. A key a panel keeps for itself is marked `// key-ok` at the end of its line.
  tests/ui/keys-lint.mjs fails on any new raw read of a default key, and on any module that no longer parses.
- Hold or toggle (Settings, Keys) for sprint, dive, the bilge pump and aim. A toggle key pressed inside a panel does not
  latch. Known: Shift and right Shift latch separately, and Shift+Q (mend) also toggles sprint when sprint is on toggle.
- Controllers (gamepad.js, standard-layout pads only): layout in its LAYOUT table and in Settings, Controller; LB is a
  second layer; LB with the right stick zooms; menus by D-pad or left stick, A, B, LB/RB. The stick looks finer through
  binoculars and the wildlife camera; the mouse there is unchanged. Known limits: the town telescope and the whale-fall
  camera turn with the left stick only; text fields can't be typed with a pad; no rebinding of pad buttons yet; pads the
  browser does not map to the standard layout (some Firefox on Linux, some Bluetooth pads) are not used.
- Hints written with `kbd()` show the chosen key, or the pad button once a pad is in use, and update on screen.
- Browser checks owed on Colin's PC:
  - `node --import ./tests/zone/on-index.mjs tests/ui/keybinds-play.mjs` (rebinding and accessibility in the page).
  - With default keys: walk, sprint, swim and dive, sail (steer, trim, reef, anchor, oars, vane), fish, spear, camera,
    open and close every panel by its key and Esc. Nothing should feel different from main.
  - Rebind a few keys (interact, anchor, forward) and check the hints in prompts, the tool bar, the journal footer,
    the map title and the inventory change at once.
  - Hold or toggle: sprint, dive, pump and aim on toggle; open the bag while sprint is latched; Alt-Tab away and back.
  - A real controller (Xbox or PlayStation): move, look, jump, dive, use and aim with the triggers, tool cycling, LB
    layer, LB+right stick zoom, D-pad actions, the pause menu, Settings, the shipyard and market panels by D-pad and A/B,
    binoculars and the camera viewfinder, then put the pad down and use the mouse (the crosshair and click-to-capture
    should come back).
  - Larger text at 125 and 150 percent: journal pages and speech bubbles grow and still fit.
  - Town telescope with sensitivity at 50 and 200 percent and invert-Y on.
  - demo-check (no console errors, the loop and views) and the draw-call and triangle budget on the busiest views.

## Music, the mix and ambient sound (wip/p9-sound, 14 December 2026)
- Landed: the ten music cues of docs/drafts/phase9-music-sound.md (cues.js rules, music.js instruments), the six mix rules
  (mix.js), five new ambient beds (ambience.js: rain on the sail, the Gullhaven quay, reef surf, reef snaps and grunts, palms),
  the sound wire that feeds them from the game (soundwire.js, one hook line in index.html), and a recordings list with credits
  (recordings.js, docs/SOUND-CREDITS.md, a "Sound credits" fold under Settings > Sound). See docs/AUDIO.md, Phase 9.
- Checked without a browser: tests/audio/cues-node.mjs (every cue rule, the mix, each cue's instruments, the five old moods
  note for note against main, the ambience engine, the wire on a stand-in game, the hooks), tests/audio/recordings-node.mjs
  (every shipped recording has a credits entry with an allowed licence), tests-lint; sailing trace IDENTICAL.
- Browser checks owed on Colin's PC: a listen-through of all ten cues where they start (sail a steady breeze by day and by
  night, the storm warning, the quay by day, the tavern door after dusk, a festival night, a dive onto living reef and air
  running low, a Tavari ruin and an inscription, a big fish taking line and tiring, mooring at Driftwood Key), with the
  questions: does each cue sound like its tradition, are the new wind voices (fiddle, flute, clarinet, trombone, voices)
  pleasant or buzzy, is any cue too loud against the sea; the mix (glasses up, a villager speaking, the reel running, the
  storm warning); the five ambient beds (too loud or too constant? do the palms play where there are no palms?); every
  recorded animal call against its code-made one; `tests/audio/music.mjs` in a browser; `tests/zone/eloop.mjs` (zero console
  errors with the wire running); `tests/perf/views.mjs` (no draw calls or triangles change: audio only).
- Left for later: the sea songs are in the draft but nobody sings them yet (mix rule 6 is ready for it); rain on the sail does
  not know which sail or how taut it is; palms follow ground height, not the nearest tree; the frog and cricket level fix in
  docs/AUDIO.md is still owed for animals with no recording.
- No animal recordings shipped yet: Wikimedia Commons throttled every download (HTTP 429), most island bird recordings there
  are CC BY-SA (left out), and xeno-canto now needs an account. The laughing gull (CC BY 3.0) is checked and waiting; see
  docs/SOUND-CREDITS.md. Decided 14 December 2026: Colin chose to keep the code-made sounds and use no share-alike
  (CC BY-SA) recordings.

## Wayfinder milestones (wip/p9-wayfinder, 14 December 2026)
- Landed: the four draft milestones that are not star paths (docs/drafts/phase7-wayfinder.md section 4), earned once each in
  Wayfinder mode, saved as the game day in state.g.wayfind.miles (old saves load as before), each with its old fisher line, a
  toast and a line on the Wayfinder journal page ("Milestones: n of 4"). Pure rules in wayfinder.js (noteReading after each U
  reading, mileStep every half second); numbers in WAYFINDER.
  - Home by the sun: get 2 km off Driftwood Key, read a sun with a direction with U, then in a later reading see the Key,
    and sail her in to land (fast travel home does not count).
  - Swell under cloud: read the swell with U while cloud hides the sun (or the stars at night), keep it within 30 degrees
    of the same place on the hull for 1 km of way made under that cloud (20 s off it loses the line; reading again to check
    keeps the way made), then read the signs
    under an open sky and see land named.
  - Stack in the notch: Gullhaven had nothing to line up (no stack on the approach, and the skyline over the combe is a
    dome), so leadmarks.js adds a whitewashed daymark on the bay-head shingle and a white board with a black V on a 7 m post
    on the hill above the school, both on the harbour's centre line (clear water 7 m and deeper from 70 m off the beach out
    to 1.8 km). By day, come in on the line from up to 1.5 km, let the stack slide out from under the notch (one hint), bring
    it back and keep it there to within 250 m. The angle between them is what counts, as on a real leading line.
  - Two signs agree: at dusk, read birds flying home to the Lantern Cays while the cays are not in sight; within half a day
    read the cays themselves, or, after dark, their light. readSigns now names the light (two white flashes every ten
    seconds) once it is relit, from up to 9 km, less in fog.
- By day the sun is hidden only at cloud 0.85 and over (readSigns as it was), which comes with storm weather; at night
  cloud over the stars is enough. A co-op guest reads the host's lighthouse.
- Choices made where the design was open: progress inside a try lives in memory only (a load starts the try again); 2 km
  off the Key for "away"; 1 km for the swell; the light counts as the second sign; the leading marks are drawn within 4 km.
- Checked without a browser: tests/wayfinder/milestones-node.mjs (each milestone and its failures, the marks' sites against
  the real ground and Gullhaven's layout, the save), modes-node, paths-node, carvings-node, achievements unlocks,
  econ modes-test, tests-lint; sailing trace IDENTICAL.
- Browser checks owed on Colin's PC: sail into Gullhaven by day and look at the white stack and the notch board from 1.5 km,
  500 m and the quay (do they read as a leading line, does anything clip the street, the lamp or the school, do they sit on
  the ground); earn each milestone in Wayfinder mode (toast, fisher line, journal page); the Lantern Cays light line after
  dark once relit; tests/wayfinder/carvings-browser.mjs and tests/modes/modes-browser.mjs; tests/perf/views.mjs on the
  Gullhaven approach (two small meshes, about 320 triangles); demo-check and eloop (zero console errors).

## The ketch's tender (wip/p9-tender, 14 December 2026)

- Decided 14 December 2026: Colin chose a rowable tender (item 23 B). The drawn, upside-down tender on her deckhouse is gone;
  her tender is now the ship's boat the brigantine and the barque carry (`shipsboat.js`, `rig.shipsBoat` in `ketch.js`): the
  3.5 m dinghy right way up on two chocks on her foredeck, between the mainmast's fife rail and the windlass. At anchor, E
  by it lowers it over her port side and the player rows it (W and S, or the keys they chose); she stays at anchor as a
  model with her anchor light at night; back alongside and slow, E hoists it and the player is at her helm again. Saves keep
  it out; old saves and a new game have it aboard. Her lab counts from the tender within 300 m of her.
- Numbers: in `ketch.js` (`rig.shipsBoat` z 8.1, chocks at 7.15 and 8.90; the crew's boxes over it step with its
  bow and the deck, nested from its stern: half breadth 0.82 to z 8.9, 0.62 to 9.5, 0.35 to 9.95, so a walker at the bow
  can always step round it aft and can never slip through it). Measured gaps in node (`tests/fleet/ketch-tender.mjs`): mainmast 22 cm, its fife rail 11 cm, forehatch
  25 cm, windlass 21 cm, stays and shrouds over a metre. Her cost (`tests/decks/decks-node.mjs`): draw calls 21 to 23, shadow casters
  11 to 13 (the tender's hull and fittings are meshes of their own so they can leave the chocks), triangles near 35,254 to
  40,204 and far 25,748 to 30,762 (cap 56,000 and 32,000).
- New node checks: `tests/fleet/ketch-tender.mjs` (placing, gaps, lowering and hoisting, saves, rebound keys, her lab) and
  `tests/ship/big-clip-node.mjs` (the clip test's geometry for any boat in node; tier 9 shows the same two clashes as main,
  cockpit against smoker and the mainsail against the stays close-hauled, both from before).
- Same as the brig and barque: the ship's boat is for solo games only ("The ship's boat is for solo games for now.").
- Browser checks owed (Colin's PC): `tests/ship/clip.mjs` 9 (the ketch over every point of sail, with the tender aboard);
  `tests/perf/views.mjs` with the ketch near and far (draw calls and triangles under the 400 and 1.7 M budget);
  `tests/zone/eloop.mjs` (zero console errors); a play-through at anchor: walk round the tender on deck (the crew too),
  lower it, row ashore and back, hoist it, save and load with it out; look at it under the staysail and its sheet when
  sailing, and at the windlass when anchoring.

## The barque's journal and the straw hats (wip/p9-smallfixes, 14 December 2026)
- Colin's calls of 14 December 2026, items 19 and 20: move the barque's journal, fix the straw hats clipping the spear and rod.
- Landed, the journal (cabins.js, two hooks after the barque's spec, numbers in JOURNAL_NEAR): the barque's bookshelves are far
  forward of her cabin walk (walkZ1 1.0), so her journal now lies to port by the ladder (z 0.74), on the quilt's book with a
  bunk, on a book on the settee cushion without. The brig's journal (z 1.36 with a bunk, 1.58 without) was in range on paper
  but the stove and the chart always took E first: a shelf more than 0.3 x its reach past the walk's end is now read from the
  end of the walk on its own side (the brig, and the smack without a bunk, which moves 16 cm). Nothing else below changes.
- Landed, the hats (remote-players.js, the numbers in one line): a friend's drawn spear is held 9 cm out and 4 cm down (was
  7 and 3); while winding up the rod leans out 0.7 rad at full power (holdLean, was 0.4 x sin(0.85 pi c), only 0.18 rad at full
  power, where the rod is furthest back over the brim) and its grip moves out 3 cm, easing back in on the cast. Closest
  clearance now: the spear at full draw, 1.9 cm (storm's cap) and 2.0 cm (islander's straw hat); the rod 4.4 cm.
- Tests: tests/cabin/journal-node.mjs (new: E is the journal on part of every standing cabin's walk, by day and after dark,
  cabins.js spotNear()'s rule sampled every 2 cm in tests/cabin/e-share.mjs; the barque's book; every untouched cabin the same
  as with the hooks out), tests/own/own-node.mjs (the brig and barque with every piece of furniture set out still give E the
  journal), tests/coop/hold-node.mjs (draw at three quarters, wind-up at 0.25, 0.75 and 0.9 added; all pass).
- Found, not fixed: with the trophy shelf set out (the table is not needed), the classic, the smack and the junk never give E
  the journal (ownership.js planCabin's trophies spot and its shortened walk take it); the smack with a bunk gives it on only 2%
  of the walk after dark (the bunk's E); the smack without a bunk but with the table, 2.7%. hold-node works out the rod's line
  itself, as remote-players.js does, rather than running updateTools, so the lean's ease in and out is unmeasured mid-way; a
  rod put away mid wind-up keeps its lean and eases it out when next drawn. tests/cabin/e-share.mjs copies spotNear's rule.
- Browser checks owed on Colin's PC: below on the barque with and without a bunk, and on the brig, walk to the journal's spot
  and press E (tests/cabin/walk.mjs, the barque and the brig); look at the barque's book on the settee cushion; in co-op watch a
  friend in each hat (straw, wide straw, bandana, cap) draw the spear and wind the rod up to full power and cast, from beside and
  behind: no shaft through the brim, the rod's lean looks like a side wind-up, no jump on the cast; demo-check.

## Desktop app (wip/p9-desktop, 14 December 2026)
- Colin's call of 14 December 2026 (TECH.md section 15): the web game in Electron, Windows first. Started on his "Start the
  desktop work". docs/DESKTOP.md has how to run and build it, and the seams for the two follow-on tasks.
- Landed: desktop/ (Electron 45.7.0, electron-builder 26.18.0, both pinned): one sandboxed window on app://tidewright/, the
  game files served unchanged from resources/game, `npm run build:win` writes desktop/dist/win-unpacked (built here on Linux
  without the exe's icon and details: about 321 MB, Tidewright.exe, 256 game files in resources/game). menu.js: "Quit to desktop"
  on the title screen, only when window.tidewrightDesktop exists. The web link and build-publish.py are unchanged.
- Placeholders: the Steam app ID (desktop/steam.js STEAM_APP_ID = null) and APP_ID / DEPOT_ID in desktop/steam/app_build.vdf
  wait for Tidewright's Steamworks app; no icon.ico yet (desktop/build-resources/).
- Not built (follow-on tasks): saves as files with Steam Cloud, co-op through Steam invites, Steam achievements. No
  bundling or minifying: the modules load one by one from disk (TECH.md section 6 listed bundling as optional).
- Found, not fixed: closing the window mid-game loses play since the last autosave (also true on the web link: no save on
  close); belongs to the saves task. (Fixed by wip/p9-saves: the game saves on close, below.)
- Review notes for later (Fable, non-blocking): protocol.js reads whole files and has no Range support, fine while sounds/
  is empty but needed before long recordings or video; no CSP and no check of which frame sends an IPC message (one local
  window, no iframes today).
- Tests: tests/desktop/check.mjs (new, node only, all pass).
- Checks owed on Colin's PC (Windows, from the repo): `cd desktop`, `npm install`, `npm run build:win`, then run
  desktop/dist/win-unpacked/Tidewright.exe:
  - it opens maximized on the title screen with the title music, no menu bar, Tidewright in the taskbar; the exe has the
    Electron icon until an icon.ico is added;
  - New game to Set sail and five minutes of play: no red error text at the bottom left, and
    %APPDATA%\Tidewright\logs\tidewright.log has no `[page error]` lines (warnings are fine to note); its `start:` line shows
    `"software":false` and the GPU status;
  - frame rate against the browser on the same PC (TECH.md section 13 item 2): Medium and High at the home harbour helm with
    the brig, Gullhaven harbour, the home reef dive and mid-sea; the desktop app should match Chrome or beat it;
  - full screen: Settings button and F9 both enter and leave; the mouse camera (pointer lock) works in and out of full screen;
    Alt+Tab away and back;
  - a controller works as in Chrome (gamepad.js);
  - save, Quit to title, "Quit to desktop", start again: Continue shows the same day and coins; launching a second copy
    brings the open window forward instead;
  - `Tidewright.exe "--query=play=1"` skips the title; `Tidewright.exe --devtools` opens the developer tools;
  - the co-op code copy button (lobby) does not error (co-op itself plays solo until the Steam transport);
  - on a laptop with two GPUs, if available: the log's GPU line and the frame rate show the fast GPU in use.

## Saves as files with Steam Cloud (wip/p9-saves, 14 December 2026)
- Started on Colin's "Start the desktop work" (14 December 2026), after the Electron app was in main. docs/DESKTOP.md
  "Saves as files with Steam Cloud" has how it works and the Steam Auto-Cloud settings.
- Landed: save-store.js (new): the two save slots (normal, Creative) and the two photo albums (wildlife camera, bird poses) go
  through it. Web link: localStorage, unchanged. Desktop app: one file per save in %APPDATA%\Tidewright\saves
  (`tidewright.save.v1.json` and so on), read once at start, written in the background at most every 1.5 s, and before
  returning for a manual save, Quit and closing the window. desktop/saves.js (new): temp file then rename, the last 3 backups
  per save in saves\backups (one per 10 minutes of play, plus the first write of each run and every delete), only the game's
  own save names accepted. main.js answers eight saves:* channels, each only from the game window and only for those four save names; preload.js exposes
  window.tidewrightDesktop.saves.
- First run of the desktop app: saves already in the app's window storage move into files once (the old copies stay as a
  spare); if a save file is already there (Steam Cloud from another PC), the file wins and the window-storage save is kept as
  saves\backups\<name>.from-browser-storage.json. Settings, keys and volume stay per computer, in window storage.
- Save on close (web link and desktop): closing the tab or window, or Alt+F4, mid-game saves first (index.html, pagehide and
  beforeunload). Not on the title screen, so "Quit to title without saving" still discards; and only over the page's own
  save: if the stored save changed since the page loaded or wrote it (another tab, a test), or the page never loaded or
  started a game (?play links), it is left alone (state.saveOnClose).
- A save that fails says why ("the disk is full", "Windows refused access to the save folder ...") on the pause menu and,
  for a background write, as a toast (at most every 30 s).
- Fable review: two blocking finds fixed (a background batch could overwrite a newer manual save; save on close wiped
  saves that browser tests edit before a reload), plus the rename retries on Windows (antivirus, Steam), the main process
  accepting only the four save names, a failed manual save keeping the queued autosave, a synchronous delete at close and
  a per-save record of the first-run move. Second Fable review: nothing blocking; a failed background write is now kept for
  the next save or the close, a damaged move flag no longer stops the start, and Continue records both save slots for save
  on close (Creative may move a loaded game to its own slot). Left for later: a ?play test link still overwrites the real
  save at its first autosave (as before this work); backups cover only the last 3 runs or 30 minutes of play (a
  daily backup would reach further back).
- Placeholder still: the Steam app ID. Steam Auto-Cloud is set on the Steamworks site, not in code (DESKTOP.md lists the
  values), once Colin has the app.
- Tests: tests/desktop/saves.mjs (new, node only) and tests/desktop/check.mjs (runs it), tests/saves/saves-node.mjs as
  before.
- Checks owed on Colin's PC (Windows, from the repo; `cd desktop`, `npm install`, `npm run build:win`, run
  desktop/dist/win-unpacked/Tidewright.exe):
  - New game, play two minutes, Esc and Save: %APPDATA%\Tidewright\saves\tidewright.save.v1.json appears; Quit to
    desktop, start again: Continue shows the same day and coins;
  - play on for a minute after a save, move somewhere new, then close the window with the X (and once with Alt+F4):
    start again, Continue puts you where you were, not at the last autosave;
  - the same on the web link in Chrome: play, move, close the tab, open the page again, Continue resumes where you closed;
  - first-run move: if you ran the desktop app from wip/p9-desktop and saved there, start this build: Continue still shows
    that game (and the save file appears);
  - take a wildlife photo: tidewright.photos.v1.json appears and the album still shows it after a restart;
  - after 10+ minutes of play, saves\backups holds tidewright.save.v1.1.json;
  - start a Creative sandbox, save: tidewright.save.creative.v1.json, and "Continue the Creative sandbox" on the title;
  - make the saves folder read-only (Properties, Read-only, or deny write in Security), Save from the pause menu: a plain
    "could not be saved because ..." line shows; undo it;
  - %APPDATA%\Tidewright\logs\tidewright.log has a `saves` path on its start line and no `[saves] ... failed` lines;
  - browser test suites that reload a page (tests/saves/saves-browser.mjs, demo-check): still pass with save on close.
- Later, once the Steam app exists: set Auto-Cloud as DESKTOP.md says, then play on one PC, quit, start on a second PC (or
  after deleting the local saves folder): Steam brings the save back.

## Steam co-op (wip/p9-steamcoop, 14 December 2026)
- Colin's call of 14 December 2026 (TECH.md section 15): co-op on Steam through lobbies and friend invites only, no paid
  server; the web link keeps the claude.ai room. Started on his "Start the desktop work". docs/DESKTOP.md "Co-op on Steam".
- Landed: steamworks.js 0.4.0 (pinned, Windows native files unpacked from app.asar); desktop/steam.js co-op controller
  (friends-only lobby for 4 tagged with the game, room and co-op version; invites and Join Game, also when Steam starts the
  game with `+connect_lobby`; P2P messages only from lobby-mates); `steam:*` channels in ipc.js, main.js and preload.js; a
  Steam backend in net-transport.js with the same presence rules as the claude.ai room; lobby-ui.js shows "Invite Steam
  friends" instead of the code and explains invites on the Join screen. net.js's contract and the web co-op are unchanged.
- Placeholder: the Steam app ID is still `null`, so the packaged game plays solo until Colin supplies Tidewright's real app
  ID. Dev runs can use Valve's test app with `npm start -- --steam-test-app` (never shipped).
- On Steam a game can only be joined by invite or Join Game: friends-only lobbies cannot be searched by a typed code.
- Review notes for later (Fable, non-blocking): lobbies are friends-only, so friends of any member can also use Join Game
  (Private would stop that but lose joining from the friends list); "Invite Steam friends" gives no hint when the overlay is
  off; a Steam join slower than 6 seconds shows the web's "no game with that code" wording; Steam starts before the
  single-instance check, so a second launch briefly starts Steam before quitting; desktop:quit and desktop:info (from the
  desktop task) do not check which page sent them; a command-line invite joins the Steam lobby (not the game) before the
  player answers the question, so only the game join waits for their yes.
- Tests: tests/desktop/steam-coop.mjs (new, node only: the real controller, Steam backend and net.js against a fake Steam),
  tests/desktop/check.mjs (two new checks); `npm run check` in desktop/ runs both. All pass.
- Checks owed on Colin's PC (two Windows PCs, two Steam accounts that are friends, Steam running on both; from the repo
  `cd desktop`, `npm install`, then `npm start -- --steam-test-app` on both until the real app ID is in):
  - the log (%APPDATA%\Tidewright\logs\tidewright.log) has a `steam: running as app 480 (Valve test app)` line;
  - Shift+Tab opens the Steam overlay over the game; frame rate against a run without `--steam-test-app` at the home
    harbour helm (the overlay switches Chromium to an in-process GPU, so watch for a drop or stutter);
  - PC 1: Co-op, Host: the screen shows "Hosting on Steam" and "Invite Steam friends"; the button opens Steam's invite
    dialog; invite PC 2's account;
  - PC 2, game running: accept the invite; it joins straight away with its saved name and colours; both see each other sail,
    dive and crew a boat as on the web link; the player list and requests work;
  - PC 2: also try Join Game on the host's name in the Steam friends list;
  - PC 2, game closed: accept an invite (with the test app Steam starts Spacewar instead, so try this once the real app ID is
    in): Tidewright starts and asks "Join your friend's game?"; Join joins, No thanks goes back to the co-op menu;
  - PC 2 already hosting or in another game: a new invite is refused with a note, nothing breaks;
  - Leave on PC 2 and Stop hosting on PC 1: the other side sees them go within a few seconds; quit PC 2's game mid-session:
    PC 1 sees them go within about 6 seconds;
  - the Join screen on Steam explains invites instead of asking for a code;
  - after the real app ID is in: `npm run build:win`, run the exe directly (Steam restarts it through Steam) and repeat a
    host and join with the packaged build, which loads steamworks.js from resources/app.asar.unpacked;
  - the web link's co-op in Chrome is unchanged (tests/net/net-e2e.mjs and demo-check's co-op checks).

## Closed beta (wip/p9-beta, wave 5, 14 December 2026)
- Started on Colin's "Start wave 5". ROADMAP Phase 9's closed beta: a beta build, a short feedback form, a task per reported
  bug, and the Steam page drafts. docs/BETA.md, docs/STEAM-PAGE.md, docs/STEAM-ART.md.
- Landed: beta-rules.js (one version, `0.9.4-beta.1`, the channel, the report builder, the error log, scrubbing of paths,
  links and e-mail addresses, the GitHub issue link); beta.js (the bottom-centre "Tidewright beta 0.9.4" label, hidden with
  H and in photo mode; the error log from page load; a one-line notice on the first uncaught error of a run; the Send
  feedback panel on the title screen and pause menu with a preview of exactly what the report holds, Copy, Save as a file
  and, once a destination is set, Send report); the page title "Tidewright · Closed beta 0.9.4"; desktop/reports.js and
  the `reports:*` channels (reports saved to %APPDATA%\Tidewright\reports, the last 60 log lines with the user folder
  hidden); the desktop version 0.9.4-beta.1; the crash dialog asks for feedback after the restart.
- Placeholders for Colin: the beta reports repository (named, off until he makes it: see the last point below); the real
  Steam app ID; the game icon; the Steam page's
  minimum system requirements (wait on the weak-machine run), Early Access length and price.
- Not done (waits on Colin's yes): sending the build or the link to testers, publishing anything, anything on Steam.
- Found, not fixed: build-publish.py adds the `claude:viewport-fit-sides` meta by replacing `<title>Tidewright Sea Demo</title>`,
  which no longer matches the page title (it was "Tidewright · Demo 9.3" before this branch), so the publish copy has gone
  without that meta for a while. Make the replace match any title if the meta is still wanted.
- Fable review: one blocking find, fixed before merge: the desktop log tail could carry co-op room codes and Steam IDs
  (steam.js logs them); reports now show `tw-****` and `[id]`, and a user folder with a space at the end of a line or in
  JSON-escaped form is hidden too. The fps key no longer toggles while typing in the panel. Notes for later (non-blocking):
  scrubbing misses UNC paths, /root and install folders outside the user folder (main.js logs GAME_ROOT); only keydown is
  swallowed while the panel is open (keyups reach the game, harmless today); any uncaught error on the web link, browser
  extensions included, shows the one-time notice; Tab can leave the panel (no focus trap); check.mjs finds the
  fromGameFrame guards by matching main.js's text, so a reformat fails it.
- Tests: tests/beta/beta-node.mjs (new, node only), also run by tests/desktop/check.mjs, which now checks the report
  channels and that the desktop version equals the game's. All pass, with steam-coop.mjs and tests/ui/keys-lint.mjs.
- Checks owed on Colin's PC:
  - web link (`python3 -m http.server 8000`, Chrome): the tab reads "Tidewright · Closed beta 0.9.4"; "Tidewright beta
    0.9.4" sits small at the bottom centre over the game, and goes with H and in photo mode;
  - Send feedback on the title screen and in the pause menu (Esc): typing in the boxes does not steer the boat, open the
    map or toggle anything; Enter in the first box moves to the second; Escape closes the panel back to the menu;
  - "See exactly what the report holds" shows the version, browser, graphics card name, settings, frame rate, where you
    are and the boat; turning "Include game details" off leaves only the version line;
  - Copy report pastes the whole report into Notepad; Save as a file downloads tidewright-report-<date>-<time>.txt;
  - desktop app (`cd desktop`, `npm start`): Save as a file writes the report into %APPDATA%\Tidewright\reports and opens
    that folder; the report's "Desktop log" part shows `~` instead of the Windows user folder;
  - in the browser console run `setTimeout(() => { throw new Error('beta test') })`: the line "Something went wrong in
    the game…" shows once, and the next report lists the error under "Errors this run";
  - the panel with a controller (stick or d-pad and A move through it; B closes it), if the controller code reaches it;
  - `npm run build:win`: Tidewright.exe, Properties, Details shows version 0.9.4-beta.1;
  - eloop and demo-check still show no console errors.
- Reports destination (14 December 2026, Colin: "Private GitHub repo"): `BETA_REPO` in beta-rules.js names
  colinduke2-byte/tidewright-beta with `ready: false`; docs/beta-repo/ holds the issue templates and the setup steps.
  Checks owed once Colin has made the repository and set `ready: true`:
  - Send report shows in the feedback panel; pressing it opens GitHub's new-issue page in the browser with the "Report
    from the game" template, the title, the labels and the whole report filled in; Submit makes the issue;
  - a long report from the desktop app (many errors) still opens, with the desktop log left out of the link;
  - a tester account invited as a collaborator can do the same; the labels stick;
  - New issue on GitHub offers "Something is wrong" and "An idea or a wish".
- Getting the build to testers (14 December 2026, Colin: "Desktop zip and web link when the game is done"): testers get
  both a zip of desktop/dist/win-unpacked and the web link, but only once Colin says the game is done. Until then nothing
  goes to testers. Order: Colin makes the tidewright-beta repository and sets `BETA_REPO.ready` (docs/beta-repo/README.md),
  then, on his word, a fresh build, the zip and the link go to the invited testers.

## Small fixes (wip/p9-small2, 14 December 2026)
- Done: thornback skate is release only in fight.js (as journal.js says); the spear ignores fish only the hand net takes (fight.js handNetOnly, player.js targetsNear); Gullhaven's pebbles and rocks are seated on the terrain (islands-extra/gullhaven.js seatProps, plus dropOverCuts), and float-node now checks Gullhaven (its sea arches are left out, their middle is open air); the trophies' band no longer covers the journal and the shortened walk still reaches it (ownership.js planCabin; own-node checks every standing cabin); a spout throw says "A waterspout knocked her down"; a guest who drops to solo loses the host's spout; two held warnings no longer take turns (rogue.js holdsScreen); the tug keeps its own place ahead of her bow while she swings; the tow says when the anchorage is too tight for her, not "Sail clear first". Node check: tests/wx/small-fixes-node.mjs.
- Left: traders are not moved by a spout (needs traders.js and the weather's spouts wired together); season weighting (a design call); forcing calm still removes a live spout in one frame. The tug change is read, not run (tests/fleet/barque-tow.mjs is a browser test).

## Sails drawn as one mesh (wip/p9-calls, 15 December 2026)
- Why: `tests/perf/views.mjs demo-check-yard3full --query=yard=3full` had home-helm over the 400 draw call budget (402 and 404).
  The fully rigged three-master's nine sails (three gaff mains, three topsails, three headsails) were a draw call each in the
  main pass, the shadow map and the water's mirror: 27 calls.
- Done: ship.js makeSailBatch / syncSailBatch. refitBoatModel gives every boat with more than one sail one batch mesh
  (`ship-sails`, `model.sailBatch`) that draws all of them. Each sail stays its own mesh, shaped, reefed, furled and hidden as
  before, but on no layer; just before the batch is drawn in a pass (onBeforeRender, onBeforeShadow) it copies each sail's
  cloth into its buffers in the boat's frame (a hidden sail becomes one point, its reef points' ribbons only while drawn).
  The per-sail uniforms ride along as vertex attributes; the cloth shader is the same text (SAIL_FRAG_GLSL), so damage.js
  still patches it. The square sails of the brigantine and the barque are already one mesh and stay as they were.
- Result, home-helm with yard=3full: 404 calls (main 318, shadow 59, mirror 25) before, 381 (main 311, shadow 51, mirror 17)
  after; 1.414 M triangles before and 1.418 M after. Every boat with n sails has n - 1 fewer calls in each pass
  (tests/decks/decks-node.mjs DRAWS updated down, its count skips meshes on no layer). Same-frame screenshots with the sails
  drawn one by one and by the batch differ in 8 pixels, by at most 10 levels of 255.
- Tests: new `tests/ship/sailbatch-node.mjs`; rigdraws.mjs and auditcost.mjs count only meshes on a layer.
- Left: the town's two stand-in traders (town.js, trader-boat.js) cost 5 calls each in the main pass and the mirror (20 at
  home); their sails swing on pivots, so merging them needs the same kind of copy. Not done here.
- Check owed on Colin's PC: the full `tests/perf/views.mjs demo-check-yard3full --query=yard=3full` run; sail damage
  (tears, wear) still shows on the sails of a bigger boat; the sails fading when the camera comes close.
- Review fixes (wip/p9-sailbatch2, 15 December 2026):
  - The sail emblem and number were not drawn on any boat with more than one sail: flags.js hooked the mainsail's own
    material, which is on no layer. It now hooks the batch's material (its own program key) and paints the badge only where
    aSailMain is 1, the mainsail's vertices (ship.js markSailBatchMain). A boat with one sail is as before.
  - The copy ran in onBeforeRender and onBeforeShadow, but three r160 uploads a mesh's buffers before those hooks, so it
    reached the screen a frame late (and a frame missing after a refit). syncSailBatch now runs once a frame at the end of
    drawExtraRig (which every driver of a refitted model calls after shaping its sails: shipyard.js, traders.js
    driveNear, shipsboat.js) and once at the end of refitBoatModel; the render hooks are gone. The batch is hidden when
    every sail is, and nothing is uploaded when nothing moved.
  - The headsails come last in the batch, then the topsails before them, the sails on the masts first: the order three
    sorted them in from the camera aft of her, which is how the faded rig blends. The batch takes no raycasts.
  - Interface: makeSailBatch(sails, LOOK) and syncSailBatch(mesh) keep their arguments. Changed: the batch no longer syncs
    itself when drawn, so a model that is not driven through drawExtraRig must call syncSailBatch after shaping its sails;
    syncSailBatch returns whether anything changed and sets the batch's visible; new markSailBatchMain(mesh, sail).
  - home-helm yard=3full still 381 calls (main 311, shadow 51, mirror 17).

## Spear test picks a spearable fish (wip/p9-spearfix, 15 December 2026)
- tests/dive/spear-main.mjs picked the first bony fish, which could be an aquarium fish that only the hand net takes. Since c66f55b the spear ignores those, so the crosshair never locked. The test now skips `handNetOnly` species. The game was right; nothing in the check was loosened.

## Dive light check measured the HUD (wip/p9-lightfix, 15 December 2026)
- tests/dive/divelight.mjs "deep night, from behind" failed on main (p99 step 0.0338 against 0.03). The beam had not changed: the same view on d83a49c and on main gives mean 0.026 and, with the HUD hidden, a p99 step of 0.0164 / 0.0167. The measured region (x 240 to 1040, y 190 to 490) also holds the boat edge marker ("Boat · 85 m") and the season toast, whose letters are hard edges; they put the step at 0.028 on d83a49c and 0.029 to 0.034 on main, right at the threshold, so any HUD text tipped it.
- The check now hides the HUD (body.tw-nohud) while it measures the beam. The threshold (0.03) and the "beam shows" mean (0.004) are unchanged. Sea colour passes (295546d, 1ee007c) did not change the beam.

## Phase 11 build plan (wip/p11-design, 15 December 2026)
- docs/PHASE11.md: region packages (the home sea as region 0, unchanged), the region loader on one shared frame budget,
  a moving origin in 4096 m steps (sailing trace still IDENTICAL), the open-sea voyage with passage mode, the world chart,
  co-op in one region per session, save version 2, the WebGPU spike, and four waves of tasks.
- Open for Colin: the fleet rule, fast travel between regions, the passage speed, and where Phase 12 sits on the chart.
- Revised after a review against the code (15 December 2026): save v3 on Phase 10's ladder (Phase 10 merges first), co-op converts every world-metre key, region gating of the hidden home, more shift-table rows, wave-noise and ledger fixes; see "Review changes" at the end of docs/PHASE11.md.

## Music key check and the tool bar height (wip/p9-musichud, 15 December 2026)
- tests/audio/music.mjs counted every logged event as a note, including the hand percussion the Phase 9 cues log (drum, sticks, clap, triangle, rasp: no scale degree). That gave the "out of key" counts for fair, squall, quay, tavern, ruins, bigfish and festival. The check now holds only pitched voices (strings, pads, fiddle, flute, clarinet, trombone, voice, chorus, rumba) to the mood's key; the count of zero is unchanged. No cue changes key: each has one mode.
- The tavern cue ran at -19.1 dBFS RMS; its bus trim went from 0.29 to 0.23 (measured -21.0 dBFS; a first try at 0.25 gave -20.3, too close to the ceiling).
- The 296 px tool bar got a third slot (camera, 3716618) and "Not bought yet" wrapped, making the bar 75 px tall instead of 60, so it overlapped the gear row (-7 px). hud.js now fixes each slot at 48 px, one line, 10.5 px sub-text. Not checked: touch layout (the rule is in the min-width 981 block).

## Demo-check: yard smoke judge and custom.mjs panel race
- yard smoke judge now derives the expected tier runs (bare and full, per boat) from the boat table: smoke.mjs prints `{"boats":N}` first. The name no longer says tiers 0-5 (smoke.mjs has covered every tier since the dinghy and skiff were appended).
- tests/yard/custom.mjs panel checks run with the sim frozen so a boat still carrying way cannot sail 6 m from where the shipyard opened (which closes it) during a slow screenshot.


## Oars and sweeps clear again (wip/p9-oars, 15 December 2026)
- tests/row/clear.mjs passed on every boat at 653c7c3 and failed on main on tiers 1, 2, 3, 4, 6 and 8. Causes: 17852c6 (helm
  seats) put the dinghy's cushion where her shipped oars lie and the seat board in the bigger boats' helm looms; b084c73 (freeboard
  and sheer) raised the keelboats' cap rails, bulwarks, lifelines and fenders, but rowing.js kept the oarlocks at the old rail
  height (git bisect on tier 1 names b084c73; tiers 2, 3 and 6 go from 4, 85 and 26 contacts to 133, 176 and 28 there); 2c3d642
  (catamaran rebuild) put a cabin trunk and cleats under the forward pair's looms (station 2.57: 0 contacts before, 1052 after).
- Fixes: ship.js deck.cap (the cap rail's top along her side) and rowing.js stands each lock on it where the bulwark has grown
  above the old lock height (the shipped oar keeps its old height); a shipped oar is lifted over the cutter's raised lifelines;
  the cutter's aft fender hangs at -0.85 (fenderAft); the schooner's helm pair sits 0.15 aft of its station (helm) and her
  forward pair at 5.35, aft of the foremast's shroud feet; the catamaran's forward pair at -0.35, aft of the trunks; the
  dinghy's stowed oars rest on the helm cushion and the centre thwart, sloping down forward (stow.dip). No tolerance changed.

## Water seam and seabed lines checks (wip/p9-waterfix, 15 December 2026)
- Why: `tests/water/seam.mjs` and `tests/water/seabed-lines.mjs` failed on main. Bisected with one browser at a time
  (probes of the two checks; the home reef work of 14 December changed neither result):
  - seam, "seabed alone": broke at 573e5d6 (5 December, the water refracts). Under refracting water the seabed is drawn
    bare and the water tints it, but shared.js still laid the drop-off veil's deep tint on it: a navy wedge on bare sand
    seen alone, and in the game a band along the home reef wall about a tenth darker than the water round it.
  - seam, "with the sea surface": broke at 024c2f7 (8 December, merged in eec56d9, "no hard teal-to-blue line at a shelf
    edge"). The refracting water follows the blurred depth at a step, so the game's look has no seam left for the veil.
  - seabed lines, overhead views: broke at 8bedfe1 (9 December, sea colour pass: red lost fast, the sunbeam's way down
    counted). The water takes about half of the Anchor field everywhere; from above it still shows 7 to 9 times as
    strongly as from the helm, as before the pass (8 to 9 times).
- Done: shared.js lays the veil on the seabed only while the water does not refract (the see-through fallback). The seam
  test runs its veil checks on see-through water (`post.refract = false`), measured within 20 rows of the wall with foam
  left out, and adds two checks for refracting water (the wall line under 75% of the see-through line without the veil;
  the veil not laid on twice). The seabed lines overhead check is at least 5 times the helm view at the same hour (and
  above the helm's own limit) instead of the fixed 60000 and 30000.
- Shots: the scratchpad's p9water folder (before: main-*, after: after-*; the bisect probes by commit).
- Check owed on Colin's PC: the home reef wall from the helm at noon and dusk (the darker band along the wall is gone).
- Left: the overhead view from 25 m shows little of the 15 m seabed besides the surface's own bands; that is the sea
  colour pass's look, not changed here.

## Sweeps clear on the ketch and the yacht (wip/p9-ketchoars, 15 December 2026)
- tests/row/clear.mjs ran tiers 0 to 8 only. Tier 9 (the ketch) had 107 contacts: 5cc40fd put her tender, the ship's boat, right
  way up on chocks with its transom at z 6.3 (the old flat tender started at 6.6), and her forward pair's handles (station 7.1)
  came back into that transom at the finish. Her forward pair now rows at 6.6, between the main's shrouds and the tender
  (stations 6.5 to 6.6 clear both; 6.4 hits the shrouds, 6.8 the tender).
- Tier 10 (the racing yacht) passed alone but failed in the full run: from her low rail her helm pair's handles come back low on
  the recovery, and as she rolls on the swell they touched the front of the helm seat (0 to 8 cm from it, depending on the sea's
  phase). rowing.js now reads the helm pair's station from ROW_TIERS z[0] (every other boat keeps -1.43, bit for bit), and the
  yacht's is -1.1: 12 to 20 cm from the seat in every phase tried. Her helmsman still holds both looms.
- Tiers 12 and 13 (brigantine, barque) have no sweeps by design (pairs 0, "too big to row"). clear.mjs with no tiers now runs
  every ROW_TIERS entry that ships oars (0 to 11), so demo-check's "oars and sweeps clear (every boat)" covers them all.
  No tolerance changed.

## Phase 10 wave 1: ready for Steam (wip/p10-steamready, 14 December 2026)
Built and tested in node (no browser, no real Steam):
- **Achievements and stats on Steam**: `achievements-steam.js` (50 API names `TW_<ID>`, 11 stats), the `steam:achievement`, `steam:stat` and
  `steam:presence` channels, `desktop/steam.js` controller calls. Colin's list to enter: docs/STEAM-ACHIEVEMENTS.md.
- **Rich presence**: `steam-presence.js`, at most every 5 s, only on change.
- **Saves**: SAVE_VERSION 2 and `save-migrate.js` (0 -> 1 -> 2), a copy of an older save as it was before its migration, rolling
  backups of the last three saves in browser storage (desktop already had them), fixtures of every older shape in
  tests/saves/fixtures/history/. The newer-version fixture was changed from 2 to 3 (it must stay "newer than the game").
- **Steam not running**: one line at the top of the page in the desktop app (shows only once an app ID is set).
- Tests: tests/steam/achievements-steam.mjs, tests/steam/presence.mjs, tests/desktop/steam-achievements.mjs, tests/saves/migrate-node.mjs.
Owed on Colin's PC: everything in "To check on your PC" in docs/STEAM-ACHIEVEMENTS.md. The pinned steamworks.js 0.4.0 call names
(`achievement.activate`, `stats.setInt`/`store`, the rich-presence setter) are from memory of its API, not run: each is looked up
defensively and logged once if missing.
Left out of this brief (PHASE10.md wave 1, item 3): the graphics preset from a first-launch benchmark, and pausing when the window loses focus.
- Review round (15 December 2026): stats never lowered, only the normal game counts, presence also while paused, name allowlist (`desktop/steam-names.js`, kept equal to `achievements-steam.js` by a test), backups freed oldest first, versions that are not whole numbers refused. **Not done:** a "Restore a backup" entry on the load menu (`saveStore.backups(key)` returns the three texts, newest first; the menu still needs a list and a confirm step).

## Phase 10 loose ends (wip/p10-looseends, 15 December 2026)
Branch holds the two saves commits of wip/p10-steamready (cherry-picked onto main), then:
- **Restore a backup** (title screen, shown when there is a backup): lists each kept backup with its date and in-game day, asks to confirm, then
  loads it; the current save becomes the newest backup first. `backup-restore.js`, `menu.js` (views `restore`, `confirm-restore`),
  `save-store.js` (`backupList`, `restoreBackup`; every save is now stamped with `savedAt` (state.js save; the date shown), older ones show "date not kept"), desktop bridge `saves.backups` / `saves.restoreBackup` (ipc `saves:backups`, `saves:restore`).
  Test: tests/saves/restore-node.mjs. The menu view itself is not driven by a test (no browser run).
- **Hired hands at the barque's Fore** (`m3`): `MAST_JOBS` (crew.js) and `MAST_STATIONS` (roster.js). Hired hands only: the co-op seats (`SEATS`)
  still stop at `m2`, so a co-op crewmate cannot take `m3` (that needs a wire change). Check: tests/gear/rules-node.mjs.
- **Co-op test page**: `index-crew.html` is now made from `index.html` at test time (tests/crew/lib.mjs `crewPage()`), so it cannot go stale.
- **Traders and waterspouts**: traders.js `spoutAvoid` / `liveSpouts`, `SAIL.spout*`; a ship bears away from a live spout's predicted track
  (120 s ahead, 320 m clearance). Ships lying off a port do not move for one. Check: tests/traders/spouts.mjs.

## Controller and helper gaps (wip/p10-padgaps, Phase 10 wave 2, 15 December 2026)
- Rebinding controller buttons: Settings, Controller now lists every action with its button (the three hands, then the key actions
  but not the move keys). Click one, press the new button (hold LB for the second set); Esc cancels. An action moved onto a taken
  button swaps with it (the other takes the button the first left, or goes unbound if it had none). LB, the sticks and the menu
  buttons are fixed, and the pause menu cannot lose its button. Saved in localStorage `tidewright.padbinds.v1` (only the changed
  slots), hints on screen follow it (padbinds.js, gamepad.js).
- Photo mode on a controller: while it is open the pad flies the free camera: left stick moves, right stick looks, RT rises and LT
  sinks (analogue), LB faster, D-pad up and down zoom, X focuses, Y hides the panel, A saves the picture, B or Menu leaves
  (photomode-rules.js padPhotoFrame, photomode.js pad). A button held when it opened does not fire. The carried camera (photocam.js)
  already worked with a pad (right stick looks, RT takes the picture, LT lowers); it is unchanged. Photo mode opens from the pause
  menu, or from a button if the player gives "Photo mode" one in Settings.
- Typing with a controller: A on a text field opens a letter picker (padtext.js): D-pad moves, A types, X or LB deletes, RB a space,
  Y capitals, B cancels, Done keeps it. It covers the boat name (shipyard), the pet name, the co-op name and game code, and the
  feedback box. There is no character name field in the game.
- Easier fish fights now ease spear-line fights too (fight.js spearEase, read in spear.js kit.fight): the fish tires in 75% of the
  time, a taut line tows you 1/1.2 as hard, a barb tears free less often (tear point times 0.6) and a monster must stay taut 1.3 times
  as long. Fly fishing already shared the rod fight. With the helper off every factor is 1.
- The Dive gear page's "Breath now" reads player.breathSeconds (the longer-breath helper wraps it), so it shows the helped time.
- Tests: tests/ui/padgaps.mjs (node: binding table, saving, mapper with custom layout, capture, photo frame, letter picker, spear
  ease, breath). tests/ui/padgaps-play.mjs (one browser run with a made-up pad: rebind, fly photo mode, type a name; all pass).
- Known: tests/photo/mode-rules.mjs fails on main already (its index.html step regex expects photoMode.step as the first line of
  step(), but gamepad.update comes first); not changed here. Real pads (Xbox, PlayStation) and a real spear-line fight are for Colin's PC.

## Store material and early access (wip/p10-store, Phase 10 waves 3 and 4 and two wave 1 leftovers, 15 December 2026)
- Done:
  - tests/store/shots.mjs: seven store shots (boats under sail, reef dive, night sky, Gullhaven at dusk, the barque at anchor, the
    brigantine, photo mode), set through `__tw`, HUD hidden. Quick check at 640 x 360 in software; `FULL=1` for 1920 x 1080 on Colin's PC
    (`SIZE=3840x2160` for 4K). How to run it on the PC is in docs/STEAM-ART.md.
  - Trailer mode, hidden `?trailer=1` (trailer.js, trailer-rules.js): six eased camera moves in a data table, the display hidden, looping,
    Esc stops, Enter restarts. Nothing runs without the option; the normal camera is untouched.
  - "What's new" (whatsnew.js notes table, whatsnew-ui.js panel, keyed to VERSION in beta-rules.js): shown once per version after the
    title screen, and from the title and pause menus. Stops the game while open, solo only. Automated browsers get it only with `?whatsnew=1`.
  - docs/EARLY-ACCESS.md: the first three updates (settling in, the ship of the line, beyond the horizon).
  - First launch: the graphics preset from a 3 second benchmark behind a card (bench.js, bench-rules.js; settings.js got `firstLaunch` and
    `setPreset`). Pause on lost window focus, solo only (focuspause.js, focuspause-rules.js).
- Tests: tests/store/store-node.mjs (node: the notes once per version, the preset from frame times, pause only when solo, the trailer table
  and its smoothness, the shot list against the art doc) and tests/store/panel-browser.mjs (one short browser check).
- Left, and checks for Colin's PC:
  - the shots are framed from a software run at 640 x 360; look at the 1920 x 1080 pictures and adjust the camera numbers in `SHOTS`;
  - the benchmark ladder (bench-rules.js `LADDER`) is a first guess from frame times, not measured on real cards: the frame time is
    capped by the display's refresh (a 60 Hz screen never shows less than 16.7 ms), so Ultra is only picked on a high-refresh display;
    check what a real PC picks, on a first launch (clear the `tidewright.graphics.v1` setting to repeat it);
  - pause on blur: the Esc rule's busy states (fishing, fly rod, a charged throw) are left alone, so a window switch mid-cast does not
    pause; in Electron check that clicking another window pauses and clicking back leaves the pause menu up;
  - trailer mode has no underwater moves; OBS recording is untried here;
  - the "What's new" text is a draft of what the beta holds; Colin to edit it before testers get it.

## Co-op sail sync and a friend's spearfishing gear (wip/p10-coopsync, 15 December 2026)
- Per-sail sync was already on main (crew.js, commit a251f01): the host sends every sail group's sheet and reef (`sp`) and the
  apparent wind (`aw`, `as`), so a guest draws every boom, headsail and square yard as the host has them; hoist and anchor carry
  the furl. It covers the brigantine and the barque too (up to 4 groups). The gap was the barque's fourth mast: its station `m3`
  (the Fore) was listed and offered but missing from the seats, so taking it said "This boat has no place for that now". It is
  a seat now (crew.js, achievements.js). tests/crew/ships.mjs checks both square-riggers.
- A friend's spearfishing float and stringer show in co-op (remote-players.js): presence `a.fl` (the float's x, z and the
  line's end, only while a big fish runs with the float) and `a.sf` (up to 4 fish: species id and drawn length in cm). About
  35 and 55 bytes. tests/coop/float-stringer.mjs.
- Still open: hired hands (roster.js MAST_STATIONS, crew.js MAST_JOBS) cannot be put at the barque's fore; a friend's float does
  not dip with the line's tension (the guest has no tension for it); tests/crew/coop.mjs and realnet.mjs need index-crew.html,
  which was never committed.


## Trader ships drawn as one mesh (wip/p10-tradercalls, 15 December 2026)
- Why: the town's two stand-in ketches (town.js, trader-boat.js buildTrader) were five meshes each (hull, two sails with their
  booms, the jib, the lamps): 20 draw calls at home-helm in the main pass and the mirror. Their sails swing on pivots. The far
  trading ships (buildFarTrader, traders.js) were three meshes: hull, sails (flipped with scale.x for the tack), lights.
- Done: trader-boat.js swingBatch / swingSync. The hull, fittings, masts, sails and booms are one vertex-coloured mesh (same
  material, isle solid2). Each pivot stays an empty Group that is swung, flipped and hidden as before; swingSync copies a part
  into the batch only when its pivot changed, turning the winding on a mirrored pivot so the cloth is lit on the same side. It
  runs from the update path (trimTrader; traders.js after the far sails' tack and hoist; rescues.js after hiding the sails) and
  once after building, never from a render hook. The bounding sphere holds every swing; the batch has no raycast. The lamps
  stay their own mesh (an unlit material whose colour follows the night).
- Result: home-helm 356 calls (main 281, mirror 18) before, 344 (main 275, mirror 12) after; the town ketches 20 calls to 8.
  tests/traders/perf.mjs, ships' own calls: mid-sea 64 to 52 (view 323 to 311), at night 70 to 58 (337 to 324), Gullhaven
  harbour 64 to 52 (304 to 295). Triangles unchanged. Screenshots before and after (two ketches on opposite tacks and a far
  ship) match.
- Note: at home-helm the town ketches only show until traders.js has loaded (it puts them away); views.mjs measures before
  that, so the in-game saving at home is mostly in the first seconds and in the far ships everywhere.
- Tests: new tests/traders/swing-node.mjs. tests/traders/rules.mjs now expects two meshes per far model (was three): the
  hull and sails are one mesh by design; the other conditions are unchanged.

## Closed beta 0.9.4 published (artifact version 26, 15 December 2026)
- The Phase 9 demo went out as artifact version 26, "Closed beta 0.9.4", built from main at 8308406. It holds the Phase 9
  merges listed above: the sail batch with the emblems and numbers painted on it again (wip/p9-calls, wip/p9-sailbatch2),
  the music key check and the tool bar height (wip/p9-musichud), oars and sweeps clear on every boat that rows
  (wip/p9-oars, wip/p9-ketchoars), the water seam and seabed lines checks (wip/p9-waterfix), and the yard checks
  (the smoke judge counts tiers from the boat table; custom.mjs panel checks run frozen). That ended the hold on Phase 10.

## Phase 10 integrated (wip/p10-integrate, 15 December 2026)
- Landed on one branch from main 8308406, by cherry-pick, in this order: wip/p10-steamready (Steam achievements and stats,
  rich presence, SAVE_VERSION 2 with save-migrate.js), wip/p10-looseends (restore a backup, hired hands at the barque's
  Fore m3, index-crew.html made at test time, traders steer clear of spouts; its own copies of the two steamready commits
  were skipped), wip/p10-padgaps (padbinds.js, padtext.js, photo mode on a pad), wip/p10-store (store shots, ?trailer=1,
  "What's new", docs/EARLY-ACCESS.md, bench.js, focuspause.js), wip/p10-coopsync (m3 as a co-op seat, a friend's float and
  stringer), wip/p10-tradercalls (each trader's hull and swinging sails as one mesh). wip/p10-firsthour is not in it.
- Only docs/BACKLOG.md conflicted (appended sections; both sides kept). index.html merged on its own and keeps
  whatsnew-ui.js and trailer.js imported before menu.js.
- Together: m3 is now both a hired hand's mast job (looseends) and a co-op seat (coopsync). The crew.js comment that called
  m3 "hired hands only" was brought up to date. The "Still open" items in the coop-sync section about hired hands at the
  Fore and the missing index-crew.html are closed by the loose-ends commits.

## First-hour play-through (wip/p10-firsthour)
- What: `tests/firsthour/play.mjs` plays the guided first hour headless with real clicks, keys and the mouse, from New game
  to the first sale, and now gets there end to end (ALL PASS, no console errors). Fixed along the way:
  - firsthour.js (e0febfd): the tutorial line sits where it does not cover the character line, and the sell step reads
    "Step ashore with {use}, then press {use} at the fish stall".
  - The test's helmsman: it ran aground on the sand west of the jetty in runs 11 to 14. It now picks the longest home
    face (home:l), runs in along it 3 m off with the sail let out, rounds up away from the face through the wind 8 m
    short of the seaward end, and presses E only when the prompt reads "E throw the lines" (the old pattern also matched
    "Slow down to moor"). The round-up keeps one turning direction (it used to flip when she lay square to the face).
  - The test's walk ashore: `cam.yaw` is a getter, so setting it did nothing and the walker went where the camera pointed.
    It now turns the view with `cam.turn` (what the mouse calls) and walks up the jetty, round the crates and the red
    barrel at its root, up the beach to the stall, with a sidestep when stuck.
- Step timings (picture run of 15 December, game seconds / wall seconds with a picture per step; the run without
  pictures takes about 107 s in all): steer 2.3/25, trim 2.4/25, tack 3.7/29, anchor 2.2/26, rod 0.4/24, cast 1/24,
  catch 22.3/38 (the bite wait shortened by fastBite), weigh 8.9/26, dock 102/78, sell 14.1/38.
- Fixed in wip/p10-firsthour2 (what the play-through found):
  - Dock: the guide now teaches the way that works in the new game's onshore wind: "Sail close, then take the sail off
    her and row in. She stops soon after you stop rowing." / "Row in with the oars (O), then press E to moor." (firsthour.js;
    the oars key comes from the Controls table). The helmsman in play.mjs does just that (sails to 20 m off the face,
    rounds up, O, rows square in, turns along the face 7 m off, comes alongside under 1.5 knots) and moors with no bump; a
    new check fails the run on any "hit the dock", grounding or scrape message in the dock step. Sailing physics untouched
    (trace IDENTICAL).
  - damage.js placeOf: "the dock" only when a point of her hull lies within half her beam plus 0.3 m of the jetty's plan
    (damage-rules.js jettyTouch, node-tested); a touch beside it is the seabed there, so sand's give now applies.
  - world.js addDock: the crates and the red barrel stand in a row along the jetty's west edge; the walkway east of them is
    1.5 m clear to the beach. The music disc on the big crate moves with it (discs.js resolver).
  - UI: the offer card waits until the opening messages at the top have gone (at most 9 s of play); the tips toasts and the
    morning card wait while the guided first hour runs (tips.js guiding); the helm key bar no longer lists Esc twice while
    fishing (index.html LOOK); the character's line wraps balanced (text-wrap: balance), so no word is left alone.
    The "guide covers E take the helm" report was the morning tip card fading behind the line; no element overlaps the line
    now (checked with a probe of every fixed element).
  - tests/firsthour/steps.mjs: ALL PASS. It failed on main too (23 FAILED there: the offer never came while drawing). The
    causes were all in the test: pointer lock ate the cast's hold (now stubbed, and the press repeated until the game sees
    the button, as play.mjs), the map glided between the two calibration clicks (now 0 first), and the dive spot 4 m off
    the Gullhaven quay is dry land (now the first spot with 3 m of water).
- Known, not fixed:
  - Game: at the helm of a moored boat E can only cast off, so a seated player cannot stand up without casting off. Not
    small: "E cast off" is asserted by tests/dock/dock.mjs, tests/dock/coop.mjs and steps.mjs, and a hold or second key
    needs input docking.js does not get today. Proposal: tap E stands up, hold E casts off.
  - The first market visit shows 18 tabs; a simpler first view (Sell only until the first sale) is left for market.js.
  - The oars stay out after mooring; casting off then rows rather than sails until O.
- Pictures: the scratchpad's p10first folder (00-character to 11-after-sale); before and after the fixes in p10first3/before and p10first3/after.

## Phase 11 wave 1, task 1.3: save version 3 (STEPS[2])
- `SAVE_VERSION = 3`. `STEPS[2]` (save-migrate.js) marks the home sea as region 0: `world.region 'home'` and `world.origin { ix: 0, iz: 0 }`
  (positions stay as they were), `voyage: null`, `chart: { regions: {}, log: [] }`, and `region: 'home'` on `waypoint`, `shipsBoat`
  and `trails` (the region of every position in `trails.pos`; the `[x, z]` pairs themselves are unchanged). Parts a save does not have
  are not made up. `writeWorld` writes region and origin; `applyWorld` leaves a save from another region at the home spawn with a
  console warning until the region packages (1.2) exist. shipsboat.js `lower` and trails.js `G()` write their region mark.
- Fixtures: `tests/saves/fixtures/history/v2-home.json` (a Phase 10 save with a ship's boat out, trails and a waypoint) and
  `v3-sea.json` (60 km out on a voyage). `newer-version.json` is now version 4 (it must stay newer than the game).
- Checks: tests/saves/migrate-node.mjs (the 2 -> 3 block) and saves-node.mjs. Two older checks changed on purpose: both compared
  `g.world` whole with the old save's, which now also carries region and origin; they compare boat and player and check the marks.
- Left for later: map.js `setWaypoint` still writes `{ x, z }` (a waypoint with no region reads as home); the "this build cannot load
  that region" line on screen (1.2 / wave 2).

## Phase 11 task 1.2: region.js, the home package and the module table (wip/p11-region, 15 December 2026)
- Done: `region.js` (current region, `isHome`, `onRegionChange`, `islands/zones/climate/zoneAt`, `setRegion`), `regions/home/region.js` (a wrapper over the same atlas arrays, with `warm()`), `regions/home/systems.js` (a stub), `regions/modules.js` (the table), tests under `tests/region/`. Nothing imports region.js yet, so the game is unchanged (trace IDENTICAL).
- The table: 270 runtime modules, 24 generic, 67 home-bound, 179 global. Details and the changes to the plan's first sort are in docs/PHASE11.md section 1.
- Left for 2.x: the home package's `look`, `life`, `people`, `story`, `discs` and `recipes` are null (the home modules keep their own); `approaches` lists only the Key and Gullhaven and is provisional; `warm()` returns an empty array at home. The 29 Key-anchor readers need a region gate (2.2). The split generic modules need their home constants moved out (2.5).

## Phase 11 task 1.5: WebGPU spike page
`tools/webgpu-spike/` (README inside) draws toon meshes, a Gerstner sea with fish and a region crossing on WebGL r160
and on a pinned newer WebGPU build, and checks the PHASE11 section 8 bar. Run on Colin's desktop and the MacBook; save
the JSON to `tests/perf/out/webgpu-*.json` and write the verdict into TECH.md section 5. The WebGPU path is not yet
exercised anywhere (no WebGPU in the build machine).

## Ketch clip fixes (wip/p10-ketchclip)
- `tests/ship/big-clip-node.mjs 9` failed with "cockpit x smoker" and "sail1 x stays". The smoker's firebox (behind its cabinet) reached back 0.1 m onto the end of the cockpit seat (seat ends at z -1.03): the smoker now stands at z -0.7 (ketch.js `smoker`), still clear of the wheelhouse and the stowed sweeps. The main's drawn gaff (peak at 2.2 m aft of the mast, the same height as the main-to-mizzen topmast stay) crossed that stay when sheeted hard in: the drawn gaff is now 3.8 m at 1.1 rad from the mast (was 4.0 at 0.95), so the peak sits lower and nearer the stay's lower end. Drawn only; her sailing is unchanged (trace IDENTICAL).
- Still failing, not the ketch's and not touched: `big-clip-node.mjs 3` (topsail1 and topsail2 x stays, ensign x topsail0) and `6` (vane x platform, ensign x topsail0), the same on main ad08ee8.

## Phase 11 task 3.5: world chart, route log and planner (wip/p11-chart, 15 December 2026)
- Done: worldchart.js (a World button on the map's panel opens the chart over the map; regions charted, heard of or unknown, a placeholder open sea around home, your route log, a planner with distance, bearing, ETA, stores needed and a waypoint), worldchart-rules.js (pure rules, node-tested), a Voyages page in the journal through the existing `journal.addPage` (journal.js unchanged). Saves write to `g.chart` only: `regions[id] = { name, at, half, approaches, state }` and `log` (legs with date, km, hours, stores, encounters, delta-coded points, 4000 kept).
- Home behaviour: nothing records or draws until the chart is opened or a voyage calls `beginLeg`/`recordPoint`/`endLeg`. map.js and compass.js ignore a waypoint with a region other than home (one condition each).
- Hooks: `cruiseSpeed(boat)` (3.1: passage polars; today the plan's 6 kn), `storesAboard()` (3.3: today null, shown as not tracked), `noteRegion(pkg, 'heard'|'charted')` for rumours and charts, and the three leg calls for the voyage.
- Plan versus code: the plan says 100 km at 6 kn is about 16 real minutes; at 30x it is 9 h / 30 = 18 min. The chart shows 18.

## Quiet guided first hour (wip/p11-tutquiet)
- One shared flag, `hour-flag.js` (`guided()`, written only by firsthour.js every frame: chosen, not done, not switched off). While it is up these wait; nothing is deleted and they resume when the hour is finished, skipped or switched off: new rescues (rescues.js, the hourly check is made as soon as it is over), encounters (encounters.js), fishing-spot, sky and contest announcements and their queued toasts (events.js), a contest starting (contests.js), the storm's rogue waves and their "rough water" line (rogue.js), the weather's own waterspouts (waterspouts.js, through the same gate as forced fair weather; a hand-made one still comes). Tips were already held (tips.js).
- Shallow water (damage.js): the warning is said at most once per guided step per level (`oncePerStep`); outside the hour nothing changes.
- Not held: ordinary weather fronts and squalls (they are the sea the player sails, not an event), job boards (jobs only appear when you open a board; no job is offered unasked), the player's own contest calls.
- Test: `tests/firsthour/quiet-node.mjs` (node). `play.mjs` now prints each toast and the held counts and fails if a boat in trouble, a fishing spot or a contest showed during the hour or the shallow warning came twice in a step.

## Phase 11 task 2.2: the region gate (wip/p11-gate, 15 December 2026)
- Done: `regiongate.js`, one rule for everything: an entry belongs to the region in its `region` field, no field means the home sea, `'*'` means every region. `here(entry)` reads it for interactables (`state.nearestInteractable`), map places (map.js), island streaming and colliders (world.js `Islands`). `homeBound(file, api)` gates the 41 home-bound modules the loop calls (one list in index.html; the loop itself is unchanged): away from home their per-frame methods do nothing and their `group`/`root` hide. `gateWorld` makes the Key's anchors read null, its obstacle and box lists read empty, `groundAt` answer the region's floor (its `seabed`, else -120 m) and `walkHeight`/`obstaclesNear`/`boxesNear` skip the home chain. `homeLayer`/`homeHooks` make 20 home modules' E and prompt layers step aside. world.js hides the Key by region and stops its reef, flame and scenery away; the collision chains, `boatWorld.groundAt`, the air pockets and the camera solids in index.html answer only at home; the global Key-anchor readers that kept copies (player.js dock deck, fishing.js deck, sky.js lamps, docking.js berths, travel.js sleep at a dock) check the region.
- Home is unchanged: trace IDENTICAL, home-same, eloop; tests/region/gate.mjs proves the gate both ways.
- Left: 30 of the 41 gated modules have no `group`/`root` handle, so their meshes stay drawn (still and silent) away from home until each gets a `hide()` or 2.1's loader hides them; the generic modules (birds, zones, landproxy, terrain tiles, map fog, sealife's bommie sites) still read the home atlas until 2.5; `world.field` is still the home field until 2.1's `setRegion` swaps it; photocam.js is home-bound in the table, so the camera tool rests away from home (reclassify it if that is wrong).


## Schooner and smack clip fixes (wip/p11-clip36)
- `tests/ship/big-clip-node.mjs 3` failed with "topsail1 x stays", "topsail2 x stays" and "ensign x topsail0"; tier 6 with "vane x platform" and "ensign x topsail0". All drawn geometry, measured from the clashing triangles:
- Topsails x stays (ship.js `TOP_CLEW`, `topsail.clew`): the cap-to-cap stay (triatic) runs a few cm above the gaff peak's height, on the boat's middle line. A topsail sheeted hard in lies on that line with its clew at the gaff's tip, so its foot cut through the stay. The clew now rides 0.45 m above the gaff tip (0.85 m on the foresail, whose stay rises toward the mainmast), so the whole foot stays above the wire. The sheet just starts higher.
- Ensign x topsail (ship.js `ENSIGN_TOP`): on a dead run the ensign is run up over the gaff's peak, which is where the raised clew now is. With a topsail set it stands 0.5 m further aft along the gaff, clear of the leech.
- Vane x platform (tier 6, the smack): a 15 cm stub of the dive platform beyond the vane's servo oar was held by a strut that crossed the oar to reach her narrow counter. Stubs narrower than 20 cm beside a vane are no longer drawn (both platform builders).
- Drawn only; her sailing is unchanged (trace IDENTICAL).
- Still failing, not touched: `big-clip-node.mjs 0` "burgee x nest" (reef 3, twa 120), the same on main aa06619.

## Moored helm: tap E to stand up, hold E to cast off (p10-helmE)
At the helm of a moored boat E used to cast off, so a seated player could not stand up without letting go of the lines. Now a tap of E
stands you up (she stays made fast) and holding E for 0.6 s casts off; the prompt reads "E stand up · hold E cast off" with a small fill
that grows while E is held, naming the player's bound key or the controller button (hintKey). E reaches docking.js as an edge press, so
`docking.update(dt, t, keys)` now takes the held keys and times the hold; a guest does the same and the host does the cast-off.
Tests: tests/dock/helm.mjs (tap, 0.3 s hold, 0.4 s mid-hold with the fill, full hold), tests/dock/dock.mjs (casts off by holding E), tests/dock/coop.mjs, tests/firsthour/steps.mjs (holds E).
Known, not fixed: the dock.mjs clearance checks (hull 0.01 m off the dock, docking.js clearance above 0) pass or fail by the swell's phase. Plain main fails Dinghy at home:l (0.008 m) when 4.4 s are added to the game clock before each cast-off, and this change failed Classic three-master (-0.012 m) until the hold's 0.6 s was given back to the clock (dock.mjs does that). The hard rule in stepMooring keeps minGap at 0.03 m, but the drawn hull can lie up to about 0.04 m nearer; raising DOCK.hull.clear to 0.05 fixes the margin but makes one more Brigantine berth check in physics.mjs fail (it already fails 3 on main), so it was left. (Fixed in wip/p11-moorfix: see "Moored hull against the dock" below; dock.mjs no longer turns the clock back.)
Still owed on Colin's PC: the look of the fill on a real screen, and feel of 0.6 s on a controller.

## The moving origin (wip/p11-origin, Phase 11 task 1.1, 15 December 2026)
- origin.js: `ORIGIN { x, z, seq }`, `onShift`, `shift`, `shiftTo`, `maybeShift(fx, fz, open)` (open sea only, past 6144 m
  on an axis, the nearest multiple of 4096), `toGlobal`/`toLocal`, `REGION_FRAME`/`setRegionFrame`, `wrapPhase`, `wrapMod`, `nzPeriod`, `nzWrap`.
  Nothing calls `maybeShift` yet: "open sea" comes from region.js (task 1.2) and the top-of-frame call goes in with the
  loader (task 2.1). At home the origin never moves.
- Subscribers registered here: the waves' phases (module-wide `w.ph`, `uWavePh`), the ocean (mesh snap, focus, depth maps,
  zone tint rect, rogue and spout marks, the other boats' wakes, spray.js drops and rings, the patterns' offsets), the
  cat's-paws (window, `uGustQ`), the weather (latest strike, bolt, spindrift) and the boat (`boat.shift`: position, anchor,
  wakes, spray). The other subscribers of the plan's table (player, camera, sky, birds, fish, rogue.js, waterspouts.js ...)
  are task 2.3; `userData.twOrigin` marks the scene objects that re-centre themselves.
- `w.ph` is a separate last term, exactly +0 at home: `tests/ship/trace.mjs new --no-gust` is IDENTICAL.
- Wave texture (reworked after the first version changed the home sea: tests/water/refract.mjs low-noon lost its reef foam
  patches, detail 21.4 against 22.7 where main has 39.3 against 39.7): every look-only pattern keeps its frequency and
  hash, and is read at local p plus an offset `uNzO[i]` the CPU works out from the origin in float64, wrapped into the
  pattern's period (ocean.js `nz`, `nzAt`; 58 sites of 64). A noise lattice is read wrapped every `nzPeriod(s)` cells
  centred on 0 (`twNoiseW`, dive.js `dvNoiseW`), which is plain twNoise across 16 km either way of home. At home every
  offset is exactly +0, so the home sea is the same as before (refract.mjs: low-noon 39.3 / 39.7 as on main). Patterns
  read in the wind's or the paws' frame take their offset in that frame (`uOrgRip`, `uSdOrg`, `uSdLace`, `uGustQ`,
  `uOrgZone` as before). After a shift the offsets are float32 like any uniform: a pattern can differ by up to 0.02 of its
  range (origin-trace measures 6.5e-4 on its points).
- Weather cells are sampled region-local (local + ORIGIN - REGION_FRAME); waterspouts.js gets cells in local metres. Only
  task 3.2's route fronts will be global.
- Outside the brief's files (minimal): seadetail.js (`uSdOrg`), spray.js (`shift`), regions/modules.js (one line: origin.js is global).
- Not done here: zone tint per region (2.5); the sea's look far from home at float32 (instance matrices, terrain) is 2.3/2.5.
- Screenshot check (tests/region/origin-shot.mjs, SwiftShader, 960 x 540, sea = lower half, share of pixels off by > 8
  levels; after the offset rework): shift from home 0.316% (mean 0.18) against 0.196% for moving the camera 1 mm: passes.
  Shift from far out 0.371% (mean 0.15) against 0.156% for 1 mm: FAILS the test's own "at most twice the 1 mm move" rule
  (limit 0.313%). The excess is
  speckle on the deck under the helm camera and the water beside the hull (float32 rounding of the boat and camera, which
  move from 6300 m to 1900 m out); at 3x zoom before and after cannot be told apart. A real pop (the phase or the wind-frame
  offsets held back) is 55-78%. Left failing on purpose rather than loosening the rule after seeing the number.

## Clip fixes: sloop burgee and barque tanks (p11-clip013)
- Sloop (tier 0): with the crow's nest fitted, the burgee blown aft and inboard (stbd tack, twa 120, reef 3) touched a rung of the
  nest ladder. The ladder of a bermudan mast now stands 7 cm off the mast (was 3); gaff boats keep 3 cm (their burgee flies from the
  fore staff, and a deeper ladder put the staysail through it on tiers 6 and 9).
- Barque (tier 13): the upgraded livewell and ice chest brushed the bulwark's inner face at z -1.97 (it leans outward, and the deck
  edge is taken low on it). They stand 4 cm further in on the barque only; galley.js reach points are within their 0.6 m radius.
- Drawn only; sailing physics untouched. big-clip-node.mjs 0-13: no clashes; trace IDENTICAL.
- Not done: screenshots (no browser on this machine); look at the nest ladder and the barque's deck tanks on Colin's PC.

## Phase 11 task 2.4: the proving ground (wip/p11-testregion, 15 December 2026)
- Done: `regions/test/` is a real region package in the shape of `regions/home/`: `region.js` (id `test`, at {98304, -40960},
  half 8000, its own atlas of two islands, four zones, one wreck and a climate with the wind from 2.4 rad; its own `seabed`; `look`
  with tint, haze per island and a landfall cloud per island; a pelagic spot; two approaches; `warm()`), `systems.js` (a stub that
  counts its calls) and two small generators of its own, `islands/cay.js` (Tern Cay, a sand cay on a reef flat) and
  `islands/skerry.js` (Grey Skerry, a granite ridge in a kelp bed). Nothing in the game imports it yet; trace IDENTICAL.
- Not the plan's atoll and kelprock at new seeds: their coastlines come from the bearing alone, so they keep the home outline
  anywhere, and kelprock.js imports streams.js (home-bound). The new generators read only shore.js, islands/common.js and
  ground-paint.js.
- `tests/region/test-region.mjs` builds both islands in node and checks the field. The field there is composed with
  createField's blend rule, because terrain.js `createField` still reads atlas.js ISLANDS and its own seabed.
- For 2.1: `createField` needs to take the package's islands and `seabed`; the loader imports `regions/test/region.js` (and the
  kinds and systems through the package); the new files then join the module table (global). The shift tests on wip/p11-shift
  can use this package in place of their inline dummy region (the same `at` and `half`); its islands are kilometres from
  their boat positions.
- Unchecked: the islands in the browser (no loader yet), and whether trails.js and flora.js finishing hooks, which run on every
  island built in the page, leave a test island alone (2.2's gate).

## Phase 11 task 3.4: open-sea encounters and the voyage trader (wip/p11-seaenc, 15 December 2026)
- encounters.js has a second table, `SEA_KINDS`, rolled instead of the home one away from home (regiongate.js `atHome()` false),
  or on a voyage (`g.voyage`) outside the home square: a whale pod crossing ahead, a becalmed trader who sells water (two lots of
  4 crew-days at 60 coins), a derelict (a strongbox; with a wrecks.js lift bag her swivel gun or cannon goes into tow in the
  wrecks save, sold at home), a castaway raft (rescues.js `CASTAWAYS`, kept in `g.people.r.cast`, paid thanks, not on the roster),
  a squall line (now and then with a hand-made waterspout from weather.spouts), land birds flying toward the nearest shore (said
  against the bow with wayfinder.js `relWords`, so fair in Wayfinder mode) and a bottle with a note (`g.bottles`).
- Home is unchanged: the same KINDS (pinned hash), the same random numbers. Checked side by side against main with one seeded
  random stream over 30,000 s of play at home: the same 61 starts and ends and the same 4741 random calls.
- For voyage.js (3.1): poll `encounters.seaActive()` (ids running) to end passage mode, or listen to `encounters.onSea(fn)` /
  state event `seaEncounter` ({ id, name, phase start, act or end, outcome, x, z }). `encounters.setLand(fn)` points the birds at
  the destination; `encounters.seaSeed(n)` seeds the rolls (default `g.voyage.seed`). The stores go through `voyageStores()` and
  `addStores()`, which fill in a missing `stores`; with no voyage the trader sells nothing.
- Each open-sea encounter has `shift(dx, dz)` for the moving origin (wip/p11-shift ends those without one).
- Left out: the squall changes no wind or rain (weather.js is 3.2's), the journal's toast and list know only the home encounters
  (journal.js still counts the new ids), co-op guests replay the host's sea encounters but buy and take aboard for themselves.
- Found on main, not changed (home must stay as it is): makeWhale starts its depth check at `worst = 0`, so a humpback never
  starts by chance, only when forced (encounters.js `let worst = 0` before `Math.max` over negative depths).

## Market tabs unlock as the player earns them (wip/p11-markettabs)
- The Driftwood Key fish market (`market.js`) listed all 18 tabs on a new player's first visit. It now shows 5 (Sell, Upgrades,
  Price list, Tackle, Shipyard) and the rest appear as they are earned. The rule is `market-tabs-rules.js` (pure, no DOM):
  a tab appears when the player owns or has under way something in it (gear, a quest started, a pending order or contract),
  after enough visits or catches (stage 1: 2 visits or 5 fish, stage 2: 3 or 12, stage 3: 4 or 25), or when the save is
  already advanced (25+ fish, 600+ coins earned, a boat above the first, 3+ upgrade levels, day 8 or later). A tab that has
  appeared stays: `state.g.market = { v: 1, visits, seen: { tabId: 1 } }`. Saves without it are read as a first visit; an older
  save with progress sees every tab at once.
- A tab id the rules do not know (a new module's) is never hidden. To stage a new tab add it to `STAGE_OF` and, if it holds
  something the player can own, to `OWNED`; `tests/market/tabs-node.mjs` fails until each tab has a probe.
- `market.unlockAll()` and `market.tabIds()` exist for tests. Browser tests that click a tab on a fresh game now call
  `unlockAll()` first (spear/shots, world/activities, damage/shop, pet/pet, pet/shots, wildlife/play, econ/trade-browser,
  gear/browser, ui/panels-fit). Not run here: those browser tests.
- The Gullhaven quay market (`cooking.js`, 7 tabs) is a separate panel and was left alone.

- Fixed since (wip/p11-whale): makeWhale started its depth check at `worst = 0`, so a humpback never started by chance at home. It now
  starts from `-Infinity`: the rule is that the water is deeper than 14 m at all five points along the 190 m path. This changes home
  odds on purpose (the KINDS hash is unchanged). Seeded 5 x 30,000 s at home: whale starts 0 -> 70 (about 14 each), dolphins 135 -> 133.

## Moored hull against the dock, and the brigantine at a short jetty head (wip/p11-moorfix, 15 December 2026)
- Cause of the swell-phase clearance failures (dock.mjs "her hull never inside the dock", "clearance never negative"):
  the boat drawn was not the boat the mooring held. (1) shipyard.js turns a long hull about her middle by moving her
  origin whenever her heading changes (RIG cz); docking.js already turns her about her middle and places her, so while
  she swung on her lines the drawn boat was shifted again, by up to about 0.02 m in a frame, toward the dock as often as away.
  (2) stepMooring's hard rule measured only her widest line (each station's half beam at the sheer, leaned in by the
  roll) as if she lay level, but the drawn boat is turned roll, then pitch, then heading about her origin (ocean.js, YXZ),
  so a pitched bow or stern moves along her length, and lying a little skew that carries it across the face. (3) The rule
  ran before ocean.js settled the frame's roll and pitch.
- Fix: shipyard.js leaves the turn about her middle to docking.js while she is made fast (`boat.moor.on`). docking.js
  `sideGap` measures the drawn hull itself (every station at the five heights the tests use, through the same rotations)
  for the hard rule, `minGap` and `clearance()`, and `holdDrawn` applies the rule once more each frame on the pose ocean.js
  actually drew (group position and rotation). DOCK.hull.clear stays 0.03.
- The three Brigantine failures in physics.mjs (jetty head, 1.2 and 2.5 m swell): the face of a jetty head is 3.4 m long and
  she is 24 m, but the rule treated the face as an endless line, so her quarter, lying beside the narrower walkway, was held
  against a wall that is not there; each swell that pushed her in was stopped there and each that pushed her off kept its
  way, and she walked off to a 0.25 rad yaw. Berths now carry `f0`, `f1` (where the face begins and ends) and the rule
  applies only there, with her side interpolated across each corner. She now ranges 0.76 m along, 0.61 m off, 0.13 rad.
- Tests: dock.mjs no longer turns the clock back after the cast-off hold. physics.mjs adds "her side as drawn (heel,
  pitch, skew) never passes the face", worked out on its own with three.js; on the old code it fails 6 berths (down to
  0.009 m for the ketch and the junk, -0.077 m for the brigantine).
- Not modelled: the narrower walkway beside a jetty head is not a face of its own, so a long boat's quarter there is held
  by her lines only (in these tests it stays well off it).

## Phase 11 task 2.3: the shift subscribers (wip/p11-shift, 15 December 2026)
- Every system that keeps a world position now moves it when the origin shifts (origin.js `onShift(fn, name)`; helpers
  `shiftXZ`, `shiftArray`, `shiftObjects`, `shiftInstances`; `shiftSubscribers()` lists the names). Added: player (and
  spear.js through it), camera (no velocity term to zero: its lead and want are offsets), sky (focus, glows, sparks, lamps,
  bio points), crew, shipsboat, tow, avoid, birds, schools, sealife, pelagic, sharks, critters, encounters (each maker has a
  `shift`; one without ends), rogue, waterspouts, ripples, fishing (with nets.js and the chum and teaser of tackle-look.js),
  fly, remote players, activities and travel. 1.1's subscribers gained names.
- Hashed by global place now (exactly the same at ORIGIN 0): bait balls (schools.js), pelagic cells, floating debris
  (activities.js). Content built from a region's atlas (islands, reef and wreck sites, island bird colonies, the Key's lamps,
  critter sites, pots) is not shifted: the home sea never shifts, and the loader hides or disposes a region's content first.
- index.html calls `maybeShift` at the top of each step only while `AUTO_SHIFT.on` (origin.js; off by default, the region
  loader 2.1 turns it on), away from home, solo, and not moored.
- Tests: tests/region/shift-scene.mjs (every reachable stored position within 3 km moves by exactly the shift, drawn things
  rewritten each frame are in place one frame later, the subscriber list covers the plan's table, no camera spike) and
  tests/region/shift-sail.mjs (30 s sail across a shift with the switch on). origin-shot.mjs now relies on the subscribers,
  runs in a test region and leaves the boat and player out of the "sea" measure (the far-scene excess was deck speckle).
- Left for others: terrain tiles (2.1); zones.js streamed cells (sargassum, kelp, flats: generic, 2.5); the wire (remote
  samples, encounter start conditions, crew snaps arrive in the sender's frame; remote-players.js also clamps x/z to
  +-20000): 4.1; saved positions with an origin (section 7). reef-life.js treats the diver's jump as a teleport for one frame.
- Results on the fixed 1.1 (94a1bbb), SwiftShader: shift-scene ALL PASS (680 JS positions and 150k drawn ones read; 0 JS misses; 18 drawn ones, the sun
  light, stars, sky dome, bird and debris instances, re-placed the next frame; 28 subscribers; camera step 0.041 m before, 0.040 m across).
  shift-sail ALL PASS (shift of 8192 at x 6144.06; frame difference across the shift 6.88 against 6.80-6.91 for neighbours).
  origin-shot ALL PASS: home 0.317% of sea pixels off by > 8 (limit 0.404%), far 0.345% (limit 0.499%); the far shot now
  passes with the boat masked out of the sea.
- Browser checks owed on Colin's PC: a real sail out past 6 km with AUTO_SHIFT on (after 2.1), trolling and a fly cast
  across a shift, dolphins riding the bow across one.

## Phase 11 task 3.1: standing a watch and the passage polars (wip/p11-passage, 15 December 2026)
- Done: voyage.js (passage mode), voyage-rules.js (pure rules, node-tested), voyage-polars.json (14 tiers x 15 true wind angles x 10 wind speeds, 2 to 13 m/s) written by tests/voyage/make-polars.mjs from the real boat run headless. With the vane or the course keeper steering, more than 3 km from land, deep water 3 km ahead and no storm, "Stand a watch" in the pause menu skips `boat.update` and moves her along the vane's heading at the table speed, boat and game clock 30 times faster. A one-time tip says so the first time the vane has her on open water.
- Scaling: the table holds, per cell, the sails' drive curve f(v) measured with her speed held, so the speed is solved at run time from drive = drag for `driveMult` (to 1.22), the reef (measured reef drive factors per tier), `tune.hull` (copper, wear, rare parts) times damage.js's bilge factor, and a measured seaway factor (wave 1.15 to 1.5). Leeway is carried too, scaled by reef and `tune.lee`.
- Accuracy (tests/voyage/polars.mjs, points between the grid lines, against the real boat): stock, all 14 tiers, 2.09% worst and 0.26% mean over 70 points; upgraded (sails 3, copper 3, keel 3) 1.53% worst; damaged (bilge 60, hull wear 30) 0.59%; reefed 0.25%; in a seaway 1.51% (tolerance 3%, seaway 4%). Above 13 m/s a watch does not run (a gale broaches her under full sail), so the table stops there.
- Interrupts: any key but the menu keys, steering or trimming, land under 3 km, shoal water ahead within 3 km (and never onto the ground), a rogue sea, a waterspout within 3 km, an open-sea encounter running (`encounters.seaActive()`) or a new encounter, a wind over 13 m/s, the weather worsening by 0.12 sigma or a storm, a hit (damage.lastHit), bilge water 40, low stores (`storesLow()` hook for 3.3, today false), a co-op peer arriving, leaving the boat, the vane letting go, the wind dying under 0.6 m/s. On ending she keeps heading and passage speed, yaw 0 and the leeway of that speed, so the physics resumes with no jump. The watch keeps its position through an origin shift (`onShift(..., 'voyage')`; watch.mjs runs a watch across one with AUTO_SHIFT on).
- Saves: `g.voyage.watch = { on, compass, twa, hdg, v, km, t0, leg, made }`. With no voyage under way a watch makes `g.voyage` and puts it back to null; a watch saved mid-way resumes on load with the vane set.
- Wired: worldchart.js `cruiseSpeed` (the polar averaged over 60 to 150 degrees in the wind now), `recordPoint` every check, a log leg per watch when none is open. travel.js gains `pace`: under a watch a route second counts as 30 game seconds and the jump that clears a leg scales with it; fast travel and the skipper are unchanged.
- Outside my files: index.html (import, creation after travel, one update call, the chart hook), desktop/game-files.js (ships voyage-polars.json), regions/modules.js (two rows).
- Left: the weather does not yet route fronts (3.2); the sea anchor and stores (3.3); the fleet rule for guests (4.1: today a guest arriving ends the watch). The keel's better pointing below 50 degrees and the wind's slow swings are not in the table. Not yet seen on Colin's PC: the feel of a watch, the banner, the pause-menu entry.

## Phase 11 task 3.2: route fronts and ocean swell (wip/p11-fronts, 15 December 2026)
- weather.js `routeFronts(voyage)`: one to three fronts per 100 km leg of `{ seed, from, to, day }`, seeded by the voyage and its
  day. Each is a long band (four times longer across its drift than along it) that crosses the route up to 0.35 game day after the
  boat is due there on watch (100 km a game day), drifts downwind with `climate().prevailingDir` (region.js; a voyage may give its
  own), and lives 1.6 game days. It feeds the existing cell outputs (severity, so wind, rain and sea; a veer that swings as it passes).
- Fronts are global metres: weather.js calls `useOrigin(ORIGIN)` (origin.js), a local place reads them at local + ORIGIN, and a
  shift moves nothing of theirs (fronts.mjs checks it). The cells stay region-local as task 1.1 made them.
- `weather.setVoyage(v)` / `null`; `weather.voyage`, `weather.fronts`. While a voyage is set the swell holds `state.wave` at
  1.1..1.4 between fronts (seeded per day); with none set nothing changes (pinned hashes from main in the test), and forced weather
  ignores the voyage.
- The glass: `glassNote` adds a falling-glass warning up to 6 game hours before a front reaches the place (after the spout and
  rogue notes, quiet once the front is overhead).
- Planner: `routeForecast(voyage)` and `weather.forecast(v?)` give `{ fronts: [{ km, day, kind, veerDeg }], text }`. Not wired into
  worldchart.js: it has no forecast line or hook yet. Wiring it needs a `forecast` option on `createWorldChart` and a row in
  `renderPlan` (index.html makes the chart before the weather, so it would pass a closure).
- Co-op: `snapshot()` carries `v` (7 numbers) only while a voyage is set, so the home snapshot is byte for byte as before; guests
  rebuild the same fronts, and drop them when the host's snapshot has none.
- voyage.js (3.1, minimal): a watch whose voyage has a destination (`g.voyage.dest` in global metres, or a waypoint in the current
  region) calls `weather.setVoyage` with `g.voyage.route` (kept for the voyage); a voyage made for one watch clears it at the end,
  and a load re-syncs it. A waypoint in another region is skipped (its `at` is not known to voyage.js yet). A front arriving ends the
  watch through the existing weather check (the sea worsening by `PASSAGE.sigmaRise`), tested in fronts.mjs.


## Phase 11 task 3.5 (finish): forecast row, route log thinning, open-sea journal entries (wip/p11-chart35, 15 December 2026)
- Forecast: `createWorldChart({ forecast })` takes `(voyage) => { fronts, text }`; index.html passes `(v) => weather.forecast(v)` (a closure, the weather is made after the chart). `renderPlan` adds a Forecast row: the weather's sentence, or "No fronts expected on the way."; no row when the option is missing or throws. The voyage is `forecastVoyage(g, here, harbour)`: seeded as voyage.js seeds a watch begun now, or by `g.voyage.seed`. Worked out again only when the place (500 m), harbour, day or 10 game minutes change.
- Route log: a finished leg is thinned to `LEG_CAP` (1000) points, every other point, first and last kept; the whole log still holds 4000. The world chart also writes `encounter` events into the open leg (40 a leg) and the Voyages page names them.
- Journal: the Encounters page gains an "On the open sea" section (the seven `SEA_ENCOUNTERS`, own count); a first sighting toasts and highlights as the home ones do. Home totals, the summary line and the Rare moments set are unchanged.
- ETA: the planner uses `voyage.cruiseSpeed()`; tests simulate a watch with `advance()` at 30x: at one reach it matches to 2%, and the cruise ETA is within 15% of the mean over 60 to 150 degrees.
- Found, not changed: the game clock under a watch runs 30x, a game day is 1200 s, so 100 km at 6 kn is 18 real minutes but about 27 game days of clock, not "one game day" (PHASE11 section 4) and not the 100 km per game day the route fronts assume (weather.js FRONTS.pace). The planner's "sea days" and stores are boat hours / 24. Colin or 3.2/3.3 should settle which.
- Outside my files: index.html (the forecast closure), docs/TESTING.md.

## Panel fit fixes (wip/p11-panelfit)
- `tests/ui/panels-fit.mjs` failed 9 checks on main; all are layout bugs, the test is unchanged.
- Pause menu, 1280x720 to 1536x864: the pause column grew taller than the screen and Resume, near its top, scrolled out of view at the
  end of the list. Introduced by 482259b (Send feedback button; the column was one button short of fitting before it). Resume is now
  `position: sticky` in the pause view (menu.js), so it stays on screen at any scroll position and any extra button.
- Shipyard Fitting tab, every size: the Rare parts card (1bd6a3f, first tested failing at 59e0c4d; later boats lengthened the "Fits the"
  lists) was taller than the body it scrolls in, so its end could not be reached past the body padding. Its parts now sit in two columns
  (`.twy-rare`, one column under 760 px wide), which makes the card about 60% shorter.
- Left alone: the two `<small>` lines in a rare part run together without a space ("Whalebone.Sheets laid...").

## Phase 11 task 3.3: stores, sea anchor, log line, chronometer, hold (wip/p11-stores, 15 December 2026)
- Done: stores-rules.js (pure) and voyage.js `createStores`: `g.voyage.stores = { water, food, full }` in crew-days, `g.voyage.morale`
  (Normal) and `g.voyage.dr` (dead reckoning). Water capacity is the cask (modes.js `capacity`: litresFor plus caskExtra, so parts2.js
  casks and the story cask count) at 4 litres a crew-day; food is per boat (STORES.food); the long-voyage hold multiplies both.
- Food is the catch: when food falls under a day for the crew the cook takes fish from the hold, fresh first, then salted, smoked and
  dried, until two days. Normal starts with two days of biscuit; Survival with the cask and no food.
- Normal: the whole crew eats; out of water or food the morale falls, the last meal's buffs are spent and low morale slows swimming
  and breath. Never the boat. Survival: the hands eat from the stores, the player's water is the cask (kept in step with the store),
  a ration is eaten when the food meter is under 40; with the stores out modes.js thirst and hunger run as always.
- voyage.js `storesLow()` is real and edge-triggered: a watch ends when the stores go from enough to low or from low to out (a
  watch may still start on low stores). encounters.js `voyageStores`/`addStores` now come from stores-rules.js.
- Parts (parts2.js VOYAGE_PARTS, after PARTS2 in UP_KEYS): sea anchor (deck, 350/1050/3150), log line (deck, 300/900/2700),
  chronometer (cabin, 1500/4500/13500), long-voyage hold (work, 1200/3600/10800; not on the yacht). Not drawn on the boat yet.
- Sea anchor: travel.js sleepRule lets you sleep with no anchor down more than 3 km from land; she lies where she is; its level
  sets the weather that wakes you (0.55/0.62/0.7). shipyard.js's Z speed check lets travel.js decide when one is fitted.
- Log line and chronometer: the reckoning drifts 12% of the run with no log, 6/3/1.5% with one; a star in the sextant's ring
  (starnav.js `reading`) fixes the latitude, with a chronometer the longitude too (1.5 km/600 m/200 m). A HUD chip shows the
  stores, and with a log line the distance run and the reckoning. `voyage.stores.reckoned()` is there for the world chart.
- Home play: with no g.voyage (or only a watch's own record) nothing runs; tests/voyage/watch.mjs checks bit for bit.
- Lead decision folded in: on a watch the boat sails 30 times faster but the game clock runs at its normal speed (voyage.js no
  longer adds 29 dt a step), so 100 km at 6 kn is 18 real minutes and about 0.9 of a game day. Stores, worldchart-rules.js `eta`
  (sea days and game hours: real seconds / DAY_SECONDS; the stores needed follow), the forecast's day and weather.js
  `FRONTS.pace` (30 x 6 kn, about 93 m a game second; was 100 km a game day) all count game days. Changed expectations:
  watch.mjs (the clock runs at normal speed: 10 game s in 10 s, was 300), chart.mjs (100 km is 0.9 game day / 21.6 game hours,
  was 9 boat hours; with the 1.25 margin that needs 2 crew-days, was 1, and the planner's shortfall follows). fronts.mjs reads
  `FRONTS.pace`, so it is unchanged. travel.js `pace` still counts a route stood on watch in boat seconds (30 a real second), so
  a skipper prices and times it like a route sailed by hand: left as it was, for the lead to confirm.
- Wired: index.html passes worldchart.js `storesAboard` (food, water, crew; the planner reckons the need for that crew), and a
  watch's log leg records the stores used.
- Left: drawing the four parts on each boat (and the clip tests); the world chart showing the reckoned position; a sea anchor
  drift while asleep; skippers buying stores; Colin's PC: the HUD chip's look and a voyage played through.


## Yard tests picked the wrong save (wip/p11-yardsave, 15 December 2026)
- tests/yard/ui.mjs ("old save loads into the sloop with its upgrades") and tests/yard/fleet.mjs (crash: reading 'up') found the save with `Object.keys(localStorage).find(k => JSON.parse(localStorage[k])?.upgrades)`. Since the rolling and before-update backups (save-store.js, `tidewright.backup.*`) also hold `upgrades`, the test sometimes edited a backup, and the real save loaded unchanged. The game is fine: save-migrate.js keeps `upgrades` through every step, and a save with no `yard` loads as the sloop. The tests now use `state.saveKey`. Same fix in tests/yard/holdwear.mjs. Other tests with a similar lookup (tests/geo/run.mjs) were left alone.

## Sea floor: the Organ Pipes, the Ember Drop's push-out and the eruption save check (wip/p11-geo, 15 December 2026)
- Regression found: 9600b37 (5 December, "Emberpeak: a broken cone") gave the volcano a flank collapse whose lava delta pushes
  the coast about 60 m out at bearing -0.22, right over the Ember Drop's plateau from u = -170 to 0. The Organ Pipes (u = -70,
  20 m back from the lip) ended up under dry land: ground +7.4 m over their -4.5 m tops, columns standing out of the land
  beside the Black Step deck, and their box upside down (y0 5.9 > y1 -2.5), so `collide` never pushed anything out of them.
  tests/geo/run.mjs: inside the rock 917 times, camera under the ground 8 steps. Moved them to u = 118 on the same plateau,
  where the floor is open water at -19.5 to -17.5 m (`SEAFLOOR_LAYOUT.ORGAN`), and their box now reaches the lowest floor
  under any column. tests/geo/field-test.mjs checks the floor round them stays under their tops.
- Ember Drop: beside the steep side of a crevice, `wallPush`'s straight-out fallback moved the sphere once to the face's own
  s and stopped, though the face sloping away sideways left the rock 0.13 m from the centre. It now repeats (up to 4 times)
  until the distance field reads at least half the radius, as it was meant to (0.234 m there now; was 0.225 m in December).
  The ground change at that spot from the collapse was under 1 m; it only exposed the single-step fallback.
- The eruption's "in the save file: undefined" was the test: 5ba0363 put `out.inFile = ...` inside the comment at the end of
  the `const key` line. The game saves the lobe; the read is back on its own line (in the save file: 3).
- Left: the lava delta now runs to within 5 to 10 m of the Ember Drop's lip along u = -170 to 0 (the face works, it is just
  a short drop from dry land); worth a look on Colin's PC, and whether the Organ Pipes read well at their new place.

## One frame-build ledger (wip/p11-ledger, Phase 11 task 1.4, 15 December 2026)
- lod.js `frameBudget` (createBuildLedger) replaces `FRAME_WORK`/`sliceMs`; index.html calls `frameBudget.begin(6)` at the
  top of `frame()` and of each `advance()` step. Takers: world.js (terrain tiles, the far veil, islands), town.js,
  landproxy.js, zones.js (cell streams, wrecks), reef.js and reef-life.js (per reef zone), kelpforest.js (cells, props),
  corals.js and its reef life, critters.js, guides.js (siting, `clockFor` builds), island-life.js (`newPace`) and map.js;
  shore.js `makePace` and island-life's pace also stop at their next yield once the running taker's grant is used.
- Rules: the ledger books actual spend (an overrunning step leaves the later takers less). Priority follows what the
  player will see: each take gives the distance of what it builds (in view counts half). A near taker (within 400 m: the
  town you arrive at, the island you stand on, a reef you dive) is not refused (at least 1 ms, as every slicer before)
  until the frame is 6 ms over budget; past that only the nearest near taker starts and the others wait a frame. A near taker
  keeps its whole ask reserved from the far ones until it has taken; far takers (the veil, distant reefs, the cell
  decoration, the map) share what is left, nearest first, and one refused 30 frames in a row goes first, then every 4th
  frame. world.js keeps its own tiles/islands rule and its 3 ms build chunks and takes free (booked, not cut), as with
  the old FRAME_WORK; teleports, priming and the open map take free too.
- Gullhaven quay probe, 5 runs each, main 646a11e and branch alternating, one browser at a time; load 11 to 15.6 on a
  4-core box shared with other agents (no run was under 8, none discarded). Medians, main / branch: town built 26 / 26
  frames (first ledger: 127); island loaded 157 / 160; frame p50 70.2 / 74.7 ms, p95 182.1 / 166.5 ms, worst 623 /
  716 ms. Worst is one frame per run and spreads 589 to 719 (main) and 440 to 842 (branch).
- Slowest 2% of frames (self time of every `__tw` update, and the ledger's per-taker spend): the same frames on both
  sides, arrival (frames 0 to 2) and the town finishing (about 25). The biggest ledger taker in them is the town's own generator
  step, one step of 126 to 507 ms in frame 1 (main 153 to 315 ms) that no slice can cut; world.js islands 5 to 17 ms
  (main 9 to 28), the terrain tiles (free, as on main) up to 14 ms, every other
  taker under 10 ms, no island-life or shore pacing. About two thirds of those frames is
  outside every update() (render and GC). The over-spend cap found nothing to cut here. To lower the worst frame, split
  the town's first build step (town.js, both branches).
- Fixed on the way: reef.js and critters.js started their slice clock before taking, so a tiny budget (sites-node's
  0.001 ms) could build nothing; the clock now starts after the take.
- Test: tests/region/ledger-node.mjs (spend, near before far, starvation, lazy, free, and the source of every slicer).
- Town build split (third commit): town.js `buildGen` yields after the quay street (the other streets and the square are
  one step) and after the near solid mesh (the old mesh step moves one yield later), so no step is over about 30 ms in
  node (before: streets 35 to 46 ms, meshes 34 ms; after: at most 27 ms, least of three builds). The same town (93788
  triangles, 267738 vertices, same vertex hash). `town.stats.steps` keeps each step's longest time. A step per street
  was tried first: the town then took 32 frames on arrival (each step over the 3 ms grant ends a frame).
- Quay probe, 3 pairs alternating, ledger before / after the split, load 3.3 to 5.3: town 26 / 28 frames, island 99 / 93,
  p50 40.1 / 39.4 ms, p95 89.2 / 99.3 ms, worst 294 / 311 ms (medians). The town's share of the slowest 2% of frames
  falls (its peak 43 ms to 27 ms), but those frames are mostly render and GC, so the worst frame does not move beyond the
  spread. In the browser the longest town step is 25 to 39 ms (node is faster).
- Test: tests/region/town-steps.mjs.

## Phase 11 task 2.1: the region loader (wip/p11-loader, 15 December 2026)
- regions/loader.js (`createRegionLoader`, index.html runs `update(dt, focus)` each step before `maybeShift`): leaving a
  content region's ring (furthest island edge + 7500 m, +500 m hysteresis) puts the world on the open sea, turns AUTO_SHIFT
  on, hides and queues the region's systems; on the open sea a known region within 40 km is fetched (dynamic import) and its
  `warm()` list compiled one item a frame (prewarm.js `createWarmer`, plain and instanced, on a ledger slice named `region`);
  inside its ring AUTO_SHIFT goes off, the origin moves onto its `at`, `world.setRegion(pkg, { kinds })` and its systems
  install. Co-op stays at home for now (`canCross` is solo only).
- world.js `setRegion`: a package's own field (`createField` takes islands, seabed, zones and `mods: false`) and island
  records (tagged by region, dropped through the queue on leaving); the old terrain tiles retire into the queue
  (terrain.js `tiles.retire()`). Tiles now move in place on a shift (`tiles.shift`; roots leaving the 32 km square are
  remade on the other side), so shift-scene.mjs no longer exempts them.
- regions/dispose.js: the dispose queue, run in the loader's slice (at least one step a frame; longest step seen 0.8 ms).
- regions/open/: the open sea between regions, a deep fbm floor (-1980 to -1070 m) read in global metres.
- regions/home-hide.js: the home-bound modules' own top-level scene objects (tagged by the file that added them) are hidden
  away from home and shown again on return: 15 modules in the page (corals, events, discoveries, ruins, landmarks, seacaves,
  lagoons, town, home, seasons, cliffdive, nestclimb, seafloor, whalefall, traders). The other gated modules added no
  visible top-level scene object in this run; anything they draw through a shared module is not caught (not checked one
  by one).
- regions/test/region.js `warm()` returns the shore kit's materials.
- regiongate.js takes the world's ground (`groundAt`) when given (minimal edit outside the brief's files).
- Results (SwiftShader, drawing off, frame = one 1/30 s sim + loader step): crossing.mjs home -> open at frame #44, 32.5 ms
  (neighbours 14.9, 21.1, 13.8, 10.1); open -> test #122 33.8 ms and #123 38.3 ms; test -> open #172 10.7 ms; open -> home
  #264 18.1 ms. Worst frame of the leave-home leg is #33, 175 ms, inside the home ring (home island streaming at 100 m a
  frame, unchanged code). loader.mjs: 2 of 292 node frames over 20 ms (the first home frame, one at the cay 25 ms).
- Left: generic modules (zones.js cells, landproxy, birds) still read the home atlas away (2.5); the home field to open
  floor step at the ring (about -60 m to -1500 m: the open floor is far below sight, but a sounding would jump); content
  regions assume ORIGIN equals their `at` (AUTO_SHIFT only on the open sea); a `?region=` dev start is not wired; co-op
  crossing (4.1).
- Browser checks owed on Colin's PC: a real sail out of home with AUTO_SHIFT on to the proving ground and back, watching
  for hitches at the rings and for anything of the home sea drawn away.

## Home island rock pools (tide.mjs failing on main)
- Symptom: tests/shore/tide.mjs failed 2 checks (only 2 rock pools on the home island, so "at least 3" and "most on a level bench" failed).
- Cause: 90ffc72 (Rock kit) set the home shore's `rockSize` to 0.75. `dressShore` draws the pebble roll only when a rock is
  under 1.2 m (`s < 1.2 && rng() < 0.3`), so smaller rocks draw more numbers from the island's rng and every later pool
  candidate shifts. The home shore had 8 candidate sites at size 1.0 and 2 at size 0.75. Nothing was misplaced; the pools simply
  went to chance. The test is right.
- Fix: islands/home.js `pools: 2` (was 1), giving 7 pools. The rng coupling in shore.js was left alone because changing it
  would reshuffle every island's rocks; a pool roll on its own rng would remove the coupling for good.

## Phase 11 task 3.3 (models): the voyage gear on the boat (wip/p11-voyparts, 15 December 2026)
- parts2.js draws the four voyage parts at the spot `VPLACE` gives for each boat, like the casks. Each level looks better made.
  Sea anchor: a canvas drogue with its hemp rode; a nylon bag in chocks; then a bag on a teak grating with a swivel, a chafe guard
  and a trip-line buoy. Log line (at the taffrail): a chip-log reel, chip and sand glass; a brass register on a post with the
  spinner; then a bronze register with a mile bell, plus a sounding machine and lead. Chronometer (a shelf on the house face by
  the chart, the nav station): a deck watch in a box; a brass-bound gimballed box; then a two-dial teak case. Hold: two barrels
  lashed on a chock; casks lying in a rack; then a second tier, copper hoops and a bundle of spare staves.
- Not drawn: the sloop's log line (the cockpit runs to her transom) and the yacht's chronometer (no clear house face away from
  her door). The parts still work there. The hold's names and texts now describe the casks on deck (they spoke of tanks below).
- The sloop's best hold leaves out the upper tier ('low' in VPLACE): her boom sweeps low over the roof when reefed (full
  big-clip-node found it; --quick does not try that case).
- Placement is clip-free at levels 1, 2 and 3 with figureheads 0 to 3 (big-clip-node full, clip.mjs with the cabins, and a
  level-capped run). tests/row/clear.mjs takes `ROWUP=voyage` or `ROWUP=all`. All oars clear.
- Left for Colin's PC: how the parts look in play, and whether the chronometer should move into the cabins' interiors.
## Clip sweep at every point of sail (twa 38 and 45)
- big-clip-node, small-clip-node and clip.mjs sweep the same angles: full 38, 45, 60, 90, 120, 150, 178; `--quick` 38, 45,
  90, 150 (quick had no 38, full had no 45). big-clip-node also takes `--lv=N` (as clip.mjs) and `--twa=38,45` (a sweep of
  your own).
- What the wider sweep found (main 9dccc9d), each fixed in the drawing only (trace IDENTICAL):
  - A luffing sail's foot flogged up to 15% past its boom end (shapeSail and shapeFour stretched every row): the schooner's
    and the lugger's foresail reached the next mast aft and the main's nest ladder, a main reached the backstay. The leech's
    flog now fades out over the lowest quarter of the sail (`lashed`): the clew stays on the boom end.
  - A flogging boom swung inboard of its sheet, across the centreline, and dipped: the cutter's and the schooner's main boom
    came down on the helmsman's head, the ketch's main met the stay between her masts. `flogBoom`: a drawn boom never
    comes nearer the centreline than 0.13 rad (the hardest sheet) and only lifts as the leech flogs (it used to lift and dip).
  - A topsail with the gaff squared off (sheet 1.5, broad reach) bellied forward through the lee topmast shroud (classic,
    smack). Its clew now goes no further than 1.0 rad from aft of its tack (`TOP_SWING`); its sheet still runs to the gaff's
    peak, so with the gaff right out the sheet shows a gap of up to about 1.5 m. That is the one visible change.
  - The lugger's pennant on her main yard's peak staff streamed over the masthead light on a run, reefed (the yard comes
    down). It is turned aside 0.5 m clear of the masthead (`PEN_CLEAR`).
  - A luffing headsail on a big boat flogged into the shrouds (racing yacht), the ketch's nest ladder and her staysail, and
    the lugger's main yard; near its head it flapped as if its cloth were a metre wide. On a stay (`onStay`) it now flogs 0.7
    as wide as its own cloth, head included: a little less thrash, a visible change only while luffing. The lugger's jib head was 0.2 m before her mainmast, where the yard's fore end swings: it is hoisted
    to 0.84 of its stay (was 0.93), 0.5 m lower (`headTop`), a visible change.
  - The basic nest's ladder (sloop, level 1) stood 3 cm off the mast; the burgee, blown forward on a broad reach, flew through
    its rungs. It stands 7 cm off, as the better nest's ladder does.
- Not fixed: the level 2 and 3 nest is placed on the mast's foot line, not on the raked mast (`buildPartTiers`, `mz = m.z`):
  on the ketch it stands about 0.7 m before her topmast, held by its ladder (a static look bug, not a clash the test sees).
  The boom still crosses the helmsman's head in the middle of a tack (both move across together). Each case is sampled once,
  4 s after the boat is put on it, so what a sweep finds still depends on the moment it looks.

## Phase 11 task 2.5: generic modules read region.js (wip/p11-generic, 15 December 2026)
- The 24 generic modules (regions/modules.js) read the current region through region.js (`islands()`, `zones()`, `wrecks()`,
  `climate()`, `look()`, `life()`, `islandNear()`); none imports atlas.js (atlas-imports.mjs checks it; 35 importers left).
  Home reads the same arrays, so home is bit for bit unchanged (home-same, trace IDENTICAL, zones hash b669a6ac as on main).
- zones.js: the zone geometry and wreck sites are rebuilt on `onRegionChange`; the streamed cells take an origin offset and
  move in place on a shift (shift-scene.mjs no longer exempts them); wrecks and outer reefs are rebuilt per region; the home
  wrecks moved to regions/home/wrecks.js (no import cycle). terrain.js keeps one floor per zone list. ocean.js bakes the zone
  tint round a given centre.
- sealife, schools, birds, waterspouts, weather, horizon (island air from `look.haze`), landproxy (one list per region),
  map (a chart per region: fog and found places saved per region, nothing saved on the open sea, waypoints carry their
  region), encounters, sharks, rarity, activities, wayfinder and travel follow the same rule; wayfinder and travel stay
  home only for now (their star paths and places are the home sea's).
- photocam.js stays home-bound: its places are the home islands, landmarks, tower and wrecks, and it rides wildlife.camera.
- The region loader takes a `shared` warm list (index.html: landproxy.js's program, linked as its passes draw it): the
  proving ground is the first place a land proxy may be drawn, and without it arriving there linked one new program.
- Audit of regions/home-hide.js: crossing.mjs now fails on any drawn top-level scene object a home-bound module added, on
  the open sea (both legs) and at the cay; none in this run, for all gated modules. Not covered: a home-bound module
  drawing into a shared module's group rather than the scene.
- Left: content regions still assume ORIGIN equals their `at` (zones drops its wrecks and reefs on a shift); the map's fog
  grid is a fixed 16 km; the zones weed instances are placed again one frame after a shift.
- Browser checks owed on Colin's PC: sail to the proving ground and look at its reef, kelp and wreck, the map there and
  back home, and the island air over Tern Cay.

## Phase 11 task 4.1: co-op across regions (wip/p11-coopreg, 15 December 2026)
- One presence origin: every presence carries `rg` (region id, 'sea' on the open sea) and `ox`, `oz` (ORIGIN in 4096 m steps).
  net.js converts every world-metre place in one place on receipt (`WIRE_METRES`, 18 paths: pl, the bobber, the spear float,
  flares, rare birds, pots and the fire, and the host's boat, lookout call, rogue wave, waterspout, lightning, encounters,
  forced fish event, rescue, traders and the voyage mark), and the 'call' request. Exact: theirLocal + (theirO - myO) x 4096.
  What net.js holds follows our own shifts; our values set before a shift are published in the new frame. The voyage route
  (w.wx.v) is global and never converted. Old clients send no frame and read as home, 0, 0.
- remote-players.js no longer clamps places to +-20 km; a friend in another region (`info.away`) is drawn by neither it nor
  crew.js, and a guest away from the host follows none of the host's encounters.
- The fleet rule (voyage.js `fleetCross`, index.html canCross, regions/loader.js passes the kind): the host crosses with
  guests; a guest crosses only toward the host's region and one heading out alone is put back at the ring with "Your host is
  still in the home sea. Voyages start from the host's boat." The moving origin runs in co-op too.
- The watch: only the host stands one; friends aboard or within 1 km are asked first (w.wt) and agree with E (one swimming is
  brought aboard); 30 s without an answer, no watch. A friend arriving within 1 km still ends it; one far off does not.
- Join the fleet (pause menu): a guest left in another region after the host's landfall crosses there, comes aboard and its
  voyage stores pay for the days (`joinDays`). Nothing creates a voyage record for a guest yet, so with no stores under way
  nothing is charged.
- Tests: tests/coop/wire-frame.mjs, fleet-node.mjs, fleet-voyage.mjs.
- Owed on Colin's two PCs: see the 4.1 report (a voyage out of home with a friend aboard, a watch, Join the fleet).

## Phase 11 task 4.2: the voyage end to end (wip/p11-e2e, 15 December 2026)
- tests/region/voyage-e2e.mjs: new game at home, a watch (30 x) to the proving ground across both rings and the open sea, a save
  at sea and a load in a fresh page, Tern Cay, and a second watch home (tacked: upwind a watch has no polar). Stores, route log,
  fronts, regions and home-same checks; frame times at each crossing printed. About 4 minutes.
- Found and fixed (small): a watch saved in a save was never resumed in a fresh page. shipyard.js kept the drawn boat `S` on the
  old record after a load (voyage.js resume() read the stale one), and the yard's first refit puts the vane off, which ended
  the resumed watch as "the vane has let go". shipyard.js: `S` follows the loaded record; voyage.js: a resumed watch holds the
  vane for its first four steps.
- Found, not fixed (not in this task's files): writeWorld saves region 'home' and origin 0 whatever the region, and applyWorld
  ignores them (save v3, task 1.3), so a save at sea loads at home with local metres. The test writes the global position into
  the save itself and lists the two checks as `XGAP`. Nothing closes `g.voyage` at landfall (the stores keep draining at the
  cay): the test sets it to null there. A load that earns an achievement (the `change` event on load) calls `state.save()`
  before `applyWorld`, which saves the new game's spawn over the loaded position (the test earns it first).
- The sea floor of the home sea moves with the game clock (a hash of groundAt on a grid changes with `g.day` and `g.time`), so
  home-same checks in a long run must hash at the same clock.


## Phase 11: a save at sea, landfall, the load order (wip/p11-seasave, 15 December 2026)
- Save at sea: index.html writeWorld saves the real region (region.js `REGION.id`) and the origin in 4096 m steps, so origin + local
  is her global place. On load, applyWorld asks regions/loader.js to `enter(region, origin)` before it places the boat: the open
  sea at the saved origin, a content region on its own `at` (its package fetched first with `prefetch`; until then the game is
  paused behind a plain cover, so no frame is drawn or run at home), home as before. A home save (region 'home', origin 0) takes
  exactly the old road. A region this build does not know loads as the open sea at the saved place with a sentence (the plan
  says "at its edge"; with no package the edge is not known). The first v3 saves' `open-sea` is read as the open sea. A new game
  after a game away goes back to home first.
- Landfall (voyage-rules.js `isLandfall`): a voyage that has been out on the open sea (`g.voyage.sea`, set there) is over once the
  boat lies anchored, moored or beached within 2 km of an island edge of a content region (inside its ring). The watch ends, the
  route log's leg is closed and named for the landfall, `g.voyage` goes to null (the stores and the voyage weather stop), the log
  is kept, and the player is told. A voyage provisioned at home and anchored there is not closed.
- The load order: a load holds the world until applyWorld is done (state.js `worldApplied()`). A save asked for by the load's own
  events (an achievement earned on load) is written after the boat is placed, not with the new game's spawn; any other save
  meanwhile writes the loaded world. A load with no Continue after it (some tests) lets go on the next game step.
- The route log: the watches of one voyage carry on one leg (worldchart-rules.js `reopenLeg`; legs carry `vid`; hours and stores
  add). The tacked return leg of voyage-e2e.mjs is one leg (it was 168).
- Tests: tests/region/load-place.mjs, tests/voyage/landfall.mjs, tests/saves/load-hold-node.mjs (new); voyage-e2e.mjs's three
  XGAP checks are real checks now, its workaround (the global position written into the save) is gone, and it no longer earns
  the fitted-boat achievement before the save, so the load earns it and the load-order fix is exercised in the browser.
- Left (the ship's boat's region: done in p11-shipsboat). Browser check owed on
  Colin's PC: save at Tern Cay, quit, Continue; the cover shows briefly and the cay is there.

## Module duplicate-binding check (p11-duplint)
Done: `tests/lint/modules-lint.mjs`, run from `tests-lint.mjs`. Parses all game modules and inline module scripts and fails on duplicate imports or top-level declarations and on syntax errors, naming file, line and the duplicate. Caught the incident on a copy of `index.html` with a doubled `REGION` import. Left: nothing known; it does not check that an imported name exists in the target module.

## The ship's boat saves where it really is (p11-shipsboat)
Done: `state.g.shipsBoat` carries `region` (REGION.id) and `origin` ({ ix, iz } in 4096 m steps) with x and z local to it, as `writeWorld` saves the player's boat, so origin + local is her global place (`shipsboat-rules.js`: `stamp`, `isHere`, `localIn`, `adopt`; shipsboat.js `lower` stamps it). The record counts only in the region being entered: `rec()` is null for a boat left in another region, which stays in the save untouched and appears when the player returns. A record here whose origin is not the current one (a load, an origin shift) is moved into the current frame. A v2 or early v3 record with no origin is the home sea at origin 0. The waypoint (map.js) marks its region when it is not home and reads no mark as home; trails.js `pos` holds home-atlas places (trails are built only from the home atlas), so its `region: 'home'` is right. Test: `tests/saves/shipsboat-node.mjs`. Left: a browser check owed on Colin's PC (lower the boat at sea in the test region, save, quit, Continue; and Continue from a save made at home with the boat left at sea). The waypoint keeps no origin, so one set at sea is not carried across an origin shift (not changed here).

## The crow's nest on a raked mast, and the boom over the helmsman in a tack
- The level 2 and 3 nest is placed round the spar that stands at its height, on that spar's rake (`sparAxisZ` in ship.js: on a
  gaff rig, above the iron cap, the topmast fidded before the lower mast's line; elsewhere the mast's own raked line). Its
  ladder runs up the mast's fore face on the rake to the spar's fore face under the floor, and the best nest's brace foot sits
  on the spar at its own height. On the ketch the nest stood 0.45 m before her topmast at its floor (0.7 m as the backlog had
  it, at its rail); now it is round it. Bermudan masts have no rake: their nest is where it was. The basic nest was already on
  the rake (6 cm before the lower masthead, round the topmast's heel).
- The barque's better nest moved up from her main topmast's doubling to her main royal masthead, over the royal yard (a
  whaler's lookout): centred on her topgallant mast at the doubling, her upper topsails and topgallants hung through it (her
  square sails are not in the clip tests: this was checked by hand, adding them to big-clip-node for one run).
- New test: `node tests/ship/nest-node.mjs` (node, seconds). For every boat the nest fits and every level, it reads the floor's
  centre from the drawn triangles and checks it against the spar's axis (within 7 cm), and that axis against the spar as drawn.
- The tack: big-clip-node now puts each boat through a tack (twa 45 to 45) and a gybe (150 to 150), both ways, at reef 0 and 3
  (quick: reef 0), turned at a steady rate over 4 s, and checks 7 moments of each (quick 4). The helmsman and the tiller are
  read where they are at each case (before, they were read once at the start). `--turns` runs only the turns, `--fine` samples
  them every 2.5 %.
- The fixes, all drawing only (trace IDENTICAL):
  - The helmsman ducks (character.js `DUCK`, `seat` S.duck; ocean.js `boat.duck`, which poses him itself when no animator
    does): from the moment the boom is on the wrong side or inside the hardest sheet until it is out on its new side, his
    chest and neck bend forward. Only where the aftermost boom ends over his head (`model.capDuck`): on the sloop, whose boom
    ends ahead of him, the bend put his head under its end.
  - A luffing or crossing innermost headsail's clew is drawn forward of the foremost mast by 0.55 m and 0.15 of its foot (as an
    outer sail's already came forward round the stay inside it): the racing yacht's jib flogged through her mast in a tack and
    the cutter's staysail through the nest's ladder.
- Still found by `--fine` (not fixed; each a moment of one or two cases): the ensign at the mizzen gaff's peak (classic) and
  the smack's ensign brush the topsail at 43 % of a gybe; the dinghy's lug yard touches the masthead light at 75 % of a tack;
  the ketch's main gaff and its peak touch the stay between her masts at 55 to 57 % of a tack.

## Phase 11 task 4.3: per-region budgets and memory (wip/p11-regperf, 15 December 2026)
- tests/perf/views.mjs `--regions`: five region views (open sea noon and dusk, proving ground at arrival, Tern Cay, Grey Skerry), a
  REGION_BUDGET table (open and test 0.85 M tris; 160 and 210 calls) on top of the 1.7 M / 400 limit. demo-check: "perf budget (regions)".
- tests/perf/region-memory.mjs: five round trips with geometries, textures, programs and JS heap after each stop; demo-check:
  "perf memory (five crossings)".
- Found: the open sea is about half of home's helm view (0.65 M against 1.33 M triangles) but no cheaper than home's mid-sea (0.64 M):
  water (134 k) and the open-water shoals and bait (about 300 k) are the same there. Not "far cheaper" without thinning the sealife in the open region.
- Found: textures creep by about one a trip over the first four trips (29 home, 33 to 34 after five) and then hold; not a leak that grows
  with trips in this run, but five trips is too few to rule out a slow one. Geometries and programs come back; the heap flattens at about 86 MB.

## Duplicate object keys in modules-lint (wip/p11-dupkeys)

Second merge incident: an automatic merge left two `update` keys (and duplicated shorthand keys) in `createVoyage`'s return object; JS kept the last, so the co-op fleet's `update` was silently dropped and only `tests/coop/fleet-node.mjs` noticed. `tests/lint/modules-lint.mjs` now also parses every game file and inline module script with acorn (the copy bundled in node, via `--expose-internals`; no package.json for tests exists, so nothing was added) and fails on duplicate keys in an object literal. A get/set pair and computed keys are allowed. `desktop/build` is no longer scanned. Self-test covers duplicate method, shorthand, plain, getter and inline-script cases and the allowed ones.
Real duplicates found and fixed: voyage.js (merged both `update`s: fleet steps plus `landfallCheck`), docking.js (`berths` twice, identical; removed one), home.js (a dead `building(id)` function shadowed by the `building` getter that tests read; removed the dead one, fixed the header comment; wildlife.js already falls back to `plot`/`has`).
Left: classes with duplicate methods and destructuring patterns are not checked.

## The last clashes of the fine tack and gybe (wip/p11-finetack)
- `big-clip-node --turns --fine` (every 2.5 % of a tack and a gybe) is clean on every boat. The four it still found, fixed in
  the drawing only (trace IDENTICAL):
  - The classic's and the smack's ensign at 43 % of a gybe: with the gaff fore and aft and the wind from astern the flag,
    run up above the peak, hung just aft of the topsail's clew and streamed straight forward into it. Now, when the clew lies
    in its way, the flag is turned aside until it streams 0.35 m clear of the clew (ship.js `ENSIGN_CLEAR`), to the side its
    flutter already leans; its flutter is held while it is turned. Seen: for a moment in a gybe the ensign streams a little
    off the wind, past the topsail's clew.
  - The dinghy's lug yard at 75 % of a tack: twisted off to the wrong side, the yard's line ran through the mast, and the
    halyard's strop came up under the masthead light. The drawn twist of her lug is now held where the yard passes the mast
    on its own side (ship.js `shapeQuadSail`), and the masthead light (with the lights fitted) stands 4.5 cm higher on a short
    metal stalk above the truck. Seen: on the bad tack the yard lies against the mast instead of through it, and the top of
    the sail twists off a little less; the light sits on a stalk.
  - The ketch's main gaff and sail at 55 to 57 % of a tack: her mizzen is short, so the stay between the two caps ran below
    the main gaff's peak and crossed the gaff and the sail whenever they came over the middle. She no longer has that stay;
    the topmast stay between the mastheads stays. The rule is general (ship.js `capStayClear`: no cap-to-cap stay that
    would pass within 0.2 m of the forward mast's drawn gaff, centred); only the ketch loses one. Seen: one wire fewer
    between her masts.
- Timing on the shared machine: the standard full run (0 to 13, no `--fine`) took 18 min (partly alongside a browser test);
  `--turns --fine` alone 15 min. Together about 30 min, over the 25 min aim, so `--fine` stays out of the standard run and is a
  full-mode demo-check entry, "boat clipping (turns, fine)".
- Left: a look on Colin's PC at the dinghy (lights fitted) on the bad tack, the ketch's rig without the cap stay, and the
  classic's ensign in a gybe.

## Phase 12 task 1.1
The far coral chain's package, `regions/coral/` (region id `coral`, at {-90112, 77824}, half 8000), loaded by the region loader
(`KNOWN`, not dev) and shipped in the desktop build (`DIRS`). Home unchanged: no home file changed but the `KNOWN` row, the `DIRS`
entry and the module table's rows; trace IDENTICAL, home-same.mjs passes.
- Files: region.js (the contract; not to be edited again), layout.js (islands, zones, the steamer, climate, the named `SITES`
  with their depths, approaches), seabed.js (the shelf at about 34 m, the seamount flanks, the Long Reef and the Blue Edge, the
  blend to the open floor between 9.5 and 12.5 km), systems.js (a counting stub), and the empty data files with their shapes
  documented: life.js (1.4, 2.2), people.js and trade.js (2.3, 2.4), recipes.js and discs.js (2.5), story.js and wreck.js (2.6).
- The wind blows from about +x (`prevailingDir` 1.6). Ringwater is centred at (-1500, 300) with its rim 1750 m out, the Gate
  on the lee (-x) side; the Long Reef runs along x = 3000, z -4700 to 4700; Shearwater Isle is at (-4000, 4800).
- Ringwater's record carries the layout's word to the generator: `rim`, `rimW`, `lagoon`, `gate`, `gateW`, `gateDepth`, `motu`
  (the first, Brightwater's, the largest); Shearwater's carries `top`, `spring` and `colony`. The island shapes should blend to the
  shelf (seabed.js `SHELF`, -34 m) at their edge.
- `look.water.vis` is 140 m (dive.js VIS at home is 105 m); dive.js reads it from task 1.3.
- Deviation: the Blue Edge's zone (`coral-wall`) has kind `reef`, not `wall`. zones.js `KINDS` has no `wall` channel, so a `wall`
  zone would bake the water tint to black over it and spawn nothing. A task that gives zones.js a `wall` kind can change it.
- Placeholders: regions/coral/islands/ringatoll.js and highisle.js are stand-ins (a plain ring and cone from the layout's
  numbers, nothing drawn) so that the kinds resolve; tests/desktop/check.mjs fails on an import that finds no file. Task 1.2
  replaces both files. tests/region/coral-region.mjs runs its drawing checks once a generator no longer exports `PLACEHOLDER`.
- Left: `pkg.trade` and `pkg.sites` are new package keys outside region.js's contract comment (nothing reads them yet), and
  nothing reads `look.tint` yet.

## Phase 12 task 1.5
New far coral species, data only (docs/PHASE12.md section 4). Nothing at home changes: the home species list hashes the same
(272 species, sha256 3b74d03b78b0f2fa, before and after) and the trace prints IDENTICAL.
- `species/farcoral.js` grows from 6 to 16: bumphead parrotfish (protected, herd), bigeye trevally, titan triggerfish, redtooth
  triggerfish, pennant bannerfish, Clark's anemonefish, red bass, sea goldie (schooling anthias), grey reef shark (rod catch
  and release like every shark) and dogtooth tuna. All use existing plans, fin sets and patterns (the shark and the anemonefish
  use the low-level form of their home look-alikes, because `like` cannot reach across lists).
- `critters-species.js` gains the coconut crab and the fluted giant clam (both protected, look only).
- Home already has the giant trevally, the Moorish idol, the giant clam and a parrotfish, so their look-alikes are here under
  their own ids instead: `bigeyetrevally`, `pennantbanner`, `flutedclam`, `bumpheadparrot`.
- Journal rows are in `FAR_JOURNAL_NOTES` (species/journal-notes.js), not `JOURNAL_NOTES`: tests/species/caribbean.mjs requires
  every `JOURNAL_NOTES` row to be a home species. `attachJournal` reads both. The two critters are not passed through
  `attachJournal` (no encyclopedia lists them yet); their rows wait there for the module that does.
- docs/drafts/fieldguide.md has ten new sections (tests/species/fieldguide-node.mjs wants one for every far coral species).
- `tests/species/lineup.js`: `far=1` adds the far coral species and the critters to the lineup, so `ids=` can draw them.
- Gap found: `node species/validate.mjs` only reads the home list, so `farcoral.js` was never checked by it. Checked with a
  copy of the validator that reads `[...default, ...FAR_CORAL]`: No errors. Worth making `validate.mjs` do this (not done: not in task).
- Left for task 1.4 / region: none of the new species spawn anywhere until the region's `life.species` lists them; fight.js
  uses its generic profile for them (fight-model.mjs passes).

## Phase 12 task 1.2: the coral chain's island generators (wip/p12-islands, 15 December 2026)
- Two new kinds in `regions/coral/islands/`, in the islands/ contract (`shape`, `build`, `buildFar`), global kits only:
  - `ringatoll.js` (Ringwater): a reef ring 3.5 km across (the flat's centre line at 0.8 r; give r = 2200), three motu on the
    rim (the largest, beside the Gate, is the village motu), a lagoon 15 to 30 m deep with coral heads that keep 4.5 m over them,
    and the Gate: one pass on the lee side, flat-floored, about 150 m wide and 20 m deep from the lagoon to the open sea. Manta
    Rock is a bommie on the pass's flank, 50 m off its axis, its top about 9 m down. The windward outer face drops past 300 m
    within 400 m of the reef crest (the Blue Edge); the lee face is gentler. The rest of the flat is awash, so the Gate is the only
    way in for a keel boat.
  - `highisle.js` (Shearwater Isle): a worn high island about 0.2 km2 and 145 m high at r = 450, radial valleys, sea cliffs to
    windward with the seabird colony on the cliff top (a flock of gulls wheels over it), a beach and reef flat in the lee, and a
    spring: a still pool on a level terrace at the head of a lee valley.
- The island record may carry `wind` (the FROM bearing, as atlas CLIMATE.prevailingDir; default 2.0): the Gate, the cliffs and
  the colony follow it. Task 1.1's layout should pass `wind: CLIMATE.prevailingDir` on both records.
- Anchors for later tasks: Ringwater `lagoon`, `gate` (heading is the way in), `mantaRock`, `motu` (three), `village` (the lagoon
  shore of the largest motu); Shearwater `summit`, `spring`, `colony`.
- Size and the ledger: the near build traces the waterline only round each motu, and the far build draws the crest's surf from
  the plan, so nothing walks the 7 km square at fine cells. Both builds step in the kit's pace (shore.js makePace, stops on
  frameBudget.over()); stepped as world.js does (3 ms a frame), median step about 3 ms, worst under 35 ms here, better than the
  home Palm Ring on the same machine. Near: about 237 000 and 231 000 triangles (under the 250 000 near budget); far: 6 400 and
  8 000 triangles, about 20 to 120 ms each, in line with the home far builds.
- Test: `tests/region/coral-islands.mjs` (node, about 4 s) builds both from inline records and checks the lagoon depth, the
  closed ring and the Gate, Manta Rock, the Blue Edge, the spring and colony, the steps, the budgets and the far models.
- Integration with task 1.1 (after its merge): the placeholders are replaced. A new pure file, `regions/coral/islands/plan.js`
  (ringPlan, highPlan; islands/common.js only), says where the generators put things, and both the generators and layout.js read
  it, so the island SITES (the Gate, Manta Rock, Brightwater at the middle of the largest motu, the spring) are where the shapes
  are. The generators take the layout's `rim`, `gate`, `motu` (bearing and whole length; counts thinned so the near group stays
  under 250 000 triangles), `top`, `spring` and `colony`. layout.js: Ringwater r 2100 to 2200, Shearwater r 500 to 450, both
  `wind: CLIMATE.prevailingDir` and `floor: -34` (seabed.js SHELF: the outer slopes level out on the shelf, so there is no moat
  between 1.25 and 1.6 r; the Blue Edge is the Long Reef's, as 1.1 has it). The Gate faces the dead lee (1.6 + PI). Ringwater's
  1.6 r clears the Long Reef's back slope. tests/region/coral-region.mjs: the two WAIT branches are real checks now, plus a check
  that no placeholder is left and that both islands get the wind and the shelf.
- Left: a look on Colin's PC (the motu's palms, the Gate's surf gap, the cliffs and colony from the sea); a line for the tests
  in docs/TESTING.md goes with task 4.1's Phase 12 test map.

## Phase 12 task 1.7: wrecks.js reads region wrecks (wip/p12-wrecks)
- A region package's `atlas.wrecks` entry may now carry `loot` (bag items of its own, with a price), `era`, `pages` (its story)
  and `pick` points (loot, chest, money or page, in the hull's frame). The contract is in the header of wrecks.js; task 2.6
  writes the coral steamer against it. A galleon, schooner or steamer gets that type's interior with none of the home wreck's
  pickups, pages or salvage; another type gets the hull's colliders only, when it has pick points.
- Saved under `<wreck id>/<point id>` in `state.g.found`, so region wreck ids must be unique across regions. New loot is added
  to catch.js `LOOT_PRICES` when the wreck is first read this session; `api.stories` lists a region wreck's story after the
  home six once it has been read this session.
- How it runs away from home: wrecks.js stays home-bound and index.html still gates `update`. wrecks.js keeps the gate's
  wrapper (an accessor on `api.update`) and, away from home, runs its own region step after it: the region's wrecks stream,
  build, show their pickups and answer E (through the home E layer's "under" slot, so the gate still counts the step-aside).
  Region interiors hang in their own group (`wrecks-region`), since the gate hides `api.root` away; `measure()` counts both.
- The proving schooner (regions/test/region.js) has a loot point (a brass boat compass, new loot) and a one-page log.
  New node test: tests/wreck/region-node.mjs (streams her through the real zones.js, checks the compass is in open water in
  her hold with a clear way out, takes it, checks the bag, `state.g.found` and the save, reads the page, reloads).
- Home changes: none in behaviour. tests/wreck/check.mjs and stream.mjs give the same results as main.
- Left: region interiors have no fish, silt or exit motes (their meshes are in the hidden home group), and no salvage. A region
  story shows in the journal only once its package has been loaded this session, and new region loot sells at the fallback
  price after a reload until the region is loaded again (task 3.2 could save or preload it). No browser run in a region yet:
  that needs task 1.3's `?region=test` start.

## Phase 12 task 1.3
The systems ctx, a dev start, the water's visibility and the camera by region (wip/p12-ctx).
- **ctx for region systems.** index.html builds `regionCtx` and hands it to the loader (`ctx: regionCtx`); a package's
  `install(ctx)` gets `world`, `pkg` and: scene, renderer, camera, cam, state, player, boat, ocean, life, weather, sky, net, crew,
  menu, journal, map, inv, photo, dive, sfx, clock (a getter: read at install). The list is in regions/loader.js's header; no
  loader logic changed. tests/region/systems-ctx.mjs (node) checks the page's keys, the header's and what a system receives.
- **`?region=<id>` dev start.** Skips the title, `regionLoader.jump(id)`, the boat at anchor at the package's first approach,
  bow toward its first island (`?x=&z=&h=` in the region's metres override). tests/region/dev-start.mjs (one browser run).
- **`look.water.vis`.** dive.js `waterVis(look)`: a package's underwater visibility in metres, else `VIS` (105 m). Home, the
  open sea and the proving ground set none, so their fog is the same number as before.
- **photocam.js split.** The home places moved verbatim to photo-home.js (home-bound); photocam.js is now generic: its places
  are the current region's (`placesFor`: home's at home; a package's atlas islands, wrecks and its new optional `sights`
  `[{ id, name, x, z, y?, r, under? }]` elsewhere; none on the open sea), refilled on a region change, ids `<region>.<place>`.
  A photographed region place's name is kept in `state.g.photo.names`. wildlife.js gains `camera.tick` (its `updateCamera`),
  which index.html runs away from home where `wildlife.update` is gated, and its camera skips landlife.js's (home) animals away.
- **Home changes:** none intended. photocam.js is no longer registered with `homeBound`, so at home nothing differs; the home
  place list is identical (checked against the old module); dive fog at home is the same expression with VIS.
- Left: the region's own photo requests and pay (wildlife.js REQUESTS are home species); `sights` is not yet in region.js's
  contract comment (region.js is not this task's file).

## The voyage starts in play (wip/p11-voyfix, before Phase 12 task 3.1)
- The bug: in play `state.g.voyage` only existed during a watch. voyage.js made it when a watch started (`W.made`) and cleared
  it when the watch ended, and nothing else made one, so the stores, morale, the cook, landfall, the becalmed trader's water,
  the log line, chronometer and hold, and the planner's "Stores aboard" row never ran outside tests. voyage-e2e.mjs set
  `g.voyage` by hand, which hid it.
- The fix (voyage.js `lifecycle`): a voyage is made on the step the region goes from a content region (home included) to the
  open sea. A watch that carries her over the ring turns its own record into the voyage (its leg of the route log keeps going,
  now marked with the voyage). `from` is the region she left; `to` and `dest` come from the planner's waypoint when it is in
  another region. The stores are provisioned then (createStores, as before). It lasts across watches, sleep and saves until
  landfall (unchanged), back in the region she left included. Solo and the host only: a co-op guest never makes one.
- The planner's waypoint for another region now carries its global place (`gx, gz`, worldchart.js); voyage.js `destination()`
  uses it, so a cross-region voyage gets its route fronts (before, it got none in play). A home harbour picked from another
  region is no longer stored as a waypoint local to that region (map.js `setWaypoint` marks the current region).
- The wayfinder clash in the brief is not real: wayfinder.js's star path is `state.g.wayfind.voyage` (its `g` is
  `state.g.wayfind`), a different object from `state.g.voyage`, and save-migrate.js only touches the top-level one. Nothing
  was renamed and no save step was added; tests/voyage/lifecycle.mjs checks that a star path starts and lapses without
  touching `g.voyage`.
- Tests: tests/voyage/lifecycle.mjs (new, node, no hand-set record); tests/region/voyage-e2e.mjs now sets the planner's
  waypoint instead of `g.voyage` for both passages and counts the stores from the ring crossing. docs/PLAYER-GUIDE.md section
  13 and the 0.9.5 What's new notes say how a voyage starts and that the stores run down.
- Left: a guest has no voyage of its own, so "Join the fleet" charges no stores (it never did in play); the voyage-less sea save
  of an older build (none was released) gets no voyage until she next crosses a ring. Colin's PC: a crossing to the proving
  ground and back with the HUD stores line and the planner's "Stores aboard" row.

## Phase 12 task 1.4: species by region
- A region package's `life.species` (null, or a list of group names from species/index.js `GROUPS` and species ids) decides
  what spawns, bites, sells and is listed there. `speciesSet(list)` in species/index.js turns it into ids (names that match
  nothing are reported once on the console). sealife.js keeps the current region's set: `listedHere(sp | id)`,
  `regionSpecies()` (ALL_SPECIES itself at home), `regionSpeciesKey()` for caches, and `FAR_SPECIES` (FAR_CORAL resolved; a
  `like` may name a home species). Home (life.species null) is the default list, exactly as before.
- regions/coral/life.js lists `'farcoral'` (whatever species/farcoral.js exports) and about a hundred home species that also live
  on Indo-Pacific reefs and in the ocean round them. No Caribbean, Atlantic, kelp or temperate species.
- sealife.js: the far coral swimmers get populations after every home one (home seeds unchanged); a species gets its zones only
  where the region lists it; the roster draws keys and rarity counts rare species only for the region's species.
- fishing.js: `rodSpecies()` (bite tables, warm-up) follows the region; the nets get `regionSpecies()`. catch.js prices the far
  coral species, so `speciesById`, the market's PRICES and the journal know them everywhere.
- journal.js (listing only): a far coral species has a page; the encyclopedia lists it where the region lists it or once it is in
  the journal. The sets and their rewards still count the home book only.
- Home change, deliberately: save-migrate.js runs Phase 8's species moves (species/legacy.js) only on saves older than version 3.
  Before, they ran on every load and would have turned a far coral humphead wrasse into a blue parrotfish on the next load. Every
  version 3 save was written by a build that had already moved them; the v0 and v1 fixtures still move (saves-node, migrate-node).
- species/validate.mjs now checks `[...default, ...FAR_CORAL]` (the gap task 1.5 found); far coral species are left out of the
  home zone loads it prints.
- Proof: tests/species/region-species.mjs pins hashes, from main before the change, of the home lists, the rod list, 180 bite
  tables, the home prices and a seeded 200 s sealife run along a path through five home zones (which species woke and where
  every animal is). Also: coral spawns far coral species and nothing unlisted, bites are listed species, back home is home, far
  coral fish, records and journal pages survive a save and a load.
- Not done here: Brightwater's stall list (task 2.4: market.js still lists the home BONY board; a far coral fish sells at its own
  price anywhere), reef-life.js, critters.js, encounters.js, schools.js and missions.js still read the home lists (2.2 and later).
  The journal's "The whole sea" set does not include far coral species.
## Phase 12 task 2.2: the big animals of the far coral chain
- Data: `regions/coral/life.js`, a block of its own below task 1.4's `LIFE` line (`LIFE.stations`, `lagoons`, `whaleSharks`,
  `sharkPatrols`, `colonies`), every place from layout.js SITES or the generators' plans (islands/plan.js).
- Manta Rock (reef-life.js): `createReefSites` answers the zones.js outer-reef hook for a region zone reef.js has no plan for with
  the region's own life sites (`regionLifeSites(zone)`), streamed within 360 m and dropped past 520 m. The station is the
  bommie at SITES.mantaRock (top 8.9 m): three mantas circle it and take turns to hang over it while cleaner wrasse work it (the
  outer-reef station code). New profiles `region-station` and `region-lagoon` are `bigOnly`: none of the home reef's Caribbean
  schools, eels, crabs or critters. Every other profile builds exactly as before (the same calls in the same order).
- Turtles (reef-life.js): three green turtles graze nine bommies on the lagoon floor 350 m inside Brightwater motu (21.7 m deep),
  breathe by day and sleep by night, and stay in lagoon water.
- Whale sharks (encounters.js): a region's own kinds (`regionKindsOf(pkg)`), tagged with its id and rolled beside the open-sea
  table there; at home nothing changes (KINDS hash `ee49b966685cce39`). In coral, a diver or swimmer at the Gate or the ground
  off it from 12:30 to 17:30: 6% a check (every 4 s, after the usual gaps), so about 4 in 5 three-minute afternoon dives meet
  one. Shared in co-op as every encounter (share / follow).
- Grey reef sharks (sharks.js): a new kind `greyreefshark` (the far coral species, its model from species/farcoral.js; the
  reef shark's nervous numbers), placed only by a region's patrols, never by the census. The Blue Edge patrol: 11 sharks, each
  with a 700 m beat on the line 240 m out from the crest; where each is on its beat is a function of the game clock, so every
  player sees each patrolling shark in the same place. They leave the beat only to come and look at a diver.
- Seabirds (birds.js, outside the row's files: a minimal edit, no other wave 2 task owns it): island-life.js places no birds
  away from home, so a region's `life.colonies` are placed by birds.js itself from the ground when the focus comes within
  1500 m and dropped on a region change. Shearwater Isle: masked boobies nesting on the cliff top, white-tailed tropicbirds on
  the ledges, brown noddies, a sooty tern crowd over the colony and brown boobies fishing off the point. Seeded per colony.
- Test: `tests/region/coral-life.mjs` (node, about 2 s): home unchanged (no site, kind, patrol or colony; the encounters pin),
  the station at Manta Rock and its turns, the turtles in lagoon water through day and night, the whale shark's odds by place
  and hour and the co-op replay, the sharks along the Edge and alike for two players, the colony's nests on the windward cliffs.
- Home changes: none in behaviour. Code that runs at home: a `small` flag in createReefLifeGen (true for every home profile),
  `out.greyreefshark = 0` in the shark census, a skip of the patrol kind in the census loop and in `prewarm` at home, an empty
  region-colony check in birds.js every half second.
- Left: a look on Colin's PC (mantas over Manta Rock, the turtles, a whale shark at the Gate, the sharks on the wall, the colony
  from the sea). The reef-life sites and the sharks still react to each player's own diver, as at home, so in co-op a station's
  manta turns and a shark that comes to look can differ between players; the encounters and the patrol beats are shared.

## Phase 12 task 2.1: the giant reef and the Blue Edge (wip/p12-reef)
- What the hook did before: zones.js asks reef-life.js `createReefSites.buildReefFor(zone)` for every region reef zone, which asks
  reef.js `buildReefFor`, which knew only the home sea's `PERSONALITY` ids. So all three coral reef zones (the Long Reef, the Blue
  Edge, Ringwater) were declined and had no coral at all (checked headless on main 0bb0279).
- Now reef.js hands a zone it has no personality for to corals.js `regionReefFor` (one line). corals.js section 11 builds it from
  the region's plan, regions/coral/reefs.js (data: 3125 cells about 40 m along the reef in 12 bands, an Indo-Pacific zonation and
  palette on the home kit, 28 dive sites). The plan is reached by a dynamic import on a region change, so nothing of it loads at
  home, and home has no plan, so nothing answers there.
- Each cell streams in two tiers through the frame's build ledger (`corals:<zone>` takers, 3 ms): far (within 460 m) reef rock
  and colour lumps, the cheap LOD that reads from the boat and across the water; near (within 95 m of the camera in 3D) the coral
  itself. On the Blue Edge: rock outcrops, overhangs with sun corals and black coral under them and fans on the lip, giant sea
  fans and whips standing off the face, colour down to 135 m and rock below. The terrace, the crest, the spur-and-groove front,
  the back reef, Ringwater's outer face and windward wall, its lagoon side, the lagoon's coral heads (sand, rubble, grass and
  pens between them), the Gate and Manta Rock each have their own band. Drawn instanced in three pool sets with the kit's own
  static and sway materials (no new shader); colliders on the rock and the big colonies (`collide`, `solidTop`).
- Joined with task 2.2 (reef-life.js, a minimal edit): when reef.js returns a region reef, `forZone` also attaches the zone's own
  region life sites (`regionLifeFor`, life.js stations and lagoons) to the same handle: they update and dispose with it. Before,
  2.2's sites came only when reef.js declined the zone. At Manta Rock both the coral and the cleaning station build.
- The plan's own dive sites are not handed to reef-life.js (`REEF_LIFE = false` in reefs.js): reef-life.js's site profiles are the
  home sea's Caribbean schools, which 2.2 keeps out of the chain. The site code works (the test turns it on) for when there is an
  Indo-Pacific profile.
- Small changes inside corals.js that home code runs through, behaviour unchanged: `Pool` takes an optional spec and optional
  near/far, `sz` scale; `PoolSet` an optional extra-kinds map; `placer` an optional colour function; `dressSite` returns an empty
  handle for a region reef site. The home coral reefs hash as on main (18d96ba0, 13787 colonies).
- Test: `tests/coral/region-node.mjs` (node, about 10 s; `--quick` skips the home hash and four views): home unchanged, the plan,
  the hook, five views (the wall dive, the wall from the helm, the crest at the helm, a lagoon head, the Gate) within 0.45 M
  triangles and 90 calls of the dressing (measured 32 to 128 k, 17 to 27 calls), the wall's face in view, collisions, the joined
  life at Manta Rock, the same reef on a second visit.
- Left: the browser views.mjs wall view and `REGION_BUDGET.coral` (task 3.4); a look on Colin's PC; reef fish of the chain's own
  (an Indo-Pacific reef-life profile, then REEF_LIFE on). Build steps are mostly under 1 ms, but this machine was loaded and a few
  steps a view measured 4 to 12 ms; the kit's own kinds (built at home in the first seconds) take up to 10 ms a step on a
  `?region=` start that skips home.
## Phase 12 task 2.5
Recipes and music for the far coral chain.
- **Five dishes** (regions/coral/recipes.js `DISHES`, text by docs/WRITING.md): bluestripe snapper in coconut milk, triggerfish baked in pandanus,
  trevally with taro and coconut, smoked titan triggerfish with taro, dogtooth tuna in coconut cream. Pantry goods `taro` and `pandanus`
  (cooking.js PANTRY, at 'coral', 4 and 3 coins; the Brightwater stall of task 2.4 should sell them; neither home market lists them).
- **cooking.js split.** `RECIPES` stays the home list exactly. The coral dishes are `REGION_RECIPES`; `RECIPES_ALL` (cook lists, the
  experiment, the cookbook) and `RECIPE_BY` include them, so a learnt dish is kept in a save, cooked and sold anywhere. `BY_ID` also holds
  FAR_CORAL (names, food groups). The Gullhaven teaching list skips them; the cookbook shows one once learnt.
- **Teaching.** `cooking.api.teach(personId)` (pure: `learnFrom(c, personId)`, `taughtBy(personId)`) teaches the dishes the package's
  `recipes` ([{ id, teach: person id }]) gives that person; free, says so, saves. **Task 2.3 needs to** give people.js these ids and call
  `cooking.teach(id)` from their talk (and set `teach: recipe id`): bw-mere (snappercoconut), bw-losa (triggerpandanus), bw-tavita (trevallytaro),
  bw-kofe (smokedtitan), bw-ioane (dogtoothcream). Names in `TEACHERS`.
- **Three discs** (regions/coral/discs.js, original: Brightwater evening, a ukulele piece, mood town 98 bpm; The Helford's bell, mood night 52
  bpm; Blue Edge drift, mood day 86 bpm). discs.js: `REGION_DISCS`, placed only while `REGION.pkg.discs` lists them (kind `spot`: on land, or the
  seabed search round a fixed place with `pull`); they hang in their own group (`api.regionRoot`) and the module's `update` and E layer run
  away from home for them only (the same wrapper as wrecks.js). Found discs are in state.g.discs, listed on the Discs page (13 once one is
  found or while in the region) and play anywhere. The village disc lies on the sand 12 m east of SITES.brightwater (task 2.3 may move the
  village a little: change `x` in coral/discs.js); the wreck disc is 16 m abeam of the steamer, a free pickup, not a pick point.
- Tests: tests/cook/coral-cook-node.mjs (node, about 40 checks). cook-node.mjs, integrate/node.mjs and the home disc list are unchanged.
- **Home changes:** none intended: RECIPES, the starting cookbook and the Discs page's ten are as before; two PANTRY rows at 'coral' and two
  prices are the only additions that exist at home. Not verified: the three tunes by ear (headless Chromium has no speakers), the village
  disc against the finished village, and tests/audio/discs.mjs (browser, not run on this machine).

## Harbour disc on the terrace table (fix)
- The harbour disc was put at ground + 0.82 m, but the table is placed by groundFrame/onGround (sunk by the lower ground sample, tilted to the slope), so on the sloped terrace it floated about 7 cm. discs.js now uses the same frame (groundFrame from town-kit.js) and the real top height (0.795 m), tilted with the table. Town look unchanged; tests/audio/discs.mjs passes (gap 0.012 m).

## Phase 12 task 2.3: Brightwater, the lagoon village (wip/p12-village, 15 December 2026)
- Files: `regions/coral/village.js` (new), `regions/coral/people.js` (the stub filled), `regions/coral/systems.js` (the village
  installs in a function of its own, `village(ctx)`, in a list task 2.6's stones can join), dressing hooks in
  `regions/coral/islands/ringatoll.js` (a few lines), a `// Phase 12 task 2.3` row in regions/modules.js.
- The plan (`villagePlan(I, H)`, pure, only for the ringatoll record whose first motu is `brightwater`): on the lagoon shore of
  the largest motu, measured from the waterline the island's own ground gives. Five shore houses on short stilts facing the
  lagoon; three stilt houses over the reef flat (about 0.8 m of water under them at mean level) on walkways square to the axes so their walk
  rectangles are exact; an open-sided meeting house with a hipped thatch roof behind the green; a canoe shed on the beach with two
  outriggers on chocks and one drawn up by its slip; an earth oven under a lean-to, fish racks, a net-drying frame, a taro patch.
  The jetty: a coral-rubble causeway across the flat, then a 24 m timber jetty (shore.js addDock: its walk, piles and berth, so
  docking.js moors at it) to 3.1 m of water at the lowest spring tide beside its head, as the home atoll's dock.
- Built into the island's own merged props mesh (mats().solid: no new material, no new draw call), in the island's slices (the
  near group of Ringwater is 234.5 k triangles, down from 239.2 k: the motu scatters less where the village stands); a far model
  of 192 triangles joins buildFar. The waterline the plan stands on is measured in the island's
  own paced steps (`prepareVillage`), so no village step is longer than the shore kit's own. Walk, boxes, obstacles, docks,
  anchors (`brightwater`) and a landmark go into the island record.
- For task 2.4: `KEEPER = 'akesin'` (people.js); village.js `STALL { x, z, ry, r }` (a clear gravel pad by the green, r 3.5 m)
  and `CANOE_SHED { x, z, ry, w, d, door, slip }`. Both are read on first use from the package's Ringwater. The village system's
  `person(id)` and `talk(id)` are on `regionLoader.regions.get('coral').sys.parts.village`; a talk emits `state.emit('villagerTalk',
  { region, who, n })` for task 2.5's teaching.
- The people: twelve (people.js), names of the village's own (two or three syllables, most ending in a consonant, so none sound
  like the Tavari). Each has a home, a day of four to eight parts at the village's places, barks by bark-rules.js situation and
  three talk lines, the first a real piece of help that matches what other tasks built (Manta Rock, the whale sharks off the Gate
  in the afternoon, the trevally in the pass, dogtooth tuna past the Long Reef, the Shearwater spring, the stall's list).
- Where a person is is a pure function of the game hour (`whereAt`): they walk the village path at 1.2 m/s (an old person 0.8 of
  it) along their route and stop at their place; co-op guests follow the host's clock, so every player sees the same person in the
  same place. Talking stops a person for four seconds (a local difference only).
- The system: people are built one at a time (a character.js rig, about 70 ms each on this machine) once the camera is within
  900 m of the green, as a taker of the frame-build ledger; drawn within 220 m, posed within 90 m (folk-acts.js villager acts:
  mend, coil, saw, hoe, haul, gut, knead, watch, carry, hammer, listen), indoors at night. E talks; barks show over their heads.
- Tests: `tests/region/coral-village.mjs` (node, a few seconds): the people and their text, the plan (houses on land or over shallow
  water, walkways within a step, the jetty's depth, the stall clear, the shed's slip), the island built with the village and the far
  model, every person on land or a deck every game minute of the day and within their pace, the system with and without a scene.
  `tests/region/coral-village-walk.mjs` (one browser, about 100 s): ?region=coral with the boat put off the jetty (the dev start
  puts her off the Gate), ashore on the green at 10:00, the people built and drawn, the jetty and a veranda walkable, the keeper's
  line; two pictures in p3shots/dive/.
- Found on main, not fixed here: in the coral chain terrain.js's ground shader fails to link once (`vTwShoreK` and `twWetK`
  defined twice: the shore and wet patches applied twice to one material). The walk test prints it as KNOWN.
- Home changes: none. Nothing here runs at home.
- Teaching (task 2.5): five people carry `teach` (nauren snappercoconut, halisen triggerpandanus, kesol trevallytaro, paivan smokedtitan,
  okelan dogtoothcream); talking to them calls `cooking.teach(person id)` (ctx.cooking, else window.__tw.cooking: the region ctx has no
  cooking key). regions/coral/recipes.js TEACHERS was remapped from the bw-* ids to these people (outside this task's files). The village
  disc (12 m east of SITES.brightwater) is on clear land, but about 39 m from the meeting house and 60 m from the nearest house.
- Left: a look on Colin's PC (the village at noon and dusk, the people at work, the jetty from a boat); the 70 ms rig builds are
  twelve hitches while sailing in (each booked to the ledger, a third of a second apart): worth a cheaper rig for far people or a
  build during the crossing warm if 3.4 finds them.

## Phase 12 task 2.4: trade in the far coral chain (wip/p12-trade)
- The Brightwater stall (regions/coral/trade.js, data and pure rules; trade-ui.js draws it). It wants salt, rope, iron and dried fish:
  economy.js trade goods carried as cargo (salt, coir rope, handled adzes as the iron, salt fish), unloaded only while the boat lies within
  150 m of the stall (the jetty). It sells coconut, taro and pandanus into the cooking pantry (task 2.5's goods) and pandanus mats and
  pearl shell into the bag as finds, which the Driftwood Key market buys (market.js PRICES gains `loot-pandanusmat` 30 and
  `loot-pearlshell` 48; the stall asks about 12 and 20). It buys the far coral fish (species/farcoral.js with a catch.js price) at their own
  price by weight and freshness, and no home fish.
- Prices move as at home: market.js's daily swing (now exported as `todayMultOf(id, day)`, the same numbers; the stall's `daySwing` is
  checked against it), and supply as the quay market's (3 % a unit, fading 45 % a day, 55 % to 135 %). A line it sells has a stock that what
  you buy takes, and the village makes it again over the days.
- Opening it: talking to the keeper (people.js KEEPER, village.js talk emits 'villagerTalk') opens the stall while her day puts her there
  (6:30 to 18:30); otherwise she says her hours. The trade system is a part of the coral systems (systems.js: `trade`, installTrade with
  village.js STALL and CANOE_SHED).
- The canoe shed: E at its door opens the shipyard as a region yard (`openShipyard({ x, z, r, name, yard: 'coral' })`, at its slip). shipyard.js
  `listedAt(T, yard)`: a region yard sells only the tiers with `regionYard` equal to its region, every other yard only the tiers without one;
  a boat you own is listed everywhere (so you can sail, repair or sell her anywhere); buying a tier at the wrong yard is refused in words.
  Until task 1.6's outrigger (`regionYard: 'coral'`) lands the shed says no boat is for sale and still repairs.
- Co-op: the stall's record is the host's (state.g.regionTrade.coral in the host's save); the host publishes it (w['rstall.coral']), a guest
  prices from it and its trades go to the host (net request 'rstall', checked); money, cargo, pantry and bag are each player's own.
- Fixed outside this task's files: village.js tags its people's E with `region: 'coral'`, so E talks to them in the chain (the gate treated
  them as home entries and skipped them); tests/region/coral-region.mjs reads the table's folder rows (`species/*`), since trade.js imports
  species/index.js for the far coral list; regions/coral/systems.js installs the trade part.
- Tests: `tests/region/coral-trade.mjs` (node, a few seconds): the lists, the prices and stock, the stall's buttons headless, co-op host and
  guest, the keeper's hours and the shed, a stand-in regionYard tier, and home's prices and yard list as before.
  `tests/region/coral-trade-walk.mjs` (one browser, about two minutes): ?region=coral, E to the keeper opens her stall, buy taro, sell a far
  coral fish and two sacks of salt on the panel's buttons, E at the shed opens the shed's yard.
- Home changes: market.js PRICES has the two finds' ids (nothing else in it changes); shipyard.js's Boats tab filters by `listedAt` (every
  boat on main has no regionYard, so home lists exactly what it did). Nothing else runs at home.
- Left: the save of the stall (task 3.2: state.g.regionTrade is saved with the game and cleaned on read, no version step needed); four
  players at the stall (3.3); a look at the panel on Colin's PC. A player's own dried fish (preserved bag fish) is not bought, only salt fish
  cargo; the livewell bonus is not paid here.

## Phase 12 task 3.1: the first real voyage to the far coral chain
- Hearing of it (town.js, rumour only): `FAR_RUMOURS` adds Old Tam's talk of the chain to the tavern's pool ("about 120 km
  south-west of here", worked out from regions/loader.js `KNOWN` and Gullhaven). From day 7 he tells it first, until it is heard
  or the chain is known some other way. Hearing it emits state `heardOf` ('coral', 'heard').
- Its chart (charts.js): "Chart of the far coral chain", 450 coins, in the market's Charts tab. A chart may now carry `region` (a
  `KNOWN` id) with its `area` in that region's metres. map.js applies a chart only in its own region (home charts: at home, as
  before) and applies a far chart's area and islands the first time you come into the region.
- The world chart (worldchart.js): `learn(id, state)` writes what the loader knows (the place) at once, then the name, size and
  approaches from the package, so the planner offers the chain's three approaches. It listens to `heardOf`, to `chart` (a far
  chart: charted) and to `load` (a save that owns the chart), and charts a known, non-dev region on arrival. Dev regions (the
  proving ground) and unknown ids are never written.
- The waypoint's origin mark (closes the BACKLOG gap "The waypoint has no origin mark"): worldchart-rules.js `markWaypoint` and
  `waypointHere`. Home still saves `{ x, z }`. Away a waypoint carries `region`, `ox`, `oz` (the origin in 4096 m steps) and
  `gx`, `gz`; map.js reads it again when the save's waypoint or the origin changes, so one clicked on the open sea marks the
  same water after a shift. The map (and its edge marker) also shows another region's waypoint and a home one from away, at
  their global place. voyage.js (outside the row, two conditions): the destination reads `gx`, `gz` first, and a waypoint of
  the open sea is not a voyage's region.
- Signs of land (encounters.js open-sea table): on the open sea the land is the known regions' islands, put in local metres
  through the origin (`landIslands`; a package is imported when its centre is within 60 km). Within 30 km of a shore (the last
  few hours of a passage on watch) a new kind, **Coconuts drifting from land** (by day, on a voyage, 4% a check), and the land
  birds (dawn and dusk) point at it, said against the bow. Mid-ocean there is no land within reach and neither comes. Like the
  other open-sea meetings they end a watch. The journal's open-sea list has eight entries.
- Co-op: what you know is your own save's. A guest hears the rumour and buys the chart for themselves; a guest who crosses with
  the fleet has the chain charted on arrival, as the host has. The waypoint and its mark are per player, as before.
- Tests: `tests/voyage/farsea.mjs` (node, about 8 s): the rumour on the real town and game state, the chart, arrival, the
  waypoint mark across shifts, the landfall cue near the chain and not mid-ocean (seeded runs of 3000 checks).
  `tests/region/voyage-coral.mjs` (one browser, about 4 min): the rumour by a real click, the World chart's Destination list
  and "Set waypoint" by real clicks, a watch out over the home ring and 30 km on with five origin shifts, the map's waypoint on
  the Gate through each, a map waypoint set at sea kept through a shift, no console errors. `--full` (about 3.5 min) sails on
  across the chain's ring (the region loads and is charted), puts her at the Gate's approach (34 m), anchors, and landfall closes
  the voyage with its leg named "The far coral chain". The return voyage is not in this test (voyage-e2e covers one home).
  tests/voyage/chart.mjs: the open-sea table check now names the coconuts (eight kinds) and the Encounters page count reads the
  table's length.
- Home changes: the rumour pool has one more entry (a different pick on some days); from day 7 Tam tells of the chain once. The
  Charts tab lists one more chart. On the open sea near home the birds and coconuts can now point home (before, no land counted
  out there). Everything else at home is as before (trace IDENTICAL; home-same, encounters and the home table hash unchanged).
- Left: compass.js still shows only a home waypoint (the map and its edge marker show the others); the player guide's section 13
  (the planner, the chart, the coconuts) for task 4.1; the voyage seen and judged on Colin's PC.

## Phase 12 task 1.6
The reef outrigger (outrigger.js): a 7.5 m dugout-style canoe with one float on two booms to port, a slatted platform over
the booms, a low boomed sprit sail and a steering paddle over the starboard quarter. ship.js draws her through hooks like the
junk's (a small open boat, `SMALL.outrigger`); shipyard.js appends her with `TIERS.push` and finds her with `tierOf('outrigger')`;
she carries `regionYard: 'coral'`, so task 2.4 sells her at the Brightwater canoe shed only. Rowing.js works her paddles
(`OUTRIGGER.row`), parts2.js stows two casks on her platform, mangroves.js gives her 5.8 m of canal room (her float), and her
rows are in voyage-polars.json and regatta.js POLARS. Handling uses existing tune keys only; ocean.js has no float term.
- Seen at 7 m/s: 10.3 kn on a beam reach, 4.9 kn at TWA 45, 180 degrees in 4.6 s, heel 6.0 degrees close-hauled.
- She fits White arch and Shell passage by the cave rule (low mast, 0.3 m draught); tests/caves/fit.mjs now expects her there.
- Left: a look on Colin's PC at the float end-on (it reads as a dark blade from astern), and the paddles, which are drawn with
  the oar code and stow inside the hull rather than on the platform as the plan describes.
- Gaps: the float is drawn only, it adds no righting moment or drag; she can heel to starboard as any monohull does.

## Phase 12 task 2.3 follow-up: the coral chain's ground shader link error

- Cause: world.js setRegion (`newTiles`) makes a fresh set of terrain tiles on the one terrain material at every region switch, and
  terrain.js `createTerrainTiles` called `patchWetSand` each time, so the wet-sand and far-shore code went into the shader once per
  switch (`vTwShoreK`, `twWetK` and the rest declared twice: the program fails to link). The program cache key (`tw-tw-terrain-...`)
  does not change with the patch, so a program already built at home was reused and nothing showed; starting straight in a region
  (`?region=coral`) built the program from the doubled patch. Nothing coral-specific (look, seabed, origin) was involved.
- Fix: `patchWetSand` patches a material once (a WeakSet). Home and the proving ground get the same single patch as before.
- Tests: tests/shore/far-shore.mjs checks three sets of tiles on one material patch it once (fails on main: twWetK 3).
  tests/region/coral-village-walk.mjs no longer allows the error as KNOWN: no console errors at all.
- The Blue Edge at 25 m (crestX(800) + 245, looking west and down, 11:00): the terrain now draws there, but the view still reads as
  nearly empty blue: the floor and terrace take the water's own blue, low-poly coral heads show only as dark shapes, and bluewater.js
  (sea depth 48 m under the diver, k about 0.55) lays its veil 4 m over the highest nearby seabed. The wall-dive look is not
  explained by the shader error; it needs a look at the deep-water tint and the veil over a wall.

## Phase 12 task 2.7
Village boats in Ringwater (regions/coral/boats.js, installed by one entry in regions/coral/systems.js): two reef outriggers fish
the lagoon (a slow trolling circle each, 75 m across, one off Brightwater and one mid lagoon) and two sail between the motu (a
lane out and a lane back, 45 m either side of the line, rounded turns; Brightwater and the little motu, and the windward motu and
Brightwater). By day (6 to 19 h) all four are under way; at night the sailing boats lie at a berth with the sail down and the
fishing boats drift where they were. Where each is comes from the game clock alone (`boatAt(i, t)`, t = (day - 1) * 1200 + time as
traders.js `clockNow`), so every player sees them in the same place; the long lane makes half a lap a day (she lies at the far motu
overnight, sails back next day).
- Water: every path stays 200 m inside the reef flat's inner edge (least measured 172 m) over 5.7 m or more of water (the coral heads
  are 4.5 m or more under; the test samples a 9 m ring round every point of three days).
- Far model (`buildFarOutrigger`, in the style of trader-boat.js `buildFarTrader`): one vertex-coloured mesh from outrigger.js
  `OUTRIGGER` (hull lines, float, booms, platform, mast, boom, sprit, sail, a sailor), 374 triangles with the sail up and 408 with it
  furled, one draw call a boat, four drawn at most. Built one mesh a frame, from the frame-build ledger ('coral-boats', 0.5 ms, only
  with the camera within 5 km of the lagoon).
- Test: tests/region/coral-boats.mjs (node only, ALL PASS).
- Left: the near model. outrigger.js `buildOutrigger` and `buildSprit` need ship.js's KIT, which a region package cannot import, so
  a boat close by is the same far model; the ctx has no key for the ship builder. They ride the swell by `ocean.heightAt` if the
  ctx has it but leave no wake (ocean.hulls) and do not use the sailing code. Not seen on a screen: the sail's side and the paint.
- Needs Colin: a look at the boats from the Brightwater jetty and from the Gate, and whether four is enough.

## Phase 12 task 3.2: save and load in the far coral chain (wip/p12-save)
- What the chain adds to a save already rides in `state.g` and needed no save version step: every field defaults through its owner
  (a save without them loads as an empty stall, the starting cookbook, no discs): the stall's record (`state.g.regionTrade.coral`,
  stock and prices both follow from it), the dishes villagers teach (`state.g.cook.known`), discs (`state.g.discs`), the wreck's
  finds and pages and the reef stones read (`state.g.found`, '<wreck id>/<point id>' and 'coral-stones/<id>'). Village goodwill:
  none exists (village.js counts talks for the session only), so there is nothing to save. state.js and save-migrate.js are unchanged.
- The four load places work through Phase 11's load road as it stands: at the village (on foot on the green), diving on the Blue
  Edge (the boat anchored on the terrace behind the Edge, at about 26 m; she resumes at the helm, as a save made in the water does at
  home), at anchor mid-lagoon and aboard at the helm by the jetty. The chain's `at` is whole 4096 m steps, so the saved origin is exact,
  and Ringwater's ground answers at once after `enter`, so an on-foot save is judged on land before the island streams in.
- Fixed: the coral wreck's own loot is priced in catch.js LOOT_PRICES from the start (a static import of regions/coral/wreck.js, data
  only), so it sells at its own price after a reload and at home. Found while fixing it: market.js copies LOOT_PRICES into PRICES when it
  loads, so a price wrecks.js adds later in the session (the proving schooner's compass) never reached the market's stall in the first
  place; not changed here (market.js is not this task's file). A one-line fix there (`PRICES[id] ?? LOOT_PRICES[id]`) would also change
  any home price added after market.js loads (nestclimb.js's feathers, if they load after it): check before doing it.
- Tests: tests/region/coral-saves-node.mjs (node, a few seconds) and the fixture tests/saves/fixtures/history/v3-coral.json (a v3 save at
  Brightwater; regenerate with TW_WRITE_CORAL_FIXTURE=1). tests/region/coral-saves.mjs (one browser, about 110 s): four saves made in the
  page, the village one Continued in a fresh page with a real click (no frame at home), the other three loaded in turn.
- Task 2.6 (wip/p12-story, not merged): the stones are checked as their saved keys; when regions/coral/stones.js is present the node test
  also reads them back through its thread, and the loot-price check runs once wreck.js has loot. Both were run on a local merge of that
  branch and pass. **When 2.6 merges after this**, its tests/region/coral-story.mjs check "at home ... her loot is not priced yet"
  fails by design: the loot is now priced from the start. That check should read "is priced from the start".
- Aboard: the reef outrigger (task 1.6) landed on main while this task ran; the browser test makes her the player's own boat (the tier
  with `regionYard: 'coral'`, found by that, not by number) and the aboard save loads back in her.
- Home changes: none. catch.js adds nothing on main (the coral wreck has no loot yet): the market's price table hashes the same as main.

## Phase 12 task 2.7 (near boats): the village outriggers up close (wip/p12-boats-near)
- A new region systems ctx key, `boatKit` (boatkit.js, `createBoatKit({ ocean })`, made once in index.html and listed in the
  regions/loader.js header): `tierOf(id)` and `build(id, look)`, a full boat of any yard tier from the ship builder (buildBoatModel +
  refitBoatModel, as traders.js builds its near ships, the bow roller put back after), with `set({ dt, t, awa, aws, hoist, d })` for her
  sail each frame, `show(on)` (her wake through ocean.hulls) and `dispose()`. A region package uses it instead of importing ship.js.
- regions/coral/boats.js: a boat within 300 m has her full reef outrigger built (one a frame, through the 'coral-boats' ledger taker,
  after the far meshes); within 150 m she is shown full (dropped past 170 m), at most two at once (the nearest), the rest far. Her sail
  is set on the tack her course gives with the page's wind (`windOn`: + from port, the boom to starboard), furled when she fishes or lies
  at night. Full models stay built while the region is up and go with dispose. No kit in the ctx: the far models only, as before.
- Brightwater's fishing boat now trolls off the village jetty (her circle 153 m inside the reef flat, phased to pass 137 m from the
  jetty's end at 10 h) so a canoe comes up close from the village; the path tests are unchanged and pass.
- Open: building a full outrigger is about 0.1 to 0.3 s in one frame (node: about 280 ms cold), the same hitch as a trader's near model;
  3.4 should look at it in hitch-path. The helmsman is the builder's default sailor (the player's look), not a villager. The boats follow
  fixed paths whatever the wind, so a sailing boat on a lane head to wind is drawn with her sail luffing.
- Home changes: index.html imports boatkit.js and makes the kit (it builds nothing until a region system asks); nothing else at home.

## Phase 12 task 3.3: four players in the far coral chain
- Bugs found and fixed, each in the module that owns it:
  - trade-ui.js: the host published the stall as `w['rstall.coral']`. A presence key must be an identifier (net-transport.js
    `presenceProblem`), so the room (and the local fake) refused the host's whole presence after the first trade at the stall, and
    the guests lost their host. The key is now `rstall_<region>` (the net request is still 'rstall').
  - trade-ui.js: a guest priced the stall on its own save's day, so its prices swung differently and the stock it saw recovered on
    its own clock (a guest on day 300 saw the host's day-9 stall full again). A guest now counts the stall on the host's day.
  - sharks.js: the Blue Edge patrol ran on `day x DAY + time` of each player's own save, so a guest saw each patrolling shark more
    than 100 m from where the host saw it. The patrols (only they; the census is as before) now run on the host's day for a guest.
  - Both use the new net.js `sharedDay(net, day, time, daySec)`: the host's day (w.clock.day) as a guest should count it, the side of
    midnight following our own time; solo, host, or an old host: our own day.
  - voyage.js (outside the row, one line each): a region's name inside a sentence starts lower case ("at the far coral chain", not
    "at The far coral chain") in the landfall notice, Join the fleet and the turn-back words (`nameInText`).
- Room aboard (crew.js, with one line in shipyard.js): `TIERS[i].carries = n` gives a boat a limit; shipyard.js puts it on the boat as
  `boat.carries = { n, name }`. The host gives places to n players at most (itself included); one more hears "The reef outrigger
  takes two, and both places are taken. There is no room aboard for you." and stays in the water, or goes over the side to
  starboard if it was standing on her deck without a place (Join the fleet). A boat changed under a larger crew lets the last
  places go. The reef outrigger (task 1.6, which landed on main while this task ran) has `carries: 2` in outrigger.js YARD (one key,
  outside the row); every other tier has none, so nothing changes for them. The browser test makes her the host's boat with three
  guests aboard.
- Tests: `tests/region/coral-coop-node.mjs` (node, about 6 s): the fleet rule for three guests, the host's places read alike from
  home, the open sea and the chain, Join the fleet for three guests, the stall with four players on days 9, 2, 40 and 300, the
  villagers, the patrol (worst 0.01 m with the fix, 116 m without), Manta Rock at four frame rates, the whale shark for three guests
  (one late), the wreck finds per player (a stand-in point on the steamer), the room words. `tests/region/coral-coop4.mjs` (one
  browser, four pages, about 4 min, run alone): the host starts in the chain; one guest is carried across aboard, two Join the fleet;
  no desync over 0.05 m either way (worst 0.0001 m); villagers alike; the stall; the whale shark and the patrol clock; the reef
  outrigger with four aboard; no console errors. (The plan's row names it tests/coop/region-four.mjs; the lead asked for this name.)
- Home changes: none. crew.js's new rules run only on a boat with `carries`; the patrol clock and the stall are region-only; trace
  IDENTICAL; fleet-node, fleet-voyage, hold-node, wire-frame, coral-trade, coral-life and the shark node tests pass unchanged.
  tests/region/coral-trade.mjs reads the stall under its new key (two lines).
- Left, or not verified here: the reef stones (task 2.6 is not on main: its stones save in each player's own state.g.found, read by
  E on each page, so nothing is networked; not run here); the coral steamer's real finds (2.6) were tested only through a stand-in
  point; an hour of play with four pages (the browser test plays about a minute of game time). Mantas are each player's own, as
  the home reef's life is: every page's station is the same (seed) and they keep to Manta Rock, but their paths are not synced.
  A guest in a new save's guided first hour does not hear the landfall notice (hour-flag.js holds it); the pause menu still offers
  Join the fleet. A guest put on a deck by Join the fleet on a boat without a limit still holds no place in the host's book (as in
  Phase 11). A fleet watch on the outrigger with more than two players would leave the others in the water (voyage.js asks everyone
  near): the outrigger task or the lead should decide whether the watch should refuse first.

## Phase 12 task 3.5
The fleet's clip clean-up with the reef outrigger on main (tier 14, `tierOf('outrigger')`).
- `big-clip-node.mjs <tier> --turns --fine` was run for every tier, 0 to 14, one at a time: no clashes on any of them, so no
  boat's geometry was changed. `small-clip-node.mjs` (4, 5 and the outrigger, full mode) is clean too. demo-check's
  "boat clipping (turns, fine)" now runs tiers 0 to 14. The browser `clip.mjs` in full mode, one tier at a time, for the
  outrigger, the dinghy, the classic, the smack and the ketch (14, 4, 3, 6, 9; 30 min in all): no clashes, 0 errors.
  The other tiers were not run in the browser (time).
- The outrigger's own parts were also checked against each other with the blanket `outrig*` mounts lifted: the only contacts
  are the meant ones (the lashings and the platform's stringers on the booms, the pegs and the ensign staff in the float, the
  casks on the platform).
- New: the sea check in `small-clip-node.mjs`. On a boat with an outrigger float, her booms, platform and stern light's post must
  stay above the sea surface (ocean.js heightAt) through the last 2 s of every sailing case in the clip weather (7 m/s, wave 0.3),
  and the float must lie in the water at rest. Both hold today (the booms' lowest point is about 0.12 m clear).
- Found, not fixed (handling, not geometry): the float adds no righting moment (task 1.6's gap), so on starboard tack she heels
  onto it like a monohull and the float goes under. In the clip weather its top is 0.11 m under at worst (twa 60, reef 1); the
  test prints this as a note. In 12 m/s and 0.8 m waves a probe saw about 9 degrees of heel, the float 0.84 m under and the
  booms' outer ends up to 0.21 m under (and on port tack the float flies clear). Raising the float cannot fix it without
  leaving it out of the water at rest. The cure is a float term in ocean.js (heel toward the float resisted, drag when it is
  pressed), which changes her handling and needs Colin's say.

## Phase 12 task 2.1 follow-up: is the Blue Edge visible? (wip/p12-reef-look)

- Orientation: the Long Reef's seaward side is +x (east). A diver east of the face looking west (270 degrees) looks at it. The
  face is only a wall below about 40 m (u 235 to 400 across the reef drops from -40 to -335 m); at 15 m and 28 m you are over the
  front slope and the terrace, which are gentle.
- Why the reef reads as dark blue at 25 to 60 m, most to least:
  1. The shared underwater light (shared.js `uwAbs`, driven by dive.js): sunlight on surfaces falls by exp(-depth x (0.14, 0.05,
     0.016)) per metre, so at 28 m red is about 2 %, green 25 %, blue 64 %, and at 40 m red is gone. Home coral at the same depth
     (Twilight plates, the needles at 28 to 33 m) looks the same. With the absorption switched off in a test, the coral, fans and
     rock show their colours. This is the game's look, not a region bug, and dive.js is unchanged. The dive light brings colour
     back.
  2. The region reef was sparse near the diver (fixed here): band cover is raised (front 3.6 to 9, terrace 2 to 6, edge 3 to 7,
     crest, Ringwater and the Gate about doubled), and the far colour lumps keep more of the coral's own colour (they read as bare
     rock up close). The busiest view stays at 161 k triangles and 31 calls, within the dressing's share.
  3. bluewater.js is not a cause at these places: at 25 m on the terrace its blend is 0; at 40 m by the face it is 0.74 but the
     camera is below the veil, so the veil is hidden. Shots with blue water forced off match. Over the drop at 15 m the veil
     sits at -75 m and hides only the deep face, which is near black there anyway. No bluewater.js change.
- The glowing squares (also at home: the home wall and the 28 to 33 m home sites show them): with bloom off they are solid
  saturated squares, so they come from the scene and bloom only spreads them. Hiding the region reef's coral meshes removes all of
  them (18126 saturated pixels to 0 over three frames); no single coral mesh is the source (hiding any one of them lowers the count
  but does not clear it). A node scan of every drawn mesh finds no NaN or zero normal, NaN position, NaN matrix or colour, or flat
  instance axis. The likely cause is a non-finite value in the coral material's shading on this software renderer, which bloom
  blows up into a square, but that is not proven. Left open: it needs a check on a real GPU and a float readback of the scene.

## Bright squares under water (wip/squares)

**Seen.** Solid green or blue squares, 30 to 60 px at 960x540, over deep coral: at the far coral chain's wall and at home
(Twilight plates: 27,199 saturated pixels in four frames; The needles: 12). With the bloom on they showed as dotted glowing grids.

**Cause, proven with marker shaders.** With antialiasing on (4 samples), a sample just off the edge of a thin coral triangle
gets its vertex colour carried past the triangle, sometimes below zero, so the fragment's colour has a negative channel.
The underwater wash in `shared.js` divided by the largest channel to get a saturation, which then came out far above 1, and
the wash pushed the colour out to hundreds (a scene buffer value of 921 was measured, normal is 0 to 1). The bloom's bright
pass raised that past what a half float holds; infinity over infinity is not a number, and the blur spread it over a
15 by 15 block of the quarter-size bloom buffer: a 60 px square. Bloom off did not help, because the grade still adds the
stale bloom buffer times zero. Every runaway pixel carried the marker for a negative vertex colour (18, 21, 22 and 28 of
18, 21, 22 and 28 in four frames); with antialiasing off there were none.

**Fix.** `shared.js`: the wash starts from the colour held at zero or above, and its saturation is held to 0..1 (the same
numbers as before for any real colour). `post.js`: the bright pass output is held inside a half float, so no single pixel
can become a block again. `post.sceneTarget` is new, for the test.

**Test.** `node --import ./tests/zone/on-index.mjs tests/coral/squares.mjs [home|region]` (one browser at a time, about
5 minutes for both): two deep home reefs and the coral chain's wall, four frames each; fails on any scene value that is
not finite or above 4, and on any saturated pure-colour pixel. Fails on the old shaders in all three views.

**Not verified.** Only software GL (swiftshader) was run. The carried-over vertex colour is standard multisampling
behaviour, so real GPUs should make negative colours too, but how often and how large is not measured: check on Colin's PC.
Other vertex-coloured toon surfaces under water had the same risk and take the same guard. The coral shader still receives
the carried-over colour itself (a dark or odd single sample at a triangle edge, averaged with three good ones).

## Phase 12 task 3.6: the region gate and a clean tour of the far coral chain (wip/p12-tour)
- tests/region/coral-gate.mjs (one browser, about 80 s): ?region=coral, the player put at Brightwater's green, stall, shed and jetty,
  mid-lagoon, Manta Rock, the Blue Edge, the steamer, the deep blue, a 6 m sweep of Brightwater's motu, and the home sea's own
  coordinates inside the chain's ring (16 home interactables' spots and the home wrecks' and seabed discs' places). Nothing home-bound
  answers: no gated module runs; every interactable that answers is tagged `coral`, no prompt seen is a home label; every animal awake,
  every bite and every reef-life site is the chain's, and fishing reads the chain's zones; no home market is "here" and E at Akesin
  opens the Brightwater stall; the camera's places are the chain's; no home wreck streams in (the steamer does); no home disc is put
  down (the village one is); the map lists none of home's. Not checked there: the map lists nothing at all in a fresh ?region= start
  (no island found yet), so that line holds trivially; tests/region/gate.mjs keeps the full home side.
- tests/region/coral-tour.mjs (one browser, about 90 s): walk the green (W), E at Nauren (she teaches her dish), E at Akesin and buy a
  coconut, E at the canoe shed and buy the reef outrigger, sail her 20 s on a beam reach in the lagoon trimming as the game hints
  (102 m, 11.8 kn in a 15 kn breeze), anchor in reef water and cast, strike and land a fish (species fixed to the bluestripe snapper and
  the bite wait cut with fishing.js's own test switches), cook the snapper in coconut milk at the deck grill (the real bar), dive Manta
  Rock (station out) and photograph the sight, dive over the Blue Edge, dive to the steamer. With task 2.6 merged it also reads a page of
  the Helford with E and the first reef stone; without it those two steps print SKIP. Run on a local merge of wip/p12-story: ALL PASS.
- Fixed on the way (small, in their owners):
  - discs.js: away from home `update` runs ungated (2.5), and place() put the home sea's two seabed discs down in another region at
    their home coordinates (hidden with the home root but in reach of E, on the chain's floor 34 m down). place() now puts a home disc
    down only at home. A home wreck disc could have done the same in a region wreck of its type.
  - fishing.js zoneAt: the home reef's "deep water off the reef is open" rule read world.reef, the Key's reef record, in every region,
    so reef water deeper than 12 m in the chain fished as open water (the whole lagoon). It now applies only at home.
  - regions/coral/layout.js SIGHTS and region.js `sights`: the chain had none, so only its two islands and the wreck could be
    photographed (task 1.3 made room for them). The Gate, Manta Rock and the Blue Edge's lip are sights now.
- Open: world.reef is not one of regiongate's gated anchors. birds.js (home terns and osprey orbit it, home build only), reef-life.js
  (home profile) and sealife.js findShallow (reef fish home within 150 m of it) still read it away from home; only fishing.js's use
  showed as wrong in the chain. Gating it in regiongate.js ANCHORS would be cleaner, but it changes KEY_ANCHOR_READERS and the lint.
- Home changes: none. Both code fixes are behind atHome(); tests/cook/coral-cook-node.mjs (the home ten discs unchanged),
  tests/species/region-species.mjs (home bite tables and run hashed), gate.mjs --static and the trace (IDENTICAL) pass.

## Phase 12 task 3.4: budgets and memory for the far coral chain (wip/p12-perf)
- `REGION_BUDGET.coral` = 1.2 M triangles and 300 calls (tests/perf/views.mjs), with eight views under `--regions`. They cross from home
  toward the chain as a voyage does (out over the home ring on the chain's side, the package fetched and warmed at sea, in over the ring),
  then are placed in the region. Measured on this machine (SwiftShader), all within both budgets:
  coral-arrival-helm 0.48 M / 121; brightwater-noon-walk 0.76 M / 176; brightwater-dusk-walk 0.84 M / 186; blue-edge-wall-dive
  (30 m out from the face at 50 m) 0.83 M / 150; manta-rock-dive 0.64 M / 155; gate-whaleshark-dive (a forced whale shark in view)
  0.66 M / 160; village-boats-near-helm (two full outriggers drawn) 0.72 M / 193; outrigger-lagoon-helm (`yard=outriggerfull&deck=full`,
  off the jetty) 0.89 M / 217. The terrain tiles and the water lead every view; no part needed a fix.
- demo-check `perf budget (regions)` now requires the eight coral views and has 60 minutes; `perf memory` crosses to the chain too.
- tests/perf/region-memory.mjs: each trip now also goes home -> open sea -> the chain -> off Brightwater's jetty -> open sea -> home
  (`--no-coral`: the old path). Baseline: the first return home from the chain (the first visit makes the chain's programs and shared
  geometry once, as home's are). 20 trips here (about 7 minutes): textures flat at 31 at home, geometries 344 to 372, programs 223 to
  224, heap 89 to 96 MB, ALL PASS.
- The texture creep is fixed (terrain.js, one line): a disposed terrain field's veil map stayed in the shared `uTwVeilTex` uniform, so
  the next draw uploaded it again and nothing freed it: one 256 x 256 texture per region change (29 to 40 over three trips before; flat
  after). Dispose now gives the uniform back shared.js's 1 x 1 stand-in. Home: the same frames draw (veilRect z was already 0 there).
- tests/perf/hitch-path.mjs `--coral`: the crossing with the real frame loop (leave, sea, warm, cross, lagoon, boats), each frame with
  the build ledger's takers (`led`), frames over 100 ms with causes, the near outrigger builds and the programs after the warm. Also a fix
  for every mode: it no longer wraps an accessor `update` (discs.js keeps one round index.html's gate), which recursed forever and froze
  the frame loop at the title.
- Hitch results (480 x 270, this machine): 998 frames, p50 13 ms, p99 60 ms. Over 100 ms: two at New game (home, toon programs
  compiled, as before) and one in the chain: 111 ms, the second near village outrigger's full build (coral-boats taker 89 ms; the first
  65 ms; task 2.7 measured about 280 ms cold in node). Brightwater's villager rigs take 30 to 55 ms each, one every few frames, for
  about 80 frames after arrival (the `brightwater` taker; a rig cannot be split).
- Open: two programs compile after the coral warm (a lambert with a map, in the lagoon leg near Brightwater, and a toon one when the
  first near outrigger shows); `hitch-path --coral --check` fails on them. They belong in the package's warm list (region.js, task 1.1)
  once their materials are found. On Colin's PC: the 20-trip run on a real GPU, the arrival hitch, the near outrigger build time.

## Phase 12: state at close

Written at main 790df8c (16 December 2026), from the Phase 12 task sections above. The far coral chain is on main and playable end to end
in tests. Nothing in it has been seen or heard on a real PC yet; everything below was run headless on software GL.

**Done**
- The package `regions/coral/` (id `coral`, at {-90112, 77824}, half 8000): Ringwater, Shearwater Isle, the Long Reef and the Blue Edge,
  with their own seabed, look (clearest water, `look.water.vis` 140 m) and approaches.
- The reef dressed for the wall, the crest, the lagoon heads, the Gate and Manta Rock; the big animals (mantas, whale sharks, grey reef
  sharks, turtles, seabirds); sixteen far coral species and two critters; species by region.
- Brightwater with twelve people, the stall, the canoe shed, five dishes, three discs, the coral steamer (wrecks.js reads region
  wrecks) and village outriggers fishing and sailing, near and far.
- The reef outrigger (tier 14, sold only at the canoe shed, takes two); the voyage there (Tam's rumour, the far chart, the waypoint's origin
  mark, landfall signs); save and load in four places; four players in the chain.
- The gates: `coral-gate` (no home-bound module answers), `coral-tour`, the eight coral views in `REGION_BUDGET.coral`, 20 trips of
  memory with flat textures, the squares test, the clip tests for every tier, the module table and atlas lints.

**Known gaps**
- compass.js shows only a home waypoint; the map and its edge marker show the others.
- The return voyage from the chain is untested (voyage-coral goes out; voyage-e2e covers one home from the proving ground).
- Region interiors (the steamer) have no fish or silt.
- A dive save resumes at the helm, as at home.
- The village boats' helmsman is the builder's default sailor, not a villager.
- `REEF_LIFE = false` in regions/coral/reefs.js: no Indo-Pacific reef fish at the dive sites yet (the reef has no schools of its own).
- market.js copies `LOOT_PRICES` into its prices only when it loads, so a price a wreck adds later reaches the stall late (the coral
  steamer's loot is priced from the start in catch.js to avoid it).
- The near outrigger builds with a hitch of about 65 to 111 ms (the second village boat drawn close); villager rigs take 30 to 55 ms each.
- birds.js, reef-life.js and sealife.js still read `world.reef` (the Key's reef) away from home; only fishing.js's use showed as wrong.
- The map check in coral-gate is vacuous on a fresh start: no island is found yet, so the map lists nothing.
- The reef outrigger's float adds no righting moment; on starboard tack she heels onto it and it can go under. The cure is a float term
  in ocean.js and needs Colin's say.
- The coral story (task 2.6, branch wip/p12-story: the steamer's loot and log pages, the reef stones) is held for the owner's approval of
  the text. When it merges, tests/region/coral-story.mjs's "her loot is not priced yet" check must read "is priced from the start", and
  coral-tour's two SKIP steps become real.
- Two shader programs compile after the coral warm (a lambert with a map in the lagoon near Brightwater, a toon one when the first near
  outrigger shows), so `hitch-path --coral --check` fails; they are being fixed in task 3.4b by adding them to the package's warm list.
- Not in demo-check: coral-tour, the co-op and village tests, hitch-path; `--full` of voyage-coral.

**For Colin's PC**
- The reef outrigger's look and feel: on a reach, in a head sea, paddled; her float end-on and the paddles.
- Brightwater at noon and at dusk; the people at work; the village boats from the jetty and the Gate.
- The wall dive, mantas at Manta Rock and whale sharks at the Gate; the colour and visibility at 119 km.
- Hearing the three discs (headless Chromium has no speakers).
- Reading Tam's rumour, the chart text and the village's barks and talk lines.
- The underwater squares test on a real GPU (only software GL was run).
- The 20-trip memory run on a real GPU, and the arrival hitch.
- Four-player co-op for an hour (the test plays about a minute of game time); two real PCs into the chain and back.
- Save at the village, on the wall and aboard the outrigger, quit and Continue on the desktop build.

## Phase 13 plan (wip/p13-plan, 16 December 2026)
- docs/PHASE13.md: the plan for the cold north, modelled on docs/PHASE12.md and its lessons (the region gate from wave 1, a warm list that
  covers every material, per-region budgets, memory trips, the world.reef home leak, region-aware underwater colour, story text to Colin
  first). 22 tasks in four waves. No code changed.

## Phase 12 task 2.6: the wreck and the story thread of the far coral chain (wip/p12-story)
- The wreck: the Helford, an inter-island steamer of about ninety years ago, on the Blue Edge's terrace at about 33 m
  (regions/coral/wreck.js, merged over layout.js's `coral-steamer`; id, type and place unchanged). Task 1.7's contract: two loot
  items of her own (`coral-pearlshell`, `coral-purserseal`), the home `telegraph`, a purser's cash box (180 coins), a stoker's tin
  (40 coins) and three log pages, split between the bow and stern halves at places the steamer interior keeps clear.
- The thread: six navigation stones on Ringwater's reef flat (regions/coral/story.js), set by eleven Tavari boats that drifted
  here a generation after Seren and went home again. They run from beside the Gate round the north rim; each notch sights on
  the next, and the last points 115 km north-east at the Long Gate of Tavaren (a fixed point on the trench lip south of
  Whalebone, within about 1 km of where tavaren.js finds the gate). A closing note, "The line of stones", opens in the journal
  once all six are read. The Helford's mate's notebook mentions the stones.
- The system: regions/coral/stones.js (installed by systems.js) places each stone on a footing of coral blocks whose top is
  1.55 m above mean sea (above the 1.15 m spring tide), one merged mesh in the shore kit's rock material (432 triangles, one
  call), E through `state.addInteractable` with `region: 'coral'`, a "Reef stones" journal page through `journal.addPage`, and
  a small page card. Saved as `state.g.found['coral-stones/<id>']`. It reads `world`, `pkg`, `scene`, `state`, `journal` and
  `player` from task 1.3's systems ctx (regions/loader.js); with an empty ctx it places the stones and does nothing else.
- New node test: tests/region/coral-story.mjs (the text lengths; the Helford streamed through the real zones.js and wrecks.js
  in the coral region at the right depth, every point reachable, taken, saved and gone after a reload; the stones on the flat
  above the tide, in order, sighting each other and home; the thread read in order in a real game state, saved and loaded;
  the system with a scene, state and journal).
- Home changes: none. tests/story/progress.mjs and tests/wreck/region-node.mjs pass unchanged; trace IDENTICAL.
- Left: no browser run yet (`?region=coral` from task 1.3 now makes one possible; not run here); the stones' E needs the player on foot or swimming near
  them (player.js skips interactables while diving or beside the boat); the closing note has no map mark; the card's look is
  plain and could share the wreck page's style when one is shared.

## Phase 12 task 3.4b: no program compiled after the coral warm (wip/p12-warm)
- Found by instrumenting hitch-path --coral: each frame that linked a program was matched to the scene's materials whose current
  program it was. Three programs linked after the warm in one run (the 3.4 run saw two of them; which ones show depends on the path):
  - the boat's damage decal (damage.js buildDecals): a stock transparent MeshLambertMaterial with a scuff map, made the first time the
    hull is scuffed, here on the reef on the run in through the lagoon. Not the village's: the first scuff anywhere links it.
  - the anemone coral material (corals.js `coral-anem`) as the reef pools draw it, instanced WITH an instance colour (a different
    program from the material alone, so the region warmer's plain instanced triangle never linked it). The lagoon's anemones and sun
    anemones are its first use; the home sea's warm never draws it.
  - Brightwater's work props (folk-acts.js, toon key `folk-props`, instanced): the trestle, saw and apron at the village. Not the
    outrigger, though it showed as the near outrigger appeared.
  - on some runs (frame timing decides whether the encounter rolls): the green coconuts drifting off the chain's shore (encounters.js
    makeCoconuts, toon key `enc-coconut`, instanced).
- Fix: regions/coral/region.js warm() lists a lookalike decal mesh and `folk-props` and `enc-coconut` toon materials (no shader of their own, so the
  lookalike links the very program; made once and kept). corals.js exports `coralWarm()`: the three coral materials on instanced
  meshes with an instance colour, made once; index.html's shared warm list (every region) adds it, since a region package may not
  import corals.js. Home: nothing drawn changes; only the region warm list grows (13 items in the chain's, 3 more in the shared one).
- Open: the other voyage encounters (encounters.js raft, bottle, squall) have their own toon keys and are not warmed; they can link a
  program wherever they first roll, home included. The decal, folk props and coconuts are lookalikes; a change to damage.js's decal material or folk-acts.js's would need the warm item
  changed too (hitch-path --coral --check catches it). Home still links the decal program on the first scuff and the folk props at
  first sight, as before.

## Performance package D (ship bundles and ties)

- ship.js `makeBundles`: each roll of furled cloth keeps the exact numbers it was last built from (ends, up, radii, ties, flatness, both
  colours, stripe, seed, where its ties start, whether ties are wanted), compared with `Object.is`, no tolerance. A roll called again
  with the same numbers is not rebuilt and its position, normal, colour and tie-matrix buffers are not flagged for upload. When any
  number differs the roll is rebuilt by the same code as before, so the geometry is bit for bit what it was.
- The ties get their own rope material instance (same parameters, also faded with the rest) instead of the sheets' material, so the
  plain and the instanced mesh no longer make one material resolve two programs each frame.
- Test: `tests/ship/bundles-node.mjs` (node only, about 1 s): 400 random steps through one long-lived set against a fresh set each step,
  byte-equal, and no upload flag on an unchanged step.
- Measured (headless, sloop and ketch, sails down and settled, 120 steps): upload flags on the bundle buffers 960 and 1920 before, 0 after;
  the bytes drawn (all three attributes, tie matrices, counts) hash the same before and after. The roll that eases toward its rest
  place by a decaying spring changes in its last bits for thousands of steps (about 5 minutes) before it is exactly still, and is
  rebuilt each step until then (exact compare, no tolerance).
  hitch-shots could not be used as a pixel check: two runs of unchanged main differ on this machine (mean abs diff up to 1.1).
- Note: `tests/ship/sailbatch-node.mjs` already fails on main at its shader check (line 84, `B.material` is null); not touched.

## Performance package E: build and compile hitches (wip/perf-e)
Items 4, 5 and 6 of the performance audit. Nothing drawn changes: the geometry is bit for bit the same and no triangle, LOD or
distance changed.
- Item 4, character rigs: character.js `Geo.build` buckets vertices by integer keys in an open-addressed table (it was a string
  key per vertex), keeps each bucket in ascending order (so every sum adds in the same order) and works out each face normal's
  length once; the vertex streams are typed arrays grown by doubling. `buildCharacterSteps(look)` makes the full model, then
  `finish()` the far, crowd and suit models and the rest of the rig. Brightwater's villagers (regions/coral/village.js) build in
  those two ledger steps. Proof: every attribute array of every model of 38 rigs (the 12 villagers, the default looks, every
  palette, build, hair style and three suits) hashed on main and on the branch: identical, one call or two steps. Node, a
  villager's rig and animator: median 35.5 ms in one call on main, 18 ms on the branch, as two steps of about 11 and 5.5 ms.
- Item 5, the near outrigger: boatkit.js `start(id, look)` builds the hull model in one step and fits her out in the next (the
  bow roller is put back after each); regions/coral/boats.js runs one step a frame and rests a frame after each finished boat,
  so two full models are never built in frames next to each other. Same meshes, materials and triangles (17,987; b.triangles
  5,920) for all four village boats. Node: one call median 57 to 91 ms (machine load); steps of 39 ms (hull) and 8 ms (fit out).
  The hull step is still one block; cutting it further needs steps inside ship.js.
- Item 6, late programs at home: each program the home path linked after the card was matched to its material (the 3.4b
  method). prewarm.js `homeWarm()` lists stand-ins drawn during the card's compile and dry draw (shadow pass included) and then
  taken out: the landmarks' rock (plain and instanced), the home wreck, Gullhaven's chalk cliffs, the coral pools, palm crowns
  casting their shadows, lagoon grass, encounter spray, the ruins' fish, the cleaner wrasse, the town folk's props. index.html's
  extra list also links the land proxies' mirror and far-shadow programs (land.scene is empty behind the card) and the boat's
  worn-sail shader (damage.js fits it on the first update). Lookalikes are used only for plain shared.js toon materials with no
  shader of their own; a change to lagoons.js grass, ruins.js fish or folk-acts.js props materials needs the stand-in changed too
  (hitch-path --check catches it).
- Home path (hitch-path, 480 x 270, the same busy machine, same session), main then branch: programs compiled after the card 12
  then 0 (`--check` FAIL then PASS); worst frame 421 then 247 ms (New game: compile 123 ms then 0; what is left is the sea-life
  burst and work outside the wrapped updates); Gullhaven 196 then 83 ms (compile 97 then 4); frames over 100 ms 3 then 1; p99 120
  then 77 ms; p50 29.2 then 29.9; frames over 50 ms 14 then 18 (most of them 50 to 60 ms on a loaded machine: noise at that line).
  The loading card is about 3 to 4 s longer here (the dry draw links 36 more programs: 258 then 294), the cost moved behind it.
- Open: frame 0 (before the title leg, not counted by --check) still links the instanced terrain and a far-surf program; other
  strata (Whalebone, Emberpeak) and the other reef-life systems are not in the warm list and may link on other paths; the coral
  crossing (`hitch-path --coral`) was not re-run; hitch-shots is not deterministic on this machine (main against main differs).
- New node test: tests/perf/build-steps-node.mjs.
## Performance package C: instance sets (wip/perf-c)
Audit item 9 (`perfaudit/REPORT.md`). Nothing the player sees changes: no transform, colour or instance order is touched.
- A set with a count of 0 is hidden (`visible = count > 0`) where its count is set: landlife.js (animals, wings, posts, stones),
  zones.js (`makeInstanced` starts hidden, `fillFrom` and the sargassum), mangroves.js (near roots, crabs, claws, nursery fish),
  activities-view.js (the beach finds and the falling coconuts). The coconuts only undo a hide that this code did itself, so
  coophome.js hiding them for good still holds. Only the meshes' own `visible` flags are set, never a parent's.
- No `needsUpdate` at a count of 0, and for partly used buffers only the used range goes up: `addUpdateRange(0, count * itemSize)`
  after `clearUpdateRanges()` (three r160 API; the ranges are cleared when three has uploaded them and again before each new one, so
  they cannot pile up while a set is not drawn). Sets: birds (matrix, iA..iD, nests), sealife LOD fish (near and far packs),
  landlife, zones, mangroves, pelagic pools, activity finds and nuts.
- pelagic.js pools keep a high-water slot: a slot freed since the last upload was written hidden, and that write goes up with the
  range so its old animal cannot stay on the GPU. A shift of the origin still sends the whole buffer.
- sealife.js `write()` of a set nobody is present in (hidden) no longer flags the buffers; the arrays are still written, so avoid.js
  reads the same values.
- activities-view.js: the debris fish herds are not uploaded when no debris was drawn this frame or the one before.
- Left alone: reef-life.js (its meshes keep a fixed count and are hidden by `visible`; a hidden mesh is never uploaded, and its
  `dirty` flags already gate the rest) and activities.js (it makes no instance sets; the empty draws listed under it in the audit are
  activities-view.js's).

## Performance package A: the render loop (wip/perf-a)
Items 1, 2 and 12 of the performance audit. Nothing drawn changes.
- 1. The scene's matrices are updated once a frame: index.html's `fx.prepass` runs `scene.updateMatrixWorld()` first, then the
  mirror (`mirror.render(true)`) and the main pass (`post.render(scene, camera, true)`) draw with `scene.matrixWorldAutoUpdate`
  off and put it back afterwards (also when a pass throws). Every other caller (prewarm, the wildlife camera's thumbnail, tests)
  passes no flag and updates as before. Birding's sight pass already worked this way.
- 2. lod.js `shadowOnly` and `shadowNear` stand-ins sit on layer 30, which no camera has; `hookShadowPass(renderer)` (index.html,
  once) lets three's shadow pass see that layer while it runs. The main, mirror and birding passes no longer list them: no empty
  draw and no flip of the visible mesh's material to an instanced variant and back (three re-resolved its program each time).
  The separate material instance of the audit's first step was not needed: nothing draws the stand-ins outside the shadow pass.
  Pages that never call the hook keep the old count-of-zero trick.
- 12. menu.js places the toast when it is shown, when the readout column changes size (ResizeObserver, which places it in its
  own callback, before paint) or when the window resizes; no layout read every frame while a toast shows.
- Measured (probe, 640 x 360, per frame of one step plus fx.prepass and post.render, main -> branch):
  `updateMatrix` home helm 2645 -> 1371, home night 2739 -> 1413, Gullhaven quay 4820 -> 2809, home reef 3034 -> 1672;
  `getProgram` re-entries 40 -> 16, 40 -> 16, 38 -> 12, 28 -> 11; main-pass draws of nothing 31 -> 15, 36 -> 20, 44 -> 20, 31 -> 16;
  shadow pass GL draws and triangles unchanged at the helm, at night and in town (56 / 224003, 54 / 217545, 42 / 130147; the
  reef view's sim state differs between the two page loads, so its counts are not comparable across runs). Toast (1280 x 720):
  1.04 column layout reads a frame -> 0.04 (one, when "Saving..." turns to "Saved"); its place equal on main and the branch
  (162 px, 227 px after the column grew 57 px, 162 px after it shrank).
- Proof: `tests/perf/hitch-shots.mjs` is not repeatable here (two runs of main differ by birds, fish glints and messages), so
  the pixel proof is in-page: on one frozen state, the canvas and the sun's 2048 x 2048 shadow map are read back and hashed
  for the new frame, the old matrix path and the stand-ins back in the main list. All hashes equal in all four views.
  Node: `tests/perf/render-loop-node.mjs` (new), `tests/perf/lod-node.mjs` (hook checks added).
- Open: nothing measured on a real GPU. A column that moves without changing size (only a pointer-type media change does
  that) would move the toast at the next toast, not at once.
## Performance package B: flat array uniforms and material twins (wip/perf-b)
- Item 3 (audit REPORT.md): the shared array uniforms `lampPos`, `lampCol`, `uwFog`, `HAZE.isle` and `HAZE.isleTint` hold a
  Float32Array as their value; three sends it as it is instead of copying every element into a new flat array at each material
  bind. Each element has a view in `.vec` (horizon.js FlatVector4, FlatVector3, FlatColor, flatUniform) that keeps its own double
  values and writes each change through to the array (rounded to float32 there, as three's copy rounded it). Write through `.vec`,
  never `.value[i]`. Every writer (sky.js, town.js, dive.js, bluewater.js, kelpforest.js, wrecks.js, whalefall.js, boatlooks.js,
  shipyard.js, divelights.js, activities-view.js) and test was moved to `.vec`.
- Item 10: shared.js `twinMaterial(m, kind)` is a second instance of a material (same settings, hook and cache key, so the same
  program) for one kind of user. shore.js makes solid2's plain twin right after solid2, so its id (the draw-list sort key) follows
  solid2's and the order against every other material is kept. Used by the far trader hulls (traders.js) and the town's moored
  boats, buoys and trading sails' hulls (town.js). The houses, their doors and the far shell stay on solid2: with the houses on the
  twin, the same-page A/B showed 2 pixels changed at the Gullhaven quay (doors flush on walls: the draw order decided the tie).
  The far village outrigger (regions/coral/boats.js, package E) and ship-ties (ship.js, package D) were left out.
- Proof of no visual change: tests/perf/hitch-shots.mjs is not deterministic on this machine (two runs of main differ, mean abs
  difference up to 1.08 a channel), so the proof is a same-page A/B: per view, the frame is drawn, drawn again (control: same),
  drawn with the old representation put back (arrays of plain vectors, the twins swapped for solid2), and compared by PNG bytes.
  IDENTICAL in all 8 views (home helm, open sea, Gullhaven quay, home reef dive, home at night with 4 lamps lit, Gullhaven at night,
  Gullhaven from the sea, reef dive at night). Node: tests/perf/flat-uniforms-node.mjs (4000 random writes per kind: the array's
  bytes equal three's flatten of plain vectors after every write) and tests/perf/twin-material-node.mjs.
- Measured (SwiftShader, shared machine): `toArray` calls a frame in the draw (three's flatten) at the home helm 3613 Vector4,
  890 Vector3, 772 Color before; 367, 0, 326 after (the rest are other uniforms). Draw JS a frame, same page alternating old and new
  (median of 12 rounds of 10): home helm 4.06 to 3.83 ms, Gullhaven quay 9.56 to 9.39 ms, home at night 4.77 to 4.37 ms.
  getProgram re-entries of solid2 a frame: Gullhaven quay 7.2 to 4.8; home helm and open sea unchanged (8.4, 6.0): the flips left
  there are between the instanced users with and without colours elsewhere (activities.js, home-key, world), outside this package.

## Performance package F: static matrices (wip/perf-f)
Item 7 of the performance audit; item 11 dropped (below). Nothing drawn changes.
- 7. world.js, corals.js and shore.js freeze what they build once and never move (`freezeMatrix`: one `updateMatrix()`, then
  `matrixAutoUpdate` off, marked `userData.staticMatrix`): the world root, the islands group, the camp props and lantern glass,
  the wreck, the home reef (reef.js) and the scenery chunks (lod.js) as whole subtrees; the corals root, the pooled coral sets,
  each reef site's group and rock and patch meshes, the region reef groups; every island's group, its scatter sets, props, sway,
  swash, cliffs and gulls (the set; the birds move inside it by instance), and the far versions (group, land, surf, fur, props).
  Not frozen: the campfire flame (it flickers), anything another module adds under these groups (reef life, island modules'
  own meshes, the volcano's plume), the terrain tiles (the origin shift moves them by their matrices).
  Writers checked by grep: nothing in the repository sets a position, rotation, scale or quaternion of any of these; no origin
  shift subscriber touches them (world.js shifts only the terrain tiles); the region loader and home-hide only hide them.
- Measured (`updateMatrix` per frame of one step plus `fx.prepass` and `post.render`, 480 x 270, main -> branch): home helm
  1382 -> 1106, home night 1318 -> 1042, open sea by the Tangle Isles 1519 -> 1238, Gullhaven quay 3088 -> 2801, home reef
  1944 -> 1668, coral chain approach 1371 -> 1095, coral lagoon 1430 -> 1146 (276 to 289 objects frozen).
- Proof: `tests/perf/hitch-shots.mjs` is not repeatable here, so in-page as package A: on one frozen state the canvas and the
  sun's 2048 x 2048 shadow map hashed frozen, with every frozen object composing again, and frozen again: equal in all seven
  views. The same browser run recomposed every frozen object at each view: none differed. Node:
  `tests/perf/static-matrix-node.mjs` (new) over a tour of the Key, the reef, every atlas island and an origin shift.
- 11 (ground height) dropped: skipping the weather noise where its factor is exactly 0, the bumps' 2 w^2 worked out once and an
  indexed loop in keyplan.js `coast` gave the same `groundAt` on 1.2 M points (Object.is, all equal) but only about 3 to 4% of
  `groundAt` time (1.31 -> 1.26 us a call, best of four, interleaved), under the 5% bar. The cost there is the six
  atan2/sin/cos/exp per call, which cannot be cut without changing the last bit.
- Open: nothing measured on a real GPU; a future change that moves one of these objects must call `updateMatrix()` (the node
  test catches it on its tour).

## Phase 13 task 1.1
The cold north's package, `regions/north/` (region id `north`, "The cold north", at {16384, -131072}, half 8000, about 132 km
north of home), loaded by the region loader (`KNOWN`, not dev) and shipped in the desktop build (`DIRS`). `REGION_BUDGET.north`
is 1.3 M triangles and 320 calls in tests/perf/views.mjs (task 3.6 measures it).
- Files: region.js (the contract; not to be edited again), layout.js (Longfjord and the Skerries, the zones, the steam trawler,
  climate, the named `SITES` with their depths, `SIGHTS`, approaches; it exports `FJORD` and `SKERRIES`, the plans below),
  seabed.js (the coast shelf, the fjord's trough with the Sill and the basin, the harbour shelf off Ravenhithe, Kelp Sound's bank,
  the blend to the open floor between 12.5 and 15.8 km; the ring is about 16.7 km), islands/plan.js (pure: `fjordPlan` gives the
  fjord's frame `frame(x, z) -> { s, u, t }`, `at(s, u)`, `halfW(s)`, `coast(x, z)` and the town, harbour, Sill, Ice Wall and head;
  `skerryPlan` gives Puffin Stack, the rocks, Kelp Sound and the seal ledges), systems.js (a counting stub), and the stubs with
  their shapes documented: life.js (1.4, 2.3; hands kelp.js on as `life.kelp`), kelp.js (2.1), ice.js (2.2, 3.3), people.js
  and town.js (2.4; `town.fires` are the warm-up places for 1.6), trade.js and recipes.js (2.5), story.js, wreck.js and discs.js
  (2.6), boats.js (2.7). region.js exposes them as `life`, `people`, `town`, `trade`, `recipes`, `story`, `discs`, `ice`, `boats`.
- Layout: Longfjord (kind `fjordland`, r 4600) at (500, -500), an 8.6 by 6 km capsule along the bearing 2.356 (south-west to
  north-east); the fjord runs 7 km up it from the mouth at about (-2540, 2540), 1200 m across there and 600 m at the head, the Sill
  25 m deep at s 220, the basin 200 to 260 m, the Ice Wall 40 m high at s 7000. Ravenhithe on the north-west shore at s 900, the
  lee shore for the wind (from about west-south-west, `prevailingDir` 4.98). The Skerries (kind `skerries`, r 900) at
  (-5900, 5900), 4.8 km off the mouth toward home; the Herring Grounds between them and the mouth.
- Who owns the water: seabed.js owns every depth, the fjord's channel and Kelp Sound included. A generator draws land over it and
  returns null (or the seabed's own height) where it has no land, so the Sill, the basin and the sites keep their depths whatever
  task 1.2 does with the walls. Two approaches lie in Longfjord's reach, in the channel, for that reason.
- `look`: tint darker and greener than home's, `water { vis: 25, colour, absorb, temp: 4 }` (colour and absorb are proposed
  numbers for task 1.3; temp for task 1.6), a cold pale haze per island, a snowy landfall cloud over Longfjord only (the skerries
  are too low), `sky: { aurora: 0.6 }` for task 3.2. Nothing reads `tint`, `landfall`, `sky`, `colour`, `absorb` or `temp` yet.
- Placeholders: regions/north/islands/fjordland.js and skerries.js are stand-ins (the plan's capsule with plain walls at about
  56 degrees, the town's shelf, a 40 m ice front; domes for the rocks; nothing drawn) so that the kinds resolve. Task 1.2 replaces
  both files; tests/region/north-region.mjs runs its drawing checks once a generator no longer exports `PLACEHOLDER`.
- Tests: tests/region/north-region.mjs (node: the contract, the ground, the Sill, the basin, the walls, every site, the trawler,
  the approaches, the blend at the ring) and tests/region/north-gate.mjs (browser, run alone: `?region=north`, finds Longfjord
  first so the map check lists an island, then the gate's six checks at each place of its `PLACES` table; later tasks append rows
  there in their own block).
- Home changes: none in behaviour (the `KNOWN` row, the `DIRS` entry, the module table's rows and the views budget row); trace
  IDENTICAL, home-same.mjs passes. Coral changes: none (coral-region.mjs passes). On the open sea, encounters.js now also sights
  the north's islands on a voyage there (it reads every non-dev `KNOWN` region), as it does the coral chain's.

## Phase 13 task 1.7: home leaks and the warm

- **`reef` is a gated Key anchor.** regiongate.js `ANCHORS` gains `reef`, so `world.reef` reads null away from home (a counted anchor read, like `dock`). Its readers were found by the lint's regex (now `world.(dock|dockDeck|hut|fire|palms|boxes|reef)`), and `KEY_ANCHOR_READERS` in regions/modules.js gained the five new files: reef-life.js, sealife.js, corals.js, guides.js, rescues.js (the last three are home-bound, so they were already silent away). birds.js was listed already.
- **Readers fixed:** reef-life.js `fallbackAnchors` and the empty-heads fallback use the caller's `centre` away from home instead of the Key reef's numbers; birds.js (the home recipe) and sealife.js `findShallow` already took null, now commented. corals.js, guides.js and rescues.js already had a fallback or a home guard.
- **The warm helper:** boatkit.js `kitWarm({ boats: [yard ids], rigs: [character looks] })` returns warm items (two per boat and two per rig: the hull model, then the fit-out, so no frame builds more than one step) for a package's `warm()`. regions/coral/region.js lists the outrigger and a village person's rig. The north's package (task 1.1 and later) calls it with the fjord boat, the town boats and its people's looks.
- **Skeletons:** `hitch-path.mjs --north [--check]` (leave, sea, warm, cross, arrive; exits 1 until regions/north/region.js exists) and `region-memory.mjs` north trips (home, north, home, coral, home), on automatically once the package exists, `--no-north` leaves them out.
- **Home changes:** none (the tests below). **Coral changes:** the warm list gains the kit's programs (outrigger, one village rig).
- Tests: module-table, gate.mjs (anchors now 6), coral-gate.mjs, `hitch-path --coral --check`, `hitch-path --coral --check` PASS. A before and after hash of the home reef-life, sealife and birds groups was tried and is not repeatable here (two runs of main differ from each other), so home is argued instead: at home the `reef` getter returns the same object as before.

## Phase 13 task 1.3
Region-aware underwater colour (wip/p13-1.3-water). A region package's `look.water` now has four keys, documented in shared.js
above `UW_ABS_HOME`:
- `vis` (metres, Phase 12; dive.js `waterVis`, home 105);
- `colour` ('#rrggbb', its water seen level, standing where home's is `PALETTE.mid` #1b8fb2): dive.js multiplies the three underwater
  water colours (`SHARED.uwFog.vec[0..2]`, so the water volume, the fog every toon surface fades into, `scene.fog` and the background)
  channel by channel by colour / PALETTE.mid (shared.js `waterTint`, capped at 8 a channel, the last colour parsed is kept), after
  home's depth and absorption sums, so day, night, depth and clarity still move it;
- `absorb` ([r, g, b] per metre): shared.js `waterAbsorb` gives it, else `UW_ABS_HOME` (0.14, 0.05, 0.016, the same numbers as
  `SHARED.uwAbs`'s start). dive.js writes `SHARED.uwAbs` from it every frame under water, before its low-sun boost (it used to clone
  the uniform's first value once);
- `temp` (degrees C) for coldwater.js (task 1.6); nothing reads it yet.
A missing or bad colour or absorb gives home's numbers exactly. `dive.debug.S.water = false` ignores the region's (for the hash).
- Tests: `tests/region/water-look.mjs` (node: home, open, test and coral get home's absorption bit for bit and no tint, a package's
  wins, bad values fall back, the tint's sums); `tests/dive/water-hash.mjs [home|region]` (browser: in one page each, three home dive
  frames and the coral wall hashed with the region water on, off, on; a green-grey test water at 10 m must differ and restoring home's
  look gives home's frame again; picture in p4shots/water/).
- Home changes: none (hashes equal; the absorption is home's numbers, set each frame instead of cloned once).
- Coral changes: none (it sets `vis` only).
- Open: the north's colour and absorb are 1.1's proposal (#2f5a55; 0.24, 0.07, 0.1), read in this shape unchanged; the hash test's #2f6f5a is its own; judged by eye
  on a real GPU (Needs Colin). The sea seen from below (its mirror and Snell's window) reads the tinted fog colours; the light shafts,
  marine snow and caustics keep home's colours.

## Phase 13 task 1.6
Cold water and the drysuit (docs/PHASE13.md section 5), branch wip/p13-1.6-cold.
- coldwater.js (new, generic): `createCold({ state, player, modes, tier })`, made once in index.html after modes.js and updated
  each running frame after danger.js; regionCtx key `cold` (and `window.__tw.cold`). The meter (0..1) fills only in the water
  (swim, dive) where the current package's `look.water.temp` is a number below 20 degrees: 180 s at 4 degrees without the suit,
  1500 s with `state.g.upgrades.drysuit` (any truthy level), linear in (20 - temp), colder than -2 counts as -2. Survival mode
  fills it 1.5 times faster. Out of the water it empties in 150 s, in 30 s below deck on a boat with a stove (galley.js
  `stationsOf(tier)` has 'stove') or at a fire: the package's `town.fires` [{ x, z, r, rate }] (task 2.4 fills them; `rate` per
  second, else 1/30) and any `ctx.cold.addWarmth({ x, z, r, rate } | (x, z) => bool)` (counts only in the region that added it;
  returns its remover). `cold.warm(amount)` is the hot drink's hook for task 2.5. All numbers are in `COLD`.
- What it does: `player.chill` is null unless the meter is above 0; then { meter, breath, swim, full }. player.js multiplies breath
  seconds and swim speed by `chill.breath` / `chill.swim` (down to 0.6 and 0.75 at full, in the water only), and a full meter sets
  forceUp (the diver is turned for the surface) and blocks the duck-dive. The player is told once: "You are too cold to stay in.
  Get out of the water and warm up." (said again only after the meter falls below 0.8). It never hurts and touches nothing else.
- The bar: its own element `#cold` ("Cold" and a bar) to the right of the breath bar, shown while the meter is above 0.5 %,
  pulsing when full; it fits at 375 px wide. index.html's breath bar is untouched.
- Save: `state.g.cold = { meter }`, written only once the meter has moved; a missing or broken record reads as 0 and no suit
  (`cleanCold`, `hasDrysuit`). No save version step: save-migrate.js keeps unknown upgrade keys and fields.
- Co-op: per player. Each client runs its own meter for its own player on its own save; nothing is sent over the network.
- Tests: tests/cold/cold-node.mjs (node, under a second: home, open sea and coral never move in 40 minutes and write nothing; 4
  degrees in the test region and in the north's own package: 3 and 25 minutes; warm-up rates; town.fires; survival; two players;
  a save round trip and the v2/v3 fixtures) and tests/cold/cold-swim.mjs (browser, about a minute: ?region=test at 4 degrees, the
  real player.js turns a diver up after 180 s in the water with breath to spare, the sentence, the bar beside the breath bar at
  640 and 375 px, aboard it empties, water without temp moves nothing). tests/region/systems-ctx.mjs checks the `cold` key.
- Home changes: none in behaviour. player.js multiplies by 1 (exact) while `player.chill` is null, which is always at home, on the
  open sea and in the coral chain; the bar stays display:none there. Trace IDENTICAL. Coral changes: none.
- Left for later: the drysuit's sale and the hot drink (2.5), Ravenhithe's fires (2.4), whether 3 and 25 minutes feel right and the
  bar reads clearly (Colin's PC). Not done: no shiver animation or sound, nothing shown of a friend's cold.

## Phase 13 task 1.2: the north's island generators

- Files: regions/north/islands/fjordland.js (Longfjord) and skerries.js (the Skerries) replace task 1.1's placeholders, on 1.1's
  islands/plan.js frame; plan.js gains only `GNEISS` (the walls' and the stack's strata colours). The module table's two rows
  have their descriptions updated (no new rows). Test: tests/region/north-islands.mjs (node).
- Longfjord: walls rise from the channel's edge (the plan's `halfW`) at 51 to 61 degrees, with gullies, soft benches and wall
  rough, to a plateau 450 to 650 m up with peaks to about 680 m; snow from the record's snow line (patchy 90 m below it, shed by
  steep faces). The glacier tongue climbs from the Ice Wall (41 m, a fluted mesh in the kit's solid material with seracs) to over
  300 m 900 m behind it. Ravenhithe's shelf: 2 to 5 m, no slope over 1 in 10, 4 m of water within 40 m. Texture stretch on the
  walls is hidden by level gneiss beds in the painter, cliff faces (gneiss strata) on the lowest 30 m, talus, gully scree and
  about 300 sunk outcrops; four waterfalls down the deepest gullies.
- Who owns the water: the shape returns null in the channel and out at sea, except the outer coast's first 320 m, the walls' foot
  under the water (60 m, eased onto the seabed) and the beach off Ravenhithe, each `max`ed with seabed(), so the ground is
  continuous where the shape hands over (the test bisects every hand-over: 0.00 m).
- Skerries: whaleback rocks (smooth to the wind, broken in the lee) at the plan's places, Puffin Stack 50 to 65 m and sheer with a
  turf cap and guano, a flat seal ledge at 0.5 m on the lee of each rock the plan marks `seals`; the shape is null away from the
  rocks, so Kelp Sound is the seabed's (all of it 6 to 20 m).
- Anchors for later tasks: fjordland `town` (with `quay`, `facing`), `mouth`, `sill`, `iceWall`, `glacier`, `fjord` (every
  250 m), `falls`; skerries `stack`, `colony`, `sealLedges`, `kelpSound`, `islets`. Exports: `coastLines`, `iceWallMesh`,
  `splitShores`, `longfjord`, `SHELF`, `warm` (one strata program, shared by both kinds).
- Budgets: near 176k triangles (Longfjord), 80k (Skerries); far 1.9k and 0.6k triangles, 4 to 11 ms; ledger-driven builds with
  a worst step of 10 to 20 ms over four runs on this loaded machine (cliff faces in pieces under 1 km; shore dressing piece by piece).
- Home changes: none (trace IDENTICAL, home-same.mjs passes). Coral changes: none (coral-region.mjs, coral-islands.mjs pass).
- Left for Colin's PC: the look of the walls, snow and Ice Wall in the real renderer (the views budget is task 3.6). Shots here
  showed the waterline cliff faces as a plain grey band from 600 m out, and the walls' toon highlights reading whiter than snow.

## Phase 13 task 1.2b: the north's look

- The Ice Wall (fjordland.js `iceWallGen`, paced; `iceWallMesh` runs it to the end): slabs 8 to 56 m wide at 30 to 48 m, sloping
  and stepped tops, calved set-backs and jutting overhangs, deep blue clefts at irregular places, an uneven grimy band at the tide,
  bigger seracs, 18 fallen blocks (obstacles) and about 220 pieces of brash at its foot.
- The walls: darker cool gneiss with water stains down the fall line, warmer on the sunny shore, paler with height; snow is the
  brightest colour and lies in the deep gullies; ribs and buttresses in the shape, rough drawn out down the fall line; scrub and
  grass on gentler lower ground, 250 trees (was 170).
- The waterline: no cliff-face skin on Longfjord (it read as a level grey stripe); a dark wet band with an uneven top, a weed line,
  and clusters of big fallen blocks at the walls' foot instead. No tide pools on either island (the kit's pools hold anemones).
- The notch up the fjord is not in the islands: world.js `extendView` sets camera.far to fog.far + 1500 (4.6 km here, fog.far
  3040 m), so the 7 km fjord's far water and walls are clipped and the clear colour shows below the horizon. Left for the lead.
## Phase 13 task 1.5
The fjord boat (fjordboat.js): an 8.5 m double-ended open boat, nine lapped strakes a side with a red sheer strake, a high sheer
sweeping up to a curled stem and sternpost, ribs and floorboards, four thwarts, a lidded fish well amidships, an arched cuddy
forward with a doorway, one square sail on a yard, a side rudder on the starboard quarter and three pairs of oars on tholes.
ship.js draws her through the small-boat hooks (`SMALL.fjordboat`); shipyard.js appends her with `TIERS.push` (`regionYard:
'north'`, `carries: 4`) and finds her with `tierOf('fjordboat')`; rowing.js, parts2.js, mangroves.js, flags.js and regatta.js
POLARS carry her rows, voyage-polars.json her table. Existing tune keys only, ocean.js unchanged, trace IDENTICAL.
- The square sail is drawn only: ocean.js sheets her like a lug (one boom angle); `quad.square` in fjordboat.js braces the yard
  no closer than 53 degrees off the centre line, keeps it on its side while the boom flogs in irons, swings it round through
  square in a tack or a gybe (a yard lies the same end for end, so it never passes through the forestay), and drops it to the
  gunwale as she lowers. Her pointing (best to windward at 63 to 65 degrees true) is `tune.point` -0.42.
- New inert hooks: ship.js `SMALL[..].tillerAt` (the tiller frame on her rudder stock) and `navUp`, the lug branch's
  `lug.ropes` and `quad.square`, the dinghy's pennant now asks for `Q.flag`; rowing.js `rowGeom.at` / `stow.at` (a lock and a
  stowed place per pair) and `stow.rise`. Every other boat takes the old path.
- Seen at 7 m/s: 9.7 kn on a beam reach, 6.2 kn at TWA 60, in irons at 45; 180 degrees in 5.6 s; heel 9 degrees at TWA 65.
- Tests changed: tests/region/coral-trade.mjs (another region's boat may exist if the coral shed does not list it);
  tests/voyage/polars.mjs (in irons, a table 0 and a real speed under 0.05 m/s match). New: tests/fleet/fjordboat-shots.mjs,
  tests/fleet/fjordboat-save-node.mjs.
- Left for Colin's PC: a look at her under way at the helm, the yard swinging round in a tack and a gybe, and the oars.
- Gaps: the braces, tack and sheet are redrawn each frame straight from the cloth, with no slack. Task
  2.7 builds her through `boatKit`, which shapes her sail through ship.js shapeSail, so the yard's bracing comes with it.

## Phase 13 task 2.7
Ravenhithe's town boats (`regions/north/boats.js`, installed from `regions/north/systems.js`; test `tests/region/north-boats.mjs`).
- Four fjord boats, all `tier: 'fjordboat'`: `fish-quay` (a 55 m circle off the quay) and `fish-reach` (an 80 m circle up the fjord) troll
  from 5 to 19 h; `row-quay` rows a small loop along the town shore from 8 to 17 h on a calm day and lies at her berth on a rough one;
  `sail-skerries` sails a leg a day, 5 to 19 h, on a four-day round: quay, a night stop half way (off the mouth), the Skerries, half
  way, the quay (about 3.3 m/s; the whole route is 4.5 km, so no leg is over 2.3 km). By day two to four are always under way.
- Placement is a pure function of the game clock (`boatAt(i, t)`; t = (day - 1) * 1200 + time, as the coral boats), so co-op players see
  them alike. `calmDay(day)` (a hash of the day number, 70 % of days, never more than six rough in a row) decides rowing; it does not read
  the weather, which is each player's own. Before her morning window a boat holds the place and heading her last day ended in.
- Water (all checked over eight days): 4 m or more under every point and a 12 m ring, 45 m or more off any waterline, 150 m or more off
  every skerry (least 555 m), nothing past 4.5 km from the mouth, so the pack ice (the inner 2 km) and the Ice Wall's blocks are over
  4 km off. The bergs (2.2) drift down the middle of the fjord; only the sailing boat crosses it.
- The far model (`buildFarFjordBoat`, one draw call, 366 to 580 triangles) from `fjordboat.js` lines: sail set, stowed, or oars out (the
  rower). Up close the full boat comes from `ctx.boatKit.start('fjordboat')` in two steps through the frame ledger ('north-boats', 0.5 ms
  far / 6 ms near), one step a frame, a rest frame after each boat, only for a boat inside 300 m; the nearest two are shown full inside
  150 m (dropped past 170). Her sail is set from the page's wind (`windOn`, as coral).
- Measured (node, real kit, shared machine): hull-model step 30 to 60 ms warm (ship.js buildBoatModel, one generic hull for every tier,
  the reef outrigger's is the same), fitting-out step 15 to 28 ms. The hull step is over the 30 ms goal on this machine and is not this
  task's file to split; `kitWarm({ boats: ['fjordboat'] })` in the north's `warm()` (regions/north/region.js, not edited here) keeps
  the first-build costs (60 and 120 ms cold) out of play.
- Changes outside the north: none home or coral. `regions/north/systems.js` now registers the `boats` part (the first part there).
- Left for Colin's PC: a look at the boats from the quay and from the water; whether a boat lying at sea overnight half way reads right.

## Phase 13 far plane (north)

- `regions/north/region.js` look.viewFar (9000 m): world.js `extendView` takes it as a minimum for camera.far. The default (fog far + 1500, about 4.6 km) clipped the far water of the 7 km Longfjord and left a U-shaped notch of sky below the horizon. Regions without `look.viewFar` (home, open sea, coral chain) keep camera.far exactly as before (4616 m, checked in a browser probe). No log depth buffer; near stays 0.5 m, and depth resolution is set by near, so a longer far plane costs nothing visible. The mirror pass copies camera.far; the sun shadow camera is separate.

## Phase 13 task 1.5b: the fjord boat's look
- Her lapstrake planking reads at the helm and chase-camera distance: ship.js buildSmallSkin takes an optional `lapShade`
  (only fjordboat.js passes it): each strake its own shade (8%), the top 30% of a plank in the shadow of the lap above it (62%),
  and the lap's lower edge darker (40%). Every other tier's model is bit-identical (positions and colours hashed, tiers 0 to 14).
- On a run the yard comes on round to square: from a boom angle of 1.2 rad to ocean.js's SHEET_MAX (1.5) the drawn yard eases
  to PI / 2 (fjordboat.js `RUN0`). Drawing only; the trace is IDENTICAL.

## Phase 13 task 2.1: Kelp Sound (wip/p13-2.1-kelp)
- **kelpforest.js split (section 6).** A content region whose package has `life.kelp` gets its own forest from it:
  `regionKelpField(groundAt, spec)` (the zones with their depth window, density and clumps, the clearings as data) and a region
  forest built by the one kelpforest.js instance with the home forest's own materials, so it links no program the boot prewarm
  has not. It is made on the region change (a shell), its six plant geometries, rocks, crabs, seals and sunbeams are built in
  the frame ledger's 'kelp' slices once the focus is within 600 m of the zone (steps of 1 to 2 ms; no step over 30 ms), and its
  cells stream as the home forest's do. The home update() stays gated by the region gate; the region forest runs from a wrapper
  on dive.update (as divelights.js wraps it), after dive.js sets the water, so the darker light among the plants lands on top of
  it as the home forest's does. Everything it draws is under `kelp.regionRoot`, shown only away from home. `kelp.region` is the
  current region's forest (tests); leaving the region disposes it (geometry freed; the materials are the home forest's).
- **Kelp Sound (regions/north/kelp.js, data):** the north-kelp zone, 6 to 20 m on the 11 to 13 m bank between the skerries,
  thick in the middle and thinning over 140 m to the edge, five clearings, a plant slot every 2.1 m. Two cold north kelps, not
  home's giant kelp: oarweed (a stiff stipe to 60% of the height with red weed on it and a fingered blade fanning out on top,
  1.8 to 3.4 m) and sugar kelp (a short stipe and one long twisting ruffled blade lying over, 2.4 to 4.4 m), brown and golden;
  every plant stands 2 m or more under the surface, so nothing reaches the top and the boat is not slowed. Life: spider crabs on
  the oarweed stipes, green urchins on the stones (with pink coralline crust), a harbour seal or two through the stalks now and
  then. Swimming through it slows a diver as the home forest does, and it rustles.
- **sealife.js (kelp sites only):** in a region with life.kelp, SITES.kelp is its clearings (`regionKelpSites(pkg)`, ids
  `kelp-north-*`) from the region's first frame; leaving it for the open sea empties the list; home's come back at home.
- **zones.js (one line, outside the row's files):** its generic kelp steps aside in a region whose package has life.kelp
  (`kelpHidden`), so Kelp Sound is not drawn twice. The proving ground (no life.kelp) keeps the zones' kelp bed as before.
- **Home changes:** none in what is drawn or run. Inside kelpforest.js the home code was moved, not changed: the crabs are a
  `crabSet` factory, the sunbeams `makeShafts`, the sea lions' pass `stepPass` (shared with the seals); `crabGeo` and
  `urchinGeo` take an optional palette. The home forest hashes as on main (density grid 138c3db6, 78855 stipes f7f34979). The
  only new work at home is one null check after each dive.update.
- **Coral changes:** none (the chain has no life.kelp).
- Tests: new tests/kelp/region-node.mjs (node, ALL PASS) and tests/kelp/north-shots.mjs (shots); tests/region/north-gate.mjs gains
  a place among the plants and a 2.1 block (forest drawn, swum through, no zones kelp, the kelp sites); tests/perf/views.mjs
  gains `kelp-sound-dive` (--regions): 784 k triangles, 135 calls (the north's budget is 1.3 M / 320), the forest about 55 k / 10.
- Left for Colin's PC: a dive in Kelp Sound for the look. Under the north's green-grey water (red goes first) the plants read
  olive-brown near and green further off, darker than home's forest; the colours in kelp.js are lighter than the plants' real
  ones to make up for the low light 12 m down and may want tuning by eye. The forest has no colliders: its stones are small
  (under 1.2 m), and the north has no hook in the diver's collision chain away from home.
## Phase 13 coop test fix

`tests/region/coral-coop-node.mjs` failed three checks on main. Two (the steamer's money find) were already failing at 4216be8: the test took `W0.pick[0]`, which is the pearl shell crate since task 2.6 landed the real finds, not money. It now picks the money find (the stoker's tin) by kind. The third came from Phase 13 task 1.5: the fjord boat (north yard) legitimately carries four, so the check now says the outrigger is the only home or coral boat with a limit and the fjord boat is the only north one. The game code is unchanged.

## Phase 13 task 3.2: harder weather and the northern lights
- The climate's own rows drive it (weather.js "Cold climates"; the north's in regions/north/layout.js CLIMATE): `air` (1.5 degrees mean,
  3 either side, warmest at 14:00, 4 colder toward the Ice Wall), `smoke` (4 degree water), `falls` (the Ice Wall to the mouth and a
  kilometre out, 21:00 to 07:00). A climate without them (home, the open sea, the coral chain) runs exactly as before.
- Snow showers: the rain mesh draws a share of its drops (`snowShare(air)`: all rain at 3 degrees and up, all snow at 0.5 and under)
  as soft flakes falling at 1.1 m/s, fluttering and riding the wind; snow is quiet (the rain sound drops). `weather.state.snow`, `.air`.
- Sea smoke: where the water is 3.5 to 8 degrees warmer than the air, in light weather, low wisps round the camera (one new mesh,
  `tw-seasmoke`, drawn only then) and up to 0.4 of fog. `weather.state.smoke`.
- The fall wind: at night, in surges (about 190 s apart, some nights harder), the wind falls down the fjord: up to about 2.3 times the
  fair wind, turned toward the mouth, more chop and whitecaps; a gale over it drowns it. `weather.at(x, z, T)` now also gives `gust`,
  `wind`, `air`, `snow` and `smoke`, and its `veer` includes the fall's turn. `weather.state.gust`.
- More gales (data): base storminess 0.55, a storm corner off the outer coast (0.8) and the skerries (0.62) brew their own weather;
  the fjord stays sheltered (0.32). Over the region squalls are about twice as common as over home, storms a little more.
- Co-op: all of it is a pure function of the weather clock and the place, so guests get it from the existing snapshot (no new field).
- The sky split (events.js): the dome and the reflection are in their own group (`tw-events-skygroup`, marked so regions/home-hide.js
  leaves it drawn) and away from home the sky alone steps right after sky.update (events.js wraps the sky's update; `events.stepSky`).
  `regionSkyNight(day, odds)`: a region whose `look.sky.aurora` is set has its own aurora nights (the north: 0.6, about 6 in 10, from
  19:30 to 04:00 or so) and home's moon, meteors and eclipses; without odds it is `skyNight` exactly. The north's curtains
  (`twAuroraN`): a sheet hanging from a slowly folding line, a sharp violet hem, green rays rising and fading to violet, brightest in
  its folds, reflected faintly in calm water (the existing reflection disc).
- Found, not fixed (home): the events dome draws at renderOrder -1000, before horizon.js's opaque sky dome (-101), which paints over
  it, so at home the aurora, the meteors and the eclipsed moon look invisible (code reading and the north's first shots, not shot at
  home). In the north the dome draws at -100.7. Setting it there at home too is a one-line home change left for Colin.
- Home changes: none (weather outputs, weather.at, the rain mesh's uniforms and the aurora nights hash as on main; the home sky keeps
  its order and its shader path). Coral changes: none (hashed).
- Tests: tests/wx/north-weather.mjs (node), tests/region/north-gate.mjs (block 8), tests/wx/north-shots.mjs (pictures).
- Left for Colin's PC: the lights on a clear night in the fjord, snow showers and sea smoke by eye; the fall wind's feel at the helm.

## Home sky events were hidden by the sky dome (fix)
- Proved first at home (open sea north of the isles, forced aurora, meteor and eclipse nights, in-page hash of the final frame): with the
  events dome hidden the frame hashed exactly as with it shown, in all three. The dome drew at renderOrder -1000, before horizon.js's
  opaque sky dome (-101), which painted over it.
- Fix (events.js, one value): the events dome draws at -100.7 at home too, as in the north (after the sky dome, before its clouds at
  -100.5). Now the frame changes with the dome shown (aurora, fireball, eclipsed moon are in the shots).
- Ordinary skies: the dome is hidden on nights with no event, so a normal day, dusk, dawn and night render identically before and after
  (one page, same frame, the dome's order switched between -1000 and -100.7: equal hashes; the three event nights differ, as meant).

## Phase 13: the Ice Wall look pass
- The Ice Wall (regions/north/islands/fjordland.js `iceWallGen`, `iceWallPlan`) is one continuous tidewater cliff across the head of
  Longfjord, no longer a row of slabs each with its own height and tint. Its line wanders 6 to 35 m out in front of the ice's ramp in
  bays and buttresses; its top is 38 to 60 m, ragged with serac teeth, and seracs 5 to 14 m tall stand on the lip; 30 crevasse
  grooves 5 to 51 m apart, 1 to 7.5 m deep, most only part way down, a quarter to the water; nine calving scars set back and deep blue.
  Colour: white to pale blue, bluer low down, deep blue in the grooves and scars; the medial moraines run down it in grey-brown
  streaks and the lateral ones at its ends; a dark wet band with an uneven top at the waterline; brash ice thickest at the foot.
  The face is one smooth-shaded grid (the old one's flat-shaded columns read as slats under the toon light); it is merged with the
  kit's flat blocks into the one mesh, in the kit's solid material (no new program).
- The glacier's surface (the painter and the shape's `glacier`): crevasse fields across the flow in arcs bowed toward the front,
  spaced by noise and in patches, densest over the last 300 m, slanting at the margins (`iceSurface`); from afar a field reads as a
  bluer, greyer patch; snow bridges them up the valley (350 to 950 m behind the front); the medial moraines (`moraineAt`, the same
  lines as on the face) wander and break up. The regular sine stripes are gone. The shape carves shallow troughs along the crevasses
  and hummocks between them.
- Boats: the face now stands up to 35 m out over the water, so it puts obstacles along its foot (`mesh.userData.face`).
- Triangles: the near Ice Wall 20,444 (was 11,992), the island's near group 239,622 (was 231,170; under its 250,000); the far Ice
  Wall 1,584 (was 1,616). Build: 30 to 75 ms of work in all, paced in 3 ms steps, the worst step 13 to 15 ms on a cold first run.
- Tests: tests/region/north-islands.mjs (four new checks on the face and the crevasses).
- Home changes: none. Coral changes: none (only fjordland.js changed, which only the north's package imports; trace IDENTICAL).
- Left for Colin's PC: the face and the glacier by eye at speed, in sun from low angles (the toon bands on the bays and grooves).

## Phase 13 visual pass: the north under water (wip/p13-uwlook)
- **The problem.** Diving Kelp Sound at 8 to 10 m at 11:00 on a clear day was very dark, murky and olive; the kelp read olive,
  not brown, and the water looked like 5 m of visibility. Two causes: look.water.colour ('#2f5a55') is a multiplier on home's
  blue water (colour / PALETTE.mid), so it cut green to 0.37 and blue to 0.2 of home's and blacked the water out; and absorb red
  0.24 left a tenth of the red at 10 m, so the brown plants went green. On top, zones.js's 'kelp' kind (tuned for home's warm
  green kelp water) made the sound pea green, and the fjord basin ('deep' kind) dark navy.
- **regions/north/region.js look.water:** vis 35 (was 25), colour '#6ab87e' (a multiplier: in the basin at 15 m it gives a dark
  teal-grey), absorb [0.1, 0.05, 0.06] (some red to 10 m; blue a little faster than green). look.tint is unchanged and is read by
  no module (the surface takes zones.js's tint by zone kind); noted in the file.
- **regions/north/kelp.js:** browner plant colours (redder than the real plants so they read golden brown at 10 m); new keys
  `water` [0.46, 0.6, 2.75] (the sound's water brought back from zones.js's kelp green to the north's blue-green-grey) and `shade`
  0.18 (home 0.3: the plants are 2 to 4 m tall, there is no canopy overhead).
- **kelpforest.js (region forest only):** `waterIn()` scales dive.js's three water colours and the background by the spec's
  `water`, as far as zones.js's kelp weight reaches the lens, under water only; the canopy darkening reads the spec's `shade`
  (0.3 when not given). Neither runs at home (home's forest is a separate path; the home kelp package has neither key).
- **The 'up' shot:** the large grey blob is the surface seen from below (the sky through the window overhead; outside it the
  water reflects the dark bottom), as designed. The green plank-like slabs are the boat's own anchor chain (ship.js
  makeAnchorGear): the test anchored her at the start spot, so the chain runs down beside the diver 1.4 m from the lens, and each
  plain box link, stretched to 0.27 m, reads as a slab that close. Not changed (ship.js is outside this pass); a rounder link or
  no chain near the lens would read better.
- **Home changes:** none (tests/dive/water-hash.mjs and tests/kelp/region-node.mjs pass). **Coral changes:** none.
- Tests: new tests/kelp/water-node.mjs (node). Shots before and after: tests/kelp/north-shots.mjs and a 15 m dive in the fjord basin.
- Left for Colin's PC: judge the colour by eye (a real GPU, a real sky); the basin's level water is still a darkish teal at 15 m
  (its look comes mostly from zones.js's 'deep' kind; a brighter one would need a per-zone colour, which no region has yet).
  Seen in passing: a "Nassau grouper" journal entry and "a curious grouper has decided to follow you" in Kelp Sound.

## Phase 13: home species in the north (wip/p13-leak)
- **The bug.** Diving Kelp Sound, the journal logged a Nassau grouper and the diver heard "A curious grouper has decided to follow
  you." Two causes. (1) critters.js placed its hand-made kinds (hermit crabs, octopus, seahorses, morays, rays, cleaning
  stations, the grouper and batfish followers, guides.js's friends) and its data species (crabs, urchins, flatfish ...) by zone
  kind and depth only; it never read the region's species list, so every region with a 'kelp', 'reef' or 'wreck' zone got the
  home sea's animals. The far coral chain had the same leak (a curious grouper, morays, hermit crabs, spiny lobsters, conchs).
  (2) The north's life.species was still null (task 1.4, which lists the north's species, is not on main), and null means the
  home catalogue, so sealife.js and fishing.js spawned and hooked every home fish there too: the kelp fish, and at the surface
  of Longfjord the pods ("New in your journal: Spinner dolphin." by the Ice Wall: the spinner is a sealife.js pod of 'open'
  water). The home encounter kinds (dolphins on the bow and the rest) were already home only (regiongate here()).
- **The fix** uses the Phase 12 mechanism, sealife.js `listedHere` (the package's life.species; at home every species but the
  far coral ones, so home is unchanged):
  - critters.js: `KIND_SPECIES` names each kind's species; a kind lives in a region only when all of them are listed
    (`kindHere`), and a data species only when it is listed. assign() and the generic list skip the rest (their sites stay as
    built, so home's seeded sites are the same). Also: the ink, ray-burst and shell-swap lines were said on the first frame in
    the water when nothing had happened (their counters started undefined); they now start at 0.
  - sharks.js: a wreck zone's tiger shark only where the region lists 'tigershark' (the north's trawler ground had one).
  - schools.js: no bait ball or bait tornado where the bait fish (sardine) is not listed, and no listed-out predator in a ball.
  - sealife.js: `livesHere` (listedHere, or the package's life.critters) for the three modules above.
  - regions/north/life.js: `species` lists the cold species already in the catalogue (cod, pollack, herring, Atlantic mackerel,
    redfish, lingcod, seal, porpoise, orca, humpback) until task 1.4's list (which adds the northern group) replaces the line.
- **Home changes:** none in what spawns (tests/region/region-leaks.mjs pins a seeded critters run and the shark census on
  cec246d; tests/species/region-species.mjs's home hashes pass). The three false first-frame lines are gone.
- **Coral changes:** none in what spawns. The chain keeps its reef animals by listing them: a new key `life.critters` in
  regions/coral/life.js names the species only critters.js, schools.js and the shark census may show there (the hand-made kinds,
  the curious grouper among them, the home bottom species of its reef, wreck and open water, and the sardine bait balls with
  amberjack and tuna); sealife.js `livesHere` is listedHere or life.critters. It is kept out of life.species, so the chain's
  sealife.js spawns, rod list, bites and prices do not change. Seeded coral runs of critters, schools and the shark census, its
  sealife run and its rod list hash as on main (tests/region/region-leaks.mjs). The only coral change is the three false
  first-frame lines.
- Tests: new tests/region/region-leaks.mjs (node, a few seconds: home and the chain pinned; in the north and the chain every
  critter, sighting, line, school, sealife species, shark and encounter is listed); a leak block in tests/region/north-gate.mjs and coral-gate.mjs
  (critters, sightings, schools, sharks in the real page, and a forced bait ball).
- Not covered: birds.js still reads the home seabird table in the north (life.birds is null until task 1.4 / 2.3, which edit
  birds.js); kelpforest.js's region forest draws its own urchins, crabs and seals from the package's kelp spec (no species ids,
  no journal rows).
## Phase 13 task 3.6 (first pass): budgets, memory and hitches for what is on main
- Measured what is on main now: the north package, Longfjord and the Skerries with the Ice Wall, Kelp Sound, the town boats (their
  models), cold water, the weather and the aurora. The town and its people, the bergs, the humpbacks and the voyage are on other
  branches: their views and legs are left for the second pass (named as pending in tests/perf/views.mjs).
- Views (tests/perf/views.mjs --regions): the north's arrival, Kelp Sound, the fjord under the walls, the Ice Wall, the town boats near
  (two full models), an aurora night (events.forceSky), a snow squall before dawn up the fjord (weather.force), and the fjord boat fully
  fitted out in the anchorage. Each row now prints its texture count too.
- Fix (landproxy.js, gated): Longfjord's land proxy was 386,000 triangles (14 m cells over 8 km of land), drawn twice in every fjord
  view (the mirror and the far shadow). An island may now set `proxyCell`; Longfjord's is 25 m (122,000). No home, test or coral island
  sets it, so their proxies are built exactly as before (tests/region/north-region.mjs checks).
- Fix (zones.js, gated): the fjord basin is a 'deep' zone, and zones.js dressed its walls with outcrops and whips all the way down to
  260 m: 234,000 triangles nobody can see in 25 m water. A deep zone may now set `decorFloor`; the basin's is 60 m. No home or coral
  zone sets it (checked), and without it the stream draws the same random numbers as before.
- Fix (ship.js, boatkit.js, regions/north/boats.js): the fjord boat's hull model (ship.js buildBoatModel) cost 30 to 120 ms in one frame.
  `buildBoatModelSteps` builds the same model in four steps (the hull, the rig and sails, the sailor's full model, his pose with the
  lights), and `kit.start(id, look, { fine: true })` takes them before the fit-out; the town boats and their warm (kitWarm `fine`) use
  it. buildBoatModel runs the same parts in the same order, so home's boat is unchanged; the fine boat hashes the same as the whole one
  (tests/perf/build-steps-node.mjs, with other boats built between the steps). Node, warm: 6 6 13 7 17 ms a step (was 45 to 60 ms
  for the hull model). In the browser the most the town boats took of one frame fell from 60 ms to 27 ms (the fit-out step).
- hitch-path --north --check is real: after the arrival it sails into the anchorage, holds off two town boats until both are full
  models, and goes up the fjord to the Ice Wall; it fails on a program compiled after the warm or on a frame over 100 ms of which the
  north's own builds took more than 30 ms. Passes.
- region-memory: a stop inside the north ('fjord': the anchorage, Longfjord loaded, a town boat built up close). Twenty trips (home,
  the proving ground, home, the north, home, the coral chain, home; 300 crossings): textures at the returns home 34 to 36 (flat),
  programs 231 to 232 (level), heap 92 to 99 MB. The per-stop "no steady growth" checks fail at twenty trips: every stop, the proving
  ground's too, gains 23 to 30 geometries over the 19 trips, most of it after trip 9. Main without the north (--no-north, twenty trips)
  creeps the same way (the open sea 324 to 348 after trip 2, the village 354 to 384) but passes, as its first trip is high. Not yet
  traced: it looks like growth with the game clock (it starts later when trips are shorter), not a north leak. One trip passes (the
  default five was not run).
- Budgets, measured on main with the home species fix (736de77): every north view is within REGION_BUDGET.north (1.3 M, 320 calls).
  Triangles / calls / textures: arrival 249k/86/31, Kelp Sound 759k/114/33, the fjord walls 1.107 M/154/33, the Ice Wall 941k/122/33,
  the town boats near 951k/168/37, aurora night 560k/106/38, snow squall 938k/130/38, the fjord boat fitted out 1.161 M/159/32. Before
  that fix the walls (1.36 M) and the fjord boat (1.40 M) were over, from home's warm-water fish in the fjord. No budget change asked.
  Task 1.4's cold species will add their own fish: re-measure then.
- Left for the second pass: Ravenhithe at noon and dusk, under a berg, the Herring Grounds with humpbacks, the voyage, their legs in
  hitch-path and their stops in region-memory. The warm at sea has one 50 ms frame (the loader's warm list, one item).
- Home changes: none (buildBoatModel builds the same boat; the two knobs are unset at home; trace IDENTICAL). Coral changes: none.


## Free look: the camera can look up (wip/freecam)
- **The problem.** "Make it so the camera can freely move, currently you can't look up." camera.js held the orbit pitch at or
  above level (helm 0.08, on foot 0.06 rad), so the view could never tilt up to the sky, the masts, the cliffs or the aurora.
- **camera.js.** New lowest pitch UP_MIN -1.12 rad (about 64 degrees up) at the helm, on foot, on deck and swimming at the surface;
  the top limits (helm 1.53, on foot 1.4), the dive's limits, the default pitches, yaw (still a full turn), the helm's drift back
  behind the boat and the snap back after a dive are unchanged. Below level the boom swings under the look point:
  - the camera is kept above the sea (0.6 m, eased with the swell, never under 0.3 m), the ground (0.45 m, never under 0.25 m),
    and aboard or on a dock 0.45 m above the player's feet. The lens never counts as under water (SHARED.uw stays 0), so no fog or tint.
  - the boom: at the helm it comes in to 0.3 of its length (about 40 m behind her at -0.5 rad on the sloop at the default zoom,
    never nearer than 3 m past her ends), so the camera sits low at the water behind her and the hull and rig rise over it; the look-ahead eases toward her. On foot it comes in
    to 0.32, swimming to 0.6. The look point rises (0.5 m on foot, 4 m times the boat's scale at the helm).
  - framing (lookPoint): the view turns toward the look point and is tilted from the subject's elevation seen from the lens (the
    deck's centre at the helm, the head on foot and swimming). Down to -0.6 rad (UP_FRAME) the subject goes from where the plain
    view puts it to 12 degrees below the centre, so it stays in the lower part of the frame however low the camera sits; past -0.6
    the view tilts on up to 64 degrees and the subject slides out of the bottom (the sky, the aurora).
  - At pitch 0 and above nothing changes (the old code path; the default views hash identically to main, in one page).
- **cabins.js.** The below-deck eyes view looks up to -1.1 rad (was -0.75, and -0.24 in practice), the cuddy seat to -1.0 (was -0.5).
  The ladder view (-0.35) and the town scope (town.js, -0.35 to 0.25, a telescope) are unchanged. Photo mode already looks +-1.5.
  The gamepad's right stick goes through cam.turn, so it has the new limits.
- **Tests.** New tests/cam/freelook.mjs (browser): the limits; at the helm, on deck, swimming and ashore, by day and on an aurora
  night, at 30 degrees and at the lowest pitch: the lens over the sea, the ground and the feet, never under water; a storm swell
  swimming and at the helm; and at pitch 0, -0.3 and -0.6, by day and in a storm, the subject projects at NDC y -0.85 to +0.3.
  Screenshots in p4shots/freelook/. No existing test pinned the old limits (tests/cam/numbers.mjs only prints pitch_min_foot).
- Left for Colin's PC: the feel by mouse. Between level and -0.6 rad the view tilts up more slowly than the mouse moves at the
  helm and swimming (about 13 and 12 degrees of view at -0.6), faster past it; on deck at the lowest pitch the camera is 2 to 3 m
  behind you at knee height and may pass through a deckhouse or a rail (no deck-box collision on board, as before).

## Phase 13 task 3.6 follow-up: the geometry creep in region-memory (memcreep)
- Cause: the game clock, not a leak. Twenty trips with the clock running go from noon (day 1, game second 601 of 1200) past
  midnight (day 2, 03:30), and every stop rose from about trip 10 (19:00) on. Traced with a registry on BufferGeometry (creation
  stack per geometry, live while the renderer holds it), trip 2 against trip 20 at the open sea and the cay: +25 sea life species
  meshes (sealife.js Population.build: night risers and the roster coming into view; the number of built populations stayed 99 to
  106 throughout), +8 traders' far models first drawn as their routes bring them into view (traders.js, built once at start),
  +4 evening folk acts (folk-acts.js kindMesh: the lantern, mug and ladder kinds, made once and kept), +4 night sky spheres and
  planes made at load and first drawn after dark. Terrain tiles and their shadow stand-ins come and go with the sun's angle.
- Proof: the same twenty trips with the clock put back to noon at the start of each trip held every stop within 6 geometries
  (open 340 to 342, cay 373 to 375, fjord 364 to 363) and textures flat at 34 to 35; with the clock running the same stops went
  339 to 367, 372 to 399, 367 to 396 and textures 34 to 37.
- Test change (tests/perf/region-memory.mjs): every trip now starts at the run's time of day, so the stops are compared at the same
  game time (`--clock` keeps the old measure). The clock's own cost moved to a new day leg: the boat held in home's harbour while the
  clock steps through two days (15:00 to noon, nine steps of 45 s); each noon must be within the existing tolerance (40 geometries,
  5 textures) of the first, and the second day must not end more than 20 geometries above the first (the per-stop limit). No
  threshold was loosened. Twenty trips with the north and the chain: ALL PASS, the stops within +5 to +11 over 19 trips, the day leg
  392, 421, 416 at noon (night peaks 428 and 432).
- Left open: the JS heap still rises slowly with the clock held, 92 to 98.5 MB over 19 trips at the open sea (about 0.3 MB a trip,
  well inside the 30 MB tolerance); not traced.
- Home changes: none. Coral changes: none (only the test changed).


## Phase 13 task 1.4
Northern species and birds, data only. Branch wip/p13-1.4-species.
- `species/north.js`: nine new species in a `NORTH` group, kept out of the default list as `FAR_CORAL` is (haddock, saithe, lumpfish, Atlantic wolffish, Arctic char, Atlantic halibut, Greenland halibut, Greenland shark, grey seal). The red king crab is in `critters-species.js`. Journal rows are `NORTH_JOURNAL_NOTES` in `species/journal-notes.js`.
- `species/index.js` exports `NORTH`. `sealife.js` (FAR_SPECIES), `catch.js` (prices), `cooking.js` (names), `species/validate.mjs` and `tests/species/lineup.js` read it beside `FAR_CORAL`, one import and one spread each, so `speciesById` and prices know the northern species everywhere and none is listed at home or in the far coral chain.
- `regions/north/life.js`: the north's species list (`north`, the cold species the home catalogue has, the cold mammals) and its birds. The eider and the white-tailed eagle (`seaeagle`) are not in birds.js yet; task 2.3 adds them.
- Tests: `tests/species/region-species.mjs` section 4 (home and coral hashes unchanged; the north spawns and bites its list and not the reef fish).
- Home changes: none (the five home hashes are as pinned). Coral changes: none.

## Phase 13 task 2.3
Big animals in the north. Branch wip/p13-2.3-animals, on top of task 1.4.
- `regions/north/life.js`: `bubbleNet` (the Herring Grounds, 06:30 to 17:30, a bout every 1.5 h at 70%), `orcaPass` (a path up
  Longfjord, 05:00 to 19:00, a pass most days), `haulouts` (the three Skerries seal ledges, harbour and grey seals), the text in
  `encounters`, `colonies` (Puffin Stack with puffins, guillemots, kittiwakes and gannets; two white-tailed eagle pairs soaring over
  the fjord walls), `seaBirds` (the north's sea mix: kittiwakes, gulls, gannets, skuas, eider rafts).
- `encounters.js`: region kinds `bubblenet`, `orcas`, `seals`, rolled from the day and the clock through `sharedDay`, so co-op
  players see the same show. Pure helpers exported for tests: `bubbleBout`, `bubbleBoutAt`, `orcaPassOn`, `orcaPassAt`, `ledgeNear`,
  `pathPoint`, `hash01`. The bubble net: a spiral of bubbles, the ring boiling with herring, three to five humpbacks lunging up
  through it with open jaws and swollen throats, gulls and kittiwakes diving on the ball (a `BALL_SOURCES` bait ball).
- `birds.js`: `eider` and `seaeagle` (region north, appended after the last bird); `BIRD_LIST` leaves region birds out; colony how
  `soar`; `BALL_SOURCES`; the region sea mix from `life.seaBirds`.
- Tests: `tests/region/north-life.mjs` (node), a Phase 13 task 2.3 block in `north-gate.mjs`, `north-animals-shots.mjs` (pictures).
- Home changes: none in behaviour. The seeded home encounter run is pinned and matches the code before this task; the home bird list
  is the same 64; the encounter snapshot carries a `day` field; birds.js loops an empty `BALL_SOURCES` set each bait-ball read.
- Coral changes: none (seeded coral run pinned and identical; coral-life and coral-gate pass).
- The lunge (second pass): from the rise to the fall each whale is its own model (`lungeGeometry` in encounters.js, seven
  instanced pieces on one two-sided material): the flat rostrum with rows of knobs, the long pale flippers, the dark palate with the
  pale baleen comb, the lower jaw as a curved scoop (dark outside, dark red inside) dropping up to 60 degrees, and the pale throat
  with its pleat grooves ballooning as it fills. Each breaks the surface at its own moment and slant (30 to 60 degrees, a lateral
  lunge lower), heads out round the net, the front third out of the water; water sheets off the head and spills from the jaw, and
  herring spray from the gape. The species model swims the spiral, rests and dives. The material is two-sided as the species models
  are, so its program links when the first bout starts (not prewarmed: the prewarm runs at home).
- Left for Colin's PC: the show by eye, the puffins at the stack from the water, the eagles' height,
  whether seals slip off at the right distance, the frame rate during a bout.
- Not done: the eider and eagle have no encyclopedia or field-notes pages beyond their bird facts; the region encounters are not on
  the journal's encounter list.
- The lunge and the colony (third pass). The lunge model is three vertex-coloured pieces on one material (`lungeGeometry`: body with
  the flat knobbed upper jaw, palate and baleen; the lower jaw as a pleated pouch, dark along the lip, brim-full inside; one flipper
  drawn twice, rooted at `shoulder(side)`), about 6,500 triangles a whale. The white water is `WaterFx`: one mesh of quads (foam
  patches lying on the sea, spray, mist, herring), no spheres; the net's flat rings are gone, each whale keeps one splash ring. A bout
  at the lunge draws 9 calls and about 40,000 triangles. Puffin Stack's crowd (`colonyCrowd` in birds.js, `crowd` on the colony in
  life.js) is rock shelves at eight heights with their whitewash, 554 guillemots in rows, 170 kittiwakes on nests, 70 puffins by
  burrows on the turf rim (one mesh, built over about ten frames, the slowest under 16 ms in node) and 260 birds in the air flown by
  a shader (a second mesh): 2 calls, about 41,500 triangles. Both sets of programs are on the north's warm list
  (`encounterNorthWarm`, `colonyWarm`). The colony's ledge birds are drawn 1.8 times life size so they show from a boat.
- Still weak there: a lower jaw lying flat can read as a clinker hull from some sides; at 150 m the lunge is a dark cluster with
  spray; the whitewash under the shelves is partly inside the cliff's face mesh; few puffins show on the turf from close.
- Fourth pass: the throat is one smooth pale cream skin with grey mottling and fine grooves a shade darker (no separate strips);
  the gape is dark, the baleen pale, the scoop holds sea and silver herring. With a minute at the grounds before the bout, the bout
  links no program; what linked in that window before was the far shadow map's depth pass and the ripples' program on first use.

## Phase 13 task 2.4
Ravenhithe (regions/north/town.js, people.js): on Longfjord's shelf, about 180 m along the shore and 80 m deep, a stone quay 30 m
out to 7.5 m of water (a docking.js berth on its outer 14 m), a street along the shore, twelve houses of red ochre or tarred boards
(one pale) under turf or slate, the tarred hall with an open doorway, benches and a hearth, the smokehouse, the boat shed with a fjord
boat on the stocks and its slip, three racks of drying cod, a net yard, a tar pot, a lookout cairn toward the mouth and boats drawn up
on the beach. All in the island's merged props mesh (mats().solid, no new material or draw call); a far model of about 400 triangles.
Fourteen people with days, barks and talk (the text is held for Colin: not to merge before he reads it).
- Hooks: fjordland.js build calls `dressTown(K, I)`, buildFar adds `townFar(I, H)`, warm() adds `townWarm()` (one rig through
  boatkit.js kitWarm). systems.js installs `installTown` as its first part (`parts.town`).
- The package's `town` (TOWN) is plain data: quay, houses, racks, smokehouse, shed (`id: 'ravenhithe'`, door, slip), hall, stall's
  ground, and `fires` for coldwater.js: the hall (r 8.5 m, 30 s full to empty) and the smokehouse door (r 3.5 m, 45 s).
- For task 2.5: people.js `KEEPER` 'brenna', `BOATWRIGHT` 'haskel', `TEACHERS` (recipe ids proposed: fishsoup ragna, stockfish eskil,
  smokedherring tove, crowberrydrink margit, butteredhalibut jorund). TOWN.stall is a clear spot by the quay for the stall.
- Rigs: one ledger step a frame (buildCharacterSteps, then finish), a person every 0.3 s once the camera is within 900 m, each
  step booked at that person's distance; systems.js updates the town boats (2.7) first, so a boat's two steps stay together. In node
  the steps take 10 to 25 ms (one first step at 33 to 45 ms in some runs; 12 to 15 ms when timed again); in the page the longest
  was 23.7 to 28.5 ms (software GL, a busy machine).
- Walking is 60 m a game hour, so the town is compact and the days are built round few, long parts.
- Tests: new tests/region/north-town.mjs (node) and north-town-walk.mjs (browser, about 80 s); north-gate.mjs gains three places.
- Home changes: none. Coral changes: none.
- Left: the quay is only walkable and a berth; a boat can sail through it (boats meet only the ground). The modules.js rows for
  town.js and people.js still say "a stub". The town at dusk, the people's look and the barks in play are for Colin's PC.

## Phase 13 task 2.5: trade and food in the north
Ravenhithe's fish quay stall, the boat shed as the north's region yard, and five dishes (regions/north/trade.js, recipes.js; the text is
held for Colin: not to merge before he reads it).
- The stall (`TRADE.stall`, at TOWN.stall, keeper Brenna): sells stockfish, wool and tar (finds in the bag, which the home market buys at
  more: `FIND_PRICES`, merged into market.js PRICES as the coral chain's two are), the drysuit (kind `upgrade`: 1800 coins, a fixed price
  with no swing and no stock, sets `state.g.upgrades.drysuit = 1`, one to a person), and potato, milk, honey, butter and crowberries
  (cooking.js PANTRY, at `north`). Buys cod, halibut and herring by weight at the home market's prices (halibut at its own table until
  species/north.js, task 1.4, prices it) and the coral chain's pearl shell (56 coins, a find in the bag). Prices move as at home: the
  same daily swing, 3 % a unit supply pressure that fades 45 % a day, stock that comes back. The keeper is at the stall 6:30 to noon and
  1:00 to 6:30 in the evening (people.js); at other hours her talk says so.
- trade-ui.js: the stall panel keeps its coral code and gains a per-region `rules` (each stall's pure functions: the north's are
  trade.js `RULES`), the line kinds `upgrade` (sell) and `find` (buy: `st-find`), and the word the stall's landing goes by (quay, not
  jetty). Coral's panel text and prices are byte for byte as they were (coral-trade.mjs passes; its one assertion on the home market's
  new ids now counts Ravenhithe's three too).
- The boat shed: `installTrade` puts an E at TOWN.shed.door (`ravenhithe-shed`, region north); it opens the shipyard with
  `{ yard: 'north', name: 'the Ravenhithe boat shed' }` at the slip. shipyard.js needed no change: `regionYard: 'north'` (the fjord boat)
  is listed there and nowhere else, and home and the coral shed do not list her.
- Recipes (cooking.js REGION_RECIPES now holds the coral five and the north's five; RECIPES, the Gullhaven list and the starting
  cookbook are exactly as before): fishsoup (Ragna), stockfish (Eskil, wants dried fish), smokedherring (Tove, wants smoked herring),
  crowberrydrink (Margit) and butteredhalibut (Jorund). The drink takes no fish (`drink: true`), is never found by the experiment, and
  drinking it calls `cold.warm(1)` (window.__tw.cold) in any mode. cooking.js `inCold` is also true wherever `cold.temp` is set, so the
  warmth buff works in the north's water (it keyed on home coordinates and depth only).
- systems.js gains the `trade` part. tests/cook/coral-cook-node.mjs counts the coral dishes by region now (REGION_RECIPES holds ten).
- Tests: new tests/region/north-trade.mjs and tests/cook/north-cook-node.mjs (node); north-gate.mjs gains a place (the stall) and check 8.
- Home changes: market.js PRICES gains three new ids (loot-stockfish, loot-wool, loot-tar); every existing price is unchanged.
  Coral changes: none to its stall or recipes.
- Left: dried and smoked fish need the home racks and a schooner's smoker (cooking.js), so stockfish and smoked herring are cooked from
  fish prepared elsewhere; the hot drink and the other dishes need a fire or a stove, and Ravenhithe has no cooking station of its own
  (the hall fire warms but does not cook). Both for Colin. The halibut dish and the halibut line wait on task 1.4's species ids
  (`halibut`, `greenlandhalibut`, `haddock`, `saithe`); cooking.js reads `species/index.js` NORTH when it exists.

## Phase 13 task 2.2
Icebergs and the Ice Wall (ice.js, global; regions/north/ice.js holds the `ICE` record). Bergs are a closed-form function of the
game clock: one calving at the front every 300 s, every third one makes a berg that drifts out on the ebb (slower on the flood),
grounds on the Sill's inner slope for 5 to 14 hours when it is too deep for the water ahead, melts and fades after about a week.
Two players see each berg in the same place at any frame rate. Shapes: an icosphere laid over a lopsided waterline outline with
bays, walls undercut by a wave-cut notch that lean and taper to a worn rim, and a top that is a stepped tabular plateau, a dome, a
sloping wedge, a block with a shoulder or a shelf with pinnacles; a lumpy keel 1.5 to 2.8 times the height above water. White to
pale blue by facing and height, blue in the shade, undercuts and crevasses, a wet sheen and soft turquoise notch at the waterline,
a pale turquoise glow below, the colour blended per corner (no zigzag band). Checked: no straight top edge over a fifth of the
width (the old box bergs had several). Near models (up to 3 within 700 m) are built in frame-ledger
slices (taker `north-ice`), far models are about 200 triangles. The calving show: a slab topples off the front and sinks, a
splash, and a wave ring that runs down the fjord clipped to the water and knocks a boat once as it passes.
- Home changes: damage.js gains `OBSTACLE_SOURCES` / `addObstacleSource(fn)` and an `obstacleTick` after `boatTick`; with no
  source registered (home, coral) it returns at once. `hit()` takes an optional sentence. Trace IDENTICAL, damage tests unchanged.
- Coral changes: none.
- The Ice Wall look pass (261343b): the falls start at the face's foot from fjordland.js iceWallPlan's own line (`ICE.front.out`,
  12 to 35 m out where the falls come), taken at its nearest over the slab's width; bergs start at len - 100. Tested: 400 slabs
  start with their backs 1 m or more in front of the face, splashes over 8 m of water, 80 bergs born 2 m or more clear of it.
  The wave ring is clipped by the fjord's frame and the face, not world.groundAt (which reads the front's ice as ground).
- Outside the listed files: regions/north/systems.js (installs the `ice` part), regions/modules.js (`ice.js` row), north-gate
  rows in their own block. New tests: tests/region/north-ice.mjs (node), tests/region/north-ice-shots.mjs (browser shots).
- Left out: the fallen blocks at the front are not solid; swimmers and divers are not blocked by ice; the slab appears out of
  the static wall (the wall mesh does not lose it); pack ice is task 3.3 (`ICE.pack` is null, `addObstacleSource` is reusable).

## Phase 13 task 3.1
The voyage north and back: hearing of the north, its chart, the planner both ways, the signs of a cold coast, the compass's
region waypoints, and the first tested return voyage.
- **Hearing of it (town.js, rumour only):** `FAR_RUMOURS` gains the cold north. A rumour may now carry `from` (a day): Tam has not
  heard of the north before day 10, so the home rumour pool is as it was until then; from that day he tells it first. When both far
  seas are untold he tells them in list order (the chain, then the north the next day); the random number is drawn as before, so a
  day with one far rumour picks as before. Hearing it emits `heardOf` ('north', 'heard').
- **Its chart (charts.js):** "Chart of the cold north", 480 coins, `region: 'north'`. A far chart may carry `whole` (what the
  market's line says it puts on the world chart); the chain's line is unchanged.
- **The planner (worldchart.js):** the north's three approaches come from its package as the chain's do (no change was needed).
  The way home was broken: away from home the planner described the home sea from the map's found islands, which there are the
  current region's, so from the north it offered the north's own islands at home coordinates under the home sea's name. Away from
  home it now offers the home package's harbours (Driftwood Key, Gullhaven) and then the home islands the save's home fog
  (`state.g.explored`, its `;i=` list) has found. At home it is unchanged.
- **Where the planner thinks she is (worldchart.js):** its "me" read `state.g.world.origin`, which is written only when the game
  saves, so away from home between saves the planner's distance and bearing and the route log's points were off by the shifts
  since the last save (the browser test caught 106 km for a 127 km passage). It now reads the live origin (origin.js `ORIGIN`).
  At home both are 0, so nothing changes there; the route log of a voyage is now drawn where she sailed.
- **Signs of a cold coast (encounters.js, open-sea table):** a package whose `look.water.temp` is under `COLD_LAND` (8 °C; the
  north's is 4) is a cold coast. `landNear(x, z)` gives the nearest shore's distance (the same number as `landDistance`), whether
  it is cold and its region; each check away from home adds `c.landCold`, `c.landRegion` and `c.bound` (the voyage's `to`). Near a
  cold coast: no coconuts; the land birds are puffins carrying fish; two new kinds, **Ice drifting from land** (`bergybits`, by
  day, on a voyage, a few lumps of glacier ice in one draw, said against the bow and pointing at the land) and **The sea turning
  cold** (`seacold`, once on a voyage bound for that coast, a line and nothing drawn). Both conditions test `c.landCold` first, so
  anywhere else they roll no number: the seeded open-sea runs near the chain and mid-ocean in tests/voyage/farsea.mjs give the
  same counts as on main. The journal's open-sea list has ten entries.
- **The compass (compass.js):** shows the map's waypoint (`map.waypoint`, already the save's waypoint in this region's local
  metres through `waypointHere`), so the planner's harbour in a far sea, and a home waypoint seen from away, show on the strip
  with their distance through every origin shift (the Phase 12 gap). Without a map it shows a home waypoint only, as before.
- **Home changes:** from day 10 Tam tells of the north once (the pool has one more entry from then on). The Charts tab lists one
  more chart. A far waypoint now shows on the compass at home (it was left off). Nothing else: trace IDENTICAL, the home encounter
  table hash unchanged (tests/voyage/encounters.mjs), home-same ALL PASS.
- **Coral changes:** none in play. The coral rumour, chart text, coconuts, land birds and the seeded open-sea counts near the chain
  are as on main (farsea.mjs). Two existing test lines name the new entries (said here as the rules ask): farsea.mjs's "the home
  charts are as they were" leaves out `farnorth` beside `farcoral`; chart.mjs's open-sea table list adds `bergybits,seacold`.
- Tests: new tests/voyage/farsea-north.mjs (node, about 4 s): the rumour on the real town, the chart, arrival, the planner's way
  home from the north, the compass, the cold signs (forced and over 3000 seeded checks near the north, bound there and bound home,
  near the chain and mid-ocean). New tests/region/voyage-north.mjs (one browser, long): home to Ravenhithe on a watch and back
  home, by real clicks at the tavern and on the World chart, with the compass checked at each end and half way.
- Left for Colin's PC: the passage north and back in real time, with the signs seen on the last day; the bergy bits' look (white
  toon lumps, 1 to 3 m, most of each under the water) judged by eye. The planner still lists home harbours by island centre (as at
  home), so "Set waypoint" on Gullhaven points at the town, not an anchorage.

## Phase 13 task 3.5
Co-op with four players in the cold north (docs/PHASE13.md row 3.5). Two new tests and one bug fixed.
- **Bug found and fixed: the icebergs and Ravenhithe's boats on a guest's own day.** ice.js `installIce` and
  regions/north/boats.js `installBoats` read the clock as `(state.g.day - 1) * 1200 + state.g.time`. A co-op guest keeps its own
  save's day (index.html follows only the host's time), so a guest on another day saw other bergs, other calvings and the town
  boats elsewhere (2.4 km apart in the node test). Both now take the day through net.js `sharedDay(ctx.net, ...)`, as
  encounters.js and sharks.js already do. Solo and on the host `sharedDay` returns the save's own day, so nothing changes there.
  These two files are outside the row's net.js and remote-players.js; the fix is one line and one import in each, in a commit of
  its own. No bug was found in net.js or remote-players.js.
- **Same bug, left in the coral chain:** regions/coral/boats.js has the same clock line, so a coral guest on another save day sees
  the village boats elsewhere. Not fixed here (coral must stay as it is); the same one-line fix would serve.
- **Town goodwill:** nothing on main keeps any yet (no `goodwill` anywhere), so there is nothing for the host to own; the stall's
  stock and purchases are host-authoritative and tested. If 3.4 or a later task adds goodwill, it needs a co-op row here.
- **Room aboard the fjord boat:** she takes four (`carries: 4`) and a game holds four (net.js `MAX_PLAYERS`), so a fifth cannot be
  in the game at all; the host's seat book still refuses a fifth asking (crew.js `claim`), with the existing words "The fjord boat
  takes four, and every place is taken. There is no room aboard for you." No new text.
- Tests: new tests/region/north-coop-node.mjs (node, under a second): the fleet rule and wire for the north, Join the fleet for
  three guests, the stall (potatoes and the pearl shell priced alike on days 9, 2, 40 and 300; each player's own drysuit), the
  townspeople, each player's own cold meter, the bergs and town boats alike at four frame rates on four save days (and apart
  without the fix), the bubble-net bout and the orca pass, three guests on the host's gusts, snow and wind and its aurora night,
  the fjord boat's four places. New tests/region/north-coop4.mjs (browser, four pages, about 2 minutes, run alone): the host in
  the north, one guest carried across at the helm, two Join the fleet; no desync over 0.05 m; people, bergs, town boats, wind and
  the host's day alike; the stall and two drysuits; all four aboard the fjord boat; two guests in the water chill on their own
  pages; no console errors.
- **Follow-up for these tests:** the pack ice (3.3: floes alike for four, the push through) and the story (2.6: cairns and pages per
  player) were built in parallel and are not in them yet.
- **Home changes:** none. **Coral changes:** none (coral-coop-node and the fleet tests pass; trace IDENTICAL).

### Coral village boats on the host's day (co-op)
- regions/coral/boats.js read the game clock from the page's own save day, so a co-op guest on another day saw the village outriggers
  elsewhere. It now goes through net.js `sharedDay`, as the north's bergs and boats do (one import, one line). Solo and host unchanged
  (a seeded run of the boats' positions on five days is identical before and after).
- Test: coral-coop-node.mjs section 5b (four players on days 9, 2, 40 and 300 see the boats in the same places; fails without the fix).
- Checked for the same pattern in the region packages: none other (regions/coral/stones.js `state.g.day` is a per-player find record).

## Phase 13 task 3.3
Sea ice: the floe field in the inner fjord, its lead to the glacier, slow going and bumps (ice.js `createPack`, the `pack` part of
`installIce`; regions/north/ice.js `ICE.pack`).
- **The field:** from about 5 km up the fjord (a ragged lower edge, loose for its first 260 m) to 70 m off the Ice Wall's face (that
  water holds only brash and a few cakes: the calvings keep it open), 6 m off the walls. The pans are the cells of a field of points
  spaced 16 to 58 m by noise (a Voronoi field in the fjord's frame): each cell is cracked 1.2 to 5.5 m off its neighbours, clipped
  off the walls, the lead and the face's water, worn 3 to 16 % smaller and turned a little (so edges never match like a jigsaw), and
  some are dropped or split. Medium floes and cakes are thrown into the gaps, then brash lumps between them all. About 2,700 floes
  (750 pans) and 11,000 lumps cover about half the full pack's water.
- **The look:** near, a pan's corners are worn round and its long edges dented; its top is a snow relief (drifts and hollows over two
  rings, some bare or wet floes, melt ponds on bare ones, some old thick floes), a rounded rim, a blue-green edge to the waterline
  and a turquoise underside to its draft (4.5 times its freeboard); some pans carry a pressure ridge of broken wedge blocks. Far,
  each pan is its worn outline's top and a short side. Shore kit's `solid` material only: no new program (the north's warm list
  already holds it). Drawn in tiles 250 m long, two across (18 tiles): the full model within 420 m (at most six), the far one out
  to 9 km. About 97,000 triangles near and 18,600 far from the lead at 5.6 km; the whole field is 171,000 near and 32,000 far.
- **Built in slices:** the floes' plan (about 0.3 s of work in node) and each tile through the frame ledger (taker `north-pack`,
  2 to 8 ms a slice); in node the slowest frame of the whole build is 9 ms.
- **The lead:** dark open water 34 to 54 m wide winding (three sines) from the field's edge to the face, over deep water all the way;
  no solid floe in it, some brash and a stray cake.
- **The tide's sway:** the field moves up to 12 m up and down the fjord with the tide (a function of the game clock); a berg in the
  pack pushes the floes it meets out to its edge (re-placed every 0.3 s from the bergs' own clock).
- **Slow going:** a drag on the player's own boat (not a puppet): `speed *= exp(-c * (0.7 + 0.28 * |v|) * dt)`, c the loose ice
  there (0.22 in the lead, 1 in the full pack, 0 outside the field: the function returns before any sum, so outside the field
  the speed is not touched to the last bit). ocean.js is unchanged. The fjord boat in node at 14 knots of wind: 8.3 knots open,
  4.6 in the lead, 2.3 in the full pack; rowed in the browser: 1.9 knots open, 1.4 in the lead.
- **Bumps:** floes of 3 m radius or more are damage.js moving obstacles (2.2's hook, unchanged): circles filling each floe, moving
  with the sway. A hit at speed is a reef's hit with the floe's own sentence.
- **Co-op:** the floes come from the record's seed and the game clock on the host's day (net.js `sharedDay`, the line task 3.5 put in
  ice.js), so every player has the same floes; north-ice checks two frame rates and a guest whose save is on another day.
- Tests: tests/region/north-ice.mjs section 7 (node); tests/region/north-pack-run.mjs (browser: the fjord boat rowed up the lead to the
  Ice Wall with A and D only); tests/region/north-pack-shots.mjs (pictures to p13shots/pack/); north-gate rows and a check in its own
  block.
- Player text (for Colin): "You hit an ice floe at N knots. The ice scuffed the hull." / "... The ice scraped the hull and she is
  taking a little water." and, once on coming into the field from below it, "She is in the pack ice and goes slowly here. The open
  lead of dark water runs up to the Ice Wall."
- Home changes: none (ice.js runs only in the north; trace IDENTICAL). Coral changes: none.
- Left out: floes are not pushed by boats (a boat stops against a pan and must steer round it); swimmers and divers are not blocked
  by floes; the ocean's waves are not damped in the ice; the floe field does not change from day to day (no seasons).

## Phase 13 task 2.6: the wreck, the cairns and the discs of the cold north

Colin approved the text (the north story document for task 2.6); every line a player reads is from it word for word, apart from the
functional ones listed in the report (the card's aria label "A cairn").
- **The Kenwyn (regions/north/wreck.js):** a Gullhaven steam trawler on the Sill's inner slope at about 31 m, the steamer hull in two
  halves as the Helford is, her seven points in the Helford's proven places (the fish room tally and floats in the hold, the skipper's
  cash box with Fenwick's hand compass and his pocket book in the forepeak, the telegraph and the last page of the log in the engine
  room, the cook's tea tin in the shaft tunnel). The sites and the zone keep "The steam trawler"; she is the Kenwyn once a page is
  read. catch.js prices her two loot ids from the start, as it does the Helford's.
- **The cairns (story.js, cairns.js, systems.js):** five on the fjord's shores, 3.5 to 6 m up the walls' foot, from beside the Ice Wall
  (s 6650) to the south-east headland at the mouth; each sight stone on the next, the last on the Long Gate of Tavaren (the coral
  reef stones' target). Read by E from a walker or a swimmer at the water's edge (8 m), saved under `north-cairns/<id>`, a "Cairns"
  journal page, "The line of cairns" once all are read and "Two lines" once the reef stones of Ringwater are read too. One merged
  mesh in the shore kit's rock material (about 4400 triangles, one draw call), already warmed with the package.
- **The discs (regions/north/discs.js, discs.js REGION_DISCS.north):** the hall at Ravenhithe (3 m from the hall door, worked out from
  the fjord's plan as town.js does, so the root discs.js does not import town.js; it lies on a small patch of flagstones that cairns.js
  draws in the cairns' mesh, since the town draws no paving there, through a new `lift` on discs.js's land spot), Below the Sill (16 m
  abeam of the Kenwyn) and Kelp Sound swell (in the forest's north clearing, about 12 m).
- **Home changes:** catch.js's LOOT_PRICES has two more entries (`loot-north-floats`, `loot-north-handcompass`); discs.js lists the
  north's three discs in REGION_DISCS (placed only in the north; the home ten and their Discs page count are as on main), and its
  region spot resolver reads an optional `lift` (no home or coral disc has one). Its `discs-region` group is now marked as added by
  `discs.js (region)`, so regions/home-hide.js no longer hides it with the home discs away from home (before this, every region disc,
  coral's too, was placed but not drawn; seen in the shots). At home the group holds nothing drawn. The Discs page's intro names
  the cold north when north discs are found or current (the coral line is as on main). Trace
  IDENTICAL, home-same ALL PASS, tests/story/progress.mjs unchanged and passing.
- **Coral changes:** the coral three discs are now drawn in the coral (the home-hide fix above); their data hash as on main. One existing test line was narrowed: tests/cook/coral-cook-node.mjs's
  "a reload keeps them found" now checks the coral three only (it read every non-home disc, and the north's three are region discs too).
- Tests: new tests/region/north-story.mjs (node); north-gate.mjs's task 2.6 block (a swimmer below each cairn is offered it by name,
  each north disc is put down); tests/region/north-story-shots.mjs for pictures.
- Left for Colin's PC: reading the cairns and the log in play; whether the cairns read as cairns on the steep walls from a passing
  boat (they are about 2.5 m tall on walls 400 m high), and the Kenwyn in the green murk at 31 m.

## Phase 13 task 3.4: save and load in the north

Everything the north keeps already lives in `state.g` under owners that default a missing record, so the save format is unchanged
(version 3, no step; state.js and save-migrate.js untouched). This task proves it and adds the fixture.
- **What a north save holds:** the Ravenhithe stall (`regionTrade.north`), the dishes taught (`cook.known`), the cairns read and the
  Kenwyn's finds and pages (`found['north-cairns/<id>']`, `found['north-trawler/<point id>']`) with her loot in the bag, the north's
  discs (`discs`), the cold meter (`cold.meter`) and the drysuit (`upgrades.drysuit`), the fjord boat owned and sailed (`yard`), and
  where she lies (`world`, region `north`, origin {4, -32}). The pack ice and the bergs are not saved: they come from the saved day and
  time, so a loaded game has the same floes round her as the saved one.
- **Town goodwill:** there is no goodwill system on main (town.js counts talks for the session only), so nothing is saved for it.
- **The four places:** Ravenhithe on foot resumes on foot; a save diving on the Kenwyn resumes at the helm of the boat anchored above
  her (as at home and in the coral chain: a save made in the water resumes at the helm); the helm under way and the helm in the pack
  ice resume where they were.
- **Co-op:** a guest's trades go to the host's stall (trade-ui.js stallRecord, as for the coral chain); a guest's save keeps its own
  stall, day and money.
- Tests: new tests/region/north-saves-node.mjs, tests/region/north-saves.mjs (browser), fixture tests/saves/fixtures/history/v3-north.json
  (regenerate with `TW_WRITE_NORTH_FIXTURE=1`).
- Home changes: none. Coral changes: none.
- Left out: a save on the far part of Ravenhithe's stone quay (over water deeper than 0.75 m) resumes at the helm, as a save on any
  pier at home does (index.html placeWorld judges on-foot saves by the ground alone); a diver is not put back underwater.
- Left for Colin's PC: save in the town, on the Sill and in the ice, quit, Continue, on the desktop build.

## Small fixes: region warm list, deck camera clearance (wip/smallfix)
- **Far shadow depth and water rings warmed on arrival.** index.html's region `shared` warm list (regions/loader.js adds it to every
  region's warm list) now also has `farShadow.warm()` (the `packDepthToRGBA` depth pass) and pelagic.js's `tw-ripples` mesh. A page
  that had not drawn them at home (rendering off until arrival, as the frozen region tests and the north animal shows run) linked
  both on first use in the region: probe at the Herring Grounds and the coral approach, warming each again 3 s after arrival added
  1 and 1 program on main, 0 and 0 with the change. Home is untouched (the list is only used for regions).
- Still open: in that rendering-off start, three near shadow-map `depth` programs (three's own depth material variants for some
  northern casters) link on the first drawn frames in the north. Not on any warm list; with rendering on they link at sea.
- **Deck camera clearance (camera.js).** Aboard (mode 'crew') and looking up, the boom is cast from the look point to the lens
  against her deck boxes (ship.js deck.boxes, which now carry `top`: a house's roof with its hatch, a masthead) and the space outside
  her rail below its top (deck.rail), all in boat space riding her heel; shipyard.js sets `boat.deckSolid` (the sloop's too). On a hit
  the boom stops 0.15 m short (never nearer than 0.5 m); it eases as every boom does, but is never let past the hit. Pitch 0 and up,
  the helm, ashore and swimming are untouched.
- Tests: tests/cam/freelook.mjs (--deck-only for this part): sloop, cutter, three-master, four spots each, a full turn at the lowest
  pitch: never in a box or past the rail (the old camera: 587 such frames); in one page, fresh cameras from this camera.js and from
  d029604 give bit-identical poses and equal rendered hashes in eleven default and looking-up views.
- Left for Colin's PC: the feel. With a house right behind you the lens comes in to the head (the head fills a corner of the view
  at -0.6 rad), where before it saw through the house's walls.

## Save on a pier or quay resumes on foot (wip/piersave)
- Fixed: an on-foot save on a pier, quay or dock over water loaded at the helm. index.html `canStandAt` now also accepts a spot where `world.walkHeight` (the surface the player stands on) is above the ground and above -0.75 m. Dry land is judged as before; only a spot with nothing to stand on goes to the helm.
- Tests: tests/region/north-saves.mjs saves on the outer half and head of Ravenhithe's quay and on the deepest part of the home pier, and loads each on foot within 0.2 m.
- Not covered: a save made standing on the boat's own deck still resumes at the helm.

## Phase 13 task 3.6 (second pass): budgets, memory and hitches for the town, the ice and the whales
Branch wip/p13-3.6b. Measured in headless Chromium with SwiftShader (software GL), so the triangle and call counts are exact and the
times are only relative; a real GPU on Colin's PC is the check for the times.
- **Views (tests/perf/views.mjs):** eight new north views. Every view is within the north budget (1.3 M triangles, 320 calls) and the
  global one; no console errors. Triangles / calls (main, shadow, mirror and far-shadow passes together):

  | view | triangles | calls |
  |---|---|---|
  | north-arrival-helm | 274,540 | 88 |
  | kelp-sound-dive | 840,677 | 120 |
  | fjord-walls-helm | 1,164,860 | 181 |
  | ice-wall-helm | 1,032,923 | 132 |
  | town-boats-near-helm (2 boats' full models) | 1,009,121 | 176 |
  | aurora-night-helm | 585,284 | 110 |
  | snow-squall-helm | 1,065,419 | 153 |
  | ravenhithe-noon-walk (new; 14 of 14 people built and drawn) | 1,016,282 | 133 |
  | ravenhithe-dusk-walk (new, 19:00) | 1,080,670 | 158 |
  | under-berg-dive (new; 14 m down, 34 m from the biggest berg, its near model) | 896,457 | 123 |
  | herring-humpbacks-helm (new; a bubble net forced, 4 humpbacks lunging 70 m off) | 609,541 | 114 |
  | pack-lead-helm (new; in the open lead 5.6 km up, 6 near and 12 far pack tiles) | 990,346 | 134 |
  | voyage-landfall-helm (new; anchored in Ravenhithe's anchorage at 10:00) | 1,175,448 | 157 |
  | fjordboat-helm-full | 1,212,876 | 164 |
  | voyage-signs-helm (new; open sea 3.5 km outside the north's ring, bergybits forced, 5 bits) | 392,640 | 89 |

  Shots: p3shots/perf/p36b-*.png, p36b2-*.png, p36b3-under-berg-dive.png, p36b3-voyage-signs-helm.png (not committed).
- **fjord-walls-helm headroom:** now 1.165 M (the first pass had 1.226 M). Hiding parts one by one with an in-page canvas hash found
  several that change nothing in this view (the pelagic bait ball, about 25 to 33 k triangles; saithe, 21 k; the manta; terrain tile
  shadow stand-ins; isle props), but each is seen elsewhere (diving), so there is no cut that is invisible everywhere. Not changed.
  Seen on the way, not fixed (it would change the look): warm-water content reaches the north: the pilot fish and mahi under debris
  (activities.js, about 18 k), sargassum (zones.js, up to 22 k triangles, 95 instances) and the manta and bait balls. Worth a look by
  the owners of those files: whether the north should have them at all.
- **Fix: no program link after the warm.** hitch-path's new ice leg linked one shader program after the north warm: the hull's scuff
  decal (damage.js, a MeshLambertMaterial with a map), first drawn when the boat bumps ice. regions/north/region.js now warms a
  lookalike (a 1 by 0.44 plane, the same material flags, a 1 pixel white texture), as the coral's warmExtra does. It is only in the
  warm list and never placed in the scene, so the look is unchanged.
- **hitch-path --north --check (tests/perf/hitch-path.mjs):** new legs after the arrival: town (walk at the yard, every person built),
  wreck (dive over the Kenwyn), ice, whales (a bubble net forced), kelp (dive), dusk (the yard at 19:24 then 22:00); each north part's
  update is timed in the frame top as `north.<part>`, and the most each north ledger taker took of one frame is printed. Result after
  the fix: PASS no shader program compiled after the north warm; PASS no frame over 100 ms caused by the north's own builds; 1529
  frames, p50 14.7 ms, p99 43 ms, worst 234 ms (the new game, outside the north). Before the fix: FAIL, 1 program after the warm (the
  decal). Spikes of 57 to 60 ms in the whales leg are major GC (the heap drops 18 MB in that frame), not north builds.
- **The 50 ms warm frame:** traced with a probe that times each warm item. The worst is the fjord boat's fit-out item in kitWarm
  (boatkit.js: one call to ship.js refitBoatModel): 36 ms of the region taker, 41 ms frame; it links no program. The first town rig
  step (buildCharacterSteps) is 22 ms, 28 ms frame; every other item is under 16 ms. Not fixed: splitting refitBoatModel across
  frames needs ship.js's builder state (its module-level hull and rig globals) kept between frames; not cheap, and ship.js is the
  home boat's builder.
- **Near builds (30 ms per frame):** Ravenhithe's rig steps, the longest 18.6 to 20.5 ms (two runs): within. The pack (north-pack)
  14.9 ms and the bergs (north-ice) 14.2 ms: within. The town boats' full model (north-boats), the same refitBoatModel as above:
  34 ms and 48.5 ms in two runs (one 78 ms frame): OVER 30 ms. The first pass measured 27 ms. Left open with the warm frame above.
- **Memory (tests/perf/region-memory.mjs):** the fjord stop now waits for Ravenhithe's people too, and a new 'ice' stop (the pack's open
  lead 5.6 km up, the camera with the boat, every pack tile within 420 m built near) must not grow trip on trip. `--heap-sample` runs
  V8's sampling heap profiler from trip 2 and prints the call sites holding the most live memory. Three trips: ALL PASS (ice 443 to
  446 geometries). Twenty trips with the north and the coral chain (320 crossings): 2 FAIL,
  the rest ok. FAIL "no steady growth at the cay": geometries 347 at trip 2, 368 at trip 3, then 359 to 373 to the end (+21, the limit
  20). FAIL at the new ice stop: 416 at trip 2, then 424 to 442 (+26). Both are a step after the first reading and then noise, not a
  climb; textures flat (35, 36) at every stop; the fjord 386 to 406 and the other stops ok; returns home 344 to 357 geometries, 235 to
  237 programs; the day leg ok; no page errors. The cay's step was there before this branch (the same run before the decal fix: 354
  to 375). Not traced which geometries make the steps; the check was not loosened.
- **Heap rise (about 0.3 MB a trip):** the sample since trip 2 holds 2.2 MB live: native 745 KB, three.module.js 577 KB, terrain 163 KB,
  avoid.js 160 KB (the spatial hash's cells, cleared at 6000, so bounded), zones.js 90 KB, the fish rig's onBeforeCompile shader
  strings about 125 KB. The rest of the rise is not in the JS sample (likely V8's compiled code and feedback). The rise slows: at
  the open sea +5.1 MB over trips 2 to 10 and +1.3 MB over trips 10 to 20. No unbounded leak traced; not proven either way past 20 trips.
- **Home changes:** none. regions/north/region.js runs only in the north; trace IDENTICAL.
- **Coral changes:** none. coral-gate ALL PASS.
- Tests: north-gate ALL PASS, coral-gate ALL PASS, tests/region/north-region.mjs and north-ice.mjs ALL PASS, tests-lint PASS. No test was
  deleted, skipped or loosened. No player-readable text added.
- Left for Colin's PC: the times on a real GPU (the warm fit-out frame, the town boats' full model build), and a long play session's
  memory (the runs here are SwiftShader).

## Phase 13 task 3.7: the gate and a clean tour (wip/p13-3.7)
- **tests/region/north-gate.mjs, task 3.7 block:** eleven more places in `P37` (Ravenhithe's green, a house front, the smokehouse door,
  the racks, each of the three approaches, the water before the Ice Wall, ashore on the highest low skerry, on Longfjord's snowfield
  and on the glacier), put into PLACES above task 2.1's row (Kelp Sound's forest stays last: its check reads `PLACES.at(-1)`). New
  checks after the others: every row of PLACES can be visited in its own mode (a walk row is given up to 30 s for the town's decks to
  build in the ledger's slices: the quay's head is water until then); the coral chain's coordinates (its sites, islands, wreck, discs
  and approaches) and home's (islands, wrecks, the interactables that are put somewhere, the seabed discs) all lie inside the north's
  ring; a player put at each of the chain's coordinates is still in the north and nothing of the chain's answers there (no coral
  interactable or prompt, no market, no coral wreck section live, no coral disc put down). No existing check was changed.
- **tests/region/north-tour.mjs (new):** one page from a new save: the rumour and the waypoint by real clicks, a watch to Ravenhithe and
  landfall; the town walked (W) and Old Margit taught the drink (E); the stall (E at Brenna, Buy buttons: the drysuit, crowberries,
  honey); the boat shed (E, Buy: the fjord boat); a beam reach over the basin and 400 m rowed up the pack ice's lead with A and D; a
  cod landed at the anchorage; dives in Kelp Sound and under a drifting berg's keel; the meter filling at the drysuit's rate; the drink
  cooked at the hall hearth and drunk (the meter to 0, the bar gone); Puffin Stack photographed; the first cairn read with E. Test
  shortcuts as in the coral tour: the purse filled, the clock set to 9:30 on the morning after landfall, teleports between places.
- **Found:** inside the Skerries' ground (0.7 of their radius from their middle) photocam.js calls every picture "The Skerries", and
  Puffin Stack stands inside it, so the stack's sight can be photographed only from its seaward side. Left as it is (a design call for
  Colin); the tour photographs it from 250 m to seaward. The quay's walk strips exist only once the town's near build is done, so a
  player put on the quay's head before then (a save there loaded before the town builds) is in the water; for the saves task to judge.
- **Bug fixed (wildlife.js, one line):** the camera took an animal in trouble (wildlife.js's rescue) as a subject whether or not it
  was drawn. A rescue spawned at home before the voyage stays in the save; away from home wildlife.js's update is gated and
  regions/home-hide.js hides its model, but the camera, which still runs there, photographed it at its home coordinates: the tour's
  picture of Puffin Stack came out as "Young dolphin". The camera now considers the rescue only while its model is drawn.
- **Home changes:** that same line: at home the rescue animal can no longer be photographed from beyond 260 m, where placeModel
  already stops drawing it (before, an undrawn animal could be the subject). Nothing else at home. **Coral changes:** none (the same
  rule there: a home rescue is not photographed in the chain).
- **Found (test machine):** while the headless page held the pointer lock (after the fishing clicks) its renderer process grew by
  about 100 to 250 MB every 25 s, idle, with the game's JS heap and scene flat; it stopped at once when the lock was released, and
  before that fix the page was killed for memory near the end of the tour. The tour now lets the mouse go (Esc) after fishing. Not
  checked in a real (windowed) Chrome; tests/region/coral-tour.mjs uses the same clicks and may meet the same limit.
- **Cairn pages:** the notebook pages in the north's story unlock only when every cairn is read, so one cairn read shows as its row
  in the journal's Cairns page (the tour checks that row, the read count and the save).

## The four-masted barque, looked at again (wip/barque)

- **Paint and hull (barque.js, hulls.js, ship.js buildBigHull):** a steel ship's scheme: black topsides, a narrower white band that
  follows the sheer (hulls.js `band`), painted black ports along it (`ports`), the black strake that flickered teal is gone, a black
  counter (`transom: 'hull'`) with a gilt scroll under her name, the counter tapered 0.5. Masts buff with 14 sides, lighter slatted tops.
- **Decks:** a raised poop (to z 3.6, 0.6 m) and fo'c'sle head (from z 45.6, 0.8 m), each with a bulkhead, breastrail and ladders
  (`raised` on her lines; ship.js adds hull stations at the breaks). Chart house 1.9 m, the spanker gooseneck 1 m higher; the midship
  house 7 m long, 2.1 m high, half width 2.6, doors 1.8 m, two boats on skids over it. Capstans on the fo'c'sle head and abaft the
  mainmast, a windlass at the break, wheel and binnacle aft, fife and pin rails at her size. Deck planks about 13.5 cm
  (ship.js `plank`, her own scale; every other boat's geometry hash is unchanged, base and fully fitted).
- **Under way:** her wake and spray are sized for 55 m (ocean.js createWake samples by `wakeL`; spray floors use at most 24 m);
  heel tune 0.8 to 1.05 (1.4 was asked; her brief keeps close-hauled heel under 10 degrees in 21 knots, 1.05 gives 9.4). Square
  sails furled at set 0 roll tight on top of the yard (brig.js shapeCloth, the brigantine's too). The fore yards hang 0.42 m forward
  of the mast, the others 0.55: braced hard round, every yard clears every shroud by 0.22 m.
- **Helm view (camera.js):** zoomed all the way in at the helm, the camera goes to the poop, 3 m over the deck, looking forward.
- **Below (cabins.js walkForward, cabinfit.js):** her saloon is about 2 m from the centreline to the settees; you walk on through the
  door into the hold and through the doorway into the half deck, round the cargo, chests and mast. Other cabins keep one rectangle.
  tests/cabin/walk-fwd-node.mjs searches the walk. One test line changed: journal-node's "without the fix E was never the journal"
  for the barque now reads "only far forward of the ladder", since her walk now reaches the bookshelves; tests/cabin/walk.mjs walks
  forward longer in a long saloon (still to the walk's end).
- **Davits (barque.js "her quarter boat in radial davits", ship.js buildShipsBoat, shipsboat.js):** her ship's boat hangs
  swung out on the port quarter (z 0.9, abaft the jigger, clear of the gangway at z 22-27) from two steel radial davits with
  blocks, falls, a griping spar and gripes. Lowering, the tender goes down on the falls to the water and the falls haul back up;
  hoisting, she comes up from the water into the davits. The after fenders moved from z 2 to z 5 to clear her. Test changes in
  tests/fleet/barque-boat.mjs: the chock and hatch checks became davit checks; tests/ship/clip.mjs mounts the slings on her cap.
- **Not done:** a standing helmsman (character.js has only the seated pose); plating seams, hawse pipes and scuppers.

- **Not done:** radial davits for the ship's boat (it stays on its chocks over the boat's hatch, where tests/fleet/barque-boat.mjs
  places it); a standing helmsman (character.js has only the seated pose); plating seams, hawse pipes and scuppers.

## Boarding ladders (every boat that needs one)
The owner asked that getting into the boats use a ladder, so the character no longer clips through a hull. ladders.js plans each
boat's boarding from her built model and draws her ladder (docs/BOATS.md section 8 has the boat-by-boat table).
- **Player (player.js):** a new scripted move along a path in boat space (kind `ladder`, and the old `climb` for a roll-in),
  used to climb aboard from the water or a dock, to climb down a ladder, and for a jump over the side when the plain jump would
  pass through her rail or gear. The hands hold the ladder's rungs, one hand moving at a time, then the grab handles or the
  stanchions at the top. New player text: "E climb down the ladder" and "Down the ladder." The other prompts are unchanged.
- **Ladders (second pass, after the owner's review):** no steps anywhere. Stainless swim ladders on the yachts' and the
  catamaran's transoms (two tube rails, round rungs, grab handles); rope ladders with wooden rungs hooked over the rail of the
  smack, lugger and junk; pilot ladders on the brig and the barque (wooden steps on side ropes, spreaders on the barque's long
  one, two steel stanchions and a short steel ladder down the inside of the bulwark). Rungs 0.3 m apart, 0.42 m wide.
- **Animation (character.js):** a ladder pose, the knees lifting in turn a rung at a time with the hands; remote-players.js sends
  it as kind 5, so a friend is seen climbing (an older client shows no move).
- **Other files:** shipyard.js fits the plan on every refit (the sloop's old wooden stern ladder is hidden in favour of the new
  one); crew.js hands the sloop's deck to ladders.js; cabins, encounters, ownership, pet, rescues, shipsboat, traders and wildlife
  treat the new prompt as they treat "E jump overboard".
- Tests: tests/boats/ladders-node.mjs (node, every boat bare and full), tests/boats/ladders-shots.mjs (browser, shots).
- Left: the climb on a remote copy is drawn between position samples, so it can cut a corner by a few centimetres, and its legs
  step by the move's progress, not by the rungs. The brig's and the barque's pilot ladders come over the bulwark by its inside
  ladder between the stanchions; there is no gate cut in the bulwark itself. The look in play is for Colin's PC.

## Phase 13: state at close

Written at main 7baf197 (17 December 2026), from the Phase 13 task sections above. The cold north is on main and playable end to end in
tests (north-tour, voyage-north, north-gate). Nothing in it has been seen or heard on a real PC yet; everything below was run headless on
software GL.

**Done**
- The package `regions/north/` (id `north`, at {16384, -131072}, half 8000): Longfjord with its walls, snow, glacier and the Ice Wall, the
  Sill and the basin, the Skerries with Puffin Stack and the seal ledges, its own seabed, green-grey water (`look.water` vis 35 m, colour,
  absorb, temp 4), a far plane of 9000 m and approaches.
- Cold water and the drysuit (coldwater.js, the `cold` ctx key); region-aware underwater colour (dive.js, shared.js).
- Ravenhithe with fourteen people, the fish quay stall, the boat shed, the hall's fire, cooking at the hearth, the smokehouse and the
  racks, five dishes (the hot crowberry drink empties the cold meter), and four town boats.
- The fjord boat (tier 15, sold only at the boat shed, takes four); Kelp Sound (kelpforest.js's region forest); nine northern species, the
  king crab, the eider and the white-tailed eagle; bubble-net humpbacks, orcas, seals and Puffin Stack's colony.
- Icebergs and the Ice Wall's calving, the pack ice and its lead (ice.js, damage.js's moving-obstacle hook); snow, sea smoke, the fall
  wind, more gales and the northern lights (weather.js, events.js).
- The Kenwyn, the cairns of Longfjord and three discs; the voyage there and back (Tam from day 10, the chart, the planner's way home, the
  compass's region waypoints, the cold coast's signs); save and load in four places with no save step; four players in the north.
- The gates: north-gate over every place, north-tour, fifteen north views within `REGION_BUDGET.north`, `hitch-path --north --check`,
  region-memory with north trips, region-leaks for home species away from home.
- Beside the north: free look (the camera tilts up), the deck camera's clearance, on-foot saves on piers and quays, the home sky events
  shown, the four-masted barque looked at again.

**Known gaps**
- demo-check's `perf memory (five crossings)` day leg sits at its limit: of two runs in task 4.1 one failed it by a hair (noons at 384,
  405 and 426 geometries, the limit 40 over the first; the second day 21 above the first, the limit 20) and one passed (386, 426,
  419). Every return home and every stop passed both times. Not traced; no threshold was changed.
- Twenty trips of region-memory fail two "no steady growth" checks by a few geometries (the cay +21, the ice stop +26, limit 20): a step
  after the first reading, not traced. The heap rises about 0.3 MB a trip.
- The town boats' fit-out step (ship.js refitBoatModel) is 34 to 48 ms in one frame here (over the 30 ms goal), and the north warm has one
  50 ms frame from the same call. Splitting it needs ship.js's builder state kept between frames.
- In a rendering-off start, three near shadow-map depth programs link on the first drawn frames in the north (not on any warm list).
- Warm-water content reaches the north: pilot fish and mahi under debris (activities.js), sargassum (zones.js), the manta and bait balls.
- The north's colours (water, kelp, Ice Wall) were tuned on software GL and want a look on a real GPU; the fjord basin's water at 15 m is
  still a darkish teal (zones.js 'deep').
- Boats meet only the ground and the ice: a boat can sail through Ravenhithe's quay. Floes are not pushed by a boat; swimmers are not
  blocked by ice; the waves are not damped in the pack.
- A save on the quay's head before the town's near build has finished puts the player in the water (the walk strips come with the build).
- Inside the Skerries' ground photocam.js calls every picture "The Skerries", so Puffin Stack's sight can be photographed only from its
  seaward side (a design call).
- north-coop4 does not yet cover the pack ice or the cairns; the region encounters are not on the journal's encounter list; the eider and
  the eagle have no encyclopedia pages.
- A save made standing on the boat's own deck still resumes at the helm. A diver is not put back under water.
- Not in demo-check: north-tour, the co-op, save, town and pack browser tests, hitch-path `--north`, the shot scripts.
- Still being built: boarding ladders, and radial davits for the barque's boat. The barque has no standing helmsman.

**For Colin's PC** (docs/PHASE13.md "Needs Colin")
- The voyage north and back in real time, with the arrival hitch measured; Ravenhithe at noon and dusk; the town boats from the quay.
- The fjord under its walls and the Ice Wall from the helm; the northern lights on a clear night; snow showers and sea smoke; the fall
  wind at the helm.
- The green-grey water in Kelp Sound, under a berg and on the Kenwyn at 31 m.
- The cold: whether 3 and 25 minutes feel right and the bar reads clearly; warming up by the hall fire and with the drink.
- The fjord boat off the wind, to windward, rowed and in a steep sea; her yard through a tack and a gybe.
- The humpbacks' lunge, the puffins from a boat, the eagles' height, the seals slipping off; whether the cairns read from a passing boat.
- Free look by mouse; the barque's poop view, deck and walk below.
- Co-op with two real PCs into the north and back (four if possible); save in the town, on the Sill and in the ice on the desktop build;
  the 20-trip memory run on a real GPU.
- Reading the player text of task 4.1 (the guide's section 15 and the 0.9.8 What's new) before it merges.

## Phase 13 task 4.1
Docs and the demo checks for the close of Phase 13 (branch wip/p13-4.1).
- **docs/TESTING.md:** a Phase 13 test map (the package and its people, ice and weather, the voyage, gate, saves and co-op, boats and the
  camera, performance); the north rows that tasks had put in the Phase 12 tables moved there (region-leaks with them); the "What it runs"
  table gains the four far-region checks, the north's views, the north in the memory trips and tier 15 in the fine clip run; stale lines
  fixed (coral-tour's SKIP steps, `hitch-path --coral --check` now passing, 51 checks).
- **tests/demo-check.mjs:** `perf budget (regions)` must now measure the fifteen north views as well as the eight coral ones; new
  `voyage to the cold north and back` (tests/region/voyage-north.mjs) and `region gate in the cold north` (north-gate.mjs), both full mode;
  `boat clipping (turns, fine)` runs tiers 0 to 15 (the fjord boat: no clashes, 20 s). The timeouts are unchanged: the regions check
  took 33 minutes for its 28 views and the memory run about 8 minutes with the north.
- **docs/BOATS.md:** the barque's row after her rework (paint, decks, gear, wake, the poop view, the walk below, what is not done); new rows
  for the reef outrigger (missing since Phase 12) and the fjord boat.
- **regions/modules.js:** descriptions only: the coral and north package rows that still said "a stub" now say what each file holds.
- **docs/PHASE13.md:** a status line and the Deviations.
- **Version 0.9.8** (beta-rules.js, desktop/package.json and its lock, index.html's title and heading) and the What's new entry
  (whatsnew.js), with docs/PLAYER-GUIDE.md section 15 (the cold north), free look, saving on a pier and the barque: player text, in a commit
  of its own and held for Colin's reading. A marked spot waits in the guide and in whatsnew.js for the boarding ladders and the barque's
  davits.
- Runs (on this branch, game code as main 7baf197; browser checks under the shared lock, one at a time): demo-check `--quick` 8/8 PASS
  in 29 minutes (trace IDENTICAL, both eloops, clip, perf 37 views max 1.65 M / 380, co-op host and guest, gear, HUD); `perf budget
  (regions)` PASS, 28 views in 33 minutes, the north's largest fjordboat-helm-full 1.22 M / 166 and the most calls 217; `voyage to the
  cold north and back` PASS (3.5 minutes); `region gate in the cold north` PASS (2 minutes); `region gate in the far coral chain` PASS;
  `perf memory` FAIL once on its day leg, then PASS (above); big-clip-node 15 --turns --fine: no clashes. The rest of full mode (the
  yard full views, the fine clip of every tier, the feature suites) was not run here.
- Home changes: none in play (the version labels and notes are text). Coral changes: none.


### Phase 13 close: ladders, davits and the approved text (18 December 2026)
- Merged: the boarding ladders (every boat that needs one; no stairs) and the barque's quarter boat in radial davits.
- Colin approved the 0.9.8 What's new and the player guide, with the ladders and davits lines. Two What's new items were
  trimmed to the panel's 220-character limit (approved): the davits are their own item and the ladders item is shorter.
- regions/modules.js: ladders.js added to the module table (global).
- Left over: a real gate or opening in the brig's and barque's bulwarks at the pilot ladders (they board over the rail now);
  the lowering boat's oars hang below its hull; rope-ladder rungs are rigid; the barque's binnacle can be walked through.


### Phase 14: the Phase 13 leftovers (19 December 2026)
- Warm-water life stays out of the cold north: `region.js warmWater()` (no water temperature, or 20 C and up) gates pelagic.js's
  manta, weed-mat (pilot fish and bait) and working-bait cells and its landmark bait, mahi and manta groups, activities.js's floating
  logs and weed (pilot fish, mahi), and encounters.js's mantas and whale shark. pelagic.js clears its cells on a region change.
  Test: `tests/p14/warm-life-node.mjs`.
- Photos at Puffin Stack carry its own name: a region's sight (photocam.js regionPlaces) may have a `ground` shore and wins over the
  place it stands in (the Skerries) when its picture is within 12 points. Test: `tests/p14/puffin-photo-node.mjs`.
- The barque's binnacle blocks walkers: a deck box may be `{ cx, hx, z0, z1 }` (off the middle line; crew.js constrain). Camera.js's
  boom check and ladders.js's box test read only `x`, so they ignore it (the binnacle is 1 m high, the boom is not near it).
  Test: `tests/p14/barque-binnacle-node.mjs`.
- The oars stay stowed while the ship's boat hangs in the davits and ship once it floats (shipsboat.js). `tests/fleet/barque-boat.mjs`
  changed: it asserted oars out straight after E; it now asserts stowed while she hangs and out once she is in the water.
- Not done: turtles still spawn in the north's open water (pelagic.js, not named in the task).

## Phase 14 perf: memory checks, the town boats' fit-out, a stray file (wip/p14-perf)
- **The fit-out in parts (ship.js, fjordboat.js, boatkit.js).** `refitBoatModelSteps(model, LOOK, spec)` fits a boat out over several
  calls; `refitBoatModel` runs the same generator in one call, so every boat is built as before (all 16 tiers, two looks, two part sets
  hash the same as main; the trace IDENTICAL). The fjord boat's fit-out is eight parts: her skin 16 stations at a time (ship.js
  `buildSmallSkinSteps`), the rest of her hull (fjordboat.js `buildFjordBoatSteps`), the meshes, the sails, the rest. Between parts the
  builder's module state (colours `C`, lines `HL`, finish `FIN`, the bow roller) is the caller's. `kit.start(id, look, { fine: true })`
  steps it (the north's town boats already step until they get the boat); `kitWarm` fine has `REFIT_STEPS_MAX` (10) fit-out items,
  the one that finishes her draws her. The coral outriggers (not fine) and every home boat are fitted in one call as before.
- Measured in the browser (SwiftShader, one page, warm unless said): the town boats' longest fit-out frame 11 to 37 ms before (six
  boats), at most 8.7 ms after (16.3 ms for the first, cold); the north warm's fit-out item 29 ms before, 9.8 ms after, and the warm's
  longest item 12.5 ms (the sailor's model, buildBoatModelSteps step 3, not changed). Node, warm: the fit-out 17 ms in one step
  before, parts of 2.9, 2.3, 1.6, 5.3, 0.8, 1.6, 0.9 and 1.0 ms after. The hull model's step 3 is still 10 to 14 ms (39 ms once
  under load).
- **Memory: no region leaves anything behind.** A census of the three.js objects alive in the page (Runtime.queryObjects after a
  collection) at every return home over five trips with the north and the coral chain: objects 2611 to 2623, geometries 1221 to 1241,
  materials 806 to 818, textures 57, flat from trip 2 to trip 5. A heap snapshot at home after trip 2 and trip 5: +3.5 MB, of which
  2.9 MB is V8's compiled code (InstructionStream, TrustedByteArray, Code, FeedbackVector) and none is a game object; that is the
  0.3 MB a trip, and it slows as the code settles (task 3.6: +5.1 MB over trips 2 to 10, +1.3 MB over 10 to 20).
- **What the steps were.** renderer.info counts a geometry once it has been drawn, until it is disposed. Traced by creation site and
  owner (a registry on BufferGeometry), the cay's and the ice's steps and the day leg's rises were: (1) the sea-floor tiles. world.js
  draws them at half resolution while the focus is above y -0.6 and at full below it; a boat in the harbour's breeze heaves to -0.75.
  With drawing off between readings, a reading that fell in a trough drew every sea-floor tile in view at full resolution once, and
  from then on both of its geometries (the same buffers, the same index) counted while the tile lived: +26 at home's noon in one run,
  a step at home and noise at the cay and the ice. (2) things made at load and first drawn later: the stars, moon and Milky Way, the
  fireflies and dock lanterns on the first night, the traders' far models as their routes bring them into view. (3) the sea life's
  roster, which builds a different set of species each time. None of it is new memory after the first draw.
- **The test (tests/perf/region-memory.mjs), no threshold changed.** Each reading now updates the world once more for the boat's place
  at the surface before its frame (same time, no step), so the sea floor is read alike; every noon of the day leg is read after the
  same 90 s at noon (before, only the first was, and the later ones still held the morning's sea life, kept 60 s); new checks: the
  census above (no return home more than 60 objects, 40 geometries, 40 materials or 5 textures over the first from trip 2; a region's
  leftovers would be hundreds); each reading prints the sea life's built species; `--days N`.
- Before and after, one trip without the far regions and the day leg (the shortest run that showed it): before, noons 337, 356, 391
  (FAIL twice: +54 over the first, the second day +35); a second run with the noons settled alike but the readings as before:
  335, 357, 379, 371 (FAIL, the +22 traced to the sea floor above); after both changes, three days: 335, 355, 353, 344, the night's
  peaks 364, 364, 363, ALL PASS. The default run (five trips with the north and the coral chain, the day leg; demo-check's): ALL PASS,
  noons 385, 397, 390, the stops from trip 2 within +4 to +16 (the cay 351, 366, 373, 367: the traders' far models and the night
  things first drawn, see (2)), alive at home 2662 to 2675 objects, heap 90.9 to 92.4 MB.
- **Stray file:** tests/perf/out/path-p13-17.json removed (nothing reads it; hitch-path writes `path-<label>.json`), and
  `tests/perf/out/path-*.json` is ignored.
- Found, not changed (it would change what is drawn): the sea floor's resolution follows the boat's heave, so in a breeze the tiles
  under a moored boat switch between full and half resolution every few seconds (world.js `tiles.lowSea`, focus y > -0.6). It may be
  worth measuring the level from the sea's surface under the focus, or with some hysteresis.
- Pre-existing failures, the same on main: tests/ship/sailbatch-node.mjs (TypeError reading 'material' of null), tests/decks/decks-node.mjs
  (the ketch over its triangle cap), tests/helmseat/helmseat-node.mjs (the fjord boat's tiller under the seat).
- Not run here: twenty trips of region-memory (about 25 minutes). The cay's step from first draws, (2), is still there (+15 in five
  trips), so at twenty trips it may still come near its limit of 20. Left for Colin's PC: the fit-out frames on a real GPU.

- Turtles no longer spawn in the north's open water: pelagic.js's open-water cells, landmark turtles and shallow grazers, wildlife.js's
  turtle in a net (RESCUES `warm: true`), and encounters.js's nesting turtle and Old Barnacle need `warmWater()` (see the regionfish section).

### Phase 14: pots, nets and goods in the regions (regionfish)
- Pots catch the region's own animals (activities.js `trapNow()`: the region's `life.species` list decides, plus critters with
  `trapRegions`). The coral chain gives painted crayfish, tiger prawns and bluestripe snapper; the north gives wolffish, lumpfish
  and the red king crab (critters-species.js: now `trap: true`, priced, no longer marked protected; catch.js prices it). Home pots are as before.
- Nets in the regions (fight.js BEHAVIOUR `via`): herring takes the cast net and the night dip net, Atlantic mackerel the cast net,
  lumpfish the hand net (new row), bluestripe snapper the cast net. nets.js refreshes its lists when the region's species list changes.
- Goods preserved away from home are stamped with the region id (cooking.js `madeAt()`), so they earn the away bonus at Driftwood Key
  and Gullhaven. Warmth dishes use the region's own climate away from home (`inCold`: the home latitude rule is for the home sea only).
- Test: `tests/p14/regionfish-node.mjs`. Fix to `docs/drafts/fieldguide.md`: three "In the game" lines name the new nets and trap.
- Left: the north stall still buys only cod, halibut and herring (B-03); coral aquarium fish rows (B-04).

## Phase 14: cooking, posters and the price list (wip/p14-cookfix)
Fixes from the activities audit (scratchpad p14-audit-activities.md), one commit each, tested in tests/cook/fire-node.mjs.
- A-01: activities.js no longer answers E at the Driftwood Key fire; cooking.js's cook-fire interactable opens the cook panel there
  (the home kitchen, smokehouse and racks). A cook panel opened at a fire has a fire tab: the night's story (once a night) and sleep.
- A-02, A-03: E at a beach fire opens the same panel (the campfire). Each food fish in the bag has its own Cook button on the fire
  tab; nothing is eaten on a bare E, and sleep is offered with fish in the bag. A fish cooked there emits 'eat' (30 food in survival).
- A-04: the six dead posters name beach finds (loot-find-*); loot-slate became the cedar slat. Orders take common finds from the pocket.
- B-01: the market's Price list is every home species the stall buys (canBag and not unsellable): 131 rows, crabs, lobsters, squid in.
- A-05: drying at Ravenhithe's racks takes no salt (Eskil's stockfish line); the home racks still do.
- A-07: the hold is reachable at the Ravenhithe smokehouse and racks only with the boat within 40 m; the galley opens aboard.
- Known, not mine: tests/world/activities.mjs camp section fails "without wood" on main too (a cedar slat find lies on the chosen
  beach spot, so E picks it up).
- Left: A-06 (preserved goods stamped 'home' away from Gullhaven), B-02 to B-04, Jorund's dish still needs salt from home.

## Phase 14: saves put you back where and how you saved (wip/p14-saves)
- save-place.js (new): `writePlace` and `resumePlace`, used by index.html writeWorld and placeWorld. A save now records the place
  as it is: on her own deck (`mode 'deck'`, the spot in boat space and the facing from her bow, `below: 1` in her cabin, hold or
  half deck), swimming and diving (the depth and the breath; the cold meter is already in `state.g.cold`), and on foot on a walk
  surface over water (`on: 1`). Only fields are added, so the save stays version 3 with no migration step: an older build reads the
  new modes as a save in the water (the helm), and an older save loads by the old rule.
- Continue: on deck at the same spot (crew.js `local`, `standAt`), below at the same spot with no ladder or fade (cabins.js
  `restoreBelow`), in the water at the same place and depth with the breath as saved (no safer rule: running out of breath only turns
  a diver for the surface), on a pier, jetty or quay even on a fresh page (world.js `ensureWalkAt` builds the island under the spot at
  once; town.js walks Gullhaven's quay from its layout before the town is built and lays it out at once on such a load).
- Audit C4 (a swimmer far from the boat resumed at the helm) is the same fix. Audit C9: a co-op guest's autosave no longer writes the
  host's boat into the guest's save; it keeps its own world from before it joined (`worldForSave`).
- The Kenwyn: a dive save there now resumes under water over her, so the player guide's line ("you come back at the helm of the boat
  anchored above her") is wrong for new saves; older saves there still load at the helm. The guide line is changed in a separate
  commit for approval. tests/region/north-saves.mjs and coral-saves.mjs expected the helm after a dive save; they now expect the diver.
- Left: a save made mid-climb on a ladder (ladders.js transit) is written as the mode at that moment; a co-op guest standing on the
  host's deck writes its own pre-join world (it cannot resume on a boat that is not its own).


## Phase 14: the counted pause, the guest's calendar and the guest's own boat (wip/p14-pause, 19 December 2026)

From the core audit (C1, C2, C3, C8, C10).

- **Pause (C1 to C3).** `pause.js`: the game is paused while anybody holds it. `pauseHold(state, name, alive)` and
  `pauseRelease(state, name)` replace every `wasPaused = state.paused; state.paused = true` and its put-back (25 holders in 23
  files: the menu, every panel, the sleep card, the market bed, the telescope, the whale fall camera, photo mode, the load
  cover). Each holder only gives back its own hold, so no order of opening and closing can leave the game frozen. `alive`
  says whether the holder still stands; a hold whose holder is gone is dropped on the next read. `state.paused` reads as
  before; writing it still works for tests (`true`: a hold named `(set)`, `false`: drop every hold). `__tw.pauseHolders()`
  lists who holds it. The pause menu also no longer opens on Esc while the sleep card or the market bed's card is up.
  `wildlife.js closePanel` used to set `paused = false` outright; it now gives back its own hold.
- **Not done here:** `state.js` still declares `paused: false` with the old comment (another branch owns that file); the first
  hold turns the field into the accessor. `contests.js`, `cooptrade.js`, `creative.js` and `skills.js` still read
  `wasPaused` to decide whether to reopen the pause menu on closing; that read is harmless and was left as it is.
- **A guest's calendar (C10).** `coopclock-rules.js followHostClock`: a guest compares day and time as one number with the
  host's, plus a whole number of days fixed on joining, so the guest gains a day exactly when the host does. The guest keeps
  its own save's day number (as `net.js sharedDay` expects). Its day number never goes down in a session: a guest that is
  ahead and already over midnight waits at 00:00 for the host.
- **Open:** on joining, a guest just after midnight under a host just before it takes the host's time of day on its own
  day, so that one day is short for the guest (as before this change).
- **A guest's own boat (C8).** `coopboat-rules.js`, used in `crew.js switchMode`. When a guest's session ends: aboard, she
  stays under the guest's feet; ashore and more than 150 m from her, in the region the guest joined in, she goes back where
  she lay before joining, stopped and at anchor; otherwise (swimming, diving, beside her, or another region) she is stopped
  and anchored where she is. In water deeper than 40 m the anchor does not go down (as for any boat): she is stopped with
  nobody aboard and her sails come down.
- **Open (C9, not in this branch):** a guest's autosave during the session still writes the host boat's place.
- **Tests:** `tests/pause/holds.mjs` (node), `tests/pause/play.mjs` (browser), `tests/coop/clock-follow.mjs` (node),
  `tests/coop/own-boat.mjs` (node). The guest's boat was not played in two pages here; that needs a co-op run.

## Phase 14: player state fixes (wip/p14-statefix)
- C14, the ship's boat and the region's ring: reproduced in node (tests/fleet/shipsboat-region-node.mjs fails on the old code: a
  second lowering wrote over the ship's place). Fixed by refusing: the loader asks shipsboat.js cross() first, and the boat (or a
  swimmer) is put back 40 m inside the ring and stopped. Bringing the ship along was not chosen: she lies at anchor with nobody
  aboard, and moving her model, her record and the player's boat across a region switch at once is a second save problem.
  canLower also refuses while a record is out in any region. Checked in the page by tests/fix/statefix-browser.mjs.
- C6 and C7: on state 'load' (New game and Continue) the oars are in (rowing.reset), the vane is off (shipyard.js) and no
  scripted move, tumble or held E carries over (player.stopMoves, called from crew.js).
- Other state that may leak the same way, from the code only (not seen): a running sea encounter (encounters.js keeps `active`,
  no load handler), cliffdive.js's player.puppet mid-flight, fishing.js's active cast, cam.diveView at the helm. The page run
  found none of them set after New game, but it did not set them first.
- C16, E at the helm: when another layer's prompt has E at the helm, a tap does that thing and holding E 0.5 s leaves the helm
  (player.js, crew.js gives it the helm prompt and the leave). This also frees the helm beside a berth ("E throw the lines",
  "Slow down to moor"). docking.js's moored "E stand up · hold E cast off" keeps its own hold.
- Region loader: a failed region is fetched again on the next approach, 30 s later still in reach, or on loading a save made
  there (tests/region/loader-retry-node.mjs). Still owed: saying it on screen while at sea.
- C12, co-op sleep: the host waits only for friends in the host's region (tests/coophome/sleep-away-node.mjs, fake net).
- Not done: C11 (the host on a watch with a panel open) and C13 (the ninth guest request) need a live two-player session to
  confirm; neither was reproduced, so neither was changed.
- Owed on Colin's PC: feel of the 0.5 s hold at the helm with a trader alongside, on keyboard and controller.

## Phase 14: boats fix pass (boatfix)

Done from the boats audit (B01 to B14): a sold used boat forgets her fault; a watch reads the bound menu keys (keys-lint passes); hints and one-time tips
show the bound key (`keyText` in controls-settings.js, the `(R)` reef hint in index.html); no O hint on boats with no sweeps; the dive platform adds reach on the
Pearl lugger (`boardReachFor`); lookout range and crane lift follow hull length (`lookoutRange`, `craneKgFor`); the outrigger and fjord boat have a fleet group,
a cask and a heel row; the achievements wiring test searches clear water; the guide prices match the code. Tests: tests/boats/fixes-node.mjs.
Open: B15 (more boat tips), B16 (coral and north achievements), B17 (Ravenhithe anchor depth) were not part of this pass. tests/achievements/hooks.mjs needs a run on Colin's PC.

## Phase 14 teach: boat tips (B15) and the achievement draft (B16)

- tips.js: eight one-time toasts (`MOMENT_TOASTS`, words in tips-text.js) for what a player meets after the first hour: the shipwright and slots, oars, the wind vane and course keeper, reefing, anchoring depth, the world chart and voyages, the ship's boat, the cold bar. Each fires at its first real moment (`MOMENTS`, polled twice a second even while a panel is open; the anchor tip fires on the depth refusal), is saved in `state.g.tips.seen`, waits while the guided first hour runs, and shows once. index.html passes the `watch` getters.
- Tests: tests/discover/rules.mjs (each tip, its trigger, once only, save reload, first-hour wait).
- B16: eleven draft achievements for the far regions, voyages and big boats are in the scratchpad draft (p14-achievements-draft.md), not wired: they need Colin's approval, the Steamworks entries, two new state events and every test that hard-codes 50.

## Phase 14: prompts fix pass (prompts2)

- C17: one list of plain prompts, `PLAIN_PROMPTS` and `isPlainPrompt()` in prompts.js (re-exported by player.js). shipsboat, wildlife, traders, rescues,
  encounters, pet, ownership, cabins and seacaves all ask it, so a seat, the hatch, a fitting, an animal or a find wins over a plain way on or off the boat in
  the same order everywhere. tests/p14/prompts-node.mjs fails if a layer keeps its own copy. Change in play: a trader, rescue or sea find now also yields to
  "E board the boat" and "E step ashore" (before, only some layers did).
- C18, below deck: E with nothing in reach says so instead of doing nothing (cabins.js).
- C18, helm: not changed. After a tap of E at a moored helm the prompt is already "E step ashore" (findLanding reads the boat, not where you stand), so it is
  two presses with no walk. A one-press step ashore would take away the only way to stand on deck while moored at a quay, so it was left out.
- B04: the guide now says what the game does: a tap stands you up, holding E casts off.
- B17: the anchorage marker is 24 m deep, the harbour site is inside its 12 to 35 m, and the sailing boat's berth is 27 m; nothing was moved. The 40 m rule is
  unchanged. The guide now says to anchor on the shelf (tests/p14/ravenhithe-anchor-node.mjs).

## Phase 14: trade and market fixes (wip/p14-trade2)

From the activities audit (B-02 B-03 B-04 C-03 D-02 E-02 F-01 A-10); node test tests/trade/p14-trade2.mjs.
- B-02: catch.js drops the market price of every species that fight.js lets go or keeps for the aquarium (the table had about 55 dead rows).
  The species data keeps its own `price` (species/validate.mjs asks for it; the journal and the order board fall back to it). Swordfish and
  marlin (kind 'n' in the register but bagged and sold) stay priced: they are caught on a rod and sold, which the guide says. Two existing
  tests changed on purpose: tests/species/region-species.mjs (prices pin 387ef705bcc7 to d4cea7c3b9c5; the far coral price check now covers
  bagged fish) and tests/region/coral-trade.mjs (at least 5 priced far coral fish, was 10).
- B-03: Ravenhithe's stall buys haddock, saithe, pollack, wolffish, lumpfish, Arctic char, Greenland halibut and king crab at the home price.
- B-04: Clark's anemonefish, the pennant bannerfish and the sea goldie are aquarium fish. The peacock hind already had a keeper row (a food fish).
- C-03: both regional stalls sell tackle (trade-ui.js, kind 'tackle': into the tackle box through fishing.js tackle.add, lures held to three).
  Ravenhithe: sand eel, cut bait strips, fish head, spoon. Brightwater: live shrimp, live crab, live sardine, popper. Home prices and packs.
- D-02: the carbide head lamp costs 360 (was 960). It lights 8.5 m, above water at night only; the 250-coin dive light reaches 24 m under water,
  so the head lamp's worth is being hands-free on deck and ashore, priced near the dive light. Reach left alone (tests/craft/browser.mjs pins 8.5).
- E-02: Release always asks first now (Release it / Keep). A Pantry tab in the bag lists dishes, pantry ingredients, goods and crafting supplies, read-only
  (`pantryRows` in inventory-ui.js).
- F-01: a regional stall's panel closes when you walk more than 14 m from it, on foot or swimming (trade-ui.js stallWalkAway, called from regionTick: the
  trade UI's own update is home-bound and does not run in a region). The game is paused while a panel is open, so this fires only where the loop keeps running
  (co-op, a teleport), exactly as the outposts' walk-away does; tests/trade/p14-trade2-browser.mjs calls regionTick by hand.
- A-10: Maud's tin bread is a story reward only (`story: true`): it is no longer in the Gullhaven recipe shop.
- Owed on Colin's PC: the Pantry tab and the stall's tackle lines in the page, the stall walk-away feel (14 m).

## Phase 14: achievements 51 to 61 (wip/p14-achieve)

Eleven achievements for the far regions, voyages and big boats (B16): A far shore, The cold coast, A day by the vane, Stores to spare, Every sea charted,
The long paddle, Oars in the fjord, Warm again (hidden), Dry for a morning, A ship of four masts (hidden), Down from the davits. Names and text approved by Colin.
Detection: voyage.js `landfall()` now emits `landfall { from, to, tier, stores, km }` (51 to 54, 60); the others are samples over `__tw.regionLoader`, `yard`, `cold`
and `rowing`, or the existing `shipsboat` event (61). `__tw.tierId(record)` was added (index.html) so the rules can name a boat. No `region` event was needed.
- A watch is always steered by the vane or the course keeper, and `legKm` counts only watches, so 53 is "100 km of watch in one voyage". The leg is the whole voyage's, not one watch.
- 54: `stores` is the stores level (0 not low, 1 low, 2 out), not the word the draft guessed. A long leg that ends with the stores not low also earns 53.
- 51 also requires the voyage began in the home sea (the text says "from the home sea"); a north to coral voyage does not count.
- 56, 57 and 59 keep their distance and minutes in `achProg` (`outriggerM`, `fjordRowM`, `suitS`), so they survive a save. 58 and 61 keep their half in the session only.
- 58 counts any fall of the cold meter to 5 percent after 85 percent, including a hot drink; it cannot tell "without going under" (the meter never ends the game).
- Still owed: the eleven Steamworks entries (docs/STEAM-ACHIEVEMENTS.md rows 51 to 61) before a Steam build; icons; docs/STEAM-PAGE.md still says "50 achievements".
  tests/achievements/hooks.mjs (browser) was extended and needs a run on Colin's PC. Tests: tests/achievements/far-regions.mjs, unlocks.mjs, tests/voyage/landfall.mjs.

## Phase 14: the spear and red snapper (wip/p14-snapper)

The player could not aim at red snapper. Cause: the snapper queueing at a cleaner station (critters.js createCleaners, its
`clients` body) were drawn but were in neither `critters.spearNear` nor `sealife.fishNear`, so the aim never locked on them and a
throw passed through. Now every client fish that is out is a spear target, taken like a school snapper: logged as a spear catch,
it leaves the station, the rest of the line swims off, and new customers come from the blue minutes later. The real length is
the drawn fish's (like sealife's `show`), capped at the species' largest. The clients are a snapper the region lists: red
snapper at home, bluestripe snapper in the far coral chain (it was a home red snapper there, a Phase 13 style leak), none in the
north. The school snapper (sealife.js) already locked; player.js solveAim now also keeps the lock ring and the lead on the fish
where it is drawn (avoid.js offset), not on its script's pose. Tests: tests/spear/station-node.mjs (node), tests/spear/snapper.mjs
(browser: a station snapper and a school snapper lock and are caught).
tests/spear/critter.mjs now skips the station snapper when it picks its bottom animal, so it tests what it tested before.
Open (seen, not changed): (1) every snapper throw from the side or a rear quarter in tests/spear/snapper.mjs's first runs went in
at the tail and tore free (9 of 9, station and school, with and without this change): spear.js `placement` reads where the
padded tip is when it first touches (pad 0.3 m locked, plus the aim assist's 0.15), so a tip still short of the fish counts as
aft; and some gill and tail shots did not hold although the test fixes `spearKit.rng` at 0.3, which by rollShot's numbers
should hold them (not traced). The test shoots nearly head on and allows three throws. Worth a look with the spear's feel. (2) The curious grouper and batfish (critters.js
followers) are drawn fish that are not spear targets either; by design or not is Colin's call. Owed on Colin's PC: the feel of a
station snapper's lock and the line scattering after the throw.

## Phase 14: movement between land and water (move)

Measured every frame in node (tests/move/probe.mjs) before changing anything. Done: the camera eases through wading in and out, climbing out and
jumping in (camera.js: the look height follows the wading depth, and the boom, look height and pivot carry their old value over 0.6-0.9 s on a mode
change), jerk 0.05-0.15 down to about 0.005; standing up under a low dock or deck no longer lifts you onto it (player.js canStep, a low-overhead
check); E climbs out onto any island pier, jetty or quay from the water (findWalkEdge; was the Key's dock only); prop circles let you slide along
them; a jump or fall into the water carries its speed under and slows over 0.15 s; on a boarding ladder each hand is on its own hold
(character.js). Tests: tests/move/transitions-node.mjs. Ladder shots before and after: tests/boats/ladders-shots.mjs.
Open: the pelvis still dips 9 cm in one frame at the wade-to-swim switch; going over the rail from the deck (Space) jerks the body;
standing up from the helm swings the camera fast; a friend's copy climbs a ladder in three steps whatever its length (remote-players.js sends only u);
a few rock pockets on the Key's shore (two rocks close together) still stop a swimmer coming ashore. Owed on Colin's PC: the feel of all of it.

## Phase 14: feel (wip/p14-feel)

Measured in the game (tests/feel/feel.mjs, one page, real frames where the HUD is concerned; tests/feel/feel-node.mjs for feel.js's rules):
- The key strip and its E prompt are rebuilt every frame (were 5 times a second): reach to strip mean 206 ms, max 328 ms before, 91 ms after
  (the rest is player.js's 0.15 s prompt refresh). The cast-off fill grows in 10 steps, not 3 or 4.
- Swimming, the strip names the E prompt (board the boat, climb onto the dock): it named none before.
- The helm view trails a hard turn by 12 degrees (22 before); a tap of the helm (3.7) and the swing after sitting down are unchanged.
- feel.js (new): a jolt of the view when the hull strikes (camera.nudge, off with prefers-reduced-motion), coin clinks for money
  in and out, a soft chime for a journal toast, an achievement and a skill's new title, and (last commit, its text awaits approval)
  "The anchor is holding." as the anchor bites.
  sfx.coins and sfx.chime peak at -25 and -23 dBFS (tests/audio/render.mjs --part=sfx).
- Walking needed nothing: a step moves on the first or second frame, full speed in 3 frames, a stop in 3.
- Left for others (seen, not changed): in Gullhaven the prompt can swap "E go into the Gull and Anchor" and "E talk to Treve" as
  Treve walks by the door (one prompt priority, player.js); player.js refreshes the prompt every 0.15 s; no feedback when a reef is
  tied in beyond the line on screen.
- Owed on Colin's PC: listen to the coins and the chime at a normal volume, and the jolt and the helm view on a real screen.

## Phase 14 wave 2: co-op (wip/p14-coop2)

Each was first seen failing in a two-page run on the local transport (scratchpad probes `coop2-c11.mjs`, `coop2-c13.mjs`,
`coop2-c1920.mjs`, `coop2-guestcont.mjs`), then fixed. Tests: tests/coop/coop2-node.mjs (node) and tests/coop/coop2-browser.mjs (two pages).
- C11, the host on a watch opens a panel or the menu: she sailed on at watch speed (1.3 km in 10 s) with the clock, checks, region
  loader and origin shift all stopped. Now the watch waits while the host's game is paused (voyage.js passage step), and sails on
  when the panel closes. Not on a watch the shared boat still sails at her own speed behind a host's menu, as before.
- C13, a guest's requests: 8 unacked requests dropped the oldest silently (10 Key fund gifts of 100 while the host's page was busy
  for 3 s: 1000 left the guest, 800 arrived). Now 16 wait (about the 5 s before a silent host counts as lost), and past that a new
  one is refused with a line and nothing is dropped; coophome.js gives a refused gift back at once, damage.js keeps the kit,
  cooptrade.js puts the lot back, home.js says the coins did not go. Not changed: lighthouse.js marks a part or the oil as the
  guest's own even when the request is refused.
- C19, the guest's voyage: the host publishes its voyage's stores (w.vy); a guest on the open sea or aboard the host's boat sees
  them in the HUD line and the planner ("Stores aboard"), read only. A guest still has no voyage and eats nothing from them.
- C20, the world chart: "You" and the planner start where the player is ashore or in the water, the boat when aboard; the route
  log stays the boat's track. A guest ashore was marked at the host's boat.
- New from the sweep: a guest who did Quit to title and Continue was put at the host's helm wherever the host's boat was (3.4 km
  from where it stood ashore, with no seat from the host). A guest's Continue now keeps its place in the host's game (index.html).
- Sweep (scratchpad `coop2-sweep.mjs`): host and guest each board and leave, cook at the fire, trade, sleep (with Esc on the
  morning card) and save and continue without pausing or moving the other.
- Seen, not changed: a climb aboard from 3 m off her side is a 16 s scripted swim round to her ladder (player.js boardPath), with
  no prompt; a setMode in the middle of a climb does not end it, so it finishes later from wherever the player is (audit C7); the
  guest's planner forecast differed from the host's at the same place; a guest aboard does not count as crew for the stores.

## Phase 14: the full run, one save through every system (wip/p14-fullrun)

`tests/p14/fullrun.mjs` plays one seeded save through 16 steps with real keys and clicks: new game, the first hour, the Key (rod, net, pot), the home
(sell, cook, smoke, dry, craft), the shipyard, a hand and the cat, the home wreck, save and Continue, Gullhaven's trade and orders, the world chart and a
watch north, Ravenhithe (drysuit, cold dive, hearth, racks), the fjord boat in the pack ice, save and Continue in the north, home again, a friend joining,
sleep, quit to title and Continue. About 320 checks in about 10 minutes; `--from`, `--to`, `--only` run it in steps. It is in demo-check (full mode) and
docs/TESTING.md has its section.
Fixed on the way (their own commit): the Pantry tab's Buy did nothing and threw (market.js); E beside the home wreck salvaged while the prompt offered
something else (home.js); typing a pet's name opened the bag (inventory-ui.js).
Open: moored at Gullhaven's or Ravenhithe's quay the game never offers "E step ashore" (`player.js findLanding` knows only the Key's dock and terrain); the
full run fails 2 checks until it does. A boat moored at Gullhaven is not moored for a few seconds after Continue, until the town is built. The run draws
nothing, so frame times need Colin's PC.

## Phase 14: boat parts placed and sized (wip/p14-boatsA, group A of the boats review)
Done in parts2.js, pinned by `tests/boats/parts2-node.mjs` (shared geometry reader `tests/boats/partgeo.mjs`):
- B2-01 the fighting chair stands on the cockpit sole on every boat (was buried on the brig and barque, 6 cm high on the catamaran).
- B2-04 the smack's storm locker moved to her starboard bow (it went 0.3-0.4 m through the port bulwark); no deck part reaches past the deck edge.
- B2-05 the sloop's log line (clamped on her starboard quarter stanchion) and the yacht's chronometer (on the doghouse's fore face) now draw.
- B2-06 accessories scale with the ship (`PART_SIZE`: brig 1.4, barque 1.8; the barque carries two cask racks); hand-sized items (chair, glass, chronometer, chart board) keep their size.
- B2-10 cutter, smack and lugger: every part fitted at once leaves a side deck from the cockpit to the foremast as wide as the bare boat's (cutter 0.52 m, smack 0.68 m, lugger 0.55 m; were 0, 0.24, 0). Rule: gear goes to starboard or on a house/hatch, the port side deck stays clear.
- B2-11 the sloop's hold casks stand on end on her coachroof.
Left: the sloop has no side-deck walkway even bare (0.25 m); on the yacht the ship.js winch and parts2 gear narrow her deck to 0.36 m (not in this brief). Pre-existing on main, not touched: tier 12 bulwark x icebox/livewell (lv1/2) and tier 5 captain x bucket in tests/ship/clip-node.mjs; tests/parts2/rules.mjs "bait/casks: only boats the game has" (2 failures).

## Phase 14: walking round deck parts, the catamaran's hull decks (wip/p14-boatsB)
- B2-02: the parts on deck have walk boxes (partboxes.js, from the built model's tagged geometry), handed to crew.js and the
  on-deck camera by shipyard.js on every fit-out. The way aft and forward is never closed: a box that would close it is left
  out. On main that happens in 2,453 of 7,975 legal fit-outs, all on the sloop, cutter, schooner, three-master, skiff, smack,
  lugger, ketch and brigantine, where parts2.js puts parts on both side decks at one place (B2-10, group A); after A's moves
  `tests/deck/partboxes-node.mjs --strict` should pass, and its WAIT list should be emptied. The brigantine's sea anchor
  (levels 1 and 3) lies across her narrow bow at z 18.3 and is left out even alone.
- B2-14: the ketch's water casks are boxed; they now stand against the deckhouse (x 1.17, was 1.25) so her side decks stay
  open past them.
- B2-03: the catamaran's walked height is her hull deck on each hull (crew.js `deckY(z, x)`, ship.js `catDeck`), her hull
  trunks, crossbeam and chocks are boxes. pet.js still asks `deckY(z)` and walks the bridge deck's height on the hulls.
- Not done: ladders.js reads only the centred boxes, so a ladder head can still be planned beside a fitted part (the move
  agent's file); B2-08 and B2-12 are design notes for the lead (fewer slots shown, or ship parts to fill them).
- Owed on Colin's PC: walking a fitted cutter and the catamaran's hulls, and the camera beside a part.

## Phase 14: boats review 2, group C (wip/p14-boatsC)
- B2-09: the catamaran's rudders now differ at every level (fleet.js `buildCatRudders`): 1 a broader blade with an iron end
  plate; 2 adds bronze straps across the blade and a brass cap on each stock; 3 a broader blade again with a balance ahead of
  the stock and a wide bronze end plate. `levels.mjs 8` reports every part and level changing the model.
- B2-06 (ship.js half): a ship's deck gear is cut to her: `partK` on the brigantine (1.4) and the barque (1.8) scales the
  livewell, the ice chest, the crane and the signal gun at every level in `buildUpgradeParts` and `buildPartTiers`. The tanks
  keep their aft end at z -2.03 and stop 4 cm short of the smoker (`shipTankFore`); the crane's post still stops under the
  booms, so only its jib, drum and hook grow. Every other boat draws exactly as before (bounds identical). parts2.js (group A)
  can read the same `G.partK`.
- B2-07: the brigantine and the barque are steered standing at a wheel (`rig.wheel`, helmseats.js `WHEEL`). The captain group
  stays at z -2.15 (player.js finds it there); on a ship the helmsman stands in it on a grating, the wheel 0.4 m ahead of him on
  a standard with the barrel of the wheel ropes at its foot, both hands on its rim (character.js mode `'wheel'`, crew-stations.js
  kind `'wheel'` for a friend at the helm). The wheel turns three times the rudder's angle on a bone of the rudder's own skinned
  mesh (no extra draw call: the barque is still held to 30 meshes); the hands go round with it 0.4 rad and then slip along the
  rim. The rudder head carries a quadrant instead of a tiller. He does not slide to windward or duck. The barque's old wheel prop
  aft of the helm is gone; her binnacle stays. Physics untouched (trace IDENTICAL); the helm camera and hold-E-to-leave are
  unchanged code. Tests: tests/helmseat/helmseat-node.mjs measures both standing helmsmen (feet, both hands, the wheel's turn),
  tests/crew/pose-node.mjs the wheel clip, tests/ship/clip.mjs mounts the wheel on the cockpit, the grating, the rudder and his hands.
- Owed on Colin's PC: the look at the wheel in the game's light, from the helm camera and the barque's quarterdeck view (her
  quarterdeck eye at z -1.0 is just ahead of the wheel's rim at -1.75); a co-op guest at a ship's helm (crew.js path, node-tested only).
- Not done: walk boxes for the wheel and its standard (group B's partboxes.js can box them: x 0.8, z -1.8 to -1.4); the rescued
  crew's helm station (villagers.js `helmstand`) still stands at a tiller point on any boat.

## Later wave: ship-only parts (B2-08, approved 19 December)
The brigantine and the barque have more slots than parts. Phase 14 shows only the usable slots; a later wave adds ship-sized parts to fill them: a galley range, a second chart room, studding sails, a donkey winch and a cargo derrick, each with a model and walk boxes. The outrigger and fjord boat get parts in their own style (B2-12: a sail-cloth level, a woven deck mat or a fish weir).

## Phase 14: spear feel (wip/p14-spearfeel)
- Hold rolls: inside createSpearKit the coral-hiding constants (`HIDE_W ... HOLD = 2.8`) declared a second `HOLD`, which hid
  the module's table of hold chances from rollShot. `HOLD[place]` was undefined, so on any fish of 1.5 kg or more that was
  not stoned the hold chance was NaN: every gill, body and tail shot tore free whatever the dice (small fish set their own
  chance and were fine), and a big fish never tore in a fight (its tear chance was NaN too). Renamed `HIDE_HOLD`. This is on
  main as well (since 7dd5080, the coral hiding).
- Tail shots: placement read the place from where the tip was when the fish first came within its radius plus pad(), which
  is up to about 0.7 m short of a snapper's body, so rear quarter shots scored as tail shots. It now scores where the shaft is
  drawn going in: the axis point nearest the shaft's line, moved back along the body by the shaft's run from the near flank
  (or the back) to the axis, with the species' body width and depth. Straight behind is still a tail shot, straight ahead a
  head shot, steeply from above a spine shot (or a tail shot when it crosses the tail). The aim ring (kit.preview) uses the
  same code with the line through the fish's centre. Measured in node over 1158 throws (tests/spear/feel-node.mjs): no
  mismatch with the drawn entry point but three right on a boundary.
- Station snapper: a cleaner station's client fish had a spear radius of 0.3 times its real length, about half its drawn body
  (it is drawn 3.2 times its real size, like a school snapper); it is now sealife's drawn radius (critters.js clientR).
- tests/spear/snapper.mjs throws side on, then from the quarters (90, 120, 60 degrees), and checks that every hit outside the
  tail is landed. Not run here (no browser in the cloud task): owed on a PC.
- Curious grouper and batfish that follow the diver (critters.js createFollowers): left as they are, not spear targets, on
  purpose. The grouper is a Nassau grouper, endangered and release-only in fight.js (ENDANGERED), and a follower can be a named
  friend the diver builds trust with (createFollowers memory.trust); the batfish is an aquarium fish that only the hand net takes (fight.js `batfish` 'aquarium',
  'h'), and player.js already keeps hand-net-only fish out of the spear's targets. The shaft passes through them unhit.
- Not verified: the feel in the game (browser), and how far the real aim's lead (player.js solveAim) puts the shaft on a
  swimming fish. The hit test is still a sphere round the fish's centre (player.js segDist with h.radius + pad), so a shot at
  the drawn tip of a long fish's tail can pass by unhit; changing that is player.js's.

## Island shapes (wip/p14-islandsC, 19 December 2026)
- Walking (I-05): natural ground steeper than 1.1 (48 degrees, was 2.0, 63 degrees) cannot be climbed, and past 1.25 the walker
  slides back down the fall line. Marked trails, footpaths, decks and built stairs keep the old 2.0 (trails.js `onMarkedWay`).
  The Longfjord walls can no longer be walked up; every trail, route and summit that was reachable still is (walk-slope-node).
- Shapes: the Skerries in clusters with awash reefs and a tilted, cleft Puffin Stack with a needle and a sheer foot (I-09, I-12);
  Shearwater's summit off-centre at the layout's 130 m with five uneven valleys and a hanging valley (I-10); Ringwater uneven, the
  Gate flared and marked by a palm islet and a reef spur, three motu that differ (I-08); Gullhaven's coves, headlands, higher
  windward cliffs, wave-cut platform, fallen chalk and varied stacks (I-15); Stillwater Rock's zawn with a spouting blowhole,
  joints, rain pools and slabs (I-16); the cays as a long spit, a palm-grove cay, a bird rock and a low-water bar (I-18).
- Far versions (I-11): Gullhaven and Whalebone grow as many far trees as near ones (were 716 and 571, now about 100 and 115);
  the cays' far palms stand on their own cays at near height; none on Stillwater Rock.
- Not done: I-13 (Longfjord's outer coast, mouth headlands and side arms: size L, it moves fjordPlan, which Ravenhithe, the story
  and the saves read); I-06 (low islands from 2.5 km: needs browser iteration on the haze, only the cays' taller far palms help);
  I-11's cross-fade between far and near (world.js) and Driftwood Key's far palms.
- To check on the player's PC: the 48 degree limit and the slide feel right on foot (Emberpeak, Gullhaven combe, the Skerries);
  the blowhole spout's look and timing; Ringwater's Gate pilotage text still matches the new islet.

## Phase 14: co-op follow-ups from the two-page run (wip/p14-coopfollow)
Pinned by `tests/coop/coopfollow-node.mjs` (node, real player.js through tests/move/node-rig.mjs; about a minute).
- Climbing aboard from the water: the swim along her side to her ladder goes hand over hand at 3 m/s (player.js `ALONG`, was
  1.5 m/s). From 3 m off her side the whole climb to the helm is now 7.9 s on the sloop and 8.6 s on the smack (was 10.2 and 10.6
  in the same node rig); the rest is the ladder, her rail and the walk to the helm, unchanged. A move key while still in the
  water on the way to her ladder lets go: the climb ends and you swim on (crew.js then gives a guest's place back, as for any
  swimmer). On her ladder or over her rail it does not.
- C7: a mode set from outside (player.setMode without keepMove) in the middle of a climb ends it, and so does the body being moved
  more than 3 m between two frames of it (a teleport; the moving origin is allowed for). A guest put on the dock is no longer
  put aboard later.
- The planner's forecast: a new voyage's seed is the day and the 10-minute slot of its clock (worldchart-rules.js `voyageSeed`,
  used by voyage.js for watches and for the open sea), and the planner forecasts with the same, so a guest a few seconds off
  the host's clock gets the host's sentence, and the forecast is the weather a watch begun in the same ten minutes gets (it
  used the clock's second, so it almost never was). With a voyage under way the host publishes its seed (w.vs) and a guest's
  planner uses it (index.html `hostSeed`). Saved voyages keep their seeds.
- The lighthouse: a guest's part, try-pot oil or bought oil is kept only when the request to the host goes (net.request gives
  an id); otherwise the part stays where it lies, the fish stay in the bag and the coins are not taken (the market says REQ_FULL).
- The stores: on the host, friends with a place aboard (crew.js presence `cr.s`, not away) count as crew (stores-rules.js
  `guestsAboard`), so the HUD says "for 2 aboard" and they eat; a guest reads the host's count from w.vy.n.
- Not verified here (no browser in this task): the two-page run itself (tests/coop/coop2-browser.mjs, fleet-voyage.mjs). Left
  open: a guest given the helm of the barque by crew.js still walks her whole deck from her ladder to the wheel (player.js boards
  at a far ladder's head only on the player's own E); the host/guest forecast can still differ for the few seconds either side of
  a 10-minute mark.

## Phase 14 follow-ups: the wheel, a held mooring, the E prompt, movement (wip/p14-deckfollow)
Measured first in node (tests/move/probe.mjs, tests/move/node-rig.mjs), then fixed one at a time:
- The ships' standing wheel, its standard and barrel box are a walk box (partboxes.js tag `helmwheel`): brig x 0.76, barque
  x 0.88, z -1.9 to -1.22. The helm and the spot beside it stay clear; both sides stay open (tests/deck/partboxes-node.mjs).
- A boat saved moored reads moored from the first frame after Continue: the pending mooring lays out what stands where she lies
  once (world.ensureWalkAt: an island's jetty, Gullhaven's quay layout); until her berth exists she is held, reads Moored
  (docking.held, info phase 'held'), cannot anchor and is not offered the lines. Before, she could drop anchor in those seconds.
  tests/dock/held-node.mjs (node); tests/dock/saveload.mjs (browser) now waits for her lines; not run here (no browser).
- The E prompt holds its pick (state.js nearestInteractable, NEAR): another thing must be 0.6 m nearer to take it, or the
  shown one goes out of reach; a jump of over 1.5 m asks afresh. The Gull and Anchor and Treve no longer swap as he walks by
  (tests/p14/near-node.mjs: 0 changes, 4 with the plain rule).
- Wading out of your depth: the 9 cm pelvis step at the switch is gone (player.js WADE_CARRY eases the seabed lift and the
  feet's drop out over 0.16 s); beachIn pelvis jerk 0.082 to 0.022. Jumps and falls in are unchanged.
- Standing up from the helm: camera.js STAND_UP (footMix rate 1.2, a smootherstep); jerk 0.214 to 0.076, top speed 150 to
  80 m/s, settled in 1.9 s (1.5 before). Sitting down unchanged. Being put on deck from the helm (crew.standAt: a load, the
  cabin, mooring, tests) keeps the plain blend (wip/p14-gatefix: player.placed), so tests/cam/freelook.mjs's deck views match
  camera.js at d029604 bit for bit again (they were 0.193 and 0.049 off, and the ashore views after them 8.8e-7 and 2.6e-13
  from the deck views' leftover look height easing out).
- Over the rail with Space: the hips no longer drop as the crouch's blend ends (character.js BLEND_RAMP; smack 0.092 to 0.013);
  off the sloop's rail the fall speed is carried into the water (0.195 to 0.144).
- A friend's copy climbs a ladder rung by rung: the presence carries the rung phase (remote-players.js `a.rp`); old clients
  ignore it (tests/coop/ladder-steps-node.mjs, barque 13 steps and 12 on the copy, 3 before).
- Not fixed, Driftwood Key's shore: of the 6 "not out" spots in shoreHome, 3 are long flats where the swimmer walks out at about
  15 s (the probe waits 14); (40.6, -41.6) is a crease between two rock circles (38.2, -41.3 r 2.1 and 40.6, -40.0 r 1.2) where
  the slide along circles stalls; (0, -32) is between the dock's piles; (6, -44) runs under the dock. A fix belongs in player.js's
  circle push (two circles at once), which other agents are changing now.
- Owed on Colin's PC: the feel of the new stand-up camera (slower by 0.4 s), the wade switch and the rail; a two-PC ladder climb.

## Phase 14: Esc keeps full screen (wip/p14-escfullscreen)
- Colin kept hitting Esc by accident and dropping out of full screen. Desktop app: full screen (Settings, F9) is now the
  window's own (`desktop:fullscreen` in desktop/ipc.js, `win.setFullScreen` in main.js), not the page's Fullscreen API, so Esc
  never leaves it; only F9 or the Settings button do. Browser: after `requestFullscreen` the game asks the Keyboard Lock API for
  Esc (`navigator.keyboard.lock(['Escape'])`), so Chrome and Edge leave full screen only on a held Esc and a short press reaches
  the game. Firefox and Safari have no keyboard lock, so there Esc still leaves full screen. No key bindings changed.
- Tests: tests/desktop/check.mjs (the channel, the game-window check, settings.js using it, the Esc lock); tests/ui/fullscreen.mjs
  now also checks that F9 locks Esc (needs a browser, not run in the cloud).
- Owed on Colin's PC (nothing here could run a browser or the desktop app): in the desktop app, F9 then several quick Esc
  presses stay full screen and Esc still opens what it opens in the game; F9 and the Settings button leave, and the button's
  label follows; Alt+Tab out and back. In Chrome or Edge on the web link, F9 then a quick Esc stays full screen and holding
  Esc leaves; whether a quick Esc while the camera holds the mouse (pointer lock) still frees the mouse first.
  Run tests/ui/fullscreen.mjs and tests/ui/keybinds-play.mjs.

## Phase 14: structures review, group D (wip/p14-structuresD)
- S-06: the six outposts are built as small places now (outposts.js `buildOutpostGeometry`): a stilted hut with a porch, board
  walls, a door and windows, a thatched gable roof and log steps; a stall with an awning; a tarred store; a smokehouse with a
  stone chimney; a beacon cairn. Pieces are placed level with the hut (`placeRest`, within about 1.6 m of its floor) and off
  the path from the jetty to the door. `outpostColliders` gives the hut, stall, store and smokehouse walk boxes and the piles,
  barrels and rack posts obstacles, chained into `world.boxesNear` / `obstaclesNear`. The E points stand at the foot of the hut
  steps (`s.door`). About 7 to 9.6 thousand triangles a fully built site, one mesh.
- S-08: outpost jetties grow (`lengthen`, up to 34 m) until each side gives 10 m of berth in deep water; Root Landing stays 8.5 m
  (a narrow channel). docking.js: shore docks whose walkway is wider than the boat also berth along the walkway
  (`shoreWalkSpec`, Palm Ring 11.6 / 13.1 m, also Brightwater and Ravenhithe shore docks), the home jetty's right side berths
  along its walkway (`homeWalkSpec`, 16.4 m); a `wall` berth never lets a hull run past the end of its face; `candidate()` picks
  the berth with the smallest gap.
- N3: player.js `findLanding` offers "step ashore" onto any walked quay or jetty top beside the boat (`landWalkTop`).
- S-10: HOME_CLEAR keeps plants off the built plots plus 2.5 m (veg-kit.js, islands/home.js), the market stall stays 7 m from the
  house door (market.js) and the notice board moved off the path (settlers.js, 7.4 m from the door).
- S-12: the reef marker stones are a footing of coral blocks, a leaning slab with horns, a carved glyph and lichen on each face,
  shells and a conch (984 triangles for the six).
- Test: `tests/p14/structures-d-node.mjs` (colliders walked with the real player, berths fitted with the longest shipyard hull,
  the quay landing, the Key's plots, the stones' budget).
- Not done: one bush (world.js palms) still stands 7.1 m from the workshop; no trodden paths from the Key's jetty to its
  buildings; no LOD for a built outpost; the outpost trade counter point (shopsB) is not checked against the new pieces.
- Owed on Colin's PC: stepping ashore at Gullhaven's and Ravenhithe's quays, and mooring alongside a lengthened outpost jetty.

## Phase 14: Brightwater structures (wip/p14-structuresB, group B of the structures review)
- S-04: the five shore houses are raised island houses in three looks (`HOUSE_LOOK` woven hip, plank gable, tall hip with eave
  posts): piles, a veranda deck with rails and a bench, a real doorway with jambs, lintel, a door leaf swung in and a curtain,
  a window with a propped shutter, a stair of treads (risers at most 0.3 m) from a foot stone, thick thatch with a ridge cap, and a
  yard picked by seed (jar, woodpile, fish trap, washing line, mat, herbs). The stilt houses gain a step, a door, a window, rails,
  a ladder and a lantern. Walk: the veranda and stair are 0.3 m walk cells (`cellsOf`) so a rotated house is walked as drawn;
  veranda posts are obstacles. The meeting house gains benches, a slit drum, coral steps, woven panels and lanterns. Trodden
  sand paths are painted into the atoll's ground colour (`villageGround`, ringatoll.js `color`, no extra triangles).
- S-07: the coral stall is a market stall: posts, lean-to thatch, striped awning, a counter of fish, coconuts and taro, and
  tackle (lines, floats, lures, rods, baskets, a trap). Its counter and posts are colliders; the keeper is within reach over it.
  Trade lines are untouched (shops group).
- S-11: the causeway has three coral treads a side from the green and the shallows (steps under 0.45 m on the beach, 0.7 m wading).
- S-08: the jetty head is 16 m (was 3.4 m), so each side berths 16 m; the dock point stays at the head's end. Deck 1.16 m.
- S-02: regions/coral/village-lights.js: lanterns on the jetty (4 posts), the meeting house, the stall and every house, lit
  door and window panes, a fire on the green with embers (17:36 to 23:24), surface-following light pools, and far points that
  keep the village visible from 900 m and beyond. Two of the shared lamp slots (1 and 2) are held while near at night. One
  draw call each for glow, fire, embers and far points.
- Tests: tests/region/coral-village-p14-node.mjs pins each finding. The Ringwater near group is 242k of the 250k triangle budget.
- Owed on Colin's PC: the night look on a real GPU (halo and pane strength, far points against the bloom), walking the stairs
  and verandas, a big boat docked along the 16 m head.


## Phase 14: performance review 2, package B (wip/p14-perfB)
Sea and animals, with the picture unchanged (each proved bit for bit in node):
- P2-02: ocean.js's depth maps copy the cells a new map shares with the published one (both sit on the world lattice) instead
  of calling groundAt again; a ground-mod box (terrain.js groundDirtySince), a new world, an origin shift or a region change
  clears the cells it touches. Same rows a frame and the same publish frame as before. tests/water/depthmap-reuse-node.mjs.
- P2-05: instup.js. birds.js and landlife.js send an instance attribute only when its drawn items changed (upChanged: a copy of
  what was sent, re-sent while a range is still waiting or after another writer flagged it); wrecks.js sends only the drawn
  sweepers' and groupers' matrices. pelagic.js and zones.js already sent only the drawn range (review 2 counted whole arrays
  because its probe read the ranges after three had cleared them); avoid.js rewrites pelagic matrices after their writer, so
  they keep upTo. tests/perf/instup-node.mjs.
- P2-06: avoid.js keeps steering's floor cells across frames (floorMemo), cleared on a ground mod, a region change, a swapped
  groundAt, an origin shift and above 60,000 cells. tests/avoid/floor-memo-node.mjs.
- P2-11: ownership.js counts the journal's paid sets when the paid list changes (30 s otherwise; 2 s while a paid id has no set
  yet). tests/own/own-paid-node.mjs.
- Counted in the page (480 x 270, the same course before and after): home helm, still: groundAt 2318 -> 2049 a step (avoid's
  memo answers 481 of 528 cell lookups); package meshes' uploads 30.8 KB / 47.7 calls -> 18.7 KB / 31.7 calls a frame (all
  uploads 454 -> 442 KB, 272 -> 257 calls); sailing out of the harbour at 5 m/s for 60 s: groundAt 1743 -> 1562 a step, the
  depth maps' share 82 -> 14 a step; the journal's sets counted 79 -> 40 times a wall minute (the rest is burgees(), a 1 s
  memo read by rareparts.js). Heap allocated a step and a draw unchanged within noise (4.4 / 4.2 MB a step under the sampler).
- Owed on Colin's PC: nothing to look at (no pixel can change); frame time at the home helm and sailing out of the harbour if
  wanted.

## Phase 14: lights from afar, Gullhaven, the Cays lighthouse, the Key's windows (wip/p14-structuresA, structures review group A)
- S-01 (the player's report: town lights from a distance had a square grid halo and hung over a black horizon). post.js: the
  bloom blur steps one texel at a time (it stepped 1.6 texels, which split one tiny bright source into a 5 x 5 lattice of dots);
  the width now comes from a chain of smaller levels (quarter, eighth, sixteenth; `BLOOM.w` mixes them, summing to 1) and the
  bright pass is capped at 10 (`BLOOM.cap`), so one hot pixel cannot outshine its neighbours. This touches every light in the
  game (sun, lanterns, boat lights, the lighthouse, fires). Cost: 4 more full-screen passes on buffers of an eighth and a
  sixteenth of the screen (about a third of one quarter-size pass together) and two more texture reads in the grade.
- town-kit.js: lights as soft round points (`lightPoint`, `lightsLayer`, `lightsMaterial`, `LIGHTS`). Round, fading to nothing
  at the rim, additive, dimmed by the same haze as the land (`(1 - haze) ^ LIGHTS.air`), never smaller than `LIGHTS.minPx` on
  screen and dimmer as they shrink below it, so a far light is fainter than a near one. The far town draws its windows,
  doorways and lamps this way (they were 2.2 x 1.8 m hard quads and 5.5 m halo fans that ignored the fog), plus a very dim wide
  glow over each lit house (the lift that puts the lights on a town), plus dim streaks on the water under the low lights (a
  separate Points with its own material, moved 40 m toward the eye onto the water and depth tested).
- S-09: the near town's lanterns are the same soft point (the faceted crossed fans are gone); the far version's window points
  and water streaks come into the near town with distance (from 140 m and 210 m), so Gullhaven no longer goes darker as you
  come in and nothing jumps where the far version takes over at 750 m. Steep street legs are a regular flight of full-width
  granite steps (equal risers of at most 0.18 m) instead of setts laid flat cell by cell with loose risers on top; on gentler
  slopes the setts follow the ground. The square has a tree in a raised round bed, a grower's barrow under an awning and two
  tubs of flowers. The lookout's flag is a swallow-tailed blue and white flag at the masthead with its halyard.
- S-13 (lighthouse.js): the whole darker wall panels (they read as stickers) are a faint tone now; every stair window has a
  projecting sill and a lintel; once the light is relit the lamp is a light point that shows from any distance and the five
  stair windows glow warm (`lh-lights`). The ruin stays dark until it is relit.
- S-15 (home.js, a few lines): the lit windows of the Key's buildings get light points too (`Kit.glassLights` makes one per lit
  pane, a lantern's panes as one), coming in from about 40 m and shown over the far shells, so the Key reads as lived in from
  the air and the sea at night.
- Tests: tests/p14/lights-node.mjs (the blur as the shader samples it: one smooth hump, the old step's lattice reproduced; the far
  town's points and owners; the material; the flights of steps and the setts; glass to points; the lighthouse windows).
- Owed on Colin's PC: the look of every light by day, dusk and night on a real GPU (sun, lanterns, boat lights, the lighthouse,
  fires), the far town from 1 to 3 km at night, the water streaks while sailing in a swell, and the frame time of the bloom chain.
- Not done: the tallest plinths (cottages 10 and 11, about 1.5 m) are still banked by their retaining walls only.

## Phase 14: islands review group B, plants (wip/p14-islandsB)

Plant layers for the islands that had none and denser interiors where the review found them empty (flora.js, new flora-cold.js).
- I-02: Ringwater (seagrape, naupaka, morning glory, buttonwood and coconut sprouts under the palms, weighted per motu), Shearwater
  (tree ferns in the damp, heliconia in the openings, dry scrub to windward, a cloud-forest top), Longfjord (birch along the fjord's
  lower slopes and round Ravenhithe, heather and crowberry on the slopes, bog cotton on the wet flats, thrift on the shore, lichen and
  erratics on the rim), the Skerries (thrift, lichen, crowberry, heather), Gullhaven and Stillwater Rock (buttonwood, dry scrub,
  wind-bent trees, a pond and a tumbled field wall at Gullhaven; Turk's cap and sea purslane at Stillwater). New plants: buttonwood,
  Turk's cap, coconut sprout (flora.js); birch, heather, crowberry, thrift, bog cotton, lichen (flora-cold.js, a global module).
- I-03 / I-19: Whalebone gets dune grass inland, a pond and a few plants on its bare top; Emberpeak's rim fern and tussock.
- I-14: Longfjord's plateau: wind crust in drifts and, on about a tenth of the tops, scoured rock with lichen (fjordland.js painter,
  `scour`), with erratics, slabs and lichen on those crests.
- I-17: the Tangle Isles' ground under the mangroves is mud and olive, no longer lawn (mangrove.js painter; 78% lawn green before, 0 after).
- Every island keeps its built ground clear through a new `K.floraClear(x, z, r)` (cliffs.js town, meadow, headland, dock;
  volcano.js trail and lake; ringatoll.js village, story stones and the Gate's palm islet; fjordland.js Ravenhithe, the cairns,
  the story discs). The Lantern Cays' low-water bar stays bare.
- lod.js `lodSplit` takes `farD`: an instance past it is drawn by neither set. shore.js `addProp(..., farD)` passes it on. Small
  plants only (300 to 500 m; birch 900 m).
- Cost (tests/perf/views.mjs, before / after, headless): ravenhithe-noon-walk 0.99 M / 1.10 M triangles, 129 / 133 calls;
  fjordboat-helm-full 1.15 M / 1.25 M (north budget 1.3 M), 160 / 162 calls; brightwater-noon-walk 0.77 M / 0.88 M, 178 / 193
  calls (measured before Ringwater's layer was cut for the cap below, so lower now); cliffs-300m 0.88 M / 0.94 M; gullhaven-harbour
  1.28 M / 1.34 M, 267 / 270 calls. Every view within its budget.
- After islandsC's reshaping, Ringwater's and Shearwater's near groups, plants and all, draw about 243 k and 240 k triangles (cap
  250 k), so their layers are smaller than first built: Shearwater has no new canopy trees. Longfjord's group draws about 364 k
  with its plants; it is held by the north's view budget instead (fjordboat-helm-full is the tightest view, at 96% of it).
- Tests: tests/flora/regions-node.mjs (new); tests/flora/node.mjs checks a layer's band only for flora.js's own instances (past
  `K.floraFrom`), since the new layers add to keys an island also places itself (fern, tussock, dune grass, wind tree, limestone).
- Not done: Whalebone's bones on its summit and Emberpeak's fumaroles (props, not plants); decorative cairns on Longfjord (they
  would be mistaken for the story's cairns); a lichen crust sunk 12 to 17 cm on rough rim ground in under 1% of places.
- Owed on Colin's PC: the plants popping in or out at their farD from the boat; the plateau's scoured crests in the game's light;
  Ravenhithe's and Brightwater's frame time.

## Phase 14: shops group A, the fish market and the bag (wip/p14-shopsA)
- shop-ui.js (new, shared with groups B and C): `priceCell` and `buyButton` (a price you cannot pay is dim with "You need N
  more" and the button disabled), `createConfirm` (BIG_BUY = 500 coins: the first press turns the button into "Confirm: N
  coins"), `sellRow` and `leastFreshFirst`, `keepScroll`, `tabStep`/`stepId`/`walkButtons`/`focusFirst` (keys), and
  `decorateBuys` (the same Buy rule on a tab another module writes). Words in shop-text.js. tests/market/shop-ui-node.mjs.
- SH-03: the market's tabs sit in five groups (market-tabs-rules.js `GROUP_TABS`, `grouped`): Sell, Fishing, Diving, Boat,
  More, a row of groups over the group's own tabs (at most five). The old Upgrades tab is split: Rod and bag (Fishing) and
  Sails and hold (Boat, a new tab id `sailhold`, stage 1 or owned); the spear and the fins are sold only in Spear gear and
  Dive gear now. "Lamp oil" shows as "Lighthouse oil" (label override in shop-text.js; lighthouse.js untouched). 19 tabs.
- SH-05: "Sell all the fish" leaves finds and treasure (own rows under a heading) and fish a taken poster or a job is waiting
  for (`wantedFor` in market.js reads g.cook.orders.act and g.town.m.act; the row is tagged). The confirm says what it keeps.
  Undo for 10 s after a bulk sale puts back the catch, the coins, stats and the Key's supply and reputation (g.cook.mk/sold/rep
  .home); refused once the coins are spent; any other action ends it.
- SH-06, SH-04: the market's own rows use buyButton; other modules' tabs get `decorateBuys` after each draw.
- SH-08: the list keeps its scroll after a click (a new tab starts at the top). SH-12: [ and ] or Page Up/Down change tab,
  arrows walk the buttons, the current tab is focused on opening. SH-18: the Price list shows the fish you have caught (Show
  all), best paid first, today's change in words, the formula in the row's title. SH-24: "N% off, the market has plenty".
  SH-26: the title follows the group. SH-28: a bad note is red on every tab.
- SH-09 (inventory-ui.js): each row shows what the Key pays today (`__tw.market.price`, "–" when not bought); the summary
  says what the bag or hold is worth; sort by Caught, Value, Weight, Freshness or Kind (the hold opens by kind with a line per
  species); a find is "Throw away" and its worth is said before it goes.
- Tests: tests/market/shops-browser.mjs (browser), sell-rules-node.mjs, shop-ui-node.mjs, tabs-node.mjs (19 tabs, groups).
  Tests that click a market tab now click its group first; e-loop and world loop press sell-all by its action.
- Not done: SH-13 (should the Key market pause the clock like the other shops? the player's call); SH-10 (prices, the
  player's call); the bag's Pantry tab still lists counts only; the villagers' "have" requests are not tagged (they are beach
  finds in the pocket, not bag items); a livewell fish is not held back unless a job asks for its species.

## Phase 14: fish buyers, trade counters, stalls and traders (wip/p14-shopsB, group B of the shops review)
- SH-01: the five island trade counters (Palm Ring, Emberpeak, Tangle Isles, Lantern Cays, Whalebone) buy fish in a Fish section, at
  cooking.js `COOK.taste` rows (0.65 to 0.95 of the Key by food group), each with its own moving prices and reputation (`FISH_MARKETS`).
  The village stalls take food fish from other waters at 0.7 (`STALL_RULES.other`) and name the fish they will not take (SH-07).
  Trader ships buy fresh fish at sea (`COOK.atSea`: 0.75 of the Key, 70% fresh or better, 60 kg a ship a day). The wild islands
  (Stillwater Rock, the motus, Shearwater, the Skerries, Puffin Stack) keep no buyer.
- SH-02: one way to sell at every buyer (quay market, counters, stalls, outpost stall, trader ships): Sell one (the least fresh), Sell all of a
  kind with the real stepped total on the button, and Sell all the fish behind one confirm (cooking.js `fishQuote`, `sellFishAt`).
- SH-05 (outpost): the stall sells fish only (finds have their own rows), skips register-only fish and moves the Key's prices.
- SH-04 drysuit: two presses. SH-17/SH-20: the trader panel names goods as the counters do, in shop rows. SH-19: prices seen as a table.
- B2-08: the yard's slot meter shows only the slots parts can fill (shipyard.js `slotShown`).
- Left: SH-16 (a model at the island counters) — see the report.
## Phase 14: shops review, group C (wip/p14-shopsC): shipyard panel, chandlery, bench, tackle
- SH-04: a purchase of 500 coins or more at the shipyard asks twice (shop-ui.js `createConfirm`): boats (new and Piran's second-hand
  boats), boat parts and the sail and hold upgrades. The button turns into "Confirm: N coins", the note says what it costs, and
  changing tab, buying something else or closing disarms it. Paint is tried first: a colour you have not paid for is drawn on the
  boat (`lookPreview` in `update`, never sent to guests), with Buy and Put it back on the card; the second press pays. Owned
  colours still switch at once. Only the panel asks: `buyTier`, `buyUp` and the rest of the API are as they were.
- SH-06 and SH-11 in the shipyard: every card has the price column and a Buy button from shop-ui.js (`priceCell`, `buyButton`); a
  price you cannot pay is dim with "You need N more" and the button is off. A part with no free slot is off too. Repair reads
  "Repair for N", the kit "Buy a kit". `[` and `]` change tab as in the market.
- SH-15: Elowen's chandlery has tabs (Tackle, Boat, Building, Fly fishing, Birds, Lamps) and a Tackle tab with bait and the basic
  lures at the market's prices (tackle.js `sold` has `'gull'` on 16 lines; `tackle.buy(id, 'gull')`). The dearest lures stay at the
  Key. Every shelf (town.js, home.js, fly.js, birding.js, nightfish.js, damage.js) writes its rows with chandlery-ui.js `chandRow`,
  and the bench's Supplies tab too: name, "You have N", price (with what is missing) and Buy; the 650-coin scope and reflector lamp
  ask twice.
- SH-22: buying bait or a lure no longer puts it on the line (Use does that); a lure held three times shows "3 of 3" and Buy is off.
- SH-14: the two kinds of repair kit now say the other exists (shipyard card, market Kits tab, chandlery). Merging or renaming them
  is the player's call.
- Tests: `tests/shops/p14-shopsc-node.mjs`, `tests/shops/p14-shopsc-browser.mjs`. Three older browser tests follow the chandlery's tabs
  (`damage/shop.mjs`, `home/browser.mjs`, `p14/fullrun-steps.mjs` click the Boat or Building tab first; `ui/panels-fit.mjs` lists the tabs).
- Not done: SH-21 pictures (own task); SH-25 walk-away distances (market 5 m, shipyard 6 m); the chandlery does not list the bench's
  craft supplies (a different list: they stay on the bench's Supplies tab).

## Ringwater near budget (p14 ringbudget)
Ringwater's near group had grown to 250,850 triangles (cap 250,000) from the new ring, Brightwater and the plant layers together. Its surf ribbon (`S.swashMesh`) now steps 2.0 m along the shore instead of 1.6 m (`regions/coral/islands/ringatoll.js`): near group 243,976 triangles, 243,660 with the plants. Same-view screenshots (Brightwater, the Gate, a motu beach) show no change beyond foam-edge noise. Further headroom, if needed: the shared shell kit (24 triangles at 7 to 15 cm) and the seaweed kit.

## Phase 14: ground shading, wet sand and rock (wip/p14-islandsA, group A of the islands review)
- I-01: the wet sand no longer turns every bare surface dark and glossy after each high water. `wetAt` (tide-wet.js) and its
  shader twin `twWetAt` (terrain.js) used to clamp ground the tide never reaches to "covered at exactly high water", so a
  hillside at 500 m was just-uncovered at every high tide and dried over three hours. Ground above the wet line is now dry
  (only the groundwater damp right at the sea remains). Pinned in tests/shore/wet-sand.mjs (node) and a row in tests/shore/tide.mjs.
- I-07: the real wet band is narrower, lighter and warmer. The sea does not rise with the tide, so the wet line climbs only
  `WET_LOOK.reach` (0.6) of the amplitude (about 0.9 m at springs, 0.55 m at neaps) with a soft 25 cm top, dries in 1.6 h
  (was 3.6 h), the groundwater damp stops at about 0.3 m (was 0.9 m), and the damp factor is (0.7, 0.66, 0.6) on the sand's own
  hue (was a grey (0.40, 0.42, 0.46)). All numbers are one table, tide-wet.js `WET_LOOK`; the shader is built from it.
  tests/shore/tide.mjs: the "beach up to about 1 m is wet at high water" row now reads "up to about half a metre", with a new
  row that 0.9 m stays dry; that is the design change, not a weakened check.
- I-04: steep ground draws rock (terrain.js `ROCK_LOOK`, `ROCK_FRAG`): from a slope of about 0.8, full at 1.27, level beds 2.6 m
  deep with a dark line under each lip and a lit top, blocks and joints that step from bed to bed, thick bands and dark streaks
  down the fall line that hold from afar, all on the ground's own colour; very steep turf gives way to dark bare rock (up to 60%).
  Marks run along x or z by which way the face looks (a face-aligned coordinate from the normal times world x z was a
  per-pixel smear). Fine marks fade out by the pixel's footprint. The ground's shape is untouched.
- I-19 (colouring part): grass above 18 m (full at 48 m) gets wind-burnt and heathy patches and lichened grey outcrops (more
  where it slopes); bare high ground gets a large tone mottle. Snow (bright ground) is left alone.
- Not done here: cliff kit panels on the walls (the shader route was taken), scree fans, summit markers (cairns and the like
  are prop placements in each island's build, other groups' files), the dot grid on the fjord wall (a vertex colour pattern).

## Phase 14: structures review, group C: Ravenhithe (wip/p14-structuresC)
- S-03: regions/north/lights.js draws the town's light (built once the camera is within 3 km): lit panes in every house window
  and the hall, lanterns on the quay, at the hall door, the shed and the stall with pools of light on the ground, far points that
  carry the lit fronts across the fjord, the hall's hearth fire flickering (its flame, and lamp slot 1 within 70 m), the nearest
  lantern in lamp slot 2 at night, and smoke from every chimney, the hall's louvre and the smokehouse, bent by the wind. Houses
  light in the evening and before dawn on their own hours (`litAt`), the hall from 15:30 until the gathering breaks up.
- S-05: four house kinds (turf cabins, gable houses, long houses with a porch, two-storey stone stores with a loft), turf roofs
  with eave logs and tussocks, outhouses and work sheds, two stone boathouses (nausts) on the beach, fenced potato gardens,
  woodpiles, worn paths, flagstones at the quay's root, a derrick on the quay's head, fish boxes, barrels, a hand cart and a
  gutting table; the racks and the boat shed kept. Every new wall has its box.
- S-07: the stall is a stall: striped awning on four posts, a counter with fish boxes, a sand-eel bucket and a tray of spoons,
  stockfish and spoons hung from the awning, a scale, a painted fish board (no words), barrels, a crate and a lantern.
- S-08: the quay (1.9 m) has landing stairs let into both faces between the bollards at 26.4 and 29.6, over 6 m of water: three treads (0.24 m risers, so
  player.js's slope check lets you climb them) down to a landing 0.94 m over datum, with iron kerbs, rope fenders and fender timbers. player.js `findLanding` now accepts a pier's or quay's
  walk top (world.walkHeight) with room to stand, preferring the one nearest the boat's deck, so "E step ashore" works at
  Ravenhithe and the other town quays (fixes N3 in the full-run findings); it asks again every 0.25 s while the boat lies still.
- Owed on Colin's PC: the lights' brightness and the smoke in fog and at dusk on a real GPU, and the first build's shader
  compile (not prewarmed) when the town comes within 3 km.

## Phase 14: performance review 2, package A (wip/p14-perfA)
Frame loop and renderer, the picture unchanged. Counts per frame at 640 x 360 before -> after (same page setup, `$S/perfA/probe.mjs`;
home helm / night / open sea / Gullhaven quay / reef dive): updateMatrix 1116 -> 599, 1158 -> 596, 1404 -> 692, 2959 -> 2288,
1819 -> 1203; getProgram re-entries 10 -> 5, 14 -> 6..8, 2 -> 2, 6 -> 2, 9 -> 4; GL calls and draw calls the same within the sea
life's frame-to-frame spread (+2 invalidateFramebuffer a frame, one depth resolve less); allocation in the draw unchanged within noise.
- P2-01 (a): lod.js updateShownMatrices, index.html's prepass. The one matrix update skips hidden subtrees and composes a subtree
  the frame it is shown again; every shown object goes through three's own steps. A hidden subtree with a bone in it is walked as
  before: the dev pass (createMatrixCheck: recomputes every skipped matrix the old way and traps stale ones) found character.js's
  skeleton reading its hidden gear bones (fins, mask, hat: hidden by scaling the bone away) and updateSecondary reading a hidden
  rig's head. No other stale read in the five views and mode changes. KEEP_HIDDEN (names) is empty. tests/perf/shown-matrix-node.mjs.
- P2-04: lod.js createFrameGrant. The ledger gets 6 ms while the smoothed frame time (a twentieth of each frame) is 14 ms or
  longer, else 6 x frame / 16.67 ms with a 2 ms floor (120 Hz 3 ms, 144 Hz 2.5 ms, 240 Hz 2 ms). 60 Hz and slower: exactly 6,
  as before. On a fast screen things built over frames finish later in frames, at about the 60 Hz rate in seconds. Terrain's own
  4 ms (terrain.js) is untouched. tests/perf/frame-grant-node.mjs.
- P2-09: shore.js. solid and solid2 have a twin per kind of the kit's own users (coloured instanced sets: 'icol'; solid's plain
  meshes: 'plain'), each made right after its material. Left: solid2 is still shared by home.js's heaps (instanced), activities-
  view.js's finds (instanced, coloured) and islands/cays.js's far keeper (plain); those files are not in this package.
- P2-10 (a): post.js resolves the scene buffer's depth only while photo mode asks for it (three r160's __ignoreDepthValues).
  tests/perf/depth-resolve-node.mjs. (b) not done: the sky layers draw first with no depth test so the sea and boat draw over
  them, the water's refraction copy is taken mid-pass before the sea (it holds the sky), and events.js's and dive.js's domes are
  drawn the same way; moving the sky after the world is not provably the same picture.
- P2-14: the program linked on New game was char-ui.js's picture (the character material under its own two lights, linear
  output). prewarm.js portraitWarm draws it on the card: programs linked when the picture opens 1 -> 0. tests/perf/portrait-warm-node.mjs.
- P2-08 (spike, stopped at the first group): taking "the same hook and uniform objects" as the rule, no look-alike group exists in
  this package's files (home helm: 120 materials, 115 distinct; the rest are the deliberate twins). By visible settings and
  program key alone the largest group is sealife.js's 32 'sealife-lateral' fish materials, then the glints (discoveries, wrecks,
  discs): other packages' files. three r160 already skips a uniform whose value did not change, so sharing look-alikes saves
  JS in refreshUniforms, not GL calls.
- The bloom chain (post.js, structuresA) costs 72 GL calls and 7 draws a frame in every view; kept.
- Same-page A/B (canvas and shadow map hashed, each switch off and on, a repeat control): P2-01, P2-09 (28 to 41 meshes
  switched back), P2-10 (a) IDENTICAL in all five views.
- Owed on Colin's PC: frame time at 144 Hz while an island or the town builds (P2-04 changes when they finish, never how they
  look); a GPU frame trace for the depth resolve (P2-10 a).

## Phase 14: performance review 2, package C (wip/p14-perfC)
- P2-01 (b): Gullhaven's static meshes (the town mesh, shadow proxy, glass, glow, sprites, doors, signs, the far build and the
  home board) are frozen (userData.staticMatrix); the boats, buoys, gulls and rigs still move. (c): a trader's full model leaves
  the scene graph while its far model shows (it was only hidden, and still walked every frame).
- P2-03: the land proxies (landproxy.js) and the town builds (town.js, town-kit.js `buildFarSteps`) yield on elapsed time, not
  by count; the normals are computed in steps the same way three does. The outpost sites come from a table
  (outposts-sites.js, made by `tests/perf/builders-node.mjs --write`) when the ground probe matches, otherwise searched as before.
  The home villagers' rigs go through buildCharacterSteps (rescues.js `buildPersonSteps`), one ledger step a frame ('people').
  Sea life starts over a few frames. Region crossings are booked on the ledger ('region-cross', regions/loader.js).
- P2-05 (town, ship): folk-acts.js sends only the instances in use; ship.js sends the furled bundles' colours only when one
  changed. Ravenhithe's lights send only the hearth's span when only the flicker changed.
- P2-07: the townsfolk rigs are built with the town's near build, in ledger steps (buildCharacterSteps), not at boot.
- P2-12: see P2-05 (ship.js).
- P2-15: folk-shadows sends nothing at a count of 0. It stays visible: its onBeforeRender is the frame hook that hides people
  nobody stepped, so hiding it at 0 would change who is drawn.
- Found, not fixed: the folk shadows (folk-acts.js) never draw, their count stays 0. The rig start step is still 13-29 ms
  (character.js, not in this package).
- Measured (hitch-path --check, solo, against wip/p14-int2 without package A): frames over 50 ms home 15 -> 14, coral 20 -> 14,
  north 21 -> 17; the worst frame home 404 -> 222 ms, coral 281 -> 196, north 319 -> 257 (sea life at New game 132 -> 15 ms);
  landproxy's most in a frame 41.5 -> 8.5 ms; uploads 224 -> 185 KB a frame at home, the same elsewhere. Boot JS: outposts.js
  306-564 -> about 50 ms, town.js 319-390 -> 48-74 ms (the totals swing more with post.js). The north check still fails on 6
  shader programs after the warm, as before (package A's). Combined numbers with package A come later.
- Looks: an in-page A/B (old matrix composing and whole-buffer uploads put back for one frame) at the Gullhaven quay by day and
  night, the harbour, a trader's full model shown again, and Ravenhithe's yard at night and dusk: every GPU buffer equals its
  memory and every frozen matrix its compose; the pixels match except where two plain renders already differ (dusk control).
- Still over budget, not in this package's files: one rig start step (character.js) 21-29 ms in a frame (people, town folk);
  the region crossing 77 ms (now booked as 'region-cross'); a north.boats update of 45-54 ms outside the ledger.

## Phase 14 fix wave: the proof run after the shop, structures and Ravenhithe merges (fullfix)
- Gullhaven's job board: Morwenna's office stop (the office front, give or take 1.2 m, and a walker halts up to 0.6 m short)
  put her 1.65 m from the board's reading spot, so her nearer "E talk to Morwenna" hid "E read the job board"; Tegan's
  chandlery stop did the same to "E open the chandlery" (seed-dependent). town.js clearOfProps keeps every townsfolk stop
  USE_CLEAR (2.8 m) off the board's, the chandlery's and the telescope's spots (not the tavern door, where benches are seats,
  nor Piran's slip). tests/town/folk-props.mjs fails if anybody stops on those spots (before, board only: morwenna 156,
  lamp 133 samples; after: none).
- Stale proof-run steps (the game is right): the yard's vane, course keeper and the fjord boat take two presses (SH-04), and
  the note between the presses is checked; the bag is full at Ravenhithe (Sell all keeps finds since SH-05, then four fish),
  so the run stows it with "All to hold" before buying stockfish; a sea encounter on watch holds the watch off while it lasts,
  so the run sails on until the watch is stood again before it presses a key, and on the way home it sails up to ten game
  minutes a try (was one) for one to pass (both used to depend on the seeded rolls).
- More stale steps: the stockfish is a find, so Sell all keeps it back (SH-05) and the run sells it on its own row; at
  Ravenhithe after the reload the ship's cat came up between the prompt and the key, so E petted it (as the prompt then said);
  the run steps elsewhere on deck and presses E again, and still fails at once if "E step ashore" shows and E does nothing.
  (The prompt is looked up a few times a second, so for a moment it can trail the cat: noted, not changed.)
- tests/shops/p14-shopsc-browser.mjs picks the market's group before its Tackle tab (SH-03).

## After Phase 14 (carried forward)
- I-06 low islands from a distance: done on duet-far in the haze itself (horizon.js LOW_LAND; numbers in tests/shore/far-shore.mjs). wip/p14-islandsD (7bd1646) is not needed. Still to see on screen: tests/water/farland.mjs, the horizon at dusk from the helm, and the 1.6 s change from a far island to the near one (farmarks.js).
- I-13 Longfjord coast: wip/p14-fjord (b0ac5e2) has the bend, arms, coves, cliffs and stack; held back because terrain height costs 1.5x (north-ice field's slowest frame 18.5 to 26.5 ms), a plateau rock pile went missing, and the plateau and arm shores need dressing.
- Remaining hitches (hitchD, not started): rig start step 21-29 ms (character.js), north.boats update 45-54 ms outside the ledger, region crossing 77 ms, 6 north programs compiling after the warm, folk-shadows never drawing.
- fullrun is flaky when a random sea encounter starts as the boat arrives in the north (the arrival waits and the run times out); one run failed this way, the rerun passed.
- SH-10 economy (game-fish prices) and SH-13 (should the Key market pause the clock) wait for the owner's decision.

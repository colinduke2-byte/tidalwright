# Boats review and build plan (Phase 8, boat review lead)

The player's words, with a screenshot of the catamaran at 17.9 knots: "the catamaran can use some work, lets do a full
review and improvement of all boats and their interiors. these should be the center piece of the game." Later notes:
"the character has nowhere to sit while at the helm", and a night shot of the catamaran (the flag hangs in mid-air, the
skipper's head pokes over the deckhouse roof, the deckhouse is a plain lit box, a lantern hangs on a line from the forestay).

This file is the review and the plan. Nothing in the boats was changed in this step.

## 1. How the review was done

- `tests/review/boat-shots.mjs`: the game's own page (`index.html`) through `tests/dive/harness.mjs`, deviceScaleFactor 1,
  the HUD hidden, in open sea. Per boat: the helm camera (zoomed in as far as the wheel goes), 3/4 bow, broadside, stern, from
  above, the helmsman close up, at anchor at dusk with every part and deck light, and below: forward, aft, at night
  (the last two groups are written but were not reached, see section 2).
  It keeps the pictures already taken (`TW_SKIP=1`), because the page kept being killed for lack of memory while the
  other Phase 8 agents ran their browser tests on the same machine.
- `tests/review/boat-view.html` and `boat-view.mjs`: a light page with only the sea and the boat (`ocean.js`, `ship.js`,
  `shipyard.js`), written because the game page took 1 to 4 minutes per picture under that load. It shoots all 12 boats
  from 7 angles in 5 minutes: bow, side, stern, top, the helmsman's seat, from under water (bottom, keel, rudder) and with
  every part fitted. The shapes are the game's own; the sky is a plain colour and there is no post-processing, so do not
  judge colour from these.
- `tests/review/boat-sheets.py`: contact sheets. `tests/review/boat-cost-node.mjs`: triangles and draw calls per boat in node.
- Every picture named below was looked at. Where a verdict rests on fewer pictures than planned, it says so (section 2).

## 2. The pictures

Committed (JPEG contact sheets, about 9 MB):
- `p8shots/boatreview/view/sheets/`: the light viewer, all 12 boats, complete. `<boat>-outside.jpg` (bow, side, stern,
  top, under, full) and `<boat>-inside.jpg` (the helm seat), and `all-<view>.jpg` with the twelve side by side
  (`all-side.jpg`, `all-seat.jpg`, `all-under.jpg` are the ones to open first).
- `p8shots/boatreview/sheets/`: the game's own page. `<boat>-outside.jpg` and `all-<view>.jpg` for helm, bow, side, stern,
  top and seat. `older-cabins-8dec.jpg`: nine cabin pictures taken by earlier agents on 8 December (see below).

On disk only, not committed (`*.png` is git-ignored), in the clone `wt-boatreview` in the session scratchpad:
`p8shots/boatreview/*.png` (59 game pictures at 960 x 540; the catamaran's bow, side, stern and top at 1280 x 720) and
`p8shots/boatreview/view/*.png` (84 viewer pictures at 1280 x 720).

What is missing, plainly. The run was stopped by the lead for lack of usage, after the game page had been killed for
lack of memory five times.
- In the game: helm, bow, side, stern, top and seat exist for 10 boats (the sloop lacks the seat). The dinghy and the
  skiff were not shot in the game at all; they are covered by the viewer.
- **No dusk-at-anchor picture and no cabin picture was taken in this review.** The lights at dusk are not judged here
  beyond the player's own night screenshot. The cabin verdicts rest on nine pictures other agents took on 8 December
  (sloop, cutter, three-master, lugger, catamaran; `older-cabins-8dec.jpg`), on `cabins.js` as it stands, and on the
  triangle counts. The schooner's, smack's, ketch's, yacht's and junk's cabins were judged from the code only (they are
  built by the same `buildInterior` with different numbers). The `check` agent should run
  `TW_SKIP=1 node --import ./tests/zone/on-index.mjs tests/review/boat-shots.mjs` on a quiet machine first; it takes
  those pictures and keeps the ones already there.
- The viewer draws the helm sailor in his rest pose without `player.js`'s hand on the tiller; his height is the game's.

## 3. What is wrong with all of them (the causes, ranked)

These are shared causes. Fixing them once lifts ten boats; the per-boat lists in section 4 only add what is special.

1. **The helmsman sits in mid-air on every keelboat.** Measured with a ray straight down from his seat
   (`boat-view.mjs`, "helm seat"): the nearest surface under him is 0.42 to 0.46 m below the seat of his pose on the sloop,
   cutter, schooner, three-master, smack, lugger, catamaran, ketch, yacht and junk. Only the dinghy and the skiff (0.00 and
   0.01 m) are right. Cause: `ship.js` puts the captain group at y 0.78 on every keelboat and the pose sits 0.30 m above
   the group (1.08 m), while the only seat is the sloop's thwart, a 0.12 m plank whose top is at 0.78 m. On the catamaran
   it is worst to look at because there is no bulwark or coaming round him. Owner: `helmseats.js` (branch
   `wip/p8-helmseat`); this plan does not build it, see section 6.
2. **Every cockpit is the sloop's cockpit.** `buildBigFittings` and `buildCatDeck` draw the same 1.4 m wide tray (two
   0.2 m coamings and a thwart) at the same place on a 7 m sloop and a 16 m junk. It is not a well: the "sole" is the deck.
   On the big boats it reads as a toy box on a wide empty quarterdeck, and there is no wheel on any boat (a tiller on a
   15 m ketch and a 16 m junk).
3. **Ten hulls are one hull.** Cutter, schooner, three-master, smack, lugger, ketch and junk are the sloop's eight
   stations stretched (`makeLines`, `beamK`, `keelK`, a small `shape` table). Same transom, same forefoot, same section
   power, same paint bands (white topsides, red stripe, varnished top strake), same fenders. Side by side
   (`view/sheets/all-side.jpg`) they differ in length and rig only. The yacht, which has her own lines in `yacht.js`, is
   the one hull with character, and shows what the others lack.
4. **Freeboard is low and the sheer is flat.** The lowest freeboard is 0.68 m on the sloop and only 0.75 to 1.03 m on
   the 9 to 16 m boats (a real 12 to 15 m working boat has 1.1 to 1.5 m amidships and a bow near 2 m). The deck is kept at
   about 0.67 m on every boat so the sloop's cockpit fits; the bulwark grows in its place. From the helm camera, which
   looks down from astern, a low hull under a wide plank deck is what makes them read as rafts.
5. **Keels and rudders are slabs.** Under every keelboat except the yacht hangs a rectangular plate (a 0.12 m box, or a
   long shallow plank) with a plank rudder behind it. It shows through the clear water in every picture and from below
   when you dive off your own boat, which this game invites. A real long keel is faired into the garboards, with the
   rudder on its sternpost.
6. **Deckhouses are boxes.** `buildHouse` is four flat quads with a lid, a red roof, brass ports glued on, a door drawn as
   two dark rectangles. No coamings, corner posts, eyebrow, camber worth the name, handrails, opening hatch or
   washboards. The catamaran's is 1.2 m high and 2.3 m wide in white: the "white box cabin".
7. **Decks are one brown plank field.** Deck, margin, house walls, coamings, cap rail and transom are four close browns.
   No king plank or nibbing, no waterway, no caulking contrast, no bitts, no scuppers, few hatches. From above every boat
   is a tan leaf.
8. **Rigging is standing wire only where it shows.** There are shrouds, stays and (on the gaff boats) ratlines, but few
   halyards, no visible sheets from the helm on most boats, no blocks at the mastheads, no mast hoops or lacing on gaff
   luffs, no lazy jacks, no topping lifts, no baggywrinkle. The gaff and lug sails are tall narrow panels with wide gaps
   between masts; the three-master and the lugger look under-canvassed.
9. **The ensign hangs in the air.** `buildBoatModel` puts it at a fixed point (0, 3.25, -2.25) on the backstay of the
   Bermudan boats with no staff and no halyard; on the catamaran, whose backstays are split to the quarters, it is on
   nothing at all. Deck lanterns hang from a stay on a line (`buildPartTiers`, `lights`), which reads as a lamp floating
   ahead of the mast at night.
10. **Nothing is worn.** Every surface is one flat clean colour. No plank seams on the topsides at a distance, no
    waterline grime, rust streaks under chainplates, patched sailcloth, scuffed deck, verdigris, rope chafe gear.
11. **The boat is small on the screen.** Zoomed in as far as the wheel goes (0.45) the boats are about
    100 to 200 pixels wide at 1280 x 720 (measured on the helm pictures); at the default zoom (1.5) the camera stands 3.3
    times further back, so about 30 to 60 pixels (worked out, not shot). The camera is locked by the Phase 8 rules, so
    this plan leaves it alone, but it is the player's decision to revisit: a centre piece that fills 3% of the view cannot
    show any of the work below. A closer default while at anchor or in harbour would not touch the sailing.
12. **They are cheap to draw, which is the good news.** A whole boat is 5,000 to 22,000 triangles as built and 7,000 to
    31,000 with every part (section 7), in a view budget of 1,700,000. The centre piece of the game uses under 2% of the
    frame. There is room to triple the detail of every boat.

Below deck (all cabins):

1. **One room, one material.** Every cabin is the same shell from `cabins.js` `buildInterior`: orange tongue-and-groove
   on the sole, the lining, the bulkheads and the ceiling, brass ports, a patchwork quilt, a red kettle. Sole, lining and
   deckhead should be three different things (teak and holly sole, white painted deckhead with varnished beams, varnished
   or painted panelling), as on a real boat, and each boat needs a palette of her own.
2. **Too short to be a cabin.** The walkable length is 1.7 to 2.4 m on every boat, even the 14.6 m three-master (SPECS
   `za` to `zf`). Standing at one end the camera is 20 cm from the chart on the far bulkhead. A 15 m boat has a saloon, a
   galley, a chart table, a forward cabin and a fo'c'sle; here she has the cutter's saloon. There are no doors, no second
   compartment, nothing seen through an opening.
3. **No structure.** No deck beams, hanging knees, mast (it should come down through the saloon on most boats), mast
   step, grab rails, fiddles, sea berths with lee cloths, hanging lockers, oilskin hooks, bilge hatch.
4. **Light.** By day the cabin is evenly lit orange; no shafts from the skylight or companionway, no dark corners. At
   night the lamps are good.
5. **Wording.** The catamaran's saloon and the lugger's cabin show "Below in the cuddy" in the key strip (the sitting-cabin
   text is the sloop's).

## 4. Boat by boat

Estimates: S = half an agent session, M = one, L = two. "Files" names the functions, since several files are shared.

### Catamaran (12 m, `tierOf('catamaran')` = 8): rebuild. The worst boat in the fleet.
Real type for a sailing-era world with no engines: a double canoe of the Wharram or Pacific kind: two slim deep-V hulls
with high stems and a clear sheer, each with its own narrow deck and hatches, joined by three or four crossbeams lashed
to the hulls, a slatted platform and a low pod between them well clear of the water, steering by a tiller bar joining
two rudders. What we have: two hulls 0.68 m high under one continuous plank deck 5.9 m wide and 6.6 m long, 0.66 m above
the water with a pod under it at 0.35 m, a white box in the middle, a porch railing across the stern.

1. No freeboard, and the bridge deck sits on the sea. Hull sheer 0.68 m (should be about 1.1 m amidships rising to
   1.5 m at the stems), underside of the bridge deck 0.52 m and the pod 0.35 m (should be 0.65 m or more, and no pod).
   This is the "flat brown raft".
2. One plank deck from rail to rail hides that there are two hulls. Give each hull its own deck, cambered, with a low
   cabin trunk and a hatch, a different colour from the platform; make the platform slatted with gaps, narrower than the
   hulls' outer sides, with the crossbeams showing and lashed.
3. The helmsman floats (0.42 m) behind a 1.2 m high house he cannot see over, on a tray on the open deck. She needs a
   helm seat raised on the after beam or a steering thwart to one side with a clear view past a lower house, and a
   tiller bar joining both rudders (today the tillers are two stubs and nothing joins them). Seat: `helmseats.js`.
4. The house: a white box 2.3 x 2.9 x 1.2 m with three ports each side. Make it a low rounded pod (0.85 m above the
   platform at the sides, crowned), varnished or painted coamings, real windows forward, a sliding hatch, an open back
   with a canvas dodger, handrails on top.
5. The after beam is a 6 m wall 0.34 m deep with 16 turned balusters and the ladder hung in the middle between the
   hulls. Replace it with an open beam, a boarding step in each stern, the name on each quarter.
6. Rig: one sloop mast scaled 1.4 x 1.6 with a masthead jib. The mast stands on the bridge deck with nothing under it.
   She wants a mast beam and a visible step, shrouds to the hulls' outer sides (they are), a forestay bridle to both bows
   in place of a single stay to a spar, a bigger roached main (drawn area only if the polars stay identical).
7. The ensign hangs on nothing off the port backstay; the deck lantern hangs on a line from the forestay. Give her an
   ensign staff on the after beam and put the lantern on the mast or under the house's eave.
8. Hulls under water: no keels, skegs or boards at all, rudders 0.9 m deep and 0.34 m wide. Add long shallow keels or
   skegs and deeper blades.
9. With every part fitted the after deck is a jumble (crane, chair, tanks, grill, boxes on the one flat deck). The parts
   need set places: tanks in the hulls, the crane on the after beam, the chair on the platform.
10. Below: a sitting saloon in the box with a quilted berth, plank walls, three ports. It is the lugger's plan, wider. A
    catamaran's draw is space: a wide saloon with a table and seats round three sides and windows forward, and a berth
    down in each hull seen through a hatchway (looked into, not walked). The key strip says "cuddy".

Files: `fleet.js` (`FLEET.cat`, `catHullLines`, `catLines`, `catProfile`, `buildCatHulls`, `buildCatDeck`,
`buildCatRudders`), `ship.js` `RIG[8]` (house, stem, lamp and part places), `cabins.js` `SPECS[8]` and the house branch
of `buildInterior`, `parts2.js` `PLACE` for her. Estimate: L (hulls and platform) + M (house, rig, parts) + M (saloon).
Risk: `catProfile` and `tune.twin` feed the sea (two wakes, the hull mask); the deck height feeds crew walking, the clip
tests and the cabin sole. Raise the drawn topsides and deck first and prove the traces identical before touching
`catProfile`.

### Junk-rigged trader (16 m): large rework of hull and sails
Real type: a bluff bow with a flat transom plate, wales, a low waist, and a high poop with a tall flat stern and a
lifting rudder in a well; three fanned lug sails with full-length battens, the mainsail huge, sheeted by a spread of
sheetlets to each batten. What we have: the stretched sloop hull with a blunt bow plate and a slightly raised stern, and
three small upright rectangular sails.

1. Sails too small and too square. The three sails together cover about a third of the profile; a junk's mainsail alone
   should reach from near the bow mast to the poop and its head should fan aft. Make the drawn panels larger with a
   rounded leech and a peaked yard, the foresail raking forward, the mizzen on the poop (drawn shape only).
2. Hull: no poop to speak of (house 0.95 m on a deck at 0.67 m), flat sheer, the sloop's raked transom. Give her a high
   stern with an open gallery or a painted flat stern, a visible sheer down to the waist and up to the bow, heavy wales,
   the eyes on the bows large enough to read.
3. No sheetlets, no parrels, no lazy jacks holding the bundle when reefed; batten ends are bare.
4. Helm: a tiller on a 16 m trader, the helmsman floating. A long tiller with relieving tackles or a windlass-style
   wheel on the poop, standing (seat: `helmseats.js`).
5. Deck: one plank field with a hatch. Add the cargo hatch boards and tarpaulin, a galley box, bitts, water jars, a deck
   awning frame; the derrick exists.
6. Keel: a long thin plate; the rudder is a big slab. A fenestrated (holed) rudder is the type's signature.
7. Below: the poop cabin is the three-master's saloon. Make it hers: a low wide stern cabin with a window across the
   stern, a shrine shelf or chart shelf, mats, lattice shutters, cargo seen through a door forward.

Files: `junk.js` (`JUNK`, `JUNK_RIG.shape` and houses, `shapeJunkSail`, `drawJunkSail`, `buildJunkGear`,
`buildJunkRudder`), `cabins.js` SPECS for her. Estimate: L + M.

### Classic three-master (14.6 m, the flagship): medium rework, highest return after the catamaran
Real type: a small three-masted (tern) schooner: gaff sails nearly filling the gaps between the masts, topmasts with
topsails, a clipper or spoon bow with trailboards, a counter stern or a handsome raked transom, a deckhouse and a wheel.

1. The gaff sails are narrow panels (booms 3.0 to 4.1 m on masts 3.5 m apart, peaked very high) with clear air between
   them. Draw them fuller: longer booms and gaffs so each leech comes close to the next mast, lower peak angle on the
   fore and main.
2. Hull: the stretched sloop with a plain transom and 0.95 m of freeboard. She should have the best hull in the game:
   a real sheer, a clipper bow with a carved trailboard under the bowsprit (the fleet agent has carving), a counter stern
   with the name across it, bulwarks with a rail cap and stanchions, hawse holes, a cove line.
3. Helm: a tiller and a floating helmsman on the flagship. A wheel on a box with a binnacle ahead of it, a grating to
   stand on, the doghouse as his shelter (wheel style: fleet agent; seat or stance: `helmseats.js`).
4. Deck: bare between the houses. Skylight, fife rails with more pins and coils at each mast, a boat in chocks or
   davits, hatch boards, a capstan or windlass with bars, deck boxes, coiled falls on the pins.
5. No topsails are ever set (docs: "left for a rig upgrade"), and no mast hoops, lacing or lazy jacks on the gaff sails.
6. Keel: a thin plate under a canoe body.
7. Below: the most cabin of any boat by the design (captain's cabin, saloon, galley, crew bunks) and she has one 2.5 m
   saloon. This is the first cabin to grow: saloon with the mainmast through the table, galley to starboard, a chart
   table, a door aft to a captain's cabin under the doghouse, a door forward to crew bunks.

Files: `ship.js` `RIG[3]` (drawn spar lengths only if the polars stay identical; `shape`), `buildGaffMast`,
`buildGaffBoom`, `buildGaffSpar`, `buildClassicSprit`, `buildBigHull`, `buildBigFittings`, `buildBigDetails`;
`cabins.js` `SPECS[3]`. Estimate: L (outside) + L (below).

### Expedition ketch (15 m): light to medium
Looks right in outline: gaff ketch, mizzen through the doghouse, a tender on deck, casks. She shares the three-master's
hull and its faults.
1. Hull: "ice-strengthened bow, counter stern, deep long keel" in the text; drawn as the family hull with a plate keel.
   Give her a heavy stem with an iron band, a canoe or counter stern, a deep full keel, a rubbing strake, davits.
2. Helm: tiller and floating helmsman; she wants a wheel in the doghouse's lee.
3. Sails: same narrow gaff panels; no topsail; a mizzen staysail would suit her.
4. Deck is the fullest of the big boats already; add a sounding machine or winch, a lab skylight, sledges or specimen
   crates only if they have a place.
5. Below: saloon with the lab bench across the forward end. Good idea, same orange shell. Make it a working cabin:
   white deckhead, chart table, specimen jars with fiddles, a stove, bunks behind curtains, a door to the stores.
Files: `ketch.js` (`KETCH.rig`, `buildKetchGear`, `buildLabBench`, `KETCH.cabin`). Estimate: M + M.

### Schooner (13 m): medium
Bermudan main and foresail with two jibs. Reads as a tall thin staysail schooner on a low hull.
1. Hull: the lowest look of the big boats (0.89 m), flat sheer, plain transom. Needs sheer and a better stern.
2. The house is 0.62 m high and 2 m long on a 13 m deck, with a low hatch forward: too little on deck. A longer
   coachroof with a skylight, a fore hatch, a dinghy on the house, dorade boxes.
3. Rig: the foresail is a Bermudan triangle with a big empty triangle behind it. A gaff foresail (drawn shape only) or a
   main staysail in the gap; spreaders and jumper struts; halyards.
4. Helm, keel, deck, wear as section 3.
5. Below: the cutter's saloon, wider, bunk forward. Wants a second space (fo'c'sle through a door) and her own palette.
Files: `ship.js` `RIG[2]`, `buildMastUnit`, `buildHouse`, `buildBigHull`, `buildBigFittings`; `cabins.js` `SPECS[2]`.
Estimate: M + M.

### Fishing smack (12.2 m): light. The best of the stretched hulls.
Gaff cutter with a topsail, straight stem, long bowsprit, hatches: she reads as what she is.
1. Hull: wants more freeboard forward, tumblehome aft, a lute or counter stern with the name and port, tanned sails as
   her default cloth, heavy rubbing strakes and a beam trawl or net gear on the rail.
2. Deck: fish hatch with boards off and fish seen in the hold, a net roller, baskets (some exist), a hand capstan,
   bulwark with scuppers.
3. Helm: long tiller is right for a smack; give him the taffrail seat or let him stand in a steering well.
4. Mainsail: add mast hoops, reef pendants, a topping lift, peak and throat halyards; the boom overhangs the stern,
   good.
5. Below: the schooner's saloon under the doghouse. Make it a fisherman's cabin: bunks in the sides behind boards, a
   coal stove, oilskins, a table with fiddles, the fish hold seen through a hatch in the bulkhead.
Files: `ship.js` `RIG[6]`, `buildSmackGear`, the gaff builders; `cabins.js` `SPECS[6]`. Estimate: M + S.

### Pearl lugger (10 m): medium
1. Rig: two tall bare pole masts with small upright sails; the masts stand a third of their height above the yards. The
   standing lugs should be broad and low with the yard peaked well above the masthead, the masts shorter.
2. Hull: she is right to be low and wide, but the bow is the family bow; real luggers have a plumb or spoon bow, a
   pretty counter and a low rail with a rope or pipe guard. Sheer is flat (rise 0.14).
3. Dive gear is the best deck story in the fleet (pump, hose, helmet, baskets, platforms). Add a dive ladder, a shell
   sorting table, shade awning frame, water breakers.
4. Helm: floating; a low tiller seat right aft.
5. Below: sitting cabin with berth and a little galley. Small is right; needs her own look (white paint, mats, a
   pearl-shell box, charts of the beds) and the right words in the key strip.
Files: `ship.js` `RIG[7]`, `fleet.js` (`lugCorners`, `buildLugYard`, `buildPoleMast`, `buildLuggerGear`, `buildFlaps`),
`cabins.js` `SPECS[7]`. Estimate: M + S.

### Cutter (9.4 m): medium
1. Proportions: long, low and narrow-looking with a tiny house; freeboard 0.75 m. A sea-going 9.4 m cutter is deep and
   high-sided with a strong sheer and a long coachroof. Raise the topsides, add sheer, lengthen the house.
2. Keel: a long shallow plate; she is "a tough sea boat" and should have a deep full keel with the rudder on it.
3. Rig: Bermudan main with staysail and jib on a 1.9 m bowsprit: fine. Add running backstays, a boom gallows, halyards
   at the mast, a spray hood over the companionway.
4. Helm: floating; cockpit well with seats each side, tiller.
5. Below: the first "real cabin" the player buys. Camera jams on the forward bulkhead. Extend the plan forward under the
   deck (a V berth seen past the mast), white deckhead, the mast in the cabin.
Files: `ship.js` `RIG[1]`, `buildBigHull`, `buildHouse`, `buildBigFittings`; `cabins.js` `SPECS[1]`. Estimate: M + M.

### Sloop (7 m, the starter): light. Good, and the model the others were stretched from.
1. The helmsman is a giant sitting on top of her (his feet on the cockpit floor, which is the deck; his whole body above
   the coaming). A real 7 m sloop has a footwell 0.4 m deep. Seat: `helmseats.js`; the well is the cockpit task.
2. Keel: a rectangular box fin with a block for a bulb. Make it a faired fin or a long keel; the rudder a shaped blade.
3. The ensign on the backstay with no staff (section 3, 9).
4. Deck and rig are the most finished in the fleet (pulpit, rails, fenders, lantern). Add halyards led aft, a boom
   crutch, a hatch on the foredeck, an anchor on the bow.
5. Below: the cuddy is right for her size. Give it a painted deckhead and a view forward to the sail locker.
Files: `ship.js` `buildHull`, `buildFittings`, `buildDetails`, `buildRig`; `cabins.js` `SPECS[0]`. Estimate: S + S.

### Racing yacht (12 m): light. The best hull in the game.
Own lines, spoon bow, counter, a foil keel, a dark hull, a flush deck. Keep.
1. She shares the fleet's cockpit tray and floating helmsman; a long narrow cockpit well with the tiller is her type.
2. Deck is bare teak with four boxes; add a cabin skylight, sheet tracks, winches on pedestals, a spinnaker pole on
   deck, toe rail, a cove stripe in gold (fleet agent has gold leaf).
3. Rig: a tall Bermudan sloop with one spreader set. Add jumpers, runners, a second spreader, a bendy boom vang, sail
   numbers (fleet agent has emblems).
4. Below: sitting cabin, narrow. Wants a racing interior: pipe cots, sail bags, a tiny chart table, white paint.
Files: `yacht.js` (`buildDeck`, `sternRail`, `RIG_ENTRY`), `cabins.js` SPECS for her. Estimate: S + S.

### Flats skiff (6 m): light
Reads well: flat hull, casting decks, poling platform, the helmsman sits properly (0.01 m).
1. Hull is thin and plain; add a spray rail, a rub rail, a push pole in clips along the gunwale, a cooler seat, rod
   racks under the gunwale.
2. The leg-of-mutton sail on a thin unstayed mast is fine; add a sprit boom or brail line.
3. Rudder and board are slabs.
Files: `ship.js` `buildSkiff`, `buildSmallTiers`, `smallTiller`. Estimate: S.

### Dinghy (3.5 m): light
The most charming boat: clinker hull, balance lug, the helmsman on the stern sheets (0.00 m).
1. Daggerboard and rudder are slabs; the planking laps could be stronger; add a bailer, a painter coiled in the bow,
   bottom boards (exist), a sculling notch, knees at the thwarts.
2. The red ensign on a staff on the transom is as big as the helmsman's chest; make it a small burgee.
Files: `ship.js` `buildDinghy`, `buildLug`. Estimate: S.

## 5. Interiors, per boat (what a real cabin of that size has)

Evidence: the nine older pictures and the code (section 2). Treat the "Now" column as measured from `SPECS` and the
rest of this section as the weakest part of the review until the cabin pictures are taken.

| Boat | Now (`cabins.js` SPECS) | Should become |
|---|---|---|
| Sloop | cuddy 1.7 m, sitting | keep; painted deckhead, a locker forward, a bucket and a primus, oilskins |
| Cutter | saloon 2.4 m, standing | saloon + V berth forward seen past the mast; galley by the ladder (exists); chart on a folding table, not the bulkhead you stand against |
| Schooner | saloon 2.3 m | saloon + fo'c'sle through a door; pilot berths; mainmast through the table |
| Three-master | saloon 2.5 m under the deckhouse | four spaces: captain's cabin aft, saloon, galley, crew bunks; the longest walk in the game (8 m) |
| Smack | saloon 2.0 m under the doghouse | fisherman's cabin; the fish hold seen through a hatch |
| Lugger | sitting cabin 2.3 m | keep small; divers' gear, shell box, white paint |
| Catamaran | sitting saloon in the box | wide saloon with a table and windows forward; a berth down in each hull |
| Ketch | saloon with lab bench | lab + saloon + stores; chart table; bunks behind curtains |
| Yacht | sitting cabin 3 m, narrow | racing interior: pipe cots, sail bags |
| Junk | poop cabin 2.5 m | stern cabin with a stern window; the hold with its cargo seen through a door |
| Dinghy, skiff | none | none (open boats) |

Shared work below: three materials in place of one (sole, panelling, deckhead with beams), structure (beams, knees, the
mast, grab rails, fiddles), daylight in shafts through the skylight and hatch with darker corners, a second compartment
at least looked into on every boat over 9 m, headroom shown honestly (stoop under beams), and per-boat palettes. The
furniture the fleet agent owns (table, chart table, shelves, trophies, quilt, rugs, pictures, lamp: `ownership.js`
`buildCabin`, `boatlooks.js` `buildFurniture`) stays theirs and must be given room in every new plan.

## 6. Build plan: one wave of agents

Start after the Phase 8 first wave is merged, or at least after `fleet`, `wip/p8-helmseat` and `wip/p8-heel`, because
those three touch the same boats. `ship.js` is a shared file (PHASE8.md): each agent below owns named functions in it and
edits no others; anything new goes in a new module behind a hook.

Already owned elsewhere, not to be built by this wave:
- **Helm seats: `helmseats.js` (branch `wip/p8-helmseat`)** owns a real seat or stance under the helmsman on all 12
  boats and the pose resting on it. This wave's cockpit agent builds wells and coamings round that seat and asks
  `helmseats.js` for its place through a hook; it never moves the captain group.
- **Heel: `wip/p8-heel`.**
- **fleet (Phase 8): `boatlooks.js`, `ownership.js`, new `flags.js`**: carving, gold leaf, nameboards, sail emblems,
  signal flags and burgees, bell, wheel and tiller styles, deck lights. This wave gives it places to put them (a
  trailboard, a counter, a wheel box, an ensign staff, flag halyards) and does not draw them.

| Agent | Owns (only these) | Job |
|---|---|---|
| cat | `fleet.js`: `FLEET.cat`, `catHullLines`, `catLines`, `catProfile`, `catFigureheads`, `buildCatHulls`, `buildCatDeck`, `buildCatRudders`; `ship.js` `RIG[8]` entry; `cabins.js` `SPECS[8]`; `parts2.js` `PLACE` rows for the catamaran | The catamaran rebuild (section 4): two real hulls with freeboard and sheer, their own decks, crossbeams, a slatted platform clear of the water, a low pod, tiller bar, keels, parts in set places |
| hulls | new `hulls.js`; in `ship.js`: `makeLines`, `buildBigHull`, `buildHullPorts`, the `shape` tables of `RIG[1]`, `[2]`, `[3]`, `[6]`, `[7]` | Per-boat hull character for the five stretched hulls: sheer, freeboard drawn higher where the deck allows, sterns (counter, lute, transom), bows (clipper, plumb, spoon), wales and rubbing strakes; faired keels, deadwood and shaped rudders in place of the plates (also the sloop's fin in `buildHull`) |
| decks | new `deckhouse.js`, new `cockpits.js`; in `ship.js`: `buildHouse`, `buildBigFittings`, `buildBigDetails`, `buildFittings`, `buildDetails` | Deckhouses that are built things (coamings, camber, corner posts, windows, sliding hatches, washboards, handrails, skylights); cockpit wells and coamings sized per boat round the helm seat; deck furniture (bitts, windlass, hatches with boards, fife rails, king plank and waterways, scuppers) |
| rig | new `rigging.js`; in `ship.js`: `buildRig`, `bermudaFittings`, `buildBoom`, `buildMastUnit`, `gaffPlan`, `buildGaffMast`, `buildGaffBoom`, `buildGaffSpar`, `buildGaffStanding`, `buildClassicSprit`, the ensign's place in `buildBoatModel` and `refitBoatModel`, the `lights` blocks of `buildPartTiers` | Running rigging on every boat (halyards, sheets, topping lifts, lazy jacks, mast hoops and lacing, blocks, pin rails with coils); fuller gaff sails on the three-master, ketch and smack (drawn shape only); an ensign staff or a halyard under every ensign; deck lanterns hung from a bracket, not a line |
| junk | `junk.js` (all of it); `cabins.js` SPECS entry for the junk | The junk (section 4): hull form, poop and stern, bigger fanned sails with sheetlets and parrels, the rudder, deck cargo, her stern cabin |
| small | `ship.js`: `buildDinghy`, `buildSkiff`, `buildLug`, `buildSmallTiers`, `smallTiller`, `buildSmallSkin`; `yacht.js` (all of it); `ketch.js` (all of it); `fleet.js`: `lugCorners`, `lugStop`, `buildLugYard`, `buildPoleMast`, `buildLuggerGear`, `buildFlaps`; `ship.js` `buildSmackGear` | Dinghy, skiff, yacht, ketch gear, lugger rig and gear, smack gear: the per-boat lists in section 4 that are not hull, house or standing rig |
| below-shell | `cabins.js`: `buildInterior`, the materials, `cabinMaterial`, the light in `createCabins`, `SPECS` 0, 1, 2, 3, 6, 7 and the yacht's and ketch's | The cabin itself: three materials, beams and knees, the mast below, daylight shafts, longer plans with a second compartment, the key-strip wording per room; keeps `CABIN_HOOKS` and the plan's `walk` and `spots` contract so `ownership.js`, `boatlooks.js` and `galley.js` furniture still lands |
| below-fit | new `cabinfit.js` (through `CABIN_HOOKS.build`, `plan`, `use`); `galley.js` | Per-boat furniture that is not the fleet agent's: sea berths and lee cloths, pilot berths, lockers, stoves, oilskins, the smack's hold hatch, the lab's jars, the junk's stern window seat; galley units with fiddles and stowage |
| wear | new `patina.js`; in `ship.js`: `hullMaterial`, `hullFlag`, `makeSail` (cloth texture only) | Materials and wear by shader, no new geometry: plank seams, waterline grime and weed, rust weeps, scuffed decks, patched and stained sailcloth, each scaled by the boat's damage and age; a per-boat default palette so the ten hulls stop sharing one paint scheme |
| check | `tests/review/*`, `tests/perf/views.mjs` (new boat views only), `docs/BOATS.md`, this file | Runs the gates below on every branch before merge, reshoots the contact sheets before and after, keeps the budget table, updates BOATS.md |

Merge order: hulls, cat, junk, decks, rig, small, below-shell, below-fit, wear, check. `decks` and `rig` start from
`hulls`' deck heights; agree them in the first hour through a short table in `hulls.js` (deck height and breadth at each
station per boat) that everyone reads and only `hulls` writes.

Helm line for every boat (built by `helmseats.js`, checked by `check`): the helmsman's seat or footing lies within
0.03 m of a surface (`boat-view.mjs` prints "helm seat" gaps: `seatGap` and `feetGap`, today 0.42 to 0.46 m on ten
boats), his eye line clears the house roof ahead on the centre line or the seat is offset so he sees past it, nothing
clips his body at any point of sail (`tests/own/own-clip-node.mjs`), and the big boats (three-master, ketch, junk,
schooner) get a standing wheel position in place of a tiller seat.

## 7. Budget

The whole view stays within 1,700,000 triangles and 400 draw calls (`tests/perf/views.mjs`; the boat views are
`home-helm`, `lugger-helm-full`, `catamaran-helm-full`, `ketch-helm-full`, `yacht-helm-full`,
`gullhaven-harbour-helm-full`, `gullhaven-harbour-helm-junk-full`, `ketch-harbour-helm-full`). Before Phase 8 the worst
of them stood at 1,348,306 triangles and 363 calls (`tests/perf/out/p7-final.json`, catamaran-helm-full). Draw calls are
the tight side: 37 left. The boat is drawn up to three times a frame (main, shadow, water mirror), so a triangle added
to a boat costs up to three.

Today, from `node tests/review/boat-cost-node.mjs` (the boat's own model; triangles near / far, draw calls and how many
cast a shadow; the cabin is only drawn below):

| Boat | As built | Every part | Cabin | Cap, every part, near / far | Cap, cabin |
|---|---|---|---|---|---|
| Dinghy | 6,370 / 5,280, 15 (+10) | 7,152 / 5,910 | none | 14,000 / 9,000 | - |
| Skiff | 5,291 / 4,543, 14 (+9) | 7,055 / 6,063 | none | 14,000 / 9,000 | - |
| Sloop | 7,730 / 5,262, 17 (+10) | 13,704 / 9,746 | 3,222, 4 | 28,000 / 16,000 | 12,000 |
| Cutter | 9,738 / 7,422, 16 (+11) | 19,064 / 14,454 | 8,695, 7 | 36,000 / 20,000 | 20,000 |
| Yacht | 9,386 / 6,998, 16 (+10) | 15,652 / 11,258 | 5,027, 4 | 36,000 / 20,000 | 14,000 |
| Lugger | 14,066 / 10,682, 22 (+10) | 22,654 / 17,252 | 6,483, 4 | 40,000 / 24,000 | 14,000 |
| Smack | 15,131 / 10,579, 18 (+11) | 24,507 / 17,697 | 6,919, 9 | 44,000 / 26,000 | 20,000 |
| Schooner | 12,352 / 9,436, 18 (+13) | 21,930 / 16,732 | 8,464, 9 | 44,000 / 26,000 | 24,000 |
| Catamaran | 12,894 / 11,978, 17 (+10) | 21,856 / 18,706 | 6,669, 4 | 48,000 / 26,000 | 20,000 |
| Junk | 17,326 / 13,678, 24 (+10) | 24,352 / 19,164 | 9,233, 9 | 52,000 / 30,000 | 24,000 |
| Ketch | 20,410 / 15,630, 21 (+11) | 29,818 / 22,780 | 10,632, 10 | 56,000 / 32,000 | 28,000 |
| Three-master | 21,764 / 17,160, 26 (+13) | 31,228 / 24,366 | 9,168, 9 | 60,000 / 34,000 | 36,000 |

Rules:
- **No new draw calls on deck.** Everything new goes into the boat's existing batches (`B`: always drawn, `D`: near
  only) or into a shader. A boat's draw calls and shadow casters stay at today's numbers. The cabin may use up to 12.
- The caps roughly double each boat with every part fitted. The largest growth (three-master, +29,000 near) costs at
  most 87,000 triangles over three passes, so the worst boat view ends near 1.44 M before the rest of Phase 8; if the
  Phase 8 land work has already taken that room, the caps shrink in proportion and `check` says so before the wave starts.
- Small detail (blocks, hoops, coils, pins, lashings) goes in `D` so the far version and the mirror do not pay for it;
  the far count may grow by at most 40%.
- No per-frame allocations: new ropes go through `makeRopes` segments already budgeted per boat, or are static geometry.
- `check` adds a line to `boat-cost-node.mjs` that fails when a boat passes her cap, and runs `tests/perf/views.mjs`
  on the eight boat views for every branch.

## 8. Keeping the sailing identical

Visual changes only. The following must not change, and no agent in this wave edits them: `ocean.js`; `shipyard.js`
`TIERS` (`tune`, `polar`, `K`, `stats`), `applyTune`, `createSailPlan`; in the `RIG` entries the numbers the sailing
reads (`L`, `beamK`, `keelK`, `cz`, `sprit`, each mast's `z`, `y`, `s`, `sy`, `area`, `clear`), `KETCH.yard`,
`YACHT_TIER`, `JUNK_TIER`; `fleet.js` `catProfile` and `FLEET.cat.off` until proven visual; the helm position
(z = -2.15), the helm camera, boat speeds and pacing. A sail may be drawn bigger only through numbers the sail plan does
not read; if a drawn spar length and a sailing number are the same field, split it into two first (a commit of its own,
traces identical) and then change the drawn one.

After every commit, on the branch:
- `node --import ./tests/zone/on-index.mjs tests/ship/trace.mjs new --no-gust` prints IDENTICAL (the sloop).
- `node tests/ship/tier-trace.mjs <base rev>` shows every tier bit-identical (all the other boats).
- `node tests/yard/polars.mjs` output equals the base revision's, boat by boat.
- `node tests/own/own-clip-node.mjs` and `node tests/deck/deck-clip-node.mjs` pass; also `tests/ship/clip-node.mjs`,
  `tests/ship/small-clip-node.mjs`, `tests/ship/refit-node.mjs`, `tests/fleet/check.mjs`, `tests/cabin/walk.mjs`,
  `tests/cabin/seam.mjs`.
- `node tests/review/boat-cost-node.mjs` within the caps; `tests/perf/views.mjs` within 1.7 M and 400 on the boat views.
- Zero console errors in `tests/review/boat-view.mjs` and `boat-shots.mjs`; new contact sheets beside the old ones.

Things that look visual but are not, found while reading: the deck height table (`G.deck`) is what the crew walks on and
what the clip tests, `boatlooks.js` (`deckY`, `railAt`), `ownership.js` and `parts2.js` measure; the house boxes
(`G.houses`) are also the cabin's walls in `cabins.js` and the camera's cut-out (`SHIP_CUT`); the hull mask
(`hullMaskProfile`) hides the sea inside the hull, so a hull drawn outside it shows water through the planks and a hull
drawn inside it shows a gap at the waterline. Any agent who moves one of these moves the others in the same commit.

## 9. Order of work if only part of it can be done

1. Helm seats (in hand, `helmseats.js`) and cockpit wells: every minute at the helm shows it.
2. The catamaran rebuild.
3. Faired keels and hull character (sheer, sterns, bows), with per-boat palettes: the fleet stops being one hull.
4. Deckhouses and deck furniture.
5. The three-master inside and out (the flagship), then the junk.
6. Cabins: materials and structure for all, then longer plans.
7. Running rigging, fuller gaff sails, ensign staffs, lantern brackets.
8. Wear.

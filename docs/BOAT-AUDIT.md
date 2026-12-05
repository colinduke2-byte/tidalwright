# Boat audit (Phase 5, before the build)

All six boats looked at closely: the helm camera (default and zoomed in), broadside on both sides, both quarters, the
cockpit, the deck aft and forward, the hull from outside at the waterline (bow and stern), aloft and at the masthead,
close-hauled, a beam reach, a run, reefed, at anchor (and the bow at anchor), every upgrade fitted, and at night (outside,
on deck, at the helm). 25 shots per boat, 1280 x 720, noon (11:23) and night (22:33). No game code was changed.

How to repeat: `node --import ./tests/zone/on-index.mjs tests/ship/auditshots.mjs <tier> [scene,...]` writes
`p4shots/boataudit/t<tier>-<scene>.png` (git-ignored); `tests/ship/auditcost.mjs` prints draw calls and triangles per tier,
near and far, plain and fully fitted. The classic three-master (tier 3) is the standard the others are held to.

## What the player sees most (read this first)

1. **At the default helm camera the player is looking at the far version of the boat.** The helm boom is
   78 m x zoom 1.5 x the boat's scale, about 117 m for the sloop, and the boat switches to its far version beyond 64 m
   (`ocean.js` 1915). The measured `far` flag was true at the helm for the sloop, cutter, schooner, three-master and skiff
   (only the dinghy stays near). The far version drops the sheets and all running rigging, the burgee and the whole detail
   batch. So the view the player spends most of the game in shows a boat with no sheets and no small gear, about 120 px
   tall. Its silhouette, sail shape, colour and wake matter more than any close-up item below, and the far version needs
   the most care. Zoomed in (zoom 0.45) the near version shows.
2. **Every boat is tiny in the budget.** Measured with every upgrade: sloop 8.5 k triangles (boat only), cutter 9.3 k,
   schooner 11 k, three-master 18.4 k, dinghy 6.3 k, skiff 5.5 k; the helm sailor alone is 8.0 k. Draw calls for the
   whole boat including the sailor: 11 to 23 in the main pass plus 8 to 18 in the shadow pass (table at the end). Against
   2.5 M triangles and 400 draw calls per view (worst view today about 1.35 M) there is room for roughly ten times the
   detail on the player's boat without new draw calls, as long as it goes into the existing merged batches.
3. **The cutter and the schooner are the sloop scaled up.** Every Bermudan mast is the sloop's mast unit scaled about the
   gooseneck (`unitMatrix`), the cockpit, helm seat and tiller are the sloop's in the sloop's place, and the coachroof is
   the same house. On the water the cutter reads as a big sloop with two red headsails, and the schooner as two sloop
   rigs on one hull. Next to the gaff three-master they look like a lower standard. Phase 5 asks for "the sloop, cutter
   and schooner finished to one standard"; this is the largest gap.
4. **Lowered, furled and reefed sails are flat striped boards.** At anchor every boat shows its lowered sails as a flat
   triangle or slab standing on the boom (three-master, cutter, schooner, skiff, dinghy), and the headsails vanish
   altogether. Reefed sails leave no bunt of cloth along the boom. Seen at every anchorage and in every blow.
5. **The anchor chain is a row of grey bricks.** Box links 0.24 m long and 0.1 m tall (`makeAnchorGear`), the same on the
   3.5 m dinghy as on the 14.6 m three-master, running from the bow in a straight rigid line through the air. The stowed
   anchor on the dinghy and the skiff is the sloop's fisherman anchor, standing up black at the stem head.
6. **Water effects round the hull** (not ship.js; for the water work): the bow wave is an opaque white sheet with a hard
   edge standing off the bow when seen from low down (every tier, `t*-waterline-bow`); a white circular ring on the water
   round the boat while sailing at speed (`t0-night-deck`, `t0-night-helm`, `t3-deck-aft`); spray drawn as large round
   white discs at night (`t0-night`); a hard teal glowing line along the whole waterline at night (`t3-night`).

## Clipping

`node tests/ship/clip.mjs 0,1,2,3,4,5` (full, not --quick, 34 min, 0 errors):

    tier 3 sailing head-Jib x head-Staysail: 2 triangles in 1 cases, worst: stbd tack twa 38 sheet 0.13 off 0.9 reef 0 at (0.47, 3.26, 10.08)
    1 clashes | errors 0

One clash: on the three-master, close-hauled on starboard (38 degrees), with the headsails eased to 0.13 and the jib eased
further, the jib and staysail touch at about 3.3 m up near the bowsprit end. No static clashes and no cabin clashes on any
tier. Tiers 0, 1, 2, 4, 5: none.

Not covered by the clip test, and seen or suspected in the shots:
- The helm sailor is never checked against the hull: `captain` is listed as mounted on `cockpit`, `tiller`, `floor` and
  `thwarts` (clip.mjs MOUNTS), so a foot through the sole or a hip through the seat is not reported. No foot was seen through
  a deck in these shots, but the test cannot prove it. Wanted: a sailor check with a tolerance (soles on the sole within
  2 cm, seat contact allowed, nothing deeper).
- Floating, not clipping: the three-master's ensign at the mizzen peak flies about 1 m off the gaff end with a 6 mm halyard
  that does not show beyond 10 m, so it looks detached in every side and quarter view (`t3-side`, `t3-quarter`,
  `t3-reef`). The dinghy's pennant flies well above the yard's peak with nothing holding it (`t4-anchor`).
- The boarding ladder (`player.js` 151, `ladder(1.25)` at (0.5, 0.78, -3.37) for every tier) is the sloop's: on the cutter
  and the three-master it hangs over the first letters of the name on the transom (`t1-waterline-stern`,
  `t3-waterline-stern`), and its length does not follow the freeboard.

## Shared items (every boat or most), ranked

Costs: triangles in the near version of the player's boat unless stated, and draw calls. "0 draws" means the geometry goes
into a batch that is already drawn (`makeBatch` merges by material); instanced parts cost 1 draw plus 1 shadow draw if
they cast shadows. Detail that is too small to cast a useful shadow goes in the detail batch, which does not cast shadows.

| # | Item | What is wrong today | What to build | Cost |
|---|---|---|---|---|
| S1 | Helm-distance version | The far version is what shows at the default helm view (see 1): no sheets, no halyards, no burgee | A middle level for the player's own boat between 64 m and about 250 m: sheets and halyards kept (thin, 1 px at that range), burgee kept, sail seams, the rail and fittings that make the silhouette; the true far version only beyond that and for other boats | +2 to 5 k tris at helm distance, 0 draws (the ropes mesh stays visible) |
| S2 | Sails | 12 x 8 grid (192 quads a side); leech, foot and luff curves show as straight segments up close; reef points and seams are painted dashes; no tabling, no headboard, no cringles, no battens | 24 x 16 near (12 x 8 kept far); seams and tabling as vertex colour bands; a headboard and clew and tack patches; battens on the sloop and cutter mains; reef ties as short instanced cords hanging from each band | about 1.5 k tris per sail near (three-master: 6 sails, 9 k); reef ties instanced: 1 draw, no shadow |
| S3 | Lowered and furled sails | Flat striped slabs on the booms at anchor; headsails disappear; no gaskets | A furled bundle along each boom (a tapered tube of cloth with folds), gaskets every 0.6 m, a sail cover as an option (customising); headsails furled along the bowsprit or stay; the gaff lowered onto the bundle | 1 to 3 k tris per sail, 0 draws (boom batch) |
| S4 | Reefed sails | No bunt along the boom when reefed; the reefed band looks the same as the cloth above it | The same bundle as S3 sized to the reef, with reef ties tied round it | shares S3 geometry, 0 draws |
| S5 | Anchor and chain | Brick links 0.24 m; one size for all boats; a straight rigid run in the air from the roller; sloop's anchor on the dinghy and the skiff | Link size by tier (8 mm chain look on the sloop, 13 mm on the three-master), real oval links (a 24-triangle torus) near the camera, boxes far; a catenary from the roller that enters the water close to the bow; a rope rode with a short chain on the dinghy and the skiff; a grapnel or folding anchor for them, a stockless or fisherman sized to each big boat | 260 links x 24 = 6 k tris, still 1 instanced draw (replaces today's) |
| S6 | Hull surface | Smooth flat topsides with no planking or seams; hard faceted flats at the stem and forefoot seen low down (`t0-anchor-bow`, `t3-anchor-bow`); a plain flat transom with hard corners; no cutwater or stem band | Double the stations near the bow and stern; plank seams (wood boats) as darker vertex-colour lines; a stem band and a cutwater; a rubbing strake; a shaped transom with a moulding and (flagship) carved trim; the hull far version keeps today's mesh | hull from 5 to 8 k to 30 to 50 k tris, 0 draws |
| S7 | Bulwarks and rails | Inside of the bulwark a flat brown wall on the schooner and three-master; no stanchions, scuppers or waterway | Stanchions every 0.5 m, a waterway, scuppers with a dark opening, a covering board; on the cutter and sloop a toe rail with fairleads | 3 to 6 k tris, 0 draws |
| S8 | Running rigging leads | Jib and staysail sheets end at the rail with no fairlead, block or winch (`t2-deck-fwd`); halyards do not come down the mast to pins or cleats; mainsheet ends in a box on the house | Halyards from masthead sheaves down to cleats or pins (with coils already there); a fairlead block on a track for each headsail sheet, then to a winch or a cleat on the coaming; a proper mainsheet block and traveller; on the gaff rig throat and peak halyard blocks | ropes: about 170 tris each, 20 to 40 more lines; blocks 200 tris each merged: 10 to 20 k total, 0 draws (ropes mesh and detail batch) |
| S9 | Mastheads and spars | Sloop, cutter, schooner: a plain cylinder with a grey band at the top, no sheave box, no light fitting, no spreader end fittings; three-master: trestle trees and crosstrees are flat boards and the mast caps pale boxes (`t3-aloft`) | Sheave box, masthead light on a bracket, VHF or wind vane on the modern rigs; spreader ends with cups; tapered spreaders; on the gaff rig shaped crosstrees, an iron cap with two rings, gaff jaws with parrel beads | about 2 k tris per masthead, 0 draws |
| S10 | Ensign, pennant and burgee | Glow as solid red or yellow rectangles at night (emissive, `t0-night`, `t1-night`); the three-master's ensign and the dinghy's pennant look detached (see Clipping) | Lower the night emissive to a lit-by-the-lantern level; fly the ensign close up at the peak with a visible 12 mm halyard to a block; give the dinghy a short burgee stick at the yard's peak | under 100 tris, 0 draws |
| S11 | Fenders | Hang over the side while sailing on the cutter, schooner and three-master | Show them only at anchor or moored (stowed in a deck box or on the rail under way) | moves them to their own small mesh: +1 draw (+1 shadow), or into the detail batch with a toggle |
| S12 | Navigation lights | The dinghy and skiff have bare red and green spheres on the foredeck; the sloop's are spheres on the cabin side | Lamp housings with screens (red to port, green to starboard), a stern light, a masthead light where there is a mast | 100 to 300 tris, 0 draws |
| S13 | Upgrade parts look | Blue and white plastic ice chest and livewell, yellow crane and a modern sounder sit on the classic wooden boats (`t0-full`, `t1-full-deck`, `t3-full-deck`) | A wooden ice box and a teak-capped livewell on the sloop, cutter, schooner and three-master; keep the plastic ones on the skiff; crane in varnished wood and black iron | per part 300 to 1 k tris, 0 draws |
| S14 | Helm station of the bigger boats | Cutter, schooner and three-master use the sloop's helm seat, tiller and coamings at the sloop's height and place; from outside the helmsman sits above the rail as if on the taffrail (`t1-side`, `t2-side`, `t3-side`); the cockpit is narrow for the hull (`t1-deck-aft`) | A cockpit sized to each hull with seat backs; a wheel on a binnacle and wheel box on the schooner and the three-master with a standing helmsman (needs `player.js`, `crew.js`, camera: the captain group's place is fixed at (0, 0.78, -2.15) on purpose) | wheel and binnacle about 3 k tris, 0 draws |
| S15 | Boarding ladder and name | See Clipping: the ladder covers the name on the cutter and the three-master | Ladder per tier, sized to the freeboard, to one side of the name (`player.js` and the name plate placement in `refitBoatModel`) | 0 |
| S16 | Night lighting | The dinghy's own lantern blows the inside of the boat out to white with bloom (`t4-night`); otherwise night looks good (warm deck pools, lit ports) | Lantern intensity and range by boat size | 0 |

## Per boat, ranked

### Tier 3, the classic three-master (the reference)
The best boat by a distance: raked masts with fidded topmasts, gaff sails that set well on every point of sail, a long
bowsprit with whisker stays and footropes, ratlines, deadeyes and channels, a doghouse and a deckhouse with brass ports,
fife rails with coils, portholes in the hull, turned balusters on the taffrail. Still to bring up to a flagship:
1. Furled sails at anchor are flat striped boards between gaff and boom (`t3-anchor`); headsails vanish (S3).
2. The ensign at the mizzen peak looks detached in every distant view (S10).
3. The anchor chain from the bow (S5, `t3-anchor-bow`).
4. Mastheads: flat crosstrees, box caps, no gaff jaws or parrels visible (S9, `t3-aloft`).
5. The helmsman on a sloop tiller seat, above the rail from outside; a 48 ft flagship wants a wheel and binnacle (S14).
6. Transom: a flat board with the name; the boarding ladder covers the "Ti" (S6, S15, `t3-waterline-stern`).
7. Bulwark inside: plain, no stanchions or waterway (S7, `t3-deck-aft`).
8. Reefed: no bunt (S4, `t3-reef`).
9. Jib x staysail touch close-hauled with the jib eased (clip test, above).
10. Halyards: throat and peak halyards are single lines, no blocks at the mast or on the gaff (S8).
11. Fenders out under way (S11); plastic ice chest and yellow crane on her deck when fitted (S13).
12. Hull: flat facets at the forefoot from low down; no stem band (S6).
Extra detail the budget allows: carved transom and trailboards, belaying pins with hanging coils at every pin, a ship's
bell on a belfry, a skylight with brass bars (exists) plus a second on the saloon, deck prisms, a binnacle, gratings, a
ship's boat on chocks or in davits (also a gameplay hook: the dinghy carried aboard). Budget: 120 to 180 k tris near.

### Tier 0, the sloop (the starter, owned by every player)
Clean and readable; the base every other tier is cut from. The player sees her most in the first hours.
1. At the helm the far version shows: no sheets (S1).
2. Sails: low resolution and painted reef points; no battens; no headboard (S2).
3. Anchor: brick chain (S5, `t0-anchor-bow`); the stub bowsprit is a blunt pale cylinder with no cap or fitting.
4. Furled main at anchor is a flat slab (S3).
5. Jib sheets go to the coaming with no block or winch unless winches are fitted (S8).
6. Hull: flat topsides, faceted bow from low down, a flat transom (S6, `t0-waterline-bow`).
7. Masthead: plain (S9, `t0-aloft`).
8. Sidelights are spheres on the cabin side (S12).
9. Ensign and burgee glow at night (S10, `t0-night`).
10. Plastic ice chest on the cabin top when fitted (S13).
11. No bow pulpit or stern pushpit; the lifelines end in mid-air at the bow.
Extra detail: pulpit and pushpit, a sprayhood option, a teak handrail on the coachroof (exists), cockpit winches with
handles, a compass on the bulkhead, a boathook on the coachroof. Budget: 80 to 120 k tris near.

### Tier 1, the cutter
1. She is the sloop scaled to 9.4 m (point 3 at the top): same mast unit, same single spreader, same coachroof, same
   cockpit, both headsails the same red so the fore triangle reads as one red wall (`t1-side`). A cutter wants its own
   rig: a deeper mast with two sets of spreaders and running backstays, the staysail on a club boom with its own sheet
   horse, the jib on a bowsprit traveller and outhaul, a stout bowsprit with a cranse iron; and its own deck: a doghouse
   or a raised coachroof with deeper ports, wide side decks, a self-draining cockpit with seat backs.
2. Cockpit narrow for her beam; the helmsman above the rail from outside (S14).
3. Boarding ladder over the name (S15, `t1-waterline-stern`).
4. Furled main is a flat triangle; headsails vanish at anchor (S3, `t1-anchor`).
5. Brick chain (S5).
6. Sails, mastheads, sheet leads, hull surface (S2, S9, S8, S6).
7. Fenders out under way (S11); ensign glows at night (S10).
Budget: 100 to 150 k tris near.

### Tier 2, the schooner
1. Two scaled sloop rigs (Bermudan main and a triangular foresail), the sloop's cockpit and long tiller at the stern of a
   13 m hull, an empty expanse of deck between the houses (`t2-deck-aft`, `t2-side`). Next to the gaff three-master she
   looks unfinished. Choose her identity: either a classic gaff schooner (gaff fore and main, a fisherman staysail
   between the mastheads, topmasts; reuses the three-master's gaff code and would be the quickest way to her standard) or
   a staysail schooner (wishbone or a staysail on a boom between the masts). A wheel and a doghouse aft either way.
2. Deck furniture: a skylight, a dorade or two, a main hatch with a grating, a boat on chocks, a capstan or windlass
   worthy of the size.
3. Bulwark inside plain (S7); mastheads plain (S9, `t2-aloft`).
4. Furled sails flat, headsails vanish (S3, `t2-anchor`); brick chain (S5).
5. Sheet leads: headsail sheets to the rail with nothing to lead through (S8, `t2-deck-fwd`).
6. Helm and cockpit (S14); sails, hull surface (S2, S6); fenders (S11).
Budget: 120 to 180 k tris near.

### Tier 4, the dinghy
The best-detailed hull per metre: clinker planking, steamed ribs, knees, thwarts, the daggerboard case, rowlocks.
1. Anchor: the sloop's fisherman anchor and brick chain on a 3.5 m boat (S5, `t4-anchor-bow`, `t4-anchor`) is the
   worst-looking thing on her.
2. Pennant flies above the yard's peak with nothing holding it (S10, `t4-anchor`).
3. Red and green spheres on the foredeck (S12).
4. Lowered lug sail is a flat striped slab between yard and boom (S3).
5. At night her own lantern blows the whole inside out to white (S16, `t4-night`).
6. In daylight the bilge forward of the helm shows a bright white patch (`t4-cockpit`, `t4-full-deck`); probably the
   water-inside-hulls work; check it there before changing anything here.
7. Lug sail resolution and the sheet's lead (S2).
Extra detail: oars stowed on the thwarts when not rowing (rowing is another agent's), a painter coiled at the bow
(exists), a bailer, floorboard edges. Budget: 40 to 60 k tris near.

### Tier 5, the flats skiff
1. Hull: smooth flat-shaded topsides next to the dinghy's clinker; faceted at the bow from low down (`t5-waterline-bow`).
   A skiff wants a crisp chine, a spray rail, a rub rail, and a gelcoat or painted look with a non-skid pattern on the
   casting decks.
2. Anchor: the sloop's anchor black at the stem head and brick chain (S5, `t5-anchor`).
3. Red and green spheres on the foredeck (S12).
4. Furled sail is a flat triangle at anchor (S3).
5. Poling platform: thin grey rods and a plank top; wants welded aluminium tubing with bends at the corners and a
   non-skid top.
6. The boom passes just over the helmsman's hat (`t5-waterline-bow`); within the HEAD_UP rule but tight in the shots.
7. Mast partner is a plain plank; the push pole chocks are boxes.
Extra detail: a console or tiller extension, a cooler-seat with cushion, push pole with a foot and a fork, rod racks on
the inside of the well. Budget: 40 to 60 k tris near.

## Budget and how to spend it

Measured by `tests/ship/auditcost.mjs` (the boat's own meshes and the helm sailor; main-pass draws, then the shadow
draws; the anchor gear and boarding ladder are separate scene objects and not included):

| Tier | Plain, near | Plain, far | Full, near | Full, far |
|---|---|---|---|---|
| 0 sloop | 6.3 k tris (boat) + 8.0 k (sailor) | 4.2 k + 8.0 k | 8.5 k + 8.0 k | 5.9 k + 8.0 k |
| 1 cutter | 15.7 k, 15 + 10 draws | 13.9 k, 13 + 10 | 17.3 k, 15 + 10 | 15.4 k, 13 + 10 |
| 2 schooner | 17.1 k, 17 + 12 | 15.4 k, 15 + 12 | 19.1 k, 17 + 12 | 16.9 k, 15 + 12 |
| 3 three-master | 24.4 k, 23 + 18 | 21.2 k, 21 + 18 | 26.3 k, 23 + 18 | 22.8 k, 21 + 18 |
| 4 dinghy | 13.8 k, 14 + 9 | 13.0 k, 12 + 9 | 14.2 k, 14 + 9 | 13.2 k, 12 + 9 |
| 5 skiff | 12.8 k, 15 + 9 | 12.3 k, 13 + 9 | 13.5 k, 13 + 8 | 12.8 k, 11 + 8 |

(Tiers 1 to 5 include the sailor's 8.0 k. The tier 0 row comes from the game's own counter; its draw calls were not
captured in this run.)

Plan:
- Three levels for the player's boat: near (inside 64 m, everything), helm (64 to about 250 m: silhouette, rail,
  sheets and halyards, sail seams; this is the default sailing view), far (beyond, today's far version). Other players'
  boats and moored boats use helm and far only. Switching levels swaps the visible meshes; it adds no draw calls.
- Put new static detail into the existing batches (hull, detail, rig, boom): 0 new draw calls. Use instancing only where
  one shape repeats many times and the count changes or moves (reef ties, chain links, ratline knots, belaying pins
  if they move with a refit): 1 draw each, and keep them out of the shadow pass.
- Targets, near: three-master 120 to 180 k, schooner 120 to 180 k, cutter 100 to 150 k, sloop 80 to 120 k, dinghy and
  skiff 40 to 60 k; helm level 25 to 45 k for every tier; far stays about today's. Shadow pass: the hull and rig batches
  cast shadows, the detail batch does not; so a near three-master at 180 k adds about 120 k to the shadow pass, about
  300 k in all, inside the 1.15 M of headroom with room for two co-op boats at the helm level (about 45 k each,
  double with shadows).
- Draw calls: no tier should grow by more than 4 (2 instanced meshes, each with a shadow draw); today's worst is 41.
- Every item above lists its own cost. Measure each step with `tests/perf/views.mjs` (with `--query=yard=3full` for the
  three-master) and `tests/ship/auditcost.mjs`.

## Proposed split of the building work

ship.js is shared by every tier, so a split by boat would have three people in the same builders. Split by area instead,
each job owning named functions; `refitBoatModel` is shared and each job edits only its own sections of it.

**Job A: hulls, decks and fittings (every tier).** S6 hull surface (`buildHull`, `buildBigHull`, `buildSmallSkin`,
`makeLines` / station count), S7 bulwarks, S11 fenders, S12 navigation lights, S13 upgrade part looks
(`buildUpgradeParts`), S15 ladder and name (`player.js` 151, name plate in `refitBoatModel`), the skiff's chine and
platform, deck furniture on the schooner and three-master (`buildBigFittings`, `buildBigDetails`, `buildHouse`).
Coordinate with: the water-inside-hulls agent (hull mask and wet line read the hull shape: `hullMaskProfile`,
`HULL_WET`), the customising agent (paint bands and materials in `hullMaterial`), the galley agent (cabins.js and the
flue on the house roof).

**Job B: rig and sails (every tier).** S1 helm-distance level (`ocean.js` far switch and the ropes mesh), S2 sail mesh
and cloth detail (`makeSail`, `shapeSail`, `shapeFour`, `shapeJib`, `shapeQuadSail`), S3 and S4 furled and reefed bundles,
S8 halyards, blocks and sheet leads (`makeLines`/`makeRopes`, `drawExtraRig`, `drawGaffBooms`), S9 mastheads
(`buildMastUnit`, `buildGaffMast`, `buildGaffSpar`), S10 flags, the jib x staysail clash. Then the cutter's and schooner's
own rigs (cutter: double spreaders, runners, club-boomed staysail; schooner: gaff on the three-master's code). The
sailing trace must stay identical for the sloop; the cutter and schooner rig changes change their feel and must be tuned
at the helm (`tests/yard/polars.mjs`, `tests/ship/tier-trace.mjs`). Coordinate with: the rowing and sweeps agent (oars
and sweeps lie near the rails and booms) and crew stations (sail sync).

**Job C: ground tackle, helm stations and the small boats.** S5 anchor and chain per size (`makeAnchorGear` and its
callers), S14 cockpit and wheel for the schooner and three-master (`buildBigFittings` cockpit section, `player.js` /
`crew.js` / camera for the standing helmsman: the most cross-file job), S16 lantern by size, the sailor-vs-boat clip
check (`tests/ship/clip.mjs`), and the dinghy's and skiff's own builders (`buildDinghy`, `buildSkiff`, `buildLug`,
`smallTiller`) apart from their hull skin (Job A).

Water items for the water agent, not part of these jobs: the bow wave's hard-edged white sheet, the ring round the hull
at speed, spray discs at night, the teal waterline line at night.

Order inside each job, by what the player notices: A: S6 (the hull from the helm) before S7 and S13; B: S1 and S3 first
(seen every session), then S2, S9, S8, the cutter and schooner rigs last (they need helm tuning); C: S5 first (small,
every anchorage), then S14 (largest), then the small boats.

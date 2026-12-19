# Boats and upgrades (design, from the player's answers)

Goal: a fleet of very different boats, each good at something, and big boats you can live on: walk-in cabins with
bunks, a galley, a grill, a smoker and more, fitted one upgrade at a time.

## The player's choices
- Many boats, not a fixed 6 to 8, including specialist boats.
- Must-haves: a classic three-masted sailboat of about 48 ft, a catamaran, and a junk-rigged trader.
- Facilities are walk-in cabins you can actually go into, not menu icons.
- Fitting works with slots per boat: bigger boats have more and larger slots.
- Onboard facility groups: living, cooking and food, work and navigation.
- Diving gear on boats stays small: the dive platform and the salvage crane.
- Buy any boat at any time once you can afford it. Own several, keep them at the shipyard (and later the boathouse
  and outposts), switch between them, and refit them in the shipyard.
- Upkeep is light damage only: knocks, groundings and storms wear the hull and sails; repair at a shipyard, an
  outpost or with a repair kit. Boats never sink for good.

## 1. The fleet
Sizes are length on deck. "Slots" lists hull / rig / deck / cabin / work slots. Prices are starting points to tune
in play. Every boat keeps the sloop's feel at its core: the sloop itself stays bit-identical.

| Boat | Size | Price | Crew | Slots | What she is for |
|---|---|---|---|---|---|
| Dinghy (tender) | 3.5 m | 300 | 1 | 1/1/1/0/0 | Row or sail a small lug sail. Fits the mangrove canals, caves and shallow lagoons. Big boats can tow or carry one. |
| Sloop | 7 m | owned | 2 | 2/2/2/1/1 | The starter: easy, quick to turn, a good all-rounder. |
| Flats skiff | 6 m | 2,000 | 2 | 2/1/2/0/2 | Specialist for the flats and reefs: very shallow draught, a poling platform for sight fishing, a quiet hull that spooks fewer fish. |
| Cutter | 9.4 m | 4,500 | 3 | 3/2/3/2/2 | A tough sea boat: handles storms well, points high, a real cabin below. |
| Fishing smack (gaff cutter, built) | 12.2 m | 11,000 | 3 | 3/3/3/2/4 | Specialist for fishing: big hold, wide work deck, pot and net gear, strong rod holders, slow but steady. Built as tier 6: one raked gaff mainsail with a topsail, staysail and jib on a 3.4 m bowsprit; 14 knots of wind (`tests/yard/polars.mjs --tier=6`): 5.9 kn at 45 degrees, 8.9 kn best on a beam reach (schooner 9.5 and 10.8), 180 degree turn in 8.3 s, 14 degrees of heel close-hauled. Mangrove canals: only Heron Run (12.1 m) is wide enough; Firefly Reach is too narrow. |
| Catamaran | 12 m | 20,000 | 4 | 3/2/5/3/2 | Fast on a reach, almost no heel, a huge flat deck, very shallow draught. Great base for diving and parties in co-op. Turns slowly and does not like beating into big seas. Built as tier 8 (`fleet.js`): two planked hulls 4.7 m apart, each with its own cut in the sea, wake and spray, a bridge deck with a deckhouse and cockpit, a trampoline between the bows, a rudder on each hull, a Bermudan mainsail and a jib. 14 knots of wind (`tests/fleet/check.mjs`): 13.2 knots at TWA 90 to 120, 5.0 at 45, 8.1 dead before the wind; 3 degrees of heel close-hauled; 180 degrees in 10 s, the slowest in the fleet; beating into a big sea costs her about 16 % of her speed; she grounds in 0.5 m and each hull touches for itself. Two pairs of sweeps over her outer rails; wider than every mangrove canal. No cabin below. |
| Racing yacht | 12 m | 12,000 | 3 | 3/3/2/1/1 | Specialist for regattas: the fastest boat upwind, tender and twitchy, small hold. Built (`yacht.js`, `tierOf('yacht')`): a long, narrow, low hull with a spoon bow and a long counter, a long lead keel with the rudder on its sternpost, a flush deck with a varnished doghouse, a butterfly skylight, cowl vents and a tiller, a tall Bermudan mainsail on a long boom and a big jib from the stem head. An overlapping genoa fouled the shrouds and spreaders on the shared headsail sheeting, so her jib's clew stops just short of the mast; there is no spinnaker (ship.js has no pole, guy or spinnaker sail yet). `tests/yard/polars.mjs`, 14 knots of wind: 10.5 / 11.4 / 10.9 / 10.1 / 7.8 / 7.5 knots at 45 / 60 / 90 / 120 / 150 / 175 degrees (8 knots of wind: 6.2 / 8.4 / 7.7 / 5.4 / 3.8 / 3.8; 21 knots: 12.4 / 12.9 / 10.8 / 12.1 / 11.2 / 10.9), half a turn in 5.1 s, 90 % of full speed after 8.6 s, 29.5 degrees of heel close-hauled. The fastest boat at 45 degrees in every wind (the schooner 9.5 in 14 knots) and the only one that still makes good way at 38 degrees; the catamaran stays fastest on a reach and the three-master off the wind. Under full sail on a beam reach in 21 knots a strong cat's-paw lays her past the broach angle and she rounds up; her third reef stops it. Two pairs of sweeps; of the mangrove canals she rows Heron Run and Firefly Reach; Eel Cut (7.8 m), the Grandmother spur (7.9 m) and the Still Pool spur (6.5 m) are too narrow for her (she needs 8 m). A small cabin under her flush deck. `tests/fleet/yacht.mjs` checks all of this. |
| Schooner | 13 m | 15,000 | 4 | 4/3/4/3/3 | Two masts, a good all-round voyager with room below. |
| Classic three-master (the player's flagship) | 14.6 m (48 ft) | 38,000 | 4 | 5/4/5/5/4 | A classic three-masted sailboat: beautiful, fast off the wind, and the most cabin space for living aboard: captain's cabin, saloon, galley and crew bunks. The fastest monohull with the wind free (her `polar.free` is 1.4). `tests/yard/polars.mjs --tier=3`, 14 knots of wind: 8.3 / 10.5 / 11.8 / 11.5 / 10.1 / 8.9 knots at 45 / 60 / 90 / 120 / 150 / 175 degrees (8 knots of wind: 3.8 / 6.1 / 8.4 / 8.1 / 5.2 / 4.8; 21 knots: 10.9 / 12.4 / 14.0 / 13.6 / 12.5 / 12.2), half a turn in 8.8 s, 90 % of full speed after 9.7 s, 10.5 degrees of heel close-hauled. The catamaran stays fastest on a reach. |
| Trading junk | 16 m | 26,000 | 4 | 4/3/4/4/5 | Specialist for trade: the biggest hold, battened sails that reef in one pull and are easy for one person, a cargo hatch and derrick. Steady, not fast. Built (junk.js): three unstayed masts, six-panel battened lug sails that reef a panel at a time in about a second and keep 90 / 78 / 64 % of their drive, a hold 7 times the sloop's, a derrick on the mainmast that lifts 2,600 kg without the crane part, a poop cabin, three pairs of sweeps (Heron Run only). 9.2 kn at best in 14 kn of wind, against the schooner's 10.8. |
| Expedition ketch | 15 m | 32,000 | 4 | 5/3/4/4/5 | Specialist for long voyages and research: big water and food stores, a lab bench for the scientist's research jobs, ice-strengthened bow for the far north if we add it. |
| Pearl lugger | 10 m | 6,000 | 2 | 2/2/3/2/3 | Specialist for diving: a low, wide deck close to the water, dive platforms both sides, a quick anchor and a shallow draught for working reefs and pearl beds all day. Built as tier 7 (`fleet.js`): two unstayed pole masts with a standing lug sail on each and a jib on a short bowsprit, a low deckhouse, an air pump, hose, helmet and shell baskets on deck, and a dive platform each side that folds down when she lies still with her sails down (a swimmer climbs aboard from 7 m off). 14 knots of wind: 8.7 knots at TWA 90, 6.1 at 45; 12 degrees of heel; 180 degrees in 5.9 s; she grounds in 0.5 m; her anchor goes down and comes home in half the sloop's time. Two pairs of oars (of the mangrove canals she rows Heron Run). No cabin below. |
| Brigantine (the first ship, built) | 24 m | 60,000 | 2 | 6/5/6/6/6 | The first ship: square sails on her foremast (course, topsail and topgallant on yards that brace round), a gaff main and three headsails on a bowsprit and jib-boom, her deck a deck higher than any boat's. Built (`brig.js`, `tierOf('brig')`): a hold 9 times the sloop's (9,000 kg with the best hold), a 300 litre cask, no sweeps. Slow to windward and slow to turn, fast off the wind: 7.0 kn at 60 degrees, 12.0 on a broad reach and 9.6 on a run in 14 kn of wind, half a turn in 12 s, under 10 degrees of heel. Her ship's boat (`shipsboat.js`) is the dinghy on chocks over her main hatch: at anchor, E on deck by it lowers it alongside with the oars out, you row ashore, and E back alongside hoists it; the save keeps where the ship lies and where the boat is (solo games for now). Below (`cabins.js`): a great cabin under the doghouse with the galley along its starboard side, the hold forward of it with the mainmast through it, and the crew's fo'c'sle beyond the hold's bulkhead. She steers with a wheel, her helmsman standing at it (`helmseats.js`; the barque the same). The tow service comes later. |
| Four-masted barque (the flagship, built) | 55 m | 150,000 | 4 | 8/6/8/10/8 | The flagship: a steel ship with square sails on three masts (a course, double topsails, double topgallants and a royal on each) and a gaff spanker on the jigger, a fore topmast staysail and two jibs on a bowsprit and jib-boom. Built (`barque.js`, `tierOf('barque')`): a sheer that rises 1.5 m to a clipper bow, a counter aft, a hold of 20,000 kg, storm rating 4. Looked at again in Phase 13 (wip/barque, BACKLOG "The four-masted barque, looked at again"): a steel ship's paint (black topsides, a narrow white band along the sheer with painted black ports, a black counter with a gilt scroll under her name), a raised poop and fo'c'sle head with bulkheads, breastrails and ladders, a midship house with two boats on skids over it, capstans, a windlass, wheel and binnacle, fife and pin rails, and deck planks at her own scale; her wake and spray sized for 55 m; square sails furl tight on top of their yards (the brigantine's too); heel tune 1.05 (9.4 degrees close-hauled in 21 knots). All 18 yards are one mesh and all 18 square sails one more (`brig.js` `buildSquareRigs`); far off her sails are drawn through a coarser grid of the same cloth. `tests/fleet/barque.mjs`, 14 kn of wind: 5.8 kn at 60 degrees, 13.7 on a broad reach, 11.5 dead downwind, 18.0 on a broad reach in 21 kn; half a turn in 27.7 s, 90 % of full speed after 48.9 s, 3.3 degrees of heel (7.7 in 21 kn). Too big to lie alongside: she anchors off, and her ship's boat (the dinghy on chocks over the boat's hatch) takes you ashore, as on the brigantine. A harbour tow (`tow.js`): O at her helm within 600 m of a dock head calls a tug for 400 coins, which tows her in to anchor 90 m off the head or out 260 m to open water (solo games). Her own helm camera sits closer and higher than the chase camera every boat has, her whole rig in frame at every zoom; one wheel step in past the nearest zoom at her helm puts the view on her poop, about a man's height over the deck, looking forward (camera.js `deck`). Below: a saloon, and through its door you walk on into the hold and through a doorway into the half deck, round the cargo, the chests and the mast (cabins.js walkForward; tests/cabin/walk-fwd-node.mjs). Not done: radial davits for her boat (it stays on its chocks over the boat's hatch), a standing helmsman (character.js has only the seated pose), plating seams, hawse pipes and scuppers. |
| Reef outrigger (far coral chain, built) | 7.5 m | 3,500 | 2 | 2/0/1/0/1 | The far coral chain's sailing canoe (Phase 12, `outrigger.js`, tier 14, `regionYard: 'coral'`): a slim hull with one float to port on two long booms, a small platform, one low wide sprit sail and a steering paddle. Sold only at the Brightwater canoe shed. Takes two (`carries: 2`), floats in 0.3 m, very fast on a reach in flat water, points poorly, wet and slow in a head sea; she can be paddled. The float is drawn only: no float term in ocean.js, so no righting moment (Colin's decision). Fits White arch and Shell passage. |
| Fjord boat (cold north, built) | 8.5 m | 4,800 | 3 | 2/0/1/0/2 | The cold north's open boat (Phase 13, `fjordboat.js`, tier 15, `tierOf('fjordboat')`, `regionYard: 'north'`): double-ended and clinker built, nine lapped strakes a side with a red sheer strake, a high sheer sweeping up to a curled stem and sternpost, a lidded fish well amidships, an arched cuddy forward, one square sail on a yard and a side rudder on the starboard quarter, three pairs of oars on tholes. Sold only at the Ravenhithe boat shed; takes four (`carries: 4`); she may leave the region. Existing `tune` keys only (the trace is IDENTICAL): ocean.js sheets her like a lug and `quad.square` in fjordboat.js braces the drawn yard. 14 knots of wind (`tests/yard/polars.mjs --tier=15`): 9.7 kn on a beam reach, 6.2 at 60 degrees true, in irons at 45, best to windward at 63 to 65 degrees; half a turn in 5.6 s; 9 degrees of heel at 65 degrees. Rowed she makes about 1.9 knots in still air (1.4 in the pack ice's lead). The town boats of Ravenhithe are four of her (regions/north/boats.js). |

The current three-masted schooner (17 m) becomes the classic three-master, brought down to about 48 ft and given a
more classic look (raked masts, a long bowsprit, a deckhouse with portholes and a doghouse aft).
Player's decision: she gets her own feel at the helm. The rebuild may change her handling (shorter hull, gaff rig,
raked masts), tuned and tested at the helm; the sloop's trace stays identical. Building it needs four-sided gaff
sails, tilted mast frames and a shroud clearance that allows for rake (notes from the water and ship agent).

Built (tier 3 in `ship.js`, `RIG[3]` with `gaff: true`; `TIERS[3]` in `shipyard.js`): 14.6 m on deck, three raked
masts with fidded topmasts, four-sided gaff sails that reef on true bands, a 3.5 m bowsprit with bobstay, dolphin
striker, whiskers and footropes, a doghouse aft, a deckhouse with brass portholes and a skylight, hull portholes.
Every gaff mast is drawn in its own raked frame with its own shroud clearance and swing stop; `ocean.js` and the
sloop are untouched. Her feel is set by `tune` and by `polar`, a drive factor by apparent wind angle. Measured by
`tests/yard/polars.mjs --tier=3` in 14 knots of wind: 8.3 / 10.5 / 11.7 / 11.4 / 9.6 / 8.8 knots at 45 / 60 / 90 /
120 / 150 / 175 degrees off the wind, half a turn in 8.8 s, 90 % of full speed after 10.3 s, 16 degrees of heel
close-hauled. The schooner still beats her to windward at 45 degrees (9.5 knots) and in light air close-hauled; from a beam reach to a run she is the fastest boat.
Four-sided sails go through `shapeSail` with its last argument, the peak (B is then the throat): rows parallel to the
foot up to the reef bands, a straight laced head; a lug sail uses the same call (`tests/ship/four-sail.mjs` checks both).
Before the rebuild (the 17 m three-masted schooner), same test: 10.7 / 11.5 / 11.8 / 11.2 / 8.6 / 7.6 knots, half a turn
in 9.2 s, 90 % of full speed after 12.7 s, 14.7 degrees of heel. `tests/ship/tier-trace.mjs <rev>` shows every other
tier's trace bit-identical. Gaff topsails are left for a rig upgrade.

Regattas (not built yet, a note for `events.js`): a regatta fits as one more kind in `KINDS`, scheduled from the day count like the Gullhaven fishing contest (announced the day before, run from a harbour, the result told after) so every co-op player sees the same race. Its course would be a short list of marks round existing islands and fishing spots, timed from a start line by the game clock. Results by elapsed time with a handicap from each boat's `TIERS[t].stats.speed`, so the sloop or the schooner can still win on corrected time and the racing yacht wins most often boat for boat, mostly on the windward legs. Events never touch sailing physics, so the race needs no change to `ocean.js`.


## 1b. Scale (player's direction: 10 to 12 high-quality boats, if not more, with lots of upgrades and customising)
The core fleet is the 12 boats in the table above: dinghy, sloop, flats skiff, cutter, pearl lugger, fishing smack,
schooner, catamaran, racing yacht, classic three-master, junk-rigged trader and expedition ketch. Each has a clear
job and a different feel at the helm, and each is finished to the quality bar below. More can follow after the 12
are done, one at a time and only if each meets the same bar: candidates are a brigantine, a gaff cutter or Bermuda
yawl, a felucca or outrigger canoe for the warm cays, a houseboat for the mangroves, a steam tug for salvage, a sail
training ship as the late dream boat, and wrecks salvaged and restored at the dry dock.

Customising, beyond the current paint, sail colour, pattern, figurehead, ensign and name:
- Hull: paint per band (topsides, sheer stripe, boot top, bottom), varnished wood or painted, gold leaf trim and
  scrollwork, nameboard style and lettering, portholes (brass or painted), rubbing strake, transom carving.
- Deck: teak, painted or bare planking; deckhouse style and colour; brass or bronze fittings; rail style (wood
  bulwark, rope, stanchions); hatches and skylights; deck boxes; awnings and dodgers.
- Rig: mast and spar finish, sail cloth (canvas, tanbark, modern white), sail emblems and numbers, rope colours,
  flags and signal flags, pennants, a burgee for each island where your reputation is high.
- Lights: lantern style and colour, string lights for the deck, cabin glow.
- Cabins: furniture style, rugs, lamps, pictures and charts on the walls, trophies and finds on shelves, the bunk
  quilt; set out like a room you live in.
- Crew touches: the pet's bed, the ship's bell, the wheel or tiller style.
Upgrades grow in tiers: basic, good and best for every part, plus rare parts found in wrecks or earned from
contests and reputation, so there is always something to save up for. Every part and every look is shown on the
boat, never just a number.

Quality bar (player's rule): every boat and every part must be excellent, no filler. A boat is added only when it is
finished to the standard of the best boat in the game: its own crisp model with real detail, sails that set and trim
properly, its own handling tuned and tested at the helm, cabins and deck gear fitted to it, nothing clipping (the
clip test passes for it with every part and look), a good far version, and inside the performance budget. Every
customising option must look good on every boat it fits. Fewer, excellent boats beat many average ones: if a boat is
not ready, it waits for the next demo.

## 1d. Part tiers and first customising (built, Phase 5)

Twelve of the fifteen parts come in three tiers: basic, good and best. Each tier is a different thing to see on the
boat (`ship.js` `buildPartTiers`, `buildRudderTier`) and does more (`shipyard.js` `UPGRADES`, `applyTune` and the tables
beside `BIG_KG`). A tier costs about three times the one before (`docs/PROGRESSION.md`). The basic and good tiers that
existed before keep their names, prices and effects, so old saves are unchanged.

| Part | Basic | Good | Best | What you see |
|---|---|---|---|---|
| Keel and ballast | Lead ballast 600 | Deep keel 1,800 | Bulb keel 5,400 | Lead shoe, a longer and deeper fin, then a faired lead bulb at its foot |
| Rudder | Balanced 400 | Racing 1,200 | Deep spade 3,600 | A wider blade, an end plate and bronze straps, then a fuller blade with a wide bronze end plate and a tiller extension |
| Bottom sheathing | Copper 1,500 | Yellow metal 4,500 | Bronze bottom 12,000 | Plated metal in place of the bottom paint: red copper, bright brass, dark polished bronze |
| Winches | Two-speed 500 | Self-tailing 2,000 | Bronze self-tailing 6,000 | Larger drums each tier, self-tailing jaws and handles; the best are bronze, with a second pair aft |
| Wind vane | Wind vane 1,400 | Vane and course keeper 4,200 | (two tiers) | A brass binnacle on the tower, a counterweight and a banded vane |
| Sounder | Depth sounder 900 | Fish finder 2,600 | Scanning sonar 7,800 | A hooded screen, then a second screen and a scanning head under the hull |
| Rod holders | Two 450 | Four 1,100 | Four with outriggers 3,300 | Bamboo outriggers swung out from the quarters |
| Livewell | 800 | Large 2,400 | Teak 7,200 | A longer tank with an aerator pipe, then a teak-clad tank in bronze bands with a hand pump |
| Ice chest | 700 | Zinc-lined 2,100 | Cold store 6,300 | A longer chest with brass latches and rope handles, then a teak-clad chest with bronze straps and two lids |
| Dive platform | 600 | Teak 1,800 | With lamp 5,400 | A teak grating and hand rail, then a longer ladder and a dive lamp under the boards |
| Deck lanterns | 500 | Brass 1,500 | Great bronze 4,500 | Brass lanterns on every mast, then big bronze ones with tall glasses |
| Signal gun | Brass gun 350 | Long gun 1,000 | Bronze cannon 3,000 | A longer brass barrel on a pedestal, then a heavy bronze gun with reinforcing rings |
| Crow's nest | 1,600 | Railed 4,800 | Great top 12,000 | A taller tub with a guard rail, then a brass-bound top on braces with a spyglass |

The salvage crane and the bunk stay one of a kind: nothing in the game uses a stronger crane yet, and the walk-in cabins
replace the bunk. They get tiers when they have something real to do.

Customising (Paint tab, `shipyard.js` `LOOKS` and `LOOK_GROUPS`). A colour or a cloth is paid for once and is then free
on every boat you own.
- Hull, a colour per band: topsides (200), sheer stripe and trim (120), boot top (120), bottom (120).
- Topsides finish (800): painted, varnished mahogany, varnished teak or oiled pine. Varnish shows the wood and its
  planking in place of the topsides paint; the paint is kept and comes back with "Painted".
- Sail cloth (600): canvas, tanbark or modern white, on every sail. A sail colour (300) dyes any cloth; the pattern
  (250) is unchanged.
- Rope (150): manila, tarred hemp, white cotton, navy, red or green, on the sheets, falls and coils.
- Bottom sheathing hides the bottom paint while it is fitted; the Paint tab says so.

All of these work by name on any hull: the hull builders mark their own planks through `hullFlag` (`'top'` and
`'bottom'`), so a new hull gets varnish and sheathing by calling it for its plank rows.

## 1e. Working parts (built, fleet wave 2)

Six more parts make a boat more useful (`parts2.js`, registered into `shipyard.js` `UPGRADES` and `KIND_OF` with small
hooks). Each is drawn on the boat at every level (`parts2.js` `buildParts2`, called from `ship.js` `refitBoatModel`) and
each does one plain thing in a system that already existed. A level costs about three times the one before. They do not
earn money by themselves: they make fishing, potting and long passages easier, so they are things to save up for.

| Part (slot) | Basic | Good | Best | Rare (not for sale) | What it does | What you see |
|---|---|---|---|---|---|---|
| Fighting chair (deck) | 900 | Padded 2,700 | Teak 8,100 | Contest fighting chair: won at the Gullhaven fishing contest | A fish of 8 kg or more tires in 80%, 70%, 60% (rare 50%) of the time while you fight it from your own boat (`fishing.js` multiplies `F.tire`) | A swivel chair on a pedestal in the cockpit, then padded with arm rests, then teak and bronze with a harness and rod rack; the rare one in gilt bronze |
| Pot hauler (deck) | Pot davit 500 | Geared 1,500 | Bronze 4,500 | | A pot buoy can be hauled from 11, 15, 20 m in place of 7 (`activities.js` pot reach) | A post and sheave on the starboard rail with the pot line, then a drum and crank, then a bronze drum on a long arm and a spare pot on deck |
| Storm sails and reefing gear (rig) | Storm jib 800 | And trysail 2,400 | Storm locker 7,200 | | The gale overpowers her 1.5, 3, 4.5 m/s of wind later, and breaking seas knock her 10%, 20%, 30% less (`ocean.js` tune `gale` and `knock`) | An orange sail bag in chocks, then a second bag, then both on a teak locker |
| Chart table and barometer (cabin) | Barometer 600 | And ship's clock 1,800 | And storm glass 5,400 | Admiral's weather station: lies beside the marine chronometer in the submarine wreck | A line in the boat HUD reads the weather where she lies 3, 6, 12 (rare 24) hours ahead; the best names the wind it brings (`weather.js` `at`) | Brass instruments on a teak board on the aft face of the house (on the pearl lugger, the fore face) |
| Bait tank (work) | Bait tub 450 | Tank and chum 1,350 | Teak tank 4,000 | | Bites come 12%, 20%, 28% sooner while she lies at anchor or drifts (`boat.biteQuiet`, on top of the skiff's quiet hull) | A tub with a lid, then a blue tank with an aerator pipe, then teak-clad with bronze bands and a pump |
| Water casks (work) | One cask 300 | Two casks 900 | Casks and stores 2,700 | | 15, 35, 60 litres more fresh water aboard in Survival (`modes.js` `caskExtra`) | Casks in chocks, then a rack of two, then two big casks and a stores barrel |

Which boats take them. Each part names its boats in `parts2.js` `PARTS2[k].boats` (a list of ids, not `RIG[tier].parts`),
so a new boat gets a part by adding her id once the part has a place on her and passes `tests/ship/clip.mjs`.

| Part | Sloop | Cutter | Schooner | Three-master | Smack | Pearl lugger | Catamaran | Dinghy, skiff |
|---|---|---|---|---|---|---|---|---|
| Fighting chair | no (small cockpit) | yes | yes | yes | yes | no (open cockpit) | yes | no |
| Pot hauler | yes | yes | yes | yes | yes | yes | yes | no |
| Storm sails | no (no room on deck) | yes | yes | yes | yes | yes | yes | no |
| Chart table | yes | yes | yes | yes | yes | yes | yes | no |
| Bait tank | yes | yes | yes | yes | yes | yes | yes | no |
| Water casks | no (no room on deck) | yes | yes | yes | yes | yes | yes | no |

The yacht, the junk and the ketch are fitted after they are built. A rare part goes to the shipyard's storage when it is
found or won (once, `state.g.parts2.rare`) and is fitted in the Fitting tab for the usual labour. Each part takes a slot
of its kind, so a boat still has to choose. All six at their best on one boat cost 46,100 coins (basic 3,550, good
10,650, best 31,900).

## 1c. Crew (player's pick)
Hired hands, including people you rescue, sail with you: they trim the sails, keep lookout and take the helm, so the
big boats work when you sail alone. Bigger boats need more crew to sail at their best; crew sleep in the bunks.

## 2. Slots
Each boat has five kinds of slot. A part fits only a slot of its kind and size (small, medium, large); bigger boats
have more and bigger slots. Parts move between your boats at the shipyard (refit costs a little labour), so buying a
new boat does not throw your upgrades away.

The yard's slot meter shows, for each kind, only as many slots as there are parts of that kind made for the boat
(shipyard.js `slotShown`, Phase 14 B2-08): the brig and the barque have more slots than parts yet, and the empty pips
never filled. Fitting still counts the boat's real slots, so ship-only parts added later show their slots at once.

- Hull: keel and ballast, rudder, copper bottom, bilge pump, ice-strengthened bow, fenders.
- Rig: sail cloth, extra sails (topsails, staysails, spinnaker, gennaker), winches, self-tailing winches, roller
  reefing, wind vane steering.
- Deck: rod holders, crow's nest, deck lanterns, signal gun, dive platform, salvage crane, davits for a dinghy, pot
  hauler, net drum, poling platform (skiff), grill on the rail, drying lines, rain catcher, deck chairs and awning.
- Cabin (walk-in rooms below or in a deckhouse; see section 3).
- Work: fish finder and depth sounder, chart table, workbench, tackle station, livewell tanks, ice chest, cargo
  hatch and derrick, lab bench, water cask, larder.

### Walking round what is fitted (Phase 14)
Every part that stands on the walked deck is walked round, not through: partboxes.js measures the built model (the parts'
own tagged geometry: the fighting chair, the storm sail locker, the bait tank, the water casks, the sea anchor, the log
line, the hold's casks, the livewell, the ice chest, and the ketch's own stores chests) and gives crew.js a box for each,
with a hand's room round it. A part near the rail closes the gap outboard of it. The boxes never close the way: with them
the walker must still reach as far aft and forward as on the bare deck and lose no more than 0.6 m2 of it, and a box that
would break that is left out (a fit-out that fills both side decks at one place; tests/deck/partboxes-node.mjs lists
them per boat). The catamaran's deck record carries her hull decks (`deck.hulls`: from each hull's inner edge outboard
you stand 0.3 m higher, on that hull's own deck, with a short step up), and her hull cabin trunks, the crossbeam and its
chocks are boxes.

## 3. Walk-in cabins
Cabin rooms are real spaces: go below with E at the hatch, walk around, use what is fitted. Each room takes one
cabin slot (large rooms take a large slot). The view moves to a cosy inside camera with the sea moving past the
portholes and the boat still rolling.

Living
- Bunk: sleep aboard (saves the game). Rest for the optional survival mode.
- Crew bunks: co-op friends can sleep aboard too; more bunks means more crew can rest.
- Captain's cabin (large): a big bed, a sea chest for storage, your trophies and finds on a shelf, a map on the wall.
- Saloon: a table to eat at (a small extra buff from a meal eaten sitting down), the logbook and music disc player.
- Head and shower: wash after a dive, a small rest bonus.

Cooking and food
- Galley stove: cook recipes at sea (see docs/COOKING-TRADE.md). Upgrades: a bigger stove for more dishes at once.
- Grill on the rail (deck slot): quick grilled fish for a buff while sailing.
- Smoker: smoke fish and meat aboard; smoked goods keep for weeks and sell well far away.
- Salting barrel and drying lines: other ways to preserve the catch.
- Ice chest and large ice room: slow spoiling in the hold.
- Livewell tanks (small, medium, large): keep fish alive for live orders, live bait and the aquarium.
- Larder and water cask: carry food and water for long voyages (survival mode).

Built so far (`galley.js`, `cabins.js`; cooking itself is Phase 6, so these are fittings and E says what each is for):
- Galley (cutter, schooner, three-master): lockers, a sink with a brass tap, a two-burner stove with a kettle and a pot, pans on the
  wall, a lamp over the sink. The sloop's cuddy has no room for one; the dinghy and the skiff have no cabin.
- Grill on the stern rail of every keelboat, smoker on the port side deck of the schooner and the three-master.
- Livewell (the work part): fish under 3 kg landed at the boat go into the hold alive while the tank has room (sloop 3, cutter 4,
  schooner 6, three-master 8). They do not spoil, sell for a fifth more at the market, show as alive in the bag and in the sale list,
  and can be released from the bag screen like any fish. On the schooner and the three-master the tank is a real glass-fronted tank
  below deck with the live fish swimming in it.
- Ice chest (the work part): the hold's fish lose their value half as fast (the freshness model already existed). The schooner has a
  built-in chest below, the three-master a tall ice room with a heavy door. Both are fittings of the same part, not a second effect.

Work and navigation
- Chart table: plot courses and waypoints, store charts, see the tide and weather forecast.
- Workbench: make lures and repair kits, fix light damage at sea.
- Tackle station: a rod rack and lure board; swap tackle quickly.
- Lab bench (expedition ketch, large boats): study samples and photos for the scientist's research jobs.
- Lamp locker: dive lights and lanterns charged and ready.

## 4. Buying, owning and switching boats
- The shipyard sells every boat from the start; you buy what you can afford. A second-hand list at the Gullhaven
  slip offers cheaper used boats with some damage and odd fittings.
- Owned boats wait at the shipyard. Later they can be kept at the boathouse at home and at docks you build at
  outposts; you switch boats wherever one is kept.
- Your gear (rods, spears, lures, the bag) comes with you; the hold's cargo stays on the boat it is in.
- Each boat has its own name, paint, sails, figurehead and flag.
- Selling a boat returns about half its price plus the value of its fitted parts.

## 5. Light damage and repair
- Hull wear from groundings, hitting rocks and docks hard, and storm knockdowns; sail wear from sailing over-pressed
  in strong wind without reefing.
- Effects are gentle: a damaged hull is slower and takes a little water (the bilge pump handles it); torn sails give
  less drive. Never sinking: at worst the boat is towed home for a fee.
- Repair at a shipyard (best, costs coins), at an outpost (costs materials) or with a repair kit from the workbench.
- Built (Phase 5, `damage.js` and `damage-rules.js`): a touch on rock, reef or the quay at 2.9 knots or more scuffs the hull (from 3.9 knots
  it also springs a slow leak); a breaking wave that knocks her down chafes the sails and frays a sheet; scraping another boat wears the
  hull. A leak fills the bilge (up to 8% slower, never more); hold Q to pump. A frayed sheet trims at up to half speed. Hull scuffs and a
  torn, chafed sail are drawn on whatever boat is shown. Kits at the chandlery in Gullhaven and the market's Kits tab: hull patch
  (45 coins), sail palm and twine (35), rope and twine (20); Shift+Q fits one in 2.6 seconds. The shipwright's full repair clears
  everything. Saved in `g.dmg`. Co-op: the host's damage is what guests see (`w.dmg`), and a guest can pump and fit a kit to it.
  Not drawn: the frayed sheet and the bilge water (shown in the readout only).
- The boathouse dry dock at home (Phase 5 building) repairs, repaints and refits for less.

## 6. Where it goes in the roadmap
- Phase 5: the dinghy and the flats skiff; the sloop, cutter and schooner finished to one standard, each tuned at the
  helm; the three-master resized to a classic 48 ft with a gaff rig; slots and moving parts between boats; upgrade
  tiers (basic, good, best) for the 15 current upgrades; walk-in cabins with the living and cooking rooms; light
  damage and repair kits; owning several boats; first customising (hull paint per band, varnish or paint, sail cloth
  and colour, rope colours).
- Phase 6: the pearl lugger, the fishing smack and the catamaran; deck customising (teak, painted or bare, rail
  style, fittings, hatches, awnings), lights (lantern style, deck string lights, cabin glow) and furnishing the
  cabins; the boathouse dry dock.
- Phase 7: the racing yacht, the junk-rigged trader and the expedition ketch with their work rooms (cargo hatch and
  derrick, lab bench, chart table); rare parts from wrecks, contests and reputation; second-hand boats; keeping boats
  at outposts.
- Phase 8: the finishing pass: carving, gold leaf and scrollwork, nameboards and lettering, sail emblems and numbers,
  signal flags and island burgees, the ship's bell, wheel and tiller styles, the pet's bed; every option checked on
  every boat it fits; all 12 boats compared side by side and brought up to the best one.
- After Phase 8: more boats from the candidates in section 1b, one at a time.

## 7. The boat in a seaway (rough water, surfing, head seas, cat's-paws)

Built in `ocean.js` (createSeaway, rideSeaway, seaPush, feelGust) and `gusts.js`. Checks: `node tests/ship/seaway-check.mjs`
(limits, every boat size), `node tests/ship/seaway.mjs new` (before / after table), `tests/ship/seaway-paws.mjs` (frames).

- **Riding the waves.** From sea state 1.0 up (fully at 1.4) heave, pitch and roll come from the plane fitted to the real wave
  heights on her own waterline (five stations, both sides). In a fair-weather sea (wave 1) nothing of it runs.
- **Surfing and head seas.** Down the face of a following sea she gains way and the drag wall past hull speed eases; a face
  rising at the bow checks her. The push builds over about a second (her weight and the water she carries), and a check builds
  and fades at 3/s, so a short steep sea is a surge, not a jolt. Storm, running, top speed against the same leg with no wave
  push: sloop 6.26 > 7.71 m/s (+23%), classic three-master 7.72 > 8.59 (+11%), dinghy 4.73 > 7.09 (+50%), flats skiff
  5.83 > 7.44 (+28%). Storm, close-hauled, mean speed: sloop 5.01 > 4.75 (-5%), cutter -5%, schooner -4%, three-master -5%,
  dinghy -7%, skiff -5%.
- **Light hulls on a face (SURF.planeMax).** The wall past hull speed eases by `plane` x her acc tune while she is carried,
  so a light hull surfs harder than a heavy one; but never by more than 90% (`planeMax`). Without that cap the dinghy
  (acc 1.5) lost more drag on a face than the wall gave her and ran away down every storm sea: +80% top speed, 4.7 > 8.5 m/s
  (16.5 kn on a 3.5 m lug boat). With it she tops out at 7.1 m/s, about 14 kn for a few seconds on the face of a 3 m storm
  sea, which is what a light dinghy surfing does; the same 60% runaway limit as every other boat holds, so no boat has a
  limit of her own. Tiers 0-3 are under the cap (0.72 x acc of 1 or less): their numbers and the trace are unchanged.
- **Comfort (head seas).** The first version checked the sloop at up to 3.4 m/s^2 in a breezy head sea and by more than
  1 m/s^2 for 20% of the time in a storm. Now: breezy at most 0.9 m/s^2 (never over 1), storm over 1 m/s^2 5% of the time; the
  hardest storm check (3.2 m/s^2) is a knockdown, which the old boat had too. Sloop pitch acceleration rms, old fair-weather ride
  > now: breezy 34 > 24 deg/s^2, storm 65 > 47. Pitch rms breezy 3.6 > 2.3 deg, storm 6.8 > 4.5 deg.
- **Cat's-paws (gusts you can see coming).** One field (gusts.js) is read by the boat and drawn on the water as darker, ruffled
  patches with a ragged edge, moving downwind; the water's outline is warped by up to 25 m for the look only. A paw adds up to
  32% wind at full strength (strength from the wind: about 0.8 in a fair breeze of 7 m/s, 0 in a flat calm). Breezy beam reach,
  extra heel in the paws against the same moment with none (450 s legs): sloop +6.7 deg, cutter +4.5, schooner +4.6,
  three-master +3.0, dinghy +3.6, flats skiff +3.9; correlation of that heel with the drawn field 0.93 to 0.99. (At 300 s the
  skiff's track crossed no paw stronger than +15%, so the leg is now 450 s for every boat.)
- **The sailing-feel trace and the paws.** `node tests/ship/trace.mjs new --no-gust` is bit for bit IDENTICAL to the old boat.
  Plain `trace.mjs new` (the fair breeze's own paws on) differs on purpose. Sloop, 150 s script, against the old trace:
  manual sheet: strongest paw felt +2% wind, max difference heel 0.019 rad, speed 0.09 m/s, heading 0.041 rad, end position 1.8 m;
  auto trim: paw +20%, heel 0.053 rad, speed 0.64 m/s, heading 0.145 rad, end 8.9 m, mean speed 3.005 > 3.000 m/s;
  upgraded sails: paw +24%, heel 0.139 rad, speed 0.55 m/s, heading 0.000 rad, end 1.1 m, mean speed 4.019 > 4.082 m/s,
  mean heel 0.179 > 0.193 rad. (`node tests/ship/seaway-check.mjs calm` prints these.)

## 8. Boarding

Every boat is boarded from the water without passing through her (ladders.js). Ladders have rungs 0.3 m apart and are 0.42 m
wide; on the way up the hands go hand over hand on the rungs, then onto the grab handles or stanchions. Her rail's lowest height over her middle half
decides: over 0.6 m she gets a ladder, under it a swimmer rolls in over her gunwale. The plan is worked out from her built model
each time she is fitted (shipyard.js apply), so parts that change her shape change it too.

| Boat | Rail | Boarding |
|---|---|---|
| Sloop | 0.70 m | a stainless swim ladder on the transom where her old wooden one hung |
| Cutter, schooner, classic, ketch, yacht | 0.73 to 1.20 m | a stainless swim ladder on the transom, near the port side of her name and clear of her rods and stern gear; with a dive platform fitted it climbs from the platform's boards |
| Catamaran | 1.03 m | a stainless swim ladder on her port hull's stern |
| Smack, lugger, junk | 0.84 to 1.14 m | a rope ladder each side: two ropes hooked over her rail, wooden rungs, lying against her side |
| Brigantine | 2.26 m | a pilot ladder each side: wooden steps on side ropes, two steel stanchions at the rail and a short steel ladder down the inside of her bulwark |
| Barque | 3.78 m | one pilot ladder to port at z about 23.9 (the gangway, beside her ship's boat), with a long spreader every ninth step, the stanchions and the inside ladder; you come aboard on deck there |
| Dinghy, skiff, fjord boat | 0.41 to 0.65 m | no ladder: rolled into amidships |
| Outrigger | 0.56 m | no ladder: rolled into from starboard (her float is to port) |

A swimmer within a short swim (9 m) of a ladder is offered "E board the boat"; the character swims along her to it, climbs it,
steps over the rail and walks to the helm (from the barque's ladder, aboard on deck at its head). On deck by a ladder's head,
"E climb down the ladder" takes you down into the water. Where her rail or gear stands in the way of the plain jump over the side,
the jump goes up onto the rail first. Every route is in boat space, so it rides her heel, pitch and heave, and the body leans with
her on the ladder. tests/boats/ladders-node.mjs checks every boat bare and fully fitted, heeled and pitched.

## Open questions for later
- Exact prices, speeds and slot counts are tuned in play.
- How detailed cabin interiors get (one style per boat, or styles you choose).

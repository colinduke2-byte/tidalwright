# Pet names, boat names and harbour board notices, corrected

Checked against `shipyard.js`, `missions.js`, `town.js`, `birds.js`, the species files, `/home/user/tw-pet` (read only), `docs/WRITING.md` and the other drafts in `docs/drafts/`.

## 1. Pet names

The pet branch (`/home/user/tw-pet`, commit `957ba9c`, "Add the ship's pet"): a cat or a parrot bought at the market for 40 coins. The pet gets no default name. The name box says "A short name" and "Up to 14 letters" (`pet.js:33,643`). `cleanName` keeps letters, digits, spaces, apostrophes and hyphens, at most 14 characters (`NAME_MAX`, `pet.js:33,45-46`), and the first letter is made a capital. A pet with no name is called "the ship's cat" or "the ship's parrot" (`pet.js:583`). Cat coats: ginger, grey tabby, black and white. Parrot coats: green, red and blue (`pet-model.js:20-23`).

Names the pet branch already uses (only in its tests and screenshots, never as a default): Biscuit and Pepper for a cat, Polly and Captain for a parrot (`tests/pet/pet.mjs:27-31,99,234`, `tests/pet/shots.mjs:34`). These are fixtures, not shipped names, but keep the draft away from the mix-up.

All 40 draft names fit the length and character rules (the longest, Porridge and Pennant, are 8 and 7). Changes, all for clashes:

| Draft | Now | Why |
|---|---|---|
| Pepper (parrot) | Nutmeg | The pet branch tests use Pepper for a cat. |
| Pip (parrot) | Wisp | Pip is the batfish guide animal (`guides.js:44-58`, NAMES.md). |
| Lime (parrot) | Olive | Lime is an ingredient in the recipes draft. |
| Reef (parrot) | Tuft | "Reef" is a zone, a place word and the home reef; a pet called Reef reads as a place in a toast. |
| Brine (cat) | Kipper | Brine Falls and the Brine crystal (65 coins, `catch.js:177`) are in the game. |

Kept with a note: Biscuit (the pet branch's own test cat; also the ship's biscuit in the recipes draft; the word is not a game item name today, so it is fine); Ginger (a cat coat is called ginger; this is a parrot, so no clash); Cork and Clove and Plum and Pea and Bean (food or material words, not item names today; the beachcombing draft has "Cork net float" as a find, which does not clash with the name Cork); Finch (a bird name, but no finch is in `birds.js`); Squall, Gust, Hush (weather words, fine for a parrot). Dusk is a time-of-day word the species files use (`time: 'dusk'`); fine.

### Cat (20)
Biscuit, Soot, Button, Smudge, Bristle, Patch, Crumb, Kipper, Moth, Peg, Ash, Flake, Stripe, Midge, Fleck, Twine, Porridge, Scuff, Dusk, Spool

### Parrot (20)
Squall, Nutmeg, Wisp, Olive, Moss, Rusk, Pea, Cork, Bean, Sprig, Pennant, Finch, Clove, Ginger, Sunny, Hush, Gust, Tuft, Stitch, Plum

No name equals a character (Gullhaven folk, tellers, rescued crew, Tavari), an animal guide (Bruno, Inka, Pip, Old Barnacle), a boat in the boats list below or a ship, or an item. Near-twins checked: Peg and Pip (gone), Moth and Moss (a cat and a parrot, different animals, kept), Pea and Peg (kept).

## 2. Boat names

Rules from the code. The shipyard cleans a name to letters, digits, spaces, apostrophes, hyphens and full stops, 16 characters at most (`shipyard.js:260`, the box has `maxlength="16"`, line 1049). An empty name, or the default "Tidewright" (`ship.js:13`), is stored as no name. There is no list of default names, no check against other boats and no word filter. From WRITING.md section 3.2: one word or a short phrase, a seabird, a virtue, a saint, a river, a number of sisters or a colour of weather; capitalised on each main word as the game's ships are (Morning Star, Three Sisters, Grey Lady, Little Tide); no near-twins and no repeated words across the game.

All 40 draft names are 16 characters or fewer and use only allowed characters. 17 changed, for these reasons:

| Draft | Now | Why |
|---|---|---|
| Little mullet | Turnstone | "Mullet" is a species (Striped mullet). A player could take it for a catch. |
| Silver bream | Redshank | No bream is in the game, but a real fish name reads as a catch. |
| Red gurnard | Whimbrel | Real fish; the game has the Oriental flying gurnard. |
| Sand eel | Stonechat | Eel Cut (a canal) and eel names. |
| Blue mackerel | Wheatear | Four mackerel species are in the game (Atlantic, King, Narrow-barred Spanish, horse). |
| Common tern | Skylark | A rescued boat is called Tern (rescued-crew draft); the Common tern is also a bird in `birds.js:54`. |
| Grey plover | Ringed Plover | Grey is in the trading sail Grey Lady and in the draft's Grey horizon; one "Grey" is enough. |
| Grey horizon | Far Horizon | Same reason. |
| Little egret | Avocet | "Little" is in the rescued boat Little Linnet and the Tavari boat Little Tide; Great egret is a game bird. |
| Morning flood | Early Flood | "Morning" is the trading sail Morning Star. |
| June swell | Long Swell | The game has no calendar months (days only). |
| Ruth Ann | Edith Rose | Ruth is the name in Sam's seaplane letter (`wrecks.js:95`). |
| Nell May | Joan Mary | Nell is a rescued character (rescued-crew draft). |
| Annie Rose | Ivy Ann | Annie is a near-twin of Ada and Ama (a taken family). |
| Thomas Reed | George Ford | Thomas is a near-twin of Tom and Tomas (taken); "Reed" repeats Reed bunting. |
| Alice Bell | Alice May | "Bell" is the Mareth bell buoy and the ship's bell. Alice kept. |
| Martha Ellen | Dora Kate | Martha is a near-twin of Marta (taken family). |

Also changed in the list: Clara Jane and Betty Lou kept. Everything is now capitalised on each main word.

Not a clash, kept: Sand Martin, Rock Pipit, Reed Bunting, Black Guillemot (the game has the Common guillemot; no bunting, pipit or martin). The virtue names are kept; the dry ones (Small Allowance, One Spare Oar, Near Enough, Home by Supper, Kind Regard) stray from "a virtue" and are a joke each. WRITING.md bans puns for legends and fish; for a boat it only asks for a plain name. Say if you want them dropped; "One Spare Oar" also sits near the lost oar notice below. Not one equals a boat type (Sloop, Cutter, Schooner, Classic three-master, Dinghy, Flats skiff), a trading sail, a wreck (San Telmo, Kittiwake, Corrib, Wren), the rescued boats or a place.

### The 40

Birds (12): Sand Martin, Ringed Plover, Avocet, Reed Bunting, Rock Pipit, Black Guillemot, Turnstone, Redshank, Whimbrel, Stonechat, Wheatear, Skylark

Weather and water (10): Early Flood, Last of the Ebb, Warm Rain, Westerly Breeze, Two Fathoms, Low Cloud, Sheltered Water, First Ripple, Far Horizon, Long Swell

Named for people (8): Edith Rose, Joan Mary, Ivy Ann, Clara Jane, George Ford, Alice May, Dora Kate, Betty Lou

Virtues and plain words (10): Steady Hand, Due Care, Good Sense, Kind Regard, Plain Dealing, Fair Measure, Small Allowance, One Spare Oar, Near Enough, Home by Supper

## 3. Harbour board notices

How real jobs are written (`missions.js:62-95`, `makeJob` at 374): one line, a title built from a template ("{n} {species} for {client}", "Gather {n} {species} by hand", "Deliver {cargo} to {island} by day {due}"), a client named separately, a due day, and an optional `hint` line (the weather job has "The glass is falling...", `missions.js:248`). Pay is computed, floored at 15 and rounded to 5 (`missions.js:378`); the Driftwood Key board pays 0.85 times. Reputation is 2, 4 or 7 by tier (`REP`). Boards: "Gullhaven harbour office" and "Driftwood Key notice board" (`missions.js:292-293`). So a notice is a job line plus, at most, one hint. The draft's two sentences become a line and a hint.

Job kinds the game can already run: deliver weight or count of fish (`kg`, `count`, `size`), a live fish (`live`), spear and lure catches (`method`), gather by hand (`hand`), raise loot from a wreck (`salvage`), find and log a place (`survey`), see an animal (`observe`), carry cargo to an island (`courier`), fish before a storm (`weather`), a fishing event (`event`) and a co-op giant (`coop`). Not in the code: towing a boat, rescuing a boat, carrying cargo from somewhere other than the board's own quay, delivering to a landmark that is not an island, searching for a lost item that is not a wreck's loot, clearing an obstacle, and sounding a channel. Nobody is named as a client in the draft; clients here are the game's own (the fish market, the Gull and Anchor and so on).

Other facts: there is no fish shed, no west quay and no bream. The Gullhaven quay is one stone quay on the west bank of the inlet (`town.js:114`), so "the west quay" is the quay. Emberpeak has no landing (NAMES.md). Kestrel Light is a landmark on a sandbank, not an island, with no named sides; it has a door and a landing inside (`landmarks.js:334`). The courier picks any island except the board's own (`missions.js:419`), by distance: tier 1 under 3.5 km, tier 2 from 2 to 6.5 km, tier 3 from 3.5 km. Deadlines are whole days, never an hour of the day, and no job depends on the tide.

Reward rules used (from the code):
- Fish deliveries: market value times 1.5, 1.9 or 2.45 by tier (`MULT`, `missions.js:97`).
- Cargo: `50 + km x 42 x (1 + 0.15 x tier)` (`missions.js:232`).
- Survey: `70 + 45 x tier + km / 40` (`missions.js:213`).
- Raise or find an item: `item price x 1.6 + 60 x tier` (`missions.js:205`).
- New kinds (tow, clear, sound) have no formula; each is set to the nearest existing one and says so. A tow pays the cargo formula over its distance plus 30 per cent for the slow tow (proposal, not code).
- The Gullhaven board is used for all; the Driftwood board would pay 0.85 of these.

| # | Job line (as the board would show it) | Hint | Can run now? | Reward | Why this reward |
|---|---|---|---|---|---|
| 1 | Six Atlantic mackerel for the fish market at Gullhaven | | Yes: count, tier 1 (n 3 to 6) | 50 | 6 x about 6 x 1.5 |
| 2 | Three bluestripe snapper for the Gull and Anchor | The cook wants them whole. | Yes: count, tier 1 | 40 | 3 x 8 x 1.5 |
| 3 | Gather five blue mussels by hand for the Gull and Anchor kitchen | | Yes: hand, tier 1 (needs critters) | 45 | 5 x 6 (minimum price) x 1.5 |
| 4 | Tow the flour boat home from Whalebone | Her rudder is gone. | No: needs a tow kind and a disabled boat | 800 | Cargo formula, 9.3 km, tier 3 (615), plus 30 per cent |
| 5 | Tow a dinghy with a lost oar from Driftwood Key to the Gullhaven quay | She has drifted off the dock. | No: tow | 325 | Cargo formula, 3.7 km, tier 2 (250), plus 30 per cent |
| 6 | Deliver two sacks of meal to Whalebone by day (due) | Keep them dry. (Hint only: no wetness rule exists.) | Yes, with one new cargo string ("two sacks of meal") | 615 | Cargo formula, 9.3 km, tier 3 |
| 7 | Deliver a box of lamp oil to Lantern Cays by day (due) | | Yes: courier (cargo already in the list, `missions.js:86`), from the Driftwood board | 240 | Cargo formula, 4.3 km, tier 2, times 0.85 |
| 7b | Take lamp oil to Kestrel Light | The tower has a door and a landing inside. | No: courier takes islands only | 180 | Cargo formula, 3.3 km, tier 1, times 0.85 (Driftwood board) |
| 8 | Bring empty fish crates from Whalebone to Driftwood Key | | No: courier loads only at the board's quay; "on the flood" cannot be checked | 360 | Cargo formula, 5.7 km, tier 2 |
| 9 | Deliver a coil of new rope to Emberpeak by day (due) | | Yes: courier (cargo exists), Gullhaven board | 320 | Cargo formula, 4.9 km, tier 2 |
| 10 | Find a blue oar with brass edging off Whalebone | It has drifted in the shallows. | No: a new lost-item pickup, in the pattern of `salvage` | 170 | New item "Brass-edged oar" at 30 coins x 1.6 + 120 |
| 11 | Bring back a marker buoy that drifted off | Try the tideline at Driftwood Key. | No: lost-item pickup on a beach | 150 | New item "Marker buoy" at 20 coins x 1.6 + 120 |
| 12 | Find a lidded bait bucket lost near Kestrel Light | It went overboard. Look downwind. | No: lost-item pickup (wind exists, `weather.js`) | 185 | Bait bucket 40 coins (`town.js:746`) x 1.6 + 120 |
| 13 | Clear a fallen branch from the Grandmother spur in the Tangle Isles | The canals are rowed, not sailed. | No: a new obstacle job | 380 | Survey formula, 7 km, tier 3 |
| 14 | Sound the Gullhaven inlet after the storm | Note any new shoals. | No: new survey-like job | 115 | Survey formula, tier 1, at the board |
| 15 | Bring in a torn net that drifted off the Gullhaven quay | The lead line is still on it. | No: lost-item pickup, new item "Torn net" | 170 | New item at 30 coins x 1.6 + 120 |

Counts: six can run with data only (1, 2, 3, 6, 7, 9), and 6 needs one new cargo string. Ten need new code (4, 5, 7b, 8, 10, 11, 12, 13, 14, 15). 7 and 7b are alternatives: keep one.

What changed in each notice, and why:

1. Bream is not a game fish; fish shed and "before noon" do not exist. Now Atlantic mackerel for the fish market (`missions.js:68`).
2. "Bream with the scales on" has no meaning in the game. Now bluestripe snapper; client the Gull and Anchor (a named client). "Tavern cook" is not a client; "the harbour cook" is (`missions.js:66`) and would also do.
3. "West quay at low water" is not a place or a rule. Now a hand-gather job (Blue mussel is a hand species, `species/`); the client is the Gull and Anchor kitchen (`missions.js:77`).
4. Whalebone has no flour boat in the game; the rescued-crew draft names one (Bram's). A tow is new code. "Her rudder is gone" kept as the hint.
5. "Off Driftwood Key" is kept. A boat with one oar is a tow; same new code as 4. Delivery goes to the Gullhaven quay.
6. Kept. "Keep them dry" is a hint only; no wetness rule exists in the code (`missions.js`), so the notice says so rather than promising it. Do not promise a rule that is not there (WRITING.md rule 10).
7. Kestrel Light is not an island, so the courier cannot take it, and it has no north side. 7 is the version that runs now (Lantern Cays); 7b is the draft's place, needing a new "deliver to a landmark" kind. Land on the north side dropped.
8. The courier loads only at the board's own quay and no job is tide-timed. Needs a "carry from elsewhere" kind. "On the flood" dropped.
9. Emberpeak has no east landing, so the destination is the island. East landing dropped.
10 to 12, 15. A search for a lost item is not a job kind; the nearest is `salvage` (a pickup at a point), which would need a few new items. The bait tub became a bait bucket, the item Elowen already sells (`town.js:746`).
11. "If it washes up" is conditional and cannot be a job; now an ask to bring one back.
13. "The eastern fork of the mangrove canals": the canals are Heron Run, Eel Cut and Firefly Reach, with the spurs Still Pool and Grandmother (`islands/mangrove.js:29-37`); Grandmother lies to the east (x about +78). Now the Grandmother spur. Needs an obstacle job.
14. "The channel" is not a named place; the only one a boat enters is the inlet to Gullhaven (`town.js:2`). Sounding and marking shoals need a new kind.
15. "The torn net" had no place. It now lies off the Gullhaven quay.

## Unsure

- The tow bonus of 30 per cent and the new item prices (Brass-edged oar 30, Marker buoy 20, Torn net 30) are proposals; nothing in the code sets them.
- Whether five dry-humour boat names stay.
- Whether the draft's second sentence should be a hint or dropped (the code has `hint` for two kinds only, `weather` and `observe`).
- Pet names are not checked against names added by later drafts; this page was checked against the other drafts in `docs/drafts/` at this commit.

## Changes: the original draft

#### Raw draft

##### Ship's cat (20)
Biscuit, Soot, Button, Smudge, Bristle, Patch, Crumb, Brine, Moth, Peg, Ash, Flake, Stripe, Midge, Fleck, Twine, Porridge, Scuff, Dusk, Spool

##### Parrot (20)
Squall, Pepper, Pip, Lime, Moss, Rusk, Pea, Cork, Bean, Sprig, Pennant, Finch, Clove, Ginger, Sunny, Hush, Gust, Reef, Stitch, Plum

##### Boat names (40)
Sand martin; Grey plover; Little egret; Reed bunting; Common tern; Black guillemot; Rock pipit; Little mullet; Silver bream; Red gurnard;
Sand eel; Blue mackerel; Morning flood; Last of the ebb; Warm rain; Westerly breeze; Two fathoms; Low cloud; Sheltered water; First ripple;
Grey horizon; June swell; Ruth Ann; Nell May; Annie Rose; Clara Jane; Thomas Reed; Alice Bell; Martha Ellen; Betty Lou;
Steady hand; Due care; Good sense; Kind regard; Plain dealing; Fair measure; Small allowance; One spare oar; Near enough; Home by supper

##### Gullhaven harbour board notices (15)
1. Bring six mackerel to the fish shed before noon.
2. The tavern cook needs two bream with the scales on.
3. Deliver a basket of mussels to the west quay at low water.
4. Tow the flour boat home from Whalebone. Her rudder is gone.
5. A dinghy has lost an oar off Driftwood Key. Bring her in.
6. Take two sacks of meal from Gullhaven to Whalebone. Keep them dry.
7. Carry lamp oil from Driftwood Key to Kestrel Light. Land on the north side.
8. Bring empty fish crates from Whalebone to Driftwood Key on the flood.
9. Take a coil of rope from Gullhaven to Emberpeak's east landing.
10. Look for a blue oar off Whalebone. The blade has brass edging.
11. Return the missing marker buoy if it washes up on Driftwood Key.
12. A lidded bait tub went overboard near Kestrel Light. Look downwind.
13. Clear the loose branch from the eastern fork of the mangrove canals.
14. Sound the channel after the storm. Mark any new shoals.
15. Bring the torn net ashore. Leave the lead line attached.

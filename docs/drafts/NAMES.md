# Names the game already uses (reference for all drafts)

Built by grepping the code and the docs in the `drafts` clone (commit `313b8d6` plus this branch). A name here is taken.
Before a draft invents a person, boat, place or item, check this list. File and line references are to the code as it
stands; where a name comes from a doc only, the doc is given. If a fact is not in the code, this page says so.

Naming rules in force (docs/WRITING.md section 3):
- Townsfolk are first name and job, never a surname. Gullhaven names are Cornish; travellers and wrecks use plain English,
  Spanish or West African names; the Tavari use short open names ending in a vowel.
- Avoid near-twins. Taken families: Ada/Ama; Mara/Marta/Mareth/Marrow/Morwenna; Hale (twice); Kestrel (twice); Heron
  (three times); Ember (six times); Crown (twice); Grey (Grey Lady); Morning (Morning Star); Little (Little Tide).
- Boats: a short phrase, written plain and capitalised. Every ship in the code uses a capital on each main word (Morning
  Star, Three Sisters, Grey Lady, San Telmo), so drafts should do the same ("Last of the Ebb"), not sentence case.
- One word for one thing: coins, bag, hold, market, shipyard, journal, chart, map.

## 1. People

### 1a. Gullhaven townsfolk (`town.js:46-58`, the `FOLK` list). All seven names are taken.

| Name | Role | Voice in one line | Where they stand |
|---|---|---|---|
| Morwenna | harbour master | Brisk, fair, a little stern. Rules and consequences. | harbour office, quay end |
| Old Tam | retired whaler | Slow, rueful. Memory, storms, weather. Asks for a drink. | the Gull and Anchor, the lookout |
| Jory | net mender | Gentle, wry, watches birds. Compares his work to fishing. | the two net lofts (`loft1`, `loft2`) |
| Elowen | chandler | Practical, proud of stock. Lists and prices. | the chandlery (sells a bait bucket and lamp oil only, `town.js:746-751`) |
| Piran | shipwright | Quiet, proud of good wood. Never about money. | the slip and slip shed |
| Demelza | fisher | Cheerful. Short rules of thumb, gossip with "they say". | the quay end, the tavern |
| Kitto | lamplighter (id `lamp`) | Dreamy, dutiful. Routines and lights. | the lamps, the lookout |

Gullhaven has no smith, no sail loft, no mill, no bakery, no fish shed and no boarding house in the code. The town has a
harbour office, the Gull and Anchor tavern, the chandlery, two net lofts, cottages, the shipwright's slip and shed, one
quay (a root and an end, `town.js:219`), a clifftop lookout with a telescope and a trail (`town.js:254-255`). The jobs
text also mentions "the school on the hill", "the cannery", "the fish market at Gullhaven", "the harbour museum" and "the
harbour aquarium" (`missions.js:66-84`) but none of these has a building or a person in `town.js`.

### 1b. Named people in job text and contests

| Name | Where | File |
|---|---|---|
| Mrs Penhale (her smokery) | job client | `missions.js:66` |
| Captain Rowe (his wall) | job client | `missions.js:70` |
| Dr Quayle, the naturalist | job client | `missions.js:72,78,82,84` |
| the Gull and Anchor, the cannery, the harbour cook | job clients | `missions.js:66-78` |
| Marta Hale, old Ferris, Ines Calder, Tobin Rook, the Gannet sisters, Pell the ferryman | contest rivals | `events.js:210` |

### 1c. People in found notes (all taken, including first names mentioned in passing)

| Name | Role | File |
|---|---|---|
| Ada Marrow ("Old Ada") | keeper of the Lantern Cays light, thirty years | `lighthouse.js:61-93`, `islands-extra/keeper.js` |
| Captain Edmund Hale | captain of the Wren; notes 1 to 6; passenger on the Corrib | `discoveries.js:61-66`, `wrecks.js:88` |
| Mara, Tomas | Hale's crew; "tell Mara I tried" | `discoveries.js:61-66` |
| Lykos, Dion | the ancient trader's house and its drinker | `wrecks.js:77` |
| Juan Ortega | master of the San Telmo | `wrecks.js:80-83` |
| Will, Tom | brothers, the Kittiwake | `wrecks.js:84-87` |
| Sam, Ruth | the seaplane pilot and the woman he writes to; "Tell Dad" | `wrecks.js:92-95` |
| Lieutenant Okafor | the lost submarine ("L..." signs the last page) | `wrecks.js:96-99` |
| R. | signs the bottle note about the Clam Bank | `landmarks.js:52` |

### 1d. The Tavari (`story.js`)

Ama Tavi (the Watcher), Nimi (the child), Teru (the last navigator). Tavari names are two syllables ending in a vowel.
The harbour master of Seren is not named. The people are called the Tavari in the code and docs.

### 1e. Named animals

Bruno (grouper), Inka (octopus), Pip (batfish) (`guides.js:44-58`); Old Barnacle (ancient turtle, `encounters.js:68`);
the legends Old Brassjaw, The Pale Rider, The Moonfish, Old Thunder, The Kelp King (`rarity.js:84-120`). "Pearl",
"Sanderling" and "Chick" are bird or animal labels in `critters.js`/`island-life.js`.

### 1f. Person names used by other branches (do not reuse)

The ship's pet on branch `pet` (`/home/user/tw-pet/pet.js`) has no default names: the player names it
(`NAME_MAX` 14). It uses the coat names ginger, grey tabby, black and white (cat) and green, red and blue (parrot).

### 1g. Person names taken, as a flat list

Morwenna, Tam, Jory, Elowen, Piran, Demelza, Kitto, Ada, Marrow, Penhale, Rowe, Quayle, Marta, Hale, Edmund, Ferris,
Ines, Calder, Tobin, Rook, Gannet, Pell, Mara, Tomas, Lykos, Dion, Juan, Ortega, Will, Tom, Sam, Ruth, Okafor, Ama, Tavi,
Nimi, Teru, Bruno, Inka, Pip, Barnacle, Brassjaw. Near-twins to steer clear of: Mara, Marta, Mareth, Merryn, Meraud, Mina,
Morva (all too close to Morwenna/Marrow/Mara); Nessa, Senara; Elsie, Elowen.

## 2. Places

### 2a. Islands (`atlas.js:9-25`; x east, z south, metres)

| Island | Position | Notes |
|---|---|---|
| Driftwood Key (home) | 0, 0 | dock, hut on stilts, campfire (`world.js:320`), market stall; home reef r 420 |
| Palm Ring | 1900, -1300 | atoll; "Palm Ring dock", "Palm Ring lagoon", "Palm Ring passage" (`islands/atoll.js`) |
| Emberpeak | -2700, 1500 | volcano; "Ember beach" and "Black sand cove", lava arch, steam vent, crater lake, hot springs, trail. No dock or landing |
| Tangle Isles | 2300, 2500 | mangrove; channels Heron Run, Eel Cut, Firefly Reach, Still Pool spur, Grandmother spur |
| Gullhaven | -1600, -3300 | white cliffs, the harbour bay and town, arches, tide-gate cave |
| Lantern Cays | 4300, -300 | five cays on a sandbar; keeper's jetty and cottage, the old lighthouse |
| Stillwater Rock | -4300, -1900 | granite islet, seal ledges, kelp forest |
| Whalebone | 700, 5700 | whale skeleton on the beach, "Old jetty" with a broken end, a bluff headland with rocks off it |

### 2b. Sea landmarks (`landmarks.js:58-94`)

The Needle (-2700, -1150); Kestrel Light (-150, 3300, a leaning half-drowned lighthouse on a sandbank; the tower base
stands in 7 m, the door faces about south-south-east, one half-floor "landing" inside, a "second landing" in the keeper's
log; no keeper in the code, no children, no outside landing); Mareth bell buoy (900, 2050); The Drifter (2900, 900);
White Horses (300, -2300, a reef that breaks the surface; a brig's guns lie there); Smoke Water (-3800, 200); The Turning
(-1700, 700); The Crown (1600, 4100); The Blue Hole (-1900, -500); The Whale Fall (3800, 1700); The Fan Garden (-3300,
-2900); The Chimneys (-1600, 5750); The Clam Bank (1500, 1000).

### 2c. Fishing spots (`events.js:79-142`)

Sunrise Point, Gannet Ledge (430, 330; falling tide; mackerel bonus), The Seam, Palm Ring Pass, The Coral Heads, Ember Drop,
Warm Vent Reef, Muddy Mouth (2000, 2150; mangrove outflow; "snook and tarpon"), Heron Creek, The Silver Flats, Stack Point,
Gullhaven Shelf, Shark Edge, Lighthouse Reef (3850, -600), Kelp Edge, Galleon Mark, The Boilers, Crown Bank, The Golden
Line, Trench Lip (900, 6250), Breaker Point, Turning Seam.

### 2d. Sea floor and island places

- Sea floor (`seafloor.js`): The Whalebone Wall, The Ember Drop, The Hollow Tooth, The Sentinel, The Span, Ember Bore,
  Cinder Arch, The Organ Pipes, The Cleft, The Shifting Ground, The Pillow Fields, The Brine Falls.
- Discoveries (`discoveries.js`): The Blue Hole, Lava tube, Sunken temple, Diving bell, Gull Grotto (the sea-stack cave at
  Gullhaven, `discoveries.js:511`), Glow cave.
- Gullhaven (`islands-extra/gullhaven.js`): Gannet Arch, The Keyhole, The arches of Gullhaven, the Tide-gate cave (a chalk
  buttress at the cliff foot, open only while the tide is below -0.3 m, `gullhaven.js:28`; a dry grotto beach inside).
- Emberpeak (`islands-extra/emberpeak.js`): Emberpeak trail, Crater lake, Hot springs, Rope bridge.
- Kelp (`kelpforest.js`): The kelp cathedral, The sunken rowboat, The otter raft. Stillwater: Seal ledges, Stillwater cairn.
- Mangrove (`islands/mangrove.js:19-32`): Heron Run, Eel Cut, Firefly Reach (id `lantern`), Still Pool spur, Grandmother
  spur, the Still Pool, the Grandmother Tree. The canals are rowed, not sailed.
- Animal-guide places (`guides.js`): Turtle grotto (home), Dolphin lagoon (Tangle Isles), Hidden beach (Gullhaven), Glow pool
  (Lantern Cays), Pip's hideaway (near the wreck field).
- Tavari sites (`story.js:16-31`): Seren, the sunken town (Palm Ring lagoon); The Watcher (shelf south of Whalebone);
  The Tide Stair (west of Tangle Isles); The Star Ring (drowned hill between Emberpeak and Whalebone); The Quiet Halls (east
  of Gullhaven); The Last Landing (eastern tip of the Lantern Cays sandbar, about 5 m, a short stone quay and the farewell
  stone).
- Fishing contest place: Gullhaven. Notice boards: "Gullhaven harbour office" and "Driftwood Key notice board" (`missions.js:292-293`).

## 3. Wrecks (`zones.js:115-120`, `wrecks.js:76-101`)

Wreck field at (3100, -3200), r 700: the galleon (San Telmo), the schooner (Kittiwake), the steamer (Corrib, id `steamer`),
the fishing boat (trawler, id `trawler`, upside down), the ancient trader (`wrecks.js:813`). Elsewhere: the home wreck on
the home reef drop-off (13.5 m), the patrol seaplane (first flat 7.5 to 10 m spot west of Driftwood Key, 130 m or more out,
fallback (-420, -120), `wrecks.js:814-819`), the lost submarine (on the trench lip at (710, 6258), 18 to 34 m,
`wrecks.js:820-833`). The Wren is not in the game. There is no capstan, no ferry bell and no smith anywhere in the code.

## 4. Boats

- Types in the shipyard (`shipyard.js:42-60`): Sloop (start), Cutter 4,500, Schooner 15,000, Classic three-master 32,000,
  Dinghy 300, Flats skiff 2,500. Planned (`docs/BOATS.md`): Fishing smack, Catamaran, Racing yacht, Junk-rigged trader,
  Expedition ketch, Pearl lugger. A boat name must not be one of these words alone.
- The player's boat is called Tidewright by default (`ship.js:13`). A name is cleaned to letters, digits, spaces,
  apostrophes, hyphens and full stops, at most 16 characters (`shipyard.js:260`, input `maxlength="16"` at `shipyard.js:1049`).
- Trading sails (`town.js:64-69`): Morning Star, Kestrel, Patience, Three Sisters, Wanderer, Grey Lady.
- Wrecks and story ships: San Telmo, Kittiwake, Corrib, Wren (Hale's), Little Tide (the Tavari toy boat, `story.js:39`).
- Planned small boats in drafts must avoid: Eel (Eel Cut), Knot (the turning knot), Wren, Kestrel.

## 5. Items and species

### 5a. Loot items with prices (`catch.js:154-214`, names from the `LOOT` tables)

| Item | Coins | Source |
|---|---|---|
| Pearl 45, Black pearl 140, Giant pearl 420 | | `catch.js:158-160` |
| Old amphora 70, Silver goblet 160, Gold ring 120, Brass compass 110, Ship's lantern 60 | | `catch.js:161-165` |
| Ember glass 90, Ember idol 1,500 | | `catch.js:166-167` |
| Sulphur crystals 40 / 55, Snowflake obsidian 110, Moonstone 240, Fire opal 480 | | `catch.js:169-174` |
| Whale tooth 75, Scrimshaw tooth 260, Brine crystal 65 | | `catch.js:175-177` |
| Painted jar 80, Clay oil lamp 55, Gold earrings 380, Bronze fishhooks 130, Bronze mirror 220, Bronze sighting rod 300, Gold armband 650, Gold star pendant 900 (Tavari) | | `catch.js:179-186` |
| Spiny lobster (loot) 55, Old dive knife 85, Abalone shells 70, Brass spyglass 150 | | `catch.js:188-191` |
| Chimney ore 130, Ambergris 380, **Sea glass 35** | | `catch.js:192-194` |
| Wreck pieces: clay oil lamp 45, bronze mirror 180, silver bar 320, astrolabe 260, ship's bell 380, porcelain 200, rum 120, tobacco 60, pistol 150, telegraph 220, gauge 90, sewing machine 110, pocket watch 140, sextant 240, flare pistol 90, aviator's watch 130, depth gauge 160, chronometer 300, binoculars 120 | | `catch.js:196-214` |
| Salvage (lift bag 150): Bronze cannon 900, Swivel gun 420, Bronze statue 1,400 | | `wrecks.js:67-72` |
| Coin finds (tins, purses): 30 to 70 coins each | | `landmarks.js:448` and others |
| Market and town: Bait bucket 40, lamp oil 45, a drink for Old Tam 8, Live shrimp and other bait packs 8 to 30, lures 25 to 260 | | `town.js:33`, `tackle.js:48-205` |

There is no driftwood, shell, net float, cork, sinker, bottle, cuttlebone, pumice or beachcombing item in the code. The only
beach objects are scenery props (`shore.js:254,278,730-744`: shells, seaweed, coconuts, driftwood in the wrack line). The
word "Sea glass" is taken by a 35-coin loot item from the drowned lighthouse (`landmarks.js:46,960`).

### 5b. Species

264 species in `species/*.js` and `islands-extra/crater-species.js` (the list printed by
`node /tmp/claude-0/scratch/sp2.mjs`; same data as `species/index.js`). Facts to remember when writing:
- There is no bream, no gurnard (only "Oriental flying gurnard"), no sand eel, no gilthead, no sea bass other than
  "European sea bass". "Sheepshead" is the nearest bream-like fish (flats and wrecks).
- Striped mullet: flats only, spear only (rod false) (`species/batch4.js:332-337`).
- Atlantic mackerel: open water and kelp, 1 to 10 m, common (`species/batch2.js:137`).
- Hand-gathered (`catch.hand`): Blue mussel, Pacific oyster, Bay scallop, Tiger cowrie, Queen conch, Red abalone, urchins,
  Sally lightfoot crab, Blue crab, Caribbean spiny lobster, Giant tiger prawn and others. There is no "clam" to gather
  (the Giant clam is protected).
- Protected (never caught): all whales, dolphins, turtles, manta, whale shark, hammerhead, sea otter, porpoise, dugong, Giant
  triton, Blue-ringed octopus, Giant clam and others.
- Birds in `birds.js`: Herring gull, Black-legged kittiwake, Common tern, Sooty tern, Brown noddy, White tern, Wilson's storm
  petrel, Northern gannet, Common guillemot, Wilson's plover, Great egret and others. A boat called "Common Tern" shares a
  name with an encyclopedia bird.

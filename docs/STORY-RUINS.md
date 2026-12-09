# The Tavari: the lost people of the drowned coast (agent M, Phase 4)

The text the player reads lives in `story.js` (one source); this page is the outline for anyone writing more of it.
Tone: grounded, a touch of mystery, no magic. A real seafaring people whose coast sank, slowly over lifetimes and then
all at once in one night, many generations before Driftwood Key had a dock.

## Who they were
The Tavari called themselves "the people of the turning sky". They lived on a long coast of low hills that is now a
scatter of islands: Palm Ring was the hill above their harbour town, Seren; the white cliffs of Gullhaven were the
headland where they buried their dead; the hill between the fire mountain and Whalebone, now a drowned seamount, was
where their navigators watched the stars.

They were fishers first. Every house had a hearth, a quern and a net weight. Their wealth was salt, dried fish and,
above all, knowledge: their navigators crossed open sea to far coasts by the rising points of stars and by the set of
the currents, and every child was given a star of their own to learn. The first of them, Ama Tavi, "who first read the
turning sky", is carved as a great stone head on the shelf north of Whalebone, looking home toward Seren.

## What they built (the sites in `ruins.js`)
| Site | Where | What is there |
|---|---|---|
| Seren, the sunken town | west side of Palm Ring's lagoon, 2 to 8 m | streets of roofless houses you swim through, a well, steps from the islet beach down into the sea, a temple with a broken column whose top breaks the surface, a harbour mole with stone mooring posts standing out of the water, a lighthouse base |
| The Watcher | the shelf north of Whalebone (the side toward home), about 14 m | the colossal stone head of Ama Tavi, half buried in sand, looking toward Seren; an offering bowl at its chin |
| The Tide Stair | the drop-off on the west side of Tangle Isles, 4 to 28 m | a long flight of carved steps down the edge, with landings, tide marks cut into the side walls and old salt pans at the top |
| The Star Ring | a drowned hill in open sea between Emberpeak and Whalebone, top about 16 m | a ring of standing stones, some with lintels, sight stones pointing at rising stars, the central altar where the star disc lay |
| The Quiet Halls | under the water east of Gullhaven, on the line of the two white stacks, about 27 m | a burial mound with a passage and a dark chamber: biers, niches, a wall painting. You need a light |
| The Last Landing | the eastern tip of the Lantern Cays sandbar, about 5 m | a short stone quay, a farewell stone and the cache the last families left for whoever came after |

## What happened
For generations the sea climbed. The harbour master raised the quay three times in one life; the well in the square
turned salt; at the Tide Stair each generation cut a mark where the high tide stood, and the marks climb the wall.
Then came the night of the shaking: the ground heaved, the coast dropped by the height of a man, and a wave came over
the houses before morning. Within a generation Seren was under the sea.

The survivors buried their dead in the Quiet Halls, gathered at the eastern shoal and sailed toward the morning star,
following the line on their navigators' star disc. The harbour master's last tally counts thirty-one boats and two
hundred and twelve people. They left their gold on the shoal "for whoever comes after us" and asked to be remembered.

The mystery the player is left with: the farewell stone is signed with a knot. The old fishers of Driftwood Key still
tie that knot, and call it the turning knot, and nobody remembers why.

## Fragments (20)
Read with E. Each is a short plain page with a small drawing; the journal keeps them in the Lost people section, by
site, in story order whatever order they were found in. Several point to other sites, which then show on the map as a
rumour (an approximate circle) until found.

| # | Site | Object | Points to |
|---|---|---|---|
| 1 | Seren | The harbour master's tally (clay tablet on the mole) | Tide Stair |
| 2 | Seren | A floor mosaic of the fleet | Watcher |
| 3 | Seren | A child's toy boat, "Little Tide" | |
| 4 | Seren | Words cut on the well's lip | |
| 5 | Seren | The lighthouse lintel | Star Ring |
| 6 | Seren | A painted jar: the night of the shaking | |
| 7 | Seren | The temple stele of the navigators | Quiet Halls |
| 8 | Watcher | Words on the brow of the head | |
| 9 | Watcher | The offering bowl of hooks | Star Ring |
| 10 | Tide Stair | The tide marks | |
| 11 | Tide Stair | A salt-pan tablet | Seren |
| 12 | Tide Stair | The last step | |
| 13 | Star Ring | Star disc, first piece: the rising stars | |
| 14 | Star Ring | Star disc, second piece: the currents | |
| 15 | Star Ring | Star disc, third piece: the line of the morning star | (with 13 and 14) the Last Landing |
| 16 | Quiet Halls | The navigator's bier | |
| 17 | Quiet Halls | The wall painting | |
| 18 | Quiet Halls | A mother's tablet | |
| 19 | Last Landing | The farewell stone | |
| 20 | Last Landing | The last tally | |

## The reveal
- When all three pieces of the star disc are read, the disc is whole: its line runs east past the Lantern Cays. The
  Last Landing shows on the map (as a rumour) and a toast says so.
- When the farewell stone and the last tally are read and at least 14 fragments are known, the journal adds the
  closing page, "What became of the Tavari".

## Surface hints
Seren can be found without any fragment: the broken temple column breaks the surface in the lagoon at low swell, and a
row of stone mooring posts stands out of the water along the old harbour mole. From there the fragments lead on.

## Loot (prices in `catch.js` LOOT_PRICES)
Painted jar, clay lamp, gold earrings (Seren), bronze fishhooks (Watcher), bronze mirror (Tide Stair), bronze sighting
rod (Star Ring), gold armband and gold star pendant (Last Landing). Nothing is taken from the burials.

## Phase 7: the found story and its ending (agent story)
Words: `story.js` (P7_FINDS, ENDING, P7_RUMOURS, P7_TOASTS), from docs/drafts/phase7-found-story.md. Placement: `tavaren.js`.
Rules: `story.js` (fireBlocker, nextFireWindow, dawnAfter). Tests: `tests/story/progress.mjs` (node), `tests/story/play.mjs` (browser).

| Act | Piece | Where it lies | Shown when |
|---|---|---|---|
| 3 | Three wall carvings and Hale's page (the chart room) | inside the temple shrine off Emberpeak | the three-suns door is open |
| 3 | Okafor's fourth page | in a tin by the submarine's open forward hatch | any chart room piece is read |
| 3 | The Wren's two log leaves | a small wreck on the trench lip, about 180 m from the gate toward Whalebone | always |
| 4 | Ada's two notes, the stoppered flask | the bell bracket on the gallery; under the oil jug in the cottage | always (the flask once the jug note is read) |
| 4 | Tide marks, the notch, the clay cup | a stone sill at the head of the Tide Stair, awash at mean tide | always |
| 5 | The returning harbour master's tablet | in the passage behind the Long Gate | the gate has risen |

The ending: carry Ada's flask to the sill and light the fire after dark at a spring low water (tide below -0.95 m, about
2 h around low water on the days around new and full moon) with the Lantern Cays light relit. A tremor follows; the bell on
Lantern Cays rings once. At the first dawn after, the gate rises 4 m. The diver passes beneath it into a short passage; fallen
stone closes the way into the harbour basin, with a gap to look through at a wide stair and the first houses below. Reading
the tablet there ends the story: the journal's closing page "What became of the Tavari" is replaced by the draft's, and the
harbour board pays 1,200 coins. Free play goes on; the capital is a region for a later phase.

The Long Gate lies where the line from the Lantern Cays light through the sill meets the trench lip (about (-360, 5560));
the top of its harbour wall is 40 m down, which is the flat shelf Okafor's sounder found. Six rumours are heard ashore on
the island named with each, one at a time, once the chart room is known. Edits to the draft: "lowest landing" became "the
sill" in the cup's words (c12), the notch's object line and the fire toast, because the stair's lowest landing is 28 m down;
the "Entering the harbour basin" toast became a view, because the basin is not built yet.

Not placed in this wave: the six star-path carvings of docs/drafts/phase7-wayfinder.md section 3. Their courses do not
match the map. The draft's bearing against the true bearing between the island centres (game north is -z): Driftwood Key to
Gullhaven 000° against 334°, Gullhaven to Lantern Cays 077° against 117°, Driftwood Key to Palm Ring 108° against 056°,
Palm Ring to Tangle Isles 238° against 174°, Tangle Isles to Emberpeak 048° against 281°, Emberpeak to Whalebone 041°
against 141°. A carving that gives a wrong course would teach the player a false way, so they wait until the legs (or the
stars named for them) are chosen again to fit the islands.

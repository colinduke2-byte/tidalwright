# Recipes (20), corrected

Checked against `galley.js`, the species files, `town.js` FOLK, `missions.js`, `docs/COOKING-TRADE.md` and `docs/WRITING.md`, in this clone. Facts first.

## What the game has today

- Cooking is not built. Every cooking fitting says so: the grill, the smoker and the stove each answer E with "comes in a later update" (`galley.js:44-46`). There are no recipes, buffs, cookbook or cooked items anywhere in the code. This page is a design for Phase 5/6.
- Places that exist as props. The kettle grill: every keelboat, sloop upward (`galley.js:10`, `GRILL_X`). The galley stove: the cutter and larger (`GALLEY_LEN` has tiers 1 to 3 only, `galley.js:158`; tier 0 is the sloop, `shipyard.js:42-51`). The smoker: the schooner and the Classic three-master only (`galley.js:85`, `SMOKER_Z` tiers 2 and 3). A campfire: Driftwood Key only (`world.js:320-333`). "A campfire on any beach" is design (COOKING-TRADE.md section 2), not code. The outpost hut, home kitchen and tavern kitchen are design only.
- Cost of the places. Sloop is free, cutter 4,500, schooner 15,000, three-master 32,000 (`shipyard.js:42-51`). So 11 stove dishes need a 4,500-coin boat, and the two smoked dishes need a 15,000-coin boat (or a smokehouse on land, which is only listed as a plan, COOKING-TRADE.md section 3 and ROADMAP.md).
- Buffs. COOKING-TRADE.md lists seven: longer breath, faster swimming, warmth, healing, luck (rarer bites), calm and night sight; "one main buff at a time plus a small side buff; the stronger the dish, the longer it lasts". Strengths and durations are "tuned in play" (section 6); the only number is "warmth in cold water for 10 minutes" for a curry. The four buffs used here (breath, warmth, healing, luck) are all on that list. Small, medium and large are therefore this draft's names, not the code's. The scale (small 5 to 10 min, medium 14 to 20, large 27 to 30) does not contradict anything: the curry example fits the small-to-medium band. One caution: breath today comes from fins, 45, 60, 75, 95 s (`state.js:24`). A large breath buff should add less than one fin step (15 to 20 s); this is a proposal, not code.
- Dishes can only be sold or used where the design says; nothing here prices a dish. Not decided in the design ("Whether cooked dishes can be sold to all", COOKING-TRADE.md section 6).

## Rules used to set strength

- Small: one common fish (under 3 kg on average) and a simple extra, one step.
- Medium: two catches, or a fish that first has to be salted or smoked (two steps), or an uncommon fish in a mild dish.
- Large: one fish that is uncommon in the spawn data (`rarity.js:22`: common weight 1, uncommon 0.45, rare 0.035) and also harder to take: night only, a trap or spear only, or open or deep water. That is only about 2.2 times scarcer than a common fish; no rare food fish is used (see unsure).

## The 20 recipes

Names in the Ingredients column are the names the game uses (species file `name`). "Where" is the draft's choice; the Status column says what exists.

| # | Dish | Ingredients | Where | Buff | Strength | Min | Taught by | Status |
|---|---|---|---|---|---|---|---|---|
| 1 | Grilled bluestripe snapper with lime | Bluestripe snapper, lime | deck grill | breath | small | 6 | a fish stall keeper (new role) | grill built (sloop up) |
| 2 | Snapper and seaweed broth | Red snapper, seaweed, onion | galley stove | breath | small | 9 | the harbour cook (named, no person) | stove built (cutter up) |
| 3 | Squid with breadfruit | Bigfin reef squid, breadfruit, wild herbs | deck grill | breath | medium | 14 | a night fisher (new role) | grill built |
| 4 | Salt mackerel with onion | Atlantic mackerel (salted), onion, lime | galley stove | breath | medium | 18 | a fish curer (new role) | needs salting, no station |
| 5 | Octopus in coconut broth | Common octopus, coconut, wild herbs | galley stove | breath | large | 28 | a pot fisher (new role) | stove built |
| 6 | Chilli hind | Peacock hind, chilli, sea salt | beach campfire | warmth | small | 7 | Jory, the net mender (`town.js:50`) | campfire only at Driftwood Key |
| 7 | Parrotfish and onion broth | Stoplight parrotfish, onion, wild herbs | galley stove | warmth | small | 10 | a ferry cook (new role) | stove built |
| 8 | Smoked mullet and breadfruit | Striped mullet (smoked), breadfruit, chilli | beach campfire | warmth | medium | 17 | Mrs Penhale at her smokery (client name only, `missions.js:66`) | needs smoker; campfire only at Driftwood Key |
| 9 | Squid and mussel stew | Bigfin reef squid, Blue mussel, onion, chilli | galley stove | warmth | medium | 20 | a mussel gatherer (new role) | stove built |
| 10 | Wahoo and coconut stew | Wahoo, coconut, chilli | galley stove | warmth | large | 30 | Old Tam, the retired whaler (`town.js:48`) | stove built |
| 11 | Mojarra and biscuit broth | Yellowfin mojarra, ship's biscuit, onion | galley stove | healing | small | 6 | a packet cook (new role) | stove built |
| 12 | Grilled snapper with herbs | Mutton snapper, wild herbs, lime | deck grill | healing | small | 9 | a herb seller (new role) | grill built |
| 13 | Crab and breadfruit mash | Blue crab, breadfruit, wild herbs | galley stove | healing | medium | 15 | a crab dresser (new role) | stove built |
| 14 | Grouper and scallop broth | Nassau grouper, Bay scallop, seaweed, onion | galley stove | healing | medium | 19 | the harbour cook | stove built |
| 15 | Lobster in coconut broth | Caribbean spiny lobster, coconut, lime | galley stove | healing | large | 27 | a lobster fisher (new role) | stove built |
| 16 | Grilled goatfish with salt | Yellow goatfish, sea salt | deck grill | luck | small | 5 | Demelza, a fisher (`town.js:56`) | grill built |
| 17 | Campfire parrotfish | Stoplight parrotfish, lime | beach campfire | luck | small | 8 | a fish porter (new role) | campfire only at Driftwood Key |
| 18 | Smoked bonito and biscuit | Atlantic bonito (smoked), ship's biscuit, onion | galley stove | luck | medium | 16 | Elowen, the chandler (`town.js:52`) | needs smoker |
| 19 | Squid and prawn skewers | Bigfin reef squid, Giant tiger prawn, lime, wild herbs | deck grill | luck | medium | 20 | a prawn fisher (new role) | grill built |
| 20 | Grilled bigeye with lime | Bigeye tuna, lime, sea salt | deck grill | luck | large | 30 | a tuna boat cook (new role) | grill built |

Counts: breath 5, warmth 5, healing 5, luck 5. Deck grill 6, galley stove 11, beach campfire 3 (as drafted, the same).

### Descriptions (WRITING.md checked)

1. Squeeze the lime over the fish while the skin is still hot.
2. The seaweed goes in last. It only needs a minute in the pot.
3. Cut the squid into wide strips. Turn them as soon as the edges curl.
4. Soak the mackerel in fresh water until the thickest piece bends easily.
5. Keep the pot at a low simmer until a fork slips through the thickest arm.
6. Rub the chilli into the cuts. Set the fish over the embers.
7. Simmer the bones for the broth. Pick them out before adding the fish.
8. Split the hot breadfruit. Tuck the flakes of mullet into the soft middle.
9. Let the mussels open in the pot. Their liquor will thin the stew.
10. Keep the pieces of wahoo thick. They hold together better in the pot.
11. Break the biscuit into the bowl. Pour the broth over it while it is hot.
12. Put the herbs inside the fish. Leave them there until you serve it.
13. Mash the breadfruit first. Fold the picked crab through while it is still warm.
14. Let the scallops open first. Slide the grouper in for the last few minutes. (changed: scallops, see below)
15. Warm the tail meat in the broth. A squeeze of lime will do.
16. Salt the skin before it goes on. Leave it till it lifts cleanly.
17. Set the fish on a grate above the coals. Save the lime for serving.
18. Soften the biscuit with a little hot water. Stir in the flaked bonito.
19. Put the prawns on their own skewers. They will be ready before the squid.
20. Cut the tuna across the grain. Take it off before the edges dry.

Edits to descriptions: contractions expanded in 11, 13 and 19 ("it's", "they'll"); the game's text has none (`town.js:46-58`, WRITING.md section 2). Recipe 14: "clams" became "scallops", with "open" kept: a Bay scallop does not open in a pot the way a clam does, so the line is a guess; flag for a cook's eye. Nothing else is changed: all are one or two short sentences, sentence case, British spelling, no exclamation marks, no magic. One dry touch at most: none needed.

Length: every sentence is under 90 characters. WRITING.md section 9 gives no length for a recipe, so the rumour limit of about 120 characters was used.

## Species check

| Draft | In the game? | Used instead, and why |
|---|---|---|
| Reef bream (1, 11) | No. There is no bream (the species list has none). | 1: Bluestripe snapper (reef/wreck, common, `species/`), a small cheap reef fish. 11: Yellowfin mojarra (flats, common, about 4 coins), a small fish for a broth. The dish "Bream and biscuit broth" is now "Mojarra and biscuit broth". |
| Reef snapper (2, 6, 12) | No. | 2: Red snapper (`snapper`, reef/wreck/open, common). 12: Mutton snapper (reef/flats, common). 6: Peacock hind (reef, common); the dish "Chilli snapper" is now "Chilli hind". Three snappers keep the dishes apart. |
| Squid (3, 9, 19) | "Bigfin reef squid" (reef/flats, common, dusk) | Exact name used. Giant squid and Humboldt squid exist but are not a match for a small dish (Giant squid is protected). |
| Mackerel (4) | "Atlantic mackerel" (open/kelp, common) | Exact name. There are also King mackerel and Narrow-barred Spanish mackerel. |
| Octopus (5) | "Common octopus" (reef/wreck, uncommon, night, spear or trap) | Exact name. Not a rod catch. |
| Parrotfish (7, 17) | "Parrotfish" exists but cannot be caught or priced (`species/reef.js:108-112`: all catch methods false, price null). | "Stoplight parrotfish" (reef, common, spear only, 16 coins). |
| Mullet (8) | "Striped mullet" (flats, common, spear only) | Exact name. |
| Mussels (9) | "Blue mussel" (kelp/flats, hand) | Exact name; the draft's plural becomes the species singular. |
| Wahoo (10) | "Wahoo" (open/deep, uncommon, about 79 coins at average size) | Exact name. |
| Shore crab (13) | No. | "Blue crab" (flats/kelp, common, hand, spear or trap). |
| Grouper (14) | "Nassau grouper" (reef, uncommon), "Peacock hind", "Goliath grouper" (wreck) | Nassau grouper. |
| Clams (14) | Only the Giant clam, and it is protected (no price, not food: COOKING-TRADE.md section 1). | "Bay scallop" (flats/kelp, common, hand) or Blue mussel. Scallop chosen. |
| Spiny lobster (15) | "Caribbean spiny lobster" (reef/wreck, uncommon, night, hand or trap) | Exact name. |
| Goatfish (16) | "Yellow goatfish" (reef/flats, common) | Exact name. |
| Bonito (18) | "Atlantic bonito" (open, common) | Exact name. |
| Prawns (19) | "Giant tiger prawn" (flats, common, night, hand or trap) | Exact name. |
| Yellowfin tuna (20) | "Yellowfin tuna" exists, but it is common (about 147 coins). | Changed to "Bigeye tuna" (deep/open, uncommon, about 400 coins). A large buff cannot come from a common fish. The dish is now "Grilled bigeye with lime". If you want to keep yellowfin, make the buff medium. |

## Is the strength earned?

| Strength | Dishes | Why it holds |
|---|---|---|
| Large (5) | 5 octopus, 10 wahoo, 15 lobster, 20 bigeye | All uncommon. Octopus: night, spear or trap only. Wahoo: open or deep water, fights hard. Lobster: night, by hand or trap. Bigeye: deep or open water. |
| Medium (8) | 3, 4, 8, 9, 13, 14, 18, 19 | Two catches (9, 13, 14, 19), or a salted or smoked fish (4, 8, 18), or a common fish with three ingredients (3). Recipe 14 uses an uncommon fish (Nassau grouper) and could be large; it stays medium so that healing has one large dish. |
| Small (7) | 1, 2, 6, 7, 11, 12, 16, 17 | One common fish. |

Counts: large 4, medium 8, small 8. The draft also had four large dishes (5, 10, 15, 20), one in each buff group, and the same split.

## Ingredients: which exist, which must be added

| Ingredient | In the game now? | Source (proposed) | Fair price (proposed) |
|---|---|---|---|
| Fish and shellfish (the species above) | Yes, all, as named | Caught | by size, `market.js` |
| Coconut | Scenery only: a shore prop on the home island, the atoll and Emberpeak (`shore.js:278,744`, `islands/home.js:28`). Not a pickup, not an item. | Shaking palms (COOKING-TRADE.md section 1). Needs a pickup. | 4 |
| Seaweed | Scenery only: a wrack-line prop (`shore.js:268,734`). Not a pickup. | The shallows, the wrack line. Needs a pickup. | 1 |
| Sea salt | No. "Brine crystal" is a 65-coin loot item from the Brine Falls (`catch.js:177`), too dear and too rare for a pinch. The Tide Stair salt pans are a ruin (`ruins.js:572`). | A salt pan (planned station, COOKING-TRADE.md section 3), or the chandlery. | 2 |
| Lime | No | A lime tree on an island garden (design), or the chandlery | 3 |
| Wild herbs | No | Island shrubs (design says "wild herbs from island trees and gardens"), or a home garden | 2 |
| Onion | No. Not in the design list either; "eggs and grain bought in town". | The chandlery or a market stall | 2 |
| Chilli | No. The design says "spices brought by traders"; chilli is one. | A trader, or the chandlery | 3 |
| Breadfruit | No. Not in the design list. | A tree on a green island (the atoll or Emberpeak slopes); new tree prop and pickup | 6 |
| Ship's biscuit | No. The cargo line "a crate of tinned peaches" (`missions.js:86`) is flavour text only. | The chandlery | 3 |
| Salted fish (4) | No; salting has no station | The home drying rack and salt pan (planned) | adds 50 per cent to the fish |
| Smoked fish (8, 18) | No; the smoker is a prop | The schooner or three-master smoker, or a smokehouse | adds 100 per cent |

The shop. Elowen's chandlery sells only a bait bucket (40) and lamp oil (45) (`town.js:746-751`), so a "pantry shelf" there (lime, onion, chilli, sea salt, ship's biscuit) is the cheapest first source and needs no new island content. Breadfruit, coconut, wild herbs and seaweed need gathering code.

Fair prices are proposals, kept below the cheapest bait pack (8) so that pantry food stays a small cost next to a catch.

## Teachers

Real FOLK jobs used (`town.js:46-58`): Jory (net mender), Old Tam (retired whaler), Demelza (a fisher), Elowen (the chandler). Named but without a person or building: Mrs Penhale's smokery and the harbour cook (`missions.js:66`). New roles, no person and no building in code: a fish stall keeper, night fisher, fish curer, pot fisher, ferry cook, mussel gatherer, packet cook, herb seller, crab dresser, lobster fisher, fish porter, prawn fisher, tuna boat cook. That is 13 new roles for 20 recipes. Suggest folding them into the existing seven and two named places (Morwenna, Piran and Kitto teach none yet) to avoid 13 new people.

Fit by job: Jory (nets) for the chilli hind on the beach; Old Tam (whaling) for the wahoo stew; Demelza (a fisher, "Snapper bite all day on the reef", `town.js:56`) for the goatfish; Elowen (chandlery) for the biscuit dish, which uses ship's biscuit she would stock. The harbour cook teaches the broths. Teaching someone who does not have the dish's ingredient on sale is fine; the doc says recipes come from "the tavern cook, townsfolk, cookbook pages in wrecks and ruins, and experiments" (section 2).

## Needs building

1. All cooking: recipes, a cookbook, buffs, a cook minigame, cooked items (everything).
2. A beach campfire anywhere but Driftwood Key (recipes 6, 8, 17).
3. Salting and smoking (recipes 4, 8, 18) and a smokehouse ashore.
4. Pantry items: lime, onion, chilli, breadfruit, ship's biscuit, sea salt as items; coconut, seaweed, wild herbs, breadfruit as pickups.
5. A cook NPC for the tavern ("the harbour cook") and at most a few more teachers.
6. Strengths in numbers: what a small, medium and large buff does and the breath cap.

## Unsure

- The Nassau grouper (uncommon) is in a medium dish. It may deserve large.
- No rare edible fish is used. Rare edible species exist: Opah, Humphead wrasse (reef, 2 to 60 m), Shortbill spearfish, Barramundi (flats), Yelloweye rockfish, Japanese spider crab (50 to 300 m), but several are deep or are fish a player might not want to cook. Say if you want a large dish for any of them.
- COOKING-TRADE.md section 2 lists "Lobster on the coals: crustacean and butter. Better luck when fishing." The draft's lobster dish gives healing. This is not a contradiction in code; it is a difference from the design example. If you want to follow the doc, make recipe 15 luck and recipe 20 healing.
- The doc's "Grilled snapper with lime: faster healing" matches recipe 12 (healing). The curry example matches recipe 10 loosely (warmth).
- No code defines "small", "medium", "large" or minutes; all of it is design.

## Changes: the original draft

#### Raw draft (20)
Format per recipe: name; ingredients; where cooked; buff, strength, minutes; description; taught by.

1. Grilled bream with lime | Reef bream, lime | deck grill | breath, small, 6 | Squeeze the lime over the fish while the skin is still hot. | fish stall keeper
2. Snapper and seaweed broth | Reef snapper, seaweed, onion | galley stove | breath, small, 9 | The seaweed goes in last. It only needs a minute in the pot. | tavern cook
3. Squid with breadfruit | Squid, breadfruit, wild herbs | deck grill | breath, medium, 14 | Cut the squid into wide strips. Turn them as soon as the edges curl. | night fisher
4. Salt mackerel with onion | Salted mackerel, onion, lime (salt first) | galley stove | breath, medium, 18 | Soak the mackerel in fresh water until the thickest piece bends easily. | fish curer
5. Octopus in coconut broth | Octopus, coconut, wild herbs | galley stove | breath, large, 28 | Keep the pot at a low simmer until a fork slips through the thickest arm. | pot fisher
6. Chilli snapper | Reef snapper, chilli, sea salt | beach campfire | warmth, small, 7 | Rub the chilli into the cuts. Set the fish over the embers. | beach netter
7. Parrotfish and onion broth | Parrotfish, onion, wild herbs | galley stove | warmth, small, 10 | Simmer the bones for the broth. Pick them out before adding the fish. | ferry cook
8. Smoked mullet and breadfruit | Smoked mullet, breadfruit, chilli (smoke first) | beach campfire | warmth, medium, 17 | Split the hot breadfruit. Tuck the flakes of mullet into the soft middle. | smokehouse keeper
9. Squid and mussel stew | Squid, mussels, onion, chilli | galley stove | warmth, medium, 20 | Let the mussels open in the pot. Their liquor will thin the stew. | mussel gatherer
10. Wahoo and coconut stew | Wahoo, coconut, chilli | galley stove | warmth, large, 30 | Keep the pieces of wahoo thick. They hold together better in the pot. | offshore skipper
11. Bream and biscuit broth | Reef bream, ship's biscuit, onion | galley stove | healing, small, 6 | Break the biscuit into the bowl. Pour the broth over it while it's hot. | packet cook
12. Grilled snapper with herbs | Reef snapper, wild herbs, lime | deck grill | healing, small, 9 | Put the herbs inside the fish. Leave them there until you serve it. | herb seller
13. Crab and breadfruit mash | Shore crab, breadfruit, wild herbs | galley stove | healing, medium, 15 | Mash the breadfruit first. Fold the picked crab through while it's still warm. | crab dresser
14. Grouper and clam broth | Grouper, clams, seaweed, onion | galley stove | healing, medium, 19 | Let the clams open first. Slide the grouper in for the last few minutes. | boarding house cook
15. Lobster in coconut broth | Spiny lobster, coconut, lime | galley stove | healing, large, 27 | Warm the tail meat in the broth. A squeeze of lime will do. | lobster fisher
16. Grilled goatfish with salt | Goatfish, sea salt | deck grill | luck, small, 5 | Salt the skin before it goes on. Leave it till it lifts cleanly. | handline fisher
17. Campfire parrotfish | Parrotfish, lime | beach campfire | luck, small, 8 | Set the fish on a grate above the coals. Save the lime for serving. | fish porter
18. Smoked bonito and biscuit | Smoked bonito, ship's biscuit, onion (smoke first) | galley stove | luck, medium, 16 | Soften the biscuit with a little hot water. Stir in the flaked bonito. | chandlery keeper
19. Squid and prawn skewers | Squid, prawns, lime, wild herbs | deck grill | luck, medium, 20 | Put the prawns on their own skewers. They'll be ready before the squid. | prawn fisher
20. Grilled yellowfin with lime | Yellowfin tuna, lime, sea salt | deck grill | luck, large, 30 | Cut the tuna across the grain. Take it off before the edges dry. | tuna boat cook

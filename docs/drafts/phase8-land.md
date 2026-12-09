# Phase 8 draft: land animals, trails, streams and island plants (the land rework)

Source: ChatGPT, checked by the lead on 8 December 2026. Content only; nothing here is built yet.

## Lead's check and build notes
- Places match the game: the Driftwood Key smokehouse and lookout tower, the Gullhaven harbour office and lookout, Palm
  Ring's lagoon, the Tangle Isles channels, Emberpeak's forest. The Tavari finds fit story.js.
- Already in the game: iguana, hermit crab, gecko. Everything else below is new.
- Facts checked and correct: mountain chicken foam nests and egg-fed tadpoles; Johnstone's whistling frog has no
  tadpole stage; red-footed tortoises were brought to several Lesser Antilles islands by people; Julia caterpillars on
  passionflower, monarchs on milkweed; manchineel is dangerous to touch and eat, even rain dripping from it; the stream
  fauna (Sicydium goby, Atya and Xiphocaris shrimp, mountain mullet, Macrobrachium) is the real Lesser Antilles set.
- Rare and endangered: the Antiguan racer and the mountain chicken frog are critically endangered. Make them rare finds
  with a research note, flash off near the frog (as written). The game never lets the player hurt land animals.
- Manchineel: warning posts, a "do not touch" prompt, and no shelter under it in rain. It is the one plant that can
  harm the player (a short sting effect, no damage beyond that).
- Streams: no drinking from any stream (casks fill at a maintained supply). Shingle run's pool opens for swimming
  only after a check and closes after heavy rain; Fern fall is no-swim below the fall.
- Trail times are on foot at the game's walking pace; scale them to the islands' real path lengths when built.
- "Fern fall" is the Emberpeak waterfall; the Ravine steps trail ends at its overlook.

## 1. Land animals (photos only)
| Animal | Islands and habitat | Active | Seen | Fact | Handling |
|---|---|---|---|---|---|
| Lesser Antillean iguana | Emberpeak, Whalebone: dry coastal scrub, open woodland | Day, morning sun | Flattens along a branch and turns one eye to the path | Eats mainly leaves, flowers and fruit | Leave it; a cornered iguana bites or tail-strikes |
| Dominican anole | Emberpeak: trunks and shrubs at the forest edge | Day | Stops on a trunk and fans the skin under its throat | Colour and pattern vary between habitats | Leave it; watch through the lens |
| Red-headed ground lizard | Whalebone, Gullhaven: sunny scrub, leaf litter by stone walls | Day, once the ground warms | Noses through dry leaves, then runs across with its tail held clear | Native to the St Kitts and Nevis group | Leave it; no need to lift the litter |
| Turnip-tailed gecko | Gullhaven, Driftwood Key: walls, posts, trunks | Night | Waits beside a lamp, then darts at a moth | Hunts insects, even inside houses | Leave it on the wall |
| Antiguan racer (rare) | Palm Ring: dry scrub on a quiet outer cay | Day | A grey-brown snake slides from under a shrub and pauses in the sun | Nonvenomous; hunts small lizards | Harmless left alone; give it room |
| Blue land crab | Tangle Isles, Driftwood Key: damp ground above the mangrove tide line | Dusk and night, after rain | Stands by a mound of fresh mud with one claw raised | Its burrow can reach the water table | Keep fingers clear of the claws |
| Caribbean land hermit crab | Lantern Cays, Palm Ring: beach scrub and leaves above the wash | Dusk and night | A snail shell crosses the sand, purple claws at the opening | Changes shells as it grows | Leave the shell down; it pinches |
| Red-footed tortoise | Driftwood Key, Emberpeak: shaded gardens, low woodland | Day, cool mornings | A dark shell moves through leaves, red scales on the front legs | Some island populations were brought by people | Leave it walking; tortoises can carry Salmonella |
| Lesser Antillean fruit bat | Gullhaven, Emberpeak: cave roosts, fruiting trees | Dusk and night | Leaves the cliff opening and turns towards the trees | Roosts in caves, eats fruit and flowers | Never handle one |
| Red-rumped agouti | Emberpeak: forest floor under fruiting trees | Day, dawn on quiet paths | Sits up and turns a seed in its front paws | Buries seeds; forgotten ones grow | Give it room; don't offer food |
| Johnstone's whistling frog | Gullhaven, Driftwood Key: damp garden beds | Dusk and night, after rain | Calls from under a leaf by the garden wall | Eggs hatch as little frogs, no tadpoles | Photograph from the path |
| Mountain chicken frog (rare) | Emberpeak: damp litter near ravines | Night | A broad brown frog by a root, eyes just above the leaves | Foam nest in a burrow; the female feeds tadpoles unfertilised eggs | Undisturbed; flash off |
| Julia butterfly | Emberpeak, Driftwood Key: sunny paths by passionflower | Day | A long-winged orange butterfly settles on a flower | Caterpillars eat passionflower | Leave it on the flower |
| Monarch butterfly | Driftwood Key, Gullhaven: gardens with milkweed | Day | Black-veined orange wings open and close on a flower head | Caterpillars depend on milkweed | Wait to photograph both wing sides |
| Caribbean carpenter bee | Driftwood Key, Emberpeak: flowers, weathered wood | Day | A heavy bee leaves a flower nodding | Females tunnel nests in wood | Leave it; females can sting |
| Giant stick insect | Emberpeak: leafy forest-edge branches | Night | What looks like a twig takes a slow step | Big green females have short wings and cannot fly | Let it move on its own |

### Built (landlife.js, critters agent)
All sixteen rows are in `landlife.js` as one data table (`ANIMALS`), with the seen, fact and handling lines word for word. Photos only:
nothing can be caught, hurt or fed. The camera finds them through `PHOTO_HOOKS.extra` in wildlife.js; the key is `land:<id>`, so the best
picture of each is kept in the album and paid like any animal (wildlife.js `WILD.pay`, by rarity and stars). A journal page, Land animals,
shows the notes for each animal you have looked at for a moment or photographed, and a "Not found yet" line (islands and hours) for the rest.
- Places: seeded and the same every visit. Ground animals come from the island's own ground (scrub, forest, damp ground above the tide
  line, beach scrub, gardens, posts near the island's landmarks). The gecko waits beside a small lamp post and the whistling frog beside a
  low stone, so neither sits on thin air.
- Hours: day animals (iguana, anole, tortoise, agouti, butterflies, bee) are gone by night; the gecko, frogs, stick insect, crab, hermit
  crab and bat are out at dusk and after dark. The blue land crab and the whistling frog also come out by day for about an hour of game
  time after rain (Demelza's line: wait by the burrow after rain).
- Rare: the Antiguan racer and the mountain chicken frog are out on about half the days (seeded by day), one animal each, scored as rare
  and protected (the protected pay multiplier). The journal gives their research note.
- Reactions: lizards run, the iguana and tortoise freeze and turn to you, the crab, frogs and hermit crab go down their hole or into the
  shell and come back after you leave, bats circle the trees, butterflies and the bee work a flower patch and settle now and then.
- Cost: one instanced mesh per animal (and one for wings), only the animals within 130 m of you are drawn; a typical view is 5 draw calls
  and about 3,600 triangles on Driftwood Key. Animals are made one species per frame when an island has loaded and you are within 330 m.
- Not done, on purpose: the draft's "flash off near the frog" (the camera has no flash, so the line is only the handling text); no calls
  or sounds; goats stay in island-life.js. Existing island-life.js iguanas, geckos and hermit crabs keep their own look and are not photo
  subjects; the lead may want to hide them where a landlife animal of the same kind stands.

## 2. Trails
| Trail | Route and time | Along the way | Photo | Tavari find | Hazard |
|---|---|---|---|---|---|
| Quay to cliff (Gullhaven) | Harbour office to the fenced lookout above the white stacks, 25 min | Sea grape on the lower lane, then exposed limestone and loose pale grit | The stacks end-on, open water between them | A reused stone in a low wall carved with an oar | Crumbly cliff lip: photograph from behind the rail |
| Garden ridge (Driftwood Key) | Village gardens to the lookout tower, 15 min | Garden beds, then sand with sea grape and beach morning glory | The smokehouse roof with the boats in a line beyond | A worn stone quern face down in an old wall | Loose sand on the steep turn: use the cut steps |
| Lagoon rim (Palm Ring) | Inner dinghy landing to the old stone steps above the lagoon, 30 min | Coral sand and low limestone, beach naupaka seaward, palms inland | Seagrass through pale water beneath the drowned walls | A squared block with a row of tide cuts | High water covers the low return: take the upper track |
| Root walk (Tangle Isles) | Outer landing to the hide above the channel fork, 20 min | Boardwalk past red mangrove prop roots and black mangrove root tips | The two channels meeting under the roots at low water | A landing post with a turning knot cut in it | Mud hides gaps between roots: stay on the boards |
| Ravine steps (Emberpeak) | East landing to the Fern fall overlook, 50 min | Black rock, then damp soil under tree ferns, heliconias in the gaps | The white fall between dark rock and a fern crown | A flat stone in the old steps with a worn bowl | Rain upstream fills the ravine: take the high path |
| Windward rise (Whalebone) | Lee landing to the railed bench above the east cliffs, 45 min | Sea grape and morning glory, then rock, gumbo-limbo in the hollows | White water lines below the headland | A stone in the bench footing: a boat with an eye at the bow | Sudden gusts: keep to the inland path |

## 3. Streams and waterfalls
No stream water is drinkable in the game; casks fill from a maintained supply.
- **Fern fall (Emberpeak):** a white ribbon over black rock into a dark pool, a steady low roar. Tree ferns overhang, heliconia in canopy breaks. Animals: spotted stream goby (Sicydium punctatum), freshwater fan shrimp (Atya innocous). No swimming below the fall (churning water over rock). No drinking.
- **Shingle run (Emberpeak):** a clear stream ticks over small stones and widens into a quiet pool below the footbridge. Low ferns over the gravel, heliconia where the trees open. Animals: yellow-nosed shrimp (Xiphocaris elongata), mountain mullet (Agonostomus monticola). Swim in the marked pool once the landing keeper opens it after a water check; closed after heavy rain. No drinking.
- **Spring cut (Whalebone):** a spring-fed runnel in a sheltered gully, trickling through gravel into a shallow pocket above the shore. Ferns in the damp notch, sea grape above. Animals: river prawn (Macrobrachium faustinum), river nerite (Neritina punctulata). Too shallow to swim; untreated water.

## 4. Island plants
1. Sea grape (Coccoloba uvifera): behind the beaches on Driftwood Key and Whalebone; large round leathery leaves, hanging bunches of fruit.
2. **Manchineel (Hippomane mancinella), poisonous:** by the warning posts on Palm Ring's upper beach; glossy leaves, small green apple-like fruit. Poisonous to eat and dangerous to touch, even rain dripping from it.
3. Red mangrove (Rhizophora mangle): Tangle Isles channels; arching prop roots into the water.
4. Black mangrove (Avicennia germinans): behind the red mangroves; upright pencil-like root tips in the mud.
5. Beach morning glory (Ipomoea pes-caprae): open sand at Palm Ring and the Lantern Cays; long runners, notched leaves, pink-purple trumpets.
6. Beach naupaka (Scaevola plumieri): upper Lantern Cays beach; low shrub, thick leaves, white half-flowers, dark fruit.
7. Gumbo-limbo (Bursera simaruba): Whalebone's dry hollows; reddish bark peeling in thin sheets.
8. Coconut palm (Cocos nucifera): behind Driftwood Key's gardens and around Palm Ring; high crown of feathery fronds, fruit beneath.
9. West Indian tree fern (Cyathea arborea): Emberpeak's damp upland paths; rough trunk, spreading crown of divided fronds.
10. Caribbean heliconia (Heliconia caribaea): moist forest openings on Emberpeak; broad leaves, upright stalk of red or yellow bracts.
11. Bay rum tree (Pimenta racemosa): Emberpeak's wooded slopes; opposite leathery leaves, small pale flowers in clusters.
12. Sea purslane (Sesuvium portulacastrum): salty sand and mud at the Tangle Isles and Lantern Cays; creeping stems, fleshy leaves, small pink flowers.

## 5. Townsfolk
- Morwenna: "Take the upper path round Palm Ring if the tide's coming in."
- Old Tam: "I used to come up Whalebone to look for blows, and you'll get much the same view from behind the rail."
- Demelza: "If you want a picture of a crab, wait by the burrow after rain and let it come out to you."
- Kitto: "At the garden ridge, stop where the last roof falls away and you can see the whole landing in the evening light."

## Sources (for the field guide)
International Iguana Foundation; Animal Diversity Web; CaribHerp; The Reptile Database; Trinidad and Tobago Field Naturalists' Club; Fauna & Flora; Smithsonian (crustaceans, National Zoo); Merci Project; CDC; Mountain Chicken Recovery Programme; UWI species accounts; Guadeloupe National Park atlas; US Fish and Wildlife Service; NatureServe; University of Florida IFAS; Florida Museum; Kew Plants of the World; Saint Lucia plant guide; Dominica Botanic Gardens and forest notes; St Vincent freshwater inventory; Gobies of the Americas; USVI wildlife plan; National Weather Service; NPS.

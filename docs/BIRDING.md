# Birding

Agent birding, Phase 6 wave 2. Code: `birding.js` (the feature), `bird-notes.js` (the field notes for every bird), and small
hooks in `birds.js`, `wildlife.js`, `journal.js`, `map.js`, `town.js` and `index.html`. Tests: `tests/birding/rules.mjs`
(node) and `tests/birding/play.mjs` (browser).

## What the player does

1. **Glasses.** Elowen's chandlery in Gullhaven sells binoculars (180 coins, 2x to 8x, reach 450 m) and a spotting scope
   (650 coins, 6x to 22x, reach 1,100 m, used on deck only). Both open from the pause menu ("Binoculars", "Spotting
   scope"); the wheel zooms and Esc puts them away. No new key was added: the lead asked for a menu entry or E before a new
   key, and E is already busy near birds (the camera and the dock).
2. **Spotting and naming.** Hold a bird near the middle of the view and keep still. After 0.7 s you know the kind of bird:
   its name if you have seen one before, otherwise "An unknown gull" (the family word is in `FAMILY`). After 1.8 s an
   unknown bird is identified and goes on the life list. A bird too small in the glass shows "Too far to tell".
   **Line of sight:** a bird wholly behind something (a hut, a hill, a hull, a wall) shows nothing; one half behind a post is
   still named. Only the bird held in the middle is checked, at most four times a second: a 16 x 16 render from the eye
   straight at the bird's body, with the far plane just short of it and the birds, sea and sky hidden. Every pixel something
   drew is cover; at least 30 % of the body must be clear (`BIRDING.sight`). Counting a colony for a survey does not check
   line of sight.
3. **Hearing.** A call within 90 m from a bird you cannot see gives one quiet line above the hint bar: "Great kiskadee
   calling to the north." (or "An unknown gull…" for a bird you have not seen). At dawn and dusk the birds near you call
   more often.
4. **The life list** (journal, Birds page): for each of the 64 species, the first day, place and time of day; the best
   picture in each pose (perched, in flight, diving or feeding, at the nest), with stars from `wildlife.js`'s photo score;
   where and when to find it, how to tell it, its call, the facts and Dr Quayle's note. A bird that does not nest here
   (15 species, the field notes say which) has no nest pose.
5. **Dr Quayle's surveys**: one per species, from the survey line of the notes. "Count …" lines are counts with the glasses
   held steady near the island the line names (most of the birds there, or three when none are near); "Photograph …" lines
   need a picture with 3 stars (2 for a rare bird), in the pose the line asks for when it asks for one; the rest ("Record …",
   "Listen …", "Check …") are done when you find and name the bird. Two are open at a time, plus the current rare
   visitor's. Paid through `wildlife.js` `payResearch` (50, 80, 120 or 140 coins by rarity; all 64 together pay 5,430: 38 photographs, 19 counts and 7 finds).
6. **Rare visitors.** The thirteen birds of the "Rare visitors" group never join the island or sea flocks. On a calm day
   there is a 5 % chance that one turns up; for two days after a storm, 50 %. The day decides which bird and where
   (`vagrantFor`, the same for every player in a co-op game); it stays one or two days. A rumour comes as a message, the
   Birds page repeats it, and a dashed ring on the map marks roughly where (up to 350 m off). The bird is put in the air
   (or on the sea) when you come within 2.4 km.
7. **Co-op.** Sightings and pictures are your own. When a friend identifies a rare bird (a rare visitor or a bird the notes call rare), a pin shows on your map
   for 8 game hours.
8. **Journal sets** (Rewards page): Seabirds (16 birds, 600 coins), Shore and waders (17, 600), Island and forest birds (13,
   600), Birds of prey (5, 400), Rare visitors (13, 1,500), The whole list (64, 3,000), Bird photographer (25 kinds with
   3 stars, 800). The zone sets are 500 to 1,200 and the Legends set 3,000, so these sit in the same range.

All the numbers are in the `BIRDING` table at the top of `birding.js`. The save is `state.g.birding` (`birdingData` fills
the defaults for an old save); birds seen before birding existed go on the life list with their first day and "place not
noted". Pose thumbnails are kept in this browser only (`localStorage`), like the camera's album.

## The field notes

`bird-notes.js` was made once from `docs/drafts/birds-fieldnotes.md` (the player's notes, checked by the lead). It holds,
for every species: name, Latin name, journal group, rarity, facts (each at most 170 characters), where, how to tell it,
call, best time, the four pose captions (null nest where it does not nest), Dr Quayle's note, the survey and the real range.
`birds.js` takes each bird's name, Latin name, facts, where and rarity from it at load. Edit the birds' words there.

Lead's notes followed: the laughing gull is the common harbour gull (the home dock, Gullhaven, the lighthouse at Lantern
Cays, gulls that follow the boat near land); the herring gull is a rare northerly visitor; the whimbrel is the Hudsonian
whimbrel; the yellow warbler is the resident mangrove yellow warbler; the scarlet macaw is an escaped bird (its rumour
adds "Some say a Gullhaven trader lost a macaw last season").

## Where the birds are now

Island placements follow each bird's "Where" line. The changes from before:
- Driftwood Key: laughing gulls on the dock (were herring gulls), a little blue heron (was a great blue heron), a green
  heron, an osprey over the bay, a kiskadee on the dock, emeralds and bananaquits by the hut, zenaida doves and a woodpecker
  in the trees, plus the terns, kestrel and anis. The sanderlings, turnstones, reddish egret and night heron moved to the
  islands the notes name.
- Palm Ring: royal and sandwich terns at the lagoon (were common terns), flamingos, stilts, herons, egrets, tricolored
  herons, a reddish egret, spoonbills, wood storks, whimbrels, plovers, oystercatchers, pelicans, a mangrove cuckoo, an
  osprey and frigatebirds outside. The white terns, red-footed boobies and tropicbirds went.
- Emberpeak: hawks, swifts, amazons, anis, bananaquits, a caracara, hermits, emeralds, honeycreepers and woodpeckers. The
  macaw flock, frigatebirds, the boobies' cove, the red-billed tropicbirds and the kestrel went.
- Tangle Isles: herons, egrets, spoonbills, ibises, tricolored, little blue, green and night herons, whimbrels, wood storks
  (on the flats where flamingos were), an osprey, kiskadees, warblers, white-crowned pigeons, red-footed boobies in the
  outer mangroves, frigatebirds overhead, hermits and cuckoos. No collared kingfishers.
- Lantern Cays: laughing gulls on the lighthouse (were pelicans), common terns over the bar (were diving pelicans), the
  sooty tern colony, brown noddies with two black noddies, plovers and sanderlings (were oystercatchers), royal and
  sandwich terns, reddish egrets. The masked booby colony moved to Stillwater Rock.
- Stillwater Rock: brown boobies on the high rocks (were drying cormorants) and nesting on the ledges, brown and black
  noddies, a masked booby colony, turnstones and oystercatchers. No cormorants.
- Gullhaven: white-tailed tropicbirds nesting in the cliff holes with a wheeling party the peregrine stoops at (were brown
  noddies), laughing gulls in the harbour (the herring gulls went), red-billed tropicbirds, a kestrel over the slopes and a
  red-tailed hawk on the cliff tops. The kiskadee, hummingbirds and bananaquits in the town gardens went.
- Whalebone: Audubon's shearwaters (were wedge-tailed), masked boobies on the moor, brown boobies, both tropicbirds off the
  sea cliffs, sanderlings, turnstones, zenaida doves and a caracara. The frigatebirds went.
- At sea: the sea mixes, raft flocks, skimming flocks and dusk flights use Audubon's shearwaters and laughing gulls in place
  of wedge-tailed shearwaters and herring gulls. Storm petrels no longer patter in small groups everywhere: they are a rare
  visitor.

## What was done with each cold or out-of-range bird

All are in the "Rare visitors" group, kept out of the regular flocks, and turn up only as described above:

| Bird | Where it turns up | How it behaves |
|---|---|---|
| Herring gull | Off the Gullhaven quay | Dips for scraps |
| Black-legged kittiwake | Below Gullhaven's cliffs (the notes' rumour) | Dips |
| White tern | Off the Lantern Cays | Dips |
| Wedge-tailed shearwater | Far beyond Whalebone | Soars low over the waves |
| Wilson's storm petrel | Off Whalebone (the notes' rumour) | Patters on the water |
| Wandering albatross | Far off Whalebone | Soars low, settles on the sea |
| Great skua | Off Whalebone | Wheels overhead |
| Northern gannet | Off Whalebone | Plunge-dives |
| Great cormorant | Below Gullhaven's cliffs | Sits on the sea and dives |
| Atlantic puffin | Beyond Gullhaven's cliffs | Sits on the sea and dives |
| Common guillemot | Below Gullhaven's cliffs | Sits on the sea and dives |
| Scarlet macaw | Over Emberpeak's fruit trees (the notes' rumour) | Wheels over the trees |
| Collared kingfisher | The Tangle Isles channels | Hovers and dives |

The puffin and guillemot were held back for the cold north (Roadmap Phase 11); the notes make them storm visitors here,
so they are on the list now. When the cold north is built, these birds can be made residents there.

## New birds

33 tropical additions from the notes (with the 31 before, 64 in all). Most reuse an existing kit and brain; the new ones
added here are the sandwich tern, black noddy, little blue heron, wood stork, crested caracara, rufous-breasted hermit (in
place of the Antillean crested hummingbird added earlier), Puerto Rican emerald, zenaida dove, mangrove cuckoo, green
honeycreeper and Puerto Rican woodpecker. No new model or kit was needed: the small birds use the land kit at small sizes
(hummingbirds 0.12 to 0.15), the wood stork and flamingo the wader kit with longer legs and necks. New calls: laugh, royal,
flamingo, skeow, quok, yip, rattle, whimbrel, osprey, killy, hum, quit, sweet, kiskadee, ani, coo, gawk, chip, churr,
clatter and caracara.

## All 64 birds

### Seabirds

| Bird | Latin | Rarity | Where (field notes) |
|---|---|---|---|
| Common tern | *Sterna hirundo* | common | Look over the shallows at Driftwood Key and the channels through the Lantern Cays. |
| Sooty tern | *Onychoprion fuscatus* | common | Watch offshore at Whalebone or from a boat beyond the Lantern Cays sandbars. |
| Brown noddy | *Anous stolidus* | common | Look along the rock ledges at Stillwater Rock and Whalebone. |
| White-tailed tropicbird | *Phaethon lepturus* | uncommon | Scan Gullhaven's cliff holes and the sea off Whalebone. |
| Magnificent frigatebird | *Fregata magnificens* | common | Look above the Tangle Isles and along the outside of Palm Ring. |
| Brown booby | *Sula leucogaster* | common | Look on Stillwater Rock and along the seaward side of Whalebone. |
| Brown pelican | *Pelecanus occidentalis* | common | Look along the Driftwood Key dock and over fishing water at Palm Ring. |
| Red-footed booby (new) | *Sula sula* | uncommon | Look in the outer Tangle Isles mangroves and offshore of the Lantern Cays. |
| Masked booby (new) | *Sula dactylatra* | rare | Watch the bare ground at Stillwater Rock and the offshore water around Whalebone. |
| Red-billed tropicbird (new) | *Phaethon aethereus* | rare | Look below the white cliffs at Gullhaven and around Whalebone's sea cliffs. |
| Laughing gull (new) | *Leucophaeus atricilla* | common | Look along the Gullhaven quay and on exposed sand at the Lantern Cays. |
| Royal tern (new) | *Thalasseus maximus* | common | Watch sandbars at the Lantern Cays and the lagoon mouth at Palm Ring. |
| Sandwich tern (new) | *Thalasseus sandvicensis* | uncommon | Watch the lagoon mouth at Palm Ring and the exposed bars at the Lantern Cays. |
| Bridled tern (new) | *Onychoprion anaethetus* | uncommon | Look off Whalebone and around rocky cover on the outer Lantern Cays. |
| Audubon's shearwater (new) | *Puffinus lherminieri* | uncommon | Look off the Lantern Cays or just seaward of Whalebone. |
| Black noddy (new) | *Anous minutus* | rare | Look for a scarce bird among brown noddies at Stillwater Rock or the Lantern Cays. |

### Shore and waders

| Bird | Latin | Rarity | Where (field notes) |
|---|---|---|---|
| Great blue heron | *Ardea herodias* | uncommon | Look along the Tangle Isles channels and the lagoon margins at Palm Ring. |
| Great egret | *Ardea alba* | common | Look along Palm Ring's lagoon shallows and the Tangle Isles mudbanks. |
| Scarlet ibis | *Eudocimus ruber* | uncommon | Watch exposed flats and communal roosts in the Tangle Isles. |
| Roseate spoonbill | *Platalea ajaja* | uncommon | Look across Palm Ring's shallows and open flats in the Tangle Isles. |
| Sanderling | *Calidris alba* | common | Look on the outer beaches of the Lantern Cays and Whalebone. |
| Wilson's plover | *Charadrius wilsonia* | uncommon | Look on bare sand at the Lantern Cays and along Palm Ring's upper shore. |
| American oystercatcher | *Haematopus palliatus* | uncommon | Look on exposed shell beds at Stillwater Rock and Palm Ring. |
| American flamingo (new) | *Phoenicopterus ruber* | uncommon | Look over Palm Ring's shallow lagoon and the quiet flats inside the Lantern Cays. |
| Reddish egret (new) | *Egretta rufescens* | uncommon | Look over the shallow salt flats at Palm Ring and inside the Lantern Cays. |
| Tricolored heron (new) | *Egretta tricolor* | common | Look along narrow shallows in the Tangle Isles and at Palm Ring. |
| Little blue heron (new) | *Egretta caerulea* | common | Watch the Tangle Isles mudbanks and quiet pools at Driftwood Key. |
| Green heron (new) | *Butorides virescens* | common | Watch overhung channels in the Tangle Isles and pools behind Driftwood Key. |
| Yellow-crowned night heron (new) | *Nyctanassa violacea* | common | Look on low mangrove branches and mudbanks in the Tangle Isles. |
| Black-necked stilt (new) | *Himantopus mexicanus* | common | Watch Palm Ring's shallow pools and quiet flats inside the Lantern Cays. |
| Ruddy turnstone (new) | *Arenaria interpres* | common | Look on weed-strewn rocks at Stillwater Rock and Whalebone. |
| Whimbrel (new) | *Numenius hudsonicus* | uncommon | Look across exposed mud in the Tangle Isles and Palm Ring. |
| Wood stork (new) | *Mycteria americana* | rare | Look over broad, shallow feeding pools at Palm Ring and the Tangle Isles. |

### Island and forest birds

| Bird | Latin | Rarity | Where (field notes) |
|---|---|---|---|
| Orange-winged amazon | *Amazona amazonica* | uncommon | Watch the Emberpeak forest edge and tall trees behind the Tangle Isles. |
| White-collared swift | *Streptoprocne zonaris* | uncommon | Watch the air above Emberpeak's forest and steep ravines. |
| Rufous-breasted hermit (new) | *Glaucis hirsutus* | uncommon | Look beside flowering plants in Emberpeak's shaded forest and at sheltered Tangle Isles edges. |
| Puerto Rican emerald (new) | *Riccordia maugaeus* | uncommon | Look around flowering shrubs on Emberpeak and in the Driftwood Key gardens. |
| Bananaquit (new) | *Coereba flaveola* | common | Watch flowers in the Driftwood Key gardens and at the Emberpeak forest edge. |
| Great kiskadee (new) | *Pitangus sulphuratus* | uncommon | Look along the Driftwood Key dock and at open channels in the Tangle Isles. |
| Smooth-billed ani (new) | *Crotophaga ani* | common | Look in scrub behind Driftwood Key and at Emberpeak's forest edge. |
| White-crowned pigeon (new) | *Patagioenas leucocephala* | uncommon | Watch the Tangle Isles mangroves and fruiting forest at Emberpeak. |
| Zenaida dove (new) | *Zenaida aurita* | common | Look along the garden paths at Driftwood Key and scrub at Whalebone. |
| Mangrove cuckoo (new) | *Coccyzus minor* | uncommon | Listen at the Tangle Isles channel banks and along Palm Ring's sheltered scrub. |
| Yellow warbler (new) | *Setophaga petechia* | common | Follow the mangrove channels in the Tangle Isles and the sheltered shore of Palm Ring. |
| Green honeycreeper (new) | *Chlorophanes spiza* | uncommon | Look in flowering and fruiting trees on Emberpeak's forest edge. |
| Puerto Rican woodpecker (new) | *Melanerpes portoricensis* | uncommon | Listen among Emberpeak's older trees and in the gardens at Driftwood Key. |

### Birds of prey

| Bird | Latin | Rarity | Where (field notes) |
|---|---|---|---|
| Red-tailed hawk | *Buteo jamaicensis* | uncommon | Look over Emberpeak's forest openings and at the cliff tops above Gullhaven. |
| Peregrine falcon | *Falco peregrinus* | uncommon | Watch cliff edges at Gullhaven and open shore at Whalebone. |
| Osprey (new) | *Pandion haliaetus* | common | Look above Palm Ring's lagoon, the Driftwood Key dock and the Tangle Isles channels. |
| Crested caracara (new) | *Caracara plancus* | rare | Look over the open lower slopes of Emberpeak and short grass at Whalebone. |
| American kestrel (new) | *Falco sparverius* | uncommon | Watch garden edges at Driftwood Key and open slopes above Gullhaven. |

### Rare visitors

| Bird | Latin | Rarity | Where (field notes) |
|---|---|---|---|
| Herring gull | *Larus argentatus* | vagrant | Check the quay and white cliffs at Gullhaven after strong winds. |
| Black-legged kittiwake | *Rissa tridactyla* | vagrant | Scan the water below Gullhaven's cliffs after a northerly blow. |
| White tern | *Gygis alba* | vagrant | Look over open water off the Lantern Cays for a rare passing bird. |
| Wedge-tailed shearwater | *Ardenna pacifica* | vagrant | Scan open water beyond Whalebone for a very rare passing bird. |
| Wilson's storm petrel | *Oceanites oceanicus* | rare | Look outside Whalebone and the Lantern Cays where wind stirs the open water. |
| Wandering albatross | *Diomedea exulans* | vagrant | A fictional one-off sighting could be placed in open water beyond Whalebone. |
| Great skua | *Stercorarius skua* | vagrant | Check open water off Whalebone after a strong northerly. |
| Northern gannet | *Morus bassanus* | vagrant | Watch the open sea off Whalebone after a strong northerly. |
| Great cormorant | *Phalacrocorax carbo* | vagrant | Look for an occasional visitor on the rocks below Gullhaven's cliffs. |
| Atlantic puffin | *Fratercula arctica* | vagrant | A fictional storm visitor could rest on the sea beyond Gullhaven's cliffs. |
| Common guillemot | *Uria aalge* | vagrant | A fictional storm visitor could be seen on open water below Gullhaven's cliffs. |
| Scarlet macaw | *Ara macao* | rare | An occasional escaped bird could visit fruiting trees at Emberpeak. |
| Collared kingfisher | *Todiramphus chloris* | vagrant | The Tangle Isles would suit it in a fictional visit, especially along open mangrove channels. |

## Left for later

- Climbing to nests (Phase 7).
- Resident populations of the cold-water birds in a cold north region (Phase 11).
- Each survey line is read into one of three kinds of task. Some lines ask for more than the game checks: "Record which
  fruit tree the macaw visits" is done by finding the macaw, "count white boobies with dark faces" by counting masked
  boobies, "the legs and bill" by any good picture.

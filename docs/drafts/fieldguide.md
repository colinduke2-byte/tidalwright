# Field guide

One section per species, in the species-file order (`species/index.js`: the first 26 species keep their old order, the rest follow the group files). Written so far: 288 species. Batches 1 to 8 come from the drafts (batch 8 redone on 14 December from the draft's own new sections, with its sources). Batch 9's draft never reached the repository, so those 32 sections are the ones written on 8 December without it. The 14 Caribbean species added on 9 December are written from the game's species facts and field journal. The full guide is 288 species (6 of them kept for the far coral chain).

How each section was checked:
- The name is the game's name for the species (`name` in the species files).
- "In the game" gives what the data says: zones, depth, time of day, rarity, length, how it can be taken and a typical price, or the catch rule (release only, aquarium) where a catch is never sold. `node tests/species/fieldguide-node.mjs` checks every line against the game's own modules (journal.js, fight.js) and the text rules below; run it after any species or catch-rule change.
- Where the real range or habitat differs from where the game puts the species, the real fact stays in the field note and a line "In the islands:" says what the game does. Spawn zones map to places: reefs are the home reef off Driftwood Key, the outer reef of Palm Ring and the sandbar reef at the Lantern Cays; kelp is the Stillwater Rock forest; flats are the Tangle Isles seagrass; wrecks are the wreck field; deep is the trench south of Whalebone and the western deep (`atlas.js:28-37`).
- "Check:" marks a doubt for a person to look at. Nothing there was rewritten from memory.
- Remarks have their contractions expanded (the game's text has none) and repeated openings are varied. No exclamation marks, British spelling, sentence case.
- Source links are kept in the Sources line exactly as pasted.

### Clownfish
In the game: reefs; 1.5 to 10 m; day; common; 0.074 to 0.126 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: The common clownfish is orange with three white bars edged in black. It lives on tropical western Pacific reefs among the tentacles of a host anemone. A fish may venture into the water just above the anemone to feed and slip back between the tentacles when disturbed.
Photo tip: Stay back from the anemone and wait for the fish to show its whole side above the tentacles.
Remark: "There is space to see all three bars. It gave you just enough time."
Safety: None.
Sources: none given in the draft.

### Bluefin tuna
In the game: reefs, open water, deep water; 4 to 22 m; common; 1.554 to 2.646 m long; rod and spear; about 216 coins.

Field note: The Atlantic bluefin has a thick body, a dark blue back and short fins behind the gills. It ranges widely across the North Atlantic and also enters the Mediterranean. A school feeding near the surface can send small fish scattering ahead of it in patches of broken water.
Photo tip: From the boat, frame the clear water beside the feeding school and wait for a fish to turn.
Remark: "I can see where the short side fin ends. That is worth a clean print."
Safety: None.
Sources: fisheries.noaa.gov/species/western-atlantic-bluefin-tuna.

### Blacktip shark
In the game: reefs, flats, wrecks; 2.5 to 30 m; day; common; 0.9 to 2.2 m long; rod and spear; release only: measured, photographed and let go.

Field note: The dark tip of the first back fin stands out against a grey back, while the fin under the belly usually stays pale. Blacktip sharks live in warm coastal waters around the world and cruise bay mouths, channels and reef drop-offs. One may speed up sharply when a school of baitfish scatters, then veer away from a diver who swims towards it.
Photo tip: Stay still and let the shark pass across open water, so the pale lower fin shows below the dark back fin.
Remark: "The back fin was dark at the tip, but the fin underneath stayed pale."
Safety: Give it room and never feed sharks.
Check: Written for this guide from the game's species facts and field journal entry; the draft (docs/drafts/phase8-caribbean-species.md) gave no sources, and the range sentence was not checked against one.
Sources: none given in the draft.

### Blacktip reef shark
In the game: reefs, flats, wrecks; 2.5 to 14 m; common; 1.184 to 2.016 m long; spear; release only: measured, photographed and let go.

Field note: Black tips mark several fins, and a pale band sets off the black on the first back fin. This shark lives around Indo-Pacific coral reefs and often enters shallow lagoons and reef flats. In very shallow water, the first back fin can show above the surface as the shark swims past.
Photo tip: Watch from shore in calm water and let the shark cross a pale patch of sand.
Remark: "The pale edge beneath the black shows nicely in that light."
Safety: Give it room and stay clear of feeding sharks.
In the islands: Not in the home sea. Since 9 December it is kept in the data for the far coral chain (Phase 11), so nothing spawns, fishes, sells or lists it now.
Sources: none given in the draft.

### Bottlenose dolphin
In the game: reefs, open water, deep water; 1.8 to 6 m; common; 2.08 to 3.12 m long; protected, cannot be caught.

Field note: The body is grey with a paler underside, and the short beak is set off from the rounded forehead. Common bottlenose dolphins live in coastal and offshore waters from the tropics into temperate seas. Several may surface close together, with each curved back fin showing briefly as the animal breathes.
Photo tip: Use a long lens from shore and leave room in the frame for the next dolphin to surface.
Remark: "The notch in that fin is clear. I will check it against the older prints."
Safety: Keep your distance and never try to feed or touch one.
Sources: fisheries.noaa.gov/species/common-bottlenose-dolphin.

### Green sea turtle
In the game: reefs, flats; 1.5 to 6 m; common; 0.777 to 1.323 m long; protected, cannot be caught.

Field note: The broad shell is smooth and rounded, with shades of olive or brown. Adult green turtles often feed in shallow seagrass beds and on algae in warm coastal waters. A diver may see one crop the grass close to the bottom before swimming up to breathe.
Photo tip: Wait well to one side of a feeding turtle and take the picture without blocking its way up.
Remark: "There is a mouthful of grass in that one. Put it with the feeding notes."
Safety: None.
Sources: fisheries.noaa.gov green-turtle.

### Manta ray
In the game: reefs, open water; 2 to 9 m; dusk; uncommon; 2.22 to 3.78 m long; protected, cannot be caught.

Field note: Broad triangular fins spread from a flat body, and two fleshy lobes extend in front of the mouth. Mantas live in warm seas, from coastal reefs to waters around offshore islands. When feeding, they unroll those lobes and guide plankton-rich water into the open mouth as they swim.
Photo tip: Stay to one side of its course and use a wide frame for the whole span.
Remark: "Both fins in the frame. I will clear a whole page for that."
Safety: None.
Sources: fisheries.noaa.gov giant-manta-ray.

### Whale shark
In the game: reefs, open water, deep water; 12 to 20 m; rare; 7.2 to 10.8 m long; protected, cannot be caught.

Field note: Pale spots and short stripes cover a broad grey back, and the mouth runs across the front of the blunt head. Whale sharks roam warm seas and gather in some coastal waters to feed. A shark near the surface may hold its mouth open as it filters food from the water.
Photo tip: Use a wide lens from the side and let the shark pass at its own pace.
Remark: "Keep that patch of spots behind the gills. We can use it to recognise this one again."
Safety: Keep well clear of the body and tail.
Sources: none given in the draft.

### Calico bass
In the game: kelp; 3 to 16 m; common; 0.333 to 0.567 m long; rod and spear; about 21 coins.

Field note: Pale rectangular blotches mark the brownish sides, giving the fish a broken outline among kelp stems. Calico bass live on rocky reefs and in kelp beds off southern California and Baja California. One may hold beside a stem and make a short rush at a smaller fish passing through.
Photo tip: Frame a gap between two kelp stems and wait for the fish to come clear of both.
Remark: "The pale blocks are sharp against that dark stem. Keep that bit of kelp."
Safety: None.
Sources: none given in the draft.

### California sheephead
In the game: kelp; 4 to 20 m; day; common; 0.518 to 0.882 m long; rod and spear; about 33 coins.

Field note: A large male has a black head and tail with a reddish middle, while a female is pinkish to reddish. California sheephead live on rocky reefs and among kelp off California and Mexico. A diver may see one take a sea urchin and break it up with its strong jaws.
Photo tip: Watch a patch of reef with exposed urchins and wait for a fish to turn while feeding.
Remark: "There is a piece of urchin still at the mouth. That is the detail I will keep."
Safety: None.
Sources: montereybayaquarium.org california-sheephead.

### Garibaldi
In the game: kelp; 2 to 16 m; day; common; 0.213 to 0.347 m long; protected: aquarium hand net only, then let go, or kept alive for the aquarium.

Field note: The adult is bright orange, while younger fish carry small blue spots on the orange body. Garibaldi live on rocky reefs and in kelp forests off California and Baja California. A male guarding a nest may chase another fish away and return to hover over the same patch of algae.
Photo tip: Stay well back from a nest and photograph the male as he returns to it.
Remark: "Leave the patch of algae in. It explains why he kept coming back."
Safety: None.
Sources: none given in the draft.

### Harbour seal
In the game: kelp; 1.5 to 8 m; uncommon; 1.36 to 2.04 m long; protected, cannot be caught.

Field note: The rounded head has no visible ear flaps, and the coat is mottled with spots that vary from seal to seal. Harbour seals live along temperate and colder shores of the Northern Hemisphere. At low tide they often haul out on rocks or sandbanks and lie there between trips to feed.
Photo tip: Use a long lens from shore at low tide and stay far enough away for the seal to keep resting.
Remark: "The coat pattern is clear. We may be able to place this one again."
Safety: Keep well back, as a cornered seal can bite.
In the islands: Only in the water at the kelp forest, 1.5 to 8 m. None haul out on rocks or sandbanks.
Check: The tip needs a seal hauled out at low tide. The game has none.
Sources: fisheries.noaa.gov harbor-seal.

### Blue marlin
In the game: deep water, open water; 3 to 22 m; uncommon; 2.28 to 3.72 m long; rod and spear; about 504 coins.

Field note: A long pointed bill extends from the head, and the dark blue back gives way to pale sides. Blue marlin live in warm open seas and sometimes come up to feed near the surface. A fisher may see the tall front of the back fin rise as the fish turns after prey.
Photo tip: Stay aboard and leave space in front of the fish to fit the whole bill.
Remark: "A good full view. The bill often ends up somewhere beyond the edge."
Safety: Keep clear of the bill, especially when a hooked fish nears the boat.
Sources: none given in the draft.

### Giant squid
In the game: deep water; 12 to 30 m; night; rare; 2.08 to 3.12 m long; protected, cannot be caught.

Field note: Eight arms surround the mouth, and two much longer feeding tentacles end in broad clubs lined with suckers. Giant squid live in deep ocean waters and are seldom seen alive. Deep cameras have recorded a squid reaching out with its tentacles and drawing food back towards the arms.
Photo tip: Use a deep-water camera and frame wide enough to catch the feeding tentacles when they extend.
Remark: "There is the end of one tentacle. I would rather keep that than crop the picture square."
Safety: None.
In the islands: At 12 to 30 m in the deep water at night, far shallower than the deep ocean of the note; never caught.
Check: The tip needs a deep-water or lowered camera. The game has none.
Sources: audubon.org giant-squid video.

### Humpback whale
In the game: deep water, open water; 4 to 10 m; uncommon; 10.92 to 15.08 m long; protected, cannot be caught.

Field note: The long front flippers and the knobbly upper jaw stand out even on a partly submerged whale. Humpbacks travel between feeding and breeding waters in oceans around the world. Before a deeper dive, one may lift its broad tail clear and show the black and white pattern underneath.
Photo tip: Use a long lens from well back and hold the frame on the tail as the whale arches to dive.
Remark: "Both halves of the tail are clear. I will check the markings against our other prints."
Safety: Stay well clear, as the whale can surface or breach close to a boat.
Sources: fisheries.noaa.gov humpback-whale.

### Goliath grouper
In the game: wrecks; 8 to 30 m; uncommon; 1.52 to 2.48 m long; rod and spear; release only: measured, photographed and let go.

Field note: The head is broad, the tail is rounded, and small dark spots cover much of the body. Adult Atlantic goliath groupers live around wrecks, reefs and other hard cover in warm Atlantic waters. A diver may see one hold beside a wreck opening and ease back inside as boats pass overhead.
Photo tip: Stay to one side of the opening and let the fish come out of its own accord.
Remark: "You have got the head and tail in. There is not much water left around them."
Safety: None.
In the islands: At the wreck field only, 8 to 30 m. None live on the reefs, though the note says wrecks, reefs and other hard cover.
Sources: fisheries.noaa.gov atlantic-goliath-grouper.

### Greater amberjack
In the game: wrecks; 6 to 26 m; common; 0.888 to 1.512 m long; rod and spear; about 65 coins.

Field note: The body is long and sturdy, with a dark band running from the snout through the eye towards the back. Greater amberjacks live in warm and temperate seas, often around offshore reefs and wrecks. A diver may see several fish circle above a wreck before moving off together.
Photo tip: Wait beside the wreck for a fish to turn so the band across its head catches the light.
Remark: "The band is there, even though it is faint. I will use this side of the fish."
Safety: Large reef-caught fish can carry ciguatera toxin. In the game: There is no toxin flag; it can be caught and sold.
In the islands: At the wreck field only, 6 to 26 m. None live on the reefs, though the note says offshore reefs and wrecks.
Sources: none given in the draft.

### Bonefish
In the game: flats; 0.6 to 3 m; common; 0.444 to 0.756 m long; rod and spear; about 27 coins.

Field note: The sides are bright silver, and the pointed snout projects over a mouth that opens downwards. Bonefish feed over shallow tropical sand and seagrass flats. When a fish tips forward to pick a crab or shrimp from the bottom, its tail may break the surface.
Photo tip: Watch a calm flat from the bank and frame the fish as it tips forward.
Remark: "A tail above water and a mouth in the sand. That will do for the feeding page."
Safety: None.
Sources: none given in the draft.

### Permit
In the game: flats; 1 to 4 m; uncommon; 0.592 to 1.008 m long; rod and spear; about 49 coins.

Field note: The sides are bright silver and deep from back to belly, and the tail is sharply forked. Permit live around warm western Atlantic coasts and move between reefs and shallow flats. A fish feeding for crabs may tip head down until the top of its tail shows above the water.
Photo tip: Watch a calm flat from the bank and wait for the fish to lift from the bottom into a side view.
Remark: "The fork of the tail is clear. The next frame would probably have been all water."
Safety: None.
Sources: floridamuseum.ufl.edu permit.

### Mahi-mahi
In the game: open water; 1 to 9 m; common; 0.888 to 1.512 m long; rod and spear; about 74 coins.

Field note: The long fin along the back begins just above the head, and large males have a steep forehead. Mahi-mahi live in warm open seas and often gather under floating weed or debris. A fisher may see one dash out from the shade to chase a smaller fish across the surface.
Photo tip: Watch the clear water just outside a patch of floating weed and wait for a broadside turn.
Remark: "There is still green along the back. I will use the picture you took in the water."
Safety: None.
Sources: fisheries.noaa.gov atlantic-mahi-mahi.

### Flying fish
In the game: open water; 0.4 to 2 m; common; 0.228 to 0.372 m long; spear, cast net, night dip net and aquarium hand net; release only: measured, photographed and let go.

Field note: Long fins behind the gills fold back along the sides when the fish is in water. Flying fish live near the surface of warm seas, often well offshore. A fish can beat its tail against the surface, lift clear and spread those fins to glide above the waves.
Photo tip: From the boat, frame a stretch of water ahead of the first fish to leave the surface.
Remark: "You caught the tail just clear of the water. I will use that for the launch."
Safety: None.
Sources: none given in the draft.

### Pufferfish
In the game: reefs; 1 to 15 m; day; common; 0.237 to 0.403 m long; rod and aquarium hand net; release only: measured, photographed and let go.

Field note: Many pufferfishes have a blunt head and fused teeth that form a stout beak. Different kinds live around reefs, on sandy bottoms or in estuaries. A fish may use small movements of its side fins to hold almost still while it takes bites from a crab or snail.
Photo tip: Photograph it while it is feeding in its usual shape and keep far enough away for it to carry on.
Remark: "That is a useful view of the mouth. There is no need for it to puff up."
Safety: Do not eat a wild pufferfish, as many contain potentially fatal toxins. In the game: No toxin flag exists, and it is release only, so it is never kept or eaten.
Sources: none given in the draft.

### Parrotfish
In the game: reefs; 1 to 20 m; day; common; 0.407 to 0.693 m long; every catch method is off, so it is seen but cannot be caught.

Field note: The teeth of most parrotfishes join into hard plates that form a beak, and the colours can change as the fish grows. Many live on tropical reefs. A diver may hear the scrape as one bites at algae or other food on the hard surface of the reef.
Photo tip: Wait to one side of a feeding patch and photograph the beak as the fish lifts its head.
Remark: "You can see the two plates of the beak there. That is the close view I wanted."
Safety: None.
Check: This is the plain Parrotfish, which only swims on the reef. The Stoplight parrotfish is a separate species that can be speared.
Sources: none given in the draft.

### Moorish idol
In the game: reefs; 3 to 60 m; day; uncommon; 0.12 to 0.22 m long; spear and aquarium hand net; release only: measured, photographed and let go.

Field note: Broad black, white and yellow bands cross the thin body, and the front of the back fin trails into a long filament. Moorish idols live around tropical Indo-Pacific reefs and also occur in the eastern Pacific. One may pick at sponges and other growth in cracks along the reef.
Photo tip: Wait for the fish to lift from the reef with the full fin filament against open water.
Remark: "That fine end of the fin came out. I will leave some room above it."
Safety: None.
Sources: none given in the draft.

### Foureye butterflyfish
In the game: reefs; 1 to 20 m; day; common; 0.07 to 0.15 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: Fine diagonal lines cross the pale sides, and a dark band runs through the true eye. A large dark spot near the tail gives this western Atlantic reef fish its name. A diver often sees two together as they pick small food from coral and other reef surfaces.
Photo tip: Wait for a side view that shows both the head band and the spot near the tail.
Remark: "The eye band is clear enough to see where the fish is facing."
Safety: None.
Sources: floridamuseum.ufl.edu foureye-butterflyfish.

### Red lionfish
In the game: reefs, wrecks; 2 to 50 m; dusk; uncommon; 0.2 to 0.38 m long; spear and aquarium hand net; about 19 coins.

Field note: Pale and reddish-brown bands cross the body, and the long fins fan out behind the head. Red lionfish live around reefs and other hard cover, including wrecks. When hunting, one may spread its broad side fins to crowd small fish before taking them with a quick opening of the mouth.
Photo tip: Frame the fish from outside its reach and wait for it to spread both side fins.
Remark: "You have shown the fins right to the tips. That is worth keeping."
Safety: The venomous spines can sting even after the fish is dead. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
Sources: none given in the draft.

### Lined seahorse
In the game: reefs, flats; 1 to 15 m; day; rare; 0.1 to 0.18 m long; protected: aquarium hand net only, then let go, or kept alive for the aquarium.

Field note: Pale lines mark the head and neck, and bony rings show through the skin along the body. Lined seahorses live in western Atlantic bays and estuaries, often among seagrass or other cover. One can curl its tail round a stem and hold there while it picks small prey from the water.
Photo tip: Wait for the current to part the grass and show where the tail grips the stem.
Remark: "Leave the stem in. It shows how the fish stays put."
Safety: None.
Sources: floridamuseum.ufl.edu lined-seahorse.

### Blacksmith
In the game: kelp; 2 to 25 m; day; common; 0.15 to 0.3 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: This damselfish is blue-grey and has small dark spots towards the rear of the body. Blacksmith live around rocky reefs and kelp along the California and Baja California coast. By day they often gather above the reef and pick small drifting animals from the water.
Photo tip: Keep the camera at the side of the group and wait for a fish to turn with the reef behind it.
Remark: "The spots near the tail are clear. That is enough to pick it out."
Safety: None.
Sources: none given in the draft.

### Opah
In the game: deep water; 8 to 30 m; rare; 0.9 to 1.8 m long; rod and spear; about 242 coins.

Field note: The body is deep and round, with pale spots along the sides and red fins. Opah live in open seas and often swim well below the surface. A lowered camera may show one swimming with steady strokes of the fins behind its gills, which are set low on the sides.
Photo tip: Use a lowered camera and wait for one of the red side fins to extend against clear water.
Remark: "That red fin shows right down to where it joins the body."
Safety: None.
In the islands: At 8 to 30 m in the deep water, far shallower than the note's "well below the surface"; the fish can be caught.
Check: The tip needs a lowered camera. The game has none.
Sources: fisheries.noaa.gov opah.

### Great barracuda
In the game: wrecks, reefs; 2 to 25 m; uncommon; 0.8 to 1.6 m long; rod and spear; about 36 coins.

Field note: A pointed head and projecting lower jaw lead into a long silver body, often marked with dark blotches. Great barracudas live in warm seas around reefs, seagrass beds and mangrove shores. One may hang almost still in clear water before making a short, fast rush at a smaller fish.
Photo tip: Keep your distance and take a side view while the fish is holding still.
Remark: "Good profile of the jaw. The teeth show well enough from there."
Safety: Give it space, as it can bite and large fish may carry ciguatera toxin. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you. There is no toxin flag; it can be caught and sold.
In the islands: At the wrecks and reefs only, 2 to 25 m. The note also names seagrass and mangrove shores, which are not in its zones.
Sources: none given in the draft.

### Tarpon
In the game: flats, open water; 1 to 12 m; dusk; uncommon; 1 to 2 m long; rod and spear; about 66 coins.

Field note: Large silver scales cover the sides, and the lower jaw points up from the mouth. Atlantic tarpon live in warm coastal waters and enter bays, estuaries and rivers. A quiet watcher may see one roll at the surface to gulp air before it slips back under.
Photo tip: Watch a quiet stretch of water from the bank and frame the ripple where a fish rolls.
Remark: "You saw it take air. Put that in the notes with the photograph."
Safety: Give hooked tarpon room, as they can leap and strike a person. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
Sources: floridamuseum.ufl.edu florida-bay.

### Peacock flounder
In the game: flats, reefs; 1 to 20 m; uncommon; 0.25 to 0.45 m long; spear; about 12 coins.

Field note: Blue rings mark the upper side of this flat fish, and both eyes sit on that side. The peacock flounder lives on sand and rubble near tropical western Atlantic reefs. One can alter the shade and pattern of its skin as it settles against a patch of seabed.
Photo tip: Watch a boundary between pale sand and dark rubble for the fish to move across it.
Remark: "The rings are still visible over the darker ground. Leave some of that ground in the print."
Safety: None.
Sources: none given in the draft.

### Nurse shark
In the game: reefs; 2 to 25 m; night; uncommon; 1.702 to 2.898 m long; rod; release only: measured, photographed and let go.

Field note: A broad, blunt head carries two short barbels beside the mouth, and the tail has a long upper lobe. The nurse shark lives in warm Atlantic waters, often on reefs and in shallow bays. Several may spend the day resting together beneath a ledge before coming out to feed at night.
Photo tip: Stay outside the ledge and take a side view with the barbels clear of the shadow.
Remark: "I can see both barbels in that one. Leave the sand beneath the head in the print."
Safety: Give resting sharks room, as a nurse shark can bite and hold on if disturbed.
Sources: floridamuseum.ufl.edu nurse-shark.

### Caribbean spiny lobster
In the game: reefs, wrecks; 2 to 30 m; night; uncommon; 0.2 to 0.45 m long; spear, hand and trap; about 21 coins.

Field note: Long, stiff antennae project from a mottled shell, and the front legs lack the large crushing claws of a clawed lobster. Caribbean spiny lobsters shelter in reef crevices in the tropical western Atlantic. After dark they walk across the bottom to feed, feeling ahead with their antennae.
Photo tip: Wait outside the shelter near dusk and leave room in the frame for the full antennae.
Remark: "You left a good margin in front. It used most of it."
Safety: The shell spines can puncture skin.
Sources: none given in the draft.

### Blue crab
In the game: flats, kelp; 0.5 to 10 m; common; 0.12 to 0.22 m long; spear, hand and trap; about 10 coins.

Field note: The wide olive shell ends in a long point on each side, and the back legs have flat paddles. Blue crabs live along western Atlantic coasts, especially in estuaries and bays. A crab can beat those paddles to swim away from the bottom and settle elsewhere.
Photo tip: Wait for a side view over open sand with both rear paddles clear.
Remark: "Those back legs show why it does so well away from the bottom."
Safety: Keep fingers clear of the claws.
Sources: none given in the draft.

### Queen conch
In the game: flats, reefs; 1 to 20 m; uncommon; 0.15 to 0.3 m long; hand; about 21 coins.

Field note: The adult shell has a broad flared lip, often pink on the inside. Queen conchs live on sandy bottoms and in seagrass beds in the Caribbean and nearby waters. A conch can dig the hard tip of its foot into the sand and heave the whole shell forwards.
Photo tip: Wait at sand level for the eyes to come out beneath the lip.
Remark: "You got the eyes under the lip. That is the part the empty shells leave out."
Safety: None.
Sources: fisheries.noaa.gov queen-conch.

### Long-spined sea urchin
In the game: reefs, flats; 1 to 15 m; common; 0.08 to 0.14 m long; hand; about 6 coins.

Field note: The Caribbean long-spined sea urchin has a small dark body surrounded by fine spines that reach well beyond it. It lives on reefs in the tropical western Atlantic. At night it may leave a crack in the rock and graze algae from the exposed reef surface.
Photo tip: Frame the whole animal from outside the reach of its spines as it comes out to graze.
Remark: "I am glad you left some water round it. The longest spines only just fit."
Safety: The brittle spines can puncture skin and break off in the wound. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you. It can be gathered by hand.
Sources: none given in the draft.

### Cushion sea star
In the game: flats, reefs; 0.5 to 20 m; common; 0.2 to 0.4 m long; protected, cannot be caught.

Field note: The Caribbean cushion sea star has five thick arms and raised knobs that often show darker than the rest of the body. It lives on shallow sandy bottoms and in seagrass beds in the tropical western Atlantic. A quiet watcher may see it creep across a patch of bare sand.
Photo tip: Take a low side view when the raised knobs stand out against open water.
Remark: "From that height I can see how far the knobs stand up."
Safety: None.
Check: The note has it creeping across sand. The species file gives it the behaviour "sessile".
Sources: none given in the draft.

### Moon jelly
In the game: open water, reefs, kelp; 0.5 to 15 m; common; 0.15 to 0.35 m long; protected, cannot be caught.

Field note: Four pale rings or horseshoes usually show through the clear bell, and short tentacles fringe its edge. Moon jellies occur in coastal waters, where several can drift together in a sheltered bay. Each moves by pulsing its bell, though the current often carries it farther than those small strokes do.
Photo tip: Photograph down into still water with the four rings clear of reflections.
Remark: "All four rings are there. The one at the back nearly went with the glare."
Safety: None.
Sources: none given in the draft.

### Common octopus
In the game: reefs, wrecks; 1 to 30 m; night; uncommon; 0.4 to 1 m long; spear and trap; about 26 coins.

Field note: Eight arms surround a rounded body that can change colour and grow rough-looking against stone. The common octopus lives in the eastern Atlantic and Mediterranean, often in dens on rocky coastal bottoms. A diver may see one carry shells or stones to the entrance and pull them into place.
Photo tip: Keep the den entrance clear and photograph the octopus from the side as it reaches out.
Remark: "Leave the stones in the frame. They show what it has been doing with its arms."
Safety: Leave it in place, as it can bite if handled. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
Sources: none given in the draft.

### Donkey dung sea cucumber
In the game: flats, reefs; 1 to 25 m; common; 0.25 to 0.5 m long; hand; about 10 coins.

Field note: The body is dark, thick and roughly cylindrical, with a softer underside that stays against the bottom. This sea cucumber lives in shallow Caribbean waters on sand, rubble and seagrass beds. It takes in sediment with its mouth tentacles and leaves small heaps of processed sand behind.
Photo tip: Set the frame low enough to show the mouth tentacles and the sand they are gathering.
Remark: "The tentacles are out in that one. Most of my old photographs just show the back."
Safety: None.
Sources: sta.uwi.edu Holothuria_mexicana.

### Raccoon butterflyfish
In the game: reefs; 1 to 30 m; dusk; common; 0.13 to 0.2 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: A dark band crosses the eye, with a pale band just behind it and a yellow body marked by darker lines. Raccoon butterflyfish live on Indo-Pacific reefs, often near ledges and crevices. After dusk a fish may move along the reef face picking small animals from cracks.
Photo tip: At dusk, wait beside a ledge for a fish to turn its face towards open water.
Remark: "That pale band behind the eye shows as well as the dark one."
Safety: None.
Sources: australian.museum racoon-butterflyfish.

### Emperor angelfish
In the game: reefs; 3 to 60 m; day; uncommon; 0.25 to 0.4 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: An adult has narrow yellow stripes across a blue body and a dark band through the eye. The juvenile has curved pale bands on a dark body. Emperor angelfish live on tropical Indo-Pacific reefs, where adults work along reef faces and pick at sponges and other growth.
Photo tip: Wait beside a reef face and take a side view while the fish pauses to feed.
Remark: "Put that beside the juvenile. It is easier to believe when you see them together."
Safety: None.
In the islands: Not in the home sea. Since 9 December it is kept in the data for the far coral chain (Phase 11), so nothing spawns, fishes, sells or lists it now.
In the islands: Only the adult is made (0.25 to 0.4 m); there is no juvenile with curved bands.
Sources: australian.museum emperor-angelfish.

### Queen angelfish
In the game: reefs; 2 to 70 m; day; uncommon; 0.25 to 0.45 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: The blue and yellow body narrows to a yellow tail, and a dark spot ringed with blue sits high on the forehead. Queen angelfish live on reefs in the tropical western Atlantic. An adult may work slowly along a reef face and take small bites from exposed sponges.
Photo tip: Wait beside the reef for a fish to turn its forehead towards the light as it feeds.
Remark: "There is the blue ring above the eyes. I will keep the head at that size."
Safety: None.
Sources: none given in the draft.

### Bluehead wrasse
In the game: reefs; 1 to 20 m; day; common; 0.08 to 0.15 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: A large male has a bright blue head, dark bars behind it and a greenish body. Smaller bluehead wrasses often show yellow instead. On Caribbean reefs, a large male may chase other males away from a patch of reef and return along much the same route.
Photo tip: Wait beside the reef for the large male to make its return pass.
Remark: "The blue stops where the bars begin. That will help with the colour plate."
Safety: None.
Check: The note says smaller fish show yellow. Whether the game draws a yellow form was not checked.
Sources: none given in the draft.

### Humphead wrasse
In the game: reefs; 2 to 60 m; day; rare; 0.8 to 1.8 m long; rod and spear; release only: measured, photographed and let go.

Field note: A large adult has thick lips and a rounded hump above the eyes, with dark lines running back from each eye. Humphead wrasses live on tropical Indo-Pacific reefs. One may work along the bottom picking up hard-shelled prey, then move on with slow strokes of its side fins.
Photo tip: Wait beside the reef for an adult to pass broadside with the forehead and eye markings clear.
Remark: "Those two marks behind the eye came through. The hump is not the only thing to look for."
Safety: None.
In the islands: Not in the home sea. Since 9 December it is kept in the data for the far coral chain (Phase 11), so nothing spawns, fishes, sells or lists it now.
Sources: none given in the draft.

### Blue-green chromis
In the game: reefs; 1 to 12 m; day; common; 0.05 to 0.09 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: The small body is pale blue to green, and the tail forks into two narrow lobes. Blue-green chromis gather above branching coral on Indo-Pacific reefs, where they pick drifting food from the water. When startled, the group can disappear into the branches and come back out together.
Photo tip: Hold still several metres from a coral head and wait for the group to rise above it.
Remark: "Leave the coral in. It explains where all those fish went."
Safety: None.
Sources: none given in the draft.

### Nassau grouper
In the game: reefs; 3 to 90 m; uncommon; 0.5 to 0.9 m long; rod and spear; release only: measured, photographed and let go.

Field note: Broad dark bars cross the pale sides, and a dark patch sits on top of the tail base. Nassau groupers live on reefs in the tropical western Atlantic. An adult may rest near a ledge and move out to take fish or crustaceans when they pass within reach.
Photo tip: Hold back from the ledge until the fish turns with the tail base in view.
Remark: "That last dark patch is clear. Keep it in if you trim the print."
Safety: Reef-caught fish can carry ciguatera toxin. In the game: There is no toxin flag; it can be caught and sold.
Sources: fisheries.noaa.gov nassau-grouper.

### Coral trout
In the game: reefs; 3 to 100 m; uncommon; 0.4 to 0.7 m long; rod and spear; about 48 coins.

Field note: Small blue spots cover the head and body of the common coral trout, whose colour ranges from olive brown to red. It lives on tropical reefs of the western Pacific. A diver may see one wait near coral cover before making a short rush at a smaller fish.
Photo tip: Hold still beside the reef and wait for a broadside view with the spots on the cheek in focus.
Remark: "You can see the spots on the head as well. That is a useful view."
Safety: Reef-caught coral trout can carry ciguatera toxin. In the game: There is no toxin flag; it can be caught and sold.
Sources: none given in the draft.

### Mutton snapper
In the game: reefs, flats; 3 to 60 m; common; 0.4 to 0.75 m long; rod and spear; about 31 coins.

Field note: A dark spot marks the upper side, and fine blue lines can show across the cheek below the eye. Mutton snappers live in the tropical western Atlantic around reefs and nearby sand or seagrass. A diver may see one search the bottom for crabs, shrimp and small fish.
Photo tip: Wait at the edge of a sandy patch for a side view that shows the cheek and dark spot.
Remark: "Those lines under the eye are worth a closer print."
Safety: Large reef-caught fish can carry ciguatera toxin. In the game: There is no toxin flag; it can be caught and sold.
Sources: floridamuseum.ufl.edu mutton-snapper.

### Bluestreak cleaner wrasse
In the game: reefs; 2 to 40 m; day; common; 0.07 to 0.12 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: A dark stripe runs from the snout through the eye and along the pale, slender body. Bluestreak cleaner wrasses keep stations on Indo-Pacific reefs where larger fish stop to be cleaned. A diver may see a wrasse pick at a visitor's skin or work around its open mouth.
Photo tip: Settle well back from a cleaning station and wait for a larger fish to stop there.
Remark: "Keep the visitor in the picture. It shows what the small fish is doing."
Safety: None.
Sources: none given in the draft.

### Bluestripe snapper
In the game: reefs, wrecks; 3 to 60 m; day; common; 0.2 to 0.35 m long; rod, spear, trap and cast net; about 8 coins.

Field note: Four blue lines run along the yellow sides, and the fins are yellow as well. This snapper lives on tropical Indo-Pacific reefs. A diver can see groups gathered in the shade by day, with the fish close enough together that the stripes seem to carry from one to the next.
Photo tip: Wait beside the mouth of a shaded recess for the group to turn into the light.
Remark: "Four stripes on that one. The rest of them can stay where they are."
Safety: None.
In the islands: Not in the home sea. Since 9 December it is kept in the data for the far coral chain (Phase 11), so nothing spawns, fishes, sells or lists it now.
Sources: none given in the draft.

### French grunt
In the game: reefs; 1 to 30 m; dusk; common; 0.18 to 0.3 m long; rod and spear; about 6 coins.

Field note: Narrow yellow stripes run across a pale body and angle downwards on the lower sides. French grunts live around reefs in the tropical western Atlantic and often gather in groups by day. At dusk they can leave the reef to feed on small animals over sand or seagrass.
Photo tip: Look beside a reef ledge in daylight and wait for a fish at the edge of the group to turn.
Remark: "The stripes below the middle are clear. Keep the lower half in the print."
Safety: None.
Sources: floridamuseum.ufl.edu french-grunt.

### Harlequin sweetlips
In the game: reefs; 3 to 30 m; day; uncommon; 0.35 to 0.6 m long; rod, spear and aquarium hand net; about 28 coins.

Field note: A small juvenile has large pale spots on a brown body, while an adult is pale with many dark spots. The young live in tropical Indo-Pacific lagoons. Watch a small one swim with its head down and sweep its fins from side to side in broad strokes.
Photo tip: Give a juvenile room to cross a clear patch and take the picture mid-turn.
Remark: "I will put the young one beside the adult. The pattern has turned inside out between the two."
Safety: None.
In the islands: Only the adult is made (0.35 to 0.6 m, reefs, 3 to 30 m); there is no juvenile.
Sources: australian.museum spotted-sweetlips.

### Queen triggerfish
In the game: reefs; 2 to 30 m; day; uncommon; 0.3 to 0.5 m long; rod and spear; about 25 coins.

Field note: Curved blue lines run back from the mouth across the face, and the front back fin has a stout spine. Queen triggerfish live around tropical western Atlantic reefs and nearby sand. One may blow water into the bottom to uncover prey or turn over a sea urchin before feeding.
Photo tip: Watch from outside the feeding patch and take the picture as the fish turns away from the sand.
Remark: "The lines on the face held their colour. The sand will settle in its own time."
Safety: Give nesting fish space, as they can charge and bite.
Sources: floridamuseum.ufl.edu queen-triggerfish.

### Peacock hind
In the game: reefs; 1 to 40 m; day; common; 0.3 to 0.5 m long; rod and spear; about 21 coins.

Field note: Small blue spots with dark rims cover the brown body, and pale bars may show towards the rear. Peacock hinds live on Indo-Pacific reefs and often stay near rock or coral cover. A fish may wait in a shaded spot and make a short rush to take a smaller fish.
Photo tip: Stay outside the shade and wait for the fish to turn far enough to light the cheek spots.
Remark: "The dark rims round the blue spots have come out well."
Safety: Reef-caught fish can carry ciguatera toxin. In the game: There is no toxin flag; it can be caught and sold.
In the islands: Not in the home sea. Since 9 December it is kept in the data for the far coral chain (Phase 11), so nothing spawns, fishes, sells or lists it now.
Sources: nas.er.usgs.gov 964.

### Powder blue tang
In the game: reefs; 2 to 25 m; day; common; 0.15 to 0.23 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: The sides are bright blue, with a black face, a white throat and a yellow fin along the back. Powder blue tangs live on shallow Indian Ocean reefs. One may make repeated passes across a patch of rock, cropping the short algae with quick bites as it goes.
Photo tip: Wait beside an exposed feeding patch for a side view that shows the white throat and yellow back fin.
Remark: "The white under the chin is clear. I will use that to set the colours on the plate."
Safety: The sharp spine near the tail can cut skin.
Sources: none given in the draft.

### Atlantic blue tang
In the game: reefs; 1 to 40 m; day; common; 0.15 to 0.3 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: An adult is blue, while a small juvenile is usually bright yellow. Atlantic blue tangs live on reefs in the tropical western Atlantic, where they crop algae from hard surfaces. A diver may see a group move over the reef together, each fish dipping its head to take a bite.
Photo tip: Hold still beside an algal patch and wait for a fish to turn after feeding.
Remark: "I will put the yellow youngster beside the blue adult in the guide."
Safety: The sharp spine at the base of the tail can cut skin. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
In the islands: Only the adult is made (0.15 to 0.3 m); there is no yellow juvenile.
Sources: none given in the draft.

### Bluespine unicornfish
In the game: reefs; 2 to 80 m; day; uncommon; 0.4 to 0.7 m long; spear; about 32 coins.

Field note: An adult has a horn projecting from the forehead and blue-edged spines on either side of the tail base. Bluespine unicornfish live on Indo-Pacific reefs and in lagoons. A diver may see one pull at coarse algae on the rock, then move on with the rest of its group.
Photo tip: Wait for an adult to turn broadside so the horn and tail base are both visible.
Remark: "You have shown the tail as well as the horn. I will need both."
Safety: The sharp spines at the tail base can cut skin.
Sources: none given in the draft.

### Foxface rabbitfish
In the game: reefs; 2 to 30 m; day; uncommon; 0.15 to 0.25 m long; spear; about 9 coins.

Field note: The body is usually yellow, with a long snout and a strong black and white pattern across the head. Foxface rabbitfish live on western Pacific reefs and in lagoons. A diver may see one graze algae from hard surfaces, stopping at several patches along the same piece of reef.
Photo tip: Wait at the side of an algal patch until the fish lifts its head and shows the full snout.
Remark: "That long face is plain in profile. I will keep this angle."
Safety: Do not handle it, as the fin spines are venomous. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
Sources: australian.museum foxface-siganus-vulpinus.

### Banggai cardinalfish
In the game: reefs; 1 to 6 m; day; rare; 0.045 to 0.08 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: Three dark bands cross the silver body, and white spots mark the long fins. This cardinalfish comes from shallow waters around the Banggai Islands of Indonesia, where groups shelter among sea urchin spines. The male carries the eggs in his mouth, which can look swollen while he broods them.
Photo tip: Watch a group from a short distance and wait for one fish to hold clear of the spines.
Remark: "Leave the urchin in. It shows where the fish were keeping."
Safety: None.
In the islands: On the reefs only, 1 to 6 m, rare, spear only. The real fish lives in one small island group; here it lives on the home reef, Palm Ring and the Lantern Cays.
Sources: none given in the draft.

### Longjaw squirrelfish
In the game: reefs, wrecks; 2 to 100 m; night; common; 0.2 to 0.35 m long; rod and spear; about 9 coins.

Field note: Pale lines run along the reddish sides, and the lower jaw projects below a large eye. Longjaw squirrelfish live around reefs in the tropical western Atlantic, where they shelter under ledges by day. After dark they come out to feed on small animals drifting in the water.
Photo tip: Wait outside a shaded ledge and take a side view when the fish shows its jaw.
Remark: "The jaw is clear of the shadow. That is what I was hoping for."
Safety: None.
Sources: biogeodb.stri.si.edu 3356.

### Longnose hawkfish
In the game: reefs; 10 to 100 m; day; rare; 0.09 to 0.13 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: A red pattern crosses the pale body in narrow bars, and the pointed snout projects well beyond the eyes. Longnose hawkfish live on Indo-Pacific reefs, often among the branches of sea fans or black coral. One may perch on a branch and make a short dart at passing prey.
Photo tip: Wait for the fish to settle on an outer branch with its snout clear of the fan.
Remark: "That is a good view of the perch. I can see where the fish was resting."
Safety: None.
Sources: australian.museum longnose-hawkfish.

### Neon goby
In the game: reefs; 3 to 40 m; day; common; 0.035 to 0.06 m long; aquarium hand net; never sold: let go, or kept alive for the aquarium.

Field note: A narrow blue stripe runs from the head along each dark side of this small fish. Neon gobies live on reefs in the tropical western Atlantic and often keep a cleaning station on a coral head. A diver may see one hop onto a visiting fish and pick at its skin.
Photo tip: Settle well back from the coral head and wait for a larger fish to stop at the station.
Remark: "The stripe was enough to find it. The other fish shows what it was doing there."
Safety: None.
Sources: none given in the draft.

### Painted frogfish
In the game: reefs; 1 to 60 m; uncommon; 0.1 to 0.25 m long; aquarium hand net; never sold: let go, or kept alive for the aquarium.

Field note: The squat body can take on several colours, and the fins beneath it look like short arms. Painted frogfish live on tropical reefs and often settle among sponges. One may walk a little way on its fins, then hold still and twitch the lure above its mouth.
Photo tip: Frame the head from the side and wait for the lure to lift clear of the sponge.
Remark: "The lure shows against the dark patch. I can see where it starts."
Safety: None.
Sources: australian.museum painted-anglerfish.

### Balloonfish
In the game: reefs, flats; 2 to 50 m; night; common; 0.2 to 0.35 m long; rod and spear; release only: measured, photographed and let go.

Field note: Long spines lie back along the rounded body, which has dark blotches and smaller spots. Balloonfish shelter around tropical reefs and often come out at night to feed on hard-shelled prey. When threatened, one can draw in water and swell until the spines stand away from the body.
Photo tip: Photograph the fish in its usual shape and wait for it to show the spines along its side.
Remark: "There is the fish as it usually looks. That is the photograph I wanted."
Safety: Leave it alone and do not eat it, as it can contain dangerous toxins. In the game: Nothing marks it as toxic: it has a price and can be sold. COOKING-TRADE.md says toxic species never go in the pot, and no flag says which.
Sources: floridamuseum.ufl.edu balloonfish.

### Longhorn cowfish
In the game: reefs, flats; 1 to 50 m; day; common; 0.15 to 0.3 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: Two horns project forwards above the eyes, and the body is enclosed in a box of hard plates. Longhorn cowfish live in Indo-Pacific lagoons and sheltered coastal waters. One may hover just above the bottom and blow a jet of water into the sand to uncover small prey.
Photo tip: Wait beside a sandy patch for the fish to turn so both horns stand clear of the background.
Remark: "Both horns show, and there is still sand in the water beneath it."
Safety: None.
Sources: georgiaaquarium.org longhorn-cowfish.

### Spotted trunkfish
In the game: reefs, flats; 1 to 30 m; day; common; 0.2 to 0.4 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: Dark spots cover the pale sides, and the body is stiff beneath a coat of bony plates. The spotted trunkfish lives around reefs in the tropical western Atlantic. It steers with small beats of its fins and can blow a puff of water into the sand to uncover food.
Photo tip: Wait by a sandy patch beside the reef and leave room in the frame for the puff of sand.
Remark: "The sand is still in the picture. That saves me drawing an arrow."
Safety: None.
Sources: none given in the draft.

### Bluespotted cornetfish
In the game: reefs, flats; 1 to 30 m; day; common; 0.8 to 1.5 m long; rod and spear; about 28 coins.

Field note: The body is long and narrow, with blue spots along the sides and a fine filament trailing from the tail. Bluespotted cornetfish live over Indo-Pacific reefs and nearby sand. One may hold almost still above the bottom before darting at a small fish or shrimp.
Photo tip: Use a wide frame to fit the tubular snout and the full tail filament.
Remark: "There is more tail than I would allowed for on the page."
Safety: None.
Sources: none given in the draft.

### Guineafowl puffer
In the game: reefs; 3 to 30 m; day; common; 0.25 to 0.45 m long; rod and aquarium hand net; release only: measured, photographed and let go.

Field note: Many guineafowl puffers are dark with small white spots, though some are bright yellow. They live on tropical Pacific and Indian Ocean reefs. A puffer can hover close to a coral head with quick movements of its small fins, then use its beak to bite off a piece.
Photo tip: Take a side view while the fish feeds in its usual shape.
Remark: "I will put the spotted one beside the yellow one. The heads are much the same."
Safety: Do not eat it, as it can contain potent toxins. In the game: No toxin flag exists, and it is release only, so it is never kept or eaten.
Check: The note says some are yellow. Whether the game draws a yellow form was not checked.
Sources: fishesofaustralia.net.au 849.

### Mandarinfish
In the game: reefs; 1 to 18 m; dusk; rare; 0.04 to 0.07 m long; aquarium hand net; never sold: let go, or kept alive for the aquarium.

Field note: Wavy blue and orange markings cover the body, and the small side fins often fan against the bottom. Mandarinfish live among rubble and branching coral in sheltered western Pacific reefs. Near dusk, a pair may rise together a short way above the reef to spawn before dropping back into cover.
Photo tip: Keep still beside the rubble at dusk and frame the water just above the hiding places.
Remark: "Both fish are clear of the rubble. That is a short moment to catch."
Safety: None.
Sources: none given in the draft.

### Yellowfin tuna
In the game: open water, deep water; 2 to 25 m; day; common; 0.9 to 1.6 m long; rod and spear; about 147 coins.

Field note: A dark blue back shades into silver sides, with yellow finlets in a row towards the tail. Large adults have long, swept yellow fins above and below the body. In warm open seas, a school may rush small fish at the surface and leave patches of water breaking behind it.
Photo tip: From the boat, frame the clean water beside a feeding school and wait for a fish to turn.
Remark: "You got the finlets sharp. That is a quick fish to ask a favour of."
Safety: None.
Sources: none given in the draft.

### Albacore
In the game: open water, deep water; 3 to 30 m; day; common; 0.7 to 1.2 m long; rod and spear; about 68 coins.

Field note: The long fins behind the gills reach well back along the sides of this silver tuna. Albacore travel in schools through temperate and subtropical seas, often far from land. A feeding school can break the surface as the fish come up after anchovies or other small fish.
Photo tip: Watch from the boat for a fish turning on its side at the edge of a feeding school.
Remark: "Those long fins show right to the tips. I can use that."
Safety: None.
Sources: fisheries.noaa.gov/species/north-atlantic-albacore-tuna.

### Bigeye tuna
In the game: deep water, open water; 6 to 40 m; uncommon; 1.1 to 2 m long; rod and spear; about 400 coins.

Field note: A large eye stands out on the head, and the thick body narrows sharply towards the tail. Bigeye tuna live in tropical and warm temperate oceans and can feed well below the sunlit surface. Young fish sometimes gather with other tunas around floating objects, where a fisher may see them pass.
Photo tip: Use a camera below the surface and wait for a side view with the eye and full body in frame.
Remark: "I can judge the eye against the head there. That is a useful angle."
Safety: None.
Sources: none given in the draft.

### Little tunny
In the game: open water, reefs; 1 to 12 m; day; common; 0.5 to 0.9 m long; rod and spear; about 17 coins.

Field note: Dark, winding marks cross the rear of the back, and several dark spots sit below the fin behind the gills. Little tunny live in warm Atlantic coastal waters and also occur in the Mediterranean. A feeding school may send small fish jumping ahead of it at the surface.
Photo tip: From the boat, wait for a fish to roll enough to show the spots beneath the fin.
Remark: "The spots are there below the fin. That settles which fish we are looking at."
Safety: None.
Sources: floridamuseum.ufl.edu little-tunny.

### Atlantic bonito
In the game: open water; 1 to 12 m; day; common; 0.45 to 0.75 m long; rod and spear; about 13 coins.

Field note: Dark stripes slant across the upper back of this narrow, silver-sided fish. Atlantic bonito live in coastal and offshore waters of the Atlantic and also occur in the Mediterranean. They hunt in schools and can drive small fish to the surface, where a fisher may see the whole patch break at once.
Photo tip: Watch the edge of the surface disturbance from the boat for a fish turning side-on.
Remark: "Those slanting stripes are clear even through the spray."
Safety: None.
Sources: none given in the draft.

### King mackerel
In the game: open water, reefs; 1 to 20 m; day; common; 0.7 to 1.4 m long; rod and spear; about 57 coins.

Field note: The body is long and silver, and a row of small finlets runs back to the forked tail. The line along the side drops sharply below the second back fin. King mackerel live in warm western Atlantic coastal waters and sometimes leap clear while chasing small fish near the surface.
Photo tip: From the boat, watch the edge of a feeding patch for a fish turning broadside.
Remark: "The drop in that side line shows plainly. Keep the whole fish in the print."
Safety: Keep fingers away from the sharp teeth, even after landing the fish.
Sources: none given in the draft.

### Narrow-barred Spanish mackerel
In the game: open water, reefs; 1 to 25 m; day; uncommon; 0.9 to 1.8 m long; rod and spear; about 104 coins.

Field note: Many narrow, often wavy bars run down the silver sides, and small finlets lead towards a deeply forked tail. This mackerel lives in warm Indo-West Pacific coastal seas. It hunts smaller fish and may pursue them into surface waters, where a fisher can sometimes see the chase break the surface.
Photo tip: From the boat, look for a broadside turn at the edge of a school of small fish.
Remark: "The bars stay narrow even down near the belly. That shows well here."
Safety: The sharp teeth can cut, and some catches carry ciguatera toxin. In the game: There is no toxin flag; it can be caught and sold.
Sources: ciesm.org Scomberomorus_commerson.

### Atlantic mackerel
In the game: kelp; 1 to 10 m; day; common; 0.28 to 0.42 m long; rod, spear and cast net; about 6 coins.

Field note: Dark wavy bars cross the blue-green back, and the lower sides are plain silver. Atlantic mackerel live on both sides of the North Atlantic and come into coastal waters in schools. A fisher may see them feeding close to the surface when they find a patch of small fish.
Photo tip: Look down from the boat and take the picture just before the fish turns away.
Remark: "That is the back I wanted. The silver belly would tell me less."
Safety: None.
Sources: none given in the draft.

### Giant trevally
In the game: reefs, open water; 1 to 30 m; uncommon; 0.7 to 1.4 m long; rod and spear; about 145 coins.

Field note: A steep forehead gives this thick-bodied jack a blunt profile, and the tail forks deeply. Giant trevallies live around tropical Indo-Pacific reefs and pass through channels between them. A diver may see one leave the reef edge at speed and drive a school of small fish into open water.
Photo tip: Hold well to one side of a channel and wait for the fish to turn across the current.
Remark: "That steep forehead came out well. I can place the fish from that alone."
Safety: Reef-caught fish can carry ciguatera toxin. In the game: There is no toxin flag; it can be caught and sold.
Sources: none given in the draft.

### Bluefin trevally
In the game: reefs, open water; 1 to 25 m; day; common; 0.4 to 0.8 m long; rod and spear; about 30 coins.

Field note: Bright blue fins and small blue spots stand out on the silver sides of an adult. Bluefin trevallies live around tropical Indo-Pacific reefs and range over the sand beside them. One may sweep along a reef edge and rush at small fish that stray into open water.
Photo tip: Wait at the edge of a sand channel for a broadside pass in daylight.
Remark: "The blue carries right out to the fin tips. That came through well."
Safety: Large reef-caught fish can carry ciguatera toxin. In the game: There is no toxin flag; it can be caught and sold.
Sources: none given in the draft.

### Rainbow runner
In the game: open water, reefs; 2 to 30 m; day; common; 0.6 to 1.1 m long; rod and spear; about 37 coins.

Field note: A yellow stripe runs along the slender body between two blue lines, and the tail is deeply forked. Rainbow runners live in warm open seas and often gather around islands, offshore reefs and floating objects. A school may rush through small fish near the surface, then draw together again.
Photo tip: Watch from the boat and take a side view when the nearest fish turns into the light.
Remark: "The yellow line is clear between the two blue ones. That is the print I will use."
Safety: None.
Sources: none given in the draft.

### Blue runner
In the game: reefs, open water, wrecks; 1 to 25 m; day; common; 0.28 to 0.5 m long; rod and spear; about 9 coins.

Field note: The back is blue-green or grey, and the silver sides narrow towards a deeply forked tail. Hard scales line the straight rear part of the lateral line. Blue runners live in warm Atlantic waters and often pass reefs or buoys in schools as they search for smaller fish.
Photo tip: Hold the frame beside a buoy and wait for the school to pass through water clear of the mooring line.
Remark: "The tail and the hard scales are both there. One photograph will do."
Safety: None.
Sources: none given in the draft.

### Pilotfish
In the game: open water, deep water; 1 to 30 m; common; 0.3 to 0.55 m long; rod and spear; release only: measured, photographed and let go.

Field note: Broad dark bars cross the silvery body, and the tail is deeply forked. Pilotfish live in warm open seas and often travel close to sharks or other large animals. A watcher may see several keeping pace beside a shark, turning with it and slipping back into place along its sides.
Photo tip: Use a longer lens and frame one fish against clear water as it comes away from its companion.
Remark: "The little striped one is the one I am after. You have got it clear."
Safety: None.
Sources: none given in the draft.

### Blackfin tuna
In the game: open water, reefs; 1 to 20 m; day; common; 0.5 to 0.9 m long; rod and spear; about 25 coins.

Field note: A bronze stripe can show on the upper side beneath the dark back, and the finlets are dusky. Blackfin tuna live in the warm western Atlantic, often around islands and along the edge of the continental shelf. Schools may chase baitfish to the surface in short, crowded bursts.
Photo tip: Frame the edge of a feeding school where one fish might turn without others in front of it.
Remark: "You have caught the bronze stripe. It goes dull once the fish is out of the water."
Safety: None.
Sources: none given in the draft.

### Ocean sunfish
In the game: open water, deep water; 1 to 35 m; day; rare; 1.2 to 2.6 m long; protected: rod only, then measured, photographed and let go.

Field note: The tall, flattened body ends in a blunt fringe in place of a forked tail. Ocean sunfish live in temperate and tropical seas and often range far offshore. A fisher may see one lying on its side at the surface or swimming upright with the tall back fin showing.
Photo tip: Keep the boat back and use a wide frame when the fish turns upright.
Remark: "The back end is all there. It does finish rather abruptly."
Safety: None.
Sources: montereybayaquarium.org ocean-sunfish.

### Giant oarfish
In the game: deep water, open water; 12 to 40 m; rare; 2.5 to 8 m long; protected, cannot be caught.

Field note: The body is a long silver ribbon, and the first rays of the red back fin rise above the head. Giant oarfish live in open water, usually well below the surface. Deep cameras have recorded them hanging nearly upright and moving by rippling the long fin along the back.
Photo tip: With a deep-water camera, leave room above the head for the long red fin rays.
Remark: "We will turn the page sideways. It would be a shame to cut the fin off."
Safety: None.
In the islands: At 12 to 40 m in the deep and open water, far shallower than the real fish's usual depth; never caught.
Check: The tip needs a deep-water or lowered camera. The game has none.
Sources: australian.museum oarfish-regalecus-glesne.

### Bluefish
In the game: open water, flats; 1 to 12 m; common; 0.4 to 0.8 m long; rod and spear; about 16 coins.

Field note: A blue-green back shades into silver sides above a wide mouth lined with sharp teeth. Bluefish live in temperate and subtropical seas and often enter coastal bays. A hunting school can drive baitfish against the surface, where a fisher may see several fish strike in quick succession.
Photo tip: Keep the camera on the edge of the breaking water for a clear view of the next fish through.
Remark: "The mouth shows plainly enough. We can leave the teeth where they are."
Safety: Keep fingers away from the mouth, as a landed fish can bite.
Sources: none given in the draft.

### Atlantic herring
In the game: kelp; 1 to 8 m; common; 0.2 to 0.34 m long; rod, spear, cast net and night dip net; about 3 coins.

Field note: The sides are bright silver, the back is dark, and the tail forks sharply. Atlantic herring live in both coastal and offshore waters of the North Atlantic. They gather in schools that can flash across the water when many fish turn and catch the light at the same time.
Photo tip: Keep the camera on the edge of the school and wait for the next turn.
Remark: "I can make out the fish at the edge. The middle can stay silver."
Safety: None.
Sources: none given in the draft.

### Atlantic horse mackerel
In the game: kelp; 1 to 15 m; day; common; 0.22 to 0.4 m long; rod and spear; about 4 coins.

Field note: A dark mark sits near the upper edge of the gill cover, and hard scales form a raised row towards the tail. Atlantic horse mackerel live over the continental shelf in the eastern Atlantic and Mediterranean. A fisher may see a school turn together as it pursues small prey.
Photo tip: Wait for a side view in slanting light so the raised scales cast small shadows.
Remark: "The hard scales show up well. They are easier to feel than to photograph."
Safety: None.
Sources: fao.org/4/t0438e/T0438E11.pdf#page=5.

### Escolar
In the game: deep water, open water; 15 to 40 m; night; uncommon; 0.7 to 1.4 m long; rod and spear; about 50 coins.

Field note: The body is long and dark, with a line of small finlets between the main fins and the tail. Escolar live in deep offshore waters in warm and temperate seas. They can move up into shallower water at night to feed on fish, squid and other prey.
Photo tip: Use a lowered camera offshore after dark and look for a side view with the finlets in silhouette.
Remark: "Those little fins are sharp enough to count on the print."
Safety: The flesh contains wax esters that can cause severe digestive upset. [canada.ca escolar-adverse-reactions] In the game: Nothing marks the flesh as harmful. The fish has a price and can be sold.
Check: The tip needs a deep-water or lowered camera. The game has none.
Sources: none given in the draft.

### Longnose lancetfish
In the game: deep water, open water; 10 to 40 m; uncommon; 0.6 to 1.5 m long; rod and spear; about 10 coins.

Field note: A tall fin rises along the back of this long silver fish, and large teeth stand out in the narrow jaws. Lancetfish live in open oceans and occur from near the surface to deep water. They take fish and squid and sometimes turn up on offshore fishing lines.
Photo tip: If one comes up on a line, photograph it from aboard while it is still alongside.
Remark: "You caught the fin before it folded. That is often the part we miss."
Safety: Keep hands clear of the long teeth.
Sources: fs.fish.govt.nz AEBR-333-2024 p104.

### Largehead hairtail
In the game: open water, flats, deep water; 2 to 30 m; night; common; 0.7 to 1.4 m long; rod and spear; about 11 coins.

Field note: The silver body narrows to a fine point, and a long fin runs along most of the back. Largehead hairtail live in warm and temperate coastal seas, often over muddy ground. In the water they can hang nearly upright with the head uppermost as they wait for prey.
Photo tip: Use a lowered camera and leave room below the head for the long tapering body.
Remark: "I will turn the page for that one. The tail needs the full length."
Safety: Keep fingers away from the long, sharp teeth.
Check: The tip needs a lowered camera. The game has none.
Sources: fao.org e9163e p21.

### Lanternfish
In the game: deep water, open water; 12 to 40 m; night; common; 0.07 to 0.11 m long; protected, cannot be caught.

Field note: Small light organs form rows along the belly and sides, in patterns that differ from one kind of lanternfish to another. Many spend the day in deep, dim water. After dusk they rise towards the surface to feed on small drifting animals and descend again before daylight.
Photo tip: Lower a camera after dusk and look for a side view that shows the rows of light organs.
Remark: "The lower row is clear. I will count it from the print."
Safety: None.
In the islands: Only at night, 12 to 40 m, in the deep and open water, in schools; never caught. The real fish spends the day deeper still.
Check: The tip needs a lowered camera. The game has none.
Sources: australian.museum lanternfishes.

### Marine hatchetfish
In the game: deep water; 14 to 40 m; common; 0.04 to 0.07 m long; protected, cannot be caught.

Field note: The silver body is deep at the front and narrow towards the tail, with small light organs underneath. Marine hatchetfishes live in the dim waters below the sunlit surface. Light from the belly can help hide the fish's outline from animals looking upwards into the faint daylight.
Photo tip: With a lowered camera, look for a side view that shows the deep front of the body and the lights beneath it.
Remark: "The underside shows where the lights sit. I will put the sketch beside it."
Safety: None.
In the islands: At 14 to 40 m in the deep water, shallower than the real fish's dim home; never caught.
Check: The tip needs a lowered camera. The game has none.
Sources: none given in the draft.

### Deep sea anglerfish
In the game: deep water; 20 to 40 m; uncommon; 0.1 to 0.18 m long; protected, cannot be caught.

Field note: In many deep-sea anglerfish, the female has a wide mouth and a lure on a stalk above the head. These fishes live far below the sunlit surface. When a deep camera finds one in open water, the fish may hang almost still with the lure held out in front.
Photo tip: Use a deep-water camera and leave space in front of the mouth for the whole stalk.
Remark: "The stalk is clear against the water. I can see where it joins the head."
Safety: None.
In the islands: At 20 to 40 m in the deep water, far shallower than the real fish's home; never caught.
Check: The tip needs a deep-water or lowered camera. The game has none.
Sources: none given in the draft.

### Golden redfish
In the game: deep water; 18 to 40 m; common; 0.3 to 0.6 m long; rod and spear; about 20 coins.

Field note: The adult is orange-red, with large eyes and a row of stiff spines along the back. Golden redfish live in cold North Atlantic waters, often well below ordinary diving depths. A camera lowered towards the fishing grounds may show several holding in the water above the seabed.
Photo tip: Use a lowered camera and wait for a side view clear of the other fish.
Remark: "The colour held at that depth. So did your camera line, by the look of it."
Safety: The stiff fin spines can puncture skin. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
In the islands: In the deep water at 18 to 40 m, shallower than the real fish, so a diver can see them; the real fish is often far deeper.
Check: The tip needs a lowered camera. The game has none.
Sources: hi.no golden-redfish.

### Common fangtooth
In the game: deep water; 25 to 40 m; uncommon; 0.1 to 0.16 m long; protected, cannot be caught.

Field note: The adult is a small dark fish with a deep head and long teeth that stand out against the mouth. Common fangtooths live in deep waters across much of the world's oceans. A deep camera may catch one swimming clear of the seabed, where it hunts fish and crustaceans in open water.
Photo tip: Use a deep-water camera and wait for a side view with the jaw clear against open water.
Remark: "There is room around the jaw in that one. The teeth need it."
Safety: None.
In the islands: At 25 to 40 m in the deep water, far shallower than the real fish's deep home; never caught.
Check: The tip needs a deep-water camera. The game has none.
Sources: none given in the draft.

### Barreleye
In the game: deep water; 25 to 40 m; rare; 0.1 to 0.15 m long; protected, cannot be caught.

Field note: Two green tubular eyes sit inside a transparent dome on top of the head. This barreleye lives in deep Pacific waters where little daylight reaches it. A deep camera can show it holding almost still, with the eyes directed upwards as it watches the water above for food.
Photo tip: Use a deep-water camera and wait for a side view that shows the whole clear dome.
Remark: "The green tubes are the eyes. I will mark them on the print."
Safety: None.
In the islands: At 25 to 40 m in the deep water, shallow enough for daylight to reach, where the note says little daylight reaches it.
Check: The tip needs a deep-water camera. The game has none.
Sources: montereybayaquarium.org barreleye.

### Dungeness crab
In the game: kelp; 2 to 60 m; common; 0.14 to 0.23 m long; hand and trap; about 15 coins.

Field note: The broad shell is reddish brown to purplish above, and the stout claws usually have pale tips. Dungeness crabs live along the eastern North Pacific coast on sandy or muddy bottoms, including in bays and estuaries. One can work itself backwards into soft sand until most of the shell is covered.
Photo tip: Watch from just above the bottom and take the picture before the shell disappears into the sand.
Remark: "You got the pale claw tips before it tucked them away."
Safety: Keep your fingers clear of the claws.
Sources: none given in the draft.

### Florida stone crab
In the game: flats, reefs; 1 to 30 m; night; common; 0.1 to 0.16 m long; hand and trap; about 19 coins.

Field note: Two heavy claws with black tips sit in front of a broad brownish shell. Florida stone crabs live in shallow western Atlantic waters around rocks, oyster beds and seagrass. A crab may sit just inside its burrow and reach out to seize a snail or other prey with a claw.
Photo tip: Keep the burrow open in the frame and wait for the black claw tips to come into view.
Remark: "Those tips came out clearly. I can see why you left the rest of the crab in its hole."
Safety: The claws can crush fingers.
Sources: none given in the draft.

### Japanese spider crab
In the game: deep water; 50 to 300 m; rare; 0.25 to 0.4 m long; hand and trap; about 129 coins.

Field note: Very long legs spread from a relatively small orange shell that often has lighter markings. Japanese spider crabs live on the seabed off Japan, often at depths beyond ordinary diving. A lowered camera can show one walking across the bottom, lifting each long leg clear before setting it down again.
Photo tip: Keep the lowered camera wide and wait for the crab to cross a clear patch of seabed.
Remark: "All the feet fit. I would allowed for fewer of them on the page."
Safety: Keep clear of the claws if the crab is brought up in fishing gear.
Check: The tip needs a deep-water or lowered camera. The game has none.
Sources: montereybayaquarium.org japanese-spider-crab.

### American lobster
In the game: kelp; 4 to 120 m; night; uncommon; 0.25 to 0.5 m long; hand and trap; about 52 coins.

Field note: The shell is usually greenish brown, with one broad crushing claw and one narrower claw for cutting. American lobsters live on the north-west Atlantic seabed and shelter among rocks or in burrows. At night one may come out to search the bottom, sweeping its long antennae ahead as it walks.
Photo tip: Stay outside the shelter and wait for both claws to come into view.
Remark: "Both claws in one photograph. That saves a drawing."
Safety: The claws can crush fingers.
Sources: none given in the draft.

### Mediterranean slipper lobster
In the game: reefs, wrecks; 4 to 100 m; night; uncommon; 0.25 to 0.45 m long; hand and trap; about 48 coins.

Field note: The body is broad and flattened, with short, plate-like antennae across the front of the head. Mediterranean slipper lobsters live around rocky shores and under ledges in the Mediterranean and nearby Atlantic. They often stay in shelter during daylight and walk out across the bottom after dark.
Photo tip: Wait at the edge of a rocky shelter after dusk for a front view of the flat antennae.
Remark: "Those plates at the front are clear. They do look different from ordinary antennae."
Safety: None.
Sources: academic.oup.com icesjms 72 i147.

### Ornate rock lobster
In the game: reefs; 1 to 25 m; night; common; 0.25 to 0.45 m long; spear, hand and trap; about 29 coins.

Field note: Pale and dark bands run along the legs, and long antennae reach well beyond the head. Ornate rock lobsters live in tropical Indo-Pacific coastal waters, where they shelter beneath rock and coral. At night one may leave its crevice and walk over the bottom, feeling ahead with its antennae.
Photo tip: Watch the edge of a reef shelter near dusk and leave space in front of the head.
Remark: "The bands on the legs are sharp. The antennae used up most of the rest."
Safety: The shell spines can puncture skin.
Sources: none given in the draft.

### Banded coral shrimp
In the game: reefs, wrecks; 2 to 40 m; common; 0.04 to 0.08 m long; protected, cannot be caught.

Field note: Red and white bands mark the body and limbs, while long white antennae extend well beyond the claws. Banded coral shrimp live in cracks and beneath overhangs on tropical reefs. One may stand at the mouth of its shelter and pick material from a fish that stops to be cleaned.
Photo tip: Keep back from the crevice and frame the antennae before the shrimp steps out.
Remark: "The antennae fit. I usually get the shrimp and half the rest."
Safety: None.
Sources: none given in the draft.

### Pederson cleaner shrimp
In the game: reefs; 1 to 30 m; common; 0.03 to 0.05 m long; protected, cannot be caught.

Field note: The body is nearly transparent, with purple markings and long pale antennae. Pederson cleaner shrimps live with sea anemones on tropical western Atlantic reefs. One may wave its antennae from the anemone and climb onto a fish that stops to have small parasites picked from its skin.
Photo tip: Hold still well outside the station and frame the shrimp when it climbs onto a visiting fish.
Remark: "On the fish you can see right through the shrimp. That dark background helped."
Safety: None.
Sources: caribreef.org pederson-cleaner-shrimp.

### Peacock mantis shrimp
In the game: reefs; 3 to 40 m; day; uncommon; 0.1 to 0.17 m long; protected, cannot be caught.

Field note: Bright green and orange colours mark the body, and the stalked eyes can turn independently. Peacock mantis shrimps live in burrows near reefs in the Indo-Pacific. One may bring a snail or crab to the burrow and break the shell with quick blows from its clubbed front limbs.
Photo tip: Use a close lens from outside the burrow and wait for the eyes or clubs to come into view.
Remark: "Those two eyes were looking different ways. Your photograph makes it quite plain."
Safety: Keep hands clear, as the striking limbs can cause a serious injury. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you. It is also protected and cannot be caught.
Sources: montereybayaquarium.org peacock-mantis-shrimp.

### Blue-legged hermit crab
In the game: flats, reefs; 0.3 to 8 m; common; 0.02 to 0.04 m long; protected, cannot be caught.

Field note: Blue bands mark the walking legs, and the crab carries its soft abdomen inside an empty snail shell. It lives in shallow tropical western Atlantic waters among rocks, rubble and reef growth. A diver may see one picking food from the bottom before dragging its shell on to the next patch.
Photo tip: Set the camera near the bottom and wait for the walking legs to come clear of the shell.
Remark: "The shell can go in the background. It is the legs I am after."
Safety: None.
Sources: none given in the draft.

### Giant tiger prawn
In the game: flats; 1 to 30 m; night; common; 0.18 to 0.3 m long; hand and trap; about 10 coins.

Field note: Broad dark bands cross the shell and tail, and long antennae project ahead of the head. Adult giant tiger prawns live on sandy or muddy coastal bottoms in the Indo-West Pacific. They can bury themselves during the day and come out after dark to search the bottom for food.
Photo tip: Look over soft ground after dusk and leave room in front of the prawn for its antennae.
Remark: "The bands show right across the tail. That will do for the plate."
Safety: None.
Sources: fao.org gianttigerprawn.

### Giant clam
In the game: reefs; 1 to 20 m; day; rare; 0.4 to 1 m long; protected, cannot be caught.

Field note: The heavy shell has a deeply wavy edge, and the exposed mantle can be mottled in blue, green or brown. Giant clams live on shallow Indo-Pacific reefs where daylight reaches them. A passing shadow can make the mantle draw in and the two halves of the shell move closer together.
Photo tip: Approach from the side without casting a shadow and photograph the mantle while it is spread.
Remark: "The shell edge is clear all the way round the mantle. I will keep that view."
Safety: None.
Sources: none given in the draft.

### Blue mussel
In the game: kelp; 0.3 to 20 m; common; 0.05 to 0.09 m long; hand; about 1 coin.

Field note: The shell is narrow at the hinge and rounded at the far end, with a dark blue or black surface. Blue mussels live on North Atlantic shores and fasten to rock or one another by tough threads. Under water they open the shell a little to filter food.
Photo tip: At low tide, use a side view to show the threads where a mussel meets the rock.
Remark: "The threads are just visible. That is the part I wanted for the guide."
Safety: Mussels from unsafe waters can contain toxins that cooking does not remove. In the game: Nothing marks them as unsafe. They can be gathered and sold, and the Gull and Anchor kitchen orders them (`missions.js:77`).
Check: The tip says low tide. The game puts mussels under water, 0.3 m or deeper, on the flats and in the kelp.
Sources: none given in the draft.

### Pacific oyster
In the game: kelp; 0.3 to 15 m; common; 0.08 to 0.15 m long; hand; about 4 coins.

Field note: The lower shell forms a deep cup, and the upper shell fits over it like a lid. Pacific oysters grow on hard surfaces in sheltered coastal water and can build up in clusters. When the tide covers them, their shells may open a little as they filter food from the water.
Photo tip: Take a side view at low tide to show the cupped shell fixed to the rock.
Remark: "That angle shows where the shell meets the rock. I will use it."
Safety: The shell edges cut, and raw oysters can carry harmful bacteria. [cdc.gov vibrio-and-oysters] In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
In the islands: Under water on the Tangle Isles flats and in the Stillwater Rock kelp forest, 0.3 to 15 m, taken by hand. Nothing in the game is left dry at low tide.
Check: The photo tip assumes the oysters are exposed at low tide. The game puts them at 0.3 m or deeper.
Sources: fisheries.noaa.gov pacific-oyster.

### Bay scallop
In the game: kelp; 0.5 to 20 m; common; 0.06 to 0.09 m long; hand; about 3 coins.

Field note: A fan of raised ribs spreads from the hinge, and tiny blue eyes line the soft edge inside the shell. Bay scallops live in shallow western Atlantic bays, often among eelgrass. One can clap its shells together and swim away in a series of short bursts.
Photo tip: Get low beside an eelgrass bed and photograph the blue eyes while the shell is open.
Remark: "A fine view of the eyes. I will put that beside the shell drawing."
Safety: None.
In the islands: On the Tangle Isles flats and in the Stillwater Rock kelp forest, 0.5 to 20 m. The real animal lives in eelgrass bays; the kelp forest has no eelgrass.
Sources: none given in the draft.

### Geography cone
In the game: reefs; 1 to 30 m; night; uncommon; 0.08 to 0.14 m long; protected, cannot be caught.

Field note: The broad cone-shaped shell has a low spire and an irregular brown pattern over a pale ground. Geography cones live on tropical Indo-Pacific reefs, often in sand or rubble. At night one may creep out to hunt small fish, with its narrow siphon extended ahead of the shell.
Photo tip: Use a longer lens where the snail lies and leave the shell and nearby rubble untouched.
Remark: "The siphon shows it was alive. That is worth a note beside the photograph."
Safety: Never pick one up, as its venom can kill. [pmc.ncbi.nlm.nih.gov PMC6356772] In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you. It is also protected and cannot be caught.
Sources: animaldiversity.org Conus_geographus.

### Giant triton
In the game: reefs; 3 to 40 m; night; uncommon; 0.25 to 0.4 m long; protected, cannot be caught.

Field note: The tall spiral shell has a pointed spire and an opening marked with dark and pale bands. Giant tritons live on tropical Indo-Pacific reefs, where they crawl over rock and coral rubble. A diver may see one feeding on a sea star, including the spiny crown-of-thorns starfish.
Photo tip: Take a low side view while the snail's foot is visible beneath the shell.
Remark: "We have enough empty shells in the drawer. It is good to see the foot for once."
Safety: None.
Check: The note has it crawling over rock. The species file gives it the behaviour "sessile".
Sources: none given in the draft.

### Chambered nautilus
In the game: deep water, reefs; 60 to 300 m; night; rare; 0.15 to 0.22 m long; protected, cannot be caught.

Field note: Brown bands cross the pale coiled shell, and many slender tentacles surround the opening beneath a tough hood. Chambered nautiluses live along deep reef slopes in the tropical western Pacific. A lowered camera may see one draw its tentacles in and move backwards by pushing water through its funnel.
Photo tip: Use a lowered camera and wait for an oblique view that shows the shell and its opening.
Remark: "That angle gives me the coil and the hood. I can use one print for both."
Safety: None.
In the islands: Deep reef and deep water at 60 to 300 m, at night, rare, never caught.
Check: The tip needs a lowered camera. The game has none.
Sources: montereybayaquarium.org chambered-nautilus.

### Blue and gold nudibranch
In the game: reefs; 3 to 30 m; day; common; 0.04 to 0.07 m long; protected, cannot be caught.

Field note: Yellow lines run along the blue body of this sea slug, and a plume of gills stands near the rear. It lives on rocky reefs off California and Baja California. A diver may see it creep across a sponge, using a rasping mouth to feed as it goes.
Photo tip: Take a close side view while the gill plume and both feelers are raised.
Remark: "I can see what it is on as well as what it looks like. Keep the sponge in."
Safety: None.
Sources: msi.ucsb.edu colorful-sea-slug.

### Blue dragon
In the game: open water; 0.1 to 3 m; uncommon; 0.02 to 0.04 m long; protected, cannot be caught.

Field note: A bright blue underside faces upwards as this little sea slug floats on its back. It lives at the surface of warm and temperate seas and can wash ashore after winds drive it landwards. It feeds on floating animals such as the Portuguese man-of-war and keeps some of their stinging cells.
Photo tip: Use a close lens from dry sand if one washes ashore, and leave it where it lies.
Remark: "The little branches show clearly. I am glad you had a lens for them."
Safety: Never touch one, even stranded, as it can give a painful sting. In the game: There is no sting. It is protected and cannot be caught.
In the islands: Only in open water, 0.1 to 3 m, in a school. Nothing is washed ashore in the game.
Check: The tip needs one stranded on dry sand. The game has no such event.
Sources: pmc.ncbi.nlm.nih.gov PMC11912302.

### Common cuttlefish
In the game: kelp; 3 to 100 m; common; 0.2 to 0.4 m long; rod, spear and trap; about 11 coins.

Field note: A thin fin runs along each side of the broad mantle, and the pupil bends into a shallow W. Common cuttlefish live over sand, mud and seagrass in the eastern Atlantic and Mediterranean. One may settle against the bottom and change the colour and pattern of its skin to match.
Photo tip: Hold still at sand level and wait for the eye to turn into view.
Remark: "The pupil is clear. I nearly missed the rest of it against the sand."
Safety: None.
Sources: none given in the draft.

### Bigfin reef squid
In the game: reefs, flats; 1 to 100 m; dusk; common; 0.2 to 0.35 m long; rod, spear and night dip net; about 11 coins.

Field note: A wide fin runs along nearly the whole length of either side of the mantle. Bigfin reef squid live in warm Indo-Pacific coastal waters around reefs and seagrass beds. They can hover by rippling those fins and change colour quickly as they move or respond to another squid.
Photo tip: Wait for the squid to hover side-on so the continuous fin edge shows against open water.
Remark: "That shows where the fin starts and where it ends. Keep the whole edge."
Safety: None.
Sources: montereybayaquarium.org bigfin-reef-squid.

### Humboldt squid
In the game: open water, deep water; 10 to 300 m; night; common; 0.7 to 1.5 m long; rod and spear; about 116 coins.

Field note: The long mantle ends in a pair of triangular fins, and the skin can change quickly from pale to red. Humboldt squid live in the eastern Pacific and often move into shallower water after dark. A camera may record several hunting close together, with flashes of colour passing across their bodies.
Photo tip: Lower a camera from the boat after dark and give the squid room to cross the frame.
Remark: "Keep the next photograph too. It shows how much the colour changed."
Safety: Keep clear of feeding squid, which can grip and bite. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
Check: The tip needs a camera lowered at night. The game has none.
Sources: nationalgeographic.com jumbo-squid.

### Giant Pacific octopus
In the game: kelp; 3 to 200 m; night; uncommon; 0.6 to 1.8 m long; spear and trap; about 123 coins.

Field note: Eight thick arms carry rows of pale suckers beneath a body that can change colour and texture. This octopus lives in the North Pacific and often shelters in a den among rocks. A diver may see an arm reach out and feel along the stone before the body follows.
Photo tip: Wait away from the den entrance and let the octopus come into view on its own.
Remark: "There is room in the guide for the suckers. I can count them from here."
Safety: Keep hands out of the den, as a large octopus can grip and bite. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
In the islands: Only in the Stillwater Rock kelp forest and the deep water, 3 to 200 m, at night, by spear or trap. There is no North Pacific coast.
Sources: montereybayaquarium.org giant-pacific-octopus.

### Blue-ringed octopus
In the game: reefs, flats; 0.5 to 20 m; day; rare; 0.1 to 0.2 m long; protected, cannot be caught.

Field note: These small octopuses are often sandy or brown at rest, with bright blue rings that become conspicuous when they are disturbed. They live in shallow Indo-Pacific coastal habitats, including rock pools and rubble. An undisturbed animal may creep between stones with its arms spread close against the bottom.
Photo tip: Use a longer lens from where you are and leave the stones and shells in place.
Remark: "Plain colours will do. The resting animal belongs in the guide too."
Safety: Never handle one, as its bite can be fatal. [australian.museum blue-lined-octopus]
Sources: none given in the draft.

### Purple sea urchin
In the game: kelp; 0.3 to 40 m; common; 0.05 to 0.09 m long; hand; about 3 coins.

Field note: Thick purple spines spread from a round shell, with small tube feet working between them. Purple sea urchins live along rocky shores of the eastern North Pacific, including tide pools and kelp beds. An urchin may grip the rock with its tube feet as it moves towards a piece of loose kelp.
Photo tip: At low tide, take a low side view through clear pool water to show the tube feet under the spines.
Remark: "Those fine threads against the rock are the feet. I will mark one on the print."
Safety: Keep hands clear of the spines, which can puncture skin. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you. It can be gathered by hand.
Check: The tip says low tide. The game places it under water, so no low-tide view exists.
Sources: montereybayaquarium.org purple-sea-urchin.

### Crown-of-thorns starfish
In the game: reefs; 1 to 30 m; night; uncommon; 0.25 to 0.4 m long; protected, cannot be caught.

Field note: Long spines cover the upper surface of this broad sea star, and adults have many arms. It lives on Indo-Pacific coral reefs, where it climbs over living coral to feed. It spreads its stomach over the coral tissue and can leave a pale patch of bare skeleton behind.
Photo tip: Photograph it from above and include the edge of the coral colony.
Remark: "Leave that pale patch in. It shows where the animal has fed."
Safety: Do not touch it, as the venomous spines can cause a painful wound. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you. It is also protected and cannot be caught.
Sources: aquariumofpacific.org crown_of_thorns_sea_star.

### Blue sea star
In the game: reefs, flats; 1 to 20 m; day; common; 0.15 to 0.3 m long; protected, cannot be caught.

Field note: Five long, rounded arms spread from a small central disc, and the whole animal is often a strong blue. It lives on shallow Indo-Pacific reefs, where it can be found on rock or coral rubble. Rows of tube feet underneath carry it slowly across the reef.
Photo tip: Take the picture from above when all five arms are clear of the rubble.
Remark: "That shows how narrow the middle is. I will keep the whole outline."
Safety: None.
Sources: none given in the draft.

### Ochre sea star
In the game: kelp; 0.3 to 30 m; common; 0.15 to 0.3 m long; protected, cannot be caught.

Field note: Five stout arms have a rough surface dotted with small pale spines, and the overall colour can be purple, orange or brown. Ochre sea stars live on rocky eastern North Pacific shores. A star may work its tube feet against a mussel shell until it opens enough for feeding.
Photo tip: At low tide, look along the edge of a mussel bed for a sea star with its arms spread.
Remark: "Keep those mussels at the edge. They belong in the picture."
Safety: None.
Check: The tip says low tide. The game places it under water, so no low-tide view exists.
Sources: none given in the draft.

### Feather star
In the game: reefs; 2 to 40 m; night; common; 0.15 to 0.3 m long; protected, cannot be caught.

Field note: Slender arms branch into rows of fine side branches, giving a feather star its feathery outline. Different kinds live on reefs and rocky bottoms, where many perch above the seabed. One may spread its arms into the current to catch small particles of food carried past it.
Photo tip: Wait until the arms open across the current and frame them against darker water.
Remark: "You can see the small branches between the arms. That will print well."
Safety: None.
Sources: australian.museum orange-feather-star.

### Prickly redfish
In the game: reefs; 3 to 30 m; uncommon; 0.35 to 0.7 m long; hand; release only: measured, photographed and let go.

Field note: Thick, pointed projections cover the upper surface of this large sea cucumber, which is often reddish brown or orange. Prickly redfish live on tropical Indo-Pacific reefs and adjoining sandy ground. One may crawl along slowly, gathering loose sediment with the ring of feeding tentacles around its mouth.
Photo tip: Use a low angle from the side when the mouth tentacles are spread over the sand.
Remark: "You have shown the tentacles and the points on its back in the same print."
Safety: None.
Sources: png-data.sprep.org sea cucumbers p126.

### Lion's mane jellyfish
In the game: kelp; 0.5 to 40 m; uncommon; 0.3 to 0.8 m long; protected, cannot be caught.

Field note: Long, fine tentacles trail in bunches beneath a broad bell that can be reddish or amber. Lion's mane jellyfish occur in cool waters and may drift near the surface. The bell contracts in slow pulses while the tentacles stream behind it and catch small animals in the water.
Photo tip: Use a long lens from the boat and leave room in the frame for the trailing tentacles.
Remark: "The fine strands show against the dark water. I can see where they separate."
Safety: Keep clear of the tentacles, which can sting even when detached or stranded. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you. It is also protected and cannot be caught.
Sources: montereybayaquarium.org lions-mane-jelly.

### Copper rockfish
In the game: kelp; 3 to 40 m; day; common; 0.25 to 0.5 m long; rod and spear; about 17 coins.

Field note: The body can be brown, yellowish or coppery, with a pale stripe along the rear part of the side. Copper rockfish live along the eastern North Pacific coast on rocky reefs and around other hard cover. A diver may see one hold beside a crevice and retreat into it when disturbed.
Photo tip: Wait outside the crevice for a side view with the pale stripe clear of the rock.
Remark: "The colour varies a good deal. That stripe is worth keeping in the picture."
Safety: The venomous fin spines can give a painful sting. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
Sources: none given in the draft.

### Blue rockfish
In the game: kelp; 3 to 60 m; day; common; 0.2 to 0.4 m long; rod and spear; about 9 coins.

Field note: Dark bars slope across the head, and the body is grey to blue-grey with darker markings. Blue rockfish live along the eastern North Pacific coast, commonly around rocky reefs and kelp. A diver may see a school hanging in midwater above the reef and feeding on small drifting animals.
Photo tip: Wait for one to turn sideways in good light and focus on the bars across the head.
Remark: "There is enough light on the cheek to see the bars. I will keep that one."
Safety: Avoid handling the fish, as its fin spines can give a painful sting. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
Sources: none given in the draft.

### Opaleye
In the game: kelp; 1 to 30 m; day; common; 0.25 to 0.5 m long; rod and spear; about 11 coins.

Field note: A blue-green eye stands out on the dark olive head, and adults often have pale spots high on their sides. Opaleyes live on rocky shores along the eastern North Pacific, with young fish common in tide pools. A watcher may see them graze algae from rock or browse among loose weed.
Photo tip: In a quiet rock pool, wait for a fish to turn so the eye catches the daylight.
Remark: "The colour is there in the eye. It would have gone if you had turned the fish a little more."
Safety: None.
In the islands: Only at the kelp forest, 1 to 30 m. The note has young fish in tide pools; the game lists no tide-pool fish.
Sources: none given in the draft.

### Halfmoon
In the game: kelp; 2 to 40 m; day; common; 0.25 to 0.4 m long; rod and spear; about 7 coins.

Field note: The body is slate blue to grey, with a deeply forked tail and a darker mark near the gill cover. Halfmoons live around rocky reefs and kelp beds off California and Baja California. They often gather above the reef and can be seen picking at algae on the rocks.
Photo tip: Wait beside a rocky opening for one fish to turn with its tail clear of the kelp.
Remark: "There is the mark by the gill cover. It does not take much light to lose it."
Safety: None.
Sources: escholarship.org qt73m5c8qm p115.

### Lingcod
In the game: kelp; 3 to 100 m; day; uncommon; 0.6 to 1.2 m long; rod and spear; about 61 coins.

Field note: A broad mouth and large head sit on a long, mottled body, often with pale and dark patches that match the rock. Lingcod live on rocky bottoms along the eastern North Pacific coast. During breeding season a male may stay close to an egg mass laid in a crevice.
Photo tip: Use a longer lens from outside the crevice if a fish is guarding eggs.
Remark: "The eggs are clear just behind the fish. That is the part I wanted to see."
Safety: Keep clear of the teeth, especially if the fish is hooked or guarding eggs.
Sources: fisheries.noaa.gov lingcod.

### Cabezon
In the game: kelp; 2 to 60 m; day; uncommon; 0.4 to 0.75 m long; rod and spear; about 41 coins.

Field note: A broad head and mottled body help this fish blend into the bottom, and a small flap stands above each eye. Cabezon live on rocky shores and reefs of the eastern North Pacific. They often sit nearly still on the bottom until a crab or small fish comes within reach.
Photo tip: Take a low side view so the flaps above the eyes show against the water.
Remark: "I had to look twice to find the head. The flaps give it away."
Safety: Do not eat the roe, which is toxic. In the game: Nothing marks the roe as toxic. The fish has a price and can be sold, and the game has no roe.
Sources: montereybayaquarium.org cabezon.

### Kelp greenling
In the game: kelp; 1 to 45 m; day; common; 0.25 to 0.5 m long; rod and spear; about 11 coins.

Field note: A male often has blue spots towards the front of the body, while a female has smaller reddish or golden spots over much of her side. Kelp greenlings live among rocks and kelp along the eastern North Pacific coast. They pick small crabs and other prey from the bottom.
Photo tip: Hold still beside a rocky gap in the kelp and wait for a side view.
Remark: "Keep the whole side in the print. The spots thin out towards the tail."
Safety: None.
Sources: none given in the draft.

### Black perch
In the game: kelp; 1 to 45 m; day; common; 0.2 to 0.35 m long; rod and spear; about 7 coins.

Field note: The sides are dark brown to nearly black, with orange or rusty brown around the mouth. Black perch live along the eastern Pacific coast among rocky reefs and kelp. They pick small animals from growth on the rocks and can work along the same patch for several bites.
Photo tip: Wait beside a feeding patch for the fish to turn its mouth into the light.
Remark: "The brown at the mouth came through. It often gets lost against the rock."
Safety: None.
Sources: caseagrant.ucsd.edu black-perch.

### Senorita
In the game: kelp; 1 to 25 m; day; common; 0.12 to 0.25 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: This slim wrasse is yellowish to orange-brown, with a dark spot at the base of the tail. It lives on rocky reefs and among kelp off California and Baja California. A diver may see one pick small parasites from the skin of a larger fish.
Photo tip: Wait beside a gap in the kelp where larger fish pause long enough to be cleaned.
Remark: "Keep both fish in the print. The little one needs its customer."
Safety: None.
Sources: NOAA hobson 1971.

### Giant kelpfish
In the game: kelp; 1 to 30 m; common; 0.2 to 0.4 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: The long, flattened body can be green, brown or red, and the pointed head fits neatly among blades of seaweed. Giant kelpfish live in kelp and other weed along the eastern North Pacific coast. One may hold with its body angled like a blade as the surrounding weed moves.
Photo tip: Keep the camera on a gap in the weed and wait for the eye to come clear.
Remark: "I would have followed the wrong blade if you had not caught the eye."
Safety: None.
Sources: none given in the draft.

### Giant sea bass
In the game: kelp; 5 to 40 m; day; rare; 1.2 to 2.2 m long; protected: rod only, then measured, photographed and let go.

Field note: The adult has a deep, heavy body and a broad head, with dark spots that can vary in contrast. Giant sea bass live around rocky reefs and kelp beds off California and Baja California. A diver may see one swim slowly past the kelp with only a few sweeps of its tail.
Photo tip: Wait beside a gap in the kelp and leave enough room for the fish to pass through the frame.
Remark: "Leave the kelp in at the edge. It gives me some idea of the size."
Safety: None.
Sources: montereybayaquarium.org giant-sea-bass.

### Atlantic cod
In the game: kelp; 5 to 150 m; uncommon; 0.5 to 1.1 m long; rod and spear; about 49 coins.

Field note: A short barbel hangs from the chin, and three separate fins run along the back. Atlantic cod live in cool North Atlantic waters, often near the seabed over sand, gravel or rock. They search the bottom for crabs and other prey and also swim up to take fish.
Photo tip: Frame the head from slightly below to show the barbel against open water.
Remark: "That shows the chin well. It is the part people tend to leave out."
Safety: None.
Sources: none given in the draft.

### Ballan wrasse
In the game: kelp; 1 to 30 m; day; common; 0.25 to 0.5 m long; rod and spear; about 10 coins.

Field note: Thick lips and a stout body help pick out this wrasse, though its colour ranges from green and brown to reddish. It lives along rocky shores of the north-east Atlantic, often among kelp. A diver may see it nose along a crevice and pull out a crab or small shellfish.
Photo tip: Wait by a break in the kelp for a side view with the mouth clear of the rock.
Remark: "The lips are clear. I would trust those before I trusted the colour."
Safety: None.
Sources: none given in the draft.

### European sea bass
In the game: kelp; 1 to 40 m; dusk; uncommon; 0.4 to 0.8 m long; rod and spear; about 47 coins.

Field note: Silver sides meet a darker back, and there are two separate fins along the top. European sea bass live along eastern Atlantic and Mediterranean coasts and often enter estuaries. A fisher may see them work a tide line where the current carries small fish past a point or bank.
Photo tip: Watch from the bank on a moving tide and frame the clear side of the current seam.
Remark: "Both back fins show. I will put that one with the full side views."
Safety: The stiff fin spines and sharp gill covers can injure hands.
Sources: none given in the draft.

### Pollack
In the game: kelp; 3 to 100 m; common; 0.4 to 0.8 m long; rod and spear; about 23 coins.

Field note: The lower jaw projects, and the pale line along the side bends sharply above the front fin on that side. Pollack live in the north-east Atlantic around rocks, kelp and wrecks. They hunt smaller fish and can come out into the open water beside the cover to take them.
Photo tip: Set up beside a wreck opening and wait for a fish to show you its flank.
Remark: "That bend in the line is sharp enough to see without my glasses."
Safety: None.
In the islands: Only in the Stillwater Rock kelp forest, 3 to 100 m. None live at the wrecks, though the note says they do.
Sources: none given in the draft.

### Common snook
In the game: flats; 0.5 to 8 m; dusk; uncommon; 0.5 to 0.95 m long; rod and spear; about 52 coins.

Field note: A dark line runs from the gill cover towards the tail, and the lower jaw projects beneath a broad mouth. Common snook live in warm western Atlantic coastal waters and enter estuaries and rivers. One may hold beside a piling and rush out when a small fish drifts past.
Photo tip: Watch the down-current side of a piling and wait for the fish to turn across the light.
Remark: "That black line is clear right back to the tail."
Safety: The sharp edge of the gill cover can cut skin.
Check: The tip needs a piling. The game has dock posts at home and the old jetty at Whalebone, but snook live only on the Tangle Isles flats.
Sources: floridamuseum.ufl.edu common-snook.

### Spotted seatrout
In the game: flats; 0.5 to 6 m; dusk; common; 0.3 to 0.65 m long; rod and spear; about 16 coins.

Field note: Round dark spots mark the upper sides, the back fin and the tail. Spotted seatrout live in shallow bays and estuaries along the western Atlantic and Gulf coasts. Over a seagrass bed, a fisher may see one dart out from the grass to take a shrimp or small fish.
Photo tip: Look along a bare lane through the grass and wait for a fish to cross it.
Remark: "The tail spots came out clearly. Leave the tail in when you crop it."
Safety: None.
Sources: floridamuseum.ufl.edu florida-bay.

### Atlantic needlefish
In the game: flats; 0.2 to 3 m; day; common; 0.35 to 0.8 m long; rod and spear; about 4 coins.

Field note: Both jaws extend into a long narrow beak, and the back fin sits far back near the tail. Atlantic needlefish live in western Atlantic coastal waters and enter bays and estuaries. They often hold just under the surface before darting after small fish from a nearly stationary position.
Photo tip: Shoot from the bank or boat in calm water so the whole beak shows.
Remark: "You left enough room at the front. It takes more than you would think."
Safety: The pointed jaws can injure people when the fish leaps. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
Sources: floridamuseum.ufl.edu atlantic-needlefish.

### Gulf pipefish
In the game: flats; 0.3 to 5 m; uncommon; 0.1 to 0.19 m long; protected: aquarium hand net only, then let go, or kept alive for the aquarium.

Field note: Bony rings run along the narrow body, and the mouth sits at the end of a short tube. Gulf pipefish live in shallow western Atlantic and Gulf coastal waters, often among seagrass. A diver may see one hold among the blades and suck in a small crustacean that drifts close.
Photo tip: Watch a clear gap among the grass blades and wait for the snout to show against open water.
Remark: "The rings show best just behind the head. Leave that part sharp."
Safety: None.
Sources: none given in the draft.

### Yellowfin mojarra
In the game: flats; 0.5 to 10 m; day; common; 0.15 to 0.3 m long; rod and spear; about 4 coins.

Field note: The sides are bright silver, the tail is deeply forked, and the fins below the belly are yellow. This mojarra feeds over shallow sand flats in the western Atlantic. It pushes its mouth down into the sand to pick out small prey and can leave a little cloud behind.
Photo tip: Frame a fish hanging just above the sand and wait for the mouth to extend.
Remark: "That is the mouth fully out. The drawing in my old book stops halfway."
Safety: None.
Sources: FAO y4162e; reef.vi yellowfin-mojarra.

### Checkered puffer
In the game: flats; 0.3 to 8 m; day; common; 0.15 to 0.3 m long; protected: rod and aquarium hand net only, then let go, or kept alive for the aquarium.

Field note: Dark and pale patches break up the back of this blunt-headed fish, and the underside is lighter. Checkered puffers live in shallow western Atlantic bays and estuaries, including mangrove creeks. A fish may pick small crabs and snails from the bottom and crush them with its beak-like teeth.
Photo tip: Photograph it in its usual shape from slightly above so the pattern on the back shows.
Remark: "The markings on the back came through. That is all I needed from it."
Safety: Do not eat it, as it can contain potent toxins. In the game: It is protected, so it cannot be caught or sold, and no toxin flag exists.
Sources: none given in the draft.

### California halibut
In the game: kelp; 1 to 60 m; uncommon; 0.5 to 1.1 m long; rod and spear; about 69 coins.

Field note: Both eyes are on the upper side of the flat body, and the wide mouth reaches back beneath them. California halibut live on sandy bottoms along the eastern Pacific coast and enter shallow bays. A fish may lie partly buried until prey passes close enough for a quick strike.
Photo tip: Keep low over the sand and focus on the eyes without stirring the bottom.
Remark: "I can see both eyes. The fish was doing its best to leave you with neither."
Safety: Keep fingers clear of the teeth on a landed fish.
Sources: montereybayaquarium.org california-halibut.

### Common sole
In the game: kelp; 1 to 80 m; night; common; 0.25 to 0.5 m long; rod and spear; about 20 coins.

Field note: Both eyes sit on the right side of the flat, oval body, which is usually brown and mottled above. Common sole live over sand and mud in the eastern Atlantic and Mediterranean. By day a sole may bury itself until little more than its eyes shows above the sand.
Photo tip: Look across the sand at a low angle and focus on the eyes without uncovering the fish.
Remark: "Two eyes and a little sand will do for the first print."
Safety: None.
Sources: none given in the draft.

### Pinfish
In the game: flats; 0.5 to 15 m; day; common; 0.12 to 0.25 m long; rod and spear; about 2 coins.

Field note: A dark spot sits high behind the gill cover, and narrow stripes run along the silver sides. Pinfish live in western Atlantic coastal waters and are common in shallow seagrass beds. A diver may see a group picking small animals and bits of plant material from the grass.
Photo tip: Watch a gap in the grass and photograph the fish broadside when the dark shoulder spot shows.
Remark: "The shoulder spot came out neatly. We can leave the rest of the school to itself."
Safety: Mind the stiff fin spines when handling a landed fish.
Sources: none given in the draft.

### Banded archerfish
In the game: flats; 0.2 to 3 m; day; uncommon; 0.15 to 0.28 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: Dark bars cross the high silver sides, and the mouth points up towards the surface. Banded archerfish live in estuaries and mangrove creeks, where branches hang over the water. A fish can knock an insect off a leaf with a jet of water and take it when it falls.
Photo tip: Frame the fish and the leaf above it while it holds just under the surface.
Remark: "You got the leaf as well. Now we can see what it was aiming at."
Safety: None.
Sources: none given in the draft.

### Barramundi
In the game: flats; 0.5 to 20 m; dusk; rare; 0.6 to 1.4 m long; rod and spear; about 123 coins.

Field note: Large silver scales cover the sides, and the lower jaw projects beneath a wide mouth. Barramundi use rivers, estuaries and coastal waters across the Indo-West Pacific. One may wait close to a snag or a mangrove root, then rush out to engulf a smaller fish or a prawn.
Photo tip: Watch the clear water beside a snag for a fish to turn far enough to show its jaw.
Remark: "You got the jaw in profile. That makes the head easy to place."
Safety: None.
In the islands: Only on the Tangle Isles flats, 0.5 to 20 m, at dusk, rare. There are no rivers or estuaries; the canals are the nearest.
Sources: none given in the draft.

### Milkfish
In the game: flats, open water; 0.5 to 25 m; day; common; 0.4 to 1 m long; rod and spear; about 25 coins.

Field note: The silver body is smooth in outline, with a small mouth and a deeply forked tail. Milkfish live in warm Indo-Pacific seas, and young fish often use lagoons, estuaries and other sheltered waters. A watcher may see young milkfish graze fine algae and other small food from shallow surfaces.
Photo tip: Watch a quiet lagoon in calm light and frame a fish as it turns off the shallows.
Remark: "You have got the small mouth in profile and the fork of the tail in the same print."
Safety: None.
Sources: none given in the draft.

### Black drum
In the game: flats; 1 to 20 m; uncommon; 0.45 to 1 m long; rod and spear; about 46 coins.

Field note: Short barbels hang in rows beneath the chin, and young fish have dark bars across their sides. Black drum live in western Atlantic bays and estuaries, often near oyster beds. A fish rooting along the bottom feels for shellfish and can crush them with teeth deep in its throat.
Photo tip: Wait above clear sand and take a side view when the fish lowers its head to feed.
Remark: "There is the row under the chin. Put that one at the front of the file."
Safety: None.
Sources: none given in the draft.

### Caribbean reef shark
In the game: reefs, wrecks; 3 to 40 m; common; 1.6 to 2.6 m long; rod and spear; release only: measured, photographed and let go.

Field note: This sturdy shark has a grey back, a pale belly and a short, rounded snout. It lives around coral reefs in the tropical western Atlantic. A diver may see one moving along the reef edge in open water, though some have also been seen resting on the bottom.
Photo tip: Stay back from the reef edge and frame the shark as it passes across open water.
Remark: "Good. I can see where the first fin starts."
Safety: Give it room and never bait or corner it. In the game: Matches: a bite takes 28 per cent of health.
In the islands: Patrols the reef edge at the Lantern Cays and Palm Ring, 2 to 9 m down (`sharks.js:58-61`); the species file also lists wrecks and 3 to 40 m, but the shark model stays on the reef. After a bump or two it can bite for 28 per cent of your health.
Sources: floridamuseum.ufl.edu caribbean-reef-shark.

### Lemon shark
In the game: flats, reefs; 1 to 25 m; common; 2 to 3 m long; rod and spear; release only: measured, photographed and let go.

Field note: The back is yellowish brown, and the two fins along it are nearly the same size. Lemon sharks live in warm coastal waters, and young ones often use shallow mangrove creeks as shelter. A watcher may see a youngster follow the edge of the roots with its back close to the surface.
Photo tip: Watch from the bank and wait for both back fins to show against pale sand.
Remark: "Both fins are sharp in that one. They are nearly a match."
Safety: Give the shark room and never bait or corner it.
Sources: floridamuseum.ufl.edu lemon-shark.

### Great white shark
In the game: open water, kelp; 3 to 80 m; day; rare; 3.5 to 5.5 m long; protected: rod only, then measured, photographed and let go.

Field note: The back is grey, the belly is pale, and the thick tail base leads to a crescent-shaped tail. Great white sharks travel through coastal and offshore waters in many parts of the world. Near seal colonies, one may swim past the same stretch of shore more than once while hunting.
Photo tip: Photograph from a boat with a long lens and wait for the shark to turn broadside.
Remark: "You can see the line between grey and white. That is a good distance to have taken it from."
Safety: Stay out of the water near a sighted shark and never bait it. In the game: Matches: the game says to watch it and jab it away if it comes close.
In the islands: Rare, and seen only in the open water off Whalebone (`sharks.js:116`); the species file also lists kelp, which the shark model does not use. It cannot be caught. Its bite takes 55 per cent of your health.
Sources: montereybayaquarium.org white-shark.

### Leopard shark
In the game: kelp; 1 to 20 m; common; 1 to 1.5 m long; rod and spear; release only: measured, photographed and let go.

Field note: Dark saddles lie across the back, with smaller dark spots between them and along the sides. Leopard sharks live along the eastern North Pacific coast and often come into shallow bays. They swim close over sand or mud, where their mouths are well placed to take bottom prey.
Photo tip: Wait at the side of a sandy channel and let the shark swim across the frame.
Remark: "That is a good view of the saddles. The sand kept out of the way."
Safety: None.
Sources: none given in the draft.

### Common thresher shark
In the game: open water, deep water; 5 to 100 m; dusk; rare; 3 to 4.8 m long; rod and spear; release only: measured, photographed and let go.

Field note: The upper lobe of the tail is nearly as long as the rest of the shark. Common threshers live in temperate and subtropical seas and hunt in coastal as well as offshore waters. A thresher can whip its tail through a school of small fish to stun them before feeding.
Photo tip: Use a wide frame from the boat and leave plenty of room behind the body for the tail.
Remark: "I will give the tail its share of the page."
Safety: Stay well clear of the tail, especially if the shark is hooked.
Sources: fisheries.noaa.gov pacific-common-thresher-shark.

### Horn shark
In the game: kelp; 2 to 40 m; night; common; 0.7 to 1.1 m long; rod and spear; release only: measured, photographed and let go.

Field note: A blunt head carries a raised ridge over each eye, and small dark spots cover the back. Horn sharks live on rocky reefs and in kelp beds along the eastern Pacific coast. By day one may lie under a ledge, then come out after dark to hunt along the bottom.
Photo tip: Frame a resting shark from outside its shelter so you can see the ridges above its eyes.
Remark: "That is a tidy view of the head. You can see both ridges from there."
Safety: The stiff spines in front of the back fins can puncture skin. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
Sources: none given in the draft.

### Cownose ray
In the game: flats, reefs; 1 to 20 m; day; common; 0.8 to 1.3 m long; protected: rod only, then measured, photographed and let go.

Field note: The front of the head has a shallow notch, and the broad fins give the ray a pointed outline on either side. Cownose rays live in western Atlantic coastal waters and visit shallow bays. They sometimes travel in schools, lifting and lowering those fins as they pass over the bottom.
Photo tip: Watch over clear shallows from a boat and frame the front of the head as the ray passes.
Remark: "That notch shows better from above. I will file it with the head views."
Safety: Leave room around the tail, which carries a venomous spine. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you. It is also protected and cannot be caught.
Sources: floridamuseum.ufl.edu cownose-ray.

### Bluespotted ribbontail ray
In the game: reefs; 1 to 25 m; day; common; 0.5 to 0.8 m long; protected: rod only, then measured, photographed and let go.

Field note: Round blue spots stand out on the buff-coloured disc, and blue lines run along the tail. This ray lives around Indo-Pacific coral reefs and often rests under ledges by day. It comes out to feed over sand, where it can uncover worms and small crustaceans.
Photo tip: Wait beside a ledge for the ray to come clear on its own and leave its path open.
Remark: "The lines on the tail came out. They are easy to miss under a ledge."
Safety: Give the tail room, as its venomous spines can cause a serious wound. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you. It is also protected and cannot be caught.
Sources: flaquarium.org bluespotted-ribbontail-ray.

### Pacific electric ray
In the game: kelp; 3 to 40 m; uncommon; 0.5 to 0.9 m long; protected: rod only, then measured, photographed and let go.

Field note: The broad disc is nearly round, and the short, heavy tail carries two back fins. Pacific electric rays live along the eastern North Pacific coast, often over sand near reefs or kelp beds. A ray may lie partly buried before rising off the bottom to take a fish.
Photo tip: Use a longer lens from the side and wait for the ray to lift clear of the sand on its own.
Remark: "The tail is clear behind the disc. That gives us the whole outline."
Safety: Keep well clear, as the ray can deliver a strong electric shock. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you. It is also protected and cannot be caught.
Sources: montereybayaquarium.org pacific-electric-ray.

### Giant guitarfish
In the game: flats, reefs; 2 to 30 m; uncommon; 1.5 to 2.6 m long; protected: rod only, then measured, photographed and let go.

Field note: The head and front fins form a broad wedge that narrows into a thick, shark-like tail. Giant guitarfish live on shallow coastal bottoms in the Indo-West Pacific, often over sand or mud. One may rest flat against the bottom and then swim off with slow strokes of the tail.
Photo tip: Photograph from well to the side when it lifts off, with enough room for the wedge and tail.
Remark: "That is the whole shape in one frame. The tail makes more sense with the head in view."
Safety: None.
Sources: none given in the draft.

### Green moray
In the game: reefs, wrecks; 2 to 40 m; night; common; 1.2 to 2.2 m long; rod and spear; release only: measured, photographed and let go.

Field note: Yellowish mucus over dark skin gives this large moray its green colour. Green morays live around reefs, rocky shores and mangroves in the tropical western Atlantic. One often rests with its head outside a crevice, opening and closing its mouth as it moves water over the gills.
Photo tip: Stay outside the crevice and wait for a side view that shows the small gill opening behind the jaw.
Remark: "Gill opening and teeth both show. The gill opening was the part I needed."
Safety: Keep hands clear of the crevice and never feed it by hand.
Sources: none given in the draft.

### Giant moray
In the game: reefs, wrecks; 3 to 45 m; night; rare; 1.6 to 2.6 m long; rod and spear; release only: measured, photographed and let go.

Field note: A thick brown body with dark mottling trails behind a broad head. Giant morays live around tropical Indo-Pacific reefs and often spend daylight in holes or under ledges. A diver may see the head at the entrance, with the mouth opening and closing as the eel moves water over its gills.
Photo tip: Stay well outside the hole and take a side view that shows the mouth and the small gill opening.
Remark: "That little opening behind the jaw is easy to see here."
Safety: Keep clear of the jaws and never feed a moray by hand.
Sources: fishbase.se Gymnothorax javanicus.

### European conger
In the game: kelp; 5 to 120 m; night; common; 1.2 to 2.4 m long; rod and spear; about 41 coins.

Field note: The body is long and grey to brown, with a pale belly and a heavy head. European congers live around rocky ground and wrecks in the eastern Atlantic and Mediterranean. By day one may show only its head from a hole, then come out after dark to hunt.
Photo tip: Keep back from the hole and use a longer lens when the head is clear of the entrance.
Remark: "That is a good look at the jaw. There was no need to see how far back it went."
Safety: Keep hands away from its shelter, as a large conger can give a serious bite.
Sources: none given in the draft.

### Cobia
In the game: wrecks, open water; 2 to 60 m; day; common; 0.9 to 1.5 m long; rod and spear; about 70 coins.

Field note: The head is broad and flattened, and a pale stripe can show along the dark side. Cobia live in warm coastal seas and are often seen near buoys or other floating structures. They sometimes swim beside large rays, keeping close as the ray moves along the bottom.
Photo tip: Use a wide frame from a distance when a cobia passes alongside a ray.
Remark: "You have got a clear gap between the two. I can show how close they travel."
Safety: None.
Sources: none given in the draft.

### Atlantic spadefish
In the game: wrecks, reefs; 3 to 35 m; day; common; 0.3 to 0.5 m long; rod and spear; about 12 coins.

Field note: Several dark bars cross the deep silver body, and the back and lower fins give it a broad outline. Atlantic spadefish live along the western Atlantic coast around reefs, wrecks and pilings. They often move in schools, turning together in the open water beside whatever they have gathered around.
Photo tip: Wait beside a piling for the school to come out where the bars show against clear water.
Remark: "The fish at the front will do for the plate. The rest show how they travel."
Safety: None.
Check: The tip needs a piling. The game has dock posts at home and the old jetty at Whalebone, but spadefish live only at wrecks and reefs.
Sources: floridamuseum.ufl.edu atlantic-spadefish.

### Orbicular batfish
In the game: wrecks, reefs; 2 to 30 m; uncommon; 0.3 to 0.5 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: The adult has a deep, almost round body, with long fins above and below it. Orbicular batfish live in tropical Indo-Pacific coastal waters, and young fish often shelter in mangrove lagoons. A small juvenile can drift near the surface on its side, looking much like a brown leaf.
Photo tip: Watch beside floating leaves in a sheltered lagoon and photograph the fish when it begins to steer.
Remark: "The eye gives it away. I took the rest for a leaf at first."
Safety: None.
In the islands: Only the adult is made (0.3 to 0.5 m), at the wreck field and the reefs. There is no juvenile in a mangrove lagoon.
Sources: none given in the draft.

### Glassy sweeper
In the game: wrecks, reefs; 3 to 40 m; day; common; 0.1 to 0.15 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: Large eyes stand out on a thin, silvery body, and the lower fin runs a long way back towards the forked tail. Glassy sweepers shelter under reef ledges in the tropical western Atlantic. They gather in the shade by day and come out at night to feed on drifting animals.
Photo tip: Wait outside a ledge until a fish at the front of the group turns side-on.
Remark: "The long fin shows on the one nearest us. That is the fish I will mark."
Safety: None.
Sources: none given in the draft.

### Pygmy sweeper
In the game: wrecks, reefs; 5 to 35 m; day; uncommon; 0.05 to 0.08 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: A large eye sits above the slanting mouth of this small, slender fish, and the body can look almost clear. Pygmy sweepers live around Indo-Pacific reefs and gather in caves or under ledges by day. After dark they move into open water to pick small drifting animals from the current.
Photo tip: Wait outside the ledge near dusk and photograph a fish at the edge of the group as it turns.
Remark: "The nearest fish is sharp from eye to tail. The others can stay where they are."
Safety: None.
Sources: fishbase.se Parapriacanthus ransonneti.

### Almaco jack
In the game: wrecks, open water; 8 to 60 m; uncommon; 0.6 to 1.1 m long; rod and spear; about 31 coins.

Field note: The body is deep and flattened from side to side, with a tall front edge to the second fin on the back. Almaco jacks live in warm seas and often gather around offshore reefs and wrecks. A diver may see a group circling above the structure as it hunts smaller fish.
Photo tip: Wait clear of the wreck for a jack to turn broadside with its back fin raised.
Remark: "The top of that fin tells me more than the colour does."
Safety: Large reef-caught fish can carry ciguatera toxin. In the game: There is no toxin or edibility flag, and the game does not let you catch this species.
In the islands: At the wreck field and in open water, 8 to 60 m; there are none on the reefs, though the note says offshore reefs.
Sources: fisheries.noaa.gov/species/almaco-jack/seafood.

### Atlantic bigeye
In the game: reefs, wrecks, deep water; 10 to 100 m; night; rare; 0.25 to 0.4 m long; rod and spear; about 9 coins.

Field note: The eyes are large for the head, and the red body is deep and narrow from side to side. Atlantic bigeyes stay close to rocky and coral reefs, often under ledges or in crevices during daylight. They come out after dark to feed on small animals in the water.
Photo tip: Wait outside a shaded crevice for one to turn its head towards the opening.
Remark: "You kept the eye clear of the ledge. That was the awkward part."
Safety: None.
Sources: none given in the draft.

### California sea lion
In the game: kelp; 1 to 12 m; common; 1.6 to 2.4 m long; protected, cannot be caught.

Field note: Small ear flaps stand out behind the eyes, and the long front flippers do much of the work in the water. California sea lions live along the eastern North Pacific coast and come ashore on rocks and beaches. They can turn their hind flippers forward and walk on all four limbs.
Photo tip: Use a long lens from shore to catch a sea lion walking between rocks.
Remark: "That back flipper is well under it. I will use this one for the shore page."
Safety: Keep well back, as sea lions can move quickly on land and bite.
In the islands: Only in the water of the cold kelp forest round Stillwater Rock, 1 to 12 m. None come ashore, so there is nothing to walk on rocks.
Check: The tip needs a sea lion walking on land. The game has none.
Sources: none given in the draft.

### Killer whale
In the game: open water, deep water; 2 to 12 m; rare; 5.5 to 8.5 m long; protected, cannot be caught.

Field note: A tall black back fin rises above a black body with a white patch behind each eye. Killer whales live in oceans around the world, from coastal channels to offshore waters. A group travelling together may surface in sequence, so the next fin appears just as the first goes under.
Photo tip: Use a long lens from shore and frame the water ahead of the first fin.
Remark: "The pale patch behind the eye is clear. We can compare it with the earlier photographs."
Safety: Keep well clear and never put yourself in the group's path.
Check: The field note names the white patch behind each eye. The draft remark named a pale patch behind the fin, which is the grey saddle patch. A killer whale has both, so neither is wrong, but the two disagreed. The remark now names the eye patch to match the note. If the saddle patch is wanted, add it to the note.
Sources: fisheries.noaa.gov killer-whale.

### Harbour porpoise
In the game: kelp; 1 to 8 m; common; 1.4 to 1.8 m long; protected, cannot be caught.

Field note: A small triangular fin breaks the surface above a dark grey back, and the head is blunt. Harbour porpoises favour cool coastal waters and also enter bays and tidal channels. They often surface with a short rolling movement that shows the back and fin before they go under again.
Photo tip: Watch a calm channel from shore and keep the lens on the water ahead of the last rise.
Remark: "There is enough of the back there. With a porpoise, that will do."
Safety: None.
Sources: fisheries.noaa.gov harbor-porpoise.

### Blue whale
In the game: open water, deep water; 3 to 15 m; day; rare; 19 to 27 m long; protected, cannot be caught.

Field note: The back is mottled blue-grey, and the small back fin sits well behind the middle of the body. Blue whales live in oceans around the world and travel between feeding and breeding areas. At the surface, a tall blow may show before much of the back comes into view.
Photo tip: Use a long lens from well clear of its course and leave space above the water for the blow.
Remark: "There is the little fin at last. You waited through a fair length of whale."
Safety: Keep well clear and never cross its path.
Sources: fisheries.noaa.gov/species/blue-whale.

### Gray whale
In the game: kelp; 3 to 12 m; day; common; 11 to 14 m long; protected, cannot be caught.

Field note: Pale patches and barnacles mark the mottled grey skin, and a row of low bumps takes the place of a back fin. Gray whales live in the North Pacific. On shallow feeding grounds, one may roll on its side and scoop sediment from the seabed to strain out small animals.
Photo tip: Use a long lens from shore to catch the low bumps as the whale rolls through the surface.
Remark: "That row along the back is plain enough. Keep the wet part of the frame."
Safety: Stay well clear and leave the whale's path open.
Sources: fisheries.noaa.gov gray-whale.

### Dugong
In the game: flats, reefs; 1 to 10 m; uncommon; 2.2 to 3 m long; protected, cannot be caught.

Field note: A broad muzzle turns down towards the bottom, and a forked tail moves the heavy grey body. Dugongs feed in shallow seagrass meadows in the Indo-Pacific. A grazer can pull up whole plants as it goes and leave a bare track through the grass behind it.
Photo tip: Use a long lens over clear water and leave enough room to show the feeding track.
Remark: "That bare strip tells me where it has been. Keep it in the print."
Safety: None.
Sources: JCU research.

### Sea otter
In the game: kelp; 0.5 to 8 m; day; uncommon; 1 to 1.4 m long; protected, cannot be caught.

Field note: Thick brown fur covers the body, and the broad hind feet stick out when the otter floats on its back. Sea otters live along North Pacific coasts, often in kelp beds. A feeding otter may rest a stone on its chest and strike a shell against it.
Photo tip: Use a long lens from shore and wait for the otter to bring its forepaws up out of the water.
Remark: "You got the stone as well as the otter. Keep that bit in."
Safety: Keep your distance, as a sea otter can bite if approached. [NOAA viewing guidelines]
Sources: none given in the draft.

### Hawaiian monk seal
In the game: reefs, flats; 1 to 15 m; uncommon; 1.8 to 2.4 m long; protected, cannot be caught.

Field note: The head is rounded and the body is grey to brown above, with a paler underside. Hawaiian monk seals live around the Hawaiian Islands and feed on fish and other animals near the seabed. Between feeding trips they often haul out to rest on beaches or low rocks.
Photo tip: Use a long lens from well back and leave the seal a clear route to the water.
Remark: "The head shows well from there. No need to go any closer."
Safety: Keep well back, especially from a mother with a pup.
In the islands: Only in the water on the reefs and flats, 1 to 15 m. None haul out on beaches. The real animal lives around one island chain.
Sources: fisheries.noaa.gov hawaiian-monk-seal.

### Northern elephant seal
In the game: kelp; 3 to 40 m; common; 3 to 4.2 m long; protected, cannot be caught.

Field note: An adult male has a large nose that hangs over the mouth, while a female has a much smaller muzzle. Northern elephant seals spend much of their time offshore in the North Pacific. They return to beaches to breed or moult, where a bull may lift his head and call.
Photo tip: Use a long lens from well back and wait for the male to lift his head.
Remark: "You caught the whole shape of the nose. It hangs quite differently when he calls."
Safety: Keep well back, as elephant seals can charge and bite on land. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
In the islands: Only in the water, 3 to 40 m, at the kelp forest, open water and deep water. None come ashore to breed or moult, so a bull never calls on a beach.
Sources: fisheries.noaa.gov northern-elephant-seal.

### Hawksbill turtle
In the game: reefs; 2 to 25 m; day; common; 0.7 to 1 m long; protected, cannot be caught.

Field note: The narrow beak curves down, and the plates on the shell usually overlap. Hawksbills live in warm seas and often feed around coral reefs. A diver may watch one use its pointed beak to pull pieces of sponge from gaps in the reef that a broader mouth could not reach.
Photo tip: Watch from the side and wait for the turtle to draw its head clear of the reef.
Remark: "You have shown what the beak is for. Keep the sponge in the frame."
Safety: None.
Sources: fisheries.noaa.gov hawksbill-turtle.

### Loggerhead turtle
In the game: open water, reefs, flats; 2 to 30 m; common; 0.9 to 1.2 m long; protected, cannot be caught.

Field note: A broad head and heavy jaws stand out against the reddish-brown shell. Loggerheads travel through warm and temperate seas and feed in coastal waters as well as offshore. Over the seabed, one may pick up a crab or a hard-shelled mollusc and crush it between its jaws.
Photo tip: Stay to one side of a feeding turtle and frame the head when it lifts clear of the bottom.
Remark: "You can judge the width of the head from that angle. I will keep it."
Safety: Keep clear of the jaws, as a loggerhead can bite if handled.
Sources: fisheries.noaa.gov loggerhead-turtle.

### Leatherback turtle
In the game: open water, deep water; 4 to 40 m; rare; 1.4 to 2 m long; protected, cannot be caught.

Field note: Long ridges run down a dark, flexible shell marked with pale spots. Leatherbacks spend much of their lives in the open ocean and range into cooler waters than other sea turtles. Near the surface, a leatherback may take a jellyfish in its mouth and swallow it as it swims.
Photo tip: Use a long lens from the boat and wait for the ridges to catch the light as the turtle surfaces.
Remark: "The ridges show clearly even with water running off them."
Safety: None.
Sources: fisheries.noaa.gov leatherback-turtle.

### Olive ridley turtle
In the game: open water, reefs; 2 to 30 m; common; 0.6 to 0.8 m long; protected, cannot be caught.

Field note: The shell is olive-grey and rounded, with several pairs of plates along either side of the middle row. Olive ridleys range through warm seas and nest on sandy beaches. At some nesting beaches, many females come ashore together and dig nests above the wash of the waves.
Photo tip: Use a long lens from well back in daylight or dim natural light, and leave nesting turtles a clear route.
Remark: "I can count the plates on this one. A shell from straight above helps."
Safety: None.
In the islands: Only in the water, 2 to 30 m, in open water and on the reefs. There are no nesting beaches in the game.
Check: The tip needs nesting turtles on a beach. The game has none.
Sources: fisheries.noaa.gov olive-ridley-turtle.

### Banded sea krait
In the game: reefs; 1 to 20 m; day; common; 0.8 to 1.4 m long; protected, cannot be caught.

Field note: Dark bands cross a pale body, and the tail is flattened like a paddle. Banded sea kraits hunt around Indo-Pacific reefs and also come ashore to rest. A diver may see one work its head into a gap in the coral as it searches the reef for eels.
Photo tip: Use a wide frame from well back and leave its way to the surface clear.
Remark: "The tail shows nicely there. I will put the shore photograph beside it."
Safety: Keep clear and never handle it, as the bite is dangerously venomous. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
In the islands: Only in the water on the reefs, 1 to 20 m; nothing rests on land, so the shore photograph has no game counterpart.
Sources: none given in the draft.

### Flashlight fish
In the game: reefs, wrecks; 2 to 30 m; night; uncommon; 0.1 to 0.14 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: A pale light organ sits beneath each eye of the dark-bodied splitfin flashlight fish. It lives on tropical Indo-Pacific reefs and shelters in caves or crevices by day. At night it can turn each light organ out of sight and back again, making the light appear to blink.
Photo tip: Watch from outside the shelter after dark and photograph the lights without a flash.
Remark: "A dark body and two small lights. There is enough there for the guide."
Safety: None.
Sources: aquariumofpacific.org splitfin_flashlight_fish.

### Japanese pineconefish
In the game: reefs, wrecks; 10 to 40 m; dusk; common; 0.1 to 0.17 m long; protected, cannot be caught.

Field note: Large yellow scales edged in dark brown form a stiff coat over the body, and a light organ sits on each side of the lower jaw. Japanese pineconefish live on rocky reefs in the western Pacific. They shelter in dark places by day and come out at night to feed.
Photo tip: Watch from outside a rocky shelter after dusk and try to catch the lower jaw in profile.
Remark: "The scales show well. There is a little light at the jaw, too."
Safety: None.
Sources: fishesofaustralia.net.au 3730.

### Plainfin midshipman
In the game: kelp; 1 to 25 m; night; common; 0.2 to 0.35 m long; rod and spear; release only: measured, photographed and let go.

Field note: The head is broad and flattened, and small light organs form rows beneath the body. Plainfin midshipman live along the eastern North Pacific coast and come into the shallows to breed. A male may stay beneath an intertidal rock to guard a layer of eggs attached to its underside.
Photo tip: At low tide, photograph from the edge of a nest shelter without shifting the rock.
Remark: "I can see where the eggs meet the stone. It is good to have the nest as it was."
Safety: None.
In the islands: Only at the kelp forest and the flats, 1 to 25 m, at night, taken by rod or spear. There are no intertidal rocks with nests.
Check: The tip says low tide. The game places it under water, so no low-tide view exists.
Sources: none given in the draft.

### Blotcheye soldierfish
In the game: reefs, wrecks; 3 to 40 m; dusk; common; 0.2 to 0.3 m long; rod and spear; about 7 coins.

Field note: Large eyes sit above a short snout, and the spiny fin on the back has a yellow to orange edge. On tropical reefs, the fish keeps to caves and ledges by day. It comes out after dark to pick small drifting animals from the water.
Photo tip: Wait outside a ledge for a fish to turn broadside at the opening.
Remark: "You caught the yellow edge on the fin. That is what I needed."
Safety: None.
Sources: fishesofaustralia.net.au/Home/species/1404.

### Northern sea robin
In the game: kelp; 2 to 30 m; common; 0.25 to 0.4 m long; rod and spear; about 5 coins.

Field note: Wide side fins spread from a bony head, and three separate rays below each fin reach down like fingers. Northern sea robins live on sand and mud in western North Atlantic coastal waters. One can walk along the bottom on those free rays as it searches for small prey.
Photo tip: Get low beside a clear patch of sand and wait for the free rays to touch down.
Remark: "The rays are planted in the sand. I will use that one to show how it walks."
Safety: Avoid handling the head and fins, as the sharp spines can puncture skin.
Sources: none given in the draft.

### Oriental flying gurnard
In the game: flats, reefs; 3 to 40 m; day; common; 0.2 to 0.35 m long; rod and spear; about 5 coins.

Field note: Broad fins fold against the sides of this armoured-looking fish and show a blue edge when spread. Oriental flying gurnards live on sandy and muddy bottoms in the Indo-Pacific. One can step along the bottom on the free rays in front of those fins as it looks for prey.
Photo tip: Wait beside a stretch of bare sand and leave room for both side fins if the fish spreads them.
Remark: "The little rays reach the sand. I will keep that part in when I crop it."
Safety: None.
Sources: australian.museum purple-flying-gurnard.

### Northern stargazer
In the game: kelp; 1 to 25 m; common; 0.3 to 0.5 m long; rod and spear; release only: measured, photographed and let go.

Field note: The eyes and mouth sit high on a broad, flattened head, and the dark back is marked with pale spots. Northern stargazers live on sandy bottoms along the western Atlantic coast of North America. One can bury itself with only its eyes and mouth showing, then snatch a fish passing overhead.
Photo tip: Use a longer lens from the side and leave the sand around the head undisturbed.
Remark: "Two eyes and the rim of a mouth. That is a fair view of a buried fish."
Safety: Do not touch it, as it can deliver an electric shock. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you.
Sources: floridamuseum.ufl.edu northern-stargazer.

### Inshore lizardfish
In the game: reefs, flats; 1 to 30 m; day; common; 0.2 to 0.35 m long; rod and spear; about 2 coins.

Field note: The low head has a wide, toothed mouth, and mottled brown markings break up the long body. Inshore lizardfish live on sandy or muddy bottoms along warm western Atlantic shores. A fish often lies still against the sand until a smaller fish passes close enough for it to strike.
Photo tip: Take a low side view before the fish moves, with the long jaw clear of the sand.
Remark: "The mouth reaches well back on that head. I can see it properly here."
Safety: None.
Sources: saltwaterfishing.sc.gov pocket guide p22.

### Harlequin ghost pipefish
In the game: reefs; 3 to 25 m; day; rare; 0.08 to 0.12 m long; protected: aquarium hand net only, then measured, photographed and let go.

Field note: Ragged fins and small skin projections break up the outline of this thin fish, which can be red, yellow or dark. It lives on Indo-Pacific reefs, often beside feather stars or soft coral. A diver may see one hang head down and drift gently with the growth beside it.
Photo tip: Wait for the head to swing clear of the feather star before you take the picture.
Remark: "I can follow the snout now. It was the last part I made out."
Safety: None.
Sources: australian.museum ornate-ghostpipefish.

### Blue parrotfish
In the game: reefs; 3 to 25 m; day; uncommon; 0.3 to 0.85 m long; protected, cannot be caught.

Field note: A blue body, a blunt head and a pale beak of fused teeth mark this parrotfish, and large adults grow a fleshy forehead. Blue parrotfish live on shallow reefs and nearby sand in the tropical western Atlantic. One moves between grazing patches with strokes of its side fins, and the scrape of the beak on the rock can be heard.
Photo tip: Keep still near a grazing patch and wait for the fish to lift its head clear of the rock.
Remark: "The forehead came clear of the rock, then I heard the beak scrape again."
Safety: None.
Check: Written for this guide from the game's species facts and field journal entry; the draft (docs/drafts/phase8-caribbean-species.md) gave no sources, and the range sentence was not checked against one.
Sources: none given in the draft.

### Rock beauty
In the game: reefs; 3 to 30 m; day; uncommon; 0.1 to 0.28 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: A yellow face and tail frame a dark saddle over most of the body, with touches of blue at the eye and lips. The rock beauty is an angelfish of coral and rocky reefs in the tropical western Atlantic. It picks at sponges close to cover and slips a short way behind the reef face when a diver comes near.
Photo tip: Wait beside the sponge it is feeding on and take the picture as it turns side-on.
Remark: "The yellow face came out first. The dark side took another moment to see."
Safety: None.
Check: Written for this guide from the game's species facts and field journal entry; the draft (docs/drafts/phase8-caribbean-species.md) gave no sources, and the range sentence was not checked against one.
Sources: none given in the draft.

### Graysby
In the game: reefs; 3 to 35 m; day; common; 0.16 to 0.35 m long; rod and spear; about 8 coins.

Field note: Reddish spots cover a grey-brown body, and a few dark spots run along the base of the back fin. The graysby is a small grouper of coral and rocky reefs in the tropical western Atlantic. It holds close to a crevice, darts out at passing prey and backs into cover again.
Photo tip: Frame the mouth of the crevice and wait for the fish to hold still at the entrance.
Remark: "The spots along the back went pale when it turned into the hole."
Safety: None.
Check: Written for this guide from the game's species facts and field journal entry; the draft (docs/drafts/phase8-caribbean-species.md) gave no sources, and the range sentence was not checked against one.
Sources: none given in the draft.

### Bluestriped grunt
In the game: reefs; 2 to 30 m; day; common; 0.18 to 0.38 m long; rod and spear; about 8 coins.

Field note: Blue stripes run along a yellow body, and the tail and the soft back fin are dark. Bluestriped grunts live on reefs in the tropical western Atlantic. Schools rest under ledges by day and spread out over sand and seagrass to feed after dark.
Photo tip: Approach a resting school slowly from the side so the fish at the back stay in view.
Remark: "The blue lines were still visible on the fish at the back of the school."
Safety: None.
Check: Written for this guide from the game's species facts and field journal entry; the draft (docs/drafts/phase8-caribbean-species.md) gave no sources, and the range sentence was not checked against one.
Sources: none given in the draft.

### White grunt
In the game: reefs, flats; 2 to 35 m; dusk; common; 0.18 to 0.35 m long; rod and spear; about 7 coins.

Field note: Fine blue and yellow lines cross the pale head, and the inside of the mouth is bright red. White grunts live on reefs and rubble in the tropical western Atlantic. A fish makes its grunting sound by grinding teeth in its throat, and groups move out over sand and grass after dusk.
Photo tip: Wait at the edge of a ledge for a fish to open its mouth towards you.
Remark: "I only saw the red when it opened its mouth."
Safety: None.
Check: Written for this guide from the game's species facts and field journal entry; the draft (docs/drafts/phase8-caribbean-species.md) gave no sources, and the range sentence was not checked against one.
Sources: none given in the draft.

### Lane snapper
In the game: reefs, flats; 3 to 40 m; common; 0.18 to 0.35 m long; rod and spear; about 9 coins.

Field note: Narrow yellow stripes run along the pinkish sides, and a dark spot sits high on the flank below the rear of the back fin. Lane snappers live over sand and seagrass beside reefs in the tropical western Atlantic. Young fish use shallow seagrass beds, and loose groups lift away together from a diver.
Photo tip: Stay low over the seagrass and wait for one fish to turn its side into the light.
Remark: "The yellow lines were clearer than the spot when it turned into the light."
Safety: None.
Check: Written for this guide from the game's species facts and field journal entry; the draft (docs/drafts/phase8-caribbean-species.md) gave no sources, and the range sentence was not checked against one.
Sources: none given in the draft.

### Grey snapper
In the game: reefs, flats, wrecks; 1 to 40 m; dusk; common; 0.2 to 0.55 m long; rod and spear; about 16 coins.

Field note: The body is grey to brown, sometimes with small reddish spots, and young fish often have a dark stripe through the eye. Grey snappers live in the western Atlantic, the young among mangrove roots and pilings and the adults on reefs and wrecks. Young fish stay close to the roots and move deeper as they grow.
Photo tip: Look along a line of mangrove roots and keep the camera level with the young fish.
Remark: "The little ones stayed so close to the roots that I could only count their tails."
Safety: None.
Check: Written for this guide from the game's species facts and field journal entry; the draft (docs/drafts/phase8-caribbean-species.md) gave no sources, and the range sentence was not checked against one.
Sources: none given in the draft.

### Schoolmaster
In the game: reefs, wrecks; 1 to 30 m; day; common; 0.18 to 0.4 m long; rod and spear; about 11 coins.

Field note: The fins are yellow against a grey to olive body, and narrow pale bars are clearest on younger fish. Schoolmasters live on reefs in the tropical western Atlantic. Several hang in a small group under the same ledge by day, and the outer fish turns into the shade first.
Photo tip: Hold back from the ledge and let the group settle before you take the picture.
Remark: "The fins showed first. I had to wait for the bars."
Safety: None.
Check: Written for this guide from the game's species facts and field journal entry; the draft (docs/drafts/phase8-caribbean-species.md) gave no sources, and the range sentence was not checked against one.
Sources: none given in the draft.

### Hogfish
In the game: reefs, flats; 3 to 30 m; day; uncommon; 0.2 to 0.6 m long; spear; about 30 coins.

Field note: A long snout reaches beyond the red eye, and the first three spines of the back fin trail well above the rest. Hogfish live on reefs and nearby sand in the western Atlantic, and an old male has a dark face. One pushes its snout into the sand to root out shellfish and crabs.
Photo tip: Watch a fish working the sand and wait for it to lift its head with the back fin raised.
Remark: "It pushed its snout into the sand and came up with a mouthful."
Safety: None.
Check: Written for this guide from the game's species facts and field journal entry; the draft (docs/drafts/phase8-caribbean-species.md) gave no sources, and the range sentence was not checked against one.
Sources: none given in the draft.

### Red hind
In the game: reefs, wrecks; 5 to 45 m; day; uncommon; 0.2 to 0.45 m long; rod and spear; about 16 coins.

Field note: Round red spots cover the pale head and body, and the rear edges of the tail and soft fins often have dark borders. The red hind is a sturdy grouper of reefs in the tropical western Atlantic. It waits low beside a ledge before rushing out at smaller fish.
Photo tip: Frame the fish against the ledge and wait for it to spread its tail.
Remark: "The red spots were plain, but I waited for the dark edge of the tail."
Safety: None.
Check: Written for this guide from the game's species facts and field journal entry; the draft (docs/drafts/phase8-caribbean-species.md) gave no sources, and the range sentence was not checked against one.
Sources: none given in the draft.

### Coney
In the game: reefs; 2 to 35 m; day; common; 0.15 to 0.35 m long; rod and spear; about 8 coins.

Field note: Two dark spots sit high at the base of the tail and another pair at the lower jaw, and they stay even when the body changes from reddish brown to a pale form. The coney is a small grouper of reefs in the tropical western Atlantic. It sometimes follows a moray and takes the fish the eel flushes from the reef.
Photo tip: Keep the tail base in the frame, since the colour of the body may change while you wait.
Remark: "The body went pale below, but the two spots at the tail stayed put."
Safety: None.
Check: Written for this guide from the game's species facts and field journal entry; the draft (docs/drafts/phase8-caribbean-species.md) gave no sources, and the range sentence was not checked against one.
Sources: none given in the draft.

### French angelfish
In the game: reefs; 2 to 35 m; day; uncommon; 0.15 to 0.45 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: Adults are dark, with yellow edges on many of the scales, and young fish have broad yellow bands across a black body. French angelfish live on reefs in the tropical western Atlantic, and adults cruise the reef face in pairs. Young fish sometimes clean other fish.
Photo tip: Wait for a pair to turn together along the reef face and take them side by side.
Remark: "The yellow on the adult sat along the scale edges. On the young one it crossed them."
Safety: None.
Check: Written for this guide from the game's species facts and field journal entry; the draft (docs/drafts/phase8-caribbean-species.md) gave no sources, and the range sentence was not checked against one.
Sources: none given in the draft.

### Spanish mackerel
In the game: open water, reefs; 1 to 20 m; day; uncommon; 0.3 to 0.75 m long; rod and spear; about 14 coins.

Field note: Yellow to bronze spots mark the silver sides, and the front of the first back fin is black. Spanish mackerel live along the coasts of the western Atlantic and the Gulf of Mexico. Schools chase small fish near the surface close to passes.
Photo tip: From the boat, wait for a fish to turn at the surface so the black front of the back fin shows.
Remark: "The spots were clear, but the black fin was what settled it."
Safety: Keep fingers clear of the sharp teeth when unhooking one.
Check: Written for this guide from the game's species facts and field journal entry; the draft (docs/drafts/phase8-caribbean-species.md) gave no sources, and the range sentence was not checked against one.
Sources: none given in the draft.

### Sardine
In the game: reefs, open water, flats, kelp; 1.2 to 7 m; common; 0.155 to 0.265 m long; rod, spear and cast net; about 4 coins.

Field note: The European sardine has a blue-green back, bright silver sides and a row of dark marks behind the gill cover. It lives in the eastern Atlantic and Mediterranean and often gathers in coastal waters. A school may turn together and flash silver as the sides catch the light.
Photo tip: Frame the edge of a school so a few fish remain distinct when the rest turn.
Remark: "I can pick out the marks on the nearest fish. That is enough to keep."
Safety: None.
In the islands: In schools on the reefs, open water, flats and kelp, 1.2 to 7 m. The real fish lives in the north-eastern Atlantic and the Mediterranean.
Sources: naturalis.nl taxon 108993.

### Red snapper
In the game: reefs, wrecks, open water; 3 to 30 m; common; 0.444 to 0.756 m long; rod and spear; about 30 coins.

Field note: The northern red snapper has a pointed head, a reddish back and paler sides, with a red eye. It lives in the western Atlantic and Gulf of Mexico, where adults often gather around reefs, wrecks and other hard structures. A diver may see several rise into open water to take passing food.
Photo tip: Wait to one side of a wreck for a fish to lift clear and turn its head into the light.
Remark: "The eye held its colour. I will keep that one for the head view."
Safety: None.
Sources: fisheries.noaa.gov red-snapper.

### Swordfish
In the game: deep water; 6 to 30 m; night; uncommon; 1.976 to 3.224 m long; rod and spear; about 411 coins.

Field note: A long flat bill, a tall first back fin and no pelvic fins mark the swordfish. It lives in warm and temperate seas around the world. It rises towards the surface at night and spends much of the day in deep, cold water, where large eyes help it find prey.
Photo tip: From the boat at night, frame the bill and the tall first back fin together.
Remark: "The bill reads clearly against the dark water. I would keep the fin in as well."
Safety: Keep clear of the bill, as a hooked or cornered swordfish can thrash and injure people.
In the islands: Only at 6 to 30 m in the deep water at night. The real fish dives much deeper by day.
Sources: none given.

### Spotted moray
In the game: wrecks; 6 to 30 m; common; 1.036 to 1.764 m long; rod and spear; release only: measured, photographed and let go.

Field note: A brown to yellowish body with dark spots and a head that tapers to a narrow snout identify the spotted moray. It lives on reefs and rocky ground in the western Atlantic and the Caribbean. By day it keeps its head out of a hole or crevice and hunts fish and crabs at night.
Photo tip: Wait quietly beside the hole and frame the head as it eases out.
Remark: "The spots are clear on the head. The hole is in the picture, which helps."
Safety: Keep your hands out of crevices, as a moray can bite if it feels cornered.
In the islands: At the wreck field only, 6 to 30 m, with none on the reefs. The note names reefs, rocky ground and seagrass.
Check: The game gives lengths up to 1.76 m. The real maximum length was not confirmed.
Sources: none given.

### Southern stingray
In the game: flats; 0.8 to 4 m; common; 1.216 to 1.984 m long; protected: rod only, then measured, photographed and let go.

Field note: The broad disc has pointed sides and a dark upper surface, with a long, slender tail behind it. Southern stingrays live on shallow sandy bottoms and near reefs in the tropical western Atlantic. One may sweep its fins across the sand and leave a cloud as it searches for buried prey.
Photo tip: Stay well to the side and frame the ray as it lifts out of its own cloud of sand.
Remark: "The sand shows where it was feeding. Leave a little of it behind the ray in the print."
Safety: Give the tail room and avoid stepping on buried rays, as the tail spine is venomous. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you. It is also protected and cannot be caught.
In the islands: On the Tangle Isles flats only, 0.8 to 4 m. The reefs listed in the note are not in its zones; reef stingrays are a separate species in the game's reef life.
Sources: floridamuseum.ufl.edu southern-stingray.

### Sailfish
In the game: open water; 1.5 to 12 m; uncommon; 1.9 to 3.1 m long; rod and spear; about 156 coins.

Field note: A long bill projects ahead of the mouth, and the first back fin rises like a tall sail when spread. Sailfish live in warm open seas and often hunt near the surface. Several may work around a school of small fish, raising their fins as they crowd the school together.
Photo tip: Watch from the boat for a fish to raise its back fin along the edge of the school.
Remark: "The upper edge of the fin is up for once. Most photographs have it folded away."
Safety: Stay clear of the bill, especially when a hooked fish comes near the boat.
Check: The Atlantic sailfish is sometimes treated as a separate species. The game uses the Indo-Pacific name.
Sources: none given in the draft.

### Yellow boxfish
In the game: reefs; 1 to 15 m; day; common; 0.163 to 0.277 m long; aquarium hand net; never sold: let go, or kept alive for the aquarium.

Field note: The yellow boxfish is boxy and hard-shelled, with a yellow body spotted with black in young fish. It lives on Indo-Pacific coral reefs and feeds on algae and small animals on the bottom. Its bony plates stay stiff, so it swims by whirring its small fins rather than by bending the body.
Photo tip: Wait in clear shallow water for the fish to cross a pale patch of sand and frame the whole box.
Remark: "The spots stay crisp along the edge. Hold that one."
Safety: A stressed boxfish can release a toxin into the water, so leave it alone.
In the islands: Reefs only, 1 to 15 m, every catch method off.
Check: The note says adults are duller than the young. Whether the game draws the yellow young form or the adult was not checked.
Sources: none given.

### Regal blue tang
In the game: reefs; 2 to 40 m; day; common; 0.15 to 0.31 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: A dark curved marking runs along the bright blue side, and the tail is yellow. Regal blue tangs live on Indo-Pacific coral reefs, where they feed on small drifting animals above the coral. A group may draw close to the branches when disturbed, then spread back out into the water.
Photo tip: Wait beside the coral for a fish to turn with the dark side marking clear of the branches.
Remark: "The dark curve is clear from end to end. That will reproduce well."
Safety: The sharp spine at the base of the tail can cut skin.
Sources: australian.museum blue-tang.

### Yellowtail snapper
In the game: reefs, wrecks, open water; 2 to 30 m; common; 0.3 to 0.6 m long; rod and spear; about 20 coins.

Field note: A yellow stripe runs from the snout to the yellow forked tail of the yellowtail snapper, over an olive-blue back. It lives in the western Atlantic and the Caribbean, in loose schools above reefs. The school often rises behind a boat when scraps are thrown.
Photo tip: Shoot from the boat in clear water and let the school settle into a loose line before you frame it.
Remark: "The stripe makes the line of the body easy to follow. I like the tail in the same frame."
Safety: None.
In the islands: On the reefs, wrecks and open water, 2 to 30 m. The note names reefs and open water above them.
Sources: none given.

### Wahoo
In the game: open water, deep water; 1 to 20 m; uncommon; 1 to 2 m long; rod and spear; about 79 coins.

Field note: A long, slim body with a blue back marked by bars, a pointed head and sharp teeth marks the wahoo. It lives in warm seas around the world and usually travels alone or in loose groups in open water. It strikes fast, and its teeth are sharp enough to cut through a line.
Photo tip: Stay in the boat and frame the fish as it breaks the surface, giving the long body room.
Remark: "The barred back is plain, and the body shows its length. I would keep the whole fish."
Safety: Keep fingers well clear of the teeth when a fish is boated.
Sources: none given.

### Stingray
In the game: reefs; 1 to 8 m; common; 1.036 to 1.764 m long; protected: rod only, then measured, photographed and let go.

Field note: The Atlantic stingray is a small, rounded ray with a pale to brown upper side and a slender tail with a barb. It lives in the western Atlantic and the Gulf of Mexico, over sand and mud in bays, lagoons and river mouths. It rests half buried and glides off in a puff of sand when approached.
Photo tip: Approach slowly in shallow water and frame the ray as it settles on a pale patch of sand.
Remark: "The outline shows against the sand. Do not crop the tail."
Safety: Shuffle your feet when you wade, as a stepped-on ray can drive its barb into a leg.
In the islands: On the reefs only, 1 to 8 m. The real fish lives mainly over sand and mud, not on coral.
Check: The game gives lengths of 1.04 to 1.76 m, much larger than the real disc width. The real maximum was not confirmed.
Sources: none given.

### Spotted eagle ray
In the game: reefs, flats, open water; 1 to 20 m; uncommon; 1.2 to 2.4 m long; protected: rod only, then measured, photographed and let go.

Field note: A dark upper side covered in white spots and rings, a bulging head with a duck-bill snout and a long whip tail mark the spotted eagle ray. It lives in warm seas and swims in the open or over sandy flats and reefs. It digs shellfish out of the sand and crushes them with flat plates in its mouth.
Photo tip: Stay to one side in clear water and frame the full spread of the wings with the long tail trailing.
Remark: "The spots are clean, and the tail runs the whole length. The wingtips are in the frame."
Safety: Stay clear of the tail, as the barbs behind its base can wound.
Sources: none given.

### Sergeant major
In the game: reefs, wrecks; 1 to 15 m; day; common; 0.1 to 0.19 m long; rod, spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: Five dark bars cross the pale body, which often has a wash of yellow above. Sergeant majors live on rocky and coral reefs in the tropical Atlantic. A male guarding eggs may turn darker and keep close to the patch of rock where the eggs are laid.
Photo tip: Stay back from a nest and wait for the guarding fish to turn beside the egg patch.
Remark: "The patch he was guarding is in view. That explains why he stayed in the frame."
Safety: None.
Sources: floridamuseum.ufl.edu sergeant-major.

### Stoplight parrotfish
In the game: reefs; 1 to 30 m; day; common; 0.25 to 0.45 m long; spear; about 16 coins.

Field note: Young stoplight parrotfish are dark red and brown. Mature males are green with yellow marks. They live on reefs in the western Atlantic and the Caribbean, where they scrape algae from dead coral with a beak of fused teeth.
Photo tip: Watch quietly in shallow water and frame the fish as it takes a bite from the coral.
Remark: "The beak is clear on the coral. I like that the bite is in the frame."
Safety: None.
Check: The tip needs the fish to be seen feeding. The game does not show it scraping coral.
Sources: none given.

### Royal gramma
In the game: reefs, wrecks; 2 to 60 m; day; common; 0.05 to 0.08 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: The front half is purple and the rear half is yellow, with a small black spot near the front of the back fin. Royal grammas live under ledges on tropical western Atlantic reefs. A diver may see one swim belly-up beneath a ledge, keeping its underside towards the rock.
Photo tip: Wait outside a ledge and take the picture with the rock in view to show which way the fish is facing.
Remark: "Keep the ledge at the top. Otherwise someone will turn the print round."
Safety: None.
Sources: none given in the draft.

### Yellow goatfish
In the game: reefs, flats; 1 to 40 m; day; common; 0.2 to 0.35 m long; rod and spear; about 7 coins.

Field note: The yellow goatfish has a silver body with a yellow stripe and yellow fins. It lives in the western Atlantic and the Caribbean and rests in groups over reefs and sand. It uses two barbels under its chin to taste for worms and crabs in the sand.
Photo tip: Wait over sand and frame the fish as it lowers its barbels into the bottom.
Remark: "The barbels are just visible in that picture. Keep the sand in the frame."
Safety: None.
Sources: none given.

### Yellow tang
In the game: reefs; 2 to 45 m; day; common; 0.12 to 0.2 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: The yellow tang is bright yellow, with a white spine on each side of the tail base. It lives mainly around Hawaii and a few other Pacific islands, where it grazes algae from coral. At night it can turn pale and show a dark stripe along the side.
Photo tip: Frame a grazing fish against green coral in clear shallow water.
Remark: "The yellow is strong against the coral. I would keep the algae in the picture."
Safety: Keep your hands off it, as the spine at the tail base can cut.
In the islands: Placed on the reefs, 2 to 45 m, while the real fish lives mainly around Hawaii and a few other Pacific islands.
Sources: none given.

### Redlip blenny
In the game: reefs; 0.5 to 12 m; day; common; 0.08 to 0.14 m long; aquarium hand net; never sold: let go, or kept alive for the aquarium.

Field note: Reddish lips mark the blunt head, and the body can vary from pale brown to nearly black. Redlip blennies live on shallow rocky and coral reefs in the tropical western Atlantic. One may rest on a bare ledge, then take a series of short bites from the algal growth beside it.
Photo tip: Keep still at the level of the ledge and wait for a side view of the mouth.
Remark: "The lips show properly against that pale bit of rock."
Safety: None.
Sources: none given in the draft.

### Spotted scorpionfish
In the game: reefs, wrecks; 1 to 55 m; night; uncommon; 0.2 to 0.4 m long; rod; release only: measured, photographed and let go.

Field note: A mottled brown body that matches rock and rubble hides the spotted scorpionfish. It lives on reefs in the western Atlantic and the Caribbean and lies still on the bottom. It strikes at passing crabs and small fish, and the spines on its back give a painful sting.
Photo tip: Look for the outline of an eye on bare rock and frame the whole mottled body.
Remark: "I had to look twice to find it. That is the picture."
Safety: Do not rest a hand on the bottom without looking, as the venom in the spines is painful.
In the islands: On the reefs and wrecks at night, 1 to 55 m, every catch method off.
Sources: none given.

### Trumpetfish
In the game: reefs; 1 to 25 m; day; common; 0.5 to 0.9 m long; rod and spear; release only: measured, photographed and let go.

Field note: A long, narrow body and a tube-shaped snout mark the trumpetfish. It lives on reefs in the western Atlantic and the Caribbean. It often hangs head down beside a sea whip or drifts behind a larger fish and then snaps up small prey with a sudden suck.
Photo tip: Frame the full length beside a sea whip and wait for the fish to hold still.
Remark: "The long body fits in the frame. It really does look like a sea whip."
Safety: None.
Sources: none given.

### Regal angelfish
In the game: reefs; 1 to 80 m; day; uncommon; 0.18 to 0.25 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: Narrow pale stripes cross a yellow to orange body, and the thin blue edges of the stripes show well in good light. Regal angelfish live around Indo-Pacific reefs, often close to caves and ledges. A diver may see one slip out of cover to pick at sponges or other attached growth.
Photo tip: Wait outside the reef opening for a broadside view with the full set of stripes visible.
Remark: "Enough light fell on the blue edges. Leave the colour as it is."
Safety: None.
In the islands: Not in the home sea. Since 9 December it is kept in the data for the far coral chain (Phase 11), so nothing spawns, fishes, sells or lists it now.
Check: The species file says the tail is deep blue. The real tail colour was not confirmed.
Sources: none given in the draft.

### Skipjack tuna
In the game: open water; 1 to 15 m; day; common; 0.45 to 0.8 m long; rod and spear; about 19 coins.

Field note: Several dark stripes run lengthways along the lower sides and belly, beneath a dark blue back. Skipjack tuna live in tropical and warm temperate open seas. They feed in schools and can drive small fish to the surface, where the water breaks in quick patches as the school passes.
Photo tip: From the boat, wait for a fish to roll on the edge of the school and show its lower sides.
Remark: "Those stripes are sharp below the middle. That is where I needed to see them."
Safety: None.
Sources: fisheries.noaa.gov pacific-skipjack-tuna.

### Remora
In the game: open water, reefs; 1 to 25 m; common; 0.4 to 0.8 m long; rod and spear; release only: measured, photographed and let go.

Field note: A flat oval disc with rows of ridges sits on top of the head. Remoras live in warm seas, often near sharks, rays, turtles or other large animals. A watcher may see one let go of its host to swim briefly on its own before fastening itself in another spot.
Photo tip: Keep well back from the host and wait for the remora to turn far enough to show its disc.
Remark: "The ridges in the disc have come out. That is the part I have been short of."
Safety: None.
Sources: none given in the draft.

### Striped marlin
In the game: open water, deep water; 2 to 25 m; day; uncommon; 1.8 to 3 m long; rod and spear; about 234 coins.

Field note: A tall first back fin and pale blue stripes along the sides mark the striped marlin. It lives in the Indo-Pacific and hunts schools of sardines and anchovies. It often leaps clear of the water when hooked.
Photo tip: From the boat, watch for a bill at the surface and frame the whole fish when it rises.
Remark: "The stripes show clearly in that light. A jump is worth the wait."
Safety: Keep clear of the bill when a fish is boated.
Sources: none given.

### Shortbill spearfish
In the game: open water, deep water; 8 to 40 m; rare; 1.4 to 2.2 m long; rod and spear; about 98 coins.

Field note: The dark blue back gives way to silver sides, and the upper jaw extends into a short, pointed bill. Shortbill spearfish live in warm open waters of the Pacific and Indian oceans. A fisher may see one moving near the surface as it hunts small fish or squid.
Photo tip: From the boat, take a clean side view with the tip of the bill clear of the spray.
Remark: "The whole bill is there. It takes up less room than the name suggests."
Safety: Keep clear of the pointed bill when a hooked fish comes alongside.
Sources: none given in the draft.

### Sloane's viperfish
In the game: deep water; 18 to 40 m; night; uncommon; 0.25 to 0.35 m long; protected, cannot be caught.

Field note: Long fangs project from the mouth, and one ray of the back fin extends into a slender filament. Sloane's viperfish lives in deep open water in oceans around the world. Some move into shallower layers at night, where they hunt small fish and other animals in the dark.
Photo tip: Use a deep-water camera and leave space above the head for the long ray as well as in front of the jaw.
Remark: "The long ray shows above the head. Most people stop framing at the teeth."
Safety: None.
In the islands: At 18 to 40 m in the deep water at night, so the shallow night layer of the note is the only layer; never caught.
Check: The tip needs a deep-water or lowered camera. The game has none.
Sources: australian.museum sloanes-viperfish.

### Scaly dragonfish
In the game: deep water; 20 to 40 m; night; uncommon; 0.2 to 0.3 m long; protected, cannot be caught.

Field note: This long, dark fish has large teeth, rows of light organs and a slender barbel hanging from the chin. It lives in deep open water far below the daylight at the surface. A lowered camera may show the barbel hanging in front of the body as the fish holds in the water.
Photo tip: Use a deep-water camera and leave dark water beneath the jaw so the whole barbel can show.
Remark: "The end of the barbel is in. I thought for a moment it went out of frame."
Safety: None.
In the islands: At 20 to 40 m in the deep water at night, far shallower than the real fish's home; never caught.
Check: The tip needs a deep-water or lowered camera. The game has none.
Sources: australian.museum boa-scaly-dragonfish.

### Roundnose grenadier
In the game: deep water; 22 to 40 m; common; 0.5 to 0.9 m long; rod and spear; about 11 coins.

Field note: A rounded snout and large eyes sit above a small mouth, and the body tapers into a long, narrow tail. Roundnose grenadiers live in deep North Atlantic waters, often above continental slopes. A lowered camera may see one swimming just over the bottom, with the tail moving in shallow waves.
Photo tip: Use a deep-water camera and leave room behind the head to show how gradually the body tapers.
Remark: "The tail thins into the dark there. That is far enough for the guide."
Safety: None.
In the islands: At 22 to 40 m in the deep water, common, caught by rod or spear; the real fish lives on deep slopes.
Check: The tip needs a deep-water or lowered camera. The game has none.
Check: The tip needs a lowered camera. The game has none.
Sources: none given in the draft.

### Sally lightfoot crab
In the game: reefs, kelp; 0.5 to 6 m; day; common; 0.07 to 0.1 m long; hand; about 2 coins.

Field note: Adults can have a red or orange shell with bright patches on the legs, while young crabs are usually darker. These crabs live on rocky shores of the tropical eastern Pacific. One may run across wet rock between waves and stop to scrape algae from the surface.
Photo tip: From dry ground, watch a rock the waves uncover and photograph the crab when it pauses to feed.
Remark: "The legs are sharp. It stood still for you longer than it usually does for me."
Safety: None.
In the islands: On the reefs and kelp, 0.5 to 6 m, under water. The real crab lives mostly on wet rock above the waterline.
Check: The tip needs the crab on wet rock above the waterline. The game puts it in the water, 0.5 to 6 m. The game has shore crabs on beaches (`island-life.js:1371`); whether any is this species was not checked.
Sources: none given in the draft.

### Red abalone
In the game: kelp; 2 to 30 m; night; uncommon; 0.15 to 0.25 m long; hand; about 42 coins.

Field note: The broad shell has a reddish outer surface and a row of holes along one side. Red abalones live on rocky shores and reefs of the eastern North Pacific, often near kelp. The large muscular foot grips the rock while the animal takes hold of passing pieces of seaweed to feed.
Photo tip: Take a low side view where the shell holes and the edge of the foot are both visible.
Remark: "The foot shows under the lip. That is a view an empty shell cannot give us."
Safety: None.
Sources: none given in the draft.

### Tiger cowrie
In the game: reefs; 1 to 30 m; night; common; 0.08 to 0.14 m long; hand; about 8 coins.

Field note: A glossy, spotted shell with a narrow slit marks the tiger cowrie. It lives on Indo-Pacific reefs and hides in a crevice by day, coming out at night. When it is out, a fleshy mantle covers the shell and pulls back if the animal is disturbed.
Photo tip: Wait at night over bare rock and frame the shell with the mantle still spread.
Remark: "The mantle is out, and the shell is hidden. That is the shot."
Safety: None.
Check: The game fact says cowrie shells were once money. The shells used as money were from another species, the money cowrie.
Sources: none given.

### Spanish dancer
In the game: reefs; 2 to 40 m; night; uncommon; 0.2 to 0.4 m long; protected, cannot be caught.

Field note: A broad red or orange mantle drapes over the body, with a soft fringe along its edge. This large sea slug lives on tropical Indo-Pacific reefs, where it crawls over rock in search of sponges. It can leave the bottom and swim by flexing its body and rolling the mantle edge.
Photo tip: Wait for a natural swim and use a wide frame to show the mantle fully spread.
Remark: "The edge of the mantle is clear. That gives me a better idea of how it moves."
Safety: None.
Sources: none given in the draft.

### Red sea urchin
In the game: kelp; 1 to 90 m; common; 0.1 to 0.17 m long; hand; about 12 coins.

Field note: Long reddish spines cover a large, rounded body that may look dark purple in shade. Red sea urchins live on rocky bottoms along the eastern North Pacific coast, often near kelp beds. One may hold a loose blade of kelp between its spines and tube feet while it feeds.
Photo tip: Look near the foot of a kelp plant and use a low angle to show the blade against the spines.
Remark: "Leave the kelp where it is in the frame. You can see how it is being held."
Safety: The spines can puncture skin and break off in the wound. In the game: No harm: only sharks, a falling beam in one wreck and the Emberpeak eruption can hurt you. It can be gathered by hand.
Sources: none given in the draft.

### Slate pencil urchin
In the game: reefs; 1 to 30 m; night; common; 0.1 to 0.15 m long; hand; about 9 coins.

Field note: Thick, blunt spines project from the rounded body and are often reddish or brown. Slate pencil urchins live on rocky and coral reefs in the tropical Indo-Pacific, where they shelter in holes during the day. After dark one may creep out to graze algae from the rock.
Photo tip: Look along a reef crevice after dusk and frame the blunt spine tips against open water.
Remark: "The ends of the spines are in focus. That is the part that sets it apart."
Safety: None.
Sources: niwa.co.nz tropical-slate-pencil-urchin.

### Sea walnut
In the game: open water, flats; 0.2 to 20 m; night; common; 0.05 to 0.1 m long; protected, cannot be caught.

Field note: The clear body has two broad lobes and rows of tiny beating combs that can flash with colour. This comb jelly lives in coastal waters and estuaries, including along its native western Atlantic coast. It swims with those combs and draws small drifting prey between its lobes.
Photo tip: Use a dark background and slanting light to show the comb rows without losing the clear outline.
Remark: "The edge is just visible. The comb rows are the part I can make out best."
Safety: None.
In the islands: In open water and over the flats, 0.2 to 20 m at night. It cannot be caught.
Sources: none given in the draft.

### Vermilion rockfish
In the game: kelp; 8 to 80 m; day; uncommon; 0.35 to 0.65 m long; rod and spear; about 36 coins.

Field note: The vermilion rockfish is red-orange with a mottled side. It lives along the north-eastern Pacific coast over rock and kelp. Anglers often sell it as red snapper, but it is not a snapper.
Photo tip: Dive over rocky ground and frame a fish against the rock with the red-orange in full light.
Remark: "The red-orange is strong in this light. It looks grey in deep water."
Safety: Handle it with care, as the fin spines give a painful sting.
Sources: none given.

### Yelloweye rockfish
In the game: kelp; 15 to 100 m; day; rare; 0.45 to 0.8 m long; rod and spear; release only: measured, photographed and let go.

Field note: The yelloweye rockfish is orange-red, with large golden eyes. It lives on rocky reefs of the north-eastern Pacific and can live past a hundred years. It grows slowly, so a population is slow to recover when too many are caught.
Photo tip: Dive to rocky ground and frame a fish with its yellow eye in the light.
Remark: "The eye shows up gold. The fish is a patient one."
Safety: Handle it with care, as the fin spines give a painful sting.
In the islands: Placed in the kelp forest, 15 to 100 m. The real fish lives over deep rock on the north-eastern Pacific coast.
Sources: none given.

### Red drum
In the game: flats; 0.5 to 10 m; common; 0.5 to 0.95 m long; rod and spear; about 44 coins.

Field note: A dark spot usually marks the upper base of the tail, and the sides are coppery or silvery. Red drum live along western Atlantic and Gulf coasts, with young fish common in bays and estuaries. A feeding fish may tip head down in shallow water until its tail breaks the surface.
Photo tip: Watch a quiet flat from the bank and wait for the fish to turn enough to show the tail spot.
Remark: "The spot came out cleanly. The tail was above water just long enough."
Safety: None.
Sources: none given in the draft.

### Striped mullet
In the game: flats; 0.3 to 5 m; day; common; 0.25 to 0.6 m long; rod, spear and cast net; about 6 coins.

Field note: A silver body with dark stripes along the side and a blunt head mark the striped mullet. It lives in warm and temperate coastal waters around the world and enters river mouths. It swims in large schools, sucking up algae and mud, and often leaps clear of the water.
Photo tip: Watch a school over shallow mud and frame a leaping fish at the top of its jump.
Remark: "The stripes show along the side. I would keep the splash."
Safety: None.
Sources: none given.

### Sheepshead
In the game: flats, wrecks; 0.5 to 15 m; day; common; 0.25 to 0.55 m long; rod and spear; about 16 coins.

Field note: Broad dark bars cross the silver sides, and the front teeth are wide and flat-edged. Sheepshead live around western Atlantic shores, often near pilings, rocks and oyster beds. A fish may turn on its side to reach a barnacle and bite it from the face of a piling.
Photo tip: Watch the side of a barnacle-covered piling for a fish to lift its head after a bite.
Remark: "The teeth show at the front. Keep the barnacles beside them in the print."
Safety: The teeth and stiff fin spines can injure hands.
Check: The tip needs a piling with barnacles. The game has dock posts at home and the old jetty at Whalebone, but sheepshead live only at the flats and the wreck field.
Sources: floridamuseum.ufl.edu sheepshead.

### Southern flounder
In the game: flats; 0.5 to 15 m; night; common; 0.3 to 0.65 m long; rod and spear; about 21 coins.

Field note: Both eyes lie on the left side of the flattened body, which is mottled brown above. Southern flounder live over sand and mud in western Atlantic and Gulf coastal waters, including estuaries. One may settle into soft sediment and wait with little more than its eyes showing until prey passes.
Photo tip: Look across the bottom at a low angle and photograph the eyes without disturbing the sediment.
Remark: "I can just follow the edge of the body. The eyes do most of the work."
Safety: None.
Sources: none given in the draft.

### Starry flounder
In the game: kelp; 0.5 to 40 m; uncommon; 0.3 to 0.7 m long; rod and spear; about 20 coins.

Field note: Rough, star-shaped bumps cover the skin of the starry flounder, with bold black bars across its fins. It lives in the North Pacific and often swims far up rivers into fresh water. The eyes can be on either side of the head.
Photo tip: Look for the dark fin bars on pale sand and frame the whole fish.
Remark: "The fin bars show first, and then the fish. The star bumps are in the frame."
Safety: None.
In the islands: On the flats only, 0.5 to 40 m. The real fish lives in the cold North Pacific.
Sources: none given.

### Whitetip reef shark
In the game: reefs; 4 to 30 m; night; common; 1 to 1.6 m long; rod and spear; release only: measured, photographed and let go.

Field note: White tips on the first back fin and the upper tail lobe mark the slim whitetip reef shark. It lives on Indo-Pacific reefs. It rests in caves and under ledges by day, often in groups, and hunts at night by pushing into crevices.
Photo tip: Dive at dusk and frame a resting shark under a ledge with the white fin tip in the light.
Remark: "The white tip shows clearly. The ledge makes a good frame."
Safety: Give it room, and do not spear or feed it, as a shark near a speared fish can bite.
Sources: none given.

### Tiger shark
In the game: wrecks, open water, reefs; 5 to 60 m; dusk; uncommon; 3 to 4.6 m long; rod and spear; release only: measured, photographed and let go.

Field note: Dark stripes on the flanks, fading with age, and a blunt head mark the tiger shark. It lives in warm seas around the world, near wrecks and reefs and in open water. It eats almost anything, including turtles, rays and seabirds.
Photo tip: Frame the shark from a safe distance in clear water and wait for the stripes to catch the light.
Remark: "The stripes are faint but there. I would not go closer for them."
Safety: Leave the water calmly if a large tiger shark comes close, and never bait it.
In the islands: In the game it is the bold thief of the wreck field. It rams divers and tears fish from the bag, and its bite takes 42 per cent of your health. The shark model places it only near the wrecks.
Check: The species file lists spear as a catch method and a price. sharks.js treats the tiger shark as a threat to jab away. Whether it can really be taken was not checked.
Sources: none given.

### Scalloped hammerhead
In the game: deep water, open water, reefs; 10 to 100 m; day; uncommon; 2 to 3.4 m long; protected, cannot be caught.

Field note: The head spreads into a broad bar with a notch at the centre and shallower curves to either side. Scalloped hammerheads live in warm seas, and adults often gather around offshore islands and seamounts. A diver may see a school pass in daylight, with the sharks spaced apart as they turn.
Photo tip: Keep a wide frame from well back and wait for one shark to show the front edge of its head.
Remark: "The middle notch shows in the first fish. The school can stay in behind it."
Safety: Keep well clear and never bait or pursue the sharks. In the game: Matches in kind: the shark is shy and breaks off when watched, but it bites a diver who ignores its warning.
In the islands: Schools wheel over the trench (the deep water south of Whalebone) at 12 to 24 m (`sharks.js` KINDS.hammerhead); the species file also lists open water and reefs. Shy: one shark leaves the column to circle a diver, warns like the reef shark, breaks off if you look at it and bites if you ignore it (28 per cent of your health). It cannot be caught.
Sources: fisheries.noaa.gov scalloped-hammerhead-shark.

### Sand tiger shark
In the game: wrecks, reefs; 8 to 60 m; uncommon; 2 to 3.2 m long; protected: rod only, then measured, photographed and let go.

Field note: Long, narrow teeth project even when the mouth is nearly closed, and dark spots can show on the sides. Sand tiger sharks live in coastal waters in several parts of the world and often gather around reefs or wrecks. One may hold almost still in midwater after gulping air at the surface.
Photo tip: Stay clear of the wreck opening and let the shark pass through the frame without following it.
Remark: "The jaw is clear from that distance. I do not need a closer view of the teeth."
Safety: Give the shark room and never corner or bait it.
Sources: floridamuseum.ufl.edu sand-tiger-shark.

### Zebra shark
In the game: reefs, flats; 3 to 30 m; night; uncommon; 1.6 to 2.6 m long; protected: rod only, then measured, photographed and let go.

Field note: Young zebra sharks have pale stripes on a dark body, and adults are tan with dark spots. It lives on Indo-Pacific reefs and sand. The long tail is nearly as long as the rest of the body. It rests on the sand facing the current.
Photo tip: Wait over sand and frame the resting shark as it faces the current.
Remark: "The spots are clear, and the tail is the whole second half. A restful picture."
Safety: None.
Sources: none given.

### Tasselled wobbegong
In the game: reefs; 2 to 30 m; night; uncommon; 1.2 to 1.8 m long; rod and spear; release only: measured, photographed and let go.

Field note: Frills and tassels around the head and a blotched back make the tasselled wobbegong look like weed. It lives on reefs of northern Australia and New Guinea and lies still on the bottom. It snaps up fish that swim close.
Photo tip: Look for the tassels along the jaw and frame the whole mottled back.
Remark: "The tassels give it away. I had taken it for weed."
Safety: Do not step on it or grab it, as it can bite hard.
In the islands: On the reefs at night, 2 to 30 m. The real shark lives only around northern Australia and New Guinea.
Sources: none given.

### Thornback skate
In the game: kelp; 5 to 60 m; common; 0.5 to 0.9 m long; protected: rod only, then measured, photographed and let go.

Field note: Rows of sharp thorns run along the back and tail of the thornback skate, a flat cousin of the rays. It lives on sand, mud and gravel in the north-eastern Atlantic. It lays tough egg cases, called mermaid's purses, on the bottom.
Photo tip: Frame the flat outline over sand and include an egg case if one is near.
Remark: "The thorns stand out along the back. I would keep an egg case in the frame too."
Safety: Wear gloves if you handle it, as the thorns scratch.
In the islands: On the flats and kelp, 5 to 60 m. The real fish lives in the north-eastern Atlantic.
Check: The game disagrees with itself here. journal.js calls every skate and ray protected, but fight.js gives this one the keep rule, so a rod catch goes into the bag and sells. The spear turns away from it as from every ray. Which one is right still needs a decision, and this line should change with that fix.
Sources: none given.

### Spotted ratfish
In the game: deep water, kelp; 20 to 300 m; night; common; 0.5 to 0.8 m long; rod and spear; about 6 coins.

Field note: A long thin tail, large green eyes and a rat-like face mark the spotted ratfish, a cousin of sharks. It lives in the north-eastern Pacific and rises into shallow water at night in some places. A spine at the front of its first back fin is mildly venomous.
Photo tip: At night, frame the green eye with the long tail trailing behind.
Remark: "The eye shines green. The tail is a good surprise."
Safety: Keep clear of the back fin spine, as it is venomous.
Sources: none given.

### Snowflake moray
In the game: reefs; 1 to 25 m; night; uncommon; 0.6 to 0.95 m long; rod, spear and aquarium hand net; release only: measured, photographed and let go.

Field note: Dark, branching blotches break up the pale body, and yellow can show around the eyes and nostrils. Snowflake morays live in cracks and holes on tropical Indo-Pacific reefs. One may come partway out to search along the rock for a crab, which it can grip and crush with blunt teeth.
Photo tip: Wait outside the hole and take a side view when the head comes clear of the reef.
Remark: "The yellow round the nostrils showed without much light."
Safety: Keep hands away from its shelter, as the eel can bite.
Sources: none given in the draft.

### Ribbon eel
In the game: reefs; 3 to 30 m; day; uncommon; 0.7 to 1.1 m long; protected: aquarium hand net only, then measured, photographed and let go.

Field note: The body is narrow and ribbon-like, with flared tubes at the nostrils and small projections beneath the jaw. Ribbon eels live on Indo-Pacific reefs, often in holes at the edge of sand or rubble. A diver may see one extend its head from the hole and make a quick grab at a passing fish.
Photo tip: Stay outside the burrow and take a side view with the nostrils outlined against open water.
Remark: "Both nostrils show. In the drawing they always look a little less unlikely."
Safety: Keep fingers out of its shelter, as the eel can bite.
Sources: none given in the draft.

### Spinner dolphin
In the game: open water, reefs; 1.5 to 10 m; day; common; 1.5 to 2 m long; protected, cannot be caught.

Field note: A long, slim snout and a grey back with a pale belly mark the spinner dolphin. It lives in warm seas around the world. It rests in shallow bays by day and feeds on small fish in deep water at night. It leaps and spins before it splashes down.
Photo tip: From the boat, watch ahead of a pod and frame a spinning animal at the top of its leap.
Remark: "You caught the turn. The spray is a nice touch."
Safety: Keep your distance, as pods resting in bays by day need quiet water.
In the islands: By day only, 1.5 to 10 m, in open water and over reefs. The real animal feeds at night in deep water. It cannot be caught.
Sources: none given.

### Sperm whale
In the game: deep water, open water; 8 to 40 m; uncommon; 11 to 16 m long; protected, cannot be caught.

Field note: The head is large and square, with a blowhole set towards the front on the left. Sperm whales live in deep waters around the world and make long dives after squid and fish. Before a deep dive, one often lifts its broad tail clear of the surface.
Photo tip: Use a long lens from well back and watch for the whale to arch before lifting its tail.
Remark: "The full span of the tail is in. I will file it where we can compare the edges."
Safety: Keep well clear and leave the whale's path open.
In the islands: At 8 to 40 m in deep and open water, far shallower than the real dives. It cannot be caught.
Sources: fisheries.noaa.gov sperm-whale.

### West Indian manatee
In the game: flats, reefs; 0.8 to 5 m; common; 2.5 to 3.5 m long; protected, cannot be caught.

Field note: A heavy grey body, a round paddle tail and a whiskered snout mark the West Indian manatee. It lives in warm coastal waters of Florida and the Caribbean and grazes on seagrass for hours. It rises for a breath every few minutes.
Photo tip: Float quietly in clear shallows and frame the animal as it grazes.
Remark: "It is as calm in the picture as in the water. The whiskers are in view."
Safety: Keep clear and slow down in a boat, as boat strikes are a main danger to manatees.
Sources: none given.

### Yellow-bellied sea snake
In the game: open water; 0.5 to 10 m; common; 0.6 to 1 m long; protected, cannot be caught.

Field note: A black back, a yellow belly and a flat paddle tail mark this sea snake. It lives its whole life in open water in the Indo-Pacific and the eastern Pacific, drifting in long slicks along ocean currents. It is strongly venomous.
Photo tip: Frame the snake from a boat in calm water and wait for the black and yellow to show.
Remark: "The two colours are plain. That is a clean picture of a hazardous animal."
Safety: Do not touch it, as its venom is strong.
Sources: none given.

### Spotted garden eel
In the game: flats, reefs; 8 to 40 m; day; common; 0.4 to 0.6 m long; aquarium hand net; release only: measured, photographed and let go.

Field note: A white body with black spots and a slender head mark the spotted garden eel. It lives in colonies on sandy slopes in the Indo-Pacific. It sways out of its burrow like grass to catch drifting plankton and slips back when a diver comes near.
Photo tip: Stay far back and use a wide frame to catch a whole colony swaying.
Remark: "The colony looks like a meadow. I would not go any closer."
Safety: None.
In the islands: Every catch method off.
Check: The real length of this eel was not confirmed against the game range of 0.4 to 0.6 m.
Sources: none given.

### Slender sea moth
In the game: flats, reefs; 2 to 30 m; uncommon; 0.06 to 0.1 m long; protected: aquarium hand net only, then measured, photographed and let go.

Field note: Bony plates cover the flattened body, and broad fins spread from the sides behind a narrow snout. Slender sea moths live over sand and mud in shallow Indo-Pacific waters. A diver may see one move in short steps across the bottom on its small pelvic fins.
Photo tip: Set the camera low beside a bare patch and wait for the fish to step into the frame.
Remark: "The little fins show against the sand. They are doing most of the work."
Safety: None.
Sources: fishesofaustralia.net.au 4043.

### Razorfish
In the game: reefs, flats; 1 to 20 m; day; uncommon; 0.1 to 0.15 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: The striped razorfish has a thin, stiff body with a dark line running from the snout towards the tail. It lives on Indo-Pacific reefs, often among seagrass or the spines of sea urchins. Small groups swim head down and can turn together without changing that upright posture.
Photo tip: Wait beside an urchin for the group to move into clear water with its heads still pointing down.
Remark: "Leave a little seabed in the print. It shows which way up the fish are."
Safety: None.
Sources: fishesofaustralia.net.au 3163.

### Sulphur molly
In the game: crater lake only (zone flats in the data, no sea spawns); 0 to 2 m; common; 0.04 to 0.08 m long; hand line; released after measuring, not bought by the market.

Field note: A small, olive-grey fish with an upturned mouth, the sulphur molly lives in sulphur springs in southern Mexico. The water holds so much hydrogen sulphide that few other fish can live there. The molly skims the thin layer of better water at the surface.
Photo tip: Kneel at the lake edge and frame the fish gulping at the surface.
Remark: "The upturned mouth is at the surface. That is how it lives."
Safety: Real sulphur springs give off hydrogen sulphide, which is harmful to breathe in enclosed spaces.
In the islands: Only in the crater lake, caught on the lake hand line. It is measured and released, and the market does not buy it.
Sources: none given.

### Crater cichlid
In the game: crater lake only (zone flats in the data, no sea spawns); 0 to 8 m; day; uncommon; 0.14 to 0.3 m long; hand; about 14 coins.

Field note: Crater cichlids are heavy-bodied, often with a hump on the forehead, and some turn gold as they grow. They live in lakes that fill volcanic craters in Nicaragua. Neighbouring lakes can hold distinct forms, found nowhere else.
Photo tip: Frame a gold fish against dark water in clear light.
Remark: "The gold stands out against the dark water. A good fish for a lake named for embers."
Safety: None.
In the islands: Only in the Emberpeak crater lake, caught on the lake hand line.
Check: The name is for a group of lake forms, written in the data as Amphilophus sp. A single real species was not named.
Sources: none given.

### Arrow cichlid
In the game: crater lake only (zone flats in the data, no sea spawns); 2 to 20 m; dusk; uncommon; 0.12 to 0.24 m long; hand line; released after measuring, not bought by the market.

Field note: A slim body and a pointed head set the arrow cichlid apart from the shore cichlids. It lives in one deep Nicaraguan crater lake and hunts in the open water. It split from its shore relatives in only a few thousand years.
Photo tip: Wait at dusk over deep water and frame a fish crossing open water.
Remark: "The slim shape is plain. Dusk light suits it."
Safety: None.
In the islands: Only in the Emberpeak crater lake, caught on the lake hand line. It is measured and released, and the market does not buy it.
Check: The real length range was not confirmed against the game range of 0.12 to 0.24 m.
Sources: none given.

### Ember eel
In the game: crater lake only (zone flats in the data, no sea spawns); 1 to 12 m; night; rare; 0.4 to 0.9 m long; hand; about 54 coins.

Field note: Swamp eels have a long, scaleless body and gulp air at the surface, so they can live in warm, stale water. They live in Asia and Africa. The game places this one in the crater lake.
Photo tip: At night, frame the eel as it comes up to the surface to breathe.
Remark: "You caught the gulp. The eel is longer than I thought."
Safety: None.
In the islands: Only in the Emberpeak crater lake, at night, caught on the lake hand line. The story that big ones bite on glowing nights is the game's own.
Check: The species file names only the genus, Monopterus. The real species was not identified.
Sources: none given.

### Bumphead parrotfish
In the game: reefs; 1 to 30 m; day; rare; 0.8 to 1.3 m long; protected, cannot be caught.

Field note: The largest parrotfish has a steep, bony forehead above a beaked mouth and a heavy green-grey body. It lives on Indo-Pacific reefs in herds that graze on living coral and sleep together in caves at night.
Photo tip: Hold still on the reef face and let the herd come to you; the forehead is clearest from the side.
Remark: "The forehead came into view long before the eye did."
Safety: None.
In the islands: Not in the home sea. It is kept in the data for the far coral chain (Phase 12 task 1.5), so nothing spawns, fishes, sells or lists it until that region is on the map.
Sources: none given; written for this guide from the species facts and the field journal entry.

### Bigeye trevally
In the game: reefs, open water; 2 to 40 m; common; 0.5 to 0.9 m long; rod and spear; about 40 coins.

Field note: A deep silver body, a large eye and a deeply forked tail mark this jack. It ranges across the Indo-Pacific, holding in slow schools by day over reefs and hunting more widely at night.
Photo tip: Wait at the edge of the school and frame the eye against the open blue.
Remark: "The school shifted as one, and the eye was the last thing I saw."
Safety: None.
In the islands: Not in the home sea. It is kept in the data for the far coral chain (Phase 12 task 1.5), so nothing spawns, fishes, sells or lists it until that region is on the map.
Sources: none given; written for this guide from the species facts and the field journal entry.

### Titan triggerfish
In the game: reefs; 2 to 50 m; day; uncommon; 0.45 to 0.7 m long; rod and spear; about 47 coins.

Field note: The largest triggerfish has an olive body with each scale edged in black and a yellow patch round the small mouth. It lives on Indo-Pacific reefs and defends a nest site against much larger animals.
Photo tip: Shoot from well back with a long lens; a nesting fish may charge anything that comes near its patch.
Remark: "It faced me for a long moment before I backed away."
Safety: A guarding fish can charge and bite a diver. Swim away sideways, not straight up, and keep clear of its patch.
In the islands: Not in the home sea. It is kept in the data for the far coral chain (Phase 12 task 1.5), so nothing spawns, fishes, sells or lists it until that region is on the map.
Sources: none given; written for this guide from the species facts and the field journal entry.

### Redtooth triggerfish
In the game: reefs; 3 to 40 m; day; common; 0.2 to 0.4 m long; rod and spear; about 13 coins.

Field note: A deep blue-purple body, red teeth and a deeply forked tail with pale tips mark this triggerfish. It gathers in loose clouds above Indo-Pacific reef faces where the current brings plankton.
Photo tip: Frame the cloud against the reef wall and wait for one fish to turn side-on.
Remark: "The teeth showed red only when it opened its mouth to feed."
Safety: None.
In the islands: Not in the home sea. It is kept in the data for the far coral chain (Phase 12 task 1.5), so nothing spawns, fishes, sells or lists it until that region is on the map.
Sources: none given; written for this guide from the species facts and the field journal entry.

### Pennant bannerfish
In the game: reefs; 3 to 70 m; day; common; 0.12 to 0.2 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: Two broad black bands cross a white body, and a long white streamer trails from the back fin. It looks like the Moorish idol but has a short snout and a white tail. It forms schools above Indo-Pacific reefs.
Photo tip: Place a school beside a Moorish idol if you can, and let the tail show which is which.
Remark: "I took it for a Moorish idol until the tail came round white."
Safety: None.
In the islands: Not in the home sea. It is kept in the data for the far coral chain (Phase 12 task 1.5), so nothing spawns, fishes, sells or lists it until that region is on the map.
Sources: none given; written for this guide from the species facts and the field journal entry.

### Clark's anemonefish
In the game: reefs; 1 to 25 m; day; common; 0.1 to 0.15 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: A dark brown body with two white bars and a yellow tail marks this anemonefish, the most widespread of its family. Each fish lives in the tentacles of one host anemone and defends it against much larger fish.
Photo tip: Stay back from the anemone and let the fish come out to look at the lens.
Remark: "It rushed the camera and turned back at the last moment."
Safety: None.
In the islands: Not in the home sea. It is kept in the data for the far coral chain (Phase 12 task 1.5), so nothing spawns, fishes, sells or lists it until that region is on the map.
Sources: none given; written for this guide from the species facts and the field journal entry.

### Red bass
In the game: reefs, wrecks; 4 to 80 m; uncommon; 0.4 to 0.75 m long; rod and spear; about 30 coins.

Field note: A heavy red-brown snapper with a long head, this fish hunts alone near the edge of Indo-Pacific drop-offs. Young fish may show two pale spots on the back.
Photo tip: Look along the edge of the drop and frame the fish against the blue beyond.
Remark: "It watched from the edge of the drop and did not come closer."
Safety: In the real sea the flesh of large adults can carry reef poison, so the fish is better left alone at the table.
In the islands: Not in the home sea. It is kept in the data for the far coral chain (Phase 12 task 1.5), so nothing spawns, fishes, sells or lists it until that region is on the map.
Sources: none given; written for this guide from the species facts and the field journal entry.

### Sea goldie
In the game: reefs; 2 to 35 m; day; common; 0.07 to 0.12 m long; spear and aquarium hand net; never sold: let go, or kept alive for the aquarium unless speared.

Field note: Orange females form dense clouds above the coral while a few larger, more purple males hold above them. The school drops into the reef at the first alarm. When the male dies, the biggest female changes sex.
Photo tip: Shoot from below the cloud so the orange stands out against the blue.
Remark: "They vanished into the coral all at once."
Safety: None.
In the islands: Not in the home sea. It is kept in the data for the far coral chain (Phase 12 task 1.5), so nothing spawns, fishes, sells or lists it until that region is on the map.
Sources: none given; written for this guide from the species facts and the field journal entry.

### Grey reef shark
In the game: reefs, open water; 3 to 60 m; uncommon; 1.5 to 2.4 m long; rod and spear; release only: measured, photographed and let go.

Field note: A plain grey back and a broad black edge on the tail mark this shark. It patrols the outer face of Indo-Pacific reefs and the mouths of passes, where the current brings fish.
Photo tip: Face the shark and keep it in view; a side-on frame gives the black tail edge.
Remark: "It swung wide of me, and I held my place."
Safety: A threatened shark arches its back, drops its fins and swims stiffly. Back away slowly and give it room.
In the islands: Not in the home sea. It is kept in the data for the far coral chain (Phase 12 task 1.5), so nothing spawns, fishes, sells or lists it until that region is on the map.
Sources: none given; written for this guide from the species facts and the field journal entry.

### Dogtooth tuna
In the game: reefs, deep water; 8 to 80 m; day; rare; 1 to 1.7 m long; rod and spear; about 227 coins.

Field note: A long blue-grey body, silver below, with large conical teeth and small finlets towards the tail. This tuna hunts along Indo-Pacific reef walls, alone or in pairs.
Photo tip: Wait on the wall edge and frame the fish against open blue as it comes along.
Remark: "It came along the wall in a straight line and was gone."
Safety: None.
In the islands: Not in the home sea. It is kept in the data for the far coral chain (Phase 12 task 1.5), so nothing spawns, fishes, sells or lists it until that region is on the map.
Sources: none given; written for this guide from the species facts and the field journal entry.

## Danger claims and what the game models

The species files carry no venom, toxin or edibility flag. The danger code covers four sharks (`sharks.js`), a falling beam in one wreck, the Emberpeak eruption and, since 9 December, a landing hazard (`fight.js` HAZARD, applied in `fishing.js`: spines, venom and an electric shock slow the reel hand, and venom and a shock also hurt). It strikes when a fish on a rod reaches your hand before it tires, never when one is freed on the leader, and about one time in three when you scoop a spiny or venomous fish with the aquarium hand net; `protected` and the catch rule (keep, release only, aquarium) are the other flags. So every Safety line below is real-world advice unless the table says otherwise. Entries where the draft claims a danger the game does not model:

| Species | Claim | In the game |
|---|---|---|
| Giant Pacific octopus | bite or grip | no effect; it can be caught and sold |
| Pacific oyster | cut edges and Vibrio from raw oysters | no effect, and nothing in the game is eaten raw (cooking is not built) |
| Banded sea krait | dangerously venomous bite | no effect; protected, cannot be caught |
| Golden redfish | fin spines puncture skin | its spines can slow your reel hand for 15 seconds if one on a rod reaches your hand before it tires (fishing.js); it can be caught and sold |
| Tarpon | hooked tarpon can leap and strike a person | no effect; it can be caught and sold |
| Red lionfish | venomous spines sting even after death | a venomous spine can hurt you and slow your reel hand for a minute about one time in three when you scoop it with the aquarium hand net (fishing.js); it can be caught and sold |
| Horn shark | spines can puncture skin | its spines can slow your reel hand for 15 seconds if one on a rod reaches your hand before it tires (fishing.js); release only, never kept or sold |
| Almaco jack | ciguatera toxin in large reef-caught fish | its spines can slow your reel hand for 15 seconds if one on a rod reaches your hand before it tires (fishing.js); it can be caught and sold |
| Atlantic blue tang | sharp tail spine can cut skin | its spines can slow your reel hand for 15 seconds about one time in three when you scoop it with the aquarium hand net (fishing.js); never sold; let go or kept for the aquarium |
| Atlantic needlefish | jaws can injure people when the fish leaps | no effect; it can be caught and sold |
| Balloonfish | balloonfish can contain dangerous toxins, do not eat | its spines can slow your reel hand for 15 seconds if one on a rod reaches your hand before it tires (fishing.js); release only, never kept or sold |
| Blue dragon | painful sting even when stranded | no effect; protected, cannot be caught |
| Blue mussel | toxins from unsafe waters that cooking does not remove | no flag; it can be gathered by hand and sold |
| Blue rockfish | fin spines give a painful sting | its spines can slow your reel hand for 15 seconds if one on a rod reaches your hand before it tires (fishing.js); it can be caught and sold |
| Bluefin trevally | ciguatera toxin in large reef-caught fish | its spines can slow your reel hand for 15 seconds if one on a rod reaches your hand before it tires (fishing.js); it can be caught and sold |
| Bluespotted ribbontail ray | venomous tail spines cause a serious wound | a venomous spine can hurt you and slow your reel hand for a minute if one on a rod reaches your hand before it tires (fishing.js); protected: any caught is measured, photographed and let go |
| Cabezon | the roe is toxic | its spines can slow your reel hand for 15 seconds if one on a rod reaches your hand before it tires (fishing.js); the game has no roe; it can be caught and sold |
| Checkered puffer | potent toxins, do not eat | no toxin flag; protected: let go, or kept for the aquarium |
| Common octopus | can bite if handled | no effect; it can be caught and sold |
| Copper rockfish | venomous fin spines give a painful sting | a venomous spine can hurt you and slow your reel hand for a minute if one on a rod reaches your hand before it tires (fishing.js); it can be caught and sold |
| Coral trout | ciguatera toxin in reef-caught fish | its spines can slow your reel hand for 15 seconds if one on a rod reaches your hand before it tires (fishing.js); it can be caught and sold |
| Cownose ray | venomous tail spine | a venomous spine can hurt you and slow your reel hand for a minute if one on a rod reaches your hand before it tires (fishing.js); protected: any caught is measured, photographed and let go |
| Crown-of-thorns starfish | venomous spines cause a painful wound | no effect; protected, cannot be caught |
| Escolar | wax esters in the flesh cause digestive upset | no edibility flag; it can be caught and sold |
| Foxface rabbitfish | venomous fin spines | no effect; it can be caught and sold |
| Geography cone | venom can kill | no effect; protected, cannot be caught |
| Giant trevally | ciguatera toxin in reef-caught fish | its spines can slow your reel hand for 15 seconds if one on a rod reaches your hand before it tires (fishing.js); it can be caught and sold |
| Great barracuda | bites, and large fish may carry ciguatera toxin | no effect and no flag; it can be caught and sold |
| Greater amberjack | ciguatera toxin in large reef-caught fish | no flag; it can be caught and sold |
| Guineafowl puffer | potent toxins, do not eat | no flag; release only, never kept or sold |
| Humboldt squid | can grip and bite | no effect; it can be caught and sold |
| Lion's mane jellyfish | tentacles sting even when detached or stranded | no effect; protected, cannot be caught |
| Long-spined sea urchin | brittle spines puncture skin and break off in the wound | no effect; it can be gathered by hand and sold |
| Mutton snapper | ciguatera toxin in large reef-caught fish | its spines can slow your reel hand for 15 seconds if one on a rod reaches your hand before it tires (fishing.js); it can be caught and sold |
| Narrow-barred Spanish mackerel | teeth cut, and some catches carry ciguatera toxin | no effect and no flag; it can be caught and sold |
| Nassau grouper | ciguatera toxin in reef-caught fish | its spines can slow your reel hand for 15 seconds if one on a rod reaches your hand before it tires (fishing.js); release only, never kept or sold |
| Northern elephant seal | can charge and bite on land | no effect; none come ashore; protected, cannot be caught |
| Northern stargazer | electric shock if touched | an electric shock can hurt you and slow your reel hand for 10 seconds if one on a rod reaches your hand before it tires (fishing.js); release only, never kept or sold |
| Pacific electric ray | strong electric shock | an electric shock can hurt you and slow your reel hand for 10 seconds if one on a rod reaches your hand before it tires (fishing.js); protected: any caught is measured, photographed and let go |
| Peacock hind | ciguatera toxin in reef-caught fish | its spines can slow your reel hand for 15 seconds if one on a rod reaches your hand before it tires (fishing.js); it can be caught and sold |
| Peacock mantis shrimp | striking limbs cause a serious injury | no effect; protected, cannot be caught |
| Pufferfish | many contain fatal toxins | no flag; release only, never kept or sold |
| Purple sea urchin | spines puncture skin | no effect; it can be gathered by hand and sold |
| Swordfish | bill can wound a person | no effect; it can be caught and sold |
| Spotted moray | bite when cornered | no effect; release only, never kept or sold |
| Southern stingray | barbed tail can wound a person | a venomous spine can hurt you and slow your reel hand for a minute if one on a rod reaches your hand before it tires (fishing.js); protected: any caught is measured, photographed and let go |
| Sailfish | bill can wound a person | no effect; it can be caught and sold |
| Yellow boxfish | toxin from stressed fish | no effect; never sold; let go or kept for the aquarium |
| Regal blue tang | tail spine can cut skin | its spines can slow your reel hand for 15 seconds about one time in three when you scoop it with the aquarium hand net (fishing.js); never sold; let go or kept for the aquarium |
| Wahoo | sharp teeth can cut | no effect; it can be caught and sold |
| Stingray | barbed tail can wound a person | a venomous spine can hurt you and slow your reel hand for a minute if one on a rod reaches your hand before it tires (fishing.js); protected: any caught is measured, photographed and let go |
| Spotted eagle ray | tail barbs can wound a person | a venomous spine can hurt you and slow your reel hand for a minute if one on a rod reaches your hand before it tires (fishing.js); protected: any caught is measured, photographed and let go |
| Yellow tang | tail spine can cut skin | its spines can slow your reel hand for 15 seconds about one time in three when you scoop it with the aquarium hand net (fishing.js); never sold; let go or kept for the aquarium |
| Spotted scorpionfish | venomous spines give a painful sting | a venomous spine can hurt you and slow your reel hand for a minute if one on a rod reaches your hand before it tires (fishing.js); release only, never kept or sold |
| Striped marlin | bill can wound a person | no effect; it can be caught and sold |
| Shortbill spearfish | bill can wound a person | no effect; it can be caught and sold |
| Red sea urchin | spines puncture skin | no effect; it can be gathered by hand and sold |
| Vermilion rockfish | fin spines give a painful sting | a venomous spine can hurt you and slow your reel hand for a minute if one on a rod reaches your hand before it tires (fishing.js); it can be caught and sold |
| Yelloweye rockfish | fin spines give a painful sting | a venomous spine can hurt you and slow your reel hand for a minute if one on a rod reaches your hand before it tires (fishing.js); release only, never kept or sold |
| Sheepshead | fin spines are sharp | its spines can slow your reel hand for 15 seconds if one on a rod reaches your hand before it tires (fishing.js); it can be caught and sold |
| Whitetip reef shark | bite near speared or fed fish | no effect; release only, never kept or sold |
| Tasselled wobbegong | bites if stepped on or grabbed | no effect; release only, never kept or sold |
| Thornback skate | thorns scratch skin | its spines can slow your reel hand for 15 seconds if one on a rod reaches your hand before it tires (fishing.js); it is protected, so a catch is let go |
| Spotted ratfish | venomous back fin spine | a venomous spine can hurt you and slow your reel hand for a minute if one on a rod reaches your hand before it tires (fishing.js); it can be caught and sold |
| Snowflake moray | bite when cornered | no effect; release only, never kept or sold |
| Yellow-bellied sea snake | strong venom | no effect; protected, cannot be caught |
| Sulphur molly | hydrogen sulphide gas near springs | no effect, and it can be gathered by hand |
